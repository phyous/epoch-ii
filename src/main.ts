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

function renderLoading(root: HTMLElement, status: string): void {
  root.innerHTML = `
    <div class="loading" data-testid="loading" role="status" aria-live="polite" aria-busy="true">
      <div class="loading-vista" aria-hidden="true">
        <div class="loading-splash"></div>
        <div class="loading-vignette"></div>
      </div>
      <div class="loading-panel civ2-frame">
        <div class="civ2-titlebar"><span class="title-text">Epoch II</span></div>
        <div class="loading-panel-body">
          <img
            class="loading-banner"
            src="./assets/title_banner.png"
            alt="Epoch II"
            width="732"
            height="160"
          />
          <div class="loading-track" data-testid="loading-progress" aria-hidden="true">
            <div class="loading-bar" data-testid="loading-bar"></div>
          </div>
          <div class="loading-spinner" data-testid="loading-spinner" aria-hidden="true"></div>
          <p class="loading-status" data-testid="loading-status">${escapeHtml(status)}</p>
        </div>
      </div>
    </div>`;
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

  renderLoading(root, 'Loading Epoch II…');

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
    const app = new App(root, assets);
    app.start();
  } catch (err) {
    window.clearInterval(rotateId);
    console.error(err);
    renderError(root, err);
  }
}

main();
