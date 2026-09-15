import type { Game } from './game';
import {
  BARBARIAN_CIV_ID,
  PLAYABLE_CIVS,
  UNIT_TYPES,
  type BarbarianLevel,
  type Difficulty,
} from './types';
import { isLand } from './map';
import { areAtWar, declareWar } from './diplomacy';

/** Spawn chance / strength by classic barbarian setting. */
export function barbarianSpawnProfile(level: BarbarianLevel): {
  chance: number;
  minTurn: number;
  minCount: number;
  maxCount: number;
  aggression: number;
} {
  switch (level) {
    case 'off':
      return { chance: 0, minTurn: 9999, minCount: 0, maxCount: 0, aggression: 0 };
    case 'sedentary':
      return { chance: 0.06, minTurn: 25, minCount: 1, maxCount: 1, aggression: 0.6 };
    case 'restless':
      return { chance: 0.18, minTurn: 15, minCount: 1, maxCount: 3, aggression: 1 };
    case 'raging':
      return { chance: 0.35, minTurn: 8, minCount: 2, maxCount: 5, aggression: 1.4 };
  }
}

function difficultyBarbMult(d: Difficulty): number {
  switch (d) {
    case 'chieftain':
      return 0.7;
    case 'warlord':
      return 1;
    case 'prince':
      return 1.25;
    case 'king':
      return 1.5;
  }
}

export function ensureBarbarianCiv(game: Game): void {
  if (game.civs.some((c) => c.id === BARBARIAN_CIV_ID)) return;
  // Keep civs[] index-aligned with civ id (dense 0..BARBARIAN_CIV_ID).
  while (game.civs.length < BARBARIAN_CIV_ID) {
    const i = game.civs.length;
    game.civs.push({
      id: i,
      gold: 0,
      science: 0,
      scienceRate: 0,
      luxRate: 0,
      techs: [],
      researching: null,
      researchProgress: 0,
      met: [],
      atWar: [],
      alliances: [],
      ceasefires: [],
      embassies: [],
      attitudes: {},
      government: 'autocracy',
      pendingGovernment: null,
      anarchyTurns: 0,
      alive: false,
      score: 0,
    });
  }
  game.civs.push({
    id: BARBARIAN_CIV_ID,
    gold: 0,
    science: 0,
    scienceRate: 0,
    luxRate: 0,
    techs: [],
    researching: null,
    researchProgress: 0,
    met: [],
    atWar: PLAYABLE_CIVS.map((c) => c.id),
    alliances: [],
    ceasefires: [],
    embassies: [],
    attitudes: {},
    government: 'autocracy',
    pendingGovernment: null,
    anarchyTurns: 0,
    alive: true,
    score: 0,
    isBarbarian: true,
  });
  // Always at war with everyone
  for (const c of game.civs) {
    if (c.id === BARBARIAN_CIV_ID) continue;
    if (!c.atWar.includes(BARBARIAN_CIV_ID)) c.atWar.push(BARBARIAN_CIV_ID);
  }
}

export function spawnBarbarians(game: Game): string | null {
  ensureBarbarianCiv(game);
  const level: BarbarianLevel = game.config.barbarians ?? 'restless';
  const profile = barbarianSpawnProfile(level);
  if (profile.chance <= 0) return null;
  if (game.turn < profile.minTurn) return null;
  const chance = profile.chance * difficultyBarbMult(game.config.difficulty);
  if (!game.rng.chance(chance)) return null;

  // Prefer unexplored / unsettled land
  const candidates: { x: number; y: number }[] = [];
  for (let y = 1; y < game.map.height - 1; y++) {
    for (let x = 1; x < game.map.width - 1; x++) {
      const t = game.map.tiles[y]![x]!;
      if (!isLand(t)) continue;
      if (game.cityAt(x, y)) continue;
      const nearCity = game.cities.some((c) => Math.hypot(c.x - x, c.y - y) < 3);
      if (nearCity) continue;
      // unexplored by player preferred
      const unexplored = !t.explored[game.config.playerCivId];
      if (unexplored || game.rng.chance(0.2)) candidates.push({ x, y });
    }
  }
  if (!candidates.length) return null;
  const spot = game.rng.pick(candidates);
  const count = game.rng.intRange(profile.minCount, profile.maxCount);
  // Sedentary: weaker warriors only; raging: more archers/horsemen
  let types = ['warrior', 'warrior', 'archer', 'horseman'];
  if (level === 'sedentary') types = ['warrior', 'warrior', 'warrior'];
  else if (level === 'raging') types = ['warrior', 'archer', 'archer', 'horseman', 'horseman'];
  types = types.filter((id) => UNIT_TYPES.some((u) => u.id === id));
  for (let i = 0; i < count; i++) {
    const typeId = game.rng.pick(types);
    const u = game.spawnUnit(BARBARIAN_CIV_ID, typeId, spot.x, spot.y);
    u.veteran = level === 'raging' && game.rng.chance(0.25) ? 1 : 0;
  }
  return `Barbarians spotted near (${spot.x},${spot.y})!`;
}

export function runBarbarians(game: Game): void {
  ensureBarbarianCiv(game);
  const level: BarbarianLevel = game.config.barbarians ?? 'restless';
  if (level === 'off') return;
  const profile = barbarianSpawnProfile(level);
  const barbs = game.units.filter((u) => u.civId === BARBARIAN_CIV_ID && u.movesLeft > 0);
  for (const unit of barbs) {
    // Seek nearest undefended or weak city / unit
    let best: { x: number; y: number; score: number } | null = null;
    for (const city of game.cities) {
      if (city.civId === BARBARIAN_CIV_ID) continue;
      const garrison = game.unitsAt(city.x, city.y).filter((u) => u.civId === city.civId);
      const dist = Math.hypot(city.x - unit.x, city.y - unit.y);
      const score =
        ((garrison.length === 0 ? 100 : 40) - dist * 3 + city.size) * profile.aggression;
      if (!best || score > best.score) best = { x: city.x, y: city.y, score };
    }
    for (const other of game.units) {
      if (other.civId === BARBARIAN_CIV_ID) continue;
      const dist = Math.hypot(other.x - unit.x, other.y - unit.y);
      const engageRange = level === 'raging' ? 2.2 : 1.5;
      if (dist <= engageRange) {
        const civ = game.civs[unit.civId]!;
        const oc = game.civs[other.civId]!;
        if (!areAtWar(civ, oc)) declareWar(civ, oc);
        game.tryAttack(unit, other.x, other.y);
        break;
      }
    }
    if (unit.movesLeft <= 0) continue;
    if (best) {
      // Step toward
      const dx = Math.sign(best.x - unit.x);
      const dy = Math.sign(best.y - unit.y);
      const nx = unit.x + dx;
      const ny = unit.y + (dx === 0 ? dy : game.rng.chance(0.5) ? dy : 0);
      const enemy = game.unitsAt(nx, ny).find((u) => u.civId !== BARBARIAN_CIV_ID);
      const city = game.cityAt(nx, ny);
      if (enemy || (city && city.civId !== BARBARIAN_CIV_ID)) {
        game.tryAttack(unit, nx, ny);
      } else {
        game.moveUnit(unit, nx, ny);
      }
    }
  }
}
