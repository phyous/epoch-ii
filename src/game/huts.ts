import type { Game } from './game';
import type { Tile, Unit } from './types';
import { BARBARIAN_CIV_ID, CIVS, UNIT_TYPES } from './types';
import { isLand } from './map';
import { availableTechs, unlockedUnits } from './tech';
import { barbarianUnitPool, barbarianSpawnProfile, ensureBarbarianCiv } from './barbarians';
import { difficultyProfile } from './difficulty';
import { tileAt, cheb } from './geo';

/**
 * Tribal villages ("goody huts"). Stored on the tile as `tile.hut`.
 * TODO(ui): render tile.hut (small village sprite on explored tiles) — use `tileHasHut`.
 */
export function tileHasHut(t: Tile | undefined | null): boolean {
  return !!t && t.hut === true;
}

/** Roughly one hut per 25 land tiles, kept away from start positions and each other. */
export function placeHuts(game: Game, starts: { x: number; y: number }[]): number {
  const map = game.map;
  const land: Tile[] = [];
  for (let y = 1; y < map.height - 1; y++) {
    for (let x = map.wrap ? 0 : 1; x < map.width - (map.wrap ? 0 : 1); x++) {
      const t = map.tiles[y]![x]!;
      if (isLand(t)) land.push(t);
    }
  }
  const target = Math.round(land.length / 25);
  const placed: { x: number; y: number }[] = [];
  const candidates = land.filter(
    (t) =>
      t.terrain !== 'mountains' &&
      starts.every((s) => cheb(game.map, s.x, s.y, t.x, t.y) > 3)
  );
  // Fisher-Yates with the game RNG (deterministic per seed)
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = game.rng.int(i + 1);
    const tmp = candidates[i]!;
    candidates[i] = candidates[j]!;
    candidates[j] = tmp;
  }
  // Every seat gets 1–2 villages within about 6 tiles of its start, so the human
  // has something to find before the AI explorers sweep the map.
  const d8 = (a: { x: number; y: number }, b: { x: number; y: number }) => cheb(game.map, a.x, a.y, b.x, b.y);
  for (const s of starts) {
    const near = candidates.filter((t) => {
      const d = d8(s, t);
      return d >= 4 && d <= 6 && starts.every((o) => o === s || d8(o, t) > 6);
    });
    let got = 0;
    for (const t of near) {
      if (got >= 2) break;
      if (placed.some((p) => d8(p, t) < 3)) continue;
      t.hut = true;
      placed.push({ x: t.x, y: t.y });
      got++;
    }
  }
  for (const t of candidates) {
    if (placed.length >= target) break;
    if (placed.some((p) => d8(p, t) < 3)) continue;
    t.hut = true;
    placed.push({ x: t.x, y: t.y });
  }
  return placed.length;
}

type HutOutcome = 'gold' | 'tech' | 'mercenaries' | 'city' | 'settler' | 'barbarians' | 'nothing';

/**
 * Resolve a land unit entering a hut tile. Returns the log line (also logged).
 * Barbarians never pop huts.
 */
export function enterHut(game: Game, unit: Unit): string | null {
  const tile = tileAt(game.map, unit.x, unit.y);
  if (!tile || !tile.hut) return null;
  if (unit.civId === BARBARIAN_CIV_ID) return null;
  const civ = game.civs[unit.civId];
  if (!civ || civ.isBarbarian) return null;
  tile.hut = false;

  // Never unleash raiders next to a capital, nor early on near anyone's cities.
  const nearCapital = game.cities.some(
    (c) =>
      c.buildings.includes('palace') &&
      cheb(game.map, c.x, c.y, unit.x, unit.y) <= 4
  );
  const nearCity = game.cities.some(
    (c) => cheb(game.map, c.x, c.y, unit.x, unit.y) <= 3
  );
  const level = game.config.barbarians ?? 'restless';
  const firstRaid =
    barbarianSpawnProfile(level).minTurn + difficultyProfile(game.config.difficulty).barbarianDelay;
  const barbsAllowed =
    level !== 'off' &&
    game.turn >= Math.max(20, firstRaid) &&
    !nearCapital &&
    !(nearCity && game.turn < 60);
  // Civ II: villages stop handing out advances once any civ knows Invention.
  const inventionKnown = game.civs.some((c) => c.alive && !c.isBarbarian && c.techs.includes('invention'));
  const techs = inventionKnown ? [] : availableTechs(civ).filter((t) => t.id !== 'future_tech');
  // A free city needs open land away from other cities (Civ II).
  const cityOk =
    isLand(tile) &&
    !game.cities.some((c) => cheb(game.map, c.x, c.y, unit.x, unit.y) <= 3);

  const table: [HutOutcome, number][] = [
    ['gold', 30],
    ['tech', techs.length ? 20 : 0],
    ['mercenaries', 18],
    ['city', cityOk ? 8 : 0],
    ['settler', 6],
    ['barbarians', barbsAllowed ? 13 : 0],
    ['nothing', 5],
  ];
  const total = table.reduce((a, [, w]) => a + w, 0);
  let roll = game.rng.next() * total;
  let outcome: HutOutcome = 'gold';
  for (const [o, w] of table) {
    if (roll < w) {
      outcome = o;
      break;
    }
    roll -= w;
  }

  const who =
    unit.civId === game.config.playerCivId ? 'Your explorers' : `The ${CIVS[unit.civId]!.name}`;
  let msg = '';
  switch (outcome) {
    case 'gold': {
      // Civ II: 25, 50 or 100 gold (50 most often).
      const gold = game.rng.pick([25, 50, 50, 100]);
      civ.gold += gold;
      msg = `${who} found ${gold} gold in an abandoned village.`;
      break;
    }
    case 'nothing': {
      msg = `${who} found the village abandoned and empty.`;
      break;
    }
    case 'city': {
      const c = game.spawnCity(unit.civId, unit.x, unit.y, 1);
      if (c.buildings.includes('palace') && game.cities.some((o) => o.civId === unit.civId && o.id !== c.id && o.buildings.includes('palace'))) {
        c.buildings = c.buildings.filter((b) => b !== 'palace');
      }
      // Written from the finder's side: "us" only when it is the player's village.
      const joins = unit.civId === game.config.playerCivId ? 'us' : 'them';
      msg = `${who} found a friendly village that joins ${joins} as the city of ${c.name}!`;
      game.refreshVision(unit.civId);
      break;
    }
    case 'tech': {
      techs.sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
      const pool = techs.slice(0, Math.min(3, techs.length));
      const tech = game.rng.pick(pool);
      civ.techs.push(tech.id);
      if (civ.researching === tech.id) {
        civ.researching = null;
        civ.researchProgress = 0;
        if (unit.civId === game.config.playerCivId && game.config.scenario !== 'tiny') {
          game.playerJustDiscovered = tech.id;
        }
      }
      msg = `${who} learned ${tech.name} from village scrolls.`;
      if (unit.civId === game.config.playerCivId) game.checkGovernmentPrompt();
      break;
    }
    case 'mercenaries': {
      const typeId = mercenaryType(game, unit.civId);
      const u = game.spawnUnit(unit.civId, typeId, unit.x, unit.y);
      u.movesLeft = 0;
      msg = `${who} were joined by mercenaries (${UNIT_TYPES.find((t) => t.id === typeId)!.name}).`;
      break;
    }
    case 'settler': {
      const u = game.spawnUnit(unit.civId, 'settler', unit.x, unit.y);
      u.movesLeft = 0;
      msg = `${who} met nomads who join as Settlers.`;
      break;
    }
    case 'barbarians': {
      ensureBarbarianCiv(game);
      const count =
        level === 'raging' ? 3 : level === 'sedentary' || level === 'villages' || game.turn < 60 ? 1 : 2;
      const spots: { x: number; y: number }[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const t = tileAt(game.map, unit.x + dx, unit.y + dy);
          if (!t || !isLand(t) || game.cityAt(t.x, t.y)) continue;
          if (game.unitsAt(t.x, t.y).some((o) => o.civId !== BARBARIAN_CIV_ID)) continue;
          spots.push({ x: t.x, y: t.y });
        }
      }
      if (!spots.length) {
        civ.gold += 25;
        msg = `${who} found 25 gold in a deserted village.`;
        break;
      }
      const pool = barbarianUnitPool(game);
      for (let i = 0; i < count; i++) {
        const s = spots[i % spots.length]!;
        game.spawnUnit(BARBARIAN_CIV_ID, game.rng.pick(pool), s.x, s.y).movesLeft = 0;
      }
      msg = `${who} stirred up a band of barbarians!`;
      break;
    }
  }
  // Tagged with the finder: a rival's village news stays hidden until we know them,
  // and the player's own finds reach the turn report and a toast (PLAY83).
  game.log(msg, outcome === 'barbarians' ? 'combat' : 'info', { x: unit.x, y: unit.y }, [unit.civId]);
  if (unit.civId === game.config.playerCivId && Array.isArray(game.playerHutFinds)) game.playerHutFinds.push(msg);
  return msg;
}

function mercenaryType(game: Game, civId: number): string {
  const civ = game.civs[civId]!;
  const avail = new Set(unlockedUnits(civ).filter((id) => !UNIT_TYPES.find((t) => t.id === id)?.unbuildable));
  const land = UNIT_TYPES.filter(
    (u) => u.domain === 'land' && u.role === 'military' && avail.has(u.id) && u.id !== 'marines'
  ).sort((a, b) => b.attack + b.defense - (a.attack + a.defense) || a.cost - b.cost);
  const best = land[0];
  // Early game: horsemen/archers even without the tech (classic mercenary feel)
  if (!best || best.attack + best.defense < 5) return game.rng.chance(0.5) ? 'horseman' : 'archer';
  return best.id;
}
