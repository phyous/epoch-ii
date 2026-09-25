/**
 * Shared AI helpers: combat odds, land distance fields, and land pathing.
 * Pure functions over Game state; no RNG, no mutation.
 */
import type { Game } from './game';
import type { Unit, UnitType } from './types';
import { UNIT_TYPES } from './types';
import { attackWinChance, pickDefender, stackKillChance } from './combat';
import { isLand } from './map';
import { MinHeap, landStepCost, type PathNode } from './pathfinding';
import { techAttackBonus, techDefenseBonus } from './techBonuses';
import { cheb as geoCheb, tileAt } from './geo';

const TYPE_BY_ID = new Map<string, UnitType>(UNIT_TYPES.map((u) => [u.id, u]));

export function utype(id: string): UnitType {
  return TYPE_BY_ID.get(id)!;
}

export function isMilitaryLand(u: Unit): boolean {
  const t = TYPE_BY_ID.get(u.typeId);
  return !!t && t.domain === 'land' && t.role === 'military';
}

/** The unit that would defend (x,y) against `attacker` (same pick as Game.tryAttack). */
export function topDefender(game: Game, attacker: Unit, x: number, y: number): Unit | null {
  const defs = game.unitsAt(x, y).filter((u) => u.civId !== attacker.civId);
  if (!defs.length) return null;
  const tile = tileAt(game.map, x, y)!;
  const city = game.cityAt(x, y);
  const defCity = city && city.civId === defs[0]!.civId ? city : undefined;
  return (
    pickDefender(attacker, defs, tile, defCity, (d) =>
      techDefenseBonus(game.civs[d.civId]!, d, !!defCity)
    ) ?? defs[0]!
  );
}

/** Exact Civ II win chance for `attacker` against the defender of (x,y); 1 if empty. */
export function estimateAttackOdds(game: Game, attacker: Unit, x: number, y: number): number {
  const d = topDefender(game, attacker, x, y);
  if (!d) return 1;
  const tile = tileAt(game.map, x, y)!;
  const city = game.cityAt(x, y);
  const defCity = city && city.civId === d.civId ? city : undefined;
  return attackWinChance(
    attacker,
    d,
    tile,
    defCity,
    techAttackBonus(game.civs[attacker.civId]!, attacker),
    techDefenseBonus(game.civs[d.civId]!, d, !!defCity)
  );
}

/**
 * Chance that `n` attackers like `attacker` (at its current HP), striking in turn,
 * kill the current top defender of (x,y). Multi-round combat: every lost fight still
 * wears the defender down, so a stack cracks garrisons no single unit could. 1 if empty.
 */
export function estimateStackOdds(game: Game, attacker: Unit, x: number, y: number, n: number): number {
  const d = topDefender(game, attacker, x, y);
  if (!d) return 1;
  const tile = tileAt(game.map, x, y)!;
  const city = game.cityAt(x, y);
  const defCity = city && city.civId === d.civId ? city : undefined;
  return stackKillChance(
    attacker,
    d,
    tile,
    defCity,
    n,
    techAttackBonus(game.civs[attacker.civId]!, attacker),
    techDefenseBonus(game.civs[d.civId]!, d, !!defCity)
  );
}

/**
 * Attackers like `attacker` needed to take the city/tile at (x,y): enough to kill the top
 * defender with ≥70% confidence (attrition included), plus one per extra defender (≤ 2).
 * Returns 99 when even 8 attackers are unlikely to break the first defender.
 */
export function attackersNeededVs(game: Game, attacker: Unit, x: number, y: number): number {
  const defs = game.unitsAt(x, y).filter((u) => u.civId !== attacker.civId);
  if (!defs.length) return 1;
  let n1 = 99;
  for (let n = 1; n <= 8; n++) {
    if (estimateStackOdds(game, attacker, x, y, n) >= 0.7) {
      n1 = n;
      break;
    }
  }
  if (n1 === 99) return 99;
  return Math.min(8, n1 + Math.min(2, defs.length - 1));
}

/**
 * Chebyshev distance on the current game's map (wraps east–west on round worlds).
 * AI modules call this without a map; `setNavMap` points it at the game in play.
 */
export function cheb(ax: number, ay: number, bx: number, by: number): number {
  return geoCheb(navMap, ax, ay, bx, by);
}
let navMap: { width: number; height: number; wrap?: boolean } = { width: 1e9, height: 1e9 };
/** Called by Game when it builds or loads a map. */
export function setNavMap(map: { width: number; height: number; wrap?: boolean }): void {
  navMap = map;
}

/**
 * Dijkstra move-cost field for a land unit of `civId` from (sx,sy).
 * Step costs follow the movement rules (landStepCost); zones of control are ignored.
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
  const cityIdx = new Uint8Array(n);
  for (const c of game.cities) {
    cityIdx[c.y * width + c.x] = 1;
    if (c.civId !== civId) blocked[c.y * width + c.x] = 1;
  }
  const start = sy * width + sx;
  dist[start] = 0;
  const heap = new MinHeap();
  heap.push(start, 0);
  // Settled nodes: Float32 storage rounds costs, so without this a stale heap
  // entry could re-relax neighbours forever (seen with 0.05-cost rail chains).
  const closed = new Uint8Array(n);
  while (heap.size) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % width;
    const cy = (cur - cx) / width;
    const cd = dist[cur]!;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const t = tileAt(game.map, cx + dx, cy + dy);
        if (!t) continue;
        const ni = t.y * width + t.x;
        if (blocked[ni]) continue;
        if (!isLand(t)) continue;
        const nd = cd + Math.max(0.05, landStepCost(tiles[cy]![cx]!, t, !!cityIdx[cur], !!cityIdx[ni]));
        if (closed[ni] || nd > maxCost || nd >= dist[ni]! - 1e-4) continue;
        dist[ni] = nd;
        heap.push(ni, nd);
      }
    }
  }
  return dist;
}

/**
 * Path for `unit` to (gx,gy) using the engine's own pathing (terrain costs, zones
 * of control). Foreign units block intermediate tiles; the goal may be occupied.
 */
export function landPath(game: Game, unit: Unit, gx: number, gy: number): PathNode[] {
  return game.findUnitPath(unit, gx, gy);
}
