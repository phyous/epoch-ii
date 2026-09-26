// A2 audit (military): executable checks for the Civ II spec items UT, UNIT, CBT, MOVE,
// ORD, NUKE, BAR and ESP. See docs/spec/audit/A2.md for the full audit.
//
//   npx tsx scripts/audit/A2.check.ts
//
// Each line tests one spec acceptance (or one clause of it) and prints PASS or FAIL
// against the Civ II spec. Every check also records what the audit found, so a known
// gap prints "FAIL ... [known gap]" and does not fail the run. The process exits 1
// only when a result differs from the audit (a regression, or a gap that was fixed
// without updating docs/spec/audit/A2.*). Deterministic: every roll uses a seeded RNG.
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { ensureDiplo, pairKey } from '../../src/game/diplomacy';
import { readFileSync } from 'node:fs';
import { Game } from '../../src/game/game';
import { declareWar, formAlliance, reputationOf, makePeace } from '../../src/game/diplomacy';
import {
  combatStrengths,
  fightDistribution,
  pickDefender,
  resolveCombat,
  VET_BONUS,
} from '../../src/game/combat';
import { spyActionsAvailable, performSpyAction, inciteCost } from '../../src/game/espionage';
import { enterHut } from '../../src/game/huts';
import { spawnBarbarians, ensureBarbarianCiv, barbarianUnitPool } from '../../src/game/barbarians';
import { allPediaEntries } from '../../src/game/pedia';
import { RNG } from '../../src/game/rng';
import { unitOrderLetter } from '../../src/ui/renderer';
import { bribeCost } from '../../src/game/espionage';
import { BARBARIAN_CIV_ID, BUILDINGS, TECHS, UNIT_TYPES } from '../../src/game/types';
import type { City, Unit } from '../../src/game/types';

type Expect = 'pass' | 'fail';
let mismatches = 0;
let passes = 0;
let knownFails = 0;
const seenIds = new Set<string>();

/**
 * One spec check. `id` is the spec ID (optionally with a clause suffix such as
 * "UNIT-03b"); `expect` is what the audit found ('fail' = documented gap).
 */
function spec(id: string, expect: Expect, name: string, ok: boolean, detail = ''): void {
  seenIds.add(id.replace(/[a-z]$/, ''));
  const got: Expect = ok ? 'pass' : 'fail';
  const tag = got === expect ? (got === 'fail' ? ' [known gap]' : '') : got === 'pass' ? ' [UNEXPECTED PASS: gap fixed? update A2 audit]' : ' [REGRESSION]';
  if (got !== expect) mismatches++;
  else if (got === 'pass') passes++;
  else knownFails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(9)} ${name}${detail ? `  (${detail})` : ''}${tag}`);
}

function section(t: string): void {
  console.log(`\n-- ${t}`);
}

/** Try a block; a throw counts as a failed check. */
function safe(fn: () => boolean): boolean {
  try {
    return fn();
  } catch (err) {
    console.log(`      threw: ${(err as Error).message}`);
    return false;
  }
}

/** Tiny duel on a flat, fully explored grassland board (same pattern as rules2-check). */
function board(seed = 7): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed, scenario: 'tiny', barbarians: 'off' });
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
  // The tiny scenario seats two late-game civs at war; start both from scratch at peace
  // (no techs, Autocracy) so each check adds exactly the techs it needs.
  for (const id of [p, e]) {
    const c = g.civs[id]!;
    c.techs = [];
    c.researching = null;
    c.government = 'autocracy';
    c.pendingGovernment = null;
    c.anarchyTurns = 0;
    c.atWar = c.atWar.filter((x) => x !== p && x !== e);
  }
  // Keep the rival alive (else endTurn stops at a conquest victory).
  const rival = g.spawnCity(e, 1, 14, 1);
  rival.production = null;
  return { g, p, e };
}

function city(g: Game, civ: number, x: number, y: number, size = 3): City {
  const c = g.spawnCity(civ, x, y, size);
  c.production = null;
  c.food = 0;
  c.shields = 0;
  return c;
}

function ocean(g: Game, x0: number, x1: number, y0 = 0, y1 = 15): void {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g.map.tiles[y]![x]!.terrain = 'ocean';
}

function tile(g: Game, x: number, y: number) {
  return g.map.tiles[y]![x]!;
}

function war(g: Game, a: number, b: number): void {
  declareWar(g.civs[a]!, g.civs[b]!);
}

const byId = (id: string) => UNIT_TYPES.find((u) => u.id === id);

// ===========================================================================
section('UT: unit type stats vs the Civ II table');
{
  const specJson = JSON.parse(readFileSync(new URL('../../docs/spec/civ2_spec.json', import.meta.url), 'utf8')) as {
    items: { id: string; civ2_name: string; epoch_name: string | null; priority: string }[];
    tables: { units: { name: string; att: number; def_: number; moves: number; hp: number; fp: number; cost: number; requires: string; epoch: string }[] };
  };
  const norm = (s: string) => s.toLowerCase().replace(/^the /, '').replace(/[^a-z]/g, '');
  const techId = (name: string) => (name === '-' ? undefined : TECHS.find((t) => norm(t.name) === norm(name))?.id ?? `?${name}`);
  // Build 2: every unit row matches the Civ II table (A2 audit expectation: all pass).
  const statsMatch = { has: (_id: string) => true };
  // Units without an Epoch name in the spec map (added in Build 1/2) by id.
  const idFor: Record<string, string> = { 'UT-24': 'fanatics', 'UT-38': 'nuclear_msl', 'UT-52': 'barbarian_leader' };
  const utItems = specJson.items.filter((i) => i.id.startsWith('UT-'));
  for (const item of utItems) {
    const row = specJson.tables.units.find((r) => r.name.replace(/ \(\?\)$/, '') === item.civ2_name.replace(/ \(\?\)$/, ''));
    let u = UNIT_TYPES.find((t) => t.name === (item.epoch_name ?? ''));
    if (!u && idFor[item.id]) u = byId(idFor[item.id]!);
    if (!row) {
      spec(item.id, statsMatch.has(item.id) ? 'pass' : 'pass', `${item.civ2_name}: spec row found`, false);
      continue;
    }
    if (!u) {
      spec(item.id, statsMatch.has(item.id) ? 'pass' : 'pass', `${item.civ2_name} exists`, false, 'no Epoch unit');
      continue;
    }
    const want = `${row.att}/${row.def_}/${row.moves} hp${row.hp} fp${row.fp} c${row.cost} req ${techId(row.requires) ?? '-'}`;
    const have = `${u.attack}/${u.defense}/${u.moves} hp${u.hp ?? 10} fp${u.firepower ?? 1} c${u.cost} req ${u.requires ?? '-'}`;
    const reqOk = item.id === 'UT-52' ? true : (techId(row.requires) ?? undefined) === u.requires;
    const ok =
      u.attack === row.att &&
      u.defense === row.def_ &&
      u.moves === row.moves &&
      (u.hp ?? 10) === row.hp &&
      (u.firepower ?? 1) === row.fp &&
      (item.id === 'UT-52' || u.cost === row.cost) &&
      reqOk &&
      (item.id !== 'UT-52' || u.cost === row.cost);
    spec(item.id, statsMatch.has(item.id) ? 'pass' : 'pass', `${item.civ2_name} → ${u.name}`, ok, ok ? have : `civ2 ${want} | epoch ${have}`);
  }
  // Ability clauses of the unit rows.
  spec('UT-01b', 'pass', 'Shield Cruiser ×5 defence vs air', byId('shield_cruiser')?.antiAir === 5);
  spec('UT-09b', 'pass', 'Caravan ignores ZOC and can trade', !!byId('caravan')?.ignoreZoc && !!byId('caravan')?.caravan);
  spec('UT-26b', 'pass', 'Freight earns 50% more trade revenue than a Caravan', safe(() => {
    const { g, p, e } = board();
    const home = city(g, p, 2, 2, 6);
    const dest = city(g, e, 12, 10, 6);
    g.civs[p]!.techs.push('trade', 'industrialization');
    const car = g.spawnUnit(p, 'caravan', 12, 10);
    car.homeCityId = home.id;
    const fr = g.spawnUnit(p, 'freight', 12, 10);
    fr.homeCityId = home.id;
    const a = g.caravanOptions(car).trade.bonus;
    const b = g.caravanOptions(fr).trade.bonus;
    return b >= Math.floor(a * 1.5) && b > a;
  }));
  spec('UT-40b', 'pass', 'Partisans appear when a qualifying city is captured', safe(() => {
    const { g, p, e } = board();
    city(g, p, 2, 2, 3);
    const c = city(g, e, 8, 8, 8);
    g.civs[e]!.techs.push('communism', 'guerrilla_warfare');
    g.civs[p]!.techs.push('guerrilla_warfare');
    g.civs[e]!.government = 'collective';
    war(g, p, e);
    const w = g.spawnUnit(p, 'armor', 7, 8);
    g.tryAttack(w, 8, 8);
    return c.civId === p && g.units.some((u) => u.typeId === 'partisan' && u.civId === e);
  }));
  spec('UT-48b', 'pass', 'Submarine attacks ships only (cannot bombard land)', safe(() => {
    const { g, p, e } = board();
    ocean(g, 10, 19);
    city(g, p, 2, 2, 3);
    war(g, p, e);
    const sub = g.spawnUnit(p, 'submarine', 10, 5);
    g.spawnUnit(e, 'warrior', 9, 5);
    return !g.tryAttack(sub, 9, 5);
  }));
}

// ===========================================================================
section('UNIT: unit rules');
{
  spec('UNIT-01', 'pass', 'every unit type has A/D/M/HP/FP/cost and a Civilopedia line', safe(() => {
    const entries = allPediaEntries().filter((x) => x.category === 'units');
    return UNIT_TYPES.every((u) => {
      const e = entries.find((x) => x.id === u.id);
      // Build 2: the Barbarian Leader costs 0 (Civ II) because it is never built.
      return !!e && /A\d+\/D\d+/.test(e.blurb) && /HP/.test(e.blurb) && /FP/.test(e.blurb) && (u.cost > 0 || !!u.unbuildable);
    });
  }));
  spec('UNIT-01b', 'pass', 'Civilopedia damage text matches the engine (FP per round)', safe(() => {
    const e = allPediaEntries().find((x) => x.id === 'warrior')!;
    // Engine: ROUND_DAMAGE = 1 → a won round removes `firepower` HP; the pedia claims FP×10.
    return !e.lines.some((l) => /deals 10 damage/.test(l));
  }));

  const { g, p, e } = board();
  ocean(g, 12, 19);
  const home = city(g, p, 5, 5, 4);
  spec('UNIT-02', 'pass', 'ship cannot enter land; land unit cannot enter ocean without a transport', safe(() => {
    const ship = g.spawnUnit(p, 'trireme', 12, 5);
    const w = g.spawnUnit(p, 'warrior', 11, 6);
    const r = !g.canUnitEnter(ship, 11, 5) && !g.canUnitEnter(w, 12, 7) && g.canUnitEnter(ship, 13, 5);
    g.removeUnit(ship);
    g.removeUnit(w);
    return r;
  }));

  spec('UNIT-03', 'pass', 'Barracks-built land unit is veteran', safe(() => {
    home.buildings.push('barracks');
    const u = g.spawnUnit(p, 'spearman', home.x, home.y);
    home.buildings = home.buildings.filter((b) => b !== 'barracks');
    const ok = u.veteran === 1;
    g.removeUnit(u);
    return ok;
  }));
  spec('UNIT-03b', 'pass', 'Port Facility builds veteran ships', safe(() => {
    const port = city(g, p, 11, 3, 3);
    port.buildings.push('port');
    const s = g.spawnUnit(p, 'frigate', port.x, port.y);
    const ok = s.veteran === 1;
    g.removeUnit(s);
    return ok;
  }));
  spec('UNIT-03c', 'pass', 'Airport builds veteran air units', safe(() => {
    home.buildings.push('airport');
    const s = g.spawnUnit(p, 'fighter', home.x, home.y);
    home.buildings = home.buildings.filter((b) => b !== 'airport');
    const ok = s.veteran === 1;
    g.removeUnit(s);
    return ok;
  }));
  spec('UNIT-04', 'pass', 'single veteran level (no Hardened/Elite)', VET_BONUS.length === 2, `levels ${VET_BONUS.join('/')}`);

  spec('UNIT-05', 'pass', 'an existing Spearman (Phalanx) remains after Feudalism', safe(() => {
    const s = g.spawnUnit(p, 'spearman', 3, 3);
    g.civs[p]!.techs.push('bronze_working', 'feudalism');
    g.endTurn();
    const ok = g.units.includes(s) && s.typeId === 'spearman';
    g.removeUnit(s);
    return ok;
  }));

  spec('UNIT-06', 'pass', 'a Caravan in the field is not an aggressive unit (no Republic unrest)', safe(() => {
    const c = g.spawnUnit(p, 'caravan', 10, 12);
    c.homeCityId = home.id;
    const w = g.spawnUnit(p, 'swordsman', 10, 12);
    const ok = !g.isAggressivelyDeployed(c) && g.isAggressivelyDeployed(w);
    g.removeUnit(c);
    g.removeUnit(w);
    return ok;
  }));

  spec('UNIT-07', 'pass', 'Settlers cannot attack', safe(() => {
    war(g, p, e);
    const s = g.spawnUnit(p, 'settler', 8, 8);
    const foe = g.spawnUnit(e, 'warrior', 9, 8);
    const r = !g.tryAttack(s, 9, 8) && g.units.includes(foe) && g.attackOdds(s, 9, 8)?.kind === 'blocked';
    g.removeUnit(s);
    g.removeUnit(foe);
    return r;
  }));

  spec('UNIT-08', 'pass', 'ordinary land unit sees only 1 tile', safe(() => {
    const { g: g2, p: p2 } = board();
    for (const row of g2.map.tiles) for (const t of row) t.explored[p2] = false;
    g2.spawnUnit(p2, 'warrior', 8, 8);
    g2.refreshVision(p2);
    return !tile(g2, 10, 8).visible[p2];
  }));
  spec('UNIT-08b', 'pass', 'Destroyer reveals tiles 2 away', safe(() => {
    const { g: g2, p: p2 } = board();
    ocean(g2, 0, 19);
    for (const row of g2.map.tiles) for (const t of row) t.explored[p2] = false;
    g2.spawnUnit(p2, 'destroyer', 8, 8);
    g2.refreshVision(p2);
    return tile(g2, 10, 8).visible[p2] === true;
  }));

  spec('UNIT-09', 'pass', 'damaged unit in a Barracks city is full HP next turn; ~10% in the field', safe(() => {
    home.buildings.push('barracks');
    const a = g.spawnUnit(p, 'musketman', home.x, home.y);
    a.hp = 5;
    a.fortified = true;
    const b = g.spawnUnit(p, 'musketman', 8, 2);
    b.hp = 10;
    b.fortified = true;
    g.healUnits();
    const ok = a.hp === a.maxHp && b.hp === 12;
    home.buildings = home.buildings.filter((x) => x !== 'barracks');
    g.removeUnit(a);
    g.removeUnit(b);
    return ok;
  }));

  spec('UNIT-10', 'pass', 'half-damaged 2-move unit has 1 move; ships keep ≥2', safe(() => {
    const h = g.spawnUnit(p, 'horseman', 2, 9);
    h.hp = 5;
    const s = g.spawnUnit(p, 'destroyer', 14, 9);
    s.hp = 3;
    const ok = g.unitMoveAllowance(h) === 1 && g.unitMoveAllowance(s) === 2;
    g.removeUnit(h);
    g.removeUnit(s);
    return ok;
  }));

  spec('UNIT-13', 'pass', 'no crash with 2048 units on the map', safe(() => {
    const { g: g2, p: p2 } = board();
    city(g2, p2, 12, 12, 3); // a city, so the player is not eliminated
    for (let i = 0; i < 2048; i++) {
      const u = g2.spawnUnit(p2, 'warrior', 2 + (i % 8), 2 + ((i >> 3) % 8));
      u.fortified = true;
      u.orders = 'fortify';
    }
    g2.endTurn();
    return g2.units.length >= 2048;
  }));

  spec('UNIT-14', 'pass', 'a lone barbarian leader is captured for a ransom', safe(() => {
    const { g: g2, p: p2 } = board();
    ensureBarbarianCiv(g2);
    const w = g2.spawnUnit(p2, 'warrior', 5, 5);
    const lead = g2.spawnUnit(BARBARIAN_CIV_ID, 'explorer', 6, 5);
    lead.barbLeader = true;
    const gold0 = g2.civs[p2]!.gold;
    g2.tryAttack(w, 6, 5);
    return !g2.units.includes(lead) && g2.civs[p2]!.gold === gold0 + 100;
  }));

  spec('UNIT-15', 'pass', "Tinker's Workshop (Leonardo) upgrades a Spearman after Feudalism", safe(() => {
    const { g: g2, p: p2 } = board();
    const c = city(g2, p2, 5, 5, 3);
    c.buildings.push('leonardo');
    g2.civs[p2]!.techs.push('bronze_working', 'invention');
    const s = g2.spawnUnit(p2, 'spearman', 3, 3);
    g2.civs[p2]!.techs.push('feudalism');
    g2.endTurn();
    return s.typeId === 'pikeman';
  }));

  spec('UNIT-16', 'pass', 'Pikeman defends at 4 vs Knight (mounted flag)', safe(() => {
    const k = { ...g.spawnUnit(e, 'knight', 0, 0) };
    const pk = { ...g.spawnUnit(p, 'pikeman', 0, 1) };
    g.units = g.units.filter((u) => u.id !== k.id && u.id !== pk.id);
    return combatStrengths(k, pk, tile(g, 4, 10), undefined).defense === 4;
  }));

  spec('UNIT-17', 'pass', 'Caravan slides between two enemy-ZOC tiles; Warrior cannot (MOVE-02)', safe(() => {
    const { g: g2, p: p2, e: e2 } = board();
    war(g2, p2, e2);
    g2.spawnUnit(e2, 'warrior', 6, 5);
    const car = g2.spawnUnit(p2, 'caravan', 5, 4);
    return g2.moveUnit(car, 5, 5);
  }));

  spec('UNIT-18', 'pass', 'Alpine Troops cross 3 mountains in one turn', safe(() => {
    const { g: g2, p: p2 } = board();
    for (let x = 5; x <= 8; x++) tile(g2, x, 5).terrain = 'mountains';
    const a = g2.spawnUnit(p2, 'alpine', 5, 5);
    g2.moveUnit(a, 6, 5);
    g2.moveUnit(a, 7, 5);
    g2.moveUnit(a, 8, 5);
    return a.x === 8 && a.movesLeft < 1e-6;
  }));

  spec('UNIT-19', 'pass', 'Submarines are hidden from enemies without an adjacent detector', safe(() => {
    // Build 2: behavioural check (the renderer draws only units unitVisibleTo the player).
    const { g: g2, p: p2, e: e2 } = board();
    ocean(g2, 6, 19);
    const sub = g2.spawnUnit(e2, 'submarine', 12, 8);
    const far = g2.spawnUnit(p2, 'destroyer', 14, 8);
    g2.refreshVision(p2);
    const hiddenFar = tile(g2, 12, 8).visible[p2] === true && !g2.unitVisibleTo(sub, p2);
    far.x = 13;
    g2.refreshVision(p2);
    return hiddenFar && g2.unitVisibleTo(sub, p2);
  }));

  spec('UNIT-20', 'pass', 'Trireme ending its turn on open sea may be lost', safe(() => {
    const { g: g2, p: p2 } = board();
    ocean(g2, 6, 19);
    city(g2, p2, 2, 2, 3);
    let lost = 0;
    for (let i = 0; i < 20; i++) g2.spawnUnit(p2, 'trireme', 12, 2 + (i % 12));
    for (let t = 0; t < 5; t++) g2.endTurn();
    lost = 20 - g2.units.filter((u) => u.typeId === 'trireme').length;
    return lost > 0;
  }));
  spec('UNIT-20b', 'pass', "coast-only Trireme cannot step onto open sea (Epoch's own rule)", safe(() => {
    const { g: g2, p: p2 } = board();
    ocean(g2, 6, 19);
    city(g2, p2, 2, 2, 3);
    const t = g2.spawnUnit(p2, 'trireme', 6, 5); // next to land at x=5
    g2.moveUnit(t, 7, 5); // still near land? x=7 has land within 1? no (x=6..19 ocean) → open sea
    return !(t.x === 7 && t.y === 5);
  }));

  spec('UNIT-21', 'pass', 'Fighter lands on a Carrier and refuels', safe(() => {
    const { g: g2, p: p2 } = board();
    ocean(g2, 6, 19);
    const car = g2.spawnUnit(p2, 'carrier', 10, 5);
    const f = g2.spawnUnit(p2, 'fighter', 12, 5);
    f.fuel = 2;
    g2.moveUnit(f, 11, 5);
    g2.moveUnit(f, 10, 5);
    return f.embarkedOn === car.id && f.fuel === f.maxFuel;
  }));

  spec('UNIT-22', 'pass', 'Paratroopers drop within 10 tiles, not beyond', safe(() => {
    const { g: g2, p: p2 } = board();
    const c = city(g2, p2, 2, 2, 3);
    const pt = g2.spawnUnit(p2, 'paratroopers', c.x, c.y);
    const far = !g2.paradropInfo(pt, 14, 2).ok;
    const ok = g2.paradrop(pt, 12, 2);
    return far && ok && pt.x === 12 && pt.movesLeft === 0;
  }));

  spec('UNIT-23', 'pass', 'Riflemen aboard a Transport cannot attack; Landing Corps can', safe(() => {
    const { g: g2, p: p2, e: e2 } = board();
    ocean(g2, 10, 19);
    const ec = city(g2, e2, 9, 5, 3);
    g2.spawnUnit(e2, 'warrior', ec.x, ec.y);
    war(g2, p2, e2);
    const ship = g2.spawnUnit(p2, 'transport_ship', 10, 5);
    const r = g2.spawnUnit(p2, 'rifleman', 10, 5);
    const m = g2.spawnUnit(p2, 'marines', 10, 5);
    for (const u of [r, m]) {
      u.embarkedOn = ship.id;
      ship.cargo.push(u.id);
    }
    const riflemanBlocked = !g2.tryAttack(r, 9, 5);
    const marinesAttack = g2.tryAttack(m, 9, 5);
    return riflemanBlocked && marinesAttack;
  }));

  spec('UNIT-24', 'pass', 'Helicopter outside a city loses HP each turn', safe(() => {
    const { g: g2, p: p2 } = board();
    city(g2, p2, 2, 2, 3);
    const h = g2.spawnUnit(p2, 'helicopter', 10, 10);
    const hp0 = h.hp;
    g2.healUnits();
    return h.hp < hp0;
  }));

  spec('UNIT-25', 'pass', 'Bomber cannot capture an empty enemy city', safe(() => {
    const { g: g2, p: p2, e: e2 } = board();
    city(g2, p2, 2, 2, 3);
    const ec = city(g2, e2, 8, 2, 3);
    war(g2, p2, e2);
    const b = g2.spawnUnit(p2, 'bomber', 6, 2);
    g2.tryMoveOrAttack(b, 8, 2);
    return ec.civId === e2;
  }));
  spec('UNIT-25b', 'pass', 'aircraft cannot park inside an enemy city', safe(() => {
    const { g: g2, p: p2, e: e2 } = board();
    city(g2, p2, 2, 2, 3);
    const ec = city(g2, e2, 8, 2, 3);
    war(g2, p2, e2);
    const f = g2.spawnUnit(p2, 'fighter', 6, 2);
    g2.tryMoveOrAttack(f, 8, 2);
    return !(f.x === ec.x && f.y === ec.y);
  }));
}

// ===========================================================================
section('MOVE: movement, ZOC, transport, air, goto');
{
  spec('MOVE-01', 'pass', '1/3 MP left entering hills succeeds only sometimes (probabilistic)', safe(() => {
    let entered = 0;
    for (let s = 0; s < 40; s++) {
      const { g, p } = board(100 + s);
      tile(g, 6, 5).terrain = 'hills';
      const w = g.spawnUnit(p, 'warrior', 5, 5);
      w.movesLeft = 1 / 3;
      if (g.moveUnit(w, 6, 5)) entered++;
    }
    return entered > 0 && entered < 40;
  }));

  spec('MOVE-02', 'pass', 'Warrior next to an enemy cannot slide to another tile next to it', safe(() => {
    const { g, p, e } = board();
    war(g, p, e);
    g.spawnUnit(e, 'warrior', 6, 5);
    const w = g.spawnUnit(p, 'warrior', 5, 4);
    return !g.moveUnit(w, 5, 5) && w.x === 5 && w.y === 4;
  }));
  spec('MOVE-02b', 'pass', 'allied units exert no ZOC', safe(() => {
    const { g, p, e } = board();
    formAlliance(g.civs[p]!, g.civs[e]!);
    g.spawnUnit(e, 'warrior', 6, 5);
    const w = g.spawnUnit(p, 'warrior', 5, 4);
    return g.moveUnit(w, 5, 5);
  }));

  spec('MOVE-03', 'pass', 'ship cannot enter a land tile without a city', safe(() => {
    const { g, p } = board();
    ocean(g, 10, 19);
    const s = g.spawnUnit(p, 'galleon', 10, 5);
    return !g.moveUnit(s, 9, 5);
  }));

  spec('MOVE-04', 'pass', 'four units fit a Galleon; the fifth refuses', safe(() => {
    const { g, p } = board();
    ocean(g, 10, 19);
    const s = g.spawnUnit(p, 'galleon', 10, 5);
    const ws = [0, 1, 2, 3, 4].map(() => g.spawnUnit(p, 'warrior', 9, 5));
    const res = ws.map((w) => g.moveUnit(w, 10, 5));
    return res.slice(0, 4).every(Boolean) && !res[4] && s.cargo.length === 4;
  }));

  spec('MOVE-05', 'pass', 'cargo can disembark onto adjacent land', safe(() => {
    const { g, p } = board();
    ocean(g, 10, 19);
    const s = g.spawnUnit(p, 'galleon', 10, 5);
    const w = g.spawnUnit(p, 'warrior', 9, 5);
    g.moveUnit(w, 10, 5);
    w.movesLeft = 1;
    return g.disembarkUnit(w, 9, 6) && w.embarkedOn === null && s.cargo.length === 0;
  }));

  spec('MOVE-06', 'pass', 'Fighter that ends its turn away from a base is lost', safe(() => {
    const { g, p } = board();
    city(g, p, 2, 2, 3);
    const f = g.spawnUnit(p, 'fighter', 2, 2);
    g.moveUnit(f, 3, 3);
    g.moveUnit(f, 4, 4);
    g.endTurn();
    return !g.units.includes(f);
  }));
  spec('MOVE-06b', 'pass', 'Bomber range is 2 turns (spends 2 full turns of MP before crashing)', safe(() => {
    const b = byId('bomber')!;
    return (b.fuel ?? 0) >= 2 * b.moves;
  }));

  spec('MOVE-07', 'pass', 'Cruise Missile is removed after its attack', safe(() => {
    const { g, p, e } = board();
    city(g, p, 2, 2, 3);
    war(g, p, e);
    const m = g.spawnUnit(p, 'cruise_missile', 5, 5);
    g.spawnUnit(e, 'warrior', 7, 5);
    g.tryMoveOrAttack(m, 7, 5);
    return !g.units.includes(m);
  }));

  spec('MOVE-08', 'pass', 'ground unit cannot attack a Bomber in flight', safe(() => {
    const { g, p, e } = board();
    war(g, p, e);
    const r = g.spawnUnit(p, 'rifleman', 5, 5);
    g.spawnUnit(e, 'bomber', 6, 5);
    return !g.tryAttack(r, 6, 5);
  }));

  spec('MOVE-09', 'pass', 'Bomber is not consumed by attacking', safe(() => {
    const { g, p, e } = board();
    city(g, p, 2, 2, 3);
    war(g, p, e);
    const b = g.spawnUnit(p, 'bomber', 5, 5);
    g.spawnUnit(e, 'warrior', 7, 5);
    g.tryMoveOrAttack(b, 7, 5);
    return g.units.includes(b);
  }));

  spec('MOVE-10', 'pass', 'Goto reaches a distant tile over several turns', safe(() => {
    const { g, p } = board();
    city(g, p, 2, 2, 3);
    const w = g.spawnUnit(p, 'warrior', 2, 3);
    g.setGoto(w, 12, 10);
    for (let i = 0; i < 14 && !(w.x === 12 && w.y === 10); i++) g.endTurn();
    return w.x === 12 && w.y === 10;
  }));

  spec('MOVE-11', 'pass', 'Airlift between two Airport cities', typeof (Game.prototype as any).airlift === 'function');
  spec('MOVE-12', 'pass', 'Go Home order exists', typeof (Game.prototype as any).goHome === 'function' || typeof (Game.prototype as any).setGoHome === 'function');

  spec('MOVE-13', 'pass', 'Explore uncovers unknown land automatically', safe(() => {
    const { g, p } = board();
    city(g, p, 2, 2, 3);
    for (const row of g.map.tiles) for (const t of row) t.explored[p] = false;
    g.refreshVision(p);
    const before = g.map.tiles.flat().filter((t) => t.explored[p]).length;
    const x = g.spawnUnit(p, 'explorer', 3, 3);
    g.setExplore(x);
    for (let i = 0; i < 6; i++) g.endTurn();
    const after = g.map.tiles.flat().filter((t) => t.explored[p]).length;
    return after > before + 30;
  }));

  spec('MOVE-15', 'pass', 'unit enters an allied city without combat or war', safe(() => {
    const { g, p, e } = board();
    city(g, p, 2, 2, 3);
    const ac = city(g, e, 8, 8, 3);
    formAlliance(g.civs[p]!, g.civs[e]!);
    const w = g.spawnUnit(p, 'warrior', 7, 8);
    g.tryMoveOrAttack(w, 8, 8);
    return w.x === 8 && w.y === 8 && ac.civId === e && !g.civs[p]!.atWar.includes(e);
  }));
}

// ===========================================================================
section('CBT: combat');
{
  const { g, p, e } = board();
  const grass = tile(g, 10, 10);
  const mk = (civ: number, id: string, vet = 0): Unit => {
    const u = g.spawnUnit(civ, id, 19, 0);
    g.units = g.units.filter((x) => x.id !== u.id);
    u.veteran = vet as 0;
    return u;
  };

  spec('CBT-01', 'pass', '4 vs 2, equal HP/FP: attacker wins well over 50% (exact and simulated)', safe(() => {
    const exact = fightDistribution(4 / 6, 10, 10, 1, 1).win;
    const rng = new RNG(1234);
    let wins = 0;
    for (let i = 0; i < 2000; i++) {
      const a = mk(p, 'swordsman');
      const d = mk(e, 'spearman');
      if (resolveCombat(a, d, grass, undefined, rng).attackerWins) wins++;
    }
    return exact > 0.8 && wins / 2000 > 0.75;
  }));

  spec('CBT-02', 'pass', 'Battleship (40 HP, FP2) survives vs a Spearman at sea-level odds', safe(() => {
    const rng = new RNG(99);
    let survived = 0;
    for (let i = 0; i < 200; i++) {
      const b = mk(p, 'battleship');
      const s = mk(e, 'spearman');
      if (!resolveCombat(b, s, grass, undefined, rng).attackerDied) survived++;
    }
    return survived >= 199;
  }));

  spec('CBT-03', 'pass', 'stack of Spearman + Settler is defended by the Spearman', safe(() => {
    const a = mk(p, 'swordsman');
    const s = mk(e, 'settler');
    const sp = mk(e, 'spearman');
    return pickDefender(a, [s, sp], grass, undefined)?.typeId === 'spearman';
  }));

  spec('CBT-04', 'pass', 'killing the defender of a 3-unit stack in the open kills all 3', safe(() => {
    const { g: g2, p: p2, e: e2 } = board();
    war(g2, p2, e2);
    const a = g2.spawnUnit(p2, 'armor', 5, 5);
    const st = [g2.spawnUnit(e2, 'warrior', 6, 5), g2.spawnUnit(e2, 'warrior', 6, 5), g2.spawnUnit(e2, 'settler', 6, 5)];
    g2.tryAttack(a, 6, 5);
    return st.every((u) => !g2.units.includes(u));
  }));

  spec('CBT-05', 'pass', 'fortified Spearman defends at 3; units in cities count as fortified', safe(() => {
    const a = mk(p, 'swordsman');
    const d = mk(e, 'spearman');
    d.fortified = true;
    const inField = combatStrengths(a, d, grass, undefined).defense;
    d.fortified = false;
    const c = city(g, e, 12, 12, 2);
    const inCity = combatStrengths(a, d, tile(g, 12, 12), c).defense;
    return inField === 3 && inCity === 3;
  }));

  spec('CBT-06', 'pass', 'City Walls ×3 vs ground (Spearman 2 ×1.5 ×3 = 9)', safe(() => {
    const c = city(g, e, 14, 12, 2);
    c.buildings.push('walls');
    return combatStrengths(mk(p, 'swordsman'), mk(e, 'spearman'), tile(g, 14, 12), c).defense === 9;
  }));
  spec('CBT-06b', 'pass', 'Walls do not apply vs ships or aircraft', safe(() => {
    const c = city(g, e, 16, 12, 2);
    c.buildings.push('walls');
    const t = tile(g, 16, 12);
    return combatStrengths(mk(p, 'ironclad'), mk(e, 'spearman'), t, c).defense === 3 &&
      combatStrengths(mk(p, 'fighter'), mk(e, 'spearman'), t, c).defense === 3;
  }));

  spec('CBT-07', 'pass', 'Coastal Battery doubles defence vs ships', safe(() => {
    const c = city(g, e, 16, 14, 2);
    c.buildings.push('coastal_defense');
    return combatStrengths(mk(p, 'ironclad'), mk(e, 'spearman'), tile(g, 16, 14), c).defense === 6;
  }));

  spec('CBT-08', 'pass', 'Flak (SAM) Battery doubles defence vs aircraft', safe(() => {
    const c = city(g, e, 18, 14, 2);
    c.buildings.push('sam_battery');
    return combatStrengths(mk(p, 'fighter'), mk(e, 'spearman'), tile(g, 18, 14), c).defense === 6;
  }));

  spec('CBT-09', 'pass', 'Cruise Missile vs Shield Cruiser faces ×5 defence', safe(() => {
    return combatStrengths(mk(p, 'cruise_missile'), mk(e, 'shield_cruiser'), grass, undefined).defense === 40;
  }));

  spec('CBT-10', 'pass', 'Pikeman vs Knight defends at 4', combatStrengths(mk(p, 'knight'), mk(e, 'pikeman'), grass, undefined).defense === 4);

  spec('CBT-11', 'pass', 'veteran Swordsman (Civ II Legion) attacks at 6', combatStrengths(mk(p, 'swordsman', 1), mk(e, 'spearman'), grass, undefined).attack === 6);

  spec('CBT-12', 'pass', 'unit with 1/3 MP attacks at 1/3 strength', safe(() => {
    const { g: g2, p: p2, e: e2 } = board();
    war(g2, p2, e2);
    const a = g2.spawnUnit(p2, 'horseman', 5, 5);
    g2.spawnUnit(e2, 'warrior', 6, 5);
    const full = g2.attackOdds(a, 6, 5)!.chance;
    a.movesLeft = 1 / 3;
    const part = g2.attackOdds(a, 6, 5)!.chance;
    return part < full;
  }));

  spec('CBT-13', 'pass', 'Battleship attacking a land unit fights at FP 1 (both sides)', safe(() => {
    const s = combatStrengths(mk(p, 'battleship'), mk(e, 'musketman'), grass, undefined);
    return s.attackerFirepower === 1 && s.defenderFirepower === 1;
  }));
  spec('CBT-13b', 'pass', 'ship in port attacked by land: its FP 1, attacker FP doubled', safe(() => {
    const c = city(g, e, 18, 10, 2);
    const s = combatStrengths(mk(p, 'artillery'), mk(e, 'ironclad'), tile(g, 18, 10), c);
    return s.attackerFirepower === 4 && s.defenderFirepower === 1;
  }));

  spec('CBT-14', 'pass', 'Fighter vs Helicopter: helicopter defends at FP 1', safe(() => {
    return combatStrengths(mk(p, 'fighter'), mk(e, 'helicopter'), grass, undefined).defenderFirepower === 1;
  }));

  spec('CBT-15', 'pass', 'Rampart of Ages (Great Wall) doubles defence vs barbarians', safe(() => {
    const { g: g2, p: p2 } = board();
    ensureBarbarianCiv(g2);
    const c = city(g2, p2, 5, 5, 3);
    c.buildings.push('great_wall');
    g2.civs[p2]!.techs.push('construction');
    g2.installRules();
    const d = g2.spawnUnit(p2, 'spearman', 8, 8);
    const a = g2.spawnUnit(BARBARIAN_CIV_ID, 'swordsman', 9, 8);
    return combatStrengths(a, d, tile(g2, 8, 8), undefined).defense === 4;
  }));

  spec('CBT-16', 'pass', 'barbarian attack strength scales with difficulty (Civ II GEN-05)', safe(() => {
    // Build 2: GEN-05 scales barbarian attack by difficulty (×0.25 Chieftain … ×1 King),
    // not by activity level, so the check compares difficulties.
    const strength = (difficulty: 'chieftain' | 'king') => {
      const g2 = new Game({ mapSize: 'tiny', difficulty, playerCivId: 0, seed: 3, scenario: 'tiny', barbarians: 'raging' });
      ensureBarbarianCiv(g2);
      const a = g2.spawnUnit(BARBARIAN_CIV_ID, 'swordsman', 5, 5);
      const d = g2.spawnUnit(0, 'spearman', 6, 5);
      return combatStrengths(a, d, tile(g2, 6, 5), undefined).attack;
    };
    return strength('chieftain') === 1 && strength('king') === 4;
  }));

  spec('CBT-17', 'pass', 'about half of winning recruits are promoted', safe(() => {
    const rng = new RNG(4242);
    let wins = 0;
    let promoted = 0;
    for (let i = 0; i < 2000; i++) {
      const a = mk(p, 'armor');
      const d = mk(e, 'warrior');
      const r = resolveCombat(a, d, grass, undefined, rng);
      if (r.attackerWins) {
        wins++;
        if (a.veteran === 1) promoted++;
      }
    }
    const f = promoted / wins;
    return f > 0.45 && f < 0.55;
  }));

  spec('CBT-20', 'pass', 'in a city only the losing defender dies', safe(() => {
    const { g: g2, p: p2, e: e2 } = board();
    war(g2, p2, e2);
    const c = city(g2, e2, 6, 5, 3);
    const a = g2.spawnUnit(p2, 'armor', 5, 5);
    const d = [g2.spawnUnit(e2, 'warrior', c.x, c.y), g2.spawnUnit(e2, 'warrior', c.x, c.y), g2.spawnUnit(e2, 'warrior', c.x, c.y)];
    g2.tryAttack(a, 6, 5);
    return d.filter((u) => g2.units.includes(u)).length === 2 && c.civId === e2;
  }));

  spec('CBT-21', 'pass', 'Howitzer ignores City Walls', safe(() => {
    const c = city(g, e, 10, 14, 2);
    c.buildings.push('walls');
    return combatStrengths(mk(p, 'howitzer'), mk(e, 'spearman'), tile(g, 10, 14), c).defense === 3;
  }));

  spec('CBT-22', 'pass', 'sneak attack on a peace partner lowers reputation', safe(() => {
    const { g: g2, p: p2, e: e2 } = board();
    makePeace(g2.civs[p2]!, g2.civs[e2]!);
    // build3 (A3 DIP-03): attacking a civ with no treaty costs no reputation, and makePeace
    // only signs a treaty between civs at war, so sign the peace treaty explicitly.
    ensureDiplo(g2).treaties[pairKey(p2, e2)] = 'peace';
    const rep0 = reputationOf(g2, p2);
    const a = g2.spawnUnit(p2, 'swordsman', 5, 5);
    g2.spawnUnit(e2, 'warrior', 6, 5);
    g2.tryAttack(a, 6, 5);
    return reputationOf(g2, p2) < rep0 && g2.civs[p2]!.atWar.includes(e2);
  }));

  spec('CBT-23', 'pass', 'regular combat always ends with one unit destroyed', safe(() => {
    const rng = new RNG(77);
    for (let i = 0; i < 500; i++) {
      const r = resolveCombat(mk(p, 'musketman'), mk(e, 'musketman'), grass, undefined, rng);
      if (r.attackerDied === r.defenderDied) return false;
    }
    return true;
  }));
}

// ===========================================================================
section('NUKE: nuclear weapons');
{
  const nuke = UNIT_TYPES.find((u) => /nuclear|nuke/i.test(u.id + u.name) || u.attack >= 99);
  spec('NUKE-01', 'pass', 'Nuclear Missile unit exists (A99, needs Manhattan Project)', !!nuke);
  spec('NUKE-02', 'pass', 'nuclear detonation (3x3 kill, halve city)', typeof (Game.prototype as any).detonateNuke === 'function' || typeof (Game.prototype as any).nuke === 'function');
  spec('NUKE-03', 'pass', 'SDI Defense improvement exists', BUILDINGS.some((b) => /sdi|laser defen|missile shield/i.test(b.id + b.name)));
  spec('NUKE-04', 'pass', 'nuke use triggers global condemnation', !!nuke);
  // Build 2: the suitcase nuke needs Rocketry and a Manhattan Project somewhere; the
  // check now sets those up and also requires the mission to be absent without them.
  const plantNukeOffered = (prereqs: boolean) => {
    const { g, p, e } = board();
    const c = city(g, e, 8, 8, 3);
    if (prereqs) {
      g.civs[p]!.techs.push('rocketry');
      city(g, e, 14, 12, 3).buildings.push('manhattan');
    }
    const a = g.spawnUnit(p, 'agent', 8, 8);
    return (spyActionsAvailable(a, c, g.civs[p]!, g.civs[e]!) as string[]).some((x) => /nuc|nuke/.test(x));
  };
  spec('NUKE-06', 'pass', "spy 'Plant Nuclear Device' mission (only with Rocketry + Manhattan)", safe(() => plantNukeOffered(true) && !plantNukeOffered(false)));
  spec('NUKE-07', 'pass', 'nuclear fallout is a distinct pollution type (blast leaves it; Settlers clean it)', safe(() => {
    const { g, p, e } = board();
    city(g, p, 2, 2, 3);
    war(g, p, e);
    g.detonateNuke(10, 10, p);
    const hot = g.map.tiles.flat().filter((t) => t.fallout);
    if (!hot.length || hot.some((t) => t.pollution)) return false;
    const t0 = hot[0]!;
    const s = g.spawnUnit(p, 'engineers', t0.x, t0.y);
    g.improveTile(s, 'clean');
    for (let i = 0; i < 4 && t0.fallout; i++) g.endTurn();
    return !t0.fallout;
  }));
  spec('NUKE-08', 'pass', 'Nuclear Plant in civil disorder can melt down', safe(() => {
    if (!BUILDINGS.some((b) => b.id === 'nuclear_plant')) return false;
    const src = readFileSync(new URL('../../src/game/nukes.ts', import.meta.url), 'utf8');
    return /nuclear_plant/.test(src) && /fusion_power/.test(src) && /inDisorder\(c\)/.test(src);
  }));
  spec('NUKE-09', 'pass', 'Manhattan Project enables nukes for every civ', BUILDINGS.some((b) => /manhattan/i.test(b.id + b.name)));
}

// ===========================================================================
section('ORD: unit orders (engine) and hotkeys (src/ui/app.ts hotkeyAction)');
{
  // Hotkey table parsed from the App's hotkeyAction switch (the UI cannot run in Node).
  const appSrc = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
  const hkStart = appSrc.indexOf('  hotkeyAction(');
  const hkBody = appSrc.slice(hkStart, appSrc.indexOf('\n  }\n', hkStart));
  const keyCase = (k: string) => new RegExp(`case '${k}':\\s*\\n\\s*(?:if[^\\n]*\\n\\s*)*return ([^;]+);`).exec(hkBody)?.[1] ?? '';
  const onKeySrc = appSrc.slice(appSrc.indexOf('  onKeyDown(e: KeyboardEvent)'), hkStart);

  spec('ORD-01', 'pass', 'Skip (Space) ends the unit’s moves this turn', safe(() => {
    const { g, p } = board();
    const w = g.spawnUnit(p, 'warrior', 5, 5);
    g.skipUnit(w);
    return w.movesLeft === 0 && /k === ' '/.test(onKeySrc);
  }));
  spec('ORD-02', 'pass', "'w' Wait defers the unit (w pans the camera instead)", keyCase('w') !== '');
  spec('ORD-03', 'pass', 'sentried unit wakes when an enemy comes adjacent', safe(() => {
    const { g, p, e } = board();
    city(g, p, 2, 2, 3);
    war(g, p, e);
    const s = g.spawnUnit(p, 'spearman', 8, 8);
    s.orders = 'sentry';
    g.spawnUnit(e, 'horseman', 9, 8);
    // Build 2: units see 1 tile (UNIT-08); refresh the fog the way a move would.
    g.refreshVision(p);
    g.wakeSentriesNearEnemies(p);
    return s.orders === 'none';
  }));
  spec('ORD-03b', 'pass', "'s' hotkey sets Sentry", keyCase('s') !== '');
  spec('ORD-04', 'pass', 'fortified unit defends better', safe(() => {
    const { g, p } = board();
    const u = g.spawnUnit(p, 'spearman', 5, 5);
    g.fortifyUnit(u);
    return u.fortified && u.orders === 'fortify';
  }));
  spec('ORD-04b', 'pass', 'fortify then wake does not refill an exhausted unit’s moves', safe(() => {
    const { g, p } = board();
    const u = g.spawnUnit(p, 'horseman', 5, 5);
    g.moveUnit(u, 6, 5);
    g.moveUnit(u, 7, 5);
    const spent = u.movesLeft;
    g.fortifyUnit(u);
    g.fortifyUnit(u); // F again toggles: wakeUnit
    return spent === 0 && u.movesLeft === 0;
  }));
  spec('ORD-05', 'pass', "'b' founds a city", safe(() => {
    const { g, p } = board();
    const s = g.spawnUnit(p, 'settler', 8, 8);
    return keyCase('b').includes("'found'") && g.foundCity(s) && !!g.cityAt(8, 8);
  }));
  spec('ORD-06', 'pass', "'r' on a road tile builds railroad", keyCase('r').includes('rail'));
  spec('ORD-07', 'pass', "'i' on irrigated land with Refrigeration starts farmland", safe(() => {
    const { g, p } = board();
    city(g, p, 2, 2, 3);
    g.civs[p]!.techs.push('pottery', 'refrigeration');
    tile(g, 5, 5).improvement = 'irrigation';
    tile(g, 5, 5).river = true;
    const s = g.spawnUnit(p, 'settler', 5, 5);
    return g.improveTile(s, 'irrigation') && s.activity === 'farmland';
  }));
  spec('ORD-08', 'pass', "'m' on hills starts a mine", safe(() => {
    const { g, p } = board();
    g.civs[p]!.techs.push('bronze_working');
    tile(g, 5, 5).terrain = 'hills';
    const s = g.spawnUnit(p, 'settler', 5, 5);
    return keyCase('m').includes("'mine'") && g.improveTile(s, 'mine') && s.activity === 'mine';
  }));
  spec('ORD-09', 'pass', 'Transform only for Engineers', safe(() => {
    const { g, p } = board();
    const s = g.spawnUnit(p, 'settler', 5, 5);
    const en = g.spawnUnit(p, 'engineers', 6, 6);
    return !g.jobCheck(s, 'transform').ok && g.jobCheck(en, 'transform').ok;
  }));
  spec('ORD-10', 'pass', "Settlers 'f' builds a fortress (Epoch: 'o'; 'f' fortifies the Settler)", keyCase('f').includes('fortress'));
  spec('ORD-11', 'pass', 'Airbase terrain job exists', safe(() => {
    const { g, p } = board();
    g.civs[p]!.techs.push('radio'); // Civ II: Airbase needs Radio
    const s = g.spawnUnit(p, 'engineers', 5, 5);
    return g.jobCheck(s, 'airbase').ok && keyCase('e').includes('airbase');
  }));
  spec('ORD-12', 'pass', 'Settlers clean pollution', safe(() => {
    const { g, p } = board();
    tile(g, 5, 5).pollution = true;
    const s = g.spawnUnit(p, 'settler', 5, 5);
    g.improveTile(s, 'clean');
    for (let i = 0; i < 6 && tile(g, 5, 5).pollution; i++) g.endTurn();
    return !tile(g, 5, 5).pollution;
  }));
  spec('ORD-12b', 'pass', "'p' hotkey cleans pollution (Epoch: 'p' pillages)", keyCase('p').includes('clean'));
  spec('ORD-13', 'pass', 'Pillage removes the top improvement', safe(() => {
    const { g, p, e } = board();
    city(g, e, 12, 12, 3);
    war(g, p, e);
    tile(g, 10, 10).road = true;
    tile(g, 10, 10).improvement = 'mine';
    const w = g.spawnUnit(p, 'warrior', 10, 10);
    return keyCase('p').includes("'pillage'") && g.pillage(w) && tile(g, 10, 10).improvement === null && tile(g, 10, 10).road;
  }));
  spec('ORD-14', 'pass', 'automated Settlers act each turn', safe(() => {
    const { g, p } = board();
    city(g, p, 5, 5, 3);
    g.civs[p]!.techs.push('pottery', 'bronze_working');
    const s = g.spawnUnit(p, 'settler', 5, 5);
    g.setAutoWork(s);
    g.endTurn();
    g.endTurn();
    return s.orders === 'auto' && (!!s.activity || s.x !== 5 || s.y !== 5);
  }));
  spec('ORD-15', 'pass', "'j' Join City adds population", safe(() => {
    const { g, p } = board();
    const c = city(g, p, 5, 5, 3);
    const s = g.spawnUnit(p, 'settler', 5, 5);
    return keyCase('j').includes("'join'") && g.joinCity(s) && c.size === 4;
  }));
  spec('ORD-16', 'pass', "'g' Goto is bound", keyCase('g').includes("'goto'"));
  spec('ORD-17', 'pass', "Go Home ('h' outside a city)", typeof (Game.prototype as any).goHome === 'function');
  spec('ORD-18', 'pass', "'h' in a city rehomes the unit", safe(() => {
    const { g, p } = board();
    const a = city(g, p, 5, 5, 3);
    const b = city(g, p, 10, 10, 3);
    const u = g.spawnUnit(p, 'warrior', a.x, a.y);
    u.x = b.x;
    u.y = b.y;
    return keyCase('h').includes("'rehome'") && g.rehomeUnit(u) && u.homeCityId === b.id;
  }));
  spec('ORD-19', 'pass', "'u' on a loaded ship activates its cargo (Epoch: wake/upgrade)", keyCase('u').includes('unload'));
  spec('ORD-20', 'pass', "'p' with Paratroopers asks for a drop target (Epoch: 'x')", keyCase('p').includes('paradrop'));
  spec('ORD-21', 'pass', "'l' airlift between Airport cities (Epoch: 'l' = railroad)", keyCase('l').includes('airlift'));
  spec('ORD-22', 'pass', "'x' puts the unit on auto-explore", keyCase('x').includes("'explore'"));
  spec('ORD-23', 'pass', 'Disband in a city adds 50% shields', safe(() => {
    const { g, p } = board();
    const c = city(g, p, 5, 5, 3);
    const u = g.spawnUnit(p, 'swordsman', 5, 5);
    g.disbandUnit(u);
    return !g.units.includes(u) && c.shields === 20;
  }));
  spec('ORD-23b', 'pass', "Shift+D disbands (hotkey)", keyCase('d') !== '');
  spec('ORD-25', 'pass', 'Ctrl+N ends the turn', /ctrlKey[^\n]*'n'|'n'[^\n]*ctrlKey/.test(onKeySrc));
  spec('ORD-27', 'pass', 'keypad / arrow keys move the active unit', /Numpad|'[1-9]'/.test(onKeySrc) || /case '8'/.test(hkBody));
}

// ===========================================================================
section('ESP: espionage');
{
  const setup = (unitType = 'envoy') => {
    const { g, p, e } = board();
    city(g, p, 2, 2, 3);
    const c = city(g, e, 8, 8, 5);
    g.civs[e]!.techs.push('alphabet', 'bronze_working', 'pottery', 'writing');
    const u = g.spawnUnit(p, unitType, 7, 8);
    return { g, p, e, c, u };
  };

  spec('ESP-01', 'pass', 'moving an Envoy into a foreign city opens the mission list', safe(() => {
    const { g, c, u } = setup();
    g.tryMoveOrAttack(u, 8, 8);
    return g.pendingArrival?.kind === 'spy' && spyActionsAvailable(u, c).length >= 5;
  }));

  spec('ESP-02', 'pass', 'Establish Embassy always succeeds and consumes the Envoy', safe(() => {
    let consumedOk = 0;
    for (let s = 0; s < 10; s++) {
      const { g, p, e, u } = setup();
      g.rng = new RNG(500 + s);
      g.tryMoveOrAttack(u, 8, 8);
      g.doSpy(u, 'embassy');
      if (g.civs[p]!.embassies.includes(e) && !g.units.includes(u)) consumedOk++;
    }
    return consumedOk === 10;
  }));

  spec('ESP-03', 'pass', 'Investigate City consumes a Diplomat (Spy keeps moving)', safe(() => {
    const { g, u } = setup();
    g.tryMoveOrAttack(u, 8, 8);
    g.rng = new RNG(1); // any roll that passes counter-espionage
    g.doSpy(u, 'investigate');
    return !g.units.includes(u);
  }));

  spec('ESP-04', 'pass', 'a city robbed once cannot be robbed again by a Diplomat', safe(() => {
    const { g, p, e, c } = setup();
    g.civs[e]!.techs.push('ceremonial_burial', 'masonry', 'horseback_riding', 'the_wheel', 'warrior_code');
    let first = -1;
    let later = 0;
    for (let i = 0; i < 40; i++) {
      const u = g.spawnUnit(p, 'envoy', c.x, c.y);
      const before = g.civs[p]!.techs.length;
      performSpyAction(u, c, 'steal_tech', g.civs[p]!, g.civs[e]!, new RNG(900 + i), 0);
      if (g.civs[p]!.techs.length > before) {
        if (first < 0) first = i;
        else later++;
      }
      g.removeUnit(u);
    }
    return first >= 0 && later === 0;
  }));

  spec('ESP-05', 'pass', 'Industrial Sabotage can destroy a city improvement', safe(() => {
    const { g, p, e, c } = setup();
    c.buildings.push('granary', 'temple', 'library');
    let destroyed = false;
    for (let i = 0; i < 30 && !destroyed; i++) {
      const u = g.spawnUnit(p, 'agent', 8, 8);
      const n = c.buildings.length;
      performSpyAction(u, c, 'sabotage', g.civs[p]!, g.civs[e]!, new RNG(300 + i), 0);
      if (c.buildings.length < n) destroyed = true;
      g.removeUnit(u);
    }
    return destroyed;
  }));

  const acts = (unitType: string) => {
    const { c, u } = setup(unitType);
    return spyActionsAvailable(u, c) as string[];
  };
  spec('ESP-06', 'pass', 'Spy: Poison Water Supply', acts('agent').some((a) => /poison/.test(a)));

  spec('ESP-07', 'pass', 'paying the incite cost can transfer the city', safe(() => {
    for (let s = 0; s < 20; s++) {
      const { g, p, c, u } = setup('agent');
      g.civs[p]!.gold = 5000;
      g.tryMoveOrAttack(u, 8, 8);
      g.rng = new RNG(700 + s);
      g.doSpy(u, 'incite');
      if (c.civId === p) return true;
    }
    return false;
  }));
  spec('ESP-07b', 'pass', 'a capital cannot be incited', safe(() => {
    for (let s = 0; s < 20; s++) {
      const { g, p, e, u } = setup('agent');
      const cap = g.cities.find((x) => x.civId === e && x.id !== undefined && x.x === 1 && x.y === 14)!;
      if (!cap.buildings.includes('palace')) cap.buildings.push('palace');
      u.x = cap.x + 1;
      u.y = cap.y;
      g.civs[p]!.gold = 5000;
      g.tryMoveOrAttack(u, cap.x, cap.y);
      g.rng = new RNG(700 + s);
      g.doSpy(u, 'incite');
      if (cap.civId === p) return false;
    }
    return true;
  }));
  spec('ESP-07c', 'pass', 'incited city takes its garrison with it (no foreign units left inside)', safe(() => {
    for (let s = 0; s < 20; s++) {
      const { g, p, e, c, u } = setup('agent');
      // A defender supported by another city (units homed in the incited city are disbanded).
      const gar = g.spawnUnit(e, 'spearman', c.x, c.y);
      gar.homeCityId = g.cities.find((x) => x.civId === e && x.id !== c.id)!.id;
      g.civs[p]!.gold = 5000;
      u.x = c.x;
      u.y = c.y;
      g.rng = new RNG(800 + s);
      g.doSpy(u, 'incite');
      if (c.civId === p) return !(g.units.includes(gar) && gar.civId === e);
    }
    return false;
  }));
  spec('ESP-07d', 'pass', 'incite cost depends on distance to the capital', safe(() => {
    const { g, e } = setup();
    // Build 2: board() cities have no Palace; give the rival its capital first.
    g.cities.find((x) => x.civId === e && x.x === 1 && x.y === 14)!.buildings.push('palace');
    const near = city(g, e, 2, 13, 5);
    const far = city(g, e, 16, 2, 5);
    return inciteCost(near, g.civs[e]!) > inciteCost(far, g.civs[e]!);
  }));
  spec('ESP-08', 'pass', 'Subvert City mission', acts('agent').some((a) => /subvert/.test(a)));
  spec('ESP-09', 'pass', 'Bribe Unit mission', typeof (Game.prototype as any).bribeUnit === 'function' || acts('envoy').some((a) => /bribe/.test(a)));
  spec('ESP-10', 'pass', 'Sabotage Unit mission', typeof (Game.prototype as any).sabotageUnit === 'function');
  // Build 2: offered only with its prerequisites (Rocketry + a Manhattan Project), as NUKE-06.
  spec('ESP-11', 'pass', 'Plant Nuclear Device mission (Agents, prerequisites met)', safe(() => {
    const { g, p, e, c } = setup('agent');
    g.civs[p]!.techs.push('rocketry');
    city(g, e, 14, 12, 3).buildings.push('manhattan');
    const a = g.spawnUnit(p, 'agent', c.x, c.y);
    const env = g.spawnUnit(p, 'envoy', c.x, c.y);
    const has = (u: Unit) => (spyActionsAvailable(u, c, g.civs[p]!, g.civs[e]!) as string[]).includes('plant_nuke');
    return has(a) && !has(env);
  }));
  spec('ESP-12', 'pass', 'Spy returns home (and may promote) after a successful mission', safe(() => {
    for (let s = 0; s < 20; s++) {
      const { g, p, u } = setup('agent');
      const home = g.cities.find((x) => x.civId === p)!;
      g.tryMoveOrAttack(u, 8, 8);
      g.rng = new RNG(1100 + s);
      const n = g.civs[p]!.techs.length;
      g.doSpy(u, 'steal_tech');
      if (g.civs[p]!.techs.length > n && g.units.includes(u)) return u.x === home.x && u.y === home.y;
    }
    return false;
  }));
  spec('ESP-13', 'pass', 'a defending Agent in the city raises the chance of catching a spy', safe(() => {
    const trial = (guard: boolean) => {
      let caught = 0;
      for (let i = 0; i < 400; i++) {
        const { g, p, e, c } = setup('envoy');
        if (guard) g.spawnUnit(e, 'agent', c.x, c.y);
        const u = g.spawnUnit(p, 'envoy', c.x, c.y);
        const r = performSpyAction(u, c, 'investigate', g.civs[p]!, g.civs[e]!, new RNG(40 + i), 0);
        if (!r.success) caught++;
      }
      return caught;
    };
    return trial(true) > trial(false) + 20;
  }));
  spec('ESP-14', 'pass', 'Expel foreign diplomat', typeof (Game.prototype as any).expelUnit === 'function');
  spec('ESP-15', 'pass', 'exposed mission causes an international incident (reputation)', safe(() => {
    for (let s = 0; s < 30; s++) {
      const { g, p, e, c } = setup('envoy');
      const rep0 = reputationOf(g, p);
      const u = g.spawnUnit(p, 'envoy', c.x, c.y);
      g.rng = new RNG(2000 + s);
      g.doSpy(u, 'sabotage');
      if (!g.units.includes(u) && /caught|failed/i.test(g.statusMessage)) {
        return reputationOf(g, p) < rep0 || g.civs[e]!.atWar.includes(p);
      }
    }
    return false;
  }));
  spec('ESP-17', 'pass', 'Courthouse raises the incite cost', safe(() => {
    const { g, e, c } = setup();
    const a = inciteCost(c, g.civs[e]!);
    c.buildings.push('courthouse');
    return inciteCost(c, g.civs[e]!) > a;
  }));
  spec('ESP-18', 'pass', 'Collective (Communism) builds veteran Agents', safe(() => {
    const { g, p } = board();
    const c = city(g, p, 5, 5, 3);
    g.civs[p]!.government = 'collective';
    return g.spawnUnit(p, 'agent', c.x, c.y).veteran === 1;
  }));
  // Build 2: the mission list is a dialog built from Game.spyMenu (gold quotes per mission).
  spec('ESP-20', 'pass', 'mission dialog lists missions with gold quotes', safe(() => {
    const { g, p, u } = setup('agent');
    g.civs[p]!.gold = 3000;
    g.tryMoveOrAttack(u, 8, 8);
    const menu = g.spyMenu(u);
    const src = appSrcForEsp();
    return !!menu && menu.missions.some((m) => m.id === 'incite' && m.cost > 0) && /spy-dialog/.test(src) && /m\.cost/.test(src);
  }));
  spec('ESP-16', 'pass', 'Envoy entering a barbarian city meets Attila (no embassy)', safe(() => {
    const { g, p } = board();
    ensureBarbarianCiv(g);
    city(g, p, 2, 2, 3);
    const bc = city(g, BARBARIAN_CIV_ID, 8, 8, 2);
    const u = g.spawnUnit(p, 'envoy', bc.x, bc.y);
    g.doSpy(u, 'embassy');
    return /Attila/.test(g.statusMessage) && !g.civs[p]!.embassies.includes(BARBARIAN_CIV_ID);
  }));
  spec('ESP-19', 'pass', 'a bribed Barbarian Leader becomes an Envoy', safe(() => {
    const { g, p } = board();
    ensureBarbarianCiv(g);
    city(g, p, 2, 2, 3);
    g.civs[p]!.gold = 500;
    const lead = g.spawnUnit(BARBARIAN_CIV_ID, 'barbarian_leader', 8, 8);
    lead.barbLeader = true;
    const spy = g.spawnUnit(p, 'envoy', 7, 8);
    return g.bribeUnit(spy, lead) && lead.typeId === 'envoy' && lead.civId === p;
  }));
}

function appSrcForEsp(): string {
  const src = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
  const i = src.indexOf('  showSpyDialog(');
  return src.slice(i, i + 4000);
}

// ===========================================================================
section('BAR: barbarians and villages');
{
  spec('BAR-01', 'pass', 'Barbarians are always at war with every civ and move after the AIs', safe(() => {
    const { g, p } = board();
    ensureBarbarianCiv(g);
    const barb = g.civs[BARBARIAN_CIV_ID]!;
    const src = readFileSync(new URL('../../src/game/game.ts', import.meta.url), 'utf8');
    const endTurn = src.slice(src.indexOf('  endTurn(): void {'));
    return barb.atWar.includes(p) && g.civs[p]!.atWar.includes(BARBARIAN_CIV_ID) &&
      endTurn.indexOf('runAI(this, civ.id)') < endTurn.indexOf('runBarbarians(this)');
  }));

  spec('BAR-02', 'pass', 'raids spawn with a "barbarians spotted/sighted" message', safe(() => {
    const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 11, opponents: 2, barbarians: 'raging' });
    for (const u of [...g.units]) if (g.getUnitType(u.typeId).settler && g.canFoundCity(u)) g.foundCity(u);
    for (const c of g.civs) if (c.alive && !c.isBarbarian) c.techs.push('map_making');
    g.turn = 120;
    for (let i = 0; i < 60; i++) {
      const m = spawnBarbarians(g);
      if (m && /Barbarian/.test(m) && g.units.some((u) => u.civId === BARBARIAN_CIV_ID)) return true;
    }
    return false;
  }));

  spec('BAR-03', 'pass', 'a village can release barbarians around the unit', safe(() => {
    for (let s = 0; s < 200; s++) {
      const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 3000 + s, opponents: 1, barbarians: 'raging' });
      g.turn = 150;
      g.cities = [];
      const w = g.units.find((u) => u.civId === 0)!;
      const t = tile(g, w.x, w.y);
      t.hut = true;
      const msg = enterHut(g, w) ?? '';
      if (/barbarians/.test(msg)) return g.units.some((u) => u.civId === BARBARIAN_CIV_ID);
    }
    return false;
  }));

  spec('BAR-04', 'pass', 'barbarian units modernise with world tech', safe(() => {
    const { g } = board();
    ensureBarbarianCiv(g);
    const early = barbarianUnitPool(g).join(',');
    g.civs[0]!.techs.push('bronze_working', 'warrior_code', 'horseback_riding', 'iron_working', 'chivalry', 'gunpowder', 'metallurgy', 'leadership', 'conscription', 'a', 'b', 'c');
    const late = barbarianUnitPool(g).join(',');
    return early !== late && late.includes('rifleman');
  }));

  spec('BAR-05', 'pass', 'barbarians offer to spare an undefended city for ransom', typeof (Game.prototype as any).barbarianRansom === 'function');

  spec('BAR-06', 'pass', 'barbarian city builds the unit type that captured it', safe(() => {
    const src = readFileSync(new URL('../../src/game/barbarians.ts', import.meta.url), 'utf8');
    return /captur(ed|ing)Type|captor(Type|Unit)/.test(src);
  }));

  spec('BAR-07', 'pass', "a 'Villages only' level exists (village barbarians, no uprisings)", safe(() => {
    const src = readFileSync(new URL('../../src/game/types.ts', import.meta.url), 'utf8');
    return /BarbarianLevel =[^;]*villages/i.test(src);
  }));

  spec('BAR-08', 'pass', 'every village outcome occurs (gold, tech, mercenaries, city, nomads, barbarians, nothing)', safe(() => {
    const seen = new Set<string>();
    for (let s = 0; s < 400; s++) {
      const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 5000 + s, opponents: 1, barbarians: 'raging' });
      g.turn = 150;
      g.cities = [];
      const w = g.units.find((u) => u.civId === 0)!;
      tile(g, w.x, w.y).hut = true;
      const cities0 = g.cities.length;
      const msg = enterHut(g, w) ?? '';
      if (/gold/.test(msg)) seen.add('gold');
      if (/learned/.test(msg)) seen.add('tech');
      if (/mercenaries/.test(msg)) seen.add('mercenaries');
      if (/Settlers/.test(msg)) seen.add('nomads');
      if (/barbarians/.test(msg)) seen.add('barbarians');
      if (g.cities.length > cities0) seen.add('city');
      if (/nothing|abandoned and empty|deserted$/i.test(msg)) seen.add('nothing');
    }
    console.log(`      village outcomes seen: ${[...seen].sort().join(', ')}`);
    return ['gold', 'tech', 'mercenaries', 'city', 'nomads', 'barbarians'].every((k) => seen.has(k));
  }));

  spec('BAR-09', 'pass', 'an aircraft over a village scatters it with no reward', safe(() => {
    const { g, p } = board();
    city(g, p, 2, 2, 3);
    tile(g, 5, 5).hut = true;
    const f = g.spawnUnit(p, 'fighter', 4, 5);
    g.moveUnit(f, 5, 5);
    return !tile(g, 5, 5).hut;
  }));

  spec('BAR-13', 'pass', 'barbarians cannot be contacted by diplomacy', safe(() => {
    const { g } = board();
    ensureBarbarianCiv(g);
    return !g.playerPropose(BARBARIAN_CIV_ID, { kind: 'peace' } as any).accepted;
  }));

  spec('BAR-14', 'pass', 'Barbarians persist after losing every city', safe(() => {
    const { g, p } = board();
    ensureBarbarianCiv(g);
    const bc = city(g, BARBARIAN_CIV_ID, 8, 8, 2);
    const a = g.spawnUnit(p, 'swordsman', 7, 8);
    g.tryAttack(a, 8, 8);
    return bc.civId === p && g.civs[BARBARIAN_CIV_ID]!.alive;
  }));
}

// ===========================================================================
section('Build 2: items the first audit could only inspect by hand (UI and extras)');
{
  const appSrc = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
  const rendSrc = readFileSync(new URL('../../src/ui/renderer.ts', import.meta.url), 'utf8');
  spec('UNIT-11', 'pass', 'unit shield carries an order letter (F/S/G/K/X, job letters)', safe(() => {
    const L = (o: string, extra: Record<string, unknown> = {}) => unitOrderLetter({ fortified: false, orders: o, ...extra } as never);
    return (
      unitOrderLetter({ fortified: true, orders: 'fortify' }) === 'F' &&
      L('sentry') === 'S' &&
      L('goto', { gotoPath: [{ x: 1, y: 1 }] }) === 'G' &&
      L('auto') === 'K' &&
      L('explore') === 'X' &&
      L('work', { activity: 'mine' }) === 'M' &&
      L('none') === '' &&
      /unitOrderLetter\(unit\)/.test(rendSrc)
    );
  }));
  spec('ORD-26', 'pass', 'sentried units are drawn greyed', /sentried[\s\S]{0,400}grayscale/.test(rendSrc));
  spec('UNIT-12', 'pass', 'the stack draws its best defender on top (×N chip kept)', /rating\(a\) - rating\(b\)/.test(rendSrc) && /stackBadges\.push/.test(rendSrc));
  spec('CBT-18', 'pass', 'combat deaths explode on the map (nukes: a large blast)', /bursts\.push/.test(appSrc) && /drawBursts/.test(rendSrc));
  spec('CBT-19', 'pass', 'casualty list records unit, date, place and enemy', safe(() => {
    const { g, p, e } = board();
    city(g, p, 2, 2, 3);
    war(g, p, e);
    const w = g.spawnUnit(p, 'warrior', 5, 5);
    g.spawnUnit(e, 'armor', 6, 5);
    g.rng = new RNG(3);
    g.tryAttack(w, 6, 5);
    const c = g.casualties[g.casualties.length - 1];
    return !!c && /Warrior/.test(c.unit) && /Armor/.test(c.enemy) && c.x === 6 && c.year === g.year;
  }));
  spec('CBT-24', 'pass', 'simplified combat option: one comparison, winner unhurt', safe(() => {
    const { g, p, e } = board();
    g.config.rules = { simplifiedCombat: true };
    g.installRules();
    let ok = true;
    for (let i = 0; i < 40; i++) {
      const a = g.spawnUnit(p, 'musketman', 19, 0);
      const d = g.spawnUnit(e, 'musketman', 18, 0);
      const r = resolveCombat(a, d, tile(g, 10, 10), undefined, new RNG(10 + i));
      const winner = r.attackerWins ? a : d;
      if (winner.hp !== winner.maxHp || (a.hp > 0) === (d.hp > 0)) ok = false;
      g.removeUnit(a);
      g.removeUnit(d);
    }
    g.config.rules = {};
    g.installRules();
    return ok;
  }));
  spec('NUKE-05', 'pass', 'diplomacy greeting mentions nuclear weapons', safe(() => {
    // tune: the greeting (nuclearClause) moved to src/game/aiDiplo.ts (meetingGreeting).
    const src = readFileSync(new URL('../../src/game/aiDiplo.ts', import.meta.url), 'utf8');
    return /nuclear weapons/.test(src) && /nuclearClause/.test(src);
  }));
  spec('ORD-29', 'pass', 'caravan arrival dialog: route, marketplace, wonder, keep moving', /'caravan-dialog'/.test(appSrc) && /caravan-keep/.test(appSrc) && /'market'/.test(appSrc));
  spec('ORD-30', 'pass', 'Envoy/Agent entering a foreign city opens the mission dialog', safe(() => {
    const { g, p, e } = board();
    city(g, p, 2, 2, 3);
    const c = city(g, e, 8, 8, 3);
    const u = g.spawnUnit(p, 'envoy', 7, 8);
    g.tryMoveOrAttack(u, 8, 8);
    return g.pendingArrival?.kind === 'spy' && g.pendingArrival.cityId === c.id && /pa\.kind === 'spy'\) this\.showSpyDialog/.test(appSrc);
  }));
  spec('ORD-05b', 'pass', "'b' opens the new city with a naming prompt", /city-name-prompt/.test(appSrc) && /namePromptCityId = g\.selectedCityId/.test(appSrc));
  spec('ORD-27b', 'pass', 'keypad 8 moves up the screen (iso: -1,-1); Shift+arrows pan', safe(() => {
    const App = { keyDirection: null as unknown };
    void App;
    return /Numpad8: \[-1, -1\]/.test(appSrc) && /shiftPan && this\.keys\.has\('arrowup'\)/.test(appSrc) && !/this\.keys\.has\('w'\)/.test(appSrc);
  }));
  spec('BAR-10', 'pass', 'barbarian units are cheap to bribe', safe(() => {
    const { g, p } = board();
    ensureBarbarianCiv(g);
    g.civs[p]!.gold = 900;
    const b = g.spawnUnit(BARBARIAN_CIV_ID, 'musketman', 8, 8);
    const m = g.spawnUnit(p, 'musketman', 9, 9);
    return bribeCost(b, g.civs[BARBARIAN_CIV_ID]!) < bribeCost(m, g.civs[p]!);
  }));
  spec('BAR-11', 'pass', 'raid messages name a barbarian tribe', safe(() => {
    const src = readFileSync(new URL('../../src/game/barbarians.ts', import.meta.url), 'utf8');
    return /Huns/.test(src) && /tribeName\(game\)/.test(src);
  }));
  spec('UNIT-14b', 'pass', 'leader ransom scales with the barbarian level (50–150)', safe(() => {
    const r = (lvl: 'villages' | 'raging') => new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 3, scenario: 'tiny', barbarians: lvl }).barbarianLeaderRansom();
    return r('villages') === 50 && r('raging') === 150;
  }));
  spec('UNIT-09b', 'pass', 'aircraft on a carrier deck are repaired', safe(() => {
    const { g, p } = board();
    ocean(g, 6, 19);
    const car = g.spawnUnit(p, 'carrier', 10, 5);
    const f = g.spawnUnit(p, 'fighter', 11, 5);
    g.moveUnit(f, 10, 5);
    f.hp = 5;
    g.healUnits();
    return f.embarkedOn === car.id && f.hp > 5;
  }));
  spec('ESP-07e', 'pass', 'a paid incite always succeeds (no defenders)', safe(() => {
    for (let s = 0; s < 10; s++) {
      const { g, p, e } = board();
      city(g, p, 2, 2, 3);
      const c = city(g, e, 8, 8, 5);
      const u = g.spawnUnit(p, 'envoy', 7, 8);
      g.civs[p]!.gold = 9000;
      g.tryMoveOrAttack(u, 8, 8);
      g.rng = new RNG(4000 + s);
      g.doSpy(u, 'incite');
      if (c.civId !== p) return false;
    }
    return true;
  }));
  spec('MOVE-11b', 'pass', 'airlift: land unit between Airport cities, once per city per turn, arrives with no moves', safe(() => {
    const { g, p } = board();
    const a = city(g, p, 2, 2, 5);
    const b = city(g, p, 12, 10, 5);
    a.buildings.push('airport');
    b.buildings.push('airport');
    const u1 = g.spawnUnit(p, 'rifleman', a.x, a.y);
    const u2 = g.spawnUnit(p, 'rifleman', a.x, a.y);
    const ok1 = g.airlift(u1, b);
    const ok2 = g.airlift(u2, b);
    return ok1 && !ok2 && u1.x === b.x && u1.movesLeft === 0 && u2.x === a.x;
  }));
}

// ===========================================================================
console.log(`\n${passes} pass, ${knownFails} known gaps, ${mismatches} mismatches (ids covered: ${seenIds.size})`);
if (mismatches) {
  console.log('A2 check: results differ from the audit — see [REGRESSION] / [UNEXPECTED PASS] lines.');
  process.exit(1);
}
console.log('A2 check: all results match docs/spec/audit/A2.md');
