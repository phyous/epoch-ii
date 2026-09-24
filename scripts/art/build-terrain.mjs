/**
 * Epoch II — terrain tile set (original pixel art, deterministic).
 *
 *   node scripts/art/build-terrain.mjs      (also run by `npm run assets`)
 *
 * Writes
 *   public/assets/terrain_atlas.png + .json   base tiles, feature sprites, blend / shore /
 *                                             surf / feather masks, grid line (runtime atlas)
 *   public/assets/terrain_river_sheet.png + .json   river overlay by riverMask + delta mouths
 *   public/assets/terrain_<t>.png              single 64×32 preview tiles (CSS backdrops, fallback)
 *   public/assets/unexplored.png, fog.png      (same decisions as the visual pass)
 *   docs/art/contact-terrain.png               contact sheet (variants, transitions, coast, rivers)
 *
 * Tile geometry: 64×32 iso diamond, centre (32,16). Edges are named by the map neighbour
 * across them: N = (x, y-1) top-right, E = (x+1, y) bottom-right, S = (x, y+1) bottom-left,
 * W = (x-1, y) top-left. Corners (tips): T = (x-1,y-1), R = (x+1,y-1), B = (x+1,y+1),
 * L = (x-1,y+1). Mask frame order everywhere: N E S W T R B L.
 *
 * Feature frames are 64×48: the tile diamond sits in rows 16..47, so tall features (trees,
 * peaks) may rise up to 16 px into the tile behind. The renderer draws them in a second
 * painter's-order pass, after every base tile of the chunk.
 *
 * Base textures are built from noise that is periodic on the iso lattice, blended from a
 * shared field at the edges to a per-variant field in the middle: tiles of one terrain meet
 * seamlessly whatever variants they are, so a large area shows no grid.
 *
 * Light comes from the top-left (hi on upper/left faces, dark on lower/right).
 */
import path from 'path';
import fs from 'fs';
import { Frame, grid, stamp, outline, writePNG, blit, text, textWidth, scaleFrame, ROOT, OUT } from './lib.mjs';

const TW = 64, TH = 32, FH = 48;
const hex = (h, a = 255) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];

/* ------------------------------------------------------------------ */
/* Deterministic randomness                                            */
/* ------------------------------------------------------------------ */
function hash(x, y, s = 0) {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (e0, e1, v) => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Smooth noise periodic on the iso tile lattice (shift by (32,16) or (32,-16) = same value),
 * so a texture built from it tiles seamlessly. Returns f(x, y) in ~[0,1].
 */
function latticeNoise(seed, { terms = 7, maxF = 3, fine = 0 } = {}) {
  const r = rng(seed);
  const comps = [];
  const add = (lo, hi, n, ampK) => {
    let tries = 0;
    while (comps.length < n && tries++ < 200) {
      const m = Math.round(lo + r() * (hi - lo)) * (r() < 0.5 ? -1 : 1);
      const k = Math.round(r() * hi) * (r() < 0.5 ? -1 : 1);
      if (Math.abs(m) + Math.abs(k) < lo) continue;
      comps.push({ m, k, ph: r() * Math.PI * 2, amp: ampK / Math.hypot(m, k) });
    }
  };
  add(1, maxF, terms, 1);
  if (fine) add(maxF, maxF * 2, terms + fine, 0.5);
  const tot = comps.reduce((s, c) => s + c.amp, 0);
  return (x, y) => {
    const a = (x + 0.5) / 64 + (y + 0.5) / 32;
    const b = (x + 0.5) / 64 - (y + 0.5) / 32;
    let s = 0;
    for (const c of comps) s += c.amp * Math.sin(2 * Math.PI * (c.m * a + c.k * b) + c.ph);
    return 0.5 + (0.5 * s) / (tot * 0.55);
  };
}

/* ------------------------------------------------------------------ */
/* Diamond geometry                                                    */
/* ------------------------------------------------------------------ */
const U = (x) => (x + 0.5 - 32) / 32;
const V = (y) => (y + 0.5 - 16) / 16;
const inside = (x, y, b = 0) => Math.abs(U(x)) + Math.abs(V(y)) <= 1 + b;
/** Vertical-pixel distance from the named edge (0 on it, 16 at the centre). */
function edgeDist(x, y, e) {
  const u = U(x), v = V(y);
  const s = e === 0 ? 1 - u + v : e === 1 ? 1 - u - v : e === 2 ? 1 + u - v : 1 + u + v;
  return s * 16;
}
const CORNER_EDGES = [[0, 3], [0, 1], [1, 2], [2, 3]]; // T R B L
const cornerDist = (x, y, c) => Math.max(edgeDist(x, y, CORNER_EDGES[c][0]), edgeDist(x, y, CORNER_EDGES[c][1]));
/** distance for mask i in N E S W T R B L order */
const maskDist = (x, y, i) => (i < 4 ? edgeDist(x, y, i) : cornerDist(x, y, i - 4));
/** Position along an edge (for wavy boundaries), 0..~64. */
const along = (x, y, i) => (i === 0 || i === 2 ? x + 2 * y : x - 2 * y + 64) * 0.5;
const minEdge = (x, y) => Math.min(edgeDist(x, y, 0), edgeDist(x, y, 1), edgeDist(x, y, 2), edgeDist(x, y, 3));
/** In a 64×48 feature frame (diamond in rows 16..47): inside with a margin in px. */
const inFeat = (x, y, m = 0) => Math.abs(x + 0.5 - 32) / 32 + Math.abs(y + 0.5 - 32) / 16 <= 1 - m / 16;

/* ------------------------------------------------------------------ */
/* Palettes                                                            */
/* ------------------------------------------------------------------ */
const T = {
  ocean: { ramp: ['#153862', '#183e69', '#1a4370', '#1d4876', '#214e7e'], crest: '#2a5c90' },
  shallow: { ramp: ['#23608a', '#276690', '#2b6c96', '#2f729b', '#3479a1'], crest: '#4a90b4' },
  grassland: { ramp: ['#4c7f33', '#528737', '#588f3b', '#5f9740', '#659f46'], tuft: ['#3d6c29', '#78ac4f', '#8cbc5c'] },
  plains: { ramp: ['#9f9044', '#aa9b4b', '#b4a553', '#bdae5c', '#c6b865'], tuft: ['#8a7a36', '#d6c878', '#e2d58a'] },
  forest: { ramp: ['#335a25', '#386129', '#3d682d', '#436f31', '#497736'] },
  jungle: { ramp: ['#23471c', '#274e1f', '#2b5522', '#2f5c25', '#346429'] },
  hills: { ramp: ['#77773f', '#7f8045', '#88894b', '#919252', '#9a9b59'] },
  mountains: { ramp: ['#625b51', '#6a6358', '#726b5f', '#7a7366', '#837b6d'] },
  desert: { ramp: ['#c9a96b', '#d2b476', '#dabe81', '#e1c78c', '#e8d098'], ripple: '#bf9c5e', crest: '#f1dfab' },
  swamp: { ramp: ['#48543a', '#4e5a3e', '#546142', '#5a6746', '#606e4a'] },
  tundra: { ramp: ['#747c68', '#7c846f', '#858c77', '#8e947f', '#979d88'], frost: ['#a9b5b3', '#c6d2d4', '#dde6e8'] },
  glacier: { ramp: ['#bccfdd', '#c8d9e5', '#d4e2ec', '#dfeaf2', '#e9f2f7'], crack: ['#4a6f96', '#7fa2c4', '#ffffff'] },
};
const rgb = (h) => hex(h);
const LAND = ['grassland', 'plains', 'forest', 'hills', 'mountains', 'desert', 'swamp', 'tundra', 'glacier', 'jungle'];
const BASES = ['ocean', 'shallow', ...LAND];
const VARIANTS = 4;
const BLEED = 1.25 / 16;

/* ------------------------------------------------------------------ */
/* Base tiles                                                          */
/* ------------------------------------------------------------------ */
const SHARED = {};
function sharedField(t) {
  const seed = BASES.indexOf(t) * 7919 + 17;
  return (SHARED[t] ??= latticeNoise(seed, { terms: 7, maxF: 3, fine: 3 }));
}

function baseTile(t, v) {
  const pal = T[t].ramp.map(rgb);
  const shared = sharedField(t);
  const own = latticeNoise(BASES.indexOf(t) * 104729 + v * 131 + 5, { terms: 7, maxF: 3, fine: 3 });
  const extra = latticeNoise(BASES.indexOf(t) * 3301 + v * 17 + 99, { terms: 5, maxF: 2 });
  const f = new Frame(TW, TH);
  const water = t === 'ocean' || t === 'shallow';
  const contrast = water ? 0.7 : 1;
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inside(x, y, BLEED)) continue;
    const w = smooth(2, 9, minEdge(x, y));
    let n = shared(x, y) * (1 - w) + own(x, y) * w;
    n = 0.5 + (n - 0.5) * contrast;
    let idx = clamp(Math.round(n * 4 + (bayer(x, y) - 0.5) * 0.9), 0, 4);
    const hp = hash(x, y, v * 31 + BASES.indexOf(t));
    if (!water && hp < 0.025) idx = clamp(idx + (hp < 0.012 ? -1 : 1), 0, 4);
    let c = pal[idx];
    // Per-terrain surface character (all lattice-periodic or interior-only).
    const a = (x + 0.5) / 64 + (y + 0.5) / 32;
    const b = (x + 0.5) / 64 - (y + 0.5) / 32;
    if (t === 'desert') {
      // wind ripples: thin wavy lines along one iso axis
      const r = (a * 7 + 0.12 * Math.sin(2 * Math.PI * (2 * b + v * 0.25)) + extra(x, y) * 0.35) % 1;
      if (r < 0.09) c = rgb(T.desert.ripple);
      else if (r > 0.9 && r < 0.96) c = rgb(T.desert.crest);
    } else if (t === 'plains') {
      // grass rows: short light/dark strokes
      const r = (b * 9 + 0.1 * Math.sin(2 * Math.PI * a * 2)) % 1;
      const s = hash((x >> 2) + (y << 4), y, 404 + v);
      if (r < 0.1 && s < 0.5) c = pal[Math.max(0, idx - 1)];
      else if (r > 0.5 && r < 0.58 && s > 0.6) c = pal[Math.min(4, idx + 1)];
    } else if (t === 'tundra') {
      // frost patches (dithered rim)
      const fr = extra(x, y);
      const fp = T.tundra.frost.map(rgb);
      if (fr > 0.8) c = fr > 0.88 ? fp[2] : fp[1];
      else if (fr > 0.74 && bayer(x, y) < (fr - 0.74) / 0.06) c = fp[0];
    } else if (t === 'glacier') {
      // ice-sheet facets: a few planes a shade lighter / darker
      const fa = Math.floor((a * 3 + extra(x, y) * 0.8) % 3);
      if (fa === 0) c = pal[Math.min(4, idx + 1)];
      else if (fa === 2) c = pal[Math.max(0, idx - 1)];
    } else if (t === 'swamp') {
      // damp dark patches
      if (extra(x, y) > 0.72) c = bayer(x, y) < 0.6 ? rgb('#3f5038') : pal[0];
    } else if (water) {
      // calm swell: long low-contrast crest dashes, interior only
      const r = (a * 5 + 0.15 * Math.sin(2 * Math.PI * b * 3 + v)) % 1;
      if (r < 0.06 && hash(x >> 3, y, 77 + v) < 0.55 && minEdge(x, y) > 2) c = rgb(T[t].crest);
    } else if (t === 'mountains' || t === 'hills') {
      if (hp > 0.975) c = pal[0];
    }
    f.set(x, y, c);
  }
  return f;
}

/* ------------------------------------------------------------------ */
/* Sprites (hand-authored ASCII; palette keys are per-sprite)          */
/* ------------------------------------------------------------------ */
const SPR = {
  conifer: grid(`
    ....H....
    ...HLM...
    ...LMD...
    ..HLMMD..
    ...LMD...
    ..HLMMD..
    .HLLMMDD.
    ..LLMDD..
    .HLMMMDD.
    HLLMMMDDD
    ...TTD...
    ...TT....
  `),
  coniferSmall: grid(`
    ...L...
    ..HLM..
    ..LMD..
    .HLMMD.
    ..LMD..
    .HLMMD.
    HLLMMDD
    ...T...
    ...T...
  `),
  broadleaf: grid(`
    ..HHLM...
    .HLLLMMD.
    HLLHLMMDD
    LLLLMMMDD
    .LMMMMDDD
    .MMMDMDD.
    ..DD.DD..
    ....T....
    ...TT....
  `),
  canopy: grid(`
    ....HHL.LL...
    ..HHLLLHLLMM.
    .HLLLMLLLMMMD
    HLLLMMMLMMMDD
    LLMMMMMMMMDDD
    .MMMDMMMMDDD.
    ..MDD.DMDDD..
    ...D...DD....
  `),
  canopySmall: grid(`
    ..HLL.L..
    .HLLMLMM.
    HLLMMMMDD
    LMMMMMDDD
    .MMDMDDD.
    ..D..DD..
  `),
  palm: grid(`
    .HL.....LM.
    L..LL.LM..D
    ....LHM....
    ..LL.TMMD..
    .L...T...D.
    .....T.....
    .....T.....
    ....TT.....
  `),
  reeds: grid(`
    .B...B.
    .B.B.B.
    .L.B.M.
    .L.L.M.
    L..L.M.
    .L.LM..
    ..LLM..
  `),
  reedsSmall: grid(`
    B..B
    L.BM
    L.LM
    .LM.
  `),
  tuft: grid(`
    L.L
    .LM
    .M.
  `),
  tuftWide: grid(`
    L...M
    .L.M.
    .LMM.
  `),
  shrub: grid(`
    .HLM..
    HLLMMD
    LMMMDD
    .MDDD.
  `),
  rock: grid(`
    .LM.
    LMMD
    MDDD
  `),
  iceBlock: grid(`
    ..H...
    .HLM..
    .HLMD.
    HLLMDD
    LLMMDD
  `),
};
const TREE_PAL = {
  H: hex('#6fa84c'), L: hex('#4d8a3a'), M: hex('#346b2c'), D: hex('#224a20'), T: hex('#5a3a1e'),
};
const BROAD_PAL = {
  H: hex('#8cbf55'), L: hex('#62a043'), M: hex('#437d33'), D: hex('#2b5624'), T: hex('#5e3d20'),
};
const JUNGLE_PAL = {
  H: hex('#9ed25a'), L: hex('#62a83c'), M: hex('#3f832c'), D: hex('#1f4a1a'), T: hex('#6b4a26'),
};
const REED_PAL = { B: hex('#6b4526'), L: hex('#a4a95a'), M: hex('#727a3c') };
const tuftPal = (dark, mid, light) => ({ L: hex(light), M: hex(mid), D: hex(dark), H: hex(light) });

/** Stamp a sprite with its own dark outline, onto `dst` so that (fx, fy) = its bottom centre. */
function sprite(dst, g, fx, fy, pal, outlineCol, flip = false) {
  const tmp = new Frame(g.w + 2, g.h + 2);
  stamp(tmp, g, 1, 1, { pal, flip });
  if (outlineCol) outline(tmp, outlineCol);
  blit(dst, tmp, Math.round(fx - tmp.w / 2), Math.round(fy - tmp.h + 1));
}
function shadow(dst, cx, cy, rx, ry, a = 70) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy <= 1 && inFeat(x, y, -0.5)) dst.set(x, y, [12, 18, 8, a]);
  }
}

/** Jittered points inside the feature-frame diamond, sorted back to front. */
function scatter(r, n, minD, margin, tries = 400) {
  const pts = [];
  for (let k = 0; k < tries && pts.length < n; k++) {
    const x = 4 + r() * 56, y = 17 + r() * 30;
    if (!inFeat(x, y, margin)) continue;
    if (pts.some((p) => Math.hypot((p.x - x) * 0.5, p.y - y) < minD)) continue;
    pts.push({ x, y });
  }
  return pts.sort((a, b) => a.y - b.y || a.x - b.x);
}

/* ------------------------------------------------------------------ */
/* Procedural pixel shapes: mounds, peaks, dunes, pools, crevasses     */
/* ------------------------------------------------------------------ */
function mound(dst, cx, by, w, h, seed) {
  const P = { hi: hex('#b6b46e'), li: hex('#a0a05e'), mid: hex('#86874c'), dk: hex('#6a6b3a'), dd: hex('#555630'), ol: hex('#3e3f22') };
  const tmp = new Frame(dst.w, dst.h);
  const r = rng(seed);
  const skew = (r() - 0.5) * 0.3;
  for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) {
    const dx = (x + 0.5 - cx) / w;
    if (Math.abs(dx) > 1) continue;
    const top = by - h * Math.pow(1 - dx * dx, 0.75) * (1 + skew * dx);
    const bot = by + 2.2 * Math.sqrt(1 - dx * dx);
    for (let y = Math.floor(top); y <= Math.ceil(bot); y++) {
      if (y + 0.5 < top || y + 0.5 > bot) continue;
      const vy = (y + 0.5 - top) / Math.max(1, bot - top);
      // light from top-left: left + upper = lit
      const l = -dx * 0.9 - (1 - vy) * 0.35 + 0.1 + (bayer(x, y) - 0.5) * 0.28;
      const c = l > 0.55 ? P.hi : l > 0.2 ? P.li : l > -0.2 ? P.mid : l > -0.55 ? P.dk : P.dd;
      tmp.set(x, y, c);
    }
  }
  // grass flecks on the crown
  for (let k = 0; k < w * 0.8; k++) {
    const x = Math.round(cx - w * 0.7 + r() * w * 1.2);
    const y = Math.round(by - h * 0.55 + r() * h * 0.6);
    if (tmp.alpha(x, y) === 255 && tmp.alpha(x, y - 2) === 255) tmp.set(x, y, hex(r() < 0.5 ? '#7d9a44' : '#9ab458'));
  }
  outline(tmp, P.ol);
  shadow(dst, cx + w * 0.35, by + 1.5, w * 0.9, 2.6, 60);
  blit(dst, tmp, 0, 0);
}

function peak(dst, ax, ay, by, wl, wr, seed, snowK = 0.36) {
  const P = {
    snow: hex('#f5f7f9'), snowS: hex('#c3cfdc'), snowD: hex('#9fb0c2'),
    hi: hex('#b8b0a2'), li: hex('#9d9587'), mid: hex('#857d70'), dk: hex('#625b52'), dd: hex('#4a443d'), ol: hex('#2b2723'),
  };
  const r = rng(seed);
  const tmp = new Frame(dst.w, dst.h);
  const H = by - ay;
  const jag = [];
  for (let y = 0; y <= H + 3; y++) jag.push([(r() - 0.5) * 1.4, (r() - 0.5) * 1.4]);
  const ridgeDrift = (r() - 0.35) * wr * 0.35;
  const snowLine = [];
  for (let x = -40; x <= 40; x++) snowLine.push(H * snowK + (r() - 0.5) * 3 + Math.sin(x * 0.9 + seed) * 1.2);
  for (let y = Math.floor(ay); y <= Math.ceil(by + 1.5); y++) {
    const k = clamp((y + 0.5 - ay) / H, 0, 1.08);
    const j = jag[clamp(Math.round(y - ay), 0, jag.length - 1)];
    const xl = ax - k * wl + j[0] * (k > 0.15 ? 1 : 0);
    const xr = ax + k * wr + j[1] * (k > 0.15 ? 1 : 0);
    const ridge = ax + k * ridgeDrift + Math.sin(k * 7 + seed) * 0.8 * k;
    for (let x = Math.floor(xl); x <= Math.ceil(xr); x++) {
      if (x + 0.5 < xl || x + 0.5 > xr) continue;
      const lit = x + 0.5 < ridge;
      const sl = snowLine[clamp(Math.round(x - ax) + 40, 0, 80)];
      const depth = y + 0.5 - ay;
      let c;
      if (depth < sl) c = lit ? (x + 0.5 < ridge - 2 && depth > 1.5 ? P.snow : P.snow) : depth < sl - 2 ? P.snowS : P.snowD;
      else if (lit) {
        const t = (ridge - (x + 0.5)) / Math.max(1, ridge - xl);
        const strata = (Math.floor(depth * 0.55 + (x - ax) * 0.4) % 4 === 0) && bayer(x, y) < 0.5;
        c = strata ? P.mid : t < 0.35 ? P.hi : P.li;
        if (depth > H * 0.85 && bayer(x, y) < 0.4) c = P.mid;
      } else {
        const t = ((x + 0.5) - ridge) / Math.max(1, xr - ridge);
        const strata = (Math.floor(depth * 0.55 - (x - ax) * 0.4) % 4 === 0) && bayer(x, y) < 0.5;
        c = strata ? P.dd : t < 0.3 ? P.dk : P.dk;
        if (t > 0.7 && bayer(x, y) < 0.5) c = P.dd;
      }
      tmp.set(x, y, c);
    }
  }
  outline(tmp, P.ol);
  shadow(dst, ax + wr * 0.45, by + 1, (wl + wr) * 0.55, 3, 70);
  blit(dst, tmp, 0, 0);
}

function dune(dst, cx, cy, w, h, seed) {
  const crest = hex('#f7e9bc'), lit = hex('#ecd8a2'), sh = hex('#b8955a'), sh2 = hex('#9c7a44');
  const r = rng(seed);
  const bend = (r() - 0.5) * 0.4;
  for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) {
    const dx = (x + 0.5 - cx) / w;
    if (Math.abs(dx) > 1) continue;
    const top = cy - h * (1 - dx * dx) + bend * dx * h;
    const cy0 = Math.round(top);
    if (!inFeat(x, cy0, 1)) continue;
    // windward (lit) face below-left of the crest, lee shadow below-right
    dst.set(x, cy0, crest);
    const lee = Math.round((1 - dx * dx) * 4.2);
    for (let k = 1; k <= lee; k++) if (inFeat(x, cy0 + k, 0.5)) dst.set(x, cy0 + k, dx > -0.2 ? (k === 1 ? sh2 : sh) : lit);
    if (dx < 0.3 && inFeat(x, cy0 - 1, 0.5) && bayer(x, cy0) < 0.5) dst.set(x, cy0 - 1, lit);
  }
}

function pool(dst, cx, cy, rx, seed) {
  const r = rng(seed);
  const blobs = [[cx, cy, rx, rx * 0.5]];
  for (let k = 0; k < 2; k++) blobs.push([cx + (r() - 0.5) * rx * 1.2, cy + (r() - 0.5) * rx * 0.4, rx * (0.5 + r() * 0.4), rx * 0.3]);
  const inB = (x, y) => blobs.some(([bx, by, ax, ay]) => ((x + 0.5 - bx) / ax) ** 2 + ((y + 0.5 - by) / ay) ** 2 <= 1);
  const W = hex('#2f4c49'), W2 = hex('#3b5e59'), HI = hex('#7fa396'), BANK = hex('#3c4629');
  for (let y = Math.floor(cy - rx); y <= cy + rx; y++) for (let x = Math.floor(cx - rx * 2); x <= cx + rx * 2; x++) {
    if (!inFeat(x, y, 1.5)) continue;
    if (inB(x, y)) {
      const top = !inB(x, y - 1);
      const bottom = !inB(x, y + 1);
      dst.set(x, y, top ? BANK : bottom ? HI : (x + y * 2) % 7 === 0 ? W2 : W);
    }
  }
}

function crevasse(dst, x0, y0, len, dir, seed) {
  const r = rng(seed);
  const [dk, mid, hi] = T.glacier.crack.map(rgb);
  let x = x0, y = y0;
  for (let k = 0; k < len; k++) {
    const xi = Math.round(x), yi = Math.round(y);
    if (inFeat(xi, yi, 1.5)) {
      dst.set(xi, yi, dk);
      if (k > 1 && k < len - 2 && inFeat(xi, yi - 1, 1.5)) dst.set(xi, yi - 1, mid);
      if (inFeat(xi, yi + 1, 1)) dst.set(xi, yi + 1, hi);
      if (r() < 0.4 && inFeat(xi + 1, yi, 1.5)) dst.set(xi + 1, yi, mid);
    }
    x += 1;
    y += dir * 0.5 + (r() - 0.5) * 0.9;
  }
}

/* ------------------------------------------------------------------ */
/* Feature frames (64×48)                                              */
/* ------------------------------------------------------------------ */
function featureTile(t, v) {
  const f = new Frame(TW, FH);
  const r = rng(LAND.indexOf(t) * 1000 + v * 37 + 11);
  const seed = LAND.indexOf(t) * 100 + v * 7;
  switch (t) {
    case 'grassland': {
      const [d, m, l] = T.grassland.tuft;
      for (const p of scatter(r, 7 + v, 5, 3)) sprite(f, r() < 0.5 ? SPR.tuft : SPR.tuftWide, p.x, p.y, tuftPal(d, d, m), null, r() < 0.5);
      for (const p of scatter(r, 3, 6, 4)) sprite(f, SPR.tuft, p.x, p.y, tuftPal(d, m, l), null);
      for (const p of scatter(r, 2 + (v & 1), 8, 4)) f.set(Math.round(p.x), Math.round(p.y), hex(r() < 0.5 ? '#e9e2a0' : '#f2f2e4'));
      break;
    }
    case 'plains': {
      const [d, m, l] = T.plains.tuft;
      const shrubs = scatter(r, [1, 2, 0, 1][v], 14, 6);
      for (const p of scatter(r, 7 + (v & 1), 5, 3)) sprite(f, r() < 0.5 ? SPR.tuftWide : SPR.tuft, p.x, p.y, tuftPal(d, d, m), null, r() < 0.5);
      for (const p of shrubs) {
        shadow(f, p.x + 2, p.y + 0.5, 3.5, 1.4, 60);
        sprite(f, SPR.shrub, p.x, p.y, { H: hex('#a2ab52'), L: hex('#86933f'), M: hex('#6c7a32'), D: hex('#556226') }, hex('#44491f'), r() < 0.5);
      }
      for (const p of scatter(r, 3, 6, 3)) sprite(f, SPR.tuft, p.x, p.y, tuftPal(d, m, l), null);
      break;
    }
    case 'forest': {
      const trees = scatter(r, 9 + (v % 2), 5.2, 3.5);
      for (const p of trees) shadow(f, p.x + 3, p.y + 0.5, 4, 1.6, 75);
      trees.forEach((p, i) => {
        const kind = v === 3 && i % 3 === 1 ? 'broadleaf' : (i + v) % 4 === 3 ? 'coniferSmall' : 'conifer';
        sprite(f, SPR[kind], p.x, p.y + 1, kind === 'broadleaf' ? BROAD_PAL : TREE_PAL, hex('#16301a'), r() < 0.3);
      });
      break;
    }
    case 'jungle': {
      // dark understory patches first, then dense canopy, a palm or two
      for (const p of scatter(r, 6, 6, 2)) shadow(f, p.x, p.y, 6, 2.5, 90);
      const pts = scatter(r, 8 + (v % 2), 6, 3.5);
      const palms = new Set([Math.floor(r() * pts.length), v % 2 ? Math.floor(r() * pts.length) : -1]);
      pts.forEach((p, i) => {
        if (palms.has(i)) sprite(f, SPR.palm, p.x, p.y + 1, JUNGLE_PAL, hex('#123212'), r() < 0.5);
        else sprite(f, i % 3 === 2 ? SPR.canopySmall : SPR.canopy, p.x, p.y + 1, JUNGLE_PAL, hex('#123212'), r() < 0.5);
      });
      break;
    }
    case 'hills': {
      const layouts = [
        [[21, 33, 12, 9], [42, 36, 13, 10], [30, 42, 9, 6]],
        [[24, 35, 15, 11], [45, 39, 10, 7]],
        [[18, 36, 10, 7], [36, 32, 13, 10], [44, 41, 9, 6]],
        [[30, 37, 16, 12], [15, 39, 7, 5], [48, 40, 7, 5]],
      ];
      layouts[v].forEach(([cx, by, w, h], k) => mound(f, cx, by, w, h, seed + k));
      for (const p of scatter(r, 3, 6, 2)) if (f.alpha(Math.round(p.x), Math.round(p.y)) === 0) sprite(f, SPR.tuft, p.x, p.y, tuftPal('#5e6a30', '#5e6a30', '#a0a860'), null);
      break;
    }
    case 'mountains': {
      const layouts = [
        [[19, 19, 37, 11, 9], [44, 20, 39, 9, 12], [31, 12, 41, 13, 13]],
        [[23, 11, 39, 13, 15], [45, 22, 41, 10, 9]],
        [[16, 24, 38, 8, 8], [38, 13, 38, 13, 13], [49, 27, 43, 8, 8]],
        [[26, 14, 38, 12, 11], [42, 16, 40, 10, 12], [21, 29, 44, 7, 7]],
      ];
      layouts[v]
        .slice()
        .sort((a, b) => a[2] - b[2])
        .forEach(([ax, ay, by, wl, wr], k) => peak(f, ax, ay, by, wl, wr, seed + k, ay < 18 ? 0.36 : 0.3));
      for (const p of scatter(r, 3, 5, 2)) if (f.alpha(Math.round(p.x), Math.round(p.y)) === 0) sprite(f, SPR.rock, p.x, p.y, { L: hex('#9d9587'), M: hex('#7a7366'), D: hex('#5a544b') }, hex('#2b2723'));
      break;
    }
    case 'desert': {
      const layouts = [
        [[22, 27, 12, 3], [40, 35, 14, 3.5], [24, 41, 9, 2]],
        [[34, 29, 15, 4], [20, 38, 10, 2.5], [45, 42, 8, 2]],
        [[18, 32, 10, 3], [38, 27, 11, 3], [34, 40, 14, 3.5]],
        [[30, 33, 18, 4.5], [46, 41, 8, 2]],
      ];
      layouts[v].forEach(([cx, cy, w, h], k) => dune(f, cx, cy, w, h, seed + k));
      if (v === 2) for (const p of scatter(r, 1, 6, 6)) sprite(f, SPR.rock, p.x, p.y, { L: hex('#c49a64'), M: hex('#a67c4c'), D: hex('#825e38') }, hex('#5a4026'));
      break;
    }
    case 'swamp': {
      const pools = scatter(r, 3 + (v % 2), 9, 4);
      pools.forEach((p, k) => pool(f, p.x, p.y, 3.5 + r() * 2.5, seed + k));
      for (const p of scatter(r, 5 + (v % 2), 6, 2.5)) {
        const small = r() < 0.4;
        sprite(f, small ? SPR.reedsSmall : SPR.reeds, p.x, p.y, REED_PAL, null, r() < 0.5);
      }
      break;
    }
    case 'tundra': {
      for (const p of scatter(r, 5 + v, 6, 3)) sprite(f, r() < 0.6 ? SPR.tuft : SPR.tuftWide, p.x, p.y, tuftPal('#5c6440', '#6e7648', '#b0a766'), null, r() < 0.5);
      for (const p of scatter(r, 2, 8, 4)) sprite(f, SPR.rock, p.x, p.y, { L: hex('#a7a79c'), M: hex('#84857a'), D: hex('#606157') }, hex('#3a3b34'));
      break;
    }
    case 'glacier': {
      const lines = [
        [[10, 30, 20, 1], [30, 38, 18, -1]],
        [[14, 36, 26, -1], [36, 28, 14, 1]],
        [[8, 32, 16, 1], [26, 30, 18, 1], [36, 42, 12, -1]],
        [[18, 26, 28, 1]],
      ];
      lines[v].forEach(([x, y, len, dir], k) => crevasse(f, x, y, len, dir, seed + k));
      for (const p of scatter(r, 2 + (v % 2), 8, 4)) sprite(f, SPR.iceBlock, p.x, p.y, { H: hex('#ffffff'), L: hex('#eef5f9'), M: hex('#bcd2e3'), D: hex('#93b1cd') }, hex('#6d8db0'), r() < 0.5);
      break;
    }
  }
  return f;
}

/* ------------------------------------------------------------------ */
/* Masks: blends, shore, surf, fog feather, grid                       */
/* ------------------------------------------------------------------ */
const wave = (x, y, i, s, amp) => Math.sin(along(x, y, i) * 0.45 + s) * amp + Math.sin(along(x, y, i) * 1.3 + s * 2) * amp * 0.5;

/** Terrain `t`'s base pixels, dithered in along mask i (the neighbour side of the edge is 50%). */
function blendFrame(t, i, base) {
  const f = new Frame(TW, TH);
  const water = t === 'ocean' || t === 'shallow';
  const B = water ? 10 : 7.5;
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inside(x, y)) continue;
    const d = maskDist(x, y, i) + wave(x, y, i, BASES.indexOf(t), 1.3);
    const dens = 0.55 * (1 - d / B);
    if (dens <= 0) continue;
    if (bayer(x, y) * 0.85 + hash(x, y, 5 + i) * 0.15 < dens) f.set(x, y, base.get(x, y));
  }
  return f;
}

const SHORE_OF = {
  grassland: 'sand', plains: 'sand', desert: 'sand', jungle: 'sand', forest: 'sand', swamp: 'mud',
  hills: 'rock', mountains: 'rock', tundra: 'rock', glacier: 'ice',
};
const SHORE_KINDS = ['sand', 'mud', 'rock', 'ice'];
function shoreFrame(kind, i) {
  const f = new Frame(TW, TH);
  const P = {
    sand: ['#e3d198', '#d4bf84', '#c2ab70', '#9f9068'],
    mud: ['#8d8a5c', '#77744c', '#646240', '#4d5a4c'],
    rock: ['#a39d91', '#877f73', '#6a6358', '#4f5657'],
    ice: ['#f4f9fc', '#dce9f2', '#bcd2e3', '#8fb2cf'],
  }[kind].map(rgb);
  const width = kind === 'rock' ? 4.2 : kind === 'ice' ? 3.6 : 4.8;
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inside(x, y, BLEED)) continue;
    const d = maskDist(x, y, i) + wave(x, y, i, SHORE_KINDS.indexOf(kind) * 3 + 1, 0.9);
    const W = i < 4 ? width : width * 0.8;
    if (d > W) continue;
    if (d > W - 1.6 && bayer(x, y) > 0.5) continue;
    let c;
    if (d < 1.1) c = P[3];
    else if (kind === 'rock') {
      const blk = hash(Math.floor(x / 3), Math.floor(y / 2) + (Math.floor(x / 3) & 1), 9);
      c = (x % 3 === 0 && bayer(x, y) < 0.5) ? P[3] : blk < 0.35 ? P[0] : blk < 0.75 ? P[1] : P[2];
    } else if (kind === 'ice') c = d < 2.2 ? P[2] : hash(x, y, 3) < 0.2 ? P[1] : P[0];
    else c = d < 2.1 ? P[2] : hash(x, y, 4) < 0.25 ? P[1] : P[0];
    f.set(x, y, c);
  }
  return f;
}

function surfFrame(i) {
  const f = new Frame(TW, TH);
  const foam = hex('#e4f3f0'), lite = hex('#6fb6cc'), fleck = hex('#a9dbe0');
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inside(x, y, BLEED)) continue;
    const d = maskDist(x, y, i) + wave(x, y, i, 2.1, 0.7);
    if (d < 1.3) { if (bayer(x, y) < 0.8) f.set(x, y, foam); else f.set(x, y, lite); }
    else if (d < 3.4) { if (bayer(x, y) < 0.5 - (d - 1.3) * 0.15) f.set(x, y, lite); }
    else if (d > 5 && d < 6 && hash(Math.floor(along(x, y, i) / 3), i, 21) < 0.3 && bayer(x, y) < 0.6) f.set(x, y, fleck);
  }
  return f;
}

const VOID = [14, 13, 12];
function featherFrame(i) {
  const f = new Frame(TW, TH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inside(x, y, BLEED)) continue;
    const d = maskDist(x, y, i) + wave(x, y, i, 4.2, 1.8);
    const dens = 1.02 - d / 11;
    if (bayer(x, y) * 0.8 + hash(x, y, 31) * 0.2 < dens) f.set(x, y, [...VOID, 255]);
  }
  return f;
}

function gridFrame() {
  const f = new Frame(TW, TH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inside(x, y)) continue;
    // top-left and top-right edges only: each map edge is drawn exactly once
    if (edgeDist(x, y, 0) < 1 || edgeDist(x, y, 3) < 1) f.set(x, y, [10, 10, 8, 70]);
  }
  return f;
}

/* ------------------------------------------------------------------ */
/* Rivers                                                              */
/* ------------------------------------------------------------------ */
const C = { x: 32, y: 16 };
// edge midpoints: N top-right, E bottom-right, S bottom-left, W top-left (riverMask bits 1,2,4,8)
const MID = [{ x: 48, y: 8 }, { x: 48, y: 24 }, { x: 16, y: 24 }, { x: 16, y: 8 }];
const RIV = { bank: hex('#17313f'), water: hex('#3f86bd'), lite: hex('#78b8e0'), glint: hex('#c4e4f4'), damp: [22, 44, 26, 90] };

function cubic(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}
function riverPaths(mask) {
  const paths = [];
  // The channel bends through an off-centre hub, so a run of tiles meanders instead of
  // lining up into a straight canal; the ends stay on the edge midpoints (seamless).
  const hub = { x: C.x + (hash(mask, 7, 1) - 0.5) * 9, y: C.y + (hash(mask, 7, 2) - 0.5) * 4 };
  for (let e = 0; e < 4; e++) {
    if (!(mask & (1 << e))) continue;
    const m = MID[e];
    const dx = m.x - C.x, dy = m.y - C.y;
    const px = -dy / Math.hypot(dx, dy), py = dx / Math.hypot(dx, dy);
    const s = (hash(mask, e, 3) - 0.5) * 8;
    const p1 = { x: hub.x + (m.x - hub.x) * 0.35 + px * s, y: hub.y + (m.y - hub.y) * 0.35 + py * s * 0.5 };
    const p2 = { x: m.x - dx * 0.35, y: m.y - dy * 0.35 };
    const p3 = { x: m.x + dx * 0.12, y: m.y + dy * 0.12 };
    const pts = [];
    for (let k = 0; k <= 72; k++) pts.push(cubic(hub, p1, p2, p3, k / 72));
    paths.push(pts);
  }
  return { paths, hub };
}
function riverFrame(mask) {
  const f = new Frame(TW, TH);
  if (!mask) return f;
  const { paths, hub } = riverPaths(mask);
  const single = [1, 2, 4, 8].includes(mask);
  const hw = 2.2;
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inside(x, y, 0.04)) continue;
    let d = Infinity;
    for (const pts of paths) for (const p of pts) d = Math.min(d, Math.hypot((x + 0.5 - p.x) * 0.8, y + 0.5 - p.y));
    // a spring: small pool at the source
    if (single) d = Math.min(d, Math.hypot((x + 0.5 - hub.x) * 0.5, y + 0.5 - hub.y) - 1.2);
    if (d < hw) {
      let c = RIV.water;
      if (d < 0.95 && hash(x, y, mask) < 0.6) c = RIV.lite;
      if (d < 0.6 && hash(x, y, mask + 40) < 0.12) c = RIV.glint;
      f.set(x, y, c);
    } else if (d < hw + 1) f.set(x, y, RIV.bank);
    else if (d < hw + 2) f.set(x, y, RIV.damp);
  }
  return f;
}
/** River mouth fanning out toward edge e (drawn with the normal frame when that neighbour is sea). */
function deltaFrame(e) {
  const f = new Frame(TW, TH);
  const m = MID[e];
  const dx = m.x - C.x, dy = m.y - C.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;
  const sand = hex('#d9c78e'), sandD = hex('#b9a770'), shallow = hex('#4f98c0');
  const islands = [[0.6, 1.8], [0.8, -4.5], [0.84, 4.8], [0.95, 0.5]];
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inside(x, y, BLEED)) continue;
    const rx = x + 0.5 - C.x, ry = y + 0.5 - C.y;
    const t = (rx * ux + ry * uy) / len; // 0 centre .. 1 edge
    if (t < 0.25) continue;
    const side = -rx * uy + ry * ux; // signed screen offset from the axis
    const hw = 2.2 + Math.pow((t - 0.25) / 0.75, 1.5) * 11;
    const d = Math.abs(side);
    if (d < hw) {
      let c = t > 0.75 ? shallow : RIV.water;
      if (hash(x, y, 90 + e) < 0.12) c = RIV.lite;
      for (const [it, io] of islands) if (Math.hypot((t - it) * 20, side - io) < 1.6) c = t > 0.9 ? sandD : sand;
      f.set(x, y, c);
    } else if (d < hw + 1 && t < 0.97) f.set(x, y, RIV.bank);
  }
  return f;
}

/* ------------------------------------------------------------------ */
/* Unexplored + fog (visual-pass decisions, unchanged)                 */
/* ------------------------------------------------------------------ */
function unexploredTile() {
  const f = new Frame(TW, TH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) if (inside(x, y, BLEED)) f.set(x, y, hash(x, y, 777) < 0.08 ? [22, 20, 17, 255] : [...VOID, 255]);
  return f;
}
function fogTile() {
  const f = new Frame(TW, TH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) if (inside(x, y, BLEED)) f.set(x, y, [14, 18, 30, 128]);
  return f;
}

/* ------------------------------------------------------------------ */
/* Mini renderer (mirrors src/ui/renderer.ts) for the contact sheet    */
/* ------------------------------------------------------------------ */
const EDGE_D = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W
const CORNER_D = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; // T R B L
export const variantOf = (x, y) => {
  let h = Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) % VARIANTS;
};

function renderMini(A, map) {
  // map: { w, h, t: string[][], river: number[][] }
  const { w, h } = map;
  const out = new Frame((w + h) * 32, (w + h) * 16 + 32);
  const ox = h * 32, oy = 24;
  const terr = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? null : map.t[y][x]);
  const isLand = (t) => t && t !== 'ocean';
  const kind = (x, y) => {
    const t = terr(x, y);
    if (t !== 'ocean') return t;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isLand(terr(x + dx, y + dy))) return 'shallow';
    return 'ocean';
  };
  const put = (fr, x, y, yOff = 0) => blit(out, fr, ox + (x - y) * 32 - 32, oy + (x + y) * 16 + yOff);
  const order = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) order.push([x, y]);
  order.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  for (const [x, y] of order) {
    const k = kind(x, y);
    const land = k !== 'ocean' && k !== 'shallow';
    put(A.base[k][variantOf(x, y)], x, y);
    const nk = EDGE_D.map(([dx, dy]) => (terr(x + dx, y + dy) ? kind(x + dx, y + dy) : null));
    const isSea = (q) => q === 'ocean' || q === 'shallow';
    for (let i = 0; i < 8; i++) {
      const [dx, dy] = i < 4 ? EDGE_D[i] : CORNER_D[i - 4];
      if (!terr(x + dx, y + dy)) continue;
      const q = kind(x + dx, y + dy);
      if (i >= 4) {
        const [a, b] = CORNER_EDGES[i - 4];
        if (nk[a] !== k || nk[b] !== k) continue;
      }
      if (q === k) continue;
      if (land && isSea(q)) put(A.shore[SHORE_OF[k]][i], x, y);
      else if (!land && !isSea(q)) put(A.surf[i], x, y);
      else put(A.blend[q][i], x, y);
    }
  }
  for (const [x, y] of order) {
    const t = terr(x, y);
    if (t === 'ocean') continue;
    put(A.feat[t][variantOf(x, y)], x, y, -16);
    const rm = map.river[y][x];
    if (rm) {
      put(A.river[rm], x, y);
      for (let e = 0; e < 4; e++) if (rm & (1 << e) && terr(x + EDGE_D[e][0], y + EDGE_D[e][1]) === 'ocean') put(A.delta[e], x, y);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Build                                                               */
/* ------------------------------------------------------------------ */
export function buildTerrain({ contact = true } = {}) {
  const A = { base: {}, feat: {}, blend: {}, shore: {}, surf: [], feather: [], river: [], delta: [] };
  for (const t of BASES) A.base[t] = Array.from({ length: VARIANTS }, (_, v) => baseTile(t, v));
  for (const t of LAND) A.feat[t] = Array.from({ length: VARIANTS }, (_, v) => featureTile(t, v));
  for (const t of BASES) A.blend[t] = Array.from({ length: 8 }, (_, i) => blendFrame(t, i, A.base[t][0]));
  for (const k of SHORE_KINDS) A.shore[k] = Array.from({ length: 8 }, (_, i) => shoreFrame(k, i));
  A.surf = Array.from({ length: 8 }, (_, i) => surfFrame(i));
  A.feather = Array.from({ length: 8 }, (_, i) => featherFrame(i));
  A.grid = gridFrame();
  A.river = Array.from({ length: 16 }, (_, m) => riverFrame(m));
  A.delta = Array.from({ length: 4 }, (_, e) => deltaFrame(e));

  // ---- atlas: 16 columns of 64 px; 32-px rows first, then 48-px feature rows
  const COLS = 16;
  const small = [];
  for (const t of BASES) A.base[t].forEach((fr, v) => small.push([`base:${t}:${v}`, fr]));
  for (const t of BASES) A.blend[t].forEach((fr, i) => small.push([`blend:${t}:${i}`, fr]));
  for (const k of SHORE_KINDS) A.shore[k].forEach((fr, i) => small.push([`shore:${k}:${i}`, fr]));
  A.surf.forEach((fr, i) => small.push([`surf:${i}`, fr]));
  A.feather.forEach((fr, i) => small.push([`feather:${i}`, fr]));
  small.push(['grid', A.grid]);
  const tall = [];
  for (const t of LAND) A.feat[t].forEach((fr, v) => tall.push([`feat:${t}:${v}`, fr]));
  const smallRows = Math.ceil(small.length / COLS);
  const tallRows = Math.ceil(tall.length / COLS);
  const sheet = new Frame(COLS * TW, smallRows * TH + tallRows * FH);
  const frames = {};
  small.forEach(([name, fr], n) => {
    const x = (n % COLS) * TW, y = Math.floor(n / COLS) * TH;
    blit(sheet, fr, x, y);
    frames[name] = [x, y, TW, TH];
  });
  tall.forEach(([name, fr], n) => {
    const x = (n % COLS) * TW, y = smallRows * TH + Math.floor(n / COLS) * FH;
    blit(sheet, fr, x, y);
    frames[name] = [x, y, TW, FH];
  });
  writePNG(sheet, path.join(OUT, 'terrain_atlas.png'));

  // minimap colours: average of base + feature over the diamond
  const minimap = {};
  for (const t of BASES) {
    const acc = [0, 0, 0];
    let n = 0;
    for (let v = 0; v < VARIANTS; v++) {
      const comp = new Frame(TW, TH);
      blit(comp, A.base[t][v], 0, 0);
      if (A.feat[t]) {
        const fe = A.feat[t][v];
        for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
          const c = fe.get(x, y + 16);
          if (c[3]) comp.set(x, y, c);
        }
      }
      for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
        if (!inside(x, y)) continue;
        const c = comp.get(x, y);
        acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]; n++;
      }
    }
    minimap[t] = acc.map((s) => Math.round(s / n));
  }
  const meta = {
    tileW: TW,
    tileH: TH,
    featureH: FH,
    variants: VARIANTS,
    bases: BASES,
    land: LAND,
    maskOrder: ['N', 'E', 'S', 'W', 'T', 'R', 'B', 'L'],
    shoreOf: SHORE_OF,
    shoreKinds: SHORE_KINDS,
    minimap,
    frames,
  };
  fs.writeFileSync(path.join(OUT, 'terrain_atlas.json'), JSON.stringify(meta) + '\n');

  // ---- river sheet: row 0 = riverMask 0..15, row 1 = delta mouths N E S W
  const rs = new Frame(16 * TW, 2 * TH);
  A.river.forEach((fr, m) => blit(rs, fr, m * TW, 0));
  A.delta.forEach((fr, e) => blit(rs, fr, e * TW, TH));
  writePNG(rs, path.join(OUT, 'terrain_river_sheet.png'));
  const names = [];
  for (let m = 0; m < 16; m++) names.push(['N', 'E', 'S', 'W'].filter((_, e) => m & (1 << e)).join('') || 'none');
  fs.writeFileSync(
    path.join(OUT, 'terrain_river_sheet.json'),
    JSON.stringify({ frameW: TW, frameH: TH, cols: 16, rows: 2, bitN: 1, bitE: 2, bitS: 4, bitW: 8, frames: names, deltaRow: 1, deltas: ['N', 'E', 'S', 'W'] }, null, 2) + '\n'
  );

  // ---- single preview tiles (CSS backdrops, loader fallback): base v0 + feature, clipped
  const preview = (t, withRiver) => {
    const f = new Frame(TW, TH);
    blit(f, A.base[t][0], 0, 0);
    if (withRiver) blit(f, A.river[5], 0, 0);
    const fe = A.feat[t]?.[0];
    if (fe) for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      const c = fe.get(x, y + 16);
      if (c[3] && inside(x, y)) f.set(x, y, c);
    }
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) if (!inside(x, y, BLEED)) f.clear(x, y);
    return f;
  };
  for (const t of ['ocean', ...LAND]) writePNG(preview(t, false), path.join(OUT, `terrain_${t}.png`));
  writePNG(preview('grassland', true), path.join(OUT, 'terrain_river.png'));
  writePNG(unexploredTile(), path.join(OUT, 'unexplored.png'));
  writePNG(fogTile(), path.join(OUT, 'fog.png'));

  if (contact) writeContact(A);
  return { atlas: A, meta };
}

/* ------------------------------------------------------------------ */
/* Contact sheet                                                       */
/* ------------------------------------------------------------------ */
function miniMap(rows, rivers = []) {
  const t = rows.map((r) => r.split(' ').map((c) => CODE[c]));
  const h = t.length, w = t[0].length;
  const river = t.map((r) => r.map(() => 0));
  const isR = (x, y) => rivers.some(([rx, ry]) => rx === x && ry === y);
  for (const [x, y] of rivers) {
    let m = 0;
    EDGE_D.forEach(([dx, dy], e) => {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
      if (isR(nx, ny) || t[ny][nx] === 'ocean') m |= 1 << e;
    });
    river[y][x] = m;
  }
  return { w, h, t, river };
}
const CODE = { o: 'ocean', g: 'grassland', p: 'plains', f: 'forest', h: 'hills', m: 'mountains', d: 'desert', s: 'swamp', t: 'tundra', i: 'glacier', j: 'jungle' };

function writeContact(A) {
  const K = 2;
  const blocks = [];
  // 1. every terrain × 4 variants (base + feature on a 64×48 cell)
  const cellW = 64 * K + 12, cellH = 48 * K + 18;
  const rowsT = ['ocean', 'shallow', ...LAND];
  const PER = 4; // terrains per row
  const secA = new Frame(cellW * PER * VARIANTS + 12, Math.ceil(rowsT.length / PER) * cellH + 30);
  fillBg(secA);
  text(secA, 'TERRAIN VARIANTS (BASE + FEATURE), 4 PER TERRAIN', 8, 8, [236, 208, 120, 255], 2);
  rowsT.forEach((t, n) => {
    for (let v = 0; v < VARIANTS; v++) {
      const f = new Frame(64, 48);
      blit(f, A.base[t][v], 0, 16);
      if (A.feat[t]) blit(f, A.feat[t][v], 0, 0);
      const col = (n % PER) * VARIANTS + v;
      const x = 6 + col * cellW, y = 30 + Math.floor(n / PER) * cellH;
      blit(secA, scaleFrame(f, K), x, y);
      text(secA, `${t} ${v}`, x, y + 48 * K + 4, [240, 232, 210, 255], 1);
    }
  });
  blocks.push(secA);
  // 2. transitions, coast and rivers on small maps
  const maps = [
    ['GRASS / PLAINS / DESERT', ['g g g p p p', 'g g g p p p', 'g g p p d d', 'g p p d d d', 'p p d d d d', 'p d d d d d']],
    ['FOREST / JUNGLE / SWAMP', ['f f f g g g', 'f f g g j j', 'f g g j j j', 'g g s s j j', 'g s s s j j', 's s s g g g']],
    ['HILLS / MOUNTAINS', ['g g h h h h', 'g h h m m h', 'h h m m m h', 'h m m m h p', 'h h m h p p', 'p h h p p p']],
    ['TUNDRA / GLACIER', ['i i i i t t', 'i i i t t t', 'i i t t t f', 'i t t t f f', 't t t f f g', 't t f f g g']],
    ['COAST (SAND, ROCK, ICE)', ['o o o o o o o', 'o o g g p o o', 'o g g h h o o', 'o g p h m o o', 'o o p t i i o', 'o o o t i o o', 'o o o o o o o']],
  ];
  const rivMap = miniMap(
    ['h h g g p o o', 'h g g g p o o', 'g g f g p p o', 'g g f g g p o', 'p p g g d p o', 'p p p p p o o'],
    [[1, 1], [2, 1], [3, 1], [3, 2], [3, 3], [4, 3], [4, 4], [5, 4], [4, 1], [4, 2], [1, 3], [2, 3]]
  );
  const minis = maps.map(([title, rows]) => [title, renderMini(A, miniMap(rows))]);
  minis.push(['RIVERS, CONFLUENCE, DELTA', renderMini(A, rivMap)]);
  const mw = Math.max(...minis.map(([, f]) => f.w)) * K + 16;
  const mh = Math.max(...minis.map(([, f]) => f.h)) * K + 26;
  const secB = new Frame(mw * 3 + 12, mh * 2 + 30);
  fillBg(secB);
  text(secB, 'TRANSITIONS, COAST AND RIVERS (RENDERER LOGIC)', 8, 8, [236, 208, 120, 255], 2);
  minis.forEach(([title, f], n) => {
    const x = 6 + (n % 3) * mw, y = 30 + Math.floor(n / 3) * mh;
    text(secB, title, x, y, [240, 232, 210, 255], 1);
    blit(secB, scaleFrame(f, K), x, y + 10);
  });
  blocks.push(secB);
  // 3. river sheet + masks
  const secC = new Frame(16 * 64 + 16, 3 * 32 * K + 60);
  fillBg(secC);
  text(secC, 'RIVER MASKS 0-15, DELTAS N E S W, MASK FRAMES (SHORE, SURF, FEATHER)', 8, 8, [236, 208, 120, 255], 2);
  for (let m = 0; m < 16; m++) {
    const f = new Frame(64, 32);
    blit(f, A.base.grassland[0], 0, 0);
    blit(f, A.river[m], 0, 0);
    blit(secC, f, 8 + m * 64, 30);
  }
  for (let e = 0; e < 4; e++) {
    const f = new Frame(64, 32);
    blit(f, A.base.grassland[0], 0, 0);
    blit(f, A.river[1 << e], 0, 0);
    blit(f, A.delta[e], 0, 0);
    blit(secC, f, 8 + e * 64, 66);
  }
  const maskRow = [...A.shore.sand, ...A.surf];
  maskRow.forEach((fr, n) => {
    const f = new Frame(64, 32);
    blit(f, n < 8 ? A.base.grassland[0] : A.base.shallow[0], 0, 0);
    blit(f, fr, 0, 0);
    blit(secC, f, 8 + n * 64, 102);
  });
  A.feather.forEach((fr, n) => {
    const f = new Frame(64, 32);
    blit(f, A.base.plains[0], 0, 0);
    blit(f, fr, 0, 0);
    blit(secC, f, 8 + n * 64, 138);
  });
  blocks.push(secC);
  const W = Math.max(...blocks.map((b) => b.w));
  const H = blocks.reduce((s, b) => s + b.h, 0);
  const sheetOut = new Frame(W, H);
  fillBg(sheetOut);
  let y = 0;
  for (const b of blocks) { blit(sheetOut, b, 0, y); y += b.h; }
  const doc = path.join(ROOT, 'docs/art');
  fs.mkdirSync(doc, { recursive: true });
  writePNG(sheetOut, path.join(doc, 'contact-terrain.png'));
}
function fillBg(f) {
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) f.set(x, y, [30, 34, 46, 255]);
}
void textWidth;

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  buildTerrain();
  console.log('terrain: terrain_atlas.png/.json, terrain_river_sheet.png/.json, terrain_*.png, fog, unexplored → public/assets; docs/art/contact-terrain.png');
}
