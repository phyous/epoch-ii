/**
 * City View layout (A4 CSC-16 / PRES-09): where each house, improvement and wonder of a
 * city stands on the little isometric diorama drawn by src/ui/cityViewArt.ts.
 *
 * Pure and deterministic: the same city (id, name, size, buildings, surroundings) always
 * gives the same town. No DOM, no Math.random, so scripts/sim/gaps2-cityview-check.ts can
 * test it under tsx.
 *
 * Grid: N×N cells (2:1 iso, 20×10 px each). The town is a square of radius `townR` around
 * the centre cell, which grows with city size; the rest is countryside. Two roads cross at
 * the centre plaza. A coastal city loses one edge band to the sea; a river runs across.
 */
import { BUILDINGS } from '../game/types';
import type { CityStyle } from '../game/cityStyle';

export const CV_N = 15;
export const CV_C = 7;

export type WaterSide = 'n' | 'e' | 's' | 'w';
export type Ground = 'grass' | 'field' | 'forest' | 'hill' | 'water' | 'road' | 'plaza' | 'river' | 'bridge' | 'town' | 'sand';
export type Biome = 'grass' | 'plains' | 'desert' | 'tundra' | 'jungle' | 'swamp';

export interface CityViewInput {
  cityId: number;
  name: string;
  size: number;
  buildings: string[];
  style: CityStyle;
  /** Side of the grid that is sea (coastal cities), else null. */
  water: WaterSide | null;
  river: boolean;
  biome: Biome;
  /** City on hills (raised slab, mounds) and mountains nearby (a ridge behind). */
  hills: boolean;
  mountains: boolean;
  /** Share of forest around the city, 0..1. */
  forest: number;
}

export interface CvObject {
  /** Building id ('house', 'tree', 'field' … for scenery). */
  id: string;
  name: string;
  kind: 'wonder' | 'improvement' | 'house' | 'scenery';
  gx: number;
  gy: number;
  w: number;
  h: number;
  /** Deterministic per-object variation 0..1. */
  v: number;
  /** Houses: may be drawn as a tall block (nothing named stands just behind it). */
  tall?: boolean;
  /** Houses: keep it low (a named building stands right behind it). */
  low?: boolean;
}

export interface CityViewLayout {
  n: number;
  townR: number;
  walls: boolean;
  ground: Ground[][];
  objects: CvObject[];
  /** Named buildings that could not be placed (should stay empty). */
  unplaced: string[];
  seed: number;
}

/** mulberry32 — a tiny seeded PRNG (cosmetic only). */
export function cvRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cvSeed(cityId: number, name: string): number {
  let h = 2166136261 ^ (cityId * 2654435761);
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

const NAME = new Map(BUILDINGS.map((b) => [b.id, b.name]));
const WONDER = new Set(BUILDINGS.filter((b) => b.wonder).map((b) => b.id));

/** Improvements that are not drawn as a building of their own. */
const NOT_DRAWN = new Set(['walls', 'coinage', 'ss_structure', 'ss_component', 'ss_module', 'superhighways']);
/** Improvements that want to stand at the waterfront when there is one. */
const WATERFRONT = new Set(['harbor', 'port', 'offshore_platform', 'coastal_defense', 'lighthouse', 'colossus', 'magellan']);
/** Improvements built out over the water (piers, rigs) when the city is coastal. */
const ON_WATER = new Set(['harbor', 'port', 'offshore_platform']);
/** Buildings with a 2×2 footprint (wonders, plus a few big improvements). */
const BIG_IMPROVEMENT = new Set(['palace', 'airport', 'colosseum', 'cathedral']);
/** Draw order priority (placed first = nearest the plaza). */
const PRIORITY = ['palace', 'temple', 'marketplace', 'library', 'courthouse', 'granary', 'barracks', 'cathedral', 'colosseum'];

export function buildingName(id: string): string {
  if (id === 'walls') return 'City Walls';
  return NAME.get(id) ?? id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function isWonderId(id: string): boolean {
  return WONDER.has(id);
}

/** Town radius (cells from the centre) by city size: 2 for a village … 6 for a metropolis. */
export function townRadius(size: number): number {
  return Math.max(2, Math.min(6, 1 + Math.ceil(Math.max(1, size) / 3)));
}

/** Houses drawn for a city of this size (before running out of room). */
export function houseTarget(size: number): number {
  return 4 + Math.max(1, size) * 3;
}

function isWaterCell(water: WaterSide | null, gx: number, gy: number, band: number): boolean {
  if (!water) return false;
  const n = CV_N - 1;
  if (water === 'n') return gy < band;
  if (water === 's') return gy > n - band;
  if (water === 'w') return gx < band;
  return gx > n - band;
}

export function layoutCityView(input: CityViewInput): CityViewLayout {
  const seed = cvSeed(input.cityId, input.name);
  const rnd = cvRng(seed);
  const N = CV_N;
  const C = CV_C;
  const r = townRadius(input.size);
  const walls = input.buildings.includes('walls');
  const inTown = (x: number, y: number) => Math.abs(x - C) <= r && Math.abs(y - C) <= r;
  const band = input.water ? (r >= 6 ? 2 : 3) : 0;
  const riverRow = input.river ? C + 2 + Math.floor(rnd() * 2) : -1;
  const riverAlongX = rnd() < 0.5;

  // --- ground ---
  const ground: Ground[][] = [];
  for (let y = 0; y < N; y++) {
    const row: Ground[] = [];
    for (let x = 0; x < N; x++) {
      let g: Ground = input.biome === 'desert' ? 'sand' : 'grass';
      if (isWaterCell(input.water, x, y, band)) g = 'water';
      else if (input.river && (riverAlongX ? y : x) === riverRow) g = 'river';
      else if (x === C || y === C) g = inTown(x, y) || rnd() < 0.85 ? 'road' : g;
      else if (inTown(x, y)) g = 'town';
      row.push(g);
    }
    ground.push(row);
  }
  // Roads crossing the river become bridges; roads run out to the grid edge (or the shore).
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if ((x === C || y === C) && ground[y]![x] === 'river') ground[y]![x] = 'bridge';
      if ((x === C || y === C) && !inTown(x, y) && ground[y]![x] !== 'water' && ground[y]![x] !== 'river' && ground[y]![x] !== 'bridge')
        ground[y]![x] = 'road';
    }
  if (ground[C]![C] === 'road') ground[C]![C] = 'plaza';

  const used: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < N && y < N && !used[y]![x] && (ground[y]![x] === 'town' || ground[y]![x] === 'grass' || ground[y]![x] === 'sand');
  const nearWater = (x: number, y: number) => {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const g = ground[y + dy]?.[x + dx];
      if (g === 'water') return true;
    }
    return false;
  };
  const nearRiver = (x: number, y: number) =>
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dy]) => ground[y + dy!]?.[x + dx!] === 'river');

  // Candidate cells: town cells by distance from the plaza, jittered by the seed.
  const cells: { x: number; y: number; d: number }[] = [];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = Math.max(Math.abs(x - C), Math.abs(y - C)) + Math.abs(x - C) * 0.05 + Math.abs(y - C) * 0.05 + rnd() * 0.9;
      cells.push({ x, y, d });
    }
  cells.sort((a, b) => a.d - b.d);

  const objects: CvObject[] = [];
  const unplaced: string[] = [];
  const take = (x: number, y: number, w: number, h: number) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) used[yy]![xx] = true;
  };
  const fits = (x: number, y: number, w: number, h: number, maxR: number) => {
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) {
        if (!free(xx, yy)) return false;
        if (Math.max(Math.abs(xx - C), Math.abs(yy - C)) > maxR) return false;
      }
    return true;
  };
  const shore = (x: number, y: number) =>
    ground[y]?.[x] === 'water' &&
    !used[y]![x] &&
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dy]) => {
      const g = ground[y + dy!]?.[x + dx!];
      return g !== undefined && g !== 'water';
    });
  const placeOnWater = (id: string): boolean => {
    const spots = cells.filter((c) => shore(c.x, c.y));
    const c = spots[0];
    if (!c) return false;
    take(c.x, c.y, 1, 1);
    objects.push({ id, name: buildingName(id), kind: 'improvement', gx: c.x, gy: c.y, w: 1, h: 1, v: rnd() });
    return true;
  };
  const place = (id: string, kind: CvObject['kind'], w: number, h: number, pref?: (x: number, y: number) => boolean): boolean => {
    const tryPass = (radii: number[], ok?: (x: number, y: number) => boolean): boolean => {
      for (const maxR of radii) {
        for (const c of cells) {
          if (ok && !ok(c.x, c.y)) continue;
          if (!fits(c.x, c.y, w, h, maxR)) continue;
          take(c.x, c.y, w, h);
          objects.push({ id, name: kind === 'house' || kind === 'scenery' ? '' : buildingName(id), kind, gx: c.x, gy: c.y, w, h, v: rnd() });
          return true;
        }
      }
      return false;
    };
    return (!!pref && tryPass([r, r + 2], pref)) || tryPass([r, r + 1, r + 3, N]);
  };

  const owned = [...new Set(input.buildings)];
  const wonders = owned.filter((b) => WONDER.has(b)).sort();
  const improvements = owned
    .filter((b) => !WONDER.has(b) && !NOT_DRAWN.has(b))
    .sort((a, b) => {
      const pa = PRIORITY.indexOf(a);
      const pb = PRIORITY.indexOf(b);
      return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb) || a.localeCompare(b);
    });

  const prefFor = (id: string): ((x: number, y: number) => boolean) | undefined => {
    if (WATERFRONT.has(id) && input.water) return (x, y) => nearWater(x, y) || nearWater(x + 1, y) || nearWater(x, y + 1);
    if (id === 'hoover' || id === 'hydro_plant') return input.river ? (x, y) => nearRiver(x, y) || nearRiver(x + 1, y + 1) : undefined;
    return undefined;
  };

  // Palace first (next to the plaza), then wonders (2×2, fall back to 1×1), then improvements.
  if (improvements[0] === 'palace') {
    const ok = place('palace', 'improvement', 2, 2, (x, y) => Math.max(Math.abs(x - C), Math.abs(y - C)) <= 2);
    if (!ok) unplaced.push('palace');
    improvements.shift();
  }
  for (const w of wonders) {
    if (!place(w, 'wonder', 2, 2, prefFor(w)) && !place(w, 'wonder', 1, 1, prefFor(w))) unplaced.push(w);
  }
  for (const id of improvements) {
    if (ON_WATER.has(id) && input.water && placeOnWater(id)) continue;
    const big = BIG_IMPROVEMENT.has(id);
    if (big && place(id, 'improvement', 2, 2, prefFor(id))) continue;
    if (!place(id, 'improvement', 1, 1, prefFor(id))) unplaced.push(id);
  }

  // Houses fill the town (nearest the plaza first).
  let houses = houseTarget(input.size);
  for (const c of cells) {
    if (houses <= 0) break;
    if (!inTown(c.x, c.y) || !free(c.x, c.y)) continue;
    take(c.x, c.y, 1, 1);
    objects.push({ id: 'house', name: '', kind: 'house', gx: c.x, gy: c.y, w: 1, h: 1, v: rnd() });
    houses--;
  }

  // Tall blocks (modern towers): only where no named building stands in the three cells behind.
  const named = new Set(objects.filter((o) => o.kind !== 'house').flatMap((o) => {
    const out: string[] = [];
    for (let yy = o.gy; yy < o.gy + o.h; yy++) for (let xx = o.gx; xx < o.gx + o.w; xx++) out.push(`${xx},${yy}`);
    return out;
  }));
  for (const o of objects) {
    if (o.kind !== 'house') continue;
    let clear = true;
    for (let k = 1; k <= 4 && clear; k++)
      for (const [dx, dy] of [
        [-k, -k],
        [-k, 1 - k],
        [1 - k, -k],
      ] as const)
        if (named.has(`${o.gx + dx},${o.gy + dy}`)) clear = false;
    o.tall = clear;
    o.low = [
      [-1, -1],
      [-1, 0],
      [0, -1],
      [-2, -1],
      [-1, -2],
    ].some(([dx, dy]) => named.has(`${o.gx + dx!},${o.gy + dy!}`));
    if (o.low) o.tall = false;
  }

  // Countryside: fields near the town, woods further out (more with forest around), mounds on hills.
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (!free(x, y)) continue;
      const d = Math.max(Math.abs(x - C), Math.abs(y - C));
      const roll = rnd();
      if (d <= r) {
        if (roll < 0.35) objects.push({ id: 'tree', name: '', kind: 'scenery', gx: x, gy: y, w: 1, h: 1, v: rnd() });
        else if (roll < 0.55) objects.push({ id: 'garden', name: '', kind: 'scenery', gx: x, gy: y, w: 1, h: 1, v: rnd() });
        continue;
      }
      if (input.hills && roll < 0.18) {
        ground[y]![x] = 'hill';
        continue;
      }
      const woods = 0.12 + input.forest * 0.6 + (d - r) * 0.06;
      if (roll < woods) objects.push({ id: 'tree', name: '', kind: 'scenery', gx: x, gy: y, w: 1, h: 1, v: rnd() });
      else if (d <= r + 3 && input.biome !== 'tundra' && roll < woods + 0.55) ground[y]![x] = 'field';
    }

  return { n: N, townR: r, walls, ground, objects, unplaced, seed };
}
