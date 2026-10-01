/**
 * Space race (Civ II, SPC-01..SPC-14).
 *
 * Once the Epoch Spire stands anywhere in the world, every civ that knows the part's
 * tech may build spaceship parts in its cities:
 *   Space Truss (SS Structural, Space Flight)  — frame; max 39. Parts are only live
 *                                                once enough trusses connect them.
 *   Drive Component (SS Component, Plastics)   — alternately thrust and fuel; max 16
 *                                                (8 pairs). More pairs, shorter flight.
 *   Habitat Module (SS Module, Superconductor) — habitation (10,000 colonists), life
 *                                                support or solar panel; max 12 (4 each).
 * Life support must match habitation and each solar panel powers two other modules,
 * or the colonists may not survive: success = life support % × energy %.
 * The ship launches from the capital; capturing the capital destroys it, launched or not.
 * On arrival the success roll (locked at launch) decides a science victory, and the
 * colonists who arrive add score (VIC-09).
 */
import type { CivState, SpaceshipState, SpaceModuleKind } from './types';

export const SPACE_CAPS = { structure: 39, component: 16, module: 12 } as const;
/** Each module kind: at most 4 (Civ II layout). */
export const MODULE_KIND_CAP = 4;
export const SPACE_PART_IDS = { structure: 'ss_structure', component: 'ss_component', module: 'ss_module' } as const;
export const MODULE_KINDS: SpaceModuleKind[] = ['habitation', 'life', 'solar'];
export const MODULE_LABEL: Record<SpaceModuleKind, string> = {
  habitation: 'Habitation',
  life: 'Life Support',
  solar: 'Solar Panel',
};
/** Colonists per habitation module. */
export const COLONISTS_PER_HAB = 10000;
/** Trusses a part needs to be connected: the core 1, then 1 per component, 2 per module. */
export const TRUSS_CORE = 1;
export const TRUSS_PER_COMPONENT = 1;
export const TRUSS_PER_MODULE = 2;

export function emptySpaceship(): SpaceshipState {
  return { structure: 0, component: 0, module: 0, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
}

export function ensureSpace(civ: CivState): SpaceshipState {
  if (!civ.space) civ.space = emptySpaceship();
  return civ.space;
}

/** Kinds of the ship's modules in build order (old saves: habitation → life → solar rotation). */
export function moduleKinds(s: SpaceshipState): SpaceModuleKind[] {
  const out: SpaceModuleKind[] = [];
  const stored = Array.isArray(s.moduleKinds) ? s.moduleKinds : [];
  for (let i = 0; i < s.module; i++) out.push(stored[i] ?? MODULE_KINDS[i % 3]!);
  return out;
}

/**
 * Kind the next module becomes: the player's pick if it still has room, else the
 * kind the ship is shortest of (habitation first), so an AI ship stays balanced.
 */
export function nextModuleKind(s: SpaceshipState): SpaceModuleKind | null {
  const kinds = moduleKinds(s);
  const n = (k: SpaceModuleKind) => kinds.filter((x) => x === k).length;
  if (s.nextModule && n(s.nextModule) < MODULE_KIND_CAP) return s.nextModule;
  const hab = n('habitation');
  const life = n('life');
  const solar = n('solar');
  if (life < hab && life < MODULE_KIND_CAP) return 'life';
  if (solar * 2 < hab + life && solar < MODULE_KIND_CAP) return 'solar';
  if (hab < MODULE_KIND_CAP) return 'habitation';
  if (life < MODULE_KIND_CAP) return 'life';
  if (solar < MODULE_KIND_CAP) return 'solar';
  return null;
}

/** Trusses needed to connect `c` components and `m` modules (capped at the 39-truss frame). */
export function trussesNeeded(c: number, m: number): number {
  if (c <= 0 && m <= 0) return 0;
  return Math.min(SPACE_CAPS.structure, TRUSS_CORE + TRUSS_PER_COMPONENT * c + TRUSS_PER_MODULE * m);
}

/** One part of the layout (the Space screen draws these). */
export interface SpacePartSlot {
  kind: 'thrust' | 'fuel' | SpaceModuleKind;
  /** Trusses needed before this part is connected (cumulative). */
  needs: number;
  connected: boolean;
}

/**
 * Canonical layout: parts join the frame in rows of one component pair then one module,
 * so a ship with too few trusses loses its outermost parts first (drawn red on screen).
 */
export function spaceLayout(s: SpaceshipState): SpacePartSlot[] {
  const kinds = moduleKinds(s);
  const slots: { kind: SpacePartSlot['kind']; cost: number }[] = [];
  let ci = 0;
  let mi = 0;
  while (ci < s.component || mi < kinds.length) {
    for (let k = 0; k < 2 && ci < s.component; k++, ci++) slots.push({ kind: ci % 2 === 0 ? 'thrust' : 'fuel', cost: TRUSS_PER_COMPONENT });
    if (mi < kinds.length) slots.push({ kind: kinds[mi++]!, cost: TRUSS_PER_MODULE });
  }
  const full = trussesNeeded(s.component, s.module);
  let need = TRUSS_CORE;
  return slots.map((sl) => {
    need += sl.cost;
    // The 39-truss frame connects a full ship even though 1 + 16 + 24 would be 41.
    const n = Math.min(need, full);
    return { kind: sl.kind, needs: n, connected: s.structure >= n };
  });
}

export interface SpaceshipReport {
  structure: number;
  component: number;
  module: number;
  /** Structures needed to hold every component and module. */
  structureNeeded: number;
  thrust: number;
  fuel: number;
  habitation: number;
  lifeSupport: number;
  solar: number;
  /** Connected parts only. */
  connectedThrust: number;
  connectedFuel: number;
  connectedHabitation: number;
  connectedLife: number;
  connectedSolar: number;
  /** Colonists aboard (connected habitation × 10,000). */
  population: number;
  /** 0..1: life support per habitation module. */
  support: number;
  /** 0..1: solar power for the habitation + life support modules. */
  energy: number;
  /** 0..1: fuel per thrust component. */
  fuelPct: number;
  /** Tonnes. */
  mass: number;
  /** 0..1 chance the ship survives the voyage. */
  success: number;
  /** Turns (= years once launched) from launch to arrival. */
  flightTurns: number;
  launched: boolean;
  /** Arrival turn (launched ships only). */
  arrivalTurn: number | null;
  lost: boolean;
  arrived: boolean;
  canLaunch: boolean;
  /** Why launch is unavailable (empty when canLaunch). */
  reason: string;
  layout: SpacePartSlot[];
}

/** Ship statistics. `thrustBoost` > 1 with Fusion Power (Civ II +25% thrust). */
export function spaceshipReport(space: SpaceshipState | undefined, thrustBoost = 1): SpaceshipReport {
  const s = space ?? emptySpaceship();
  const kinds = moduleKinds(s);
  const layout = spaceLayout(s);
  const conn = (k: SpacePartSlot['kind']) => layout.filter((p) => p.kind === k && p.connected).length;
  const cT = conn('thrust');
  const cF = conn('fuel');
  const cH = conn('habitation');
  const cL = conn('life');
  const cS = conn('solar');
  const pairs = Math.min(cT, cF);
  const support = cH > 0 ? Math.min(1, cL / cH) : 0;
  const energy = cH + cL > 0 ? Math.min(1, (2 * cS) / (cH + cL)) : 0;
  const fuelPct = cT > 0 ? Math.min(1, cF / cT) : 0;
  const mass = 400 * s.structure + 800 * s.component + 1600 * s.module;
  const flightTurns = pairs > 0 ? Math.max(5, Math.round(5 + (0.0011 * mass) / (pairs * thrustBoost))) : 0;
  const success = cH > 0 && pairs > 0 ? Math.round(support * energy * 100) / 100 : 0;
  const launched = s.launchedTurn != null;
  let reason = '';
  if (s.lost) reason = 'The ship was lost.';
  else if (s.arrived) reason = 'The ship has arrived.';
  else if (launched) reason = 'Already launched.';
  else if (s.structure < 1 || pairs < 1 || cH < 1)
    reason = 'Need a connected Space Truss frame, a thrust + fuel Drive pair and a Habitation module.';
  else if (success <= 0) reason = 'Colonists cannot survive: add Life Support and Solar Panel modules.';
  return {
    structure: s.structure,
    component: s.component,
    module: s.module,
    structureNeeded: trussesNeeded(s.component, s.module),
    thrust: Math.ceil(s.component / 2),
    fuel: Math.floor(s.component / 2),
    habitation: kinds.filter((k) => k === 'habitation').length,
    lifeSupport: kinds.filter((k) => k === 'life').length,
    solar: kinds.filter((k) => k === 'solar').length,
    connectedThrust: cT,
    connectedFuel: cF,
    connectedHabitation: cH,
    connectedLife: cL,
    connectedSolar: cS,
    population: cH * COLONISTS_PER_HAB,
    support,
    energy,
    fuelPct,
    mass,
    success: launched ? s.successAtLaunch : success,
    // SPACE-RACE-TEXT-NITS: flight time is in turns (arrival = launch turn + flightTurns). Once
    // launched it is the locked-in flight, so the panel's tile and its ETA always agree.
    flightTurns: launched && s.arrivalTurn != null ? s.arrivalTurn - s.launchedTurn! : flightTurns,
    launched,
    arrivalTurn: s.arrivalTurn,
    lost: !!s.lost,
    arrived: !!s.arrived,
    canLaunch: reason === '',
    reason,
    layout,
  };
}

/** Add one built part to the ship (modules take their chosen kind). */
export function addPartTo(s: SpaceshipState, part: 'structure' | 'component' | 'module'): SpaceModuleKind | null {
  if (part !== 'module') {
    s[part] = Math.min(SPACE_CAPS[part], s[part] + 1);
    return null;
  }
  const kind = nextModuleKind(s);
  if (!kind || s.module >= SPACE_CAPS.module) return null;
  const kinds = moduleKinds(s);
  kinds.push(kind);
  s.moduleKinds = kinds;
  s.module = kinds.length;
  return kind;
}

/** Can this civ still add a part of this type (caps, 4 of each module kind)? */
export function spacePartRoom(s: SpaceshipState | undefined, part: 'structure' | 'component' | 'module'): boolean {
  const sp = s ?? emptySpaceship();
  if (sp.launchedTurn != null || sp.lost || sp.arrived) return false;
  if (part === 'module') return sp.module < SPACE_CAPS.module && nextModuleKind(sp) !== null;
  return sp[part] < SPACE_CAPS[part];
}

/**
 * Next part an AI (or auto-builder) should add; null when the ship is complete.
 * `inProgress` counts parts already being built in the civ's cities, so several
 * cities split the work instead of all building the same part.
 * Plan: a first flyable ship (1 drive pair + habitation / life support / solar and
 * the trusses to connect them), then a faster, bigger one (6 drives, 6 modules).
 */
export function nextSpacePart(
  civ: CivState,
  inProgress: { structure: number; component: number; module: number } = { structure: 0, component: 0, module: 0 }
): 'structure' | 'component' | 'module' | null {
  const s = civ.space ?? emptySpaceship();
  if (s.launchedTurn != null || s.lost || s.arrived) return null;
  const has = (t: string) => civ.techs.includes(t);
  const c = s.component + inProgress.component;
  const m = s.module + inProgress.module;
  const st = s.structure + inProgress.structure;
  const plans: [number, number][] = [
    [2, 3],
    [4, 3],
    [6, 6],
    [8, 6],
  ];
  for (const [wc, wm] of plans) {
    if (has('superconductor') && m < wm) return 'module';
    if (has('plastics') && c < wc) return 'component';
    const need = trussesNeeded(Math.min(c, wc), Math.min(m, wm));
    if (st < need && st < SPACE_CAPS.structure) return 'structure';
    if (!has('superconductor') || !has('plastics')) {
      // Frame ahead of the parts we cannot build yet (up to the first ship's needs).
      return st < trussesNeeded(2, 3) && st < SPACE_CAPS.structure ? 'structure' : null;
    }
  }
  return null;
}

/** AI launch policy: good odds and a reasonable drive, or a rival is already flying. */
export function aiShouldLaunch(civ: CivState, rivalArrival: number | null, turn: number, year?: number): boolean {
  const r = spaceshipReport(civ.space);
  if (!r.canLaunch) return false;
  // The 2020 retirement is near: fly now with decent odds rather than never arrive.
  if (year != null && year + r.flightTurns >= 2008 && r.success >= 0.5) return true;
  if (rivalArrival != null && turn + r.flightTurns < rivalArrival && r.success >= 0.5) return true;
  if (r.success >= 0.99 && r.component >= 6) return true;
  // Late in the century a sound small ship flies rather than waiting for a bigger one.
  if (year != null && year >= 1980 && r.success >= 0.99) return true;
  return nextSpacePart(civ) === null && r.success >= 0.6;
}
