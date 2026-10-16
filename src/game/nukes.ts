/**
 * Civ II nuclear weapons: the Nuclear Missile (and the Agent's suitcase nuke), SDI
 * Defense, fallout, nuclear winter, Nuclear Plant meltdowns and the AI's (rare) use
 * of the bomb. Game keeps thin wrappers (launchNuke / detonateNuke) so the UI and
 * tests reach these through the engine.
 */
import type { Game } from './game';
import type { City, CivState, Unit } from './types';
import { BARBARIAN_CIV_ID, CIVS, UNIT_TYPES } from './types';
import { onCityShrinkAssign } from './economy';
import { isLand } from './map';
import { adjustAttitude, adjustReputation, areAtWar, declareWar } from './diplomacy';
import { tileAt, wrapX, cheb } from './geo';
import { landAssets, type LandAssets } from './pollution';
import { plural } from './plural';

/** SDI Defense protects every tile within this many tiles of the city (Civ II: 3). */
export const SDI_RADIUS = 3;
/** Share of land tiles in the blast that take fallout. */
const FALLOUT_CHANCE = 0.5;
/** Fallout tiles on the map needed before nuclear winter can strike. */
export const NUCLEAR_WINTER_THRESHOLD = 6;


/** Nuclear weapons are available to everyone once any civ has built the Manhattan Project. */
export function manhattanBuilt(game: Game): boolean {
  return game.cities.some((c) => c.buildings.includes('manhattan'));
}

/** SDI city (not the attacker's, not allied) guarding (x, y), if any. */
export function sdiGuard(game: Game, attackerCivId: number, x: number, y: number): City | null {
  for (const c of game.cities) {
    if (c.civId === attackerCivId || game.alliedWith(attackerCivId, c.civId)) continue;
    if (!c.buildings.includes('sdi')) continue;
    if (cheb(game.map, c.x, c.y, x, y) <= SDI_RADIUS) return c;
  }
  return null;
}

/** Owner of what a nuke at (x, y) would hit (city first, then units), or null. */
export function nukeVictim(game: Game, x: number, y: number): number | null {
  const city = game.cityAt(x, y);
  if (city) return city.civId;
  const u = game.unitsAt(x, y)[0];
  return u ? u.civId : null;
}

/**
 * The blast (Civ II): every unit within 1 tile dies (the attacker's own too), every
 * city in the 3×3 loses half its people, and fallout covers about half the land.
 * Returns a summary line.
 */
export function detonate(game: Game, x: number, y: number, byCivId: number): string {
  let killed = 0;
  const hitCities: City[] = [];
  const victims = new Set<number>();
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = wrapX(game.map, x + dx);
      const ty = y + dy;
      const t = tileAt(game.map, tx, ty);
      if (!t) continue;
      for (const u of game.units.filter((o) => o.x === tx && o.y === ty)) {
        if (!game.units.includes(u)) continue;
        if (u.civId !== byCivId) victims.add(u.civId);
        game.removeUnit(u);
        killed++;
        if (game.selectedUnitId === u.id) game.selectedUnitId = null;
      }
      const c = game.cityAt(tx, ty);
      if (c) {
        hitCities.push(c);
        if (c.civId !== byCivId) victims.add(c.civId);
        c.size = Math.max(1, Math.ceil(c.size / 2));
        c.food = 0;
        c.worked = c.worked.slice(0, c.size);
        onCityShrinkAssign(c, game.map); // TURN-REARRANGE-STARVES-CITY: size changed
      }
      if (isLand(t) && !c && game.rng.chance(FALLOUT_CHANCE)) t.fallout = true;
    }
  }
  for (const c of hitCities) game.refreshCityMood(c);
  condemn(game, byCivId, [...victims]);
  const where = hitCities.length ? hitCities.map((c) => c.name).join(', ') : `(${x},${y})`;
  return `Nuclear detonation at ${where}! ${killed} unit${killed === 1 ? '' : 's'} destroyed${hitCities.length ? '; population halved' : ''}.`;
}

/**
 * Global condemnation (Civ II): every civ's attitude to the attacker collapses, the
 * attacker's reputation falls, and each victim goes to war with it.
 */
export function condemn(game: Game, byCivId: number, victims: number[]): void {
  const by = game.civs[byCivId];
  if (!by || by.isBarbarian) return;
  for (const c of game.civs) {
    if (!c.alive || c.isBarbarian || c.id === byCivId) continue;
    adjustAttitude(c, byCivId, victims.includes(c.id) ? -60 : -30);
  }
  adjustReputation(game, byCivId, -25);
  for (const v of victims) {
    const vc = game.civs[v];
    if (!vc || vc.isBarbarian || v === BARBARIAN_CIV_ID) continue;
    if (!areAtWar(by, vc)) declareWar(vc, by);
  }
}

/**
 * Nuclear winter (Civ II's fallout climate change): fallout left lying around builds
 * pressure; past the threshold, land cools (grassland/plains/forest → tundra, jungle
 * and swamp → tundra, desert → plains) and the fallout counter resets partly.
 */
export function tickNuclearWinter(game: Game, report?: { cooled?: number; tiles?: { x: number; y: number; before?: LandAssets }[] }): string | null {
  const state = (game.nuclearWinter ??= { pressure: 0, events: 0 });
  let fallout = 0;
  for (const row of game.map.tiles) for (const t of row) if (t.fallout) fallout++;
  if (fallout < NUCLEAR_WINTER_THRESHOLD) {
    state.pressure = Math.max(0, state.pressure - 1);
    return null;
  }
  state.pressure += fallout;
  if (state.pressure < 60 || !game.rng.chance(0.25)) return null;
  state.pressure = 0;
  state.events += 1;
  const land = game.map.tiles.flat().filter((t) => isLand(t) && !game.cityAt(t.x, t.y));
  let cooled = 0;
  for (let i = 0; i < Math.min(land.length, 8 + fallout) && cooled < 12; i++) {
    const t = land[game.rng.int(land.length)]!;
    const to =
      t.terrain === 'desert'
        ? 'plains'
        : t.terrain === 'grassland' || t.terrain === 'plains' || t.terrain === 'forest' || t.terrain === 'jungle' || t.terrain === 'swamp'
          ? 'tundra'
          : null;
    if (!to) continue;
    const before = landAssets(t);
    game.convertTerrain(t, to);
    cooled++;
    report?.tiles?.push({ x: t.x, y: t.y, before });
  }
  if (report) report.cooled = cooled;
  return `Nuclear winter! Fallout darkens the skies and ${plural(cooled, 'land tile')} ${cooled === 1 ? 'freezes' : 'freeze'}.`;
}

/**
 * Civ II meltdown: a city with a Nuclear Plant in civil disorder may melt down unless
 * its civ knows Fusion Power (half the population lost, fallout around the city).
 */
export function checkMeltdowns(game: Game, civ: CivState, inDisorder: (c: City) => boolean): string[] {
  const out: string[] = [];
  if (civ.techs.includes('fusion_power')) return out;
  for (const c of game.cities) {
    if (c.civId !== civ.id || !c.buildings.includes('nuclear_plant') || !inDisorder(c)) continue;
    if (!game.rng.chance(1 / 3)) continue;
    c.size = Math.max(1, Math.ceil(c.size / 2));
    c.buildings = c.buildings.filter((b) => b !== 'nuclear_plant');
    c.worked = c.worked.slice(0, c.size);
    onCityShrinkAssign(c, game.map); // TURN-REARRANGE-STARVES-CITY: size changed
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const t = tileAt(game.map, c.x + dx, c.y + dy);
        if (t && isLand(t) && !(dx === 0 && dy === 0) && game.rng.chance(0.3)) t.fallout = true;
      }
    }
    game.refreshCityMood(c);
    out.push(`Meltdown! The Nuclear Plant in ${c.name} melts down: half the city dies and fallout spreads.`);
  }
  return out;
}

/**
 * AI nuclear doctrine: rare and sensible. A civ at war that holds a Nuclear Missile
 * uses it only on an enemy city of size ≥ 8 (or one holding 4+ units) within reach,
 * not guarded by SDI, and only when it is already losing ground or the target
 * threatens its capital. Each civ fires at most once every 20 turns.
 */
export function aiNuclearStrike(game: Game, civId: number): void {
  const civ = game.civs[civId];
  if (!civ || civ.isBarbarian || !civ.alive) return;
  const nukes = game.units.filter((u) => u.civId === civId && UNIT_TYPES.find((t) => t.id === u.typeId)?.nuclear && u.movesLeft > 0);
  if (!nukes.length) return;
  const mem = (game.nukeUse ??= {});
  if ((mem[civId] ?? -999) > game.turn - 20) return;
  const mine = game.cities.filter((c) => c.civId === civId);
  const enemyCities = game.cities.filter((c) => c.civId !== civId && c.civId !== BARBARIAN_CIV_ID && areAtWar(civ, game.civs[c.civId]!));
  if (!enemyCities.length || !mine.length) return;
  // Losing ground: fewer cities than the strongest enemy, or an enemy army near our capital.
  const capital = mine.find((c) => c.buildings.includes('palace')) ?? mine[0]!;
  const enemyIds = new Set(enemyCities.map((c) => c.civId));
  const strongest = Math.max(...[...enemyIds].map((id) => game.cities.filter((c) => c.civId === id).length));
  const threatened = game.units.some((u) => enemyIds.has(u.civId) && cheb(game.map, u.x, u.y, capital.x, capital.y) <= 3);
  if (mine.length >= strongest && !threatened) return;
  for (const n of nukes) {
    const reach = Math.min(n.movesLeft, n.fuel) + 1;
    let best: City | null = null;
    let bs = 0;
    for (const c of enemyCities) {
      if (cheb(game.map, c.x, c.y, n.x, n.y) > reach) continue;
      if (sdiGuard(game, civId, c.x, c.y)) continue;
      // Never nuke next to our own cities or units.
      const ownNear =
        game.cities.some((o) => o.civId === civId && cheb(game.map, o.x, o.y, c.x, c.y) <= 1) ||
        game.units.some((u) => u.civId === civId && u.id !== n.id && cheb(game.map, u.x, u.y, c.x, c.y) <= 1);
      if (ownNear) continue;
      const garrison = game.unitsAt(c.x, c.y).length;
      if (c.size < 8 && garrison < 4) continue;
      const s = c.size * 2 + garrison * 3 + (c.buildings.includes('palace') ? 5 : 0);
      if (s > bs) {
        bs = s;
        best = c;
      }
    }
    if (!best) continue;
    game.tryAirAction(n, best.x, best.y);
    mem[civId] = game.turn;
    return;
  }
}

/** One-line description of the civ that fired, for logs. */
export function nukerName(civId: number): string {
  return CIVS[civId]?.name ?? 'Unknown';
}

export type { Unit };
