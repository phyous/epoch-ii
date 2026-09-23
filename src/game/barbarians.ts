import type { Game } from './game';
import {
  BARBARIAN_CIV_ID,
  PLAYABLE_CIVS,
  UNIT_TYPES,
  type BarbarianLevel,
  type Unit,
} from './types';
import { isLand } from './map';
import { areAtWar, declareWar } from './diplomacy';
import { difficultyProfile } from './difficulty';
import { estimateAttackOdds } from './aiNav';

/** Spawn chance / strength by classic barbarian setting (small-map baseline). */
export function barbarianSpawnProfile(level: BarbarianLevel): {
  chance: number;
  minTurn: number;
  minCount: number;
  maxCount: number;
  aggression: number;
  /** Max live barbarian units on a small map (scaled by land area). */
  cap: number;
} {
  switch (level) {
    case 'off':
      return { chance: 0, minTurn: 9999, minCount: 0, maxCount: 0, aggression: 0, cap: 0 };
    case 'sedentary':
      return { chance: 0.05, minTurn: 60, minCount: 1, maxCount: 2, aggression: 0.6, cap: 4 };
    case 'restless':
      return { chance: 0.1, minTurn: 40, minCount: 1, maxCount: 3, aggression: 1, cap: 8 };
    case 'raging':
      return { chance: 0.3, minTurn: 25, minCount: 2, maxCount: 5, aggression: 1.4, cap: 24 };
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

/**
 * Barbarian unit ladder, gated by the tech of the most advanced civ so early
 * raiders match the era (warriors/archers first, not horsemen on turn 34).
 */
const BARB_LADDER: { id: string; tech: string | null }[] = [
  { id: 'warrior', tech: null },
  { id: 'archer', tech: 'warrior_code' },
  { id: 'horseman', tech: 'horseback_riding' },
  { id: 'swordsman', tech: 'iron_working' },
  { id: 'knight', tech: 'chivalry' },
  { id: 'musketman', tech: 'gunpowder' },
  { id: 'cannon', tech: 'metallurgy' },
  { id: 'cavalry', tech: 'leadership' },
  { id: 'rifleman', tech: 'conscription' },
];

export function barbarianUnitPool(game: Game): string[] {
  let leader: string[] = [];
  for (const c of game.civs) {
    if (!c.alive || c.isBarbarian) continue;
    if (c.techs.length > leader.length) leader = c.techs;
  }
  const known = new Set(leader);
  const unlocked = BARB_LADDER.filter(
    (r) =>
      UNIT_TYPES.some((u) => u.id === r.id) &&
      (r.tech === null ||
        known.has(r.tech) ||
        // archers show up once anyone has a few ancient techs
        (r.id === 'archer' && leader.length >= 5))
  ).map((r) => r.id);
  // Horsemen only once the world has moved past the first few techs
  const filtered = unlocked.filter((id) => id !== 'horseman' || leader.length >= 8);
  return filtered.slice(-3);
}

function mapScale(game: Game): number {
  let land = 0;
  for (const row of game.map.tiles) for (const t of row) if (isLand(t)) land++;
  return Math.max(0.5, land / 420);
}

export function spawnBarbarians(game: Game): string | null {
  ensureBarbarianCiv(game);
  const level: BarbarianLevel = game.config.barbarians ?? 'restless';
  const profile = barbarianSpawnProfile(level);
  if (profile.chance <= 0) return null;
  const diff = difficultyProfile(game.config.difficulty);
  if (game.turn < profile.minTurn + diff.barbarianDelay) return null;
  const scale = mapScale(game);
  const live = game.units.filter((u) => u.civId === BARBARIAN_CIV_ID).length;
  if (live >= Math.round(profile.cap * scale)) return null;
  // Ramp up over ~50 turns after the first possible raid.
  const ramp = Math.min(1, (game.turn - (profile.minTurn + diff.barbarianDelay) + 10) / 50);
  const chance = profile.chance * diff.barbarianChance * scale * ramp;
  if (!game.rng.chance(chance)) return null;

  // Unsettled land away from cities and armies; unexplored-by-everyone preferred.
  const seats = game.civs.filter((c) => c.alive && !c.isBarbarian).map((c) => c.id);
  const others = game.units.filter((u) => u.civId !== BARBARIAN_CIV_ID);
  const raiders = game.units.filter((u) => u.civId === BARBARIAN_CIV_ID);
  const minCityDist = level === 'raging' ? 4 : 6;
  const candidates: { x: number; y: number }[] = [];
  const weights: number[] = [];
  for (let y = 1; y < game.map.height - 1; y++) {
    for (let x = 1; x < game.map.width - 1; x++) {
      const t = game.map.tiles[y]![x]!;
      if (!isLand(t) || t.terrain === 'mountains') continue;
      if (game.cities.some((c) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) < minCityDist))
        continue;
      if (others.some((u) => Math.max(Math.abs(u.x - x), Math.abs(u.y - y)) < 4)) continue;
      // Spread raids out: no new band next to an existing one.
      if (raiders.some((u) => Math.max(Math.abs(u.x - x), Math.abs(u.y - y)) < 7)) continue;
      const unexplored = seats.every((id) => !t.explored[id]);
      // Raging hordes favour the frontier near settled land.
      const nearest = Math.min(
        99,
        ...game.cities.map((c) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y)))
      );
      candidates.push({ x, y });
      weights.push(level === 'raging' ? (nearest <= 8 ? 3 : 1) : unexplored ? 3 : 1);
    }
  }
  if (!candidates.length) return null;
  let roll = game.rng.next() * weights.reduce((a, b) => a + b, 0);
  let spot = candidates[candidates.length - 1]!;
  for (let i = 0; i < candidates.length; i++) {
    if (roll < weights[i]!) {
      spot = candidates[i]!;
      break;
    }
    roll -= weights[i]!;
  }
  // Early raids are small; full-size bands after turn 100.
  const maxCount =
    game.turn < 100 && level !== 'raging'
      ? Math.max(profile.minCount, profile.maxCount - 1)
      : profile.maxCount;
  const count = game.rng.intRange(profile.minCount, maxCount);
  const pool = barbarianUnitPool(game);
  for (let i = 0; i < count; i++) {
    const typeId = game.rng.pick(pool);
    const u = game.spawnUnit(BARBARIAN_CIV_ID, typeId, spot.x, spot.y);
    u.veteran = level === 'raging' && game.rng.chance(0.25) ? 1 : 0;
  }
  return `Barbarians spotted near (${spot.x},${spot.y})!`;
}

function isMilitary(u: Unit): boolean {
  const t = UNIT_TYPES.find((x) => x.id === u.typeId);
  return !!t && t.role === 'military';
}

export function runBarbarians(game: Game): void {
  ensureBarbarianCiv(game);
  const level: BarbarianLevel = game.config.barbarians ?? 'restless';
  if (level === 'off') return;
  const profile = barbarianSpawnProfile(level);
  const barbCiv = game.civs[BARBARIAN_CIV_ID]!;

  // Barbarian-held cities slowly raise a garrison so they are not free real estate.
  for (const city of game.cities) {
    if (city.civId !== BARBARIAN_CIV_ID) continue;
    const garrison = game.unitsAt(city.x, city.y).filter((u) => u.civId === BARBARIAN_CIV_ID);
    const want = level === 'raging' ? 2 : 1;
    if (garrison.length < want && game.rng.chance(level === 'raging' ? 0.15 : 0.08)) {
      const pool = barbarianUnitPool(game);
      game.spawnUnit(BARBARIAN_CIV_ID, pool[pool.length - 1]!, city.x, city.y).movesLeft = 0;
    }
  }

  // Raging hordes throw themselves at walls; calmer bands pick fights they can win.
  const minOdds = level === 'raging' ? 0.1 : level === 'restless' ? 0.35 : 0.45;
  const barbs = game.units.filter((u) => u.civId === BARBARIAN_CIV_ID && u.movesLeft > 0);
  for (const unit of barbs) {
    if (!game.units.includes(unit)) continue;
    // Hold one defender in each barbarian city.
    const home = game.cityAt(unit.x, unit.y);
    if (home && home.civId === BARBARIAN_CIV_ID) {
      const mates = game.unitsAt(unit.x, unit.y).filter((u) => u.civId === BARBARIAN_CIV_ID);
      if (mates[0] === unit) {
        unit.fortified = true;
        continue;
      }
    }

    let guard = 0;
    while (unit.movesLeft > 0 && guard++ < 4 && game.units.includes(unit)) {
      // 1) Attack an adjacent target when the odds are tolerable.
      let bestAdj: { x: number; y: number; odds: number } | null = null;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const x = unit.x + dx;
          const y = unit.y + dy;
          const t = game.map.tiles[y]?.[x];
          if (!t) continue;
          const city = game.cityAt(x, y);
          const foes = game.unitsAt(x, y).filter((u) => u.civId !== BARBARIAN_CIV_ID);
          if (!foes.length && !(city && city.civId !== BARBARIAN_CIV_ID)) continue;
          const odds = foes.length ? estimateAttackOdds(game, unit, x, y) : 1;
          if (!bestAdj || odds > bestAdj.odds) bestAdj = { x, y, odds };
        }
      }
      if (bestAdj && bestAdj.odds >= minOdds) {
        const target = game.unitsAt(bestAdj.x, bestAdj.y).find((u) => u.civId !== BARBARIAN_CIV_ID);
        if (target) {
          const oc = game.civs[target.civId]!;
          if (!areAtWar(barbCiv, oc)) declareWar(barbCiv, oc);
        }
        game.tryAttack(unit, bestAdj.x, bestAdj.y);
        break;
      }

      // 2) March on the most tempting nearby city (weak garrison, close).
      let best: { x: number; y: number; score: number } | null = null;
      for (const city of game.cities) {
        if (city.civId === BARBARIAN_CIV_ID) continue;
        const dist = Math.max(Math.abs(city.x - unit.x), Math.abs(city.y - unit.y));
        if (dist > 14) continue;
        const garrison = game.unitsAt(city.x, city.y).filter((u) => u.civId === city.civId && isMilitary(u)).length;
        const score = ((garrison === 0 ? 60 : 30 - garrison * 6) - dist * 3 + city.size) * profile.aggression;
        if (!best || score > best.score) best = { x: city.x, y: city.y, score };
      }
      if (!best) {
        // Nothing nearby: drift toward the closest settled area.
        let nearest: { x: number; y: number; d: number } | null = null;
        for (const city of game.cities) {
          if (city.civId === BARBARIAN_CIV_ID) continue;
          const d = Math.max(Math.abs(city.x - unit.x), Math.abs(city.y - unit.y));
          if (!nearest || d < nearest.d) nearest = { x: city.x, y: city.y, d };
        }
        if (!nearest) break;
        best = { x: nearest.x, y: nearest.y, score: 0 };
      }
      const path = game.findUnitPath(unit, best.x, best.y);
      const step = path[0];
      if (!step) break;
      const foe = game.unitsAt(step.x, step.y).some((u) => u.civId !== BARBARIAN_CIV_ID);
      const city = game.cityAt(step.x, step.y);
      if (foe || (city && city.civId !== BARBARIAN_CIV_ID)) {
        // Next step is the target itself; the adjacent-attack pass declined it.
        if (!foe) game.tryAttack(unit, step.x, step.y);
        break;
      }
      if (!game.moveUnit(unit, step.x, step.y)) break;
    }
  }
}
