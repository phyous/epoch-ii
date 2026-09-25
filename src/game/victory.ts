import { formatYear } from './year';
import type { City, CivState, Unit, VictoryInfo, BarbarianLevel } from './types';
import { CIVS, BARBARIAN_CIV_ID, BUILDINGS } from './types';
import { FUTURE_TECH_SCORE } from './techBonuses';
import { countCivPollution } from './pollution';
import type { GameMap } from './map';

export interface EmpireStats {
  score: number;
  cities: number;
  techs: number;
  units: number;
  population: number;
  wonders: number;
}

const WONDER_IDS = new Set(BUILDINGS.filter((b) => b.wonder).map((b) => b.id));

/** Map used for the pollution deduction when callers do not pass one (Game.installRules). */
let scoreMap: GameMap | null = null;
export function registerScoreMap(_cities: City[], map: GameMap): void {
  scoreMap = map;
}

/** Civ II score deduction per polluted tile (in the civ's city radii). */
export const POLLUTION_SCORE_PENALTY = 10;

/** Future Technology levels a civ has learned (old saves: known once = 1). */
export function futureTechLevel(civ: CivState): number {
  if (typeof civ.futureTechs === 'number' && civ.futureTechs > 0) return civ.futureTechs;
  return civ.techs.includes('future_tech') ? 1 : 0;
}

/**
 * Live empire score: population, cities (territory), wonders, techs, Future Tech (+5
 * per level, Civ II) and −10 per polluted tile near the civ's cities (Civ II).
 */
export function computeCivScore(civ: CivState, cities: City[], map: GameMap | null = scoreMap): number {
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
  const futureBonus = futureTechLevel(civ) * FUTURE_TECH_SCORE;
  const polluted = map ? countCivPollution(map, cities, civ.id) : 0;
  return population * 10 + mine.length * 20 + wonders * 50 + techs * 5 + futureBonus - polluted * POLLUTION_SCORE_PENALTY;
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
  opts?: { barbarians?: BarbarianLevel }
): VictoryInfo | null {
  const playable = civs.filter((c) => !c.isBarbarian && c.id !== BARBARIAN_CIV_ID);
  const alive = playable.filter((c) => c.alive);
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
      let message = `${def.name} have conquered the world under ${def.leader}!`;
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
export function scoreVictory(civs: CivState[], cities: City[], year: number): VictoryInfo | null {
  const alive = civs.filter((c) => c.alive && !c.isBarbarian && c.id !== BARBARIAN_CIV_ID && isInGameCiv(c));
  if (!alive.length) return null;
  const scores = alive
    .map((c) => ({ civId: c.id, score: computeCivScore(c, cities) }))
    .sort((a, b) => b.score - a.score || a.civId - b.civId);
  const top = scores[0]!;
  const def = CIVS[top.civId]!;
  const when = formatYear(year);
  const table = scores.map((s) => `${CIVS[s.civId]!.name} ${s.score}`).join(', ');
  return {
    type: 'score',
    winnerCivId: top.civId,
    message: `Time has run out (${when}). The ${def.name} under ${def.leader} lead history with ${top.score} points! Final scores: ${table}.`,
    scores,
  };
}
