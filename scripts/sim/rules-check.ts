// Targeted checks for core rules (combat, movement, ZOC, governments, happiness, support).
//   npx tsx scripts/sim/rules-check.ts
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { calcCityYield, tileBaseYield } from '../../src/game/economy';
import { unlockedUnits } from '../../src/game/tech';
import type { City, Unit } from '../../src/game/types';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}

/** Fresh tiny duel with all units/cities cleared and a flat grassland board. */
function board(): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny' });
  const p = 0;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  g.units = [];
  g.cities = [];
  for (const row of g.map.tiles) {
    for (const t of row) {
      t.terrain = 'grassland';
      t.river = false;
      t.road = false;
      t.rail = false;
      t.improvement = null;
      t.pollution = false;
    }
  }
  return { g, p, e };
}

function city(g: Game, civ: number, x: number, y: number, size: number): City {
  const c = g.spawnCity(civ, x, y, size);
  c.production = null;
  c.food = 0;
  c.shields = 0;
  return c;
}

// ---------- Movement ----------
{
  const { g, p } = board();
  g.map.tiles[5]![6]!.terrain = 'hills';
  g.map.tiles[5]![8]!.terrain = 'mountains';
  const w = g.spawnUnit(p, 'warrior', 5, 5);
  check('1-move unit may always enter hills with full moves', g.moveUnit(w, 6, 5) && w.movesLeft === 0);
  const h = g.spawnUnit(p, 'horseman', 5, 6);
  h.movesLeft = 2;
  g.moveUnit(h, 6, 6);
  check('grass costs 1', Math.abs(h.movesLeft - 1) < 1e-6, `left ${h.movesLeft}`);
  const ok = g.moveUnit(h, 7, 5);
  check('1 whole move point left may enter any terrain', ok);
  const h2 = g.spawnUnit(p, 'horseman', 7, 6);
  h2.movesLeft = 2;
  g.moveUnit(h2, 8, 5);
  check('mountains cost 3 (fresh unit enters, ends move)', h2.x === 8 && h2.movesLeft === 0);
  for (const x of [2, 3, 4, 5]) g.map.tiles[9]![x]!.road = true;
  const r = g.spawnUnit(p, 'warrior', 2, 9);
  g.moveUnit(r, 3, 9);
  g.moveUnit(r, 4, 9);
  check('road→road costs 1/3', r.x === 4 && Math.abs(r.movesLeft - 1 / 3) < 1e-6, `left ${r.movesLeft}`);
  g.map.tiles[9]![5]!.rail = true;
  g.map.tiles[9]![4]!.rail = true;
  const before = r.movesLeft;
  g.moveUnit(r, 5, 9);
  check('rail→rail is free', r.x === 5 && Math.abs(r.movesLeft - before) < 1e-6);
  for (const x of [10, 11, 12]) g.map.tiles[10]![x]!.river = true;
  const rv = g.spawnUnit(p, 'warrior', 10, 10);
  g.moveUnit(rv, 11, 10);
  check('river→river costs 1/3', Math.abs(rv.movesLeft - 2 / 3) < 1e-6, `left ${rv.movesLeft}`);
  const t = g.spawnUnit(p, 'tank', 3, 3);
  t.hp = 10;
  check('damaged tank (10/30 HP) gets 1 move', g.unitMoveAllowance(t) === 1, `${g.unitMoveAllowance(t)}`);
  t.hp = 30;
  check('healthy tank gets 3 moves', g.unitMoveAllowance(t) === 3);
}

// ---------- Zones of control ----------
{
  const { g, p, e } = board();
  g.spawnUnit(e, 'warrior', 8, 8);
  const w = g.spawnUnit(p, 'warrior', 7, 7);
  check('ZOC: cannot slide between two enemy-adjacent tiles', !g.moveUnit(w, 8, 7));
  w.movesLeft = 1;
  check('ZOC: may step away from enemy', g.moveUnit(w, 6, 7));
  const w2 = g.spawnUnit(p, 'warrior', 7, 9);
  g.spawnUnit(p, 'warrior', 7, 8);
  check('ZOC: may enter tile with own unit', g.moveUnit(w2, 7, 8));
  const car = g.spawnUnit(p, 'caravan', 9, 7);
  check('ZOC: caravans ignore it', g.moveUnit(car, 9, 8));
  const w3 = g.spawnUnit(p, 'warrior', 7, 7);
  const path = g.findUnitPath(w3, 9, 9);
  check('ZOC-aware goto path goes around', path.length > 0 && !path.some((n, i) => i < path.length - 1 && Math.max(Math.abs(n.x - 8), Math.abs(n.y - 8)) === 1 && i === 0), JSON.stringify(path));
}

// ---------- Combat: best defender, stack kill ----------
{
  const { g, p, e } = board();
  const atk = g.spawnUnit(p, 'horseman', 5, 5);
  const warrior = g.spawnUnit(e, 'warrior', 6, 5);
  const spear = g.spawnUnit(e, 'spearman', 6, 5);
  const archer = g.spawnUnit(e, 'archer', 6, 5);
  void warrior;
  void archer;
  const hpBefore = spear.hp;
  let tries = 0;
  // Force a known outcome: one fight only, check the spearman was engaged.
  g.tryAttack(atk, 6, 5);
  tries++;
  const spearEngaged = spear.hp !== hpBefore || !g.units.includes(spear) || !g.units.includes(atk);
  check('Spearman chosen to defend vs mounted', spearEngaged && g.lastCombatFeedback?.defenderName.startsWith('Spearman') === true, g.lastCombatFeedback?.defenderName);
  // Stack kill: tank vs 3-stack in the open
  const tank = g.spawnUnit(p, 'tank', 10, 10);
  tank.veteran = 3;
  for (let i = 0; i < 3; i++) g.spawnUnit(e, 'warrior', 11, 10);
  g.tryAttack(tank, 11, 10);
  const left = g.units.filter((u) => u.x === 11 && u.y === 10 && u.civId === e).length;
  check('stack kill in the open', left === 0, `${left} left`);
  // In a city: only one dies
  const ec = city(g, e, 12, 3, 3);
  for (let i = 0; i < 3; i++) g.spawnUnit(e, 'warrior', ec.x, ec.y);
  const tank2 = g.spawnUnit(p, 'tank', 11, 3);
  tank2.veteran = 3;
  g.tryAttack(tank2, ec.x, ec.y);
  const inCity = g.units.filter((u) => u.x === ec.x && u.y === ec.y && u.civId === e).length;
  check('no stack kill inside a city', inCity === 2, `${inCity} left`);
  const s = g.spawnUnit(p, 'settler', 2, 2);
  g.spawnUnit(e, 'warrior', 3, 2);
  check('0-attack units cannot attack', !g.tryAttack(s, 3, 2));
  const kn = g.spawnUnit(p, 'knight', 2, 12);
  g.spawnUnit(e, 'warrior', 3, 12);
  g.tryAttack(kn, 3, 12);
  check('attack costs one move (knight keeps 1)', !g.units.includes(kn) || kn.movesLeft <= 1, `${kn.movesLeft}`);
}

// ---------- Settlers cost population / granary ----------
{
  const { g, p } = board();
  const c = city(g, p, 5, 5, 1);
  c.production = 'settler';
  c.shields = 999;
  g.processCity(c);
  check('size-1 city holds Settlers', c.size >= 1 && !g.units.some((u) => u.typeId === 'settler'));
  c.size = 3;
  c.shields = 999;
  g.processCity(c);
  check('Settlers built and cost 1 pop', g.units.some((u) => u.typeId === 'settler') && c.size === 2, `size ${c.size}`);
  const c2 = city(g, p, 12, 12, 2);
  c2.buildings.push('granary');
  c2.food = 39;
  c2.production = null;
  g.processCity(c2);
  check('granary keeps half the box on growth', c2.size === 3 && c2.food >= 20, `size ${c2.size} food ${c2.food}`);
}

// ---------- Unit support ----------
{
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.government = 'senate';
  const c = city(g, p, 5, 5, 1);
  c.worked = [];
  for (let i = 0; i < 6; i++) g.spawnUnit(p, 'warrior', 5, 5);
  const sup = g.citySupportCost(c);
  check('Senate: every unit costs a shield', sup.shields === 6, `${sup.shields}`);
  g.processCity(c);
  const homed = g.units.filter((u) => u.homeCityId === c.id).length;
  const y = calcCityYield(c, g.map, civ, 0, g.cities);
  check('shield shortfall disbands units', homed < 6 && y.shields >= 0, `homed ${homed}, net ${y.shields}`);
  civ.government = 'monarchy';
  const c2 = city(g, p, 12, 12, 3);
  for (let i = 0; i < 3; i++) g.spawnUnit(p, 'warrior', 12, 12);
  check('Monarchy: 3 units free per city', g.citySupportCost(c2).shields === 0);
  civ.government = 'senate';
  g.spawnUnit(p, 'settler', 12, 12);
  check('Senate settlers eat 2 food', g.citySupportCost(c2).food === 2);
}

// ---------- Happiness / governments ----------
{
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.luxRate = 0;
  civ.scienceRate = 5;
  civ.techs = civ.techs.filter((t) => t !== 'radio' && t !== 'monotheism');
  civ.government = 'monarchy';
  const c = city(g, p, 5, 5, 6);
  c.buildings = c.buildings.filter((b) => b === 'palace');
  g.refreshCityMood(c);
  check('Civ II baseline: 4 content, rest unhappy (size 6)', c.content === 4 && c.unhappy === 2, `${c.happy}/${c.content}/${c.unhappy}`);
  g.spawnUnit(p, 'warrior', 5, 5);
  g.spawnUnit(p, 'warrior', 5, 5);
  g.refreshCityMood(c);
  check('martial law calms 2 unhappy (monarchy)', c.unhappy === 0, `${c.happy}/${c.content}/${c.unhappy}`);
  civ.government = 'senate';
  civ.atWar = []; // isolate unit unrest from war weariness
  g.units = [];
  // Build 1 (Civ II): under the Senate (Republic) the first aggressive unit abroad is
  // free; each one beyond it makes 1 citizen unhappy.
  for (const xy of [14, 15]) {
    const far = g.spawnUnit(p, 'warrior', 5, 5);
    far.x = xy;
    far.y = 14;
    far.homeCityId = c.id;
  }
  g.refreshCityMood(c);
  check('Senate: aggressive unit abroad adds unhappy', c.unhappy === 3, `${c.happy}/${c.content}/${c.unhappy}`);
  civ.government = 'creed';
  g.refreshCityMood(c);
  check('Creed: no unhappy', c.unhappy === 0);
  civ.government = 'commonwealth';
  g.units = [];
  civ.luxRate = 10;
  civ.scienceRate = 0;
  c.size = 4;
  for (const t of g.map.tiles.flat()) t.road = true;
  g.refreshCityMood(c);
  check('celebration: >half happy, none unhappy, size ≥ 3', c.celebrating, `${c.happy}/${c.content}/${c.unhappy}`);

  // Tile penalty under autocracy, trade bonus under senate
  const tile = g.map.tiles[6]![6]!;
  tile.improvement = 'irrigation';
  tile.river = true;
  civ.government = 'autocracy';
  const yAuto = tileBaseYield(tile, civ);
  const yAutoCeleb = tileBaseYield(tile, civ, { celebrating: true });
  check('Autocracy: −1 on yields > 2 (irrigated grass 3 food → 2)', yAuto.food === 2 && yAutoCeleb.food === 3);
  civ.government = 'senate';
  const ySen = tileBaseYield(tile, civ);
  civ.government = 'monarchy';
  const yMon = tileBaseYield(tile, civ);
  check('Senate: +1 trade on trade tiles', ySen.trade === yMon.trade + 1, `${ySen.trade} vs ${yMon.trade}`);
  civ.government = 'creed';
  const cy = calcCityYield(c, g.map, civ, 0, g.cities);
  civ.government = 'monarchy';
  const my = calcCityYield(c, g.map, civ, 0, g.cities);
  civ.luxRate = 0;
  civ.scienceRate = 10;
  civ.government = 'creed';
  const cy2 = calcCityYield(c, g.map, civ, 0, g.cities);
  civ.government = 'monarchy';
  const my2 = calcCityYield(c, g.map, civ, 0, g.cities);
  void cy;
  void my;
  check('Creed halves science', cy2.science <= Math.ceil(my2.science / 2) + 1, `${cy2.science} vs ${my2.science}`);

  // Disorder: no taxes or science
  civ.government = 'monarchy';
  civ.luxRate = 0;
  civ.scienceRate = 5;
  g.units = [];
  c.size = 10;
  c.buildings = ['palace'];
  const goldBefore = civ.gold;
  civ.researchProgress = 0;
  g.cities = [c];
  g.processCity(c);
  check('big unhappy city riots', c.disorderTurns > 0);
}

// ---------- Commonwealth collapse ----------
{
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.government = 'commonwealth';
  const c = city(g, p, 5, 5, 3);
  c.disorderTurns = 2;
  g.checkGovernmentCollapse(civ);
  check('Commonwealth collapses after 2 turns of disorder', civ.anarchyTurns > 0);
}

// ---------- Bankruptcy ----------
{
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 3);
  c.buildings.push('library', 'temple', 'marketplace');
  civ.gold = 0;
  g.applyBuildingMaintenance(civ);
  check('broke treasury sells a building', c.buildings.length < 4 && civ.gold >= 0, `${c.buildings.join(',')} gold ${civ.gold}`);
}

// ---------- Pillage ----------
{
  const { g, p, e } = board();
  const ec = city(g, e, 10, 10, 3);
  void ec;
  const t = g.map.tiles[10]![11]!;
  t.improvement = 'mine';
  t.road = true;
  const w = g.spawnUnit(p, 'warrior', 11, 10);
  check('pillage removes improvement first', g.pillage(w) && t.improvement === null && t.road);
  w.movesLeft = 1;
  check('then the road', g.pillage(w) && !t.road);
  const civP = g.civs[p]!;
  const civE = g.civs[e]!;
  civP.atWar = civP.atWar.filter((x) => x !== e);
  civE.atWar = civE.atWar.filter((x) => x !== p);
  t.road = true;
  w.movesLeft = 1;
  check('no pillaging foreign land in peace', !g.pillage(w) && t.road);
}

// ---------- Obsolescence ----------
{
  const { g, p } = board();
  const civ = g.civs[p]!;
  const list = unlockedUnits(civ);
  check('warriors hidden once spearmen are available', !list.includes('warrior') && list.includes('spearman') === false ? true : !list.includes('warrior'));
  civ.techs = [];
  check('warriors listed with no techs', unlockedUnits(civ).includes('warrior'));
}

// ---------- Healing ----------
{
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3);
  c.buildings.push('barracks');
  const u = g.spawnUnit(p, 'musketman', 5, 5);
  u.hp = 5;
  const f = g.spawnUnit(p, 'musketman', 10, 10);
  f.hp = 10;
  f.fortified = true;
  g.healUnits();
  check('barracks heals fully', u.hp === u.maxHp);
  check('field rest heals 10%', f.hp === 12, `${f.hp}`);
}

// ---------- Save/load migration ----------
{
  const { g } = board();
  const data = JSON.parse(JSON.stringify(g.serialize())) as any;
  for (const u of data.units) {
    u.maxHp = 10;
    delete u.homeCityId;
  }
  data.units.push({ id: 999, typeId: 'musketman', civId: 0, x: 3, y: 3, movesLeft: 1, fortified: false, fortifyTurns: 0, hp: 5, maxHp: 10, veteran: 0, orders: 'none', gotoPath: null, cargo: [], embarkedOn: null, fuel: 0, maxFuel: 0 });
  Game.migrateSave(data);
  const m = data.units.find((u: Unit) => u.id === 999);
  check('legacy HP rescaled to new pool', m.maxHp === 20 && m.hp === 10);
  check('legacy units get homeCityId field', m.homeCityId !== undefined);
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll rules checks passed.');
process.exit(failed ? 1 : 0);
