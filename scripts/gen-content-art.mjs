/**
 * Epoch II — content-expansion art (original pixel art, locked STYLE_GUIDE palette).
 *
 * APPEND-ONLY: existing frames in units.png / wonders.png are copied byte-for-byte;
 * new unit types and wonders are appended after them so old indices never move.
 * Also writes:
 *   terrain_tundra.png / terrain_glacier.png / terrain_jungle.png (64×32 iso)
 *   specials.png + specials.json (16×16 special-resource icons)
 *
 * Run: `node scripts/gen-content-art.mjs` (also invoked at the end of generate-assets.mjs).
 * Idempotent: re-running keeps existing frames and redraws only the appended ones.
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

// ---------------------------------------------------------------------------
// Special-resource icons (16×16)
// ---------------------------------------------------------------------------
const SPECIAL_ICONS = {
  cattle(px) {
    rect(px, 3, 6, 11, 11, P.wall);
    rect(px, 5, 7, 7, 9, P.trunk);
    rect(px, 9, 8, 10, 10, P.trunk);
    rect(px, 11, 4, 14, 8, P.wall);
    px.push([11, 3, P.snow], [14, 3, P.snow]);
    rect(px, 13, 7, 14, 8, P.skin);
    rect(px, 4, 12, 4, 14, P.trunk);
    rect(px, 10, 12, 10, 14, P.trunk);
  },
  flax(px) {
    for (const x of [4, 7, 10, 13]) {
      line(px, x, 14, x - 1, 5, P.grassMid);
      disc(px, x - 1, 4, 1.4, P.clothBlue);
    }
    rect(px, 3, 10, 13, 11, P.plainsLite);
  },
  wheat(px) {
    for (const x of [4, 8, 12]) {
      line(px, x, 15, x, 6, P.plainsDark);
      for (let y = 2; y <= 8; y += 2) {
        px.push([x - 1, y, P.gold], [x + 1, y + 1, P.gold], [x, y, P.window]);
      }
    }
  },
  bison(px) {
    rect(px, 2, 5, 11, 11, P.trunk);
    rect(px, 2, 4, 7, 7, P.wood);
    rect(px, 11, 6, 14, 10, P.trunk);
    px.push([12, 5, P.wall], [14, 5, P.wall]);
    rect(px, 3, 12, 3, 14, P.trunk);
    rect(px, 10, 12, 10, 14, P.trunk);
  },
  pheasant(px) {
    disc(px, 7, 9, 4, P.wood, 1.3);
    rect(px, 10, 4, 12, 8, P.clothGreen);
    rect(px, 11, 3, 13, 5, P.clothRed);
    px.push([14, 5, P.gold]);
    line(px, 3, 9, 0, 5, P.plainsDark);
    line(px, 3, 10, 0, 7, P.gold);
    rect(px, 7, 13, 7, 15, P.gold);
  },
  silk(px) {
    // bolt of cloth
    rect(px, 2, 5, 13, 11, P.clothPurple);
    rect(px, 2, 5, 13, 6, P.window);
    rect(px, 11, 4, 14, 12, P.clothRed);
    rect(px, 12, 5, 13, 11, P.gold);
    line(px, 3, 12, 8, 14, P.clothPurple);
  },
  coal(px) {
    disc(px, 5, 10, 3.5, P.rockDark);
    disc(px, 10, 9, 4, P.rockDark);
    disc(px, 8, 5, 3, P.rockDark);
    px.push([9, 7, P.rockMid], [4, 9, P.rockMid], [7, 4, P.rockLite], [11, 8, P.rockMid]);
  },
  wine(px) {
    for (const [x, y] of [[5, 5], [9, 5], [7, 8], [11, 8], [5, 9], [9, 11], [7, 12]]) disc(px, x, y, 2, P.clothPurple);
    for (const [x, y] of [[5, 5], [9, 11], [7, 8]]) px.push([x - 1, y - 1, P.window]);
    line(px, 8, 1, 8, 3, P.wood);
    rect(px, 9, 1, 12, 3, P.grassLite);
  },
  gold(px) {
    // stacked ingots
    rect(px, 2, 10, 13, 13, P.gold);
    rect(px, 4, 6, 11, 9, P.gold);
    rect(px, 3, 10, 12, 10, P.window);
    rect(px, 5, 6, 10, 6, P.window);
    rect(px, 2, 13, 13, 13, P.sandDark);
  },
  iron(px) {
    disc(px, 8, 9, 5.5, P.metalDark);
    disc(px, 7, 8, 3, P.rockMid);
    px.push([6, 7, P.metal], [10, 11, P.roofRed], [5, 11, P.roofRed], [11, 6, P.metal]);
  },
  oasis(px) {
    disc(px, 8, 12, 5, P.oceanLite, 2.2);
    rect(px, 7, 4, 8, 12, P.trunk);
    line(px, 8, 3, 3, 6, P.treeLite);
    line(px, 8, 3, 13, 6, P.treeLite);
    line(px, 8, 3, 5, 1, P.treeLite);
    line(px, 8, 3, 11, 1, P.treeLite);
  },
  oil(px) {
    // derrick
    line(px, 4, 15, 8, 1, P.rockDark);
    line(px, 12, 15, 8, 1, P.rockDark);
    line(px, 5, 11, 11, 11, P.rockDark);
    line(px, 6, 7, 10, 7, P.rockDark);
    disc(px, 13, 12, 2.2, P.outline);
  },
  peat(px) {
    rect(px, 2, 9, 7, 13, P.trunk);
    rect(px, 8, 9, 13, 13, P.hillDark);
    rect(px, 5, 5, 10, 8, P.trunk);
    px.push([3, 10, P.wood], [9, 10, P.hillMid], [6, 6, P.wood]);
  },
  spice(px) {
    disc(px, 8, 11, 5, P.wood, 1.6);
    rect(px, 3, 9, 13, 10, P.wood);
    disc(px, 6, 8, 2, P.clothRed);
    disc(px, 10, 8, 2, P.gold);
    disc(px, 8, 7, 2, P.sandDark);
  },
  game(px) {
    // caribou head
    rect(px, 6, 7, 10, 13, P.wood);
    rect(px, 7, 13, 9, 14, P.trunk);
    line(px, 6, 7, 2, 2, P.wall);
    line(px, 10, 7, 14, 2, P.wall);
    line(px, 4, 4, 2, 5, P.wall);
    line(px, 12, 4, 14, 5, P.wall);
    px.push([7, 9, P.outline], [9, 9, P.outline]);
  },
  furs(px) {
    rect(px, 3, 3, 12, 13, P.wood);
    rect(px, 1, 4, 3, 7, P.wood);
    rect(px, 12, 4, 14, 7, P.wood);
    rect(px, 1, 10, 3, 13, P.wood);
    rect(px, 12, 10, 14, 13, P.wood);
    rect(px, 5, 5, 10, 11, P.plainsMid);
  },
  ivory(px) {
    for (let i = 0; i < 9; i++) {
      px.push([3 + i, 13 - Math.round(i * 1.1 - (i * i) / 12), P.snow]);
      px.push([4 + i, 13 - Math.round(i * 1.1 - (i * i) / 12), P.wall]);
    }
    for (let i = 0; i < 8; i++) px.push([6 + i, 14 - Math.round(i * 1.2 - (i * i) / 11), P.snow]);
  },
  gems(px) {
    tri(px, 3, 13, 6, 14, P.clothBlue);
    rect(px, 4, 3, 12, 6, P.riverLite);
    rect(px, 6, 3, 8, 6, P.oceanFoam);
    tri(px, 6, 10, 8, 12, P.oceanLite);
  },
  fruit(px) {
    disc(px, 5, 10, 3.2, P.clothRed);
    disc(px, 10, 10, 3.2, P.gold);
    disc(px, 8, 6, 3, P.clothPurple);
    px.push([4, 9, P.window], [9, 9, P.window]);
    rect(px, 8, 1, 9, 3, P.treeLite);
  },
  fish(px) {
    disc(px, 7, 8, 4.5, P.metal, 1.8);
    tri(px, 11, 15, 5, 11, P.metalDark);
    px.push([4, 7, P.outline], [7, 9, P.oceanLite], [9, 8, P.oceanLite]);
  },
  whales(px) {
    disc(px, 7, 9, 6, P.oceanDeep, 2);
    rect(px, 12, 6, 13, 8, P.oceanDeep);
    rect(px, 11, 5, 15, 6, P.oceanDeep);
    rect(px, 3, 10, 9, 11, P.oceanFoam);
    px.push([4, 8, P.snow]);
    line(px, 5, 4, 4, 1, P.oceanFoam);
    line(px, 5, 4, 7, 2, P.oceanFoam);
  },
};

function genSpecials() {
  console.log('Special-resource icons...');
  const ids = Object.keys(SPECIAL_ICONS);
  const size = 16;
  const png = createPNG(ids.length * size, size);
  ids.forEach((id, i) => {
    const px = [];
    SPECIAL_ICONS[id](px);
    blit(png, i * size, 0, px, size, size);
    outlineSprite(png, i * size, 0, size, size);
  });
  save(png, 'specials.png');
  fs.writeFileSync(path.join(OUT, 'specials.json'), JSON.stringify({ size, icons: ids }, null, 2) + '\n');
}

// ---------------------------------------------------------------------------
// Unit sprites (32×32, front-facing figures / side-on vehicles)
// ---------------------------------------------------------------------------
function legs(px, c = P.outline) {
  rect(px, 13, 20, 14, 28, c);
  rect(px, 17, 20, 18, 28, c);
}
function figure(px, body, head = P.skin) {
  rect(px, 11, 8, 20, 20, body);
  rect(px, 12, 4, 19, 8, head);
  legs(px);
}
function horse(px, coat, dark) {
  rect(px, 4, 15, 22, 23, coat);
  rect(px, 18, 11, 28, 19, coat);
  rect(px, 24, 9, 29, 15, dark);
  px.push([28, 8, P.outline], [29, 8, P.outline]);
  rect(px, 7, 23, 9, 29, dark);
  rect(px, 13, 23, 15, 28, dark);
  rect(px, 17, 23, 19, 29, dark);
  rect(px, 21, 22, 23, 27, dark);
  rect(px, 2, 15, 4, 21, dark); // tail
}
function hull(px, x0, x1, deckY, keelY, c, dark) {
  for (let y = deckY; y <= keelY; y++) {
    const inset = Math.round(((y - deckY) / Math.max(1, keelY - deckY)) * 3);
    for (let x = x0 + inset; x <= x1 - Math.max(0, inset - 1); x++) px.push([x, y, y === keelY ? dark : c]);
  }
  // pointed bow on the right
  tri(px, x1 - 2, x1 + 2, deckY, keelY, c);
}
function water(px) {
  for (let x = 1; x <= 30; x++) if ((x + 1) % 4 !== 0) px.push([x, 28, P.oceanLite]);
}
function wheels(px, xs, y = 26, r = 3) {
  for (const x of xs) {
    disc(px, x, y, r, P.outline);
    disc(px, x, y, r - 2, P.metalDark);
  }
}
function tracks(px, x0, x1, y0, y1) {
  rect(px, x0, y0, x1, y1, P.rockDark);
  for (let x = x0 + 2; x < x1; x += 3) px.push([x, y0 + 1, P.metalDark], [x, y1 - 1, P.metalDark]);
}

const UNIT_MAKERS = {
  engineers(px) {
    figure(px, P.clothGreen);
    rect(px, 12, 9, 19, 12, P.gold); // hi-vis vest
    rect(px, 11, 2, 20, 4, P.gold); // hard hat
    rect(px, 10, 4, 21, 4, P.gold);
    // shovel
    line(px, 23, 3, 23, 22, P.wood);
    rect(px, 21, 22, 25, 27, P.metal);
    // pick on back
    line(px, 5, 8, 10, 18, P.wood);
    line(px, 3, 10, 8, 6, P.metalDark);
  },
  explorer(px) {
    figure(px, P.plainsMid);
    rect(px, 12, 9, 19, 11, P.wall);
    rect(px, 9, 3, 22, 4, P.plainsDark); // wide hat brim
    rect(px, 12, 1, 19, 3, P.plainsDark);
    rect(px, 5, 9, 10, 18, P.wood); // pack
    rect(px, 6, 10, 9, 13, P.clothRed);
    line(px, 23, 2, 24, 27, P.wood); // staff
    rect(px, 20, 11, 27, 12, P.gold); // spyglass
  },
  pikeman(px) {
    figure(px, P.clothBlue);
    rect(px, 12, 9, 19, 15, P.metal); // breastplate
    rect(px, 13, 10, 18, 11, P.metalDark);
    rect(px, 11, 2, 20, 4, P.metal); // morion
    rect(px, 14, 0, 17, 2, P.metal);
    // very long pike
    line(px, 25, 0, 25, 29, P.wood);
    tri(px, 23, 27, 0, 4, P.metal);
    rect(px, 6, 17, 10, 19, P.gold); // sash tail
  },
  elephant(px) {
    rect(px, 3, 13, 24, 24, P.rockMid);
    rect(px, 5, 14, 22, 18, P.rockLite);
    rect(px, 20, 9, 29, 20, P.rockMid);
    rect(px, 27, 14, 29, 27, P.rockMid); // trunk
    line(px, 25, 19, 30, 21, P.snow); // tusk
    rect(px, 21, 10, 24, 16, P.rockLite); // ear
    rect(px, 5, 24, 8, 29, P.rockDark);
    rect(px, 11, 24, 14, 29, P.rockDark);
    rect(px, 16, 24, 19, 29, P.rockDark);
    rect(px, 20, 24, 23, 29, P.rockDark);
    // howdah + rider
    rect(px, 7, 7, 18, 13, P.clothRed);
    rect(px, 7, 7, 18, 8, P.gold);
    rect(px, 11, 2, 15, 6, P.skin);
    line(px, 17, 0, 19, 8, P.wood);
  },
  legion(px) {
    rect(px, 10, 8, 22, 20, P.metal);
    rect(px, 11, 9, 21, 12, P.metalDark);
    rect(px, 11, 14, 21, 17, P.metalDark);
    rect(px, 11, 4, 21, 8, P.skin);
    rect(px, 10, 2, 22, 4, P.gold);
    rect(px, 13, 0, 19, 2, P.clothRed); // crest
    rect(px, 2, 9, 10, 23, P.metalDark); // scutum
    rect(px, 3, 10, 9, 22, P.clothRed);
    rect(px, 5, 14, 7, 17, P.gold);
    rect(px, 23, 9, 25, 19, P.metal); // gladius
    rect(px, 22, 18, 26, 19, P.gold);
    legs(px);
  },
  catapult(px) {
    rect(px, 3, 19, 28, 23, P.wood);
    rect(px, 4, 18, 27, 19, P.plainsDark);
    wheels(px, [8, 23]);
    // A-frame
    line(px, 12, 18, 16, 8, P.wood);
    line(px, 20, 18, 16, 8, P.wood);
    rect(px, 14, 7, 18, 9, P.trunk);
    // throwing arm with loaded bucket
    line(px, 25, 17, 7, 4, P.wood);
    line(px, 25, 16, 8, 4, P.wood);
    disc(px, 6, 4, 3, P.wood);
    disc(px, 6, 3, 2, P.rockMid);
  },
  crusader(px) {
    horse(px, P.wall, P.wallDark);
    rect(px, 6, 17, 20, 20, P.clothRed); // caparison
    rect(px, 10, 5, 19, 15, P.snow); // tabard
    rect(px, 14, 6, 15, 14, P.clothRed);
    rect(px, 11, 9, 18, 10, P.clothRed);
    rect(px, 11, 1, 18, 5, P.metal); // great helm
    rect(px, 12, 3, 17, 3, P.outline);
    rect(px, 21, 0, 23, 14, P.metal); // sword raised
    rect(px, 19, 12, 25, 13, P.gold);
  },
  dragoons(px) {
    horse(px, P.wood, P.trunk);
    rect(px, 10, 6, 19, 15, P.clothBlue);
    rect(px, 11, 9, 18, 10, P.wall); // crossbelt
    rect(px, 11, 3, 18, 6, P.skin);
    rect(px, 11, 0, 18, 3, P.metal); // tall helmet
    rect(px, 13, 0, 16, 0, P.clothRed);
    rect(px, 18, 9, 30, 10, P.wood); // carbine
    rect(px, 27, 8, 30, 11, P.metal);
  },
  alpine(px) {
    figure(px, P.snow);
    rect(px, 12, 9, 19, 12, P.rockLite);
    rect(px, 11, 2, 20, 4, P.clothGreen); // cap
    rect(px, 16, 1, 17, 1, P.snow); // feather
    // skis
    line(px, 6, 29, 22, 29, P.clothRed);
    line(px, 10, 30, 26, 30, P.clothRed);
    // rifle on back + pole
    line(px, 6, 4, 11, 16, P.wood);
    line(px, 23, 10, 26, 28, P.metalDark);
  },
  partisan(px) {
    figure(px, P.treeMid);
    rect(px, 12, 9, 19, 17, P.clothGreen);
    line(px, 12, 9, 19, 16, P.plainsDark); // bandolier
    rect(px, 11, 2, 20, 4, P.outline); // beret
    rect(px, 18, 2, 21, 5, P.outline);
    rect(px, 19, 12, 30, 13, P.wood); // rifle
    rect(px, 27, 11, 30, 14, P.metalDark);
    rect(px, 3, 8, 9, 20, P.grassMid); // camo cloak
    rect(px, 4, 10, 7, 13, P.grassDark);
  },
  artillery(px) {
    rect(px, 5, 18, 25, 22, P.treeMid);
    rect(px, 6, 17, 24, 18, P.clothGreen);
    wheels(px, [9, 21], 25, 4);
    line(px, 5, 22, 1, 28, P.treeMid); // trail
    // long barrel up-right
    for (let i = 0; i < 18; i++) rect(px, 12 + i, 16 - Math.round(i * 0.55), 13 + i, 18 - Math.round(i * 0.55), P.metalDark);
    rect(px, 9, 13, 16, 18, P.metal); // shield
  },
  armor(px) {
    tracks(px, 3, 28, 21, 27);
    rect(px, 4, 15, 27, 21, P.treeMid);
    rect(px, 5, 15, 26, 16, P.treeLite);
    rect(px, 9, 9, 21, 15, P.treeMid); // turret
    rect(px, 10, 10, 20, 11, P.treeLite);
    rect(px, 21, 11, 31, 13, P.metalDark); // long gun
    rect(px, 12, 7, 14, 9, P.metalDark); // hatch
  },
  mech_inf(px) {
    rect(px, 3, 13, 27, 23, P.treeMid);
    rect(px, 4, 13, 26, 15, P.treeLite);
    tri(px, 22, 30, 13, 23, P.treeMid);
    wheels(px, [7, 14, 21], 25, 3);
    rect(px, 8, 16, 12, 19, P.oceanFoam); // window
    rect(px, 14, 8, 19, 13, P.skin); // soldier in hatch
    rect(px, 13, 6, 20, 8, P.clothGreen);
    rect(px, 17, 11, 26, 12, P.metalDark);
  },
  paratroopers(px) {
    // canopy
    for (let x = 4; x <= 27; x++) {
      const top = 1 + Math.round(((x - 15.5) ** 2) / 40);
      for (let y = top; y <= 7; y++) px.push([x, y, (Math.floor((x - 4) / 4) & 1) ? P.snow : P.clothGreen]);
    }
    line(px, 5, 8, 13, 15, P.wall);
    line(px, 26, 8, 18, 15, P.wall);
    line(px, 15, 8, 15, 14, P.wall);
    rect(px, 12, 14, 19, 24, P.clothGreen);
    rect(px, 13, 11, 18, 14, P.skin);
    rect(px, 12, 10, 19, 11, P.treeDark);
    rect(px, 13, 24, 14, 29, P.outline);
    rect(px, 17, 24, 18, 29, P.outline);
  },
  howitzer(px) {
    tracks(px, 3, 26, 22, 28);
    rect(px, 4, 14, 25, 22, P.sandMid);
    rect(px, 5, 14, 24, 15, P.sandLite);
    rect(px, 8, 10, 20, 14, P.sandDark); // casemate
    for (let i = 0; i < 13; i++) rect(px, 17 + i, 11 - i, 18 + i, 13 - i, P.metalDark);
    rect(px, 28, 0, 31, 2, P.outline);
  },
  galleon(px) {
    hull(px, 3, 25, 19, 25, P.wood, P.trunk);
    rect(px, 3, 15, 8, 19, P.wood); // stern castle
    rect(px, 4, 16, 7, 17, P.window);
    for (const [mx, top] of [[10, 2], [17, 1], [23, 6]]) {
      line(px, mx, top, mx, 19, P.trunk);
      rect(px, mx - 4, top + 2, mx + 3, top + 6, P.wall);
      rect(px, mx - 3, top + 8, mx + 3, top + 12, P.wall);
    }
    rect(px, 16, 0, 19, 1, P.clothRed);
  },
  ironclad(px) {
    hull(px, 2, 26, 18, 24, P.metalDark, P.rockDark);
    rect(px, 7, 13, 21, 18, P.wood); // armored casemate
    rect(px, 8, 13, 20, 14, P.metalDark);
    rect(px, 21, 15, 25, 16, P.outline); // gun
    rect(px, 13, 5, 16, 13, P.outline); // stack
    rect(px, 13, 5, 16, 6, P.clothRed);
    disc(px, 18, 3, 2, P.rockLite); // smoke
    disc(px, 21, 1, 1.5, P.rockLite);
  },
  destroyer(px) {
    hull(px, 1, 27, 19, 24, P.metal, P.metalDark);
    rect(px, 8, 14, 16, 19, P.rockLite); // bridge
    rect(px, 10, 15, 14, 16, P.oceanDeep);
    rect(px, 12, 8, 13, 14, P.metalDark); // mast
    rect(px, 17, 12, 19, 19, P.metalDark); // stack
    rect(px, 21, 16, 25, 19, P.metalDark); // turret
    rect(px, 25, 17, 30, 17, P.outline);
  },
  transport_ship(px) {
    hull(px, 2, 26, 17, 25, P.metalDark, P.rockDark);
    rect(px, 2, 11, 8, 17, P.snow); // aft superstructure
    rect(px, 3, 13, 7, 14, P.oceanDeep);
    rect(px, 4, 6, 6, 11, P.clothRed);
    rect(px, 10, 12, 15, 17, P.clothRed); // containers
    rect(px, 16, 12, 21, 17, P.clothBlue);
    rect(px, 12, 8, 19, 12, P.gold);
    rect(px, 22, 13, 24, 17, P.clothGreen);
  },
  cruiser(px) {
    hull(px, 1, 27, 18, 24, P.metal, P.metalDark);
    rect(px, 11, 11, 17, 18, P.rockLite);
    rect(px, 12, 12, 16, 13, P.oceanDeep);
    rect(px, 13, 4, 14, 11, P.metalDark);
    rect(px, 11, 6, 16, 6, P.metalDark);
    for (const tx of [4, 20]) {
      rect(px, tx, 15, tx + 5, 18, P.metalDark);
    }
    rect(px, 25, 15, 30, 16, P.outline);
    rect(px, 0, 15, 4, 16, P.outline);
  },
  submarine(px) {
    for (let x = 2; x <= 29; x++) {
      const half = x < 6 ? (x - 1) * 0.9 : x > 25 ? (30 - x) * 0.9 : 3.6;
      for (let y = Math.round(21 - half); y <= Math.round(21 + half * 0.8); y++) px.push([x, y, y > 22 ? P.rockDark : P.metalDark]);
    }
    rect(px, 12, 12, 18, 18, P.metalDark); // sail
    rect(px, 13, 12, 17, 13, P.metal);
    rect(px, 14, 7, 15, 12, P.metal); // periscope
    rect(px, 15, 7, 17, 7, P.metal);
  },
  shield_cruiser(px) {
    hull(px, 1, 27, 18, 24, P.metal, P.metalDark);
    rect(px, 9, 10, 19, 18, P.rockLite); // block superstructure
    rect(px, 10, 12, 18, 13, P.oceanDeep);
    rect(px, 11, 14, 14, 17, P.gold); // phased-array panel
    disc(px, 14, 6, 3, P.metal); // radar dome
    rect(px, 14, 6, 14, 9, P.metalDark);
    rect(px, 21, 14, 26, 18, P.metalDark); // missile cells
    rect(px, 22, 15, 23, 16, P.clothRed);
    rect(px, 24, 15, 25, 16, P.clothRed);
  },
  carrier(px) {
    rect(px, 0, 16, 31, 18, P.metalDark); // flight deck
    rect(px, 1, 16, 30, 16, P.rockLite);
    for (let x = 3; x < 29; x += 4) px.push([x, 17, P.snow]);
    hull(px, 3, 27, 19, 25, P.metal, P.metalDark);
    rect(px, 21, 8, 26, 16, P.rockLite); // island
    rect(px, 22, 10, 25, 11, P.oceanDeep);
    rect(px, 23, 4, 24, 8, P.metalDark);
    // parked jet
    rect(px, 6, 13, 13, 14, P.metalDark);
    rect(px, 9, 11, 10, 16, P.metalDark);
  },
  helicopter(px) {
    rect(px, 2, 5, 29, 6, P.rockDark); // rotor
    rect(px, 15, 6, 16, 9, P.rockDark);
    disc(px, 12, 15, 6, P.treeMid, 1.2);
    rect(px, 7, 12, 16, 15, P.oceanFoam); // canopy
    rect(px, 8, 13, 12, 14, P.oceanLite);
    rect(px, 16, 13, 29, 15, P.treeMid); // tail boom
    rect(px, 27, 9, 29, 15, P.treeMid);
    rect(px, 26, 8, 30, 8, P.rockDark);
    rect(px, 6, 23, 20, 23, P.rockDark); // skids
    rect(px, 8, 20, 9, 22, P.rockDark);
    rect(px, 16, 20, 17, 22, P.rockDark);
  },
  cruise_missile(px) {
    for (let i = 0; i < 20; i++) rect(px, 6 + i, 24 - i, 8 + i, 26 - i, P.metal);
    tri(px, 25, 29, 2, 6, P.clothRed); // nose
    rect(px, 26, 3, 28, 6, P.clothRed);
    line(px, 10, 22, 6, 18, P.clothRed); // fins
    line(px, 10, 22, 14, 26, P.clothRed);
    line(px, 18, 14, 16, 11, P.metalDark);
    line(px, 18, 14, 21, 16, P.metalDark);
    disc(px, 5, 27, 2.5, P.gold); // exhaust
    disc(px, 3, 29, 1.6, P.window);
  },
  stealth_fighter(px) {
    // faceted delta seen from above, nose up-right
    for (let y = 4; y <= 26; y++) {
      const w = Math.round((y - 4) * 0.62);
      for (let x = 16 - w; x <= 16 + w; x++) px.push([x, y, y > 20 ? P.rockMid : P.rockDark]);
    }
    rect(px, 15, 9, 17, 14, P.gold); // canopy
    line(px, 16, 5, 16, 24, P.rockMid);
    rect(px, 9, 24, 13, 27, P.rockDark); // twin tails
    rect(px, 19, 24, 23, 27, P.rockDark);
  },
  stealth_bomber(px) {
    // flying wing
    for (let x = 1; x <= 30; x++) {
      const d = Math.abs(x - 15.5);
      const top = 8 + Math.round(d * 0.55);
      const bot = top + 5 - Math.round(d * 0.12);
      for (let y = top; y <= bot; y++) px.push([x, y, y === top ? P.rockMid : P.rockDark]);
      if (x % 6 === 3) px.push([x, bot + 1, P.rockDark]); // saw-tooth trailing edge
    }
    rect(px, 14, 9, 17, 10, P.gold);
  },
  unknown(px) {
    // neutral banner so unknown types never masquerade as another unit
    line(px, 8, 2, 8, 29, P.wood);
    rect(px, 9, 3, 24, 14, P.parchment);
    rect(px, 15, 5, 18, 6, P.outline);
    rect(px, 18, 6, 19, 8, P.outline);
    rect(px, 16, 9, 17, 10, P.outline);
    rect(px, 16, 12, 17, 12, P.outline);
    rect(px, 5, 28, 11, 29, P.rockMid);
  },
  // Appended (gaps pass): barbarian chieftain — horned helm, fur mantle, war axe
  // and a tattered clan banner. Drawn for units flagged `barbLeader`.
  barbarian_leader(px) {
    figure(px, P.clothRed);
    rect(px, 10, 8, 21, 11, P.hillMid); // fur mantle
    for (let x = 10; x <= 21; x += 2) px.push([x, 12, P.hillDark]);
    rect(px, 11, 2, 20, 4, P.metalDark); // helm
    rect(px, 12, 1, 19, 2, P.metal);
    line(px, 10, 3, 7, 0, P.snow); // horns
    line(px, 21, 3, 24, 0, P.snow);
    px.push([7, 1, P.parchment], [24, 1, P.parchment]);
    rect(px, 13, 7, 18, 8, P.hillDark); // beard
    rect(px, 14, 9, 17, 9, P.gold); // torc
    // war axe (right hand)
    line(px, 24, 6, 24, 26, P.wood);
    rect(px, 25, 6, 28, 11, P.metal);
    rect(px, 25, 7, 26, 10, P.metalDark);
    // clan banner (left), notched
    line(px, 4, 2, 4, 27, P.wood);
    rect(px, 5, 3, 10, 9, P.clothRed);
    px.push([7, 9, P.clothRed], [5, 10, P.clothRed], [9, 10, P.clothRed]);
    disc(px, 7.5, 5.5, 1.5, P.gold);
  },
};

/** New types appended to units.png (order is the sheet order after the originals). */
const NEW_UNITS = Object.keys(UNIT_MAKERS);

function genUnits() {
  console.log('Units: appending content sprites...');
  const cur = load('units.png');
  const meta = JSON.parse(fs.readFileSync(path.join(OUT, 'units.json'), 'utf8'));
  const { frameW: fw, frameH: fh, cols } = meta;
  // Keep the original frames (everything not drawn here), in their original order.
  const base = meta.types.filter((t) => !NEW_UNITS.includes(t));
  const types = [...base, ...NEW_UNITS];
  const rows = Math.ceil(types.length / cols);
  const png = createPNG(cols * fw, rows * fh);
  base.forEach((t, i) => {
    const src = meta.types.indexOf(t);
    const sx = (src % cols) * fw, sy = ((src / cols) | 0) * fh;
    const dx = (i % cols) * fw, dy = ((i / cols) | 0) * fh;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) setPx(png, dx + x, dy + y, getPx(cur, sx + x, sy + y));
  });
  NEW_UNITS.forEach((t, j) => {
    const i = base.length + j;
    const ox = (i % cols) * fw, oy = ((i / cols) | 0) * fh;
    const px = [];
    UNIT_MAKERS[t](px);
    blit(png, ox, oy, px, fw, fh);
    outlineSprite(png, ox, oy, fw, fh);
  });
  save(png, 'units.png');
  fs.writeFileSync(path.join(OUT, 'units.json'), JSON.stringify({ frameW: fw, frameH: fh, cols, types }, null, 2) + '\n');
}

// ---------------------------------------------------------------------------
// Wonder icons (32×32, gold-on-plinth house style)
// ---------------------------------------------------------------------------
function plinth(px, c = P.wood, hi = P.plainsDark) {
  rect(px, 4, 26, 27, 29, c);
  rect(px, 5, 26, 26, 26, hi);
}

const WONDER_MAKERS = {
  pyramids(px) {
    plinth(px, P.sandDark, P.sandMid);
    for (let s = 0; s < 5; s++) {
      const y0 = 6 + s * 4;
      rect(px, 13 - s * 2, y0, 18 + s * 2, y0 + 3, s % 2 ? P.sandMid : P.sandLite);
      rect(px, 16 + s * 2, y0, 18 + s * 2, y0 + 3, P.sandDark);
    }
    rect(px, 14, 2, 17, 5, P.gold);
    rect(px, 14, 21, 17, 25, P.outline);
  },
  great_wall(px) {
    plinth(px, P.hillDark, P.hillMid);
    rect(px, 2, 16, 29, 25, P.rockMid);
    rect(px, 2, 16, 29, 17, P.rockLite);
    for (let x = 2; x <= 28; x += 4) rect(px, x, 13, x + 1, 15, P.rockMid);
    rect(px, 11, 5, 20, 25, P.rockLite); // tower
    rect(px, 12, 6, 19, 24, P.rockMid);
    for (let x = 11; x <= 19; x += 3) rect(px, x, 2, x + 1, 4, P.rockLite);
    rect(px, 14, 10, 17, 14, P.outline);
    rect(px, 14, 19, 17, 25, P.outline);
    for (let x = 4; x < 28; x += 5) rect(px, x, 20, x + 2, 20, P.rockDark);
  },
  lighthouse(px) {
    rect(px, 3, 25, 28, 29, P.rockMid);
    rect(px, 5, 24, 26, 25, P.rockLite);
    for (let y = 8; y <= 24; y++) {
      const half = 3 + Math.round((y - 8) * 0.22);
      for (let x = 16 - half; x <= 15 + half; x++) px.push([x, y, Math.floor((y - 8) / 4) % 2 ? P.clothRed : P.snow]);
    }
    rect(px, 12, 5, 19, 8, P.metalDark);
    rect(px, 13, 3, 18, 6, P.window);
    tri(px, 12, 19, 0, 3, P.clothRed);
    line(px, 20, 4, 27, 1, P.window);
    line(px, 20, 5, 28, 5, P.window);
  },
  marco_polo(px) {
    plinth(px);
    rect(px, 4, 12, 27, 25, P.sandLite);
    rect(px, 4, 12, 27, 13, P.sandMid);
    disc(px, 15.5, 11, 6, P.gold, 1.3); // dome
    rect(px, 15, 2, 16, 5, P.gold);
    // arch gate
    rect(px, 12, 16, 19, 25, P.outline);
    disc(px, 15.5, 16, 3.5, P.outline);
    rect(px, 13, 18, 18, 25, P.wood);
    rect(px, 6, 16, 9, 19, P.clothBlue);
    rect(px, 22, 16, 25, 19, P.clothBlue);
  },
  crossroads(px) {
    plinth(px);
    // striped market awning
    for (let x = 3; x <= 28; x++) {
      const top = 6 + Math.abs(x - 15) / 3;
      for (let y = Math.round(top); y <= 12; y++) px.push([x, y, Math.floor(x / 3) % 2 ? P.clothRed : P.gold]);
    }
    rect(px, 5, 13, 6, 25, P.wood);
    rect(px, 25, 13, 26, 25, P.wood);
    rect(px, 7, 19, 24, 22, P.wood); // counter
    disc(px, 11, 17, 2.5, P.gold);
    disc(px, 16, 17, 2.5, P.gold);
    disc(px, 21, 17, 2.5, P.clothPurple);
    rect(px, 10, 17, 12, 17, P.window);
  },
  copernicus(px) {
    plinth(px);
    rect(px, 7, 16, 24, 25, P.wall);
    disc(px, 15.5, 16, 9, P.metal, 1.4);
    rect(px, 7, 16, 24, 25, P.wall);
    rect(px, 7, 16, 24, 16, P.wallDark);
    line(px, 15, 9, 22, 3, P.gold); // telescope
    line(px, 16, 10, 23, 4, P.gold);
    rect(px, 13, 20, 18, 25, P.outline);
    for (const [x, y] of [[4, 4], [9, 2], [27, 9], [26, 3]]) px.push([x, y, P.window]);
  },
  sun_tzu(px) {
    plinth(px);
    line(px, 7, 24, 24, 5, P.metal); // crossed blades
    line(px, 8, 24, 25, 5, P.metal);
    line(px, 24, 24, 7, 5, P.metal);
    line(px, 23, 24, 6, 5, P.metal);
    rect(px, 5, 22, 10, 23, P.gold);
    rect(px, 21, 22, 26, 23, P.gold);
    // banner
    line(px, 15, 1, 15, 25, P.wood);
    rect(px, 16, 2, 25, 9, P.clothRed);
    rect(px, 18, 4, 22, 7, P.gold);
  },
  michelangelo(px) {
    plinth(px);
    rect(px, 5, 15, 26, 25, P.wall);
    rect(px, 5, 15, 26, 16, P.wallDark);
    disc(px, 15.5, 14, 7, P.gold, 1.2);
    rect(px, 11, 12, 20, 15, P.gold);
    rect(px, 15, 2, 16, 8, P.gold);
    rect(px, 13, 4, 18, 5, P.gold);
    for (const x of [7, 11, 19, 23]) rect(px, x, 18, x + 1, 24, P.wallDark);
    rect(px, 14, 19, 17, 25, P.outline);
  },
  leonardo(px) {
    plinth(px);
    // big gear
    disc(px, 15.5, 14, 9, P.metalDark);
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      disc(px, 15.5 + Math.cos(ang) * 10, 14 + Math.sin(ang) * 10, 2, P.metalDark);
    }
    disc(px, 15.5, 14, 7, P.metal);
    disc(px, 15.5, 14, 3, P.wood);
    disc(px, 15.5, 14, 1.2, P.gold);
    // small gear
    disc(px, 25, 23, 3.5, P.gold);
    disc(px, 25, 23, 1.5, P.wood);
  },
  shakespeare(px) {
    plinth(px);
    for (let y = 10; y <= 25; y++) {
      const half = 11 - Math.max(0, (13 - y) * 0.5);
      for (let x = Math.round(15.5 - half); x <= Math.round(15.5 + half); x++) px.push([x, y, (x + y) % 5 === 0 ? P.wallDark : P.wall]);
    }
    rect(px, 5, 9, 26, 11, P.wood); // thatched ring
    rect(px, 5, 9, 26, 9, P.plainsLite);
    rect(px, 13, 17, 18, 25, P.outline); // doorway
    line(px, 15, 1, 15, 9, P.wood);
    rect(px, 16, 1, 22, 5, P.clothRed); // flag
  },
  newton(px) {
    plinth(px);
    line(px, 15, 20, 15, 25, P.wood);
    rect(px, 11, 24, 20, 25, P.wood);
    // orbit rings
    for (let a = 0; a < 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      px.push([Math.round(15.5 + Math.cos(t) * 12), Math.round(12 + Math.sin(t) * 5), P.metal]);
      px.push([Math.round(15.5 + Math.cos(t) * 7), Math.round(12 + Math.sin(t) * 3), P.metalDark]);
    }
    disc(px, 15.5, 12, 3.5, P.gold);
    px.push([15, 11, P.window]);
    disc(px, 26.5, 11, 1.8, P.clothBlue);
    disc(px, 9, 14, 1.5, P.clothRed);
  },
  adam_smith(px) {
    plinth(px);
    rect(px, 4, 10, 27, 25, P.wall);
    tri(px, 3, 28, 3, 10, P.wallDark);
    for (const x of [6, 11, 20, 25]) rect(px, x, 12, x + 1, 25, P.snow);
    // coin stack
    for (let i = 0; i < 4; i++) rect(px, 12, 22 - i * 3, 19, 24 - i * 3, i % 2 ? P.gold : P.window);
    disc(px, 15.5, 8, 2, P.gold);
  },
  darwin(px) {
    // sailing ship over waves, laurel leaf
    for (let x = 2; x <= 29; x++) px.push([x, 27 + (x % 4 === 0 ? 1 : 0), P.oceanLite], [x, 29, P.oceanMid]);
    hull(px, 5, 24, 20, 25, P.wood, P.trunk);
    line(px, 14, 2, 14, 20, P.trunk);
    rect(px, 9, 4, 19, 10, P.wall);
    rect(px, 10, 12, 19, 18, P.wall);
    rect(px, 15, 1, 19, 2, P.clothGreen);
    disc(px, 25, 7, 3, P.treeLite, 1.6);
    line(px, 22, 9, 28, 5, P.treeMid);
  },
  liberty(px) {
    plinth(px);
    rect(px, 3, 12, 28, 25, P.wall);
    tri(px, 2, 29, 5, 12, P.wall);
    rect(px, 3, 12, 28, 12, P.wallDark);
    for (const x of [5, 10, 20, 25]) rect(px, x, 14, x + 1, 25, P.snow);
    rect(px, 14, 15, 17, 25, P.outline);
    // torch
    rect(px, 15, 0, 16, 5, P.gold);
    disc(px, 15.5, 1, 1.8, P.window);
  },
  suffrage(px) {
    plinth(px);
    // obelisk with ribbon
    for (let y = 4; y <= 25; y++) {
      const half = 2 + Math.round((y - 4) * 0.12);
      for (let x = 16 - half; x <= 15 + half; x++) px.push([x, y, x < 16 ? P.wall : P.wallDark]);
    }
    tri(px, 13, 18, 0, 4, P.gold);
    rect(px, 11, 13, 20, 15, P.clothPurple);
    line(px, 11, 15, 8, 21, P.clothPurple);
    line(px, 20, 15, 23, 21, P.gold);
  },
  hoover(px) {
    rect(px, 0, 4, 31, 12, P.oceanMid); // reservoir
    for (let x = 1; x < 31; x += 3) px.push([x, 6, P.oceanLite]);
    // curved concrete dam
    for (let x = 1; x <= 30; x++) {
      const top = 11 + Math.round(((x - 15.5) ** 2) / 90);
      for (let y = top; y <= 26; y++) px.push([x, y, y < top + 2 ? P.rockLite : P.metal]);
    }
    rect(px, 13, 16, 18, 26, P.oceanFoam); // spillway
    rect(px, 14, 16, 17, 26, P.riverLite);
    rect(px, 3, 27, 28, 29, P.rockDark);
    rect(px, 5, 14, 8, 18, P.window);
    rect(px, 23, 14, 26, 18, P.window);
  },
  cure(px) {
    plinth(px);
    rect(px, 6, 8, 25, 25, P.snow);
    rect(px, 6, 8, 25, 9, P.rockLite);
    rect(px, 13, 11, 18, 22, P.clothRed);
    rect(px, 9, 14, 22, 19, P.clothRed);
    // flask
    rect(px, 24, 2, 26, 7, P.oceanFoam);
    disc(px, 25, 8, 3, P.clothGreen);
  },
  seti(px) {
    plinth(px, P.rockDark, P.rockMid);
    // big dish, facing up-left
    for (let a = 0; a < 40; a++) {
      const t = Math.PI * (0.05 + (a / 40) * 0.9);
      for (let r = 0; r < 12; r++) px.push([Math.round(15 + Math.cos(t + Math.PI * 0.75) * r), Math.round(14 + Math.sin(t + Math.PI * 0.75) * r * 0.9), P.metal]);
    }
    line(px, 15, 14, 8, 6, P.metalDark);
    disc(px, 7, 5, 1.8, P.gold);
    rect(px, 13, 14, 18, 25, P.metalDark); // pedestal
    for (const [x, y] of [[26, 3], [29, 8], [23, 1]]) px.push([x, y, P.window]);
  },
  verdant(px) {
    // globe with leaves
    disc(px, 15.5, 15, 11, P.oceanMid);
    disc(px, 12, 12, 5, P.grassLite, 1.2);
    disc(px, 20, 19, 4, P.grassMid, 1.3);
    disc(px, 19, 9, 2.5, P.grassMid);
    px.push([10, 9, P.oceanFoam], [9, 10, P.oceanFoam]);
    // sprouting leaf
    disc(px, 25, 4, 3.2, P.grassHi, 1.8);
    line(px, 22, 7, 27, 2, P.treeMid);
    rect(px, 9, 27, 22, 29, P.wood);
  },
};

/** Must match WONDER_SPRITE_ORDER in src/game/wonders.ts (first 7 are the original strip). */
const ORIGINAL_WONDERS = ['oracle', 'colossus', 'apollo', 'great_library', 'hanging_gardens', 'sun_temple', 'ironworks'];

function genWonders() {
  console.log('Wonders: appending content icons...');
  const cur = load('wonders.png');
  const order = [...ORIGINAL_WONDERS, ...Object.keys(WONDER_MAKERS)];
  const png = createPNG(order.length * 32, 32);
  for (let i = 0; i < ORIGINAL_WONDERS.length; i++)
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) setPx(png, i * 32 + x, y, getPx(cur, i * 32 + x, y));
  Object.keys(WONDER_MAKERS).forEach((id, j) => {
    const i = ORIGINAL_WONDERS.length + j;
    const px = [];
    WONDER_MAKERS[id](px);
    blit(png, i * 32, 0, px);
    outlineSprite(png, i * 32, 0, 32, 32);
  });
  save(png, 'wonders.png');
  fs.writeFileSync(path.join(OUT, 'wonders.json'), JSON.stringify({ size: 32, wonders: order }, null, 2) + '\n');
}

export function genContentArt() {
  genTerrains();
  genSpecials();
  genUnits();
  genWonders();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  genContentArt();
}
