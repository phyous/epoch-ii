/**
 * Pure (DOM-free) sound classification for Epoch II audio (PRES-16/17/18).
 * Everything here is derived from the unit and tech tables so new unit types get a sensible
 * cue without touching a hard-coded list. Unit-tested by scripts/sim/gaps2-sound-check.ts.
 */
import { TECHS, UNIT_TYPES, type UnitType } from './types';
import { ERA_ORDER, eraRank, type EraId } from './techFlavor';

/** Combat cue families (PRES-16). */
export type CombatClass = 'melee' | 'gun' | 'cannon' | 'naval' | 'air' | 'missile' | 'nuke';
export const COMBAT_CLASSES: readonly CombatClass[] = ['melee', 'gun', 'cannon', 'naval', 'air', 'missile', 'nuke'];

/** Movement cue families (PRES-17). */
export type MoveClass = 'foot' | 'mounted' | 'wheeled' | 'sea' | 'air';
export const MOVE_CLASSES: readonly MoveClass[] = ['foot', 'mounted', 'wheeled', 'sea', 'air'];

const techMemo = new Map<string, boolean>();
/** True when `techId` is Gunpowder or has it anywhere among its prerequisites. */
export function techAfterGunpowder(techId: string | undefined): boolean {
  if (!techId) return false;
  const hit = techMemo.get(techId);
  if (hit !== undefined) return hit;
  techMemo.set(techId, false); // cycle guard
  let out = techId === 'gunpowder';
  if (!out) {
    const t = TECHS.find((x) => x.id === techId);
    out = !!t && t.requires.some((r) => techAfterGunpowder(r));
  }
  techMemo.set(techId, out);
  return out;
}

/** Heavy land guns: siege engines (all attack, no defence) and anything hitting at 10+ (tanks). */
function isHeavyLand(ut: UnitType): boolean {
  if (ut.domain !== 'land' || ut.mounted) return false;
  return ut.attack >= 10 || (ut.attack >= 6 && ut.attack >= 4 * ut.defense);
}

/**
 * Attacker -> combat cue. Order matters: warheads first, then domain, then land sub-families.
 *  - nuclear flag -> nuke; missile flag -> missile; other air -> air; sea -> naval
 *  - land siege / armour (catapult, cannon, artillery, howitzer, tank, armor) -> cannon
 *  - land units whose prerequisite descends from Gunpowder -> gun (musket, rifle, cavalry, marines...)
 *  - everything else (warriors, archers, legions, knights, non-combatants) -> melee
 */
export function combatClassOf(ut: UnitType | undefined): CombatClass {
  if (!ut) return 'melee';
  if (ut.nuclear) return 'nuke';
  if (ut.missile) return 'missile';
  if (ut.domain === 'air') return 'air';
  if (ut.domain === 'sea') return 'naval';
  if (isHeavyLand(ut)) return 'cannon';
  if (techAfterGunpowder(ut.requires)) return 'gun';
  return 'melee';
}

export function combatClassOfId(typeId: string | undefined): CombatClass {
  return combatClassOf(UNIT_TYPES.find((u) => u.id === typeId));
}

/**
 * Mover -> movement cue: sea / air by domain; on land, horses -> mounted, engines and gun
 * carriages (heavy guns, fast military vehicles, Freight) -> wheeled, everyone else -> foot.
 */
export function moveClassOf(ut: UnitType | undefined): MoveClass {
  if (!ut) return 'foot';
  if (ut.domain === 'sea') return 'sea';
  if (ut.domain === 'air') return 'air';
  if (ut.mounted) return 'mounted';
  if (isHeavyLand(ut)) return 'wheeled';
  if (ut.role === 'military' && ut.moves >= 2) return 'wheeled';
  if (ut.caravan && ut.moves >= 2) return 'wheeled';
  return 'foot';
}

export function moveClassOfId(typeId: string | undefined): MoveClass {
  return moveClassOf(UNIT_TYPES.find((u) => u.id === typeId));
}

/* ------------------------------------------------------------------ */
/* Music tracks (PRES-18)                                               */
/* ------------------------------------------------------------------ */

/** Pinnable music tracks. 'peace'/'war' are the original antiquity beds (ids kept for saves/prefs). */
export type MusicTrackId =
  | 'title'
  | 'peace'
  | 'war'
  | 'medieval-peace'
  | 'medieval-war'
  | 'industrial-peace'
  | 'industrial-war'
  | 'modern-peace'
  | 'modern-war';
export type MusicPick = 'auto' | MusicTrackId;

/** Music era buckets: ancient + classical share the antiquity samples. */
export type MusicEra = 'antiquity' | 'medieval' | 'industrial' | 'modern';

export function musicEraOf(era: string | undefined): MusicEra {
  const r = eraRank(era);
  if (r >= eraRank('modern')) return 'modern';
  if (r >= eraRank('industrial')) return 'industrial';
  if (r >= eraRank('medieval')) return 'medieval';
  return 'antiquity';
}

/** The automatic bed for a game era and war state. */
export function eraTrack(era: string | undefined, atWar: boolean): MusicTrackId {
  const m = musicEraOf(era);
  if (m === 'antiquity') return atWar ? 'war' : 'peace';
  return `${m}-${atWar ? 'war' : 'peace'}` as MusicTrackId;
}

export const MUSIC_TRACKS: { id: MusicPick; label: string }[] = [
  { id: 'auto', label: 'Automatic (era, peace or war)' },
  { id: 'title', label: 'Epoch II theme' },
  { id: 'peace', label: 'Antiquity: peace' },
  { id: 'war', label: 'Antiquity: war' },
  { id: 'medieval-peace', label: 'Medieval: peace' },
  { id: 'medieval-war', label: 'Medieval: war' },
  { id: 'industrial-peace', label: 'Industrial: peace' },
  { id: 'industrial-war', label: 'Industrial: war' },
  { id: 'modern-peace', label: 'Modern: peace' },
  { id: 'modern-war', label: 'Modern: war' },
];

export function isMusicPick(id: string | undefined): id is MusicPick {
  return MUSIC_TRACKS.some((t) => t.id === id);
}

export { ERA_ORDER, type EraId };
