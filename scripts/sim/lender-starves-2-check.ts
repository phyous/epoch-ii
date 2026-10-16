// LENDER-STARVES-STILL / TILE-PINGPONG (QA prod replay of b175-34-end on #121, T408–T420).
//   /tmp/rs/run.sh scripts/sim/lender-starves-2-check.ts   (esbuild bundle + node)
// Reconstructs the Nottingham / Liverpool / Canterbury / London overlap from QA's notes
// (/workspace/pr121-prod-notes.md) as it stood at T410: Canterbury works two of Nottingham's
// irrigated grasslands, Liverpool its spice swamp and a forest, none of it recorded as a
// borrow; an Egyptian unit comes and goes on London's irrigated grassland. Then 12 turns.
// Uses only APIs that exist on 904115a (before #121) too, so the same scenario runs there:
// `--summary` prints the end sizes and total food as JSON.
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { calcCityYield } from '../../src/game/economy';
import type { City } from '../../src/game/types';

const SUMMARY = process.argv.includes('--summary');
let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (!SUMMARY) console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}

const g = new Game({ mapSize: 'medium', difficulty: 'prince', playerCivId: 0, seed: 7, barbarians: 'off' } as any);
const civ = g.civs[0]!;
civ.government = 'monarchy' as any;
civ.anarchyTurns = 0;
civ.luxRate = 0;
const foe = g.civs[1]!;
civ.atWar = (civ.atWar ?? []).filter((id) => id !== 1);
foe.atWar = (foe.atWar ?? []).filter((id) => id !== 0);
// London at (X, Y); everything within the painted box is ours alone.
const X = 15;
const Y = 15;
g.cities = g.cities.filter((c) => c.civId !== 0);
g.cities = g.cities.filter((c) => Math.abs(c.x - X - 5) > 9 || Math.abs(c.y - Y) > 8);
g.units = g.units.filter((u) => u.civId !== 0 && (Math.abs(u.x - X - 5) > 9 || Math.abs(u.y - Y) > 8));
const tileAt = (dx: number, dy: number) => g.map.tiles[Y + dy]![X + dx]!;
const set = (dx: number, dy: number, terrain: string, irrigated = false, special: string | null = null) =>
  Object.assign(tileAt(dx, dy), { terrain, improvement: irrigated ? 'irrigation' : null, road: irrigated, rail: false, pollution: false, fallout: false, special, river: false, riverMask: 0 });
for (let dy = -6; dy <= 5; dy++) for (let dx = -3; dx <= 12; dx++) set(dx, dy, 'forest');
// Food land (offsets from London). Shared L–C: (2,1) (1,2) (2,2)? ; shared C–N: (4,1) (5,1);
// shared N–V: the spice swamp (7,-1) and a forest (8,-1).
const GRASS: [number, number][] = [
  // London's own
  [-1, -1], [0, -1], [1, 0], [1, 1], [0, 1],
  // London/Canterbury overlap (London's tile Canterbury works)
  [2, 1],
  // Canterbury's own
  [3, 3], [3, 4],
  // Canterbury/Nottingham overlap (Nottingham's irrigated grasslands)
  [4, 1], [5, 1],
  // Nottingham's own
  [6, 1],
  // Liverpool's own
  [9, -3], [10, -3], [9, -4],
];
for (const [dx, dy] of GRASS) set(dx, dy, 'grassland', true);
set(7, -1, 'swamp', false, 'spice');
for (const c of [[0, 0], [3, 2], [6, 0], [8, -3]]) set(c[0]!, c[1]!, 'grassland', true);

const mk = (name: string, dx: number, dy: number, size: number, worked: [number, number][], extra: Partial<City> = {}): City => {
  const c = g.spawnCity(0, X + dx, Y + dy);
  Object.assign(c, {
    name, size, food: 0,
    worked: worked.map(([ax, ay]) => ({ dx: ax - dx, dy: ay - dy })),
    specialists: { entertainer: Math.max(0, size - worked.length), taxman: 0, scientist: 0 },
    buildings: ['temple', 'marketplace', 'colosseum', 'cathedral', 'granary', 'aqueduct'],
    production: 'coinage', queue: [], tradeRoutes: [], ...extra,
  });
  return c;
};
// T410 as QA saw it.
const london = mk('London', 0, 0, 12, [[-1, -1], [0, -1], [1, 0], [1, 1], [0, 1], [1, -1], [-1, 0], [-1, 1], [0, 2], [-2, 0], [2, 0], [-1, -2]], { buildings: ['palace', 'temple', 'marketplace', 'colosseum', 'cathedral', 'granary', 'aqueduct'] });
const cant = mk('Canterbury', 3, 2, 7, [[2, 1], [3, 3], [4, 1], [5, 1], [4, 2], [4, 3], [2, 3]]);
const nott = mk('Nottingham', 6, 0, 7, [[6, 1], [7, 0], [5, 0], [6, -1], [5, -1], [6, 2], [7, 1]]);
const liv = mk('Liverpool', 8, -3, 3, [[7, -1], [8, -1], [9, -3]]);
const CITIES = [london, cant, nott, liv];
// `--reverse`: the same world with the cities listed the other way round (turn order); the
// rebalance is one global pass, so the summary must be identical.
if (process.argv.includes('--reverse')) g.cities.reverse();
g.installRules();
for (const c of CITIES) g.refreshCityMood(c);
const food = (c: City) => calcCityYield(c, g.map, civ, g.capitalDistance(c), g.cities).food;
const owner = (dx: number, dy: number) => CITIES.find((c) => c.worked.some((o) => c.x + o.dx === X + dx && c.y + o.dy === Y + dy))?.name ?? '-';

// The Egyptian unit on London's irrigated grassland (1,1): there T409–T410, gone T411–T417,
// back T418, gone T419, back T420 (QA's "Cannot be worked" log). Pinned in place while there.
const unit = g.spawnUnit(1, 'warrior', X + 22, Y);
const anyG = g as any;
const reset = anyG.resetUnitMoves.bind(g);
anyG.resetUnitMoves = (u: any, ai: boolean) => {
  reset(u, ai);
  if (u.id === unit.id) u.movesLeft = 0;
};
const PARK = { x: X + 22, y: Y + 8 };
const there = (t: number) => t <= 410 || t === 418 || t === 420;
const place = (t: number) => {
  const p = there(t) ? { x: X + 1, y: Y + 1 } : PARK;
  unit.x = p.x;
  unit.y = p.y;
};

if (!SUMMARY) {
  console.log('start', CITIES.map((c) => `${c.name} ${c.size} food ${food(c)}`).join(' | '));
  console.log('Nottingham grasslands (4,1) (5,1) worked by', owner(4, 1), owner(5, 1), '; spice swamp by', owner(7, -1));
}
let lines: string[] = [];
for (const k of ['log', 'logQuiet']) {
  const orig = anyG[k].bind(g);
  anyG[k] = (text: string, ...rest: any[]) => {
    lines.push(text);
    return orig(text, ...rest);
  };
}
const rows: string[] = [];
const sizes: Record<string, number[]> = {};
let borrowerLent = '';
const owners: string[] = [];
const takes: number[] = [];
const gives: number[] = [];
for (let t = 409; t <= 420; t++) {
  place(t);
  lines = [];
  g.endTurn();
  place(t + 1 <= 420 ? t + 1 : t);
  const shown = lines.filter((s: string) => /London|Canterbury|Nottingham|Liverpool/.test(s) && /tile|starv|grow|grew|citizens/i.test(s));
  for (const c of CITIES) (sizes[c.name] ??= []).push(c.size);
  owners.push(owner(2, 1));
  takes.push(shown.filter((x) => /taken over|lent a tile/.test(x)).length);
  gives.push(shown.filter((x) => /gave (its borrowed|the) tile back|took back|works its tile again/.test(x)).length);
  // A city that holds a tile from a neighbour's radius which that neighbour would need
  // must not also lend: Canterbury working Nottingham's grassland while London works one of Canterbury's.
  const cantHoldsNott = owner(4, 1) === 'Canterbury' || owner(5, 1) === 'Canterbury';
  const londonHoldsCant = owner(2, 1) === 'London';
  if (cantHoldsNott && londonHoldsCant && food(nott) < 0 && !borrowerLent) borrowerLent = `T${t}`;
  rows.push(`T${t + 1}: ${CITIES.map((c) => `${c.name.slice(0, 4)} ${c.size}/${food(c) >= 0 ? '+' : ''}${food(c)}`).join(' ')}  (4,1)(5,1)=${owner(4, 1)},${owner(5, 1)} (2,1)=${owner(2, 1)}${shown.length ? '  | ' + shown.join(' / ') : ''}`);
}
const totalFood = CITIES.reduce((a, c) => a + food(c), 0);
const summary = { sizes: Object.fromEntries(CITIES.map((c) => [c.name, c.size])), totalFood, foods: Object.fromEntries(CITIES.map((c) => [c.name, food(c)])) };
if (SUMMARY) {
  console.log(JSON.stringify(summary));
  process.exit(0);
}
for (const r of rows) console.log(r);
console.log('summary', JSON.stringify(summary));

check('LENDER-STARVES-STILL: Nottingham never shrinks', sizes.Nottingham!.every((s) => s >= 7), `sizes ${sizes.Nottingham!.join(',')}`);
check('every city is fed at the end of the window', CITIES.every((c) => food(c) >= 0), CITIES.map((c) => `${c.name} ${food(c)}`).join(', '));
check('no city that holds a neighbour\'s needed tile lends one out (Canterbury)', !borrowerLent, borrowerLent);
// TILE-PINGPONG: London's shared grassland (2,1) changes hands at most when London starves
// (unit back) and once the unit has been gone two End Turn checks — not on T419/T420 when the
// unit steps off for one turn and back. Every take and return is logged by both cities.
let flips = 0;
for (let i = 1; i < owners.length; i++) if (owners[i] !== owners[i - 1]) flips++;
check('TILE-PINGPONG: (2,1) changes hands at most twice over the window', flips <= 2, `owner by turn ${owners.join(',')}`);
check('TILE-PINGPONG: no flip when the unit leaves for one turn (T419) and comes back (T420)', owners[9] === owners[10] && owners[10] === owners[11], owners.slice(9).join(','));
check('every take and every return is logged by the borrower and the lender', takes.every((n) => n % 2 === 0) && gives.every((n) => n % 2 === 0) && takes.some((n) => n > 0), `takes ${takes.join(',')} returns ${gives.join(',')}`);
// Overseer: by T420 no city smaller than on 904115a, and total food no worse.
// `--summary` on 904115a (before #121) gives exactly these.
const BASE_904115A = { sizes: { London: 12, Canterbury: 7, Nottingham: 5, Liverpool: 4 } as Record<string, number>, totalFood: 9 };
check('no city smaller than on 904115a', CITIES.every((c) => c.size >= (BASE_904115A.sizes[c.name] ?? 0)), JSON.stringify(BASE_904115A.sizes));
check('total food no worse than on 904115a', totalFood >= BASE_904115A.totalFood, `${totalFood} vs ${BASE_904115A.totalFood}`);
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
