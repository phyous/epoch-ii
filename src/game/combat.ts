import type { Unit, City, Tile } from './types';
import { UNIT_TYPES, TERRAIN_YIELD, BUILDINGS } from './types';
import type { RNG } from './rng';

export interface CombatResult {
  attackerWins: boolean;
  attackerDied: boolean;
  defenderDied: boolean;
  log: string;
}

export function resolveCombat(
  attacker: Unit,
  defender: Unit,
  tile: Tile,
  city: City | undefined,
  rng: RNG
): CombatResult {
  const at = UNIT_TYPES.find((u) => u.id === attacker.typeId)!;
  const dt = UNIT_TYPES.find((u) => u.id === defender.typeId)!;

  let attack = at.attack * (attacker.hp / attacker.maxHp);
  let defense = dt.defense * (defender.hp / defender.maxHp);

  // Terrain bonus
  defense *= TERRAIN_YIELD[tile.terrain].defense;

  // Fortify bonus
  if (defender.fortified) {
    defense *= 1 + 0.25 * Math.min(defender.fortifyTurns, 2);
  }

  // City defense
  if (city) {
    defense *= 1.5;
    if (city.buildings.includes('walls')) defense *= 2;
  }

  // Fortress
  if (tile.improvement === 'fortress') defense *= 1.5;

  attack = Math.max(0.1, attack);
  defense = Math.max(0.1, defense);

  const total = attack + defense;
  const chance = attack / total;
  const attackerWins = rng.next() < chance;

  const atName = at.name;
  const defName = dt.name;

  if (attackerWins) {
    defender.hp -= Math.max(1, Math.ceil(defender.maxHp * 0.5));
    attacker.hp -= Math.max(0, Math.floor(attacker.maxHp * 0.15));
    if (defender.hp <= 0) {
      return {
        attackerWins: true,
        attackerDied: attacker.hp <= 0,
        defenderDied: true,
        log: `${atName} defeated ${defName}!`,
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

export function cityDefenseBonus(city: City): number {
  let b = 1.5;
  if (city.buildings.includes('walls')) b *= 2;
  return b;
}

export function buildingName(id: string): string {
  return BUILDINGS.find((b) => b.id === id)?.name ?? id;
}
