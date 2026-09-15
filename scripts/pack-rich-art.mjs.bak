/**
 * Epoch II — Rich original pixel art packer (STYLE_GUIDE + ATLAS_LAYOUT).
 * GenerateImage MCP unavailable in executor; this pipeline authors original
 * locked-palette sprites matching PROMPT_SHEETS subjects, then packs atlases.
 */
import { PNG } from 'pngjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'public/assets');
const RAW = path.join(ROOT, 'art-raw');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(RAW, { recursive: true });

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
  uiBg: [0x1c, 0x20, 0x30, 245],
  uiBorder: [0xb4, 0x94, 0x40, 255],
  uiHi: [0xdc, 0xbc, 0x60, 255],
  parchment: [0xe4, 0xd0, 0x9e, 255],
};

function createPNG(w, h) {
  const png = new PNG({ width: w, height: h, filterType: -1 });
  png.data.fill(0);
  return png;
}
function setPx(png, x, y, c) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height || !c) return;
  const i = (png.width * y + x) << 2;
  png.data[i] = c[0]; png.data[i + 1] = c[1]; png.data[i + 2] = c[2]; png.data[i + 3] = c[3];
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
}
function inDiamond(x, y, w = 64, h = 32) {
  const dx = Math.abs(x - (w - 1) / 2) / (w / 2);
  const dy = Math.abs(y - (h - 1) / 2) / (h / 2);
  return dx + dy <= 1.02;
}
function diamondEdge(x, y, w = 64, h = 32) {
  const dx = Math.abs(x - (w - 1) / 2) / (w / 2);
  const dy = Math.abs(y - (h - 1) / 2) / (h / 2);
  const d = dx + dy;
  return d > 0.88 && d <= 1.02;
}
function hash(x, y, s = 0) {
  let n = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
  n = (n ^ (n >>> 15)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function lerp(a, b, t) {
  return [
    (a[0] + (b[0] - a[0]) * t) | 0,
    (a[1] + (b[1] - a[1]) * t) | 0,
    (a[2] + (b[2] - a[2]) * t) | 0,
    (a[3] + (b[3] - a[3]) * t) | 0,
  ];
}
function darken(c, amt) {
  return [Math.max(0, c[0] - amt), Math.max(0, c[1] - amt), Math.max(0, c[2] - amt), c[3]];
}
function lighten(c, amt) {
  return [Math.min(255, c[0] + amt), Math.min(255, c[1] + amt), Math.min(255, c[2] + amt), c[3]];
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
      let c = paint(x, y, w, h);
      // upper-left light bias
      if (x + y * 0.5 < 28) c = lighten(c, 6);
      if (x + y > 58) c = darken(c, 14);
      setPx(png, x, y, c);
    }
  }
  saveBoth(png, `terrain_${name}.png`);
}

function genTerrains() {
  console.log('Terrains (rich)...');
  drawTerrainTile('ocean', (x, y) => {
    const wave = Math.sin(x * 0.35 + y * 0.6) * 0.45 + Math.sin(x * 0.12 - y * 0.28) * 0.3;
    let c = wave > 0.4 ? P.oceanLite : wave > 0 ? P.oceanMid : P.oceanDeep;
    if (hash(x, y, 1) > 0.94) c = P.oceanFoam;
    if ((x + y * 3) % 11 === 0 && hash(x, y, 2) > 0.4) c = P.oceanFoam;
    if (y < 9) c = lerp(c, P.oceanLite, 0.3);
    return c;
  });
  drawTerrainTile('grassland', (x, y) => {
    const n = hash(x, y, 2) * 0.55 + hash(x >> 1, y >> 1, 3) * 0.45;
    let c = n > 0.65 ? P.grassLite : n > 0.38 ? P.grassMid : P.grassDark;
    if (hash(x, y, 4) > 0.91) c = P.grassHi;
    // sparse flowers / hi flecks
    if (hash(x, y, 5) > 0.97) c = P.grassHi;
    // ordered dither blend
    if (((x ^ y) & 1) && n > 0.45 && n < 0.55) c = P.grassLite;
    return c;
  });
  drawTerrainTile('plains', (x, y) => {
    const n = hash(x, y, 6);
    let c = n > 0.58 ? P.plainsLite : n > 0.3 ? P.plainsMid : P.plainsDark;
    if ((x + y * 2) % 8 === 0) c = lerp(c, P.plainsDark, 0.4);
    if (hash(x, y, 7) > 0.96) c = P.grassMid;
    return c;
  });
  drawTerrainTile('forest', (x, y) => {
    let c = hash(x, y, 8) > 0.5 ? P.grassDark : P.treeDark;
    const trees = [
      [16, 8], [26, 6], [36, 9], [46, 7], [22, 14], [34, 13], [44, 15],
      [18, 18], [30, 19], [42, 18], [28, 10], [38, 20],
    ];
    for (const [tx, ty] of trees) {
      const dx = x - tx, dy = y - ty;
      const r2 = dx * dx + dy * dy * 2.4;
      if (r2 < 42) {
        const elev = 1 - Math.sqrt(r2) / 6.5;
        if (elev > 0.75) return lighten(P.treeLite, x < tx ? 8 : 0);
        if (elev > 0.45) return P.treeMid;
        return P.treeDark;
      }
      if (Math.abs(dx) <= 1 && dy >= 2 && dy <= 6) return P.trunk;
    }
    if (hash(x, y, 9) > 0.92) c = P.grassMid;
    return c;
  });
  drawTerrainTile('hills', (x, y) => {
    const ridge = 13 + Math.sin((x - 32) * 0.16) * 8 + Math.sin(x * 0.38) * 2.5;
    if (y < ridge - 4) {
      const lit = x < 32 + Math.sin(y * 0.2) * 4;
      return lit ? P.hillLite : P.hillMid;
    }
    if (y < ridge) return P.outline;
    if ((y | 0) % 4 === 0) return P.hillDark;
    return hash(x, y, 10) > 0.5 ? P.hillMid : P.hillDark;
  });
  drawTerrainTile('mountains', (x, y) => {
    const peakL = 13 + Math.abs(x - 18) * 1.4;
    const peakR = 11 + Math.abs(x - 46) * 1.5;
    const peakC = 6 + Math.abs(x - 32) * 1.15;
    const peak = Math.min(peakL, peakR, peakC);
    if (y < peak - 6) {
      if (y < peak - 10 && Math.abs(x - 32) < 8) return P.snow;
      return x < 32 ? P.rockLite : P.rockMid;
    }
    if (y < peak) return x < 32 ? P.rockMid : P.rockDark;
    if (y < peak + 3) return P.rockDark;
    return hash(x, y, 11) > 0.55 ? P.hillDark : P.rockDark;
  });
  drawTerrainTile('desert', (x, y) => {
    const dune = Math.sin(x * 0.2) * 5 + Math.cos(y * 0.32 + x * 0.06) * 3;
    const n = (y + dune) / 32;
    let c = n < 0.3 ? P.sandLite : n < 0.58 ? P.sandMid : P.sandDark;
    if (Math.abs(y - (15 + Math.sin(x * 0.18) * 5)) < 1.2) c = P.sandLite;
    if (hash(x, y, 12) > 0.97) c = P.sandLite;
    if (((x + y) & 3) === 0 && n > 0.4 && n < 0.5) c = lerp(c, P.sandDark, 0.3);
    return c;
  });
  drawTerrainTile('swamp', (x, y) => {
    if (hash(x >> 1, y >> 1, 13) > 0.58) {
      return hash(x, y, 14) > 0.7 ? lighten(P.swampWater, 10) : P.swampWater;
    }
    if (hash(x, y, 15) > 0.9) return P.treeDark;
    if (hash(x, y, 16) > 0.93 && y < 18) return P.grassLite;
    return hash(x, y, 17) > 0.5 ? P.swampMid : P.swampDark;
  });
  drawTerrainTile('river', (x, y) => {
    const meander = Math.sin(y * 0.35) * 4;
    const d = Math.abs((x - 32 - meander) * 0.4 + (y - 16) * 0.75);
    if (d < 3.2) return hash(x, y, 18) > 0.5 ? P.riverLite : P.river;
    if (d < 5) return P.oceanFoam;
    if (d < 7.5) return P.grassDark;
    return hash(x, y, 19) > 0.5 ? P.grassMid : P.plainsMid;
  });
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

function genUnits() {
  console.log('Units atlas 128×192 (21 types)...');
  const types = [
    'settler', 'warrior', 'archer', 'spearman',
    'horseman', 'swordsman', 'knight', 'musketman',
    'cannon', 'rifleman', 'cavalry', 'tank',
    'phalanx', 'legion', 'musketeer', 'trireme',
    'caravel', 'battleship', 'fighter', 'bomber',
    'diplomat',
  ];
  const cols = 4, rows = 6, cw = 32, ch = 32;
  const png = createPNG(cols * cw, rows * ch);

  const makers = {
    settler(px) {
      // cart
      rect(px, 7, 20, 25, 25, P.wood);
      rect(px, 8, 18, 24, 20, P.wall);
      disc(px, 10, 26, 3, P.metalDark);
      disc(px, 22, 26, 3, P.metalDark);
      // colonist
      rect(px, 13, 10, 19, 18, P.clothBlue);
      rect(px, 13, 6, 19, 10, P.skin);
      rect(px, 12, 5, 20, 6, P.wood); // hat
      rect(px, 20, 11, 24, 16, P.wood); // pack
      rect(px, 24, 8, 25, 18, P.wood); // staff
    },
    warrior(px) {
      rect(px, 12, 9, 20, 20, P.clothRed);
      rect(px, 13, 5, 19, 9, P.skin);
      rect(px, 12, 4, 20, 5, P.outline); // hair
      rect(px, 21, 7, 23, 18, P.wood); // club
      disc(px, 9, 14, 4, P.metalDark); // shield
      disc(px, 9, 14, 2, P.gold);
      rect(px, 13, 20, 14, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
      rect(px, 12, 14, 20, 15, P.gold);
    },
    archer(px) {
      rect(px, 11, 9, 19, 20, P.clothGreen);
      rect(px, 12, 5, 18, 9, P.skin);
      // bow arc
      for (let y = 5; y <= 20; y++) {
        const bend = Math.abs(y - 12) / 7;
        px.push([22 + (bend * 2) | 0, y, P.wood]);
        px.push([23 + (bend * 2) | 0, y, P.wood]);
      }
      rect(px, 19, 12, 25, 13, P.metal); // arrow
      rect(px, 8, 10, 11, 18, P.wood); // quiver
      rect(px, 12, 20, 13, 28, P.outline);
      rect(px, 16, 20, 17, 28, P.outline);
    },
    spearman(px) {
      rect(px, 12, 9, 20, 20, P.clothBlue);
      rect(px, 13, 5, 19, 9, P.skin);
      disc(px, 8, 14, 5, P.gold);
      disc(px, 8, 14, 3, P.clothRed);
      for (let y = 1; y <= 24; y++) px.push([24, y, P.wood]);
      rect(px, 23, 1, 25, 4, P.metal);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    horseman(px) {
      // horse body
      rect(px, 6, 16, 24, 23, P.plainsMid);
      rect(px, 8, 17, 22, 21, P.plainsLite);
      rect(px, 20, 12, 28, 19, P.plainsMid); // neck/head
      rect(px, 25, 10, 29, 15, P.plainsDark);
      px.push([28, 9, P.outline]); // ear
      // legs
      rect(px, 8, 23, 10, 29, P.plainsDark);
      rect(px, 14, 23, 16, 28, P.plainsDark);
      rect(px, 18, 23, 20, 29, P.plainsDark);
      rect(px, 22, 22, 24, 27, P.plainsDark);
      // rider
      rect(px, 11, 7, 18, 16, P.clothRed);
      rect(px, 12, 4, 17, 7, P.skin);
      rect(px, 19, 8, 21, 14, P.wood); // spear
    },
    swordsman(px) {
      rect(px, 12, 9, 20, 20, P.metal);
      rect(px, 13, 10, 19, 18, P.metalDark);
      rect(px, 13, 5, 19, 9, P.skin);
      rect(px, 11, 3, 21, 5, P.gold); // helmet
      rect(px, 22, 5, 24, 18, P.metal); // sword
      rect(px, 21, 17, 25, 19, P.gold);
      disc(px, 8, 14, 4, P.metal);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    knight(px) {
      rect(px, 5, 15, 25, 23, P.metalDark);
      rect(px, 7, 16, 23, 21, P.metal);
      rect(px, 20, 11, 28, 18, P.metal);
      rect(px, 24, 9, 29, 14, P.metalDark);
      rect(px, 11, 6, 19, 15, P.metal);
      rect(px, 12, 3, 18, 7, P.gold);
      for (let y = 2; y <= 14; y++) px.push([22, y, P.metal]);
      rect(px, 21, 2, 23, 4, P.gold); // lance tip
      rect(px, 8, 23, 10, 29, P.outline);
      rect(px, 14, 23, 16, 28, P.outline);
      rect(px, 20, 23, 22, 29, P.outline);
    },
    musketman(px) {
      rect(px, 12, 9, 20, 20, P.clothBlue);
      rect(px, 13, 10, 19, 14, P.wall);
      rect(px, 13, 4, 19, 9, P.skin);
      rect(px, 11, 2, 21, 4, P.outline); // tricorn-ish
      rect(px, 10, 2, 12, 5, P.outline);
      rect(px, 20, 2, 22, 5, P.outline);
      rect(px, 20, 11, 29, 13, P.wood);
      rect(px, 27, 10, 29, 14, P.metal);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    cannon(px) {
      rect(px, 5, 18, 26, 24, P.wood);
      disc(px, 10, 26, 4, P.outline);
      disc(px, 10, 26, 2, P.metalDark);
      disc(px, 22, 26, 4, P.outline);
      disc(px, 22, 26, 2, P.metalDark);
      rect(px, 8, 11, 28, 17, P.metalDark);
      rect(px, 10, 12, 26, 16, P.metal);
      rect(px, 26, 12, 30, 16, P.outline);
      rect(px, 12, 8, 16, 11, P.wood); // carriage upright
    },
    rifleman(px) {
      rect(px, 12, 9, 20, 20, P.clothBlue);
      rect(px, 13, 4, 19, 9, P.skin);
      rect(px, 12, 2, 20, 4, P.outline);
      rect(px, 20, 10, 29, 12, P.wood);
      rect(px, 27, 9, 29, 13, P.metal);
      rect(px, 13, 12, 19, 16, P.gold); // belt kit
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    cavalry(px) {
      rect(px, 5, 15, 24, 23, P.plainsDark);
      rect(px, 7, 16, 22, 21, P.plainsMid);
      rect(px, 20, 11, 28, 18, P.plainsLite);
      rect(px, 11, 6, 19, 15, P.clothBlue);
      rect(px, 12, 3, 18, 7, P.skin);
      for (let y = 4; y <= 14; y++) px.push([23, y, P.metal]); // sabre
      rect(px, 8, 23, 10, 29, P.outline);
      rect(px, 14, 23, 16, 28, P.outline);
      rect(px, 20, 23, 22, 29, P.outline);
    },
    tank(px) {
      rect(px, 3, 20, 28, 28, P.outline);
      rect(px, 4, 21, 27, 26, P.metalDark);
      for (let x = 5; x < 27; x += 3) rect(px, x, 22, x + 1, 25, P.outline);
      rect(px, 5, 13, 26, 21, P.metal);
      rect(px, 8, 9, 24, 15, P.metalDark);
      rect(px, 11, 5, 21, 12, P.metal);
      rect(px, 19, 7, 30, 10, P.metalDark); // barrel
      rect(px, 13, 6, 17, 9, P.window);
    },
    phalanx(px) {
      // dense shield wall
      for (let i = 0; i < 3; i++) {
        const bx = 6 + i * 7;
        disc(px, bx + 4, 16, 5, P.metal);
        disc(px, bx + 4, 16, 3, P.gold);
        rect(px, bx + 2, 8, bx + 6, 14, P.clothRed);
        rect(px, bx + 2, 5, bx + 6, 8, P.skin);
        for (let y = 2; y <= 20; y++) px.push([bx + 7, y, P.wood]);
      }
      rect(px, 10, 22, 11, 28, P.outline);
      rect(px, 16, 22, 17, 28, P.outline);
      rect(px, 22, 22, 23, 28, P.outline);
    },
    legion(px) {
      rect(px, 11, 9, 21, 20, P.metal);
      rect(px, 12, 10, 20, 14, P.metalDark); // segmented
      rect(px, 12, 15, 20, 18, P.metalDark);
      rect(px, 12, 5, 20, 9, P.skin);
      rect(px, 11, 3, 21, 5, P.gold); // helm crest
      rect(px, 14, 2, 18, 3, P.clothRed);
      // scutum-like
      rect(px, 4, 10, 10, 22, P.metalDark);
      rect(px, 5, 11, 9, 21, P.clothRed);
      rect(px, 6, 14, 8, 16, P.gold);
      rect(px, 22, 8, 24, 18, P.metal); // gladius
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    musketeer(px) {
      rect(px, 12, 9, 20, 20, P.clothPurple);
      rect(px, 13, 10, 19, 14, P.wall);
      rect(px, 13, 5, 19, 9, P.skin);
      // plumed hat
      rect(px, 11, 2, 21, 5, P.outline);
      rect(px, 18, 1, 22, 4, P.clothRed); // plume
      rect(px, 20, 12, 29, 14, P.wood);
      rect(px, 27, 11, 29, 15, P.metal);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    trireme(px) {
      // iso boat hull
      for (let y = 14; y <= 24; y++) {
        const half = 10 - Math.abs(y - 19);
        for (let x = 16 - half; x <= 16 + half + 4; x++)
          px.push([x, y, y === 14 ? P.wood : P.plainsDark]);
      }
      rect(px, 8, 16, 26, 18, P.wood);
      // oars
      for (let i = 0; i < 4; i++) {
        px.push([6 + i, 18 + i, P.wood]);
        px.push([26 - i, 18 + i, P.wood]);
      }
      // mast + sail
      for (let y = 4; y <= 16; y++) px.push([16, y, P.wood]);
      rect(px, 12, 5, 20, 12, P.parchment);
      rect(px, 13, 6, 19, 11, lighten(P.parchment, 10));
      // prow
      rect(px, 24, 12, 28, 16, P.wood);
      px.push([29, 13, P.metal]);
    },
    caravel(px) {
      for (let y = 16; y <= 26; y++) {
        const half = 9 - Math.abs(y - 21);
        for (let x = 14 - half; x <= 18 + half; x++)
          px.push([x, y, P.wood]);
      }
      rect(px, 10, 17, 24, 19, P.plainsDark);
      for (let y = 3; y <= 17; y++) px.push([15, y, P.wood]);
      for (let y = 6; y <= 17; y++) px.push([20, y, P.wood]);
      rect(px, 10, 4, 15, 14, P.parchment);
      rect(px, 16, 7, 24, 15, P.parchment);
      rect(px, 11, 5, 14, 13, lighten(P.parchment, 8));
      // flag
      rect(px, 15, 2, 19, 5, P.clothBlue);
    },
    battleship(px) {
      for (let y = 16; y <= 26; y++) {
        const half = 11 - Math.abs(y - 21) * 0.8;
        for (let x = 4; x <= 4 + half * 2; x++)
          px.push([x | 0, y, P.metalDark]);
      }
      rect(px, 6, 12, 26, 18, P.metal);
      rect(px, 10, 8, 22, 14, P.metalDark);
      rect(px, 12, 5, 18, 10, P.metal);
      // turrets
      disc(px, 10, 14, 3, P.metalDark);
      disc(px, 20, 14, 3, P.metalDark);
      rect(px, 10, 11, 16, 12, P.outline); // gun
      rect(px, 20, 11, 26, 12, P.outline);
      // smokestack
      rect(px, 14, 2, 17, 8, P.outline);
      rect(px, 15, 1, 16, 2, P.oceanFoam);
    },
    fighter(px) {
      // compact monoplane planform
      rect(px, 6, 14, 26, 18, P.metal);
      rect(px, 12, 10, 20, 22, P.metalDark);
      rect(px, 14, 8, 18, 24, P.metal);
      // wings
      rect(px, 4, 13, 28, 15, P.metal);
      rect(px, 2, 14, 30, 15, P.clothBlue);
      // prop
      rect(px, 14, 5, 18, 8, P.wood);
      rect(px, 12, 6, 20, 7, P.outline);
      // tail
      rect(px, 14, 24, 18, 28, P.metalDark);
      rect(px, 10, 25, 22, 26, P.metal);
      // cockpit
      rect(px, 14, 12, 18, 15, P.window);
    },
    bomber(px) {
      rect(px, 4, 13, 28, 19, P.metalDark);
      rect(px, 8, 10, 24, 22, P.metal);
      // wide wings
      rect(px, 1, 14, 30, 17, P.metal);
      rect(px, 0, 15, 31, 16, P.metalDark);
      // engines
      disc(px, 8, 15, 2, P.outline);
      disc(px, 24, 15, 2, P.outline);
      rect(px, 12, 6, 20, 12, P.metalDark);
      rect(px, 14, 8, 18, 11, P.window);
      rect(px, 13, 22, 19, 28, P.metalDark);
      rect(px, 8, 24, 24, 25, P.metal);
    },
    diplomat(px) {
      rect(px, 11, 10, 21, 22, P.clothPurple);
      rect(px, 12, 11, 20, 16, P.metalDark); // cloak fold
      rect(px, 12, 5, 20, 10, P.skin);
      rect(px, 11, 3, 21, 5, P.outline); // hood
      rect(px, 10, 4, 12, 8, P.clothPurple);
      rect(px, 20, 12, 24, 18, P.parchment); // satchel
      rect(px, 21, 13, 23, 15, P.gold); // seal
      rect(px, 13, 22, 14, 28, P.outline);
      rect(px, 17, 22, 18, 28, P.outline);
    },
  };

  types.forEach((t, i) => {
    const col = i % cols, row = (i / cols) | 0;
    const ox = col * cw, oy = row * ch;
    const px = [];
    makers[t](px);
    blit(png, ox, oy, px);
    outlineSprite(png, ox, oy, cw, ch);
    // also save individual raw frames
    const frame = createPNG(cw, ch);
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++)
        setPx(frame, x, y, getPx(png, ox + x, oy + y));
    save(frame, `unit_${t}.png`, RAW);
  });
  saveBoth(png, 'units.png');
  const meta = { frameW: 32, frameH: 32, cols, types };
  fs.writeFileSync(path.join(OUT, 'units.json'), JSON.stringify(meta, null, 2) + '\n');
  fs.writeFileSync(path.join(RAW, 'units.json'), JSON.stringify(meta, null, 2) + '\n');
  console.log('  units.json → 21 types, 128×192');
}

function genCities() {
  console.log('Cities atlas 192×192...');
  const civColors = [P.roofBlue, P.roofRed, P.roofGreen, P.roofPurple];
  const civCloth = [P.clothBlue, P.clothRed, P.clothGreen, P.clothPurple];
  const tiers = 4, civs = 4, cw = 48, ch = 48;
  const png = createPNG(civs * cw, tiers * ch);

  for (let civ = 0; civ < civs; civ++) {
    for (let tier = 0; tier < tiers; tier++) {
      const ox = civ * cw, oy = tier * ch;
      const roof = civColors[civ];
      const cloth = civCloth[civ];
      // ground shadow
      for (let y = 32; y < 44; y++)
        for (let x = 4; x < 44; x++) {
          if (Math.abs(x - 24) / 20 + Math.abs(y - 38) / 6 < 1)
            setPx(png, ox + x, oy + y, [0, 0, 0, 80]);
        }

      const layouts = [
        // tier 0 hamlet
        [[16, 22, 14, 12]],
        // tier 1 town
        [[8, 24, 12, 11], [22, 22, 14, 13], [16, 18, 10, 10]],
        // tier 2 city
        [[6, 26, 12, 12], [20, 24, 14, 14], [12, 16, 12, 12], [28, 18, 12, 12]],
        // tier 3 metropolis
        [[4, 28, 12, 12], [16, 26, 14, 14], [30, 28, 12, 12], [10, 16, 12, 14], [24, 14, 14, 16], [18, 8, 12, 12]],
      ];
      const buildings = layouts[tier];
      for (const [bx, by, bw, bh] of buildings) {
        for (let y = by; y < by + bh; y++)
          for (let x = bx; x < bx + bw; x++) {
            const edge = x === bx || x === bx + bw - 1 || y === by + bh - 1;
            setPx(png, ox + x, oy + y, edge ? P.wallDark : (x < bx + (bw >> 1) ? lighten(P.wall, 8) : P.wall));
          }
        // roof pyramid
        const roofH = 5 + Math.min(tier, 2);
        for (let y = by - roofH; y < by; y++) {
          const inset = by - y;
          for (let x = bx + inset - 3; x < bx + bw - inset + 3; x++) {
            if (x < bx - 2 || x > bx + bw + 1) continue;
            const lit = x < bx + (bw >> 1);
            setPx(png, ox + x, oy + y, lit ? lighten(roof, 12) : roof);
          }
        }
        // windows
        if (tier >= 1) {
          for (const wx of [2, 6]) {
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
        rect(
          (() => { const p = []; return p; })(),
          0, 0, 0, 0, P.wood
        );
        setPx(png, ox + bx + (bw >> 1), oy + by + bh - 3, P.wood);
        setPx(png, ox + bx + (bw >> 1), oy + by + bh - 2, P.wood);
      }

      // walls for tier 2+
      if (tier >= 2) {
        for (let i = 0; i < 40; i++) {
          const t = i / 39;
          const x1 = (6 + t * 36) | 0;
          const y1 = (36 - Math.abs(t - 0.5) * 8) | 0;
          setPx(png, ox + x1, oy + y1, P.rockMid);
          setPx(png, ox + x1, oy + y1 - 1, P.rockLite);
        }
        // towers
        for (const tx of [6, 38]) {
          for (let y = 28; y < 38; y++)
            for (let x = tx; x < tx + 4; x++)
              setPx(png, ox + x, oy + y, P.rockMid);
          for (let x = tx; x < tx + 4; x++)
            setPx(png, ox + x, oy + 27, roof);
        }
      }

      // flag
      const fx = 24, fy = Math.max(2, 8 - tier * 2);
      for (let y = fy; y < fy + 14 + tier; y++) setPx(png, ox + fx, oy + y, P.wood);
      for (let y = fy; y < fy + 6; y++)
        for (let x = fx + 1; x < fx + 9 + (tier > 1 ? 2 : 0); x++)
          setPx(png, ox + x, oy + y, (x + y) % 2 ? roof : cloth);

      // landmark for metropolis
      if (tier === 3) {
        for (let y = 4; y < 16; y++)
          for (let x = 20; x < 28; x++) {
            if (Math.abs(x - 24) < (16 - y) / 3)
              setPx(png, ox + x, oy + y, y < 7 ? P.gold : roof);
          }
      }

      outlineSprite(png, ox, oy, cw, ch);

      // raw frame
      const frame = createPNG(cw, ch);
      for (let y = 0; y < ch; y++)
        for (let x = 0; x < cw; x++)
          setPx(frame, x, y, getPx(png, ox + x, oy + y));
      const civNames = ['aurora', 'solara', 'verdant', 'obsidian'];
      save(frame, `city_${civNames[civ]}_t${tier}.png`, RAW);
    }
  }
  saveBoth(png, 'cities.png');
  const meta = { frameW: 48, frameH: 48, civs, tiers };
  fs.writeFileSync(path.join(OUT, 'cities.json'), JSON.stringify(meta, null, 2) + '\n');
  fs.writeFileSync(path.join(RAW, 'cities.json'), JSON.stringify(meta, null, 2) + '\n');
}

function genUI() {
  console.log('UI chrome...');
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
  // corner gold ornaments
  for (const [cx, cy] of [[4, 4], [88, 4], [4, 88], [88, 88]]) {
    for (let i = 0; i < 6; i++) {
      setPx(panel, cx + i, cy, P.gold);
      setPx(panel, cx, cy + i, P.gold);
    }
  }
  saveBoth(panel, 'ui_panel.png');

  for (const [name, top, bot, edge] of [
    ['ui_button', [48, 56, 80, 255], [32, 38, 58, 255], P.uiBorder],
    ['ui_button_hover', [72, 82, 118, 255], [48, 56, 84, 255], P.uiHi],
  ]) {
    const btn = createPNG(96, 28);
    for (let y = 0; y < 28; y++) for (let x = 0; x < 96; x++) {
      if (x < 2 || x > 93 || y < 2 || y > 25) setPx(btn, x, y, edge);
      else if (y === 2) setPx(btn, x, y, P.uiHi);
      else if (y === 25) setPx(btn, x, y, P.outline);
      else setPx(btn, x, y, y < 12 ? top : bot);
    }
    saveBoth(btn, name + '.png');
  }

  // icons strip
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
  console.log('Fog / unexplored...');
  const fog = createPNG(64, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    if (diamondEdge(x, y)) setPx(fog, x, y, P.fogEdge);
    else {
      const n = hash(x, y, 99);
      setPx(fog, x, y, n > 0.55 ? P.fog : [20, 24, 38, 190]);
    }
  }
  saveBoth(fog, 'fog.png');
  const dark = createPNG(64, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    setPx(dark, x, y, [6, 8, 14, 255]);
  }
  saveBoth(dark, 'unexplored.png');
}

function genImprovements() {
  console.log('Improvements...');
  const png = createPNG(256, 32);
  // irrigation
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y)) continue;
    if ((x + y * 2) % 7 < 2) setPx(png, x, y, [70, 130, 190, 180]);
    if ((x * 2 + y) % 9 === 0) setPx(png, x, y, [90, 150, 200, 160]);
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
  saveBoth(png, 'improvements.png');
}

function genWonders() {
  console.log('Wonders...');
  const png = createPNG(96, 32);
  // oracle — temple pediment
  for (let y = 12; y < 28; y++) for (let x = 6; x < 26; x++) setPx(png, x, y, P.wall);
  for (let y = 6; y < 12; y++) {
    const inset = 12 - y;
    for (let x = 4 + inset; x < 28 - inset; x++) setPx(png, x, y, P.gold);
  }
  for (const cx of [10, 16, 22])
    for (let y = 4; y < 12; y++) setPx(png, cx, y, P.wall);
  for (let y = 14; y < 20; y++) for (let x = 14; x < 18; x++) setPx(png, x, y, P.window);
  outlineSprite(png, 0, 0, 32, 32);

  // colossus — giant statue
  for (let y = 8; y < 28; y++) for (let x = 44; x < 52; x++) setPx(png, x, y, P.gold);
  for (let y = 4; y < 10; y++) for (let x = 45; x < 51; x++) setPx(png, x, y, P.skin);
  for (let y = 10; y < 14; y++) {
    for (let x = 36; x < 44; x++) setPx(png, x, y, P.gold); // arms
    for (let x = 52; x < 60; x++) setPx(png, x, y, P.gold);
  }
  for (let x = 40; x < 56; x++) setPx(png, x, 6, P.gold);
  outlineSprite(png, 32, 0, 32, 32);

  // epoch spire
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
  console.log('Title banner...');
  const png = createPNG(480, 120);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 480; x++) {
    const inPanel = x >= 12 && x < 468 && y >= 6 && y < 114;
    if (!inPanel) continue;
    const edge = x < 18 || x > 461 || y < 12 || y > 107;
    if (edge) setPx(png, x, y, P.uiBorder);
    else if (x < 20 || y < 14) setPx(png, x, y, P.uiHi);
    else if (x > 459 || y > 105) setPx(png, x, y, P.outline);
    else setPx(png, x, y, [24, 28, 48, 235]);
  }
  // parchment inset bar
  for (let y = 28; y < 70; y++) for (let x = 40; x < 440; x++) {
    if (x < 44 || x > 435 || y < 32 || y > 65) setPx(png, x, y, P.uiBorder);
    else setPx(png, x, y, P.parchment);
  }
  // decorative diamonds
  const terrains = [P.oceanMid, P.grassMid, P.plainsMid, P.treeMid, P.hillMid, P.rockMid, P.sandMid];
  for (let i = 0; i < 7; i++) {
    const cx = 55 + i * 55, cy = 92;
    for (let y = 0; y < 20; y++) for (let x = 0; x < 40; x++) {
      if (Math.abs(x - 20) / 20 + Math.abs(y - 10) / 10 < 1)
        setPx(png, cx + x - 20, cy + y - 10, terrains[i]);
    }
  }
  // gold crown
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
    // center transparent for map
  }
  // corner ornaments
  for (const [cx, cy] of [[5, 5], [150, 5], [5, 110], [150, 110]]) {
    setPx(png, cx, cy, P.gold);
    setPx(png, cx + 1, cy, P.gold);
    setPx(png, cx, cy + 1, P.gold);
  }
  saveBoth(png, 'minimap_frame.png');
}

console.log('Epoch II rich art pack →', OUT);
genTerrains();
genUnits();
genCities();
genUI();
genFog();
genImprovements();
genWonders();
genTitleBanner();
genMinimapFrame();
console.log('Done. Raw mirrors in', RAW);
