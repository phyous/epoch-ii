import type {
  City,
  CivState,
  GameConfig,
  GameLogEntry,
  Unit,
  VictoryInfo,
  Screen,
} from './types';
import {
  CIVS,
  CITY_NAMES,
  UNIT_TYPES,
  BUILDINGS,
} from './types';
import { RNG } from './rng';
import {
  createMap,
  findStartPositions,
  revealAround,
  clearVisibility,
  isLand,
  type GameMap,
} from './map';
import { findPath } from './pathfinding';
import { resolveCombat } from './combat';
import { advanceResearch, unlockedUnits, unlockedBuildings } from './tech';
import {
  calcCityYield,
  foodNeeded,
  updateHappiness,
} from './economy';
import { areAtWar, declareWar, makePeace, meet } from './diplomacy';
import { checkVictory, isPlayerDefeat } from './victory';
import { runAI } from './ai';
import { saveGame, loadGame } from './save';

export class Game {
  config: GameConfig;
  rng: RNG;
  map!: GameMap;
  civs: CivState[] = [];
  units: Unit[] = [];
  cities: City[] = [];
  turn = 1;
  year = -4000;
  logEntries: GameLogEntry[] = [];
  selectedUnitId: number | null = null;
  selectedCityId: number | null = null;
  nextUnitId = 1;
  nextCityId = 1;
  cityNameIdx: number[] = [0, 0, 0, 0];
  victory: VictoryInfo | null = null;
  screen: Screen = 'playing';
  cameraX = 0;
  cameraY = 0;
  zoom = 1;
  statusMessage = '';

  constructor(config: GameConfig) {
    this.config = config;
    this.rng = new RNG(config.seed);
    const civCount = 4;
    if (config.scenario === 'tiny') {
      this.initTinyScenario(civCount);
    } else {
      this.map = createMap(config.mapSize, this.rng, civCount);
      this.initCivs(civCount);
      this.placeStarts(civCount);
    }
    this.refreshVision();
    this.centerOnPlayer();
    this.log(`Year ${this.year}. ${CIVS[config.playerCivId]!.leader} rises.`, 'info');
  }

  private initTinyScenario(civCount: number): void {
    // Compact duel near endgame for e2e victory proof
    this.config.mapSize = 'tiny';
    this.map = createMap('tiny', this.rng, civCount);
    // Flatten center to grassland for fair fight
    for (let y = 4; y < 12; y++) {
      for (let x = 4; x < 16; x++) {
        const t = this.map.tiles[y]![x]!;
        if (t.terrain === 'ocean') t.terrain = 'grassland';
      }
    }
    this.initCivs(civCount);
    // Only player + one rival alive with advanced units
    for (let i = 0; i < civCount; i++) {
      if (i !== this.config.playerCivId && i !== (this.config.playerCivId + 1) % 4) {
        this.civs[i]!.alive = false;
      }
    }
    const p = this.config.playerCivId;
    const e = (p + 1) % 4;
    const civP = this.civs[p]!;
    const civE = this.civs[e]!;
    civP.techs = [
      'alphabet', 'pottery', 'bronze_working', 'archery', 'writing', 'iron_working',
      'gunpowder', 'metallurgy', 'rifling', 'automobile', 'electronics', 'space_flight',
      'industrialization', 'steam_power', 'railroad', 'combustion', 'physics', 'education',
      'university_tech', 'invention', 'masonry', 'ceremonial', 'horseback', 'currency',
      'mathematics', 'construction', 'engineering', 'feudalism', 'chivalry', 'military_tradition',
    ];
    civE.techs = [...civP.techs];
    civP.gold = 200;
    civE.gold = 100;
    civP.scienceRate = 7;
    civP.researching = null;

    // Capitals close
    const px = 6, py = 7;
    const ex = 12, ey = 8;
    this.spawnCity(p, px, py, 5);
    this.spawnCity(e, ex, ey, 3);
    const pc = this.cities.find((c) => c.civId === p)!;
    pc.buildings.push('palace', 'barracks', 'walls', 'library', 'granary');
    pc.production = 'tank';
    const ec = this.cities.find((c) => c.civId === e)!;
    ec.buildings.push('palace', 'walls');
    ec.production = 'warrior';

    // Player tanks adjacent to enemy capital for swift conquest
    this.spawnUnit(p, 'tank', ex - 1, ey);
    this.spawnUnit(p, 'tank', ex, ey - 1);
    this.spawnUnit(p, 'tank', ex - 1, ey - 1);
    this.spawnUnit(p, 'rifleman', px + 1, py);
    this.spawnUnit(e, 'warrior', ex, ey); // garrison

    declareWar(civP, civE);
    meet(civP, civE);
    this.year = 1800;
    this.turn = 200;
    this.zoom = 1.45;
    this.log('Tiny Duel scenario: crush the rival or finish the Epoch Spire!', 'info');
  }

  private initCivs(count: number): void {
    this.civs = [];
    for (let i = 0; i < count; i++) {
      this.civs.push({
        id: i,
        gold: 50,
        science: 0,
        scienceRate: 5,
        luxRate: 0,
        techs: [],
        researching: 'alphabet',
        researchProgress: 0,
        met: [i],
        atWar: [],
        alive: true,
        score: 0,
      });
    }
  }

  private placeStarts(count: number): void {
    const starts = findStartPositions(this.map, count, this.rng);
    for (let i = 0; i < count; i++) {
      const s = starts[i]!;
      this.spawnUnit(i, 'settler', s.x, s.y);
      this.spawnUnit(i, 'warrior', s.x, Math.max(0, s.y - 1));
    }
  }

  spawnUnit(civId: number, typeId: string, x: number, y: number): Unit {
    const ut = UNIT_TYPES.find((u) => u.id === typeId)!;
    const u: Unit = {
      id: this.nextUnitId++,
      typeId,
      civId,
      x,
      y,
      movesLeft: ut.moves,
      fortified: false,
      fortifyTurns: 0,
      hp: 10,
      maxHp: 10,
      orders: 'none',
    };
    this.units.push(u);
    return u;
  }

  spawnCity(civId: number, x: number, y: number, size = 1): City {
    const names = CITY_NAMES[civId]!;
    const idx = this.cityNameIdx[civId]!;
    this.cityNameIdx[civId] = idx + 1;
    const city: City = {
      id: this.nextCityId++,
      name: names[idx % names.length]!,
      civId,
      x,
      y,
      size,
      food: 0,
      shields: 0,
      production: 'warrior',
      buildings: idx === 0 ? ['palace'] : [],
      happy: 0,
      content: size,
      unhappy: 0,
      celebrating: false,
    };
    this.cities.push(city);
    const tile = this.map.tiles[y]![x]!;
    if (tile.terrain === 'ocean') tile.terrain = 'grassland';
    return city;
  }

  log(text: string, kind: GameLogEntry['kind'] = 'info'): void {
    this.logEntries.push({ turn: this.turn, text, kind });
    if (this.logEntries.length > 80) this.logEntries.shift();
    this.statusMessage = text;
  }

  get playerCiv(): CivState {
    return this.civs[this.config.playerCivId]!;
  }

  unitAt(x: number, y: number, civId?: number): Unit | undefined {
    return this.units.find(
      (u) => u.x === x && u.y === y && (civId === undefined || u.civId === civId)
    );
  }

  unitsAt(x: number, y: number): Unit[] {
    return this.units.filter((u) => u.x === x && u.y === y);
  }

  cityAt(x: number, y: number): City | undefined {
    return this.cities.find((c) => c.x === x && c.y === y);
  }

  selectedUnit(): Unit | null {
    return this.units.find((u) => u.id === this.selectedUnitId) ?? null;
  }

  selectedCity(): City | null {
    return this.cities.find((c) => c.id === this.selectedCityId) ?? null;
  }

  refreshVision(): void {
    for (const civ of this.civs) {
      clearVisibility(this.map, civ.id);
      for (const u of this.units.filter((x) => x.civId === civ.id)) {
        revealAround(this.map, civ.id, u.x, u.y, 2);
      }
      for (const c of this.cities.filter((x) => x.civId === civ.id)) {
        revealAround(this.map, civ.id, c.x, c.y, 2);
      }
    }
  }

  centerOnPlayer(): void {
    const u = this.units.find((x) => x.civId === this.config.playerCivId);
    const c = this.cities.find((x) => x.civId === this.config.playerCivId);
    const t = u ?? (c ? { x: c.x, y: c.y } : { x: 0, y: 0 });
    this.cameraX = t.x;
    this.cameraY = t.y;
  }

  selectTile(x: number, y: number): void {
    const pid = this.config.playerCivId;
    const tile = this.map.tiles[y]?.[x];
    if (!tile || !tile.explored[pid]) return;

    const myUnits = this.unitsAt(x, y).filter((u) => u.civId === pid);
    const city = this.cityAt(x, y);

    if (myUnits.length) {
      this.selectedUnitId = myUnits[0]!.id;
      this.selectedCityId = null;
      return;
    }
    if (city && city.civId === pid) {
      this.selectedCityId = city.id;
      this.selectedUnitId = null;
      this.screen = 'city';
      return;
    }
    // Move selected unit
    const unit = this.selectedUnit();
    if (unit && unit.civId === pid && unit.movesLeft > 0) {
      this.tryMoveOrAttack(unit, x, y);
    }
  }

  tryMoveOrAttack(unit: Unit, x: number, y: number): boolean {
    const enemy = this.unitsAt(x, y).find((u) => u.civId !== unit.civId);
    const enemyCity = this.cityAt(x, y);
    if (enemy || (enemyCity && enemyCity.civId !== unit.civId)) {
      return this.tryAttack(unit, x, y);
    }
    return this.moveUnitAlongPath(unit, x, y);
  }

  moveUnitAlongPath(unit: Unit, gx: number, gy: number): boolean {
    const path = findPath(
      this.map.tiles,
      this.map.width,
      this.map.height,
      unit.x,
      unit.y,
      gx,
      gy,
      (t) => {
        if (!isLand(t) && !this.cityAt(t.x, t.y)) return false;
        const occ = this.unitsAt(t.x, t.y).find((u) => u.civId !== unit.civId);
        return !occ;
      }
    );
    if (!path.length) {
      // adjacent attempt
      if (Math.max(Math.abs(gx - unit.x), Math.abs(gy - unit.y)) === 1) {
        return this.moveUnit(unit, gx, gy);
      }
      return false;
    }
    let moved = false;
    while (unit.movesLeft > 0 && path.length) {
      const step = path.shift()!;
      if (!this.moveUnit(unit, step.x, step.y)) break;
      moved = true;
    }
    return moved;
  }

  moveUnit(unit: Unit, x: number, y: number): boolean {
    if (unit.movesLeft <= 0) return false;
    if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) return false;
    const tile = this.map.tiles[y]![x]!;
    if (!isLand(tile) && !this.cityAt(x, y)) return false;
    const blocker = this.unitsAt(x, y).find((u) => u.civId !== unit.civId);
    if (blocker) return false;
    // same civ stacking ok
    const cost = tile.road || this.playerCiv.techs.includes('railroad') && tile.road
      ? 0.33
      : 1;
    unit.x = x;
    unit.y = y;
    unit.movesLeft = Math.max(0, unit.movesLeft - cost);
    unit.fortified = false;
    unit.fortifyTurns = 0;
    unit.orders = 'none';
    this.refreshVision();
    this.checkContacts(unit);
    return true;
  }

  tryAttack(unit: Unit, x: number, y: number): boolean {
    const ut = UNIT_TYPES.find((u) => u.id === unit.typeId)!;
    if (ut.attack <= 0) {
      this.log('This unit cannot attack.', 'info');
      return false;
    }
    if (unit.movesLeft <= 0) return false;
    if (Math.max(Math.abs(x - unit.x), Math.abs(y - unit.y)) > 1) {
      // move adjacent first
      return this.moveUnitAlongPath(unit, x, y);
    }

    const defenders = this.unitsAt(x, y).filter((u) => u.civId !== unit.civId);
    const city = this.cityAt(x, y);
    if (!defenders.length && city && city.civId !== unit.civId) {
      // Capture empty city
      this.captureCity(city, unit);
      unit.x = x;
      unit.y = y;
      unit.movesLeft = 0;
      return true;
    }
    if (!defenders.length) return false;

    const defCiv = this.civs[defenders[0]!.civId]!;
    if (!areAtWar(this.civs[unit.civId]!, defCiv)) {
      if (unit.civId === this.config.playerCivId) {
        declareWar(this.civs[unit.civId]!, defCiv);
        this.log(`War declared on ${CIVS[defCiv.id]!.name}!`, 'diplomacy');
      } else {
        return false;
      }
    }

    // Best defender
    defenders.sort((a, b) => {
      const da = UNIT_TYPES.find((u) => u.id === a.typeId)!.defense;
      const db = UNIT_TYPES.find((u) => u.id === b.typeId)!.defense;
      return db - da;
    });
    const defender = defenders[0]!;
    const tile = this.map.tiles[y]![x]!;
    const result = resolveCombat(unit, defender, tile, city?.civId === defender.civId ? city : undefined, this.rng);
    this.log(result.log, 'combat');
    unit.movesLeft = 0;

    if (result.defenderDied) {
      this.units = this.units.filter((u) => u.id !== defender.id);
      if (!this.unitsAt(x, y).some((u) => u.civId === defender.civId)) {
        if (city && city.civId === defender.civId) {
          this.captureCity(city, unit);
        }
        unit.x = x;
        unit.y = y;
      }
    }
    if (result.attackerDied) {
      this.units = this.units.filter((u) => u.id !== unit.id);
      if (this.selectedUnitId === unit.id) this.selectedUnitId = null;
    }
    this.refreshVision();
    this.checkAlive();
    return true;
  }

  captureCity(city: City, by: Unit): void {
    const oldCiv = city.civId;
    city.civId = by.civId;
    city.production = 'warrior';
    city.shields = 0;
    this.log(`${city.name} captured by ${CIVS[by.civId]!.name}!`, 'combat');
    // Remove remnant units of eliminated civ without cities/settlers
    if (
      !this.cities.some((c) => c.civId === oldCiv) &&
      !this.units.some((u) => u.civId === oldCiv && u.typeId === 'settler')
    ) {
      this.civs[oldCiv]!.alive = false;
      this.units = this.units.filter((u) => u.civId !== oldCiv);
      this.log(`${CIVS[oldCiv]!.name} eliminated!`, 'victory');
    }
    this.evaluateVictory();
  }

  evaluateVictory(): void {
    if (this.victory) return;
    const v = checkVictory(
      this.civs,
      this.cities,
      this.units,
      this.config.playerCivId
    );
    if (v) {
      this.victory = v;
      this.screen = isPlayerDefeat(v, this.config.playerCivId) ? 'defeat' : 'victory';
      this.log(v.message, 'victory');
    }
  }

  foundCity(unit: Unit): boolean {
    const ut = UNIT_TYPES.find((u) => u.id === unit.typeId);
    if (!ut?.settler) return false;
    if (this.cityAt(unit.x, unit.y)) return false;
    if (!isLand(this.map.tiles[unit.y]![unit.x]!)) return false;
    const city = this.spawnCity(unit.civId, unit.x, unit.y);
    this.units = this.units.filter((u) => u.id !== unit.id);
    if (this.selectedUnitId === unit.id) {
      this.selectedUnitId = null;
      this.selectedCityId = city.id;
    }
    this.log(`${city.name} founded!`, 'city');
    this.refreshVision();
    return true;
  }

  fortifyUnit(unit: Unit): void {
    unit.fortified = true;
    unit.orders = 'fortify';
    unit.movesLeft = 0;
    unit.fortifyTurns = Math.min(2, unit.fortifyTurns + 1);
    this.log(`${UNIT_TYPES.find((u) => u.id === unit.typeId)!.name} fortified.`, 'info');
  }

  improveTile(unit: Unit, kind: 'irrigation' | 'mine' | 'road'): boolean {
    const ut = UNIT_TYPES.find((u) => u.id === unit.typeId);
    if (!ut?.settler) return false;
    const tile = this.map.tiles[unit.y]![unit.x]!;
    if (kind === 'road') {
      tile.road = true;
      this.log('Road built.', 'info');
    } else {
      tile.improvement = kind;
      this.log(`${kind} built.`, 'info');
    }
    unit.movesLeft = 0;
    return true;
  }

  checkContacts(unit: Unit): void {
    const civ = this.civs[unit.civId]!;
    for (const other of this.units) {
      if (other.civId === unit.civId) continue;
      if (Math.hypot(other.x - unit.x, other.y - unit.y) <= 1.5) {
        const oc = this.civs[other.civId]!;
        if (!civ.met.includes(oc.id)) {
          this.log(meet(civ, oc), 'diplomacy');
        }
      }
    }
  }

  checkAlive(): void {
    for (const civ of this.civs) {
      if (!civ.alive) continue;
      const hasCity = this.cities.some((c) => c.civId === civ.id);
      const hasSettler = this.units.some(
        (u) => u.civId === civ.id && u.typeId === 'settler'
      );
      if (!hasCity && !hasSettler) {
        civ.alive = false;
        this.log(`${CIVS[civ.id]!.name} has fallen.`, 'victory');
        this.units = this.units.filter((u) => u.civId !== civ.id);
      }
    }
  }

  endTurn(): void {
    if (this.victory) return;
    // Fortify turns
    for (const u of this.units) {
      if (u.fortified) u.fortifyTurns = Math.min(2, u.fortifyTurns + 1);
    }

    // City production & growth for all
    for (const city of [...this.cities]) {
      this.processCity(city);
    }

    // Research
    for (const civ of this.civs) {
      if (!civ.alive) continue;
      let beakers = 0;
      let gold = 0;
      for (const city of this.cities.filter((c) => c.civId === civ.id)) {
        const cap = this.cities.find(
          (c) => c.civId === civ.id && c.buildings.includes('palace')
        );
        const dist = cap
          ? Math.hypot(cap.x - city.x, cap.y - city.y)
          : 5;
        const yld = calcCityYield(city, this.map, civ, dist);
        beakers += yld.science;
        gold += yld.gold;
        updateHappiness(
          city,
          civ.luxRate,
          this.cities.some(
            (c) => c.civId === civ.id && c.buildings.includes('oracle')
          )
        );
      }
      civ.gold += gold;
      const done = advanceResearch(civ, beakers);
      if (done) {
        const name = done.replace(/_/g, ' ');
        this.log(
          `${CIVS[civ.id]!.name} discovered ${name}!`,
          'tech'
        );
      }
    }

    // AI turns
    for (const civ of this.civs) {
      if (civ.id === this.config.playerCivId || !civ.alive) continue;
      // Reset AI moves then run
      for (const u of this.units.filter((x) => x.civId === civ.id)) {
        const ut = UNIT_TYPES.find((t) => t.id === u.typeId)!;
        u.movesLeft = ut.moves;
      }
      runAI(this, civ.id);
    }

    // Reset player moves
    for (const u of this.units.filter(
      (x) => x.civId === this.config.playerCivId
    )) {
      const ut = UNIT_TYPES.find((t) => t.id === u.typeId)!;
      u.movesLeft = ut.moves;
    }

    this.turn++;
    this.year += this.year < 0 ? 20 : this.year < 1000 ? 10 : 5;
    this.refreshVision();
    this.checkAlive();

    const v = checkVictory(
      this.civs,
      this.cities,
      this.units,
      this.config.playerCivId
    );
    if (v) {
      this.victory = v;
      this.screen = isPlayerDefeat(v, this.config.playerCivId)
        ? 'defeat'
        : 'victory';
      this.log(v.message, 'victory');
    }

    // Auto-select next unit with moves
    const next = this.units.find(
      (u) =>
        u.civId === this.config.playerCivId &&
        u.movesLeft > 0 &&
        !u.fortified
    );
    this.selectedUnitId = next?.id ?? null;
  }

  processCity(city: City): void {
    const civ = this.civs[city.civId];
    if (!civ || !civ.alive) return;
    const cap = this.cities.find(
      (c) => c.civId === city.civId && c.buildings.includes('palace')
    );
    const dist = cap ? Math.hypot(cap.x - city.x, cap.y - city.y) : 0;
    const yld = calcCityYield(city, this.map, civ, dist);

    city.food += yld.food;
    const needed = foodNeeded(city);
    if (city.food >= needed) {
      city.food -= needed;
      city.size += 1;
      this.log(`${city.name} grew to size ${city.size}.`, 'city');
    } else if (city.food < 0 && city.size > 1) {
      city.food = 0;
      city.size -= 1;
    }

    if (city.production) {
      city.shields += Math.max(0, yld.shields);
      const cost = this.prodCost(city.production);
      if (city.shields >= cost) {
        city.shields -= cost;
        this.completeProduction(city);
      }
    }
  }

  prodCost(id: string): number {
    const u = UNIT_TYPES.find((x) => x.id === id);
    if (u) return u.cost;
    const b = BUILDINGS.find((x) => x.id === id);
    return b?.cost ?? 40;
  }

  completeProduction(city: City): void {
    const id = city.production!;
    const ut = UNIT_TYPES.find((x) => x.id === id);
    if (ut) {
      this.spawnUnit(city.civId, id, city.x, city.y);
      this.log(`${city.name} built ${ut.name}.`, 'city');
    } else {
      const b = BUILDINGS.find((x) => x.id === id);
      if (b && !city.buildings.includes(id)) {
        city.buildings.push(id);
        this.log(`${city.name} built ${b.name}.`, 'city');
        if (id === 'apollo') {
          this.victory = {
            type: 'science',
            winnerCivId: city.civId,
            message: `${CIVS[city.civId]!.name} completed the Epoch Spire — Science Victory!`,
          };
          this.screen =
            city.civId === this.config.playerCivId ? 'victory' : 'defeat';
        }
      }
    }
    // Pick next
    const civ = this.civs[city.civId]!;
    const units = unlockedUnits(civ);
    city.production = units.includes('warrior') ? 'warrior' : units[0] ?? null;
  }

  setProduction(cityId: number, prod: string): void {
    const city = this.cities.find((c) => c.id === cityId);
    if (!city || city.civId !== this.config.playerCivId) return;
    city.production = prod;
  }

  playerDiplo(targetId: number, action: 'war' | 'peace'): void {
    const a = this.playerCiv;
    const b = this.civs[targetId];
    if (!b || !a.met.includes(targetId)) return;
    if (action === 'war') this.log(declareWar(a, b), 'diplomacy');
    else this.log(makePeace(a, b), 'diplomacy');
  }

  serialize(): unknown {
    return {
      config: this.config,
      turn: this.turn,
      year: this.year,
      civs: this.civs,
      units: this.units,
      cities: this.cities,
      nextUnitId: this.nextUnitId,
      nextCityId: this.nextCityId,
      cityNameIdx: this.cityNameIdx,
      map: {
        width: this.map.width,
        height: this.map.height,
        tiles: this.map.tiles,
      },
      logEntries: this.logEntries.slice(-40),
      victory: this.victory,
    };
  }

  save(): void {
    saveGame(this.serialize());
    this.log('Game saved.', 'info');
  }

  static tryLoad(): Game | null {
    type SaveData = {
      config: GameConfig;
      turn: number;
      year: number;
      civs: CivState[];
      units: Unit[];
      cities: City[];
      nextUnitId: number;
      nextCityId: number;
      cityNameIdx: number[];
      map: GameMap;
      logEntries: GameLogEntry[];
      victory: VictoryInfo | null;
    };
    const data = loadGame<SaveData>();
    if (!data || !data.config) return null;
    const g = Object.create(Game.prototype) as Game;
    Object.assign(g, data);
    g.rng = new RNG(data.config.seed + data.turn);
    g.selectedUnitId = null;
    g.selectedCityId = null;
    g.cameraX = 0;
    g.cameraY = 0;
    g.zoom = 1;
    g.statusMessage = 'Game loaded.';
    g.screen = data.victory
      ? data.victory.winnerCivId === data.config.playerCivId
        ? 'victory'
        : 'defeat'
      : 'playing';
    g.centerOnPlayer();
    return g;
  }
}

// ensure MAP_DIMS referenced for tree-shaking edge cases
