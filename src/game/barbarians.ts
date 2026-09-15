import type { Game } from './game';
import { BARBARIAN_CIV_ID, UNIT_TYPES } from './types';
import { isLand } from './map';
import { areAtWar, declareWar } from './diplomacy';

export function ensureBarbarianCiv(game: Game): void {
  if (game.civs.some((c) => c.id === BARBARIAN_CIV_ID)) return;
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
    atWar: [0, 1, 2, 3],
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
  if (game.turn < 15) return null;
  if (!game.rng.chance(0.18)) return null;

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
  const count = game.rng.intRange(1, 3);
  const types = ['warrior', 'warrior', 'archer', 'horseman'].filter((id) =>
    UNIT_TYPES.some((u) => u.id === id)
  );
  for (let i = 0; i < count; i++) {
    const typeId = game.rng.pick(types);
    const u = game.spawnUnit(BARBARIAN_CIV_ID, typeId, spot.x, spot.y);
    u.veteran = 0;
  }
  return `Raiders spotted near (${spot.x},${spot.y})!`;
}

export function runBarbarians(game: Game): void {
  ensureBarbarianCiv(game);
  const barbs = game.units.filter((u) => u.civId === BARBARIAN_CIV_ID && u.movesLeft > 0);
  for (const unit of barbs) {
    // Seek nearest undefended or weak city / unit
    let best: { x: number; y: number; score: number } | null = null;
    for (const city of game.cities) {
      if (city.civId === BARBARIAN_CIV_ID) continue;
      const garrison = game.unitsAt(city.x, city.y).filter((u) => u.civId === city.civId);
      const dist = Math.hypot(city.x - unit.x, city.y - unit.y);
      const score = (garrison.length === 0 ? 100 : 40) - dist * 3 + city.size;
      if (!best || score > best.score) best = { x: city.x, y: city.y, score };
    }
    for (const other of game.units) {
      if (other.civId === BARBARIAN_CIV_ID) continue;
      const dist = Math.hypot(other.x - unit.x, other.y - unit.y);
      if (dist <= 1.5) {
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
