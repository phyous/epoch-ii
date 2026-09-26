/**
 * Era / culture city sprites (A4 MV-06, PRES-23; Civ II city styles, src/game/cityStyle.ts).
 *
 * One block per style, side by side, each laid out exactly like cities.png
 * (64×64 frames, 4 size tiers × open / walled):
 *
 *   bronze      mud-brick cubes with flat roofs, palms, a stepped ziggurat
 *   classical   whitewashed walls, terracotta hip roofs, a columned temple, a gilded dome
 *   fareast     plaster and timber, dark flared tile roofs, a red lacquer pagoda
 *   medieval    timber and plaster, steep gables, a cathedral spire, a stone keep
 *   industrial  brick terraces, slate roofs, sawtooth mills and smoking chimneys
 *   modern      concrete and glass: suburbs, mid-rise blocks, then towers
 *
 * The main roofs / banners keep the TEAM keys (1 2 3) so the renderer still recolours
 * them per civ. Built with the same iso-prism kit as build-cities.mjs.
 *
 *   node scripts/art/build-city-styles.mjs            → public/assets/cities_styles.png + .json, docs/art/contact-city-styles.png
 *   node scripts/art/build-city-styles.mjs --preview  → .tmp-art/city-styles-preview.png only
 */
import path from 'path';
import fs from 'fs';
import { Frame, PAL, outline, blit, writePNG, contactSheet, tint, OUT, ROOT, TEAM_KEYS } from './lib.mjs';
import { prism, tree, well, banner, fire, wallRing, lineTo, FW, FH, CX, CY } from './build-cities.mjs';

export const STYLES = ['bronze', 'classical', 'fareast', 'medieval', 'industrial', 'modern'];

/* Extra palette entries for this sheet (single-character keys; never the team keys). */
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
Object.assign(PAL, {
  // bronze: mud brick, sun-baked roofs, turquoise trim
  'ä': hex('#e8c98e'), 'ö': hex('#b98f55'), 'ü': hex('#f0dcaa'), 'ß': hex('#d5b87e'), 'é': hex('#9e7c48'), 'ç': hex('#3f9a92'),
  // classical: marble, terracotta
  'ê': hex('#f4efe4'), 'ë': hex('#cbc2ae'), 'à': hex('#e48a5e'), 'á': hex('#c2603a'), 'â': hex('#873c24'),
  // far east: plaster, dark tile, red lacquer
  'ì': hex('#76938e'), 'í': hex('#4d6966'), 'î': hex('#2f4546'), 'ï': hex('#c43d2e'), 'ð': hex('#8c2a20'), 'þ': hex('#f0e2c2'), 'ý': hex('#c4ad84'),
  // industrial: brick, slate, smoke
  'ñ': hex('#c06a4a'), 'ò': hex('#8a4432'), 'ó': hex('#8c949f'), 'ô': hex('#646c78'), 'õ': hex('#434953'), 'ø': hex('#c4c0ba'), 'ù': hex('#8e8a84'),
  // modern: concrete
  'ú': hex('#e4e8ec'), 'û': hex('#aab3bd'),
});

/* ---------- small extras ---------- */
function palm(city, x, y) {
  const f = new Frame(FW, FH);
  for (let k = 0; k < 7; k++) f.set(x + (k > 4 ? 1 : 0), y - k, PAL.h);
  const fr = [[-3, 1], [-2, 0], [-1, 0], [1, 0], [2, 0], [3, 1], [-4, 2], [4, 2], [0, -1], [-2, -1], [2, -1]];
  for (const [dx, dy] of fr) f.set(x + 1 + dx, y - 7 + dy, dx < 0 ? PAL.S : PAL.T);
  outline(f);
  blit(city, f, 0, 0);
}
function smoke(city, x, y) {
  const f = new Frame(FW, FH);
  const puffs = [[0, 0, 1], [1, -3, 1.4], [3, -6, 1.8]];
  for (const [dx, dy, r] of puffs)
    for (let yy = -2; yy <= 2; yy++) for (let xx = -2; xx <= 2; xx++) if (xx * xx + yy * yy <= r * r) f.set(x + dx + xx, y + dy + yy, [...PAL[yy < 0 ? 'ø' : 'ù'].slice(0, 3), 220]);
  blit(city, f, 0, 0);
}
function chimney(city, x, y, h, puff = true) {
  const f = new Frame(FW, FH);
  for (let k = 0; k < h; k++) {
    f.set(x, y - k, PAL['ñ']);
    f.set(x + 1, y - k, PAL['ò']);
  }
  f.set(x, y - h, PAL.o);
  f.set(x + 1, y - h, PAL.o);
  outline(f);
  blit(city, f, 0, 0);
  if (puff) smoke(city, x + 1, y - h - 3);
}
/** Stepped pyramid: `steps` prisms shrinking by one unit a side. */
function ziggurat(city, bx, by, a, steps, stepH, wall, roofC, topC) {
  let y = by;
  for (let i = 0; i < steps; i++) {
    prism(city, bx, y, a - i, a - i, stepH, { wall, roof: 'flat', roofC: i === steps - 1 && topC ? topC : roofC });
    y -= stepH + 2;
  }
  return y;
}
/** Pagoda: stacked hip-roofed tiers. */
function pagoda(city, bx, by, a, tiers, wall = ['ï', 'ð'], roofC = '123') {
  let y = by;
  for (let i = 0; i < tiers; i++) {
    const s = Math.max(2, a - i);
    const h = i === 0 ? 6 : 4;
    prism(city, bx, y, s, s, h, { wall, roof: 'hip', roofC, roofH: 3 });
    y -= h + 3;
  }
  // finial
  const f = new Frame(FW, FH);
  for (let k = 0; k < 4; k++) f.set(bx, y - k + 1, PAL.r);
  outline(f);
  blit(city, f, 0, 0);
}
function column(city, x, y, h) {
  const f = new Frame(FW, FH);
  for (let k = 0; k < h; k++) {
    f.set(x, y - k, PAL['ê']);
    f.set(x + 1, y - k, PAL['ë']);
  }
  outline(f);
  blit(city, f, 0, 0);
}

/* ---------- per-style kits ---------- */
const KIT = {
  bronze: {
    house: (city, x, y, a = 4, b = 4, h = 5) => prism(city, x, y, a, b, h, { wall: ['ä', 'ö'], roof: 'flat', roofC: 'üßé', door: true, windows: { ch: 'i', every: 5, top: 3 } }),
    tall: (city, x, y, a, b, h, team) => prism(city, x, y, a, b, h, { wall: ['ä', 'ö'], roof: 'flat', roofC: team ? '123' : 'üßé', windows: { ch: 'i', every: 4, rows: 2, top: 3, gap: 4 }, flag: team }),
    prop: palm,
  },
  classical: {
    house: (city, x, y, a = 4, b = 4, h = 5) => prism(city, x, y, a, b, h, { wall: ['ê', 'ë'], roof: 'hip', roofC: 'àáâ', roofH: 4, door: true }),
    tall: (city, x, y, a, b, h, team) => prism(city, x, y, a, b, h, { wall: ['ê', 'ë'], roof: 'hip', roofC: team ? '123' : 'àáâ', roofH: 4, windows: { ch: 'h', every: 3, rows: 2, top: 3, gap: 4 }, flag: team }),
    prop: tree,
  },
  fareast: {
    house: (city, x, y, a = 4, b = 4, h = 5) => prism(city, x, y, a, b, h, { wall: ['þ', 'ý'], roof: 'hip', roofC: 'ìíî', roofH: 3, door: true }),
    tall: (city, x, y, a, b, h, team) => prism(city, x, y, a, b, h, { wall: ['þ', 'ý'], roof: 'hip', roofC: team ? '123' : 'ìíî', roofH: 4, windows: { ch: 'h', every: 3, top: 3 }, flag: team }),
    prop: tree,
  },
  medieval: {
    house: (city, x, y, a = 4, b = 4, h = 6) => prism(city, x, y, a, b, h, { wall: ['j', 'k'], roof: 'gable', roofC: 'àáâ', roofH: 5, windows: { ch: 'h', every: 3, top: 3 }, door: true }),
    tall: (city, x, y, a, b, h, team) => prism(city, x, y, a, b, h, { wall: ['j', 'k'], roof: 'gable', roofC: team ? '123' : 'àáâ', roofH: 5, windows: { ch: 'q', every: 3, rows: 2, top: 3, gap: 4 }, flag: team }),
    prop: tree,
  },
  industrial: {
    house: (city, x, y, a = 4, b = 4, h = 7) => prism(city, x, y, a, b, h, { wall: ['ñ', 'ò'], roof: 'gable', roofC: 'óôõ', roofH: 3, windows: { ch: 'q', every: 3, top: 3 }, door: true }),
    tall: (city, x, y, a, b, h, team) => prism(city, x, y, a, b, h, { wall: ['ñ', 'ò'], roof: 'gable', roofC: team ? '123' : 'óôõ', roofH: 3, windows: { ch: 'q', every: 3, rows: 3, top: 3, gap: 4 }, flag: team }),
    prop: tree,
  },
  modern: {
    house: (city, x, y, a = 4, b = 4, h = 5) => prism(city, x, y, a, b, h, { wall: ['ú', 'û'], roof: 'flat', roofC: 'DEF', windows: { ch: 'H', every: 3, top: 2 }, door: true }),
    tall: (city, x, y, a, b, h, team) => prism(city, x, y, a, b, h, { wall: ['ú', 'û'], roof: 'flat', roofC: team ? '123' : 'DEF', windows: { ch: 'H', ch2: 'I', every: 2, rows: Math.floor(h / 3), top: 2, gap: 3 }, flag: team }),
    prop: tree,
  },
};

/* ---------- landmarks per style and tier ---------- */
function landmark(style, tier, city) {
  switch (style) {
    case 'bronze':
      if (tier === 1) return ziggurat(city, 30, 36, 4, 2, 4, ['ä', 'ö'], 'üßé', '123');
      if (tier === 2) return ziggurat(city, 28, 36, 6, 3, 4, ['ä', 'ö'], 'üßé', 'qrt');
      if (tier === 3) return ziggurat(city, 30, 38, 8, 4, 4, ['ä', 'ö'], 'üßé', 'qrt');
      return;
    case 'classical':
      if (tier >= 1) {
        // temple: podium, columns, pediment
        const bx = tier === 3 ? 22 : 28;
        const by = tier === 3 ? 34 : 36;
        prism(city, bx, by, 5, 4, 2, { wall: ['ê', 'ë'], roof: 'flat', roofC: 'êêë' });
        for (let s = 0; s < 9; s += 2) column(city, bx - s, by - 2 - Math.ceil(s / 2), 7);
        prism(city, bx, by - 9, 5, 4, 2, { wall: ['ê', 'ë'], roof: 'gable', roofC: '123', roofH: 3 });
      }
      if (tier >= 2) prism(city, 45, 34, 4, 4, 9, { wall: ['ê', 'ë'], roof: 'dome', roofC: 'qrt', roofH: 6, finial: true, windows: { ch: 'h', every: 3, top: 4 } });
      return;
    case 'fareast':
      if (tier === 1) return pagoda(city, 30, 36, 3, 3);
      if (tier === 2) return pagoda(city, 26, 36, 4, 4);
      if (tier === 3) return pagoda(city, 24, 38, 4, 5);
      return;
    case 'medieval':
      if (tier === 1) return prism(city, 30, 34, 3, 3, 12, { wall: ['M', 'N'], roof: 'hip', roofH: 7, windows: { ch: 'o', every: 9, top: 8 }, flag: true });
      if (tier >= 2) {
        prism(city, 24, 30, 3, 3, 16, { wall: ['M', 'N'], roof: 'spire', roofH: 14, windows: { ch: 'o', every: 9, rows: 2, top: 7, gap: 5 } });
        prism(city, 30, 36, 6, 4, 11, { wall: ['M', 'N'], roof: 'gable', roofC: 'óôõ', roofH: 5, windows: { ch: 'H', every: 3, top: 4, rows: 1 } });
      }
      if (tier === 3) {
        // castle keep
        prism(city, 46, 36, 4, 4, 18, { wall: ['M', 'N'], roof: 'flat', roofC: 'MNO', windows: { ch: 'o', every: 5, rows: 3, top: 5, gap: 5 }, flag: true });
      }
      return;
    case 'industrial':
      if (tier >= 1) {
        // mill with a sawtooth roof and a tall chimney
        const bx = tier === 3 ? 38 : 34;
        prism(city, bx, 36, 6, 4, 8, { wall: ['ñ', 'ò'], roof: 'flat', roofC: 'óôõ', windows: { ch: 'q', every: 3, rows: 1, top: 3 } });
        for (let i = 0; i < 3; i++) prism(city, bx - 2 * i * 2 + 1, 36 - 8 - i * 2 + 1, 1, 4, 0, { wall: ['ó', 'ô'], roof: 'gable', roofC: 'óôH', roofH: 3 });
        chimney(city, bx + 6, 30, tier === 3 ? 22 : 16);
      }
      if (tier >= 2) chimney(city, 20, 34, 18);
      return;
    case 'modern':
      if (tier === 2) {
        prism(city, 34, 34, 4, 4, 18, { wall: ['E', 'F'], roof: 'flat', roofC: '123', windows: { ch: 'G', ch2: 'H', every: 2, rows: 5, top: 3, gap: 3 }, flag: true });
      }
      return;
  }
}

/* ---------- tiers ---------- */
function render(style, tier, walled) {
  const k = KIT[style];
  const city = new Frame(FW, FH);
  if (walled) wallRing(city, 'back');
  if (style === 'modern' && tier === 3) {
    // glass towers (as the base metropolis) with concrete in front
    const glass = { ch: 'G', ch2: 'H', every: 2, rows: 9, top: 3, gap: 3 };
    prism(city, 26, 32, 4, 4, 32, { wall: ['E', 'F'], roof: 'flat', roofC: '123', windows: glass, flag: true });
    prism(city, 42, 30, 3, 4, 24, { wall: ['D', 'E'], roof: 'flat', roofC: 'DEF', windows: { ch: 'H', ch2: 'I', every: 2, rows: 7, top: 3, gap: 3 } });
    prism(city, 15, 44, 4, 4, 18, { wall: ['ú', 'û'], roof: 'flat', roofC: 'DEF', windows: { ch: 'H', ch2: 'I', every: 2, rows: 5, top: 3, gap: 3 } });
    prism(city, 36, 44, 5, 4, 26, { wall: ['G', 'H'], roof: 'flat', roofC: '123', windows: { ch: 's', ch2: 'G', every: 2, rows: 8, top: 2, gap: 3 } });
    prism(city, 52, 44, 3, 3, 14, { wall: ['ú', 'û'], roof: 'flat', roofC: 'DEF', windows: { ch: 'H', ch2: 'I', every: 2, rows: 4, top: 3, gap: 3 } });
    k.house(city, 26, 54, 4, 5, 9);
    k.house(city, 46, 56, 3, 4, 7);
    tree(city, 14, 56);
  } else if (tier === 0) {
    k.prop(city, 14, 40);
    k.house(city, 36, 38, 4, 4, 5);
    k.house(city, 22, 45, 4, 3, 5);
    well(city, 34, 50);
    k.house(city, 44, 50, 3, 4, 5);
    fire(city, 27, 54);
    k.prop(city, 51, 42);
    banner(city, 18, 55, 11);
  } else if (tier === 1) {
    k.prop(city, 10, 44);
    landmark(style, 1, city);
    k.house(city, 44, 40, 4, 4, 6);
    k.house(city, 20, 42, 4, 4, 6);
    k.tall(city, 33, 48, 5, 5, 8, true);
    k.house(city, 50, 48, 3, 3, 5);
    k.house(city, 18, 53, 3, 4, 5);
    k.prop(city, 44, 58);
    well(city, 28, 58);
  } else if (tier === 2) {
    landmark(style, 2, city);
    if (style !== 'classical') k.tall(city, 46, 34, 4, 4, 10, false);
    k.tall(city, 16, 44, 4, 5, 11, false);
    k.tall(city, 50, 44, 4, 3, 12, true);
    k.tall(city, 32, 50, 5, 5, 9, false);
    k.house(city, 20, 58, 3, 4, 6);
    k.house(city, 45, 58, 4, 3, 6);
  } else {
    landmark(style, 3, city);
    if (style === 'industrial') {
      k.tall(city, 16, 40, 4, 4, 14, false);
      k.tall(city, 52, 44, 3, 3, 12, true);
      k.tall(city, 36, 46, 5, 4, 12, false);
      chimney(city, 44, 40, 10);
    } else if (style === 'medieval') {
      k.tall(city, 14, 44, 4, 5, 12, false);
      k.tall(city, 34, 48, 5, 4, 10, true);
    } else {
      k.tall(city, 46, 34, 4, 4, 12, false);
      k.tall(city, 14, 44, 4, 5, 13, false);
      k.tall(city, 52, 46, 3, 3, 12, true);
      k.tall(city, 34, 48, 5, 4, 11, false);
    }
    k.house(city, 24, 56, 4, 4, 7);
    k.house(city, 46, 58, 3, 4, 6);
    k.prop(city, 14, 58);
  }
  if (walled) wallRing(city, 'front');
  return city;
}

export function buildCityStyles({ write = true } = {}) {
  const frames = [];
  const sheet = new Frame(FW * 2 * STYLES.length, FH * 4);
  STYLES.forEach((style, s) => {
    for (let t = 0; t < 4; t++)
      for (let v = 0; v < 2; v++) {
        const f = render(style, t, v === 1);
        frames.push({ id: `${style}-t${t}${v ? 'w' : ''}`, style, frame: f });
        blit(sheet, f, (s * 2 + v) * FW, t * FH);
      }
  });
  if (write) {
    writePNG(sheet, path.join(OUT, 'cities_styles.png'));
    fs.writeFileSync(
      path.join(OUT, 'cities_styles.json'),
      JSON.stringify(
        { frameW: FW, frameH: FH, tiers: 4, variants: ['open', 'walled'], styles: STYLES, drawW: 64, drawH: 64, anchorX: CX, anchorY: CY, teamKeys: TEAM_KEYS.map((c) => c.slice(0, 3)) },
        null,
        2
      ) + '\n'
    );
  }
  return frames;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const preview = process.argv.includes('--preview');
  const frames = buildCityStyles({ write: !preview });
  const civs = ['#3b67d1', '#d83c30', '#48a060'];
  const items = frames.map((f, i) => ({ label: f.id, frame: tint(f.frame, civs[Math.floor(i / 8) % civs.length]) }));
  writePNG(contactSheet(items, { cols: 8, k: 3, title: 'Epoch II city styles 64x64: rows = bronze, classical, far east, medieval, industrial, modern (tiers 0-3, open/walled)' }), path.join(ROOT, preview ? '.tmp-art/city-styles-preview.png' : 'docs/art/contact-city-styles.png'));
  console.log(preview ? 'preview → .tmp-art/city-styles-preview.png' : 'wrote cities_styles.png');
}
void lineTo;
