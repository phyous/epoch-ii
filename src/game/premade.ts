/**
 * Premade worlds (A3 GEN-01 / MAP-16, Civ II "Start on Premade World"): a world's terrain,
 * rivers and special resources are exported to a small JSON file, and a New Game can start
 * on exactly that terrain. Villages are re-seeded and start positions are placed as usual.
 */
import type { Terrain, Tile } from './types';
import type { GameMap } from './map';
import { tileAt } from './geo';
import { applyRiverGraph } from './rivers';

export interface PremadeWorld {
  kind: 'epoch-world';
  v: 1;
  name?: string;
  width: number;
  height: number;
  wrap?: boolean;
  /** One character per tile, row by row (TERRAIN_CODES). */
  terrain: string;
  /** River connection mask per tile as a hex digit ('0' = no river). */
  rivers: string;
  /** Special resources: [tile index, special id]. */
  specials: [number, string][];
  /** CHT-17: start positions painted in the map editor, [x, y] (optional; used first). */
  starts?: [number, number][];
}

const TERRAINS: Terrain[] = ['ocean', 'grassland', 'plains', 'forest', 'hills', 'mountains', 'desert', 'swamp', 'tundra', 'glacier', 'jungle', 'river'];
const CODES = 'ogpfhmdstlja';

/** Export a map's terrain, rivers and specials (improvements, cities and units are not kept). */
export function exportWorld(map: GameMap, name?: string, starts?: { x: number; y: number }[]): PremadeWorld {
  let terrain = '';
  let rivers = '';
  const specials: [number, string][] = [];
  for (let y = 0; y < map.height; y++) {
    const row = map.tiles[y]!;
    for (let x = 0; x < map.width; x++) {
      const t = row[x]!;
      terrain += CODES[Math.max(0, TERRAINS.indexOf(t.terrain))];
      rivers += (t.river ? t.riverMask & 15 || 1 : 0).toString(16);
      if (t.special) specials.push([y * map.width + x, t.special]);
    }
  }
  const st = (starts ?? []).filter((s) => tileAt(map, s.x, s.y)).map((s) => [s.x, s.y] as [number, number]);
  return { kind: 'epoch-world', v: 1, ...(name ? { name } : {}), width: map.width, height: map.height, ...(map.wrap ? { wrap: true } : {}), terrain, rivers, specials, ...(st.length ? { starts: st } : {}) };
}

/** Why a file cannot be used as a premade world (null = fine). */
export function premadeError(w: unknown): string | null {
  const p = w as Partial<PremadeWorld> | null;
  if (!p || typeof p !== 'object' || p.kind !== 'epoch-world') return 'Not an Epoch II world file.';
  if (!Number.isInteger(p.width) || !Number.isInteger(p.height) || p.width! < 10 || p.height! < 10 || p.width! * p.height! > 20000) return 'The world has an unsupported size.';
  const n = p.width! * p.height!;
  if (typeof p.terrain !== 'string' || p.terrain.length !== n || typeof p.rivers !== 'string' || p.rivers.length !== n) return 'The world file is damaged.';
  if ([...p.terrain].some((c) => !CODES.includes(c))) return 'The world file has unknown terrain.';
  if (![...p.terrain].some((c) => c !== 'o')) return 'The world has no land.';
  if (p.starts !== undefined && (!Array.isArray(p.starts) || p.starts.some((s) => !Array.isArray(s) || !Number.isInteger(s[0]) || !Number.isInteger(s[1]) || s[0] < 0 || s[1] < 0 || s[0] >= p.width! || s[1] >= p.height!))) return 'The world file has bad start positions.';
  return null;
}

/** Build a fresh map from a premade world (`civCount` visibility slots). */
export function importWorld(w: PremadeWorld, civCount: number): GameMap {
  const tiles: Tile[][] = [];
  for (let y = 0; y < w.height; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < w.width; x++) {
      const i = y * w.width + x;
      const terrain = TERRAINS[CODES.indexOf(w.terrain[i]!)] ?? 'ocean';
      const mask = parseInt(w.rivers[i] ?? '0', 16) || 0;
      row.push({
        x,
        y,
        terrain,
        river: mask > 0 && terrain !== 'ocean',
        riverMask: terrain === 'ocean' ? 0 : mask,
        improvement: null,
        road: false,
        rail: false,
        pollution: false,
        special: null,
        hut: false,
        visible: Array(civCount).fill(false),
        explored: Array(civCount).fill(false),
      });
    }
    tiles.push(row);
  }
  const map: GameMap = { width: w.width, height: w.height, tiles, ...(w.wrap ? { wrap: true } : {}) };
  for (const [i, id] of Array.isArray(w.specials) ? w.specials : []) {
    if (!Number.isInteger(i) || i < 0 || i >= w.width * w.height) continue;
    const t = tileAt(map, i % w.width, Math.floor(i / w.width));
    if (t && typeof id === 'string') t.special = id;
  }
  // Worlds store only link masks: infer each river's downstream flow from them.
  applyRiverGraph(map);
  return map;
}
