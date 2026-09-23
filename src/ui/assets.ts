import type { Terrain } from '../game/types';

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
}

export interface AssetPack {
  terrain: Record<Terrain, HTMLImageElement>;
  /** Overlay atlas indexed by riverMask (0..15) */
  riverSheet: HTMLImageElement;
  riverMeta: RiverSheetMeta;
  units: HTMLImageElement;
  unitMeta: { frameW: number; frameH: number; cols: number; types: string[] };
  cities: HTMLImageElement;
  cityMeta: { frameW: number; frameH: number; civs: number; tiers: number };
  fog: HTMLImageElement;
  unexplored: HTMLImageElement;
  improvements: HTMLImageElement;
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
    HTMLImageElement,
    AssetPack['iconMeta'],
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
  ];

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

  report('Ready…', total, total);

  return {
    specials,
    specialMeta,
    terrain: terrain as Record<Terrain, HTMLImageElement>,
    riverSheet,
    riverMeta,
    units,
    unitMeta,
    cities,
    cityMeta,
    fog,
    unexplored,
    improvements,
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

/** Sheet frame for a unit type; unknown types use the neutral 'unknown' banner (never a settler). */
export function unitFrameIndex(typeId: string, meta: AssetPack['unitMeta']): number {
  const i = meta.types.indexOf(typeId);
  if (i >= 0) return i;
  const u = meta.types.indexOf('unknown');
  return u >= 0 ? u : 0;
}
