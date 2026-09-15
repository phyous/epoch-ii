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
  ready: boolean;
}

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

export async function loadAssets(): Promise<AssetPack> {
  const terrains: Terrain[] = [
    'ocean',
    'grassland',
    'plains',
    'forest',
    'hills',
    'mountains',
    'desert',
    'swamp',
    'river',
  ];
  const terrainImgs = await Promise.all(
    terrains.map((t) => loadImage(`./assets/terrain_${t}.png`))
  );
  const terrain: Record<string, HTMLImageElement> = {};
  terrains.forEach((t, i) => {
    terrain[t] = terrainImgs[i]!;
  });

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
  ] = await Promise.all([
    loadImage('./assets/terrain_river_sheet.png'),
    loadJSON<RiverSheetMeta>('./assets/terrain_river_sheet.json'),
    loadImage('./assets/units.png'),
    loadJSON<AssetPack['unitMeta']>('./assets/units.json'),
    loadImage('./assets/cities.png'),
    loadJSON<AssetPack['cityMeta']>('./assets/cities.json'),
    loadImage('./assets/fog.png'),
    loadImage('./assets/unexplored.png'),
    loadImage('./assets/improvements.png'),
    loadImage('./assets/icons.png'),
    loadJSON<AssetPack['iconMeta']>('./assets/icons.json'),
    loadImage('./assets/ui_panel.png'),
    loadImage('./assets/ui_button.png'),
    loadImage('./assets/ui_button_hover.png'),
    loadImage('./assets/wonders.png'),
    loadImage('./assets/title_banner.png'),
  ]);

  return {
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

export function unitFrameIndex(typeId: string, meta: AssetPack['unitMeta']): number {
  const i = meta.types.indexOf(typeId);
  return i >= 0 ? i : 0;
}
