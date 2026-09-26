/**
 * Map geometry (MAP-02 cylindrical world). Every tile lookup, distance and neighbour
 * walk goes through here so the east–west seam behaves the same everywhere.
 *
 * - Round worlds (`map.wrap`) wrap in x: column -1 is column width-1. Poles never wrap.
 * - Flat worlds (the Flat World rule, and saves from before wrap) have hard edges.
 * - Stored coordinates (units, cities, tiles) are always canonical: 0 <= x < width.
 *   Anything computed (x + dx, a click, a path step) goes through `wrapX`/`tileAt`.
 *
 * `scripts/sim/geo-check.ts` fails on raw lookups / x-deltas outside this module.
 */
import type { Tile } from './types';

/** The geometry part of a map (GameMap satisfies it). */
export interface GeoMap {
  width: number;
  height: number;
  /** East–west wrap (round world). Missing = flat (old saves). */
  wrap?: boolean;
}
export interface TileMap extends GeoMap {
  tiles: Tile[][];
}

export interface XY {
  x: number;
  y: number;
}

/** The 8 king-move directions (E, W, S, N, SE, NE, SW, NW). */
export const DIRS8: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** Canonical column: wraps on round worlds, unchanged (maybe off-map) on flat ones. */
export function wrapX(map: GeoMap, x: number): number {
  const w = map.width;
  if (!map.wrap || (x >= 0 && x < w)) return x;
  return ((x % w) + w) % w;
}

/** True when (x, y) is on the map (any x on a round world, 0..h-1 rows). */
export function inMap(map: GeoMap, x: number, y: number): boolean {
  if (y < 0 || y >= map.height) return false;
  return !!map.wrap || (x >= 0 && x < map.width);
}

/** Canonical (x, y), or null when off the map (past a pole, or a flat edge). */
export function normXY(map: GeoMap, x: number, y: number): XY | null {
  if (!inMap(map, x, y)) return null;
  return { x: wrapX(map, x), y };
}

/** Tile at (x, y) with x wrapped; null past the poles / flat edges. */
export function tileAt(map: TileMap, x: number, y: number): Tile | null {
  if (y < 0 || y >= map.height) return null;
  const w = map.width;
  if (x < 0 || x >= w) {
    if (!map.wrap) return null;
    x = ((x % w) + w) % w;
  }
  return map.tiles[y]?.[x] ?? null;
}

/** Flat tile index y*width+x (x wrapped), or -1 off the map. */
export function tileIndex(map: GeoMap, x: number, y: number): number {
  if (!inMap(map, x, y)) return -1;
  return y * map.width + wrapX(map, x);
}

/** Shortest signed column delta from ax to bx (bx - ax, across the seam if shorter). */
export function dxw(map: GeoMap, ax: number, bx: number): number {
  let d = bx - ax;
  if (!map.wrap) return d;
  const w = map.width;
  if (d > w / 2) d -= w * Math.ceil((d - w / 2) / w);
  else if (d < -w / 2) d += w * Math.ceil((-w / 2 - d) / w);
  return d;
}

/** |dx| the short way round. */
export function adx(map: GeoMap, ax: number, bx: number): number {
  return Math.abs(dxw(map, ax, bx));
}

/** Chebyshev (king-move) distance: the tile distance units move by. */
export function cheb(map: GeoMap, ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(dxw(map, ax, bx)), Math.abs(by - ay));
}

/** Chebyshev distance between two positioned things. */
export function chebP(map: GeoMap, a: XY, b: XY): number {
  return cheb(map, a.x, a.y, b.x, b.y);
}

/** Manhattan distance. */
export function manhattan(map: GeoMap, ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(dxw(map, ax, bx)) + Math.abs(by - ay);
}

/** Squared Euclidean distance. */
export function dist2(map: GeoMap, ax: number, ay: number, bx: number, by: number): number {
  const dx = dxw(map, ax, bx);
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/** Euclidean distance. */
export function dist(map: GeoMap, ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt(dist2(map, ax, ay, bx, by));
}

/** Civ II trade-route / corruption distance (real distance: max + min/2). */
export function civDist(map: GeoMap, ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(dxw(map, ax, bx));
  const dy = Math.abs(by - ay);
  return Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2);
}

/** Up to 8 on-map neighbours of (x, y), canonical. */
export function neighbors(map: GeoMap, x: number, y: number): XY[] {
  const out: XY[] = [];
  for (const [dx, dy] of DIRS8) {
    const ny = y + dy;
    if (ny < 0 || ny >= map.height) continue;
    const nx = wrapX(map, x + dx);
    if (nx < 0 || nx >= map.width) continue;
    out.push({ x: nx, y: ny });
  }
  return out;
}

/**
 * Visit every on-map tile within Chebyshev radius `r` of (cx, cy) (the centre too),
 * with its offset. `skip` filters offsets (e.g. the Civ II 21-tile city diamond).
 * Each tile is visited once even when the radius is wider than a small round map.
 */
export function forEachInRadius(
  map: TileMap,
  cx: number,
  cy: number,
  r: number,
  fn: (t: Tile, dx: number, dy: number) => void,
  skip?: (dx: number, dy: number) => boolean
): void {
  const w = map.width;
  // A radius wider than the map would reach the same column twice on a round world:
  // clip to one lap (−⌊(w−1)/2⌋ … ⌊w/2⌋ covers every column exactly once).
  const lo = map.wrap ? Math.min(r, Math.floor((w - 1) / 2)) : r;
  const hi = map.wrap ? Math.min(r, Math.floor(w / 2)) : r;
  for (let dy = -r; dy <= r; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= map.height) continue;
    const row = map.tiles[y]!;
    for (let dx = -lo; dx <= hi; dx++) {
      if (skip && skip(dx, dy)) continue;
      let x = cx + dx;
      if (x < 0 || x >= w) {
        if (!map.wrap) continue;
        x = ((x % w) + w) % w;
      }
      fn(row[x]!, dx, dy);
    }
  }
}

/**
 * The copy of column `x` nearest to `ref` (x ± k·width). Used to lay out things that
 * cross the seam: path previews, screen positions and line segments.
 */
export function unwrapNear(map: GeoMap, x: number, ref: number): number {
  if (!map.wrap) return x;
  return ref + dxw(map, ref, x);
}

/** Step one tile from (x, y) by (dx, dy); null off the map. */
export function step(map: GeoMap, x: number, y: number, dx: number, dy: number): XY | null {
  return normXY(map, x + dx, y + dy);
}

/** Same tile (canonical compare, tolerant of unwrapped x). */
export function sameXY(map: GeoMap, ax: number, ay: number, bx: number, by: number): boolean {
  return ay === by && wrapX(map, ax) === wrapX(map, bx);
}

/**
 * Camera column after a pan: round worlds wrap it into [0, width) (panning across the
 * seam is seamless); flat worlds clamp it to the map.
 */
export function wrapCamX(map: GeoMap, x: number): number {
  const w = map.width;
  if (map.wrap) return ((x % w) + w) % w;
  return Math.max(0, Math.min(w - 1, x));
}
