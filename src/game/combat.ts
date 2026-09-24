import type { Unit, City, Tile } from './types';
import { UNIT_TYPES, TERRAIN_YIELD, BUILDINGS } from './types';
import type { RNG } from './rng';

/** Structured ATK→DEF readout for the brief combat panel (UI). */
export interface CombatFeedbackData {
  attackerName: string;
  defenderName: string;
  /** Effective attack strength used in the roll (1 decimal). */
  attack: number;
  /** Effective defense strength used in the roll (1 decimal). */
  defense: number;
  damageToDefender: number;
  damageToAttacker: number;
}

export interface CombatResult {
  attackerWins: boolean;
  attackerDied: boolean;
  defenderDied: boolean;
  log: string;
  veteranGained?: boolean;
  feedback: CombatFeedbackData;
}

const VET_BONUS = [1, 1.25, 1.5, 1.75];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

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

  // SETTLER-COMBAT-DEF-INFLATED: terrain / city / fortify / fortress bonuses are for
  // combat units only. Civilians (Settler), trade, and spy units keep listed DEF so
  // combat UI matches the unit card and they cannot tank Warrior attacks on hills.
  const combatDefender =
    dt.role === 'military' || dt.role === 'naval' || dt.role === 'air';
  if (combatDefender) {
    defense *= TERRAIN_YIELD[tile.terrain].defense;

    if (defender.fortified) {
      defense *= 1 + 0.25 * Math.min(defender.fortifyTurns, 2);
    }

    if (city) {
      defense *= 1.5;
      if (city.buildings.includes('walls')) defense *= 2;
    }

    if (tile.improvement === 'fortress') defense *= 1.5;
  }

  attack = Math.max(0.1, attack);
  defense = Math.max(0.1, defense);

  const total = attack + defense;
  const chance = attack / total;
  const attackerWins = rng.next() < chance;

  const atName = `${at.name}${attacker.veteran ? '*' : ''}`;
  const defName = `${dt.name}${defender.veteran ? '*' : ''}`;
  const baseFb = {
    attackerName: atName,
    defenderName: defName,
    attack: round1(attack),
    defense: round1(defense),
  };

  if (attackerWins) {
    const dmgDef = Math.max(1, Math.ceil(defender.maxHp * 0.5));
    const dmgAtk = Math.max(0, Math.floor(attacker.maxHp * 0.15));
    defender.hp -= dmgDef;
    attacker.hp -= dmgAtk;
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
        feedback: { ...baseFb, damageToDefender: dmgDef, damageToAttacker: dmgAtk },
      };
    }
    return {
      attackerWins: true,
      attackerDied: attacker.hp <= 0,
      defenderDied: false,
      log: `${atName} wounded ${defName}.`,
      feedback: { ...baseFb, damageToDefender: dmgDef, damageToAttacker: dmgAtk },
    };
  } else {
    const dmgAtk = Math.max(1, Math.ceil(attacker.maxHp * 0.5));
    const dmgDef = Math.max(0, Math.floor(defender.maxHp * 0.1));
    attacker.hp -= dmgAtk;
    defender.hp -= dmgDef;
    if (attacker.hp <= 0) {
      if (defender.veteran < 3 && rng.chance(0.4)) {
        defender.veteran = (defender.veteran + 1) as 0 | 1 | 2 | 3;
      }
      return {
        attackerWins: false,
        attackerDied: true,
        defenderDied: defender.hp <= 0,
        log: `${defName} repelled ${atName}!`,
        feedback: { ...baseFb, damageToDefender: dmgDef, damageToAttacker: dmgAtk },
      };
    }
    return {
      attackerWins: false,
      attackerDied: false,
      defenderDied: false,
      log: `${defName} held against ${atName}.`,
      feedback: { ...baseFb, damageToDefender: dmgDef, damageToAttacker: dmgAtk },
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
  const baseFb = {
    attackerName: at.name,
    defenderName: dt.name,
    attack: round1(power),
    defense: round1(resist),
  };
  if (hit) {
    const dmgDef = Math.max(2, Math.ceil(defender.maxHp * 0.35));
    defender.hp -= dmgDef;
    if (defender.hp <= 0) {
      return {
        attackerWins: true,
        attackerDied: false,
        defenderDied: true,
        log: `${at.name} bombed and destroyed ${dt.name}!`,
        feedback: { ...baseFb, damageToDefender: dmgDef, damageToAttacker: 0 },
      };
    }
    return {
      attackerWins: true,
      attackerDied: false,
      defenderDied: false,
      log: `${at.name} bombed ${dt.name}.`,
      feedback: { ...baseFb, damageToDefender: dmgDef, damageToAttacker: 0 },
    };
  }
  // AA chance vs fighters/bombers
  if (rng.chance(0.15)) {
    const dmgAtk = Math.max(1, Math.ceil(attacker.maxHp * 0.25));
    attacker.hp -= dmgAtk;
    return {
      attackerWins: false,
      attackerDied: attacker.hp <= 0,
      defenderDied: false,
      log: `${dt.name} anti-air damaged ${at.name}.`,
      feedback: { ...baseFb, damageToDefender: 0, damageToAttacker: dmgAtk },
    };
  }
  return {
    attackerWins: false,
    attackerDied: false,
    defenderDied: false,
    log: `${at.name} bombardment missed.`,
    feedback: { ...baseFb, damageToDefender: 0, damageToAttacker: 0 },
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
