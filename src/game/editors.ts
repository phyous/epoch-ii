/**
 * Civ II cheat-mode editors, engine side (A4 CHT-13…CHT-18, SAVE-04).
 *
 *  - Rules editor (CHT-18, the MGE/FW "unit editor"): per-game overrides of unit and
 *    improvement stats, kept in `config.ruleOverrides` and re-applied by Game.installRules.
 *    UNIT_TYPES / BUILDINGS are shared module arrays, so every apply first restores the
 *    pristine values captured when this module loaded: starting or loading another game
 *    never inherits a previous game's edits.
 *  - Scenario parameters (CHT-16): end year, turn limit, calendar step, tech paradigm,
 *    space-race flag, scenario name (`config.scenarioParams`); helpers the engine reads.
 *  - Edit King (CHT-15): leader, treasury, reputation, attitudes and vendettas of a civ.
 *  - Map editor (CHT-17): brush painting on the map (wrap-aware through geo.ts), goody
 *    hut wipe/restore, and start positions that ride along in the saved map file.
 * Everything is deterministic: no randomness except `game.rng` (hut restore).
 */
import type { Game } from './game';
import type { GameMap } from './map';
import type { GameConfig, Terrain, Tile } from './types';
import { UNIT_TYPES, BUILDINGS, SPECIALS } from './types';
import { isLand } from './map';
import { tileAt, wrapX, adx } from './geo';
import { adjustAttitude, markVendetta, ensureDiplo } from './diplomacy';
import { placeHuts } from './huts';

// ---------------------------------------------------------------------------
// Rules editor (CHT-18)
// ---------------------------------------------------------------------------

export const UNIT_STAT_KEYS = ['attack', 'defense', 'moves', 'hp', 'firepower', 'cost'] as const;
export type UnitStatKey = (typeof UNIT_STAT_KEYS)[number];
export const BUILDING_STAT_KEYS = ['cost', 'maintenance'] as const;
export type BuildingStatKey = (typeof BUILDING_STAT_KEYS)[number];

export interface RuleOverrides {
  units?: Record<string, Partial<Record<UnitStatKey, number>>>;
  buildings?: Record<string, Partial<Record<BuildingStatKey, number>>>;
}

/** Stat limits for the editor (Civ II RULES.TXT ranges, roughly). */
export const UNIT_STAT_RANGE: Record<UnitStatKey, [number, number]> = {
  attack: [0, 99],
  defense: [0, 99],
  moves: [0, 30],
  hp: [1, 99],
  firepower: [1, 30],
  cost: [1, 9999],
};
export const BUILDING_STAT_RANGE: Record<BuildingStatKey, [number, number]> = { cost: [1, 9999], maintenance: [0, 30] };

type UnitPristine = Record<UnitStatKey, number | undefined>;
type BuildingPristine = Record<BuildingStatKey, number | undefined>;
const PRISTINE_UNITS = new Map<string, UnitPristine>(
  UNIT_TYPES.map((u) => [u.id, { attack: u.attack, defense: u.defense, moves: u.moves, hp: u.hp, firepower: u.firepower, cost: u.cost }])
);
const PRISTINE_BUILDINGS = new Map<string, BuildingPristine>(BUILDINGS.map((b) => [b.id, { cost: b.cost, maintenance: b.maintenance }]));

/** Default (unedited) value of a unit stat, as the editor shows it. */
export function pristineUnitStat(id: string, key: UnitStatKey): number {
  const p = PRISTINE_UNITS.get(id);
  const v = p?.[key];
  if (v !== undefined) return v;
  return key === 'hp' ? 10 : key === 'firepower' ? 1 : 0;
}
export function pristineBuildingStat(id: string, key: BuildingStatKey): number {
  return PRISTINE_BUILDINGS.get(id)?.[key] ?? 0;
}

function clampInt(n: number, [lo, hi]: [number, number]): number {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/** Put every unit and building back to the shipped rules. */
export function resetRules(): void {
  for (const u of UNIT_TYPES) {
    const p = PRISTINE_UNITS.get(u.id);
    if (!p) continue;
    const rec = u as unknown as Record<string, number | undefined>;
    for (const k of UNIT_STAT_KEYS) {
      if (p[k] === undefined) delete rec[k];
      else rec[k] = p[k];
    }
  }
  for (const b of BUILDINGS) {
    const p = PRISTINE_BUILDINGS.get(b.id);
    if (!p) continue;
    b.cost = p.cost ?? b.cost;
    b.maintenance = p.maintenance ?? b.maintenance;
  }
}

/** Reset to the shipped rules, then apply this game's overrides (Game.installRules). */
export function applyRuleOverrides(ro: RuleOverrides | null | undefined): void {
  resetRules();
  if (!ro || typeof ro !== 'object') return;
  for (const [id, patch] of Object.entries(ro.units ?? {})) {
    const u = UNIT_TYPES.find((x) => x.id === id);
    if (!u || !patch) continue;
    const rec = u as unknown as Record<string, number>;
    for (const k of UNIT_STAT_KEYS) {
      const v = patch[k];
      if (typeof v === 'number' && Number.isFinite(v)) rec[k] = clampInt(v, UNIT_STAT_RANGE[k]);
    }
  }
  for (const [id, patch] of Object.entries(ro.buildings ?? {})) {
    const b = BUILDINGS.find((x) => x.id === id);
    if (!b || !patch) continue;
    for (const k of BUILDING_STAT_KEYS) {
      const v = patch[k];
      if (typeof v === 'number' && Number.isFinite(v)) b[k] = clampInt(v, BUILDING_STAT_RANGE[k]);
    }
  }
}

/**
 * Change one unit stat for this game (CHT-18). Setting it back to the default drops the
 * override. HP edits also rescale the type's units in play. Marks the game cheated.
 */
export function setUnitStat(game: Game, unitId: string, key: UnitStatKey, value: number): number {
  if (!UNIT_TYPES.some((u) => u.id === unitId) || !Number.isFinite(value)) return pristineUnitStat(unitId, key);
  const v = clampInt(value, UNIT_STAT_RANGE[key]);
  const ro = (game.config.ruleOverrides ??= {});
  const units = (ro.units ??= {});
  const patch = (units[unitId] ??= {});
  if (v === pristineUnitStat(unitId, key)) delete patch[key];
  else patch[key] = v;
  if (!Object.keys(patch).length) delete units[unitId];
  if (!Object.keys(units).length) delete ro.units;
  game.config.cheated = true;
  applyRuleOverrides(ro);
  if (key === 'hp') {
    for (const u of game.units) {
      if (u.typeId !== unitId) continue;
      const frac = u.maxHp > 0 ? u.hp / u.maxHp : 1;
      u.maxHp = v;
      u.hp = Math.max(1, Math.min(v, Math.round(frac * v)));
    }
  }
  return v;
}

export function setBuildingStat(game: Game, bldId: string, key: BuildingStatKey, value: number): number {
  if (!BUILDINGS.some((b) => b.id === bldId) || !Number.isFinite(value)) return pristineBuildingStat(bldId, key);
  const v = clampInt(value, BUILDING_STAT_RANGE[key]);
  const ro = (game.config.ruleOverrides ??= {});
  const blds = (ro.buildings ??= {});
  const patch = (blds[bldId] ??= {});
  if (v === pristineBuildingStat(bldId, key)) delete patch[key];
  else patch[key] = v;
  if (!Object.keys(patch).length) delete blds[bldId];
  if (!Object.keys(blds).length) delete ro.buildings;
  game.config.cheated = true;
  applyRuleOverrides(ro);
  return v;
}

/** Drop every override of this game (Rules editor ▸ Restore defaults). */
export function clearRuleOverrides(game: Game): void {
  delete game.config.ruleOverrides;
  applyRuleOverrides(null);
}

/** Number of edited stats (editor header). */
export function overrideCount(ro: RuleOverrides | null | undefined): number {
  let n = 0;
  for (const p of Object.values(ro?.units ?? {})) n += Object.keys(p ?? {}).length;
  for (const p of Object.values(ro?.buildings ?? {})) n += Object.keys(p ?? {}).length;
  return n;
}

// ---------------------------------------------------------------------------
// Scenario parameters (CHT-16)
// ---------------------------------------------------------------------------

export interface ScenarioParams {
  /** Scenario title (shown in the dialog, saves keep it). */
  name?: string;
  /** Last playable year (Civ II 2020 AD). */
  endYear?: number;
  /** Hard turn limit (Civ II scenario "turn limit"); default 600. */
  maxTurns?: number;
  /** Time-limit victory: highest score wins at the end year / turn limit. Default on. */
  timeLimit?: boolean;
  /** Fixed calendar: years per turn (0 / missing = the standard calendar). */
  yearStep?: number;
  /** Tech paradigm: research cost in percent of normal (Civ II scenario tech rate). */
  researchPct?: number;
}

export const DEFAULT_END_YEAR = 2020;
export const DEFAULT_MAX_TURNS = 600;

export function scenarioOf(config: GameConfig): ScenarioParams {
  return config.scenarioParams && typeof config.scenarioParams === 'object' ? config.scenarioParams : {};
}

export function endYearOf(config: GameConfig): number {
  const v = scenarioOf(config).endYear;
  return typeof v === 'number' && Number.isFinite(v) ? v : DEFAULT_END_YEAR;
}

export function maxTurnsOf(config: GameConfig): number {
  const v = scenarioOf(config).maxTurns;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : DEFAULT_MAX_TURNS;
}

export function timeLimitOn(config: GameConfig): boolean {
  return scenarioOf(config).timeLimit !== false;
}

export function yearStepOf(config: GameConfig): number {
  const v = scenarioOf(config).yearStep;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(500, Math.round(v)) : 0;
}

/** Research cost multiplier from the tech paradigm (1 = normal). */
export function researchMultOf(config: GameConfig): number {
  const v = scenarioOf(config).researchPct;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.max(10, Math.min(1000, v)) / 100 : 1;
}

/** Store the parameters (bad values fall back to defaults). Marks the game cheated. */
export function setScenarioParams(game: Game, p: ScenarioParams & { spaceRace?: boolean }): ScenarioParams {
  const out: ScenarioParams = {};
  const name = p.name?.trim().slice(0, 60);
  if (name) out.name = name;
  if (typeof p.endYear === 'number' && Number.isFinite(p.endYear) && Math.round(p.endYear) !== DEFAULT_END_YEAR) out.endYear = Math.max(-4000, Math.min(9999, Math.round(p.endYear)));
  if (typeof p.maxTurns === 'number' && Number.isFinite(p.maxTurns) && p.maxTurns > 0 && Math.round(p.maxTurns) !== DEFAULT_MAX_TURNS) out.maxTurns = Math.min(9999, Math.round(p.maxTurns));
  if (p.timeLimit === false) out.timeLimit = false;
  if (typeof p.yearStep === 'number' && p.yearStep > 0) out.yearStep = Math.min(500, Math.round(p.yearStep));
  if (typeof p.researchPct === 'number' && Number.isFinite(p.researchPct) && Math.round(p.researchPct) !== 100 && p.researchPct > 0) out.researchPct = Math.max(10, Math.min(1000, Math.round(p.researchPct)));
  if (Object.keys(out).length) game.config.scenarioParams = out;
  else delete game.config.scenarioParams;
  // Victory flag: the space race is off under Bloodlust rules (conquest only).
  if (p.spaceRace !== undefined) {
    const rules = (game.config.rules ??= {});
    if (p.spaceRace) delete rules.bloodlust;
    else rules.bloodlust = true;
  }
  game.config.cheated = true;
  return out;
}

// ---------------------------------------------------------------------------
// Goody huts (CHT-16 "goody-box wipe / restore")
// ---------------------------------------------------------------------------

export function hutCount(map: GameMap): number {
  let n = 0;
  for (const row of map.tiles) for (const t of row) if (t.hut) n++;
  return n;
}

export function wipeHuts(game: Game): number {
  let n = 0;
  for (const row of game.map.tiles) for (const t of row) if (t.hut) {
    t.hut = false;
    n++;
  }
  return n;
}

/** Scatter a fresh set of villages (game.rng), away from every city. */
export function restoreHuts(game: Game): number {
  wipeHuts(game);
  const anchors = game.cities.map((c) => ({ x: c.x, y: c.y }));
  placeHuts(game, anchors);
  for (const c of game.cities) {
    const t = tileAt(game.map, c.x, c.y);
    if (t) t.hut = false;
  }
  return hutCount(game.map);
}

// ---------------------------------------------------------------------------
// Edit King (CHT-15)
// ---------------------------------------------------------------------------

export interface KingPatch {
  leaderName?: string;
  leaderFemale?: boolean;
  gold?: number;
  reputation?: number;
  /** Attitude toward each civ id, −100 … 100. */
  attitudes?: Record<number, number>;
  /** Vendetta toward each civ id (on = hostile for 150 turns, off = forgiven). */
  vendetta?: Record<number, boolean>;
}

export function editKing(game: Game, civId: number, p: KingPatch): void {
  const civ = game.civs[civId];
  if (!civ) return;
  if (p.leaderName !== undefined) {
    const n = p.leaderName.trim().slice(0, 32);
    if (civId === game.config.playerCivId) {
      if (n) game.config.leaderName = n;
      else delete game.config.leaderName;
    }
    if (n) civ.leaderName = n;
    else delete civ.leaderName;
  }
  if (p.leaderFemale !== undefined) {
    civ.leaderFemale = p.leaderFemale;
    if (civId === game.config.playerCivId) game.config.leaderFemale = p.leaderFemale;
  }
  if (typeof p.gold === 'number' && Number.isFinite(p.gold)) civ.gold = Math.max(0, Math.min(99999, Math.round(p.gold)));
  if (typeof p.reputation === 'number' && Number.isFinite(p.reputation)) {
    ensureDiplo(game).reputation[civId] = Math.max(0, Math.min(100, Math.round(p.reputation)));
  }
  for (const [k, v] of Object.entries(p.attitudes ?? {})) {
    const other = Number(k);
    if (other === civId || !game.civs[other] || typeof v !== 'number' || !Number.isFinite(v)) continue;
    const cur = civ.attitudes[other] ?? 0;
    adjustAttitude(civ, other, Math.round(v) - cur);
  }
  for (const [k, on] of Object.entries(p.vendetta ?? {})) {
    const other = Number(k);
    if (other === civId || !game.civs[other]) continue;
    if (on) markVendetta(game, civId, other);
    else {
      const d = ensureDiplo(game);
      if (d.vendetta) delete d.vendetta[`${civId}>${other}`];
    }
  }
  game.config.cheated = true;
}

// ---------------------------------------------------------------------------
// Map editor (CHT-17)
// ---------------------------------------------------------------------------

export type BrushKind = 'terrain' | 'river' | 'special' | 'improvement' | 'road' | 'rail' | 'pollution' | 'hut' | 'start';

export interface Brush {
  kind: BrushKind;
  /** terrain id, special id ('' = clear), improvement id ('' = clear) */
  value?: string;
  /** river / road / rail / pollution / hut / start: add (true) or erase (false). */
  on?: boolean;
  /** 1 = one tile, 3 = the 3×3 block around it. */
  size?: 1 | 3;
}

export const EDITOR_TERRAINS: Terrain[] = ['ocean', 'grassland', 'plains', 'forest', 'hills', 'mountains', 'desert', 'swamp', 'tundra', 'glacier', 'jungle'];
export const EDITOR_IMPROVEMENTS = ['irrigation', 'farmland', 'mine', 'fortress'] as const;

/** Tiles a brush covers (wrap-aware; off-map rows skipped). */
export function brushTiles(map: GameMap, x: number, y: number, size: 1 | 3 = 1): Tile[] {
  const out: Tile[] = [];
  const r = size === 3 ? 1 : 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const t = tileAt(map, wrapX(map, x + dx), y + dy);
      if (t && !out.includes(t)) out.push(t);
    }
  }
  return out;
}

/** River connection bits of one tile from its neighbours (N=1 E=2 S=4 W=8). */
function refreshRiverAround(map: GameMap, tiles: Tile[]): void {
  const dirs = [
    { dx: 0, dy: -1, bit: 1 },
    { dx: 1, dy: 0, bit: 2 },
    { dx: 0, dy: 1, bit: 4 },
    { dx: -1, dy: 0, bit: 8 },
  ];
  const todo = new Set<Tile>();
  for (const t of tiles) {
    todo.add(t);
    for (const d of dirs) {
      const n = tileAt(map, t.x + d.dx, t.y + d.dy);
      if (n) todo.add(n);
    }
  }
  for (const t of todo) {
    if (!t.river || t.terrain === 'ocean') {
      if (t.terrain === 'ocean') t.river = false;
      t.riverMask = 0;
      continue;
    }
    let mask = 0;
    for (const d of dirs) {
      const n = tileAt(map, t.x + d.dx, t.y + d.dy);
      if (n && ((n.river && n.terrain !== 'ocean') || n.terrain === 'ocean')) mask |= d.bit;
    }
    t.riverMask = mask;
  }
}

/**
 * Paint a brush at (x, y). Returns the number of tiles changed. Works on any map
 * (the running game's), wraps east–west on round worlds, keeps cities' squares land,
 * and fixes up anything the new terrain invalidates (sea loses roads and villages…).
 */
export function paintTiles(game: Game, x: number, y: number, brush: Brush): number {
  const map = game.map;
  const tiles = brushTiles(map, x, y, brush.size ?? 1);
  let changed = 0;
  const cityAt = (t: Tile) => game.cities.some((c) => c.x === t.x && c.y === t.y);
  for (const t of tiles) {
    const before = JSON.stringify([t.terrain, t.river, t.special, t.improvement, t.road, t.rail, t.pollution, t.hut]);
    switch (brush.kind) {
      case 'terrain': {
        const ter = brush.value as Terrain;
        if (!EDITOR_TERRAINS.includes(ter)) break;
        if (ter === 'ocean' && cityAt(t)) break; // cities stay on land
        t.terrain = ter;
        if (ter === 'ocean') {
          t.river = false;
          t.road = false;
          t.rail = false;
          t.hut = false;
          t.improvement = null;
          t.pollution = false;
        }
        if (t.special && !SPECIALS.some((s) => s.id === t.special && s.terrains.includes(ter))) t.special = null;
        if (t.improvement && (ter === 'ocean' || (t.improvement === 'mine' && !['hills', 'mountains', 'desert', 'glacier'].includes(ter)))) t.improvement = null;
        break;
      }
      case 'river':
        if (isLand(t)) t.river = brush.on !== false;
        break;
      case 'special': {
        const id = brush.value || null;
        if (!id) t.special = null;
        else if (SPECIALS.some((s) => s.id === id && !s.patterned && s.terrains.includes(t.terrain))) t.special = id;
        break;
      }
      case 'improvement': {
        const id = brush.value || null;
        if (!id) t.improvement = null;
        else if (isLand(t) && (EDITOR_IMPROVEMENTS as readonly string[]).includes(id)) t.improvement = id as Tile['improvement'];
        break;
      }
      case 'road':
        if (isLand(t)) {
          t.road = brush.on !== false;
          if (!t.road) t.rail = false;
        }
        break;
      case 'rail':
        if (isLand(t)) {
          t.rail = brush.on !== false;
          if (t.rail) t.road = true;
        }
        break;
      case 'pollution':
        if (isLand(t)) t.pollution = brush.on !== false;
        break;
      case 'hut':
        if (isLand(t) && !cityAt(t)) t.hut = brush.on !== false;
        else t.hut = false;
        break;
      case 'start':
        changed += setStart(game, t.x, t.y, brush.on !== false) ? 1 : 0;
        continue;
    }
    if (JSON.stringify([t.terrain, t.river, t.special, t.improvement, t.road, t.rail, t.pollution, t.hut]) !== before) changed++;
  }
  if (changed && (brush.kind === 'river' || brush.kind === 'terrain')) refreshRiverAround(map, tiles);
  if (changed) game.config.cheated = true;
  return changed;
}

/** Start positions saved with the map (Civ II map editor "start positions"). */
export function mapStarts(game: Game): { x: number; y: number }[] {
  return Array.isArray(game.config.mapStarts) ? game.config.mapStarts : [];
}

export function setStart(game: Game, x: number, y: number, on: boolean): boolean {
  const t = tileAt(game.map, x, y);
  if (!t) return false;
  const list = mapStarts(game).filter((s) => !(s.x === t.x && s.y === t.y));
  const had = list.length !== mapStarts(game).length;
  if (on) {
    if (!isLand(t) || list.length >= 21) return false;
    // Starts need room: no two closer than 3 tiles.
    if (list.some((s) => adx(game.map, s.x, t.x) < 3 && Math.abs(s.y - t.y) < 3)) return false;
    list.push({ x: t.x, y: t.y });
  } else if (!had) return false;
  if (list.length) game.config.mapStarts = list;
  else delete game.config.mapStarts;
  return true;
}
