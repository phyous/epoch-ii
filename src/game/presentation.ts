/**
 * Presentation state the engine keeps for the UI's set pieces (DIRECTION.md §7):
 * the palace (Throne Room successor), historians' reports, advisor popup pacing and
 * which rival wonder starts were already announced. Persisted with the save
 * (`Game.presentation`); old saves hydrate to defaults.
 */
import type { Game } from './game';
import type { CivState } from './types';
import { BUILDINGS, CIVS, TECHS, BARBARIAN_CIV_ID } from './types';
import { ERA_ORDER, eraRank, type EraId } from './techFlavor';

export const PALACE_AREAS = ['throne', 'floor', 'pillars', 'walls', 'windows', 'hangings'] as const;
export type PalaceArea = (typeof PALACE_AREAS)[number];
/** Tier 0 is the humble hall every ruler starts with; 3 is the finest. */
export const PALACE_MAX_TIER = 3;

export const PALACE_AREA_INFO: Record<PalaceArea, { name: string; tiers: [string, string, string, string] }> = {
  throne: { name: 'Throne', tiers: ['Oak stool', 'Carved chair', 'Throne on a dais', 'Golden throne and canopy'] },
  floor: { name: 'Floor', tiers: ['Packed earth', 'Flagstones', 'Chequered marble', 'Mosaic and runner'] },
  pillars: { name: 'Pillars', tiers: ['Timber posts', 'Stone columns', 'Fluted marble', 'Gilded capitals'] },
  walls: { name: 'Walls', tiers: ['Mud brick', 'Dressed stone', 'Painted frieze', 'Gilded panels'] },
  windows: { name: 'Windows', tiers: ['Arrow slits', 'Round arches', 'Twin lancets', 'Rose window'] },
  hangings: { name: 'Hangings', tiers: ['Bare hooks', 'Linen banners', 'Woven tapestries', 'Royal standards'] },
};

export interface PalaceState {
  /** Improvements earned and not yet placed. */
  points: number;
  tiers: Record<PalaceArea, number>;
  /** Milestone keys already rewarded (cities-3, techs-10, wonder-pyramids, era-medieval, peace-1…). */
  granted: string[];
  /** Why each unspent point was earned, oldest first (shown on the reward prompt). */
  reasons: string[];
}

export interface PresentationState {
  palace: PalaceState;
  /** Consecutive turns the player has spent at peace with every civilization. */
  peaceStreak: number;
  /** Last turn counted towards the streak, and peace rewards given so far. */
  peaceTurn: number;
  peaceAwards: number;
  /** Turn of the last historians' report (0 = none yet). */
  historiansTurn: number;
  /** Turn and topic of the last volunteered advisor popup. */
  adviceTurn: number;
  adviceTopics: Record<string, number>;
  adviceOff: boolean;
  /** Rival wonder starts already announced: `${cityId}:${wonderId}`. */
  rivalStarts: string[];
  /** The new-game intro has played. */
  introShown: boolean;
  /** Highest era the player has entered (era cards play once each). */
  era: EraId;
}

export function defaultPresentation(): PresentationState {
  return {
    palace: {
      points: 0,
      tiers: { throne: 0, floor: 0, pillars: 0, walls: 0, windows: 0, hangings: 0 },
      granted: [],
      reasons: [],
    },
    peaceStreak: 0,
    peaceTurn: 0,
    peaceAwards: 0,
    historiansTurn: 0,
    adviceTurn: -99,
    adviceTopics: {},
    adviceOff: false,
    rivalStarts: [],
    introShown: false,
    era: 'ancient',
  };
}

/** Fill any missing or malformed part of `game.presentation` (old saves, fresh games). */
const HYDRATED = new WeakSet<object>();

export function ensurePresentation(game: Game): PresentationState {
  const g = game as unknown as { presentation?: Partial<PresentationState> };
  if (g.presentation && HYDRATED.has(g.presentation)) return g.presentation as PresentationState;
  const d = defaultPresentation();
  const p = (g.presentation && typeof g.presentation === 'object' ? g.presentation : {}) as Partial<PresentationState>;
  const pal = (p.palace && typeof p.palace === 'object' ? p.palace : {}) as Partial<PalaceState>;
  const tiers = { ...d.palace.tiers };
  for (const a of PALACE_AREAS) {
    const v = Number(pal.tiers?.[a]);
    tiers[a] = Number.isFinite(v) ? Math.max(0, Math.min(PALACE_MAX_TIER, Math.floor(v))) : 0;
  }
  const out: PresentationState = {
    palace: {
      points: Math.max(0, Math.floor(Number(pal.points) || 0)),
      tiers,
      granted: Array.isArray(pal.granted) ? pal.granted.filter((s) => typeof s === 'string') : [],
      reasons: Array.isArray(pal.reasons) ? pal.reasons.filter((s) => typeof s === 'string') : [],
    },
    peaceStreak: Math.max(0, Number(p.peaceStreak) || 0),
    peaceTurn: Number(p.peaceTurn) || 0,
    peaceAwards: Math.max(0, Number(p.peaceAwards) || 0),
    historiansTurn: Math.max(0, Number(p.historiansTurn) || 0),
    adviceTurn: Number.isFinite(Number(p.adviceTurn)) ? Number(p.adviceTurn) : d.adviceTurn,
    adviceTopics: p.adviceTopics && typeof p.adviceTopics === 'object' ? { ...p.adviceTopics } : {},
    adviceOff: !!p.adviceOff,
    rivalStarts: Array.isArray(p.rivalStarts) ? p.rivalStarts.slice(-200) : [],
    introShown: p.introShown === undefined ? game.turn > 1 : !!p.introShown,
    era: (ERA_ORDER as readonly string[]).includes(String(p.era)) ? (p.era as EraId) : civEra(game.playerCiv),
  };
  g.presentation = out;
  HYDRATED.add(out);
  return out;
}

/** The latest era among the advances a civ knows. */
export function civEra(civ: CivState | undefined): EraId {
  let best = 0;
  for (const id of civ?.techs ?? []) {
    const t = TECHS.find((x) => x.id === id);
    if (t) best = Math.max(best, eraRank(t.era));
  }
  return ERA_ORDER[best]!;
}

const CITY_STEPS = [3, 6, 10, 15, 20];
const TECH_STEPS = [10, 20, 30, 45, 60, 75];
const PEACE_STEP = 40;

/**
 * Award palace improvements for milestones reached since the last call (call once per
 * player turn). Returns the reasons for points granted now (empty when none).
 */
export function checkPalaceMilestones(game: Game): string[] {
  const p = ensurePresentation(game);
  const pid = game.config.playerCivId;
  const civ = game.civs[pid];
  if (!civ || !civ.alive) return [];
  const got: string[] = [];
  const grant = (key: string, why: string) => {
    if (p.palace.granted.includes(key)) return;
    p.palace.granted.push(key);
    p.palace.points += 1;
    p.palace.reasons.push(why);
    got.push(why);
  };
  const cities = game.cities.filter((c) => c.civId === pid).length;
  for (const n of CITY_STEPS) if (cities >= n) grant(`cities-${n}`, `Your realm has grown to ${n} cities.`);
  const techs = civ.techs.length;
  for (const n of TECH_STEPS) if (techs >= n) grant(`techs-${n}`, `Your scholars have mastered ${n} advances.`);
  for (const b of BUILDINGS) {
    if (!b.wonder) continue;
    const c = game.cities.find((x) => x.civId === pid && x.buildings.includes(b.id));
    if (c) grant(`wonder-${b.id}`, `${b.name} stands in ${c.name}.`);
  }
  const era = civEra(civ);
  for (let i = 1; i <= eraRank(era); i++) {
    const e = ERA_ORDER[i]!;
    grant(`era-${e}`, `Your people have entered the ${e[0]!.toUpperCase()}${e.slice(1)} era.`);
  }
  // Peace: every 40 turns in a row without a war against another civilization.
  const atWar = (civ.atWar ?? []).some((id) => id !== BARBARIAN_CIV_ID && game.civs[id]?.alive && !game.civs[id]?.isBarbarian);
  if (p.peaceTurn !== game.turn) {
    p.peaceTurn = game.turn;
    p.peaceStreak = atWar ? 0 : p.peaceStreak + 1;
    if (p.peaceStreak >= PEACE_STEP) {
      p.peaceStreak = 0;
      p.peaceAwards += 1;
      grant(`peace-${p.peaceAwards}`, `${PEACE_STEP} turns without war have filled the treasury and the hearts of the people.`);
    }
  }
  if (p.palace.reasons.length > 12) p.palace.reasons.splice(0, p.palace.reasons.length - 12);
  return got;
}

/** Spend one improvement on `area`. False when there is no point or the area is complete. */
export function upgradePalace(game: Game, area: PalaceArea): boolean {
  const p = ensurePresentation(game);
  if (p.palace.points <= 0 || !PALACE_AREAS.includes(area)) return false;
  if (p.palace.tiers[area] >= PALACE_MAX_TIER) return false;
  p.palace.tiers[area] += 1;
  p.palace.points -= 1;
  p.palace.reasons.shift();
  return true;
}

export function palaceComplete(p: PresentationState): boolean {
  return PALACE_AREAS.every((a) => p.palace.tiers[a] >= PALACE_MAX_TIER);
}

/* ------------------------------------------------------------------ */
/* Historians' reports                                                 */
/* ------------------------------------------------------------------ */

export const HISTORIANS_EVERY = 50;

export type HistoryMetric = 'wealth' | 'advanced' | 'largest' | 'mightiest' | 'builders' | 'happiest';

export const HISTORY_TOPICS: Record<HistoryMetric, { title: string; unit: string; line: string }> = {
  wealth: { title: 'The Wealthiest Civilizations', unit: 'gold', line: 'measured by the gold in their treasuries' },
  advanced: { title: 'The Most Advanced Civilizations', unit: 'advances', line: 'measured by the advances they have mastered' },
  largest: { title: 'The Largest Civilizations', unit: 'citizens', line: 'measured by the people living in their cities' },
  mightiest: { title: 'The Mightiest Armies', unit: 'strength', line: 'measured by the fighting strength of their forces' },
  // HISTORIANS-BUILDERS-COUNT: a score (wonder 5, improvement 1), not a wonder count.
  builders: { title: 'The Greatest Builders', unit: 'points', line: 'measured by the wonders (5 points each) and city improvements (1 each) they raised' },
  happiest: { title: 'The Happiest Peoples', unit: 'content', line: 'measured by how many of their citizens are content or happy' },
};

const METRIC_ORDER: HistoryMetric[] = ['wealth', 'advanced', 'largest', 'mightiest', 'builders', 'happiest'];

export interface HistoryRow {
  civId: number;
  name: string;
  value: number;
  known: boolean;
  isPlayer: boolean;
  /** TREASURY-UNKNOWN-VS-HISTORIANS: the figure needs an embassy (as in Diplomacy); rank only. */
  hidden?: boolean;
}

export interface HistoriansReport {
  turn: number;
  year: number;
  metric: HistoryMetric;
  rows: HistoryRow[];
}

/** True on the turns a historians' report is due (every 50 turns, once). */
export function historiansDue(game: Game): boolean {
  const p = ensurePresentation(game);
  return game.turn >= HISTORIANS_EVERY && game.turn % HISTORIANS_EVERY === 0 && p.historiansTurn !== game.turn;
}

export function historiansReport(game: Game, metric?: HistoryMetric): HistoriansReport {
  const n = Math.max(1, Math.floor(game.turn / HISTORIANS_EVERY));
  const m = metric ?? METRIC_ORDER[(n - 1) % METRIC_ORDER.length]!;
  const pid = game.config.playerCivId;
  const me = game.civs[pid];
  const rows: HistoryRow[] = [];
  for (const civ of game.civs) {
    if (!civ || !civ.alive || civ.isBarbarian || civ.id === BARBARIAN_CIV_ID || civ.inGame === false) continue;
    const cities = game.cities.filter((c) => c.civId === civ.id);
    if (!cities.length && civ.id !== pid) continue;
    let value = 0;
    switch (m) {
      case 'wealth':
        value = civ.gold;
        break;
      case 'advanced':
        value = civ.techs.length + (civ.futureTechs ?? 0);
        break;
      case 'largest':
        value = cities.reduce((a, c) => a + c.size, 0);
        break;
      case 'mightiest':
        value = game.units
          .filter((u) => u.civId === civ.id)
          .reduce((a, u) => {
            const t = game.getUnitType(u.typeId);
            return a + Math.max(t.attack, t.defense) * (u.veteran ? 1.5 : 1);
          }, 0);
        value = Math.round(value);
        break;
      case 'builders':
        value = cities.reduce((a, c) => a + c.buildings.filter((b) => BUILDINGS.find((x) => x.id === b)?.wonder).length * 5 + c.buildings.length, 0);
        break;
      case 'happiest':
        value = cities.reduce((a, c) => a + Math.max(0, c.size - ((c as { unhappy?: number }).unhappy ?? 0)), 0);
        break;
    }
    rows.push({
      civId: civ.id,
      name: CIVS[civ.id]?.name ?? `Civ ${civ.id}`,
      value,
      known: civ.id === pid || (me?.met ?? []).includes(civ.id),
      isPlayer: civ.id === pid,
      // Civ II keeps a rival's treasury and advances behind an embassy; the historians rank
      // them but do not publish the figure Diplomacy calls "Unknown".
      hidden: civ.id !== pid && (m === 'wealth' || m === 'advanced') && !(me?.embassies ?? []).includes(civ.id),
    });
  }
  rows.sort((a, b) => b.value - a.value || a.civId - b.civId);
  return { turn: game.turn, year: game.year, metric: m, rows };
}

export function markHistoriansShown(game: Game): void {
  ensurePresentation(game).historiansTurn = game.turn;
}
