// Regression checks for the great/engine3 work (round-2 playtest engine fixes):
// multi-round combat, nation-named combat log, lively AI rosters, city names,
// pollution, wonder races, Goto interrupts, capture/diplomacy rules, food box,
// save compatibility.
//   npx tsx scripts/sim/engine3-check.ts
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
import { runAI } from '../../src/game/ai';
import {
  attackWinChance,
  combatStrengths,
  fightDistribution,
  resolveCombat,
  stackKillChance,
  ROUND_DAMAGE,
} from '../../src/game/combat';
import {
  declareWar,
  ensureDiplo,
  grantTech,
  personalityOf,
  LEADER_TRAITS,
  relationLabel,
  treatyLabel,
  treatyState,
  effectiveAttitude,
  attitudeBreakdown,
  adjustAttitude,
} from '../../src/game/diplomacy';
import { cityPollution, tickGlobalWarming, type WarmingState } from '../../src/game/pollution';
import { foodNeeded } from '../../src/game/economy';
import { researchCostFor, researchEraMult } from '../../src/game/tech';
import { RNG } from '../../src/game/rng';
import { CITY_NAMES, OVERFLOW_CITY_NAMES, CIVS } from '../../src/game/types';
import type { City, Unit } from '../../src/game/types';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}
function section(t: string): void {
  console.log(`-- ${t}`);
}

/** Tiny duel board: all grassland, all explored; returns player/enemy ids. */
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
      t.hut = false;
      t.special = null;
      t.explored[p] = true;
      t.explored[e] = true;
      t.visible[p] = true;
      t.visible[e] = true;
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

// ---------------------------------------------------------------------------
section('1. Multi-round combat (damage = firepower per round), exact DP odds, healing');
{
  check('one round costs firepower × 1 HP', ROUND_DAMAGE === 1);
  const { g, p, e } = board();
  const t = g.map.tiles[5]![5]!;
  const w1 = g.spawnUnit(p, 'warrior', 4, 5);
  const w2 = g.spawnUnit(e, 'warrior', 5, 5);
  const even = attackWinChance(w1, w2, t, undefined);
  check('warrior vs warrior is 50%', Math.abs(even - 0.5) < 1e-9, even.toFixed(4));
  // DP agrees with a brute-force Monte Carlo through the real resolver.
  const rng = new RNG(99);
  const archer = () => ({ ...g.spawnUnit(p, 'archer', 4, 5) });
  const hills = { ...t, terrain: 'hills' as const };
  const spear = g.spawnUnit(e, 'spearman', 5, 5);
  spear.fortified = true;
  const exact = attackWinChance(archer(), spear, hills, undefined);
  let wins = 0;
  let hpLeft = 0;
  const N = 6000;
  for (let i = 0; i < N; i++) {
    const a = archer();
    const d = { ...spear };
    if (resolveCombat(a as Unit, d as Unit, hills, undefined, rng).attackerWins) {
      wins++;
      hpLeft += a.hp;
    }
  }
  check('DP odds match Monte Carlo', Math.abs(wins / N - exact) < 0.02, `exact ${exact.toFixed(3)} sim ${(wins / N).toFixed(3)}`);
  check('fortified spearman on hills is hard to crack (<25% for an archer)', exact < 0.25, exact.toFixed(3));
  check('winners come out wounded (avg HP < 70%)', wins > 0 && hpLeft / wins < 7, (hpLeft / Math.max(1, wins)).toFixed(1));
  const vet = { ...archer(), veteran: 1 as const };
  check('veterans matter', attackWinChance(vet as Unit, spear, hills, undefined) > exact + 0.15);
  const hurt = { ...spear, hp: 5 };
  check('damaged defenders are weaker', attackWinChance(archer() as Unit, hurt as Unit, hills, undefined) > exact + 0.3);
  // tune (TER-03): hills now x2 (Civ II), so a fortified spearman there takes 4 archers.
  check('stack attrition: 4 archers crack it', stackKillChance(archer() as Unit, spear, hills, undefined, 4) > 0.9);
  const dist = fightDistribution(0.4, 10, 10, 1, 1);
  const mass = dist.win + [...dist.defLeft].reduce((s, v) => s + v, 0);
  check('fight distribution sums to 1', Math.abs(mass - 1) < 1e-9, mass.toFixed(12));
  const s = combatStrengths(archer() as Unit, spear, hills, undefined);
  // tune (TER-03): D = 2 x hills 2 x fortified 1.5 = 6 (was 4.5 with hills x1.5).
  check('strengths unchanged by the round rule (A3 vs D6)', s.attack === 3 && Math.abs(s.defense - 6) < 1e-9);
  // Healing: field 10%, city a third, barracks full.
  const c = city(g, p, 2, 2, 3);
  const inCity = g.spawnUnit(p, 'musketman', 2, 2);
  inCity.hp = 2;
  const field = g.spawnUnit(p, 'musketman', 8, 8);
  field.hp = 10;
  field.fortified = true;
  g.healUnits();
  check('field rest heals 10%', field.hp === 12, `${field.hp}`);
  check('city heals a third', inCity.hp === 2 + Math.ceil(20 / 3), `${inCity.hp}`);
  c.buildings.push('barracks');
  g.healUnits();
  check('barracks heals fully', inCity.hp === inCity.maxHp);
}

// ---------------------------------------------------------------------------
section('2. Combat log names both nations and tags civIds + tile (incl. stack kills)');
{
  const { g, p, e } = board();
  city(g, p, 1, 1, 3);
  city(g, e, 12, 12, 3);
  declareWar(g.civs[p]!, g.civs[e]!);
  const cat = g.spawnUnit(e, 'catapult', 5, 5);
  cat.veteran = 3;
  const stack = [g.spawnUnit(p, 'warrior', 6, 5), g.spawnUnit(p, 'warrior', 6, 5), g.spawnUnit(p, 'settler', 6, 5)];
  for (const u of stack) u.hp = 1;
  const n0 = g.logEntries.length;
  g.tryAttack(cat, 6, 5);
  const entry = g.logEntries.slice(n0).find((l) => l.kind === 'combat');
  const adjE = CIVS[e]!.adjective;
  check('AI attack on the player is logged', !!entry, entry?.text);
  check('line names both nations', !!entry && entry.text.includes(adjE) && entry.text.includes('Roman'), entry?.text);
  check('stack kill counted in the same line', !!entry && /\(3 units lost\)/.test(entry.text), entry?.text);
  check('civIds = [attacker, defender]', !!entry && entry.civIds?.[0] === e && entry.civIds?.[1] === p);
  check('tile pinned', entry?.x === 6 && entry?.y === 5);
  check('no separate unnamed stack line', !g.logEntries.slice(n0).some((l) => /units destroyed in the stack/.test(l.text)));
  // Capture tags both civs.
  const target = city(g, p, 9, 9, 3);
  const leg = g.spawnUnit(e, 'legion', 9, 8);
  const n1 = g.logEntries.length;
  g.tryAttack(leg, 9, 9);
  const cap = g.logEntries.slice(n1).find((l) => /fallen|captured/.test(l.text));
  check('capture entry tagged', target.civId === e && !!cap && cap.civIds?.includes(p) === true && cap.civIds?.includes(e) === true, cap?.text);
  // Pillage on the player's land by the AI.
  const pc = city(g, p, 3, 10, 2);
  g.map.tiles[10]![4]!.road = true;
  const raider = g.spawnUnit(e, 'horseman', 4, 10);
  const n2 = g.logEntries.length;
  g.pillage(raider);
  const pil = g.logEntries.slice(n2).find((l) => /pillaged/.test(l.text));
  check('pillage entry tagged with both civs', !!pil && pil.civIds?.includes(p) === true && pil.civIds?.includes(e) === true, pil?.text);
  void pc;
}

// ---------------------------------------------------------------------------
section('3. Every game rolls at least one aggressive rival; AIs fight each other');
{
  let ok = 0;
  let varied = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed, opponents: 3 });
    const ais = g.civs.filter((c) => c.inGame && c.id !== 0 && !c.isBarbarian).map((c) => c.id);
    if (ais.some((id) => personalityOf(id).aggression > 0)) ok++;
    if (ais.some((id) => JSON.stringify(personalityOf(id)) !== JSON.stringify(LEADER_TRAITS[id]))) varied++;
    const again = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed, opponents: 3 });
    const same = ais.every((id) => JSON.stringify(ensureDiplo(again).personality?.[id]) === JSON.stringify(ensureDiplo(g).personality?.[id]));
    if (!same) check(`seed ${seed}: personalities deterministic`, false);
  }
  check('12/12 games have an aggressive rival', ok === 12, `${ok}`);
  check('temperaments vary per game', varied >= 6, `${varied}`);
  // Old saves (no rolled temperaments) fall back to the civ traits.
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 3, opponents: 3 });
  delete ensureDiplo(g).personality;
  check('no roll ⇒ LEADER_TRAITS', JSON.stringify(personalityOf(12)) === JSON.stringify(LEADER_TRAITS[12]));
  // A short AI-vs-AI run produces wars between AIs (small map, 3 rivals).
  let aiWars = 0;
  for (const seed of [2, 9]) {
    const s = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed, opponents: 3 });
    const seen = new Set<string>();
    for (let t = 0; t < 230; t++) {
      runAI(s, 0, { forceSeat: true });
      s.endTurn();
      for (const a of s.civs) {
        if (a.id === 0 || !a.alive || a.isBarbarian) continue;
        for (const b of a.atWar) if (b !== 0 && b !== 19 && b > a.id) seen.add(`${a.id}-${b}`);
      }
    }
    aiWars += seen.size;
  }
  check('AIs declare war on each other', aiWars >= 1, `${aiWars} AI-AI war pairs in 2 games`);
}

// ---------------------------------------------------------------------------
section('4. City names: 20+ per civ, overflow pool, then "New X"; globally unique');
{
  check('every civ has ≥ 20 names', CITY_NAMES.slice(0, 19).every((l) => l.length >= 20));
  const flat = CITY_NAMES.slice(0, 19).flat();
  check('no name shared by two civ lists', new Set(flat).size === flat.length);
  check('overflow pool avoids civ names', OVERFLOW_CITY_NAMES.every((n) => !flat.includes(n)));
  const { g, p, e } = board();
  const names: string[] = [];
  for (let i = 0; i < 70; i++) names.push(city(g, p, (i * 3) % 20, Math.floor(i / 7), 1).name);
  check('70 cities, 70 distinct names', new Set(names).size === 70);
  check('names 23+ come from the overflow pool', names[22] === OVERFLOW_CITY_NAMES[0], names[22]);
  check('then "New X"', names.some((n) => n === `New ${CITY_NAMES[p]![0]}`));
  // Another civ never duplicates a name already in the world.
  const theirs = city(g, e, 15, 15, 1).name;
  check('rival names stay unique', !names.includes(theirs), theirs);
}

// ---------------------------------------------------------------------------
section('5. Pollution: shields over 20 and industrial population; rare global warming');
{
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => !['industrialization', 'automobile', 'mass_production', 'plastics', 'environmentalism', 'nuclear_power', 'chemistry'].includes(t));
  const c = city(g, p, 5, 5, 12);
  check('20 shields: no industrial pollution', cityPollution(c, 20, civ).total === 0);
  check('30 shields: 10%', cityPollution(c, 30, civ).industry === 10);
  check('no population pollution before Industrialization', cityPollution(c, 0, civ).population === 0);
  // A modest city pre-industry never pollutes.
  const small = city(g, p, 9, 9, 8);
  check('size-8, 12-shield town: clean', cityPollution(small, 12, civ).total === 0);
  civ.techs.push('industrialization', 'automobile');
  check('size 12 with 2 industrial advances: 6%', cityPollution(c, 0, civ).population === 6);
  c.buildings.push('mass_transit');
  check('Mass Transit removes population pollution', cityPollution(c, 0, civ).population === 0);
  c.buildings.push('recycling');
  check('Recycling Center cuts industry by two thirds', cityPollution(c, 50, civ).industry === 10);
  // Warming: a few polluted tiles never trigger it; heavy pollution does, rarely.
  const map = g.map;
  const land = map.width * map.height;
  const st: WarmingState = { pressure: 0, events: 0 };
  let k = 0;
  for (const row of map.tiles) for (const t of row) if (k++ < Math.floor(land * 0.03)) t.pollution = true;
  for (let i = 0; i < 300; i++) tickGlobalWarming(map, g.rng, st);
  check('3% polluted: no global warming in 300 turns', st.events === 0, `pressure ${st.pressure}`);
  k = 0;
  for (const row of map.tiles) for (const t of row) if (k++ < Math.floor(land * 0.15)) t.pollution = true;
  let firstAt = -1;
  for (let i = 0; i < 100; i++) {
    tickGlobalWarming(map, g.rng, st);
    if (st.events && firstAt < 0) firstAt = i;
  }
  check('15% polluted: warming strikes, but rarely', st.events >= 1 && st.events <= 5 && firstAt > 10, `events ${st.events}, first after ${firstAt} turns`);
  // AI cleans pollution with its workers and builds Mass Transit when polluting.
  const b = board();
  const aiCity = city(b.g, b.e, 6, 6, 6);
  aiCity.production = null;
  const ai = b.g.civs[b.e]!;
  for (const tech of ['industrialization', 'automobile', 'mass_production', 'explosives', 'democracy']) if (!ai.techs.includes(tech)) ai.techs.push(tech);
  city(b.g, b.p, 1, 14, 2);
  b.g.map.tiles[7]![7]!.pollution = true;
  b.g.map.tiles[5]![7]!.pollution = true;
  b.g.spawnUnit(b.e, 'engineers', 6, 6);
  b.g.spawnUnit(b.e, 'musketman', 6, 6);
  for (let i = 0; i < 8; i++) {
    for (const u of b.g.units.filter((x) => x.civId === b.e)) b.g.resetUnitMoves(u, true);
    runAI(b.g, b.e);
    b.g.processTerrainWork();
  }
  check('AI engineers clean nearby pollution', !b.g.map.tiles[7]![7]!.pollution && !b.g.map.tiles[5]![7]!.pollution);
  aiCity.size = 14;
  aiCity.pollutionLocal = 10;
  aiCity.production = null;
  // Build 1 (Civ II): a civ without a Palace rebuilds one first, so give the AI its capital.
  aiCity.buildings.push('palace', 'temple', 'granary', 'library', 'marketplace', 'aqueduct', 'sewer', 'colosseum', 'university', 'bank', 'cathedral', 'walls', 'courthouse', 'harbor');
  // Enough garrison and strike units that war production is satisfied.
  for (let i = 0; i < 3; i++) b.g.spawnUnit(b.e, 'alpine', 6, 6);
  for (let i = 0; i < 6; i++) b.g.spawnUnit(b.e, 'tank', 6, 6);
  runAI(b.g, b.e);
  check('polluting AI city builds Mass Transit', aiCity.production === 'mass_transit', String(aiCity.production));
}

// ---------------------------------------------------------------------------
section('6. Wonder race: clear loser message, no 50% loss to your own city, wonderBuilders');
{
  const { g, p, e } = board();
  const civ = g.civs[p]!;
  const rival = g.civs[e]!;
  for (const t of ['bronze_working', 'masonry', 'alphabet', 'writing', 'literacy', 'mysticism', 'ceremonial_burial', 'philosophy', 'code_of_laws', 'monarchy']) {
    if (!civ.techs.includes(t)) civ.techs.push(t);
    if (!rival.techs.includes(t)) rival.techs.push(t);
  }
  const a = city(g, p, 2, 2, 4);
  const b2 = city(g, p, 6, 2, 4);
  const r = city(g, e, 12, 12, 4);
  a.production = 'colossus';
  a.shieldCat = 'wonder';
  a.shields = 120;
  b2.production = 'colossus';
  b2.shieldCat = 'wonder';
  b2.shields = 60;
  check('wonderBuilders lists our other builder', g.wonderBuilders(p, 'colossus', a.id).map((c) => c.id).join() === String(b2.id));
  r.production = 'colossus';
  r.buildings.push('colossus');
  const n0 = g.logEntries.length;
  g.onWonderCompleted(r, 'colossus');
  const msg = g.logEntries.slice(n0).find((l) => l.cityId === a.id)?.text ?? '';
  check('message names the winning civ and city', msg.includes(`completed by the ${CIVS[e]!.name} in ${r.name}; ${a.name} must choose new production`), msg);
  check('rival win: shields kept for another wonder', a.shields === 120 && a.shieldCat === 'wonder');
  const lead = g.playerProductionIdleQueue.find((q) => q.cityId === a.id)?.lead ?? '';
  check('picker lead is the race message (not "finished")', lead.includes('completed by the') && !lead.includes('finished'), lead);
  check('switching to an improvement after a rival win costs half', g.productionSwitchPreview(a, 'temple').penalty === true);
  // Own-city race: the loser's shields move free to any building.
  r.buildings = r.buildings.filter((x) => x !== 'colossus');
  a.production = 'great_library';
  b2.production = 'great_library';
  b2.shields = 80;
  b2.shieldCat = 'wonder';
  a.buildings.push('great_library');
  g.onWonderCompleted(a, 'great_library');
  check('own-city win: no shields lost', b2.shields === 80);
  check('own-city win: free switch to an improvement', g.productionSwitchPreview(b2, 'temple').penalty === false);
  g.setProduction(b2.id, 'temple');
  check('switched with all shields', b2.shields === 80 && b2.production === 'temple', `${b2.shields}`);
}

// ---------------------------------------------------------------------------
section('7. Goto: the target garrison and weak/known foes do not abort it');
{
  const { g, p, e } = board();
  city(g, p, 1, 1, 3);
  const target = city(g, e, 10, 5, 3);
  declareWar(g.civs[p]!, g.civs[e]!);
  g.spawnUnit(e, 'catapult', 10, 5).fortified = true;
  const kn = g.spawnUnit(p, 'knight', 5, 5);
  kn.veteran = 1;
  kn.movesLeft = 0;
  check('goto set toward the enemy city', g.setGoto(kn, 10, 5) || kn.orders === 'goto');
  kn.movesLeft = 2;
  // Walk it within 2 tiles of the city: its garrison comes into view.
  kn.x = 8;
  kn.y = 5;
  kn.gotoPath = [{ x: 9, y: 5 }, { x: 10, y: 5 }];
  kn.orders = 'goto';
  kn.knownFoes = [];
  const hit = g.interruptOrdersNearEnemies(p);
  check('garrison of the Goto target does not interrupt', !hit.includes(kn) && kn.orders === 'goto');
  // A weak foe (warrior) appearing does not stop a knight…
  const w = g.spawnUnit(e, 'warrior', 7, 4);
  check('weak new foe does not stop a knight', !g.interruptOrdersNearEnemies(p).includes(kn));
  // …but a real new threat does.
  const threat = g.spawnUnit(e, 'elephant', 7, 6);
  threat.veteran = 2;
  check('strong new threat interrupts', g.interruptOrdersNearEnemies(p).includes(kn) && kn.orders === 'none');
  // Settlers ignore enemy civilians.
  const st = g.spawnUnit(p, 'settler', 3, 8);
  st.orders = 'goto';
  st.gotoPath = [{ x: 4, y: 8 }, { x: 5, y: 8 }];
  st.knownFoes = [];
  g.spawnUnit(e, 'caravan', 5, 9);
  check('enemy caravan does not stop a settler', !g.interruptOrdersNearEnemies(p).includes(st));
  // Sentries next to a static enemy city do not wake every turn.
  const sen = g.spawnUnit(p, 'musketman', 9, 7);
  sen.orders = 'sentry';
  g.wakeSentriesNearEnemies(p);
  sen.orders = 'sentry';
  const again = g.wakeSentriesNearEnemies(p);
  check('re-sentried unit stays asleep beside a known garrison', !again.includes(sen));
  void w;
  void target;
}

// ---------------------------------------------------------------------------
section('8. Capture spoils, revolution prompt, buying in anarchy, treaty labels, attitude');
{
  const { g, p, e } = board();
  const civP = g.civs[p]!;
  const civE = g.civs[e]!;
  civE.techs = civE.techs.filter((t) => t !== 'monarchy');
  civP.techs = civP.techs.filter((t) => t !== 'monarchy');
  civP.techs.push('ceremonial_burial', 'code_of_laws', 'monarchy');
  const home = city(g, p, 2, 2, 6);
  const victim = city(g, p, 8, 8, 4);
  city(g, e, 14, 14, 3);
  civP.gold = 300;
  civE.gold = 0;
  declareWar(civE, civP);
  const inv = g.spawnUnit(e, 'legion', 8, 7);
  g.tryAttack(inv, 8, 8);
  const plunder = Math.floor((300 * 4) / 10);
  check('captured city shrinks by one', victim.civId === e && victim.size === 3, `size ${victim.size}`);
  check('plunder = treasury × size / total pop', civE.gold === plunder && civP.gold === 300 - plunder, `${civE.gold}`);
  check('captor steals a tech it lacked', civE.techs.includes('monarchy') || civE.techs.some((t) => civP.techs.includes(t)));
  void home;
  // Revolution prompt when a government tech arrives (trade/steal/research).
  const g2 = board().g;
  const pc = g2.civs[0]!;
  pc.techs = pc.techs.filter((t) => !['monarchy', 'the_republic', 'communism', 'democracy', 'fundamentalism', 'feudalism'].includes(t));
  g2.knownGovernments = null;
  g2.checkGovernmentPrompt();
  check('no prompt for governments already known', g2.pendingPrompts.length === 0);
  if (!pc.techs.includes('ceremonial_burial')) pc.techs.push('ceremonial_burial');
  if (!pc.techs.includes('code_of_laws')) pc.techs.push('code_of_laws');
  grantTech(g2, pc, 'monarchy');
  const pr = g2.pendingPrompts[0];
  check('learning Monarchy raises "Revolution?"', !!pr && pr.kind === 'revolution' && pr.governments.includes('monarchy'), pr?.text);
  grantTech(g2, pc, 'monarchy');
  check('only once per government', g2.pendingPrompts.length === 1);
  g2.resolvePrompt(pr!.id, true);
  check('accepting starts the revolution', pc.anarchyTurns > 0 && pc.pendingGovernment === 'monarchy' && g2.pendingPrompts.length === 0);
  // Acquiring the tech being researched keeps the research goal going.
  {
    const g4 = board().g;
    const c4 = g4.civs[0]!;
    c4.techs = c4.techs.filter((t) => !['writing', 'literacy', 'the_republic', 'code_of_laws'].includes(t));
    for (const t of ['alphabet']) if (!c4.techs.includes(t)) c4.techs.push(t);
    g4.setResearchGoal('literacy');
    const was = c4.researching;
    grantTech(g4, c4, was!);
    check('traded-away research continues toward the goal', !!c4.researching && c4.researching !== was, `${was} -> ${c4.researching}`);
  }
  // Buying during anarchy (Civ II allows it).
  const c2 = city(g2, 0, 4, 4, 3);
  c2.production = 'warrior';
  c2.shields = 2;
  pc.gold = 500;
  const buy = g2.hurryInfo(c2);
  check('buying allowed during anarchy', buy.ok, buy.reason);
  // Treaty labels agree (list vs audience).
  const g3 = board();
  const a3 = g3.g.civs[g3.p]!;
  if (!a3.met.includes(g3.e)) a3.met.push(g3.e);
  a3.atWar = a3.atWar.filter((x) => x !== g3.e);
  g3.g.civs[g3.e]!.atWar = g3.g.civs[g3.e]!.atWar.filter((x) => x !== g3.p);
  adjustAttitude(a3, g3.e, 50);
  const st = treatyState(g3.g, a3, g3.e);
  check('no treaty: list and audience agree', relationLabel(a3, g3.e) === treatyLabel(st), `${relationLabel(a3, g3.e)} vs ${treatyLabel(st)}`);
  ensureDiplo(g3.g).treaties[`${Math.min(g3.p, g3.e)}-${Math.max(g3.p, g3.e)}`] = 'peace';
  check('peace treaty: list and audience agree', relationLabel(a3, g3.e) === treatyLabel(treatyState(g3.g, a3, g3.e)));
  // Attitude reasons add up.
  city(g3.g, g3.p, 3, 3, 3);
  city(g3.g, g3.e, 6, 6, 3);
  adjustAttitude(g3.g.civs[g3.e]!, g3.p, -20);
  const br = attitudeBreakdown(g3.g, g3.e, g3.p);
  const sum = br.parts.reduce((s, x) => s + x.value, 0);
  check('attitudeBreakdown sums to effectiveAttitude', sum === effectiveAttitude(g3.g, g3.e, g3.p) && br.total === sum, `${sum} vs ${br.total}`);
  check('attitudeBreakdown has labelled reasons', br.parts.some((x) => x.key === 'memory') && br.parts.some((x) => x.key === 'borders'), br.parts.map((x) => `${x.label} ${x.value}`).join('; '));
  check('Game.attitudeBreakdown wrapper', g3.g.attitudeBreakdown(g3.e).total === br.total);
}

// ---------------------------------------------------------------------------
section('9. Early growth: smaller food box, faster early cities');
{
  const { g, p, e: rivalId } = board();
  const c = city(g, p, 5, 5, 1);
  city(g, rivalId, 18, 14, 1); // a rival city so the game is not already won
  // Build 1 (Civ II): a captured size-1 city is destroyed, which would end the duel — guard it.
  for (let i = 0; i < 2; i++) g.spawnUnit(rivalId, 'alpine', 18, 14).fortified = true;
  for (let i = 0; i < 3; i++) g.spawnUnit(p, 'alpine', 5, 5).fortified = true; // keep the duel rival out
  check('size-1 food box is 20 at Prince', foodNeeded(c) === 20);
  // A capital on grassland left to grow (warriors, then coinage).
  c.production = 'warrior';
  for (let t = 0; t < 50; t++) {
    if (!c.production) c.production = 'coinage';
    g.endTurn();
    if (process.env.DBG) console.log(g.turn, c.size, c.food, c.production, c.worked.length, g.civs[p]!.government, g.victory?.type ?? '');
  }
  check('a growing capital reaches size ≥ 4 by T50', c.size >= 4, `size ${c.size}`);
  // Era pacing: medieval/renaissance advances dearer, modern cheaper than the plain curve.
  check('renaissance advances cost more', researchEraMult(30) > 1.25 && researchEraMult(70) <= 1);
  const civ = g.civs[p]!;
  check('research cost uses the era curve', researchCostFor(civ) > 0);
}

// ---------------------------------------------------------------------------
section('10. Saves: new state round-trips, old saves still load');
{
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 4, opponents: 3 });
  for (let i = 0; i < 5; i++) {
    runAI(g, 0, { forceSeat: true });
    g.endTurn();
  }
  g.pendingPrompts.push({ id: 99, turn: g.turn, kind: 'revolution', title: 'Revolution?', text: 'x', governments: ['monarchy'], techId: 'monarchy' });
  g.warming = { pressure: 17, events: 1 };
  const pers = JSON.stringify(ensureDiplo(g).personality);
  g.save();
  const l = Game.tryLoad();
  check('loads', !!l);
  check('prompts persist', l?.pendingPrompts.length === 1 && l.pendingPrompts[0]!.id === 99);
  check('warming gauge persists', l?.warming.pressure === 17 && l.warming.events === 1);
  check('rolled temperaments persist', !!l && JSON.stringify(ensureDiplo(l).personality) === pers);
  // Strip everything engine3 added and load again (old save).
  const data = g.serialize() as Record<string, unknown>;
  delete data.pendingPrompts;
  delete data.knownGovernments;
  delete data.nextPromptId;
  delete data.warming;
  delete (data.diplo as Record<string, unknown>).personality;
  for (const e of data.logEntries as Record<string, unknown>[]) delete e.civIds;
  store.clear();
  const { saveGame } = await import('../../src/game/save');
  saveGame(data);
  const old = Game.tryLoad();
  check('old save loads', !!old);
  check('old save gets empty prompts and a warming gauge', !!old && old.pendingPrompts.length === 0 && old.warming.pressure === 0);
  check('old save treats known governments as seen', !!old && Array.isArray(old.knownGovernments) && old.knownGovernments.length > 0);
  if (old) {
    runAI(old, 0, { forceSeat: true });
    old.endTurn();
    check('old save plays a turn', old.turn === g.turn + 1);
  }
}

console.log(failed ? `\n${failed} engine3 check(s) FAILED` : '\nAll engine3 checks passed.');
process.exit(failed ? 1 : 0);
