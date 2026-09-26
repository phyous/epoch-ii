import './ui/fonts.css';
import './style.css';
import './ui/responsive.css';
import './ui/screens.css';
import './ui/ui3.css';
import './ui/theme.css';
import './ui/hud.css';
import './ui/city.css';
import { loadAssets } from './ui/assets';
import { loadCanvasFonts } from './ui/canvasFont';
import { App } from './ui/app';
import { LOADING_TIPS } from './ui/tips';

const STATUS_ROTATION = [
  'Loading assets…',
  'Charting the known world…',
  'Mustering the empire…',
  'Forging oak & brass…',
];

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A tip index that differs from the last session's, so returning players see a new line. */
function firstTipIndex(): number {
  let i = Math.floor(Math.random() * LOADING_TIPS.length);
  try {
    const last = Number(localStorage.getItem('epoch-ii-last-tip'));
    if (Number.isFinite(last) && last === i) i = (i + 1) % LOADING_TIPS.length;
    localStorage.setItem('epoch-ii-last-tip', String(i));
  } catch {
    /* storage blocked: any tip will do */
  }
  return i;
}

/**
 * Loading screen (DIRECTION §10): the painted splash keeps its slow drift; over it sit the
 * wordmark plaque, a brass progress bar with the status line, and a rotating serif tip.
 */
function renderLoading(root: HTMLElement, status: string, tip: string): void {
  root.innerHTML = `
    <div class="loading" data-testid="loading" role="status" aria-live="polite" aria-busy="true">
      <div class="loading-vista" aria-hidden="true">
        <div class="loading-splash"></div>
        <div class="loading-vignette"></div>
      </div>
      <div class="loading-panel loading-panel--v2">
        <div class="loading-panel-body">
          <img
            class="loading-banner"
            src="./assets/title_banner.png"
            alt="Epoch II"
            width="732"
            height="160"
          />
          <div class="loading-meter">
            <div class="loading-track" data-testid="loading-progress" aria-hidden="true">
              <div class="loading-bar" data-testid="loading-bar"></div>
            </div>
            <div class="loading-status-row">
              <span class="loading-spinner" data-testid="loading-spinner" aria-hidden="true"></span>
              <p class="loading-status" data-testid="loading-status">${escapeHtml(status)}</p>
            </div>
          </div>
          <p class="loading-tip" data-testid="loading-tip" aria-live="off"><span class="loading-tip-text">${escapeHtml(tip)}</span></p>
        </div>
      </div>
    </div>`;
}

/** Swap the tip with a short cross-fade (instant under reduced motion). */
function setTip(root: HTMLElement, text: string): void {
  const el = root.querySelector<HTMLElement>('.loading-tip-text');
  if (!el) return;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    el.textContent = text;
    return;
  }
  el.classList.add('is-out');
  window.setTimeout(() => {
    el.textContent = text;
    el.classList.remove('is-out');
  }, 320);
}

function setStatus(root: HTMLElement, text: string): void {
  const el = root.querySelector('[data-testid="loading-status"]');
  if (el) el.textContent = text;
}

function setProgress(root: HTMLElement, ratio: number): void {
  const bar = root.querySelector<HTMLElement>('[data-testid="loading-bar"]');
  const track = root.querySelector<HTMLElement>('[data-testid="loading-progress"]');
  if (!bar || !track) return;
  const pct = Math.max(0, Math.min(1, ratio));
  track.classList.add('loading-track--determinate');
  bar.style.width = `${Math.round(pct * 100)}%`;
}

function renderError(root: HTMLElement, err: unknown): void {
  const detail = escapeHtml(String(err));
  root.innerHTML = `
    <div class="loading loading--error" data-testid="loading" role="alert">
      <div class="loading-vista" aria-hidden="true">
        <div class="loading-splash"></div>
        <div class="loading-vignette"></div>
      </div>
      <div class="loading-panel civ2-frame loading-panel--error">
        <div class="civ2-titlebar"><span class="title-text">Dispatch Failed</span></div>
        <div class="loading-panel-body">
          <img
            class="loading-banner"
            src="./assets/title_banner.png"
            alt="Epoch II"
            width="732"
            height="160"
          />
          <p class="loading-error-title">The campaign could not be mustered.</p>
          <p class="loading-status loading-status--error" data-testid="loading-status">${detail}</p>
          <p class="loading-retry">Hard refresh (Ctrl+Shift+R) or check your connection, commander.</p>
        </div>
      </div>
    </div>`;
}

async function main(): Promise<void> {
  const root = document.querySelector<HTMLDivElement>('#app');
  if (!root) throw new Error('#app missing');

  let tipIdx = firstTipIndex();
  renderLoading(root, 'Loading Epoch II…', LOADING_TIPS[tipIdx]!);
  const tipId = window.setInterval(() => {
    tipIdx = (tipIdx + 1) % LOADING_TIPS.length;
    setTip(root, LOADING_TIPS[tipIdx]!);
  }, 5200);

  let rot = 0;
  const rotateId = window.setInterval(() => {
    // Only rotate while still indeterminate (no progress ratio yet / soft cue)
    const track = root.querySelector('.loading-track--determinate');
    if (track) return;
    rot = (rot + 1) % STATUS_ROTATION.length;
    setStatus(root, STATUS_ROTATION[rot]!);
  }, 1400);

  try {
    // The first map frame waits for the canvas UI font (loaded alongside the sprites).
    const [assets] = await Promise.all([
      loadAssets((label, ratio) => {
        setStatus(root, label);
        if (typeof ratio === 'number') setProgress(root, ratio);
      }),
      loadCanvasFonts(),
    ]);
    window.clearInterval(rotateId);
    window.clearInterval(tipId);
    const app = new App(root, assets);
    app.start();
  } catch (err) {
    window.clearInterval(rotateId);
    window.clearInterval(tipId);
    console.error(err);
    renderError(root, err);
  }
}

main();
