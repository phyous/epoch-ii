/**
 * Map atmosphere helpers for MapRenderer (design tasks 12, 17, 30, 31):
 *   - terra incognita: abyss ground with a soft radial light and a faint brass chart hatch,
 *     plus per-direction feather masks that fade explored land into it;
 *   - white silhouettes of sprite sheets (combat hit flash);
 *   - the reduced-motion check, cached so the render loop does not hit matchMedia per frame.
 * Everything here is pre-rendered once (per size / pixel ratio) and cached.
 */

/** Same test as moments.ts reduceMotion() (the in-game option mirrored on html, or the OS
 *  setting), inlined so the renderer never pulls moments.ts and its CSS into node checks. */
function reduceMotion(): boolean {
  if (document.documentElement.classList.contains('reduce-motion')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const ABYSS_900 = '#0a0f16';
export const ABYSS_700 = '#131c27';

/** Chart hatch cell (CSS px): lines at about ±30°, 28 px apart. */
const HATCH_W = 56;
const HATCH_H = 32;
const HATCH_INK = 'rgba(232, 197, 106, 0.065)';

let abyssCache: { key: string; canvas: HTMLCanvasElement } | null = null;

function canvas(w: number, h: number, opaque = false): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  if (opaque) c.getContext('2d', { alpha: false });
  return c;
}

/**
 * The whole terra incognita ground for a view, pre-composed once at device resolution:
 * abyss-900, a soft abyss-700 radial light and the brass hatch. It is one hatch cell larger
 * than the view each way so it can slide with the map by less than a cell (the light moves
 * by the same few pixels, which a gradient this broad does not show).
 */
function abyssGround(w: number, h: number, dpr: number): HTMLCanvasElement {
  const key = `${Math.round(w)}x${Math.round(h)}@${dpr}`;
  if (abyssCache?.key === key) return abyssCache.canvas;
  if (abyssCache) {
    abyssCache.canvas.width = 0;
    abyssCache.canvas.height = 0;
  }
  const W = Math.ceil((w + HATCH_W) * dpr);
  const H = Math.ceil((h + HATCH_H) * dpr);
  const c = canvas(W, H, true);
  const x = c.getContext('2d', { alpha: false })!;
  x.fillStyle = ABYSS_900;
  x.fillRect(0, 0, W, H);
  // Light centred up and left of the view centre, like a lamp over the chart table.
  const lx = (w * 0.36 + HATCH_W / 2) * dpr;
  const ly = (h * 0.34 + HATCH_H / 2) * dpr;
  const r = Math.max(w, h) * 0.8 * dpr;
  const g = x.createRadialGradient(lx, ly, 0, lx, ly, r);
  g.addColorStop(0, 'rgba(30, 44, 60, 0.95)');
  g.addColorStop(0.35, 'rgba(19, 28, 39, 0.85)');
  g.addColorStop(0.7, 'rgba(19, 28, 39, 0.25)');
  g.addColorStop(1, 'rgba(19, 28, 39, 0)');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  // Hatch: both diagonals of a 56 × 32 cell (about ±30°, 28 px apart), 1 CSS px, ~6.5% brass.
  x.save();
  x.scale(dpr, dpr);
  x.strokeStyle = HATCH_INK;
  x.lineWidth = 1;
  x.beginPath();
  const cw = W / dpr;
  const ch = H / dpr;
  for (let k = -Math.ceil(ch / HATCH_H) - 1; k <= Math.ceil(cw / HATCH_W) + 1; k++) {
    // Both families through (k·56, 0) / (k·56, ch), slope 32/56: periodic in 56 × 32.
    x.moveTo(k * HATCH_W, 0);
    x.lineTo(k * HATCH_W + (ch * HATCH_W) / HATCH_H, ch);
    x.moveTo(k * HATCH_W, ch);
    x.lineTo(k * HATCH_W + (ch * HATCH_W) / HATCH_H, 0);
  }
  x.stroke();
  x.restore();
  abyssCache = { key, canvas: c };
  return c;
}

/**
 * Paint terra incognita over the whole view (CSS px w × h), anchored to the map
 * (`ox`, `oy` = screen position of the map origin) so the hatch pans with the land.
 * One unscaled, opaque blit per frame; nothing per tile.
 */
export function drawAbyss(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number, ox: number, oy: number): void {
  if (typeof document === 'undefined') {
    ctx.fillStyle = ABYSS_900;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const img = abyssGround(w, h, dpr);
  const cw = HATCH_W * dpr;
  const ch = HATCH_H * dpr;
  const px = Math.round((((ox * dpr) % cw) + cw) % cw);
  const py = Math.round((((oy * dpr) % ch) + ch) % ch);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(img, px - cw, py - ch);
  ctx.restore();
  lastGround = { canvas: img, dx: px - cw, dy: py - ch, dpr };
}

/** One hatch cell (both diagonals, seamless when tiled) as a data URL, per pixel ratio. */
const hatchUrls = new Map<number, string>();
function hatchCellUrl(dpr: number): string {
  const hit = hatchUrls.get(dpr);
  if (hit) return hit;
  const c = canvas(HATCH_W * dpr, HATCH_H * dpr);
  const x = c.getContext('2d')!;
  x.scale(c.width / HATCH_W, c.height / HATCH_H);
  x.strokeStyle = HATCH_INK;
  x.lineWidth = 1;
  x.beginPath();
  for (const ox of [-HATCH_W, 0, HATCH_W]) {
    for (const oy of [-HATCH_H, 0, HATCH_H]) {
      x.moveTo(ox, oy);
      x.lineTo(ox + HATCH_W, oy + HATCH_H);
      x.moveTo(ox, oy + HATCH_H);
      x.lineTo(ox + HATCH_W, oy);
    }
  }
  x.stroke();
  const url = c.toDataURL('image/png');
  hatchUrls.set(dpr, url);
  return url;
}

type AbyssLayer = HTMLDivElement & { __key?: string; __tf?: string };
const layers = new WeakMap<HTMLCanvasElement, AbyssLayer>();

/**
 * Terra incognita as a DOM layer under the (transparent) map canvas: abyss-900, the soft
 * abyss-700 light and the brass hatch as CSS backgrounds, one hatch cell larger than the
 * view and slid by a compositor-only transform so the hatch pans with the map. The canvas
 * then only clears each frame instead of blitting a full-view image. Returns false when
 * the canvas is not in the DOM (the caller paints the ground itself with drawAbyss).
 */
export function placeAbyssLayer(map: HTMLCanvasElement, w: number, h: number, dpr: number, ox: number, oy: number): boolean {
  const parent = map.parentElement;
  if (!parent || typeof document === 'undefined') return false;
  let el = layers.get(map);
  if (!el || el.parentElement !== parent) {
    el = document.createElement('div') as AbyssLayer;
    el.className = 'map-abyss';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;will-change:transform;';
    parent.insertBefore(el, map);
    // Positioned, so it stays above the abyss layer (DOM order) without a z-index.
    if (getComputedStyle(map).position === 'static') map.style.position = 'relative';
    layers.set(map, el);
  }
  const key = `${Math.round(w)}x${Math.round(h)}@${dpr}`;
  if (el.__key !== key) {
    el.__key = key;
    const W = w + HATCH_W;
    const H = h + HATCH_H;
    const r = Math.max(w, h) * 0.8;
    const lx = w * 0.36 + HATCH_W / 2;
    const ly = h * 0.34 + HATCH_H / 2;
    el.style.width = `${W}px`;
    el.style.height = `${H}px`;
    el.style.background = [
      `url(${hatchCellUrl(dpr)}) 0 0 / ${HATCH_W}px ${HATCH_H}px repeat`,
      `radial-gradient(circle ${Math.round(r)}px at ${Math.round(lx)}px ${Math.round(ly)}px, rgba(30, 44, 60, 0.95) 0, rgba(19, 28, 39, 0.85) ${Math.round(r * 0.35)}px, rgba(19, 28, 39, 0.25) ${Math.round(r * 0.7)}px, rgba(19, 28, 39, 0) ${Math.round(r)}px)`,
      ABYSS_900,
    ].join(', ');
  }
  const cw = HATCH_W * dpr;
  const ch = HATCH_H * dpr;
  const px = (Math.round((((ox * dpr) % cw) + cw) % cw) - cw) / dpr;
  const py = (Math.round((((oy * dpr) % ch) + ch) % ch) - ch) / dpr;
  const tf = `translate3d(${px}px, ${py}px, 0)`;
  if (el.__tf !== tf) {
    el.__tf = tf;
    el.style.transform = tf;
  }
  return true;
}

/** Where the abyss ground was last painted on the map (device px), for drawAbyssThrough. */
let lastGround: { canvas: HTMLCanvasElement; dx: number; dy: number; dpr: number } | null = null;
let scratch: HTMLCanvasElement | null = null;

/**
 * Paint the abyss ground (exactly as drawAbyss laid it this frame) through a feather mask
 * at CSS rect (x, y, tw, th) on the map. Over the same ground this equals erasing the land
 * with that mask in a chunk, so directly drawn tiles match cached ones pixel for pixel.
 * Returns false when there is no ground this frame (caller falls back to a flat tint).
 */
export function drawAbyssThrough(ctx: CanvasRenderingContext2D, mask: HTMLCanvasElement, x: number, y: number, tw: number, th: number, dpr: number): boolean {
  const g = lastGround;
  if (!g || g.dpr !== dpr || typeof document === 'undefined') return false;
  // Work on the device grid: the mask is sampled where the map would sample it, and the
  // ground is copied 1:1 (never resampled), so the hatch lands on the same device pixels.
  const X0 = Math.floor(x * dpr);
  const Y0 = Math.floor(y * dpr);
  const W = Math.ceil((x + tw) * dpr) - X0;
  const H = Math.ceil((y + th) * dpr) - Y0;
  if (W <= 0 || H <= 0) return true;
  if (!scratch) scratch = document.createElement('canvas');
  if (scratch.width < W || scratch.height < H) {
    scratch.width = Math.max(scratch.width, W);
    scratch.height = Math.max(scratch.height, H);
  }
  const s = scratch.getContext('2d')!;
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.imageSmoothingEnabled = false;
  s.clearRect(0, 0, W, H);
  s.drawImage(mask, x * dpr - X0, y * dpr - Y0, tw * dpr, th * dpr);
  s.globalCompositeOperation = 'source-in';
  s.drawImage(g.canvas, g.dx - X0, g.dy - Y0);
  s.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(scratch, 0, 0, W, H, X0, Y0, W, H);
  ctx.restore();
  return true;
}

/** Neighbour offsets in feather-mask order: edges N E S W, then corners T R B L. */
const FEATHER_D: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]];
/** How far into an explored tile the chart-edge fade reaches (tile-local units, 0.5 = centre). */
export const FEATHER_DEPTH = 0.3;
/** 4×4 Bayer matrix: a faint ordered dither so the fade reads as pixel art, not airbrush. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type FeatherSet = { erase: HTMLCanvasElement[]; tint: HTMLCanvasElement[] };
const featherCache = new Map<string, FeatherSet>();

/**
 * Feather masks for one tile size: per direction (edges N E S W, corners T R B L), the
 * amount of the explored tile to fade towards the unknown on that side. `erase` masks are
 * drawn with destination-out into transparent terrain chunks (the abyss shows through);
 * `tint` masks are the same ramps in abyss colour for direct drawing on the map.
 * The ramp covers the outer FEATHER_DEPTH of the tile (the centre stays solid), eased, with a light 2-art-pixel ordered dither.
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
        // FOG-FOLLOWUP: the ramp stays in the outer FEATHER_DEPTH of the tile. It ran a whole
        // tile deep, so a tile with unknown on several sides (a city's 5×5 corners, a 1-sight
        // scout's strip) stacked 3-5 ramps and was erased to the abyss although known.
        if (corner) {
          const d = Math.hypot(mx - 0.5 * dx, my - 0.5 * dy);
          a = Math.max(0, 1 - d / (FEATHER_DEPTH * 1.2));
        } else {
          const d = 0.5 - (mx * dx + my * dy);
          a = Math.max(0, 1 - d / FEATHER_DEPTH);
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
