/**
 * The High Council (Civ II PRES-05, UI-34; DIRECTION.md §7.1, task 33) and volunteered
 * advisor popups (ADV-09). Five fictional advisors, drawn as pixel busts
 * (public/assets/advisors.png, scripts/art/build-moments.mjs) with three moods each.
 */
import type { App } from './app';
import type { Moments } from './moments';
import { escHtml as esc } from './moments';
import { ADVISORS, councilAdvice, volunteeredAdvice, type AdvisorId, type AdvisorMood, type CouncilLine } from '../game/council';
import { ensurePresentation } from '../game/presentation';
import { sfxUiClick, sfxUiOpenModal } from '../game/sound';
import { CIVS } from '../game/types';

const ORDER: AdvisorId[] = ['domestic', 'trade', 'science', 'military', 'foreign'];
const MOODS: AdvisorMood[] = ['neutral', 'pleased', 'worried'];

/** A 48×48 bust at whole-pixel scale k (48·k CSS px). */
export function portraitHtml(id: AdvisorId, mood: AdvisorMood, k: number, cls = ''): string {
  return `<i class="adv-bust ${cls}" style="background-image:url(./assets/advisors.png);--k:${k};--c:${MOODS.indexOf(mood)};--r:${ORDER.indexOf(id)}" data-mood="${mood}" aria-hidden="true"></i>`;
}

function advisorMeta(id: AdvisorId) {
  return ADVISORS.find((a) => a.id === id)!;
}

function actionLabel(l: CouncilLine): string | null {
  switch (l.panel) {
    case 'city':
      return 'Show me';
    case 'tech':
      return 'Science';
    case 'tax':
      return 'Tax rates';
    case 'diplomacy':
      return 'Diplomacy';
    case 'gov':
      return 'Government';
    default:
      return null;
  }
}

function runAction(app: App, l: CouncilLine): void {
  switch (l.panel) {
    case 'city': {
      const g = app.game;
      const c = g?.cities.find((x) => x.id === l.cityId);
      if (!g || !c) return;
      app.hideOverlay();
      app.jumpTo(c.x, c.y, -1);
      return;
    }
    case 'tech':
      app.showTech();
      return;
    case 'tax':
      app.showTaxRates();
      return;
    case 'diplomacy':
      app.showDiplo();
      return;
    case 'gov':
      app.showGov();
      return;
  }
}

/** Advisors ▸ Consult High Council. */
export function showHighCouncil(app: App): void {
  const g = app.game;
  if (!g) return;
  const lines = councilAdvice(g, app.playerEmpireBeakers());
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'council';
  const k = app.isCompact() ? 2 : 3;
  const worried = lines.filter((l) => l.mood === 'worried').length;
  const mood = worried >= 3 ? 'The council is uneasy.' : worried ? 'The council has concerns.' : 'The council is in good spirits.';
  overlay.innerHTML = `
    <div class="modal council-modal" data-testid="high-council" role="dialog" aria-modal="true" aria-label="High Council">
      ${app.modalTitlebar('High Council', esc(CIVS[g.config.playerCivId]?.name ?? ''))}
      <div class="modal-body council-body">
        <p class="council-lead">${esc(mood)}</p>
        <div class="council-row">
          ${lines
            .map((l, i) => {
              const a = advisorMeta(l.id);
              const act = actionLabel(l);
              return `<article class="council-card is-${l.mood}" data-testid="council-${l.id}" data-mood="${l.mood}" style="--d:${i * 70}ms">
                <div class="council-arch">${portraitHtml(l.id, l.mood, k)}</div>
                <div class="council-who"><b>${esc(a.title)}</b><span>${esc(a.name)} · ${esc(a.role)}</span></div>
                <p class="council-line">${esc(l.text)}</p>
                ${l.facts.length ? `<ul class="council-facts">${l.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
                ${act ? `<button type="button" class="btn btn--sm btn--ghost council-act" data-council-act="${i}">${esc(act)}</button>` : ''}
              </article>`;
            })
            .join('')}
        </div>
      </div>
    </div>`;
  app.bindModalClose(overlay);
  overlay.querySelectorAll<HTMLElement>('[data-council-act]').forEach((b) =>
    b.addEventListener('click', () => {
      sfxUiClick();
      runAction(app, lines[Number(b.dataset.councilAct)]!);
    })
  );
}

/**
 * ADV-09: after the turn report, an advisor with something urgent may speak up once
 * (rate-limited in council.ts). A small card over the map; dismissible; never modal.
 */
export function maybeVolunteerAdvice(m: Moments): void {
  const app = m.app;
  const g = app.game;
  if (!g) return;
  // Never on top of a dialog or picker.
  const overlay = app.root.querySelector('[data-testid="overlay"]');
  if (overlay && !overlay.classList.contains('hidden')) return;
  const l = volunteeredAdvice(g, app.playerEmpireBeakers());
  if (!l) return;
  showAdvisorPopup(app, l);
}

export function showAdvisorPopup(app: App, l: CouncilLine): void {
  const host = (app.root.querySelector('.play-root') as HTMLElement | null) ?? app.root;
  host.querySelector('[data-testid="advisor-popup"]')?.remove();
  const a = advisorMeta(l.id);
  const act = actionLabel(l);
  const el = document.createElement('aside');
  el.className = 'adv-pop';
  el.dataset.testid = 'advisor-popup';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="adv-pop-face">${portraitHtml(l.id, l.mood, 2)}</div>
    <div class="adv-pop-body">
      <div class="adv-pop-who"><b>${esc(a.title)}</b> · ${esc(a.name)}</div>
      <p class="adv-pop-line">${esc(l.text)}</p>
      <div class="adv-pop-actions">
        ${act ? `<button type="button" class="btn btn--sm btn--primary" data-testid="advisor-popup-act">${esc(act)}</button>` : ''}
        <button type="button" class="btn btn--sm btn--secondary" data-testid="advisor-popup-dismiss">Thank you</button>
        <button type="button" class="btn btn--sm btn--ghost" data-testid="advisor-popup-off">Don't advise me</button>
      </div>
    </div>`;
  host.appendChild(el);
  const close = () => {
    el.classList.add('is-out');
    window.setTimeout(() => el.remove(), 160);
  };
  const timer = window.setTimeout(close, 16000);
  el.querySelector('[data-testid="advisor-popup-dismiss"]')!.addEventListener('click', () => {
    window.clearTimeout(timer);
    sfxUiClick();
    close();
  });
  el.querySelector('[data-testid="advisor-popup-off"]')!.addEventListener('click', () => {
    window.clearTimeout(timer);
    const g = app.game;
    if (g) ensurePresentation(g).adviceOff = true;
    app.showToast('Your advisors will speak only when asked (Advisors ▸ High Council).');
    close();
  });
  el.querySelector('[data-testid="advisor-popup-act"]')?.addEventListener('click', () => {
    window.clearTimeout(timer);
    sfxUiClick();
    close();
    runAction(app, l);
  });
}
