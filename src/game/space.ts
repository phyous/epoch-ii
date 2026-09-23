/**
 * Space race (Civ II style, simplified).
 *
 * Once the Epoch Spire stands anywhere in the world, every civ that knows the
 * part's tech may build spaceship parts in its cities:
 *   Space Truss (structure, Space Flight) — frame; each component needs 2, each module 3
 *   Drive Component (Plastics)           — each one shortens the flight
 *   Habitat Module (Superconductor)      — life support; 3 give full survival odds
 * The ship launches from the capital; if the capital falls in flight the ship is lost.
 * On arrival the success roll (locked at launch) decides a science victory.
 */
import type { CivState, SpaceshipState } from './types';

export const SPACE_CAPS = { structure: 32, component: 8, module: 6 } as const;
/** Trusses needed per drive component / per habitat module. */
export const TRUSS_PER_COMPONENT = 2;
export const TRUSS_PER_MODULE = 3;
export const SPACE_PART_IDS = { structure: 'ss_structure', component: 'ss_component', module: 'ss_module' } as const;

export function emptySpaceship(): SpaceshipState {
  return { structure: 0, component: 0, module: 0, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
}

export function ensureSpace(civ: CivState): SpaceshipState {
  if (!civ.space) civ.space = emptySpaceship();
  return civ.space;
}

export interface SpaceshipReport {
  structure: number;
  component: number;
  module: number;
  /** Structures needed to hold every component and module. */
  structureNeeded: number;
  /** 0..1 chance the ship survives the voyage. */
  success: number;
  /** Turns from launch to arrival. */
  flightTurns: number;
  launched: boolean;
  /** Arrival turn (launched ships only). */
  arrivalTurn: number | null;
  lost: boolean;
  canLaunch: boolean;
  /** Why launch is unavailable (empty when canLaunch). */
  reason: string;
}

/** Life-support factor from habitat modules. */
function lifeSupport(modules: number): number {
  if (modules <= 0) return 0;
  if (modules === 1) return 0.5;
  if (modules === 2) return 0.8;
  return 1;
}

export function spaceshipReport(space: SpaceshipState | undefined): SpaceshipReport {
  const s = space ?? emptySpaceship();
  const need = TRUSS_PER_COMPONENT * s.component + TRUSS_PER_MODULE * s.module;
  const support = need <= 0 ? 0 : Math.min(1, s.structure / need);
  const success = Math.round(support * lifeSupport(s.module) * 100) / 100;
  const flightTurns = Math.max(10, Math.round(22 - 1.5 * s.component));
  const launched = s.launchedTurn != null;
  let reason = '';
  if (s.lost) reason = 'The ship was lost.';
  else if (launched) reason = 'Already launched.';
  else if (s.structure < 1 || s.component < 1 || s.module < 1)
    reason = 'Need at least one Space Truss, Drive Component and Habitat Module.';
  else if (success <= 0) reason = 'Ship cannot survive the voyage.';
  return {
    structure: s.structure,
    component: s.component,
    module: s.module,
    structureNeeded: need,
    success: launched ? s.successAtLaunch : success,
    flightTurns,
    launched,
    arrivalTurn: s.arrivalTurn,
    lost: !!s.lost,
    canLaunch: reason === '',
    reason,
  };
}

/** Next part an AI (or auto-builder) should add; null when the ship is complete. */
export function nextSpacePart(civ: CivState): 'structure' | 'component' | 'module' | null {
  const s = civ.space ?? emptySpaceship();
  if (s.launchedTurn != null || s.lost) return null;
  const has = (t: string) => civ.techs.includes(t);
  const need = TRUSS_PER_COMPONENT * s.component + TRUSS_PER_MODULE * s.module;
  if (s.structure < need + 1 && s.structure < SPACE_CAPS.structure) return 'structure';
  if (has('superconductor') && s.module < 3) return 'module';
  if (has('plastics') && s.component < 4) return 'component';
  if (has('superconductor') && s.module < SPACE_CAPS.module && s.module < 4) return 'module';
  if (has('plastics') && s.component < SPACE_CAPS.component) return 'component';
  return null;
}

/** AI launch policy: good odds and a reasonable drive, or a rival is already flying. */
export function aiShouldLaunch(civ: CivState, rivalArrival: number | null, turn: number, year?: number): boolean {
  const r = spaceshipReport(civ.space);
  if (!r.canLaunch) return false;
  // The 2020 retirement is near: fly now with decent odds rather than never arrive.
  if (year != null && year + r.flightTurns >= 2008 && r.success >= 0.5) return true;
  if (rivalArrival != null && turn + r.flightTurns < rivalArrival && r.success >= 0.5) return true;
  if (r.success >= 0.99 && r.component >= 4) return true;
  return nextSpacePart(civ) === null && r.success >= 0.6;
}
