import { TECHS, UNIT_TYPES, BUILDINGS } from './types';
import type { TechDef, CivState } from './types';

export function getTech(id: string): TechDef | undefined {
  return TECHS.find((t) => t.id === id);
}

export function canResearch(civ: CivState, techId: string): boolean {
  if (civ.techs.includes(techId)) return false;
  const tech = getTech(techId);
  if (!tech) return false;
  return tech.requires.every((r) => civ.techs.includes(r));
}

export function availableTechs(civ: CivState): TechDef[] {
  return TECHS.filter((t) => canResearch(civ, t.id));
}

export function techCost(tech: TechDef): number {
  return tech.cost;
}

export function advanceResearch(
  civ: CivState,
  beakers: number
): string | null {
  if (!civ.researching) {
    const avail = availableTechs(civ);
    if (avail.length) civ.researching = avail[0]!.id;
    else return null;
  }
  const tech = getTech(civ.researching!);
  if (!tech) return null;
  civ.researchProgress += beakers;
  if (civ.researchProgress >= tech.cost) {
    civ.techs.push(tech.id);
    civ.researchProgress = 0;
    const done = tech.id;
    civ.researching = null;
    const avail = availableTechs(civ);
    if (avail.length) civ.researching = avail[0]!.id;
    return done;
  }
  return null;
}

export function unlockedUnits(civ: CivState): string[] {
  return UNIT_TYPES.filter(
    (u) => !u.requires || civ.techs.includes(u.requires)
  ).map((u) => u.id);
}

export function unlockedBuildings(civ: CivState): string[] {
  return BUILDINGS.filter(
    (b) => !b.requires || civ.techs.includes(b.requires)
  ).map((b) => b.id);
}

export function hasTech(civ: CivState, id: string): boolean {
  return civ.techs.includes(id);
}
