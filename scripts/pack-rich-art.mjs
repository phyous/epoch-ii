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
  return worst;
}

console.log('Epoch II rich art pack (palette-locked) →', OUT);
genTerrains();
genUI();
genFog();
genTitleBanner();
genMinimapFrame();
const worst = verifyPalette();
console.log('Done. Raw/gen mirrors in', RAW, GEN);
if (worst.length) console.log('Off-palette files:', worst.length);
