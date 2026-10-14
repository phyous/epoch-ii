import type { Tile, Terrain, MapSize, WorldOptions, WorldChoice } from './types';
import { mapDims, TERRAIN_YIELD, SPECIALS, DEFAULT_WORLD } from './types';
import type { RNG } from './rng';
import { tileAt, wrapX, forEachInRadius, cheb as gcheb } from './geo';
import { applyRiverGraph } from './rivers';

export interface GameMap {
  width: number;
  height: number;
  tiles: Tile[][];
  /** East–west wrap (MAP-02 round world). Missing/false = flat (Flat World rule, old saves). */
  wrap?: boolean;
}

/** Cardinal dirs: N E S W matching riverMask bits 1,2,4,8 */
const RIVER_DIRS: { dx: number; dy: number; bit: number }[] = [
  { dx: 0, dy: -1, bit: 1 }, // N
  { dx: 1, dy: 0, bit: 2 }, // E
  { dx: 0, dy: 1, bit: 4 }, // S
  { dx: -1, dy: 0, bit: 8 }, // W
];

// ---------------------------------------------------------------------------
// World options (Civ II "Customize World")
// ---------------------------------------------------------------------------

/** Legal values per world option, in a fixed order (resolution of 'random' is seeded). */
export const WORLD_VALUES: { [K in keyof WorldOptions]: readonly WorldOptions[K][] } = {
  landmass: ['small', 'normal', 'large'],
  landform: ['archipelago', 'varied', 'continents', 'pangaea'],
  climate: ['arid', 'normal', 'wet'],
  temperature: ['cool', 'temperate', 'warm'],
  age: [3, 4, 5],
};
const WORLD_KEYS = ['landmass', 'landform', 'climate', 'temperature', 'age'] as const;

/**
 * Fill defaults and resolve 'random' picks. Deterministic: 'random' draws from `rng`
 * (game.rng) in a fixed key order; without an rng, 'random' falls back to the default.
 */
export function resolveWorld(choice: Partial<WorldChoice> | undefined | null, rng?: RNG): WorldOptions {
  const out: WorldOptions = { ...DEFAULT_WORLD };
  for (const k of WORLD_KEYS) {
    const v = choice?.[k] as unknown;
    const legal = WORLD_VALUES[k] as readonly unknown[];
    if (v === 'random') {
      if (rng) (out as unknown as Record<string, unknown>)[k] = legal[rng.int(legal.length)];
    } else if (legal.includes(v)) {
      (out as unknown as Record<string, unknown>)[k] = v;
    } else if (k === 'age' && legal.includes(Number(v))) {
      out.age = Number(v) as WorldOptions['age'];
    }
  }
  return out;
}

const LAND_FRACTION: Record<WorldOptions['landmass'], number> = { small: 0.3, normal: 0.4, large: 0.5 };
/** Mean plate area (tiles) per land form: small plates → many islands. */
const PLATE_AREA: Record<WorldOptions['landform'], number> = {
  archipelago: 28,
  varied: 40,
  continents: 48,
  pangaea: 64,
};

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------

/**
 * Civ II–style world: seeded tectonic plates sculpt continents (land form), ridge noise
 * along converging plate edges raises mountain ranges flanked by hills, a latitude +
 * elevation temperature field and a prevailing-wind rain model (with rain shadows) pick
 * biomes, and rivers follow a drainage graph from wet highlands to the sea or a lake.
 * Round worlds (`wrap`, MAP-02) sample plates and noise on a cylinder so the east–west
 * seam is continuous, have no east/west ocean rim, and cap both poles with a glacier
 * row (MAP-10) behind a strip of polar sea. Flat worlds keep an ocean rim all round.
 * Everything is drawn from `rng` (game.rng) — same seed + options = same world.
 */
export function createMap(
  size: MapSize,
  rng: RNG,
  civCount: number,
  worldChoice?: Partial<WorldChoice> | null,
  dims?: { w: number; h: number } | null,
  wrap = false
): GameMap {
  const world = resolveWorld(worldChoice, rng);
  const { w, h } = mapDims(size, dims);
  const N = w * h;
  /** Noise period in x (0 = none): round worlds sample noise on a cylinder. */
  const P = wrap ? w : 0;
  /** Shortest x delta (across the seam on round worlds). */
  const wdx = (d: number) => (wrap ? d - w * Math.round(d / w) : d);
  /** Periodic noise: whole lattice cells around the cylinder for frequency f. */
  const pc = (f: number) => Math.max(1, Math.round(w * f));
  const pf = (f: number) => pc(f) / w;
  // forN4/forN8 read this; every createMap call sets it, and only generation uses them.
  genWrap = wrap;
  const seed = () => (rng.int(1_000_000_000) + 1) | 0;
  const sWarpX = seed();
  const sWarpY = seed();
  const sLand = seed();
  const sRidge = seed();
  const sElev = seed();
  const sMoist = seed();
  const sTemp = seed();
  const sForest = seed();
  const sPair = seed();
  const sMeander = seed();

  // --- 1. Plates -----------------------------------------------------------
  const plateArea = PLATE_AREA[world.landform];
  const nPlates = Math.max(6, Math.min(70, Math.round(N / plateArea)));
  const spacing = Math.sqrt(N / nPlates);
  const px: number[] = [];
  const py: number[] = [];
  for (let i = 0; i < nPlates; i++) {
    // Best-candidate sampling: even spread, still seeded.
    let bx = 0;
    let by = 0;
    let bd = -1;
    for (let k = 0; k < 10; k++) {
      const cx = rng.next() * w;
      const cy = rng.next() * h;
      let md = Infinity;
      for (let j = 0; j < i; j++) md = Math.min(md, wdx(px[j]! - cx) ** 2 + (py[j]! - cy) ** 2);
      if (md > bd) {
        bd = md;
        bx = cx;
        by = cy;
      }
    }
    px.push(bx);
    py.push(by);
  }
  // Warped Voronoi: per tile distance to every plate (plates ≤ 70, tiles ≤ 3072).
  const warpAmp = spacing * 0.55;
  const dist = new Float32Array(N * nPlates);
  const nearest = new Int16Array(N);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const qx = x + (fbm(x, y, 3, 0.08, sWarpX, P) - 0.5) * 2 * warpAmp;
      const qy = y + (fbm(x, y, 3, 0.08, sWarpY, P) - 0.5) * 2 * warpAmp;
      let best = 0;
      let bestD = Infinity;
      for (let p = 0; p < nPlates; p++) {
        const d = Math.sqrt(wdx(qx - px[p]!) ** 2 + (qy - py[p]!) ** 2);
        dist[i * nPlates + p] = d;
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      nearest[i] = best;
    }
  }
  // Plate areas + adjacency.
  const pArea = new Array(nPlates).fill(0);
  const adj: Set<number>[] = Array.from({ length: nPlates }, () => new Set<number>());
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = nearest[y * w + x]!;
      pArea[a]++;
      if (x + 1 < w || wrap) {
        const b = nearest[y * w + ((x + 1) % w)]!;
        if (b !== a) (adj[a]!.add(b), adj[b]!.add(a));
      }
      if (y + 1 < h) {
        const b = nearest[(y + 1) * w + x]!;
        if (b !== a) (adj[a]!.add(b), adj[b]!.add(a));
      }
    }
  }
  // How "interior" a plate centre is (0 at the rim, 1 at the centre).
  const interior = (p: number) => {
    const ex = wrap ? 1 : Math.min(px[p]!, w - px[p]!) / (w / 2);
    const ey = Math.min(py[p]!, h - py[p]!) / (h / 2);
    return Math.min(ex * 1.15, ey * 1.35, 1);
  };

  // --- 2. Continental plates (land form) -------------------------------------
  const landFrac = LAND_FRACTION[world.landmass];
  const targetArea = N * landFrac * 1.08; // the land percentile trims the rest
  const cont = new Int16Array(nPlates).fill(-1);
  let contArea = 0;
  const addPlate = (p: number, c: number) => {
    cont[p] = c;
    contArea += pArea[p]!;
  };
  const touchesOther = (p: number, c: number) => [...adj[p]!].some((q) => cont[q]! >= 0 && cont[q] !== c);
  const growCandidates = (c: number, strict: boolean) => {
    const out: number[] = [];
    for (let p = 0; p < nPlates; p++) {
      if (cont[p]! >= 0 || interior(p) < 0.18) continue;
      if (![...adj[p]!].some((q) => cont[q] === c)) continue;
      if (strict && touchesOther(p, c)) continue;
      out.push(p);
    }
    return out;
  };
  const pickBest = (cands: number[], score: (p: number) => number): number => {
    let best = -1;
    let bs = -Infinity;
    for (const p of cands) {
      const s = score(p) + rng.next() * 0.45;
      if (s > bs) {
        bs = s;
        best = p;
      }
    }
    return best;
  };
  const growTo = (c: number, area: number, strict: boolean) => {
    let a = 0;
    for (let p = 0; p < nPlates; p++) if (cont[p] === c) a += pArea[p]!;
    let guard = 0;
    while (a < area && guard++ < nPlates) {
      const cands = growCandidates(c, strict);
      if (!cands.length) break;
      const p = pickBest(cands, interior);
      addPlate(p, c);
      a += pArea[p]!;
    }
  };
  const seedPlate = (avoidDist: number): number => {
    // Interior plate far from existing land.
    const cands: number[] = [];
    for (let p = 0; p < nPlates; p++) {
      if (cont[p]! >= 0 || interior(p) < 0.22) continue;
      if (touchesOther(p, -2)) continue;
      cands.push(p);
    }
    if (!cands.length) return -1;
    return pickBest(cands, (p) => {
      let md = Infinity;
      for (let q = 0; q < nPlates; q++) {
        if (cont[q]! < 0) continue;
        md = Math.min(md, Math.hypot(wdx(px[p]! - px[q]!), py[p]! - py[q]!));
      }
      return (md === Infinity ? 0 : Math.min(md, avoidDist) / avoidDist) * 1.5 + interior(p) * 0.5;
    });
  };

  if (world.landform === 'pangaea') {
    const p0 = pickBest(
      Array.from({ length: nPlates }, (_, i) => i),
      (p) => interior(p) * 3
    );
    addPlate(p0, 0);
    growTo(0, targetArea, false);
  } else if (world.landform === 'continents') {
    const k = N >= 1700 ? 3 : 2;
    for (let c = 0; c < k; c++) {
      const s = seedPlate(Math.max(w, h));
      if (s >= 0) addPlate(s, c);
    }
    // Round-robin growth keeps continents similar; strict = always an ocean between them.
    for (let round = 0; round < nPlates && contArea < targetArea; round++) {
      let grew = false;
      for (let c = 0; c < k && contArea < targetArea; c++) {
        const cands = growCandidates(c, true);
        if (!cands.length) continue;
        addPlate(pickBest(cands, interior), c);
        grew = true;
      }
      if (!grew) break;
    }
  } else if (world.landform === 'varied') {
    const shares = [0.4, 0.24, 0.14, 0.08];
    let c = 0;
    for (const share of shares) {
      const s = seedPlate(spacing * 3);
      if (s < 0) break;
      addPlate(s, c);
      growTo(c, targetArea * share, true);
      c++;
    }
    // Scatter single-plate islands until the land budget is met.
    for (let guard = 0; guard < nPlates && contArea < targetArea; guard++) {
      const s = seedPlate(spacing * 2);
      if (s < 0) break;
      addPlate(s, c++);
    }
  } else {
    // Archipelago: many islands, each its own "continent" (sea channels between them).
    let c = 0;
    for (let guard = 0; guard < nPlates * 2 && contArea < targetArea; guard++) {
      let cands: number[] = [];
      for (let p = 0; p < nPlates; p++) if (cont[p]! < 0 && interior(p) >= 0.12) cands.push(p);
      if (!cands.length) break;
      // Open sea between islands where possible; touching plates still get a strait.
      const apart = cands.filter((q) => !touchesOther(q, -2));
      if (apart.length) cands = apart;
      const p = pickBest(cands, (q) => interior(q) * 0.6);
      addPlate(p, c);
      // Some islands are two plates, so a few are big enough for a real empire.
      if (rng.next() < 0.5) {
        const g = growCandidates(c, true);
        if (g.length) addPlate(g[rng.int(g.length)]!, c);
      }
      c++;
    }
  }
  // Short of land (crowded plates): let the existing landmasses grow into the gaps.
  for (let guard = 0; guard < nPlates && contArea < targetArea * 0.92; guard++) {
    let grew = false;
    const ids = [...new Set(Array.from(cont).filter((c) => c >= 0))];
    for (const c of ids) {
      if (contArea >= targetArea * 0.92) break;
      const cands = growCandidates(c, true);
      if (!cands.length) continue;
      addPlate(pickBest(cands, interior), c);
      grew = true;
    }
    if (!grew) break;
  }
  // Degenerate fallback: never an empty world.
  if (contArea === 0) addPlate(nearest[(h >> 1) * w + (w >> 1)]!, 0);

  // Converging plate pairs raise mountain ranges.
  const converging = (a: number, b: number, p: number) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    return hash2(lo, hi, sPair) < p;
  };

  // --- 3. Land signal + elevation -------------------------------------------
  const coastW = spacing * (world.landform === 'archipelago' ? 0.5 : 0.62);
  const noiseAmp = world.landform === 'archipelago' ? 0.36 : world.landform === 'pangaea' ? 0.26 : 0.3;
  const ageRugged = world.age === 3 ? 1.25 : world.age === 5 ? 0.75 : 1;
  const landSig = new Float32Array(N);
  const inlandArr = new Float32Array(N);
  const upliftArr = new Float32Array(N);
  const mx = w >= 32 ? 2 : 1;
  /** Round worlds: polar sea on rows 1 and h-2 (rows 0 and h-1 become glacier). */
  const my = wrap ? 2 : 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const a = nearest[i]!;
      const ca = cont[a]!;
      const dA = dist[i * nPlates + a]!;
      let dCoast = Infinity; // Voronoi distance to the nearest land/sea plate boundary
      let dOther = Infinity; // … to another landmass's plate (a sea strait goes there)
      let dRidge = Infinity; // … to a converging boundary inside the same landmass
      let convCoast = false;
      for (let p = 0; p < nPlates; p++) {
        if (p === a) continue;
        const bd = (dist[i * nPlates + p]! - dA) / 2;
        const cp = cont[p]!;
        if (ca >= 0) {
          if (cp < 0) {
            if (bd < dCoast) {
              dCoast = bd;
              convCoast = converging(a, p, 0.4);
            }
          } else if (cp !== ca) dOther = Math.min(dOther, bd);
          else if (bd < dRidge && converging(a, p, 0.7)) dRidge = bd;
        } else if (cp >= 0 && bd < dCoast) dCoast = bd;
      }
      if (dCoast === Infinity) dCoast = spacing * 3;
      let s: number;
      // A step at the plate edge makes it the natural coastline; noise roughens it.
      if (ca >= 0) {
        s = 0.58 + 0.42 * smoothstep(0, coastW, dCoast);
        if (dOther < Infinity) s = Math.min(s, 0.9 * smoothstep(0, 4, dOther) + 0.1 * smoothstep(0, coastW, dCoast));
        dCoast = Math.min(dCoast, dOther);
      } else s = 0.42 - 0.42 * smoothstep(0, coastW, dCoast);
      let v = s * (1 - noiseAmp) + fbm(x, y, 4, 0.11, sLand, P) * noiseAmp;
      // Ocean rim: flat maps are ringed by sea so landmasses never hug the border;
      // round worlds only keep the polar sea (the seam is open water or land alike).
      const ey = Math.min(y, h - 1 - y);
      if (wrap) {
        if (ey < my) v = -1;
        else v -= (1 - smoothstep(my, my + 2, ey)) * 0.1;
      } else {
        const ex = Math.min(x, w - 1 - x);
        if (ex < mx || ey < 1) v = -1;
        else v -= (1 - smoothstep(mx, mx + 3, ex)) * 0.18 + (1 - smoothstep(1, 3, ey)) * 0.1;
      }
      landSig[i] = v;
      inlandArr[i] = ca >= 0 ? smoothstep(0, coastW * 1.6, dCoast) : 0;
      let up = dRidge < Infinity ? Math.exp(-((dRidge / 1.25) ** 2)) : 0;
      if (ca >= 0 && convCoast) up = Math.max(up, 0.75 * Math.exp(-(((dCoast - 2.2) / 1.3) ** 2)));
      upliftArr[i] = up;
    }
  }
  // Archipelago straits flood some coast later, so threshold a little more land up front.
  const landThr = percentile(Array.from(landSig), 1 - landFrac * (world.landform === 'archipelago' ? 1.12 : 1));
  const land = new Uint8Array(N);
  for (let i = 0; i < N; i++) land[i] = landSig[i]! > landThr ? 1 : 0;

  // Coast tidy: majority smoothing, drop specks (islands < 3) and 1–2 tile puddles.
  smoothLand(land, w, h, mx, wrap);
  // Separate landmasses stay separate for 8-way movement: where land of two different
  // continents (or islands) touches, even corner to corner, the lower tile floods.
  {
    const owner = new Int16Array(N);
    for (let i = 0; i < N; i++) {
      const a = nearest[i]!;
      if (cont[a]! >= 0) owner[i] = cont[a]!;
      else {
        let bp = -1;
        let bd = Infinity;
        for (let p = 0; p < nPlates; p++) {
          if (cont[p]! < 0) continue;
          const d = dist[i * nPlates + p]!;
          if (d < bd) ((bd = d), (bp = p));
        }
        owner[i] = bp >= 0 ? cont[bp]! : 0;
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (let i = 0; i < N; i++) {
        if (!land[i]) continue;
        const x = i % w;
        const y = (i - x) / w;
        forN8(x, y, w, h, (j) => {
          if (!land[i] || !land[j] || owner[j] === owner[i]) return;
          const lower = landSig[j]! < landSig[i]! ? j : i;
          land[lower] = 0;
          changed = true;
        });
      }
      if (!changed) break;
    }
  }
  removeSmallComponents(land, w, h, 1, 3, false, wrap);
  removeSmallComponents(land, w, h, 0, 3, true, wrap);

  const elev = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!land[i]) {
        elev[i] = 0;
        continue;
      }
      const rn = wrap ? noise2(x * pf(0.19), y * pf(0.19), sRidge, pc(0.19)) : noise2(x * 0.19, y * 0.19, sRidge);
      const ridged = (1 - Math.abs(2 * rn - 1)) ** 2;
      const up = upliftArr[i]!;
      elev[i] =
        0.22 * inlandArr[i]! +
        up * (0.45 + 0.55 * ridged) * ageRugged +
        0.28 * ridged * fbm(x, y, 2, 0.07, sRidge + 7, P) * ageRugged +
        0.2 * fbm(x, y, 4, 0.13, sElev, P) +
        0.12 * (landSig[i]! - landThr);
    }
  }

  // --- 4. Relief: mountain ranges flanked by hills --------------------------
  const landIdx: number[] = [];
  for (let i = 0; i < N; i++) if (land[i]) landIdx.push(i);
  const landElev = landIdx.map((i) => elev[i]!);
  const mountainShare = world.age === 3 ? 0.09 : world.age === 5 ? 0.045 : 0.065;
  const hillShare = world.age === 3 ? 0.13 : world.age === 5 ? 0.08 : 0.105;
  const mThr = percentile(landElev, 1 - mountainShare);
  const hThr = percentile(landElev, 1 - mountainShare - hillShare);
  const relief = new Uint8Array(N); // 2 = mountain, 1 = hill
  for (const i of landIdx) relief[i] = elev[i]! >= mThr ? 2 : elev[i]! >= hThr ? 1 : 0;
  // Lone peaks are rare in ranges: most become hills.
  for (const i of landIdx) {
    if (relief[i] !== 2) continue;
    const x = i % w;
    const y = (i - x) / w;
    let mn = 0;
    forN8(x, y, w, h, (j) => {
      if (relief[j] === 2) mn++;
    });
    if (mn === 0 && rng.next() < 0.75) relief[i] = 1;
  }
  // Foothills: flat land touching a range often rises to hills.
  for (const i of landIdx) {
    if (relief[i] !== 0) continue;
    const x = i % w;
    const y = (i - x) / w;
    let mn = 0;
    forN4(x, y, w, h, (j) => {
      if (relief[j] === 2) mn++;
    });
    if (mn > 0 && elev[i]! > hThr * 0.8 && rng.next() < 0.45) relief[i] = 1;
  }

  // --- 5. Climate: temperature + wind-borne rain ----------------------------
  const tShift = world.temperature === 'cool' ? -0.08 : world.temperature === 'warm' ? 0.1 : 0;
  const half = (h - 1) / 2;
  const latOf = (y: number) => Math.abs(y - half) / half;
  const temp = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const lat = latOf(y);
      const lapse = relief[i] === 2 ? 0.14 : relief[i] === 1 ? 0.06 : 0;
      temp[i] = 1.02 - lat * 1.12 + tShift - lapse + (fbm(x, y, 2, 0.15, sTemp, P) - 0.5) * 0.14;
    }
  }
  const rain = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    const lat = latOf(y);
    // Trade winds (tropics) and polar easterlies blow from the east; westerlies between.
    const fromWest = lat > 0.3 && lat < 0.72;
    let carry = 1;
    let prevE = 0;
    // Round worlds: start the sweep over open sea so the air crossing the seam is moist.
    let k0 = 0;
    if (wrap) {
      for (let k = 0; k < w; k++) {
        const x = fromWest ? k : w - 1 - k;
        if (!land[y * w + x]) {
          k0 = k;
          break;
        }
      }
    }
    for (let kk = 0; kk < w; kk++) {
      const k = (kk + k0) % w;
      const x = fromWest ? k : w - 1 - k;
      const i = y * w + x;
      if (!land[i]) {
        carry = Math.min(1, carry + 0.3);
        prevE = 0;
        continue;
      }
      const e = elev[i]!;
      const oro = Math.max(0, e - prevE) * 1.6 + (relief[i] === 2 ? 0.45 : relief[i] === 1 ? 0.15 : 0);
      const fall = carry * Math.min(0.9, 0.13 + oro);
      rain[i] = fall;
      carry = Math.max(0, carry - fall) + 0.025; // plants recycle a little moisture
      prevE = e;
    }
  }
  const moistRaw = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    const lat = latOf(y);
    // Wet equator, dry horse latitudes (~25–35°), wetter mid-latitudes, dry poles.
    const band = 0.22 * Math.exp(-((lat / 0.16) ** 2)) - 0.16 * Math.exp(-(((lat - 0.34) / 0.1) ** 2)) + 0.08 * Math.exp(-(((lat - 0.6) / 0.14) ** 2));
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!land[i]) continue;
      // Rain (smoothed) + coast proximity + banding + noise.
      let r = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = wrap ? (x + dx + w) % w : x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          r += land[j] ? rain[j]! : 0.25;
          n++;
        }
      }
      moistRaw[i] = (r / n) * 1.2 + band + (fbm(x, y, 3, 0.12, sMoist, P) - 0.5) * 0.35;
    }
  }
  // Rank-normalize over land so proportions are stable, then shift by climate.
  const mShift = world.climate === 'arid' ? -0.14 : world.climate === 'wet' ? 0.14 : 0;
  const moist = new Float32Array(N);
  {
    const order = landIdx.slice().sort((a, b) => moistRaw[a]! - moistRaw[b]!);
    order.forEach((i, r) => (moist[i] = r / Math.max(1, order.length - 1) + mShift));
  }

  // --- 6. Biomes -------------------------------------------------------------
  const forestAge = world.age === 3 ? 0.03 : world.age === 5 ? -0.03 : 0;
  const terr: Terrain[] = new Array(N).fill('ocean');
  for (const i of landIdx) {
    const x = i % w;
    const y = (i - x) / w;
    const t = temp[i]!;
    const m = moist[i]!;
    // Deserts respond to climate at half strength, so wet worlds keep a few.
    const md = m - mShift * 0.5;
    const fnz = (fbm(x, y, 3, 0.16, sForest, P) - 0.5) * 0.36; // clusters forests
    let tt: Terrain;
    if (relief[i] === 2) tt = 'mountains';
    else if (t < 0.06) tt = 'glacier';
    else if (relief[i] === 1) tt = t < 0.14 ? 'tundra' : 'hills';
    else if (t < 0.2) tt = m + fnz > 0.86 ? 'forest' : 'tundra';
    else if (t > 0.78) {
      // Tropics: desert → savanna plains → grassland → jungle, swamp in wet lowlands.
      if (md < 0.16) tt = 'desert';
      else if (m < 0.34) tt = 'plains';
      else if (m + fnz < 0.6) tt = 'grassland';
      else if (md > 0.88 && elev[i]! < hThr * 0.6) tt = 'swamp';
      else tt = m + fnz > 0.7 ? 'jungle' : 'forest';
    } else {
      const dry = t > 0.55 ? 0.11 : 0.05;
      if (md < dry) tt = 'desert';
      else if (m < 0.36) tt = t < 0.32 ? (m < 0.18 ? 'tundra' : 'plains') : 'plains';
      else if (m + fnz < 0.64 - forestAge) tt = 'grassland';
      else if (md > 0.93 && elev[i]! < hThr * 0.55) tt = 'swamp';
      else tt = 'forest';
    }
    terr[i] = tt;
  }
  // Soften single-tile biome speckles (flat biomes only).
  const flat = (t: Terrain) => t !== 'ocean' && t !== 'mountains' && t !== 'hills';
  for (const i of landIdx) {
    if (!flat(terr[i]!)) continue;
    const x = i % w;
    const y = (i - x) / w;
    const counts = new Map<Terrain, number>();
    let same = 0;
    forN8(x, y, w, h, (j) => {
      const tj = terr[j]!;
      if (tj === terr[i]) same++;
      if (flat(tj)) counts.set(tj, (counts.get(tj) ?? 0) + 1);
    });
    if (same > 0) continue;
    let best: Terrain | null = null;
    let bc = 0;
    for (const [k, v] of counts) if (v > bc) ((bc = v), (best = k));
    if (best && bc >= 4) terr[i] = best;
  }

  // MAP-10: round worlds cap both poles with a row of glacier (Civ II arctic).
  if (wrap) {
    for (const y of [0, h - 1]) {
      for (let x = 0; x < w; x++) {
        land[y * w + x] = 1;
        terr[y * w + x] = 'glacier';
      }
    }
  }

  // --- 7. Lakes: a few inland basins ------------------------------------------
  const oceanDist = distanceToOcean(land, w, h);
  const lakeTarget = Math.round(landIdx.length / 380 + (world.climate === 'wet' ? 1 : 0) - (world.climate === 'arid' ? 1 : 0));
  {
    const cands = landIdx
      .filter((i) => oceanDist[i]! >= 3 && terr[i] !== 'mountains' && terr[i] !== 'glacier' && terr[i] !== 'desert')
      .sort((a, b) => elev[a]! - moist[a]! * 0.1 - (elev[b]! - moist[b]! * 0.1));
    let made = 0;
    const lakeTiles: number[] = [];
    for (const c of cands) {
      if (made >= lakeTarget) break;
      if (!land[c]) continue;
      const cx = c % w;
      const cy = (c - cx) / w;
      if (lakeTiles.some((j) => Math.max(Math.abs(wdx((j % w) - cx)), Math.abs(((j - (j % w)) / w) - cy)) < 6)) continue;
      const want = 2 + rng.int(4);
      const cells = [c];
      const seen = new Set([c]);
      for (let k = 0; k < cells.length && cells.length < want; k++) {
        const ci = cells[k]!;
        const x = ci % w;
        const y = (ci - x) / w;
        const nb: number[] = [];
        forN4(x, y, w, h, (j) => {
          if (!seen.has(j) && land[j] && oceanDist[j]! >= 2 && terr[j] !== 'mountains') nb.push(j);
        });
        nb.sort((a, b) => elev[a]! - elev[b]!);
        for (const j of nb.slice(0, 2)) {
          seen.add(j);
          if (cells.length < want) cells.push(j);
        }
      }
      if (cells.length < 2) continue;
      for (const j of cells) {
        land[j] = 0;
        terr[j] = 'ocean';
        lakeTiles.push(j);
      }
      made++;
    }
  }

  // --- 8. Tiles ---------------------------------------------------------------
  const tiles: Tile[][] = [];
  for (let y = 0; y < h; y++) {
    tiles[y] = [];
    for (let x = 0; x < w; x++) {
      tiles[y]![x] = {
        x,
        y,
        terrain: terr[y * w + x]!,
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

  // --- 9. Rivers --------------------------------------------------------------
  const flowDir = carveRivers(tiles, w, h, land, elev, moist, oceanDist, world, rng, sMeander, wrap);
  const map: GameMap = { width: w, height: h, tiles, wrap };
  computeRiverMasks(map, flowDir);

  // --- 10. Specials -----------------------------------------------------------
  placeSpecials(map, rng);
  return map;
}

/** Grid helpers wrap in x while a round world is being generated (createMap is synchronous). */
let genWrap = false;

/** Land tiles per special resource (Civ II ≈ 1 in 12). */
export const LAND_TILES_PER_SPECIAL = 12;
/** Near-shore ocean tiles per Fish/Whales. */
export const COAST_TILES_PER_SPECIAL = 10;

// ---------------------------------------------------------------------------
// Rivers
// ---------------------------------------------------------------------------

/**
 * Drainage graph by priority flood from the sea (and lakes): every land tile gets one
 * downstream neighbour (N/E/S/W) and water always reaches open water, so there are no
 * stuck rivers. Springs sit in wet highlands; each river follows the graph down and
 * joins any river it meets (tributaries). Returns the downstream bit per river tile.
 */
function carveRivers(
  tiles: Tile[][],
  w: number,
  h: number,
  land: Uint8Array,
  elev: Float32Array,
  moist: Float32Array,
  oceanDist: Int16Array,
  world: WorldOptions,
  rng: RNG,
  sMeander: number,
  wrap = false
): number[][] {
  const N = w * h;
  const flowDir: number[][] = Array.from({ length: h }, () => Array(w).fill(0));
  const down = new Int32Array(N).fill(-1);
  const downBit = new Uint8Array(N);
  const done = new Uint8Array(N);
  const heap = new MinHeap();
  for (let i = 0; i < N; i++) {
    if (!land[i]) {
      done[i] = 1;
      heap.push(-1, i);
    }
  }
  // Tiny jitter so flat plains meander instead of running in straight lines.
  const key = (i: number) => {
    const x = i % w;
    const y = (i - x) / w;
    const cells = Math.max(1, Math.round(w * 0.7));
    const f = wrap ? cells / w : 0.7;
    return elev[i]! + (noise2(x * f, y * f, sMeander, wrap ? cells : 0) - 0.5) * 0.1;
  };
  while (heap.size) {
    const [pri, i] = heap.pop();
    const x = i % w;
    const y = (i - x) / w;
    for (const { dx, dy, bit } of RIVER_DIRS) {
      const nx = wrap ? (x + dx + w) % w : x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (done[j]) continue;
      done[j] = 1;
      down[j] = i;
      // Neighbour j flows back toward i: the opposite of `bit`.
      downBit[j] = bit === 1 ? 4 : bit === 4 ? 1 : bit === 2 ? 8 : 2;
      heap.push(Math.max(pri, key(j)), j);
    }
  }

  let landCount = 0;
  for (let i = 0; i < N; i++) if (land[i]) landCount++;
  const climateMul = world.climate === 'wet' ? 1.3 : world.climate === 'arid' ? 0.7 : 1;
  const target = Math.max(1, Math.min(24, Math.round((landCount / 60) * climateMul)));

  // Springs: wet highlands (hills / next to mountains / high ground), away from the coast.
  const elevRank = new Float32Array(N);
  {
    const order: number[] = [];
    for (let i = 0; i < N; i++) if (land[i]) order.push(i);
    order.sort((a, b) => elev[a]! - elev[b]!);
    order.forEach((i, r) => (elevRank[i] = r / Math.max(1, order.length - 1)));
  }
  const cands: { i: number; s: number; high: boolean }[] = [];
  for (let i = 0; i < N; i++) {
    if (!land[i]) continue;
    const t = tiles[(i - (i % w)) / w]![i % w]!;
    if (t.terrain === 'mountains' || t.terrain === 'glacier' || t.terrain === 'desert') continue;
    if (oceanDist[i]! < 2) continue;
    let nearMountain = false;
    forN8(i % w, (i - (i % w)) / w, w, h, (j) => {
      if (tiles[(j - (j % w)) / w]![j % w]!.terrain === 'mountains') nearMountain = true;
    });
    const high = t.terrain === 'hills' || nearMountain || elevRank[i]! > 0.7;
    // Lower wet ground can still feed a tributary (not start a river of its own).
    const upland = elevRank[i]! > 0.4 && moist[i]! >= 0.35;
    if (!(high && moist[i]! >= 0.4) && !upland) continue;
    cands.push({ i, high: high && moist[i]! >= 0.4, s: moist[i]! + elevRank[i]! * 0.6 + (nearMountain ? 0.2 : 0) + Math.min(oceanDist[i]!, 7) * 0.1 + rng.next() * 0.5 });
  }

  const isRiver = new Uint8Array(N);
  const trace = (src: number): number[] => {
    const path: number[] = [];
    let i = src;
    let guard = 0;
    while (i >= 0 && land[i] && guard++ < 400) {
      path.push(i);
      if (isRiver[i]) break; // joined another river
      i = down[i]!;
    }
    return path;
  };
  // Tiles to the sea along the drainage graph: long runs make the trunk rivers.
  const toSea = new Int16Array(N).fill(-1);
  const seaLen = (src: number): number => {
    const chain: number[] = [];
    let i = src;
    while (i >= 0 && land[i] && toSea[i]! < 0 && chain.length < 400) {
      chain.push(i);
      i = down[i]!;
    }
    let d = i >= 0 && land[i] ? Math.max(0, toSea[i]!) : 0;
    for (let k = chain.length - 1; k >= 0; k--) toSea[chain[k]!] = ++d;
    return toSea[src]!;
  };
  for (const c of cands) c.s += Math.min(seaLen(c.i), 24) * 0.06;
  cands.sort((a, b) => b.s - a.s);
  const nbrs = (i: number): number[] => {
    const out: number[] = [];
    forN4(i % w, (i - (i % w)) / w, w, h, (j) => out.push(j));
    return out;
  };
  let made = 0;
  let riverTiles = 0;
  const maxTiles = landCount * 0.11;
  // Long trunks first, then tributaries that feed them, then shorter coastal rivers.
  const phases: { minLen: number; want: 'trunk' | 'trib' | 'any'; cap: number }[] = [
    { minLen: 6, want: 'trunk', cap: Math.max(1, Math.round(target * 0.45)) },
    { minLen: 3, want: 'trib', cap: target },
    { minLen: 4, want: 'any', cap: target },
  ];
  for (const { minLen, want, cap } of phases) {
    for (const c of cands) {
      if (made >= cap || riverTiles >= maxTiles) break;
      if (isRiver[c.i] || (!c.high && want !== 'trib')) continue;
      // Springs keep clear of other rivers (tributaries meet them further down).
      const cx = c.i % w;
      const cy = (c.i - cx) / w;
      let crowded = false;
      const SPRING_GAP = want === 'trib' ? 1 : 2;
      for (let dy = -SPRING_GAP; dy <= SPRING_GAP && !crowded; dy++) {
        for (let dx = -SPRING_GAP; dx <= SPRING_GAP; dx++) {
          const xx = wrap ? (cx + dx + w) % w : cx + dx;
          const yy = cy + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h && isRiver[yy * w + xx]) {
            crowded = true;
            break;
          }
        }
      }
      if (crowded) continue;
      const path = trace(c.i);
      let joins = path.length > 0 && isRiver[path[path.length - 1]!] === 1;
      let own = joins ? path.length - 1 : path.length;
      // One channel: a new tile may touch only its neighbours up / down its own path, and
      // at most one tile of another river, where it becomes a tributary (the confluence
      // is the first contact, so rivers never run side by side). No loops folding back on
      // themselves, no 2x2 blobs.
      const pos = new Map<number, number>();
      path.forEach((pi, k) => pos.set(pi, k));
      let clash = false;
      let redirect = -1;
      for (let k = 0; k < own && !clash; k++) {
        const pk = path[k]!;
        const touch: number[] = [];
        for (const j of nbrs(pk)) {
          const q = pos.get(j);
          if (q !== undefined && !isRiver[j]) {
            if (Math.abs(q - k) !== 1) clash = true;
          } else if (isRiver[j]) touch.push(j);
        }
        if (clash || !touch.length) continue;
        if (touch.length > 1 || k < 2) {
          clash = true;
          break;
        }
        if (touch[0] !== path[k + 1]) redirect = touch[0]!;
        own = k + 1;
        joins = true;
      }
      if (clash) continue;
      if ((want === 'trunk' && joins) || (want === 'trib' && !joins)) continue;
      if (own < (joins ? 3 : minLen) || own > 40 || riverTiles + own > maxTiles * 1.2) continue;
      // Rivers run through valleys, never over peaks or ice.
      if (path.slice(0, own).some((pi) => {
        const tr = tiles[(pi - (pi % w)) / w]![pi % w]!.terrain;
        return tr === 'mountains' || tr === 'glacier';
      })) continue;
      if (redirect >= 0) {
        const last = path[own - 1]!;
        const lx = last % w;
        const ly = (last - lx) / w;
        for (const { dx, dy, bit } of RIVER_DIRS) {
          const nx = wrap ? (lx + dx + w) % w : lx + dx;
          if (ly + dy >= 0 && ly + dy < h && nx >= 0 && nx < w && (ly + dy) * w + nx === redirect) {
            down[last] = redirect;
            downBit[last] = bit;
          }
        }
      }
      for (let k = 0; k < own; k++) {
        const pi = path[k]!;
        isRiver[pi] = 1;
        tiles[(pi - (pi % w)) / w]![pi % w]!.river = true;
      }
      riverTiles += own;
      made++;
    }
  }
  for (let i = 0; i < N; i++) {
    if (!isRiver[i]) continue;
    flowDir[(i - (i % w)) / w]![i % w] = downBit[i]!;
  }
  return flowDir;
}

/**
 * Settle the river overlay: riverFlow (downstream bit) and riverMask (N=1 E=2 S=4 W=8:
 * the downstream link plus every tributary that drains in) from the drainage forest in
 * src/game/rivers.ts. With `flowDir` (a fresh map) the generator's flow is used as is;
 * without it (a save, the map editor, a premade world) saved flows are kept and missing
 * ones are inferred from the neighbours and saved masks, so old saves and hand-painted
 * rivers still form one channel per river, never a mesh.
 */
export function computeRiverMasks(map: GameMap, flowDir?: number[][]): void {
  if (flowDir) {
    for (const row of map.tiles) for (const t of row) if (t.river) t.riverFlow = flowDir[t.y]![t.x]!;
  }
  applyRiverGraph(map);
  if (flowDir) {
    for (const row of map.tiles) for (const t of row) if (t.river && !t.riverMask) t.river = false;
  }
}

// ---------------------------------------------------------------------------
// Grid helpers
// ---------------------------------------------------------------------------

function forN4(x: number, y: number, w: number, h: number, fn: (j: number) => void): void {
  if (y > 0) fn((y - 1) * w + x);
  if (x + 1 < w) fn(y * w + x + 1);
  else if (genWrap) fn(y * w);
  if (y + 1 < h) fn((y + 1) * w + x);
  if (x > 0) fn(y * w + x - 1);
  else if (genWrap) fn(y * w + w - 1);
}

function forN8(x: number, y: number, w: number, h: number, fn: (j: number) => void): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const xx = genWrap ? (x + dx + w) % w : x + dx;
      const yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h) fn(yy * w + xx);
    }
  }
}

function percentile(arr: ArrayLike<number>, p: number): number {
  const s = Array.from(arr).sort((a, b) => a - b);
  if (!s.length) return 0;
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(s.length * p)))]!;
}

/** Majority smoothing of the land mask (the ocean rim stays ocean; round worlds have no east/west rim). */
function smoothLand(land: Uint8Array, w: number, h: number, mx: number, wrap = false): void {
  const x0 = wrap ? 0 : mx;
  const y0 = wrap ? 2 : 1;
  for (let pass = 0; pass < 2; pass++) {
    const next = land.slice();
    for (let y = y0; y < h - y0; y++) {
      for (let x = x0; x < w - x0; x++) {
        const i = y * w + x;
        let n = 0;
        forN8(x, y, w, h, (j) => (n += land[j]!));
        if (!land[i] && n >= 6) next[i] = 1;
        else if (land[i] && n <= 1) next[i] = 0;
      }
    }
    land.set(next);
  }
}

/**
 * Flip 4-connected components of `value` smaller than `min` tiles. For water
 * (`lakesOnly`), only enclosed pools are touched — never the open sea.
 */
function removeSmallComponents(land: Uint8Array, w: number, h: number, value: number, min: number, lakesOnly: boolean, wrap = false): void {
  const seen = new Uint8Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || land[s] !== value) continue;
    const comp: number[] = [];
    const stack = [s];
    seen[s] = 1;
    let rim = false;
    while (stack.length) {
      const i = stack.pop()!;
      comp.push(i);
      const x = i % w;
      const y = (i - x) / w;
      if (y === 0 || y === h - 1 || (!wrap && (x === 0 || x === w - 1))) rim = true;
      forN4(x, y, w, h, (j) => {
        if (!seen[j] && land[j] === value) {
          seen[j] = 1;
          stack.push(j);
        }
      });
    }
    if (lakesOnly && rim) continue;
    if (comp.length < min) for (const i of comp) land[i] = value ? 0 : 1;
  }
}

/** Chebyshev distance (tiles) from each tile to the nearest water tile. */
function distanceToOcean(land: Uint8Array, w: number, h: number): Int16Array {
  const N = w * h;
  const d = new Int16Array(N).fill(-1);
  const q: number[] = [];
  for (let i = 0; i < N; i++) if (!land[i]) ((d[i] = 0), q.push(i));
  for (let k = 0; k < q.length; k++) {
    const i = q[k]!;
    forN8(i % w, (i - (i % w)) / w, w, h, (j) => {
      if (d[j] === -1) {
        d[j] = d[i]! + 1;
        q.push(j);
      }
    });
  }
  for (let i = 0; i < N; i++) if (d[i] === -1) d[i] = 99;
  return d;
}

class MinHeap {
  private k: number[] = [];
  private v: number[] = [];
  get size(): number {
    return this.k.length;
  }
  push(key: number, val: number): void {
    const k = this.k;
    const v = this.v;
    k.push(key);
    v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p]! <= k[i]!) break;
      [k[p], k[i]] = [k[i]!, k[p]!];
      [v[p], v[i]] = [v[i]!, v[p]!];
      i = p;
    }
  }
  pop(): [number, number] {
    const k = this.k;
    const v = this.v;
    const top: [number, number] = [k[0]!, v[0]!];
    const lk = k.pop()!;
    const lv = v.pop()!;
    if (k.length) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < k.length && k[l]! < k[m]!) m = l;
        if (r < k.length && k[r]! < k[m]!) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i]!, k[m]!];
        [v[m], v[i]] = [v[i]!, v[m]!];
        i = m;
      }
    }
    return top;
  }
}

// ---------------------------------------------------------------------------
// Noise (seeded gradient noise; no dependencies)
// ---------------------------------------------------------------------------

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Fractal gradient noise in [0,1]. With `period` (a round world's width) each octave's
 * frequency snaps to a whole number of lattice cells around the cylinder, so the noise
 * is continuous across the east–west seam.
 */
function fbm(x: number, y: number, octaves: number, baseFreq: number, seed: number, period = 0): number {
  let e = 0;
  let amp = 1;
  let freq = baseFreq;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    if (period > 0) {
      const cells = Math.max(1, Math.round(period * freq));
      const f = cells / period;
      e += amp * noise2(x * f, y * f, seed + o * 97, cells);
    } else e += amp * noise2(x * freq, y * freq, seed + o * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return e / norm;
}

/** 2D Perlin gradient noise in [0,1] (hashed gradients, quintic fade). */
function noise2(x: number, y: number, salt: number, period = 0): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const g = (ix: number, iy: number, dx: number, dy: number) => {
    // Periodic lattice in x (round worlds): column `period` is column 0 again.
    if (period > 0) ix = ((ix % period) + period) % period;
    const a = hash2(ix, iy, salt) * Math.PI * 2;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const n00 = g(x0, y0, fx, fy);
  const n10 = g(x0 + 1, y0, fx - 1, fy);
  const n01 = g(x0, y0 + 1, fx, fy - 1);
  const n11 = g(x0 + 1, y0 + 1, fx - 1, fy - 1);
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const u = fade(fx);
  const v = fade(fy);
  const a = n00 + (n10 - n00) * u;
  const b = n01 + (n11 - n01) * u;
  return clamp01((a + (b - a) * v) * 0.72 + 0.5);
}

function hash2(x: number, y: number, salt: number): number {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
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
        if (tileAt(map, t.x + dx, t.y + dy)?.special) return true;
      }
    }
    return false;
  };
  const place = (pool: Tile[], target: number) => {
    shuffle(pool);
    let n = 0;
    for (const t of pool) {
      if (n >= target) break;
      const opts = SPECIALS.filter((s) => !s.patterned && s.terrains.includes(t.terrain));
      if (!opts.length || blocked(t)) continue;
      // Fish school in the shallows next to land; whales roam a tile further out.
      // Deserts mostly get oases (the odd oil field); other terrains pick evenly.
      let pick = rng.pick(opts);
      if (t.terrain === 'ocean') {
        const fishOdds = nearLandWithin(map, t.x, t.y, 1) ? 0.8 : 0.3;
        pick = opts.find((o) => o.id === (rng.next() < fishOdds ? 'fish' : 'whales')) ?? pick;
      } else if (t.terrain === 'desert') {
        pick = opts.find((o) => o.id === (rng.next() < 0.65 ? 'oasis' : 'oil')) ?? pick;
      }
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
      const n = tileAt(map, x + dx, y + dy);
      if (n && n.terrain !== 'ocean') return true;
    }
  }
  return false;
}

export function isLand(t: Tile): boolean {
  return t.terrain !== 'ocean' && TERRAIN_YIELD[t.terrain].moveCost < 99;
}

export function revealAround(
  map: GameMap,
  civId: number,
  cx: number,
  cy: number,
  radius: number,
  /** Whole (2r+1)² square (city sight) instead of the rounded disc. */
  square = false
): void {
  const rr = square ? Infinity : radius * radius + 1;
  forEachInRadius(
    map,
    cx,
    cy,
    radius,
    (t) => {
      t.visible[civId] = true;
      t.explored[civId] = true;
    },
    (dx, dy) => dx * dx + dy * dy > rr
  );
}

export function clearVisibility(map: GameMap, civId: number): void {
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      map.tiles[y]![x]!.visible[civId] = false;
    }
  }
}

/**
 * Fair start positions: good 21-tile city radius (food first; river valleys and coasts
 * score extra), room to expand, at least 3 tiles from the map edge, on a sizeable
 * landmass, and spread as far apart as possible. Greedy picks descend a min-distance
 * ladder so every civ gets a comparable spot. Small islands never host a start unless
 * the world is an archipelago, and then every start's island has ≥ 20 land tiles; a
 * landmass hosts at most one civ per ~40 tiles (~28 on archipelagos) while that works.
 */
export function findStartPositions(
  map: GameMap,
  count: number,
  rng: RNG,
  worldChoice?: Partial<WorldChoice> | null
): { x: number; y: number }[] {
  const archipelago = resolveWorld(worldChoice).landform === 'archipelago';
  const { width: w, height: h } = map;
  const at = (x: number, y: number) => tileAt(map, x, y);
  const d8 = (a: { x: number; y: number }, b: { x: number; y: number }) => gcheb(map, a.x, a.y, b.x, b.y);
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
            const nx = wrapX(map, cx + dx);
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
  // Landmass size tiers: try roomy islands first, then settle for smaller ones.
  const tiers = (archipelago ? [30, 20] : [50, 30]).map((t) => Math.min(t, biggest));
  const minComp = tiers[tiers.length - 1]!;
  const perCiv = archipelago ? 28 : 40;
  const capOf = (ci: number) => Math.max(1, Math.floor((compSize[ci] ?? 0) / perCiv));

  const yieldOf = (t: Tile): number => {
    const y = TERRAIN_YIELD[t.terrain];
    let v = y.food * 3 + y.shields * 1.2 + y.trade * 1.2;
    if (t.river) v += 1.5;
    return v;
  };

  const candidates: { x: number; y: number; score: number }[] = [];
  const margin = Math.min(3, Math.floor(Math.min(w, h) / 6));
  // Round worlds have no east/west edge to keep away from.
  const xMargin = map.wrap ? 0 : margin;
  for (let y = margin; y < h - margin; y++) {
    for (let x = xMargin; x < w - xMargin; x++) {
      const t = map.tiles[y]![x]!;
      if (!isLand(t)) continue;
      if (t.terrain !== 'grassland' && t.terrain !== 'plains' && t.terrain !== 'hills') continue;
      if ((compSize[comp[y * w + x]!] ?? 0) < minComp) continue;
      let score = 0;
      let land = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
          const n = at(x + dx, y + dy);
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
          const n = at(x + dx, y + dy);
          if (n && isLand(n) && n.terrain !== 'mountains') room++;
        }
      }
      score += Math.min(room, 70) * 0.4;
      if (t.river) score += 4;
      // Harbour: coastal capitals can build ships and work the sea.
      if (isCoastal(map, x, y)) score += 3;
      // Archipelago: favour the bigger islands (room for a real empire).
      if (archipelago) score += Math.min(compSize[comp[y * w + x]!] ?? 0, 90) * 0.12;
      if (t.terrain === 'grassland' || t.terrain === 'plains' || t.terrain === 'hills') score += 2;
      candidates.push({ x, y, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);

  const landTiles = compSize.reduce((a, b) => a + b, 0);
  let minDist = Math.max(5, Math.floor(Math.sqrt(landTiles / Math.max(1, count)) * 1.3));
  let starts: { x: number; y: number }[] = [];
  const startMinDist = minDist;
  const ladder = [
    ...tiers.map((tier) => ({ tier, capped: true })),
    ...tiers.map((tier) => ({ tier, capped: false })),
  ];
  for (const { tier, capped } of ladder) {
    const pool = candidates.filter((c) => (compSize[comp[c.y * w + c.x]!] ?? 0) >= tier);
    for (minDist = startMinDist; minDist >= 3; minDist--) {
      // Consider only reasonably good spots so starts are comparable.
      const top = pool[0]?.score ?? 0;
      for (const floor of [0.85, 0.75, 0.6, 0]) {
        starts = [];
        const used = new Map<number, number>();
        for (const c of pool) {
          if (c.score < top * floor) break;
          const ci = comp[c.y * w + c.x]!;
          if (capped && (used.get(ci) ?? 0) >= capOf(ci)) continue;
          if (starts.every((s) => d8(s, c) >= minDist)) {
            starts.push({ x: c.x, y: c.y });
            used.set(ci, (used.get(ci) ?? 0) + 1);
            if (starts.length >= count) break;
          }
        }
        if (starts.length >= count) break;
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
        if (d8(c, cur) > 4) continue;
        if (c.score <= sc(best)) continue;
        const ok = starts.every(
          (s, j) => j === wi || d8(s, c) >= Math.max(4, minDist - 1)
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
          const n = at(p.x + dx, p.y + dy);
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
      jungle: 'grassland',
      tundra: 'plains',
      glacier: 'tundra',
      plains: 'grassland',
    };
    for (const st of starts) {
      let guard = 0;
      while (radiusScore(st) < target && guard++ < 40) {
        let worst: Tile | null = null;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
            const n = at(st.x + dx, st.y + dy);
            if (!n || !upgrade[n.terrain]) continue;
            if (!worst || yieldOf(n) < yieldOf(worst)) worst = n;
          }
        }
        if (!worst) break;
        worst.terrain = upgrade[worst.terrain]!;
        if (worst.special && !SPECIALS.some((sp) => sp.id === worst!.special && sp.terrains.includes(worst!.terrain))) {
          worst.special = null;
        }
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
    const n = tileAt(map, x + dx, y + dy);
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
      const n = tileAt(map, x + dx, y + dy);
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
        if (!tileAt(map, c.x, c.y)?.river) continue;
        seen.add(k);
        size++;
        for (const { dx, dy } of RIVER_DIRS) {
          const n = tileAt(map, c.x + dx, c.y + dy);
          if (n?.river) q.push({ x: n.x, y: n.y });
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
