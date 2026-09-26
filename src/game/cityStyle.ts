/**
 * City art styles (A3 GEN-20, Civ II): each civilization builds in one of four styles
 * (Bronze Age, Classical, Far East, Medieval); every civ moves on to the Industrial look
 * with Industrialization and the Modern look with the Automobile. The player picks a
 * style on New Game (`config.cityStyle`); AI civs use their Civ II defaults.
 */
import type { CivState, GameConfig } from './types';

export type ChosenCityStyle = 'bronze' | 'classical' | 'fareast' | 'medieval';
export type CityStyle = ChosenCityStyle | 'industrial' | 'modern';

export const CITY_STYLE_LABELS: Record<CityStyle, string> = {
  bronze: 'Bronze Age',
  classical: 'Classical',
  fareast: 'Far East',
  medieval: 'Medieval',
  industrial: 'Industrial',
  modern: 'Modern',
};

/** Civ II default styles by civ id (Romans … Sioux). */
const CIV_STYLE: Record<number, ChosenCityStyle> = {
  0: 'classical', // Romans
  1: 'bronze', // Egyptians
  2: 'fareast', // Chinese
  3: 'classical', // Greeks
  4: 'medieval', // Americans
  5: 'bronze', // Aztecs
  6: 'bronze', // Babylonians
  7: 'medieval', // English
  8: 'medieval', // French
  9: 'medieval', // Germans
  10: 'fareast', // Indians
  11: 'fareast', // Japanese
  12: 'fareast', // Mongols
  13: 'classical', // Persians
  14: 'medieval', // Russians
  15: 'medieval', // Spanish
  16: 'bronze', // Zulus
  17: 'medieval', // Vikings
  18: 'medieval', // Celts
  20: 'classical', // Carthaginians
  21: 'bronze', // Sioux
};

export function defaultCityStyle(civId: number): ChosenCityStyle {
  return CIV_STYLE[civId] ?? 'classical';
}

/** Style a civ's cities are drawn in now (era first, then its chosen style). */
export function cityStyleOf(config: Pick<GameConfig, 'playerCivId' | 'cityStyle'>, civ: Pick<CivState, 'id' | 'techs'>): CityStyle {
  const techs = Array.isArray(civ.techs) ? civ.techs : [];
  if (techs.includes('automobile')) return 'modern';
  if (techs.includes('industrialization')) return 'industrial';
  if (civ.id === config.playerCivId && config.cityStyle) return config.cityStyle;
  return defaultCityStyle(civ.id);
}
