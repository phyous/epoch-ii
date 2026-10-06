/**
 * The High Council (Civ II PRES-05, UI-34; DIRECTION.md §7.1, task 33) and volunteered
 * advisor popups (ADV-09). Five fictional advisors, drawn as pixel busts
 * (public/assets/advisors.png, scripts/art/build-moments.mjs) with three moods each, in
 * the costume of the player's era (ADV-08). When two advisors disagree, the council
 * opens with a short argument between them (PRES-05; council.ts councilDebate).
 */
import './council.css';
import type { App } from './app';
import type { Moments } from './moments';
import { escHtml as esc, reduceMotion } from './moments';
import { ADVISORS, councilAdvice, councilDebate, volunteeredAdvice, type AdvisorId, type AdvisorMood, type CouncilDebate, type CouncilLine } from '../game/council';
import { ART_ERAS, ART_ERA_LABEL, playerArtEra, type ArtEra } from './eraArt';
import { ensurePresentation } from '../game/presentation';
import { sfxUiClick, sfxUiOpenModal } from '../game/sound';
import { CIVS } from '../game/types';

const ORDER: AdvisorId[] = ['domestic', 'trade', 'science', 'military', 'foreign'];
const MOODS: AdvisorMood[] = ['neutral', 'pleased', 'worried'];

/** Era of the last council / popup drawn (busts drawn without a game follow it). */
let lastEra: ArtEra = 'ancient';

/** Sheet row of an advisor in an era: era-major, five advisors per era. */
export function bustRow(id: AdvisorId, era: ArtEra): number {
  return ART_ERAS.indexOf(era) * ORDER.length + ORDER.indexOf(id);
}

/** A 48×48 bust at whole-pixel scale k (48·k CSS px), in an era's costume. */
export function portraitHtml(id: AdvisorId, mood: AdvisorMood, k: number, cls = '', era: ArtEra = lastEra): string {
  return `<i class="adv-bust ${cls}" style="background-image:url(./assets/advisors.png);--k:${k};--c:${MOODS.indexOf(mood)};--r:${bustRow(id, era)}" data-mood="${mood}" data-era="${era}" aria-hidden="true"></i>`;
}

/** Point an existing bust at another mood (the debate changes faces as it goes). */
function setBustMood(el: HTMLElement | null, mood: AdvisorMood): void {
  if (!el) return;
  el.style.setProperty('--c', String(MOODS.indexOf(mood)));
  el.dataset.mood = mood;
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
      // ADVISOR-SHOWME-DOESNT-OPEN-CITY: every city line (disorder, starving, threatened or
      // undefended) needs action inside the city: pan there AND open its city screen.
      app.jumpTo(c.x, c.y, -1);
      if (c.civId === g.config.playerCivId) app.openCityById(c.id);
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
  const debate = councilDebate(g, lines);
  const era = playerArtEra(g);
  lastEra = era;
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'council';
  const k = app.isCompact() ? 2 : 3;
  const worried = lines.filter((l) => l.mood === 'worried').length;
  const mood = debate
    ? 'The council is divided.'
    : worried >= 3
      ? 'The council is uneasy.'
      : worried
        ? 'The council has concerns.'
        : 'The council is in good spirits.';
  overlay.innerHTML = `
    <div class="modal council-modal" data-testid="high-council" data-era="${era}" role="dialog" aria-modal="true" aria-label="High Council">
      ${app.modalTitlebar('High Council', `${esc(CIVS[g.config.playerCivId]?.name ?? '')} · ${ART_ERA_LABEL[era]} age`)}
      <div class="modal-body council-body">
        <p class="council-lead">${esc(mood)}</p>
        ${debate ? debateHtml(debate, era) : ''}
        <div class="council-row">
          ${lines
            .map((l, i) => {
              const a = advisorMeta(l.id);
              const act = actionLabel(l);
              return `<article class="council-card is-${l.mood}" data-testid="council-${l.id}" data-mood="${l.mood}" style="--d:${i * 70}ms">
                <div class="council-arch">${portraitHtml(l.id, l.mood, k, '', era)}</div>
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
  if (debate) runDebate(overlay, debate);
}

/* ------------------------------------------------------------------ */
/* The argument                                                         */
/* ------------------------------------------------------------------ */

function debateHtml(d: CouncilDebate, era: ArtEra): string {
  const k = 2;
  const side = (id: AdvisorId, pos: 'a' | 'b') => {
    const a = advisorMeta(id);
    const first = d.lines.find((l) => l.id === id)!;
    return `<figure class="cd-side cd-${pos}" data-testid="debate-bust-${id}" data-advisor="${id}">
      <div class="cd-arch">${portraitHtml(id, first.mood, k, pos === 'b' ? 'is-facing' : '', era)}</div>
      <figcaption><b>${esc(a.title)}</b></figcaption>
    </figure>`;
  };
  return `<section class="council-debate" data-testid="council-debate" data-topic="${esc(d.topic)}" aria-label="The council argues: ${esc(d.title)}">
    <header class="cd-head">
      <span class="cd-kicker">The council argues</span>
      <b class="cd-title">${esc(d.title)}</b>
    </header>
    <div class="cd-stage">
      ${side(d.a, 'a')}
      <ol class="cd-lines" aria-live="polite">
        ${d.lines
          .map((l, i) => {
            const a = advisorMeta(l.id);
            return `<li class="cd-line from-${l.id === d.a ? 'a' : 'b'} is-${l.mood}" data-testid="debate-line" data-speaker="${l.id}" data-mood="${l.mood}" data-i="${i}">
              <span class="cd-who">${esc(a.title)}</span>
              <span class="cd-text">${esc(l.text)}</span>
            </li>`;
          })
          .join('')}
      </ol>
      ${side(d.b, 'b')}
    </div>
    <footer class="cd-foot">
      <button type="button" class="btn btn--sm btn--secondary" data-testid="council-debate-next">Go on</button>
      <button type="button" class="btn btn--sm btn--ghost" data-testid="council-debate-dismiss">Enough, both of you</button>
    </footer>
  </section>`;
}

/** Play the exchange a line at a time: the speaker lights up and wears the line's mood. */
function runDebate(overlay: HTMLElement, d: CouncilDebate): void {
  const sec = overlay.querySelector<HTMLElement>('[data-testid="council-debate"]');
  if (!sec) return;
  const items = [...sec.querySelectorAll<HTMLElement>('.cd-line')];
  const next = sec.querySelector<HTMLButtonElement>('[data-testid="council-debate-next"]')!;
  const dismiss = sec.querySelector<HTMLButtonElement>('[data-testid="council-debate-dismiss"]')!;
  const still = reduceMotion();
  let shown = 0;
  let timer = 0;
  const speak = (i: number) => {
    const l = d.lines[i]!;
    items[i]!.classList.add('is-shown');
    items.forEach((el, j) => el.classList.toggle('is-current', j === i));
    sec.querySelectorAll<HTMLElement>('.cd-side').forEach((f) => {
      const on = f.dataset.advisor === l.id;
      f.classList.toggle('is-speaking', on);
      f.classList.toggle('is-listening', !on);
      if (on) setBustMood(f.querySelector<HTMLElement>('.adv-bust'), l.mood);
    });
    overlay.querySelectorAll<HTMLElement>('.council-card').forEach((c) => c.classList.toggle('is-speaking', c.dataset.testid === `council-${l.id}`));
    sec.dataset.step = String(i + 1);
    if (i === d.lines.length - 1) {
      next.textContent = 'Thank you both';
      sec.classList.add('is-done');
    }
  };
  const close = () => {
    window.clearTimeout(timer);
    overlay.querySelectorAll('.council-card.is-speaking').forEach((c) => c.classList.remove('is-speaking'));
    sec.classList.add('is-out');
    window.setTimeout(() => sec.remove(), still ? 0 : 180);
  };
  const advance = () => {
    window.clearTimeout(timer);
    if (!sec.isConnected) return;
    if (shown >= d.lines.length) {
      close();
      return;
    }
    speak(shown++);
    if (shown < d.lines.length && !still) timer = window.setTimeout(advance, 2600);
  };
  next.addEventListener('click', () => {
    sfxUiClick();
    advance();
  });
  dismiss.addEventListener('click', () => {
    sfxUiClick();
    close();
  });
  if (still) {
    // Reduced motion: the whole exchange at once, the last speaker lit.
    while (shown < d.lines.length) speak(shown++);
  } else {
    timer = window.setTimeout(advance, 450);
  }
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
  lastEra = playerArtEra(app.game);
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
  const close = (immediate = false) => {
    // SHOWME-CARD-OVER-CITY: when navigating into a city (or any panel), remove at once —
    // the popup sits at z-index 800 above the overlay (100), so a 160 ms fade would leave
    // the card drawn over the city screen.
    if (immediate) {
      el.remove();
      return;
    }
    el.classList.add('is-out');
    window.setTimeout(() => el.remove(), 160);
  };
  const timer = window.setTimeout(() => close(), 16000);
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
    close(true);
    runAction(app, l);
  });
}

/** E2E / debug: real volunteer-popup entry point (SHOWME-CARD-OVER-CITY). */
(window as unknown as { __epochShowAdvisorPopup: typeof showAdvisorPopup }).__epochShowAdvisorPopup = showAdvisorPopup;

