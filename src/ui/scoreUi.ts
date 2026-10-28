/**
 * Civ II score presentation (A3 VIC-05..17): the score breakdown table used by the
 * Civ Score advisor tab and the end screen, and the Hall of Fame kept in localStorage
 * (separate from saves, so it survives new games).
 */
import { formatYear } from '../game/year';
import { plural } from '../game/plural';
import type { FinalScore } from '../game/types';
import { SCORE_RULES } from '../game/victory';
import { emptyState } from './emptyState';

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
export function scoreLines(b: Breakdown, opts: { techs?: number } = {}): { key: string; label: string; detail: string; pts: number }[] {
  const R = SCORE_RULES;
  // POSTGAME-SCORE-BREAKDOWN-EMPTY: Civ II scores Future Technology only; known techs are
  // named so the "Techs" chip and the table do not look like they disagree.
  const known = opts.techs != null ? ` · ${plural(opts.techs, 'tech')} known (only Future Tech scores)` : '';
  return [
    {
      key: 'citizens',
      label: 'Citizens',
      detail: `${b.happy} happy ×${R.happy}, ${b.content} content${b.specialists ? ` + ${plural(b.specialists, 'specialist')}` : ''} ×${R.content}${b.unhappy ? `, ${b.unhappy} unhappy ×${R.unhappy}` : ''}`,
      pts: b.citizenPts,
    },
    { key: 'wonders', label: 'Wonders', detail: `${b.wonders} × ${R.wonder}`, pts: b.wonderPts },
    { key: 'future', label: 'Future Technology', detail: `${b.futureTechs} × ${R.futureTech}${known}`, pts: b.futurePts },
    { key: 'peace', label: 'Peace', detail: `${plural(b.peaceTurns, 'turn')} with no battle anywhere × ${R.peacePerTurn} (max ${R.peaceMax})`, pts: b.peacePts },
    { key: 'pollution', label: 'Pollution', detail: `${plural(b.pollutedTiles, 'polluted tile')} in your cities' land × ${R.pollution}`, pts: b.pollutionPts },
    { key: 'space', label: 'Spaceship', detail: b.colonists ? `${b.colonists.toLocaleString('en-US')} colonists arrived` : 'No colonists arrived', pts: b.spacePts },
    { key: 'barbarians', label: 'Barbarians', detail: BARB_LABEL[b.barbarians] ?? b.barbarians, pts: b.barbarianPts },
  ];
}

/** The breakdown as a table (data-testid score-table / score-row-<key> / score-total). */
export function scoreTableHtml(b: Breakdown, opts: { total?: number; conquestBonus?: number; techs?: number } = {}): string {
  // CONQUEST-BREAKDOWN-USED-INSTEAD-HIDDEN-390: on a conquest ending the World conquest line
  // replaces the score lines (it is not added to them). The replaced lines are struck through
  // and greyed, and a note under the table says so at every width (the detail column, where
  // "(used instead)" was, is folded under each line on a phone).
  const replaced = !!opts.conquestBonus;
  const lines = scoreLines(b, { techs: opts.techs });
  const rows = lines
    .map(
      (l) => `<tr data-testid="score-row-${l.key}"${replaced ? ' class="is-replaced"' : ''}><th scope="row">${esc(l.label)}</th><td class="score-detail">${esc(l.detail)}</td><td class="score-pts">${l.pts > 0 ? '+' : ''}${l.pts}</td></tr>`
    )
    .join('');
  const base = lines.reduce((a, l) => a + l.pts, 0);
  const bonus = opts.conquestBonus
    ? `<tr data-testid="score-row-conquest" class="is-used"><th scope="row">World conquest</th><td class="score-detail">1000 + 175 per rival − 2.5 per turn after 250 (used instead)</td><td class="score-pts">${opts.conquestBonus}</td></tr>`
    : '';
  const note = opts.conquestBonus
    ? `<p class="score-note" data-testid="score-conquest-note">World conquest scores ${opts.conquestBonus} <em>instead of</em> the lines above (${base}); they are not added together.</p>`
    : '';
  const total = opts.total ?? b.total;
  // SCORE-FLOOR-LINE (b197): Civ II never shows a negative score, so the Total is floored at
  // 0 (e.g. Barbarians −50 early on). Show the floor as its own line so the lines add up.
  const floor = !replaced && total > base
    ? `<tr data-testid="score-row-floor" class="is-floor"><th scope="row">No negative score</th><td class="score-detail">a score is never below 0</td><td class="score-pts">+${total - base}</td></tr>`
    : '';
  return `<table class="score-table" data-testid="score-table">
    <tbody>${rows}${bonus}${floor}</tbody>
    <tfoot><tr><th scope="row">Total</th><td class="score-detail"></td><td class="score-pts" data-testid="score-total">${total}</td></tr></tfoot>
  </table>${note}`;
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
 * Add a finished game (one row per id). Keeps the top 5 by rating; returns the stored list
 * and this game's place (1-based, or null when it did not make the top 5).
 * HOF-STALE-ON-REPLAY: the same game ending again (a save from before the ending loaded and
 * played out) replaces its row, so the Hall of Fame shows the result the end screen shows.
 */
export function recordHallOfFame(entry: HallEntry): { entries: HallEntry[]; place: number | null; added: boolean } {
  const before = loadHallOfFame();
  // HOF-NEW-ENTRY-ON-REPLAY (b216): the same result recorded again (a replayed ending) adds
  // no row, so it is not a "new entry".
  const same = (e: HallEntry) =>
    e.id === entry.id && e.score === entry.score && e.rating === entry.rating && e.outcome === entry.outcome &&
    e.year === entry.year && e.turn === entry.turn && !!e.cheated === !!entry.cheated;
  const prior = before.find((e) => e.id === entry.id);
  const added = !(prior && same(prior));
  const list = before.filter((e) => e.id !== entry.id);
  list.push(added ? entry : prior!);
  list.sort(rank);
  const top = list.slice(0, HALL_SIZE);
  const st = storage();
  try {
    st?.setItem(HALL_KEY, JSON.stringify(top));
  } catch {
    /* storage full / blocked: the Hall of Fame simply is not kept */
  }
  const i = top.findIndex((e) => e.id === entry.id);
  return { entries: top, place: i >= 0 ? i + 1 : null, added: added && i >= 0 };
}

const fmtYear = formatYear;

/** Hall of Fame table; `current` (this game) is listed below when it missed the top 5. */
export function hallOfFameHtml(entries: HallEntry[], current?: HallEntry | null): string {
  const row = (e: HallEntry, i: number | string, cls = '') =>
    `<tr class="${cls}" data-testid="hof-row"><td>${i}</td><td><strong>${esc(e.leader)}</strong> ${esc(e.title)}<br><small>${esc(e.civ)} · ${esc(e.difficulty)}</small></td><td>${e.rating}%${e.cheated ? ' <small>(cheated)</small>' : ''}</td><td>${e.score}</td><td><small>${esc(e.outcome)}, ${fmtYear(e.year)}</small></td></tr>`;
  if (!entries.length && !current)
    return emptyState({
      icon: 'crown',
      line: 'No ruler has entered the Hall of Fame yet.',
      sub: 'Finish or retire a game to take your place among the great.',
      testId: 'hof-empty',
    });
  const inTop = current ? entries.some((e) => e.id === current.id) : true;
  return `<table class="hof-table" data-testid="hof-table">
    <thead><tr><th>#</th><th>Ruler</th><th>Rating</th><th>Score</th><th>Game</th></tr></thead>
    <tbody>
      ${entries.map((e, i) => row(e, i + 1, current && e.id === current.id ? 'hof-current' : '')).join('')}
      ${current && !inTop ? row(current, '—', 'hof-current hof-outside') : ''}
    </tbody>
  </table>`;
}

// ---------------------------------------------------------------------------
// End screen pieces (DIRECTION task 32): history chart, wonders ledger, timeline
// ---------------------------------------------------------------------------

export interface ChartCiv {
  id: number;
  name: string;
  color: string;
  me: boolean;
}

/** Score-per-civ line chart (SVG). History rows: { t: turn, y: year, s: {civId: score} }. */
export function historyChartSvg(history: { t: number; y: number; s: Record<number, number> }[], civs: ChartCiv[]): string {
  const W = 640;
  const H = 240;
  const L = 40;
  const R = 12;
  const T = 12;
  const B = 28;
  if (history.length < 2) {
    return `<p class="t-caption" data-testid="eg-chart-empty">The score history starts with this game's first recorded turns.</p>`;
  }
  const t0 = history[0]!.t;
  const t1 = history[history.length - 1]!.t;
  let max = 10;
  for (const h of history) for (const v of Object.values(h.s)) max = Math.max(max, v);
  const nice = Math.pow(10, Math.floor(Math.log10(max)));
  max = Math.ceil(max / nice) * nice;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - Math.max(0, v) / max) * (H - T - B);
  const fy = formatYear;
  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="rgba(90,65,15,0.2)"/>`;
    grid += `<text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#6e5a41">${Math.round(v)}</text>`;
  }
  const ticks = [history[0]!, history[Math.floor(history.length / 2)]!, history[history.length - 1]!];
  ticks.forEach((h, i) => {
    const anchor = i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle';
    grid += `<text x="${x(h.t).toFixed(1)}" y="${H - 8}" text-anchor="${anchor}" font-size="11" fill="#6e5a41">${fy(h.y)}</text>`;
  });
  const lines = civs
    .map((c) => {
      const rows = history.filter((h) => h.s[c.id] !== undefined);
      const pts = rows.map((h) => `${x(h.t).toFixed(1)},${y(h.s[c.id]!).toFixed(1)}`);
      if (!pts.length) return '';
      // DEFEAT-SCORE-CHART-EMPTY: every series ends on a visible dot (its final score), and a
      // civ with a single sample still shows up as that dot instead of nothing.
      const end = rows[rows.length - 1]!;
      const dot = `<circle class="eg-chart-end" data-civ="${c.id}" cx="${x(end.t).toFixed(1)}" cy="${y(end.s[c.id]!).toFixed(1)}" r="${c.me ? 4 : 3}" fill="${c.color}"${c.me ? '' : ' opacity="0.85"'}><title>${esc(c.name)} ${end.s[c.id]}</title></circle>`;
      if (pts.length < 2) return dot;
      return `<polyline points="${pts.join(' ')}" fill="none" stroke="${c.color}" stroke-width="${c.me ? 3.5 : 2}" stroke-linejoin="round" stroke-linecap="round"${c.me ? '' : ' opacity="0.85"'}><title>${esc(c.name)}</title></polyline>${dot}`;
    })
    .join('');
  const legend = civs
    .map((c) => `<span${c.me ? ' class="num"' : ''}><i style="background:${c.color}"></i>${esc(c.name)}</span>`)
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Score per civilization over time" data-testid="eg-chart">
    <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="rgba(255,250,235,0.35)"/>${grid}${lines}</svg>
    <div class="eg__legend">${legend}</div>`;
}

/** Wonders of the world as a ledger strip: yours in brass, rivals in their colour, unbuilt dark. */
export function wonderLedgerHtml(
  wonders: { id: string; name: string; ownerCivId: number | null; ownerName: string; ownerColor: string; city: string }[],
  playerCivId: number,
  iconStyle: (id: string) => string
): string {
  const built = wonders.filter((w) => w.ownerCivId !== null).length;
  const mine = wonders.filter((w) => w.ownerCivId === playerCivId).length;
  return `<div class="t-eyebrow">Wonders ${built} / ${wonders.length} built · ${mine} yours</div>
    <div class="eg__ledger" data-testid="eg-ledger">${wonders
      .map((w) => {
        const cls = w.ownerCivId === null ? 'is-unbuilt' : w.ownerCivId === playerCivId ? 'is-mine' : 'is-rival';
        const tip = w.ownerCivId === null ? `${w.name} — not built` : `${w.name} — ${w.ownerName}, ${w.city}`;
        return `<span class="${cls}" style="${iconStyle(w.id)};--ledger-civ:${w.ownerColor}" title="${esc(tip)}" aria-label="${esc(tip)}"></span>`;
      })
      .join('')}</div>`;
}

/** Timeline of milestones (newest last). */
export function timelineHtml(items: { year: number; kind: string; text: string }[]): string {
  if (!items.length) return `<p class="t-caption">No milestones were recorded in this game.</p>`;
  const fy = formatYear;
  return `<ol class="eg__timeline" data-testid="eg-timeline">${items
    .map((m) => `<li class="k-${esc(m.kind)}"><span class="yr">${fy(m.year)}</span>${esc(m.text)}</li>`)
    .join('')}</ol>`;
}
