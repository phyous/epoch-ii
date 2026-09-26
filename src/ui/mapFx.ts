/**
 * Map atmosphere helpers for MapRenderer (design tasks 12, 17, 30, 31):
 *   - terra incognita: abyss ground with a soft radial light and a faint brass chart hatch,
 *     plus per-direction feather masks that fade explored land into it;
 *   - white silhouettes of sprite sheets (combat hit flash);
 *   - the reduced-motion check, cached so the render loop does not hit matchMedia per frame.
 * Everything here is pre-rendered once (per size / pixel ratio) and cached.
 */

import { reduceMotion } from './moments';

export const ABYSS_900 = '#0a0f16';
export const ABYSS_700 = '#131c27';

/** Chart hatch cell (CSS px): lines at about ±30°, 28 px apart. */
const HATCH_W = 56;
const HATCH_H = 32;
const HATCH_INK = 'rgba(232, 197, 106, 0.065)';

let lightCache: { key: string; canvas: HTMLCanvasElement } | null = null;
let hatchCache: { dpr: number; canvas: HTMLCanvasElement; pattern: CanvasPattern | null } | null = null;

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/** Abyss ground with a soft radial light (quarter resolution; it is a smooth gradient). */
function abyssLight(w: number, h: number): HTMLCanvasElement {
  const key = `${Math.round(w)}x${Math.round(h)}`;
  if (lightCache?.key === key) return lightCache.canvas;
  const s = 0.25;
  const c = canvas(w * s, h * s);
  const x = c.getContext('2d')!;
  const cw = c.width;
  const ch = c.height;
  x.fillStyle = ABYSS_900;
  x.fillRect(0, 0, cw, ch);
  const r = Math.max(cw, ch) * 0.8;
  const g = x.createRadialGradient(cw * 0.36, ch * 0.34, 0, cw * 0.36, ch * 0.34, r);
  g.addColorStop(0, 'rgba(30, 44, 60, 0.95)');
  g.addColorStop(0.35, 'rgba(19, 28, 39, 0.85)');
  g.addColorStop(0.7, 'rgba(19, 28, 39, 0.25)');
  g.addColorStop(1, 'rgba(19, 28, 39, 0)');
  x.fillStyle = g;
  x.fillRect(0, 0, cw, ch);
  lightCache = { key, canvas: c };
  return c;
}

/** One hatch cell at device resolution, as a repeating pattern. */
function hatchPattern(ctx: CanvasRenderingContext2D, dpr: number): CanvasPattern | null {
  if (hatchCache?.dpr === dpr) return hatchCache.pattern;
  const c = canvas(HATCH_W * dpr, HATCH_H * dpr);
  const x = c.getContext('2d')!;
  x.scale(c.width / HATCH_W, c.height / HATCH_H);
  x.strokeStyle = HATCH_INK;
  x.lineWidth = 1;
  x.beginPath();
  // Both diagonals, repeated one cell around so the tile edges join without seams.
  for (const ox of [-HATCH_W, 0, HATCH_W]) {
    for (const oy of [-HATCH_H, 0, HATCH_H]) {
      x.moveTo(ox, oy);
      x.lineTo(ox + HATCH_W, oy + HATCH_H);
      x.moveTo(ox, oy + HATCH_H);
      x.lineTo(ox + HATCH_W, oy);
    }
  }
  x.stroke();
  const pattern = ctx.createPattern(c, 'repeat');
  hatchCache = { dpr, canvas: c, pattern };
  return pattern;
}

/**
 * Paint terra incognita over the whole view (CSS px w × h): abyss, radial light, then the
 * brass hatch anchored to the map (`ox`, `oy` = screen position of the map origin) so it
 * pans with the land. Two full-view blits; nothing per tile.
 */
export function drawAbyss(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number, ox: number, oy: number): void {
  if (typeof document === 'undefined') {
    ctx.fillStyle = ABYSS_900;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const light = abyssLight(w, h);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(light, 0, 0, w, h);
  const pat = hatchPattern(ctx, dpr);
  if (pat) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const px = ((((ox * dpr) % (HATCH_W * dpr)) + HATCH_W * dpr) % (HATCH_W * dpr));
    const py = ((((oy * dpr) % (HATCH_H * dpr)) + HATCH_H * dpr) % (HATCH_H * dpr));
    if (typeof pat.setTransform === 'function' && typeof DOMMatrix !== 'undefined') {
      pat.setTransform(new DOMMatrix([1, 0, 0, 1, Math.round(px), Math.round(py)]));
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    } else {
      ctx.translate(Math.round(px) - HATCH_W * dpr, Math.round(py) - HATCH_H * dpr);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, ctx.canvas.width + HATCH_W * dpr, ctx.canvas.height + HATCH_H * dpr);
    }
  }
  ctx.restore();
}

/** Neighbour offsets in feather-mask order: edges N E S W, then corners T R B L. */
const FEATHER_D: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]];
/** 4×4 Bayer matrix: a faint ordered dither so the fade reads as pixel art, not airbrush. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type FeatherSet = { erase: HTMLCanvasElement[]; tint: HTMLCanvasElement[] };
const featherCache = new Map<string, FeatherSet>();

/**
 * Feather masks for one tile size: per direction (edges N E S W, corners T R B L), the
 * amount of the explored tile to fade towards the unknown on that side. `erase` masks are
 * drawn with destination-out into transparent terrain chunks (the abyss shows through);
 * `tint` masks are the same ramps in abyss colour for direct drawing on the map.
 * The ramp runs one tile deep, eased, with a light 2-art-pixel ordered dither.
 */
export function featherMasks(tw: number, th: number, dpr: number): FeatherSet {
  const key = `${tw.toFixed(3)}|${th.toFixed(3)}|${dpr}`;
  const hit = featherCache.get(key);
  if (hit) return hit;
  if (featherCache.size > 6) featherCache.clear();
  const W = Math.max(2, Math.ceil(tw * dpr));
  const H = Math.max(2, Math.ceil(th * dpr));
  const art = Math.max(1, Math.round((tw / 64) * dpr * 2));
  const erase: HTMLCanvasElement[] = [];
  const tint: HTMLCanvasElement[] = [];
  const lim = 0.5 + 0.1;
  for (let i = 0; i < 8; i++) {
    const [dx, dy] = FEATHER_D[i]!;
    const corner = i >= 4;
    const e = canvas(W, H);
    const t = canvas(W, H);
    const ex = e.getContext('2d')!;
    const tx = t.getContext('2d')!;
    const ed = ex.createImageData(W, H);
    const td = tx.createImageData(W, H);
    for (let py = 0; py < H; py++) {
      const sy = (py + 0.5) / H - 0.5; // −.5 … .5 of th
      for (let px = 0; px < W; px++) {
        const sx = (px + 0.5) / W - 0.5; // −.5 … .5 of tw
        // Screen → tile-local map coords (diamond = |mx|, |my| ≤ .5).
        const mx = sx + sy;
        const my = sy - sx;
        if (Math.abs(mx) > lim || Math.abs(my) > lim) continue;
        let a: number;
        if (corner) {
          const d = Math.hypot(mx - 0.5 * dx, my - 0.5 * dy);
          a = Math.max(0, 1 - d / 0.75);
        } else {
          const d = 0.5 - (mx * dx + my * dy);
          a = Math.max(0, 1 - d / 0.95);
        }
        a = a * a * (3 - 2 * a); // smoothstep
        if (a <= 0) continue;
        const b = BAYER[(((py / art) | 0) & 3) * 4 + (((px / art) | 0) & 3)]! / 16 - 0.47;
        a = Math.max(0, Math.min(1, a + b * 0.16 * (1 - a)));
        const k = (py * W + px) * 4;
        const v = Math.round(a * 255);
        ed.data[k + 3] = v;
        td.data[k] = 10;
        td.data[k + 1] = 15;
        td.data[k + 2] = 22;
        td.data[k + 3] = v;
      }
    }
    ex.putImageData(ed, 0, 0);
    tx.putImageData(td, 0, 0);
    erase.push(e);
    tint.push(t);
  }
  const set = { erase, tint };
  featherCache.set(key, set);
  return set;
}

const whiteCopies = new WeakMap<object, HTMLCanvasElement>();
/** Copy of a sheet with every opaque pixel painted white (hit flash). */
export function whiteSheet(img: HTMLImageElement | HTMLCanvasElement): CanvasImageSource {
  const hit = whiteCopies.get(img);
  if (hit) return hit;
  const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const h = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  if (!w || !h || typeof document === 'undefined') return img;
  const c = canvas(w, h);
  const x = c.getContext('2d')!;
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = '#FFFFFF';
  x.fillRect(0, 0, w, h);
  whiteCopies.set(img, c);
  return c;
}

let rmAt = 0;
let rmVal = false;
/**
 * Reduced motion for canvas animation: moments.ts `reduceMotion()` (the in-game option or
 * the OS setting), re-checked at most every 500 ms so the render loop stays cheap.
 */
export function mapReducedMotion(now = performance.now()): boolean {
  if (rmAt && now - rmAt < 500) return rmVal;
  rmAt = now;
  rmVal = typeof document !== 'undefined' && reduceMotion();
  return rmVal;
}
