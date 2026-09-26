// A1 audit — engine core (TECH, SCI, GOV, HAP, ECON, CITY, POL, TRD) vs docs/spec/civ2_spec.json.
//   npx tsx scripts/audit/A1.check.ts            human-readable PASS/FAIL per spec ID
//   npx tsx scripts/audit/A1.check.ts --json     machine-readable results
//   STRICT=1 npx tsx scripts/audit/A1.check.ts   exit 1 when any check fails
//
// Each line checks a spec acceptance line against the engine. FAIL means the spec
// behaviour is absent or different today; it records a gap, not a crash. The script is
// deterministic: seeded Game RNG, no Math.random, fixed boards.
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };

import { readFileSync } from 'node:fs';
import { Game } from '../../src/game/game';
import {
  calcCityYield, updateHappiness, foodNeeded, setScienceRate, normalizedRates, isWorkableOffset,
  toggleWorkedTile, addSpecialist, canGrow, sellBuildingRefund, isCelebrationMood, defaultHappinessContext,
} from '../../src/game/economy';
import { GOVERNMENTS, ANARCHY, maxRate, startRevolution, getGovernment, celebrationName } from '../../src/game/government';
import {
  TECHS, UNIT_TYPES, BUILDINGS, BARBARIAN_CIV_ID,
} from '../../src/game/types';
import type { City, CivState, GovernmentId } from '../../src/game/types';
import {
  availableTechs, advanceResearch, researchCostFor, unlockedUnits, canResearch, canProduce, advanceResearchGoal,
} from '../../src/game/tech';
import { cityPollution, tickGlobalWarming, warmingRisk } from '../../src/game/pollution';
import { triremeLossRisk } from '../../src/game/techBonuses';
import { declareWar, playerSneakAttack } from '../../src/game/diplomacy';
import { performSpyAction } from '../../src/game/espionage';
import { RNG } from '../../src/game/rng';
import { computeCivScore } from '../../src/game/victory';

// ---------------------------------------------------------------------------
// Result registry
// ---------------------------------------------------------------------------
type Res = { id: string; pass: boolean; detail: string };
const results = new Map<string, Res>();
function rec(id: string, pass: boolean, detail = ''): void {
  const prev = results.get(id);
  if (prev) {
    prev.pass = prev.pass && pass;
    prev.detail = [prev.detail, detail].filter(Boolean).join('; ');
  } else results.set(id, { id, pass, detail });
}
/** Documented DIVERGENT-OK items (original naming / rules.txt values); reported as PASS with a note. */
const DIVERGENT_OK: Record<string, string> = {
  'TECH-82': 'DIVERGENT-OK: Nuclear Power + Laser is the Civ II rules.txt value (spec flags Laser + Plastics as uncertain)',
};
function guard(id: string, fn: () => void): void {
  try {
    fn();
  } catch (err) {
    rec(id, false, `threw: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
/**
 * Tiny duel cleared to a flat, explored grassland board (rules2-check pattern).
 * Build 1: every tile has a road. Civ II grassland has no base trade (Epoch's had 1), so
 * the road keeps 1 trade per tile and the trade/corruption/luxury fixtures keep their size.
 */
function board(): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny' });
  const p = 0;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  g.units = [];
  g.cities = [];
  g.logEntries = [];
  for (const row of g.map.tiles) {
    for (const t of row) {
      t.terrain = 'grassland';
      t.river = false;
      t.road = true;
      t.rail = false;
      t.improvement = null;
      t.pollution = false;
      t.hut = false;
      t.special = null as any;
      t.explored[p] = true;
      t.explored[e] = true;
    }
  }
  for (const c of g.civs) {
    c.atWar = [];
    c.alliances = [];
    c.ceasefires = [];
  }
  // Keep the rival alive (else endTurn stops at a conquest victory).
  const rival = g.spawnCity(e, 1, 14, 1);
  rival.production = null;
  rival.buildings = ['palace'];
  setGov(g.civs[p]!, 'monarchy');
  g.civs[p]!.anarchyTurns = 0;
  return { g, p, e };
}
function city(g: Game, civ: number, x: number, y: number, size: number, buildings: string[] = []): City {
  const c = g.spawnCity(civ, x, y, size);
  c.production = null;
  c.food = 0;
  c.shields = 0;
  c.buildings = [...buildings];
  c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  return c;
}
function setGov(civ: CivState, gov: GovernmentId): void {
  civ.government = gov;
  civ.anarchyTurns = 0;
  civ.pendingGovernment = null;
}
function yieldOf(g: Game, c: City) {
  const civ = g.civs[c.civId]!;
  return calcCityYield(c, g.map, civ, g.capitalDistance(c), g.cities);
}
function logs(g: Game): string {
  return g.logEntries.map((l) => l.text).join('\n');
}
const techId = (name: string) => TECHS.find((t) => t.name === name)?.id;

// ---------------------------------------------------------------------------
// TECH: tree completeness, prerequisites, unlocks, obsolescence (table driven)
// ---------------------------------------------------------------------------
const spec = JSON.parse(readFileSync(new URL('../../docs/spec/civ2_spec.json', import.meta.url), 'utf8'));
type Adv = { name: string; requires: string; enables: string; obsoletes: string; epoch: string | null };
const advances: Adv[] = spec.tables.advances;
const civ2ToEpochTech = new Map<string, string | null>(advances.map((a) => [a.name, a.epoch]));
// Build 1 added Civ II content the spec maps to null (Epoch had none): same names.
// tune: build2 added the Nuclear Missile (nuclear_msl, Rocketry); the spec mapping still says null.
const mapUnits: Record<string, string | null> = { ...spec.mapping.units, Fanatics: 'Fanatics', 'Nuclear Msl': 'Nuclear Missile' };
const mapImpr: Record<string, string | null> = {
  ...spec.mapping.improvements,
  'Hydro Plant': 'Hydro Plant',
  'Nuclear Plant': 'Nuclear Plant',
  'Solar Plant': 'Solar Plant',
};
const mapWond: Record<string, string | null> = spec.mapping.wonders;
const mapGov: Record<string, string | null> = spec.mapping.governments;

function lookupItem(token: string): { kind: 'unit' | 'building' | 'gov' | 'effect'; civ2: string; epoch: string | null; requires?: string | null } {
  const t = token.trim().replace(/\.$/, '');
  const gov = /^(\w+) gov$/.exec(t);
  if (gov) {
    const en = mapGov[gov[1]!] ?? null;
    const g = GOVERNMENTS.find((x) => x.name === en);
    return { kind: 'gov', civ2: t, epoch: en, requires: g ? g.requires : undefined };
  }
  const tables: [Record<string, string | null>, 'unit' | 'building'][] = [[mapUnits, 'unit'], [mapImpr, 'building'], [mapWond, 'building']];
  for (const [tbl, kind] of tables) {
    const key = Object.keys(tbl).find((k) => k.replace(/\.$/, '') === t || (t.length > 12 && k.startsWith(t)));
    if (key === undefined) continue;
    const en = tbl[key] ?? null;
    if (!en) return { kind, civ2: key, epoch: null };
    const def = kind === 'unit' ? UNIT_TYPES.find((u) => u.name === en) : BUILDINGS.find((b) => b.name === en);
    return { kind, civ2: key, epoch: en, requires: def ? def.requires ?? null : undefined };
  }
  return { kind: 'effect', civ2: t, epoch: null };
}

guard('TECH-01', () => {
  const missing: string[] = [];
  const diff: string[] = [];
  for (const a of advances) {
    if (a.name === 'Plumbing') continue;
    const id = a.epoch ? techId(a.epoch) : undefined;
    if (!id) {
      missing.push(a.name);
      continue;
    }
    const want = a.requires === '-' ? [] : a.requires.split(' + ').map((n) => techId(civ2ToEpochTech.get(n.trim()) ?? n.trim()));
    const have = TECHS.find((t) => t.id === id)!.requires;
    if (want.length !== have.length || !want.every((w) => w && have.includes(w))) {
      if (a.name !== 'Superconductor') diff.push(`${a.name}`); // TECH-82 DIVERGENT-OK
    }
  }
  const extra = TECHS.filter((t) => !advances.some((a) => a.epoch === t.name)).map((t) => t.name);
  rec('TECH-01', missing.length === 0 && diff.length === 0,
    `${TECHS.length} Epoch techs; missing=[${missing.join(', ')}] prereqDiff=[${diff.join(', ')}] extra=[${extra.join(', ')}]`);
});

// TECH-02..TECH-90: one per advance, spec item order == table order minus Plumbing.
{
  const techItems = spec.items.filter((i: any) => /^TECH-\d+$/.test(i.id) && i.id !== 'TECH-01');
  for (const item of techItems) {
    guard(item.id, () => {
      const a = advances.find((x) => x.epoch === item.epoch_name || x.name === item.civ2_name)!;
      const id = a?.epoch ? techId(a.epoch) : undefined;
      if (!id) {
        rec(item.id, false, `advance ${item.civ2_name} not in Epoch tree`);
        return;
      }
      const notes: string[] = [];
      let ok = true;
      const want = a.requires === '-' ? [] : a.requires.split(' + ').map((n) => techId(civ2ToEpochTech.get(n.trim()) ?? n.trim()));
      const have = TECHS.find((t) => t.id === id)!.requires;
      if (want.length !== have.length || !want.every((w) => w && have.includes(w))) {
        ok = false;
        notes.push(`prereqs: spec ${a.requires} vs epoch ${have.join('+') || '-'}`);
      }
      // Research gate: only researchable once prerequisites are known.
      const probe = { techs: TECHS.filter((t) => t.id !== id && !have.includes(t.id) && t.requires.length === 0).map((t) => t.id), researching: null } as unknown as CivState;
      if (have.length && canResearch(probe, id) && !have.every((r) => probe.techs.includes(r))) {
        ok = false;
        notes.push('researchable without prereqs');
      }
      for (const tok of (a.enables || '').split(';').map((s) => s.trim()).filter(Boolean)) {
        const it = lookupItem(tok);
        if (it.kind === 'effect') {
          notes.push(`effect not auto-checked: "${it.civ2.slice(0, 40)}"`);
          continue;
        }
        if (!it.epoch) {
          ok = false;
          notes.push(`${it.civ2} missing in Epoch`);
          continue;
        }
        if (it.requires === undefined) {
          ok = false;
          notes.push(`${it.epoch} not found`);
        } else if (it.requires !== id) {
          ok = false;
          notes.push(`${it.epoch} gated by ${it.requires ?? 'nothing'}`);
        }
      }
      if (a.obsoletes && a.obsoletes !== '-') {
        const it = lookupItem(a.obsoletes);
        const b = it.epoch ? BUILDINGS.find((x) => x.name === it.epoch) : undefined;
        if (!b) {
          ok = false;
          notes.push(`obsoletes ${a.obsoletes}: wonder missing`);
        } else if (b.obsoleteBy !== id) {
          ok = false;
          notes.push(`obsoletes ${a.obsoletes}: epoch obsoleteBy=${b.obsoleteBy ?? 'none'}`);
        }
      }
      if (DIVERGENT_OK[item.id]) {
        rec(item.id, true, `${DIVERGENT_OK[item.id]} (${notes.join('; ')})`);
        return;
      }
      rec(item.id, ok, notes.join('; '));
    });
  }
}

// Effects the table cannot map to a unit/building (spot checks).
guard('TECH-EFFECTS', () => {
  const calm = (b: string[], techs: string[]) => {
    const base = mood(10, [], { techs }).unhappy;
    return base - mood(10, b, { techs }).unhappy;
  };
  const cath = calm(['cathedral'], ['theology']);
  rec('TECH-17', calm(['cathedral'], ['theology', 'communism']) === cath - 1, `Cathedral calms ${calm(['cathedral'], ['theology', 'communism'])} with Communism (spec -1)`);
  rec('TECH-26', calm(['colosseum'], ['electronics']) === 4, `Colosseum calms ${calm(['colosseum'], ['electronics'])} with Electronics (spec 4)`);
  rec('TECH-84', cath === 4, `Cathedral calms ${cath} with Theology (spec +1)`);
  rec('TECH-59', calm(['temple'], ['mysticism']) === 2, `Temple calms ${calm(['temple'], ['mysticism'])} with Mysticism (Epoch: Polytheism)`);
  const all = { techs: TECHS.map((t) => t.id), researching: null } as unknown as CivState;
  rec('TECH-35', canResearch(all, 'future_tech'), 'Future Technology cannot be researched again once known');
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => t !== 'nuclear_power');
  const m0 = g.unitMaxMoves(p, 'destroyer');
  civ.techs.push('nuclear_power');
  rec('TECH-62', g.unitMaxMoves(p, 'destroyer') === m0 + 1, `Destroyer moves ${m0} -> ${g.unitMaxMoves(p, 'destroyer')} with Nuclear Power`);
  const jobsSrc = readFileSync(new URL('../../src/game/types.ts', import.meta.url), 'utf8');
  const airbaseJob = /'airbase'/.test(jobsSrc);
  rec('TECH-68', airbaseJob, airbaseJob ? 'Airbase terrain job present' : 'no Airbase terrain job');
  // Navigation (and Seafaring) cut the chance a Trireme is lost out of sight of land.
  const risk = (techs: string[]) => triremeLossRisk({ techs } as unknown as CivState);
  rec('TECH-60', risk([]) > risk(['seafaring']) && risk(['seafaring']) > risk(['seafaring', 'navigation']), `trireme loss risk ${risk([])} -> ${risk(['seafaring'])} -> ${risk(['seafaring', 'navigation'])} with Navigation`);
  const s = g.spawnUnit(p, 'settler', 9, 9);
  civ.techs = civ.techs.filter((t) => !['railroad', 'refrigeration', 'bridge_building'].includes(t));
  g.map.tiles[9]![9]!.road = true;
  const railNo = g.jobCheck(s, 'rail').ok;
  civ.techs.push('railroad');
  rec('TECH-69', !railNo && g.jobCheck(s, 'rail').ok, 'Railroad gates rail');
  g.map.tiles[9]![9]!.improvement = 'irrigation';
  const farmNo = g.jobCheck(s, 'farmland').ok;
  civ.techs.push('refrigeration');
  rec('TECH-72', !farmNo && g.jobCheck(s, 'farmland').ok, 'Refrigeration gates farmland (Supermarket +50% on farmland: A3 BLD-41)');
  g.map.tiles[9]![9]!.road = false;
  g.map.tiles[9]![9]!.river = true;
  const bridgeNo = g.jobCheck(s, 'road').ok;
  civ.techs.push('bridge_building');
  rec('TECH-09', !bridgeNo && g.jobCheck(s, 'road').ok, 'Bridge Building gates river roads');
  g.map.tiles[9]![9]!.river = false;
  g.map.tiles[9]![9]!.improvement = null;
  civ.techs = civ.techs.filter((t) => t !== 'construction');
  if (!civ.techs.includes('masonry')) civ.techs.push('masonry');
  rec('TECH-20', !g.jobCheck(s, 'fortress').ok, `fortress allowed with Masonry alone: ${g.jobCheck(s, 'fortress').ok}`);
});

// ---------------------------------------------------------------------------
// SCI
// ---------------------------------------------------------------------------
guard('SCI-01', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = [];
  civ.researching = 'alphabet';
  civ.researchProgress = 0;
  const done1 = advanceResearch(civ, 3, () => 10);
  const mid = civ.researchProgress;
  const done2 = advanceResearch(civ, 7, () => 10);
  rec('SCI-01', done1 === null && mid === 3 && done2 === 'alphabet', `progress 3/10 then learned=${done2}`);
});
guard('SCI-02', () => {
  const civ = { techs: ['alphabet'], researching: null } as unknown as CivState;
  const avail = availableTechs(civ);
  const bad = avail.filter((t) => !t.requires.every((r) => civ.techs.includes(r)));
  rec('SCI-02', bad.length === 0 && avail.some((t) => t.id === 'writing') && !avail.some((t) => t.id === 'literacy'),
    `${avail.length} choices after Alphabet`);
});
guard('SCI-03', () => {
  const civ = { id: 0, techs: [], researching: null, researchProgress: 0, researchGoal: 'railroad' } as unknown as CivState;
  advanceResearchGoal(civ);
  let picks = 0;
  for (let i = 0; i < 60 && !civ.techs.includes('railroad'); i++) {
    if (!civ.researching) break;
    advanceResearch(civ, 10_000, () => 1);
    advanceResearchGoal(civ);
    picks++;
  }
  rec('SCI-03', civ.techs.includes('railroad'), `Railroad reached via goal in ${picks} steps, no manual picks`);
});
guard('SCI-04', () => {
  const c = (n: number) => researchCostFor({ techs: TECHS.slice(0, n).map((t) => t.id) } as unknown as CivState);
  const seq = [0, 5, 10, 20, 40, 60, 80].map(c);
  rec('SCI-04', seq.every((v, i) => i === 0 || v > seq[i - 1]!), `cost by techs known: ${seq.join(', ')}`);
});
guard('SCI-05', () => {
  const { g, p, e } = board();
  const civ = g.civs[p]!;
  civ.techs = ['alphabet'];
  const before = g.researchCost(civ, 'writing');
  g.civs[e]!.techs = [...g.civs[e]!.techs, 'writing'];
  rec('SCI-05', g.researchCost(civ, 'writing') === before, 'cost ignores rivals knowing the advance');
});
guard('SCI-08', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = TECHS.filter((t) => ['alphabet', 'code_of_laws', 'writing', 'literacy', 'ceremonial_burial', 'mysticism'].includes(t.id)).map((t) => t.id);
  city(g, p, 5, 5, 3, ['palace']);
  civ.researching = 'philosophy';
  civ.researchProgress = 100_000;
  const n = civ.techs.length;
  g.processCivEconomy(civ);
  rec('TECH-63', civ.techs.length >= n + 2, 'no free advance for first Philosophy');
  rec('SCI-08', civ.techs.length >= n + 2, `techs ${n} -> ${civ.techs.length} (expect +2 for first Philosophy)`);
});
guard('SCI-09', () => {
  const civ = { techs: TECHS.map((t) => t.id), researching: null } as unknown as CivState;
  rec('SCI-09', canResearch(civ, 'future_tech') || availableTechs(civ).length > 0,
    'after learning Future Technology once, nothing further is researchable (not repeatable)');
});
guard('SCI-10', () => {
  // Conquest route + Darwin route (village / trade / theft / Great Library: code refs).
  const { g, p, e } = board();
  const civ = g.civs[p]!;
  civ.techs = [];
  const c = city(g, p, 5, 5, 3, ['palace']);
  const before = civ.techs.length;
  g.onWonderCompleted(c, 'darwin');
  rec('SCI-10', civ.techs.length === before + 2, `Darwin granted ${civ.techs.length - before}`);
  void e;
});
guard('SCI-12', () => {
  const civ = { techs: ['bronze_working'], researching: null } as unknown as CivState;
  const had = unlockedUnits(civ).includes('spearman');
  civ.techs.push('monarchy', 'warrior_code', 'feudalism');
  rec('SCI-12', had && !unlockedUnits(civ).includes('spearman'), 'Spearman (Phalanx) leaves the build list with Feudalism');
});
guard('SCI-13', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => t !== 'the_republic');
  g.knownGovernments = GOVERNMENTS.filter((x) => x.requires === null || civ.techs.includes(x.requires)).map((x) => x.id);
  g.pendingPrompts = [];
  civ.techs.push('the_republic');
  g.checkGovernmentPrompt();
  rec('SCI-13', g.pendingPrompts.some((x) => x.kind === 'revolution' && x.governments.includes('senate')), 'revolution prompt on The Republic');
});

// ---------------------------------------------------------------------------
// GOV
// ---------------------------------------------------------------------------
const gov = (id: GovernmentId) => getGovernment(id);
const rateOf = (id: GovernmentId) => maxRate({ government: id, anarchyTurns: 0 } as CivState) * 10;
guard('GOV-01', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 6, ['palace', 'temple', 'library']);
  civ.scienceRate = 5;
  civ.luxRate = 0;
  civ.gold = 100;
  civ.researching = 'alphabet';
  civ.techs = civ.techs.filter((t) => t !== 'alphabet');
  civ.researchProgress = 0;
  startRevolution(civ, 'monarchy');
  civ.anarchyTurns = 3;
  const y = yieldOf(g, c);
  g.processCivEconomy(civ);
  const goldDelta = civ.gold - 100;
  rec('GOV-01', y.science === 0 && y.gold === 0 && goldDelta === 0 && rateOf('autocracy') === 60,
    `anarchy city yield gold=${y.gold} sci=${y.science}; treasury delta ${goldDelta} (spec: 0 tax, 0 science, no upkeep)`);
});
guard('GOV-02', () => {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 3, opponents: 1 });
  const c = g.playerCiv;
  rec('GOV-02', c.government === 'autocracy' && g.maxRate(c) === 6 && gov('autocracy').tilePenalty && gov('autocracy').unitSupportPerCity === 3,
    `start gov=${c.government} max=${g.maxRate(c) * 10}%`);
});
guard('GOV-03', () => {
  const m = gov('monarchy');
  rec('GOV-03', rateOf('monarchy') === 70 && m.unitSupportPerCity === 3 && m.settlerFood === 1 && m.martialLawMax === 3 && m.celebrationTrade,
    `max ${rateOf('monarchy')}%`);
});
guard('GOV-04', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'collective');
  city(g, p, 3, 3, 4, ['palace']);
  const near = city(g, p, 6, 3, 4);
  const far = city(g, p, 18, 12, 4);
  const cn = yieldOf(g, near);
  const cf = yieldOf(g, far);
  const x = gov('collective');
  const gaps: string[] = [];
  if (x.settlerFood !== 2) gaps.push(`settlers eat ${x.settlerFood} (spec 2)`);
  if (x.empireBase < 99) gaps.push(`empire-size unhappiness still applies (base ${x.empireBase})`);
  rec('GOV-04', cn.corruption / cn.trade === cf.corruption / cf.trade && rateOf('collective') === 80 && gaps.length === 0,
    `corruption near ${cn.corruption}/${cn.trade} far ${cf.corruption}/${cf.trade}; ${gaps.join(', ')}`);
});
guard('GOV-05', () => {
  const x = gov('creed');
  const gaps: string[] = [];
  if (x.unitSupportPerCity !== 10) gaps.push(`free units ${x.unitSupportPerCity} (spec 10)`);
  if (x.settlerFood !== 2) gaps.push(`settlers eat ${x.settlerFood} (spec 2)`);
  if (!UNIT_TYPES.some((u) => /fanatic/i.test(u.name))) gaps.push('no Fanatics');
  rec('GOV-05', !!x.noUnhappy && x.science === 0.5 && rateOf('creed') === 80 && gaps.length === 0, gaps.join(', '));
});
guard('GOV-06', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'senate');
  const c = city(g, p, 5, 5, 1, ['palace']);
  c.worked = [{ dx: 1, dy: 0 }];
  const t = g.map.tiles[5]![6]!;
  t.terrain = 'plains'; // Civ II plains: 0 trade, +1 from the board's road
  const y = calcCityYield(c, g.map, civ, 0, g.cities);
  void y;
  const tileTrade = (() => {
    const before = civ.government;
    setGov(civ, 'monarchy');
    const m = calcCityYield(c, g.map, civ, 0, g.cities).trade;
    setGov(civ, before);
    return { mon: m, sen: calcCityYield(c, g.map, civ, 0, g.cities).trade };
  })();
  rec('GOV-06', rateOf('senate') === 80 && tileTrade.sen - tileTrade.mon === 2 && gov('senate').unitSupportPerCity === 0 && gov('senate').settlerFood === 2,
    `city trade monarchy ${tileTrade.mon} -> senate ${tileTrade.sen} (center + 1 trade tile, +1 each)`);
});
guard('GOV-07', () => {
  const { g, p, e } = board();
  const target = g.civs[e]!;
  setGov(target, 'commonwealth');
  const tc = g.cities.find((c) => c.civId === e)!;
  tc.size = 3;
  const spy = g.spawnUnit(p, 'agent', tc.x, tc.y);
  const actor = g.civs[p]!;
  actor.gold = 100_000;
  let incited = 0;
  const rng = new RNG(11);
  for (let i = 0; i < 20; i++) {
    const r = performSpyAction(spy, tc, 'incite', actor, target, rng, 100);
    if (r.inciteToCivId != null) incited++;
    actor.gold = 100_000;
  }
  rec('GOV-07', incited === 0 && rateOf('commonwealth') === 100,
    `incite succeeded ${incited}/20 vs Commonwealth city; max rate ${rateOf('commonwealth')}% (spec 100%)`);
});
guard('GOV-08', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'autocracy');
  if (!civ.techs.includes('monarchy')) civ.techs.push('monarchy');
  g.changeGovernment('monarchy');
  const inAnarchy = civ.anarchyTurns > 0;
  let turns = 0;
  while (civ.anarchyTurns > 0 && turns < 10) {
    g.processCivEconomy(civ);
    turns++;
  }
  rec('GOV-08', inAnarchy && civ.government === 'monarchy', `anarchy ${turns} turns then Monarchy (government chosen before anarchy, no post-anarchy dialog)`);
  rec('GOV-09', turns >= 1 && turns <= 5, `anarchy lasted ${turns} turns`);
});
guard('GOV-10', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'autocracy');
  city(g, p, 5, 5, 3, ['palace', 'liberty']);
  civ.techs = civ.techs.filter((t) => t !== 'democracy');
  const msg = startRevolution(civ, 'commonwealth');
  const unknownOk = civ.pendingGovernment === 'commonwealth';
  setGov(civ, 'autocracy');
  if (!civ.techs.includes('monarchy')) civ.techs.push('monarchy');
  g.changeGovernment('monarchy');
  rec('GOV-10', unknownOk && civ.anarchyTurns <= 1, `pick unknown gov: ${unknownOk ? 'yes' : 'no'} ("${msg}"); anarchy ${civ.anarchyTurns} turn(s)`);
});
guard('GOV-11', () => {
  const s = gov('senate');
  rec('GOV-11', !!s.collapsesOnDisorder, 'Senate (Republic) never collapses from disorder; no treaty-breach scandal path');
});
guard('GOV-13', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'senate');
  const c = city(g, p, 5, 5, 3, ['palace']);
  g.spawnUnit(p, 'warrior', 5, 5);
  const s = g.citySupportCost(c).shields;
  const table = GOVERNMENTS.map((x) => `${x.name} ${x.unitSupportPerCity}`).join(', ');
  rec('GOV-13', s === 1 && gov('creed').unitSupportPerCity === 10 && gov('autocracy').unitSupportPerCity === 3,
    `Senate city pays ${s} shield for 1 unit; free/city: ${table}, Anarchy ${ANARCHY.unitSupportPerCity}`);
});
guard('GOV-14', () => {
  rec('GOV-14', UNIT_TYPES.some((u) => /fanatic/i.test(u.name)), 'Fanatics unit type');
});
guard('GOV-15', () => {
  const { g, p, e } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'commonwealth');
  civ.alliances = [e];
  g.civs[e]!.alliances = [p];
  const r = playerSneakAttack(g, e);
  rec('GOV-15', !r.ok && /forbids/.test(r.message), r.message);
});

// ---------------------------------------------------------------------------
// HAP
// ---------------------------------------------------------------------------
function mood(size: number, buildings: string[], opts: { lux?: number; techs?: string[]; gov?: GovernmentId; ctx?: any; oracle?: boolean } = {}) {
  const c = { size, buildings, specialists: { entertainer: 0, taxman: 0, scientist: 0 } } as unknown as City;
  const civTechs = opts.techs ?? [];
  // Build 1: building calm values (Mysticism temples, Theology/Communism cathedrals,
  // Electronics colosseums) come from the civ's advances via the happiness context.
  const ctx = { ...defaultHappinessContext(opts.gov, civTechs), ...(opts.ctx ?? {}) };
  updateHappiness(c, opts.lux ?? 0, !!opts.oracle, 0, false, opts.gov ?? 'monarchy', 0, undefined, 0, ctx);
  return c;
}
guard('HAP-01', () => {
  const c = mood(7, []);
  rec('HAP-01', 'angry' in c, `moods: happy ${c.happy}/content ${c.content}/unhappy ${c.unhappy}; no angry citizens`);
});
guard('HAP-02', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'monarchy');
  const a = city(g, p, 2, 2, 6, ['palace']);
  g.refreshCityMood(a);
  const u0 = a.unhappy;
  const spots = [[6, 2], [10, 2], [14, 2], [2, 6], [6, 6], [10, 6], [14, 6], [2, 10], [6, 10]];
  for (const [x, y] of spots) city(g, p, x!, y!, 1);
  g.refreshCityMood(a);
  rec('HAP-02', a.unhappy > u0, `size-6 capital unhappy ${u0} with 1 city -> ${a.unhappy} with ${1 + spots.length} cities (Monarchy base ${gov('monarchy').empireBase})`);
});
guard('HAP-03', () => {
  const c = mood(4, [], { lux: 4 });
  rec('HAP-03', c.happy === 2, `4 lux -> ${c.happy} happy`);
});
guard('HAP-04', () => {
  const base = mood(6, []).unhappy;
  const t = mood(6, ['temple']).unhappy;
  const tm = mood(6, ['temple'], { techs: ['mysticism'] }).unhappy;
  rec('HAP-04', base - t === 1 && base - tm === 2, `temple -${base - t}; with Mysticism -${base - tm} (Epoch: Polytheism gives -2, Oracle is +2 happy)`);
});
guard('HAP-05', () => {
  const base = mood(8, []).unhappy;
  const c = mood(8, ['colosseum']).unhappy;
  rec('HAP-05', base - c === 3, `Colosseum removes ${base - c} unhappy (spec 3, 4 with Electronics)`);
});
guard('HAP-06', () => {
  const base = mood(9, []).unhappy;
  const c = mood(9, ['cathedral'], { techs: ['theology'] }).unhappy;
  rec('HAP-06', base - c === 4, `Cathedral with Theology removes ${base - c} (spec 4; Epoch Cathedral needs Theology, flat 3)`);
});
guard('HAP-07', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'monarchy');
  const c = city(g, p, 5, 5, 7, ['palace']);
  g.refreshCityMood(c);
  const u0 = c.unhappy;
  g.spawnUnit(p, 'warrior', 5, 5);
  g.spawnUnit(p, 'warrior', 5, 5);
  g.refreshCityMood(c);
  rec('HAP-07', u0 - c.unhappy === 2, `two warriors: unhappy ${u0} -> ${c.unhappy}`);
});
guard('HAP-08', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'commonwealth');
  const c = city(g, p, 3, 3, 4, ['palace']);
  g.refreshCityMood(c);
  const u0 = c.unhappy;
  const tank = g.spawnUnit(p, 'armor', 3, 3);
  tank.x = 12;
  tank.y = 12;
  g.refreshCityMood(c);
  const dem = c.unhappy - u0;
  setGov(civ, 'senate');
  g.refreshCityMood(c);
  const u1s = c.unhappy;
  tank.x = 3;
  tank.y = 3;
  g.refreshCityMood(c);
  const senOne = u1s - c.unhappy;
  rec('HAP-08', dem === 2 && senOne === 0, `Commonwealth 1 unit abroad: +${dem} unhappy; Senate 1 unit abroad: +${senOne} (spec: first unit free under Republic)`);
});
guard('HAP-09', () => {
  const c = mood(12, [], { gov: 'creed', ctx: { noUnhappy: true } });
  rec('HAP-09', c.unhappy === 0, `size 12 Creed unhappy=${c.unhappy}`);
});
guard('HAP-10', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 4, ['palace']);
  c.worked = c.worked.slice(0, 3);
  const r = addSpecialist(c, 'taxman');
  const y0 = yieldOf(g, c);
  c.specialists = { entertainer: 0, taxman: 0, scientist: 1 };
  const ys = yieldOf(g, c);
  c.specialists = { entertainer: 0, taxman: 1, scientist: 0 };
  const yt = yieldOf(g, c);
  c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  void y0;
  const base = yieldOf(g, c);
  rec('HAP-10', !r.ok, `size-4 city taxman allowed=${r.ok}; taxman +${yt.gold - base.gold} gold, scientist +${ys.science - base.science} beakers (spec 3/3)`);
  void civ;
});
guard('HAP-11', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 6, ['palace', 'temple']);
  const b = g.cityMoodBreakdown(c);
  rec('HAP-11', b.steps.length >= 3 && b.steps[0]!.id === 'base', `rows: ${b.steps.map((s) => s.id).join(' > ')}`);
});
guard('HAP-12', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 8, ['palace']);
  g.civs[p]!.luxRate = 0;
  g.processCity(c);
  rec('HAP-12', c.unhappy > c.happy && /civil disorder/i.test(logs(g)), `unhappy ${c.unhappy} > happy ${c.happy}; notice logged`);
  c.buildings.push('temple', 'colosseum', 'cathedral');
  g.processCity(c);
  rec('HAP-13', /restored order/i.test(logs(g)), 'order-restored notice');
});
guard('HAP-14', () => {
  const half = isCelebrationMood(4, 2, 0);
  const { g, p } = board();
  // Build 1: a Marketplace (+50% luxuries) lets 5 trade at 60% luxury make 2 happy.
  const c = city(g, p, 5, 5, 4, ['palace', 'marketplace']);
  g.civs[p]!.luxRate = 6;
  g.civs[p]!.scienceRate = 0;
  g.logEntries = [];
  g.processCity(c);
  rec('HAP-14', half && /love the/i.test(logs(g)), `size-4 with 2 happy/0 unhappy celebrates=${half}; celebrating=${c.celebrating}; start notice=${/love the/i.test(logs(g))}; name fixed "We Love the Leader Day"`);
});
guard('HAP-15', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 1, ['palace']);
  c.worked = [{ dx: 1, dy: 0 }];
  g.map.tiles[5]![6]!.terrain = 'plains';
  const tr = (gid: GovernmentId, celeb: boolean) => {
    setGov(civ, gid);
    c.celebrating = celeb;
    return calcCityYield(c, g.map, civ, 0, g.cities).trade;
  };
  const mon = tr('monarchy', true) - tr('monarchy', false);
  const creed = tr('creed', true) - tr('creed', false);
  const coll = tr('collective', true) - tr('collective', false);
  rec('HAP-15', mon === 2 && coll === 2 && creed === 2 && gov('senate').raptureGrow && gov('commonwealth').raptureGrow,
    `celebration +trade (2 trade tiles): Monarchy +${mon}, Collective +${coll}, Creed +${creed} (spec +1/tile for all three)`);
});
guard('HAP-16', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'commonwealth');
  const c = city(g, p, 5, 5, 9, ['palace']);
  civ.luxRate = 0;
  g.processCity(c);
  g.processCivEconomy(civ);
  const after1 = civ.anarchyTurns;
  g.processCity(c);
  g.processCivEconomy(civ);
  rec('HAP-16', after1 === 0 && civ.anarchyTurns > 0, `anarchy after turn1=${after1 > 0}, after turn2=${civ.anarchyTurns > 0}`);
});
guard('HAP-17', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'monarchy');
  const c = city(g, p, 5, 5, 9, ['palace']);
  civ.luxRate = 0;
  for (let i = 0; i < 5; i++) {
    g.processCity(c);
    g.processCivEconomy(civ);
  }
  rec('HAP-17', civ.government === 'monarchy' && civ.anarchyTurns === 0, `after 5 disorder turns gov=${civ.government}`);
});
guard('HAP-19', () => {
  const a = mood(6, [], { gov: 'commonwealth' });
  const b = mood(6, ['courthouse'], { gov: 'commonwealth' });
  rec('HAP-19', b.happy === a.happy + 1, `Commonwealth courthouse happy ${a.happy} -> ${b.happy}`);
});
guard('HAP-20', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 1, ['palace']);
  c.worked = [{ dx: 1, dy: 0 }];
  const t = g.map.tiles[5]![6]!;
  t.terrain = 'grassland';
  t.special = null as any;
  t.improvement = 'irrigation'; // 3 food -> penalised to 2 under tile penalty
  civ.anarchyTurns = 2;
  c.celebrating = false;
  const off = calcCityYield(c, g.map, civ, 0, g.cities).food;
  c.celebrating = true;
  const on = calcCityYield(c, g.map, civ, 0, g.cities).food;
  rec('HAP-20', on === off, `anarchy celebrating city food ${off} -> ${on} (celebration still lifts the tile penalty)`);
});

// ---------------------------------------------------------------------------
// ECON
// ---------------------------------------------------------------------------
guard('ECON-01', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 1, ['palace']);
  c.worked = [{ dx: 1, dy: 0 }];
  g.map.tiles[5]![6]!.road = true;
  const t0 = (gid: GovernmentId) => {
    setGov(civ, gid);
    const withTile = calcCityYield(c, g.map, civ, 0, g.cities).trade;
    c.worked = [];
    c.specialists.entertainer = 1;
    const without = calcCityYield(c, g.map, civ, 0, g.cities).trade;
    c.worked = [{ dx: 1, dy: 0 }];
    c.specialists.entertainer = 0;
    return withTile - without;
  };
  const mon = t0('monarchy');
  const sen = t0('senate');
  rec('ECON-01', mon === 1 && sen === 2, `road grassland trade: Monarchy ${mon}, Senate ${sen} (spec 1 / 2; Epoch grassland has base trade 1)`);
});
guard('ECON-02', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'monarchy');
  const cap = city(g, p, 3, 3, 4, ['palace']);
  const near = city(g, p, 6, 3, 4);
  const far = city(g, p, 18, 12, 4);
  const yc = yieldOf(g, cap);
  const yn = yieldOf(g, near);
  const yf = yieldOf(g, far);
  far.buildings.push('courthouse');
  const yfc = yieldOf(g, far);
  rec('ECON-02', yc.corruption === 0 && yf.corruption > yn.corruption && yfc.corruption < yf.corruption,
    `corruption capital ${yc.corruption}, near ${yn.corruption}, far ${yf.corruption}, far+courthouse ${yfc.corruption}`);
});
guard('ECON-03', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'autocracy');
  city(g, p, 3, 3, 4, ['palace']);
  const near = city(g, p, 6, 3, 4);
  const far = city(g, p, 18, 12, 4);
  for (const c of [near, far]) for (const o of c.worked) g.map.tiles[c.y + o.dy]![c.x + o.dx]!.terrain = 'forest';
  const sn = yieldOf(g, near).shields;
  const sf = yieldOf(g, far).shields;
  rec('ECON-03', sf < sn, `shields near ${sn}, far ${sf}: no distance waste`);
});
guard('ECON-04', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'monarchy');
  const c = city(g, p, 5, 5, 8, ['palace']);
  setScienceRate(civ, 2);
  const a = yieldOf(g, c);
  setScienceRate(civ, 7);
  const b = yieldOf(g, c);
  rec('ECON-04', b.science > a.science && b.gold < a.gold, `sci 20%: ${a.gold}g/${a.science}b; 70%: ${b.gold}g/${b.science}b`);
});
guard('ECON-05', () => {
  const table = (['autocracy', 'monarchy', 'collective', 'creed', 'senate', 'commonwealth'] as GovernmentId[]).map((x) => `${x} ${rateOf(x)}%`);
  const civ = { government: 'autocracy', anarchyTurns: 0, scienceRate: 0, luxRate: 0 } as unknown as CivState;
  setScienceRate(civ, 10);
  rec('ECON-05', civ.scienceRate === 6 && rateOf('monarchy') === 70 && rateOf('senate') === 80 && rateOf('commonwealth') === 100,
    `${table.join(', ')}; Autocracy slider clamps to ${civ.scienceRate * 10}%`);
});
guard('ECON-07', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'monarchy');
  civ.scienceRate = 0;
  civ.luxRate = 0;
  civ.techs = []; // drop Epoch's flat per-city tech gold so only the multipliers show
  const c = city(g, p, 5, 5, 16, ['aqueduct', 'sewer']);
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) g.map.tiles[5 + dy]![5 + dx]!.road = true;
  const plain = yieldOf(g, c).gold;
  c.buildings = ['marketplace', 'bank'];
  const mb = yieldOf(g, c).gold;
  civ.luxRate = 5;
  c.buildings = [];
  const lux0 = yieldOf(g, c).luxuries;
  c.buildings = ['marketplace'];
  const lux1 = yieldOf(g, c).luxuries;
  civ.luxRate = 0;
  rec('ECON-07', Math.abs(mb / plain - 2) < 0.15 && lux1 > lux0,
    `tax ${plain} -> ${mb} with Market+Bank (${Math.round((mb / plain) * 100)}%, spec 200%); lux ${lux0} -> ${lux1} with Marketplace (spec +50%)`);
});
guard('ECON-08', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  city(g, p, 5, 5, 3, ['palace', 'temple', 'library', 'marketplace']);
  civ.gold = 0;
  g.applyBuildingMaintenance(civ);
  rec('ECON-08', /sold its/.test(logs(g)), logs(g).split('\n').find((l) => /sold/.test(l)) ?? 'no sale');
});
guard('ECON-10', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'creed');
  const c = city(g, p, 5, 5, 4, ['palace']);
  const a = yieldOf(g, c).gold;
  c.buildings.push('temple');
  const b = yieldOf(g, c);
  const upkeep = g.cityMaintenance(c);
  rec('ECON-10', b.gold > a && upkeep === 0, `Creed temple gold ${a} -> ${b.gold} (tithes ${b.tithes}); temple upkeep still ${upkeep}`);
});
guard('ECON-11', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 8, ['palace', 'library']);
  civ.techs = [];
  civ.scienceRate = 6;
  civ.luxRate = 0;
  setGov(civ, 'monarchy');
  const m = yieldOf(g, c).science;
  setGov(civ, 'creed');
  const f = yieldOf(g, c).science;
  rec('ECON-11', Math.abs(f - m / 2) <= 1, `beakers Monarchy ${m}, Creed ${f}`);
});
guard('ECON-12', () => {
  const civ = { government: 'autocracy', anarchyTurns: 2, scienceRate: 5, luxRate: 0 } as unknown as CivState;
  const r = normalizedRates(civ);
  rec('ECON-12', r.tax === 0 && r.science === 0, `anarchy rates tax ${r.tax * 10}% sci ${r.science * 10}% (taxes still collected; upkeep still charged — see GOV-01)`);
});
guard('ECON-13', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.gold = 0;
  const u = g.spawnUnit(p, 'warrior', 7, 7);
  const l = g.spawnUnit(BARBARIAN_CIV_ID, 'warrior', 8, 8);
  g.captureBarbarianLeader(u, [l], 8, 8);
  rec('ECON-13', civ.gold === 100 && /Ransom/.test(logs(g)), `ransom +${civ.gold}`);
});

// ---------------------------------------------------------------------------
// CITY
// ---------------------------------------------------------------------------
guard('CITY-01', () => {
  const { g, p } = board();
  city(g, p, 5, 5, 1, ['palace']);
  const s = g.spawnUnit(p, 'settler', 6, 5);
  const adj = g.canFoundCity(s);
  s.x = 7;
  const two = g.canFoundCity(s);
  g.map.tiles[9]![9]!.terrain = 'ocean';
  s.x = 9;
  s.y = 9;
  const ocean = g.canFoundCity(s);
  rec('CITY-01', !adj && two && !ocean, `adjacent=${adj} 2-away=${two} ocean=${ocean}`);
});
guard('CITY-02', () => {
  const { g, p } = board();
  const a = city(g, p, 5, 5, 1);
  const b = city(g, p, 9, 5, 1);
  const hasRename = typeof (g as any).renameCity === 'function';
  rec('CITY-02', a.name !== b.name && hasRename, `names "${a.name}", "${b.name}"; rename API ${hasRename ? 'present' : 'absent'}`);
});
guard('CITY-03', () => {
  let n = 1;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (isWorkableOffset(dx, dy)) n++;
  rec('CITY-03', n === 21, `${n} tiles incl. centre`);
});
guard('CITY-04', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 2);
  const o = c.worked[0]!;
  const r1 = toggleWorkedTile(c, g.map, o.dx, o.dy);
  const ent = c.specialists.entertainer;
  const r2 = toggleWorkedTile(c, g.map, 2, 1);
  rec('CITY-04', r1.kind === 'unwork' && ent === 1 && r2.kind === 'work', `unwork->entertainer ${ent}; click unworked -> ${r2.kind}`);
});
guard('CITY-05', () => {
  const { g, p, e } = board();
  // Only the tiles between the two cities are worth working.
  for (const row of g.map.tiles) for (const t of row) t.terrain = 'desert';
  for (let y = 3; y <= 7; y++) for (const x of [6, 7]) {
    g.map.tiles[y]![x]!.terrain = 'grassland';
    g.map.tiles[y]![x]!.improvement = 'irrigation';
  }
  const a = city(g, p, 5, 5, 6);
  const b = city(g, p, 8, 5, 6);
  const ka = new Set(a.worked.map((o) => `${a.x + o.dx},${a.y + o.dy}`));
  const shared = b.worked.map((o) => `${b.x + o.dx},${b.y + o.dy}`).filter((k) => ka.has(k));
  g.spawnUnit(e, 'warrior', a.x + a.worked[0]!.dx, a.y + a.worked[0]!.dy);
  const enemyOnWorked = a.worked.some((o) => g.unitsAt(a.x + o.dx, a.y + o.dy).some((u) => u.civId === e));
  rec('CITY-05', shared.length === 0 && !enemyOnWorked, `tiles worked by both cities: ${shared.length}; enemy-occupied tile still worked: ${enemyOnWorked}`);
});
guard('CITY-06', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 3, ['palace']);
  const y = yieldOf(g, c);
  const gross = y.food + 6;
  g.spawnUnit(p, 'settler', 5, 5);
  setGov(civ, 'monarchy');
  const ym = yieldOf(g, c);
  setGov(civ, 'senate');
  const ys = yieldOf(g, c);
  rec('CITY-06', gross - y.food === 6 && ym.upkeepFood === 1 && ys.upkeepFood === 2, `size 3 eats ${gross - y.food}; settler eats ${ym.upkeepFood} (Monarchy) / ${ys.upkeepFood} (Senate)`);
});
guard('CITY-07', () => {
  const { g, p } = board();
  g.installRules();
  const c = city(g, p, 5, 5, 1);
  rec('CITY-07', foodNeeded(c) === 20, `size-1 box ${foodNeeded(c)} at Prince`);
});
guard('CITY-08', () => {
  const { g, p } = board();
  g.installRules();
  const c = city(g, p, 5, 5, 3, ['palace', 'granary']);
  const need = foodNeeded(c);
  c.food = need - 1;
  g.processCity(c);
  rec('CITY-08', c.size === 4 && c.food >= Math.floor(need / 2) - 1, `grew to ${c.size}; box kept ${c.food}/${need} with Granary`);
});
guard('CITY-09', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 4, ['palace']);
  for (const o of c.worked) g.map.tiles[c.y + o.dy]![c.x + o.dx]!.terrain = 'desert';
  c.food = 0;
  g.processCity(c);
  rec('CITY-09', c.size === 3, `starved to ${c.size}`);
});
guard('CITY-10', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 8, ['palace']);
  c.food = foodNeeded(c) + 5;
  g.logEntries = [];
  g.processCity(c);
  rec('CITY-10', c.size === 8 && /aqueduct/i.test(logs(g)), `size stays ${c.size}; warning=${/aqueduct/i.test(logs(g))}`);
});
guard('CITY-11', () => {
  const c = { size: 12, buildings: ['aqueduct'] } as unknown as City;
  const c15 = { size: 15, buildings: ['aqueduct'] } as unknown as City;
  rec('CITY-11', canGrow(c) && canGrow(c15), `aqueduct city can grow past 12: ${canGrow(c)} (Epoch Sewer cap 12, spec 16)`);
});
guard('CITY-12', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 1, ['palace']);
  c.production = 'warrior';
  c.shields = 9; // Build 1: no free Epoch shields; a grassland city square yields 1 (Civ II minimum)
  const n0 = g.units.length;
  g.processCity(c);
  rec('CITY-12', g.units.length === n0 + 1, `Warrior (cost ${g.prodCost('warrior')}) built after 10 shields`);
});
guard('CITY-13', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3, ['palace']);
  c.production = 'warrior';
  c.shields = 10;
  c.shieldCat = 'unit';
  g.setProduction(c.id, 'temple');
  const t = c.shields;
  g.setProduction(c.id, 'warrior');
  const back = c.shields;
  rec('CITY-13', t === 5 && back === 10, `Warrior(10) -> Temple leaves ${t}; switching back restores ${back}`);
});
guard('CITY-14', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.gold = 10_000;
  const c = city(g, p, 5, 5, 3, ['palace']);
  c.production = 'temple';
  c.shields = 10;
  c.shieldCat = 'improvement';
  // build3: Civ II Temple costs 40 (was 30), so read the cost instead of assuming it.
  const r = g.prodCost('temple') - 10;
  const bld = g.buyCost(c);
  c.production = 'archer';
  c.shieldCat = 'unit';
  const unitCost = g.buyCost(c); // archer 20 cost, 10 remaining
  c.production = 'temple';
  c.shieldCat = 'improvement';
  const res = g.buyProduction(c);
  const again = g.hurryInfo(c);
  g.processCity(c);
  rec('CITY-14', bld === 2 * r + Math.floor((r * r) / 20) && res.ok && !again.ok && c.buildings.includes('temple'),
    `temple r=${r} cost ${bld}; archer r=10 cost ${unitCost} (spec: units dearer per shield); second buy refused; completed at turn end`);
});
guard('CITY-15', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 3, ['palace', 'temple', 'library']);
  civ.gold = 0;
  g.sellBuilding(c.id, 'temple');
  const got = civ.gold;
  const msg2 = g.sellBuilding(c.id, 'library');
  rec('CITY-15', got === g.prodCost('temple') && c.buildings.includes('library'),
    `Temple (${g.prodCost('temple')}) sold for ${got} (refund ${sellBuildingRefund('temple')}); second sale same turn: "${msg2}"`);
});
guard('CITY-16', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3, ['palace']);
  c.production = 'temple';
  const u = g.spawnUnit(p, 'elephant', 5, 5); // cost 40
  g.disbandUnit(u);
  rec('CITY-16', c.shields === 20, `disbanding a 40-shield unit adds ${c.shields}`);
});
guard('CITY-17', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 1, ['palace']);
  c.production = 'settler';
  c.shields = 29;
  const n0 = g.units.length;
  g.processCity(c);
  const waited = g.units.length === n0 && c.size === 1;
  c.size = 2;
  g.processCity(c);
  rec('CITY-17', waited && g.units.some((u) => u.typeId === 'settler') && c.size === 1, `size-1 waits; at size 2 builds and drops to ${c.size}`);
});
guard('CITY-18', () => {
  const { g, p } = board();
  const a = city(g, p, 5, 5, 3, ['palace']);
  const b = city(g, p, 9, 5, 3);
  const u = g.spawnUnit(p, 'warrior', 5, 5);
  const home0 = u.homeCityId;
  u.x = 9;
  const ok = g.rehomeUnit(u);
  rec('CITY-18', home0 === a.id && ok && u.homeCityId === b.id && g.supportedUnits(b).includes(u), `home ${home0} -> ${u.homeCityId}`);
});
guard('CITY-19', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'senate');
  const c = city(g, p, 5, 5, 1);
  for (let i = 0; i < 4; i++) g.spawnUnit(p, 'warrior', 5, 5);
  const n0 = g.units.filter((u) => u.homeCityId === c.id).length;
  g.processCity(c);
  const n1 = g.units.filter((u) => u.homeCityId === c.id).length;
  rec('CITY-19', n1 < n0 && /cannot support/.test(logs(g)), `supported units ${n0} -> ${n1}`);
});
guard('CITY-20', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => t !== 'the_corporation');
  const c = city(g, p, 5, 5, 3, ['palace']);
  const gated = !canProduce(civ, 'coinage');
  civ.techs.push('the_corporation'); // then learn it and build Coinage
  c.production = 'coinage';
  civ.gold = 0;
  const s = yieldOf(g, c).shields;
  g.processCity(c);
  rec('CITY-20', civ.gold === s && gated, `Coinage adds ${civ.gold} gold (${s} shields); needs The Corporation: ${gated}`);
});
guard('CITY-21', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 9, ['palace']);
  civ.luxRate = 0;
  c.production = 'temple';
  civ.gold = 50;
  civ.researching = 'alphabet';
  civ.techs = civ.techs.filter((t) => t !== 'alphabet');
  civ.researchProgress = 0;
  g.processCity(c);
  const shields = c.shields;
  const g0 = civ.gold;
  g.processCivEconomy(civ);
  rec('CITY-21', c.disorderTurns > 0 && shields === 0 && civ.researchProgress === 0 && civ.gold <= g0,
    `disorder: shields ${shields}, beakers ${civ.researchProgress}, gold ${g0} -> ${civ.gold} (upkeep only)`);
});
guard('CITY-22', () => {
  const { g, p, e } = board();
  declareWar(g.civs[p]!, g.civs[e]!);
  g.civs[e]!.gold = 400;
  const t = g.cities.find((c) => c.civId === e)!;
  t.size = 4;
  t.buildings = ['palace', 'temple', 'library', 'marketplace', 'granary', 'barracks', 'courthouse', 'walls', 'oracle'];
  city(g, e, 18, 14, 4, []);
  city(g, p, 5, 5, 3, ['palace']);
  const u = g.spawnUnit(p, 'warrior', t.x + 1, t.y);
  const p0 = g.civs[p]!.gold;
  const tech0 = g.civs[p]!.techs.length;
  g.civs[e]!.techs = [...new Set([...g.civs[e]!.techs, 'alphabet', 'writing'])];
  g.civs[p]!.techs = g.civs[p]!.techs.filter((x) => x !== 'writing');
  const tech0b = g.civs[p]!.techs.length;
  g.captureCity(t, u);
  const sacked = 8 - t.buildings.filter((b) => b !== 'oracle').length;
  rec('CITY-22', t.civId === p && t.size === 3 && g.civs[p]!.gold > p0, `size 4 -> ${t.size}; gold +${g.civs[p]!.gold - p0}; ${sacked} buildings lost (palace incl.)`);
  rec('CITY-23', g.civs[p]!.techs.length === tech0b + 1, `techs ${tech0b} -> ${g.civs[p]!.techs.length}`);
  rec('CITY-24', g.civs[p]!.gold > p0, `plunder ${g.civs[p]!.gold - p0} gold (victim 400 gold, size 4 of 8 pop)`);
  rec('CITY-25', g.hasWonder(p, 'oracle') && !g.hasWonder(e, 'oracle'), 'Oracle effect follows the captor');
  rec('CITY-26', !t.buildings.includes('palace'), `captured capital palace gone; loser re-capitalised free: ${g.cities.some((c) => c.civId === e && c.buildings.includes('palace'))}`);
  void tech0;
});
guard('CITY-28', () => {
  rec('CITY-28', UNIT_TYPES.some((u) => u.id === 'partisan') && /partisan/i.test(Game.prototype.captureCity.toString()), 'captureCity spawns no Partisans');
});
guard('CITY-29', () => {
  const { g, p, e } = board();
  declareWar(g.civs[p]!, g.civs[e]!);
  const t = city(g, e, 10, 10, 1);
  city(g, p, 5, 5, 3, ['palace']);
  const u = g.spawnUnit(p, 'warrior', 11, 10);
  g.captureCity(t, u);
  rec('CITY-29', !g.cities.includes(t), `size-1 city after capture: ${g.cities.includes(t) ? `still exists (size ${t.size})` : 'destroyed'}`);
});
guard('CITY-31', () => {
  const { g, p } = board();
  const a = city(g, p, 3, 3, 3, ['palace']);
  const b = city(g, p, 9, 5, 3);
  b.production = 'palace';
  b.shields = 200;
  b.shieldCat = 'improvement';
  g.processCity(b);
  const pal = g.cities.filter((c) => c.civId === p && c.buildings.includes('palace')).map((c) => c.name);
  rec('CITY-31', b.buildings.includes('palace') && !a.buildings.includes('palace'), `palaces after building in B: [${pal.join(', ')}]`);
});
guard('CITY-33', () => {
  const { g, p } = board();
  const c = city(g, p, 8, 8, 3, ['palace']);
  rec('CITY-33', !g.cityCanProduce(c, 'trireme'), 'inland city refuses Trireme');
});
guard('CITY-34', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  for (const t of ['currency', 'banking', 'the_republic', 'trade', 'code_of_laws', 'alphabet', 'bronze_working', 'writing', 'literacy']) if (!civ.techs.includes(t)) civ.techs.push(t);
  const c = city(g, p, 8, 8, 3, ['palace']);
  const bank = g.cityCanProduce(c, 'bank');
  const dup = (() => {
    c.buildings.push('temple');
    return g.enqueueProduction(c.id, 'temple');
  })();
  rec('CITY-34', !bank, `Bank offered without Marketplace: ${bank}; duplicate Temple: "${dup}"`);
});
guard('CITY-35', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 8, 8, 3, ['palace']);
  c.production = 'trireme';
  g.processCity(c);
  rec('CITY-35', c.production === null && /cannot continue/.test(logs(g)), 'inland Trireme cleared with a warning');
  void civ;
});
guard('CITY-36', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3, ['palace']);
  c.production = 'warrior';
  c.shields = 9;
  g.processCity(c);
  rec('CITY-36', /built Warrior/.test(logs(g)), 'completion logged');
});
guard('CITY-38', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  setGov(civ, 'senate');
  const c = city(g, p, 5, 5, 4, ['palace', 'temple', 'marketplace']);
  civ.luxRate = 6;
  civ.scienceRate = 0;
  const s0 = c.size;
  g.processCity(c);
  g.processCity(c);
  rec('CITY-38', c.size >= s0 + 2, `celebrating Senate city ${s0} -> ${c.size} in 2 turns`);
});

// ---------------------------------------------------------------------------
// TRD
// ---------------------------------------------------------------------------
guard('TRD-01', () => {
  const { g, p } = board();
  const a = city(g, p, 2, 2, 5, ['palace']);
  const b = city(g, p, 14, 10, 5);
  const ta = yieldOf(g, a).trade;
  const tb = yieldOf(g, b).trade;
  const car = g.spawnUnit(p, 'caravan', 2, 2);
  car.x = 14;
  car.y = 10;
  g.establishTradeRoute(car);
  const da = yieldOf(g, a).trade - ta;
  const db = yieldOf(g, b).trade - tb;
  // Minimum distance probe
  const c3 = city(g, p, 5, 2, 3);
  const car2 = g.spawnUnit(p, 'caravan', 2, 2);
  car2.x = 5;
  car2.y = 2;
  const near = g.caravanOptions(car2).trade.ok;
  rec('TRD-01', da > 0 && db > 0 && !near, `route trade: home +${da}, partner +${db}; 3-tile domestic route allowed: ${near} (spec ~10+)`);
  const bonusMsg = logs(g).split('\n').find((l) => /Delivery bonus/.test(l)) ?? '';
  rec('TRD-02', /gold/.test(bonusMsg) && /beakers/.test(bonusMsg), bonusMsg);
  void c3;
});
guard('TRD-03', () => {
  const { g, p, e } = board();
  const a = city(g, p, 2, 2, 5, ['palace']);
  const dom = city(g, p, 14, 10, 5);
  const foreign = city(g, e, 14, 2, 5);
  const bd = g.tradeRouteBonusGold(a, dom);
  const bf = g.tradeRouteBonusGold(a, foreign);
  const freightSame = (() => {
    const c1 = g.spawnUnit(p, 'caravan', 14, 10);
    const f1 = g.spawnUnit(p, 'freight', 14, 10);
    c1.homeCityId = a.id;
    f1.homeCityId = a.id;
    return g.caravanOptions(c1).trade.bonus === g.caravanOptions(f1).trade.bonus;
  })();
  rec('TRD-03', bf > bd && !freightSame, `bonus domestic ${bd}, foreign ${bf}; Freight pays same as Caravan: ${freightSame}; no continent factor`);
});
guard('TRD-04', () => {
  const t = readFileSync(new URL('../../src/game/trade.ts', import.meta.url), 'utf8');
  rec('TRD-04', /commodit|demand/i.test(t), 'no commodity / supply-demand model');
  rec('TRD-05', /commodit|cargo/i.test(t), 'caravans carry no commodity');
});
guard('TRD-07', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3, ['palace']);
  c.production = 'pyramids';
  c.shieldCat = 'wonder';
  const car = g.spawnUnit(p, 'caravan', 5, 5);
  g.helpWonder(car);
  rec('TRD-07', c.shields === UNIT_TYPES.find((u) => u.id === 'caravan')!.cost, `+${c.shields} shields (Caravan cost ${UNIT_TYPES.find((u) => u.id === 'caravan')!.cost}; Civ II 50)`);
});
guard('TRD-08', () => {
  const { g, p } = board();
  const a = city(g, p, 2, 2, 5, ['palace']);
  const dests = [city(g, p, 10, 2, 3), city(g, p, 14, 6, 3), city(g, p, 10, 10, 3), city(g, p, 18, 12, 8)];
  let opened = 0;
  for (const d of dests) {
    const car = g.spawnUnit(p, 'caravan', 2, 2);
    car.x = d.x;
    car.y = d.y;
    if (/Trade route/.test(g.establishTradeRoute(car))) opened++;
  }
  rec('TRD-08', a.tradeRoutes.some((r) => r.toCityId === dests[3]!.id), `opened ${opened}/4; 4th (largest) replaces weakest: ${a.tradeRoutes.some((r) => r.toCityId === dests[3]!.id)}`);
});
guard('TRD-10', () => {
  const { g, p, e } = board();
  declareWar(g.civs[p]!, g.civs[e]!);
  const a = city(g, e, 2, 2, 5, []);
  const b = city(g, p, 14, 10, 5, ['palace']);
  b.tradeRoutes.push({ fromCityId: b.id, toCityId: a.id, establishedTurn: 0 });
  const u = g.spawnUnit(p, 'warrior', 3, 2);
  g.captureCity(a, u);
  g.endTurn();
  rec('TRD-10', !b.tradeRoutes.some((r) => r.toCityId === a.id), `partner route to captured city survives: ${b.tradeRoutes.some((r) => r.toCityId === a.id)}`);
});

// ---------------------------------------------------------------------------
// POL
// ---------------------------------------------------------------------------
guard('POL-01', () => {
  const c = { size: 8, buildings: [] } as unknown as City;
  const civ = { techs: ['industrialization', 'automobile'] } as unknown as CivState;
  const lo = cityPollution(c, 15, civ).total;
  const hi = cityPollution(c, 40, civ).total;
  rec('POL-01', lo < hi && hi > 0, `pollution % at 15 shields ${lo}, at 40 shields ${hi}`);
  const mt = cityPollution({ size: 8, buildings: ['mass_transit'] } as unknown as City, 15, civ).total;
  const rc = cityPollution({ size: 8, buildings: ['recycling'] } as unknown as City, 40, civ).industry;
  const fac = (b: string[]) => cityPollution({ size: 8, buildings: ['factory', ...b] } as unknown as City, 40, civ).industry;
  const plants = BUILDINGS.some((b) => b.id === 'hydro_plant') && BUILDINGS.some((b) => b.id === 'nuclear_plant') && BUILDINGS.some((b) => b.id === 'solar_plant');
  rec('POL-02', mt < lo && plants && fac(['hydro_plant']) < fac([]) && fac(['solar_plant']) === 0,
    `Mass Transit ${lo}% -> ${mt}%; industry ${fac([])} / hydro ${fac(['hydro_plant'])} / solar ${fac(['solar_plant'])}`);
  rec('POL-10', rc < cityPollution(c, 40, civ).industry && mt < lo, `Recycling industry ${cityPollution(c, 40, civ).industry} -> ${rc}`);
});
guard('POL-04', () => {
  const { g } = board();
  let n = 0;
  for (const row of g.map.tiles) for (const t of row) if (t.terrain !== 'ocean' && n++ % 3 === 0) t.pollution = true;
  const st = { pressure: 0, events: 0 };
  const rng = new RNG(5);
  const msgs: string[] = [];
  for (let i = 0; i < 200 && st.events === 0; i++) msgs.push(...tickGlobalWarming(g.map, rng, st));
  rec('POL-04', st.events > 0 && msgs.some((m) => /Global warming!/.test(m)), msgs.find((m) => /Global warming!/.test(m)) ?? 'no event');
});
guard('POL-07', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 3, ['palace']);
  const s0 = computeCivScore(civ, g.cities);
  g.map.tiles[5]![6]!.pollution = true;
  g.map.tiles[6]![6]!.pollution = true;
  const s1 = computeCivScore(civ, g.cities);
  rec('POL-07', s1 < s0, `score ${s0} -> ${s1} with 2 polluted tiles`);
  void c;
});
guard('POL-08', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 20, ['palace', 'factory']);
  civ.techs.push('industrialization', 'automobile', 'mass_production', 'plastics');
  let hit = false;
  for (let i = 0; i < 40 && !hit; i++) {
    g.cityShieldsThisTurn.set(c.id, 80);
    g.processCivEconomy(civ);
    hit = /Pollution near/.test(logs(g));
  }
  rec('POL-08', hit, 'Pollution near <city> notice');
});

guard('POL-09', () => {
  // Fallout (nukes) counts in the climate check exactly like pollution; the HUD sun gauge shows it.
  const { g } = board();
  const land = g.map.tiles.flat().filter((t) => t.terrain !== 'ocean');
  const st = { pressure: 0, events: 0 };
  for (const t of land.slice(0, Math.ceil(land.length * 0.2))) (t as { fallout?: boolean }).fallout = true;
  tickGlobalWarming(g.map, new RNG(3), st, 0);
  rec('POL-09', st.pressure > 0 && warmingRisk(g.map, st) > 0, `fallout on 20% of land: warming pressure ${st.pressure}, gauge ${warmingRisk(g.map, st).toFixed(2)}; nuclear winter: nukes.ts tickNuclearWinter`);
});

// ---------------------------------------------------------------------------
// Build 1 additions: rows the audit left to manual review
// ---------------------------------------------------------------------------
guard('GOV-12', () => {
  const titles = GOVERNMENTS.map((x) => `${x.name}=${x.rulerTitle}`).join(', ');
  const civ = { government: 'monarchy', anarchyTurns: 0 } as CivState;
  rec('GOV-12', GOVERNMENTS.every((x) => !!x.rulerTitle) && ANARCHY.rulerTitle === 'Mr.' && celebrationName(civ) === 'We Love the King Day', titles);
});
guard('HAP-18', () => {
  const { g, p } = board();
  g.civs[p]!.techs = g.civs[p]!.techs.filter((t) => t !== 'railroad'); // Sky Gardens obsolete with Railroad
  const c = city(g, p, 5, 5, 8, ['palace', 'temple', 'hanging_gardens', 'cure']);
  const rows = g.cityMoodBreakdown(c).steps.map((x) => x.label).join(' | ');
  rec('HAP-18', /Sky Gardens/.test(rows) && /Panacea/.test(rows), rows);
});
guard('TRD-06', () => {
  const { g, p, e } = board();
  const a = city(g, p, 2, 2, 5, ['palace']);
  const b = city(g, e, 6, 2, 5);
  const car = g.spawnUnit(p, 'caravan', 2, 2);
  car.x = b.x;
  car.y = b.y;
  const o = g.caravanOptions(car);
  const gold0 = g.civs[p]!.gold;
  const msg = g.enterMarketplace(car);
  rec('TRD-06', o.market.ok && g.civs[p]!.gold > gold0 && !g.units.includes(car) && a.tradeRoutes.length === 0, msg);
});
guard('TRD-09', () => {
  const src = readFileSync(new URL('../../src/game/advisors.ts', import.meta.url), 'utf8');
  rec('TRD-09', /Supply and demand/.test(src), 'Trade Advisor lists supply and demand');
});
guard('CITY-27', () => {
  const { g, p, e } = board();
  const victim = g.civs[e]!;
  victim.gold = 100;
  declareWar(g.civs[p]!, victim);
  const cap = g.cities.find((c) => c.civId === e)!;
  for (const [x, y] of [[4, 14], [8, 14], [12, 12], [16, 10], [4, 10], [8, 10]]) city(g, e, x!, y!, 2);
  city(g, p, 17, 2, 1, ['palace']);
  const u = g.spawnUnit(BARBARIAN_CIV_ID, 'warrior', cap.x + 1, cap.y);
  let split: number | null = null;
  for (let i = 0; i < 20 && split === null; i++) {
    // Probe the rule directly (50% chance per capital loss).
    split = g.maybeCivilWar(e, BARBARIAN_CIV_ID);
  }
  void u;
  rec('CITY-27', split !== null && g.cities.some((c) => c.civId === split) && g.civs[split!]!.atWar.includes(e), `new civ ${split}`);
});
guard('CITY-30', () => {
  const { g, p, e } = board();
  const c = city(g, e, 10, 10, 5);
  const att = g.spawnUnit(p, 'warrior', 11, 10);
  g.cityLosesDefender(c, att);
  const walled = city(g, e, 14, 10, 5, ['walls']);
  g.cityLosesDefender(walled, att);
  rec('CITY-30', c.size === 4 && walled.size === 5, `unwalled 5 -> ${c.size}; walled 5 -> ${walled.size}`);
});
guard('POL-06', () => {
  const { g } = board();
  let n = 0;
  for (const row of g.map.tiles) for (const t of row) if (n++ % 4 === 0) t.pollution = true;
  const a = { pressure: 0, events: 0 };
  const b = { pressure: 0, events: 0 };
  tickGlobalWarming(g.map, new RNG(1), a, 0);
  tickGlobalWarming(g.map, new RNG(1), b, 10);
  rec('POL-06', b.pressure < a.pressure, `pressure without solar ${a.pressure}, with 10 Solar Plants ${b.pressure}`);
});
guard('SCI-07', () => {
  rec('SCI-07', TECHS.every((t) => !!t.category), `${TECHS.filter((t) => t.category).length}/${TECHS.length} advances categorised`);
});
guard('SCI-14', () => {
  const src = readFileSync(new URL('../../src/game/ai.ts', import.meta.url), 'utf8');
  rec('SCI-14', TECHS.every((t) => typeof t.aiValue === 'number') && /aiValue/.test(src) && /civMod/.test(src), 'AI research weighs ai_value and civ_mod by personality');
});

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
const ordered = [...results.values()].sort((a, b) => {
  const [pa, na] = a.id.split('-');
  const [pb, nb] = b.id.split('-');
  return pa === pb ? Number(na) - Number(nb) : pa!.localeCompare(pb!);
});
if (process.argv.includes('--json')) {
  console.log(JSON.stringify(ordered, null, 1));
} else {
  for (const r of ordered) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id}${r.detail ? `  (${r.detail})` : ''}`);
  const fails = ordered.filter((r) => !r.pass).length;
  console.log(`\nA1: ${ordered.length} checks, ${ordered.length - fails} pass, ${fails} fail (FAIL = spec gap, see docs/spec/audit/A1.md)`);
}
if (process.env.STRICT && ordered.some((r) => !r.pass)) process.exit(1);
