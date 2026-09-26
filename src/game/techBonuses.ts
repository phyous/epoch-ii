/**
 * Empire effects granted directly by advances (Civ II rules only).
 *
 * Build 1 (Civ II parity) removed Epoch's flat per-advance bonuses — +1 science per city
 * from Alphabet/Philosophy/Atomic Theory/Miniaturization, +1 gold from Economics/Electricity,
 * +1 shield from Invention/Steam Engine/Robotics, +1 happy from Monotheism/Radio, Explosives
 * mines, Computers +25% science, Machine Tools factories, Labor Union support, the combat
 * +1s (Tactics, Combined Arms, Laser, Stealth, Guerrilla Warfare, Advanced Flight, Rocketry)
 * and Mobile Warfare tank moves. Civ II advances instead modify buildings (Mysticism temples,
 * Theology/Communism cathedrals, Electronics colosseums — see economy.ts buildingCalm) and
 * a few one-off rules kept here. The exported names stay so callers keep compiling.
 * Keep in sync with TECHS[].unlocks strings.
 */
import type { CivState, Unit } from './types';
import { UNIT_TYPES } from './types';

export function has(civ: CivState, id: string): boolean {
  return Array.isArray(civ.techs) && civ.techs.includes(id);
}

/** Flat science added per city (none in Civ II). */
export function techScienceFlat(_civ: CivState): number {
  return 0;
}

/** Flat gold per city (none in Civ II). */
export function techGoldFlat(_civ: CivState): number {
  return 0;
}

/** Flat shields per city (none in Civ II). */
export function techShieldFlat(_civ: CivState): number {
  return 0;
}

/** Extra happy citizens from advances (none in Civ II). */
export function techHappyFlat(_civ: CivState): number {
  return 0;
}

/** Extra shields from mines (none in Civ II; Explosives only brings Engineers). */
export function techMineBonus(_civ: CivState): number {
  return 0;
}

/** Science multiplier from advances (none in Civ II). */
export function techScienceMult(_civ: CivState): number {
  return 1;
}

/** Legacy: Machine Tools factory boost (none in Civ II). */
export function techFactoryBonus(_civ: CivState): boolean {
  return false;
}

/** Temple calm (Civ II): 1, or 2 once Mysticism is known. The Oracle doubles it (economy.ts). */
export function techTempleRelief(civ: CivState): number {
  return has(civ, 'mysticism') ? 2 : 1;
}

/** Free unit support bonus from advances (none in Civ II). */
export function techFreeSupportBonus(_civ: CivState, _cityCount: number): number {
  return 0;
}

/** Pollution scalar (Environmentalism halves). */
export function techPollutionFactor(civ: CivState): number {
  return has(civ, 'environmentalism') ? 0.5 : 1;
}

/** Legacy: Nuclear Power "clean power plants" (Civ II uses the Nuclear Plant building). */
export function techCleanPower(_civ: CivState): boolean {
  return false;
}

/** Legacy: Plastics recycling (none in Civ II; Plastics adds population pollution). */
export function techSuperRecycling(_civ: CivState): boolean {
  return false;
}

/** Trireme may enter open ocean. */
export function techOpenOcean(civ: CivState): boolean {
  return has(civ, 'seafaring');
}

/** Chance a Trireme ending its turn out of sight of land is lost (Civ II): 1/2, halved by Seafaring and again by Navigation. */
export function triremeLossRisk(civ: CivState): number {
  return 0.5 * (has(civ, 'seafaring') ? 0.5 : 1) * (has(civ, 'navigation') ? 0.5 : 1);
}

/** Bonus moves for a unit type (Civ II: Nuclear Power gives every ship +1 move). */
export function techExtraMoves(civ: CivState, typeId: string): number {
  const ut = UNIT_TYPES.find((u) => u.id === typeId);
  if (ut?.domain === 'sea' && has(civ, 'nuclear_power')) return 1;
  return 0;
}

/** Attack additive bonus from advances (none in Civ II). */
export function techAttackBonus(_civ: CivState, _unit: Unit): number {
  return 0;
}

/** Defense additive bonus from advances (none in Civ II). */
export function techDefenseBonus(_civ: CivState, _unit: Unit, _inCity: boolean): number {
  return 0;
}

/** Score per Future Technology level (Civ II: 5). */
export const FUTURE_TECH_SCORE = 5;
