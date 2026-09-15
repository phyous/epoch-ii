import type { City, Tile, CivState } from './types';
import type { GameMap } from './map';
import { TERRAIN_YIELD, BUILDINGS } from './types';

export interface CityYield {
  food: number;
  shields: number;
  trade: number;
  gold: number;
  science: number;
  corruption: number;
}

export function workedTiles(city: City, map: GameMap): Tile[] {
  const tiles: Tile[] = [];
  const needed = city.size + 1;
  const candidates: { t: Tile; score: number }[] = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
      const x = city.x + dx;
      const y = city.y + dy;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      const t = map.tiles[y]![x]!;
      const yld = TERRAIN_YIELD[t.terrain];
      let score = yld.food * 3 + yld.shields * 2 + yld.trade;
      if (t.river) score += 2;
      if (t.improvement === 'irrigation') score += 2;
      if (t.improvement === 'mine') score += 2;
      if (t.road) score += 1;
      candidates.push({ t, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  tiles.push(map.tiles[city.y]![city.x]!);
  for (let i = 0; i < Math.min(needed - 1, candidates.length); i++) {
    tiles.push(candidates[i]!.t);
  }
  return tiles;
}

export function calcCityYield(
  city: City,
  map: GameMap,
  civ: CivState,
  capitalDist: number
): CityYield {
  const tiles = workedTiles(city, map);
  let food = 0;
  let shields = 0;
  let trade = 0;

  for (const t of tiles) {
    const y = TERRAIN_YIELD[t.terrain];
    let f = y.food;
    let s = y.shields;
    let tr = y.trade;
    if (t.improvement === 'irrigation') f += 1;
    if (t.improvement === 'mine') s += 2;
    if (t.road) tr += 1;
    if (t.river && t.terrain !== 'river') tr += 1;
    food += f;
    shields += s;
    trade += tr;
  }

  food += 1;
  shields += 1;

  if (city.buildings.includes('factory')) shields = Math.floor(shields * 1.5);

  const corruption = Math.min(
    0.5,
    capitalDist * 0.03 * (city.buildings.includes('palace') ? 0 : 1)
  );
  const lost = Math.floor(trade * corruption);
  trade -= lost;

  const sciShare = civ.scienceRate / 10;
  let science = Math.floor(trade * sciShare);
  let gold = trade - science;

  if (city.buildings.includes('marketplace')) gold = Math.floor(gold * 1.5);
  if (city.buildings.includes('library')) science = Math.floor(science * 1.5);
  if (city.buildings.includes('university')) science = Math.floor(science * 1.5);

  const eaten = city.size * 2;
  food -= eaten;

  return { food, shields, trade, gold, science, corruption: lost };
}

export function foodNeeded(city: City): number {
  const base = city.size * 10 + 20;
  if (city.buildings.includes('granary')) return Math.floor(base / 2);
  return base;
}

export function updateHappiness(city: City, luxRate: number, hasOracle: boolean): void {
  const pop = city.size;
  let happy = Math.floor(luxRate / 3) + (hasOracle ? 2 : 0);
  let unhappy = Math.max(0, pop - 2);
  if (city.buildings.includes('temple')) unhappy = Math.max(0, unhappy - 1);
  happy = Math.min(pop, happy);
  const content = Math.max(0, pop - happy - unhappy);
  city.happy = happy;
  city.content = content;
  city.unhappy = unhappy;
  city.celebrating = happy > unhappy && happy > 0;
}

export function productionCost(id: string): number {
  const u = BUILDINGS.find((b) => b.id === id);
  if (u) return u.cost;
  return 40;
}
