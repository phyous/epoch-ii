import type { CivState } from './types';
import { CIVS, BARBARIAN_CIV_ID } from './types';

export type DiploAction =
  | 'peace'
  | 'war'
  | 'greet'
  | 'alliance'
  | 'ceasefire'
  | 'gift'
  | 'tech';

export interface DiploOffer {
  from: number;
  to: number;
  action: DiploAction;
  message: string;
  gold?: number;
  techId?: string;
}

function clampAttitude(n: number): number {
  return Math.max(-100, Math.min(100, n));
}

export function ensureAttitude(a: CivState, bId: number): number {
  if (a.attitudes[bId] === undefined) a.attitudes[bId] = 0;
  return a.attitudes[bId]!;
}

export function adjustAttitude(a: CivState, bId: number, delta: number): void {
  ensureAttitude(a, bId);
  a.attitudes[bId] = clampAttitude(a.attitudes[bId]! + delta);
}

export function meet(a: CivState, b: CivState): string {
  if (!a.met.includes(b.id)) a.met.push(b.id);
  if (!b.met.includes(a.id)) b.met.push(a.id);
  ensureAttitude(a, b.id);
  ensureAttitude(b, a.id);
  const ca = CIVS[a.id]!;
  const cb = CIVS[b.id]!;
  return `${ca.leader} of ${ca.name} meets ${cb.leader} of ${cb.name}.`;
}

export function declareWar(a: CivState, b: CivState): string {
  if (a.id === BARBARIAN_CIV_ID || b.id === BARBARIAN_CIV_ID) {
    // always hostile
  }
  // DIPLO-WAR-UNKNOWN-CONTRADICTION: war implies contact — mark met so
  // Trade/Diplomacy never show Unknown / Not contacted while At war.
  meet(a, b);
  a.alliances = a.alliances.filter((id) => id !== b.id);
  b.alliances = b.alliances.filter((id) => id !== a.id);
  a.ceasefires = a.ceasefires.filter((c) => c.id !== b.id);
  b.ceasefires = b.ceasefires.filter((c) => c.id !== a.id);
  if (!a.atWar.includes(b.id)) a.atWar.push(b.id);
  if (!b.atWar.includes(a.id)) b.atWar.push(a.id);
  adjustAttitude(a, b.id, -40);
  adjustAttitude(b, a.id, -40);
  // Commonwealth war unrest (extra unhappy) is applied in updateHappiness via commonwealthWarUnrest
  const ca = CIVS[a.id]!;
  const cb = CIVS[b.id]!;
  // Plural civ demonyms → plural verb + definite article
  return `The ${ca.name} declare war on the ${cb.name}!`;
}

export function makePeace(a: CivState, b: CivState): string {
  const ca = CIVS[a.id]!;
  const cb = CIVS[b.id]!;
  // DIPLO-PEACE-SPAM: already peaceful → no attitude farm / duplicate log
  if (!areAtWar(a, b)) {
    return `${ca.name} and ${cb.name} are already at peace.`;
  }
  a.atWar = a.atWar.filter((id) => id !== b.id);
  b.atWar = b.atWar.filter((id) => id !== a.id);
  adjustAttitude(a, b.id, 15);
  adjustAttitude(b, a.id, 15);
  return `${ca.name} and ${cb.name} make peace.`;
}

export function makeCeasefire(a: CivState, b: CivState, turns = 8): string {
  // Already not at war: do not stack attitude or replace an active cease-fire casually
  if (!areAtWar(a, b)) {
    return `${CIVS[a.id]!.name} and ${CIVS[b.id]!.name} are not at war.`;
  }
  a.atWar = a.atWar.filter((id) => id !== b.id);
  b.atWar = b.atWar.filter((id) => id !== a.id);
  a.ceasefires = a.ceasefires.filter((c) => c.id !== b.id);
  b.ceasefires = b.ceasefires.filter((c) => c.id !== a.id);
  a.ceasefires.push({ id: b.id, turns });
  b.ceasefires.push({ id: a.id, turns });
  adjustAttitude(a, b.id, 5);
  adjustAttitude(b, a.id, 5);
  return `Cease-fire between ${CIVS[a.id]!.name} and ${CIVS[b.id]!.name} (${turns} turns).`;
}

export function formAlliance(a: CivState, b: CivState): string {
  makePeace(a, b);
  if (!a.alliances.includes(b.id)) a.alliances.push(b.id);
  if (!b.alliances.includes(a.id)) b.alliances.push(a.id);
  adjustAttitude(a, b.id, 25);
  adjustAttitude(b, a.id, 25);
  return `${CIVS[a.id]!.name} and ${CIVS[b.id]!.name} form an alliance!`;
}

export function giftGold(a: CivState, b: CivState, amount: number): string {
  const gold = Math.min(a.gold, Math.max(0, amount));
  if (gold <= 0) return 'No gold to gift.';
  a.gold -= gold;
  b.gold += gold;
  adjustAttitude(b, a.id, Math.min(30, Math.floor(gold / 10)));
  return `${CIVS[a.id]!.name} gifts ${gold} gold to ${CIVS[b.id]!.name}.`;
}

export function exchangeTech(
  a: CivState,
  b: CivState,
  giveTech: string,
  takeTech: string
): string {
  if (!a.techs.includes(giveTech) || !b.techs.includes(takeTech)) {
    return 'Tech exchange invalid.';
  }
  if (b.techs.includes(giveTech) && a.techs.includes(takeTech)) {
    return 'Both already know these.';
  }
  if (!b.techs.includes(giveTech)) b.techs.push(giveTech);
  if (!a.techs.includes(takeTech)) a.techs.push(takeTech);
  adjustAttitude(a, b.id, 10);
  adjustAttitude(b, a.id, 10);
  return `Tech exchange completed.`;
}

export function areAtWar(a: CivState, b: CivState): boolean {
  return a.atWar.includes(b.id);
}

export function areAllied(a: CivState, b: CivState): boolean {
  return a.alliances.includes(b.id);
}

export function relationLabel(a: CivState, bId: number): string {
  if (!a.met.includes(bId)) return 'Unknown';
  if (a.atWar.includes(bId)) return 'War';
  if (a.alliances.includes(bId)) return 'Alliance';
  if (a.ceasefires.some((c) => c.id === bId)) return 'Cease-fire';
  const att = a.attitudes[bId] ?? 0;
  if (att >= 40) return 'Friendly';
  if (att <= -30) return 'Hostile';
  return 'Peace';
}

export function attitudeLabel(n: number): string {
  if (n >= 50) return 'Enthusiastic';
  if (n >= 20) return 'Cordial';
  if (n >= -10) return 'Neutral';
  if (n >= -40) return 'Icy';
  return 'Furious';
}

export function tickCeasefires(civ: CivState): void {
  civ.ceasefires = civ.ceasefires
    .map((c) => ({ ...c, turns: c.turns - 1 }))
    .filter((c) => c.turns > 0);
}

export function aiDiploDecision(
  ai: CivState,
  other: CivState,
  aiPower: number,
  otherPower: number,
  aggression: number,
  /** When true, never unilaterally end war — human must accept peace/cease-fire. */
  otherIsHuman = false,
  /** Random source in [0,1); pass `() => game.rng.next()` for deterministic play. */
  rand: () => number = Math.random
): DiploAction | null {
  if (!ai.met.includes(other.id) || other.isBarbarian || ai.isBarbarian) return null;
  const atWar = areAtWar(ai, other);
  const att = ensureAttitude(ai, other.id);
  if (!atWar) {
    if (
      aiPower > otherPower * 1.4 &&
      att < 10 &&
      rand() < aggression * 0.12
    ) {
      return 'war';
    }
    if (att > 40 && !areAllied(ai, other) && rand() < 0.08) {
      return 'alliance';
    }
  } else {
    // DIPLO-AI-AUTO-PEACE: war with the human persists until they accept peace/cease-fire
    if (otherIsHuman) return null;
    if ((aiPower < otherPower * 0.7 || att > -10) && rand() < 0.22) {
      return rand() < 0.5 ? 'peace' : 'ceasefire';
    }
  }
  return null;
}
