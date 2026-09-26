/**
 * City sprites: 64×64 frames, 4 tiers (rows) × 2 variants (cols: open, walled).
 *
 *   tier 0  hamlet      — thatched cottages round a well
 *   tier 1  town        — timber/plaster houses, a hall, a watchtower
 *   tier 2  spired city — tall stone blocks, a cathedral spire, a gilded dome
 *   tier 3  metropolis  — glass towers, rooftop flags, low blocks in front
 *
 * Roofs / awnings / flags use the TEAM keys (1 2 3) and are recoloured with the
 * owner's civ colour at runtime (src/ui/assets.ts tintedSheet), so any civ count works.
 * Buildings are built from iso prisms (2:1 projection, light from the top-left) with
 * per-building outlines, composed back to front.
 *
 * Frame anchor: the tile centre is frame (32, 48); the 64×32 tile diamond spans rows 32–63.
 *   node scripts/art/build-cities.mjs            → public/assets/cities.png + cities.json + docs/art/contact-cities.png
 *   node scripts/art/build-cities.mjs --preview  → .tmp-art/cities-preview.png only
 */
import path from 'path';
import fs from 'fs';
import { Frame, PAL, outline, blit, writePNG, contactSheet, tint, gameZoomSheet, OUT, ROOT, TEAM_KEYS, OUTLINE } from './lib.mjs';

export const FW = 64;
export const FH = 64;
export const CX = 32;
export const CY = 48;

/* ---------- raster helpers ---------- */
function inPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function fillPoly(f, pts, colorAt) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
    for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
      if (inPoly(x + 0.5, y + 0.5, pts)) {
        const c = typeof colorAt === 'function' ? colorAt(x, y) : colorAt;
        if (c) f.set(x, y, c);
      }
    }
  }
}
const C = (ch) => PAL[ch];

/**
 * Iso prism. Bottom (front) corner at (bx, by); footprint runs `a` units to the upper-left and
 * `b` units to the upper-right (1 unit = 2 px across, 1 px up); `h` px tall.
 * opts: wall [hi, lo] chars for the left (lit) and right (shaded) faces, roof kind
 * ('flat' | 'hip' | 'gable' | 'spire' | 'dome' | 'none'), roof ramp chars [hi, mid, dark], roofH,
 * windows: { ch, every, rows } simple window grid, door: true.
 */
export function prism(city, bx, by, a, b, h, opts = {}) {
  const f = new Frame(FW, FH);
  const [wl, wr] = opts.wall ?? ['k', 'l'];
  const B = [bx, by];
  const L = [bx - 2 * a, by - a];
  const R = [bx + 2 * b, by - b];
  const T = [bx - 2 * a + 2 * b, by - a - b];
  const up = (p, d) => [p[0], p[1] - d];
  // walls
  fillPoly(f, [B, L, up(L, h), up(B, h)], C(wl));
  fillPoly(f, [B, R, up(R, h), up(B, h)], C(wr));
  // windows
  if (opts.windows) {
    const { ch = 'q', every = 3, rows = 1, top = 3, ch2 } = opts.windows;
    const wc = C(ch);
    for (let r = 0; r < rows; r++) {
      const dy = top + r * (opts.windows.gap ?? 4);
      if (dy >= h - 1) break;
      for (let s = 2; s < 2 * a - 1; s += every) f.set(bx - s, by - Math.ceil(s / 2) - dy, wc);
      for (let s = 2; s < 2 * b - 1; s += every) f.set(bx + s, by - Math.ceil(s / 2) - dy, C(ch2 ?? ch));
    }
  }
  if (opts.door) {
    const s = Math.min(3, 2 * b - 2);
    for (let k = 0; k < 3; k++) f.set(bx + s, by - Math.ceil(s / 2) - k, C('i'));
    f.set(bx + s + 1, by - Math.ceil((s + 1) / 2) - 0, C('i'));
    f.set(bx + s + 1, by - Math.ceil((s + 1) / 2) - 1, C('i'));
    f.set(bx + s + 1, by - Math.ceil((s + 1) / 2) - 2, C('i'));
  }
  // roof
  const kind = opts.roof ?? 'flat';
  const [r1, r2, r3] = (opts.roofC ?? '123').split('');
  const Bt = up(B, h), Lt = up(L, h), Rt = up(R, h), Tt = up(T, h);
  const rh = opts.roofH ?? Math.max(3, Math.round((a + b) * 0.8));
  if (kind === 'flat') {
    fillPoly(f, [Bt, Lt, Tt, Rt], C(r2));
    // parapet highlight on the two back edges
    lineIso(f, Lt, Tt, C(r1));
    lineIso(f, Tt, Rt, C(r1));
  } else if (kind === 'hip' || kind === 'spire') {
    const apex = [(Lt[0] + Rt[0]) / 2, (Bt[1] + Tt[1]) / 2 - (kind === 'spire' ? opts.roofH ?? 14 : rh)];
    fillPoly(f, [Bt, Lt, apex], C(r1));
    fillPoly(f, [Bt, Rt, apex], C(r3));
    fillPoly(f, [Lt, Tt, apex], C(r1));
    fillPoly(f, [Tt, Rt, apex], C(r2));
    // ridge highlight from front corner to apex
    lineTo(f, Bt, apex, C(r2));
  } else if (kind === 'gable') {
    // ridge runs along the b axis (to the upper-right)
    const mBL = [(Bt[0] + Lt[0]) / 2, (Bt[1] + Lt[1]) / 2 - rh];
    const mRT = [(Rt[0] + Tt[0]) / 2, (Rt[1] + Tt[1]) / 2 - rh];
    fillPoly(f, [Bt, Lt, mBL], C(wl)); // gable end (lit wall)
    fillPoly(f, [Bt, Rt, mRT, mBL], C(r3 === '3' ? r2 : r2)); // front slope
    fillPoly(f, [Lt, mBL, mRT, Tt], C(r1)); // back slope peeks (lit)
    lineTo(f, mBL, mRT, C(r1));
    // shade the lower edge of the front slope
    lineTo(f, Bt, Rt, C(r3));
  } else if (kind === 'dome') {
    const cx = (Lt[0] + Rt[0]) / 2;
    const cy = (Bt[1] + Tt[1]) / 2;
    const rx = (Rt[0] - Lt[0]) / 2;
    const ry = rh;
    for (let y = Math.floor(cy - ry - 1); y <= cy; y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / (ry + 1);
        if (dx * dx + dy * dy <= 1) {
          const lit = dx < -0.25 && dy < -0.1 ? r1 : dx > 0.35 ? r3 : r2;
          f.set(x, y, C(lit));
        }
      }
    }
    fillPoly(f, [Bt, Lt, Tt, Rt], null);
    if (opts.finial) {
      f.set(Math.round(cx) - 1, Math.round(cy - ry - 2), C('q'));
      f.set(Math.round(cx) - 1, Math.round(cy - ry - 3), C('q'));
    }
  }
  if (opts.flag) {
    const [fx, fy] = kind === 'flat' ? [Math.round((Lt[0] + Rt[0]) / 2), Math.round((Bt[1] + Tt[1]) / 2)] : [Math.round((Lt[0] + Rt[0]) / 2), Math.round((Bt[1] + Tt[1]) / 2 - (kind === 'spire' ? opts.roofH ?? 14 : rh))];
    for (let k = 1; k <= 6; k++) f.set(fx, fy - k, C('p'));
    for (let yy = 0; yy < 3; yy++) for (let xx = 1; xx <= 4 - (yy === 1 ? 0 : 1); xx++) f.set(fx + xx, fy - 6 + yy, C(yy === 0 ? '1' : '2'));
  }
  if (opts.extra) opts.extra(f, { B, L, R, T, Bt, Lt, Rt, Tt });
  outline(f);
  blit(city, f, 0, 0);
}
export function lineTo(f, p, q, c) {
  const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]));
  for (let i = 0; i <= n; i++) f.set(Math.round(p[0] + ((q[0] - p[0]) * i) / n), Math.round(p[1] + ((q[1] - p[1]) * i) / n), c);
}
function lineIso(f, p, q, c) {
  lineTo(f, p, q, c);
}

/* ---------- props ---------- */
export function tree(city, x, y, big = false) {
  const f = new Frame(FW, FH);
  const r = big ? 4 : 3;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy * 1.2 <= r * r + 1) f.set(x + dx, y - r - 2 + dy, C(dx + dy < -1 ? 'S' : dx + dy > 2 ? 'U' : 'T'));
  }
  f.set(x, y - 1, C('i')); f.set(x, y, C('i'));
  outline(f);
  blit(city, f, 0, 0);
}
export function well(city, x, y) {
  const f = new Frame(FW, FH);
  for (let dx = -2; dx <= 2; dx++) { f.set(x + dx, y, C('N')); f.set(x + dx, y - 1, C(dx < 0 ? 'M' : 'N')); }
  f.set(x - 1, y - 1, C('I')); f.set(x, y - 1, C('I')); f.set(x + 1, y - 1, C('H'));
  for (let k = 2; k <= 5; k++) { f.set(x - 2, y - k, C('h')); f.set(x + 2, y - k, C('i')); }
  for (let dx = -3; dx <= 3; dx++) f.set(x + dx, y - 6, C(dx < 0 ? 'g' : 'h'));
  outline(f);
  blit(city, f, 0, 0);
}
export function banner(city, x, y, h = 10) {
  const f = new Frame(FW, FH);
  for (let k = 0; k <= h; k++) f.set(x, y - k, C('i'));
  for (let yy = 0; yy < 4; yy++) for (let xx = 1; xx <= 5 - (yy % 2); xx++) f.set(x + xx, y - h + yy, C(yy === 0 ? '1' : yy === 3 ? '3' : '2'));
  f.set(x, y - h - 1, C('q'));
  outline(f);
  blit(city, f, 0, 0);
}
export function fire(city, x, y) {
  const f = new Frame(FW, FH);
  f.set(x - 1, y, C('h')); f.set(x, y, C('i')); f.set(x + 1, y, C('h'));
  f.set(x, y - 1, C('W')); f.set(x - 1, y - 1, C('X')); f.set(x + 1, y - 1, C('X')); f.set(x, y - 2, C('V'));
  outline(f);
  blit(city, f, 0, 0);
}

/* ---------- walls (variant) ---------- */
export function wallRing(city, part) {
  // diamond ring around the tile centre; `part` 'back' draws the two rear edges, 'front' the two front edges + towers
  const a = 14; // ring spans 56 px wide, centred on the tile
  const Bp = [CX, CY + 11];
  const Lp = [CX - 2 * a + 1, CY - 3 + 1];
  const Rp = [CX + 2 * a - 1, CY - 3 + 1];
  const Tp = [CX, CY - 17 + 2];
  const H = 6;
  const seg = (p, q, lit) => {
    const f = new Frame(FW, FH);
    const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(p[0] + ((q[0] - p[0]) * i) / n);
      const y = Math.round(p[1] + ((q[1] - p[1]) * i) / n);
      for (let k = 0; k < H; k++) f.set(x, y - k, C(k === H - 1 ? 'M' : lit ? (k < 2 ? 'N' : 'M') : k < 2 ? 'O' : 'N'));
      // wall-walk top
      f.set(x, y - H, C('M'));
      // crenellations every 4 px
      if (i % 4 < 2) f.set(x, y - H - 1, C(lit ? 'M' : 'N'));
      // coursing line
      if (i % 6 === 3) f.set(x, y - 3, C(lit ? 'N' : 'O'));
    }
    outline(f);
    blit(city, f, 0, 0);
  };
  const tower = (p) => prism(city, p[0], p[1] + 2, 2, 2, 11, { wall: ['M', 'N'], roof: 'hip', roofH: 5, windows: { ch: 'o', every: 9, rows: 1, top: 6 } });
  if (part === 'back') {
    seg(Lp, Tp, true);
    seg(Tp, Rp, false);
    tower(Tp);
  } else {
    tower(Lp);
    tower(Rp);
    seg(Lp, Bp, true);
    seg(Bp, Rp, false);
    tower(Bp);
  }
}

/* ---------- tiers ---------- */
function tier0(city) {
  tree(city, 14, 40);
  prism(city, 36, 38, 4, 4, 5, { wall: ['P', 'Q'], roof: 'hip', roofH: 6, door: true });
  prism(city, 22, 45, 4, 3, 5, { wall: ['P', 'Q'], roof: 'hip', roofH: 6, door: true });
  well(city, 34, 50);
  prism(city, 44, 50, 3, 4, 5, { wall: ['P', 'Q'], roof: 'hip', roofH: 6, door: true });
  fire(city, 27, 54);
  tree(city, 51, 42);
  banner(city, 18, 55, 11);
}
function tier1(city) {
  tree(city, 10, 44);
  prism(city, 30, 34, 3, 3, 12, { wall: ['M', 'N'], roof: 'hip', roofH: 7, windows: { ch: 'o', every: 9, top: 8 }, flag: true });
  prism(city, 42, 38, 4, 5, 7, { wall: ['j', 'k'], roof: 'gable', roofH: 4, windows: { ch: 'q', every: 3, top: 3 } });
  prism(city, 20, 42, 5, 4, 7, { wall: ['j', 'k'], roof: 'gable', roofH: 4, windows: { ch: 'q', every: 3, top: 3 }, door: true });
  prism(city, 33, 48, 5, 6, 8, { wall: ['g', 'h'], roof: 'gable', roofH: 5, windows: { ch: 'q', every: 4, top: 4 }, door: true });
  prism(city, 50, 48, 3, 3, 6, { wall: ['j', 'k'], roof: 'hip', roofH: 4, door: true });
  prism(city, 18, 53, 3, 4, 6, { wall: ['P', 'Q'], roof: 'hip', roofH: 5, door: true });
  tree(city, 44, 58);
  well(city, 28, 58);
}
function tier2(city) {
  // cathedral with spire (back-left), gilded dome (back-right)
  prism(city, 24, 30, 3, 3, 16, { wall: ['M', 'N'], roof: 'spire', roofH: 14, windows: { ch: 'o', every: 9, rows: 2, top: 7, gap: 5 } });
  prism(city, 30, 36, 6, 4, 11, { wall: ['M', 'N'], roof: 'gable', roofH: 5, windows: { ch: 'H', every: 3, top: 4, rows: 1 } });
  prism(city, 44, 34, 4, 4, 10, { wall: ['j', 'k'], roof: 'dome', roofC: 'qrt', roofH: 6, finial: true, windows: { ch: 'q', every: 3, top: 4 } });
  prism(city, 16, 44, 4, 5, 12, { wall: ['j', 'k'], roof: 'hip', roofH: 5, windows: { ch: 'q', every: 3, top: 3, rows: 2, gap: 5 } });
  prism(city, 50, 44, 4, 3, 13, { wall: ['k', 'l'], roof: 'hip', roofH: 5, windows: { ch: 'q', every: 3, top: 3, rows: 2, gap: 5 }, flag: true });
  prism(city, 32, 50, 5, 5, 10, { wall: ['j', 'k'], roof: 'gable', roofH: 5, windows: { ch: 'q', every: 3, top: 3, rows: 2, gap: 4 }, door: true });
  prism(city, 20, 58, 3, 4, 6, { wall: ['g', 'h'], roof: 'hip', roofH: 4, door: true });
  prism(city, 45, 58, 4, 3, 6, { wall: ['j', 'k'], roof: 'gable', roofH: 3, door: true });
}
function tier3(city) {
  const glass = { ch: 'G', ch2: 'H', every: 2, rows: 8, top: 3, gap: 3 };
  prism(city, 26, 32, 4, 4, 30, { wall: ['E', 'F'], roof: 'flat', roofC: '123', windows: { ...glass, rows: 9 }, flag: true });
  prism(city, 42, 30, 3, 4, 22, { wall: ['D', 'E'], roof: 'flat', roofC: 'DEF', windows: { ch: 'H', ch2: 'I', every: 2, rows: 6, top: 3, gap: 3 }, extra: (f, { Tt, Lt, Rt, Bt }) => {
    // antenna
    const x = Math.round((Lt[0] + Rt[0]) / 2), y = Math.round((Bt[1] + Tt[1]) / 2);
    for (let k = 1; k < 7; k++) f.set(x, y - k, C('f'));
    f.set(x, y - 7, C('x'));
  } });
  prism(city, 15, 44, 4, 4, 18, { wall: ['k', 'l'], roof: 'flat', roofC: '123', windows: { ch: 'q', ch2: 't', every: 2, rows: 5, top: 3, gap: 3 } });
  prism(city, 36, 44, 5, 4, 24, { wall: ['1', '3'], roof: 'flat', roofC: 'DEF', windows: { ch: 'G', ch2: 'H', every: 2, rows: 7, top: 2, gap: 3 } });
  prism(city, 52, 44, 3, 3, 14, { wall: ['M', 'N'], roof: 'flat', roofC: '123', windows: { ch: 'q', ch2: 't', every: 2, rows: 4, top: 3, gap: 3 } });
  prism(city, 26, 54, 4, 5, 9, { wall: ['j', 'k'], roof: 'flat', roofC: '123', windows: { ch: 'q', ch2: 't', every: 2, rows: 2, top: 2, gap: 3 }, door: true });
  prism(city, 46, 56, 3, 4, 7, { wall: ['D', 'E'], roof: 'flat', roofC: '123', windows: { ch: 'H', every: 2, rows: 1, top: 3 } });
  tree(city, 14, 56);
}

export const TIERS = [tier0, tier1, tier2, tier3];

export function renderCity(tier, walled) {
  const city = new Frame(FW, FH);
  if (walled) wallRing(city, 'back');
  TIERS[tier](city);
  if (walled) wallRing(city, 'front');
  return city;
}

export function buildCities({ write = true } = {}) {
  const frames = [];
  const sheet = new Frame(FW * 2, FH * 4);
  for (let t = 0; t < 4; t++) for (let v = 0; v < 2; v++) {
    const f = renderCity(t, v === 1);
    frames.push({ id: `t${t}${v ? '_walled' : ''}`, frame: f });
    blit(sheet, f, v * FW, t * FH);
  }
  if (write) {
    writePNG(sheet, path.join(OUT, 'cities.png'));
    fs.writeFileSync(
      path.join(OUT, 'cities.json'),
      JSON.stringify({ frameW: FW, frameH: FH, tiers: 4, variants: ['open', 'walled'], drawW: 64, drawH: 64, anchorX: CX, anchorY: CY, teamKeys: TEAM_KEYS.map((c) => c.slice(0, 3)) }, null, 2) + '\n'
    );
  }
  return frames;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const preview = process.argv.includes('--preview');
  const frames = buildCities({ write: !preview });
  const civs = ['#3b67d1', '#d83c30', '#e8d838', '#48a060', '#9050c0', '#f0f0f0', '#78543c', '#40c0c0'];
  const items = [];
  for (const c of civs.slice(0, 4)) for (const f of frames) items.push({ label: `${f.id}`, frame: tint(f.frame, c) });
  const sheet = contactSheet(items, { cols: 8, k: 3, title: 'Epoch II cities 64x64: tiers 0-3, open / walled, 4 civ tints' });
  writePNG(sheet, path.join(ROOT, preview ? '.tmp-art/cities-preview.png' : 'docs/art/contact-cities.png'));
  // in-game size on a tile (city frame is 64 → at DPR2 128 device px)
  const zoomItems = frames.map((f) => ({ label: f.id, frame: f.frame }));
  writePNG(cityZoom(zoomItems, civs), path.join(ROOT, '.tmp-art/cities-preview-zoom.png'));
  console.log(preview ? 'preview → .tmp-art/cities-preview*.png' : 'wrote cities.png');
}

function cityZoom(items, civs) {
  const k = 2;
  const cell = 64 * k + 16;
  const s = new Frame(cell * items.length + 8, 64 * k + 16);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) s.set(x, y, [30, 34, 46, 255]);
  items.forEach((it, n) => {
    const ox = 8 + n * cell;
    const oy = 8;
    const tile = new Frame(64, 64);
    for (let y = 32; y < 64; y++) for (let x = 0; x < 64; x++) if (Math.abs(x + 0.5 - 32) / 32 + Math.abs(y + 0.5 - 48) / 16 <= 1) tile.set(x, y, [74, 124, 52, 255]);
    blit(tile, tint(it.frame, civs[n % civs.length]), 0, 0);
    const big = new Frame(64 * k, 64 * k);
    for (let y = 0; y < big.h; y++) for (let x = 0; x < big.w; x++) {
      const c = tile.get((x / k) | 0, (y / k) | 0);
      if (c[3]) big.set(x, y, c);
    }
    blit(s, big, ox, oy);
  });
  return s;
}
