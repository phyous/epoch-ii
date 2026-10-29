/**
 * Tutorial help (A3 GEN-24, Civ II Game Options ▸ Tutorial help): a short card that
 * explains a concept the first time it happens in play — first city, growth, the first
 * improvement, disorder, contact, war, anarchy, pollution, trade routes, wonders…
 *
 * State based: `checkTutorial(app)` runs after every HUD refresh and looks for the first
 * concept whose condition now holds and that has not been explained yet. Seen concepts
 * persist in localStorage (like the coach marks), so they are taught once per player.
 * The card never blocks the map: it sits under the HUD, has its own dismiss and "Turn
 * off" buttons, and fades out by itself.
 */
import type { App } from './app';
import type { Game } from '../game/game';
import { forEachInRadius } from '../game/geo';
import { isWonderId } from '../game/wonders';
import { gamePref, setGamePref } from './reportPrefs';
import { tipsEnabled, setTipsEnabled } from './tips';
import { glyph } from './glyphs';
import { celebrationName } from '../game/government';
import { openPediaEntry } from './commands';
import './tutorial.css';

export type TutorialId =
  | 'city'
  | 'growth'
  | 'improvement'
  | 'research'
  | 'disorder'
  | 'celebrate'
  | 'contact'
  | 'war'
  | 'anarchy'
  | 'pollution'
  | 'trade'
  | 'wonder'
  | 'veteran';

export interface TutorialDef {
  id: TutorialId;
  /** CELEBRATION-TITLE (b210): may name the ruler, as the reports do. */
  title: string | ((g: Game) => string);
  body: string;
  /** Civilopedia entry for "Learn more". */
  pedia?: string;
  /**
   * Time-sensitive: taught the moment it happens (first contact, war, revolution,
   * disorder), ahead of any queued evergreen card, which steps aside and comes back later.
   */
  urgent?: boolean;
  when: (g: Game) => boolean;
}

const mine = (g: Game) => g.cities.filter((c) => c.civId === g.config.playerCivId);

export const TUTORIALS: TutorialDef[] = [
  {
    id: 'city',
    title: 'Your first city',
    body: 'Each citizen works one tile of the fat cross around the city. Food fills the growth box, shields build what you choose, and trade becomes gold and science. Open the city to choose what it builds.',
    pedia: 'rules_growth',
    when: (g) => mine(g).length > 0,
  },
  {
    id: 'research',
    title: 'Advances',
    body: 'Your scientists turn trade into beakers. Each advance unlocks new units, improvements and governments; pick the next one when asked, or set a goal further up the tree.',
    when: (g) => g.playerCiv.techs.length > 0 && mine(g).length > 0 && g.turn > 1,
  },
  {
    id: 'growth',
    title: 'The city grows',
    body: 'When the food box fills, the city gains a citizen who works another tile. Beyond size 8 a city needs an Aqueduct, and beyond 16 a Sewer. A Granary keeps half the food when it grows.',
    pedia: 'rules_growth',
    when: (g) => mine(g).some((c) => c.size >= 2),
  },
  {
    id: 'improvement',
    title: 'City improvements',
    body: 'Improvements stay in the city for good, but most cost gold upkeep every turn. If the treasury runs dry, an improvement is sold to pay the bill.',
    when: (g) => mine(g).some((c) => c.buildings.some((b) => b !== 'palace')),
  },
  {
    id: 'disorder',
    urgent: true,
    title: 'Civil disorder',
    body: 'More unhappy than happy citizens: the city produces nothing but food until order returns. Make entertainers, raise the luxury rate, build a Temple, or station martial-law units under Monarchy or Communism.',
    pedia: 'rules_happiness',
    when: (g) => mine(g).some((c) => (c.disorderTurns ?? 0) > 0),
  },
  {
    id: 'celebrate',
    title: (g) => celebrationName(g.playerCiv),
    body: 'Half or more of the citizens are happy and none unhappy, so the city celebrates. Under Monarchy and Communism celebrating cities get extra trade; under Republic and Democracy they grow each turn (rapture).',
    pedia: 'rules_happiness',
    when: (g) => mine(g).some((c) => c.celebrating && c.size >= 3),
  },
  {
    id: 'contact',
    urgent: true,
    title: 'First contact',
    body: 'You have met another civilization. Open Foreign Affairs to talk: exchange embassies, trade advances, or make peace. Keeping your word builds reputation; breaking treaties ruins it.',
    when: (g) => (g.playerCiv.met ?? []).some((id) => id !== g.config.playerCivId && !g.civs[id]?.isBarbarian),
  },
  {
    id: 'war',
    urgent: true,
    title: 'At war',
    body: 'Units attack by moving into an enemy. Terrain, fortification, walls and veteran status all multiply defence, so check the odds before you strike. A city captured keeps some of its improvements.',
    pedia: 'rules_combat',
    when: (g) => (g.playerCiv.atWar ?? []).some((id) => !g.civs[id]?.isBarbarian),
  },
  {
    id: 'anarchy',
    urgent: true,
    title: 'Revolution',
    body: 'The old order has fallen. During Anarchy there is no science and little tax, and unhappiness runs high; the new government takes over in a few turns.',
    when: (g) => (g.playerCiv.anarchyTurns ?? 0) > 0,
  },
  {
    id: 'pollution',
    title: 'Pollution',
    body: 'Factories and large cities pollute the land around them. Polluted tiles yield less; clean them with Settlers or Engineers (p). Unchecked pollution anywhere in the world brings global warming.',
    when: (g) =>
      mine(g).some((c) => {
        let dirty = false;
        forEachInRadius(g.map, c.x, c.y, 2, (t) => {
          if (t.pollution) dirty = true;
        });
        return dirty;
      }),
  },
  {
    id: 'trade',
    title: 'Trade routes',
    body: 'A Caravan or Freight delivered to a distant city opens a permanent trade route: extra trade in both cities every turn, more for foreign and overseas partners.',
    pedia: 'rules_trade',
    when: (g) => mine(g).some((c) => (c.tradeRoutes ?? []).length > 0),
  },
  {
    id: 'wonder',
    title: 'A Wonder of the World',
    body: 'Only one civilization can ever own each wonder. Its effect lasts until the advance that makes it obsolete; if the city is captured the wonder changes hands, and if it is destroyed the wonder is lost for ever.',
    when: (g) => mine(g).some((c) => c.buildings.some((b) => isWonderId(b))),
  },
  {
    id: 'veteran',
    title: 'Veterans',
    body: 'A unit that wins a fight may become a veteran: +50% attack and defence. Barracks train veterans from the start.',
    when: (g) => g.units.some((u) => u.civId === g.config.playerCivId && u.veteran > 0),
  },
];

const KEY = 'epoch-ii-tutorial';

function readSeen(): TutorialId[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? (v as TutorialId[]) : [];
  } catch {
    return [];
  }
}

function markSeen(id: TutorialId): void {
  try {
    const s = readSeen();
    if (!s.includes(id)) localStorage.setItem(KEY, JSON.stringify([...s, id]));
  } catch {
    /* storage blocked */
  }
}

/** Re-arm every concept (Options: turning Tutorial help back on). */
export function resetTutorial(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}

/** True when first-run help (tutorial cards + coach-mark tips) is switched on. */
export function firstRunHelpOn(): boolean {
  return gamePref('tutorial') && tipsEnabled();
}

/**
 * One switch for all first-run help: tutorial cards, coach-mark tips and the controls strip.
 * "Turn off tutorial" on a card and the Options toggles all go through here, so off means
 * off everywhere and on brings every kind back.
 */
export function setFirstRunHelp(app: App, on: boolean): void {
  setGamePref('tutorial', on);
  setTipsEnabled(on);
  try {
    if (on) localStorage.removeItem('epoch-ii-coach-dismissed');
    else localStorage.setItem('epoch-ii-coach-dismissed', '1');
  } catch {
    /* storage blocked */
  }
  app.coachDismissed = !on;
  app.root.querySelectorAll<HTMLElement>('[data-testid="coach-strip"]').forEach((e) => (e.hidden = !on));
  if (!on) {
    close(app, false);
    app.root.querySelectorAll('[data-testid="coach-mark"]').forEach((e) => e.classList.add('hidden'));
  }
  // Hide any coach mark now showing / queue the next check.
  app.setTipsEnabled(on);
}

export function tutorialEnabled(): boolean {
  // Like moments: off under automation unless a test opts in (window.__epochTutorial).
  if (typeof navigator !== 'undefined' && navigator.webdriver && !(window as Window & { __epochTutorial?: boolean }).__epochTutorial) return false;
  return gamePref('tutorial') && tipsEnabled();
}

/**
 * The concept to teach now (pure; for tests): the first urgent one that applies and has not
 * been taught, else the first evergreen one in list order. Urgent first so e.g. "First
 * contact" is shown on the turn you meet someone, not queued behind growth / improvements
 * (play82: contact on T14, card on T31).
 */
export function nextTutorial(g: Game, seen: readonly TutorialId[] = readSeen(), urgentOnly = false): TutorialDef | null {
  const due = (t: TutorialDef) => {
    if (seen.includes(t.id)) return false;
    try {
      return t.when(g);
    } catch {
      return false; /* a concept check must never break the HUD */
    }
  };
  const urgent = TUTORIALS.find((t) => t.urgent && due(t));
  if (urgent || urgentOnly) return urgent ?? null;
  return TUTORIALS.find(due) ?? null;
}

/**
 * TUTORIAL-AFTER-IMPORT: a game picked up mid-way (load / import, turn > 1) does not teach
 * what already happened in it ("First contact" at T235). Concepts true the first time this
 * Game is seen are skipped for it (not marked read: a new game still teaches them).
 */
const past = new WeakMap<Game, TutorialId[]>();
function pastConcepts(g: Game): TutorialId[] {
  let p = past.get(g);
  if (!p) {
    p = g.turn > 1 ? TUTORIALS.filter((t) => { try { return t.when(g); } catch { return false; } }).map((t) => t.id) : [];
    past.set(g, p);
  }
  return p;
}

let shown: { id: TutorialId; el: HTMLElement; timer: number; deferred?: boolean } | null = null;

const SHOW_MS = 16000;

function close(app: App, markRead = true): void {
  const cur = shown;
  if (!cur) return;
  shown = null;
  window.clearTimeout(cur.timer);
  if (markRead) markSeen(cur.id);
  void app;
  // Out of the way at once (a preempting card may mount during the fade).
  cur.el.dataset.testid = 'tutorial-card-leaving';
  cur.el.querySelectorAll('[data-testid]').forEach((e) => e.removeAttribute('data-testid'));
  cur.el.inert = true;
  cur.el.classList.add('is-leaving');
  window.setTimeout(() => cur.el.remove(), 180);
}

/** Called after each HUD refresh; shows at most one card at a time. */
export function checkTutorial(app: App): void {
  const g = app.game;
  if (!g || app.screen !== 'playing' || !tutorialEnabled()) {
    if (shown && (!g || !tutorialEnabled())) close(app, false);
    return;
  }
  // Never stack a tutorial card on a window or moment (e.g. the forced first-city research
  // picker): hold it back, paused, and bring it out once the window closes (this runs on
  // every HUD refresh).
  const blocked = !!app.root.querySelector('[data-testid="overlay"]:not(.hidden), [data-testid="moment-layer"]');
  // A card whose element is gone (new game / load rebuilt the HUD) no longer counts as shown;
  // it used to hold the one card slot for good. Not marked read: it was never seen.
  if (shown && !shown.el.isConnected) {
    window.clearTimeout(shown.timer);
    shown = null;
  }
  // An urgent concept that just happened preempts an evergreen card still on screen; the
  // evergreen one is not marked read, so it comes back afterwards.
  // TUTORIAL-COMES-BACK (b230 #4): the preempt check counted urgent concepts that already
  // happened before a load (never shown, skipped by pastConcepts), so the card on screen was
  // closed and re-made on every refresh, and Got it missed or the card came back. Those are
  // skipped here too. A card that gives way to a real urgent one still comes back after it
  // (play82: it was not read).
  if (shown && !blocked && !TUTORIALS.find((d) => d.id === shown!.id)?.urgent && nextTutorial(g, [...readSeen(), ...pastConcepts(g)], true)) {
    close(app, false);
  }
  if (shown) {
    shown.el.classList.toggle('is-deferred', blocked);
    // Pause while a window covers it and restart once it is back. Only on that change: the
    // timer used to restart on every HUD refresh, so a card stayed up for as long as you
    // kept playing and every later concept (first contact…) queued behind it.
    if (blocked && !shown.deferred) {
      window.clearTimeout(shown.timer);
      shown.deferred = true;
    } else if (!blocked && shown.deferred) {
      shown.deferred = false;
      shown.timer = window.setTimeout(() => close(app), SHOW_MS);
    }
    return;
  }
  if (blocked) return;
  const t = nextTutorial(g, [...readSeen(), ...pastConcepts(g)]);
  if (!t) return;
  const host = (app.root.querySelector('#game') as HTMLElement | null) ?? app.root;
  const el = document.createElement('aside');
  el.className = 'tutorial-card';
  el.setAttribute('role', 'status');
  el.setAttribute('data-testid', 'tutorial-card');
  el.dataset.tutorial = t.id;
  el.innerHTML = `
    <div class="tutorial-head">
      <span class="t-eyebrow">Tutorial</span>
      <button type="button" class="btn btn--icon tutorial-x" data-testid="tutorial-close" aria-label="Got it">${glyph('close')}</button>
    </div>
    <h3 class="t-h3 tutorial-title">${typeof t.title === 'function' ? t.title(g) : t.title}</h3>
    <p class="tutorial-body">${t.body}</p>
    <div class="tutorial-actions">
      ${t.pedia ? `<button type="button" class="btn btn--ghost btn--sm" data-testid="tutorial-more">Learn more</button>` : ''}
      <button type="button" class="btn btn--ghost btn--sm" data-testid="tutorial-off">Turn off tutorial</button>
      <button type="button" class="btn btn--primary btn--sm" data-testid="tutorial-ok">Got it</button>
    </div>`;
  host.appendChild(el);
  const timer = window.setTimeout(() => close(app), SHOW_MS);
  shown = { id: t.id, el, timer };
  // A window can open without a HUD refresh (e.g. the forced research picker 1.6 s after the
  // first city): watch for it and step aside until the next checkTutorial.
  const watch = new MutationObserver(() => {
    if (!shown || shown.el !== el) return watch.disconnect();
    const blocked = !!app.root.querySelector('[data-testid="overlay"]:not(.hidden), [data-testid="moment-layer"]');
    if (blocked && !el.classList.contains('is-deferred')) {
      el.classList.add('is-deferred');
      window.clearTimeout(shown.timer);
      shown.deferred = true;
    }
  });
  watch.observe(app.root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  el.querySelector('[data-testid="tutorial-close"]')?.addEventListener('click', () => close(app));
  el.querySelector('[data-testid="tutorial-ok"]')?.addEventListener('click', () => close(app));
  el.querySelector('[data-testid="tutorial-off"]')?.addEventListener('click', () => {
    close(app);
    setFirstRunHelp(app, false);
    app.showToast('Tutorial help off (Game Options to turn it back on)');
  });
  el.querySelector('[data-testid="tutorial-more"]')?.addEventListener('click', () => {
    close(app);
    if (t.pedia) openPediaEntry(app, t.pedia);
  });
}
