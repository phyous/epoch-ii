/**
 * Concrete empire / combat bonuses granted by techs that lack a unit or building.
 * Keep in sync with TECHS[].unlocks strings.
 */
import type { CivState, Unit } from './types';
import { UNIT_TYPES } from './types';

export function has(civ: CivState, id: string): boolean {
  return civ.techs.includes(id);
}

/** Flat science added per city in calcCityYield. */
export function techScienceFlat(civ: CivState): number {
  let n = 0;
  if (has(civ, 'alphabet')) n += 1;
  if (has(civ, 'philosophy')) n += 1;
  if (has(civ, 'atomic_theory')) n += 1;
  if (has(civ, 'miniaturization')) n += 1;
  return n;
}

/** Flat gold per city. */
export function techGoldFlat(civ: CivState): number {
  let n = 0;
  if (has(civ, 'economics')) n += 1;
  if (has(civ, 'electricity')) n += 1;
  return n;
}

/** Flat shields per city. */
export function techShieldFlat(civ: CivState): number {
  let n = 0;
  if (has(civ, 'invention')) n += 1;
  if (has(civ, 'steam_engine')) n += 1;
  if (has(civ, 'robotics')) n += 1;
  return n;
}

/** Extra happy citizens from empire techs (before lux). */
export function techHappyFlat(civ: CivState): number {
  let n = 0;
  if (has(civ, 'radio')) n += 1;
  if (has(civ, 'monotheism')) n += 1;
  return n;
}

/** Extra shields from mine improvements. */
export function techMineBonus(civ: CivState): number {
  return has(civ, 'explosives') ? 1 : 0;
}

/** Multiply science after buildings (computers). */
export function techScienceMult(civ: CivState): number {
  return has(civ, 'computers') ? 1.25 : 1;
}

/** Extra factory shield multiplier on top of building (machine_tools). */
export function techFactoryBonus(civ: CivState): boolean {
  return has(civ, 'machine_tools');
}

/** Temple unhappy relief: Polytheism upgrades temples to −2. */
export function techTempleRelief(civ: CivState): number {
  return has(civ, 'polytheism') ? 2 : 1;
}

/** Free unit support bonus (Labor Union: +1 per city). */
export function techFreeSupportBonus(civ: CivState, cityCount: number): number {
  return has(civ, 'labor_union') ? cityCount : 0;
}

/** Pollution scalar (Environmentalism halves). */
export function techPollutionFactor(civ: CivState): number {
  return has(civ, 'environmentalism') ? 0.5 : 1;
}

/** Power plants stop adding pollution with Nuclear Power. */
export function techCleanPower(civ: CivState): boolean {
  return has(civ, 'nuclear_power');
}

/** Recycling + Plastics clears local pollution points. */
export function techSuperRecycling(civ: CivState): boolean {
  return has(civ, 'plastics');
}

/** Trireme may enter open ocean. */
export function techOpenOcean(civ: CivState): boolean {
  return has(civ, 'seafaring');
}

/** Bonus moves for a unit type (Mobile Warfare → tanks). */
export function techExtraMoves(civ: CivState, typeId: string): number {
  if (typeId === 'tank' && has(civ, 'mobile_warfare')) return 1;
  return 0;
}

/** Attack additive bonus from techs. */
export function techAttackBonus(civ: CivState, unit: Unit): number {
  const ut = UNIT_TYPES.find((u) => u.id === unit.typeId);
  if (!ut) return 0;
  let n = 0;
  if (ut.role === 'military' && ut.domain === 'land') {
    if (has(civ, 'tactics')) n += 1;
    if (has(civ, 'combined_arms')) n += 1;
  }
  if (ut.id === 'fighter' && has(civ, 'advanced_flight')) n += 1;
  if (ut.id === 'bomber' && has(civ, 'rocketry')) n += 1;
  return n;
}

/** Defense additive bonus from techs. */
export function techDefenseBonus(
  civ: CivState,
  unit: Unit,
  inCity: boolean
): number {
  const ut = UNIT_TYPES.find((u) => u.id === unit.typeId);
  if (!ut) return 0;
  let n = 0;
  if (has(civ, 'laser') && ut.role === 'military') n += 1;
  if (ut.domain === 'air' && has(civ, 'stealth')) n += 1;
  if (inCity && has(civ, 'guerrilla_warfare') && ut.domain === 'land') n += 1;
  return n;
}

/** Civ II: each Future Technology is worth 5 score points (VIC-08). */
export const FUTURE_TECH_SCORE = 5;
