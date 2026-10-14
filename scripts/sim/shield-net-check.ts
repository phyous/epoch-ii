// SHIELD-OFF-BY-ONE / CITYWIN-VS-ADVISOR-SHIELDS / ZERO-SHIELD-CITY-COMPLETES-UNIT /
// PICKER-IGNORES-UPKEEP: one net-shield number for turn processing, city window, picker, advisor.
//   npx tsx scripts/sim/shield-net-check.ts
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { calcCityYield } from '../../src/game/economy';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}

function setup(net0: boolean) {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' });
  const p = 0;
  const civ = g.civs[p]!;
  civ.government = 'despotism';
  civ.anarchyTurns = 0;
  const city = g.cities.find((c) => c.civId === p)!;
  g.cities = g.cities.filter((c) => c.civId !== p || c === city);
  g.units = g.units.filter((u) => u.civId !== p);
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const t = g.map.tiles[city.y + dy]?.[city.x + dx];
      if (!t) continue;
      Object.assign(t, { terrain: dx || dy ? 'ocean' : 'grassland', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
    }
  g.map.tiles[city.y + 1]![city.x + 1]!.terrain = 'forest';
  g.map.tiles[city.y + 1]![city.x - 1]!.terrain = 'forest';
  Object.assign(city, { size: 2, food: 0, worked: [{ dx: -1, dy: 1 }, { dx: 1, dy: 1 }], specialists: { entertainer: 0, taxman: 0, scientist: 0 }, buildings: ['temple'], production: 'walls', shields: 0, shieldCat: 'improvement', preSwitchShields: null, queue: [], celebrating: false, disorderTurns: 0 });
  if (net0) {
    while (g.cityUpkeepPlan(city).net > 0) g.spawnUnit(p, 'warrior', city.x, city.y).homeCityId = city.id;
  }
  return { g, city, civ };
}

{
  const { g, city, civ } = setup(false);
  g.refreshCityMood(city); // as the city window does before reading
  const shown = g.cityNetShields(city);
  const zeroDist = calcCityYield(city, g.map, civ, 0, g.cities).shields; // the old UI number
  const before = city.shields;
  g.endTurn();
  const gain = city.shields - before;
  check('no Palace: cityNetShields equals the End Turn gain', shown === gain, `shown ${shown}, gain ${gain}`);
  check('no Palace: waste applies (old distance-0 UI yield was 1 higher)', zeroDist === gain + 1, `distance-0 ${zeroDist}, real ${gain}`);
  check('cityYield uses the engine capital distance', g.cityYield(city).shields === calcCityYield(city, g.map, civ, g.capitalDistance(city), g.cities).shields);
}
{
  const { g, city } = setup(true);
  g.refreshCityMood(city);
  check('net-0 city: cityNetShields is 0', g.cityNetShields(city) === 0);
  check('net-0 city: picker/window ETA is ∞', g.productionTurns(city, g.cityNetShields(city)) === null);
  let completed = false;
  for (let i = 0; i < 12; i++) {
    const t = g.turn;
    g.endTurn();
    if (city.completedTurn === t || (city.production !== 'walls')) completed = true;
  }
  check('net-0 city: 12 turns, box stays empty and nothing completes', city.shields === 0 && !completed, `shields ${city.shields}`);
}

if (failed) {
  console.log(`${failed} FAILED`);
  process.exit(1);
}
console.log('all passed');
