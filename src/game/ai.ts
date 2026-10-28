/**
 * Computer-player brain (Civ II–style): expansion with scored city sites,
 * settler terrain work, garrisons that upgrade over time, stacked offensives,
 * era-aware build orders, tax/lux management and goal-directed research.
 *
 * Determinism: all randomness goes through `game.rng`. Per-civ memory lives in a
 * WeakMap keyed by the Game (not persisted — it is rebuilt from the board after load).
 */
import type { City, CivState, Tile, Unit } from './types';
import { UNIT_TYPES, BUILDINGS, BARBARIAN_CIV_ID, TECHS, TERRAIN_YIELD } from './types';
import type { Game } from './game';
import { findPath, landStepCost } from './pathfinding';
import { isLand, isCoastal, isOcean } from './map';
import { unlockedUnits, unlockedBuildings, availableTechs, ensureResearching, RESEARCH_GOALS, SPACE_GOALS } from './tech';
import {
  areAtWar,
  declareWar,
  meet,
  civPower,
  effectiveAttitude,
  ensureDiplo,
  personalityOf,
  queueDiploEvent,
  recordWarDeclaration,
  senateBlocksWar,
  spaceTargetCity,
  treatyState,
  pairKey,
  type Personality,
} from './diplomacy';
import { aiConsiderPeace, aiConsiderTreaty, aiContactHuman, aiDealWithAIs, warSpeech } from './aiDiplo';
import {
  runNaval,
  navalProduction,
  navalUrgentProduction,
  isInvasionShipFor,
  invasionAgainst,
  sharesLandmass,
  reachableBySea,
  landId,
  typeStackOddsVsCity,
  colonySeats,
  colonyUrgentProduction,
  isColonist,
  isColonyShipFor,
  requestColonyPassage,
  type ColonyHooks,
  type NavalHost,
} from './aiNaval';
import { startRevolution, availableGovernments, freeUnitsPerCity, activeGovernment } from './government';
import {
  setLuxRate,
  setScienceRate,
  calcCityYield,
  isInDisorder,
  arrangeCity,
  civBuildingMaintenance,
  isWorkableOffset,
  tileBaseYield,
  irrigationBonus,
} from './economy';
import { difficultyProfile, type DifficultyProfile } from './difficulty';
import { isSpyUnit, runAiSpies, aiSpyProduction } from './aiSpy';
import { cityPollution } from './pollution';
import { aiShouldLaunch } from './space';
import { demandMultiplier, routesOf, MAX_ROUTES, MIN_ROUTE_DISTANCE } from './trade';
import {
  utype,
  isMilitaryLand,
  estimateAttackOdds,
  attackersNeededVs,
  landDistanceField,
  landPath,
  cheb,
  topDefender,
} from './aiNav';
import { tileAt, wrapX, dist, adx } from './geo';

// ---------------------------------------------------------------------------
// Memory & context
// ---------------------------------------------------------------------------

type ImproveKind = 'irrigation' | 'mine' | 'road' | 'clean';

interface Army {
  targetCityId: number;
  stageCityId: number;
  members: number[];
  marching: boolean;
  formedTurn: number;
  /** Consecutive turns next to the target without a worthwhile attack. */
  stuck: number;
  /** Closest any member has come to the target, and turns since it improved. */
  bestDist: number;
  /** Farthest main-body member's best distance (laggards catching up = progress). */
  bestLag?: number;
  idle: number;
}

interface CivMemory {
  settlerTarget: Map<number, number>;
  workerJob: Map<number, { idx: number; kind: ImproveKind }>;
  explorerId: number | null;
  army: Army | null;
  lastGovChange: number;
  warStart: Record<number, number>;
  lastPeace: Record<number, number>;
  /** Turn the last settler search came up empty (expansion room exhausted). */
  noSitesTurn: number;
  /** Nothing left to explore on reachable land. */
  exploreDone: boolean;
  /** Cities an army failed to reach/take recently (city id → retry turn). */
  badTargets: Map<number, number>;
  /** Planned war: build up an army first, then declare. */
  warPlan: { civId: number; since: number } | null;
  /** Worker targets found unreachable (tile index → retry turn). */
  badJobs: Map<number, number>;
  /** Settlers/engineers kept for terrain work (never sent to found cities). */
  workerIds: Set<number>;
  /** Cities building a settler/engineer as a terrain crew (city id → turn chosen). */
  crewCities: Map<number, number>;
  /** Settler progress toward its site: best distance so far and turns without gain. */
  settlerProgress: Map<number, { d: number; n: number }>;
}

const MEMORY = new WeakMap<Game, Map<number, CivMemory>>();

function memFor(game: Game, civId: number): CivMemory {
  let m = MEMORY.get(game);
  if (!m) {
    m = new Map();
    MEMORY.set(game, m);
  }
  let c = m.get(civId);
  if (!c) {
    c = {
      settlerTarget: new Map(),
      workerJob: new Map(),
      explorerId: null,
      army: null,
      lastGovChange: -100,
      warStart: {},
      lastPeace: {},
      noSitesTurn: -1,
      exploreDone: false,
      badTargets: new Map(),
      warPlan: null,
      badJobs: new Map(),
      workerIds: new Set(),
      crewCities: new Map(),
      settlerProgress: new Map(),
    };
    m.set(civId, c);
  }
  return c;
}

interface Ctx {
  game: Game;
  civ: CivState;
  /** AUTO-ENGINEERS-WALK-INTO-BARBS: the last walkToward stopped short of a hostile's reach. */
  threatBlocked?: Unit | null;
  /** Worker search area, built once per AI turn (perf): worked tiles and city radii. */
  workArea?: { cities: number; worked: Set<number>; radius: number[] };
  civId: number;
  mem: CivMemory;
  diff: DifficultyProfile;
  cities: City[];
  /** Civ ids we fight (incl. barbarians). */
  enemies: Set<number>;
  /** Non-barbarian civs at war with us. */
  warCivs: number[];
  /** Enemy attack power near each city (by city id). */
  threat: Map<number, number>;
  unlockedUnits: Set<string>;
  unlockedBuildings: Set<string>;
  bestDefender: string;
  bestAttacker: string;
  /** Units already given a job this turn. */
  busy: Set<number>;
  /** Planned garrison count per city (units present or en route). */
  garrisonPlan: Map<number, number>;
  /** Units assigned to garrison duty this turn. */
  garrisonIds: Set<number>;
  /** Units the navy holds for an invasion (never taken as garrison). */
  reserved: Set<number>;
  /** Leader personality. */
  pers: Personality;
  /** Production requests already placed this turn (naval). */
  queued: Set<string>;
  /** Colonisation callbacks for the navy (built lazily). */
  colony?: ColonyHooks;
  /** Settler seats overseas convoys could fill this turn (cached). */
  colonySeatsCache?: number;
  /**
   * Gold left over at full tax after building upkeep (cached per AI turn, reduced as
   * pricey improvements are queued). Civ II upkeep (Colosseum 4, Factory 4 …) bankrupted
   * AIs that built everything; see affordableUpkeep.
   */
  upkeepHeadroom?: number;
  /** Total city trade this turn (set with upkeepHeadroom). */
  tradeTotal?: number;
  /** Most productive city this turn (topShieldCity). */
  topShieldCityId?: number;
}

/**
 * Can the treasury carry `maintenance` more gold a turn? (Civ II upkeep, build3.)
 * Pricey buildings need that much headroom at full tax; cheap ones only need the
 * empire not to be in deficit already (Temples always pass: they keep order).
 */
function affordableUpkeep(ctx: Ctx, maintenance: number, id = ''): boolean {
  // Order and clean air come first: Temples and the pollution fixes always pass.
  if (maintenance <= 0 || id === 'temple' || id === 'mass_transit' || id === 'recycling') return true;
  // tune: buildings that pay for themselves (trade, science, growth) pass on the cheap tier.
  const earns = id === 'library' || id === 'marketplace' || id === 'harbor' || id === 'aqueduct' || id === 'sewer';
  // A University pays for itself once half the trade goes to science.
  if (id === 'university' && ctx.civ.scienceRate >= 5) return true;
  if (ctx.upkeepHeadroom === undefined) {
    let trade = 0;
    for (const c of ctx.cities) trade += Math.max(0, calcCityYield(c, ctx.game.map, ctx.civ, capitalDist(ctx, c), ctx.game.cities).trade);
    // Keep upkeep under ~45% of trade so the AI can still run a real science rate.
    ctx.upkeepHeadroom = Math.floor(trade * 0.45) - civBuildingMaintenance(ctx.game.cities, ctx.civId, ctx.civ);
    ctx.tradeTotal = trade;
  }
  // tune: no "rich" bypass any more. A treasury fat from a low science rate bought
  // upkeep that then kept the science rate low (70% of trade went to upkeep).
  // tune: every other building must fit the upkeep budget too. Cheap ones (Granary,
  // Courthouse, Barracks) passing freely let upkeep climb to ~90% of trade, pinning
  // late Republics at a 20-30% science rate.
  if (maintenance >= 3 || !earns) return ctx.upkeepHeadroom - maintenance >= 0;
  return true;
}

/** Broke: in deficit at full tax with a thin treasury (Coinage time). */
function broke(ctx: Ctx): boolean {
  affordableUpkeep(ctx, 99, 'probe');
  // Upkeep beyond all our trade (headroom is measured against 45% of it).
  const deficit = -((ctx.upkeepHeadroom ?? 0) + Math.floor((ctx.tradeTotal ?? 0) * 0.55));
  return deficit > 0 && ctx.civ.gold < 30 + ctx.cities.length * 5;
}

const alive = (game: Game, u: Unit) => game.units.includes(u);

function isSettlerUnit(u: Unit): boolean {
  return !!utype(u.typeId)?.settler;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Run one AI turn for `civId`. The human seat is skipped unless `opts.forceSeat`
 * (headless sims / autoplay) asks the AI to drive it.
 */
export function runAI(game: Game, civId: number, opts?: { forceSeat?: boolean }): void {
  if (civId === game.config.playerCivId && !opts?.forceSeat) return;
  const civ = game.civs[civId];
  if (!civ || !civ.alive || civ.isBarbarian) return;

  const ctx = buildCtx(game, civ);
  manageGovernment(ctx);
  manageResearch(ctx);
  manageDiplomacy(ctx);
  manageUnits(ctx);
  // Cities may have been captured/founded during unit moves.
  ctx.cities = game.cities.filter((c) => c.civId === civId);
  pruneUpkeep(ctx);
  manageCities(ctx);
  manageMood(ctx);
  manageRates(ctx);
  // The luxury rate may have changed: re-arrange any city that now riots.
  for (const city of ctx.cities) if (evalDisorder(ctx, city)) arrangeForOrder(ctx, city);
  spendGold(ctx);
  // tune: the engine's launch loop skips the human seat; when the AI drives that seat
  // (headless sims, autoplay) it decides the launch too.
  if (opts?.forceSeat && civId === game.config.playerCivId && civ.space && civ.space.launchedTurn == null && !civ.space.lost) {
    const flying = game.civs.filter((c) => c.space?.launchedTurn != null && !c.space.lost).map((c) => c.space!.arrivalTurn!);
    const rival = flying.length ? Math.min(...flying) : null;
    if (aiShouldLaunch(civ, rival, game.turn, game.year) && game.spaceshipStatus(civId).canLaunch) game.launchSpaceship(civId);
  }
}

/**
 * Civ II AIs buy what they need: rush settlers, emergency defenders and key
 * improvements whenever the treasury is above a small reserve.
 */
function spendGold(ctx: Ctx): void {
  const { game, civ } = ctx;
  const reserve = 30 + ctx.cities.length * 6;
  const priority = (city: City): number => {
    const p = city.production;
    if (!p) return -1;
    const need = garrisonNeed(ctx, city);
    const have = ctx.garrisonPlan.get(city.id) ?? 0;
    const threat = ctx.threat.get(city.id) ?? 0;
    const unit = UNIT_TYPES.find((u) => u.id === p);
    if (unit?.role === 'military' && have < need) return threat > 0 ? 100 : 60;
    if (isInvasionShipFor(game, civ.id, city, p)) return 65;
    if (isColonyShipFor(game, civ.id, city, p)) return 68;
    if (p === 'walls' && threat > 0) return 90;
    if (p === 'settler') return 70;
    if (p === 'temple' && city.specialists.entertainer > 0) return 50;
    if (p === 'granary' || p === 'temple' || p === 'library' || p === 'marketplace') return 30;
    // tune: the space race is bought, not just built (Civ II AIs pour gold into parts).
    if (p.startsWith('ss_')) return 55;
    if (p === 'apollo') return 45;
    if (BUILDINGS.find((b) => b.id === p)?.wonder) return -1;
    return unit ? 10 : 20;
  };
  const ranked = ctx.cities
    .map((c) => ({ c, p: priority(c) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || a.c.id - b.c.id);
  let bought = 0;
  for (const { c, p } of ranked) {
    if (bought >= (spaceRaceMode(ctx) ? 5 : 3)) break;
    const info = game.hurryInfo(c);
    if (!info.ok) continue;
    // Emergency buys may dip into the reserve (and ship parts into half of it).
    const floor = p >= 90 ? 0 : p === 55 ? Math.floor(reserve / 2) : reserve;
    if (civ.gold - info.cost < floor) continue;
    // Do not pay a premium for nearly-finished work.
    if (p < 90 && info.cost > game.prodCost(c.production!) * 2.5) continue;
    // Civ II: bought items complete at turn end.
    if (game.buyProduction(c).ok) bought++;
  }
}

/**
 * Shed units the empire cannot usefully carry (tune). Civ II AIs under the Republic and
 * Democracy pay a shield per unit, and idle settlers eat food: without this, late AIs
 * fielded 20+ settlers and a peacetime army that ate most of their production.
 * 1. Once the land is full, settlers beyond the terrain crews join a city (or disband).
 * 2. At peace, military units outside the garrisons are disbanded while their home
 *    city pays more support than a quarter of its production.
 */
function pruneUpkeep(ctx: Ctx): void {
  const { game, civId, mem } = ctx;
  if ((game.turn + civId) % 3 !== 0) return;
  const mine = game.units.filter((u) => u.civId === civId && u.embarkedOn === null);
  if (!homeOpen(ctx)) {
    const settlers = mine
      .filter((u) => isSettlerUnit(u) && !mem.settlerTarget.has(u.id))
      .sort((a, b) => Number(!!utype(a.typeId).engineer) - Number(!!utype(b.typeId).engineer) || a.id - b.id);
    // Terrain crews plus the seats overseas convoys can fill.
    let surplus = settlers.length - (wantWorkerCount(ctx) + 1 + colonySeatsFor(ctx));
    for (const u of settlers) {
      if (surplus <= 0) break;
      const city = game.cityAt(u.x, u.y);
      if (city && city.civId === civId && quietly(game, () => game.joinCity(u))) {
        surplus--;
        continue;
      }
      if (!city) {
        // Head home to join; disband only far-flung extras.
        const home = nearestCity(game, ctx.cities, u.x, u.y);
        if (home && cheb(game.map, home.x, home.y, u.x, u.y) <= 6) {
          mem.workerJob.delete(u.id);
          mem.workerIds.delete(u.id);
          walkToward(ctx, u, home.x, home.y);
          if (alive(game, u) && game.cityAt(u.x, u.y)?.civId === civId && quietly(game, () => game.joinCity(u))) surplus--;
          continue;
        }
      }
      game.removeUnit(u);
      surplus--;
    }
  }
  if (ctx.warCivs.length || mem.warPlan) return;
  const armyIds = new Set(mem.army?.members ?? []);
  for (const city of ctx.cities) {
    const sup = game.citySupportCost(city);
    if (sup.shields <= (ctx.civ.techs.includes('space_flight') ? 0 : 1)) continue;
    const y = calcCityYield(city, game.map, ctx.civ, capitalDist(ctx, city), game.cities);
    const gross = y.shields + (y.upkeepShields ?? 0);
    // tune: in the space age every idle shield goes to the ship.
    const spaceAge = ctx.civ.techs.includes('space_flight');
    let excess = spaceAge ? sup.shields : sup.shields - Math.max(1, Math.floor(gross / 4));
    if (excess <= 0) continue;
    const extras = mine
      .filter(
        (u) =>
          u.homeCityId === city.id &&
          isMilitaryLand(u) &&
          !ctx.garrisonIds.has(u.id) &&
          !armyIds.has(u.id) &&
          !ctx.reserved.has(u.id) &&
          alive(game, u)
      )
      .sort((a, b) => utype(a.typeId).attack + utype(a.typeId).defense - (utype(b.typeId).attack + utype(b.typeId).defense) || a.id - b.id);
    for (const u of extras) {
      if (excess <= 0) break;
      game.removeUnit(u);
      excess--;
    }
  }
}

function buildCtx(game: Game, civ: CivState): Ctx {
  const civId = civ.id;
  const cities = game.cities.filter((c) => c.civId === civId);
  const enemies = new Set<number>();
  const warCivs: number[] = [];
  for (const id of civ.atWar) {
    const o = game.civs[id];
    if (!o || !o.alive) continue;
    enemies.add(id);
    if (id !== BARBARIAN_CIV_ID) warCivs.push(id);
  }
  enemies.add(BARBARIAN_CIV_ID);
  const threat = new Map<number, number>();
  const hostile = game.units.filter(
    (u) => enemies.has(u.civId) && u.embarkedOn === null && utype(u.typeId).attack > 0
  );
  for (const c of cities) {
    let t = 0;
    for (const u of hostile) {
      const d = cheb(game.map, u.x, u.y, c.x, c.y);
      if (d <= 3) t += utype(u.typeId).attack;
      else if (d <= 5) t += utype(u.typeId).attack * 0.4;
    }
    threat.set(c.id, t);
  }
  // Build 2: legacy / barbarian-only types (Tank, Legion, Barbarian Leader) are never built.
  const uu = new Set(unlockedUnits(civ).filter((id) => !UNIT_TYPES.find((t) => t.id === id)?.unbuildable));
  const land = UNIT_TYPES.filter(
    (u) => uu.has(u.id) && u.domain === 'land' && u.role === 'military' && u.id !== 'marines'
  );
  const bestDef =
    [...land].sort((a, b) => b.defense - a.defense || a.cost - b.cost)[0]?.id ?? 'warrior';
  // tune: weigh raw attack over speed so the strike force is siege-grade (Catapult,
  // Cannon, Artillery, Howitzer) against walled Civ II garrisons, not fast Knights.
  const bestAtk =
    [...land].sort(
      (a, b) => b.attack + b.moves * 0.25 - (a.attack + a.moves * 0.25) || a.cost - b.cost
    )[0]?.id ?? 'warrior';
  return {
    game,
    civ,
    civId,
    mem: memFor(game, civId),
    diff: difficultyProfile(game.config.difficulty),
    cities,
    enemies,
    warCivs,
    threat,
    unlockedUnits: uu,
    unlockedBuildings: new Set(unlockedBuildings(civ)),
    bestDefender: bestDef,
    bestAttacker: bestAtk,
    busy: new Set(),
    garrisonPlan: new Map(),
    garrisonIds: new Set(),
    reserved: new Set(),
    pers: personalityOf(civId),
    queued: new Set(),
  };
}

/**
 * One automated worker step (player "Auto" order, Civ II automated settlers):
 * the AI worker logic picks and walks to a job, then starts it.
 */
export function autoWorkUnit(game: Game, unit: Unit): void {
  const civ = game.civs[unit.civId];
  if (!civ || !civ.alive) return;
  const ctx = buildCtx(game, civ);
  aiWorker(ctx, unit, ctx.cities);
}

// ---------------------------------------------------------------------------
// Government & research
// ---------------------------------------------------------------------------

function manageGovernment(ctx: Ctx): void {
  const { civ, game, mem } = ctx;
  if (civ.anarchyTurns > 0 || civ.pendingGovernment) return;
  if (game.turn - mem.lastGovChange < 40) return;
  const avail = new Set<string>(availableGovernments(civ).map((g) => g.id));
  const mil = ctx.pers.militarism;
  // tune: only militaristic leaders (or neutral ones at war) keep a war government. Before,
  // every neutral leader at Prince+ counted as warlike and sat in Monarchy all game at a
  // 30% science rate, so few civs ever reached the space race.
  const warlike = mil > 0 || (mil === 0 && ctx.warCivs.length > 0);
  // A militaristic civ long at peace still takes the Republic's trade until Communism.
  const lastWar = Math.max(-100, ...Object.values(mem.warStart));
  const calm = !ctx.warCivs.length && !mem.warPlan && game.turn - lastWar > 40 && game.turn > 150;
  const prefer = warlike
    ? calm && mil <= 1
      ? ['collective', 'senate', 'monarchy']
      : ['collective', 'monarchy', 'creed']
    : ['commonwealth', 'senate', 'monarchy'];
  const pick = prefer.find((id) => avail.has(id));
  if (!pick || pick === civ.government) return;
  // tune: a Republic/Democracy does not throw itself into anarchy over a passing war;
  // only Communism (for a militaristic leader) is worth leaving it for.
  if ((civ.government === 'senate' || civ.government === 'commonwealth') && !(mil > 0 && pick === 'collective')) {
    if (!(civ.government === 'senate' && pick === 'commonwealth')) return;
  }
  // Only switch when it is a real upgrade over the current regime.
  const rank = (id: string) => (prefer.indexOf(id) === -1 ? 99 : prefer.indexOf(id));
  if (rank(civ.government) <= rank(pick)) return;
  if (!game.rng.chance(civ.government === 'autocracy' ? 0.3 : 0.08)) return;
  startRevolution(civ, pick as CivState['government']);
  mem.lastGovChange = game.turn;
}

const MILITARY_GOALS = ['bronze_working', 'warrior_code', 'iron_working', 'feudalism', 'gunpowder', 'conscription'];

/** First not-yet-known prerequisite of `goal` that is researchable now. */
function stepTowardTech(
  civ: CivState,
  goal: string,
  avail: Set<string>,
  seen = new Set<string>()
): string | null {
  if (civ.techs.includes(goal) || seen.has(goal)) return null;
  seen.add(goal);
  if (avail.has(goal)) return goal;
  const def = TECHS.find((t) => t.id === goal);
  if (!def) return null;
  for (const r of def.requires) {
    const s = stepTowardTech(civ, r, avail, seen);
    if (s) return s;
  }
  return null;
}

function manageResearch(ctx: Ctx): void {
  const { civ } = ctx;
  ensureResearching(civ);
  if (civ.researching && !civ.techs.includes(civ.researching)) return;
  const avail = availableTechs(civ);
  if (!avail.length) return;
  const ids = new Set(avail.map((t) => t.id));
  let pick: string | null = null;
  // At war with poor defenders → rush the next military tech.
  if (ctx.warCivs.length && utype(ctx.bestDefender).defense < 4) {
    for (const g of MILITARY_GOALS) {
      pick = stepTowardTech(civ, g, ids);
      if (pick) break;
    }
  }
  // Boxed in on our landmass: ships to settle overseas (Map Making, then Seafaring
  // so Triremes may cross open water, then Navigation for bigger hulls).
  if (!pick && ctx.cities.some((c) => isCoastal(ctx.game.map, c.x, c.y)) && boxedInAtHome(ctx)) {
    const goals = ['map_making', 'seafaring'];
    if (ctx.game.turn >= 120 && colonySeatsFor(ctx) > 0) goals.push('navigation');
    for (const g of goals) {
      pick = stepTowardTech(civ, g, ids);
      if (pick) break;
    }
  }
  // Seafaring civs (unmet rivals, or rivals only across the water) need ships.
  if (!pick && ctx.game.turn >= 20 && ctx.cities.some((c) => isCoastal(ctx.game.map, c.x, c.y))) {
    const others = ctx.game.civs.filter(
      (o) => o.id !== civ.id && o.alive && !o.isBarbarian && o.inGame !== false
    );
    const unmet = others.some((o) => !civ.met.includes(o.id));
    const overseas = others.some((o) => !sharesLandmass(ctx.game, civ.id, o.id));
    if (unmet || (overseas && (ctx.warCivs.length || ctx.pers.aggression > 0 || ctx.game.turn >= 90))) {
      for (const g of unmet ? ['map_making', 'seafaring'] : ['map_making', 'seafaring', 'navigation']) {
        pick = stepTowardTech(civ, g, ids);
        if (pick) break;
      }
    }
  }
  if (!pick) {
    // Civ II AI research: the next few steps on the goal list, weighed by each advance's
    // rules.txt AI value and its civilized(+)/militaristic(−) modifier for this leader.
    const lean = ctx.pers.militarism > 0 ? -1 : ctx.pers.militarism < 0 ? 1 : 0;
    const cands: string[] = [];
    // tune: from Electricity on, the space race is the research plan (Civ II AIs
    // beeline Space Flight); other advances fill in only when that path is blocked.
    const goals = civ.techs.includes('electricity') ? [...SPACE_GOALS, ...RESEARCH_GOALS] : RESEARCH_GOALS;
    for (const g of goals) {
      const step = stepTowardTech(civ, g, ids);
      if (step && !cands.includes(step)) cands.push(step);
      if (cands.length >= 3) break;
    }
    let bs = -Infinity;
    cands.forEach((id, i) => {
      const t = TECHS.find((x) => x.id === id);
      const s = (t?.aiValue ?? 3) + (t?.civMod ?? 0) * lean - i * 2;
      if (s > bs) {
        bs = s;
        pick = id;
      }
    });
  }
  if (!pick) {
    const sorted = [...avail].sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
    pick = sorted[0]!.id;
  }
  civ.researching = pick;
}

/** No city sites left on our landmass (recently), or the home island is small. */
function boxedInAtHome(ctx: Ctx): boolean {
  const { game, mem } = ctx;
  if (mem.noSitesTurn >= 0 && game.turn - mem.noSitesTurn < 40) return true;
  if (game.turn < 25) return false;
  const cap = ctx.cities.find((c) => c.buildings.includes('palace')) ?? ctx.cities[0];
  if (!cap) return false;
  const home = landId(game, cap.x, cap.y);
  let n = 0;
  for (let y = 0; y < game.map.height; y++) {
    for (let x = 0; x < game.map.width; x++) if (landId(game, x, y) === home) n++;
  }
  return n < 90;
}

// ---------------------------------------------------------------------------
// Diplomacy: occasional wars of opportunity, peace when it goes badly
// ---------------------------------------------------------------------------

function manageDiplomacy(ctx: Ctx): void {
  const { game, civ, mem, diff, pers } = ctx;
  const pid = game.config.playerCivId;
  const d = ensureDiplo(game);
  const myUnits = game.units.filter((u) => u.civId === civ.id);
  const myPower = civPower(game, civ.id);
  const campaignCiv = mem.army?.marching
    ? game.cities.find((c) => c.id === mem.army!.targetCityId)?.civId ?? null
    : null;
  for (const other of game.civs) {
    if (other.id === civ.id || !other.alive || other.isBarbarian || !other.inGame) continue;
    const theirCities = game.cities.filter((c) => c.civId === other.id);
    // Contact: units within 2 tiles or cities within 5.
    if (!civ.met.includes(other.id)) {
      const theirUnits = game.units.filter((u) => u.civId === other.id);
      const close =
        myUnits.some((a) => theirUnits.some((b) => cheb(game.map, a.x, a.y, b.x, b.y) <= 2)) ||
        ctx.cities.some((a) => theirCities.some((b) => cheb(game.map, a.x, a.y, b.x, b.y) <= 5));
      if (close) game.log(meet(civ, other), 'diplomacy', null, [civ.id, other.id]);
      else continue;
    }
    const otherIsHuman = other.id === pid;
    if (areAtWar(civ, other)) {
      // DIPLO-AI-AUTO-PEACE: with the human this only queues an offer.
      if (aiConsiderPeace(game, civ, other, campaignCiv === other.id)) {
        mem.lastPeace[other.id] = game.turn;
        memFor(game, other.id).lastPeace[civ.id] = game.turn;
        ctx.warCivs = ctx.warCivs.filter((id) => id !== other.id);
        ctx.enemies.delete(other.id);
      }
      continue;
    }
    aiConsiderTreaty(game, civ, other);
    // Consider a war of opportunity.
    if (game.turn < diff.aiFirstWarTurn) continue;
    if (mem.warPlan) continue;
    const st = treatyState(game, civ, other.id);
    if (st === 'alliance' || st === 'ceasefire') continue;
    if (senateBlocksWar(game, civ, other.id)) continue;
    // tune: 30 -> 50 turns before re-opening a war on a recent foe (fewer, longer wars).
    if (game.turn - (mem.lastPeace[other.id] ?? -100) < 50) continue;
    if (game.turn - (d.lastCeasefire?.[pairKey(civ.id, other.id)] ?? -100) < 50) continue;
    if (!theirCities.length) continue;
    const runaway = d.runaway === other.id;
    // tune: one war of opportunity per 40 turns (Civ II AIs consolidate between wars).
    if (!runaway && game.turn - Math.max(-100, ...Object.values(mem.warStart)) < 40) continue;
    // tune: in the space age a civ builds its ship rather than opening new wars,
    // except against the runaway leader (whose capital holds its ship).
    if (civ.techs.includes('space_flight') && !runaway) continue;
    // One war at a time, except piling onto a runaway leader.
    if (ctx.warCivs.length && !runaway) continue;
    const neighbor = ctx.cities.some((a) =>
      theirCities.some((b) => cheb(game.map, a.x, a.y, b.x, b.y) <= 10)
    );
    const overland = neighbor && sharesLandmass(game, civ.id, other.id);
    const bySea = !overland && reachableBySea(game, civ.id, other.id) && game.turn >= diff.aiFirstWarTurn + 10;
    if (!neighbor && !bySea && !runaway) continue;
    const theirPower = civPower(game, other.id);
    // Boxed in (no city sites left): Civ II AIs turn to conquest for land.
    const boxedIn = mem.noSitesTurn >= 0 && game.turn - mem.noSitesTurn < 60;
    // tune: 1.5 -> 1.3 power ratio (Civ II AIs pick fights they can win, not only sure ones).
    const need = Math.max(1, 1.3 - pers.aggression * 0.2 - (runaway ? 0.35 : 0) - (boxedIn ? 0.2 : 0));
    if (myPower < Math.max(4, theirPower * need)) continue;
    // Only start wars our attackers can actually win: best odds of our best
    // attacker against their few nearest cities (coastal ones if overseas).
    const near = theirCities
      .filter((c) => overland || isCoastal(game.map, c.x, c.y))
      .map((c) => ({ c, d: Math.min(...ctx.cities.map((m) => cheb(game.map, m.x, m.y, c.x, c.y))) }))
      .sort((a, b) => a.d - b.d || a.c.id - b.c.id)
      .slice(0, 3);
    // Multi-round combat: judge by whether a 3-unit strike wears their garrison down
    // (a lone attacker rarely beats a fortified defender, but a stack does).
    let odds = 0;
    for (const { c } of near) odds = Math.max(odds, typeStackOddsVsCity(game, civ.id, ctx.bestAttacker, c, 3));
    if (odds < 0.55 && myPower < theirPower * 3) continue;
    const att = effectiveAttitude(game, civ.id, other.id);
    if (pers.aggression < 0 && att > (boxedIn ? 10 : -10) && !runaway) continue;
    // tune: 0.025 -> 0.015: fewer, better-prepared wars (Civ II AIs mass first).
    let p = 0.015 * diff.aiAggression * (boxedIn ? 2 : 1);
    p *= 1 + pers.aggression * 0.6;
    p *= att < -30 ? 2 : att < 0 ? 1.4 : att < 25 ? 1 : 0.35;
    if (st === 'peace') p *= 0.35;
    if (runaway) p *= 2.5;
    if (!overland) p *= 0.6;
    if (otherIsHuman) p *= 0.6;
    p *= 0.5 + Math.min(1, odds);
    if (!game.rng.chance(p)) continue;
    // Civ II AIs mass troops first and strike when ready.
    mem.warPlan = { civId: other.id, since: game.turn };
  }
  // Execute a planned war once enough strike units stand ready (or give up).
  const plan = mem.warPlan;
  if (plan) {
    const other = game.civs[plan.civId];
    if (
      !other ||
      !other.alive ||
      areAtWar(civ, other) ||
      game.turn - plan.since > (invasionAgainst(game, civ.id, plan.civId) ? 70 : 35) ||
      senateBlocksWar(game, civ, plan.civId) ||
      civ.alliances.includes(plan.civId)
    ) {
      mem.warPlan = null;
    } else {
      const strikers = game.units.filter(
        (u) => u.civId === civ.id && isMilitaryLand(u) && isAttacker(u)
      );
      const strike = strikers.length;
      const overland = sharesLandmass(game, civ.id, plan.civId);
      if (overland && strike >= ctx.cities.length + 3) {
        // tune: and enough to crack their nearest city (attackersNeededVs, +2 spare),
        // so the war opens with a capture rather than a stalemate.
        let nearest: City | null = null;
        let nd = Infinity;
        for (const c of game.cities) {
          if (c.civId !== plan.civId) continue;
          for (const m of ctx.cities) {
            const d0 = cheb(game.map, m.x, m.y, c.x, c.y);
            if (d0 < nd) {
              nd = d0;
              nearest = c;
            }
          }
        }
        let need = 0;
        if (nearest) {
          need = 99;
          for (const u of [...strikers].sort((a, b) => utype(b.typeId).attack - utype(a.typeId).attack || a.id - b.id).slice(0, 3)) {
            need = Math.min(need, neededVs(game, u, nearest.x, nearest.y));
          }
        }
        if (strike >= need + 2 || strike >= ctx.cities.length * 2 + 6) startWar(ctx, plan.civId);
      }
    }
  }
  // Coalitions, tech trades, allies' wars.
  const joined = aiDealWithAIs(game, civ, game.turn >= diff.aiFirstWarTurn && !ctx.warCivs.length);
  if (joined !== null) {
    mem.warStart[joined] = game.turn;
    ctx.enemies.add(joined);
    ctx.warCivs.push(joined);
  }
  if (civ.id !== pid) aiContactHuman(game, civ, diff.aiFirstWarTurn);
}

/** Declare a planned war (reputation hit if a treaty is broken). */
function startWar(ctx: Ctx, targetId: number): boolean {
  const { game, civ, mem } = ctx;
  const other = game.civs[targetId];
  if (!other || !other.alive || areAtWar(civ, other)) return false;
  if (senateBlocksWar(game, civ, targetId)) return false;
  const broke = treatyState(game, civ, targetId) !== 'none';
  mem.warPlan = null;
  recordWarDeclaration(game, civ.id, targetId, false);
  game.log(declareWar(civ, other), 'diplomacy', null, [civ.id, other.id]);
  if (other.id === game.config.playerCivId) {
    game.notifyDiplomacyAudio('war');
    queueDiploEvent(game, { from: civ.id, kind: 'declare-war', text: warSpeech(game, civ, broke) });
  }
  mem.warStart[other.id] = game.turn;
  memFor(game, other.id).warStart[civ.id] = game.turn;
  ctx.enemies.add(other.id);
  if (!ctx.warCivs.includes(other.id)) ctx.warCivs.push(other.id);
  return true;
}

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

function garrisonNeed(ctx: Ctx, city: City): number {
  const { game } = ctx;
  let need = 1;
  const threat = ctx.threat.get(city.id) ?? 0;
  if (threat > 0) need++;
  if (threat > 6) need++;
  if (
    ctx.warCivs.length &&
    game.cities.some(
      (c) => ctx.warCivs.includes(c.civId) && cheb(game.map, c.x, c.y, city.x, city.y) <= 8
    )
  ) {
    need++;
  }
  if (city.buildings.includes('palace') && ctx.cities.length >= 4) need = Math.max(need, 2);
  return Math.min(3, need);
}

function fortifyQuiet(unit: Unit): void {
  if (!unit.fortified) {
    unit.fortified = true;
    unit.fortifyTurns = 0;
  }
  unit.orders = 'fortify';
  unit.gotoPath = null;
  unit.movesLeft = 0;
}

/** Run an engine action while keeping its chatter out of the player's log. */
function quietly<T>(game: Game, fn: () => T): T {
  const last = game.logEntries[game.logEntries.length - 1];
  const status = game.statusMessage;
  const r = fn();
  while (game.logEntries.length && game.logEntries[game.logEntries.length - 1] !== last) {
    game.logEntries.pop();
  }
  game.statusMessage = status;
  return r;
}

/**
 * Walk `unit` toward (gx,gy) using up to all its moves. Never enters a tile with
 * foreign units or a foreign city (attack helpers handle those).
 * Returns true if it moved at least once.
 */
function walkToward(ctx: Ctx, unit: Unit, gx: number, gy: number, stopAt = 0): boolean {
  const { game } = ctx;
  if (cheb(game.map, unit.x, unit.y, gx, gy) <= stopAt) return false;
  // Never search the whole map for a goal at sea or on another landmass.
  const goal = tileAt(game.map, gx, gy);
  if (!goal || !isLand(goal)) return false;
  if (!sameLand(game, unit.x, unit.y, gx, gy, stopAt)) return false;
  // An occupied goal can never be a path end: aim for the best free tile next to it.
  if (stopAt >= 1 && game.unitsAt(gx, gy).some((o) => o.civId !== unit.civId)) {
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = wrapX(game.map, gx + dx);
        const ny = gy + dy;
        const t = tileAt(game.map, nx, ny);
        if (!t || !isLand(t)) continue;
        if (game.unitsAt(nx, ny).some((o) => o.civId !== unit.civId)) continue;
        const c = game.cityAt(nx, ny);
        if (c && c.civId !== unit.civId) continue;
        const d = cheb(game.map, nx, ny, unit.x, unit.y);
        if (d < bd) {
          bd = d;
          best = { x: nx, y: ny };
        }
      }
    }
    if (!best) return false;
    if (best.x === unit.x && best.y === unit.y) return false;
    gx = best.x;
    gy = best.y;
    stopAt = 0;
  }
  const path = landPath(game, unit, gx, gy);
  if (!path.length) return false;
  let moved = false;
  // Read once: moveUnit resets the unit's orders after the first step.
  const automated = unit.orders === 'auto';
  for (const step of path) {
    if (unit.movesLeft <= 0 || !alive(game, unit)) break;
    if (cheb(game.map, unit.x, unit.y, gx, gy) <= stopAt) break;
    if (game.unitsAt(step.x, step.y).some((u) => u.civId !== unit.civId)) break;
    const c = game.cityAt(step.x, step.y);
    if (c && c.civId !== unit.civId) break;
    // AUTO-ENGINEERS-WALK-INTO-BARBS: an automated worker never steps into a visible
    // hostile's reach (its move range, not just the tiles next to it).
    const threat = automated ? game.autoWorkThreat(unit, step.x, step.y) : null;
    if (threat) {
      ctx.threatBlocked = threat;
      break;
    }
    const bx = unit.x;
    const by = unit.y;
    if (!game.moveUnit(unit, step.x, step.y)) break;
    if (unit.x === bx && unit.y === by) break;
    moved = true;
  }
  return moved;
}

/** Is (gx,gy) — or, with stopAt ≥ 1, a tile next to it — on the landmass at (x,y)? */
function sameLand(game: Game, x: number, y: number, gx: number, gy: number, stopAt: number): boolean {
  const here = landId(game, x, y);
  if (here < 0) return true;
  if (landId(game, gx, gy) === here) return true;
  if (stopAt < 1) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = wrapX(game.map, gx + dx);
      const ny = gy + dy;
      if (nx < 0 || ny < 0 || nx >= game.map.width || ny >= game.map.height) continue;
      if (landId(game, nx, ny) === here) return true;
    }
  }
  return false;
}

/**
 * Like walkToward, but when zones of control leave no legal route it steps along
 * the plain land route and clears the blocking enemy with an attack if the odds allow.
 */
function forceAdvance(ctx: Ctx, unit: Unit, gx: number, gy: number, stopAt: number): void {
  const { game } = ctx;
  if (walkToward(ctx, unit, gx, gy, stopAt)) return;
  if (unit.movesLeft <= 0 || !alive(game, unit)) return;
  const blocked = new Set<number>();
  const w = game.map.width;
  for (const u of game.units) if (u.civId !== unit.civId) blocked.add(u.y * w + u.x);
  const path = findPath(
    game.map,
    unit.x,
    unit.y,
    gx,
    gy,
    (t) => isLand(t) && !blocked.has(t.y * w + t.x),
    (t, from) => Math.max(0.05, landStepCost(from, t))
  );
  const step = path[0];
  if (step && cheb(game.map, step.x, step.y, gx, gy) >= stopAt && game.moveUnit(unit, step.x, step.y)) return;
  strikeAdjacent(ctx, unit, 0.45);
}

function manageUnits(ctx: Ctx): void {
  const { game, civId, mem } = ctx;
  const mine = game.units.filter((u) => u.civId === civId && u.embarkedOn === null);

  // Forget dead units.
  const ids = new Set(mine.map((u) => u.id));
  for (const k of [...mem.settlerTarget.keys()]) if (!ids.has(k)) mem.settlerTarget.delete(k);
  for (const k of [...mem.workerJob.keys()]) if (!ids.has(k)) mem.workerJob.delete(k);
  for (const k of [...mem.workerIds]) if (!ids.has(k)) mem.workerIds.delete(k);
  for (const k of [...mem.settlerProgress.keys()]) if (!ids.has(k)) mem.settlerProgress.delete(k);
  // Terrain crews: keep about one settler per two cities (plus Engineers later) on
  // terrain work. Engineers always work; spare settlers fill the rest of the quota.
  {
    const want = wantWorkerCount(ctx);
    const expansionOpen = homeOpen(ctx) || colonySeatsFor(ctx) > 0;
    for (const u of mine) {
      if (utype(u.typeId).engineer) mem.workerIds.add(u.id);
    }
    for (const u of mine) {
      if (mem.workerIds.size >= want) break;
      if (!isSettlerUnit(u) || mem.workerIds.has(u.id) || mem.settlerTarget.has(u.id)) continue;
      if (isColonist(game, civId, u.id)) continue;
      // While land remains, only settlers built as crews stay home to work.
      const here = game.cityAt(u.x, u.y);
      if (expansionOpen && !(here && mem.crewCities.has(here.id))) continue;
      if (here) mem.crewCities.delete(here.id);
      mem.workerIds.add(u.id);
    }
    for (const [cid, t] of [...mem.crewCities]) if (game.turn - t > 40) mem.crewCities.delete(cid);
  }
  if (mem.explorerId !== null && !ids.has(mem.explorerId)) mem.explorerId = null;

  // CITY-ENEMY-STACK-NO-CAPTURE: units standing in an empty foreign city at war claim it.
  for (const u of mine) {
    const t = utype(u.typeId);
    if (t.domain !== 'land' || t.attack <= 0 || t.spy || u.movesLeft <= 0) continue;
    const here = game.cityAt(u.x, u.y);
    if (here && here.civId !== civId) {
      const garrison = game.unitsAt(u.x, u.y).filter((x) => x.civId === here.civId);
      if (!garrison.length && game.authorizeCityCapture(here, u)) {
        game.captureCity(here, u);
        u.movesLeft = 0;
      }
    }
  }

  // Settlers: found cities or improve terrain.
  for (const u of mine) {
    if (isSettlerUnit(u) && u.movesLeft > 0 && alive(game, u)) {
      ctx.busy.add(u.id);
      aiSettler(ctx, u);
    }
  }
  ctx.cities = game.cities.filter((c) => c.civId === civId);

  // Navy: exploration, escorts, bombardment and amphibious invasions.
  runNaval(ctx, {
    walk: (u, x, y, stopAt) => walkToward(ctx, u, x, y, stopAt ?? 0),
    isAttacker,
    fortify: fortifyQuiet,
    warPlanCiv: mem.warPlan?.civId ?? null,
    declareWar: (id) => startWar(ctx, id),
    armyIds: new Set(mem.army?.members ?? []),
    explorerId: mem.explorerId,
    colony: colonyHooks(ctx),
  });

  // Air / trade units: simple behaviors.
  for (const u of mine) {
    const t = utype(u.typeId);
    if (!alive(game, u) || u.movesLeft <= 0 || ctx.busy.has(u.id)) continue;
    if (t.caravan) {
      ctx.busy.add(u.id);
      aiCaravan(ctx, u);
    } else if (t.domain === 'air') {
      ctx.busy.add(u.id);
      const home = nearestCity(game, ctx.cities, u.x, u.y);
      if (home && (u.x !== home.x || u.y !== home.y)) game.tryAirAction(u, home.x, home.y);
    }
  }

  // AI-11: Envoys / Agents open embassies and, at war, steal advances or sabotage.
  const spies = mine.filter((u) => alive(game, u) && isSpyUnit(u) && !ctx.busy.has(u.id));
  for (const u of spies) ctx.busy.add(u.id);
  if (spies.length) runAiSpies(game, ctx.civ, spies);

  const military = mine.filter((u) => alive(game, u) && isMilitaryLand(u));
  planGarrisons(ctx, military);
  runArmy(ctx, military);
  runExplorer(ctx, military);
  runFreeUnits(ctx, military);
}

/**
 * Caravans help our wonder projects first (Civ II "Help build Wonder"), otherwise
 * carry goods to the most lucrative trade partner and open the route on arrival.
 */
function aiCaravan(ctx: Ctx, u: Unit): void {
  const { game } = ctx;
  // 1) Arrived: act on the city we stand in.
  const here = game.cityAt(u.x, u.y);
  if (here) {
    const opts = game.caravanOptions(u);
    if (opts.wonder.ok) {
      game.helpWonder(u);
      return;
    }
    const target = pickCaravanTarget(ctx, u);
    if (opts.trade.ok && target?.id === here.id) {
      game.establishTradeRoute(u);
      return;
    }
    // Routes full / not worth it: sell the cargo instead (Civ II "Enter marketplace").
    if (!opts.trade.ok && opts.market.ok && target?.id === here.id) {
      game.enterMarketplace(u);
      return;
    }
  }
  const target = pickCaravanTarget(ctx, u);
  if (!target) {
    const from = nearestCity(game, ctx.cities, u.x, u.y);
    if (from && (u.x !== from.x || u.y !== from.y)) walkToward(ctx, u, from.x, from.y);
    else game.removeUnit(u); // nowhere to go: disband
    return;
  }
  if (target.civId === ctx.civId) {
    walkToward(ctx, u, target.x, target.y);
  } else {
    walkToward(ctx, u, target.x, target.y, 1);
    if (alive(game, u) && u.movesLeft > 0 && cheb(game.map, u.x, u.y, target.x, target.y) === 1) {
      quietly(game, () => game.tryMoveOrAttack(u, target.x, target.y));
      if (alive(game, u) && game.caravanOptions(u).trade.ok) game.establishTradeRoute(u);
      else if (alive(game, u) && game.caravanOptions(u).market.ok) game.enterMarketplace(u);
    }
  }
  if (alive(game, u) && u.x === target.x && u.y === target.y) {
    const opts = game.caravanOptions(u);
    if (opts.wonder.ok) game.helpWonder(u);
    else if (opts.trade.ok) game.establishTradeRoute(u);
    else if (opts.market.ok) game.enterMarketplace(u);
  }
}

/** Nearest own wonder project (within reach), else the best trade destination. */
function pickCaravanTarget(ctx: Ctx, u: Unit): City | null {
  const { game } = ctx;
  let wonder: City | null = null;
  let wd = Infinity;
  for (const c of ctx.cities) {
    if (!c.production || !BUILDINGS.find((b) => b.id === c.production)?.wonder) continue;
    const d = cheb(game.map, c.x, c.y, u.x, u.y);
    if (d <= 16 && d < wd) {
      wd = d;
      wonder = c;
    }
  }
  if (wonder) return wonder;
  const from =
    ctx.cities.find((c) => c.id === u.homeCityId) ?? nearestCity(game, ctx.cities, u.x, u.y);
  if (!from) return null;
  let best: City | null = null;
  let bs = -Infinity;
  for (const c of game.cities) {
    if (c.id === from.id || c.civId === BARBARIAN_CIV_ID) continue;
    if (c.civId !== ctx.civId && (ctx.enemies.has(c.civId) || !ctx.civ.met.includes(c.civId))) continue;
    if (from.tradeRoutes.some((r) => r.toCityId === c.id)) continue;
    // Civ II: domestic routes (and marketplace sales) need 10+ tiles between the cities.
    const d = cheb(game.map, from.x, from.y, c.x, c.y);
    if (c.civId === ctx.civId && d < 10) continue;
    // Worth more far away, abroad and where our cargo is in demand; avoid endless treks.
    const trek = cheb(game.map, u.x, u.y, c.x, c.y);
    if (trek > 20) continue;
    const demand = demandMultiplier(c, game.map, u.commodity);
    const s = (d + 10) * (c.civId !== ctx.civId ? 2 : 1) * demand * (1 + c.size / 8) - trek * 0.8;
    if (s > bs) {
      bs = s;
      best = c;
    }
  }
  return best;
}

function nearestCity(game: Game, cities: City[], x: number, y: number): City | null {
  let best: City | null = null;
  let bd = Infinity;
  for (const c of cities) {
    const d = cheb(game.map, c.x, c.y, x, y);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

/** Choose garrisons, fortify them, and pull free units toward undefended cities. */
function planGarrisons(ctx: Ctx, military: Unit[]): void {
  const { game } = ctx;
  const armyIds = new Set(ctx.mem.army?.members ?? []);
  const defScore = (u: Unit) => utype(u.typeId).defense * 10 + (u.hp / u.maxHp) * 5 + u.veteran;

  const deficits: { city: City; missing: number }[] = [];
  for (const city of ctx.cities) {
    const need = garrisonNeed(ctx, city);
    const here = military
      .filter((u) => u.x === city.x && u.y === city.y && alive(game, u) && !ctx.reserved.has(u.id))
      .sort((a, b) => defScore(b) - defScore(a) || a.id - b.id);
    const keep = here
      .filter((u) => !armyIds.has(u.id) || !ctx.mem.army?.marching)
      .slice(0, need);
    for (const u of keep) {
      ctx.busy.add(u.id);
      ctx.garrisonIds.add(u.id);
      if (armyIds.has(u.id)) removeFromArmy(ctx, u.id);
      if (ctx.mem.explorerId === u.id) ctx.mem.explorerId = null;
      // A garrison may strike an adjacent weak attacker when a second defender remains.
      if (u.movesLeft > 0 && here.length > need) strikeAdjacent(ctx, u, 0.75);
      if (alive(game, u) && u.x === city.x && u.y === city.y) fortifyQuiet(u);
    }
    // Obsolete extras: disband when clearly outclassed and surplus.
    const bestDef = utype(ctx.bestDefender).defense;
    const bestAtk = utype(ctx.bestAttacker).attack;
    for (const u of here.slice(keep.length)) {
      if (armyIds.has(u.id) || ctx.busy.has(u.id)) continue;
      const t = utype(u.typeId);
      if (keep.length >= need && t.defense * 2 <= bestDef && t.attack * 2 <= bestAtk) {
        ctx.busy.add(u.id);
        game.removeUnit(u);
      }
    }
    ctx.garrisonPlan.set(city.id, keep.length);
    if (keep.length < need) deficits.push({ city, missing: need - keep.length });
  }
  // Fill deficits: most threatened first, nearest free unit.
  deficits.sort(
    (a, b) =>
      (ctx.threat.get(b.city.id) ?? 0) - (ctx.threat.get(a.city.id) ?? 0) || a.city.id - b.city.id
  );
  for (const d of deficits) {
    for (let k = 0; k < d.missing; k++) {
      let best: Unit | null = null;
      let bs = Infinity;
      for (const u of military) {
        if (ctx.busy.has(u.id) || !alive(game, u) || ctx.reserved.has(u.id)) continue;
        if (armyIds.has(u.id) && ctx.mem.army?.marching) continue;
        // Strike units only plug a hole when the city is empty.
        const have = ctx.garrisonPlan.get(d.city.id) ?? 0;
        if (have > 0 && isAttacker(u) && utype(u.typeId).attack > utype(u.typeId).defense) continue;
        const dist = cheb(game.map, u.x, u.y, d.city.x, d.city.y);
        if (dist > 12) continue;
        // A unit on another island cannot walk there (overseas colonies).
        if (landId(game, u.x, u.y) !== landId(game, d.city.x, d.city.y)) continue;
        const s = dist - utype(u.typeId).defense * 1.5;
        if (s < bs) {
          bs = s;
          best = u;
        }
      }
      if (!best) break;
      ctx.busy.add(best.id);
      ctx.garrisonIds.add(best.id);
      if (armyIds.has(best.id)) removeFromArmy(ctx, best.id);
      if (ctx.mem.explorerId === best.id) ctx.mem.explorerId = null;
      ctx.garrisonPlan.set(d.city.id, (ctx.garrisonPlan.get(d.city.id) ?? 0) + 1);
      best.fortified = false;
      if (best.movesLeft > 0) walkToward(ctx, best, d.city.x, d.city.y);
      if (alive(game, best) && best.x === d.city.x && best.y === d.city.y) fortifyQuiet(best);
    }
  }
}

/** Attack the best adjacent enemy if odds ≥ minOdds. Returns true if it attacked. */
function strikeAdjacent(ctx: Ctx, u: Unit, minOdds: number): boolean {
  const { game } = ctx;
  if (u.movesLeft <= 0 || utype(u.typeId).attack <= 0) return false;
  let best: { x: number; y: number; odds: number } | null = null;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = wrapX(game.map, u.x + dx);
      const y = u.y + dy;
      const t = tileAt(game.map, x, y);
      if (!t || !isLand(t)) continue;
      const foes = game.unitsAt(x, y).filter((o) => o.civId !== u.civId);
      if (!foes.length) continue;
      if (!foes.every((o) => ctx.enemies.has(o.civId))) continue;
      const odds = estimateAttackOdds(game, u, x, y);
      if (!best || odds > best.odds) best = { x, y, odds };
    }
  }
  if (!best) return false;
  // Exact Civ II odds: the loser dies, so only take fights we expect to win.
  if (best.odds < minOdds) return false;
  const def = topDefender(game, u, best.x, best.y);
  if (def && !areAtWar(ctx.civ, game.civs[def.civId]!)) return false;
  game.tryAttack(u, best.x, best.y);
  return true;
}

function removeFromArmy(ctx: Ctx, id: number): void {
  const a = ctx.mem.army;
  if (a) a.members = a.members.filter((m) => m !== id);
}

// --- Explorer --------------------------------------------------------------

function runExplorer(ctx: Ctx, military: Unit[]): void {
  const { game, mem, civId } = ctx;
  if (game.turn > 120) {
    mem.explorerId = null;
    return;
  }
  let ex = military.find((u) => u.id === mem.explorerId && alive(game, u)) ?? null;
  if (!ex && game.turn < 60 && !mem.exploreDone) {
    ex =
      military.find(
        (u) =>
          !ctx.busy.has(u.id) &&
          alive(game, u) &&
          !(ctx.mem.army?.members.includes(u.id) ?? false)
      ) ?? null;
    if (ex) mem.explorerId = ex.id;
  }
  if (!ex || ex.movesLeft <= 0 || ctx.busy.has(ex.id)) return;
  ctx.busy.add(ex.id);
  ex.fortified = false;
  // Retreat when hurt.
  if (ex.hp <= ex.maxHp / 2) {
    const home = nearestCity(game, ctx.cities, ex.x, ex.y);
    if (home) walkToward(ctx, ex, home.x, home.y);
    return;
  }
  const { width, height, tiles } = game.map;
  const dist = landDistanceField(game, civId, ex.x, ex.y, 40);
  const hutReach = game.turn <= 10 ? 4 : game.turn <= 30 ? 8 : 14;
  let best = -1;
  let bs = Infinity;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const d = dist[i]!;
      if (d === Infinity || d === 0) continue;
      const t = tiles[y]![x]!;
      let s = Infinity;
      // No cross-map hut beelines early: villages pull only from nearby at first.
      if (t.hut && t.explored[civId] && d <= hutReach) s = d - 6;
      else if (!t.explored[civId]) s = d;
      if (s < bs) {
        bs = s;
        best = i;
      }
    }
  }
  if (best < 0) {
    mem.explorerId = null; // nothing left to see on this landmass
    mem.exploreDone = true;
    ctx.busy.delete(ex.id);
    return;
  }
  walkToward(ctx, ex, best % width, Math.floor(best / width));
}

// --- Army ------------------------------------------------------------------

function cityDefenseValue(game: Game, city: City): number {
  let v = 0;
  for (const u of game.unitsAt(city.x, city.y)) {
    if (u.civId !== city.civId) continue;
    const t = utype(u.typeId);
    v += t.defense * (u.hp / u.maxHp) * (u.fortified ? 1.5 : 1);
  }
  const walls = city.buildings.includes('walls') ? 2 : 1;
  return v * 1.5 * walls;
}

function isAttacker(u: Unit): boolean {
  const t = utype(u.typeId);
  return t.attack >= 2 && t.attack >= t.defense;
}

/** Best single-attack odds any of `attackers` has against the city's current defender. */
function bestOddsVs(game: Game, attackers: Unit[], city: City): number {
  let best = 0;
  for (const u of attackers) best = Math.max(best, estimateAttackOdds(game, u, city.x, city.y));
  return best;
}

/**
 * Attackers needed to take a city: the fewest of our best attacker that kill its top
 * defender with ≥70% confidence (multi-round attrition), plus extra defenders; ≥ 2 vs
 * civs so a lucky win can be followed up. 99 = hopeless with what we field today.
 */
function attackersNeeded(game: Game, attackers: Unit[], city: City): number {
  const barb = city.civId === BARBARIAN_CIV_ID;
  let best = 99;
  for (const u of attackers) best = Math.min(best, neededVs(game, u, city.x, city.y));
  if (best >= 99) return 99;
  return Math.max(barb ? 1 : 2, best);
}

/**
 * attackersNeededVs with a per-turn cache (tune/perf): formArmy scores every enemy city
 * against every free attacker each turn, and the multi-round odds (fightDistribution)
 * were a fifth of late-game turn time. Keyed by the attacker's combat state and the
 * defending stack, so a fight that changes the stack misses the cache.
 */
const NEEDED_CACHE = new WeakMap<Game, { turn: number; map: Map<string, number> }>();
function neededVs(game: Game, u: Unit, x: number, y: number): number {
  let c = NEEDED_CACHE.get(game);
  if (!c || c.turn !== game.turn) {
    c = { turn: game.turn, map: new Map() };
    NEEDED_CACHE.set(game, c);
  }
  const city = game.cityAt(x, y);
  let key = `${u.civId}|${u.typeId}|${u.veteran}|${u.hp}|${x},${y}|${city ? city.civId + ':' + city.buildings.length : ''}`;
  for (const d of game.unitsAt(x, y)) if (d.civId !== u.civId) key += `|${d.id}:${d.hp}:${d.fortified ? 1 : 0}:${d.veteran}`;
  let v = c.map.get(key);
  if (v === undefined) {
    v = attackersNeededVs(game, u, x, y);
    c.map.set(key, v);
  }
  return v;
}

function runArmy(ctx: Ctx, military: Unit[]): void {
  const { game, mem } = ctx;
  const byId = new Map(military.map((u) => [u.id, u]));
  let army = mem.army;
  if (army) {
    army.members = army.members.filter((id) => {
      const u = byId.get(id);
      return !!u && alive(game, u);
    });
    const a = army;
    const target = game.cities.find((c) => c.id === a.targetCityId);
    const stage = ctx.cities.find((c) => c.id === a.stageCityId);
    const stillHostile =
      !!target &&
      target.civId !== ctx.civId &&
      (target.civId === BARBARIAN_CIV_ID || areAtWar(ctx.civ, game.civs[target.civId]!));
    const attackers = a.members.filter((id) => isAttacker(byId.get(id)!)).length;
    if (
      !target ||
      !stage ||
      !stillHostile ||
      game.turn - a.formedTurn > 50 ||
      a.stuck >= 4 ||
      a.idle >= 8 ||
      (a.marching && attackers === 0)
    ) {
      // tune: armies wait longer (stuck 3 -> 4, idle 5 -> 8) before giving a target up.
      if (target && (a.stuck >= 4 || a.idle >= 8)) mem.badTargets.set(target.id, game.turn + 25);
      mem.army = null;
      army = null;
    }
  }
  if (!army) {
    army = formArmy(ctx, military);
    if (!army) return;
    mem.army = army;
  }
  const target = game.cities.find((c) => c.id === army.targetCityId)!;
  const stage = ctx.cities.find((c) => c.id === army.stageCityId)!;
  // Recruit free attackers near the staging city (cap 8, plus escorts) while gathering.
  if (!army.marching) {
    const count = (f: (u: Unit) => boolean) => army!.members.filter((id) => { const u = byId.get(id); return !!u && f(u); }).length;
    for (const u of military) {
      if (ctx.busy.has(u.id) || army.members.includes(u.id) || !alive(game, u)) continue;
      if (u.id === mem.explorerId || cheb(game.map, u.x, u.y, stage.x, stage.y) > 12) continue;
      if (isAttacker(u)) {
        if (count(isAttacker) >= 10) continue;
      } else if (count((x) => !isAttacker(x)) * 3 >= count(isAttacker)) continue;
      army.members.push(u.id);
    }
  }
  const members = army.members
    .map((id) => byId.get(id))
    .filter((u): u is Unit => !!u && alive(game, u));
  for (const u of members) ctx.busy.add(u.id);
  let attackers = members.filter(isAttacker);
  const needed = Math.min(8, attackersNeeded(game, attackers, target));

  if (!army.marching) {
    for (const u of members) {
      u.fortified = false;
      if (cheb(game.map, u.x, u.y, stage.x, stage.y) > 1 && u.movesLeft > 0) walkToward(ctx, u, stage.x, stage.y);
    }
    const gathered = attackers.filter(
      (u) => alive(game, u) && cheb(game.map, u.x, u.y, stage.x, stage.y) <= 1 && u.hp >= u.maxHp * 0.7
    ).length;
    if (gathered >= needed) {
      army.marching = true;
    } else {
      for (const u of members) {
        if (alive(game, u) && u.x === stage.x && u.y === stage.y) fortifyQuiet(u);
      }
      return;
    }
  }

  // Badly wounded members fall back to heal; regroup if the strike force thins out.
  const healthy: Unit[] = [];
  for (const u of members) {
    if (!alive(game, u)) continue;
    if (u.hp <= u.maxHp * 0.4) {
      const home = nearestCity(game, ctx.cities, u.x, u.y);
      u.fortified = false;
      if (home && (home.x !== u.x || home.y !== u.y) && u.movesLeft > 0) walkToward(ctx, u, home.x, home.y);
      else fortifyQuiet(u);
    } else {
      healthy.push(u);
    }
  }
  attackers = healthy.filter(isAttacker);
  if (attackers.length < Math.max(1, needed - 1)) {
    army.marching = false;
    return;
  }
  // March as a group: the front waits for the main body (members within 5 tiles
  // of the lead); stragglers hurry to the lead.
  const lead = [...healthy].sort(
    (a, b) => cheb(game.map, a.x, a.y, target.x, target.y) - cheb(game.map, b.x, b.y, target.x, target.y) || a.id - b.id
  )[0]!;
  const body = healthy.filter((u) => cheb(game.map, u.x, u.y, lead.x, lead.y) <= 5);
  const laggard = Math.max(...body.map((u) => cheb(game.map, u.x, u.y, target.x, target.y)));
  const hold = Math.max(1, laggard - 1);
  const order = [...healthy].sort(
    (a, b) => Number(isAttacker(a)) - Number(isAttacker(b)) || a.id - b.id
  );
  for (const u of order) {
    if (!alive(game, u) || u.movesLeft <= 0) continue;
    u.fortified = false;
    if (!body.includes(u)) walkToward(ctx, u, lead.x, lead.y, 1);
    else if (cheb(game.map, u.x, u.y, target.x, target.y) > hold) forceAdvance(ctx, u, target.x, target.y, hold);
  }
  // Progress check (ZOC, terrain or blockers can pin an army short of its goal).
  // tune: the front holding for its laggards is progress too — count the laggard's
  // gain as well (before, waiting stacks looked idle and abandoned the target).
  const nearest = Math.min(...healthy.map((u) => cheb(game.map, u.x, u.y, target.x, target.y)));
  const lagNow = Math.max(...body.map((u) => cheb(game.map, u.x, u.y, target.x, target.y)));
  if (nearest < army.bestDist || lagNow < (army.bestLag ?? Infinity)) {
    army.bestDist = Math.min(army.bestDist, nearest);
    army.bestLag = Math.min(army.bestLag ?? Infinity, lagNow);
    army.idle = 0;
  } else if (nearest > 1) {
    army.idle++;
  }
  // Assault: adjacent attackers strike when odds are decent or the stack is in place.
  const adjacent = attackers.filter(
    (u) => alive(game, u) && cheb(game.map, u.x, u.y, target.x, target.y) === 1
  );
  let attacked = false;
  if (adjacent.length) {
    adjacent.sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp || a.id - b.id);
    // tune: the stack's size is judged once, before the assault. Counting the units
    // still to move made a full stack stop half-way (each attack shrank the count).
    const stack = adjacent.filter((a) => alive(game, a) && a.movesLeft > 0).length;
    for (const u of adjacent) {
      if (!alive(game, u) || u.movesLeft <= 0) continue;
      if (target.civId === ctx.civId) break; // captured
      const o = estimateAttackOdds(game, u, target.x, target.y);
      const empty = !game.unitsAt(target.x, target.y).some((x) => x.civId !== ctx.civId);
      // Civ II: an attack with less than a full move point is proportionally weaker —
      // units that just arrived wait for next turn unless the odds are already good.
      if (!empty && u.movesLeft < 1 - 1e-6 && o < 0.45) continue;
      // A full stack accepts losses to wear the garrison down (multi-round combat:
      // a lost fight still costs the defender HP).
      // tune: a stack one short of `needed`, or one that has already waited a turn at
      // the walls, attacks too (sitting adjacent only gets it picked off).
      if (empty || o >= 0.45 || (stack >= Math.max(2, needed - 1) && o >= 0.05) || (army.stuck >= 1 && o >= 0.2)) {
        game.tryAttack(u, target.x, target.y);
        attacked = true;
      }
    }
    army.stuck = attacked ? 0 : army.stuck + 1;
  }
  // Others pick off adjacent field units; escorts dig in.
  for (const u of healthy) {
    if (!alive(game, u) || u.movesLeft <= 0) continue;
    if (isAttacker(u)) strikeAdjacent(ctx, u, 0.55);
    else if (cheb(game.map, u.x, u.y, target.x, target.y) <= hold) fortifyQuiet(u);
  }
  if (target.civId === ctx.civId) ctx.mem.army = null;
}

function formArmy(ctx: Ctx, military: Unit[]): Army | null {
  const { game } = ctx;
  if (!ctx.cities.length) return null;
  const free = military.filter(
    (u) => !ctx.busy.has(u.id) && alive(game, u) && u.id !== ctx.mem.explorerId
  );
  const freeAttackers = free.filter(isAttacker);
  if (!freeAttackers.length) return null;
  const targets = game.cities.filter(
    (c) =>
      c.civId !== ctx.civId && (ctx.warCivs.includes(c.civId) || c.civId === BARBARIAN_CIV_ID)
  );
  if (!targets.length) return null;
  let best: { target: City; stage: City; score: number; needed: number } | null = null;
  for (const t of targets) {
    if ((ctx.mem.badTargets.get(t.id) ?? -1) > game.turn) continue;
    const stage = nearestCity(game, ctx.cities, t.x, t.y)!;
    const d = cheb(game.map, stage.x, stage.y, t.x, t.y);
    if (d > 14) continue;
    const odds = bestOddsVs(game, freeAttackers, t);
    const barb = t.civId === BARBARIAN_CIV_ID;
    const needed = attackersNeeded(game, freeAttackers, t);
    if (needed > 7) continue; // hopeless with what we field today
    if (freeAttackers.length < needed) continue;
    let score = d * 2 - odds * 25 + needed * 3 - (t.buildings.includes('palace') ? 3 : 0) - t.size;
    // Endgame pressure: the runaway leader, above all its space capital.
    if (t.civId === ensureDiplo(game).runaway) score -= 6;
    // Barbarian-held towns are a side show while a real war is on.
    if (barb && ctx.warCivs.length) score += 10;
    if (spaceTargetCity(game, t.civId) === t.id) score -= 30;
    if (!best || score < best.score) best = { target: t, stage, score, needed };
  }
  if (!best) return null;
  // Reachability by land.
  const dist = landDistanceField(game, ctx.civId, best.stage.x, best.stage.y, 40);
  const w = game.map.width;
  let cost = Infinity;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = wrapX(game.map, best.target.x + dx);
      const y = best.target.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= game.map.height) continue;
      cost = Math.min(cost, dist[y * w + x]!);
    }
  }
  // A long detour around a bay is a job for the navy, not a marching army.
  const direct = cheb(game.map, best.stage.x, best.stage.y, best.target.x, best.target.y);
  if (cost > Math.max(12, direct * 2.5 + 4)) {
    ctx.mem.badTargets.set(best.target.id, game.turn + 15);
    return null;
  }
  // tune: needed + 3 (was + 2, min 4): emergency-bought defenders need follow-up strikes.
  const members = freeAttackers.slice(0, Math.max(5, best.needed + 3)).map((u) => u.id);
  // tune: one escort per three attackers (was one per army). Outside a city the whole
  // stack dies with its defender, and siege units defend at 1.
  const escorts = free
    .filter((u) => !isAttacker(u) && !isSettlerUnit(u))
    .sort((a, b) => utype(b.typeId).defense - utype(a.typeId).defense || a.id - b.id)
    .slice(0, Math.max(1, Math.ceil(members.length / 3)));
  for (const e of escorts) members.push(e.id);
  return {
    targetCityId: best.target.id,
    stageCityId: best.stage.id,
    members,
    marching: false,
    formedTurn: game.turn,
    stuck: 0,
    bestDist: Infinity,
    idle: 0,
  };
}

// --- Free units ------------------------------------------------------------

function runFreeUnits(ctx: Ctx, military: Unit[]): void {
  const { game } = ctx;
  for (const u of military) {
    if (ctx.busy.has(u.id) || !alive(game, u) || u.movesLeft <= 0) continue;
    ctx.busy.add(u.id);
    u.fortified = false;
    if (strikeAdjacent(ctx, u, 0.55)) continue;
    // Hunt hostile units near our cities.
    let prey: Unit | null = null;
    let pd = Infinity;
    for (const o of game.units) {
      if (!ctx.enemies.has(o.civId) || o.embarkedOn !== null) continue;
      const d = cheb(game.map, o.x, o.y, u.x, u.y);
      if (d > 6 || d >= pd) continue;
      if (!isLand(tileAt(game.map, o.x, o.y)!)) continue; // ships: not our business
      if (!ctx.cities.some((c) => cheb(game.map, c.x, c.y, o.x, o.y) <= 4)) continue;
      if (game.cityAt(o.x, o.y)) continue;
      if (estimateAttackOdds(game, u, o.x, o.y) < 0.6) continue;
      pd = d;
      prey = o;
    }
    if (prey) {
      walkToward(ctx, u, prey.x, prey.y, 1);
      if (alive(game, u)) strikeAdjacent(ctx, u, 0.55);
      continue;
    }
    // Reserve: reinforce the most threatened / thinnest city on this landmass.
    let home: City | null = null;
    let hs = -Infinity;
    const land = landId(game, u.x, u.y);
    for (const c of ctx.cities) {
      if (landId(game, c.x, c.y) !== land) continue;
      const s =
        (ctx.threat.get(c.id) ?? 0) * 2 -
        (ctx.garrisonPlan.get(c.id) ?? 0) * 3 -
        cheb(game.map, c.x, c.y, u.x, u.y) * 0.5;
      if (s > hs) {
        hs = s;
        home = c;
      }
    }
    // Hysteresis: a reserve already inside a city only moves for a clear gain
    // (avoids units shuffling between cities — and path searches — every turn).
    const here = game.cityAt(u.x, u.y);
    if (home && here && here.civId === ctx.civId && home.id !== here.id) {
      const stay = (ctx.threat.get(here.id) ?? 0) * 2 - (ctx.garrisonPlan.get(here.id) ?? 0) * 3;
      if (hs < stay + 3) home = here;
    }
    if (home) {
      ctx.garrisonPlan.set(home.id, (ctx.garrisonPlan.get(home.id) ?? 0) + 1);
      if (u.x !== home.x || u.y !== home.y) walkToward(ctx, u, home.x, home.y);
      if (alive(game, u) && u.x === home.x && u.y === home.y) fortifyQuiet(u);
    }
  }
}

// ---------------------------------------------------------------------------
// Settlers: city sites and terrain improvement
// ---------------------------------------------------------------------------

const SITE_YIELD: Record<string, [number, number, number]> = {
  ocean: [1, 0, 2],
  grassland: [2, 0, 1],
  plains: [1, 1, 1],
  forest: [1, 2, 0],
  hills: [1, 1, 0],
  mountains: [0, 1, 0],
  desert: [0, 1, 0],
  swamp: [1, 0, 0],
  river: [2, 0, 2],
};

function tileValue(t: Tile): number {
  const y = SITE_YIELD[t.terrain] ?? [0, 0, 0];
  let v = y[0] * 3 + y[1] * 1.2 + y[2] * 1.2;
  if (t.river) v += 1.2;
  if (t.terrain === 'grassland' || t.terrain === 'plains') v += 0.8; // irrigation upside
  if (t.terrain === 'hills') v += 1.2; // mine upside
  return v;
}

/** A prospective city square, valued like tileValue from its real centre yield. */
function centreValue(game: Game, civId: number, t: Tile): number {
  const civ = game.civs[civId];
  if (!civ) return tileValue(t);
  const y = tileBaseYield(t, civ, { cityCenter: true });
  return y.food * 3 + y.shields * 1.2 + y.trade * 1.2;
}

/** Score a prospective city site for civId, or -Infinity if not allowed. */
export function siteScore(game: Game, civId: number, x: number, y: number, overseas = false): number {
  const t = tileAt(game.map, x, y);
  if (!t || !isLand(t)) return -Infinity;
  if (t.terrain === 'mountains' || t.terrain === 'swamp') return -Infinity;
  // Never on the map rim (a round world's seam is not a rim; its polar rows are).
  if (y === 0 || y === game.map.height - 1 || (!game.map.wrap && (x === 0 || x === game.map.width - 1))) {
    return -Infinity;
  }
  let nearestOwn = Infinity;
  let hasOwn = false;
  for (const c of game.cities) {
    const d = cheb(game.map, c.x, c.y, x, y);
    if (c.civId === civId) {
      hasOwn = true;
      if (d < 3) return -Infinity;
      nearestOwn = Math.min(nearestOwn, d);
    } else if (d < 4) return -Infinity;
  }
  let score = 0;
  let land = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!(dx === 0 && dy === 0) && !isWorkableOffset(dx, dy)) continue;
      const n = tileAt(game.map, x + dx, y + dy);
      if (!n) continue;
      // The centre is valued by the same city-square yield the city will get (TER-10:
      // automatic irrigation where possible, at least 1 shield, road trade).
      let v = dx === 0 && dy === 0 ? centreValue(game, civId, n) : tileValue(n);
      if (isLand(n)) land++;
      // Tiles shared with an existing city are worth less.
      for (const c of game.cities) {
        const ddx = adx(game.map, c.x, n.x);
        const ddy = Math.abs(c.y - n.y);
        if (ddx <= 2 && ddy <= 2 && !(ddx === 2 && ddy === 2)) {
          v *= c.civId === civId ? 0.5 : 0.2;
          break;
        }
      }
      score += v;
    }
  }
  if (land < 8) score -= (8 - land) * 3;
  if (t.river) score += 4;
  if (isCoastal(game.map, x, y)) score += 3;
  if (t.terrain === 'hills') score += 2;
  if (t.terrain === 'grassland' || t.terrain === 'plains') score += 1.5;
  if (t.terrain === 'forest' || t.terrain === 'desert') score -= 5;
  // Sprawl penalty for overland expansion (a colony overseas is judged by the voyage instead).
  if (hasOwn && nearestOwn > 5 && !overseas) score -= (nearestOwn - 5) * 4;
  return score;
}

const MIN_SITE_SCORE = 26;

function aiSettler(ctx: Ctx, unit: Unit): void {
  const { game, mem, civId } = ctx;
  const own = game.cities.filter((c) => c.civId === civId);
  const w = game.map.width;
  // First city: found right away (start positions are pre-screened).
  if (!own.length && game.canFoundCity(unit)) {
    game.foundCity(unit);
    return;
  }
  // Booked on a colony convoy: the navy walks it to the port and ships it.
  if (isColonist(game, civId, unit.id)) return;
  // Hostile units close by → fall back to a city (a fresh, empty city is a gift).
  const danger = game.units.some(
    (o) =>
      ctx.enemies.has(o.civId) && utype(o.typeId).attack > 0 && cheb(game.map, o.x, o.y, unit.x, unit.y) <= 2
  );
  if (danger && !game.cityAt(unit.x, unit.y)) {
    // Standing on its site: a walled-in town beats a settler in the open.
    const t0 = mem.settlerTarget.get(unit.id);
    if (t0 === unit.y * w + unit.x && game.canFoundCity(unit)) {
      mem.settlerTarget.delete(unit.id);
      game.foundCity(unit);
      return;
    }
    const home = nearestCity(game, own, unit.x, unit.y);
    // No town of ours on this island to run to (fresh colonists): press on.
    if (home && walkToward(ctx, unit, home.x, home.y)) return;
    if (home && landId(game, home.x, home.y) === landId(game, unit.x, unit.y)) return;
  }

  if (mem.workerIds.has(unit.id)) {
    aiWorker(ctx, unit, own);
    return;
  }
  let target = mem.settlerTarget.get(unit.id);
  if (target !== undefined) {
    // Validity only (no sprawl penalty: a site picked overseas stays valid).
    if (siteScore(game, civId, target % w, Math.floor(target / w), true) < MIN_SITE_SCORE * 0.8) {
      mem.settlerTarget.delete(unit.id);
      target = undefined;
    }
  }
  // Re-scan for sites at most every few turns once the land looks full (perf).
  const recentlyFull = mem.noSitesTurn >= 0 && game.turn - mem.noSitesTurn < 6;
  if (target === undefined && (!mem.workerJob.has(unit.id) || colonySeatsFor(ctx) > 0)) {
    const home = recentlyFull || mem.workerJob.has(unit.id) ? null : pickSite(ctx, unit);
    // Overseas: when home is full, or a site abroad is clearly better.
    if (colonySeatsFor(ctx) > 0 && requestColonyPassage(ctx, colonyHooks(ctx), unit, home ? home.value : null)) {
      mem.workerJob.delete(unit.id);
      return;
    }
    if (home) {
      target = home.idx;
      mem.settlerTarget.set(unit.id, target);
    } else if (!own.some((c) => landId(game, c.x, c.y) === landId(game, unit.x, unit.y))) {
      // Stranded on an island with no town of ours: settle for a modest site, or here.
      const alt = pickSite(ctx, unit, MIN_SITE_SCORE * 0.5, false);
      if (alt) {
        target = alt.idx;
        mem.settlerTarget.set(unit.id, target);
      } else {
        if (game.canFoundCity(unit)) game.foundCity(unit);
        else game.removeUnit(unit);
        return;
      }
    }
  }
  if (target !== undefined) {
    const tx = target % w;
    const ty = Math.floor(target / w);
    if (unit.x !== tx || unit.y !== ty) {
      // No progress for several turns (zones of control, blockers): give the site up.
      const d = cheb(game.map, unit.x, unit.y, tx, ty);
      const pr = mem.settlerProgress.get(unit.id);
      if (!pr || d < pr.d) mem.settlerProgress.set(unit.id, { d, n: 0 });
      else if (++pr.n >= 5) {
        mem.settlerProgress.delete(unit.id);
        mem.settlerTarget.delete(unit.id);
        if (game.canFoundCity(unit) && siteScore(game, civId, unit.x, unit.y, true) >= MIN_SITE_SCORE * 0.7) game.foundCity(unit);
        return;
      }
      if (!walkToward(ctx, unit, tx, ty)) {
        mem.settlerTarget.delete(unit.id); // blocked: re-plan next turn
        return;
      }
    }
    if (unit.x === tx && unit.y === ty) {
      mem.settlerTarget.delete(unit.id);
      if (game.canFoundCity(unit)) game.foundCity(unit);
    }
    return;
  }
  aiWorker(ctx, unit, own);
}

/**
 * Best reachable site for `unit` on its own landmass ({tile index, value}), or null.
 * `markFull` records an empty search as "no room left at home".
 */
function pickSite(ctx: Ctx, unit: Unit, minScore = MIN_SITE_SCORE, markFull = true): { idx: number; value: number } | null {
  const { game, mem, civId } = ctx;
  const w = game.map.width;
  const dist = landDistanceField(game, civId, unit.x, unit.y, 14);
  const reserved: { x: number; y: number }[] = [];
  for (const [id, idx] of mem.settlerTarget) {
    if (id !== unit.id) reserved.push({ x: idx % w, y: Math.floor(idx / w) });
  }
  const hostile = game.units.filter(
    (o) => ctx.enemies.has(o.civId) && utype(o.typeId).attack > 0
  );
  let best = -1;
  let bs = -Infinity;
  for (let i = 0; i < dist.length; i++) {
    const d = dist[i]!;
    if (d === Infinity) continue;
    const x = i % w;
    const y = Math.floor(i / w);
    if (reserved.some((r) => cheb(game.map, r.x, r.y, x, y) < 3)) continue;
    const s = siteScore(game, civId, x, y);
    if (s < minScore) continue;
    let v = s - d * 1.5;
    if (hostile.some((o) => cheb(game.map, o.x, o.y, x, y) <= 2)) v -= 15;
    if (v > bs) {
      bs = v;
      best = i;
    }
  }
  if (best < 0) {
    if (markFull) mem.noSitesTurn = game.turn;
    return null;
  }
  return { idx: best, value: bs };
}

/** Land left to settle on our own landmass(es). */
function homeOpen(ctx: Ctx): boolean {
  // tune: 12 -> 40 turns. Idle settlers work terrain and never re-scan, so the flag went
  // stale and every 12 turns the civ built a fresh batch of settlers with nowhere to go.
  return ctx.mem.noSitesTurn < 0 || ctx.game.turn - ctx.mem.noSitesTurn > 40;
}

/** Callbacks the navy uses to pick and hand over overseas city sites. */
function colonyHooks(ctx: Ctx): ColonyHooks {
  if (!ctx.colony) {
    const { game, civId, mem } = ctx;
    ctx.colony = {
      siteScore: (x, y) => siteScore(game, civId, x, y, true),
      minSite: MIN_SITE_SCORE,
      reservedSites: () => [...mem.settlerTarget.values()],
      assignSite: (u, idx) => {
        mem.settlerTarget.set(u.id, idx);
        mem.workerIds.delete(u.id);
        mem.workerJob.delete(u.id);
      },
      expansion: ctx.pers.expansion,
    };
  }
  return ctx.colony;
}

/** Settler seats overseas convoys could fill (0 = no colonising possible now). */
function colonySeatsFor(ctx: Ctx): number {
  if (ctx.colonySeatsCache === undefined) {
    const host: NavalHost = ctx;
    ctx.colonySeatsCache = colonySeats(host, colonyHooks(ctx));
  }
  return ctx.colonySeatsCache;
}

function canIrrigate(game: Game, t: Tile): boolean {
  if (!['grassland', 'plains', 'desert'].includes(t.terrain)) return false;
  if (t.improvement) return false;
  if (t.river) return true;
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const n = tileAt(game.map, t.x + dx, t.y + dy);
    if (!n) continue;
    if (isOcean(n) || n.river || n.improvement === 'irrigation' || n.improvement === 'farmland') {
      return true;
    }
    if (game.cityAt(n.x, n.y)) return true;
  }
  return false;
}

function aiWorker(ctx: Ctx, unit: Unit, own: City[]): void {
  const { game, mem, civ } = ctx;
  const w = game.map.width;
  // Civ II: roads, irrigation and mines need no advance.
  const hasPottery = true;
  const hasBronze = true;
  const hasWheel = true;
  const hasBridge = civ.techs.includes('bridge_building');

  const jobValue = (t: Tile, kind: ImproveKind, worked: boolean): number => {
    const city = game.cityAt(t.x, t.y);
    switch (kind) {
      case 'clean':
        // Pollution costs food and shields and feeds global warming: clean first.
        return t.pollution ? 12 : -1;
      case 'irrigation': {
        if (!hasPottery || city || !canIrrigate(game, t)) return -1;
        // Despotism's tile penalty eats the extra food on 2-food tiles (Civ II).
        const lost = activeGovernment(civ).tilePenalty && TERRAIN_YIELD[t.terrain].food + irrigationBonus(t) > 2;
        return worked ? (lost ? 1.5 : 4) : 1.5;
      }
      case 'mine':
        return hasBronze && !city && t.terrain === 'hills' && !t.improvement ? (worked ? 3.5 : 1) : -1;
      case 'road':
        if (!hasWheel || t.road || city || (t.river && !hasBridge)) return -1;
        // Civ II: roads are the only trade on grassland / plains / desert — on a worked
        // tile with no river they outrank irrigation.
        if (!worked || !['grassland', 'plains', 'desert'].includes(t.terrain)) return -1;
        return t.river ? 3 : 4.5;
    }
  };

  // Keep the current job if still valid.
  let job = mem.workerJob.get(unit.id);
  if (job) {
    const t = game.map.tiles[Math.floor(job.idx / w)]![job.idx % w]!;
    if (jobValue(t, job.kind, true) < 0) {
      mem.workerJob.delete(unit.id);
      job = undefined;
    }
  }
  if (!job) {
    if (!ctx.workArea || ctx.workArea.cities !== own.length) {
      const worked = new Set<number>();
      const rad = new Set<number>();
      for (const c of own) {
        for (const o of c.worked) worked.add((c.y + o.dy) * w + wrapX(game.map, c.x + o.dx));
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (!isWorkableOffset(dx, dy)) continue;
            const x = wrapX(game.map, c.x + dx);
            const y = c.y + dy;
            if (x >= 0 && y >= 0 && x < w && y < game.map.height) rad.add(y * w + x);
          }
        }
      }
      ctx.workArea = { cities: own.length, worked, radius: [...rad] };
    }
    const workedSet = ctx.workArea.worked;
    const radius = ctx.workArea.radius;
    const taken = new Set([...mem.workerJob.values()].map((j) => j.idx));
    const crewLand = landId(game, unit.x, unit.y);
    let best: { idx: number; kind: ImproveKind } | null = null;
    let bs = 0;
    for (const idx of radius) {
      const tx0 = idx % w;
      const ty0 = Math.floor(idx / w);
      const d = cheb(game.map, unit.x, unit.y, tx0, ty0);
      if (d > (tileAt(game.map, tx0, ty0)!.pollution ? 16 : 10)) continue;
      if (taken.has(idx) || (mem.badJobs.get(idx) ?? -1) > game.turn) continue;
      const t = tileAt(game.map, tx0, ty0)!;
      if (!isLand(t)) continue;
      // AI-POLLUTION-ISLANDS: a crew only works its own landmass (walking to another one
      // failed and marked the tile bad for every crew, the island's own included).
      if (landId(game, tx0, ty0) !== crewLand) continue;
      const worked = workedSet.has(idx);
      for (const kind of ['clean', 'irrigation', 'mine', 'road'] as ImproveKind[]) {
        const v = jobValue(t, kind, worked);
        if (v <= 0) continue;
        // Walking is dead time for a crew: strongly prefer nearby worked tiles.
        const s = v - d * 0.6;
        if (s > bs) {
          bs = s;
          best = { idx, kind };
        }
      }
    }
    if (!best) {
      if (hasWheel && buildConnectorRoad(ctx, unit, own)) return;
      const home = nearestCity(game, own, unit.x, unit.y);
      if (home && (home.x !== unit.x || home.y !== unit.y)) walkToward(ctx, unit, home.x, home.y);
      return;
    }
    job = best;
    mem.workerJob.set(unit.id, job);
  }
  const tx = job.idx % w;
  const ty = Math.floor(job.idx / w);
  // AUTO-ENGINEERS-WALK-INTO-BARBS: a job inside a visible hostile's reach is not walked to:
  // the crew stops where it is safe (notice; the job is kept for when the threat has gone).
  const jobThreat = unit.orders === 'auto' ? game.autoWorkThreat(unit, tx, ty) : null;
  if (jobThreat) {
    game.autoWorkGuard(unit, jobThreat);
    return;
  }
  ctx.threatBlocked = null;
  const walked = unit.x !== tx || unit.y !== ty ? walkToward(ctx, unit, tx, ty) : true;
  // Held back by a hostile that came into view on the way (not unreachable): stop with a
  // notice and keep the job.
  if (ctx.threatBlocked) {
    game.autoWorkGuard(unit, ctx.threatBlocked);
    return;
  }
  if (!walked && unit.movesLeft > 0) {
    // Unreachable (other landmass / blocked): skip this tile for a while.
    mem.workerJob.delete(unit.id);
    mem.badJobs.set(job.idx, game.turn + 20);
    return;
  }
  if (unit.x === tx && unit.y === ty && unit.movesLeft > 0) {
    const kind = job.kind;
    quietly(game, () => game.improveTile(unit, kind));
    mem.workerJob.delete(unit.id);
    // The engine refused (terrain rule we did not model): do not retry it every turn.
    if (!unit.activity && unit.movesLeft > 0) mem.badJobs.set(job.idx, game.turn + 30);
  }
}

/** Lay road on the first unroaded tile of the path to the nearest other city. */
function buildConnectorRoad(ctx: Ctx, unit: Unit, own: City[]): boolean {
  const { game } = ctx;
  const bridge = ctx.civ.techs.includes('bridge_building');
  const sorted = [...own].sort(
    (a, b) => cheb(game.map, a.x, a.y, unit.x, unit.y) - cheb(game.map, b.x, b.y, unit.x, unit.y) || a.id - b.id
  );
  const from = sorted[0];
  if (!from) return false;
  for (const to of sorted.slice(1, 4)) {
    if (cheb(game.map, to.x, to.y, from.x, from.y) > 8) continue;
    const path = findPath(
      game.map,
      from.x,
      from.y,
      to.x,
      to.y,
      (t) => isLand(t),
      () => 1
    );
    const spot = path.find((p) => {
      const t = tileAt(game.map, p.x, p.y)!;
      return !t.road && !game.cityAt(p.x, p.y) && (!t.river || bridge);
    });
    if (!spot) continue;
    if (unit.x !== spot.x || unit.y !== spot.y) walkToward(ctx, unit, spot.x, spot.y);
    if (unit.x === spot.x && unit.y === spot.y && unit.movesLeft > 0) {
      quietly(game, () => game.improveTile(unit, 'road'));
    }
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// City production
// ---------------------------------------------------------------------------

interface ProdInfo {
  settlers: number;
  settlersQueued: number;
  settlerCap: number;
  expansionOpen: boolean;
  workers: number;
  wantWorkers: number;
  /** Settlers queued as terrain workers this turn. */
  workersQueued: number;
  military: number;
  attackers: number;
  wantAttackers: number;
  wonderInProgress: Set<string>;
  /** Military units the treasury can carry. */
  unitRoom: number;
}

function manageCities(ctx: Ctx): void {
  const { game, civId, mem } = ctx;
  const units = game.units.filter((u) => u.civId === civId);
  const settlers = units.filter(isSettlerUnit);
  const military = units.filter((u) => isMilitaryLand(u));
  const home = homeOpen(ctx);
  // Home land full: settlers only for the seats overseas convoys can carry.
  const colonySlots = home ? 0 : colonySeatsFor(ctx);
  const expansionOpen = home || colonySlots > 0;
  const cityCount = ctx.cities.length;
  const isUnitProd = (p: string | null) => !!p && UNIT_TYPES.some((u) => u.id === p && u.role === 'military');
  const info: ProdInfo = {
    // Expansion settlers only: dedicated terrain crews do not use up the cap.
    settlers: settlers.filter((u) => !mem.workerIds.has(u.id)).length,
    settlersQueued: 0,
    settlerCap: home
      ? Math.max(2, Math.round(cityCount * (1 + ctx.pers.expansion * 0.25)))
      : colonySlots,
    expansionOpen,
    workers: expansionOpen
      ? settlers.filter((u) => mem.workerIds.has(u.id)).length
      : settlers.length,
    wantWorkers: wantWorkerCount(ctx),
    workersQueued: 0,
    military: military.length,
    attackers: military.filter((u) => isAttacker(u) && !ctx.garrisonIds.has(u.id)).length,
    wantAttackers: ctx.warCivs.length || mem.warPlan
      ? // tune: war appetite by personality — militaristic and aggressive leaders field
        // half again as many strike units; peaceful ones one per city.
        Math.max(6, Math.ceil(cityCount * (1 + Math.max(0, ctx.pers.militarism) * 0.5 + Math.max(0, ctx.pers.aggression) * 0.25)))
      : game.cities.some((c) => c.civId === BARBARIAN_CIV_ID)
        ? 2
        : ctx.pers.militarism > 0 && game.turn >= ctx.diff.aiFirstWarTurn - 20
          ? Math.ceil(cityCount / 3)
          : 0,
    wonderInProgress: new Set(),
    // Units beyond each city's free allowance cost a shield a turn.
    // tune: at war (or massing for one) a civ carries a strike force beyond its
    // garrisons — under the Republic (no free units) the old +1 per city left no room.
    unitRoom: Math.max(cityCount, cityCount * freeUnitsPerCity(ctx.civ)) + (ctx.warCivs.length || mem.warPlan ? Math.ceil(cityCount * 1.5) + 2 : 0),
  };
  // Capital first: it drives early expansion.
  const ordered = [...ctx.cities].sort(
    (a, b) =>
      Number(b.buildings.includes('palace')) - Number(a.buildings.includes('palace')) || a.id - b.id
  );
  for (const city of ordered) {
    const queuedBefore = info.workersQueued;
    const choice = supportableChoice(ctx, city, chooseProduction(ctx, city, info));
    if ((choice === 'settler' || choice === 'engineers') && info.workersQueued === queuedBefore) {
      // An expansion settler (terrain crews are counted by workerChoice).
      info.settlersQueued++;
      if (!expansionOpen) info.workers++;
    }
    if (BUILDINGS.find((b) => b.id === choice)?.wonder) info.wonderInProgress.add(choice);
    const upkeep = BUILDINGS.find((b) => b.id === choice)?.maintenance ?? 0;
    if (upkeep > 0 && ctx.upkeepHeadroom !== undefined) ctx.upkeepHeadroom -= upkeep;
    if (isUnitProd(choice) && isAttacker({ typeId: choice } as Unit)) info.attackers++;
    if (isUnitProd(choice)) info.military++;
    city.production = choice;
  }
}

const WONDER_ORDER = [
  'colossus',
  'hanging_gardens',
  'oracle',
  'great_library',
  'sun_temple',
  'ironworks',
  'apollo',
];

/**
 * BUILD-DISBAND-LOOP (b216): a unit whose upkeep the city's shields cannot pay is disbanded
 * at End Turn (Canton built Engineers T521-531, shrinking each time, then lost them or a
 * Musketman to support). Pick a building or Coinage instead; an undefended city still gets
 * its defender (the last defender is disbanded last).
 */
/**
 * A new `typeId` here would cost the city a unit worth keeping: the new unit itself, a
 * military unit or a crew would be disbanded for support. Losing a caravan, diplomat or
 * explorer to pay for it is allowed (b211 island crews: Chengdu gives up a caravan).
 */
function unsupportable(game: Game, city: City, typeId: string): boolean {
  const short = game.upkeepShortfallIfCompleted(city, typeId);
  if (!short) return false;
  return short.units.some((u) => {
    if (u === short.ghost) return true;
    const t = game.getUnitType(u.typeId);
    return t.role === 'military' || !!t.settler;
  });
}

function supportableChoice(ctx: Ctx, city: City, choice: string): string {
  const { game } = ctx;
  const ut = UNIT_TYPES.find((u) => u.id === choice);
  if (!ut || !unsupportable(game, city, choice)) return choice;
  const defended = game.units.some((u) => u.civId === city.civId && u.x === city.x && u.y === city.y && game.getUnitType(u.typeId).defense > 0 && !game.getUnitType(u.typeId).settler);
  if (!defended && ut.role === 'military') return choice;
  for (const b of ['factory', 'power_plant', 'mass_transit', 'granary', 'harbor', 'temple', 'library', 'marketplace', 'aqueduct', 'courthouse', 'university', 'bank', 'colosseum']) {
    const bd = BUILDINGS.find((x) => x.id === b);
    if (!bd || !ctx.unlockedBuildings.has(b) || city.buildings.includes(b) || !game.cityCanProduce(city, b)) continue;
    if (!affordableUpkeep(ctx, bd.maintenance, bd.id)) continue;
    return b;
  }
  if (game.cityCanProduce(city, 'coinage')) return 'coinage';
  return choice;
}

function chooseProduction(ctx: Ctx, city: City, info: ProdInfo): string {
  const { game } = ctx;
  const coastal = isCoastal(game.map, city.x, city.y);
  const can = (id: string) => {
    if (!(ctx.unlockedBuildings.has(id) || ctx.unlockedUnits.has(id)) || city.buildings.includes(id) || !game.cityCanProduce(city, id)) return false;
    const b = BUILDINGS.find((x) => x.id === id);
    return !b || b.wonder || affordableUpkeep(ctx, b.maintenance, b.id);
  };
  const need = garrisonNeed(ctx, city);
  const have = ctx.garrisonPlan.get(city.id) ?? 0;
  const threat = ctx.threat.get(city.id) ?? 0;
  const hasPalace = city.buildings.includes('palace');

  // 1. Defense first.
  if (have < need) {
    if (threat > 0) tryHurry(ctx, city, ctx.bestDefender);
    if ((ctx.garrisonPlan.get(city.id) ?? 0) < need) return ctx.bestDefender;
  }
  // Transports for an invasion staged here.
  {
    const ship = navalUrgentProduction(ctx, city, ctx.queued);
    if (ship) return ship;
    // A cargo ship for colonists waiting in this port.
    const hull = colonyUrgentProduction(ctx, city);
    if (hull) return hull;
  }
  // Civ II: a civ that lost its capital rebuilds the Palace in its largest city.
  if (!ctx.cities.some((c) => c.buildings.includes('palace')) && can('palace')) {
    const largest = [...ctx.cities].sort((a, b) => b.size - a.size || a.id - b.id)[0];
    if (largest?.id === city.id) return 'palace';
  }
  // Walls against raiders or enemy armies (×3 defense).
  if (threat >= 3 && can('walls') && (city.size >= 3 || hasPalace)) {
    tryHurry(ctx, city, 'walls');
    if (!city.buildings.includes('walls')) return 'walls';
  }

  // 1a. AI-POLLUTION-ISLANDS (b211): Civ II AIs clean pollution near their cities. Crews
  //     cannot reach another landmass, so an island with polluted tiles in our cities' land
  //     and no crew of its own raises one here (b183-28: 35 polluted tiles on China's
  //     islands, all 12 crews on the mainland marking them unreachable).
  if (threat === 0 && city.size >= 2) {
    const crew = islandCleanupCrew(ctx, city, info);
    if (crew) return crew;
  }

  // Civ II switch penalty: finish a half-built improvement or wonder instead of
  // flip-flopping (changing category would throw away half the shields).
  {
    const cur = city.production;
    const curB = cur ? BUILDINGS.find((b) => b.id === cur) : undefined;
    // A young civ still grabbing land does not sink its first cities into a wonder.
    const earlyWonder = !!curB?.wonder && info.expansionOpen && ctx.cities.length < 4;
    if (curB && !curB.coinage && !earlyWonder && city.shields > 0 && game.cityCanProduce(city, curB.id) && !city.buildings.includes(curB.id)) {
      if (!curB.wonder || !info.wonderInProgress.has(curB.id)) return curB.id;
    }
  }

  // 1b. Space race: once the Spire stands (or we can raise it), productive cities
  //     build ship parts ahead of routine improvements.
  if (game.turn > 200) {
    const special = (game as unknown as { aiSpecialProduction?: (c: City) => string | null }).aiSpecialProduction?.call(game, city);
    // tune: one Spire site: the city that already has the most shields in it keeps it.
    const spireElsewhere =
      special === 'apollo' &&
      ctx.cities.some((c) => c.id !== city.id && c.production === 'apollo' && c.shields > (city.production === 'apollo' ? city.shields : 0));
    if (special && !spireElsewhere && (special === 'apollo' || special.startsWith('ss_')) && !info.wonderInProgress.has(special) && game.cityCanProduce(city, special)) {
      const y0 = calcCityYield(city, game.map, ctx.civ, capitalDist(ctx, city), game.cities);
      // Civ II parts are dear (a first flyable ship is ~2,000 shields): every city with
      // modest production pitches in once the race is open. tune: the Spire goes to our
      // most productive city even when no city makes 6 shields (Democracies rarely do).
      if (special === 'apollo' ? y0.shields >= 6 || topShieldCity(ctx) === city.id : y0.shields >= 3 || hasPalace) return special;
    }
  }

  // 2. An early explorer from the capital.
  if (
    hasPalace &&
    game.turn < 30 &&
    !ctx.mem.exploreDone &&
    info.military < ctx.cities.length + 1 &&
    ctx.mem.explorerId === null
  ) {
    return 'warrior';
  }

  // 3. Expansion.
  const yld = calcCityYield(city, game.map, ctx.civ, capitalDist(ctx, city), game.cities);
  // 3a. Established cities raise terrain crews even while the land grab goes on
  //     (the capital keeps pumping out settlers).
  if (!hasPalace && info.workers + info.workersQueued < info.wantWorkers && city.size >= 3 && yld.food >= 1 && threat === 0) {
    const crew = workerChoice(ctx, city, info);
    if (crew) return crew;
  }
  // Settlers cost one population. A size-1 city may still queue one: the engine banks
  // the shields and completes it once the city reaches size 2 (it must be growing).
  const settlerSlots = info.settlerCap - info.settlers - info.settlersQueued;
  if (
    info.expansionOpen &&
    ctx.unlockedUnits.has('settler') &&
    (city.size >= 2 || yld.food > 0) &&
    yld.food >= 0 &&
    settlerSlots > 0 &&
    !(ctx.warCivs.length && threat > 0)
  ) {
    return 'settler';
  }

  // 3b. Terrain crews: about one settler per two cities (Engineers once known), so
  //     worked tiles get irrigated, mined and roaded even while expansion goes on.
  if (info.workers + info.workersQueued < info.wantWorkers && city.size >= 3 && yld.food >= 1 && threat === 0) {
    const crew = workerChoice(ctx, city, info);
    if (crew) return crew;
  }

  // 3c. An Envoy / Agent for embassies (and wartime espionage), from a settled city.
  if (threat === 0 && city.size >= 4 && yld.shields >= 3) {
    const spy = aiSpyProduction(game, ctx.civ, can);
    if (spy) return spy;
  }

  // 4a. Ships: explorers, invasion transports/escorts, coastal defense.
  if (coastal && yld.shields >= 2) {
    const ship = navalProduction(ctx, city, ctx.queued);
    if (ship) return ship;
  }

  // 4. War production. tune: the two most productive cities raise Barracks first, so
  //    the strike force comes out veteran (+50%) as Civ II AIs do.
  if (info.attackers < info.wantAttackers && yld.shields >= 2 && info.military < info.unitRoom + 2) {
    if (can('barracks') && yld.shields >= 5 && (ctx.warCivs.length || ctx.mem.warPlan) && ctx.cities.filter((c) => c.buildings.includes('barracks') || c.production === 'barracks').length < Math.max(3, Math.ceil(ctx.cities.length / 3))) {
      const rank = ctx.cities.filter((c) => c.id !== city.id && calcCityYield(c, game.map, ctx.civ, capitalDist(ctx, c), game.cities).shields > yld.shields).length;
      if (rank < 2) return 'barracks';
    }
    return ctx.bestAttacker;
  }

  // 4b. Broke (deficit at full tax, empty treasury): Coinage before new upkeep (Civ II).
  if (broke(ctx) && threat === 0 && game.cityCanProduce(city, 'coinage')) return 'coinage';

  // 5. Happiness & growth infrastructure.
  const unhappyRisk = city.size >= 3 && (city.unhappy >= city.happy || city.specialists.entertainer > 0);
  if (can('temple') && (city.size >= 3 || unhappyRisk)) return 'temple';
  // tune: Library and Marketplace ahead of the Granary (Civ II AIs build for trade first;
  // granaries everywhere ate upkeep that should have gone to science).
  if (can('library') && city.size >= 3) return 'library';
  if (can('marketplace') && city.size >= 4) return 'marketplace';
  if (can('granary') && city.size >= 5 && yld.food > 0) return 'granary';
  // tune: caravans open trade routes with distant or foreign cities (routes pay trade
  // every turn plus a one-time gold-and-beakers delivery bonus).
  {
    const trader = tradeCaravanChoice(ctx, city, yld.shields, can);
    if (trader) return trader;
  }
  // tune: a Courthouse only where corruption and waste actually bite (none under
  // Democracy; Communism's flat rate is not distance-based).
  if (can('courthouse') && !hasPalace && city.size >= 3 && yld.corruption + (yld.waste ?? 0) >= 3) {
    return 'courthouse';
  }
  if (can('aqueduct') && city.size >= 7) return 'aqueduct';
  if (can('colosseum') && city.size >= 6 && unhappyRisk) return 'colosseum';

  // 6. Garrison upgrade when the best defender clearly outclasses what's inside.
  const inside = game.unitsAt(city.x, city.y).filter((u) => u.civId === ctx.civId && isMilitaryLand(u));
  const bestInside = Math.max(0, ...inside.map((u) => utype(u.typeId).defense));
  if (utype(ctx.bestDefender).defense >= bestInside * 1.6 && city.size >= 3) return ctx.bestDefender;
  if (can('walls') && (threat > 0 || (ctx.warCivs.length && city.size >= 5))) return 'walls';

  // tune: industry before the space age: a Factory (+25%, +50% with a plant) in cities
  // that already make real shields, then a power source.
  if (can('factory') && city.size >= 6 && yld.shields >= 7) return 'factory';
  if (can('power_plant') && city.buildings.includes('factory') && yld.shields >= 10 && !city.buildings.some((b) => ['hydro_plant', 'nuclear_plant', 'solar_plant'].includes(b))) return 'power_plant';
  if (can('university') && city.size >= 6) return 'university';
  if (can('bank') && city.size >= 6) return 'bank';
  if (can('cathedral') && city.size >= 9 && unhappyRisk) return 'cathedral';
  if (can('sewer') && city.size >= 11) return 'sewer';
  // Polluting cities fix it first: Mass Transit for crowds, Recycling for industry.
  if ((city.pollutionLocal ?? 0) >= 6) {
    const breakdown = cityPollution(city, yld.shields, ctx.civ);
    if (can('mass_transit') && breakdown.population >= breakdown.industry) return 'mass_transit';
    if (can('recycling') && breakdown.industry > 0) return 'recycling';
    if (can('mass_transit') && breakdown.population > 0) return 'mass_transit';
  }
  if (can('factory') && city.size >= 8) return 'factory';
  // Superhighways only pay in a big trade city working many road tiles (5 gold upkeep).
  if (can('superhighways') && city.size >= 12 && yld.trade >= 24) return 'superhighways';
  // A Power Plant only pays in a big, productive factory town.
  if (can('power_plant') && city.buildings.includes('factory') && city.size >= 10 && yld.shields >= 15) return 'power_plant';

  // 7. Wonders (and, where the engine offers them, space parts) in productive cities —
  //    not while a young civ (under 4 cities) still has land to settle.
  if ((yld.shields >= 4 + ctx.pers.expansion || hasPalace) && !(info.expansionOpen && ctx.cities.length < 4)) {
    const special = (
      game as unknown as { aiSpecialProduction?: (c: City) => string | null }
    ).aiSpecialProduction?.call(game, city);
    if (special && !info.wonderInProgress.has(special) && game.cityCanProduce(city, special)) {
      return special;
    }
    for (const w of WONDER_ORDER) {
      if (!can(w)) continue;
      if (w === 'colossus' && !coastal) continue;
      if (game.cities.some((c) => c.buildings.includes(w))) continue;
      if (info.wonderInProgress.has(w)) continue;
      return w;
    }
  }
  // 7b. Caravans carry shields to a wonder under way in another city (Civ II).
  const caravanType = can('freight') ? 'freight' : can('caravan') ? 'caravan' : null;
  const caravans = game.units.filter((u) => u.civId === ctx.civId && utype(u.typeId).caravan).length;
  const wonderSite = ctx.cities.find(
    (c) => c.id !== city.id && c.production && BUILDINGS.find((b) => b.id === c.production)?.wonder && cheb(game.map, c.x, c.y, city.x, city.y) <= 12
  );
  if (caravanType && wonderSite && yld.shields >= 3 && caravans < Math.max(2, Math.ceil(ctx.cities.length / 2))) {
    return caravanType;
  }
  // 8. Fallback: extra workers, a reserve unit the treasury can carry, then
  //    lesser improvements. Never an endless stream of unpaid units.
  if (info.workers + info.workersQueued < info.wantWorkers + 1 && city.size >= 3) {
    const crew = workerChoice(ctx, city, info);
    if (crew) return crew;
  }
  // A reserve unit only where units are free to keep (tune: under the Republic and
  // Democracy every unit costs a shield, and pruneUpkeep would disband it again).
  if (freeUnitsPerCity(ctx.civ) > 0 && info.military < Math.min(info.unitRoom, ctx.cities.length * 2)) {
    return info.military < ctx.cities.length * 1.5 ? ctx.bestDefender : ctx.bestAttacker;
  }
  for (const b of ['temple', 'granary', 'library', 'marketplace', 'colosseum', 'courthouse', 'walls', 'aqueduct', 'university', 'bank', 'port']) {
    if (b === 'courthouse' && yld.corruption + (yld.waste ?? 0) < 2) continue;
    if (b === 'port' || b === 'colosseum') continue; // tune: no pricey filler upkeep
    if (can(b)) return b;
  }
  for (const w of WONDER_ORDER) {
    if (can(w) && !game.cities.some((c) => c.buildings.includes(w)) && !info.wonderInProgress.has(w)) {
      return w;
    }
  }
  if (caravanType && caravans < Math.max(1, Math.floor(ctx.cities.length / 3))) return caravanType;
  // tune: extra settlers only while there is land to settle (idle ones ate food all game).
  if (info.expansionOpen && info.settlers + info.settlersQueued < Math.min(ctx.cities.length * 1.5 + 1, info.wantWorkers * 2 + 2)) return 'settler';
  // Nothing useful left: turn shields into gold (Coinage) rather than an endless,
  // upkeep-eating stream of units (late-game unit bloat).
  if (game.cityCanProduce(city, 'coinage')) return 'coinage';
  return ctx.bestDefender;
}

/**
 * A Caravan/Freight to open a trade route (tune): a settled, productive city with a free
 * route slot and a partner in reach, while the civ has few traders on the road.
 */
function tradeCaravanChoice(ctx: Ctx, city: City, shields: number, can: (id: string) => boolean): string | null {
  const { game } = ctx;
  const type = can('freight') ? 'freight' : can('caravan') ? 'caravan' : null;
  if (!type || city.size < 5 || shields < 4 || (ctx.threat.get(city.id) ?? 0) > 0) return null;
  if (routesOf(city, game.cities).length >= MAX_ROUTES) return null;
  const traders = game.units.filter((u) => u.civId === ctx.civId && utype(u.typeId).caravan).length;
  if (traders >= Math.max(1, Math.ceil(ctx.cities.length / 3))) return null;
  const partner = game.cities.some((c) => {
    if (c.id === city.id || c.civId === BARBARIAN_CIV_ID) return false;
    if (c.civId !== ctx.civId && (ctx.enemies.has(c.civId) || !ctx.civ.met.includes(c.civId))) return false;
    const d = cheb(game.map, city.x, city.y, c.x, c.y);
    if (d > 20) return false;
    return c.civId !== ctx.civId || d >= MIN_ROUTE_DISTANCE;
  });
  return partner ? type : null;
}

/** Terrain crews wanted: ~1 per 2 cities, plus more once Engineers (Explosives) arrive. */
function wantWorkerCount(ctx: Ctx): number {
  const n = ctx.cities.length;
  if (!n) return 0;
  // Early land grab: the first few settlers found cities.
  const expansionOpen = ctx.mem.noSitesTurn < 0 || ctx.game.turn - ctx.mem.noSitesTurn > 12;
  if (expansionOpen && n < 3) return 0;
  const base = Math.max(1, Math.ceil((n + 1) / 2));
  // Extra crews while our land is polluted (Civ II AIs send Engineers to clean up).
  let polluted = 0;
  const { map } = ctx.game;
  for (const c of ctx.cities) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (tileAt(map, c.x + dx, c.y + dy)?.pollution) polluted++;
      }
    }
  }
  const cleanup = Math.min(n, Math.ceil(polluted / 2));
  return (ctx.civ.techs.includes('explosives') ? base + Math.ceil(n / 4) : base) + cleanup;
}

/** AI-POLLUTION-ISLANDS: a crew for this city's landmass when its polluted land has none. */
function islandCleanupCrew(ctx: Ctx, city: City, info: ProdInfo): string | null {
  const { game } = ctx;
  const map = game.map;
  const land = landId(game, city.x, city.y);
  const mates = ctx.cities.filter((c) => landId(game, c.x, c.y) === land);
  // Another city on the island already builds one.
  if (mates.some((c) => c.id !== city.id && (c.production === 'engineers' || c.production === 'settler'))) return null;
  let polluted = 0;
  const seen = new Set<string>();
  for (const c of mates) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!isWorkableOffset(dx, dy)) continue;
        const x = wrapX(map, c.x + dx);
        const y = c.y + dy;
        const k = `${x},${y}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const t = tileAt(map, x, y);
        if (t?.pollution && isLand(t) && landId(game, x, y) === land) polluted++;
      }
    }
  }
  if (polluted < 2) return null;
  const crews = game.units.filter(
    (u) => u.civId === ctx.civ.id && ctx.mem.workerIds.has(u.id) && landId(game, u.x, u.y) === land
  ).length;
  // One crew per 3 polluted tiles on the island, at most one per city there.
  if (crews >= Math.min(mates.length, Math.ceil(polluted / 3))) return null;
  // The island city with the least work in hand builds it (a half-built improvement is not
  // thrown away), the larger first.
  // BUILD-DISBAND-LOOP (b216): only a city that can pay the crew's upkeep (it would be disbanded).
  const crewType = ctx.unlockedUnits.has('engineers') ? 'engineers' : 'settler';
  const best = [...mates].filter((c) => c.size >= 2 && !unsupportable(game, c, crewType)).sort((a, b) => a.shields - b.shields || b.size - a.size || a.id - b.id)[0];
  if (best?.id !== city.id) return null;
  return workerChoice(ctx, city, info);
}

/** Engineers when buildable, else a settler, queued as a terrain crew. */
function workerChoice(ctx: Ctx, city: City, info: ProdInfo): string | null {
  const id = ctx.unlockedUnits.has('engineers') && ctx.game.cityCanProduce(city, 'engineers')
    ? 'engineers'
    : ctx.unlockedUnits.has('settler') && ctx.game.cityCanProduce(city, 'settler')
      ? 'settler'
      : null;
  if (id) {
    info.workersQueued++;
    if (!ctx.mem.crewCities.has(city.id)) ctx.mem.crewCities.set(city.id, ctx.game.turn);
  }
  return id;
}

/** Id of our city with the most shields this turn (cached per AI turn). */
function topShieldCity(ctx: Ctx): number {
  if (ctx.topShieldCityId === undefined) {
    let best = -1;
    let bs = -Infinity;
    for (const c of ctx.cities) {
      const sh = calcCityYield(c, ctx.game.map, ctx.civ, capitalDist(ctx, c), ctx.game.cities).shields;
      if (sh > bs) {
        bs = sh;
        best = c.id;
      }
    }
    ctx.topShieldCityId = best;
  }
  return ctx.topShieldCityId;
}

function capitalDist(ctx: Ctx, city: City): number {
  const cap = ctx.cities.find((c) => c.buildings.includes('palace'));
  return cap ? dist(ctx.game.map, cap.x, cap.y, city.x, city.y) : ctx.game.capitalDistance(city);
}

/** Buy an emergency defender with gold (Civ II AI does this constantly). */
function tryHurry(ctx: Ctx, city: City, prod: string): void {
  const { game, civ } = ctx;
  city.production = prod;
  // Civ II: bought items complete at turn end (the defender appears before our next turn).
  if (!game.buyProduction(city).ok) {
    // Units cost twice as much per shield to buy (Civ II): fall back to the best
    // defender the treasury can afford.
    const ut = UNIT_TYPES.find((u) => u.id === prod);
    if (!ut || ut.domain !== 'land') return;
    const alts = UNIT_TYPES.filter(
      (u) => u.id !== prod && u.domain === 'land' && u.role === 'military' && u.defense >= 1 && ctx.unlockedUnits.has(u.id) && game.cityCanProduce(city, u.id)
    ).sort((a, b) => b.defense - a.defense || a.cost - b.cost);
    let ok = false;
    for (const alt of alts) {
      city.production = alt.id;
      if (game.buyProduction(city).ok) {
        ok = true;
        break;
      }
    }
    if (!ok) {
      city.production = prod;
      return;
    }
  }
  void civ;
  if (!UNIT_TYPES.some((u) => u.id === prod)) return;
  ctx.garrisonPlan.set(city.id, (ctx.garrisonPlan.get(city.id) ?? 0) + 1);
}

// ---------------------------------------------------------------------------
// Happiness (entertainers) and tax rates
// ---------------------------------------------------------------------------

function evalDisorder(ctx: Ctx, city: City): boolean {
  ctx.game.refreshCityMood(city);
  return isInDisorder(city);
}

/**
 * AUTOASSIGN-CAUSES-DISORDER: AI cities use the player's default placement — order with the
 * fewest entertainers (real happiness), then food first (economy.arrangeCity).
 */
function arrangeForOrder(ctx: Ctx, city: City): void {
  arrangeCity(city, ctx.game.map, { civ: ctx.civ });
  ctx.game.refreshCityMood(city);
}

function manageMood(ctx: Ctx): void {
  for (const city of ctx.cities) {
    // Re-plan every citizen each turn (specialists reset): order first, then balanced
    // food / shields / trade (the engine's old picker over-valued forests).
    arrangeForOrder(ctx, city);
    // Civ II specialists (size 5+): an entertainer whose luxuries order does not need
    // becomes a scientist (+3 beakers) or, when the treasury is thin, a taxman (+3 gold).
    let guard = 0;
    while (city.size >= 5 && city.specialists.entertainer > 0 && guard++ < 6) {
      const kind = ctx.civ.gold < 30 + ctx.cities.length * 5 ? 'taxman' : 'scientist';
      city.specialists.entertainer -= 1;
      city.specialists[kind] += 1;
      if (evalDisorder(ctx, city)) {
        city.specialists[kind] -= 1;
        city.specialists.entertainer += 1;
        evalDisorder(ctx, city);
        break;
      }
    }
  }
}

function manageRates(ctx: Ctx): void {
  const { game, civ } = ctx;
  if (!ctx.cities.length) return;
  const maxRate = game.maxRate(civ);
  // Units are paid in shields by their home cities; gold only covers buildings.
  const upkeep = civBuildingMaintenance(game.cities, civ.id, civ);
  // Luxuries only when many cities lean on entertainers.
  const strained = ctx.cities.filter(
    (c) => c.size >= 4 && c.specialists.entertainer >= Math.ceil(c.size / 3)
  ).length;
  const lux = ctx.cities.length > 1 && strained * 3 >= ctx.cities.length ? Math.min(4, 1 + strained) : 0;
  setLuxRate(civ, lux);
  // Highest science rate that keeps a healthy treasury: net ≥ 0 when poor,
  // or enough runway (gold + 20 turns of net) when rich. If even full tax runs a
  // deficit, trim unpaid units instead of starving research.
  const netAt = (sci: number): number => {
    setScienceRate(civ, sci);
    let gold = 0;
    for (const c of ctx.cities) {
      gold += calcCityYield(c, game.map, civ, capitalDist(ctx, c), game.cities).gold;
    }
    return gold - upkeep;
  };
  const top = Math.min(maxRate, 10 - lux);
  const floorNet = netAt(0);
  let chosen = 0;
  for (let sci = top; sci > 0; sci--) {
    const net = netAt(sci);
    const reserve = 25 + ctx.cities.length * 3;
    // tune: a big treasury is spent on research over ~12 turns (was 20), not hoarded.
    const runway = civ.gold > reserve * 3 ? 12 : 20;
    if (net >= 1 || civ.gold + net * runway >= reserve || (floorNet < 0 && net >= floorNet - 1 && civ.gold > reserve)) {
      chosen = sci;
      break;
    }
  }
  // tune: in the space race proper (every part buildable and the Spire standing) a
  // Civ II AI turns science down and taxes up to buy ship parts.
  if (spaceRaceMode(ctx)) chosen = Math.min(chosen, 3);
  setScienceRate(civ, chosen);
  setLuxRate(civ, Math.min(lux, 10 - chosen));
}

/** Every spaceship part is buildable, the Spire stands and our ship is not yet flying. */
function spaceRaceMode(ctx: Ctx): boolean {
  const { civ, game } = ctx;
  if (!['space_flight', 'plastics', 'superconductor'].every((t) => civ.techs.includes(t))) return false;
  const sp = civ.space;
  if (sp && (sp.launchedTurn != null || sp.lost || sp.arrived)) return false;
  return game.cities.some((c) => c.buildings.includes('apollo'));
}

/** Debug / sim introspection: the AI's private memory for a civ. */
export function aiDebugMemory(game: Game, civId: number): unknown {
  return memFor(game, civId);
}
