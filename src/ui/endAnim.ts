/**
 * PRES-20 animated end sequence (Civ II's victory / retirement tally). Additive: it
 * animates the end screen that app.ts showEndScreen already renders.
 *
 *   ~0.0 s  the hero (eyebrow, title, message) rises in; brass rays behind a victory
 *   ~0.4 s  the final score and Civilization Rating count up
 *   ~0.9 s  "Score through history" replays: every civ's line draws across the chart
 *           while a year cursor sweeps from the first recorded turn to the last
 *   stagger panels (cities, wonders, milestones) settle in
 *   ~3.6 s  the Hall of Fame panel comes into view and this game's entry glows, with
 *           its place ("New entry — #2")
 *
 * Click / tap / Esc / Enter / Space during the sequence jumps to the final state (Esc does
 * not leave the screen). "Replay history" re-runs the chart sweep. Reduced motion and
 * automation (unless `window.__epochPres`) show the final state at once.
 *
 * Hook (end of app.ts showEndScreen): `animateEndScreen(overlay, g.scoreHistory, hall.place);`
 */
import { presAnimOn, reduceMotion, presLog, easeOut, easeInOut, span, pushKeys } from './presShared';
import { formatYear } from '../game/year';

type Hist = { t: number; y: number; s: Record<number, number> }[];

export const END_ANIM_MS = 4200;
/* Chart geometry, mirrors historyChartSvg (scoreUi.ts). */
const CW = 640;
const CL = 40;
const CR = 12;
const CT = 12;
const CB = 28;

interface Counter {
  el: HTMLElement;
  to: number;
  suffix: string;
}

export function animateEndScreen(overlay: HTMLElement, history: Hist, place: number | null, opts?: { countUp?: boolean; added?: boolean }): void {
  const eg = overlay.querySelector('.eg') as HTMLElement | null;
  if (!eg) return;
  const chart = eg.querySelector('[data-testid="eg-chart"]') as SVGSVGElement | null;
  addReplayButton(eg, chart, history);
  markHallEntry(eg, place, opts?.added ?? true);
  // DEFEAT-SCORE-CHART-EMPTY: a hidden tab runs no animation frames — the chart would stay
  // clipped at its first year. Show the final state at once instead.
  if (!presAnimOn() || reduceMotion() || document.hidden) {
    eg.dataset.anim = 'done';
    eg.querySelector('.hof-current')?.classList.add('hof-glow');
    return;
  }
  presLog('end');
  eg.dataset.anim = 'playing';
  eg.classList.add('eg--anim');
  eg.querySelectorAll<HTMLElement>('.eg__timeline li').forEach((li, i) => li.style.setProperty('--i', String(i)));
  const counters: Counter[] = [];
  for (const id of opts?.countUp === false ? [] : ['end-final-score', 'end-rating-pct']) {
    const el = eg.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
    if (!el) continue;
    const m = /^(-?\d+)(.*)$/.exec(el.textContent?.trim() ?? '');
    if (!m) continue;
    el.dataset.final = el.textContent ?? '';
    counters.push({ el, to: Number(m[1]), suffix: m[2] ?? '' });
    el.textContent = `0${m[2] ?? ''}`;
  }
  const sweep = chartSweep(chart, history);
  const start = performance.now();
  let raf = 0;
  let finished = false;
  let userScrolled = false;
  const onScroll = () => (userScrolled = true);
  eg.addEventListener('wheel', onScroll, { passive: true, once: true });
  eg.addEventListener('touchmove', onScroll, { passive: true, once: true });
  // Frames can stall (background tab, throttled window): the sequence still ends on time, so
  // the chart is never left showing only its first year.
  let fallback = 0;
  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    clearTimeout(fallback);
    popKeys();
    eg.removeEventListener('pointerdown', onPointer, true);
    for (const c of counters) c.el.textContent = c.el.dataset.final ?? `${c.to}${c.suffix}`;
    sweep?.(1);
    eg.classList.add('eg--anim-done');
    eg.dataset.anim = 'done';
    const row = eg.querySelector('.hof-current') as HTMLElement | null;
    row?.classList.add('hof-glow');
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopImmediatePropagation();
      finish();
    }
  };
  const onPointer = (e: Event) => {
    if ((e.target as HTMLElement | null)?.closest('button, a, summary, input, select')) return;
    finish();
  };
  const popKeys = pushKeys(onKey);
  eg.addEventListener('pointerdown', onPointer, true);
  let scrolled = false;
  const tick = () => {
    if (finished || !eg.isConnected) {
      popKeys();
      return;
    }
    const t = performance.now() - start;
    const k = easeOut(span(t, 400, 1900));
    for (const c of counters) c.el.textContent = `${Math.round(c.to * k)}${c.suffix}`;
    sweep?.(easeInOut(span(t, 900, 3400)));
    if (!scrolled && t > 3500) {
      scrolled = true;
      const hof = eg.querySelector('[data-testid="end-hof"]') as HTMLElement | null;
      if (hof && !userScrolled) {
        const r = hof.getBoundingClientRect();
        if (r.top > eg.clientHeight - 80) hof.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    if (t >= END_ANIM_MS) {
      finish();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  fallback = window.setTimeout(() => {
    if (eg.isConnected) finish();
  }, END_ANIM_MS + 600);
}

/** "New entry — #n" on this game's Hall of Fame row. */
function markHallEntry(eg: HTMLElement, place: number | null, added: boolean): void {
  const row = eg.querySelector('.hof-current') as HTMLElement | null;
  if (!row || row.querySelector('.hof-new')) return;
  const cell = row.children[1] as HTMLElement | undefined;
  cell?.insertAdjacentHTML(
    'beforeend',
    ` <span class="hof-new" data-testid="hof-new">${place ? (added ? `New entry · #${place}` : `This game · #${place}`) : 'This game'}</span>`
  );
}

/**
 * Draw-on for the history chart. Returns `set(p)` for p in [0, 1]: lines revealed up to p
 * with a year cursor at the front (cursor hidden at 1).
 */
const sweeps = new WeakMap<SVGSVGElement, (p: number) => void>();

function chartSweep(svg: SVGSVGElement | null, history: Hist): ((p: number) => void) | null {
  if (!svg || history.length < 2) return null;
  const known = sweeps.get(svg);
  if (known) return known;
  const lines = [...svg.querySelectorAll('polyline, circle.eg-chart-end')] as SVGElement[];
  if (!lines.length) return null;
  const NS = 'http://www.w3.org/2000/svg';
  const H = Number(svg.viewBox.baseVal?.height) || 240;
  // Clip everything to the left of the cursor.
  const clipId = `eg-clip-${Math.floor(performance.now())}`;
  const defs = document.createElementNS(NS, 'defs');
  const clip = document.createElementNS(NS, 'clipPath');
  clip.setAttribute('id', clipId);
  const rect = document.createElementNS(NS, 'rect');
  rect.setAttribute('x', '0');
  rect.setAttribute('y', '0');
  rect.setAttribute('height', String(H));
  rect.setAttribute('width', String(CL));
  clip.appendChild(rect);
  defs.appendChild(clip);
  svg.insertBefore(defs, svg.firstChild);
  const group = document.createElementNS(NS, 'g');
  group.setAttribute('clip-path', `url(#${clipId})`);
  lines[0]!.parentNode!.insertBefore(group, lines[0]!);
  for (const l of lines) group.appendChild(l);
  const cursor = document.createElementNS(NS, 'g');
  cursor.setAttribute('class', 'eg-cursor');
  cursor.setAttribute('data-testid', 'eg-chart-cursor');
  cursor.innerHTML = `<line y1="${CT}" y2="${H - CB}" stroke="#86631f" stroke-width="1.5" stroke-dasharray="3 3"/>
    <rect y="${CT + 2}" height="18" rx="3" fill="#1e160f" opacity=".85"/><text y="${CT + 15}" font-size="12" font-weight="700" fill="#fbeec4" text-anchor="middle"></text>`;
  svg.appendChild(cursor);
  const label = cursor.querySelector('text')!;
  const tag = cursor.querySelector('rect')!;
  const t0 = history[0]!.t;
  const t1 = history[history.length - 1]!.t;
  let lastYear = '';
  const set = (p: number) => {
    const x = CL + p * (CW - CL - CR);
    rect.setAttribute('width', String(p >= 1 ? CW : x));
    if (p >= 1 || p <= 0) {
      cursor.style.display = p >= 1 ? 'none' : '';
      if (p >= 1) return;
    }
    cursor.style.display = '';
    const turn = t0 + p * (t1 - t0);
    let yr = history[0]!.y;
    for (const h of history) if (h.t <= turn) yr = h.y;
    const txt = formatYear(yr);
    cursor.setAttribute('transform', `translate(${x.toFixed(1)},0)`);
    if (txt !== lastYear) {
      lastYear = txt;
      label.textContent = txt;
      const w = txt.length * 7 + 12;
      tag.setAttribute('x', String(-w / 2));
      tag.setAttribute('width', String(w));
    }
    // keep the tag inside the plot
    const w = Number(tag.getAttribute('width')) || 60;
    const shift = Math.max(CL + w / 2, Math.min(CW - CR - w / 2, x)) - x;
    label.setAttribute('x', String(shift));
    tag.setAttribute('x', String(shift - w / 2));
  };
  sweeps.set(svg, set);
  return set;
}

function addReplayButton(eg: HTMLElement, svg: SVGSVGElement | null, history: Hist): void {
  if (!svg || history.length < 2) return;
  const panel = svg.closest('.eg__chart');
  if (!panel || panel.querySelector('[data-testid="eg-replay"]')) return;
  const head = panel.querySelector('.t-eyebrow');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn--ghost btn--sm eg-replay';
  btn.dataset.testid = 'eg-replay';
  btn.textContent = 'Replay history';
  (head ?? panel.firstChild)?.after(btn);
  let sweep: ((p: number) => void) | null = null;
  let raf = 0;
  btn.addEventListener('click', () => {
    sweep ??= chartSweep(svg, history);
    if (!sweep) return;
    cancelAnimationFrame(raf);
    const run = sweep;
    if (reduceMotion()) {
      run(1);
      return;
    }
    const start = performance.now();
    eg.dataset.replay = 'playing';
    const tick = () => {
      const p = span(performance.now() - start, 0, 2600);
      run(easeInOut(p));
      if (p < 1 && eg.isConnected) raf = requestAnimationFrame(tick);
      else eg.dataset.replay = 'done';
    };
    raf = requestAnimationFrame(tick);
  });
}
