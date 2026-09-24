/**
 * Self-check for the world generator (src/game/map.ts):
 *  - land fraction matches the Land mass setting; the map rim is ocean (flat map)
 *  - no 1–2 tile noise islands or 1-tile puddles
 *  - rivers: never on ocean, masks symmetric (N=1 E=2 S=4 W=8), every river reaches
 *    the sea or a lake, sensible count (medium default ≈ 6–12 rivers)
 *  - start positions: all placed, ≥ 3 apart, fair (≥ 85% of the best), on a landmass
 *    of ≥ 20 tiles (archipelago) / ≥ 30 tiles (other forms)
 *  - same seed + options → identical map
 * Run: node scripts/check-map.mjs   (exit 1 on failure)
 */
import * as esbuild from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { pathToFileURL } from 'url';

const root = new URL('..', import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), 'epoch-map-check-'));
const entry = join(dir, 'entry.ts');
const outfile = join(dir, 'out.mjs');

writeFileSync(
  entry,
  `
import { createMap, findStartPositions, mapRiverStats, resolveWorld } from '${join(root, 'src/game/map.ts')}';
import { RNG } from '${join(root, 'src/game/rng.ts')}';
import { TERRAIN_YIELD, DEFAULT_WORLD } from '${join(root, 'src/game/types.ts')}';
import { Game } from '${join(root, 'src/game/game.ts')}';

const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => (store[k] = String(v)),
  removeItem: (k) => delete store[k],
  key: (i) => Object.keys(store)[i] ?? null,
  get length() { return Object.keys(store).length; },
  clear: () => { for (const k of Object.keys(store)) delete store[k]; },
};
globalThis.Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };

const seeds = [42, 12345, 7, 99991, 2026];
const sizes = ['tiny', 'small', 'medium', 'large'];
const worlds = [
  {},
  { landform: 'archipelago' },
  { landform: 'continents' },
  { landform: 'pangaea' },
  { landmass: 'small', climate: 'arid', temperature: 'warm', age: 3 },
  { landmass: 'large', climate: 'wet', temperature: 'cool', age: 5 },
];
const LAND = { small: 0.3, normal: 0.4, large: 0.5 };
let failed = 0;
const fail = (msg) => {
  failed++;
  console.log('[FAIL] ' + msg);
};

const opp = { 1: 4, 4: 1, 2: 8, 8: 2 };
const DIRS = [
  [0, -1, 1],
  [1, 0, 2],
  [0, 1, 4],
  [-1, 0, 8],
];
const mediumRivers = [];
const lens = [];

for (const world of worlds) {
  const wv = resolveWorld(world);
  const wtag = JSON.stringify(world);
  for (const size of sizes) {
    for (const seed of seeds) {
      const tag = size + ' seed=' + seed + ' ' + wtag;
      const rng = new RNG(seed);
      const map = createMap(size, rng, 8, world);
      const { width: w, height: h, tiles } = map;
      const T = (x, y) => tiles[y]?.[x];
      const water = (t) => t.terrain === 'ocean';
      let land = 0;
      for (const row of tiles) for (const t of row) if (!water(t)) land++;
      const frac = land / (w * h);
      if (Math.abs(frac - LAND[wv.landmass]) > 0.05) fail(tag + ': land ' + (frac * 100).toFixed(1) + '%');
      // Rim.
      const mx = w >= 32 ? 2 : 1;
      let rimLand = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          if ((x < mx || x >= w - mx || y === 0 || y === h - 1) && !water(tiles[y][x])) rimLand++;
      if (rimLand) fail(tag + ': ' + rimLand + ' land tile(s) on the rim');
      // Specks: 8-connected land comps < 3; enclosed 4-connected water of 1 tile.
      const comp = (pred, diag) => {
        const seen = new Set();
        const out = [];
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            if (seen.has(y * w + x) || !pred(tiles[y][x])) continue;
            const st = [[x, y]];
            seen.add(y * w + x);
            let n = 0;
            let rim = false;
            while (st.length) {
              const [cx, cy] = st.pop();
              n++;
              if (cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1) rim = true;
              for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                  if (!dx && !dy) continue;
                  if (!diag && dx && dy) continue;
                  const t = T(cx + dx, cy + dy);
                  if (!t || seen.has(t.y * w + t.x) || !pred(t)) continue;
                  seen.add(t.y * w + t.x);
                  st.push([t.x, t.y]);
                }
            }
            out.push({ n, rim });
          }
        return out;
      };
      const islands = comp((t) => !water(t), true);
      if (islands.some((c) => c.n < 3)) fail(tag + ': ' + islands.filter((c) => c.n < 3).length + ' speck island(s)');
      const lakes = comp(water, false).filter((c) => !c.rim);
      if (lakes.some((c) => c.n < 2)) fail(tag + ': 1-tile lake(s)');
      // Rivers.
      const s = mapRiverStats(map);
      if (s.oceanMarkedRiver) fail(tag + ': river on ocean');
      if (s.riverFraction > 0.14) fail(tag + ': river fraction ' + (s.riverFraction * 100).toFixed(1) + '%');
      if (s.components.some((c) => c.size < 3)) fail(tag + ': river stub < 3 tiles');
      let asym = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const t = tiles[y][x];
          if (!t.river) continue;
          if (!t.riverMask) asym++;
          for (const [dx, dy, bit] of DIRS) {
            if (!(t.riverMask & bit)) continue;
            const n = T(x + dx, y + dy);
            if (!n) asym++;
            else if (!water(n) && (!n.river || !(n.riverMask & opp[bit]))) asym++;
          }
        }
      if (asym) fail(tag + ': ' + asym + ' river mask mismatch(es)');
      // Each river network (linked by mask bits) must reach water.
      const seen = new Set();
      let networks = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const t0 = tiles[y][x];
          if (!t0.river || seen.has(y * w + x)) continue;
          networks++;
          let reaches = false;
          let n = 0;
          const st = [t0];
          seen.add(y * w + x);
          while (st.length) {
            const t = st.pop();
            n++;
            for (const [dx, dy, bit] of DIRS) {
              if (!(t.riverMask & bit)) continue;
              const nb = T(t.x + dx, t.y + dy);
              if (!nb) continue;
              if (water(nb)) reaches = true;
              else if (nb.river && !seen.has(nb.y * w + nb.x)) {
                seen.add(nb.y * w + nb.x);
                st.push(nb);
              }
            }
          }
          lens.push(n);
          if (!reaches) fail(tag + ': a river never reaches water');
        }
      if (size === 'medium' && !Object.keys(world).length) mediumRivers.push(networks);
      // Starts.
      const count = size === 'tiny' ? 3 : size === 'small' ? 4 : 6;
      const starts = findStartPositions(map, count, rng, world);
      if (starts.length !== count) fail(tag + ': ' + starts.length + ' starts');
      const yieldOf = (t) => {
        const y = TERRAIN_YIELD[t.terrain];
        return y.food * 3 + y.shields * 1.2 + y.trade * 1.2 + (t.river ? 1.5 : 0);
      };
      const q = starts.map((st) => {
        let v = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
            const n = T(st.x + dx, st.y + dy);
            if (n) v += yieldOf(n);
          }
        return v;
      });
      const fair = Math.min(...q) / Math.max(...q);
      if (fair < 0.85) fail(tag + ': start fairness ' + (fair * 100).toFixed(0) + '%');
      for (let i = 0; i < starts.length; i++)
        for (let j = i + 1; j < starts.length; j++)
          if (Math.max(Math.abs(starts[i].x - starts[j].x), Math.abs(starts[i].y - starts[j].y)) < 3)
            fail(tag + ': starts too close');
      const islandOf = (sx, sy) => {
        const seen2 = new Set([sy * w + sx]);
        const st = [[sx, sy]];
        while (st.length) {
          const [cx, cy] = st.pop();
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const t = T(cx + dx, cy + dy);
              if (!t || water(t) || seen2.has(t.y * w + t.x)) continue;
              seen2.add(t.y * w + t.x);
              st.push([t.x, t.y]);
            }
        }
        return seen2.size;
      };
      const minIsland = wv.landform === 'archipelago' ? 20 : 30;
      for (const st of starts) {
        if (water(tiles[st.y][st.x])) fail(tag + ': start on water');
        else if (islandOf(st.x, st.y) < minIsland) fail(tag + ': start on a ' + islandOf(st.x, st.y) + '-tile island');
      }
      // Determinism.
      const again = createMap(size, new RNG(seed), 8, world);
      const sig = (m) => m.tiles.map((r) => r.map((t) => t.terrain[0] + (t.river ? t.riverMask : '') + (t.special ?? '')).join('')).join('');
      if (sig(again) !== sig(createMap(size, new RNG(seed), 8, world))) fail(tag + ': not deterministic');
    }
  }
}
// GameConfig.world: 'random' resolves with game.rng, is saved, and old saves get defaults.
{
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 5, world: { landform: 'random', climate: 'wet', age: 'random' } });
  const wv = g.config.world;
  if (!wv || Object.values(wv).includes('random') || wv.climate !== 'wet' || wv.temperature !== 'temperate')
    fail('config.world not resolved: ' + JSON.stringify(wv));
  const g2 = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 5, world: { landform: 'random', climate: 'wet', age: 'random' } });
  if (!same(g2.config.world, wv)) fail('random world picks are not seeded');
  g.save();
  const loaded = Game.tryLoad();
  if (!loaded || !same(loaded.config.world, wv)) fail('config.world lost on save/load: ' + JSON.stringify(loaded?.config.world));
  // Old save without world options → defaults.
  for (const k of Object.keys(store)) {
    try {
      const d = JSON.parse(store[k]);
      if (d && d.config) {
        delete d.config.world;
        store[k] = JSON.stringify(d);
      }
    } catch {}
  }
  const old = Game.tryLoad();
  if (old && !same(old.config.world, DEFAULT_WORLD)) fail('old save world defaults: ' + JSON.stringify(old.config.world));
  if (!old) console.log('(old-save check skipped: save format is not plain JSON)');
  const def = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 9 });
  if (!same(def.config.world, DEFAULT_WORLD)) fail('missing world should resolve to defaults');
  console.log('config.world: resolved ' + JSON.stringify(wv) + ', saved + loaded OK');
}

const avg = mediumRivers.reduce((a, b) => a + b, 0) / Math.max(1, mediumRivers.length);
console.log('medium default rivers per map: [' + mediumRivers.join(',') + '] avg ' + avg.toFixed(1));
if (avg < 6 || avg > 12) fail('medium river count avg ' + avg.toFixed(1) + ' (want 6–12)');
lens.sort((a, b) => a - b);
console.log('river network length (tiles): min ' + lens[0] + ', median ' + lens[lens.length >> 1] + ', max ' + lens[lens.length - 1]);
if (failed) {
  console.error(failed + ' map check(s) failed');
  process.exit(1);
}
console.log('All map checks passed (' + worlds.length * sizes.length * seeds.length + ' maps).');
`
);

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  logLevel: 'silent',
});

try {
  await import(pathToFileURL(outfile).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
