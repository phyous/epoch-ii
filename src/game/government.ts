import type { CivState, GovernmentId, GovernmentDef } from './types';
import { techFreeSupportBonus } from './techBonuses';

/** Original-named governments (homage balance, not Civ IP). */
export const GOVERNMENTS: GovernmentDef[] = [
  {
    id: 'autocracy',
    name: 'Autocracy',
    corruption: 1.4,
    production: 1.0,
    science: 0.9,
    unitSupportFree: 0,
    unitSupportPerCity: 1,
    happiness: 0,
    requires: null,
    desc: 'Harsh rule. High corruption; free support is limited.',
  },
  {
    id: 'monarchy',
    name: 'Monarchy',
    corruption: 1.0,
    production: 1.05,
    science: 1.0,
    unitSupportFree: 1,
    unitSupportPerCity: 2,
    happiness: 0,
    requires: 'monarchy',
    desc: 'Stable crown. Moderate corruption and support.',
  },
  {
    id: 'senate',
    name: 'Senate',
    corruption: 0.7,
    production: 1.0,
    science: 1.15,
    unitSupportFree: 0,
    unitSupportPerCity: 1,
    happiness: 1,
    requires: 'the_republic',
    desc: 'Civic debate. Strong science; units cost more support.',
  },
  {
    id: 'commonwealth',
    name: 'Commonwealth',
    corruption: 0.4,
    production: 1.05,
    science: 1.25,
    unitSupportFree: 0,
    unitSupportPerCity: 0,
    happiness: 2,
    requires: 'democracy',
    desc: 'Popular mandate. Best science; cities gain unhappy citizens while at war.',
  },
  {
    id: 'collective',
    name: 'Collective',
    corruption: 0.5,
    production: 1.2,
    science: 1.0,
    unitSupportFree: 2,
    unitSupportPerCity: 3,
    happiness: 0,
    requires: 'communism',
    desc: 'Planned industry. High production and unit support.',
  },
  {
    id: 'creed',
    name: 'Creed',
    corruption: 0.6,
    production: 1.0,
    science: 0.85,
    unitSupportFree: 3,
    unitSupportPerCity: 2,
    happiness: 1,
    requires: 'fundamentalism',
    desc: 'Zealous order. Cheap armies; science suffers.',
  },
];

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

export function freeUnitSupport(civ: CivState, cityCount: number): number {
  const g = getGovernment(civ.government);
  if (civ.anarchyTurns > 0) return 0;
  return (
    g.unitSupportFree +
    g.unitSupportPerCity * cityCount +
    techFreeSupportBonus(civ, cityCount)
  );
}

/**
 * Extra unhappy citizens under Commonwealth while at war (non-barb wars).
 * Real unrest — not attitude-only.
 */
export function commonwealthWarUnrest(civ: CivState, nonBarbWarCount: number): number {
  if (civ.government !== 'commonwealth' || civ.anarchyTurns > 0) return 0;
  if (nonBarbWarCount <= 0) return 0;
  return Math.min(2, nonBarbWarCount); // +1 per war, cap +2
}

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
  if (civ.anarchyTurns > 0) {
    return { corruption: 2.0, production: 0.5, science: 0.5, happiness: -2 };
  }
  const g = getGovernment(civ.government);
  return {
    corruption: g.corruption,
    production: g.production,
    science: g.science,
    happiness: g.happiness,
  };
}
