/**
 * Era / culture city sprites on the map (A4 MV-06, PRES-23; Civ II city styles).
 *
 * public/assets/cities_styles.png (scripts/art/build-city-styles.mjs) holds one block per
 * style, side by side, each laid out like cities.png (4 size tiers × open / walled). The
 * renderer picks the block for the owner's current style (src/game/cityStyle.ts) and falls
 * back to cities.png when the sheet is missing or the style is unknown. Pure (no DOM).
 */
import type { CityStyle } from '../game/cityStyle';

/** Block order in cities_styles.png (must match the generator and cities_styles.json). */
export const CITY_STYLE_SHEET_ORDER: readonly CityStyle[] = ['bronze', 'classical', 'fareast', 'medieval', 'industrial', 'modern'];

/** Block index for a style, or -1 (use the base cities.png). */
export function cityStyleVariant(style: CityStyle | undefined | null, order: readonly string[] = CITY_STYLE_SHEET_ORDER): number {
  if (!style) return -1;
  return order.indexOf(style);
}

export interface CityStylesMeta {
  frameW: number;
  frameH: number;
  tiers: number;
  variants: string[];
  styles: string[];
  teamKeys?: [number, number, number][];
}

/** Source rect in cities_styles.png for a style block, size and walls; null = fall back. */
export function cityStyleFrame(meta: CityStylesMeta | undefined, style: CityStyle | undefined, size: number, walled: boolean): { sx: number; sy: number } | null {
  if (!meta || !Array.isArray(meta.styles)) return null;
  const s = cityStyleVariant(style, meta.styles);
  if (s < 0) return null;
  const tier = Math.max(0, Math.min(meta.tiers - 1, Math.floor((Math.max(1, size) - 1) / 3)));
  const v = walled ? Math.max(0, meta.variants.indexOf('walled')) : 0;
  return { sx: (s * meta.variants.length + v) * meta.frameW, sy: tier * meta.frameH };
}
