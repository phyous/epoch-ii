/**
 * Wonder ownership / obsolescence helpers + continent lookup.
 * Pure (types-only imports) so economy, combat and game can all use it.
 *
 * Civ II rules: one copy per world; an effect stops once the OWNER learns the
 * wonder's `obsoleteBy` tech. Captured wonders move with their city.
 */
import type { City, CivState, Tile } from './types';
import { BUILDINGS, ART_ALIAS } from './types';
import { tileAt, wrapX, type TileMap } from './geo';

export const WONDERS = BUILDINGS.filter((b) => b.wonder);
const WONDER_SET = new Set(WONDERS.map((w) => w.id));

/**
 * Sprite order in public/assets/wonders.png (32px frames). The first seven are the
 * original strip; new wonders append so old indices never move.
 */
export const WONDER_SPRITE_ORDER: string[] = [
  'oracle',
  'colossus',
  'apollo',
  'great_library',
  'hanging_gardens',
  'sun_temple',
  'ironworks',
  'pyramids',
  'great_wall',
  'lighthouse',
  'marco_polo',
  'crossroads',
  'copernicus',
  'sun_tzu',
  'michelangelo',
  'leonardo',
  'shakespeare',
  'newton',
  'adam_smith',
  'darwin',
  'liberty',
  'suffrage',
  'hoover',
  'cure',
  'seti',
  'verdant',
  'magellan',
  'eiffel',
  'united_nations',
];

/** X offset (px) of a wonder in wonders.png; unknown ids use frame 0. */
export function wonderSpriteX(id: string, frame = 32): number {
  // Wonders without art yet borrow a placeholder frame (ART_ALIAS, TODO(art)).
  const own = WONDER_SPRITE_ORDER.indexOf(id);
  const i = own >= 0 ? own : WONDER_SPRITE_ORDER.indexOf(ART_ALIAS[id] ?? '');
  return (i >= 0 ? i : 0) * frame;
}

export function isWonderId(id: string): boolean {
  return WONDER_SET.has(id);
}

/** City holding this wonder (any civ), if built. */
export function wonderCity(cities: City[], id: string): City | undefined {
  return cities.find((c) => Array.isArray(c.buildings) && c.buildings.includes(id));
}

/** Wonder is obsolete for `civ` (owner learned its obsoleting tech). */
export function wonderObsoleteFor(civ: CivState | undefined, id: string): boolean {
  const def = WONDERS.find((w) => w.id === id);
  if (!def?.obsoleteBy || !civ) return false;
  return Array.isArray(civ.techs) && civ.techs.includes(def.obsoleteBy);
}

/** City of `civ` with this wonder, only while the effect is still live. */
export function activeWonderCity(civ: CivState, cities: City[], id: string): City | undefined {
  const c = wonderCity(cities, id);
  if (!c || c.civId !== civ.id) return undefined;
  return wonderObsoleteFor(civ, id) ? undefined : c;
}

/** Civ owns this wonder and it has not gone obsolete. */
export function civHasWonder(civ: CivState, cities: City[], id: string): boolean {
  return !!activeWonderCity(civ, cities, id);
}

/** This city hosts the (active) wonder. */
export function cityHasActiveWonder(city: City, civ: CivState, id: string): boolean {
  return Array.isArray(city.buildings) && city.buildings.includes(id) && !wonderObsoleteFor(civ, id);
}

// ---------------------------------------------------------------------------
// Continents (land-mass ids), cached per tile grid; terraforming never changes
// land↔ocean except global warming, which calls invalidateContinents.
// ---------------------------------------------------------------------------
const continentCache = new WeakMap<Tile[][], Int32Array>();

export function invalidateContinents(tiles: Tile[][]): void {
  continentCache.delete(tiles);
}

function buildContinents(map: TileMap): Int32Array {
  const tiles = map.tiles;
  const h = tiles.length;
  const w = tiles[0]?.length ?? 0;
  const ids = new Int32Array(w * h).fill(-1);
  let next = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (ids[y * w + x] !== -1 || tiles[y]![x]!.terrain === 'ocean') continue;
      const stack = [y * w + x];
      ids[y * w + x] = next;
      while (stack.length) {
        const k = stack.pop()!;
        const cx = k % w;
        const cy = (k / w) | 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = wrapX(map, cx + dx);
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const nk = ny * w + nx;
            if (ids[nk] !== -1 || tiles[ny]![nx]!.terrain === 'ocean') continue;
            ids[nk] = next;
            stack.push(nk);
          }
        }
      }
      next++;
    }
  }
  return ids;
}

/** Land-mass id for a tile (−1 for ocean); a landmass across the seam is one id. */
export function continentId(map: TileMap, x: number, y: number): number {
  const tiles = map.tiles;
  let ids = continentCache.get(tiles);
  const w = tiles[0]?.length ?? 0;
  if (!ids || ids.length !== w * tiles.length) {
    ids = buildContinents(map);
    continentCache.set(tiles, ids);
  }
  const v = ids[y * w + x];
  // Stale cache (land where we recorded ocean): rebuild once.
  const here = tileAt(map, x, y);
  if (v === -1 && here && here.terrain !== 'ocean') {
    ids = buildContinents(map);
    continentCache.set(tiles, ids);
    return ids[y * w + x]!;
  }
  return v ?? -1;
}

/** MAP-26: tile-info label for the landmass under (x, y): "Landmass 3", or null at sea. */
export function landmassLabel(map: TileMap, x: number, y: number): string | null {
  const id = continentId(map, x, y);
  return id >= 0 ? `Landmass ${id + 1}` : null;
}
