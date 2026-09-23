import type { Difficulty } from './types';

/**
 * Data-driven difficulty levers (Civ II style: the AI gets cheaper builds and
 * research at higher levels, the human gets extra help at lower ones).
 * Multipliers apply to AI civs only; the human seat always plays at 1.0.
 */
export interface DifficultyProfile {
  /** AI city shield multiplier. */
  aiProduction: number;
  /** AI beaker multiplier. */
  aiScience: number;
  /** 0..1 — how readily the AI starts wars and presses attacks. */
  aiAggression: number;
  /** Earliest turn an AI will start a war with another civ. */
  aiFirstWarTurn: number;
  /** Extra starting settlers for the human (easier levels). */
  humanExtraSettlers: number;
  /** Extra starting settlers for each AI (harder levels). */
  aiExtraSettlers: number;
  /** Added to the barbarian first-spawn turn (positive = later). */
  barbarianDelay: number;
  /** Multiplies barbarian spawn chance. */
  barbarianChance: number;
}

export const DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  chieftain: {
    aiProduction: 0.8,
    aiScience: 0.8,
    aiAggression: 0.3,
    aiFirstWarTurn: 140,
    humanExtraSettlers: 1,
    aiExtraSettlers: 0,
    barbarianDelay: 30,
    barbarianChance: 0.6,
  },
  warlord: {
    aiProduction: 0.9,
    aiScience: 0.9,
    aiAggression: 0.5,
    aiFirstWarTurn: 100,
    humanExtraSettlers: 1,
    aiExtraSettlers: 0,
    barbarianDelay: 15,
    barbarianChance: 0.8,
  },
  prince: {
    aiProduction: 1.0,
    aiScience: 1.0,
    aiAggression: 0.7,
    aiFirstWarTurn: 70,
    humanExtraSettlers: 0,
    aiExtraSettlers: 0,
    barbarianDelay: 0,
    barbarianChance: 1.0,
  },
  king: {
    aiProduction: 1.25,
    aiScience: 1.2,
    aiAggression: 0.9,
    aiFirstWarTurn: 50,
    humanExtraSettlers: 0,
    aiExtraSettlers: 1,
    barbarianDelay: -5,
    barbarianChance: 1.2,
  },
};

export function difficultyProfile(d: Difficulty | undefined): DifficultyProfile {
  return DIFFICULTY_PROFILES[d ?? 'prince'] ?? DIFFICULTY_PROFILES.prince;
}
