/**
 * The Palace hall (Throne Room successor, DIRECTION.md §7.2 / task 34). 100% original art.
 *
 * One stately hall, 192×112, built from six stacked layers — walls, windows, hangings,
 * floor, throne, pillars — each in four tiers (0 = the humble hall every ruler starts
 * with, 3 = the finest). Every layer is a full-canvas transparent frame so the game
 * composes the hall by drawing the chosen tier of each area in order.
 * Light falls from the windows (top-left key light, warm).
 */
import { Frame, PAL, outline } from '../lib.mjs';

export const PW = 192;
export const PH = 112;
export const HORIZON = 74; // floor starts here
export const AREA_ORDER = ['walls', 'windows', 'hangings', 'floor', 'throne', 'pillars'];

const hex = (h, a = 255) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];
const P = (ch) => PAL[ch];
const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)).concat([a[3] ?? 255]);

function rect(f, x, y, w, h, c) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) f.set(x + i, y + j, typeof c === 'function' ? c(i, j, w, h) : c);
}
function hl(f, x0, x1, y, c) { for (let x = x0; x <= x1; x++) f.set(x, y, c); }
function vl(f, x, y0, y1, c) { for (let y = y0; y <= y1; y++) f.set(x, y, c); }
/** Deterministic hash noise 0..1. */
function n2(x, y, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** Arch-topped opening (x, y top of the arch, w, h). fn(i, j, inside) paints. */
function arch(f, x, y, w, h, c) {
  const r = w / 2;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dy = j - r;
    if (dy < 0) {
      const dx = i + 0.5 - r;
      if (dx * dx + (dy + 0.5) * (dy + 0.5) > r * r) continue;
    }
    f.set(x + i, y + j, typeof c === 'function' ? c(i, j, w, h) : c);
  }
}
function archRing(f, x, y, w, h, c) {
  // one-pixel border around an arch shape
  const inside = (i, j) => {
    if (i < 0 || j < 0 || i >= w || j >= h) return false;
    const r = w / 2, dy = j - r;
    if (dy < 0) { const dx = i + 0.5 - r; return dx * dx + (dy + 0.5) * (dy + 0.5) <= r * r; }
    return true;
  };
  for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) {
    if (inside(i, j)) continue;
    if (inside(i + 1, j) || inside(i - 1, j) || inside(i, j + 1) || inside(i, j - 1)) f.set(x + i, y + j, c);
  }
}

/* ------------------------------------------------------------------ */
/* Walls (back wall, y 0 .. HORIZON)                                   */
/* ------------------------------------------------------------------ */

function walls(tier) {
  const f = new Frame(PW, PH);
  const H = HORIZON;
  if (tier === 0) {
    // Mud brick: warm ochre courses, uneven joints, a soot band under the roof.
    const base = hex('#9a6c44'), lite = hex('#b4845a'), dark = hex('#7c5434'), joint = hex('#5e3f26');
    rect(f, 0, 0, PW, H, base);
    for (let row = 0; row * 7 < H; row++) {
      const y = row * 7;
      hl(f, 0, PW - 1, y, joint);
      const off = (row % 2) * 7 + Math.floor(n2(row, 1) * 4);
      for (let x = -off; x < PW; x += 14 + Math.floor(n2(row, x) * 3)) {
        vl(f, x, y, y + 6, joint);
        const t = n2(x, row, 3);
        rect(f, x + 1, y + 1, 12, 1, t > 0.5 ? lite : base);
        if (t < 0.3) rect(f, x + 2, y + 4, 5, 1, dark);
      }
    }
    // roof beams and soot
    rect(f, 0, 0, PW, 6, hex('#3a2616'));
    for (let x = 6; x < PW; x += 24) rect(f, x, 0, 6, 9, hex('#5a3818'));
    for (let y = 6; y < 16; y++) for (let x = 0; x < PW; x++) if (n2(x, y, 9) < (16 - y) / 16) f.set(x, y, [30, 20, 12, 70]);
    rect(f, 0, H - 3, PW, 3, hex('#5e3f26'));
    return f;
  }
  if (tier === 1) {
    // Dressed stone: grey-buff ashlar blocks, bevel light top-left.
    const base = hex('#a39a88'), lite = hex('#c2b9a4'), dark = hex('#7c7464'), joint = hex('#595246');
    rect(f, 0, 0, PW, H, base);
    for (let row = 0; row * 10 < H; row++) {
      const y = row * 10;
      const off = (row % 2) * 12;
      for (let x = -off; x < PW; x += 24) {
        rect(f, x, y, 24, 10, (i, j) => (i === 0 || j === 0 ? joint : j === 1 || i === 1 ? lite : i === 23 || j === 9 ? dark : n2(x + i, y + j, 5) < 0.06 ? dark : base));
      }
    }
    // cornice
    rect(f, 0, 0, PW, 5, hex('#6a6254'));
    hl(f, 0, PW - 1, 5, lite);
    hl(f, 0, PW - 1, 6, dark);
    rect(f, 0, H - 4, PW, 4, hex('#6a6254'));
    hl(f, 0, PW - 1, H - 4, lite);
    return f;
  }
  if (tier === 2) {
    // Painted plaster: warm cream wall, dado of ochre, a red-and-lapis meander frieze.
    const top = hex('#efe0bd'), bot = hex('#d9c498');
    for (let y = 0; y < H; y++) rect(f, 0, y, PW, 1, mix(top, bot, y / H));
    // frieze band
    rect(f, 0, 6, PW, 10, hex('#8e2419'));
    hl(f, 0, PW - 1, 6, P('r')); hl(f, 0, PW - 1, 15, P('r'));
    for (let x = 0; x < PW; x += 8) {
      // meander (Greek key) in lapis on madder
      const k = hex('#2d5c9e');
      hl(f, x, x + 5, 8, k); vl(f, x + 5, 8, 13, k); hl(f, x + 2, x + 5, 13, k); vl(f, x + 2, 10, 13, k); hl(f, x + 2, x + 3, 10, k);
    }
    rect(f, 0, 0, PW, 6, hex('#6e4a2a'));
    // dado
    rect(f, 0, H - 16, PW, 16, hex('#b48a4a'));
    hl(f, 0, PW - 1, H - 16, P('q'));
    hl(f, 0, PW - 1, H - 15, hex('#8e6a2a'));
    for (let x = 4; x < PW; x += 20) rect(f, x, H - 12, 14, 8, (i, j) => (i === 0 || j === 0 ? hex('#8e6a2a') : i === 13 || j === 7 ? hex('#d6ae62') : hex('#a67c3e')));
    // painted garlands between panels
    for (let x = 12; x < PW; x += 40) for (let i = 0; i < 20; i++) f.set(x + i, 20 + Math.round(Math.sin((i / 19) * Math.PI) * 4), P('T'));
    return f;
  }
  // tier 3: gilded panels on deep oxblood lacquer, gold cornice with dentils.
  const deep = hex('#5a1a18'), mid = hex('#74241f'), gold = P('r'), goldHi = P('q'), goldDk = P('t');
  for (let y = 0; y < H; y++) rect(f, 0, y, PW, 1, mix(deep, mid, Math.min(1, y / 50)));
  for (let x = 2; x < PW; x += 30) {
    // tall panel
    rect(f, x, 20, 26, H - 30, (i, j, w, h) => (i === 0 || j === 0 ? goldHi : i === w - 1 || j === h - 1 ? goldDk : i === 2 || j === 2 || i === w - 3 || j === h - 3 ? gold : null));
    // damask diamonds inside
    for (let j = 6; j < H - 36; j += 8) for (let i = 6; i < 22; i += 8) {
      f.set(x + i, 20 + j, [214, 150, 60, 120]); f.set(x + i - 1, 21 + j, [214, 150, 60, 90]); f.set(x + i + 1, 21 + j, [214, 150, 60, 90]); f.set(x + i, 22 + j, [214, 150, 60, 120]);
    }
  }
  rect(f, 0, 0, PW, 8, goldDk);
  hl(f, 0, PW - 1, 7, goldHi);
  rect(f, 0, 8, PW, 5, gold);
  for (let x = 0; x < PW; x += 4) rect(f, x, 13, 2, 3, goldDk);
  hl(f, 0, PW - 1, 8, goldHi);
  rect(f, 0, H - 6, PW, 6, goldDk);
  hl(f, 0, PW - 1, H - 6, goldHi);
  return f;
}

/* ------------------------------------------------------------------ */
/* Windows (in the back wall) + light shafts onto the floor            */
/* ------------------------------------------------------------------ */

const SKY_TOP = hex('#8fc4ec'), SKY_BOT = hex('#f6e2a8');
function sky(j, h) { return mix(SKY_TOP, SKY_BOT, Math.min(1, j / Math.max(1, h))); }
function shaft(f, x0, w, from, to, strength = 50) {
  // A soft slanted beam of light (key light from the upper left) falling to the floor.
  for (let y = from; y < to; y++) {
    const t = (y - from) / (to - from);
    const sx = Math.round(x0 + t * 14);
    for (let i = 0; i < w + Math.round(t * 6); i++) {
      const edge = Math.min(i, w + t * 6 - i) / 3;
      const a = Math.round(strength * Math.min(1, edge) * (1 - t * 0.35));
      if (a > 0) f.set(sx + i, y, [255, 236, 170, a]);
    }
  }
}
const WIN_X = [34, 146];

function windows(tier) {
  const f = new Frame(PW, PH);
  const frame = tier >= 3 ? P('r') : tier === 2 ? hex('#8e6a2a') : hex('#4a3a2a');
  if (tier === 0) {
    for (const x of WIN_X) {
      rect(f, x + 4, 26, 3, 16, (i, j) => sky(j, 16));
      archRing(f, x + 4, 26, 3, 16, hex('#3a2616'));
      shaft(f, x + 2, 3, 42, 100, 26);
    }
    return f;
  }
  if (tier === 1) {
    for (const x of WIN_X) {
      arch(f, x, 22, 12, 26, (i, j) => (i === 6 || j === 14 ? hex('#4a3a2a') : sky(j, 26)));
      archRing(f, x, 22, 12, 26, frame);
      hl(f, x - 2, x + 13, 48, hex('#7c7464'));
      hl(f, x - 2, x + 13, 49, hex('#595246'));
      shaft(f, x - 2, 10, 50, 108, 38);
    }
    return f;
  }
  if (tier === 2) {
    for (const x of WIN_X) {
      for (const dx of [-2, 8]) {
        arch(f, x + dx, 18, 8, 32, (i, j) => (j % 8 === 7 ? hex('#6a4a1a') : sky(j, 32)));
        archRing(f, x + dx, 18, 8, 32, frame);
      }
      // oculus above the pair
      arch(f, x + 3, 9, 6, 6, P('G'));
      archRing(f, x + 3, 9, 6, 6, frame);
      hl(f, x - 4, x + 17, 51, P('q'));
      hl(f, x - 4, x + 17, 52, hex('#8e6a2a'));
      shaft(f, x - 4, 18, 53, 110, 44);
    }
    return f;
  }
  // tier 3: tall arched windows with leaded glass plus a central rose window
  const glass = [hex('#c43a3a'), hex('#2d5c9e'), hex('#e8b830'), hex('#3a8a4a'), hex('#8a55bd')];
  for (const x of WIN_X) {
    arch(f, x - 2, 14, 16, 40, (i, j) => {
      if (i === 7 || i === 8 || j % 10 === 9) return P('t');
      const g = glass[Math.floor(n2(Math.floor(i / 4), Math.floor(j / 5), 11) * glass.length)];
      return (i + j) % 7 === 0 ? mix(g, [255, 255, 255, 255], 0.4) : g;
    });
    archRing(f, x - 2, 14, 16, 40, P('q'));
    archRing(f, x - 3, 13, 18, 42, P('t'));
    hl(f, x - 6, x + 17, 55, P('q'));
    hl(f, x - 6, x + 17, 56, P('t'));
    // coloured light
    for (let y = 57; y < 110; y++) {
      const t = (y - 57) / 53;
      const sx = Math.round(x - 6 + t * 16);
      for (let i = 0; i < 20 + t * 8; i++) {
        const g = glass[(Math.floor(i / 5) + 2) % glass.length];
        const edge = Math.min(i, 20 + t * 8 - i) / 3;
        const a = Math.round(40 * Math.min(1, edge) * (1 - t * 0.4));
        if (a > 0) f.set(sx + i, y, [Math.round((g[0] + 255) / 2), Math.round((g[1] + 255) / 2), Math.round((g[2] + 255) / 2), a]);
      }
    }
  }
  // rose window centred above the throne
  const cx = 95.5, cy = 22.5, R = 13;
  for (let y = Math.floor(cy - R - 2); y <= cy + R + 2; y++) for (let x = Math.floor(cx - R - 2); x <= cx + R + 2; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    const a = Math.atan2(y + 0.5 - cy, x + 0.5 - cx);
    if (d <= R + 2 && d > R) f.set(x, y, d > R + 1 ? P('t') : P('q'));
    else if (d <= R) {
      const petal = Math.floor(((a + Math.PI) / (2 * Math.PI)) * 12);
      if (d < 3) f.set(x, y, P('q'));
      else if (Math.abs(((a + Math.PI) / (2 * Math.PI)) * 12 - petal - 0.5) > 0.42 || Math.abs(d - 7) < 0.6) f.set(x, y, P('t'));
      else f.set(x, y, glass[(petal + (d > 7 ? 1 : 0)) % glass.length]);
    }
  }
  return f;
}

/* ------------------------------------------------------------------ */
/* Hangings (flanking the throne)                                      */
/* ------------------------------------------------------------------ */

const HANG_X = [64, 116];
function hangings(tier) {
  const f = new Frame(PW, PH);
  for (const x of HANG_X) {
    if (tier === 0) {
      // bare iron hooks and a rope
      rect(f, x + 2, 16, 8, 1, P('n'));
      f.set(x + 2, 17, P('n')); f.set(x + 9, 17, P('n'));
      vl(f, x + 5, 17, 22, hex('#8c5a2e'));
      continue;
    }
    const w = tier === 1 ? 12 : tier === 2 ? 14 : 16;
    const h = tier === 1 ? 34 : tier === 2 ? 42 : 48;
    const x0 = x + 6 - w / 2;
    const cloth = tier === 1 ? [P('j'), P('k'), P('l')] : tier === 2 ? [hex('#c0443a'), hex('#8e2419'), hex('#5e1610')] : [hex('#6a3fb0'), hex('#4b2a86'), hex('#2e1858')];
    // rod
    rect(f, x0 - 2, 14, w + 4, 2, tier >= 3 ? P('r') : P('h'));
    f.set(x0 - 3, 14, tier >= 3 ? P('q') : P('g')); f.set(x0 + w + 2, 14, tier >= 3 ? P('q') : P('g'));
    // cloth with folds and a swallowtail / pointed hem
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const hemDepth = tier === 1 ? Math.abs(i - (w - 1) / 2) * 0.5 : tier === 2 ? 0 : 4 - Math.abs(i - (w - 1) / 2) * 0.55;
      if (tier === 3 && j > h - 5 && Math.abs(i - (w - 1) / 2) < (j - (h - 5)) * 1.1) continue; // swallowtail cut
      if (j > h - 1 - (tier === 1 ? Math.floor(hemDepth) : 0) && tier === 1) continue;
      const fold = i % 4 === 3 ? 2 : i % 4 === 0 ? 0 : 1;
      f.set(x0 + i, 16 + j, cloth[fold]);
    }
    if (tier >= 2) {
      // gold border + emblem
      const b = P('r');
      for (let j = 0; j < h - (tier === 3 ? 5 : 0); j++) { f.set(x0, 16 + j, b); f.set(x0 + w - 1, 16 + j, b); }
      hl(f, x0, x0 + w - 1, 16, b);
      if (tier === 2) {
        hl(f, x0, x0 + w - 1, 16 + h - 1, b);
        for (let i = 1; i < w - 1; i += 2) f.set(x0 + i, 16 + h, P('r'));
        // woven motif: a tree of life
        const cx = x0 + Math.floor(w / 2);
        vl(f, cx, 30, 48, P('q'));
        for (let k = 0; k < 4; k++) { f.set(cx - 2 - (k % 2), 33 + k * 4, P('S')); f.set(cx + 2 + (k % 2), 33 + k * 4, P('S')); f.set(cx - 1, 34 + k * 4, P('S')); f.set(cx + 1, 34 + k * 4, P('S')); }
      } else {
        // crown emblem
        const cx = x0 + Math.floor(w / 2);
        rect(f, cx - 4, 34, 9, 4, P('r'));
        hl(f, cx - 4, cx + 4, 34, P('q'));
        for (const dx of [-4, 0, 4]) { f.set(cx + dx, 32, P('q')); f.set(cx + dx, 33, P('r')); }
        f.set(cx, 36, hex('#c43a3a'));
        // tassels
        f.set(x0 - 1, 16 + h - 6, P('q')); f.set(x0 + w, 16 + h - 6, P('q'));
      }
    }
  }
  return f;
}

/* ------------------------------------------------------------------ */
/* Floor (HORIZON .. PH), perspective toward the throne                */
/* ------------------------------------------------------------------ */

const VP = { x: 96, y: 30 }; // vanishing point for floor lines
function floorLine(x, y) {
  // x position at row y of the line that passes through (x, PH) toward VP
  return VP.x + ((x - VP.x) * (y - VP.y)) / (PH - VP.y);
}
function floor(tier) {
  const f = new Frame(PW, PH);
  const H0 = HORIZON;
  for (let y = H0; y < PH; y++) {
    const depth = (y - H0) / (PH - H0); // 0 far, 1 near
    for (let x = 0; x < PW; x++) {
      // perspective coordinates: u across (tile columns), v along (rows)
      const u = VP.x + ((x - VP.x) * (PH - VP.y)) / (y - VP.y);
      const v = Math.log(y - VP.y) * 14;
      let c;
      if (tier === 0) {
        const nn = n2(x, y, 21);
        c = mix(hex('#6e4c30'), hex('#8c6440'), depth * 0.6 + nn * 0.25);
        if (nn < 0.05) c = hex('#5a3c24');
      } else if (tier === 1) {
        const cu = Math.floor(u / 22 + (Math.floor(v) % 2) * 0.5), cv = Math.floor(v);
        const edgeU = Math.abs(u / 22 + (Math.floor(v) % 2) * 0.5 - Math.round(u / 22 + (Math.floor(v) % 2) * 0.5)) < 0.03;
        const edgeV = v - Math.floor(v) < 0.09;
        const shade = n2(cu, cv, 4) * 0.18;
        c = edgeU || edgeV ? hex('#5a544a') : mix(hex('#8a8476'), hex('#aaa290'), depth * 0.4 + shade);
      } else if (tier === 2) {
        const cu = Math.floor(u / 16), cv = Math.floor(v * 1.2);
        const dark = (cu + cv) % 2 === 0;
        c = dark ? mix(hex('#2c2a30'), hex('#403c44'), depth * 0.5) : mix(hex('#d8d2c4'), hex('#f0ebe0'), depth * 0.5);
        if (!dark && n2(x, y, 6) < 0.04) c = hex('#b8b0a0');
      } else {
        // mosaic: ochre/terracotta tesserae with a lapis border meander
        // warm tesserae laid in a diamond lattice, with a faint grain
        const cu = u / 12, cv = v * 1.1;
        const dia = (Math.abs((cu % 1 + 1) % 1 - 0.5) + Math.abs((cv % 1 + 1) % 1 - 0.5));
        const pal = [hex('#d2aa66'), hex('#c4955a'), hex('#b07a46')];
        c = dia < 0.18 ? hex('#8e3a2a') : dia < 0.3 ? pal[2] : dia > 0.85 ? pal[0] : pal[1];
        if (n2(x, y, 8) < 0.08) c = mix(c, [255, 240, 200, 255], 0.2);
        c = mix(c, [255, 230, 170, 255], depth * 0.15);
        const band = Math.abs(u - VP.x);
        if (band > 70 && band < 76) c = hex('#2d5c9e');
        if (band > 76 && band < 78) c = P('q');
      }
      // near-floor gets a touch lighter, far gets the wall's shadow
      if (depth < 0.12) c = mix(c, [20, 14, 8, 255], 0.35 - depth * 2.5);
      f.set(x, y, c);
    }
  }
  if (tier === 3) {
    // crimson runner with gold edges leading to the throne
    for (let y = H0 + 4; y < PH; y++) {
      const l = Math.round(floorLine(80, y)), r = Math.round(floorLine(112, y));
      for (let x = l; x <= r; x++) f.set(x, y, x === l || x === r ? P('r') : x === l + 1 || x === r - 1 ? P('t') : (y + x) % 9 === 0 ? hex('#a8342c') : hex('#8e2419'));
    }
  }
  // the wall/floor seam
  hl(f, 0, PW - 1, H0, [20, 14, 8, 200]);
  return f;
}

/* ------------------------------------------------------------------ */
/* Throne (centre, on the floor)                                        */
/* ------------------------------------------------------------------ */

function throne(tier) {
  const f = new Frame(PW, PH);
  const cx = 96;
  const base = 94; // floor contact
  const shadow = (w) => { for (let i = -w; i <= w; i++) for (let j = 0; j < 3; j++) if (Math.abs(i) / w + j / 3 < 1) f.set(cx + i, base + j, [10, 8, 6, 80]); };
  if (tier === 0) {
    shadow(9);
    // oak stool with a fleece
    rect(f, cx - 7, base - 10, 14, 3, P('g'));
    hl(f, cx - 7, cx + 6, base - 10, hex('#d8a468'));
    rect(f, cx - 6, base - 7, 2, 7, P('h')); rect(f, cx + 4, base - 7, 2, 7, P('i'));
    rect(f, cx - 5, base - 13, 10, 3, P('j'));
    hl(f, cx - 5, cx + 4, base - 11, P('k'));
    outline(f); return f;
  }
  if (tier === 1) {
    shadow(12);
    // carved chair: high back with finials, cushion
    rect(f, cx - 9, base - 34, 18, 22, (i, j) => (i === 0 || j === 0 ? P('g') : i === 17 ? P('i') : (i === 4 || i === 13) && j > 3 ? P('i') : P('h')));
    for (const x of [cx - 9, cx + 8]) { rect(f, x, base - 38, 2, 4, P('g')); f.set(x, base - 39, P('q')); }
    rect(f, cx - 5, base - 30, 10, 12, P('i'));
    rect(f, cx - 4, base - 29, 8, 10, hex('#2d5c9e'));
    rect(f, cx - 11, base - 14, 22, 4, P('g'));
    hl(f, cx - 11, cx + 10, base - 14, hex('#d8a468'));
    rect(f, cx - 9, base - 17, 18, 3, hex('#3b67d1'));
    for (const x of [cx - 11, cx + 9]) rect(f, x, base - 10, 2, 10, P('h'));
    outline(f); return f;
  }
  if (tier === 2) {
    // stone throne on a two-step dais
    const dais = new Frame(PW, PH);
    rect(dais, cx - 26, base - 4, 52, 5, (i, j) => (j === 0 ? P('d') : i === 51 ? P('f') : P('e')));
    rect(dais, cx - 18, base - 9, 36, 5, (i, j) => (j === 0 ? P('d') : i === 35 ? P('f') : P('e')));
    const t = new Frame(PW, PH);
    rect(t, cx - 10, base - 42, 20, 32, (i, j) => (i === 0 || j === 0 ? P('K') : i === 19 ? P('N') : P('M')));
    arch(t, cx - 10, base - 50, 20, 10, P('M'));
    arch(t, cx - 6, base - 44, 12, 24, hex('#8e2419'));
    rect(t, cx - 13, base - 18, 26, 4, P('K'));
    for (const x of [cx - 14, cx + 11]) { rect(t, x, base - 26, 3, 14, P('M')); rect(t, x - 1, base - 28, 5, 2, P('K')); }
    rect(t, cx - 9, base - 21, 18, 3, hex('#c0443a'));
    rect(t, cx - 11, base - 14, 22, 5, (i) => (i === 21 ? P('N') : P('M')));
    outline(dais); outline(t);
    const out = new Frame(PW, PH);
    for (let i = -30; i <= 30; i++) for (let j = 0; j < 3; j++) if (Math.abs(i) / 30 + j / 3 < 1) out.set(cx + i, base + 1 + j, [10, 8, 6, 80]);
    blitOver(out, dais); blitOver(out, t);
    return out;
  }
  // tier 3: golden throne under a crimson canopy on a three-step marble dais
  const out = new Frame(PW, PH);
  const canopy = new Frame(PW, PH);
  // canopy posts
  for (const x of [cx - 24, cx + 22]) rect(canopy, x, base - 62, 3, 54, (i) => (i === 0 ? P('q') : i === 2 ? P('t') : P('r')));
  // valance
  rect(canopy, cx - 27, base - 66, 55, 7, (i, j) => (j === 0 ? P('q') : j === 6 ? P('t') : P('r')));
  for (let i = 0; i < 53; i += 4) arch(canopy, cx - 26 + i, base - 60, 4, 3, hex('#8e2419'));
  // curtains
  for (const [x0, dir] of [[cx - 21, 1], [cx + 11, -1]]) {
    for (let j = 0; j < 40; j++) {
      const w = Math.max(3, 10 - Math.floor(j / 5) * (j > 20 ? 1 : 0));
      for (let i = 0; i < w; i++) {
        const xx = dir > 0 ? x0 + i : x0 + 10 - i;
        canopy.set(xx, base - 59 + j, i % 3 === 2 ? hex('#5e1610') : i % 3 === 0 ? hex('#c0443a') : hex('#8e2419'));
      }
    }
    // tie-back
    rect(canopy, dir > 0 ? x0 : x0 + 6, base - 38, 4, 2, P('q'));
  }
  const dais = new Frame(PW, PH);
  for (let s = 0; s < 3; s++) {
    const w = 60 - s * 12;
    rect(dais, cx - w / 2, base - 4 - s * 4, w, 5, (i, j) => (j === 0 ? P('s') : i === w - 1 ? P('E') : P('D')));
  }
  const t = new Frame(PW, PH);
  arch(t, cx - 11, base - 54, 22, 42, (i, j) => (i === 0 || j < 2 ? P('q') : i === 21 ? P('t') : P('r')));
  arch(t, cx - 7, base - 48, 14, 30, hex('#6a3fb0'));
  for (let j = 0; j < 28; j += 4) for (let i = 1; i < 13; i += 4) t.set(cx - 7 + i + ((j / 4) % 2) * 2, base - 44 + j, P('q'));
  // sun disc crest
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y <= 16) t.set(cx + x, base - 58 + y, x * x + y * y <= 4 ? P('V') : P('q'));
  for (const [dx, dy] of [[0, -6], [0, 6], [-6, 0], [6, 0], [-4, -4], [4, -4]]) t.set(cx + dx, base - 58 + dy, P('q'));
  rect(t, cx - 14, base - 22, 28, 4, (i) => (i === 27 ? P('t') : P('q')));
  rect(t, cx - 11, base - 25, 22, 3, hex('#8a55bd'));
  for (const x of [cx - 16, cx + 13]) { rect(t, x, base - 30, 3, 14, (i) => (i === 2 ? P('t') : P('r'))); rect(t, x - 1, base - 32, 5, 2, P('q')); t.set(x + 1, base - 33, P('V')); }
  rect(t, cx - 12, base - 18, 24, 6, (i) => (i === 23 ? P('t') : P('r')));
  for (const x of [cx - 12, cx + 9]) rect(t, x, base - 12, 3, 4, P('t'));
  outline(canopy); outline(dais); outline(t);
  for (let i = -34; i <= 34; i++) for (let j = 0; j < 3; j++) if (Math.abs(i) / 34 + j / 3 < 1) out.set(cx + i, base + 1 + j, [10, 8, 6, 80]);
  // gold glow behind the throne
  for (let y = base - 70; y < base; y++) for (let x = cx - 30; x < cx + 30; x++) {
    const d = Math.hypot((x - cx) / 30, (y - (base - 36)) / 36);
    if (d < 1) out.set(x, y, [255, 214, 120, Math.round(40 * (1 - d))]);
  }
  blitOver(out, canopy); blitOver(out, dais); blitOver(out, t);
  return out;
}

function blitOver(dst, src) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const i = (y * src.w + x) * 4;
    if (src.d[i + 3] === 0) continue;
    dst.set(x, y, [src.d[i], src.d[i + 1], src.d[i + 2], src.d[i + 3]]);
  }
}

/* ------------------------------------------------------------------ */
/* Pillars (foreground frame of the hall)                              */
/* ------------------------------------------------------------------ */

function pillarAt(f, x, w, top, bottom, tier) {
  let ramp, capital, basec;
  if (tier === 0) {
    ramp = [P('g'), P('h'), P('i')];
    capital = [P('h'), P('i')];
    basec = [P('i'), P('i')];
  } else if (tier === 1) {
    ramp = [P('M'), P('N'), P('O')];
    capital = [P('M'), P('O')];
    basec = [P('N'), P('O')];
  } else if (tier === 2) {
    ramp = [P('J'), P('K'), P('L')];
    capital = [P('K'), P('L')];
    basec = [P('K'), P('L')];
  } else {
    ramp = [hex('#e7d6c6'), hex('#c9a898'), hex('#8e6a5e')];
    capital = [P('q'), P('t')];
    basec = [P('r'), P('t')];
  }
  const shaftTop = top + (tier === 0 ? 0 : 6), shaftBot = bottom - (tier === 0 ? 0 : 6);
  for (let y = shaftTop; y < shaftBot; y++) for (let i = 0; i < w; i++) {
    const t = i / (w - 1);
    let c = t < 0.28 ? ramp[0] : t > 0.72 ? ramp[2] : ramp[1];
    if (tier === 0 && n2(x + i, y, 2) < 0.07) c = ramp[2];
    if (tier >= 2 && i % 3 === 2 && i > 0 && i < w - 1) c = mix(c, [0, 0, 0, 255], 0.15); // fluting
    f.set(x + i, y, c);
  }
  if (tier === 0) {
    // a lashed crossbeam
    rect(f, x - 1, top + 12, w + 2, 2, P('i'));
    return;
  }
  // capital
  rect(f, x - 3, shaftTop - 6, w + 6, 6, (i, j, ww) => (j === 0 ? capital[0] : i === ww - 1 || j === 5 ? capital[1] : tier >= 3 && (i + j) % 4 === 0 ? P('q') : capital[0]));
  if (tier >= 2) { f.set(x - 3, shaftTop - 3, capital[1]); f.set(x + w + 2, shaftTop - 3, capital[1]); }
  // base
  rect(f, x - 3, shaftBot, w + 6, 6, (i, j, ww) => (j === 0 ? basec[0] : i === ww - 1 ? basec[1] : basec[0]));
  if (tier === 3) for (let y = shaftTop; y < shaftBot; y += 10) hl(f, x, x + w - 1, y, P('r'));
}

function pillars(tier) {
  const f = new Frame(PW, PH);
  // mid pair (behind the throne line, standing on the floor) and a big front pair framing the hall
  pillarAt(f, 22, 8, 0, 80, tier);
  pillarAt(f, PW - 30, 8, 0, 80, tier);
  pillarAt(f, 0, 12, 0, PH, tier);
  pillarAt(f, PW - 12, 12, 0, PH, tier);
  if (tier >= 1) {
    // architrave across the top
    const c = tier === 3 ? [P('q'), P('r'), P('t')] : tier === 2 ? [P('J'), P('K'), P('L')] : [P('M'), P('N'), P('O')];
    rect(f, 0, 0, PW, 4, (i, j) => (j === 0 ? c[0] : j === 3 ? c[2] : c[1]));
  } else {
    rect(f, 0, 0, PW, 3, P('i'));
  }
  outline(f);
  return f;
}

const PAINT = { walls, windows, hangings, floor, throne, pillars };

/** Every layer: [{ area, tier, frame }] in AREA_ORDER × tiers 0..3. */
export function palaceLayers() {
  const out = [];
  for (const area of AREA_ORDER) for (let tier = 0; tier <= 3; tier++) out.push({ area, tier, frame: PAINT[area](tier) });
  return out;
}

/** Compose a hall from a tiers map (for previews / contact sheets). */
export function composeHall(tiers) {
  const layers = palaceLayers();
  const out = new Frame(PW, PH);
  for (const area of AREA_ORDER) {
    const l = layers.find((x) => x.area === area && x.tier === (tiers[area] ?? 0));
    blitOver(out, l.frame);
  }
  return out;
}
