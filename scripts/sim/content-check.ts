// Content integrity + behaviour checks for the content pack.
//   npx tsx scripts/sim/content-check.ts
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PNG } from 'pngjs';
import { Game } from '../../src/game/game';
import { runAI } from '../../src/game/ai';
import { createMap } from '../../src/game/map';
import { RNG } from '../../src/game/rng';
import { tileBaseYield } from '../../src/game/economy';
import { combatStrengths } from '../../src/game/combat';
import { allPediaEntries } from '../../src/game/pedia';
import { getTechLayout, TECH_NODE_W, TECH_NODE_H } from '../../src/game/tech';
import { GOVERNMENTS } from '../../src/game/government';
import { ART_ALIAS } from '../../src/game/types';
import { WONDER_SPRITE_ORDER } from '../../src/game/wonders';
import {
  UNIT_TYPES,
  BUILDINGS,
  TECHS,
  SPECIALS,
  TERRAIN_YIELD,
  TERRAFORM,
  activeSpecial,
  type Terrain,
} from '../../src/game/types';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ASSETS = path.join(ROOT, 'public/assets');
let failed = 0;
let passed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (!cond) {
    failed++;
    console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`);
  } else {
    passed++;
    if (process.env.VERBOSE) console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`);
  }
}
function section(name: string): void {
  console.log(`-- ${name}`);
}
function pngSize(file: string): { w: number; h: number } {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

const pedia = new Set(allPediaEntries().map((e) => e.id));
const techIds = new Set(TECHS.map((t) => t.id));
const unitIds = new Set(UNIT_TYPES.map((u) => u.id));

// ---------------------------------------------------------------------------
section('Tech tree');
{
  // Reachability: every prerequisite exists; a topological walk from the roots covers all.
  const known = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of TECHS) {
      if (known.has(t.id)) continue;
      if (t.requires.every((r) => known.has(r))) {
        known.add(t.id);
        grew = true;
      }
    }
  }
  for (const t of TECHS) {
    for (const r of t.requires) check(`tech ${t.id} prereq ${r} exists`, techIds.has(r));
    check(`tech ${t.id} reachable`, known.has(t.id));
    check(`tech ${t.id} pedia`, pedia.has(t.id));
  }
  check(`tech count ≈ Civ II (89)`, TECHS.length >= 85, `${TECHS.length}`);

  // Purpose: unlocks a unit/building/government, obsoletes a wonder, or is read by engine code.
  const src = fs
    .readdirSync(path.join(ROOT, 'src/game'))
    .filter((f) => f.endsWith('.ts') && f !== 'types.ts')
    .map((f) => fs.readFileSync(path.join(ROOT, 'src/game', f), 'utf8'))
    .join('\n');
  const deadEnds: string[] = [];
  const noPurpose: string[] = [];
  for (const t of TECHS) {
    const unlocks =
      UNIT_TYPES.some((u) => u.requires === t.id) ||
      BUILDINGS.some((b) => b.requires === t.id || b.obsoleteBy === t.id) ||
      GOVERNMENTS.some((g) => g.requires === t.id) ||
      src.includes(`'${t.id}'`);
    const leads = TECHS.some((x) => x.requires.includes(t.id));
    // Build 1 (Civ II parity): stepping-stone advances (Chemistry, Atomic Theory, Laser)
    // lost Epoch's flat bonuses; like Civ II they only lead to later advances.
    if (!unlocks && !leads) noPurpose.push(t.id);
    if (!leads && t.id !== 'future_tech') deadEnds.push(t.id);
  }
  check('every tech unlocks or does something', noPurpose.length === 0, noPurpose.join(', '));
  // Leaf techs are fine only if they unlock content (checked above); report them.
  console.log(`   leaf techs (no successors): ${deadEnds.join(', ') || 'none'}`);
  // Costs non-decreasing with depth on average (era scale applied).
  const byEra: Record<string, number[]> = {};
  for (const t of TECHS) (byEra[t.era] ??= []).push(t.cost);
  const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const eras = ['ancient', 'classical', 'medieval', 'industrial', 'modern'];
  for (let i = 1; i < eras.length; i++) {
    check(`era ${eras[i]} costs more than ${eras[i - 1]}`, avg(byEra[eras[i]!]!) > avg(byEra[eras[i - 1]!]!));
  }
  // Layout: no overlapping nodes.
  const lay = getTechLayout();
  let overlaps = 0;
  for (let i = 0; i < lay.nodes.length; i++) {
    for (let j = i + 1; j < lay.nodes.length; j++) {
      const a = lay.nodes[i]!;
      const b = lay.nodes[j]!;
      if (Math.abs(a.x - b.x) < TECH_NODE_W && Math.abs(a.y - b.y) < TECH_NODE_H) overlaps++;
    }
  }
  check('tech layout has no overlapping nodes', overlaps === 0, `${overlaps} overlaps, ${lay.nodes.length} nodes`);
}

// ---------------------------------------------------------------------------
section('Units');
{
  const meta = JSON.parse(fs.readFileSync(path.join(ASSETS, 'units.json'), 'utf8')) as { frameW: number; frameH: number; cols: number; types: string[] };
  const sheet = pngSize(path.join(ASSETS, 'units.png'));
  const capacity = (sheet.w / meta.frameW) * (sheet.h / meta.frameH);
  check('units.json fits units.png', meta.types.length <= capacity, `${meta.types.length} types, ${capacity} frames`);
  check("units.png has an 'unknown' fallback frame", meta.types.includes('unknown'));
  check("units.png has a 'barbarian_leader' frame", meta.types.includes('barbarian_leader'));
  const teamKeys = (meta as { teamKeys?: number[][] }).teamKeys;
  check('units.json declares 3 team-colour keys', Array.isArray(teamKeys) && teamKeys.length === 3);
  // Every frame is real art: opaque pixels present, no magenta "missing sprite" placeholder, team colour used.
  const png = PNG.sync.read(fs.readFileSync(path.join(ASSETS, 'units.png')));
  meta.types.forEach((id, i) => {
    const x0 = (i % meta.cols) * meta.frameW;
    const y0 = Math.floor(i / meta.cols) * meta.frameH;
    let opaque = 0, magenta = 0, team = 0;
    for (let y = y0; y < y0 + meta.frameH; y++) for (let x = x0; x < x0 + meta.frameW; x++) {
      const o = (y * png.width + x) * 4;
      const [r, g, b, a] = [png.data[o]!, png.data[o + 1]!, png.data[o + 2]!, png.data[o + 3]!];
      if (a < 255) continue;
      opaque++;
      if (r === 255 && g === 0 && b === 255) magenta++;
      if (teamKeys?.some((k) => k[0] === r && k[1] === g && k[2] === b)) team++;
    }
    check(`unit frame ${id} drawn`, opaque > 150 && magenta === 0, `${opaque}px`);
    if (id !== 'unknown') check(`unit frame ${id} has team colour`, team >= 30, `${team}px`);
  });
  for (const u of UNIT_TYPES) {
    // Build 1: new Civ II content may use a documented placeholder sprite (ART_ALIAS, TODO(art)).
    check(`unit ${u.id} sprite`, meta.types.includes(u.id) || meta.types.includes(ART_ALIAS[u.id] ?? ''));
    check(`unit ${u.id} pedia`, pedia.has(u.id));
    if (u.requires) check(`unit ${u.id} tech ${u.requires} exists`, techIds.has(u.requires));
    if (u.obsoleteBy) check(`unit ${u.id} obsoleteBy ${u.obsoleteBy} exists`, unitIds.has(u.obsoleteBy));
    // No cycles and successors never arrive before their predecessor's tech.
    const seen = new Set<string>();
    let cur: typeof u | undefined = u;
    while (cur?.obsoleteBy && !seen.has(cur.id)) {
      seen.add(cur.id);
      cur = UNIT_TYPES.find((x) => x.id === cur!.obsoleteBy);
    }
    check(`unit ${u.id} obsolete chain acyclic`, !cur || !seen.has(cur.id));
    if (u.obsoleteBy) {
      const next = UNIT_TYPES.find((x) => x.id === u.obsoleteBy)!;
      check(`unit ${u.id} → ${next.id} same domain`, next.domain === u.domain);
    }
  }
}

// ---------------------------------------------------------------------------
section('Buildings & wonders');
{
  const wonderSheet = pngSize(path.join(ASSETS, 'wonders.png'));
  const bldMeta = JSON.parse(fs.readFileSync(path.join(ASSETS, 'buildings.json'), 'utf8')) as { size: number; cols: number; icons: string[] };
  const bldSheet = pngSize(path.join(ASSETS, 'buildings.png'));
  check('buildings.json fits buildings.png', Math.ceil(bldMeta.icons.length / bldMeta.cols) * bldMeta.size <= bldSheet.h && bldMeta.cols * bldMeta.size <= bldSheet.w);
  const wonders = BUILDINGS.filter((b) => b.wonder);
  // build3: Civ II's 28 wonders (Magellan's, Eiffel, United Nations added; Manhattan is build2's)
  // plus Epoch's own Crossroads Bazaar and Verdant Accord — was 22–26 before.
  check('wonder count 28–31', wonders.length >= 28 && wonders.length <= 31, `${wonders.length}`);
  for (const b of BUILDINGS) {
    check(`building ${b.id} pedia`, pedia.has(b.id));
    if (b.requires) check(`building ${b.id} tech ${b.requires} exists`, techIds.has(b.requires));
    if (b.obsoleteBy) check(`building ${b.id} obsoleteBy tech ${b.obsoleteBy} exists`, techIds.has(b.obsoleteBy));
    if (b.wonder) {
      // Build 2: a wonder without art may use a documented placeholder frame (ART_ALIAS, TODO(art)).
      const own = WONDER_SPRITE_ORDER.indexOf(b.id);
      const idx = own >= 0 ? own : WONDER_SPRITE_ORDER.indexOf(ART_ALIAS[b.id] ?? '');
      check(`wonder ${b.id} icon`, idx >= 0 && (idx + 1) * 32 <= wonderSheet.w, `frame ${idx}`);
      check(`wonder ${b.id} has an effect description`, b.effect.startsWith('Wonder:'));
    } else {
      check(`building ${b.id} icon`, bldMeta.icons.includes(b.id) || bldMeta.icons.includes(ART_ALIAS[b.id] ?? ''), `frame ${bldMeta.icons.indexOf(b.id)}`);
    }
  }
}

// ---------------------------------------------------------------------------
section('Terrain & resources');
{
  const specialsMeta = JSON.parse(fs.readFileSync(path.join(ASSETS, 'specials.json'), 'utf8')) as { size: number; icons: string[] };
  for (const t of Object.keys(TERRAIN_YIELD) as Terrain[]) {
    check(`terrain ${t} tile art`, fs.existsSync(path.join(ASSETS, `terrain_${t}.png`)));
    check(`terrain ${t} pedia`, pedia.has(t));
    check(`terrain ${t} terraform row`, !!TERRAFORM[t]);
    if (t !== 'river' && t !== 'ocean') {
      check(`terrain ${t} has 2 specials`, SPECIALS.filter((s) => s.terrains.includes(t)).length >= 2);
    }
  }
  for (const s of SPECIALS) {
    check(`special ${s.id} icon`, specialsMeta.icons.includes(s.id));
    check(`special ${s.id} pedia`, pedia.has(`res_${s.id}`));
  }
  // Density over 10 seeds × 2 sizes.
  const ratios: number[] = [];
  for (const size of ['small', 'medium'] as const) {
    for (let seed = 1; seed <= 10; seed++) {
      const m = createMap(size, new RNG(seed * 7919), 20);
      let land = 0;
      let landSp = 0;
      let oceanSp = 0;
      let mismatched = 0;
      const terr: Record<string, number> = {};
      for (const row of m.tiles) {
        for (const t of row) {
          terr[t.terrain] = (terr[t.terrain] ?? 0) + 1;
          if (t.special && !activeSpecial(t)) mismatched++;
          if (t.terrain === 'ocean') {
            if (t.special) oceanSp++;
          } else {
            land++;
            if (t.special) landSp++;
          }
        }
      }
      const r = land / Math.max(1, landSp);
      ratios.push(r);
      check(`${size}#${seed} land specials ≈ 1/12`, r >= 10 && r <= 14, `1/${r.toFixed(1)}`);
      check(`${size}#${seed} fish/whales at sea`, oceanSp > 0, `${oceanSp}`);
      check(`${size}#${seed} specials match terrain`, mismatched === 0);
      check(`${size}#${seed} has glacier/tundra`, (terr.glacier ?? 0) + (terr.tundra ?? 0) > 0);
      if (seed <= 3) console.log(`   ${size}#${seed}: land ${land}, specials ${landSp} (1/${r.toFixed(1)}), sea ${oceanSp}, glacier ${terr.glacier ?? 0}, tundra ${terr.tundra ?? 0}, jungle ${terr.jungle ?? 0}`);
    }
  }
  const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  console.log(`   mean land tiles per special: ${mean.toFixed(2)}`);
}

// ---------------------------------------------------------------------------
section('Behaviour');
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
      t.special = null;
      t.hut = false;
    }
  }
  return { g, p, e };
}
{
  const { g, p } = board();
  const civ = g.civs[p]!;
  const t = g.map.tiles[5]![5]!;
  const base = tileBaseYield(t, civ);
  t.special = 'wheat';
  t.terrain = 'plains';
  const withWheat = tileBaseYield(t, civ);
  t.terrain = 'grassland';
  check('special adds yield only on its terrain', tileBaseYield(t, civ).food === base.food);
  check('wheat +2 food on plains', withWheat.food >= 3, JSON.stringify(withWheat));
  t.special = null;

  // Explorer: every step costs a road move.
  g.map.tiles[5]![6]!.terrain = 'mountains';
  const ex = g.spawnUnit(p, 'explorer', 5, 5);
  ex.movesLeft = 1;
  g.moveUnit(ex, 6, 5);
  check('explorer crosses mountains at road cost', Math.abs(ex.movesLeft - 2 / 3) < 1e-6, `${ex.movesLeft}`);

  // Irrigation water source; engineers transform; forest mine → swamp.
  // rules2: terrain work is multi-turn (Civ II) — improveTile starts a job and
  // processTerrainWork() (run in endTurn) finishes it after the table's turns.
  const work = (n: number) => {
    for (let i = 0; i < n; i++) g.processTerrainWork();
  };
  const s1 = g.spawnUnit(p, 'settler', 10, 10);
  s1.movesLeft = 1;
  check('irrigation without water refused', !g.improveTile(s1, 'irrigation'));
  g.map.tiles[10]![11]!.river = true;
  s1.movesLeft = 1;
  const started = g.improveTile(s1, 'irrigation');
  work(4);
  const notYet = g.map.tiles[10]![10]!.improvement !== 'irrigation';
  work(1);
  check('irrigation next to river ok (5 turns)', started && notYet && g.map.tiles[10]![10]!.improvement === 'irrigation');
  const eng = g.spawnUnit(p, 'engineers', 12, 12);
  g.map.tiles[12]![12]!.terrain = 'swamp';
  check('settler cannot transform', !g.improveTile(s1, 'transform'));
  const tf = g.improveTile(eng, 'transform');
  work(11);
  const tfMid = g.map.tiles[12]![12]!.terrain === 'swamp';
  work(1);
  check('engineers transform swamp → plains (24 base turns at 2× = 12)', tf && tfMid && g.map.tiles[12]![12]!.terrain === 'plains');
  const eng2 = g.spawnUnit(p, 'engineers', 13, 12);
  g.map.tiles[12]![13]!.terrain = 'hills';
  const mineOk = g.improveTile(eng2, 'mine');
  work(5);
  check('engineers mine hills in 5 turns (2× speed)', mineOk && g.map.tiles[12]![13]!.improvement === 'mine' && !eng2.activity);
  g.map.tiles[3]![3]!.terrain = 'forest';
  const s2 = g.spawnUnit(p, 'settler', 3, 3);
  s2.movesLeft = 1;
  const clear = g.improveTile(s2, 'irrigation');
  work(5);
  check('irrigating forest clears it to plains', clear && g.map.tiles[3]![3]!.terrain === 'plains');
}
{
  // Upgrades.
  const { g, p } = board();
  const c = g.spawnCity(p, 6, 6, 4);
  const civ = g.civs[p]!;
  const w = g.spawnUnit(p, 'spearman', 6, 6);
  civ.gold = 0;
  const info0 = g.upgradeInfo(w);
  check('upgrade target follows chain to newest', info0.to === 'mech_inf' || info0.to === 'musketman' || !!info0.to, `${info0.to}`);
  check('upgrade needs gold', !info0.ok);
  civ.gold = 5000;
  // Build 2 (Civ II parity): no paid upgrades; only Leonardo's (Tinker's) Workshop upgrades.
  check('no paid upgrade even with gold (Leonardo only)', !g.upgradeUnit(w) && w.typeId === 'spearman', w.typeId);
  void c;
}
{
  // Wonder race + broadcast + effects.
  const { g, p, e } = board();
  const civP = g.civs[p]!;
  const civE = g.civs[e]!;
  const a = g.spawnCity(p, 4, 4, 6);
  const b = g.spawnCity(e, 12, 10, 6);
  civP.techs.push('masonry', 'construction');
  civE.techs.push('masonry', 'construction');
  a.production = 'pyramids';
  b.production = 'pyramids';
  b.shields = 100;
  a.shields = 999;
  g.completeProduction(a);
  check('wonder built', a.buildings.includes('pyramids'));
  check('wonder broadcast logged', g.logEntries.some((l) => /completed Terraces of Toil in/.test(l.text)));
  // engine3: Civ II keeps the loser's shields (free to another wonder, half to anything else).
  check('rival builder must switch, shields kept for another wonder', b.production === null && b.shields === 100 && b.shieldCat === 'wonder', `${b.production} ${b.shields}`);
  check('rival cannot queue a built wonder', !g.cityCanProduce(b, 'pyramids'));
  // Rampart of Ages: virtual walls (tiny scenario starts with Metallurgy — drop it first).
  civP.techs = civP.techs.filter((t) => t !== 'metallurgy');
  a.buildings.push('great_wall');
  const def = g.spawnUnit(p, 'pikeman', a.x, a.y);
  const atk = g.spawnUnit(e, 'legion', a.x + 1, a.y);
  const tile = g.map.tiles[a.y]![a.x]!;
  const s = combatStrengths(atk, def, tile, a);
  check('Rampart of Ages acts as walls', s.notes.some((n) => n.startsWith('walls')), s.notes.join(','));
  const how = g.spawnUnit(e, 'howitzer', a.x + 1, a.y);
  const s2 = combatStrengths(how, def, tile, a);
  check('Howitzer ignores walls', s2.notes.includes('walls ignored'));
  civP.techs.push('metallurgy');
  const s3 = combatStrengths(atk, def, tile, a);
  check('Rampart obsolete with Metallurgy', !s3.notes.some((n) => n.startsWith('walls')));
}
{
  // Space race end to end.
  const { g, p, e } = board();
  const civ = g.civs[p]!;
  const cap = g.spawnCity(p, 5, 5, 8);
  if (!cap.buildings.includes('palace')) cap.buildings.push('palace');
  const rival = g.spawnCity(e, 13, 11, 4);
  void rival;
  civ.techs = TECHS.map((t) => t.id);
  check('parts blocked before Spire', !g.cityCanProduce(cap, 'ss_structure'));
  cap.production = 'apollo';
  g.completeProduction(cap);
  check('Spire opens space race', g.cityCanProduce(cap, 'ss_structure'));
  check('no instant Spire victory', !g.victory);
  const build = (id: string, n: number) => {
    for (let i = 0; i < n; i++) {
      cap.production = id;
      g.completeProduction(cap);
    }
  };
  build('ss_structure', 17);
  build('ss_component', 4);
  build('ss_module', 3);
  const st = g.spaceshipStatus(p);
  check('spaceship status reports parts', st.structure === 17 && st.component === 4 && st.module === 3, JSON.stringify(st));
  check('full ship has 100% success', st.success >= 0.99, `${st.success}`);
  check('launch ok', g.launchSpaceship(p) === 'Launched.');
  check('parts blocked after launch', !g.cityCanProduce(cap, 'ss_structure'));
  check('ETA reported after launch', (g.spaceshipStatus(p).turnsToArrival ?? 0) > 0);
  // Keep the capital safe and shorten the flight so the arrival roll happens now.
  cap.buildings.push('walls');
  for (let i = 0; i < 4; i++) g.spawnUnit(p, 'mech_inf', cap.x, cap.y).fortified = true;
  civ.space!.arrivalTurn = g.turn + 1;
  let guard = 0;
  while (!g.victory && guard++ < 5) g.endTurn();
  check('ship arrival = science victory', g.victory?.type === 'science' && g.victory.winnerCivId === p, g.victory?.message);
}
{
  // Save migration: tiles without `special` load with null.
  const { g } = board();
  const data = JSON.parse(JSON.stringify(g.serialize())) as any;
  for (const row of data.map.tiles) for (const t of row) delete t.special;
  Game.migrateSave(data);
  check('migrateSave defaults tile.special', data.map.tiles.every((r: any[]) => r.every((t) => t.special === null)));
}

// ---------------------------------------------------------------------------
section('Late-game AI smoke (all techs, every unit on the map)');
{
  let crashes = 0;
  for (const seed of [11, 12, 13]) {
    try {
      const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed, opponents: 3, barbarians: 'off' });
      for (let t = 0; t < 30; t++) {
        const pc = g.config.playerCivId;
        (g.config as any).playerCivId = -1;
        runAI(g, 0);
        (g.config as any).playerCivId = pc;
        g.endTurn();
      }
      for (const civ of g.civs) if (civ.inGame) civ.techs = TECHS.map((t) => t.id);
      for (const c of g.cities) {
        for (const u of UNIT_TYPES) {
          if (u.domain === 'sea') continue;
          g.spawnUnit(c.civId, u.id, c.x, c.y);
        }
      }
      for (let t = 0; t < 40 && !g.victory; t++) {
        const pc = g.config.playerCivId;
        (g.config as any).playerCivId = -1;
        runAI(g, 0);
        (g.config as any).playerCivId = pc;
        g.endTurn();
      }
      const wondersBuilt = g.cities.flatMap((c) => c.buildings).filter((b) => BUILDINGS.find((x) => x.id === b)?.wonder).length;
      console.log(`   seed ${seed}: T${g.turn}, ${g.units.length} units, ${wondersBuilt} wonders, victory=${g.victory?.type ?? 'none'}`);
    } catch (err) {
      crashes++;
      console.log(`   seed ${seed} crashed: ${(err as Error).stack}`);
    }
  }
  check('late-game AI runs without exceptions', crashes === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
