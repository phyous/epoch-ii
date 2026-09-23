import type { City, CivState, Unit } from './types';
import { UNIT_TYPES, BARBARIAN_CIV_ID } from './types';
import type { Game } from './game';
import { findPath } from './pathfinding';
import { isLand, isCoastal, isOcean } from './map';
import { unlockedUnits, unlockedBuildings, availableTechs, ensureResearching } from './tech';
import {
  areAtWar,
  declareWar,
  makePeace,
  makeCeasefire,
  formAlliance,
  aiDiploDecision,
  meet,
} from './diplomacy';
import { startRevolution, availableGovernments } from './government';
import { setLuxRate, setScienceRate } from './economy';
import { autoPickResearchTowardMilitary } from './espionage';

export function runAI(game: Game, civId: number): void {
  if (civId === game.config.playerCivId) return;
  const civ = game.civs[civId];
  if (!civ || !civ.alive || civ.isBarbarian) return;

  const aggression =
    game.config.difficulty === 'chieftain'
      ? 0.3
      : game.config.difficulty === 'warlord'
        ? 0.5
        : game.config.difficulty === 'prince'
          ? 0.7
          : 0.9;

  manageGovernment(civ);
  manageResearch(game, civ);
  manageCities(game, civId);
  manageUnits(game, civId, aggression);
  manageDiplomacy(game, civ, aggression);
}

function manageGovernment(civ: CivState): void {
  if (civ.anarchyTurns > 0) return;
  const avail = availableGovernments(civ);
  // Prefer better govs when unlocked
  const prefer = ['commonwealth', 'collective', 'senate', 'monarchy', 'creed', 'autocracy'];
  for (const id of prefer) {
    const g = avail.find((x) => x.id === id);
    if (g && g.id !== civ.government && civ.techs.length > 8) {
      if (Math.random() < 0.04) startRevolution(civ, g.id);
      break;
    }
  }
}

function manageResearch(game: Game, civ: CivState): void {
  const atWar = civ.atWar.some((id) => id !== BARBARIAN_CIV_ID && game.civs[id]?.alive);
  const cities = game.cities.filter((c) => c.civId === civ.id);
  const restless = cities.filter((c) => c.unhappy >= c.happy && c.size > 2).length;

  if (atWar) {
    autoPickResearchTowardMilitary(civ);
    setScienceRate(civ, 5);
  } else {
    if (!civ.researching || civ.techs.includes(civ.researching)) {
      const avail = availableTechs(civ);
      const prefer = [
        'bronze_working',
        'map_making',
        'warrior_code',
        'iron_working',
        'writing',
        'alphabet',
        'gunpowder',
        'flight',
        'industrialization',
      ];
      const pick = avail.find((t) => prefer.includes(t.id)) ?? avail[0];
      civ.researching = pick?.id ?? null;
    }
    setScienceRate(civ, 6);
  }

  // Belt-and-suspenders: if still unset after prefer-list, silent-pick for AI
  ensureResearching(civ, { autoPick: true });

  // Clamp lux under unrest: divert trade to luxuries when cities are restless
  if (restless > 0) {
    const lux = Math.min(4, 2 + restless);
    setLuxRate(civ, lux);
  } else if (civ.luxRate > 2) {
    setLuxRate(civ, 1);
  } else if (civ.luxRate === undefined) {
    setLuxRate(civ, 0);
  }
}

function manageCities(game: Game, civId: number): void {
  const cities = game.cities.filter((c) => c.civId === civId);
  const civ = game.civs[civId]!;
  const units = unlockedUnits(civ);
  const buildings = unlockedBuildings(civ);
  const atWar = civ.atWar.some((id) => id !== BARBARIAN_CIV_ID && game.civs[id]?.alive);
  const era =
    civ.techs.includes('industrialization')
      ? 'ind'
      : civ.techs.includes('gunpowder')
        ? 'gun'
        : civ.techs.includes('map_making')
          ? 'nav'
          : 'anc';

  for (const city of cities) {
    // Always re-evaluate production for smarter AI
    const myUnits = game.units.filter((u) => u.civId === civId);
    const settlers = myUnits.filter((u) => u.typeId === 'settler').length;
    const military = myUnits.filter((u) => {
      const t = UNIT_TYPES.find((x) => x.id === u.typeId);
      return t && (t.role === 'military' || t.role === 'naval' || t.role === 'air');
    }).length;
    const coastal = isCoastal(game.map, city.x, city.y);
    const ships = myUnits.filter(
      (u) => UNIT_TYPES.find((t) => t.id === u.typeId)?.domain === 'sea'
    ).length;

    if (
      cities.length < (era === 'anc' ? 3 : 5) &&
      settlers === 0 &&
      units.includes('settler') &&
      city.size >= 2 &&
      !atWar
    ) {
      city.production = 'settler';
    } else if (atWar && military < cities.length * 3) {
      city.production = pickBestMilitary(units, coastal) ?? 'warrior';
    } else if (coastal && era !== 'anc' && ships < Math.ceil(cities.length / 2)) {
      const ship =
        units.includes('battleship')
          ? 'battleship'
          : units.includes('frigate')
            ? 'frigate'
            : units.includes('caravel')
              ? 'caravel'
              : units.includes('trireme')
                ? 'trireme'
                : null;
      city.production = ship ?? pickBestMilitary(units, coastal) ?? 'warrior';
    } else if (military < cities.length * 2) {
      city.production = pickBestMilitary(units, coastal) ?? 'warrior';
    } else if (!city.buildings.includes('granary') && buildings.includes('granary')) {
      city.production = 'granary';
    } else if (!city.buildings.includes('barracks') && buildings.includes('barracks')) {
      city.production = 'barracks';
    } else if (!city.buildings.includes('temple') && buildings.includes('temple')) {
      city.production = 'temple';
    } else if (!city.buildings.includes('library') && buildings.includes('library')) {
      city.production = 'library';
    } else if (
      coastal &&
      !city.buildings.includes('port') &&
      buildings.includes('port')
    ) {
      city.production = 'port';
    } else if (!city.buildings.includes('factory') && buildings.includes('factory')) {
      city.production = 'factory';
    } else if (game.aiSpecialProduction(city)) {
      // Content hook: wonders + space race (Epoch Spire, then spaceship parts).
      city.production = game.aiSpecialProduction(city);
    } else {
      city.production = pickBestMilitary(units, coastal) ?? 'warrior';
    }
  }
}

function pickBestMilitary(unitIds: string[], coastal = true): string | null {
  // INLAND-CITY-NAVAL-PRODUCTION: inland AI cities must not queue sea units.
  const military = UNIT_TYPES.filter(
    (u) =>
      unitIds.includes(u.id) &&
      (u.role === 'military' || u.role === 'naval' || u.role === 'air') &&
      u.attack > 0 &&
      !u.missile &&
      (coastal || u.domain !== 'sea')
  );
  if (!military.length) return null;
  military.sort((a, b) => b.attack + b.defense - (a.attack + a.defense));
  return military[0]!.id;
}

function manageUnits(game: Game, civId: number, aggression: number): void {
  const units = game.units.filter(
    (u) => u.civId === civId && u.movesLeft > 0 && u.embarkedOn === null
  );
  const cities = game.cities.filter((c) => c.civId === civId);
  const enemies = game.civs.filter(
    (c) =>
      c.id !== civId &&
      c.alive &&
      !c.isBarbarian &&
      (areAtWar(game.civs[civId]!, c) || aggression > 0.65)
  );

  for (const unit of units) {
    if (unit.movesLeft <= 0) continue;
    const ut = UNIT_TYPES.find((u) => u.id === unit.typeId)!;

    // CITY-ENEMY-STACK-NO-CAPTURE: units already stacked on an empty foreign
    // city (legacy bug state) must claim it before wandering elsewhere — but only at war.
    if (ut.domain === 'land' && ut.attack > 0 && !ut.spy) {
      const here = game.cityAt(unit.x, unit.y);
      if (here && here.civId !== civId) {
        const garrison = game.unitsAt(unit.x, unit.y).filter((u) => u.civId === here.civId);
        if (!garrison.length && game.authorizeCityCapture(here, unit)) {
          game.captureCity(here, unit);
          unit.movesLeft = 0;
          continue;
        }
      }
    }

    if (ut.settler) {
      aiSettler(game, unit, cities);
      continue;
    }

    // Naval exploration / invasion
    if (ut.domain === 'sea') {
      aiNaval(game, unit, civId, enemies);
      continue;
    }

    const target = findNearbyEnemy(game, unit, civId);
    if (target) {
      game.tryAttack(unit, target.x, target.y);
      continue;
    }

    // Keep at least one military garrison in each undefended city (stops disorder→barb flips).
    if (ut.domain === 'land' && ut.attack > 0 && !ut.settler && cities.length) {
      const undefended = cities.filter(
        (c) =>
          !game
            .unitsAt(c.x, c.y)
            .some(
              (u) =>
                u.civId === civId &&
                UNIT_TYPES.find((t) => t.id === u.typeId)?.role === 'military'
            )
      );
      if (undefended.length) {
        const home = undefended
          .map((c) => ({ c, dist: Math.hypot(c.x - unit.x, c.y - unit.y) }))
          .sort((a, b) => a.dist - b.dist)[0]!.c;
        if (unit.x === home.x && unit.y === home.y) {
          game.fortifyUnit(unit);
        } else {
          moveToward(game, unit, home.x, home.y);
        }
        continue;
      }
    }

    // Target weakest enemy city
    if (enemies.length && aggression > 0.35) {
      const enemyCities = game.cities.filter((c) =>
        enemies.some((e) => e.id === c.civId)
      );
      if (enemyCities.length) {
        const ec = enemyCities
          .map((c) => ({
            c,
            garrison: game.unitsAt(c.x, c.y).filter((u) => u.civId === c.civId).length,
            dist: Math.hypot(c.x - unit.x, c.y - unit.y),
          }))
          .sort((a, b) => a.garrison - b.garrison || a.dist - b.dist)[0]!.c;
        const civ = game.civs[civId]!;
        const other = game.civs[ec.civId]!;
        // Do not surprise-war unmet civs from across the map (early capital sweeps).
        if (
          !areAtWar(civ, other) &&
          civ.met.includes(other.id) &&
          game.rng.chance(aggression * 0.15)
        ) {
          game.log(declareWar(civ, other), 'diplomacy');
        }
        if (areAtWar(civ, other)) {
          moveToward(game, unit, ec.x, ec.y);
          continue;
        }
      }
    }

    if (cities.length && game.rng.chance(0.25)) {
      const city = game.rng.pick(cities);
      moveToward(game, unit, city.x, city.y);
      continue;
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

function aiNaval(game: Game, unit: Unit, civId: number, enemies: CivState[]): void {
  const enemy = game.unitsAt(unit.x, unit.y).find((u) => u.civId !== civId);
  // Seek sea combat
  for (const other of game.units) {
    if (other.civId === civId) continue;
    const ot = UNIT_TYPES.find((t) => t.id === other.typeId)!;
    if (ot.domain !== 'sea' && ot.domain !== 'land') continue;
    if (Math.hypot(other.x - unit.x, other.y - unit.y) <= 1.5) {
      if (areAtWar(game.civs[civId]!, game.civs[other.civId]!)) {
        game.tryAttack(unit, other.x, other.y);
        return;
      }
    }
  }
  void enemy;
  // Drop cargo on enemy coast
  if (unit.cargo.length && enemies.length) {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const lx = unit.x + dx;
      const ly = unit.y + dy;
      const t = game.map.tiles[ly]?.[lx];
      if (t && isLand(t)) {
        game.disembark(unit, lx, ly);
        return;
      }
    }
  }
  const targetCities = game.cities.filter((c) => enemies.some((e) => e.id === c.civId));
  if (targetCities.length) {
    const ec = targetCities.reduce((a, b) => {
      const da = Math.hypot(a.x - unit.x, a.y - unit.y);
      const db = Math.hypot(b.x - unit.x, b.y - unit.y);
      return da < db ? a : b;
    });
    // Move toward coastal adjacent
    moveTowardSea(game, unit, ec.x, ec.y);
    return;
  }
  moveTowardSea(
    game,
    unit,
    Math.max(0, Math.min(game.map.width - 1, unit.x + game.rng.intRange(-3, 3))),
    Math.max(0, Math.min(game.map.height - 1, unit.y + game.rng.intRange(-3, 3)))
  );
}

function aiSettler(game: Game, unit: Unit, cities: City[]): void {
  // Prefer canFoundCity (Chebyshev < 2 spacing) over Euclidean hypot so AI
  // cannot plant on a diagonal-adjacent tile either.
  const tile = game.map.tiles[unit.y]![unit.x]!;
  const minDist = cities.length === 0 ? 0 : 3;
  const far = cities.every((c) => Math.hypot(c.x - unit.x, c.y - unit.y) >= minDist);
  if (far && isLand(tile) && game.canFoundCity(unit)) {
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
    if (other.civId === civId || other.embarkedOn) continue;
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
  // CITY-ENEMY-STACK-NO-CAPTURE: empty enemy cities must go through tryAttack
  // (barbarians already do this). Peaceful moveUnit onto a foreign city left
  // stacks occupying the tile without changing ownership.
  const enemy = game.unitsAt(step.x, step.y).find((u) => u.civId !== unit.civId);
  const city = game.cityAt(step.x, step.y);
  if (enemy || (city && city.civId !== unit.civId)) {
    // Defenders and empty foreign cities both require war (tryAttack enforces).
    if (enemy && !areAtWar(game.civs[unit.civId]!, game.civs[enemy.civId]!)) {
      return;
    }
    if (city && city.civId !== unit.civId && !enemy) {
      if (!areAtWar(game.civs[unit.civId]!, game.civs[city.civId]!)) return;
    }
    game.tryAttack(unit, step.x, step.y);
    return;
  }
  game.moveUnit(unit, step.x, step.y);
}

function moveTowardSea(game: Game, unit: Unit, gx: number, gy: number): void {
  const path = findPath(
    game.map.tiles,
    game.map.width,
    game.map.height,
    unit.x,
    unit.y,
    gx,
    gy,
    (t) => {
      if (isOcean(t)) return true;
      const city = game.cityAt(t.x, t.y);
      return !!city && isCoastal(game.map, city.x, city.y);
    }
  );
  if (!path.length) return;
  const step = path[0]!;
  game.moveUnit(unit, step.x, step.y);
}

function manageDiplomacy(game: Game, civ: CivState, aggression: number): void {
  for (const other of game.civs) {
    if (other.id === civ.id || !other.alive || other.isBarbarian) continue;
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
    const otherIsHuman = other.id === game.config.playerCivId;
    const action = aiDiploDecision(
      civ,
      other,
      myPower,
      theirPower,
      aggression,
      otherIsHuman
    );
    if (action === 'war') {
      game.log(declareWar(civ, other), 'diplomacy');
      if (otherIsHuman) game.notifyDiplomacyAudio('war');
    }
    if (action === 'peace') game.log(makePeace(civ, other), 'diplomacy');
    if (action === 'ceasefire') game.log(makeCeasefire(civ, other), 'diplomacy');
    if (action === 'alliance') game.log(formAlliance(civ, other), 'diplomacy');
  }
}
