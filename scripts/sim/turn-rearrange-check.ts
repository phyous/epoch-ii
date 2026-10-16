// TURN-REARRANGE-STARVES-CITY (AUTOASSIGN-STARVE-WORSE family): every turn-time citizen
// re-placement goes through the one optimiser the Auto-assign button uses (arrangeCity),
// with food ≥ 0, shields ≥ unit upkeep and order as hard constraints where feasible.
//   npx tsx scripts/sim/turn-rearrange-check.ts      (or bundle with esbuild and run with node)
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { arrangeCity, listWorkCandidates, tileBaseYield, cityTileFlags, calcCityYield, ensureWorkedTiles } from '../../src/game/economy';
import type { City, WorkedOffset } from '../../src/game/types';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}

type Paint = { terrain: string; improvement?: string | null; river?: boolean; special?: string | null };
const GRASS_IRR: Paint = { terrain: 'grassland', improvement: 'irrigation' };
const FOREST: Paint = { terrain: 'forest' };
const OCEAN: Paint = { terrain: 'ocean' };

function setup(gov: string, paint: (dx: number, dy: number) => Paint, size: number) {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  const civ = g.civs[0]!;
  civ.government = gov as any;
  civ.anarchyTurns = 0;
  civ.luxRate = 0;
  const city = g.cities.find((c) => c.civId === 0)!;
  g.cities = g.cities.filter((c) => c.civId !== 0 || c === city);
  g.units = g.units.filter((u) => u.civId !== 0);
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const t = g.map.tiles[city.y + dy]?.[city.x + dx];
      if (!t) continue;
      const p = dx === 0 && dy === 0 ? { terrain: 'grassland' } : paint(dx, dy);
      Object.assign(t, { terrain: p.terrain, improvement: p.improvement ?? null, pollution: false, special: p.special ?? null, river: !!p.river, road: false, rail: false, fallout: false });
    }
  Object.assign(city, {
    size,
    food: 20,
    worked: [],
    specialists: { entertainer: 0, taxman: 0, scientist: 0 },
    buildings: ['palace', 'temple', 'marketplace', 'colosseum', 'cathedral', 'granary'],
    production: 'coinage',
    shields: 0,
    queue: [],
    celebrating: false,
    disorderTurns: 0,
    tradeRoutes: [],
  });
  delete (city as any).displaced;
  // Six units at 1 shield each beyond the free ones (QA: "supporting 6 units").
  for (let i = 0; i < 6; i++) g.spawnUnit(0, 'warrior', city.x, city.y).homeCityId = city.id;
  g.installRules();
  return { g, city, civ };
}

const key = (o: WorkedOffset) => `${o.dx},${o.dy}`;
const works = (c: City, dx: number, dy: number) => c.worked.some((o) => o.dx === dx && o.dy === dy);
// Net food / shields after upkeep and the mood, from the engine's own numbers.
const net = (g: Game, c: City) => {
  const scratch = (sp = c.specialists) => ({ ...c, worked: c.worked.map((o) => ({ ...o })), specialists: { ...sp } });
  const m = g.arrangementMood(scratch());
  const y = calcCityYield(scratch(), g.map, g.civs[c.civId]!, g.capitalDistance(c), g.cities);
  return { ...m, food: y.food, shields: y.shields };
};
// The turn-time layout check (base: only the yield read's tile validation).
const govern = (g: Game, c: City) => (typeof (g as any).governCity === 'function' ? (g as any).governCity(c) : ensureWorkedTiles(c, g.map));

// Nottingham, synthetic: size 7, two 3-food tiles at (-1,2) and (0,2), every other tile 1 food,
// so the only fed layout works both (14 produced / 14 eaten).
const nottPaint = (dx: number, dy: number): Paint => ((dx === -1 || dx === 0) && dy === 2 ? GRASS_IRR : dx > 0 && dy < 0 ? OCEAN : FOREST);

{
  const { g, city } = setup('monarchy', nottPaint, 7);
  arrangeCity(city, g.map);
  g.refreshCityMood(city);
  const m0 = net(g, city);
  check('Nottingham: Auto-assign works both 3-food tiles, food 0', works(city, -1, 2) && works(city, 0, 2) && m0.food === 0, `food ${m0.food}, shields ${m0.shields}, worked ${city.worked.map(key).join(' ')}`);
  // An AI unit walks across (-1,2) (QA: AI stacks walking through English land): the citizen is
  // pushed onto a 1-food tile while it stands there…
  const walker = g.spawnUnit(1, 'warrior', city.x - 1, city.y + 2);
  check('Nottingham: a foreign unit on (-1,2) pushes the citizen off', !works(city, -1, 2));
  // …and walks on.
  g.units = g.units.filter((u) => u !== walker);
  const box = city.food;
  g.endTurn();
  const m1 = net(g, city);
  check('Nottingham: turn end takes the 3-food tile back once the unit has gone', works(city, -1, 2), `worked ${city.worked.map(key).join(' ')}`);
  check('Nottingham: the food box does not drop over the turn (no starvation)', city.food >= box && city.size === 7, `box ${box} -> ${city.food}, size ${city.size}`);
  check('Nottingham: the next turn opens fed (food ≥ 0)', m1.food >= 0, `food ${m1.food}`);
  check('Nottingham: no stale displaced tiles left', !(city.displaced && city.displaced.length));
  // Three turns in a row (QA: T409, T410, T411): a unit passes every turn.
  let worst = 0;
  for (let t = 0; t < 3; t++) {
    const w = g.spawnUnit(1, 'warrior', city.x + (t === 2 ? 0 : -1), city.y + 2);
    g.units = g.units.filter((u) => u !== w);
    const before = city.food;
    g.endTurn();
    worst = Math.min(worst, city.food - before);
  }
  check('Nottingham: three turns of passing units never starve the city', worst >= 0 && city.size === 7, `worst box change ${worst}, size ${city.size}`);
}

{
  // While the unit stays, the city keeps the stopgap and waits; when it leaves, it re-optimises.
  const { g, city } = setup('monarchy', nottPaint, 7);
  arrangeCity(city, g.map);
  const stay = g.spawnUnit(1, 'warrior', city.x - 1, city.y + 2);
  govern(g, city);
  check('blocked tile: not worked while the foreign unit stands on it', !works(city, -1, 2));
  check('blocked tile: remembered as displaced', !!city.displaced?.some((o) => o.dx === -1 && o.dy === 2));
  g.units = g.units.filter((u) => u !== stay);
  govern(g, city);
  check('CITY-NO-RETILE-AFTER-ENEMY-LEAVES: the city re-optimises when the unit leaves', works(city, -1, 2) && net(g, city).food >= 0, `worked ${city.worked.map(key).join(' ')}`);
}

{
  // Goal 3: a manual layout that is fed and pays its upkeep is never overwritten at turn end.
  const { g, city } = setup('monarchy', nottPaint, 7);
  arrangeCity(city, g.map);
  const forest = city.worked.find((o) => !(o.dy === 2 && (o.dx === -1 || o.dx === 0)))!;
  const ocean = listWorkCandidates(city, g.map).find((c) => c.dx > 0 && c.dy < 0 && !works(city, c.dx, c.dy))!;
  city.worked = city.worked.map((o) => (o === forest ? { dx: ocean.dx, dy: ocean.dy } : o));
  g.refreshCityMood(city);
  const manual = city.worked.map(key).sort().join(' ');
  check('manual pick: fed before End Turn', net(g, city).food >= 0 && (net(g, city).shields ?? 0) >= 0);
  g.endTurn();
  check('manual pick: kept across End Turn', city.worked.map(key).sort().join(' ') === manual, `${manual} -> ${city.worked.map(key).sort().join(' ')}`);
}

{
  // Goal 3: a manual layout that starves is replaced when a fed one exists.
  const { g, city } = setup('monarchy', nottPaint, 7);
  arrangeCity(city, g.map);
  const free = listWorkCandidates(city, g.map).find((c) => !works(city, c.dx, c.dy) && c.tile.terrain === 'forest')!;
  city.worked = city.worked.map((o) => (o.dx === 0 && o.dy === 2 ? { dx: free.dx, dy: free.dy } : o));
  g.refreshCityMood(city);
  check('starving manual pick: −2 before End Turn', net(g, city).food === -2);
  const box = city.food;
  g.endTurn();
  check('starving manual pick: End Turn re-places the citizens instead of starving', city.food >= box && net(g, city).food >= 0, `box ${box} -> ${city.food}, food ${net(g, city).food}`);
}

{
  // After a shrink the layout is re-optimised (b175 T290/T297: size 4 stayed at −1 while
  // Auto-assign found +1). Size 6 cannot be fed (5 − size), size 5 can — with the one 3-food tile.
  const paint = (dx: number, dy: number): Paint => (dx === 0 && dy === 1 ? GRASS_IRR : FOREST);
  const { g, city } = setup('monarchy', paint, 6);
  city.worked = listWorkCandidates(city, g.map).filter((c) => c.tile.terrain === 'forest').slice(0, 6).map((c) => ({ dx: c.dx, dy: c.dy }));
  city.food = 0;
  g.refreshCityMood(city);
  check('shrink: −3 before End Turn', net(g, city).food === -3, `food ${net(g, city).food}`);
  g.endTurn();
  const m = net(g, city);
  check('shrink: the city starved to 5', city.size === 5, `size ${city.size}`);
  check('shrink: the shrunk city works the 3-food tile and is fed', works(city, 0, 1) && m.food >= 0, `food ${m.food}, worked ${city.worked.map(key).join(' ')}`);
}

{
  // Property: whenever some layout (tiles + entertainers) is in order, fed and pays its unit
  // upkeep, Auto-assign (arrangeCity) returns one that is too. Brute force over yield classes.
  const terrains: Paint[] = [GRASS_IRR, { terrain: 'grassland' }, FOREST, OCEAN, { terrain: 'hills' }, { terrain: 'hills', improvement: 'mine' }, { terrain: 'plains' }, { terrain: 'plains', improvement: 'irrigation' }, { terrain: 'desert' }, { terrain: 'swamp' }];
  let seed = 12345;
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  let feasibleCases = 0;
  let misses = 0;
  const missDetail: string[] = [];
  for (let trial = 0; trial < Number(process.env.TRIALS ?? 150); trial++) {
    const gov = ['monarchy', 'republic', 'commonwealth'][rnd(3)]!;
    const size = 3 + rnd(Number(process.env.SIZES ?? 5));
    const weights = terrains.map(() => rnd(4));
    const { g, city, civ } = setup(gov, () => {
      let r = rnd(weights.reduce((a, b) => a + b, 0) || 1);
      for (let i = 0; i < terrains.length; i++) {
        r -= weights[i]!;
        if (r < 0) return terrains[i]!;
      }
      return FOREST;
    }, size);
    civ.luxRate = [0, 0, 10, 20][rnd(4)]!;
    civ.taxRate = Math.min(civ.taxRate ?? 4, 10 - civ.luxRate / 10);
    city.buildings = ['palace', ...(['temple', 'marketplace', 'colosseum'] as const).filter(() => rnd(2) === 0)];
    if (process.env.NOBLD) city.buildings = ['palace'];
    const extra = rnd(Number(process.env.EXTRA ?? 4));
    g.units = g.units.filter((u) => u.civId !== 0);
    for (let i = 0; i < extra + 2; i++) g.spawnUnit(0, 'warrior', city.x, city.y).homeCityId = city.id;
    city.food = rnd(3) === 0 ? 0 : 10;
    // Brute force.
    const flags = cityTileFlags(city, civ);
    const cands = listWorkCandidates(city, g.map);
    const classes = new Map<string, WorkedOffset[]>();
    for (const c of cands) {
      const y = tileBaseYield(c.tile, civ, flags);
      const k = `${y.food}/${y.shields}/${y.trade}`;
      if (!classes.has(k)) classes.set(k, []);
      classes.get(k)!.push({ dx: c.dx, dy: c.dy });
    }
    const groups = [...classes.values()];
    let feasible = false;
    const pickN = (gi: number, left: number, acc: WorkedOffset[]): void => {
      if (feasible) return;
      if (gi === groups.length) {
        const ents = size - acc.length;
        const m = net(g, { ...city, worked: acc.slice(), specialists: { entertainer: ents, taxman: 0, scientist: 0 } });
        if (m.unhappy + 2 * m.angry <= m.happy && m.food >= 0 && m.shields >= 0) feasible = true;
        return;
      }
      const grp = groups[gi]!;
      for (let n = Math.min(left, grp.length); n >= 0; n--) pickN(gi + 1, left - n, acc.concat(grp.slice(0, n)));
    };
    for (let w = size; w >= Math.max(0, size - 3) && !feasible; w--) {
      const go = (gi: number, left: number, acc: WorkedOffset[]): void => {
        if (feasible) return;
        if (gi === groups.length) {
          if (left === 0) pickN(groups.length, 0, acc);
          return;
        }
        const grp = groups[gi]!;
        for (let n = Math.min(left, grp.length); n >= 0; n--) go(gi + 1, left - n, acc.concat(grp.slice(0, n)));
      };
      go(0, Math.min(w, cands.length), []);
    }
    if (!feasible) continue;
    feasibleCases++;
    arrangeCity(city, g.map);
    const m = net(g, city);
    const ok = m.unhappy + 2 * m.angry <= m.happy && m.food >= 0 && m.shields >= 0;
    if (!ok) {
      misses++;
      missDetail.push(`#${trial} ${gov} size ${size}: food ${m.food}, shields ${m.shields}, order ${m.unhappy + 2 * m.angry <= m.happy}`);
    }
  }
  check(`Auto-assign meets food ≥ 0, shields ≥ upkeep and order whenever a layout can (${feasibleCases} feasible cities)`, misses === 0 && feasibleCases >= 25, missDetail.slice(0, 4).join('; '));
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
