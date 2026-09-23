import type { Tile, Terrain, MapSize } from './types';
import { MAP_DIMS, TERRAIN_YIELD, SPECIALS } from './types';
import type { RNG } from './rng';

export interface GameMap {
  width: number;
  height: number;
  tiles: Tile[][];
}

/** Cardinal dirs: N E S W matching riverMask bits 1,2,4,8 */
const RIVER_DIRS: { dx: number; dy: number; bit: number }[] = [
  { dx: 0, dy: -1, bit: 1 }, // N
  { dx: 1, dy: 0, bit: 2 }, // E
  { dx: 0, dy: 1, bit: 4 }, // S
  { dx: -1, dy: 0, bit: 8 }, // W
];

const MAX_RIVER_FRACTION = 0.06;
const RIVER_MIN_STEPS = 8;
const RIVER_MAX_STEPS = 25;

export function createMap(size: MapSize, rng: RNG, civCount: number): GameMap {
  const { w, h } = MAP_DIMS[size];
  const elevSeed = (rng.int(1_000_000_000) || 1) | 0;
  const moistSeed = (rng.int(1_000_000_000) || 2) | 0;
  const landSeed = (rng.int(1_000_000_000) || 3) | 0;

  const elev: number[][] = [];
  const moist: number[][] = [];
  const landMask: boolean[][] = [];
  const landSignal: number[][] = [];
  const detailArr: number[][] = [];

  // --- Heightmap (fBm) + low-frequency continent blobs ---
  for (let y = 0; y < h; y++) {
    elev[y] = [];
    moist[y] = [];
    landMask[y] = [];
    landSignal[y] = [];
    detailArr[y] = [];
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const ny = y / h;

      // Large-scale landmass noise (continent / island blobs — not salt-and-pepper)
      const continent = fbm(x, y, 4, 0.04, landSeed);
      const detail = fbm(x, y, 4, 0.1, elevSeed);

      // Soft radial falloff favors ocean near map edges without a perfect circle
      const dx = (nx - 0.5) * 2;
      const dy = (ny - 0.5) * 2;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const falloff = 1 - Math.pow(Math.min(1, dist * 1.0), 1.5);

      // Contrast continent so blobs read as continents/islands
      const c = smoothstep(0.28, 0.72, continent);
      landSignal[y]![x] = c * 0.78 + falloff * 0.22;
      detailArr[y]![x] = detail;
      moist[y]![x] = fbm(x + 17, y + 31, 4, 0.07, moistSeed);
    }
  }

  // Percentile threshold → stable ~55% land across seeds (Civ-like oceans)
  const targetLandFrac = 0.55;
  const flat = landSignal.flat().slice().sort((a, b) => a - b);
  const thrIdx = Math.floor(flat.length * (1 - targetLandFrac));
  const landThr = flat[Math.max(0, Math.min(flat.length - 1, thrIdx))]!;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const isLandCell = landSignal[y]![x]! >= landThr;
      landMask[y]![x] = isLandCell;
      // Detail-led elevation so most land is low/mid (grass/plains/forest), peaks rare
      let e = detailArr[y]![x]! * 0.7 + landSignal[y]![x]! * 0.3;
      if (!isLandCell) e *= 0.45;
      elev[y]![x] = clamp01(e);
    }
  }

  // Soften coasts (cellular smooth) — removes 1-tile speckles
  softenCoasts(landMask, w, h, 2);

  // Optional small inland lakes: closed low pockets on land
  carveSmallLakes(landMask, elev, w, h, rng);

  // Biomes by percentile over land tiles so every seed gets a playable mix
  // (fixed thresholds produced hill- or forest-dominated continents).
  const detailMoistSeed = (moistSeed ^ 0x5bd1e995) | 0;
  const landElev: number[] = [];
  const landMoist: number[] = [];
  const moist2: number[][] = [];
  for (let y = 0; y < h; y++) {
    moist2[y] = [];
    for (let x = 0; x < w; x++) {
      const m = moist[y]![x]! * 0.55 + fbm(x + 5, y + 11, 3, 0.18, detailMoistSeed) * 0.45;
      moist2[y]![x] = m;
      if (landMask[y]![x]!) {
        landElev.push(elev[y]![x]!);
        landMoist.push(m);
      }
    }
  }
  const pct = (arr: number[], p: number): number => {
    if (!arr.length) return 0;
    const sorted = arr.slice().sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)))]!;
  };
  const mountainThr = pct(landElev, 0.95);
  const hillThr = pct(landElev, 0.84);
  const desertThr = pct(landMoist, 0.08);
  const plainsThr = pct(landMoist, 0.36);
  const grassThr = pct(landMoist, 0.72);
  const swampThr = pct(landMoist, 0.95);

  const tiles: Tile[][] = [];
  for (let y = 0; y < h; y++) {
    tiles[y] = [];
    for (let x = 0; x < w; x++) {
      const e = elev[y]![x]!;
      const m = moist2[y]![x]!;
      let terrain: Terrain;
      if (!landMask[y]![x]!) {
        terrain = 'ocean';
      } else if (e >= mountainThr) {
        terrain = 'mountains';
      } else if (e >= hillThr) {
        terrain = 'hills';
      } else if (m < desertThr) {
        terrain = 'desert';
      } else if (m < plainsThr) {
        terrain = 'plains';
      } else if (m < grassThr) {
        terrain = 'grassland';
      } else if (m >= swampThr && e < hillThr * 0.8) {
        terrain = 'swamp';
      } else {
        terrain = 'forest';
      }
      if (terrain !== 'ocean') terrain = applyLatitude(terrain, x, y, h, m, moistSeed);

      tiles[y]![x] = {
        x,
        y,
        terrain,
        river: false,
        riverMask: 0,
        improvement: null,
        road: false,
        rail: false,
        pollution: false,
        hut: false,
        visible: Array(civCount).fill(false),
        explored: Array(civCount).fill(false),
      };
    }
  }

  const flowDir = carveRivers(tiles, elev, w, h, rng);
  computeRiverMasks({ width: w, height: h, tiles }, flowDir);

  const map = { width: w, height: h, tiles };
  placeSpecials(map, rng);
  return map;
}

/** Land tiles per special resource (Civ II ≈ 1 in 12). */
export const LAND_TILES_PER_SPECIAL = 12;
/** Near-shore ocean tiles per Fish/Whales. */
export const COAST_TILES_PER_SPECIAL = 10;

/**
 * Latitude bands: glacier at the poles, tundra just inside, jungle near the equator.
 * `lat` is 0 at the equator row and 1 at the top/bottom rows, with soft noise on edges.
 */
function applyLatitude(terrain: Terrain, x: number, y: number, h: number, m: number, seed: number): Terrain {
  const half = Math.max(1, (h - 1) / 2);
  const lat = Math.abs(y - half) / half + (fbm(x + 71, y + 13, 2, 0.18, seed + 5) - 0.5) * 0.2;
  if (lat > 0.96) return 'glacier';
  if (lat > 0.82) return terrain === 'mountains' || terrain === 'hills' ? terrain : 'tundra';
  if (lat < 0.24) {
    if (terrain === 'swamp') return 'jungle';
    if (terrain === 'forest' && m > 0.64) return 'jungle';
    if (terrain === 'grassland' && m > 0.54) return 'jungle';
  }
  return terrain;
}

/**
 * Scatter special resources: ~1 per 12 land tiles (never adjacent to another
 * special) plus Fish/Whales in shallow water within 2 tiles of land.
 */
export function placeSpecials(map: GameMap, rng: RNG): void {
  const { width: w, height: h, tiles } = map;
  const land: Tile[] = [];
  const shore: Tile[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = tiles[y]![x]!;
      t.special = null;
      if (t.terrain !== 'ocean') land.push(t);
      else if (nearLandWithin(map, x, y, 2)) shore.push(t);
    }
  }
  const shuffle = (arr: Tile[]) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }
  };
  const blocked = (t: Tile) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (tiles[t.y + dy]?.[t.x + dx]?.special) return true;
      }
    }
    return false;
  };
  const place = (pool: Tile[], target: number) => {
    shuffle(pool);
    let n = 0;
    for (const t of pool) {
      if (n >= target) break;
      const opts = SPECIALS.filter((s) => s.terrains.includes(t.terrain));
      if (!opts.length || blocked(t)) continue;
      // Whales are rarer than fish.
      const pick =
        t.terrain === 'ocean' ? (rng.next() < 0.65 ? opts.find((o) => o.id === 'fish')! : opts.find((o) => o.id === 'whales')!) : rng.pick(opts);
      t.special = pick.id;
      n++;
    }
  };
  place(land, Math.round(land.length / LAND_TILES_PER_SPECIAL));
  place(shore, Math.round(shore.length / COAST_TILES_PER_SPECIAL));
}

function nearLandWithin(map: GameMap, x: number, y: number, r: number): boolean {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const n = map.tiles[y + dy]?.[x + dx];
      if (n && n.terrain !== 'ocean') return true;
    }
  }
  return false;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function fbm(
  x: number,
  y: number,
  octaves: number,
  baseFreq: number,
  seed: number
): number {
  let e = 0;
  let amp = 1;
  let freq = baseFreq;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    e += amp * valueNoise(x * freq, y * freq, seed + o * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return e / norm;
}

function softenCoasts(
  land: boolean[][],
  w: number,
  h: number,
  passes: number
): void {
  for (let p = 0; p < passes; p++) {
    const next: boolean[][] = land.map((row) => row.slice());
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let landN = 0;
        let total = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            total++;
            if (land[ny]![nx]!) landN++;
          }
        }
        if (total === 0) continue;
        // Fill ocean speckles surrounded by land; erode lone land pixels
        if (!land[y]![x]! && landN >= 6) next[y]![x] = true;
        else if (land[y]![x]! && landN <= 2) next[y]![x] = false;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) land[y]![x] = next[y]![x]!;
    }
  }
}

/** Turn a few small inland low pockets into lakes (ocean tiles). */
function carveSmallLakes(
  land: boolean[][],
  elev: number[][],
  w: number,
  h: number,
  rng: RNG
): void {
  const lakeBudget = Math.max(1, Math.floor((w * h) / 500));
  let made = 0;
  for (let attempt = 0; attempt < lakeBudget * 8 && made < lakeBudget; attempt++) {
    const x = rng.int(w);
    const y = rng.int(h);
    if (!land[y]![x]!) continue;
    if (elev[y]![x]! > 0.45) continue;
    // Must be inland (no ocean in Moore neighborhood)
    let nearOcean = false;
    for (let dy = -2; dy <= 2 && !nearOcean; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const n = land[y + dy]?.[x + dx];
        if (n === false) {
          nearOcean = true;
          break;
        }
      }
    }
    if (nearOcean) continue;

    // Flood a tiny basin of similarly low elevation
    const maxSize = rng.intRange(2, 5);
    const cells: { x: number; y: number }[] = [];
    const seen = new Set<string>();
    const q: { x: number; y: number }[] = [{ x, y }];
    const seedE = elev[y]![x]!;
    while (q.length && cells.length < maxSize) {
      const c = q.shift()!;
      const k = `${c.x},${c.y}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (!land[c.y]?.[c.x]) continue;
      if (elev[c.y]![c.x]! > seedE + 0.04) continue;
      cells.push(c);
      for (const { dx, dy } of RIVER_DIRS) {
        const nx = c.x + dx;
        const ny = c.y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        q.push({ x: nx, y: ny });
      }
    }
    if (cells.length < 2) continue;
    for (const c of cells) land[c.y]![c.x] = false;
    made++;
  }
}

/**
 * Sparse contiguous rivers: few streams from high inland → ocean/lake.
 * Rivers are overlay flags only — never replace biome, never mark ocean.
 */
function carveRivers(
  tiles: Tile[][],
  elev: number[][],
  w: number,
  h: number,
  rng: RNG
): number[][] {
  /** Bit toward downstream neighbor (0 if unknown / mouth). */
  const flowDir: number[][] = Array.from({ length: h }, () =>
    Array(w).fill(0)
  );

  let landTiles = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (tiles[y]![x]!.terrain !== 'ocean') landTiles++;
    }
  }
  if (landTiles === 0) return flowDir;

  // ~1–3 on tiny; scales slowly. Cap so large maps stay sparse.
  const targetRivers = Math.min(
    8,
    Math.max(1, 1 + Math.floor(landTiles / 400))
  );
  const riverBudget = Math.max(
    RIVER_MIN_STEPS,
    Math.floor(landTiles * MAX_RIVER_FRACTION)
  );
  let riverTiles = 0;
  const key = (x: number, y: number) => `${x},${y}`;

  const isOcean = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h || tiles[y]![x]!.terrain === 'ocean';

  const isInlandHigh = (x: number, y: number): boolean => {
    if (isOcean(x, y)) return false;
    if (elev[y]![x]! < 0.52) return false;
    // Prefer not starting on coast
    for (const { dx, dy } of RIVER_DIRS) {
      if (isOcean(x + dx, y + dy)) return false;
    }
    return true;
  };

  const flowPath = (
    sx: number,
    sy: number,
    maxSteps: number,
    avoid: Set<string>,
    budgetLeft: number
  ): { x: number; y: number }[] => {
    const path: { x: number; y: number }[] = [];
    let x = sx;
    let y = sy;
    const local = new Set<string>(avoid);

    for (let step = 0; step < maxSteps; step++) {
      if (budgetLeft - path.length <= 0) break;
      if (isOcean(x, y)) break;
      const t = tiles[y]![x]!;
      if (t.terrain === 'ocean') break;

      if (!t.river) {
        t.river = true;
        riverTiles++;
      }
      path.push({ x, y });
      local.add(key(x, y));

      type Cand = {
        nx: number;
        ny: number;
        e: number;
        ocean: boolean;
        bit: number;
      };
      const cands: Cand[] = [];
      for (const { dx, dy, bit } of RIVER_DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (local.has(key(nx, ny))) continue;
        const nt = tiles[ny]![nx]!;
        cands.push({
          nx,
          ny,
          e: elev[ny]![nx]!,
          ocean: nt.terrain === 'ocean',
          bit,
        });
      }
      if (cands.length === 0) break;

      // Prefer ocean mouth, then strictly downhill; light meander among near-best
      cands.sort((a, b) => {
        if (a.ocean !== b.ocean) return a.ocean ? -1 : 1;
        return a.e - b.e;
      });

      let pick = cands[0]!;
      const curE = elev[y]![x]!;
      // Meander only among candidates that are not a big climb
      const downhill = cands.filter((c) => c.ocean || c.e <= curE + 0.015);
      if (downhill.length > 1 && !pick.ocean && rng.next() < 0.28) {
        pick = downhill[Math.min(1, downhill.length - 1)]!;
      }

      // Record flow direction on current tile toward next
      flowDir[y]![x] = pick.bit;

      if (pick.ocean) {
        // Reach mouth — do NOT mark ocean as river
        break;
      }

      // Abort if we'd climb (stuck) — no flood-join webs
      if (pick.e > curE + 0.03) break;

      x = pick.nx;
      y = pick.ny;
    }
    return path;
  };

  for (let r = 0; r < targetRivers; r++) {
    if (riverTiles >= riverBudget) break;

    let sx = -1;
    let sy = -1;
    // Prefer high inland springs; fall back to any elevated land
    for (let tries = 0; tries < 160; tries++) {
      const x = rng.int(w);
      const y = rng.int(h);
      if (tiles[y]![x]!.river) continue;
      if (tries < 100) {
        if (!isInlandHigh(x, y)) continue;
      } else {
        if (isOcean(x, y) || elev[y]![x]! < 0.48) continue;
      }
      sx = x;
      sy = y;
      break;
    }
    if (sx < 0) continue;

    const maxSteps = rng.intRange(RIVER_MIN_STEPS, RIVER_MAX_STEPS);
    const budgetLeft = riverBudget - riverTiles;
    const path = flowPath(sx, sy, maxSteps, new Set(), budgetLeft);

    // At most one short fork per river, and only if budget allows
    if (
      path.length >= 6 &&
      rng.next() < 0.35 &&
      riverTiles < riverBudget
    ) {
      const mid = path[rng.intRange(2, path.length - 2)]!;
      const branchAvoid = new Set(path.map((p) => key(p.x, p.y)));
      // Start fork on a downhill land neighbor not on main path
      const sides = [...RIVER_DIRS];
      for (let i = sides.length - 1; i > 0; i--) {
        const j = rng.int(i + 1);
        const tmp = sides[i]!;
        sides[i] = sides[j]!;
        sides[j] = tmp;
      }
      for (const side of sides) {
        const bx = mid.x + side.dx;
        const by = mid.y + side.dy;
        if (bx < 0 || by < 0 || bx >= w || by >= h) continue;
        if (tiles[by]![bx]!.terrain === 'ocean') continue;
        if (branchAvoid.has(key(bx, by))) continue;
        if (elev[by]![bx]! > elev[mid.y]![mid.x]! + 0.02) continue;
        // Link mid → fork start in mask sense via flow on mid if unset
        if (!flowDir[mid.y]![mid.x]) flowDir[mid.y]![mid.x] = side.bit;
        const forkLen = rng.intRange(3, 8);
        flowPath(bx, by, forkLen, branchAvoid, riverBudget - riverTiles);
        break;
      }
    }
  }

  // Drop isolated single-tile (or pair) stubs that never formed a stream
  pruneShortRiverStubs(tiles, w, h, 3);
  // Recount after prune — flowDir for pruned tiles cleared in prune
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!tiles[y]![x]!.river) flowDir[y]![x] = 0;
    }
  }

  return flowDir;
}

/** Remove river components smaller than minSize (connected via N/E/S/W river). */
function pruneShortRiverStubs(
  tiles: Tile[][],
  w: number,
  h: number,
  minSize: number
): void {
  const seen = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!tiles[y]![x]!.river || seen.has(key(x, y))) continue;
      const comp: { x: number; y: number }[] = [];
      const q = [{ x, y }];
      while (q.length) {
        const c = q.pop()!;
        const k = key(c.x, c.y);
        if (seen.has(k)) continue;
        if (!tiles[c.y]?.[c.x]?.river) continue;
        seen.add(k);
        comp.push(c);
        for (const { dx, dy } of RIVER_DIRS) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (tiles[ny]![nx]!.river) q.push({ x: nx, y: ny });
        }
      }
      if (comp.length < minSize) {
        for (const c of comp) tiles[c.y]![c.x]!.river = false;
      }
    }
  }
}

/**
 * Compute riverMask from river flags + ocean mouths.
 * Springs use recorded flowDir (single bit toward downstream) — never a forced S stub.
 */
export function computeRiverMasks(
  map: GameMap,
  flowDir?: number[][]
): void {
  const { width: w, height: h, tiles } = map;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = tiles[y]![x]!;
      if (!t.river || t.terrain === 'ocean') {
        // Never treat ocean as river overlay
        if (t.terrain === 'ocean') t.river = false;
        t.riverMask = 0;
        continue;
      }
      let mask = 0;
      for (const { dx, dy, bit } of RIVER_DIRS) {
        const n = tiles[y + dy]?.[x + dx];
        if (!n) continue;
        if (n.river || n.terrain === 'ocean') mask |= bit;
      }
      if (mask === 0) {
        // Spring / dangling: point along recorded flow if available
        const fd = flowDir?.[y]?.[x] ?? 0;
        t.riverMask = fd > 0 ? fd : 0;
        // If still 0, drop the river flag — no wrong S stub web
        if (t.riverMask === 0) t.river = false;
      } else {
        t.riverMask = mask;
      }
    }
  }
}

function valueNoise(x: number, y: number, salt: number): number {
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

/**
 * Fair start positions: good 21-tile city radius, room to expand, at least 3 tiles
 * from the map edge, on a sizeable landmass, and spread as far apart as possible.
 * Greedy picks descend a min-distance ladder so every civ gets a comparable spot.
 */
export function findStartPositions(
  map: GameMap,
  count: number,
  rng: RNG
): { x: number; y: number }[] {
  const { width: w, height: h } = map;
  // Landmass sizes (8-connected)
  const comp = new Int32Array(w * h).fill(-1);
  const compSize: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (comp[y * w + x] !== -1 || !isLand(map.tiles[y]![x]!)) continue;
      const id = compSize.length;
      let size = 0;
      const stack = [y * w + x];
      comp[y * w + x] = id;
      while (stack.length) {
        const i = stack.pop()!;
        size++;
        const cx = i % w;
        const cy = (i - cx) / w;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const ni = ny * w + nx;
            if (comp[ni] !== -1 || !isLand(map.tiles[ny]![nx]!)) continue;
            comp[ni] = id;
            stack.push(ni);
          }
        }
      }
      compSize.push(size);
    }
  }
  const biggest = Math.max(0, ...compSize);
  const minComp = Math.min(30, biggest);

  const yieldOf = (t: Tile): number => {
    const y = TERRAIN_YIELD[t.terrain];
    let v = y.food * 3 + y.shields * 1.2 + y.trade * 1.2;
    if (t.river) v += 1.5;
    return v;
  };

  const candidates: { x: number; y: number; score: number }[] = [];
  const margin = Math.min(3, Math.floor(Math.min(w, h) / 6));
  for (let y = margin; y < h - margin; y++) {
    for (let x = margin; x < w - margin; x++) {
      const t = map.tiles[y]![x]!;
      if (!isLand(t)) continue;
      if (t.terrain !== 'grassland' && t.terrain !== 'plains' && t.terrain !== 'hills') continue;
      if ((compSize[comp[y * w + x]!] ?? 0) < minComp) continue;
      let score = 0;
      let land = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
          const n = map.tiles[y + dy]?.[x + dx];
          if (!n) continue;
          score += yieldOf(n);
          if (isLand(n)) land++;
        }
      }
      if (land < 14) continue;
      // Room to expand: land within radius 5
      let room = 0;
      for (let dy = -5; dy <= 5; dy++) {
        for (let dx = -5; dx <= 5; dx++) {
          const n = map.tiles[y + dy]?.[x + dx];
          if (n && isLand(n) && n.terrain !== 'mountains') room++;
        }
      }
      score += Math.min(room, 70) * 0.4;
      if (t.river) score += 4;
      if (t.terrain === 'grassland' || t.terrain === 'plains' || t.terrain === 'hills') score += 2;
      candidates.push({ x, y, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);

  const landTiles = compSize.reduce((a, b) => a + b, 0);
  let minDist = Math.max(5, Math.floor(Math.sqrt(landTiles / Math.max(1, count)) * 1.3));
  let starts: { x: number; y: number }[] = [];
  for (; minDist >= 3; minDist--) {
    // Consider only reasonably good spots so starts are comparable.
    const top = candidates[0]?.score ?? 0;
    for (const floor of [0.85, 0.75, 0.6, 0]) {
      starts = [];
      for (const c of candidates) {
        if (c.score < top * floor) break;
        if (starts.every((s) => Math.max(Math.abs(s.x - c.x), Math.abs(s.y - c.y)) >= minDist)) {
          starts.push({ x: c.x, y: c.y });
          if (starts.length >= count) break;
        }
      }
      if (starts.length >= count) break;
    }
    if (starts.length >= count) break;
  }
  // Fairness pass: nudge the weakest starts toward better nearby spots while
  // keeping the spread (a little closer than the ladder distance is fine).
  if (starts.length === count && count > 1) {
    const scoreAt = new Map<number, number>();
    for (const c of candidates) scoreAt.set(c.y * w + c.x, c.score);
    const sc = (p: { x: number; y: number }) => scoreAt.get(p.y * w + p.x) ?? 0;
    for (let pass = 0; pass < count * 2; pass++) {
      let wi = 0;
      for (let i = 1; i < starts.length; i++) if (sc(starts[i]!) < sc(starts[wi]!)) wi = i;
      const cur = starts[wi]!;
      let best = cur;
      for (const c of candidates) {
        if (Math.max(Math.abs(c.x - cur.x), Math.abs(c.y - cur.y)) > 4) continue;
        if (c.score <= sc(best)) continue;
        const ok = starts.every(
          (s, j) => j === wi || Math.max(Math.abs(s.x - c.x), Math.abs(s.y - c.y)) >= Math.max(4, minDist - 1)
        );
        if (ok) best = { x: c.x, y: c.y };
      }
      if (best === cur) break;
      starts[wi] = best;
    }
  }
  // Last resort for fairness: soften the worst terrain around weak starts so
  // every civ's capital radius is within ~90% of the best one.
  if (starts.length === count && count > 1) {
    const radiusScore = (p: { x: number; y: number }): number => {
      let v = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
          const n = map.tiles[p.y + dy]?.[p.x + dx];
          if (n) v += yieldOf(n);
        }
      }
      return v;
    };
    const target = Math.max(...starts.map(radiusScore)) * 0.9;
    const upgrade: Partial<Record<Terrain, Terrain>> = {
      desert: 'plains',
      swamp: 'grassland',
      mountains: 'hills',
      forest: 'plains',
      hills: 'plains',
    };
    for (const st of starts) {
      let guard = 0;
      while (radiusScore(st) < target && guard++ < 12) {
        let worst: Tile | null = null;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
            const n = map.tiles[st.y + dy]?.[st.x + dx];
            if (!n || !upgrade[n.terrain]) continue;
            if (!worst || yieldOf(n) < yieldOf(worst)) worst = n;
          }
        }
        if (!worst) break;
        worst.terrain = upgrade[worst.terrain]!;
      }
    }
  }
  // Fallback (degenerate maps): any land tile away from the edge.
  let guard = 0;
  while (starts.length < count && guard++ < 5000) {
    const x = rng.intRange(2, w - 3);
    const y = rng.intRange(2, h - 3);
    if (isLand(map.tiles[y]![x]!)) starts.push({ x, y });
  }
  while (starts.length < count) starts.push({ x: Math.floor(w / 2), y: Math.floor(h / 2) });
  // Shuffle so seat order does not decide who gets the best spot.
  for (let i = starts.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const tmp = starts[i]!;
    starts[i] = starts[j]!;
    starts[j] = tmp;
  }
  return starts;
}

export function isOcean(t: Tile): boolean {
  return t.terrain === 'ocean';
}

/**
 * Coastal port = land tile with ocean in one of the 8 neighbors (Chebyshev distance 1).
 * Lakes are terrain "ocean", so a lake-adjacent city counts as coastal (matches map gen).
 *
 * IMPORTANT: the city screen work radius is Civ II–style 5×5 minus corners (distance ≤2).
 * Ocean at distance 2 can appear in that grid while this returns false — that city is
 * inland for naval production and Port Facility. Sea units may only leave a city onto
 * an adjacent ocean tile (see Game.canUnitEnter), so widening this to the work radius
 * would spawn ships that cannot reach the sea.
 */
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

/**
 * True if any workable city-radius tile (5×5 minus corners, excluding center) is ocean.
 * Used for UI copy when players see water in the city grid but are not a port.
 */
export function hasOceanInWorkRadius(map: GameMap, x: number, y: number): boolean {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
      const n = map.tiles[y + dy]?.[x + dx];
      if (n && isOcean(n)) return true;
    }
  }
  return false;
}

/** Stats helper for self-checks / debugging. */
export function mapRiverStats(map: GameMap): {
  land: number;
  river: number;
  riverFraction: number;
  components: { size: number }[];
  oceanMarkedRiver: number;
} {
  let land = 0;
  let river = 0;
  let oceanMarkedRiver = 0;
  const seen = new Set<string>();
  const components: { size: number }[] = [];
  const key = (x: number, y: number) => `${x},${y}`;

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const t = map.tiles[y]![x]!;
      if (t.terrain !== 'ocean') land++;
      if (t.river) {
        river++;
        if (t.terrain === 'ocean') oceanMarkedRiver++;
      }
    }
  }

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!map.tiles[y]![x]!.river || seen.has(key(x, y))) continue;
      let size = 0;
      const q = [{ x, y }];
      while (q.length) {
        const c = q.pop()!;
        const k = key(c.x, c.y);
        if (seen.has(k)) continue;
        if (!map.tiles[c.y]?.[c.x]?.river) continue;
        seen.add(k);
        size++;
        for (const { dx, dy } of RIVER_DIRS) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
          if (map.tiles[ny]![nx]!.river) q.push({ x: nx, y: ny });
        }
      }
      components.push({ size });
    }
  }

  return {
    land,
    river,
    riverFraction: land > 0 ? river / land : 0,
    components,
    oceanMarkedRiver,
  };
}
