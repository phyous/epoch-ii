// Combat odds table for classic matchups: exact win % (closed form) plus a
// Monte-Carlo check through the real resolveCombat.
//   npx tsx scripts/sim/combat-odds.ts [trials]
import { attackWinChance, combatStrengths, resolveCombat, unitTypeHp } from '../../src/game/combat';
import { RNG } from '../../src/game/rng';
import type { City, Terrain, Tile, Unit } from '../../src/game/types';

const trials = Number(process.argv[2] ?? 4000);

function unit(typeId: string, opts: { vet?: 0 | 1 | 2 | 3; fortified?: boolean } = {}): Unit {
  const hp = unitTypeHp(typeId);
  return {
    id: 0, typeId, civId: 0, x: 0, y: 0, movesLeft: 1,
    fortified: !!opts.fortified, fortifyTurns: opts.fortified ? 2 : 0,
    hp, maxHp: hp, veteran: opts.vet ?? 0, orders: 'none', gotoPath: null,
    cargo: [], embarkedOn: null, fuel: 0, maxFuel: 0,
  };
}

function tile(terrain: Terrain, extra: Partial<Tile> = {}): Tile {
  return {
    x: 0, y: 0, terrain, river: false, riverMask: 0, improvement: null,
    road: false, rail: false, pollution: false, visible: [], explored: [], ...extra,
  };
}

function city(buildings: string[] = []): City {
  return {
    id: 1, name: 'Target', civId: 1, x: 0, y: 0, size: 6, food: 0, shields: 0,
    production: null, buildings, happy: 0, content: 6, unhappy: 0, celebrating: false,
    disorderTurns: 0, tradeRoutes: [], pollutionLocal: 0, worked: [],
    specialists: { entertainer: 0, taxman: 0, scientist: 0 },
  };
}

interface Case {
  label: string;
  atk: () => Unit;
  def: () => Unit;
  tile: Tile;
  city?: City;
}

const cases: Case[] = [
  { label: 'Warrior vs Warrior (grassland)', atk: () => unit('warrior'), def: () => unit('warrior'), tile: tile('grassland') },
  { label: 'Warrior vs Spearman, hills, fortified', atk: () => unit('warrior'), def: () => unit('spearman', { fortified: true }), tile: tile('hills') },
  { label: 'Archer vs Spearman, hills, fortified', atk: () => unit('archer'), def: () => unit('spearman', { fortified: true }), tile: tile('hills') },
  { label: 'Archer vs Spearman in city (no walls)', atk: () => unit('archer'), def: () => unit('spearman'), tile: tile('grassland'), city: city() },
  { label: 'Swordsman vs Spearman in walled city', atk: () => unit('swordsman'), def: () => unit('spearman'), tile: tile('grassland'), city: city(['walls']) },
  { label: 'Horseman vs Spearman (open, fortified)', atk: () => unit('horseman'), def: () => unit('spearman', { fortified: true }), tile: tile('grassland') },
  { label: 'Knight vs Spearman (pike ×2, fortified)', atk: () => unit('knight'), def: () => unit('spearman', { fortified: true }), tile: tile('grassland') },
  { label: 'Knight vs Archer (open, fortified)', atk: () => unit('knight'), def: () => unit('archer', { fortified: true }), tile: tile('grassland') },
  { label: 'Vet Knight vs Spearman in city', atk: () => unit('knight', { vet: 1 }), def: () => unit('spearman'), tile: tile('plains'), city: city() },
  { label: 'Cannon vs Musketman in city', atk: () => unit('cannon'), def: () => unit('musketman'), tile: tile('grassland'), city: city() },
  { label: 'Cannon vs Musketman behind walls', atk: () => unit('cannon'), def: () => unit('musketman'), tile: tile('grassland'), city: city(['walls']) },
  { label: 'Cannon vs Musketman, walls + hills', atk: () => unit('cannon'), def: () => unit('musketman'), tile: tile('hills'), city: city(['walls']) },
  { label: 'Vet Cannon vs Musketman behind walls', atk: () => unit('cannon', { vet: 1 }), def: () => unit('musketman'), tile: tile('grassland'), city: city(['walls']) },
  { label: 'Cavalry vs Musketman (open, fortified)', atk: () => unit('cavalry'), def: () => unit('musketman', { fortified: true }), tile: tile('grassland') },
  { label: 'Tank vs Rifleman (open, fortified)', atk: () => unit('tank'), def: () => unit('rifleman', { fortified: true }), tile: tile('grassland') },
  { label: 'Tank vs Rifleman in city', atk: () => unit('tank'), def: () => unit('rifleman'), tile: tile('grassland'), city: city() },
  { label: 'Tank vs Rifleman, walls + hills', atk: () => unit('tank'), def: () => unit('rifleman'), tile: tile('hills'), city: city(['walls']) },
  { label: 'Tank vs Spearman in city (tech gap)', atk: () => unit('tank'), def: () => unit('spearman'), tile: tile('grassland'), city: city(['walls']) },
  { label: 'Knight vs Tank (reverse tech gap)', atk: () => unit('knight'), def: () => unit('tank'), tile: tile('grassland') },
  { label: 'Battleship vs Musketman coastal city', atk: () => unit('battleship'), def: () => unit('musketman'), tile: tile('grassland'), city: city() },
  { label: 'Battleship vs Rifleman + Coastal Battery', atk: () => unit('battleship'), def: () => unit('rifleman'), tile: tile('grassland'), city: city(['coastal_defense']) },
  { label: 'Frigate vs Musketman coastal city', atk: () => unit('frigate'), def: () => unit('musketman'), tile: tile('grassland'), city: city() },
  { label: 'Battleship vs Frigate (at sea)', atk: () => unit('battleship'), def: () => unit('frigate'), tile: tile('ocean') },
  { label: 'Fighter vs Musketman in city + Flak', atk: () => unit('fighter'), def: () => unit('musketman'), tile: tile('grassland'), city: city(['sam_battery']) },
];

const rng = new RNG(12345);
const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));
console.log(pad('Matchup', 44), pad('A', 6), pad('D', 6), pad('exact', 7), pad('sim', 7), 'defense modifiers');
console.log('-'.repeat(110));
for (const c of cases) {
  const a0 = c.atk();
  const d0 = c.def();
  const s = combatStrengths(a0, d0, c.tile, c.city);
  const exact = attackWinChance(a0, d0, c.tile, c.city);
  let wins = 0;
  for (let i = 0; i < trials; i++) {
    const a = c.atk();
    const d = c.def();
    if (resolveCombat(a, d, c.tile, c.city, rng).attackerWins) wins++;
  }
  console.log(
    pad(c.label, 44),
    pad(s.attack.toFixed(1), 6),
    pad(s.defense.toFixed(1), 6),
    pad(`${(exact * 100).toFixed(0)}%`, 7),
    pad(`${((wins / trials) * 100).toFixed(0)}%`, 7),
    s.notes.join(', ')
  );
}
