/**
 * Generate isometric river overlay atlas (transparent ribbons by 4-dir bitmask).
 * Bits: N=1, E=2, S=4, W=8  — map neighbors; tips match iso diamond.
 * Palette from STYLE_GUIDE: river #2E6C9E, riverLite #4E94BE, outline #14100C
 */
import { PNG } from 'pngjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '../public/assets');
fs.mkdirSync(OUT, { recursive: true });

const P = {
  outline: [0x14, 0x10, 0x0c, 255],
  river: [0x2e, 0x6c, 0x9e, 255],
  riverLite: [0x4e, 0x94, 0xbe, 255],
  foam: [0x96, 0xc4, 0xdc, 220],
};

const FRAME_W = 64;
const FRAME_H = 32;
const COLS = 16; // masks 0..15
const BIT_N = 1;
const BIT_E = 2;
const BIT_S = 4;
const BIT_W = 8;

function createPNG(w, h) {
  const png = new PNG({ width: w, height: h, filterType: -1 });
  png.data.fill(0);
  return png;
}
function setPx(png, x, y, c) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height || !c) return;
  const i = (png.width * y + x) << 2;
  png.data[i] = c[0];
  png.data[i + 1] = c[1];
  png.data[i + 2] = c[2];
  png.data[i + 3] = c[3];
}
function getPx(png, x, y) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return [0, 0, 0, 0];
  const i = (png.width * y + x) << 2;
  return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]];
}
function hash(x, y, s = 0) {
  let n = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
  n = (n ^ (n >>> 15)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function inDiamond(x, y, w, h) {
  const dx = Math.abs(x - (w - 1) / 2) / (w / 2);
  const dy = Math.abs(y - (h - 1) / 2) / (h / 2);
  return dx + dy <= 1.02;
}

/** Closest distance from point P to segment AB */
function distToSeg(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  if (len2 < 1e-6) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * abx + (py - ay) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

/**
 * Tips of the iso diamond (map N/E/S/W).
 * N → top tip, E → right, S → bottom, W → left.
 */
const TIPS = {
  [BIT_N]: { x: 32, y: 0 },
  [BIT_E]: { x: 63, y: 16 },
  [BIT_S]: { x: 32, y: 31 },
  [BIT_W]: { x: 0, y: 16 },
};
const CENTER = { x: 32, y: 16 };

/** Quadratic Bezier point */
function bez(ax, ay, cx, cy, bx, by, t) {
  const u = 1 - t;
  return {
    x: u * u * ax + 2 * u * t * cx + t * t * bx,
    y: u * u * ay + 2 * u * t * cy + t * t * by,
  };
}

/** Distance to quadratic Bezier sampled densely */
function distToBez(px, py, ax, ay, cx, cy, bx, by) {
  let best = Infinity;
  for (let i = 0; i <= 24; i++) {
    const p = bez(ax, ay, cx, cy, bx, by, i / 24);
    best = Math.min(best, Math.hypot(px - p.x, py - p.y));
  }
  return best;
}

/**
 * Civ II–inspired ORIGINAL river overlay (not a rip of Terrain2.gif):
 * thin winding channel through the iso diamond, tip-to-tip, soft banks.
 */
function paintFrame(mask) {
  const png = createPNG(FRAME_W, FRAME_H);
  if (mask === 0) return png;

  const bits = [BIT_N, BIT_E, BIT_S, BIT_W].filter((b) => mask & b);
  // Thin stream — Civ2 rivers read as ribbons, not pipes
  const halfW = bits.length >= 3 ? 1.65 : 1.45;

  // Curves from each tip toward a slightly jittered hub so corners aren't hard +
  const curves = bits.map((b) => {
    const tip = TIPS[b];
    const jx = (hash(mask, b, 1) - 0.5) * 3;
    const jy = (hash(mask, b, 2) - 0.5) * 1.5;
    const hub = { x: CENTER.x + jx, y: CENTER.y + jy };
    // Control point pulled sideways for a gentle meander
    const mx = (tip.x + hub.x) / 2 + (hash(mask, b, 3) - 0.5) * 4;
    const my = (tip.y + hub.y) / 2 + (hash(mask, b, 4) - 0.5) * 2;
    return [tip.x, tip.y, mx, my, hub.x, hub.y];
  });

  // If exactly two opposite bits, prefer a single through-curve (straighter river)
  if (
    bits.length === 2 &&
    ((bits[0] | bits[1]) === (BIT_N | BIT_S) || (bits[0] | bits[1]) === (BIT_E | BIT_W))
  ) {
    const a = TIPS[bits[0]];
    const b = TIPS[bits[1]];
    const mx = CENTER.x + (hash(mask, 9, 1) - 0.5) * 5;
    const my = CENTER.y + (hash(mask, 9, 2) - 0.5) * 2.5;
    curves.length = 0;
    curves.push([a.x, a.y, mx, my, b.x, b.y]);
  }

  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      if (!inDiamond(x, y, FRAME_W, FRAME_H)) continue;
      let d = Infinity;
      for (const c of curves) {
        d = Math.min(d, distToBez(x, y, c[0], c[1], c[2], c[3], c[4], c[5]));
      }
      // Soft width falloff
      if (d < halfW) {
        const t = d / halfW;
        const lite = hash(x, y, mask) > 0.62 || (y < CENTER.y && t < 0.55);
        const col = lite ? P.riverLite : P.river;
        // Slight alpha at banks for blending over terrain
        const a = t > 0.72 ? 200 : 255;
        setPx(png, x, y, [col[0], col[1], col[2], a]);
      } else if (d < halfW + 0.85) {
        // Dark bank / outline — keep thin
        const bank = d < halfW + 0.4 ? P.outline : [0x1a, 0x3a, 0x52, 160];
        setPx(png, x, y, bank);
      }
    }
  }

  return png;
}

function blit(dst, src, ox, oy) {
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const c = getPx(src, x, y);
      if (c[3] > 0) setPx(dst, ox + x, oy + y, c);
    }
  }
}

console.log('Generating terrain_river_sheet.png …');
const sheet = createPNG(FRAME_W * COLS, FRAME_H);
const names = [];
for (let mask = 0; mask < 16; mask++) {
  const frame = paintFrame(mask);
  blit(sheet, frame, mask * FRAME_W, 0);
  const parts = [];
  if (mask & BIT_N) parts.push('N');
  if (mask & BIT_E) parts.push('E');
  if (mask & BIT_S) parts.push('S');
  if (mask & BIT_W) parts.push('W');
  names.push(parts.length ? parts.join('') : 'none');
}

fs.writeFileSync(path.join(OUT, 'terrain_river_sheet.png'), PNG.sync.write(sheet));
const meta = {
  frameW: FRAME_W,
  frameH: FRAME_H,
  cols: COLS,
  rows: 1,
  bitN: BIT_N,
  bitE: BIT_E,
  bitS: BIT_S,
  bitW: BIT_W,
  frames: names,
};
fs.writeFileSync(path.join(OUT, 'terrain_river_sheet.json'), JSON.stringify(meta, null, 2) + '\n');
console.log('  wrote terrain_river_sheet.png + .json');

// Also refresh single terrain_river.png as NE–SW (N+S) overlay-looking stamp for legacy
const legacy = paintFrame(BIT_N | BIT_S);
// composite onto a grass-ish opaque diamond so old loader still works as a full tile
const legacyFull = createPNG(FRAME_W, FRAME_H);
for (let y = 0; y < FRAME_H; y++) {
  for (let x = 0; x < FRAME_W; x++) {
    if (!inDiamond(x, y, FRAME_W, FRAME_H)) continue;
    const n = hash(x, y, 2);
    const g = n > 0.55 ? [88, 148, 56, 255] : n > 0.3 ? [58, 112, 44, 255] : [36, 78, 34, 255];
    setPx(legacyFull, x, y, g);
  }
}
blit(legacyFull, legacy, 0, 0);
fs.writeFileSync(path.join(OUT, 'terrain_river.png'), PNG.sync.write(legacyFull));
console.log('  wrote terrain_river.png (legacy full tile)');
