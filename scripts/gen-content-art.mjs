/**
 * Epoch II — content-expansion terrain (original pixel art, locked STYLE_GUIDE palette):
 *   terrain_tundra.png / terrain_glacier.png / terrain_jungle.png (64×32 iso)
 * then regenerates every game sprite sheet via scripts/art/build-all.mjs.
 *
 * Run: `npm run assets:content` (deterministic; same output every run).
 */
import { PNG } from 'pngjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '../public/assets');

/** Locked STYLE_GUIDE palette (same values as pack-rich-art.mjs). */
const P = {
  outline: [0x14, 0x10, 0x0c, 255],
  oceanDeep: [0x12, 0x30, 0x60, 255],
  oceanMid: [0x20, 0x4e, 0x84, 255],
  oceanLite: [0x38, 0x76, 0xa8, 255],
  oceanFoam: [0x96, 0xc4, 0xdc, 255],
  grassDark: [0x24, 0x4e, 0x22, 255],
  grassMid: [0x3a, 0x70, 0x2c, 255],
  grassLite: [0x58, 0x94, 0x38, 255],
  grassHi: [0x80, 0xb2, 0x48, 255],
  plainsDark: [0x6c, 0x60, 0x2c, 255],
  plainsMid: [0x94, 0x80, 0x3a, 255],
  plainsLite: [0xb2, 0x9e, 0x4e, 255],
  treeDark: [0x16, 0x38, 0x1a, 255],
  treeMid: [0x22, 0x58, 0x24, 255],
  treeLite: [0x34, 0x7c, 0x30, 255],
  trunk: [0x48, 0x30, 0x18, 255],
  hillDark: [0x4e, 0x44, 0x28, 255],
  hillMid: [0x70, 0x62, 0x3a, 255],
  hillLite: [0x94, 0x88, 0x58, 255],
  rockDark: [0x3a, 0x38, 0x44, 255],
  rockMid: [0x62, 0x60, 0x6e, 255],
  rockLite: [0x94, 0x92, 0xa0, 255],
  snow: [0xe4, 0xe8, 0xf2, 255],
  sandDark: [0x9e, 0x7a, 0x3a, 255],
  sandMid: [0xbc, 0x9a, 0x52, 255],
  sandLite: [0xda, 0xbe, 0x76, 255],
  swampDark: [0x28, 0x3e, 0x28, 255],
  swampMid: [0x3a, 0x54, 0x32, 255],
  swampWater: [0x2a, 0x4c, 0x44, 255],
  river: [0x2e, 0x6c, 0x9e, 255],
  riverLite: [0x4e, 0x94, 0xbe, 255],
  roofRed: [0xa8, 0x2a, 0x24, 255],
  wall: [0xc6, 0xb2, 0x8a, 255],
  wallDark: [0x8a, 0x76, 0x58, 255],
  window: [0xff, 0xd6, 0x5a, 255],
  skin: [0xda, 0xa8, 0x80, 255],
  clothBlue: [0x2e, 0x52, 0xac, 255],
  clothRed: [0xac, 0x2a, 0x2a, 255],
  clothGreen: [0x2a, 0x80, 0x3e, 255],
  clothPurple: [0x70, 0x2a, 0x98, 255],
  metal: [0xb0, 0xb6, 0xc0, 255],
  metalDark: [0x5c, 0x62, 0x6e, 255],
  wood: [0x70, 0x4a, 0x24, 255],
  gold: [0xda, 0xb0, 0x2a, 255],
  parchment: [0xe4, 0xd0, 0x9e, 255],
};

// ---------------------------------------------------------------------------
// Pixel helpers
// ---------------------------------------------------------------------------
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
function save(png, name) {
  fs.writeFileSync(path.join(OUT, name), PNG.sync.write(png));
  console.log('  wrote public/assets/' + name);
}
function load(name) {
  const f = path.join(OUT, name);
  return fs.existsSync(f) ? PNG.sync.read(fs.readFileSync(f)) : null;
}
function hash(x, y, s = 0) {
  let n = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function bayer(x, y) {
  const m = [[0, 2], [3, 1]];
  return (m[y & 1][x & 1] + 0.5) / 4;
}
function dither2(a, b, t, x, y) {
  return t > bayer(x, y) ? b : a;
}
function lightBias(x, y) {
  return Math.max(0, Math.min(1, 1 - ((x / 63) * 0.55 + (y / 31) * 0.7)));
}
function inDiamond(x, y, w = 64, h = 32) {
  const dx = Math.abs(x - (w - 1) / 2) / (w / 2);
  const dy = Math.abs(y - (h - 1) / 2) / (h / 2);
  return dx + dy <= 1.02;
}
function diamondEdge(x, y, w = 64, h = 32) {
  if (!inDiamond(x, y, w, h)) return false;
  return !inDiamond(x + 1, y, w, h) || !inDiamond(x - 1, y, w, h) || !inDiamond(x, y + 1, w, h) || !inDiamond(x, y - 1, w, h);
}
function outlineSprite(png, ox, oy, w, h) {
  const marks = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (getPx(png, ox + x, oy + y)[3] > 0) continue;
      const inside = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && getPx(png, ox + xx, oy + yy)[3] > 0;
      if (inside(x + 1, y) || inside(x - 1, y) || inside(x, y + 1) || inside(x, y - 1)) marks.push([x, y]);
    }
  }
  for (const [x, y] of marks) setPx(png, ox + x, oy + y, P.outline);
}
function blit(png, ox, oy, pixels, w = 32, h = 32) {
  for (const [x, y, c] of pixels) if (x >= 0 && y >= 0 && x < w && y < h) setPx(png, ox + x, oy + y, c);
}
function rect(px, x0, y0, x1, y1, c) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px.push([x, y, c]);
}
function disc(px, cx, cy, r, c, aspect = 1) {
  for (let y = Math.floor(cy - r); y <= cy + r; y++)
    for (let x = Math.floor(cx - r); x <= cx + r; x++)
      if ((x - cx) ** 2 + ((y - cy) * aspect) ** 2 <= r * r) px.push([x, y, c]);
}
function line(px, x0, y0, x1, y1, c) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  for (;;) {
    px.push([x, y, c]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}
function tri(px, x0, x1, yTop, yBot, c) {
  // isoceles triangle, apex at top centre
  const cx = (x0 + x1) / 2;
  for (let y = yTop; y <= yBot; y++) {
    const t = (y - yTop) / Math.max(1, yBot - yTop);
    const half = ((x1 - x0) / 2) * t;
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) px.push([x, y, c]);
  }
}

// ---------------------------------------------------------------------------
// Terrain tiles (64×32 iso, dithered, NW light)
// ---------------------------------------------------------------------------
function drawTerrainTile(name, paint) {
  const png = createPNG(64, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 64; x++) {
      if (!inDiamond(x, y)) continue;
      setPx(png, x, y, diamondEdge(x, y) ? P.outline : paint(x, y));
    }
  }
  save(png, `terrain_${name}.png`);
}

function genTerrains() {
  console.log('Content terrains (tundra, glacier, jungle)...');
  drawTerrainTile('tundra', (x, y) => {
    const L = lightBias(x, y);
    const n = hash(x >> 1, y >> 1, 31) * 0.6 + hash(x, y, 32) * 0.4;
    let c = L > 0.5 ? dither2(P.hillMid, P.hillLite, n, x, y) : dither2(P.hillDark, P.hillMid, n + 0.2, x, y);
    // lichen / moss clumps
    if (hash(x >> 2, y >> 1, 33) > 0.78) c = dither2(P.grassDark, P.swampMid, n, x, y);
    // frost streaks and snow patches
    const drift = Math.sin(x * 0.21 + y * 0.9) + Math.sin(x * 0.07 - y * 0.4);
    if (drift > 1.25) c = dither2(P.rockLite, P.snow, L + 0.3, x, y);
    if (hash(x, y, 34) > 0.975) c = P.snow;
    if (hash(x, y, 35) > 0.985) c = P.rockMid;
    return c;
  });
  drawTerrainTile('glacier', (x, y) => {
    const L = lightBias(x, y);
    const ridge = Math.sin(x * 0.19 + y * 0.35) * 0.6 + Math.sin(x * 0.05 - y * 0.6) * 0.4;
    // Mostly clean snow; soft blue-grey shading only in hollows and on the lee side.
    let c = P.snow;
    const shade = (1 - L) * 0.6 - ridge * 0.25;
    if (shade > 0.42) c = dither2(P.snow, P.rockLite, (shade - 0.42) * 3, x, y);
    if (shade > 0.62) c = P.rockLite;
    // crevasses
    const crack = Math.abs(((x * 0.5 - y) + 40) % 17 - 8.5);
    if (crack < 0.6 && hash(x >> 2, y, 36) > 0.35) c = P.oceanLite;
    else if (crack < 1.3 && hash(x >> 2, y, 36) > 0.35) c = P.oceanFoam;
    if (hash(x, y, 37) > 0.97) c = P.oceanFoam;
    return c;
  });
  drawTerrainTile('jungle', (x, y) => {
    const L = lightBias(x, y);
    let c = dither2(P.treeDark, P.swampDark, hash(x, y, 40), x, y);
    // dense overlapping canopy blobs (smaller + tighter than forest)
    const crowns = [
      [12, 12], [20, 8], [28, 6], [36, 7], [44, 9], [52, 13], [16, 17], [24, 14], [32, 12],
      [40, 14], [48, 17], [20, 21], [28, 19], [36, 20], [44, 22], [30, 25], [8, 15], [56, 16],
    ];
    for (const [tx, ty] of crowns) {
      const dx = x - tx, dy = y - ty;
      const r2 = dx * dx + dy * dy * 2.2;
      if (r2 < 26) {
        const e = 1 - Math.sqrt(r2) / 5.1;
        if (e > 0.66) return L > 0.45 && dx < 0 ? P.grassLite : P.treeLite;
        if (e > 0.32) return dither2(P.treeMid, P.treeLite, L * 0.8, x, y);
        return P.treeDark;
      }
    }
    // palm fronds: little starbursts poking through the canopy gaps
    for (const [fx, fy] of [[24, 4], [40, 5], [10, 18], [56, 14], [34, 26], [18, 24], [46, 24]]) {
      const ddx = x - fx, ddy = y - fy;
      if ((Math.abs(ddx) === Math.abs(ddy * 2) || ddy === 0) && Math.abs(ddx) <= 3 && Math.abs(ddy) <= 1) return P.grassMid;
    }
    if (((x * 7 + y * 3) % 11) === 0) c = P.swampDark;
    if (hash(x, y, 41) > 0.95) c = P.swampWater;
    return c;
  });
}

export async function genContentArt() {
  genTerrains();
  // Game sprites + icons (units, cities, buildings, wonders, specials, overlays, HUD icons).
  const { buildAll } = await import('./art/build-all.mjs');
  buildAll();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await genContentArt();
}
