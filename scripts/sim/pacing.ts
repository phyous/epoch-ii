// Pacing / world-liveliness report for the rules2 engine work (calendar, barbarians,
// wonders, unit counts). Every seat is AI-driven, like batch.ts.
// Usage: npx tsx scripts/sim/pacing.ts <seedFrom> <seedTo> <turns> <mapSize> [difficulty] [barbarians]
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { runAI } from '../../src/game/ai';
import { CIVS, BARBARIAN_CIV_ID, BUILDINGS, UNIT_TYPES } from '../../src/game/types';
import { aiAnswerEvent, pendingEvents, resolveDiploEvent } from '../../src/game/diplomacy';

import { RESEARCH_COST, MAP_RESEARCH_SCALE, RESEARCH_ERA_CURVE } from '../../src/game/tech';
import { SCIENCE_BONUS } from '../../src/game/economy';
// Tuning knobs (optional): RC_BASE / RC_PER / RC_CURVE override RESEARCH_COST,
// RC_SCALE the current map size's research scale, SCI_<building> a science bonus %.
if (process.env.RC_BASE) RESEARCH_COST.base = Number(process.env.RC_BASE);
if (process.env.RC_PER) RESEARCH_COST.perTech = Number(process.env.RC_PER);
if (process.env.RC_CURVE) RESEARCH_COST.curve = Number(process.env.RC_CURVE);
// RC_ERA="0:1,10:1.1,20:1.35,42:1.35,52:1,62:0.9,200:0.9" overrides the era curve knots.
if (process.env.RC_ERA) {
  RESEARCH_ERA_CURVE.length = 0;
  for (const kv of process.env.RC_ERA.split(',')) {
    const [a, b] = kv.split(':').map(Number);
    RESEARCH_ERA_CURVE.push([a!, b!]);
  }
}
if (process.env.RC_SCALE) MAP_RESEARCH_SCALE[process.argv[5] ?? 'small'] = Number(process.env.RC_SCALE);
for (const k of Object.keys(SCIENCE_BONUS) as (keyof typeof SCIENCE_BONUS)[]) {
  const v = process.env[`SCI_${k.toUpperCase()}`];
  if (v) SCIENCE_BONUS[k] = Number(v);
}

const from = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? from);
const turns = Number(process.argv[4] ?? 500);
const size = (process.argv[5] ?? 'small') as any;
const difficulty = (process.argv[6] ?? 'prince') as any;
const barbarians = (process.argv[7] ?? 'restless') as any;

const name = (id: number) => (id === BARBARIAN_CIV_ID ? 'Barb' : CIVS[id]!.name.slice(0, 5));
const yr = (y: number) => (y < 0 ? `${-y}BC` : `${y}AD`);
const wonderIds = new Set(BUILDINGS.filter((b) => b.wonder).map((b) => b.id));
const rows: string[] = [];
const eraRows: string[] = [];
const pollRows: string[] = [];
/** Era milestones: first year any civ knows the tech. */
const MILESTONES = [
  ['monarchy', 'Monarchy'],
  ['gunpowder', 'Gunpowder'],
  ['railroad', 'Railroad'],
  ['industrialization', 'Industrial.'],
  ['electricity', 'Electricity'],
  ['computers', 'Computers'],
  ['space_flight', 'Space Flight'],
] as const;

for (let seed = from; seed <= to; seed++) {
  const g = new Game({ mapSize: size, difficulty, playerCivId: 0, seed, opponents: 3, barbarians });
  const c = { land: 0, uprising: 0, sea: 0, ransom: 0, barbCaptures: 0, civCaptures: 0, helped: 0, routes: 0, hutsPopped: 0, playerHutsNear: 0 };
  const start = g.units.find((u) => u.civId === 0)!;
  c.playerHutsNear = g.map.tiles.flat().filter((t) => t.hut && Math.max(Math.abs(t.x - start.x), Math.abs(t.y - start.y)) <= 6).length;
  const tally = (text: string) => {
    if (/^Barbarians spotted/.test(text)) c.land++;
    else if (/^An uprising/.test(text)) c.uprising++;
    else if (/^Barbarian ships sighted/.test(text)) c.sea++;
    else if (/Barbarian leader captured/.test(text)) c.ransom++;
    else if (/helps build/.test(text)) c.helped++;
    else if (/^Trade route:/.test(text)) c.routes++;
    else if (/village|nomads|mercenaries|stirred up/.test(text)) c.hutsPopped++;
    else if (/^Climate stress/.test(text)) warming++;
  };
  let warming = 0;
  const landTiles = g.map.tiles.flat().filter((t) => t.terrain !== 'ocean').length;
  const pollAt: Record<number, string> = {};
  const firstBuilt: Record<string, number> = {};
  const sizeAt: Record<number, string> = {};
  const origLog = g.log.bind(g);
  g.log = (text, kind, at) => {
    tally(text);
    origLog(text, kind, at);
  };
  const origQuiet = g.logQuiet.bind(g);
  g.logQuiet = (text, kind, at) => {
    tally(text);
    origQuiet(text, kind, at);
  };
  const origCapture = g.captureCity.bind(g);
  g.captureCity = (city, by) => {
    const old = city.civId;
    origCapture(city, by);
    if (city.civId !== old) {
      if (by.civId === BARBARIAN_CIV_ID) c.barbCaptures++;
      else c.civCaptures++;
    }
  };
  let units300 = '';
  let pop150 = '';
  let techs200 = '';
  const yearAt: Record<number, number> = {};
  const firstYear: Record<string, number> = {};
  let launchYear: number | null = null;
  let techs1500 = '';
  const turnMs: number[] = [];
  const t0 = Date.now();
  for (let t = 0; t < turns && !g.victory; t++) {
    if (g.civs[0]!.alive) runAI(g, 0, { forceSeat: true });
    const e0 = performance.now();
    g.endTurn();
    turnMs[g.turn] = performance.now() - e0;
    for (const [id] of MILESTONES) {
      if (firstYear[id] == null && g.civs.some((x) => x.inGame && x.techs.includes(id))) firstYear[id] = g.year;
    }
    if (launchYear == null && g.civs.some((x) => x.space?.launchedTurn != null)) launchYear = g.year;
    if (!techs1500 && g.year >= 1500) techs1500 = g.civs.filter((x) => x.inGame && x.alive).map((x) => x.techs.length).join('/');
    for (const ev of [...pendingEvents(g)]) resolveDiploEvent(g, ev, aiAnswerEvent(g, ev));
    if ([100, 150, 200, 250, 300].includes(g.turn)) yearAt[g.turn] = g.year;
    for (const b of ['factory', 'power_plant']) {
      if (firstBuilt[b] == null && g.cities.some((x) => x.civId !== 0 && x.buildings.includes(b))) firstBuilt[b] = g.year;
    }
    for (const y of [1700, 1750, 1800, 1900, 2000]) {
      if (pollAt[y] == null && g.year >= y) {
        const n = g.map.tiles.flat().filter((t) => t.pollution).length;
        pollAt[y] = `${((n / landTiles) * 100).toFixed(1)}%`;
      }
    }
    if (g.turn === 50 || g.turn === 100) {
      const cs = g.cities.filter((x) => x.civId !== BARBARIAN_CIV_ID);
      const mine = cs.filter((x) => x.civId === 0);
      const avg = (a: typeof cs) => (a.length ? (a.reduce((s2, x) => s2 + x.size, 0) / a.length).toFixed(1) : '-');
      sizeAt[g.turn] = `${avg(cs)} (seat0 ${avg(mine)}, n${mine.length}, max ${Math.max(0, ...mine.map((x) => x.size))})`;
    }
    if (g.turn === 150) {
      pop150 = g.civs
        .filter((x) => x.inGame && x.alive)
        .map((x) => {
          const cs = g.cities.filter((y) => y.civId === x.id);
          return `${name(x.id)} c${cs.length}/max${Math.max(0, ...cs.map((y) => y.size))}`;
        })
        .join(' ');
    }
    if (g.turn === 200) techs200 = g.civs.filter((x) => x.inGame && x.alive).map((x) => `${name(x.id)}:${x.techs.length}`).join(' ');
    if (g.turn === 300 || (g.victory && !units300)) {
      units300 = g.civs
        .filter((x) => x.inGame && x.alive)
        .map((x) => {
          const us = g.units.filter((u) => u.civId === x.id);
          const mil = us.filter((u) => UNIT_TYPES.find((t) => t.id === u.typeId)?.role !== 'civilian').length;
          return `${name(x.id)} ${us.length}(${mil}m)/${g.cities.filter((y) => y.civId === x.id).length}c`;
        })
        .join(' ');
    }
  }
  const wonders = g.civs
    .filter((x) => x.inGame)
    .map((x) => `${name(x.id)} ${g.cities.filter((y) => y.civId === x.id).flatMap((y) => y.buildings).filter((b) => wonderIds.has(b)).length}`)
    .join(', ');
  const vic = g.victory ? `${g.victory.type}:${name(g.victory.winnerCivId)}` : 'none';
  console.log(
    `seed ${seed} ${size} T${g.turn} ${yr(g.year)} ${vic} ${Date.now() - t0}ms | captures civ ${c.civCaptures} barb ${c.barbCaptures} | barb spawns land ${c.land} uprising ${c.uprising} sea ${c.sea} ransom ${c.ransom} | huts near player ${c.playerHutsNear}, popped ${c.hutsPopped} | caravans helped ${c.helped}, routes ${c.routes}`
  );
  console.log(`  years: ${Object.entries(yearAt).map(([k, v]) => `T${k}=${yr(v)}`).join(' ')}`);
  console.log(`  T150 ${pop150}`);
  console.log(`  techs@T200 ${techs200}`);
  console.log(`  units@T300 ${units300}`);
  console.log(`  wonders: ${wonders}`);
  const avgMs = (k: number) => {
    const w = turnMs.slice(Math.max(1, k - 4), k + 1).filter((x) => x != null);
    return w.length ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : NaN;
  };
  const maxMs = Math.round(Math.max(0, ...turnMs.filter((x) => x != null)));
  console.log(`  eras: ${MILESTONES.map(([id, label]) => `${label} ${firstYear[id] != null ? yr(firstYear[id]!) : '-'}`).join(' | ')} | launch ${launchYear != null ? yr(launchYear) : '-'} | techs@1500AD ${techs1500}`);
  console.log(`  endTurn ms (avg of 5): T100 ${avgMs(100)} T200 ${avgMs(200)} T300 ${avgMs(300)} | max ${maxMs}`);
  console.log(`  city size: T50 ${sizeAt[50] ?? '-'} | T100 ${sizeAt[100] ?? '-'}`);
  console.log(`  pollution (land %): ${Object.entries(pollAt).map(([k, v]) => `${k} ${v}`).join(' ')} | factory ${firstBuilt.factory != null ? yr(firstBuilt.factory) : '-'} power plant ${firstBuilt.power_plant != null ? yr(firstBuilt.power_plant) : '-'} | warming events ${warming}`);
  pollRows.push(`| ${seed} | ${size} | ${sizeAt[50] ?? '-'} | ${sizeAt[100] ?? '-'} | ${firstBuilt.factory != null ? yr(firstBuilt.factory) : '-'} | ${firstBuilt.power_plant != null ? yr(firstBuilt.power_plant) : '-'} | ${[1750, 1800, 1900, 2000].map((y) => pollAt[y] ?? '-').join(' | ')} | ${warming} |`);
  eraRows.push(`| ${seed} | ${size} | ${MILESTONES.map(([id]) => (firstYear[id] != null ? yr(firstYear[id]!) : '-')).join(' | ')} | ${launchYear != null ? yr(launchYear) : '-'} | ${vic} ${yr(g.year)} | ${techs1500} |`);
  rows.push(`| ${seed} | ${size} | T${g.turn} ${yr(g.year)} | ${vic} | ${c.civCaptures}/${c.barbCaptures} | ${c.land}/${c.uprising}/${c.sea}/${c.ransom} | ${wonders} | ${units300} |`);
}
console.log('\n| seed | size | end | victory | captures civ/barb | barb land/uprising/sea/ransom | wonders per civ | units@T300 (total(mil)/cities) |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(r);
console.log(`\n| seed | size | ${MILESTONES.map(([, l]) => l).join(' | ')} | launch | end | techs@1500AD |`);
console.log(`|${'---|'.repeat(MILESTONES.length + 5)}`);
for (const r of eraRows) console.log(r);
console.log('\n| seed | size | avg city size T50 (seat 0) | T100 | 1st AI factory | 1st AI power plant | polluted 1750 | 1800 | 1900 | 2000 | warming events |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of pollRows) console.log(r);
