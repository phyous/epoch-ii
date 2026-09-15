import type { City, CivState, Unit, VictoryInfo } from './types';
import { CIVS } from './types';

export function checkVictory(
  civs: CivState[],
  cities: City[],
  units: Unit[],
  playerCivId: number
): VictoryInfo | null {
  const alive = civs.filter((c) => c.alive);
  // Conquest: only one civ with cities left
  const civsWithCities = new Set(cities.map((c) => c.civId));
  const remaining = [...civsWithCities].filter((id) => civs[id]?.alive);
  if (remaining.length === 1) {
    const winner = remaining[0]!;
    const def = CIVS[winner]!;
    return {
      type: 'conquest',
      winnerCivId: winner,
      message: `${def.name} has conquered the world under ${def.leader}!`,
    };
  }

  // Science / wonder: Epoch Spire built
  for (const city of cities) {
    if (city.buildings.includes('apollo')) {
      const def = CIVS[city.civId]!;
      return {
        type: 'science',
        winnerCivId: city.civId,
        message: `${def.name} completed the Epoch Spire — Science Victory!`,
      };
    }
  }

  // Alternate science: researched space_flight + have 10 techs industrial
  for (const civ of alive) {
    if (
      civ.techs.includes('space_flight') &&
      civ.techs.includes('automobile') &&
      civ.techs.length >= 30
    ) {
      // Need to build Apollo — not auto win; skip
    }
  }

  // Defeat check for player: no cities and no settlers
  const playerCities = cities.filter((c) => c.civId === playerCivId);
  const playerSettlers = units.filter(
    (u) => u.civId === playerCivId && u.typeId === 'settler'
  );
  if (playerCities.length === 0 && playerSettlers.length === 0) {
    const survivors = remaining.filter((id) => id !== playerCivId);
    const winner = survivors[0] ?? 1;
    const def = CIVS[winner]!;
    return {
      type: 'conquest',
      winnerCivId: winner,
      message: `Your civilization has fallen. ${def.name} prevails.`,
    };
  }

  return null;
}

export function isPlayerDefeat(v: VictoryInfo, playerCivId: number): boolean {
  return v.winnerCivId !== playerCivId;
}
