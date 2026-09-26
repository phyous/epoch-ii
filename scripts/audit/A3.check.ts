// Spec audit A3 (world & endgame): executable checks for BLD, WON, MAP, TER, TIMP,
// SPC, VIC, GEN, AI and DIP items of docs/spec/CIV2_SPEC.md.
//
//   npx tsx scripts/audit/A3.check.ts          # prints PASS/FAIL per spec ID, exits 0
//   STRICT=1 npx tsx scripts/audit/A3.check.ts # exits 1 if any check FAILs
//
// A FAIL means the game does not meet the spec's acceptance line (a gap recorded in
// docs/spec/audit/A3.md), not that this script is broken. Deterministic: every Game is
// seeded and nothing here calls Math.random.
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Game } from '../../src/game/game';
import {
  BUILDINGS,
  TECHS,
  TERRAIN_YIELD,
  SPECIALS,
  MAP_DIMS,
  customMapError,
  PLAYABLE_CIVS,
  CIVS,
  TERRAFORM,
  activeSpecial,
  applyTribeNames,
} from '../../src/game/types';
import type { City, Terrain, Tile } from '../../src/game/types';
import { calcCityYield, canGrow, foodKeptOnGrowth, scienceBonusPct, tileBaseYield } from '../../src/game/economy';
import { combatStrengths, RIVER_BONUS } from '../../src/game/combat';
import { createMap } from '../../src/game/map';
import { RNG } from '../../src/game/rng';
import { spaceshipReport, SPACE_CAPS } from '../../src/game/space';
import { computeCivScore, conquestBonus, civilizationRating, rulerTitle } from '../../src/game/victory';
import { aiConsiderPeace, aiContactHuman, meetingGreeting } from '../../src/game/aiDiplo';
import {
  declareWar,
  makeCeasefire,
  tickCeasefires,
  treatyState,
  giftGold,
  ensureAttitude,
  executeProposal,
  evaluateProposal,
  playerSneakAttack,
  reputationOf,
  formAlliance,
  ensureDiplo,
  pairKey,
  senateBlocksWar,
  patienceExhausted,
  troopsInTerritory,
  withdrawTroops,
  pendingEvents,
  invalidateDiploCache,
  meet,
  resolveDiploEvent,
  hasVendetta,
  effectiveAttitude,
  recordWarDeclaration as recordWarDeclarationFn,
} from '../../src/game/diplomacy';
import { DIFFICULTY_PROFILES } from '../../src/game/difficulty';
import { rulerTitle as govTitle, startRevolution, tickAnarchy } from '../../src/game/government';
import { spawnBarbarians } from '../../src/game/barbarians';
import { landmassLabel } from '../../src/game/wonders';
import { cityStyleOf } from '../../src/game/cityStyle';
import { exportWorld } from '../../src/game/premade';
import { tileAt } from '../../src/game/geo';
import { taxBonusPct, shieldBonusPct } from '../../src/game/economy';
import { cityPollution } from '../../src/game/pollution';
import { inciteCost } from '../../src/game/espionage';
import { sdiGuard, checkMeltdowns } from '../../src/game/nukes';
import { HILL_CITY_BONUS } from '../../src/game/combat';
import { saveGame } from '../../src/game/save';

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------
let pass = 0;
let fail = 0;
function check(id: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(16)} ${detail}`);
  if (ok) pass++;
  else fail++;
}
function section(t: string): void {
  console.log(`\n-- ${t}`);
}
function safe(id: string, fn: () => void): void {
  try {
    fn();
  } catch (err) {
    check(id, false, `threw: ${(err as Error).message}`);
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const spec = JSON.parse(fs.readFileSync(path.join(here, '../../docs/spec/civ2_spec.json'), 'utf8'));
const specItems: { id: string; civ2_name: string }[] = spec.items;
const idFor = (prefix: string, civ2: string) => specItems.find((i) => i.id.startsWith(prefix) && i.civ2_name === civ2)?.id ?? `${prefix}-?`;

const techName = (id?: string) => (id ? TECHS.find((t) => t.id === id)?.name ?? id : '-');
const bld = (id: string) => BUILDINGS.find((b) => b.id === id)!;

/**
 * Two-civ grassland board (Tiny Duel fixture wiped clean). p = 0, e = 1. Both civs start
 * with no advances; the rival keeps a far-corner capital at (1,14) unless `rival` is false
 * (so a turn can end without a conquest victory). Ocean from x=16 east.
 */
function board(seed = 7, rival = true): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed, scenario: 'tiny' });
  const p = 0;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  g.units = [];
  g.cities = [];
  // First city a civ founds gets the Palace again.
  g.cityNameIdx = g.cityNameIdx.map(() => 0);
  for (const row of g.map.tiles) {
    for (const t of row) {
      t.terrain = t.x >= 16 ? 'ocean' : 'grassland';
      t.river = false;
      t.riverMask = 0;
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
  for (const c of g.civs) {
    c.atWar = [];
    c.ceasefires = [];
    c.alliances = [];
    c.techs = [];
    c.researching = null;
  }
  g.config.barbarians = 'off';
  if (rival) {
    const rc = g.spawnCity(e, 1, 14, 1);
    rc.production = null;
  }
  g.civs[p]!.government = 'monarchy';
  g.civs[e]!.government = 'monarchy';
  g.civs[p]!.scienceRate = 5;
  g.civs[p]!.luxRate = 0;
  return { g, p, e };
}
function city(g: Game, civ: number, x: number, y: number, size: number): City {
  const c = g.spawnCity(civ, x, y, size);
  c.production = null;
  c.food = 0;
  c.shields = 0;
  return c;
}
function yieldOf(g: Game, c: City) {
  return calcCityYield(c, g.map, g.civs[c.civId]!, g.capitalDistance(c), g.cities);
}
/** Work exactly these offsets (dx,dy) and nothing else. */
function workOnly(c: City, offs: [number, number][]): void {
  c.worked = offs.map(([dx, dy]) => ({ dx, dy }));
  c.specialists = { entertainer: Math.max(0, c.size - offs.length), taxman: 0, scientist: 0 };
}
function mood(g: Game, c: City): { happy: number; content: number; unhappy: number } {
  g.refreshCityMood(c);
  return { happy: c.happy, content: c.content, unhappy: c.unhappy };
}

// ---------------------------------------------------------------------------
section('MAP: world generation, calendar, visibility');
// ---------------------------------------------------------------------------
safe('MAP-02', () => {
  // Round world (default): east edge → x=0. Flat World rule: the edge is hard.
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', rules: { flatWorld: false } });
  const p = 0;
  g.units = g.units.filter((o) => o.civId === p || (o.x > 2 && o.x < g.map.width - 3));
  const w = g.map.width;
  const u = g.spawnUnit(p, 'warrior', w - 1, 5);
  g.map.tiles[5]![w - 1]!.terrain = 'grassland';
  g.map.tiles[5]![0]!.terrain = 'grassland';
  g.map.tiles[5]![w - 2]!.terrain = 'grassland';
  g.tryMoveOrAttack(u, w, 5);
  const flat = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', rules: { flatWorld: true } });
  const fu = flat.spawnUnit(0, 'warrior', flat.map.width - 1, 5);
  flat.map.tiles[5]![flat.map.width - 1]!.terrain = 'grassland';
  flat.map.tiles[5]![0]!.terrain = 'grassland';
  flat.units = flat.units.filter((o) => o === fu || o.x > 2);
  flat.tryMoveOrAttack(fu, flat.map.width, 5);
  const fresh = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 3 });
  check(
    'MAP-02',
    u.x === 0 && u.y === 5 && !!g.map.wrap && fu.x === flat.map.width - 1 && !flat.map.wrap && !!fresh.map.wrap,
    `round world: warrior on x=${w - 1} ordered east ends at x=${u.x}; Flat World rule: stays at x=${fu.x}; new games wrap: ${!!fresh.map.wrap}`
  );
});
safe('MAP-04', () => {
  // build3: Epoch keeps its quick tiny..large maps and adds the Civ II presets
  // (classic_small/normal/large) plus a validated Custom size, so the check looks for
  // the Civ II areas instead of requiring Epoch's "small" to be 2,000 tiles.
  const area = (k: keyof typeof MAP_DIMS) => MAP_DIMS[k].w * MAP_DIMS[k].h;
  const presets = area('classic_small') === 2000 && area('classic_normal') === 4000 && area('classic_large') === 9000;
  const custom = !customMapError(50, 40) && !!customMapError(20, 20) && !!customMapError(120, 90) && !!customMapError(300, 30);
  const g = new Game({ mapSize: 'custom', customDims: { w: 40, h: 30 }, difficulty: 'prince', playerCivId: 0, seed: 5, opponents: 2 });
  const built = g.map.width === 40 && g.map.height === 30;
  const areas = Object.entries(MAP_DIMS).filter(([k]) => k !== 'custom').map(([k, d]) => `${k} ${d.w}x${d.h}=${d.w * d.h}`);
  check('MAP-04', presets && custom && built, `sizes ${areas.join(', ')}; custom 1,000-10,000 enforced ${custom}; 40x30 custom game built ${built}`);
});
function count(tiles: Tile[][], pred: (t: Tile) => boolean): number {
  let n = 0;
  for (const row of tiles) for (const t of row) if (pred(t)) n++;
  return n;
}
function landmasses(tiles: Tile[][]): number {
  const h = tiles.length;
  const w = tiles[0]!.length;
  const seen = new Set<number>();
  let n = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (tiles[y]![x]!.terrain === 'ocean' || seen.has(y * w + x)) continue;
      n++;
      const st = [y * w + x];
      seen.add(y * w + x);
      while (st.length) {
        const k = st.pop()!;
        const cx = k % w;
        const cy = (k - cx) / w;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const nk = ny * w + nx;
            if (seen.has(nk) || tiles[ny]![nx]!.terrain === 'ocean') continue;
            seen.add(nk);
            st.push(nk);
          }
      }
    }
  return n;
}
/** Sum a statistic over several seeds so one odd world does not decide the check. */
function worldStat(opts: Record<string, unknown>, stat: (tiles: Tile[][]) => number): number {
  let s = 0;
  for (const seed of [11, 12, 13, 14]) s += stat(createMap('medium', new RNG(seed), 20, opts as never).tiles);
  return s;
}
const isLandT = (t: Tile) => t.terrain !== 'ocean';
safe('MAP-05', () => {
  const small = worldStat({ landmass: 'small' }, (t) => count(t, isLandT));
  const large = worldStat({ landmass: 'large' }, (t) => count(t, isLandT));
  check('MAP-05', large > small, `land tiles (4 seeds, medium): small ${small} vs large ${large}`);
});
safe('MAP-06', () => {
  const arch = worldStat({ landform: 'archipelago' }, landmasses);
  const cont = worldStat({ landform: 'continents' }, landmasses);
  check('MAP-06', arch > cont, `landmasses: archipelago ${arch} vs continents ${cont}`);
});
safe('MAP-07', () => {
  const wetSet = (t: Tile) => t.terrain === 'forest' || t.terrain === 'jungle' || t.terrain === 'swamp';
  const wet = worldStat({ climate: 'wet' }, (t) => count(t, wetSet));
  const arid = worldStat({ climate: 'arid' }, (t) => count(t, wetSet));
  check('MAP-07', wet > arid, `forest+jungle+swamp: wet ${wet} vs arid ${arid}`);
});
safe('MAP-08', () => {
  const cold = (t: Tile) => t.terrain === 'tundra' || t.terrain === 'glacier';
  const cool = worldStat({ temperature: 'cool' }, (t) => count(t, cold));
  const warm = worldStat({ temperature: 'warm' }, (t) => count(t, cold));
  check('MAP-08', cool > warm, `tundra+glacier: cool ${cool} vs warm ${warm}`);
});
safe('MAP-09', () => {
  const rough = (t: Tile) => t.terrain === 'hills' || t.terrain === 'mountains';
  const a3 = worldStat({ age: 3 }, (t) => count(t, rough));
  const a5 = worldStat({ age: 5 }, (t) => count(t, rough));
  check('MAP-09', a3 > a5, `hills+mountains: age 3 ${a3} vs age 5 ${a5}`);
});
safe('MAP-10', () => {
  const g = new Game({ mapSize: 'medium', difficulty: 'prince', playerCivId: 0, seed: 11 });
  const m = g.map;
  const top = m.tiles[0]!.map((t) => t.terrain);
  const bottom = m.tiles[m.height - 1]!.map((t) => t.terrain);
  const glacier = [...top, ...bottom].every((t) => t === 'glacier');
  let tundra = 0;
  for (const y of [2, 3, 4, m.height - 5, m.height - 4, m.height - 3])
    for (const t of m.tiles[y]!) if (t.terrain === 'tundra' || t.terrain === 'glacier') tundra++;
  check('MAP-10', glacier && tundra > 0, `rows 0 and ${m.height - 1}: ${[...new Set([...top, ...bottom])].join('/')}; ${tundra} tundra/glacier tiles in the near-polar bands`);
});
safe('MAP-11', () => {
  const m = createMap('medium', new RNG(11), 20);
  let rivers = 0;
  let mouths = 0;
  for (const row of m.tiles)
    for (const t of row) {
      if (!t.river) continue;
      rivers++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        if (m.tiles[t.y + dy!]?.[t.x + dx!]?.terrain === 'ocean') {
          mouths++;
          break;
        }
    }
  check('MAP-11', rivers > 0 && mouths > 0, `${rivers} river tiles, ${mouths} touch water`);
});
safe('MAP-12', () => {
  const m = createMap('medium', new RNG(11), 20);
  const land = count(m.tiles, isLandT);
  const sp = count(m.tiles, (t) => !!t.special);
  check('MAP-12', sp > 0 && sp >= land / 20, `${sp} specials on ${land} land tiles`);
});
safe('MAP-13/14/15', () => {
  const g = new Game({ mapSize: 'medium', difficulty: 'prince', playerCivId: 0, seed: 21, opponents: 5 });
  const huts = count(g.map.tiles, (t) => t.hut);
  const oceanHuts = count(g.map.tiles, (t) => t.hut && t.terrain === 'ocean');
  check('MAP-13', huts > 0 && oceanHuts === 0, `${huts} villages, ${oceanHuts} on ocean`);
  const starts = g.civs.filter((c) => c.inGame && !c.isBarbarian).map((c) => g.units.find((u) => u.civId === c.id && u.typeId === 'settler')!);
  let minD = Infinity;
  for (let i = 0; i < starts.length; i++)
    for (let j = i + 1; j < starts.length; j++)
      minD = Math.min(minD, Math.max(Math.abs(starts[i]!.x - starts[j]!.x), Math.abs(starts[i]!.y - starts[j]!.y)));
  const polar = starts.some((s) => ['glacier', 'tundra', 'ocean'].includes(g.map.tiles[s.y]![s.x]!.terrain));
  check('MAP-14', minD >= 5 && !polar, `${starts.length} starts, min spacing ${minD}, polar/ocean start ${polar}`);
  const settlers = g.units.filter((u) => u.civId === 0 && u.typeId === 'settler').length;
  check('MAP-15', settlers >= 1, `player starts with ${settlers} settler(s)`);
});
safe('MAP-17/18', () => {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 3 });
  const step = Game.nextYear(-4000) - -4000;
  check('MAP-17', g.year === -4000 && step === 20 && Game.yearStep(2000) === 1, `turn 1 = ${g.year}, first step ${step} years (spec 20), step at 2000 AD = ${Game.yearStep(2000)}`);
  // build3: the calendar now depends on difficulty and map size (Civ II 570..420 turns).
  const length = (difficulty: string, mapSize: string) => {
    const gg = new Game({ mapSize: mapSize as never, difficulty: difficulty as never, playerCivId: 0, seed: 3, opponents: 2 });
    let yy = -4000;
    let steps = 0;
    while (yy < Game.END_YEAR && steps < 1000) {
      yy = gg.advanceYear(yy);
      steps++;
    }
    return steps;
  };
  const chief = length('chieftain', 'small');
  const deity = length('deity', 'small');
  const kingS = length('king', 'small');
  const kingL = length('king', 'classic_large');
  check('MAP-18', chief === 570 && deity === 420 && kingL > kingS, `turns 4000 BC..2020 AD: Chieftain ${chief}, Deity ${deity}, King small ${kingS} / Civ II Large ${kingL} (spec 570 .. 420)`);
});
safe('MAP-22', () => {
  const { g, p } = board();
  const c = city(g, p, 4, 4, 3);
  c.production = 'warrior';
  c.shields = 9;
  g.endTurn();
  const built = g.units.some((u) => u.civId === p && u.typeId === 'warrior' && u.x === 4 && u.y === 4);
  const ready = g.units.find((u) => u.civId === p && u.typeId === 'warrior');
  check('MAP-22', built && !!ready && ready.movesLeft > 0, `unit completed in end-turn is ready to move at start of player turn`);
});
safe('MAP-25', () => {
  const { g, p, e } = board();
  for (const row of g.map.tiles) for (const t of row) t.explored[p] = false;
  city(g, e, 12, 10, 1);
  const scout = g.spawnUnit(p, 'warrior', 10, 10);
  const foe = g.spawnUnit(e, 'warrior', 11, 11);
  g.refreshVision();
  const sawFoe = g.map.tiles[foe.y]![foe.x]!.visible[p];
  scout.x = 2;
  scout.y = 2;
  g.refreshVision();
  const stillExplored = g.map.tiles[10]![10]!.explored[p];
  const foeHidden = !g.map.tiles[foe.y]![foe.x]!.visible[p];
  check('MAP-25', sawFoe && stillExplored && foeHidden, `explored stays (${stillExplored}); enemy seen then hidden (${sawFoe}/${foeHidden})`);
});

// ---------------------------------------------------------------------------
section('TER: terrain, rivers, specials');
// ---------------------------------------------------------------------------
const terrainKey: Record<string, Terrain> = {
  Desert: 'desert', Forest: 'forest', Glacier: 'glacier', Grassland: 'grassland', Hills: 'hills', Jungle: 'jungle',
  Mountains: 'mountains', Ocean: 'ocean', Plains: 'plains', Swamp: 'swamp', Tundra: 'tundra',
};
safe('TER-01', () => {
  const have = Object.values(terrainKey).every((t) => TERRAIN_YIELD[t]);
  check('TER-01', have, `all 11 base terrains defined (+ river overlay)`);
});
safe('TER-02', () => {
  const diffs: string[] = [];
  for (const row of spec.tables.terrain as { name: string; food: number; shields: number; trade: number; move: number }[]) {
    const k = terrainKey[row.name];
    if (!k) continue;
    const y = TERRAIN_YIELD[k];
    const mv = k === 'ocean' ? 1 : y.moveCost;
    if (y.food !== row.food || y.shields !== row.shields || y.trade !== row.trade || mv !== row.move)
      diffs.push(`${row.name} ${y.food}/${y.shields}/${y.trade} mv${mv} (spec ${row.food}/${row.shields}/${row.trade} mv${row.move})`);
  }
  check('TER-02', diffs.length === 0, diffs.join('; ') || 'all match');
});
safe('TER-03', () => {
  const want: Record<string, number> = { hills: 2, mountains: 3, forest: 1.5, jungle: 1.5, swamp: 1.5, grassland: 1 };
  const diffs = Object.entries(want)
    .filter(([k, v]) => TERRAIN_YIELD[k as Terrain].defense !== v)
    .map(([k, v]) => `${k} x${TERRAIN_YIELD[k as Terrain].defense} (spec x${v})`);
  if (RIVER_BONUS !== 1.5) diffs.push(`river x${RIVER_BONUS} (spec +50%)`);
  check('TER-03', diffs.length === 0, diffs.join('; ') || 'hills x2, mountains x3, forest/jungle/swamp x1.5, river +50%');
});
safe('TER-04', () => {
  const { g, p } = board();
  g.map.tiles[5]![6]!.terrain = 'hills';
  const u = g.spawnUnit(p, 'warrior', 5, 5);
  const ok = g.moveUnit(u, 6, 5);
  const mc = (t: Terrain) => TERRAIN_YIELD[t].moveCost;
  const table = mc('grassland') === 1 && mc('forest') === 2 && mc('hills') === 2 && mc('jungle') === 2 && mc('swamp') === 2 && mc('glacier') === 2 && mc('mountains') === 3;
  check('TER-04', ok && u.movesLeft === 0 && table, `1-MP warrior enters hills with full MP, ends with ${u.movesLeft}; cost table ok=${table}`);
});
safe('TER-05', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => t !== 'bridge_building');
  const t = g.map.tiles[5]![5]!;
  t.river = true;
  const s = g.spawnUnit(p, 'settler', 5, 5);
  const refused = !g.jobCheck(s, 'road').ok;
  const base = tileBaseYield({ ...t, river: false }, civ).trade;
  const withR = tileBaseYield(t, civ).trade;
  check('TER-05', refused && withR === base + 1 && RIVER_BONUS === 1.5, `road on river refused w/o Bridge Building: ${refused}; river trade +${withR - base}; river defence x${RIVER_BONUS}`);
});
safe('TER-06', () => {
  const grassSpecials = SPECIALS.filter((s) => s.terrains.includes('grassland')).map((s) => s.name);
  check('TER-06', grassSpecials.some((n) => /shield/i.test(n)), `grassland specials: ${grassSpecials.join(', ')} (spec: 'shield' grassland 2/1/0)`);
});
safe('TER-07', () => {
  const nameMap: Record<string, string> = { Buffalo: 'bison' };
  const diffs: string[] = [];
  for (const row of spec.tables.specials as { name: string; terrain: string; food: number; shields: number; trade: number }[]) {
    if (row.name.startsWith('Shield')) continue;
    const id = nameMap[row.name] ?? row.name.toLowerCase();
    const sp = SPECIALS.find((s) => s.id === id);
    if (!sp) {
      diffs.push(`${row.name} missing`);
      continue;
    }
    const k = terrainKey[row.terrain.split('/')[0]!]!;
    const y = TERRAIN_YIELD[k];
    const tot = [y.food + sp.food, y.shields + sp.shields, y.trade + sp.trade];
    if (tot[0] !== row.food || tot[1] !== row.shields || tot[2] !== row.trade)
      diffs.push(`${row.name} ${tot.join('/')} (spec ${row.food}/${row.shields}/${row.trade})`);
  }
  check('TER-07', diffs.length === 0, diffs.join('; '));
});
safe('TER-08', () => {
  const { g, p } = board();
  const c = city(g, p, 15, 5, 1);
  c.buildings.push('harbor');
  const ocean = g.map.tiles[5]![16]!;
  const f = tileBaseYield(ocean, g.civs[p]!, { harbor: true }).food;
  check('TER-08', f === 2 && TERRAIN_YIELD.ocean.food === 1 && TERRAIN_YIELD.ocean.trade === 2, `harbour ocean tile food ${f}`);
});
safe('TER-10', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 1);
  c.buildings = c.buildings.filter((b) => b !== 'palace');
  workOnly(c, []);
  const y = yieldOf(g, c);
  // size-1 city with its one citizen as entertainer: food = centre - 2 eaten
  const centreFood = y.food + 2;
  const centreShields = y.shields + (y.upkeepShields ?? 0);
  check('TER-10', centreFood === 3 && centreShields === 1, `grassland city centre ${centreFood} food / ${centreShields} shield (spec 3/1)`);
});
safe('TER-11', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.government = 'autocracy';
  const t: Tile = { ...g.map.tiles[5]![5]!, terrain: 'plains', special: 'wheat', improvement: 'irrigation' };
  const f = tileBaseYield(t, civ).food;
  check('TER-11', f === 3, `irrigated wheat plains under Despotism: ${f} food (spec 3)`);
});
safe('TER-12', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const t: Tile = { ...g.map.tiles[5]![5]!, improvement: 'irrigation', special: 'cattle' };
  const clean = tileBaseYield(t, civ);
  const dirty = tileBaseYield({ ...t, pollution: true }, civ);
  const half = dirty.food === Math.ceil(clean.food / 2) || dirty.food === Math.floor(clean.food / 2);
  check('TER-12', dirty.food < clean.food && half && dirty.trade <= Math.ceil(clean.trade / 2), `clean ${clean.food}/${clean.shields}/${clean.trade} polluted ${dirty.food}/${dirty.shields}/${dirty.trade} (spec -50% each)`);
});
safe('TER-13', () => {
  const t = { terrain: 'plains' as Terrain, special: 'wheat' };
  const before = !!activeSpecial(t);
  t.terrain = 'grassland';
  check('TER-13', before && !activeSpecial(t), `wheat stops working after plains -> grassland`);
});
safe('TER-14', () => {
  const y = TERRAIN_YIELD.glacier;
  const tf = TERRAFORM.glacier;
  const sp = SPECIALS.filter((s) => s.terrains.includes('glacier')).map((s) => s.id).sort().join(',');
  check('TER-14', y.food + y.shields + y.trade === 0 && y.moveCost === 2 && tf.mine === 1 && tf.transform === 'tundra' && sp === 'ivory,oil', `glacier 0/0/0 mv2 mine+${tf.mine} ->${tf.transform} specials ${sp}`);
});

// ---------------------------------------------------------------------------
section('TIMP: terrain improvements and settler work');
// ---------------------------------------------------------------------------
safe('TIMP-01', () => {
  const { g, p } = board();
  for (let x = 2; x <= 6; x++) g.map.tiles[5]![x]!.road = true;
  const u = g.spawnUnit(p, 'warrior', 2, 5);
  g.moveUnit(u, 3, 5);
  g.moveUnit(u, 4, 5);
  g.moveUnit(u, 5, 5);
  const civ = g.civs[p]!;
  const plains: Tile = { ...g.map.tiles[5]![5]!, terrain: 'plains', road: false };
  const forest: Tile = { ...plains, terrain: 'forest' };
  const dP = tileBaseYield({ ...plains, road: true }, civ).trade - tileBaseYield(plains, civ).trade;
  const dF = tileBaseYield({ ...forest, road: true }, civ).trade - tileBaseYield(forest, civ).trade;
  check('TIMP-01', u.x === 5 && dP === 1 && dF === 0, `3 road steps on 1 MP -> x=${u.x}; road trade plains +${dP}, forest +${dF} (spec +1 only on desert/grass/plains)`);
});
safe('TIMP-02', () => {
  const { g, p } = board();
  for (let x = 2; x <= 9; x++) Object.assign(g.map.tiles[5]![x]!, { road: true, rail: true });
  const u = g.spawnUnit(p, 'warrior', 2, 5);
  for (let x = 3; x <= 9; x++) g.moveUnit(u, x, 5);
  const civ = g.civs[p]!;
  civ.government = 'monarchy';
  const forest: Tile = { ...g.map.tiles[6]![6]!, terrain: 'forest', road: true, rail: false };
  const s0 = tileBaseYield(forest, civ).shields;
  const s1 = tileBaseYield({ ...forest, rail: true }, civ).shields;
  check('TIMP-02', u.x === 9 && u.movesLeft === 1 && s1 === 3, `rail move free (x=${u.x}, MP ${u.movesLeft}); forest 2 shields -> ${s1} with rail (spec 3)`);
});
safe('TIMP-03', () => {
  const { g, p } = board();
  const s = g.spawnUnit(p, 'settler', 8, 8);
  const refused = !g.jobCheck(s, 'irrigation').ok;
  const t = g.map.tiles[8]![8]!;
  const irrigated = tileBaseYield({ ...t, improvement: 'irrigation' }, g.civs[p]!).food;
  check('TIMP-03', refused && irrigated === 3, `no water: refused=${refused}; irrigated grassland food ${irrigated}`);
});
safe('TIMP-04', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => t !== 'explosives');
  const hills: Tile = { ...g.map.tiles[5]![5]!, terrain: 'hills' };
  const add = tileBaseYield({ ...hills, improvement: 'mine' }, civ).shields - tileBaseYield(hills, civ).shields;
  check('TIMP-04', add === 3, `mined hills +${add} shields (spec +3); mine/irrigation share one slot`);
});
safe('TIMP-05', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const t: Tile = { ...g.map.tiles[5]![5]!, terrain: 'grassland' };
  const irr = tileBaseYield({ ...t, improvement: 'irrigation' }, civ).food;
  const farm = tileBaseYield({ ...t, improvement: 'farmland' }, civ).food;
  // build3: the Supermarket exists, so farmland only pays with it (the old check expected
  // farmland > irrigation without one).
  const farmSm = tileBaseYield({ ...t, improvement: 'farmland' }, civ, { supermarket: true }).food;
  check('TIMP-05', BUILDINGS.some((b) => b.id === 'supermarket') && farm === irr && farmSm === Math.floor(irr * 1.5), `farmland ${farm} vs irrigation ${irr} food without a Supermarket; ${farmSm} with one (spec: +50% only with Supermarket)`);
});
safe('TIMP-06', () => {
  const { g, p } = board();
  const s = g.spawnUnit(p, 'settler', 5, 5);
  const e = g.spawnUnit(p, 'engineers', 6, 6);
  check('TIMP-06', !g.jobCheck(s, 'transform').ok && g.jobCheck(e, 'transform').ok, `settlers cannot transform, engineers can`);
});
safe('TIMP-07', () => {
  const { g, p, e } = board();
  declareWar(g.civs[p]!, g.civs[e]!);
  g.map.tiles[5]![5]!.improvement = 'fortress';
  const d1 = g.spawnUnit(e, 'spearman', 5, 5);
  const d2 = g.spawnUnit(e, 'warrior', 5, 5);
  d1.hp = 1;
  d2.hp = 1;
  const a = g.spawnUnit(p, 'tank', 4, 5);
  const tile = g.map.tiles[5]![5]!;
  const s = combatStrengths(a, d1, tile, undefined);
  g.tryAttack(a, 5, 5);
  const left = g.units.filter((u) => u.civId === e && u.x === 5 && u.y === 5).length;
  check('TIMP-07', s.notes.some((n) => n.includes('fortress')) && left === 1, `fortress x2 applied; ${left} of 2 units left after defender lost`);
});
// tune: build2 added the airbase job (Radio); the old line was a hard-coded FAIL.
safe('TIMP-08', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => t !== 'radio');
  city(g, p, 2, 2, 3);
  const eng = g.spawnUnit(p, 'engineers', 8, 8);
  const noRadio = g.jobCheck(eng, 'airbase').ok;
  civ.techs.push('radio');
  const withRadio = g.jobCheck(eng, 'airbase').ok;
  g.map.tiles[8]![8]!.improvement = 'airbase';
  const f = g.spawnUnit(p, 'fighter', 8, 8);
  f.airTurns = 0;
  g.endOfTurnHazards(p);
  g.endOfTurnHazards(p);
  const alive = g.units.includes(f);
  check('TIMP-08', !noRadio && withRadio && alive, `airbase job without/with Radio ${noRadio}/${withRadio}; fighter on airbase survives 2 turn ends: ${alive}`);
});
safe('TIMP-09', () => {
  const { g, p } = board();
  g.map.tiles[5]![5]!.pollution = true;
  const s = g.spawnUnit(p, 'settler', 5, 5);
  g.improveTile(s, 'clean');
  for (let i = 0; i < 3; i++) g.endTurn();
  check('TIMP-09', !g.map.tiles[5]![5]!.pollution, `pollution cleaned after 3 turns`);
});
safe('TIMP-10', () => {
  const { g, p } = board();
  Object.assign(g.map.tiles[5]![5]!, { improvement: 'farmland', road: true, rail: true });
  const u = g.spawnUnit(p, 'warrior', 5, 5);
  let n = 0;
  for (let i = 0; i < 6; i++) {
    u.movesLeft = 1;
    if (g.pillage(u)) n++;
  }
  const t = g.map.tiles[5]![5]!;
  check('TIMP-10', n === 4 && !t.improvement && !t.road && !t.rail, `${n} pillages cleared farmland+rail tile`);
});
safe('TIMP-11/12/13', () => {
  const { g, p } = board();
  const s = g.spawnUnit(p, 'settler', 5, 5);
  const e = g.spawnUnit(p, 'engineers', 5, 5);
  check('TIMP-11', g.jobTurns(s, 'road') === 2 && g.jobBaseTurns({ terrain: 'hills' }, 'mine') === 10, `road on grassland ${g.jobTurns(s, 'road')} turns; rail ${g.jobBaseTurns({ terrain: 'grassland' }, 'rail')} (spec = road); no river doubling`);
  check('TIMP-12', g.jobTurns(e, 'mine') * 2 === g.jobTurns(s, 'mine') || g.jobTurns(e, 'irrigation') < g.jobTurns(s, 'irrigation'), `irrigation settlers ${g.jobTurns(s, 'irrigation')}t, engineers ${g.jobTurns(e, 'irrigation')}t`);
  const s2 = g.spawnUnit(p, 'settler', 7, 7);
  const s3 = g.spawnUnit(p, 'settler', 7, 7);
  g.improveTile(s2, 'road');
  g.improveTile(s3, 'road');
  g.endTurn();
  check('TIMP-13', g.map.tiles[7]![7]!.road, `two settlers finish a 2-turn road in 1 turn`);
});
safe('TIMP-15', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3);
  const s = g.spawnUnit(p, 'settler', 5, 5);
  const ok = g.joinCity(s);
  check('TIMP-15', ok && c.size === 4 && !g.units.includes(s), `join city: size ${c.size}`);
});
safe('TIMP-17', () => {
  const { g, p } = board();
  city(g, p, 5, 5, 1);
  const s = g.spawnUnit(p, 'settler', 6, 5);
  check('TIMP-17', g.jobCheck(s, 'irrigation').ok, `tile next to a city (no river/ocean) can be irrigated`);
});

// ---------------------------------------------------------------------------
section('BLD: city improvements (stats from the spec table, then effects)');
// ---------------------------------------------------------------------------
{
  const map: Record<string, string | null> = spec.mapping.improvements;
  for (const row of spec.tables.improvements as { name: string; cost: string; upkeep: string; requires: string; needs_building: string }[]) {
    const id = idFor('BLD', row.name);
    const epochName = map[row.name];
    const b = epochName ? BUILDINGS.find((x) => x.name === epochName) : undefined;
    if (!b) {
      check(`${id} stats`, false, `${row.name}: not in the game`);
      continue;
    }
    const cost = Number(row.cost);
    const up = Number(row.upkeep);
    const bad: string[] = [];
    if (Number.isFinite(cost) && b.cost !== cost) bad.push(`cost ${b.cost}≠${cost}`);
    if (Number.isFinite(up) && b.maintenance !== up) bad.push(`upkeep ${b.maintenance}≠${up}`);
    const req = row.requires === '-' ? '-' : row.requires;
    const have = techName(b.requires);
    const normal = (s: string) => s.toLowerCase().replace(/^the /, '');
    if (normal(have) !== normal(req)) bad.push(`tech ${have}≠${req}`);
    check(`${id} stats`, bad.length === 0, `${row.name} (${b.name}): ${bad.join(', ') || 'cost/upkeep/tech match'}`);
  }
}
safe('BLD-01', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 3);
  c.buildings.push('temple', 'library', 'aqueduct');
  civ.gold = 100;
  g.applyBuildingMaintenance(civ);
  const paid = 100 - civ.gold;
  civ.gold = 0;
  const before = c.buildings.length;
  g.applyBuildingMaintenance(civ);
  check('BLD-01', paid === 4 && c.buildings.length < before, `paid ${paid} gold for temple+library+aqueduct; unpaid upkeep sold a building (${before}->${c.buildings.length})`);
});
safe('BLD-02', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs.push('university', 'banking', 'sanitation', 'robotics', 'computers', 'electronics', 'the_corporation');
  const c = city(g, p, 5, 5, 3);
  const leaks = ['university', 'bank', 'sewer', 'mfg_plant', 'research_lab', 'power_plant', 'stock_exchange'].filter((b) => g.cityCanProduce(c, b));
  check('BLD-02', leaks.length === 0, `buildable without prerequisite building: ${leaks.join(', ') || 'none'}`);
});
safe('BLD-03', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3);
  const inland = ['harbor', 'offshore_platform', 'coastal_defense', 'port'].filter((b) => g.cityCanProduce(c, b));
  check('BLD-03', inland.length === 0, `inland city can build: ${inland.join(', ') || 'none'}`);
});
safe('BLD-07/37', () => {
  const c = { size: 8, buildings: [] as string[] } as unknown as City;
  const noAq = canGrow(c);
  c.buildings.push('aqueduct');
  const aq = canGrow(c);
  // tune: the check expected the old size-12 cap; the engine (and spec) cap Aqueduct cities at 16.
  c.size = 12;
  const at12 = canGrow(c);
  c.size = 16;
  const at16 = canGrow(c);
  c.buildings.push('sewer');
  const sewer = canGrow(c);
  check('BLD-07', !noAq && aq, `size 8 grows without/with Aqueduct: ${noAq}/${aq}`);
  check('BLD-37', at12 && !at16 && sewer, `Aqueduct city grows at 12: ${at12}, stops at 16: ${!at16}; Sewer lifts it: ${sewer}`);
});
safe('BLD-09', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3);
  c.buildings.push('barracks');
  const u = g.spawnUnit(p, 'spearman', 5, 5);
  u.hp = 3;
  g.endTurn();
  check('BLD-09', u.veteran === 1 && u.hp === u.maxHp, `built veteran ${u.veteran}; healed to ${u.hp}/${u.maxHp} in one turn`);
});
function unhappyDelta(buildingId: string, techs: string[] = [], size = 8): number {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => !['mysticism', 'theology', 'communism', 'electricity', 'electronics', 'polytheism', 'monotheism', 'radio'].includes(t)).concat(techs);
  civ.luxRate = 0;
  const c = city(g, p, 5, 5, size);
  c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  const a = mood(g, c).unhappy;
  c.buildings.push(buildingId);
  const b = mood(g, c).unhappy;
  return a - b;
}
safe('BLD-11', () => {
  const d = unhappyDelta('cathedral');
  const dTheo = unhappyDelta('cathedral', ['theology']);
  check('BLD-11', d === 3 && dTheo === 4, `cathedral calms ${d}; with Theology ${dTheo} (spec 3 / 4)`);
});
safe('BLD-12', () => {
  const { g, p, e } = board();
  const c = city(g, e, 5, 5, 3);
  const d = g.spawnUnit(e, 'spearman', 5, 5);
  const a = g.spawnUnit(p, 'warrior', 4, 5);
  const s0 = combatStrengths(a, d, g.map.tiles[5]![5]!, c).defense;
  c.buildings.push('walls');
  const s1 = combatStrengths(a, d, g.map.tiles[5]![5]!, c).defense;
  check('BLD-12', Math.abs(s1 / s0 - 3) < 0.01, `walls multiply defence by ${(s1 / s0).toFixed(2)}`);
});
safe('BLD-14', () => {
  const d = unhappyDelta('colosseum');
  const dE = unhappyDelta('colosseum', ['electronics']);
  check('BLD-14', d === 3 && dE === 4, `colosseum calms ${d}; with Electronics ${dE} (spec 3 / 4)`);
});
safe('BLD-15', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.government = 'autocracy';
  city(g, p, 1, 1, 3);
  const c = city(g, p, 12, 12, 6);
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 0], [0, -1], [-1, -1]]) g.map.tiles[12 + dy!]![12 + dx!]!.road = true;
  const c0 = yieldOf(g, c).corruption;
  c.buildings.push('courthouse');
  const c1 = yieldOf(g, c).corruption;
  check('BLD-15', c0 > 0 && c1 <= Math.ceil(c0 / 2), `corruption ${c0} -> ${c1} with courthouse`);
});
safe('BLD-16', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => !['invention', 'steam_engine', 'robotics', 'machine_tools'].includes(t));
  const c = city(g, p, 5, 5, 4);
  for (let dx = 4; dx <= 6; dx++) g.map.tiles[4]![dx]!.terrain = 'forest';
  g.map.tiles[6]![5]!.terrain = 'forest';
  workOnly(c, [[-1, -1], [0, -1], [1, -1], [0, 1]]);
  const s0 = yieldOf(g, c).shields;
  c.buildings.push('factory');
  const s1 = yieldOf(g, c).shields;
  c.buildings.push('power_plant');
  const s2 = yieldOf(g, c).shields;
  // tune: Civ II's Factory is +25% (+50% with a power source); the spec's flat +50% is the
  // Civ I figure. The engine follows Civ II (economy.ts shieldBonusPct), so check both steps.
  check('BLD-16', s1 === Math.floor(s0 * 1.25) && s2 === Math.floor(s0 * 1.5), `shields ${s0} -> ${s1} with Factory (+25%) -> ${s2} with Power Plant (+50%)`);
});
safe('BLD-17', () => {
  const c = { size: 3, buildings: ['granary'] } as unknown as City;
  check('BLD-17', foodKeptOnGrowth(c, 40) === 20, `granary keeps ${foodKeptOnGrowth(c, 40)} of 40`);
});
safe('BLD-20/43', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => t !== 'computers');
  const c = city(g, p, 5, 5, 3);
  c.buildings.push('library');
  const lib = scienceBonusPct(c, civ, g.cities);
  c.buildings.push('university');
  const uni = scienceBonusPct(c, civ, g.cities);
  check('BLD-20', lib === 50, `library +${lib}%`);
  check('BLD-43', uni === 100, `library+university +${uni}%`);
});
safe('BLD-22', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.scienceRate = 0;
  civ.luxRate = 5;
  const c = city(g, p, 12, 12, 6);
  c.buildings = ['palace'];
  for (let dx = -2; dx <= 2; dx++) Object.assign(g.map.tiles[11]![12 + dx]!, { road: true });
  workOnly(c, [[-2, -1], [-1, -1], [0, -1], [1, -1], [2, -1], [0, 1]]);
  const y0 = yieldOf(g, c);
  c.buildings.push('marketplace');
  const y1 = yieldOf(g, c);
  check('BLD-22', y1.gold > y0.gold && y1.luxuries > y0.luxuries, `gold ${y0.gold}->${y1.gold}, luxuries ${y0.luxuries}->${y1.luxuries} (spec: both +50%)`);
});
safe('BLD-26', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.government = 'autocracy';
  const cap = city(g, p, 5, 5, 5);
  const far = city(g, p, 13, 13, 5);
  // tune: the cities worked 0-trade grassland, so there was no trade to corrupt. Give both
  // road tiles (+1 trade each) so distance corruption shows.
  const offs: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0]];
  for (const c of [cap, far]) {
    for (const [dx, dy] of offs) g.map.tiles[c.y + dy]![c.x + dx]!.road = true;
    workOnly(c, offs);
  }
  check('BLD-26', cap.buildings.includes('palace') && yieldOf(g, cap).corruption === 0 && yieldOf(g, far).corruption > 0, `capital corruption ${yieldOf(g, cap).corruption}, distant city ${yieldOf(g, far).corruption}`);
});
safe('BLD-42', () => {
  const d = unhappyDelta('temple');
  const dM = unhappyDelta('temple', ['mysticism']);
  check('BLD-42', d === 1 && dM === 2, `temple calms ${d}; with Mysticism ${dM} (spec 1 / 2; Epoch uses Polytheism)`);
});
safe('BLD-05', () => {
  const { g, p, e } = board(9);
  declareWar(g.civs[p]!, g.civs[e]!);
  const c = city(g, e, 6, 6, 4);
  c.buildings.push('temple', 'library', 'granary', 'marketplace', 'walls', 'barracks', 'courthouse', 'aqueduct');
  const before = c.buildings.length;
  const u = g.spawnUnit(p, 'tank', 5, 6);
  g.tryAttack(u, 6, 6);
  check('BLD-05', c.civId === p && c.buildings.length < before, `captured city keeps ${c.buildings.length} of ${before} buildings (palace always gone)`);
});

// ---------------------------------------------------------------------------
section('WON: wonders');
// ---------------------------------------------------------------------------
{
  const map: Record<string, string | null> = spec.mapping.wonders;
  for (const row of spec.tables.wonders as { name: string; cost: string; requires: string; obsolete: string }[]) {
    const id = idFor('WON', row.name);
    const epochName = map[row.name];
    const b = epochName ? BUILDINGS.find((x) => x.name === epochName && x.wonder) : undefined;
    if (!b) {
      check(`${id} stats`, false, `${row.name}: no such wonder in the game`);
      continue;
    }
    const bad: string[] = [];
    if (b.cost !== Number(row.cost)) bad.push(`cost ${b.cost}≠${row.cost}`);
    if (techName(b.requires).toLowerCase() !== row.requires.toLowerCase()) bad.push(`tech ${techName(b.requires)}≠${row.requires}`);
    const obs = b.obsoleteBy ? techName(b.obsoleteBy) : '-';
    if (obs.toLowerCase() !== row.obsolete.toLowerCase()) bad.push(`obsolete ${obs}≠${row.obsolete}`);
    check(`${id} stats`, bad.length === 0, `${row.name} (${b.name}): ${bad.join(', ') || 'cost/tech/obsolete match'}`);
  }
}
safe('WON-01', () => {
  const { g, p, e } = board();
  const a = city(g, p, 5, 5, 3);
  const b = city(g, e, 12, 12, 3);
  a.buildings.push('pyramids');
  g.civs[e]!.techs.push('masonry');
  check('WON-01', !g.cityCanProduce(b, 'pyramids') && bld('pyramids').maintenance === 0, `rival cannot start a built wonder; upkeep 0`);
});
safe('WON-02', () => {
  const { g, p, e } = board();
  const a = city(g, e, 12, 12, 3);
  const b = city(g, p, 5, 5, 3);
  a.production = 'pyramids';
  b.production = 'pyramids';
  b.shields = 100;
  a.shields = 500;
  a.buildings.push('pyramids');
  g.onWonderCompleted(a, 'pyramids');
  const prev = g.productionSwitchPreview(b, 'colossus');
  check('WON-02', b.production === null && b.shields === 100 && prev.shields === 100 && !prev.penalty, `loser told to switch, keeps ${b.shields} shields, wonder->wonder penalty ${prev.penalty}`);
});
safe('WON-04', () => {
  const { g, p, e } = board();
  const c = city(g, p, 5, 5, 3);
  c.buildings.push('great_wall');
  g.installRules();
  const d = g.spawnUnit(p, 'spearman', 5, 5);
  const a = g.spawnUnit(e, 'warrior', 4, 5);
  const s0 = combatStrengths(a, d, g.map.tiles[5]![5]!, c);
  g.civs[p]!.techs.push('metallurgy');
  const s1 = combatStrengths(a, d, g.map.tiles[5]![5]!, c);
  check('WON-04', s0.notes.some((n) => n.includes('walls')) && !s1.notes.some((n) => n.includes('walls')), `Great Wall walls before/after owner learns Metallurgy: ${s0.notes.includes('walls ×3')}/${s1.notes.includes('walls ×3')}`);
});
safe('WON-06', () => {
  const { g, p } = board();
  g.civs[p]!.techs.push('trade');
  const c = city(g, p, 5, 5, 3);
  c.production = 'pyramids';
  const car = g.spawnUnit(p, 'caravan', 5, 5);
  const ok = g.helpWonder(car);
  check('WON-06', ok && c.shields === UNIT_TYPE_COST('caravan'), `caravan adds its full cost: ${c.shields} shields (Civ II caravan 50; Epoch caravan costs ${UNIT_TYPE_COST('caravan')})`);
});
function UNIT_TYPE_COST(id: string): number {
  return new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 1, scenario: 'tiny' }).prodCost(id);
}
safe('WON-07', () => {
  const { g, p } = board();
  g.civs[p]!.techs.push('masonry', 'currency');
  g.civs[p]!.techs.push('industrialization');
  const c = city(g, p, 5, 5, 3);
  c.production = 'pyramids';
  c.shields = bld('pyramids').cost - 100;
  const w = g.buyCost(c);
  const rem = g.remainingProduction(c);
  c.production = 'factory';
  c.shields = bld('factory').cost - rem;
  const m = g.buyCost(c);
  check('WON-07', w === 2 * m, `wonder buy ${w} vs building ${m} for ${rem} remaining shields`);
});
safe('WON-08', () => {
  const { g, p } = board();
  const a = city(g, p, 15, 3, 3);
  const b = city(g, p, 15, 10, 3);
  a.buildings.push('colossus');
  workOnly(b, [[1, 0]]);
  b.specialists = { entertainer: 2, taxman: 0, scientist: 0 };
  // Gross trade (before corruption) so rounding cannot hide the +1.
  const gross = () => {
    const y = yieldOf(g, b);
    return y.trade + y.corruption;
  };
  const withC = gross();
  a.buildings = a.buildings.filter((x) => x !== 'colossus');
  const without = gross();
  check('WON-08', withC === without, `Colossus in city A changes city B's trade ${without} -> ${withC} (spec: host city only)`);
});
safe('WON-09/VIC-06', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3);
  const s0 = computeCivScore(g.civs[p]!, g.cities);
  c.buildings.push('pyramids');
  const s1 = computeCivScore(g.civs[p]!, g.cities);
  check('WON-09', s1 - s0 === 20, `wonder adds ${s1 - s0} score (spec 20)`);
  check('VIC-06', s1 - s0 === 20, `wonder adds ${s1 - s0} score (spec 20)`);
});
safe('WON-15', () => {
  const d = unhappyDelta('temple');
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.luxRate = 0;
  const c = city(g, p, 5, 5, 8);
  c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  c.buildings.push('temple');
  const a = mood(g, c).unhappy;
  c.buildings.push('oracle');
  const b = mood(g, c);
  check('WON-15', a - b.unhappy === d && b.happy === 0, `Oracle: unhappy ${a}->${b.unhappy}, happy ${b.happy} (spec: doubles temple, no free happy)`);
});
safe('WON-16', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 3);
  c.buildings.push('great_wall');
  g.installRules();
  const d = g.spawnUnit(p, 'spearman', 5, 5);
  const barb = g.spawnUnit(19, 'warrior', 4, 5);
  const s = combatStrengths(barb, d, g.map.tiles[5]![5]!, c);
  check('WON-16', s.notes.some((n) => n.includes('walls')) && s.notes.some((n) => n.includes('barbarian')), `vs barbarians: ${s.notes.join(', ')}`);
});
safe('WON-17', () => {
  const { g, p } = board();
  city(g, p, 5, 5, 3).buildings.push('sun_tzu');
  const u = g.spawnUnit(p, 'spearman', 5, 5);
  check('WON-17', u.veteran === 1, `new land unit veteran ${u.veteran} with Sun Tzu`);
});
safe('WON-19', () => {
  const { g, p, e } = board();
  city(g, p, 5, 5, 3).buildings.push('marco_polo');
  city(g, e, 12, 12, 3);
  g.civs[p]!.techs = g.civs[p]!.techs.filter((t) => t !== 'communism');
  g.applyWonderUpkeep(g.civs[p]!);
  check('WON-19', g.civs[p]!.embassies.includes(e), `Marco Polo grants embassy with every civ`);
});
safe('WON-20', () => {
  const d = unhappyDelta('michelangelo');
  check('WON-20', d === unhappyDelta('cathedral'), `Michelangelo calms ${d} like a Cathedral`);
});
safe('WON-23', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 8);
  c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  g.civs[p]!.luxRate = 0;
  c.buildings.push('shakespeare');
  check('WON-23', mood(g, c).unhappy === 0, `no unhappy with Shakespeare`);
});
safe('WON-27', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 3);
  c.buildings.push('temple', 'library', 'aqueduct', 'adam_smith');
  civ.gold = 100;
  g.applyBuildingMaintenance(civ);
  check('WON-27', 100 - civ.gold === 2, `upkeep with Adam Smith ${100 - civ.gold} (only the 2-gold Aqueduct)`);
});
safe('WON-28', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 3);
  const n = civ.techs.length;
  c.buildings.push('darwin');
  g.onWonderCompleted(c, 'darwin');
  check('WON-28', civ.techs.length - n === 2, `Darwin grants ${civ.techs.length - n} advances`);
});
safe('WON-35', () => {
  const { g, p, e } = board();
  declareWar(g.civs[p]!, g.civs[e]!);
  const spire = city(g, e, 6, 6, 4);
  spire.buildings.push('apollo');
  const other = city(g, p, 12, 12, 3);
  const pc = g.civs[p]!;
  pc.techs.push('space_flight');
  const before = g.cityCanProduce(other, 'ss_structure');
  const u = g.spawnUnit(p, 'tank', 5, 6);
  g.tryAttack(u, 6, 6);
  const after = g.cityCanProduce(other, 'ss_structure');
  check('WON-35', before && after, `space parts buildable before/after the Apollo city is captured: ${before}/${after} (capture razes Apollo and closes the race for everyone)`);
});
safe('WON-36', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => t !== 'computers');
  const c = city(g, p, 5, 5, 3);
  city(g, p, 12, 12, 3).buildings.push('seti');
  check('WON-36', scienceBonusPct(c, civ, g.cities) === 50, `SETI adds ${scienceBonusPct(c, civ, g.cities)}% in another city`);
});
safe('WON-37', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 4);
  c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  g.civs[p]!.luxRate = 0;
  const h0 = mood(g, c).happy;
  city(g, p, 12, 12, 3).buildings.push('cure');
  const h1 = mood(g, c).happy;
  check('WON-37', h1 - h0 === 1, `Cure for Cancer: happy ${h0} -> ${h1}`);
});

// ---------------------------------------------------------------------------
section('SPC: spaceship');
// ---------------------------------------------------------------------------
function spaceBoard() {
  const { g, p, e } = board();
  const cap = city(g, p, 5, 5, 8);
  const civ = g.civs[p]!;
  civ.techs.push('space_flight', 'plastics', 'superconductor');
  return { g, p, e, cap, civ };
}
safe('SPC-01', () => {
  const { g, cap } = spaceBoard();
  const before = g.cityCanProduce(cap, 'ss_structure');
  cap.buildings.push('apollo');
  check('SPC-01', !before && g.cityCanProduce(cap, 'ss_structure'), `SS Structural blocked until Apollo exists`);
});
safe('SPC-02/03/04', () => {
  const r = (c: number, m: number, s: number) => spaceshipReport({ structure: s, component: c, module: m, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 });
  const lay = spaceshipReport({ structure: 3, component: 2, module: 3, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 });
  const unconnected = lay.layout.filter((p) => !p.connected).length;
  check('SPC-02', r(2, 1, 7).structure === 7 && SPACE_CAPS.structure === 39 && unconnected > 0, `trusses connect parts (3 trusses leave ${unconnected} of ${lay.layout.length} parts unconnected); caps ${SPACE_CAPS.structure}/${SPACE_CAPS.component}/${SPACE_CAPS.module} (Civ II 39/16/12)`);
  check('SPC-03', r(4, 3, 20).flightTurns < r(2, 3, 20).flightTurns, `flight turns 2 drives ${r(2, 3, 20).flightTurns} -> 4 drives ${r(4, 3, 20).flightTurns}`);
  const kinds = (k: ('habitation' | 'life' | 'solar')[]) =>
    spaceshipReport({ structure: 20, component: 2, module: k.length, moduleKinds: k, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 }).success;
  const balanced = kinds(['habitation', 'life', 'solar']);
  const noLife = kinds(['habitation', 'solar', 'solar']);
  check('SPC-04', r(2, 1, 20).success < r(2, 3, 20).success && balanced > noLife, `success 1 module ${r(2, 1, 20).success} -> 3 modules ${r(2, 3, 20).success}; habitation+life+solar ${balanced} vs habitation+2 solar ${noLife}`);
});
safe('SPC-06/07', () => {
  const { g, p, cap, civ } = spaceBoard();
  cap.buildings.push('apollo');
  civ.space = { structure: 12, component: 2, module: 3, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
  const msg = g.launchSpaceship(p);
  const sp = civ.space!;
  check('SPC-06', msg === 'Launched.' && sp.arrivalTurn! > g.turn && g.launchSpaceship(p) !== 'Launched.', `launch -> arrival turn ${sp.arrivalTurn} (now ${g.turn}); second launch refused`);
  sp.successAtLaunch = 1;
  sp.arrivalTurn = g.turn + 1;
  g.endTurn();
  check('SPC-07', g.victory?.type === 'science' && g.victory.winnerCivId === p, `arrival -> ${g.victory?.type ?? 'no'} victory`);
});
safe('SPC-08', () => {
  const { g, p, e, cap, civ } = spaceBoard();
  cap.buildings.push('apollo');
  city(g, p, 1, 14, 1);
  civ.space = { structure: 5, component: 1, module: 1, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
  declareWar(g.civs[e]!, civ);
  g.units = g.units.filter((u) => !(u.x === 5 && u.y === 5));
  const t = g.spawnUnit(e, 'tank', 4, 5);
  g.tryAttack(t, 5, 5);
  g.endTurn();
  check('SPC-08', cap.civId === e && (civ.space!.lost === true || civ.space!.structure === 0), `unlaunched ship after capital capture: lost=${!!civ.space!.lost} parts ${civ.space!.structure}/${civ.space!.component}/${civ.space!.module}`);
});
safe('SPC-11', () => {
  const { g, p, e, cap } = spaceBoard();
  const rival = city(g, e, 13, 13, 3);
  for (const row of g.map.tiles) for (const t of row) t.explored[e] = false;
  cap.buildings.push('apollo');
  g.applyWonderUpkeep(g.civs[p]!);
  g.applyWonderUpkeep(g.civs[e]!);
  const ownerSees = g.map.tiles[rival.y]![rival.x]!.explored[p];
  const rivalSees = g.map.tiles[cap.y]![cap.x]!.explored[e];
  check('SPC-11', ownerSees && rivalSees, `after Apollo: owner sees rival cities ${ownerSees}; rival sees owner's cities ${rivalSees}`);
});
safe('SPC-15', () => {
  const { g, cap } = spaceBoard();
  cap.buildings.push('apollo');
  const before = g.cityCanProduce(cap, 'ss_structure');
  g.config.rules = { ...(g.config.rules ?? {}), bloodlust: true };
  const after = g.cityCanProduce(cap, 'ss_structure');
  check('SPC-15', before && !after, `space parts buildable without/with Bloodlust: ${before}/${after}`);
});

// ---------------------------------------------------------------------------
section('VIC: victory and score');
// ---------------------------------------------------------------------------
safe('VIC-01', () => {
  const { g, p, e } = board(7, false);
  declareWar(g.civs[p]!, g.civs[e]!);
  city(g, p, 2, 2, 3);
  city(g, e, 6, 6, 1);
  const t = g.spawnUnit(p, 'tank', 5, 6);
  g.tryAttack(t, 6, 6);
  check('VIC-01', g.victory?.type === 'conquest' && g.victory.winnerCivId === p, `last rival city taken -> ${g.victory?.type}`);
});
safe('VIC-03', () => {
  const { g, p } = board();
  city(g, p, 2, 2, 3);
  g.year = 2019;
  g.endTurn();
  check('VIC-03', g.victory?.type === 'score', `2020 AD -> ${g.victory?.type} (no Retire command; see VIC-20)`);
});
safe('VIC-04/18', () => {
  const { g, p, e } = board();
  declareWar(g.civs[p]!, g.civs[e]!);
  city(g, p, 6, 6, 1);
  const t = g.spawnUnit(e, 'tank', 5, 6);
  g.tryAttack(t, 6, 6);
  const msg = g.logEntries.some((l) => /eliminated|has fallen/.test(l.text));
  check('VIC-04', !g.civs[p]!.alive && msg, `destroyed civ notice logged`);
  check('VIC-18', g.screen === 'defeat', `player wiped out -> screen ${g.screen}`);
});
safe('VIC-05', () => {
  const { g, p } = board();
  const c = city(g, p, 5, 5, 6);
  c.happy = 0;
  c.content = 6;
  c.unhappy = 0;
  const s0 = computeCivScore(g.civs[p]!, g.cities);
  c.happy = 6;
  c.content = 0;
  const s1 = computeCivScore(g.civs[p]!, g.cities);
  check('VIC-05', s1 - s0 === 6, `6 content -> 6 happy changes score by ${s1 - s0} (spec +6; Epoch scores 10/citizen + 20/city + 5/tech)`);
});
safe('VIC-08', () => {
  const { g, p } = board();
  city(g, p, 5, 5, 3);
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => t !== 'future_tech');
  const s0 = computeCivScore(civ, g.cities);
  civ.techs.push('future_tech');
  const s1 = computeCivScore(civ, g.cities);
  check('VIC-08', s1 - s0 === 5, `Future Tech adds ${s1 - s0} (spec 5 each; Epoch flat 50 once + 5 as a tech)`);
});
safe('VIC-10', () => {
  const { g, p } = board();
  city(g, p, 5, 5, 3);
  const s0 = computeCivScore(g.civs[p]!, g.cities);
  // build3: pollution is charged to the civ whose city radius holds the tile (the old
  // check polluted tiles outside any city radius, which a worldwide count also caught).
  for (let x = 4; x < 8; x++) g.map.tiles[4]![x]!.pollution = true;
  const s1 = computeCivScore(g.civs[p]!, g.cities);
  check('VIC-10', s1 - s0 === -40, `4 polluted tiles in our city radius change score by ${s1 - s0} (spec -40)`);
});

// ---------------------------------------------------------------------------
section('GEN: game setup and difficulty');
// ---------------------------------------------------------------------------
safe('GEN-02', () => {
  const levels = Object.keys(DIFFICULTY_PROFILES);
  check('GEN-02', levels.length === 6, `levels: ${levels.join(', ')} (spec: + Emperor, Deity)`);
});
safe('GEN-03', () => {
  const g = new Game({ mapSize: 'tiny', difficulty: 'king', playerCivId: 0, seed: 7, scenario: 'tiny' });
  g.cities = [];
  g.units = [];
  const civ = g.civs[0]!;
  civ.government = 'monarchy';
  civ.luxRate = 0;
  const c = g.spawnCity(0, 6, 7, 5);
  c.buildings = ['palace'];
  c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  civ.techs = civ.techs.filter((t) => !['radio', 'monotheism'].includes(t));
  const m = mood(g, c);
  check('GEN-03', m.unhappy === 2, `King size-5 city: ${m.content} content / ${m.unhappy} unhappy (spec 2 unhappy)`);
});
safe('GEN-06', () => {
  const g = new Game({ mapSize: 'tiny', difficulty: 'chieftain', playerCivId: 0, seed: 3 });
  const g2 = new Game({ mapSize: 'tiny', difficulty: 'king', playerCivId: 0, seed: 3 });
  check('GEN-06', g.civs[0]!.gold === 50 && g2.civs[0]!.gold === 0, `start gold Chieftain ${g.civs[0]!.gold}, King ${g2.civs[0]!.gold} (spec 50 / 0)`);
});
safe('GEN-07', () => {
  const mk = (d: string) => new Game({ mapSize: 'small', difficulty: d as never, playerCivId: 0, seed: 3 });
  const lo = mk('chieftain');
  const hi = mk('king');
  check('GEN-07', hi.researchCost(hi.civs[0]!) > lo.researchCost(lo.civs[0]!), `first advance: Chieftain ${lo.researchCost(lo.civs[0]!)} vs King ${hi.researchCost(hi.civs[0]!)} beakers`);
});
safe('GEN-09', () => {
  const g = new Game({ mapSize: 'large', difficulty: 'prince', playerCivId: 0, seed: 3, opponents: 7 });
  const seated = g.civs.filter((c) => c.inGame && !c.isBarbarian).length;
  const g1 = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 3, opponents: 1 });
  const seated1 = g1.civs.filter((c) => c.inGame && !c.isBarbarian).length;
  check('GEN-09', seated <= 7 && seated1 >= 3, `seated civs: max ${seated}, min ${seated1} (spec 3..7)`);
});
safe('GEN-18/26', () => {
  check('GEN-18', PLAYABLE_CIVS.length === 21, `${PLAYABLE_CIVS.length} playable civs (spec 21)`);
  const want = ['Carthaginians', 'Sioux'];
  const missing = want.filter((n) => !CIVS.some((c) => c.name === n));
  check('GEN-26', missing.length === 0, `missing: ${missing.join(', ')}; no colour-group exclusivity`);
});

// ---------------------------------------------------------------------------
section('AI: behaviour hooks (sim evidence lives in the audit doc)');
// ---------------------------------------------------------------------------
safe('AI-03', () => {
  const { g, p, e } = board();
  const civ = g.civs[p]!;
  civ.gold = 200;
  const a0 = ensureAttitude(g.civs[e]!, p);
  giftGold(civ, g.civs[e]!, 100);
  check('AI-03', ensureAttitude(g.civs[e]!, p) > a0, `gift raises remembered attitude ${a0} -> ${ensureAttitude(g.civs[e]!, p)}`);
});
safe('AI-09', () => {
  const d = DIFFICULTY_PROFILES as Record<string, { aiProduction: number }>;
  check('AI-09', !!d.emperor && !!d.deity, `AI production mult by level: ${Object.entries(d).map(([k, v]) => `${k} ${v.aiProduction}`).join(', ')} (no Emperor/Deity)`);
});

// ---------------------------------------------------------------------------
section('DIP: diplomacy');
// ---------------------------------------------------------------------------
safe('DIP-02', () => {
  const { g, p, e } = board();
  const a = g.civs[p]!;
  const b = g.civs[e]!;
  declareWar(a, b);
  makeCeasefire(a, b);
  const logs = g.logEntries.length;
  for (let i = 0; i < 16; i++) {
    tickCeasefires(a);
    tickCeasefires(b);
  }
  const st = treatyState(g, a, e);
  check('DIP-02', st === 'none' && g.logEntries.length > logs, `after 16 turns: ${st}; expiry notice logged ${g.logEntries.length > logs}`);
});
safe('DIP-03', () => {
  const { g, p, e } = board();
  const r0 = reputationOf(g, p);
  playerSneakAttack(g, e);
  check('DIP-03', reputationOf(g, p) === r0, `attacking a civ with no treaty: reputation ${r0} -> ${reputationOf(g, p)} (spec: no black mark)`);
});
safe('DIP-06', () => {
  const { g, p, e } = board();
  const a = g.civs[p]!;
  const b = g.civs[e]!;
  a.techs = a.techs.filter((t) => t !== 'mysticism');
  b.techs = b.techs.filter((t) => t !== 'pottery');
  if (!a.techs.includes('pottery')) a.techs.push('pottery');
  if (!b.techs.includes('mysticism')) b.techs.push('mysticism');
  executeProposal(g, p, e, { kind: 'tech-swap', give: 'pottery', take: 'mysticism' });
  check('DIP-06', a.techs.includes('mysticism') && b.techs.includes('pottery'), `tech swap adds one advance to each side`);
});
safe('DIP-09', () => {
  const { g, p, e } = board();
  declareWar(g.civs[p]!, g.civs[e]!);
  executeProposal(g, p, e, { kind: 'ceasefire' });
  const s1 = treatyState(g, g.civs[p]!, e);
  executeProposal(g, p, e, { kind: 'peace' });
  check('DIP-09', s1 === 'ceasefire' && treatyState(g, g.civs[p]!, e) === 'peace', `war -> ${s1} -> ${treatyState(g, g.civs[p]!, e)}`);
});
safe('DIP-10', () => {
  const { g, p, e } = board();
  formAlliance(g.civs[p]!, g.civs[e]!);
  const ally = g.spawnUnit(e, 'spearman', 6, 5);
  const mine = g.spawnUnit(p, 'warrior', 5, 5);
  const ok = g.tryMoveOrAttack(mine, 6, 5);
  const stacked = mine.x === 6 && g.units.includes(ally);
  const war = g.civs[p]!.atWar.includes(e);
  check('DIP-10', stacked && !war, `stepping onto an allied unit: stacked=${stacked}, moved=${ok}, now at war=${war}, ally alive=${g.units.includes(ally)}`);
});
// tune: DIP-11 call to arms, DIP-15 surrender, DIP-22 vendetta, DIP-24/25 greetings.
safe('DIP-11', () => {
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 4, opponents: 3 });
  const [a, c] = g.civs.filter((x) => x.inGame && !x.isBarbarian && x.id !== 0).map((x) => x.id);
  const me = g.civs[0]!;
  const ai = g.civs[a!]!;
  for (const id of [a!, c!]) meet(me, g.civs[id]!);
  meet(ai, g.civs[c!]!);
  executeProposal(g, a!, 0, { kind: 'peace' });
  declareWar(ai, g.civs[c!]!);
  let ev;
  for (let i = 0; i < 40 && !ev; i++) {
    ensureDiplo(g).lastContact[a!] = -100;
    ensureDiplo(g).lastDeal = {};
    aiContactHuman(g, ai, 0);
    ev = pendingEvents(g).find((e) => e.kind === 'request-war');
    pendingEvents(g).length = 0;
  }
  if (ev) pendingEvents(g).push(ev);
  const msg = ev ? resolveDiploEvent(g, ev, true) : '';
  check('DIP-11', !!ev && me.atWar.includes(c!), `request-war from ${ev ? CIVS[ev.from]!.name : '-'} against ${ev ? CIVS[ev.enemyId!]!.name : '-'}; accepted: ${msg.slice(0, 60)}`);
});
safe('DIP-15', () => {
  const { g, p, e } = board();
  const me = g.civs[p]!;
  const ai = g.civs[e]!;
  city(g, p, 3, 3, 8);
  city(g, e, 12, 12, 2);
  for (let i = 0; i < 6; i++) g.spawnUnit(p, 'musketman', 3, 3);
  declareWar(me, ai);
  ensureDiplo(g).warSince[pairKey(p, e)] = g.turn - 80;
  ai.gold = 200;
  ai.techs = [...new Set([...ai.techs, 'astronomy'])];
  me.techs = me.techs.filter((t) => t !== 'astronomy');
  let ev;
  for (let i = 0; i < 60 && !ev; i++) {
    ensureDiplo(g).lastContact[e] = -100;
    ensureDiplo(g).lastDeal = {};
    aiConsiderPeace(g, ai, me, false);
    ev = pendingEvents(g).find((x) => x.kind === 'offer-surrender');
    pendingEvents(g).length = 0;
  }
  const g0 = me.gold;
  if (ev) pendingEvents(g).push(ev);
  if (ev) resolveDiploEvent(g, ev, true);
  check('DIP-15', !!ev && treatyState(g, me, e) === 'ceasefire' && me.gold > g0, `surrender: ${ev ? `${ev.gold} gold + ${(ev.techs ?? []).join(',') || 'no advances'}` : 'none offered'}; now ${treatyState(g, me, e)}, gold ${g0} -> ${me.gold}`);
});
safe('DIP-22', () => {
  const { g, p, e } = board();
  executeProposal(g, e, p, { kind: 'peace' });
  playerSneakAttack(g, e);
  recordWarDeclarationFn(g, p, e, true);
  declareWar(g.civs[p]!, g.civs[e]!);
  const vend = hasVendetta(g, e, p);
  for (let i = 0; i < 60; i++) g.civs[e]!.attitudes[p] = (g.civs[e]!.attitudes[p] ?? 0) * 0.97;
  invalidateDiploCache(g);
  const att = effectiveAttitude(g, e, p);
  check('DIP-22', vend && att <= -40, `treaty broken: vendetta ${vend}; attitude after 60 turns of decay ${att}`);
});
safe('DIP-24/25', () => {
  const { g, p, e } = board();
  meet(g.civs[p]!, g.civs[e]!);
  g.spawnUnit(e, 'nuclear_msl', 10, 10);
  const nuke = meetingGreeting(g, e);
  ensureDiplo(g).reputation[p] = 20;
  invalidateDiploCache(g);
  const rep = meetingGreeting(g, e);
  check('DIP-24', /nuclear weapons/.test(nuke), `greeting: "${nuke}"`);
  check('DIP-25', /word is worthless/.test(rep), `poor-reputation greeting: "${rep}"`);
});
// tune: MAP-20 Oedo years; MAP-26 landmass in tile info.
safe('MAP-20', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  city(g, p, 5, 5, 3);
  civ.techs.push('monarchy');
  const ends: number[] = [];
  for (const start of [1, 2, 3, 4]) {
    g.turn = start;
    civ.government = 'autocracy';
    civ.anarchyTurns = 0;
    startRevolution(civ, 'monarchy');
    let t = start;
    while (civ.anarchyTurns > 0 && t < start + 10) {
      t++;
      tickAnarchy(civ, t);
    }
    ends.push(t);
  }
  const g2 = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 1234, opponents: 3, barbarians: 'raging' });
  for (const c of g2.civs) if (!c.isBarbarian && c.alive) c.techs.push('map_making');
  const orig = g2.rng.chance.bind(g2.rng);
  g2.rng.chance = () => true;
  const off: number[] = [];
  for (let t = 150; t < 158; t++) {
    g2.turn = t;
    if (spawnBarbarians(g2) && t % 4 !== 0) off.push(t);
  }
  g2.rng.chance = orig;
  check('MAP-20', ends.every((t) => t % 4 === 0) && off.length === 0, `anarchy from T1..T4 ends on T${ends.join(', T')}; raids off Oedo years: ${off.length}`);
});
safe('MAP-26', () => {
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 4, opponents: 3 });
  const c = g.units.find((u) => u.typeId === 'settler')!;
  const sea = g.map.tiles.flat().find((t) => t.terrain === 'ocean')!;
  const lm = landmassLabel(g.map, c.x, c.y);
  check('MAP-26', !!lm && /^Landmass \d+$/.test(lm) && landmassLabel(g.map, sea.x, sea.y) === null, `start tile (${c.x},${c.y}): ${lm}; ocean: ${landmassLabel(g.map, sea.x, sea.y)}`);
});
// tune: GEN-16 restart of eliminated players.
safe('GEN-16', () => {
  const run = (noRestart: boolean) => {
    const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 4, opponents: 3, rules: noRestart ? { noRestart: true } : undefined });
    for (let i = 0; i < 20; i++) g.endTurn();
    const victim = g.civs.find((c) => c.alive && !c.isBarbarian && c.id !== 0)!;
    g.cities = g.cities.filter((c) => c.civId !== victim.id);
    g.units = g.units.filter((u) => u.civId !== victim.id);
    const before = new Set(g.civs.filter((c) => c.alive).map((c) => c.id));
    g.checkCivFallen(victim.id);
    const born = g.civs.find((c) => c.alive && !before.has(c.id));
    return { victim, born, settlers: born ? g.units.filter((u) => u.civId === born.id && u.typeId === 'settler').length : 0 };
  };
  const a = run(false);
  const b = run(true);
  check('GEN-16', !!a.born && CIVS[a.born.id]!.group === CIVS[a.victim.id]!.group && a.settlers === 2 && !b.born, `default: ${a.born ? CIVS[a.born.id]!.name + ' rise (' + a.settlers + ' settlers) for the ' + CIVS[a.victim.id]!.name : 'no restart'}; with the rule: ${b.born ? 'restarted' : 'stays gone'}`);
});
// tune: GEN-20 city styles.
safe('GEN-20', () => {
  const cfg = { playerCivId: 0, cityStyle: 'fareast' as const };
  const rome = { id: 0, techs: [] as string[] };
  const japan = { id: 11, techs: [] as string[] };
  const eng = { id: 7, techs: ['industrialization'] };
  const mod = { id: 7, techs: ['industrialization', 'automobile'] };
  const s = [cityStyleOf(cfg, rome), cityStyleOf({ playerCivId: 0 }, rome), cityStyleOf(cfg, japan), cityStyleOf(cfg, eng), cityStyleOf(cfg, mod)];
  check('GEN-20', s.join(',') === 'fareast,classical,fareast,industrial,modern', `player pick / Roman default / Japanese / industrial era / modern era: ${s.join(', ')}`);
});
// tune: MAP-16 / GEN-01 start on a premade world.
safe('MAP-16', () => {
  const a = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 9, opponents: 3 });
  const w = JSON.parse(JSON.stringify(exportWorld(a.map, 'Test world')));
  const b = new Game({ mapSize: 'medium', difficulty: 'prince', playerCivId: 0, seed: 77, opponents: 3, premade: w });
  let diff = 0;
  for (let y = 0; y < a.map.height; y++) {
    for (let x = 0; x < a.map.width; x++) {
      const p = tileAt(a.map, x, y)!;
      const q = tileAt(b.map, x, y)!;
      if (p.terrain !== q.terrain || p.river !== q.river || (p.special ?? null) !== (q.special ?? null)) diff++;
    }
  }
  const settlers = b.units.filter((u) => u.typeId === 'settler').length;
  check('MAP-16', diff === 0 && b.map.width === a.map.width && settlers >= 4 && !b.config.premade && b.config.premadeName === 'Test world', `premade ${w.width}x${w.height}: ${diff} tiles differ; ${settlers} settlers placed; saved as "${b.config.premadeName}"`);
});
safe('DIP-17', () => {
  const { g, p, e } = board();
  ensureDiplo(g).treaties[pairKey(p, e)] = 'peace';
  g.civs[p]!.government = 'monarchy';
  const r0 = reputationOf(g, p);
  const ok = playerSneakAttack(g, e).ok;
  check('DIP-17', ok && reputationOf(g, p) < r0, `attack under peace: reputation ${r0} -> ${reputationOf(g, p)}`);
});
safe('DIP-18', () => {
  const { g, p, e } = board();
  ensureDiplo(g).treaties[pairKey(p, e)] = 'peace';
  g.civs[p]!.government = 'commonwealth';
  const blocked = !playerSneakAttack(g, e).ok;
  declareWar(g.civs[p]!, g.civs[e]!);
  const v = evaluateProposal(g, e, p, { kind: 'ceasefire' });
  check('DIP-18', blocked && v.accept, `Commonwealth: war on treaty partner blocked ${blocked}; cease-fire offer forced ${v.accept}`);
});
safe('DIP-21', () => {
  const { g, p, e } = board();
  ensureDiplo(g).treaties[pairKey(p, e)] = 'peace';
  ensureDiplo(g).reputation[p] = 20; // "Poor"
  g.civs[e]!.attitudes[p] = 100;
  const v = evaluateProposal(g, p, e, { kind: 'alliance' });
  check('DIP-21', !v.accept, `Poor reputation alliance refused: ${!v.accept} ("${v.reason}")`);
});
safe('DIP-28', () => {
  const { g, p, e } = board();
  formAlliance(g.civs[p]!, g.civs[e]!);
  const c = city(g, e, 6, 5, 3);
  const mine = g.spawnUnit(p, 'warrior', 5, 5);
  mine.hp = 5;
  g.tryMoveOrAttack(mine, 6, 5);
  check('DIP-28', mine.x === 6 && c.civId === e, `unit entering allied city: at x=${mine.x}, city owner ${CIVS[c.civId]!.name}, at war=${g.civs[p]!.atWar.includes(e)}`);
});

// ---------------------------------------------------------------------------
section('Build 3: score, wonders, improvements, diplomacy, setup');
// ---------------------------------------------------------------------------
safe('VIC-07/09/11', () => {
  const { g, p } = board();
  city(g, p, 5, 5, 3);
  const civ = g.civs[p]!;
  const base = { pollutedTiles: 0, peaceTurns: 0, barbarians: 'restless' as const };
  const s0 = computeCivScore(civ, g.cities, base);
  const s10 = computeCivScore(civ, g.cities, { ...base, peaceTurns: 10 });
  const s50 = computeCivScore(civ, g.cities, { ...base, peaceTurns: 50 });
  check('VIC-07', s10 - s0 === 30 && s50 - s0 === 100, `peace 10 turns +${s10 - s0}, 50 turns +${s50 - s0} (spec 3/turn, max 100)`);
  civ.space = { structure: 20, component: 2, module: 3, launchedTurn: 1, arrivalTurn: 10, successAtLaunch: 0.5, arrived: true, colonists: 20000 };
  const sp = computeCivScore(civ, g.cities, base) - s0;
  check('VIC-09', sp === 100, `20,000 colonists at 50% success add ${sp} (spec 100 per 10,000 × success)`);
  civ.space = undefined;
  const raging = computeCivScore(civ, g.cities, { ...base, barbarians: 'raging' }) - s0;
  const off = computeCivScore(civ, g.cities, { ...base, barbarians: 'off' }) - s0;
  check('VIC-11', raging === 25 && off === -50, `barbarian setting: raging ${raging}, off ${off} (spec +25 / -50)`);
});
safe('VIC-07 peace counter', () => {
  const { g } = board(7, true);
  const before = g.peaceTurns;
  g.endTurn();
  check('VIC-07 turn', g.peaceTurns === before + 1, `a turn with no fighting adds a peace turn (${before} -> ${g.peaceTurns})`);
});
safe('VIC-12/13/14', () => {
  const { g, p, e } = board(7, false);
  declareWar(g.civs[p]!, g.civs[e]!);
  city(g, p, 2, 2, 3);
  city(g, e, 6, 6, 1);
  g.turn = 300;
  const t = g.spawnUnit(p, 'tank', 5, 6);
  g.tryAttack(t, 6, 6);
  const f = g.victory?.final;
  const bonus = conquestBonus(1, 300);
  check('VIC-12', !!f && f.score === bonus && f.conquestBonus === bonus, `conquest on turn 300: final ${f?.score} (bonus 1000 + 175×1 − 2.5×50 = ${bonus})`);
  const r1 = civilizationRating(400, 'king');
  const r2 = civilizationRating(400, 'deity');
  check('VIC-13', r1 === 100 && r2 > r1 && typeof f?.rating === 'number', `rating: 400 pts King ${r1}%, Deity ${r2}%; end screen rating ${f?.rating}%`);
  check('VIC-14', !!f?.title && rulerTitle(100) !== rulerTitle(0), `title for ${f?.rating}%: ${f?.title}`);
});
safe('VIC-15/20', () => {
  const { g, p } = board();
  city(g, p, 2, 2, 3);
  g.retire();
  const retired = g.victory?.type === 'retired' && typeof g.victory.final?.score === 'number';
  const t0 = g.turn;
  g.endTurn();
  const frozen = g.turn === t0;
  g.continuePlaying();
  g.endTurn();
  check('VIC-20', retired, `Retire ends the game with a score (${g.victory?.message})`);
  check('VIC-15', frozen && g.turn === t0 + 1 && !g.gameOver, `after the end: turns frozen ${frozen}; Continue playing resumes (turn ${t0} -> ${g.turn})`);
});
safe('MAP-19', () => {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 3, opponents: 2 });
  const before = g.advanceYear(1200);
  g.civs[1]!.space = { structure: 5, component: 2, module: 3, launchedTurn: 1, arrivalTurn: 20, successAtLaunch: 1 };
  const after = g.advanceYear(1200);
  check('MAP-19', before === 1210 && after === 1201, `1200 AD steps to ${before}; with a ship in flight to ${after}`);
});
safe('WON-14/18', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 3);
  workOnly(c, [[1, 0], [0, 1], [1, 1]]);
  const s0 = yieldOf(g, c).shields;
  c.buildings.push('ironworks');
  const s1 = yieldOf(g, c).shields;
  civ.techs.push('industrialization');
  const s2 = yieldOf(g, c).shields;
  check('WON-18', s1 - s0 === 4 && s2 === s0, `King Richard's (Ironworks): +${s1 - s0} shields for 3 worked tiles + centre; obsolete with Industrialization -> ${s2}`);
  civ.techs = civ.techs.filter((t) => t !== 'industrialization');
  c.buildings = c.buildings.filter((b) => b !== 'ironworks');
  const sc0 = yieldOf(g, c).science;
  c.buildings.push('great_library');
  check('WON-14', yieldOf(g, c).science === sc0 && bld('great_library').obsoleteBy === 'electricity', `Great Library adds no flat science; obsolete with ${techName(bld('great_library').obsoleteBy)}`);
});
safe('WON-22', () => {
  const { g, p } = board();
  const c = city(g, p, 15, 5, 3);
  const m0 = g.unitMaxMoves(p, 'caravel');
  c.buildings.push('magellan');
  check('WON-22', g.unitMaxMoves(p, 'caravel') === m0 + 2, `ship moves ${m0} -> ${g.unitMaxMoves(p, 'caravel')} with Magellan's (Horizon Fleet)`);
});
safe('WON-25', () => {
  const { g, p } = board();
  g.civs[p]!.luxRate = 0;
  const a = city(g, p, 5, 5, 8);
  a.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  const u0 = mood(g, a).unhappy;
  city(g, p, 12, 12, 3).buildings.push('sun_temple');
  const u1 = mood(g, a).unhappy;
  check('WON-25', u0 - u1 === 2 && bld('sun_temple').cost === 400, `J. S. Bach's (Sun Temple) in another city on the continent: unhappy ${u0} -> ${u1}`);
});
safe('WON-30', () => {
  const { g, p, e } = board();
  const r0 = reputationOf(g, p);
  ensureDiplo(g).reputation[p] = 30;
  const a0 = g.attitudeBreakdown(e, p).total;
  const c = city(g, p, 5, 5, 3);
  c.buildings.push('eiffel');
  g.onWonderCompleted(c, 'eiffel');
  invalidateDiploCache(g);
  const a1 = g.attitudeBreakdown(e, p).total;
  check('WON-30', reputationOf(g, p) >= 90 && a1 > a0, `Eiffel (Iron Lattice Tower): reputation 30 -> ${reputationOf(g, p)} (start ${r0}); rival attitude ${a0} -> ${a1}`);
});
safe('WON-34', () => {
  const { g, p, e } = board();
  city(g, p, 5, 5, 3).buildings.push('united_nations');
  city(g, e, 12, 12, 3);
  g.applyWonderUpkeep(g.civs[p]!);
  const civ = g.civs[p]!;
  civ.government = 'commonwealth';
  let blocks = 0;
  ensureDiplo(g).treaties[pairKey(p, e)] = 'peace';
  for (let t = 0; t < 40; t++) {
    g.turn = 300 + t;
    if (senateBlocksWar(g, civ, e)) blocks++;
  }
  check('WON-34', civ.embassies.includes(e) && blocks > 5 && blocks < 35, `United Nations (Council of Nations): embassy ${civ.embassies.includes(e)}; Assembly blocks war ${blocks}/40 turns (spec ~50%)`);
});
safe('DIP-18 Senate', () => {
  const { g, p, e } = board();
  const civ = g.civs[p]!;
  civ.government = 'senate';
  ensureDiplo(g).treaties[pairKey(p, e)] = 'peace';
  let blocks = 0;
  for (let t = 0; t < 60; t++) {
    g.turn = 400 + t;
    if (senateBlocksWar(g, civ, e)) blocks++;
  }
  check('DIP-18 Senate', blocks > 15 && blocks < 45, `Republic Senate blocks a treaty-breaking war ${blocks}/60 turns (spec ~50%)`);
});
safe('BLD-40/41', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const c = city(g, p, 5, 5, 3);
  // River plains with a road: 2 trade, so +50% shows (1 trade tiles round back down).
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) Object.assign(g.map.tiles[5 + dy!]![5 + dx!]!, { road: true, terrain: 'plains', river: true });
  workOnly(c, [[1, 0], [0, 1], [1, 1]]);
  civ.government = 'monarchy';
  const t0 = yieldOf(g, c);
  c.buildings.push('superhighways');
  const t1 = yieldOf(g, c);
  check('BLD-40', t1.trade + t1.corruption > t0.trade + t0.corruption && bld('superhighways').cost === 200, `Superhighways: road-tile trade ${t0.trade + t0.corruption} -> ${t1.trade + t1.corruption}`);
  c.buildings = c.buildings.filter((b) => b !== 'superhighways');
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) g.map.tiles[5 + dy!]![5 + dx!]!.improvement = 'farmland';
  const f0 = yieldOf(g, c).food;
  c.buildings.push('supermarket');
  const f1 = yieldOf(g, c).food;
  check('BLD-41', f1 > f0 && bld('supermarket').cost === 80, `Supermarket with 3 farmland tiles: food ${f0} -> ${f1}`);
});
safe('DIP-05', () => {
  const { g, p, e } = board();
  const civ = g.civs[p]!;
  civ.met.push(e);
  g.civs[e]!.met.push(p);
  let last = '';
  for (let i = 0; i < 4; i++) last = g.playerPropose(e, { kind: 'alliance' }).reason;
  check('DIP-05', patienceExhausted(g, e) && /patience/i.test(last), `after 4 refused proposals: "${last}"`);
});
safe('DIP-14', () => {
  const { g, p, e } = board();
  ensureDiplo(g).treaties[pairKey(p, e)] = 'peace';
  city(g, p, 12, 12, 3);
  city(g, e, 5, 5, 3);
  g.spawnUnit(p, 'spearman', 6, 6);
  g.spawnUnit(p, 'spearman', 6, 5);
  const inLands = troopsInTerritory(g, p, e).length;
  const n = withdrawTroops(g, p, e);
  check('DIP-14', inLands === 2 && n === 2 && troopsInTerritory(g, p, e).length === 0, `${inLands} units in their lands; withdraw moved ${n} home`);
});
safe('DIP-26', () => {
  const { g, p, e } = board();
  const pc = g.civs[p]!;
  const ec = g.civs[e]!;
  let plain = 0;
  let wall = 0;
  for (const withWall of [false, true]) {
    for (let seed = 1; seed <= 40; seed++) {
      const { g: gg, p: pp, e: ee } = board(seed);
      city(gg, pp, 3, 3, 3).buildings.push(...(withWall ? ['great_wall'] : []));
      declareWar(gg.civs[pp]!, gg.civs[ee]!);
      ensureDiplo(gg).warSince[pairKey(pp, ee)] = gg.turn - 10;
      if (aiConsiderPeace(gg, gg.civs[ee]!, gg.civs[pp]!, false) || pendingEvents(gg).some((x) => x.kind === 'offer-ceasefire')) {
        if (withWall) wall++;
        else plain++;
      }
    }
  }
  void pc;
  void ec;
  void g;
  check('DIP-26', wall > plain, `AI cease-fire offers after 10 turns of war (40 seeds): without Great Wall ${plain}, with ${wall}`);
});
safe('GEN-13/17', () => {
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 4, opponents: 3, opponentCivs: [20, 21], leaderFemale: true });
  const seated = g.civs.filter((c) => c.inGame && !c.isBarbarian).map((c) => c.id);
  const groups = new Set(seated.map((id) => CIVS[id]!.group));
  check('GEN-13', seated.includes(20) && seated.includes(21) && groups.size === seated.length, `picked Carthaginians + Sioux seated: ${seated.join(',')}; one civ per colour group ${groups.size === seated.length}`);
  const g2 = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 4, opponents: 2, leaderName: 'Aurelia' });
  // tune: gendered titles (a Queen, not a King).
  g.civs[0]!.government = 'monarchy';
  g.civs[0]!.anarchyTurns = 0;
  const queen = govTitle(g.civs[0]!);
  check('GEN-17', g.leaderOf(0) === 'Livia' && g2.leaderOf(0) === 'Aurelia' && queen === 'Queen', `female Roman leader ${g.leaderOf(0)} titled ${queen}; custom name ${g2.leaderOf(0)}`);
});
// tune: GEN-19 custom tribe and titles; GEN-28 civ-specific titles.
safe('GEN-19/28', () => {
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 4, opponents: 2, leaderName: 'Aurelia', tribeName: 'Latins', tribeAdjective: 'Latin', customTitles: { monarchy: 'Rex' } });
  g.civs[0]!.government = 'monarchy';
  g.civs[0]!.anarchyTurns = 0;
  const t = govTitle(g.civs[0]!);
  check('GEN-19', CIVS[0]!.name === 'Latins' && CIVS[0]!.adjective === 'Latin' && t === 'Rex' && g.leaderOf(0) === 'Aurelia', `tribe ${CIVS[0]!.name}/${CIVS[0]!.adjective}, Monarchy title ${t}, leader ${g.leaderOf(0)}`);
  const japan = { ...g.civs[11]!, government: 'monarchy' as const, anarchyTurns: 0 };
  const egypt = { ...g.civs[1]!, government: 'monarchy' as const, anarchyTurns: 0 };
  const rome = { ...g.civs[0]!, customTitles: undefined, government: 'commonwealth' as const };
  check('GEN-28', govTitle(japan) === 'Shogun' && govTitle(egypt) === 'Pharaoh' && govTitle(rome) === 'President', `Japanese Monarchy ${govTitle(japan)}, Egyptian ${govTitle(egypt)}, Roman Democracy ${govTitle(rome)}`);
  applyTribeNames({ playerCivId: -1 });
});
safe('GEN-14', () => {
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 4, opponents: 2, rules: { accelerated: true } });
  const settlers = g.units.filter((u) => u.civId === 0 && u.typeId === 'settler').length;
  check('GEN-14', settlers >= 3 && g.civs[0]!.techs.length >= 4, `Accelerated Startup: ${settlers} settlers, ${g.civs[0]!.techs.length} advances`);
});

// ---------------------------------------------------------------------------
section('gaps2 re-audit: effects of rows once PARTIAL/MISSING');
// ---------------------------------------------------------------------------
safe('BLD-06/28', () => {
  const { g, p } = board();
  const c = city(g, p, 15, 5, 4);
  c.buildings.push('airport', 'port');
  const f = g.spawnUnit(p, 'fighter', 15, 5);
  const s = g.spawnUnit(p, 'destroyer', 15, 5);
  f.hp = 3;
  s.hp = 3;
  g.endTurn();
  check('BLD-06', f.veteran === 1 && f.hp === f.maxHp && bld('airport').cost === 160, `Airport: fighter veteran ${f.veteran}, repaired to ${f.hp}/${f.maxHp} in one turn (airlift: A2 MOVE-11b)`);
  check('BLD-28', s.veteran === 1 && s.hp === s.maxHp && !!bld('port').requiresCoast, `Port Facility: destroyer veteran ${s.veteran}, repaired to ${s.hp}/${s.maxHp}; coastal only`);
});
safe('BLD-08/39', () => {
  const c = { buildings: ['marketplace'] } as unknown as City;
  const m = taxBonusPct(c);
  c.buildings.push('bank');
  const b = taxBonusPct(c);
  c.buildings.push('stock_exchange');
  const x = taxBonusPct(c);
  const bankNoMkt = taxBonusPct({ buildings: ['bank', 'stock_exchange'] } as unknown as City);
  check('BLD-08', m === 50 && b === 100 && bld('bank').needs === 'marketplace', `tax+lux bonus: Marketplace +${m}%, +Bank +${b}% (Bank needs Marketplace; alone +${bankNoMkt}%)`);
  check('BLD-39', x === 150 && bld('stock_exchange').needs === 'bank', `+Stock Exchange +${x}% (needs Bank)`);
});
safe('BLD-15b', () => {
  const { g, p, e } = board();
  const c = city(g, e, 8, 8, 5);
  g.spawnUnit(e, 'warrior', 8, 8);
  const civ = g.civs[e]!;
  const c0 = inciteCost(c, civ);
  c.buildings.push('courthouse');
  const c1 = inciteCost(c, civ);
  civ.government = 'commonwealth';
  civ.anarchyTurns = 0;
  const pc = city(g, p, 4, 4, 6);
  g.civs[p]!.government = 'commonwealth';
  g.civs[p]!.luxRate = 0;
  pc.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  const u0 = mood(g, pc);
  pc.buildings.push('courthouse');
  const u1 = mood(g, pc);
  const better = u1.happy > u0.happy || u1.unhappy < u0.unhappy;
  check('BLD-15', c1 >= c0 * 2 - 1 && better, `incite cost ${c0} -> ${c1} with courthouse; Democracy mood better with courthouse: ${better}`);
});
safe('BLD-19/24/29/38', () => {
  const plant = (id: string) => shieldBonusPct({ buildings: ['factory', id] } as unknown as City, false);
  const noFactory = shieldBonusPct({ buildings: ['power_plant'] } as unknown as City, false);
  const pol = (b: string[]) => cityPollution({ buildings: ['factory', ...b], size: 1 } as unknown as City, 60).industry;
  const base = pol([]);
  check('BLD-29', plant('power_plant') === 50 && noFactory === 0 && bld('power_plant').needs === 'factory', `Factory+Power Plant +${plant('power_plant')}% (needs Factory; without +${noFactory}%)`);
  check('BLD-19', plant('hydro_plant') === 50 && pol(['hydro_plant']) === Math.floor(base / 2), `Hydro +${plant('hydro_plant')}%; factory pollution ${base} -> ${pol(['hydro_plant'])}`);
  check('BLD-38', plant('solar_plant') === 50 && pol(['solar_plant']) === 0, `Solar +${plant('solar_plant')}%; factory pollution ${base} -> ${pol(['solar_plant'])} (and slows warming: game.ts solar count)`);
  // Nuclear Plant: as Hydro, but melts down in disorder until Fusion Power.
  const { g, p } = board();
  const c = city(g, p, 6, 6, 8);
  c.buildings.push('factory', 'nuclear_plant');
  let melted = 0;
  for (let i = 0; i < 12 && c.buildings.includes('nuclear_plant'); i++) melted += checkMeltdowns(g, g.civs[p]!, () => true).length;
  const c2 = city(g, p, 10, 10, 8);
  c2.buildings.push('factory', 'nuclear_plant');
  g.civs[p]!.techs.push('fusion_power');
  const safeFusion = checkMeltdowns(g, g.civs[p]!, () => true).length === 0;
  check('BLD-24', plant('nuclear_plant') === 50 && pol(['nuclear_plant']) === Math.floor(base / 2) && melted === 1 && safeFusion, `Nuclear +${plant('nuclear_plant')}%; meltdown in disorder: ${melted === 1}; none after Fusion Power: ${safeFusion}`);
});
safe('BLD-21', () => {
  const f = shieldBonusPct({ buildings: ['factory'] } as unknown as City, false);
  const m = shieldBonusPct({ buildings: ['factory', 'mfg_plant'] } as unknown as City, false);
  const mp = shieldBonusPct({ buildings: ['factory', 'mfg_plant', 'power_plant'] } as unknown as City, false);
  const alone = shieldBonusPct({ buildings: ['mfg_plant'] } as unknown as City, false);
  check('BLD-21', m > f && mp === 100 && alone === 0 && bld('mfg_plant').needs === 'factory', `Factory +${f}%, +Mfg Plant +${m}%, +plant +${mp}% (Civ II rules.txt: 25/25 + 25/25); Mfg alone +${alone}%`);
});
safe('BLD-31/43', () => {
  check('BLD-31', bld('research_lab').needs === 'university' && bld('university').needs === 'library', `Research Lab needs University; University needs Library (+50% each: BLD-20/43 above)`);
  check('BLD-43b', bld('university').cost === 160, `University cost ${bld('university').cost}`);
});
safe('BLD-33', () => {
  const { g, p, e } = board();
  const c = city(g, e, 8, 8, 5);
  c.buildings.push('sdi');
  const near = sdiGuard(g, p, 10, 10);
  const far = sdiGuard(g, p, 12, 12);
  const d = g.spawnUnit(e, 'musketman', 8, 8);
  const m = g.spawnUnit(p, 'cruise_missile', 9, 9);
  const s1 = combatStrengths(m, d, g.map.tiles[8]![8]!, c).defense;
  c.buildings = c.buildings.filter((b) => b !== 'sdi');
  const s0 = combatStrengths(m, d, g.map.tiles[8]![8]!, c).defense;
  check('BLD-33', !!near && !far && Math.abs(s1 / s0 - 2) < 0.01, `SDI guards 3 tiles (2 away ${!!near}, 4 away ${!!far}); missile defence x${(s1 / s0).toFixed(2)}`);
});
safe('BLD-42b', () => {
  const d = unhappyDelta('temple', ['mysticism']);
  const { g, p } = board();
  const civ = g.civs[p]!;
  civ.techs = civ.techs.filter((t) => !['mysticism', 'polytheism'].includes(t));
  civ.luxRate = 0;
  const c = city(g, p, 5, 5, 8);
  c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
  const a = mood(g, c).unhappy;
  c.buildings.push('temple');
  const t = a - mood(g, c).unhappy;
  const o = city(g, p, 10, 10, 1);
  o.buildings.push('oracle');
  const withOracle = a - mood(g, c).unhappy;
  check('BLD-42', d === 2 && withOracle === t * 2, `temple calms ${t}; with Mysticism ${d}; with the Oracle ${withOracle} (doubled)`);
});
safe('WON-05', () => {
  const { g, p, e } = board();
  const c = city(g, e, 8, 8, 1);
  c.buildings.push('pyramids');
  const mine = city(g, p, 4, 4, 3);
  g.civs[p]!.techs.push('bronze_working', 'masonry');
  g.destroyCity(c, `${c.name} was destroyed.`, [p, e]);
  const lost = g.lostWonders.includes('pyramids');
  const refuse = g.worldProductionBlock(mine, 'pyramids');
  const store = new Map<string, string>();
  const prevLs = (globalThis as any).localStorage;
  (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } };
  let back: Game | null = null;
  let old: Game | null = null;
  try {
    g.save();
    back = Game.tryLoad();
    const data = g.serialize() as Record<string, unknown>;
    delete data.lostWonders;
    store.clear();
    saveGame(data);
    old = Game.tryLoad();
  } finally {
    (globalThis as any).localStorage = prevLs;
  }
  if (!back || !old) throw new Error('save round-trip failed');
  check('WON-05', lost && !!refuse && back.lostWonders.includes('pyramids') && Array.isArray(old.lostWonders) && old.lostWonders.length === 0, `destroyed city's wonder lost: ${lost}; rebuild refused: "${refuse}"; persisted: ${back.lostWonders.join(',')}; old save loads: ${Array.isArray(old.lostWonders)}`);
});
safe('WON-33', () => {
  const { g, p, e } = board();
  const c = city(g, p, 4, 4, 5);
  g.civs[p]!.techs.push('rocketry');
  const before = g.worldProductionBlock(c, 'nuclear_msl');
  const r = city(g, e, 10, 10, 3);
  r.buildings.push('manhattan');
  const after = g.worldProductionBlock(c, 'nuclear_msl');
  check('WON-33', !!before && !after && bld('manhattan').cost === 600, `Nuclear Missile before Manhattan (rival's): "${before}"; after: ${after ?? 'allowed'}`);
});
safe('TER-15', () => {
  const { g, p, e } = board();
  const t = g.map.tiles[8]![8]!;
  t.terrain = 'hills';
  const c = city(g, e, 8, 8, 3);
  const d = g.spawnUnit(e, 'spearman', 8, 8);
  const a = g.spawnUnit(p, 'legion', 7, 8);
  const inCity = combatStrengths(a, d, t, c);
  const field = combatStrengths(a, d, t, undefined);
  const ratio = inCity.defense / field.defense;
  check('TER-15', HILL_CITY_BONUS === 1.5 && Math.abs(ratio - 1.5 * 1.5) < 0.05 && inCity.notes.some((n) => n.startsWith('hill city')), `hill city defence x${ratio.toFixed(2)} vs fortified-free field x1 (fortified x1.5, hill city x1.5); hills terrain x${TERRAIN_YIELD.hills.defense}`);
});
safe('GEN-08', () => {
  const run = (difficulty: 'chieftain' | 'prince') => {
    const g = new Game({ mapSize: 'tiny', difficulty, playerCivId: 0, seed: 7, scenario: 'tiny' });
    const e = g.civs.find((c) => c.id !== 0 && !c.isBarbarian && c.alive)!.id;
    const r0 = reputationOf(g, 0);
    g.spyIncident(0, e);
    return reputationOf(g, 0) - r0;
  };
  const chief = run('chieftain');
  const prince = run('prince');
  check('GEN-08', chief === 0 && prince < 0, `incident reputation change: Chieftain ${chief}, Prince ${prince}`);
});
safe('TECH-60', () => {
  const { g, p } = board();
  const civ = g.civs[p]!;
  const risk = () => {
    let lost = 0;
    for (let i = 0; i < 400; i++) {
      const u = g.spawnUnit(p, 'trireme', 17, 10);
      g.endOfTurnHazards(p);
      if (!g.units.includes(u)) lost++;
      else g.removeUnit(u);
    }
    return lost / 400;
  };
  // Open ocean far from land (x >= 16 is ocean on the board).
  civ.techs = civ.techs.filter((t) => t !== 'seafaring' && t !== 'navigation');
  const r0 = risk();
  civ.techs.push('seafaring');
  const r1 = risk();
  civ.techs.push('navigation');
  const r2 = risk();
  check('TECH-60', r0 > r1 && r1 > r2 && r2 > 0, `trireme loss out of sight of land: ${r0.toFixed(2)} -> Seafaring ${r1.toFixed(2)} -> Navigation ${r2.toFixed(2)}`);
});

// ---------------------------------------------------------------------------
console.log(`\nA3 checks: ${pass} PASS, ${fail} FAIL (FAIL = spec gap, see docs/spec/audit/A3.md)`);
if (process.env.STRICT && fail > 0) process.exit(1);
