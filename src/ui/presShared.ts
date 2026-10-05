/**
 * Shared shell for the short presentation pre-rolls (gaps2 PRES-12 herald, PRES-24 launch
 * and arrival, PRES-20 end sequence): one full-screen layer, skippable by click / tap /
 * Esc / Enter / Space, with a fixed duration and a single `done` callback.
 *
 * Automation: like moments (moments.ts), pre-rolls stay off under navigator.webdriver so
 * existing e2e flows remain synchronous; specs opt in with `window.__epochPres = true`.
 * `window.__epochPresFreeze = <ms>` pins the clock (screenshots of a given frame).
 *
 * Sound: small WebAudio syntheses (fanfare, rumble, chime) that honour the SFX mute and
 * volume from src/game/sound.ts. No samples, so nothing to license.
 */
import './pres.css';
import { reduceMotion } from './moments';
import { isSfxMuted, getSfxVolume } from '../game/sound';

type PW = Window & { __epochPres?: boolean; __epochPresFreeze?: number; __epochPresLog?: string[] };

/** Pre-rolls are on (off under automation unless a spec opts in). */
export function presAnimOn(): boolean {
  const w = window as PW;
  if (typeof navigator !== 'undefined' && navigator.webdriver) return w.__epochPres === true;
  return true;
}

export { reduceMotion };

export function presLog(kind: string): void {
  const w = window as PW;
  (w.__epochPresLog ??= []).push(kind);
}

export interface PrerollHandle {
  layer: HTMLElement;
  /** Milliseconds since the start (or the frozen time). */
  elapsed: () => number;
  /** End now (skip); safe to call twice. */
  finish: () => void;
  readonly closed: boolean;
}

export interface PrerollOpts {
  kind: string;
  testid: string;
  className: string;
  html: string;
  durationMs: number;
  /** Inline CSS custom properties etc. */
  style?: string;
  /** Called every animation frame with the elapsed time. */
  onFrame?: (t: number, h: PrerollHandle) => void;
  /** Called once after the layer is in the DOM. */
  onStart?: (h: PrerollHandle) => void;
  /** Called on finish before `done` (stop sounds). */
  onEnd?: () => void;
  done: () => void;
}

let active: PrerollHandle | null = null;

/*
 * Keyboard: one window capture listener installed when this module loads, i.e. before the
 * App registers its own window capture handler, so a pre-roll sees Esc / Enter first and
 * can stop it (Esc on the end screen would otherwise leave for the title).
 */
type KeyFn = (e: KeyboardEvent) => void;
const keyStack: KeyFn[] = [];
if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (e) => {
      const top = keyStack[keyStack.length - 1];
      top?.(e);
    },
    true
  );
}

/** Route keydown to `fn` (topmost wins) until the returned function is called. */
export function pushKeys(fn: KeyFn): () => void {
  keyStack.push(fn);
  return () => {
    const i = keyStack.lastIndexOf(fn);
    if (i >= 0) keyStack.splice(i, 1);
  };
}

export function prerollActive(): boolean {
  return !!active && !active.closed;
}

/** Play one pre-roll. Only one at a time: a second call finishes the first. */
export function playPreroll(o: PrerollOpts): PrerollHandle {
  if (active && !active.closed) active.finish();
  const layer = document.createElement('div');
  layer.className = `pres-layer ${o.className}${reduceMotion() ? ' pres-reduced' : ''}`;
  layer.dataset.testid = o.testid;
  layer.dataset.state = 'playing';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('tabindex', '-1');
  if (o.style) layer.setAttribute('style', o.style);
  layer.innerHTML = `${o.html}<button type="button" class="pres-skip" data-testid="pres-skip" aria-label="Skip">Skip<span aria-hidden="true"> ›</span></button>`;
  const start = performance.now();
  let closed = false;
  let raf = 0;
  let timer = 0;
  const w = window as PW;
  const elapsed = () => (typeof w.__epochPresFreeze === 'number' ? w.__epochPresFreeze : performance.now() - start);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopImmediatePropagation();
      h.finish();
      return;
    }
    // Swallow map hotkeys while the pre-roll plays.
    if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) e.stopImmediatePropagation();
  };
  const h: PrerollHandle = {
    layer,
    elapsed,
    get closed() {
      return closed;
    },
    finish: () => {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      popKeys();
      layer.dataset.state = 'done';
      layer.removeAttribute('data-testid');
      layer.classList.add('pres-out');
      layer.style.pointerEvents = 'none';
      if (active === h) active = null;
      try {
        o.onEnd?.();
      } catch {
        /* cosmetic */
      }
      setTimeout(() => layer.remove(), reduceMotion() ? 160 : 260);
      o.done();
    },
  };
  // HERALD-SKIP-MAY-SKIP-UNIT: finishing on pointerdown sets pointer-events:none before the
  // browser's click, so Skip Unit under the banner receives it. Keep the layer through the
  // full gesture; dismiss only on click (keys still finish immediately via onKey).
  layer.addEventListener(
    'pointerdown',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );
  layer.addEventListener(
    'pointerup',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );
  layer.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      h.finish();
    },
    true
  );
  const popKeys = pushKeys(onKey);
  document.body.appendChild(layer);
  active = h;
  presLog(o.kind);
  o.onStart?.(h);
  const tick = () => {
    if (closed) return;
    const t = elapsed();
    o.onFrame?.(t, h);
    if (typeof w.__epochPresFreeze !== 'number' && t >= o.durationMs) {
      h.finish();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  // Safety net if rAF is throttled (background tab): never hold the game hostage.
  timer = window.setTimeout(() => {
    if (typeof w.__epochPresFreeze !== 'number') h.finish();
  }, o.durationMs + 1500);
  layer.focus({ preventScroll: true });
  return h;
}

/* ------------------------------------------------------------------ */
/* Canvas helpers                                                      */
/* ------------------------------------------------------------------ */

/** Size a canvas to its CSS box at device pixel ratio; returns the CSS size. */
export function fitCanvas(c: HTMLCanvasElement): { w: number; h: number; ctx: CanvasRenderingContext2D } {
  const r = c.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width));
  const hh = Math.max(1, Math.round(r.height));
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(hh * dpr);
  }
  const ctx = c.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h: hh, ctx };
}

/** Small deterministic PRNG for cosmetic scenery (never Math.random). */
export function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);
export const easeInOut = (v: number) => {
  const x = clamp01(v);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
/** 0→1 over [a, b]. */
export const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

export function mixHex(a: string, b: string, k: number): string {
  const pa = hexRgb(a);
  const pb = hexRgb(b);
  const m = (i: number) => Math.round(pa[i]! + (pb[i]! - pa[i]!) * clamp01(k));
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

export function hexRgb(h: string): [number, number, number] {
  const s = h.replace('#', '');
  const f = s.length === 3 ? s.split('').map((c) => c + c).join('') : s.padEnd(6, '0');
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}

/* ------------------------------------------------------------------ */
/* Synth sounds                                                        */
/* ------------------------------------------------------------------ */

let actx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (isSfxMuted()) return null;
  try {
    actx ??= new AudioContext();
    void actx.resume().catch(() => {});
    return actx;
  } catch {
    return null;
  }
}

/** Brass-like note: two detuned saws through a low-pass with a quick swell. */
function brass(a: AudioContext, out: AudioNode, f: number, t0: number, dur: number, peak: number): void {
  const g = a.createGain();
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t0);
  lp.frequency.linearRampToValueAtTime(2600, t0 + 0.06);
  lp.frequency.linearRampToValueAtTime(1500, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.035);
  g.gain.setValueAtTime(peak, t0 + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  for (const d of [-6, 6]) {
    const o = a.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.detune.value = d;
    o.connect(lp);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }
  lp.connect(g);
  g.connect(out);
}

/** Herald's trumpet flourish (major; a darker minor call for hostile envoys). */
export function sfxFanfare(hostile = false): () => void {
  const a = audio();
  if (!a) return () => {};
  const out = a.createGain();
  out.gain.value = 0.09 * getSfxVolume();
  out.connect(a.destination);
  const t = a.currentTime + 0.02;
  const notes: [number, number, number][] = hostile
    ? [[293.7, 0, 0.14], [293.7, 0.16, 0.1], [349.2, 0.28, 0.14], [440, 0.44, 0.5]]
    : [[392, 0, 0.12], [392, 0.14, 0.08], [523.3, 0.24, 0.14], [659.3, 0.4, 0.14], [784, 0.56, 0.55]];
  for (const [f, at, d] of notes) brass(a, out, f, t + at, d, 0.5);
  return () => {
    try {
      out.gain.setTargetAtTime(0.0001, a.currentTime, 0.04);
    } catch {
      /* ignore */
    }
  };
}

/** Engine rumble: filtered noise swelling over `dur` seconds. */
export function sfxRumble(dur: number, delay = 0): () => void {
  const a = audio();
  if (!a) return () => {};
  const len = Math.floor(a.sampleRate * Math.min(8, dur + 0.5));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  const rnd = seeded(1234);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = last * 0.96 + (rnd() * 2 - 1) * 0.04; // brown-ish noise
    d[i] = last * 6;
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 380;
  const g = a.createGain();
  const t0 = a.currentTime + delay;
  const vol = 0.5 * getSfxVolume();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.6);
  g.gain.setValueAtTime(vol, t0 + dur * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(lp);
  lp.connect(g);
  g.connect(a.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.1);
  return () => {
    try {
      g.gain.cancelScheduledValues(a.currentTime);
      g.gain.setTargetAtTime(0.0001, a.currentTime, 0.05);
    } catch {
      /* ignore */
    }
  };
}

/** Soft bell chord (countdown ticks, landfall). */
export function sfxChime(freqs: number[], delay = 0, gain = 0.05): void {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + delay;
  for (const f of freqs) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain * getSfxVolume(), t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
    o.connect(g);
    g.connect(a.destination);
    o.start(t0);
    o.stop(t0 + 1.3);
  }
}
