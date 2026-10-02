/**
 * Naval AI: exploration ships, coastal defense, shore bombardment, and simple
 * amphibious invasions (gather → load → sail with escort → land → assault), and
 * colonisation convoys (settlers + an escort ferried to city sites overseas).
 *
 * Coded against `UnitType.transport` capacity so any cargo ship (Trireme,
 * Caravel, Galleon, Transport…) works. Memory is per game (WeakMap, rebuilt
 * after load). Randomness: none needed.
 */
import type { City, CivState, Unit, UnitType } from './types';
import { UNIT_TYPES, BARBARIAN_CIV_ID, CIVS } from './types';
import type { Game } from './game';
import { isLand, isOcean, isCoastal } from './map';
import { areAtWar, ensureDiplo, spaceTargetCity } from './diplomacy';
import { utype, estimateAttackOdds, estimateStackOdds, cheb, isMilitaryLand, landDistanceField } from './aiNav';
import { techOpenOcean } from './techBonuses';
import { tileAt, wrapX } from './geo';
import { aOrAn } from './plural';

/** The log line when an invasion lands (ARTICLE-A-AN-VOWEL-ADJ: "An English landing party…"). */
export function landingNotice(civId: number, cityName: string, nearPlayer: boolean): string {
  const adj = CIVS[civId]?.adjective ?? 'Foreign';
  return nearPlayer ? `${aOrAn(adj, true)} landing party comes ashore near ${cityName}!` : `${adj} troops land near ${cityName}.`;
}

// ---------------------------------------------------------------------------
// Geography: landmass / sea components (cached)
// ---------------------------------------------------------------------------

interface Geo {
  turn: number;
  land: Int32Array;
  sea: Int32Array;
}

const GEO = new WeakMap<Game, Geo>();

function label(game: Game, pred: (x: number, y: number) => boolean): Int32Array {
  const { width: w, height: h } = game.map;
  const comp = new Int32Array(w * h).fill(-1);
  let n = 0;
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (comp[i] !== -1) continue;
    const x0 = i % w;
    const y0 = (i - x0) / w;
    if (!pred(x0, y0)) continue;
    comp[i] = n;
    stack.push(i);
    while (stack.length) {
      const c = stack.pop()!;
      const cx = c % w;
      const cy = (c - cx) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = wrapX(game.map, cx + dx);
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          if (comp[ni] !== -1 || !pred(nx, ny)) continue;
          comp[ni] = n;
          stack.push(ni);
        }
      }
    }
    n++;
  }
  return comp;
}

export function geo(game: Game): Geo {
  let g = GEO.get(game);
  if (!g || game.turn - g.turn >= 25 || g.turn > game.turn || g.land.length !== game.map.width * game.map.height) {
    const tiles = game.map.tiles;
    g = {
      turn: game.turn,
      land: label(game, (x, y) => isLand(tiles[y]![x]!)),
      sea: label(game, (x, y) => isOcean(tiles[y]![x]!)),
    };
    GEO.set(game, g);
  }
  return g;
}

export function landId(game: Game, x: number, y: number): number {
  return geo(game).land[y * game.map.width + x]!;
}

/** Sea components touching (x,y) (itself or its 8 neighbours). */
export function seasAround(game: Game, x: number, y: number): Set<number> {
  const g = geo(game);
  const w = game.map.width;
  const out = new Set<number>();
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = wrapX(game.map, x + dx);
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= game.map.height) continue;
      const s = g.sea[ny * w + nx]!;
      if (s >= 0) out.add(s);
    }
  }
  return out;
}

/**
 * Win chance of a fresh (non-veteran, full health) unit of `typeId` owned by
 * `civId` attacking `city` right now — used to pick targets worth a war.
 */
function probeUnit(game: Game, civId: number, typeId: string, city: City): Unit | null {
  const t = utype(typeId);
  if (!t) return null;
  const hp = t.hp ?? 10;
  return {
    id: -1,
    typeId,
    civId,
    x: city.x,
    y: city.y,
    movesLeft: 1,
    fortified: false,
    fortifyTurns: 0,
    hp,
    maxHp: hp,
    veteran: 0,
    orders: 'none',
    gotoPath: null,
    cargo: [],
    embarkedOn: null,
    fuel: 0,
    maxFuel: 0,
  } as Unit;
}

export function typeOddsVsCity(game: Game, civId: number, typeId: string, city: City): number {
  const probe = probeUnit(game, civId, typeId, city);
  return probe ? estimateAttackOdds(game, probe, city.x, city.y) : 0;
}

/**
 * Chance that `n` fresh units of `typeId`, attacking in turn, kill the city's top
 * defender (multi-round attrition) — the war/invasion planners' "can we crack it" test.
 */
export function typeStackOddsVsCity(game: Game, civId: number, typeId: string, city: City, n = 3): number {
  const probe = probeUnit(game, civId, typeId, city);
  return probe ? estimateStackOdds(game, probe, city.x, city.y, n) : 0;
}

// ---------------------------------------------------------------------------
// Memory
// ---------------------------------------------------------------------------

type Phase = 'gather' | 'sail' | 'assault';

interface Invasion {
  targetCityId: number;
  targetCivId: number;
  stageCityId: number;
  transports: number[];
  members: number[];
  escorts: number[];
  phase: Phase;
  formed: number;
  phaseTurn: number;
  landing: { x: number; y: number } | null;
  sea: { x: number; y: number } | null;
  blocked: number;
  size: number;
}

interface NavalMem {
  invasion: Invasion | null;
  explorerShipId: number | null;
  exploreDone: boolean;
  lastPlanTurn: number;
  badTargets: Map<number, number>;
  seen: Set<number>;
  /** (target city, staging city) → can a land army walk there (turn checked). */
  walkable: Map<number, { turn: number; reach: boolean }>;
  /** Colonisation convoys under way. */
  convoys: Convoy[];
  nextConvoy: number;
  colony: ColonyStats;
  /** Overseas sites that failed recently (tile index → retry turn). */
  badSites: Map<number, number>;
  /** Overseas site candidates per origin landmass (rebuilt every few turns). */
  siteCache: Map<number, { turn: number; open: boolean; cities: number; list: SiteCand[] }>;
  /** Landed colonists (unit id → last position), to count cities they found. */
  watch: Map<number, { x: number; y: number }>;
  /** Turns each cargo ship has sat idle in port. */
  idleTurns: Map<number, number>;
  /** No new convoy before this turn (after a failed one). */
  colonyPause: number;
}

const MEM = new WeakMap<Game, Map<number, NavalMem>>();

function navalMem(game: Game, civId: number): NavalMem {
  let m = MEM.get(game);
  if (!m) {
    m = new Map();
    MEM.set(game, m);
  }
  let c = m.get(civId);
  if (!c) {
    c = {
      invasion: null,
      explorerShipId: null,
      exploreDone: false,
      lastPlanTurn: -100,
      badTargets: new Map(),
      seen: new Set(),
      walkable: new Map(),
      convoys: [],
      nextConvoy: 1,
      colony: { launched: 0, landed: 0, lost: 0, founded: 0, aborted: 0 },
      badSites: new Map(),
      siteCache: new Map(),
      watch: new Map(),
      idleTurns: new Map(),
      colonyPause: -1,
    };
    m.set(civId, c);
  }
  return c;
}

// ---------------------------------------------------------------------------
// Host interface (satisfied by ai.ts's Ctx plus a few hooks)
// ---------------------------------------------------------------------------

export interface NavalHost {
  game: Game;
  civ: CivState;
  civId: number;
  cities: City[];
  enemies: Set<number>;
  warCivs: number[];
  busy: Set<number>;
  reserved: Set<number>;
  garrisonIds: Set<number>;
  unlockedUnits: Set<string>;
}

export interface NavalHooks {
  walk(u: Unit, x: number, y: number, stopAt?: number): boolean;
  isAttacker(u: Unit): boolean;
  fortify(u: Unit): void;
  /** Civ we plan to attack but have not declared on yet. */
  warPlanCiv: number | null;
  /** Declare war on a planned target; false if not allowed. */
  declareWar(civId: number): boolean;
  /** Land army member ids (not available to the navy). */
  armyIds: Set<number>;
  explorerId: number | null;
  /** Colonisation callbacks (site scoring lives with the land AI). */
  colony?: ColonyHooks;
}

const alive = (game: Game, u: Unit) => game.units.includes(u);

function carriesAir(t: UnitType): boolean {
  return !!(t as UnitType & { carriesAir?: number }).carriesAir;
}

function seaTypes(host: NavalHost): UnitType[] {
  return UNIT_TYPES.filter((t) => t.domain === 'sea' && host.unlockedUnits.has(t.id));
}

export function bestTransportType(host: NavalHost): UnitType | null {
  const list = seaTypes(host).filter((t) => (t.transport ?? 0) >= 2);
  list.sort(
    (a, b) =>
      (b.transport ?? 0) - (a.transport ?? 0) ||
      b.defense - a.defense ||
      b.moves - a.moves ||
      a.cost - b.cost
  );
  return list[0] ?? null;
}

export function bestWarshipType(host: NavalHost): UnitType | null {
  const list = seaTypes(host).filter((t) => t.attack >= 2 && !carriesAir(t));
  list.sort((a, b) => b.attack + b.defense * 0.5 - (a.attack + a.defense * 0.5) || a.cost - b.cost);
  return list[0] ?? null;
}

function cheapestShip(host: NavalHost): UnitType | null {
  const list = seaTypes(host).filter((t) => !carriesAir(t));
  list.sort((a, b) => a.cost - b.cost || b.moves - a.moves);
  return list[0] ?? null;
}

function capacityOf(u: Unit): number {
  return utype(u.typeId).transport ?? 0;
}

function isWarship(u: Unit): boolean {
  const t = utype(u.typeId);
  return t.domain === 'sea' && t.attack >= 2;
}

/** Move a ship toward (gx,gy) along the engine's own path; returns true if it moved. */
function sail(game: Game, ship: Unit, gx: number, gy: number): boolean {
  if (ship.movesLeft <= 0 || (ship.x === gx && ship.y === gy)) return false;
  const path = game.findUnitPath(ship, gx, gy);
  if (!path.length) return false;
  let moved = false;
  for (const step of path) {
    if (ship.movesLeft <= 0 || !alive(game, ship)) break;
    if (game.unitsAt(step.x, step.y).some((u) => u.civId !== ship.civId)) break;
    const bx = ship.x;
    const by = ship.y;
    if (!game.moveUnit(ship, step.x, step.y)) break;
    if (ship.x === bx && ship.y === by) break;
    moved = true;
  }
  return moved;
}

function loadOnto(unit: Unit, ship: Unit): boolean {
  // Never list a unit on two ships (a stale double listing made disembark loop forever).
  if (unit.embarkedOn === ship.id) return true;
  if (unit.embarkedOn !== null) return false;
  if (ship.cargo.length >= capacityOf(ship)) return false;
  ship.cargo.push(unit.id);
  unit.embarkedOn = ship.id;
  unit.x = ship.x;
  unit.y = ship.y;
  unit.movesLeft = 0;
  unit.fortified = false;
  unit.fortifyTurns = 0;
  unit.orders = 'none';
  unit.gotoPath = null;
  return true;
}

function portFor(host: NavalHost, ship: Unit): City | null {
  const { game } = host;
  const seas = seasAround(game, ship.x, ship.y);
  let best: City | null = null;
  let bd = Infinity;
  for (const c of host.cities) {
    if (!isCoastal(game.map, c.x, c.y)) continue;
    const cs = seasAround(game, c.x, c.y);
    if (![...cs].some((s) => seas.has(s))) continue;
    const d = cheb(game.map, c.x, c.y, ship.x, ship.y);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

function goHome(host: NavalHost, ship: Unit, hooks: NavalHooks): void {
  const port = portFor(host, ship);
  if (!port) return;
  if (ship.x !== port.x || ship.y !== port.y) sail(host.game, ship, port.x, port.y);
  if (ship.x === port.x && ship.y === port.y && ship.cargo.length === 0) {
    hooks.fortify(ship);
    ship.orders = 'sentry';
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Drive every ship of the civ and the current invasion. Marks every unit it
 * commands as busy (and invasion troops as reserved from garrison duty).
 */
export function runNaval(host: NavalHost, hooks: NavalHooks): void {
  const { game, civId } = host;
  const mem = navalMem(game, civId);
  const ships = game.units.filter((u) => u.civId === civId && utype(u.typeId).domain === 'sea');
  const stats = ensureDiplo(game).stats;
  for (const s of ships) {
    if (!mem.seen.has(s.id)) {
      mem.seen.add(s.id);
      stats.shipsBuilt++;
    }
  }
  if (!ships.length && !mem.invasion && !mem.convoys.length) {
    maybePlanInvasion(host, hooks, mem);
    return;
  }
  maybePlanInvasion(host, hooks, mem);
  if (mem.invasion) runInvasion(host, hooks, mem);
  if (hooks.colony) runColonies(host, hooks, hooks.colony, mem);
  const used = new Set<number>();
  if (mem.invasion) {
    for (const id of mem.invasion.transports) used.add(id);
    for (const id of mem.invasion.escorts) used.add(id);
  }
  for (const cv of mem.convoys) if (cv.ship !== null) used.add(cv.ship);
  for (const ship of ships) {
    if (used.has(ship.id) || !alive(game, ship)) continue;
    host.busy.add(ship.id);
    if (ship.movesLeft <= 0) continue;
    if (ship.id === mem.explorerShipId) {
      exploreWithShip(host, hooks, mem, ship);
      continue;
    }
    // Loose cargo from an aborted plan: bring it home and unload.
    if (ship.cargo.length) {
      const port = portFor(host, ship);
      if (port) {
        if (ship.x !== port.x || ship.y !== port.y) sail(game, ship, port.x, port.y);
        if (ship.x === port.x && ship.y === port.y) while (ship.cargo.length && game.disembark(ship, port.x, port.y));
      }
      continue;
    }
    if (retireIdleShip(host, mem, ship)) continue;
    if (isWarship(ship)) patrol(host, hooks, ship);
    else if (!mem.explorerShipId && !mem.exploreDone && needsExploring(host)) {
      mem.explorerShipId = ship.id;
      exploreWithShip(host, hooks, mem, ship);
    } else goHome(host, ship, hooks);
  }
}

// ---------------------------------------------------------------------------
// Exploration
// ---------------------------------------------------------------------------

function needsExploring(host: NavalHost): boolean {
  const { game, civ } = host;
  if (game.turn > 160) return false;
  const others = game.civs.filter((c) => c.id !== civ.id && c.alive && !c.isBarbarian && c.inGame !== false);
  return others.some((c) => !civ.met.includes(c.id));
}

function exploreWithShip(host: NavalHost, hooks: NavalHooks, mem: NavalMem, ship: Unit): void {
  const { game, civId } = host;
  if (!needsExploring(host)) {
    mem.explorerShipId = null;
    mem.exploreDone = true;
    goHome(host, ship, hooks);
    return;
  }
  if (ship.hp < ship.maxHp * 0.5) {
    goHome(host, ship, hooks);
    return;
  }
  // BFS over reachable water for the nearest tile bordering unexplored territory.
  const { width: w, height: h, tiles } = game.map;
  const t = utype(ship.typeId);
  const coastal = !!t.coastalOnly;
  const seen = new Uint8Array(w * h);
  const q: number[] = [ship.y * w + ship.x];
  seen[q[0]!] = 1;
  let goal = -1;
  for (let qi = 0; qi < q.length && qi < 4000; qi++) {
    const c = q[qi]!;
    const cx = c % w;
    const cy = (c - cx) / w;
    if (qi > 0) {
      let unexplored = false;
      for (let dy = -1; dy <= 1 && !unexplored; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const tt = tileAt(game.map, cx + dx, cy + dy);
          if (tt && !tt.explored[civId]) {
            unexplored = true;
            break;
          }
        }
      }
      if (unexplored) {
        goal = c;
        break;
      }
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = wrapX(game.map, cx + dx);
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (seen[ni]) continue;
        const tt = tiles[ny]![nx]!;
        if (!isOcean(tt)) continue;
        if (coastal && !game.nearLand(nx, ny)) continue;
        seen[ni] = 1;
        q.push(ni);
      }
    }
  }
  if (goal < 0) {
    mem.explorerShipId = null;
    mem.exploreDone = true;
    goHome(host, ship, hooks);
    return;
  }
  sail(game, ship, goal % w, Math.floor(goal / w));
}

// ---------------------------------------------------------------------------
// Warships: escort, bombard, defend
// ---------------------------------------------------------------------------

function strikeShips(host: NavalHost, ship: Unit, minOdds: number): boolean {
  const { game } = host;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = wrapX(game.map, ship.x + dx);
      const y = ship.y + dy;
      const tile = tileAt(game.map, x, y);
      if (!tile || !isOcean(tile)) continue;
      const foes = game.unitsAt(x, y).filter((o) => o.civId !== ship.civId);
      if (!foes.length || !foes.every((o) => host.enemies.has(o.civId))) continue;
      if (ship.movesLeft <= 0) return false;
      if (estimateAttackOdds(game, ship, x, y) >= minOdds) {
        game.tryAttack(ship, x, y);
        return true;
      }
    }
  }
  return false;
}

/** Shore bombardment: a strong ship attacks a coastal city's defenders. */
function bombard(host: NavalHost, ship: Unit, city: City, minOdds: number): boolean {
  const { game } = host;
  if (ship.movesLeft <= 0 || cheb(game.map, ship.x, ship.y, city.x, city.y) !== 1) return false;
  const defenders = game.unitsAt(city.x, city.y).filter((u) => u.civId === city.civId);
  if (!defenders.length) return false;
  if (!areAtWar(host.civ, game.civs[city.civId]!)) return false;
  if (estimateAttackOdds(game, ship, city.x, city.y) < minOdds) return false;
  game.tryAttack(ship, city.x, city.y);
  ensureDiplo(game).stats.bombardments++;
  return true;
}

function oceanNextTo(game: Game, x: number, y: number, seas: Set<number> | null, from: Unit): { x: number; y: number } | null {
  const g = geo(game);
  const w = game.map.width;
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = wrapX(game.map, x + dx);
      const ny = y + dy;
      const t = tileAt(game.map, nx, ny);
      if (!t || !isOcean(t)) continue;
      if (seas && !seas.has(g.sea[ny * w + nx]!)) continue;
      if (game.unitsAt(nx, ny).some((u) => u.civId !== from.civId)) continue;
      const d = cheb(game.map, nx, ny, from.x, from.y);
      if (d < bd) {
        bd = d;
        best = { x: nx, y: ny };
      }
    }
  }
  return best;
}

function patrol(host: NavalHost, hooks: NavalHooks, ship: Unit): void {
  const { game } = host;
  if (strikeShips(host, ship, 0.5)) return;
  if (ship.hp < ship.maxHp * 0.55) {
    goHome(host, ship, hooks);
    return;
  }
  if (host.warCivs.length && utype(ship.typeId).attack >= 3) {
    // Bombard the weakest reachable enemy port nearby.
    const seas = seasAround(game, ship.x, ship.y);
    let best: { city: City; spot: { x: number; y: number }; odds: number; d: number } | null = null;
    for (const c of game.cities) {
      if (!host.warCivs.includes(c.civId)) continue;
      const d = cheb(game.map, c.x, c.y, ship.x, ship.y);
      if (d > 14 || !isCoastal(game.map, c.x, c.y)) continue;
      if (![...seasAround(game, c.x, c.y)].some((s) => seas.has(s))) continue;
      const odds = estimateAttackOdds(game, ship, c.x, c.y);
      if (odds < 0.6) continue;
      if (!game.unitsAt(c.x, c.y).some((u) => u.civId === c.civId)) continue;
      const spot = oceanNextTo(game, c.x, c.y, seas, ship);
      if (!spot) continue;
      if (!best || d - odds * 6 < best.d - best.odds * 6) best = { city: c, spot, odds, d };
    }
    if (best) {
      if (cheb(game.map, ship.x, ship.y, best.city.x, best.city.y) > 1) sail(game, ship, best.spot.x, best.spot.y);
      if (alive(game, ship)) bombard(host, ship, best.city, 0.55);
      return;
    }
    // Hunt enemy ships near our coast.
    let prey: Unit | null = null;
    let pd = Infinity;
    for (const o of game.units) {
      if (!host.enemies.has(o.civId) || o.embarkedOn !== null) continue;
      if (utype(o.typeId).domain !== 'sea') continue;
      const d = cheb(game.map, o.x, o.y, ship.x, ship.y);
      if (d > 8 || d >= pd) continue;
      if (estimateAttackOdds(game, ship, o.x, o.y) < 0.6) continue;
      pd = d;
      prey = o;
    }
    if (prey) {
      const spot = oceanNextTo(game, prey.x, prey.y, null, ship);
      if (spot) sail(game, ship, spot.x, spot.y);
      if (alive(game, ship)) strikeShips(host, ship, 0.55);
      return;
    }
  }
  goHome(host, ship, hooks);
}

// ---------------------------------------------------------------------------
// Invasions
// ---------------------------------------------------------------------------

function maybePlanInvasion(host: NavalHost, hooks: NavalHooks, mem: NavalMem): void {
  const { game, civ } = host;
  if (mem.invasion || game.turn - mem.lastPlanTurn < 4) return;
  mem.lastPlanTurn = game.turn;
  const foes = new Set<number>(host.warCivs);
  if (hooks.warPlanCiv !== null) foes.add(hooks.warPlanCiv);
  if (!foes.size) return;
  const tt = bestTransportType(host);
  if (!tt) return;
  const ports = host.cities.filter((c) => isCoastal(game.map, c.x, c.y));
  if (!ports.length) return;
  const myLands = new Set(host.cities.map((c) => landId(game, c.x, c.y)));
  const portSeas = ports.map((p) => ({ p, seas: seasAround(game, p.x, p.y) }));
  const run = ensureDiplo(game).runaway;
  let best: { t: City; stage: City; score: number } | null = null;
  let landChecks = 0;
  const attackerType = UNIT_TYPES.filter(
    (u) => u.domain === 'land' && u.role === 'military' && host.unlockedUnits.has(u.id) && u.attack >= u.defense
  ).sort((a, b) => b.attack - a.attack || a.cost - b.cost)[0];
  if (!attackerType) return;
  for (const t of game.cities) {
    if (!foes.has(t.civId) || t.civId === BARBARIAN_CIV_ID) continue;
    if ((mem.badTargets.get(t.id) ?? -1) > game.turn) continue;
    if (!isCoastal(game.map, t.x, t.y)) continue;
    // Overseas (or across a bay): land armies handle targets they can walk to.
    if (myLands.has(landId(game, t.x, t.y))) {
      const near = host.cities.reduce<City | null>(
        (b, c) => (!b || cheb(game.map, c.x, c.y, t.x, t.y) < cheb(game.map, b.x, b.y, t.x, t.y) ? c : b),
        null
      );
      if (!near) continue;
      const direct = cheb(game.map, near.x, near.y, t.x, t.y);
      if (direct > 16) continue;
      // Cached: can a land army walk there without a long detour?
      const key = t.id * 1000 + near.id;
      const cached = mem.walkable.get(key);
      let reach: boolean;
      if (cached && game.turn - cached.turn < 12) reach = cached.reach;
      else {
        if (landChecks >= 2) continue;
        landChecks++;
        const dist = landDistanceField(game, host.civId, near.x, near.y, Math.min(40, Math.max(14, direct * 2.5 + 4)));
        const w = game.map.width;
        reach = false;
        for (let dy = -1; dy <= 1 && !reach; dy++) {
          for (let dx = -1; dx <= 1 && !reach; dx++) {
            const x = wrapX(game.map, t.x + dx);
            const y = t.y + dy;
            if (x < 0 || y < 0 || x >= w || y >= game.map.height) continue;
            if (dist[y * w + x]! < Infinity) reach = true;
          }
        }
        mem.walkable.set(key, { turn: game.turn, reach });
      }
      if (reach) continue;
    }
    const tSeas = seasAround(game, t.x, t.y);
    let stage: City | null = null;
    let sd = Infinity;
    for (const { p, seas } of portSeas) {
      if (![...seas].some((s) => tSeas.has(s))) continue;
      const d = cheb(game.map, p.x, p.y, t.x, t.y);
      if (d < sd) {
        sd = d;
        stage = p;
      }
    }
    if (!stage || sd > 40) continue;
    // Only towns a small landing party can actually storm.
    // Multi-round combat: three landing units must be able to wear the garrison down.
    if (typeStackOddsVsCity(game, host.civId, attackerType.id, t, 3) < 0.6) continue;
    const odds = typeOddsVsCity(game, host.civId, attackerType.id, t);
    const garrison = game.unitsAt(t.x, t.y).filter((u) => u.civId === t.civId).length;
    let score = sd - odds * 25 + garrison * 3 - t.size * 0.5;
    if (t.civId === run) score -= 8;
    if (spaceTargetCity(game, t.civId) === t.id) score -= 30;
    if (!best || score < best.score) best = { t, stage, score };
  }
  if (!best) return;
  const size = Math.max(3, Math.min(5, 2 + Math.floor(host.cities.length / 3)));
  mem.invasion = {
    targetCityId: best.t.id,
    targetCivId: best.t.civId,
    stageCityId: best.stage.id,
    transports: [],
    members: [],
    escorts: [],
    phase: 'gather',
    formed: game.turn,
    phaseTurn: game.turn,
    landing: null,
    sea: null,
    blocked: 0,
    size,
  };
  void civ;
}

function stagingSeaOf(game: Game, inv: Invasion): Set<number> | null {
  const st = game.cities.find((c) => c.id === inv.stageCityId);
  return st ? seasAround(game, st.x, st.y) : null;
}

/** Urgent ships for an invasion being staged from this city's sea (or null). */
export function navalUrgentProduction(host: NavalHost, city: City, queued: Set<string>): string | null {
  const { game } = host;
  const mem = navalMem(game, host.civId);
  const inv = mem.invasion;
  if (!inv || inv.phase !== 'gather') return null;
  if (!isCoastal(game.map, city.x, city.y)) return null;
  const seas = stagingSeaOf(game, inv);
  if (!seas || ![...seasAround(game, city.x, city.y)].some((x) => seas.has(x))) return null;
  const can = (id: string) => host.unlockedUnits.has(id) && game.cityCanProduce(city, id);
  const tt = bestTransportType(host);
  if (!tt) return null;
  const cap = inv.transports
    .map((id) => game.units.find((u) => u.id === id))
    .reduce((s, u) => s + (u ? capacityOf(u) : 0), 0);
  // Ships already on the stocks in other cities count toward the need.
  let building = 0;
  for (const c of host.cities) {
    if (c.id === city.id || !c.production) continue;
    const t = UNIT_TYPES.find((u) => u.id === c.production);
    if (t && t.domain === 'sea' && (t.transport ?? 0) >= 2) building += t.transport ?? 0;
  }
  const mine = city.production ? UNIT_TYPES.find((u) => u.id === city.production) : undefined;
  if (mine && mine.domain === 'sea' && (mine.transport ?? 0) >= 2 && can(mine.id)) return mine.id;
  if (cap + building < inv.size && inv.transports.length < 3 && can(tt.id)) {
    queued.add('transport');
    return tt.id;
  }
  const ships = game.units.filter((u) => u.civId === host.civId && utype(u.typeId).domain === 'sea');
  const ws = bestWarshipType(host);
  if (
    city.id === inv.stageCityId &&
    ws &&
    ws.attack >= 3 &&
    !inv.escorts.length &&
    !ships.some(isWarship) &&
    can(ws.id) &&
    !queued.has('escort')
  ) {
    queued.add('escort');
    return ws.id;
  }
  return null;
}

/** Is `prod` a ship an invasion staged from this city's sea is waiting for? */
export function isInvasionShipFor(game: Game, civId: number, city: City, prod: string): boolean {
  const inv = navalMem(game, civId).invasion;
  if (!inv || inv.phase !== 'gather' || utype(prod)?.domain !== 'sea') return false;
  const seas = stagingSeaOf(game, inv);
  return !!seas && [...seasAround(game, city.x, city.y)].some((x) => seas.has(x));
}

/** Production request from the navy for a coastal city (or null). */
export function navalProduction(host: NavalHost, city: City, queued: Set<string>): string | null {
  const { game } = host;
  if (!isCoastal(game.map, city.x, city.y)) return null;
  const mem = navalMem(game, host.civId);
  const ships = game.units.filter((u) => u.civId === host.civId && utype(u.typeId).domain === 'sea');
  const can = (id: string) => host.unlockedUnits.has(id) && game.cityCanProduce(city, id);
  if (ships.length >= Math.max(2, Math.ceil(host.cities.length / 2))) return null;
  // Explorer: one cheap ship to meet civs across the water.
  if (!mem.exploreDone && !mem.explorerShipId && needsExploring(host) && !queued.has('explore') && !ships.length) {
    const t = cheapestShip(host);
    if (t && can(t.id) && game.turn >= 15) {
      queued.add('explore');
      return t.id;
    }
  }
  // Coastal defense against enemy ships prowling nearby.
  if (host.warCivs.length && !queued.has('defense')) {
    const threat = game.units.some(
      (u) =>
        host.enemies.has(u.civId) &&
        u.embarkedOn === null &&
        utype(u.typeId).domain === 'sea' &&
        cheb(game.map, u.x, u.y, city.x, city.y) <= 4
    );
    const ws = bestWarshipType(host);
    if (threat && ws && can(ws.id) && !ships.some((s) => isWarship(s) && cheb(game.map, s.x, s.y, city.x, city.y) <= 3)) {
      queued.add('defense');
      return ws.id;
    }
  }
  return null;
}

/** Is an invasion (any phase) planned by `civId` against `target`? */
export function invasionAgainst(game: Game, civId: number, target: number): boolean {
  const inv = navalMem(game, civId).invasion;
  return !!inv && inv.targetCivId === target;
}

/** Does the civ have any city on a landmass shared with `other`'s cities? */
export function sharesLandmass(game: Game, civId: number, other: number): boolean {
  const mine = new Set<number>();
  for (const c of game.cities) if (c.civId === civId) mine.add(landId(game, c.x, c.y));
  return game.cities.some((c) => c.civId === other && mine.has(landId(game, c.x, c.y)));
}

/** Can the civ reach `other` by sea (coastal cities sharing a sea)? */
export function reachableBySea(game: Game, civId: number, other: number): boolean {
  const seas = new Set<number>();
  for (const c of game.cities) {
    if (c.civId !== civId || !isCoastal(game.map, c.x, c.y)) continue;
    for (const s of seasAround(game, c.x, c.y)) seas.add(s);
  }
  if (!seas.size) return false;
  return game.cities.some(
    (c) => c.civId === other && isCoastal(game.map, c.x, c.y) && [...seasAround(game, c.x, c.y)].some((s) => seas.has(s))
  );
}

function abandon(host: NavalHost, mem: NavalMem, badFor = 20): void {
  const inv = mem.invasion;
  if (!inv) return;
  mem.badTargets.set(inv.targetCityId, host.game.turn + badFor);
  mem.invasion = null;
}

function findLanding(host: NavalHost, inv: Invasion, target: City, from: Unit): boolean {
  const { game } = host;
  const g = geo(game);
  const w = game.map.width;
  const stage = host.cities.find((c) => c.id === inv.stageCityId);
  const seas = stage ? seasAround(game, stage.x, stage.y) : seasAround(game, from.x, from.y);
  let best: { l: { x: number; y: number }; s: { x: number; y: number }; score: number } | null = null;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const lx = wrapX(game.map, target.x + dx);
      const ly = target.y + dy;
      const lt = tileAt(game.map, lx, ly);
      if (!lt || !isLand(lt) || game.cityAt(lx, ly)) continue;
      if (game.unitsAt(lx, ly).some((u) => u.civId !== host.civId)) continue;
      // A sea tile next to the landing spot, in our sea.
      for (let ey = -1; ey <= 1; ey++) {
        for (let ex = -1; ex <= 1; ex++) {
          const sx = wrapX(game.map, lx + ex);
          const sy = ly + ey;
          const st = tileAt(game.map, sx, sy);
          if (!st || !isOcean(st) || !seas.has(g.sea[sy * w + sx]!)) continue;
          if (game.unitsAt(sx, sy).some((u) => u.civId !== host.civId)) continue;
          const terr = lt.terrain === 'hills' ? -3 : lt.terrain === 'forest' || lt.terrain === 'swamp' ? -1.5 : 0;
          const river = lt.river ? -1 : 0;
          const score = cheb(game.map, sx, sy, from.x, from.y) * 0.3 + terr + river;
          if (!best || score < best.score) best = { l: { x: lx, y: ly }, s: { x: sx, y: sy }, score };
        }
      }
    }
  }
  if (!best) return false;
  inv.landing = best.l;
  inv.sea = best.s;
  return true;
}

function runInvasion(host: NavalHost, hooks: NavalHooks, mem: NavalMem): void {
  const { game, civId } = host;
  const inv = mem.invasion!;
  const stats = ensureDiplo(game).stats;
  const byId = new Map(game.units.filter((u) => u.civId === civId).map((u) => [u.id, u]));
  inv.transports = inv.transports.filter((id) => byId.has(id));
  inv.escorts = inv.escorts.filter((id) => byId.has(id));
  inv.members = inv.members.filter((id) => byId.has(id));
  const target = game.cities.find((c) => c.id === inv.targetCityId);
  const stage = host.cities.find((c) => c.id === inv.stageCityId);
  const targetCiv = target ? game.civs[target.civId] : undefined;
  const hostile =
    !!target && !!targetCiv && target.civId !== civId && (areAtWar(host.civ, targetCiv) || hooks.warPlanCiv === target.civId);
  if (target && target.civId === civId) {
    stats.invasionCaptures++;
    mem.invasion = null;
    return;
  }
  if (!target || !hostile || (!stage && inv.phase === 'gather')) {
    abandon(host, mem, 10);
    return;
  }
  const transports = inv.transports.map((id) => byId.get(id)!);
  const escorts = inv.escorts.map((id) => byId.get(id)!);
  const members = inv.members.map((id) => byId.get(id)!);
  for (const u of [...transports, ...escorts]) host.busy.add(u.id);
  for (const u of members) {
    host.busy.add(u.id);
    host.reserved.add(u.id);
  }

  if (inv.phase === 'gather') {
    if (game.turn - inv.phaseTurn > 30) {
      abandon(host, mem);
      return;
    }
    const st = stage!;
    const stageLand = landId(game, st.x, st.y);
    // Transports: recruit idle cargo ships in range.
    let cap = transports.reduce((s, u) => s + capacityOf(u), 0);
    const stageSeas = seasAround(game, st.x, st.y);
    const inStageSea = (u: Unit) => [...seasAround(game, u.x, u.y)].some((x) => stageSeas.has(x));
    if (cap < inv.size) {
      for (const u of game.units) {
        if (!inStageSea(u)) continue;
        if (cap >= inv.size || inv.transports.length >= 3) break;
        if (u.civId !== civId || capacityOf(u) < 2 || inv.transports.includes(u.id) || u.cargo.length) continue;
        if (utype(u.typeId).attack >= 3 && utype(u.typeId).transport! < 3) continue;
        if (u.id === navalMem(game, civId).explorerShipId) continue;
        if (mem.convoys.some((cv) => cv.ship === u.id)) continue;
        if (cheb(game.map, u.x, u.y, st.x, st.y) > 25) continue;
        inv.transports.push(u.id);
        transports.push(u);
        host.busy.add(u.id);
        cap += capacityOf(u);
      }
    }
    // Escort: one warship if we have one idle.
    if (!inv.escorts.length) {
      const w = game.units.find(
        (u) => u.civId === civId && isWarship(u) && capacityOf(u) === 0 && !inv.transports.includes(u.id) && cheb(game.map, u.x, u.y, st.x, st.y) <= 20 && inStageSea(u)
      ) ?? game.units.find(
        (u) => u.civId === civId && isWarship(u) && !inv.transports.includes(u.id) && !u.cargo.length && cheb(game.map, u.x, u.y, st.x, st.y) <= 20 && inStageSea(u)
      );
      if (w) {
        inv.escorts.push(w.id);
        escorts.push(w);
        host.busy.add(w.id);
      }
    }
    // Troops: free attackers (plus one defender) on the staging landmass.
    const want = Math.max(2, Math.min(inv.size, cap || inv.size));
    if (members.length < want) {
      const cands = game.units
        .filter(
          (u) =>
            u.civId === civId &&
            u.embarkedOn === null &&
            isMilitaryLand(u) &&
            !host.busy.has(u.id) &&
            !host.garrisonIds.has(u.id) &&
            !hooks.armyIds.has(u.id) &&
            u.id !== hooks.explorerId &&
            landId(game, u.x, u.y) === stageLand &&
            cheb(game.map, u.x, u.y, st.x, st.y) <= 16
        )
        // Real strike units first (attack above defense), strongest first.
        .sort((a, b) => {
          const ta = utype(a.typeId);
          const tb = utype(b.typeId);
          const sa = (ta.attack > ta.defense ? 100 : 0) + ta.attack * 3 - cheb(game.map, a.x, a.y, st.x, st.y);
          const sb = (tb.attack > tb.defense ? 100 : 0) + tb.attack * 3 - cheb(game.map, b.x, b.y, st.x, st.y);
          return sb - sa || a.id - b.id;
        });
      const hasDef = members.some((u) => !hooks.isAttacker(u));
      for (const u of cands) {
        if (members.length >= want) break;
        const att = hooks.isAttacker(u);
        if (!att && (hasDef || members.length < want - 1)) continue;
        // Leave at least one defender in any city we pull from.
        const c = game.cityAt(u.x, u.y);
        if (c && c.civId === civId) {
          const others = game.unitsAt(c.x, c.y).filter((x) => x.civId === civId && x.id !== u.id && isMilitaryLand(x));
          if (!others.length) continue;
        }
        inv.members.push(u.id);
        members.push(u);
        host.busy.add(u.id);
        host.reserved.add(u.id);
      }
    }
    // Everyone to the staging port.
    for (const u of members) {
      if (u.embarkedOn !== null) continue;
      if ((u.x !== st.x || u.y !== st.y) && u.movesLeft > 0) {
        u.fortified = false;
        hooks.walk(u, st.x, st.y);
      }
      if (alive(game, u) && u.x === st.x && u.y === st.y) hooks.fortify(u);
    }
    for (const s of [...transports, ...escorts]) {
      if (s.x !== st.x || s.y !== st.y) sail(game, s, st.x, st.y);
    }
    const docked = transports.filter((s) => alive(game, s) && s.x === st.x && s.y === st.y);
    const ready = members.filter((u) => alive(game, u) && u.x === st.x && u.y === st.y);
    const dockedCap = docked.reduce((s, u) => s + capacityOf(u) - u.cargo.length, 0);
    const attackersReady = ready.filter((u) => hooks.isAttacker(u)).length;
    const waited = game.turn - inv.phaseTurn;
    const enough =
      docked.length &&
      attackersReady >= 2 &&
      (ready.length >= Math.min(want, dockedCap) || (waited > 14 && ready.length >= 2));
    if (!enough) return;
    // Sail only with a force that can actually storm the town.
    let bestOdds = 0;
    const strikers = Math.max(1, ready.filter((u) => hooks.isAttacker(u)).length);
    for (const u of ready) if (hooks.isAttacker(u)) bestOdds = Math.max(bestOdds, estimateStackOdds(game, u, target.x, target.y, strikers));
    if (bestOdds < 0.6) {
      if (waited > 12) abandon(host, mem, 25);
      else if (members.length >= want) {
        // Swap out the weakest member so a better strike unit can join.
        const weakest = [...members].sort(
          (a, b) => utype(a.typeId).attack - utype(b.typeId).attack || a.id - b.id
        )[0];
        if (weakest) inv.members = inv.members.filter((id) => id !== weakest.id);
      }
      return;
    }
    // Load and sail.
    for (const u of ready) {
      const ship = docked.find((s) => s.cargo.length < capacityOf(s));
      if (!ship) break;
      loadOnto(u, ship);
    }
    // Leave behind unloaded members and empty ships.
    inv.members = inv.members.filter((id) => byId.get(id)?.embarkedOn != null);
    inv.transports = docked.filter((s) => s.cargo.length > 0).map((s) => s.id);
    inv.phase = 'sail';
    inv.phaseTurn = game.turn;
    stats.invasionsLaunched++;
    return;
  }

  if (inv.phase === 'sail') {
    const loaded = transports.filter((s) => alive(game, s) && s.cargo.length > 0);
    if (!loaded.length || game.turn - inv.phaseTurn > 30) {
      abandon(host, mem);
      return;
    }
    if (hooks.warPlanCiv === target.civId && !areAtWar(host.civ, targetCiv!)) {
      const lead0 = loaded[0]!;
      if (cheb(game.map, lead0.x, lead0.y, target.x, target.y) <= 7 && !hooks.declareWar(target.civId)) {
        abandon(host, mem, 40);
        return;
      }
    }
    if (!inv.landing || game.unitsAt(inv.landing.x, inv.landing.y).some((u) => u.civId !== civId)) {
      if (!findLanding(host, inv, target, loaded[0]!)) {
        inv.blocked++;
        if (inv.blocked > 4) abandon(host, mem);
        return;
      }
    }
    const landing = inv.landing!;
    const seaSpot = inv.sea!;
    let landed = 0;
    for (const s of loaded) {
      if (cheb(game.map, s.x, s.y, landing.x, landing.y) > 1) {
        const moved = sail(game, s, seaSpot.x, seaSpot.y);
        if (!moved && cheb(game.map, s.x, s.y, landing.x, landing.y) > 1 && s.movesLeft > 0) {
          inv.blocked++;
          if (inv.blocked > 3) inv.landing = null;
          if (inv.blocked > 8) {
            abandon(host, mem);
            return;
          }
        }
      }
      if (!alive(game, s)) continue;
      if (cheb(game.map, s.x, s.y, landing.x, landing.y) <= 1 && areAtWar(host.civ, targetCiv!)) {
        // Unload onto the landing tile (or any free land next to both ship and target).
        const spots: { x: number; y: number }[] = [landing];
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const x = wrapX(game.map, s.x + dx);
            const y = s.y + dy;
            const t = tileAt(game.map, x, y);
            if (!t || !isLand(t) || game.cityAt(x, y)) continue;
            if (cheb(game.map, x, y, target.x, target.y) > 2) continue;
            spots.push({ x, y });
          }
        }
        while (s.cargo.length) {
          const spot = spots.find(
            (p) =>
              cheb(game.map, p.x, p.y, s.x, s.y) <= 1 &&
              !game.unitsAt(p.x, p.y).some((u) => u.civId !== civId) &&
              !game.cityAt(p.x, p.y)
          );
          if (!spot || !game.disembark(s, spot.x, spot.y)) break;
          landed++;
        }
      }
    }
    // Escorts shadow the lead transport and pick off threats.
    const lead = loaded.find((s) => alive(game, s)) ?? null;
    for (const e of escorts) {
      if (!alive(game, e) || e.movesLeft <= 0) continue;
      if (strikeShips(host, e, 0.55)) continue;
      if (lead && (e.x !== lead.x || e.y !== lead.y)) sail(game, e, lead.x, lead.y);
      if (alive(game, e)) bombard(host, e, target, 0.6);
    }
    if (landed) {
      stats.invasionsLanded++;
      const pid = game.config.playerCivId;
      const me = game.civs[pid];
      if (target.civId === pid || me?.met.includes(civId)) {
        game.log(
          landingNotice(civId, target.name, target.civId === pid),
          'combat',
          target,
          [civId, target.civId]
        );
      }
      inv.phase = 'assault';
      inv.phaseTurn = game.turn;
    }
    return;
  }

  // Assault.
  if (game.turn - inv.phaseTurn > 15) {
    mem.invasion = null;
    return;
  }
  const ashore = members.filter((u) => alive(game, u) && u.embarkedOn === null);
  const stillAboard = transports.some((s) => alive(game, s) && s.cargo.length > 0);
  if (!ashore.length && !stillAboard) {
    abandon(host, mem, 30);
    return;
  }
  // Ships: finish unloading stragglers, bombard, then head home.
  for (const s of transports) {
    if (!alive(game, s)) continue;
    if (s.cargo.length && cheb(game.map, s.x, s.y, target.x, target.y) <= 2) {
      for (let dy = -1; dy <= 1 && s.cargo.length; dy++) {
        for (let dx = -1; dx <= 1 && s.cargo.length; dx++) {
          const x = wrapX(game.map, s.x + dx);
          const y = s.y + dy;
          const t = tileAt(game.map, x, y);
          if (!t || !isLand(t) || game.cityAt(x, y)) continue;
          if (game.unitsAt(x, y).some((u) => u.civId !== civId)) continue;
          while (s.cargo.length && game.disembark(s, x, y));
        }
      }
    }
    if (!s.cargo.length) {
      inv.transports = inv.transports.filter((id) => id !== s.id);
      goHome(host, s, hooks);
    }
  }
  for (const e of escorts) {
    if (!alive(game, e) || e.movesLeft <= 0) continue;
    if (!bombard(host, e, target, 0.5)) strikeShips(host, e, 0.55);
  }
  const attackers = ashore.filter((u) => hooks.isAttacker(u));
  const adjacent = attackers.filter((u) => cheb(game.map, u.x, u.y, target.x, target.y) === 1);
  adjacent.sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp || a.id - b.id);
  for (const u of adjacent) {
    if (!alive(game, u) || u.movesLeft <= 0) continue;
    if (target.civId === civId) break;
    const o = estimateAttackOdds(game, u, target.x, target.y);
    const empty = !game.unitsAt(target.x, target.y).some((x) => x.civId !== civId);
    const stack = adjacent.filter((a) => alive(game, a) && a.movesLeft > 0).length;
    // A stack left on the beach dies together: strike rather than wait.
    // Multi-round combat: even a lost fight wears the garrison down for the next striker.
    if (empty || o >= 0.45 || (stack >= 2 && o >= 0.1) || (game.turn - inv.phaseTurn >= 1 && o >= 0.04)) {
      game.tryAttack(u, target.x, target.y);
    }
  }
  for (const u of ashore) {
    if (!alive(game, u) || u.movesLeft <= 0) continue;
    if (target.civId === civId) break;
    const d = cheb(game.map, u.x, u.y, target.x, target.y);
    if (hooks.isAttacker(u) && d > 1) hooks.walk(u, target.x, target.y, 1);
    else if (!hooks.isAttacker(u)) hooks.fortify(u);
  }
  if (target.civId === civId) {
    stats.invasionCaptures++;
    mem.invasion = null;
  }
}

// ---------------------------------------------------------------------------
// Colonisation: settlers (plus an escort) ferried to city sites overseas
// ---------------------------------------------------------------------------

export interface ColonyStats {
  launched: number;
  landed: number;
  lost: number;
  founded: number;
  aborted: number;
}

export interface ColonyHooks {
  /** Overseas site score (no distance-from-home penalty); -Infinity if illegal. */
  siteScore(x: number, y: number): number;
  minSite: number;
  /** Tile indices other settlers are already headed for. */
  reservedSites(): number[];
  /** Hand a landed settler back to the land AI with a site to found. */
  assignSite(u: Unit, idx: number): void;
  /** Leader's appetite for land (-1..1). */
  expansion: number;
}

interface SiteCand {
  site: number;
  landing: number;
  sea: number;
  port: number;
  dist: number;
  value: number;
}

type ConvoyPhase = 'gather' | 'sail' | 'land' | 'return';

interface Convoy {
  id: number;
  portId: number;
  site: number;
  landing: number;
  sea: number;
  ship: number | null;
  settlers: number[];
  escort: number | null;
  phase: ConvoyPhase;
  formed: number;
  phaseTurn: number;
  /** Turn the ship first sat docked with everyone aboard-ready (-1 = not yet). */
  readySince: number;
  bestDist: number;
  idle: number;
}

/** Settler seats a cargo ship offers a convoy (one seat is kept for the escort). */
function seatsFor(cap: number): number {
  return Math.max(1, Math.min(3, cap - 1));
}

/** Can our cargo ships leave the coast (Seafaring, Lighthouse, or a blue-water hull)? */
function openOcean(host: NavalHost): boolean {
  const { game, civ, civId } = host;
  if (techOpenOcean(civ) || game.hasWonder(civId, 'lighthouse')) return true;
  const tt = bestTransportType(host);
  return !!tt && !tt.coastalOnly;
}

/** Concurrent convoys allowed: 1 early, 2 once the civ has grown, 3 late with big hulls. */
function maxConvoys(host: NavalHost, hooks: ColonyHooks): number {
  const n = host.cities.length;
  const tt = bestTransportType(host);
  if (n >= 12 && (tt?.transport ?? 0) >= 4) return 3;
  if (n >= 5 || (hooks.expansion > 0 && n >= 3)) return 2;
  return 1;
}

/** Can this civ ferry settlers at all (a cargo hull it can build, or one it owns)? */
function hasCargoHull(host: NavalHost): boolean {
  if (bestTransportType(host)) return true;
  return host.game.units.some((u) => u.civId === host.civId && capacityOf(u) >= 2);
}

/**
 * Overseas city sites reachable by sea from our ports on `origin` landmass: a BFS over
 * water (coast-hugging only, unless the hull may cross open ocean) from every port,
 * then each land tile on another landmass next to reached water (or one tile inland)
 * is scored. Cached per origin landmass for a few turns.
 */
function colonyCandidates(host: NavalHost, hooks: ColonyHooks, mem: NavalMem, origin: number): SiteCand[] {
  const { game } = host;
  const open = openOcean(host);
  const cached = mem.siteCache.get(origin);
  if (cached && game.turn - cached.turn < 6 && cached.open === open && cached.cities === game.cities.length) return cached.list;
  const { width: w, height: h, tiles } = game.map;
  const g = geo(game);
  const ports = host.cities.filter((c) => g.land[c.y * w + c.x] === origin && isCoastal(game.map, c.x, c.y));
  const list: SiteCand[] = [];
  if (ports.length) {
    const maxDist = open ? 36 : 28;
    const dist = new Int16Array(w * h).fill(-1);
    const src = new Int32Array(w * h).fill(-1);
    const q: number[] = [];
    const passable = (x: number, y: number) => {
      const t = tiles[y]![x]!;
      return isOcean(t) && (open || game.nearLand(x, y));
    };
    for (const p of ports) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = wrapX(game.map, p.x + dx);
          const y = p.y + dy;
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const i = y * w + x;
          if (dist[i] !== -1 || !passable(x, y)) continue;
          dist[i] = 1;
          src[i] = p.id;
          q.push(i);
        }
      }
    }
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi]!;
      const cd = dist[c]!;
      if (cd >= maxDist) continue;
      const cx = c % w;
      const cy = (c - cx) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = wrapX(game.map, cx + dx);
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const i = y * w + x;
          if (dist[i] !== -1 || !passable(x, y)) continue;
          dist[i] = cd + 1;
          src[i] = src[c]!;
          q.push(i);
        }
      }
    }
    // Land on other landmasses next to reached water: nearest such water tile.
    const shore = new Int32Array(w * h).fill(-1);
    for (let i = 0; i < w * h; i++) {
      const li = g.land[i]!;
      if (li < 0 || li === origin) continue;
      const x = i % w;
      const y = (i - x) / w;
      let bd = Infinity;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = wrapX(game.map, x + dx);
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          const d = dist[ni]!;
          if (d > 0 && d < bd) {
            bd = d;
            shore[i] = ni;
          }
        }
      }
    }
    for (let i = 0; i < w * h; i++) {
      const li = g.land[i]!;
      if (li < 0 || li === origin) continue;
      let landing = -1;
      let extra = 0;
      if (shore[i]! >= 0) landing = i;
      else {
        // One tile inland: land next to it, then walk a step.
        const x = i % w;
        const y = (i - x) / w;
        let bd = Infinity;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = wrapX(game.map, x + dx);
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const ni = ny * w + nx;
            if (g.land[ni] !== li || shore[ni]! < 0) continue;
            const d = dist[shore[ni]!]!;
            if (d < bd) {
              bd = d;
              landing = ni;
            }
          }
        }
        extra = 2;
      }
      if (landing < 0) continue;
      const x = i % w;
      const y = (i - x) / w;
      const raw = hooks.siteScore(x, y);
      if (raw < hooks.minSite) continue;
      const sea = shore[landing]!;
      const d = dist[sea]!;
      list.push({ site: i, landing, sea, port: src[sea]!, dist: d, value: raw - d * 0.5 - extra });
    }
    list.sort((a, b) => b.value - a.value || a.site - b.site);
    list.length = Math.min(list.length, 60);
  }
  mem.siteCache.set(origin, { turn: game.turn, open, cities: game.cities.length, list });
  return list;
}

/** Best still-valid overseas site from `origin` (re-scored now), or null. */
function pickColonySite(
  host: NavalHost,
  hooks: ColonyHooks,
  mem: NavalMem,
  origin: number,
  skip: Convoy | null
): SiteCand | null {
  const { game } = host;
  const w = game.map.width;
  const reserved: number[] = [...hooks.reservedSites()];
  for (const cv of mem.convoys) if (cv !== skip) reserved.push(cv.site);
  const foes = game.cities.filter((c) => c.civId === BARBARIAN_CIV_ID || (c.civId !== host.civId && areAtWar(host.civ, game.civs[c.civId]!)));
  const hostile = game.units.filter((u) => host.enemies.has(u.civId) && u.embarkedOn === null && utype(u.typeId).attack > 0 && utype(u.typeId).domain === 'land');
  let best: SiteCand | null = null;
  let seen = 0;
  for (const c of colonyCandidates(host, hooks, mem, origin)) {
    if (seen >= 16) break;
    const x = c.site % w;
    const y = (c.site - x) / w;
    if ((mem.badSites.get(c.site) ?? -1) > game.turn) continue;
    if (reserved.some((r) => cheb(game.map, r % w, Math.floor(r / w), x, y) < 3)) continue;
    const raw = hooks.siteScore(x, y);
    if (raw < hooks.minSite) continue;
    seen++;
    let v = raw - c.dist * 0.5;
    if (c.landing !== c.site) v -= 2;
    if (foes.some((f) => cheb(game.map, f.x, f.y, x, y) <= 6)) v -= 15;
    if (hostile.some((u) => cheb(game.map, u.x, u.y, x, y) <= 3)) v -= 12;
    if (!best || v > best.value) best = { ...c, value: v };
  }
  return best;
}

/** Settler seats convoys could fill now (0 = no overseas colonising possible). */
export function colonySeats(host: NavalHost, hooks: ColonyHooks): number {
  const { game } = host;
  const mem = navalMem(game, host.civId);
  if (!host.cities.length || game.turn < mem.colonyPause || !hasCargoHull(host)) return 0;
  const tt = bestTransportType(host);
  const cap = Math.max(tt?.transport ?? 2, 2);
  const origins = new Set<number>();
  for (const c of host.cities) if (isCoastal(game.map, c.x, c.y)) origins.add(landId(game, c.x, c.y));
  let any = false;
  for (const o of origins) {
    if (pickColonySite(host, hooks, mem, o, null)) {
      any = true;
      break;
    }
  }
  if (!any && !mem.convoys.length) return 0;
  return maxConvoys(host, hooks) * seatsFor(cap);
}

/** Is this settler booked on a convoy (the navy drives it)? */
export function isColonist(game: Game, civId: number, unitId: number): boolean {
  const mem = navalMem(game, civId);
  return mem.convoys.some((cv) => (cv.phase === 'gather' || cv.phase === 'sail' || cv.phase === 'return') && cv.settlers.includes(unitId));
}

/**
 * A settler without a site at home asks for passage overseas. Joins a convoy
 * gathering on its landmass, or plans a new one when an overseas site beats
 * `homeBest` (the best home site value, or null when home is full). True = booked.
 */
export function requestColonyPassage(host: NavalHost, hooks: ColonyHooks, settler: Unit, homeBest: number | null): boolean {
  const { game } = host;
  const mem = navalMem(game, host.civId);
  if (game.turn < mem.colonyPause) return false;
  const origin = landId(game, settler.x, settler.y);
  if (origin < 0) return false;
  const byId = new Map(game.units.filter((u) => u.civId === host.civId).map((u) => [u.id, u]));
  for (const cv of mem.convoys) {
    if (cv.phase !== 'gather') continue;
    const port = host.cities.find((c) => c.id === cv.portId);
    if (!port || landId(game, port.x, port.y) !== origin) continue;
    const ship = cv.ship !== null ? byId.get(cv.ship) : undefined;
    const seats = seatsFor(ship ? capacityOf(ship) : bestTransportType(host)?.transport ?? 2);
    if (cv.settlers.length >= seats) continue;
    // Only settlers with no site left at home top up a waiting convoy.
    if (homeBest !== null) continue;
    cv.settlers.push(settler.id);
    game.clearActivity(settler);
    return true;
  }
  if (mem.convoys.length >= maxConvoys(host, hooks)) return false;
  if (!hasCargoHull(host)) return false;
  const best = pickColonySite(host, hooks, mem, origin, null);
  if (!best) return false;
  // A voyage costs turns and risk: only beat a home site by a clear margin.
  if (homeBest !== null && best.value - 8 < homeBest + 10) return false;
  const port = host.cities.find((c) => c.id === best.port);
  if (!port) return false;
  mem.convoys.push({
    id: mem.nextConvoy++,
    portId: port.id,
    site: best.site,
    landing: best.landing,
    sea: best.sea,
    ship: null,
    settlers: [settler.id],
    escort: null,
    phase: 'gather',
    formed: game.turn,
    phaseTurn: game.turn,
    readySince: -1,
    bestDist: Infinity,
    idle: 0,
  });
  game.clearActivity(settler);
  return true;
}

/** Cargo ship a gathering convoy is waiting for, to be built in its port (or null). */
export function colonyUrgentProduction(host: NavalHost, city: City): string | null {
  const { game } = host;
  const mem = navalMem(game, host.civId);
  const cv = mem.convoys.find((c) => c.phase === 'gather' && c.ship === null && c.portId === city.id);
  if (!cv) return null;
  const tt = bestTransportType(host);
  if (!tt || !game.cityCanProduce(city, tt.id)) return null;
  // An idle cargo ship in these waters will be recruited instead.
  if (idleCargoShip(host, mem, city)) return null;
  // Already on the stocks elsewhere for this port's sea?
  const seas = seasAround(game, city.x, city.y);
  for (const c of host.cities) {
    if (c.id === city.id || !c.production) continue;
    const t = UNIT_TYPES.find((u) => u.id === c.production);
    if (!t || (t.transport ?? 0) < 2 || t.domain !== 'sea') continue;
    if ([...seasAround(game, c.x, c.y)].some((s) => seas.has(s))) return null;
  }
  return tt.id;
}

/** Is `prod` the cargo ship a convoy in this port is waiting for? */
export function isColonyShipFor(game: Game, civId: number, city: City, prod: string): boolean {
  const t = utype(prod);
  if (!t || t.domain !== 'sea' || (t.transport ?? 0) < 2) return false;
  return navalMem(game, civId).convoys.some((c) => c.phase === 'gather' && c.ship === null && c.portId === city.id);
}

function idleCargoShip(host: NavalHost, mem: NavalMem, port: City): Unit | null {
  const { game, civId } = host;
  const seas = seasAround(game, port.x, port.y);
  const taken = new Set<number>();
  for (const cv of mem.convoys) if (cv.ship !== null) taken.add(cv.ship);
  if (mem.invasion) for (const id of mem.invasion.transports) taken.add(id);
  let best: Unit | null = null;
  let bd = Infinity;
  for (const u of game.units) {
    if (u.civId !== civId || utype(u.typeId).domain !== 'sea' || capacityOf(u) < 2) continue;
    if (taken.has(u.id) || u.cargo.length) continue;
    if (u.id === mem.explorerShipId && !mem.exploreDone) continue;
    if (host.warCivs.length && utype(u.typeId).attack >= 4) continue; // frigates fight
    if (![...seasAround(game, u.x, u.y)].some((s) => seas.has(s))) continue;
    const d = cheb(game.map, u.x, u.y, port.x, port.y);
    if (d > 30 || d >= bd) continue;
    bd = d;
    best = u;
  }
  return best;
}

/** Disband cargo ships left idle in port for long with no convoy or invasion wanting them. */
function retireIdleShip(host: NavalHost, mem: NavalMem, ship: Unit): boolean {
  const { game } = host;
  const t = utype(ship.typeId);
  if (capacityOf(ship) < 2 || t.attack >= 3 || ship.id === mem.explorerShipId) {
    mem.idleTurns.delete(ship.id);
    return false;
  }
  const inPort = !!game.cityAt(ship.x, ship.y);
  const n = inPort ? (mem.idleTurns.get(ship.id) ?? 0) + 1 : 0;
  mem.idleTurns.set(ship.id, n);
  // Still wanted: a convoy is gathering, or an invasion is short of hulls.
  const invNeeds = !!mem.invasion && mem.invasion.phase === 'gather' && mem.invasion.transports.length < 3;
  if (n < 20 || invNeeds || mem.convoys.some((c) => c.phase === 'gather')) return false;
  // Keep one hull for the next colonists while overseas land remains.
  const tt = bestTransportType(host);
  const others = game.units.filter(
    (u) => u.civId === host.civId && u.id !== ship.id && capacityOf(u) >= 2 && utype(u.typeId).attack < 3
  ).length;
  const obsolete = !!tt && (tt.transport ?? 0) > capacityOf(ship);
  const hasSites = [...mem.siteCache.values()].some((c) => c.list.length > 0 && game.turn - c.turn < 20);
  if (hasSites && !obsolete && others === 0) return false;
  mem.idleTurns.delete(ship.id);
  game.removeUnit(ship);
  return true;
}

function releaseConvoy(host: NavalHost, mem: NavalMem, cv: Convoy, failed: boolean): void {
  mem.convoys = mem.convoys.filter((c) => c !== cv);
  if (failed) {
    mem.colony.aborted++;
    mem.badSites.set(cv.site, host.game.turn + 30);
    mem.colonyPause = host.game.turn + 8;
  }
}

/** Re-target a convoy to the best free site from its origin; false if none. */
function retarget(host: NavalHost, hooks: ColonyHooks, mem: NavalMem, cv: Convoy, origin: number): boolean {
  mem.badSites.set(cv.site, host.game.turn + 30);
  const best = pickColonySite(host, hooks, mem, origin, cv);
  if (!best) return false;
  cv.site = best.site;
  cv.landing = best.landing;
  cv.sea = best.sea;
  cv.bestDist = Infinity;
  cv.idle = 0;
  return true;
}

/** A free defender near the port to escort the colonists (never a city's last guard). */
function findEscort(host: NavalHost, hooks: NavalHooks, port: City): Unit | null {
  const { game, civId } = host;
  const land = landId(game, port.x, port.y);
  let best: Unit | null = null;
  let bs = -Infinity;
  for (const u of game.units) {
    if (u.civId !== civId || u.embarkedOn !== null || !isMilitaryLand(u)) continue;
    if (host.busy.has(u.id) || host.reserved.has(u.id) || hooks.armyIds.has(u.id) || u.id === hooks.explorerId) continue;
    if (landId(game, u.x, u.y) !== land) continue;
    const d = cheb(game.map, u.x, u.y, port.x, port.y);
    if (d > 10) continue;
    const c = game.cityAt(u.x, u.y);
    if (c && c.civId === civId) {
      const others = game.unitsAt(c.x, c.y).filter((x) => x.civId === civId && x.id !== u.id && isMilitaryLand(x)).length;
      if (others < 2) continue;
    }
    const t = utype(u.typeId);
    const s = t.defense * 3 - d * 0.5 + (hooks.isAttacker(u) ? -2 : 0);
    if (s > bs) {
      bs = s;
      best = u;
    }
  }
  return best;
}

function runColonies(host: NavalHost, hooks: NavalHooks, ch: ColonyHooks, mem: NavalMem): void {
  const { game, civId } = host;
  const w = game.map.width;
  const byId = new Map(game.units.filter((u) => u.civId === civId).map((u) => [u.id, u]));
  // Landed colonists: count the cities they found.
  for (const [id, pos] of [...mem.watch]) {
    const u = byId.get(id);
    if (u) {
      pos.x = u.x;
      pos.y = u.y;
      continue;
    }
    mem.watch.delete(id);
    if (host.cities.some((c) => cheb(game.map, c.x, c.y, pos.x, pos.y) <= 1)) mem.colony.founded++;
  }
  for (const cv of [...mem.convoys]) {
    const ship = cv.ship !== null ? byId.get(cv.ship) : undefined;
    if (cv.ship !== null && !ship) {
      // Sunk (or disbanded) with colonists aboard: the cargo went down with it.
      if (cv.phase === 'sail' || cv.phase === 'return') {
        mem.colony.lost++;
        releaseConvoy(host, mem, cv, true);
        continue;
      }
      cv.ship = null;
    }
    cv.settlers = cv.settlers.filter((id) => byId.has(id));
    if (cv.escort !== null && !byId.has(cv.escort)) cv.escort = null;
    const port = host.cities.find((c) => c.id === cv.portId);
    const settlers = cv.settlers.map((id) => byId.get(id)!);
    const escort = cv.escort !== null ? byId.get(cv.escort)! : null;
    for (const u of settlers) host.busy.add(u.id);
    if (escort) {
      host.busy.add(escort.id);
      host.reserved.add(escort.id);
    }
    if (ship) host.busy.add(ship.id);
    const sx = cv.site % w;
    const sy = Math.floor(cv.site / w);
    const lx = cv.landing % w;
    const ly = Math.floor(cv.landing / w);

    if (cv.phase === 'gather') {
      if (!port || !settlers.length || game.turn - cv.phaseTurn > 30) {
        releaseConvoy(host, mem, cv, !!port && settlers.length > 0);
        if (ship) goHome(host, ship, hooks);
        continue;
      }
      const origin = landId(game, port.x, port.y);
      if (ch.siteScore(sx, sy) < ch.minSite * 0.8 && !retarget(host, ch, mem, cv, origin)) {
        releaseConvoy(host, mem, cv, false);
        continue;
      }
      let sh = ship ?? null;
      if (!sh) {
        sh = idleCargoShip(host, mem, port);
        if (sh) {
          cv.ship = sh.id;
          host.busy.add(sh.id);
          mem.idleTurns.delete(sh.id);
          if (sh.id === mem.explorerShipId) mem.explorerShipId = null;
        }
      }
      const seats = seatsFor(sh ? capacityOf(sh) : bestTransportType(host)?.transport ?? 2);
      while (cv.settlers.length > seats) cv.settlers.pop();
      const aboard = settlers.filter((u) => cv.settlers.includes(u.id));
      let esc = escort;
      if (!esc && sh && (sh.cargo.length === 0) && capacityOf(sh) > aboard.length) {
        esc = findEscort(host, hooks, port);
        if (esc) {
          cv.escort = esc.id;
          host.busy.add(esc.id);
          host.reserved.add(esc.id);
        }
      }
      for (const u of esc ? [...aboard, esc] : aboard) {
        if (u.x === port.x && u.y === port.y) {
          if (u === esc) hooks.fortify(u);
          else u.movesLeft = 0;
          continue;
        }
        if (u.movesLeft > 0) {
          u.fortified = false;
          if (!hooks.walk(u, port.x, port.y) && landId(game, u.x, u.y) !== landId(game, port.x, port.y)) {
            // Cannot reach the port by land: drop out of the convoy.
            if (u === esc) cv.escort = null;
            else cv.settlers = cv.settlers.filter((id) => id !== u.id);
          }
        }
      }
      if (!sh) continue;
      if (sh.x !== port.x || sh.y !== port.y) {
        sail(game, sh, port.x, port.y);
        continue;
      }
      const ready = aboard.filter((u) => alive(game, u) && u.x === port.x && u.y === port.y);
      if (!ready.length) continue;
      if (cv.readySince < 0) cv.readySince = game.turn;
      const waited = game.turn - cv.readySince;
      const allHere = ready.length === cv.settlers.length;
      const escHere = !esc || (esc.x === port.x && esc.y === port.y);
      // Wait briefly for stragglers, extra colonists and the escort.
      if ((!allHere || !escHere) && waited < 5) continue;
      if (allHere && ready.length < seats && waited < 2) continue;
      // Enemy warships prowling outside: hold in port a little.
      const danger = game.units.some(
        (u) => host.enemies.has(u.civId) && u.embarkedOn === null && utype(u.typeId).domain === 'sea' && utype(u.typeId).attack >= 2 && cheb(game.map, u.x, u.y, port.x, port.y) <= 3
      );
      if (danger && waited < 6) continue;
      for (const u of ready) loadOnto(u, sh);
      if (esc && esc.x === port.x && esc.y === port.y && sh.cargo.length < capacityOf(sh)) loadOnto(esc, sh);
      else if (esc) {
        host.reserved.delete(esc.id);
        cv.escort = null;
      }
      cv.settlers = ready.map((u) => u.id);
      cv.phase = 'sail';
      cv.phaseTurn = game.turn;
      mem.colony.launched++;
      // Fall through: the ship sets sail with whatever moves it has left.
    }

    if (cv.phase === 'sail') {
      const sh = cv.ship !== null ? byId.get(cv.ship) : undefined;
      if (!sh) {
        releaseConvoy(host, mem, cv, true);
        continue;
      }
      if (!game.landCargo(sh).some((u) => utype(u.typeId).settler)) {
        cv.phase = 'return';
      } else if (game.turn - cv.phaseTurn > 25) {
        cv.phase = 'return';
      } else {
        const origin = port ? landId(game, port.x, port.y) : landId(game, sh.x, sh.y);
        // Site taken (or now next to a rival) while at sea: pick another.
        if (ch.siteScore(sx, sy) < ch.minSite * 0.8 || game.unitsAt(lx, ly).some((u) => u.civId !== civId)) {
          if (!retarget(host, ch, mem, cv, origin)) cv.phase = 'return';
        }
      }
      if (cv.phase === 'sail') {
        const tx = cv.landing % w;
        const ty = Math.floor(cv.landing / w);
        const seaX = cv.sea % w;
        const seaY = Math.floor(cv.sea / w);
        if (cheb(game.map, sh.x, sh.y, tx, ty) > 1) {
          sail(game, sh, seaX, seaY);
          if (!alive(game, sh)) continue;
          const d = cheb(game.map, sh.x, sh.y, seaX, seaY);
          if (d < cv.bestDist) {
            cv.bestDist = d;
            cv.idle = 0;
          } else if (cheb(game.map, sh.x, sh.y, tx, ty) > 1) {
            cv.idle++;
            if (cv.idle === 3) {
              // Blocked approach: any other free water next to the landing.
              const alt = oceanNextTo(game, tx, ty, null, sh);
              if (alt) cv.sea = alt.y * w + alt.x;
            } else if (cv.idle >= 6) {
              if (!retarget(host, ch, mem, cv, originOf(host, port, sh))) cv.phase = 'return';
            }
          }
        }
        if (cv.phase === 'sail' && cheb(game.map, sh.x, sh.y, tx, ty) <= 1) {
          // Come ashore on the landing tile (or any free land of that island next to the ship).
          const spots: { x: number; y: number }[] = [{ x: tx, y: ty }];
          const isl = landId(game, tx, ty);
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const x = wrapX(game.map, sh.x + dx);
              const y = sh.y + dy;
              const t = tileAt(game.map, x, y);
              if (!t || !isLand(t) || landId(game, x, y) !== isl) continue;
              spots.push({ x, y });
            }
          }
          let landed = 0;
          for (const u of [...game.landCargo(sh)]) {
            const spot = spots.find((p) => !game.unloadBlock(sh, p.x, p.y) && !game.cityAt(p.x, p.y));
            if (!spot || !game.disembark(sh, spot.x, spot.y, u.id)) break;
            landed++;
            if (utype(u.typeId).settler) {
              ch.assignSite(u, cv.site);
              mem.watch.set(u.id, { x: u.x, y: u.y });
            }
          }
          if (landed) {
            mem.colony.landed++;
            cv.settlers = [];
            cv.ship = null;
            cv.phase = 'land';
            cv.phaseTurn = game.turn;
            if (sh.cargo.length === 0) goHome(host, sh, hooks);
            else {
              // Could not land everyone: bring the rest home.
              cv.phase = 'return';
              cv.ship = sh.id;
            }
          } else {
            cv.idle++;
            if (cv.idle >= 4 && !retarget(host, ch, mem, cv, originOf(host, port, sh))) cv.phase = 'return';
          }
        }
      }
      if (cv.phase !== 'return') continue;
    }

    if (cv.phase === 'return') {
      const sh = cv.ship !== null ? byId.get(cv.ship) : undefined;
      if (!sh || !sh.cargo.length) {
        if (sh) goHome(host, sh, hooks);
        releaseConvoy(host, mem, cv, true);
        continue;
      }
      host.busy.add(sh.id);
      const home = portFor(host, sh);
      if (!home || game.turn - cv.phaseTurn > 40) {
        // No port reachable (or hopelessly late): drop the plan; the navy's loose-cargo
        // handling brings the colonists home once a port is reachable again.
        releaseConvoy(host, mem, cv, true);
        continue;
      }
      if (sh.x !== home.x || sh.y !== home.y) sail(game, sh, home.x, home.y);
      if (alive(game, sh) && sh.x === home.x && sh.y === home.y) {
        while (sh.cargo.length && game.disembark(sh, home.x, home.y));
        releaseConvoy(host, mem, cv, true);
      }
      continue;
    }

    if (cv.phase === 'land') {
      // The escort follows the colonists and garrisons the new town.
      const town = host.cities.find((c) => cheb(game.map, c.x, c.y, sx, sy) <= 1);
      if (!escort || game.turn - cv.phaseTurn > 8) {
        if (escort) host.reserved.delete(escort.id);
        mem.convoys = mem.convoys.filter((c) => c !== cv);
        continue;
      }
      const goal = town ?? { x: sx, y: sy };
      if ((escort.x !== goal.x || escort.y !== goal.y) && escort.movesLeft > 0) {
        escort.fortified = false;
        hooks.walk(escort, goal.x, goal.y);
      }
      if (alive(game, escort) && escort.x === goal.x && escort.y === goal.y) hooks.fortify(escort);
      if (town && escort.x === town.x && escort.y === town.y) {
        host.reserved.delete(escort.id);
        mem.convoys = mem.convoys.filter((c) => c !== cv);
      }
    }
  }
}

function originOf(host: NavalHost, port: City | undefined, ship: Unit): number {
  const p = port ?? portFor(host, ship);
  return p ? landId(host.game, p.x, p.y) : -1;
}

/** Per-civ colonisation counters (sims / debugging). */
export function colonyStats(game: Game): Record<number, ColonyStats> {
  const out: Record<number, ColonyStats> = {};
  const m = MEM.get(game);
  if (!m) return out;
  for (const [id, mem] of m) if (id !== BARBARIAN_CIV_ID) out[id] = { ...mem.colony };
  return out;
}

/** For batch stats / debugging. */
export function invasionPhase(game: Game, civId: number): string | null {
  return navalMem(game, civId).invasion?.phase ?? null;
}

/** Debug / sim introspection. */
export function navalDebug(game: Game, civId: number): unknown {
  return navalMem(game, civId);
}
