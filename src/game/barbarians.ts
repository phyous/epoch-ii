import type { Game } from './game';
import {
  BARBARIAN_CIV_ID,
  PLAYABLE_CIVS,
  UNIT_TYPES,
  type BarbarianLevel,
  type Unit,
  isOedoYear,
} from './types';
import { isLand, isOcean, isCoastal } from './map';
import { areAtWar, declareWar } from './diplomacy';
import { difficultyProfile } from './difficulty';
import { estimateAttackOdds } from './aiNav';
import { tileAt, wrapX, cheb } from './geo';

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
    case 'villages':
      // Civ II "Villages Only": no uprisings; only villages release (small) bands.
      return { chance: 0, minTurn: 60, minCount: 1, maxCount: 1, aggression: 0.6, cap: 4 };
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

/** Ship a sea-borne raid arrives in: the most advanced hull the world knows. */
function barbarianBoat(game: Game): string {
  let leader: string[] = [];
  for (const c of game.civs) {
    if (!c.alive || c.isBarbarian) continue;
    if (c.techs.length > leader.length) leader = c.techs;
  }
  const known = new Set(leader);
  if (known.has('industrialization') && UNIT_TYPES.some((u) => u.id === 'transport_ship')) return 'transport_ship';
  if (known.has('magnetism')) return 'galleon';
  if (known.has('navigation')) return 'caravel';
  return 'trireme';
}


/** Tile visible to any seated (non-barbarian, living) civ. */
function seenByAnyone(game: Game, x: number, y: number): boolean {
  const t = tileAt(game.map, x, y)!;
  return game.civs.some((c) => c.alive && !c.isBarbarian && t.visible[c.id]);
}

function pickWeighted<T>(game: Game, items: T[], weights: number[]): T {
  let roll = game.rng.next() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    if (roll < weights[i]!) return items[i]!;
    roll -= weights[i]!;
  }
  return items[items.length - 1]!;
}

/** Civ II barbarian tribes, named in raid messages (by era). */
const TRIBES_ANCIENT = ['Huns', 'Goths', 'Vandals', 'Visigoths', 'Celts', 'Scythians'];
const TRIBES_LATER = ['Mongols', 'Vikings', 'Tatars', 'Saracens', 'Pirates', 'Corsairs'];

export function tribeName(game: Game): string {
  const late = game.civs.some((c) => c.alive && !c.isBarbarian && c.techs.includes('navigation'));
  return game.rng.pick(late ? TRIBES_LATER : TRIBES_ANCIENT);
}

/** Spawn `count` raiders plus a barbarian leader on (x, y). */
function spawnBand(game: Game, level: BarbarianLevel, count: number, x: number, y: number): Unit[] {
  const pool = barbarianUnitPool(game);
  const out: Unit[] = [];
  for (let i = 0; i < count; i++) {
    const u = game.spawnUnit(BARBARIAN_CIV_ID, game.rng.pick(pool), x, y);
    u.veteran = level === 'raging' && game.rng.chance(0.25) ? 1 : 0;
    out.push(u);
  }
  const leader = game.spawnUnit(BARBARIAN_CIV_ID, 'barbarian_leader', x, y);
  leader.barbLeader = true;
  out.push(leader);
  return out;
}

function bandSize(game: Game, level: BarbarianLevel): number {
  const profile = barbarianSpawnProfile(level);
  // Early raids are small; full-size bands after turn 100.
  const maxCount =
    game.turn < 100 && level !== 'raging' ? Math.max(profile.minCount, profile.maxCount - 1) : profile.maxCount;
  return game.rng.intRange(profile.minCount, maxCount);
}

/** Classic land band: unsettled land away from cities and armies. */
function spawnLandBand(game: Game, level: BarbarianLevel): string | null {
  const seats = game.civs.filter((c) => c.alive && !c.isBarbarian).map((c) => c.id);
  const others = game.units.filter((u) => u.civId !== BARBARIAN_CIV_ID);
  const raiders = game.units.filter((u) => u.civId === BARBARIAN_CIV_ID);
  const minCityDist = level === 'raging' ? 4 : 5;
  const candidates: { x: number; y: number }[] = [];
  const weights: number[] = [];
  for (let y = 1; y < game.map.height - 1; y++) {
    for (let x = game.map.wrap ? 0 : 1; x < game.map.width - (game.map.wrap ? 0 : 1); x++) {
      const t = tileAt(game.map, x, y)!;
      if (!isLand(t) || t.terrain === 'mountains') continue;
      if (game.cities.some((c) => cheb(game.map, c.x, c.y, x, y) < minCityDist)) continue;
      if (others.some((u) => cheb(game.map, u.x, u.y, x, y) < 3)) continue;
      // Spread raids out: no new band next to an existing one.
      if (raiders.some((u) => cheb(game.map, u.x, u.y, x, y) < 6)) continue;
      const unexplored = seats.every((id) => !t.explored[id]);
      const nearest = Math.min(99, ...game.cities.map((c) => cheb(game.map, c.x, c.y, x, y)));
      // Bands form where they can reach someone: frontier land beats empty wilds.
      if (nearest > 14) continue;
      candidates.push({ x, y });
      weights.push(level === 'raging' ? (nearest <= 8 ? 3 : 1) : unexplored ? 3 : nearest <= 9 ? 2 : 1);
    }
  }
  if (!candidates.length) return null;
  const spot = pickWeighted(game, candidates, weights);
  spawnBand(game, level, bandSize(game, level), spot.x, spot.y);
  game.lastBarbSpot = { x: spot.x, y: spot.y };
  return `Barbarians spotted ${game.combatPlaceLabel(spot.x, spot.y)}! The ${tribeName(game)} are on the move.`;
}

/**
 * Uprising fallback for crowded maps (Civ II rebels): a small band appears in the fog
 * much closer to cities when no free land qualifies.
 */
function spawnUprising(game: Game, level: BarbarianLevel): string | null {
  const others = game.units.filter((u) => u.civId !== BARBARIAN_CIV_ID);
  const candidates: { x: number; y: number }[] = [];
  const weights: number[] = [];
  for (let y = 1; y < game.map.height - 1; y++) {
    for (let x = game.map.wrap ? 0 : 1; x < game.map.width - (game.map.wrap ? 0 : 1); x++) {
      const t = tileAt(game.map, x, y)!;
      if (!isLand(t) || t.terrain === 'mountains' || game.cityAt(x, y)) continue;
      if (game.unitsAt(x, y).length) continue;
      const nearest = Math.min(99, ...game.cities.map((c) => cheb(game.map, c.x, c.y, x, y)));
      if (nearest < 3 || nearest > 7) continue;
      if (others.some((u) => cheb(game.map, u.x, u.y, x, y) < 2)) continue;
      if (seenByAnyone(game, x, y)) continue;
      candidates.push({ x, y });
      weights.push(t.terrain === 'hills' || t.terrain === 'forest' || t.terrain === 'jungle' ? 2 : 1);
    }
  }
  if (!candidates.length) return null;
  const spot = pickWeighted(game, candidates, weights);
  spawnBand(game, level, Math.max(1, bandSize(game, level) - 1), spot.x, spot.y);
  game.lastBarbSpot = { x: spot.x, y: spot.y };
  return `An uprising! Barbarians rise in the hills ${game.combatPlaceLabel(spot.x, spot.y)}! The ${tribeName(game)} threaten our lands.`;
}

/** Civ II sea-borne raid: a barbarian boat carrying 2–4 raiders appears off a coastal city. */
function spawnSeaRaid(game: Game, level: BarbarianLevel): string | null {
  const targets = game.cities.filter(
    (c) => c.civId !== BARBARIAN_CIV_ID && game.civs[c.civId]?.alive && isCoastal(game.map, c.x, c.y)
  );
  if (!targets.length) return null;
  const city = pickWeighted(game, targets, targets.map((c) => 1 + c.size));
  const spots: { x: number; y: number }[] = [];
  const weights: number[] = [];
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = wrapX(game.map, city.x + dx);
      const y = city.y + dy;
      const t = tileAt(game.map, x, y);
      if (!t || !isOcean(t)) continue;
      const d = cheb(game.map, x, y, city.x, city.y);
      if (d < 2) continue;
      if (game.unitsAt(x, y).length) continue;
      spots.push({ x, y });
      weights.push(t.visible[city.civId] ? 1 : 3);
    }
  }
  if (!spots.length) return null;
  const spot = pickWeighted(game, spots, weights);
  const boat = game.spawnUnit(BARBARIAN_CIV_ID, barbarianBoat(game), spot.x, spot.y);
  const want = level === 'sedentary' ? 2 : level === 'raging' ? game.rng.intRange(3, 4) : game.rng.intRange(2, game.turn < 100 ? 3 : 4);
  const band = spawnBand(game, level, want, spot.x, spot.y);
  for (const u of band) {
    u.embarkedOn = boat.id;
    boat.cargo.push(u.id);
  }
  game.lastBarbSpot = { x: spot.x, y: spot.y };
  return `Barbarian ships sighted off ${city.name}! The ${tribeName(game)} come by sea.`;
}

export function spawnBarbarians(game: Game): string | null {
  ensureBarbarianCiv(game);
  const level: BarbarianLevel = game.config.barbarians ?? 'restless';
  const profile = barbarianSpawnProfile(level);
  if (profile.chance <= 0) return null;
  const diff = difficultyProfile(game.config.difficulty);
  // Grace period: no raids before the level's first turn (+ difficulty delay).
  const first = profile.minTurn + diff.barbarianDelay;
  if (game.turn < first) return null;
  const scale = mapScale(game);
  const live = game.units.filter((u) => u.civId === BARBARIAN_CIV_ID).length;
  if (live >= Math.round(profile.cap * scale)) return null;
  // Ramp up over ~50 turns after the first possible raid.
  const ramp = Math.min(1, (game.turn - first + 10) / 50);
  // MAP-20: raids and uprisings arrive on Oedo years (every 4th turn) at four times
  // the per-turn chance, so the long-run rate is unchanged.
  if (!isOedoYear(game.turn)) return null;
  const chance = Math.min(0.95, 4 * profile.chance * diff.barbarianChance * Math.max(0.75, scale) * ramp);
  if (!game.rng.chance(chance)) return null;

  // Sea raids once the world sails (Civ II); otherwise land bands, then uprisings.
  const sailing = game.civs.some((c) => c.alive && !c.isBarbarian && c.techs.includes('map_making'));
  const seaFirst = sailing && game.turn >= first + 10 && game.rng.chance(0.4);
  return (
    (seaFirst ? spawnSeaRaid(game, level) : null) ??
    spawnLandBand(game, level) ??
    spawnUprising(game, level) ??
    (sailing ? spawnSeaRaid(game, level) : null)
  );
}

/** Barbarian boats sail at their target and put the raiders ashore next to it. */
function runBarbarianBoats(game: Game): void {
  const boats = game.units.filter(
    (u) => u.civId === BARBARIAN_CIV_ID && UNIT_TYPES.find((t) => t.id === u.typeId)?.domain === 'sea'
  );
  for (const boat of boats) {
    if (!game.units.includes(boat)) continue;
    if (!boat.cargo.length) {
      game.removeUnit(boat); // raiders ashore: the boat slips away
      continue;
    }
    let target: { x: number; y: number } | null = null;
    let td = Infinity;
    for (const c of game.cities) {
      if (c.civId === BARBARIAN_CIV_ID) continue;
      const d = cheb(game.map, c.x, c.y, boat.x, boat.y);
      if (d < td) {
        td = d;
        target = c;
      }
    }
    const tryUnload = (force: boolean): boolean => {
      let best: { x: number; y: number } | null = null;
      let bd = Infinity;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = wrapX(game.map, boat.x + dx);
          const y = boat.y + dy;
          const t = tileAt(game.map, x, y);
          if (!t || !isLand(t) || game.cityAt(x, y)) continue;
          if (game.unitsAt(x, y).some((o) => o.civId !== BARBARIAN_CIV_ID)) continue;
          const d = target ? cheb(game.map, x, y, target.x, target.y) : 0;
          if (d < bd) {
            bd = d;
            best = { x, y };
          }
        }
      }
      if (!best || (!force && bd > 2)) return false;
      for (const id of [...boat.cargo]) {
        const u = game.units.find((o) => o.id === id);
        if (!u) continue;
        u.embarkedOn = null;
        u.x = best.x;
        u.y = best.y;
        u.movesLeft = 0;
      }
      boat.cargo = [];
      game.removeUnit(boat);
      return true;
    };
    if (tryUnload(false)) continue;
    if (!target) {
      tryUnload(true);
      continue;
    }
    const path = game.findUnitPath(boat, target.x, target.y);
    let steps = 0;
    while (boat.movesLeft > 0 && path.length > 1 && steps++ < 6) {
      const step = path.shift()!;
      if (game.unitsAt(step.x, step.y).some((o) => o.civId !== BARBARIAN_CIV_ID)) break;
      if (!game.moveUnit(boat, step.x, step.y)) break;
      if (tryUnload(false)) break;
    }
    if (game.units.includes(boat) && (!path.length || steps === 0)) tryUnload(true);
  }
}

/** Leaders shadow their band; alone they try to slip away from pursuers. */
function runBarbarianLeaders(game: Game): void {
  for (const lead of game.units.filter((u) => u.civId === BARBARIAN_CIV_ID && u.barbLeader && u.embarkedOn === null)) {
    if (!game.units.includes(lead)) continue;
    lead.movesLeft = Math.max(lead.movesLeft, 1);
    const band = game.units.filter(
      (u) => u.civId === BARBARIAN_CIV_ID && !u.barbLeader && u.embarkedOn === null && u.id !== lead.id
    );
    if (band.some((u) => u.x === lead.x && u.y === lead.y)) continue;
    let near: Unit | null = null;
    let nd = Infinity;
    for (const u of band) {
      const d = cheb(game.map, u.x, u.y, lead.x, lead.y);
      if (d < nd) {
        nd = d;
        near = u;
      }
    }
    if (near && nd <= 8) {
      const path = game.findUnitPath(lead, near.x, near.y);
      for (const step of path) {
        if (lead.movesLeft <= 0) break;
        if (game.unitsAt(step.x, step.y).some((o) => o.civId !== BARBARIAN_CIV_ID) || game.cityAt(step.x, step.y)) break;
        if (!game.moveUnit(lead, step.x, step.y)) break;
      }
      continue;
    }
    // Alone: step away from the nearest foreign unit.
    const foes = game.units.filter((u) => u.civId !== BARBARIAN_CIV_ID && cheb(game.map, u.x, u.y, lead.x, lead.y) <= 3);
    if (!foes.length) continue;
    let best: { x: number; y: number } | null = null;
    let bs = -Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = wrapX(game.map, lead.x + dx);
        const y = lead.y + dy;
        const t = tileAt(game.map, x, y);
        if (!t || !isLand(t) || game.cityAt(x, y) || game.unitsAt(x, y).some((o) => o.civId !== BARBARIAN_CIV_ID)) continue;
        const s = Math.min(...foes.map((f) => cheb(game.map, f.x, f.y, x, y)));
        if (s > bs) {
          bs = s;
          best = { x, y };
        }
      }
    }
    if (best && (best.x !== lead.x || best.y !== lead.y)) game.moveUnit(lead, best.x, best.y);
  }
}

/** Ransom the raiders ask to spare an undefended city (Civ II: scales with the treasury). */
export function ransomQuote(game: Game, civId: number): number {
  const gold = game.civs[civId]?.gold ?? 0;
  return Math.max(50, Math.min(1000, Math.round((gold * 0.5) / 10) * 10));
}

/** Barbarian raiders within `r` tiles of (x, y). */
export function raidersNear(game: Game, x: number, y: number, r = 2): Unit[] {
  return game.units.filter(
    (u) => u.civId === BARBARIAN_CIV_ID && u.embarkedOn === null && cheb(game.map, u.x, u.y, x, y) <= r
  );
}

/**
 * Offer ransoms: a barbarian band (with its leader) next to an undefended city asks
 * for gold. AI civs pay when they can afford it (the band disperses); the player is
 * asked through `game.pendingRansom` (Game.payBarbarianRansom). Once per city per 10 turns.
 */
function offerRansoms(game: Game): void {
  // An unanswered demand from an earlier turn counts as refused (the raiders move on).
  if (game.pendingRansom && game.pendingRansom.turn < game.turn) game.pendingRansom = null;
  for (const city of game.cities) {
    if (city.civId === BARBARIAN_CIV_ID) continue;
    const civ = game.civs[city.civId];
    if (!civ || !civ.alive) continue;
    if (game.unitsAt(city.x, city.y).some((u) => u.civId === city.civId && isMilitary(u))) continue;
    const band = raidersNear(game, city.x, city.y, 1).filter((u) => !u.barbLeader);
    if (!band.length || !raidersNear(game, city.x, city.y, 2).some((u) => u.barbLeader)) continue;
    const offers = (game.ransomOffers ??= {});
    if ((offers[city.id] ?? -99) > game.turn - 10) continue;
    offers[city.id] = game.turn;
    const quote = ransomQuote(game, city.civId);
    if (city.civId === game.config.playerCivId) {
      game.pendingRansom = { cityId: city.id, gold: quote, turn: game.turn };
      continue;
    }
    if (civ.gold >= quote) game.barbarianRansom(city.id, true);
  }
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
  // Civ II: a barbarian city builds only the unit type that captured it (captorType).
  for (const city of game.cities) {
    if (city.civId !== BARBARIAN_CIV_ID) continue;
    const garrison = game.unitsAt(city.x, city.y).filter((u) => u.civId === BARBARIAN_CIV_ID);
    const want = level === 'raging' ? 2 : 1;
    if (garrison.length < want && game.rng.chance(level === 'raging' ? 0.15 : 0.08)) {
      const pool = barbarianUnitPool(game);
      const captorType = city.captorType && UNIT_TYPES.some((t) => t.id === city.captorType) ? city.captorType : null;
      game.spawnUnit(BARBARIAN_CIV_ID, captorType ?? pool[pool.length - 1]!, city.x, city.y).movesLeft = 0;
    }
  }

  // Civ II: barbarian cities grow slowly (they keep only half their food each turn).
  for (const city of game.cities) if (city.civId === BARBARIAN_CIV_ID) city.food = Math.floor(city.food / 2);

  // Civ II ransom: raiders next to an undefended city offer to spare it for gold.
  offerRansoms(game);

  // Raging hordes throw themselves at walls; calmer bands pick fights they can win.
  const minOdds = level === 'raging' ? 0.1 : level === 'restless' ? 0.35 : 0.45;
  runBarbarianBoats(game);
  const barbs = game.units.filter(
    (u) =>
      u.civId === BARBARIAN_CIV_ID &&
      u.movesLeft > 0 &&
      u.embarkedOn === null &&
      !u.barbLeader &&
      UNIT_TYPES.find((t) => t.id === u.typeId)?.domain === 'land'
  );
  const ransomCity = game.pendingRansom ? game.cities.find((c) => c.id === game.pendingRansom!.cityId) : undefined;
  for (const unit of barbs) {
    if (!game.units.includes(unit)) continue;
    // Waiting for the player's answer to a ransom demand.
    if (ransomCity && cheb(game.map, unit.x, unit.y, ransomCity.x, ransomCity.y) <= 2) continue;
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
          const x = wrapX(game.map, unit.x + dx);
          const y = unit.y + dy;
          const t = tileAt(game.map, x, y);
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
        const dist = cheb(game.map, city.x, city.y, unit.x, unit.y);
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
          const d = cheb(game.map, city.x, city.y, unit.x, unit.y);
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
  runBarbarianLeaders(game);
}
