import type { Unit, City, Tile, UnitType } from './types';
import { UNIT_TYPES, TERRAIN_YIELD, BUILDINGS } from './types';
import type { RNG } from './rng';

/**
 * Civ II-style combat.
 *
 * Strength: attack/defense factors are multiplied by veteran, terrain, fortification
 * and building modifiers (see `combatStrengths`). The fight is then a series of rounds:
 * each round the attacker wins with p = A / (A + D); the loser of the round loses
 * HP equal to the winner's firepower (units have 10/20/30/40 HP, so ~10+ rounds). The first unit to reach 0 HP dies, so every fight is to the death
 * and damaged winners keep their wounds.
 */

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
  /** The winning attacker was promoted to veteran. */
  veteranGained?: boolean;
  /** The winning defender was promoted to veteran. */
  defenderPromoted?: boolean;
  feedback: CombatFeedbackData;
}

/**
 * COMBAT-PROMOTED-AMBIGUOUS / PROMOTED-ENGINEERS-PLURAL: the clause that says which unit was
 * promoted — the winner — e.g. "the Artillery is now a veteran", "your Engineers is now a
 * veteran". One unit is promoted even when its type name looks plural (Engineers, Alpine
 * Troops, Fanatics). `owner` is the word before the name ("the", "your"). Stack losses
 * ("2 units lost") use was/were separately, not this clause.
 */
export function promotedClause(unitName: string, owner = 'the'): string {
  const name = String(unitName ?? '').replace(/\*+$/, '').trim();
  return `${owner} ${name} is now a veteran`;
}

/**
 * HP lost by the loser of one combat round, per point of firepower (Civ II: a
 * 10-HP unit survives ten firepower-1 hits, so fights last many rounds and
 * winners usually come out wounded).
 */
export const ROUND_DAMAGE = 1;

/** Civ II has a single veteran level: +50% attack and defence. */
export const VET_BONUS = [1, 1.5];

/** Strength multiplier for a veteran level (legacy saves may hold 2/3: treated as veteran). */
export function vetMult(level: number): number {
  return level > 0 ? VET_BONUS[1]! : 1;
}

/** Terrain / structure multipliers (Civ II values). */
export const FORTIFY_BONUS = 1.5;
export const FORTRESS_BONUS = 2;
/** River overlay: Civ II +50% defence (TER-03). */
export const RIVER_BONUS = 1.5;
export const WALLS_BONUS = 3;
/** Civ II hill city: +50% defence against land attack on top of the hills terrain bonus (TER-15). */
export const HILL_CITY_BONUS = 1.5;
export const COASTAL_BONUS = 2;
export const SAM_BONUS = 2;
export const ANTI_MOUNTED_BONUS = 2;

/**
 * World-state hooks the pure combat math needs (wonders). Registered by the live
 * Game in installRules(); absent in isolated tests (no wonder effects then).
 */
export interface CombatRules {
  /** Defender's city counts as walled against this attacker (Rampart of Ages). */
  virtualWalls?(city: City, attacker: Unit): boolean;
  /** Extra defense multiplier and its note (Rampart ×2 vs barbarians). */
  defenseMult?(attacker: Unit, defender: Unit): { mult: number; note: string } | null;
  /** Attack multiplier and its note (Civ II barbarian strength by difficulty). */
  attackMult?(attacker: Unit): { mult: number; note: string } | null;
  /** The winner of a fight is promoted outright (Sun Tzu for land units). */
  promoteAlways?(winner: Unit): boolean;
  /** Simplified combat option (Civ II): one comparison, as if every unit had 1 HP and FP 1. */
  simplified?(): boolean;
}

let combatRules: CombatRules | null = null;

export function registerCombatRules(rules: CombatRules | null): void {
  combatRules = rules;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function typeOf(id: string): UnitType {
  return UNIT_TYPES.find((u) => u.id === id) ?? UNIT_TYPES[0]!;
}

/** Full-health HP for a unit type (defaults to 10). */
export function unitTypeHp(typeId: string): number {
  return typeOf(typeId).hp ?? 10;
}

export function unitFirepower(typeId: string): number {
  return typeOf(typeId).firepower ?? 1;
}

/** Terrain defense multiplier for a land defender on this tile (incl. river overlay). */
export function terrainDefense(tile: Tile): number {
  let m = TERRAIN_YIELD[tile.terrain]?.defense ?? 1;
  if (tile.river && tile.terrain !== 'river') m *= RIVER_BONUS;
  return m;
}

export interface CombatStrengths {
  attack: number;
  defense: number;
  attackerFirepower: number;
  defenderFirepower: number;
  /** Human-readable modifiers applied to the defense (for tooltips/odds tables). */
  notes: string[];
  /** Human-readable modifiers applied to the attack (partial move, barbarian strength). */
  attackerNotes?: string[];
}

/**
 * Effective attack/defense strengths and firepower for one engagement.
 * `city` must be the defender's own city on `tile` (if any).
 */
export function combatStrengths(
  attacker: Unit,
  defender: Unit,
  tile: Tile,
  city: City | undefined,
  atkBonus = 0,
  defBonus = 0
): CombatStrengths {
  const at = typeOf(attacker.typeId);
  const dt = typeOf(defender.typeId);
  const notes: string[] = [];

  let attack = Math.max(0, at.attack + atkBonus) * vetMult(attacker.veteran);
  let defense = Math.max(0, dt.defense + defBonus) * vetMult(defender.veteran);
  const atkNotes: string[] = [];
  // Civ II: a unit with less than one full move point attacks at that fraction of its
  // strength (1/3 MP left = 1/3 attack). Aircraft pay for range, not for the strike.
  if (at.domain !== 'air' && attacker.movesLeft > 0 && attacker.movesLeft < 1 - 1e-6) {
    attack *= attacker.movesLeft;
    atkNotes.push(`partial move ×${round1(attacker.movesLeft)}`);
  }
  const atkExtra = combatRules?.attackMult?.(attacker);
  if (atkExtra && atkExtra.mult !== 1) {
    attack *= atkExtra.mult;
    atkNotes.push(atkExtra.note);
  }
  let atkFp = at.firepower ?? 1;
  let defFp = dt.firepower ?? 1;

  // SETTLER-COMBAT-DEF-INFLATED (main #54): terrain / fortify / fortress / walls bonuses
  // apply only to combat units; civilians, trade and spy units keep their listed DEF.
  const combatDefender = dt.role === 'military' || dt.role === 'naval' || dt.role === 'air';

  if (dt.domain === 'land' && combatDefender) {
    const terr = terrainDefense(tile);
    if (terr !== 1) {
      defense *= terr;
      notes.push(`terrain ×${round1(terr)}`);
    }
    const inFortress = tile.improvement === 'fortress' && !city;
    if (inFortress && at.domain !== 'air') {
      defense *= FORTRESS_BONUS;
      notes.push(`fortress ×${FORTRESS_BONUS}`);
    } else if (city || defender.fortified) {
      defense *= FORTIFY_BONUS;
      notes.push(`fortified ×${FORTIFY_BONUS}`);
    }
    if (dt.antiMounted && at.mounted) {
      defense *= ANTI_MOUNTED_BONUS;
      notes.push(`vs mounted ×${ANTI_MOUNTED_BONUS}`);
    }
  }

  if (city && combatDefender) {
    const b = city.buildings;
    const walled = b.includes('walls') || !!combatRules?.virtualWalls?.(city, attacker);
    if (at.domain === 'land' && dt.domain === 'land' && tile.terrain === 'hills') {
      defense *= HILL_CITY_BONUS;
      notes.push(`hill city ×${HILL_CITY_BONUS}`);
    }
    if (at.domain === 'land' && walled) {
      if (at.ignoreWalls) {
        notes.push('walls ignored');
      } else {
        defense *= WALLS_BONUS;
        notes.push(`walls ×${WALLS_BONUS}`);
      }
    }
    if (at.domain === 'sea' && b.includes('coastal_defense')) {
      defense *= COASTAL_BONUS;
      notes.push(`coastal battery ×${COASTAL_BONUS}`);
    }
    if (at.domain === 'air' && b.includes('sam_battery')) {
      defense *= SAM_BONUS;
      notes.push(`flak ×${SAM_BONUS}`);
    }
    // SDI Defense (Civ II): doubles defence against missiles.
    if (at.missile && b.includes('sdi')) {
      defense *= 2;
      notes.push('SDI ×2');
    }
  }

  if (at.domain === 'air' && dt.antiAir) {
    defense *= dt.antiAir;
    notes.push(`anti-air ×${dt.antiAir}`);
  }
  const extra = combatRules?.defenseMult?.(attacker, defender);
  if (extra && extra.mult !== 1) {
    defense *= extra.mult;
    notes.push(extra.note);
  }

  // Civ II air duels: a Fighter catches a Helicopter at FP 1 and half defence;
  // Fighters defend at ×2 against Bombers.
  if (at.interceptor && dt.hpDrain) {
    defense *= 0.5;
    defFp = 1;
    notes.push('helicopter vs fighter ×0.5');
  }
  if (dt.interceptor && at.bombard) {
    defense *= 2;
    notes.push('fighter vs bomber ×2');
  }

  // Shore bombardment: ships firing on land targets fight at firepower 1 on both sides.
  if (at.domain === 'sea' && dt.domain === 'land') {
    atkFp = 1;
    defFp = 1;
    notes.push('shore bombardment (FP 1)');
  }
  // Ships caught in port by land/air attack: defender firepower 1, attacker doubled.
  if (dt.domain === 'sea' && city && at.domain !== 'sea') {
    atkFp *= 2;
    defFp = 1;
    notes.push('ship in port');
  }

  return {
    attack: Math.max(0.1, attack),
    defense: Math.max(0.1, defense),
    attackerFirepower: Math.max(1, atkFp),
    defenderFirepower: Math.max(1, defFp),
    notes,
    attackerNotes: atkNotes,
  };
}

/**
 * Exact outcome distribution of one fight, by dynamic programming over HP states.
 * Each round the attacker wins with `p`; the loser of the round loses the winner's
 * `firepower × ROUND_DAMAGE` HP. The fight ends when either side reaches 0 HP.
 *
 * - `win`: P(attacker wins).
 * - `defLeft[h]`: P(attacker loses AND the defender survives with h HP).
 * - `atkLeft[h]`: P(attacker wins with h HP left).
 */
export interface FightDistribution {
  win: number;
  defLeft: Float64Array;
  atkLeft: Float64Array;
}

export function fightDistribution(
  p: number,
  attackerHp: number,
  defenderHp: number,
  atkFp: number,
  defFp: number
): FightDistribution {
  const aHp = Math.max(1, Math.round(attackerHp));
  const dHp = Math.max(1, Math.round(defenderHp));
  const hitDef = Math.max(1, atkFp * ROUND_DAMAGE);
  const hitAtk = Math.max(1, defFp * ROUND_DAMAGE);
  const need = Math.ceil(dHp / hitDef); // rounds the attacker must win
  const can = Math.ceil(aHp / hitAtk); // rounds the attacker may lose (the can-th kills it)
  const q = 1 - p;
  const defLeft = new Float64Array(dHp + 1);
  const atkLeft = new Float64Array(aHp + 1);
  // row[j] = P(state: attacker has lost i rounds, defender has lost j rounds), both alive.
  let row = new Float64Array(need);
  row[0] = 1;
  let win = 0;
  for (let i = 0; i < can; i++) {
    const next = new Float64Array(need);
    // Sweep j upward: mass at (i, j) flows to (i, j+1) with p and (i+1, j) with q.
    for (let j = 0; j < need; j++) {
      const m = row[j]!;
      if (m === 0) continue;
      if (j + 1 >= need) {
        const pm = m * p;
        win += pm;
        const h = Math.max(0, aHp - i * hitAtk);
        atkLeft[h] = atkLeft[h]! + pm;
      } else {
        row[j + 1] = row[j + 1]! + m * p;
      }
      if (i + 1 >= can) {
        const h = Math.max(0, dHp - j * hitDef);
        defLeft[h] = defLeft[h]! + m * q;
      } else {
        next[j] = next[j]! + m * q;
      }
    }
    row = next;
  }
  return { win: Math.min(1, Math.max(0, win)), defLeft, atkLeft };
}

/** Small memo for the win chance (AI loops query the same matchups many times a turn). */
const winMemo = new Map<string, number>();

/**
 * Exact probability that the attacker wins given the strengths and HP pools
 * (DP over HP states; see fightDistribution).
 */
export function roundsWinChance(
  attack: number,
  defense: number,
  attackerHp: number,
  defenderHp: number,
  atkFp: number,
  defFp: number
): number {
  const p = attack / (attack + defense);
  if (combatRules?.simplified?.()) return p;
  const key = `${p}|${attackerHp}|${defenderHp}|${atkFp}|${defFp}`;
  const hit = winMemo.get(key);
  if (hit !== undefined) return hit;
  const w = fightDistribution(p, attackerHp, defenderHp, atkFp, defFp).win;
  if (winMemo.size > 20000) winMemo.clear();
  winMemo.set(key, w);
  return w;
}

/**
 * Chance that `n` identical attackers (fresh copies of `attacker`), striking one after
 * another, kill `defender` — each loss still wears the defender down (Civ II attrition).
 * Ignores promotions and a second defender stepping in.
 */
export function stackKillChance(
  attacker: Unit,
  defender: Unit,
  tile: Tile,
  city: City | undefined,
  n: number,
  atkBonus = 0,
  defBonus = 0
): number {
  const s = combatStrengths(attacker, defender, tile, city, atkBonus, defBonus);
  const p = s.attack / (s.attack + s.defense);
  // dist[h] = P(defender alive with h HP after k attacks)
  let dist = new Float64Array(defender.maxHp + 1);
  dist[Math.max(1, Math.min(defender.maxHp, defender.hp))] = 1;
  let killed = 0;
  for (let k = 0; k < n; k++) {
    const next = new Float64Array(dist.length);
    let any = false;
    for (let h = 1; h < dist.length; h++) {
      const m = dist[h]!;
      if (m < 1e-9) continue;
      any = true;
      const f = fightDistribution(p, attacker.hp, h, s.attackerFirepower, s.defenderFirepower);
      killed += m * f.win;
      for (let r = 1; r < f.defLeft.length; r++) {
        const v = f.defLeft[r]!;
        if (v) next[r] = next[r]! + m * v;
      }
    }
    if (!any) break;
    dist = next;
  }
  return Math.min(1, killed);
}

/** Win chance for a concrete attacker/defender pairing (odds tools, AI, tooltips). */
export function attackWinChance(
  attacker: Unit,
  defender: Unit,
  tile: Tile,
  city: City | undefined,
  atkBonus = 0,
  defBonus = 0
): number {
  const s = combatStrengths(attacker, defender, tile, city, atkBonus, defBonus);
  return roundsWinChance(
    s.attack,
    s.defense,
    attacker.hp,
    defender.hp,
    s.attackerFirepower,
    s.defenderFirepower
  );
}

/** Civ II: the winner of a fight becomes a veteran 50% of the time (one level only). */
export const PROMOTE_CHANCE = 0.5;

/**
 * A unit spent by its own attack (Cruise and Nuclear Missiles: `missile`, "one-shot").
 * MISSILE-PROMOTED-ON-SUICIDE: such a winner is consumed, so it never rolls for promotion.
 */
export function consumedOnAttack(u: Unit): boolean {
  return !!typeOf(u.typeId)?.missile;
}

function maybePromote(u: Unit, rng: RNG): boolean {
  if (u.veteran >= 1) return false;
  if (consumedOnAttack(u)) return false;
  if (combatRules?.promoteAlways?.(u) || rng.chance(PROMOTE_CHANCE)) {
    u.veteran = 1;
    return true;
  }
  return false;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function resolveCombat(
  attacker: Unit,
  defender: Unit,
  tile: Tile,
  city: City | undefined,
  rng: RNG,
  atkBonus = 0,
  defBonus = 0
): CombatResult {
  const at = typeOf(attacker.typeId);
  const dt = typeOf(defender.typeId);
  const s = combatStrengths(attacker, defender, tile, city, atkBonus, defBonus);
  const p = s.attack / (s.attack + s.defense);
  const atkHp0 = attacker.hp;
  const defHp0 = defender.hp;
  const hitDef = s.attackerFirepower * ROUND_DAMAGE;
  const hitAtk = s.defenderFirepower * ROUND_DAMAGE;

  if (combatRules?.simplified?.()) {
    // Simplified combat: a single comparison decides the fight; the winner keeps its HP.
    if (rng.next() < p) defender.hp = 0;
    else attacker.hp = 0;
  }
  // Safety cap on rounds (HP pools are ≤ 40 at firepower ≥ 1, so this never binds).
  for (let i = 0; i < 400 && attacker.hp > 0 && defender.hp > 0; i++) {
    if (rng.next() < p) defender.hp -= hitDef;
    else attacker.hp -= hitAtk;
  }
  attacker.hp = Math.max(0, attacker.hp);
  defender.hp = Math.max(0, defender.hp);

  const atName = `${attacker.veteran ? 'veteran ' : ''}${at.name}`;
  const defName = `${defender.veteran ? 'veteran ' : ''}${dt.name}`;
  const feedback: CombatFeedbackData = {
    attackerName: atName,
    defenderName: defName,
    attack: round1(s.attack),
    defense: round1(s.defense),
    damageToDefender: defHp0 - defender.hp,
    damageToAttacker: atkHp0 - attacker.hp,
  };

  if (defender.hp <= 0) {
    const veteranGained = maybePromote(attacker, rng);
    return {
      attackerWins: true,
      attackerDied: false,
      defenderDied: true,
      log: `${atName} defeated ${defName}!${veteranGained ? ` ${cap(promotedClause(at.name))}.` : ''}`,
      veteranGained,
      feedback,
    };
  }
  const defPromoted = maybePromote(defender, rng);
  return {
    attackerWins: false,
    attackerDied: true,
    defenderDied: false,
    log: `${defName} repelled ${atName}!${defPromoted ? ` ${cap(promotedClause(dt.name))}.` : ''}`,
    defenderPromoted: defPromoted,
    feedback,
  };
}

/** Air bombardment vs tile — damages units without capturing. */
export function resolveBombard(
  attacker: Unit,
  defender: Unit,
  rng: RNG,
  city?: City
): CombatResult {
  const at = typeOf(attacker.typeId);
  const dt = typeOf(defender.typeId);
  const flak = !!city?.buildings.includes('sam_battery');
  const power = at.attack * vetMult(attacker.veteran);
  let resist = dt.defense * vetMult(defender.veteran);
  if (flak) resist *= SAM_BONUS;
  if (dt.antiAir) resist *= dt.antiAir;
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
  // Anti-air return fire (stronger with a Flak Battery)
  if (rng.chance(flak ? 0.35 : 0.15)) {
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

/** Defense multiplier a city grants its land garrison vs land attack (fortified × walls). */
export function cityDefenseBonus(city: City): number {
  let b = FORTIFY_BONUS;
  if (city.buildings.includes('walls')) b *= WALLS_BONUS;
  return b;
}

/**
 * Pick the defender Civ II would use: the unit with the best effective defense
 * against this attacker, weighted by remaining HP and firepower.
 */
export function pickDefender(
  attacker: Unit,
  candidates: Unit[],
  tile: Tile,
  city: City | undefined,
  defBonusOf: (u: Unit) => number = () => 0
): Unit | undefined {
  let best: Unit | undefined;
  let bestKey: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const d of candidates) {
    const s = combatStrengths(attacker, d, tile, city, 0, defBonusOf(d));
    const role = typeOf(d.typeId).role;
    // Civ II rating: defence × HP × firepower. Ties go to combat units (a Settler never
    // shields a Spearman), then to the higher defence factor.
    const key: [number, number, number] = [
      s.defense * d.hp * s.defenderFirepower,
      role === 'military' || role === 'naval' || role === 'air' ? 1 : 0,
      s.defense,
    ];
    const better =
      key[0] > bestKey[0] + 1e-9 ||
      (Math.abs(key[0] - bestKey[0]) <= 1e-9 && (key[1] > bestKey[1] || (key[1] === bestKey[1] && key[2] > bestKey[2])));
    if (better) {
      bestKey = key;
      best = d;
    }
  }
  return best;
}

export function buildingName(id: string): string {
  return BUILDINGS.find((b) => b.id === id)?.name ?? id;
}

// ——— UI helper (additive): labelled modifiers for the odds card ———

export interface CombatModifier {
  /** Short label, e.g. "Walls", "Hills", "Veteran". */
  label: string;
  /** Multiplier (×) or flat bonus (+) applied to the strength. */
  value: string;
}

export interface CombatModifiersResult {
  attack: number;
  defense: number;
  baseAttack: number;
  baseDefense: number;
  attackerFirepower: number;
  defenderFirepower: number;
  attackerHp: number;
  attackerMaxHp: number;
  defenderHp: number;
  defenderMaxHp: number;
  attackerMods: CombatModifier[];
  defenderMods: CombatModifier[];
  /** Tactical advice when one modifier dominates (e.g. walls). */
  hint: string;
}

/**
 * Why an attack has the odds it has: the same strengths `combatStrengths` uses,
 * split into labelled attacker/defender modifiers (walls ×3, hills ×1.5, fortified,
 * veteran, vs mounted…) plus HP and firepower for both sides.
 */
export function combatModifiers(
  attacker: Unit,
  defender: Unit,
  tile: Tile,
  city?: City,
  atkBonus = 0,
  defBonus = 0
): CombatModifiersResult {
  const at = typeOf(attacker.typeId);
  const dt = typeOf(defender.typeId);
  const s = combatStrengths(attacker, defender, tile, city, atkBonus, defBonus);
  const vetName = 'Veteran';
  const attackerMods: CombatModifier[] = [];
  const defenderMods: CombatModifier[] = [];
  if (atkBonus) attackerMods.push({ label: 'Advances', value: `${atkBonus > 0 ? '+' : ''}${atkBonus}` });
  if (attacker.veteran > 0) attackerMods.push({ label: vetName, value: `×${vetMult(attacker.veteran)}` });
  for (const n of s.attackerNotes ?? []) {
    const m = /^(.*?)\s*×\s*([\d.]+)$/.exec(n);
    attackerMods.push(m ? { label: m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1), value: `×${m[2]}` } : { label: n, value: '' });
  }
  if (defBonus) defenderMods.push({ label: 'Advances', value: `${defBonus > 0 ? '+' : ''}${defBonus}` });
  if (defender.veteran > 0) defenderMods.push({ label: vetName, value: `×${vetMult(defender.veteran)}` });
  const terrainName = tile.terrain.charAt(0).toUpperCase() + tile.terrain.slice(1);
  for (const n of s.notes) {
    const m = /^(.*?)\s*×\s*([\d.]+)$/.exec(n);
    if (n.startsWith('terrain ×')) {
      const base = TERRAIN_YIELD[tile.terrain]?.defense ?? 1;
      if (base !== 1) defenderMods.push({ label: terrainName, value: `×${round1(base)}` });
      if (tile.river && tile.terrain !== 'river') defenderMods.push({ label: 'River', value: `×${RIVER_BONUS}` });
    } else if (n === 'ship in port') {
      attackerMods.push({ label: 'Ship in port', value: 'FP ×2' });
    } else if (n.startsWith('shore bombardment')) {
      attackerMods.push({ label: 'Shore bombardment', value: 'FP 1' });
    } else if (n === 'walls ignored') {
      attackerMods.push({ label: 'Ignores walls', value: '' });
    } else if (m) {
      const label = m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1);
      defenderMods.push({ label, value: `×${m[2]}` });
    } else {
      defenderMods.push({ label: n.charAt(0).toUpperCase() + n.slice(1), value: '' });
    }
  }
  let hint = '';
  if (s.notes.some((n) => n.startsWith('walls ×'))) {
    const breakers = UNIT_TYPES.filter((u) => u.ignoreWalls).map((u) => u.name);
    hint = `Walls triple the defense${breakers.length ? ` — ${breakers.join(' / ')} ignore${breakers.length === 1 ? 's' : ''} them` : ''}; high-attack siege units help.`;
  } else if (s.notes.some((n) => n.startsWith('vs mounted'))) {
    hint = `${dt.name} doubles its defense against mounted units — attack with foot or siege units.`;
  } else if (s.notes.some((n) => n.startsWith('fortress'))) {
    hint = 'A fortress doubles the defense; bombard it or starve it of support.';
  }
  return {
    attack: round1(s.attack),
    defense: round1(s.defense),
    baseAttack: at.attack,
    baseDefense: dt.defense,
    attackerFirepower: s.attackerFirepower,
    defenderFirepower: s.defenderFirepower,
    attackerHp: attacker.hp,
    attackerMaxHp: attacker.maxHp ?? unitTypeHp(attacker.typeId),
    defenderHp: defender.hp,
    defenderMaxHp: defender.maxHp ?? unitTypeHp(defender.typeId),
    attackerMods,
    defenderMods,
    hint,
  };
}
