/**
 * Moments (DIRECTION.md §7, tasks 11, 14, 23, 24, 26, 35): the ceremonies that give big
 * events a beat. One shell, one queue:
 *
 *   End Turn → "Waiting…" while the AI moves → a year ribbon (~900 ms) → queued moments
 *   (era, wonder, tech, palace, historians…) → the turn report.
 *
 * Every moment is skippable: tap or Enter jumps to its final state and then advances,
 * Esc or Skip advances at once, "Skip all" drops the rest of the queue. Similar moments
 * batch (three advances make one card). Moments: Full / Brief / Off (Options); Brief is
 * a ~1.2 s version with no stagger, Off keeps the old flow (science picker, log lines).
 * Reduced motion (the OS setting or Options) turns every entrance into a 150 ms fade.
 *
 * Map beats (city founded, growth, celebration fireworks) are not modal: they float
 * over the map anchored to their tile and never take input.
 *
 * Under automation (navigator.webdriver) moments default to Off so existing e2e flows
 * stay synchronous; tests opt in with `window.__epochMoments = 'full' | 'brief'`.
 */
import './moments.css';
import { noteSurfaceAutoClosed } from './mapShield';
import { formatYear } from '../game/year';
import type { App } from './app';
import type { Game } from '../game/game';
import type { City } from '../game/types';
import { BUILDINGS, TECHS, CIVS } from '../game/types';
import { ensurePresentation, checkPalaceMilestones, civEra, historiansDue } from '../game/presentation';
import { eraRank, type EraId } from '../game/techFlavor';
import { sfxUiClick, holdStingers, sfxTech, stingerWonder } from '../game/sound';
import {
  techMoment,
  wonderMoment,
  rivalWonderMoment,
  rivalStartMoment,
  eraMoment,
  palaceMoment,
  historiansMoment,
  introMoment,
  type MomentSpec,
} from './momentCards';
import { maybeVolunteerAdvice, showHighCouncil, showAdvisorPopup } from './councilUi';
import { showThroneRoom } from './palaceUi';
import { showWondersLedger, showHistorians } from './ledgerUi';
import { councilAdvice } from '../game/council';
import { gamePref } from './reportPrefs';

export type MomentMode = 'full' | 'brief' | 'off';
const MODE_KEY = 'epoch-ii-moments';
const MOTION_KEY = 'epoch-ii-reduce-motion';

type W = Window & { __epochMoments?: MomentMode; __epochMomentsLog?: string[] };

export function momentMode(): MomentMode {
  const w = window as W;
  if (typeof navigator !== 'undefined' && navigator.webdriver) {
    const t = w.__epochMoments;
    return t === 'full' || t === 'brief' ? t : 'off';
  }
  try {
    const v = localStorage.getItem(MODE_KEY);
    if (v === 'full' || v === 'brief' || v === 'off') return v;
  } catch {
    /* storage blocked */
  }
  return 'full';
}

export function setMomentMode(m: MomentMode): void {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* storage blocked */
  }
}

/** 'system' follows prefers-reduced-motion; 'on' always reduces. */
export function motionPref(): 'system' | 'on' {
  try {
    return localStorage.getItem(MOTION_KEY) === 'on' ? 'on' : 'system';
  } catch {
    return 'system';
  }
}

export function setMotionPref(v: 'system' | 'on'): void {
  try {
    localStorage.setItem(MOTION_KEY, v);
  } catch {
    /* storage blocked */
  }
  applyMotionPref();
}

/** Mirror the option onto `html.reduce-motion` (window motion, design task 18, reads it). */
export function applyMotionPref(): void {
  document.documentElement.classList.toggle('reduce-motion', motionPref() === 'on');
}

export function reduceMotion(): boolean {
  if (document.documentElement.classList.contains('reduce-motion')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function yearLabel(y: number): string {
  return formatYear(y);
}

export function escHtml(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** What the world looked like before End Turn (diffed afterwards into moments). */
interface TurnSnapshot {
  turn: number;
  year: number;
  techs: Set<string>;
  wonders: Map<string, number>; // wonder id -> city id
  cities: Map<number, { size: number; celebrating: boolean }>;
  era: EraId;
}

/** Test/debug record of what played (e2e reads `window.__epochMomentsLog`). */
function logMoment(kind: string): void {
  const w = window as W;
  if (!Array.isArray(w.__epochMomentsLog)) w.__epochMomentsLog = [];
  w.__epochMomentsLog.push(kind);
  if (w.__epochMomentsLog.length > 100) w.__epochMomentsLog.splice(0, 50);
}

/** Priority order (lower plays first): DIRECTION §7 victory, era, wonder, tech, city. */
/** HISTORIANS-SWALLOWS-CLICK: how long a fresh moment card ignores presses on its body. */
export const MOMENT_CLICK_GRACE_MS = 600;
const PRIORITY: Record<string, number> = { intro: 0, era: 1, wonder: 2, 'rival-wonder': 3, tech: 4, 'rival-start': 5, palace: 6, historians: 7 };

/** A second End Turn press this soon after the first is a double click, not a new press. */
const ENDTURN_DOUBLE_MS = 700;

export class Moments {
  app: App;
  /** True from End Turn until the report shows (swallows repeated End Turn presses). */
  busy = false;
  /** HISTORIANS-EATS-END-TURN (b180-13): End Turn pressed through a card; run it once the cards close. */
  endTurnPending = false;
  /** ENDTURN-FIRST-CLICK (b213): the held press was Menu > End Turn (End Player Turn). */
  endTurnPendingMenu = false;
  /** When the current End Turn began (ENDTURN-CLICK-IGNORED: a double click is not a second press). */
  endTurnBegunAt = -Infinity;
  /** A moment is on screen. */
  active = false;
  private queue: MomentSpec[] = [];
  private layer: HTMLElement | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private current: { spec: MomentSpec; final: boolean; timer: number | null; finish: () => void } | null = null;
  private resolveAll: (() => void) | null = null;
  private anchored: { el: HTMLElement; x: number; y: number; until: number; dy: number }[] = [];
  private anchorRaf = 0;
  /** Stingers held during End Turn, played when their moment shows (sound.ts). */
  private held = new Set<string>();

  constructor(app: App) {
    this.app = app;
    applyMotionPref();
  }

  get mode(): MomentMode {
    return momentMode();
  }

  get game(): Game | null {
    return this.app.game;
  }

  /** New or loaded game: hydrate presentation state; a fresh game gets its intro. */
  attach(game: Game): void {
    const p = ensurePresentation(game);
    this.busy = false;
    this.clearAnchored();
    if (!p.introShown && game.turn <= 1 && this.mode !== 'off') {
      p.introShown = true;
      this.enqueue(introMoment(this, game));
      void this.play();
    } else if (!p.introShown) {
      p.introShown = true;
    }
  }

  /* ---------------------------------------------------------------- */
  /* End Turn orchestration                                            */
  /* ---------------------------------------------------------------- */

  /**
   * Called by App.doEndTurn. With moments on, shows "Waiting…", yields two frames so it
   * paints, then runs `run` (the synchronous engine turn). Returns false when moments are
   * off (the caller runs the turn itself, synchronously, exactly as before).
   */
  beginEndTurn(run: () => void, endPlayerTurn = false): boolean {
    if (this.mode === 'off') return false;
    if (this.busy || this.active) {
      if (endPlayerTurn) this.endTurnPendingMenu = true;
      // ENDTURN-CLICK-IGNORED (b208): once the engine turn is done the disc no longer says
      // "Waiting…", but the ribbon / moment queue still held `busy`, and a press then was
      // dropped without a word (a second click was needed). Keep it and press End Turn when
      // the queue finishes. A press while the turn itself runs ("Waiting…" up), or a double
      // click on the press that began it, is still ignored, so no turn is ever skipped.
      const waitingUp = !!this.app.root.querySelector('[data-testid="btn-endturn"].is-waiting');
      if (!waitingUp && performance.now() - this.endTurnBegunAt > ENDTURN_DOUBLE_MS) this.endTurnPending = true;
      return true;
    }
    this.endTurnBegunAt = performance.now();
    this.busy = true;
    holdStingers(true);
    this.setWaiting(true);
    // END-TURN-RAF-VIOLATION: the turn (every AI move, a second or more on a big late map) runs
    // as its own task just after "Waiting…" is painted, not inside an animation-frame
    // callback, where it held the frame ('[Violation] requestAnimationFrame handler took
    // 2559ms') and every rAF-driven animation queued behind it.
    requestAnimationFrame(() =>
      window.setTimeout(() => {
        try {
          run();
        } catch (e) {
          holdStingers(false);
          this.busy = false;
          this.setWaiting(false);
          throw e;
        }
      }, 0)
    );
    return true;
  }

  snapshot(): TurnSnapshot | null {
    const g = this.game;
    if (!g) return null;
    const pid = g.config.playerCivId;
    const wonders = new Map<string, number>();
    for (const c of g.cities) for (const b of c.buildings) if (WONDER_IDS.has(b)) wonders.set(b, c.id);
    const cities = new Map<number, { size: number; celebrating: boolean }>();
    for (const c of g.cities) if (c.civId === pid) cities.set(c.id, { size: c.size, celebrating: !!c.celebrating });
    return {
      turn: g.turn,
      year: g.year,
      techs: new Set(g.playerCiv.techs),
      wonders,
      cities,
      era: ensurePresentation(g).era,
    };
  }

  /**
   * After the engine turn: diff the snapshot into moments and map beats, then play the
   * ribbon and the queue, then `finish` (turn report, pickers). With moments off only the
   * bookkeeping runs (palace points still accrue) and `finish` runs synchronously.
   */
  afterEndTurn(before: TurnSnapshot | null, finish: () => void): void {
    const g = this.game;
    const mode = this.mode;
    const done = () => {
      this.busy = false;
      this.setWaiting(false);
      finish();
      if (mode !== 'off' && g && !g.gameOver && gamePref('instantAdvice')) maybeVolunteerAdvice(this);
      this.flushEndTurn();
      this.schedulePalace();
    };
    if (!g || !before) {
      done();
      return;
    }
    this.held = holdStingers(false) as Set<string>;
    const specs = this.collect(before, mode);
    // Stingers with no moment to carry them play now.
    for (const k of [...this.held]) {
      const carried = specs.some((s) => s.kind === k || (k === 'wonder' && s.kind === 'rival-wonder'));
      if (carried) continue;
      this.held.delete(k);
      if (k === 'tech') sfxTech();
      else if (k === 'wonder') stingerWonder();
    }
    if (mode === 'off' || g.gameOver) {
      done();
      return;
    }
    this.setWaiting(false);
    this.mapBeats(before);
    this.showYearRibbon(before.year, g.year);
    if (!specs.length) {
      done();
      return;
    }
    for (const s of specs) this.enqueue(s);
    const delay = reduceMotion() || mode === 'brief' ? 250 : 700;
    window.setTimeout(() => {
      void this.play().then(done);
    }, delay);
  }

  /** Build the moments for this turn (and update persisted bookkeeping). */
  private collect(before: TurnSnapshot, mode: MomentMode): MomentSpec[] {
    const g = this.game!;
    const pid = g.config.playerCivId;
    const p = ensurePresentation(g);
    const out: MomentSpec[] = [];
    // Era: first tech of a new era.
    const era = civEra(g.playerCiv);
    const newEra = eraRank(era) > eraRank(p.era);
    if (newEra) p.era = era;
    // Palace milestones (always accrue).
    const palaceReasons = checkPalaceMilestones(g);
    if (mode === 'off') return out;
    if (newEra) out.push(eraMoment(this, era));
    // Wonders completed this turn, anywhere.
    for (const c of g.cities) {
      for (const b of c.buildings) {
        if (!WONDER_IDS.has(b) || before.wonders.get(b) === c.id) continue;
        if (before.wonders.has(b)) continue; // changed hands (capture), not a completion
        // Graphic Options ▸ Wonder movies off: no wonder set piece (GEN-22).
        if (gamePref('wonderMovies')) out.push(c.civId === pid ? wonderMoment(this, b, c) : rivalWonderMoment(this, b, c));
      }
    }
    // Advances learned this turn (any source), batched into one card.
    const learned = g.playerCiv.techs.filter((t) => !before.techs.has(t) && TECHS.some((x) => x.id === t));
    // VILLAGE-TECH-SCHOLARS-TEXT: scrolls a unit found in a village during End Turn are not
    // the scholars' work — the card says where the advance came from.
    const village = learned.length > 0 && learned.every((t) => g.techGainVia?.get(t) === 'village');
    if (learned.length) out.push(techMoment(this, learned, village ? (learned.length === 1 ? 'The villagers share the secret of' : 'The villagers share their secrets') : undefined));
    // A rival (with an embassy) started a wonder we are building (PRES-08).
    out.push(...this.rivalStarts());
    // Graphic Options ▸ Throne Room off: the palace still grows, without the scene.
    // PALACE-INTERRUPTS (b230): the palace card waits behind the turn's other dialogs (research
    // picker, Revolution prompt, production) and plays once the screen is clear.
    if (palaceReasons.length && gamePref('throneRoom')) this.deferPalace(palaceMoment(this, palaceReasons));
    if (historiansDue(g)) out.push(historiansMoment(this));
    return out;
  }

  /**
   * BOUGHT-TECH-NOT-REPORTED: advances gained during the turn (bought, traded, stolen…) get
   * the same discovery card, right away. Null when moments are off (the caller toasts).
   */
  techGained(ids: string[], eyebrow: string): Promise<void> | null {
    if (this.mode === 'off' || !this.game || !ids.length) return null;
    this.enqueue(techMoment(this, ids, eyebrow));
    return this.play();
  }

  /** Rival wonder starts not yet announced (checked after every End Turn; public for tests). */
  rivalStarts(): MomentSpec[] {
    const g = this.game!;
    const pid = g.config.playerCivId;
    const me = g.playerCiv;
    const p = ensurePresentation(g);
    const mine = new Map<string, City>();
    for (const c of g.cities) if (c.civId === pid && c.production && WONDER_IDS.has(c.production)) mine.set(c.production, c);
    const out: MomentSpec[] = [];
    if (!mine.size) return out;
    for (const c of g.cities) {
      if (c.civId === pid || !c.production || !mine.has(c.production)) continue;
      if (!(me.embassies ?? []).includes(c.civId)) continue;
      const key = `${c.id}:${c.production}`;
      if (p.rivalStarts.includes(key)) continue;
      p.rivalStarts.push(key);
      out.push(rivalStartMoment(this, c, mine.get(c.production)!));
    }
    return out.slice(0, 2);
  }

  /* ---------------------------------------------------------------- */
  /* The queue and the shell                                           */
  /* ---------------------------------------------------------------- */

  private deferredPalace: MomentSpec | null = null;
  private deferPalace(spec: MomentSpec): void {
    this.deferredPalace = spec;
  }
  private schedulePalace(tries = 0): void {
    if (!this.deferredPalace) return;
    window.setTimeout(() => {
      const spec = this.deferredPalace;
      const g = this.game;
      if (!spec) return;
      if (!g || g.gameOver || tries > 2400) { this.deferredPalace = null; return; }
      const root = this.app.root;
      const ov = root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
      const blocked =
        this.busy || this.active || (!!ov && !ov.classList.contains('hidden')) ||
        !!root.querySelector('[data-testid="moment-layer"]') ||
        !!root.querySelector('[data-testid="btn-endturn"].is-waiting') ||
        (typeof (this.app as unknown as { menuIsOpen?: () => boolean }).menuIsOpen === 'function' && (this.app as unknown as { menuIsOpen: () => boolean }).menuIsOpen());
      if (blocked) { this.schedulePalace(tries + 1); return; }
      this.deferredPalace = null;
      this.enqueue(spec);
      void this.play();
    }, 500);
  }

  enqueue(spec: MomentSpec): void {
    this.queue.push(spec);
    this.queue.sort((a, b) => (PRIORITY[a.kind] ?? 9) - (PRIORITY[b.kind] ?? 9));
  }

  /** Play everything queued; resolves when the last moment closes. */
  play(): Promise<void> {
    if (this.active) return new Promise((res) => {
      const prev = this.resolveAll;
      this.resolveAll = () => {
        prev?.();
        res();
      };
    });
    if (!this.queue.length) return Promise.resolve();
    this.active = true;
    return new Promise((res) => {
      this.resolveAll = res;
      this.next();
    });
  }

  private ensureLayer(): HTMLElement {
    const host = (this.app.root.querySelector('.play-root') as HTMLElement | null) ?? this.app.root;
    if (this.layer && this.layer.isConnected && this.layer.parentElement === host) return this.layer;
    const el = document.createElement('div');
    el.className = 'mo-layer';
    el.dataset.testid = 'moment-layer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    host.appendChild(el);
    this.layer = el;
    return el;
  }

  private next(): void {
    // MODALS-OVER-MENU (b213): the next card waits while the player has the menu open.
    if (this.queue.length && this.app.menuIsOpen()) {
      this.app.whenMenuClosed(() => this.next());
      return;
    }
    const spec = this.queue.shift();
    if (!spec) {
      this.close();
      return;
    }
    const layer = this.ensureLayer();
    const mode = spec.forceBrief || this.mode === 'brief' ? 'brief' : 'full';
    const reduced = reduceMotion();
    layer.className = `mo-layer mo-k-${spec.kind} is-${mode}${reduced ? ' is-reduced' : ''}${spec.sheet ? ' is-sheet' : ''}`;
    layer.setAttribute('aria-label', spec.label);
    layer.dataset.kind = spec.kind;
    const remaining = this.queue.length;
    const controls = `<div class="mo-controls">
        ${remaining > 0 ? `<span class="mo-count" aria-hidden="true">${remaining} more</span><button type="button" class="mo-skipall" data-testid="moment-skip-all">Skip all</button>` : ''}
        <button type="button" class="mo-skip" data-testid="moment-skip" aria-label="Skip">Skip <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 5l8 7-8 7zM14 5l6 7-6 7" fill="currentColor"/></svg></button>
        <button type="button" class="mo-x" data-testid="moment-close" aria-label="Close" title="Close (Esc)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
      </div>`;
    // Sheets (rival notices) carry their Skip inside the card; ceremonies keep it top-right.
    layer.innerHTML = spec.sheet
      ? `<div class="mo-dim" aria-hidden="true"></div>
        <div class="mo-stage" data-testid="moment-${spec.kind}"><div class="mo-sheet">${spec.html}${controls}</div></div>`
      : `<div class="mo-dim" aria-hidden="true"></div>
        <div class="mo-stage" data-testid="moment-${spec.kind}">${spec.html}</div>
        ${controls}`;
    logMoment(spec.kind);
    const state = { spec, final: mode === 'brief' || reduced || !!spec.startFinal, timer: null as number | null, finish: () => {} };
    this.current = state;
    if (state.final) layer.classList.add('is-final');
    let closed = false;
    const advance = () => {
      // A stale timer or handler from a moment that reset() already removed does nothing.
      if (closed || this.current !== state) return;
      closed = true;
      if (state.timer !== null) window.clearTimeout(state.timer);
      try {
        spec.onClose?.();
      } catch {
        /* never trap the player in a moment */
      }
      this.next();
    };
    state.finish = advance;
    const toFinal = () => {
      if (state.final) return false;
      state.final = true;
      layer.classList.add('is-final');
      return true;
    };
    // HISTORIANS-SWALLOWS-CLICK: a card that opens under a press meant for the map (it can
    // arrive ~1s after End Turn) must not take it: for a short grace a press on the card
    // itself neither finishes nor dismisses it. Its buttons answer at once.
    const openedAt = performance.now();
    layer.dataset.armedAt = String(Math.round(openedAt));
    layer.onclick = (e) => {
      const t = e.target as HTMLElement;
      // PALACE-SWALLOWS-NEXT-CLICK (b182-6): a press on the backdrop over a top-bar control or
      // the End Turn disc is not swallowed by the grace; it is forwarded below.
      const overCtl = (): boolean => {
        if (t.closest('.mo-card, .mo-hist-card')) return false;
        const prev = layer.style.pointerEvents;
        layer.style.pointerEvents = 'none';
        const under = document.elementFromPoint(e.clientX, e.clientY);
        layer.style.pointerEvents = prev;
        return !!under?.closest('.hud-top button, .hud-top [role="button"], [data-testid="btn-endturn"]') && !layer.contains(under);
      };
      if (performance.now() - openedAt < MOMENT_CLICK_GRACE_MS && !t.closest('button, a, input, select, label, [data-mo-interactive]') && !overCtl()) {
        e.stopPropagation();
        return;
      }
      // MOMENT-NO-X: every card (the historians' report included) closes from an X like Skip.
      if (t.closest('[data-testid="moment-skip"], [data-testid="moment-close"]')) {
        sfxUiClick();
        advance();
        return;
      }
      if (t.closest('[data-testid="moment-skip-all"]')) {
        sfxUiClick();
        this.queue = this.queue.filter((q) => q.keepOnSkipAll);
        advance();
        return;
      }
      // HISTORIANS-FIRST-MENU-CLICK (b177-6): a click on the backdrop over a top-bar control
      // (Menu, Science…) closes a non-decision card and does what the control says.
      if (!spec.blocking && !t.closest('button, a, input, select, label, [data-mo-interactive], .mo-card, .mo-hist-card')) {
        const prev = layer.style.pointerEvents;
        layer.style.pointerEvents = 'none';
        const under = document.elementFromPoint(e.clientX, e.clientY);
        layer.style.pointerEvents = prev;
        // HISTORIANS-EATS-END-TURN (b180-13): the End Turn disc too; the turn ends once the
        // cards close (pressing it now would find the turn still busy and do nothing).
        const disc = under?.closest('[data-testid="btn-endturn"]') as HTMLElement | null;
        if (disc && !layer.contains(disc)) {
          sfxUiClick();
          this.queue = this.queue.filter((q) => q.keepOnSkipAll);
          this.endTurnPending = true;
          advance();
          this.flushEndTurn();
          return;
        }
        const ctl = under?.closest('.hud-top button, .hud-top [role="button"]') as HTMLElement | null;
        if (ctl && !layer.contains(ctl)) {
          sfxUiClick();
          this.queue = this.queue.filter((q) => q.keepOnSkipAll);
          advance();
          window.setTimeout(() => ctl.click(), 0);
          return;
        }
      }
      // PALACE-CARD-BLOCKS-ENDTURN (b182): a decision card (the palace) took the End Turn press
      // and nothing happened. A card that can be put off (its Later) is put off and the turn
      // ends; one that must be answered says so.
      if (spec.blocking && !t.closest('button, a, input, select, label, [data-mo-interactive], .mo-card, .mo-hist-card')) {
        const prev = layer.style.pointerEvents;
        layer.style.pointerEvents = 'none';
        const under = document.elementFromPoint(e.clientX, e.clientY);
        layer.style.pointerEvents = prev;
        const disc = under?.closest('[data-testid="btn-endturn"]') as HTMLElement | null;
        if (disc && !layer.contains(disc)) {
          const later = layer.querySelector('[data-testid="palace-later"]:not(:disabled)') as HTMLButtonElement | null;
          if (later) {
            this.endTurnPending = true;
            later.click();
            this.flushEndTurn();
          } else {
            this.app.showToast('Answer this first, then end the turn.');
          }
          return;
        }
        const ctl = under?.closest('.hud-top button, .hud-top [role="button"]') as HTMLElement | null;
        const later = layer.querySelector('[data-testid="palace-later"]:not(:disabled)') as HTMLButtonElement | null;
        if (ctl && !layer.contains(ctl) && later) {
          later.click();
          window.setTimeout(() => ctl.click(), 0);
          return;
        }
      }
      if (t.closest('button, a, input, select, label, [data-mo-interactive]')) return;
      if (toFinal()) return;
      if (!spec.blocking) advance();
    };
    spec.bind?.(layer, { advance, toFinal });
    // Auto-advance for brief / notice moments (paused while the pointer is over them).
    const auto = mode === 'brief' ? spec.briefMs ?? (spec.blocking ? 0 : 1600) : spec.autoMs ?? 0;
    if (auto > 0) {
      const arm = () => {
        if (state.timer !== null) window.clearTimeout(state.timer);
        state.timer = window.setTimeout(advance, auto);
      };
      arm();
      // ENDTURN-NOW-STALL (b230): a pointer left resting on a brief card paused it for good, so
      // the discovery picker, production prompts and turn report queued behind it never came
      // (QA: T372 'No research', no popup). Hover now only holds the card a few seconds longer.
      layer.onpointerenter = () => {
        if (state.timer !== null) window.clearTimeout(state.timer);
        state.timer = window.setTimeout(advance, auto + 4000);
      };
      layer.onpointerleave = arm;
    } else {
      layer.onpointerenter = null;
      layer.onpointerleave = null;
    }
    if (!this.keyHandler) {
      this.keyHandler = (e: KeyboardEvent) => {
        if (!this.active || !this.current) return;
        const tgt = e.target as HTMLElement | null;
        if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return;
        const cur = this.current;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          cur.finish();
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          // Enter on a focused button presses it; otherwise final state, then advance.
          if (tgt && tgt.tagName === 'BUTTON' && this.layer?.contains(tgt)) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!cur.final) {
            cur.final = true;
            this.layer?.classList.add('is-final');
          } else if (!cur.spec.blocking) cur.finish();
          else (this.layer?.querySelector('[data-mo-primary]') as HTMLElement | null)?.click();
          return;
        }
        // Everything else is swallowed so map hotkeys never fire under a moment.
        if (!['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.stopImmediatePropagation();
        }
      };
      window.addEventListener('keydown', this.keyHandler, true);
    }
    // Move focus into the moment (keyboard users land on its primary action).
    requestAnimationFrame(() => {
      const f = layer.querySelector('[data-mo-primary]') as HTMLElement | null;
      if (f) f.focus({ preventScroll: true });
      else layer.querySelector<HTMLElement>('.mo-stage')?.setAttribute('tabindex', '-1');
    });
    spec.onShow?.();
  }

  /**
   * Show one moment on demand with plausible content (screenshots, e2e, the design review).
   * May add the wonder / palace point it needs to the current game.
   */
  demo(kind: string): Promise<void> {
    const g = this.game;
    if (!g) return Promise.resolve();
    const pid = g.config.playerCivId;
    const mine = g.cities.filter((c) => c.civId === pid);
    const rival = g.cities.find((c) => c.civId !== pid && !g.civs[c.civId]?.isBarbarian);
    const civ = g.playerCiv;
    switch (kind) {
      case 'tech':
      case 'tech3': {
        const ids = kind === 'tech' ? ['bronze_working'] : ['bronze_working', 'alphabet', 'masonry'];
        for (const id of ids) if (!civ.techs.includes(id)) civ.techs.push(id);
        civ.researching = null;
        this.enqueue(techMoment(this, ids));
        break;
      }
      case 'wonder':
      case 'rival-wonder': {
        const c = kind === 'wonder' ? mine[0] : rival;
        if (!c) return Promise.resolve();
        const id = kind === 'wonder' ? 'great_library' : 'pyramids';
        if (!g.cities.some((x) => x.buildings.includes(id))) c.buildings.push(id);
        const host = g.cities.find((x) => x.buildings.includes(id))!;
        this.enqueue(kind === 'wonder' ? wonderMoment(this, id, host) : rivalWonderMoment(this, id, host));
        break;
      }
      case 'rival-start': {
        if (!rival || !mine[0]) return Promise.resolve();
        mine[0].production = 'colossus';
        rival.production = 'colossus';
        this.enqueue(rivalStartMoment(this, rival, mine[0]));
        break;
      }
      case 'era':
        this.enqueue(eraMoment(this, 'medieval'));
        break;
      case 'palace': {
        const p = ensurePresentation(g);
        p.palace.points += 1;
        p.palace.reasons.push('Your realm has grown to 3 cities.');
        this.enqueue(palaceMoment(this, ['Your realm has grown to 3 cities.']));
        break;
      }
      case 'historians':
        this.enqueue(historiansMoment(this));
        break;
      case 'intro':
        this.enqueue(introMoment(this, g));
        break;
      case 'found':
        if (mine[0]) this.cityFounded(mine[0]);
        return Promise.resolve();
      case 'grow':
        if (mine[0]) this.growthPop(mine[0], 1);
        return Promise.resolve();
      case 'fireworks':
        if (mine[0]) this.fireworks(mine[0]);
        return Promise.resolve();
      case 'ribbon':
        this.showYearRibbon(g.year - 20, g.year);
        return Promise.resolve();
      case 'throne':
        showThroneRoom(this.app);
        return Promise.resolve();
      case 'council':
        showHighCouncil(this.app);
        return Promise.resolve();
      case 'ledger':
        showWondersLedger(this.app);
        return Promise.resolve();
      case 'historians-screen':
        showHistorians(this.app);
        return Promise.resolve();
      // ADVISOR-CARD-FORCE (b177): the Marshal's card on demand, and a self-closing one with a
      // short life (`advice-auto`), so the Thank-you / time-out click-through paths can be
      // checked on any build: __epochApp.moments.demo('advice-marshal').
      case 'advice-marshal':
      case 'advice-auto': {
        const lines = councilAdvice(g, this.app.playerEmpireBeakers());
        const l = lines.find((x) => x.id === 'military') ?? lines[0]!;
        showAdvisorPopup(this.app, { ...l, id: 'military', mood: 'worried' }, kind === 'advice-auto' ? { lifeMs: 2500 } : {});
        return Promise.resolve();
      }
      case 'advice': {
        const lines = councilAdvice(g, this.app.playerEmpireBeakers());
        const l = lines.find((x) => x.mood === 'worried') ?? lines[3]!;
        showAdvisorPopup(this.app, { ...l, mood: 'worried' });
        return Promise.resolve();
      }
      default:
        return Promise.resolve();
    }
    return this.play();
  }

  /** True once per held stinger of `kind` (the moment that shows plays it). */
  takeStinger(kind: string): boolean {
    return this.held.delete(kind);
  }

  /** Close the current moment and continue with the queue. */
  advance(): void {
    this.current?.finish();
  }

  /** Drop everything and remove the layer (quit to title, load). */
  reset(): void {
    this.queue = [];
    if (this.current?.timer != null) window.clearTimeout(this.current.timer);
    this.current = null;
    this.close();
    this.busy = false;
    this.setWaiting(false);
    this.clearAnchored();
  }

  /** Press End Turn for a press a card took, once no card or turn is in the way. */
  private flushEndTurn(): void {
    if (!this.endTurnPending) return;
    window.setTimeout(() => {
      if (!this.endTurnPending || this.busy || this.active) return;
      this.endTurnPending = false;
      const menu = this.endTurnPendingMenu;
      this.endTurnPendingMenu = false;
      // RESEARCH-PICKER-ENDS-TURN (b212): a press taken while the cards played never ends the
      // turn under a dialog the cards' finish opened (the research picker after a discovery):
      // b183-30 went T531 → T532 behind "We have discovered Electronics. What next?".
      const ov = this.app.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
      if (ov && !ov.classList.contains('hidden')) return;
      // T350-REPORT-SKIPPED (b209): a press taken while the cards played never ends the new
      // turn over a report of battles (a city lost): that report stays up to be read
      // (b183-19 went T349 → T351 with no T350 report when Pisae fell). The next press ends it.
      const rep = this.app.root.querySelector('[data-testid="turn-report"]') as HTMLElement | null;
      if (rep && rep.getClientRects().length > 0 && rep.querySelector('[data-testid="turn-report-battle"], .log-kind-combat')) return;
      if (this.game && !this.game.gameOver) {
        if (menu) this.app.menuEndTurn();
        else this.app.onEndTurnPressed(null);
      }
    }, 0);
  }

  private close(): void {
    this.active = false;
    this.current = null;
    if (this.layer) {
      // PALACE-LATER-CLICKTHROUGH (b211): a card's buttons stay map-shielded for a beat after
      // it goes (a second tap on Later, aimed while the card was leaving, is not a map tap).
      noteSurfaceAutoClosed(this.layer);
      this.layer.remove();
      this.layer = null;
    }
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler, true);
      this.keyHandler = null;
    }
    this.flushEndTurn();
    const r = this.resolveAll;
    this.resolveAll = null;
    r?.();
    this.app.focusPlayShell();
  }

  /* ---------------------------------------------------------------- */
  /* Turn transition: waiting state and the year ribbon (task 23)      */
  /* ---------------------------------------------------------------- */

  setWaiting(on: boolean): void {
    const root = this.app.root;
    // The next-action disc shows "Waiting…" with a slow ring (DIRECTION §5.6).
    const b = root.querySelector('[data-testid="btn-endturn"]') as HTMLElement | null;
    if (b) {
      b.classList.toggle('is-waiting', on);
      if (on) b.setAttribute('aria-busy', 'true');
      else b.removeAttribute('aria-busy');
      this.app.syncEndTurnToast();
    }
    let pill = root.querySelector('[data-testid="turn-waiting"]') as HTMLElement | null;
    if (on) {
      if (!pill) {
        pill = document.createElement('div');
        pill.className = 'mo-waiting';
        pill.dataset.testid = 'turn-waiting';
        pill.setAttribute('role', 'status');
        pill.innerHTML = `<span class="mo-waiting-ring" aria-hidden="true"></span>Waiting for the other civilizations…`;
        ((root.querySelector('.play-root') as HTMLElement | null) ?? root).appendChild(pill);
      }
    } else pill?.remove();
  }

  showYearRibbon(from: number, to: number): void {
    const host = (this.app.root.querySelector('.play-root') as HTMLElement | null) ?? this.app.root;
    host.querySelector('.mo-ribbon')?.remove();
    const el = document.createElement('div');
    el.className = `mo-ribbon${reduceMotion() ? ' is-reduced' : ''}`;
    el.dataset.testid = 'year-ribbon';
    el.setAttribute('role', 'status');
    el.innerHTML = `<span class="mo-ribbon-from">${yearLabel(from)}</span><span class="mo-ribbon-arrow" aria-hidden="true"></span><span class="mo-ribbon-to">${yearLabel(to)}</span>`;
    host.appendChild(el);
    window.setTimeout(() => el.remove(), 1300);
  }

  /* ---------------------------------------------------------------- */
  /* Map beats (task 24)                                               */
  /* ---------------------------------------------------------------- */

  private mapBeats(before: TurnSnapshot): void {
    const g = this.game!;
    const pid = g.config.playerCivId;
    let grew = 0;
    for (const c of g.cities) {
      if (c.civId !== pid) continue;
      const b = before.cities.get(c.id);
      if (!b) continue;
      if (c.size > b.size && grew < 6) {
        grew++;
        this.growthPop(c, c.size - b.size);
      }
      if (c.celebrating && !b.celebrating) this.fireworks(c);
    }
  }

  /** Screen position (client px) of a tile's centre, or null when off-screen / no map. */
  tileClient(x: number, y: number): { x: number; y: number; scale: number } | null {
    const g = this.game;
    const r = this.app.renderer;
    if (!g || !r) return null;
    const rect = r.canvas.getBoundingClientRect();
    if (!rect.width) return null;
    const s = r.tileToScreen(x, y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const kx = rect.width / r.viewW;
    const ky = rect.height / r.viewH;
    return { x: rect.left + s.x * kx, y: rect.top + s.y * ky, scale: g.zoom * kx };
  }

  /** Float an element over a tile; it follows the camera until `ms` passes. */
  anchor(el: HTMLElement, x: number, y: number, ms: number, dy = 0): void {
    const host = (this.app.root.querySelector('.map-stage') as HTMLElement | null) ?? this.app.root;
    el.classList.add('mo-anchor');
    host.appendChild(el);
    this.anchored.push({ el, x, y, until: performance.now() + ms, dy });
    this.placeAnchored();
    if (!this.anchorRaf) this.anchorRaf = requestAnimationFrame(this.tickAnchored);
  }

  private tickAnchored = (): void => {
    this.anchorRaf = 0;
    const now = performance.now();
    this.anchored = this.anchored.filter((a) => {
      if (now < a.until && a.el.isConnected) return true;
      a.el.remove();
      return false;
    });
    this.placeAnchored();
    if (this.anchored.length) this.anchorRaf = requestAnimationFrame(this.tickAnchored);
  };

  private placeAnchored(): void {
    const host = (this.app.root.querySelector('.map-stage') as HTMLElement | null) ?? this.app.root;
    const hr = host.getBoundingClientRect();
    // FOUND-BANNER-CLIPPED (b176-6, over Ashur): a city near the top or side of the view pushed
    // its banner under the top bar / off the stage. Keep a banner's box on the visible stage.
    const top = this.app.root.querySelector('.hud-top') as HTMLElement | null;
    const topInset = Math.max(8, (top ? top.getBoundingClientRect().bottom - hr.top : 0) + 8);
    for (const a of this.anchored) {
      const p = this.tileClient(a.x, a.y);
      if (!p) continue;
      let x = p.x - hr.left;
      let y = p.y - hr.top + a.dy * p.scale;
      const box = a.el.querySelector('.mo-found-ribbon') as HTMLElement | null;
      if (box) {
        const w = box.offsetWidth;
        const h = box.offsetHeight;
        if (w > 0 && hr.width > w + 16) x = Math.min(Math.max(x, w / 2 + 8), hr.width - w / 2 - 8);
        if (h > 0) y = Math.min(Math.max(y, topInset + h), hr.height - 8);
      }
      a.el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    }
  }

  clearAnchored(): void {
    for (const a of this.anchored) a.el.remove();
    this.anchored = [];
  }

  growthPop(c: City, by: number): void {
    const el = document.createElement('div');
    el.className = 'mo-grow';
    el.dataset.testid = 'beat-grow';
    el.innerHTML = `<span class="mo-grow-ring" aria-hidden="true"></span><span class="mo-grow-badge">${c.size}</span><span class="mo-grow-plus">+${by}</span>`;
    this.anchor(el, c.x, c.y, 1300, 6);
  }

  fireworks(c: City): void {
    if (reduceMotion()) return;
    const el = document.createElement('div');
    el.className = 'mo-fireworks';
    el.dataset.testid = 'beat-fireworks';
    const colors = ['#f3d98b', '#e0614e', '#7fb6ea', '#7cc25a', '#fbeec4'];
    let html = '';
    for (let burst = 0; burst < 3; burst++) {
      const bx = (burst - 1) * 26;
      const by = -46 - (burst % 2) * 16;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        html += `<i style="--bx:${bx}px;--by:${by}px;--dx:${Math.round(Math.cos(a) * 34)}px;--dy:${Math.round(Math.sin(a) * 34)}px;--c:${colors[(burst + i) % colors.length]};--d:${burst * 380}ms"></i>`;
      }
      html += `<b style="--bx:${bx}px;--by:${by}px;--d:${burst * 380}ms"></b>`;
    }
    el.innerHTML = html;
    this.anchor(el, c.x, c.y, 2600);
  }

  /**
   * City founded (task 24): dust puff, banner unfurl and a Cinzel name ribbon with Rename,
   * without opening the City window. Returns false when moments are off (the caller keeps
   * the old flow: the City window with its name prompt).
   */
  cityFounded(c: City): boolean {
    if (this.mode === 'off') return false;
    const reduced = reduceMotion();
    const el = document.createElement('div');
    el.className = `mo-found${reduced ? ' is-reduced' : ''}`;
    el.dataset.testid = 'beat-city-founded';
    el.innerHTML = `
      <span class="mo-dust" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
      <div class="mo-found-ribbon" role="status">
        <span class="mo-found-eyebrow">A city is founded</span>
        <span class="mo-found-name" data-testid="beat-city-name">${escHtml(c.name)}</span>
        <button type="button" class="mo-found-rename" data-testid="beat-city-rename">Rename</button>
      </div>`;
    const life = 3400;
    this.anchor(el, c.x, c.y, life, -34);
    const entry = this.anchored[this.anchored.length - 1]!;
    // Hovering or renaming keeps it up.
    el.addEventListener('pointerenter', () => (entry.until = performance.now() + 60_000));
    el.addEventListener('pointerleave', () => (entry.until = performance.now() + 1200));
    el.querySelector('[data-testid="beat-city-rename"]')!.addEventListener('click', (e) => {
      e.stopPropagation();
      entry.until = performance.now() + 120_000;
      const ribbon = el.querySelector('.mo-found-ribbon') as HTMLElement;
      ribbon.innerHTML = `
        <span class="mo-found-eyebrow">Name this city</span>
        <form class="mo-found-form" data-testid="beat-city-rename-form">
          <input name="beat-city-rename-input" type="text" maxlength="24" value="${escHtml(c.name)}" aria-label="City name" data-testid="beat-city-rename-input" />
          <button type="submit" class="btn btn--primary btn--sm mo-found-ok" data-testid="beat-city-rename-ok">OK</button>
        </form>`;
      const input = ribbon.querySelector('input') as HTMLInputElement;
      input.focus();
      input.select();
      const finish = (apply: boolean) => {
        const g = this.game;
        if (apply && g) {
          const name = input.value.trim();
          if (name && name !== c.name) {
            this.app.showToast(g.renameCity(c.id, name));
          }
        }
        el.remove();
        this.app.updateHUD();
        this.app.requestRender();
        this.app.focusPlayShell();
      };
      ribbon.querySelector('form')!.addEventListener('submit', (ev) => {
        ev.preventDefault();
        finish(true);
      });
      input.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Escape') finish(false);
      });
    });
    return true;
  }
}

export const WONDER_IDS = new Set(BUILDINGS.filter((b) => b.wonder).map((b) => b.id));

/** Wonders of the world: who holds each (ledger strip, ledger screen). */
export function wonderLedger(game: Game): { id: string; name: string; civId: number | null; city: City | null }[] {
  return BUILDINGS.filter((b) => b.wonder).map((b) => {
    const city = game.cities.find((c) => c.buildings.includes(b.id)) ?? null;
    return { id: b.id, name: b.name, civId: city ? city.civId : null, city };
  });
}

export function civColor(id: number | null): string {
  return id === null ? '#3a2b1d' : CIVS[id]?.color ?? '#888';
}
