/**
 * Epoch II — pixel-art toolkit for hand-authored, palette-indexed ASCII sprites.
 *
 * Every sprite in the game art sheets is authored as an ASCII grid where each
 * character is a palette index (see PAL). The toolkit stamps grids into frames,
 * adds the 1px dark outline automatically, draws ground/air shadows and ship
 * water lines, and writes PNG sheets + contact sheets. 100% original art.
 *
 * Light comes from the TOP-LEFT: use the "hi" stop of a ramp on upper/left faces,
 * "mid" in the body, "dark" on lower/right faces.
 *
 * Team colour: '1' (hi) '2' (mid) '3' (dark) are RESERVED key colours. The game
 * recolours exactly these RGB values with the owning civ's colour at draw time
 * (see src/ui/assets.ts tintedSheet). Never use them for anything else.
 */
import { PNG } from 'pngjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(__dirname, '../..');
export const OUT = path.join(ROOT, 'public/assets');

const hex = (h, a = 255) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];

/** Reserved team-colour keys (default render = a neutral royal blue). */
export const TEAM_KEYS = [hex('#6f9df1'), hex('#3b67d1'), hex('#233f8f')];

/**
 * Shared palette. Ramps are hi / mid / dark (light from top-left).
 *   .  transparent        #  outline / ink (#14100C)
 *   1 2 3  TEAM colour (keyed; tinted per civ)
 *   a b c  skin            d e f  steel / metal       g h i  wood / leather
 *   j k l  linen / cloth   m n p  iron / dark cloth   q r t  gold / brass
 *   u v w  olive / khaki-green (modern army)          x y z  red
 *   A B C  horse chestnut  D E F  hull grey (naval)    G H I  glass / water blue
 *   J K L  sail white/cream M N O warm stone / elephant P Q R  tan / sand / canvas
 *   S T U  forest green     V W X  fire / flame        Y  black hair   Z  shadow (translucent)
 *   4 5 6  purple / violet  7 8 9  cyan / teal         s  pure white highlight  o  near-black fill
 */
export const PAL = {
  '#': hex('#14100c'),
  1: TEAM_KEYS[0], 2: TEAM_KEYS[1], 3: TEAM_KEYS[2],
  a: hex('#f4cfa4'), b: hex('#d9a075'), c: hex('#a86c48'),
  d: hex('#eef1f5'), e: hex('#aab3c0'), f: hex('#687282'),
  g: hex('#c08a4e'), h: hex('#8c5a2e'), i: hex('#5a3818'),
  j: hex('#f3ead2'), k: hex('#cfc09e'), l: hex('#978766'),
  m: hex('#6c6c7a'), n: hex('#45454f'), p: hex('#2a2a32'),
  q: hex('#ffe98a'), r: hex('#dcb02c'), t: hex('#8e6a14'),
  u: hex('#a3b366'), v: hex('#76853f'), w: hex('#4b5626'),
  x: hex('#f07a5c'), y: hex('#bf3528'), z: hex('#7a1c18'),
  A: hex('#cf9458'), B: hex('#9a6034'), C: hex('#62391b'),
  D: hex('#cfd5dc'), E: hex('#949fad'), F: hex('#5d6776'),
  G: hex('#c4ecff'), H: hex('#6ab4e6'), I: hex('#2c6aa8'),
  J: hex('#ffffff'), K: hex('#e7e1cf'), L: hex('#b2a88c'),
  M: hex('#bdb5a8'), N: hex('#8c8479'), O: hex('#5c564e'),
  P: hex('#e6cf94'), Q: hex('#bf9e5e'), R: hex('#846a36'),
  S: hex('#78a852'), T: hex('#4c7a34'), U: hex('#2c4a20'),
  V: hex('#fff3a8'), W: hex('#ffa632'), X: hex('#d45612'),
  Y: hex('#2a2018'),
  Z: [10, 8, 6, 90],
  4: hex('#c79ae8'), 5: hex('#8a55bd'), 6: hex('#55307c'),
  7: hex('#9ff0ea'), 8: hex('#3fb8b0'), 9: hex('#1f6f6c'),
  s: hex('#ffffff'), o: hex('#1e1a16'),
};
export const OUTLINE = PAL['#'];

export class Frame {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.d = new Uint8ClampedArray(w * h * 4);
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return [0, 0, 0, 0];
    const i = (y * this.w + x) * 4;
    return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]];
  }
  alpha(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.d[(y * this.w + x) * 4 + 3];
  }
  set(x, y, c) {
    x = Math.round(x);
    y = Math.round(y);
    if (!c || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    if (c[3] >= 255 || this.d[i + 3] === 0) {
      this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = c[3];
      return;
    }
    // alpha-over for translucent paint on an opaque pixel
    const a = c[3] / 255;
    this.d[i] = Math.round(c[0] * a + this.d[i] * (1 - a));
    this.d[i + 1] = Math.round(c[1] * a + this.d[i + 1] * (1 - a));
    this.d[i + 2] = Math.round(c[2] * a + this.d[i + 2] * (1 - a));
    this.d[i + 3] = Math.max(this.d[i + 3], c[3]);
  }
  clear(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d.fill(0, (y * this.w + x) * 4, (y * this.w + x) * 4 + 4);
  }
}

/** Parse a template-literal grid. Blank leading/trailing lines are dropped; indentation is stripped. */
export function grid(src) {
  let lines = src.split('\n');
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
  lines = lines.map((l) => l.slice(indent).replace(/\s+$/, ''));
  const w = Math.max(...lines.map((l) => l.length));
  return { w, h: lines.length, rows: lines.map((l) => l.padEnd(w, '.')) };
}

/**
 * Stamp a grid onto a frame at (ox, oy). ' ' and '.' are transparent.
 * opts.pal: extra per-sheet palette entries; opts.flip: mirror horizontally.
 */
export function stamp(frame, g, ox, oy, opts = {}) {
  const pal = opts.pal ? { ...PAL, ...opts.pal } : PAL;
  for (let y = 0; y < g.h; y++) {
    const row = g.rows[y];
    for (let x = 0; x < g.w; x++) {
      const ch = row[opts.flip ? g.w - 1 - x : x];
      if (ch === '.' || ch === ' ') continue;
      const c = pal[ch];
      if (!c) throw new Error(`Unknown palette char '${ch}' at ${x},${y}${opts.name ? ` in ${opts.name}` : ''}`);
      frame.set(ox + x, oy + y, c);
    }
  }
}

/**
 * 1px outer outline: every transparent pixel 4-adjacent to an opaque pixel (alpha 255)
 * becomes OUTLINE. Translucent pixels (shadows, glows) neither get nor cast outline.
 */
export function outline(frame, color = OUTLINE, diagonal = false) {
  const marks = [];
  for (let y = 0; y < frame.h; y++) {
    for (let x = 0; x < frame.w; x++) {
      if (frame.alpha(x, y) === 255) continue;
      const n = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      if (diagonal) n.push([1, 1], [-1, -1], [1, -1], [-1, 1]);
      if (n.some(([dx, dy]) => frame.alpha(x + dx, y + dy) === 255 && !isShadow(frame.get(x + dx, y + dy)))) marks.push([x, y]);
    }
  }
  for (const [x, y] of marks) {
    frame.clear(x, y);
    frame.set(x, y, color);
  }
}
function isShadow(c) {
  return c[3] < 255;
}

/** Filled ellipse of colour c (used for ground / air shadows, water wakes). */
export function ellipse(frame, cx, cy, rx, ry, c, onlyEmpty = true) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) {
        if (onlyEmpty && frame.alpha(x, y) !== 0) continue;
        frame.set(x, y, c);
      }
    }
  }
}

/** Bounding box of opaque pixels. */
export function bbox(frame) {
  let x0 = frame.w, y0 = frame.h, x1 = -1, y1 = -1;
  for (let y = 0; y < frame.h; y++) for (let x = 0; x < frame.w; x++) {
    if (frame.alpha(x, y) === 255) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return { x0, y0, x1, y1 };
}

/** Copy frame into sheet at (dx, dy). */
export function blit(sheet, frame, dx, dy) {
  for (let y = 0; y < frame.h; y++) for (let x = 0; x < frame.w; x++) {
    const i = (y * frame.w + x) * 4;
    if (frame.d[i + 3] === 0) continue;
    sheet.set(dx + x, dy + y, [frame.d[i], frame.d[i + 1], frame.d[i + 2], frame.d[i + 3]]);
  }
}

export function writePNG(frame, file) {
  const png = new PNG({ width: frame.w, height: frame.h, filterType: -1, colorType: 6 });
  png.data = Buffer.from(frame.d.buffer, frame.d.byteOffset, frame.d.byteLength);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // deflateLevel 9 + fixed filter => byte-for-byte deterministic output
  fs.writeFileSync(file, PNG.sync.write(png, { deflateLevel: 9, filterType: 4 }));
}

export function readPNG(file) {
  const png = PNG.sync.read(fs.readFileSync(file));
  const f = new Frame(png.width, png.height);
  f.d.set(png.data);
  return f;
}

/* ------------------------------------------------------------------ */
/* Tiny 3×5 bitmap font for contact-sheet labels (original).           */
/* ------------------------------------------------------------------ */
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
  9: '111101111001110', _: '000000000000111', '-': '000000111000000', '.': '000000000000010', ' ': '000000000000000',
  '/': '001001010100100', '(': '010100100100010', ')': '010001001001010', ':': '000010000010000', "'": '010010000000000',
  ',': '000000000010100', '×': '000101010101000', '&': '010101010101011',
};
export function text(frame, str, x, y, c = [240, 230, 200, 255], scale = 1) {
  let cx = x;
  for (const ch of String(str).toUpperCase()) {
    const glyph = FONT[ch] ?? FONT[' '];
    for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 3; gx++) {
      if (glyph[gy * 3 + gx] === '1') for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) frame.set(cx + gx * scale + sx, y + gy * scale + sy, c);
    }
    cx += 4 * scale;
  }
  return cx - x;
}
export const textWidth = (str, scale = 1) => String(str).length * 4 * scale;

/** Nearest-neighbour scale. */
export function scaleFrame(src, k) {
  const o = new Frame(src.w * k, src.h * k);
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const i = (((y / k) | 0) * src.w + ((x / k) | 0)) * 4;
    const j = (y * o.w + x) * 4;
    o.d[j] = src.d[i]; o.d[j + 1] = src.d[i + 1]; o.d[j + 2] = src.d[i + 2]; o.d[j + 3] = src.d[i + 3];
  }
  return o;
}

/** Recolour TEAM_KEYS to a civ ramp (for previews; the game does the same at runtime). */
export function tint(frame, color) {
  const base = hex(color);
  const ramp = teamRamp(base);
  const o = new Frame(frame.w, frame.h);
  o.d.set(frame.d);
  for (let i = 0; i < o.d.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      const key = TEAM_KEYS[k];
      if (o.d[i] === key[0] && o.d[i + 1] === key[1] && o.d[i + 2] === key[2] && o.d[i + 3] > 0) {
        o.d[i] = ramp[k][0]; o.d[i + 1] = ramp[k][1]; o.d[i + 2] = ramp[k][2];
        break;
      }
    }
  }
  return o;
}
/** hi / mid / dark ramp for a civ colour. Must match src/ui/assets.ts teamRamp(). */
export function teamRamp([r, g, b]) {
  const mix = (c, t, k) => c.map((v, i) => Math.round(v + (t[i] - v) * k));
  const mid = [r, g, b];
  return [mix(mid, [255, 255, 255], 0.35), mid, mix(mid, [16, 12, 20], 0.45)];
}

/**
 * Contact sheet: labelled cells on a checker background, scaled k×.
 * items: [{ label, frame }]
 */
export function contactSheet(items, { cols = 8, k = 3, title = '', bg = [44, 50, 66], tints = null } = {}) {
  const fw = Math.max(...items.map((i) => i.frame.w));
  const fh = Math.max(...items.map((i) => i.frame.h));
  const labelH = 14;
  const cellW = Math.max(fw * k, 96) + 8;
  const cellH = fh * k + labelH + 8;
  const rows = Math.ceil(items.length / cols);
  const titleH = title ? 22 : 4;
  const sheet = new Frame(cellW * cols + 8, cellH * rows + titleH + 4);
  for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) sheet.set(x, y, [...bg, 255]);
  if (title) text(sheet, title, 8, 6, [236, 208, 120, 255], 2);
  items.forEach((it, n) => {
    const cx = 4 + (n % cols) * cellW;
    const cy = titleH + ((n / cols) | 0) * cellH;
    const ox = cx + ((cellW - fw * k) >> 1);
    // checker
    for (let y = 0; y < fh * k; y++) for (let x = 0; x < fw * k; x++) {
      const on = (((x / (4 * k)) | 0) + ((y / (4 * k)) | 0)) & 1;
      sheet.set(ox + x, cy + y, on ? [96, 104, 88, 255] : [110, 120, 100, 255]);
    }
    const f = scaleFrame(it.frame, k);
    blit(sheet, f, ox, cy);
    const ls = textWidth(it.label, 2) <= cellW - 4 ? 2 : 1;
    const lw = textWidth(it.label, ls);
    text(sheet, it.label, cx + Math.max(0, (cellW - lw) >> 1), cy + fh * k + 3, [240, 232, 210, 255], ls);
  });
  return sheet;
}

/** Nearest-neighbour resample to an arbitrary size (game-zoom previews). */
export function resample(src, w, h) {
  const o = new Frame(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (Math.min(src.h - 1, Math.floor((y * src.h) / h)) * src.w + Math.min(src.w - 1, Math.floor((x * src.w) / w))) * 4;
    const j = (y * w + x) * 4;
    o.d[j] = src.d[i]; o.d[j + 1] = src.d[i + 1]; o.d[j + 2] = src.d[i + 2]; o.d[j + 3] = src.d[i + 3];
  }
  return o;
}

/**
 * "Game zoom" strip: each frame resampled to `px` device pixels on an iso grass
 * diamond, several civ tints side by side — the size a player actually sees.
 */
export function gameZoomSheet(items, { px = 96, cols = 10, civs = ['#3b67d1', '#d83c30', '#e8d838', '#48a060'], ground = [74, 124, 52] } = {}) {
  // px = device pixels of one 48-px frame (96 = 1 native px per CSS px at DPR 2). Tile is 64×32 CSS.
  const k = px / 48;
  const tw = 64 * k, th = 32 * k;
  const cellW = Math.max(px, tw) + 12, cellH = Math.round(40 * k + th / 2 + 22);
  const perRow = cols;
  const rows = Math.ceil(items.length / perRow);
  const sheet = new Frame(cellW * perRow + 8, cellH * rows + 8);
  for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) sheet.set(x, y, [30, 34, 46, 255]);
  items.forEach((it, n) => {
    const cx = 4 + (n % perRow) * cellW + cellW / 2;
    const cy = 4 + ((n / perRow) | 0) * cellH + 40 * k; // tile centre
    for (let y = -th / 2; y < th / 2; y++) for (let x = -tw / 2; x < tw / 2; x++) {
      if (Math.abs(x + 0.5) / (tw / 2) + Math.abs(y + 0.5) / (th / 2) <= 1) sheet.set(Math.round(cx + x), Math.round(cy + y), [...(it.ground ?? ground), 255]);
    }
    const f = resample(tint(it.frame, civs[n % civs.length]), px, px);
    // frame row 44 (feet) lands 4 CSS px below the tile centre
    blit(sheet, f, Math.round(cx - px / 2), Math.round(cy + 4 * k - 44 * k));
    const lw = textWidth(it.label);
    text(sheet, it.label.slice(0, Math.floor(cellW / 4)), Math.round(cx - Math.min(lw, cellW) / 2), Math.round(cy + th / 2 + 12), [230, 225, 205, 255]);
  });
  return sheet;
}
