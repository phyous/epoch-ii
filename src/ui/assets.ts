import { ART_ALIAS } from '../game/types';
import type { Terrain } from '../game/types';
import type { CityStylesMeta } from './cityStyleSprites';

export interface RiverSheetMeta {
  frameW: number;
  frameH: number;
  cols: number;
  rows: number;
  bitN: number;
  bitE: number;
  bitS: number;
  bitW: number;
  frames: string[];
  /** Row holding the river-mouth (delta) frames, one per edge N E S W. */
  deltaRow?: number;
  deltas?: string[];
}

/** terrain_atlas.json (scripts/art/build-terrain.mjs). Frames are [x, y, w, h]. */
export interface TerrainAtlasMeta {
  tileW: number;
  tileH: number;
  featureH: number;
  variants: number;
  bases: string[];
  land: string[];
  /** Mask frame order: edges N E S W, then corners T R B L. */
  maskOrder: string[];
  shoreOf: Record<string, string>;
  shoreKinds: string[];
  minimap: Record<string, [number, number, number]>;
  frames: Record<string, [number, number, number, number]>;
}

export interface AssetPack {
  terrain: Record<Terrain, HTMLImageElement>;
  /** Overlay atlas indexed by riverMask (0..15) */
  riverSheet: HTMLImageElement;
  riverMeta: RiverSheetMeta;
  /** Terrain atlas: base variants, feature sprites, blend / shore / surf / feather masks. */
  terrainAtlas?: HTMLImageElement;
  terrainMeta?: TerrainAtlasMeta;
  units: HTMLImageElement;
  unitMeta: UnitSheetMeta;
  cities: HTMLImageElement;
  cityMeta: CitySheetMeta;
  /** Era / culture city sprites (cities_styles.png; MV-06). Optional: cities.png is the fallback. */
  cityStyles?: HTMLImageElement;
  cityStylesMeta?: CityStylesMeta;
  fog: HTMLImageElement;
  unexplored: HTMLImageElement;
  improvements: HTMLImageElement;
  improvementMeta: { frameW: number; frameH: number; frames: string[] };
  /** City-improvement icons (32×32, grid; buildings.json). */
  buildings: HTMLImageElement;
  buildingMeta: { size: number; cols: number; icons: string[] };
  icons: HTMLImageElement;
  iconMeta: { size: number; icons: string[] };
  uiPanel: HTMLImageElement;
  uiButton: HTMLImageElement;
  uiButtonHover: HTMLImageElement;
  wonders: HTMLImageElement;
  titleBanner: HTMLImageElement;
  /** Special-resource icons (content pack; optional so a missing file never blocks boot). */
  specials?: HTMLImageElement;
  specialMeta?: { size: number; icons: string[] };
  ready: boolean;
}

export interface UnitSheetMeta {
  frameW: number;
  frameH: number;
  cols: number;
  /** World (CSS px at zoom 1) draw size of one frame. */
  drawW: number;
  drawH: number;
  /** Frame row the unit stands on (feet / wheels / keel). */
  footY: number;
  /** RGB of the team-colour key pixels (hi, mid, dark) recoloured per civ. */
  teamKeys: [number, number, number][];
  types: string[];
}

export interface CitySheetMeta {
  frameW: number;
  frameH: number;
  tiers: number;
  /** Column per variant: 'open', 'walled'. */
  variants: string[];
  drawW: number;
  drawH: number;
  /** Frame pixel that sits on the tile centre. */
  anchorX: number;
  anchorY: number;
  teamKeys: [number, number, number][];
}

export type AssetProgress = (label: string, ratio?: number) => void;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

async function loadJSON<T>(src: string): Promise<T> {
  const r = await fetch(src);
  return r.json() as Promise<T>;
}

export async function loadAssets(onProgress?: AssetProgress): Promise<AssetPack> {
  const report = (label: string, done: number, total: number) => {
    onProgress?.(label, total > 0 ? done / total : undefined);
  };

  const terrains: Terrain[] = [
    'ocean',
    'grassland',
    'plains',
    'forest',
    'hills',
    'mountains',
    'desert',
    'swamp',
    'tundra',
    'glacier',
    'jungle',
    'river',
  ];

  const extras: { label: string; run: () => Promise<unknown> }[] = [
    { label: 'River atlas…', run: () => loadImage('./assets/terrain_river_sheet.png') },
    { label: 'River atlas…', run: () => loadJSON<RiverSheetMeta>('./assets/terrain_river_sheet.json') },
    { label: 'Unit sheets…', run: () => loadImage('./assets/units.png') },
    { label: 'Unit sheets…', run: () => loadJSON<AssetPack['unitMeta']>('./assets/units.json') },
    { label: 'City plates…', run: () => loadImage('./assets/cities.png') },
    { label: 'City plates…', run: () => loadJSON<AssetPack['cityMeta']>('./assets/cities.json') },
    { label: 'Fog of war…', run: () => loadImage('./assets/fog.png') },
    { label: 'Unexplored…', run: () => loadImage('./assets/unexplored.png') },
    { label: 'Improvements…', run: () => loadImage('./assets/improvements.png') },
    { label: 'Improvements…', run: () => loadJSON<AssetPack['improvementMeta']>('./assets/improvements.json') },
    { label: 'Buildings…', run: () => loadImage('./assets/buildings.png') },
    { label: 'Buildings…', run: () => loadJSON<AssetPack['buildingMeta']>('./assets/buildings.json') },
    { label: 'Icons…', run: () => loadImage('./assets/icons.png') },
    { label: 'Icons…', run: () => loadJSON<AssetPack['iconMeta']>('./assets/icons.json') },
    { label: 'Chrome…', run: () => loadImage('./assets/ui_panel.png') },
    { label: 'Chrome…', run: () => loadImage('./assets/ui_button.png') },
    { label: 'Chrome…', run: () => loadImage('./assets/ui_button_hover.png') },
    { label: 'Wonders…', run: () => loadImage('./assets/wonders.png') },
    { label: 'Title banner…', run: () => loadImage('./assets/title_banner.png') },
  ];

  const total = terrains.length + extras.length;
  let done = 0;

  report('Loading terrain…', done, total);
  const terrainImgs = await Promise.all(
    terrains.map(async (t) => {
      const img = await loadImage(`./assets/terrain_${t}.png`);
      done += 1;
      report(`Loading terrain (${t})…`, done, total);
      return img;
    })
  );
  const terrain: Record<string, HTMLImageElement> = {};
  terrains.forEach((t, i) => {
    terrain[t] = terrainImgs[i]!;
  });

  const results: unknown[] = [];
  // Keep parallel loads but surface progress as each settles
  await Promise.all(
    extras.map(async (item, i) => {
      const value = await item.run();
      results[i] = value;
      done += 1;
      report(item.label, done, total);
      return value;
    })
  );

  const [
    riverSheet,
    riverMeta,
    units,
    unitMeta,
    cities,
    cityMeta,
    fog,
    unexplored,
    improvements,
    improvementMeta,
    buildings,
    buildingMeta,
    icons,
    iconMeta,
    uiPanel,
    uiButton,
    uiButtonHover,
    wonders,
    titleBanner,
  ] = results as [
    HTMLImageElement,
    RiverSheetMeta,
    HTMLImageElement,
    AssetPack['unitMeta'],
    HTMLImageElement,
    AssetPack['cityMeta'],
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
    AssetPack['improvementMeta'],
    HTMLImageElement,
    AssetPack['buildingMeta'],
    HTMLImageElement,
    AssetPack['iconMeta'],
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
  ];

  // Terrain atlas (optional: the legacy single tiles above still draw if it is missing).
  let terrainAtlas: HTMLImageElement | undefined;
  let terrainMeta: TerrainAtlasMeta | undefined;
  try {
    [terrainAtlas, terrainMeta] = await Promise.all([
      loadImage('./assets/terrain_atlas.png'),
      loadJSON<TerrainAtlasMeta>('./assets/terrain_atlas.json'),
    ]);
  } catch {
    terrainAtlas = undefined;
    terrainMeta = undefined;
  }

  let specials: HTMLImageElement | undefined;
  let specialMeta: AssetPack['specialMeta'];
  try {
    [specials, specialMeta] = await Promise.all([
      loadImage('./assets/specials.png'),
      loadJSON<NonNullable<AssetPack['specialMeta']>>('./assets/specials.json'),
    ]);
  } catch {
    specials = undefined;
  }

  // Era / culture city sprites (optional: the renderer falls back to cities.png).
  let cityStyles: HTMLImageElement | undefined;
  let cityStylesMeta: CityStylesMeta | undefined;
  try {
    [cityStyles, cityStylesMeta] = await Promise.all([loadImage('./assets/cities_styles.png'), loadJSON<CityStylesMeta>('./assets/cities_styles.json')]);
  } catch {
    cityStyles = undefined;
    cityStylesMeta = undefined;
  }

  report('Ready…', total, total);

  return {
    specials,
    specialMeta,
    terrain: terrain as Record<Terrain, HTMLImageElement>,
    riverSheet,
    riverMeta,
    terrainAtlas,
    terrainMeta,
    units,
    unitMeta,
    cities,
    cityMeta,
    cityStyles,
    cityStylesMeta,
    fog,
    unexplored,
    improvements,
    improvementMeta,
    buildings,
    buildingMeta,
    icons,
    iconMeta,
    uiPanel,
    uiButton,
    uiButtonHover,
    wonders,
    titleBanner,
    ready: true,
  };
}

export { ART_ALIAS };

/** Sprite / icon id to draw for a content id (itself, or its placeholder alias). */
export function artId(id: string, have: (id: string) => boolean): string {
  return have(id) ? id : ART_ALIAS[id] ?? id;
}

/** Sheet frame for a unit type; unknown types use the neutral 'unknown' banner (never a settler). */
export function unitFrameIndex(typeId: string, meta: AssetPack['unitMeta']): number {
  const i = meta.types.indexOf(artId(typeId, (x) => meta.types.includes(x)));
  if (i >= 0) return i;
  const u = meta.types.indexOf('unknown');
  return u >= 0 ? u : 0;
}

/* ------------------------------------------------------------------------- */
/* Team-colour tinting                                                        */
/* ------------------------------------------------------------------------- */

type RGB = [number, number, number];

function parseHex(color: string): RGB {
  const h = color.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

/** hi / mid / dark ramp for a civ colour (must match scripts/art/lib.mjs teamRamp). */
export function teamRamp(color: string): [RGB, RGB, RGB] {
  const mid = parseHex(color);
  const mix = (c: RGB, t: RGB, k: number): RGB => c.map((v, i) => Math.round(v + (t[i]! - v) * k)) as RGB;
  return [mix(mid, [255, 255, 255], 0.35), mid, mix(mid, [16, 12, 20], 0.45)];
}

const tintCache = new Map<string, HTMLCanvasElement>();
const tintUrlCache = new Map<string, string>();

/**
 * Copy of a sprite sheet with the team-colour key pixels recoloured to `color`'s ramp.
 * Cached per (sheet, colour); falls back to the untinted image if the canvas is unavailable.
 */
export function tintedSheet(img: HTMLImageElement, keys: RGB[] | undefined, color: string): CanvasImageSource {
  if (!keys || !keys.length || !img.naturalWidth) return img;
  const cacheKey = `${img.src}|${color}`;
  const hit = tintCache.get(cacheKey);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return img;
  ctx.drawImage(img, 0, 0);
  try {
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const d = data.data;
    const ramp = teamRamp(color);
    const k0 = keys[0]!, k1 = keys[1]!, k2 = keys[2]!;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
      const slot = r === k0[0] && g === k0[1] && b === k0[2] ? 0 : r === k1[0] && g === k1[1] && b === k1[2] ? 1 : r === k2[0] && g === k2[1] && b === k2[2] ? 2 : -1;
      if (slot < 0) continue;
      const t = ramp[slot as 0 | 1 | 2];
      d[i] = t[0];
      d[i + 1] = t[1];
      d[i + 2] = t[2];
    }
    ctx.putImageData(data, 0, 0);
  } catch {
    return img;
  }
  tintCache.set(cacheKey, c);
  return c;
}

/**
 * GEN-20 city styles: a palette pass over the city sheet's stone, wood and roof pixels
 * (team-colour pixels were already recoloured). Multipliers per channel plus a mix
 * toward grey (0 = none, 1 = fully grey) and a lift.
 */
const STYLE_MATRIX: Record<string, { mul: [number, number, number]; grey: number; lift: number }> = {
  bronze: { mul: [1.18, 1.02, 0.72], grey: 0, lift: 8 },
  classical: { mul: [1.02, 1.02, 1.0], grey: 0.35, lift: 26 },
  fareast: { mul: [1.25, 0.85, 0.78], grey: 0, lift: 0 },
  medieval: { mul: [0.95, 0.97, 1.0], grey: 0.55, lift: -6 },
  industrial: { mul: [1.12, 0.82, 0.72], grey: 0.15, lift: -10 },
  modern: { mul: [0.9, 0.98, 1.12], grey: 0.45, lift: 10 },
};
const styleCache = new Map<string, HTMLCanvasElement>();

/** A tinted city sheet in a city style (falls back to the plain tinted sheet). */
export function styledSheet(img: HTMLImageElement, keys: RGB[] | undefined, color: string, style: string | undefined): CanvasImageSource {
  const base = tintedSheet(img, keys, color);
  const m = style ? STYLE_MATRIX[style] : undefined;
  if (!m || !(base instanceof HTMLCanvasElement || base instanceof HTMLImageElement)) return base;
  const cacheKey = `${img.src}|${color}|${style}`;
  const hit = styleCache.get(cacheKey);
  if (hit) return hit;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return base;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return base;
  ctx.drawImage(base, 0, 0);
  try {
    const tint = teamRamp(color);
    const isTeam = (r: number, g: number, b: number) => tint.some((t) => t[0] === r && t[1] === g && t[2] === b);
    const data = ctx.getImageData(0, 0, w, h);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
      if (isTeam(r, g, b)) continue;
      const y = 0.3 * r + 0.59 * g + 0.11 * b;
      const px = [r, g, b].map((v, k) => (v * (1 - m.grey) + y * m.grey) * m.mul[k]! + m.lift);
      d[i] = Math.max(0, Math.min(255, px[0]!));
      d[i + 1] = Math.max(0, Math.min(255, px[1]!));
      d[i + 2] = Math.max(0, Math.min(255, px[2]!));
    }
    ctx.putImageData(data, 0, 0);
  } catch {
    return base;
  }
  styleCache.set(cacheKey, c);
  return c;
}

/** Data URL of a tinted sheet (for CSS background-image in HTML panels). */
export function tintedSheetURL(img: HTMLImageElement, keys: RGB[] | undefined, color: string, fallback: string): string {
  const cacheKey = `${img.src}|${color}`;
  const hit = tintUrlCache.get(cacheKey);
  if (hit) return hit;
  const src = tintedSheet(img, keys, color);
  if (!(src instanceof HTMLCanvasElement)) return fallback;
  try {
    const url = src.toDataURL('image/png');
    tintUrlCache.set(cacheKey, url);
    return url;
  } catch {
    return fallback;
  }
}

/** City sprite frame (source rect) for a size + walls flag. */
export function cityFrame(meta: CitySheetMeta, size: number, walled: boolean): { sx: number; sy: number } {
  const tier = Math.max(0, Math.min(meta.tiers - 1, Math.floor((size - 1) / 3)));
  const v = walled ? Math.max(0, meta.variants.indexOf('walled')) : 0;
  return { sx: v * meta.frameW, sy: tier * meta.frameH };
}
