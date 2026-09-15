import type { Unit, City, Tile } from './types';
import { UNIT_TYPES, TERRAIN_YIELD, BUILDINGS } from './types';
import type { RNG } from './rng';

export interface CombatResult {
  attackerWins: boolean;
  attackerDied: boolean;
  defenderDied: boolean;
  log: string;
  veteranGained?: boolean;
}

const VET_BONUS = [1, 1.25, 1.5, 1.75];

export function resolveCombat(
  attacker: Unit,
  defender: Unit,
  tile: Tile,
  city: City | undefined,
  rng: RNG,
  atkBonus = 0,
  defBonus = 0
): CombatResult {
  const at = UNIT_TYPES.find((u) => u.id === attacker.typeId)!;
  const dt = UNIT_TYPES.find((u) => u.id === defender.typeId)!;

  let attack =
    (at.attack + atkBonus) *
    (attacker.hp / attacker.maxHp) *
    (VET_BONUS[attacker.veteran] ?? 1);
  let defense =
    (dt.defense + defBonus) *
    (defender.hp / defender.maxHp) *
    (VET_BONUS[defender.veteran] ?? 1);

  // Domain modifiers
  if (at.domain === 'air' && dt.domain !== 'air') {
    attack *= 1.1;
  }
  if (at.domain === 'sea' && dt.domain === 'land' && !city) {
    attack *= 0.75;
  }

  defense *= TERRAIN_YIELD[tile.terrain].defense;

  if (defender.fortified) {
    defense *= 1 + 0.25 * Math.min(defender.fortifyTurns, 2);
  }

  if (city) {
    defense *= 1.5;
    if (city.buildings.includes('walls')) defense *= 2;
  }

  if (tile.improvement === 'fortress') defense *= 1.5;

  attack = Math.max(0.1, attack);
  defense = Math.max(0.1, defense);

  const total = attack + defense;
  const chance = attack / total;
  const attackerWins = rng.next() < chance;

  const atName = `${at.name}${attacker.veteran ? '*' : ''}`;
  const defName = `${dt.name}${defender.veteran ? '*' : ''}`;

  if (attackerWins) {
    defender.hp -= Math.max(1, Math.ceil(defender.maxHp * 0.5));
    attacker.hp -= Math.max(0, Math.floor(attacker.maxHp * 0.15));
    let veteranGained = false;
    if (defender.hp <= 0) {
      if (attacker.veteran < 3 && rng.chance(0.55)) {
        attacker.veteran = (attacker.veteran + 1) as 0 | 1 | 2 | 3;
        veteranGained = true;
      }
      return {
        attackerWins: true,
        attackerDied: attacker.hp <= 0,
        defenderDied: true,
        log: `${atName} defeated ${defName}!${veteranGained ? ' (promoted)' : ''}`,
        veteranGained,
      };
    }
    return {
      attackerWins: true,
      attackerDied: attacker.hp <= 0,
      defenderDied: false,
      log: `${atName} wounded ${defName}.`,
    };
  } else {
    attacker.hp -= Math.max(1, Math.ceil(attacker.maxHp * 0.5));
    defender.hp -= Math.max(0, Math.floor(defender.maxHp * 0.1));
    if (attacker.hp <= 0) {
      if (defender.veteran < 3 && rng.chance(0.4)) {
        defender.veteran = (defender.veteran + 1) as 0 | 1 | 2 | 3;
      }
      return {
        attackerWins: false,
        attackerDied: true,
        defenderDied: defender.hp <= 0,
        log: `${defName} repelled ${atName}!`,
      };
    }
    return {
      attackerWins: false,
      attackerDied: false,
      defenderDied: false,
      log: `${defName} held against ${atName}.`,
    };
  }
}

/** Air bombardment vs tile — damages units without capturing. */
export function resolveBombard(
  attacker: Unit,
  defender: Unit,
  rng: RNG
): CombatResult {
  const at = UNIT_TYPES.find((u) => u.id === attacker.typeId)!;
  const dt = UNIT_TYPES.find((u) => u.id === defender.typeId)!;
  const power = at.attack * (VET_BONUS[attacker.veteran] ?? 1);
  const resist = dt.defense * (VET_BONUS[defender.veteran] ?? 1);
  const hit = rng.next() < power / (power + resist);
  if (hit) {
    defender.hp -= Math.max(2, Math.ceil(defender.maxHp * 0.35));
    if (defender.hp <= 0) {
      return {
        attackerWins: true,
        attackerDied: false,
        defenderDied: true,
        log: `${at.name} bombed and destroyed ${dt.name}!`,
      };
    }
    return {
      attackerWins: true,
      attackerDied: false,
      defenderDied: false,
      log: `${at.name} bombed ${dt.name}.`,
    };
  }
  // AA chance vs fighters/bombers
  if (rng.chance(0.15)) {
    attacker.hp -= Math.max(1, Math.ceil(attacker.maxHp * 0.25));
    return {
      attackerWins: false,
      attackerDied: attacker.hp <= 0,
      defenderDied: false,
      log: `${dt.name} anti-air damaged ${at.name}.`,
    };
  }
  return {
    attackerWins: false,
    attackerDied: false,
    defenderDied: false,
    log: `${at.name} bombardment missed.`,
  };
}

export function cityDefenseBonus(city: City): number {
  let b = 1.5;
  if (city.buildings.includes('walls')) b *= 2;
  return b;
}

export function buildingName(id: string): string {
  return BUILDINGS.find((b) => b.id === id)?.name ?? id;
}
