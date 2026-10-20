import type { City, TradeRoute, Unit, Tile } from './types';
import { UNIT_TYPES, activeSpecial } from './types';
import type { GameMap } from './map';
import { tileAt, cheb, type GeoMap } from './geo';
/** Callers without a map measure flat. */
const FLAT: GeoMap = { width: 1e9, height: 1e9 };

/**
 * Civ II trade (routes, caravans, commodities).
 *
 * - A Caravan/Freight entering a city at least MIN_ROUTE_DISTANCE tiles from its home
 *   city (any distance if foreign) may open a permanent route. Each route adds trade
 *   to BOTH cities every turn; a city holds at most MAX_ROUTES routes (incoming and
 *   outgoing). A new route replaces the weakest one when it is worth more.
 * - Every city supplies 3 and demands 3 of 16 commodities (from the terrain it works).
 *   A trade unit carries its home city's supply; delivering a demanded commodity
 *   multiplies the one-time delivery bonus by that commodity's price.
 * - "Enter marketplace" sells the cargo for the one-time bonus without opening a route.
 * - Routes to a captured or destroyed city are cancelled (pruneBrokenRoutes / dropRoutesTo).
 */

export const MAX_ROUTES = 3;
/** Domestic routes need this many tiles between the cities (Civ II: about 10). */
export const MIN_ROUTE_DISTANCE = 10;

export interface Commodity {
  id: string;
  name: string;
  /** Demand multiplier on the delivery bonus (Civ II 2.0–4.0). */
  mult: number;
}

/** The 16 Civ II commodities. */
export const COMMODITIES: Commodity[] = [
  { id: 'hides', name: 'Hides', mult: 2 },
  { id: 'wool', name: 'Wool', mult: 2 },
  { id: 'beads', name: 'Beads', mult: 2 },
  { id: 'cloth', name: 'Cloth', mult: 2.5 },
  { id: 'salt', name: 'Salt', mult: 2.5 },
  { id: 'coal', name: 'Coal', mult: 2.5 },
  { id: 'copper', name: 'Copper', mult: 3 },
  { id: 'dye', name: 'Dye', mult: 3 },
  { id: 'wine', name: 'Wine', mult: 3 },
  { id: 'silk', name: 'Silk', mult: 3 },
  { id: 'silver', name: 'Silver', mult: 3.5 },
  { id: 'spice', name: 'Spice', mult: 3.5 },
  { id: 'gems', name: 'Gems', mult: 3.5 },
  { id: 'gold', name: 'Gold', mult: 4 },
  { id: 'oil', name: 'Oil', mult: 4 },
  { id: 'uranium', name: 'Uranium', mult: 4 },
];

/**
 * TRADE-ANACHRONISTIC-GOODS (b176-8): goods a report names only once the player can know of
 * them (Oil at AD381 read as a leak). Caravan delivery itself is unchanged.
 */
export const COMMODITY_TECH: Partial<Record<string, string>> = { oil: 'refining', uranium: 'atomic_theory' };

/** Whether this civ knows of a commodity (for reports). */
export function commodityKnown(techs: readonly string[], id: string): boolean {
  const t = COMMODITY_TECH[id];
  return !t || techs.includes(t);
}

export function commodityName(id: string | null | undefined): string {
  return COMMODITIES.find((c) => c.id === id)?.name ?? 'Hides';
}

/** What each terrain / special contributes to a city's commodity supply. */
const TERRAIN_GOODS: Record<string, string[]> = {
  grassland: ['wool', 'cloth'],
  plains: ['hides', 'cloth'],
  forest: ['hides', 'dye', 'silk'],
  hills: ['wool', 'copper', 'wine'],
  mountains: ['copper', 'silver', 'gold'],
  desert: ['salt', 'oil'],
  swamp: ['dye', 'spice'],
  tundra: ['hides'],
  glacier: ['oil', 'uranium'],
  jungle: ['gems', 'spice', 'dye'],
  ocean: ['beads', 'salt'],
  river: ['cloth', 'beads'],
};
const SPECIAL_GOODS: Record<string, string> = {
  cattle: 'hides', flax: 'cloth', wheat: 'cloth', bison: 'hides', pheasant: 'hides', silk: 'silk',
  coal: 'coal', wine: 'wine', gold: 'gold', iron: 'copper', oasis: 'salt', oil: 'oil', peat: 'coal',
  spice: 'spice', game: 'hides', furs: 'hides', ivory: 'beads', gems: 'gems', fruit: 'dye',
  fish: 'beads', whales: 'oil',
};

function radiusTiles(city: City, map: GameMap | null | undefined): Tile[] {
  const out: Tile[] = [];
  if (!map) return out;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
      const t = tileAt(map, city.x + dx, city.y + dy);
      if (t) out.push(t);
    }
  }
  return out;
}

function goodsScores(city: City, map: GameMap | null | undefined): Map<string, number> {
  const score = new Map<string, number>(COMMODITIES.map((c) => [c.id, 0]));
  for (const t of radiusTiles(city, map)) {
    for (const g of TERRAIN_GOODS[t.terrain] ?? []) score.set(g, (score.get(g) ?? 0) + 1);
    const sp = activeSpecial(t);
    if (sp && SPECIAL_GOODS[sp.id]) score.set(SPECIAL_GOODS[sp.id]!, (score.get(SPECIAL_GOODS[sp.id]!) ?? 0) + 4);
  }
  return score;
}

/** Three commodities the city supplies (most abundant in its radius; Hides if none). */
export function citySupplies(city: City, map: GameMap | null | undefined): string[] {
  const score = goodsScores(city, map);
  const ranked = COMMODITIES.map((c, i) => ({ id: c.id, s: score.get(c.id) ?? 0, i }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.id);
  const out = ranked.slice(0, 3);
  for (const fill of ['hides', 'wool', 'beads']) if (out.length < 3 && !out.includes(fill)) out.push(fill);
  return out;
}

/** Three commodities the city demands (scarce locally, varied per city). */
export function cityDemands(city: City, map: GameMap | null | undefined): string[] {
  const supplies = new Set(citySupplies(city, map));
  const score = goodsScores(city, map);
  const rot = ((city.id * 7 + city.x * 3 + city.y) % COMMODITIES.length + COMMODITIES.length) % COMMODITIES.length;
  return COMMODITIES.map((c, i) => ({ id: c.id, s: score.get(c.id) ?? 0, k: (i - rot + COMMODITIES.length) % COMMODITIES.length, m: c.mult }))
    .filter((x) => !supplies.has(x.id))
    .sort((a, b) => a.s - b.s || a.k - b.k)
    .slice(0, 3)
    .map((x) => x.id);
}

/** Cargo a new trade unit built in `home` carries (one of its supplies). */
export function cargoFor(home: City, map: GameMap | null | undefined, unitId = 0): string {
  const s = citySupplies(home, map);
  return s[Math.abs(unitId) % s.length] ?? 'hides';
}

/** Demand multiplier when `dest` receives `commodity` (1 if not demanded). */
export function demandMultiplier(dest: City, map: GameMap | null | undefined, commodity: string | null | undefined): number {
  if (!commodity) return 1;
  if (!cityDemands(dest, map).includes(commodity)) return 1;
  return COMMODITIES.find((c) => c.id === commodity)?.mult ?? 1;
}

/** Civ II tile distance (king moves). */
export function tradeDistance(a: City, b: City, geo: GeoMap = FLAT): number {
  return cheb(geo, a.x, a.y, b.x, b.y);
}

function routesArray(city: City): TradeRoute[] {
  if (!Array.isArray(city.tradeRoutes)) {
    try {
      city.tradeRoutes = [];
    } catch {
      /* non-writable */
    }
    if (!Array.isArray(city.tradeRoutes)) {
      try {
        Object.defineProperty(city, 'tradeRoutes', { value: [], writable: true, enumerable: true, configurable: true });
      } catch {
        /* ignore */
      }
    }
  }
  return Array.isArray(city.tradeRoutes) ? city.tradeRoutes : [];
}

/** All routes touching `city`: its own (outgoing) and those other cities opened to it. */
export function routesOf(city: City, cities: City[]): { route: TradeRoute; partnerId: number; owner: City }[] {
  const out: { route: TradeRoute; partnerId: number; owner: City }[] = [];
  for (const r of routesArray(city)) out.push({ route: r, partnerId: r.toCityId, owner: city });
  for (const c of cities) {
    if (c.id === city.id) continue;
    for (const r of routesArray(c)) if (r.toCityId === city.id) out.push({ route: r, partnerId: c.id, owner: c });
  }
  return out;
}

/** Unique routes that touch any of `ours` (outgoing we opened or foreign caravans into us). */
export function uniqueRoutesTouching(
  ours: City[],
  cities: City[]
): { route: TradeRoute; partnerId: number; owner: City; city: City }[] {
  const seen = new Set<string>();
  const out: { route: TradeRoute; partnerId: number; owner: City; city: City }[] = [];
  for (const city of ours) {
    for (const r of routesOf(city, cities)) {
      const key = `${r.owner.id}->${r.route.toCityId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...r, city });
    }
  }
  return out;
}

/** Per-turn trade each end of a route earns (Civ II: (tradeA + tradeB + 4) / 8, foreign ×2). */
export function routeTradeValue(a: City, b: City, tradeA: number, tradeB: number): number {
  let v = Math.floor((Math.max(0, tradeA) + Math.max(0, tradeB) + 4) / 8);
  if (a.civId !== b.civId) v *= 2;
  return Math.max(1, v);
}

export interface RoutePlan {
  ok: boolean;
  reason: string;
  /** Existing routes the new one would replace (full cities), weakest first. */
  replace: { route: TradeRoute; owner: City }[];
}

/**
 * Can a route open from `from` to `to`? `valueOf(a, b)` is the per-turn route trade
 * (for replacing the weakest route when a city is full). Without `cities`, only the
 * outgoing routes of `from` are counted (legacy callers).
 */
export function planRoute(
  from: City,
  to: City,
  cities: City[] = [],
  valueOf?: (a: City, b: City) => number,
  geo: GeoMap = FLAT
): RoutePlan {
  const no = (reason: string): RoutePlan => ({ ok: false, reason, replace: [] });
  if (from.id === to.id) return no('Pick a different city.');
  const all = cities.length ? cities : [from, to];
  const fromRoutes = routesOf(from, all);
  if (fromRoutes.some((r) => r.partnerId === to.id)) return no('Route already exists.');
  if (from.civId === to.civId && tradeDistance(from, to, geo) < MIN_ROUTE_DISTANCE) {
    return no(`Destination too close (domestic routes need ${MIN_ROUTE_DISTANCE}+ tiles).`);
  }
  const value = valueOf ? valueOf(from, to) : 0;
  const replace: { route: TradeRoute; owner: City }[] = [];
  for (const [end, list] of [[from, fromRoutes], [to, routesOf(to, all)]] as const) {
    if (list.length < MAX_ROUTES) continue;
    if (!valueOf) return no(`${end.name} already has ${MAX_ROUTES} routes.`);
    const byId = new Map(all.map((c) => [c.id, c]));
    const weakest = list
      .map((r) => ({ ...r, v: byId.get(r.partnerId) ? valueOf(end, byId.get(r.partnerId)!) : 0 }))
      .sort((a, b) => a.v - b.v || a.partnerId - b.partnerId)[0]!;
    if (weakest.v >= value) return no(`${end.name} already has ${MAX_ROUTES} better routes.`);
    replace.push({ route: weakest.route, owner: weakest.owner });
  }
  return { ok: true, reason: '', replace };
}

/** Legacy string form of planRoute (null = allowed). */
export function canEstablishRoute(from: City, to: City, cities: City[] = [], valueOf?: (a: City, b: City) => number, geo: GeoMap = FLAT): string | null {
  const p = planRoute(from, to, cities, valueOf, geo);
  return p.ok ? null : p.reason;
}

export function establishRoute(
  from: City,
  to: City,
  turn: number,
  caravan: Unit,
  cities: City[] = [],
  valueOf?: (a: City, b: City) => number,
  geo: GeoMap = FLAT
): TradeRoute | null {
  const plan = planRoute(from, to, cities, valueOf, geo);
  if (!plan.ok) return null;
  const ut = UNIT_TYPES.find((u) => u.id === caravan.typeId);
  if (!ut?.caravan) return null;
  for (const r of plan.replace) r.owner.tradeRoutes = routesArray(r.owner).filter((x) => x !== r.route);
  const route: TradeRoute = {
    fromCityId: from.id,
    toCityId: to.id,
    establishedTurn: turn,
    ...(caravan.commodity ? { commodity: caravan.commodity } : {}),
  };
  routesArray(from).push(route);
  return route;
}

/**
 * Per-turn trade from every route touching `city` (both ends earn it). `valueOf`
 * supplies the Civ II value; the fallback (no game rules registered) uses distance.
 */
export function tradeRouteBonus(city: City, cities: City[], valueOf?: (a: City, b: City) => number): number {
  let bonus = 0;
  const byId = new Map(cities.map((c) => [c.id, c]));
  for (const r of routesOf(city, cities)) {
    const other = byId.get(r.partnerId);
    if (!other) continue;
    if (valueOf) bonus += valueOf(city, other);
    else {
      const foreign = other.civId !== city.civId ? 2 : 1;
      bonus += Math.max(1, Math.floor((1 + tradeDistance(city, other) * 0.1) * foreign));
    }
  }
  return bonus;
}

/** Remove routes whose partner city no longer exists. */
export function pruneBrokenRoutes(cities: City[]): void {
  const ids = new Set(cities.map((c) => c.id));
  for (const c of cities) {
    c.tradeRoutes = routesArray(c).filter((r) => ids.has(r.toCityId));
  }
}

/** Cancel every route touching `city` (Civ II: capture / destruction ends them). */
export function dropRoutesTo(city: City, cities: City[]): void {
  city.tradeRoutes = [];
  for (const c of cities) {
    if (c.id === city.id) continue;
    const before = routesArray(c);
    if (before.some((r) => r.toCityId === city.id)) c.tradeRoutes = before.filter((r) => r.toCityId !== city.id);
  }
}
