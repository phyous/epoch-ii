/**
 * Epoch II — Original 16-bit isometric pixel art (homage style, NOT Civ II assets)
 */
import { PNG } from 'pngjs';
import { genContentArt } from './gen-content-art.mjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '../public/assets');
fs.mkdirSync(OUT, { recursive: true });

const P = {
  void: [0, 0, 0, 0],
  outline: [20, 16, 12, 255],
  oceanDeep: [18, 48, 96, 255],
  oceanMid: [32, 78, 132, 255],
  oceanLite: [56, 118, 168, 255],
  oceanFoam: [150, 196, 220, 255],
  grassDark: [36, 78, 34, 255],
  grassMid: [58, 112, 44, 255],
  grassLite: [88, 148, 56, 255],
  grassHi: [128, 178, 72, 255],
  plainsDark: [108, 96, 44, 255],
  plainsMid: [148, 128, 58, 255],
  plainsLite: [178, 158, 78, 255],
  treeDark: [22, 56, 26, 255],
  treeMid: [34, 88, 36, 255],
  treeLite: [52, 124, 48, 255],
  trunk: [72, 48, 24, 255],
  hillDark: [78, 68, 40, 255],
  hillMid: [112, 98, 58, 255],
  hillLite: [148, 136, 88, 255],
  rockDark: [58, 56, 68, 255],
  rockMid: [98, 96, 110, 255],
  rockLite: [148, 146, 160, 255],
  snow: [228, 232, 242, 255],
  sandDark: [158, 122, 58, 255],
  sandMid: [188, 154, 82, 255],
  sandLite: [218, 190, 118, 255],
  swampDark: [40, 62, 40, 255],
  swampMid: [58, 84, 50, 255],
  swampWater: [42, 76, 68, 255],
  river: [46, 108, 158, 255],
  riverLite: [78, 148, 190, 255],
  roofRed: [168, 42, 36, 255],
  roofBlue: [42, 72, 158, 255],
  roofGreen: [36, 112, 52, 255],
  roofPurple: [98, 42, 138, 255],
  wall: [198, 178, 138, 255],
  wallDark: [138, 118, 88, 255],
  window: [255, 214, 90, 255],
  skin: [218, 168, 128, 255],
  clothBlue: [46, 82, 172, 255],
  clothRed: [172, 42, 42, 255],
  clothGreen: [42, 128, 62, 255],
  clothPurple: [112, 42, 152, 255],
  metal: [176, 182, 192, 255],
  metalDark: [92, 98, 110, 255],
  wood: [112, 74, 36, 255],
  gold: [218, 176, 42, 255],
  fog: [16, 20, 32, 200],
  fogEdge: [36, 44, 60, 140],
  uiBg: [28, 32, 48, 245],
  uiBorder: [180, 148, 64, 255],
  uiHi: [220, 188, 96, 255],
  parchment: [228, 208, 158, 255],
};

function createPNG(w, h) {
  const png = new PNG({ width: w, height: h, filterType: -1 });
  png.data.fill(0);
  return png;
}
function setPx(png, x, y, c) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height || !c) return;
  const i = (png.width * y + x) << 2;
  png.data[i] = c[0]; png.data[i+1] = c[1]; png.data[i+2] = c[2]; png.data[i+3] = c[3];
}
function getPx(png, x, y) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return [0,0,0,0];
  const i = (png.width * y + x) << 2;
  return [png.data[i], png.data[i+1], png.data[i+2], png.data[i+3]];
}
function fill(png, c) {
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) setPx(png, x, y, c);
}
function save(png, name) {
  fs.writeFileSync(path.join(OUT, name), PNG.sync.write(png));
  console.log('  wrote', name);
}
function inDiamond(x, y, w, h) {
  const dx = Math.abs(x - (w - 1) / 2) / (w / 2);
  const dy = Math.abs(y - (h - 1) / 2) / (h / 2);
  return dx + dy <= 1.02;
}
function diamondEdge(x, y, w, h) {
  const dx = Math.abs(x - (w - 1) / 2) / (w / 2);
  const dy = Math.abs(y - (h - 1) / 2) / (h / 2);
  const d = dx + dy;
  return d > 0.9 && d <= 1.02;
}
function hash(x, y, s = 0) {
  let n = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
  n = (n ^ (n >>> 15)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function lerp(a, b, t) {
  return [(a[0]+(b[0]-a[0])*t)|0,(a[1]+(b[1]-a[1])*t)|0,(a[2]+(b[2]-a[2])*t)|0,(a[3]+(b[3]-a[a.length>3?3:0]-a[3]?0:0)*t)|0].map((v,i)=>i<3?v:((a[3]+(b[3]-a[3])*t)|0));
}

function drawTerrainTile(name, paint) {
  const w = 64, h = 32;
  const png = createPNG(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inDiamond(x, y, w, h)) continue;
      if (diamondEdge(x, y, w, h)) { setPx(png, x, y, P.outline); continue; }
      setPx(png, x, y, paint(x, y, w, h));
    }
  }
  // soft south shadow for depth
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inDiamond(x, y, w, h) || diamondEdge(x, y, w, h)) continue;
      if (y > 20 && hash(x, y, 77) > 0.4) {
        const c = getPx(png, x, y);
        setPx(png, x, y, [Math.max(0,c[0]-18), Math.max(0,c[1]-18), Math.max(0,c[2]-12), c[3]]);
      }
    }
  }
  save(png, `terrain_${name}.png`);
}

function genTerrains() {
  console.log('Terrains...');
  drawTerrainTile('ocean', (x, y) => {
    const wave = Math.sin(x * 0.4 + y * 0.55) * 0.5 + Math.sin(x * 0.15 - y * 0.3) * 0.25;
    let c = wave > 0.35 ? P.oceanLite : wave > -0.1 ? P.oceanMid : P.oceanDeep;
    if (hash(x, y, 1) > 0.96) c = P.oceanFoam;
    // north highlight
    if (y < 10) c = lerp(c, P.oceanLite, 0.25);
    return c;
  });
  drawTerrainTile('grassland', (x, y) => {
    const n = hash(x, y, 2) * 0.6 + hash(x >> 1, y >> 1, 3) * 0.4;
    let c = n > 0.62 ? P.grassLite : n > 0.35 ? P.grassMid : P.grassDark;
    if (hash(x, y, 4) > 0.93) c = P.grassHi;
    // tufts
    if (hash(x, y, 5) > 0.97) c = P.grassHi;
    if (y < 11) c = lerp(c, P.grassHi, 0.2);
    return c;
  });
  drawTerrainTile('plains', (x, y) => {
    const n = hash(x, y, 6);
    let c = n > 0.55 ? P.plainsLite : n > 0.28 ? P.plainsMid : P.plainsDark;
    if (hash(x, y, 7) > 0.94) c = P.grassMid;
    // furrows
    if ((x + y * 2) % 7 === 0) c = lerp(c, P.plainsDark, 0.35);
    return c;
  });
  drawTerrainTile('forest', (x, y) => {
    let c = hash(x, y, 8) > 0.5 ? P.grassDark : P.treeDark;
    const trees = [[18,9],[28,7],[38,10],[48,9],[22,15],[34,14],[44,16],[26,20],[40,19],[16,18]];
    for (const [tx, ty] of trees) {
      const dx = x - tx, dy = y - ty;
      const r2 = dx * dx + dy * dy * 2.2;
      if (r2 < 36) {
        const elev = 1 - Math.sqrt(r2) / 6;
        if (elev > 0.72) return P.treeLite;
        if (elev > 0.4) return P.treeMid;
        return P.treeDark;
      }
      // trunk hint
      if (Math.abs(dx) < 1 && dy > 2 && dy < 6) return P.trunk;
    }
    return c;
  });
  drawTerrainTile('hills', (x, y) => {
    const ridge = 14 + Math.sin((x - 32) * 0.18) * 7 + Math.sin(x * 0.4) * 2;
    if (y < ridge - 3) return hash(x, y, 9) > 0.55 ? P.hillLite : P.hillMid;
    if (y < ridge) return P.outline;
    // terracing
    if ((y | 0) % 3 === 0) return P.hillDark;
    return hash(x, y, 10) > 0.5 ? P.hillMid : P.hillDark;
  });
  drawTerrainTile('mountains', (x, y) => {
    const peakL = 14 + Math.abs(x - 20) * 1.35;
    const peakR = 12 + Math.abs(x - 44) * 1.45;
    const peakC = 8 + Math.abs(x - 32) * 1.1;
    const peak = Math.min(peakL, peakR, peakC);
    if (y < peak - 5) {
      if (y < peak - 9 && Math.abs(x - 32) < 7) return P.snow;
      return x < 32 ? P.rockLite : P.rockMid;
    }
    if (y < peak) return P.rockMid;
    if (y < peak + 4) return P.rockDark;
    return hash(x, y, 11) > 0.5 ? P.hillDark : P.rockDark;
  });
  drawTerrainTile('desert', (x, y) => {
    const dune = Math.sin(x * 0.22) * 4 + Math.cos(y * 0.35 + x * 0.05) * 3;
    const n = (y + dune) / 32;
    let c = n < 0.32 ? P.sandLite : n < 0.6 ? P.sandMid : P.sandDark;
    if (hash(x, y, 12) > 0.97) c = P.sandLite;
    // dune crest
    if (Math.abs(y - (16 + Math.sin(x * 0.2) * 4)) < 1) c = P.sandLite;
    return c;
  });
  drawTerrainTile('swamp', (x, y) => {
    if (hash(x, y, 13) > 0.62) return P.swampWater;
    if (hash(x, y, 14) > 0.88) return P.treeDark;
    // reeds
    if (hash(x, y, 15) > 0.92 && y < 20) return P.grassLite;
    return hash(x, y, 16) > 0.5 ? P.swampMid : P.swampDark;
  });
  drawTerrainTile('river', (x, y) => {
    const d = Math.abs((x - 32) * 0.35 + (y - 16) * 0.85);
    if (d < 3.5) return hash(x, y, 17) > 0.55 ? P.riverLite : P.river;
    if (d < 5.5) return P.oceanFoam;
    // banks
    if (d < 8) return P.grassDark;
    return hash(x, y, 18) > 0.5 ? P.grassMid : P.grassLite;
  });
}

function outlineSprite(png, ox, oy, w, h) {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (getPx(png, ox + x, oy + y)[3] > 0) continue;
      const n =
        getPx(png, ox + x + 1, oy + y)[3] ||
        getPx(png, ox + x - 1, oy + y)[3] ||
        getPx(png, ox + x, oy + y + 1)[3] ||
        getPx(png, ox + x, oy + y - 1)[3];
      if (n) setPx(png, ox + x, oy + y, P.outline);
    }
  }
}

function blit(png, ox, oy, pixels) {
  for (const [x, y, c] of pixels) setPx(png, ox + x, oy + y, c);
}

function rect(pixels, x0, y0, x1, y1, c) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) pixels.push([x, y, c]);
}

function genUnits() {
  console.log('Units...');
  const types = [
    'settler','warrior','archer','spearman','horseman','swordsman',
    'knight','musketman','cannon','rifleman','cavalry','tank',
    'trireme','caravel','frigate','battleship','fighter','bomber',
    'envoy','agent','caravan','freight',
  ];
  const cols = 4, rows = 6, cw = 32, ch = 32;
  const png = createPNG(cols * cw, rows * ch);

  const makers = {
    settler(px) {
      rect(px, 8, 22, 24, 26, P.wood);
      rect(px, 10, 18, 22, 22, P.wall);
      rect(px, 14, 10, 18, 18, P.clothBlue);
      rect(px, 14, 6, 18, 10, P.skin);
      rect(px, 13, 5, 19, 6, P.outline);
      // wheels
      rect(px, 9, 25, 11, 28, P.metalDark);
      rect(px, 21, 25, 23, 28, P.metalDark);
      // pack
      rect(px, 19, 12, 22, 16, P.wood);
    },
    warrior(px) {
      rect(px, 13, 8, 19, 20, P.clothRed);
      rect(px, 13, 4, 19, 8, P.skin);
      rect(px, 20, 6, 22, 17, P.wood);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
      // belt
      rect(px, 13, 14, 19, 15, P.gold);
    },
    archer(px) {
      rect(px, 12, 8, 18, 20, P.clothGreen);
      rect(px, 12, 4, 18, 8, P.skin);
      for (let y = 6; y <= 18; y++) px.push([22, y, P.wood]);
      px.push([21, 6, P.wood], [23, 6, P.wood], [21, 18, P.wood], [23, 18, P.wood]);
      rect(px, 19, 11, 24, 12, P.metal);
      rect(px, 13, 20, 14, 28, P.outline);
      rect(px, 16, 20, 17, 28, P.outline);
    },
    spearman(px) {
      rect(px, 12, 9, 20, 20, P.clothBlue);
      rect(px, 13, 5, 19, 9, P.skin);
      rect(px, 7, 10, 12, 18, P.gold);
      rect(px, 8, 11, 11, 17, P.clothRed);
      for (let y = 2; y <= 22; y++) px.push([23, y, P.wood]);
      rect(px, 22, 2, 24, 5, P.metal);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    horseman(px) {
      rect(px, 6, 16, 24, 24, P.outline);
      rect(px, 8, 17, 22, 22, P.plainsMid);
      rect(px, 20, 13, 26, 19, P.plainsLite);
      rect(px, 24, 11, 28, 16, P.plainsMid);
      rect(px, 12, 7, 18, 16, P.clothRed);
      rect(px, 12, 4, 18, 7, P.skin);
      rect(px, 9, 24, 11, 28, P.outline);
      rect(px, 19, 24, 21, 28, P.outline);
    },
    swordsman(px) {
      rect(px, 12, 9, 20, 20, P.metal);
      rect(px, 13, 10, 19, 18, P.metalDark);
      rect(px, 13, 4, 19, 9, P.skin);
      rect(px, 12, 3, 20, 5, P.gold);
      rect(px, 22, 4, 24, 18, P.metal);
      rect(px, 21, 18, 25, 20, P.gold);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    knight(px) {
      rect(px, 5, 15, 25, 24, P.metalDark);
      rect(px, 7, 16, 23, 22, P.metal);
      rect(px, 20, 11, 28, 18, P.metal);
      rect(px, 11, 6, 19, 15, P.metal);
      rect(px, 12, 3, 18, 7, P.gold);
      for (let y = 3; y <= 14; y++) px.push([23, y, P.metal]);
      rect(px, 8, 24, 10, 28, P.outline);
      rect(px, 20, 24, 22, 28, P.outline);
    },
    musketman(px) {
      rect(px, 12, 8, 20, 20, P.clothBlue);
      rect(px, 13, 9, 19, 14, P.wall);
      rect(px, 13, 3, 19, 8, P.skin);
      rect(px, 11, 2, 21, 4, P.outline);
      rect(px, 21, 10, 28, 12, P.wood);
      rect(px, 26, 9, 28, 13, P.metal);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    cannon(px) {
      rect(px, 6, 18, 26, 24, P.wood);
      // wheels
      for (let a = 0; a < 360; a += 20) {
        const rad = (a * Math.PI) / 180;
        setPx; // noop keep
        px.push([10 + Math.cos(rad) * 3 | 0, 26 + Math.sin(rad) * 3 | 0, P.outline]);
        px.push([22 + Math.cos(rad) * 3 | 0, 26 + Math.sin(rad) * 3 | 0, P.outline]);
      }
      rect(px, 10, 10, 28, 16, P.metalDark);
      rect(px, 12, 11, 26, 15, P.metal);
      rect(px, 26, 11, 30, 15, P.outline);
    },
    rifleman(px) {
      rect(px, 12, 8, 20, 20, P.clothBlue);
      rect(px, 13, 3, 19, 8, P.skin);
      rect(px, 12, 2, 20, 4, P.outline);
      rect(px, 20, 10, 28, 12, P.wood);
      rect(px, 26, 9, 28, 13, P.metal);
      rect(px, 14, 12, 18, 16, P.gold);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    cavalry(px) {
      rect(px, 5, 15, 25, 24, P.plainsDark);
      rect(px, 7, 16, 23, 22, P.plainsMid);
      rect(px, 20, 11, 28, 18, P.plainsLite);
      rect(px, 11, 6, 19, 15, P.clothBlue);
      rect(px, 12, 3, 18, 7, P.skin);
      for (let y = 3; y <= 14; y++) px.push([23, y, P.metal]);
      rect(px, 8, 24, 10, 28, P.outline);
      rect(px, 20, 24, 22, 28, P.outline);
    },
    tank(px) {
      rect(px, 4, 20, 28, 28, P.outline);
      rect(px, 5, 21, 27, 26, P.metalDark);
      // tread detail
      for (let x = 6; x < 27; x += 3) rect(px, x, 22, x + 1, 25, P.outline);
      rect(px, 6, 12, 26, 22, P.metal);
      rect(px, 8, 9, 24, 16, P.metalDark);
      rect(px, 12, 5, 22, 14, P.metal);
      rect(px, 20, 7, 30, 11, P.metalDark);
      rect(px, 14, 6, 18, 10, P.window);
    },
    trireme(px) {
      rect(px, 4, 18, 28, 26, P.oceanMid);
      rect(px, 6, 16, 26, 22, P.wood);
      rect(px, 14, 6, 16, 18, P.wood);
      rect(px, 16, 8, 24, 16, P.wall);
    },
    caravel(px) {
      rect(px, 5, 18, 27, 26, P.oceanLite);
      rect(px, 7, 14, 25, 22, P.wood);
      rect(px, 12, 4, 14, 18, P.wood);
      rect(px, 14, 5, 22, 14, P.wall);
      rect(px, 18, 6, 20, 16, P.wood);
    },
    frigate(px) {
      rect(px, 4, 16, 28, 26, P.metalDark);
      rect(px, 6, 14, 26, 22, P.wood);
      for (let x of [10, 16, 22]) rect(px, x, 4, x+1, 16, P.wood);
      rect(px, 11, 5, 15, 12, P.wall);
      rect(px, 17, 5, 21, 12, P.wall);
    },
    battleship(px) {
      rect(px, 2, 18, 30, 28, P.outline);
      rect(px, 4, 16, 28, 24, P.metalDark);
      rect(px, 6, 12, 26, 18, P.metal);
      rect(px, 10, 8, 18, 14, P.metalDark);
      rect(px, 20, 10, 28, 14, P.outline);
      rect(px, 12, 6, 16, 10, P.window);
    },
    fighter(px) {
      rect(px, 6, 14, 26, 18, P.metal);
      rect(px, 14, 8, 18, 22, P.metalDark);
      rect(px, 4, 12, 10, 16, P.metalDark);
      rect(px, 22, 12, 28, 16, P.metalDark);
      rect(px, 15, 6, 17, 10, P.window);
    },
    bomber(px) {
      rect(px, 4, 14, 28, 20, P.metalDark);
      rect(px, 12, 8, 20, 24, P.metal);
      rect(px, 2, 12, 8, 16, P.metal);
      rect(px, 24, 12, 30, 16, P.metal);
      rect(px, 14, 10, 18, 14, P.window);
    },
    envoy(px) {
      rect(px, 12, 8, 20, 20, P.clothPurple);
      rect(px, 13, 4, 19, 8, P.skin);
      rect(px, 18, 10, 24, 14, P.gold);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    agent(px) {
      rect(px, 12, 8, 20, 20, P.outline);
      rect(px, 13, 9, 19, 18, P.metalDark);
      rect(px, 13, 4, 19, 8, P.skin);
      rect(px, 20, 12, 24, 16, P.gold);
      rect(px, 14, 20, 15, 28, P.outline);
      rect(px, 17, 20, 18, 28, P.outline);
    },
    caravan(px) {
      rect(px, 6, 16, 26, 24, P.plainsMid);
      rect(px, 8, 10, 20, 18, P.wood);
      rect(px, 10, 8, 18, 12, P.clothGreen);
      rect(px, 20, 12, 26, 18, P.plainsDark);
    },
    freight(px) {
      rect(px, 4, 14, 28, 26, P.metalDark);
      rect(px, 6, 12, 26, 20, P.metal);
      rect(px, 8, 8, 14, 14, P.window);
      rect(px, 16, 10, 24, 16, P.clothBlue);
    },
  };

  types.forEach((t, i) => {
    const col = i % cols, row = (i / cols) | 0;
    const ox = col * cw, oy = row * ch;
    const px = [];
    if (makers[t]) makers[t](px); else { rect(px, 8, 8, 24, 24, P.metal); }
    blit(png, ox, oy, px);
    outlineSprite(png, ox, oy, cw, ch);
  });
  save(png, 'units.png');
  fs.writeFileSync(path.join(OUT, 'units.json'), JSON.stringify({ frameW: 32, frameH: 32, cols, types }, null, 2));
}

function genCities() {
  console.log('Cities...');
  const civColors = [P.roofBlue, P.roofRed, P.roofGreen, P.roofPurple];
  const tiers = 4, civs = 4, cw = 48, ch = 48;
  const png = createPNG(civs * cw, tiers * ch);
  for (let civ = 0; civ < civs; civ++) {
    for (let tier = 0; tier < tiers; tier++) {
      const ox = civ * cw, oy = tier * ch;
      const roof = civColors[civ];
      // shadow
      for (let y = 30; y < 42; y++) for (let x = 6; x < 42; x++) {
        if (Math.abs(x - 24) / 18 + Math.abs(y - 36) / 6 < 1) setPx(png, ox + x, oy + y, [0, 0, 0, 70]);
      }
      const buildings = 1 + tier * 2;
      for (let b = 0; b < buildings; b++) {
        const bx = 8 + (b % 3) * 11 + (tier > 1 ? 1 : 0);
        const by = 24 - Math.floor(b / 3) * 9 - tier * 2;
        const bw = 11 + (tier > 2 ? 2 : 0);
        const bh = 11 + tier;
        for (let y = by; y < by + bh; y++)
          for (let x = bx; x < bx + bw; x++)
            setPx(png, ox + x, oy + y, y === by + bh - 1 ? P.wallDark : P.wall);
        for (let y = by - 6; y < by; y++) {
          const inset = by - y;
          for (let x = bx + inset - 3; x < bx + bw - inset + 3; x++)
            setPx(png, ox + x, oy + y, roof);
        }
        if (tier >= 1) {
          setPx(png, ox + bx + 2, oy + by + 3, P.window);
          setPx(png, ox + bx + 2, oy + by + 4, P.window);
          setPx(png, ox + bx + 6, oy + by + 3, P.window);
          setPx(png, ox + bx + 6, oy + by + 4, P.window);
        }
        setPx(png, ox + bx + (bw >> 1), oy + by - 6, P.outline);
      }
      // flag
      const fx = 24, fy = 6 - tier;
      for (let y = fy; y < fy + 16; y++) setPx(png, ox + fx, oy + y, P.wood);
      for (let y = fy; y < fy + 7; y++)
        for (let x = fx + 1; x < fx + 10; x++) setPx(png, ox + x, oy + y, roof);
      if (tier >= 2) {
        for (let i = 0; i < 36; i++) {
          const t = i / 35;
          const x1 = (8 + t * 32) | 0;
          const y1 = (36 - Math.abs(t - 0.5) * 10) | 0;
          setPx(png, ox + x1, oy + y1, P.rockMid);
          setPx(png, ox + x1, oy + y1 - 1, P.rockLite);
        }
      }
    }
  }
  save(png, 'cities.png');
  fs.writeFileSync(path.join(OUT, 'cities.json'), JSON.stringify({ frameW: 48, frameH: 48, civs, tiers }, null, 2));
}

function genUI() {
  console.log('UI...');
  const panel = createPNG(96, 96);
  fill(panel, P.uiBg);
  for (let i = 0; i < 96; i++) {
    setPx(panel, i, 0, P.uiBorder); setPx(panel, i, 1, P.uiHi);
    setPx(panel, i, 95, P.uiBorder); setPx(panel, i, 94, P.outline);
    setPx(panel, 0, i, P.uiBorder); setPx(panel, 1, i, P.uiHi);
    setPx(panel, 95, i, P.uiBorder); setPx(panel, 94, i, P.outline);
  }
  for (let i = 0; i < 10; i++) {
    setPx(panel, 3 + i, 3, P.gold); setPx(panel, 83 + i, 3, P.gold);
    setPx(panel, 3 + i, 92, P.gold); setPx(panel, 83 + i, 92, P.gold);
  }
  save(panel, 'ui_panel.png');

  for (const [name, hi, lo, edge] of [
    ['ui_button', [58, 68, 98, 255], [38, 46, 70, 255], P.uiBorder],
    ['ui_button_hover', [88, 98, 138, 255], [52, 62, 92, 255], P.uiHi],
  ]) {
    const btn = createPNG(96, 28);
    for (let y = 0; y < 28; y++) for (let x = 0; x < 96; x++) {
      const e = x < 2 || x > 93 || y < 2 || y > 25;
      setPx(btn, x, y, e ? edge : y < 10 ? hi : lo);
    }
    save(btn, name + '.png');
  }

  const icons = ['food','shield','trade','gold','science','happy','unhappy','move','fortify','endturn','tech','diplo','save','load'];
  const iconSheet = createPNG(icons.length * 16, 16);
  const paints = {
    food: (x,y) => ((x-8)**2+(y-9)**2<28 && y>3 ? P.grassLite : (y<=4 && x>=6 && x<=10 ? P.grassHi : null)),
    shield: (x,y) => (x>=4&&x<=11&&y>=2&&y<=13 ? P.metal : (x>=5&&x<=10&&y>=3&&y<=12 ? P.clothBlue : null)),
    trade: (x,y) => ((x-8)**2+(y-8)**2<36 ? P.gold : null),
    gold: (x,y) => { const d=(x-8)**2+(y-8)**2; return d<28?P.gold:d<42?P.outline:null; },
    science: (x,y) => ((x===8&&y>=2&&y<=13)||(y===5&&x>=4&&x<=12)?P.oceanLite:((x-5)**2+(y-11)**2<9||(x-11)**2+(y-11)**2<9)?P.oceanMid:null),
    happy: (x,y) => ((x-8)**2+(y-8)**2<36?P.gold:((x===5||x===11)&&y===6)||(y===11&&x>=5&&x<=11)?P.outline:null),
    unhappy: (x,y) => ((x-8)**2+(y-8)**2<36?P.clothRed:((x===5||x===11)&&y===6)||(y===10&&x>=5&&x<=11)?P.outline:null),
    move: (x,y) => (x>=3&&x<=12&&y>=7&&y<=9?P.uiHi:(x>=9&&Math.abs(y-8)+Math.abs(x-12)<5?P.uiHi:null)),
    fortify: (x,y) => (x>=4&&x<=11&&y>=3&&y<=12?P.rockMid:null),
    endturn: (x,y) => (x>=3&&x<=12&&y>=3&&y<=12?P.grassMid:(x>=6&&x<=9&&y>=5&&y<=10?P.gold:null)),
    tech: (x,y) => ((x-8)**2+(y-8)**2<20?P.oceanLite:(x===8&&y>=2&&y<=14?P.metal:null)),
    diplo: (x,y) => (y>=6&&y<=10&&x>=2&&x<=13?P.parchment:(x>=6&&x<=9&&y>=3&&y<=12?P.clothPurple:null)),
    save: (x,y) => (x>=4&&x<=11&&y>=3&&y<=13?P.clothBlue:(x>=6&&x<=9&&y>=3&&y<=6?P.wall:null)),
    load: (x,y) => (x>=4&&x<=11&&y>=3&&y<=13?P.clothGreen:(x>=6&&x<=9&&y>=10&&y<=13?P.wall:null)),
  };
  icons.forEach((name, i) => {
    const ox = i * 16;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const c = paints[name](x, y);
      if (c) setPx(iconSheet, ox + x, y, c);
    }
  });
  save(iconSheet, 'icons.png');
  fs.writeFileSync(path.join(OUT, 'icons.json'), JSON.stringify({ size: 16, icons }, null, 2));
}

function genFog() {
  console.log('Fog...');
  const png = createPNG(64, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y, 64, 32)) continue;
    if (diamondEdge(x, y, 64, 32)) setPx(png, x, y, P.fogEdge);
    else setPx(png, x, y, hash(x, y, 99) > 0.5 ? P.fog : [20, 24, 38, 190]);
  }
  save(png, 'fog.png');
  const dark = createPNG(64, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y, 64, 32)) continue;
    setPx(dark, x, y, [6, 8, 14, 255]);
  }
  save(dark, 'unexplored.png');
}

function genImprovements() {
  console.log('Improvements (448×32: irrig/mine/fortress/road/rail/farmland/pollution)...');
  // Prefer authored strip if present (Art Director pack) — do not clobber authored 448×32 strip.
  const existing = path.join(OUT, 'improvements.png');
  if (fs.existsSync(existing)) {
    try {
      const cur = PNG.sync.read(fs.readFileSync(existing));
      if (cur.width >= 320 && cur.height >= 32) {
        console.log('  keep existing improvements.png', cur.width + 'x' + cur.height);
        return;
      }
    } catch (_) { /* regenerate */ }
  }
  const png = createPNG(320, 32);
  // 0 irrigation — canal furrows
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y, 64, 32)) continue;
    if ((x + y * 2) % 7 < 2) setPx(png, x, y, [P.river[0], P.river[1], P.river[2], 200]);
  }
  // 1 mine
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y, 64, 32)) continue;
    if ((x - 32) ** 2 + (y - 14) ** 2 < 48) setPx(png, 64 + x, y, P.rockDark);
    if (x >= 30 && x <= 34 && y >= 3 && y <= 14) setPx(png, 64 + x, y, P.wood);
  }
  // 2 fortress — stone curtain
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y, 64, 32)) continue;
    if (x >= 16 && x <= 48 && (y === 8 || y === 22)) setPx(png, 128 + x, y, P.rockMid);
    if ((x === 16 || x === 48) && y >= 8 && y <= 22) setPx(png, 128 + x, y, P.rockMid);
    if ((x === 16 || x === 32 || x === 48) && y >= 4 && y <= 8) setPx(png, 128 + x, y, P.rockLite);
  }
  // 3 road — dirt path
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y, 64, 32)) continue;
    const d1 = Math.abs((x - 32) * 0.5 - (y - 16));
    const d2 = Math.abs((x - 32) * 0.5 + (y - 16));
    if (d1 < 1.8 || d2 < 1.8) setPx(png, 192 + x, y, P.plainsDark);
  }
  // 4 rail — dual metal rails + ties
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    if (!inDiamond(x, y, 64, 32)) continue;
    const along = (x - 32) * 0.5 + (y - 16);
    const across = (x - 32) * 0.5 - (y - 16);
    if (Math.abs(across) < 0.9 || Math.abs(across - 3) < 0.9) setPx(png, 256 + x, y, P.metal);
    if (Math.abs(across) < 0.5 || Math.abs(across - 3) < 0.5) setPx(png, 256 + x, y, P.metalDark || P.rockDark);
    if (Math.abs(along) % 4 < 1 && Math.abs(across) < 4) setPx(png, 256 + x, y, P.wood);
  }
  save(png, 'improvements.png');
}

function genWonders() {
  console.log('Wonders...');
  const png = createPNG(96, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    if (x >= 8 && x <= 24 && y >= 12 && y <= 28) setPx(png, x, y, P.wall);
    if (x >= 6 && x <= 26 && y >= 8 && y <= 12) setPx(png, x, y, P.gold);
    if ((x === 10 || x === 16 || x === 22) && y >= 4 && y <= 12) setPx(png, x, y, P.wall);
  }
  for (let y = 0; y < 32; y++) for (let x = 32; x < 64; x++) {
    const lx = x - 32;
    if (lx >= 12 && lx <= 20 && y >= 8 && y <= 28) setPx(png, x, y, P.gold);
    if (lx >= 4 && lx <= 28 && y >= 6 && y <= 10) setPx(png, x, y, P.gold);
    if (lx >= 14 && lx <= 18 && y >= 2 && y <= 8) setPx(png, x, y, P.skin);
  }
  for (let y = 0; y < 32; y++) for (let x = 64; x < 96; x++) {
    const lx = x - 64;
    if (Math.abs(lx - 16) < (32 - y) / 4 && y >= 2) setPx(png, x, y, y < 8 ? P.oceanLite : P.metal);
    if (lx >= 8 && lx <= 24 && y >= 24 && y <= 30) setPx(png, x, y, P.rockMid);
  }
  save(png, 'wonders.png');
}

function genTitleBanner() {
  console.log('Title...');
  const png = createPNG(480, 120);
  // parchment panel
  for (let y = 8; y < 112; y++) for (let x = 16; x < 464; x++) {
    const edge = x < 22 || x > 457 || y < 14 || y > 105;
    const c = edge ? P.uiBorder : [24, 28, 48, 230];
    setPx(png, x, y, c);
  }
  // iso diamond row
  for (let i = 0; i < 7; i++) {
    const cx = 50 + i * 55, cy = 88;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 48; x++) {
      if (Math.abs(x - 24) / 24 + Math.abs(y - 12) / 12 < 1) {
        const terrains = [P.oceanMid, P.grassMid, P.plainsMid, P.treeMid, P.hillMid, P.rockMid, P.sandMid];
        setPx(png, cx + x - 24, cy + y - 12, terrains[i]);
      }
    }
  }
  // crown ornament
  for (let x = 200; x < 280; x++) {
    setPx(png, x, 20, P.gold);
    setPx(png, x, 28, P.gold);
  }
  for (const px of [210, 240, 270]) {
    for (let y = 12; y < 22; y++) setPx(png, px, y, P.gold);
  }
  save(png, 'title_banner.png');
}

function genMinimapFrame() {
  const png = createPNG(160, 120);
  fill(png, P.uiBg);
  for (let i = 0; i < 160; i++) { setPx(png, i, 0, P.uiBorder); setPx(png, i, 119, P.uiBorder); }
  for (let i = 0; i < 120; i++) { setPx(png, 0, i, P.uiBorder); setPx(png, 159, i, P.uiBorder); }
  save(png, 'minimap_frame.png');
}

console.log('Epoch II asset generation...');
genTerrains(); genUnits(); genCities(); genUI(); genFog();
genImprovements(); genWonders(); genTitleBanner(); genMinimapFrame();
// Content pack (new terrains, specials, appended unit/wonder frames).
genContentArt();
console.log('Done →', OUT);
