import type { Tile, Terrain } from './types';
import { TERRAIN_YIELD } from './types';
import { neighbors as geoNeighbors, type TileMap } from './geo';

export interface PathNode {
  x: number;
  y: number;
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** Road / river move cost in movement points (Civ II: 1/3). */
export const ROAD_COST = 1 / 3;

/**
 * Land step cost between adjacent tiles (Civ II):
 * rail→rail free; road→road (a city counts as road) or river→river 1/3;
 * otherwise the destination terrain cost (hills/forest/swamp 2, mountains 3).
 */
export function landStepCost(
  from: Tile,
  to: Tile,
  fromCity = false,
  toCity = false,
  /** Explorer / Alpine Troops / Partisans: every step costs as a road. */
  allAsRoad = false
): number {
  if (from.rail && to.rail) return 0;
  if (allAsRoad && to.terrain !== 'ocean') return ROAD_COST;
  const fromRoad = from.road || fromCity;
  const toRoad = to.road || toCity;
  if (fromRoad && toRoad) return ROAD_COST;
  if (from.river && to.river && from.terrain !== 'ocean' && to.terrain !== 'ocean') return ROAD_COST;
  const mc = TERRAIN_YIELD[to.terrain as Terrain]?.moveCost ?? 1;
  return mc >= 99 ? 1 : mc;
}

export function findPath(
  map: TileMap,
  sx: number,
  sy: number,
  gx: number,
  gy: number,
  canEnter: (t: Tile) => boolean,
  /** If provided, overrides terrain moveCost (e.g. ships on ocean = 1). `from` is the previous tile. */
  moveCostFn?: (t: Tile, from: Tile) => number,
  /** Optional transition gate (e.g. zones of control), checked on every step. */
  canStep?: (from: Tile, to: Tile) => boolean
): PathNode[] {
  const { tiles, width, height } = map;
  const wrap = !!map.wrap;
  if (wrap) gx = ((gx % width) + width) % width;
  if (sx === gx && sy === gy) return [];
  if (gx < 0 || gy < 0 || gx >= width || gy >= height) return [];
  // Binary-heap A* over numeric tile indices (perf: AI calls this hundreds of times per turn).
  const n = width * height;
  const gScore = new Float64Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  // enterable cache: 0 unknown, 1 yes, 2 no
  const enter = new Uint8Array(n);
  const heap = new MinHeap();
  const start = sy * width + sx;
  const goal = gy * width + gx;
  gScore[start] = 0;
  // Chebyshev heuristic; on a round world the x gap is the short way round the seam.
  const heuristic = (ax: number, ay: number): number => {
    let dx = Math.abs(ax - gx);
    if (wrap && dx > width - dx) dx = width - dx;
    return Math.max(dx, Math.abs(ay - gy));
  };
  heap.push(start, heuristic(sx, sy));

  while (heap.size) {
    const cur = heap.pop();
    if (cur === goal) return reconstruct(came, cur, start, width);
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % width;
    const cy = (cur - cx) / width;
    const cg = gScore[cur]!;

    for (const [dx, dy] of DIRS) {
      let nx = cx + dx;
      const ny = cy + dy;
      if (wrap) nx = nx < 0 ? nx + width : nx >= width ? nx - width : nx;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (closed[ni]) continue;
      const tile = tiles[ny]![nx]!;
      let ok = enter[ni];
      if (ok === 0) {
        ok = canEnter(tile) ? 1 : 2;
        enter[ni] = ok;
      }
      const isGoal = ni === goal;
      if (ok === 2 && !isGoal) continue;
      const fromTile = tiles[cy]![cx]!;
      if (canStep && !canStep(fromTile, tile)) continue;
      let moveCost = moveCostFn
        ? moveCostFn(tile, fromTile)
        : TERRAIN_YIELD[tile.terrain as Terrain].moveCost;
      if (moveCost >= 99) moveCost = 1;
      // Civ II: diagonal steps cost the same; tiny tie-breaker keeps paths straight.
      const diag = dx !== 0 && dy !== 0 ? 1.001 : 1;
      const tg = cg + moveCost * diag + 0.001;
      if (tg < gScore[ni]!) {
        came[ni] = cur;
        gScore[ni] = tg;
        heap.push(ni, tg + heuristic(nx, ny));
      }
    }
  }
  return [];
}

function reconstruct(came: Int32Array, cur: number, start: number, width: number): PathNode[] {
  const path: PathNode[] = [];
  while (cur !== start && cur >= 0) {
    const x = cur % width;
    path.push({ x, y: (cur - x) / width });
    cur = came[cur]!;
  }
  path.reverse();
  return path;
}

/** Minimal binary min-heap keyed by priority (ties broken by insertion order). */
export class MinHeap {
  private ids: number[] = [];
  private pri: number[] = [];
  private seq: number[] = [];
  private counter = 0;
  get size(): number {
    return this.ids.length;
  }
  push(id: number, p: number): void {
    const ids = this.ids;
    const pri = this.pri;
    const seq = this.seq;
    let i = ids.length;
    ids.push(id);
    pri.push(p);
    seq.push(this.counter++);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (pri[parent]! < p || (pri[parent] === p && seq[parent]! < seq[i]!)) break;
      this.swap(i, parent);
      i = parent;
    }
  }
  pop(): number {
    const ids = this.ids;
    const pri = this.pri;
    const seq = this.seq;
    const top = ids[0]!;
    const lastId = ids.pop()!;
    const lastP = pri.pop()!;
    const lastS = seq.pop()!;
    if (ids.length) {
      ids[0] = lastId;
      pri[0] = lastP;
      seq[0] = lastS;
      let i = 0;
      const n = ids.length;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < n && (pri[l]! < pri[m]! || (pri[l] === pri[m] && seq[l]! < seq[m]!))) m = l;
        if (r < n && (pri[r]! < pri[m]! || (pri[r] === pri[m] && seq[r]! < seq[m]!))) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    const ids = this.ids;
    const pri = this.pri;
    const seq = this.seq;
    [ids[a], ids[b]] = [ids[b]!, ids[a]!];
    [pri[a], pri[b]] = [pri[b]!, pri[a]!];
    [seq[a], seq[b]] = [seq[b]!, seq[a]!];
  }
}

/** On-map neighbours (wrapping on round worlds); see geo.ts. */
export function neighbors(map: TileMap, x: number, y: number): PathNode[] {
  return geoNeighbors(map, x, y);
}
