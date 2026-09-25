import type { City, CivState, Unit } from './types';
import { UNIT_TYPES, CIVS, TECHS, BUILDINGS } from './types';
import type { RNG } from './rng';
import { availableTechs } from './tech';

export type SpyAction =
  | 'investigate'
  | 'steal_tech'
  | 'sabotage'
  | 'incite'
  | 'embassy';

export interface SpyResult {
  success: boolean;
  consumed: boolean;
  message: string;
  stolenTech?: string;
  /** When set, caller must apply ownership via revoltCity (full logging / palace / eliminaton). */
  inciteToCivId?: number;
}

function isSpy(unit: Unit): boolean {
  const ut = UNIT_TYPES.find((u) => u.id === unit.typeId);
  return !!ut?.spy;
}

function agentBonus(unit: Unit): number {
  return unit.typeId === 'agent' ? 0.15 : 0;
}

function counterspyChance(targetCity: City, targetCiv: CivState): number {
  let c = 0.15;
  if (targetCity.buildings.includes('police')) c += 0.2;
  if (targetCiv.government === 'creed' || targetCiv.government === 'collective') c += 0.1;
  if (targetCiv.embassies.includes(targetCity.civId)) c += 0.05;
  return Math.min(0.55, c);
}

export function spyActionsAvailable(unit: Unit, city: City): SpyAction[] {
  if (!isSpy(unit)) return [];
  if (city.civId === unit.civId) return [];
  const acts: SpyAction[] = ['investigate', 'steal_tech', 'sabotage', 'incite', 'embassy'];
  return acts;
}

export function performSpyAction(
  unit: Unit,
  city: City,
  action: SpyAction,
  actor: CivState,
  target: CivState,
  rng: RNG,
  goldCostIncite: number
): SpyResult {
  if (!isSpy(unit)) {
    return { success: false, consumed: false, message: 'Not an espionage unit.' };
  }
  if (city.civId === unit.civId) {
    return { success: false, consumed: false, message: 'Cannot spy on own city.' };
  }

  const counter = counterspyChance(city, target);
  if (rng.chance(counter)) {
    return {
      success: false,
      consumed: true,
      message: `Counterspies caught our ${UNIT_TYPES.find((u) => u.id === unit.typeId)!.name} in ${city.name}!`,
    };
  }

  const bonus = agentBonus(unit) + unit.veteran * 0.05;

  switch (action) {
    case 'investigate': {
      // Readable names, never raw ids (A4 CSC-24).
      const nameOf = (id: string) => UNIT_TYPES.find((u) => u.id === id)?.name ?? BUILDINGS.find((b) => b.id === id)?.name ?? id.replace(/_/g, ' ');
      const prod = city.production ? nameOf(city.production) : 'nothing';
      const blds = city.buildings.map(nameOf).join(', ') || 'none';
      return {
        success: true,
        consumed: false,
        message: `Report on ${city.name}: size ${city.size}, building ${prod}, improvements: ${blds}. Treasury about ${target.gold} gold.`,
      };
    }
    case 'embassy': {
      if (actor.embassies.includes(target.id)) {
        return { success: false, consumed: false, message: 'Embassy already established.' };
      }
      if (rng.chance(0.75 + bonus)) {
        actor.embassies.push(target.id);
        target.embassies.push(actor.id);
        return {
          success: true,
          consumed: false,
          message: `Embassy established with ${CIVS[target.id]!.name}.`,
        };
      }
      return {
        success: false,
        consumed: true,
        message: 'Embassy attempt failed; envoy lost.',
      };
    }
    case 'steal_tech': {
      const theirs = target.techs.filter((t) => !actor.techs.includes(t));
      if (!theirs.length) {
        return { success: false, consumed: false, message: 'No unknown technologies to steal.' };
      }
      if (rng.chance(0.4 + bonus)) {
        const tech = rng.pick(theirs);
        actor.techs.push(tech);
        const name = TECHS.find((t) => t.id === tech)?.name ?? tech;
        return {
          success: true,
          consumed: rng.chance(0.35),
          message: `Stole ${name} from ${CIVS[target.id]!.name}!`,
          stolenTech: tech,
        };
      }
      return {
        success: false,
        consumed: true,
        message: 'Tech theft failed; agent compromised.',
      };
    }
    case 'sabotage': {
      if (rng.chance(0.5 + bonus)) {
        city.shields = Math.floor(city.shields * 0.25);
        if (city.production && rng.chance(0.3)) {
          city.production = null;
        }
        return {
          success: true,
          consumed: rng.chance(0.4),
          message: `Sabotaged production in ${city.name}!`,
        };
      }
      return {
        success: false,
        consumed: true,
        message: 'Sabotage failed.',
      };
    }
    case 'incite': {
      // Civ II: Democracy (Commonwealth) cities cannot be incited to revolt.
      if (target.government === 'commonwealth' && target.anarchyTurns <= 0) {
        return {
          success: false,
          consumed: false,
          message: `${city.name} is a Commonwealth city: its citizens cannot be bribed to revolt.`,
        };
      }
      if (actor.gold < goldCostIncite) {
        return {
          success: false,
          consumed: false,
          message: `Need ${goldCostIncite} gold to incite revolt.`,
        };
      }
      const chance = Math.min(0.7, 0.25 + bonus + (city.unhappy > city.happy ? 0.2 : 0));
      if (rng.chance(chance)) {
        actor.gold -= goldCostIncite;
        // Ownership transfer happens in Game.revoltCity so palace / elimination / logs run.
        return {
          success: true,
          consumed: true,
          message: `${city.name} revolted and joined ${CIVS[actor.id]!.name}!`,
          inciteToCivId: actor.id,
        };
      }
      actor.gold -= Math.floor(goldCostIncite / 2);
      return {
        success: false,
        consumed: true,
        message: 'Incite revolt failed; bribes wasted.',
      };
    }
  }
}

export function inciteCost(city: City, target: CivState): number {
  return Math.max(50, city.size * 40 + target.gold * 0.05);
}

export function autoPickResearchTowardMilitary(civ: CivState): void {
  const military = [
    'bronze_working',
    'iron_working',
    'gunpowder',
    'metallurgy',
    'conscription',
    'leadership',
    'automobile',
    'flight',
    'combustion',
  ];
  // availableTechs excludes civ.researching — keep an in-progress military target
  if (
    civ.researching &&
    military.includes(civ.researching) &&
    !civ.techs.includes(civ.researching)
  ) {
    return;
  }
  const avail = availableTechs(civ);
  const pick = avail.find((t) => military.includes(t.id)) ?? avail[0];
  if (pick) civ.researching = pick.id;
}
