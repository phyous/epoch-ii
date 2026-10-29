import { TECHS, UNIT_TYPES, BUILDINGS } from './types';
import type { TechDef, CivState } from './types';
import { GOVERNMENTS } from './government';

/** Civ II advance categories: label and one-letter badge (tech tree / Civilopedia). */
export const TECH_CATEGORY_LABEL: Record<string, { label: string; badge: string }> = {
  military: { label: 'Military', badge: 'M' },
  economic: { label: 'Economic', badge: '$' },
  social: { label: 'Social', badge: 'S' },
  academic: { label: 'Academic', badge: 'A' },
  applied: { label: 'Applied', badge: 'P' },
};

export type TechNodeState = 'locked' | 'available' | 'researching' | 'discovered';

export interface TechLayoutNode {
  tech: TechDef;
  depth: number;
  x: number;
  y: number;
}

export interface TechLayoutEdge {
  from: string;
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Orthogonal elbow path for SVG */
  d: string;
}

export interface TechLayout {
  nodes: TechLayoutNode[];
  edges: TechLayoutEdge[];
  width: number;
  height: number;
  colW: number;
  rowH: number;
}

// Board geometry (design task 27): 180×44 oak plates, 48 px gutters for the brass connectors,
// and a top margin for the era column headers.
const COL_W = 228;
const ROW_H = 58;
const NODE_W = 180;
const NODE_H = 44;
const PAD_X = 28;
const PAD_Y = 56;
/** Extra space below the lowest node so deep/tall columns aren't clipped (R-01 / TECH-CLIP). */
const PAD_BOTTOM = 120;

const depthCache = new Map<string, number>();

export function getTech(id: string): TechDef | undefined {
  return TECHS.find((t) => t.id === id);
}

export function techDepth(techId: string): number {
  const cached = depthCache.get(techId);
  if (cached !== undefined) return cached;
  const tech = getTech(techId);
  if (!tech || tech.requires.length === 0) {
    depthCache.set(techId, 0);
    return 0;
  }
  const d = 1 + Math.max(...tech.requires.map((r) => techDepth(r)));
  depthCache.set(techId, d);
  return d;
}

function civTechs(civ: CivState): string[] {
  // NEXTIDLE: return a real array even if assignment is a poison no-op
  if (Array.isArray(civ.techs)) return civ.techs;
  const empty: string[] = [];
  try {
    civ.techs = empty;
  } catch {
    /* non-writable */
  }
  if (Array.isArray(civ.techs)) return civ.techs;
  try {
    Object.defineProperty(civ, 'techs', {
      value: empty,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  } catch {
    /* ignore */
  }
  return Array.isArray(civ.techs) ? civ.techs : empty;
}

/** Civ II Future Technology: researchable again and again once the tree is done. */
export const FUTURE_TECH_ID = 'future_tech';

/** Future Technology levels a civ has learned (old saves: known once = 1). */
export function futureTechCount(civ: CivState): number {
  if (typeof civ.futureTechs === 'number' && civ.futureTechs > 0) return civ.futureTechs;
  return civTechs(civ).includes(FUTURE_TECH_ID) ? 1 : 0;
}

export function canResearch(civ: CivState, techId: string): boolean {
  const techs = civTechs(civ);
  if (techs.includes(techId) && techId !== FUTURE_TECH_ID) return false;
  const tech = getTech(techId);
  if (!tech) return false;
  const reqs = Array.isArray(tech.requires) ? tech.requires : [];
  return reqs.every((r) => techs.includes(r));
}

/**
 * STUDY-NEXT-INCOMPLETE: the one list of advances a civ can start now, straight from
 * the prerequisite table (every prereq known, not yet known). The discovery popup,
 * Advisors > Science and the tech tree all read it, so none of them may drop entries.
 * The in-progress target is excluded: "researchable" means choosable alternatives.
 */
export function researchableTechs(civ: CivState): TechDef[] {
  return TECHS.filter((t) => canResearch(civ, t.id) && t.id !== civ.researching);
}

/** Legacy name for researchableTechs (engine/AI callers). */
export function availableTechs(civ: CivState): TechDef[] {
  return researchableTechs(civ);
}

/**
 * Cost an advance will have when the civ actually starts it: the count-based cost after
 * its missing prerequisites are learned (Civ II costs rise with techs known), so a locked
 * advance no longer shows today's flat price. null for an advance already known.
 */
export function costWhenReached(
  civ: CivState,
  techId: string,
  costFn: (c: CivState, id: string) => number
): number | null {
  const techs = civTechs(civ);
  if (techs.includes(techId) && techId !== FUTURE_TECH_ID) return null;
  const path = techPathTo(civ, techId).filter((id) => id !== techId);
  return costFn(path.length ? { ...civ, techs: [...techs, ...path] } : civ, techId);
}

/**
 * Civ II–style research cost: every advance costs the same for a given civ, rising
 * with the number of advances it already knows (linear with a gentle curve), so the
 * era a tech sits in no longer matters — the count of known techs does.
 * `mult` carries the difficulty lever (human seat) — see Game.researchCost.
 */
/**
 * `scale` (Build 1): Civ II trade is far scarcer than Epoch's was (no base trade on
 * grassland/plains, no flat per-advance science, no free palace beaker), so costs are
 * scaled to keep AI pacing (scripts/sim/batch.ts) near its previous level.
 */
export const RESEARCH_COST = { base: 30, perTech: 10, curve: 40, scale: 0.4 };

/**
 * Map-size research scale (Civ II makes advances dearer on bigger worlds): larger maps
 * hold more and bigger cities, so without this medium/large games outran the calendar.
 */
// tune: medium 1.9 -> 1.4. Under the Civ II economy medium games stalled around 70 of 89
// advances by 2020 (no launches); 1.4 still costs more than small per the 2.25x area.
export const MAP_RESEARCH_SCALE: Record<string, number> = { tiny: 1, small: 0.9, medium: 1.4, large: 2.4 };

export function mapResearchScale(mapSize: string | undefined, area?: number): number {
  const fixed = MAP_RESEARCH_SCALE[mapSize ?? 'small'];
  if (fixed !== undefined) return fixed;
  // Civ II presets and custom maps: like Epoch's sizes up to Large (64×48 = 3,072 tiles
  // → 2.4), then flat — bigger empires lose more to distance corruption, so a higher
  // scale left Civ II Large games (9,000 tiles) in the classical era at 1900 AD.
  if (!area || area <= 0) return 1;
  return Math.max(0.9, Math.min(2.4, 2.4 * Math.sqrt(area / 3072)));
}

/**
 * Era pacing on top of the count-based cost (knots: techs known → multiplier). Science
 * snowballs through the Renaissance (libraries, universities, bigger cities), which ran
 * the Industrial era ~150 years ahead of the calendar and brought factories and
 * pollution by 1600–1700 AD. Dearer medieval/renaissance advances put Industrialization
 * around 1780–1850 while Space Flight still lands in the late 1900s.
 */
export const RESEARCH_ERA_CURVE: [number, number][] = [
  [0, 1],
  [10, 1.15],
  [20, 1.5],
  [46, 1.5],
  [56, 1.1],
  [66, 1],
  [200, 1],
];

export function researchEraMult(n: number): number {
  const k = RESEARCH_ERA_CURVE;
  if (n <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) {
    const [x1, y1] = k[i]!;
    const [x0, y0] = k[i - 1]!;
    if (n <= x1) return y0 + ((y1 - y0) * (n - x0)) / Math.max(1e-9, x1 - x0);
  }
  return k[k.length - 1]![1];
}

export function researchCostFor(civ: CivState, _techId?: string, mult = 1): number {
  const n = civTechs(civ).length + Math.max(0, (civ.futureTechs ?? 0) - 1);
  const raw = (RESEARCH_COST.base + RESEARCH_COST.perTech * n) * (1 + n / RESEARCH_COST.curve) * researchEraMult(n);
  return Math.max(4, Math.round(raw * mult * RESEARCH_COST.scale));
}

/** Static table cost (legacy display value; the engine uses researchCostFor). */
export function techCost(tech: TechDef): number {
  return tech.cost;
}

export function techNodeState(civ: CivState, techId: string): TechNodeState {
  if (civ.researching === techId) return 'researching';
  if (civTechs(civ).includes(techId)) return 'discovered';
  if (canResearch(civ, techId)) return 'available';
  return 'locked';
}

export function estimateResearchTurns(civ: CivState, tech: TechDef, beakersPerTurn: number, cost?: number): number {
  const total = cost ?? researchCostFor(civ, tech.id);
  const remaining = Math.max(0, total - (civ.researching === tech.id ? civ.researchProgress : 0));
  if (beakersPerTurn <= 0) return Infinity;
  return Math.ceil(remaining / beakersPerTurn);
}

export function unlockSummary(techId: string): {
  units: string[];
  buildings: string[];
  govs: string[];
  text: string;
} {
  const units = UNIT_TYPES.filter((u) => u.requires === techId && !u.unbuildable).map((u) => u.name);
  const buildings = BUILDINGS.filter((b) => b.requires === techId).map((b) => b.name);
  const govs = GOVERNMENTS.filter((g) => g.requires === techId).map((g) => g.name);
  const tech = getTech(techId);
  const parts = [
    ...units.map((n) => `Unit: ${n}`),
    ...buildings.map((n) => `Building: ${n}`),
    ...govs.map((n) => `Gov: ${n}`),
  ];
  const text = parts.length
    ? parts.join(' · ')
    : tech?.unlocks && tech.unlocks !== '—'
      ? tech.unlocks
      : 'No direct unlocks';
  return { units, buildings, govs, text };
}

/**
 * TECH-UNLOCKS-ONE-SOURCE (b227 #12): what an advance opens, as a list, read from the unit,
 * building and government tables (the science dialog's source), plus any non-item effect
 * the advance's own text adds. The Science Advisor said "Rocketry opens Shield Cruiser,
 * Cruise Missile, Flak Battery" from the hand-written string, missing Nuclear Missile.
 */
export function techUnlockList(techId: string): string[] {
  const sum = unlockSummary(techId);
  const names = [...sum.units, ...sum.buildings, ...sum.govs];
  const known = new Set([...UNIT_TYPES.map((u) => u.name), ...BUILDINGS.map((b) => b.name), ...GOVERNMENTS.map((g) => g.name)].map((n) => n.toLowerCase()));
  const tech = getTech(techId);
  const extra = tech?.unlocks && tech.unlocks !== '—'
    ? tech.unlocks.split(' / ').map((x) => x.trim()).filter((x) => x && !known.has(x.toLowerCase()) && !names.some((n) => n.toLowerCase() === x.toLowerCase()))
    : [];
  return [...names, ...extra];
}

export function leadsTo(techId: string): TechDef[] {
  return TECHS.filter((t) => t.requires.includes(techId));
}

export function effectBlurb(tech: TechDef): string {
  const unlock = unlockSummary(tech.id);
  if (unlock.units.length || unlock.buildings.length || unlock.govs.length) {
    return unlock.text;
  }
  if (tech.unlocks && tech.unlocks !== '—') return tech.unlocks;
  return 'Advances your civilization toward later discoveries.';
}

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * Civ II–style left-to-right tree: layer by prerequisite depth,
 * barycentric row ordering to cut crossings, orthogonal elbow edges.
 */
export function buildTechLayout(): TechLayout {
  const byDepth = new Map<number, string[]>();
  let maxDepth = 0;
  for (const t of TECHS) {
    const d = techDepth(t.id);
    maxDepth = Math.max(maxDepth, d);
    const list = byDepth.get(d) ?? [];
    list.push(t.id);
    byDepth.set(d, list);
  }

  // Initial alpha sort within columns
  for (const list of byDepth.values()) {
    list.sort((a, b) => (getTech(a)?.name ?? a).localeCompare(getTech(b)?.name ?? b));
  }

  // Barycentric crossing reduction (sweep L→R then R→L)
  const orderAt = (d: number) => byDepth.get(d) ?? [];
  for (let iter = 0; iter < 12; iter++) {
    // Forward: place each node near median of prerequisites
    for (let d = 1; d <= maxDepth; d++) {
      const prev = orderAt(d - 1);
      const prevIndex = new Map(prev.map((id, i) => [id, i]));
      const cur = orderAt(d);
      const scored = cur.map((id) => {
        const tech = getTech(id)!;
        const idxs = tech.requires
          .map((r) => prevIndex.get(r))
          .filter((i): i is number => i !== undefined);
        const bary = idxs.length ? median(idxs) : cur.indexOf(id);
        return { id, bary, name: tech.name };
      });
      scored.sort((a, b) => a.bary - b.bary || a.name.localeCompare(b.name));
      byDepth.set(
        d,
        scored.map((s) => s.id)
      );
    }
    // Backward: place each node near median of children
    for (let d = maxDepth - 1; d >= 0; d--) {
      const next = orderAt(d + 1);
      const nextIndex = new Map(next.map((id, i) => [id, i]));
      const cur = orderAt(d);
      const childrenOf = new Map<string, string[]>();
      for (const nid of next) {
        const tech = getTech(nid)!;
        for (const r of tech.requires) {
          const list = childrenOf.get(r) ?? [];
          list.push(nid);
          childrenOf.set(r, list);
        }
      }
      const scored = cur.map((id) => {
        const kids = childrenOf.get(id) ?? [];
        const idxs = kids
          .map((c) => nextIndex.get(c))
          .filter((i): i is number => i !== undefined);
        const bary = idxs.length ? median(idxs) : cur.indexOf(id);
        return { id, bary, name: getTech(id)!.name };
      });
      scored.sort((a, b) => a.bary - b.bary || a.name.localeCompare(b.name));
      byDepth.set(
        d,
        scored.map((s) => s.id)
      );
    }
  }

  // Assign coordinates; pad shorter columns toward vertical center of tallest
  let maxRows = 0;
  for (const list of byDepth.values()) maxRows = Math.max(maxRows, list.length);

  const nodes: TechLayoutNode[] = [];
  const pos = new Map<string, { x: number; y: number }>();
  let maxY = 0;

  for (let d = 0; d <= maxDepth; d++) {
    const list = orderAt(d);
    const colH = list.length * ROW_H;
    const tallH = maxRows * ROW_H;
    const y0 = PAD_Y + Math.max(0, (tallH - colH) / 2);
    list.forEach((id, i) => {
      const tech = getTech(id)!;
      const x = PAD_X + d * COL_W;
      const y = y0 + i * ROW_H;
      nodes.push({ tech, depth: d, x, y });
      pos.set(id, { x, y });
      maxY = Math.max(maxY, y + NODE_H);
    });
  }

  const edges: TechLayoutEdge[] = [];
  for (const t of TECHS) {
    for (const r of t.requires) {
      const a = pos.get(r);
      const b = pos.get(t.id);
      if (!a || !b) continue;
      const x1 = a.x + NODE_W;
      const y1 = a.y + NODE_H / 2;
      const x2 = b.x;
      const y2 = b.y + NODE_H / 2;
      // Bundle elbows at mid-column gutter
      const midX = a.x + NODE_W + (COL_W - NODE_W) * 0.55;
      const dPath =
        Math.abs(y1 - y2) < 1
          ? `M ${x1} ${y1} H ${x2}`
          : `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
      edges.push({ from: r, to: t.id, x1, y1, x2, y2, d: dPath });
    }
  }

  return {
    nodes,
    edges,
    width: PAD_X * 2 + (maxDepth + 1) * COL_W,
    height: Math.max(maxY + PAD_BOTTOM, 360),
    colW: COL_W,
    rowH: ROW_H,
  };
}

let cachedLayout: TechLayout | null = null;
export function getTechLayout(): TechLayout {
  if (!cachedLayout) cachedLayout = buildTechLayout();
  return cachedLayout;
}

/** Invalidate layout cache after TECHS mutations (tests / hot reload). */
export function resetTechLayoutCache(): void {
  cachedLayout = null;
  depthCache.clear();
}

/**
 * Clear stale research targets. With autoPick (AI), assign avail[0] when unset.
 * Default autoPick:false — humans must choose via the Science picker.
 */
export function ensureResearching(civ: CivState, opts?: { autoPick?: boolean }): void {
  civTechs(civ);
  if (civ.researching && civ.researching !== FUTURE_TECH_ID && civ.techs.includes(civ.researching)) {
    civ.researching = null;
    civ.researchProgress = 0;
  }
  if (!civ.researching && opts?.autoPick) {
    const avail = availableTechs(civ);
    if (avail.length) civ.researching = avail[0]!.id;
  }
}

/**
 * Apply beakers toward the current target. Idle (null researching) applies 0 progress.
 * On complete: leave researching null (no silent next) — humans open the picker; AI uses ai.ts.
 *
 * RESEARCH-OVERFLOW (b226), as Civ II does it: the turn's beakers arrive city by city (pass
 * the parts, newest city first). The city whose beakers fill the box gives all of them to
 * that advance (its surplus is lost, as is any surplus from a Caravan / Freight bonus that
 * overfilled the box); every city after it adds its beakers toward the next advance. One
 * city (or one lump sum) therefore carries nothing over.
 */
export function advanceResearch(
  civ: CivState,
  beakers: number | number[],
  costOf: (techId: string) => number = (id) => researchCostFor(civ, id)
): string | null {
  ensureResearching(civ);
  if (!civ.researching) {
    return null;
  }
  const tech = getTech(civ.researching!);
  if (!tech) return null;
  const parts = Array.isArray(beakers) ? beakers : [beakers];
  const cost = costOf(tech.id);
  let i = 0;
  for (; i < parts.length; i++) {
    const b = Math.max(0, parts[i] ?? 0);
    civ.researchProgress += b;
    if (civ.researchProgress >= cost) break;
  }
  if (i >= parts.length && civ.researchProgress < cost) return null;
  if (tech.id === FUTURE_TECH_ID) civ.futureTechs = (civ.futureTechs ?? (civTechs(civ).includes(tech.id) ? 1 : 0)) + 1;
  if (!civTechs(civ).includes(tech.id)) civTechs(civ).push(tech.id);
  civ.researchProgress = parts.slice(i + 1).reduce((s, b) => s + Math.max(0, b), 0);
  const done = tech.id;
  civ.researching = null;
  return done;
}

export function hasTech(civ: CivState, id: string): boolean {
  return civTechs(civ).includes(id);
}

export function unlockedUnits(civ: CivState): string[] {
  // TECH-GATE: always the given civ's techs only — never world/shared unlocks.
  // Obsolete units (their `obsoleteBy` replacement is buildable) drop off the list;
  // canProduce still accepts them so in-progress builds finish.
  const available = (id: string | undefined): boolean => {
    const u = id ? UNIT_TYPES.find((x) => x.id === id) : undefined;
    return !!u && (!u.requires || hasTech(civ, u.requires));
  };
  // Unbuildable types (Barbarian Leader, legacy Tank/Legion) never appear in build lists.
  return UNIT_TYPES.filter(
    (u) =>
      !u.unbuildable &&
      (!u.requires || hasTech(civ, u.requires)) &&
      !(u.obsoleteBy && available(u.obsoleteBy))
  ).map((u) => u.id);
}

/** True when this unit type has been superseded for the civ (its obsoleteBy is buildable). */
export function isUnitObsolete(civ: CivState, typeId: string): boolean {
  const u = UNIT_TYPES.find((x) => x.id === typeId);
  if (!u?.obsoleteBy) return false;
  const next = UNIT_TYPES.find((x) => x.id === u.obsoleteBy);
  return !!next && (!next.requires || hasTech(civ, next.requires));
}

export function unlockedBuildings(civ: CivState): string[] {
  // TECH-GATE: buildings/wonders gated by owning civ techs only.
  return BUILDINGS.filter((b) => !b.requires || hasTech(civ, b.requires)).map((b) => b.id);
}

/** True if this civ may queue this unit/building/wonder id (own techs only). */
export function canProduce(civ: CivState, prodId: string): boolean {
  const unit = UNIT_TYPES.find((u) => u.id === prodId);
  if (unit) return !unit.requires || hasTech(civ, unit.requires);
  const bld = BUILDINGS.find((b) => b.id === prodId);
  if (bld) return !bld.requires || hasTech(civ, bld.requires);
  return false;
}

export const TECH_NODE_W = NODE_W;
export const TECH_NODE_H = NODE_H;

/**
 * Unknown advances needed to reach `goalId` (prerequisites first, goal last).
 * Empty when the goal is already known or unknown id.
 */
export function techPathTo(civ: CivState, goalId: string): string[] {
  const known = new Set(civTechs(civ));
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (known.has(id) || seen.has(id)) return;
    seen.add(id);
    const t = getTech(id);
    if (!t) return;
    // Cheaper prerequisites first so the path reads naturally.
    const reqs = [...t.requires].sort((a, b) => (getTech(a)?.cost ?? 0) - (getTech(b)?.cost ?? 0));
    for (const r of reqs) visit(r);
    out.push(id);
  };
  visit(goalId);
  return out;
}

/** Next researchable step toward the civ's goal (null when none / goal reached). */
export function nextGoalStep(civ: CivState, goalId: string | null | undefined): string | null {
  if (!goalId) return null;
  for (const id of techPathTo(civ, goalId)) {
    if (canResearch(civ, id)) return id;
  }
  return null;
}

/**
 * After a discovery: if a research goal is set, start its next prerequisite.
 * Clears the goal once reached. Returns the tech now being researched (or null).
 */
export function advanceResearchGoal(civ: CivState): string | null {
  const goal = civ.researchGoal;
  if (!goal) return null;
  if (civTechs(civ).includes(goal)) {
    civ.researchGoal = null;
    return null;
  }
  if (civ.researching) return civ.researching;
  const step = nextGoalStep(civ, goal);
  if (!step) {
    civ.researchGoal = null;
    return null;
  }
  civ.researching = step;
  // Keep surplus beakers carried over from the advance just finished.
  return step;
}

/**
 * TECH-PICKER-HIDES-SUGGESTED: the science advisor's pick for the next advance, with the
 * advance it leads to. Civ II's advisors (and its AI) put leaving Despotism first: while the
 * civ is under Autocracy (Despotism) and does not know Monarchy, the next step toward it
 * (Code of Laws, then Monarchy); otherwise the next step of the research plan (below).
 * Null only when nothing is left to research.
 */
export function adviseResearch(civ: CivState): { step: string; toward: string } | null {
  const known = civTechs(civ);
  if (civ.government === 'autocracy' && !known.includes('monarchy')) {
    const step = nextGoalStep(civ, 'monarchy');
    if (step) return { step, toward: 'monarchy' };
  }
  // TECH-PICKER-ADVISED-NO-GOAL: otherwise the advisor reads the Civ II research plan (as the
  // AI does): the next steps toward the first few unknown goals, weighed by AI value, earlier
  // goals first. So the picker always has an advised advance to lead with and pre-select.
  const goals = known.includes('electricity') ? [...SPACE_GOALS, ...RESEARCH_GOALS] : RESEARCH_GOALS;
  const cands: { step: string; toward: string }[] = [];
  // TECH-ADVICE-ANACHRONISM (b217): an advance of an earlier era than ours (Chivalry after
  // Steel, AD 2045) is not advised while a goal of our era or later is open.
  const ERAS = ['ancient', 'classical', 'medieval', 'industrial', 'modern'];
  const eraOf = (id: string) => Math.max(0, ERAS.indexOf(TECHS.find((t) => t.id === id)?.era ?? 'ancient'));
  const ourEra = known.reduce((m, id) => Math.max(m, eraOf(id)), 0);
  // An advance more than one era behind ours (as goal or as the step toward one) is skipped.
  const floor = ourEra - 1;
  const fresh = (g: string) => {
    const st = nextGoalStep(civ, g);
    return !!st && eraOf(g) >= floor && eraOf(st) >= floor;
  };
  const pool = goals.some((g) => !known.includes(g) && fresh(g)) ? goals.filter((g) => !known.includes(g) && fresh(g)) : goals;
  for (const g of pool) {
    if (known.includes(g)) continue;
    const step = nextGoalStep(civ, g);
    if (step && !cands.some((c) => c.step === step)) cands.push({ step, toward: g });
    if (cands.length >= 3) break;
  }
  let best: { step: string; toward: string } | null = null;
  let bs = -Infinity;
  cands.forEach((c, i) => {
    const s = (TECHS.find((t) => t.id === c.step)?.aiValue ?? 3) - i * 2;
    if (s > bs) {
      bs = s;
      best = c;
    }
  });
  return best;
}

/** Civ II AI research plan (goal list, in order); the AI and the science advisor share it. */
export const RESEARCH_GOALS = [
  'bronze_working',
  'alphabet',
  'ceremonial_burial',
  'masonry',
  'pottery',
  'warrior_code',
  'writing',
  'code_of_laws',
  'monarchy',
  'currency',
  'masonry',
  'horseback_riding',
  'the_wheel',
  'polytheism',
  'literacy',
  'mathematics',
  'philosophy',
  'construction',
  'trade',
  'the_republic',
  'iron_working',
  'monotheism',
  'feudalism',
  'astronomy',
  'university',
  'banking',
  'invention',
  'gunpowder',
  'sanitation',
  'theology',
  'navigation',
  'physics',
  'economics',
  'democracy',
  'theory_of_gravity',
  'railroad',
  'industrialization',
  'conscription',
  'electricity',
  'the_corporation',
  'refining',
  'steel',
  'electronics',
  'automobile',
  'computers',
  'space_flight',
  // Space race parts: drives and habitat modules.
  'plastics',
  'superconductor',
];

/** Late-game research plan: the spaceship's advances (tune). */
export const SPACE_GOALS = ['computers', 'space_flight', 'plastics', 'superconductor'];


