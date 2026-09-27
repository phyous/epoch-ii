/**
 * Self-check for the world generator (src/game/map.ts), on flat and round (MAP-02) maps:
 *  - land fraction matches the Land mass setting; the map rim is ocean (flat map);
 *    round maps: rows 0 / h-1 glacier (MAP-10) behind polar sea, no east/west rim
 *  - seam invariants (round): neighbours / tileAt / A* across x = w-1 ↔ 0, a landmass
 *    across the seam is one continent (counted once), river masks match across the
 *    seam, and the land/sea edge is no rougher at the seam than between other columns
 *  - no 1–2 tile noise islands or 1-tile puddles
 *  - rivers: never on ocean, masks symmetric (N=1 E=2 S=4 W=8), every river reaches
 *    the sea or a lake, sensible count (medium default ≈ 6–12 rivers); a drainage
 *    forest: one downstream flow per tile reaching water (no loops), links = flow edges,
 *    no unlinked side-by-side river tiles, no 2x2 blobs, tributaries exist, and the
 *    flow derived from masks alone (old saves) matches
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
import { tileAt, neighbors, cheb } from '${join(root, 'src/game/geo.ts')}';
import { riverGraph } from '${join(root, 'src/game/rivers.ts')}';
import { continentId } from '${join(root, 'src/game/wonders.ts')}';
import { findPath } from '${join(root, 'src/game/pathfinding.ts')}';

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
const confluences = [];
const lens = [];
const seamStats = { maps: 0, seamLandmasses: 0, seamRivers: 0, seamEdge: 0, innerEdge: 0 };

for (const wrap of [false, true]) {
for (const world of worlds) {
  const wv = resolveWorld(world);
  const wtag = JSON.stringify(world);
  for (const size of sizes) {
    for (const seed of seeds) {
      const tag = (wrap ? 'round ' : 'flat ') + size + ' seed=' + seed + ' ' + wtag;
      const rng = new RNG(seed);
      const map = createMap(size, rng, 8, world, null, wrap);
      const { width: w, height: h, tiles } = map;
      if (!!map.wrap !== wrap) fail(tag + ': map.wrap is ' + map.wrap);
      const T = (x, y) => tileAt(map, x, y) ?? undefined;
      const water = (t) => t.terrain === 'ocean';
      const polar = (y) => wrap && (y === 0 || y === h - 1);
      let land = 0;
      for (const row of tiles) for (const t of row) if (!water(t) && !polar(t.y)) land++;
      const frac = land / (w * h);
      if (Math.abs(frac - LAND[wv.landmass]) > 0.05) fail(tag + ': land ' + (frac * 100).toFixed(1) + '%');
      // Rim: flat maps are ringed by sea; round maps have glacier poles behind polar sea.
      const mx = w >= 32 ? 2 : 1;
      let rimLand = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const t = tiles[y][x];
          if (wrap) {
            if (polar(y) && t.terrain !== 'glacier') rimLand++;
            else if ((y === 1 || y === h - 2) && !water(t)) rimLand++;
          } else if ((x < mx || x >= w - mx || y === 0 || y === h - 1) && !water(t)) rimLand++;
        }
      if (rimLand) fail(tag + ': ' + rimLand + (wrap ? ' polar tile(s) not glacier / polar sea' : ' land tile(s) on the rim'));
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
              if (cy === 0 || cy === h - 1 || (!wrap && (cx === 0 || cx === w - 1))) rim = true;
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
      if (wrap) {
        seamStats.maps++;
        // Neighbours and lookups across the seam.
        const y0 = h >> 1;
        const nb = neighbors(map, 0, y0).map((p) => p.x + ',' + p.y);
        if (!nb.includes((w - 1) + ',' + y0) || !nb.includes((w - 1) + ',' + (y0 - 1)) || nb.length !== 8)
          fail(tag + ': neighbours of (0,' + y0 + ') miss the seam: ' + nb.join(' '));
        if (tileAt(map, -1, y0) !== tiles[y0][w - 1] || tileAt(map, w, y0) !== tiles[y0][0] || tileAt(map, 0, -1) !== null)
          fail(tag + ': tileAt does not wrap x / stop at the poles');
        if (cheb(map, 0, y0, w - 1, y0) !== 1) fail(tag + ': cheb across the seam is not 1');
        const path = findPath(map, w - 1, 1, 1, 1, () => true);
        if (path.length !== 2 || path[0].x !== 0) fail(tag + ': A* from x=' + (w - 1) + ' to x=1 does not cross the seam: ' + JSON.stringify(path));
        // A landmass touching both edge columns is one continent, counted once.
        const polarFree = comp((t) => !water(t) && !polar(t.y), true).length;
        const ids = new Set();
        for (const row of tiles) for (const t of row) if (!water(t) && !polar(t.y)) ids.add(continentId(map, t.x, t.y));
        if (ids.size !== polarFree) fail(tag + ': continent ids ' + ids.size + ' vs landmasses ' + polarFree);
        let spans = false;
        for (let y = 1; y < h - 1 && !spans; y++)
          for (const dy of [-1, 0, 1]) {
            const a = tiles[y][w - 1];
            const b = T(0, y + dy);
            if (b && !water(a) && !water(b) && !polar(b.y)) {
              spans = true;
              if (continentId(map, a.x, a.y) !== continentId(map, b.x, b.y)) fail(tag + ': a landmass across the seam has two continent ids');
              break;
            }
          }
        if (spans) seamStats.seamLandmasses++;
        // Rivers across the seam (mask symmetry below also runs across it).
        for (let y = 0; y < h; y++) if (tiles[y][w - 1].river && tiles[y][w - 1].riverMask & 2 && tiles[y][0].river) seamStats.seamRivers++;
        // Continuity: land/sea changes at the seam vs between neighbouring inner columns.
        let seam = 0;
        let inner = 0;
        for (let y = 2; y < h - 2; y++) {
          if (water(tiles[y][w - 1]) !== water(tiles[y][0])) seam++;
          for (let x = 0; x < w - 1; x++) if (water(tiles[y][x]) !== water(tiles[y][x + 1])) inner++;
        }
        seamStats.seamEdge += seam;
        seamStats.innerEdge += inner / (w - 1);
      }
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
      // Drainage forest: every river tile has one downstream neighbour (riverFlow), the
      // chain reaches water with no loop, links are exactly flow edges, no two river
      // tiles sit side by side unlinked, no 2x2 river blobs, and an old save without
      // riverFlow derives the very same flow at load.
      {
        let noFlow = 0, loops = 0, badLink = 0, side = 0, blobs = 0, derived = 0;
        const flowOf = (t) => t.riverFlow | 0;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const t = tiles[y][x];
            if (!t.river) continue;
            if (![1, 2, 4, 8].includes(flowOf(t))) { noFlow++; continue; }
            let c = t, steps = 0;
            while (c && c.river && steps <= w * h) {
              const d = DIRS.find((q) => q[2] === flowOf(c));
              if (!d) break;
              c = T(c.x + d[0], c.y + d[1]);
              steps++;
            }
            if (!c || !water(c)) loops++;
            for (const [dx, dy, bit] of DIRS) {
              const n = T(x + dx, y + dy);
              const edge = flowOf(t) === bit || (n && n.river && flowOf(n) === opp[bit]);
              if (!!(t.riverMask & bit) !== !!edge) badLink++;
              if (n && n.river && !edge && (bit === 2 || bit === 4)) side++;
            }
            const a = T(x + 1, y), b = T(x, y + 1), d = T(x + 1, y + 1);
            if (a?.river && b?.river && d?.river) blobs++;
          }
        const copy = { width: w, height: h, wrap: map.wrap, tiles: tiles.map((r) => r.map((t) => ({ ...t, riverFlow: undefined }))) };
        const g = riverGraph(copy);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (tiles[y][x].river && g.flow[y * w + x] !== flowOf(tiles[y][x])) derived++;
        if (noFlow) fail(tag + ': ' + noFlow + ' river tile(s) without a downstream flow');
        if (loops) fail(tag + ': ' + loops + ' river tile(s) whose flow never reaches water (loop / dead end)');
        if (badLink) fail(tag + ': ' + badLink + ' river link(s) that are not flow edges');
        if (side) fail(tag + ': ' + side + ' unlinked side-by-side river pair(s)');
        if (blobs) fail(tag + ': ' + blobs + ' 2x2 river blob(s)');
        if (derived) fail(tag + ': ' + derived + ' flow(s) differ when derived from masks (old save)');
        let conf = 0;
        for (let i = 0; i < w * h; i++) if (g.acc[i] > 1 && [0, 1, 2, 3].filter((d) => { const n = T((i % w) + DIRS[d][0], Math.floor(i / w) + DIRS[d][1]); return n && n.river && g.mask[i] & DIRS[d][2] && flowOf(n) === opp[DIRS[d][2]]; }).length >= 2) conf++;
        confluences.push(conf);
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
          if (cheb(map, starts[i].x, starts[i].y, starts[j].x, starts[j].y) < 3)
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
      const again = createMap(size, new RNG(seed), 8, world, null, wrap);
      const sig = (m) => m.tiles.map((r) => r.map((t) => t.terrain[0] + (t.river ? t.riverMask : '') + (t.special ?? '')).join('')).join('');
      if (sig(again) !== sig(createMap(size, new RNG(seed), 8, world, null, wrap))) fail(tag + ': not deterministic');
    }
  }
}
}
// Seam summary: some maps really do have land and rivers across the seam, and the
// coastline is as smooth there as anywhere (noise and plates sampled on a cylinder).
{
  const ratio = seamStats.seamEdge / Math.max(1, seamStats.innerEdge);
  console.log('seam: ' + seamStats.maps + ' round maps, ' + seamStats.seamLandmasses + ' with land across the seam, ' + seamStats.seamRivers + ' river link(s) across it; land/sea edges at the seam vs an inner column pair: ' + ratio.toFixed(2) + 'x');
  if (seamStats.seamLandmasses < 10) fail('too few round maps have land across the seam (' + seamStats.seamLandmasses + ')');
  if (ratio > 1.6) fail('the seam is ' + ratio.toFixed(2) + 'x rougher than other columns (noise not continuous?)');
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
        if (d.map) delete d.map.wrap; // before round worlds
        store[k] = JSON.stringify(d);
      }
    } catch {}
  }
  const old = Game.tryLoad();
  if (old && !same(old.config.world, DEFAULT_WORLD)) fail('old save world defaults: ' + JSON.stringify(old.config.world));
  if (!old) console.log('(old-save check skipped: save format is not plain JSON)');
  // Saves from before round worlds (no map.wrap) load flat; new games are round.
  if (old && old.map.wrap) fail('an old save without map.wrap loaded as a round world');
  if (!g.map.wrap) fail('new games should be round worlds (MAP-02)');
  const flatG = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 5, rules: { flatWorld: true } });
  if (flatG.map.wrap) fail('the Flat World rule should make a flat map');
  g.save();
  const back = Game.tryLoad();
  if (!back || !back.map.wrap) fail('a round world lost map.wrap on save/load');
  const def = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 9 });
  if (!same(def.config.world, DEFAULT_WORLD)) fail('missing world should resolve to defaults');
  console.log('config.world: resolved ' + JSON.stringify(wv) + ', saved + loaded OK');
}

const avg = mediumRivers.reduce((a, b) => a + b, 0) / Math.max(1, mediumRivers.length);
console.log('medium default rivers per map: [' + mediumRivers.join(',') + '] avg ' + avg.toFixed(1));
if (avg < 6 || avg > 12) fail('medium river count avg ' + avg.toFixed(1) + ' (want 6–12)');
lens.sort((a, b) => a - b);
console.log('river network length (tiles): min ' + lens[0] + ', median ' + lens[lens.length >> 1] + ', max ' + lens[lens.length - 1]);
console.log('confluences per map: avg ' + (confluences.reduce((a, b) => a + b, 0) / Math.max(1, confluences.length)).toFixed(1));
if (!confluences.some((c) => c > 0)) fail('no river ever has a tributary');
if (failed) {
  console.error(failed + ' map check(s) failed');
  process.exit(1);
}
console.log('All map checks passed (' + 2 * worlds.length * sizes.length * seeds.length + ' maps, flat + round).');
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
