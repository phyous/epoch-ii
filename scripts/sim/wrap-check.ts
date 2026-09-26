// Engine checks for round worlds (MAP-02): moves, paths, goto, vision, zones of
// control, city radius, continents, trade distance, nukes, pollution and save/load
// across the east–west seam, plus a Flat World control where the edge stays hard.
//   npx tsx scripts/sim/wrap-check.ts
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { declareWar } from '../../src/game/diplomacy';
import { workedTiles, listWorkCandidates } from '../../src/game/economy';
import { continentId } from '../../src/game/wonders';
import { tradeDistance } from '../../src/game/trade';
import { countCivPollution } from '../../src/game/pollution';
import { landDistanceField } from '../../src/game/aiNav';
import { cheb, dxw, tileAt, wrapX, neighbors, wrapCamX, forEachInRadius } from '../../src/game/geo';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}
function section(t: string): void {
  console.log(`-- ${t}`);
}

/** 20×16 duel arena, all grassland, every unit and city cleared. Round unless `flat`. */
function board(flat = false): { g: Game; p: number; e: number; W: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', rules: { flatWorld: flat } });
  const p = 0;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  g.units = [];
  g.cities = [];
  g.cityNameIdx = g.cityNameIdx.map(() => 0);
  for (const row of g.map.tiles) {
    for (const t of row) {
      t.terrain = 'grassland';
      t.river = false;
      t.riverMask = 0;
      t.road = false;
      t.rail = false;
      t.improvement = null;
      t.special = null;
      t.hut = false;
      t.pollution = false;
      for (let i = 0; i < t.explored.length; i++) {
        t.explored[i] = true;
        t.visible[i] = false;
      }
    }
  }
  return { g, p, e, W: g.map.width };
}

section('geometry helpers');
{
  const round = { width: 20, height: 10, wrap: true };
  const flat = { width: 20, height: 10 };
  check('wrapX folds both ways', wrapX(round, -1) === 19 && wrapX(round, 20) === 0 && wrapX(round, 45) === 5 && wrapX(flat, -1) === -1);
  check('dxw is the short signed way round', dxw(round, 19, 0) === 1 && dxw(round, 0, 19) === -1 && dxw(round, 2, 12) === 10 && dxw(flat, 19, 0) === -19);
  check('cheb across the seam', cheb(round, 19, 3, 0, 3) === 1 && cheb(round, 18, 3, 1, 5) === 3 && cheb(flat, 19, 3, 0, 3) === 19);
  check('neighbours of a seam tile wrap; poles do not', neighbors(round, 0, 5).length === 8 && neighbors(round, 0, 0).length === 5 && neighbors(flat, 0, 5).length === 5);
  check('camera wraps (round) / clamps (flat)', wrapCamX(round, -0.5) === 19.5 && wrapCamX(round, 20.25) === 0.25 && wrapCamX(flat, -3) === 0 && wrapCamX(flat, 25) === 19);
  const { g } = board();
  let n = 0;
  forEachInRadius(g.map, 0, 5, 12, () => n++);
  check('a radius wider than a small round map visits each column once', n === g.map.width * g.map.height, `${n} tiles`);
}

section('moves across the seam');
{
  const { g, p, W } = board();
  const u = g.spawnUnit(p, 'warrior', W - 1, 6);
  g.tryMoveOrAttack(u, W, 6);
  check('unit on x=W-1 ordered east (x=W) steps onto x=0', u.x === 0 && u.y === 6, `at (${u.x},${u.y})`);
  u.movesLeft = 1;
  g.tryMoveOrAttack(u, -1, 7);
  check('unit on x=0 ordered south-west steps onto (W-1, 7)', u.x === W - 1 && u.y === 7, `at (${u.x},${u.y})`);
  u.movesLeft = 1;
  g.moveUnit(u, 0, 8);
  check('moveUnit to canonical (0, y+1) from x=W-1 is one adjacent step', u.x === 0 && u.y === 8 && u.movesLeft === 0);
  const s = g.spawnUnit(p, 'settler', W - 2, 3);
  const path = g.findUnitPath(s, 1, 3);
  check('A* goes the short way across the seam', path.length === 3 && path[0]!.x === W - 1 && path[1]!.x === 0 && path[2]!.x === 1, JSON.stringify(path));
  const hints = g.moveAttackHints(g.spawnUnit(p, 'warrior', 0, 10));
  check('move hints include the tiles over the seam', hints.move.some((t) => t.x === W - 1 && t.y === 10) && hints.move.every((t) => t.x >= 0 && t.x < W));
}

section('goto across the seam');
{
  const { g, p, W } = board();
  const u = g.spawnUnit(p, 'horseman', W - 3, 4);
  const ok = g.setGoto(u, 2, 4);
  let guard = 0;
  while ((u.x !== 2 || u.y !== 4) && guard++ < 6) {
    u.movesLeft = g.getUnitType(u.typeId).moves;
    g.advanceGoto(u);
  }
  check('goto from x=W-3 to x=2 arrives in 5 tiles of travel', ok && u.x === 2 && u.y === 4 && guard <= 3, `at (${u.x},${u.y}) after ${guard} turn(s)`);
}

section('vision across the seam');
{
  const { g, p, W } = board();
  for (const row of g.map.tiles) for (const t of row) t.explored[p] = false;
  g.spawnUnit(p, 'warrior', 0, 8);
  g.refreshVision(p);
  const seen = (x: number, y: number) => !!tileAt(g.map, x, y)?.visible[p];
  check('a unit on x=0 sees x=W-1 across the seam', seen(W - 1, 8) && seen(W - 1, 7) && seen(W - 1, 9));
  check('… and not the far side of the map', !seen(W >> 1, 8));
  check('seen tiles are explored', !!g.map.tiles[8]![W - 1]!.explored[p]);
}

section('zones of control across the seam');
{
  const { g, p, e, W } = board();
  declareWar(g.civs[p]!, g.civs[e]!, g as never);
  g.spawnUnit(e, 'warrior', W - 1, 6);
  const zoc = g.enemyZocTiles(p);
  check('an enemy on x=W-1 exerts ZOC on x=0', zoc.has(`0,6`) && zoc.has(`0,5`) && zoc.has(`0,7`), [...zoc].filter((k) => k.startsWith('0,')).join(' '));
  const a = g.spawnUnit(p, 'warrior', 0, 5);
  check('ZOC blocks a zone-to-zone step on the far side of the seam', g.zocBlocks(a, 0, 5, 0, 6, zoc));
  const atk = g.moveAttackHints(g.spawnUnit(p, 'warrior', 0, 7));
  check('attack hint on the enemy across the seam', atk.attack.some((t) => t.x === W - 1 && t.y === 6));
}

section('city radius across the seam');
{
  const { g, p, W } = board();
  const s = g.spawnUnit(p, 'settler', 0, 7);
  g.foundCity(s);
  const c = g.cities[0]!;
  c.size = 8;
  const cand = listWorkCandidates(c, g.map);
  const xs = new Set(cand.map((t) => t.tile.x));
  check('21-tile radius around a city on x=0 is complete (20 workable)', cand.length === 20, `${cand.length}`);
  check('… and reaches x=W-1 and x=W-2', xs.has(W - 1) && xs.has(W - 2) && ![...xs].some((x) => x > 2 && x < W - 2));
  const worked = workedTiles(c, g.map);
  check('worked tiles are real tiles (wrapped)', worked.every((t) => t.x >= 0 && t.x < W) && worked.length === 1 + Math.min(8, c.worked.length));
  check('tileOwner across the seam', g.tileOwner(W - 2, 7) === p && g.tileOwner(W - 3, 7) === null);
  const t = g.map.tiles[6]![W - 1]!;
  t.pollution = true;
  check('pollution radius counts a tile across the seam', countCivPollution(g.map, g.cities, p) === 1);
  // A second city across the seam is too close, same as anywhere else.
  const s2 = g.spawnUnit(p, 'settler', W - 1, 7);
  check('city spacing measures across the seam', !g.canFoundCity(s2));
}

section('continents, distance fields and trade across the seam');
{
  const { g, p, W } = board();
  for (const row of g.map.tiles) for (const t of row) if (t.x > 3 && t.x < W - 4) t.terrain = 'ocean';
  check('one landmass across the seam has one continent id', continentId(g.map, 1, 5) === continentId(g.map, W - 2, 5) && continentId(g.map, 1, 5) >= 0);
  const f = landDistanceField(g, p, W - 2, 5, 20);
  check('land distance field walks across the seam', f[5 * W + 1]! <= 3 && f[5 * W + 1]! > 0, `${f[5 * W + 1]}`);
  const a = g.spawnUnit(p, 'settler', 1, 3);
  g.foundCity(a);
  const b = g.spawnUnit(p, 'settler', W - 3, 10);
  g.foundCity(b);
  const [c1, c2] = g.cities;
  check('trade distance goes the short way', tradeDistance(c1!, c2!, g.map) === 7, `${tradeDistance(c1!, c2!, g.map)}`);
}

section('nukes across the seam');
{
  const { g, p, e, W } = board();
  const v = g.spawnUnit(e, 'warrior', W - 1, 6);
  g.detonateNuke(0, 6, p);
  check('a blast on x=0 hits the unit on x=W-1', !g.units.includes(v));
}

section('save / load');
{
  const { g, p, W } = board();
  const u = g.spawnUnit(p, 'warrior', W - 1, 6);
  g.tryMoveOrAttack(u, W, 6);
  const data = JSON.parse(JSON.stringify(g.serialize()));
  check('round worlds save map.wrap', data.map.wrap === true);
  g.save();
  const g2 = Game.tryLoad();
  check('… and load round, with the unit still on x=0', !!g2?.map.wrap && !!g2?.units.some((x) => x.x === 0 && x.y === 6));
  // A save from before round worlds (no map.wrap) loads flat.
  for (const k of [...store.keys()]) {
    try {
      const d = JSON.parse(store.get(k)!);
      if (d?.map) {
        delete d.map.wrap;
        store.set(k, JSON.stringify(d));
      }
    } catch {
      /* not a save */
    }
  }
  const g3 = Game.tryLoad();
  check('a save from before round worlds loads flat', !!g3 && !g3.map.wrap);
}

section('Flat World control');
{
  const { g, p, W } = board(true);
  check('Flat World rule makes a flat map', !g.map.wrap);
  const u = g.spawnUnit(p, 'warrior', W - 1, 6);
  g.tryMoveOrAttack(u, W, 6);
  check('east edge is hard', u.x === W - 1);
  const s = g.spawnUnit(p, 'settler', W - 2, 3);
  const path = g.findUnitPath(s, 1, 3);
  check('A* goes the long way', path.length === W - 3, `${path.length}`);
  const fresh = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 2 });
  check('new games are round worlds', !!fresh.map.wrap && fresh.map.tiles[0]!.every((t) => t.terrain === 'glacier'));
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll wrap checks passed.');
process.exit(failed ? 1 : 0);
