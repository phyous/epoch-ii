import type { City, CivState, Tile, Unit } from './types';
import type { GameMap } from './map';
import { isLand } from './map';
import type { RNG } from './rng';
import { UNIT_TYPES } from './types';
import { techPollutionFactor } from './techBonuses';
import { tileAt, wrapX } from './geo';
import { plural } from './plural';

/** Shields a city may produce before industry pollutes (Civ II: 20). */
export const POLLUTION_SHIELD_THRESHOLD = 20;

/** Advances that make each citizen pollute more (Civ II industrial population pollution). */
const POP_POLLUTION_TECHS = ['industrialization', 'automobile', 'mass_production', 'plastics'];

export interface PollutionBreakdown {
  /** From shield production above POLLUTION_SHIELD_THRESHOLD (after cleaners). */
  industry: number;
  /** From population once industrial (0 with Mass Transit). */
  population: number;
  /** Chance in percent that a tile near the city is polluted this turn. */
  total: number;
}

/**
 * Civ II pollution: industrial pollution = shields over 20, population pollution
 * = size × industrial advances / 4 (none before Industrialization; Mass Transit
 * removes it). A Hydro or Nuclear Plant (or the Great Turbine Dam's grid) halves the
 * industrial part, a Solar Plant removes it, and a Recycling Center cuts it to a third.
 * Environmentalism and the Verdant Accord halve the total. The total is the per-turn %
 * chance of polluting a nearby tile.
 * `shields` is the city's shield production this turn (see Game.processCity).
 */
export function cityPollution(
  city: City,
  shields: number,
  civ?: CivState,
  opts?: { verdant?: boolean; cleanPower?: boolean }
): PollutionBreakdown {
  const has = (b: string) => city.buildings.includes(b);
  let industry = Math.max(0, Math.floor(shields) - POLLUTION_SHIELD_THRESHOLD);
  if (has('solar_plant')) industry = 0;
  else if (has('hydro_plant') || has('nuclear_plant') || (opts?.cleanPower && !has('power_plant'))) {
    industry = Math.floor(industry / 2);
  }
  if (has('recycling')) industry = Math.floor(industry / 3);
  let population = 0;
  if (civ && !has('mass_transit')) {
    const level = POP_POLLUTION_TECHS.filter((t) => civ.techs.includes(t)).length;
    population = Math.floor((city.size * level) / 4);
  }
  let total = industry + population;
  if (civ) total = Math.floor(total * techPollutionFactor(civ));
  if (opts?.verdant) total = Math.floor(total / 2);
  return { industry, population, total: Math.min(100, total) };
}

/** Pollution chance (%) for the city; also stored on `city.pollutionLocal`. */
export function cityPollutionPoints(
  city: City,
  civ?: CivState,
  opts?: { verdant?: boolean; shields?: number; cleanPower?: boolean }
): number {
  const p = cityPollution(city, opts?.shields ?? 0, civ, opts).total;
  city.pollutionLocal = p;
  return p;
}

export function placePollution(
  city: City,
  map: GameMap,
  rng: RNG,
  civ?: CivState,
  opts?: { verdant?: boolean; shields?: number; cleanPower?: boolean }
): Tile | null {
  const pts = cityPollutionPoints(city, civ, opts);
  if (pts <= 0) return null;
  if (!rng.chance(pts / 100)) return null;

  const candidates: Tile[] = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = wrapX(map, city.x + dx);
      const y = city.y + dy;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      const t = tileAt(map, x, y)!;
      if (!isLand(t) || t.pollution) continue;
      candidates.push(t);
    }
  }
  if (!candidates.length) return null;
  const tile = rng.pick(candidates);
  tile.pollution = true;
  return tile;
}

/** Polluted tiles inside the 21-tile work radius of a civ's cities — "your" pollution (Civ II score). */
export function countCivPollution(map: GameMap, cities: City[], civId: number): number {
  const seen = new Set<number>();
  for (const c of cities) {
    if (c.civId !== civId) continue;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        // POLLUTION-COUNT-UNCLEAR (b216): the 21-tile city radius, without the 5×5 corners.
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
        const x = wrapX(map, c.x + dx);
        const y = c.y + dy;
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
        if (tileAt(map, x, y)!.pollution) seen.add(y * map.width + x);
      }
    }
  }
  return seen.size;
}

export function countGlobalPollution(map: GameMap): number {
  let n = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (tileAt(map, x, y)!.pollution) n++;
    }
  }
  return n;
}

/** Persistent global-warming accumulator (Civ II's "sun" gauge). */
export interface WarmingState {
  pressure: number;
  events: number;
}

/**
 * Global warming (Civ II): pollution beyond a safe level (≈3% of land tiles) builds up
 * pressure each turn (limit ≈ 2.5 × land tiles, so ~10% polluted land takes ~35 turns); when it passes the limit a warming event hits — a few percent of
 * fertile land turns to desert / swamp and some low coast floods — and the gauge
 * resets. Rare, late-game, and a warning comes first. Returns log lines.
 */
/** Warming risk 0..1 for the HUD sun gauge (pressure over its limit). */
export function warmingRisk(map: GameMap, state?: WarmingState | null): number {
  if (!state) return 0;
  let land = 0;
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (isLand(tileAt(map, x, y)!)) land++;
  const limit = Math.max(400, land * 2.5);
  return Math.max(0, Math.min(1, state.pressure / limit));
}

/**
 * `solarPlants`: Solar Plants in the world (Civ II: each lowers the warming risk) —
 * every plant absorbs one polluted tile's worth of pressure per turn.
 */
/** What one tickGlobalWarming call did (WARMING-EVENT-INVISIBLE: the UI's climate card). */
export interface WarmingReport {
  /** The 60% "climate scientists warn" line fired this tick. */
  warned?: boolean;
  /** Global warming struck this tick. */
  struck?: boolean;
  polluted?: number;
  desert?: number;
  flooded?: number;
  /** Tiles the event changed (`before`: the tile's improvement, road and rail before it; `flooded`: sank). */
  tiles?: { x: number; y: number; before?: LandAssets; flooded?: boolean }[];
}

/** PILLAGE-MISATTRIBUTION: what a tile carried before a change (for the turn report's cause). */
export interface LandAssets {
  imp: string | null;
  road: boolean;
  rail: boolean;
}

export function landAssets(t: { improvement: string | null; road: boolean; rail: boolean }): LandAssets {
  return { imp: t.improvement ?? null, road: !!t.road, rail: !!t.rail };
}

export function tickGlobalWarming(map: GameMap, rng: RNG, state?: WarmingState, solarPlants = 0, report?: WarmingReport): string[] {
  const msgs: string[] = [];
  const st = state ?? { pressure: 0, events: 0 };
  let land = 0;
  let total = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const t = tileAt(map, x, y)!;
      if (!isLand(t)) continue;
      land++;
      // Pollution and nuclear fallout both feed climate change.
      if (t.pollution || (t as Tile & { fallout?: boolean }).fallout) total++;
    }
  }
  const safe = Math.max(6, Math.floor(land * 0.03));
  const excess = total - safe - Math.max(0, solarPlants);
  if (excess <= 0) {
    st.pressure = Math.max(0, st.pressure - 1);
    return msgs;
  }
  const before = st.pressure;
  st.pressure += excess;
  const limit = Math.max(400, land * 2.5);
  if (before < limit * 0.6 && st.pressure >= limit * 0.6) {
    msgs.push(`Climate scientists warn of global warming: ${plural(total, 'polluted tile')}. Clean them up!`);
    if (report) {
      report.warned = true;
      report.polluted = total;
    }
  }
  if (st.pressure < limit) return msgs;
  st.pressure = 0;
  st.events++;
  const flips = Math.max(2, Math.round(land * 0.03));
  if (report) report.tiles = [];
  let desert = 0;
  let flooded = 0;
  for (let i = 0; i < flips * 4 && desert + flooded < flips; i++) {
    const x = rng.int(map.width);
    const y = rng.int(map.height);
    const t = tileAt(map, x, y)!;
    if (!isLand(t)) continue;
    if (t.terrain === 'grassland' || t.terrain === 'plains' || t.terrain === 'forest') {
      const before = landAssets(t);
      t.terrain = rng.chance(0.7) ? 'desert' : 'swamp';
      t.improvement = null;
      desert++;
      report?.tiles?.push({ x, y, before });
    } else if (t.terrain === 'swamp' || t.terrain === 'desert') {
      let nearOcean = false;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const n = tileAt(map, x + dx, y + dy);
        if (n?.terrain === 'ocean') nearOcean = true;
      }
      if (nearOcean) {
        const before = landAssets(t);
        t.terrain = 'ocean';
        t.pollution = false;
        t.road = false;
        t.rail = false;
        t.improvement = null;
        flooded++;
        report?.tiles?.push({ x, y, before, flooded: true });
      }
    }
  }
  if (report) Object.assign(report, { struck: true, polluted: total, desert, flooded });
  // b227 #6: only what happened ("0 coastal tiles flooded" was noise).
  const what = [desert ? `${plural(desert, 'fertile tile')} turned to desert or swamp` : '', flooded ? `${plural(flooded, 'coastal tile')} flooded` : ''].filter(Boolean);
  msgs.push(what.length ? `Global warming! ${what.join(' and ')}.` : 'Global warming struck, but no land changed this time.');
  return msgs;
}

export function cleanPollution(unit: Unit, tile: Tile): boolean {
  const ut = UNIT_TYPES.find((u) => u.id === unit.typeId);
  if (!ut?.settler) return false;
  if (!tile.pollution) return false;
  tile.pollution = false;
  unit.movesLeft = 0;
  return true;
}

export function pollutionPenalty(tile: Tile): { food: number; shields: number } {
  if (!tile.pollution) return { food: 0, shields: 0 };
  return { food: -1, shields: -1 };
}

export function tickPollutionForCiv(
  cities: City[],
  civ: CivState,
  map: GameMap,
  rng: RNG,
  shieldsOf: (c: City) => number = () => 0,
  cleanPowerOf: (c: City) => boolean = () => false
): string[] {
  const msgs: string[] = [];
  const verdantCity = cities.find((c) => c.buildings.includes('verdant'));
  const verdant = !!verdantCity && verdantCity.civId === civ.id;
  for (const city of cities.filter((c) => c.civId === civ.id)) {
    const tile = placePollution(city, map, rng, civ, { verdant, shields: shieldsOf(city), cleanPower: cleanPowerOf(city) });
    if (tile) {
      msgs.push(`Pollution near ${city.name}.`);
    }
  }
  return msgs;
}
