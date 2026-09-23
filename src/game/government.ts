import type { CivState, GovernmentId, GovernmentDef } from './types';
import { techFreeSupportBonus } from './techBonuses';

/**
 * Original-named governments with Civ II semantics (homage balance, not Civ IP).
 * The engine reads these fields directly — tweak here, not in economy/game code.
 *
 *  autocracy    ≈ Despotism   — tile penalty, high distance corruption, martial law
 *  monarchy     ≈ Monarchy    — moderate corruption, martial law, 3 free units/city
 *  senate       ≈ Republic    — +1 trade on trade tiles, unit unrest abroad, settlers eat 2
 *  commonwealth ≈ Democracy   — +1 trade, low flat corruption, 2 unrest per unit abroad,
 *                               collapses after 2 turns of civil disorder
 *  collective   ≈ Communism   — flat corruption (no distance), strong martial law
 *  creed        ≈ Fundamentalism — no unhappy citizens, tithes, −50% science
 */
export const GOVERNMENTS: GovernmentDef[] = [
  {
    id: 'autocracy',
    name: 'Autocracy',
    corruption: 1.4,
    production: 1.0,
    science: 1.0,
    unitSupportFree: 0,
    unitSupportPerCity: 3,
    happiness: 0,
    requires: null,
    desc:
      'One ruler, one law. −1 on any tile yield above 2 unless the city celebrates; corruption climbs fast with distance. Up to 3 units per city keep order (martial law) and 3 units per city are free.',
    corruptionBase: 0.05,
    corruptionPerTile: 0.05,
    corruptionCap: 0.7,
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
    corruptionBase: 0.05,
    corruptionPerTile: 0.035,
    corruptionCap: 0.55,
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
    name: 'Senate',
    corruption: 0.7,
    production: 1.0,
    science: 1.0,
    unitSupportFree: 0,
    unitSupportPerCity: 0,
    happiness: 0,
    requires: 'the_republic',
    desc:
      'Civic debate. +1 trade on every tile that already yields trade; every unit costs a shield and Settlers eat 2 food. Each aggressive unit abroad makes 1 citizen unhappy; war breeds weariness. Celebrating cities grow +1 each turn.',
    corruptionBase: 0.02,
    corruptionPerTile: 0.025,
    corruptionCap: 0.45,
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
    name: 'Commonwealth',
    corruption: 0.3,
    production: 1.0,
    science: 1.0,
    unitSupportFree: 0,
    unitSupportPerCity: 0,
    happiness: 0,
    requires: 'democracy',
    desc:
      'Popular mandate. +1 trade on trade tiles and a small flat corruption that ignores distance. Each aggressive unit abroad makes 2 citizens unhappy; wars stir unrest. Two turns of civil disorder topple the government. Celebrating cities grow +1 each turn.',
    corruptionBase: 0.05,
    corruptionPerTile: 0,
    corruptionCap: 0.05,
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
  },
  {
    id: 'collective',
    name: 'Collective',
    corruption: 0.5,
    production: 1.0,
    science: 1.0,
    unitSupportFree: 0,
    unitSupportPerCity: 3,
    happiness: 0,
    requires: 'communism',
    desc:
      'Planned state. Corruption is a flat 15% that ignores distance. Strong martial law (3 units × 2 unhappy), 3 free units per city; celebrating cities gain +1 trade on trade tiles.',
    corruptionBase: 0.15,
    corruptionPerTile: 0,
    corruptionCap: 0.15,
    tilePenalty: false,
    tradeBonus: false,
    settlerFood: 1,
    martialLawMax: 3,
    martialLawEach: 2,
    unhappyPerAggressor: 0,
    empireBase: 14,
    empireStep: 14,
    celebrationTrade: true,
    raptureGrow: false,
  },
  {
    id: 'creed',
    name: 'Creed',
    corruption: 0.6,
    production: 1.0,
    science: 0.5,
    unitSupportFree: 0,
    unitSupportPerCity: 6,
    happiness: 0,
    requires: 'fundamentalism',
    desc:
      'Zealous order. No citizen is ever unhappy and temples/colosseums/cathedrals pay tithes in gold, but science is halved. 6 free units per city.',
    corruptionBase: 0.05,
    corruptionPerTile: 0.02,
    corruptionCap: 0.35,
    tilePenalty: false,
    tradeBonus: false,
    settlerFood: 1,
    martialLawMax: 0,
    martialLawEach: 0,
    unhappyPerAggressor: 0,
    empireBase: 99,
    empireStep: 99,
    noUnhappy: true,
    tithes: true,
    celebrationTrade: false,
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
  desc: 'Chaos between governments: no science, tile penalty, heavy corruption.',
  corruptionBase: 0.1,
  corruptionPerTile: 0.05,
  corruptionCap: 0.8,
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

/** Start a revolution: anarchy for a few turns, then new gov. */
export function startRevolution(civ: CivState, next: GovernmentId): string {
  if (!canAdopt(civ, next) && next !== civ.government) {
    const avail = availableGovernments(civ);
    if (!avail.some((g) => g.id === next)) {
      return 'That government is not available yet.';
    }
  }
  if (civ.government === next && civ.anarchyTurns === 0) {
    return 'Already under that government.';
  }
  civ.pendingGovernment = next;
  civ.anarchyTurns = 3;
  civ.government = 'autocracy'; // interim chaos modeled as autocracy penalties
  const name = getGovernment(next).name;
  return `Revolution! Anarchy begins — ${name} in ${civ.anarchyTurns} turns.`;
}

export function tickAnarchy(civ: CivState): string | null {
  if (civ.anarchyTurns <= 0) return null;
  civ.anarchyTurns -= 1;
  if (civ.anarchyTurns <= 0 && civ.pendingGovernment) {
    civ.government = civ.pendingGovernment;
    const name = getGovernment(civ.government).name;
    civ.pendingGovernment = null;
    return `Order restored: now under ${name}.`;
  }
  return `Anarchy continues (${civ.anarchyTurns} turns left).`;
}

/**
 * Max science / tax / luxury rate in tenths (Civ II): Anarchy 6 (science forced to 0),
 * Autocracy 6, Monarchy 7, Collective 8, Senate 8, Commonwealth 9, Creed 8.
 */
export const MAX_RATE: Record<GovernmentId, number> = {
  autocracy: 6,
  monarchy: 7,
  collective: 8,
  senate: 8,
  commonwealth: 9,
  creed: 8,
};

export function maxRate(civ: CivState): number {
  if (civ.anarchyTurns > 0) return 6;
  return MAX_RATE[civ.government] ?? 6;
}

/** Units a single city supports without paying shields (per-city Civ II support). */
export function freeUnitsPerCity(civ: CivState): number {
  return activeGovernment(civ).unitSupportPerCity + techFreeSupportBonus(civ, 1);
}

/** Legacy civ-wide free support (kept for callers/UI). */
export function freeUnitSupport(civ: CivState, cityCount: number): number {
  return freeUnitsPerCity(civ) * cityCount;
}

/**
 * War weariness: extra unhappy citizens per city while at war with living
 * non-barbarian civs. Senate +1 (any war); Commonwealth +1 per war (cap 2).
 * Name kept for existing callers.
 */
export function commonwealthWarUnrest(civ: CivState, nonBarbWarCount: number): number {
  if (civ.anarchyTurns > 0 || nonBarbWarCount <= 0) return 0;
  if (civ.government === 'commonwealth') return Math.min(2, nonBarbWarCount);
  if (civ.government === 'senate') return 1;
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

/** Share of a city's trade lost to corruption (0..1) before courthouse/palace. */
export function corruptionRate(civ: CivState, capitalDist: number, isCapital: boolean): number {
  if (isCapital) return 0;
  const g = activeGovernment(civ);
  const d = Number.isFinite(capitalDist) ? capitalDist : 12;
  return Math.min(g.corruptionCap, g.corruptionBase + g.corruptionPerTile * d);
}
