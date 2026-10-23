import type { CivState, GovernmentId, GovernmentDef } from './types';
import { isOedoYear } from './types';
import { plural } from './plural';

/**
 * Original-named governments with Civ II semantics (homage balance, not Civ IP).
 * The engine reads these fields directly — tweak here, not in economy/game code.
 *
 *  autocracy    ≈ Despotism   — tile penalty (lifted while celebrating), high distance corruption, martial law
 *  monarchy     ≈ Monarchy    — moderate corruption, martial law, 3 free units/city
 *  senate       ≈ Republic    — +1 trade on trade tiles, unrest from units abroad beyond the first,
 *                               settlers eat 2, collapses after 3 turns of disorder
 *  commonwealth ≈ Democracy   — +1 trade, no corruption, 2 unrest per unit abroad, 100% rates,
 *                               immune to incite, collapses after 2 turns of civil disorder
 *  collective   ≈ Communism   — flat corruption (no distance), strong martial law, no empire-size unrest
 *  creed        ≈ Fundamentalism — no unhappy citizens, tithes, −50% science, 10 free units, Fanatics
 */
export const GOVERNMENTS: GovernmentDef[] = [
  {
    id: 'autocracy',
    name: 'Despotism',
    corruption: 1.4,
    production: 1.0,
    science: 1.0,
    unitSupportFree: 0,
    unitSupportPerCity: 3,
    happiness: 0,
    requires: null,
    desc:
      'One ruler, one law. −1 on any tile yield above 2 unless the city celebrates; corruption and waste climb fast with distance. Up to 3 units per city keep order (martial law) and 3 units per city are free.',
    rulerTitle: 'Emperor',
    celebrationLiftsPenalty: true,
    corruptionBase: 0.05,
    corruptionPerTile: 0.05,
    corruptionCap: 0.7,
    wasteBase: 0.02,
    wastePerTile: 0.02,
    wasteCap: 0.3,
    tilePenalty: true,
    tradeBonus: false,
    settlerFood: 1,
    martialLawMax: 3,
    martialLawEach: 1,
    unhappyPerAggressor: 0,
    empireBase: 5,
    empireStep: 5,
    celebrationTrade: false,
    raptureGrow: false,
  },
  {
    id: 'monarchy',
    name: 'Monarchy',
    corruption: 1.0,
    production: 1.0,
    science: 1.0,
    unitSupportFree: 0,
    unitSupportPerCity: 3,
    happiness: 0,
    requires: 'monarchy',
    desc:
      'Stable crown. No tile penalty; moderate corruption. Martial law (3 units), 3 free units per city. Celebrating cities gain +1 trade on trade tiles.',
    rulerTitle: 'King',
    corruptionBase: 0.05,
    corruptionPerTile: 0.035,
    corruptionCap: 0.55,
    wasteBase: 0.01,
    wastePerTile: 0.015,
    wasteCap: 0.2,
    tilePenalty: false,
    tradeBonus: false,
    settlerFood: 1,
    martialLawMax: 3,
    martialLawEach: 1,
    unhappyPerAggressor: 0,
    empireBase: 7,
    empireStep: 7,
    celebrationTrade: true,
    raptureGrow: false,
  },
  {
    id: 'senate',
    name: 'The Republic',
    corruption: 0.7,
    production: 1.0,
    science: 1.0,
    unitSupportFree: 0,
    unitSupportPerCity: 0,
    happiness: 0,
    requires: 'the_republic',
    desc:
      'Civic debate. +1 trade on every tile that already yields trade; every unit costs a shield and Settlers eat 2 food. Each aggressive unit abroad beyond the first makes 1 citizen unhappy. Celebrating cities grow +1 each turn. Three turns of civil disorder topple the government.',
    rulerTitle: 'Consul',
    corruptionBase: 0.02,
    corruptionPerTile: 0.025,
    corruptionCap: 0.45,
    wasteBase: 0.01,
    wastePerTile: 0.01,
    wasteCap: 0.15,
    firstAggressorFree: true,
    collapsesOnDisorder: true,
    collapseTurns: 3,
    tilePenalty: false,
    tradeBonus: true,
    settlerFood: 2,
    martialLawMax: 0,
    martialLawEach: 0,
    unhappyPerAggressor: 1,
    empireBase: 9,
    empireStep: 9,
    celebrationTrade: false,
    raptureGrow: true,
  },
  {
    id: 'commonwealth',
    name: 'Democracy',
    corruption: 0.3,
    production: 1.0,
    science: 1.0,
    unitSupportFree: 0,
    unitSupportPerCity: 0,
    happiness: 0,
    requires: 'democracy',
    desc:
      'Popular mandate. +1 trade on trade tiles, no corruption or waste, rates up to 100%, and spies cannot incite its cities. Each aggressive unit abroad makes 2 citizens unhappy; a Courthouse makes 1 citizen happy. Two turns of civil disorder topple the government. Celebrating cities grow +1 each turn.',
    rulerTitle: 'President',
    corruptionBase: 0,
    corruptionPerTile: 0,
    corruptionCap: 0,
    tilePenalty: false,
    tradeBonus: true,
    settlerFood: 2,
    martialLawMax: 0,
    martialLawEach: 0,
    unhappyPerAggressor: 2,
    empireBase: 11,
    empireStep: 11,
    celebrationTrade: false,
    raptureGrow: true,
    collapsesOnDisorder: true,
    collapseTurns: 2,
  },
  {
    id: 'collective',
    name: 'Communism',
    corruption: 0.5,
    production: 1.0,
    science: 1.0,
    unitSupportFree: 0,
    unitSupportPerCity: 3,
    happiness: 0,
    requires: 'communism',
    desc:
      'Planned state. Corruption is a flat 15% that ignores distance. Strong martial law (3 units × 2 unhappy), 3 free units per city, no unrest from empire size; Settlers eat 2 food; Cathedrals calm one less. Celebrating cities gain +1 trade on trade tiles.',
    rulerTitle: 'Premier',
    corruptionBase: 0.15,
    corruptionPerTile: 0,
    corruptionCap: 0.15,
    wasteBase: 0.03,
    wastePerTile: 0,
    wasteCap: 0.03,
    tilePenalty: false,
    tradeBonus: false,
    settlerFood: 2,
    martialLawMax: 3,
    martialLawEach: 2,
    unhappyPerAggressor: 0,
    empireBase: 99,
    empireStep: 99,
    noEmpireUnhappy: true,
    celebrationTrade: true,
    raptureGrow: false,
  },
  {
    id: 'creed',
    name: 'Fundamentalism',
    corruption: 0.6,
    production: 1.0,
    science: 0.5,
    unitSupportFree: 0,
    unitSupportPerCity: 10,
    happiness: 0,
    requires: 'fundamentalism',
    desc:
      'Zealous order. No citizen is ever unhappy and temples/colosseums/cathedrals pay tithes in gold instead of upkeep, but science is halved. 10 free units per city; Fanatics cost nothing; Settlers eat 2 food. Celebrating cities gain +1 trade on trade tiles.',
    rulerTitle: 'High Priest',
    corruptionBase: 0.05,
    corruptionPerTile: 0.02,
    corruptionCap: 0.35,
    wasteBase: 0.02,
    wastePerTile: 0.01,
    wasteCap: 0.15,
    tilePenalty: false,
    tradeBonus: false,
    settlerFood: 2,
    martialLawMax: 0,
    martialLawEach: 0,
    unhappyPerAggressor: 0,
    empireBase: 99,
    empireStep: 99,
    noUnhappy: true,
    noEmpireUnhappy: true,
    freeGovUnits: true,
    tithes: true,
    celebrationTrade: true,
    raptureGrow: false,
  },
];

/** Interim rules during a revolution (Civ II Anarchy). */
export const ANARCHY: GovernmentDef = {
  id: 'autocracy',
  name: 'Anarchy',
  corruption: 2.0,
  production: 1.0,
  science: 0,
  unitSupportFree: 0,
  unitSupportPerCity: 3,
  happiness: 0,
  requires: null,
  desc: 'Chaos between governments: no taxes, no science and no building upkeep; all trade becomes luxuries. Tile penalty, heavy corruption, no celebrations.',
  rulerTitle: 'Mr.',
  corruptionBase: 0.1,
  corruptionPerTile: 0.05,
  corruptionCap: 0.8,
  wasteBase: 0.05,
  wastePerTile: 0.03,
  wasteCap: 0.5,
  tilePenalty: true,
  tradeBonus: false,
  settlerFood: 1,
  martialLawMax: 3,
  martialLawEach: 1,
  unhappyPerAggressor: 0,
  empireBase: 5,
  empireStep: 5,
  celebrationTrade: false,
  raptureGrow: false,
};

/** Effective rules for a civ right now (anarchy overrides the nominal government). */
export function activeGovernment(civ: CivState): GovernmentDef {
  if (civ.anarchyTurns > 0) return ANARCHY;
  return getGovernment(civ.government);
}

export function getGovernment(id: GovernmentId): GovernmentDef {
  return GOVERNMENTS.find((g) => g.id === id) ?? GOVERNMENTS[0]!;
}

/** Player-facing gov name — during anarchy never show interim/outgoing civics (e.g. Autocracy). */
export function governmentLabel(civ: CivState): string {
  if (civ.anarchyTurns > 0) return 'Anarchy';
  return getGovernment(civ.government).name;
}

export function availableGovernments(civ: CivState): GovernmentDef[] {
  return GOVERNMENTS.filter(
    (g) => g.requires === null || civ.techs.includes(g.requires)
  );
}

export function canAdopt(civ: CivState, id: GovernmentId): boolean {
  if (civ.anarchyTurns > 0) return false;
  return availableGovernments(civ).some((g) => g.id === id);
}

/**
 * Per-civ wonder lookup registered by the Game (Hall of Free Assembly = Civ II Statue
 * of Liberty lets the owner pick any government, with a single turn of anarchy).
 */
const civWonderHooks = new WeakMap<CivState, (wonderId: string) => boolean>();
export function registerCivWonderHook(civ: CivState, has: (wonderId: string) => boolean): void {
  civWonderHooks.set(civ, has);
}
export function civHasWonderHook(civ: CivState, wonderId: string): boolean {
  return civWonderHooks.get(civ)?.(wonderId) ?? false;
}

/** Governments this civ may pick in a revolution (all of them with the Hall of Free Assembly). */
export function selectableGovernments(civ: CivState): GovernmentDef[] {
  return civHasWonderHook(civ, 'liberty') ? GOVERNMENTS : availableGovernments(civ);
}

/**
 * PLAY83: how many turns a revolution started during `turn` really shows Anarchy.
 * MAP-20 (Civ II): a real revolution ends at the end of the first Oedo year (every 4th
 * turn) on or after `turn`, so it lasts 1-4 turns; the new government arrives the turn
 * after. The Hall of Free Assembly (Statue of Liberty) makes it a flat 1 turn.
 */
export function revolutionAnarchyTurns(turn: number, liberty = false): number {
  if (liberty) return 1;
  for (let n = 1; n <= 4; n++) if (isOedoYear(turn + n - 1)) return n;
  return 4;
}

/** Start a revolution: anarchy for a few turns (1 with the Hall of Free Assembly), then new gov. */
export function startRevolution(civ: CivState, next: GovernmentId, turn?: number): string {
  const liberty = civHasWonderHook(civ, 'liberty');
  if (!liberty && !canAdopt(civ, next) && next !== civ.government) {
    const avail = availableGovernments(civ);
    if (!avail.some((g) => g.id === next)) {
      return 'That government is not available yet.';
    }
  }
  if (civ.government === next && civ.anarchyTurns === 0) {
    return 'Already under that government.';
  }
  civ.pendingGovernment = next;
  // With the turn known, the countdown is the real length (the Oedo-year rule decides it).
  civ.anarchyTurns = liberty ? 1 : turn !== undefined ? revolutionAnarchyTurns(turn) : 3;
  // MAP-20: a real revolution (not the Statue of Liberty's) ends on an Oedo year.
  civ.anarchyOedo = !liberty;
  civ.government = 'autocracy'; // interim chaos modeled as autocracy penalties
  const name = getGovernment(next).name;
  civ.anarchyLength = civ.anarchyTurns;
  // ANARCHY-MSGS-SAME-TURN (b194): say when the new government arrives, so a one-turn
  // anarchy (start and end in the same report) reads as one turn, not a glitch.
  const n = civ.anarchyTurns;
  const when = n === 1 ? 'one turn of anarchy, it takes effect next turn' : `${n} turns of anarchy`;
  const oedo = !liberty && turn !== undefined ? ', ending on the next Oedo year' : '';
  return `Revolution! Anarchy begins — ${name} after ${when}${oedo}.`;
}

export function tickAnarchy(civ: CivState, turn?: number): string | null {
  if (civ.anarchyTurns <= 0) return null;
  civ.anarchyTurns -= 1;
  // MAP-20 (Civ II): anarchy lasts 1-4 turns and ends on the first Oedo year after
  // at least one turn of chaos.
  if (civ.anarchyOedo && turn !== undefined) {
    if (isOedoYear(turn)) civ.anarchyTurns = 0;
    else if (civ.anarchyTurns <= 0) civ.anarchyTurns = 1;
  }
  if (civ.anarchyTurns <= 0) civ.anarchyOedo = undefined;
  if (civ.anarchyTurns <= 0 && civ.pendingGovernment) {
    civ.government = civ.pendingGovernment;
    const name = getGovernment(civ.government).name;
    civ.pendingGovernment = null;
    const len = civ.anarchyLength;
    civ.anarchyLength = undefined;
    return len ? `Order restored after ${plural(len, 'turn')} of anarchy: now under ${name}.` : `Order restored: now under ${name}.`;
  }
  return civ.anarchyOedo && turn !== undefined
    ? `Anarchy continues until the next Oedo year (${4 - (turn % 4)} turn${4 - (turn % 4) === 1 ? '' : 's'}).`
    : `Anarchy continues (${plural(civ.anarchyTurns, 'turn')} left).`;
}

/**
 * Max science / tax / luxury rate in tenths (Civ II): Anarchy 6 (all trade goes to
 * luxuries), Autocracy 6, Monarchy 7, Collective 8, Senate 8, Commonwealth 10, Creed 8.
 */
export const MAX_RATE: Record<GovernmentId, number> = {
  autocracy: 6,
  monarchy: 7,
  collective: 8,
  senate: 8,
  commonwealth: 10,
  creed: 8,
};

export function maxRate(civ: CivState): number {
  if (civ.anarchyTurns > 0) return 6;
  return MAX_RATE[civ.government] ?? 6;
}

/** Units a single city supports without paying shields (per-city Civ II support). */
export function freeUnitsPerCity(civ: CivState): number {
  return activeGovernment(civ).unitSupportPerCity;
}

/** Female forms of the government titles (GEN-17). */
const FEMALE_TITLE: Record<string, string> = {
  Emperor: 'Empress',
  King: 'Queen',
  'High Priest': 'High Priestess',
  'Mr.': 'Ms.',
  Kaiser: 'Kaiserin',
  Czar: 'Czarina',
  Khan: 'Khatun',
  Shogun: 'Shogun',
  Pharaoh: 'Pharaoh',
  Chancellor: 'Chancellor',
};

/**
 * Civ-specific titles (GEN-28, Civ II @LEADERS): civ id → government id → male title.
 * Japanese Monarchy "Shogun", Egyptian Pharaohs, Russian Czars, German Kaisers and
 * Chancellors, Mongol Khans.
 */
const CIV_TITLES: Record<number, Partial<Record<string, string>>> = {
  1: { autocracy: 'Pharaoh', monarchy: 'Pharaoh' },
  9: { monarchy: 'Kaiser', commonwealth: 'Chancellor' },
  11: { monarchy: 'Shogun' },
  12: { autocracy: 'Khan', monarchy: 'Khan' },
  14: { monarchy: 'Czar' },
};

/** Default leader gender of a civ (its stock leader is its female one). */
let femaleDefault: (civId: number) => boolean = () => false;
/** Wired by types-aware callers (game.ts) so this module stays free of CIVS. */
export function setFemaleDefault(fn: (civId: number) => boolean): void {
  femaleDefault = fn;
}

/**
 * Ruler title for dialogs ("King Caesar") and celebrations ("We Love the King Day"):
 * by government, gender (GEN-17), civ (GEN-28) and the player's own titles (GEN-19).
 */
export function rulerTitle(civ: CivState): string {
  const gov = activeGovernment(civ);
  // Anarchy reuses Despotism's id; titles key it as 'anarchy'.
  const key = civ.anarchyTurns > 0 ? 'anarchy' : gov.id;
  const custom = civ.customTitles?.[key]?.trim();
  if (custom) return custom;
  const male = CIV_TITLES[civ.id]?.[key] ?? gov.rulerTitle;
  const female = civ.leaderFemale ?? femaleDefault(civ.id);
  return female ? FEMALE_TITLE[male] ?? male : male;
}

/** Civ II celebration name: "We Love the King Day", "We Love the President Day", … */
export function celebrationName(civ: CivState): string {
  return `We Love the ${rulerTitle(civ)} Day`;
}

/** Legacy civ-wide free support (kept for callers/UI). */
export function freeUnitSupport(civ: CivState, cityCount: number): number {
  return freeUnitsPerCity(civ) * cityCount;
}

/**
 * Legacy per-war weariness (Epoch-only, removed for Civ II parity): Civ II has no unrest
 * for merely being at war — only aggressive units abroad (cityMoodContext). Always 0;
 * kept so old callers keep compiling.
 */
export function commonwealthWarUnrest(_civ: CivState, _nonBarbWarCount: number): number {
  return 0;
}

export const warWeariness = commonwealthWarUnrest;

/**
 * Gold paid per remaining shield when hurrying production.
 * Collective is cheapest; Senate/Commonwealth pay a civic premium.
 * Anarchy callers should block rush entirely (not use this).
 */
export function hurryGoldPerShield(civ: CivState): number {
  if (civ.anarchyTurns > 0) return 99;
  switch (civ.government) {
    case 'collective':
      return 1;
    case 'autocracy':
    case 'monarchy':
    case 'creed':
      return 2;
    case 'senate':
    case 'commonwealth':
      return 3;
    default:
      return 2;
  }
}

export function govModifiers(civ: CivState): {
  corruption: number;
  production: number;
  science: number;
  happiness: number;
} {
  const g = activeGovernment(civ);
  return {
    corruption: g.corruption,
    production: g.production,
    science: g.science,
    happiness: g.happiness,
  };
}

/** Share of a city's shields lost to waste (0..1) before courthouse/palace (Civ II). */
export function wasteRate(civ: CivState, capitalDist: number, isCapital: boolean): number {
  if (isCapital) return 0;
  const g = activeGovernment(civ);
  const d = Number.isFinite(capitalDist) ? capitalDist : 12;
  return Math.min(g.wasteCap ?? 0, (g.wasteBase ?? 0) + (g.wastePerTile ?? 0) * d);
}

/** Share of a city's trade lost to corruption (0..1) before courthouse/palace. */
export function corruptionRate(civ: CivState, capitalDist: number, isCapital: boolean): number {
  if (isCapital) return 0;
  const g = activeGovernment(civ);
  const d = Number.isFinite(capitalDist) ? capitalDist : 12;
  return Math.min(g.corruptionCap, g.corruptionBase + g.corruptionPerTile * d);
}
