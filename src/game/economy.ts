import type { City, Tile, CivState, WorkedOffset, SpecialistKind, CitySpecialists } from './types';
import type { GameMap } from './map';
import { TERRAIN_YIELD, TERRAIN_NAMES, BUILDINGS, UNIT_TYPES, TERRAFORM, CIVS, activeSpecial, grassShieldAt, GRASS_SHIELD, RIVER_TRADE } from './types';
import { civHasWonder, cityHasActiveWonder, activeWonderCity, continentId, wonderCity } from './wonders';
import { govModifiers, activeGovernment, corruptionRate, wasteRate, maxRate } from './government';
import { tradeRouteBonus, routeTradeValue } from './trade';
import { techMineBonus, techTempleRelief } from './techBonuses';
import { tileAt, wrapX } from './geo';
import { aOrAn, plural } from './plural';

export interface CityYield {
  food: number;
  shields: number;
  trade: number;
  gold: number;
  science: number;
  /** Trade diverted to luxuries this turn (before building multipliers). */
  luxuries: number;
  corruption: number;
  /** Shields paid this turn to support units homed here (already subtracted from `shields`). */
  upkeepShields?: number;
  /** Food eaten by Settlers homed here (already subtracted from `food`). */
  upkeepFood?: number;
  /** Gold from Creed tithes (included in `gold`). */
  tithes?: number;
  /** Shields lost to waste (Civ II; already subtracted from `shields`). */
  waste?: number;
  /** Trade from trade routes (included in `trade`). */
  routeTrade?: number;
}

/**
 * Inputs to the Civ II happiness pipeline that depend on the whole game
 * (units, empire size, difficulty). Supplied by the Game via registerCityRules.
 */
export interface HappinessContext {
  /** Content citizens before empire-size penalty (difficulty; Civ II = 4). */
  contentBase: number;
  /** Content slots lost to empire size. */
  empirePenalty: number;
  /** Unhappy citizens calmed by martial law. */
  martialLaw: number;
  /** Unhappy citizens caused by aggressive units abroad (after police). */
  militaryUnhappy: number;
  /** Creed: no citizen is ever unhappy. */
  noUnhappy: boolean;
  /** Wonder: counts as a Cathedral here (Choir of Vaults). */
  virtualCathedral?: boolean;
  /** Wonder: counts as a Police Station here (Suffrage Monument). */
  virtualPolice?: boolean;
  /** Extra unhappy→content from wonders (Sky Gardens). */
  wonderCalm?: number;
  /** Extra content→happy from wonders (Panacea Institute). */
  wonderCheer?: number;
  /** No unhappy citizens in this city (Grand Playhouse). */
  allContent?: boolean;
  /** Unhappy citizens a Temple calms (Civ II: 1, 2 with Mysticism). */
  templeCalm?: number;
  /** The Oracle doubles Temples. */
  oracle?: boolean;
  /** Unhappy citizens a Colosseum calms (3, 4 with Electronics). */
  colosseumCalm?: number;
  /** Unhappy citizens a Cathedral calms (3, +1 Theology, −1 Communism). */
  cathedralCalm?: number;
  /** Content citizens a Courthouse makes happy (1 under Commonwealth). */
  courthouseHappy?: number;
  /** Named wonder effects, in order (the Happy panel shows one row each). */
  wonderSteps?: { name: string; calm?: number; cheer?: number }[];
  /** Anarchy: no celebrations. */
  anarchy?: boolean;
}

/** Civ II building calm values for a civ's advances and government. */
export function buildingCalm(techs: string[], govId?: string): Pick<HappinessContext, 'templeCalm' | 'colosseumCalm' | 'cathedralCalm' | 'courthouseHappy'> {
  const t = Array.isArray(techs) ? techs : [];
  return {
    templeCalm: techTempleRelief({ techs: t } as CivState),
    colosseumCalm: t.includes('electronics') ? 4 : 3,
    cathedralCalm: Math.max(0, 3 + (t.includes('theology') ? 1 : 0) - (t.includes('communism') ? 1 : 0)),
    courthouseHappy: govId === 'commonwealth' ? 1 : 0,
  };
}

/** One row of the happiness breakdown (mood after the step). */
export interface HappinessStep {
  id: 'base' | 'empire' | 'war' | 'lux' | 'buildings' | 'wonders' | 'martial' | 'military' | 'creed' | 'courthouse';
  label: string;
  happy: number;
  content: number;
  unhappy: number;
  angry?: number;
}

/** Tiles a city may not work (Civ II tile contention). Keys are "x,y". */
export interface BlockedTiles {
  /** Tile → lowest id of another city working it (or -1 for another city's centre). */
  others: Map<string, number>;
  /** Tiles with a foreign, non-allied unit on them. */
  units: Set<string>;
  /**
   * AUTOASSIGN-FOREIGN-TILE: radius tiles inside another civ's land (Game.tileOwner: the
   * nearest city whose radius covers the tile), tile → that civ. Optional for bare test maps.
   */
  foreign?: Map<string, number>;
}

/**
 * AUTOASSIGN-FOREIGN-TILE: why a city may not work a radius tile — the one rule the engine
 * (Auto-assign, growth, evictions, AI cities) and the city grid both read, so they agree.
 *   'unit'    a foreign, non-allied unit stands there;
 *   'city'    another city works it (`cityId`), or another city stands there (`cityId` −1);
 *   'foreign' it lies inside another civ's land (`civId`).
 */
export type TileWorkBlock = { kind: 'unit' } | { kind: 'city'; cityId: number } | { kind: 'foreign'; civId: number };

/** Per-game rules hooks the pure yield/happiness helpers need (keyed by map object). */
export interface CityRulesProvider {
  support(city: City): { shields: number; food: number };
  mood(city: City): HappinessContext;
  /** Tiles this city cannot work (other cities' tiles, enemy units). */
  blocked?(city: City): BlockedTiles;
  /** Owner lookup (trade-route partners). */
  civOf?(civId: number): CivState | undefined;
  /** A city's name by id (CONTESTED-TILE-NAME: "Athens works that tile."). */
  cityName?(cityId: number): string | undefined;
  /**
   * The mood and net food a city would have with this arrangement (AUTOASSIGN-CAUSES-DISORDER):
   * the engine's own calcCityYield + updateHappiness (content limit, empire size, martial law,
   * buildings, wonders, luxuries) on a scratch copy — `city` is never mutated.
   */
  moodOf?(city: City): ArrangementMood;
}

/** What arrangeCity needs to know about one candidate arrangement. */
export interface ArrangementMood {
  happy: number;
  content: number;
  unhappy: number;
  angry: number;
  /** Net food per turn (after citizens and Settlers eat). */
  food: number;
  /** Net shields per turn after unit upkeep (TURN-REARRANGE-STARVES-CITY; optional for old hooks). */
  shields?: number;
  /** Trade per turn after corruption (the governor's tie-break). */
  trade?: number;
}

const rulesByMap = new WeakMap<object, CityRulesProvider>();
const moodCache = new WeakMap<object, HappinessContext>();

/** Game registers its unit-support and mood rules so UI calls of calcCityYield/updateHappiness agree with the engine. */
export function registerCityRules(map: GameMap, provider: CityRulesProvider): void {
  rulesByMap.set(map, provider);
}

export function defaultHappinessContext(govId?: string, techs: string[] = []): HappinessContext {
  return {
    contentBase: 4,
    empirePenalty: 0,
    martialLaw: 0,
    militaryUnhappy: 0,
    noUnhappy: govId === 'creed',
    anarchy: govId === 'anarchy',
    ...buildingCalm(techs, govId),
  };
}

/** Rules provider registered for this map (Game.installRules), if any. */
export function cityRulesFor(map: GameMap): CityRulesProvider | undefined {
  return rulesByMap.get(map);
}

/** Structured tile-toggle outcome — branch on this, not message copy. */
export type ToggleWorkKind = 'work' | 'unwork' | 'swap' | 'none';

export interface ToggleWorkResult {
  ok: boolean;
  message: string;
  kind: ToggleWorkKind;
}

export function emptySpecialists(): CitySpecialists {
  return { entertainer: 0, taxman: 0, scientist: 0 };
}

export function specialistCount(city: City): number {
  const s = city.specialists ?? emptySpecialists();
  return Math.max(0, (s.entertainer | 0) + (s.taxman | 0) + (s.scientist | 0));
}

export function ensureSpecialistsShape(city: City): void {
  if (!city.specialists) city.specialists = emptySpecialists();
  city.specialists.entertainer = Math.max(0, Math.floor(city.specialists.entertainer || 0));
  city.specialists.taxman = Math.max(0, Math.floor(city.specialists.taxman || 0));
  city.specialists.scientist = Math.max(0, Math.floor(city.specialists.scientist || 0));
}

/**
 * NEXTIDLE play44g: local array only — never `.length` on a raw game/city field.
 * Prefer NO THROW: callers must use the return value for `.length` / for-of.
 */
export function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

/**
 * Coerce `obj[key]` to a real writable array WITHOUT invoking a custom getter
 * that might throw (descriptor-first). Assignment / defineProperty failures
 * never escape — callers always get a usable local `T[]`.
 */
export function coerceArrayProp<T>(obj: object, key: string): T[] {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    desc = undefined;
  }
  // Accessor: do NOT call get() — replace with a real array so later reads are safe.
  if (desc && typeof desc.get === 'function') {
    const empty: T[] = [];
    try {
      Object.defineProperty(obj, key, {
        value: empty,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    } catch {
      /* keep empty local */
    }
    try {
      const d2 = Object.getOwnPropertyDescriptor(obj, key);
      if (d2 && 'value' in d2 && Array.isArray(d2.value)) return d2.value as T[];
    } catch {
      /* ignore */
    }
    return empty;
  }
  let cur: unknown;
  if (desc && 'value' in desc) {
    cur = desc.value;
  } else {
    try {
      cur = (obj as Record<string, unknown>)[key];
    } catch {
      cur = undefined;
    }
  }
  if (Array.isArray(cur)) return cur as T[];
  const empty: T[] = [];
  try {
    (obj as Record<string, unknown>)[key] = empty;
  } catch {
    /* non-writable / poison setter */
  }
  try {
    const after = (obj as Record<string, unknown>)[key];
    if (Array.isArray(after)) return after as T[];
  } catch {
    /* getter throw after failed assign */
  }
  try {
    Object.defineProperty(obj, key, {
      value: empty,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  } catch {
    /* ignore — caller still has empty */
  }
  try {
    const d3 = Object.getOwnPropertyDescriptor(obj, key);
    if (d3 && 'value' in d3 && Array.isArray(d3.value)) return d3.value as T[];
  } catch {
    /* ignore */
  }
  return empty;
}

/**
 * NEXTIDLE follow-up5/play44g: return a real array even when assignment is a no-op
 * (non-writable field or poison setter/getter). Callers must use the return value
 * for `.length` / for-of — never assume `city[key]` mutated successfully.
 * Exact length crash field: `worked` (idleCitizens / ensureWorkedTiles).
 */
export function coerceCityArray<K extends 'buildings' | 'worked' | 'tradeRoutes'>(
  city: City,
  key: K
): NonNullable<City[K]> {
  return coerceArrayProp<NonNullable<City[K]>[number]>(
    city,
    key
  ) as NonNullable<City[K]>;
}

/**
 * NEXTIDLE follow-up2/5: coerce city array fields so picker/yield/HUD never
 * hit `.length` / for-of on undefined (tradeRoutes/worked/buildings).
 */
export function hydrateCity(city: City): City {
  coerceCityArray(city, 'buildings');
  coerceCityArray(city, 'worked');
  coerceCityArray(city, 'tradeRoutes');
  try {
    ensureSpecialistsShape(city);
  } catch {
    /* ignore */
  }
  return city;
}

/** Citizens neither working a radius tile nor assigned as specialists. */
export function idleCitizens(city: City): number {
  ensureSpecialistsShape(city);
  // NEXTIDLE: exact "reading 'length'" was city.worked — always use local coerce
  const worked = coerceCityArray(city, 'worked');
  return Math.max(0, city.size - worked.length - specialistCount(city));
}

/** Civ II: taxmen and scientists only in cities of size 5 or more. */
export const MIN_SPECIALIST_SIZE = 5;

/** Clamp specialists so worked + specialists ≤ size (small cities keep only entertainers). */
export function clampSpecialists(city: City): void {
  ensureSpecialistsShape(city);
  if (city.size < MIN_SPECIALIST_SIZE && (city.specialists.taxman > 0 || city.specialists.scientist > 0)) {
    city.specialists.entertainer += city.specialists.taxman + city.specialists.scientist;
    city.specialists.taxman = 0;
    city.specialists.scientist = 0;
  }
  const worked = coerceCityArray(city, 'worked');
  let overflow = specialistCount(city) + worked.length - city.size;
  if (overflow <= 0) return;
  for (const kind of ['scientist', 'taxman', 'entertainer'] as SpecialistKind[]) {
    while (overflow > 0 && city.specialists[kind] > 0) {
      city.specialists[kind] -= 1;
      overflow -= 1;
    }
  }
}

export function dropOneSpecialist(city: City): boolean {
  ensureSpecialistsShape(city);
  for (const kind of ['scientist', 'taxman', 'entertainer'] as SpecialistKind[]) {
    if (city.specialists[kind] > 0) {
      city.specialists[kind] -= 1;
      return true;
    }
  }
  return false;
}

export function addSpecialist(city: City, kind: SpecialistKind): ToggleWorkResult {
  ensureSpecialistsShape(city);
  if (kind !== 'entertainer' && city.size < MIN_SPECIALIST_SIZE) {
    return { ok: false, message: `Taxmen and scientists need a city of size ${MIN_SPECIALIST_SIZE} or more.`, kind: 'none' };
  }
  if (idleCitizens(city) <= 0) {
    return { ok: false, message: 'No idle citizens — unwork a tile first.', kind: 'none' };
  }
  city.specialists[kind] += 1;
  return { ok: true, message: `Assigned ${kind}.`, kind: 'none' };
}

export function removeSpecialist(city: City, kind: SpecialistKind): ToggleWorkResult {
  ensureSpecialistsShape(city);
  if (city.specialists[kind] <= 0) {
    return { ok: false, message: `No ${kind} to remove.`, kind: 'none' };
  }
  city.specialists[kind] -= 1;
  return { ok: true, message: `Removed ${kind}.`, kind: 'none' };
}

/** Cycle one specialist face: entertainer → taxman → scientist → entertainer (Civ II; size 5+). */
export function cycleSpecialist(city: City, kind: SpecialistKind): ToggleWorkResult {
  ensureSpecialistsShape(city);
  if (city.specialists[kind] <= 0) {
    return { ok: false, message: 'No specialist there.', kind: 'none' };
  }
  if (city.size < MIN_SPECIALIST_SIZE) {
    return { ok: false, message: `Only entertainers below size ${MIN_SPECIALIST_SIZE}; taxmen and scientists need a bigger city.`, kind: 'none' };
  }
  city.specialists[kind] -= 1;
  const next: SpecialistKind = kind === 'entertainer' ? 'taxman' : kind === 'taxman' ? 'scientist' : 'entertainer';
  city.specialists[next] += 1;
  return { ok: true, message: `Now ${aOrAn(next)}.`, kind: 'none' };
}


/** Civ II–style city radius: 5×5 square minus the four corner tiles. */
export function isWorkableOffset(dx: number, dy: number): boolean {
  if (dx === 0 && dy === 0) return false; // center handled separately
  if (Math.abs(dx) > 2 || Math.abs(dy) > 2) return false;
  if (Math.abs(dx) === 2 && Math.abs(dy) === 2) return false;
  return true;
}

export function tileWorkScore(t: Tile): number {
  const yld = TERRAIN_YIELD[t.terrain];
  let score = yld.food * 3 + yld.shields * 2 + yld.trade;
  const sp = activeSpecial(t);
  if (sp) score += sp.food * 3 + sp.shields * 2 + sp.trade;
  else if (grassShieldAt(t)) score += 2;
  if (t.river) score += 2;
  if (t.improvement === 'irrigation') score += 2;
  if (t.improvement === 'farmland') score += 4;
  if (t.improvement === 'mine') score += 2;
  if (t.road) score += 1;
  if (t.rail) score += 1;
  if (t.pollution) score -= 3;
  return score;
}

function offsetKey(o: WorkedOffset): string {
  return `${o.dx},${o.dy}`;
}

function tileAtOffset(city: City, map: GameMap, dx: number, dy: number): Tile | null {
  const x = wrapX(map, city.x + dx);
  const y = city.y + dy;
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  return tileAt(map, x, y)!;
}

/**
 * While arrangeCity weighs layouts of one city, the tiles it may not work cannot change
 * (no unit moves, no other city re-plans), so every scratch evaluation reuses one answer
 * instead of rebuilding Game.blockedTiles (all cities and units) per evaluation.
 */
let blockedMemo: { map: GameMap; cityId: number; b: BlockedTiles | null } | null = null;

function blockedFor(city: City, map: GameMap): BlockedTiles | null {
  if (blockedMemo && blockedMemo.map === map && blockedMemo.cityId === city.id) return blockedMemo.b;
  const rules = rulesByMap.get(map);
  if (!rules?.blocked) return null;
  try {
    return rules.blocked(city);
  } catch {
    return null;
  }
}

/**
 * What stops this city working the tile at (dx,dy) now, or null (Civ II: one city per tile,
 * no tile under a foreign unit; AUTOASSIGN-FOREIGN-TILE: none inside another civ's land).
 * `keeping` = the city already works it: a tie with another city working the same tile goes
 * to the lower city id.
 */
export function tileWorkBlock(city: City, map: GameMap, dx: number, dy: number, keeping = false, b?: BlockedTiles | null): TileWorkBlock | null {
  const blocked = b === undefined ? blockedFor(city, map) : b;
  if (!blocked) return null;
  const k = `${wrapX(map, city.x + dx)},${city.y + dy}`;
  if (blocked.units.has(k)) return { kind: 'unit' };
  const other = blocked.others.get(k);
  if (other !== undefined && (!keeping || other < city.id)) return { kind: 'city', cityId: other };
  const owner = blocked.foreign?.get(k);
  if (owner !== undefined) return { kind: 'foreign', civId: owner };
  return null;
}

/**
 * ATHENS-ENTERTAINERS-HINT (b213 #10): the radius tiles the city cannot work now, in words
 * (" Blocked: 1 tile under a foreign unit, 2 worked by Corinth."), or ''.
 */
export function blockedNote(city: City, map: GameMap): string {
  const b = blockedFor(city, map);
  if (!b) return '';
  let units = 0;
  let foreign = 0;
  const byCity = new Map<number, number>();
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if ((dx === 0 && dy === 0) || !isWorkableOffset(dx, dy) || !tileAtOffset(city, map, dx, dy)) continue;
      const why = tileWorkBlock(city, map, dx, dy, (city.worked ?? []).some((t) => t.dx === dx && t.dy === dy), b);
      if (!why) continue;
      if (why.kind === 'unit') units++;
      else if (why.kind === 'foreign') foreign++;
      else if (why.cityId >= 0) byCity.set(why.cityId, (byCity.get(why.cityId) ?? 0) + 1);
    }
  }
  const n = (k: number) => `${k} tile${k === 1 ? '' : 's'}`;
  const parts: string[] = [];
  if (units) parts.push(`${n(units)} under a foreign unit`);
  if (foreign) parts.push(`${n(foreign)} inside foreign land`);
  for (const [id, k] of byCity) parts.push(`${n(k)} worked by ${rulesByMap.get(map)?.cityName?.(id) ?? 'another city'}`);
  return parts.length ? ` Blocked: ${parts.join(', ')}.` : '';
}

/** AUTOASSIGN-FOREIGN-TILE: the shared yes/no form of {@link tileWorkBlock}. */
export function canWorkTile(city: City, map: GameMap, dx: number, dy: number, keeping = false, b?: BlockedTiles | null): boolean {
  return !tileWorkBlock(city, map, dx, dy, keeping, b);
}

/**
 * Why this city cannot work the tile at (dx,dy) now, or null — {@link tileWorkBlock} in
 * words (the city-screen click and toggle messages).
 */
export function tileBlockReason(city: City, map: GameMap, dx: number, dy: number, keeping = false, b?: BlockedTiles | null): string | null {
  const why = tileWorkBlock(city, map, dx, dy, keeping, b);
  if (!why) return null;
  if (why.kind === 'unit') return 'A foreign unit stands on that tile.';
  if (why.kind === 'city') {
    if (why.cityId < 0) return 'Another city stands on that tile.';
    const nm = rulesByMap.get(map)?.cityName?.(why.cityId);
    return nm ? `${nm} works that tile.` : 'Another city works that tile.';
  }
  const adj = CIVS[why.civId]?.adjective;
  return adj ? `That tile is inside ${adj} land.` : 'That tile is inside foreign land.';
}

/** All valid radius candidates (excluding city center and tiles other cities / foreign units hold), with scores. */
export function listWorkCandidates(
  city: City,
  map: GameMap
): { dx: number; dy: number; tile: Tile; score: number }[] {
  const out: { dx: number; dy: number; tile: Tile; score: number }[] = [];
  const blocked = blockedFor(city, map);
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!isWorkableOffset(dx, dy)) continue;
      const tile = tileAtOffset(city, map, dx, dy);
      if (!tile) continue;
      if (blocked && !canWorkTile(city, map, dx, dy, false, blocked)) continue;
      out.push({ dx, dy, tile, score: tileWorkScore(tile) });
    }
  }
  return out;
}

/**
 * Auto-pick best tiles for the city's free labor (`size` minus specialists).
 * Center is never stored. Specialists are citizens too: a size-1 city whose
 * only citizen is an entertainer works no radius tile.
 */
export function autoAssignWorkedTiles(city: City, map: GameMap): void {
  ensureSpecialistsShape(city);
  const labor = Math.max(0, city.size - specialistCount(city));
  city.worked = planWorkedTiles(city, map, labor);
}

/** Options for {@link planWorkedTiles}. */
export interface WorkPlanOptions {
  /** Owner (defaults to the registered game's owner of the city). */
  civ?: CivState;
  /** Tiles already worked that stay worked; the plan adds `workers` more around them. */
  fixed?: WorkedOffset[];
  /** Choose only among these offsets (trimming: which of the worked tiles to keep). */
  only?: WorkedOffset[];
  /** Weight of a point of trade (default 1.6); arrangeCity raises it to try luxuries before entertainers. */
  tradeWeight?: number;
}

/** Neutral owner for yield estimates when no game is registered (bare maps in tools/tests). */
const PLAN_FALLBACK_CIV = { government: 'despotism', anarchyTurns: 0, techs: [] as string[], wonders: [] as string[] } as unknown as CivState;

/**
 * CITY-AUTOASSIGN-ZERO-FOOD — the one default citizen placement (Civ II CITY-04: "the city
 * governor auto-places new citizens"), shared by founding, growth, Auto-assign, contested-tile
 * evictions, shrink/trim and the AI, so player and AI cities are placed alike.
 *
 * Food first: each citizen takes the tile with the best weighted real yield (tileBaseYield
 * with the city's flags; food weighs most while the city is not growing, shields while it
 * cannot cover unit support), but never a tile that would leave the city at zero or negative
 * food surplus when some choice for the remaining citizens still gives a positive one. With
 * no such choice the city is starving or standing still, and the plan is food-max
 * (AUTOASSIGN-STARVE-WORSE): each citizen takes a tile that keeps the best reachable food,
 * the weighted score only breaking ties (every free tile 0 food: still the best tile).
 * Returns the chosen offsets (not including `fixed`), best first.
 */
export function planWorkedTiles(city: City, map: GameMap, workers: number, opts: WorkPlanOptions = {}): WorkedOffset[] {
  if (!(workers > 0)) return [];
  const rules = rulesByMap.get(map);
  let civ = opts.civ;
  if (!civ) {
    try {
      civ = rules?.civOf?.(city.civId);
    } catch {
      civ = undefined;
    }
  }
  const owner = civ ?? PLAN_FALLBACK_CIV;
  const flags = cityTileFlags(city, owner);
  const centre = tileAt(map, city.x, city.y);
  const cy = centre ? tileBaseYield(centre, owner, { ...flags, cityCenter: true }) : { food: 0, shields: 0, trade: 0 };
  let support = { shields: 0, food: 0 };
  try {
    support = rules?.support(city) ?? support;
  } catch {
    /* keep zero support */
  }
  const yieldAt = (dx: number, dy: number) => {
    const t = tileAtOffset(city, map, dx, dy);
    return t ? tileBaseYield(t, owner, flags) : null;
  };
  const fixed = Array.isArray(opts.fixed) ? opts.fixed : [];
  const fixedKeys = new Set(fixed.map(offsetKey));
  let food = cy.food - city.size * 2 - (support.food || 0);
  let shields = cy.shields;
  for (const o of fixed) {
    const y = yieldAt(o.dx, o.dy);
    if (!y) continue;
    food += y.food;
    shields += y.shields;
  }
  type Cand = { dx: number; dy: number; f: number; s: number; t: number };
  const pool: Cand[] = [];
  if (Array.isArray(opts.only)) {
    const seen = new Set<string>();
    for (const o of opts.only) {
      const k = offsetKey(o);
      if (seen.has(k) || fixedKeys.has(k)) continue;
      seen.add(k);
      const y = yieldAt(o.dx, o.dy);
      if (y) pool.push({ dx: o.dx, dy: o.dy, f: y.food, s: y.shields, t: y.trade });
    }
  } else {
    for (const c of listWorkCandidates(city, map)) {
      if (fixedKeys.has(`${c.dx},${c.dy}`)) continue;
      const y = tileBaseYield(c.tile, owner, flags);
      pool.push({ dx: c.dx, dy: c.dy, f: y.food, s: y.shields, t: y.trade });
    }
  }
  // tune: shields matter more until the city covers its unit support and still builds
  // something (Republic/Democracy cities working only ocean made 0 net shields).
  const shieldNeed = (support.shields || 0) + 2 + Math.floor(city.size / 3);
  // Best food `n` tiles of `list` can add (skipping index `skip`).
  const topFood = (list: Cand[], n: number, skip: number): number => {
    if (n <= 0) return 0;
    const fs = list.filter((_, j) => j !== skip).map((c) => c.f).sort((a, b) => b - a);
    let sum = 0;
    for (let i = 0; i < n && i < fs.length; i++) sum += fs[i]!;
    return sum;
  };
  const tw = typeof opts.tradeWeight === 'number' ? opts.tradeWeight : 1.6;
  const pick: Cand[] = [];
  const total = Math.min(workers, pool.length);
  for (let i = 0; i < total; i++) {
    const left = total - i - 1;
    // The most food this citizen and the rest can still bring the city to.
    const reach = food + topFood(pool, left + 1, -1);
    // Can this citizen and the rest still put the city in surplus?
    const canGrow = reach > 0;
    // Food is worth more while the city is not growing.
    const fw = food <= 0 ? 4.5 : food <= 2 ? 3.2 : 2.2;
    const sw = shields < shieldNeed ? 3.2 : 2;
    let bi = -1;
    let bs = -Infinity;
    pool.forEach((c, j) => {
      // AUTOASSIGN-STARVE-WORSE: with no surplus in reach the city is starving (or at best
      // standing still): food first, outright — never a tile that leaves less food than the
      // best reachable (Thebes: Desert 0/1/3 used to beat Swamp 1/0/0 on shields and trade
      // and turn 0/turn into −1). Ties among the food-max choices still go by the score.
      if (canGrow ? food + c.f + topFood(pool, left, j) <= 0 : food + c.f + topFood(pool, left, j) < reach) return;
      const v = c.f * fw + c.s * sw + c.t * tw;
      const b = bi >= 0 ? pool[bi]! : null;
      if (v > bs || (v === bs && b && (c.dx < b.dx || (c.dx === b.dx && c.dy < b.dy)))) {
        bs = v;
        bi = j;
      }
    });
    if (bi < 0) break;
    const c = pool.splice(bi, 1)[0]!;
    pick.push(c);
    food += c.f;
    shields += c.s;
  }
  return pick.map((c) => ({ dx: c.dx, dy: c.dy }));
}

/** Outcome of {@link arrangeCity} / {@link arrangeOnGrowth}. */
export interface ArrangeResult {
  /** Entertainers the arrangement uses. */
  entertainers: number;
  /** The city is in order with this arrangement (true when no mood hook is registered). */
  order: boolean;
  /** Net food per turn with this arrangement (NaN when no mood hook is registered). */
  food: number;
  /** Player-facing warning, or null. */
  warning: string | null;
}

function scratchCity(city: City, worked: WorkedOffset[], specialists: CitySpecialists): City {
  return { ...city, worked: worked.map((o) => ({ dx: o.dx, dy: o.dy })), specialists: { ...specialists } };
}

function moodHook(map: GameMap): ((c: City) => ArrangementMood) | null {
  const f = rulesByMap.get(map)?.moodOf;
  return typeof f === 'function' ? f : null;
}

const moodInOrder = (m: ArrangementMood) => m.unhappy + 2 * m.angry <= m.happy;

/**
 * AUTOASSIGN-CAUSES-DISORDER — Civ II auto-arrange: every citizen of the city (specialists
 * reset) is placed so the city is in order with the fewest entertainers, then the rest
 * work tiles by the food-first default placement (planWorkedTiles, #70).
 *
 * Search: k = 0..size entertainers; for each k the food-first plan, then (when the luxury
 * rate is above 0) a trade-heavy plan whose extra luxuries might keep order without the
 * entertainer; the first arrangement in order wins. Mood and food come from the engine
 * (rules.moodOf: the same calcCityYield + updateHappiness the city screen shows).
 *
 * Food vs order: order first, also when it costs food (a warning gives the shortfall and
 * how long the food box lasts). One exception: when the order arrangement would shrink the
 * city at the next turn (box + net food < 0) while the food-first placement (k = 0) keeps
 * it fed, the city is placed for survival and warned (disorder freezes production, not
 * food, so a fed city in disorder keeps its size). If both starve, order wins. When no
 * arrangement gives order, the city is placed for food and survival (k = 0) and warned
 * (unless its own current layout is in order: then that is kept).
 *
 * AUTOASSIGN-STARVE-WORSE: when the order arrangement starves (net food < 0), the city is
 * placed for the most food that still keeps order (feedInOrder), the score only breaking
 * ties, and never for less food than its current layout while that is in order.
 *
 * Mutates `city.worked` and `city.specialists`; callers refresh the city's mood.
 */
export function arrangeCity(city: City, map: GameMap, opts: { civ?: CivState } = {}): ArrangeResult {
  if (blockedMemo) return arrangeCityNow(city, map, opts);
  // Settle the city's own tiles first (evictions are recorded), then memoise what blocks it.
  ensureWorkedTiles(city, map);
  blockedMemo = { map, cityId: city.id, b: blockedFor(city, map) };
  try {
    return arrangeCityNow(city, map, opts);
  } finally {
    blockedMemo = null;
  }
}

function arrangeCityNow(city: City, map: GameMap, opts: { civ?: CivState }): ArrangeResult {
  hydrateCity(city);
  const size = Math.max(0, city.size | 0);
  const apply = (worked: WorkedOffset[], spec: CitySpecialists | number) => {
    city.worked = worked;
    city.specialists = typeof spec === 'number' ? { entertainer: spec, taxman: 0, scientist: 0 } : { ...spec };
  };
  const mood = moodHook(map);
  const plan = (workers: number, tradeWeight?: number) => planWorkedTiles(city, map, workers, { civ: opts.civ, tradeWeight });
  const survival = plan(size);
  if (!mood || size === 0) {
    apply(survival, Math.max(0, size - survival.length));
    return { entertainers: Math.max(0, size - survival.length), order: true, food: NaN, warning: null };
  }
  let owner: CivState | undefined = opts.civ;
  try {
    owner ??= rulesByMap.get(map)?.civOf?.(city.civId);
  } catch {
    owner = undefined;
  }
  const lux = owner?.luxRate ?? 0;
  const ents0 = (n: number): CitySpecialists => ({ entertainer: n, taxman: 0, scientist: 0 });
  const evalSpec = (worked: WorkedOffset[], spec: CitySpecialists) => mood(scratchCity(city, worked, spec));
  const evalAt = (worked: WorkedOffset[], ents: number) => evalSpec(worked, ents0(ents));
  type Layout = { worked: WorkedOffset[]; spec: CitySpecialists; m: ArrangementMood };
  const box = Math.max(0, city.food ?? 0);

  // AUTOASSIGN-STARVE-WORSE: the city as it is now (citizens on legal tiles), the floor a
  // starving city's Auto-assign must not fall below while it is in order.
  ensureWorkedTiles(city, map);
  const nowWorked = coerceCityArray(city, 'worked').map((o) => ({ dx: o.dx, dy: o.dy }));
  ensureSpecialistsShape(city);
  const nowSpec: CitySpecialists = { ...city.specialists };
  const nowMood = evalSpec(nowWorked, nowSpec);
  const current: Layout | null = moodInOrder(nowMood) ? { worked: nowWorked, spec: nowSpec, m: nowMood } : null;

  // Tile yields (as the planner sees them) for tie-breaks and the hill-climb.
  const flags = cityTileFlags(city, owner ?? PLAN_FALLBACK_CIV);
  const yieldOf = (o: WorkedOffset) => {
    const t = tileAtOffset(city, map, o.dx, o.dy);
    return t ? tileBaseYield(t, owner ?? PLAN_FALLBACK_CIV, flags) : { food: 0, shields: 0, trade: 0 };
  };
  const tieScore = (l: Layout) => l.worked.reduce((a, o) => {
    const y = yieldOf(o);
    return a + y.shields * 2 + y.trade * 1.6;
  }, 0);
  const better = (a: Layout, b: Layout) => a.m.food > b.m.food || (a.m.food === b.m.food && tieScore(a) > tieScore(b));

  /**
   * AUTOASSIGN-STARVE-WORSE: a starving city (net food < 0 on the order arrangement) is
   * placed for the most food that keeps order — the existing happiness test, no disorder —
   * the score only breaking ties: the food-max plans for every entertainer count, the
   * current layout (never return less food than it while it is in order), then swaps that
   * add food (a tile for a poorer one, or a specialist back onto a tile) while order holds.
   */
  const feedInOrder = (start: Layout, fromK: number): Layout => {
    let best = start;
    const consider = (l: Layout | null) => {
      if (l && moodInOrder(l.m) && better(l, best)) best = l;
    };
    consider(current);
    for (let k = fromK; k <= size; k++) {
      for (const tw of lux > 0 && k < size ? [undefined, 4.5] : [undefined]) {
        const worked = plan(size - k, tw);
        const spec = ents0(size - worked.length);
        consider({ worked, spec, m: evalSpec(worked, spec) });
      }
    }
    const legal = listWorkCandidates(city, map).map((c) => ({ dx: c.dx, dy: c.dy, y: yieldOf(c) }));
    for (let step = 0; step < size * 2; step++) {
      const on = new Set(best.worked.map(offsetKey));
      const spare = best.spec.taxman + best.spec.scientist + best.spec.entertainer;
      type Move = { add: WorkedOffset; drop: WorkedOffset | null; gain: number; tie: number };
      const moves: Move[] = [];
      for (const f of legal) {
        if (on.has(offsetKey(f))) continue;
        if (spare > 0 && f.y.food > 0) moves.push({ add: f, drop: null, gain: f.y.food, tie: f.y.shields * 2 + f.y.trade * 1.6 });
        for (const w of best.worked) {
          const wy = yieldOf(w);
          if (f.y.food > wy.food) moves.push({ add: f, drop: w, gain: f.y.food - wy.food, tie: (f.y.shields - wy.shields) * 2 + (f.y.trade - wy.trade) * 1.6 });
        }
      }
      moves.sort((a, b) => b.gain - a.gain || b.tie - a.tie);
      let moved = false;
      for (const mv of moves) {
        const worked = (mv.drop ? best.worked.filter((o) => o !== mv.drop) : best.worked).concat({ dx: mv.add.dx, dy: mv.add.dy });
        const spec = { ...best.spec };
        if (!mv.drop) {
          // A specialist goes back to the land: taxmen and scientists before entertainers.
          if (spec.taxman > 0) spec.taxman--;
          else if (spec.scientist > 0) spec.scientist--;
          else spec.entertainer--;
        }
        const l: Layout = { worked, spec, m: evalSpec(worked, spec) };
        if (moodInOrder(l.m) && l.m.food > best.m.food) {
          best = l;
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }
    return best;
  };

  /**
   * TURN-REARRANGE-STARVES-CITY — the governor's last pass (Civ II city governor): local
   * search from `start` (tile ↔ free tile, tile ↔ specialist) under hard constraints, in this
   * order: (1) the city does not shrink at the next turn, (2) no civil disorder, (3) food
   * surplus ≥ 0 (Settler food upkeep included), (4) shield surplus ≥ unit shield upkeep;
   * then the best weighted yield: food while the city can grow (and, celebrating under a
   * rapture government, the +1 food rapture growth needs), shields, trade. A move is taken
   * only when the real engine numbers (rules.moodOf) say it is better, so the result is never
   * worse than `start` on any constraint. Candidate moves are ranked by their exact food and
   * estimated shields / trade, and only the best few are evaluated, so the AI's per-turn
   * arrangement stays cheap.
   */
  const grows = canGrow(city);
  const gov = owner ? activeGovernment(owner) : null;
  const raptureGov = !!gov?.raptureGrow && (owner?.anarchyTurns ?? 0) <= 0 && size >= 3 && grows;
  const foodValue = (f: number) => (f <= 0 ? 0 : grows ? Math.min(f, 4) * 3 + Math.max(0, f - 4) * 1.5 : f * 0.5);
  const scoreOf = (food: number, shields: number, trade: number, celebrates: boolean) =>
    foodValue(food) + shields * 2 + trade * 1.6 + (raptureGov && celebrates && food >= 1 ? 12 : 0);
  type Key = [number, number, number, number, number, number];
  const keyFrom = (food: number, shields: number, trade: number, order: boolean, celebrates: boolean): Key => [
    size > 1 && food < 0 && box + food < 0 ? 1 : 0,
    order ? 0 : 1,
    Math.max(0, -food),
    Math.max(0, -shields),
    // CITY-AUTOASSIGN-ZERO-FOOD: a city that can grow is not left at a standstill (0 food)
    // when a layout gives it a surplus (rapture growth needs +1 too).
    grows && food <= 0 ? 1 : 0,
    -scoreOf(food, shields, trade, celebrates),
  ];
  const celebratesM = (m: ArrangementMood) => isCelebrationMood(size, m.happy, m.unhappy + m.angry);
  const keyOf = (l: Layout): Key => keyFrom(l.m.food, l.m.shields ?? 0, l.m.trade ?? 0, moodInOrder(l.m), celebratesM(l.m));
  const less = (a: Key, b: Key) => {
    for (let i = 0; i < 5; i++) if (a[i] !== b[i]) return a[i]! < b[i]!;
    return a[5] < b[5] - 1e-6;
  };
  const polish = (start: Layout): Layout => {
    let best = start;
    let bestKey = keyOf(best);
    // Order versus food is decided by the caller (finish: the survival exception); a layout
    // in order is only ever improved into another one in order.
    const keepOrder = moodInOrder(start.m);
    const legal = listWorkCandidates(city, map).map((c) => ({ dx: c.dx, dy: c.dy, y: yieldOf(c) }));
    const specCount = (sp: CitySpecialists) => sp.entertainer + sp.taxman + sp.scientist;
    for (let step = 0; step < size * 2 + 4; step++) {
      const on = new Set(best.worked.map(offsetKey));
      const free = legal.filter((f) => !on.has(offsetKey(f)));
      const m = best.m;
      const order = moodInOrder(m);
      const cel = celebratesM(m);
      type Move = { worked: WorkedOffset[]; spec: CitySpecialists; est: Key };
      const moves: Move[] = [];
      const est = (df: number, ds: number, dt: number) => keyFrom(m.food + df, (m.shields ?? 0) + ds, (m.trade ?? 0) + dt, order, cel);
      const fewer = (sp: CitySpecialists): CitySpecialists => {
        const n = { ...sp };
        if (n.taxman > 0) n.taxman--;
        else if (n.scientist > 0) n.scientist--;
        else n.entertainer--;
        return n;
      };
      for (const w of best.worked) {
        const wy = yieldOf(w);
        const rest = best.worked.filter((o) => o !== w);
        for (const f of free) {
          moves.push({ worked: rest.concat({ dx: f.dx, dy: f.dy }), spec: best.spec, est: est(f.y.food - wy.food, f.y.shields - wy.shields, f.y.trade - wy.trade) });
        }
        moves.push({ worked: rest, spec: { ...best.spec, entertainer: best.spec.entertainer + 1 }, est: est(-wy.food, -wy.shields, -wy.trade) });
      }
      if (specCount(best.spec) > 0) {
        for (const f of free) moves.push({ worked: best.worked.concat({ dx: f.dx, dy: f.dy }), spec: fewer(best.spec), est: est(f.y.food, f.y.shields, f.y.trade) });
      }
      moves.sort((a, b) => (less(a.est, b.est) ? -1 : less(b.est, a.est) ? 1 : 0));
      let moved = false;
      for (const mv of moves.slice(0, 6)) {
        // Ranked by the estimate: once a move is not even estimated better, none below is.
        if (!less(mv.est, bestKey)) break;
        const l: Layout = { worked: mv.worked, spec: mv.spec, m: evalSpec(mv.worked, mv.spec) };
        if (keepOrder && !moodInOrder(l.m)) continue;
        const k = keyOf(l);
        if (less(k, bestKey)) {
          best = l;
          bestKey = k;
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }
    return best;
  };

  /** Place `pick` (in order), with the survival exception and the player-facing warning. */
  const finish = (start: Layout): ArrangeResult => {
    const pick = polish(start);
    const { worked, m } = pick;
    // Radius tiles can run out (tiny island): extra citizens entertain.
    const ents = size - worked.length;
    const sm = m.food < 0 && box + m.food < 0 ? evalAt(survival, size - survival.length) : null;
    if (sm && box + sm.food >= 0) {
      // Order would shrink the city at the next turn but the food-first placement feeds
      // it: survival first (disorder freezes production, not food).
      const fed = polish({ worked: survival, spec: ents0(size - survival.length), m: sm });
      apply(fed.worked, fed.spec);
      return {
        entertainers: fed.spec.entertainer,
        order: moodInOrder(fed.m),
        food: fed.m.food,
        warning: `Cannot keep order without starving: ${city.name} needs ${ents} entertainer${ents === 1 ? '' : 's'}, which leaves ${m.food} food / turn.`,
      };
    }
    // Order first — also when it costs food (both placements starve, or the stores cover it).
    apply(worked, pick.spec);
    // AUTOASSIGN-STARVE-ETA-MISMATCH: same ETA as the Growth line / turn report (not floor(box/deficit)).
    const lasts = m.food < 0 ? starveTurnsLeft(box, m.food) : 0;
    // AUTOARRANGE-ORDER-NEEDS-0-ENTERTAINERS: with no entertainer the deficit is the land's,
    // not order's. STARVE-WARN-SIZE1-NEVER-SHRINKS: a size-1 city never starves smaller.
    const stores = `the stores last ${lasts} turn${lasts === 1 ? '' : 's'}`;
    const outlook = (who: string) => (size <= 1 ? `${who} cannot grow` : lasts > 0 ? stores : `${who} will starve`);
    const warning =
      m.food < 0
        ? ents === 0
          ? `${city.name} has a food deficit (${m.food} / turn) on its best tiles: ${outlook('it')}.${blockedNote(city, map)}`
          : `Order needs ${ents} entertainer${ents === 1 ? '' : 's'}: food ${m.food} / turn, ${outlook(city.name)}. Unhappiness forces ${ents === 1 ? 'it' : 'them'} off the land (more luxuries, a temple or a marketplace frees them).${blockedNote(city, map)}`
        : null;
    return { entertainers: pick.spec.entertainer, order: true, food: m.food, warning };
  };

  for (let k = 0; k <= size; k++) {
    const variants = [plan(size - k)];
    if (lux > 0 && k < size) variants.push(plan(size - k, 4.5));
    for (const worked of variants) {
      const spec = ents0(size - worked.length);
      const m = evalSpec(worked, spec);
      if (!moodInOrder(m)) continue;
      const pick: Layout = { worked, spec, m };
      return finish(m.food < 0 ? feedInOrder(pick, k) : pick);
    }
  }
  // No placement of ours keeps order, but the city's own layout does: keep it (fed as well
  // as order allows) rather than hand the city to disorder.
  if (current) return finish(current.m.food < 0 ? feedInOrder(current, size + 1) : current);
  const fed = polish({ worked: survival, spec: ents0(size - survival.length), m: evalAt(survival, size - survival.length) });
  const sm = fed.m;
  apply(fed.worked, fed.spec);
  if (moodInOrder(sm)) return finish(fed);
  return {
    entertainers: fed.spec.entertainer,
    order: moodInOrder(sm),
    food: sm.food,
    warning: `Cannot prevent disorder: too many unhappy citizens in ${city.name}.`,
  };
}

/**
 * Growth / Join City: each new citizen takes the best free tile (food first) unless that
 * puts the city into disorder; then the newcomers entertain; if the city still riots, the
 * whole city is re-arranged (arrangeCity). Other citizens keep the player's placement
 * whenever order allows. Without a mood hook, placement only (onCityGrowthAssign).
 */
export function arrangeOnGrowth(city: City, map: GameMap, opts: { civ?: CivState } = {}): ArrangeResult {
  ensureWorkedTiles(city, map);
  const mood = moodHook(map);
  const idle = () => Math.max(0, city.size - coerceCityArray(city, 'worked').length - specialistCount(city));
  const before = { worked: coerceCityArray(city, 'worked').map((o) => ({ ...o })), specialists: { ...city.specialists } };
  for (let i = idle(); i > 0; i--) {
    const n = coerceCityArray(city, 'worked').length;
    onCityGrowthAssign(city, map);
    if (coerceCityArray(city, 'worked').length === n) break;
  }
  if (idle() > 0) city.specialists.entertainer += idle();
  if (!mood) return { entertainers: city.specialists.entertainer, order: true, food: NaN, warning: null };
  let m = mood(scratchCity(city, city.worked, city.specialists));
  if (moodInOrder(m)) return { entertainers: city.specialists.entertainer, order: true, food: m.food, warning: null };
  // The newcomers entertain instead.
  const grown = Math.max(0, city.size - before.worked.length - (before.specialists.entertainer + before.specialists.taxman + before.specialists.scientist));
  const alt = { ...before.specialists, entertainer: before.specialists.entertainer + grown };
  m = mood(scratchCity(city, before.worked, alt));
  if (moodInOrder(m) && !(m.food < 0 && Math.max(0, city.food ?? 0) + m.food < 0)) {
    city.worked = before.worked;
    city.specialists = alt;
    return { entertainers: alt.entertainer, order: true, food: m.food, warning: null };
  }
  return arrangeCity(city, map, opts);
}

/**
 * Ensure `city.worked` is valid: migrate missing arrays, drop OOB/invalid,
 * trim to citizen cap, and fill empties by auto-assign.
 */
export function ensureWorkedTiles(city: City, map: GameMap): void {
  // Local coerce — never for-of / .length on city.worked when hydrate write fails
  let worked = coerceCityArray(city, 'worked');
  // Dedup + validate offsets still in radius / on map / not held by another city or a foreign unit
  const seen = new Set<string>();
  const valid: WorkedOffset[] = [];
  const blocked = blockedFor(city, map);
  let evicted = 0;
  const displacedNow: WorkedOffset[] = [];
  for (const o of worked) {
    if (!o || typeof o.dx !== 'number' || typeof o.dy !== 'number') continue;
    if (!isWorkableOffset(o.dx, o.dy)) continue;
    if (!tileAtOffset(city, map, o.dx, o.dy)) continue;
    const k = offsetKey(o);
    if (seen.has(k)) continue;
    seen.add(k);
    // AUTOASSIGN-FOREIGN-TILE: a tile that became foreign land (or that an older build let
    // the city work) is released here too — on load, at turn start and on every yield read —
    // and its citizen re-placed below.
    const why = blocked ? tileWorkBlock(city, map, o.dx, o.dy, true, blocked) : null;
    if (why) {
      evicted++;
      // TURN-REARRANGE-STARVES-CITY: a unit passing through (an AI stack walking across our
      // land) only blocks the tile while it stands there; remember the tile so the city takes
      // it back once the unit has gone (Game.governCity) instead of keeping the stopgap tile.
      if (why.kind === 'unit') displacedNow.push({ dx: o.dx, dy: o.dy });
      continue;
    }
    valid.push({ dx: o.dx, dy: o.dy });
  }
  worked = valid;
  try {
    city.worked = worked;
  } catch {
    /* poison / non-writable */
  }
  if (displacedNow.length) {
    try {
      const prev = Array.isArray(city.displaced) ? city.displaced : [];
      const keys = new Set(prev.map(offsetKey));
      city.displaced = prev.concat(displacedNow.filter((o) => !keys.has(offsetKey(o))));
    } catch {
      /* non-writable */
    }
  }
  if (!Array.isArray(city.worked)) {
    try {
      Object.defineProperty(city, 'worked', {
        value: worked,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    } catch {
      /* ignore — callers still use coerceCityArray */
    }
  }

  worked = Array.isArray(city.worked) ? city.worked : worked;
  // An empty list means "no tile plan yet" (new/legacy city) — fill the FREE labor
  // only. CITYGRID-WITHDRAW-STATE-DESYNC: this used to auto-assign `size` tiles and
  // return before clamping, so withdrawing a size-1 city's only worker (citizen →
  // entertainer) was silently undone on the next read: the tile came back as
  // worked while the entertainer's +2 lux was still counted (worked + specialists
  // > size), and a later clamp then dropped the entertainer.
  if (worked.length === 0) {
    ensureSpecialistsShape(city);
    if (specialistCount(city) < city.size) autoAssignWorkedTiles(city, map);
    coerceCityArray(city, 'worked');
    clampSpecialists(city);
    return;
  }

  // Over citizen cap (e.g. after shrink): drop worst first
  if (worked.length > city.size) {
    trimWorstWorked(city, map, worked.length - city.size);
  }
  // Specialists share the citizen pool with worked tiles
  clampSpecialists(city);
  // Citizens pushed off a contested tile move to the best free tile (else entertain).
  for (let i = 0; i < evicted; i++) {
    const before = coerceCityArray(city, 'worked').length;
    onCityGrowthAssign(city, map);
    if (coerceCityArray(city, 'worked').length === before) {
      if (idleCitizens(city) > 0) city.specialists.entertainer += 1;
    }
  }
}

/**
 * AUTOASSIGN-FOREIGN-TILE: every city lets go of the tiles it may no longer work (other
 * civs' land, another city's tile, a foreign unit: ensureWorkedTiles), and only then are the
 * citizens that moved placed again — so a city that gives up a tile in our land frees it
 * before our city, released from theirs, looks for a new tile (load and turn start).
 */
export function settleWorkedTiles(cities: City[], map: GameMap): void {
  const moved: { city: City; added: WorkedOffset[] }[] = [];
  for (const c of cities) {
    const before = new Set(coerceCityArray(c, 'worked').filter((o) => o && typeof o.dx === 'number' && typeof o.dy === 'number').map(offsetKey));
    ensureWorkedTiles(c, map);
    if (!before.size) continue;
    const now = coerceCityArray(c, 'worked');
    const nowKeys = new Set(now.map(offsetKey));
    const added = now.filter((o) => !before.has(offsetKey(o)));
    if (added.length && [...before].some((k) => !nowKeys.has(k))) moved.push({ city: c, added });
  }
  for (const { city, added } of moved) {
    const keep = coerceCityArray(city, 'worked').filter((o) => !added.includes(o));
    try {
      city.worked = keep;
    } catch {
      continue;
    }
    for (let i = 0; i < added.length; i++) {
      const n = coerceCityArray(city, 'worked').length;
      onCityGrowthAssign(city, map);
      if (coerceCityArray(city, 'worked').length === n) break;
    }
    const idle = idleCitizens(city);
    if (idle > 0) city.specialists.entertainer += idle;
  }
}

function trimWorstWorked(city: City, map: GameMap, count: number): void {
  const worked = coerceCityArray(city, 'worked');
  if (count <= 0 || worked.length === 0) return;
  // Keep what the default placement would keep among the worked tiles (food first), so a
  // city that shrinks (starvation, capture) or swaps a tile at its cap never drops the tile
  // that keeps it fed in favour of a 0-food mine.
  const keep = new Set(planWorkedTiles(city, map, Math.max(0, worked.length - count), { only: worked }).map(offsetKey));
  const next = worked.filter((o) => keep.has(offsetKey(o)));
  try {
    city.worked = next;
  } catch {
    try {
      Object.defineProperty(city, 'worked', {
        value: next,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    } catch {
      /* ignore */
    }
  }
}

/** On growth: auto-work the best available unworked tile. */
export function onCityGrowthAssign(city: City, map: GameMap): void {
  ensureWorkedTiles(city, map);
  const worked = coerceCityArray(city, 'worked');
  // Specialists are citizens too — only a genuinely free citizen goes to a tile.
  if (worked.length + specialistCount(city) >= city.size) return;
  const next = planWorkedTiles(city, map, 1, { fixed: worked })[0];
  if (next) {
    worked.push({ dx: next.dx, dy: next.dy });
    try {
      city.worked = worked;
    } catch {
      /* ignore */
    }
  }
}

/**
 * On shrink (starvation, a defender lost, poison, a nuclear hit or meltdown): the size
 * changed, so the whole layout is re-placed by the one optimiser (arrangeCity,
 * TURN-REARRANGE-STARVES-CITY). Trimming only among the tiles still worked used to leave a
 * shrunk city at −1 food next to a free 3-food tile Auto-assign would have taken.
 */
export function onCityShrinkAssign(city: City, map: GameMap): void {
  ensureWorkedTiles(city, map);
  const worked = coerceCityArray(city, 'worked');
  if (worked.length > city.size) {
    trimWorstWorked(city, map, worked.length - city.size);
  }
  if (city.size > 0) arrangeCity(city, map);
}

/**
 * Tiles currently contributing yield: city center + citizen-worked tiles.
 * Uses player assignment when present; auto-assigns if empty.
 */
export function workedTiles(city: City, map: GameMap): Tile[] {
  hydrateCity(city);
  ensureWorkedTiles(city, map);
  const tiles: Tile[] = [tileAt(map, city.x, city.y)!];
  const worked = Array.isArray(city.worked) ? city.worked : [];
  for (const o of worked) {
    const t = tileAtOffset(city, map, o.dx, o.dy);
    if (t) tiles.push(t);
  }
  return tiles;
}

/**
 * Toggle / assign work on a radius tile (city-view click).
 *
 * Civ-like rules (center always worked, not stored in `city.worked`):
 * - Click city center → no-op (always worked).
 * - Click a worked tile → unwork it.
 * - Click an unworked tile under citizen cap → work it.
 * - At citizen cap (`worked.length >= size`), clicking an unworked tile
 *   auto-unworks the lowest-scoring currently worked tile and works the
 *   clicked one (reassignment), matching Civ II “force this tile” feel.
 */
export function toggleWorkedTile(
  city: City,
  map: GameMap,
  dx: number,
  dy: number
): ToggleWorkResult {
  ensureWorkedTiles(city, map);

  if (dx === 0 && dy === 0) {
    return { ok: false, message: 'City center is always worked.', kind: 'none' };
  }
  if (!isWorkableOffset(dx, dy)) {
    return { ok: false, message: 'Outside city radius.', kind: 'none' };
  }
  if (!tileAtOffset(city, map, dx, dy)) {
    return { ok: false, message: 'Tile is off the map.', kind: 'none' };
  }

  const idx = city.worked.findIndex((o) => o.dx === dx && o.dy === dy);
  if (idx < 0) {
    const why = tileBlockReason(city, map, dx, dy);
    if (why) return { ok: false, message: why, kind: 'none' };
  }
  if (idx >= 0) {
    city.worked.splice(idx, 1);
    // Civ II: a citizen taken off the land becomes an entertainer (never an idle
    // worker). Done here — not by each caller — so the city screen, the hover
    // preview and end-of-turn yields all see the same worked/specialist state.
    ensureSpecialistsShape(city);
    if (idleCitizens(city) > 0) city.specialists.entertainer += 1;
    return { ok: true, message: 'Citizen withdrawn from tile.', kind: 'unwork' };
  }

  const laborUsed = city.worked.length + specialistCount(city);
  if (laborUsed < city.size) {
    city.worked.push({ dx, dy });
    clampSpecialists(city);
    return { ok: true, message: 'Citizen assigned to tile.', kind: 'work' };
  }

  // Prefer reclaiming a specialist before swapping tiles
  if (dropOneSpecialist(city)) {
    city.worked.push({ dx, dy });
    return { ok: true, message: 'Specialist reassigned to tile.', kind: 'work' };
  }

  // At cap: swap out worst worked tile for the clicked one.
  if (city.worked.length === 0) {
    return { ok: false, message: 'No free citizens to assign.', kind: 'none' };
  }
  // MANUAL-TILE-TOAST-WORDING: the player picked this tile; say which tile gave up its
  // citizen (the one the city can best spare) instead of "from poorest tile".
  const before = city.worked.map((o) => offsetKey(o));
  trimWorstWorked(city, map, 1);
  const left = before.find((k) => !city.worked.some((o) => offsetKey(o) === k));
  city.worked.push({ dx, dy });
  const nameAt = (ox: number, oy: number) => {
    const t = tileAtOffset(city, map, ox, oy);
    return t ? TERRAIN_NAMES[t.terrain as keyof typeof TERRAIN_NAMES] ?? 'tile' : 'tile';
  };
  const [lx, ly] = left ? left.split(',').map(Number) : [NaN, NaN];
  const from = Number.isFinite(lx) ? nameAt(lx!, ly!) : null;
  const to = nameAt(dx, dy);
  return {
    ok: true,
    message: from ? `Citizen moved from the ${from} to the ${to}.` : `Citizen moved to the ${to}.`,
    kind: 'swap',
  };
}

/**
 * The worked tile the city can best spare: the one the default placement (planWorkedTiles,
 * food first) would give up first — the same tile trimWorstWorked drops.
 */
export function poorestWorkedTile(city: City, map: GameMap): WorkedOffset | null {
  const worked = coerceCityArray(city, 'worked');
  if (!worked.length) return null;
  const keep = new Set(planWorkedTiles(city, map, worked.length - 1, { only: worked }).map(offsetKey));
  return worked.find((o) => !keep.has(offsetKey(o))) ?? worked[worked.length - 1] ?? null;
}

/**
 * City-screen Ent / Tax / Sci buttons (play82): one more specialist of `kind`. An idle
 * citizen is used first; otherwise the citizen on the poorest worked tile is withdrawn
 * through toggleWorkedTile (the same path as clicking that tile, so worked/specialist
 * state stays consistent) and the entertainer it leaves becomes the chosen specialist.
 */
export function assignSpecialistFromLand(city: City, map: GameMap, kind: SpecialistKind): ToggleWorkResult {
  ensureSpecialistsShape(city);
  if (kind !== 'entertainer' && city.size < MIN_SPECIALIST_SIZE) {
    return { ok: false, message: `Taxmen and scientists need a city of size ${MIN_SPECIALIST_SIZE} or more.`, kind: 'none' };
  }
  if (idleCitizens(city) > 0) return addSpecialist(city, kind);
  const o = poorestWorkedTile(city, map);
  if (!o) return { ok: false, message: 'Every citizen is already a specialist.', kind: 'none' };
  const before = city.specialists.entertainer;
  const r = toggleWorkedTile(city, map, o.dx, o.dy);
  if (!r.ok) return r;
  if (kind !== 'entertainer' && city.specialists.entertainer > before) {
    city.specialists.entertainer -= 1;
    city.specialists[kind] += 1;
  }
  return { ok: true, message: `Took a citizen off the poorest tile: now ${aOrAn(kind)}.`, kind: 'unwork' };
}

/** Per-tile F/S/T after terrain + improvements (shared with city yield). */
export interface TileBaseYield {
  food: number;
  shields: number;
  trade: number;
}

export interface TileYieldFlags {
  hasColossus?: boolean;
  /** City working the tile is celebrating (lifts tile penalty / grants rapture trade). */
  celebrating?: boolean;
  /** Harbor: +1 food on ocean. */
  harbor?: boolean;
  /** Offshore Platform: +1 shield on ocean. */
  offshore?: boolean;
  /** City centre: counts as having a road (Civ II) and always yields at least 1 shield. */
  cityCenter?: boolean;
  /** Supermarket: farmland gives +50% food (TIMP-05 / BLD-41). */
  supermarket?: boolean;
  /** Superhighways: +50% trade on road/rail tiles without farmland (BLD-40). */
  superhighways?: boolean;
}

/**
 * Tile flags from the city working the tile (shared by calcCityYield, cityTileTrade
 * and the city-screen previews so they cannot drift). The Colossus only helps the
 * city it stands in (WON-08 / WON-12).
 */
export function cityTileFlags(city: City, civ: CivState): TileYieldFlags {
  const b = coerceCityArray(city, 'buildings');
  return {
    hasColossus: b.includes('colossus') && cityHasActiveWonder(city, civ, 'colossus'),
    celebrating: !!city.celebrating && !(civ.anarchyTurns > 0),
    harbor: b.includes('harbor'),
    offshore: b.includes('offshore_platform'),
    supermarket: b.includes('supermarket'),
    superhighways: b.includes('superhighways'),
  };
}

/** Food added by irrigation on this terrain (0 if the terrain converts instead). */
export function irrigationBonus(tile: Tile): number {
  const v = TERRAFORM[tile.terrain]?.irrigate;
  return typeof v === 'number' ? v : 0;
}

/**
 * Food the city square's automatic irrigation adds to a centre producing `food` (TER-10):
 * the terrain's irrigation bonus when it can be irrigated (whether or not Settlers already
 * did — never twice), then the Supermarket's +50% (the square counts as farmland).
 */
export function cityCenterIrrigation(tile: Tile, food: number, supermarket: boolean): number {
  const bonus = irrigationBonus(tile);
  if (bonus <= 0) return 0;
  return supermarket ? Math.floor((food + bonus) * 1.5) - food : bonus;
}

/** Shields added by a mine on this terrain, before Explosives. */
export function mineBonus(tile: Tile): number {
  const v = TERRAFORM[tile.terrain]?.mine;
  return typeof v === 'number' ? v : 0;
}

/**
 * Absolute yield for one map tile after terrain + tile improvements.
 * Extracted from calcCityYield so UI hover chips cannot drift.
 */
export function tileBaseYield(
  tile: Tile,
  civ: CivState,
  flags: TileYieldFlags = {}
): TileBaseYield {
  const y = TERRAIN_YIELD[tile.terrain];
  let f = y.food;
  let s = y.shields;
  let tr = y.trade;
  const sp = activeSpecial(tile);
  if (sp) {
    f += sp.food;
    s += sp.shields;
    tr += sp.trade;
  } else if (grassShieldAt(tile)) s += GRASS_SHIELD.shields;
  // Farmland is irrigation plus, with a Supermarket, +50% food (Civ II, TIMP-05).
  // The city square's irrigation is applied once, below (a centre already irrigated gains no more).
  if (!flags.cityCenter) {
    if (tile.improvement === 'irrigation' || tile.improvement === 'farmland') f += irrigationBonus(tile);
    if (tile.improvement === 'farmland' && flags.supermarket) f = Math.floor(f * 1.5);
  }
  if (tile.improvement === 'mine') s += mineBonus(tile) + techMineBonus(civ);
  if (tile.terrain === 'ocean') {
    if (flags.harbor) f += 1;
    if (flags.offshore) s += 1;
  }
  // Civ II: roads (and the city square, which always has one) add +1 trade on
  // grassland, plains and desert only.
  const roadTrade = tile.terrain === 'grassland' || tile.terrain === 'plains' || tile.terrain === 'desert' || tile.terrain === 'river';
  if ((tile.road || flags.cityCenter) && roadTrade) tr += 1;
  // Civ II railroad: +50% shields on the tile, rounded down (TIMP-02); no extra trade.
  if (tile.rail) s = Math.floor(s * 1.5);
  if (flags.cityCenter && s < 1) s = 1;
  if (tile.river && tile.terrain !== 'river') tr += RIVER_TRADE;
  // Superhighways: +50% trade on road/rail tiles, except farmland (BLD-40).
  if (flags.superhighways && (tile.road || tile.rail || flags.cityCenter) && tile.improvement !== 'farmland') tr = Math.floor(tr * 1.5);
  // Colossus (host city only): +1 trade on every tile already producing trade (WON-12).
  if (flags.hasColossus && tr >= 1) tr += 1;
  // Government tile rules (Civ II): Republic/Democracy +1 trade on trade tiles;
  // celebrating Monarchy/Communism/Fundamentalism cities +1 trade on trade tiles;
  // Despotism −1 on yields > 2 (lifted while celebrating; never under Anarchy).
  const gov = activeGovernment(civ);
  if (tr >= 1 && gov.tradeBonus) tr += 1;
  if (tr >= 1 && flags.celebrating && gov.celebrationTrade) tr += 1;
  if (gov.tilePenalty && !(flags.celebrating && gov.celebrationLiftsPenalty)) {
    if (f > 2) f -= 1;
    if (s > 2) s -= 1;
    if (tr > 2) tr -= 1;
  }
  // Civ II (TER-12): a polluted tile loses half its food, shields and trade.
  if (tile.pollution) {
    f = Math.floor(f / 2);
    s = Math.floor(s / 2);
    tr = Math.floor(tr / 2);
  }
  // CITY-CENTER-ON-HILLS (TER-10): the city square counts as irrigated when its terrain can be
  // irrigated (no water source needed; hills +1, forest / jungle / swamp / mountains nothing),
  // and as farmland with a Supermarket. Added after the government penalty, as the city's
  // old flat +1 was, so a grassland centre is unchanged. At least 1 shield is applied above.
  if (flags.cityCenter) f += cityCenterIrrigation(tile, f, !!flags.supermarket);
  return {
    food: Math.max(0, f),
    shields: Math.max(0, s),
    trade: Math.max(0, tr),
  };
}

/** Human-readable tile-improvement adds for tooltips (irrigation/mine/road/…). */
export function tileImprovementAdds(tile: Tile, civ: CivState): string[] {
  const lines: string[] = [];
  const sp = activeSpecial(tile);
  if (sp) {
    const bits: string[] = [];
    if (sp.food) bits.push(`+${sp.food} food`);
    if (sp.shields) bits.push(`+${plural(sp.shields, 'shield')}`);
    if (sp.trade) bits.push(`+${sp.trade} trade`);
    lines.push(`${sp.name} ${bits.join(' ')}`);
  } else if (grassShieldAt(tile)) lines.push('Shield grassland +1 shield');
  if (tile.improvement === 'irrigation') lines.push(`Irrigation +${irrigationBonus(tile)} food`);
  if (tile.improvement === 'farmland') lines.push(`Farmland +${irrigationBonus(tile)} food (+50% with a Supermarket)`);
  if (tile.improvement === 'mine') {
    lines.push(`Mine +${plural(mineBonus(tile) + techMineBonus(civ), 'shield')}`);
  }
  if (tile.improvement === 'fortress') lines.push('Fortress');
  const roadTrade = tile.terrain === 'grassland' || tile.terrain === 'plains' || tile.terrain === 'desert' || tile.terrain === 'river';
  if (tile.road) lines.push(roadTrade ? 'Road +1 trade' : 'Road');
  if (tile.rail) lines.push('Rail +50% shields');
  if (tile.pollution) lines.push('Pollution −50% food, shields and trade');
  return lines;
}

export interface YieldTogglePreview {
  /** work = free citizen / specialist reclaim; swap = at cap, drops poorest worked tile. */
  action: 'work' | 'unwork' | 'swap' | 'none';
  tileYield: TileBaseYield;
  before: CityYield;
  after: CityYield;
  /** City-level deltas (after − before) using calcCityYield. */
  delta: Pick<CityYield, 'food' | 'shields' | 'trade' | 'gold' | 'science' | 'luxuries'>;
  /** swap: the worked tile that would be given up. */
  dropped?: { dx: number; dy: number };
  /** work: the specialist that would go back to the land. */
  fromSpecialist?: SpecialistKind;
  /** unwork: the freed citizen becomes this specialist (the city screen makes an entertainer). */
  becomes?: SpecialistKind;
}

/**
 * Preview city yield if the given radius tile were toggled (work ↔ unwork).
 * Clones worked/specialists and runs toggleWorkedTile + calcCityYield — no hand-rolled math.
 */
export function previewYieldIfToggle(
  city: City,
  map: GameMap,
  civ: CivState,
  capitalDist: number,
  allCities: City[],
  dx: number,
  dy: number
): YieldTogglePreview {
  const tile = tileAtOffset(city, map, dx, dy);
  const tileYield = tile
    ? tileBaseYield(tile, civ, { ...cityTileFlags(city, civ), cityCenter: dx === 0 && dy === 0 })
    : { food: 0, shields: 0, trade: 0 };

  const before = calcCityYield(city, map, civ, capitalDist, allCities);

  if (dx === 0 && dy === 0 || !tile || !isWorkableOffset(dx, dy)) {
    return {
      action: 'none',
      tileYield,
      before,
      after: before,
      delta: { food: 0, shields: 0, trade: 0, gold: 0, science: 0, luxuries: 0 },
    };
  }

  ensureSpecialistsShape(city);
  const clone: City = {
    ...city,
    worked: city.worked.map((o) => ({ dx: o.dx, dy: o.dy })),
    specialists: {
      entertainer: city.specialists.entertainer,
      taxman: city.specialists.taxman,
      scientist: city.specialists.scientist,
    },
  };
  const result = toggleWorkedTile(clone, map, dx, dy);
  if (!result.ok) {
    return {
      action: 'none',
      tileYield,
      before,
      after: before,
      delta: { food: 0, shields: 0, trade: 0, gold: 0, science: 0, luxuries: 0 },
    };
  }
  let dropped: YieldTogglePreview['dropped'];
  let fromSpecialist: YieldTogglePreview['fromSpecialist'];
  let becomes: YieldTogglePreview['becomes'];
  if (result.kind === 'swap') {
    const kept = new Set(clone.worked.map(offsetKey));
    const gone = city.worked.find((o) => !kept.has(offsetKey(o)));
    if (gone) dropped = { dx: gone.dx, dy: gone.dy };
  } else if (result.kind === 'work') {
    for (const k of ['scientist', 'taxman', 'entertainer'] as SpecialistKind[]) {
      if (clone.specialists[k] < city.specialists[k]) fromSpecialist = k;
    }
  } else if (result.kind === 'unwork' && clone.specialists.entertainer > city.specialists.entertainer) {
    // toggleWorkedTile turned the freed citizen into an entertainer.
    becomes = 'entertainer';
  }
  const after = calcCityYield(clone, map, civ, capitalDist, allCities);
  // Prefer structured kind from toggleWorkedTile (copy-stable).
  const action: YieldTogglePreview['action'] =
    result.kind === 'swap' || result.kind === 'unwork' || result.kind === 'work'
      ? result.kind
      : 'work';
  return {
    action,
    tileYield,
    before,
    after,
    delta: {
      food: after.food - before.food,
      shields: after.shields - before.shields,
      trade: after.trade - before.trade,
      gold: after.gold - before.gold,
      science: after.science - before.science,
      luxuries: after.luxuries - before.luxuries,
    },
    dropped,
    fromSpecialist,
    becomes,
  };
}

/**
 * Science bonus percent for a city (Civ II, additive): Library +50, University +50
 * (with a Library), Research Lab +50 (with a University), Copernicus +50 and Newton
 * +100 in their city, SETI +50 empire-wide.
 */
export const SCIENCE_BONUS = {
  library: 50,
  university: 50,
  research_lab: 50,
  copernicus: 50,
  newton: 100,
  seti: 50,
};

export function scienceBonusPct(city: City, civ: CivState, cities: City[]): number {
  const b = coerceCityArray(city, 'buildings');
  let pct = 0;
  if (b.includes('library')) pct += SCIENCE_BONUS.library;
  if (b.includes('university') && b.includes('library')) pct += SCIENCE_BONUS.university;
  if (b.includes('research_lab') && b.includes('university')) pct += SCIENCE_BONUS.research_lab;
  if (cityHasActiveWonder(city, civ, 'copernicus')) pct += SCIENCE_BONUS.copernicus;
  if (cityHasActiveWonder(city, civ, 'newton')) pct += SCIENCE_BONUS.newton;
  if (civHasWonder(civ, cities, 'seti')) pct += SCIENCE_BONUS.seti;
  return pct;
}

/** Tax and luxury bonus percent (Civ II, additive): Marketplace +50, Bank +50, Stock Exchange +50. */
export function taxBonusPct(city: City): number {
  const b = coerceCityArray(city, 'buildings');
  let pct = 0;
  if (b.includes('marketplace')) pct += 50;
  if (b.includes('bank') && b.includes('marketplace')) pct += 50;
  if (b.includes('stock_exchange') && b.includes('bank') && b.includes('marketplace')) pct += 50;
  return pct;
}

/** Power source ids (one per city; each needs a Factory). */
export const PLANT_IDS = ['power_plant', 'hydro_plant', 'nuclear_plant', 'solar_plant'];

/**
 * Shield bonus percent (Civ II, additive): Factory +25%, Manufacturing Plant +25% (with a
 * Factory); a power source (Power/Hydro/Nuclear/Solar Plant, or the Great Turbine Dam)
 * adds +25% for the Factory and +25% more for the Manufacturing Plant. Max +100%.
 */
export function shieldBonusPct(city: City, powered: boolean): number {
  const b = coerceCityArray(city, 'buildings');
  if (!b.includes('factory')) return 0;
  const mfg = b.includes('mfg_plant');
  const plant = powered || PLANT_IDS.some((id) => b.includes(id));
  let pct = 25;
  if (mfg) pct += 25;
  if (plant) pct += mfg ? 50 : 25;
  return pct;
}

/** Sum of trade from the tiles a city works (before routes and corruption). */
export function cityTileTrade(city: City, map: GameMap, civ: CivState, cities: City[] = []): number {
  void cities;
  const flags = cityTileFlags(city, civ);
  const tiles = workedTiles(city, map);
  let trade = 0;
  tiles.forEach((t, i) => {
    trade += tileBaseYield(t, civ, { ...flags, cityCenter: i === 0 }).trade;
  });
  return trade;
}

export function calcCityYield(
  city: City,
  map: GameMap,
  civ: CivState,
  capitalDist: number,
  allCities: City[] = []
): CityYield {
  hydrateCity(city);
  // Explicit undefined/null must not skip default — coerce before for-of / .length
  const cities = Array.isArray(allCities) ? allCities : [];
  // Perf: only this city is read field-by-field below; other cities are touched via
  // coerceCityArray / Array.isArray (hydrating every city on every call was O(n²)).
  const tiles = workedTiles(city, map);
  let food = 0;
  let shields = 0;
  let trade = 0;
  const mods = govModifiers(civ);
  const gov = activeGovernment(civ);
  const anarchy = civ.anarchyTurns > 0;
  // Local buildings refs — poison hydrate must not leave .includes on undefined
  const cityBuildings = coerceCityArray(city, 'buildings');
  // Ironworks = Civ II King Richard's Crusade: +1 shield on every tile the city works
  // (centre included) until the owner learns Industrialization (WON-18).
  const hasIronworks = cityBuildings.includes('ironworks') && cityHasActiveWonder(city, civ, 'ironworks');
  const has = (id: string) => cityBuildings.includes(id);
  const wonderHere = (id: string) => cityHasActiveWonder(city, civ, id);
  const civWonder = (id: string) => civHasWonder(civ, cities, id);
  const isCapital = cityBuildings.includes('palace');

  const flags = cityTileFlags(city, civ);
  let tileTrade = 0;
  tiles.forEach((t, i) => {
    // The centre (i === 0) carries the city-square rules itself (tileBaseYield, TER-10).
    const y = tileBaseYield(t, civ, { ...flags, cityCenter: i === 0 });
    food += y.food;
    shields += y.shields;
    trade += y.trade;
  });
  tileTrade = trade;
  if (hasIronworks) shields += tiles.length;


  // Trade routes (Civ II): both ends earn (tradeA + tradeB + 4) / 8, foreign ×2.
  const rules = rulesByMap.get(map);
  const tileTradeOf = (c: City): number => {
    if (c.id === city.id) return tileTrade;
    const owner = rules?.civOf?.(c.civId) ?? civ;
    try {
      return cityTileTrade(c, map, owner, cities);
    } catch {
      return 0;
    }
  };
  const routes = tradeRouteBonus(
    city,
    cities.length ? cities : [city],
    (a, b) => routeTradeValue(a, b, tileTradeOf(a), tileTradeOf(b))
  );
  let routeTrade = civWonder('crossroads') ? routes * 2 : routes;
  // Superhighways: +50% trade route income (BLD-40).
  if (flags.superhighways) routeTrade = Math.floor(routeTrade * 1.5);
  trade += routeTrade;

  // Factory / Manufacturing Plant / power source (additive), then the host-city wonders.
  shields = Math.floor(shields * (1 + shieldBonusPct(city, hooverPowers(city, civ, map, cities)) / 100));
  if (wonderHere('pyramids')) shields = Math.floor(shields * 1.25);

  if (cityBuildings.includes('clinic')) food += 1;
  shields = Math.floor(shields * mods.production);

  // Civ II waste: shields lost with distance from the capital (Courthouse halves).
  let wRate = wasteRate(civ, capitalDist, isCapital);
  if (cityBuildings.includes('courthouse')) wRate *= 0.5;
  const waste = Math.floor(shields * wRate);
  shields -= waste;

  let corrRate = corruptionRate(civ, capitalDist, isCapital);
  if (cityBuildings.includes('courthouse')) corrRate *= 0.5;
  const lost = Math.floor(trade * corrRate);
  trade -= lost;

  // Civ II splits trade with rounding (science first, then luxuries); tax takes the rest,
  // so a 1-trade city at 50% science still makes a beaker.
  const rates = normalizedRates(civ);
  let science = Math.min(trade, Math.round(trade * (rates.science / 10)));
  let luxuries = Math.min(trade - science, Math.round(trade * (rates.lux / 10)));
  let gold = Math.max(0, trade - science - luxuries);

  ensureSpecialistsShape(city);
  // Specialists (Civ II): taxmen +3 gold, scientists +3 beakers, entertainers +2 luxuries.
  gold += city.specialists.taxman * 3;
  science += city.specialists.scientist * 3;
  luxuries += city.specialists.entertainer * 2;

  // Civ II: Marketplace / Bank / Stock Exchange each add +50% to tax and luxuries.
  const taxPct = taxBonusPct(city);
  gold = Math.floor(gold * (1 + taxPct / 100));
  luxuries = Math.floor(luxuries * (1 + taxPct / 100));
  // Civ II: science bonuses add up (Library +50% and University +50% = +100%).
  science = Math.floor(science * (1 + scienceBonusPct(city, civ, cities) / 100));
  if (cityBuildings.includes('atomics_lab')) science += 2;

  science = Math.floor(science * mods.science);

  // Creed tithes (Civ II): content-making buildings pay what they would calm, in gold.
  let tithes = 0;
  if (gov.tithes && !anarchy) {
    const calm = buildingCalm(civ.techs, civ.government);
    if (cityBuildings.includes('temple')) tithes += calm.templeCalm ?? 1;
    if (cityBuildings.includes('colosseum')) tithes += calm.colosseumCalm ?? 3;
    if (cityBuildings.includes('cathedral') || civWonder('michelangelo')) tithes += calm.cathedralCalm ?? 3;
    gold += tithes;
  }
  if (anarchy) gold = 0;

  const eaten = city.size * 2;
  food -= eaten;

  // Unit upkeep (shields per unit beyond free, Settler food) from the Game's rules.
  let upkeepShields = 0;
  let upkeepFood = 0;
  if (rules) {
    try {
      const sup = rules.support(city);
      upkeepShields = sup.shields;
      upkeepFood = sup.food;
      moodCache.set(city, rules.mood(city));
    } catch {
      /* clones / partial state — skip upkeep */
    }
  }
  shields -= upkeepShields;
  food -= upkeepFood;

  return {
    food,
    shields,
    trade,
    gold,
    science,
    luxuries,
    corruption: lost,
    upkeepShields,
    upkeepFood,
    tithes,
    waste,
    routeTrade,
  };
}

/** Great Turbine Dam: acts as a Power Plant in the owner's cities on its continent. */
export function hooverPowers(city: City, civ: CivState, map: GameMap, cities: City[]): boolean {
  const dam = activeWonderCity(civ, cities, 'hoover');
  if (!dam) return false;
  return continentId(map, dam.x, dam.y) === continentId(map, city.x, city.y);
}

/** Food box: grows with city size (Civ II: (size + 1) rows of 10; here size×10 + 20). */
/**
 * Civ II food box: (size + 1) × row, where the row grows with difficulty
 * (Chieftain 10 … King 13). Set per game by Game.installRules.
 */
let foodRow = 12;
export const FOOD_ROW: Record<string, number> = { chieftain: 8, warlord: 9, prince: 10, king: 11 };

export function setFoodRow(row: number): void {
  if (Number.isFinite(row) && row > 0) foodRow = row;
}

export function foodNeeded(city: City): number {
  return (city.size + 1) * foodRow;
}

/**
 * AUTOASSIGN-STARVE-ETA-MISMATCH / GROWTH-REPORT-STARVING-MISMATCH: turns until processCity
 * empties the food box and shrinks the city (or disbands a food unit). Matches the Growth
 * line (`ceil((food + 1) / -net)`) and the turn-report foresight (`floor(food / -net) + 1`).
 * `foodPerTurn` must be negative; otherwise returns 0.
 */
export function starveTurnsLeft(food: number, foodPerTurn: number): number {
  if (!(foodPerTurn < 0)) return 0;
  return Math.max(1, Math.ceil((Math.max(0, food) + 1) / -foodPerTurn));
}

/** Food kept in the box after growing (Granary keeps half the box). */
export function foodKeptOnGrowth(city: City, needed: number): number {
  return city.buildings.includes('granary') ? Math.floor(needed / 2) : 0;
}

/**
 * Keep rates inside the government cap (Civ II): science, tax and luxury may each be
 * at most `maxRate(civ)` tenths. `prefer` is the field
 * the player just set — the other one absorbs any overflow first.
 */
export function clampRatesToGovernment(civ: CivState, prefer: 'science' | 'lux' = 'science'): void {
  const m = maxRate(civ);
  // Anarchy yields no science (normalizedRates), but the stored rate survives it.
  const sciMax = m;
  let science = Math.max(0, Math.min(sciMax, Math.floor(Number(civ.scienceRate) || 0)));
  let lux = Math.max(0, Math.min(m, Math.floor(Number(civ.luxRate) || 0)));
  if (science + lux > 10) {
    if (prefer === 'science') lux = 10 - science;
    else science = 10 - lux;
  }
  let excessTax = 10 - science - lux - m;
  if (excessTax > 0) {
    const bump = (cur: number, cap: number) => {
      const add = Math.min(excessTax, Math.max(0, cap - cur));
      excessTax -= add;
      return cur + add;
    };
    // Overflow goes to the field the player did not just set, then science, then lux.
    if (prefer === 'science') {
      lux = bump(lux, m);
      science = bump(science, sciMax);
    } else {
      science = bump(science, sciMax);
      lux = bump(lux, m);
    }
  }
  civ.scienceRate = science;
  civ.luxRate = lux;
}

/**
 * Normalize science/lux tenths so they sum to ≤ 10 and respect the government cap;
 * tax is the remainder. Mutates civ rates when they overflow.
 */
export function normalizedRates(civ: CivState): { science: number; lux: number; tax: number } {
  clampRatesToGovernment(civ, 'science');
  const lux = civ.luxRate;
  // Anarchy (Civ II): no taxes and no science — all trade becomes luxuries.
  if (civ.anarchyTurns > 0) return { science: 0, lux: 10, tax: 0 };
  const science = civ.scienceRate;
  return { science, lux, tax: 10 - science - lux };
}

/** Set science tenths (0–10, capped by government); lux absorbs the change first. */
export function setScienceRate(civ: CivState, value: number): void {
  civ.scienceRate = Math.max(0, Math.min(10, Math.floor(value)));
  if (civ.luxRate + civ.scienceRate > 10) civ.luxRate = 10 - civ.scienceRate;
  clampRatesToGovernment(civ, 'science');
}

/** Set luxury tenths (0–10, capped by government); science absorbs the change first. */
export function setLuxRate(civ: CivState, value: number): void {
  civ.luxRate = Math.max(0, Math.min(10, Math.floor(value)));
  if (civ.scienceRate + civ.luxRate > 10) civ.scienceRate = 10 - civ.luxRate;
  clampRatesToGovernment(civ, 'lux');
}

/** Civil disorder when unhappy citizens (angry count double) outnumber happy (Civ II). */
export function isInDisorder(city: City): boolean {
  return (city.unhappy ?? 0) + 2 * (city.angry ?? 0) > (city.happy ?? 0);
}

/**
 * Civ II happiness pipeline. Working citizens (size − specialists) start content up
 * to the content limit (difficulty base − empire-size penalty); the rest are unhappy,
 * and when the limit drops below zero the excess are Angry (they count double for
 * disorder). Then, in order:
 *   1. luxuries: every 2 → content→happy (or unhappy→content, angry→unhappy)
 *   2. buildings: Temple (×2 with the Oracle), Colosseum, Cathedral, Gene Clinic;
 *      Courthouse +1 happy under Commonwealth
 *   3. units: martial law calms unhappy; aggressive units abroad make content unhappy
 *   4. wonders, one named step each (content → happy / unhappy → content)
 *   5. Creed: remaining unhappy become content; Grand Playhouse likewise in its city
 * Celebration ("We Love the <title> Day"): size ≥ 3, at least half happy, none unhappy
 * or angry, never under Anarchy.
 *
 * `luxuries` come from calcCityYield (entertainers already included there).
 * `ctx` defaults to the context cached by the last calcCityYield for this city.
 * Legacy positional inputs: `hasOracle` doubles Temples when ctx.oracle is unset;
 * `hasSunTemple` is ignored (the Sun Temple is a ctx wonder step); `templeReliefOverride`
 * is used only when ctx.templeCalm is unset; `extraUnhappy`, `govHappy` and `techHappy`
 * are 0 under Civ II rules.
 */
export function updateHappiness(
  city: City,
  luxuries: number,
  hasOracle: boolean,
  govHappy: number,
  hasSunTemple: boolean,
  govId: string,
  extraUnhappy = 0,
  templeReliefOverride?: number,
  techHappy = 0,
  ctx?: HappinessContext,
  /** Optional: receives a snapshot after each pipeline step that changed the mood (UI breakdown). */
  trace?: HappinessStep[]
): void {
  void hasSunTemple;
  ensureSpecialistsShape(city);
  const c = ctx ?? moodCache.get(city) ?? defaultHappinessContext(govId);
  const pop = city.size;
  const workers = Math.max(0, pop - specialistCount(city));

  const limit = c.contentBase - (c.noUnhappy ? 0 : c.empirePenalty);
  let content = Math.min(workers, Math.max(0, limit));
  let angry = limit < 0 ? Math.min(workers, -limit) : 0;
  let unhappy = workers - content - angry;
  let happy = 0;
  let last = '';
  const step = (id: HappinessStep['id'], label: string, force = false) => {
    if (!trace) return;
    const sig = `${happy},${content},${unhappy},${angry}`;
    if (!force && sig === last) return;
    last = sig;
    trace.push({ id, label, happy, content, unhappy, angry });
  };
  if (trace) {
    const specs = specialistCount(city);
    const before = Math.min(workers, Math.max(0, c.contentBase));
    trace.push({
      id: 'base',
      label: `Base: ${before} of ${plural(workers, 'working citizen')} content${specs ? ` (+${specs} specialist${specs > 1 ? 's' : ''})` : ''}`,
      happy: 0,
      content: before,
      unhappy: workers - before,
      angry: 0,
    });
    last = `0,${before},${workers - before},0`;
    step('empire', `Empire size: −${c.empirePenalty} content${angry ? ` (${angry} angry)` : ''}`);
  }

  const makeUnhappy = (n: number) => {
    for (let i = 0; i < n; i++) {
      if (content > 0) {
        content--;
        unhappy++;
      } else if (happy > 0) {
        happy--;
        content++;
      } else if (unhappy > 0) {
        unhappy--;
        angry++;
      }
    }
  };
  /** Buildings / martial law: angry → unhappy first, then unhappy → content. */
  const calm = (n: number) => {
    for (let i = 0; i < Math.max(0, n); i++) {
      if (angry > 0) {
        angry--;
        unhappy++;
      } else if (unhappy > 0) {
        unhappy--;
        content++;
      } else return;
    }
  };
  const cheer = (n: number) => {
    for (let i = 0; i < n; i++) {
      if (content > 0) {
        content--;
        happy++;
      } else if (unhappy > 0) {
        unhappy--;
        content++;
      } else if (angry > 0) {
        angry--;
        unhappy++;
      }
    }
  };

  // Legacy war weariness input (0 under Civ II rules).
  if (extraUnhappy > 0) {
    makeUnhappy(extraUnhappy);
    step('war', `War weariness: ${extraUnhappy} content → unhappy`);
  }
  // 1. Luxuries
  cheer(Math.floor(Math.max(0, luxuries) / 2));
  step('lux', `Luxuries: ${Math.max(0, luxuries)} lux (2 per step up)`, true);
  // 2. Buildings
  const oracle = c.oracle ?? hasOracle;
  const templeBase = c.templeCalm ?? templeReliefOverride ?? 1;
  const templeCalm = oracle ? templeBase * 2 : templeBase;
  const b = coerceCityArray(city, 'buildings');
  const bNames: string[] = [];
  if (b.includes('temple')) { calm(templeCalm); bNames.push(`Temple −${templeCalm}${oracle ? ' (Oracle ×2)' : ''}`); }
  if (b.includes('colosseum')) { const n = c.colosseumCalm ?? 3; calm(n); bNames.push(`Colosseum −${n}`); }
  if (b.includes('cathedral') || c.virtualCathedral) {
    const n = c.cathedralCalm ?? 3;
    calm(n);
    bNames.push(`${b.includes('cathedral') ? 'Cathedral' : 'Choir of Vaults'} −${n}`);
  }
  if (b.includes('clinic')) { calm(1); bNames.push('Gene Clinic −1'); }
  step('buildings', `Buildings: ${bNames.join(', ') || '—'}`, bNames.length > 0);
  if (b.includes('courthouse') && (c.courthouseHappy ?? 0) > 0) {
    cheer(c.courthouseHappy ?? 0);
    step('courthouse', `Courthouse: +${c.courthouseHappy} happy (Democracy)`);
  }
  // 3. Units
  calm(c.martialLaw);
  step('martial', `Martial law: −${c.martialLaw} unhappy`);
  makeUnhappy(c.militaryUnhappy);
  step('military', `Units abroad: ${c.militaryUnhappy} content → unhappy`);
  // 4. Wonders (named), then legacy flat bonuses.
  if (c.wonderSteps) {
    for (const w of c.wonderSteps) {
      if (w.calm) calm(w.calm);
      if (w.cheer) cheer(w.cheer);
      const bits = [w.calm ? `−${w.calm} unhappy` : '', w.cheer ? `+${w.cheer} happy` : ''].filter(Boolean).join(', ');
      step('wonders', `${w.name}: ${bits}`, true);
    }
  } else {
    calm(c.wonderCalm ?? 0);
    step('wonders', `Wonders: −${c.wonderCalm ?? 0} unhappy`);
    cheer(Math.max(0, c.wonderCheer ?? 0));
    step('wonders', `Wonders: +${c.wonderCheer ?? 0} happy`);
  }
  const bonus = Math.max(0, govHappy) + Math.max(0, techHappy);
  if (bonus) {
    cheer(bonus);
    step('wonders', `Other: +${bonus} happy`);
  }
  // 5. Creed / Grand Playhouse
  if (c.noUnhappy || c.allContent) {
    calm(unhappy + 2 * angry);
    step('creed', c.noUnhappy ? 'Fundamentalism: no unhappy citizens' : 'Grand Playhouse: no unhappy citizens');
  }

  city.happy = happy;
  city.content = content;
  city.unhappy = unhappy;
  city.angry = angry;
  city.celebrating = !c.anarchy && govId !== 'anarchy' && isCelebrationMood(pop, happy, unhappy + angry);
  // CONTENT-CITY-REVOLT-TO-BARBARIANS (main #52): keep disorderTurns aligned with live mood so
  // only continuous disorder counts.
  if (!isInDisorder(city)) city.disorderTurns = 0;
}

/** Civ II celebration test: size ≥ 3, at least half the citizens happy, none unhappy (or angry). */
export function isCelebrationMood(size: number, happy: number, unhappy: number): boolean {
  return size >= 3 && happy * 2 >= size && unhappy === 0;
}

export function productionCost(id: string): number {
  const unit = UNIT_TYPES.find((u) => u.id === id);
  if (unit) return unit.cost;
  const b = BUILDINGS.find((x) => x.id === id);
  return b?.cost ?? 40;
}

/** Civ II growth caps: an Aqueduct beyond size 8, a Sewer System beyond 16. */
export const AQUEDUCT_CAP = 8;
export const SEWER_CAP = 16;

export function canGrow(city: City): boolean {
  if (city.size < AQUEDUCT_CAP) return true;
  if (city.size < SEWER_CAP) return city.buildings.includes('aqueduct');
  return city.buildings.includes('sewer');
}

/** The building a city needs to grow past its current size (null if it may grow). */
export function growthBlocker(city: City): 'aqueduct' | 'sewer' | null {
  if (canGrow(city)) return null;
  return city.size < SEWER_CAP ? 'aqueduct' : 'sewer';
}

/** Buildings that pay tithes instead of upkeep under Creed (Civ II Fundamentalism). */
export const TITHE_BUILDINGS = ['temple', 'colosseum', 'cathedral'];

/**
 * Per-turn gold upkeep for a city's improvements (palace/wonders are 0).
 * `freeOneGold` = Counting House of Plenty: 1-gold buildings cost nothing.
 * `civ`: Anarchy pays no upkeep; Creed pays none for temples/colosseums/cathedrals.
 */
export function cityBuildingMaintenance(city: City, freeOneGold = false, civ?: CivState): number {
  if (civ && civ.anarchyTurns > 0) return 0;
  const tithes = !!civ && !!activeGovernment(civ).tithes;
  let total = 0;
  for (const id of city.buildings) {
    const b = BUILDINGS.find((x) => x.id === id);
    if (!b) continue;
    if (freeOneGold && b.maintenance === 1) continue;
    if (tithes && TITHE_BUILDINGS.includes(id)) continue;
    total += b.maintenance;
  }
  return total;
}

/** Empire total building maintenance for a civ. */
export function civBuildingMaintenance(cities: City[], civId: number, civ?: CivState): number {
  const smith = wonderCity(cities, 'adam_smith');
  const free = !!smith && smith.civId === civId;
  return cities
    .filter((c) => c.civId === civId)
    .reduce((sum, c) => sum + cityBuildingMaintenance(c, free, civ), 0);
}

/** Gold for selling a building (Civ II: its full shield cost). */
export function sellBuildingRefund(buildingId: string): number {
  const b = BUILDINGS.find((x) => x.id === buildingId);
  if (!b) return 0;
  return b.cost;
}

/** Whether a building may be sold from the city screen. */
export function canSellBuilding(buildingId: string): boolean {
  const b = BUILDINGS.find((x) => x.id === buildingId);
  if (!b) return false;
  if (b.wonder) return false;
  if (b.id === 'palace' || b.coinage) return false;
  return true;
}
