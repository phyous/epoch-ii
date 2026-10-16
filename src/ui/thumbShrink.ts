/**
 * THUMB-HALF-SIZE: one-time background re-encode of the save thumbnails stored before
 * thumbnails were made 90x60 (they were 180x120 webp, ~3.6K chars each on QA's prod store:
 * 27% of it). Each `epoch-ii-thumb-*` key is decoded, drawn at 90x60 and re-encoded; the
 * new picture replaces the old one only when it decodes to a valid 90x60 image and is
 * smaller. Rules:
 *  - only `epoch-ii-thumb-*` keys are ever written; save bodies and the index are never
 *    read or written here (a thumbnail without its save is left alone too);
 *  - per-key and resumable: a key is done when its stored image is already 90x60 or smaller
 *    (read from the image header, no decode), so a reload or a closed tab part-way simply
 *    resumes with the keys still large; there is no global "done" flag;
 *  - a thumbnail that is already small, does not decode, or does not get smaller is left
 *    exactly as it was (and not retried in this session);
 *  - the stored value is read again right before the replace: if a save rewrote it
 *    meanwhile, the newer picture wins;
 *  - idle slices (requestIdleCallback; a short timeout on Safari), one thumbnail per slice,
 *    each slice a few ms of synchronous work (the image decode itself is off-thread).
 */
import { THUMB_PREFIX } from '../game/save';
import { THUMB_STORE_W, THUMB_STORE_H } from './saves2';

/** Below this many chars a thumbnail is left alone (early-game pictures gain ~9%). */
export const THUMB_SMALL_CHARS = 1400;
const DATA_RE = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/;

export interface ThumbShrinkStats {
  /** Thumbnails replaced by a smaller 90x60 picture in this run. */
  shrunk: number;
  /** Left alone: already small or 90x60, did not decode, or would not get smaller. */
  skipped: number;
  failed: number;
  charsBefore: number;
  charsAfter: number;
  slices: number;
  /** Longest synchronous piece of work (ms). */
  maxStepMs: number;
  /** performance.now() when the run started / finished (e2e: long tasks in between). */
  startedAt: number;
  endedAt: number;
  done: boolean;
}

let stats: ThumbShrinkStats | null = null;
/** Keys that failed or would not shrink, by `key:length` (this session only). */
const leaveAlone = new Set<string>();

function b64Bytes(b64: string, max: number): Uint8Array | null {
  try {
    const bin = atob(b64.slice(0, Math.ceil(max / 3) * 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Width x height from a webp / png / jpeg data URL header (null when not parseable). */
export function dataUrlDims(url: string): { w: number; h: number } | null {
  const m = DATA_RE.exec(url);
  if (!m) return null;
  const type = m[1]!;
  if (type === 'jpeg') {
    const b = b64Bytes(m[2]!, 6000);
    if (!b || b[0] !== 0xff || b[1] !== 0xd8) return null;
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      const len = (b[i + 2]! << 8) | b[i + 3]!;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { h: (b[i + 5]! << 8) | b[i + 6]!, w: (b[i + 7]! << 8) | b[i + 8]! };
      }
      i += 2 + len;
    }
    return null;
  }
  const b = b64Bytes(m[2]!, 32);
  if (!b) return null;
  if (type === 'png') {
    if (b.length < 24) return null;
    const u32 = (o: number) => ((b[o]! << 24) | (b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!) >>> 0;
    return { w: u32(16), h: u32(20) };
  }
  // RIFF....WEBPVP8?
  if (b.length < 30 || String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!) !== 'RIFF' || String.fromCharCode(b[8]!, b[9]!, b[10]!, b[11]!) !== 'WEBP') return null;
  const chunk = String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!);
  if (chunk === 'VP8 ') return { w: ((b[26]! | (b[27]! << 8)) & 0x3fff), h: ((b[28]! | (b[29]! << 8)) & 0x3fff) };
  if (chunk === 'VP8L') {
    const v = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
    return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') return { w: 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16)), h: 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16)) };
  return null;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function get(ls: Storage, key: string): string | null {
  try {
    return ls.getItem(key);
  } catch {
    return null;
  }
}

/** Does this stored thumbnail still need the re-encode? (header check only) */
function needsShrink(key: string, raw: string | null): boolean {
  if (!raw || raw.length < THUMB_SMALL_CHARS || leaveAlone.has(`${key}:${raw.length}`)) return false;
  const d = dataUrlDims(raw);
  return !d || d.w > THUMB_STORE_W || d.h > THUMB_STORE_H;
}

/** Thumbnail keys still to re-encode, largest first (the most room back soonest). */
export function pendingThumbKeys(): string[] {
  const ls = storage();
  if (!ls) return [];
  const out: [string, number][] = [];
  try {
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k || !k.startsWith(THUMB_PREFIX)) continue;
      const raw = get(ls, k);
      if (needsShrink(k, raw)) out.push([k, raw!.length]);
    }
  } catch {
    /* ignore */
  }
  return out.sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok && img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    };
    img.onload = () => done(true);
    img.onerror = () => done(false);
    setTimeout(() => done(false), 5000);
    img.src = url;
  });
}

let webpOk: boolean | null = null;
function encode(c: HTMLCanvasElement): string {
  if (webpOk !== false) {
    const u = c.toDataURL('image/webp', 0.5);
    webpOk = u.startsWith('data:image/webp');
    if (webpOk) return u;
  }
  return c.toDataURL('image/jpeg', 0.5);
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

type IdleLike = { timeRemaining(): number; didTimeout?: boolean };
function idle(): Promise<IdleLike> {
  return new Promise((resolve) => {
    const ric = (globalThis as { requestIdleCallback?: (cb: (d: IdleLike) => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof ric === 'function') ric.call(globalThis, resolve, { timeout: 1000 });
    else setTimeout(() => resolve({ timeRemaining: () => 8 }), 30);
  });
}

/** Re-encode one thumbnail key. Returns what happened; never throws. */
async function shrinkOne(ls: Storage, key: string, st: ThumbShrinkStats): Promise<void> {
  const raw = get(ls, key);
  if (!needsShrink(key, raw)) return;
  // A thumbnail whose save is gone is not ours to touch (deleteSlot removes both).
  if (get(ls, key.slice(THUMB_PREFIX.length)) === null) {
    st.skipped++;
    leaveAlone.add(`${key}:${raw!.length}`);
    return;
  }
  const img = await loadImage(raw!);
  if (!img) {
    st.failed++;
    leaveAlone.add(`${key}:${raw!.length}`);
    return;
  }
  await idle();
  const t0 = now();
  const c = document.createElement('canvas');
  c.width = THUMB_STORE_W;
  c.height = THUMB_STORE_H;
  const ctx = c.getContext('2d');
  let next = '';
  if (ctx) {
    ctx.fillStyle = '#0a0f16';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // Same 3:2 frame: contain (old pictures are 3:2 already).
    const k = Math.min(c.width / img.naturalWidth, c.height / img.naturalHeight);
    const dw = img.naturalWidth * k;
    const dh = img.naturalHeight * k;
    ctx.drawImage(img, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
    next = encode(c);
  }
  st.maxStepMs = Math.max(st.maxStepMs, now() - t0);
  const d = next ? dataUrlDims(next) : null;
  if (!next || !DATA_RE.test(next) || next.length >= raw!.length || !d || d.w !== THUMB_STORE_W || d.h !== THUMB_STORE_H) {
    st.skipped++;
    leaveAlone.add(`${key}:${raw!.length}`);
    return;
  }
  // The new picture must decode, too.
  const check = await loadImage(next);
  if (!check || check.naturalWidth !== THUMB_STORE_W || check.naturalHeight !== THUMB_STORE_H) {
    st.failed++;
    leaveAlone.add(`${key}:${raw!.length}`);
    return;
  }
  const t1 = now();
  // Re-read right before the replace: a save that rewrote the picture meanwhile wins.
  if (get(ls, key) !== raw) return;
  try {
    ls.setItem(key, next); // smaller than what it replaces; setItem is atomic
  } catch {
    st.failed++;
    leaveAlone.add(`${key}:${raw!.length}`);
    return;
  }
  if (get(ls, key) !== next) {
    // Should never happen: put the original back.
    try {
      ls.setItem(key, raw!);
    } catch {
      /* ignore */
    }
    st.failed++;
    return;
  }
  st.shrunk++;
  st.charsBefore += raw!.length;
  st.charsAfter += next.length;
  st.maxStepMs = Math.max(st.maxStepMs, now() - t1);
}

let running = false;

/**
 * Start the background re-encode (once per page; a later call while it runs is a no-op).
 * `onDone` runs when it finishes with at least one thumbnail replaced.
 */
export function scheduleThumbShrink(onDone?: (s: ThumbShrinkStats) => void, opts: { delayMs?: number } = {}): void {
  if (running || typeof document === 'undefined') return;
  const ls = storage();
  if (!ls) return;
  running = true;
  const st: ThumbShrinkStats = { shrunk: 0, skipped: 0, failed: 0, charsBefore: 0, charsAfter: 0, slices: 0, maxStepMs: 0, startedAt: 0, endedAt: 0, done: false };
  stats = st;
  const run = async () => {
    st.startedAt = now();
    try {
      for (;;) {
        const keys = pendingThumbKeys();
        if (!keys.length) break;
        for (const key of keys) {
          await idle();
          st.slices++;
          await shrinkOne(ls, key, st);
        }
      }
    } catch (e) {
      console.warn('Thumbnail re-encode stopped', e);
    } finally {
      st.endedAt = now();
      st.done = true;
      running = false;
      if (st.shrunk) onDone?.(st);
    }
  };
  setTimeout(() => void run(), opts.delayMs ?? 1500);
}

/** For e2e and support. */
export const thumbShrinkDebug = {
  stats: () => stats,
  pendingThumbKeys,
  dataUrlDims,
  THUMB_SMALL_CHARS,
};
