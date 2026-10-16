// LENDER-CITY-STARVES (QA on #120, b175-34-end T409–T416 and late-game-save T421–T425).
//   bundle with esbuild and run with node (or npx tsx scripts/sim/lender-city-check.ts)
// A city that lent a tile to a blocked neighbour must never be left starving: it takes the
// tile back when it would starve, with no ping-pong; a borrower that slips back borrows again
// from another valid lender; the tile goes back when the unit leaves.
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { arrangeCity, calcCityYield, listWorkCandidates } from '../../src/game/economy';
import type { City } from '../../src/game/types';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}

function base(gov: string) {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  const civ = g.civs[0]!;
  civ.government = gov as any;
  civ.anarchyTurns = 0;
  const foe = g.civs[1]!;
  civ.atWar = (civ.atWar ?? []).filter((id) => id !== 1);
  foe.atWar = (foe.atWar ?? []).filter((id) => id !== 0);
  const city = g.cities.find((c) => c.civId === 0)!;
  g.cities = g.cities.filter((c) => c.civId !== 0 || c === city);
  g.units = g.units.filter((u) => u.civId !== 0);
  return { g, civ, city };
}
function paint(g: Game, c: City, f: (dx: number, dy: number) => [string, string | null]) {
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const t = g.map.tiles[c.y + dy]?.[c.x + dx];
      if (!t) continue;
      const [terrain, improvement] = dx || dy ? f(dx, dy) : ['grassland', null];
      Object.assign(t, { terrain, improvement, pollution: false, special: null, river: false, road: false, rail: false, fallout: false });
    }
}
const yld = (g: Game, c: City) => calcCityYield(c, g.map, g.civs[c.civId]!, g.capitalDistance(c), g.cities);
const has = (c: City, dx: number, dy: number) => c.worked.some((o) => o.dx === dx && o.dy === dy);
/** Run `fn` once, right after the first AI civ has moved (the AI phase of End Turn). */
function duringAiPhase(g: Game, fn: () => void) {
  const anyG = g as any;
  const orig = anyG.endOfTurnHazards.bind(g);
  let done = false;
  anyG.endOfTurnHazards = (id: number) => {
    orig(id);
    if (!done && id !== g.config.playerCivId) {
      done = true;
      fn();
    }
  };
}


const owner = (g: Game, x: number, y: number) => g.cities.find((c) => c.worked.some((o) => g.map.tiles && c.x + o.dx === x && c.y + o.dy === y))?.name ?? '-';

/**
 * Dover (size 6) works three grassland and three forest tiles; a peace unit stands on its
 * (1,0) grassland, so it borrows the grassland (1,1) that Folkestone works. Folkestone's own
 * land is all forest, so after lending it is fed only while small. With `hythe`, a third
 * city south of Dover works Dover's (-1,2) grassland and has spare grassland of its own.
 */
function setup(hythe: boolean) {
  const { g, city } = base('monarchy');
  const fol = g.spawnCity(0, city.x + 3, city.y);
  fol.name = 'Folkestone';
  paint(g, fol, () => ['forest', null]);
  let hy: City | null = null;
  if (hythe) {
    hy = g.spawnCity(0, city.x, city.y + 3);
    hy.name = 'Hythe';
    paint(g, hy, () => ['grassland', null]);
  }
  paint(g, city, (dx, dy) => ((dx === -1 && dy === 0) || (dx === 0 && dy === 1) || (dx === 1 && (dy === 0 || dy === 1)) || (hythe && dx === -1 && dy === 2) ? ['grassland', null] : ['forest', null]));
  Object.assign(city, { name: 'Dover', size: 6, food: 30, worked: [{ dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 1, dy: 0 }, { dx: -1, dy: -1 }, { dx: 0, dy: -1 }, { dx: 1, dy: -1 }], specialists: { entertainer: 0, taxman: 0, scientist: 0 }, buildings: ['palace', 'temple', 'marketplace', 'colosseum'], production: 'coinage', queue: [], tradeRoutes: [] });
  Object.assign(fol, { size: 1, food: 0, worked: [{ dx: -2, dy: 1 }], specialists: { entertainer: 0, taxman: 0, scientist: 0 }, buildings: ['temple', 'marketplace', 'colosseum'], production: 'coinage', queue: [], tradeRoutes: [] });
  if (hy) Object.assign(hy, { size: 1, food: 0, worked: [{ dx: -1, dy: -1 }], specialists: { entertainer: 0, taxman: 0, scientist: 0 }, buildings: ['temple', 'marketplace', 'colosseum'], production: 'coinage', queue: [], tradeRoutes: [] });
  g.installRules();
  for (const c of g.cities) g.refreshCityMood(c);
  const unit = g.spawnUnit(1, 'warrior', city.x + 1, city.y);
  // The unit stays on Dover's grassland for the whole test (the AI would walk it away).
  const anyG = g as any;
  const reset = anyG.resetUnitMoves.bind(g);
  anyG.resetUnitMoves = (u: any, ai: boolean) => {
    reset(u, ai);
    if (u.id === unit.id) u.movesLeft = 0;
  };
  return { g, city, fol, hy };
}
/** Grow `c` by one citizen (placed as the engine places a grown city's new citizen). */
function grow(g: Game, c: City) {
  c.size += 1;
  (g as any).onCityGrowthAssign?.(c) ?? arrangeCity(c, g.map);
  g.refreshCityMood(c);
}

{
  // LENDER-CITY-STARVES (QA prod T409–T416): London took Canterbury's tile, Canterbury then
  // grew (rapture) and starved 8 → 5 with its tile still lent out.
  const { g, city, fol } = setup(false);
  check('Dover borrows Folkestone\'s grassland (lender fed after lending)', g.governCity(city) && has(city, 1, 1) && yld(g, fol).food >= 0 && yld(g, city).food >= 0, `Dover ${yld(g, city).food}, Folkestone ${yld(g, fol).food}`);
  check('the borrow is recorded on the borrower', city.borrowed?.length === 1 && city.borrowed[0]!.from === fol.id);
  let n = 0;
  while (yld(g, fol).food >= 0 && n++ < 6) grow(g, fol);
  const foodGrown = yld(g, fol).food;
  const grown = fol.size;
  check('setup: Folkestone grows until its forests no longer feed it', foodGrown < 0, `Folkestone size ${fol.size}, food ${foodGrown}`);
  const sizes: number[] = [];
  const owners: string[] = [];
  const lenderEnd: number[] = [];
  for (let t = 0; t < 6; t++) {
    g.endTurn();
    sizes.push(fol.size);
    owners.push(owner(g, city.x + 1, city.y + 1));
    lenderEnd.push(g.foodAtTurnEnd.get(fol.id) ?? NaN);
  }
  check('LENDER-CITY-STARVES: the lender takes its tile back and is fed at every End Turn', lenderEnd.every((f) => f >= 0) && yld(g, fol).food >= 0, `Folkestone food at turn end ${lenderEnd.join(',')}, now ${yld(g, fol).food}`);
  check('LENDER-CITY-STARVES: the lender never shrinks', sizes.every((s) => s >= grown), `sizes ${sizes.join(',')}`);
  check('no ping-pong: the tile stays with Folkestone once taken back', owners.every((o) => o === 'Folkestone'), `owner by turn ${owners.join(',')}`);
  check('Dover\'s borrow record is gone', !city.borrowed?.length);
  // Dover (still blocked) starves again: the warning names the tile and the city working it.
  const taken = (g as any).starvingTakenTile?.(city) as { dx: number; dy: number; by: City } | null | undefined;
  check('Dover\'s starvation cause: its grassland worked by Folkestone', yld(g, city).food < 0 && !!taken && taken.by === fol && taken.dx === 1 && taken.dy === 1, taken ? `${taken.by.name} ${taken.dx},${taken.dy}` : 'none');
}

{
  // A borrower that slips back (its lender took the tile back) borrows again from a valid lender.
  const { g, city, fol, hy } = setup(true);
  g.governCity(city);
  const first = city.borrowed?.[0]?.from;
  // LENDER-STARVES-STILL: the lender that loses least gives the tile (Hythe has spare
  // grassland, Folkestone only forest), not the one scanned first.
  check('Dover borrows from the neighbour that loses least (Hythe)', first === hy!.id, `from ${first}`);
  let n = 0;
  while (yld(g, fol).food >= 0 && n++ < 6) grow(g, fol);
  for (let t = 0; t < 3; t++) g.endTurn();
  check('Dover still borrows from Hythe while Folkestone grows', city.borrowed?.length === 1 && city.borrowed[0]!.from === hy!.id && yld(g, city).food >= 0, `borrowed ${JSON.stringify(city.borrowed)}, Dover food ${yld(g, city).food}`);
  check('both lenders fed', yld(g, fol).food >= 0 && yld(g, hy!).food >= 0, `Folkestone ${yld(g, fol).food}, Hythe ${yld(g, hy!).food}`);
  // The unit leaves: every borrowed tile goes back — after two End Turn checks in a row
  // without need (TILE-PINGPONG hysteresis).
  g.units = g.units.filter((u) => u.civId !== 1 || Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 2);
  g.endTurn();
  check('TILE-PINGPONG: one turn after the unit left, Dover still holds the tile', city.borrowed?.length === 1, JSON.stringify(city.borrowed));
  g.endTurn();
  // Hythe has grassland to spare and would not work (-1,2) again: no flip between two fed
  // cities — the borrow ends and the tile stays put.
  check('unit gone: Dover works its own grassland again and the borrow ends', !city.borrowed?.length && has(city, 1, 0) && yld(g, city).food >= 0 && yld(g, hy!).food >= 0, `Dover food ${yld(g, city).food}, (-1,2) by ${owner(g, city.x - 1, city.y + 2)}, borrowed ${JSON.stringify(city.borrowed)}`);
}

{
  // QA local T421: Pompeii borrowed from Rome while Rome was already starving (−3 → −2).
  const { g, city, fol } = setup(false);
  // Folkestone (size 5) works the shared grassland and two forests, two citizens idle as
  // entertainers: starving. Re-placed after lending it would starve less, but still starve —
  // the old check ("no worse than now") let that through.
  Object.assign(fol, { size: 5, worked: [{ dx: -2, dy: 1 }, { dx: -1, dy: 0 }, { dx: -1, dy: -1 }], specialists: { entertainer: 2, taxman: 0, scientist: 0 } });
  g.refreshCityMood(fol);
  const fo0 = yld(g, fol).food;
  const changed = g.governCity(city);
  check('setup: the would-be lender is starving already', fo0 < 0, `Folkestone ${fo0}`);
  check('a starving city does not lend', !changed || !has(city, 1, 1), `Dover took (1,1): ${has(city, 1, 1)}, Folkestone ${yld(g, fol).food}`);
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
