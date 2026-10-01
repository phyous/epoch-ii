/**
 * PRES-24 Spaceship launch and arrival (Civ II's launch film and the Alpha Centauri
 * landing), drawn live on a canvas; original art, no assets.
 *
 *   Launch (~7 s): the pad at the capital at dusk, countdown 3-2-1, ignition and smoke,
 *   ascent with an exhaust trail while the sky darkens, then the ship dwindles into the
 *   stars over the curve of the world. Hook: screens.ts after `launchSpaceship`.
 *
 *   Arrival (~6.6 s): approach to the Far Star's planet under its two suns, the lander's
 *   retro-burn descent, touchdown dust and the colony flag; it leads into the victory (or,
 *   for a rival ship, defeat) screen. Hook: app.ts showEndScreen (once per game).
 *
 *   Rival launches: a small non-modal notice card with a rising rocket (updateHUD hook).
 *
 * Skippable (click / tap / Esc / Enter / Space); reduced motion shows one still frame with
 * the captions. Under automation, off unless `window.__epochPres = true` (presShared.ts).
 */
import type { App } from './app';
import type { Game } from '../game/game';
import { CIVS } from '../game/types';
import { formatYear as fmtYear } from '../game/year';
import {
  playPreroll,
  presAnimOn,
  presLog,
  reduceMotion,
  fitCanvas,
  seeded,
  span,
  easeOut,
  easeInOut,
  clamp01,
  mixHex,
  sfxRumble,
  sfxChime,
} from './presShared';
import { escHtml as esc } from './moments';

export const LAUNCH_MS = 7000;
export const ARRIVAL_MS = 6600;
const REDUCED_MS = 2400;

/* ------------------------------------------------------------------ */
/* Shared drawing                                                      */
/* ------------------------------------------------------------------ */

interface Star {
  x: number;
  y: number;
  r: number;
  a: number;
  tw: number;
}

function makeStars(seed: number, n: number): Star[] {
  const r = seeded(seed);
  return Array.from({ length: n }, () => ({ x: r(), y: r(), r: 0.4 + r() * 1.3, a: 0.35 + r() * 0.65, tw: r() * 6.28 }));
}

function drawStars(ctx: CanvasRenderingContext2D, stars: Star[], w: number, h: number, alpha: number, t: number, dy = 0): void {
  if (alpha <= 0.01) return;
  for (const s of stars) {
    const y = (((s.y * h + dy) % h) + h) % h;
    const tw = 0.75 + 0.25 * Math.sin(t / 380 + s.tw);
    ctx.globalAlpha = alpha * s.a * tw;
    ctx.fillStyle = '#f4f1ff';
    ctx.fillRect(s.x * w, y, s.r, s.r);
  }
  ctx.globalAlpha = 1;
}

/** The rocket, 200 units tall, base at (0,0), pointing up. */
function drawRocket(ctx: CanvasRenderingContext2D, civ: string, civDark: string): void {
  // fins (behind)
  ctx.fillStyle = civDark;
  ctx.beginPath();
  ctx.moveTo(-17, -46);
  ctx.lineTo(-38, 2);
  ctx.lineTo(-17, -12);
  ctx.closePath();
  ctx.moveTo(17, -46);
  ctx.lineTo(38, 2);
  ctx.lineTo(17, -12);
  ctx.closePath();
  ctx.fill();
  // engine bell
  ctx.fillStyle = '#4a4a52';
  ctx.beginPath();
  ctx.moveTo(-11, 2);
  ctx.lineTo(11, 2);
  ctx.lineTo(7, -12);
  ctx.lineTo(-7, -12);
  ctx.closePath();
  ctx.fill();
  // body
  const g = ctx.createLinearGradient(-18, 0, 18, 0);
  g.addColorStop(0, '#8d8a84');
  g.addColorStop(0.45, '#f6f3ea');
  g.addColorStop(1, '#a9a59b');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-17, -10);
  ctx.lineTo(-17, -122);
  ctx.lineTo(-13, -132);
  ctx.lineTo(-13, -150);
  ctx.bezierCurveTo(-13, -176, -4, -194, 0, -202);
  ctx.bezierCurveTo(4, -194, 13, -176, 13, -150);
  ctx.lineTo(13, -132);
  ctx.lineTo(17, -122);
  ctx.lineTo(17, -10);
  ctx.closePath();
  ctx.fill();
  // livery band + roll pattern + window
  ctx.fillStyle = civ;
  ctx.fillRect(-17, -74, 34, 14);
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.fillRect(4, -74, 13, 14);
  ctx.fillStyle = '#2a2a30';
  ctx.fillRect(-17, -112, 17, 7);
  ctx.fillRect(0, -105, 17, 7);
  ctx.fillStyle = civDark;
  ctx.beginPath();
  ctx.arc(0, -150, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b8d8f0';
  ctx.beginPath();
  ctx.arc(-1, -151, 2.4, 0, Math.PI * 2);
  ctx.fill();
  // centre fin (front)
  ctx.fillStyle = civDark;
  ctx.fillRect(-2.5, -44, 5, 46);
  // outline
  ctx.strokeStyle = 'rgba(20,16,12,.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-17, -10);
  ctx.lineTo(-17, -122);
  ctx.lineTo(-13, -132);
  ctx.lineTo(-13, -150);
  ctx.bezierCurveTo(-13, -176, -4, -194, 0, -202);
  ctx.bezierCurveTo(4, -194, 13, -176, 13, -150);
  ctx.lineTo(13, -132);
  ctx.lineTo(17, -122);
  ctx.lineTo(17, -10);
  ctx.stroke();
}

/** Exhaust flame below (0,0), `len` units long; `t` drives the flicker. */
function drawFlame(ctx: CanvasRenderingContext2D, len: number, width: number, t: number): void {
  if (len <= 1) return;
  const fl = 1 + 0.08 * Math.sin(t / 23) + 0.05 * Math.sin(t / 7.3);
  const L = len * fl;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(0, L * 0.25, 0, 0, L * 0.25, L * 0.9);
  glow.addColorStop(0, 'rgba(255,190,90,.55)');
  glow.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, L * 0.25, L * 0.9, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createLinearGradient(0, 0, 0, L);
  g.addColorStop(0, 'rgba(255,255,240,1)');
  g.addColorStop(0.25, 'rgba(255,226,120,.95)');
  g.addColorStop(0.6, 'rgba(255,130,40,.7)');
  g.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-width, 0);
  ctx.bezierCurveTo(-width * 1.2, L * 0.35, -width * 0.3, L * 0.7, 0, L);
  ctx.bezierCurveTo(width * 0.3, L * 0.7, width * 1.2, L * 0.35, width, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.beginPath();
  ctx.moveTo(-width * 0.45, 0);
  ctx.quadraticCurveTo(0, L * 0.45, width * 0.45, 0);
  ctx.fill();
  ctx.restore();
}

function puff(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, warm: number): void {
  if (a <= 0.01 || r <= 0.5) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  const c = warm > 0 ? mixHex('#d9d3c8', '#f0a860', warm) : '#d9d3c8';
  g.addColorStop(0, c.startsWith('#') ? hexA(c, a) : c.replace('rgb', 'rgba').replace(')', `,${a})`));
  g.addColorStop(1, 'rgba(200,195,185,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function hexA(hex: string, a: number): string {
  const s = hex.replace('#', '');
  return `rgba(${parseInt(s.slice(0, 2), 16)},${parseInt(s.slice(2, 4), 16)},${parseInt(s.slice(4, 6), 16)},${a})`;
}

function yearOf(g: Game): string {
  return fmtYear(g.year);
}

/* ------------------------------------------------------------------ */
/* Launch                                                              */
/* ------------------------------------------------------------------ */

const T_IGN = 1800;
const T_LIFT = 2500;
const T_SPACE = 5400;

interface Building {
  x: number;
  w: number;
  h: number;
  dome: boolean;
  lit: number[];
}

/**
 * The launch film for `civId`'s ship (just launched). `done` runs when it ends or is
 * skipped. Returns false (and runs nothing) when pre-rolls are off.
 */
export function playLaunch(app: App, civId: number, done: () => void): boolean {
  const g = app.game;
  if (!g || !presAnimOn()) return false;
  const civ = CIVS[civId];
  const sp = g.civs[civId]?.space;
  if (!civ || !sp) return false;
  const cap = g.cities.find((c) => c.id === sp.launchCityId) ?? g.cities.find((c) => c.civId === civId && c.buildings.includes('palace'));
  const flight = sp.arrivalTurn != null && sp.launchedTurn != null ? sp.arrivalTurn - sp.launchedTurn : 0;
  const pct = Math.round((sp.successAtLaunch ?? 0) * 100);
  const rm = reduceMotion();
  const rnd = seeded(((cap?.id ?? 1) * 7919 + g.turn) | 0);
  const stars = makeStars(99 + civId, 180);
  const skyline: Building[] = [];
  for (let x = -0.05; x < 1.05; ) {
    const w = 0.02 + rnd() * 0.045;
    const hh = 0.02 + rnd() * rnd() * 0.09;
    skyline.push({ x, w, h: hh, dome: rnd() < 0.18, lit: Array.from({ length: 6 }, () => rnd()) });
    x += w + rnd() * 0.01;
  }
  const smoke = Array.from({ length: 230 }, (_, i) => ({
    ts: i < 50 ? T_IGN + 80 + rnd() * 900 : T_LIFT + ((i - 50) / 180) * (T_SPACE - T_LIFT),
    vx: (rnd() * 2 - 1) * (i < 50 ? 1 : 0.25),
    vy: rnd(),
    r: 0.6 + rnd() * 0.8,
  }));
  let canvas: HTMLCanvasElement | null = null;
  let stopRumble: () => void = () => {};
  let ticked = 0;
  const cdEl = () => canvas?.parentElement?.querySelector('.ln-count') as HTMLElement | null;
  const capEl = () => canvas?.parentElement?.querySelector('.ln-cap') as HTMLElement | null;
  let lastCd = '';
  let lastPhase = '';

  const draw = (tRaw: number) => {
    if (!canvas) return;
    const t = rm ? 3900 : tRaw;
    const { w, h, ctx } = fitCanvas(canvas);
    const RH = Math.max(110, Math.min(h * 0.27, 230));
    const u = RH / 200;
    const yG = h * 0.8;
    const dt = Math.max(0, t - T_LIFT) / 1000;
    const acc = 1.45 * h;
    const alt = 0.5 * acc * dt * dt;
    const camY = Math.max(0, alt - h * 0.28);
    const k = clamp01(camY / (h * 3.2));
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, mixHex('#1c2a4d', '#010208', k));
    sky.addColorStop(0.62, mixHex('#6a5a7c', '#03050c', k));
    sky.addColorStop(0.8, mixHex('#e79a5c', '#060913', Math.min(1, k * 1.3)));
    sky.addColorStop(1, mixHex('#f3c07a', '#070a14', Math.min(1, k * 1.3)));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    drawStars(ctx, stars, w, h, 0.18 + 0.82 * clamp01((k - 0.15) / 0.5), t, camY * 0.04);
    // the world's curve as the ship leaves it
    const sp2 = span(t, T_SPACE - 900, LAUNCH_MS);
    if (sp2 > 0) {
      const R = w * 2.2;
      const cy = h + R - h * 0.2 * easeOut(sp2);
      const atm = ctx.createRadialGradient(w / 2, cy, R * 0.985, w / 2, cy, R * 1.03);
      atm.addColorStop(0, 'rgba(120,190,255,.9)');
      atm.addColorStop(1, 'rgba(120,190,255,0)');
      ctx.fillStyle = atm;
      ctx.beginPath();
      ctx.arc(w / 2, cy, R * 1.03, 0, Math.PI * 2);
      ctx.fill();
      const earth = ctx.createLinearGradient(0, cy - R, 0, cy - R + h * 0.25);
      earth.addColorStop(0, '#2d6a8f');
      earth.addColorStop(1, '#0c2233');
      ctx.fillStyle = earth;
      ctx.beginPath();
      ctx.arc(w / 2, cy, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(80,130,70,.55)';
      ctx.beginPath();
      ctx.ellipse(w * 0.32, cy - R + h * 0.03, w * 0.12, h * 0.018, -0.05, 0, Math.PI * 2);
      ctx.ellipse(w * 0.7, cy - R + h * 0.045, w * 0.09, h * 0.02, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    // ground: sun glow, skyline, gantry, pad (scrolls away with the camera)
    const gy = yG + camY;
    if (gy < h + 200) {
      const sun = ctx.createRadialGradient(w * 0.78, gy - 8, 0, w * 0.78, gy - 8, h * 0.35);
      sun.addColorStop(0, 'rgba(255,214,140,.75)');
      sun.addColorStop(1, 'rgba(255,170,90,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, gy - h * 0.4, w, h * 0.45);
      for (const b of skyline) {
        const bx = b.x * w;
        const bw = b.w * w;
        const bh = b.h * h * 1.2 + 6;
        ctx.fillStyle = '#2a1e22';
        ctx.fillRect(bx, gy - bh, bw, bh + 2);
        if (b.dome) {
          ctx.beginPath();
          ctx.arc(bx + bw / 2, gy - bh, bw / 2, Math.PI, 0);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,208,120,.8)';
        b.lit.forEach((v, i) => {
          if (v < 0.45) return;
          const wx = bx + 3 + ((i % 2) * (bw - 9)) / 1;
          const wy = gy - bh + 5 + Math.floor(i / 2) * 7;
          if (wy < gy - 3 && bw > 9) ctx.fillRect(wx, wy, 3, 3);
        });
      }
      ctx.fillStyle = '#16100f';
      ctx.fillRect(0, gy, w, h);
      // pad
      const cx = w / 2;
      ctx.fillStyle = '#3b3136';
      ctx.beginPath();
      ctx.moveTo(cx - 70 * u, gy);
      ctx.lineTo(cx - 50 * u, gy - 10 * u);
      ctx.lineTo(cx + 50 * u, gy - 10 * u);
      ctx.lineTo(cx + 70 * u, gy);
      ctx.closePath();
      ctx.fill();
      // gantry: lattice tower with a service arm that swings away at ignition
      const gx = cx + 44 * u;
      const top = gy - 10 * u - 180 * u;
      ctx.strokeStyle = '#a0573a';
      ctx.lineWidth = Math.max(1, 2 * u);
      ctx.strokeRect(gx, top, 18 * u, 170 * u);
      ctx.beginPath();
      for (let yy = 0; yy < 170; yy += 17) {
        ctx.moveTo(gx, top + yy * u);
        ctx.lineTo(gx + 18 * u, top + (yy + 17) * u);
        ctx.moveTo(gx + 18 * u, top + yy * u);
        ctx.lineTo(gx, top + (yy + 17) * u);
      }
      ctx.stroke();
      const armK = easeInOut(span(t, T_IGN - 500, T_IGN + 200));
      ctx.save();
      ctx.translate(gx, top + 40 * u);
      ctx.rotate(-armK * 1.1);
      ctx.fillStyle = '#a0573a';
      ctx.fillRect(-26 * u, -3 * u, 26 * u, 6 * u);
      ctx.restore();
      // red beacon
      ctx.fillStyle = Math.floor(t / 450) % 2 ? '#ff5040' : '#6a1f18';
      ctx.fillRect(gx + 7 * u, top - 5 * u, 4 * u, 5 * u);
    }
    // smoke (world space)
    for (const p of smoke) {
      if (t < p.ts) continue;
      const age = (t - p.ts) / 1000;
      const life = p.ts < T_LIFT ? 3.2 : 2.6;
      if (age > life) continue;
      const a0 = 1 - age / life;
      const worldAlt = p.ts < T_LIFT ? 0 : 0.5 * acc * Math.pow((p.ts - T_LIFT) / 1000, 2);
      const sx = w / 2 + p.vx * age * (p.ts < T_LIFT ? 150 : 40) * u * 2;
      const sy = yG - worldAlt + camY - 6 * u + (p.ts < T_LIFT ? -p.vy * age * 30 * u : 30 * u);
      const r = (p.ts < T_LIFT ? (14 + age * 38 * p.r) * 1.3 : 20 + age * 46 * p.r) * u;
      puff(ctx, sx, sy, r, (p.ts < T_LIFT ? 0.55 : 0.4) * a0, clamp01(1 - age * 1.4) * 0.6);
    }
    // rocket
    let rx = w / 2;
    let ry = yG - 10 * u - alt + camY;
    let scale = u;
    let tilt = 0;
    const out = easeInOut(span(t, T_SPACE, LAUNCH_MS));
    if (out > 0) {
      ry = ry - out * h * 0.14;
      scale = u * (1 - 0.62 * out);
      tilt = out * 0.22;
      rx += out * w * 0.08;
    }
    const shake = t > T_IGN && t < T_LIFT + 1200 ? Math.sin(t * 0.11) * 1.4 * (1 - span(t, T_LIFT, T_LIFT + 1200)) : 0;
    const flameLen = t < T_IGN ? 0 : t < T_LIFT ? 30 + 70 * span(t, T_IGN, T_LIFT) : 110 + 60 * span(t, T_LIFT, T_LIFT + 1500);
    ctx.save();
    ctx.translate(rx + shake, ry);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);
    drawFlame(ctx, flameLen, 11, t);
    drawRocket(ctx, civ.color, civ.colorDark);
    ctx.restore();
    // ignition flash on the pad
    if (t > T_IGN && t < T_LIFT + 700) {
      const fk = span(t, T_IGN, T_IGN + 250) * (1 - span(t, T_LIFT, T_LIFT + 700));
      const fg = ctx.createRadialGradient(w / 2, gy, 0, w / 2, gy, 160 * u);
      fg.addColorStop(0, `rgba(255,220,150,${0.7 * fk})`);
      fg.addColorStop(1, 'rgba(255,160,80,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(w / 2 - 160 * u, gy - 160 * u, 320 * u, 320 * u);
    }
    // DOM: countdown and captions
    const cd = rm ? '' : t < 600 ? '3' : t < 1200 ? '2' : t < T_IGN ? '1' : t < T_LIFT + 600 ? 'Lift-off' : '';
    if (cd !== lastCd) {
      lastCd = cd;
      const el = cdEl();
      if (el) {
        el.textContent = cd;
        el.classList.remove('ln-pop');
        void el.offsetWidth;
        if (cd) el.classList.add('ln-pop');
        el.classList.toggle('ln-count--word', cd.length > 1);
      }
      if (cd && cd.length === 1 && !rm) sfxChime([cd === '1' ? 880 : 660], 0, 0.035);
    }
    const phase = rm || t >= T_SPACE - 400 ? 'space' : 'pad';
    if (phase !== lastPhase) {
      lastPhase = phase;
      const el = capEl();
      if (el) {
        el.innerHTML =
          phase === 'pad'
            ? `<div class="t-eyebrow">Space flight · ${esc(yearOf(g))}</div><div class="ln-title">Launch from ${esc(cap?.name ?? 'the capital')}</div>`
            : `<div class="t-eyebrow">The ${esc(civ.adjective)} colony ship</div><div class="ln-title">Bound for the Far Star</div><div class="ln-sub">${flight ? `Arrival in ${flight} turn${flight === 1 ? '' : 's'}` : 'In flight'}${pct ? ` · ${pct}% chance of success` : ''}</div>`;
        el.classList.remove('ln-cap--in');
        void el.offsetWidth;
        el.classList.add('ln-cap--in');
      }
    }
    ticked++;
  };

  playPreroll({
    kind: 'launch',
    testid: 'launch-anim',
    className: 'ln-layer',
    durationMs: rm ? REDUCED_MS : LAUNCH_MS,
    html: `<canvas class="ln-canvas" aria-hidden="true"></canvas>
      <div class="ln-count" aria-live="polite"></div>
      <div class="ln-cap" data-testid="launch-caption"></div>
      <p class="pres-sr">The ${esc(civ.adjective)} spaceship lifts off from ${esc(cap?.name ?? 'the capital')}.</p>`,
    onStart: (hd) => {
      canvas = hd.layer.querySelector('canvas');
      draw(hd.elapsed());
      if (!rm) stopRumble = sfxRumble(5.2, T_IGN / 1000);
    },
    onFrame: (t, hd) => {
      draw(t);
      hd.layer.dataset.t = String(Math.round(t));
    },
    onEnd: () => stopRumble(),
    done,
  });
  void ticked;
  return true;
}

/* ------------------------------------------------------------------ */
/* Arrival                                                             */
/* ------------------------------------------------------------------ */

const shown = new WeakSet<Game>();

/**
 * The landing at the Far Star, played once per game before the end screen of a science
 * victory (ours or a rival's). Returns true when it plays; `then` opens the end screen.
 */
export function playArrivalOnce(app: App, then: () => void): boolean {
  const g = app.game;
  const v = g?.victory;
  if (!g || !v || v.type !== 'science' || shown.has(g) || !presAnimOn()) return false;
  shown.add(g);
  return playArrival(app, v.winnerCivId, then);
}

export function playArrival(app: App, civId: number, done: () => void): boolean {
  const g = app.game;
  const civ = CIVS[civId];
  if (!g || !civ) return false;
  const mine = civId === g.config.playerCivId;
  const colonists = g.civs[civId]?.space?.colonists ?? 0;
  const rm = reduceMotion();
  const stars = makeStars(4242, 220);
  const rnd = seeded(777 + civId);
  const ridge = (n: number) => Array.from({ length: n }, () => rnd());
  const ridges = [ridge(9), ridge(13), ridge(17)];
  const spires = Array.from({ length: 9 }, () => ({ x: rnd(), h: 0.4 + rnd() * 0.6, w: 0.5 + rnd() * 0.8 }));
  const dust = Array.from({ length: 26 }, () => ({ dir: rnd() < 0.5 ? -1 : 1, v: 0.4 + rnd(), r: 0.6 + rnd() * 0.8, up: rnd() }));
  let canvas: HTMLCanvasElement | null = null;
  let lastPhase = '';
  let chimed = false;
  const T_B = 2400;
  const T_TOUCH = 4700;

  const ridgeY = (vals: number[], x: number, base: number, amp: number) => {
    const f = x * (vals.length - 1);
    const i = Math.min(vals.length - 2, Math.floor(f));
    const k = f - i;
    const s = k * k * (3 - 2 * k);
    return base - amp * (vals[i]! * (1 - s) + vals[i + 1]! * s);
  };

  const drawLander = (ctx: CanvasRenderingContext2D, legs: number) => {
    // 100 units wide-ish, base at 0
    ctx.strokeStyle = '#b9b4a8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const s of [-1, 1]) {
      ctx.moveTo(s * 18, -22);
      ctx.lineTo(s * (18 + 20 * legs), -4 + 4 * (1 - legs));
    }
    ctx.stroke();
    ctx.fillStyle = '#b9b4a8';
    for (const s of [-1, 1]) ctx.fillRect(s * (18 + 20 * legs) - 5, -4 + 4 * (1 - legs), 10, 3);
    const gb = ctx.createLinearGradient(-26, 0, 26, 0);
    gb.addColorStop(0, '#8e8a82');
    gb.addColorStop(0.45, '#f2efe6');
    gb.addColorStop(1, '#a29e94');
    ctx.fillStyle = gb;
    ctx.beginPath();
    ctx.moveTo(-26, -14);
    ctx.lineTo(26, -14);
    ctx.lineTo(18, -56);
    ctx.quadraticCurveTo(0, -70, -18, -56);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = civ.color;
    ctx.fillRect(-24, -26, 48, 8);
    ctx.fillStyle = '#233';
    ctx.beginPath();
    ctx.arc(0, -42, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9fd0e8';
    ctx.beginPath();
    ctx.arc(-1.5, -43.5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a4a52';
    ctx.fillRect(-9, -14, 18, 6);
    // dish
    ctx.strokeStyle = '#d9d4c8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, -60);
    ctx.lineTo(16, -72);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(18, -75, 8, 3, -0.5, 0, Math.PI * 2);
    ctx.stroke();
  };

  const draw = (tRaw: number) => {
    if (!canvas) return;
    const t = rm ? ARRIVAL_MS : tRaw;
    const { w, h, ctx } = fitCanvas(canvas);
    const u = Math.max(0.8, Math.min(h / 520, w / 420, 1.8));
    if (t < T_B) {
      // Phase A: approach through deep space toward the planet under two suns.
      ctx.fillStyle = '#020309';
      ctx.fillRect(0, 0, w, h);
      drawStars(ctx, stars, w, h, 1, t, t * 0.01);
      const a = t / T_B;
      const sunX = w * 0.8;
      const sunY = h * 0.2;
      for (const [dx, r, c] of [[0, 34, '255,236,180'], [26, 18, '255,170,110']] as [number, number, string][]) {
        const gg = ctx.createRadialGradient(sunX + dx * u, sunY + dx * 0.4 * u, 0, sunX + dx * u, sunY + dx * 0.4 * u, r * 4 * u);
        gg.addColorStop(0, `rgba(${c},1)`);
        gg.addColorStop(0.18, `rgba(${c},.9)`);
        gg.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(sunX + dx * u, sunY + dx * 0.4 * u, r * 4 * u, 0, Math.PI * 2);
        ctx.fill();
      }
      const grow = Math.pow(a, 2.3);
      const pr = Math.min(w, h) * (0.07 + 1.6 * grow);
      const px = w * 0.42;
      const py = h * (0.58 + 0.9 * grow);
      const pg = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.4, pr * 0.1, px, py, pr);
      pg.addColorStop(0, '#9fdcc0');
      pg.addColorStop(0.55, '#3a8f86');
      pg.addColorStop(1, '#0e2f3a');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(230,200,150,.28)';
      for (let i = 0; i < 4; i++) ctx.fillRect(px - pr, py - pr * 0.6 + i * pr * 0.34, pr * 2, pr * 0.07);
      ctx.restore();
      const rim = ctx.createRadialGradient(px, py, pr * 0.96, px, py, pr * 1.08);
      rim.addColorStop(0, 'rgba(160,240,255,.7)');
      rim.addColorStop(1, 'rgba(160,240,255,0)');
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(px, py, pr * 1.08, 0, Math.PI * 2);
      ctx.fill();
      // the ship, closing on the planet
      const sx = w * (0.14 + 0.28 * easeInOut(a));
      const sy = h * (0.26 + 0.3 * easeInOut(a));
      const ss = u * 0.32 * (1 - 0.6 * a);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI * 0.62);
      ctx.scale(ss, ss);
      drawFlame(ctx, 70, 9, t);
      drawRocket(ctx, civ.color, civ.colorDark);
      ctx.restore();
      // entry glow into phase B
      const fl = span(t, T_B - 450, T_B);
      if (fl > 0) {
        ctx.fillStyle = `rgba(220,245,240,${fl * 0.9})`;
        ctx.fillRect(0, 0, w, h);
      }
      return;
    }
    // Phase B: the surface at dusk; the lander burns down, touches down, raises the flag.
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#16213d');
    sky.addColorStop(0.5, '#51477a');
    sky.addColorStop(0.78, '#d99b7e');
    sky.addColorStop(1, '#f2c68f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    drawStars(ctx, stars.slice(0, 90), w, h * 0.55, 0.55, t);
    // ringed moon
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#c6b3d8';
    ctx.beginPath();
    ctx.arc(w * 0.2, h * 0.2, 26 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,220,255,.7)';
    ctx.lineWidth = 2.5 * u;
    ctx.beginPath();
    ctx.ellipse(w * 0.2, h * 0.2, 46 * u, 10 * u, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const hz = h * 0.66;
    for (const [dx, r, c] of [[0, 30, '255,238,190'], [44, 15, '255,176,112']] as [number, number, string][]) {
      const x = w * 0.72 + dx * u;
      const y = hz - 10 * u - dx * 0.2 * u;
      const gg = ctx.createRadialGradient(x, y, 0, x, y, r * 5 * u);
      gg.addColorStop(0, `rgba(${c},1)`);
      gg.addColorStop(0.2, `rgba(${c},.85)`);
      gg.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(x, y, r * 5 * u, 0, Math.PI * 2);
      ctx.fill();
    }
    const cols = ['#6b527f', '#3f2f58', '#211832'];
    const bases = [hz + 6, hz + h * 0.08, hz + h * 0.17];
    const amps = [h * 0.1, h * 0.09, h * 0.05];
    ridges.forEach((vals, i) => {
      ctx.fillStyle = cols[i]!;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 6) {
        let y = ridgeY(vals, x / w, bases[i]!, amps[i]!);
        if (i === 2) y = Math.max(y, bases[i]! - amps[i]! * (Math.abs(x / w - 0.5) < 0.18 ? 0 : 1)); // a flat landing plain
        if (i === 2 && Math.abs(x / w - 0.5) < 0.2) y = bases[i]!;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    });
    // alien spires in the near ground
    ctx.fillStyle = '#18112a';
    for (const s of spires) {
      const off = s.x - 0.5;
      if (off > -0.22 && off < 0.22) continue; // keep the landing plain clear
      const x = s.x * w;
      const base = bases[2]! + 4;
      const sh = s.h * h * 0.16;
      ctx.beginPath();
      ctx.moveTo(x - 4 * s.w * u, base);
      ctx.quadraticCurveTo(x - 2 * u, base - sh * 0.6, x, base - sh);
      ctx.quadraticCurveTo(x + 2 * u, base - sh * 0.6, x + 4 * s.w * u, base);
      ctx.fill();
      ctx.fillStyle = 'rgba(140,255,210,.8)';
      ctx.beginPath();
      ctx.arc(x, base - sh, 2.4 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#18112a';
    }
    const ground = bases[2]!;
    const d = easeOut(span(t, T_B + 150, T_TOUCH));
    const ly = -80 * u + (ground + 80 * u) * d;
    const lx = w / 2;
    const legs = easeOut(span(t, T_B + 1300, T_B + 1900));
    const burn = t < T_TOUCH ? 0.35 + 0.65 * (1 - d) : 0;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.scale(u * 1.25, u * 1.25);
    if (burn > 0) drawFlame(ctx, 26 + 70 * burn, 8, t);
    drawLander(ctx, legs);
    ctx.restore();
    // touchdown dust
    for (const p of dust) {
      const age = (t - T_TOUCH + 250) / 1000;
      if (age < 0 || age > 1.6) continue;
      const a = (1 - age / 1.6) * 0.5;
      puff(ctx, lx + p.dir * p.v * age * 150 * u, ground - p.up * 12 * u - age * 10 * u, (8 + age * 30 * p.r) * u, a, 0.35);
    }
    // the colony flag
    const fk = easeOut(span(t, T_TOUCH + 250, T_TOUCH + 1100));
    if (fk > 0) {
      const fx = lx + 70 * u;
      const top = ground - 70 * u * fk;
      ctx.strokeStyle = '#e8e2d4';
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.moveTo(fx, ground);
      ctx.lineTo(fx, top);
      ctx.stroke();
      ctx.fillStyle = civ.color;
      ctx.beginPath();
      ctx.moveTo(fx, top);
      const fw = 34 * u * fk;
      for (let i = 0; i <= 8; i++) {
        const x = fx + (fw * i) / 8;
        ctx.lineTo(x, top + Math.sin(t / 160 + i * 0.9) * 2.2 * u * (i / 8));
      }
      for (let i = 8; i >= 0; i--) {
        const x = fx + (fw * i) / 8;
        ctx.lineTo(x, top + 20 * u + Math.sin(t / 160 + i * 0.9) * 2.2 * u * (i / 8));
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = civ.colorDark;
      ctx.fillRect(fx, top, 4 * u * fk, 20 * u);
    }
    // entry flash fading out
    const fo = 1 - span(t, T_B, T_B + 500);
    if (fo > 0) {
      ctx.fillStyle = `rgba(220,245,240,${fo * 0.9})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (!chimed && t >= T_TOUCH && !rm) {
      chimed = true;
      sfxChime([523.3, 659.3, 784], 0, 0.04);
    }
  };

  const setCaption = (t: number, layer: HTMLElement) => {
    const phase = rm || t >= T_TOUCH ? 'landed' : t >= T_B ? 'descent' : 'approach';
    if (phase === lastPhase) return;
    lastPhase = phase;
    const el = layer.querySelector('.ln-cap') as HTMLElement | null;
    if (!el) return;
    const who = mine ? `Our colony ship` : `The ${civ.adjective} colony ship`;
    el.innerHTML =
      phase === 'approach'
        ? `<div class="t-eyebrow">${esc(yearOf(g))} · Deep space</div><div class="ln-title">${esc(who)} nears the Far Star</div>`
        : phase === 'descent'
          ? `<div class="t-eyebrow">${esc(yearOf(g))} · Descent</div><div class="ln-title">Landfall</div>`
          : `<div class="t-eyebrow">${esc(yearOf(g))} · The Far Star</div><div class="ln-title">${mine ? 'A new world is ours' : `The ${esc(civ.name)} reach a new world`}</div>${colonists ? `<div class="ln-sub">${colonists.toLocaleString('en-US')} colonists make landfall</div>` : ''}`;
    el.classList.remove('ln-cap--in');
    void el.offsetWidth;
    el.classList.add('ln-cap--in');
  };

  playPreroll({
    kind: 'arrival',
    testid: 'arrival-anim',
    className: `ln-layer ar-layer${mine ? '' : ' ar-rival'}`,
    durationMs: rm ? REDUCED_MS : ARRIVAL_MS,
    html: `<canvas class="ln-canvas" aria-hidden="true"></canvas>
      <div class="ln-cap" data-testid="arrival-caption"></div>`,
    onStart: (hd) => {
      canvas = hd.layer.querySelector('canvas');
      draw(hd.elapsed());
      setCaption(hd.elapsed(), hd.layer);
      if (!rm) sfxRumble(2.2, T_B / 1000 + 0.2);
    },
    onFrame: (t, hd) => {
      draw(t);
      setCaption(t, hd.layer);
      hd.layer.dataset.t = String(Math.round(t));
    },
    done,
  });
  return true;
}

/* ------------------------------------------------------------------ */
/* Rival launches                                                      */
/* ------------------------------------------------------------------ */

const announced = new WeakMap<Game, Set<number>>();

/**
 * A rival civ launched (this turn or the last): a small animated notice over the map.
 * Cheap to call on every HUD refresh; each launch is announced once per game session.
 */
export function noticeAiLaunches(app: App): void {
  const g = app.game;
  if (!g || g.victory || !presAnimOn()) return;
  let seen = announced.get(g);
  if (!seen) {
    seen = new Set();
    announced.set(g, seen);
  }
  const pid = g.config.playerCivId;
  for (const c of g.civs) {
    if (c.id === pid || !c.space || c.space.launchedTurn == null || c.space.lost || seen.has(c.id)) continue;
    seen.add(c.id);
    if (c.space.launchedTurn < g.turn - 1) continue; // an old launch (loaded save): no fanfare
    showLaunchNotice(app, c.id);
  }
}

function showLaunchNotice(app: App, civId: number): void {
  const g = app.game!;
  const civ = CIVS[civId]!;
  const sp = g.civs[civId]!.space!;
  const met = g.playerCiv.met.includes(civId);
  const name = met ? civ.name : 'An unknown rival';
  const home = g.cities.find((c) => c.id === sp.launchCityId);
  const eta = sp.arrivalTurn != null ? Math.max(0, sp.arrivalTurn - g.turn) : null;
  document.querySelector('[data-testid="ai-launch-notice"]')?.remove();
  const el = document.createElement('div');
  el.className = `ln-notice${reduceMotion() ? ' pres-reduced' : ''}`;
  el.dataset.testid = 'ai-launch-notice';
  el.setAttribute('role', 'status');
  el.style.setProperty('--ln-civ', civ.color);
  el.innerHTML = `
    <div class="ln-notice__sky" aria-hidden="true">
      <svg viewBox="0 0 40 80" class="ln-notice__rocket"><path d="M20 4 C26 14 27 24 27 34 L27 56 L33 66 L27 64 L13 64 L7 66 L13 56 L13 34 C13 24 14 14 20 4Z" fill="#efeadf"/><rect x="13" y="42" width="14" height="6" fill="${civ.color}"/><path class="ln-notice__flame" d="M14 64 Q20 86 26 64Z" fill="#ffb454"/></svg>
    </div>
    <div class="ln-notice__text">
      <div class="t-eyebrow">Space race</div>
      <strong>${esc(met ? `The ${name}` : name)} launched a spaceship${home && met ? ` from ${esc(home.name)}` : ''}.</strong>
      <span>${eta != null ? `It reaches the Far Star in ${eta} turn${eta === 1 ? '' : 's'}.` : ''}${home && met ? ` Capture ${esc(home.name)} to stop it.` : ''}</span>
    </div>
    <div class="ln-notice__acts">
      <button type="button" class="btn btn--secondary btn--sm" data-testid="ai-launch-view">Space race</button>
      <button type="button" class="btn btn--ghost btn--sm" data-testid="ai-launch-close" aria-label="Dismiss">OK</button>
    </div>`;
  const close = () => {
    clearTimeout(timer);
    el.classList.add('ln-notice--out');
    setTimeout(() => el.remove(), 220);
  };
  el.querySelector('[data-testid="ai-launch-close"]')!.addEventListener('click', close);
  el.querySelector('[data-testid="ai-launch-view"]')!.addEventListener('click', () => {
    close();
    app.showSpaceship();
  });
  const timer = window.setTimeout(close, 9000);
  document.body.appendChild(el);
  presLog('ai-launch');
}
