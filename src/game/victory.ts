import type { City, CivState, Unit, VictoryInfo } from './types';
import { CIVS, BARBARIAN_CIV_ID } from './types';

export function checkVictory(
  civs: CivState[],
  cities: City[],
  units: Unit[],
  playerCivId: number
): VictoryInfo | null {
  const playable = civs.filter((c) => !c.isBarbarian && c.id !== BARBARIAN_CIV_ID);
  const alive = playable.filter((c) => c.alive);
  const realCities = cities.filter((c) => c.civId !== BARBARIAN_CIV_ID);
  const civsWithCities = new Set(realCities.map((c) => c.civId));
  const remaining = [...civsWithCities].filter((id) => playable.find((c) => c.id === id)?.alive);
  if (remaining.length === 1) {
    const winner = remaining[0]!;
    const def = CIVS[winner]!;
    return {
      type: 'conquest',
      winnerCivId: winner,
      message: `${def.name} has conquered the world under ${def.leader}!`,
    };
  }

  for (const city of realCities) {
    if (city.buildings.includes('apollo')) {
      const def = CIVS[city.civId]!;
      return {
        type: 'science',
        winnerCivId: city.civId,
        message: `${def.name} completed the Epoch Spire — Science Victory!`,
      };
    }
  }

  const playerCities = realCities.filter((c) => c.civId === playerCivId);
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

  void alive;
  return null;
}

export function isPlayerDefeat(v: VictoryInfo, playerCivId: number): boolean {
  return v.winnerCivId !== playerCivId;
}
