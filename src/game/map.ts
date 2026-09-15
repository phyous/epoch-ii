import type { Tile, Terrain, MapSize } from './types';
import { MAP_DIMS, TERRAIN_YIELD } from './types';
import type { RNG } from './rng';

export interface GameMap {
  width: number;
  height: number;
  tiles: Tile[][];
}

export function createMap(size: MapSize, rng: RNG, civCount: number): GameMap {
  const { w, h } = MAP_DIMS[size];
  const tiles: Tile[][] = [];

  // Height noise
  const elev: number[][] = [];
  const moist: number[][] = [];
  for (let y = 0; y < h; y++) {
    elev[y] = [];
    moist[y] = [];
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const ny = y / h;
      // multi-octave value noise via RNG lattice
      let e = 0;
      let amp = 1;
      let freq = 1;
      let norm = 0;
      for (let o = 0; o < 4; o++) {
        e += amp * valueNoise(x * freq * 0.12, y * freq * 0.12, rng, 100 + o);
        norm += amp;
        amp *= 0.5;
        freq *= 2;
      }
      e /= norm;
      // island falloff
      const dx = (nx - 0.5) * 2;
      const dy = (ny - 0.5) * 2;
      const dist = Math.sqrt(dx * dx + dy * dy);
      e = e * 0.7 + 0.3 * (1 - Math.pow(Math.min(1, dist * 1.1), 2));
      elev[y]![x] = e;
      moist[y]![x] = valueNoise(x * 0.15 + 50, y * 0.15 + 50, rng, 200);
    }
  }

  for (let y = 0; y < h; y++) {
    tiles[y] = [];
    for (let x = 0; x < w; x++) {
      const e = elev[y]![x]!;
      const m = moist[y]![x]!;
      let terrain: Terrain;
      if (e < 0.32) terrain = 'ocean';
      else if (e > 0.78) terrain = 'mountains';
      else if (e > 0.65) terrain = 'hills';
      else if (m < 0.25 && e < 0.55) terrain = 'desert';
      else if (m > 0.75 && e < 0.5) terrain = 'swamp';
      else if (m > 0.55) terrain = 'forest';
      else if (m > 0.4) terrain = 'grassland';
      else terrain = 'plains';

      tiles[y]![x] = {
        x,
        y,
        terrain,
        river: false,
        improvement: null,
        road: false,
        pollution: false,
        visible: Array(civCount).fill(false),
        explored: Array(civCount).fill(false),
      };
    }
  }

  // Rivers
  const riverCount = Math.max(2, Math.floor((w * h) / 200));
  for (let r = 0; r < riverCount; r++) {
    let x = rng.int(w);
    let y = rng.int(h);
    let tries = 0;
    while (elev[y]![x]! < 0.55 && tries++ < 50) {
      x = rng.int(w);
      y = rng.int(h);
    }
    for (let step = 0; step < w; step++) {
      const t = tiles[y]![x]!;
      if (t.terrain === 'ocean') break;
      t.river = true;
      if (t.terrain !== 'mountains' && t.terrain !== 'hills') t.terrain = 'river';
      // flow downhill
      let bestX = x;
      let bestY = y;
      let bestE = elev[y]![x]!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (elev[ny]![nx]! < bestE) {
          bestE = elev[ny]![nx]!;
          bestX = nx;
          bestY = ny;
        }
      }
      if (bestX === x && bestY === y) break;
      x = bestX;
      y = bestY;
    }
  }

  return { width: w, height: h, tiles };
}

function valueNoise(x: number, y: number, rng: RNG, salt: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const v00 = hash2(x0, y0, salt);
  const v10 = hash2(x0 + 1, y0, salt);
  const v01 = hash2(x0, y0 + 1, salt);
  const v11 = hash2(x0 + 1, y0 + 1, salt);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = v00 + (v10 - v00) * sx;
  const b = v01 + (v11 - v01) * sx;
  return a + (b - a) * sy;
}

function hash2(x: number, y: number, salt: number): number {
  let n = (x * 374761393 + y * 668265263 + salt * 1274126177) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function isLand(t: Tile): boolean {
  return t.terrain !== 'ocean' && TERRAIN_YIELD[t.terrain].moveCost < 99;
}

export function revealAround(
  map: GameMap,
  civId: number,
  cx: number,
  cy: number,
  radius: number
): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius + 1) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      const t = map.tiles[y]![x]!;
      t.visible[civId] = true;
      t.explored[civId] = true;
    }
  }
}

export function clearVisibility(map: GameMap, civId: number): void {
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      map.tiles[y]![x]!.visible[civId] = false;
    }
  }
}

export function findStartPositions(
  map: GameMap,
  count: number,
  rng: RNG
): { x: number; y: number }[] {
  const candidates: { x: number; y: number; score: number }[] = [];
  for (let y = 2; y < map.height - 2; y++) {
    for (let x = 2; x < map.width - 2; x++) {
      const t = map.tiles[y]![x]!;
      if (!isLand(t)) continue;
      if (t.terrain === 'mountains' || t.terrain === 'desert' || t.terrain === 'swamp')
        continue;
      let score = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const n = map.tiles[y + dy]?.[x + dx];
          if (!n) continue;
          if (n.terrain === 'grassland' || n.terrain === 'river') score += 3;
          else if (n.terrain === 'plains' || n.terrain === 'forest') score += 2;
          else if (n.terrain === 'hills') score += 1;
          else if (n.terrain === 'ocean') score += 1;
        }
      }
      candidates.push({ x, y, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const starts: { x: number; y: number }[] = [];
  const minDist = Math.max(4, Math.floor(Math.min(map.width, map.height) / (count + 1)));
  for (const c of candidates) {
    if (starts.every((s) => Math.hypot(s.x - c.x, s.y - c.y) >= minDist)) {
      starts.push({ x: c.x, y: c.y });
      if (starts.length >= count) break;
    }
  }
  while (starts.length < count) {
    starts.push({
      x: rng.intRange(2, map.width - 3),
      y: rng.intRange(2, map.height - 3),
    });
  }
  return starts;
}

export function isOcean(t: Tile): boolean {
  return t.terrain === 'ocean';
}

export function isCoastal(map: GameMap, x: number, y: number): boolean {
  if (!isLand(map.tiles[y]![x]!)) return false;
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    const n = map.tiles[y + dy]?.[x + dx];
    if (n && isOcean(n)) return true;
  }
  return false;
}
