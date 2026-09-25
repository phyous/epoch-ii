// Regression checks for the great/gaps work: carriers, choose-tile unload,
// amphibious assault, spy step, AI emergency buying, research cost scale.
//   npx tsx scripts/sim/gaps-check.ts
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { runAI } from '../../src/game/ai';
import { declareWar } from '../../src/game/diplomacy';
import { estimateResearchTurns, researchCostFor, mapResearchScale } from '../../src/game/tech';
import { TECHS } from '../../src/game/types';
import type { City } from '../../src/game/types';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PNG } from 'pngjs';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}
function section(t: string): void {
  console.log(`-- ${t}`);
}

/** Tiny duel board: grassland west of x=8, ocean from x=8 east, all explored. */
function board(): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny' });
  const p = 0;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  g.units = [];
  g.cities = [];
  for (const row of g.map.tiles) {
    for (const t of row) {
      t.terrain = t.x >= 8 ? 'ocean' : 'grassland';
      t.river = false;
      t.road = false;
      t.rail = false;
      t.improvement = null;
      t.pollution = false;
      t.hut = false;
      t.special = null;
      t.explored[p] = true;
      t.explored[e] = true;
    }
  }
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
section('1. Carriers carry, refuel and launch aircraft');
{
  const { g, p } = board();
  city(g, p, 2, 2, 3);
  const carrier = g.spawnUnit(p, 'carrier', 10, 5);
  const f = g.spawnUnit(p, 'fighter', 7, 5);
  check('fighter flies onto the carrier', g.moveUnit(f, 10, 5));
  check('fighter is carrier cargo', f.embarkedOn === carrier.id && carrier.cargo.includes(f.id));
  check('landing refuels', f.fuel === f.maxFuel);
  check('carrier reports its air wing', g.airCargo(carrier).length === 1);
  check('aircraft are not unloadable land cargo', g.landCargo(carrier).length === 0 && !g.disembark(carrier, 7, 5));
  // The carrier sails; the aircraft ride along.
  check('carrier sails', g.moveUnit(carrier, 11, 6));
  check('fighter moved with the carrier', f.x === 11 && f.y === 6 && f.embarkedOn === carrier.id);
  g.moveUnit(carrier, 12, 7);
  check('still aboard after two moves', f.x === 12 && f.y === 7);
  // Next turn: the aircraft is refuelled on deck and can launch.
  f.fuel = 1;
  g.endTurn();
  check('fighter refuels on deck at turn start', f.fuel === f.maxFuel && f.movesLeft > 0, `fuel ${f.fuel}/${f.maxFuel} mv ${f.movesLeft}`);
  check('fighter survives the turn at sea on deck', g.units.includes(f));
  check('fighter launches from the deck', g.moveUnit(f, 13, 7) && f.embarkedOn === null && !carrier.cargo.includes(f.id));
  check('fighter lands back on the deck', g.moveUnit(f, 12, 7) && f.embarkedOn === carrier.id);

  // Rebase from the deck to a city (tryAirAction) leaves the carrier's cargo list.
  const { g: g2, p: p2 } = board();
  const home = city(g2, p2, 5, 5, 3);
  const c2 = g2.spawnUnit(p2, 'carrier', 9, 5);
  const b = g2.spawnUnit(p2, 'fighter', 9, 5);
  g2.landOnCarrier(b, c2);
  b.movesLeft = 6;
  check('rebase from deck to a city', g2.tryAirAction(b, home.x, home.y) && b.x === home.x && b.embarkedOn === null && !c2.cargo.includes(b.id));
  // Capacity: a full deck takes no more aircraft.
  const { g: g3, p: p3 } = board();
  const c3 = g3.spawnUnit(p3, 'carrier', 10, 5);
  const cap = g3.getUnitType('carrier').carriesAir ?? 0;
  for (let i = 0; i < cap; i++) g3.landOnCarrier(g3.spawnUnit(p3, 'fighter', 10, 5), c3);
  check('carrier deck fills up', g3.airCargo(c3).length === cap && !g3.carrierAt(p3, 10, 5, true));
  // Sunk carrier takes its air wing down.
  const wing = g3.airCargo(c3).map((u) => u.id);
  g3.removeUnit(c3);
  check('sunk carrier loses its aircraft', wing.every((id) => !g3.units.some((u) => u.id === id)));
  // Legacy save: aircraft parked beside a carrier migrate onto the deck.
  const { g: g4, p: p4 } = board();
  const c4 = g4.spawnUnit(p4, 'carrier', 10, 5);
  const f4 = g4.spawnUnit(p4, 'fighter', 10, 5);
  const data = JSON.parse(JSON.stringify(g4.serialize()));
  Game.migrateSave(data);
  const mc = (data.units as { id: number; cargo: number[]; embarkedOn: number | null }[]).find((u) => u.id === c4.id)!;
  const mf = (data.units as { id: number; cargo: number[]; embarkedOn: number | null }[]).find((u) => u.id === f4.id)!;
  check('legacy save puts parked aircraft on the deck', mc.cargo.includes(f4.id) && mf.embarkedOn === c4.id);
}

// ---------------------------------------------------------------------------
section('2. Choose-tile unload and amphibious assault');
{
  const { g, p, e } = board();
  city(g, p, 2, 2, 3);
  const ship = g.spawnUnit(p, 'transport_ship', 8, 5);
  const a = g.spawnUnit(p, 'warrior', 7, 5);
  const b = g.spawnUnit(p, 'warrior', 7, 5);
  const c = g.spawnUnit(p, 'warrior', 7, 5);
  for (const u of [a, b, c]) g.moveUnit(u, 8, 5);
  check('three units aboard', g.landCargo(ship).length === 3);
  const targets = g.unloadTargets(ship);
  check('landing tiles are the adjacent land tiles', targets.length === 3 && targets.every((t) => t.x === 7), JSON.stringify(targets));
  check('ocean is not a landing tile', g.unloadBlock(ship, 9, 5) !== '');
  check('a far tile is not a landing tile', g.unloadBlock(ship, 5, 5) !== '');
  check('unload one chosen unit onto a chosen tile', g.disembark(ship, 7, 4, b.id) && b.x === 7 && b.y === 4 && b.embarkedOn === null);
  check('the others stay aboard', a.embarkedOn === ship.id && c.embarkedOn === ship.id && ship.cargo.length === 2);
  // Units aboard wait a turn (boarding spent their moves), then pick their own tile.
  g.endTurn();
  check('a unit aboard steps onto a chosen land tile', g.tryMoveOrAttack(a, 7, 6) && a.x === 7 && a.y === 6 && a.embarkedOn === null);
  check('unload all lands the rest', g.unloadAll(ship, 7, 5) === 1 && c.x === 7 && c.y === 5 && ship.cargo.length === 0);

  // Enemy-held tiles are not landing tiles; ordinary units cannot storm them.
  const { g: g2, p: p2, e: e2 } = board();
  declareWar(g2.civs[p2]!, g2.civs[e2]!);
  const s2 = g2.spawnUnit(p2, 'transport_ship', 8, 5);
  const inf = g2.spawnUnit(p2, 'musketman', 7, 4);
  const mar = g2.spawnUnit(p2, 'marines', 7, 4);
  g2.moveUnit(inf, 8, 5);
  g2.moveUnit(mar, 8, 5);
  const foe = g2.spawnUnit(e2, 'warrior', 7, 5);
  g2.units.forEach((u) => { if (u.civId === p2) u.movesLeft = g2.unitMoveAllowance(u); });
  check('enemy tile blocks unloading', g2.unloadBlock(s2, 7, 5) !== '' && !g2.disembark(s2, 7, 5));
  check('regular unit cannot attack from the ship', !g2.tryMoveOrAttack(inf, 7, 5) && g2.units.includes(foe));
  check('attack odds explain the rule', g2.attackOdds(inf, 7, 5)?.kind === 'blocked');
  check('Landing Corps may attack from the ship', g2.attackOdds(mar, 7, 5)?.kind === 'fight');
  const hp0 = foe.hp;
  g2.tryMoveOrAttack(mar, 7, 5);
  check('amphibious assault resolves combat', !g2.units.includes(foe) || foe.hp < hp0 || !g2.units.includes(mar));
  // AI landing path (disembark without a chosen unit) still works.
  const { g: g3, p: p3 } = board();
  const s3 = g3.spawnUnit(p3, 'transport_ship', 8, 5);
  const w3 = g3.spawnUnit(p3, 'warrior', 7, 5);
  g3.moveUnit(w3, 8, 5);
  check('legacy disembark (first land unit) works', g3.disembark(s3, 7, 5) && w3.x === 7 && w3.embarkedOn === null);
  void e;
}

// ---------------------------------------------------------------------------
section('3. Spies spend a move stepping into a city');
{
  const { g, p, e } = board();
  city(g, p, 2, 2, 3);
  const foreign = city(g, e, 5, 5, 3);
  const spy = g.spawnUnit(p, 'envoy', 4, 5);
  const mv = spy.movesLeft;
  check('envoy enters the foreign city', g.tryMoveOrAttack(spy, 5, 5) && spy.x === 5);
  check('entering spent a move', spy.movesLeft === Math.max(0, mv - 1), `${mv} → ${spy.movesLeft}`);
  check('spy menu offered', g.pendingArrival?.kind === 'spy' && g.pendingArrival.cityId === foreign.id);
  const spy2 = g.spawnUnit(p, 'envoy', 4, 6);
  spy2.movesLeft = 0;
  check('no moves left: cannot step in', !g.tryMoveOrAttack(spy2, 5, 5) && spy2.x === 4);
}

// ---------------------------------------------------------------------------
section('4. AI buys emergency defenders (even right after finishing a project)');
{
  const { g, e } = board();
  const ai = 0 === g.config.playerCivId ? e : 0;
  const threatened = city(g, ai, 4, 5, 4);
  // Build 1 (Civ II): units cost twice as much per shield to buy; an empty box doubles again.
  g.civs[ai]!.gold = 2000;
  const enemyCiv = g.civs.find((c) => c.inGame && c.id !== ai && !c.isBarbarian)!.id;
  declareWar(g.civs[ai]!, g.civs[enemyCiv]!);
  g.spawnUnit(enemyCiv, 'legion', 5, 5);
  g.spawnUnit(enemyCiv, 'legion', 5, 6);
  threatened.completedTurn = g.turn; // just finished something this turn
  threatened.production = 'temple';
  runAI(g, ai, { forceSeat: true });
  const bought = threatened.boughtTurn === g.turn;
  check('threatened AI city buys a defender', bought && !!threatened.production && g.getUnitType(threatened.production)?.role === 'military', `prod ${threatened.production} bought ${threatened.boughtTurn} turn ${g.turn} gold ${g.civs[ai]!.gold}`);
  g.endTurn();
  const def = g.unitsAt(threatened.x, threatened.y).filter((u) => u.civId === ai && g.getUnitType(u.typeId).defense > 0);
  check('the defender stands in the city next turn', def.length > 0 || threatened.civId !== ai);
  // The human still waits a turn after a completion (no double production).
  const { g: h, p: hp } = board();
  const hc = city(h, hp, 3, 3, 4);
  h.civs[hp]!.gold = 900;
  hc.production = 'warrior';
  hc.completedTurn = h.turn;
  check('player: no buying the turn a project completed', !h.hurryInfo(hc).ok);
  const he = h.civs.find((c) => c.inGame && c.id !== hp && !c.isBarbarian)!.id;
  declareWar(h.civs[hp]!, h.civs[he]!);
  h.spawnUnit(he, 'legion', 4, 4);
  check('player: an emergency defender may still be bought', h.hurryInfo(hc).ok, h.hurryInfo(hc).reason);
  hc.production = 'temple';
  check('player: but not an improvement', !h.hurryInfo(hc).ok);
}

// ---------------------------------------------------------------------------
section('5. Research cost: map scale and UI estimate agree with the engine');
{
  const small = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 3, opponents: 3 });
  const medium = new Game({ mapSize: 'medium', difficulty: 'prince', playerCivId: 0, seed: 3, opponents: 3 });
  const techs = TECHS.slice(0, 20).map((t) => t.id);
  small.civs[1]!.techs = [...techs];
  medium.civs[1]!.techs = [...techs];
  const cs = small.researchCost(small.civs[1]!);
  const cm = medium.researchCost(medium.civs[1]!);
  check('medium maps research dearer than small', cm > cs, `${cs} vs ${cm}`);
  check('scale matches the table', Math.abs(cm - Math.round(researchCostFor(medium.civs[1]!, undefined, mapResearchScale('medium')))) <= 1);
  const civ = small.civs[0]!;
  civ.techs = [...techs];
  const t = TECHS.find((x) => !civ.techs.includes(x.id) && x.requires.every((r) => civ.techs.includes(r)))!;
  civ.researching = t.id;
  civ.researchProgress = 7;
  const cost = small.researchCost(civ, t.id);
  const est = estimateResearchTurns(civ, t, 13, cost);
  check('estimateResearchTurns uses the engine cost', est === Math.ceil((cost - 7) / 13), `${est}`);
}

// ---------------------------------------------------------------------------
section('6. Barbarian leader has its own sprite');
{
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/assets');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'units.json'), 'utf8')) as { frameW: number; frameH: number; cols: number; types: string[] };
  const png = PNG.sync.read(fs.readFileSync(path.join(dir, 'units.png')));
  const frame = (id: string) => {
    const i = meta.types.indexOf(id);
    const out: number[] = [];
    if (i < 0) return out;
    const ox = (i % meta.cols) * meta.frameW;
    const oy = Math.floor(i / meta.cols) * meta.frameH;
    for (let y = 0; y < meta.frameH; y++) for (let x = 0; x < meta.frameW; x++) {
      const k = ((oy + y) * png.width + ox + x) * 4;
      out.push(png.data[k]!, png.data[k + 1]!, png.data[k + 2]!, png.data[k + 3]!);
    }
    return out;
  };
  const leader = frame('barbarian_leader');
  const explorer = frame('explorer');
  check('units.json lists barbarian_leader', leader.length > 0);
  check('leader frame is drawn (not blank)', leader.some((v, i) => i % 4 === 3 && v > 0));
  check('leader frame differs from the Explorer', leader.join(',') !== explorer.join(','));
  check('explorer frame unchanged position (append-only)', meta.types.indexOf('explorer') < meta.types.indexOf('barbarian_leader'));
}

// ---------------------------------------------------------------------------
section('7. Compact saves: fog bitmasks round-trip; old array saves still load');
{
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 5, opponents: 3 });
  for (let i = 0; i < 20; i++) {
    runAI(g, 0, { forceSeat: true });
    g.endTurn();
  }
  g.map.tiles[3]![4]!.improvement = 'mine';
  g.map.tiles[3]![4]!.pollution = true;
  const canon = (tiles: unknown[][]) =>
    JSON.stringify(tiles.map((r) => r.map((t) => Object.fromEntries(Object.entries(t as object).sort(([a], [b]) => a.localeCompare(b))))));
  const before = canon(g.map.tiles);
  const packed = JSON.parse(JSON.stringify(g.serialize())) as any;
  const sample = packed.map.tiles[3][4];
  check('saved tiles use bitmasks, no per-civ arrays', typeof sample.eb === 'number' && !('explored' in sample) && !('x' in sample));
  const size = JSON.stringify(packed).length;
  Game.migrateSave(packed);
  check('packed tiles round-trip exactly', canon(packed.map.tiles) === before);
  // Legacy save (arrays, every field present) is untouched by the unpacker.
  const legacy = JSON.parse(JSON.stringify({ ...(g.serialize() as object), map: { width: g.map.width, height: g.map.height, tiles: g.map.tiles } }));
  Game.migrateSave(legacy);
  check('legacy array saves still load', canon(legacy.map.tiles) === before);
  check('save is compact', size < JSON.stringify(legacy).length / 2, `${size} vs ${JSON.stringify(legacy).length}`);
}

console.log(failed ? `\n${failed} gaps check(s) FAILED` : '\nAll gaps checks passed.');
process.exit(failed ? 1 : 0);
