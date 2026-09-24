// Map generator previews: coloured top-down PNG + ASCII per map, plus a stats line.
// Usage:
//   npx tsx scripts/map-preview.ts <outDir> <sizes,comma> <seeds,comma> [world opts as k=v,...]
// e.g. npx tsx scripts/map-preview.ts docs/mapgen/after medium 1,2 landform=archipelago,climate=wet
// World opts keys: landmass, landform, climate, temperature, age (see WorldOptions in map.ts).
import { PNG } from 'pngjs';
import fs from 'node:fs';
import path from 'node:path';
import * as mapMod from '../src/game/map';
import { RNG } from '../src/game/rng';
import type { MapSize, Terrain, Tile } from '../src/game/types';
import { TERRAIN_YIELD } from '../src/game/types';

const outDir = process.argv[2] ?? 'docs/mapgen/preview';
const sizes = (process.argv[3] ?? 'tiny,small,medium,large').split(',') as MapSize[];
const seeds = (process.argv[4] ?? '1,2,3,4,5,6').split(',').map(Number);
const optStr = process.argv[5] ?? '';
const opts: Record<string, string | number> = {};
for (const kv of optStr.split(',').filter(Boolean)) {
  const [k, v] = kv.split('=');
  opts[k!] = k === 'age' ? Number(v) : v!;
}
const tag = process.env.TAG ?? (optStr ? optStr.replace(/[=,]/g, '-') : 'default');

const COLORS: Record<Terrain, [number, number, number]> = {
  ocean: [38, 78, 140],
  grassland: [96, 168, 64],
  plains: [196, 186, 96],
  forest: [34, 104, 44],
  hills: [150, 120, 70],
  mountains: [120, 110, 105],
  desert: [232, 212, 140],
  swamp: [88, 110, 80],
  tundra: [170, 170, 150],
  glacier: [240, 244, 250],
  jungle: [40, 140, 90],
  river: [60, 120, 220],
};
const ASCII: Record<Terrain, string> = {
  ocean: '.', grassland: 'g', plains: 'p', forest: 'f', hills: 'h', mountains: 'M',
  desert: 'd', swamp: 's', tundra: 't', glacier: '#', jungle: 'j', river: 'r',
};
const CELL = 12;

fs.mkdirSync(outDir, { recursive: true });
const create = mapMod.createMap as unknown as (s: MapSize, r: RNG, c: number, o?: unknown) => mapMod.GameMap;

for (const size of sizes) {
  for (const seed of seeds) {
    const rng = new RNG(seed);
    const map = create(size, rng, 8, Object.keys(opts).length ? opts : undefined);
    const starts = mapMod.findStartPositions(map, size === 'tiny' ? 3 : 4, rng, opts as never);
    const { width: w, height: h, tiles } = map;
    // Coastal shallow tint: ocean next to land.
    const png = new PNG({ width: w * CELL, height: h * CELL });
    const put = (px: number, py: number, c: [number, number, number]) => {
      if (px < 0 || py < 0 || px >= w * CELL || py >= h * CELL) return;
      const i = (py * w * CELL + px) * 4;
      png.data[i] = c[0];
      png.data[i + 1] = c[1];
      png.data[i + 2] = c[2];
      png.data[i + 3] = 255;
    };
    const nearLand = (x: number, y: number) => {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const n = tiles[y + dy]?.[x + dx];
        if (n && n.terrain !== 'ocean') return true;
      }
      return false;
    };
    const counts: Record<string, number> = {};
    let riverTiles = 0;
    let specials = 0;
    let huts = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const t = tiles[y]![x]!;
        counts[t.terrain] = (counts[t.terrain] ?? 0) + 1;
        let c = COLORS[t.terrain];
        if (t.terrain === 'ocean' && nearLand(x, y)) c = [58, 104, 168];
        for (let py = 0; py < CELL; py++) for (let px = 0; px < CELL; px++) {
          // Mountain / hill glyphs so ranges read at a glance.
          let cc = c;
          if (t.terrain === 'mountains' && py > 2 && Math.abs(px - CELL / 2) <= (py - 2) / 1.6) cc = [80, 72, 70];
          if (t.terrain === 'hills' && py > 5 && Math.abs(px - CELL / 2) <= (py - 5) * 0.9 && py < 10) cc = [120, 94, 54];
          if (t.terrain === 'forest' && (px % 4 === 1) && (py % 4 === 1)) cc = [20, 70, 28];
          put(x * CELL + px, y * CELL + py, cc);
        }
        if (t.river) {
          riverTiles++;
          const blue: [number, number, number] = [30, 90, 230];
          const cx = x * CELL + CELL / 2;
          const cy = y * CELL + CELL / 2;
          for (let d = -1; d <= 0; d++) for (let e = -1; e <= 0; e++) put(cx + d, cy + e, blue);
          const m = t.riverMask;
          for (let k = 0; k <= CELL / 2; k++) {
            for (let d = -1; d <= 0; d++) {
              if (m & 1) put(cx + d, cy - k, blue);
              if (m & 4) put(cx + d, cy + k, blue);
              if (m & 2) put(cx + k, cy + d, blue);
              if (m & 8) put(cx - k, cy + d, blue);
            }
          }
        }
        if (t.special) {
          specials++;
          for (let d = 0; d < 3; d++) for (let e = 0; e < 3; e++) put(x * CELL + 1 + d, y * CELL + 1 + e, [255, 220, 0]);
        }
        if (t.hut) huts++;
      }
    }
    for (const s of starts) {
      for (let py = 2; py < CELL - 2; py++) for (let px = 2; px < CELL - 2; px++) {
        const edge = py === 2 || px === 2 || py === CELL - 3 || px === CELL - 3;
        put(s.x * CELL + px, s.y * CELL + py, edge ? [0, 0, 0] : [230, 30, 30]);
      }
    }
    const base = `${size}-s${seed}-${tag}`;
    fs.writeFileSync(path.join(outDir, `${base}.png`), PNG.sync.write(png));
    const ascii: string[] = [];
    for (let y = 0; y < h; y++) {
      let row = '';
      for (let x = 0; x < w; x++) {
        const t = tiles[y]![x]!;
        const st = starts.some((s) => s.x === x && s.y === y);
        row += st ? '@' : t.river && t.terrain !== 'ocean' ? '~' : ASCII[t.terrain];
      }
      ascii.push(row);
    }
    const land = w * h - (counts.ocean ?? 0);
    // Start quality (21-tile radius, same weights as findStartPositions) + island size.
    const yieldOf = (t: Tile) => {
      const y = TERRAIN_YIELD[t.terrain];
      return y.food * 3 + y.shields * 1.2 + y.trade * 1.2 + (t.river ? 1.5 : 0);
    };
    const island = (sx: number, sy: number) => {
      const seen = new Set<number>([sy * w + sx]);
      const st = [[sx, sy]];
      while (st.length) {
        const [cx, cy] = st.pop()!;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const n = tiles[cy! + dy]?.[cx! + dx];
          if (!n || n.terrain === 'ocean' || seen.has(n.y * w + n.x)) continue;
          seen.add(n.y * w + n.x);
          st.push([n.x, n.y]);
        }
      }
      return seen.size;
    };
    const sq = starts.map((s) => {
      let v = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
        const n = tiles[s.y + dy]?.[s.x + dx];
        if (n) v += yieldOf(n);
      }
      return v;
    });
    const fair = Math.min(...sq) / Math.max(...sq);
    const isl = starts.map((s) => island(s.x, s.y));
    const rs = mapMod.mapRiverStats(map);
    const pct = (k: string) => `${k.slice(0, 4)} ${(((counts[k] ?? 0) / Math.max(1, land)) * 100).toFixed(0)}%`;
    const stat =
      `${base}: land ${((land / (w * h)) * 100).toFixed(0)}% (${land}) | ` +
      ['grassland', 'plains', 'forest', 'hills', 'mountains', 'desert', 'swamp', 'jungle', 'tundra', 'glacier'].map(pct).join(' ') +
      ` | rivers ${rs.components.length} comps [${rs.components.map((c) => c.size).join(',')}] ${riverTiles} tiles | specials ${specials} | starts fair ${(fair * 100).toFixed(0)}% islands [${isl.join(',')}]`;
    fs.writeFileSync(path.join(outDir, `${base}.txt`), `${stat}\n\n${ascii.join('\n')}\n`);
    console.log(stat);
  }
}
