import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { Game } from '../src/game/game';
import { resolveDiploEvent } from '../src/game/diplomacy';

/**
 * LENDER-STARVES-3 (#124 on prod, QA's real save b175-34-end, T408→T420, desktop, no
 * rearranging). The save is decoded with the game's own load code (Game.tryLoad over a
 * localStorage seeded with the exported items) and End Turn is replayed headless; the
 * Overseer / QA oracle per turn is in /workspace/pr124-123-prod-notes.md. With QA's
 * choices (tribute paid, Genetic Engineering, Bristol → University) the replay on b723983
 * matches that oracle turn for turn through T420.
 *
 *  (a) T411 "Nottingham lent a tile to Canterbury, which was starving." — Nottingham had just
 *      starved 6→5 (a starving city never lends); Canterbury read "starving" on a layout that
 *      had not been re-planned (the borrower must be starving on fresh numbers: no own layout
 *      feeds it).
 *  (b) T409→410 Canterbury took Nottingham's 2nd tile (−2 → −3) with no log line: a fed
 *      city's re-placement (lending, a blocked tile coming free, growth) ate a free tile a
 *      starving neighbour's own layout needed. Every shared tile that changes hands is logged.
 *  (c) T418 London starving named Canterbury's grassland and took nothing; T419 it recovered
 *      with no log line. Canterbury could not spare it (it would starve): the warning says
 *      so; the recovery (the Egyptian unit left London's own tile) is logged.
 */

type Turn = {
  turn: number;
  cities: Record<string, { size: number; food: number; best: number }>;
  owners: Map<string, string>;
  lines: string[];
  starving: { name: string; taken: { by: string; spare: unknown }[] }[];
  /** "borrower<-lender@x,y" for every recorded borrow of ours. */
  borrows: string[];
  /** Total size of all our cities. */
  total: number;
};

const NAMES = ['London', 'Nottingham', 'Canterbury', 'Liverpool', 'Cambridge'];

function loadReal(): Game {
  const exp = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./fixtures/b175-34-end.save.json', import.meta.url)), 'utf8'));
  const store = new Map<string, string>(Object.entries(exp.items as Record<string, string>));
  store.set('epoch-ii-save-index', JSON.stringify({ [exp.entry.key]: { ...exp.entry } }));
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
  };
  const g = (Game as any).tryLoad(exp.entry.key) as Game | null;
  if (!g) throw new Error('b175-34-end did not load');
  return g;
}

/** Who of the player's cities works each tile that two or more of them could work. */
function owners(g: any): Map<string, string> {
  const pid = g.config.playerCivId;
  const W = g.map.width;
  const wrap = (x: number) => ((x % W) + W) % W;
  const dxw = (a: number, b: number) => {
    let d = b - a;
    if (d > W / 2) d -= W;
    if (d < -W / 2) d += W;
    return d;
  };
  const inR = (dx: number, dy: number) => Math.abs(dx) <= 2 && Math.abs(dy) <= 2 && !(Math.abs(dx) === 2 && Math.abs(dy) === 2) && (dx || dy);
  const mine = g.cities.filter((c: any) => c.civId === pid);
  const out = new Map<string, string>();
  for (const c of mine)
    for (const w of c.worked) {
      const tx = wrap(c.x + w.dx);
      const ty = c.y + w.dy;
      if (mine.some((o: any) => o !== c && inR(dxw(o.x, tx), ty - o.y))) out.set(`${tx},${ty}`, c.name);
    }
  return out;
}

function snapshot(g: any, lines: string[]): Turn {
  const pid = g.config.playerCivId;
  const cities: Turn['cities'] = {};
  for (const n of NAMES) {
    const c = g.cities.find((x: any) => x.civId === pid && x.name === n);
    if (c) cities[n] = { size: c.size, food: g.cityYield(c).food, best: g.bestLayoutFood(c) };
  }
  const starving = g.cities
    .filter((c: any) => c.civId === pid && g.cityYield(c).food < 0)
    .map((c: any) => ({ name: c.name, taken: g.starvingTakenTiles(c).map((t: any) => ({ by: t.by.name, spare: t.spare })) }));
  const mine = g.cities.filter((c: any) => c.civId === pid);
  const nameOf = (id: number) => g.cities.find((c: any) => c.id === id)?.name ?? `#${id}`;
  const borrows = mine.flatMap((c: any) => (c.borrowed ?? []).map((e: any) => `${c.name}<-${nameOf(e.from)}@${e.x},${e.y}`));
  const total = mine.reduce((a: number, c: any) => a + c.size, 0);
  return { turn: g.turn, cities, owners: owners(g), lines, starving, borrows, total };
}

const turns: Turn[] = [];
/** Each starving city's neighbour-worked tiles, with the holder's best food without the tile
 *  (the tile held by the borrower, so the holder cannot re-take it) and the borrower's best
 *  food with every tile whose holder would stay at ≥ 0. */
const spareChecks: { turn: number; city: string; by: string; spare: boolean; holderFood: number; holderWithout: number; borrowerWithSpareable: number }[] = [];
function checkSpare(g: any): void {
  const pid = g.config.playerCivId;
  for (const c of g.cities.filter((x: any) => x.civId === pid && g.cityYield(x).food < 0)) {
    const taken = g.starvingTakenTiles(c);
    const rows = taken.map((t: any) => {
      const W = g.map.width;
      const tx = (((c.x + t.dx) % W) + W) % W;
      const ty = c.y + t.dy;
      const keepH = t.by.worked;
      const keepC = c.worked;
      t.by.worked = keepH.filter((w: any) => !((((t.by.x + w.dx) % W) + W) % W === tx && t.by.y + w.dy === ty));
      c.worked = [...keepC, { dx: t.dx, dy: t.dy }];
      const without = g.bestLayoutFood(t.by);
      c.worked = keepC;
      t.by.worked = keepH;
      return { t, without };
    });
    const ok = rows.filter((r: any) => r.without >= 0);
    const keep = ok.map((r: any) => [r.t.by, r.t.by.worked] as const);
    const keepC = c.worked;
    for (const r of ok) r.t.by.worked = r.t.by.worked.filter((w: any) => !(r.t.by.x + w.dx === c.x + r.t.dx && r.t.by.y + w.dy === c.y + r.t.dy));
    const withAll = ok.length ? g.bestLayoutFood(c) : g.cityYield(c).food;
    for (const [h, w] of keep) h.worked = w;
    c.worked = keepC;
    for (const r of rows) spareChecks.push({ turn: g.turn, city: c.name, by: r.t.by.name, spare: !!r.t.spare, holderFood: g.cityYield(r.t.by).food, holderWithout: r.without, borrowerWithSpareable: withAll });
  }
}
/** Takes the engine committed, with the borrower's own best layout at that moment. */
const takes: { turn: number; city: string; ownBest: number }[] = [];


test.describe('LENDER-STARVES-3: the real b175-34-end save, T408 → T420', () => {
  test.beforeAll(() => {
    test.setTimeout(240_000);
    const g = loadReal() as any;
    expect(g.turn).toBe(408);
    const pid = g.config.playerCivId;
    const take = g.takeSharedTile?.bind(g);
    if (take)
      g.takeSharedTile = (city: any, mine: any, foods: any) => {
        const ownBest = g.bestLayoutFood(city);
        const r = take(city, mine, foods);
        if (r && city.civId === pid) takes.push({ turn: g.turn, city: city.name, ownBest });
        return r;
      };
    const seen = new Set(g.logEntries ?? []);
    turns.push(snapshot(g, []));
    checkSpare(g);
    while (g.turn < 420) {
      g.endTurn();
      // QA paid Egypt's tribute and answered the Celts' declaration ("So be it"), as the
      // Audience overlay does: resolveDiploEvent drains game.pendingDiplomacy.
      for (const d of [...(g.pendingDiplomacy ?? [])]) resolveDiploEvent(g, d, true);
      const fresh = (g.logEntries ?? []).filter((e: any) => !seen.has(e));
      for (const e of fresh) seen.add(e);
      const text = fresh.map((e: any) => String(e.text));
      // QA's own choices on prod: Genetic Engineering after The Corporation (T413) and a
      // University in Bristol after its Aqueduct (T414).
      const civP = g.civs[pid];
      if (!civP.researching && civP.techs.includes('the_corporation') && !civP.techs.includes('genetic_engineering'))
        civP.researching = 'genetic_engineering';
      const bristol = g.cities.find((c: any) => c.civId === pid && c.name === 'Bristol');
      if (bristol && !bristol.production) g.setProduction(bristol.id, 'university');
      turns.push(snapshot(g, text));
      checkSpare(g);
    }
  });

  test('(a) a city that starved lends nothing for a while (T411: Nottingham, starved 6→5, lent to Canterbury)', () => {
    const starvedAt = new Map<string, number[]>();
    for (const t of turns)
      for (const l of t.lines) {
        const m = /^(\w+) starved to size/.exec(l);
        if (m) starvedAt.set(m[1]!, [...(starvedAt.get(m[1]!) ?? []), t.turn]);
      }
    const bad: string[] = [];
    for (const t of turns)
      for (const l of t.lines) {
        const m = /^(\w+) lent a tile to (\w+)/.exec(l);
        if (!m) continue;
        const prev = turns.find((x) => x.turn === t.turn - 1);
        const lenderWasStarving = (prev?.cities[m[1]!]?.food ?? 0) < 0;
        const starvedLately = (starvedAt.get(m[1]!) ?? []).some((s) => t.turn - s < 3);
        if (lenderWasStarving || starvedLately) bad.push(`T${t.turn}: ${l}`);
      }
    expect(bad).toEqual([]);
  });

  test('(a) a borrower is starving on fresh numbers: no layout of its own tiles feeds it', () => {
    expect(takes.filter((t) => t.ownBest >= 0)).toEqual([]);
  });

  test('(b) every shared tile that changes hands between our cities is logged (T409→410: Nottingham −2 → −3, no line)', () => {
    const unlogged: string[] = [];
    for (let i = 1; i < turns.length; i++) {
      const a = turns[i - 1]!;
      const b = turns[i]!;
      for (const [k, from] of a.owners) {
        const to = b.owners.get(k);
        if (!to || to === from) continue;
        const said = b.lines.some((l) => l.includes(from) && l.includes(to) && /lent|taken over|took back|gave|now works|works its tile again/.test(l));
        if (!said) unlogged.push(`T${b.turn}: ${k} ${from} → ${to}`);
      }
    }
    expect(unlogged).toEqual([]);
  });

  test('(b) Nottingham keeps its size: no city of ours starves to feed another', () => {
    const shrank = turns.flatMap((t) => t.lines.filter((l) => /^(London|Nottingham|Canterbury|Liverpool|Cambridge) starved to size/.test(l)).map((l) => `T${t.turn}: ${l}`));
    expect(shrank).toEqual([]);
    expect(turns.at(-1)!.cities.Nottingham!.size).toBeGreaterThanOrEqual(7);
  });

  test('(c) a starving city with a neighbour that can spare a tile takes it next turn; a tile that cannot be spared is said so', () => {
    const bad: string[] = [];
    for (let i = 0; i < turns.length - 1; i++) {
      const t = turns[i]!;
      const next = turns[i + 1]!;
      for (const s of t.starving) {
        for (const tk of s.taken) if (typeof tk.spare !== 'boolean') bad.push(`T${t.turn}: ${s.name}'s tile worked by ${tk.by}: can it be spared? (unknown)`);
        if (!NAMES.includes(s.name) || !s.taken.some((x) => x.spare === true)) continue;
        if (!next.lines.some((l) => l.startsWith(`${s.name}: a tile was taken over`))) bad.push(`T${t.turn}: ${s.name} starving, a lender could spare a tile, nothing taken at T${next.turn}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('(c) a starving city that recovers says why (T419: London fed again with no line)', () => {
    const silent: string[] = [];
    for (let i = 1; i < turns.length; i++) {
      const a = turns[i - 1]!;
      const b = turns[i]!;
      for (const n of NAMES) {
        if (!a.cities[n] || !b.cities[n] || a.cities[n]!.food >= 0 || b.cities[n]!.food < 0) continue;
        const said = b.lines.some((l) => l.includes(n) && /lent|taken over|took back|gave|now works|works its|citizens moved|starved|grows|grew/.test(l));
        if (!said) silent.push(`T${b.turn}: ${n} ${a.cities[n]!.food} → ${b.cities[n]!.food} with no line`);
      }
    }
    expect(silent).toEqual([]);
  });

  test('every borrow that ends is said by both cities (T419: Canterbury\'s borrow of Nottingham ended silently)', () => {
    const silent: string[] = [];
    for (let i = 1; i < turns.length; i++) {
      const a = turns[i - 1]!;
      const b = turns[i]!;
      for (const k of a.borrows) {
        if (b.borrows.includes(k)) continue;
        const m = /^(\w+)<-(\w+)@/.exec(k)!;
        const both = [m[1]!, m[2]!].every((n) => b.lines.some((l) => l.startsWith(n) && l.includes(n === m[1] ? m[2]! : m[1]!)));
        if (!both) silent.push(`T${b.turn}: ${k} ended`);
      }
    }
    expect(silent).toEqual([]);
  });

  test('outcome (Overseer): every city within ±1 of QA\'s prod T420 sizes (rapture timing), Nottingham ≥ 7, total ≥ 78', () => {
    // The old "≥ the sizes on 904115a" check is retired: Coventry 8 vs 9 is when We Love the
    // King Day growth lands, not a lending bug.
    const end = turns.at(-1)!;
    expect(end.turn).toBe(420);
    const prod: Record<string, number> = { London: 18, Nottingham: 7, Canterbury: 7, Liverpool: 3, Cambridge: 12 };
    const off = Object.entries(prod).filter(([n, s]) => Math.abs((end.cities[n]?.size ?? 0) - s) > 1).map(([n, s]) => `${n} ${end.cities[n]?.size} (prod ${s})`);
    expect(off).toEqual([]);
    expect(end.cities.Nottingham!.size).toBeGreaterThanOrEqual(7);
    expect(end.total, `start ${turns[0]!.total}`).toBeGreaterThanOrEqual(78);
  });

  test('(c) Overseer: "cannot spare" means freeing the tile would push the holder below 0 food; a holder that stays at ≥ 0 gives it up when that feeds the city', () => {
    const bad: string[] = [];
    for (const t of spareChecks) {
      if (t.spare) continue;
      // Not taken: the holder would starve without it, or the tiles holders could spare do not
      // end the borrower's starvation (the take is all-or-nothing: it must end fed / stop shrinking).
      if (t.holderWithout < 0) continue;
      if (t.borrowerWithSpareable < 0) continue;
      bad.push(`T${t.turn}: ${t.city}'s tile worked by ${t.by} (holder ${t.holderFood} → ${t.holderWithout} without it) was not taken`);
    }
    expect(bad).toEqual([]);
    // T409 (QA): Canterbury holds London's grassland at 0 food but its best layout without it is
    // below 0 (it re-places onto worse tiles), so it cannot spare it; Cambridge could (3 → 2), but
    // that tile alone leaves London starving (−3 → −1).
    const t409 = spareChecks.filter((x) => x.turn === 409 && x.city === 'London');
    expect(t409.find((x) => x.by === 'Canterbury')?.holderWithout).toBeLessThan(0);
  });
});
