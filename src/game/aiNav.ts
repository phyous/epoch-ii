/**
 * Shared AI helpers: combat odds, land distance fields, and land pathing.
 * Pure functions over Game state; no RNG, no mutation.
 */
import type { Game } from './game';
import type { Unit, UnitType } from './types';
import { UNIT_TYPES, TERRAIN_YIELD } from './types';
import { isLand } from './map';
import { findPath, MinHeap, type PathNode } from './pathfinding';
import { techAttackBonus, techDefenseBonus } from './techBonuses';

const VET = [1, 1.25, 1.5, 1.75];
const TYPE_BY_ID = new Map<string, UnitType>(UNIT_TYPES.map((u) => [u.id, u]));

export function utype(id: string): UnitType {
  return TYPE_BY_ID.get(id)!;
}

export function isMilitaryLand(u: Unit): boolean {
  const t = TYPE_BY_ID.get(u.typeId);
  return !!t && t.domain === 'land' && t.role === 'military';
}

/** Effective defense of `defender` standing on (x,y) — mirrors resolveCombat. */
export function defenseStrength(game: Game, defender: Unit, x: number, y: number): number {
  const dt = utype(defender.typeId);
  const civ = game.civs[defender.civId];
  const city = game.cityAt(x, y);
  const ownCity = city && city.civId === defender.civId ? city : undefined;
  let d =
    (dt.defense + (civ ? techDefenseBonus(civ, defender, !!city) : 0)) *
    (defender.hp / defender.maxHp) *
    (VET[defender.veteran] ?? 1);
  const tile = game.map.tiles[y]![x]!;
  d *= TERRAIN_YIELD[tile.terrain].defense;
  if (defender.fortified) d *= 1 + 0.25 * Math.min(defender.fortifyTurns, 2);
  if (ownCity) {
    d *= 1.5;
    if (ownCity.buildings.includes('walls')) d *= 2;
  }
  if (tile.improvement === 'fortress') d *= 1.5;
  return Math.max(0.1, d);
}

export function attackStrength(game: Game, attacker: Unit): number {
  const at = utype(attacker.typeId);
  const civ = game.civs[attacker.civId];
  return Math.max(
    0.1,
    (at.attack + (civ ? techAttackBonus(civ, attacker) : 0)) *
      (attacker.hp / attacker.maxHp) *
      (VET[attacker.veteran] ?? 1)
  );
}

/** The unit that would defend (x,y) against `attackerCivId` (highest base defense, as tryAttack). */
export function topDefender(game: Game, x: number, y: number, attackerCivId: number): Unit | null {
  const defs = game.unitsAt(x, y).filter((u) => u.civId !== attackerCivId);
  if (!defs.length) return null;
  defs.sort((a, b) => utype(b.typeId).defense - utype(a.typeId).defense);
  return defs[0]!;
}

/** Per-roll win chance for `attacker` against the best defender on (x,y); 1 if empty. */
export function estimateAttackOdds(game: Game, attacker: Unit, x: number, y: number): number {
  const d = topDefender(game, x, y, attacker.civId);
  if (!d) return 1;
  const a = attackStrength(game, attacker);
  const def = defenseStrength(game, d, x, y);
  return a / (a + def);
}

/** Chebyshev distance. */
export function cheb(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

/**
 * Dijkstra move-cost field for a land unit of `civId` from (sx,sy).
 * Road steps cost 1/3; everything else 1 (matches Game.moveUnit).
 * Tiles holding foreign units or foreign cities are impassable.
 * Returns Float32Array indexed y*width+x (Infinity = unreachable / beyond maxCost).
 */
export function landDistanceField(
  game: Game,
  civId: number,
  sx: number,
  sy: number,
  maxCost = 64
): Float32Array {
  const { width, height, tiles } = game.map;
  const n = width * height;
  const dist = new Float32Array(n).fill(Infinity);
  const blocked = new Uint8Array(n);
  for (const u of game.units) {
    if (u.civId !== civId && u.embarkedOn === null) blocked[u.y * width + u.x] = 1;
  }
  for (const c of game.cities) {
    if (c.civId !== civId) blocked[c.y * width + c.x] = 1;
  }
  const start = sy * width + sx;
  dist[start] = 0;
  const heap = new MinHeap();
  heap.push(start, 0);
  while (heap.size) {
    const cur = heap.pop();
    const cx = cur % width;
    const cy = (cur - cx) / width;
    const cd = dist[cur]!;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const ni = ny * width + nx;
        if (blocked[ni]) continue;
        const t = tiles[ny]![nx]!;
        if (!isLand(t)) continue;
        const nd = cd + (t.road ? 1 / 3 : 1);
        if (nd > maxCost || nd >= dist[ni]!) continue;
        dist[ni] = nd;
        heap.push(ni, nd);
      }
    }
  }
  return dist;
}

/**
 * A* land path for `unit` to (gx,gy). Foreign units / cities block intermediate
 * tiles but the goal itself may be occupied (attack / capture target).
 */
export function landPath(game: Game, unit: Unit, gx: number, gy: number): PathNode[] {
  const civId = unit.civId;
  const width = game.map.width;
  const blocked = new Set<number>();
  for (const u of game.units) {
    if (u.civId !== civId && u.embarkedOn === null) blocked.add(u.y * width + u.x);
  }
  for (const c of game.cities) {
    if (c.civId !== civId) blocked.add(c.y * width + c.x);
  }
  return findPath(
    game.map.tiles,
    width,
    game.map.height,
    unit.x,
    unit.y,
    gx,
    gy,
    (t) => isLand(t) && !blocked.has(t.y * width + t.x),
    (t) => (t.road ? 0.33 : 1)
  );
}
