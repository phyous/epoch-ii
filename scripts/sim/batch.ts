// Batch AI-vs-AI simulation with acceptance metrics.
// Usage: npx tsx scripts/sim/batch.ts <seedFrom> <seedTo> <turns> <mapSize> [difficulty] [barbarians]
// FLAT=1: Flat World rule (no east–west wrap) — compare against the default round world.
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { runAI } from '../../src/game/ai';
import { CIVS, BARBARIAN_CIV_ID, TECHS, BUILDINGS } from '../../src/game/types';
const WONDER_IDS = new Set(BUILDINGS.filter((b) => b.wonder).map((b) => b.id));
const BUILDING_NAMES = new Set(BUILDINGS.filter((b) => !b.wonder && !b.spacePart).map((b) => b.name));
import * as aiNaval from '../../src/game/aiNaval';
import { aiAnswerEvent, ensureDiplo, pendingEvents, resolveDiploEvent, personalityOf, traitLabels } from '../../src/game/diplomacy';

const totals: Record<string, number> = {};
const rows: string[] = [];
const warRows: string[] = [];
let earlyElims = 0;

const from = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? from);
const turns = Number(process.argv[4] ?? 300);
const size = (process.argv[5] ?? 'small') as any;
const difficulty = (process.argv[6] ?? 'prince') as any;
const barbarians = (process.argv[7] ?? 'restless') as any;
const verbose = !!process.env.VERBOSE;
// WORLD="landform=archipelago,climate=wet,age=3" — New Game world options (default: DEFAULT_WORLD).
const world: Record<string, string | number> = {};
for (const kv of (process.env.WORLD ?? '').split(',').filter(Boolean)) {
  const [k, v] = kv.split('=');
  world[k!] = k === 'age' ? Number(v) : v!;
}

const name = (id: number) => (id === BARBARIAN_CIV_ID ? 'Barb' : CIVS[id]!.name.slice(0, 5));
const eraOf = (techs: string[]) => {
  const order = ['ancient', 'classical', 'medieval', 'industrial', 'modern'];
  let best = 0;
  for (const t of techs) {
    const e = TECHS.find((x) => x.id === t)?.era;
    if (e) best = Math.max(best, order.indexOf(e));
  }
  return order[best]!.slice(0, 4);
};

for (let seed = from; seed <= to; seed++) {
  const g = new Game({ mapSize: size, difficulty, playerCivId: 0, seed, opponents: 3, barbarians, world: world as never, rules: process.env.FLAT ? { flatWorld: true } : undefined });
  // PASSIVE=1: seat 0 plays like a peaceful builder (never starts wars), as a human often does.
  if (process.env.PASSIVE) {
    const d0 = ensureDiplo(g);
    d0.personality = { ...(d0.personality ?? {}), 0: { aggression: -1, expansion: 0, militarism: -1 } };
  }
  const pers = g.civs
    .filter((c) => c.inGame && c.id !== 0 && !c.isBarbarian)
    .map((c) => `${name(c.id)}[${traitLabels(c.id).map((t) => t.slice(0, 4)).join('/')}]`)
    .join(' ');
  void personalityOf;
  let aiAiCaptures = 0;
  let aiAiWars = 0;
  let seat0Wars = 0;
  let neighbourWars = 0;
  let neighbour = -1;
  const atWarPairs = new Set<string>();
  let civCaptures = 0;
  let firstElim: number | null = null;
  const eventKinds: Record<string, number> = {};
  const events: string[] = [];
  let captures = 0;
  let barbCaptures = 0;
  let barbCapitalLossesBefore100 = 0;
  let wars = 0;
  const origCapture = g.captureCity.bind(g);
  g.captureCity = (city, by) => {
    const old = city.civId;
    const wasCapital = city.buildings.includes('palace');
    const wasAlive = g.civs[old]!.alive;
    origCapture(city, by);
    if (city.civId !== old) {
      captures++;
      if (by.civId !== BARBARIAN_CIV_ID && old !== BARBARIAN_CIV_ID) civCaptures++;
      if (by.civId !== BARBARIAN_CIV_ID && old !== BARBARIAN_CIV_ID && by.civId !== 0 && old !== 0) aiAiCaptures++;
      if (by.civId === BARBARIAN_CIV_ID) {
        barbCaptures++;
        if (wasCapital && g.turn < 100) barbCapitalLossesBefore100++;
      }
      if (verbose) events.push(`T${g.turn} ${name(by.civId)} took ${city.name} from ${name(old)}${wasCapital ? ' (capital)' : ''}`);
      if (wasAlive && !g.civs[old]!.alive) {
        events.push(`T${g.turn} ${name(old)} ELIMINATED by ${name(by.civId)}`);
        if (firstElim === null) firstElim = g.turn;
      }
    }
  };
  const origRevolt = g.revoltCity.bind(g);
  g.revoltCity = (city, to2) => {
    const old = city.civId;
    const wasAlive = g.civs[old]!.alive;
    origRevolt(city, to2);
    events.push(`T${g.turn} ${city.name} revolted ${name(old)}->${name(to2)}`);
    if (wasAlive && !g.civs[old]!.alive) events.push(`T${g.turn} ${name(old)} ELIMINATED by revolt`);
  };
  const origLog = g.log.bind(g);
  g.log = (text, kind) => {
    if (/declare war/i.test(text)) wars++;
    if (/village|nomads|mercenaries|stirred up/.test(text)) huts++;
    if (/sold its/.test(text)) sold++;
    // tune: buildings completed (non-wonder), for the sold-for-upkeep share.
    const bm = / built (.+)\.$/.exec(text);
    if (bm && BUILDING_NAMES.has(bm[1]!)) built++;
    if (process.env.LOG) console.log(g.turn, kind, text);
    origLog(text, kind);
  };
  const snaps: Record<number, string> = {};
  let improv = '';
  let huts = 0;
  let sold = 0;
  let built = 0;
  const startUnits = g.units.filter((u) => u.typeId === 'settler');
  const edge = Math.min(...startUnits.map((u) => Math.min(u.x, u.y, g.map.width - 1 - u.x, g.map.height - 1 - u.y)));
  const hutsAtStart = g.map.tiles.flat().filter((t) => t.hut).length;
  let techs200 = '';
  const t0 = Date.now();
  for (let t = 0; t < turns && !g.victory; t++) {
    const p = g.civs[0]!;
    if (p.alive) {
      runAI(g, 0, { forceSeat: true });
    }
    g.endTurn();
    // Neighbour of seat 0: the AI whose nearest city is closest to seat 0's cities (fixed at T40).
    if (g.turn === 40 || (neighbour < 0 && g.turn > 40)) {
      let bd = Infinity;
      const mine = g.cities.filter((c) => c.civId === 0);
      for (const o of g.cities) {
        if (o.civId === 0 || o.civId === BARBARIAN_CIV_ID) continue;
        for (const m of mine) {
          const dd = Math.max(Math.abs(o.x - m.x), Math.abs(o.y - m.y));
          if (dd < bd) {
            bd = dd;
            neighbour = o.civId;
          }
        }
      }
    }
    // New wars by pair (a war that ends and restarts counts again).
    const nowPairs = new Set<string>();
    for (const a of g.civs) {
      if (!a.alive || a.isBarbarian) continue;
      for (const b of a.atWar) {
        if (b === BARBARIAN_CIV_ID || b <= a.id || !g.civs[b]?.alive) continue;
        const k = `${a.id}-${b}`;
        nowPairs.add(k);
        if (!atWarPairs.has(k)) {
          if (a.id === 0) seat0Wars++;
          else aiAiWars++;
          if (a.id === neighbour || b === neighbour) neighbourWars++;
        }
      }
    }
    atWarPairs.clear();
    for (const k of nowPairs) atWarPairs.add(k);
    // The human seat answers AI contacts like an AI would.
    for (const ev of [...pendingEvents(g)]) {
      eventKinds[ev.kind] = (eventKinds[ev.kind] ?? 0) + 1;
      const ok = aiAnswerEvent(g, ev);
      const msg = resolveDiploEvent(g, ev, ok);
      if (process.env.DIPLO) console.log(`  T${g.turn} ${name(ev.from)} ${ev.kind}${ev.gold ? ' ' + ev.gold : ''} -> ${ok ? 'accept' : 'decline'} ${msg}`);
    }
    // Cities per civ; "+N" = N of them overseas (not on the capital's landmass).
    const overseas = (civId: number) => {
      const own = g.cities.filter((x) => x.civId === civId);
      const cap = own.find((x) => x.buildings.includes('palace')) ?? own[0];
      if (!cap) return 0;
      const home = aiNaval.landId(g, cap.x, cap.y);
      return own.filter((x) => aiNaval.landId(g, x.x, x.y) !== home).length;
    };
    const snap = () =>
      g.civs
        .filter((c) => c.inGame)
        .map((c) => {
          const n = g.cities.filter((x) => x.civId === c.id).length;
          const o = c.isBarbarian ? 0 : overseas(c.id);
          return `${name(c.id)}${c.alive ? '' : 'X'}:${n}${o ? '+' + o : ''}`;
        })
        .join(' ') + ` barb:${g.cities.filter((x) => x.civId === BARBARIAN_CIV_ID).length}`;
    if ([50, 80, 100, 150, 200, 300].includes(g.turn)) snaps[g.turn] = snap();
    if (g.turn === 150) {
      let irr = 0, mine = 0, road = 0;
      for (const row of g.map.tiles) for (const t of row) {
        if (t.improvement === 'irrigation' || t.improvement === 'farmland') irr++;
        if (t.improvement === 'mine') mine++;
        if (t.road && !g.cityAt(t.x, t.y)) road++;
      }
      improv = `irrigated ${irr} mines ${mine} roads ${road}`;
    }
    if (g.turn === 200 || (g.victory && !techs200)) {
      techs200 = g.civs
        .filter((c) => c.inGame && c.alive)
        .map((c) => `${name(c.id)}:${c.techs.length}/${eraOf(c.techs)}`)
        .join(' ');
    }
    if (verbose && g.turn % 25 === 0) {
      console.log(
        `  T${g.turn} ` +
          g.civs
            .filter((c) => c.inGame)
            .map((c) => {
              const cs = g.cities.filter((x) => x.civId === c.id);
              const us = g.units.filter((x) => x.civId === c.id);
              return `${name(c.id)}${c.alive ? '' : 'X'} c${cs.length} p${cs.reduce((a, x) => a + x.size, 0)} u${us.length} t${c.techs.length} g${c.gold} ${c.government.slice(0, 4)} r${c.scienceRate}/${c.luxRate} w[${c.atWar.filter((x) => x !== BARBARIAN_CIV_ID).join(',')}]`;
            })
            .join(' | ') +
          ` | barbU ${g.units.filter((u) => u.civId === BARBARIAN_CIV_ID).length}`
      );
    }
  }
  const ms = Date.now() - t0;
  console.log(
    `seed ${seed} ${size} end T${g.turn} ${ms}ms victory=${g.victory ? g.victory.type + ':' + name(g.victory.winnerCivId) : 'none'} captures=${captures} (barb ${barbCaptures}, barbCapital<T100 ${barbCapitalLossesBefore100}) wars=${wars}`
  );
  for (const k of [50, 80, 100, 150, 200, 300]) if (snaps[k]) console.log(`  T${k}: ${snaps[k]}`);
  console.log(`  start edge-dist ${edge}, huts ${hutsAtStart} (popped ${huts}), T150 ${improv}, buildings sold ${sold} of ${built} built`);
  console.log(`  techs@T200: ${techs200}`);
  // build3: end-of-game empire summary (cities / techs / wonders / spaceship / score) and
  // the calendar year, for the A3 sim tables.
  const fmtY = (y: number) => (y < 0 ? `${-y} BC` : `${y} AD`);
  console.log(
    `  end ${fmtY(g.year)}: ` +
      g.civs
        .filter((c) => c.inGame && !c.isBarbarian)
        .map((c) => {
          const cs = g.cities.filter((x) => x.civId === c.id);
          const w = cs.reduce((a, x) => a + x.buildings.filter((b) => WONDER_IDS.has(b)).length, 0);
          const sp = c.space ? ` ss${c.space.structure}/${c.space.component}/${c.space.module}${c.space.launchedTurn != null ? 'L' : ''}` : '';
          return `${name(c.id)}${c.alive ? '' : 'X'} c${cs.length} t${c.techs.length} w${w}${sp} s${c.score}`;
        })
        .join(' | ')
  );
  for (const e of events) if (verbose || /ELIMINATED|revolted/.test(e)) console.log('  ' + e);
  const st = ensureDiplo(g).stats;
  const ev = Object.entries(eventKinds).map(([k, v]) => `${k}:${v}`).join(' ');
  console.log(
    `  diplo: wars ${st.wars} ceasefires ${st.ceasefires} peace ${st.peace} alliances ${st.alliances} techTrades ${st.techTrades} tribute paid/refused ${st.tributePaid}/${st.tributeRefused} broken ${st.treatiesBroken} senate ${st.senateForced}`
  );
  console.log(
    `  naval: ships ${st.shipsBuilt} invasions launched ${st.invasionsLaunched} landed ${st.invasionsLanded} captures ${st.invasionCaptures} bombard ${st.bombardments} | contacts ${st.contacts} [${ev}]`
  );
  const col = (aiNaval as unknown as { colonyStats?: (g: Game) => Record<number, Record<string, number>> }).colonyStats?.(g);
  if (col) {
    console.log(
      '  convoys (launched/landed/lost/founded): ' +
        Object.entries(col)
          .map(([id, s]) => `${name(Number(id))} ${s.launched}/${s.landed}/${s.lost}/${s.founded}`)
          .join(' | ')
    );
    for (const s of Object.values(col)) for (const [k, v] of Object.entries(s)) totals['convoy_' + k] = (totals['convoy_' + k] ?? 0) + v;
  }
  const towardSeat0 = (eventKinds['declare-war'] ?? 0) + (eventKinds['demand-tribute'] ?? 0);
  console.log(
    `  wars: AI-AI ${aiAiWars}, with seat 0 ${seat0Wars}, involving seat-0 neighbour (${neighbour >= 0 ? name(neighbour) : '-'}) ${neighbourWars} | AI-AI captures ${aiAiCaptures} | demands/declarations to seat 0 ${towardSeat0} | ${pers}`
  );
  warRows.push(`| ${seed} | ${pers} | ${st.wars} | ${aiAiWars} | ${seat0Wars} | ${neighbourWars} | ${civCaptures} | ${aiAiCaptures} | ${eventKinds['declare-war'] ?? 0}/${eventKinds['demand-tribute'] ?? 0} |`);
  if (firstElim !== null && firstElim < 120) earlyElims++;
  const rec: Record<string, number> = {
    games: 1,
    captures,
    civCaptures,
    wars: st.wars,
    ceasefires: st.ceasefires,
    peace: st.peace,
    alliances: st.alliances,
    techTrades: st.techTrades,
    tribute: st.tributePaid + st.tributeRefused,
    invLaunched: st.invasionsLaunched,
    invLanded: st.invasionsLanded,
    invCaptures: st.invasionCaptures,
    bombard: st.bombardments,
    contacts: st.contacts,
    launched: g.civs.some((c) => c.space?.launchedTurn != null) ? 1 : 0,
    spaceWin: g.victory?.type === 'science' ? 1 : 0,
    conquestWin: g.victory?.type === 'conquest' ? 1 : 0,
    built,
    sold,
    ms,
  };
  for (const [k, v] of Object.entries(rec)) totals[k] = (totals[k] ?? 0) + v;
  rows.push(
    `| ${seed} | ${size} | ${g.turn} | ${g.victory ? g.victory.type + ':' + name(g.victory.winnerCivId) : '-'} | ${captures} (${civCaptures}) | ${st.wars} | ${st.ceasefires}/${st.peace} | ${st.alliances} | ${st.tributePaid + st.tributeRefused} | ${st.techTrades} | ${st.invasionsLaunched}/${st.invasionsLanded}/${st.invasionCaptures} | ${st.bombardments} | ${firstElim ?? '-'} |`
  );
}
if (rows.length > 1 || process.env.TABLE) {
  console.log('\n| seed | size | end | victory | captures (civ) | wars | cease/peace | alliances | tribute | tech trades | invasions launch/land/capture | bombard | 1st elim |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) console.log(r);
  const n = totals.games ?? 1;
  console.log(
    `\nTUNE ${size} ${n} games: civ captures/game ${((totals.civCaptures ?? 0) / n).toFixed(1)}, wars/game ${((totals.wars ?? 0) / n).toFixed(1)}, launch ${totals.launched ?? 0}/${n}, wins space ${totals.spaceWin ?? 0} conquest ${totals.conquestWin ?? 0}, buildings sold ${totals.sold ?? 0}/${totals.built ?? 0} (${(((totals.sold ?? 0) / Math.max(1, totals.built ?? 0)) * 100).toFixed(1)}%)`
  );
  console.log(
    `\navg/game: ${Object.entries(totals)
      .filter(([k]) => k !== 'games')
      .map(([k, v]) => `${k} ${(v / n).toFixed(1)}`)
      .join(', ')} | eliminations before T120: ${earlyElims}`
  );
}
if (rows.length > 1 || process.env.TABLE) {
  console.log('\n| seed | AI temperaments | wars | AI-AI wars | wars with seat 0 | wars involving seat-0 neighbour | civ captures | AI-AI captures | declarations/tribute demands to seat 0 |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  for (const r of warRows) console.log(r);
}
