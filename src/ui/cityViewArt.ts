/**
 * City View art (A4 CSC-16 / PRES-09): paints a CityViewLayout as a small isometric pixel
 * diorama — a slab of land with the town on it — straight into an RGBA buffer. Everything is
 * procedural (iso prisms, roofs, domes, statues; no copied art) and styled by the city's
 * era/culture (src/game/cityStyle.ts): Bronze Age mud brick and ziggurats, Classical marble
 * and terracotta, Far East plaster and flared tile roofs, Medieval timber and spires,
 * Industrial brick and chimneys, Modern concrete and glass.
 *
 * Pure (no DOM): src/ui/cityView.ts puts the buffer on a <canvas>; the tsx check and the
 * preview script can call it directly. `owner` maps each pixel to the building drawn there,
 * so hover / tap names exactly the building under the pointer.
 */
import type { CityStyle } from '../game/cityStyle';
import { CV_C, type CityViewLayout, type CvObject, type Ground, type Biome, type WaterSide, cvRng } from './cityViewLayout';

export const CV_W = 360;
export const CV_H = 236;
const OX = 180;
const OY = 64;
const SLAB = 12;

type RGB = [number, number, number];
type Ramp = [RGB, RGB, RGB];
type Pt = [number, number];

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t].map(Math.round) as RGB;
const shade = (c: RGB, k: number): RGB => (k >= 0 ? mix(c, [255, 250, 235], k) : mix(c, [20, 14, 10], -k));
const ramp = (h: string): Ramp => {
  const c = hex(h);
  return [shade(c, 0.28), c, shade(c, -0.32)];
};
const INK: RGB = hex('#14100c');

/* ------------------------------------------------------------------ */
/* Palettes                                                            */
/* ------------------------------------------------------------------ */

type HouseRoof = 'flat' | 'hip' | 'gable' | 'pagoda';
interface StylePal {
  wall: [RGB, RGB];
  stone: [RGB, RGB];
  roof: Ramp;
  roofAlt: Ramp;
  trim: RGB;
  win: RGB;
  town: RGB;
  road: RGB;
  plaza: RGB;
  house: HouseRoof;
  beams?: RGB;
  metal: Ramp;
  gold: Ramp;
}

const GOLD = ramp('#d9a82e');
const P: Record<CityStyle, StylePal> = {
  bronze: {
    wall: [hex('#e6c890'), hex('#b8935a')],
    stone: [hex('#e9d3a0'), hex('#bf9f66')],
    roof: ramp('#d8bd84'),
    roofAlt: ramp('#c9a86a'),
    trim: hex('#3f9a92'),
    win: hex('#3a2616'),
    town: hex('#d4b980'),
    road: hex('#c3a068'),
    plaza: hex('#e6d2a0'),
    house: 'flat',
    metal: ramp('#b07a3a'),
    gold: GOLD,
  },
  classical: {
    wall: [hex('#f2ede2'), hex('#c8bfab')],
    stone: [hex('#f4efe4'), hex('#cbc2ae')],
    roof: ramp('#d0673c'),
    roofAlt: ramp('#b9553a'),
    trim: hex('#f6f2e8'),
    win: hex('#4a3626'),
    town: hex('#cbbd98'),
    road: hex('#b3a283'),
    plaza: hex('#e6ddc8'),
    house: 'hip',
    metal: ramp('#b58a44'),
    gold: GOLD,
  },
  fareast: {
    wall: [hex('#f0e4c8'), hex('#c6b18a')],
    stone: [hex('#d9d2c0'), hex('#a9a08c')],
    roof: ramp('#4f6b68'),
    roofAlt: ramp('#5b5f6e'),
    trim: hex('#b8322a'),
    win: hex('#3a2418'),
    town: hex('#c4b38a'),
    road: hex('#a89674'),
    plaza: hex('#d9cdb0'),
    house: 'pagoda',
    beams: hex('#7a3b22'),
    metal: ramp('#a0763a'),
    gold: GOLD,
  },
  medieval: {
    wall: [hex('#ede2c4'), hex('#bda983')],
    stone: [hex('#c9c2b4'), hex('#948c7e')],
    roof: ramp('#a8523a'),
    roofAlt: ramp('#6d7684'),
    trim: hex('#e6dcc2'),
    win: hex('#3a2c1e'),
    town: hex('#aa9d7c'),
    road: hex('#8e836c'),
    plaza: hex('#bdb296'),
    house: 'gable',
    beams: hex('#5a3a22'),
    metal: ramp('#8c8c96'),
    gold: GOLD,
  },
  industrial: {
    wall: [hex('#bf6a4c'), hex('#8c4634')],
    stone: [hex('#c9c2b4'), hex('#948c7e')],
    roof: ramp('#646c78'),
    roofAlt: ramp('#7b5a48'),
    trim: hex('#e2d6c0'),
    win: hex('#f2d68c'),
    town: hex('#8f887b'),
    road: hex('#6c665e'),
    plaza: hex('#a49d8f'),
    house: 'gable',
    metal: ramp('#5f6670'),
    gold: GOLD,
  },
  modern: {
    wall: [hex('#dde2e7'), hex('#a4aeb9')],
    stone: [hex('#e2e4e2'), hex('#aab0b2')],
    roof: ramp('#b9c1c9'),
    roofAlt: ramp('#8d98a6'),
    trim: hex('#f4f6f8'),
    win: hex('#5d9ed2'),
    town: hex('#9ea19c'),
    road: hex('#54575c'),
    plaza: hex('#c3c6c0'),
    house: 'flat',
    metal: ramp('#7a8694'),
    gold: GOLD,
  },
};

const BIOME: Record<Biome, [RGB, RGB]> = {
  grass: [hex('#86b35a'), hex('#6f9c4a')],
  plains: [hex('#a9b45e'), hex('#93a04e')],
  desert: [hex('#e4cd92'), hex('#d0b67a')],
  tundra: [hex('#b9c2aa'), hex('#a1ab92')],
  jungle: [hex('#5d9444'), hex('#4b7d38')],
  swamp: [hex('#6c8452'), hex('#5a7046')],
};
const WATER: Ramp = [hex('#7cc0e8'), hex('#3f86c4'), hex('#2a5f98')];

/* ------------------------------------------------------------------ */
/* Raster                                                              */
/* ------------------------------------------------------------------ */

class Buf {
  d: Uint8ClampedArray;
  x0 = 1e9;
  y0 = 1e9;
  x1 = -1;
  y1 = -1;
  constructor(
    public w: number,
    public h: number
  ) {
    this.d = new Uint8ClampedArray(w * h * 4);
  }
  set(x: number, y: number, c: RGB | null, a = 255): void {
    x = Math.round(x);
    y = Math.round(y);
    if (!c || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    if (a >= 255 || this.d[i + 3] === 0) {
      this.d[i] = c[0];
      this.d[i + 1] = c[1];
      this.d[i + 2] = c[2];
      this.d[i + 3] = a;
    } else {
      const t = a / 255;
      this.d[i] = c[0] * t + this.d[i]! * (1 - t);
      this.d[i + 1] = c[1] * t + this.d[i + 1]! * (1 - t);
      this.d[i + 2] = c[2] * t + this.d[i + 2]! * (1 - t);
    }
    if (x < this.x0) this.x0 = x;
    if (y < this.y0) this.y0 = y;
    if (x > this.x1) this.x1 = x;
    if (y > this.y1) this.y1 = y;
  }
  alpha(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.d[(y * this.w + x) * 4 + 3]!;
  }
  clear(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d.fill(0, (y * this.w + x) * 4, (y * this.w + x) * 4 + 4);
  }
}

function inPoly(px: number, py: number, pts: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function fillPoly(f: Buf, pts: Pt[], c: RGB | ((x: number, y: number) => RGB | null) | null): void {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
    for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++)
      if (inPoly(x + 0.5, y + 0.5, pts)) {
        if (c === null) f.clear(x, y);
        else f.set(x, y, typeof c === 'function' ? c(x, y) : c);
      }
}
function line(f: Buf, p: Pt, q: Pt, c: RGB, a = 255): void {
  const n = Math.max(1, Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]));
  for (let i = 0; i <= n; i++) f.set(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n, c, a);
}
function rect(f: Buf, x: number, y: number, w: number, h: number, c: RGB): void {
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) f.set(x + xx, y + yy, c);
}
function ellipse(f: Buf, cx: number, cy: number, rx: number, ry: number, c: RGB | ((dx: number, dy: number) => RGB)): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) f.set(x, y, typeof c === 'function' ? c(dx, dy) : c);
    }
}

/* ------------------------------------------------------------------ */
/* Iso primitives (1 unit = 2 px across, 1 px up; a cell is 5 units)   */
/* ------------------------------------------------------------------ */

type RoofKind = 'flat' | 'hip' | 'gable' | 'gableA' | 'dome' | 'spire' | 'pagoda' | 'none' | 'saw';
interface BoxOpts {
  wall: [RGB, RGB];
  roof?: RoofKind;
  roofC?: Ramp;
  roofH?: number;
  win?: { c: RGB; c2?: RGB; every?: number; rows?: number; gap?: number; top?: number };
  door?: RGB | false;
  beams?: RGB;
  cols?: RGB;
  eave?: number;
}
interface Corners {
  B: Pt;
  L: Pt;
  R: Pt;
  T: Pt;
  Bt: Pt;
  Lt: Pt;
  Rt: Pt;
  Tt: Pt;
  top: Pt;
}
const up = (p: Pt, d: number): Pt => [p[0], p[1] - d];

/** Iso prism; front corner (bx, by), `a` units to the upper-left, `b` to the upper-right, `h` px tall. */
function box(f: Buf, bx: number, by: number, a: number, b: number, h: number, o: BoxOpts): Corners {
  const B: Pt = [bx, by];
  const L: Pt = [bx - 2 * a, by - a];
  const R: Pt = [bx + 2 * b, by - b];
  const T: Pt = [bx - 2 * a + 2 * b, by - a - b];
  const [wl, wr] = o.wall;
  if (h > 0) {
    fillPoly(f, [B, L, up(L, h), up(B, h)], wl);
    fillPoly(f, [B, R, up(R, h), up(B, h)], wr);
    line(f, B, up(B, h - 1), shade(wl, -0.12));
  }
  if (o.beams && h > 3) {
    for (let s = 0; s <= 2 * a; s += 4) line(f, [bx - s, by - s / 2], [bx - s, by - s / 2 - h + 1], o.beams);
    for (let s = 0; s <= 2 * b; s += 4) line(f, [bx + s, by - s / 2], [bx + s, by - s / 2 - h + 1], shade(o.beams, -0.2));
    line(f, up(B, Math.floor(h / 2)), up(L, Math.floor(h / 2)), o.beams);
    line(f, up(B, Math.floor(h / 2)), up(R, Math.floor(h / 2)), shade(o.beams, -0.2));
  }
  if (o.cols && h > 3) {
    for (let s = 1; s < 2 * a; s += 3) line(f, [bx - s, by - Math.ceil(s / 2) - 1], [bx - s, by - Math.ceil(s / 2) - h + 2], o.cols);
    for (let s = 1; s < 2 * b; s += 3) line(f, [bx + s, by - Math.ceil(s / 2) - 1], [bx + s, by - Math.ceil(s / 2) - h + 2], shade(o.cols, -0.18));
  }
  if (o.win) {
    const { c, c2, every = 3, rows = 1, gap = 4, top = 3 } = o.win;
    for (let r = 0; r < rows; r++) {
      const dy = top + r * gap;
      if (dy >= h - 1) break;
      for (let s = 2; s < 2 * a - 1; s += every) {
        f.set(bx - s, by - Math.ceil(s / 2) - dy, c);
        f.set(bx - s, by - Math.ceil(s / 2) - dy - 1, c);
      }
      for (let s = 2; s < 2 * b - 1; s += every) {
        f.set(bx + s, by - Math.ceil(s / 2) - dy, c2 ?? shade(c, -0.2));
        f.set(bx + s, by - Math.ceil(s / 2) - dy - 1, c2 ?? shade(c, -0.2));
      }
    }
  }
  if (o.door) {
    const s = Math.min(3, 2 * b - 2);
    for (let k = 0; k < 4 && k < h - 1; k++) {
      f.set(bx + s, by - Math.ceil(s / 2) - k, o.door);
      f.set(bx + s + 1, by - Math.ceil((s + 1) / 2) - k, o.door);
    }
  }
  const Bt = up(B, h);
  const Lt = up(L, h);
  const Rt = up(R, h);
  const Tt = up(T, h);
  const kind = o.roof ?? 'flat';
  const [r1, r2, r3] = o.roofC ?? [shade(wl, 0.2), wl, wr];
  const rh = o.roofH ?? Math.max(3, Math.round((a + b) * 0.6));
  let top: Pt = [(Lt[0] + Rt[0]) / 2, (Bt[1] + Tt[1]) / 2];
  if (kind === 'flat') {
    fillPoly(f, [Bt, Lt, Tt, Rt], r2);
    line(f, Lt, Tt, r1);
    line(f, Tt, Rt, r1);
    line(f, Bt, Lt, shade(r2, 0.1));
  } else if (kind === 'hip' || kind === 'spire' || kind === 'pagoda') {
    const e = kind === 'pagoda' ? (o.eave ?? 1) : 0;
    const eB: Pt = [Bt[0], Bt[1] + 2 * e];
    const eL: Pt = [Lt[0] - 4 * e, Lt[1]];
    const eR: Pt = [Rt[0] + 4 * e, Rt[1]];
    const eT: Pt = [Tt[0], Tt[1] - 2 * e];
    const apex: Pt = [(eL[0] + eR[0]) / 2, (eB[1] + eT[1]) / 2 - rh];
    fillPoly(f, [eB, eL, apex], r1);
    fillPoly(f, [eB, eR, apex], r3);
    fillPoly(f, [eL, eT, apex], r1);
    fillPoly(f, [eT, eR, apex], r2);
    line(f, eB, apex, r2);
    if (kind === 'pagoda') {
      // upturned eaves
      f.set(eL[0] - 1, eL[1] - 1, r1);
      f.set(eL[0] - 2, eL[1] - 2, r1);
      f.set(eR[0] + 1, eR[1] - 1, r3);
      f.set(eR[0] + 2, eR[1] - 2, r3);
      line(f, eB, eL, shade(r1, -0.25));
      line(f, eB, eR, shade(r3, -0.2));
    }
    top = apex;
  } else if (kind === 'gable' || kind === 'saw') {
    // ridge along the b axis (upper-right)
    const mBL: Pt = [(Bt[0] + Lt[0]) / 2, (Bt[1] + Lt[1]) / 2 - rh];
    const mRT: Pt = [(Rt[0] + Tt[0]) / 2, (Rt[1] + Tt[1]) / 2 - rh];
    fillPoly(f, [Bt, Lt, mBL], wl);
    fillPoly(f, [Bt, Rt, mRT, mBL], r2);
    fillPoly(f, [Lt, mBL, mRT, Tt], r1);
    line(f, mBL, mRT, r1);
    line(f, Bt, Rt, r3);
    top = [(mBL[0] + mRT[0]) / 2, (mBL[1] + mRT[1]) / 2];
  } else if (kind === 'gableA') {
    // ridge along the a axis (upper-left)
    const mBR: Pt = [(Bt[0] + Rt[0]) / 2, (Bt[1] + Rt[1]) / 2 - rh];
    const mLT: Pt = [(Lt[0] + Tt[0]) / 2, (Lt[1] + Tt[1]) / 2 - rh];
    fillPoly(f, [Bt, Rt, mBR], wr);
    fillPoly(f, [Bt, Lt, mLT, mBR], r1);
    fillPoly(f, [Rt, mBR, mLT, Tt], r3);
    line(f, mBR, mLT, shade(r1, 0.2));
    line(f, Bt, Lt, r2);
    top = [(mBR[0] + mLT[0]) / 2, (mBR[1] + mLT[1]) / 2];
  } else if (kind === 'dome') {
    const cx = (Lt[0] + Rt[0]) / 2;
    const cy = (Bt[1] + Tt[1]) / 2;
    const rx = (Rt[0] - Lt[0]) / 2;
    fillPoly(f, [Bt, Lt, Tt, Rt], r3);
    ellipse(f, cx, cy, rx, rh + 1, (dx, dy) => (dy > 0 ? r3 : dx < -0.3 && dy < -0.2 ? r1 : dx > 0.4 ? r3 : r2));
    top = [cx, cy - rh - 1];
  }
  if (kind === 'saw') {
    // sawtooth teeth along the a axis
    const n = Math.max(2, Math.floor(a / 2));
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 0.7) / n;
      const p0: Pt = [Bt[0] + (Lt[0] - Bt[0]) * t0, Bt[1] + (Lt[1] - Bt[1]) * t0];
      const p1: Pt = [Bt[0] + (Lt[0] - Bt[0]) * t1, Bt[1] + (Lt[1] - Bt[1]) * t1];
      const q0: Pt = [p0[0] + (Rt[0] - Bt[0]), p0[1] + (Rt[1] - Bt[1])];
      const q1: Pt = [p1[0] + (Rt[0] - Bt[0]), p1[1] + (Rt[1] - Bt[1])];
      fillPoly(f, [p0, q0, up(q1, 3), up(p1, 3)], r2);
      line(f, up(p1, 3), up(q1, 3), r1);
      fillPoly(f, [p1, q1, up(q1, 3), up(p1, 3)], hex('#9fc3dc'));
    }
  }
  if (kind === 'spire') {
    // taller needle from the hip apex
    line(f, top, up(top, 6), r1);
    line(f, [top[0] + 1, top[1]], [top[0] + 1, top[1] - 5], r3);
    top = up(top, 6);
  }
  return { B, L, R, T, Bt, Lt, Rt, Tt, top };
}

/** A column of `h` px at (x, y) going up, 2 px wide (lit / shaded). */
function pole(f: Buf, x: number, y: number, h: number, c: [RGB, RGB]): void {
  line(f, [x, y], [x, y - h], c[0]);
  line(f, [x + 1, y], [x + 1, y - h], c[1]);
}
function flag(f: Buf, x: number, y: number, h: number, team: Ramp): void {
  line(f, [x, y], [x, y - h], hex('#4a3a2a'));
  for (let yy = 0; yy < 3; yy++) for (let xx = 1; xx <= 4 - (yy === 1 ? 0 : 1); xx++) f.set(x + xx, y - h + yy, yy === 0 ? team[0] : team[1]);
}
function outline(f: Buf, c: RGB = INK): void {
  const pts: number[] = [];
  const x0 = Math.max(0, f.x0 - 1);
  const x1 = Math.min(f.w - 1, f.x1 + 1);
  const y0 = Math.max(0, f.y0 - 1);
  const y1 = Math.min(f.h - 1, f.y1 + 1);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (f.alpha(x, y)) continue;
      if (f.alpha(x - 1, y) || f.alpha(x + 1, y) || f.alpha(x, y - 1) || f.alpha(x, y + 1)) pts.push(x, y);
    }
  for (let i = 0; i < pts.length; i += 2) f.set(pts[i]!, pts[i + 1]!, c);
}

/* ------------------------------------------------------------------ */
/* Geometry of the grid                                                */
/* ------------------------------------------------------------------ */

export function cellTop(gx: number, gy: number): Pt {
  return [OX + (gx - gy) * 10, OY + (gx + gy) * 5];
}
/** Front (bottom) corner of a footprint. */
function front(o: { gx: number; gy: number; w: number; h: number }): Pt {
  const t = cellTop(o.gx + o.w - 1, o.gy + o.h - 1);
  return [t[0], t[1] + 10];
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

export interface CvItem {
  id: string;
  name: string;
  kind: 'wonder' | 'improvement';
  /** Label anchor (top of the building) in scene px. */
  ax: number;
  ay: number;
}
export interface CvEmitter {
  x: number;
  y: number;
  kind: 'smoke' | 'steam' | 'fire' | 'light' | 'sparkle';
}
export interface CvScene {
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
  /** Index into `items` for each pixel; -1 bare ground, -2 houses and scenery. */
  owner: Int16Array;
  items: CvItem[];
  emitters: CvEmitter[];
  water: Pt[];
  walkers: { a: Pt; b: Pt }[];
}

export interface CvRenderOpts {
  style: CityStyle;
  biome: Biome;
  team: string;
  size: number;
  mountains: boolean;
  hills: boolean;
  water: WaterSide | null;
}

type Painter = (f: Buf, o: CvObject, ctx: PaintCtx) => Pt | void;
interface PaintCtx {
  st: StylePal;
  style: CityStyle;
  team: Ramp;
  tier: number;
  emit: (x: number, y: number, kind: CvEmitter['kind']) => void;
  biome: Biome;
}

export function renderCityView(layout: CityViewLayout, opts: CvRenderOpts): CvScene {
  const W = CV_W;
  const H = CV_H;
  const scene = new Buf(W, H);
  const owner = new Int16Array(W * H).fill(-1);
  const items: CvItem[] = [];
  const emitters: CvEmitter[] = [];
  const st = P[opts.style] ?? P.classical;
  const team = ramp(/^#[0-9a-f]{6}$/i.test(opts.team) ? opts.team : '#3b67d1');
  const rnd = cvRng(layout.seed ^ 0x5bd1e995);
  const tier = Math.max(0, Math.min(3, Math.floor((opts.size - 1) / 4)));
  const ctx: PaintCtx = { st, style: opts.style, team, tier, emit: (x, y, kind) => emitters.push({ x, y, kind }), biome: opts.biome };
  const N = layout.n;

  // --- backdrop: mountains / hills behind the slab ---
  const back = new Buf(W, H);
  if (opts.mountains || opts.hills) {
    const peaks = opts.mountains ? 5 : 4;
    for (let i = 0; i < peaks; i++) {
      const cx = 40 + ((i + 0.5) / peaks) * 280 + (rnd() - 0.5) * 30;
      const hgt = opts.mountains ? 30 + rnd() * 22 : 12 + rnd() * 8;
      const base = OY + Math.abs(cx - OX) * 0.5 + 8;
      const wide = opts.mountains ? 30 + rnd() * 14 : 40 + rnd() * 16;
      const c = opts.mountains ? hex('#8a8f9a') : BIOME[opts.biome][1];
      if (opts.mountains) {
        fillPoly(back, [[cx - wide, base], [cx, base - hgt], [cx + wide, base]], (x) => (x < cx ? shade(c, 0.12) : shade(c, -0.18)));
        fillPoly(back, [[cx - 7, base - hgt + 7], [cx, base - hgt], [cx + 6, base - hgt + 6], [cx, base - hgt + 9]], hex('#f2f2f0'));
      } else {
        ellipse(back, cx, base, wide, hgt, (dx) => (dx < -0.2 ? shade(c, 0.15) : dx > 0.4 ? shade(c, -0.15) : c));
      }
    }
    for (let i = 0; i < back.d.length; i += 4) if (back.d[i + 3]) back.d[i + 3] = 235;
    blend(scene, back);
  }

  // --- slab sides (diorama base) ---
  const Lc: Pt = [OX - N * 10, OY + N * 5];
  const Bc: Pt = [OX, OY + N * 10];
  const Rc: Pt = [OX + N * 10, OY + N * 5];
  const soil = hex('#6b4a2e');
  fillPoly(scene, [Lc, Bc, up(Bc, -SLAB), up(Lc, -SLAB)], (x, y) => ((y - (Lc[1] + ((x - Lc[0]) * 5) / 10)) % 5 < 1 ? shade(soil, -0.1) : shade(soil, 0.08)));
  fillPoly(scene, [Bc, Rc, up(Rc, -SLAB), up(Bc, -SLAB)], (x, y) => ((y - (Bc[1] - ((x - Bc[0]) * 5) / 10)) % 5 < 1 ? shade(soil, -0.45) : shade(soil, -0.3)));
  // grass lip
  line(scene, Lc, Bc, BIOME[opts.biome][1]);
  line(scene, [Lc[0], Lc[1] + 1], [Bc[0], Bc[1] + 1], shade(BIOME[opts.biome][1], -0.3));
  line(scene, Bc, Rc, shade(BIOME[opts.biome][1], -0.25));
  line(scene, [Bc[0], Bc[1] + 1], [Rc[0], Rc[1] + 1], shade(BIOME[opts.biome][1], -0.45));

  // --- ground cells ---
  const waterCells: Pt[] = [];
  const g = layout.ground;
  const gAt = (x: number, y: number): Ground | undefined => g[y]?.[x];
  for (let s = 0; s <= 2 * (N - 1); s++)
    for (let x = 0; x < N; x++) {
      const y = s - x;
      if (y < 0 || y >= N) continue;
      paintGround(scene, x, y, gAt(x, y)!, gAt, st, opts, rnd, waterCells);
    }
  // water on the slab edge
  for (let x = 0; x < N; x++) {
    if (gAt(x, N - 1) === 'water' || gAt(x, N - 1) === 'river') {
      const t = cellTop(x, N - 1);
      fillPoly(scene, [[t[0] - 10, t[1] + 5], [t[0], t[1] + 10], [t[0], t[1] + 10 + SLAB - 3], [t[0] - 10, t[1] + 5 + SLAB - 3]], WATER[1]);
    }
    if (gAt(N - 1, x) === 'water' || gAt(N - 1, x) === 'river') {
      const t = cellTop(N - 1, x);
      fillPoly(scene, [[t[0], t[1] + 10], [t[0] + 10, t[1] + 5], [t[0] + 10, t[1] + 5 + SLAB - 3], [t[0], t[1] + 10 + SLAB - 3]], WATER[2]);
    }
  }

  // --- drawables ---
  type D = { key: number; draw: (f: Buf) => Pt | void; item?: CvItem; itemIdx?: number };
  const ds: D[] = [];
  for (const o of layout.objects) {
    const painter = pickPainter(o);
    let idx: number | undefined;
    if (o.kind === 'wonder' || o.kind === 'improvement') {
      idx = items.length;
      items.push({ id: o.id, name: o.name, kind: o.kind, ax: 0, ay: 0 });
    }
    ds.push({ key: o.gx + o.w - 1 + (o.gy + o.h - 1) + (o.gx + o.w - 1) * 0.001, draw: (f) => painter(f, o, ctx), itemIdx: idx });
  }
  if (layout.walls) {
    const idx = items.length;
    items.push({ id: 'walls', name: 'City Walls', kind: 'improvement', ax: 0, ay: 0 });
    for (const w of wallPieces(layout, st, opts.style)) ds.push({ key: w.key, draw: w.draw, itemIdx: idx });
  }
  ds.sort((a, b) => a.key - b.key);
  const layer = new Buf(W, H);
  for (const d of ds) {
    layer.d.fill(0);
    layer.x0 = layer.y0 = 1e9;
    layer.x1 = layer.y1 = -1;
    const anchor = d.draw(layer);
    if (layer.x1 < 0) continue;
    outline(layer);
    const it = d.itemIdx != null ? items[d.itemIdx] : undefined;
    for (let y = layer.y0; y <= layer.y1; y++)
      for (let x = layer.x0; x <= layer.x1; x++) {
        const i = (y * W + x) * 4;
        if (!layer.d[i + 3]) continue;
        scene.set(x, y, [layer.d[i]!, layer.d[i + 1]!, layer.d[i + 2]!], layer.d[i + 3]!);
        owner[y * W + x] = d.itemIdx ?? -2;
      }
    if (it && !it.ay) {
      it.ax = anchor ? anchor[0] : (layer.x0 + layer.x1) / 2;
      it.ay = anchor ? anchor[1] : layer.y0;
    }
  }

  // wonders twinkle
  for (const it of items) if (it.kind === 'wonder' && it.ay) emitters.push({ x: Math.round(it.ax), y: Math.round(it.ay) - 2, kind: 'sparkle' });

  // --- walkers: along the two roads through the plaza ---
  const walkers: { a: Pt; b: Pt }[] = [];
  const r = layout.townR + 2;
  const c0 = cellTop(CV_C, CV_C);
  const mid: Pt = [c0[0], c0[1] + 5];
  const along = (dx: number, dy: number): Pt => [mid[0] + (dx - dy) * 10, mid[1] + (dx + dy) * 5];
  walkers.push({ a: along(-r, 0), b: along(r, 0) }, { a: along(0, -r), b: along(0, r) });

  return { w: W, h: H, rgba: scene.d, owner, items, emitters, water: waterCells, walkers };
}

function blend(dst: Buf, src: Buf): void {
  for (let i = 0; i < src.d.length; i += 4) {
    if (!src.d[i + 3]) continue;
    const p = i / 4;
    dst.set(p % src.w, Math.floor(p / src.w), [src.d[i]!, src.d[i + 1]!, src.d[i + 2]!], src.d[i + 3]!);
  }
}

function paintGround(
  f: Buf,
  x: number,
  y: number,
  g: Ground,
  gAt: (x: number, y: number) => Ground | undefined,
  st: StylePal,
  opts: CvRenderOpts,
  rnd: () => number,
  waterCells: Pt[]
): void {
  const t = cellTop(x, y);
  const pts: Pt[] = [t, [t[0] + 10, t[1] + 5], [t[0], t[1] + 10], [t[0] - 10, t[1] + 5]];
  const [g1, g2] = BIOME[opts.biome];
  const v = rnd();
  const grass = mix(g1, g2, v * 0.6);
  const isWater = (gg: Ground | undefined) => gg === 'water' || gg === 'river';
  switch (g) {
    case 'water':
    case 'river': {
      fillPoly(f, pts, (px, py) => ((px * 3 + py * 7) % 23 === 0 ? WATER[0] : (px + py * 2) % 11 === 0 ? shade(WATER[1], 0.1) : WATER[1]));
      waterCells.push([t[0], t[1] + 5]);
      // shore foam / banks toward land neighbours
      const land = (dx: number, dy: number) => {
        const n = gAt(x + dx, y + dy);
        return n !== undefined && !isWater(n) && n !== 'bridge';
      };
      const foam = shade(WATER[0], 0.5);
      if (land(0, -1)) line(f, t, pts[1]!, foam);
      if (land(-1, 0)) line(f, t, pts[3]!, foam);
      if (land(1, 0)) line(f, pts[1]!, pts[2]!, foam);
      if (land(0, 1)) line(f, pts[3]!, pts[2]!, foam);
      return;
    }
    case 'bridge': {
      fillPoly(f, pts, WATER[1]);
      waterCells.push([t[0], t[1] + 5]);
      break;
    }
    case 'field': {
      const crop = opts.biome === 'desert' ? hex('#c9b060') : v < 0.5 ? hex('#d8c060') : hex('#a8bf58');
      const along = v < 0.5;
      fillPoly(f, pts, (px, py) => {
        const k = along ? px - 2 * (py - t[1]) : px + 2 * (py - t[1]);
        return Math.floor(k / 3) % 2 === 0 ? crop : shade(crop, -0.18);
      });
      return;
    }
    case 'hill': {
      fillPoly(f, pts, grass);
      const cx = t[0];
      const cy = t[1] + 6;
      ellipse(f, cx, cy, 9, 5, (dx, dy) => (dx + dy < -0.4 ? shade(grass, 0.15) : dx > 0.35 ? shade(grass, -0.2) : grass));
      return;
    }
    case 'town': {
      fillPoly(f, pts, mix(st.town, grass, opts.style === 'bronze' ? 0.15 : 0.35 + v * 0.1));
      return;
    }
    case 'plaza': {
      fillPoly(f, pts, (px, py) => ((px + 2 * py) % 6 === 0 || (px - 2 * py) % 6 === 0 ? shade(st.plaza, -0.08) : st.plaza));
      // fountain / well / statue in the middle
      const c: Pt = [t[0], t[1] + 5];
      if (opts.style === 'modern' || opts.style === 'industrial' || opts.style === 'classical') {
        ellipse(f, c[0], c[1], 5, 2.5, shade(st.stone[1], -0.1));
        ellipse(f, c[0], c[1] - 0.5, 4, 2, WATER[0]);
        f.set(c[0], c[1] - 2, hex('#ffffff'));
        f.set(c[0], c[1] - 3, WATER[0]);
      } else {
        ellipse(f, c[0], c[1], 3, 1.5, st.stone[1]);
        f.set(c[0], c[1], hex('#1a2a3a'));
      }
      return;
    }
    default:
      fillPoly(f, pts, g === 'sand' ? mix(hex('#e4cd92'), hex('#d0b67a'), v) : grass);
      if (rnd() < 0.5) f.set(t[0] - 3 + Math.floor(rnd() * 7), t[1] + 3 + Math.floor(rnd() * 4), shade(grass, 0.18));
      if (g !== 'road') return;
  }
  // roads (and bridges): a band along the road direction(s)
  const roadLike = (gg: Ground | undefined) => gg === 'road' || gg === 'plaza' || gg === 'bridge';
  const ns = roadLike(gAt(x, y - 1)) || roadLike(gAt(x, y + 1));
  const ew = roadLike(gAt(x - 1, y)) || roadLike(gAt(x + 1, y));
  const road = g === 'bridge' ? (opts.style === 'modern' || opts.style === 'industrial' ? hex('#8a8e94') : st.stone[1]) : st.road;
  const c: Pt = [t[0], t[1] + 5];
  const half = 3;
  const bandX = (): void => {
    // along gx (screen down-right)
    fillPoly(f, [[c[0] - 10 + half, c[1] - 5 - half / 2], [c[0] + 10 + half, c[1] + 5 - half / 2], [c[0] + 10 - half, c[1] + 5 + half / 2], [c[0] - 10 - half, c[1] - 5 + half / 2]], road);
  };
  const bandY = (): void => {
    fillPoly(f, [[c[0] + 10 - half, c[1] - 5 - half / 2], [c[0] - 10 - half, c[1] + 5 - half / 2], [c[0] - 10 + half, c[1] + 5 + half / 2], [c[0] + 10 + half, c[1] - 5 + half / 2]], road);
  };
  if (ew || (!ns && !ew)) bandX();
  if (ns) bandY();
  if (opts.style === 'modern' && g === 'road') {
    if (ew) f.set(c[0], c[1], hex('#e8e8e0'));
    if (ns) f.set(c[0], c[1], hex('#e8e8e0'));
  }
  if (g === 'bridge') {
    const rail = shade(road, -0.35);
    if (ew) {
      line(f, [c[0] - 10 + half, c[1] - 5 - half / 2 - 1], [c[0] + 10 + half, c[1] + 5 - half / 2 - 1], rail);
      line(f, [c[0] - 10 - half, c[1] - 5 + half / 2], [c[0] + 10 - half, c[1] + 5 + half / 2], rail);
    } else {
      line(f, [c[0] + 10 - half, c[1] - 5 - half / 2 - 1], [c[0] - 10 - half, c[1] + 5 - half / 2 - 1], rail);
      line(f, [c[0] + 10 + half, c[1] - 5 + half / 2], [c[0] - 10 + half, c[1] + 5 + half / 2], rail);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Walls                                                               */
/* ------------------------------------------------------------------ */

function wallPieces(layout: CityViewLayout, st: StylePal, style: CityStyle): { key: number; draw: (f: Buf) => Pt | void }[] {
  const r = layout.townR;
  const C = CV_C;
  const out: { key: number; draw: (f: Buf) => Pt | void }[] = [];
  const modern = style === 'modern' || style === 'industrial';
  const wall: [RGB, RGB] = modern ? [hex('#c9ccc8'), hex('#9a9e9a')] : style === 'bronze' ? [hex('#d7b57a'), hex('#a8844c')] : st.stone;
  const H = 7;
  const crenel = (f: Buf, p: Pt, q: Pt, c: RGB) => {
    const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]));
    for (let i = 0; i <= n; i += 1) if (i % 4 < 2) f.set(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n - 1, c);
  };
  const lo = C - r;
  const hi = C + r;
  const gap = (gx: number, gy: number) => gx === C || gy === C;
  for (let i = lo; i <= hi; i++) {
    // back edges (min gy row: T–R edge; min gx column: T–L edge)
    for (const [gx, gy, edge] of [
      [i, lo, 'TR'],
      [lo, i, 'TL'],
      [i, hi, 'LB'],
      [hi, i, 'RB'],
    ] as const) {
      const t = cellTop(gx, gy);
      const isGate = gap(gx, gy);
      const isFront = edge === 'LB' || edge === 'RB';
      const key = gx + gy + (isFront ? 0.6 : -0.6);
      out.push({
        key,
        draw: (f) => {
          let bx: number, by: number, a: number, b: number;
          if (edge === 'TR') [bx, by, a, b] = [t[0] + 10 - 2, t[1] + 5 + 1, 5, 1];
          else if (edge === 'TL') [bx, by, a, b] = [t[0] - 10 + 2, t[1] + 5 + 1, 1, 5];
          else if (edge === 'LB') [bx, by, a, b] = [t[0], t[1] + 10, 5, 1];
          else [bx, by, a, b] = [t[0], t[1] + 10, 1, 5];
          if (isGate) {
            // gatehouse: two short towers with the road passing between
            const c = box(f, bx, by, a, b, H + 4, { wall, roof: modern ? 'flat' : 'hip', roofC: [shade(wall[0], 0.1), wall[1], shade(wall[1], -0.2)], roofH: 3 });
            const mx = (c.B[0] + (edge === 'TR' || edge === 'LB' ? c.L[0] : c.R[0])) / 2;
            const my = (c.B[1] + (edge === 'TR' || edge === 'LB' ? c.L[1] : c.R[1])) / 2;
            for (let k = 0; k < 5; k++) for (let dx = -1; dx <= 1; dx++) f.set(mx + dx, my - k, hex('#2a1f15'));
            return c.top;
          }
          const c = box(f, bx, by, a, b, H, { wall });
          crenel(f, c.Lt, c.Tt, shade(wall[0], 0.1));
          crenel(f, c.Bt, c.Rt, wall[1]);
          crenel(f, c.Bt, c.Lt, wall[0]);
          return c.top;
        },
      });
    }
  }
  // corner towers
  for (const [gx, gy] of [
    [lo, lo],
    [hi, lo],
    [lo, hi],
    [hi, hi],
  ] as const) {
    const t = cellTop(gx, gy);
    const pos: Pt = gx === lo && gy === lo ? t : gx === hi && gy === lo ? [t[0] + 10, t[1] + 5] : gx === lo && gy === hi ? [t[0] - 10, t[1] + 5] : [t[0], t[1] + 10];
    out.push({
      key: gx + gy + (gx === hi || gy === hi ? 0.7 : -0.7),
      draw: (f) =>
        box(f, pos[0], pos[1] + 3, 2, 2, H + 7, {
          wall,
          roof: modern ? 'flat' : style === 'fareast' ? 'pagoda' : 'hip',
          roofC: style === 'fareast' ? st.roof : [shade(wall[0], 0.1), wall[1], shade(wall[1], -0.25)],
          roofH: 4,
          win: { c: hex('#2a1f15'), every: 9, top: 8 },
        }).top,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Painters                                                            */
/* ------------------------------------------------------------------ */

/** Footprint box for a 1×1 cell, inset half a unit: a = b = 4. */
function cell(o: CvObject): { bx: number; by: number; a: number; b: number } {
  const [bx, by] = front(o);
  return { bx, by: by - 1, a: 5 * o.w - 1, b: 5 * o.h - 1 };
}

const house: Painter = (f, o, c) => {
  const { st, style, tier } = c;
  const { bx, by } = cell(o);
  const v = o.v;
  const a = 3 + Math.round(v * 1);
  const b = 3 + (v > 0.6 ? 1 : 0);
  const x = bx + Math.round((v - 0.5) * 3);
  const y = by - 1;
  const alt = v > 0.55;
  const roofC = alt ? st.roofAlt : st.roof;
  if (o.low) {
    // a low shed / cottage so the building behind stays in view
    const roof: RoofKind = style === 'bronze' || style === 'modern' ? 'flat' : style === 'fareast' ? 'pagoda' : 'hip';
    return box(f, x, y, 3, 3, 3, { wall: style === 'industrial' ? st.wall : st.wall, roof, roofC, roofH: 2, eave: 1, door: st.win }).top;
  }
  switch (style) {
    case 'bronze': {
      const h = 5 + Math.round(v * 2) + (tier >= 2 ? 2 : 0);
      const k = box(f, x, y, a, b, h, { wall: st.wall, roof: 'flat', roofC: st.roof, door: st.win, win: { c: st.win, every: 5, top: 3 } });
      if (v > 0.5) box(f, x - 1, y - h - 1, 2, 2, 3, { wall: st.wall, roof: 'flat', roofC: st.roof });
      if (v < 0.25) line(f, [k.Bt[0] + 1, k.Bt[1] - 1], [k.Rt[0] - 1, k.Rt[1] - 1], st.trim);
      return k.top;
    }
    case 'classical':
      return box(f, x, y, a, b, 5 + Math.round(v * 2) + tier, { wall: st.wall, roof: 'hip', roofC, roofH: 3, door: st.win, win: { c: st.win, every: 4, top: 4 } }).top;
    case 'fareast':
      return box(f, x, y, a, b, 5 + tier, { wall: st.wall, roof: 'pagoda', roofC, roofH: 3, eave: 1, beams: st.beams, door: st.beams }).top;
    case 'medieval':
      return box(f, x, y, a, b, 5 + Math.round(v * 3) + tier, {
        wall: st.wall,
        roof: v > 0.5 ? 'gable' : 'gableA',
        roofC,
        roofH: 5,
        beams: st.beams,
        door: st.beams,
      }).top;
    case 'industrial': {
      const h = 7 + Math.round(v * 3) + tier * 2;
      const k = box(f, x, y, a, b, h, { wall: st.wall, roof: 'gable', roofC, roofH: 3, win: { c: st.win, every: 3, rows: 2, top: 3, gap: 4 }, door: hex('#3a2418') });
      pole(f, k.Rt[0] - 3, k.Rt[1] - 1, 4, [hex('#8c4634'), hex('#6a3426')]);
      if (v > 0.7) c.emit(k.Rt[0] - 2, k.Rt[1] - 6, 'smoke');
      return k.top;
    }
    case 'modern':
    default: {
      const tall = !!o.tall && v > 0.6 && tier >= 1;
      const h = tall ? 24 + Math.round(v * 16) + tier * 4 : 8 + Math.round(v * 6) + tier * 3;
      const glass = tall || v > 0.8;
      return box(f, x, y, a, b, h, {
        wall: glass ? [hex('#9cc9e6'), hex('#5f8fb8')] : st.wall,
        roof: 'flat',
        roofC: st.roof,
        win: glass ? { c: hex('#d8f0ff'), c2: hex('#86b4d8'), every: 2, rows: Math.floor(h / 3), top: 2, gap: 3 } : { c: st.win, every: 2, rows: Math.floor(h / 4), top: 3, gap: 4 },
      }).top;
    }
  }
};

const tree: Painter = (f, o, c) => {
  const [bx, by] = front(o);
  const x = bx + Math.round((o.v - 0.5) * 8);
  const y = by - 4 - Math.round(o.v * 2);
  const leaf: Ramp = c.biome === 'jungle' ? ramp('#3f8a3a') : c.biome === 'tundra' ? ramp('#4c6e52') : ramp('#4f8a3a');
  line(f, [x, y], [x, y - 2], hex('#5a3818'));
  if (c.biome === 'desert' || (c.style === 'bronze' && o.v > 0.5)) {
    // palm
    line(f, [x, y], [x + 1, y - 6], hex('#8c5a2e'));
    for (const [dx, dy] of [[-3, 1], [3, 1], [-2, -1], [2, -1], [0, -2], [-4, 2], [4, 2]]) f.set(x + 1 + dx, y - 7 + dy, leaf[dx! < 0 ? 0 : 1]);
    return;
  }
  if (c.biome === 'tundra' || o.v > 0.8) {
    // conifer
    fillPoly(f, [[x - 3, y - 1], [x + 4, y - 1], [x + 0.5, y - 9]], (px) => (px < x ? leaf[0] : leaf[2]));
    return;
  }
  const r = 3 + (o.v > 0.4 ? 1 : 0);
  ellipse(f, x + 0.5, y - r - 1, r, r, (dx, dy) => (dx + dy < -0.5 ? leaf[0] : dx + dy > 0.6 ? leaf[2] : leaf[1]));
};

const garden: Painter = (f, o, c) => {
  const [bx, by] = front(o);
  const hedge = ramp('#5b8f3e');
  const flower = [hex('#e0605a'), hex('#f2d05a'), hex('#e8e0f0')];
  for (let i = 0; i < 4; i++) {
    const x = bx - 6 + i * 4;
    const y = by - 3 - (i % 2) * 2;
    ellipse(f, x, y, 2, 1.5, (dx) => (dx < 0 ? hedge[0] : hedge[2]));
    f.set(x, y - 1, flower[(i + Math.floor(o.v * 3)) % 3]!);
  }
  if (c.style === 'fareast' && o.v > 0.5) {
    // small pond
    ellipse(f, bx, by - 5, 3, 1.5, WATER[1]);
  }
};

/* --- improvements --- */

function temple(f: Buf, bx: number, by: number, a: number, b: number, c: PaintCtx, big = false): Pt {
  const { st, style } = c;
  const k = big ? 1.6 : 1;
  switch (style) {
    case 'bronze': {
      // ziggurat
      let y = by;
      let aa = a;
      let bb = b;
      let top: Pt = [bx, by];
      for (let i = 0; i < 3; i++) {
        const h = Math.round(4 * k);
        top = box(f, bx, y, aa, bb, h, { wall: st.stone, roof: 'flat', roofC: [shade(st.stone[0], 0.1), st.stone[0], st.stone[1]] }).top;
        y -= h + 2;
        aa -= 1;
        bb -= 1;
      }
      const s = box(f, bx, y, Math.max(1, aa - 1), Math.max(1, bb - 1), Math.round(4 * k), { wall: [st.trim, shade(st.trim, -0.3)], roof: 'flat', roofC: c.st.gold, door: hex('#2a1f15') });
      return s.top;
    }
    case 'fareast': {
      // pagoda: stacked tiers with flared roofs
      let y = by;
      let aa = a - 1;
      let bb = b - 1;
      let top: Pt = [bx, by];
      const tiers = big ? 4 : 3;
      for (let i = 0; i < tiers; i++) {
        const h = i === 0 ? 5 : 3;
        const r = box(f, bx, y, aa, bb, h, { wall: [hex('#b8322a'), hex('#8a241e')], roof: 'pagoda', roofC: st.roof, roofH: 2, eave: 1 });
        top = r.top;
        y -= h + 3;
        aa = Math.max(1, aa - 1);
        bb = Math.max(1, bb - 1);
      }
      line(f, top, up(top, 4), st.gold[1]);
      return up(top, 4);
    }
    case 'medieval':
    case 'industrial': {
      const wall = style === 'industrial' ? st.wall : st.stone;
      const n = box(f, bx, by, a, b - 1, Math.round(8 * k), { wall, roof: 'gable', roofC: st.roofAlt, roofH: 4, win: { c: hex('#6a4ab0'), every: 4, top: 4 } });
      const t = box(f, n.R[0] - 1, n.R[1] + 1, 2, 2, Math.round(14 * k), { wall, roof: 'spire', roofC: st.roofAlt, roofH: 8, win: { c: hex('#2a1f15'), every: 9, top: 9 } });
      return t.top;
    }
    case 'modern': {
      const n = box(f, bx, by, a, b, Math.round(7 * k), { wall: st.wall, roof: 'gableA', roofC: st.roof, roofH: 5, win: { c: hex('#8ec0e0'), every: 3, top: 3 } });
      pole(f, n.top[0], n.top[1], 5, [hex('#f4f6f8'), hex('#c0c6cc')]);
      line(f, [n.top[0] - 1, n.top[1] - 4], [n.top[0] + 2, n.top[1] - 4], hex('#f4f6f8'));
      return up(n.top, 5);
    }
    case 'classical':
    default: {
      // columned temple with a pediment
      box(f, bx, by + 1, a, b, 2, { wall: st.stone, roof: 'flat' });
      const n = box(f, bx, by - 1, a - 1, b - 1, Math.round(7 * k), { wall: st.stone, cols: shade(st.stone[1], -0.25), roof: 'gable', roofC: [st.stone[0], shade(st.stone[0], -0.05), st.stone[1]], roofH: 3 });
      return n.top;
    }
  }
}

function tower(f: Buf, x: number, y: number, h: number, c: PaintCtx, roof: RoofKind = 'hip'): Pt {
  return box(f, x, y, 2, 2, h, { wall: c.st.stone, roof, roofC: c.st.roof, roofH: 5, win: { c: hex('#2a1f15'), every: 9, top: h - 4 } }).top;
}

function civic(f: Buf, o: CvObject, c: PaintCtx, opts: { h?: number; cols?: boolean; roof?: RoofKind; roofC?: Ramp; wall?: [RGB, RGB]; win?: RGB } = {}): Corners {
  const { bx, by, a, b } = cell(o);
  const { st, style } = c;
  const roof: RoofKind = opts.roof ?? (style === 'modern' || style === 'bronze' ? 'flat' : style === 'fareast' ? 'pagoda' : style === 'classical' ? 'hip' : 'gable');
  return box(f, bx, by - 1, a - 1, b - 1, opts.h ?? 8 + c.tier, {
    wall: opts.wall ?? (style === 'industrial' ? st.wall : st.stone),
    roof,
    roofC: opts.roofC ?? st.roof,
    roofH: 4,
    eave: 1,
    cols: opts.cols ? shade(st.stone[1], -0.25) : undefined,
    beams: style === 'fareast' ? st.beams : undefined,
    win: opts.win ? { c: opts.win, every: 3, rows: 2, top: 3, gap: 4 } : { c: style === 'modern' ? hex('#8ec0e0') : st.win, every: 3, rows: 2, top: 3, gap: 4 },
    door: hex('#2a1f15'),
  });
}

function chimney(f: Buf, c: PaintCtx, x: number, y: number, h: number, col: [RGB, RGB] = [hex('#9a5a44'), hex('#6a3426')]): void {
  pole(f, x, y, h, col);
  f.set(x, y - h, shade(col[0], 0.2));
  f.set(x + 1, y - h, col[1]);
  c.emit(x + 1, y - h - 2, 'smoke');
}

function stall(f: Buf, x: number, y: number, col: RGB, pole2: RGB): void {
  box(f, x, y, 2, 2, 3, { wall: [hex('#c8a870'), hex('#9a7a48')], roof: 'flat', roofC: [shade(col, 0.2), col, shade(col, -0.3)] });
  f.set(x - 4, y - 3, pole2);
  f.set(x + 4, y - 3, pole2);
  for (let i = -3; i <= 3; i += 2) f.set(x + i, y - 5 - Math.abs(i) / 2, hex('#f6f0e0'));
}

const IMPROVEMENT: Record<string, Painter> = {
  palace: (f, o, c) => {
    const { bx, by, a, b } = cell(o);
    const { st, style, team } = c;
    const wall = style === 'industrial' ? st.stone : st.stone;
    if (style === 'fareast') {
      box(f, bx, by, a - 1, b - 1, 3, { wall: st.stone, roof: 'flat' });
      const m = box(f, bx, by - 3, a - 3, b - 3, 8, { wall: [hex('#b8322a'), hex('#8a241e')], roof: 'pagoda', roofC: team, roofH: 4, eave: 2 });
      const t = box(f, bx, by - 17, a - 5, b - 5, 5, { wall: [hex('#b8322a'), hex('#8a241e')], roof: 'pagoda', roofC: team, roofH: 4, eave: 2 });
      void m;
      return t.top;
    }
    if (style === 'bronze') {
      box(f, bx, by, a - 1, b - 1, 6, { wall, roof: 'flat', roofC: st.roof, cols: shade(wall[1], -0.2), door: hex('#2a1f15') });
      const t = box(f, bx, by - 8, a - 5, b - 5, 7, { wall, roof: 'flat', roofC: team, win: { c: st.win, every: 3, top: 3 } });
      flag(f, t.top[0], t.top[1], 8, team);
      return up(t.top, 8);
    }
    const h = style === 'modern' ? 14 : 9;
    const body = box(f, bx, by, a - 1, b - 1, h, {
      wall,
      roof: style === 'modern' ? 'flat' : 'hip',
      roofC: team,
      roofH: 4,
      cols: style === 'classical' ? shade(wall[1], -0.2) : undefined,
      win: { c: style === 'modern' ? hex('#8ec0e0') : st.win, every: 3, rows: 2, top: 3, gap: 4 },
      door: hex('#2a1f15'),
    });
    const central = box(f, bx, by - 5, 3, 3, h + 8, {
      wall,
      roof: style === 'medieval' || style === 'industrial' ? 'spire' : 'dome',
      roofC: style === 'medieval' || style === 'industrial' ? team : c.st.gold,
      roofH: style === 'medieval' || style === 'industrial' ? 7 : 4,
      win: { c: st.win, every: 3, top: h + 3 },
    });
    void body;
    flag(f, central.top[0], central.top[1], 7, team);
    return up(central.top, 7);
  },
  temple: (f, o, c) => {
    const { bx, by, a, b } = cell(o);
    return temple(f, bx, by, a, b, c);
  },
  cathedral: (f, o, c) => {
    const { bx, by, a, b } = cell(o);
    const { st, style } = c;
    if (style === 'classical' || style === 'modern') {
      const n = box(f, bx, by, a - 1, b - 1, 11, { wall: st.stone, cols: shade(st.stone[1], -0.2), roof: 'flat', roofC: [st.stone[0], st.stone[0], st.stone[1]] });
      const d = box(f, bx, by - 5, 3, 3, 16, { wall: st.stone, roof: 'dome', roofC: ramp('#9ab0b8'), roofH: 5, win: { c: st.win, every: 4, top: 12 } });
      void n;
      line(f, d.top, up(d.top, 3), st.gold[0]);
      return up(d.top, 3);
    }
    return temple(f, bx, by, a, b, c, true);
  },
  granary: (f, o, c) => {
    const { bx, by } = cell(o);
    const { st, style } = c;
    const wall = style === 'industrial' || style === 'modern' ? ([hex('#d8dcdf'), hex('#a4aab0')] as [RGB, RGB]) : st.wall;
    box(f, bx + 2, by - 1, 3, 2, 5, { wall: style === 'medieval' ? [hex('#b07a4a'), hex('#80542e')] : wall, roof: 'gable', roofC: st.roofAlt, roofH: 3, door: hex('#2a1f15') });
    const s = box(f, bx - 3, by - 3, 2, 2, 10, { wall: [hex('#e6d6b0'), hex('#b8a47a')], roof: 'dome', roofC: style === 'modern' ? ramp('#b0b8c0') : st.roof, roofH: 2 });
    box(f, bx - 6, by - 2, 1, 1, 7, { wall: [hex('#e6d6b0'), hex('#b8a47a')], roof: 'dome', roofC: st.roof, roofH: 1 });
    return s.top;
  },
  barracks: (f, o, c) => {
    const { bx, by } = cell(o);
    const { st, team, style } = c;
    const k = box(f, bx, by - 1, 4, 2, 5, { wall: style === 'modern' ? [hex('#a3ad8c'), hex('#7d8866')] : style === 'industrial' ? st.wall : st.stone, roof: style === 'modern' ? 'flat' : 'gable', roofC: st.roofAlt, roofH: 2, win: { c: st.win, every: 3, top: 2 } });
    flag(f, k.R[0] + 1, k.R[1] - 1, 10, team);
    // spears / target
    f.set(bx - 6, by - 2, hex('#e8d8b0'));
    f.set(bx - 6, by - 3, hex('#c04030'));
    return [k.R[0] + 1, k.R[1] - 11];
  },
  library: (f, o, c) => civic(f, o, c, { cols: c.style !== 'fareast', roof: c.style === 'classical' ? 'gable' : undefined, roofC: c.style === 'classical' ? [c.st.stone[0], c.st.stone[0], c.st.stone[1]] : undefined }).top,
  university: (f, o, c) => {
    const k = civic(f, o, c, { h: 9 + c.tier, cols: c.style === 'classical' });
    const t = box(f, k.R[0] - 2, k.R[1] + 1, 2, 2, 17 + c.tier, { wall: c.st.stone, roof: c.style === 'medieval' || c.style === 'industrial' ? 'spire' : 'dome', roofC: c.st.roofAlt, roofH: 5, win: { c: c.st.win, every: 9, top: 12 } });
    return t.top;
  },
  marketplace: (f, o, c) => {
    const { bx, by } = cell(o);
    if (c.style === 'modern') {
      const k = box(f, bx, by - 1, 4, 4, 6, { wall: [hex('#e8e4dc'), hex('#b8b2a6')], roof: 'flat', roofC: ramp('#c0c6cc'), win: { c: hex('#8ec0e0'), every: 2, top: 2 } });
      rect(f, k.Bt[0] - 5, k.Bt[1] - 3, 6, 1, hex('#e04a3a'));
      return k.top;
    }
    const cols = [hex('#d8483a'), hex('#e8b830'), hex('#3a8ad0'), hex('#4aa060')];
    stall(f, bx - 4, by - 5, cols[0]!, hex('#6a4a2a'));
    stall(f, bx + 4, by - 5, cols[1]!, hex('#6a4a2a'));
    stall(f, bx, by - 1, cols[2]!, hex('#6a4a2a'));
    stall(f, bx - 7, by - 1, cols[3]!, hex('#6a4a2a'));
    return [bx, by - 12];
  },
  bank: (f, o, c) => civic(f, o, c, { cols: true, h: 9 + c.tier, roof: 'flat', roofC: c.st.gold, wall: c.st.stone }).top,
  stock_exchange: (f, o, c) => {
    const k = civic(f, o, c, { cols: true, h: 12 + c.tier * 2, roof: 'flat', roofC: c.st.stone.length ? [c.st.stone[0], c.st.stone[0], c.st.stone[1]] : undefined, wall: c.st.stone });
    const d = box(f, k.Bt[0], k.Bt[1] - 1, 2, 2, 2, { wall: c.st.stone, roof: 'dome', roofC: c.st.gold, roofH: 3 });
    return d.top;
  },
  courthouse: (f, o, c) => {
    const k = civic(f, o, c, { h: 8 + c.tier, cols: c.style === 'classical' });
    const t = box(f, k.Bt[0], k.Bt[1] + 1, 1, 1, 8, { wall: c.st.stone, roof: 'hip', roofC: c.st.roofAlt, roofH: 4 });
    f.set(t.Bt[0] - 1, t.Bt[1] - 3, hex('#fff6d8'));
    f.set(t.Bt[0], t.Bt[1] - 3, hex('#fff6d8'));
    return t.top;
  },
  aqueduct: (f, o, c) => {
    const { bx, by } = cell(o);
    const stone = c.style === 'modern' || c.style === 'industrial' ? ([hex('#c9ccc8'), hex('#9a9e9a')] as [RGB, RGB]) : c.st.stone;
    // a run of arches along the a axis
    const k = box(f, bx + 2, by - 4, 5, 1, 12, { wall: stone, roof: 'flat', roofC: [WATER[0], WATER[1], WATER[2]] });
    for (let i = 0; i < 3; i++) {
      const cx = k.B[0] - 2 - i * 3.3;
      const cy = k.B[1] - (2 + i * 3.3) / 2;
      for (let yy = 0; yy < 7; yy++) for (let xx = -1; xx <= 0; xx++) f.clear(cx + xx, cy - yy + xx / 2);
    }
    return k.top;
  },
  colosseum: (f, o, c) => {
    const [bx, by] = front(o);
    const cx = bx;
    const cy = by - 10;
    const stone = c.style === 'modern' ? c.st.wall : c.st.stone;
    // outer ring wall (ellipse band), sandy arena inside
    const rx = 16;
    const ry = 8;
    for (let h = 0; h < 9; h++)
      ellipse(f, cx, cy - h, rx, ry, (dx, dy) => {
        if (h === 8) return dy < 0 ? shade(stone[0], 0.1) : stone[0];
        const arch = h > 1 && h < 6 && Math.round((Math.atan2(dy, dx) + Math.PI) * 5) % 2 === 0 && dy > 0;
        return arch ? shade(stone[1], -0.4) : dx < 0 ? stone[0] : stone[1];
      });
    ellipse(f, cx, cy - 8, rx - 3, ry - 2, shade(stone[1], -0.15));
    ellipse(f, cx, cy - 7, rx - 6, ry - 4, hex('#e0c890'));
    return [cx, cy - 17];
  },
  harbor: (f, o, c) => {
    const { bx, by } = cell(o);
    const wood: [RGB, RGB] = [hex('#a8784a'), hex('#7a5230')];
    box(f, bx, by + 1, 5, 2, 1, { wall: wood, roof: 'flat', roofC: [hex('#c09060'), hex('#b08050'), hex('#805a38')] });
    // boat
    const x = bx - 4;
    const y = by - 2;
    fillPoly(f, [[x - 4, y], [x + 4, y], [x + 3, y + 2], [x - 3, y + 2]], hex('#8a5a30'));
    line(f, [x, y], [x, y - 7], hex('#5a3818'));
    fillPoly(f, [[x + 1, y - 7], [x + 5, y - 2], [x + 1, y - 2]], hex('#f4ecd8'));
    const k = box(f, bx + 4, by - 3, 2, 2, 5, { wall: c.st.wall, roof: 'gable', roofC: c.st.roofAlt, roofH: 2 });
    return k.top;
  },
  port: (f, o, c) => {
    const { bx, by } = cell(o);
    box(f, bx, by, 4, 4, 1, { wall: [hex('#a0a4a8'), hex('#70767c')], roof: 'flat' });
    const cols = [hex('#c84a3a'), hex('#3a7ac0'), hex('#e0a830')];
    for (let i = 0; i < 3; i++) box(f, bx - 3 + i * 3, by - 3 + (i % 2) * 2, 2, 1, 3, { wall: [cols[i]!, shade(cols[i]!, -0.3)], roof: 'flat' });
    // crane
    pole(f, bx + 4, by - 3, 16, [hex('#e0b030'), hex('#b08820')]);
    line(f, [bx + 4, by - 19], [bx - 6, by - 17], hex('#e0b030'));
    line(f, [bx - 5, by - 17], [bx - 5, by - 10], hex('#4a4a50'));
    return [bx + 4, by - 20];
  },
  offshore_platform: (f, o) => {
    const { bx, by } = cell(o);
    for (const dx of [-4, 4]) pole(f, bx + dx, by, 6, [hex('#8a8e94'), hex('#5a5e64')]);
    const k = box(f, bx, by - 6, 3, 3, 3, { wall: [hex('#c0c4c8'), hex('#8a8e94')], roof: 'flat' });
    pole(f, k.top[0] + 2, k.top[1], 10, [hex('#d0a030'), hex('#a07820')]);
    return [k.top[0], k.top[1] - 10];
  },
  coastal_defense: (f, o, c) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 3, 3, 4, { wall: [hex('#a8aca0'), hex('#7c8074')], roof: 'flat', roofC: ramp('#8c9084') });
    line(f, [k.top[0], k.top[1] - 1], [k.top[0] + 7, k.top[1] - 4], hex('#3a3c40'));
    line(f, [k.top[0], k.top[1]], [k.top[0] + 7, k.top[1] - 3], hex('#3a3c40'));
    void c;
    return k.top;
  },
  factory: (f, o, c) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 4, 3, 7, { wall: c.style === 'modern' ? [hex('#c8ccd0'), hex('#9098a0')] : [hex('#bf6a4c'), hex('#8c4634')], roof: 'saw', roofC: ramp('#646c78'), win: { c: hex('#f2d68c'), every: 3, top: 3 } });
    chimney(f, c, k.Tt[0] + 2, k.Tt[1] + 2, 12);
    return [k.Tt[0] + 2, k.Tt[1] - 10];
  },
  mfg_plant: (f, o, c) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 4, 4, 9, { wall: [hex('#b8bcc0'), hex('#868c94')], roof: 'saw', roofC: ramp('#5a626e'), win: { c: hex('#f2d68c'), every: 2, top: 3 } });
    chimney(f, c, k.Tt[0] - 2, k.Tt[1] + 2, 14, [hex('#d0d0d0'), hex('#9a9a9a')]);
    chimney(f, c, k.Tt[0] + 3, k.Tt[1] + 3, 11, [hex('#d0d0d0'), hex('#9a9a9a')]);
    return [k.Tt[0], k.Tt[1] - 12];
  },
  power_plant: (f, o, c) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 4, 3, 8, { wall: [hex('#a8604a'), hex('#7a4030')], roof: 'flat', roofC: ramp('#5f6670'), win: { c: hex('#f2d68c'), every: 4, top: 3 } });
    chimney(f, c, k.Tt[0] - 2, k.Tt[1] + 1, 14);
    chimney(f, c, k.Tt[0] + 3, k.Tt[1] + 2, 14);
    return [k.Tt[0], k.Tt[1] - 12];
  },
  nuclear_plant: (f, o, c) => {
    const { bx, by } = cell(o);
    // cooling tower: a waisted cylinder
    for (let h = 0; h < 16; h++) {
      const t = h / 15;
      const rx = 6 - Math.sin(t * Math.PI * 0.8) * 2;
      ellipse(f, bx - 1, by - 4 - h, rx, rx / 2, (dx) => (dx < -0.2 ? hex('#e4e6e8') : dx > 0.4 ? hex('#a8acb0') : hex('#caced2')));
    }
    ellipse(f, bx - 1, by - 20, 4.5, 2, hex('#6a6e74'));
    c.emit(bx - 1, by - 23, 'steam');
    box(f, bx + 5, by - 1, 2, 2, 6, { wall: [hex('#d8dce0'), hex('#a0a6ac')], roof: 'dome', roofC: ramp('#c0c6cc'), roofH: 2 });
    return [bx - 1, by - 22];
  },
  hydro_plant: (f, o, c) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 4, 2, 7, { wall: [hex('#c9ccc8'), hex('#9a9e9a')], roof: 'flat', roofC: ramp('#8a8e92') });
    for (let i = 0; i < 3; i++) line(f, [k.B[0] + 2 + i * 2, k.B[1] - 1 - i], [k.B[0] + 2 + i * 2, k.B[1] + 2 - i], WATER[0]);
    void c;
    return k.top;
  },
  solar_plant: (f, o) => {
    const { bx, by } = cell(o);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 2; j++) {
        const x = bx - 5 + i * 5 - j * 3;
        const y = by - 3 - i * 2.5 + j * 3 - 2;
        fillPoly(f, [[x - 2, y], [x + 2, y - 2], [x + 3, y], [x - 1, y + 2]], (px, py) => ((px + py) % 3 === 0 ? hex('#6a9ad8') : hex('#2a4a88')));
      }
    return [bx, by - 12];
  },
  recycling: (f, o, c) => {
    const k = civic(f, o, c, { h: 6, roof: 'flat', roofC: ramp('#5aa05a'), wall: [hex('#d8dcd0'), hex('#a8ac9c')] });
    return k.top;
  },
  airport: (f, o) => {
    const [bx, by] = front(o);
    // runway along the a axis
    fillPoly(f, [[bx - 2, by - 3], [bx - 30, by - 17], [bx - 22, by - 21], [bx + 6, by - 7]], hex('#4a4d52'));
    for (let i = 0; i < 6; i++) f.set(bx - 4 - i * 4, by - 7 - i * 2, hex('#e8e8e0'));
    const t = box(f, bx + 10, by - 10, 2, 2, 14, { wall: [hex('#dde2e7'), hex('#a4aeb9')], roof: 'flat', roofC: ramp('#5d9ed2') });
    box(f, bx + 2, by - 14, 4, 2, 5, { wall: [hex('#dde2e7'), hex('#a4aeb9')], roof: 'flat', roofC: ramp('#b9c1c9') });
    // plane
    const px = bx - 14;
    const py = by - 12;
    line(f, [px - 4, py + 2], [px + 4, py - 2], hex('#f4f6f8'));
    line(f, [px - 1, py - 2], [px + 2, py + 2], hex('#dde2e7'));
    return t.top;
  },
  police: (f, o, c) => {
    const k = civic(f, o, c, { h: 7, roof: 'flat', wall: [hex('#dde2e7'), hex('#a4aeb9')], roofC: ramp('#3a5a98') });
    f.set(k.top[0], k.top[1] - 1, hex('#4a8aff'));
    f.set(k.top[0] + 1, k.top[1] - 1, hex('#ff4a4a'));
    return up(k.top, 1);
  },
  clinic: (f, o, c) => {
    const k = civic(f, o, c, { h: 9, roof: 'flat', wall: [hex('#f2f4f6'), hex('#c0c6cc')], roofC: ramp('#dde2e7') });
    const x = k.top[0];
    const y = k.top[1];
    line(f, [x - 2, y], [x + 2, y], hex('#d83a3a'));
    line(f, [x, y - 2], [x, y + 2], hex('#d83a3a'));
    return k.top;
  },
  research_lab: (f, o, c) => {
    const k = civic(f, o, c, { h: 8, roof: 'flat', wall: [hex('#e6e8ea'), hex('#aeb4ba')] });
    const d = box(f, k.Bt[0] + 2, k.Bt[1] - 1, 2, 2, 2, { wall: [hex('#e6e8ea'), hex('#aeb4ba')], roof: 'dome', roofC: ramp('#c8ccd0'), roofH: 3 });
    line(f, [d.top[0] - 1, d.top[1] + 1], [d.top[0] + 1, d.top[1] - 1], hex('#2a2c30'));
    return d.top;
  },
  atomics_lab: (f, o, c) => {
    const k = civic(f, o, c, { h: 7, roof: 'dome', wall: [hex('#e6e8ea'), hex('#aeb4ba')], roofC: ramp('#9aa4ae') });
    f.set(k.top[0], k.top[1] + 2, hex('#f2d030'));
    return k.top;
  },
  sam_battery: (f, o) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 3, 3, 3, { wall: [hex('#8c9474'), hex('#646a52')], roof: 'flat', roofC: ramp('#76805e') });
    for (let i = 0; i < 2; i++) line(f, [k.top[0] - 2 + i * 3, k.top[1]], [k.top[0] + i * 3, k.top[1] - 6], hex('#e8e8e0'));
    return [k.top[0], k.top[1] - 6];
  },
  sdi: (f, o) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 3, 3, 4, { wall: [hex('#d8dce0'), hex('#a0a6ac')], roof: 'flat' });
    ellipse(f, k.top[0], k.top[1] - 6, 5, 3, (dx, dy) => (dx + dy < 0 ? hex('#f0f2f4') : hex('#b8bec4')));
    line(f, k.top, [k.top[0], k.top[1] - 4], hex('#6a6e74'));
    return [k.top[0], k.top[1] - 9];
  },
  mass_transit: (f, o, c) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 4, 2, 6, { wall: [hex('#dde2e7'), hex('#a4aeb9')], roof: 'gableA', roofC: ramp('#5d9ed2'), roofH: 3 });
    box(f, bx - 6, by - 1, 3, 1, 3, { wall: [hex('#e8c040'), hex('#b89020')], roof: 'flat', win: { c: hex('#2a3a4a'), every: 2, top: 1 } });
    void c;
    return k.top;
  },
  supermarket: (f, o) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 4, 4, 5, { wall: [hex('#f0ece4'), hex('#c0b8aa')], roof: 'flat', roofC: ramp('#c8ccd0'), win: { c: hex('#8ec0e0'), every: 2, top: 2 } });
    rect(f, k.Bt[0] + 1, k.Bt[1] - 1, 6, 1, hex('#3aa060'));
    return k.top;
  },
  sewer: (f, o, c) => {
    const { bx, by } = cell(o);
    const k = box(f, bx, by - 1, 3, 3, 4, { wall: c.style === 'modern' ? [hex('#c8ccd0'), hex('#9098a0')] : [hex('#bf6a4c'), hex('#8c4634')], roof: 'flat', roofC: ramp('#646c78') });
    line(f, [k.R[0], k.R[1] - 2], [k.R[0] + 4, k.R[1]], hex('#70767c'));
    return k.top;
  },
};

/* --- wonders (2×2, or squeezed into 1×1) --- */

function statue(f: Buf, x: number, y: number, h: number, col: Ramp, torch: boolean, c: PaintCtx): Pt {
  // legs
  line(f, [x - 1, y], [x - 1, y - h * 0.35], col[1]);
  line(f, [x + 1, y], [x + 1, y - h * 0.35], col[2]);
  // body
  rect(f, x - 2, y - h * 0.75, 2, h * 0.42, col[0]);
  rect(f, x, y - h * 0.75, 2, h * 0.42, col[1]);
  // head
  rect(f, x - 1, y - h * 0.9, 2, 2, col[0]);
  // raised arm
  line(f, [x + 2, y - h * 0.72], [x + 3, y - h], col[1]);
  if (torch) {
    f.set(x + 3, y - h - 1, hex('#ffd24a'));
    f.set(x + 3, y - h - 2, hex('#ff9a2a'));
    c.emit(x + 3, y - h - 2, 'fire');
  }
  return [x, y - h - 3];
}

function stepped(f: Buf, bx: number, by: number, a: number, b: number, steps: number, stepH: number, wall: [RGB, RGB], topC: Ramp, green = false): Corners {
  let y = by;
  let k: Corners = box(f, bx, y, a, b, stepH, { wall, roof: 'flat', roofC: topC });
  for (let i = 1; i < steps && a - i > 0 && b - i > 0; i++) {
    y -= stepH + 2;
    k = box(f, bx, y, a - i, b - i, stepH, { wall, roof: 'flat', roofC: topC });
    if (green) {
      // hanging vines
      for (let s = 1; s < 2 * (a - i); s += 2) f.set(bx - s, y - Math.ceil(s / 2) - stepH + 1, hex('#3f8a3a'));
      for (let s = 1; s < 2 * (b - i); s += 2) f.set(bx + s, y - Math.ceil(s / 2) - stepH + 1, hex('#2f6a2a'));
    }
  }
  return k;
}

const WONDER_PAINT: Record<string, (f: Buf, bx: number, by: number, a: number, b: number, c: PaintCtx) => Pt> = {
  pyramids: (f, bx, by, a, b) => {
    const k = box(f, bx, by, a, b, 0, { wall: [hex('#e8cf92'), hex('#c4a468')], roof: 'hip', roofC: [hex('#f0dca4'), hex('#dcc084'), hex('#b09058')], roofH: Math.round((a + b) * 1.3) });
    return k.top;
  },
  sun_temple: (f, bx, by, a, b, c) => {
    const k = stepped(f, bx, by, a, b, 4, 4, [hex('#c8b48a'), hex('#9a8660')], [hex('#d8c49a'), hex('#c8b48a'), hex('#9a8660')]);
    const s = box(f, k.Bt[0], k.Bt[1], 2, 2, 4, { wall: [hex('#e0c040'), hex('#b09020')], roof: 'flat', roofC: c.st.gold, door: hex('#2a1f15') });
    return s.top;
  },
  hanging_gardens: (f, bx, by, a, b) => {
    const k = stepped(f, bx, by, a, b, 4, 4, [hex('#e0c890'), hex('#b09a68')], ramp('#5b9a44'), true);
    return k.top;
  },
  great_wall: (f, bx, by, a, b) => {
    const wall: [RGB, RGB] = [hex('#c8bca4'), hex('#948a74')];
    const k = box(f, bx - 2 * b + 2, by - b + 1, a, 1, 8, { wall, roof: 'flat' });
    for (let s = 0; s < 2 * a; s += 3) f.set(k.Bt[0] - s, k.Bt[1] - s / 2 - 1, wall[0]);
    box(f, k.L[0] + 3, k.L[1] + 1, 2, 2, 13, { wall, roof: 'hip', roofC: ramp('#8a5a3a'), roofH: 4 });
    const t = box(f, k.B[0] + 1, k.B[1] + 1, 2, 2, 13, { wall, roof: 'hip', roofC: ramp('#8a5a3a'), roofH: 4 });
    return t.top;
  },
  colossus: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by, Math.min(a, 4), Math.min(b, 4), 4, { wall: [hex('#d8d0c0'), hex('#a8a090')], roof: 'flat' });
    return statue(f, k.top[0], k.top[1] + 1, 26, ramp('#c08a3a'), true, c);
  },
  liberty: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by, Math.min(a, 5), Math.min(b, 5), 7, { wall: [hex('#d8d0c0'), hex('#a8a090')], roof: 'flat' });
    return statue(f, k.top[0], k.top[1] + 1, 24, ramp('#6cb8a0'), true, c);
  },
  lighthouse: (f, bx, by, a, b, c) => {
    box(f, bx, by, Math.min(a, 5), Math.min(b, 5), 5, { wall: [hex('#d8d0c0'), hex('#a8a090')], roof: 'flat' });
    const t = box(f, bx, by - 5, 3, 3, 16, { wall: [hex('#f0ece0'), hex('#c0b8a8')], roof: 'flat', win: { c: hex('#2a1f15'), every: 9, top: 8 } });
    const t2 = box(f, bx, by - 22, 2, 2, 10, { wall: [hex('#f0ece0'), hex('#c0b8a8')], roof: 'flat' });
    const l = box(f, bx, by - 33, 1, 1, 3, { wall: [hex('#ffd24a'), hex('#e09a2a')], roof: 'hip', roofC: ramp('#8a5a3a'), roofH: 3 });
    c.emit(bx, by - 35, 'light');
    void t;
    void t2;
    return l.top;
  },
  oracle: (f, bx, by, a, b, c) => {
    box(f, bx, by, a, b, 2, { wall: c.st.stone.length ? [hex('#ece6d8'), hex('#bcb4a2')] : c.st.stone, roof: 'flat' });
    const k = box(f, bx, by - 3, a - 2, b - 2, 10, { wall: [hex('#f2ede2'), hex('#c8bfab')], cols: hex('#9a927e'), roof: 'gable', roofC: [hex('#f2ede2'), hex('#e0d8c4'), hex('#bcb4a2')], roofH: 4 });
    return k.top;
  },
  great_library: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by, a - 1, b - 1, 12, { wall: [hex('#f0e8d4'), hex('#c4b898')], cols: hex('#9a8a6a'), roof: 'flat', roofC: [hex('#f4ecd8'), hex('#e8dcc0'), hex('#b8a888')] });
    const d = box(f, k.Bt[0] + 2 * (b - 1) - 2 * 3 - 1, k.Bt[1] - (b - 1) + 3 - 2, 3, 3, 3, { wall: [hex('#f0e8d4'), hex('#c4b898')], roof: 'dome', roofC: c.st.gold, roofH: 5 });
    return d.top;
  },
  michelangelo: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by, a - 1, b - 1, 12, { wall: [hex('#ece4d0'), hex('#bcb094')], cols: hex('#9a8e70'), roof: 'flat' });
    const d = box(f, bx, by - 6, 4, 4, 18, { wall: [hex('#ece4d0'), hex('#bcb094')], roof: 'dome', roofC: ramp('#8aa4b0'), roofH: 7, win: { c: hex('#4a3a2a'), every: 3, top: 14 } });
    line(f, d.top, up(d.top, 4), c.st.gold[0]);
    void k;
    return up(d.top, 4);
  },
  copernicus: (f, bx, by, a, b) => {
    box(f, bx, by, a - 2, b - 2, 6, { wall: [hex('#d8d0c0'), hex('#a8a090')], roof: 'flat' });
    const t = box(f, bx, by - 4, 3, 3, 18, { wall: [hex('#d8d0c0'), hex('#a8a090')], roof: 'dome', roofC: ramp('#7a8aa0'), roofH: 5, win: { c: hex('#2a1f15'), every: 9, top: 10 } });
    line(f, [t.top[0], t.top[1] + 4], [t.top[0] + 5, t.top[1] - 2], hex('#c8a040'));
    return t.top;
  },
  newton: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by, a - 1, b - 1, 10, { wall: [hex('#e6dcc8'), hex('#b4a890')], roof: 'flat', win: { c: hex('#4a3a2a'), every: 3, rows: 2, top: 3, gap: 4 } });
    const d = box(f, k.Bt[0], k.Bt[1] - 1, 3, 3, 3, { wall: [hex('#e6dcc8'), hex('#b4a890')], roof: 'dome', roofC: c.st.gold, roofH: 5 });
    line(f, [d.top[0] - 2, d.top[1] + 4], [d.top[0] + 6, d.top[1] - 3], hex('#5a4a3a'));
    return d.top;
  },
  shakespeare: (f, bx, by, a, b, c) => {
    const cx = bx;
    const cy = by - (a + b) / 2 - 1;
    const rx = a + b - 2;
    for (let h = 0; h < 11; h++)
      ellipse(f, cx, cy - h, rx, rx / 2, (dx) => (h === 10 ? hex('#e8dcc0') : dx < 0 ? hex('#f0e4c8') : hex('#b8a47a')));
    ellipse(f, cx, cy - 10, rx - 3, rx / 2 - 1.5, hex('#6a4a2a'));
    for (let s = -rx + 2; s < rx - 1; s += 4) line(f, [cx + s, cy - 1 + Math.abs(s) * 0.0], [cx + s, cy - 9], hex('#6a4a2a'));
    flag(f, cx, cy - 11 - rx / 2, 8, c.team);
    return [cx, cy - rx / 2 - 20];
  },
  marco_polo: (f, bx, by, a, b, c) => {
    const wall: [RGB, RGB] = [hex('#e8d4a8'), hex('#b89c6c')];
    box(f, bx, by, a, b, 6, { wall, roof: 'flat', roofC: [hex('#e8d4a8'), hex('#c8b080'), hex('#a08858')] });
    for (const [dx, dy] of [
      [-2 * a + 4, -a + 2],
      [2 * b - 4, -b + 2],
      [0, 0],
    ])
      box(f, bx + dx!, by + dy! - 6, 2, 2, 3, { wall, roof: 'dome', roofC: ramp('#4aa0a8'), roofH: 3 });
    const d = box(f, bx, by - 6 - (a + b) / 2, 3, 3, 4, { wall, roof: 'dome', roofC: ramp('#4aa0a8'), roofH: 5 });
    void c;
    return d.top;
  },
  crossroads: (f, bx, by, a, b, c) => {
    const wall: [RGB, RGB] = [hex('#e8d4a8'), hex('#b89c6c')];
    const cols = [hex('#d8483a'), hex('#e8b830'), hex('#3a8ad0')];
    box(f, bx, by, a - 1, b - 1, 5, { wall, roof: 'flat', roofC: [hex('#e8d4a8'), hex('#d8c090'), hex('#a08858')], cols: hex('#8a6a3a') });
    for (let i = 0; i < 3; i++) stall(f, bx - 6 + i * 6, by - 10 + (i % 2) * 2, cols[i]!, hex('#6a4a2a'));
    const d = box(f, bx, by - 12, 2, 2, 4, { wall, roof: 'dome', roofC: c.st.gold, roofH: 4 });
    return d.top;
  },
  sun_tzu: (f, bx, by, a, b, c) => {
    const wall: [RGB, RGB] = [hex('#c8bca4'), hex('#948a74')];
    box(f, bx, by, a, b, 3, { wall, roof: 'flat', roofC: [hex('#d8c8a0'), hex('#c8b890'), hex('#a09070')] });
    const t = box(f, bx - 4, by - 6, 3, 3, 14, { wall, roof: 'pagoda', roofC: ramp('#8a3a2a'), roofH: 4, eave: 1 });
    flag(f, bx + 6, by - 5, 12, c.team);
    flag(f, bx + 10, by - 7, 10, c.team);
    return t.top;
  },
  leonardo: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by, a - 2, b - 2, 9, { wall: [hex('#e8d8b8'), hex('#b8a47c')], roof: 'gable', roofC: ramp('#b0583a'), roofH: 4, beams: hex('#6a4a2a') });
    // windmill-like gear on the roof
    const cx = k.top[0];
    const cy = k.top[1] - 6;
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + 0.4;
      line(f, [cx, cy], [cx + Math.cos(ang) * 7, cy + Math.sin(ang) * 7], hex('#7a5a3a'));
    }
    ellipse(f, cx, cy, 2, 2, c.st.gold[1]);
    return [cx, cy - 8];
  },
  adam_smith: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by, a - 1, b - 1, 14, { wall: [hex('#f0ebe0'), hex('#c4bca8')], cols: hex('#9a927e'), roof: 'flat', roofC: c.st.gold });
    return k.top;
  },
  darwin: (f, bx, by, a, b) => ship(f, bx, by, a, b, false),
  magellan: (f, bx, by, a, b) => ship(f, bx, by, a, b, true),
  suffrage: (f, bx, by, a, b, c) => {
    box(f, bx, by, Math.min(a, 4), Math.min(b, 4), 3, { wall: [hex('#d8d0c0'), hex('#a8a090')], roof: 'flat' });
    const k = box(f, bx, by - 3, 1, 1, 22, { wall: [hex('#f0ece0'), hex('#b8b0a0')], roof: 'hip', roofC: ramp('#e8e0cc'), roofH: 3 });
    flag(f, bx + 6, by - 3, 10, c.team);
    return k.top;
  },
  eiffel: (f, bx, by) => {
    const iron = hex('#6a5a4a');
    const hi = hex('#8a7a66');
    const H = 44;
    for (let y = 0; y < H; y++) {
      const w = Math.round(12 * Math.pow(1 - y / H, 1.8)) + 1;
      f.set(bx - w, by - y, hi);
      f.set(bx + w, by - y, iron);
      if (y % 4 === 0) line(f, [bx - w, by - y], [bx + w, by - y], y % 8 === 0 ? hi : iron);
      if (y % 8 === 2) line(f, [bx - w, by - y], [bx + w, by - y - 4], iron, 200);
    }
    for (let x = -7; x <= 7; x++) if (Math.abs(x) > 4) f.set(bx + x, by - 10, hi);
    return [bx, by - H - 2];
  },
  hoover: (f, bx, by, a, b) => {
    const k = box(f, bx, by, a, 2, 14, { wall: [hex('#d8d8d0'), hex('#a8a8a0')], roof: 'flat', roofC: ramp('#c0c0b8') });
    for (let i = 0; i < 4; i++) line(f, [k.B[0] - 3 - i * 4, k.B[1] - 1 - i * 2], [k.B[0] - 3 - i * 4, k.B[1] - 12 - i * 2], hex('#b8b8b0'));
    fillPoly(f, [k.Lt, k.Tt, [k.Tt[0], k.Tt[1] - 1], [k.Lt[0], k.Lt[1] - 1]], WATER[0]);
    void b;
    return k.top;
  },
  apollo: (f, bx, by, a, b, c) => {
    box(f, bx, by, a - 1, b - 1, 2, { wall: [hex('#b8bcc0'), hex('#868c94')], roof: 'flat' });
    const x = bx;
    const y = by - 4;
    // gantry
    for (let h = 0; h < 30; h += 3) line(f, [x + 6, y - h], [x + 9, y - h - 3], hex('#c84a3a'));
    pole(f, x + 8, y, 32, [hex('#d85a4a'), hex('#a83a2a')]);
    // rocket
    rect(f, x - 2, y - 30, 2, 28, hex('#f4f6f8'));
    rect(f, x, y - 30, 2, 28, hex('#c0c6cc'));
    fillPoly(f, [[x - 2, y - 30], [x + 2, y - 30], [x, y - 36]], hex('#e8ecf0'));
    rect(f, x - 2, y - 18, 4, 1, hex('#2a2c30'));
    fillPoly(f, [[x - 2, y - 6], [x - 5, y - 1], [x - 2, y - 2]], hex('#c84a3a'));
    fillPoly(f, [[x + 2, y - 6], [x + 5, y - 1], [x + 2, y - 2]], hex('#a83a2a'));
    void c;
    return [x, y - 38];
  },
  manhattan: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by, a - 1, b - 1, 7, { wall: [hex('#c8ccc0'), hex('#989c90')], roof: 'flat', roofC: ramp('#a8aca0') });
    const d = box(f, k.Bt[0], k.Bt[1] - 1, 4, 4, 4, { wall: [hex('#c8ccc0'), hex('#989c90')], roof: 'dome', roofC: ramp('#d8dcd0'), roofH: 6 });
    c.emit(d.top[0], d.top[1] - 2, 'steam');
    return d.top;
  },
  united_nations: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by - 2, 2, b - 2, 36, { wall: [hex('#a8d0e8'), hex('#6a9ec4')], roof: 'flat', roofC: ramp('#dde2e7'), win: { c: hex('#e8f6ff'), c2: hex('#8ab8d8'), every: 2, rows: 12, top: 2, gap: 3 } });
    const cols = [hex('#d83a3a'), hex('#3a7ad8'), hex('#e8c030'), hex('#3aa060'), hex('#f4f4f4')];
    for (let i = 0; i < 5; i++) {
      const x = bx - 2 * a + 4 + i * 3;
      const y = by - a + 3 + i * 1.5;
      line(f, [x, y], [x, y - 7], hex('#8a8e94'));
      rect(f, x + 1, y - 7, 2, 2, cols[i]!);
    }
    void c;
    return k.top;
  },
  cure: (f, bx, by, a, b) => {
    const k = box(f, bx, by, a - 1, b - 1, 16, { wall: [hex('#f2f4f6'), hex('#c0c6cc')], roof: 'flat', roofC: ramp('#dde2e7'), win: { c: hex('#8ec0e0'), every: 2, rows: 4, top: 3, gap: 3 } });
    const [x, y] = k.top;
    rect(f, x - 3, y - 1, 7, 2, hex('#d83a3a'));
    rect(f, x - 0, y - 4, 2, 8, hex('#d83a3a'));
    return k.top;
  },
  seti: (f, bx, by) => {
    box(f, bx, by, 3, 3, 3, { wall: [hex('#d8dce0'), hex('#a0a6ac')], roof: 'flat' });
    pole(f, bx, by - 3, 8, [hex('#a0a6ac'), hex('#70767c')]);
    ellipse(f, bx - 1, by - 17, 12, 6, (dx, dy) => (dy < 0.1 && dx < 0.3 ? hex('#f4f6f8') : hex('#b8bec4')));
    ellipse(f, bx - 2, by - 17.5, 9, 4, hex('#d8dce0'));
    line(f, [bx - 2, by - 17], [bx + 3, by - 26], hex('#70767c'));
    return [bx, by - 27];
  },
  ironworks: (f, bx, by, a, b, c) => {
    const k = box(f, bx, by, a - 1, b - 2, 10, { wall: [hex('#8a5a44'), hex('#5a3a2c')], roof: 'gable', roofC: ramp('#50545c'), roofH: 4, win: { c: hex('#ff9a2a'), every: 3, top: 3 } });
    chimney(f, c, k.Tt[0] + 2, k.Tt[1] + 1, 18, [hex('#7a4a3a'), hex('#4a2a1e')]);
    c.emit(k.B[0] + 3, k.B[1] - 6, 'fire');
    return [k.Tt[0] + 2, k.Tt[1] - 17];
  },
  verdant: (f, bx, by, a, b) => {
    const k = box(f, bx, by - 2, 4, 4, 4, { wall: [hex('#c8e4f0'), hex('#8ab8d0')], roof: 'dome', roofC: [hex('#e0f4fc'), hex('#a8d8ec'), hex('#6aa8c8')], roofH: 7 });
    for (const [dx, dy] of [
      [-2 * a + 6, -a + 3],
      [2 * b - 6, -b + 3],
      [-4, 2],
      [6, 1],
    ]) {
      const x = bx + dx!;
      const y = by + dy!;
      ellipse(f, x, y - 6, 4, 4, (ex, ey) => (ex + ey < -0.4 ? hex('#6ab04a') : ex + ey > 0.5 ? hex('#2f6a2a') : hex('#4a8a3a')));
      line(f, [x, y], [x, y - 2], hex('#5a3818'));
    }
    return k.top;
  },
};

function ship(f: Buf, bx: number, by: number, a: number, b: number, big: boolean): Pt {
  // quay + a tall ship
  box(f, bx, by, a, Math.max(1, Math.floor(b / 3)), 2, { wall: [hex('#b8a080'), hex('#8a7456')], roof: 'flat' });
  const x = bx - a + 3;
  const y = by - 5;
  const len = big ? 13 : 10;
  fillPoly(f, [[x - len, y - 3], [x + len, y - 3], [x + len - 3, y + 2], [x - len + 3, y + 2]], hex('#7a4a28'));
  line(f, [x - len, y - 3], [x + len, y - 3], hex('#c8a060'));
  const masts = big ? [-7, 0, 7] : [-5, 4];
  for (const m of masts) {
    line(f, [x + m, y - 3], [x + m, y - 20], hex('#5a3818'));
    for (let s = 0; s < 3; s++) rect(f, x + m - 4 + s, y - 19 + s * 5, 9 - 2 * s, 4, s % 2 ? hex('#e8e0cc') : hex('#f8f4e8'));
  }
  return [x, y - 22];
}

function wonderPainter(o: CvObject, f: Buf, c: PaintCtx): Pt {
  const [bx, by] = front(o);
  const a = 5 * o.w - 1;
  const b = 5 * o.h - 1;
  const p = WONDER_PAINT[o.id];
  if (p) return p(f, bx, by - 1, a, b, c);
  // Generic landmark: a gilded monument hall.
  const k = box(f, bx, by - 1, a - 1, b - 1, 10, { wall: [hex('#f0ebe0'), hex('#c4bca8')], cols: hex('#9a927e'), roof: 'hip', roofC: c.st.gold, roofH: 6 });
  return k.top;
}

function pickPainter(o: CvObject): Painter {
  if (o.kind === 'house') return house;
  if (o.id === 'tree') return tree;
  if (o.id === 'garden') return garden;
  if (o.kind === 'wonder') return (f, oo, c) => wonderPainter(oo, f, c);
  return IMPROVEMENT[o.id] ?? ((f, oo, c) => civic(f, oo, c).top);
}

/* ------------------------------------------------------------------ */
/* Animation overlay                                                   */
/* ------------------------------------------------------------------ */

/**
 * Paint the moving bits (smoke, steam, fire flicker, a lighthouse beam, water glints,
 * walkers on the roads) for frame `t` (0,1,2…) on top of `scene.rgba` into `out`.
 */
export function animateCityView(scene: CvScene, out: Uint8ClampedArray, t: number): void {
  out.set(scene.rgba);
  const f = new Buf(scene.w, scene.h);
  f.d = out;
  const rnd = cvRng(0x9e3779b9 ^ t);
  for (const e of scene.emitters) {
    if (e.kind === 'smoke' || e.kind === 'steam') {
      const col: RGB = e.kind === 'smoke' ? hex('#8a8680') : hex('#f4f4f2');
      for (let k = 0; k < 4; k++) {
        const age = (t * 0.5 + k * 3 + e.x) % 12;
        const x = e.x + Math.sin((age + e.y) * 0.6) * 1.5 + age * 0.4;
        const y = e.y - age * 1.6;
        const a = Math.max(0, 200 - age * 16);
        const r = 1 + age / 5;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) f.set(x + dx, y + dy, col, a);
      }
    } else if (e.kind === 'fire') {
      const fl = (t + e.x) % 3;
      f.set(e.x, e.y - 1, fl ? hex('#ffd24a') : hex('#fff3a8'));
      f.set(e.x + (fl === 2 ? 1 : 0), e.y - 2, hex('#ff9a2a'));
    } else if (e.kind === 'sparkle') {
      const ph = (t + e.x * 3) % 16;
      if (ph < 5) {
        const r = ph < 3 ? ph : 5 - ph;
        const c = hex('#fff3b0');
        f.set(e.x, e.y, hex('#ffffff'));
        for (let i = 1; i <= r; i++) {
          f.set(e.x - i, e.y, c, 230 - i * 50);
          f.set(e.x + i, e.y, c, 230 - i * 50);
          f.set(e.x, e.y - i, c, 230 - i * 50);
          f.set(e.x, e.y + i, c, 230 - i * 50);
        }
      }
    } else if (e.kind === 'light') {
      if (t % 8 < 4) for (let i = 1; i < 14; i++) f.set(e.x + (t % 8 < 2 ? i : -i), e.y + i * 0.2, hex('#fff3a8'), 180 - i * 12);
    }
  }
  for (const w of scene.water) {
    if (rnd() < 0.3) {
      const x = w[0] - 6 + Math.floor(rnd() * 12);
      const y = w[1] - 2 + Math.floor(rnd() * 4);
      if (scene.owner[y * scene.w + x] === -1) {
        f.set(x, y, WATER[0]);
        f.set(x + 1, y, hex('#e8f6ff'));
      }
    }
  }
  const people: RGB[] = [hex('#c84a3a'), hex('#3a6ac0'), hex('#e8c040'), hex('#f4f0e8'), hex('#4a9a5a')];
  scene.walkers.forEach((w, wi) => {
    for (let k = 0; k < 4; k++) {
      const len = 60;
      const p = (((t * 0.6 + k * (len / 4) + wi * 7) % len) / len) * (k % 2 ? 1 : -1);
      const u = p < 0 ? 1 + p : p;
      const x = w.a[0] + (w.b[0] - w.a[0]) * u + (k % 2 ? 1 : -1);
      const y = w.a[1] + (w.b[1] - w.a[1]) * u - 1;
      const i = Math.round(y) * scene.w + Math.round(x);
      if (scene.owner[i] !== -1) continue;
      f.set(x, y, people[(k + wi) % people.length]!);
      f.set(x, y - 1, hex('#e8b890'));
    }
  });
}
