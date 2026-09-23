// Pacing / world-liveliness report for the rules2 engine work (calendar, barbarians,
// wonders, unit counts). Every seat is AI-driven, like batch.ts.
// Usage: npx tsx scripts/sim/pacing.ts <seedFrom> <seedTo> <turns> <mapSize> [difficulty] [barbarians]
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { runAI } from '../../src/game/ai';
import { CIVS, BARBARIAN_CIV_ID, BUILDINGS, UNIT_TYPES } from '../../src/game/types';
import { aiAnswerEvent, pendingEvents, resolveDiploEvent } from '../../src/game/diplomacy';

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
  };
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
  const t0 = Date.now();
  for (let t = 0; t < turns && !g.victory; t++) {
    if (g.civs[0]!.alive) runAI(g, 0, { forceSeat: true });
    g.endTurn();
    for (const ev of [...pendingEvents(g)]) resolveDiploEvent(g, ev, aiAnswerEvent(g, ev));
    if ([100, 150, 200, 250, 300].includes(g.turn)) yearAt[g.turn] = g.year;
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
  rows.push(`| ${seed} | ${size} | T${g.turn} ${yr(g.year)} | ${vic} | ${c.civCaptures}/${c.barbCaptures} | ${c.land}/${c.uprising}/${c.sea}/${c.ransom} | ${wonders} | ${units300} |`);
}
console.log('\n| seed | size | end | victory | captures civ/barb | barb land/uprising/sea/ransom | wonders per civ | units@T300 (total(mil)/cities) |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(r);
