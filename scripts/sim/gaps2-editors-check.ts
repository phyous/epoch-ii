// Engine checks for the cheat-mode editors (A4 CHT-13…CHT-18, SAVE-04):
// rules overrides apply / reset / persist, scenario parameters are honoured, Edit King
// changes the civ record, the map editor paints (wrap-aware) and a saved map file
// round-trips into a new game (with its start positions), and old saves still load.
//   npx tsx scripts/sim/gaps2-editors-check.ts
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
import { UNIT_TYPES, BUILDINGS } from '../../src/game/types';
import {
  setUnitStat,
  setBuildingStat,
  clearRuleOverrides,
  pristineUnitStat,
  setScenarioParams,
  editKing,
  paintTiles,
  setStart,
  mapStarts,
  wipeHuts,
  restoreHuts,
  hutCount,
  brushTiles,
} from '../../src/game/editors';
import { reputationOf, hasVendetta } from '../../src/game/diplomacy';
import { exportWorld, premadeError, importWorld } from '../../src/game/premade';
import { tileAt } from '../../src/game/geo';
import { riverGraph } from '../../src/game/rivers';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}
function section(t: string): void {
  console.log(`-- ${t}`);
}
const ut = (id: string) => UNIT_TYPES.find((u) => u.id === id)!;
const saveLoad = (g: Game): Game => {
  g.save();
  return Game.tryLoad()!;
};
const newGame = (seed = 11, extra: Record<string, unknown> = {}) =>
  new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed, ...extra } as any);

// ---------------------------------------------------------------------------
section('CHT-18 rules editor: apply, persist, reset');
{
  const g = newGame();
  const baseAtt = ut('warrior').attack;
  const baseHp = pristineUnitStat('legion', 'hp');
  setUnitStat(g, 'warrior', 'attack', 7);
  setUnitStat(g, 'legion', 'hp', 30);
  setBuildingStat(g, 'granary', 'cost', 12);
  check('override applies to UNIT_TYPES', ut('warrior').attack === 7, `warrior A ${ut('warrior').attack}`);
  check('building cost override applies', BUILDINGS.find((b) => b.id === 'granary')!.cost === 12);
  check('game marked cheated', g.config.cheated === true);
  const w = g.spawnUnit(0, 'legion', g.units[0]!.x, g.units[0]!.y);
  check('new units use the edited HP', w.maxHp === 30, `maxHp ${w.maxHp}`);
  // Another game starts from stock rules.
  const other = newGame(12);
  check('new game resets to stock rules', ut('warrior').attack === baseAtt && (ut('legion').hp ?? 10) === baseHp, `A ${ut('warrior').attack}`);
  void other;
  // Loading the edited game re-applies its overrides.
  const g2 = saveLoad(g);
  check('overrides persist through save/load', ut('warrior').attack === 7 && g2.config.ruleOverrides?.units?.warrior?.attack === 7);
  check('building override persists', BUILDINGS.find((b) => b.id === 'granary')!.cost === 12);
  // endTurn re-installs rules: overrides survive.
  g2.endTurn();
  check('overrides survive endTurn', ut('warrior').attack === 7);
  // Setting back to default removes the override; clear removes all.
  setUnitStat(g2, 'warrior', 'attack', baseAtt);
  check('setting default drops the override', !g2.config.ruleOverrides?.units?.warrior);
  clearRuleOverrides(g2);
  check('clear restores stock', (ut('legion').hp ?? 10) === baseHp);
  check('clear drops config.ruleOverrides', g2.config.ruleOverrides === undefined);
  check('granary back to stock', BUILDINGS.find((b) => b.id === 'granary')!.cost !== 12);
}

// ---------------------------------------------------------------------------
section('CHT-16 scenario parameters');
{
  const g = newGame(21);
  setScenarioParams(g, { name: 'Test Scenario', endYear: -3000, maxTurns: 600, yearStep: 50, researchPct: 200, timeLimit: true, spaceRace: false });
  check('params stored', g.config.scenarioParams?.name === 'Test Scenario' && g.config.scenarioParams?.endYear === -3000);
  check('default turn limit not stored', g.config.scenarioParams?.maxTurns === undefined);
  check('space race off = bloodlust rule', g.config.rules?.bloodlust === true);
  const civ = g.civs[0]!;
  const cost = g.researchCost(civ, 'alphabet');
  delete g.config.scenarioParams!.researchPct;
  const base = g.researchCost(civ, 'alphabet');
  check('tech paradigm doubles research cost', Math.abs(cost - 2 * base) <= 2, `${cost} vs ${base}`);
  g.config.scenarioParams!.researchPct = 200;
  const y0 = g.year;
  check('fixed calendar step', g.advanceYear(y0) === y0 + 50, `${y0} → ${g.advanceYear(y0)}`);
  // End year -3000: a few turns from -4000 at 50/turn ends the game with a score result.
  for (let i = 0; i < 30 && !g.victory; i++) g.endTurn();
  check('end year ends the game', !!g.victory && g.victory.type === 'score' && g.year >= -3000, `year ${g.year} victory ${g.victory?.type}`);
  // Turn limit
  const h = newGame(22);
  setScenarioParams(h, { maxTurns: 3 });
  for (let i = 0; i < 6 && !h.victory; i++) h.endTurn();
  check('turn limit ends the game', !!h.victory && h.turn <= 4, `turn ${h.turn}`);
  // No time limit
  const k = newGame(23);
  setScenarioParams(k, { maxTurns: 2, timeLimit: false });
  for (let i = 0; i < 4 && !k.victory; i++) k.endTurn();
  check('time limit off: game goes on', !k.victory, `turn ${k.turn}`);
  // Persist
  const g2 = saveLoad(h.victory ? k : h);
  check('scenario params persist', g2.config.scenarioParams?.timeLimit === false && g2.config.scenarioParams?.maxTurns === 2);
  // Space race flag blocks spaceship parts.
  setScenarioParams(k, { spaceRace: true });
  check('space race back on', !k.config.rules?.bloodlust);
  // Villages
  const n0 = hutCount(g.map);
  const wiped = wipeHuts(g);
  check('wipe removes every village', hutCount(g.map) === 0 && wiped === n0, `${n0} → 0`);
  const r1 = restoreHuts(g);
  check('restore scatters villages', r1 > 0 && hutCount(g.map) === r1, `${r1}`);
  check('no village on a city', g.cities.every((c) => !tileAt(g.map, c.x, c.y)!.hut));
}

// ---------------------------------------------------------------------------
section('CHT-15 Edit King');
{
  const g = newGame(31);
  const ai = g.civs.find((c) => c.inGame && c.alive && !c.isBarbarian && c.id !== 0)!;
  editKing(g, ai.id, { leaderName: 'Queen Test', leaderFemale: true, gold: 1234, reputation: 12, attitudes: { 0: -80 }, vendetta: { 0: true } });
  check('leader renamed', g.leaderOf(ai.id) === 'Queen Test');
  check('gold set', ai.gold === 1234);
  check('reputation set', reputationOf(g, ai.id) === 12);
  check('attitude set', ai.attitudes[0] === -80);
  check('vendetta set', hasVendetta(g, ai.id, 0));
  editKing(g, ai.id, { vendetta: { 0: false }, leaderName: '' });
  check('vendetta lifted', !hasVendetta(g, ai.id, 0));
  check('leader name cleared → default', g.leaderOf(ai.id) !== 'Queen Test');
  editKing(g, 0, { leaderName: 'Me' });
  check('player leader renamed', g.leaderOf(0) === 'Me' && g.config.leaderName === 'Me');
  editKing(g, ai.id, { leaderName: 'Keeps' });
  const g2 = saveLoad(g);
  check('king edits persist', g2.leaderOf(ai.id) === 'Keeps' && g2.civs[ai.id]!.gold === 1234 && reputationOf(g2, ai.id) === 12);
}

// ---------------------------------------------------------------------------
section('CHT-17 map editor paint (wrap-aware)');
{
  const g = newGame(41);
  const W = g.map.width;
  check('map is round', !!g.map.wrap);
  const tiles = brushTiles(g.map, 0, 10, 3);
  check('3×3 brush wraps the seam', tiles.length === 9 && tiles.some((t) => t.x === W - 1), tiles.map((t) => t.x).join(','));
  const n = paintTiles(g, 0, 10, { kind: 'terrain', value: 'mountains', size: 3 });
  check('terrain paint changes tiles', n > 0 && tileAt(g.map, W - 1, 10)!.terrain === 'mountains' && tileAt(g.map, 1, 11)!.terrain === 'mountains', `${n}`);
  paintTiles(g, 0, 10, { kind: 'special', value: 'gold', size: 1 });
  check('special painted when it fits the terrain', tileAt(g.map, 0, 10)!.special === 'gold');
  paintTiles(g, 0, 10, { kind: 'special', value: 'wheat', size: 1 });
  check('special refused on the wrong terrain', tileAt(g.map, 0, 10)!.special === 'gold');
  paintTiles(g, 5, 10, { kind: 'terrain', value: 'grassland', size: 3 });
  paintTiles(g, 5, 10, { kind: 'river', on: true, size: 3 });
  check('river painted with masks', tileAt(g.map, 5, 10)!.river && tileAt(g.map, 5, 10)!.riverMask !== 0);
  {
    // A painted 3x3 river blob still drains as one tree: every tile has a downstream
    // flow or is the one sink, links are flow edges only (no mesh of loops).
    const gr = riverGraph(g.map);
    let bad = 0;
    let sinks = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const t = tileAt(g.map, 5 + dx, 10 + dy)!;
      const i = t.y * g.map.width + t.x;
      if (!t.river) continue;
      if (!gr.flow[i]) sinks++;
      if ((t.riverFlow ?? 0) !== gr.flow[i]) bad++;
    }
    check('painted river drains as a tree', bad === 0 && sinks <= 1, `bad=${bad} sinks=${sinks}`);
  }
  paintTiles(g, 5, 10, { kind: 'rail', on: true, size: 1 });
  check('rail implies road', tileAt(g.map, 5, 10)!.rail && tileAt(g.map, 5, 10)!.road);
  paintTiles(g, 5, 10, { kind: 'road', on: false, size: 1 });
  check('erasing road removes rail', !tileAt(g.map, 5, 10)!.road && !tileAt(g.map, 5, 10)!.rail);
  paintTiles(g, 5, 10, { kind: 'improvement', value: 'irrigation', size: 1 });
  paintTiles(g, 5, 10, { kind: 'pollution', on: true, size: 1 });
  check('improvement + pollution', tileAt(g.map, 5, 10)!.improvement === 'irrigation' && tileAt(g.map, 5, 10)!.pollution);
  paintTiles(g, 5, 10, { kind: 'terrain', value: 'ocean', size: 1 });
  const sea = tileAt(g.map, 5, 10)!;
  check('ocean clears land features', sea.terrain === 'ocean' && !sea.river && !sea.improvement && !sea.pollution && !sea.road);
  const cap = g.cities[0] ?? null;
  if (cap) {
    paintTiles(g, cap.x, cap.y, { kind: 'terrain', value: 'ocean', size: 1 });
    check('city tile stays land', tileAt(g.map, cap.x, cap.y)!.terrain !== 'ocean');
  }
  paintTiles(g, 8, 8, { kind: 'terrain', value: 'plains', size: 3 });
  check('start placed', setStart(g, 8, 8, true) && mapStarts(g).length === 1);
  check('starts need spacing', !setStart(g, 9, 9, true));
  paintTiles(g, 20, 20, { kind: 'terrain', value: 'plains', size: 3 });
  check('second start elsewhere', setStart(g, 20, 20, true) && mapStarts(g).length === 2);
  check('game marked cheated by painting', g.config.cheated === true);
  const d = JSON.parse(JSON.stringify(g.serialize()));
  check('edits are in the save (map + starts)', d.config.mapStarts?.length >= 2);
  const g2 = saveLoad(g);
  check('painted terrain persists through save/load', tileAt(g2.map, W - 1, 10)!.terrain === 'mountains' && tileAt(g2.map, 0, 10)!.special === 'gold');
}

// ---------------------------------------------------------------------------
section('SAVE-04 map file round-trip');
{
  const g = newGame(51);
  paintTiles(g, 3, 6, { kind: 'terrain', value: 'plains', size: 3 });
  paintTiles(g, 3, 6, { kind: 'terrain', value: 'hills', size: 1 });
  paintTiles(g, 3, 6, { kind: 'special', value: 'wine', size: 1 });
  paintTiles(g, 3, 6, { kind: 'river', on: true, size: 3 });
  // A start position on a big stretch of plains.
  for (let y = 12; y <= 18; y += 3) for (let x = 12; x <= 18; x += 3) paintTiles(g, x, y, { kind: 'terrain', value: 'grassland', size: 3 });
  setStart(g, 15, 15, true);
  const w = JSON.parse(JSON.stringify(exportWorld(g.map, 'Edited', g.config.mapStarts)));
  check('map file valid', premadeError(w) === null, premadeError(w) ?? '');
  check('map file carries starts', Array.isArray(w.starts) && w.starts[0][0] === 15 && w.starts[0][1] === 15);
  const m = importWorld(w, 30);
  check('import: terrain', tileAt(m, 3, 6)!.terrain === 'hills' && tileAt(m, 2, 5)!.terrain === 'plains');
  check('import: special', tileAt(m, 3, 6)!.special === 'wine');
  check('import: river', tileAt(m, 3, 6)!.river);
  check('import: wrap flag', !!m.wrap === !!g.map.wrap);
  const ng = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 99, premade: w } as any);
  check('new game on the saved map: terrain', tileAt(ng.map, 3, 6)!.terrain === 'hills' && tileAt(ng.map, 3, 6)!.special === 'wine');
  const first = ng.units.find((u) => u.civId === 0 && u.typeId === 'settler');
  check('new game uses the painted start for the player', !!first && first.x === 15 && first.y === 15, first ? `${first.x},${first.y}` : 'none');
  check('premade dropped from config, name kept', ng.config.premade === undefined && ng.config.premadeName === 'Edited');
  const bad = { ...w, starts: [[999, 1]] };
  check('bad starts rejected', premadeError(bad) !== null);
  const legacy = { ...w };
  delete legacy.starts;
  check('world files without starts still load', premadeError(legacy) === null);
}

// ---------------------------------------------------------------------------
section('old saves');
{
  const g = newGame(61);
  // A save from before the editors: none of the new fields exist.
  delete g.config.scenarioParams;
  delete g.config.ruleOverrides;
  delete g.config.mapStarts;
  for (const c of g.civs) delete c.leaderName;
  g.save();
  // Leave warrior edited from a previous "session" to prove load resets it.
  (UNIT_TYPES.find((u) => u.id === 'warrior') as any).attack = 42;
  const g2 = Game.tryLoad();
  check('old save loads', !!g2);
  check('old save: stock rules re-applied', ut('warrior').attack !== 42, `A ${ut('warrior').attack}`);
  check('old save: default end year behaviour', g2!.config.scenarioParams === undefined);
  g2!.endTurn();
  check('old save plays a turn', g2!.turn === g.turn + 1);
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll gaps2-editors checks passed');
process.exit(failed ? 1 : 0);
