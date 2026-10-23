/**
 * AI espionage (A3 AI-11): AI civs build the odd Envoy / Agent and use them through the
 * same espionage API as the player (espionage.ts performSpyAction):
 *   - establish embassies with every civ they have met (the common case),
 *   - now and then steal an advance from, or sabotage, a civ they are at war with
 *     (or deeply dislike), preferring the tech leader.
 * Incitement is left out (gold-hungry and it would snowball AI conquests).
 * All randomness goes through game.rng.
 */
import type { City, CivState, Unit } from './types';
import { CIVS, UNIT_TYPES, TECHS } from './types';
import type { Game } from './game';
import { performSpyAction, inciteCost, type SpyAction } from './espionage';
import { onCityShrinkAssign } from './economy';
import { adjustAttitude, areAtWar, effectiveAttitude, treatyState } from './diplomacy';
import { landPath } from './aiNav';
import { sharesLandmass } from './aiNaval';
import { tileAt, cheb } from './geo';
import { aOrAn } from './plural';

const SPY_TYPES = new Set(UNIT_TYPES.filter((u) => u.spy).map((u) => u.id));


export function isSpyUnit(u: Unit): boolean {
  return SPY_TYPES.has(u.typeId);
}

/** What an AI spy would do in `city` right now (null: nothing worth the trip). */
export function aiSpyMission(game: Game, civ: CivState, city: City, unit?: Unit): SpyAction | null {
  const target = game.civs[city.civId];
  if (!target || !target.alive || target.isBarbarian || city.civId === civ.id) return null;
  if (!civ.met.includes(target.id)) return null;
  if (!civ.embassies.includes(target.id)) return 'embassy';
  const hostile = areAtWar(civ, target) || (treatyState(game, civ, target.id) === 'none' && effectiveAttitude(game, civ.id, target.id) < -40);
  if (!hostile) return null;
  const lack = target.techs.filter((t) => !civ.techs.includes(t)).length;
  // AI-SPY-NEVER-POISONS (b205): as in Civ II, an AI Agent at war sometimes poisons a
  // grown enemy city's water instead (it never did: only embassy / steal / sabotage).
  if (poisonPick(game, civ, target, city, unit)) return 'poison';
  if (lack > 0) return 'steal_tech';
  return 'sabotage';
}

/** An Agent (not an Envoy) at open war, a city of size 3+, about one mission in four. */
function poisonPick(game: Game, civ: CivState, target: CivState, city: City, unit?: Unit): boolean {
  // Only decided on arrival (with the unit), so choosing a target city spends no rolls.
  if (!unit || unit.typeId !== 'agent') return false;
  if (!areAtWar(civ, target) || city.size < 3) return false;
  return game.rng.chance(0.25);
}

/** Wanted Envoys/Agents: one while embassies are missing, one more in wartime. */
export function aiWantedSpies(game: Game, civ: CivState): number {
  const known = civ.met.filter((id) => id !== civ.id && game.civs[id]?.alive && !game.civs[id]?.isBarbarian);
  // tune: only embassies an Envoy can walk to (spies do not sail alone); an overseas
  // gap kept one idle spy at home, on upkeep, all game.
  const missing = known.filter((id) => !civ.embassies.includes(id) && sharesLandmass(game, civ.id, id)).length;
  const war = civ.atWar.some((id) => game.civs[id]?.alive && !game.civs[id]?.isBarbarian && sharesLandmass(game, civ.id, id));
  return Math.min(2, (missing > 0 ? 1 : 0) + (war && civ.techs.includes('writing') ? 1 : 0));
}

/** Turn each AI civ last queued a spy (per game; keeps espionage occasional). */
const lastSpyOrder = new WeakMap<Game, Map<number, number>>();
/** Turns between spy orders per civ. */
export const SPY_ORDER_COOLDOWN = 15;

/** Pick the spy unit an AI city should build, or null (no tech / enough spies / too early). */
export function aiSpyProduction(game: Game, civ: CivState, canBuild: (id: string) => boolean): string | null {
  if (game.turn < 40) return null;
  const have =
    game.units.filter((u) => u.civId === civ.id && isSpyUnit(u)).length +
    game.cities.filter((c) => c.civId === civ.id && !!c.production && SPY_TYPES.has(c.production)).length;
  if (have >= aiWantedSpies(game, civ)) return null;
  let m = lastSpyOrder.get(game);
  if (!m) lastSpyOrder.set(game, (m = new Map()));
  const last = m.get(civ.id);
  if (last !== undefined && game.turn - last < SPY_ORDER_COOLDOWN) return null;
  const pick = canBuild('agent') ? 'agent' : canBuild('envoy') ? 'envoy' : null;
  if (pick) m.set(civ.id, game.turn);
  return pick;
}

function logSpy(game: Game, actor: CivState, target: CivState, city: City, text: string): void {
  const pid = game.config.playerCivId;
  if (target.id === pid) game.log(text, 'spy', city);
  else game.logQuiet(text, 'spy', city, [actor.id, target.id]);
}

/** Carry out `action` with `u`, which stands in `city`. Mirrors Game.doSpy for AI civs. */
export function aiSpyAct(game: Game, u: Unit, city: City, action: SpyAction): void {
  const actor = game.civs[u.civId]!;
  const target = game.civs[city.civId]!;
  const r = performSpyAction(u, city, action, actor, target, game.rng, inciteCost(city, target));
  // TURN-REARRANGE-STARVES-CITY: a poisoned city shrank — re-place its citizens.
  if (action === 'poison' && r.success) onCityShrinkAssign(city, game.map);
  const who = `${CIVS[actor.id]?.adjective ?? 'Foreign'} ${UNIT_TYPES.find((t) => t.id === u.typeId)?.name ?? 'spy'}`;
  if (action === 'embassy' && r.success) {
    logSpy(game, actor, target, city, `The ${CIVS[actor.id]!.name} establish an embassy in ${city.name}.`);
  } else if (action === 'steal_tech' && r.success) {
    const name = TECHS.find((t) => t.id === r.stolenTech)?.name ?? r.stolenTech ?? 'an advance';
    logSpy(game, actor, target, city, `${aOrAn(who, true)} stole ${name} from ${city.name}!`);
    adjustAttitude(target, actor.id, -12);
  } else if (action === 'sabotage' && r.success) {
    logSpy(game, actor, target, city, `${aOrAn(who, true)} sabotaged production in ${city.name}!`);
    adjustAttitude(target, actor.id, -10);
  } else if (action === 'poison' && r.success) {
    // RAVENNA-SHRINK-UNEXPLAINED (b204): a poisoned water supply shrank the city with no line.
    // AI-POISON-LOG-VIEW (b205): the victim's view, "Babylonian Agent poisoned…".
    logSpy(game, actor, target, city, `${who} poisoned the water supply of ${city.name}: the city shrinks to size ${city.size}.`);
    adjustAttitude(target, actor.id, -10);
  } else if (!r.success && r.consumed) {
    logSpy(game, actor, target, city, `${aOrAn(who, true)} was caught in ${city.name}.`);
    if (action !== 'embassy') adjustAttitude(target, actor.id, -6);
  }
  if (r.consumed) game.removeUnit(u);
  else u.movesLeft = 0;
}

/**
 * Move each AI spy toward the best mission city and act on arrival. Spies that have no
 * mission wait at home.
 */
export function runAiSpies(game: Game, civ: CivState, spies: Unit[]): void {
  const own = game.cities.filter((c) => c.civId === civ.id);
  for (const u of spies) {
    if (!game.units.includes(u) || u.movesLeft <= 0) continue;
    // Standing in a foreign city: act now.
    const here = game.cityAt(u.x, u.y);
    if (here && here.civId !== civ.id) {
      const act = aiSpyMission(game, civ, here, u);
      if (act) {
        aiSpyAct(game, u, here, act);
        continue;
      }
    }
    // Nearest reachable city with a mission (same landmass; spies do not sail alone).
    let best: { city: City; d: number; act: SpyAction } | null = null;
    for (const c of game.cities) {
      if (c.civId === civ.id) continue;
      const t = tileAt(game.map, c.x, c.y);
      if (!t || !t.explored[civ.id]) continue;
      const act = aiSpyMission(game, civ, c);
      if (!act) continue;
      const d = cheb(game.map, u.x, u.y, c.x, c.y) + (act === 'embassy' ? 0 : 4);
      if (d > 30) continue;
      if (!best || d < best.d || (d === best.d && c.id < best.city.id)) best = { city: c, d, act };
    }
    if (!best) {
      // tune: nothing to do and no war on our land: disband rather than idle on upkeep.
      if (aiWantedSpies(game, civ) === 0) {
        game.removeUnit(u);
        continue;
      }
      const home = own.sort((a, b) => cheb(game.map, a.x, a.y, u.x, u.y) - cheb(game.map, b.x, b.y, u.x, u.y) || a.id - b.id)[0];
      if (home && (home.x !== u.x || home.y !== u.y)) stepAlong(game, u, home.x, home.y);
      continue;
    }
    const target = best.city;
    // Walk to the tile next to the city, then step in (costs a move) and act.
    if (cheb(game.map, u.x, u.y, target.x, target.y) > 1) stepAlong(game, u, target.x, target.y);
    if (!game.units.includes(u) || u.movesLeft <= 0) continue;
    if (cheb(game.map, u.x, u.y, target.x, target.y) === 1) {
      u.x = target.x;
      u.y = target.y;
      u.movesLeft = Math.max(0, Math.round((u.movesLeft - 1) * 3) / 3);
      u.fortified = false;
      game.refreshVision(civ.id);
      aiSpyAct(game, u, target, best.act);
    }
  }
}

/** Walk toward (gx, gy) over land, stopping next to foreign cities and units. */
function stepAlong(game: Game, u: Unit, gx: number, gy: number): void {
  const path = landPath(game, u, gx, gy);
  for (const step of path) {
    if (u.movesLeft <= 0 || !game.units.includes(u)) return;
    if (step.x === gx && step.y === gy) {
      const c = game.cityAt(gx, gy);
      if (c && c.civId !== u.civId) return;
    }
    if (game.unitsAt(step.x, step.y).some((o) => o.civId !== u.civId)) return;
    const c = game.cityAt(step.x, step.y);
    if (c && c.civId !== u.civId) return;
    const bx = u.x;
    const by = u.y;
    if (!game.moveUnit(u, step.x, step.y)) return;
    if (u.x === bx && u.y === by) return;
  }
}
