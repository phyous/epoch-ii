/**
 * River networks as a drainage forest. Every river tile has at most one downstream
 * neighbour (`Tile.riverFlow`: N=1 E=2 S=4 W=8, the next river tile or the sea / a lake
 * at the mouth), so rivers never loop or braid: tributaries merge into trunks and each
 * network ends at water (or, for a hand-painted inland river, at one sink tile).
 *
 * `riverGraph` reads a map without changing it: valid saved flows are kept, and river
 * tiles without one (old saves, the map editor's river brush, premade worlds, test
 * fixtures) get one inferred by a breadth-first search up from the water and from the
 * already-drained tiles, following saved `riverMask` links where there are any. The
 * renderer draws straight from it; `applyRiverGraph` writes it back onto the tiles.
 */
import type { Tile } from './types';
import { tileIndex, type TileMap } from './geo';

/** Cardinal directions in riverMask bit order (N E S W = 1 2 4 8). */
export const RIVER_DIRS: readonly { dx: number; dy: number; bit: number }[] = [
  { dx: 0, dy: -1, bit: 1 },
  { dx: 1, dy: 0, bit: 2 },
  { dx: 0, dy: 1, bit: 4 },
  { dx: -1, dy: 0, bit: 8 },
];

/** Opposite direction bit (N↔S, E↔W); 0 for anything else. */
export function oppBit(bit: number): number {
  return bit === 1 ? 4 : bit === 4 ? 1 : bit === 2 ? 8 : bit === 8 ? 2 : 0;
}

/** Direction index 0..3 of a single bit, or -1. */
export function bitDir(bit: number): number {
  return bit === 1 ? 0 : bit === 2 ? 1 : bit === 4 ? 2 : bit === 8 ? 3 : -1;
}

export interface RiverGraph {
  width: number;
  height: number;
  /** Downstream bit per tile index (y * width + x); 0 = not a river, or a sink. */
  flow: Uint8Array;
  /** Links drawn / saved as riverMask: downstream (river or water) + upstream tributaries. */
  mask: Uint8Array;
  /** River tiles draining through this one, itself included (0 off-river). */
  acc: Int32Array;
  /** 1 where the downstream neighbour is the sea or a lake (a river mouth). */
  mouth: Uint8Array;
}

const water = (t: Tile | undefined) => !!t && t.terrain === 'ocean';
const isRiver = (t: Tile | undefined) => !!t && t.river && t.terrain !== 'ocean';

/** Drainage forest of a map's rivers (see the module comment). Deterministic. */
export function riverGraph(map: TileMap): RiverGraph {
  const w = map.width;
  const h = map.height;
  const N = w * h;
  const T: Tile[] = new Array(N);
  const nb = new Int32Array(N * 4).fill(-1);
  const riv = new Uint8Array(N);
  for (let y = 0; y < h; y++) {
    const row = map.tiles[y]!;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      T[i] = row[x]!;
      riv[i] = isRiver(T[i]) ? 1 : 0;
      for (let d = 0; d < 4; d++) nb[i * 4 + d] = tileIndex(map, x + RIVER_DIRS[d]!.dx, y + RIVER_DIRS[d]!.dy);
    }
  }
  const flow = new Uint8Array(N);
  const mask = new Uint8Array(N);
  const acc = new Int32Array(N);
  const mouth = new Uint8Array(N);

  // 1. Saved flows that point at a river tile or water.
  const cand = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!riv[i]) continue;
    const f = (T[i]!.riverFlow ?? 0) | 0;
    const d = bitDir(f);
    if (d < 0) continue;
    const j = nb[i * 4 + d]!;
    if (j >= 0 && (riv[j] || water(T[j]))) cand[i] = f;
  }
  // 2. Keep only chains that reach water without looping (2 = good, 3 = broken).
  const st = new Uint8Array(N);
  const path: number[] = [];
  for (let i = 0; i < N; i++) {
    if (!riv[i] || st[i]) continue;
    path.length = 0;
    let j = i;
    let res = 3;
    for (;;) {
      if (st[j] === 2) {
        res = 2;
        break;
      }
      if (st[j] === 1 || st[j] === 3 || !cand[j]) break;
      st[j] = 1;
      path.push(j);
      const k = nb[j * 4 + bitDir(cand[j]!)]!;
      if (!riv[k]) {
        res = 2;
        break;
      }
      j = k;
    }
    for (const p of path) st[p] = res;
    if (!cand[i]) st[i] = 3;
  }
  const done = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (st[i] === 2) {
      flow[i] = cand[i]!;
      done[i] = 1;
    }
  }

  // 3. Infer the rest: BFS up from the water and the drained tiles along plausible links
  //    (saved riverMask bits when a tile has any; any neighbour when it has none).
  const linked = (i: number, d: number, j: number): boolean => {
    const b = 1 << d;
    const mi = T[i]!.riverMask & 15;
    if (!mi || mi & b) return true;
    if (!riv[j]) return false;
    const mj = T[j]!.riverMask & 15;
    return !mj || (mj & oppBit(b)) !== 0;
  };
  const q: number[] = [];
  for (let i = 0; i < N; i++) {
    if (!riv[i]) continue;
    if (done[i]) {
      q.push(i);
      continue;
    }
    for (let d = 0; d < 4; d++) {
      const j = nb[i * 4 + d]!;
      if (j >= 0 && water(T[j]) && linked(i, d, j)) {
        flow[i] = 1 << d;
        done[i] = 1;
        q.push(i);
        break;
      }
    }
  }
  const spread = () => {
    for (let head = 0; head < q.length; head++) {
      const i = q[head]!;
      for (let d = 0; d < 4; d++) {
        const j = nb[i * 4 + d]!;
        if (j < 0 || !riv[j] || done[j]) continue;
        const back = bitDir(oppBit(1 << d));
        if (!linked(j, back, i)) continue;
        flow[j] = 1 << back;
        done[j] = 1;
        q.push(j);
      }
    }
    q.length = 0;
  };
  spread();
  // 4. Inland leftovers: each piece drains to one sink (prefer a tile that used to flow
  //    somewhere, i.e. the old outlet of a river cut off by an edit).
  for (const pass of [0, 1]) {
    for (let i = 0; i < N; i++) {
      if (!riv[i] || done[i]) continue;
      if (pass === 0 && !T[i]!.riverFlow) continue;
      flow[i] = 0;
      done[i] = 1;
      q.push(i);
      spread();
    }
  }

  // 5. Links, mouths and flow accumulation (Kahn order, leaves first).
  const up = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    if (!riv[i]) continue;
    acc[i] = 1;
    const f = flow[i]!;
    if (!f) continue;
    const j = nb[i * 4 + bitDir(f)]!;
    mask[i] |= f;
    if (riv[j]) {
      mask[j]! |= oppBit(f);
      up[j]!++;
    } else mouth[i] = 1;
  }
  for (let i = 0; i < N; i++) if (riv[i] && up[i] === 0) q.push(i);
  for (let head = 0; head < q.length; head++) {
    const i = q[head]!;
    const f = flow[i]!;
    if (!f || mouth[i]) continue;
    const j = nb[i * 4 + bitDir(f)]!;
    acc[j]! += acc[i]!;
    if (--up[j]! === 0) q.push(j);
  }
  return { width: w, height: h, flow, mask, acc, mouth };
}

/**
 * Write the drainage forest back onto the tiles: riverFlow + riverMask on river tiles,
 * none elsewhere (and never a river on the sea).
 */
export function applyRiverGraph(map: TileMap, g: RiverGraph = riverGraph(map)): RiverGraph {
  const w = map.width;
  for (let y = 0; y < map.height; y++) {
    const row = map.tiles[y]!;
    for (let x = 0; x < w; x++) {
      const t = row[x]!;
      const i = y * w + x;
      if (t.terrain === 'ocean') t.river = false;
      if (!t.river) {
        t.riverMask = 0;
        if (t.riverFlow !== undefined) delete t.riverFlow;
        continue;
      }
      t.riverMask = g.mask[i]!;
      if (g.flow[i]) t.riverFlow = g.flow[i]!;
      else if (t.riverFlow !== undefined) delete t.riverFlow;
    }
  }
  return g;
}

/** Cheap hash of everything the river graph depends on (renderer cache key). */
export function riverSignature(map: TileMap): number {
  let h = 0x811c9dc5 ^ map.width;
  for (let y = 0; y < map.height; y++) {
    const row = map.tiles[y]!;
    for (let x = 0; x < map.width; x++) {
      const t = row[x]!;
      const ocean = t.terrain === 'ocean';
      if (!t.river && !ocean) continue;
      const v = (t.river ? 1 : 0) | (ocean ? 2 : 0) | (((t.riverFlow ?? 0) & 15) << 2) | ((t.riverMask & 15) << 6);
      h = Math.imul(h ^ (v | ((y * map.width + x) << 10)), 16777619);
    }
  }
  return h >>> 0;
}
