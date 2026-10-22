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
import { screenCovered } from './covered';
import { noteSurfaceAutoClosed } from './mapShield';
import { ADVISORS, councilAdvice, councilDebate, pickVolunteeredAdvice, recordVolunteeredAdvice, adviceStillHolds, type AdvisorId, type AdvisorMood, type CouncilDebate, type CouncilLine } from '../game/council';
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

function runAction(app: App, l: CouncilLine, cityName?: string): void {
  switch (l.panel) {
    case 'city': {
      const g = app.game;
      if (!g) return;
      const c = g.cities.find((x) => x.id === l.cityId);
      // QA b175-17: the card used to close and do nothing at all when its city was gone
      // (starved out, razed) — the press looked swallowed. Say why instead.
      if (!c) {
        app.showToast(`${cityName ?? 'That city'} is no longer on the map.`, 2600);
        return;
      }
      app.hideOverlay();
      // ADVISOR-SHOWME-DOESNT-OPEN-CITY: every city line (disorder, starving, threatened or
      // undefended) needs action inside the city: pan there AND open its city screen.
      app.jumpTo(c.x, c.y, -1);
      if (c.civId === g.config.playerCivId) app.openCityById(c.id);
      else app.showToast(`${c.name} is no longer yours.`, 2600);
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
  const l = pickVolunteeredAdvice(g, app.playerEmpireBeakers());
  if (!l) return;
  // STEWARD-CARD-VANISHES: recorded (rate limit, topic dedupe) when it is really shown —
  // under a herald or dialog it waits, and is dropped unrecorded if it no longer holds.
  showAdvisorPopup(app, l, { onShown: () => recordVolunteeredAdvice(g, l) });
}

/** Visible time before a volunteered card fades by itself. */
const ADVISOR_CARD_MS = 16000;
/** Visible time a card gets at least, each time it comes back from under a cover. */
const ADVISOR_CARD_RESTORE_MS = 5000;

export function showAdvisorPopup(app: App, l: CouncilLine, opts: { onShown?: () => void; lifeMs?: number } = {}): void {
  const lifeMs = opts.lifeMs ?? ADVISOR_CARD_MS;
  const host = (app.root.querySelector('.play-root') as HTMLElement | null) ?? app.root;
  // One card at a time: a new one replaces any card on screen or held back.
  const prev = host.querySelector('[data-testid="advisor-popup"]');
  // PANEL-X-CLICKTHROUGH-MAP: a card that vanishes without being pressed (replaced, parked
  // under a cover, dropped, timed out) leaves its spot shielded, so a press aimed at its
  // buttons (Show me, Tax rates…) never lands on the map (QA b175-17: a Caravan walked off).
  if (prev && !prev.classList.contains('is-parked')) noteSurfaceAutoClosed(prev);
  prev?.remove();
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
  const g = app.game;
  const cityName = l.panel === 'city' ? g?.cities.find((c) => c.id === l.cityId)?.name : undefined;
  /** A city card whose city is gone or no longer ours has nothing left to show. */
  const cityLost = () => {
    if (l.panel !== 'city' || !g) return false;
    const c = g.cities.find((x) => x.id === l.cityId);
    return !c || c.civId !== g.config.playerCivId;
  };
  // STEWARD-CARD-VANISHES: the card used to fade 16 s after it appeared whatever covered
  // it, so a herald + diplomacy audience (or any dialog) opening over it swallowed it,
  // and its topic was already counted as seen. Now it is held back (hidden, clock stopped)
  // while the screen is covered (covered.ts: dialogs, moments, heralds, confirm windows
  // such as the world-event report, the ☰ menu / drawer, a hidden tab), and comes back
  // once it clears — unless its condition no longer holds, in which case it is dropped
  // (and, never shown, never recorded).
  let shownMs = 0;
  let last = performance.now();
  let parked = false;
  let seen = false;
  let timer = 0;
  // A hidden tab pauses the clock at once (timers are throttled there), and showing it
  // again resumes without counting the time away.
  const onVisibility = () => tick();
  const stop = () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  };
  const close = (immediate = false) => {
    stop();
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
  const tick = () => {
    const now = performance.now();
    // Never more than a couple of ticks' worth at once (a throttled or frozen timer).
    const dt = Math.min(Math.max(0, now - last), 1000);
    last = now;
    if (!el.isConnected || app.game !== g) {
      stop();
      if (el.isConnected && !parked) noteSurfaceAutoClosed(el);
      el.remove();
      return;
    }
    if (screenCovered(app.root, { menus: true })) {
      if (!parked) {
        noteSurfaceAutoClosed(el);
        parked = true;
        el.classList.add('is-parked');
        el.setAttribute('aria-hidden', 'true');
      }
      return;
    }
    if (parked) {
      parked = false;
      if (g && !adviceStillHolds(g, app.playerEmpireBeakers(), l)) {
        close(true);
        return;
      }
      el.classList.remove('is-parked');
      el.removeAttribute('aria-hidden');
      // ADVISOR-CARD-REMAINING-TIME: keep the time it had left (so opening and closing
      // dialogs cannot keep it up forever), but never less than 5 s to read it again. A
      // card never visible before it was covered still has its full 16 s (shownMs 0).
      shownMs = Math.min(shownMs, Math.max(0, lifeMs - ADVISOR_CARD_RESTORE_MS));
      return;
    }
    if (cityLost()) {
      // QA b175-17: drop a stale city card (its spot stays shielded, so a press aimed at
      // its Show me never lands on the map and walks the selected unit off).
      noteSurfaceAutoClosed(el);
      close(true);
      return;
    }
    if (!seen) {
      seen = true;
      opts.onShown?.();
    }
    shownMs += dt;
    if (shownMs >= lifeMs) {
      // PANEL-X-CLICKTHROUGH-MAP: a press aimed at a button as the card times out is not a map tap.
      noteSurfaceAutoClosed(el);
      close();
    }
  };
  tick();
  timer = window.setInterval(tick, 200);
  document.addEventListener('visibilitychange', onVisibility);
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
    runAction(app, l, cityName);
  });
}

/** E2E / debug: real volunteer-popup entry point (SHOWME-CARD-OVER-CITY). */
(window as unknown as { __epochShowAdvisorPopup: typeof showAdvisorPopup }).__epochShowAdvisorPopup = showAdvisorPopup;
/** E2E / debug: the real "advisor speaks up unasked" step (pick, show, record when seen). */
(window as unknown as { __epochVolunteerAdvice: (app: App) => void }).__epochVolunteerAdvice = (app: App) => maybeVolunteerAdvice(app.moments);

