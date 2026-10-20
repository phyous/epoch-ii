/**
 * Game / Graphic / City Report options (A3 GEN-21, GEN-22, GEN-23): small toggles kept in
 * localStorage, so they persist across games, saves and reloads.
 */
import { BUILDINGS, UNIT_TYPES } from '../game/types';

const KEY = 'epoch-ii-options2';

/** Game and graphic toggles (all default on except the fast slide). */
export type GamePrefKey =
  | 'autosave'
  | 'enterClosesCity'
  | 'fastSlide'
  | 'diploPortraits'
  | 'alwaysWait'
  | 'instantAdvice'
  | 'tutorial'
  | 'throneRoom'
  | 'highCouncil'
  | 'wonderMovies'
  | 'heralds';
const GAME_DEFAULTS: Record<GamePrefKey, boolean> = {
  throneRoom: true,
  highCouncil: true,
  wonderMovies: true,
  alwaysWait: true,
  instantAdvice: true,
  tutorial: true,
  autosave: true,
  enterClosesCity: true,
  fastSlide: false,
  diploPortraits: true,
  heralds: true,
};

export const GAME_OPTIONS: [GamePrefKey, string][] = [
  ['alwaysWait', 'Always wait at end of turn'],
  ['instantAdvice', 'Instant advice'],
  ['tutorial', 'Tutorial help'],
  ['autosave', 'Autosave each turn'],
  ['enterClosesCity', 'Enter key closes city screen'],
  ['fastSlide', 'Fast piece slide'],
];
export const GRAPHIC_OPTIONS: [GamePrefKey, string][] = [
  ['throneRoom', 'Throne Room'],
  ['diploPortraits', 'Diplomacy screen portraits'],
  ['heralds', 'Animated heralds'],
  ['highCouncil', 'High Council'],
  ['wonderMovies', 'Wonder movies'],
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const improvementNames = BUILDINGS.filter((b) => !b.wonder && !b.spacePart).map((b) => esc(b.name));
const civilianNames = UNIT_TYPES.filter((u) => u.attack <= 0 || u.role === 'civilian').map((u) => esc(u.name));

/** City Report Options (Civ II): which city notices reach the turn report. */
export type CityReportKey = 'growth' | 'improvements' | 'units' | 'invalid' | 'disorder' | 'order' | 'celebrate' | 'food' | 'pollution';
export const CITY_REPORT_OPTIONS: [CityReportKey, string, RegExp][] = [
  ['growth', 'City growth halted', /needs an? (Aqueduct|Sewer)/i],
  ['improvements', 'Show improvements built', new RegExp(` built (${improvementNames.join('|')})\\.`, 'i')],
  ['units', 'Show non-combat units built', new RegExp(` built (${civilianNames.join('|')})(?: \\(size \\d+ → \\d+\\))?\\.`, 'i')],
  ['invalid', 'Show invalid build instructions', /must grow|cannot build|can't build|must choose new production/i],
  ['disorder', 'Announce disorder', /civil disorder/i],
  ['order', 'Announce order restored', /restored order/i],
  ['celebrate', 'Announce "We Love the King Day"', /We Love the|celebrat/i],
  ['food', 'Warn when food is low', /starv|famine|food/i],
  ['pollution', 'Warn of new pollution', /pollution/i],
];

function read(): Record<string, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(raw)) if (typeof v === 'boolean') out[k] = v;
    return out;
  } catch {
    return {};
  }
}

function write(key: string, value: boolean): void {
  try {
    const raw = read();
    raw[key] = value;
    localStorage.setItem(KEY, JSON.stringify(raw));
  } catch {
    /* storage blocked */
  }
}

export function gamePref(key: GamePrefKey): boolean {
  return read()[key] ?? GAME_DEFAULTS[key];
}

export function setGamePref(key: GamePrefKey, value: boolean): void {
  write(key, value);
}

export function cityReportPref(key: CityReportKey): boolean {
  return read()[`cr_${key}`] ?? true;
}

export function setCityReportPref(key: CityReportKey, value: boolean): void {
  write(`cr_${key}`, value);
}

/** False when a switched-off City Report option covers this notice. */
export function cityReportAllows(text: string): boolean {
  for (const [key, , re] of CITY_REPORT_OPTIONS) if (!cityReportPref(key) && re.test(text)) return false;
  return true;
}

/** The options rows (Game Options dialog). */
export function moreOptionsHtml(): string {
  const btn = (id: string, on: boolean) => `<button type="button" data-testid="${id}" aria-pressed="${on}">${on ? 'On' : 'Off'}</button>`;
  const rows = (list: [GamePrefKey, string][]) =>
    list.map(([k, l]) => `<div class="options-row"><span>${l}</span>${btn(`opt-${k}`, gamePref(k))}</div>`).join('');
  return `
    <div class="options-row options-row-wide options-section" data-testid="opt-section-game"><span><strong>Game</strong></span></div>
    ${rows(GAME_OPTIONS)}
    <div class="options-row options-row-wide options-section" data-testid="opt-section-graphics"><span><strong>Graphics</strong></span></div>
    ${rows(GRAPHIC_OPTIONS)}
    <div class="options-row options-row-wide options-section" data-testid="opt-section-cityreport"><span><strong>City reports</strong></span></div>
    ${CITY_REPORT_OPTIONS.map(([k, l]) => `<div class="options-row"><span>${l}</span>${btn(`opt-cr-${k}`, cityReportPref(k))}</div>`).join('')}`;
}

/** Wire the rows rendered by moreOptionsHtml. `onChange` runs after any toggle. */
export function bindMoreOptions(root: HTMLElement, onChange?: (key: string, on: boolean) => void): void {
  const flip = (el: HTMLButtonElement, on: boolean) => {
    el.textContent = on ? 'On' : 'Off';
    el.setAttribute('aria-pressed', String(on));
  };
  for (const [k] of [...GAME_OPTIONS, ...GRAPHIC_OPTIONS]) {
    const el = root.querySelector(`[data-testid="opt-${k}"]`) as HTMLButtonElement | null;
    el?.addEventListener('click', () => {
      const on = !gamePref(k);
      setGamePref(k, on);
      flip(el, on);
      onChange?.(k, on);
    });
  }
  for (const [k] of CITY_REPORT_OPTIONS) {
    const el = root.querySelector(`[data-testid="opt-cr-${k}"]`) as HTMLButtonElement | null;
    el?.addEventListener('click', () => {
      const on = !cityReportPref(k);
      setCityReportPref(k, on);
      flip(el, on);
      onChange?.(`cr_${k}`, on);
    });
  }
}
