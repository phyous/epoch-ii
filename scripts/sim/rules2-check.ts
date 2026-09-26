// Regression checks for the rules2 engine work (Civ II rules depth).
//   npx tsx scripts/sim/rules2-check.ts
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { setScienceRate, setLuxRate, normalizedRates, foodNeeded } from '../../src/game/economy';
import { declareWar } from '../../src/game/diplomacy';
import { spawnBarbarians } from '../../src/game/barbarians';
import { BARBARIAN_CIV_ID, TECHS } from '../../src/game/types';
import type { City } from '../../src/game/types';
import { cheb } from '../../src/game/geo';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}
function section(t: string): void {
  console.log(`-- ${t}`);
}

/** Tiny duel with every unit/city cleared on a flat, fully explored grassland board. */
function board(): { g: Game; p: number; e: number } {
  // tune (MAP-20): barbarians off — the tiny scenario starts at T200 and Oedo-year raids
  // (T204) now land on these boards, which test other rules.
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' });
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
      t.hut = false;
      t.explored[p] = true;
      t.explored[e] = true;
    }
  }
  // Keep the rival alive (else endTurn stops at a conquest victory).
  const rival = g.spawnCity(e, 1, 14, 1);
  rival.production = null;
  return { g, p, e };
}

function city(g: Game, civ: number, x: number, y: number, size: number): City {
  const c = g.spawnCity(civ, x, y, size);
  c.production = null;
  c.food = 0;
  c.shields = 0;
  return c;
}

// ---------------------------------------------------------------------------
section('1. P0: Goto ending on a transport; endTurn robustness');
{
  const { g, p } = board();
  for (let x = 8; x < 20; x++) for (let y = 0; y < 16; y++) g.map.tiles[y]![x]!.terrain = 'ocean';
  city(g, p, 2, 2, 3);
  const ship = g.spawnUnit(p, 'trireme', 8, 5);
  const w = g.spawnUnit(p, 'warrior', 5, 5);
  let threw = false;
  try {
    g.setGoto(w, 8, 5); // 3 tiles: arrives on a later turn by boarding
    const turn = g.turn;
    g.endTurn();
    g.endTurn();
    g.endTurn();
    check('turn advanced exactly once per endTurn', g.turn === turn + 3, `${turn} → ${g.turn}`);
  } catch (err) {
    threw = true;
    console.error(err);
  }
  check('goto onto a ship never throws', !threw);
  check('warrior boarded the ship', w.embarkedOn === ship.id && ship.cargo.includes(w.id));
  check('goto cleared after boarding', w.gotoPath === null && w.orders === 'none');

  // A throwing city/AI is logged and skipped; the rest of the turn still runs once.
  const c2 = city(g, p, 4, 10, 2);
  const orig = g.processCity.bind(g);
  let processed = 0;
  g.processCity = (c) => {
    if (c.id === c2.id) throw new Error('boom');
    processed++;
    orig(c);
  };
  const errs: unknown[] = [];
  const ce = console.error;
  console.error = (...a: unknown[]) => errs.push(a);
  const t0 = g.turn;
  let threw2 = false;
  try {
    g.endTurn();
  } catch {
    threw2 = true;
  }
  console.error = ce;
  check('endTurn survives a throwing city', !threw2 && g.turn === t0 + 1 && processed >= 1);
  check('the failure is logged via console.error', errs.length === 1);
}

// ---------------------------------------------------------------------------
section('2. Goto to foreign cities / unexplored tiles; spies and caravans');
{
  const { g, p, e } = board();
  city(g, p, 2, 2, 3);
  const target = city(g, e, 10, 5, 2);
  declareWar(g.civs[p]!, g.civs[e]!);
  const h = g.spawnUnit(p, 'horseman', 5, 5);
  check('goto an enemy city is allowed', g.setGoto(h, 10, 5));
  for (let i = 0; i < 4 && target.civId !== p; i++) g.endTurn();
  check('goto ends by capturing the empty enemy city', target.civId === p, `owner ${target.civId}`);

  const { g: g2, p: p2, e: e2 } = board();
  city(g2, p2, 2, 2, 3);
  const foreign = city(g2, e2, 9, 5, 3);
  const envoy = g2.spawnUnit(p2, 'envoy', 5, 5);
  g2.setGoto(envoy, 9, 5);
  for (let i = 0; i < 3 && !(envoy.x === 9 && envoy.y === 5); i++) g2.endTurn();
  check('envoy goto enters the foreign city', envoy.x === 9 && envoy.y === 5);
  check('spy arrival flagged for the spy menu', g2.pendingArrival?.kind === 'spy' && g2.pendingArrival.cityId === foreign.id);

  const home = g2.cities.find((c) => c.civId === p2)!;
  const car = g2.spawnUnit(p2, 'caravan', 2, 2);
  car.homeCityId = home.id;
  g2.finishTradeRoute(car, foreign);
  check('trade route is not remote: caravan travels', g2.units.includes(car) && car.orders === 'goto');
  const gold0 = g2.civs[p2]!.gold;
  for (let i = 0; i < 10 && g2.units.includes(car); i++) g2.endTurn();
  check('caravan opens the route on arrival', !g2.units.includes(car) && home.tradeRoutes.some((r) => r.toCityId === foreign.id));
  check('delivery bonus paid', g2.civs[p2]!.gold > gold0);

  const { g: g3, p: p3 } = board();
  city(g3, p3, 2, 2, 3);
  for (let y = 0; y < 16; y++) for (let x = 8; x < 20; x++) g3.map.tiles[y]![x]!.explored[p3] = false;
  const w = g3.spawnUnit(p3, 'warrior', 5, 5);
  check('goto may target an unexplored tile', g3.setGoto(w, 14, 5));
  for (let i = 0; i < 12 && !(w.x === 14 && w.y === 5); i++) g3.endTurn();
  check('unit reaches the formerly unexplored tile', w.x === 14 && w.y === 5, `${w.x},${w.y}`);
}

// ---------------------------------------------------------------------------
section('3. Caravans help build wonders');
{
  const { g, p } = board();
  const c = city(g, p, 5, 5, 5);
  g.civs[p]!.techs.push('bronze_working', 'trade');
  c.production = 'colossus';
  c.shields = 10;
  const car = g.spawnUnit(p, 'caravan', 5, 5);
  const opts = g.caravanOptions(car);
  check('caravanOptions offers help wonder', opts.wonder.ok && opts.wonder.wonderId === 'colossus');
  // Build 2: a Caravan costs 50 shields (Civ II), so it adds 50.
  check('helpWonder adds the full shield cost', g.helpWonder(car) && c.shields === 10 + 50 && !g.units.includes(car), `${c.shields}`);
  c.production = 'granary';
  const car2 = g.spawnUnit(p, 'caravan', 5, 5);
  check('no help for a non-wonder', !g.helpWonder(car2));
}

// ---------------------------------------------------------------------------
section('4. Terrain work takes Civ II turns');
{
  const { g, p } = board();
  city(g, p, 2, 2, 3);
  const s = g.spawnUnit(p, 'settler', 6, 6);
  check('terraformOptions reports road 2 turns', g.terraformOptions(s).turns.road === 2);
  g.map.tiles[7]![7]!.terrain = 'hills';
  const s2 = g.spawnUnit(p, 'settler', 7, 7);
  check('road on hills: 4 turns; mine: 10', g.jobTurns(s2, 'road') === 4 && g.jobTurns(s2, 'mine') === 10);
  g.map.tiles[8]![8]!.terrain = 'mountains';
  const s3 = g.spawnUnit(p, 'settler', 8, 8);
  check('road on mountains: 6 turns', g.jobTurns(s3, 'road') === 6);
  const eng = g.spawnUnit(p, 'engineers', 9, 9);
  check('engineers road in 1 turn, transform 12', g.jobTurns(eng, 'road') === 1 && g.jobTurns(eng, 'transform') === 12);
  g.improveTile(s, 'road');
  check('job started: busy, no moves', s.activity === 'road' && s.orders === 'work' && s.movesLeft === 0);
  g.endTurn();
  check('road not done after 1 turn', !g.map.tiles[6]![6]!.road && s.movesLeft === 0);
  g.endTurn();
  check('road done after 2 turns, settler free', g.map.tiles[6]![6]!.road && !s.activity && s.movesLeft > 0);
  // Two settlers pool work: irrigation (5) in 3 turns.
  g.map.tiles[10]![11]!.river = true;
  const a = g.spawnUnit(p, 'settler', 10, 10);
  const b = g.spawnUnit(p, 'settler', 10, 10);
  g.improveTile(a, 'irrigation');
  g.improveTile(b, 'irrigation');
  check('crew turns left pools workers', g.jobTurnsLeft(a) === 3, `${g.jobTurnsLeft(a)}`);
  g.endTurn();
  g.endTurn();
  const mid = g.map.tiles[10]![10]!.improvement;
  g.endTurn();
  check('two settlers irrigate in 3 turns', mid !== 'irrigation' && g.map.tiles[10]![10]!.improvement === 'irrigation');
  // Moving away abandons the job.
  const c = g.spawnUnit(p, 'settler', 12, 12);
  g.improveTile(c, 'road');
  g.wakeUnit(c);
  check('waking clears the job', !c.activity && c.orders === 'none');
  // Save compatibility: missing fields default.
  const data = JSON.parse(JSON.stringify(g.serialize())) as any;
  for (const u of data.units) {
    delete u.activity;
    delete u.workTurns;
  }
  for (const ct of data.cities) delete ct.shieldCat;
  Game.migrateSave(data);
  check('old saves get activity/workTurns defaults', data.units.every((u: any) => u.activity === null && u.workTurns === 0));
  check('old saves get shieldCat default', data.cities.every((ct: any) => ct.shieldCat !== undefined));
}

// ---------------------------------------------------------------------------
section('5. Explore / Auto orders; hostile interrupts');
{
  const { g, p } = board();
  city(g, p, 2, 2, 3);
  for (const row of g.map.tiles) for (const t of row) t.explored[p] = t.x < 6;
  const w = g.spawnUnit(p, 'explorer', 4, 4);
  g.refreshVision();
  check('setExplore starts exploring', g.setExplore(w) && (w.x !== 4 || w.y !== 4));
  // Build 2: land units see 1 tile (Civ II), so exploring takes longer than 20 turns;
  // barbarians are switched off so a raid does not interrupt the order mid-test.
  g.config.barbarians = 'off';
  for (let i = 0; i < 120 && w.orders === 'explore'; i++) g.endTurn();
  const unexplored = g.map.tiles.flat().filter((t) => !t.explored[p]).length;
  check('explore reveals the map and stops when done', w.orders === 'none' && unexplored === 0, `${unexplored} left`);

  const s = g.spawnUnit(p, 'settler', 3, 3);
  g.map.tiles[3]![2]!.river = true;
  check('setAutoWork accepts settlers', g.setAutoWork(s) && s.orders === 'auto');
  for (let i = 0; i < 3 && !s.activity; i++) g.endTurn();
  check('automated settler starts a job', !!s.activity && s.orders === 'auto', `${s.activity} ${s.orders}`);

  // Hostile unit coming into view cancels explore with coordinates in the log.
  const { g: g2, p: p2 } = board();
  city(g2, p2, 2, 2, 3);
  for (const row of g2.map.tiles) for (const t of row) t.explored[p2] = t.x < 8;
  const ex = g2.spawnUnit(p2, 'warrior', 6, 6);
  g2.setExplore(ex);
  // Build 2: with 1-tile sight (Civ II) a raider must be in view; it steps next to the explorer.
  const barb = g2.spawnUnit(BARBARIAN_CIV_ID, 'warrior', ex.x + 1, ex.y);
  g2.refreshVision();
  g2.interruptOrdersNearEnemies(p2);
  const last = g2.logEntries[g2.logEntries.length - 1]!;
  check('hostile within 2 tiles cancels explore', ex.orders === 'none');
  check('interrupt log names coordinates', /\(\d+,\d+\)/.test(last.text) && last.x !== undefined, last.text);
  void barb;
}

// ---------------------------------------------------------------------------
section('6. Buying and production switching');
{
  const { g, p } = board();
  const c = city(g, p, 5, 5, 4);
  const civ = g.civs[p]!;
  civ.gold = 5000;
  c.production = 'warrior';
  g.reconcileProductionSwitch(c);
  c.shields = 0;
  // Build 1 (Civ II): units cost twice as much per shield as improvements.
  check('buy cost: doubled from 0 shields (10 remaining → 100 for a unit)', g.hurryInfo(c).cost === (20 + 5) * 2 * 2, `${g.hurryInfo(c).cost}`);
  c.shields = 5;
  check('buy cost: 2r + r²/20, ×2 for units (5 remaining → 22)', g.hurryInfo(c).cost === (10 + 1) * 2, `${g.hurryInfo(c).cost}`);
  civ.techs.push('bronze_working');
  const w = g.spawnCity(p, 9, 9, 4);
  w.production = 'colossus';
  w.shields = 100;
  check('wonders cost double (100 remaining → 2×(200+500))', g.hurryInfo(w).cost === 1400, `${g.hurryInfo(w).cost}`);
  const units0 = g.units.length;
  const msg = g.hurryProduction(c.id);
  check('buying does not complete at once', g.units.length === units0 && /turn end/.test(msg), msg);
  check('only one buy per city per turn', !g.hurryInfo(c).ok);
  g.endTurn();
  check('bought item completes at turn end', g.units.some((u) => u.typeId === 'warrior' && u.x === 5 && u.y === 5));
  c.production = 'warrior';
  check('no buying on the turn a new item starts after a completion', !g.hurryInfo(c).ok && /next turn/.test(g.hurryInfo(c).reason), g.hurryInfo(c).reason);

  // Switch penalty.
  const d = city(g, p, 12, 12, 4);
  d.production = 'warrior';
  d.shields = 8;
  d.shieldCat = 'unit';
  civ.techs.push('pottery', 'ceremonial_burial');
  g.setProduction(d.id, 'spearman');
  check('unit → unit is free', d.shields === 8);
  g.setProduction(d.id, 'granary');
  check('unit → improvement loses 50%', d.shields === 4, `${d.shields}`);
  check('preview reports the penalty', g.productionSwitchPreview(d, 'colossus').penalty === true);
  g.setProduction(d.id, 'warrior');
  check('switching back the same turn restores shields', d.shields === 8, `${d.shields}`);

  // Overflow carries over.
  const o = city(g, p, 2, 12, 3);
  o.production = 'warrior';
  o.shields = 9;
  o.shieldCat = 'unit';
  // Build 1: no free Epoch shields — work forest so the city makes more than 1 shield.
  for (const w of o.worked) g.map.tiles[o.y + w.dy]![o.x + w.dx]!.terrain = 'forest';
  const before = o.shields;
  g.endTurn();
  check('overflow shields carry into the next item', o.shields > 0 && o.shields < before + 10, `${o.shields}`);

  // Coinage.
  const k = city(g, p, 12, 3, 4);
  g.setProduction(k.id, 'coinage');
  const gold1 = civ.gold;
  k.shields = 0;
  g.endTurn();
  check('coinage turns shields into gold', k.production === 'coinage' && k.shields === 0 && civ.gold > gold1);
}

// ---------------------------------------------------------------------------
section('7. Rate limits by government');
{
  const { g, p } = board();
  const civ = g.civs[p]!;
  // Build 1: Civ II Democracy (Commonwealth) allows 100% (was 90%).
  const expect: Record<string, number> = { autocracy: 6, monarchy: 7, collective: 8, senate: 8, commonwealth: 10, creed: 8 };
  for (const [gov, max] of Object.entries(expect)) {
    civ.government = gov as any;
    civ.anarchyTurns = 0;
    setScienceRate(civ, 10);
    check(`${gov}: science capped at ${max * 10}%`, civ.scienceRate === max && g.maxRate(civ) === max);
    setScienceRate(civ, 0);
    setLuxRate(civ, 0);
    const r = normalizedRates(civ);
    check(`${gov}: tax capped too`, r.tax <= max, JSON.stringify(r));
  }
  civ.anarchyTurns = 2;
  setScienceRate(civ, 6);
  check('anarchy: 0% science', normalizedRates(civ).science === 0 && g.maxScienceRate(civ) === 0);
}

// ---------------------------------------------------------------------------
section('8. Barbarians');
{
  // Crowded small map: no free land 5+ tiles from cities → uprisings / sea raids still come.
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 1234, opponents: 3, barbarians: 'raging' });
  const seats = g.civs.filter((c) => c.alive && !c.isBarbarian).map((c) => c.id);
  for (const t of g.map.tiles.flat()) {
    if (t.terrain === 'ocean' || t.x % 4 !== 0 || t.y % 4 !== 0 || g.cityAt(t.x, t.y)) continue;
    const civ = seats[(t.x + t.y) % seats.length]!;
    if (Math.max(...g.cities.map((c) => -Math.max(Math.abs(c.x - t.x), Math.abs(c.y - t.y)))) > -2) continue;
    g.spawnCity(civ, t.x, t.y, 2);
  }
  for (const c of g.civs) if (!c.isBarbarian && c.alive) c.techs.push('map_making');
  // tune (MAP-20): raids arrive on Oedo years (every 4th turn) at 4x the chance.
  g.turn = 152;
  const orig = g.rng.chance.bind(g.rng);
  g.rng.chance = (p: number) => (p < 0.99 && p > 0.001 ? true : orig(p));
  const msgs: string[] = [];
  for (let i = 0; i < 12; i++) {
    const m = spawnBarbarians(g);
    if (m) msgs.push(m);
  }
  g.rng.chance = orig;
  check('crowded map still spawns barbarians', msgs.length > 0, msgs.slice(0, 3).join(' | '));
  check('sea-borne raids happen', msgs.some((m) => /ships sighted/.test(m)));
  const boat = g.units.find((u) => u.civId === BARBARIAN_CIV_ID && u.cargo.length > 0);
  check('raid boat carries 2–4 raiders plus a leader', !!boat && boat.cargo.length >= 3 && boat.cargo.length <= 5, `${boat?.cargo.length}`);
  check('bands have a barbarian leader', g.units.some((u) => u.barbLeader));

  // Grace period.
  const g2 = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 5, opponents: 3, barbarians: 'raging' });
  g2.turn = 5;
  let early = 0;
  for (let i = 0; i < 20; i++) if (spawnBarbarians(g2)) early++;
  check('grace period: no raids at turn 5', early === 0);

  // Ransom: capture a lone leader.
  const { g: g3, p } = board();
  const lead = g3.spawnUnit(BARBARIAN_CIV_ID, 'explorer', 6, 5);
  lead.barbLeader = true;
  const h = g3.spawnUnit(p, 'horseman', 5, 5);
  const gold0 = g3.civs[p]!.gold;
  g3.tryMoveOrAttack(h, 6, 5);
  check('lone barbarian leader ransomed for 100 gold', !g3.units.includes(lead) && g3.civs[p]!.gold === gold0 + 100);
}

// ---------------------------------------------------------------------------
section('9. Huts near the player start');
{
  let ok = 0;
  const seeds = [1, 2, 3, 4, 5, 6];
  for (const seed of seeds) {
    const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed, opponents: 3 });
    const s = g.units.find((u) => u.civId === 0)!;
    const n = g.map.tiles.flat().filter((t) => t.hut && cheb(g.map, t.x, t.y, s.x, s.y) <= 6).length;
    if (n >= 1) ok++;
  }
  check('player start has huts within 6 tiles', ok === seeds.length, `${ok}/${seeds.length}`);
}

// ---------------------------------------------------------------------------
section('10. Calendar, time limit, food box');
{
  let y = -4000;
  let t = 1;
  const at: Record<number, number> = {};
  while (y < 2020) {
    y = Game.nextYear(y);
    t++;
    at[y] = t;
  }
  // build3 (A3 MAP-17/18): the default calendar is now Civ II's 570-turn one — 20 years a
  // turn to 1000 AD (was 50 years a turn to 1000 BC, 446 turns). Shorter calendars by
  // difficulty/map size are checked in scripts/audit/A3.check.ts.
  check('20 years/turn to 1000 AD (T251)', at[1000] === 251 && at[-3980] === 2, `${at[1000]}`);
  check('no year 0; 1 AD reached', at[1] !== undefined && at[0] === undefined);
  check('1000 AD, 1500 AD, 1750 AD, 1850 AD reached exactly', [1000, 1500, 1750, 1850].every((k) => at[k] !== undefined));
  check('2020 AD on turn ~570 (Civ II default calendar)', at[2020]! >= 565 && at[2020]! <= 575, `T${at[2020]}`);
  const { g } = board();
  city(g, 0, 3, 3, 3);
  g.year = 2019;
  g.endTurn();
  check('game ends in 2020 AD with a score victory', g.victory?.type === 'score' && (g.victory.scores?.length ?? 0) >= 1, g.victory?.message);
  const c = { size: 1 } as City;
  // engine3: Civ II box is (size+1)×10 at Prince (a size-1 city at +2 grows in ~10 turns).
  check('food box (size+1)×10 at Prince', foodNeeded(c) === 20, `${foodNeeded(c)}`);
}

// ---------------------------------------------------------------------------
section('11. Research goal and Civ II tech cost');
{
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = [];
  civ.researching = null;
  const target = TECHS.find((t) => t.id === 'monarchy')!;
  g.setResearchGoal(target.id);
  check('goal picks a prerequisite now', !!civ.researching && civ.researching !== 'monarchy' && civ.researchGoal === 'monarchy', `${civ.researching}`);
  const c0 = g.researchCost(civ, 'alphabet');
  civ.techs = TECHS.slice(0, 30).map((t) => t.id);
  const c30 = g.researchCost(civ, 'alphabet');
  check('tech cost grows with techs known', c30 > c0 * 5, `${c0} → ${c30}`);
  const easy = new Game({ mapSize: 'tiny', difficulty: 'chieftain', playerCivId: 0, seed: 7, scenario: 'tiny' });
  const hard = new Game({ mapSize: 'tiny', difficulty: 'king', playerCivId: 0, seed: 7, scenario: 'tiny' });
  easy.civs[0]!.techs = [...civ.techs];
  hard.civs[0]!.techs = [...civ.techs];
  check('tech cost scales with difficulty', easy.researchCost(easy.civs[0]!) < hard.researchCost(hard.civs[0]!));
}

// ---------------------------------------------------------------------------
section('12. Pillage, rehome, join, disband');
{
  const { g, p, e } = board();
  const home = city(g, p, 3, 3, 3);
  const other = city(g, p, 8, 3, 3);
  const w = g.spawnUnit(p, 'warrior', 8, 3);
  w.homeCityId = home.id;
  check('rehome to the city it stands in', g.rehomeUnit(w) && w.homeCityId === other.id);
  const s = g.spawnUnit(p, 'settler', 3, 3);
  const size0 = home.size;
  check('settler joins a city', g.joinCity(s) && home.size === size0 + 1);
  g.map.tiles[10]![10]!.road = true;
  g.map.tiles[10]![10]!.improvement = 'irrigation';
  city(g, e, 12, 10, 2);
  declareWar(g.civs[p]!, g.civs[e]!);
  const pl = g.spawnUnit(p, 'warrior', 10, 10);
  check('pillage removes irrigation first', g.pillage(pl) && g.map.tiles[10]![10]!.improvement === null && g.map.tiles[10]![10]!.road);
  other.production = 'warrior';
  other.shields = 0;
  const d = g.spawnUnit(p, 'horseman', 8, 3);
  const msg = g.disbandUnit(d);
  check('disband in a city adds 50% of its shields', other.shields === 10 && !g.units.includes(d), msg);
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll rules2 checks passed.');
process.exit(failed ? 1 : 0);
