/**
 * Civ II–inspired city dialog pixel icons (original art).
 */
import { PNG } from 'pngjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '../public/assets/city-ui');
fs.mkdirSync(OUT, { recursive: true });

const S = 16;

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
  png.data[i + 3] = c[3] ?? 255;
}
function save(png, name) {
  fs.writeFileSync(path.join(OUT, name), PNG.sync.write(png));
  console.log('wrote', name);
}

const C = {
  o: [20, 16, 12, 255],
  wheat: [210, 180, 60, 255],
  wheatD: [150, 120, 30, 255],
  wheatHi: [240, 220, 120, 255],
  stem: [70, 110, 40, 255],
  shield: [70, 110, 170, 255],
  shieldD: [40, 70, 120, 255],
  shieldHi: [140, 170, 220, 255],
  boss: [200, 170, 50, 255],
  trade: [220, 190, 50, 255],
  tradeD: [160, 130, 30, 255],
  gold: [230, 190, 40, 255],
  goldD: [170, 130, 20, 255],
  sci: [90, 170, 220, 255],
  sciD: [40, 100, 160, 255],
  happy: [240, 200, 50, 255],
  content: [200, 200, 200, 255],
  unhappy: [200, 50, 50, 255],
  face: [230, 190, 150, 255],
  ink: [30, 24, 18, 255],
  tax: [90, 160, 70, 255],
  ent: [200, 80, 160, 255],
  surplus: [255, 240, 140, 255],
};

function paintIcon(draw) {
  const png = createPNG(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const c = draw(x, y);
    if (c) setPx(png, x, y, c);
  }
  return png;
}

// Food wheat
save(paintIcon((x, y) => {
  // stalk
  if (x === 8 && y >= 6 && y <= 14) return C.stem;
  if (x === 7 && y >= 10 && y <= 14) return C.stem;
  // head
  const dx = Math.abs(x - 8);
  if (y >= 2 && y <= 8 && dx <= 3 - Math.floor((y - 2) / 3)) {
    if (y === 2 || dx === 3 - Math.floor((y - 2) / 3)) return C.wheatD;
    return (x + y) % 2 ? C.wheatHi : C.wheat;
  }
  return null;
}), 'food.png');

save(paintIcon((x, y) => {
  const dx = Math.abs(x - 8);
  if (y >= 2 && y <= 8 && dx <= 3 - Math.floor((y - 2) / 3)) {
    return C.surplus;
  }
  if (x === 8 && y >= 6 && y <= 14) return C.stem;
  if (x === 7 && y >= 10 && y <= 14) return C.stem;
  return null;
}), 'food-surplus.png');

// Classic shield
save(paintIcon((x, y) => {
  const dx = Math.abs(x - 8);
  if (y >= 2 && y <= 13) {
    const maxW = y < 10 ? 5 : 5 - (y - 10);
    if (dx <= maxW) {
      if (dx === maxW || y === 2 || y === 13) return C.o;
      if (y <= 4) return C.boss;
      return dx < 2 ? C.shieldHi : C.shield;
    }
  }
  return null;
}), 'shield.png');

// Trade arrows / coin
save(paintIcon((x, y) => {
  // coin
  const d = (x - 8) ** 2 + (y - 8) ** 2;
  if (d <= 36 && d >= 25) return C.tradeD;
  if (d < 25) return (x + y) % 3 === 0 ? C.gold : C.trade;
  // small arrows left/right tip
  if (y === 8 && (x === 1 || x === 14)) return C.trade;
  if ((y === 7 || y === 9) && (x === 2 || x === 13)) return C.tradeD;
  return null;
}), 'trade.png');

save(paintIcon((x, y) => {
  const d = (x - 8) ** 2 + (y - 8) ** 2;
  if (d <= 36 && d >= 25) return C.goldD;
  if (d < 25) {
    if (x === 8 && y >= 5 && y <= 11) return C.goldD;
    if (y === 5 && x >= 6 && x <= 10) return C.goldD;
    return C.gold;
  }
  return null;
}), 'gold.png');

save(paintIcon((x, y) => {
  // flask / beaker
  if (x >= 6 && x <= 9 && y >= 2 && y <= 5) return C.sciD;
  if (y === 5 && x >= 5 && x <= 10) return C.o;
  if (y >= 6 && y <= 13) {
    const w = 2 + Math.floor((y - 6) / 2);
    if (Math.abs(x - 8) <= w) {
      if (Math.abs(x - 8) === w || y === 13) return C.o;
      return y > 9 ? C.sci : C.sciD;
    }
  }
  return null;
}), 'science.png');

function face(base, mouth) {
  return paintIcon((x, y) => {
    const d = (x - 8) ** 2 + (y - 8) ** 2;
    if (d > 49) return null;
    if (d > 42) return C.o;
    // eyes
    if ((x === 5 || x === 11) && y === 6) return C.ink;
    if ((x === 5 || x === 11) && y === 7) return C.ink;
    // mouth
    if (mouth(x, y)) return C.ink;
    return base;
  });
}

save(face(C.happy, (x, y) => y === 11 && x >= 5 && x <= 11 || (y === 10 && (x === 5 || x === 11))), 'happy.png');
save(face(C.content, (x, y) => y === 11 && x >= 5 && x <= 11), 'content.png');
save(face(C.unhappy, (x, y) => y === 10 && x >= 5 && x <= 11 || (y === 11 && (x === 5 || x === 11))), 'unhappy.png');

// Specialists
save(paintIcon((x, y) => {
  // taxman: green hat + gold
  if (y >= 2 && y <= 5 && x >= 5 && x <= 11) return C.tax;
  if (y === 2 && x >= 4 && x <= 12) return C.tax;
  const d = (x - 8) ** 2 + (y - 10) ** 2;
  if (d <= 25) return C.face;
  if ((x === 6 || x === 10) && y === 9) return C.ink;
  if (y === 12 && x >= 6 && x <= 10) return C.gold;
  return null;
}), 'taxman.png');

save(paintIcon((x, y) => {
  // scientist: blue head + glasses
  if (y >= 2 && y <= 4 && x >= 5 && x <= 11) return C.sciD;
  const d = (x - 8) ** 2 + (y - 10) ** 2;
  if (d <= 25) return C.face;
  if ((x === 5 || x === 6 || x === 10 || x === 11) && y === 9) return C.sci;
  if (x === 8 && y === 9) return C.sciD;
  return null;
}), 'scientist.png');

save(paintIcon((x, y) => {
  // entertainer: pink/purple
  if (y >= 2 && y <= 4 && x >= 4 && x <= 12) return C.ent;
  const d = (x - 8) ** 2 + (y - 10) ** 2;
  if (d <= 25) return C.face;
  if ((x === 6 || x === 10) && y === 9) return C.ink;
  if (y === 12 && x >= 6 && x <= 10) return C.ent;
  return null;
}), 'entertainer.png');

console.log('city-ui icons ready in', OUT);
