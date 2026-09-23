import type { Tile, Terrain } from './types';
import { TERRAIN_YIELD } from './types';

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

function key(x: number, y: number): string {
  return `${x},${y}`;
}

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
  tiles: Tile[][],
  width: number,
  height: number,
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
  if (sx === gx && sy === gy) return [];
  const open: { x: number; y: number; g: number; f: number }[] = [];
  const came = new Map<string, string>();
  const gScore = new Map<string, number>();
  const startK = key(sx, sy);
  gScore.set(startK, 0);
  open.push({ x: sx, y: sy, g: 0, f: heuristic(sx, sy, gx, gy) });

  const closed = new Set<string>();

  while (open.length) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    const ck = key(cur.x, cur.y);
    if (cur.x === gx && cur.y === gy) {
      return reconstruct(came, ck, sx, sy);
    }
    if (closed.has(ck)) continue;
    closed.add(ck);

    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const tile = tiles[ny]![nx]!;
      if (!canEnter(tile) && !(nx === gx && ny === gy)) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      const fromTile = tiles[cur.y]![cur.x]!;
      if (canStep && !canStep(fromTile, tile)) continue;
      let moveCost = moveCostFn
        ? moveCostFn(tile, fromTile)
        : TERRAIN_YIELD[tile.terrain as Terrain].moveCost;
      if (moveCost >= 99) {
        if (canEnter(tile)) moveCost = 1;
        else if (!(nx === gx && ny === gy)) continue;
        else moveCost = 1;
      }
      // Civ II: diagonal steps cost the same; tiny tie-breaker keeps paths straight.
      const diag = dx !== 0 && dy !== 0 ? 1.001 : 1;
      const tg = cur.g + moveCost * diag + 0.001;
      if (tg < (gScore.get(nk) ?? Infinity)) {
        came.set(nk, ck);
        gScore.set(nk, tg);
        open.push({ x: nx, y: ny, g: tg, f: tg + heuristic(nx, ny, gx, gy) });
      }
    }
  }
  return [];
}

function heuristic(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

function reconstruct(
  came: Map<string, string>,
  ck: string,
  sx: number,
  sy: number
): PathNode[] {
  const path: PathNode[] = [];
  let cur = ck;
  while (cur !== key(sx, sy)) {
    const [x, y] = cur.split(',').map(Number) as [number, number];
    path.push({ x, y });
    const prev = came.get(cur);
    if (!prev) break;
    cur = prev;
  }
  path.reverse();
  return path;
}

export function neighbors(x: number, y: number, w: number, h: number): PathNode[] {
  const out: PathNode[] = [];
  for (const [dx, dy] of DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < w && ny < h) out.push({ x: nx, y: ny });
  }
  return out;
}
