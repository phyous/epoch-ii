import type { Difficulty } from './types';

/**
 * Data-driven difficulty levers, per the Civ II difficulty table
 * (docs/spec/CIV2_SPEC.md "Difficulty"):
 *
 * | Level     | Content | AI squeeze | Barbarians | Start gold | Turns   |
 * | Chieftain | 6       | 0%         | x0.25      | 50         | 570     |
 * | Warlord   | 5       | 0%         | x0.5       | 0          | 570-520 |
 * | Prince    | 4       | 0%         | x0.75      | 0          | 570-470 |
 * | King      | 3       | 0%         | x1         | 0          | 520-420 |
 * | Emperor   | 2       | 20%        | x1.25      | 0          | 470-420 |
 * | Deity     | 1       | 40%        | x1.5       | 0          | 420     |
 *
 * The AI "squeeze" is Civ II's cheaper production boxes: on Emperor the AI's boxes
 * cost 20% less, on Deity 40% less. Epoch applies it as a shield multiplier
 * (`aiProduction` = 1 / (1 - squeeze)), which finishes the same box in the same
 * number of turns. Up to King the AI builds at the human rate. Research follows
 * Civ II too: the human's advances get dearer with each level (`humanResearch`),
 * so the AI gains a relative discount on the hard levels without extra beakers.
 */
export interface DifficultyProfile {
  /** Display order 0..5 (Chieftain..Deity). */
  level: number;
  /** Citizens born content in the human's cities before unhappiness starts. */
  contentBase: number;
  /** Civ II AI production-box discount (0, 0.2, 0.4). */
  aiCostSqueeze: number;
  /** AI city shield multiplier derived from the squeeze: 1 / (1 - aiCostSqueeze). */
  aiProduction: number;
  /** AI beaker multiplier (1 on every level: Civ II scales the human's cost instead). */
  aiScience: number;
  /** Human research cost multiplier (cheaper on the easy levels). */
  humanResearch: number;
  /** 0..1 — how readily the AI starts wars and presses attacks. */
  aiAggression: number;
  /** Earliest turn an AI will start a war with another civ. */
  aiFirstWarTurn: number;
  /** Extra starting settlers for the human (easier levels). */
  humanExtraSettlers: number;
  /** Extra starting settlers for each AI (harder levels). */
  aiExtraSettlers: number;
  /** Added to the barbarian first-spawn turn (positive = later). */
  barbarianDelay: number;
  /** Multiplies barbarian spawn chance. */
  barbarianChance: number;
  /** Civ II barbarian attack strength factor (x0.25 .. x1.5). */
  barbarianStrength: number;
  /** Starting treasury (Civ II: 50 on Chieftain, else 0). */
  startGold: number;
  /** Food box row (box = (size + 1) × row). */
  foodRow: number;
  /** Civilization Rating multiplier (final score → rating %). */
  ratingMult: number;
  /** Game length in turns on [small, medium, large-or-bigger] maps (Civ II 570..420). */
  turns: [number, number, number];
}

export const DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  chieftain: {
    level: 0,
    contentBase: 6,
    aiCostSqueeze: 0,
    aiProduction: 1,
    aiScience: 1,
    humanResearch: 0.8,
    aiAggression: 0.3,
    aiFirstWarTurn: 140,
    humanExtraSettlers: 0,
    aiExtraSettlers: 0,
    barbarianDelay: 30,
    barbarianChance: 0.6,
    barbarianStrength: 0.25,
    startGold: 50,
    foodRow: 8,
    ratingMult: 0.25,
    turns: [570, 570, 570],
  },
  warlord: {
    level: 1,
    contentBase: 5,
    aiCostSqueeze: 0,
    aiProduction: 1,
    aiScience: 1,
    humanResearch: 0.9,
    aiAggression: 0.5,
    aiFirstWarTurn: 100,
    humanExtraSettlers: 0,
    aiExtraSettlers: 0,
    barbarianDelay: 15,
    barbarianChance: 0.8,
    barbarianStrength: 0.5,
    startGold: 0,
    foodRow: 9,
    ratingMult: 0.5,
    turns: [520, 570, 570],
  },
  prince: {
    level: 2,
    contentBase: 4,
    aiCostSqueeze: 0,
    aiProduction: 1,
    aiScience: 1,
    humanResearch: 1,
    aiAggression: 0.7,
    aiFirstWarTurn: 70,
    humanExtraSettlers: 0,
    aiExtraSettlers: 0,
    barbarianDelay: 0,
    barbarianChance: 1.0,
    barbarianStrength: 0.75,
    startGold: 0,
    foodRow: 10,
    ratingMult: 0.75,
    turns: [470, 520, 570],
  },
  king: {
    level: 3,
    contentBase: 3,
    aiCostSqueeze: 0,
    aiProduction: 1,
    aiScience: 1,
    humanResearch: 1.1,
    aiAggression: 0.9,
    aiFirstWarTurn: 50,
    humanExtraSettlers: 0,
    aiExtraSettlers: 1,
    barbarianDelay: -5,
    barbarianChance: 1.2,
    barbarianStrength: 1,
    startGold: 0,
    foodRow: 11,
    ratingMult: 1,
    turns: [420, 470, 520],
  },
  emperor: {
    level: 4,
    contentBase: 2,
    aiCostSqueeze: 0.2,
    aiProduction: 1.25,
    aiScience: 1,
    humanResearch: 1.2,
    aiAggression: 0.95,
    aiFirstWarTurn: 45,
    humanExtraSettlers: 0,
    aiExtraSettlers: 1,
    barbarianDelay: -8,
    barbarianChance: 1.3,
    barbarianStrength: 1.25,
    startGold: 0,
    foodRow: 12,
    ratingMult: 1.25,
    turns: [420, 420, 470],
  },
  deity: {
    level: 5,
    contentBase: 1,
    aiCostSqueeze: 0.4,
    aiProduction: 1 / 0.6,
    aiScience: 1,
    humanResearch: 1.3,
    aiAggression: 1,
    aiFirstWarTurn: 40,
    humanExtraSettlers: 0,
    aiExtraSettlers: 1,
    barbarianDelay: -10,
    barbarianChance: 1.4,
    barbarianStrength: 1.5,
    startGold: 0,
    foodRow: 13,
    ratingMult: 1.5,
    turns: [420, 420, 420],
  },
};

export const DIFFICULTY_ORDER: Difficulty[] = ['chieftain', 'warlord', 'prince', 'king', 'emperor', 'deity'];

export function difficultyProfile(d: Difficulty | undefined): DifficultyProfile {
  return DIFFICULTY_PROFILES[d ?? 'prince'] ?? DIFFICULTY_PROFILES.prince;
}

// ---------------------------------------------------------------------------
// Calendar (MAP-17 / MAP-18)
// ---------------------------------------------------------------------------

/** A calendar: [until year (exclusive), years per turn] segments ending at 2020 AD. */
export type CalendarSchedule = [number, number][];

/**
 * Civ II calendars by game length (turns from 4000 BC to 2020 AD). The 570-turn
 * calendar is Civ II's default: 20 years/turn to 1000 AD, 10 to 1500, 5 to 1750,
 * 2 to 1850, then 1 to 2020. Shorter games take larger early steps; the late game
 * is the same on every calendar.
 */
export const CALENDARS: Record<number, CalendarSchedule> = {
  570: [[1000, 20], [1500, 10], [1750, 5], [1850, 2], [2020, 1]],
  520: [[-2000, 40], [1000, 20], [1500, 10], [1750, 5], [1850, 2], [2020, 1]],
  470: [[0, 40], [1000, 20], [1500, 10], [1750, 5], [1850, 2], [2020, 1]],
  420: [[0, 50], [1000, 25], [1400, 20], [1500, 10], [1750, 5], [1850, 2], [2020, 1]],
};

export const DEFAULT_CALENDAR_TURNS = 570;

/** Map-size bucket for the game-length table: 0 small-ish, 1 medium, 2 large and up. */
export function mapLengthBucket(area: number): 0 | 1 | 2 {
  if (area < 3000) return 0;
  if (area < 6000) return 1;
  return 2;
}

/** Game length in turns for a difficulty and map area (Civ II 570 Chieftain .. 420 Deity). */
export function gameLengthTurns(d: Difficulty | undefined, area: number): number {
  const t = difficultyProfile(d).turns[mapLengthBucket(area)];
  return CALENDARS[t] ? t : DEFAULT_CALENDAR_TURNS;
}

/** Years added at the end of a turn that starts in `year` on this calendar. */
export function calendarStep(year: number, turns: number = DEFAULT_CALENDAR_TURNS): number {
  const sched = CALENDARS[turns] ?? CALENDARS[DEFAULT_CALENDAR_TURNS]!;
  for (const [until, step] of sched) if (year < until) return step;
  return 1;
}
