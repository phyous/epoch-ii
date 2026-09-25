/**
 * Civ II score presentation (A3 VIC-05..17): the score breakdown table used by the
 * Civ Score advisor tab and the end screen, and the Hall of Fame kept in localStorage
 * (separate from saves, so it survives new games).
 */
import type { FinalScore } from '../game/types';
import { SCORE_RULES } from '../game/victory';

type Breakdown = FinalScore['breakdown'];

function esc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const BARB_LABEL: Record<string, string> = {
  off: 'Villages only',
  sedentary: 'Roving bands',
  restless: 'Restless tribes',
  raging: 'Raging hordes',
};

/** Score lines (label, detail, points) in Civ II order. */
export function scoreLines(b: Breakdown): { key: string; label: string; detail: string; pts: number }[] {
  const R = SCORE_RULES;
  return [
    {
      key: 'citizens',
      label: 'Citizens',
      detail: `${b.happy} happy ×${R.happy}, ${b.content + b.specialists} content ×${R.content}${b.unhappy ? `, ${b.unhappy} unhappy ×${R.unhappy}` : ''}`,
      pts: b.citizenPts,
    },
    { key: 'wonders', label: 'Wonders', detail: `${b.wonders} × ${R.wonder}`, pts: b.wonderPts },
    { key: 'future', label: 'Future Technology', detail: `${b.futureTechs} × ${R.futureTech}`, pts: b.futurePts },
    { key: 'peace', label: 'Peace', detail: `${b.peaceTurns} peaceful turns × ${R.peacePerTurn} (max ${R.peaceMax})`, pts: b.peacePts },
    { key: 'pollution', label: 'Pollution', detail: `${b.pollutedTiles} polluted tiles × ${R.pollution}`, pts: b.pollutionPts },
    { key: 'space', label: 'Spaceship', detail: b.colonists ? `${b.colonists.toLocaleString('en-US')} colonists arrived` : 'No colonists arrived', pts: b.spacePts },
    { key: 'barbarians', label: 'Barbarians', detail: BARB_LABEL[b.barbarians] ?? b.barbarians, pts: b.barbarianPts },
  ];
}

/** The breakdown as a table (data-testid score-table / score-row-<key> / score-total). */
export function scoreTableHtml(b: Breakdown, opts: { total?: number; conquestBonus?: number } = {}): string {
  const rows = scoreLines(b)
    .map(
      (l) => `<tr data-testid="score-row-${l.key}"><th scope="row">${esc(l.label)}</th><td class="score-detail">${esc(l.detail)}</td><td class="score-pts">${l.pts > 0 ? '+' : ''}${l.pts}</td></tr>`
    )
    .join('');
  const bonus = opts.conquestBonus
    ? `<tr data-testid="score-row-conquest"><th scope="row">World conquest</th><td class="score-detail">1000 + 175 per rival − 2.5 per turn after 250 (used instead)</td><td class="score-pts">${opts.conquestBonus}</td></tr>`
    : '';
  const total = opts.total ?? b.total;
  return `<table class="score-table" data-testid="score-table">
    <tbody>${rows}${bonus}</tbody>
    <tfoot><tr><th scope="row">Total</th><td class="score-detail"></td><td class="score-pts" data-testid="score-total">${total}</td></tr></tfoot>
  </table>`;
}

// ---------------------------------------------------------------------------
// Hall of Fame (VIC-16 / VIC-17)
// ---------------------------------------------------------------------------

export interface HallEntry {
  id: string;
  leader: string;
  civ: string;
  difficulty: string;
  score: number;
  rating: number;
  title: string;
  outcome: string;
  year: number;
  turn: number;
  date: string;
  cheated?: boolean;
}

export const HALL_KEY = 'epoch2.hallOfFame.v1';
export const HALL_SIZE = 5;

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadHallOfFame(): HallEntry[] {
  const st = storage();
  if (!st) return [];
  try {
    const raw = JSON.parse(st.getItem(HALL_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((e) => e && typeof e.score === 'number' && typeof e.id === 'string') : [];
  } catch {
    return [];
  }
}

const rank = (a: HallEntry, b: HallEntry) => b.rating - a.rating || b.score - a.score || a.date.localeCompare(b.date);

/**
 * Add a finished game (once per id). Keeps the top 5 by rating; returns the stored list
 * and this game's place (1-based, or null when it did not make the top 5).
 */
export function recordHallOfFame(entry: HallEntry): { entries: HallEntry[]; place: number | null } {
  const list = loadHallOfFame();
  if (!list.some((e) => e.id === entry.id)) list.push(entry);
  list.sort(rank);
  const top = list.slice(0, HALL_SIZE);
  const st = storage();
  try {
    st?.setItem(HALL_KEY, JSON.stringify(top));
  } catch {
    /* storage full / blocked: the Hall of Fame simply is not kept */
  }
  const i = top.findIndex((e) => e.id === entry.id);
  return { entries: top, place: i >= 0 ? i + 1 : null };
}

const fmtYear = (y: number) => (y < 0 ? `${-y} BC` : `${y} AD`);

/** Hall of Fame table; `current` (this game) is listed below when it missed the top 5. */
export function hallOfFameHtml(entries: HallEntry[], current?: HallEntry | null): string {
  const row = (e: HallEntry, i: number | string, cls = '') =>
    `<tr class="${cls}" data-testid="hof-row"><td>${i}</td><td><strong>${esc(e.leader)}</strong> ${esc(e.title)}<br><small>${esc(e.civ)} · ${esc(e.difficulty)}</small></td><td>${e.rating}%${e.cheated ? ' <small>(cheated)</small>' : ''}</td><td>${e.score}</td><td><small>${esc(e.outcome)}, ${fmtYear(e.year)}</small></td></tr>`;
  if (!entries.length && !current) return `<p class="muted" data-testid="hof-empty">No games recorded yet. Finish or retire a game to enter the Hall of Fame.</p>`;
  const inTop = current ? entries.some((e) => e.id === current.id) : true;
  return `<table class="hof-table" data-testid="hof-table">
    <thead><tr><th>#</th><th>Ruler</th><th>Rating</th><th>Score</th><th>Game</th></tr></thead>
    <tbody>
      ${entries.map((e, i) => row(e, i + 1, current && e.id === current.id ? 'hof-current' : '')).join('')}
      ${current && !inTop ? row(current, '—', 'hof-current hof-outside') : ''}
    </tbody>
  </table>`;
}
