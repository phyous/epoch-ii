import { formatYear } from './year';
import type { City, CivState, Unit, VictoryInfo, BarbarianLevel, Difficulty } from './types';
import { CIVS, BARBARIAN_CIV_ID, BUILDINGS } from './types';
import { FUTURE_TECH_SCORE } from './techBonuses';
import { futureTechCount } from './tech';
import { difficultyProfile } from './difficulty';

export interface EmpireStats {
  score: number;
  cities: number;
  techs: number;
  units: number;
  population: number;
  wonders: number;
}

const WONDER_IDS = new Set(BUILDINGS.filter((b) => b.wonder).map((b) => b.id));

/**
 * World facts the Civ II score needs beyond a civ and its cities (pollution on the map,
 * turns of world peace, barbarian setting). Game.scoreContext() builds one; when a
 * caller omits it, the context of the game that owns `cities` is used (registered by
 * Game.installRules), so `computeCivScore(civ, game.cities)` still counts everything.
 */
export interface ScoreContext {
  /**
   * Polluted tiles charged to a civ (Civ II: −10 each): a number, or a function of the
   * civ id (Game.scoreContext counts the tiles in each civ's city radii, so one civ's
   * smokestacks do not sink everyone's score on a big map).
   */
  pollutedTiles: number | ((civId: number) => number);
  /** Turns with no unit killed anywhere (Civ II: 3 each, max 100 points). */
  peaceTurns: number;
  barbarians: BarbarianLevel;
  /** The game's leader names (Game.leaderOf: chosen gender, typed or edited names). */
  leaderOf?: (civId: number) => string;
}

let scoreHost: { cities: () => City[]; ctx: () => ScoreContext } | null = null;

/** Game.installRules: let context-free score calls find this game's world facts. */
export function registerScoreHost(host: { cities: () => City[]; ctx: () => ScoreContext } | null): void {
  scoreHost = host;
}

function hostContext(cities: City[]): ScoreContext | null {
  if (!scoreHost) return null;
  try {
    return scoreHost.cities() === cities ? scoreHost.ctx() : null;
  } catch {
    return null;
  }
}

/** Future Technology levels a civ has learned (kept for callers of the old helper). */
export function futureTechLevel(civ: CivState): number {
  return futureTechCount(civ);
}

/** Civ II score points (VIC-05..11). */
export const SCORE_RULES = {
  happy: 2,
  content: 1,
  unhappy: 0,
  wonder: 20,
  futureTech: FUTURE_TECH_SCORE,
  peacePerTurn: 3,
  peaceMax: 100,
  pollution: -10,
  /** Points per 10,000 colonists that arrive at Alpha Centauri, × success chance. */
  spacePer10k: 100,
  barbarians: { off: -50, sedentary: -25, restless: 0, raging: 25 } as Record<BarbarianLevel, number>,
};

export interface ScoreBreakdown {
  happy: number;
  content: number;
  unhappy: number;
  /** Citizens working as specialists (count as content). */
  specialists: number;
  citizenPts: number;
  wonders: number;
  wonderPts: number;
  futureTechs: number;
  futurePts: number;
  peaceTurns: number;
  peacePts: number;
  pollutedTiles: number;
  pollutionPts: number;
  colonists: number;
  spacePts: number;
  barbarians: BarbarianLevel;
  barbarianPts: number;
  total: number;
}

/** Civ II score, line by line (the Civ Score screen and the end screen show these rows). */
export function scoreBreakdown(civ: CivState, cities: City[], ctxIn?: ScoreContext | null): ScoreBreakdown {
  const ctx = ctxIn ?? hostContext(cities);
  const mine = cities.filter((c) => c.civId === civ.id);
  let happy = 0;
  let content = 0;
  let unhappy = 0;
  let specialists = 0;
  let wonders = 0;
  for (const city of mine) {
    happy += Math.max(0, city.happy | 0);
    content += Math.max(0, city.content | 0);
    unhappy += Math.max(0, city.unhappy | 0);
    const sp = city.specialists;
    if (sp) specialists += (sp.entertainer | 0) + (sp.taxman | 0) + (sp.scientist | 0);
    for (const b of Array.isArray(city.buildings) ? city.buildings : []) if (WONDER_IDS.has(b)) wonders += 1;
  }
  const R = SCORE_RULES;
  const citizenPts = happy * R.happy + (content + specialists) * R.content + unhappy * R.unhappy;
  const futureTechs = futureTechCount(civ);
  const peaceTurns = Math.max(0, ctx?.peaceTurns ?? 0);
  const peacePts = Math.min(R.peaceMax, peaceTurns * R.peacePerTurn);
  const pt = ctx?.pollutedTiles ?? 0;
  const pollutedTiles = Math.max(0, typeof pt === 'function' ? pt(civ.id) : pt);
  const sp = civ.space;
  const colonists = sp?.arrived ? sp.colonists ?? 0 : 0;
  const spacePts = sp?.arrived ? Math.round((colonists / 10000) * R.spacePer10k * (sp.successAtLaunch ?? 1)) : 0;
  const barbarians = ctx?.barbarians ?? 'restless';
  const barbarianPts = R.barbarians[barbarians] ?? 0;
  const out: ScoreBreakdown = {
    happy,
    content,
    unhappy,
    specialists,
    citizenPts,
    wonders,
    wonderPts: wonders * R.wonder,
    futureTechs,
    futurePts: futureTechs * R.futureTech,
    peaceTurns,
    peacePts,
    pollutedTiles,
    pollutionPts: pollutedTiles * R.pollution,
    colonists,
    spacePts,
    barbarians,
    barbarianPts,
    total: 0,
  };
  out.total =
    out.citizenPts + out.wonderPts + out.futurePts + out.peacePts + out.pollutionPts + out.spacePts + out.barbarianPts;
  return out;
}

/**
 * Live Civ II score (see scoreBreakdown). It can dip below 0 early on (pollution, or
 * the −50 "barbarians off" adjustment); the final tally is floored at 0.
 */
export function computeCivScore(civ: CivState, cities: City[], ctx?: ScoreContext | null): number {
  return scoreBreakdown(civ, cities, ctx).total;
}

/**
 * Civ II world-domination bonus (VIC-12): 1000 + 175 per rival civ − 2.5 per turn
 * after turn 250, used when it beats the normal score at a conquest victory.
 */
export function conquestBonus(rivals: number, turn: number): number {
  return Math.max(0, Math.round(1000 + 175 * rivals - 2.5 * Math.max(0, turn - 250)));
}

/**
 * Civilization Rating (VIC-13): the final score scaled by difficulty, as a percentage.
 * rating = score × level factor / 4 (Chieftain ×0.25 … Deity ×1.5), so 400 points on
 * King rate 100%.
 */
export function civilizationRating(score: number, difficulty: Difficulty | undefined): number {
  return Math.max(0, Math.round((score * difficultyProfile(difficulty).ratingMult) / 4));
}

/** Civ II-style ruler epithet for a rating (VIC-14). */
export const RATING_TITLES: [number, string][] = [
  [200, 'the Magnificent'],
  [150, 'the Immortal'],
  [110, 'the Great'],
  [80, 'the Lion-Hearted'],
  [55, 'the Wise'],
  [35, 'the Just'],
  [15, 'the Fair'],
  [0, 'the Forgettable'],
];

export function rulerTitle(rating: number): string {
  for (const [min, t] of RATING_TITLES) if (rating >= min) return t;
  return 'the Forgettable';
}

export function computeEmpireStats(civ: CivState, cities: City[], units: Unit[]): EmpireStats {
  const mine = cities.filter((c) => c.civId === civ.id);
  let population = 0;
  let wonders = 0;
  for (const city of mine) {
    population += city.size;
    for (const b of city.buildings) {
      if (WONDER_IDS.has(b)) wonders += 1;
    }
  }
  const techs = new Set(civ.techs).size;
  const myUnits = units.filter((u) => u.civId === civ.id);
  return {
    score: computeCivScore(civ, cities),
    cities: mine.length,
    techs,
    units: myUnits.length,
    population,
    wonders,
  };
}

export function countBarbarianCities(cities: City[]): number {
  return cities.filter((c) => c.civId === BARBARIAN_CIV_ID).length;
}


/** Seated civs only — roster fillers never count toward conquest contact rules. */
export function isInGameCiv(c: CivState): boolean {
  if (c.isBarbarian || c.id === BARBARIAN_CIV_ID) return false;
  if (c.inGame === true) return true;
  if (c.inGame === false) return false;
  // Legacy saves: alive civs (or any with researched techs / score) were seated.
  return c.alive || (c.techs?.length ?? 0) > 0 || (c.score ?? 0) > 0;
}

/**
 * CONQUEST-VICTORY-RAGING-RIVAL-COLLAPSE:
 * Player conquest requires contact with every seated rival. Unmet rivals that
 * collapse to barbarians (or anyone else) must not award "conquered the world".
 */
export function playerHasMetAllInGameRivals(
  civs: CivState[],
  playerCivId: number
): boolean {
  const player = civs.find((c) => c.id === playerCivId);
  if (!player) return false;
  const rivals = civs.filter((c) => c.id !== playerCivId && isInGameCiv(c));
  return rivals.every((c) => player.met.includes(c.id));
}

export function checkVictory(
  civs: CivState[],
  cities: City[],
  units: Unit[],
  playerCivId: number,
  opts?: { barbarians?: BarbarianLevel; leaderOf?: (civId: number) => string }
): VictoryInfo | null {
  const playable = civs.filter((c) => !c.isBarbarian && c.id !== BARBARIAN_CIV_ID);
  // CONQUEST-WIN-WHILE-ALIVE: no rival conquest while the player still holds a city or a
  // Settler (checkAlive's rule), whatever a stale `alive` flag says (the Carthaginians
  // "won" while we held Caesarea). Rivals keep the engine's own flag.
  const holds = (id: number) =>
    cities.some((c) => Number(c.civId) === id) || units.some((u) => Number(u.civId) === id && u.typeId === 'settler');
  const alive = playable.filter((c) => c.alive || (c.id === playerCivId && holds(c.id)));
  const realCities = cities.filter((c) => c.civId !== BARBARIAN_CIV_ID);
  // BARBARIANS-OFF-ENCLAVE: never report enclaves when Barbs: Off (even if stale state).
  const barbCities =
    (opts?.barbarians ?? 'restless') === 'off' ? 0 : countBarbarianCities(cities);

  const pickDefeatWinner = (): number => {
    const rivals = alive.filter((c) => c.id !== playerCivId);
    if (rivals.length) {
      rivals.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.id - b.id);
      return rivals[0]!.id;
    }
    return playable.find((c) => c.id !== playerCivId)?.id ?? 1;
  };

  // Conquest: sole surviving playable civ (must still be alive — settlers count via checkAlive).
  // Barbarian-held cities do not block conquest; they are noted in the message (Barbs on only).
  // CONQUEST-VICTORY-RAGING-RIVAL-COLLAPSE: player conquest also requires having met every
  // seated rival. Unmet rivals collapsing into barb enclaves must not award conquest.
  if (alive.length === 1) {
    const winner = alive[0]!.id;
    if (winner === playerCivId && !playerHasMetAllInGameRivals(civs, playerCivId)) {
      // Fall through — science / defeat checks may still apply; no phantom conquest.
    } else {
      const def = CIVS[winner]!;
      // Civ demonyms are plural (Romans, Egyptians, …) → "have"; enclave verb agrees in number.
      let message = `${def.name} have conquered the world under ${opts?.leaderOf?.(winner) ?? def.leader}!`;
      if (barbCities > 0) {
        const enclaves = barbCities === 1 ? 'enclave' : 'enclaves';
        const remain = barbCities === 1 ? 'remains' : 'remain';
        message += ` (${barbCities} barbarian ${enclaves} ${remain}.)`;
      }
      return {
        type: 'conquest',
        winnerCivId: winner,
        message,
      };
    }
  }

  // Science victory is decided by spaceship arrival (Game.tickSpaceRace), not here:
  // the Epoch Spire only opens the space race.

  // Player wiped out while multiple rivals remain → defeat
  // DEFEAT-GRAMMAR: demonyms are plural (Greeks, Romans, …) → "prevail" not "prevails".
  const playerStillIn = alive.some((c) => c.id === playerCivId);
  if (!playerStillIn) {
    const winner = pickDefeatWinner();
    const def = CIVS[winner]!;
    return {
      type: 'conquest',
      winnerCivId: winner,
      message: `Your civilization has fallen. ${def.name} prevail.`,
    };
  }

  // Also detect mid-turn wipe before checkAlive marks the player dead
  const playerCities = realCities.filter((c) => c.civId === playerCivId);
  const playerSettlers = units.filter(
    (u) => u.civId === playerCivId && u.typeId === 'settler'
  );
  if (playerCities.length === 0 && playerSettlers.length === 0) {
    const winner = pickDefeatWinner();
    const def = CIVS[winner]!;
    return {
      type: 'conquest',
      winnerCivId: winner,
      message: `Your civilization has fallen. ${def.name} prevail.`,
    };
  }

  return null;
}

export function isPlayerDefeat(v: VictoryInfo, playerCivId: number): boolean {
  return v.winnerCivId !== playerCivId;
}

/**
 * Time limit (Civ II retirement at 2020 AD): the living civ with the highest score
 * wins. `scores` carries the final standings for the end screen; the message lists them.
 */
export function scoreVictory(civs: CivState[], cities: City[], year: number, ctx?: ScoreContext | null): VictoryInfo | null {
  const alive = civs.filter((c) => c.alive && !c.isBarbarian && c.id !== BARBARIAN_CIV_ID && isInGameCiv(c));
  if (!alive.length) return null;
  const scores = alive
    .map((c) => ({ civId: c.id, score: computeCivScore(c, cities, ctx) }))
    .sort((a, b) => b.score - a.score || a.civId - b.civId);
  const top = scores[0]!;
  const def = CIVS[top.civId]!;
  const when = formatYear(year);
  const table = scores.map((s) => `${CIVS[s.civId]!.name} ${s.score}`).join(', ');
  return {
    type: 'score',
    winnerCivId: top.civId,
    message: `Time has run out (${when}). The ${def.name} under ${ctx?.leaderOf?.(top.civId) ?? def.leader} lead history with ${top.score} points! Final scores: ${table}.`,
    scores,
  };
}
