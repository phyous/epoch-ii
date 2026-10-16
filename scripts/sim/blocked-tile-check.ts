// BLOCKED-TILE-NO-FALLBACK / HASTINGS-SILENT-STARVE (QA on #116, b175-34-end T408–T419).
//   bundle with esbuild and run with node (or npx tsx scripts/sim/blocked-tile-check.ts)
// London (size 18): a foreign unit on its one 3-food tile leaves no free tile to fall back
// to, so −3 is the best any layout (specialists included) can do — not a governor bug.
// Hastings: two grassland tiles blocked during the AI phase → −2 / +4 shields (QA's numbers);
// the city must be reported as newly starving, and the layout restored once the units leave.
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

{
  // London, size 18: 20 radius tiles, two worked by Cambridge, the other 18 by London; the
  // SE tile (1,1) is its only 3-food tile. Food 36 / 36.
  const { g, civ, city } = base('monarchy');
  civ.luxRate = 6;
  civ.taxRate = 2;
  civ.scienceRate = 2;
  paint(g, city, (dx, dy) => (dx === 1 && dy === 1 ? ['grassland', 'irrigation'] : dx === -2 || (dx === 2 && dy === 0) ? ['hills', null] : ['ocean', null]));
  Object.assign(city, { name: 'London', size: 18, food: 40, worked: [], specialists: { entertainer: 0, taxman: 0, scientist: 0 }, buildings: ['palace', 'temple', 'marketplace', 'colosseum', 'cathedral', 'harbor', 'granary', 'aqueduct', 'sewer'], production: 'coinage', queue: [], tradeRoutes: [] });
  const cam = g.spawnCity(0, city.x + 4, city.y);
  cam.name = 'Cambridge';
  cam.worked = [{ dx: -2, dy: -1 }, { dx: -2, dy: 1 }];
  cam.size = 2;
  g.installRules();
  arrangeCity(city, g.map);
  g.refreshCityMood(city);
  const free0 = listWorkCandidates(city, g.map).filter((c) => !has(city, c.dx, c.dy));
  check('London: all 18 workable tiles worked, the 3-food tile among them', city.worked.length === 18 && has(city, 1, 1) && free0.length === 0, `worked ${city.worked.length}, free ${free0.length}`);
  const f0 = yld(g, city).food;
  check('London: fed (food 0) with everything worked', f0 === 0, `food ${f0}`);
  // The Egyptian (peace) freight stops on (1,1).
  const freight = g.spawnUnit(1, 'warrior', city.x + 1, city.y + 1);
  const f1 = yld(g, city).food;
  check('London: the citizen pushed off (1,1) has no free tile, so it entertains', !has(city, 1, 1) && city.specialists.entertainer === 1 && city.worked.length === 17, `worked ${city.worked.length}, ents ${city.specialists.entertainer}`);
  check('London: food drops by exactly the lost tile (−3)', f1 === f0 - 3, `${f0} -> ${f1}`);
  // Best possible food with the tile blocked: every workable tile worked (specialists eat
  // and produce no food), i.e. the current layout — no fed layout exists.
  const workable = listWorkCandidates(city, g.map);
  check('London: no tile left to fall back to (every workable tile is worked)', workable.every((c) => has(city, c.dx, c.dy)), `${workable.length} workable`);
  const changed = g.governCity(city);
  check('London: the turn check correctly leaves it (nothing better exists, even borrowing one of Cambridge\'s tiles)', !changed && yld(g, city).food === f1 && cam.worked.length === 2);
  check('London: the best layout Auto-assign can reach is still −3', (g as any).bestLayoutFood?.(city) === f1, `${(g as any).bestLayoutFood?.(city)}`);
  check('London: the blocked tile is remembered', !!city.displaced?.some((o) => o.dx === 1 && o.dy === 1));
  g.units = g.units.filter((u) => u !== freight);
  g.governCity(city);
  check('London: once the freight leaves, the tile is taken back and food is 0 again', has(city, 1, 1) && yld(g, city).food === f0 && city.specialists.entertainer === 0, `food ${yld(g, city).food}`);
}

{
  // BLOCKED-TILE-NO-FALLBACK, the case a fed layout exists: Dover (size 6) works three
  // grassland and three forest tiles (12 / 12); Folkestone works Dover's fourth grassland
  // tile, though it has free grassland of its own. A unit on Dover's (1,0) grassland leaves
  // only forest, so Dover borrows Folkestone's tile and Folkestone moves to its own grassland.
  const { g, city } = base('monarchy');
  const fol = g.spawnCity(0, city.x + 3, city.y);
  fol.name = 'Folkestone';
  paint(g, fol, () => ['grassland', null]);
  paint(g, city, (dx, dy) => ((dx === -1 && dy === 0) || (dx === 0 && dy === 1) || (dx === 1 && (dy === 0 || dy === 1)) ? ['grassland', null] : ['forest', null]));
  Object.assign(city, { name: 'Dover', size: 6, food: 30, worked: [{ dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 1, dy: 0 }, { dx: -1, dy: -1 }, { dx: 0, dy: -1 }, { dx: 1, dy: -1 }], specialists: { entertainer: 0, taxman: 0, scientist: 0 }, buildings: ['palace', 'temple', 'marketplace', 'colosseum'], production: 'coinage', queue: [], tradeRoutes: [] });
  Object.assign(fol, { size: 1, worked: [{ dx: -2, dy: 1 }], specialists: { entertainer: 0, taxman: 0, scientist: 0 }, buildings: ['temple'] });
  g.installRules();
  g.refreshCityMood(city);
  g.refreshCityMood(fol);
  const f0 = yld(g, city).food;
  const fo0 = yld(g, fol).food;
  check('Dover: fed before the unit arrives', f0 === 0, `food ${f0}, Folkestone ${fo0}`);
  g.spawnUnit(1, 'warrior', city.x + 1, city.y);
  const f1 = yld(g, city).food;
  check('Dover: pushed onto forest, starving', f1 < 0, `food ${f1}`);
  const changed = g.governCity(city);
  const f2 = yld(g, city).food;
  const fo2 = yld(g, fol).food;
  check('BLOCKED-TILE-NO-FALLBACK: a fed layout exists (borrow Folkestone\'s tile) and is used', changed && f2 >= 0 && has(city, 1, 1), `food ${f1} -> ${f2}`);
  check('Folkestone stays fed, on its own grassland', fo2 >= 0 && fol.worked.length === 1 && !(fol.worked[0]!.dx === -2 && fol.worked[0]!.dy === 1), `food ${fo0} -> ${fo2}`);
}

{
  // Hastings, size 5, box 20: two grassland tiles (2/0/0) and three forests (1/2/0): 10 / 10.
  const { g, civ, city } = base('monarchy');
  civ.luxRate = 2;
  paint(g, city, (dx, dy) => ((dx === -1 || dx === 0) && dy === 1 ? ['grassland', null] : ['forest', null]));
  Object.assign(city, { name: 'Hastings', size: 5, food: 20, worked: [{ dx: -1, dy: 1 }, { dx: 0, dy: 1 }, { dx: 1, dy: -1 }, { dx: 0, dy: -1 }, { dx: -1, dy: -1 }], specialists: { entertainer: 0, taxman: 0, scientist: 0 }, buildings: ['palace', 'temple', 'marketplace'], production: 'coinage', queue: [], tradeRoutes: [] });
  g.installRules();
  g.refreshCityMood(city);
  const y0 = yld(g, city);
  check('Hastings: fed before End Turn', y0.food === 0, `food ${y0.food}`);
  // Two Egyptian (peace) units stop on both grassland tiles during the AI phase.
  duringAiPhase(g, () => {
    g.spawnUnit(1, 'warrior', city.x - 1, city.y + 1);
    g.spawnUnit(1, 'warrior', city.x, city.y + 1);
  });
  g.endTurn();
  const y1 = yld(g, city);
  check('Hastings: the blocked grassland drops it to −2 food, more shields (QA T409)', y1.food === -2 && y1.shields > y0.shields, `food ${y1.food}, shields ${y0.shields} -> ${y1.shields}`);
  check('HASTINGS-SILENT-STARVE: the city is reported as newly starving', !!(g as any).newlyStarving?.has?.(city.id));
  // The units move on: the next End Turn takes the grassland back before food is counted.
  g.units = g.units.filter((u) => u.civId !== 1 || Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 2);
  const box = city.food;
  g.endTurn();
  check('Hastings: grassland worked again once the units leave, no food lost', has(city, -1, 1) && has(city, 0, 1) && city.food === box && yld(g, city).food === 0, `box ${box} -> ${city.food}, food ${yld(g, city).food}`);
  check('Hastings: not reported as starving any more', !(g as any).newlyStarving?.has?.(city.id));
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
