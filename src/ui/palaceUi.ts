/**
 * The Palace (Throne Room successor; DIRECTION.md §7.2, task 34, Civ II PRES-03/04, UI-12).
 *
 * A pixel-art hall built from six areas × four tiers (public/assets/palace.png, generated
 * by scripts/art/build-moments.mjs). Milestones grant improvements (presentation.ts);
 * the player picks the area to upgrade, previews it in the hall, then builds it. The
 * choice persists in the save. Reachable from Kingdom ▸ View Throne Room (Shift+H) and
 * Advisors, and played as a skippable moment when a milestone is reached.
 */
import type { App } from './app';
import type { Game } from '../game/game';
import { escHtml as esc } from './moments';
import { glyph } from './glyphs';
import {
  ensurePresentation,
  upgradePalace,
  palaceComplete,
  PALACE_AREAS,
  PALACE_AREA_INFO,
  PALACE_MAX_TIER,
  type PalaceArea,
} from '../game/presentation';
import { sfxUiClick, sfxUiConfirm, sfxUiOpenModal } from '../game/sound';

/** Draw order of the layers (rows of palace.png). */
const LAYER_ORDER: PalaceArea[] = ['walls', 'windows', 'hangings', 'floor', 'throne', 'pillars'];
const FW = 192;
const FH = 112;

/** The largest whole-pixel scale that fits `w`×`h` CSS px. */
export function palaceScale(w: number, h: number): number {
  return Math.max(1, Math.min(5, Math.floor(Math.min(w / FW, h / FH))));
}

/** The hall as stacked sprite layers at scale k; `preview` shows one area one tier up. */
export function palaceHallHtml(tiers: Record<PalaceArea, number>, k: number, preview: PalaceArea | null = null): string {
  const layers = LAYER_ORDER.map((a, row) => {
    const t = preview === a ? Math.min(PALACE_MAX_TIER, tiers[a] + 1) : tiers[a];
    return `<i class="pl-layer${preview === a ? ' is-preview' : ''}" data-area="${a}" style="background-image:url(./assets/palace.png);--c:${t};--r:${row}"></i>`;
  }).join('');
  return `<div class="pl-hall" style="--k:${k}" data-testid="palace-hall" role="img" aria-label="Your palace hall">${layers}</div>`;
}

function hallScaleFor(app: App, moment: boolean): number {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const landscapePhone = vh < 500;
  if (landscapePhone) return palaceScale(vw * 0.5 - 24, vh - 150);
  // Phones: 2× even if the outer pillars are cropped (the hall is centred in a clipping frame).
  if (app.isCompact()) return vw >= 340 ? 2 : 1;
  return palaceScale(Math.min(vw - 120, 960), moment ? vh * 0.4 : vh * 0.42);
}

/** Area buttons + preview + Build / Later (shared by the moment and the screen). */
export function palaceChooserHtml(game: Game, opts: { moment?: boolean; app?: App } = {}): string {
  const p = ensurePresentation(game);
  const k = opts.app ? hallScaleFor(opts.app, !!opts.moment) : typeof window !== 'undefined' && window.innerWidth < 700 ? 2 : 3;
  const can = p.palace.points > 0;
  // Areas that can still be improved are the only actionable plates; everything already
  // built reads as a gallery label (the hall above is the trophy, not a disabled form).
  const areas = PALACE_AREAS.map((a) => {
    const t = p.palace.tiers[a];
    const info = PALACE_AREA_INFO[a];
    const done = t >= PALACE_MAX_TIER;
    const pips = Array.from({ length: PALACE_MAX_TIER + 1 }, (_, i) => `<i class="${i <= t ? 'on' : ''}"></i>`).join('');
    const tierCap = done ? 'Finest · complete' : t === 0 ? 'The first hall' : `Built · tier ${t + 1} of ${PALACE_MAX_TIER + 1}`;
    if (can && !done) {
      return `<button type="button" class="pl-area is-choice" data-area="${a}" data-testid="palace-area-${a}" aria-pressed="false">
        <span class="pl-area-name">${esc(info.name)}</span>
        <span class="pl-area-now"><span class="pl-now">${esc(info.tiers[t]!)}</span><span class="pl-next">${glyph('chevright')}<b>${esc(info.tiers[t + 1]!)}</b></span></span>
        <span class="pl-pips" aria-label="Tier ${t + 1} of ${PALACE_MAX_TIER + 1}">${pips}</span>
      </button>`;
    }
    return `<div class="pl-area is-gallery${done ? ' is-complete' : ''}" data-area="${a}" data-testid="palace-area-${a}">
        <span class="pl-area-name">${esc(info.name)}</span>
        <span class="pl-area-piece">${esc(info.tiers[t]!)}</span>
        <span class="pl-area-cap">${done ? glyph('star') : ''}${tierCap}</span>
        <span class="pl-pips" aria-label="Tier ${t + 1} of ${PALACE_MAX_TIER + 1}">${pips}</span>
      </div>`;
  }).join('');
  const actions = can
    ? `<div class="mo-actions pl-actions btn-footer">
        ${opts.moment ? `<button type="button" class="btn btn--secondary btn--lg" data-testid="palace-later">Later</button>` : ''}
        <button type="button" class="btn btn--primary btn--lg pl-build" data-mo-primary data-testid="palace-build" disabled>Choose an area</button>
      </div>`
    : opts.moment
      ? `<div class="mo-actions pl-actions btn-footer"><button type="button" class="btn btn--primary btn--lg" data-mo-primary data-testid="palace-later">Continue</button></div>`
      : '';
  return `
    <div class="pl-chooser${can ? ' can-build' : ' is-gallery'}" data-testid="palace-chooser">
      <div class="pl-hall-wrap">${palaceHallHtml(p.palace.tiers, k)}</div>
      <div class="pl-areas" role="group" aria-label="${can ? 'Choose an area to improve' : 'Your palace'}">${areas}</div>
      ${actions}
    </div>`;
}

/** Wire the chooser in `root`: select → preview → Build. */
export function bindPalaceChooser(app: App, root: HTMLElement, cb: { onDone?: () => void; onLater?: () => void }): void {
  const g = app.game;
  if (!g) return;
  let sel: PalaceArea | null = null;
  const build = root.querySelector('[data-testid="palace-build"]') as HTMLButtonElement | null;
  const hallWrap = root.querySelector('.pl-hall-wrap') as HTMLElement | null;
  const k = Number((root.querySelector('.pl-hall') as HTMLElement | null)?.style.getPropertyValue('--k')) || 3;
  root.querySelectorAll<HTMLButtonElement>('.pl-area.is-choice').forEach((b) =>
    b.addEventListener('click', () => {
      sfxUiClick();
      sel = b.dataset.area as PalaceArea;
      root.querySelectorAll('.pl-area.is-choice').forEach((o) => {
        o.classList.toggle('is-sel', o === b);
        o.setAttribute('aria-pressed', String(o === b));
      });
      const p = ensurePresentation(g);
      if (hallWrap) hallWrap.innerHTML = palaceHallHtml(p.palace.tiers, k, sel);
      if (build) {
        const info = PALACE_AREA_INFO[sel];
        build.disabled = false;
        build.textContent = `Build: ${info.tiers[Math.min(PALACE_MAX_TIER, p.palace.tiers[sel] + 1)]}`;
      }
    })
  );
  build?.addEventListener('click', () => {
    if (!sel || !upgradePalace(g, sel)) return;
    sfxUiConfirm();
    cb.onDone?.();
  });
  root.querySelector('[data-testid="palace-later"]')?.addEventListener('click', () => {
    sfxUiClick();
    cb.onLater?.();
  });
}

function nextMilestoneHint(game: Game): string {
  const pid = game.config.playerCivId;
  const cities = game.cities.filter((c) => c.civId === pid).length;
  const techs = game.playerCiv.techs.length;
  const nextCity = [3, 6, 10, 15, 20].find((n) => n > cities);
  const nextTech = [10, 20, 30, 45, 60, 75].find((n) => n > techs);
  const parts: string[] = [];
  if (nextCity) parts.push(`${nextCity} cities`);
  if (nextTech) parts.push(`${nextTech} advances`);
  // PEACE-124-VS-40 (b177-9): the palace counts an unbroken streak, the Civ Score counts all
  // peaceful turns; say which, so "40" next to "124" reads as a streak, not a total.
  const streak = Math.max(0, Number(ensurePresentation(game).peaceStreak) || 0);
  parts.push('each wonder', 'each new era', `every 40 turns in a row without war (${streak} so far)`);
  return `Your people will honour you again at ${parts.join(', ')}.`;
}

/** Kingdom ▸ View Throne Room (Shift+H). */
export function showThroneRoom(app: App): void {
  const g = app.game;
  if (!g) return;
  const p = ensurePresentation(g);
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'palace';
  const status = palaceComplete(p)
    ? 'Your palace is complete: the finest hall in the world.'
    : p.palace.points > 0
      ? `You have ${p.palace.points} improvement${p.palace.points === 1 ? '' : 's'} to place. Choose an area, preview it, then build.`
      : nextMilestoneHint(g);
  overlay.innerHTML = `
    <div class="modal pl-modal" data-testid="throne-room" role="dialog" aria-modal="true" aria-label="Throne Room">
      ${app.modalTitlebar('Throne Room', `${p.palace.points} to place`)}
      <div class="modal-body pl-body s-parch">
        <p class="pl-status" data-testid="palace-status">${esc(status)}</p>
        ${palaceChooserHtml(g, { app })}
      </div>
    </div>`;
  app.bindModalClose(overlay);
  bindPalaceChooser(app, overlay, { onDone: () => showThroneRoom(app) });
}
