import type { City, CivState, Tile, Unit } from './types';
import type { GameMap } from './map';
import { isLand } from './map';
import type { RNG } from './rng';
import { UNIT_TYPES } from './types';
import {
  techPollutionFactor,
  techCleanPower,
  techSuperRecycling,
} from './techBonuses';

export function cityPollutionPoints(city: City, civ?: CivState, opts?: { verdant?: boolean }): number {
  let p = 0;
  // Mass Transit removes population pollution (Civ II).
  if (city.size >= 8 && !city.buildings.includes('mass_transit')) p += city.size - 7;
  // Chemistry: cleaner industrial processes (factories 2 → 1 pollution).
  if (city.buildings.includes('factory')) p += civ && civ.techs.includes('chemistry') ? 1 : 2;
  if (city.buildings.includes('power_plant') && !(civ && techCleanPower(civ))) p += 3;
  if (city.buildings.includes('ironworks')) p += 1;
  if (city.buildings.includes('recycling')) {
    if (civ && techSuperRecycling(civ)) p = 0;
    else p = Math.floor(p / 2);
  }
  if (civ) p = Math.floor(p * techPollutionFactor(civ));
  if (opts?.verdant) p = Math.floor(p / 2);
  city.pollutionLocal = p;
  return p;
}

export function placePollution(
  city: City,
  map: GameMap,
  rng: RNG,
  civ?: CivState,
  opts?: { verdant?: boolean }
): Tile | null {
  const pts = cityPollutionPoints(city, civ, opts);
  if (pts < 3) return null;
  if (!rng.chance(Math.min(0.6, pts * 0.08))) return null;

  const candidates: Tile[] = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = city.x + dx;
      const y = city.y + dy;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      const t = map.tiles[y]![x]!;
      if (!isLand(t) || t.pollution) continue;
      candidates.push(t);
    }
  }
  if (!candidates.length) return null;
  const tile = rng.pick(candidates);
  tile.pollution = true;
  return tile;
}

export function countGlobalPollution(map: GameMap): number {
  let n = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (map.tiles[y]![x]!.pollution) n++;
    }
  }
  return n;
}

/** Lite global warming: polluted tiles may flip terrain. */
export function tickGlobalWarming(map: GameMap, rng: RNG): string[] {
  const msgs: string[] = [];
  const total = countGlobalPollution(map);
  const threshold = Math.max(6, Math.floor((map.width * map.height) / 80));
  if (total < threshold) return msgs;

  const flips = Math.min(3, Math.floor(total / threshold));
  for (let i = 0; i < flips; i++) {
    if (!rng.chance(0.4)) continue;
    const x = rng.int(map.width);
    const y = rng.int(map.height);
    const t = map.tiles[y]![x]!;
    if (!isLand(t)) continue;
    if (t.terrain === 'grassland' || t.terrain === 'plains' || t.terrain === 'forest') {
      t.terrain = 'desert';
      t.improvement = null;
      msgs.push('Climate stress: fertile land turned to desert.');
    } else if (t.terrain === 'swamp' || t.terrain === 'desert') {
      // rising seas near coasts
      let nearOcean = false;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const n = map.tiles[y + dy]?.[x + dx];
        if (n?.terrain === 'ocean') nearOcean = true;
      }
      if (nearOcean) {
        t.terrain = 'ocean';
        t.pollution = false;
        t.road = false;
        t.improvement = null;
        msgs.push('Climate stress: coastal land claimed by the sea.');
      }
    }
  }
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
  rng: RNG
): string[] {
  const msgs: string[] = [];
  const verdantCity = cities.find((c) => c.buildings.includes('verdant'));
  const verdant = !!verdantCity && verdantCity.civId === civ.id;
  for (const city of cities.filter((c) => c.civId === civ.id)) {
    const tile = placePollution(city, map, rng, civ, { verdant });
    if (tile) {
      msgs.push(`Pollution near ${city.name}.`);
    }
  }
  return msgs;
}
