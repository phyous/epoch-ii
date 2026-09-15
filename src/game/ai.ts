import type { City, CivState, Unit } from './types';
import { UNIT_TYPES } from './types';
import type { Game } from './game';
import { findPath } from './pathfinding';
import { isLand } from './map';
import { unlockedUnits, unlockedBuildings, availableTechs } from './tech';
import { areAtWar, declareWar, makePeace, aiDiploDecision, meet } from './diplomacy';

export function runAI(game: Game, civId: number): void {
  if (civId === game.config.playerCivId) return;
  const civ = game.civs[civId];
  if (!civ || !civ.alive) return;

  const aggression =
    game.config.difficulty === 'chieftain'
      ? 0.3
      : game.config.difficulty === 'warlord'
        ? 0.5
        : game.config.difficulty === 'prince'
          ? 0.7
          : 0.9;

  manageResearch(game, civ);
  manageCities(game, civId);
  manageUnits(game, civId, aggression);
  manageDiplomacy(game, civ, aggression);
}

function manageResearch(_game: Game, civ: CivState): void {
  if (!civ.researching || civ.techs.includes(civ.researching)) {
    const avail = availableTechs(civ);
    const prefer = [
      'bronze_working',
      'archery',
      'iron_working',
      'gunpowder',
      'writing',
      'alphabet',
    ];
    const pick = avail.find((t) => prefer.includes(t.id)) ?? avail[0];
    civ.researching = pick?.id ?? null;
  }
  civ.scienceRate = 6;
}

function manageCities(game: Game, civId: number): void {
  const cities = game.cities.filter((c) => c.civId === civId);
  const civ = game.civs[civId]!;
  const units = unlockedUnits(civ);
  const buildings = unlockedBuildings(civ);

  for (const city of cities) {
    if (city.production) continue;
    const myUnits = game.units.filter((u) => u.civId === civId);
    const settlers = myUnits.filter((u) => u.typeId === 'settler').length;
    const military = myUnits.filter((u) => {
      const t = UNIT_TYPES.find((x) => x.id === u.typeId);
      return t && t.role === 'military';
    }).length;

    if (
      cities.length < 4 &&
      settlers === 0 &&
      units.includes('settler') &&
      city.size >= 2
    ) {
      city.production = 'settler';
    } else if (military < cities.length * 2) {
      city.production = pickBestMilitary(units) ?? 'warrior';
    } else if (!city.buildings.includes('granary') && buildings.includes('granary')) {
      city.production = 'granary';
    } else if (!city.buildings.includes('barracks') && buildings.includes('barracks')) {
      city.production = 'barracks';
    } else if (!city.buildings.includes('library') && buildings.includes('library')) {
      city.production = 'library';
    } else if (!city.buildings.includes('apollo') && buildings.includes('apollo')) {
      city.production = 'apollo';
    } else {
      city.production = pickBestMilitary(units) ?? 'warrior';
    }
  }
}

function pickBestMilitary(unitIds: string[]): string | null {
  const military = UNIT_TYPES.filter(
    (u) => unitIds.includes(u.id) && u.role === 'military'
  );
  if (!military.length) return null;
  military.sort((a, b) => b.attack + b.defense - (a.attack + a.defense));
  return military[0]!.id;
}

function manageUnits(game: Game, civId: number, aggression: number): void {
  const units = game.units.filter((u) => u.civId === civId && u.movesLeft > 0);
  const cities = game.cities.filter((c) => c.civId === civId);
  const enemies = game.civs.filter(
    (c) =>
      c.id !== civId && c.alive && (areAtWar(game.civs[civId]!, c) || aggression > 0.6)
  );

  for (const unit of units) {
    if (unit.movesLeft <= 0) continue;
    const ut = UNIT_TYPES.find((u) => u.id === unit.typeId)!;

    if (ut.settler) {
      aiSettler(game, unit, cities);
      continue;
    }

    const target = findNearbyEnemy(game, unit, civId);
    if (target) {
      game.tryAttack(unit, target.x, target.y);
      continue;
    }

    if (cities.length && game.rng.chance(0.3)) {
      const city = game.rng.pick(cities);
      moveToward(game, unit, city.x, city.y);
      continue;
    }

    if (enemies.length && aggression > 0.4) {
      const enemyCities = game.cities.filter((c) =>
        enemies.some((e) => e.id === c.civId)
      );
      if (enemyCities.length) {
        const ec = enemyCities.reduce((a, b) => {
          const da = Math.hypot(a.x - unit.x, a.y - unit.y);
          const db = Math.hypot(b.x - unit.x, b.y - unit.y);
          return da < db ? a : b;
        });
        const civ = game.civs[civId]!;
        const other = game.civs[ec.civId]!;
        if (!areAtWar(civ, other) && game.rng.chance(aggression * 0.2)) {
          game.log(declareWar(civ, other), 'diplomacy');
        }
        if (areAtWar(civ, other)) {
          moveToward(game, unit, ec.x, ec.y);
          continue;
        }
      }
    }

    const dx = game.rng.intRange(-2, 2);
    const dy = game.rng.intRange(-2, 2);
    moveToward(
      game,
      unit,
      Math.max(0, Math.min(game.map.width - 1, unit.x + dx)),
      Math.max(0, Math.min(game.map.height - 1, unit.y + dy))
    );
  }
}

function aiSettler(game: Game, unit: Unit, cities: City[]): void {
  const minDist = cities.length === 0 ? 0 : 3;
  const far = cities.every((c) => Math.hypot(c.x - unit.x, c.y - unit.y) >= minDist);
  const tile = game.map.tiles[unit.y]![unit.x]!;
  if (far && isLand(tile) && !game.cityAt(unit.x, unit.y)) {
    game.foundCity(unit);
    return;
  }
  if (cities.length) {
    const nearest = cities.reduce((a, b) => {
      const da = Math.hypot(a.x - unit.x, a.y - unit.y);
      const db = Math.hypot(b.x - unit.x, b.y - unit.y);
      return da < db ? a : b;
    });
    const tx = Math.max(
      1,
      Math.min(game.map.width - 2, unit.x + Math.sign(unit.x - nearest.x) * 2)
    );
    const ty = Math.max(
      1,
      Math.min(game.map.height - 2, unit.y + Math.sign(unit.y - nearest.y) * 2)
    );
    moveToward(game, unit, tx, ty);
  }
}

function findNearbyEnemy(game: Game, unit: Unit, civId: number): Unit | null {
  const civ = game.civs[civId]!;
  for (const other of game.units) {
    if (other.civId === civId) continue;
    if (!areAtWar(civ, game.civs[other.civId]!)) continue;
    if (Math.hypot(other.x - unit.x, other.y - unit.y) <= 1.5) return other;
  }
  return null;
}

function moveToward(game: Game, unit: Unit, gx: number, gy: number): void {
  const path = findPath(
    game.map.tiles,
    game.map.width,
    game.map.height,
    unit.x,
    unit.y,
    gx,
    gy,
    (t) => isLand(t) || !!game.cityAt(t.x, t.y)
  );
  if (!path.length) return;
  const step = path[0]!;
  const enemy = game.unitAt(step.x, step.y);
  if (enemy && enemy.civId !== unit.civId) {
    if (areAtWar(game.civs[unit.civId]!, game.civs[enemy.civId]!)) {
      game.tryAttack(unit, step.x, step.y);
    }
    return;
  }
  game.moveUnit(unit, step.x, step.y);
}

function manageDiplomacy(game: Game, civ: CivState, aggression: number): void {
  for (const other of game.civs) {
    if (other.id === civ.id || !other.alive) continue;
    if (!civ.met.includes(other.id)) {
      const myU = game.units.filter((u) => u.civId === civ.id);
      const theirU = game.units.filter((u) => u.civId === other.id);
      for (const a of myU) {
        for (const b of theirU) {
          if (Math.hypot(a.x - b.x, a.y - b.y) <= 2) {
            game.log(meet(civ, other), 'diplomacy');
          }
        }
      }
    }
    const myPower = game.units.filter((u) => u.civId === civ.id).length;
    const theirPower = game.units.filter((u) => u.civId === other.id).length;
    const action = aiDiploDecision(civ, other, myPower, theirPower, aggression);
    if (action === 'war') game.log(declareWar(civ, other), 'diplomacy');
    if (action === 'peace') game.log(makePeace(civ, other), 'diplomacy');
  }
}
