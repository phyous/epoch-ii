import type { CivState } from './types';
import { CIVS } from './types';

export type DiploAction = 'peace' | 'war' | 'greet';

export interface DiploOffer {
  from: number;
  to: number;
  action: DiploAction;
  message: string;
}

export function meet(a: CivState, b: CivState): string {
  if (!a.met.includes(b.id)) a.met.push(b.id);
  if (!b.met.includes(a.id)) b.met.push(a.id);
  const ca = CIVS[a.id]!;
  const cb = CIVS[b.id]!;
  return `${ca.leader} of ${ca.name} meets ${cb.leader} of ${cb.name}.`;
}

export function declareWar(a: CivState, b: CivState): string {
  if (!a.atWar.includes(b.id)) a.atWar.push(b.id);
  if (!b.atWar.includes(a.id)) b.atWar.push(a.id);
  const ca = CIVS[a.id]!;
  const cb = CIVS[b.id]!;
  return `${ca.name} declares war on ${cb.name}!`;
}

export function makePeace(a: CivState, b: CivState): string {
  a.atWar = a.atWar.filter((id) => id !== b.id);
  b.atWar = b.atWar.filter((id) => id !== a.id);
  const ca = CIVS[a.id]!;
  const cb = CIVS[b.id]!;
  return `${ca.name} and ${cb.name} make peace.`;
}

export function areAtWar(a: CivState, b: CivState): boolean {
  return a.atWar.includes(b.id);
}

export function relationLabel(a: CivState, bId: number): string {
  if (!a.met.includes(bId)) return 'Unknown';
  if (a.atWar.includes(bId)) return 'War';
  return 'Peace';
}

export function aiDiploDecision(
  ai: CivState,
  other: CivState,
  aiPower: number,
  otherPower: number,
  aggression: number
): DiploAction | null {
  if (!ai.met.includes(other.id)) return null;
  const atWar = areAtWar(ai, other);
  if (!atWar) {
    if (aiPower > otherPower * 1.4 && Math.random() < aggression * 0.15) {
      return 'war';
    }
  } else {
    if (aiPower < otherPower * 0.7 && Math.random() < 0.25) {
      return 'peace';
    }
  }
  return null;
}
