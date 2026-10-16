// GOTO-UNEXPLORED-WANDERS (QA b176, T5–T34): a Warrior sent by Goto to an unexplored tile
// across water walked the coast for 29 turns, ever further from its goal, still on Goto.
//   bundle with esbuild and run with node (or npx tsx scripts/sim/goto-unexplored-check.ts)
// Goto still plans optimistically through the unknown and re-plans as tiles are revealed
// (Civ II); a route through the unknown that brings the unit no closer for a few turns is
// given up with a message. Reachable goals (unknown or known land) are still reached.
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}

/** A 32x24 round world, all ocean and unexplored; island A (x 12–27, y 7–21), island B (x 4–7, y 2–5). */
function world(exploreA = false) {
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7, barbarians: 'off' } as any);
  const m = g.map;
  for (const row of m.tiles) for (const t of row) Object.assign(t, { terrain: 'ocean', improvement: null, special: null, river: false, road: false, rail: false, hut: false, explored: t.explored.map(() => false) });
  const land = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m.tiles[y]![x]!.terrain = 'grassland';
  };
  land(12, 27, 7, 21);
  land(4, 7, 2, 5);
  if (exploreA) for (let y = 6; y <= 22; y++) for (let x = 11; x <= 28; x++) m.tiles[y]![x]!.explored[0] = true;
  g.units = [];
  g.cities = [];
  const u = g.spawnUnit(0, 'warrior', 22, 15);
  for (let y = 14; y <= 16; y++) for (let x = 21; x <= 23; x++) m.tiles[y]![x]!.explored[0] = true;
  return { g, u };
}
/** One turn of standing orders for the unit (fresh moves, Goto, then the turn advances). */
function run(g: Game, u: any, max = 60) {
  const trail: string[] = [];
  let t = 0;
  for (; t < max && u.orders === 'goto'; t++) {
    g.turn++;
    u.movesLeft = g.unitMoveAllowance(u);
    g.advanceGoto(u);
    trail.push(`${u.x},${u.y}:${u.gotoPath?.length ?? 0}`);
  }
  return { turns: t, trail: trail.join(' ') };
}

{
  // QA: the goal is unexplored land on another island, across water to the north-west.
  const { g, u } = world();
  check('setup: Goto into the unknown is accepted (optimistic route)', g.setGoto(u, 5, 3));
  const r = run(g, u);
  const log = g.logEntries.map((e: any) => e.text as string);
  check('GOTO-UNEXPLORED-WANDERS: the unit gives up within 16 turns instead of circling the island (base: still on Goto after 60)', u.orders !== 'goto' && r.turns <= 16, `${r.turns} turns: ${r.trail}`);
  check('the player is told it gave up, and why', log.some((t) => /^Warrior gave up its Goto to \(5,3\): no way there has turned up through the unexplored land\.$/.test(t)), log.slice(-2).join(' | '));
  check('the blocked-move hint names the reason', /unexplored land/.test(String((g as any).lastMoveBlock?.reason ?? '')), String((g as any).lastMoveBlock?.reason));
}

{
  // A reachable goal in the unknown (the far corner of the same island) is still reached.
  const { g, u } = world();
  g.setGoto(u, 13, 8);
  const r = run(g, u);
  check('a reachable unexplored goal is reached', u.x === 13 && u.y === 8 && u.orders !== 'goto', `${r.turns} turns: ${r.trail}`);
}

{
  // An unexplored lake across the straight line: the detour round it is still followed.
  const { g, u } = world();
  for (let y = 9; y <= 14; y++) for (let x = 15; x <= 20; x++) g.map.tiles[y]![x]!.terrain = 'ocean';
  g.setGoto(u, 13, 8);
  const r = run(g, u);
  check('a detour round an unexplored lake still arrives', u.x === 13 && u.y === 8, `${r.turns} turns: ${r.trail}`);
}

{
  // A long route over known land is always followed to the end.
  const { g, u } = world(true);
  g.setGoto(u, 12, 7);
  const r = run(g, u);
  check('a known-land route is followed to the end', u.x === 12 && u.y === 7, `${r.turns} turns: ${r.trail}`);
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
