/**
 * Epoch II — Rich original pixel art packer (STYLE_GUIDE + ATLAS_LAYOUT).
 * Palette-LOCKED: every opaque pixel must be an exact STYLE_GUIDE hex.
 * No lighten/darken/lerp midtones. GenerateImage MCP unavailable in executor;
 * original locked-palette sprites authored here (era feel only — no Civ II IP).
 */
import { PNG } from 'pngjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'public/assets');
const RAW = path.join(ROOT, 'art-raw');
const GEN = path.join(RAW, 'gen');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(RAW, { recursive: true });
fs.mkdirSync(GEN, { recursive: true });

/** Locked STYLE_GUIDE palette — exact RGBA only */
const P = {
  void: [0, 0, 0, 0],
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
  roofBlue: [0x2a, 0x48, 0x9e, 255],
  roofGreen: [0x24, 0x70, 0x34, 255],
  roofPurple: [0x62, 0x2a, 0x8a, 255],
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
  fog: [0x10, 0x14, 0x20, 200],
  fogEdge: [0x24, 0x2c, 0x3c, 140],
  fogSolid: [0x10, 0x14, 0x20, 255],
  fogEdgeSolid: [0x24, 0x2c, 0x3c, 255],
  uiBg: [0x1c, 0x20, 0x30, 245],
  uiBgSolid: [0x1c, 0x20, 0x30, 255],
  uiBorder: [0xb4, 0x94, 0x40, 255],
  uiHi: [0xdc, 0xbc, 0x60, 255],
  parchment: [0xe4, 0xd0, 0x9e, 255],
  shadow: [0x14, 0x10, 0x0c, 80],
};

const LOCKED = new Set(
  Object.values(P)
    .filter((c) => c[3] > 0)
    .map((c) => `${c[0]},${c[1]},${c[2]},${c[3]}`)
);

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
function save(png, name, dest = OUT) {
  const buf = PNG.sync.write(png);
  fs.writeFileSync(path.join(dest, name), buf);
  console.log('  wrote', path.join(dest, name).replace(ROOT + '/', ''));
}
function saveBoth(png, name) {
  save(png, name, OUT);
  save(png, name, RAW);
  save(png, name, GEN);
}
function inDiamond(x, y, w = 64, h = 32) {
  const dx = Math.abs(x - (w - 1) / 2) / (w / 2);
  const dy = Math.abs(y - (h - 1) / 2) / (h / 2);
  return dx + dy <= 1.02;
}
function diamondEdge(x, y, w = 64, h = 32) {
  if (!inDiamond(x, y, w, h)) return false;
  return (
    !inDiamond(x + 1, y, w, h) ||
    !inDiamond(x - 1, y, w, h) ||
    !inDiamond(x, y + 1, w, h) ||
    !inDiamond(x, y - 1, w, h)
  );
}
function hash(x, y, s = 0) {
  let n = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
/** 2×2 Bayer threshold 0..1 */
function bayer(x, y) {
  const m = [[0, 2], [3, 1]];
  return (m[y & 1][x & 1] + 0.5) / 4;
}
/** Pick between two locked colors with ordered dither (no midtones) */
function dither2(a, b, t, x, y) {
  return t > bayer(x, y) ? b : a;
}
/** Upper-left light factor 0..1 across diamond */
function lightBias(x, y) {
  // NW bright, SE dark
  const nx = x / 63;
  const ny = y / 31;
  return Math.max(0, Math.min(1, 1 - (nx * 0.55 + ny * 0.7)));
}

function outlineSprite(png, ox, oy, w, h) {
  const marks = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (getPx(png, ox + x, oy + y)[3] > 0) continue;
      const n =
        getPx(png, ox + x + 1, oy + y)[3] ||
        getPx(png, ox + x - 1, oy + y)[3] ||
        getPx(png, ox + x, oy + y + 1)[3] ||
        getPx(png, ox + x, oy + y - 1)[3];
      if (n) marks.push([x, y]);
    }
  }
  for (const [x, y] of marks) setPx(png, ox + x, oy + y, P.outline);
}

function blit(png, ox, oy, pixels) {
  for (const [x, y, c] of pixels) setPx(png, ox + x, oy + y, c);
}
function rect(pixels, x0, y0, x1, y1, c) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) pixels.push([x, y, c]);
}
function disc(pixels, cx, cy, r, c, aspect = 1) {
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++)
      if ((x - cx) ** 2 + ((y - cy) * aspect) ** 2 <= r * r) pixels.push([x, y, c]);
}
function line(pixels, x0, y0, x1, y1, c) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  for (;;) {
    pixels.push([x, y, c]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}

function drawTerrainTile(name, paint) {
  const w = 64, h = 32;
  const png = createPNG(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inDiamond(x, y, w, h)) continue;
      if (diamondEdge(x, y, w, h)) {
        setPx(png, x, y, P.outline);
        continue;
      }
      setPx(png, x, y, paint(x, y, w, h));
    }
  }
  saveBoth(png, `terrain_${name}.png`);
}

function genTerrains() {
  console.log('Terrains (palette-locked dither)...');
  drawTerrainTile('ocean', (x, y) => {
    const L = lightBias(x, y);
    const wave = Math.sin(x * 0.4 + y * 0.55) * 0.5 + Math.sin(x * 0.15 - y * 0.3) * 0.35;
    let base = wave > 0.35 ? P.oceanLite : wave > -0.1 ? P.oceanMid : P.oceanDeep;
    if (L > 0.55) base = dither2(base, P.oceanLite, L, x, y);
    else if (L < 0.3) base = dither2(P.oceanDeep, base, L + 0.2, x, y);
    if (hash(x, y, 1) > 0.93 || ((x + y * 3) % 13 === 0 && wave > 0.2)) return P.oceanFoam;
    return base;
  });
  drawTerrainTile('grassland', (x, y) => {
    const L = lightBias(x, y);
    const n = hash(x >> 1, y >> 1, 2) * 0.6 + hash(x, y, 3) * 0.4;
    let c;
    if (L > 0.62) c = dither2(P.grassLite, P.grassHi, n, x, y);
    else if (L > 0.38) c = dither2(P.grassMid, P.grassLite, n, x, y);
    else c = dither2(P.grassDark, P.grassMid, n, x, y);
    if (hash(x, y, 4) > 0.94) c = P.grassHi;
    if (((x * 3 + y * 5) & 7) === 0 && L > 0.4) c = dither2(c, P.grassHi, 0.6, x, y);
    return c;
  });
  drawTerrainTile('plains', (x, y) => {
    const L = lightBias(x, y);
    const n = hash(x, y, 6);
    let c;
    if (L > 0.58) c = dither2(P.plainsMid, P.plainsLite, n, x, y);
    else if (L > 0.32) c = dither2(P.plainsDark, P.plainsMid, n, x, y);
    else c = dither2(P.plainsDark, P.wood, n * 0.3, x, y);
    // sparse dry grass flecks
    if (hash(x, y, 7) > 0.96) c = P.grassMid;
    if ((x + y * 2) % 9 === 0) c = dither2(c, P.plainsDark, 0.7, x, y);
    return c;
  });
  drawTerrainTile('forest', (x, y) => {
    const L = lightBias(x, y);
    let c = dither2(P.grassDark, P.treeDark, hash(x, y, 8), x, y);
    const trees = [
      [14, 7], [24, 5], [34, 8], [46, 6], [20, 13], [32, 12], [44, 14],
      [16, 18], [28, 19], [40, 17], [26, 9], [36, 20], [50, 12], [10, 12],
    ];
    for (const [tx, ty] of trees) {
      const dx = x - tx, dy = y - ty;
      const r2 = dx * dx + dy * dy * 2.6;
      if (r2 < 48) {
        const elev = 1 - Math.sqrt(r2) / 7;
        if (elev > 0.72) return L > 0.45 || dx < 0 ? P.treeLite : P.treeMid;
        if (elev > 0.4) return dither2(P.treeMid, P.treeLite, L, x, y);
        return P.treeDark;
      }
      if (Math.abs(dx) <= 1 && dy >= 2 && dy <= 7) return P.trunk;
    }
    if (hash(x, y, 9) > 0.93) c = P.grassMid;
    return c;
  });
  drawTerrainTile('hills', (x, y) => {
    const ridge = 12 + Math.sin((x - 32) * 0.15) * 7 + Math.sin(x * 0.4) * 2;
    if (y < ridge - 5) {
      const lit = x + y * 0.4 < 36;
      return lit ? dither2(P.hillMid, P.hillLite, lightBias(x, y), x, y) : P.hillMid;
    }
    if (y < ridge - 1) return P.outline;
    if (y < ridge + 1) return P.hillDark;
    return dither2(P.hillDark, P.hillMid, hash(x, y, 10), x, y);
  });
  drawTerrainTile('mountains', (x, y) => {
    const peakL = 12 + Math.abs(x - 16) * 1.35;
    const peakR = 11 + Math.abs(x - 48) * 1.4;
    const peakC = 5 + Math.abs(x - 32) * 1.1;
    const peak = Math.min(peakL, peakR, peakC);
    if (y < peak - 7) {
      if (y < peak - 11 && Math.abs(x - 32) < 7) return dither2(P.snow, P.rockLite, 0.3, x, y);
      return x < 32 ? dither2(P.rockMid, P.rockLite, lightBias(x, y), x, y) : P.rockMid;
    }
    if (y < peak - 1) return x < 32 ? P.rockMid : P.rockDark;
    if (y < peak + 2) return P.rockDark;
    return dither2(P.hillDark, P.rockDark, hash(x, y, 11), x, y);
  });
  drawTerrainTile('desert', (x, y) => {
    const dune = Math.sin(x * 0.18) * 5 + Math.cos(y * 0.3 + x * 0.05) * 3;
    const band = (y + dune) / 32;
    const L = lightBias(x, y);
    let c;
    if (band < 0.28) c = dither2(P.sandMid, P.sandLite, L, x, y);
    else if (band < 0.55) c = dither2(P.sandDark, P.sandMid, L, x, y);
    else c = dither2(P.sandDark, P.plainsDark, 0.25, x, y);
    if (Math.abs(y - (14 + Math.sin(x * 0.2) * 5)) < 1.1) c = P.sandLite;
    if (hash(x, y, 12) > 0.97) c = P.sandLite;
    return c;
  });
  drawTerrainTile('swamp', (x, y) => {
    if (hash(x >> 1, y >> 1, 13) > 0.55) {
      return dither2(P.swampWater, P.river, hash(x, y, 14) * 0.4, x, y);
    }
    if (hash(x, y, 15) > 0.9) return P.treeDark;
    if (hash(x, y, 16) > 0.94 && y < 18) return P.grassLite;
    return dither2(P.swampDark, P.swampMid, lightBias(x, y), x, y);
  });
  drawTerrainTile('river', (x, y) => {
    const meander = Math.sin(y * 0.35) * 4;
    const d = Math.abs((x - 32 - meander) * 0.4 + (y - 16) * 0.75);
    if (d < 3.0) return dither2(P.river, P.riverLite, lightBias(x, y), x, y);
    if (d < 4.5) return P.oceanFoam;
    if (d < 7) return P.grassDark;
    return dither2(P.grassMid, P.plainsMid, hash(x, y, 19), x, y);
  });
}

/** Live UNIT_TYPES order — must match units.json / src/game/types.ts */
const UNIT_TYPES_LIVE = [
  'settler', 'warrior', 'archer', 'spearman',
  'horseman', 'swordsman', 'knight', 'musketman',
  'cannon', 'rifleman', 'cavalry', 'tank',
  'trireme', 'caravel', 'frigate', 'battleship',
  'fighter', 'bomber', 'envoy', 'agent',
  'caravan', 'freight',
];

function genUnits() {
  console.log('Units atlas 128×192 (22 live types)...');
  const cols = 4, rows = 6, cw = 32, ch = 32;
  const png = createPNG(cols * cw, rows * ch);

  const makers = {
    settler(px) {
      // ox-cart SE iso
      rect(px, 6, 19, 26, 24, P.wood);
      rect(px, 7, 17, 25, 19, P.wall);
      rect(px, 8, 15, 24, 17, P.plainsDark);
      disc(px, 9, 26, 3, P.metalDark);
      disc(px, 9, 26, 1, P.metal);
      disc(px, 23, 26, 3, P.metalDark);
      disc(px, 23, 26, 1, P.metal);
      // colonist wider
      rect(px, 12, 8, 20, 17, P.clothBlue);
      rect(px, 13, 9, 19, 12, P.wall);
      rect(px, 13, 4, 19, 8, P.skin);
      rect(px, 12, 3, 20, 4, P.wood);
      rect(px, 11, 3, 13, 5, P.wood);
      rect(px, 20, 10, 25, 16, P.wood); // pack
      rect(px, 21, 11, 24, 14, P.plainsMid);
      line(px, 25, 6, 26, 20, P.wood); // staff
      rect(px, 14, 17, 15, 22, P.outline);
      rect(px, 17, 17, 18, 22, P.outline);
    },
    warrior(px) {
      rect(px, 11, 8, 21, 20, P.clothRed);
      rect(px, 12, 9, 20, 13, P.clothRed);
      rect(px, 12, 4, 20, 8, P.skin);
      rect(px, 11, 3, 21, 4, P.outline);
      // club
      rect(px, 22, 6, 25, 19, P.wood);
      rect(px, 23, 5, 26, 8, P.plainsDark);
      // round shield
      disc(px, 8, 14, 5, P.metalDark);
      disc(px, 8, 14, 3, P.gold);
      disc(px, 8, 14, 1, P.clothRed);
      rect(px, 13, 20, 14, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
      rect(px, 12, 14, 20, 15, P.gold);
    },
    archer(px) {
      rect(px, 10, 8, 19, 20, P.clothGreen);
      rect(px, 11, 4, 18, 8, P.skin);
      rect(px, 10, 3, 19, 4, P.wood);
      // bow — clear arc
      for (let y = 4; y <= 22; y++) {
        const bend = ((Math.abs(y - 13) / 9) * 3) | 0;
        px.push([22 + bend, y, P.wood]);
        px.push([23 + bend, y, P.wood]);
      }
      line(px, 19, 13, 26, 13, P.metal); // arrow
      px.push([27, 12, P.metal]);
      px.push([27, 13, P.metal]);
      px.push([27, 14, P.metal]);
      // quiver
      rect(px, 7, 9, 10, 18, P.wood);
      rect(px, 8, 8, 9, 10, P.gold);
      rect(px, 12, 20, 13, 28, P.outline);
      rect(px, 16, 20, 17, 28, P.outline);
    },
    spearman(px) {
      rect(px, 11, 8, 20, 20, P.clothBlue);
      rect(px, 12, 4, 19, 8, P.skin);
      disc(px, 7, 14, 5, P.gold);
      disc(px, 7, 14, 3, P.clothRed);
      disc(px, 7, 14, 1, P.metal);
      // long spear
      for (let y = 0; y <= 26; y++) px.push([24, y, P.wood]);
      rect(px, 23, 0, 25, 3, P.metal);
      px.push([24, 0, P.metal]);
      rect(px, 13, 20, 14, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    horseman(px) {
      // horse body SE
      rect(px, 4, 15, 22, 23, P.plainsMid);
      rect(px, 6, 16, 20, 21, P.plainsLite);
      rect(px, 18, 11, 28, 19, P.plainsMid);
      rect(px, 24, 9, 29, 15, P.plainsDark);
      px.push([28, 8, P.outline]);
      px.push([29, 8, P.outline]);
      rect(px, 7, 23, 9, 29, P.plainsDark);
      rect(px, 13, 23, 15, 28, P.plainsDark);
      rect(px, 17, 23, 19, 29, P.plainsDark);
      rect(px, 21, 22, 23, 27, P.plainsDark);
      // rider
      rect(px, 10, 6, 18, 15, P.clothRed);
      rect(px, 11, 3, 17, 6, P.skin);
      rect(px, 10, 2, 18, 3, P.outline);
      line(px, 18, 5, 20, 16, P.wood);
      rect(px, 19, 4, 21, 6, P.metal);
    },
    swordsman(px) {
      rect(px, 11, 8, 21, 20, P.metal);
      rect(px, 12, 9, 20, 12, P.metalDark);
      rect(px, 12, 13, 20, 16, P.metalDark);
      rect(px, 12, 4, 20, 8, P.skin);
      rect(px, 10, 2, 22, 4, P.gold);
      rect(px, 13, 1, 19, 2, P.metal);
      // sword clear
      rect(px, 22, 4, 24, 18, P.metal);
      rect(px, 21, 17, 25, 19, P.gold);
      rect(px, 23, 3, 24, 5, P.metal);
      disc(px, 7, 14, 4, P.metal);
      disc(px, 7, 14, 2, P.clothBlue);
      rect(px, 13, 20, 14, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    knight(px) {
      rect(px, 3, 14, 24, 23, P.metalDark);
      rect(px, 5, 15, 22, 21, P.metal);
      rect(px, 18, 10, 28, 18, P.metal);
      rect(px, 24, 8, 29, 14, P.metalDark);
      rect(px, 10, 5, 19, 15, P.metal);
      rect(px, 11, 2, 18, 6, P.gold);
      rect(px, 12, 1, 17, 2, P.metal);
      // lance
      for (let y = 1; y <= 16; y++) px.push([21, y, P.metal]);
      rect(px, 20, 1, 22, 3, P.gold);
      rect(px, 6, 23, 8, 29, P.outline);
      rect(px, 12, 23, 14, 28, P.outline);
      rect(px, 18, 23, 20, 29, P.outline);
      // caparison stripe
      rect(px, 6, 18, 20, 19, P.clothBlue);
    },
    musketman(px) {
      rect(px, 11, 8, 21, 20, P.clothBlue);
      rect(px, 12, 9, 20, 13, P.wall);
      rect(px, 12, 3, 20, 8, P.skin);
      // tricorn
      rect(px, 10, 1, 22, 3, P.outline);
      rect(px, 9, 2, 12, 5, P.outline);
      rect(px, 20, 2, 23, 5, P.outline);
      // musket
      rect(px, 20, 10, 30, 12, P.wood);
      rect(px, 28, 9, 30, 13, P.metal);
      rect(px, 21, 11, 24, 13, P.metalDark);
      rect(px, 13, 20, 14, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    cannon(px) {
      rect(px, 4, 17, 27, 24, P.wood);
      rect(px, 5, 16, 26, 18, P.plainsDark);
      disc(px, 9, 26, 4, P.outline);
      disc(px, 9, 26, 2, P.metalDark);
      disc(px, 23, 26, 4, P.outline);
      disc(px, 23, 26, 2, P.metalDark);
      // barrel
      rect(px, 7, 10, 28, 16, P.metalDark);
      rect(px, 9, 11, 26, 15, P.metal);
      rect(px, 26, 11, 30, 15, P.outline);
      rect(px, 11, 7, 16, 11, P.wood);
      rect(px, 12, 8, 15, 10, P.metalDark);
    },
    rifleman(px) {
      rect(px, 11, 8, 21, 20, P.clothBlue);
      rect(px, 12, 9, 20, 14, P.metalDark);
      rect(px, 12, 3, 20, 8, P.skin);
      rect(px, 11, 1, 21, 3, P.outline);
      rect(px, 20, 9, 30, 11, P.wood);
      rect(px, 28, 8, 30, 12, P.metal);
      rect(px, 12, 12, 20, 15, P.gold);
      rect(px, 13, 20, 14, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    cavalry(px) {
      rect(px, 3, 14, 23, 23, P.plainsDark);
      rect(px, 5, 15, 21, 21, P.plainsMid);
      rect(px, 18, 10, 28, 18, P.plainsLite);
      rect(px, 24, 8, 29, 14, P.plainsDark);
      rect(px, 10, 5, 19, 15, P.clothBlue);
      rect(px, 11, 2, 18, 5, P.skin);
      rect(px, 10, 1, 19, 2, P.outline);
      // sabre raised
      for (let y = 2; y <= 14; y++) px.push([22, y, P.metal]);
      rect(px, 21, 12, 23, 14, P.gold);
      rect(px, 6, 23, 8, 29, P.outline);
      rect(px, 12, 23, 14, 28, P.outline);
      rect(px, 18, 23, 20, 29, P.outline);
    },
    tank(px) {
      // tread
      rect(px, 2, 19, 29, 28, P.outline);
      rect(px, 3, 20, 28, 26, P.metalDark);
      for (let x = 4; x < 28; x += 3) rect(px, x, 21, x + 1, 25, P.outline);
      // hull
      rect(px, 4, 12, 27, 20, P.metal);
      rect(px, 6, 13, 25, 18, P.metalDark);
      // turret
      rect(px, 9, 6, 23, 13, P.metal);
      rect(px, 11, 7, 21, 11, P.metalDark);
      rect(px, 18, 8, 30, 10, P.metalDark); // barrel
      rect(px, 28, 7, 30, 11, P.outline);
      rect(px, 12, 8, 16, 10, P.window);
    },
    trireme(px) {
      for (let y = 13; y <= 25; y++) {
        const half = 11 - Math.abs(y - 19);
        for (let x = 15 - half; x <= 17 + half + 3; x++)
          px.push([x, y, y <= 14 ? P.wood : P.plainsDark]);
      }
      rect(px, 7, 15, 27, 17, P.wood);
      for (let i = 0; i < 5; i++) {
        px.push([5 + i, 17 + i, P.wood]);
        px.push([27 - i, 17 + i, P.wood]);
      }
      for (let y = 3; y <= 15; y++) px.push([16, y, P.wood]);
      rect(px, 11, 4, 21, 12, P.parchment);
      rect(px, 12, 5, 20, 11, P.wall);
      rect(px, 24, 11, 29, 16, P.wood);
      px.push([30, 12, P.metal]);
    },
    caravel(px) {
      for (let y = 15; y <= 26; y++) {
        const half = 10 - Math.abs(y - 20);
        for (let x = 13 - half; x <= 19 + half; x++) px.push([x, y, P.wood]);
      }
      rect(px, 9, 16, 25, 18, P.plainsDark);
      for (let y = 2; y <= 16; y++) px.push([14, y, P.wood]);
      for (let y = 5; y <= 16; y++) px.push([20, y, P.wood]);
      rect(px, 9, 3, 14, 13, P.parchment);
      rect(px, 15, 6, 25, 14, P.parchment);
      rect(px, 10, 4, 13, 12, P.wall);
      rect(px, 14, 1, 19, 4, P.clothBlue);
    },
    frigate(px) {
      for (let y = 15; y <= 26; y++) {
        const half = 12 - Math.abs(y - 20) * 0.9;
        for (let x = 4; x <= 4 + half * 2; x++) px.push([x | 0, y, P.wood]);
      }
      rect(px, 6, 13, 28, 17, P.plainsDark);
      for (let y = 2; y <= 14; y++) {
        px.push([10, y, P.wood]);
        px.push([16, y, P.wood]);
        px.push([22, y, P.wood]);
      }
      rect(px, 7, 3, 12, 11, P.parchment);
      rect(px, 13, 4, 19, 12, P.parchment);
      rect(px, 20, 3, 26, 11, P.parchment);
      // gun ports
      for (const gx of [8, 12, 16, 20, 24]) {
        px.push([gx, 15, P.outline]);
        px.push([gx, 16, P.metalDark]);
      }
      rect(px, 26, 10, 30, 14, P.wood);
    },
    battleship(px) {
      for (let y = 15; y <= 26; y++) {
        const half = 12 - Math.abs(y - 20) * 0.75;
        for (let x = 2; x <= 2 + half * 2; x++) px.push([x | 0, y, P.metalDark]);
      }
      rect(px, 5, 11, 28, 17, P.metal);
      rect(px, 8, 7, 24, 13, P.metalDark);
      rect(px, 10, 4, 20, 9, P.metal);
      disc(px, 9, 13, 3, P.metalDark);
      disc(px, 21, 13, 3, P.metalDark);
      rect(px, 9, 10, 16, 11, P.outline);
      rect(px, 21, 10, 28, 11, P.outline);
      rect(px, 13, 1, 17, 7, P.outline);
      rect(px, 14, 0, 16, 1, P.oceanFoam);
    },
    fighter(px) {
      rect(px, 12, 8, 20, 24, P.metal);
      rect(px, 13, 10, 19, 22, P.metalDark);
      // wings
      rect(px, 2, 13, 29, 16, P.metal);
      rect(px, 1, 14, 30, 15, P.clothBlue);
      // nose prop
      rect(px, 13, 4, 19, 9, P.metalDark);
      rect(px, 11, 5, 21, 6, P.wood);
      rect(px, 14, 11, 18, 14, P.window);
      rect(px, 13, 24, 19, 28, P.metalDark);
      rect(px, 9, 25, 23, 26, P.metal);
    },
    bomber(px) {
      rect(px, 6, 11, 26, 21, P.metalDark);
      rect(px, 9, 9, 23, 23, P.metal);
      rect(px, 0, 13, 31, 17, P.metal);
      rect(px, 0, 14, 31, 15, P.metalDark);
      disc(px, 7, 15, 2, P.outline);
      disc(px, 24, 15, 2, P.outline);
      rect(px, 12, 5, 20, 11, P.metalDark);
      rect(px, 14, 7, 18, 10, P.window);
      rect(px, 12, 22, 20, 28, P.metalDark);
      rect(px, 6, 24, 26, 25, P.metal);
    },
    envoy(px) {
      // diplomat / envoy — cloak + scroll, wider than old diplomat
      rect(px, 9, 9, 23, 22, P.clothPurple);
      rect(px, 10, 10, 22, 15, P.metalDark);
      rect(px, 11, 4, 21, 10, P.skin);
      rect(px, 9, 2, 23, 4, P.outline);
      rect(px, 8, 3, 11, 8, P.clothPurple);
      rect(px, 21, 3, 24, 8, P.clothPurple);
      rect(px, 20, 12, 26, 19, P.parchment);
      rect(px, 21, 13, 25, 16, P.gold);
      rect(px, 12, 22, 13, 28, P.outline);
      rect(px, 18, 22, 19, 28, P.outline);
    },
    agent(px) {
      // WIDER spy/agent — audit bb was 17px; target ≥22
      rect(px, 6, 9, 25, 22, P.metalDark); // wide cloak body
      rect(px, 7, 10, 24, 14, P.clothPurple);
      rect(px, 8, 15, 23, 20, P.outline);
      rect(px, 10, 4, 21, 10, P.skin);
      // hood
      rect(px, 8, 2, 23, 5, P.outline);
      rect(px, 9, 3, 22, 6, P.metalDark);
      rect(px, 7, 4, 10, 9, P.clothPurple);
      rect(px, 21, 4, 24, 9, P.clothPurple);
      // dagger
      rect(px, 24, 11, 26, 18, P.metal);
      rect(px, 23, 17, 27, 18, P.gold);
      // satchel
      rect(px, 4, 14, 8, 20, P.wood);
      rect(px, 5, 15, 7, 17, P.gold);
      rect(px, 11, 22, 12, 28, P.outline);
      rect(px, 18, 22, 19, 28, P.outline);
      // cape flare for width
      px.push([5, 12, P.clothPurple]);
      px.push([26, 12, P.clothPurple]);
      px.push([4, 13, P.metalDark]);
      px.push([27, 13, P.metalDark]);
    },
    caravan(px) {
      // camel/pack train
      rect(px, 5, 14, 26, 23, P.plainsMid);
      rect(px, 7, 15, 24, 21, P.plainsLite);
      rect(px, 20, 10, 28, 18, P.plainsDark);
      rect(px, 24, 8, 29, 14, P.plainsMid);
      // packs
      rect(px, 8, 10, 14, 16, P.clothBlue);
      rect(px, 15, 9, 21, 15, P.parchment);
      rect(px, 9, 11, 13, 14, P.gold);
      rect(px, 7, 23, 9, 29, P.plainsDark);
      rect(px, 14, 23, 16, 28, P.plainsDark);
      rect(px, 20, 23, 22, 29, P.plainsDark);
      // driver
      rect(px, 11, 5, 17, 12, P.clothGreen);
      rect(px, 12, 3, 16, 5, P.skin);
    },
    freight(px) {
      // truck / freight wagon
      rect(px, 3, 14, 28, 24, P.metalDark);
      rect(px, 4, 12, 27, 18, P.metal);
      rect(px, 5, 8, 18, 14, P.wall);
      rect(px, 6, 9, 17, 13, P.parchment);
      rect(px, 19, 9, 26, 14, P.clothBlue);
      disc(px, 8, 26, 3, P.outline);
      disc(px, 8, 26, 1, P.metal);
      disc(px, 24, 26, 3, P.outline);
      disc(px, 24, 26, 1, P.metal);
      rect(px, 20, 6, 25, 9, P.window);
    },
  };

  // Extra raw-only frames for ATLAS extras
  const extras = {
    phalanx(px) {
      for (let i = 0; i < 3; i++) {
        const bx = 5 + i * 8;
        disc(px, bx + 4, 15, 5, P.metal);
        disc(px, bx + 4, 15, 3, P.gold);
        rect(px, bx + 1, 7, bx + 7, 13, P.clothRed);
        rect(px, bx + 2, 4, bx + 6, 7, P.skin);
        for (let y = 1; y <= 20; y++) px.push([bx + 8, y, P.wood]);
      }
      rect(px, 9, 22, 10, 28, P.outline);
      rect(px, 16, 22, 17, 28, P.outline);
      rect(px, 23, 22, 24, 28, P.outline);
    },
    legion(px) {
      rect(px, 10, 8, 22, 20, P.metal);
      rect(px, 11, 9, 21, 12, P.metalDark);
      rect(px, 11, 14, 21, 17, P.metalDark);
      rect(px, 11, 4, 21, 8, P.skin);
      rect(px, 10, 2, 22, 4, P.gold);
      rect(px, 13, 1, 19, 2, P.clothRed);
      rect(px, 3, 9, 10, 22, P.metalDark);
      rect(px, 4, 10, 9, 21, P.clothRed);
      rect(px, 5, 13, 8, 16, P.gold);
      rect(px, 22, 7, 25, 18, P.metal);
      rect(px, 13, 20, 14, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    musketeer(px) {
      rect(px, 11, 8, 21, 20, P.clothPurple);
      rect(px, 12, 9, 20, 13, P.wall);
      rect(px, 12, 4, 20, 8, P.skin);
      rect(px, 10, 1, 22, 3, P.outline);
      rect(px, 18, 0, 24, 4, P.clothRed);
      rect(px, 20, 11, 30, 13, P.wood);
      rect(px, 28, 10, 30, 14, P.metal);
      rect(px, 13, 20, 14, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    diplomat(px) {
      makers.envoy(px);
    },
  };

  UNIT_TYPES_LIVE.forEach((t, i) => {
    const col = i % cols, row = (i / cols) | 0;
    const ox = col * cw, oy = row * ch;
    const px = [];
    if (!makers[t]) throw new Error('missing maker ' + t);
    makers[t](px);
    blit(png, ox, oy, px);
    outlineSprite(png, ox, oy, cw, ch);
    const frame = createPNG(cw, ch);
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++)
        setPx(frame, x, y, getPx(png, ox + x, oy + y));
    save(frame, `unit_${t}.png`, RAW);
    save(frame, `unit_${t}.png`, GEN);
  });

  for (const [t, fn] of Object.entries(extras)) {
    const frame = createPNG(cw, ch);
    const px = [];
    fn(px);
    blit(frame, 0, 0, px);
    outlineSprite(frame, 0, 0, cw, ch);
    save(frame, `unit_${t}.png`, RAW);
    save(frame, `unit_${t}.png`, GEN);
  }

  saveBoth(png, 'units.png');
  const meta = { frameW: 32, frameH: 32, cols, types: UNIT_TYPES_LIVE };
  fs.writeFileSync(path.join(OUT, 'units.json'), JSON.stringify(meta, null, 2) + '\n');
  fs.writeFileSync(path.join(RAW, 'units.json'), JSON.stringify(meta, null, 2) + '\n');
  fs.writeFileSync(path.join(GEN, 'units.json'), JSON.stringify(meta, null, 2) + '\n');
  console.log('  units.json → 22 types, 128×192');
}

function genCities() {
  console.log('Cities atlas 192×192 (locked roofs/walls)...');
  const civColors = [P.roofBlue, P.roofRed, P.roofGreen, P.roofPurple];
  const civCloth = [P.clothBlue, P.clothRed, P.clothGreen, P.clothPurple];
  const tiers = 4, civs = 4, cw = 48, ch = 48;
  const png = createPNG(civs * cw, tiers * ch);

  for (let civ = 0; civ < civs; civ++) {
    for (let tier = 0; tier < tiers; tier++) {
      const ox = civ * cw, oy = tier * ch;
      const roof = civColors[civ];
      const cloth = civCloth[civ];

      // ground pad (iso shadow using locked outline @ low alpha already in P.shadow)
      for (let y = 34; y < 44; y++)
        for (let x = 6; x < 42; x++) {
          if (Math.abs(x - 24) / 18 + Math.abs(y - 39) / 5 < 1)
            setPx(png, ox + x, oy + y, P.shadow);
        }

      const layouts = [
        [[15, 22, 16, 13]],
        [[7, 24, 14, 12], [22, 22, 16, 14], [15, 16, 12, 11]],
        [[5, 26, 13, 12], [18, 24, 15, 14], [10, 15, 13, 13], [28, 16, 13, 13]],
        [[3, 28, 13, 12], [15, 26, 15, 14], [30, 28, 13, 12], [8, 15, 13, 14], [23, 13, 15, 16], [16, 6, 14, 12]],
      ];
      const buildings = layouts[tier];
      for (const [bx, by, bw, bh] of buildings) {
        for (let y = by; y < by + bh; y++)
          for (let x = bx; x < bx + bw; x++) {
            const edge = x === bx || x === bx + bw - 1 || y === by + bh - 1;
            // LOCKED: wall / wallDark only — no lightened midtones
            const litFace = x < bx + (bw >> 1);
            setPx(png, ox + x, oy + y, edge ? P.wallDark : litFace ? P.wall : P.wallDark);
          }
        // roof — exact civ roof, dither with cloth for shade (both locked)
        const roofH = 5 + Math.min(tier, 2);
        for (let y = by - roofH; y < by; y++) {
          const inset = by - y;
          for (let x = bx + inset - 3; x < bx + bw - inset + 3; x++) {
            if (x < bx - 2 || x > bx + bw + 1) continue;
            const lit = x < bx + (bw >> 1);
            // shade SE with cloth (locked), not lightened roof
            setPx(png, ox + x, oy + y, lit ? roof : dither2(roof, cloth, 0.55, x, y));
          }
        }
        // windows
        if (tier >= 1) {
          for (const wx of [2, 6, 10]) {
            if (wx < bw - 2) {
              setPx(png, ox + bx + wx, oy + by + 3, P.window);
              setPx(png, ox + bx + wx, oy + by + 4, P.window);
              if (tier >= 2) {
                setPx(png, ox + bx + wx, oy + by + 7, P.window);
                setPx(png, ox + bx + wx, oy + by + 8, P.window);
              }
            }
          }
        }
        // door
        const dx = bx + (bw >> 1);
        setPx(png, ox + dx, oy + by + bh - 3, P.wood);
        setPx(png, ox + dx, oy + by + bh - 2, P.wood);
        setPx(png, ox + dx - 1, oy + by + bh - 2, P.wood);
      }

      if (tier >= 2) {
        for (let i = 0; i < 42; i++) {
          const t = i / 41;
          const x1 = (5 + t * 38) | 0;
          const y1 = (37 - Math.abs(t - 0.5) * 8) | 0;
          setPx(png, ox + x1, oy + y1, P.rockMid);
          setPx(png, ox + x1, oy + y1 - 1, P.rockLite);
          if (i % 4 === 0) setPx(png, ox + x1, oy + y1 - 2, P.rockDark);
        }
        for (const tx of [5, 39]) {
          for (let y = 28; y < 38; y++)
            for (let x = tx; x < tx + 4; x++)
              setPx(png, ox + x, oy + y, P.rockMid);
          for (let x = tx; x < tx + 4; x++)
            setPx(png, ox + x, oy + 27, roof);
        }
      }

      const fx = 24, fy = Math.max(2, 8 - tier * 2);
      for (let y = fy; y < fy + 14 + tier; y++) setPx(png, ox + fx, oy + y, P.wood);
      for (let y = fy; y < fy + 6; y++)
        for (let x = fx + 1; x < fx + 9 + (tier > 1 ? 2 : 0); x++)
          setPx(png, ox + x, oy + y, (x + y) % 2 ? roof : cloth);

      if (tier === 3) {
        for (let y = 3; y < 15; y++)
          for (let x = 19; x < 29; x++) {
            if (Math.abs(x - 24) < (15 - y) / 2.5)
              setPx(png, ox + x, oy + y, y < 6 ? P.gold : roof);
          }
      }

      outlineSprite(png, ox, oy, cw, ch);

      const frame = createPNG(cw, ch);
      for (let y = 0; y < ch; y++)
        for (let x = 0; x < cw; x++)
          setPx(frame, x, y, getPx(png, ox + x, oy + y));
      const civNames = ['aurora', 'solara', 'verdant', 'obsidian'];
      save(frame, `city_${civNames[civ]}_t${tier}.png`, RAW);
      save(frame, `city_${civNames[civ]}_t${tier}.png`, GEN);
    }
  }
  saveBoth(png, 'cities.png');
  const meta = { frameW: 48, frameH: 48, civs, tiers };
  fs.writeFileSync(path.join(OUT, 'cities.json'), JSON.stringify(meta, null, 2) + '\n');
  fs.writeFileSync(path.join(RAW, 'cities.json'), JSON.stringify(meta, null, 2) + '\n');
}

function genUI() {
  console.log('UI chrome (locked fills)...');
  const panel = createPNG(96, 96);
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    const edge = x < 3 || x > 92 || y < 3 || y > 92;
    const inset = x >= 6 && x <= 89 && y >= 6 && y <= 89;
    if (edge) setPx(panel, x, y, P.uiBorder);
    else if (x === 3 || y === 3) setPx(panel, x, y, P.uiHi);
    else if (x === 92 || y === 92) setPx(panel, x, y, P.outline);
    else if (inset && (x === 6 || y === 6 || x === 89 || y === 89)) setPx(panel, x, y, P.parchment);
    else setPx(panel, x, y, P.uiBg);
  }
  for (const [cx, cy] of [[4, 4], [88, 4], [4, 88], [88, 88]]) {
    for (let i = 0; i < 6; i++) {
      setPx(panel, cx + i, cy, P.gold);
      setPx(panel, cx, cy + i, P.gold);
    }
  }
  saveBoth(panel, 'ui_panel.png');

  // Buttons: ONLY locked uiBg / uiBorder / uiHi / outline — bevel via placement not midtones
  for (const [name, hover] of [['ui_button', false], ['ui_button_hover', true]]) {
    const btn = createPNG(96, 28);
    for (let y = 0; y < 28; y++) for (let x = 0; x < 96; x++) {
      if (x < 2 || x > 93 || y < 2 || y > 25) {
        setPx(btn, x, y, hover ? P.uiHi : P.uiBorder);
      } else if (y === 2 || x === 2) {
        setPx(btn, x, y, P.uiHi);
      } else if (y === 25 || x === 93) {
        setPx(btn, x, y, P.outline);
      } else if (hover && y < 10) {
        // hover: top half uiHi dither with uiBg (locked)
        setPx(btn, x, y, dither2(P.uiBgSolid, P.uiHi, 0.35, x, y));
      } else {
        setPx(btn, x, y, P.uiBgSolid);
      }
    }
    saveBoth(btn, name + '.png');
  }

  const icons = ['food','shield','trade','gold','science','happy','unhappy','move','fortify','endturn','tech','diplo','save','load'];
  const iconSheet = createPNG(icons.length * 16, 16);
  const paints = {
    food(x, y) {
      if (y >= 4 && y <= 13 && Math.abs(x - 8) < 3 + (y > 10 ? 1 : 0)) return P.grassLite;
      if (y >= 2 && y <= 5 && Math.abs(x - 8) <= 2) return P.gold;
      if (y === 3 && (x === 5 || x === 11)) return P.grassHi;
      return null;
    },
    shield(x, y) {
      if (x >= 4 && x <= 11 && y >= 2 && y <= 13 && !(y > 10 && (x < 5 || x > 10))) return y < 4 ? P.gold : P.metal;
      if (x >= 6 && x <= 9 && y >= 5 && y <= 10) return P.clothBlue;
      return null;
    },
    trade(x, y) {
      if ((x === y || x + y === 15) && x >= 2 && x <= 13) return P.gold;
      if ((x === y + 1 || x + y === 14) && x >= 3 && x <= 12) return P.wood;
      return null;
    },
    gold(x, y) {
      const d = (x - 8) ** 2 + (y - 8) ** 2;
      if (d < 20) return P.gold;
      if (d < 36) return P.outline;
      if (y >= 11 && y <= 13 && x >= 5 && x <= 11) return P.gold;
      return null;
    },
    science(x, y) {
      if (x === 8 && y >= 2 && y <= 12) return P.oceanLite;
      if (y === 5 && x >= 4 && x <= 12) return P.oceanLite;
      if ((x - 5) ** 2 + (y - 11) ** 2 < 8) return P.metal;
      if ((x - 11) ** 2 + (y - 11) ** 2 < 8) return P.metal;
      return null;
    },
    happy(x, y) {
      if ((x - 8) ** 2 + (y - 8) ** 2 < 36) return P.gold;
      if ((x === 5 || x === 11) && y === 6) return P.outline;
      if (y === 11 && x >= 5 && x <= 11) return P.outline;
      if (y === 10 && (x === 5 || x === 11)) return P.outline;
      return null;
    },
    unhappy(x, y) {
      if ((x - 8) ** 2 + (y - 8) ** 2 < 36) return P.clothRed;
      if ((x === 5 || x === 11) && y === 6) return P.outline;
      if (y === 10 && x >= 5 && x <= 11) return P.outline;
      return null;
    },
    move(x, y) {
      if (x >= 2 && x <= 10 && y >= 7 && y <= 9) return P.uiHi;
      if (x >= 8 && Math.abs(y - 8) + (14 - x) < 5) return P.uiHi;
      return null;
    },
    fortify(x, y) {
      if (x >= 4 && x <= 11 && y >= 3 && y <= 12) return P.metalDark;
      if (x >= 6 && x <= 9 && y >= 5 && y <= 10) return P.metal;
      if (y === 12 && x >= 3 && x <= 12) return P.wood;
      return null;
    },
    endturn(x, y) {
      const d = Math.abs(Math.hypot(x - 8, y - 8) - 5);
      if (d < 1.5 && !(x > 8 && y < 8)) return P.gold;
      if (x >= 8 && x <= 12 && y >= 3 && y <= 5) return P.gold;
      return null;
    },
    tech(x, y) {
      if ((x - 8) ** 2 + (y - 8) ** 2 < 16) return P.metal;
      if (x === 8 || y === 8) return P.parchment;
      if ((x === 5 || x === 11) && (y === 5 || y === 11)) return P.metalDark;
      return null;
    },
    diplo(x, y) {
      if (y >= 6 && y <= 11 && x >= 2 && x <= 13) return P.parchment;
      if (x >= 6 && x <= 9 && y >= 3 && y <= 12) return P.clothPurple;
      if (x >= 7 && x <= 8 && y >= 8 && y <= 9) return P.gold;
      return null;
    },
    save(x, y) {
      if (x >= 4 && x <= 11 && y >= 3 && y <= 13) return P.clothBlue;
      if (x >= 6 && x <= 9 && y >= 3 && y <= 6) return P.wall;
      if (x >= 5 && x <= 10 && y >= 9 && y <= 11) return P.uiHi;
      return null;
    },
    load(x, y) {
      if (x >= 3 && x <= 12 && y >= 5 && y <= 13) return P.parchment;
      if (x >= 4 && x <= 11 && y >= 3 && y <= 6) return P.uiBorder;
      if (x >= 6 && x <= 9 && y >= 8 && y <= 11) return P.wood;
      return null;
    },
  };
  icons.forEach((name, i) => {
    const ox = i * 16;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const c = paints[name](x, y);
      if (c) setPx(iconSheet, ox + x, y, c);
    }
    outlineSprite(iconSheet, ox, 0, 16, 16);
  });
  saveBoth(iconSheet, 'icons.png');
  fs.writeFileSync(path.join(OUT, 'icons.json'), JSON.stringify({ size: 16, icons }, null, 2) + '\n');
}

function genFog() {
  console.log('Fog / unexplored (locked)...');
  const fog = createPNG(64, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    if (diamondEdge(x, y)) setPx(fog, x, y, P.fogEdge);
    else {
      // dither fog / fogEdgeSolid at alpha via locked fog colors only
      setPx(fog, x, y, hash(x, y, 99) > 0.55 ? P.fog : P.fogEdge);
    }
  }
  saveBoth(fog, 'fog.png');

  // unexplored: LOCKED #101420 / #1C2030 / #242C3C + 1px #14100C outline
  const dark = createPNG(64, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    if (diamondEdge(x, y)) {
      setPx(dark, x, y, P.outline);
      continue;
    }
    const n = hash(x, y, 42);
    const L = lightBias(x, y);
    if (n > 0.72) setPx(dark, x, y, P.fogEdgeSolid);
    else if (L > 0.55 && n > 0.4) setPx(dark, x, y, P.uiBgSolid);
    else setPx(dark, x, y, P.fogSolid);
  }
  saveBoth(dark, 'unexplored.png');
}

function genImprovements() {
  console.log('Improvements (+ outlines)...');
  const existing = path.join(OUT, 'improvements.png');
  if (fs.existsSync(existing)) {
    try {
      const cur = PNG.sync.read(fs.readFileSync(existing));
      if (cur.width >= 320) {
        console.log('  keep existing improvements.png', cur.width + 'x' + cur.height);
        return;
      }
    } catch (_) {}
  }
  const png = createPNG(320, 32);
  // irrigation — locked river colors
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    if ((x + y * 2) % 7 < 2) setPx(png, x, y, [P.river[0], P.river[1], P.river[2], 200]);
    if ((x * 2 + y) % 9 === 0) setPx(png, x, y, [P.riverLite[0], P.riverLite[1], P.riverLite[2], 180]);
  }
  // mine
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    const d = (x - 32) ** 2 + (y - 14) ** 2;
    if (d < 55) setPx(png, 64 + x, y, P.rockDark);
    if (d < 28) setPx(png, 64 + x, y, P.rockMid);
    if (x >= 30 && x <= 34 && y >= 2 && y <= 14) setPx(png, 64 + x, y, P.wood);
    if (y === 8 && x >= 26 && x <= 38) setPx(png, 64 + x, y, P.metalDark);
  }
  // fortress
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    if (x >= 16 && x <= 48 && (y === 8 || y === 22)) setPx(png, 128 + x, y, P.rockMid);
    if ((x === 16 || x === 48) && y >= 8 && y <= 22) setPx(png, 128 + x, y, P.rockMid);
    if ((x === 16 || x === 32 || x === 48) && y >= 4 && y <= 8) {
      setPx(png, 128 + x, y, P.rockLite);
      setPx(png, 128 + x + 1, y, P.rockLite);
    }
    if (x >= 28 && x <= 36 && y >= 12 && y <= 18) setPx(png, 128 + x, y, P.wall);
  }
  // road
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    const d1 = Math.abs((x - 32) * 0.5 - (y - 16));
    const d2 = Math.abs((x - 32) * 0.5 + (y - 16));
    if (d1 < 2 || d2 < 2) setPx(png, 192 + x, y, P.plainsDark);
    if (d1 < 1 || d2 < 1) setPx(png, 192 + x, y, P.plainsMid);
  }
  // 4 rail — dual metal rails
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    const across = (x - 32) * 0.5 - (y - 16);
    const along = (x - 32) * 0.5 + (y - 16);
    if (Math.abs(across) < 1.0 || Math.abs(across - 3) < 1.0) setPx(png, 256 + x, y, P.metal);
    if (Math.abs(across) < 0.5 || Math.abs(across - 3) < 0.5) setPx(png, 256 + x, y, P.metalDark);
    if (Math.abs(along) % 4 < 1.2 && Math.abs(across) < 4) setPx(png, 256 + x, y, P.wood);
  }
  // 1px outlines per cell
  for (let cell = 0; cell < 5; cell++) {
    outlineSprite(png, cell * 64, 0, 64, 32);
  }
  saveBoth(png, 'improvements.png');
}

function genWonders() {
  console.log('Wonders...');
  const png = createPNG(96, 32);
  for (let y = 12; y < 28; y++) for (let x = 6; x < 26; x++) setPx(png, x, y, P.wall);
  for (let y = 6; y < 12; y++) {
    const inset = 12 - y;
    for (let x = 4 + inset; x < 28 - inset; x++) setPx(png, x, y, P.gold);
  }
  for (const cx of [10, 16, 22])
    for (let y = 4; y < 12; y++) setPx(png, cx, y, P.wall);
  for (let y = 14; y < 20; y++) for (let x = 14; x < 18; x++) setPx(png, x, y, P.window);
  outlineSprite(png, 0, 0, 32, 32);

  for (let y = 8; y < 28; y++) for (let x = 44; x < 52; x++) setPx(png, x, y, P.gold);
  for (let y = 4; y < 10; y++) for (let x = 45; x < 51; x++) setPx(png, x, y, P.skin);
  for (let y = 10; y < 14; y++) {
    for (let x = 36; x < 44; x++) setPx(png, x, y, P.gold);
    for (let x = 52; x < 60; x++) setPx(png, x, y, P.gold);
  }
  for (let x = 40; x < 56; x++) setPx(png, x, 6, P.gold);
  outlineSprite(png, 32, 0, 32, 32);

  for (let y = 2; y < 28; y++) {
    const half = Math.max(1, (28 - y) / 5);
    for (let x = 80 - half; x <= 80 + half; x++)
      setPx(png, x | 0, y, y < 8 ? P.oceanLite : (y < 16 ? P.metal : P.metalDark));
  }
  for (let x = 72; x < 88; x++) {
    setPx(png, x, 26, P.rockMid);
    setPx(png, x, 27, P.rockDark);
  }
  for (let y = 10; y < 14; y++) setPx(png, 80, y, P.gold);
  outlineSprite(png, 64, 0, 32, 32);
  saveBoth(png, 'wonders.png');
}

function genTitleBanner() {
  console.log('Title banner (locked uiBg)...');
  const png = createPNG(480, 120);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 480; x++) {
    const inPanel = x >= 12 && x < 468 && y >= 6 && y < 114;
    if (!inPanel) continue;
    const edge = x < 18 || x > 461 || y < 12 || y > 107;
    if (edge) setPx(png, x, y, P.uiBorder);
    else if (x < 20 || y < 14) setPx(png, x, y, P.uiHi);
    else if (x > 459 || y > 105) setPx(png, x, y, P.outline);
    else setPx(png, x, y, P.uiBg); // LOCKED — was #181C30
  }
  for (let y = 28; y < 70; y++) for (let x = 40; x < 440; x++) {
    if (x < 44 || x > 435 || y < 32 || y > 65) setPx(png, x, y, P.uiBorder);
    else setPx(png, x, y, P.parchment);
  }
  const terrains = [P.oceanMid, P.grassMid, P.plainsMid, P.treeMid, P.hillMid, P.rockMid, P.sandMid];
  for (let i = 0; i < 7; i++) {
    const cx = 55 + i * 55, cy = 92;
    for (let y = 0; y < 20; y++) for (let x = 0; x < 40; x++) {
      if (Math.abs(x - 20) / 20 + Math.abs(y - 10) / 10 < 1)
        setPx(png, cx + x - 20, cy + y - 10, terrains[i]);
    }
  }
  for (let x = 200; x < 280; x++) {
    setPx(png, x, 16, P.gold);
    setPx(png, x, 24, P.gold);
  }
  for (const px of [210, 240, 270])
    for (let y = 10; y < 18; y++) setPx(png, px, y, P.gold);
  saveBoth(png, 'title_banner.png');
}

function genMinimapFrame() {
  const png = createPNG(160, 120);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 160; x++) {
    const border = x < 4 || x > 155 || y < 4 || y > 115;
    const inner = x >= 8 && x <= 151 && y >= 8 && y <= 111;
    if (border) setPx(png, x, y, P.uiBorder);
    else if (x === 4 || y === 4) setPx(png, x, y, P.uiHi);
    else if (x === 155 || y === 115) setPx(png, x, y, P.outline);
    else if (!inner) setPx(png, x, y, P.uiBg);
  }
  for (const [cx, cy] of [[5, 5], [150, 5], [5, 110], [150, 110]]) {
    setPx(png, cx, cy, P.gold);
    setPx(png, cx + 1, cy, P.gold);
    setPx(png, cx, cy + 1, P.gold);
  }
  saveBoth(png, 'minimap_frame.png');
}

function verifyPalette() {
  console.log('Palette verify...');
  const lockedRGB = new Set(
    Object.values(P).map((c) => `${c[0]},${c[1]},${c[2]}`)
  );
  // also allow shadow alpha variants of outline, fog alphas
  const files = fs.readdirSync(OUT).filter((f) => f.endsWith('.png'));
  let worst = [];
  for (const f of files) {
    const png = PNG.sync.read(fs.readFileSync(path.join(OUT, f)));
    let off = 0, opaque = 0;
    const offenders = new Map();
    for (let i = 0; i < png.data.length; i += 4) {
      const a = png.data[i + 3];
      if (a < 8) continue;
      opaque++;
      const rgb = `${png.data[i]},${png.data[i + 1]},${png.data[i + 2]}`;
      if (!lockedRGB.has(rgb)) {
        off++;
        offenders.set(rgb, (offenders.get(rgb) || 0) + 1);
      }
    }
    const pct = opaque ? ((off / opaque) * 100).toFixed(1) : '0';
    if (off > 0) {
      const top = [...offenders.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
      worst.push({ f, pct, off, opaque, top });
      console.log(`  WARN ${f}: ${pct}% off (${off}/${opaque})`, top.map(([k, n]) => `#${k}×${n}`).join(' '));
    } else {
      console.log(`  OK   ${f}: 0% off (${opaque} px)`);
    }
  }
  // agent bb width
  const units = PNG.sync.read(fs.readFileSync(path.join(OUT, 'units.png')));
  const agentIdx = UNIT_TYPES_LIVE.indexOf('agent');
  const col = agentIdx % 4, row = (agentIdx / 4) | 0;
  let minX = 32, maxX = 0;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const i = ((row * 32 + y) * 128 + col * 32 + x) << 2;
    if (units.data[i + 3] > 0) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
  }
  console.log(`  agent bb width: ${maxX - minX + 1}px (x ${minX}-${maxX})`);
  // improvements outline count
  const imp = PNG.sync.read(fs.readFileSync(path.join(OUT, 'improvements.png')));
  let ol = 0;
  for (let i = 0; i < imp.data.length; i += 4) {
    if (imp.data[i] === 0x14 && imp.data[i + 1] === 0x10 && imp.data[i + 2] === 0x0c && imp.data[i + 3] === 255) ol++;
  }
  console.log(`  improvements outline px: ${ol}`);
  return worst;
}

console.log('Epoch II rich art pack (palette-locked) →', OUT);
genTerrains();
genUnits();
genCities();
genUI();
genFog();
genImprovements();
genWonders();
genTitleBanner();
genMinimapFrame();
const worst = verifyPalette();
console.log('Done. Raw/gen mirrors in', RAW, GEN);
if (worst.length) console.log('Off-palette files:', worst.length);
