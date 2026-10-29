import { defaultPresentation, ensurePresentation, civEra, type PresentationState } from './presentation';
import { formatYear } from './year';
import type {
  City,
  WorkedOffset,
  TileBorrow,
  Tile,
  CivState,
  GameConfig,
  GameLogEntry,
  EnginePrompt,
  LogAt,
  Unit,
  VictoryInfo,
  FinalScore,
  SpaceModuleKind,
  Milestone,
  Screen,
  GovernmentId,
  VeteranLevel,
  CasualtyRecord,
} from './types';
import {
  CIVS,
  applyTribeNames,
  CITY_NAMES,
  OVERFLOW_CITY_NAMES,
  UNIT_TYPES,
  BUILDINGS,
  BARBARIAN_CIV_ID,
  MIN_OPPONENTS,
  PLAYABLE_CIVS,
  maxOpponents,
  VETERAN_LABELS,
  TERRAIN_YIELD,
  TERRAFORM,
  TERRAIN_NAMES,
  TECHS,
  activeSpecial,
  type Terrain,
  type UnitType,
  type TerrainJob,
} from './types';
import {
  civHasWonder,
  wonderCity,
  wonderObsoleteFor,
  isWonderId,
  continentId,
} from './wonders';
import {
  ensureSpace,
  spaceshipReport,
  nextSpacePart,
  aiShouldLaunch,
  addPartTo,
  emptySpaceship,
  spacePartRoom,
  MODULE_LABEL,
  SPACE_PART_IDS,
  type SpaceshipReport,
} from './space';
import { RNG } from './rng';
import {
  createMap,
  findStartPositions,
  revealAround,
  clearVisibility,
  isLand,
  isOcean,
  isCoastal,
  computeRiverMasks,
  resolveWorld,
  type GameMap,
} from './map';
import { findPath, landStepCost } from './pathfinding';
import { tileAt, wrapX, cheb, dist, dist2, inMap, dxw, wrapCamX } from './geo';
import {
  resolveCombat,
  resolveBombard,
  pickDefender,
  attackWinChance,
  unitTypeHp,
  registerCombatRules,
  type CombatResult,
  type CombatFeedbackData,
  consumedOnAttack,
  promotedClause,
} from './combat';
import { advanceResearch, advanceResearchGoal, availableTechs, ensureResearching, unlockedUnits, unlockedBuildings, canProduce, getTech, researchCostFor, canResearch, techPathTo, mapResearchScale, estimateResearchTurns } from './tech';
import {
  techOpenOcean,
  triremeLossRisk,
  techExtraMoves,
  techAttackBonus,
  techDefenseBonus,
  FUTURE_TECH_SCORE,
} from './techBonuses';
import {
  calcCityYield,
  foodNeeded,
  updateHappiness,
  isInDisorder,
  canGrow,
  arrangeCity,
  arrangeOnGrowth,
  type ArrangementMood,
  onCityShrinkAssign,
  tileWorkBlock,
  ensureWorkedTiles,
  hydrateCity,
  coerceArrayProp,
  asArray,
  normalizedRates,
  clampRatesToGovernment,
  setFoodRow,
  FOOD_ROW,
  cityBuildingMaintenance,
  civBuildingMaintenance,
  canSellBuilding,
  sellBuildingRefund,
  foodKeptOnGrowth,
  isWorkableOffset,
  settleWorkedTiles,
  registerCityRules,
  defaultHappinessContext,
  hooverPowers,
  cityTileTrade,
  buildingCalm,
  growthBlocker,
  PLANT_IDS,
  starveTurnsLeft,
  type BlockedTiles,
  type CityYield,
  type HappinessContext,
  type HappinessStep,
} from './economy';
import {
  areAtWar,
  areAllied,
  declareWar,
  makePeace,
  makeCeasefire,
  formAlliance,
  giftGold,
  meet,
  tickCeasefires,
  adjustAttitude,
  noteCityGain,
  markVendetta,
  adjustReputation,
  ensureDiplo,
  relationLabel,
  createDiploState,
  hydrateDiploState,
  hydrateDiploEvents,
  diplomacyTick,
  attitudeBreakdown,
  rollPersonalities,
  playerSneakAttack,
  recordWarDeclaration,
  playerDeclareWarCheck,
  grantTech,
  proposeDeal,
  type DiploState,
  type DiploEvent,
  type Proposal,
} from './diplomacy';
import {
  checkVictory,
  isPlayerDefeat,
  eliminatedResult,
  computeCivScore,
  scoreVictory,
  scoreBreakdown,
  conquestBonus,
  civilizationRating,
  rulerTitle,
  isInGameCiv,
  registerScoreHost,
  type ScoreContext,
  type ScoreBreakdown,
} from './victory';
import { runAI, autoWorkUnit, siteScore } from './ai';
import { importWorld, premadeError } from './premade';
import { saveGame, loadGame, writeSlot, nextAutoSlot, scenarioAutoKey, markUnsaved, type SaveMetaInput, type WriteResult } from './save';
import {
  startRevolution,
  tickAnarchy,
  getGovernment,
  activeGovernment,
  freeUnitsPerCity,
  availableGovernments,
  maxRate as govMaxRate,
  registerCivWonderHook,
  celebrationName,
  setFemaleDefault,
} from './government';
import {
  performSpyAction,
  inciteCost,
  subvertCost,
  bribeCost,
  registerSpyRules,
  spyActionsAvailable,
  stealableTechs,
  type SpyAction,
  type SpyOptions,
  type InvestigateReport,
} from './espionage';
import {
  tickPollutionForCiv,
  tickGlobalWarming,
  cleanPollution,
  countGlobalPollution,
  countCivPollution,
  type WarmingState,
  type WarmingReport,
  landAssets,
  type LandAssets,
} from './pollution';
import {
  establishRoute,
  pruneBrokenRoutes,
  planRoute,
  dropRoutesTo,
  routeTradeValue,
  tradeDistance,
  cargoFor,
  demandMultiplier,
  commodityName,
} from './trade';
import { ensureBarbarianCiv, spawnBarbarians, runBarbarians, raidersNear } from './barbarians';
import { detonate, sdiGuard, nukeVictim, manhattanBuilt, tickNuclearWinter, checkMeltdowns, aiNuclearStrike } from './nukes';
import { placeHuts, enterHut } from './huts';
import { applyRuleOverrides, endYearOf, maxTurnsOf, timeLimitOn, yearStepOf, researchMultOf } from './editors';
import { difficultyProfile, DIFFICULTY_PROFILES, calendarStep, CALENDARS, DEFAULT_CALENDAR_TURNS, gameLengthTurns } from './difficulty';
import {
  sfxEndTurn,
  sfxCombat,
  sfxCity,
  sfxCityFounded,
  sfxCityGrowth,
  sfxBuildingComplete,
  sfxUnitBuilt,
  setMusicEra,
  sfxTech,
  sfxUnitSelect,
  sfxUnitMove,
  stingerWonder,
  stingerWarDeclared,
  stingerVictory,
  stingerDefeat,
  syncEraMusic,
  playEraBed,
} from './sound';
import { plural, nounFor, aOrAn, wasWere, hasHave, unitPlural, unitCount, oneOf } from './plural';


const JOB_LABEL: Record<TerrainJob, string> = {
  road: 'a road',
  rail: 'a railroad',
  irrigation: 'irrigation',
  mine: 'mining',
  farmland: 'farmland',
  fortress: 'a fortress',
  clean: 'cleaning pollution',
  transform: 'transforming terrain',
  airbase: 'an airbase',
};

/** Civ II barbarian attack multiplier by difficulty (Chieftain ×0.25 … King ×1). */
export const BARBARIAN_ATTACK: Record<string, number> = {
  chieftain: 0.25,
  warlord: 0.5,
  prince: 0.75,
  king: 1,
};

/** Civ II production categories for the switch penalty. */
export function prodCategory(id: string): 'unit' | 'improvement' | 'wonder' {
  if (UNIT_TYPES.some((u) => u.id === id)) return 'unit';
  return BUILDINGS.find((b) => b.id === id)?.wonder ? 'wonder' : 'improvement';
}

/** Opening advances every civ knows with Accelerated Startup (GEN-14). */
export const ACCELERATED_TECHS = ['alphabet', 'bronze_working', 'ceremonial_burial', 'pottery'];

/** Content citizens per city before empire-size penalties, by player difficulty (AI uses 4). */
const CONTENT_BASE: Record<string, number> = Object.fromEntries(
  Object.entries(DIFFICULTY_PROFILES).map(([k, v]) => [k, v.contentBase])
);

/** Sea units and coastal buildings (Port Facility) need isCoastal — same gate as city label. */
export function productionRequiresCoast(prodId: string): boolean {
  const ut = UNIT_TYPES.find((u) => u.id === prodId);
  if (ut?.domain === 'sea') return true;
  return !!BUILDINGS.find((b) => b.id === prodId)?.requiresCoast;
}

/**
 * Save format: per-civ fog flags are stored as bitmasks (`vb` / `eb`) and tile x/y
 * are implied by position. The boolean arrays made up ~90% of a save (1.4 MB of
 * JSON on a large map, ~150 ms to compress every autosave).
 */
function packTiles(tiles: Tile[][]): unknown[][] {
  const bits = (a: boolean[]) => {
    let m = 0;
    for (let i = 0; i < a.length && i < 31; i++) if (a[i]) m |= 1 << i;
    return m;
  };
  const wide = CIVS.length > 31;
  return tiles.map((row) =>
    row.map((t) => {
      const { x: _x, y: _y, visible, explored, ...rest } = t;
      void _x;
      void _y;
      // Default-valued flags (false / 0 / null) are omitted; unpackTiles restores them.
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rest)) if (v !== false && v !== 0 && v !== null && v !== undefined) out[k] = v;
      if (wide) return { ...out, visible, explored };
      out.vb = bits(visible);
      out.eb = bits(explored);
      return out;
    })
  );
}

/** Inverse of packTiles (in place); tiles already in the old array form pass through. */
function unpackTiles(tiles: Tile[][]): void {
  const n = CIVS.length;
  const flags = (m: number) => Array.from({ length: n }, (_, i) => i < 31 && (m & (1 << i)) !== 0);
  tiles.forEach((row, y) =>
    row.forEach((t, x) => {
      const p = t as Tile & { vb?: number; eb?: number };
      if (p.x === undefined) p.x = x;
      if (p.y === undefined) p.y = y;
      if (p.vb !== undefined) {
        p.visible = flags(p.vb);
        delete p.vb;
      }
      if (p.eb !== undefined) {
        p.explored = flags(p.eb);
        delete p.eb;
      }
      if (!Array.isArray(p.visible)) p.visible = flags(0);
      if (!Array.isArray(p.explored)) p.explored = flags(0);
      // Omitted defaults (packTiles drops false / 0 / null flags).
      if (p.river === undefined) p.river = false;
      if (p.riverMask === undefined) p.riverMask = 0;
      if (p.improvement === undefined) p.improvement = null;
      if (p.road === undefined) p.road = false;
      if (p.rail === undefined) p.rail = false;
      if (p.pollution === undefined) p.pollution = false;
      if (p.hut === undefined) p.hut = false;
      if (p.special === undefined) p.special = null;
    })
  );
}

// GEN-17: a civ whose stock leader is its female leader gets female titles.
setFemaleDefault((civId: number) => {
  const d = CIVS[civId];
  return !!d && d.leader === d.leaderFemale;
});

/** How a civ came by an advance other than its own research (Game.gainTech). */
/**
 * Why a unit left the map (Game.removeUnit). 'combat' and 'unknown' are real losses;
 * the rest are explained by their own log line (trade, Help Wonder, support disband…).
 */
export type UnitRemovalReason =
  | 'combat'
  | 'unknown'
  | 'trade'
  | 'wonder'
  | 'support'
  | 'fuel'
  | 'sea'
  | 'settle'
  | 'spy'
  | 'spent'
  | 'disband'
  | 'wear'
  | 'expelled';

/** Removals the turn report must not show as "Your X was lost at (x, y)". */
export const EXPLAINED_REMOVALS: ReadonlySet<UnitRemovalReason> = new Set<UnitRemovalReason>([
  'trade',
  'wonder',
  'support',
  'fuel',
  'sea',
  'settle',
  'spy',
  'spent',
  'disband',
  'wear',
  'expelled',
]);

/** GOV-PROMPT-MASTERED (b219): how the player got each tech this session (kept off the save). */
const TECH_VIA = new WeakMap<object, Map<string, string>>();
function techViaOf(g: object): Map<string, string> {
  let m = TECH_VIA.get(g);
  if (!m) TECH_VIA.set(g, (m = new Map()));
  return m;
}

/** GOV-PROMPT-MASTERED (b219): "Our scholars have mastered" only for research. */
export function techGainLead(via?: string): string {
  switch (via) {
    case 'bought': return 'We have bought';
    case 'traded': return 'We have traded for';
    case 'gift': return 'We were given';
    case 'stolen': return 'Our spies have stolen';
    case 'seized': case 'surrender': return 'We have taken';
    case 'village': return 'A tribe has taught us';
    default: return 'Our scholars have mastered';
  }
}

export type TechGainVia = 'bought' | 'traded' | 'gift' | 'surrender' | 'seized' | 'stolen' | 'village' | 'free' | 'archive' | 'cheat';

/** A city the player's units took or razed, waiting for the UI to announce it (toast). */
/** One city's unit-support outcome for the next End Turn (Game.cityUpkeepPlan). */
export interface UpkeepPlan {
  /** The city yield the plan was made from (shields already net of upkeep). */
  yld: CityYield;
  /** Shields before unit upkeep. */
  gross: number;
  /** Shields owed for supported units. */
  upkeep: number;
  /** gross − upkeep: negative is a shortfall. */
  net: number;
  /** Shields short (0 when upkeep is paid). */
  deficit: number;
  /** Units End Turn disbands, in order. */
  disband: Unit[];
  /** Last planned disband that leaves its tile with no defender (log "undefended" on that line only). */
  undefended: Unit | null;
}

/**
 * PILLAGE-MISATTRIBUTION: why a tile lost an improvement, road or railroad. The turn report
 * names a pillager only for a real 'pillage' (with that event's actor); terrain changes get
 * their own neutral lines; finished terrain work is already reported as work.
 */
export type LandChangeCause = 'pillage' | 'warming' | 'flood' | 'winter' | 'work';

export interface LandChange {
  seq: number;
  turn: number;
  x: number;
  y: number;
  cause: LandChangeCause;
  /** What the tile lost: 'farmland', 'irrigation', 'mine', 'fortress', 'airbase', 'railroad', 'road'. */
  lost: string[];
  /** Pillage: the unit that did it. */
  civId?: number;
  unitTypeId?: string;
  veteran?: boolean;
}

/** What a tile lost going from `before` to `now` (farmland → irrigation loses the farmland). */
export function landLost(before: LandAssets, now: { improvement: string | null; road: boolean; rail: boolean }): string[] {
  const out: string[] = [];
  if (before.imp && now.improvement !== before.imp && !(before.imp === 'irrigation' && now.improvement === 'farmland')) out.push(before.imp);
  if (before.rail && !now.rail) out.push('railroad');
  if (before.road && !now.road) out.push('road');
  return out;
}

export interface PlayerConquest {
  kind: 'captured' | 'destroyed';
  city: string;
  /** Former owner. */
  from: number;
  plunder: number;
  /** Advance seized with the city (captures of size 2+ only). */
  tech?: string;
  x: number;
  y: number;
  /** The log line (same words as the turn report). */
  text: string;
}

/** An advance the player gained outside research, waiting for the UI to announce it. */
export interface PlayerTechGain {
  tech: string;
  via: TechGainVia;
  /** The civ it came from (bought / traded / gifted / surrendered / seized / stolen). */
  from?: number;
  /** Gained during the player's turn (not while End Turn resolved). */
  midTurn: boolean;
  /** It was the advance the player was researching. */
  wasResearching: boolean;
}

/** AUTO-ENGINEERS-WALK-INTO-BARBS: how far to look for hostiles that could reach an automated worker. */
const AUTO_THREAT_SCAN = 3;

/** Civ II sight: cities 2 tiles, most units 1 (see unitVision). */
export const CITY_SIGHT = 2;

/** GOTO-UNEXPLORED-WANDERS: turns a Goto through the unknown may go without getting closer. */
export const GOTO_GIVE_UP_TURNS = 4;
/** GOTO-SEA-WANDER: path cost of an unexplored tile with no known land beside it, for a coast-only ship. */
export const SEA_GUESS_COST = 1.5;
/** GOTO-SEA-WANDER: a coast-only ship gives up a Goto whose route through unseen water grew past
 *  this many times its ordered length (and past SEA_DETOUR_MIN steps). */
export const SEA_DETOUR_FACTOR = 2;
export const SEA_DETOUR_MIN = 9;

/** LENDER-CITY-STARVES: turns a city that took a lent tile back is not asked to lend again. */
const LEND_COOLDOWN_TURNS = 10;
/** NEAPOLIS-UPKEEP-WORDING (b220): city id -> turn its units were last disbanded for support. */
const supportDisbandTurn = new WeakMap<object, Map<number, number>>();

/** TILE-PINGPONG: End Turn checks in a row a borrowed tile must be unneeded before it goes back. */
const RETURN_HOLD_TURNS = 2;
/**
 * LENDER-STARVES-3: turns a city End Turn processed starving lends nothing (the turn it
 * starved and the next two). A city that just shrank and re-placed its citizens reads "fed"
 * a moment later; it used to lend at once (QA b175-34-end T411: Nottingham, starved 6→5,
 * "lent a tile to Canterbury").
 */
const STARVED_LEND_COOLDOWN_TURNS = 3;

/**
 * GOTO-ZOC-NO-ROUTE (b181) / ZOC-RULING-ONE-NOTICE (b188): the one message for a move or
 * Goto stopped by enemy zones of control, whether found when planning (no route) or on the
 * way (a step refused). There is no second, generic "zone of control" notice.
 */
export const ZOC_PINNED_MSG = 'Enemy units pin this unit: no step from one enemy-adjacent tile to another (zone of control). Attack or move out first.';

/** Games inside evaluateVictory (a fall found there settles the result once, not twice). */
const evaluatingVictory = new WeakSet<object>();

/** Civ II city spacing: a new city needs at least this many tiles (Chebyshev, diagonals count) to the nearest one. */
export const CITY_MIN_SPACING = 2;

/**
 * REVOLUTION-NAMES-SENATE (b201): a government named apart from the advance that brings it
 * (Senate ← The Republic) is named with that advance too, so the prompt reads as Civ II's
 * "adopt The Republic?": "Senate (The Republic)".
 */
export function govPromptName(id: GovernmentId): string {
  const gv = getGovernment(id);
  const tech = gv.requires ? TECHS.find((t) => t.id === gv.requires)?.name : undefined;
  return tech && !tech.toLowerCase().includes(gv.name.toLowerCase()) && !gv.name.toLowerCase().includes(tech.toLowerCase()) ? `${gv.name} (${tech})` : gv.name;
}

/**
 * STACK-KILL-UNCLEAR (b201): the units a stack kill took, by kind ("Spearman, 2 Warriors,
 * Archer"), so "5 units lost" says what died beyond the defender the player watched.
 */
export function stackLostList(names: string[]): string {
  const n = new Map<string, number>();
  for (const x of names) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].map(([k, c]) => (c > 1 ? `${c} ${k.endsWith('s') ? k : `${k}s`}` : k)).join(', ');
}

/** BLOCKER-LEFT-REPEATS (b210): last turn each city's "blocked tile retaken" line was logged (per game, not saved). */
const blockerLeftSaid = new WeakMap<object, Map<number, number>>();
/** TILE-PING-PONG (b210): "turn:lender>borrower:kind" tile hand-backs already logged (per game). */
const tileReturnSaid = new WeakMap<object, Set<string>>();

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
  cityNameIdx: number[] = Array.from({ length: CIVS.length }, () => 0);
  victory: VictoryInfo | null = null;
  screen: Screen = 'playing';
  cameraX = 0;
  cameraY = 0;
  zoom = 1;
  statusMessage = '';
  /**
   * MIDGAME-CONQUEST-DEFEAT-NO-CAPTURE-LOG: sticky city-lost lines for the player.
   * Survives later AI log noise and the endgame HUD early-return so capture/revolt
   * of player cities stays visible (including on the defeat ticker).
   * Cleared at the start of each endTurn. Not persisted.
   */
  playerCityLossAlerts: string[] = [];
  /**
   * SILENT-DISBAND-ON-CAPTURE: for each player city lost this End Turn (capture, revolt,
   * razing), the lines naming the units it supported that were disbanded (disbandHomedUnits),
   * for the City lost dialog and the turn report. Cleared with playerCityLossAlerts. Not saved.
   */
  playerLossDisbands: { cityId: number; city: string; lines: { text: string; x: number; y: number; cityId?: number }[] }[] = [];
  /**
   * WARMING-EVENT-INVISIBLE: the last global climate event (global warming or nuclear
   * winter) from endTurn, for the UI's climate card. Not saved; the UI clears it.
   */
  pendingWorldEvent: {
    kind: 'warming' | 'winter';
    turn: number;
    text: string;
    desert?: number;
    flooded?: number;
    cooled?: number;
    polluted?: number;
    /** Changed tiles inside the player's city radius. */
    nearPlayer: number;
  } | null = null;
  /**
   * PILLAGE-MISATTRIBUTION: recent tile losses with their cause (pillage + actor, global
   * warming, flooding, nuclear winter, terrain work). The UI reads those after its End Turn
   * snapshot (landChangeSeq). Per session, not saved.
   */
  landChanges: LandChange[] = [];
  landChangeSeq = 0;

  /** Record that (x,y) changed from `before` for `cause` (nothing lost: not recorded). */
  noteLandChange(x: number, y: number, before: LandAssets, cause: LandChangeCause, actor?: Unit): void {
    const t = tileAt(this.map, x, y);
    if (!t) return;
    const lost = landLost(before, t);
    if (!lost.length) return;
    if (!Array.isArray(this.landChanges)) this.landChanges = [];
    this.landChangeSeq = (this.landChangeSeq || 0) + 1;
    this.landChanges.push({
      seq: this.landChangeSeq,
      turn: this.logTurn(),
      x: t.x,
      y: t.y,
      cause,
      lost,
      ...(actor ? { civId: actor.civId, unitTypeId: actor.typeId, veteran: !!actor.veteran } : {}),
    });
    if (this.landChanges.length > 400) this.landChanges.splice(0, this.landChanges.length - 400);
  }

  /** Brief combat panel payload (player-involved fights only). Not persisted. */
  lastCombatFeedback: (CombatFeedbackData & {
    /** DEFEAT-FLOAT-WRONG-SPOT (b180-15): where this fight was (lastCombatAt is any later fight). */
    at?: { x: number; y: number };
    log: string;
    attackerWins: boolean;
    defenderDied: boolean;
    attackerDied: boolean;
    seq: number;
    /**
     * COMBAT-FLOATER-INVERTED-AFTER-LOAD: the two sides, so the UI scores the fight from
     * the player's side without guessing from sequence numbers. Optional (older code paths).
     */
    attackerCivId?: number;
    defenderCivId?: number;
  }) | null = null;
  /**
   * ATTACK-CARD-SKIPPED (b179): our own attacks not yet shown on the combat card. A Goto or
   * end-of-turn attack was overwritten by a later fight (or cleared) before the card showed.
   */
  playerAttackFeedbackQueue: NonNullable<Game['lastCombatFeedback']>[] = [];
  combatFeedbackSeq = 0;
  /**
   * Units lost in combat, all civs (Defense Minister casualties / casualty timeline).
   * `n` > 1 when a whole stack died with its defender. Capped to the latest 400.
   */
  casualties: CasualtyRecord[] = [];
  /** Tile of the most recent combat (UI floating result). Not persisted. */
  lastCombatAt: { x: number; y: number } | null = null;
  /** Set when the player completes a tech this end-turn; UI opens Science picker. Not persisted. */
  playerJustDiscovered: string | null = null;
  /** PLAY83: the player's village (hut) results the UI has not announced yet. Not persisted. */
  playerHutFinds: string[] = [];
  /** Advances the player gained outside their own research, for the UI to announce (gainTech). Not persisted. */
  playerTechGains: PlayerTechGain[] = [];
  /** VILLAGE-TECH-SCHOLARS-TEXT: how the player gained each advance not from research (this session). */
  techGainVia = new Map<string, TechGainVia>();
  /** CITY-DESTROYED-NO-FEEDBACK: the player's captures / razings this session, for the toast. */
  playerConquests: PlayerConquest[] = [];
  /**
   * SPACESHIP-ARRIVAL-QUIET-AFTER-CONTINUE: post-game colony-ship landings (after Continue
   * playing) waiting for a one-shot toast. Not persisted.
   */
  playerSpaceArrivals: string[] = [];
  /** Spoils of the capture being resolved (captureSpoils → captureCity). */
  private lastSpoils: { plunder: number; tech?: string } = { plunder: 0 };
  /**
   * Player cities that just became Idle after production complete (natural or rush).
   * UI opens a blocking production picker. Persisted so Save→Load keeps the prompt.
   */
  playerProductionIdleQueue: {
    cityId: number;
    finishedId: string;
    finishedName: string;
    /** Picker heading when the city did not simply finish something (e.g. lost a wonder race). */
    lead?: string;
  }[] = [];
  /** Pending trade route: caravan waiting for destination */
  pendingTradeUnitId: number | null = null;
  /** Reputation, treaties, contact timers (diplomacy.ts). Persisted. */
  diplo: DiploState = createDiploState();
  /** AI leaders waiting to talk to the human; the UI drains this after a turn. Persisted. */
  pendingDiplomacy: DiploEvent[] = [];
  /** Global-warming gauge (pollution pressure and events so far). Persisted. */
  warming: WarmingState = { pressure: 0, events: 0 };
  /** Nuclear-winter gauge (fallout pressure and events so far; nukes.ts). Persisted. */
  nuclearWinter: { pressure: number; events: number } = { pressure: 0, events: 0 };
  /** Last turn each AI civ fired a nuke (the AI waits 20 turns between strikes). Persisted. */
  nukeUse: Record<number, number> = {};
  /** Barbarian ransom demand waiting for the player (Civ II). Not persisted. */
  pendingRansom: { cityId: number; gold: number; turn: number } | null = null;
  /** Turn a ransom was last demanded per city id (once per 10 turns). Not persisted. */
  ransomOffers: Record<number, number> = {};
  /** Shield output per city id this turn (pollution). Not persisted. */
  cityShieldsThisTurn = new Map<number, number>();
  /** Engine questions for the player (e.g. "Revolution?"); see EnginePrompt. Persisted. */
  pendingPrompts: EnginePrompt[] = [];
  /** Governments the player has already been offered (so each unlock prompts once). Persisted. */
  knownGovernments: GovernmentId[] | null = null;
  nextPromptId = 1;
  /** Civ II: set once a civ has taken Philosophy's free advance. Persisted. */
  philosophyClaimed = false;
  /** Who took Philosophy's free advance (null: unknown, e.g. an older save). Persisted. */
  philosophyClaimedBy: number | null = null;

  /**
   * PHILOSOPHY-NO-BONUS-SILENT (b180-13): why Philosophy brings `civId` no free advance, or null
   * when it still would (or `civId` took it). Names the first civ only if the player knows it.
   */
  philosophyFirstNote(civId: number = this.config.playerCivId): string | null {
    // PHILOSOPHY-CLAIM-ANY-HOLDER: any other civ that already knows Philosophy took (or
    // would have taken) the bonus, even when no holder was recorded (older saves).
    const otherHolder = this.civs.some((c) => c.id !== civId && !c.isBarbarian && c.techs?.includes('philosophy'));
    if (this.philosophyClaimedBy === civId) return null;
    if (!this.philosophyClaimed && !otherHolder) return null;
    if (this.philosophyClaimedBy === null && !otherHolder) return null;
    const by = this.philosophyClaimedBy;
    const who = by !== null && this.playerKnowsCiv(by) && CIVS[by] ? `The ${CIVS[by]!.name}` : 'Another civilization';
    return `${who} reached Philosophy first; no free advance.`;
  }
  saveVersion = 2;
  /** Turns with no combat anywhere (Civ II peace score, VIC-07). Persisted. */
  /** Transient (not saved): the player's last walk-on boarding, for the UI to announce. */
  declare lastAutoBoard?: { unitId: number; text: string } | null;
  peaceTurns = 0;
  /**
   * Score per seated civ over time, sampled every 5 turns (end-screen history chart,
   * DIRECTION task 32). Persisted; old saves start empty.
   */
  scoreHistory: { t: number; y: number; s: Record<number, number>; fin?: true }[] = [];
  /** Wonders lost for ever when their city was destroyed (Civ II WON-05). Persisted. */
  lostWonders: string[] = [];
  /** CITY-FOUNDED-DUPLICATE: names of destroyed cities, never handed out again (Civ II). Persisted. */
  retiredCityNames: string[] = [];
  /** Timeline of the game's big moments (first city, wonders, wars, launches…). Persisted. */
  milestones: Milestone[] = [];
  /**
   * The player chose "Continue playing" after the game ended (VIC-15): turns go on but
   * nothing is scored any more (the final score stays in `victory.final`). Persisted.
   */
  continuedAfterVictory = false;
  /**
   * POSTGAME-ELIMINATION-NO-SCREEN: the player was wiped out after "Continue playing".
   * The stored victory stays as it was; this only ends the game for good (no more turns,
   * no Continue Playing). Set by checkPlayerElimination. Persisted.
   */
  playerEliminated: { turn: number; year: number; lastCity?: string; byCivId?: number } | null = null;
  /**
   * The player's city whose loss left them with no city at all (name and new owner, if
   * any). Read by the City Lost dialog and the elimination record. Not persisted.
   */
  playerLastCityLost: { name: string; civId?: number } | null = null;
  /** Palace, historians, advisor-popup pacing and other set-piece state (presentation.ts). Persisted. */
  presentation: PresentationState = defaultPresentation();

  constructor(config: GameConfig) {
    this.config = {
      ...config,
      opponents: config.opponents ?? 3,
      barbarians: config.barbarians ?? 'restless',
    };
    applyTribeNames(this.config);
    this.rng = new RNG(config.seed);
    this.cityNameIdx = Array.from({ length: CIVS.length }, () => 0);
    const civCount = CIVS.length; // visibility slots for every civ id incl. barbarians
    if (config.scenario === 'tiny') {
      this.initTinyScenario(civCount);
    } else if (config.scenario === 'arena') {
      this.initArenaScenario(civCount);
    } else {
      // World options: 'random' picks resolve with game.rng; the resolved values are saved.
      const world = resolveWorld(config.world, this.rng);
      this.config.world = world;
      // GEN-01 / MAP-16: start on a premade world (its terrain, rivers and specials).
      const premade = config.premade && !premadeError(config.premade) ? config.premade : null;
      this.map = premade ? importWorld(premade, civCount) : createMap(config.mapSize, this.rng, civCount, world, config.customDims, this.roundWorld);
      if (premade) {
        // Research scale and calendar follow the world's real size.
        this.config.mapSize = 'custom';
        this.config.customDims = { w: premade.width, h: premade.height };
        // Saves keep only the world's name; the terrain lives in the map itself.
        delete this.config.premade;
        this.config.premadeName = premade.name ?? `${premade.width}×${premade.height} world`;
        // CHT-17: start positions painted in the map editor (used first by placeStartsFor).
        if (Array.isArray(premade.starts) && premade.starts.length) this.premadeStarts = premade.starts.map(([x, y]) => ({ x, y }));
      }
      this.initCivs(BARBARIAN_CIV_ID);
      ensureBarbarianCiv(this);
      this.ensureLateCivs(true);
      const active = this.pickActiveCivs(this.config.playerCivId, this.config.opponents ?? 3);
      this.deactivateInactive(active);
      this.placeStartsFor(active);
    }
    this.installRules();
    ensureDiplo(this);
    if (config.scenario !== 'tiny' && config.scenario !== 'arena') {
      rollPersonalities(
        this,
        this.civs.filter((c) => c.inGame && !c.isBarbarian && c.id !== this.config.playerCivId).map((c) => c.id)
      );
    }
    this.knownGovernments = availableGovernments(this.playerCiv).map((g) => g.id);
    this.refreshVision();
    this.centerOnPlayer();
    this.log(`${formatYear(this.year)}. ${this.leaderOf(config.playerCivId)} rises.`, 'info', undefined, [this.config.playerCivId]);
  }

  /**
   * Hook unit support + mood context into economy helpers so every
   * calcCityYield / updateHappiness caller (engine and UI) sees the same rules.
   */
  installRules(): void {
    // CHT-18: shared unit/improvement tables back to stock, plus this game's overrides.
    applyRuleOverrides(this.config?.ruleOverrides);
    if (!this.map) return;
    registerScoreHost({ cities: () => this.cities, ctx: () => this.scoreContext() });
    setFoodRow(FOOD_ROW[this.config.difficulty ?? 'prince'] ?? difficultyProfile(this.config.difficulty).foodRow);
    registerCityRules(this.map, {
      support: (c) => this.citySupportCost(c),
      mood: (c) => this.cityMoodContext(c),
      blocked: (c) => this.blockedTiles(c),
      civOf: (id) => this.civs[id],
      cityName: (id) => this.cities.find((c) => c.id === id)?.name,
      moodOf: (c) => this.arrangementMood(c),
    });
    for (const civ of this.civs) registerCivWonderHook(civ, (id) => this.hasWonder(civ.id, id));
    registerCombatRules({
      virtualWalls: (city, attacker) => {
        const owner = this.civs[city.civId];
        return !!owner && attacker.civId !== city.civId && civHasWonder(owner, this.cities, 'great_wall');
      },
      defenseMult: (attacker, defender) => {
        if (attacker.civId !== BARBARIAN_CIV_ID) return null;
        const owner = this.civs[defender.civId];
        if (!owner || !civHasWonder(owner, this.cities, 'great_wall')) return null;
        return { mult: 2, note: 'rampart vs barbarians ×2' };
      },
      // Civ II: barbarian attack strength scales with difficulty (×0.25 … ×1).
      attackMult: (attacker) => {
        if (attacker.civId !== BARBARIAN_CIV_ID) return null;
        // Emperor ×1.25 / Deity ×1.5 come from the difficulty profile (build3 levels).
        const mult = BARBARIAN_ATTACK[this.config.difficulty ?? 'prince'] ?? difficultyProfile(this.config.difficulty).barbarianStrength;
        return mult === 1 ? null : { mult, note: `barbarian strength ×${mult}` };
      },
      // Sun Tzu's War Academy (Drillfield): land units that win a fight become veterans.
      promoteAlways: (u) => this.getUnitType(u.typeId).domain === 'land' && this.hasWonder(u.civId, 'sun_tzu'),
      simplified: () => !!this.config.rules?.simplifiedCombat,
    });
    registerSpyRules({
      unitsAt: (x, y) => this.unitsAt(x, y),
      capitalOf: (civId) => this.cities.find((c) => c.civId === civId && c.buildings.includes('palace')),
      manhattanBuilt: () => manhattanBuilt(this),
      gainTech: (civ, techId, fromCivId) => this.gainTech(civ, techId, 'stolen', fromCivId),
      atWar: (a, b) => !!this.civs[a] && !!this.civs[b] && areAtWar(this.civs[a]!, this.civs[b]!),
      inDisorder: (c) => isInDisorder(c),
      geo: () => this.map,
    });
  }

  /** Civ owns this wonder and it is not obsolete for them. */
  hasWonder(civId: number, id: string): boolean {
    const civ = this.civs[civId];
    return !!civ && civHasWonder(civ, this.cities, id);
  }

  /**
   * MAP-02: worlds are round (east–west wrap) unless the Flat World rule is on.
   * The tiny test arena (scenario 'tiny') is flat unless `rules.flatWorld === false`.
   */
  get roundWorld(): boolean {
    const flat = this.config.rules?.flatWorld;
    if (flat === undefined) return this.config.scenario !== 'tiny' && this.config.scenario !== 'arena';
    return !flat;
  }

  private initTinyScenario(civCount: number): void {
    this.config.mapSize = 'tiny';
    this.map = createMap('tiny', this.rng, civCount, null, null, this.roundWorld);
    for (let y = 4; y < 12; y++) {
      for (let x = 4; x < 16; x++) {
        const t = tileAt(this.map, x, y)!;
        // Fixed grassland arena so the duel fixture does not drift with map-gen biomes.
        t.terrain = 'grassland';
      }
    }
    // Ensure some ocean on edge for naval tests
    for (let x = 0; x < this.map.width; x++) {
      tileAt(this.map, x, 0)!.terrain = 'ocean';
      tileAt(this.map, x, this.map.height - 1)!.terrain = 'ocean';
    }
    this.initCivs(BARBARIAN_CIV_ID);
    ensureBarbarianCiv(this);
    this.ensureLateCivs(true);
    const p = this.config.playerCivId;
    const e = (p + 1) % BARBARIAN_CIV_ID;
    for (let i = 0; i < this.civs.length; i++) {
      if (i === BARBARIAN_CIV_ID) continue;
      if (i !== p && i !== e) {
        this.civs[i]!.alive = false;
        this.civs[i]!.inGame = false;
      } else {
        this.civs[i]!.inGame = true;
      }
    }
    const civP = this.civs[p]!;
    const civE = this.civs[e]!;
    civP.techs = [
      'alphabet', 'pottery', 'bronze_working', 'warrior_code', 'writing', 'iron_working',
      'gunpowder', 'metallurgy', 'conscription', 'automobile', 'electronics', 'space_flight',
      'industrialization', 'steam_engine', 'railroad', 'combustion', 'physics', 'university',
      'invention', 'masonry', 'ceremonial_burial', 'horseback_riding', 'currency',
      'mathematics', 'construction', 'engineering', 'feudalism', 'chivalry', 'leadership',
      'map_making', 'navigation', 'astronomy', 'flight', 'the_republic', 'monarchy', 'democracy',
      'trade', 'espionage', 'code_of_laws', 'magnetism', 'the_wheel', 'literacy', 'philosophy',
      'banking', 'bridge_building', 'theory_of_gravity', 'steel', 'explosives', 'refining',
      'the_corporation', 'economics', 'electricity', 'computers', 'rocketry', 'advanced_flight',
      'machine_tools', 'radio', 'mass_production', 'miniaturization', 'tactics', 'mobile_warfare',
    ];
    civE.techs = [...civP.techs];
    civP.gold = 200;
    civE.gold = 100;
    civP.scienceRate = 7;
    // SP-07 / TECH-AUTOPICK-SEAFARING: Tiny Duel intentionally seeds + auto-picks research
    // so combat e2e is not blocked by the Science picker. Normal games use autoPick:false
    // (humans choose via ensureResearching / Science Advisor).
    civP.researching = availableTechs(civP)[0]?.id ?? null;
    civP.government = 'commonwealth';

    const px = 6, py = 7;
    const ex = 12, ey = 8;
    this.spawnCity(p, px, py, 5);
    this.spawnCity(e, ex, ey, 3);
    const pc = this.cities.find((c) => c.civId === p)!;
    // spawnCity already grants palace on first city — do not push palace again (TINY-DUEL-DUP-PALACE)
    pc.buildings.push('barracks', 'walls', 'library', 'granary', 'port', 'airport', 'temple', 'colosseum');
    // Build 2: the Epoch Tank is a legacy type (never built); the capital builds Armor.
    pc.production = 'armor';
    const ec = this.cities.find((c) => c.civId === e)!;
    ec.buildings.push('walls');
    ec.production = 'warrior';

    this.spawnUnit(p, 'tank', ex - 1, ey);
    this.spawnUnit(p, 'tank', ex, ey - 1);
    this.spawnUnit(p, 'tank', ex - 1, ey - 1);
    this.spawnUnit(p, 'rifleman', px + 1, py);
    this.spawnUnit(e, 'warrior', ex, ey);

    declareWar(civP, civE);
    meet(civP, civE);
    this.year = 1800;
    this.turn = 200;
    this.zoom = 1.45;
    this.log('Tiny Duel scenario: crush the rival or win the space race!', 'info', undefined, [this.config.playerCivId]);
  }

  /**
   * Test-only land-war arena (`?scenario=arena`): two ancient-era rivals already at war on a
   * flat grassland field, with mixed Warriors-to-Catapult armies (some veterans), walled and
   * unwalled cities (one of size 1), and enough cities on each side that one capture does not
   * end the game. Built for combat odds / capture / loss e2e; no Hall of Fame entry.
   */
  private initArenaScenario(civCount: number): void {
    this.config.mapSize = 'tiny';
    this.map = createMap('tiny', this.rng, civCount, null, null, this.roundWorld);
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const t = tileAt(this.map, x, y)!;
        const edge = y === 0 || y === this.map.height - 1;
        t.terrain = edge ? 'ocean' : 'grassland';
        t.hut = false;
        if (!edge) { t.river = false; t.special = null; }
      }
    }
    this.initCivs(BARBARIAN_CIV_ID);
    ensureBarbarianCiv(this);
    this.ensureLateCivs(true);
    const p = this.config.playerCivId;
    const e = (p + 1) % BARBARIAN_CIV_ID;
    for (let i = 0; i < this.civs.length; i++) {
      if (i === BARBARIAN_CIV_ID) continue;
      const on = i === p || i === e;
      this.civs[i]!.inGame = on;
      if (!on) this.civs[i]!.alive = false;
    }
    const civP = this.civs[p]!;
    const civE = this.civs[e]!;
    civP.techs = [
      'alphabet', 'bronze_working', 'warrior_code', 'horseback_riding', 'masonry', 'ceremonial_burial',
      'iron_working', 'mathematics', 'the_wheel', 'code_of_laws', 'writing', 'pottery',
    ];
    civE.techs = [...civP.techs];
    civP.gold = 150;
    civE.gold = 150;
    civP.researching = availableTechs(civP)[0]?.id ?? null;
    civE.researching = availableTechs(civE)[0]?.id ?? null;

    // Player (west): walled capital, unwalled town. Rival (east): walled capital, unwalled
    // town, size-1 village. Rival front units stand adjacent to ours so attacks are open on turn 1.
    const pCap = this.spawnCity(p, 4, 6, 4);
    const pTown = this.spawnCity(p, 4, 10, 2);
    const eCap = this.spawnCity(e, 15, 6, 4);
    const eTown = this.spawnCity(e, 15, 10, 3);
    const eVillage = this.spawnCity(e, 11, 8, 1);
    pCap.buildings.push('walls', 'barracks');
    eCap.buildings.push('walls', 'barracks');
    pCap.production = 'catapult';
    pTown.production = 'warrior';
    eCap.production = 'catapult';
    eTown.production = 'archer';
    eVillage.production = 'warrior';
    void pTown; void eTown;

    const put = (civ: number, type: string, x: number, y: number, vet = false, fort = false): Unit => {
      const u = this.spawnUnit(civ, type, x, y);
      u.veteran = vet ? 1 : 0;
      if (fort) { u.fortified = true; u.orders = 'fortify'; }
      return u;
    };
    // Garrisons.
    put(p, 'spearman', 4, 6, true, true);
    put(p, 'warrior', 4, 10, false, true);
    put(e, 'spearman', 15, 6, true, true);
    put(e, 'archer', 15, 10, false, true);
    put(e, 'warrior', 11, 8, false, true);
    // Player field army (x 8-9).
    put(p, 'warrior', 9, 7);
    put(p, 'archer', 9, 8, true);
    put(p, 'horseman', 9, 9);
    put(p, 'swordsman', 8, 8);
    put(p, 'swordsman', 8, 7, true);
    put(p, 'catapult', 8, 9);
    put(p, 'chariot', 9, 6);
    // Rival field army (x 10-12), touching ours.
    put(e, 'warrior', 10, 7);
    put(e, 'archer', 10, 9, true);
    put(e, 'spearman', 10, 8);
    put(e, 'horseman', 12, 6);
    put(e, 'swordsman', 12, 9, true);
    put(e, 'catapult', 12, 8);

    meet(civP, civE);
    declareWar(civP, civE);
    this.year = -1000;
    this.turn = 100;
    this.zoom = 1.45;
    this.log('Arena scenario: two rivals at war. Take their cities!', 'info', undefined, [p]);
  }

  private blankCiv(i: number): CivState {
    return {
      id: i,
      // Civ II start treasury: 50 on Chieftain, 0 otherwise (GEN-06).
      gold: difficultyProfile(this.config.difficulty).startGold,
      science: 0,
      scienceRate: 5,
      luxRate: 0,
      techs: [],
      researching: null,
      researchProgress: 0,
      met: [i],
      atWar: [],
      alliances: [],
      ceasefires: [],
      embassies: [],
      attitudes: {},
      government: 'autocracy',
      pendingGovernment: null,
      anarchyTurns: 0,
      alive: true,
      score: 0,
      inGame: false,
    };
  }

  private initCivs(count: number): void {
    this.civs = [];
    for (let i = 0; i < count; i++) {
      this.civs.push(this.blankCiv(i));
    }
    // GEN-17 / GEN-19: the player's gender and own government titles.
    const me = this.civs[this.config.playerCivId];
    if (me) {
      if (typeof this.config.leaderFemale === 'boolean') me.leaderFemale = this.config.leaderFemale;
      const titles = Object.fromEntries(Object.entries(this.config.customTitles ?? {}).filter(([, v]) => typeof v === 'string' && v.trim()));
      if (Object.keys(titles).length) me.customTitles = titles;
    }
  }

  /**
   * Civ ids after the Barbarians (Carthaginians 20, Sioux 21): civs[] stays index-aligned
   * with CIVS, so they are appended once the Barbarian slot exists. `alive` false for
   * old saves (the civ never took part).
   */
  private ensureLateCivs(alive: boolean): void {
    for (let id = this.civs.length; id < CIVS.length; id++) {
      const c = this.blankCiv(id);
      c.alive = alive;
      c.gold = alive ? c.gold : 0;
      this.civs.push(c);
    }
  }

  /**
   * Seat the player + N AI civs (GEN-09 / GEN-13 / GEN-26): Civ II seats 3..7 civs,
   * never two from the same colour group. Opponents picked on New Game come first
   * (skipping any that clash with a taken group); the rest are shuffled with game.rng.
   */
  private pickActiveCivs(playerId: number, opponents: number): number[] {
    const ai = Math.min(maxOpponents(), Math.max(MIN_OPPONENTS, opponents));
    const groupOf = (id: number) => CIVS[id]?.group ?? 'red';
    const taken = new Set([groupOf(playerId)]);
    const active = [playerId];
    for (const id of this.config.opponentCivs ?? []) {
      if (active.length > ai) break;
      if (id === playerId || id === BARBARIAN_CIV_ID || !PLAYABLE_CIVS.some((c) => c.id === id)) continue;
      if (taken.has(groupOf(id)) || active.includes(id)) continue;
      taken.add(groupOf(id));
      active.push(id);
    }
    // PLAYABLE_CIVS excludes BARBARIAN_CIV_ID (19) — opponents never use the barb slot.
    const pool = PLAYABLE_CIVS.map((c) => c.id).filter((id) => !active.includes(id) && id !== BARBARIAN_CIV_ID);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = this.rng.intRange(0, i);
      const tmp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = tmp;
    }
    for (const id of pool) {
      if (active.length > ai) break;
      if (taken.has(groupOf(id))) continue;
      taken.add(groupOf(id));
      active.push(id);
    }
    return active;
  }

  /** Leader of a civ in this game: the player's New Game name/gender, else the civ default. */
  leaderOf(civId: number): string {
    const def = CIVS[civId];
    if (!def) return 'Unknown';
    // CHT-15 Edit King: a leader renamed in the editor.
    const edited = this.civs?.[civId]?.leaderName?.trim();
    if (edited) return edited;
    if (civId !== this.config.playerCivId && typeof this.civs?.[civId]?.leaderFemale === 'boolean') return this.civs[civId]!.leaderFemale ? def.leaderFemale : def.leaderMale;
    if (civId === this.config.playerCivId) {
      const custom = this.config.leaderName?.trim();
      if (custom) return custom;
      if (this.config.leaderFemale === true) return def.leaderFemale;
      if (this.config.leaderFemale === false) return def.leaderMale;
    }
    return def.leader;
  }

  private deactivateInactive(active: number[]): void {
    const keep = new Set(active);
    for (const civ of this.civs) {
      if (civ.isBarbarian || civ.id === BARBARIAN_CIV_ID) continue;
      if (keep.has(civ.id)) {
        civ.inGame = true;
        continue;
      }
      civ.alive = false;
      civ.inGame = false;
      this.units = this.units.filter((u) => u.civId !== civ.id);
      this.cities = this.cities.filter((c) => c.civId !== civ.id);
    }
  }

  /** Start positions from a premade world (constructor only; not persisted). */
  private premadeStarts: { x: number; y: number }[] | null = null;

  private placeStartsFor(civIds: number[]): void {
    const starts = findStartPositions(this.map, civIds.length, this.rng, this.config.world);
    // CHT-17: a saved map's painted start positions win (in order), valid land tiles only.
    const own = (this.premadeStarts ?? []).filter((s) => { const t = tileAt(this.map, s.x, s.y); return !!t && isLand(t); });
    for (let i = 0; i < Math.min(own.length, starts.length); i++) starts[i] = own[i]!;
    this.premadeStarts = null;
    const diff = difficultyProfile(this.config.difficulty);
    for (let i = 0; i < civIds.length; i++) {
      const civId = civIds[i]!;
      const s = starts[i]!;
      // Civ II start: one settler + a warrior (King AI gets an extra settler).
      // EARLY-CAPITAL-SWEEP: stack warrior on the settler tile so founding leaves
      // an immediate garrison. Adjacent spawn left capitals empty after T1 found.
      const extra =
        civId === this.config.playerCivId ? diff.humanExtraSettlers : diff.aiExtraSettlers;
      // Accelerated Startup (GEN-14): the civ starts as if a few centuries in — two more
      // Settlers and the four cheapest opening advances (Bronze Working, Alphabet…).
      const accel = this.config.rules?.accelerated ? 2 : 0;
      for (let k = 0; k < 1 + extra + accel; k++) this.spawnUnit(civId, 'settler', s.x, s.y);
      this.spawnUnit(civId, 'warrior', s.x, s.y);
      if (accel) {
        const civ = this.civs[civId]!;
        for (const t of ACCELERATED_TECHS) if (!civ.techs.includes(t)) civ.techs.push(t);
      }
    }
    placeHuts(this, starts);
  }

  spawnUnit(civId: number, typeId: string, x: number, y: number): Unit {
    x = wrapX(this.map, x);
    const ut = UNIT_TYPES.find((u) => u.id === typeId)!;
    const city = this.cityAt(x, y);
    let veteran: VeteranLevel = 0;
    const ownCity = !!city && city.civId === civId;
    if (ownCity && ut.role === 'military' && ut.domain === 'land') {
      // Barracks, or the Drillfield of the Strategist in every city.
      if (city!.buildings.includes('barracks') || this.hasWonder(civId, 'sun_tzu')) veteran = 1;
    }
    if (ownCity && ut.domain === 'sea' && ut.attack > 0 && this.hasWonder(civId, 'lighthouse')) {
      veteran = 1;
    }
    // Civ II: Port Facility builds veteran ships, Airport veteran aircraft.
    if (ownCity && ut.domain === 'sea' && city!.buildings.includes('port')) veteran = 1;
    if (ownCity && ut.domain === 'air' && !ut.missile && city!.buildings.includes('airport')) veteran = 1;
    // Civ II: Communism (Collective) trains veteran Diplomats and Spies.
    if (ownCity && ut.spy && this.civs[civId]?.government === 'collective') veteran = 1;
    const fuel = ut.fuel ?? 0;
    const hp = unitTypeHp(typeId);
    const u: Unit = {
      id: this.nextUnitId++,
      typeId,
      civId,
      x,
      y,
      movesLeft: this.unitMaxMoves(civId, typeId),
      fortified: false,
      fortifyTurns: 0,
      hp,
      maxHp: hp,
      veteran,
      orders: 'none',
      gotoPath: null,
      cargo: [],
      embarkedOn: null,
      fuel,
      maxFuel: fuel,
      // Units built in a city are supported by it; start/barbarian units are homeless (free).
      homeCityId: city && city.civId === civId ? city.id : null,
    };
    // Civ II: a trade unit carries one commodity its home city supplies.
    if (ut.caravan && city && city.civId === civId) u.commodity = cargoFor(city, this.map, u.id);
    this.units.push(u);
    this.evictWorkersAt(x, y, civId, ut.domain);
    return u;
  }

  /**
   * Tiles `city` may not work: other cities' centres and worked tiles, tiles under foreign
   * units (Civ II), and (AUTOASSIGN-FOREIGN-TILE) radius tiles inside another civ's land —
   * tileOwner's rule, which the city grid shows as "Inside … land". Read through
   * economy.tileWorkBlock / canWorkTile by every placement path and by the grid.
   */
  blockedTiles(city: City): BlockedTiles {
    const others = new Map<string, number>();
    // Cities whose radius can reach this city's radius (tileOwner candidates, this city included).
    const near: City[] = [city];
    for (const c of this.cities) {
      if (c.id === city.id) continue;
      if (cheb(this.map, c.x, c.y, city.x, city.y) > 4) continue;
      near.push(c);
      others.set(`${c.x},${c.y}`, -1);
      for (const o of Array.isArray(c.worked) ? c.worked : []) {
        const k = `${wrapX(this.map, c.x + o.dx)},${c.y + o.dy}`;
        const prev = others.get(k);
        if (prev === undefined || (prev !== -1 && c.id < prev)) others.set(k, c.id);
      }
    }
    const units = new Set<string>();
    const owner = this.civs[city.civId];
    for (const u of this.units) {
      if (u.civId === city.civId || u.embarkedOn !== null) continue;
      if (cheb(this.map, u.x, u.y, city.x, city.y) > 2) continue;
      if (owner?.alliances?.includes(u.civId)) continue;
      if (UNIT_TYPES.find((t) => t.id === u.typeId)?.domain === 'air') continue;
      units.add(`${u.x},${u.y}`);
    }
    // Same answer as tileOwner(x, y) (nearest covering city, ties to the lower id), limited
    // to the cities that can cover this radius.
    const foreign = new Map<string, number>();
    if (near.length > 1) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!isWorkableOffset(dx, dy)) continue;
          const x = wrapX(this.map, city.x + dx);
          const y = city.y + dy;
          let best: City | null = null;
          let bestD = Infinity;
          for (const c of near) {
            const ox = dxw(this.map, c.x, x);
            const oy = y - c.y;
            if (!(ox === 0 && oy === 0) && !isWorkableOffset(ox, oy)) continue;
            const d = ox * ox + oy * oy;
            if (d < bestD || (d === bestD && best && c.id < best.id)) {
              best = c;
              bestD = d;
            }
          }
          if (best && best.civId !== city.civId) foreign.set(`${x},${y}`, best.civId);
        }
      }
    }
    return { others, units, foreign };
  }

  /** A foreign unit stands on (x,y): cities of other civs working that tile move the citizen. */
  evictWorkersAt(x: number, y: number, civId: number, domain?: string): void {
    if (domain === 'air' || !this.map) return;
    for (const c of this.cities) {
      if (c.civId === civId) continue;
      if (cheb(this.map, c.x, c.y, x, y) > 2) continue;
      if (!Array.isArray(c.worked) || !c.worked.some((o) => wrapX(this.map, c.x + o.dx) === x && c.y + o.dy === y)) continue;
      if (this.civs[c.civId]?.alliances?.includes(civId)) continue;
      ensureWorkedTiles(c, this.map);
    }
  }

  /** Rename one of the player's cities (Civ II city screen "Rename"). */
  renameCity(cityId: number, name: string): string {
    const city = this.cities.find((c) => c.id === cityId);
    if (!city || city.civId !== this.config.playerCivId) return 'Cannot rename that city.';
    const clean = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (!clean) return 'A city needs a name.';
    if (this.cities.some((c) => c.id !== cityId && c.name.toLowerCase() === clean.toLowerCase())) {
      return `There is already a city called ${clean}.`;
    }
    const old = city.name;
    city.name = clean;
    const msg = `${old} is now called ${clean}.`;
    this.log(msg, 'city', city);
    return msg;
  }

  /**
   * Next city name for a civ, unique across the whole world: the civ's own list in
   * order, then the shared overflow pool, then "New <own name>" (then numbered).
   */
  nextCityName(civId: number): string {
    const used = new Set([...this.cities.map((c) => c.name), ...(Array.isArray(this.retiredCityNames) ? this.retiredCityNames : [])]);
    const own = CITY_NAMES[civId] ?? CITY_NAMES[0]!;
    for (const n of own) if (!used.has(n)) return n;
    for (const n of OVERFLOW_CITY_NAMES) if (!used.has(n)) return n;
    for (const n of own) if (!used.has(`New ${n}`)) return `New ${n}`;
    for (let k = 2; ; k++) {
      for (const n of own) if (!used.has(`${n} ${k}`)) return `${n} ${k}`;
    }
  }

  spawnCity(civId: number, x: number, y: number, size = 1): City {
    const idx = this.cityNameIdx[civId] ?? 0;
    this.cityNameIdx[civId] = idx + 1;
    const city: City = {
      id: this.nextCityId++,
      name: this.nextCityName(civId),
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
      disorderTurns: 0,
      tradeRoutes: [],
      pollutionLocal: 0,
      worked: [],
      specialists: { entertainer: 0, taxman: 0, scientist: 0 },
    };
    hydrateCity(city);
    this.cities.push(city);
    const tile = tileAt(this.map, x, y)!;
    if (tile.terrain === 'ocean') tile.terrain = 'grassland';
    // Default placement: order with the fewest entertainers, then food first (arrangeCity).
    arrangeCity(city, this.map);
    this.refreshCityMood(city);
    return city;
  }

  /**
   * Turn stamped on new log lines (play84). Everything End Turn N resolves (research,
   * growth, AI moves, barbarians…) is filed under N + 1: the turn the player first sees it
   * on, matching the HUD turn, the discovery card's date and the turn report. Lines from the
   * player's own actions during a turn keep that turn.
   */
  private endTurnLogTurn: number | null = null;

  logTurn(): number {
    return this.endTurnLogTurn ?? this.turn;
  }

  /** The year of logTurn(): mid End Turn, before the turn advances, the year about to open. */
  logYear(): number {
    return this.endTurnLogTurn != null && this.turn < this.endTurnLogTurn ? this.advanceYear(this.year) : this.year;
  }

  /**
   * Player-facing log line (also the HUD ticker). `at` pins the event to a tile/city
   * so the turn report and log view can jump there; a "(x,y)" in the text is used
   * as a fallback.
   */
  log(text: string, kind: GameLogEntry['kind'] = 'info', at?: LogAt | City | Unit, civIds?: number[], opts?: { tag?: GameLogEntry['tag']; type?: GameLogEntry['type'] }): void {
    const e = this.makeLogEntry(text, kind, at, civIds, opts);
    if (!this.logEntryVisible(e)) return;
    this.logEntries.push(e);
    this.trimLog();
    this.statusMessage = text;
  }

  /**
   * LOG-FOG-ALLOWLIST: a log entry with its structured subject, fixed when it happens:
   * the civs involved (explicit, else the owner of the City/Unit it is pinned to, so a
   * city destroyed later still belongs to its owner at the time), and whether its tile
   * was in the player's view.
   */
  makeLogEntry(text: string, kind: GameLogEntry['kind'], at?: LogAt | City | Unit, civIds?: number[], opts?: { tag?: GameLogEntry['tag']; type?: GameLogEntry['type'] }): GameLogEntry {
    let ids = Game.logCivs(civIds).civIds ?? [];
    if (at && typeof at === 'object' && 'civId' in at) {
      const owner = (at as { civId?: unknown }).civId;
      if (typeof owner === 'number' && Number.isInteger(owner) && owner >= 0 && !ids.includes(owner)) ids = [...ids, owner];
    }
    const pos = Game.logPos(at, text);
    const pid = this.config.playerCivId;
    const t = pos.x !== undefined && pos.y !== undefined ? this.map?.tiles[pos.y]?.[pos.x] : undefined;
    const seen = !!(t as { visible?: Record<number, boolean> } | undefined)?.visible?.[pid];
    return {
      turn: this.logTurn(),
      text,
      kind,
      ...pos,
      ...(ids.length ? { civIds: ids } : {}),
      ...(seen ? { seen: true } : {}),
      ...(opts?.tag ? { tag: opts.tag } : {}),
      ...(opts?.type ? { type: opts.type } : {}),
    };
  }

  /**
   * A global world event (no map position, no one civ): logged like `log` and tagged
   * 'world' so the turn report and notification stack never drop it (WARMING-EVENT-INVISIBLE).
   */
  logWorld(text: string, kind: GameLogEntry['kind'] = 'pollution'): void {
    this.log(text, kind, undefined, undefined, { tag: 'world' });
  }

  /**
   * BARB-ULTIMATUM-REFUSAL-REPORT-LATE: tag the log line just written (if it is `text`). The
   * answer to a barbarian ultimatum is the player's own act, toasted and logged under the
   * turn it happened; tagged 'told' so the next turn report does not re-announce it.
   */
  tagLastLog(text: string, tag: NonNullable<GameLogEntry['tag']>): void {
    const e = this.logEntries[this.logEntries.length - 1];
    if (e && e.text === text) e.tag = tag;
  }

  /** Changed tiles within a player city's work radius. */
  private tilesNearPlayer(tiles: { x: number; y: number }[]): number {
    const pid = this.config.playerCivId;
    const mine = this.cities.filter((c) => c.civId === pid);
    return tiles.filter((t) => mine.some((c) => cheb(this.map, c.x, c.y, t.x, t.y) <= 2)).length;
  }

  /** History-only log line (AI-vs-AI events): does not touch the HUD ticker. */
  logQuiet(text: string, kind: GameLogEntry['kind'] = 'info', at?: LogAt | City | Unit, civIds?: number[]): void {
    const e = this.makeLogEntry(text, kind, at, civIds);
    if (!this.logEntryVisible(e)) return;
    this.logEntries.push(e);
    this.trimLog();
  }

  /**
   * The human knows a civ once they have met it or hold an embassy with it (Marco
   * Polo included). Barbarians are never a diplomatic unknown.
   */
  playerKnowsCiv(civId: number): boolean {
    const pid = this.config.playerCivId;
    if (civId === pid || civId === BARBARIAN_CIV_ID) return true;
    const other = this.civs[civId];
    if (!other || other.isBarbarian) return true;
    const me = this.civs[pid];
    if (!me) return true;
    return (Array.isArray(me.met) && me.met.includes(civId)) || (Array.isArray(me.embassies) && me.embassies.includes(civId));
  }

  /** LOG-FOG-LEAK: a city's internal news (an embassy reports it for a foreign city). */
  static readonly CITY_LOG = /\b(grew to size|grows to size|starved to size|built |must grow|is in civil disorder|restored order|from the queue|cannot continue|Production idle|founded!|needs an Aqueduct|needs a Sewer|cannot feed|cannot support|Sacked|sacked|destroyed by|was destroyed|razed|celebrat|famine|plague|flood|disbanded)/;
  /** Barbarian raid / sighting lines (the named city's tile must be explored). */
  static readonly RAID_LOG = /Barbarian ships sighted off|Barbarians spotted near|Barbarians? (land|uprising)|An uprising!|Barbarians rise in the hills/;

  /**
   * LOG-FOG-ALLOWLIST (b176-16, Overseer's rule): the one test for every log line, new or
   * saved, applied when it is written and again when it is shown (Advisors → Log, the turn
   * report, the ticker). Default hidden: a line shows only when
   *  - it is world news ('victory' lines, 'world' tag), or involves the player's civ; or
   *  - its subject is known well enough for its type:
   *    · city news (growth, builds, Aqueduct cap, disbands, sacks, destruction): an embassy
   *      with the owner at the time;
   *    · advances: an embassy with every civ involved;
   *    · barbarian raids and sightings: the named city's tile (or the spot) explored;
   *    · AI-to-AI diplomacy (meetings, trades, treaties): an embassy with either side;
   *    · another civ's village finds: never;
   *    · combat between others: seen on a tile in view when it happened.
   * An untagged line (no civs) is hidden.
   */
  /**
   * An old untagged line: shown by default. Hidden only when it resolves to news we would not
   * have: a foreign civ (named by civ, adjective, leader or city) we have no embassy with, a
   * dead city with no known owner, or a barbarian / tile line on a tile we have never explored.
   */
  /** An untagged old line that is provably the player's own (You/Our…, our civ or a live city of ours). */
  untaggedIsOurs(e: GameLogEntry): boolean {
    const text = typeof e.text === 'string' ? e.text : '';
    const pid = this.config.playerCivId;
    if (/^(You|Your|Our|We|Us)\b/.test(text)) return true;
    if (Number.isInteger(e.cityId)) {
      const c = this.cities.find((x) => x.id === e.cityId);
      if (c) return c.civId === pid;
    }
    const d = CIVS[pid];
    const words = [d?.name, d?.adjective, this.leaderOf(pid)].filter((w): w is string => !!w && w.length > 2);
    return words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text));
  }

  private untaggedLineVisible(e: GameLogEntry, text: string): boolean {
    const pid = this.config.playerCivId;
    if (e.type === 'hut') return false;
    if (/^(You|Your|Our|We|Us)\b/.test(text)) return true;
    const me = this.civs[pid];
    const embassy = (c: number) => Array.isArray(me?.embassies) && me!.embassies.includes(c);
    const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const named = new Set<number>();
    for (const civ of this.civs) {
      if (!civ || civ.isBarbarian || civ.id === BARBARIAN_CIV_ID) continue;
      const d = CIVS[civ.id];
      const words = [d?.name, d?.adjective, this.leaderOf(civ.id)].filter((w): w is string => !!w && w.length > 2);
      if (words.length && new RegExp(`\\b(${words.map(esc).join('|')})\\b`).test(text)) named.add(civ.id);
    }
    if (named.has(pid)) return true;
    if (Number.isInteger(e.cityId) && !this.cities.some((c) => c.id === e.cityId)) {
      // The city is gone; its name may now belong to someone else's city (Rhodes).
      const same = this.cities.find((c) => text.includes(c.name));
      if (!same || same.civId !== pid) return false;
      return true;
    }
    for (const c of this.cities) if (new RegExp(`\\b${esc(c.name)}\\b`).test(text)) named.add(c.civId);
    if (named.has(pid)) return true;
    const foreign = [...named].filter((c) => c !== pid && c !== BARBARIAN_CIV_ID && !this.civs[c]?.isBarbarian);
    if (foreign.some((c) => !embassy(c))) return false;
    if (/Barbarian|uprising/i.test(text) || Game.RAID_LOG.test(text)) {
      const m = /(?:off|near) ([^(]+?) \(/.exec(text);
      const city = m ? this.cities.find((c) => c.name === m[1]) : undefined;
      const at = city ?? (e.x !== undefined && e.y !== undefined ? { x: e.x, y: e.y } : null);
      if (!at) return true;
      return !!(this.map?.tiles[at.y]?.[at.x] as { explored?: Record<number, boolean> } | undefined)?.explored?.[pid];
    }
    return true;
  }

  logEntryVisible(e: GameLogEntry): boolean {
    const kind = e.kind;
    const text = typeof e.text === 'string' ? e.text : '';
    if (kind === 'victory' || e.tag === 'world') return true;
    const pid = this.config.playerCivId;
    let subj = Array.isArray(e.civIds) ? e.civIds.filter((c) => Number.isInteger(c)) : [];
    // LOG-FOG-STALE-CITYID: an old untagged line resolves by its stored city id (never by the
    // tile, which may hold another city now). A city that no longer exists has no known owner
    // (saves keep no owner history), so the line stays hidden.
    if (!subj.length && Number.isInteger(e.cityId)) {
      const c = this.cities.find((x) => x.id === e.cityId);
      if (c) subj = [c.civId];
    }
    if (subj.includes(pid)) return true;
    // LOG-FOG-UNTAGGED-DEFAULT: most lines saved before #132 carry no civ tags, our own history
    // included. An untagged line shows unless it can be shown to be foreign news.
    if (!subj.length) return e.legacy === true && this.untaggedLineVisible(e, text);
    if (e.type === 'hut') return false;
    const me = this.civs[pid];
    const barb = (c: number) => c === BARBARIAN_CIV_ID || !!this.civs[c]?.isBarbarian;
    const embassy = (c: number) => Array.isArray(me?.embassies) && me!.embassies.includes(c);
    const others = subj.filter((c) => !barb(c));
    // UPRISING-OUT-OF-VIEW-DROPPED: a line whose only subject is the barbarians, pinned to a
    // tile (sighting, landing, uprising), follows the explored-tile rule like a raid.
    const barbOnly = subj.every(barb) && e.x !== undefined && e.y !== undefined;
    if (Game.RAID_LOG.test(text) || barbOnly) {
      const m = /(?:off|near) ([^(]+?) \(/.exec(text);
      const city = m ? this.cities.find((c) => c.name === m[1]) : undefined;
      const at = city ?? (e.x !== undefined && e.y !== undefined ? { x: e.x, y: e.y } : null);
      const t = at ? this.map?.tiles[at.y]?.[at.x] : undefined;
      return !!(t as { explored?: Record<number, boolean> } | undefined)?.explored?.[pid];
    }
    // Wonders are world news (Civ II announces every completed wonder).
    if (kind === 'city' && /^The .+ completed .+ in .+\.$/.test(text)) return true;
    // SHRINK-FOG (b225): a rival city seen losing population (size N → M) is visible news
    // without an embassy too.
    if (kind === 'city' && e.seen === true && /\(size \d+ → \d+\)/.test(text)) return true;
    if (Game.CITY_LOG.test(text) || kind === 'city') return others.length > 0 && others.every(embassy);
    if (kind === 'tech') return others.length > 0 && others.every(embassy);
    // A rival's government (anarchy, order restored): Civ II reports it through an embassy.
    if (/Order restored|Anarchy|now under /.test(text)) return others.length > 0 && others.every(embassy);
    if (kind === 'diplomacy') return others.some(embassy);
    // Combat, destruction and other unit sightings: only on a tile in view when it happened.
    if (kind === 'combat' || kind === 'pollution') return e.seen === true;
    // A foreign landing seen from our side of the fog (AI-DISEMBARK).
    if (kind === 'info' && /\blanded\b/.test(text)) return e.seen === true;
    return false;
  }

  /** Kept for callers that test a line before writing it. */
  logVisibleToPlayer(text: string, kind: GameLogEntry['kind'], at?: LogAt | City | Unit, civIds?: number[]): boolean {
    return this.logEntryVisible(this.makeLogEntry(text, kind, at, civIds));
  }

  /**
   * LOG-DIPLOMACY-HISTORY-LOST: the log keeps a separate budget per kind of news, so a busy
   * stretch of city notices can no longer push first contacts, treaties, wars and battles
   * out. Each bucket holds its own cap; within a bucket the player's own events (tagged with
   * their civ) outlive other civs' news: the oldest untagged line in the bucket's older half
   * goes first (so "Paris was destroyed by the Romans!" stays). Saves keep the same entries.
   */
  static readonly LOG_CAPS: Record<'diplomacy' | 'combat' | 'victory' | 'general', number> = {
    diplomacy: 80,
    combat: 60,
    victory: 30,
    general: 100,
  };

  /** LOG-TURN-SECTION-DROPPED (b212): recent turns the trim leaves whole. */
  static readonly LOG_KEEP_TURNS = 10;

  static logBucket(kind: GameLogEntry['kind'] | undefined): keyof typeof Game.LOG_CAPS {
    return kind === 'diplomacy' || kind === 'combat' || kind === 'victory' ? kind : 'general';
  }

  private trimLog(): void {
    if (!Array.isArray(this.logEntries)) return;
    const pid = this.config.playerCivId;
    const total = Object.values(Game.LOG_CAPS).reduce((a, b) => a + b, 0);
    // LOG-TURN-SECTION-DROPPED (b212): the last LOG_KEEP_TURNS turns are never trimmed while
    // anything older is left (b183 #177 QA: T526-T528 vanished by T529 because routine news of
    // recent turns went before old protected lines). Older entries go oldest-first.
    const cutoff = this.logTurn() - Game.LOG_KEEP_TURNS + 1;
    const isRecent = (e: GameLogEntry) => (e?.turn ?? 0) >= cutoff;
    // The protection holds while the recent turns fit in half a bucket (a flood of one turn's
    // lines still trims oldest-first).
    let guard = true;
    const recent = (e: GameLogEntry) => guard && isRecent(e);
    // Fast path: well under every cap.
    if (this.logEntries.length <= Math.min(...Object.values(Game.LOG_CAPS))) return;
    for (const bucket of Object.keys(Game.LOG_CAPS) as (keyof typeof Game.LOG_CAPS)[]) {
      const cap = Game.LOG_CAPS[bucket];
      let idx = this.logEntries.map((e, k) => (Game.logBucket(e?.kind) === bucket ? k : -1)).filter((k) => k >= 0);
      guard = idx.filter((k) => isRecent(this.logEntries[k]!)).length <= cap / 2;
      while (idx.length > cap) {
        const older = idx.length - Math.floor(cap / 2);
        // The player's own entries and rare global world events (global warming, its
        // warning, nuclear winter) outlast routine lines (CLIMATE-WARNING-LOG-TRIMMED).
        const keep = (e: GameLogEntry) =>
          (Array.isArray(e.civIds) && e.civIds.includes(pid) && e.tag !== 'work') ||
          e.tag === 'world' ||
          // OWN-LOG-GAPS: an old untagged line of ours (pre-#132 saves) outlasts routine news too.
          (e.legacy === true && !(Array.isArray(e.civIds) && e.civIds.length) && e.tag !== 'work' && this.untaggedIsOurs(e));
        // LOG-OWN-LINES-LOST: lines the player can't see go first, then routine news.
        let pick = idx.findIndex((k, n) => n < older && !this.logEntryVisible(this.logEntries[k]!) && !recent(this.logEntries[k]!));
        if (pick < 0) pick = idx.findIndex((k, n) => n < older && !keep(this.logEntries[k]!) && !recent(this.logEntries[k]!));
        // REPORT-LINES-NOT-IN-LOG (b210): never the lines this turn just wrote (they were
        // being dropped as soon as they were logged once old protected lines filled the log).
        // LOG-TURN-SECTION-DROPPED (b212): nor the turn before it (b183 #176 QA: the whole TURN 522
        // section went after the next End Turn while older protected lines stayed).
        if (pick < 0) pick = idx.findIndex((k) => !keep(this.logEntries[k]!) && !recent(this.logEntries[k]!));
        // Only protected lines left: while the whole log is under its total, the bucket may
        // borrow room (our own history is never dropped under the cap).
        // LOG-DIPLOMACY-HISTORY-LOST: but no single kind may flood past the bucket cap
        // (a run of city spam still trims oldest-first within its own kind).
        if (pick < 0) {
          const counts = new Map<string, number>();
          for (const k of idx) { const kd = String(this.logEntries[k]!.kind); counts.set(kd, (counts.get(kd) ?? 0) + 1); }
          const flood = [...counts].find(([, c]) => c > cap)?.[0];
          if (flood !== undefined) pick = idx.findIndex((k) => String(this.logEntries[k]!.kind) === flood && !recent(this.logEntries[k]!));
          if (pick < 0 && this.logEntries.length <= total) break;
        }
        // Then oldest-first by entry, protected or not, but never the last two turns.
        if (pick < 0) pick = idx.findIndex((k) => !recent(this.logEntries[k]!));
        if (pick < 0) break;
        this.logEntries.splice(idx[pick]!, 1);
        idx = this.logEntries.map((e, k) => (Game.logBucket(e?.kind) === bucket ? k : -1)).filter((k) => k >= 0);
      }
    }
    // Belt: never more than the sum of the caps.
    // Borrowed room is given back first, so diplomacy/combat/victory never pay for it.
    guard = this.logEntries.filter(isRecent).length <= total / 2;
    while (this.logEntries.length > total) {
      let k = this.logEntries.findIndex((e) => Game.logBucket(e?.kind) === 'general' && !recent(e));
      if (k < 0) k = this.logEntries.findIndex((e) => !recent(e));
      if (k < 0) break;
      this.logEntries.splice(k, 1);
    }
  }

  /** Log to the ticker when the player is among `civIds`, else history only. */
  logFor(text: string, kind: GameLogEntry['kind'], at: LogAt | City | Unit, civIds: number[]): void {
    if (civIds.includes(this.config.playerCivId)) this.log(text, kind, at, civIds);
    else this.logQuiet(text, kind, at, civIds);
  }

  static logCivs(civIds?: number[]): { civIds?: number[] } {
    if (!civIds) return {};
    const ids = [...new Set(civIds.filter((c) => Number.isInteger(c) && c >= 0))];
    return ids.length ? { civIds: ids } : {};
  }

  /**
   * "Chinese Catapult" — nation adjective + unit name; "French veteran Legion" for veterans.
   * VETERAN-MARKER-PROSE (b188): report and log prose spells the word out; only compact unit
   * badges (the odds chip, map shields) keep Civ II's '*'.
   */
  unitLabel(u: Unit): string {
    const adj = CIVS[u.civId]?.adjective ?? 'Unknown';
    return `${adj} ${u.veteran ? 'veteran ' : ''}${this.getUnitType(u.typeId).name}`;
  }

  static logPos(at: unknown, text: string): { x?: number; y?: number; cityId?: number } {
    if (at && typeof at === 'object' && 'x' in at && 'y' in at) {
      const o = at as { x: number; y: number; cityId?: number; worked?: unknown; id?: number };
      if (Number.isFinite(o.x) && Number.isFinite(o.y)) {
        const cityId = o.cityId ?? (Array.isArray(o.worked) ? o.id : undefined);
        return cityId !== undefined ? { x: o.x, y: o.y, cityId } : { x: o.x, y: o.y };
      }
    }
    const m = /\((\d+),\s*(\d+)\)/.exec(text);
    if (m) return { x: Number(m[1]), y: Number(m[2]) };
    return {};
  }

  /** Record a player-facing city loss (capture/revolt) that must stay visible. */
  notePlayerCityLoss(message: string, kind: GameLogEntry['kind'] = 'combat', at?: City): void {
    this.log(message, kind, at, [this.config.playerCivId]);
    this.playerCityLossAlerts.push(message);
    // POSTGAME-ELIMINATION-NO-SCREEN: remember the city that was the player's last one.
    const pid = this.config.playerCivId;
    if (at && !this.cities.some((c) => Number(c.civId) === pid)) {
      const owner = Number(at.civId);
      this.playerLastCityLost = { name: at.name, ...(owner !== pid && this.cities.includes(at) ? { civId: owner } : {}) };
    }
    // Stale "repelled" combat panel must not outrank the city-lost notice.
    this.lastCombatFeedback = null;
  }

  /**
   * Log combat + stage Oak & Brass combat-feedback panel when the player is involved.
   * The log line names both nations ("Chinese Catapult defeated Roman Spearman (3 units
   * lost)") and is tagged with both civ ids and the tile, so the turn report can list
   * every attack on the player. Pass the units (before removal) to name them.
   */
  recordCombat(
    result: CombatResult,
    attackerCivId: number,
    defenderCivId: number,
    at?: LogAt,
    detail?: { attacker?: Unit; defender?: Unit; stackLost?: number; stackNames?: string[] }
  ): void {
    const player = this.config.playerCivId;
    const playerInvolved = attackerCivId === player || defenderCivId === player;
    this.lastCombatAt = at ? { x: at.x, y: at.y } : null;
    if (detail?.attacker && detail.defender) {
      // DEATH-NOTICE-LOCATION (b178): a notice that one of our units died says where.
      const ours = (result.defenderDied && defenderCivId === player) || (result.attackerDied && attackerCivId === player);
      const where = ours && at ? this.combatPlaceLabel(at.x, at.y) : '';
      result.log = this.combatLogText(result, detail.attacker, detail.defender, detail.stackLost ?? 0, where, detail.stackNames);
    }
    const civIds = [attackerCivId, defenderCivId];
    this.noteCasualties(result, attackerCivId, defenderCivId, at, detail);
    if (playerInvolved) {
      // COMBAT-STATUS-MISMATCH: status ticker + combat panel share the same resolution string
      this.log(result.log, 'combat', at, civIds);
      this.combatFeedbackSeq += 1;
      this.lastCombatFeedback = {
        ...result.feedback,
        log: result.log,
        attackerWins: result.attackerWins,
        defenderDied: result.defenderDied,
        attackerDied: result.attackerDied,
        seq: this.combatFeedbackSeq,
        attackerCivId,
        defenderCivId,
        ...(at ? { at: { x: at.x, y: at.y } } : {}),
      };
      if (attackerCivId === player) {
        this.playerAttackFeedbackQueue.push(this.lastCombatFeedback);
        if (this.playerAttackFeedbackQueue.length > 6) this.playerAttackFeedbackQueue.shift();
      }
    } else {
      // LOG-FOG-LEAK: a battle between two other powers (barbarians included) is news only
      // when the player sees it happen (Civ II reports no unseen AI battles). Peace score
      // still counts it.
      this.lastBattleTurn = this.turn;
      const pos = at ? { x: at.x, y: at.y } : undefined;
      const seen = !!pos && !!this.map?.tiles[pos.y]?.[pos.x]?.visible?.[player];
      // Keep history without stomping HUD / player combat-feedback readout
      if (seen) this.logQuiet(result.log, 'combat', at, civIds);
    }
  }

  /** The last turn any two powers fought (peace score), seen or not. */
  declare lastBattleTurn?: number;

  /** Tally combat deaths, all civs, for the Defense Minister and casualty timeline (never throws). */
  noteCasualties(
    result: CombatResult,
    attackerCivId: number,
    defenderCivId: number,
    at?: LogAt,
    detail?: { attacker?: Unit; defender?: Unit; stackLost?: number }
  ): void {
    try {
      if (!Array.isArray(this.casualties)) this.casualties = [];
      const x = at?.x ?? detail?.defender?.x ?? -1;
      const y = at?.y ?? detail?.defender?.y ?? -1;
      const push = (civId: number, lost: Unit | undefined, foe: Unit | undefined, byCivId: number, n: number) => {
        if (!lost || n <= 0) return;
        // CASUALTY-DATE-BEHIND (b176-6): AI-phase losses are dated like their log lines (the
        // turn the player sees them), not the turn that just ended.
        this.casualties.push({
          turn: this.logTurn(),
          year: this.logYear(),
          civId,
          typeId: lost.typeId,
          x,
          y,
          byCivId,
          n,
          unit: this.unitLabel(lost),
          enemy: foe ? this.unitLabel(foe) : '',
        });
      };
      if (result.defenderDied) push(defenderCivId, detail?.defender, detail?.attacker, attackerCivId, 1 + (detail?.stackLost ?? 0));
      if (result.attackerDied) push(attackerCivId, detail?.attacker, detail?.defender, defenderCivId, 1);
      if (this.casualties.length > 400) this.casualties.splice(0, this.casualties.length - 400);
    } catch {
      /* reports only */
    }
  }

  /** "in Rome" / "near Rome" / "far from any known city": the one place label for every player-facing line. */
  /** Where the last barbarian spawn landed (its news line names a city, not a tile). */
  lastBarbSpot: { x: number; y: number } | null = null;

  combatPlaceLabel(x: number, y: number, exclude?: City | null): string {
    const here = this.cityAt(x, y);
    if (here && here !== exclude) return `in ${here.name}`;
    // DEATH-TOAST-NEAR-CITY (b181): 'near' the nearest city the player knows (owns or has
    // explored), however far; raw coordinates only when no city is known at all.
    const p = this.config.playerCivId;
    let best: City | null = null;
    let bd = Infinity;
    // PLACE-LABEL-SINGLE-SOURCE (b188): only cities that still stand (a razed one has left
    // this.cities; `exclude` drops one about to go), never raw coordinates while one is known.
    for (const c of this.cities) {
      if (c === exclude) continue;
      if (c.civId !== p && !tileAt(this.map, c.x, c.y)?.explored[p]) continue;
      // GOTO-NEAR-WRONG-CITY (b198): Chebyshev ties (3 east vs 3 diagonal) went to whichever
      // city came first; break them by real (Euclidean) distance so the closer one is named.
      const d = cheb(this.map, c.x, c.y, x, y) + dist2(this.map, c.x, c.y, x, y) / 1e6;
      if (d < bd) { bd = d; best = c; }
    }
    return best ? `near ${best.name}` : 'far from any known city';
  }

  /** Nation-named combat line (see recordCombat). */
  combatLogText(result: CombatResult, attacker: Unit, defender: Unit, stackLost: number, where = '', stackNames?: string[]): string {
    const a = this.unitLabel(attacker);
    const d = this.unitLabel(defender);
    const stack = `${where ? ` ${where}` : ''}${stackLost > 0 ? ` (${stackLost + 1} units lost${stackNames?.length ? `: ${stackLostList([this.getUnitType(defender.typeId).name, ...stackNames])}` : ''})` : ''}`;
    // COMBAT-PROMOTED-AMBIGUOUS: "(promoted)" after the loser's name read as if the dead unit
    // was promoted; name the winner instead ("…; the Artillery is now a veteran").
    const promoted = (u: Unit) => `; ${promotedClause(this.getUnitType(u.typeId).name, u.civId === this.config.playerCivId ? 'your' : 'the')}`;
    if (result.attackerWins && result.defenderDied) {
      return `${a} defeated ${d}${stack}${result.veteranGained ? promoted(attacker) : ''}.`;
    }
    if (result.attackerWins) return `${a} ${result.log.includes('bombed') ? 'bombed' : 'damaged'} ${d}.`;
    if (result.attackerDied) {
      const defPromoted = result.defenderPromoted ?? /is now a veteran|are now veterans|defender promoted/.test(result.log);
      return `${d} repelled ${a}${where ? ` ${where}` : ''}${defPromoted ? promoted(defender) : ''}.`;
    }
    return `${a} vs ${d}: ${result.log}`;
  }

  /** The player's current era, for era music (PRES-18). */
  musicEra(): string {
    return civEra(this.playerCiv);
  }

  get playerCiv(): CivState {
    return this.civs[this.config.playerCivId]!;
  }

  unitAt(x: number, y: number, civId?: number): Unit | undefined {
    x = wrapX(this.map, x);
    return this.units.find(
      (u) =>
        u.x === x &&
        u.y === y &&
        u.embarkedOn === null &&
        (civId === undefined || u.civId === civId)
    );
  }

  unitsAt(x: number, y: number): Unit[] {
    x = wrapX(this.map, x);
    return this.units.filter((u) => u.x === x && u.y === y && u.embarkedOn === null);
  }

  /** Position index for cityAt (cities never move; rebuilt when the array changes). */
  private cityIndex: { ref: City[]; len: number; map: Map<number, City> } | null = null;

  cityAt(x: number, y: number): City | undefined {
    x = wrapX(this.map, x);
    const cs = this.cities;
    let ix = this.cityIndex;
    if (!ix || ix.ref !== cs || ix.len !== cs.length) {
      const map = new Map<number, City>();
      for (const c of cs) {
        const k = c.y * 65536 + c.x;
        if (!map.has(k)) map.set(k, c);
      }
      ix = this.cityIndex = { ref: cs, len: cs.length, map };
    }
    const hit = ix.map.get(y * 65536 + x);
    if (hit && hit.x === x && hit.y === y) return hit;
    if (hit) {
      // Stale entry (a city object was swapped in place): fall back and re-index.
      this.cityIndex = null;
      return cs.find((c) => c.x === x && c.y === y);
    }
    return undefined;
  }

  selectedUnit(): Unit | null {
    const units = Array.isArray(this.units) ? this.units : [];
    return units.find((u) => u.id === this.selectedUnitId) ?? null;
  }

  selectedCity(): City | null {
    const cities = Array.isArray(this.cities) ? this.cities : [];
    return cities.find((c) => c.id === this.selectedCityId) ?? null;
  }

  getUnitType(id: string) {
    return UNIT_TYPES.find((u) => u.id === id)!;
  }

  /** Base moves + tech extras (e.g. Mobile Warfare → tanks). */
  unitMaxMoves(civId: number, typeId: string): number {
    const ut = this.getUnitType(typeId);
    const civ = this.civs[civId];
    let extra = civ ? techExtraMoves(civ, typeId) : 0;
    // Beacon of the Straits: +1 move for ships.
    if (ut.domain === 'sea' && this.hasWonder(civId, 'lighthouse')) extra += 1;
    // Horizon Fleet (Magellan's Expedition): +2 moves for ships (WON-22).
    if (ut.domain === 'sea' && this.hasWonder(civId, 'magellan')) extra += 2;
    return ut.moves + extra;
  }

  /**
   * Moves this unit gets at turn start. Civ II: damaged land and sea units move
   * in proportion to remaining HP (land ≥ 1, sea ≥ 2 or full if smaller).
   */
  unitMoveAllowance(unit: Unit): number {
    const full = this.unitMaxMoves(unit.civId, unit.typeId);
    const ut = this.getUnitType(unit.typeId);
    if (ut.domain === 'air' || unit.maxHp <= 0 || unit.hp >= unit.maxHp) return full;
    const scaled = Math.floor((full * unit.hp) / unit.maxHp);
    const floor = ut.domain === 'sea' ? Math.min(full, 2) : 1;
    return Math.max(floor, Math.min(full, scaled));
  }

  /**
   * Keys ("x,y") of every tile inside an enemy zone of control for `civId`:
   * tiles adjacent to a land unit of a civ at war with it.
   */
  enemyZocTiles(civId: number): Set<string> {
    const out = new Set<string>();
    const civ = this.civs[civId];
    if (!civ) return out;
    for (const u of this.units) {
      if (u.civId === civId || u.embarkedOn !== null) continue;
      if (this.getUnitType(u.typeId).domain !== 'land') continue;
      const other = this.civs[u.civId];
      if (!other || !areAtWar(civ, other)) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx || dy) out.add(`${wrapX(this.map, u.x + dx)},${u.y + dy}`);
        }
      }
    }
    return out;
  }

  /**
   * Both tiles lie in an enemy zone of control (same rule as enemyZocTiles, without
   * building the whole set: moveUnit asks this once per step).
   */
  private bothInEnemyZoc(civId: number, fx: number, fy: number, tx: number, ty: number): boolean {
    const civ = this.civs[civId];
    if (!civ) return false;
    let from = false;
    let to = false;
    const war = new Map<number, boolean>();
    for (const u of this.units) {
      if (u.civId === civId || u.embarkedOn !== null) continue;
      const nf = !from && cheb(this.map, u.x, u.y, fx, fy) === 1;
      const nt = !to && cheb(this.map, u.x, u.y, tx, ty) === 1;
      if (!nf && !nt) continue;
      if (this.getUnitType(u.typeId).domain !== 'land') continue;
      let atWar = war.get(u.civId);
      if (atWar === undefined) {
        const other = this.civs[u.civId];
        atWar = !!other && areAtWar(civ, other);
        war.set(u.civId, atWar);
      }
      if (!atWar) continue;
      if (nf) from = true;
      if (nt) to = true;
      if (from && to) return true;
    }
    return false;
  }

  /** Tile is adjacent to an enemy (at-war) land unit — i.e. inside its zone of control. */
  inEnemyZoc(civId: number, x: number, y: number): boolean {
    return this.enemyZocTiles(civId).has(`${x},${y}`);
  }

  /**
   * Civ II zone of control: a land unit may not step from one enemy-ZOC tile
   * directly to another, unless entering its own city or a tile holding its own units.
   * Envoys/caravans (ignoreZoc) and non-land units are exempt.
   * Pass a precomputed `zoc` set (enemyZocTiles) when checking many steps.
   */
  zocBlocks(unit: Unit, fx: number, fy: number, tx: number, ty: number, zoc?: Set<string>): boolean {
    const ut = this.getUnitType(unit.typeId);
    if (ut.domain !== 'land' || ut.ignoreZoc) return false;
    if (zoc) {
      if (!zoc.has(`${fx},${fy}`) || !zoc.has(`${tx},${ty}`)) return false;
    } else if (!this.bothInEnemyZoc(unit.civId, fx, fy, tx, ty)) return false;
    const city = this.cityAt(tx, ty);
    if (city && city.civId === unit.civId) return false;
    const friendly = this.units.some(
      (u) => u.x === tx && u.y === ty && u.civId === unit.civId && u.id !== unit.id && u.embarkedOn === null
    );
    return !friendly;
  }

  /**
   * Movement-point cost of one step. Land: terrain cost (hills/forest/swamp 2,
   * mountains 3); road→road (cities count as roads) and river→river 1/3; rail→rail free.
   * Sea / air always 1.
   */
  stepCost(unit: Unit, fx: number, fy: number, tx: number, ty: number): number {
    const ut = this.getUnitType(unit.typeId);
    if (ut.domain !== 'land') return 1;
    return landStepCost(
      tileAt(this.map, fx, fy)!,
      tileAt(this.map, tx, ty)!,
      !!this.cityAt(fx, fy),
      !!this.cityAt(tx, ty),
      !!ut.allTerrainAsRoad
    );
  }

  /**
   * Partial-move rule (Civ II): a unit that can pay for a step, or still has its full
   * moves, always makes it. With fewer move points than the terrain costs it may try:
   * the step succeeds with chance movesLeft / cost (see stepSucceeds). This is the
   * "could it try" test (no roll).
   */
  canAffordStep(unit: Unit, cost: number): boolean {
    return unit.movesLeft > 1e-6;
  }

  /** Chance (0..1) that a step costing `cost` succeeds with the unit's moves left. */
  stepChance(unit: Unit, cost: number): number {
    if (unit.movesLeft <= 1e-6) return 0;
    if (unit.movesLeft + 1e-6 >= cost) return 1;
    if (unit.movesLeft + 1e-6 >= this.unitMoveAllowance(unit)) return 1;
    return Math.max(0, Math.min(1, unit.movesLeft / cost));
  }

  /** Roll the partial-move step with game.rng (a failed try forfeits the moves left). */
  stepSucceeds(unit: Unit, cost: number): boolean {
    const p = this.stepChance(unit, cost);
    if (p >= 1) return true;
    if (p > 0 && this.rng.next() < p) return true;
    unit.movesLeft = 0;
    return false;
  }

  /**
   * Recompute fog of war. A civ's vision depends only on its own units and cities, so
   * a plain move passes its `civId` and skips every other civ (perf: this runs on
   * every step; large maps spent ~20% of endTurn here).
   */
  refreshVision(onlyCivId?: number): void {
    for (const civ of this.civs) {
      if (onlyCivId !== undefined && civ.id !== onlyCivId) continue;
      // Perf: dead / unseated roster slots have nothing to reveal (called on every move).
      if (civ.isBarbarian || (!civ.alive && civ.id !== this.config.playerCivId)) continue;
      clearVisibility(this.map, civ.id);
      // Civ II's AI plays with a wider view than the human (it effectively knows the map);
      // AI units keep a 2-tile sight so its scouting and war planning keep their pace.
      const aiSight = civ.id !== this.config.playerCivId;
      for (const u of this.units.filter((x) => x.civId === civ.id && x.embarkedOn === null)) {
        const r = this.unitVision(u.typeId);
        revealAround(this.map, civ.id, u.x, u.y, aiSight ? Math.max(2, r) : r);
      }
      for (const c of this.cities.filter((x) => x.civId === civ.id)) {
        // Cities see radius 2 (the whole 5×5 around the centre, Civ II city sight).
        revealAround(this.map, civ.id, c.x, c.y, CITY_SIGHT, true);
      }
      if (civ.id === this.config.playerCivId) {
        for (const c of this.cities) if (c.civId !== civ.id && this.map.tiles[c.y]?.[c.x]?.visible[civ.id]) this.noteCitySeen(c);
      }
    }
  }

  /** BARB-CITY-NO-LABEL: remember what the player sees of a city (fogged labels use it). */
  noteCitySeen(city: City): void {
    const s = city.seen;
    if (s && s.civId === city.civId && s.size === city.size && s.turn === this.turn) return;
    city.seen = { civId: city.civId, size: city.size, turn: this.turn };
  }

  /** Civ II sight: 1 tile for most units; 2 for aircraft and the ships/Spies flagged `vision`. */
  unitVision(typeId: string): number {
    const ut = this.getUnitType(typeId);
    return ut.vision ?? (ut.domain === 'air' ? 2 : 1);
  }

  /**
   * Can `civId` see unit `u`? Its tile must be in view, and a submerged Submarine shows
   * only to civs with a unit or city next to it (Civ II).
   */
  unitVisibleTo(u: Unit, civId: number): boolean {
    if (u.civId === civId) return true;
    const t = tileAt(this.map, u.x, u.y);
    if (!t || !t.visible[civId]) return false;
    if (!this.getUnitType(u.typeId).submerged || this.cityAt(u.x, u.y)) return true;
    const near = (x: number, y: number) => cheb(this.map, x, y, u.x, u.y) <= 1;
    return (
      this.units.some((o) => o.civId === civId && near(o.x, o.y)) ||
      this.cities.some((c) => c.civId === civId && near(c.x, c.y))
    );
  }

  /** False only for a submerged Submarine that `civId` has not detected (see unitVisibleTo). */
  subDetectedBy(u: Unit, civId: number): boolean {
    if (!this.getUnitType(u.typeId).submerged) return true;
    return this.unitVisibleTo(u, civId);
  }

  /**
   * LOAD-CAMERA (QA repro153): after a Load, the view goes to the player's first unit that
   * needs orders, else the capital, else any own city or unit.
   */
  focusPlayerHome(): void {
    const pid = this.config.playerCivId;
    const u = this.units.find((x) => x.civId === pid && x.embarkedOn === null && this.unitNeedsOrders(x));
    const cap = this.cities.find((c) => c.civId === pid && c.buildings.includes('palace'));
    const c = cap ?? this.cities.find((x) => x.civId === pid);
    const any = this.units.find((x) => x.civId === pid);
    const t = u ?? c ?? any;
    if (!t) return;
    this.cameraX = t.x;
    this.cameraY = t.y;
  }

  /** A saved camera is worth restoring when it looks at the player's own cities or units. */
  cameraNearPlayer(range = 6): boolean {
    const pid = this.config.playerCivId;
    const cx = Math.round(this.cameraX);
    const cy = Math.round(this.cameraY);
    const near = (x: number, y: number) => cheb(this.map, cx, cy, x, y) <= range;
    return this.cities.some((c) => c.civId === pid && near(c.x, c.y)) || this.units.some((u) => u.civId === pid && near(u.x, u.y));
  }

  centerOnPlayer(): void {
    const u = this.units.find((x) => x.civId === this.config.playerCivId);
    const c = this.cities.find((x) => x.civId === this.config.playerCivId);
    const t = u ?? (c ? { x: c.x, y: c.y } : { x: 0, y: 0 });
    this.cameraX = t.x;
    this.cameraY = t.y;
  }

  /**
   * Map click. `preferCity` = name-tag / city-sprite hit — never combat.
   * Stack tiles cycle units; city opens via preferCity, View City, or empty city tile.
   */
  selectTile(x: number, y: number, opts?: { preferCity?: boolean; unitId?: number }): void {
    x = wrapX(this.map, x);
    const pid = this.config.playerCivId;
    const tile = tileAt(this.map, x, y);
    if (!tile) return;
    if (!tile.explored[pid]) {
      // TRIREME-DOTS-UNEXPLORED: a move dot drawn on an unexplored tile is a real move (Civ II
      // lets units sail or walk into the unknown); the path follows the real terrain.
      const u = this.selectedUnit();
      if (u && u.civId === pid && u.movesLeft > 0 && this.pendingTradeUnitId === null && this.moveAttackHints(u).move.some((m) => m.x === x && m.y === y)) {
        this.tryMoveOrAttack(u, x, y);
      }
      return;
    }

    // Trade route destination pick
    if (this.pendingTradeUnitId !== null) {
      const caravan = this.units.find((u) => u.id === this.pendingTradeUnitId);
      const dest = this.cityAt(x, y);
      if (caravan && dest) {
        this.finishTradeRoute(caravan, dest);
      } else {
        this.log('Select a city as trade destination.', 'info', undefined, [this.config.playerCivId]);
      }
      return;
    }

    const myUnits = this.unitsAt(x, y)
      .filter((u) => u.civId === pid && u.embarkedOn === null)
      .sort((a, b) => a.id - b.id);
    const city = this.cityAt(x, y);
    const playerCity = city && city.civId === pid ? city : null;

    // Name tag / city sprite: select+open player city; never attack from label
    if (opts?.preferCity) {
      if (playerCity) {
        this.selectedCityId = playerCity.id;
        this.selectedUnitId = null;
        this.screen = 'city';
      }
      // Foreign city label: soft-select tile only (no combat)
      return;
    }

    // Stack click: cycle units; keep city id for View City but do not auto-open
    if (myUnits.length) {
      if (opts?.unitId && myUnits.some((u) => u.id === opts.unitId)) {
        const cur = myUnits.findIndex((u) => u.id === this.selectedUnitId);
        const hit = myUnits.findIndex((u) => u.id === opts.unitId);
        if (this.selectedUnitId === opts.unitId && myUnits.length > 1) {
          this.selectedUnitId = myUnits[(hit + 1) % myUnits.length]!.id;
        } else if (cur >= 0 && myUnits[cur]!.x === x && myUnits[cur]!.y === y && myUnits.length > 1) {
          this.selectedUnitId = myUnits[(cur + 1) % myUnits.length]!.id;
        } else {
          this.selectedUnitId = opts.unitId;
        }
      } else {
        const cur = myUnits.findIndex((u) => u.id === this.selectedUnitId);
        if (cur >= 0 && myUnits.length > 1) {
          this.selectedUnitId = myUnits[(cur + 1) % myUnits.length]!.id;
        } else {
          this.selectedUnitId = myUnits[0]!.id;
        }
      }
      this.selectedCityId = playerCity ? playerCity.id : null;
      sfxUnitSelect();
      return;
    }

    if (playerCity) {
      this.selectedCityId = playerCity.id;
      this.selectedUnitId = null;
      this.screen = 'city';
      return;
    }

    const unit = this.selectedUnit();
    if (unit && unit.civId === pid && unit.movesLeft > 0) {
      this.tryMoveOrAttack(unit, x, y);
    }
  }

  /** Reachable move tiles + adjacent attack targets for destination tints. */
  moveAttackHints(unit: Unit): { move: { x: number; y: number }[]; attack: { x: number; y: number }[] } {
    const move: { x: number; y: number }[] = [];
    const attack: { x: number; y: number }[] = [];
    const budget = unit.movesLeft;
    if (budget <= 0) return { move, attack };
    const ut = this.getUnitType(unit.typeId);
    const dirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
    ];
    // Aboard a ship: landing tiles, plus beach assaults for Landing Corps.
    if (unit.embarkedOn !== null && ut.domain === 'land') {
      const ship = this.units.find((u) => u.id === unit.embarkedOn);
      if (ship) move.push(...this.unloadTargets(ship));
      if (ut.amphibious) {
        for (const [dx, dy] of dirs) {
          const nx = wrapX(this.map, unit.x + dx);
          const ny = unit.y + dy;
          const t = tileAt(this.map, nx, ny);
          if (!t || !isLand(t)) continue;
          const ec = this.cityAt(nx, ny);
          if (this.unitsAt(nx, ny).some((u) => u.civId !== unit.civId) || (ec && ec.civId !== unit.civId)) attack.push({ x: nx, y: ny });
        }
      }
      return { move, attack };
    }

    // Attack: adjacent hostiles (always, if we have moves)
    for (const [dx, dy] of dirs) {
      const nx = wrapX(this.map, unit.x + dx);
      const ny = unit.y + dy;
      if (!inMap(this.map, nx, ny)) continue;
      const enemy = this.unitsAt(nx, ny).find((u) => u.civId !== unit.civId && !u.embarkedOn);
      const ec = this.cityAt(nx, ny);
      if (enemy || (ec && ec.civId !== unit.civId)) {
        attack.push({ x: nx, y: ny });
      }
    }

    // Reachable tiles this turn: same step cost, partial-move rule and ZOC as moveUnit.
    const full = this.unitMoveAllowance(unit);
    const zoc = this.enemyZocTiles(unit.civId);
    const seen = new Map<string, number>();
    const q: { x: number; y: number; left: number }[] = [{ x: unit.x, y: unit.y, left: budget }];
    seen.set(`${unit.x},${unit.y}`, budget);
    while (q.length) {
      const cur = q.shift()!;
      for (const [dx, dy] of dirs) {
        const nx = wrapX(this.map, cur.x + dx);
        const ny = cur.y + dy;
        if (!inMap(this.map, nx, ny)) continue;
        const enemy = this.unitsAt(nx, ny).find((u) => u.civId !== unit.civId && !u.embarkedOn);
        const ec = this.cityAt(nx, ny);
        if (enemy || (ec && ec.civId !== unit.civId)) continue;
        if (!this.canUnitEnter(unit, nx, ny)) continue;
        if (this.zocBlocks(unit, cur.x, cur.y, nx, ny, zoc)) continue;
        const cost = this.stepCost(unit, cur.x, cur.y, nx, ny);
        // Civ II partial moves: any move points left allow a try (full moves always succeed).
        const canPay = cur.left > 1e-6 || cur.left + 1e-6 >= full;
        if (!canPay) continue;
        if (this.coastBlocked(unit, nx, ny)) continue;
        const left = Math.max(0, cur.left - cost);
        const k = `${nx},${ny}`;
        const prev = seen.get(k);
        if (prev !== undefined && prev >= left) continue;
        if (prev === undefined) move.push({ x: nx, y: ny });
        seen.set(k, left);
        if (left > 1e-6 && ut.domain !== 'sea' && isOcean(tileAt(this.map, nx, ny)!)) continue; // boarding ends move
        if (left > 1e-6) q.push({ x: nx, y: ny, left });
      }
    }
    return { move, attack };
  }


  canUnitEnter(unit: Unit, x: number, y: number): boolean {
    x = wrapX(this.map, x);
    const tile = tileAt(this.map, x, y)!;
    const ut = this.getUnitType(unit.typeId);
    const city = this.cityAt(x, y);
    if (ut.domain === 'sea') {
      if (isOcean(tile)) return true;
      if (city && isCoastal(this.map, city.x, city.y)) return true;
      return false;
    }
    if (ut.domain === 'air') {
      // Fly anywhere (fuel limits range), but never into a foreign city (Civ II: aircraft
      // cannot capture or park in enemy cities; allied cities are friendly bases).
      return !city || city.civId === unit.civId || this.alliedWith(unit.civId, city.civId);
    }
    // land
    if (isLand(tile) || city) return true;
    // embark onto friendly transport
    const transport = this.unitsAt(x, y).find((u) => {
      if (u.civId !== unit.civId) return false;
      const cap = this.getUnitType(u.typeId).transport ?? 0;
      if (!cap) return false;
      const cargo = Array.isArray(u.cargo) ? u.cargo : (u.cargo = []);
      return cap > cargo.length;
    });
    return !!transport;
  }

  /**
   * PEACE-BORDER-BLOCK-SILENT: the player's last Goto that stopped short, with the
   * reason (the UI toasts it after ordering the move and clears it). Transient: never
   * saved, and left undefined until a block happens (so new and loaded games match).
   */
  declare lastMoveBlock?: { unitId: number; reason: string } | null;

  /**
   * Last UI/engine arrival that wants a follow-up choice: an Envoy/Agent that entered a
   * foreign city (open the spy menu) or a Caravan/Freight in a city (trade route /
   * help wonder). The UI reads and clears it. Not persisted.
   */
  pendingArrival: {
    unitId: number;
    cityId: number;
    kind: 'spy' | 'caravan' | 'spy-unit';
    targetUnitId?: number;
    /** Spy only: where it stood before stepping in (Keep moving puts it back). */
    from?: { x: number; y: number; moves: number };
  } | null = null;

  /**
   * "Keep moving" in the mission dialog (Civ II): the Envoy/Agent does not enter the
   * city after all — it goes back to the tile it came from with the moves it had.
   */
  withdrawSpy(unitId: number, from: { x: number; y: number; moves: number }): boolean {
    const u = this.units.find((x) => x.id === unitId);
    const city = u ? this.cityAt(u.x, u.y) : undefined;
    if (!u || !city || city.civId === u.civId) return false;
    if (cheb(this.map, u.x, u.y, from.x, from.y) !== 1) return false;
    if (this.unitsAt(from.x, from.y).some((o) => o.civId !== u.civId)) return false;
    u.x = from.x;
    u.y = from.y;
    u.movesLeft = from.moves;
    this.refreshVision(u.civId);
    return true;
  }

  tryMoveOrAttack(unit: Unit, x: number, y: number): boolean {
    x = wrapX(this.map, x);
    const ut = this.getUnitType(unit.typeId);
    const hostile = this.hostileUnitsAt(unit, x, y);
    const enemy = hostile[0];
    const city = this.cityAt(x, y);
    const foreignCity = city && city.civId !== unit.civId ? city : undefined;
    // Allied cities are open to our units (Civ II): only non-allied cities are targets.
    const enemyCity = foreignCity && !this.alliedWith(unit.civId, foreignCity.civId) ? foreignCity : undefined;
    const adjacent = cheb(this.map, x, y, unit.x, unit.y) <= 1;

    // Envoy/Agent next to a lone foreign unit: bribe / sabotage it (Civ II unit missions).
    if (ut.spy && !foreignCity && adjacent && enemy && unit.movesLeft > 0 && unit.embarkedOn === null) {
      if (hostile.length === 1 || unit.civId !== this.config.playerCivId) {
        this.clearGoto(unit);
        this.pendingArrival = { unitId: unit.id, cityId: -1, kind: 'spy-unit', targetUnitId: enemy.id };
        return true;
      }
      if (unit.civId === this.config.playerCivId) this.log('Only a lone unit can be bribed or sabotaged.', 'spy', { x, y }, [unit.civId]);
      return false;
    }

    // Spy actions on foreign city: step in, then the mission dialog acts.
    // Stepping in costs a move like any other step (no free hops in and out).
    if (ut.spy && foreignCity && adjacent) {
      const enemyCity = foreignCity;
      if (unit.movesLeft <= 0) return false;
      this.clearGoto(unit);
      const from = { x: unit.x, y: unit.y, moves: unit.movesLeft };
      unit.x = x;
      unit.y = y;
      unit.movesLeft = Math.max(0, Math.round((unit.movesLeft - 1) * 3) / 3);
      unit.fortified = false;
      this.refreshVision(unit.civId);
      this.checkContacts(unit);
      this.pendingArrival = { unitId: unit.id, cityId: enemyCity.id, kind: 'spy', from };
      return true;
    }

    // Caravans walk into foreign cities to trade (garrisons do not stop merchants).
    if (ut.caravan && foreignCity && adjacent) {
      if (unit.movesLeft <= 0) return false;
      this.clearGoto(unit);
      unit.x = x;
      unit.y = y;
      unit.movesLeft = Math.max(0, Math.round((unit.movesLeft - 1) * 3) / 3);
      this.refreshVision(unit.civId);
      this.checkContacts(unit);
      this.noteArrival(unit);
      return true;
    }

    // Air bombard from range
    if (ut.domain === 'air' && (enemy || (enemyCity && enemyCity.civId !== unit.civId))) {
      return this.tryAirAction(unit, x, y);
    }

    if (enemy || (enemyCity && enemyCity.civId !== unit.civId)) {
      return this.tryAttack(unit, x, y);
    }
    // Cargo picks its landing tile next to the ship.
    if (unit.embarkedOn !== null && ut.domain === 'land') {
      return adjacent ? this.disembarkUnit(unit, x, y) : false;
    }
    const ok = this.moveUnitAlongPath(unit, x, y);
    if (ok && this.units.includes(unit)) this.noteArrival(unit);
    return ok;
  }

  /** Caravan/spy arrival bookkeeping: offer the follow-up (or do the pre-chosen one). */
  noteArrival(unit: Unit): void {
    const ut = this.getUnitType(unit.typeId);
    const city = this.cityAt(unit.x, unit.y);
    if (!city) return;
    const pid = this.config.playerCivId;
    // An AI unit arriving during End Turn must not wipe the player's pending choice.
    const setPending = (pa: NonNullable<Game['pendingArrival']>) => {
      const cur = this.pendingArrival;
      if (cur && unit.civId !== pid && this.units.some((u) => u.id === cur.unitId && u.civId === pid)) return;
      this.pendingArrival = pa;
    };
    if (ut.spy && city.civId !== unit.civId) {
      setPending({ unitId: unit.id, cityId: city.id, kind: 'spy' });
      return;
    }
    if (!ut.caravan) return;
    const action = unit.arrivalAction ?? null;
    unit.arrivalAction = null;
    const opts = this.caravanOptions(unit);
    if (action === 'trade' && opts.trade.ok) {
      // CARAVAN-GOTO-WONDER-PROMPT (Civ II): a player's Caravan/Freight sent to open a route
      // that arrives in a city building a wonder asks first (Help Wonder or the route).
      if (!(unit.civId === pid && opts.wonder.ok)) {
        this.establishTradeRoute(unit);
        return;
      }
    } else if (action === 'wonder' && opts.wonder.ok) {
      this.helpWonder(unit);
      return;
    }
    if (opts.trade.ok || opts.wonder.ok || opts.market.ok) {
      setPending({ unitId: unit.id, cityId: city.id, kind: 'caravan' });
      if (unit.civId === this.config.playerCivId) {
        const choices = [
          opts.trade.ok ? 'Establish trade route' : '',
          opts.market.ok ? 'Enter marketplace' : '',
          opts.wonder.ok ? 'Help build wonder' : '',
        ]
          .filter(Boolean)
          .join(' or ');
        this.log(`${ut.name} arrived in ${city.name}: ${choices}?`, 'city', city, [unit.civId]);
      }
    }
  }

  /**
   * Shared A* path for move / Goto. Tiles with foreign units or cities are blocked
   * except as the goal. `optimistic` (Goto): unexplored tiles count as open land
   * (cost 1) — the unit re-paths when they are revealed.
   */
  findUnitPath(unit: Unit, gx: number, gy: number, opts?: { optimistic?: boolean }) {
    const ut = this.getUnitType(unit.typeId);
    const zoc = this.enemyZocTiles(unit.civId);
    const civ = unit.civId;
    const optimistic = !!opts?.optimistic && !this.civs[civ]?.isBarbarian;
    const unknown = (t: { explored: boolean[] }) => optimistic && !t.explored[civ];
    gx = wrapX(this.map, gx);
    // The Trireme's coast rule (Seafaring / Lighthouse lift it).
    const coastRule = ut.domain === 'sea' && !!ut.coastalOnly && !techOpenOcean(this.civs[civ]!) && !this.hasWonder(civ, 'lighthouse');
    // GOTO-SEA-WANDER: findPath lets any unit onto its goal tile (attacks, cities), so a known
    // open-sea goal was accepted, previewed and only failed on the last step. The player's
    // coast-only ship is refused it up front ("No route").
    const goalTile = tileAt(this.map, gx, gy);
    if (coastRule && civ === this.config.playerCivId && goalTile && goalTile.explored[civ] && isOcean(goalTile) && !this.nearLand(gx, gy)) return [];
    // GOTO-SEA-WANDER: an unexplored tile is a guess. For a coast-only ship a guess with no
    // known land beside it is likely open sea it may not enter; at cost 1 the plan kept
    // betting on the nearest unseen gap, and each reveal sent the ship further along the
    // coast and back (b176-8: an Eridu Trireme looping round the city for a tile 2 east).
    // Such guesses cost more, so known coastal water and guesses along the known coast win
    // (1.5: on 362 synthetic coasts it cut the wandering turns most; dearer guesses made the
    // ship swing between both ends of a coast instead).
    const knownLandBeside = (x: number, y: number): boolean => {
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const n = tileAt(this.map, wrapX(this.map, x + dx), y + dy);
          if (n && n.explored[civ] && !isOcean(n)) return true;
        }
      return false;
    };
    return findPath(
      this.map,
      unit.x,
      unit.y,
      gx,
      gy,
      (t) => {
        if (unknown(t)) return true;
        if (!this.canUnitEnter(unit, t.x, t.y)) return false;
        if (coastRule) {
          // Stay near coast unless Seafaring. The player's goal too (strict coast rule);
          // AI planners may still aim a Trireme at an open-sea tile.
          const goalOk = unit.civId !== this.config.playerCivId && t.x === gx && t.y === gy;
          if (isOcean(t) && !this.nearLand(t.x, t.y) && !goalOk) {
            return false;
          }
        }
        const c = this.cityAt(t.x, t.y);
        const alliedCity = !!c && this.alliedWith(unit.civId, c.civId);
        const occ = this.unitsAt(t.x, t.y).find((u) => u.civId !== unit.civId && !(alliedCity && this.alliedWith(unit.civId, u.civId)));
        if (occ) return false;
        return !(c && !alliedCity && !(ut.spy || ut.caravan) && !(t.x === gx && t.y === gy));
      },
      (t, from) => {
        if (unknown(t)) return coastRule && !knownLandBeside(t.x, t.y) ? SEA_GUESS_COST : 1;
        if (ut.domain === 'sea' || ut.domain === 'air') return 1;
        // Rail is free in play; give it a tiny path cost so A* still prefers short routes.
        return Math.max(
          0.05,
          landStepCost(from, t, !!this.cityAt(from.x, from.y), !!this.cityAt(t.x, t.y), !!ut.allTerrainAsRoad)
        );
      },
      // ZOC is judged against current unit positions; Goto re-checks each step.
      (from, to) => !this.zocBlocks(unit, from.x, from.y, to.x, to.y, zoc)
    );
  }

  /**
   * GOTO-ZOC-NO-ROUTE (b181): no route exists, but one would without zones of control —
   * the unit is pinned between enemy units (Civ II: no step from one enemy-adjacent tile to
   * another), not cut off by terrain or borders.
   */
  routeBlockedOnlyByZoc(unit: Unit, gx: number, gy: number): boolean {
    if (this.findUnitPath(unit, gx, gy, { optimistic: true }).length) return false;
    const zoc = this.zocBlocks;
    this.zocBlocks = () => false;
    try {
      return this.findUnitPath(unit, gx, gy, { optimistic: true }).length > 0;
    } finally {
      this.zocBlocks = zoc;
    }
  }

  moveUnitAlongPath(unit: Unit, gx: number, gy: number): boolean {
    gx = wrapX(this.map, gx);
    const ut = this.getUnitType(unit.typeId);
    // Manual pathing cancels Goto
    this.clearGoto(unit);
    const path = this.findUnitPath(unit, gx, gy);
    if (!path.length) {
      if (cheb(this.map, gx, gy, unit.x, unit.y) === 1) {
        const ok = this.moveUnit(unit, gx, gy);
        if (ok && unit.civId === this.config.playerCivId) sfxUnitMove(unit.typeId);
        return ok;
      }
      return false;
    }
    let moved = false;
    while (unit.movesLeft > 0 && path.length) {
      if (ut.domain === 'air' && unit.fuel <= 0) break;
      const step = path.shift()!;
      if (!this.moveUnit(unit, step.x, step.y)) break;
      moved = true;
      if (!this.units.includes(unit) || unit.embarkedOn !== null) break;
    }
    if (moved && unit.civId === this.config.playerCivId) sfxUnitMove(unit.typeId);
    return moved;
  }

  hasActiveGoto(unit: Unit): boolean {
    return unit.orders === 'goto' && (unit.gotoPath?.length ?? 0) > 0;
  }

  /**
   * GOTO-SILENT-DROP: a player's Goto that ends for a reason other than arrival or the
   * player's own new order is named in the log ("Settlers' Goto to (12,8) stopped: …"),
   * like the #115 'stopped' lines. Call before clearGoto. True when a line was logged.
   */
  noteGotoDropped(unit: Unit, why: string): boolean {
    if (unit.civId !== this.config.playerCivId || !this.hasActiveGoto(unit)) return false;
    const goal = unit.gotoPath![unit.gotoPath!.length - 1]!;
    const name = this.getUnitType(unit.typeId).name;
    this.log(`${name.endsWith('s') ? `${name}'` : `${name}'s`} Goto ${this.combatPlaceLabel(goal.x, goal.y)} ${why}.`, 'info', unit);
    return true;
  }

  /**
   * GOTO-STOP-WORDING-UNEVEN (b202): every Goto stop reads the b200 way: "Spearman stopped
   * 2 tiles short of its Goto near Rome: it cannot cross water without a ship."
   */
  gotoStopLine(unit: Unit, goal: { x: number; y: number } | null | undefined, why: string | null | undefined, fallback: string): string {
    const name = this.getUnitType(unit.typeId).name;
    let r = (why ?? '').trim().replace(/\.$/, '');
    if (r.startsWith(`${name} `)) r = `it ${r.slice(name.length + 1)}`;
    if (!goal || (goal.x === unit.x && goal.y === unit.y)) return `${name} ${fallback} ${this.combatPlaceLabel(unit.x, unit.y)}${r ? `: ${r}` : ''}.`;
    const n = cheb(this.map, goal.x, goal.y, unit.x, unit.y);
    return `${name} stopped ${n} tile${n === 1 ? '' : 's'} short of its Goto ${this.combatPlaceLabel(goal.x, goal.y)}: ${r || 'the way is blocked'}.`;
  }

  clearGoto(unit: Unit): void {
    if (unit.gotoPath) unit.gotoPath = null;
    if (unit.orders === 'goto') unit.orders = 'none';
    delete unit.gotoLen;
    delete unit.gotoBest;
    delete unit.gotoStall;
    delete unit.gotoTurn;
    delete unit.gotoLen0;
    delete unit.gotoFar;
    delete unit.gotoGoal;
  }

  /**
   * Civ-style Goto: path to tile, spend moves this turn, persist waypoints across turns.
   * The goal may be a foreign/enemy city or unit (the last step attacks, captures,
   * enters as a spy/caravan, or stops alongside when not at war) or an unexplored tile.
   */
  /**
   * GOTO-UNKNOWN-LANDMASS (b176 T130: a Warrior's Goto to an unexplored tile off its island was
   * refused at once, "No route"): Civ II accepts a Goto into the unknown. When no way is known,
   * the unit goes to the reachable tile nearest the goal and gives up there if none has turned
   * up. Only explored tiles (and unexplored ones, taken as open) are read: nothing leaks.
   * Null when the goal is explored, the unit is not a land unit, or it is already there.
   */
  gotoStandIn(unit: Unit, gx: number, gy: number): { x: number; y: number } | null {
    const map = this.map;
    gx = wrapX(map, gx);
    const goal = tileAt(map, gx, gy);
    const civ = unit.civId;
    if (!goal || goal.explored[civ] || this.civs[civ]?.isBarbarian) return null;
    if (this.getUnitType(unit.typeId).domain !== 'land' || unit.embarkedOn !== null) return null;
    const ok = (x: number, y: number) => {
      const t = tileAt(map, x, y);
      if (!t) return false;
      if (!t.explored[civ]) return true;
      if (!this.canUnitEnter(unit, x, y)) return false;
      const c = this.cityAt(x, y);
      if (c && c.civId !== civ) return false;
      return !this.unitsAt(x, y).some((u) => u.civId !== civ);
    };
    // Steps to the goal, then straight-line distance (the shore facing it, not a corner).
    const dist = (x: number, y: number) => {
      const ax = Math.abs(dxw(map, x, gx));
      const ay = Math.abs(gy - y);
      return Math.max(ax, ay) * 10000 + ax * ax + ay * ay;
    };
    const seen = new Set<number>([unit.y * map.width + unit.x]);
    const queue: [number, number][] = [[unit.x, unit.y]];
    let best: { x: number; y: number; d: number } = { x: unit.x, y: unit.y, d: dist(unit.x, unit.y) };
    while (queue.length) {
      const [x, y] = queue.shift()!;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = wrapX(map, x + dx);
          const ny = y + dy;
          if (ny < 0 || ny >= map.height) continue;
          const k = ny * map.width + nx;
          if (seen.has(k) || !ok(nx, ny)) continue;
          seen.add(k);
          queue.push([nx, ny]);
          const d = dist(nx, ny);
          if (d < best.d) best = { x: nx, y: ny, d };
        }
    }
    return best.x === unit.x && best.y === unit.y ? null : { x: best.x, y: best.y };
  }

  /**
   * GOTO-WATER-BOARD-HINT (b177-5): Goto never plans a sea crossing (faithful), but a land
   * unit refused one is told how to cross when an own ship with room is near.
   */
  boardHint(unit: Unit): string {
    const ship = this.units.find((s) => {
      if (s.civId !== unit.civId || s.id === unit.id) return false;
      const room = this.getUnitType(s.typeId).transport ?? 0;
      return room > (s.cargo?.length ?? 0) && cheb(this.map, s.x, s.y, unit.x, unit.y) <= 3;
    });
    return ship ? ` Move onto the ${this.getUnitType(ship.typeId).name} ${this.combatPlaceLabel(ship.x, ship.y)} to board.` : '';
  }

  setGoto(unit: Unit, gx: number, gy: number): boolean {
    gx = wrapX(this.map, gx);
    if (gx === unit.x && gy === unit.y) return false;
    if (!inMap(this.map, gx, gy)) return false;
    const adjacent = cheb(this.map, gx, gy, unit.x, unit.y) === 1;
    const foreignUnit = this.unitsAt(gx, gy).some((u) => u.civId !== unit.civId);
    const foreignCity = this.cityAt(gx, gy);
    const hostileGoal = foreignUnit || (!!foreignCity && foreignCity.civId !== unit.civId);
    if (hostileGoal && adjacent) {
      this.clearGoto(unit);
      return this.gotoFinalStep(unit, gx, gy);
    }
    // GOTO-ENDS-IN-CITY (b176-9): a land unit sent onto open sea (no ship with room there)
    // walked to the nearest coast, here into Babylon, and stopped without a word. Civ II
    // refuses such an order, so do we, and say why. (Sea the player cannot see now may have
    // been land when last seen: that Goto runs and reports where it was blocked.)
    const ut0 = this.getUnitType(unit.typeId);
    const goalTile = this.map.tiles[gy]?.[gx];
    if (ut0.domain === 'land' && goalTile && isOcean(goalTile) && Array.isArray(goalTile.visible) && goalTile.visible[unit.civId] && !this.cityAt(gx, gy) && !this.canUnitEnter(unit, gx, gy)) {
      if (unit.civId === this.config.playerCivId) {
        const msg = `${ut0.name} cannot cross water without a ship.${this.boardHint(unit)}`;
        this.log(msg, 'info', unit);
        this.statusMessage = msg;
      }
      return false;
    }
    // Then GOTO-UNKNOWN-LANDMASS / GOTO-SEA-WANDER: a known open-sea goal for a coast-only ship has no
    // path (findUnitPath refuses it); an unexplored goal with no way known runs to a stand-in.
    let path = this.findUnitPath(unit, gx, gy, { optimistic: true });
    let far: { x: number; y: number } | undefined;
    if (!path.length) {
      // GOTO-UNKNOWN-LANDMASS: an unexplored goal with no way known yet is still an order.
      const s = this.gotoStandIn(unit, gx, gy);
      if (s) {
        path = this.findUnitPath(unit, s.x, s.y, { optimistic: true });
        far = { x: gx, y: gy };
      }
    }
    if (!path.length) {
      this.log('No path to that tile.', 'info', undefined, [unit.civId]);
      // SETTLER-GOTO-SILENT-DROP: the refusal is said, not only logged.
      if (unit.civId === this.config.playerCivId) this.statusMessage = `${ut0.name}: no route to a spot ${this.combatPlaceLabel(gx, gy)}.${ut0.domain === 'land' ? this.boardHint(unit) : ''}`;
      return false;
    }
    unit.fortified = false;
    unit.fortifyTurns = 0;
    this.clearActivity(unit);
    unit.orders = 'goto';
    unit.gotoPath = path;
    delete unit.gotoLen;
    delete unit.gotoBest;
    delete unit.gotoStall;
    delete unit.gotoTurn;
    unit.gotoLen0 = path.length;
    if (far) unit.gotoFar = far;
    else delete unit.gotoFar;
    unit.gotoGoal = { x: gx, y: gy };
    this.noteKnownFoes(unit);
    const name = UNIT_TYPES.find((t) => t.id === unit.typeId)!.name;
    // SETTLER-GOTO-TOO-CLOSE (b178): warn when the order is given, not only on arrival.
    let tooClose = '';
    // GOTO-FOUNDCITY-WORDING (b224): a move order is not a founding order: no city-spacing rule.
    if (false && ut0.settler && unit.civId === this.config.playerCivId && !this.cityAt(gx, gy) && this.tooCloseToCity(gx, gy) && !this.settlerJobTile(gx, gy)) {
      tooClose = ` ${this.tooCloseReason(gx, gy)}`;
      this.statusMessage = `${name}: ${this.tooCloseReason(gx, gy)}`;
    }
    this.log(`${name} ordered to Goto ${this.combatPlaceLabel(gx, gy)}.${tooClose}`, 'info', { x: gx, y: gy }, [unit.civId]);
    const moved = this.advanceGoto(unit);
    if (moved && unit.civId === this.config.playerCivId) sfxUnitMove(unit.typeId);
    return true;
  }

  /**
   * Final Goto step into a tile holding foreign units / a foreign city: spies and
   * caravans enter, units at war attack or capture, others stop alongside.
   */
  gotoFinalStep(unit: Unit, x: number, y: number): boolean {
    x = wrapX(this.map, x);
    const ut = this.getUnitType(unit.typeId);
    const city = this.cityAt(x, y);
    const occ = this.unitsAt(x, y).find((u) => u.civId !== unit.civId);
    const ownerId = occ?.civId ?? city?.civId;
    if (ownerId === undefined || ownerId === unit.civId) return this.moveUnit(unit, x, y);
    if ((ut.spy || ut.caravan) && city && !(occ && occ.civId !== city.civId)) {
      return this.tryMoveOrAttack(unit, x, y);
    }
    const mine = this.civs[unit.civId]!;
    const theirs = this.civs[ownerId];
    const atWar = !!theirs && (theirs.isBarbarian || ownerId === BARBARIAN_CIV_ID || areAtWar(mine, theirs));
    if (atWar && ut.attack > 0) return this.tryMoveOrAttack(unit, x, y);
    if (unit.civId === this.config.playerCivId) {
      const what = city ? city.name : `the ${CIVS[ownerId]?.adjective ?? 'foreign'} unit`;
      this.log(
        ut.attack > 0
          ? `${ut.name} is next to ${what}. Attack it directly to declare war.`
          : `${ut.name} arrived next to ${what}.`,
        'info',
        unit
      );
    }
    return false;
  }

  /** Spend remaining moves along stored Goto path; clear on arrive / block. */
  advanceGoto(unit: Unit): boolean {
    if (unit.orders !== 'goto' || !unit.gotoPath?.length) {
      // GOTO-SILENT-DROP: a Goto order left without a route says so.
      if (unit.orders === 'goto' && unit.civId === this.config.playerCivId) {
        const nm = this.getUnitType(unit.typeId).name;
        this.log(`${nm.endsWith('s') ? `${nm}'` : `${nm}'s`} Goto was cancelled: it had no route left.`, 'info', unit);
      }
      this.clearGoto(unit);
      return false;
    }
    const ut = this.getUnitType(unit.typeId);
    const goal = unit.gotoPath[unit.gotoPath.length - 1]!;
    const gotoAim = unit.gotoGoal ? { ...unit.gotoGoal } : { x: goal.x, y: goal.y };
    let moved = false;
    let repaths = 0;
    const repath = (avoid?: { x: number; y: number }): boolean => {
      // MOVE-INTO-UNEXPLORED (b): re-planning costs no moves. Requiring moves left dropped
      // the order whenever the last step of a turn revealed water on the planned route.
      if (repaths++ >= 3) return false;
      const retry = this.findUnitPath(unit, goal.x, goal.y, { optimistic: true });
      if (!retry.length) return false;
      if (avoid && retry[0]!.x === avoid.x && retry[0]!.y === avoid.y && retry.length > 1) return false;
      unit.gotoPath = retry;
      return true;
    };
    while (unit.movesLeft > 0 && unit.gotoPath?.length) {
      if (ut.domain === 'air' && unit.fuel <= 0) break;
      const step = unit.gotoPath[0]!;
      const final = unit.gotoPath.length === 1;
      const occ = this.unitsAt(step.x, step.y).find((u) => u.civId !== unit.civId);
      const fcity = this.cityAt(step.x, step.y);
      if (occ || (fcity && fcity.civId !== unit.civId)) {
        if (final) {
          this.clearGoto(unit);
          if (this.gotoFinalStep(unit, step.x, step.y)) moved = true;
          return moved;
        }
        const why = this.stepBlockReason(unit, step.x, step.y);
        if (repath(step)) continue;
        this.clearGoto(unit);
        this.log(this.gotoStopLine(unit, gotoAim, why, 'Goto interrupted'), 'info', unit);
        if (unit.civId === this.config.playerCivId) this.lastMoveBlock = { unitId: unit.id, reason: why ?? 'The way is blocked.' };
        break;
      }
      if (!this.moveUnit(unit, step.x, step.y, { keepGoto: true })) {
        // Zones of control shift and fog lifts as units move: re-path toward the goal.
        const blockedNow = !this.canAffordStep(unit, this.stepCost(unit, unit.x, unit.y, step.x, step.y));
        if (blockedNow && !this.zocBlocks(unit, unit.x, unit.y, step.x, step.y) && this.canUnitEnter(unit, step.x, step.y)) {
          break; // just out of moves for this terrain: continue next turn
        }
        const why = this.stepBlockReason(unit, step.x, step.y);
        if (repath(step)) continue;
        this.clearGoto(unit);
        this.log(this.gotoStopLine(unit, gotoAim, why, 'Goto blocked'), 'info', unit);
        if (unit.civId === this.config.playerCivId) this.lastMoveBlock = { unitId: unit.id, reason: why ?? 'No way through.' };
        break;
      }
      moved = true;
      // Boarding a ship, capturing a city or dying clears the order mid-path
      // (P0: gotoPath is null here — never shift it).
      if (!unit.gotoPath || !this.units.includes(unit)) break;
      unit.gotoPath.shift();
      // Newly revealed terrain on the planned route: re-path.
      const revealedBad = unit.gotoPath.some(
        (p) =>
          tileAt(this.map, p.x, p.y)!.explored[unit.civId] &&
          !this.canUnitEnter(unit, p.x, p.y) &&
          !(p.x === goal.x && p.y === goal.y)
      );
      if (revealedBad) {
        if (!repath()) {
          this.clearGoto(unit);
          this.log(this.gotoStopLine(unit, gotoAim, 'no route there: the way turned out to be water', 'Goto blocked'), 'info', unit);
          if (unit.civId === this.config.playerCivId) this.lastMoveBlock = { unitId: unit.id, reason: `No land route to a spot ${this.combatPlaceLabel(goal.x, goal.y)}: the way turned out to be water.` };
          break;
        }
      }
      if (unit.civId === this.config.playerCivId && unit.gotoPath?.length && this.checkOrderInterrupt(unit)) break;
    }
    if (unit.orders === 'goto' && unit.gotoPath?.length && this.gotoGivesUp(unit, moved)) {
      const line = this.gotoGiveUpLine(unit, gotoAim ?? goal, ut.domain === 'sea');
      this.clearGoto(unit);
      const why = ut.domain === 'sea' ? `No coastal way to a spot ${this.combatPlaceLabel(goal.x, goal.y)} has turned up through the unexplored waters.` : `No way to a spot ${this.combatPlaceLabel(goal.x, goal.y)} has turned up through the unexplored land.`;
      // GOTO-GIVEUP-MSG-HIDDEN: tagged with the owner so the turn report and ticker show it.
      this.log(line, 'info', unit, [unit.civId]);
      if (unit.civId === this.config.playerCivId) this.lastMoveBlock = { unitId: unit.id, reason: why };
      return moved;
    }
    if (unit.orders === 'goto' && (!unit.gotoPath || unit.gotoPath.length === 0) && unit.gotoFar) {
      // GOTO-UNKNOWN-LANDMASS: as far as it could go toward an unexplored goal; if a way has
      // turned up on the way it goes on, else the order is given up and said.
      const f = unit.gotoFar;
      const on = this.findUnitPath(unit, f.x, f.y, { optimistic: true });
      if (on.length) {
        unit.gotoPath = on;
        delete unit.gotoFar;
        return this.advanceGoto(unit) || moved;
      }
      this.clearGoto(unit);
      this.log(`${ut.name} gave up its Goto ${this.combatPlaceLabel(f.x, f.y)}: no way there has turned up through the unexplored land.`, 'info', unit, [unit.civId]);
      if (unit.civId === this.config.playerCivId) this.lastMoveBlock = { unitId: unit.id, reason: `No way to a spot ${this.combatPlaceLabel(f.x, f.y)} has turned up through the unexplored land.` };
      return moved;
    }
    if (unit.orders === 'goto' && (!unit.gotoPath || unit.gotoPath.length === 0)) {
      unit.gotoPath = null;
      unit.orders = 'none';
      // ARRIVE-NO-SIGHTED-ALERT: a Goto that ends beside new enemies says so, like a stop.
      let sighted = '';
      if (unit.civId === this.config.playerCivId && this.units.includes(unit)) {
        const known = new Set(unit.knownFoes ?? []);
        const foes = this.enemiesNear(unit.civId, unit.x, unit.y, 2);
        const fresh = foes.find((o) => !known.has(o.id) && this.isThreatTo(o, unit)) ?? foes.find((o) => !known.has(o.id));
        unit.knownFoes = [...new Set([...known, ...foes.map((o) => o.id)])].slice(-40);
        if (fresh) sighted = ` ${CIVS[fresh.civId]?.adjective ?? 'Enemy'} ${this.getUnitType(fresh.typeId).name} sighted ${this.combatPlaceLabel(fresh.x, fresh.y)}.`;
      }
      // SETTLER-ARRIVED-TOO-CLOSE (b178): a Settler that reaches a tile it cannot found on
      // (a city within 1 tile) says why, instead of a bare "arrived".
      let why = '';
      // GOTO-FOUNDCITY-WORDING (b224): arriving is not founding; the Found City button says why.
      if (false && ut.settler && unit.civId === this.config.playerCivId && this.units.includes(unit) && !this.cityAt(unit.x, unit.y) && this.tooCloseToCity(unit.x, unit.y) && !this.settlerJobTile(unit.x, unit.y)) {
        why = ` ${this.tooCloseReason(unit.x, unit.y)}`;
      }
      // GOTO-ARRIVED-SHORT / GOTO-ARRIVAL-NO-CITY (b200): "arrived" only on the goal tile, and
      // the line names the place; a Goto whose path ended short says so and why.
      const goal = unit.gotoGoal;
      delete unit.gotoGoal;
      const short = goal && this.units.includes(unit) && (goal.x !== unit.x || goal.y !== unit.y) ? cheb(this.map, goal.x, goal.y, unit.x, unit.y) : 0;
      if (short > 0 && goal) {
        const held = this.cityAt(goal.x, goal.y);
        const foe = this.unitsAt(goal.x, goal.y).find((o) => o.civId !== unit.civId);
        const reason = held && held.civId !== unit.civId
          ? `${held.name} is not ours`
          : foe
            ? `a ${CIVS[foe.civId]?.adjective ?? 'foreign'} ${this.getUnitType(foe.typeId).name} holds the tile`
            : this.canUnitEnter(unit, goal.x, goal.y) ? 'no way on was found' : 'the tile cannot be entered';
        this.log(`${ut.name} stopped ${short} tile${short === 1 ? '' : 's'} short of its Goto ${this.combatPlaceLabel(goal.x, goal.y)}: ${reason}.${sighted}`, sighted ? 'combat' : 'info', unit, [unit.civId]);
      } else {
        const place = this.units.includes(unit) ? ` ${this.combatPlaceLabel(unit.x, unit.y)}` : '';
        this.log(`${ut.name} arrived at destination${place}.${why}${sighted}`, sighted ? 'combat' : 'info', unit);
      }
      if (this.units.includes(unit)) this.noteArrival(unit);
    }
    return moved;
  }

  /**
   * GOTO-UNEXPLORED-WANDERS: Goto plans optimistically through unexplored tiles (Civ II) and
   * re-plans as they are revealed. When the hoped-for land keeps turning out to be water, each
   * step reveals a longer way round: the unit walks on while its route never gets shorter —
   * on an island it walked the whole coast for dozens of turns, never arriving. Counted once
   * per turn the unit moved: a route that runs through the unknown, is no shorter than at
   * the end of the last turn, and leaves the unit no nearer the goal than it has been is a
   * stalled turn; GOTO_GIVE_UP_TURNS of them in a row and the
   * order is given up (with a message). A detour that really closes in (the route shrinks
   * every turn) and any route over known land are always followed to the end.
   */
  private gotoGivesUp(unit: Unit, moved: boolean): boolean {
    if (unit.gotoTurn === this.turn || !moved) return false;
    const path = unit.gotoPath ?? [];
    const throughUnknown = path.some((p) => !tileAt(this.map, p.x, p.y)?.explored[unit.civId]);
    // Steps to the goal along both axes, the short way round a round world.
    const goal = path[path.length - 1];
    const d = goal ? Math.abs(dxw(this.map, unit.x, goal.x)) + Math.abs(goal.y - unit.y) : 0;
    // GOTO-GIVEUP-STALL-RESETS (b205): progress is a new best distance to the goal, nothing
    // else. Circling an island coast shortened the route or crossed known tiles every few
    // turns, and each of those reset the count (0,1,0,1,2,3,0…), so neither the "still
    // looking" line nor the give-up ever fired. A turn that does not beat the best so far
    // counts; only a new best resets it. The give-up below still needs an unexplored route.
    const best = unit.gotoBest ?? Infinity;
    unit.gotoStall = unit.gotoLen !== undefined && d >= best ? (unit.gotoStall ?? 0) + 1 : 0;
    unit.gotoLen = path.length;
    unit.gotoBest = Math.min(unit.gotoBest ?? Infinity, d);
    unit.gotoTurn = this.turn;
    // GOTO-SEA-WANDER (b176-8: Eridu Trireme, "2 turns" → Goto(11) → Goto(14)): a coast-only
    // ship's route through unseen water that has grown to three times what was ordered (and
    // past a short detour) is a guess that keeps failing — the goal is likely open sea it may
    // never enter. It gives up instead of touring the coast. A route over known water is
    // always followed.
    const ut = this.getUnitType(unit.typeId);
    if (throughUnknown && ut.domain === 'sea' && ut.coastalOnly && unit.gotoLen0 && path.length > Math.max(SEA_DETOUR_MIN, SEA_DETOUR_FACTOR * unit.gotoLen0)) return true;
    if (unit.gotoStall < GOTO_GIVE_UP_TURNS || !throughUnknown) return false;
    // GOTO-GIVEUP-REACHABLE: a stall alone is not proof. Walking round an unexplored inlet or
    // channel looks exactly like circling an island from the unit's side (the route stays
    // as long and the unit drifts away from the goal for as long as the inlet is deep), so
    // no turn count tells them apart. A land unit whose goal is on its own landmass always
    // has a way there; it keeps following the coast and arrives (as before #123).
    // GOTO-NEVER-RESOLVES (b203): the same-landmass exemption is not forever. QA watched a
    // unit keep its Goto 12 turns through unexplored land with no word; after twice the
    // stall limit with no progress at all it stops and says so.
    // It keeps going (it always has a way there) but reports, once, that it is stuck.
    if (goal && this.sameLandmass(unit, goal.x, goal.y)) {
      if (unit.gotoStall === GOTO_GIVE_UP_TURNS * 2) {
        const n = cheb(this.map, goal.x, goal.y, unit.x, unit.y);
        this.log(`${this.getUnitType(unit.typeId).name} is ${n} tile${n === 1 ? '' : 's'} short of its Goto ${this.combatPlaceLabel(goal.x, goal.y)}: no progress in ${unit.gotoStall} turns through the unexplored land; still looking for a way round.`, 'info', unit, [unit.civId]);
      }
      return false;
    }
    return true;
  }

  /** The give-up line for a stalled Goto, in the "stopped N tiles short" form. */
  gotoGiveUpLine(unit: Unit, goal: { x: number; y: number }, sea: boolean): string {
    const turns = unit.gotoStall ?? GOTO_GIVE_UP_TURNS;
    const why = `${sea ? 'no coastal way there has turned up through the unexplored waters' : 'no way there has turned up through the unexplored land'} (${turns} turns without progress)`;
    return this.gotoStopLine(unit, goal, why, 'gave up its Goto');
  }

  /** A land unit standing on land, with the goal on the same landmass (always walkable). */
  private sameLandmass(unit: Unit, gx: number, gy: number): boolean {
    if (this.getUnitType(unit.typeId).domain !== 'land') return false;
    const here = continentId(this.map, unit.x, unit.y);
    return here >= 0 && here === continentId(this.map, gx, gy);
  }

  /**
   * Strict coast rule: a coast-only ship (Trireme) may not sail onto open sea (no land
   * next to it) unless its civ knows Seafaring or owns the Lighthouse (Beacon).
   * Applies to the player's ships (see below).
   */
  coastBlocked(unit: Unit, x: number, y: number): boolean {
    const ut = this.getUnitType(unit.typeId);
    if (ut.domain !== 'sea' || !ut.coastalOnly) return false;
    // Like Civ II's Trireme risk (human only), the rule binds the player; the AI's naval
    // planner keeps its own coast logic (aiNaval) and its Triremes never sink.
    if (unit.civId !== this.config.playerCivId) return false;
    const civ = this.civs[unit.civId];
    if (!civ || techOpenOcean(civ) || this.hasWonder(unit.civId, 'lighthouse')) return false;
    const t = tileAt(this.map, x, y);
    if (!t || !isOcean(t)) return false;
    return !this.nearLand(x, y);
  }

  /**
   * PEACE-BORDER-BLOCK-SILENT: plain-words reason a step onto (x, y) fails for this
   * unit, or null when nothing in the rules stops it (out of moves aside). Used so a
   * blocked Goto or key step says why instead of only "Goto blocked at (x,y).".
   * A peace treaty never bars entering the partner's lands (their troops are asked to
   * withdraw instead, see aiDiplo); only its units and cities are off limits.
   */
  stepBlockReason(unit: Unit, x: number, y: number): string | null {
    x = wrapX(this.map, x);
    if (!inMap(this.map, x, y)) return 'That is the edge of the world.';
    const ut = this.getUnitType(unit.typeId);
    const city = this.cityAt(x, y);
    const civName = (id: number) => (id === BARBARIAN_CIV_ID ? 'barbarians' : CIVS[id]?.name ?? 'foreigners');
    const treatyWith = (id: number): string | null => {
      const mine = this.civs[unit.civId];
      const theirs = this.civs[id];
      if (!mine || !theirs || theirs.isBarbarian || areAtWar(mine, theirs)) return null;
      if (ensureDiplo(this).treaties[`${Math.min(unit.civId, id)}-${Math.max(unit.civId, id)}`] === 'peace') return 'peace treaty';
      if (mine.ceasefires?.some((c) => c.id === id)) return 'cease-fire';
      return null;
    };
    const foe = this.unitsAt(x, y).find((u) => u.civId !== unit.civId && !this.alliedWith(unit.civId, u.civId));
    if (foe) {
      const pact = treatyWith(foe.civId);
      if (pact) return `Our ${pact} with the ${civName(foe.civId)} forbids attacking their units.`;
      return `${foe.civId === BARBARIAN_CIV_ID ? 'Barbarian' : CIVS[foe.civId]?.adjective ?? 'Foreign'} units stand in the way.`;
    }
    if (city && city.civId !== unit.civId && !this.alliedWith(unit.civId, city.civId)) {
      const pact = treatyWith(city.civId);
      if (pact) return `Our ${pact} with the ${civName(city.civId)} forbids entering ${city.name}.`;
    }
    if (!this.canUnitEnter(unit, x, y)) {
      if (ut.domain === 'land') return `${ut.name} cannot cross water without a ship.`;
      if (ut.domain === 'sea') return 'Ships cannot sail onto land.';
      return 'Aircraft cannot land in a foreign city.';
    }
    if (cheb(this.map, x, y, unit.x, unit.y) === 1 && this.zocBlocks(unit, unit.x, unit.y, x, y)) {
      return ZOC_PINNED_MSG;
    }
    if (this.coastBlocked(unit, x, y)) return 'Triremes must stay next to land.';
    return null;
  }

  nearLand(x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const t = tileAt(this.map, x + dx, y + dy);
        if (t && isLand(t)) return true;
      }
    }
    return false;
  }

  moveUnit(unit: Unit, x: number, y: number, opts?: { keepGoto?: boolean }): boolean {
    if (unit.movesLeft <= 0) return false;
    x = wrapX(this.map, x);
    if (!inMap(this.map, x, y)) return false;
    const ut = this.getUnitType(unit.typeId);
    if (unit.embarkedOn !== null) {
      // Cargo steps off onto adjacent land (the player picks the landing tile).
      if (ut.domain === 'land') return this.disembarkUnit(unit, x, y);
      // Aircraft launch from their carrier deck (checks below still apply).
      if (ut.domain !== 'air') return false;
    }
    if (!this.canUnitEnter(unit, x, y)) {
      if (unit.civId === this.config.playerCivId) this.statusMessage = this.stepBlockReason(unit, x, y) ?? this.statusMessage;
      return false;
    }

    const tile = tileAt(this.map, x, y)!;
    // Foreign units block the tile, except allied units (DIP-10: allies stack, Civ II).
    const blocker = this.unitsAt(x, y).find((u) => u.civId !== unit.civId && !this.alliedWith(unit.civId, u.civId));
    if (blocker) {
      if (unit.civId === this.config.playerCivId) this.statusMessage = this.stepBlockReason(unit, x, y) ?? this.statusMessage;
      return false;
    }
    // Non-adjacent hops (air rebase/fly) cost 1 and skip land rules.
    const adjacent = cheb(this.map, x, y, unit.x, unit.y) === 1;
    if (adjacent && this.zocBlocks(unit, unit.x, unit.y, x, y)) {
      if (unit.civId === this.config.playerCivId) {
        this.statusMessage = ZOC_PINNED_MSG;
      }
      return false;
    }
    if (this.coastBlocked(unit, x, y)) {
      if (unit.civId === this.config.playerCivId) this.statusMessage = 'Triremes must stay next to land.';
      return false;
    }
    const cost = adjacent ? this.stepCost(unit, unit.x, unit.y, x, y) : 1;
    // Civ II partial moves: short of points, the step succeeds only by chance.
    if (!this.stepSucceeds(unit, cost)) {
      if (unit.civId === this.config.playerCivId) this.statusMessage = 'Not enough movement points: the unit stops here.';
      return false;
    }
    // Launch: leave the carrier deck.
    if (unit.embarkedOn !== null) this.detachFromTransport(unit);

    // Embark land unit onto transport
    if (ut.domain === 'land' && isOcean(tile)) {
      const transport = this.unitsAt(x, y).find((u) => {
        if (u.civId !== unit.civId) return false;
        const cap = this.getUnitType(u.typeId).transport ?? 0;
        const cargo = Array.isArray(u.cargo) ? u.cargo : (u.cargo = []);
        return cap > cargo.length;
      });
      if (!transport) return false;
      if (!Array.isArray(transport.cargo)) transport.cargo = [];
      transport.cargo.push(unit.id);
      unit.embarkedOn = transport.id;
      unit.x = x;
      unit.y = y;
      unit.movesLeft = 0;
      unit.fortified = false;
      unit.fortifyTurns = 0;
      this.clearGoto(unit);
      this.log(`${ut.name} embarked on ${this.getUnitType(transport.typeId).name}.`, 'info', undefined, [unit.civId]);
      // AUTO-BOARD-SILENT (b177-6): the UI says so out loud (a toast), not only in the log.
      if (unit.civId === this.config.playerCivId) this.lastAutoBoard = { unitId: unit.id, text: `${ut.name} boarded the ${this.getUnitType(transport.typeId).name} ${this.combatPlaceLabel(x, y)}. Use Unload to land it.` };
      this.refreshVision(unit.civId);
      return true;
    }

    // Disembark from transport onto land — handled when moving cargo... cargo can't move while embarked.
    // Sea unit into coastal city OK.

    const ox = unit.x;
    const oy = unit.y;
    unit.x = x;
    unit.y = y;
    this.evictWorkersAt(x, y, unit.civId, ut.domain);
    // Snap to thirds so road moves (1/3) never leave float dust.
    unit.movesLeft = Math.max(0, Math.round((unit.movesLeft - cost) * 3) / 3);
    unit.fortified = false;
    unit.fortifyTurns = 0;
    if (unit.activity) {
      unit.activity = null;
      unit.workTurns = 0;
    }
    if (!opts?.keepGoto) {
      this.clearGoto(unit);
      unit.orders = 'none';
    }

    // Move cargo with the ship (land units on transports, aircraft on carriers).
    const shipCargo = Array.isArray(unit.cargo) ? unit.cargo : (unit.cargo = []);
    if (shipCargo.length) {
      for (const cid of shipCargo) {
        const c = this.units.find((u) => Number(u.id) === Number(cid));
        if (c) {
          c.x = x;
          c.y = y;
        }
      }
    }

    if (ut.domain === 'air') {
      if (unit.maxFuel > 0) unit.fuel = Math.max(0, unit.fuel - 1);
      const deck = !this.cityAt(x, y) ? this.carrierAt(unit.civId, x, y, true, unit) : undefined;
      if (deck) {
        // Carrier deck: land, refuel and ride along as cargo (Civ II mobile airbase).
        this.landOnCarrier(unit, deck);
      } else if (this.airBaseAt(unit, x, y)) {
        // Own/allied city or airbase: refuelled for the next sortie.
        unit.fuel = unit.maxFuel;
        unit.airTurns = 0;
      } else if (unit.maxFuel > 0 && unit.fuel <= 0) {
        this.logFor(`${ut.name} ran out of fuel and crashed!`, 'combat', { x, y }, [unit.civId]);
        this.removeUnit(unit, 'fuel');
        if (this.selectedUnitId === unit.id) this.selectedUnitId = null;
        return true;
      }
      // Civ II: aircraft flying over a village scatter it without a reward.
      if (tile.hut) {
        tile.hut = false;
        if (unit.civId === this.config.playerCivId) this.log(`Our ${ut.name} scattered a village.`, 'info', { x, y }, [unit.civId]);
      }
    }

    // Auto-disembark: land unit was... no.

    // If sea transport adjacent to land and player clicks... separate.

    void ox;
    void oy;

    // CITY-ENEMY-STACK-NO-CAPTURE: land combat units entering an empty foreign
    // city claim it when at war (AI used to call moveUnit here instead of tryAttack).
    let captured = false;
    if (ut.domain === 'land' && ut.attack > 0 && !ut.spy) {
      const entered = this.cityAt(x, y);
      if (entered && entered.civId !== unit.civId && !this.alliedWith(unit.civId, entered.civId)) {
        const garrison = this.unitsAt(x, y).filter((u) => u.civId === entered.civId);
        if (!garrison.length && this.authorizeCityCapture(entered, unit)) {
          this.captureCity(entered, unit);
          unit.movesLeft = 0;
          captured = true;
        }
      }
    }

    // Tribal villages pop for land units (see huts.ts).
    if (ut.domain === 'land' && tile.hut) enterHut(this, unit);

    // A capture changes the loser's vision too; a plain step only the mover's.
    this.refreshVision(captured ? undefined : unit.civId);
    this.checkContacts(unit);
    return true;
  }

  /** Land cargo of a transport (aircraft on a carrier deck are not unloaded). */
  landCargo(transport: Unit): Unit[] {
    return (Array.isArray(transport.cargo) ? transport.cargo : (transport.cargo = []))
      .map((id) => this.units.find((u) => u.id === id))
      .filter((u): u is Unit => !!u && this.getUnitType(u.typeId).domain === 'land');
  }

  /** Aircraft parked on a carrier. */
  airCargo(carrier: Unit): Unit[] {
    return (Array.isArray(carrier.cargo) ? carrier.cargo : (carrier.cargo = []))
      .map((id) => this.units.find((u) => u.id === id))
      .filter((u): u is Unit => !!u && this.getUnitType(u.typeId).domain === 'air');
  }

  /** Why cargo cannot land on (x, y) from its ship ('' when it can). */
  unloadBlock(transport: Unit, x: number, y: number): string {
    x = wrapX(this.map, x);
    const tile = tileAt(this.map, x, y);
    if (!tile) return 'Off the map.';
    if (cheb(this.map, x, y, transport.x, transport.y) > 1) return 'Pick a tile next to the ship.';
    const city = this.cityAt(x, y);
    if (!isLand(tile) && !city) return 'Units can only land on land.';
    if (city && city.civId !== transport.civId) return 'Cannot land in a foreign city.';
    if (this.unitsAt(x, y).some((u) => u.civId !== transport.civId)) return 'Enemy units hold that tile.';
    return '';
  }

  /** Adjacent tiles where this transport's cargo may land. */
  unloadTargets(transport: Unit): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = [];
    if (!this.landCargo(transport).length) return out;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = wrapX(this.map, transport.x + dx);
        if (!this.unloadBlock(transport, x, transport.y + dy)) out.push({ x, y: transport.y + dy });
      }
    }
    return out;
  }

  /** One embarked land unit steps ashore onto adjacent (x, y); uses its moves. */
  disembarkUnit(u: Unit, x: number, y: number): boolean {
    x = wrapX(this.map, x);
    if (u.embarkedOn === null || u.movesLeft <= 0) return false;
    const transport = this.units.find((t) => t.id === u.embarkedOn);
    if (!transport) return false;
    if (this.unloadBlock(transport, x, y)) return false;
    this.detachFromTransport(u);
    u.x = x;
    u.y = y;
    u.movesLeft = 0;
    u.fortified = false;
    u.fortifyTurns = 0;
    this.clearGoto(u);
    if (u.orders === 'sentry' || u.orders === 'sleep') u.orders = 'none';
    const tile = tileAt(this.map, x, y)!;
    if (tile.hut) enterHut(this, u);
    this.refreshVision(u.civId);
    this.checkContacts(u);
    return true;
  }

  /**
   * Unload cargo from a transport onto adjacent land (x, y): one unit (`cargoId`) or,
   * when omitted, the first land unit aboard (AI and legacy callers).
   */
  disembark(transport: Unit, landX: number, landY: number, cargoId?: number): boolean {
    if (this.unloadBlock(transport, landX, landY)) return false;
    const u =
      cargoId != null
        ? this.landCargo(transport).find((c) => c.id === cargoId)
        : this.landCargo(transport)[0];
    if (!u) return false;
    this.detachFromTransport(u);
    // Belt: always drop it from THIS transport's list too (a unit listed on two ships, or
    // with a stale embarkedOn, used to stay in `cargo` and spin AI unload loops forever).
    transport.cargo = (Array.isArray(transport.cargo) ? transport.cargo : []).filter((id) => Number(id) !== Number(u.id));
    u.x = landX;
    u.y = landY;
    u.movesLeft = 0;
    u.fortified = false;
    u.fortifyTurns = 0;
    // GOTO-SURVIVES-UNLOAD (b177-7): a Goto queued before the landing must not re-fire next
    // turn and walk the unit back aboard; landing is a fresh start (player units).
    if (u.civId === this.config.playerCivId) this.clearGoto(u);
    if (u.orders === 'sentry' || u.orders === 'sleep') u.orders = 'none';
    // AI-DISEMBARK-LEAKS-TO-PLAYER-LOG: bare "Spearman disembarked." used to fire for every
    // civ and hijack the ticker / turn report (often from fog). Only report what the
    // player can see, with the civ adjective; AI landings stay off the status line.
    this.noteDisembark(u, landX, landY);
    const tile = tileAt(this.map, landX, landY)!;
    if (tile.hut && this.getUnitType(u.typeId).domain === 'land') enterHut(this, u);
    this.refreshVision(u.civId);
    this.checkContacts(u);
    return true;
  }

  /**
   * Log a cargo landing. Player landings update the ticker; foreign landings the player
   * can see go to history only as e.g. "Mongol Catapult landed near Almaliq."; fog landings
   * are silent. The App's own "X landed." / toast paths for player clicks stay separate.
   */
  noteDisembark(u: Unit, x: number, y: number): void {
    const pid = this.config.playerCivId;
    const t = tileAt(this.map, x, y);
    const visible = !!(t && Array.isArray(t.visible) && t.visible[pid]);
    if (u.civId !== pid && !visible) return;
    // PLACE-LABEL-SINGLE-SOURCE (b188): named like every other player-facing place.
    const where = ` ${this.combatPlaceLabel(x, y)}`;
    const text = `${this.unitLabel(u)} landed${where}.`;
    this.logFor(text, 'info', { x, y }, [u.civId]);
  }

  /** Unload every land unit aboard onto (x, y). Returns how many landed. */
  unloadAll(transport: Unit, x: number, y: number): number {
    x = wrapX(this.map, x);
    let n = 0;
    for (const u of this.landCargo(transport)) {
      if (!this.units.includes(u)) continue;
      if (!this.disembark(transport, x, y, u.id)) break;
      n++;
    }
    return n;
  }

  embarkSelectedOnto(transportId: number): boolean {
    const unit = this.selectedUnit();
    const transport = this.units.find((u) => u.id === transportId);
    if (!unit || !transport) return false;
    if (unit.civId !== transport.civId) return false;
    const cap = this.getUnitType(transport.typeId).transport ?? 0;
    if (!Array.isArray(transport.cargo)) transport.cargo = [];
    if (transport.cargo.length >= cap) return false;
    if (cheb(this.map, unit.x, unit.y, transport.x, transport.y) > 1) return false;
    transport.cargo.push(unit.id);
    unit.embarkedOn = transport.id;
    unit.x = transport.x;
    unit.y = transport.y;
    unit.movesLeft = 0;
    return true;
  }

  /**
   * Own Carrier (or missile-carrying Submarine, for missiles) on (x, y); with
   * `needSpace`, only one with a free slot. `forUnit` filters by what may land there.
   */
  carrierAt(civId: number, x: number, y: number, needSpace = false, forUnit?: Unit): Unit | undefined {
    const missile = forUnit ? !!this.getUnitType(forUnit.typeId).missile : false;
    return this.units.find((u) => {
      if (u.civId !== civId || u.x !== x || u.y !== y || u.id === forUnit?.id) return false;
      const t = this.getUnitType(u.typeId);
      const cap = (t.carriesAir ?? 0) || (missile || !forUnit ? t.carriesMissiles ?? 0 : 0);
      if (cap <= 0) return false;
      return !needSpace || this.airCargo(u).length < cap;
    });
  }

  /** Allied civs (Civ II alliance) share cities as bases and may enter them. */
  alliedWith(a: number, b: number): boolean {
    if (a === b) return true;
    const ca = this.civs[a];
    const cb = this.civs[b];
    return !!ca && !!cb && areAllied(ca, cb);
  }

  /** Where an aircraft refuels: own or allied city, an airbase, or an own carrier deck. */
  airBaseAt(unit: Unit, x: number, y: number): boolean {
    const city = this.cityAt(x, y);
    if (city) return this.alliedWith(unit.civId, city.civId);
    if (tileAt(this.map, x, y)?.improvement === 'airbase') return true;
    return !!this.carrierAt(unit.civId, x, y, false, unit);
  }

  /** Turns an aircraft may stay aloft (Civ II: Fighters 1, Bombers 2). 0 = no fuel limit. */
  airRangeTurns(unit: Unit): number {
    const ut = this.getUnitType(unit.typeId);
    if (!unit.maxFuel || ut.domain !== 'air') return 0;
    return Math.max(1, Math.round(unit.maxFuel / Math.max(1, ut.moves)));
  }

  /**
   * End of a civ's turn for its aircraft (Civ II): planes on a base refuel; the rest
   * spend a turn of range and crash once they have none left. Human Triremes that
   * end the turn away from land may be lost at sea.
   */
  endOfTurnHazards(civId: number): void {
    for (const u of [...this.units]) {
      if (u.civId !== civId || !this.units.includes(u)) continue;
      const ut = this.getUnitType(u.typeId);
      if (ut.domain === 'air') {
        if (!u.maxFuel) continue;
        if (u.embarkedOn !== null || this.airBaseAt(u, u.x, u.y)) {
          u.fuel = u.maxFuel;
          u.airTurns = 0;
          continue;
        }
        u.airTurns = (u.airTurns ?? 0) + 1;
        if (u.airTurns >= this.airRangeTurns(u)) {
          this.logFor(`${this.unitLabel(u)} ran out of fuel and crashed ${this.combatPlaceLabel(u.x, u.y)}.`, 'combat', u, [civId]);
          this.removeUnit(u, 'fuel');
          if (this.selectedUnitId === u.id) this.selectedUnitId = null;
        }
        continue;
      }
      if (ut.coastalOnly && civId === this.config.playerCivId && u.embarkedOn === null) {
        const t = tileAt(this.map, u.x, u.y);
        if (!t || !isOcean(t) || this.cityAt(u.x, u.y) || this.nearLand(u.x, u.y)) continue;
        if (this.hasWonder(civId, 'lighthouse')) continue;
        // Civ II: a Trireme out of sight of land may be lost; Seafaring and Navigation
        // each halve the risk (TECH-60).
        const risk = triremeLossRisk(this.civs[civId]!);
        if (this.rng.chance(risk)) {
          const lost = this.landCargo(u).length;
          this.log(`${this.unitLabel(u)} ${wasWere(this.unitLabel(u))} lost at sea${lost ? ` with ${lost} unit${lost > 1 ? 's' : ''} aboard` : ''} ${this.combatPlaceLabel(u.x, u.y)}.`, 'combat', u, [civId]);
          this.removeUnit(u, 'sea');
          if (this.selectedUnitId === u.id) this.selectedUnitId = null;
        }
      }
    }
  }

  /** Aircraft lands on a carrier: rides along as cargo, refuels, ends its move. */
  landOnCarrier(unit: Unit, carrier: Unit): void {
    if (unit.embarkedOn !== null) this.detachFromTransport(unit);
    if (!carrier.cargo.includes(unit.id)) carrier.cargo.push(unit.id);
    unit.embarkedOn = carrier.id;
    unit.x = carrier.x;
    unit.y = carrier.y;
    unit.fuel = unit.maxFuel;
    unit.movesLeft = 0;
    unit.fortified = false;
    this.clearGoto(unit);
  }

  rebaseAir(unit: Unit, city: City): void {
    if (unit.embarkedOn !== null) this.detachFromTransport(unit);
    unit.x = city.x;
    unit.y = city.y;
    unit.fuel = unit.maxFuel;
    unit.airTurns = 0;
    unit.movesLeft = 0;
    this.log(`${this.getUnitType(unit.typeId).name} rebased at ${city.name}.`, 'info', undefined, [unit.civId]);
  }

  /** Aircraft is out of range for this sortie (helicopters have no fuel limit). */
  outOfFuel(unit: Unit): boolean {
    return unit.maxFuel > 0 && unit.fuel <= 0;
  }

  /**
   * Aircraft order on (x, y): fly there (own/allied city, empty tile), or fly next to a
   * hostile target and strike it (Civ II: one move point; Bombers end their turn).
   * Aircraft never capture or enter enemy cities.
   */
  tryAirAction(unit: Unit, x: number, y: number): boolean {
    x = wrapX(this.map, x);
    const ut = this.getUnitType(unit.typeId);
    if (this.outOfFuel(unit) || unit.movesLeft <= 0) return false;
    const city = this.cityAt(x, y);
    const defenders = this.hostileUnitsAt(unit, x, y);
    if (!defenders.length) {
      if (city && !this.alliedWith(unit.civId, city.civId)) {
        if (unit.civId === this.config.playerCivId) this.log('Aircraft cannot capture or land in enemy cities.', 'info', undefined, [unit.civId]);
        return false;
      }
      return this.moveUnitAlongPath(unit, x, y);
    }
    // Fly to a tile next to the target first.
    let moved = false;
    if (cheb(this.map, x, y, unit.x, unit.y) > 1) {
      const path = this.findUnitPath(unit, x, y);
      path.pop();
      this.clearGoto(unit);
      while (path.length && unit.movesLeft > 0 && !this.outOfFuel(unit)) {
        const step = path.shift()!;
        if (!this.moveUnit(unit, step.x, step.y)) break;
        moved = true;
        if (!this.units.includes(unit) || unit.embarkedOn !== null) return moved;
      }
      if (cheb(this.map, x, y, unit.x, unit.y) > 1 || unit.movesLeft <= 0 || this.outOfFuel(unit)) {
        if (!moved && unit.civId === this.config.playerCivId) this.log('Out of range.', 'info', undefined, [unit.civId]);
        return moved;
      }
    }
    if (ut.nuclear) return this.launchNuke(unit, x, y);
    {
      const airTile = tileAt(this.map, x, y)!;
      const blocked = this.attackBlockReason(unit, x, y);
      if (blocked) {
        if (unit.civId === this.config.playerCivId) this.log(blocked, 'info', undefined, [unit.civId]);
        return moved;
      }
      const targets = this.attackableDefenders(unit, x, y);
      const airCity = city && city.civId === targets[0]!.civId ? city : undefined;
      const defender =
        pickDefender(unit, targets, airTile, airCity, (d) =>
          techDefenseBonus(this.civs[d.civId]!, d, !!airCity)
        ) ?? targets[0]!;
      const defCiv = this.civs[defender.civId]!;
      if (!areAtWar(this.civs[unit.civId]!, defCiv)) {
        if (unit.civId === this.config.playerCivId) {
          if (!this.playerAutoDeclareWar(defCiv.id)) return moved;
        } else return moved;
      }
      // Civ II: bombers fight normal combat rounds too (no single-roll bombardment).
      const result = resolveCombat(unit, defender, airTile, airCity, this.rng, techAttackBonus(this.civs[unit.civId]!, unit), techDefenseBonus(this.civs[defender.civId]!, defender, !!airCity));
      sfxCombat(ut.id);
      if (unit.maxFuel > 0) unit.fuel = Math.max(0, unit.fuel - 1);
      // Bombers end their turn; Fighters spend one move point and may fly home.
      unit.movesLeft = ut.bombard ? 0 : Math.max(0, Math.round((unit.movesLeft - 1) * 3) / 3);
      let stackLost = 0;
      let stackNames: string[] = [];
      if (result.defenderDied) {
        this.removeUnit(defender, 'combat');
        if (!city && airTile.improvement !== 'fortress') {
          const rest = this.unitsAt(x, y).filter((u) => u.civId === defender.civId);
          stackNames = rest.map((u) => this.getUnitType(u.typeId).name);
          for (const u of rest) this.removeUnit(u, 'combat');
          stackLost = rest.length;
        }
      }
      this.recordCombat(result, unit.civId, defender.civId, { x, y }, { attacker: unit, defender, stackLost, stackNames });
      if (result.attackerDied || consumedOnAttack(unit)) {
        // Cruise missiles are spent on impact (and never promoted: see consumedOnAttack).
        this.removeUnit(unit, result.attackerDied ? 'combat' : 'spent');
        if (this.selectedUnitId === unit.id) this.selectedUnitId = null;
      }
      this.refreshVision();
      this.checkAlive();
      return true;
    }
  }

  /**
   * Nuclear Missile strike on (x, y) from an adjacent tile (tryAirAction flies it
   * there). The missile is spent; an SDI city within 3 tiles shoots it down, else it
   * detonates (see nukes.ts). Striking a civ at peace declares war (player) or is
   * refused (AI).
   */
  launchNuke(unit: Unit, x: number, y: number): boolean {
    x = wrapX(this.map, x);
    const ut = this.getUnitType(unit.typeId);
    if (!ut.nuclear || unit.movesLeft <= 0) return false;
    const victim = nukeVictim(this, x, y);
    const mine = this.civs[unit.civId]!;
    if (victim !== null && victim !== unit.civId) {
      const vc = this.civs[victim];
      if (vc && !vc.isBarbarian && victim !== BARBARIAN_CIV_ID && !areAtWar(mine, vc)) {
        if (unit.civId !== this.config.playerCivId || !this.playerAutoDeclareWar(victim)) return false;
      }
    }
    const guard = sdiGuard(this, unit.civId, x, y);
    this.removeUnit(unit, 'spent');
    if (this.selectedUnitId === unit.id) this.selectedUnitId = null;
    sfxCombat(ut.id);
    this.lastCombatAt = { x, y };
    if (guard) {
      this.logFor(`SDI Defense in ${guard.name} destroyed ${aOrAn(`${CIVS[unit.civId]?.adjective ?? ''} Nuclear Missile`.trim())}!`, 'combat', guard, [unit.civId, guard.civId]);
      return true;
    }
    this.detonateNuke(x, y, unit.civId);
    return true;
  }

  /** Detonate a nuclear device on (x, y) (missile or Agent's suitcase nuke). Returns the log line. */
  detonateNuke(x: number, y: number, byCivId: number): string {
    x = wrapX(this.map, x);
    const victim = nukeVictim(this, x, y);
    const msg = detonate(this, x, y, byCivId);
    this.lastNuke = { x, y, seq: (this.lastNuke?.seq ?? 0) + 1 };
    this.log(`${CIVS[byCivId]?.name ?? 'Someone'}: ${msg}`, 'combat', { x, y }, victim !== null ? [byCivId, victim] : [byCivId]);
    this.lastCombatAt = { x, y };
    this.refreshVision();
    this.checkAlive();
    this.evaluateVictory();
    return msg;
  }

  /** Units on (x, y) that are neither ours nor allied (allies share tiles and cities). */
  hostileUnitsAt(unit: Unit, x: number, y: number): Unit[] {
    x = wrapX(this.map, x);
    return this.unitsAt(x, y).filter((u) => u.civId !== unit.civId && !this.alliedWith(unit.civId, u.civId));
  }

  /** Aircraft in flight (Civ II: only Fighters may attack them; Helicopters are fair game). */
  isFlying(u: Unit): boolean {
    const t = this.getUnitType(u.typeId);
    return t.domain === 'air' && !t.hpDrain && u.embarkedOn === null && !this.cityAt(u.x, u.y);
  }

  /** Hostile units on (x, y) that `unit` may actually fight (air targets need a Fighter). */
  attackableDefenders(unit: Unit, x: number, y: number): Unit[] {
    x = wrapX(this.map, x);
    const all = this.hostileUnitsAt(unit, x, y);
    if (this.getUnitType(unit.typeId).interceptor) return all;
    return all.filter((d) => !this.isFlying(d));
  }

  /** Why `unit` cannot attack (x, y) under Civ II rules, or null when it may. */
  attackBlockReason(unit: Unit, x: number, y: number): string | null {
    x = wrapX(this.map, x);
    const ut = this.getUnitType(unit.typeId);
    if (ut.attack <= 0) return `${ut.name} cannot attack.`;
    if (unit.embarkedOn !== null && ut.domain === 'land' && !ut.amphibious) {
      return 'Land units must disembark before attacking (Landing Corps excepted).';
    }
    const tile = tileAt(this.map, x, y);
    if (!tile) return 'Off the map.';
    const city = this.cityAt(x, y);
    const hostile = this.hostileUnitsAt(unit, x, y);
    if (hostile.length && !this.attackableDefenders(unit, x, y).length) {
      return 'Only Fighters can attack aircraft in flight.';
    }
    if (ut.domain === 'land' && isOcean(tile) && !city && hostile.length) return 'Land units cannot attack ships at sea.';
    if (ut.submerged && (city || isLand(tile) || hostile.some((d) => this.getUnitType(d.typeId).domain !== 'sea'))) {
      return 'Submarines can only attack ships at sea.';
    }
    return null;
  }

  /**
   * Combat preview for the UI: who would defend (x, y) against `unit` and the
   * attacker's win chance (same defender pick and bonuses as tryAttack).
   * null when there is nothing to fight there.
   */
  attackOdds(
    unit: Unit,
    x: number,
    y: number
  ): { kind: 'fight' | 'capture' | 'bombard' | 'blocked' | 'nuke'; chance: number; defender: Unit | null; reason: string } | null {
    const ut = this.getUnitType(unit.typeId);
    const hostile = this.hostileUnitsAt(unit, x, y).filter((d) => this.subDetectedBy(d, unit.civId));
    const city = this.cityAt(x, y);
    const enemyCity = city && !this.alliedWith(unit.civId, city.civId) ? city : undefined;
    if (!hostile.length && !enemyCity) return null;
    if (ut.nuclear) return { kind: 'nuke', chance: 1, defender: null, reason: 'Detonate a nuclear warhead' };
    const block = this.attackBlockReason(unit, x, y);
    if (block) return { kind: 'blocked', chance: 0, defender: null, reason: block };
    const defenders = this.attackableDefenders(unit, x, y).filter((d) => this.subDetectedBy(d, unit.civId));
    if (!defenders.length) {
      return ut.domain === 'land'
        ? // CAPTURE-TOOLTIP-HIDES-DESTROY: taking a size-1 city destroys it (Civ II).
          { kind: 'capture', chance: 1, defender: null, reason: enemyCity!.size <= 1 ? `Destroy ${enemyCity!.name} (size 1)` : `Capture ${enemyCity!.name}` }
        : { kind: 'blocked', chance: 0, defender: null, reason: 'Only land units take cities.' };
    }
    const tile = tileAt(this.map, x, y)!;
    const defCity = city && city.civId === defenders[0]!.civId ? city : undefined;
    const defender =
      pickDefender(unit, defenders, tile, defCity, (d) => techDefenseBonus(this.civs[d.civId]!, d, !!defCity)) ??
      defenders[0]!;
    const chance = attackWinChance(
      unit,
      defender,
      tile,
      defCity,
      techAttackBonus(this.civs[unit.civId]!, unit),
      techDefenseBonus(this.civs[defender.civId]!, defender, !!defCity)
    );
    return { kind: 'fight', chance, defender, reason: '' };
  }

  tryAttack(unit: Unit, x: number, y: number): boolean {
    x = wrapX(this.map, x);
    const ut = this.getUnitType(unit.typeId);
    if (ut.attack <= 0) {
      this.log('This unit cannot attack.', 'info', undefined, [unit.civId]);
      return false;
    }
    if (unit.movesLeft <= 0) return false;
    // Civ II: land units cannot attack from a boat (Landing Corps excepted).
    if (unit.embarkedOn !== null && !ut.amphibious) {
      if (unit.civId === this.config.playerCivId) this.log('Land units must disembark before attacking.', 'info', undefined, [unit.civId]);
      return false;
    }
    // Combat / attack cancels Goto
    this.clearGoto(unit);
    if (cheb(this.map, x, y, unit.x, unit.y) > 1) {
      return this.moveUnitAlongPath(unit, x, y);
    }
    if (ut.domain === 'air') return this.tryAirAction(unit, x, y);

    const hostile = this.hostileUnitsAt(unit, x, y);
    const city = this.cityAt(x, y);
    const tile = tileAt(this.map, x, y)!;
    if (hostile.length) {
      const block = this.attackBlockReason(unit, x, y);
      if (block) {
        if (unit.civId === this.config.playerCivId) this.log(block, 'info', undefined, [unit.civId]);
        return false;
      }
    }
    const defenders = hostile.length ? this.attackableDefenders(unit, x, y) : [];
    if (!defenders.length && city && city.civId !== unit.civId && !this.alliedWith(unit.civId, city.civId)) {
      // Only land units can take cities (ships/air cannot occupy).
      if (ut.domain !== 'land') return false;
      // ADVISOR-CITY-COUNT-DESYNC: do not peacetime-capture empty cities
      if (!this.authorizeCityCapture(city, unit)) return false;
      if (unit.embarkedOn !== null) this.detachFromTransport(unit);
      this.captureCity(city, unit);
      unit.x = x;
      unit.y = y;
      unit.movesLeft = 0;
      this.clearGoto(unit);
      sfxCombat(ut.id);
      return true;
    }
    if (!defenders.length) return false;
    // Civ II: a barbarian leader caught alone is captured for a ransom.
    if (ut.domain === 'land' && !city && defenders.every((d) => d.barbLeader)) {
      this.captureBarbarianLeader(unit, defenders, x, y);
      return true;
    }

    const defCiv = this.civs[defenders[0]!.civId]!;
    if (!areAtWar(this.civs[unit.civId]!, defCiv)) {
      if (unit.civId === this.config.playerCivId) {
        if (!this.playerAutoDeclareWar(defCiv.id)) return false;
      } else {
        return false;
      }
    }

    const defCity = city?.civId === defCiv.id ? city : undefined;
    const defenderCivOf = (d: Unit) => this.civs[d.civId]!;
    // A stack may mix allies (DIP-10): only units at war with the attacker defend.
    const atWarDefs = defenders.filter((d) => areAtWar(this.civs[unit.civId]!, defenderCivOf(d)));
    const defender =
      pickDefender(unit, atWarDefs.length ? atWarDefs : defenders, tile, defCity, (d) =>
        techDefenseBonus(defenderCivOf(d), d, !!defCity)
      ) ?? defenders[0]!;
    this.noteGotoDropped(defender, `stopped: attacked by ${CIVS[unit.civId] && unit.civId !== BARBARIAN_CIV_ID ? `the ${CIVS[unit.civId]!.adjective}` : 'Barbarian'} ${this.getUnitType(unit.typeId).name}`);
    this.clearGoto(defender);
    const result = resolveCombat(
      unit,
      defender,
      tile,
      defCity,
      this.rng,
      techAttackBonus(this.civs[unit.civId]!, unit),
      techDefenseBonus(this.civs[defender.civId]!, defender, !!defCity)
    );
    sfxCombat(ut.id);
    // Civ II: an attack costs one full move point (multi-move units may strike again).
    unit.movesLeft = Math.max(0, Math.round((unit.movesLeft - 1) * 3) / 3);
    unit.fortified = false;
    unit.fortifyTurns = 0;

    let stackLost = 0;
    let stackNames: string[] = [];
    if (result.defenderDied) {
      this.removeUnit(defender, 'combat');
      // Stack kill: outside a city or fortress, every unit on the tile dies with its defender.
      if (!city && tile.improvement !== 'fortress') {
        const rest = this.unitsAt(x, y).filter((u) => u.civId === defender.civId);
        stackNames = rest.map((u) => this.getUnitType(u.typeId).name);
        for (const u of rest) this.removeUnit(u, 'combat');
        stackLost = rest.length;
      }
    }
    // One nation-named line per fight, stack losses included ("… (6 units lost)").
    this.recordCombat(result, unit.civId, defender.civId, { x, y }, { attacker: unit, defender, stackLost, stackNames });
    // LOG-ORDER-POP-LOSS-BEFORE-KILL: the fight's line first, then what it cost the city
    // (the newest-first log used to show the pop loss under the next fight's line).
    if (result.defenderDied && defCity) this.cityLosesDefender(defCity, unit);
    if (result.defenderDied) {
      if (!this.unitsAt(x, y).some((u) => u.civId === defender.civId)) {
        // LAST-UNIT-KILL-ELIMINATES-CIV: killing the last defender must NOT
        // auto-capture or eliminate a civ that still owns the city. City
        // ownership changes only via attacking an already-empty city or
        // moving onto an empty foreign city (occupation). Field kills advance
        // onto the tile (land units with moves to spare); city-tile kills leave
        // occupation as a follow-up.
        const canAdvance =
          ut.domain === 'land' &&
          unit.embarkedOn === null &&
          !(city && city.civId === defender.civId) &&
          !isOcean(tile) &&
          unit.movesLeft > 0;
        if (canAdvance) {
          unit.x = x;
          unit.y = y;
          unit.movesLeft = 0;
        }
      }
    }
    if (result.attackerDied) {
      this.removeUnit(unit, 'combat');
      if (this.selectedUnitId === unit.id) this.selectedUnitId = null;
    }
    this.refreshVision();
    this.checkAlive();
    return true;
  }

  /**
   * Civ II: when a defender dies in a city of size 2+, the city loses 1 population
   * unless it has City Walls (or the Rampart of Ages). Barbarians and ships count too.
   */
  cityLosesDefender(city: City, attacker: Unit): void {
    if (city.size <= 1) return;
    const owner = this.civs[city.civId];
    const walled =
      city.buildings.includes('walls') ||
      (!!owner && attacker.civId !== city.civId && civHasWonder(owner, this.cities, 'great_wall'));
    if (walled) return;
    city.size -= 1;
    city.food = Math.min(city.food, foodNeeded(city) - 1);
    onCityShrinkAssign(city, this.map);
    const msg = `${city.name} lost population in the attack (size ${city.size}).`;
    this.logFor(msg, 'combat', city, [city.civId, attacker.civId]);
  }

  /** Remove a unit from its transport's cargo list (it stays on the transport's tile). */
  detachFromTransport(unit: Unit): void {
    if (unit.embarkedOn === null) return;
    const t = this.units.find((u) => u.id === unit.embarkedOn);
    if (t) t.cargo = t.cargo.filter((id) => id !== unit.id);
    unit.embarkedOn = null;
  }

  /**
   * TURN-REPORT-DISBAND-SHOWN-AS-LOST / CARAVAN-TRADE-SHOWN-AS-LOST: why each recently
   * removed unit left the map (transient, never saved). The turn report's "Your X was
   * lost at (x, y)" fallback only counts combat and unexplained removals.
   */
  unitRemovals = new Map<number, UnitRemovalReason>();

  /** Why `unitId` was removed, if it was removed recently ('unknown' when no reason was given). */
  removalReason(unitId: number): UnitRemovalReason | undefined {
    return this.unitRemovals instanceof Map ? this.unitRemovals.get(Number(unitId)) : undefined;
  }

  removeUnit(unit: Unit, reason: UnitRemovalReason = 'unknown'): void {
    try {
      if (!(this.unitRemovals instanceof Map)) this.unitRemovals = new Map();
      const note = (id: number) => {
        this.unitRemovals.delete(Number(id));
        this.unitRemovals.set(Number(id), reason);
      };
      note(unit.id);
      for (const cid of Array.isArray(unit.cargo) ? unit.cargo : []) note(cid);
      while (this.unitRemovals.size > 600) this.unitRemovals.delete(this.unitRemovals.keys().next().value as number);
    } catch {
      /* bookkeeping only */
    }
    // UNIT-SUPPORT-BOOKKEEPING-AFTER-FOUND: coerce cargo — legacy/corrupt units may
    // lack an array; iterating undefined threw after spawnCity and left ghost settlers.
    const cargo = Array.isArray(unit.cargo) ? unit.cargo : [];
    unit.cargo = cargo;
    // Drop cargo into ocean = lost
    for (const cid of cargo) {
      this.units = this.units.filter((u) => Number(u.id) !== Number(cid));
    }
    if (unit.embarkedOn !== null) {
      const t = this.units.find((u) => Number(u.id) === Number(unit.embarkedOn));
      if (t) {
        const tc = Array.isArray(t.cargo) ? t.cargo : [];
        t.cargo = tc.filter((id) => Number(id) !== Number(unit.id));
      }
    }
    this.units = this.units.filter((u) => Number(u.id) !== Number(unit.id));
  }

  /**
   * On ownership change: strip palace, keep wonders with the city (Civ II: the Epoch
   * Spire / Apollo Program too, so the space race stays open, WON-35), and raze some
   * normal improvements.
   */
  applyCaptureBuildingRules(city: City): void {
    const kept: string[] = [];
    const razed: string[] = [];
    for (const id of city.buildings) {
      if (id === 'palace') {
        razed.push('palace');
        continue;
      }
      const def = BUILDINGS.find((b) => b.id === id);
      if (def?.wonder) {
        kept.push(id);
        continue;
      }
      // ~35% chance each ordinary improvement is destroyed in the sack
      if (this.rng.chance(0.35)) {
        razed.push(id);
      } else {
        kept.push(id);
      }
    }
    city.buildings = kept;
    if (razed.includes('palace')) {
      this.log(`The palace in ${city.name} fell with the city.`, 'combat', city);
    }
    const other = razed.filter((id) => id !== 'palace');
    if (other.length) {
      const names = other
        .map((id) => BUILDINGS.find((b) => b.id === id)?.name ?? id)
        .join(', ');
      this.log(`Sacked in ${city.name}: ${names}.`, 'combat', city);
    }
    const wondersKept = kept.filter((id) => BUILDINGS.find((b) => b.id === id)?.wonder);
    if (wondersKept.length) {
      const names = wondersKept
        .map((id) => BUILDINGS.find((b) => b.id === id)?.name ?? id)
        .join(', ');
      this.log(`Wonders seized with ${city.name}: ${names}.`, 'combat', city);
    }
  }

  /**
   * Ensure a civ has at most one palace. With `grant` (civil-war seats, legacy callers) a
   * civ without one also gets a free palace in its largest city; Civ II gives no free
   * palace to a civ whose capital fell — it must build a new one.
   */
  ensurePalace(civId: number, grant = true): void {
    if (civId === BARBARIAN_CIV_ID) return;
    const cities = this.cities.filter((c) => c.civId === civId);
    if (!cities.length) return;
    const withPalace = cities.filter((c) => c.buildings.includes('palace'));
    if (withPalace.length === 1) return;
    // Strip extras first (should be rare)
    for (const c of withPalace.slice(1)) {
      c.buildings = c.buildings.filter((b) => b !== 'palace');
    }
    if (withPalace.length >= 1 || !grant) return;
    cities.sort((a, b) => b.size - a.size || a.id - b.id);
    const cap = cities[0]!;
    if (!cap.buildings.includes('palace')) cap.buildings.push('palace');
    const name = CIVS[civId]?.name ?? 'Unknown';
    this.log(`${cap.name} is now the capital of ${name}.`, 'city', cap);
  }


  /**
   * Empty-city capture requires war (same gate as attacking units).
   * Player may declare war by capturing; AI must already be at war.
   * ADVISOR-CITY-COUNT-DESYNC: peacetime grabs of ungarrisoned cities dropped
   * them from Advisors while the map still showed the settlement.
   */
  authorizeCityCapture(city: City, by: Unit): boolean {
    if (city.civId === by.civId) return false;
    const attacker = this.civs[by.civId]!;
    const owner = this.civs[city.civId]!;
    if (areAtWar(attacker, owner)) return true;
    if (by.civId === this.config.playerCivId) {
      return this.playerAutoDeclareWar(owner.id);
    }
    return false;
  }

  /**
   * The player attacks a civ it is not at war with: an undeclared (sneak) attack.
   * Costs reputation; a Senate/Assembly forbids it outright.
   */
  playerAutoDeclareWar(targetId: number): boolean {
    const a = this.playerCiv;
    const b = this.civs[targetId]!;
    const chk = playerSneakAttack(this, targetId);
    if (!chk.ok) {
      this.statusMessage = chk.message;
      this.log(chk.message, 'diplomacy', undefined, [a.id, b.id]);
      return false;
    }
    declareWar(a, b);
    this.log(`War declared on ${CIVS[b.id]!.name}!`, 'diplomacy', undefined, [a.id, b.id]);
    this.notifyDiplomacyAudio('war');
    return true;
  }

  /** Put a proposal to an AI leader (Diplomacy meeting). */
  playerPropose(targetId: number, proposal: Proposal): { accepted: boolean; reason: string; message: string } {
    const b = this.civs[targetId];
    const a = this.playerCiv;
    if (!b || !b.alive || b.isBarbarian || !a.met.includes(targetId)) {
      return { accepted: false, reason: 'They will not receive our envoy.', message: '' };
    }
    const wasWar = areAtWar(a, b);
    const r = proposeDeal(this, a.id, targetId, proposal);
    // PEACE-NOT-LOGGED (b176-7): tagged with both civs, so the next turn report (which keeps
    // mid-turn lines that involve the player) lists the treaty, not only the toast.
    if (r.accepted && r.message) this.log(r.message, 'diplomacy', undefined, [a.id, targetId]);
    if (wasWar && !areAtWar(a, b)) this.notifyDiplomacyAudio('peace');
    return r;
  }

  /**
   * Answer a barbarian ransom demand for a city (Civ II). Paying the quote makes the
   * raiders within 2 tiles disperse; refusing leaves them to attack. Returns the log line.
   */
  barbarianRansom(cityId: number, accept: boolean): string {
    const city = this.cities.find((c) => c.id === cityId);
    const quote = this.pendingRansom?.cityId === cityId ? this.pendingRansom.gold : null;
    if (this.pendingRansom?.cityId === cityId) this.pendingRansom = null;
    if (!city) return '';
    const civ = this.civs[city.civId]!;
    const gold = quote ?? Math.max(50, Math.min(1000, Math.round((civ.gold * 0.5) / 10) * 10));
    if (!accept || civ.gold < gold) {
      const msg = accept ? `We cannot pay the ${gold} gold the barbarians demand.` : `We refuse the barbarians' demand for ${gold} gold.`;
      this.logFor(msg, 'combat', city, [city.civId]);
      this.tagLastLog(msg, 'told');
      return msg;
    }
    civ.gold -= gold;
    for (const u of raidersNear(this, city.x, city.y, 2)) this.removeUnit(u);
    const msg = `${city.name} paid the barbarians ${gold} gold; the raiders withdraw.`;
    this.logFor(msg, 'combat', city, [city.civId]);
    this.tagLastLog(msg, 'told');
    return msg;
  }

  /** Ransom for a lone barbarian leader (Civ II: 100 gold at the usual level). */
  static readonly BARBARIAN_RANSOM = 100;

  /** Civ II: the leader's ransom scales with the barbarian level (50–150 gold). */
  barbarianLeaderRansom(): number {
    const byLevel: Record<string, number> = { villages: 50, sedentary: 75, restless: 100, raging: 150 };
    return byLevel[this.config.barbarians ?? 'restless'] ?? Game.BARBARIAN_RANSOM;
  }

  captureBarbarianLeader(unit: Unit, leaders: Unit[], x: number, y: number): void {
    const civ = this.civs[unit.civId]!;
    for (const l of leaders) this.removeUnit(l);
    const gold = this.barbarianLeaderRansom() * leaders.length;
    civ.gold += gold;
    unit.movesLeft = Math.max(0, Math.round((unit.movesLeft - 1) * 3) / 3);
    const msg = `Barbarian leader captured ${this.combatPlaceLabel(x, y)}! Ransom paid: ${gold} gold.`;
    if (unit.civId === this.config.playerCivId) this.log(msg, 'combat', { x, y }, [unit.civId]);
    else this.logQuiet(msg, 'combat', { x, y }, [unit.civId]);
  }

  /**
   * Civ II capture spoils, applied before the city changes hands: the city shrinks by
   * one (never below 1), the captor plunders gold = owner's treasury × city size / the
   * owner's total population, and steals one tech the victim knows and it does not.
   * Returns a " Plundered N gold; learned X." suffix for the capture message.
   */
  captureSpoils(city: City, oldCivId: number, newCivId: number): string {
    const victim = this.civs[oldCivId];
    const captor = this.civs[newCivId];
    if (!victim || !captor) return '';
    const parts: string[] = [];
    this.lastSpoils = { plunder: 0 };
    const totalPop = this.cities.filter((c) => c.civId === oldCivId).reduce((a, c) => a + c.size, 0);
    const plunder = totalPop > 0 ? Math.floor((Math.max(0, victim.gold) * city.size) / totalPop) : 0;
    if (plunder > 0) {
      victim.gold -= plunder;
      captor.gold += plunder;
      this.lastSpoils.plunder = plunder;
      parts.push(`plundered ${plunder} gold`);
    }
    // Civ II: capture costs the city 1 population (a size-1 city is destroyed; see captureCity).
    if (city.size > 1) city.size -= 1;
    else city.size = 0;
    if (city.size > 0 && !captor.isBarbarian && newCivId !== BARBARIAN_CIV_ID && !victim.isBarbarian) {
      const known = new Set(captor.techs);
      const options = victim.techs.filter((t) => !known.has(t) && TECHS.some((d) => d.id === t)).sort();
      if (options.length) {
        const tech = this.rng.pick(options);
        grantTech(this, captor, tech, 'seized', victim.id);
        this.lastSpoils.tech = tech;
        parts.push(`seized the secret of ${TECHS.find((d) => d.id === tech)?.name ?? tech}`);
      }
    }
    return parts.length ? ` The ${CIVS[newCivId]?.name ?? 'captors'} ${parts.join(' and ')}.` : '';
  }

  /**
   * Civ II: units supported by a city that changes hands (capture, revolt) are disbanded,
   * wherever they stand. SILENT-DISBAND-ON-CAPTURE: the owner is told which units went and
   * where they stood — one line per unit type and place ("Alpine Troops in Memphis
   * (supported by Giza) disbanded.", "2 Riflemen at (75,24) (supported by Giza) disbanded.")
   * — and, like an upkeep disband, "<City> is undefended." for each of their cities the
   * disband left without a defender, once, on the last line that took a defender from it. The player's lines also go to the
   * City lost dialog (playerLossDisbands). Returns the lines.
   */
  private disbandHomedUnits(city: City, oldCivId: number): string[] {
    const homed = this.units.filter((u) => u.homeCityId === city.id && u.civId === oldCivId);
    if (!homed.length) return [];
    type Group = { name: string; n: number; x: number; y: number; at: City | undefined; defender: boolean };
    const groups = new Map<string, Group>();
    for (const u of homed) {
      const key = `${u.typeId}@${u.x},${u.y}`;
      const at = this.cityAt(u.x, u.y);
      const g = groups.get(key) ?? { name: this.getUnitType(u.typeId).name, n: 0, x: u.x, y: u.y, at, defender: false };
      g.n += 1;
      // Only a defender standing in one of the owner's other cities can leave it undefended.
      if (at && at !== city && at.civId === oldCivId && this.isCityDefender(u)) g.defender = true;
      groups.set(key, g);
    }
    for (const u of homed) {
      this.removeUnit(u);
      if (this.selectedUnitId === u.id) this.selectedUnitId = null;
    }
    const list = [...groups.values()];
    const emptied = (c: City) => !this.unitsAt(c.x, c.y).some((o) => o.civId === oldCivId && this.isCityDefender(o));
    // "<City> is undefended." once per emptied city, on its last line that removed a defender.
    const lastFor = new Map<City, Group>();
    for (const g of list) if (g.defender && g.at && emptied(g.at)) lastFor.set(g.at, g);
    const lines = list.map((g) => {
      const who = g.n > 1 ? unitCount(g.n, g.name) : g.name;
      const where = g.at ? `in ${g.at.name}` : this.combatPlaceLabel(g.x, g.y, city);
      const bare = lastFor.get(g.at!) === g;
      return { g, text: `${who} ${where} (supported by ${city.name}) disbanded.${bare ? ` ${g.at!.name} is undefended.` : ''}` };
    });
    if (oldCivId === this.config.playerCivId) {
      for (const { g, text } of lines) this.log(text, 'city', g.at ?? { x: g.x, y: g.y }, [oldCivId]);
      (this.playerLossDisbands ??= []).push({
        cityId: city.id,
        city: city.name,
        lines: lines.map(({ g, text }) => ({ text, x: g.x, y: g.y, ...(g.at ? { cityId: g.at.id } : {}) })),
      });
    }
    return lines.map((l) => l.text);
  }

  captureCity(city: City, by: Unit): void {
    const oldCiv = city.civId;
    const newCiv = by.civId;
    if (this.civs[oldCiv] && oldCiv !== BARBARIAN_CIV_ID) adjustAttitude(this.civs[oldCiv]!, newCiv, -15);
    if (oldCiv !== BARBARIAN_CIV_ID && newCiv !== BARBARIAN_CIV_ID) noteCityGain(this, newCiv, oldCiv);
    const spoils = this.captureSpoils(city, oldCiv, newCiv);
    this.disbandHomedUnits(city, oldCiv);
    if (city.buildings.includes('palace')) this.loseSpaceshipWithCapital(oldCiv, city);
    // Civ II: routes to a captured or destroyed city are cancelled.
    dropRoutesTo(city, this.cities);
    const civIds = [newCiv, oldCiv];
    // FOREIGN-STACK-SHARE (b177-8): a fall the player watched (city tile in view) is reported
    // to them too; the city label used to vanish with no word of who took or razed it.
    const pid = this.config.playerCivId;
    if (!civIds.includes(pid) && tileAt(this.map, city.x, city.y)?.visible?.[pid]) civIds.push(pid);
    if (city.size <= 0) {
      // Civ II: a size-1 city that loses its last citizen is destroyed.
      const text = `${city.name} was destroyed by the ${CIVS[newCiv]?.name ?? 'invaders'}!${spoils}`;
      this.destroyCity(city, text, civIds);
      this.noteConquest('destroyed', city, oldCiv, newCiv, text);
      this.ensurePalace(oldCiv, false);
      this.checkCivFallen(oldCiv);
      this.evaluateVictory();
      return;
    }
    const partisans = this.spawnPartisans(city, oldCiv, newCiv);
    const wasCapital = city.buildings.includes('palace');
    this.applyCaptureBuildingRules(city);
    city.civId = newCiv;
    // The player always learns who took a city of theirs (or that they took one).
    if (oldCiv === this.config.playerCivId || newCiv === this.config.playerCivId) this.noteCitySeen(city);
    city.production = 'warrior';
    city.shields = 0;
    city.tradeRoutes = [];
    city.disorderTurns = 0;
    if (newCiv === BARBARIAN_CIV_ID) {
      // Civ II: a barbarian city builds only the unit type that took it.
      city.captorType = by.barbLeader ? null : by.typeId;
      city.production = by.barbLeader ? 'warrior' : by.typeId;
    }
    city.celebrating = false;
    // MIDGAME-CONQUEST-DEFEAT-NO-CAPTURE-LOG: player losses get sticky city-lost copy
    if (oldCiv === this.config.playerCivId) {
      this.notePlayerCityLoss(
        `${city.name} has fallen to the ${CIVS[newCiv]!.name}!${spoils}`,
        'combat',
        city
      );
      const last = this.logEntries[this.logEntries.length - 1];
      if (last) Object.assign(last, Game.logCivs(civIds));
    } else {
      const text = `${city.name} captured by the ${CIVS[newCiv]!.name} from the ${CIVS[oldCiv]?.name ?? 'unknown'}!${spoils}`;
      this.logFor(text, 'combat', city, civIds);
      this.noteConquest('captured', city, oldCiv, newCiv, text);
    }
    if (partisans > 0) {
      this.logFor(`${partisans} ${CIVS[oldCiv]?.adjective ?? ''} Partisan${partisans > 1 ? 's' : ''} rise around ${city.name}!`, 'combat', city, civIds);
    }

    // Civ II: the loser gets no free palace (it must build one); strip duplicates only.
    this.ensurePalace(oldCiv, false);
    this.ensurePalace(newCiv, false);
    if (wasCapital) this.maybeCivilWar(oldCiv, newCiv);

    if (
      !this.cities.some((c) => c.civId === oldCiv) &&
      !this.units.some((u) => u.civId === oldCiv && u.typeId === 'settler')
    ) {
      if (oldCiv !== BARBARIAN_CIV_ID) {
        this.civs[oldCiv]!.alive = false;
        this.units = this.units.filter((u) => u.civId !== oldCiv);
        this.log(`${CIVS[oldCiv]!.name} eliminated!`, 'victory');
        this.addMilestone('fall', `The ${CIVS[oldCiv]!.name} were eliminated`, [oldCiv]);
      }
    }
    this.evaluateVictory();
  }


  /**
   * CITY-DESTROYED-NO-FEEDBACK: every capture and razing goes through captureCity, which
   * logs the line (tagged with both civs, so it reaches the player's turn report) and
   * calls this. The player's own conquests are queued for an immediate toast.
   */
  private noteConquest(kind: PlayerConquest['kind'], city: City, oldCiv: number, newCiv: number, text: string): void {
    if (newCiv !== this.config.playerCivId) return;
    const s = this.lastSpoils ?? { plunder: 0 };
    (this.playerConquests ??= []).push({ kind, city: city.name, from: oldCiv, plunder: s.plunder, tech: s.tech, x: city.x, y: city.y, text });
  }

  /** Remove a city from the map (size-1 capture). Units homed there are already gone. */
  destroyCity(city: City, message: string, civIds: number[]): void {
    this.cities = this.cities.filter((c) => c !== city);
    // CITY-FOUNDED-DUPLICATE: a razed city's name is not reused ("Rostov founded!" twice).
    if (!Array.isArray(this.retiredCityNames)) this.retiredCityNames = [];
    if (!this.retiredCityNames.includes(city.name)) this.retiredCityNames.push(city.name);
    // Civ II: wonders in a destroyed city are lost for ever and can never be rebuilt.
    const gone = city.buildings.filter((b) => isWonderId(b));
    if (gone.length) {
      if (!Array.isArray(this.lostWonders)) this.lostWonders = [];
      for (const w of gone) if (!this.lostWonders.includes(w)) this.lostWonders.push(w);
    }
    this.units = this.units.filter((u) => u.homeCityId !== city.id || u.civId !== city.civId);
    for (const u of this.units) if (u.homeCityId === city.id) u.homeCityId = null;
    pruneBrokenRoutes(this.cities);
    if (civIds.includes(this.config.playerCivId) && city.civId === this.config.playerCivId) {
      this.notePlayerCityLoss(message, 'combat', city);
    } else {
      this.logFor(message, 'combat', city, civIds);
    }
    if (this.selectedCityId === city.id) this.selectedCityId = null;
  }

  /**
   * Civ II civil war: a large empire (6+ cities left) that loses its capital to a weaker
   * captor or to barbarians, while fewer than 7 civilizations are in play, may split in
   * two — the cities farthest from its new capital form a new civilization in a free
   * roster slot, at war with the old one. Returns the new civ id, or null.
   */
  maybeCivilWar(victimId: number, captorId: number): number | null {
    const victim = this.civs[victimId];
    if (!victim || victim.isBarbarian || victimId === BARBARIAN_CIV_ID || !victim.alive) return null;
    const mine = this.cities.filter((c) => c.civId === victimId);
    if (mine.length < 6) return null;
    const seated = this.civs.filter((c) => c.alive && !c.isBarbarian && c.inGame !== false);
    if (seated.length >= 7) return null;
    const captor = this.civs[captorId];
    const weaker = captorId === BARBARIAN_CIV_ID || !captor || captor.isBarbarian || computeCivScore(captor, this.cities) < computeCivScore(victim, this.cities);
    if (!weaker) return null;
    if (!this.rng.chance(0.5)) return null;
    const slot = this.civs.find(
      (c) => c.id !== BARBARIAN_CIV_ID && !c.isBarbarian && !c.alive && c.inGame !== true && c.id !== this.config.playerCivId && CIVS[c.id]
    );
    if (!slot) return null;
    const cap = mine.find((c) => c.buildings.includes('palace')) ?? [...mine].sort((a, b) => b.size - a.size || a.id - b.id)[0]!;
    const rebels = [...mine]
      .filter((c) => c.id !== cap.id)
      .sort((a, b) => dist(this.map, b.x, b.y, cap.x, cap.y) - dist(this.map, a.x, a.y, cap.x, cap.y) || a.id - b.id)
      .slice(0, Math.floor(mine.length / 2));
    if (!rebels.length) return null;
    // Seat the new civilization with the old one's knowledge and a share of its treasury.
    slot.alive = true;
    slot.inGame = true;
    slot.techs = [...victim.techs];
    slot.futureTechs = victim.futureTechs;
    slot.government = victim.anarchyTurns > 0 ? 'autocracy' : victim.government;
    slot.anarchyTurns = 0;
    slot.pendingGovernment = null;
    slot.gold = Math.floor(victim.gold / 2);
    victim.gold -= slot.gold;
    slot.scienceRate = victim.scienceRate;
    slot.luxRate = victim.luxRate;
    slot.researching = null;
    slot.researchProgress = 0;
    slot.met = [slot.id];
    slot.atWar = [];
    slot.alliances = [];
    slot.ceasefires = [];
    slot.embassies = [];
    slot.attitudes = {};
    for (const id of victim.met) {
      const o = this.civs[id];
      if (o && o.id !== victimId && o.id !== slot.id && o.alive && !o.isBarbarian) meet(slot, o);
    }
    declareWar(slot, victim);
    const ids = new Set(rebels.map((c) => c.id));
    for (const c of rebels) {
      c.civId = slot.id;
      c.buildings = c.buildings.filter((b) => b !== 'palace');
      c.production = null;
      c.disorderTurns = 0;
      c.celebrating = false;
    }
    for (const u of this.units) {
      if (u.civId !== victimId) continue;
      const here = this.cityAt(u.x, u.y);
      if ((u.homeCityId != null && ids.has(u.homeCityId)) || (here && ids.has(here.id))) u.civId = slot.id;
    }
    for (const row of this.map.tiles) for (const t of row) t.explored[slot.id] = t.explored[slot.id] || t.explored[victimId]!;
    this.ensurePalace(slot.id);
    const msg = `Civil war! ${rebels.length} ${CIVS[victimId]!.adjective} ${nounFor(rebels.length, 'city', 'cities')} break away to form the ${CIVS[slot.id]!.name}.`;
    this.logFor(msg, 'victory', rebels[0], [victimId, slot.id, captorId]);
    if (victimId === this.config.playerCivId) this.playerCityLossAlerts.push(msg);
    this.refreshVision();
    return slot.id;
  }

  /** Mark a civ with no cities and no settlers as eliminated. */
  checkCivFallen(civId: number): void {
    if (civId === BARBARIAN_CIV_ID) return;
    if (this.cities.some((c) => c.civId === civId)) return;
    if (this.units.some((u) => u.civId === civId && u.typeId === 'settler')) return;
    const civ = this.civs[civId];
    if (!civ || !civ.alive) return;
    civ.alive = false;
    this.units = this.units.filter((u) => u.civId !== civId);
    this.log(`${CIVS[civId]!.name} eliminated!`, 'victory');
    this.addMilestone('fall', `The ${CIVS[civId]!.name} were eliminated`, [civId]);
    this.restartEliminated(civId);
    this.checkPlayerElimination();
  }

  /**
   * GEN-16 (Civ II): before 1000 AD an eliminated AI civilization is replaced by a new
   * one of the same colour group, landing with settlers on free land — unless the
   * "Don't Restart Eliminated Players" rule is set. Returns the new civ id or null.
   */
  restartEliminated(fallenId: number): number | null {
    if (this.config.rules?.noRestart || fallenId === this.config.playerCivId || this.victory) return null;
    if (this.year >= 1000) return null;
    const fallen = CIVS[fallenId];
    if (!fallen) return null;
    const seated = this.civs.filter((c) => c.alive && !c.isBarbarian && c.inGame !== false);
    if (seated.length >= 7) return null;
    const unused = (c: CivState) =>
      c.id !== BARBARIAN_CIV_ID && !c.isBarbarian && !c.alive && c.inGame !== true && c.id !== this.config.playerCivId && !!CIVS[c.id];
    const slot =
      this.civs.find((c) => unused(c) && CIVS[c.id]!.group === fallen.group) ??
      null;
    if (!slot) return null;
    // Free land far from every city (the civ must be able to grow).
    let best: { x: number; y: number } | null = null;
    let bs = -Infinity;
    for (const row of this.map.tiles) {
      for (const t of row) {
        if (!isLand(t) || t.terrain === 'glacier' || this.cityAt(t.x, t.y) || this.unitsAt(t.x, t.y).length) continue;
        let near = Infinity;
        for (const c of this.cities) near = Math.min(near, cheb(this.map, c.x, c.y, t.x, t.y));
        if (near < 6) continue;
        const score = siteScore(this, slot.id, t.x, t.y) + Math.min(near, 12);
        if (score > bs) {
          bs = score;
          best = { x: t.x, y: t.y };
        }
      }
    }
    if (!best) return null;
    // The newcomers know what most of the world knows.
    const alive = this.civs.filter((c) => c.alive && !c.isBarbarian && c.id !== slot.id);
    const count = new Map<string, number>();
    for (const c of alive) for (const t of c.techs) count.set(t, (count.get(t) ?? 0) + 1);
    const fresh = this.blankCiv(slot.id);
    Object.assign(slot, fresh, {
      alive: true,
      inGame: true,
      techs: [...count.entries()].filter(([, n]) => n * 2 > alive.length).map(([t]) => t),
      met: [slot.id],
    });
    for (const u of ['settler', 'settler', 'warrior']) this.spawnUnit(slot.id, u, best.x, best.y);
    this.refreshVision(slot.id);
    const msg = `The ${CIVS[slot.id]!.name} rise to take the place of the fallen ${CIVS[fallenId]!.name}.`;
    this.logFor(msg, 'victory', best, [slot.id]);
    this.addMilestone('city', msg, [slot.id]);
    return slot.id;
  }

  /**
   * Civ II Partisans: when a city is captured from a civ that knows Guerrilla Warfare
   * and runs a Collective or Commonwealth government (Communism / Democracy), Partisans
   * (about half the city's size, max 8) rise on free land around it for the old owner.
   */
  spawnPartisans(city: City, oldCivId: number, newCivId: number): number {
    const victim = this.civs[oldCivId];
    if (!victim || victim.isBarbarian || oldCivId === BARBARIAN_CIV_ID) return 0;
    if (!victim.techs.includes('guerrilla_warfare')) return 0;
    if (victim.anarchyTurns > 0 || (victim.government !== 'collective' && victim.government !== 'commonwealth')) return 0;
    const n = Math.min(8, Math.floor((city.size + 1) / 2));
    if (n <= 0) return 0;
    const spots: { x: number; y: number }[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = wrapX(this.map, city.x + dx);
        const y = city.y + dy;
        const t = tileAt(this.map, x, y);
        if (!t || !isLand(t) || this.cityAt(x, y)) continue;
        if (this.unitsAt(x, y).some((u) => u.civId === newCivId)) continue;
        spots.push({ x, y });
      }
    }
    if (!spots.length) return 0;
    let made = 0;
    for (let i = 0; i < n; i++) {
      const s = spots[i % spots.length]!;
      const p = this.spawnUnit(oldCivId, 'partisan', s.x, s.y);
      p.homeCityId = null;
      p.veteran = 1;
      made++;
    }
    return made;
  }

  /** True if player is at war with any living non-barb civ. */
  playerInWar(): boolean {
    const p = this.playerCiv;
    return p.atWar.some((id) => id !== BARBARIAN_CIV_ID && this.civs[id]?.alive);
  }

  /** Stinger + era bed swap when war/peace involves the player. */
  notifyDiplomacyAudio(kind: 'war' | 'peace'): void {
    // Defer audio so UI teardown (diplo confirm) isn't racing AudioContext / media element swaps.
    const atWar = kind === 'war' ? true : this.playerInWar();
    const screen = this.screen;
    queueMicrotask(() => {
      try {
        if (kind === 'war') stingerWarDeclared();
        const warNow = this.playerInWar() || atWar;
        if (screen === 'playing' || screen === 'city' || screen === 'diplomacy') {
          playEraBed(warNow, this.musicEra());
        } else {
          syncEraMusic(warNow, this.musicEra());
        }
      } catch (err) {
        console.error('notifyDiplomacyAudio', err);
      }
    });
  }

  /** Refresh CivState.score (Civ II score, VIC-05..11). Frozen once the game has ended. */
  updateCivScores(): void {
    if (this.victory) return;
    const ctx = this.scoreContext();
    for (const civ of this.civs) {
      if (civ.isBarbarian || civ.id === BARBARIAN_CIV_ID) {
        civ.score = 0;
        continue;
      }
      if (!civ.alive) continue;
      // AI-SCORE-CLAMP (b205): Civ II shows no negative score for any civ (rivals were −40).
      civ.score = Math.max(0, computeCivScore(civ, this.cities, ctx));
    }
    this.sampleScoreHistory();
  }

  /** Turns between score-history samples (the end-screen chart). */
  static readonly SCORE_SAMPLE_EVERY = 2;
  /** Most samples kept; past this the history is thinned evenly (first and last kept). */
  static readonly SCORE_SAMPLE_CAP = 320;

  /**
   * Every SCORE_SAMPLE_EVERY turns (and the first turn), remember each seated civ's score for
   * the history chart. DEFEAT-SCORE-CHART-EMPTY: the game's end always gets its own final
   * point (`final`, from evaluateVictory / checkTimeLimit / retire once the result is set),
   * replacing a sample taken earlier the same turn, so the line runs to the final score.
   */
  sampleScoreHistory(final = false): void {
    if (!Array.isArray(this.scoreHistory)) this.scoreHistory = [];
    const last = this.scoreHistory[this.scoreHistory.length - 1];
    const ending = final || this.gameOver;
    if (last && !ending && (last.t === this.turn || this.turn - last.t < Game.SCORE_SAMPLE_EVERY)) return;
    // The end screen asks again: the final point is already there.
    if (last && ending && !final && last.t === this.turn && last.fin) return;
    // POSTGAME-ELIMINATION-NO-SCREEN: the result was settled before; the chart stays as it was.
    if (this.playerEliminated && !final) return;
    const pid = this.config.playerCivId;
    const finalScore = ending ? this.victory?.final?.score : undefined;
    const row: Record<number, number> = {};
    for (const c of this.civs) {
      if (c.isBarbarian || c.id === BARBARIAN_CIV_ID || c.inGame === false) continue;
      if (!c.alive && !this.scoreHistory.some((h) => h.s[c.id] !== undefined)) continue;
      row[c.id] = c.alive ? (c.id === pid && typeof finalScore === 'number' ? finalScore : c.score) : 0;
    }
    const entry: { t: number; y: number; s: Record<number, number>; fin?: true } = { t: this.turn, y: this.year, s: row };
    if (ending) entry.fin = true;
    if (last && last.t === this.turn) this.scoreHistory[this.scoreHistory.length - 1] = entry;
    else this.scoreHistory.push(entry);
    // Keep saves small: past the cap, drop every other sample (always keeping the first and the last).
    if (this.scoreHistory.length > Game.SCORE_SAMPLE_CAP) {
      const n = this.scoreHistory.length;
      this.scoreHistory = this.scoreHistory.filter((_, i) => i === 0 || i === n - 1 || i % 2 === 0);
    }
  }

  /** Add a timeline entry (end screen). `civIds` = who it concerns. */
  addMilestone(kind: Milestone['kind'], text: string, civIds: number[] = []): void {
    if (!Array.isArray(this.milestones)) this.milestones = [];
    // ELIM-DATE-MISMATCH: mid End Turn a milestone is dated like its log line (the turn about to open).
    this.milestones.push({ turn: this.logTurn(), year: this.logYear(), kind, text, civIds });
    if (this.milestones.length > 200) this.milestones.splice(0, this.milestones.length - 200);
  }

  /** The game has ended and the player has not chosen to play on. */
  get gameOver(): boolean {
    return !!this.victory && (!this.continuedAfterVictory || !!this.playerEliminated);
  }

  /**
   * POSTGAME-ELIMINATION-NO-SCREEN: the one check for the player's own elimination once a
   * result is stored and they chose "Continue playing" (evaluateVictory returns before
   * checkVictory then, so nothing else would notice). Every path that can leave the player
   * with no city and no settler — capture, destruction, revolt, incite, nukes, a lost last
   * settler — reaches it through evaluateVictory, checkAlive or checkCivFallen, and a
   * loaded save runs it too. It marks the player fallen (as checkAlive would), records
   * when and how, and switches to the defeat screen; the stored victory is left untouched.
   * AI eliminations are not its business. Returns whether the player is eliminated.
   */
  checkPlayerElimination(opts?: { quiet?: boolean }): boolean {
    // PLAYER-ELIM-RECORD (b182): every fall records itself, with or without a stored result
    // (the arena's last city then last Settler left it empty: no "You have been eliminated").
    if (this.victory && !this.continuedAfterVictory && !this.playerEliminated) {
      // The game already ended (a rival's conquest decided in the same check): still record it.
      const pid0 = this.config.playerCivId;
      const holds0 = this.cities.some((c) => Number(c.civId) === pid0) || this.units.some((u) => Number(u.civId) === pid0 && u.typeId === 'settler');
      if (holds0 || !isPlayerDefeat(this.victory, pid0)) return false;
    }
    if (this.playerEliminated) {
      if (!this.victory && !evaluatingVictory.has(this)) this.evaluateVictory();
      if (this.victory) this.screen = 'defeat';
      return true;
    }
    const pid = this.config.playerCivId;
    const civ = this.civs[pid];
    if (!civ || civ.isBarbarian) return false;
    if (civ.alive) {
      const hasCity = this.cities.some((c) => Number(c.civId) === pid);
      const hasSettler = this.units.some((u) => Number(u.civId) === pid && u.typeId === 'settler');
      if (hasCity || hasSettler) return false;
      civ.alive = false;
      this.units = this.units.filter((u) => Number(u.civId) !== pid);
      this.log(`The ${CIVS[pid]?.name ?? 'player'} have fallen.`, 'victory');
    }
    if (this.selectedUnitId !== null && !this.units.some((u) => u.id === this.selectedUnitId)) this.selectedUnitId = null;
    this.selectedCityId = null;
    const last = this.playerLastCityLost;
    // Mid End Turn (the AI phase) the fall is dated like its log lines: the turn about to open.
    const inTurn = this.endTurnLogTurn != null;
    this.playerEliminated = {
      turn: this.logTurn(),
      year: inTurn ? this.logYear() : this.year,
      ...(last ? { lastCity: last.name } : {}),
      ...(last && typeof last.civId === 'number' ? { byCivId: last.civId } : {}),
    };
    if (!opts?.quiet) {
      this.log('You have been eliminated. The game is over.', 'victory');
      if (this.victory && this.continuedAfterVictory) stingerDefeat();
    }
    // No result stored yet: settle it now (a plain elimination, or the last rival's conquest).
    if (!this.victory && !evaluatingVictory.has(this)) this.evaluateVictory();
    this.screen = 'defeat';
    return true;
  }

  /** World facts for the Civ II score (pollution, peace turns, barbarian setting). */
  scoreContext(): ScoreContext {
    return {
      pollutedTiles: (civId: number) => (this.map ? countCivPollution(this.map, this.cities, civId) : 0),
      peaceTurns: this.peaceTurns ?? 0,
      barbarians: this.config.barbarians ?? 'restless',
      leaderOf: (civId: number) => this.leaderOf(civId),
    };
  }

  /** Civ II score, line by line, for one civ (Civ Score screen). */
  scoreBreakdownFor(civId: number = this.config.playerCivId): ScoreBreakdown {
    return scoreBreakdown(this.civs[civId]!, this.cities, this.scoreContext());
  }

  /**
   * Peace score (VIC-07): a turn counts as peaceful when nobody fought anywhere (no
   * combat log line naming two civs this turn).
   */
  notePeaceTurn(): void {
    const fought = this.logEntries.some(
      (e) => e.turn === this.turn && e.kind === 'combat' && Array.isArray(e.civIds) && e.civIds.length >= 2 && e.civIds[0] !== e.civIds[1]
    );
    if (!fought && this.lastBattleTurn !== this.turn) this.peaceTurns = (this.peaceTurns ?? 0) + 1;
  }

  /**
   * The player's final score, Civilization Rating and ruler title (VIC-12..14), fixed the
   * first time it is asked for after the game ends. A conquest victory scores the Civ II
   * domination bonus when that beats the normal score.
   */
  finalScore(): FinalScore {
    if (this.victory?.final) return this.victory.final;
    const pid = this.config.playerCivId;
    const breakdown = this.scoreBreakdownFor(pid);
    let score = Math.max(0, breakdown.total);
    let bonus = 0;
    if (this.victory?.type === 'conquest' && this.victory.winnerCivId === pid) {
      const rivals = this.civs.filter((c) => c.id !== pid && isInGameCiv(c)).length;
      bonus = conquestBonus(rivals, this.turn);
      if (bonus > score) score = bonus;
      else bonus = 0;
    }
    const rating = civilizationRating(score, this.config.difficulty);
    const out: FinalScore = {
      score,
      rating,
      title: rulerTitle(rating),
      breakdown,
      conquestBonus: bonus,
      // ELIM-DATE-MISMATCH: a result decided mid End Turn is dated like its log lines and the
      // fall (the turn about to open), so the header, milestones and Hall of Fame agree.
      turn: this.logTurn(),
      year: this.logYear(),
    };
    if (this.victory) this.victory.final = out;
    // SCORE-MISMATCH-POSTGAME (b204): the Known-civilizations row is CivState.score, refreshed
    // at a different point of End Turn than this tally; the player's row is the frozen final.
    if (this.victory) this.civs[pid]!.score = score;
    return out;
  }

  /**
   * Retire (VIC-03 / VIC-20): end the game now and tally the score. The civ with the
   * best score "leads history" (the player wins when that is them).
   */
  retire(): void {
    if (this.victory) return;
    this.updateCivScores();
    const v = scoreVictory(this.civs, this.cities, this.year, this.scoreContext());
    if (!v) return;
    const when = formatYear(this.year);
    v.type = 'retired';
    v.message = `${this.leaderOf(this.config.playerCivId)} retires in ${when}. ${v.message.replace(/^Time has run out \([^)]*\)\. /, '')}`;
    this.victory = v;
    this.finalScore();
    this.sampleScoreHistory(true);
    const defeat = isPlayerDefeat(v, this.config.playerCivId);
    this.screen = defeat ? 'defeat' : 'victory';
    this.log(v.message, 'victory');
  }

  /** "Continue playing" after the end screen (VIC-15): turns resume, scoring stays frozen. */
  continuePlaying(): void {
    if (!this.victory) return;
    this.finalScore();
    this.continuedAfterVictory = true;
    this.screen = 'playing';
    this.log('The game goes on — nothing is scored any more.', 'info', undefined, [this.config.playerCivId]);
    // POSTGAME-ELIMINATION-NO-SCREEN: a fallen player cannot play on (no spectating).
    this.checkPlayerElimination({ quiet: true });
  }

  evaluateVictory(): void {
    if (evaluatingVictory.has(this)) return;
    evaluatingVictory.add(this);
    try {
      this.evaluateVictoryInner();
    } finally {
      evaluatingVictory.delete(this);
    }
  }

  private evaluateVictoryInner(): void {
    if (this.victory) {
      // A result is stored (the player played on): only the player's own fall still matters.
      this.checkPlayerElimination();
      return;
    }
    this.checkAlive();
    this.updateCivScores();
    const v = checkVictory(this.civs, this.cities, this.units, this.config.playerCivId, {
      barbarians: this.config.barbarians ?? 'restless',
      leaderOf: (civId: number) => this.leaderOf(civId),
    });
    if (v) {
      this.victory = v;
      this.finalScore();
      this.sampleScoreHistory(true);
      const defeat = isPlayerDefeat(v, this.config.playerCivId);
      this.screen = defeat ? 'defeat' : 'victory';
      this.log(v.message, 'victory');
      if (defeat) stingerDefeat();
      else stingerVictory();
      // PLAYER-ELIM-RECORD (b182): a rival's conquest that ends us records the fall too.
      if (defeat) this.checkPlayerElimination();
    }
  }

  /**
   * TOO-CLOSE-STATES-RULE (b182): why a Settler cannot found at (x,y), with the rule:
   * "Too close to Rome (cities must be at least 2 tiles apart)."
   */
  /**
   * SETTLER-GOTO-TOO-CLOSE-NOISE (b212): a Settler sent to clean pollution or fallout is not
   * going there to found a city, so its Goto and arrival lines carry no "Too close" rule.
   */
  settlerJobTile(x: number, y: number): boolean {
    const t = tileAt(this.map, x, y);
    return !!(t && (t.pollution || t.fallout));
  }

  tooCloseReason(x: number, y: number): string {
    const near = this.cities.find((c) => cheb(this.map, c.x, c.y, x, y) < CITY_MIN_SPACING);
    return `Too close to ${near ? near.name : 'another city'} (cities must be at least ${CITY_MIN_SPACING} tiles apart).`;
  }

  /** True if (x,y) is within Chebyshev distance < 2 of any city (ortho/diagonal adjacent or same tile). */
  tooCloseToCity(x: number, y: number): boolean {
    const cities = Array.isArray(this.cities) ? this.cities : [];
    const tx = Number(x);
    const ty = Number(y);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return true;
    for (const c of cities) {
      const cx = Number(c?.x);
      const cy = Number(c?.y);
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
      // Chebyshev: max(|dx|,|dy|) — MUST include diagonals (not Manhattan).
      if (cheb(this.map, cx, cy, tx, ty) < CITY_MIN_SPACING) return true;
    }
    return false;
  }

  /** Settler may found only on empty land with Civ-like spacing (no city within Chebyshev < 2). */
  canFoundCity(unit: Unit): boolean {
    const ut = UNIT_TYPES.find((u) => u.id === unit.typeId);
    if (!ut?.settler) return false;
    const ux = Number(unit.x);
    const uy = Number(unit.y);
    if (!Number.isFinite(ux) || !Number.isFinite(uy)) return false;
    if (this.cityAt(ux, uy)) return false;
    if (this.tooCloseToCity(ux, uy)) return false;
    const tile = tileAt(this.map, ux, uy);
    if (!tile || !isLand(tile)) return false;
    return true;
  }

  foundCity(unit: Unit): boolean {
    if (!this.canFoundCity(unit)) {
      // GOTO-FOUNDCITY-WORDING (b224): the spacing rule is said when a Settler tries to found.
      if (Number(unit.civId) === Number(this.config.playerCivId) && !this.cityAt(unit.x, unit.y) && this.tooCloseToCity(unit.x, unit.y)) this.statusMessage = this.tooCloseReason(unit.x, unit.y);
      return false;
    }
    // FOUND-CITY-MID-CLEAN (b223): as in Civ II, Build City needs movement points left — a
    // Settlers/Engineers that has spent its turn (moving, or starting a job) founds next turn.
    if (unit.civId === this.config.playerCivId && !(Number(unit.movesLeft) > 0)) {
      this.statusMessage = `${this.getUnitType(unit.typeId).name} ${hasHave(this.getUnitType(unit.typeId).name)} no moves left: found the city next turn.`;
      return false;
    }
    // Consume settler before spawning the city so a later throw cannot leave a
    // living settler on the newly founded tile (UNIT-SUPPORT-BOOKKEEPING-AFTER-FOUND).
    const civId = unit.civId;
    const x = Number(unit.x);
    const y = Number(unit.y);
    const unitId = unit.id;
    this.removeUnit(unit, 'settle');
    // Belt: ensure id is gone even if cargo/embark bookkeeping was corrupt.
    this.units = this.units.filter((u) => Number(u.id) !== Number(unitId));
    const city = this.spawnCity(civId, x, y);
    if (Number(civId) === Number(this.config.playerCivId)) {
      this.selectedUnitId = null;
      this.selectedCityId = city.id;
      this.screen = 'city';
    } else if (this.selectedUnitId !== null && Number(this.selectedUnitId) === Number(unitId)) {
      this.selectedUnitId = null;
      this.selectedCityId = city.id;
    }
    // NEW-CITY-DEFAULT-UNSUPPORTABLE (b224): a new city that could not keep a Warrior (0
    // shields to spare, as Mediolanum) starts on something it can hold instead.
    if (Number(civId) === Number(this.config.playerCivId)) this.pickSupportableStart(city);
    this.log(`${city.name} founded!`, 'city', city);
    if (this.cities.filter((c) => c.civId === civId).length === 1 && civId === this.config.playerCivId) {
      this.addMilestone('city', `${city.name} founded, the first city of the ${CIVS[civId]?.name ?? ''}`, [civId]);
    }
    if (civId === this.config.playerCivId) sfxCityFounded();
    this.refreshVision();
    return true;
  }

  /** NEW-CITY-DEFAULT-UNSUPPORTABLE (b224): the first build, one the city can support. */
  pickSupportableStart(city: City): void {
    const civ = this.civs[city.civId];
    if (!civ || !city.production || !UNIT_TYPES.some((u) => u.id === city.production)) return;
    let warn = '';
    try { warn = this.unitSupportWarning(city, city.production); } catch { return; }
    if (!warn) return;
    const ok = (id: string) => canProduce(civ, id) && this.cityCanProduce(city, id);
    const prefer = ['temple', 'granary', 'library', 'marketplace', 'harbor', 'barracks'];
    const pick = prefer.find(ok)
      ?? BUILDINGS.filter((b) => !b.wonder && !(b as { coinage?: boolean }).coinage && ok(b.id)).sort((a, b) => a.cost - b.cost)[0]?.id
      ?? (ok('coinage') ? 'coinage' : undefined);
    if (pick) city.production = pick;
  }

  fortifyUnit(unit: Unit): void {
    if (unit.fortified) {
      this.wakeUnit(unit);
      return;
    }
    this.clearGoto(unit);
    this.clearActivity(unit);
    this.rememberMoves(unit);
    unit.fortified = true;
    unit.orders = 'fortify';
    unit.movesLeft = 0;
    unit.fortifyTurns = Math.min(2, unit.fortifyTurns + 1);
    this.log(`${UNIT_TYPES.find((u) => u.id === unit.typeId)!.name} fortified.`, 'info', undefined, [unit.civId]);
  }

  /** Mark unit done for this turn (Space / Skip) — not fortified; cleared on next turn. */
  skipUnit(unit: Unit): void {
    if (unit.civId !== this.config.playerCivId) return;
    if (unit.fortified) return;
    if (unit.movesLeft <= 0 && unit.orders === 'sleep') return;
    this.clearGoto(unit);
    this.clearActivity(unit);
    this.rememberMoves(unit);
    unit.orders = 'sleep';
    unit.movesLeft = 0;
    const name = UNIT_TYPES.find((u) => u.id === unit.typeId)?.name ?? unit.typeId;
    // SETTLER-SKIP-LOG-SPAM (b177-9): history only; the ticker no longer repeats it every turn.
    this.logQuiet(`${name} skips remaining moves.`, 'info', undefined, [unit.civId]);
  }

  /** Hostile (at war, or barbarian) units within `radius` tiles of (x, y) that `civId` can see. */
  enemiesNear(civId: number, x: number, y: number, radius = 2): Unit[] {
    const civ = this.civs[civId];
    if (!civ) return [];
    return this.units.filter((o) => {
      if (o.civId === civId || o.embarkedOn !== null) return false;
      if (cheb(this.map, o.x, o.y, x, y) > radius) return false;
      const other = this.civs[o.civId];
      if (!other) return false;
      if (!(other.isBarbarian || o.civId === BARBARIAN_CIV_ID || areAtWar(civ, other))) return false;
      return tileAt(this.map, o.x, o.y)?.visible[civId] !== false;
    });
  }

  /**
   * Sentry hook (Civ II): sentried units wake when an enemy comes within 2 tiles, with a
   * log line pinned to the unit. FORTIFY-WAKE-EVERY-TURN (b178): as in Civ II, a fortified
   * unit (in a city or in the field) never wakes by itself: it holds its post.
   */
  wakeSentriesNearEnemies(civId: number): Unit[] {
    const woken: Unit[] = [];
    for (const u of this.units) {
      if (u.civId !== civId || u.embarkedOn !== null) continue;
      if (u.orders !== 'sentry') continue;
      // Wake only for new threats: a static enemy garrison next door does not wake the
      // same sentry every turn (the foes seen at wake-up are remembered).
      // SENTRY-IN-CITY-GARRISON (b206): a sentry inside one of our own cities does not wake for
      // a rival's garrison sitting in its own city (Settler in Pisae woke for 'Greek Spearman
      // spotted in Athens'); a foe in the open still wakes it.
      const home = this.cityAt(u.x, u.y);
      const inOwnCity = !!home && home.civId === civId;
      const foes = this.enemiesNear(civId, u.x, u.y, 2).filter((o) => {
        if (!inOwnCity) return true;
        const at = this.cityAt(o.x, o.y);
        return !(at && at.civId === o.civId);
      });
      if (!foes.length) continue;
      const known = new Set(u.knownFoes ?? []);
      // …but any threat adjacent always wakes it. SENTRY-ADJACENT-CITY (b179): as in Civ II,
      // that includes an enemy garrison in a city next door (once per foe and position).
      const foe = foes.find(
        (o) =>
          this.isThreatTo(o, u) &&
          (!known.has(o.id) ||
            (cheb(this.map, o.x, o.y, u.x, u.y) <= 1 &&
              // WAKE-SPAM: the same foe still standing in the same place is reported once.
              u.lastWake !== `${o.id}@${o.x},${o.y}|${u.x},${u.y}`))
      );
      for (const o of foes) known.add(o.id);
      u.knownFoes = [...known].slice(-40);
      if (!foe) continue;
      const name = this.getUnitType(u.typeId).name;
      const foeName = `${CIVS[foe.civId]?.adjective ?? 'Enemy'} ${this.getUnitType(foe.typeId).name}`;
      u.lastWake = `${foe.id}@${foe.x},${foe.y}|${u.x},${u.y}`;
      u.orders = 'none';
      u.fortified = false;
      u.fortifyTurns = 0;
      woken.push(u);
      // b183 SENTRY-WAKE-COORDS: say where as the death toasts do ('near Thebes'), not (x,y).
      const msg = `${name} wakes: ${foeName} spotted ${this.combatPlaceLabel(foe.x, foe.y)}.`;
      if (civId === this.config.playerCivId) this.log(msg, 'combat', u);
      else this.logQuiet(msg, 'combat', u);
    }
    return woken;
  }

  /** Note the moves a unit had when an order (fortify / sentry / skip / job) ended its turn. */
  rememberMoves(unit: Unit): void {
    unit.movesBeforeOrder = { turn: this.turn, moves: unit.movesLeft };
  }

  /** Sentry (Civ II 's'): sleep until an enemy comes near; ends the unit's turn. */
  sentryUnit(unit: Unit): void {
    this.clearGoto(unit);
    this.clearActivity(unit);
    this.rememberMoves(unit);
    unit.fortified = false;
    unit.fortifyTurns = 0;
    unit.orders = 'sentry';
    unit.movesLeft = 0;
    // SENTRY-RESENTRY-NO-WAKE (b181): the player's new Sentry order is a new watch. The
    // once-per-foe/position dedupe from an earlier wake (WAKE-SPAM) must not carry over,
    // or a sentry re-posted beside a garrisoned enemy city never wakes again (Civ II wakes it).
    delete unit.lastWake;
    this.noteKnownFoes(unit);
    this.log(`${this.getUnitType(unit.typeId).name} on sentry duty.`, 'info', unit);
  }

  /**
   * Clear fortify/sleep/sentry/Goto so the unit can take orders again. Waking never
   * grants moves: a unit put to rest this turn gets back only the moves it had then
   * (so a mistaken Fortify is undone); an exhausted unit stays exhausted (ORD-04).
   */
  wakeUnit(unit: Unit): void {
    const ut = UNIT_TYPES.find((u) => u.id === unit.typeId)!;
    unit.fortified = false;
    unit.fortifyTurns = 0;
    // GOTO-SILENT-DROP: waking a unit on its way cancels the Goto — said, not just "awake".
    const hadGoto = this.noteGotoDropped(unit, 'cancelled: the unit is awake and awaits orders');
    this.clearGoto(unit);
    this.clearActivity(unit);
    unit.orders = 'none';
    const saved = unit.movesBeforeOrder;
    if (unit.movesLeft <= 0 && saved && saved.turn === this.turn) unit.movesLeft = Math.max(0, saved.moves);
    unit.movesBeforeOrder = null;
    if (!hadGoto) this.log(`${ut.name} awake.`, 'info', undefined, [unit.civId]);
  }

  /**
   * Start a terrain job (Civ II): the unit is busy for several turns. Settlers put in
   * 1 work point per turn, Engineers 2; several workers on one tile doing the same job
   * pool their work. Returns false (with a log line for the player) when not allowed.
   */
  improveTile(unit: Unit, kind: TerrainJob): boolean {
    // Civ II keys: 'r' on a road lays railroad; 'i' on irrigation builds farmland.
    const here = tileAt(this.map, unit.x, unit.y);
    if (here && kind === 'road' && (here.road || this.cityAt(unit.x, unit.y)) && this.jobCheck(unit, 'rail').ok) kind = 'rail';
    if (here && kind === 'irrigation' && here.improvement === 'irrigation' && this.jobCheck(unit, 'farmland').ok) kind = 'farmland';
    const chk = this.jobCheck(unit, kind);
    if (!chk.ok) {
      // TOAST-IN-REPORT (b222): a refusal is a toast, not a Log/report line.
      if (chk.reason) this.statusMessage = chk.reason;
      return false;
    }
    // CLEAN-DOUBLE-LOG (b223): the same order again changes nothing and logs nothing.
    if (unit.activity === kind && unit.orders === 'work') {
      this.statusMessage = `${this.getUnitType(unit.typeId).name} ${hasHave(this.getUnitType(unit.typeId).name)} that order already (${JOB_LABEL[kind]}, ${plural(this.jobTurnsLeft(unit, kind), 'turn')} left).`;
      return true;
    }
    this.clearGoto(unit);
    unit.fortified = false;
    unit.fortifyTurns = 0;
    const queued = unit.movesLeft <= 0 && unit.activity !== kind;
    if (unit.activity !== kind) unit.workTurns = 0;
    if (queued) unit.workFrom = this.turn + 1;
    else if (unit.activity !== kind) delete unit.workFrom;
    if (unit.movesLeft > 0) this.rememberMoves(unit);
    unit.activity = kind;
    unit.orders = 'work';
    unit.movesLeft = 0;
    const turns = this.jobTurnsLeft(unit, kind);
    const name = this.getUnitType(unit.typeId).name;
    this.log(
      queued
        ? `${name} will begin ${JOB_LABEL[kind]} next turn (no moves left now; ${turns} turn${turns === 1 ? '' : 's'}).`
        : `${name} begins ${JOB_LABEL[kind]} (${turns} turn${turns === 1 ? '' : 's'}).`,
      'info',
      unit
    );
    return true;
  }

  /** Base Civ II turns for a job on this tile (before worker speed). */
  jobBaseTurns(tile: { terrain: Terrain }, kind: TerrainJob): number {
    const t = tile.terrain;
    const tf = TERRAFORM[t];
    switch (kind) {
      case 'road':
        return t === 'mountains' ? 6 : ['hills', 'forest', 'swamp', 'jungle', 'glacier'].includes(t) ? 4 : 2;
      case 'rail':
        return 3;
      case 'irrigation':
        if (typeof tf?.irrigate === 'string') return t === 'forest' ? 5 : 15;
        return 5;
      case 'farmland':
        return 5;
      case 'mine':
        if (typeof tf?.mine === 'string') return t === 'grassland' ? 10 : 15;
        return t === 'desert' ? 5 : t === 'glacier' ? 15 : 10;
      case 'transform':
        return 24;
      case 'clean':
      case 'fortress':
      case 'airbase':
        return 3;
    }
  }

  /** Work points per turn: Engineers work at 2× (Civ II). */
  workRate(unit: Unit): number {
    return this.getUnitType(unit.typeId).engineer ? 2 : 1;
  }

  /** Turns this unit alone needs for `kind` on its tile (ignores work already done). */
  jobTurns(unit: Unit, kind: TerrainJob): number {
    const tile = tileAt(this.map, unit.x, unit.y);
    if (!tile) return 0;
    return Math.ceil(this.jobBaseTurns(tile, kind) / this.workRate(unit));
  }

  /** Turns left for the job on the unit's tile, pooling every worker already on it. */
  jobTurnsLeft(unit: Unit, kind: TerrainJob = unit.activity as TerrainJob): number {
    const tile = tileAt(this.map, unit.x, unit.y);
    if (!tile || !kind) return 0;
    const crew = this.units.filter(
      (u) => u.civId === unit.civId && u.x === unit.x && u.y === unit.y && (u.activity === kind || u.id === unit.id)
    );
    const done = crew.reduce((a, u) => a + (u.activity === kind ? u.workTurns ?? 0 : 0), 0);
    const rate = crew.reduce((a, u) => a + this.workRate(u), 0);
    const need = this.jobBaseTurns(tile, kind) - done;
    return Math.max(1, Math.ceil(need / Math.max(1, rate)));
  }

  /**
   * Progress of the unit's terrain job for the UI, in turns for the whole crew on the
   * tile: e.g. { label: 'Irrigating 3/5', done: 3, total: 5 }. Null when idle.
   */
  jobProgress(unit: Unit): { kind: TerrainJob; label: string; done: number; total: number } | null {
    const kind = unit.activity;
    const tile = tileAt(this.map, unit.x, unit.y);
    if (!kind || !tile) return null;
    const crew = this.units.filter((u) => u.civId === unit.civId && u.x === unit.x && u.y === unit.y && u.activity === kind);
    const rate = Math.max(1, crew.reduce((a, u) => a + this.workRate(u), 0));
    const points = crew.reduce((a, u) => a + (u.workTurns ?? 0), 0);
    const done = Math.floor(points / rate);
    const total = done + this.jobTurnsLeft(unit, kind);
    const verb: Record<TerrainJob, string> = {
      road: 'Building road',
      rail: 'Laying rail',
      irrigation: typeof TERRAFORM[tile.terrain]?.irrigate === 'string' ? 'Clearing' : 'Irrigating',
      mine: typeof TERRAFORM[tile.terrain]?.mine === 'string' ? 'Converting' : 'Mining',
      farmland: 'Farming',
      fortress: 'Building fortress',
      clean: 'Cleaning',
      transform: 'Transforming',
      airbase: 'Building airbase',
    };
    return { kind, label: `${verb[kind]} ${done}/${total}`, done, total };
  }

  /** Whether `unit` may start `kind` on its tile now (no side effects). */
  jobCheck(unit: Unit, kind: TerrainJob): { ok: boolean; reason: string } {
    const no = (reason: string) => ({ ok: false, reason });
    const ut = UNIT_TYPES.find((u) => u.id === unit.typeId);
    if (!ut?.settler) return no('Only Settlers and Engineers can work terrain.');
    const civ = this.civs[unit.civId];
    if (!civ) return no('');
    if (unit.embarkedOn !== null) return no('Disembark first.');
    // ZERO-MOVES-ORDER (b222): Civ II takes a terrain order with no moves left; the work starts
    // next turn (improveTile sets workFrom).
    const tile = tileAt(this.map, unit.x, unit.y)!;
    if (kind === 'clean') return tile.pollution || tile.fallout ? { ok: true, reason: '' } : no('No pollution here.');
    if (tile.terrain === 'ocean') return no('Cannot improve ocean.');
    switch (kind) {
      case 'road':
        if (tile.road) return no('Road already present.');
        if (this.cityAt(unit.x, unit.y)) return no('Cities already have roads.');
        if (tile.river && !civ.techs.includes('bridge_building')) return no('Bridge Building required for roads on rivers.');
        return { ok: true, reason: '' };
      case 'rail':
        if (!civ.techs.includes('railroad')) return no('Railroad tech required.');
        if (tile.rail) return no('Railroad already present.');
        if (!tile.road && !this.cityAt(unit.x, unit.y)) return no('Build a road first.');
        return { ok: true, reason: '' };
      case 'fortress':
        if (!civ.techs.includes('construction')) return no('Construction required for fortress.');
        if (tile.improvement === 'fortress') return no('Fortress already present.');
        if (this.cityAt(unit.x, unit.y)) return no('Cannot build a fortress in a city.');
        return { ok: true, reason: '' };
      case 'farmland':
        if (!civ.techs.includes('refrigeration')) return no('Refrigeration tech required for farmland.');
        if (tile.improvement === 'farmland') return no('Farmland already present.');
        if (tile.improvement !== 'irrigation' && !this.cityAt(unit.x, unit.y)) return no('Farmland needs irrigation first.');
        return { ok: true, reason: '' };
      case 'irrigation': {
        const res = TERRAFORM[tile.terrain]?.irrigate ?? null;
        if (res === null) return no(`Cannot irrigate ${TERRAIN_NAMES[tile.terrain]}.`);
        if (typeof res === 'string') return { ok: true, reason: '' };
        if (tile.improvement === 'irrigation' || tile.improvement === 'farmland') return no('Already irrigated.');
        if (!this.hasWaterSource(tile.x, tile.y)) return no('Irrigation needs an adjacent river, lake, ocean, city or irrigated tile.');
        return { ok: true, reason: '' };
      }
      case 'mine': {
        const res = TERRAFORM[tile.terrain]?.mine ?? null;
        if (res === null) return no(`Cannot mine ${TERRAIN_NAMES[tile.terrain]}.`);
        if (typeof res === 'string') return this.cityAt(unit.x, unit.y) ? no('Cannot change terrain under a city.') : { ok: true, reason: '' };
        if (tile.improvement === 'mine') return no('Mine already present.');
        return { ok: true, reason: '' };
      }
      case 'airbase':
        // Civ II: Settlers/Engineers build an Airbase (Radio): aircraft refuel there.
        if (!civ.techs.includes('radio')) return no('Radio required for an airbase.');
        if (tile.improvement === 'airbase') return no('Airbase already present.');
        if (this.cityAt(unit.x, unit.y)) return no('Cities already serve as airbases.');
        return { ok: true, reason: '' };
      case 'transform': {
        if (!ut.engineer) return no('Only Engineers can transform terrain.');
        const to = TERRAFORM[tile.terrain]?.transform ?? null;
        if (!to) return no(`${TERRAIN_NAMES[tile.terrain]} cannot be transformed.`);
        return { ok: true, reason: '' };
      }
    }
    return no('');
  }

  /** Apply a finished job to a tile. Returns the log line, or null if it no longer applies. */
  private applyJob(x: number, y: number, kind: TerrainJob): string | null {
    const tile = tileAt(this.map, x, y)!;
    switch (kind) {
      case 'clean':
        if (!tile.pollution && !tile.fallout) return null;
        // Civ II: pollution is cleaned first, then fallout (each takes a job).
        if (tile.pollution) tile.pollution = false;
        else tile.fallout = false;
        return tile.fallout ? 'Pollution cleaned (fallout remains)' : 'Pollution cleaned';
      case 'airbase':
        tile.improvement = 'airbase';
        return 'Airbase built';
      case 'road':
        if (tile.road) return null;
        tile.road = true;
        return 'Road built';
      case 'rail':
        if (tile.rail) return null;
        tile.road = true;
        tile.rail = true;
        return 'Railroad built';
      case 'fortress':
        tile.improvement = 'fortress';
        return 'Fortress built';
      case 'farmland':
        tile.improvement = 'farmland';
        return 'Farmland built';
      case 'irrigation': {
        const res = TERRAFORM[tile.terrain]?.irrigate ?? null;
        if (res === null) return null;
        if (typeof res === 'string') {
          const from = TERRAIN_NAMES[tile.terrain];
          this.convertTerrain(tile, res);
          return `${from} cleared to ${TERRAIN_NAMES[res]}`;
        }
        if (tile.improvement === 'irrigation' || tile.improvement === 'farmland') return null;
        tile.improvement = 'irrigation';
        return 'Irrigation built';
      }
      case 'mine': {
        const res = TERRAFORM[tile.terrain]?.mine ?? null;
        if (res === null) return null;
        if (typeof res === 'string') {
          const from = TERRAIN_NAMES[tile.terrain];
          this.convertTerrain(tile, res);
          return `${from} ${res === 'forest' ? 'planted with' : 'turned to'} ${TERRAIN_NAMES[res]}`;
        }
        tile.improvement = 'mine';
        return 'Mine built';
      }
      case 'transform': {
        const to = TERRAFORM[tile.terrain]?.transform ?? null;
        if (!to) return null;
        const from = TERRAIN_NAMES[tile.terrain];
        this.convertTerrain(tile, to);
        return `${from} transformed into ${TERRAIN_NAMES[to]}`;
      }
    }
  }

  /**
   * End-of-turn terrain work for every civ: each busy worker adds its rate, crews on
   * the same tile+job pool their points, and finished jobs free the whole crew.
   */
  processTerrainWork(): void {
    const crews = new Map<string, Unit[]>();
    for (const u of this.units) {
      if (!u.activity) continue;
      if (u.embarkedOn !== null) {
        u.activity = null;
        u.workTurns = 0;
        continue;
      }
      if (u.workFrom !== undefined) {
        if (this.turn < u.workFrom) continue;
        delete u.workFrom;
      }
      u.workTurns = (u.workTurns ?? 0) + this.workRate(u);
      const k = `${u.civId}:${u.x},${u.y}:${u.activity}`;
      const list = crews.get(k);
      if (list) list.push(u);
      else crews.set(k, [u]);
    }
    for (const crew of crews.values()) {
      this.safely('terrain work', () => {
        const lead = crew[0]!;
        const kind = lead.activity!;
        const tile = tileAt(this.map, lead.x, lead.y)!;
        const done = crew.reduce((a, u) => a + (u.workTurns ?? 0), 0);
        if (done < this.jobBaseTurns(tile, kind)) return;
        const before = landAssets(tile);
        const msg = this.applyJob(lead.x, lead.y, kind);
        // PILLAGE-MISATTRIBUTION: a mine over irrigation or a transform is work, not pillage.
        this.noteLandChange(lead.x, lead.y, before, 'work');
        for (const u of crew) {
          u.activity = null;
          u.workTurns = 0;
          if (u.orders === 'work') u.orders = 'none';
        }
        if (msg && lead.civId === this.config.playerCivId) this.logTerrainWork(msg, lead.x, lead.y);
      });
    }
  }

  /**
   * TERRAIN-WORK-REPORT: one log line per finished job of the player's workers ("Mine built
   * near Rome."), pinned to the tile and tagged 'work' so the turn report keeps (and groups) it.
   */
  private logTerrainWork(msg: string, x: number, y: number): void {
    const pid = this.config.playerCivId;
    // PLACE-LABEL-SINGLE-SOURCE (b189): the same player-known place as every other line.
    const where = this.combatPlaceLabel(x, y);
    const text = `${msg} ${where}.`;
    // Routine work: ours, but tagged 'work' so it never outlives real news when the log trims.
    this.log(text, 'info', { x, y }, [pid], { tag: 'work' });
    const e = this.logEntries[this.logEntries.length - 1];
    if (e && e.text === text) e.tag = 'work';
  }

  /** Stop any terrain job (moving, fortifying, waking). */
  clearActivity(unit: Unit): void {
    if (!unit.activity && unit.orders !== 'work') return;
    unit.activity = null;
    unit.workTurns = 0;
    if (unit.orders === 'work') unit.orders = 'none';
  }

  /** Legacy helper (pre multi-turn work): Settlers spend the turn, Engineers one move. */
  spendWork(unit: Unit): void {
    const ut = this.getUnitType(unit.typeId);
    unit.movesLeft = ut.engineer ? Math.max(0, Math.round((unit.movesLeft - 1) * 3) / 3) : 0;
  }

  /** Civ II irrigation source: river here, or adjacent ocean/lake, river, irrigation or city. */
  hasWaterSource(x: number, y: number): boolean {
    const here = tileAt(this.map, x, y);
    if (here?.river) return true;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const n = tileAt(this.map, x + dx, y + dy);
        if (!n) continue;
        if (n.terrain === 'ocean' || n.river) return true;
        if (n.improvement === 'irrigation' || n.improvement === 'farmland') return true;
        if (this.cityAt(n.x, n.y)) return true;
      }
    }
    return false;
  }

  /** Change a tile's terrain (terraform): clears farm/mine; keeps roads, fortress, special id. */
  convertTerrain(tile: { terrain: Terrain; improvement: string | null }, to: Terrain): void {
    tile.terrain = to;
    if (tile.improvement !== 'fortress') (tile as { improvement: string | null }).improvement = null;
  }

  /**
   * Terraform options on the unit's tile (for UI buttons / AI): what each order would do,
   * with the Civ II turn count for this unit (labels end in "· Nt"). `turns` lists every
   * job this unit may start here now → turns for this unit alone.
   */
  terraformOptions(unit: Unit): {
    irrigate: string | null;
    mine: string | null;
    transform: string | null;
    turns: Partial<Record<TerrainJob, number>>;
  } {
    const tile = tileAt(this.map, unit.x, unit.y);
    const ut = this.getUnitType(unit.typeId);
    if (!tile || !ut?.settler) return { irrigate: null, mine: null, transform: null, turns: {} };
    const tf = TERRAFORM[tile.terrain];
    const turns: Partial<Record<TerrainJob, number>> = {};
    for (const k of ['road', 'rail', 'irrigation', 'mine', 'farmland', 'fortress', 'clean', 'transform'] as TerrainJob[]) {
      if (this.jobCheck({ ...unit, movesLeft: Math.max(1, unit.movesLeft) }, k).ok) turns[k] = this.jobTurns(unit, k);
    }
    // Yield first (+1 shield), then turns once — titles use the label as-is (no doubled "· Nt · N turns").
    const turnBit = (k: TerrainJob) => (turns[k] ? ` · ${plural(turns[k]!, 'turn')}` : '');
    const label = (v: number | Terrain | null, what: string, k: TerrainJob) =>
      v === null ? null : (typeof v === 'number' ? `+${plural(v, what)}` : `→ ${TERRAIN_NAMES[v]}`) + turnBit(k);
    return {
      irrigate: label(tf.irrigate, 'food', 'irrigation'),
      mine: label(tf.mine, 'shield', 'mine'),
      transform: ut.engineer && tf.transform ? `→ ${TERRAIN_NAMES[tf.transform]}${turnBit('transform')}` : null,
      turns,
    };
  }

  // ---------------------------------------------------------------------------
  // Rates, research cost, research goal
  // ---------------------------------------------------------------------------

  /** Max science/tax/luxury rate in tenths for this civ's government (Civ II). */
  maxRate(civ: CivState): number {
    return govMaxRate(civ);
  }

  /** Max science rate in tenths (0 during Anarchy). */
  maxScienceRate(civ: CivState): number {
    return civ.anarchyTurns > 0 ? 0 : govMaxRate(civ);
  }

  /** Beakers the civ needs for `techId` now (Civ II: grows with techs known; difficulty for the human). */
  /**
   * Beakers this civ adds to research at turn end — the exact figure
   * processCivEconomy applies: cities in civil disorder yield none, each city's
   * science is floored at 0, AI civs get their difficulty multiplier.
   */
  /**
   * RESEARCH-OVERFLOW (b226): the turn's beakers city by city, in the order Civ II adds them
   * (the most recently founded city first). Sums to researchBeakers(civ).
   */
  researchBeakerParts(civ: CivState): number[] {
    const raw: number[] = [];
    const mine = this.cities.filter((c) => c.civId === civ.id && !isInDisorder(c)).sort((a, b) => b.id - a.id);
    for (const city of mine) raw.push(Math.max(0, calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities).science));
    if (civ.id === this.config.playerCivId) return raw;
    const m = difficultyProfile(this.config.difficulty).aiScience;
    let cum = 0;
    let prev = 0;
    return raw.map((b) => {
      cum += b;
      const now = Math.floor(cum * m);
      const part = now - prev;
      prev = now;
      return part;
    });
  }

  researchBeakers(civ: CivState): number {
    let beakers = 0;
    for (const city of this.cities) {
      if (city.civId !== civ.id || isInDisorder(city)) continue;
      const yld = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
      beakers += Math.max(0, yld.science);
    }
    if (civ.id !== this.config.playerCivId) {
      beakers = Math.floor(beakers * difficultyProfile(this.config.difficulty).aiScience);
    }
    return beakers;
  }

  /**
   * Turns left on `techId` (default: current research) at the civ's real beaker
   * rate and real (scaled) cost. Infinity when no beakers flow; null when there is
   * nothing to estimate. The one ETA helper for HUD, tech tree, picker and advisors.
   */
  researchTurns(civ: CivState, techId: string | null = civ.researching, beakers = this.researchBeakers(civ)): number | null {
    const tech = techId ? getTech(techId) : undefined;
    if (!tech) return null;
    return estimateResearchTurns(civ, tech, beakers, this.researchCost(civ, tech.id));
  }

  researchCost(civ: CivState, techId?: string): number {
    const human = civ.id === this.config.playerCivId ? difficultyProfile(this.config.difficulty).humanResearch : 1;
    // Tiny Duel starts deep in the tree: keep its late techs about as quick as before.
    const scale =
      this.config.scenario === 'tiny'
        ? 0.5
        : mapResearchScale(this.config.mapSize, this.map ? this.map.width * this.map.height : undefined);
    return researchCostFor(civ, techId, human * scale * researchMultOf(this.config));
  }

  researchCostFn(civ: CivState): (techId: string) => number {
    return (id) => this.researchCost(civ, id);
  }

  /**
   * Set (or clear with null) the player's research goal. If nothing is being
   * researched, starts the first prerequisite now. Returns a status line.
   */
  setResearchGoal(techId: string | null, civId = this.config.playerCivId): string {
    const civ = this.civs[civId];
    if (!civ) return '';
    if (!techId) {
      civ.researchGoal = null;
      return 'Research goal cleared.';
    }
    const tech = getTech(techId);
    if (!tech || civ.techs.includes(techId)) return 'Already known.';
    civ.researchGoal = techId;
    if (!civ.researching) advanceResearchGoal(civ);
    const steps = techPathTo(civ, techId).length;
    return `Research goal: ${tech.name} (${steps} advance${steps === 1 ? '' : 's'}).`;
  }

  // ---------------------------------------------------------------------------
  // Standing orders: Explore / Auto-work, hostile interrupts
  // ---------------------------------------------------------------------------

  /** Remember which hostiles are in view now so only new arrivals interrupt the order. */
  private noteKnownFoes(u: Unit): void {
    u.knownFoes = this.enemiesNear(u.civId, u.x, u.y, 2).map((o) => o.id);
  }

  /**
   * Hostile units newly within 2 tiles cancel Explore / Goto / Auto (sentries are
   * handled by wakeSentriesNearEnemies). Returns interrupted units.
   */
  interruptOrdersNearEnemies(civId: number): Unit[] {
    const hit: Unit[] = [];
    for (const u of this.units) {
      if (u.civId !== civId || u.embarkedOn !== null) continue;
      if (u.orders !== 'explore' && u.orders !== 'goto' && u.orders !== 'auto') continue;
      // AUTO-ENGINEERS-WALK-INTO-BARBS: automated workers use the reach-based check (every
      // visible hostile that could attack them this turn, seen before or not).
      if (u.orders === 'auto' && this.getUnitType(u.typeId).settler) {
        if (this.autoWorkGuard(u)) hit.push(u);
        continue;
      }
      if (this.checkOrderInterrupt(u)) hit.push(u);
    }
    return hit;
  }

  /**
   * Could `foe` plausibly attack `u` where it stands? Non-combat units never threaten;
   * land units cannot reach a ship at sea.
   */
  isThreatTo(foe: Unit, u: Unit): boolean {
    const ft = this.getUnitType(foe.typeId);
    if (ft.attack <= 0) return false;
    const tile = tileAt(this.map, u.x, u.y);
    if (!tile) return false;
    const atSea = isOcean(tile) && !this.cityAt(u.x, u.y);
    if (atSea && ft.domain === 'land') return false;
    return true;
  }

  /**
   * Goto keeps going past `foe` (Civ II feel): the foe is the Goto's own target (on the
   * destination tile, e.g. the garrison of the city being attacked), it is no threat
   * (civilians; land units vs ships), or we are a combat unit it would likely lose to.
   */
  gotoIgnoresFoe(u: Unit, foe: Unit): boolean {
    const goal = u.gotoPath?.[u.gotoPath.length - 1];
    if (goal && foe.x === goal.x && foe.y === goal.y) return true;
    if (!this.isThreatTo(foe, u)) return true;
    const ut = this.getUnitType(u.typeId);
    if (ut.role === 'military' || ut.role === 'naval') {
      const tile = tileAt(this.map, u.x, u.y)!;
      const city = this.cityAt(u.x, u.y);
      const own = city && city.civId === u.civId ? city : undefined;
      const odds = attackWinChance(
        foe,
        u,
        tile,
        own,
        techAttackBonus(this.civs[foe.civId]!, foe),
        techDefenseBonus(this.civs[u.civId]!, u, !!own)
      );
      if (odds < 0.5) return true;
    }
    return false;
  }

  /**
   * AUTO-ENGINEERS-WALK-INTO-BARBS: a visible hostile that could attack a unit of `u`'s civ
   * standing on (x,y) within one turn: within its move range (Barbarian Cavalry: 2 tiles),
   * not just adjacent. Barbarians count. Own city tiles count as safe. Cheap: one pass over
   * the units within AUTO_THREAT_SCAN tiles.
   */
  autoWorkThreat(u: Unit, x = u.x, y = u.y): Unit | null {
    const city = this.cityAt(x, y);
    if (city && city.civId === u.civId) return null;
    const tile = tileAt(this.map, x, y);
    if (!tile) return null;
    const atSea = isOcean(tile);
    let best: Unit | null = null;
    let bestD = Infinity;
    for (const o of this.enemiesNear(u.civId, x, y, AUTO_THREAT_SCAN)) {
      const ft = this.getUnitType(o.typeId);
      if (ft.attack <= 0) continue;
      if (atSea && ft.domain === 'land') continue;
      if (!atSea && ft.domain === 'sea') {
        // Ships only reach the shore next to them.
        if (cheb(this.map, o.x, o.y, x, y) > 1) continue;
      }
      const reach = ft.domain === 'sea' ? 1 : Math.max(1, Math.ceil(this.unitMaxMoves(o.civId, o.typeId)));
      const d = cheb(this.map, o.x, o.y, x, y);
      if (d > reach || d >= bestD) continue;
      best = o;
      bestD = d;
    }
    return best;
  }

  /**
   * AUTO-ENGINEERS-WALK-INTO-BARBS: an automated worker within reach of a visible hostile
   * stops (log: "… stopped: Barbarian Cavalry sighted …") and falls back to a nearby city of
   * ours when one is close enough to reach. Returns true when it stopped.
   */
  autoWorkGuard(u: Unit, seen?: Unit): boolean {
    // `seen`: a hostile the auto-work walk stopped short of (the walk has already reset the
    // unit's orders, so they are not checked then).
    if ((!seen && u.orders !== 'auto') || !this.units.includes(u)) return false;
    const foe = seen ?? this.autoWorkThreat(u);
    if (!foe) return false;
    this.autoWorkHalted = u.id;
    const name = this.getUnitType(u.typeId).name;
    const foeName = `${CIVS[foe.civId]?.adjective ?? 'Enemy'} ${this.getUnitType(foe.typeId).name}`;
    const at = this.combatPlaceLabel(u.x, u.y);
    this.clearGoto(u);
    this.clearActivity(u);
    u.orders = 'none';
    // Fall back: the nearest own city within this turn's moves that is not itself in reach.
    const moves = Math.max(1, Math.floor(this.unitMoveAllowance(u)));
    const home = this.cities
      .filter((c) => c.civId === u.civId && cheb(this.map, c.x, c.y, u.x, u.y) <= moves)
      .sort((a, b) => cheb(this.map, a.x, a.y, u.x, u.y) - cheb(this.map, b.x, b.y, u.x, u.y) || a.id - b.id)[0];
    let fell = '';
    if (home && u.movesLeft > 0) {
      const path = this.findUnitPath(u, home.x, home.y, { optimistic: false });
      if (path.length && path.length <= moves) {
        for (const step of path) {
          if (u.movesLeft <= 0 || !this.units.includes(u)) break;
          if (this.unitsAt(step.x, step.y).some((o) => o.civId !== u.civId)) break;
          // From a safe tile, never step into a hostile's reach (own city tiles are safe).
          if (!this.autoWorkThreat(u) && this.autoWorkThreat(u, step.x, step.y)) break;
          if (!this.moveUnit(u, step.x, step.y)) break;
        }
        if (u.x === home.x && u.y === home.y) fell = `; fell back to ${home.name}`;
      }
    }
    u.knownFoes = [...new Set([...(u.knownFoes ?? []), foe.id])].slice(-40);
    // AUTO-STOP-LOG-DUPES: re-Auto, the next-unit pick and the turn's standing orders can all
    // stop the same crew again; it is said once per crew per turn.
    const turn = this.logTurn();
    if (this.autoWorkStopLogged.get(u.id) === turn) return true;
    this.autoWorkStopLogged.set(u.id, turn);
    if (this.autoWorkStopLogged.size > 400) {
      for (const [id, t] of this.autoWorkStopLogged) if (t < turn) this.autoWorkStopLogged.delete(id);
    }
    const msg = `Auto-work ${name} ${at} stopped: ${foeName} sighted ${this.combatPlaceLabel(foe.x, foe.y)}${fell}.`;
    if (u.civId === this.config.playerCivId) this.log(msg, 'combat', u, [u.civId, foe.civId]);
    else this.logQuiet(msg, 'combat', u, [u.civId, foe.civId]);
    return true;
  }

  /**
   * True (and the order is cancelled, with a log line) if a new threat came into view.
   * Foes already seen since the order was given never interrupt it again, nor do
   * foes the order may ignore (see gotoIgnoresFoe; Explore/Auto ignore non-threats).
   */
  private checkOrderInterrupt(u: Unit): boolean {
    const foes = this.enemiesNear(u.civId, u.x, u.y, 2);
    const known = new Set(u.knownFoes ?? []);
    const fresh = foes.find(
      (o) => !known.has(o.id) && (u.orders === 'goto' ? !this.gotoIgnoresFoe(u, o) : this.isThreatTo(o, u))
    );
    for (const o of foes) known.add(o.id);
    u.knownFoes = [...known].slice(-40);
    if (!fresh) return false;
    const what = u.orders === 'explore' ? 'Exploring' : u.orders === 'auto' ? 'Auto-work' : 'Goto';
    const aim = u.orders === 'goto' ? (u.gotoGoal ? { ...u.gotoGoal } : u.gotoPath?.length ? { ...u.gotoPath[u.gotoPath.length - 1]! } : null) : null;
    const name = this.getUnitType(u.typeId).name;
    const foeName = `${CIVS[fresh.civId]?.adjective ?? 'Enemy'} ${this.getUnitType(fresh.typeId).name}`;
    this.clearGoto(u);
    this.clearActivity(u);
    u.orders = 'none';
    // GOTO-STOPPED-RESUMES: a stopped Goto drops what it was going to do on arrival (a
    // Caravan's trade route), so a later manual step never finishes the old order.
    u.arrivalAction = null;
    const msg = aim && (aim.x !== u.x || aim.y !== u.y)
      ? this.gotoStopLine(u, aim, `${foeName} sighted ${this.combatPlaceLabel(fresh.x, fresh.y)}`, 'stopped')
      : `${what} ${name} ${this.combatPlaceLabel(u.x, u.y)} stopped: ${foeName} sighted ${this.combatPlaceLabel(fresh.x, fresh.y)}.`;
    if (u.civId === this.config.playerCivId) this.noteOrderStop(u);
    if (u.civId === this.config.playerCivId) this.log(msg, 'combat', u, [u.civId, fresh.civId]);
    else this.logQuiet(msg, 'combat', u, [u.civId, fresh.civId]);
    return true;
  }

  /**
   * GOTO-SIGHTED-NO-REPROMPT: player units whose standing order a sighting just stopped
   * (this turn). The UI offers them for orders first instead of skipping past them.
   */
  declare orderStops?: { turn: number; ids: number[] };

  noteOrderStop(u: Unit): void {
    if (!this.orderStops || this.orderStops.turn !== this.turn) this.orderStops = { turn: this.turn, ids: [] };
    if (!this.orderStops.ids.includes(u.id)) this.orderStops.ids.push(u.id);
  }

  /** Take (and forget) the stopped-order mark for unit `id`; true when it was set this turn. */
  takeOrderStop(id: number): boolean {
    const st = this.orderStops;
    if (!st || st.turn !== this.turn) return false;
    const i = st.ids.indexOf(id);
    if (i < 0) return false;
    st.ids.splice(i, 1);
    return true;
  }

  /** Execute Goto / Explore / Auto orders for a civ's units (player: each new turn). */
  runStandingOrders(civId: number): void {
    for (const u of this.units.filter((x) => x.civId === civId)) {
      if (!this.units.includes(u)) continue;
      if (u.orders === 'goto') this.safely('goto', () => this.advanceGoto(u));
      else if (u.orders === 'explore') this.safely('explore', () => this.runExplore(u));
      else if (u.orders === 'auto') this.safely('auto-work', () => this.runAutoWork(u));
    }
  }

  /** Explore order (Civ II "X"): walk toward the nearest unexplored area or known hut. */
  setExplore(u: Unit): boolean {
    const ut = this.getUnitType(u.typeId);
    if (ut.domain === 'air' || u.embarkedOn !== null) {
      if (u.civId === this.config.playerCivId) this.log('That unit cannot explore.', 'info', undefined, [u.civId]);
      return false;
    }
    this.clearGoto(u);
    this.clearActivity(u);
    u.fortified = false;
    u.fortifyTurns = 0;
    u.orders = 'explore';
    this.noteKnownFoes(u);
    this.runExplore(u);
    return u.orders === 'explore' || u.movesLeft <= 0 || !this.units.includes(u);
  }

  /** Tile to explore next: nearest reachable known tile bordering the unknown (huts first). */
  exploreTarget(u: Unit): { x: number; y: number } | null {
    const ut = this.getUnitType(u.typeId);
    const civ = u.civId;
    const { width: w, height: h, tiles } = this.map;
    const seen = new Int32Array(w * h).fill(-1);
    const q: number[] = [u.y * w + u.x];
    seen[q[0]!] = 0;
    let best: { x: number; y: number } | null = null;
    let bs = Infinity;
    const sight = this.unitVision(u.typeId);
    const passable = (x: number, y: number): boolean => {
      const t = tiles[y]![x]!;
      if (!t.explored[civ]) return false;
      const c = this.cityAt(x, y);
      if (c && c.civId !== civ) return false;
      if (this.unitsAt(x, y).some((o) => o.civId !== civ)) return false;
      if (ut.domain === 'land') return isLand(t);
      if (ut.domain === 'sea') {
        if (!isOcean(t) && !(c && c.civId === civ)) return false;
        if (ut.coastalOnly && !techOpenOcean(this.civs[civ]!) && !this.hasWonder(civ, 'lighthouse') && !this.nearLand(x, y)) return false;
        return true;
      }
      return false;
    };
    // FOG-FOLLOWUP: Dijkstra over the unit's real step cost (forest/hills/roads), in turns of
    // movement. A frontier tile scores turns − reveal/2: the scout goes where one move charts
    // the most unknown, and never targets explored land with nothing new around it.
    const full = Math.max(1, this.unitMoveAllowance(u));
    const dist = new Float64Array(w * h).fill(Infinity);
    dist[q[0]!] = 0;
    const heap: [number, number][] = [[0, q[0]!]];
    const pop = (): [number, number] | undefined => {
      let bi = 0;
      for (let k = 1; k < heap.length; k++) if (heap[k]![0] < heap[bi]![0]) bi = k;
      const top = heap[bi]!;
      heap[bi] = heap[heap.length - 1]!;
      heap.pop();
      return top;
    };
    const REVEAL_W = 0.5;
    const maxBonus = REVEAL_W * (2 * sight + 1) ** 2 + 3;
    while (heap.length) {
      const [d, i] = pop()!;
      if (d > dist[i]!) continue;
      if (d - maxBonus > bs) break;
      const x = i % w;
      const y = (i / w) | 0;
      if (i !== q[0]) {
        const t = tiles[y]![x]!;
        let unknown = 0;
        for (let dy = -sight; dy <= sight; dy++) {
          for (let dx = -sight; dx <= sight; dx++) {
            const n = tileAt(this.map, x + dx, y + dy);
            if (n && !n.explored[civ]) unknown++;
          }
        }
        const s = t.hut && ut.domain === 'land' ? d - 3 : unknown ? d - unknown * REVEAL_W : Infinity;
        if (s < bs) {
          bs = s;
          best = { x, y };
        }
      }
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = wrapX(this.map, x + dx);
          const ny = y + dy;
          if (!inMap(this.map, nx, ny)) continue;
          const ni = ny * w + nx;
          if (!passable(nx, ny)) continue;
          // A step costs at most a whole turn (Civ II: a full-move unit always gets in).
          const c = Math.min(1, this.stepCost(u, x, y, nx, ny) / full) + 1e-3;
          if (d + c < dist[ni]!) {
            dist[ni] = d + c;
            heap.push([d + c, ni]);
          }
        }
      }
    }
    void seen;
    return best;
  }

  /** Spend this turn's moves exploring; ends the order when nothing is left. */
  runExplore(u: Unit): void {
    if (u.orders !== 'explore') return;
    let guard = 0;
    while (u.movesLeft > 0 && u.orders === 'explore' && this.units.includes(u) && guard++ < 16) {
      const target = this.exploreTarget(u);
      const path = target ? this.findUnitPath(u, target.x, target.y) : [];
      if (!target || !path.length) {
        u.orders = 'none';
        const name = this.getUnitType(u.typeId).name;
        const msg = `${name} ${this.combatPlaceLabel(u.x, u.y)} has nothing left to explore.`;
        if (u.civId === this.config.playerCivId) this.log(msg, 'info', u);
        return;
      }
      const step = path[0]!;
      const status = this.statusMessage;
      if (!this.moveUnit(u, step.x, step.y, { keepGoto: true })) {
        // Terrain cost exceeds the moves left: resume next turn. EXPLORE-STALLS: an automated
        // order is not the player's move, so no "Not enough movement points" status line.
        this.statusMessage = status;
        return;
      }
      if (this.units.includes(u) && u.orders === 'explore' && this.checkOrderInterrupt(u)) return;
    }
  }

  /** Automated Settlers / Engineers (Civ II "K"): the AI worker logic runs the unit. */
  setAutoWork(u: Unit): boolean {
    if (!this.getUnitType(u.typeId).settler) {
      if (u.civId === this.config.playerCivId) this.log('Only Settlers and Engineers can be automated.', 'info', undefined, [u.civId]);
      return false;
    }
    this.clearGoto(u);
    u.fortified = false;
    u.fortifyTurns = 0;
    u.orders = 'auto';
    this.noteKnownFoes(u);
    this.runAutoWork(u);
    return true;
  }

  /** AUTO-ENGINEERS-WALK-INTO-BARBS: the unit autoWorkGuard last stopped (runAutoWork reads it). */
  private autoWorkHalted: number | null = null;
  /** AUTO-STOP-LOG-DUPES: unit id → the turn its "Auto-work … stopped" line was logged (per session). */
  private autoWorkStopLogged = new Map<number, number>();

  runAutoWork(u: Unit): void {
    if (u.orders !== 'auto') return;
    // AUTO-ENGINEERS-WALK-INTO-BARBS: never start (or keep) a job within a hostile's reach.
    if (this.autoWorkGuard(u)) return;
    if (u.activity || u.movesLeft <= 0) return;
    this.autoWorkHalted = null;
    autoWorkUnit(this, u);
    // Stopped on the way (a hostile came into view): it stays stopped.
    if (this.autoWorkHalted === u.id) return;
    // improveTile marks the unit 'work'; keep it automated for the next job.
    const now = u.orders as Unit['orders'];
    if (this.units.includes(u) && (now === 'work' || now === 'none')) u.orders = 'auto';
    // Walking can bring a hostile into view mid-route.
    if (this.units.includes(u)) this.autoWorkGuard(u);
  }

  /** Civ owning a tile's work radius (nearest city within the 21-tile radius), if any. */
  tileOwner(x: number, y: number): number | null {
    let best: City | null = null;
    let bestD = Infinity;
    for (const c of this.cities) {
      const dx = dxw(this.map, c.x, x);
      const dy = y - c.y;
      if (!(dx === 0 && dy === 0) && !isWorkableOffset(dx, dy)) continue;
      const d = dx * dx + dy * dy;
      if (d < bestD || (d === bestD && best && c.id < best.id)) {
        best = c;
        bestD = d;
      }
    }
    return best ? best.civId : null;
  }

  /** What `pillage` would destroy on this unit's tile, or a reason it cannot. */
  pillageInfo(unit: Unit): { ok: boolean; target: string | null; reason: string } {
    const ut = this.getUnitType(unit.typeId);
    if (ut.domain !== 'land' || ut.attack <= 0 || ut.role !== 'military') {
      return { ok: false, target: null, reason: 'Only land military units can pillage.' };
    }
    if (unit.embarkedOn !== null) return { ok: false, target: null, reason: 'Disembark first.' };
    if (unit.movesLeft <= 0) return { ok: false, target: null, reason: 'No moves left.' };
    if (this.cityAt(unit.x, unit.y)) return { ok: false, target: null, reason: 'Cannot pillage a city tile.' };
    const owner = this.tileOwner(unit.x, unit.y);
    if (owner !== null && owner !== unit.civId) {
      const mine = this.civs[unit.civId]!;
      const theirs = this.civs[owner]!;
      if (!areAtWar(mine, theirs)) {
        return { ok: false, target: null, reason: 'Pillaging foreign land requires war.' };
      }
    }
    const t = tileAt(this.map, unit.x, unit.y)!;
    // Civ II order: improvements first (farmland → irrigation), then rail, then road.
    const target =
      t.improvement === 'farmland'
        ? 'farmland'
        : t.improvement
          ? t.improvement
          : t.rail
            ? 'rail'
            : t.road
              ? 'road'
              : null;
    if (!target) return { ok: false, target: null, reason: 'Nothing to pillage here.' };
    return { ok: true, target, reason: '' };
  }

  /**
   * Pillage (P): destroy one improvement on the unit's tile (Civ II).
   * Farmland drops to irrigation; rail drops to road. Ends the unit's turn.
   */
  pillage(unit: Unit): boolean {
    const info = this.pillageInfo(unit);
    if (!info.ok) {
      if (unit.civId === this.config.playerCivId) this.log(info.reason, 'info', undefined, [unit.civId]);
      return false;
    }
    const t = tileAt(this.map, unit.x, unit.y)!;
    const before = landAssets(t);
    const label: Record<string, string> = {
      farmland: 'farmland',
      irrigation: 'irrigation',
      mine: 'mine',
      fortress: 'fortress',
      airbase: 'airbase',
      rail: 'railroad',
      road: 'road',
    };
    if (info.target === 'farmland') t.improvement = 'irrigation';
    else if (info.target === 'rail') t.rail = false;
    else if (info.target === 'road') t.road = false;
    else t.improvement = null;
    this.noteLandChange(t.x, t.y, before, 'pillage', unit);
    this.clearGoto(unit);
    unit.fortified = false;
    unit.fortifyTurns = 0;
    unit.movesLeft = 0;
    const owner = this.tileOwner(unit.x, unit.y);
    const whose = owner !== null && owner !== unit.civId ? ` ${CIVS[owner]?.adjective ?? 'foreign'}` : '';
    const msg = `${this.unitLabel(unit)} pillaged the${whose} ${label[info.target!] ?? info.target}.`;
    const civIds = owner !== null && owner !== unit.civId ? [unit.civId, owner] : [unit.civId];
    this.logFor(msg, 'combat', unit, civIds);
    return true;
  }

  /** Make the city the unit stands in its new home (Civ II "Home city"). */
  /**
   * STARVE-NOW-FED-WRONG (b219): the shrink line's "now fed" / "still short N" was measured
   * inside processCity, before the rest of End Turn (foreign units stepping onto or off its
   * tiles, global warming, the take-back of lent tiles) changed the city's food. When the new
   * turn opens, this turn's lines are restated from the food the city really has now.
   */
  refreshStarveLines(): void {
    const re = /^(.+?) starved to size (\d+) \(it was short (\d+) food\/turn(?:; (?:still short \d+ food\/turn(?: — [^)]*)?|now fed))?\)\.$/;
    for (const e of this.logEntries ?? []) {
      if (!e || e.turn < this.turn - 1) continue;
      const m = re.exec(String(e.text));
      if (!m) continue;
      const city = this.cities.find((c) => c.name === m[1] && c.civId === this.config.playerCivId);
      const civ = city ? this.civs[city.civId] : undefined;
      if (!city || !civ) continue;
      let net: number;
      try {
        net = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities).food;
      } catch {
        continue;
      }
      // b221 (Caesarea T602): still short on the shrink turn, the countdown rides on this line
      // (the separate "is starving" warning is folded into it).
      let tail = '';
      if (net < 0 && e.turn === this.turn) {
        const n = starveTurnsLeft(city.food, net);
        tail = city.size > 1 ? ` — it will shrink ${n === 1 ? 'next turn' : `in ${n} turns`}` : ' — at size 1 it does not shrink';
      }
      e.text = `${m[1]} starved to size ${m[2]} (it was short ${m[3]} food/turn${net < 0 ? `; still short ${-net} food/turn${tail}` : '; now fed'}).`;
    }
  }

  rehomeUnit(unit: Unit): boolean {
    const city = this.cityAt(unit.x, unit.y);
    if (!city || city.civId !== unit.civId) {
      if (unit.civId === this.config.playerCivId) this.log('Move into one of your cities to rehome.', 'info', undefined, [unit.civId]);
      return false;
    }
    if (unit.homeCityId === city.id) return false;
    unit.homeCityId = city.id;
    if (unit.civId === this.config.playerCivId) {
      this.log(`${this.getUnitType(unit.typeId).name} now supported by ${city.name}.`, 'info', undefined, [unit.civId]);
    }
    return true;
  }

  /** Settlers may join an own city, adding their population back (Civ II "Join City"). */
  joinCity(unit: Unit): boolean {
    const ut = this.getUnitType(unit.typeId);
    const city = this.cityAt(unit.x, unit.y);
    const pop = ut.popCost ?? 0;
    if (!pop || !city || city.civId !== unit.civId) return false;
    if (!canGrow({ ...city, size: city.size + pop - 1 })) {
      if (unit.civId === this.config.playerCivId) this.log(`${city.name} needs an Aqueduct/Sewer to grow.`, 'info', undefined, [unit.civId]);
      return false;
    }
    city.size += pop;
    arrangeOnGrowth(city, this.map);
    this.removeUnit(unit, 'settle');
    if (this.selectedUnitId === unit.id) this.selectedUnitId = null;
    this.log(`${ut.name} joined ${city.name} (size ${city.size}).`, 'city', city);
    return true;
  }

  /**
   * Raise a "Revolution?" prompt when the player gains access to a new government
   * (research, trade, huts, espionage, capture). Called after every tech source.
   */
  checkGovernmentPrompt(): void {
    const civ = this.civs?.[this.config.playerCivId];
    if (!civ || !civ.alive) return;
    const avail = availableGovernments(civ).map((g) => g.id);
    if (!Array.isArray(this.knownGovernments)) {
      this.knownGovernments = avail;
      return;
    }
    const known = this.knownGovernments;
    const fresh = avail.filter((id) => !known.includes(id));
    if (!fresh.length) return;
    known.push(...fresh);
    const choices = fresh.filter((id) => id !== civ.government && id !== civ.pendingGovernment);
    if (!choices.length) return;
    if (!Array.isArray(this.pendingPrompts)) this.pendingPrompts = [];
    // Merge with an unanswered revolution prompt (two governments in one turn).
    const prev = this.pendingPrompts.find((p) => p.kind === 'revolution');
    const governments = [...new Set([...choices, ...(prev?.governments ?? [])])];
    this.pendingPrompts = this.pendingPrompts.filter((p) => p !== prev);
    const techId = getGovernment(choices[0]!).requires ?? null;
    const techLabel = techId ? (TECHS.find((t) => t.id === techId)?.name ?? techId) : 'new ideas';
    const names = governments.map((g) => govPromptName(g)).join(' or ');
    this.pendingPrompts.push({
      id: this.nextPromptId++,
      turn: this.turn,
      kind: 'revolution',
      title: 'Revolution?',
      text: `${techGainLead(techId ? techViaOf(this).get(techId) : undefined)} ${techLabel}. Shall we start a revolution for ${names}?`,
      governments,
      techId,
      ...(techId && techViaOf(this).has(techId) ? { techVia: techViaOf(this).get(techId) } : {}),
    });
  }

  /**
   * Answer an engine prompt. Revolution: accept starts the revolution for `choice`
   * (default: the first offered government); decline just dismisses it.
   */
  resolvePrompt(id: number, accept: boolean, choice?: GovernmentId): string {
    const p = (this.pendingPrompts ?? []).find((x) => x.id === id);
    if (!p) return '';
    this.pendingPrompts = this.pendingPrompts.filter((x) => x.id !== id);
    if (!accept) return '';
    if (p.kind === 'revolution') {
      const next = choice && p.governments.includes(choice) ? choice : p.governments[0];
      if (!next) return '';
      this.changeGovernment(next);
      return this.statusMessage;
    }
    return '';
  }

  changeGovernment(next: GovernmentId): void {
    const civ = this.playerCiv;
    // Hall of Free Assembly (Civ II Statue of Liberty): any government, 1 turn of anarchy
    // (startRevolution reads the wonder through the civ hook).
    let msg = startRevolution(civ, next, this.turn);
    if (civ.pendingGovernment === next && civ.anarchyTurns === 1 && this.hasWonder(civ.id, 'liberty')) {
      msg += ' (Hall of Free Assembly: 1 turn.)';
    }
    for (const c of this.cities) if (c.civId === civ.id) c.celebrating = false;
    this.log(msg, 'info', undefined, [this.config.playerCivId]);
  }


  /** Most recent nuclear blast (UI draws the explosion once per seq). Not persisted. */
  lastNuke: { x: number; y: number; seq: number } | null = null;

  /** Last investigation report for the UI's read-only city dialog. Not persisted. */
  lastInvestigation: InvestigateReport | null = null;

  /**
   * Mission list with gold quotes for an Envoy/Agent in a foreign city (the mission
   * dialog): each applicable mission, its price (incite/subvert) and whether it can
   * go ahead now, plus the Agent's target choices.
   */
  spyMenu(unit: Unit): {
    city: City;
    missions: { id: SpyAction; label: string; cost: number; ok: boolean; reason: string }[];
    techChoices: { id: string; name: string }[];
    sabotageTargets: { id: string; name: string }[];
  } | null {
    const city = this.cityAt(unit.x, unit.y);
    if (!city || city.civId === unit.civId || !this.getUnitType(unit.typeId).spy) return null;
    const actor = this.civs[unit.civId]!;
    const target = this.civs[city.civId]!;
    const labels: Record<SpyAction, string> = {
      embassy: 'Establish Embassy',
      investigate: 'Investigate City',
      steal_tech: 'Steal Technology',
      sabotage: 'Industrial Sabotage',
      incite: 'Incite a Revolt',
      subvert: 'Subvert City (treaty partner)',
      poison: 'Poison Water Supply',
      plant_nuke: 'Plant Nuclear Device',
    };
    const missions = spyActionsAvailable(unit, city, actor, target).map((id) => {
      const cost = id === 'incite' ? inciteCost(city, target) : id === 'subvert' ? subvertCost(city, target) : 0;
      const ok = cost <= actor.gold;
      return { id, label: labels[id], cost, ok, reason: ok ? '' : `Need ${cost} gold (have ${actor.gold}).` };
    });
    const agent = unit.typeId === 'agent';
    const techChoices = agent ? stealableTechs(actor, target).map((id) => ({ id, name: TECHS.find((t) => t.id === id)?.name ?? id })) : [];
    const sabotageTargets = agent
      ? [
          { id: 'production', name: 'Production' },
          ...city.buildings
            .filter((b) => b !== 'palace' && b !== 'sdi' && !BUILDINGS.find((x) => x.id === b)?.wonder)
            .map((b) => ({ id: b, name: BUILDINGS.find((x) => x.id === b)?.name ?? b })),
        ]
      : [];
    return { city, missions, techChoices, sabotageTargets };
  }

  doSpy(unit: Unit, action: SpyAction, opts: SpyOptions = {}): void {
    const city = this.cityAt(unit.x, unit.y);
    if (!city || city.civId === unit.civId) {
      this.log('Move Envoy/Agent onto a foreign city first.', 'spy', undefined, [unit.civId]);
      return;
    }
    const actor = this.civs[unit.civId]!;
    const target = this.civs[city.civId]!;
    const cost = action === 'subvert' ? subvertCost(city, target) : inciteCost(city, target);
    const result = performSpyAction(unit, city, action, actor, target, this.rng, cost, opts);
    // TURN-REARRANGE-STARVES-CITY: a poisoned city shrank — re-place its citizens.
    if (action === 'poison' && result.success) onCityShrinkAssign(city, this.map);
    if (actor.id === this.config.playerCivId) this.checkGovernmentPrompt();
    const civIds = [actor.id, target.id];
    if (result.report) this.lastInvestigation = result.report;
    if (result.inciteToCivId != null) {
      // Full revolt path: sticky city-lost log, palace, elimination, victory check.
      // FALSE-REVOLT: never surface the espionage success line if ownership refused.
      const flipped = this.revoltCity(city, result.inciteToCivId, { incite: true, keepBuildings: !!result.keepBuildings });
      if (!flipped) {
        this.log('Incite revolt failed to transfer ownership.', 'spy', undefined, [unit.civId]);
      } else {
        // DIP-22: a civ whose city was incited away swears a vendetta.
        markVendetta(this, target.id, actor.id);
      }
    } else {
      const incident = result.incident ? this.spyIncident(actor.id, target.id, !!result.nuclearOutrage, true) : '';
      // EMBASSY-LOG: an embassy is diplomatic news (Log → Diplomacy, turn report), not a spy note.
      const kind = action === 'embassy' && result.success && !target.isBarbarian ? 'diplomacy' : 'spy';
      this.logFor(incident ? `${result.message} ${incident}` : result.message, kind, city, civIds);
    }
    if (result.detonate) this.detonateNuke(city.x, city.y, actor.id);
    if (!this.units.includes(unit)) {
      // Blast or capture already took the unit.
    } else if (result.consumed) {
      this.removeUnit(unit, 'spy');
      if (this.selectedUnitId === unit.id) this.selectedUnitId = null;
    } else if (result.escaped) {
      const home = this.nearestOwnCity(unit.civId, unit.x, unit.y);
      if (home) {
        unit.x = home.x;
        unit.y = home.y;
        this.refreshVision(unit.civId);
      }
      if (unit.civId === this.config.playerCivId) {
        this.log(`Our ${this.getUnitType(unit.typeId).name} escaped${home ? ` to ${home.name}` : ''}${result.promoted ? ' and is now a veteran' : ''}.`, 'spy', unit);
      }
    }
    unit.movesLeft = 0;
    this.checkAlive();
    this.evaluateVictory();
  }

  /**
   * International incident (Civ II): an exposed mission angers the victim and, above
   * Chieftain, costs a step of reputation. An exposed suitcase nuke makes every civ
   * declare war on the culprit.
   */
  spyIncident(actorId: number, victimId: number, nuclear = false, quiet = false): string {
    const actor = this.civs[actorId];
    const victim = this.civs[victimId];
    if (!actor || !victim || victim.isBarbarian) return '';
    adjustAttitude(victim, actorId, -20);
    if (this.config.difficulty !== 'chieftain') adjustReputation(this, actorId, -5);
    const msg = `International incident! The ${CIVS[victimId]?.name ?? 'victims'} protest our espionage.`;
    if (nuclear) {
      for (const c of this.civs) {
        if (!c.alive || c.isBarbarian || c.id === actorId) continue;
        if (!areAtWar(c, actor)) declareWar(c, actor);
      }
    }
    const text = nuclear ? `${msg} Every nation declares war over the nuclear plot!` : msg;
    if (!quiet) this.logFor(text, 'diplomacy', null, [actorId, victimId]);
    return text;
  }

  /** Nearest city of `civId` to (x, y) (Chebyshev), if any. */
  nearestOwnCity(civId: number, x: number, y: number): City | undefined {
    let best: City | undefined;
    let bd = Infinity;
    for (const c of this.cities) {
      if (c.civId !== civId) continue;
      const d = cheb(this.map, c.x, c.y, x, y);
      if (d < bd || (d === bd && best && c.id < best.id)) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  /** What an Envoy/Agent next to `target` can do to it (Civ II unit missions), with the bribe price. */
  unitMissionInfo(spy: Unit, target: Unit): { bribe: { ok: boolean; cost: number; reason: string }; sabotage: { ok: boolean; reason: string } } {
    const actor = this.civs[spy.civId]!;
    const owner = this.civs[target.civId]!;
    const adjacent = cheb(this.map, spy.x, spy.y, target.x, target.y) <= 1;
    const alone = this.unitsAt(target.x, target.y).length === 1 && !this.cityAt(target.x, target.y);
    const cost = bribeCost(target, owner);
    const base = !this.getUnitType(spy.typeId).spy
      ? 'Only Envoys and Agents can do that.'
      : !adjacent
        ? 'Move next to the unit first.'
        : !alone
          ? 'Only a lone unit outside a city can be targeted.'
          : spy.movesLeft <= 0
            ? 'No moves left.'
            : '';
    return {
      bribe: { ok: !base && actor.gold >= cost, cost, reason: base || (actor.gold >= cost ? '' : `Need ${cost} gold (have ${actor.gold}).`) },
      sabotage: {
        ok: !base && spy.typeId === 'agent',
        reason: base || (spy.typeId === 'agent' ? '' : 'Only Agents can sabotage units.'),
      },
    };
  }

  /**
   * Bribe a lone foreign unit (Civ II): pay the quote and it defects to us. A bribed
   * Barbarian Leader becomes an Envoy. Envoys are spent; Agents stay. Bribing a unit of
   * a civ we are not at war with is an incident.
   */
  bribeUnit(spy: Unit, target: Unit): boolean {
    const info = this.unitMissionInfo(spy, target);
    if (!info.bribe.ok) {
      if (spy.civId === this.config.playerCivId) this.log(info.bribe.reason, 'spy', undefined, [spy.civId]);
      return false;
    }
    const actor = this.civs[spy.civId]!;
    const oldCiv = target.civId;
    const owner = this.civs[oldCiv]!;
    actor.gold -= info.bribe.cost;
    const was = this.unitLabel(target);
    if (target.barbLeader) {
      target.typeId = 'envoy';
      target.barbLeader = false;
      target.maxHp = unitTypeHp('envoy');
      target.hp = target.maxHp;
    }
    target.civId = spy.civId;
    target.homeCityId = null;
    target.orders = 'none';
    target.fortified = false;
    target.gotoPath = null;
    target.movesLeft = 0;
    if (!owner.isBarbarian && !areAtWar(actor, owner)) this.spyIncident(actor.id, oldCiv);
    this.logFor(`${was} bribed for ${info.bribe.cost} gold: it joins the ${CIVS[spy.civId]?.name ?? ''}.`, 'spy', target, [spy.civId, oldCiv]);
    if (spy.typeId === 'agent') spy.movesLeft = 0;
    else this.removeUnit(spy, 'spy');
    if (this.selectedUnitId === spy.id && !this.units.includes(spy)) this.selectedUnitId = null;
    this.refreshVision();
    return true;
  }

  /** Agent halves a lone foreign unit's hit points (Civ II Sabotage Unit). */
  sabotageUnit(spy: Unit, target: Unit): boolean {
    const info = this.unitMissionInfo(spy, target);
    if (!info.sabotage.ok) {
      if (spy.civId === this.config.playerCivId) this.log(info.sabotage.reason, 'spy', undefined, [spy.civId]);
      return false;
    }
    target.hp = Math.max(1, Math.floor(target.hp / 2));
    spy.movesLeft = 0;
    const actor = this.civs[spy.civId]!;
    const owner = this.civs[target.civId]!;
    if (!owner.isBarbarian && !areAtWar(actor, owner)) this.spyIncident(actor.id, target.civId);
    this.logFor(`Our Agent sabotaged the ${this.unitLabel(target)}: it is down to ${target.hp} HP.`, 'spy', target, [spy.civId, target.civId]);
    return true;
  }

  /**
   * Expel a foreign Envoy/Agent from our territory (Civ II, cease-fire or better): it is
   * sent back to its capital (or disbanded without one).
   */
  expelUnit(target: Unit, byCivId: number = this.config.playerCivId): boolean {
    const ut = this.getUnitType(target.typeId);
    const by = this.civs[byCivId];
    const owner = this.civs[target.civId];
    if (!ut.spy || !by || !owner || target.civId === byCivId) return false;
    if (areAtWar(by, owner)) {
      if (byCivId === this.config.playerCivId) this.log('At war: attack the unit instead.', 'spy', undefined, [byCivId]);
      return false;
    }
    if (this.tileOwner(target.x, target.y) !== byCivId) {
      if (byCivId === this.config.playerCivId) this.log('That unit is not inside our borders.', 'spy', undefined, [byCivId]);
      return false;
    }
    const cap = this.cities.find((c) => c.civId === target.civId && c.buildings.includes('palace'));
    const name = this.unitLabel(target);
    if (cap) {
      this.detachFromTransport(target);
      target.x = cap.x;
      target.y = cap.y;
      target.movesLeft = 0;
      target.gotoPath = null;
      target.orders = 'none';
    } else {
      this.removeUnit(target, 'expelled');
    }
    this.logFor(`${name} expelled${cap ? ` to ${cap.name}` : ''}.`, 'spy', cap ?? null, [byCivId, target.civId]);
    this.refreshVision();
    return true;
  }

  beginTradeRoute(unit: Unit): void {
    const ut = this.getUnitType(unit.typeId);
    if (!ut.caravan) return;
    // Already inside a city that can take a route: open it here.
    if (this.cityAt(unit.x, unit.y) && this.caravanOptions(unit).trade.ok) {
      this.establishTradeRoute(unit);
      return;
    }
    this.pendingTradeUnitId = unit.id;
    this.log('Select a destination city: the caravan travels there and opens the route.', 'info', undefined, [this.config.playerCivId]);
  }

  /** City paying for a caravan's route: its home city, else the nearest own city. */
  private tradeHome(unit: Unit, dest: City | null): City | null {
    const home = this.cities.find((c) => c.id === unit.homeCityId && c.civId === unit.civId);
    if (home && home.id !== dest?.id) return home;
    return (
      this.cities
        .filter((c) => c.civId === unit.civId && c.id !== dest?.id)
        .sort(
          (a, b) =>
            dist(this.map, a.x, a.y, unit.x, unit.y) - dist(this.map, b.x, b.y, unit.x, unit.y) || a.id - b.id
        )[0] ?? null
    );
  }

  /** Per-turn trade each end of a route between these cities earns (Civ II). */
  routeValue(a: City, b: City): number {
    const ta = this.cityTileTradeOf(a);
    const tb = this.cityTileTradeOf(b);
    return routeTradeValue(a, b, ta, tb);
  }

  private cityTileTradeOf(c: City): number {
    const civ = this.civs[c.civId];
    if (!civ) return 0;
    return cityTileTrade(c, this.map, civ, this.cities);
  }

  /**
   * What a Caravan/Freight can do in the city it stands in (Civ II arrival menu):
   * open a trade route from its home city, "Enter marketplace" (sell the cargo for the
   * one-time bonus, no route), and/or help build this city's wonder.
   */
  caravanOptions(unit: Unit): {
    city: City | null;
    trade: { ok: boolean; reason: string; fromCityId: number | null; bonus: number };
    market: { ok: boolean; reason: string; bonus: number; commodity: string; demanded: boolean };
    wonder: { ok: boolean; reason: string; wonderId: string | null; shields: number };
  } {
    const ut = this.getUnitType(unit.typeId);
    const city = this.cityAt(unit.x, unit.y) ?? null;
    const commodity = unit.commodity ?? 'hides';
    const none = {
      city,
      trade: { ok: false, reason: 'Not a caravan.', fromCityId: null, bonus: 0 },
      market: { ok: false, reason: 'Not a caravan.', bonus: 0, commodity, demanded: false },
      wonder: { ok: false, reason: 'Not a caravan.', wonderId: null, shields: 0 },
    };
    if (!ut.caravan) return none;
    if (!city) {
      return {
        city,
        trade: { ok: false, reason: 'Move into the destination city first.', fromCityId: null, bonus: 0 },
        market: { ok: false, reason: 'Move into the destination city first.', bonus: 0, commodity, demanded: false },
        wonder: { ok: false, reason: 'Move into a city building a wonder.', wonderId: null, shields: 0 },
      };
    }
    const from = this.tradeHome(unit, city);
    const plan = from ? planRoute(from, city, this.cities, (a, b) => this.routeValue(a, b), this.map) : null;
    const tradeErr = plan ? (plan.ok ? null : plan.reason) : 'No home city for the route.';
    const own = city.civId === unit.civId;
    const building = own && city.production && isWonderId(city.production) ? city.production : null;
    const bonus = from ? this.tradeRouteBonusGold(from, city, unit) : 0;
    // Enter marketplace: same distance rule as a route, but no route slot needed.
    const farEnough = !!from && from.id !== city.id && (from.civId !== city.civId || tradeDistance(from, city, this.map) >= 10);
    const demanded = demandMultiplier(city, this.map, commodity) > 1;
    return {
      city,
      trade: {
        ok: !tradeErr,
        reason: tradeErr ?? '',
        fromCityId: from?.id ?? null,
        bonus: !tradeErr ? bonus : 0,
      },
      market: {
        ok: farEnough,
        reason: farEnough ? '' : from ? 'Too close to home to sell the cargo here.' : 'No home city for the cargo.',
        bonus: farEnough ? bonus : 0,
        commodity,
        demanded,
      },
      wonder: {
        ok: !!building,
        reason: building ? '' : own ? `${city.name} is not building a wonder.` : 'Wonders can only be helped in our own cities.',
        wonderId: building,
        shields: building ? ut.cost : 0,
      },
    };
  }

  /**
   * One-time delivery bonus (gold and beakers) for a trade unit arriving in `dest` (Civ II):
   * (distance + 10) × (tradeA + tradeB) / 24; ×2 foreign, ×2 on another continent,
   * Freight +50%, and × the commodity's price when `dest` demands it.
   */
  tradeRouteBonusGold(from: City, dest: City, unit?: Unit): number {
    const civA = this.civs[from.civId]!;
    const civB = this.civs[dest.civId]!;
    const ta = calcCityYield(from, this.map, civA, this.capitalDistance(from), this.cities).trade;
    const tb = calcCityYield(dest, this.map, civB, this.capitalDistance(dest), this.cities).trade;
    const dist = tradeDistance(from, dest, this.map);
    let bonus = ((dist + 10) * (ta + tb)) / 24;
    if (from.civId !== dest.civId) bonus *= 2;
    if (continentId(this.map, from.x, from.y) !== continentId(this.map, dest.x, dest.y)) bonus *= 2;
    if (unit && unit.typeId === 'freight') bonus *= 1.5;
    if (unit) bonus *= demandMultiplier(dest, this.map, unit.commodity ?? 'hides');
    return Math.max(1, Math.floor(bonus));
  }

  /** Caravan in a city: open a route from its home city, pay the delivery bonus. */
  establishTradeRoute(caravan: Unit): string {
    const opts = this.caravanOptions(caravan);
    const dest = opts.city;
    if (!dest || !opts.trade.ok) {
      const msg = opts.trade.reason || 'Cannot open a trade route here.';
      if (caravan.civId === this.config.playerCivId) this.log(msg, 'info', undefined, [caravan.civId]);
      return msg;
    }
    const from = this.cities.find((c) => c.id === opts.trade.fromCityId)!;
    const route = establishRoute(from, dest, this.turn, caravan, this.cities, (a, b) => this.routeValue(a, b), this.map);
    if (!route) return 'Cannot open a trade route here.';
    const civ = this.civs[caravan.civId]!;
    const bonus = opts.trade.bonus;
    civ.gold += bonus;
    if (civ.researching) civ.researchProgress += bonus;
    this.removeUnit(caravan, 'trade');
    if (this.selectedUnitId === caravan.id) this.selectedUnitId = null;
    if (this.pendingArrival?.unitId === caravan.id) this.pendingArrival = null;
    const cargo = commodityName(caravan.commodity);
    if (caravan.civId !== this.config.playerCivId) {
      // FOREIGN-CARAVAN-SALE-MSG: another civ's delivery — named, without its amounts.
      const msg = `${this.unitLabel(caravan)} opened a trade route from ${from.name} to ${dest.name} (${cargo}${opts.market.demanded ? ', in demand' : ''}).`;
      this.logQuiet(msg, 'city', from, [caravan.civId, dest.civId]);
      return msg;
    }
    const msg = `Trade route: ${from.name} → ${dest.name} (${cargo}${opts.market.demanded ? ', in demand' : ''}). Delivery bonus: ${bonus} gold${civ.researching ? ` and ${plural(bonus, 'beaker')}` : ''}.`;
    this.log(msg, 'city', from, [caravan.civId]);
    sfxCity();
    return msg;
  }

  /** Civ II "Enter marketplace": sell the cargo for the one-time bonus without opening a route. */
  enterMarketplace(caravan: Unit): string {
    const opts = this.caravanOptions(caravan);
    const dest = opts.city;
    if (!dest || !opts.market.ok) {
      const msg = opts.market.reason || 'Cannot sell the cargo here.';
      if (caravan.civId === this.config.playerCivId) this.log(msg, 'info', undefined, [caravan.civId]);
      return msg;
    }
    const civ = this.civs[caravan.civId]!;
    const bonus = opts.market.bonus;
    civ.gold += bonus;
    if (civ.researching) civ.researchProgress += bonus;
    this.removeUnit(caravan, 'trade');
    if (this.selectedUnitId === caravan.id) this.selectedUnitId = null;
    if (this.pendingArrival?.unitId === caravan.id) this.pendingArrival = null;
    if (caravan.civId !== this.config.playerCivId) {
      // FOREIGN-CARAVAN-SALE-MSG: the bonus goes to the seller's civ. Logged unnamed with
      // its amounts, a sale in one of our cities read as our income in the turn report.
      const msg = `${this.unitLabel(caravan)} sold ${commodityName(opts.market.commodity)} in ${dest.name}${opts.market.demanded ? ' (in demand)' : ''}.`;
      this.logQuiet(msg, 'city', dest, [caravan.civId, dest.civId]);
      return msg;
    }
    const msg = `${commodityName(opts.market.commodity)} sold in ${dest.name}${opts.market.demanded ? ' (in demand)' : ''}: ${bonus} gold${civ.researching ? ` and ${plural(bonus, 'beaker')}` : ''}.`;
    this.log(msg, 'city', dest, [caravan.civId]);
    sfxCity();
    return msg;
  }

  /**
   * Help build a wonder (Civ II): a Caravan/Freight in an own city building a wonder
   * adds its full shield cost to the wonder and is consumed.
   */
  helpWonder(unit: Unit): boolean {
    const opts = this.caravanOptions(unit);
    if (!opts.city || !opts.wonder.ok) {
      if (unit.civId === this.config.playerCivId) this.log(opts.wonder.reason, 'info', undefined, [unit.civId]);
      return false;
    }
    const city = opts.city;
    this.reconcileProductionSwitch(city);
    city.shields += opts.wonder.shields;
    this.removeUnit(unit, 'wonder');
    if (this.selectedUnitId === unit.id) this.selectedUnitId = null;
    if (this.pendingArrival?.unitId === unit.id) this.pendingArrival = null;
    if (unit.civId !== this.config.playerCivId) {
      // FOREIGN-CARAVAN-SALE-MSG: another civ's wonder help — named, without the shields.
      this.logQuiet(`${this.unitLabel(unit)} helps build a wonder in ${city.name}.`, 'city', city, [unit.civId]);
      return true;
    }
    const name = BUILDINGS.find((b) => b.id === opts.wonder.wonderId)?.name ?? opts.wonder.wonderId;
    this.log(`${this.getUnitType(unit.typeId).name} helps build ${name} in ${city.name} (+${plural(opts.wonder.shields, 'shield')}).`, 'city', city, [unit.civId]);
    return true;
  }

  /**
   * Trade-route destination picked on the map: a caravan already there opens it now;
   * otherwise it sets out by Goto and opens the route on arrival.
   */
  finishTradeRoute(caravan: Unit, dest: City): void {
    this.pendingTradeUnitId = null;
    if (caravan.x === dest.x && caravan.y === dest.y) {
      this.establishTradeRoute(caravan);
      return;
    }
    const from = this.tradeHome(caravan, dest);
    const plan = from ? planRoute(from, dest, this.cities, (a, b) => this.routeValue(a, b), this.map) : null;
    const err = plan ? (plan.ok ? null : plan.reason) : 'No home city for route.';
    if (err) {
      this.log(err, 'info', undefined, [caravan.civId]);
      return;
    }
    caravan.arrivalAction = 'trade';
    if (!this.setGoto(caravan, dest.x, dest.y)) {
      caravan.arrivalAction = null;
      return;
    }
    if (this.units.includes(caravan) && caravan.orders === 'goto') {
      this.log(`Caravan heading to ${dest.name} to open a trade route.`, 'info', dest, [caravan.civId]);
    }
  }

  checkContacts(unit: Unit): void {
    const civ = this.civs[unit.civId]!;
    if (civ.isBarbarian) return;
    for (const other of this.units) {
      if (other.civId === unit.civId || other.embarkedOn) continue;
      if (this.civs[other.civId]?.isBarbarian) continue;
      if (dist(this.map, other.x, other.y, unit.x, unit.y) <= 1.5) {
        const oc = this.civs[other.civId]!;
        if (!civ.met.includes(oc.id)) {
          this.log(meet(civ, oc), 'diplomacy', { x: other.x, y: other.y }, [civ.id, oc.id]);
        }
      }
    }
  }

  /**
   * LAST-UNIT-KILL-ELIMINATES-CIV: a civ with remaining cities is never
   * eliminated when its last field unit dies. Only zero cities AND zero
   * settlers means elimination (city ownership changes via capture/revolt).
   */
  checkAlive(): void {
    for (const civ of this.civs) {
      if (!civ.alive || civ.isBarbarian) continue;
      const hasCity = this.cities.some((c) => c.civId === civ.id);
      const hasSettler = this.units.some(
        (u) => u.civId === civ.id && u.typeId === 'settler'
      );
      if (!hasCity && !hasSettler) {
        civ.alive = false;
        this.log(`The ${CIVS[civ.id]!.name} have fallen.`, 'victory');
        this.units = this.units.filter((u) => u.civId !== civ.id);
      }
    }
    this.checkPlayerElimination();
  }

  /**
   * Units a city pays for (furthest from home first). Homeless units (start units,
   * barbarians) are free. The shield-upkeep disband order is upkeepDisbandOrder.
   */
  supportedUnits(city: City): Unit[] {
    return this.units
      .filter((u) => u.homeCityId === city.id && u.civId === city.civId)
      .sort(
        (a, b) =>
          cheb(this.map, b.x, b.y, city.x, city.y) -
            cheb(this.map, a.x, a.y, city.x, city.y) || b.id - a.id
      );
  }

  /**
   * UPKEEP-DISBANDS-NEW-UNIT: the order a city gives up units when its shields cannot pay
   * upkeep — least valuable first: obsolete units, then the lowest build cost, then the
   * weakest, then the oldest (so a just-built or just-bought unit goes last among equals).
   * Units that cost no shields (Fanatics under Fundamentalism) are never picked: losing
   * them would not help. Used by processCity, the foresight warning and the Buy dialog
   * (with `extra`, a hypothetical unit about to be completed), so all three agree.
   */
  upkeepDisbandOrder(city: City, extra?: Unit): Unit[] {
    const civ = this.civs[city.civId];
    if (!civ) return [];
    const gov = activeGovernment(civ);
    const units = this.units.filter((u) => u.homeCityId === city.id && u.civId === city.civId);
    // The Buy check also lists its hypothetical unit in `units`: count it once.
    if (extra && !units.includes(extra)) units.push(extra);
    const freeUnit = (u: Unit): boolean => {
      const ut = this.getUnitType(u.typeId);
      return !!(gov.freeGovUnits && ut.govOnly && ut.govOnly === civ.government && civ.anarchyTurns <= 0);
    };
    const key = (u: Unit) => {
      const ut = this.getUnitType(u.typeId);
      return {
        // UPKEEP-DISBANDS-LAST-DEFENDER: a city's last defender goes after every other unit.
        lastDefender: this.isLastDefender(u, extra) ? 1 : 0,
        obsolete: this.upgradeTarget(u) ? 0 : 1,
        cost: ut.cost,
        strength: ut.attack + ut.defense,
        id: u.id,
      };
    };
    return units
      .filter((u) => !freeUnit(u))
      .map((u) => ({ u, k: key(u) }))
      .sort(
        (a, b) =>
          a.k.lastDefender - b.k.lastDefender ||
          a.k.obsolete - b.k.obsolete ||
          a.k.cost - b.k.cost ||
          a.k.strength - b.k.strength ||
          a.k.id - b.k.id
      )
      .map((x) => x.u);
  }

  /** A land unit that can hold a city (not a civilian, caravan, envoy or spy). */
  isCityDefender(u: Unit): boolean {
    const ut = this.getUnitType(u.typeId);
    return ut.domain === 'land' && ut.defense > 0 && ut.role === 'military' && !ut.settler && !ut.caravan && !ut.spy && u.embarkedOn === null;
  }

  /**
   * UPKEEP-DISBANDS-LAST-DEFENDER: `u` stands in one of its civ's cities and is the only
   * unit there able to defend it (`extra`: a hypothetical unit about to be completed there).
   */
  isLastDefender(u: Unit, extra?: Unit): boolean {
    const city = this.cityAt(u.x, u.y);
    if (!city || city.civId !== u.civId || !this.isCityDefender(u)) return false;
    const here = this.unitsAt(city.x, city.y).filter((o) => o.civId === u.civId && o !== u && this.isCityDefender(o));
    if (here.length) return false;
    return !(extra && extra !== u && extra.x === city.x && extra.y === city.y && this.isCityDefender(extra));
  }

  /**
   * Units a shield shortfall of `deficit` would disband, simulating End Turn one by one:
   * each disband frees that unit's upkeep (1 shield), so we stop as soon as the remaining
   * support fits — never list units that would survive (UPKEEP-WARN-COUNT-MISMATCH).
   */
  upkeepDisbandPick(city: City, deficit: number, extra?: Unit): Unit[] {
    if (deficit <= 0) return [];
    const order = this.upkeepDisbandOrder(city, extra);
    const disband: Unit[] = [];
    let need = deficit;
    for (const u of order) {
      if (need <= 0) break;
      disband.push(u);
      // Civ II: each non-free unit costs 1 shield beyond the free allowance.
      need -= 1;
    }
    return disband;
  }

  /**
   * LAST-DEFENDER-NO-WARNING: the one unit-support calculation. processCity (what End Turn
   * does), the foresight warning, the city screen and the Buy dialog all read it, so a
   * warning shows exactly when a disband will happen.
   *
   * Civ II rule: unit upkeep is paid in shields and a city disbands the units it cannot pay
   * for — one unit per shield short, least valuable first, a city's last defender last
   * (UPKEEP-DISBANDS-LAST-DEFENDER). Nothing else (shield box, treasury) covers a shortfall.
   * When the pick reaches a city's only defender, the plan says that city is left undefended.
   */
  cityUpkeepPlan(city: City, opts: { extra?: Unit; yld?: CityYield } = {}): UpkeepPlan {
    const civ = this.civs[city.civId];
    const yld = opts.yld ?? (civ ? calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities) : null);
    const empty: UpkeepPlan = { yld: yld as CityYield, gross: 0, upkeep: 0, net: 0, deficit: 0, disband: [], undefended: null };
    if (!civ || !yld) return empty;
    const upkeep = Math.max(0, yld.upkeepShields ?? 0);
    const net = yld.shields;
    const plan: UpkeepPlan = { ...empty, yld, gross: net + upkeep, upkeep, net, deficit: Math.max(0, -net) };
    if (!plan.deficit || civ.isBarbarian) return plan;
    // UPKEEP-WARN-COUNT-MISMATCH: same sequential pick End Turn follows (each disband frees 1 shield).
    plan.disband = this.upkeepDisbandPick(city, plan.deficit, opts.extra);
    // Undefended note belongs on the LAST disband that empties a city of defenders — and only
    // when no defender remains after every planned disband (a survivor in the city means defended).
    const gone = new Set(plan.disband);
    const leavesUndefended = (u: Unit): boolean => {
      const at = this.cityAt(u.x, u.y);
      if (!at || at.civId !== u.civId || !this.isCityDefender(u)) return false;
      const stays = (o: Unit) => o.civId === u.civId && !gone.has(o) && this.isCityDefender(o);
      if (opts.extra && opts.extra.x === at.x && opts.extra.y === at.y && stays(opts.extra)) return false;
      return !this.unitsAt(at.x, at.y).some(stays);
    };
    plan.undefended = null;
    for (let i = plan.disband.length - 1; i >= 0; i--) {
      const u = plan.disband[i]!;
      if (leavesUndefended(u)) {
        plan.undefended = u;
        break;
      }
    }
    return plan;
  }

  /**
   * The player-facing line for a plan with a shortfall (foresight, notifications, city
   * screen), or '' when upkeep is paid. Names the units End Turn disbands and says so when
   * the city is left undefended.
   */
  upkeepPlanText(city: City, plan: UpkeepPlan): string {
    if (!plan.deficit) return '';
    // PLURAL-SHIELDS: "(−1 shield)", a true minus, as on the Buy warning.
    const short = Math.abs(plan.net);
    const head = `${city.name} cannot pay unit upkeep (${plan.net < 0 ? '−' : ''}${plural(short, 'shield')})`;
    if (plan.disband.length) {
      const who = this.upkeepPlanNames(plan);
      if (plan.undefended) {
        const where = this.cityAt(plan.undefended.x, plan.undefended.y) ?? city;
        return `${head}: ${who} will be disbanded next turn, leaving ${where.name} undefended. Work a tile with more shields (city screen) or rehome a unit to another city.`;
      }
      return `${head}: ${who} will be disbanded next turn.`;
    }
    return `${head}.`;
  }

  /**
   * UPKEEP-ECONOMY (b206): the early warning, a turn before a shortfall. Upkeep is paid but
   * takes every shield (net 0), so one shield less (the city shrinks, a worked tile is taken,
   * a celebration ends) disbands a unit at End Turn. '' when there is a shield to spare.
   */
  upkeepAtRiskText(city: City): string {
    const civ = this.civs[city.civId];
    if (!civ || civ.isBarbarian || isInDisorder(city)) return '';
    const plan = this.cityUpkeepPlan(city);
    if (plan.deficit || plan.upkeep <= 0 || plan.net > 0) return '';
    const next = this.upkeepDisbandPick(city, 1)[0];
    const who = next ? this.getUnitType(next.typeId).name : 'a unit';
    // NEAPOLIS-UPKEEP-WORDING (b220): after units were disbanded this turn, "Nothing is
    // disbanded while it keeps them" contradicted the lines just above it.
    // b221 (T595): End Turn disbands while the turn number is still the old one; the warning is
    // read on the new turn (and after a reload), so it goes by this turn's Log lines.
    const justLost =
      supportDisbandTurn.get(this)?.get(city.id) === this.logTurn() ||
      (this.logEntries ?? []).some((e) => e && e.turn === this.logTurn() && String(e.text).startsWith(`${city.name} cannot support `) && /unit disbanded/.test(String(e.text)));
    const keep = justLost
      ? `After this turn's disbanding the units left use every shield: with one shield less (the city shrinks or loses a worked tile) ${who} would be disbanded too.`
      : `with one shield less (the city shrinks or loses a worked tile) ${who} would be disbanded. Nothing is disbanded while it keeps them.`;
    return justLost
      ? `${city.name} spends all ${plural(plan.gross, 'shield')} supporting its units, none to spare. ${keep} Work a shield tile, rehome or disband a unit.`
      : `${city.name} spends all ${plural(plan.gross, 'shield')} supporting its units, none to spare: ${keep} Work a shield tile, rehome or disband a unit.`;
  }

  /** "Warrior, its only defender," / "Warrior, Settlers": the units a plan disbands, the lone defender marked. */
  upkeepPlanNames(plan: UpkeepPlan, extra?: Unit): string {
    return plan.disband
      .map((u) => this.getUnitType(u.typeId).name + (u === plan.undefended && this.isLastDefender(u, extra) ? ', its only defender,' : ''))
      .join(', ');
  }

  /**
   * Buy dialog: if finishing unit `typeId` in `city` would leave its shields unable to pay
   * upkeep, how short it would be and which units would then be disbanded. Null if fine
   * (or the item is not a unit).
   */
  upkeepShortfallIfCompleted(city: City, typeId: string): { deficit: number; units: Unit[]; plan: UpkeepPlan; ghost: Unit } | null {
    const civ = this.civs[city.civId];
    const ut = UNIT_TYPES.find((u) => u.id === typeId);
    if (!civ || !ut || civ.isBarbarian) return null;
    const ghost = { id: Number.MAX_SAFE_INTEGER, typeId, civId: city.civId, homeCityId: city.id, x: city.x, y: city.y } as unknown as Unit;
    this.units.push(ghost);
    try {
      const plan = this.cityUpkeepPlan(city, { extra: ghost });
      if (!plan.deficit) return null;
      return { deficit: plan.deficit, units: plan.disband, plan, ghost };
    } finally {
      const i = this.units.indexOf(ghost);
      if (i >= 0) this.units.splice(i, 1);
    }
  }

  /**
   * BUY-UNSUPPORTABLE-UNIT: the warning for completing unit `typeId` in `city` when its
   * shields could not pay the upkeep afterwards, or '' when they can. Read from
   * upkeepShortfallIfCompleted (cityUpkeepPlan with the new unit: the plan End Turn follows,
   * free units per government, units that cost no shields), and names the unit that would
   * really be disbanded: the new one, or another the city supports.
   */
  /**
   * UPKEEP-WARN-MISSING-ON-SWITCH (b182-6): upkeep the city can still pay, but that leaves it
   * 0 shields a turn (Antium T120: 4 shields, upkeep 3 → 4 with a Horseman). The next build
   * would never finish, so warn when the new unit takes net shields to ≤ 0.
   */
  private unitZeroNetWarning(city: City, typeId: string): string {
    const civ = this.civs[city.civId];
    const ut = UNIT_TYPES.find((u) => u.id === typeId);
    if (!civ || !ut || civ.isBarbarian) return '';
    const ghost = { id: Number.MAX_SAFE_INTEGER, typeId, civId: city.civId, homeCityId: city.id, x: city.x, y: city.y } as unknown as Unit;
    const before = this.cityUpkeepPlan(city);
    this.units.push(ghost);
    let plan: UpkeepPlan;
    try {
      plan = this.cityUpkeepPlan(city, { extra: ghost });
    } finally {
      const i = this.units.indexOf(ghost);
      if (i >= 0) this.units.splice(i, 1);
    }
    if (plan.deficit || plan.upkeep <= before.upkeep || plan.gross - plan.upkeep > 0) return '';
    const name = ut.name;
    const free = freeUnitsPerCity(civ);
    const allowance = free > 0 ? ` (${plan.upkeep + free} units incl. the new ${name}, ${free} free under ${activeGovernment(civ).name})` : '';
    return `${city.name} makes ${plural(plan.gross, 'shield')}, upkeep would be ${plan.upkeep}${allowance}: with the new ${name} the city has 0 shields a turn left to build with, so every build would show ∞, unless you work ${plan.gross > 0 ? 'more shield tiles' : 'a shield tile'}.`;
  }

  unitSupportWarning(city: City, typeId: string): string {
    const short = this.upkeepShortfallIfCompleted(city, typeId);
    if (!short) return this.unitZeroNetWarning(city, typeId);
    const { plan, ghost } = short;
    const name = this.getUnitType(typeId).name;
    // MONARCHY-UPKEEP (b194): the figure counts the new unit; say so, with the free allowance,
    // so "upkeep would be 4" beside six supported units under Monarchy does not read as a miscount.
    const civ = this.civs[city.civId]!;
    const free = freeUnitsPerCity(civ);
    const allowance =
      free > 0 && plan.upkeep > 0
        ? ` (${plan.upkeep + free} units incl. the new ${name}, ${free} free under ${activeGovernment(civ).name})`
        : '';
    const head = `${city.name} makes ${plural(plan.gross, 'shield')}, upkeep would be ${plan.upkeep}${allowance}`;
    const fix = `unless you work ${plan.deficit === 1 ? 'a shield tile' : 'more shield tiles'}`;
    const others = plan.disband.filter((u) => u !== ghost);
    const newGoes = plan.disband.includes(ghost);
    const where = plan.undefended ? this.cityAt(plan.undefended.x, plan.undefended.y) : null;
    const undefended = plan.undefended && plan.undefended !== ghost && where ? `, leaving ${where.name} undefended` : '';
    if (newGoes && !others.length) return `${head}: ${name} can't be supported and will be disbanded next turn ${fix}.`;
    // An older unit of the same type reads "an older Warrior", not "with Warrior, Warrior".
    const names = others.map((u) => (u.typeId === typeId ? 'an older ' : '') + this.getUnitType(u.typeId).name).join(', ');
    if (newGoes) return `${head}: the new ${name} and ${names} can't all be supported and will be disbanded next turn ${fix}${undefended}.`;
    if (others.length) return `${head}: with the new ${name}, ${names} can't be supported and will be disbanded next turn ${fix}${undefended}.`;
    return `${head}: ${name} can't be supported.`;
  }

  /**
   * BOUGHT-ETA-INFINITE: turns until `prodId` completes in `city` at `perTurn` shields with
   * `have` in the box. A full box (bought this turn, or carried over) completes at this
   * turn's end whatever the rate (processCity), so it is 1. Null when it never will:
   * Coinage, no shields coming in, or a Settler held until the city grows.
   */
  productionTurns(city: City, perTurn: number, prodId: string | null = city.production, have = city.shields): number | null {
    if (!prodId || BUILDINGS.find((b) => b.id === prodId)?.coinage) return null;
    const remain = Math.max(0, this.prodCost(prodId) - have);
    if (remain === 0) {
      const popCost = UNIT_TYPES.find((u) => u.id === prodId)?.popCost ?? 0;
      return popCost > 0 && city.size <= popCost ? null : 1;
    }
    if (perTurn <= 0) return null;
    return Math.max(1, Math.ceil(remain / perTurn));
  }

  /**
   * PROD-ETA-MISMATCH: the one production ETA every surface shows (map label, Cities
   * advisor, city window): End Turn's net shields (cityNetShields) into productionTurns.
   */
  productionEta(city: City, yld: CityYield = this.cityYield(city), prodId: string | null = city.production): number | null {
    return this.productionTurns(city, this.cityNetShields(city, yld, prodId), prodId);
  }

  /** The current build's box is full (bought this turn): it completes at turn end. */
  productionReadyAtTurnEnd(city: City): boolean {
    const id = city.production;
    if (!id || BUILDINGS.find((b) => b.id === id)?.coinage) return false;
    return city.shields >= this.prodCost(id) && this.productionTurns(city, 0) === 1;
  }

  /**
   * Civ II unit support for one city: each unit beyond the government's free
   * allowance costs 1 shield; Settlers also eat food (2 under Senate/Commonwealth).
   */
  citySupportCost(city: City): { shields: number; food: number } {
    const civ = this.civs[city.civId];
    if (!civ || civ.isBarbarian) return { shields: 0, food: 0 };
    const gov = activeGovernment(civ);
    const units = this.units.filter((u) => u.homeCityId === city.id && u.civId === city.civId);
    const free = freeUnitsPerCity(civ);
    let food = 0;
    let paying = 0;
    for (const u of units) {
      const ut = this.getUnitType(u.typeId);
      if (ut.settler) food += gov.settlerFood;
      // Civ II: Fanatics cost no shields under Fundamentalism.
      if (gov.freeGovUnits && ut.govOnly && ut.govOnly === civ.government && civ.anarchyTurns <= 0) continue;
      paying++;
    }
    return { shields: Math.max(0, paying - free), food };
  }

  /** Aggressive = attack-capable military unit outside own city/fortress and > 3 tiles from any own city. */
  isAggressivelyDeployed(u: Unit): boolean {
    const ut = this.getUnitType(u.typeId);
    if (ut.attack <= 0 || (ut.role !== 'military' && ut.role !== 'naval' && ut.role !== 'air')) return false;
    const here = this.cityAt(u.x, u.y);
    if (here && here.civId === u.civId) return false;
    const near = this.cities.some(
      (c) => c.civId === u.civId && cheb(this.map, c.x, c.y, u.x, u.y) <= 3
    );
    if (near) return false;
    return true;
  }

  /** Content limit, empire-size penalty, martial law, unit unrest and wonder effects for a city (Civ II). */
  cityMoodContext(city: City): HappinessContext {
    const civ = this.civs[city.civId];
    if (!civ) return defaultHappinessContext();
    const gov = activeGovernment(civ);
    const anarchy = civ.anarchyTurns > 0;
    const govId = anarchy ? 'anarchy' : civ.government;
    const isPlayer = city.civId === this.config.playerCivId;
    const contentBase = isPlayer ? CONTENT_BASE[this.config.difficulty] ?? 4 : 4;
    const cityCount = this.cities.filter((c) => c.civId === civ.id).length;
    const empirePenalty =
      gov.noEmpireUnhappy || cityCount <= gov.empireBase ? 0 : 1 + Math.floor((cityCount - gov.empireBase - 1) / gov.empireStep);
    let martialLaw = 0;
    if (gov.martialLawMax > 0) {
      const garrison = this.units.filter(
        (u) =>
          u.x === city.x &&
          u.y === city.y &&
          u.civId === city.civId &&
          u.embarkedOn === null &&
          this.getUnitType(u.typeId).role === 'military' &&
          this.getUnitType(u.typeId).attack > 0
      ).length;
      martialLaw = Math.min(gov.martialLawMax, garrison) * gov.martialLawEach;
    }
    const has = (id: string) => civHasWonder(civ, this.cities, id);
    const virtualPolice = has('suffrage');
    let militaryUnhappy = 0;
    if (gov.unhappyPerAggressor > 0) {
      let abroad = this.units.filter(
        (u) => u.homeCityId === city.id && u.civId === city.civId && this.isAggressivelyDeployed(u)
      ).length;
      // Civ II Republic: the first aggressive unit abroad is free.
      if (gov.firstAggressorFree) abroad = Math.max(0, abroad - 1);
      // Police Station (or Women's Suffrage): each unit abroad causes 1 less unhappy.
      const per = city.buildings.includes('police') || virtualPolice ? gov.unhappyPerAggressor - 1 : gov.unhappyPerAggressor;
      militaryUnhappy = abroad * Math.max(0, per);
    }
    // Named wonder effects (Civ II), in the order the Happy panel lists them.
    const wonderSteps: { name: string; calm?: number; cheer?: number }[] = [];
    const wname = (id: string) => BUILDINGS.find((b) => b.id === id)?.name ?? id;
    if (has('hanging_gardens')) {
      wonderSteps.push({ name: wname('hanging_gardens'), calm: city.buildings.includes('hanging_gardens') ? 3 : 1 });
    }
    if (has('cure')) wonderSteps.push({ name: wname('cure'), cheer: 1 });
    // Sun Temple = Civ II J. S. Bach's Cathedral: 2 unhappy become content in every city
    // on its continent (WON-25; the Civ II manual's continent reading, like the Dam).
    const bach = has('sun_temple') ? wonderCity(this.cities, 'sun_temple') : undefined;
    if (bach && continentId(this.map, bach.x, bach.y) === continentId(this.map, city.x, city.y)) {
      wonderSteps.push({ name: wname('sun_temple'), calm: 2 });
    }
    return {
      contentBase,
      empirePenalty,
      martialLaw,
      militaryUnhappy,
      noUnhappy: !!gov.noUnhappy,
      virtualCathedral: has('michelangelo'),
      virtualPolice,
      allContent: city.buildings.includes('shakespeare') && civHasWonder(civ, this.cities, 'shakespeare'),
      oracle: has('oracle'),
      anarchy,
      wonderSteps,
      ...buildingCalm(civ.techs, govId),
    };
  }

  /** Capital distance used for corruption (Infinity-safe). */
  /**
   * SHIELD-OFF-BY-ONE: THE city yield — the one turn processing uses. Every screen (city
   * window, production picker, advisors) must read this, never call calcCityYield with its
   * own capital distance: a civ without a Palace is at distance 12 here, and the UI's old
   * "0 when no palace" fallback skipped waste and showed one shield more than End Turn adds.
   */
  cityYield(city: City): CityYield {
    const civ = this.civs[city.civId]!;
    return calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
  }

  /**
   * Shields End Turn adds to `city`'s box (net of unit upkeep, never negative; 0 in
   * disorder; AI difficulty; Port ×1.5 for ships). Shared by turn processing, the city
   * window, the production picker ETA and the advisors.
   */
  /**
   * ADVICE-NEVER-FINISHES (b227 #9/#10): would building `id` here ever complete? No when the
   * city has no shields left after upkeep (or the new unit's own upkeep takes it there),
   * unless the box already holds enough for it.
   */
  buildWouldFinish(city: City, id: string): boolean {
    if (UNIT_TYPES.some((u) => u.id === id) && this.unitSupportWarning(city, id)) return false;
    if (this.cityNetShields(city, this.cityYield(city), id) > 0) return true;
    return city.production === id && city.shields >= this.prodCost(id);
  }

  cityNetShields(city: City, yld: CityYield = this.cityYield(city), prodId: string | null = city.production, disorder = isInDisorder(city)): number {
    if (disorder) return 0;
    let shields = Math.max(0, yld.shields);
    if (city.civId !== this.config.playerCivId) {
      shields = Math.floor(shields * difficultyProfile(this.config.difficulty).aiProduction);
    }
    const ut = prodId ? UNIT_TYPES.find((u) => u.id === prodId) : undefined;
    if (ut?.domain === 'sea' && (Array.isArray(city.buildings) ? city.buildings : []).includes('port')) shields = Math.floor(shields * 1.5);
    return shields;
  }

  capitalDistance(city: City): number {
    const cap = this.cities.find((c) => c.civId === city.civId && c.buildings.includes('palace'));
    return cap ? dist(this.map, cap.x, cap.y, city.x, city.y) : 12;
  }

  /** Recompute one city's happy/content/unhappy + celebration with full engine context. */
  refreshCityMood(city: City, yld?: CityYield): void {
    const civ = this.civs[city.civId];
    if (!civ) return;
    const y = yld ?? calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
    const ctx = this.cityMoodContext(city);
    updateHappiness(city, y.luxuries, !!ctx.oracle, 0, false, civ.anarchyTurns > 0 ? 'anarchy' : civ.government, 0, undefined, 0, ctx);
  }

  /**
   * AUTOASSIGN-CAUSES-DISORDER: the mood and net food a scratch arrangement of a city would
   * have — exactly refreshCityMood's inputs (calcCityYield luxuries + cityMoodContext), so
   * arrangeCity's "in order" is the city screen's. Mutates only the scratch `city` passed in.
   */
  arrangementMood(city: City): ArrangementMood {
    const civ = this.civs[city.civId];
    if (!civ) return { happy: 0, content: city.size, unhappy: 0, angry: 0, food: 0 };
    const y = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
    const ctx = this.cityMoodContext(city);
    updateHappiness(city, y.luxuries, !!ctx.oracle, 0, false, civ.anarchyTurns > 0 ? 'anarchy' : civ.government, 0, undefined, 0, ctx);
    return { happy: city.happy ?? 0, content: city.content ?? 0, unhappy: city.unhappy ?? 0, angry: city.angry ?? 0, food: y.food, shields: y.shields, trade: y.trade };
  }

  /**
   * HASTINGS-SILENT-STARVE: net food of each of the player's cities as End Turn processed it,
   * and the cities that went from fed to starving over the turn (a foreign unit blocking a
   * worked tile, a lost tile…). The turn report names them even when the granary lasts more
   * than the usual 5-turn look-ahead. Not saved: it describes the turn just played.
   */
  foodAtTurnEnd = new Map<number, number>();
  newlyStarving = new Set<number>();
  /** b227 #2: our cities that grew over the last End Turn → their new size. */
  grewTo = new Map<number, number>();

  /**
   * TURN-REARRANGE-STARVES-CITY — the turn's check of a city's citizen layout. Every turn-time
   * re-placement goes through the one optimiser the Auto-assign button uses (arrangeCity):
   *
   * - A tile a foreign unit pushed the city off (`city.displaced`, CITY-NO-RETILE-AFTER-
   *   ENEMY-LEAVES) is workable again: the layout was invalidated, so the whole city is
   *   re-optimised. An AI stack walking through our land used to evict a citizen onto a
   *   1-food tile at every step and the city never took the 3-food tile back, starving a
   *   stable city turn after turn while Auto-assign "fixed" it each time.
   * - Otherwise the player's layout is kept unless it starves (net food < 0) or cannot pay
   *   its unit shield upkeep while the optimiser finds one that does not (and is no worse on
   *   order or food).
   *
   * Returns true when the layout changed.
   *
   * BLOCKED-TILE-NO-FALLBACK: when a unit on a worked tile leaves the city starving and no
   * layout of its own free tiles feeds it, a tile a neighbouring city of ours works is
   * borrowed if that feeds it and the neighbour stays fed and in order
   * ({@link borrowSharedTile}).
   */
  governCity(city: City, known?: CityYield): boolean {
    let changed = this.settleBorrows(city);
    changed = this.governCityLayout(city, changed ? undefined : known) || changed;
    if (!this.map) return changed;
    const civ = this.civs[city.civId];
    if (!civ || !civ.alive || civ.isBarbarian) return changed;
    // LENDER-STARVES-STILL: a city still starving after its own best layout gets the shared
    // tiles of the whole civ rebalanced (lenders first, then the hungriest city).
    if (calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities).food < 0 && this.rebalanceSharedTiles(city.civId)) changed = true;
    return changed;
  }

  /**
   * LENDER-STARVES-STILL / WARNING-CAUSE-INCOMPLETE: every tile in this starving city's radius
   * that another of our cities works and that would feed it better — tiles it lent out, and
   * ordinary overlap tiles a neighbour took (Auto-assign, growth, a lender's re-placement…).
   * The starvation warning names them all ("3 of its tiles are worked by Liverpool (1) and
   * Canterbury (2)"). Ordered by the city working them, then by food gained.
   */
  starvingTakenTiles(city: City): { dx: number; dy: number; by: City; gain: number; spare: boolean; canLend: boolean }[] {
    const map = this.map;
    const civ = this.civs[city.civId];
    if (!map || !civ || !Array.isArray(city.worked)) return [];
    const now = this.bestLayoutFood(city);
    const lent = new Set(this.borrowersOf(city).map(({ e }) => `${e.x},${e.y}`));
    const out: { dx: number; dy: number; by: City; gain: number; spare: boolean; canLend: boolean }[] = [];
    const willTake = this.rebalanceWouldTake(city);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (!isWorkableOffset(dx, dy)) continue;
        const tx = wrapX(map, city.x + dx);
        const ty = city.y + dy;
        const other = this.cities.find((c) => c !== city && c.civId === city.civId && Array.isArray(c.worked) && c.worked.some((w) => wrapX(map, c.x + w.dx) === tx && c.y + w.dy === ty));
        if (!other) continue;
        const keep = other.worked;
        other.worked = keep.filter((w) => !(wrapX(map, other.x + w.dx) === tx && other.y + w.dy === ty));
        let gain = 0;
        let canLend = false;
        try {
          if (!tileWorkBlock(city, map, dx, dy, false, this.blockedTiles(city))) gain = this.bestLayoutFood(city) - now;
          // LENDER-STARVES-3 (c): can the city working it lend it (it stays fed without it, and
          // is not borrowing, lately starved or just reclaimed)? The warning says when not.
          canLend =
            gain > 0 &&
            !other.borrowed?.length &&
            !this.starvedLately(other) &&
            !(other.reclaimedTurn !== undefined && this.turn - other.reclaimedTurn < LEND_COOLDOWN_TURNS) &&
            this.bestLayoutFood(other) >= 0;
        } finally {
          other.worked = keep;
        }
        if (gain > 0 || lent.has(`${tx},${ty}`)) out.push({ dx, dy, by: other, gain, spare: willTake.has(`${tx},${ty}`), canLend });
      }
    return out.sort((p, q) => p.by.id - q.by.id || q.gain - p.gain || p.dy - q.dy || p.dx - q.dx);
  }

  /**
   * LENDER-STARVES-3 (c): the tiles End Turn's rebalance would move to this starving city now
   * ("x,y"), found by a dry run that is undone (layouts, borrows, moods; nothing logged).
   */
  rebalanceWouldTake(city: City): Set<string> {
    const out = new Set<string>();
    const map = this.map;
    if (!map || this.cityFood(city) >= 0) return out;
    const mine = this.cities.filter((c) => c.civId === city.civId && c.size > 0 && Array.isArray(c.worked));
    const snaps = mine.map((c) => ({ c, worked: c.worked.map((o) => ({ ...o })), specialists: { ...c.specialists }, borrowed: c.borrowed ? c.borrowed.map((e) => ({ ...e })) : undefined, reclaimed: c.reclaimedTurn }));
    const logQuiet = this.logQuiet;
    const moves = this.loggedTileMoves;
    this.logQuiet = (() => undefined) as typeof this.logQuiet;
    try {
      const foods = new Map(mine.map((c) => [c.id, this.cityFood(c)]));
      if (this.takeSharedTile(city, mine, foods)) for (const e of city.borrowed ?? []) out.add(`${e.x},${e.y}`);
    } finally {
      this.logQuiet = logQuiet;
      this.loggedTileMoves = moves;
      for (const s0 of snaps) {
        s0.c.worked = s0.worked;
        s0.c.specialists = s0.specialists;
        if (s0.borrowed) s0.c.borrowed = s0.borrowed;
        else delete s0.c.borrowed;
        s0.c.reclaimedTurn = s0.reclaimed;
        this.refreshCityMood(s0.c);
      }
    }
    return out;
  }

  /** LENDER-CITY-STARVES: the first of {@link starvingTakenTiles} (a tile it lent out first). */
  starvingTakenTile(city: City): { dx: number; dy: number; by: City } | null {
    const map = this.map;
    if (!map) return null;
    const lent = this.borrowersOf(city)[0];
    if (lent) return { dx: dxw(map, city.x, lent.e.x), dy: lent.e.y - city.y, by: lent.city };
    const all = this.starvingTakenTiles(city);
    if (!all.length) return null;
    const best = all.reduce((m, t) => (t.gain > m.gain ? t : m), all[0]!);
    return { dx: best.dx, dy: best.dy, by: best.by };
  }

  /** LENDER-CITY-STARVES: true when the city holds borrowed tiles or has lent some out. */
  hasBorrowLinks(city: City): boolean {
    return !!city.borrowed?.length || this.cities.some((c) => c.borrowed?.some((e) => e.from === city.id));
  }

  /** LENDER-CITY-STARVES: the cities holding tiles lent by `lender`, with those entries. */
  private borrowersOf(lender: City): { city: City; e: TileBorrow }[] {
    const out: { city: City; e: TileBorrow }[] = [];
    for (const c of this.cities) for (const e of c.borrowed ?? []) if (e.from === lender.id) out.push({ city: c, e });
    return out;
  }

  private cityFood(c: City): number {
    const civ = this.civs[c.civId];
    return civ && this.map ? calcCityYield(c, this.map, civ, this.capitalDistance(c), this.cities).food : 0;
  }

  /**
   * LENDER-CITY-STARVES / TILE-PINGPONG: drop borrow records that no longer hold (the lender
   * lost, the tile no longer worked), and give a tile back once the borrower no longer needs
   * it — with hysteresis: the borrower must stay fed without it (its own freed tiles re-placed)
   * and the lender must want it, at two End Turn checks in a row (RETURN_HOLD_TURNS), so a
   * unit that steps off for one turn and back does not bounce the tile. Returns true when a
   * layout changed.
   */
  private settleBorrows(city: City): boolean {
    const map = this.map;
    if (!map || !Array.isArray(city.borrowed) || !city.borrowed.length) {
      if (city.borrowed && !city.borrowed.length) delete city.borrowed;
      return false;
    }
    const worksAt = (c: City, x: number, y: number) => c.worked.some((w) => wrapX(map, c.x + w.dx) === x && c.y + w.dy === y);
    city.borrowed = city.borrowed.filter((e) => {
      const lender = this.cities.find((c) => c.id === e.from);
      const holds = !!lender && lender.civId === city.civId && worksAt(city, e.x, e.y);
      // LENDER-STARVES-3: a borrow that lapsed (the tile changed hands by other means) is said.
      if (!holds && lender && lender.civId === city.civId && city.civId === this.config.playerCivId) {
        this.logQuiet(`${city.name} no longer works the tile it borrowed from ${lender.name}.`, 'city', city);
        this.logQuiet(`${lender.name}'s tile lent to ${city.name} is free again.`, 'city', lender);
      }
      return holds;
    });
    const b = this.blockedTiles(city);
    const stillBlocked = (city.displaced ?? []).some((o) => tileWorkBlock(city, map, o.dx, o.dy, false, b)?.kind === 'unit');
    let changed = false;
    for (const e of city.borrowed.slice()) {
      const next = stillBlocked ? null : this.borrowNoLongerNeeded(city, e);
      if (!next) {
        delete e.okSince;
        continue;
      }
      e.okSince ??= this.turn;
      if (this.turn - e.okSince < RETURN_HOLD_TURNS - 1 || this.turn <= (e.turn ?? -Infinity)) continue;
      if (next === 'return') {
        this.returnBorrowed(city, e, false);
        changed = true;
      } else {
        // The lender would not work it anyway: no flip between two fed cities — the tile
        // stays put as an ordinary overlap tile and the borrow (and its no-lending rule) ends.
        city.borrowed = city.borrowed!.filter((x) => x !== e);
        // LENDER-STARVES-3 (QA #124 item 3): the borrow ends — said by both cities.
        const lender = this.cities.find((c) => c.id === e.from);
        if (lender && city.civId === this.config.playerCivId) {
          this.logQuiet(`${city.name} keeps the tile it borrowed from ${lender.name}: ${lender.name} would not work it now.`, 'city', city);
          this.logQuiet(`${lender.name} no longer lends a tile to ${city.name}.`, 'city', lender);
        }
      }
    }
    if (city.borrowed && !city.borrowed.length) delete city.borrowed;
    return changed;
  }

  /**
   * TILE-PINGPONG: null while the borrower still needs the tile (it would starve without it);
   * otherwise 'return' when the lender would work it again and eat better, 'release' when not.
   */
  private borrowNoLongerNeeded(borrower: City, e: TileBorrow): 'return' | 'release' | null {
    const map = this.map!;
    const lender = this.cities.find((c) => c.id === e.from);
    if (!lender) return 'release';
    const snap = (c: City) => ({ worked: c.worked.map((o) => ({ ...o })), specialists: { ...c.specialists } });
    const sb = snap(borrower);
    const sl = snap(lender);
    const lenderFood = this.cityFood(lender);
    try {
      this.handBack(borrower, lender, e);
      const lenderWorks = lender.worked.some((w) => wrapX(map, lender.x + w.dx) === e.x && lender.y + w.dy === e.y);
      if (this.cityFood(borrower) < 0) return null;
      return lenderWorks && this.cityFood(lender) > lenderFood ? 'return' : 'release';
    } finally {
      Object.assign(borrower, sb);
      Object.assign(lender, sl);
    }
  }

  /**
   * The borrower lets go of the tile and re-places first while the tile is held for the
   * lender (so it takes back its own freed tiles), then the lender re-places. The old order
   * let the lender's re-placement grab the tile the borrower's unit had just left.
   */
  private handBack(borrower: City, lender: City, e: TileBorrow): void {
    const map = this.map!;
    borrower.worked = borrower.worked.filter((w) => !(wrapX(map, borrower.x + w.dx) === e.x && borrower.y + w.dy === e.y));
    lender.worked = [...lender.worked, { dx: dxw(map, lender.x, e.x), dy: e.y - lender.y }];
    arrangeCity(borrower, map);
    lender.worked = lender.worked.slice(0, -1);
    arrangeCity(lender, map);
  }

  /** Give one borrowed tile back (both cities re-placed), logged by both cities. */
  private returnBorrowed(borrower: City, e: TileBorrow, reclaimed: boolean): void {
    const lender = this.cities.find((c) => c.id === e.from);
    this.loggedTileMoves?.add(`${e.x},${e.y}`);
    borrower.borrowed = (borrower.borrowed ?? []).filter((x) => x !== e);
    if (!borrower.borrowed.length) delete borrower.borrowed;
    if (lender) {
      this.handBack(borrower, lender, e);
      this.refreshCityMood(lender);
      if (reclaimed) lender.reclaimedTurn = this.turn;
    } else arrangeCity(borrower, this.map!);
    this.refreshCityMood(borrower);
    // TILE-PING-PONG (b210): two tiles handed back between the same pair in one turn are one
    // event in the log, not the same two lines twice.
    const pairKey = lender ? `${this.turn}:${lender.id}>${borrower.id}:${reclaimed ? 'r' : 'g'}` : '';
    let saidPairs = tileReturnSaid.get(this);
    if (!saidPairs) tileReturnSaid.set(this, (saidPairs = new Set()));
    const said = saidPairs.has(pairKey);
    saidPairs.add(pairKey);
    // TILE-TAKEBACK-DOUBLE-LINE (b218): one line per tile transfer, as lending logs.
    if (lender && !said && borrower.civId === this.config.playerCivId) {
      if (reclaimed) {
        this.logQuiet(`${lender.name} took back its tile from ${borrower.name} to avoid starvation.`, 'city', lender);
      } else {
        this.logQuiet(`${borrower.name} gave its borrowed tile back to ${lender.name}.`, 'city', borrower);
      }
    }
  }

  /**
   * LENDER-CITY-STARVES: a city that lent tiles and is now starving (it grew, lost a tile, a
   * unit blocks it…) takes them back — the lender is fed first. Returns true when it did.
   */
  private reclaimLentTiles(lender: City): boolean {
    const held = this.borrowersOf(lender);
    if (!held.length) return false;
    for (const { city, e } of held) this.returnBorrowed(city, e, true);
    return true;
  }

  /**
   * LENDER-STARVES-STILL: one deterministic pass over all of a civ's cities that share tiles.
   * Until no move helps: the hungriest starving city (ties by id) first takes back tiles it
   * lent out, otherwise takes the overlap tile that feeds it best from a neighbour that
   * stays fed — recorded or not (an Auto-assign, growth or a lender's re-placement took
   * most of them). Whatever it takes is recorded as a borrow, so it is logged, returned with
   * hysteresis, and the borrower lends nothing meanwhile. A move never leaves any of our
   * cities starving that was fed, and a fed city never takes a tile (no flip between two
   * fed cities). Runs before End Turn counts food and after the AI moved.
   */
  rebalanceSharedTiles(civId: number): boolean {
    const map = this.map;
    const civ = this.civs[civId];
    if (!map || !civ || !civ.alive || civ.isBarbarian) return false;
    const mine = this.cities.filter((c) => c.civId === civId && c.size > 0 && Array.isArray(c.worked));
    if (mine.length < 2) return false;
    let changed = false;
    for (let iter = 0; iter < mine.length * 3; iter++) {
      // LENDER-STARVES-3: a city whose own free tiles feed it re-places its citizens first —
      // it is not "starving" (and takes nothing) on a layout it has not re-planned yet.
      for (const c of mine) if (this.cityFood(c) < 0 && this.bestLayoutFood(c) >= 0 && this.governCityLayout(c)) changed = true;
      const foods = new Map(mine.map((c) => [c.id, this.cityFood(c)]));
      const starving = mine.filter((c) => foods.get(c.id)! < 0).sort((p, q) => foods.get(p.id)! - foods.get(q.id)! || p.id - q.id);
      let moved = false;
      for (const s of starving) {
        if (this.reclaimLentTiles(s) || this.takeSharedTile(s, mine, foods)) {
          moved = true;
          break;
        }
      }
      if (!moved) break;
      changed = true;
    }
    return changed;
  }

  /**
   * BLOCKED-TILE-NO-FALLBACK / LENDER-STARVES-STILL: the best tile in starving `city`'s radius
   * that another of our cities works, moved over (both re-placed by arrangeCity) when that
   * feeds `city` (or saves it from shrinking) and the lender stays fed, in order (if it was)
   * and paying its upkeep (if it did), and no other city of ours goes hungry. A starving or
   * borrowing city never lends, nor one that took a lent tile back lately. Best = most food
   * for `city`, then least food lost by the lender, then lowest city id and tile — so the
   * result does not depend on the order the cities are processed in. Returns true when moved.
   */
  private takeSharedTile(city: City, mine: City[], foods: Map<number, number>): boolean {
    const map = this.map!;
    const snap = (c: City) => ({ worked: c.worked.map((o) => ({ ...o })), specialists: { ...c.specialists } });
    const restore = (c: City, s: ReturnType<typeof snap>) => {
      c.worked = s.worked;
      c.specialists = s.specialists;
    };
    const inOrder = (m: ArrangementMood) => m.unhappy + 2 * m.angry <= m.happy;
    const moodOf = (c: City) => this.arrangementMood({ ...c, worked: c.worked.map((o) => ({ ...o })), specialists: { ...c.specialists } });
    const box = Math.max(0, city.food ?? 0);
    const shrinks = (m: ArrangementMood) => city.size > 1 && m.food < 0 && box + m.food < 0;
    const near = mine.filter((c) => c !== city && Math.abs(c.y - city.y) <= 8 && Math.abs(dxw(map, city.x, c.x)) <= 8);
    const start = moodOf(city);
    const before = new Map([city, ...near].map((c) => [c.id, snap(c)]));
    // LENDER-STARVES-3: what each neighbour's own best layout feeds it now. The lender's
    // re-placement must not eat a free tile a third city needs: one that can feed itself must
    // still be able to, one that cannot must not lose more (QA T408→409: Canterbury lent to
    // London, re-placed, and took the grassland Nottingham's best layout used — Nottingham
    // read "starving" only because its own re-placement had not run yet).
    const bestBefore = new Map(near.map((c) => [c.id, this.bestLayoutFood(c)]));
    const thirdOk = (lender: City) =>
      near.every((c) => {
        if (c === lender) return true;
        const b = bestBefore.get(c.id)!;
        const a = this.bestLayoutFood(c);
        return b >= 0 ? a >= 0 : a >= b;
      });
    type Move = { lender: City; o: WorkedOffset; tx: number; ty: number; food: number; loss: number };
    // One tile: `city` must eat more, the lender stay fed, in order (if it was) and paying its
    // upkeep (if it did), and no other city of ours that was fed may go hungry.
    const tryMove = (lender: City, o: WorkedOffset, cur: ArrangementMood, commit: boolean): Move | null => {
      const tx = wrapX(map, lender.x + o.dx);
      const ty = lender.y + o.dy;
      const dx = dxw(map, city.x, tx);
      const dy = ty - city.y;
      const mineS = snap(city);
      const theirs = snap(lender);
      const lenderCur = moodOf(lender);
      lender.worked = lender.worked.filter((w) => w.dx !== o.dx || w.dy !== o.dy);
      let ok = false;
      let next = cur;
      let lenderNext = lenderCur;
      if (!tileWorkBlock(city, map, dx, dy)) {
        arrangeCity(city, map);
        const took = city.worked.some((w) => w.dx === dx && w.dy === dy);
        if (took) {
          arrangeCity(lender, map);
          next = moodOf(city);
          lenderNext = moodOf(lender);
          ok =
            next.food > cur.food &&
            (!inOrder(start) || inOrder(next)) &&
            lenderNext.food >= 0 &&
            (!inOrder(lenderCur) || inOrder(lenderNext)) &&
            ((lenderCur.shields ?? 0) < 0 || (lenderNext.shields ?? 0) >= 0) &&
            !lender.worked.some((w) => wrapX(map, lender.x + w.dx) === tx && lender.y + w.dy === ty) &&
            near.every((c) => c === lender || (foods.get(c.id) ?? 0) < 0 || this.cityFood(c) >= 0) &&
            thirdOk(lender);
        }
      }
      const move = ok ? { lender, o, tx, ty, food: next.food, loss: lenderCur.food - lenderNext.food } : null;
      if (!commit || !ok) {
        restore(city, mineS);
        restore(lender, theirs);
      }
      return move;
    };
    // Several tiles may be needed (each grassland +1 against a forest): take the best tile at a
    // time, and keep the lot only if `city` ends fed (or no longer shrinks); else undo it all.
    const done: Move[] = [];
    let cur = start;
    for (let step = 0; step < 4 && cur.food < 0; step++) {
      let best: Move | null = null;
      for (const lender of near) {
        if (!(lender.size > 0) || (foods.get(lender.id) ?? 0) < 0) continue;
        if (lender.borrowed?.length) continue;
        if (lender.reclaimedTurn !== undefined && this.turn - lender.reclaimedTurn < LEND_COOLDOWN_TURNS) continue;
        if (this.starvedLately(lender)) continue;
        for (const o of lender.worked.slice()) {
          const tx = wrapX(map, lender.x + o.dx);
          const ty = lender.y + o.dy;
          // TILE-PING-PONG (b210): a tile changes hands at most once per turn.
          if (this.loggedTileMoves?.has(`${tx},${ty}`)) continue;
          if (!isWorkableOffset(dxw(map, city.x, tx), ty - city.y)) continue;
          const m = tryMove(lender, o, cur, false);
          if (!m) continue;
          if (!best || m.food > best.food || (m.food === best.food && (m.loss < best.loss || (m.loss === best.loss && (m.lender.id < best.lender.id || (m.lender.id === best.lender.id && (m.ty < best.ty || (m.ty === best.ty && m.tx < best.tx)))))))) best = m;
        }
      }
      if (!best || !tryMove(best.lender, best.o, cur, true)) break;
      done.push(best);
      cur = moodOf(city);
    }
    if (!done.length || !(cur.food >= 0 || (shrinks(start) && !shrinks(cur)))) {
      for (const c of [city, ...near]) {
        const s0 = before.get(c.id);
        if (s0) restore(c, s0);
      }
      return false;
    }
    for (const m of done) {
      this.loggedTileMoves?.add(`${m.tx},${m.ty}`);
      (city.borrowed ??= []).push({ from: m.lender.id, x: m.tx, y: m.ty, turn: this.turn });
      this.refreshCityMood(m.lender);
      if (city.civId === this.config.playerCivId) {
        // TILE-LEND-DOUBLE-MSG (b217): one event, one line.
        this.logQuiet(`${m.lender.name} lent a tile to ${city.name}, which was starving.`, 'city', city);
      }
    }
    this.refreshCityMood(city);
    return true;
  }

  /** LENDER-STARVES-3: End Turn processed this city starving this turn or lately — it lends nothing. */
  starvedLately(c: City): boolean {
    return c.starvedTurn !== undefined && this.turn - c.starvedTurn < STARVED_LEND_COOLDOWN_TURNS;
  }

  /** BLOCKED-TILE-NO-FALLBACK (kept for callers): rebalance this city's civ while it starves. */
  borrowSharedTile(city: City): boolean {
    if (!this.map || this.cityFood(city) >= 0) return false;
    return this.rebalanceSharedTiles(city.civId);
  }

  /**
   * BLOCKER-LEFT-SPURIOUS: the player's cities' blocked tiles as the player saw them when End
   * Turn was pressed (persisted `displaced`), with the tiles each worked then. A unit walking
   * across a worked tile during the AI phase blocks it only for a moment; the city puts the
   * citizen back on its own, and that is no news.
   */
  private blockedAtTurnStart(): Map<number, { blocked: WorkedOffset[]; worked: Set<string>; starving?: boolean }> {
    const out = new Map<number, { blocked: WorkedOffset[]; worked: Set<string>; starving?: boolean }>();
    const pid = this.config.playerCivId;
    for (const c of this.cities) {
      if (c.civId !== pid || !Array.isArray(c.displaced) || !c.displaced.length || !Array.isArray(c.worked)) continue;
      out.set(c.id, { blocked: c.displaced.map((o) => ({ dx: o.dx, dy: o.dy })), worked: new Set(c.worked.map((w) => `${w.dx},${w.dy}`)), starving: (() => { try { return this.cityYield(c).food < 0; } catch { return false; } })() });
    }
    return out;
  }

  /**
   * LENDER-STARVES-3 (c) / BLOCKER-LEFT-SPURIOUS: after End Turn, each tile that was blocked by
   * a unit when the player pressed it, and that the city works again now, is said once.
   */
  private logBlockedTilesRetaken(before: Map<number, { blocked: WorkedOffset[]; worked: Set<string>; starving?: boolean }>): void {
    if (!this.map) return;
    const said = new Set<string>();
    for (const [id, b] of before) {
      const city = this.cities.find((c) => c.id === id && c.civId === this.config.playerCivId);
      if (!city || !Array.isArray(city.worked)) continue;
      for (const o of b.blocked) {
        if (b.worked.has(`${o.dx},${o.dy}`)) continue;
        if (!city.worked.some((w) => w.dx === o.dx && w.dy === o.dy)) continue;
        const t = this.map.tiles[city.y + o.dy]?.[wrapX(this.map, city.x + o.dx)];
        const name = t ? String(TERRAIN_NAMES[t.terrain as keyof typeof TERRAIN_NAMES] ?? 'its').toLowerCase() : 'its';
        const dir = `${o.dy < 0 ? 'north' : o.dy > 0 ? 'south' : ''}${o.dy && o.dx ? '-' : ''}${o.dx < 0 ? 'west' : o.dx > 0 ? 'east' : ''}`;
        const line = `${city.name} works its ${name} tile to the ${dir} again: the unit that blocked it has left.`;
        // Two blocked tiles in one direction (north-east and the knight's step beyond it) are one line.
        if (said.has(line)) continue;
        said.add(line);
        // BLOCKER-LEFT-REPEATS (b210): a tile a passing unit keeps blocking is said once per
        // city every 10 turns, not every turn (Athens T416-T427).
        let saidAt = blockerLeftSaid.get(this);
        if (!saidAt) blockerLeftSaid.set(this, (saidAt = new Map()));
        let last = saidAt.get(city.id);
        if (last === undefined) {
          // After a load: the log remembers when it was last said.
          const prev = [...(Array.isArray(this.logEntries) ? this.logEntries : [])].reverse().find((e) => typeof e.text === 'string' && e.text.startsWith(`${city.name} works its `) && e.text.endsWith('the unit that blocked it has left.'));
          if (prev) last = prev.turn;
        }
        // A starving city fed again by the tile always says why (LENDER-STARVES-3 (c)).
        if (!b.starving && last !== undefined && this.turn - last < 10) continue;
        saidAt.set(city.id, this.turn);
        this.logQuiet(line, 'city', city);
      }
    }
  }

  /**
   * LENDER-STARVES-3 (b): while `city` re-places its citizens on its own (a blocked tile came
   * free, it grew, the turn's layout check), the free overlap tiles a starving neighbour of
   * ours would work in its own best layout are held for that neighbour — a fed city's
   * re-placement must not eat a starving neighbour's food (QA b175-34-end T410: Canterbury,
   * fed, re-optimised after a barbarian left and took the grassland Nottingham, starving,
   * had just freed by shrinking — with no log line). Only the rebalance moves food between
   * cities, and it logs every move.
   */
  withNeighbourHolds<T>(city: City, target: City, fn: () => T): T {
    const map = this.map;
    if (!map) return fn();
    const near = this.cities.filter(
      (n) => n !== city && n.civId === city.civId && n.size > 0 && Array.isArray(n.worked) && Math.abs(n.y - city.y) <= 4 && Math.abs(dxw(map, city.x, n.x)) <= 4
    );
    if (!near.length) return fn();
    const bestOf = (n: City) => {
      const trial: City = { ...n, worked: n.worked.map((o) => ({ ...o })), specialists: { ...n.specialists } };
      arrangeCity(trial, map);
      return { trial, food: calcCityYield(trial, map, this.civs[n.civId]!, this.capitalDistance(trial), this.cities).food };
    };
    const before = new Map(near.map((n) => [n.id, bestOf(n)]));
    // The free tiles of `n`'s best layout that `city` could work (and does not yet).
    const freeOf = (n: City) =>
      before.get(n.id)!.trial.worked.filter((w) => {
        if (n.worked.some((o) => o.dx === w.dx && o.dy === w.dy)) return false;
        const tx = wrapX(map, n.x + w.dx);
        const ty = n.y + w.dy;
        const dx = dxw(map, city.x, tx);
        const dy = ty - city.y;
        return isWorkableOffset(dx, dy) && !city.worked.some((o) => o.dx === dx && o.dy === dy);
      });
    const run = (held: City[]): T => {
      const holds: { c: City; n: number }[] = [];
      try {
        for (const n of held) {
          const add = freeOf(n);
          if (!add.length) continue;
          n.worked = [...n.worked, ...add.map((o) => ({ ...o }))];
          holds.push({ c: n, n: add.length });
        }
        return fn();
      } finally {
        for (const h of holds) h.c.worked = h.c.worked.slice(0, h.c.worked.length - h.n);
      }
    };
    const snap = { worked: target.worked.map((o) => ({ ...o })), specialists: { ...target.specialists } };
    // Starving neighbours keep their best layout's free tiles; a fed one that this
    // re-placement would leave starving (it just shrank and freed a tile) is held on a retry.
    let held = near.filter((n) => before.get(n.id)!.food < 0 || this.cityFood(n) < 0);
    let r = run(held);
    const hurt = near.filter((n) => !held.includes(n) && before.get(n.id)!.food >= 0 && this.bestLayoutFood(n) < 0);
    if (hurt.length) {
      target.worked = snap.worked.map((o) => ({ ...o }));
      target.specialists = { ...snap.specialists };
      held = [...held, ...hurt];
      r = run(held);
    }
    return r;
  }

  /**
   * LENDER-STARVES-3 (b): who of a civ works each tile two or more of its cities could work
   * ("x,y" → city id). End Turn compares it before and after, so every shared tile that
   * changed hands is logged, whichever path moved it.
   */
  sharedTileOwners(civId: number): Map<string, number> {
    const map = this.map;
    const out = new Map<string, number>();
    if (!map) return out;
    const mine = this.cities.filter((c) => c.civId === civId && c.size > 0 && Array.isArray(c.worked));
    for (const c of mine) {
      for (const w of c.worked) {
        const tx = wrapX(map, c.x + w.dx);
        const ty = c.y + w.dy;
        const shared = mine.some((o) => o !== c && isWorkableOffset(dxw(map, o.x, tx), ty - o.y));
        if (shared) out.set(`${tx},${ty}`, c.id);
      }
    }
    return out;
  }

  /** Shared tiles the take / return code already logged this End Turn ("x,y"). */
  declare private loggedTileMoves?: Set<string>;

  /** Log every shared tile that went from one of the player's cities to another since `before`. */
  private logSharedTileMoves(civId: number, before: Map<string, number>): void {
    const map = this.map;
    if (!map || civId !== this.config.playerCivId) return;
    const after = this.sharedTileOwners(civId);
    for (const [k, fromId] of before) {
      const toId = after.get(k);
      if (toId === undefined || toId === fromId || this.loggedTileMoves?.has(k)) continue;
      const from = this.cities.find((c) => c.id === fromId);
      const to = this.cities.find((c) => c.id === toId);
      if (!from || !to) continue;
      const [x, y] = k.split(',').map(Number) as [number, number];
      const t = map.tiles[y]?.[x];
      const name = t ? String(TERRAIN_NAMES[t.terrain as keyof typeof TERRAIN_NAMES] ?? 'a').toLowerCase() : 'a';
      this.logQuiet(`${to.name} now works the ${name} tile ${from.name} worked.`, 'city', to);
    }
  }

  /**
   * BLOCKED-TILE-NO-FALLBACK: the best net food any layout of this city's own free tiles
   * (specialists included) reaches now — what Auto-assign would get. Does not mutate the city.
   */
  bestLayoutFood(city: City): number {
    const civ = this.civs[city.civId];
    if (!civ || !this.map) return 0;
    const trial: City = { ...city, worked: city.worked.map((o) => ({ ...o })), specialists: { ...city.specialists } };
    arrangeCity(trial, this.map);
    return calcCityYield(trial, this.map, civ, this.capitalDistance(trial), this.cities).food;
  }

  /**
   * WARN-DISBAND-FALSE-ALARM: true when End Turn's own layout check (governCity, run before
   * the city's food is counted) will re-place this starving city's citizens so it is fed —
   * the same decision governCityLayout makes, without changing anything. The look-ahead
   * warning then has no shrink / disband to forecast.
   */
  turnCheckFeeds(city: City): boolean {
    const civ = this.civs[city.civId];
    if (!civ || !civ.alive || civ.isBarbarian || !this.map || !(city.size > 0)) return false;
    const clone = (c: City): City => ({ ...c, worked: c.worked.map((o) => ({ ...o })), specialists: { ...c.specialists } });
    const foodOf = (c: City) => calcCityYield(c, this.map, civ, this.capitalDistance(c), this.cities).food;
    if (Array.isArray(city.displaced) && city.displaced.length) {
      const b = this.blockedTiles(city);
      if (city.displaced.some((o) => !tileWorkBlock(city, this.map, o.dx, o.dy, false, b))) {
        const t = clone(city);
        arrangeCity(t, this.map);
        return foodOf(t) >= 0;
      }
    }
    if (foodOf(city) >= 0) return true;
    const cur = this.arrangementMood(clone(city));
    const trial = clone(city);
    arrangeCity(trial, this.map);
    const next = this.arrangementMood(clone(trial));
    const inOrder = (m: ArrangementMood) => m.unhappy + 2 * m.angry <= m.happy;
    if (inOrder(cur) && !inOrder(next)) return false;
    return next.food >= 0;
  }

  private governCityLayout(city: City, known?: CityYield): boolean;
  private governCityLayout(city: City, known: CityYield | undefined, dryRun: true): false | { fixesFood: boolean; cost: string; trial: City };
  private governCityLayout(city: City, known?: CityYield, dryRun = false): boolean | { fixesFood: boolean; cost: string; trial: City } {
    const civ = this.civs[city.civId];
    if (!civ || !civ.alive || civ.isBarbarian || !this.map || !(city.size > 0)) return false;
    ensureWorkedTiles(city, this.map);
    let invalid = false;
    if (!dryRun && Array.isArray(city.displaced) && city.displaced.length) {
      const b = this.blockedTiles(city);
      const still: WorkedOffset[] = [];
      for (const o of city.displaced) {
        const why = tileWorkBlock(city, this.map, o.dx, o.dy, false, b);
        if (!why) {
          invalid = true; // the unit has gone: the tile is free again
        }
        else if (why.kind === 'unit') still.push(o);
        // taken by another city / now foreign land: a lasting change, forget it
      }
      city.displaced = still.length ? still : undefined;
      if (!still.length) delete city.displaced;
    }
    const before = JSON.stringify([city.worked, city.specialists]);
    if (invalid) {
      this.withNeighbourHolds(city, city, () => arrangeCity(city, this.map!));
      this.refreshCityMood(city);
      // The tile coming free is said once per End Turn (logBlockedTilesRetaken), not here:
      // this runs on several passes, and for units that only walked across.
      return JSON.stringify([city.worked, city.specialists]) !== before;
    }
    // Cheap check first (no mood): most cities are fed and pay their upkeep.
    const y = known ?? calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
    if (y.food >= 0 && y.shields >= 0) return false;
    const cur = this.arrangementMood({ ...city, worked: city.worked.map((o) => ({ ...o })), specialists: { ...city.specialists } });
    const curShields = cur.shields ?? 0;
    const trial: City = { ...city, worked: city.worked.map((o) => ({ ...o })), specialists: { ...city.specialists } };
    this.withNeighbourHolds(city, trial, () => arrangeCity(trial, this.map!));
    const next = this.arrangementMood({ ...trial, worked: trial.worked.map((o) => ({ ...o })), specialists: { ...trial.specialists } });
    const inOrder = (m: ArrangementMood) => m.unhappy + 2 * m.angry <= m.happy;
    const box = Math.max(0, city.food ?? 0);
    const shrinks = (m: ArrangementMood) => city.size > 1 && m.food < 0 && box + m.food < 0;
    if (inOrder(cur) && !inOrder(next)) return false;
    const fixesFood = cur.food < 0 && (next.food >= 0 || (shrinks(cur) && !shrinks(next)));
    const fixesShields = curShields < 0 && (next.shields ?? 0) >= 0 && next.food >= Math.min(0, cur.food);
    if (!fixesFood && !fixesShields) return false;
    if (dryRun) return { fixesFood, cost: this.layoutChangeCost(city, trial), trial };
    const cost = city.civId === this.config.playerCivId ? this.layoutChangeCost(city, trial) : '';
    city.worked = trial.worked;
    city.specialists = trial.specialists;
    this.refreshCityMood(city);
    if (city.civId === this.config.playerCivId) {
      // STARVE-FIX-UNDOES-TAXMAN (b230): the move used to be silent about what it cost (a
      // taxman put back on a farm took Babylon's +4 gold, T395); the line now says so.
      this.logQuiet(`${city.name}: citizens moved to ${fixesFood ? 'avoid starvation' : 'pay unit upkeep'}${cost ? ` (${cost})` : ''}.`, 'city', city);
    }
    return true;
  }

  /** STARVE-FIX-UNDOES-TAXMAN (b230): what replacing the city's layout by `trial` costs, e.g. 'taxman moved to a tile: -4 gold'. */
  private layoutChangeCost(city: City, trial: City): string {
    const civ = this.civs[city.civId];
    if (!civ || !this.map) return '';
    const y0 = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
    const y1 = calcCityYield(trial, this.map, civ, this.capitalDistance(city), this.cities);
    const parts: string[] = [];
    const sp0 = (city.specialists ?? {}) as unknown as Record<string, number>;
    const sp1 = (trial.specialists ?? {}) as unknown as Record<string, number>;
    const moved = ['taxman', 'scientist', 'entertainer']
      .map((k) => [k, (sp0[k] ?? 0) - (sp1[k] ?? 0)] as const)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${n > 1 ? `${n} ${k === 'taxman' ? 'taxmen' : `${k}s`}` : k} put to work on the land`);
    const d = (n: number, w: string) => (n !== 0 ? `${n > 0 ? '+' : ''}${n} ${w}` : '');
    const deltas = [d(y1.gold - y0.gold, 'gold'), d(y1.science - y0.science, 'science'), d(y1.food - y0.food, 'food')].filter(Boolean);
    if (!moved.length && !deltas.length) return '';
    parts.push(...moved);
    return [parts.join(', '), deltas.join(', ')].filter(Boolean).join(': ');
  }

  /** STARVE-FIX-UNDOES-TAXMAN (b230): the change End Turn will make to this layout, or null. */
  pendingLayoutFix(city: City): { fixesFood: boolean; cost: string; trial: City } | null {
    const r = this.governCityLayout(city, undefined, true);
    return typeof r === 'object' ? r : null;
  }

  /**
   * Step-by-step happiness breakdown for the city screen: same inputs as
   * refreshCityMood, but traced. Does not mutate the city.
   */
  cityMoodBreakdown(city: City): { steps: HappinessStep[]; ctx: HappinessContext; luxuries: number; warUnrest: number } {
    const civ = this.civs[city.civId];
    const ctx = this.cityMoodContext(city);
    if (!civ) return { steps: [], ctx, luxuries: 0, warUnrest: 0 };
    const y = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
    const scratch: City = { ...city, specialists: { ...city.specialists } };
    const steps: HappinessStep[] = [];
    updateHappiness(scratch, y.luxuries, !!ctx.oracle, 0, false, civ.anarchyTurns > 0 ? 'anarchy' : civ.government, 0, undefined, 0, ctx, steps);
    return { steps, ctx, luxuries: y.luxuries, warUnrest: 0 };
  }

  /**
   * Short human cause of a city's unhappiness, from the same inputs as the mood
   * pipeline: e.g. "2 unhappy from units abroad, empire size −1".
   */
  disorderReason(city: City): string {
    const civ = this.civs[city.civId];
    if (!civ) return '';
    const ctx = this.cityMoodContext(city);
    const bits: string[] = [];
    if (ctx.militaryUnhappy > 0) bits.push(`${ctx.militaryUnhappy} unhappy from units abroad`);
    if (ctx.empirePenalty > 0) bits.push(`empire size −${ctx.empirePenalty} content`);
    if ((city.angry ?? 0) > 0) bits.push(`${city.angry} angry`);
    const workers = Math.max(0, city.size - (city.specialists.entertainer + city.specialists.taxman + city.specialists.scientist));
    if (workers > ctx.contentBase - ctx.empirePenalty) bits.push(`only ${Math.max(0, ctx.contentBase - ctx.empirePenalty)} content by default`);
    return bits.join(', ');
  }

  /** Disband one unit for lack of support, with a log line for the owner. */
  private disbandForSupport(u: Unit, city: City, why: 'shields' | 'food', lastDefender = false): void {
    const name = this.getUnitType(u.typeId).name;
    const stood = lastDefender ? this.cityAt(u.x, u.y) : undefined;
    this.removeUnit(u, 'support');
    if (this.selectedUnitId === u.id) this.selectedUnitId = null;
    // DISBAND-MSG-SAME-TYPE (b208): with more of that type still supported, say one went and how
    // many stay, so the Archers still in Neapolis do not read as the one disbanded.
    const left = this.units.filter((o) => o.homeCityId === city.id && o.civId === u.civId && o.typeId === u.typeId).length;
    const who = left > 0 ? oneOf(name) : name;
    // NEAPOLIS-UPKEEP-WORDING (b220): "(2 more stays)" read oddly; say how many are left.
    const rest = `; ${unitCount(Math.max(0, left), name)} left`;
    let sd = supportDisbandTurn.get(this);
    if (!sd) supportDisbandTurn.set(this, (sd = new Map()));
    sd.set(city.id, this.logTurn());
    const msg =
      why === 'shields'
        ? `${city.name} cannot support ${who} — unit disbanded${rest}.${stood ? ` ${stood.name} is undefended.` : ''}`
        : `${city.name} cannot feed ${who} — unit disbanded${rest}.`;
    if (city.civId === this.config.playerCivId) this.log(msg, 'city', city);
    else this.logQuiet(msg, 'city', city);
  }

  /** Legacy hook: support is now paid in shields per city (processCity). */
  applyUnitSupport(_civ: CivState): void {
    /* no-op: see citySupportCost / processCity */
  }

  /**
   * Deduct per-turn building maintenance. If the treasury would go negative,
   * sell improvements (Civ II style) until it is solvent, then floor at 0.
   */
  applyBuildingMaintenance(civ: CivState, income = 0): void {
    // Civ II: no upkeep during Anarchy; Creed pays none for temples, colosseums, cathedrals.
    const cost = civBuildingMaintenance(this.cities, civ.id, civ);
    if (cost <= 0) return;
    civ.gold -= cost;
    let guard = 0;
    while (civ.gold < 0 && guard++ < 20) {
      const sellable: { city: City; id: string }[] = [];
      for (const c of this.cities) {
        if (c.civId !== civ.id) continue;
        for (const id of c.buildings) {
          if (canSellBuilding(id) && cityBuildingMaintenance({ ...c, buildings: [id] }, false, civ) > 0) {
            sellable.push({ city: c, id });
          }
        }
      }
      if (!sellable.length) break;
      const pick = sellable[this.rng.int(sellable.length)]!;
      pick.city.buildings = pick.city.buildings.filter((b) => b !== pick.id);
      const refund = sellBuildingRefund(pick.id);
      civ.gold += refund;
      const name = BUILDINGS.find((b) => b.id === pick.id)?.name ?? pick.id;
      // b229: say how to stop it (QA: one Merchant warning, then a Temple was gone).
      // HUD-VS-TURNEND (b230): the same net figure as the HUD (income minus upkeep), not the gross upkeep alone.
      const net = income - cost;
      const msg = `Treasury empty! ${pick.city.name} sold its ${name} for ${refund} gold. Upkeep is ${cost} gold a turn against ${income} gold of taxes (${net >= 0 ? '+' : ''}${net} a turn): raise taxes (Tax Rates) or sell a building yourself to choose which goes.`;
      if (civ.id === this.config.playerCivId) this.log(msg, 'city', pick.city);
      else this.logQuiet(msg, 'city', pick.city);
    }
    if (civ.gold < 0) civ.gold = 0;
  }

  /**
   * Run one end-turn step; an exception is logged and skipped so a single bad unit,
   * city or AI can never leave the turn half-applied (P0: a throw used to abort
   * endTurn after cities/research ran, and the next press ran them twice).
   */
  safely(label: string, fn: () => void): void {
    try {
      fn();
    } catch (err) {
      console.error(`[endTurn] ${label} failed:`, err);
    }
  }

  /** Run non-player AI for one civ (endTurn uses this; e2e may call directly). */
  runAiCiv(civId: number): void {
    runAI(this, civId);
  }

  endTurn(): void {
    if (this.gameOver) return;
    // Treaty changes the player made this turn are dated this turn.
    this.syncTreatyHistory();
    this.endTurnLogTurn = this.turn + 1;
    const blocked = this.blockedAtTurnStart();
    try {
      this.endTurnSteps();
      this.logBlockedTilesRetaken(blocked);
    } finally {
      this.endTurnLogTurn = null;
    }
    // …and what the AI phase changed is dated the turn the player sees it (like its log lines).
    this.syncTreatyHistory();
  }

  /**
   * LOG-DIPLOMACY-HISTORY-LOST: when the player's treaty status with each known civ began
   * (the status is relationLabel's: At war, Alliance, Cease-fire, Peace treaty, No treaty).
   * `turn` null = began before this was recorded (older saves): the card shows nothing
   * rather than a wrong turn. Persisted.
   */
  treatySince: Record<number, { rel: string; turn: number | null }> = {};

  /** Record a new start turn for every known civ whose treaty status changed. Cheap; idempotent. */
  syncTreatyHistory(): void {
    const me = this.civs?.[this.config.playerCivId];
    if (!me || !Array.isArray(me.met)) return;
    if (!this.treatySince || typeof this.treatySince !== 'object') this.treatySince = {};
    ensureDiplo(this);
    for (const id of me.met) {
      if (id === me.id) continue;
      const rel = relationLabel(me, id);
      const rec = this.treatySince[id];
      if (!rec || rec.rel !== rel) this.treatySince[id] = { rel, turn: this.logTurn() };
    }
  }

  /** "Peace since T106" / "At war since T113" for the Diplomacy card, or null when unknown. */
  treatyHistoryLine(civId: number): string | null {
    const me = this.civs?.[this.config.playerCivId];
    const rec = this.treatySince?.[civId];
    if (!me || !rec || typeof rec.turn !== 'number') return null;
    ensureDiplo(this);
    if (rec.rel !== relationLabel(me, civId)) return null;
    const head: Record<string, string> = {
      'At war': 'At war',
      Alliance: 'Allied',
      'Cease-fire': 'Cease-fire',
      'Peace treaty': 'Peace',
      'No treaty': 'No treaty',
    };
    const h = head[rec.rel];
    return h ? `${h} since T${rec.turn}` : null;
  }

  private endTurnSteps(): void {
    // Prior turn's city-lost stickies were shown after the last endTurn; clear for this phase.
    this.playerCityLossAlerts = [];
    this.playerLossDisbands = [];
    this.foodAtTurnEnd.clear();
    this.newlyStarving.clear();
    this.grewTo.clear();
    sfxEndTurn();
    // Re-bind combat/economy hooks to this game (several Game objects may exist in tests/sims).
    this.installRules();
    // AUTOASSIGN-FOREIGN-TILE: land that changed hands since (a city founded, taken or lost)
    // releases the tiles its neighbours may no longer work before any city is processed.
    if (this.map) settleWorkedTiles(this.cities, this.map);
    const pid = this.config.playerCivId;
    // End of the player's turn: aircraft out of range crash, Triremes at sea may sink.
    this.safely('player hazards', () => this.endOfTurnHazards(pid));

    this.safely('heal', () => {
      for (const u of this.units) {
        if (u.fortified) u.fortifyTurns = Math.min(2, u.fortifyTurns + 1);
      }
      this.healUnits();
    });
    this.safely('terrain work', () => this.processTerrainWork());

    // LENDER-STARVES-3: who works each shared tile as the turn ends; compared after the AI phase.
    this.loggedTileMoves = new Set();
    const sharedBefore = this.sharedTileOwners(pid);
    // LENDER-STARVES-STILL: before any food is counted, the shared tiles among each civ's
    // cities are rebalanced in one pass, so the result does not depend on city order.
    this.safely('shared tiles', () => {
      for (const civ of this.civs) if (civ.alive && !civ.isBarbarian) this.rebalanceSharedTiles(civ.id);
    });
    for (const city of [...this.cities]) {
      if (!this.cities.includes(city)) continue;
      this.safely(`city ${city.name}`, () => this.processCity(city));
    }
    this.safely('trade routes', () => pruneBrokenRoutes(this.cities));

    for (const civ of this.civs) {
      if (!civ.alive || civ.isBarbarian) continue;
      this.safely(`civ ${civ.id} economy`, () => this.processCivEconomy(civ));
    }

    this.safely('global warming', () => {
      if (!this.warming || typeof this.warming.pressure !== 'number') this.warming = { pressure: 0, events: 0 };
      const solar = this.cities.filter((c) => c.buildings.includes('solar_plant')).length;
      const rep: WarmingReport = {};
      // WARMING-EVENT-INVISIBLE: world events, not positionless lines the report drops.
      const msgs = tickGlobalWarming(this.map, this.rng, this.warming, solar, rep);
      for (const m of msgs) this.logWorld(m, 'pollution');
      for (const t of rep.tiles ?? []) if (t.before) this.noteLandChange(t.x, t.y, t.before, t.flooded ? 'flood' : 'warming');
      if (rep.struck) {
        this.pendingWorldEvent = {
          kind: 'warming',
          turn: this.logTurn(),
          text: msgs[msgs.length - 1] ?? '',
          desert: rep.desert ?? 0,
          flooded: rep.flooded ?? 0,
          polluted: rep.polluted ?? 0,
          nearPlayer: this.tilesNearPlayer(rep.tiles ?? []),
        };
      }
    });
    this.safely('nuclear hazards', () => {
      for (const civ of this.civs) {
        if (!civ.alive || civ.isBarbarian) continue;
        for (const m of checkMeltdowns(this, civ, isInDisorder)) this.logFor(m, 'pollution', null, [civ.id]);
      }
      const wrep: { cooled?: number; tiles?: { x: number; y: number; before?: LandAssets }[] } = { tiles: [] };
      const winter = tickNuclearWinter(this, wrep);
      for (const t of wrep.tiles ?? []) if (t.before) this.noteLandChange(t.x, t.y, t.before, 'winter');
      if (winter) {
        this.logWorld(winter, 'pollution');
        this.pendingWorldEvent = { kind: 'winter', turn: this.logTurn(), text: winter, cooled: wrep.cooled ?? 0, nearPlayer: this.tilesNearPlayer(wrep.tiles ?? []) };
      }
    });

    this.safely('barbarian spawn', () => {
      this.lastBarbSpot = null;
      const barbMsg = spawnBarbarians(this);
      // BARB-SEA-RAID-FOG-LEAK (b176-13): a raid on another civ's city is news only under the
      // same fog rule as every log line: its owner known, or the landing spot in view.
      const target = barbMsg ? this.cities.find((c) => barbMsg.includes(` off ${c.name}!`) || barbMsg.includes(` near ${c.name}!`) || barbMsg.includes(` in ${c.name}!`)) : undefined;
      if (barbMsg) this.log(barbMsg, 'combat', this.lastBarbSpot ?? undefined, target ? [BARBARIAN_CIV_ID, target.civId] : [BARBARIAN_CIV_ID]); // "(x,y)" in the text pins the spot
    });

    this.safely('diplomacy', () => diplomacyTick(this));

    // AI
    for (const civ of this.civs) {
      if (civ.id === pid || !civ.alive || civ.isBarbarian) continue;
      this.safely(`AI ${civ.id} moves reset`, () => {
        for (const u of this.units.filter((x) => x.civId === civ.id)) this.resetUnitMoves(u, true);
      });
      this.safely(`AI ${civ.id}`, () => runAI(this, civ.id));
      this.safely(`AI ${civ.id} nukes`, () => aiNuclearStrike(this, civ.id));
      this.safely(`AI ${civ.id} hazards`, () => this.endOfTurnHazards(civ.id));
    }

    // Barbarians
    this.safely('barbarians', () => {
      for (const u of this.units.filter((x) => x.civId === BARBARIAN_CIV_ID)) {
        u.movesLeft = this.unitMoveAllowance(u);
      }
      runBarbarians(this);
    });

    // TURN-REARRANGE-STARVES-CITY: units have moved (AI stacks walk through our land, units
    // were built, cities grew): every city takes back the tiles a passing unit blocked and
    // leaves a layout that starves or cannot pay upkeep when the optimiser has a better one,
    // so the turn opens on the layout the next End Turn will process.
    this.safely('city layouts', () => {
      // AI cities re-plan every citizen on their own turn (ai.manageMood → arrangeCity).
      for (const city of this.cities) if (city.civId === pid || city.displaced?.length || this.hasBorrowLinks(city)) this.governCity(city);
      this.rebalanceSharedTiles(pid);
      this.logSharedTileMoves(pid, sharedBefore);
      // HASTINGS-SILENT-STARVE: fed when the turn was processed, starving now.
      for (const city of this.cities) {
        if (city.civId !== pid) continue;
        const was = this.foodAtTurnEnd.get(city.id);
        if (was === undefined || was < 0) continue;
        const civ = this.civs[pid];
        if (civ && calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities).food < 0) this.newlyStarving.add(city.id);
      }
    });

    // Sentries / field fortifications wake when an enemy comes within 2 tiles.
    this.safely('sentries', () => this.wakeSentriesNearEnemies(pid));

    // Reset player moves
    for (const u of this.units.filter((x) => x.civId === pid)) {
      this.safely('player moves reset', () => {
        // Space/Skip is per-turn only — re-ask for orders next turn
        if (u.orders === 'sleep') u.orders = 'none';
        this.resetUnitMoves(u, false);
      });
    }

    // Standing orders: Goto, Explore, Auto-work (hostiles in view interrupt them first).
    this.safely('order interrupts', () => this.interruptOrdersNearEnemies(pid));
    this.runStandingOrders(pid);
    // Era music follows techs from any source (huts, trades, theft), not just research.
    setMusicEra(this.musicEra());

    this.notePeaceTurn();
    this.turn++;
    this.year = this.advanceYear(this.year);
    this.safely('space race', () => this.tickSpaceRace());
    this.refreshVision();
    void countGlobalPollution;
    this.updateCivScores();
    this.evaluateVictory();
    this.checkTimeLimit();
    this.safely('prompts', () => this.checkGovernmentPrompt());

    const next = this.units.find((u) => u.civId === pid && this.unitNeedsOrders(u));
    this.selectedUnitId = next?.id ?? null;
  }

  /** Does this player unit still want orders this turn (not busy, has moves)? */
  unitNeedsOrders(u: Unit): boolean {
    return (
      u.movesLeft > 0 &&
      !u.fortified &&
      u.orders !== 'sleep' &&
      u.orders !== 'sentry' &&
      u.orders !== 'work' &&
      u.orders !== 'explore' &&
      u.orders !== 'auto' &&
      !u.activity &&
      !this.hasActiveGoto(u) &&
      u.embarkedOn === null
    );
  }

  /** Fresh moves for a new turn. Busy workers stay at 0 moves while their job runs. */
  resetUnitMoves(u: Unit, ai: boolean): void {
    void ai;
    const ut = this.getUnitType(u.typeId);
    u.movesLeft = u.activity ? 0 : this.unitMoveAllowance(u);
    if (ut.domain !== 'air') return;
    // Same rule for every civ (Civ II): only a base refuels; range left in the field carries over.
    if (u.embarkedOn !== null || this.airBaseAt(u, u.x, u.y)) {
      u.fuel = u.maxFuel;
      u.airTurns = 0;
    }
  }

  /** Per-civ taxes, maintenance, research, pollution and wonder upkeep for one turn. */
  processCivEconomy(civ: CivState): void {
    const govWas = civ.government;
    const anarch = tickAnarchy(civ, this.turn);
    // AI-GOV-OSCILLATION: restoring Senate/Commonwealth must not re-collapse in the same
    // tick off a stale disorderTurns clock (cities may still look "rioting ≥ N" from before
    // and during anarchy). Fresh streak after order returns; AI then gets a turn to fix mood.
    const restored = !!anarch && civ.government !== govWas;
    if (restored) {
      for (const c of this.cities) if (c.civId === civ.id) c.disorderTurns = 0;
    }
    if (anarch) {
      // GOV-TAKES-EFFECT: the line that says the new government took effect is tagged with the
      // player's civ so it joins the turn report (the app also puts it in the notification stack).
      // LOG-AUDIT (WARMING-EVENT-INVISIBLE): "Anarchy continues (N turns left)" is the
      // player's own news too; it used to reach only the status line.
      if (civ.id === this.config.playerCivId) this.log(`${CIVS[civ.id]!.name}: ${anarch}`, 'info', undefined, [civ.id]);
      else this.logQuiet(`${CIVS[civ.id]!.name}: ${anarch}`, 'info', null, [civ.id]);
    }
    // Government changed (or anarchy ended): keep rates inside the new cap.
    clampRatesToGovernment(civ);
    tickCeasefires(civ);

    // Same number every research ETA shows (SCIENCE-ADVISOR-ETA-MISMATCH).
    const beakers = this.researchBeakers(civ);
    let gold = 0;
    for (const city of this.cities.filter((c) => c.civId === civ.id)) {
      // Civil disorder: the city yields no taxes or science (Civ II).
      if (isInDisorder(city)) continue;
      const yld = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
      gold += Math.max(0, yld.gold);
    }
    civ.gold += gold;
    this.applyBuildingMaintenance(civ, gold);
    if (!restored) this.checkGovernmentCollapse(civ);
    // Goal set but nothing picked (e.g. goal chosen while idle): start its next step.
    if (!civ.researching && civ.researchGoal) advanceResearchGoal(civ);
    const done = advanceResearch(civ, this.researchBeakerParts(civ), this.researchCostFn(civ));
    if (done) {
      const name =
        done === 'future_tech' ? `Future Tech ${civ.futureTechs ?? 1}` : getTech(done)?.name ?? done.replace(/_/g, ' ');
      if (civ.id === this.config.playerCivId) this.log(`${CIVS[civ.id]!.name} discovered ${name}!`, 'tech', undefined, [civ.id]);
      else this.logQuiet(`${CIVS[civ.id]!.name} discovered ${name}!`, 'tech', null, [civ.id]);
      if (done === 'future_tech' && civ.id === this.config.playerCivId) {
        this.log(`+${FUTURE_TECH_SCORE} score.`, 'tech', undefined, [civ.id]);
      }
      if (civ.id === this.config.playerCivId) {
        sfxTech();
        setMusicEra(this.musicEra());
      }
      // Civ II: the first civilization to discover Philosophy gains a free advance.
      if (done === 'philosophy' && !this.philosophyClaimed) {
        this.philosophyClaimed = true;
        this.philosophyClaimedBy = civ.id;
        const got = this.grantFreeTech(civ);
        if (got) {
          const msg = `${CIVS[civ.id]!.name}: Philosophy's first discoverers gain ${got} for free!`;
          if (civ.id === this.config.playerCivId) this.log(msg, 'tech', undefined, [civ.id]);
          else this.logQuiet(msg, 'tech', null, [civ.id]);
        }
      } else if (done === 'philosophy' && civ.id === this.config.playerCivId) {
        const note = this.philosophyFirstNote(civ.id);
        if (note) this.log(note, 'tech', undefined, [civ.id]);
      }
      // Multi-step research goal: continue along the path without the picker.
      const goalStep = advanceResearchGoal(civ);
      if (goalStep && civ.id === this.config.playerCivId) {
        const goalName = getTech(civ.researchGoal ?? goalStep)?.name ?? goalStep;
        const stepName = getTech(goalStep)?.name ?? goalStep;
        // RESEARCH-GOAL-SELF-STUDY-LINE: the last step is the goal itself.
        this.log(
          stepName === goalName ? `Now researching ${goalName}, our goal.` : `Research continues toward ${goalName}: now studying ${stepName}.`,
          'tech', undefined, [civ.id]
        );
        this.playerJustDiscovered = null;
      } else if (civ.id === this.config.playerCivId) {
        // SP-07 / TECH-AUTOPICK-SEAFARING: Tiny Duel only — intentional autopick after discovery.
        // Non-tiny: leave researching null so the Science picker gates the human player.
        if (this.config.scenario === 'tiny' || this.config.scenario === 'arena') {
          ensureResearching(civ, { autoPick: true });
        } else {
          this.playerJustDiscovered = done;
        }
      }
    }
    for (const m of tickPollutionForCiv(
      this.cities,
      civ,
      this.map,
      this.rng,
      (c) => this.cityShieldsThisTurn.get(c.id) ?? 0,
      (c) => c.buildings.includes('factory') && hooverPowers(c, civ, this.map, this.cities)
    )) {
      this.log(m, 'pollution', null, civ.id === this.config.playerCivId ? undefined : [civ.id]);
    }
    this.applyWonderUpkeep(civ);
  }

  /**
   * Calendar (Civ II, MAP-17): years per turn on the `turns`-long calendar (default
   * 570: 20 → 10 → 5 → 2 → 1). See CALENDARS in difficulty.ts.
   */
  static yearStep(year: number, turns: number = DEFAULT_CALENDAR_TURNS): number {
    return calendarStep(year, turns);
  }

  /** Year after `year` (segment boundaries are hit exactly; there is no year 0). */
  static nextYear(year: number, turns: number = DEFAULT_CALENDAR_TURNS): number {
    const next = year + Game.yearStep(year, turns);
    const sched = CALENDARS[turns] ?? CALENDARS[DEFAULT_CALENDAR_TURNS]!;
    for (const [b] of sched) {
      if (year < b && next > b) return b === 0 ? 1 : b;
    }
    return next === 0 ? 1 : next;
  }

  /**
   * Game length for this game (MAP-18): Civ II's 570 (Chieftain) .. 420 (Deity) turns,
   * longer on bigger maps for the middle levels.
   */
  get calendarTurns(): number {
    const area = this.map ? this.map.width * this.map.height : 0;
    return gameLengthTurns(this.config.difficulty, area);
  }

  /** Next year for this game; once any spaceship is in flight the calendar runs 1 year/turn (MAP-19). */
  advanceYear(year: number): number {
    const flying = this.civs.some((c) => c.space?.launchedTurn != null && !c.space.lost);
    if (flying && year >= 1) return year + 1;
    // CHT-16: a scenario's fixed calendar (years per turn; there is no year 0).
    const step = yearStepOf(this.config);
    if (step) return year < 0 && year + step >= 0 ? Math.max(1, year + step) : year + step;
    return Game.nextYear(year, this.calendarTurns);
  }

  /** Last playable year: the game ends here with a score victory (Civ II 2020 AD). */
  static readonly END_YEAR = 2020;
  /** Hard turn cap in case the calendar is ever altered (longest calendar is 570 turns). */
  static readonly MAX_TURNS = 600;

  /** Time limit reached: highest score wins (Civ II retirement). */
  checkTimeLimit(): void {
    if (this.victory) return;
    // CHT-16: scenario end year / turn limit, or no time limit at all.
    if (!timeLimitOn(this.config)) return;
    if (this.year < endYearOf(this.config) && this.turn < maxTurnsOf(this.config)) return;
    this.updateCivScores();
    const v = scoreVictory(this.civs, this.cities, this.year, this.scoreContext());
    if (!v) return;
    this.victory = v;
    this.finalScore();
    this.sampleScoreHistory(true);
    const defeat = isPlayerDefeat(v, this.config.playerCivId);
    this.screen = defeat ? 'defeat' : 'victory';
    this.log(v.message, 'victory');
    if (defeat) stingerDefeat();
    else stingerVictory();
  }

  /**
   * Civ II healing, all civs, at the start of end-turn. Units that rested (did not
   * move) recover 10% in the field, 25% in a fortress; units in an own city recover
   * a third, or fully with Barracks (land) / Port Facility (sea) / Airport (air).
   */
  healUnits(): void {
    for (const u of this.units) {
      if (u.hp >= u.maxHp) continue;
      const ut = this.getUnitType(u.typeId);
      if (u.embarkedOn !== null) {
        // Civ II: aircraft on a carrier deck are repaired like in a city (a third a turn).
        if (ut.domain === 'air') u.hp = Math.min(u.maxHp, u.hp + Math.max(1, Math.ceil(u.maxHp / 3)));
        continue;
      }
      const city = this.cityAt(u.x, u.y);
      // Own or allied city (Civ II: allies repair each other's units).
      const ownCity = city && this.alliedWith(u.civId, city.civId) ? city : undefined;
      let rate = 0;
      if (ownCity) {
        const full =
          (ut.domain === 'land' && ownCity.buildings.includes('barracks')) ||
          (ut.domain === 'sea' && ownCity.buildings.includes('port')) ||
          (ut.domain === 'air' && ownCity.buildings.includes('airport'));
        rate = full ? 1 : 1 / 3;
      } else if (ut.domain !== 'air') {
        const rested =
          u.fortified || u.orders === 'sentry' || u.movesLeft + 1e-6 >= this.unitMoveAllowance(u);
        if (rested) rate = tileAt(this.map, u.x, u.y)?.improvement === 'fortress' ? 0.25 : 0.1;
      }
      if (rate <= 0) continue;
      u.hp = Math.min(u.maxHp, u.hp + Math.max(1, Math.ceil(u.maxHp * rate)));
    }
    // Helicopters wear down away from a city (Civ II).
    for (const u of [...this.units]) {
      const drain = this.getUnitType(u.typeId).hpDrain ?? 0;
      if (!drain || this.cityAt(u.x, u.y)?.civId === u.civId || this.carrierAt(u.civId, u.x, u.y)) continue;
      u.hp -= drain;
      if (u.hp <= 0) {
        if (u.civId === this.config.playerCivId) this.log(`${this.getUnitType(u.typeId).name} ${wasWere(this.getUnitType(u.typeId).name)} lost to wear.`, 'combat', u);
        this.removeUnit(u, 'wear');
        if (this.selectedUnitId === u.id) this.selectedUnitId = null;
      }
    }
  }

  /**
   * Civ II: Commonwealth falls into anarchy after 2 turns of civil disorder in any city;
   * the Senate after 3. Other governments only lose the city's output.
   */
  checkGovernmentCollapse(civ: CivState): void {
    if (civ.anarchyTurns > 0) return;
    const gov = getGovernment(civ.government);
    if (!gov.collapsesOnDisorder) return;
    const limit = gov.collapseTurns ?? 2;
    const rioting = this.cities.find((c) => c.civId === civ.id && (c.disorderTurns ?? 0) >= limit);
    if (!rioting) return;
    const was = civ.government;
    civ.anarchyTurns = 2;
    civ.pendingGovernment = was;
    civ.government = 'autocracy';
    for (const c of this.cities) if (c.civId === civ.id) c.celebrating = false;
    const msg = `Riots in ${rioting.name} topple ${/^the /i.test(gov.name) ? gov.name.replace(/^the /i, 'the ') : `the ${gov.name}`}! The ${CIVS[civ.id]!.name} fall into anarchy.`;
    if (civ.id === this.config.playerCivId) this.log(msg, 'city', rioting);
    else this.logQuiet(msg, 'info', rioting);
  }

  /**
   * Rapture growth (Senate / Commonwealth "We Love the King Day"): will this city grow +1
   * at the end of the turn, and if not, why. null when the government has no rapture
   * growth or the city is not celebrating. `foodGain` defaults to the city's current net
   * food (the city screen); processCity passes its own. Rules (Civ II): size 3+, in order,
   * net food +1 or more, room to grow (Aqueduct / Sewer) — and, so the growth cannot starve
   * the city right back, the city must still have a food surplus of 0+ with the new citizen
   * placed (FOOD-WLTKD-WORDING / CELEBRATE-AND-STARVE).
   */
  raptureOutlook(
    city: City,
    foodGain?: number,
    disorder?: boolean,
    opts: { ifCelebrating?: boolean } = {}
  ): { grows: boolean; reason: 'grows' | 'disorder' | 'small' | 'capped' | 'no-surplus' | 'would-starve'; grownFood?: number } | null {
    const civ = this.civs[city.civId];
    // `ifCelebrating`: what a celebration would do (the city screen's celebration hint).
    if (!civ || (!city.celebrating && !opts.ifCelebrating) || civ.anarchyTurns > 0) return null;
    const gov = activeGovernment(civ);
    if (!gov.raptureGrow) return null;
    if (disorder ?? isInDisorder(city)) return { grows: false, reason: 'disorder' };
    if (city.size < 3) return { grows: false, reason: 'small' };
    if (!canGrow(city)) return { grows: false, reason: 'capped' };
    const gain = foodGain ?? calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities).food;
    if (gain < 1) return { grows: false, reason: 'no-surplus' };
    const grownFood = this.foodAfterOneMoreCitizen(city);
    if (grownFood < 0) return { grows: false, reason: 'would-starve', grownFood };
    return { grows: true, reason: 'grows', grownFood };
  }

  /** Net food per turn if the city gained one citizen now (placed as growth would place it). */
  foodAfterOneMoreCitizen(city: City): number {
    const civ = this.civs[city.civId];
    if (!civ) return 0;
    const trial: City = {
      ...city,
      size: city.size + 1,
      worked: (Array.isArray(city.worked) ? city.worked : []).map((o) => ({ dx: o.dx, dy: o.dy })),
      specialists: { ...{ entertainer: 0, taxman: 0, scientist: 0 }, ...(city.specialists ?? {}) },
    };
    try {
      arrangeOnGrowth(trial, this.map);
      return calcCityYield(trial, this.map, civ, this.capitalDistance(city), this.cities).food;
    } catch {
      return 0;
    }
  }

  processCity(city: City): void {
    const civ = this.civs[city.civId];
    if (!civ || !civ.alive || civ.isBarbarian) return;
    // INLAND-CITY-HAS-PORT-FACILITY (main): drop illegal completed coastal buildings
    this.scrubIllegalBuildings(city);
    this.pruneProductionQueue(city);
    const gov = activeGovernment(civ);
    let yld = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
    // TURN-REARRANGE-STARVES-CITY: take back tiles a passing unit blocked, and never process
    // a starving (or upkeep-short) layout when the optimiser has a fed one.
    if ((yld.food < 0 || yld.shields < 0 || city.displaced?.length || city.borrowed?.length) && this.governCity(city, city.displaced?.length || city.borrowed?.length ? undefined : yld)) {
      yld = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
    }
    if (city.civId === this.config.playerCivId) this.foodAtTurnEnd.set(city.id, yld.food);
    if (yld.food < 0) city.starvedTurn = this.turn;
    // Industrial pollution reads this turn's shield output (processCivEconomy runs after).
    this.cityShieldsThisTurn.set(city.id, yld.shields);

    // Snapshot before the mood refresh — updateHappiness clears disorderTurns when content.
    const wasDisordered = (city.disorderTurns ?? 0) > 0;
    const wasCelebrating = !!city.celebrating;
    // Mood before yields so disorder / celebration affect this turn
    this.refreshCityMood(city, yld);
    // Civ II: celebrations start and end with a notice (silently cancelled by anarchy).
    if (city.celebrating !== wasCelebrating && civ.anarchyTurns <= 0) {
      const title = celebrationName(civ);
      const msg = city.celebrating ? `${title} celebrated in ${city.name}!` : `${title} canceled in ${city.name}.`;
      if (city.civId === this.config.playerCivId) this.log(msg, 'city', city);
      else this.logQuiet(msg, 'city', city);
    }
    // The celebration changes tile yields (trade bonus / tile penalty) this turn.
    if (city.celebrating !== wasCelebrating) yld = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);

    const disorder = isInDisorder(city);
    if (disorder) {
      city.disorderTurns = (city.disorderTurns ?? 0) + 1;
      if (city.disorderTurns === 1) {
        // AI-DISORDER-HIJACKS-STATUS: like the celebration notices, only our own cities speak
        // on the status line; a foreign city's riot is a quiet log line without its causes.
        if (city.civId === this.config.playerCivId) {
          const why = this.disorderReason(city);
          this.log(`${city.name} is in civil disorder!${why ? ` (${why})` : ''}`, 'city', city);
        } else this.logQuiet(`${city.name} is in civil disorder!`, 'city', city);
      }
    } else {
      if (wasDisordered) {
        if (city.civId === this.config.playerCivId) this.log(`${city.name} restored order.`, 'city', city);
        else this.logQuiet(`${city.name} restored order.`, 'city', city);
      }
      city.disorderTurns = 0;
    }

    // Unit support: shield shortfall disbands the least valuable units first
    // (UPKEEP-DISBANDS-NEW-UNIT: obsolete, cheapest, weakest, oldest; see upkeepDisbandOrder).
    // LAST-DEFENDER-NO-WARNING: the same plan the foresight and the city screen show.
    if (yld.shields < 0) {
      const plan = this.cityUpkeepPlan(city, { yld });
      for (const u of plan.disband) this.disbandForSupport(u, city, 'shields', u === plan.undefended);
      yld = calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities);
    }

    let foodGain = yld.food;
    // CITY-CIVIL-DISORDER-POP-LOSS: disorder freezes production only — no food penalty / pop loss

    // Starvation: first disband a food-eating Settler/Engineers (settler flag), then shrink.
    if (city.food + foodGain < 0) {
      const settler = this.supportedUnits(city).find((u) => this.getUnitType(u.typeId).settler);
      if (settler) {
        this.disbandForSupport(settler, city, 'food');
        foodGain += gov.settlerFood;
      }
    }

    city.food += foodGain;
    const needed = foodNeeded(city);
    // CELEBRATE-AND-STARVE: rapture only when the newcomer can be fed (raptureOutlook), so a
    // city never grows by rapture and then starves back on the same food accounting.
    const rapture = this.raptureOutlook(city, foodGain, disorder)?.grows === true;
    if (rapture) {
      // Rapture growth: celebrating Senate/Commonwealth cities grow each turn.
      city.food = Math.min(city.food, needed);
      city.size += 1;
      this.withNeighbourHolds(city, city, () => arrangeOnGrowth(city, this.map!));
      this.log(`${city.name} celebrates and grows to size ${city.size} (rapture).`, 'city', city);
      if (city.civId === this.config.playerCivId) this.grewTo.set(city.id, city.size);
      if (city.civId === this.config.playerCivId) sfxCityGrowth();
    } else if (city.food >= needed) {
      if (canGrow(city)) {
        city.food = city.food - needed + foodKeptOnGrowth(city, needed);
        city.size += 1;
        city.food = Math.min(city.food, foodNeeded(city) - 1);
        this.withNeighbourHolds(city, city, () => arrangeOnGrowth(city, this.map!));
        this.log(`${city.name} grew to size ${city.size}.`, 'city', city);
        if (city.civId === this.config.playerCivId) this.grewTo.set(city.id, city.size);
        if (city.civId === this.config.playerCivId) sfxCityGrowth();
      } else {
        city.food = needed - 1;
        // Civ II: warn once that growth is capped (Aqueduct at 8, Sewer at 16).
        const need = growthBlocker(city);
        if (need && city.capWarnedSize !== city.size) {
          city.capWarnedSize = city.size;
          const bName = need === 'aqueduct' ? 'an Aqueduct' : 'a Sewer System';
          const msg = `${city.name} needs ${bName} to grow beyond size ${city.size}.`;
          if (city.civId === this.config.playerCivId) this.log(msg, 'city', city);
          else this.logQuiet(msg, 'city', city);
        }
      }
    } else if (city.food < 0) {
      city.food = 0;
      if (city.size > 1) {
        city.size -= 1;
        onCityShrinkAssign(city, this.map);
        this.refreshCityMood(city);
        // MISSING-STARVE-LINE (b218): the shrink line carries the starvation it ends (the
        // report's standing ⚠ line is throttled), and says whether the smaller city is fed.
        let after = '';
        try {
          const civ = this.civs[city.civId];
          const net = civ ? calcCityYield(city, this.map, civ, this.capitalDistance(city), this.cities).food : 0;
          after = net < 0 ? `; still short ${-net} food/turn` : '; now fed';
        } catch {
          /* belt */
        }
        this.log(`${city.name} starved to size ${city.size} (it was short ${-foodGain} food/turn${after}).`, 'city', city);
      }
    }

    // Civ II has no city defection from prolonged disorder (Epoch's 6-turn revolt was
    // removed); sustained disorder instead topples the Senate / Commonwealth
    // (checkGovernmentCollapse) and invites spies to incite.

    if (city.production) {
      if (this.scrubIllegalProduction(city)) {
        return;
      }
      const shields = this.cityNetShields(city, yld, city.production, disorder);
      // Coinage: this turn's shields become gold; stored shields wait untouched.
      if (BUILDINGS.find((b) => b.id === city.production)?.coinage) {
        civ.gold += shields;
        return;
      }
      // Civ II switch penalty (AI assigns production directly; settle it here).
      this.reconcileProductionSwitch(city);
      city.shields += shields;
      city.shieldCat = prodCategory(city.production);
      city.preSwitchShields = null;
      const cost = this.prodCost(city.production);
      if (city.shields >= cost) {
        const pt = UNIT_TYPES.find((u) => u.id === city.production);
        const popCost = pt?.popCost ?? 0;
        if (popCost > 0 && city.size <= popCost) {
          // Civ II: a size-1 city cannot finish Settlers — hold the shields until it grows.
          city.shields = cost;
          // SIZE2-NOTICE-SPAM: said once per hold (with what to do), not every turn.
          if (city.civId === this.config.playerCivId && city.disorderTurns === 0 && city.popHoldNoted !== city.production) {
            city.popHoldNoted = city.production!;
            const left = Math.max(0, foodNeeded(city) - city.food);
            const grows = foodGain > 0 ? Math.max(1, Math.ceil(left / foodGain)) : null;
            const how = grows !== null
              ? `it grows in ${plural(grows, 'turn')}; switch production meanwhile to use the shields`
              : 'it is not growing: work more food tiles or switch production';
            this.log(`${city.name} must grow to size ${popCost + 1} before completing ${pt!.name} — ${how}.`, 'city', city);
          }
        } else {
          delete city.popHoldNoted;
          // Overflow carries into the next item (Civ II).
          city.shields -= cost;
          this.completeProduction(city);
          // Freshly started item: free to choose, no buying until next turn.
          city.shieldCat = null;
          city.completedTurn = this.turn + 1;
        }
      } else if (city.popHoldNoted) delete city.popHoldNoted;
    }
  }

  /**
   * City flips from prolonged disorder (no garrison) or spy incite.
   * FALSE-REVOLT-OWNERSHIP-TRANSFER: returns true only after ownership changes;
   * the "revolted and joined" ticker is emitted only then (never on refuse).
   */
  revoltCity(city: City, newCivId: number, opts?: { incite?: boolean; keepBuildings?: boolean }): boolean {
    const oldCiv = Number(city.civId);
    const dest = Number(newCivId);
    if (dest === oldCiv) return false;
    // Safety net: never let a barb revolt wipe a playable civ's last foothold
    // (false conquest without player contact). Callers should already skip this.
    if (dest === BARBARIAN_CIV_ID && oldCiv !== BARBARIAN_CIV_ID) {
      const hasOtherCity = this.cities.some(
        (c) => Number(c.civId) === oldCiv && c.id !== city.id
      );
      const hasSettler = this.units.some(
        (u) => Number(u.civId) === oldCiv && u.typeId === 'settler'
      );
      if (!hasOtherCity && !hasSettler) return false;
      // CONTENT-CITY-REVOLT-TO-BARBARIANS: barb enclaves only from true civil disorder.
      // Spy incite uses non-barb targets; combat capture uses captureCity.
      if (!isInDisorder(city)) return false;
    }
    if (opts?.incite) {
      // Civ II incite: the garrison and every unit the city supports join the rebels.
      for (const u of this.units) {
        if (u.civId !== oldCiv) continue;
        const inside = u.x === city.x && u.y === city.y;
        if (!inside && u.homeCityId !== city.id) continue;
        u.civId = dest;
        u.homeCityId = inside || u.homeCityId === city.id ? city.id : null;
        u.orders = 'none';
        u.gotoPath = null;
        u.fortified = inside;
      }
    } else {
      this.disbandHomedUnits(city, oldCiv);
    }
    // Subversion (treaty partner) keeps the improvements; an incite razes some.
    if (!opts?.keepBuildings) this.applyCaptureBuildingRules(city);
    else city.buildings = city.buildings.filter((b) => b !== 'palace');
    city.civId = dest;
    // Belt-and-suspenders: never announce a join if ownership did not stick.
    if (Number(city.civId) !== dest) return false;
    if (oldCiv === this.config.playerCivId || dest === this.config.playerCivId) this.noteCitySeen(city);
    city.production = 'warrior';
    city.shields = 0;
    dropRoutesTo(city, this.cities);
    city.disorderTurns = 0;
    city.happy = 0;
    city.unhappy = 0;
    city.content = city.size;
    city.celebrating = false;
    const toName =
      dest === BARBARIAN_CIV_ID ? 'Barbarians' : CIVS[dest]?.name ?? 'rebels';
    const revoltMsg = `${city.name} revolted and joined ${toName}!`;
    if (oldCiv === this.config.playerCivId) {
      this.notePlayerCityLoss(revoltMsg, 'city', city);
    } else {
      this.log(revoltMsg, 'city', city);
    }
    this.ensurePalace(oldCiv, false);
    this.ensurePalace(dest, false);
    if (
      !this.cities.some((c) => Number(c.civId) === oldCiv) &&
      !this.units.some((u) => Number(u.civId) === oldCiv && u.typeId === 'settler')
    ) {
      if (oldCiv !== BARBARIAN_CIV_ID) {
        this.civs[oldCiv]!.alive = false;
        this.units = this.units.filter((u) => Number(u.civId) !== oldCiv);
        this.log(`${CIVS[oldCiv]!.name} eliminated!`, 'victory');
        this.addMilestone('fall', `The ${CIVS[oldCiv]!.name} were eliminated`, [oldCiv]);
      }
    }
    this.evaluateVictory();
    return true;
  }

  prodCost(id: string): number {
    const u = UNIT_TYPES.find((x) => x.id === id);
    if (u) return u.cost;
    const b = BUILDINGS.find((x) => x.id === id);
    return b?.cost ?? 40;
  }

  /**
   * Finish current city production (unit/building/wonder).
   * CITY-PROD-AUTOQUEUE: always leaves production Idle — player chooses next;
   * AI re-picks in manageCities each turn. Leftover shields are preserved
   * (caller subtracts cost first on natural completes; rush zeros shields).
   * CITY-PROD-IDLE-NO-PROMPT: enqueue player cities for the production picker UI.
   */
  completeProduction(city: City, _opts?: { queueNext?: boolean }): void {
    hydrateCity(city);
    const id = city.production!;
    const finishedName =
      UNIT_TYPES.find((x) => x.id === id)?.name ??
      BUILDINGS.find((x) => x.id === id)?.name ??
      id;
    // TECH-GATE: refuse to finish projects the owning civ has not unlocked.
    const owner = this.civs[city.civId];
    if (!owner || !canProduce(owner, id)) {
      this.log(
        `${city.name} cannot complete ${finishedName} — required technology unknown.`,
        'city',
        city
      );
      city.production = null;
      this.notePlayerProductionIdle(city, id, finishedName);
      return;
    }
    // INLAND-CITY-PORT-FACILITY / naval: refuse coastal projects inland (belt if scrub missed).
    if (productionRequiresCoast(id) && !isCoastal(this.map, city.x, city.y)) {
      const isBuilding = BUILDINGS.some((b) => b.id === id);
      this.log(
        isBuilding
          ? `${city.name} cannot build ${finishedName} (not coastal).`
          : `${city.name} cannot launch ships (not coastal).`,
        'city',
        city
      );
      city.production = null;
      this.notePlayerProductionIdle(city, id, finishedName);
      return;
    }
    const ut = UNIT_TYPES.find((x) => x.id === id);
    if (ut) {
      // Sea units gated above via productionRequiresCoast
      if (ut.domain === 'air' && !city.buildings.includes('airport') && ut.id !== 'fighter') {
        // allow fighter without airport but prefer airport
      }
      const popCost = ut.popCost ?? 0;
      if (popCost > 0) {
        if (city.size <= popCost) {
          // Rush-bought / forced completion in a size-1 city: keep the project waiting.
          city.shields = this.prodCost(id);
          this.log(`${city.name} must grow before completing ${ut.name}.`, 'city', city);
          return;
        }
        city.size -= popCost;
        city.food = Math.min(city.food, foodNeeded(city) - 1);
        onCityShrinkAssign(city, this.map);
      }
      const mine = city.civId === this.config.playerCivId;
      const upBefore = mine ? Math.max(0, this.cityYield(city).upkeepShields ?? 0) : 0;
      this.spawnUnit(city.civId, id, city.x, city.y);
      // EXPLAIN-SHIELD-DROP (b176-9, Eridu 2 → 1 at T140): a new unit past the government's
      // free support costs a shield a turn; the build line says so, so the drop has a cause.
      const upAfter = mine ? Math.max(0, this.cityYield(city).upkeepShields ?? 0) : 0;
      const upNote = upAfter > upBefore ? ` Unit upkeep now ${upAfter} shield${upAfter === 1 ? '' : 's'}/turn (+${upAfter - upBefore}).` : '';
      // SETTLER-POP-COST-SIZE1 / REPORT-ORDER-GROW-BUILD: a unit that costs population says
      // so, so "grew to size 2" then "built Settlers (size 2 → 1)" reads as one story.
      this.log(
        (popCost > 0 ? `${city.name} built ${ut.name} (size ${city.size + popCost} → ${city.size}).` : `${city.name} built ${ut.name}.`) + upNote,
        'city',
        city
      );
      if (city.civId === this.config.playerCivId) sfxUnitBuilt();
    } else {
      const b = BUILDINGS.find((x) => x.id === id);
      if (b?.spacePart) {
        this.addSpacePart(city, b.spacePart, b.name);
      } else if (b && !city.buildings.includes(id)) {
        // Wonders unique
        if (b.wonder && this.cities.some((c) => c.buildings.includes(id))) {
          this.log(`${b.name} already exists elsewhere.`, 'city', city);
        } else {
          city.buildings.push(id);
          if (id === 'palace') this.movePalace(city);
          if (b.wonder) {
            this.onWonderCompleted(city, id);
            stingerWonder();
          } else {
            this.log(`${city.name} built ${b.name}.`, 'city', city);
            if (city.civId === this.config.playerCivId) sfxBuildingComplete();
          }
        }
      }
    }
    city.production = null;
    // QUEUE-DUPLICATE-IMPROVEMENT: the finished improvement (and any copy) leaves the queue.
    this.pruneProductionQueue(city);
    if (this.startQueuedProduction(city, finishedName)) return;
    city.lastBuilt = ut ? id : null;
    this.notePlayerProductionIdle(city, id, finishedName);
  }

  /** Civ II: building a Palace moves the capital — the old Palace is removed. */
  movePalace(city: City): void {
    for (const c of this.cities) {
      if (c.id === city.id || c.civId !== city.civId || !c.buildings.includes('palace')) continue;
      c.buildings = c.buildings.filter((b) => b !== 'palace');
    }
    const msg = `${city.name} is now the capital of the ${CIVS[city.civId]?.name ?? 'realm'}.`;
    if (city.civId === this.config.playerCivId) this.log(msg, 'city', city);
    else this.logQuiet(msg, 'city', city);
  }

  /** Max items waiting in a city's build queue (after current production). */
  static readonly QUEUE_MAX = 5;

  /**
   * Pop the city's build queue into production, skipping entries it can no longer
   * build (wonder taken, already built, tech/coast gates). Returns true if started.
   */
  startQueuedProduction(city: City, finishedName?: string): boolean {
    const q = Array.isArray(city.queue) ? city.queue : [];
    while (q.length) {
      const next = q.shift()!;
      const b = BUILDINGS.find((x) => x.id === next);
      if (b && !b.spacePart && city.buildings.includes(next)) continue;
      if (!this.cityCanProduce(city, next)) {
        // QUEUE-ADD-DROPPED (b229): a queued item the city can no longer build used to vanish
        // without a word (QA: "the queued Settler was dropped"); the city now says what it
        // skipped and why.
        if (city.civId === this.config.playerCivId) {
          const nm = UNIT_TYPES.find((u) => u.id === next)?.name ?? b?.name ?? next;
          const why = this.productionLockReason(city, next);
          this.log(`${city.name} skipped ${nm} from the queue${why ? `: ${why.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())}` : ''}.`, 'city', city);
        }
        continue;
      }
      city.production = next;
      city.queue = q;
      // QUEUE-DUPLICATE-IMPROVEMENT: the promoted improvement leaves no copy behind.
      this.pruneProductionQueue(city);
      if (city.civId === this.config.playerCivId) {
        const name = UNIT_TYPES.find((u) => u.id === next)?.name ?? b?.name ?? next;
        this.log(`${city.name}${finishedName ? ` finished ${finishedName} and` : ''} started ${name} from the queue.`, 'city', city);
        this.clearPlayerProductionIdle(city.id);
      }
      return true;
    }
    city.queue = q;
    return false;
  }

  /**
   * QUEUE-DUPLICATE-IMPROVEMENT: why an improvement or wonder cannot join this city's queue
   * (already built here, being built now, or already queued). Units (and spaceship parts)
   * may be queued any number of times: null.
   */
  queueBlockReason(city: City, prodId: string): string | null {
    const b = BUILDINGS.find((x) => x.id === prodId);
    if (!b || b.spacePart) return null;
    if (city.buildings.includes(prodId)) return `${b.name} is already built here.`;
    if (city.production === prodId) return `${b.name} is already being built.`;
    if (Array.isArray(city.queue) && city.queue.includes(prodId)) return `${b.name} is already in the queue.`;
    return null;
  }

  /**
   * QUEUE-DUPLICATE-IMPROVEMENT: drop queued improvements / wonders that are the current
   * build, appear twice, are already built here, or (wonders) stand anywhere in the world.
   * Units and spaceship parts are kept. Called whenever production or buildings change
   * (switch, promotion from the queue, completion, purchase, wonder built) and on load.
   * Returns the removed ids.
   */
  pruneProductionQueue(city: City): string[] {
    if (!Array.isArray(city.queue) || !city.queue.length) return [];
    const seen = new Set<string>();
    const removed: string[] = [];
    const kept = city.queue.filter((id) => {
      const b = BUILDINGS.find((x) => x.id === id);
      if (!b || b.spacePart) return true;
      const drop =
        id === city.production ||
        seen.has(id) ||
        city.buildings.includes(id) ||
        (b.wonder && this.cities.some((c) => c.buildings.includes(id)));
      seen.add(id);
      if (drop) removed.push(id);
      return !drop;
    });
    if (removed.length) city.queue = kept;
    return removed;
  }

  /**
   * LOCKED-ITEM-PLUS-MISLEADING: why this city cannot build `prodId` at all, short and specific
   * in the queueBlockReason style ("Needs Factory.", "Needs coast.", "Needs The Corporation.").
   * Null when it can be built (same gates as cityCanProduce).
   */
  productionLockReason(city: City, prodId: string): string | null {
    const ut = UNIT_TYPES.find((u) => u.id === prodId);
    const b = ut ? undefined : BUILDINGS.find((x) => x.id === prodId);
    if (!ut && !b) return 'Cannot be built here.';
    const owner = this.civs[city.civId];
    if (!owner || !canProduce(owner, prodId)) {
      const req = ut?.requires ?? b?.requires;
      return req ? `Needs ${getTech(req)?.name ?? req.replace(/_/g, ' ')}.` : 'Cannot be built here.';
    }
    if (productionRequiresCoast(prodId) && !isCoastal(this.map, city.x, city.y)) return 'Needs coast.';
    if (b?.needs && !city.buildings.includes(b.needs)) return `Needs ${BUILDINGS.find((x) => x.id === b.needs)?.name ?? b.needs}.`;
    if (b?.plant && PLANT_IDS.some((id) => id !== b.id && city.buildings.includes(id))) return 'Already has a power plant.';
    return this.worldProductionBlock(city, prodId);
  }

  /**
   * Why the + (queue) for `prodId` is refused here, or null: a lock (productionLockReason)
   * first, then (when something is being built) a duplicate improvement (queueBlockReason).
   */
  queueRefusal(city: City, prodId: string): string | null {
    return this.productionLockReason(city, prodId) ?? (city.production ? this.queueBlockReason(city, prodId) : null);
  }

  /** Append to a player city's build queue (max QUEUE_MAX). Returns a status message. */
  enqueueProduction(cityId: number, prodId: string): string {
    const city = this.cities.find((c) => c.id === cityId);
    if (!city || city.civId !== this.config.playerCivId) return 'Cannot queue there.';
    const q = Array.isArray(city.queue) ? city.queue : (city.queue = []);
    const b = BUILDINGS.find((x) => x.id === prodId);
    const lock = this.productionLockReason(city, prodId);
    if (lock) return lock;
    const dup = this.queueBlockReason(city, prodId);
    if (dup) return dup;
    if (!this.cityCanProduce(city, prodId)) return 'That cannot be built here.';
    if (!city.production) {
      this.setProduction(city.id, prodId);
      return `${city.name} producing ${UNIT_TYPES.find((u) => u.id === prodId)?.name ?? b?.name ?? prodId}.`;
    }
    if (q.length >= Game.QUEUE_MAX) return `Queue full (${Game.QUEUE_MAX} items).`;
    q.push(prodId);
    return `Queued ${UNIT_TYPES.find((u) => u.id === prodId)?.name ?? b?.name ?? prodId}.`;
  }

  // ---------------------------------------------------------------------------
  // Wonders
  // ---------------------------------------------------------------------------

  /** Broadcast a finished wonder, apply one-shot effects, and bump rival builders. */
  onWonderCompleted(city: City, id: string): void {
    const b = BUILDINGS.find((x) => x.id === id)!;
    const civName = CIVS[city.civId]?.name ?? 'Someone';
    this.log(`The ${civName} completed ${b.name} in ${city.name}.`, 'city', city, undefined, { tag: 'world' });
    this.addMilestone('wonder', `The ${civName} completed ${b.name} in ${city.name}`, [city.civId]);
    const civ = this.civs[city.civId]!;
    if (id === 'darwin') {
      for (let i = 0; i < 2; i++) {
        const got = this.grantFreeTech(civ);
        if (got) this.log(`${b.name}: the ${civName} learned ${got}.`, 'tech', city);
      }
    }
    if (id === 'eiffel') {
      // Civ II Eiffel Tower: past misdeeds are forgiven (DIP-20: back to Spotless).
      const d = ensureDiplo(this);
      d.reputation[civ.id] = Math.max(d.reputation[civ.id] ?? 0, 90);
    }
    if (id === 'apollo') {
      this.log('The Epoch Spire opens the space race: any civ with Space Flight may now build spaceship parts.', 'victory');
    }
    if (id === 'apollo') {
      for (const c of this.civs) if (c.alive && !c.isBarbarian) this.applyWonderUpkeep(c);
    } else if (id === 'marco_polo' || id === 'united_nations' || id === 'great_library') this.applyWonderUpkeep(civ);
    // QUEUE-DUPLICATE-IMPROVEMENT: the wonder leaves every city's queue.
    for (const c of this.cities) this.pruneProductionQueue(c);
    // Other cities racing for the same wonder must switch (see loseWonderRace).
    for (const other of this.cities) {
      if (other.id === city.id || other.production !== id) continue;
      this.loseWonderRace(other, city, id);
    }
  }

  /**
   * `loser` was building wonder `id`, which `winner` just completed. Civ II: the
   * shields stay; switching to another wonder is free (a rival won). If the winner is
   * one of our own cities, the shields also move free to any improvement.
   */
  loseWonderRace(loser: City, winner: City, id: string): void {
    const b = BUILDINGS.find((x) => x.id === id);
    const name = b?.name ?? id;
    const own = loser.civId === winner.civId;
    loser.production = null;
    loser.preSwitchShields = null;
    loser.shieldCat = loser.shields > 0 ? 'wonder' : null;
    loser.freeBuildingSwitch = own && loser.shields > 0 ? true : undefined;
    if (loser.civId !== this.config.playerCivId) return;
    const by = own ? 'your own city' : `the ${CIVS[winner.civId]?.name ?? 'rivals'}`;
    const carry =
      loser.shields <= 0
        ? ''
        : own
          ? ` Its ${plural(loser.shields, 'shield')} ${loser.shields === 1 ? 'carries' : 'carry'} over free to another wonder or improvement.`
          : ` Its ${plural(loser.shields, 'shield')} ${loser.shields === 1 ? 'carries' : 'carry'} over free to another wonder (half if switched to anything else).`;
    const msg = `${name} completed by ${by} in ${winner.name}; ${loser.name} must choose new production.${carry}`;
    this.log(msg, 'city', loser);
    if (!this.startQueuedProduction(loser)) this.notePlayerProductionIdle(loser, 'idle', name, msg);
  }

  /**
   * The civ's cities currently building wonder `wonderId` (optionally excluding one
   * city) — the UI warns "also being built in Rome" before a duplicate is started.
   */
  wonderBuilders(civId: number, wonderId: string, exceptCityId?: number): City[] {
    return this.cities.filter((c) => c.civId === civId && c.production === wonderId && c.id !== exceptCityId);
  }

  /** Why `aiCivId` feels the way it does about `otherCivId` (default: the player). */
  attitudeBreakdown(aiCivId: number, otherCivId: number = this.config.playerCivId) {
    return attitudeBreakdown(this, aiCivId, otherCivId);
  }

  /** Learn one advance for free (current research first, else the cheapest available). */
  grantFreeTech(civ: CivState): string | null {
    const avail = availableTechs(civ);
    const cur = civ.researching && !civ.techs.includes(civ.researching) ? TECHS.find((t) => t.id === civ.researching) : undefined;
    const pick = cur ?? [...avail].sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))[0];
    if (!pick) return null;
    this.gainTech(civ, pick.id, 'free');
    return pick.name;
  }

  /**
   * The one path for every advance a civ gains other than finishing its own research:
   * bought, traded, gifted, surrendered, seized with a city, stolen by a Diplomat, village
   * scrolls, Philosophy / Darwin / Archive free advances.
   *
   * Current research is only touched when the gained advance IS the current research: the
   * beakers already spent stay for the next pick (as after a discovery), a research goal
   * moves on to its next step, and otherwise the slot empties and the player is asked to
   * choose (playerJustDiscovered, as a normal discovery). Any other research is kept.
   * The player's gains are queued on `playerTechGains` for the UI (discovery card or
   * toast, and the turn report). Returns false when the civ already knew it.
   */
  gainTech(civ: CivState, id: string, via: TechGainVia, fromCivId?: number): boolean {
    if (!id || civ.techs.includes(id) || !TECHS.some((t) => t.id === id)) return false;
    const player = civ.id === this.config.playerCivId;
    const wasResearching = civ.researching === id;
    if (player) techViaOf(this).set(id, via);
    civ.techs.push(id);
    if (wasResearching) civ.researching = null;
    // A goal reached outright is cleared; an emptied slot takes the goal's next step.
    const step = advanceResearchGoal(civ);
    if (wasResearching && !step && player) {
      if (this.config.scenario === 'tiny') ensureResearching(civ, { autoPick: true });
      else this.playerJustDiscovered = id;
    }
    if (player) {
      (this.playerTechGains ??= []).push({ tech: id, via, from: fromCivId, midTurn: (this.endTurnLogTurn ?? null) === null, wasResearching });
      (this.techGainVia ??= new Map()).set(id, via);
      this.checkGovernmentPrompt();
    }
    return true;
  }

  /**
   * Standing per-turn wonder effects for one civ: embassies, Archive tech catch-up,
   * Epoch Spire city sight, Verdant cleanup, Tinker's free upgrade.
   */
  applyWonderUpkeep(civ: CivState): void {
    if (!civ.alive || civ.isBarbarian) return;
    const has = (id: string) => civHasWonder(civ, this.cities, id);
    const others = this.civs.filter((c) => c.id !== civ.id && c.alive && !c.isBarbarian && c.inGame !== false);
    // Marco Polo (until Communism) and the Council of Nations (United Nations): an
    // embassy with every civilization.
    if (has('marco_polo') || has('united_nations')) {
      const granted = (civ.wonderEmbassies ??= []);
      for (const o of others)
        if (!civ.embassies.includes(o.id)) {
          civ.embassies.push(o.id);
          granted.push(o.id);
        }
    } else if (civ.wonderEmbassies?.length) {
      // WONDER-EMBASSY-LOST: the envoys leave with the wonder (captured, sold or obsolete).
      const gone = new Set(civ.wonderEmbassies);
      civ.embassies = civ.embassies.filter((id) => !gone.has(id));
      civ.wonderEmbassies = [];
    }
    if (has('great_library')) {
      const met = others.filter((o) => civ.met.includes(o.id));
      const known = TECHS.find(
        (t) => !civ.techs.includes(t.id) && met.filter((o) => o.techs.includes(t.id)).length >= 2
      );
      if (known) {
        this.gainTech(civ, known.id, 'archive');
        const msg = `Archive of Ages: the ${CIVS[civ.id]!.name} learned ${known.name}.`;
        if (civ.id === this.config.playerCivId) this.log(msg, 'tech', undefined, [civ.id]);
        else this.logQuiet(msg, 'tech', undefined, [civ.id]);
      }
    }
    // Epoch Spire (Apollo Program, SPC-11): every city in the world is revealed to
    // every civilization, not just the builder.
    if (wonderCity(this.cities, 'apollo')) {
      for (const c of this.cities) {
        const t = tileAt(this.map, c.x, c.y);
        if (t) t.explored[civ.id] = true;
      }
    }
    if (has('verdant')) {
      outer: for (const c of this.cities.filter((x) => x.civId === civ.id)) {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const t = tileAt(this.map, c.x + dx, c.y + dy);
            if (t?.pollution) {
              t.pollution = false;
              break outer;
            }
          }
        }
      }
    }
    if (has('leonardo')) {
      const cand = this.units
        .filter((u) => u.civId === civ.id && this.upgradeTarget(u))
        .sort((a, b) => a.id - b.id)[0];
      if (cand) {
        const from = this.getUnitType(cand.typeId).name;
        const to = this.upgradeTarget(cand)!;
        this.applyUpgrade(cand, to);
        const msg = `Tinker's Workshop upgraded ${from} to ${to.name}.`;
        // LOG-AUDIT: pinned to the unit and tagged, so the turn report shows it.
        if (civ.id === this.config.playerCivId) this.log(msg, 'info', { x: cand.x, y: cand.y }, [civ.id]);
        else this.logQuiet(msg, 'info', { x: cand.x, y: cand.y }, [civ.id]);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Unit upgrades (UI: add an "Upgrade" button calling upgradeInfo/upgradeUnit)
  // ---------------------------------------------------------------------------

  /** Newest unit this one can become: follows `obsoleteBy` while the civ can build the next link. */
  upgradeTarget(unit: Unit): UnitType | null {
    const civ = this.civs[unit.civId];
    if (!civ) return null;
    let cur = this.getUnitType(unit.typeId);
    let best: UnitType | null = null;
    const seen = new Set<string>();
    while (cur?.obsoleteBy && !seen.has(cur.id)) {
      seen.add(cur.id);
      const next = UNIT_TYPES.find((u) => u.id === cur!.obsoleteBy);
      if (!next || (next.requires && !civ.techs.includes(next.requires))) break;
      best = next;
      cur = next;
    }
    return best;
  }

  /** Gold cost to upgrade (Civ II style: 2× shield difference plus a quadratic premium). */
  upgradeCost(unit: Unit, target: UnitType): number {
    const diff = Math.max(0, target.cost - this.getUnitType(unit.typeId).cost);
    return Math.max(10, 2 * diff + Math.floor((diff * diff) / 20));
  }

  /**
   * Paid upgrades (Epoch-only) are gone: Civ II upgrades units only through Leonardo's
   * Workshop (Tinker's Workshop). This reports the upgrade target for information and
   * always refuses the purchase.
   */
  upgradeInfo(unit: Unit): { ok: boolean; to: string | null; toName: string | null; cost: number; reason: string } {
    const target = this.upgradeTarget(unit);
    if (!target) return { ok: false, to: null, toName: null, cost: 0, reason: 'No upgrade available.' };
    return {
      ok: false,
      to: target.id,
      toName: target.name,
      cost: 0,
      reason: `Units are not upgraded for gold: Tinker's Workshop (Leonardo) upgrades one obsolete unit per turn.`,
    };
  }

  /** Pay gold to upgrade an obsolete unit in an own city. Returns true on success. */
  upgradeUnit(unit: Unit): boolean {
    const info = this.upgradeInfo(unit);
    if (!info.ok) {
      if (unit.civId === this.config.playerCivId) this.log(info.reason, 'info', undefined, [unit.civId]);
      return false;
    }
    const from = this.getUnitType(unit.typeId).name;
    this.civs[unit.civId]!.gold -= info.cost;
    this.applyUpgrade(unit, UNIT_TYPES.find((u) => u.id === info.to)!);
    if (unit.civId === this.config.playerCivId) this.log(`${from} upgraded to ${info.toName} for ${info.cost} gold.`, 'info', undefined, [unit.civId]);
    return true;
  }

  applyUpgrade(unit: Unit, to: UnitType): void {
    unit.typeId = to.id;
    unit.maxHp = unitTypeHp(to.id);
    unit.hp = unit.maxHp;
    unit.maxFuel = to.fuel ?? 0;
    unit.fuel = unit.maxFuel;
    unit.movesLeft = Math.min(unit.movesLeft, this.unitMaxMoves(unit.civId, to.id));
    const cap = (to.transport ?? 0) || (to.carriesAir ?? 0);
    while (unit.cargo.length > cap) {
      const cid = unit.cargo.pop()!;
      const c = this.units.find((u) => u.id === cid);
      if (c) c.embarkedOn = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Airlift and Go Home (Civ II 'l' / 'h')
  // ---------------------------------------------------------------------------

  /** Own Airport cities `unit` could be airlifted to now, or a reason it cannot fly. */
  airliftInfo(unit: Unit): { ok: boolean; reason: string; targets: City[] } {
    const none = (reason: string) => ({ ok: false, reason, targets: [] as City[] });
    const ut = this.getUnitType(unit.typeId);
    if (ut.domain !== 'land') return none('Only land units can be airlifted.');
    if (unit.embarkedOn !== null) return none('Disembark first.');
    if (unit.movesLeft <= 0) return none('No moves left.');
    const from = this.cityAt(unit.x, unit.y);
    if (!from || from.civId !== unit.civId || !from.buildings.includes('airport')) return none('Airlift needs an Airport in this city.');
    if (from.airliftTurn === this.turn) return none(`${from.name} has already used its Airport this turn.`);
    const targets = this.cities.filter(
      (c) => c.civId === unit.civId && c.id !== from.id && c.buildings.includes('airport') && c.airliftTurn !== this.turn
    );
    if (!targets.length) return none('No other Airport city can receive a unit this turn.');
    return { ok: true, reason: '', targets };
  }

  /**
   * Airlift (Civ II): move a land unit from an Airport city to another own Airport city
   * at once; it arrives with no moves left. One airlift per Airport city per turn.
   */
  airlift(unit: Unit, dest: City): boolean {
    const info = this.airliftInfo(unit);
    const ok = info.ok && info.targets.some((c) => c.id === dest.id);
    if (!ok) {
      if (unit.civId === this.config.playerCivId) this.log(info.ok ? `${dest.name} cannot receive an airlift.` : info.reason, 'info', undefined, [unit.civId]);
      return false;
    }
    const from = this.cityAt(unit.x, unit.y)!;
    this.clearGoto(unit);
    this.clearActivity(unit);
    unit.x = dest.x;
    unit.y = dest.y;
    unit.movesLeft = 0;
    unit.fortified = false;
    unit.fortifyTurns = 0;
    unit.orders = 'none';
    unit.airliftedTurn = this.turn;
    from.airliftTurn = this.turn;
    dest.airliftTurn = this.turn;
    if (unit.civId === this.config.playerCivId) {
      this.log(`${this.getUnitType(unit.typeId).name} airlifted from ${from.name} to ${dest.name}.`, 'info', dest, [unit.civId]);
    }
    this.refreshVision(unit.civId);
    return true;
  }

  /** Go Home (Civ II 'h' outside a city): Goto the unit's home city (else the nearest own city). */
  goHome(unit: Unit): boolean {
    const home =
      this.cities.find((c) => c.id === unit.homeCityId && c.civId === unit.civId) ?? this.nearestOwnCity(unit.civId, unit.x, unit.y);
    if (!home) {
      if (unit.civId === this.config.playerCivId) this.log('This unit has no home city.', 'info', undefined, [unit.civId]);
      return false;
    }
    if (home.x === unit.x && home.y === unit.y) return false;
    return this.setGoto(unit, home.x, home.y);
  }

  // ---------------------------------------------------------------------------
  // Paratroopers
  // ---------------------------------------------------------------------------

  /** Can `unit` paradrop onto (x, y) this turn? */
  paradropInfo(unit: Unit, x: number, y: number): { ok: boolean; reason: string } {
    x = wrapX(this.map, x);
    const ut = this.getUnitType(unit.typeId);
    const range = ut.paradropRange ?? 0;
    if (!range) return { ok: false, reason: 'Only Paratroopers can paradrop.' };
    const from = this.cityAt(unit.x, unit.y);
    const onAirbase = tileAt(this.map, unit.x, unit.y)?.improvement === 'airbase';
    if ((!from || from.civId !== unit.civId) && !onAirbase) return { ok: false, reason: 'Paradrop from one of your cities or an airbase.' };
    if (unit.movesLeft + 1e-6 < this.unitMoveAllowance(unit)) return { ok: false, reason: 'Paradrop needs full moves.' };
    if (cheb(this.map, x, y, unit.x, unit.y) > range) return { ok: false, reason: `Out of range (${range}).` };
    const t = tileAt(this.map, x, y);
    if (!t || !isLand(t) || !t.explored[unit.civId]) return { ok: false, reason: 'Drop zone must be explored land.' };
    if (this.unitsAt(x, y).some((u) => u.civId !== unit.civId)) return { ok: false, reason: 'Drop zone occupied.' };
    const c = this.cityAt(x, y);
    if (c && c.civId !== unit.civId) return { ok: false, reason: 'Cannot drop into a foreign city.' };
    return { ok: true, reason: '' };
  }

  paradrop(unit: Unit, x: number, y: number): boolean {
    x = wrapX(this.map, x);
    const info = this.paradropInfo(unit, x, y);
    if (!info.ok) {
      if (unit.civId === this.config.playerCivId) this.log(info.reason, 'info', undefined, [unit.civId]);
      return false;
    }
    this.clearGoto(unit);
    unit.x = x;
    unit.y = y;
    unit.movesLeft = 0;
    unit.fortified = false;
    unit.fortifyTurns = 0;
    if (unit.civId === this.config.playerCivId) this.log('Paratroopers dropped behind the lines.', 'info', undefined, [unit.civId]);
    this.refreshVision(unit.civId);
    this.checkContacts(unit);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Space race (UI: spaceshipStatus for a panel; launchSpaceship for the button)
  // ---------------------------------------------------------------------------

  /**
   * Civ II (SPC-08): capturing a civ's capital destroys its spaceship, launched or not.
   * A ship still on the pad loses every part (the civ may start again); a ship in
   * flight is lost (tickSpaceRace also catches a launch city that fell).
   */
  loseSpaceshipWithCapital(civId: number, capital: City): void {
    const sp = this.civs[civId]?.space;
    if (!sp || sp.lost || sp.arrived) return;
    // SPACE-RACE-TEXT-NITS: "The Roman spaceship", not "The Romans spaceship".
    const name = CIVS[civId]?.adjective ?? CIVS[civId]?.name ?? 'Someone';
    if (sp.launchedTurn != null) {
      sp.lost = true;
      this.log(`The ${name} spaceship was lost when ${capital.name} fell.`, 'victory', capital);
      return;
    }
    if (sp.structure + sp.component + sp.module <= 0) return;
    this.civs[civId]!.space = { ...emptySpaceship(), nextModule: sp.nextModule ?? null };
    this.log(`The ${name} spaceship under construction was destroyed when ${capital.name} fell.`, 'victory', capital);
  }

  /** Parts, success odds and ETA for a civ's spaceship. */
  spaceshipStatus(civId: number): SpaceshipReport & { turnsToArrival: number | null; raceOpen: boolean; nextPart: string | null } {
    const civ = this.civs[civId];
    // Fusion Power: Civ II +25% thrust, so a shorter flight (not yet locked in at launch).
    const r = spaceshipReport(civ?.space, civ?.techs.includes('fusion_power') ? 1.25 : 1);
    const raceOpen = !!wonderCity(this.cities, 'apollo');
    const next = civ && raceOpen ? nextSpacePart(civ) : null;
    return {
      ...r,
      canLaunch: r.canLaunch && raceOpen,
      reason: !raceOpen && !r.launched ? 'The Epoch Spire has not been built.' : r.reason,
      turnsToArrival: r.arrivalTurn != null ? Math.max(0, r.arrivalTurn - this.turn) : null,
      raceOpen,
      nextPart: next ? SPACE_PART_IDS[next] : null,
    };
  }

  addSpacePart(city: City, part: 'structure' | 'component' | 'module', name: string): void {
    const civ = this.civs[city.civId]!;
    const sp = ensureSpace(civ);
    const kind = addPartTo(sp, part);
    const what = kind ? `${name} (${MODULE_LABEL[kind]})` : name;
    const msg = `${city.name} built ${aOrAn(what)} (ship: ${sp.structure} truss / ${sp.component} drive / ${sp.module} module).`;
    if (city.civId === this.config.playerCivId) this.log(msg, 'city', city);
    else this.logQuiet(msg, 'city', city);
    if (city.civId === this.config.playerCivId) sfxBuildingComplete();
  }

  /** Player's pick for the kind of the next SS Module (SPC-04). */
  setNextSpaceModule(civId: number, kind: SpaceModuleKind | null): void {
    const civ = this.civs[civId];
    if (!civ) return;
    ensureSpace(civ).nextModule = kind;
  }

  /** Launch from the capital. Returns a status message. */
  launchSpaceship(civId: number): string {
    const civ = this.civs[civId];
    if (!civ) return 'No civilization.';
    const st = this.spaceshipStatus(civId);
    if (!st.canLaunch) return st.reason || 'Cannot launch.';
    const cap = this.cities.find((c) => c.civId === civId && c.buildings.includes('palace'));
    if (!cap) return 'No capital to launch from.';
    const sp = ensureSpace(civ);
    sp.launchedTurn = this.turn;
    sp.arrivalTurn = this.turn + st.flightTurns;
    sp.successAtLaunch = st.success;
    sp.launchCityId = cap.id;
    const name = CIVS[civId]!.name;
    this.addMilestone('space', `The ${name} launched a spaceship from ${cap.name}`, [civId]);
    const pct = Math.round(st.success * 100);
    if (civId === this.config.playerCivId) {
      this.log(`Our spaceship lifts off from ${cap.name}! Arrival in ${plural(st.flightTurns, 'turn')} (${pct}% success).`, 'victory', cap);
    } else {
      // After "Continue playing" the race no longer decides the game: no game-ending stake.
      this.log(
        this.victory && this.continuedAfterVictory
          ? `The ${name} launched a spaceship from ${cap.name}. It arrives in ${plural(st.flightTurns, 'turn')} (${pct}% success); the game is already decided.`
          : `WARNING: the ${name} launched a spaceship from ${cap.name}! It arrives in ${plural(st.flightTurns, 'turn')} (${pct}% success) — capture ${cap.name} to stop it.`,
        'victory',
        cap
      );
    }
    return 'Launched.';
  }

  /** Per-turn: lose ships whose launch city fell, resolve arrivals, let AI civs launch. */
  tickSpaceRace(): void {
    // SPACESHIP-STUCK-AFTER-CONTINUE: after "Continue playing" a ship still lands, as a
    // post-game event (no second victory / defeat, the stored result stands).
    const postGame = !!this.victory && this.continuedAfterVictory;
    if (this.victory && !postGame) return;
    for (const civ of this.civs) {
      const sp = civ.space;
      if (!sp || sp.lost || sp.arrived) continue;
      if (sp.launchedTurn == null) continue;
      const home = this.cities.find((c) => c.id === sp.launchCityId);
      if (!home || home.civId !== civ.id) {
        sp.lost = true;
        this.log(`The ${CIVS[civ.id]!.adjective} spaceship was lost when its capital fell.`, 'victory');
        continue;
      }
      if (sp.arrivalTurn != null && this.turn >= sp.arrivalTurn) {
        if (this.rng.next() < sp.successAtLaunch) {
          const name = CIVS[civ.id]!.adjective;
          sp.arrived = true;
          sp.colonists = spaceshipReport(sp).population;
          if (postGame) {
            const mine = civ.id === this.config.playerCivId;
            const msg = `${mine ? 'Our' : `The ${name}`} colony ship reached the Far Star (after the game's end: the result stands).`;
            this.addMilestone('space', msg, [civ.id]);
            this.log(msg, 'victory');
            // One-shot toast so the landing is not only a quiet turn-report line.
            (this.playerSpaceArrivals ??= []).push(msg);
            continue;
          }
          this.victory = {
            type: 'science',
            winnerCivId: civ.id,
            // MILESTONE-SCIENCE-VICTORY-ON-DEFEAT: a rival's landing is their win, not ours.
            message:
              civ.id === this.config.playerCivId
                ? `The ${name} colony ship reached the Far Star — Science Victory!`
                : `The ${name} colony ship reached the Far Star — the ${CIVS[civ.id]?.name ?? name} won the space race.`,
          };
          this.screen = civ.id === this.config.playerCivId ? 'victory' : 'defeat';
          this.finalScore();
          this.log(this.victory.message, 'victory');
          if (civ.id === this.config.playerCivId) stingerVictory();
          else stingerDefeat();
          return;
        }
        sp.lost = true;
        this.log(`The ${CIVS[civ.id]!.adjective} spaceship was lost in deep space.`, 'victory');
      }
    }
    // AI launch decisions (engine-side so any AI build path can finish the race).
    const flying = this.civs
      .filter((c) => c.space?.launchedTurn != null && !c.space.lost)
      .map((c) => c.space!.arrivalTurn!);
    for (const civ of this.civs) {
      if (civ.id === this.config.playerCivId || !civ.alive || civ.isBarbarian) continue;
      if (!civ.space || civ.space.launchedTurn != null || civ.space.lost) continue;
      const rival = flying.length ? Math.min(...flying) : null;
      if (aiShouldLaunch(civ, rival, this.turn, this.year) && this.spaceshipStatus(civ.id).canLaunch) this.launchSpaceship(civ.id);
    }
  }

  /**
   * AI helper: best wonder or spaceship part for this city right now, or null.
   * Space parts first once the race is open, then an affordable unclaimed wonder.
   */
  aiSpecialProduction(city: City): string | null {
    const civ = this.civs[city.civId];
    if (!civ) return null;
    // Parts already under way in our other cities count, so cities split the ship.
    const inProgress = { structure: 0, component: 0, module: 0 };
    for (const c of this.cities) {
      if (c.civId !== civ.id || c.id === city.id || !c.production) continue;
      const sp = BUILDINGS.find((b) => b.id === c.production)?.spacePart;
      if (sp) inProgress[sp]++;
    }
    const part = nextSpacePart(civ, inProgress);
    if (part && wonderCity(this.cities, 'apollo') && this.cityCanProduce(city, SPACE_PART_IDS[part])) {
      return SPACE_PART_IDS[part];
    }
    if (civ.techs.includes('space_flight') && this.cityCanProduce(city, 'apollo')) return 'apollo';
    // Rare deterrent: a civ at war builds one Nuclear Missile in a big city now and then.
    if (
      civ.atWar.some((id) => id !== BARBARIAN_CIV_ID && this.civs[id]?.alive) &&
      city.size >= 8 &&
      (this.turn + city.id) % 25 === 0 &&
      this.cityCanProduce(city, 'nuclear_msl') &&
      !this.units.some((u) => u.civId === civ.id && u.typeId === 'nuclear_msl') &&
      !this.cities.some((c) => c.civId === civ.id && c.production === 'nuclear_msl')
    ) {
      return 'nuclear_msl';
    }
    // Only one wonder project per civ at a time; biggest city builds it.
    const busy = this.cities.some((c) => c.civId === civ.id && c.id !== city.id && c.production && isWonderId(c.production));
    if (busy) return null;
    const biggest = this.cities.filter((c) => c.civId === civ.id).sort((a, b) => b.size - a.size || a.id - b.id)[0];
    if (biggest?.id !== city.id || city.size < 4) return null;
    const options = BUILDINGS.filter(
      (b) => b.wonder && b.id !== 'apollo' && this.cityCanProduce(city, b.id) && !wonderObsoleteFor(civ, b.id)
    ).sort((a, b) => a.cost - b.cost);
    return options[0]?.id ?? null;
  }

  /**
   * NEXTIDLE play44g: defineProperty coerce (same pattern as coerceCityArray).
   * Always returns a real local array — never `.length` on a raw field.
   * Prefer NO THROW: poison getters are replaced without invoking them.
   */
  ensurePlayerProductionIdleQueue(): {
    cityId: number;
    finishedId: string;
    finishedName: string;
  }[] {
    return coerceArrayProp<{
      cityId: number;
      finishedId: string;
      finishedName: string;
    }>(this, 'playerProductionIdleQueue');
  }

  /** Queue a player city for the post-complete production picker (deduped by city). */
  notePlayerProductionIdle(city: City, finishedId: string, finishedName: string, lead?: string): void {
    if (city.civId !== this.config.playerCivId) return;
    // defineProperty coerce — do not call ensure (own prop may shadow prototype)
    const q = coerceArrayProp<{
      cityId: number;
      finishedId: string;
      finishedName: string;
      lead?: string;
    }>(this, 'playerProductionIdleQueue');
    const next = q.filter((e) => e.cityId !== city.id);
    next.push(lead ? { cityId: city.id, finishedId, finishedName, lead } : { cityId: city.id, finishedId, finishedName });
    try {
      this.playerProductionIdleQueue = next;
    } catch {
      try {
        Object.defineProperty(this, 'playerProductionIdleQueue', {
          value: next,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      } catch {
        /* ignore — queue update best-effort */
      }
    }
  }

  /** Drop idle-queue entries for a city (after the player chooses next production). */
  clearPlayerProductionIdle(cityId: number): void {
    const q = coerceArrayProp<{
      cityId: number;
      finishedId: string;
      finishedName: string;
    }>(this, 'playerProductionIdleQueue');
    const next = q.filter((e) => e.cityId !== cityId);
    try {
      this.playerProductionIdleQueue = next;
    } catch {
      try {
        Object.defineProperty(this, 'playerProductionIdleQueue', {
          value: next,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      } catch {
        /* ignore */
      }
    }
  }

  /**
   * Whether this city may queue `prodId` now (owning civ techs + terrain gates).
   * INLAND-CITY-NAVAL-PRODUCTION / INLAND-CITY-PORT-FACILITY: sea units and
   * coastal buildings (Port Facility) require isCoastal (same as "Inland" label).
   */
  cityCanProduce(city: City, prodId: string): boolean {
    const owner = this.civs[city.civId];
    if (!owner || !canProduce(owner, prodId)) return false;
    if (productionRequiresCoast(prodId) && !isCoastal(this.map, city.x, city.y)) return false;
    return this.worldProductionBlock(city, prodId) === null;
  }

  /**
   * World-state gates beyond tech/coast: a wonder already standing elsewhere, or a
   * spaceship part before the Epoch Spire exists / after launch / at the part cap.
   * Returns a reason, or null when allowed.
   */
  worldProductionBlock(city: City, prodId: string): string | null {
    const ut = UNIT_TYPES.find((u) => u.id === prodId);
    if (ut?.govOnly) {
      const civ = this.civs[city.civId];
      if (!civ || civ.anarchyTurns > 0 || civ.government !== ut.govOnly) {
        return `${ut.name} can only be built under ${getGovernment(ut.govOnly).name}.`;
      }
    }
    if (ut) {
      if (ut.unbuildable) return `${ut.name} can no longer be built.`;
      // Civ II: Nuclear Missiles need the Manhattan Project built by anyone.
      if (ut.nuclear && !manhattanBuilt(this)) return 'Nuclear weapons need the Manhattan Project built somewhere in the world.';
      return null;
    }
    const b = BUILDINGS.find((x) => x.id === prodId);
    if (!b) return null;
    // Civ II prerequisite buildings (Bank needs Marketplace …) and one power source per city.
    if (b.needs && !city.buildings.includes(b.needs)) {
      return `${b.name} needs ${aOrAn(BUILDINGS.find((x) => x.id === b.needs)?.name ?? b.needs)} first.`;
    }
    if (b.plant && PLANT_IDS.some((id) => id !== b.id && city.buildings.includes(id))) {
      return `${city.name} already has a power plant.`;
    }
    if (b.id === 'palace' && city.buildings.includes('palace')) return `${city.name} is already the capital.`;
    if (b.wonder) {
      if (this.lostWonders?.includes(prodId)) return `${b.name} was lost when its city was destroyed; it can never be rebuilt.`;
      const holder = wonderCity(this.cities, prodId);
      if (holder && holder.id !== city.id) return `${b.name} already stands in ${holder.name}.`;
      return null;
    }
    if (b.spacePart) {
      if (!wonderCity(this.cities, 'apollo')) return 'Spaceship parts need the Epoch Spire built somewhere in the world.';
      const civ = this.civs[city.civId];
      const sp = civ?.space;
      if (this.config.rules?.bloodlust) return 'Bloodlust rules: no spaceships, conquest is the only victory.';
      if (sp?.launchedTurn != null || sp?.lost || sp?.arrived) return 'Our spaceship has already launched.';
      if (!spacePartRoom(sp, b.spacePart)) return `The spaceship holds no more ${b.name} parts.`;
      if (!this.cities.some((c) => c.civId === city.civId && c.buildings.includes('palace'))) return 'Spaceships launch from the capital — we have none.';
    }
    return null;
  }

  setProduction(cityId: number, prod: string): void {
    const cities = coerceArrayProp<City>(this, 'cities');
    const city = cities.find((c) => c.id === cityId);
    if (!city || city.civId !== this.config.playerCivId) return;
    hydrateCity(city);
    // TECH-GATE: owning civ techs only — never unlock from rivals / world discovery.
    const owner = this.civs[city.civId];
    if (!owner || !canProduce(owner, prod)) {
      this.log('That project requires technology we have not discovered.', 'info', undefined, [city.civId]);
      return;
    }
    // INLAND-CITY-NAVAL-PRODUCTION / INLAND-CITY-PORT-FACILITY: refuse coastal
    // projects (sea units, Port Facility) in inland/non-coastal cities.
    if (productionRequiresCoast(prod) && !isCoastal(this.map, city.x, city.y)) {
      const isBuilding = BUILDINGS.some((b) => b.id === prod);
      this.log(
        isBuilding
          ? 'Port Facility requires a coastal city.'
          : 'Naval units require a coastal city.',
        'info', undefined, [city.civId]
      );
      return;
    }
    const block = this.worldProductionBlock(city, prod);
    if (block) {
      this.log(block, 'info', undefined, [city.civId]);
      return;
    }
    const fromId = city.production;
    const shieldsBefore = city.shields;
    // PROD-PROMPT-EVERY-ENVOY / ZERO-SHIELD-PROD-REPROMPT: picking the unit just finished
    // again means "keep building it" (Civ II repeats a unit build): the city's When done
    // becomes Repeat (shown, and changeable, on the city screen) unless one was chosen.
    if (!fromId && city.lastBuilt === prod && UNIT_TYPES.some((u) => u.id === prod && !((u.popCost ?? 0) > 0)) && (city as { autoProd?: string }).autoProd == null) {
      (city as { autoProd?: string }).autoProd = 'repeat';
    }
    this.undoPurchaseOnSwitch(city, prod);
    city.production = prod;
    this.reconcileProductionSwitch(city);
    // SWITCH-PENALTY-SILENT (b176-7, Eridu Marketplace → Trireme 10 → 5): say what the
    // Civ II category change cost, in the log and the ticker.
    if (fromId && fromId !== prod && city.shields < shieldsBefore) {
      const nm = (id: string) => UNIT_TYPES.find((u) => u.id === id)?.name ?? BUILDINGS.find((b) => b.id === id)?.name ?? id;
      this.log(
        `${city.name} switched from ${nm(fromId)} to ${nm(prod)}: a change of category keeps ${city.shields} of ${shieldsBefore} shields (${shieldsBefore - city.shields} lost).`,
        'info',
        city
      );
    }
    this.clearPlayerProductionIdle(cityId);
    // QUEUE-DUPLICATE-IMPROVEMENT: switching to an improvement that is also queued
    // (QA: Walls current and Walls again in the queue) drops the queued copy.
    this.pruneProductionQueue(city);
  }

  /**
   * Remove completed requiresCoast buildings (e.g. Port Facility) from non-coastal
   * cities — legacy saves / built before the queue gate. Effects (maintenance,
   * ship speed) stop once removed from city.buildings. Same isCoastal as labels.
   * Returns removed building ids.
   */
  scrubIllegalBuildings(city: City): string[] {
    hydrateCity(city);
    if (!city.buildings.length) return [];
    if (isCoastal(this.map, city.x, city.y)) return [];
    const removed: string[] = [];
    city.buildings = city.buildings.filter((id) => {
      const b = BUILDINGS.find((x) => x.id === id);
      if (b?.requiresCoast) {
        removed.push(id);
        return false;
      }
      return true;
    });
    if (removed.length > 0 && city.civId === this.config.playerCivId) {
      for (const id of removed) {
        const name = BUILDINGS.find((b) => b.id === id)?.name ?? id;
        this.log(
          `${city.name} lost ${name} — not coastal (Port Facility needs a coastal city).`,
          'city', undefined, [city.civId]
        );
      }
    }
    return removed;
  }

  /**
   * Clear illegal production (missing tech, or coastal project in inland city).
   * Returns true if production was cleared.
   */
  scrubIllegalProduction(city: City): boolean {
    if (!city.production) return false;
    const owner = this.civs[city.civId];
    const prodId = city.production;
    const name =
      UNIT_TYPES.find((u) => u.id === prodId)?.name ??
      BUILDINGS.find((b) => b.id === prodId)?.name ??
      prodId;
    const techOk = !!owner && canProduce(owner, prodId);
    const coastalOk = !(
      productionRequiresCoast(prodId) && !isCoastal(this.map, city.x, city.y)
    );
    const worldBlock = techOk && coastalOk ? this.worldProductionBlock(city, prodId) : null;
    if (techOk && coastalOk && !worldBlock) return false;
    if (worldBlock) {
      const holder = BUILDINGS.find((b) => b.id === prodId)?.wonder ? wonderCity(this.cities, prodId) : undefined;
      if (holder) {
        // Lost the wonder race: shields stay (free to another wonder; see loseWonderRace).
        this.loseWonderRace(city, holder, prodId);
        return true;
      }
      if (this.lostWonders?.includes(prodId)) {
        // The wonder's city was destroyed: shields stay for another project (WON-05).
        city.production = null;
        if (city.civId === this.config.playerCivId) {
          this.log(`${city.name}: ${worldBlock} Production idle (shields kept).`, 'city', city);
          if (!this.startQueuedProduction(city)) this.notePlayerProductionIdle(city, 'idle', name);
        }
        return true;
      }
      // Space gate: Civ II switch penalty — half the shields.
      city.production = null;
      city.shields = Math.floor(city.shields / 2);
      city.shieldCat = null;
      city.preSwitchShields = null;
      if (city.civId === this.config.playerCivId) {
        this.log(`${city.name}: ${worldBlock} Production idle (half the shields lost).`, 'city', city);
        if (!this.startQueuedProduction(city)) this.notePlayerProductionIdle(city, 'idle', name);
      }
      return true;
    }
    city.production = null;
    // Keep shields as overflow toward the next legal project
    if (city.civId === this.config.playerCivId) {
      const isBuilding = BUILDINGS.some((b) => b.id === prodId);
      const reason = !techOk
        ? 'required technology unknown'
        : isBuilding
          ? 'not coastal — Port Facility needs a coastal city'
          : 'not coastal — ships need a port city';
      this.log(`${city.name} cannot continue ${name} — ${reason}. Production idle.`, 'city', city);
      this.notePlayerProductionIdle(city, 'idle', name);
    }
    return true;
  }

  /** Remaining shields still needed for current production (0 if idle/done). */
  remainingProduction(city: City): number {
    if (!city.production) return 0;
    return Math.max(0, this.prodCost(city.production) - city.shields);
  }

  /**
   * Gold cost to hurry current production, or null if hurry is unavailable.
   * Cost = remaining shields × gov-dependent gold-per-shield.
   */
  hurryCost(city: City): number | null {
    const info = this.hurryInfo(city);
    return info.ok ? info.cost : null;
  }

  /**
   * Gold to buy the rest of current production (Civ II): 2r + r²/20 for r remaining
   * shields, doubled when nothing has been accumulated yet; wonders cost double.
   */
  buyCost(city: City): number {
    if (!city.production) return 0;
    const r = this.remainingProduction(city);
    if (r <= 0) return 0;
    let cost = 2 * r + Math.floor((r * r) / 20);
    // Civ II: units cost twice as much per shield as improvements; wonders double.
    if (UNIT_TYPES.some((u) => u.id === city.production)) cost *= 2;
    if (city.shields <= 0) cost *= 2;
    if (isWonderId(city.production)) cost *= 2;
    return cost;
  }

  /**
   * Emergency exception to "no buying the turn a project completes": a military unit
   * may still be bought while hostile troops stand within 2 tiles of the city.
   */
  emergencyDefenderBuy(city: City): boolean {
    const ut = city.production ? UNIT_TYPES.find((u) => u.id === city.production) : undefined;
    if (!ut || ut.role !== 'military' || ut.domain !== 'land') return false;
    const owner = this.civs[city.civId];
    if (!owner) return false;
    return this.units.some((u) => {
      if (u.civId === city.civId || u.embarkedOn !== null) return false;
      if (cheb(this.map, u.x, u.y, city.x, city.y) > 2) return false;
      const t = this.getUnitType(u.typeId);
      if (t.attack <= 0 || t.domain === 'air') return false;
      return u.civId === BARBARIAN_CIV_ID || owner.atWar.includes(u.civId);
    });
  }

  hurryInfo(city: City): { ok: boolean; cost: number; reason: string } {
    const civ = this.civs[city.civId];
    if (!civ || !civ.alive) {
      return { ok: false, cost: 0, reason: 'No civilization.' };
    }
    if (!city.production) {
      return { ok: false, cost: 0, reason: 'Nothing in production.' };
    }
    if (productionRequiresCoast(city.production) && !isCoastal(this.map, city.x, city.y)) {
      return { ok: false, cost: 0, reason: 'Requires a coastal city.' };
    }
    if (BUILDINGS.find((b) => b.id === city.production)?.coinage) {
      return { ok: false, cost: 0, reason: 'Coinage cannot be bought.' };
    }
    if (city.boughtTurn === this.turn) {
      return { ok: false, cost: 0, reason: 'Already bought this turn — it completes at turn end.' };
    }
    const remaining = this.remainingProduction(city);
    if (remaining <= 0) {
      return { ok: false, cost: 0, reason: 'Production already complete.' };
    }
    if (city.completedTurn === this.turn && !this.emergencyDefenderBuy(city)) {
      return { ok: false, cost: 0, reason: 'Just finished a project — buying resumes next turn.' };
    }
    // Civ II allows buying during anarchy (only civil disorder blocks it).
    if (isInDisorder(city)) {
      return { ok: false, cost: 0, reason: 'Cannot rush during civil disorder.' };
    }
    const popCost = UNIT_TYPES.find((u) => u.id === city.production)?.popCost ?? 0;
    if (popCost > 0 && city.size <= popCost) {
      return { ok: false, cost: 0, reason: `City must reach size ${popCost + 1} first.` };
    }
    const cost = this.buyCost(city);
    if (civ.gold < cost) {
      return { ok: false, cost, reason: `Need ${cost} gold (have ${civ.gold}).` };
    }
    return { ok: true, cost, reason: '' };
  }

  /**
   * Buy current production for any city (AI + player): pays gold and fills the shield
   * box; the item completes at the end of the turn (Civ II), once per city per turn.
   */
  buyProduction(city: City): { ok: boolean; cost: number; reason: string } {
    const info = this.hurryInfo(city);
    if (!info.ok) return info;
    const civ = this.civs[city.civId]!;
    this.reconcileProductionSwitch(city);
    city.boughtFrom = {
      prod: city.production!,
      shields: city.shields,
      preSwitchShields: city.preSwitchShields ?? null,
      shieldCat: city.shieldCat ?? null,
      gold: info.cost,
      turn: this.turn,
    };
    civ.gold -= info.cost;
    city.shields = this.prodCost(city.production!);
    city.shieldCat = prodCategory(city.production!);
    city.preSwitchShields = null;
    city.boughtTurn = this.turn;
    this.pruneProductionQueue(city);
    return info;
  }

  /** Player "Buy": returns a status message. */
  hurryProduction(cityId: number): string {
    const city = this.cities.find((c) => c.id === cityId);
    if (!city || city.civId !== this.config.playerCivId) {
      return 'Cannot hurry that city.';
    }
    const prodId = city.production;
    const r = this.buyProduction(city);
    if (!r.ok) return r.reason;
    const prodName =
      UNIT_TYPES.find((u) => u.id === prodId)?.name ?? BUILDINGS.find((b) => b.id === prodId)?.name ?? prodId;
    const msg = `Bought: ${prodName} in ${city.name}, ready at turn end (${r.cost} gold).`;
    this.log(msg, 'city', city);
    return msg;
  }

  /**
   * Civ II production switch: moving accumulated shields to another category
   * (unit ↔ improvement ↔ wonder) loses half; within a category it is free, and
   * switching back the same turn restores them. Call after changing `production`.
   */
  reconcileProductionSwitch(city: City): void {
    if (!city.production || BUILDINGS.find((b) => b.id === city.production)?.coinage) return;
    const cat = prodCategory(city.production);
    // Lost a wonder race to our own city: the shields move free to any building.
    if (city.freeBuildingSwitch && city.shieldCat === 'wonder' && cat === 'improvement' && city.preSwitchShields == null) {
      city.shieldCat = cat;
      city.freeBuildingSwitch = undefined;
      return;
    }
    if (cat !== 'unit') city.freeBuildingSwitch = undefined;
    const base = city.shieldCat ?? null;
    if (base === null || city.shields <= 0 && city.preSwitchShields == null) {
      city.shieldCat = cat;
      return;
    }
    if (cat === base) {
      if (city.preSwitchShields != null) {
        city.shields = city.preSwitchShields;
        city.preSwitchShields = null;
      }
      return;
    }
    if (city.preSwitchShields == null) city.preSwitchShields = city.shields;
    city.shields = Math.floor(city.preSwitchShields / 2);
  }

  /** This turn's purchase, if the city bought something this turn (BUILD-LIST-1T-AFTER-BUY). */
  purchaseThisTurn(city: City): NonNullable<City['boughtFrom']> | null {
    const b = city.boughtFrom;
    return b && city.boughtTurn === this.turn && b.turn === this.turn && city.production === b.prod ? b : null;
  }

  /**
   * BUILD-LIST-1T-AFTER-BUY: the bought shield box belongs to the bought item. Switching to
   * something else the same turn cancels the purchase — the gold comes back and the box is
   * what it was before buying — and the usual switch rules then apply to that box.
   */
  undoPurchaseOnSwitch(city: City, prod: string): void {
    const b = this.purchaseThisTurn(city);
    if (!b || prod === b.prod) return;
    const civ = this.civs[city.civId];
    if (civ) civ.gold += b.gold;
    city.shields = b.shields;
    city.preSwitchShields = b.preSwitchShields;
    city.shieldCat = b.shieldCat;
    city.boughtTurn = undefined;
    city.boughtFrom = null;
    const name = UNIT_TYPES.find((u) => u.id === b.prod)?.name ?? BUILDINGS.find((x) => x.id === b.prod)?.name ?? b.prod;
    if (city.civId === this.config.playerCivId) this.log(`Purchase of ${name} in ${city.name} canceled: ${b.gold} gold refunded.`, 'city', city);
  }

  /**
   * Shields the city would keep if it switched to `prodId` now (UI preview). `from` is the
   * box before any category penalty (after a purchase: the pre-purchase box).
   */
  productionSwitchPreview(city: City, prodId: string): { shields: number; penalty: boolean; refund?: number; from: number } {
    if (prodId === city.production) return { shields: city.shields, penalty: false, from: city.shields };
    const bought = this.purchaseThisTurn(city);
    if (bought) {
      // Preview on the pre-purchase box (the purchase would be refunded).
      const r = this.productionSwitchPreview({ ...city, production: null, boughtFrom: null, shields: bought.shields, preSwitchShields: bought.preSwitchShields, shieldCat: bought.shieldCat }, prodId);
      return { ...r, refund: bought.gold };
    }
    const base = city.shieldCat ?? null;
    const full = city.preSwitchShields ?? city.shields;
    const coin = !!BUILDINGS.find((b) => b.id === prodId)?.coinage;
    if (coin || base === null || full <= 0 || prodCategory(prodId) === base) return { shields: full, penalty: false, from: full };
    if (city.freeBuildingSwitch && base === 'wonder' && prodCategory(prodId) === 'improvement') return { shields: full, penalty: false, from: full };
    return { shields: Math.floor(full / 2), penalty: true, from: full };
  }

  /**
   * Disband a unit. Inside an own city it adds half its shield cost to production
   * (Civ II). Returns the status line.
   */
  disbandUnit(unit: Unit): string {
    const ut = this.getUnitType(unit.typeId);
    const city = this.cityAt(unit.x, unit.y);
    this.removeUnit(unit, 'disband');
    if (this.selectedUnitId === unit.id) this.selectedUnitId = null;
    let msg = `${ut.name} disbanded.`;
    if (city && city.civId === unit.civId) {
      const add = Math.floor(ut.cost / 2);
      city.shields += add;
      msg = `${ut.name} disbanded in ${city.name}: +${plural(add, 'shield')} to production.`;
    }
    if (unit.civId === this.config.playerCivId) this.log(msg, 'info', city ?? { x: unit.x, y: unit.y }, [unit.civId]);
    return msg;
  }

  /**
   * Sell a city improvement for its full shield cost in gold (Civ II), one sale per
   * city per turn. Palace and wonders cannot be sold. Player cities only via UI.
   */
  sellBuilding(cityId: number, buildingId: string): string {
    const city = this.cities.find((c) => c.id === cityId);
    if (!city || city.civId !== this.config.playerCivId) {
      return 'Cannot sell in that city.';
    }
    if (!canSellBuilding(buildingId)) {
      return 'That improvement cannot be sold.';
    }
    const idx = city.buildings.indexOf(buildingId);
    if (idx < 0) return 'City does not have that improvement.';
    if (city.soldTurn === this.turn) return `${city.name} has already sold an improvement this turn.`;
    const b = BUILDINGS.find((x) => x.id === buildingId);
    const refund = sellBuildingRefund(buildingId);
    city.buildings.splice(idx, 1);
    city.soldTurn = this.turn;
    const civ = this.civs[city.civId]!;
    civ.gold += refund;
    const name = b?.name ?? buildingId;
    const msg = `${city.name} sold ${name} for ${refund} gold.`;
    this.log(msg, 'city', city);
    return msg;
  }

  /** City building maintenance (for UI). */
  cityMaintenance(city: City): number {
    return cityBuildingMaintenance(city, false, this.civs[city.civId]);
  }

  playerDiplo(
    targetId: number,
    action: 'war' | 'peace' | 'alliance' | 'ceasefire' | 'gift',
    amount = 50
  ): void {
    const a = this.playerCiv;
    const b = this.civs[targetId];
    if (!b || !a.met.includes(targetId) || b.isBarbarian) return;
    if (action === 'war') {
      const chk = playerDeclareWarCheck(this, targetId);
      if (!chk.ok) {
        this.statusMessage = chk.message;
        this.log(chk.message, 'diplomacy', undefined, [a.id, b.id]);
        return;
      }
      recordWarDeclaration(this, a.id, b.id, false);
      this.log(declareWar(a, b), 'diplomacy', undefined, [a.id, b.id]);
      this.notifyDiplomacyAudio('war');
    } else if (action === 'peace') {
      const wasWar = areAtWar(a, b);
      const msg = makePeace(a, b);
      this.log(msg, 'diplomacy', undefined, [a.id, b.id]);
      if (wasWar) this.notifyDiplomacyAudio('peace');
    } else if (action === 'alliance') this.log(formAlliance(a, b), 'diplomacy', undefined, [a.id, b.id]);
    else if (action === 'ceasefire') {
      const wasWar = areAtWar(a, b);
      this.log(makeCeasefire(a, b), 'diplomacy', undefined, [a.id, b.id]);
      if (wasWar) this.notifyDiplomacyAudio('peace');
    }
    else if (action === 'gift') this.log(giftGold(a, b, amount), 'diplomacy', undefined, [a.id, b.id]);
  }

  offerTechTrade(targetId: number, give: string, take: string): void {
    const b = this.civs[targetId];
    if (!b || !this.playerCiv.met.includes(targetId)) return;
    const r = this.playerPropose(targetId, { kind: 'tech-swap', give, take });
    if (!r.accepted) this.log(`The ${CIVS[b.id]!.name} reject the tech trade: ${r.reason}`, 'diplomacy', undefined, [this.config.playerCivId, b.id]);
  }

  /** Fresh-start zoom for a config (Tiny Duel uses closer camera). */
  static defaultZoomFor(config: GameConfig): number {
    if (config.scenario === 'tiny' || config.mapSize === 'tiny') return 1.45;
    return 1;
  }

  static clampZoom(z: number): number {
    // Range only — do not snap; Tiny fresh-start uses 1.45 (not on 0.1 wheel steps).
    return Math.min(2.5, Math.max(0.5, z));
  }

  serialize(): unknown {
    return {
      saveVersion: this.saveVersion,
      // LOG-TAG-STRICT: lines in this save were written by the tagged log (#132+).
      logTagV: 1,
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
        wrap: !!this.map.wrap,
        tiles: packTiles(this.map.tiles),
      },
      // LOG-DIPLOMACY-HISTORY-LOST: the same bounded, per-kind log the game keeps in memory.
      logEntries: this.logEntries.slice(-Object.values(Game.LOG_CAPS).reduce((a, b) => a + b, 0)),
      victory: this.victory,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      zoom: this.zoom,
      // CITY-PROD-IDLE / SAVE-LOAD-ENDTURN-CRASH / NEXTIDLE-PROD-LENGTH: persist idle production queue
      playerProductionIdleQueue: Array.isArray(this.playerProductionIdleQueue)
        ? this.playerProductionIdleQueue
        : [],
      diplo: this.diplo,
      pendingDiplomacy: Array.isArray(this.pendingDiplomacy) ? this.pendingDiplomacy : [],
      pendingPrompts: Array.isArray(this.pendingPrompts) ? this.pendingPrompts : [],
      warming: this.warming,
      nuclearWinter: this.nuclearWinter,
      casualties: Array.isArray(this.casualties) ? this.casualties : [],
      nukeUse: this.nukeUse,
      knownGovernments: this.knownGovernments,
      nextPromptId: this.nextPromptId,
      peaceTurns: this.peaceTurns,
      continuedAfterVictory: this.continuedAfterVictory,
      playerEliminated: this.playerEliminated ?? null,
      scoreHistory: this.scoreHistory,
      lostWonders: Array.isArray(this.lostWonders) ? this.lostWonders : [],
      retiredCityNames: Array.isArray(this.retiredCityNames) ? this.retiredCityNames : [],
      milestones: this.milestones,
      philosophyClaimed: this.philosophyClaimed,
      philosophyClaimedBy: this.philosophyClaimedBy,
      presentation: this.presentation,
      treatySince: this.treatySince,
    };
  }

  save(): WriteResult {
    const r = saveGame(this.serialize(), this.saveMeta());
    if (r.ok) this.log('Game saved.', 'info', undefined, [this.config.playerCivId]);
    return r;
  }

  /** Metadata shown in the Save/Load screen. */
  saveMeta(): SaveMetaInput {
    const def = CIVS[this.config.playerCivId];
    return {
      civId: this.config.playerCivId,
      civName: def?.name ?? '',
      leader: this.leaderOf(this.config.playerCivId),
      turn: this.turn,
      year: this.year,
      mapSize: this.config.mapSize,
    };
  }

  /** Save into a named slot (manual or autosave). Does not log. */
  saveToSlot(key: string): WriteResult {
    return writeSlot(key, this.serialize(), this.saveMeta());
  }

  /** Autosave hook: write the rotating autosave slot (called by the UI after each turn). */
  autosave(): WriteResult & { key: string } {
    // AUTOSAVE-SHARED-ACROSS-GAMES (b181/b182): a test scenario (arena, tiny) never touches the main ring or
    // the title's Continue; it keeps one autosave of its own.
    const sc = this.config.scenario;
    if (sc === 'arena' || sc === 'tiny') {
      const k = scenarioAutoKey(sc);
      return { ...this.saveToSlot(k), key: k };
    }
    const key = nextAutoSlot();
    const r = this.saveToSlot(key);
    if (r.ok) return { ...r, key };
    // STARTUP-LOADS-STALE-GAME: the title must not resume an older save as the latest play.
    const m = this.saveMeta();
    markUnsaved({ civId: m.civId, civName: m.civName, turn: m.turn, year: m.year });
    return { ...r, key };
  }

  static migrateSave(data: Record<string, unknown>): void {
    /** Saves from before wrap are flat. */
    const legacyGeo = { width: 1e9, height: 1e9 };
    const civs = data.civs as CivState[];
    for (const c of civs) {
      if (!c.government) c.government = 'autocracy';
      if (c.pendingGovernment === undefined) c.pendingGovernment = null;
      if (c.anarchyTurns === undefined) c.anarchyTurns = 0;
      if (!c.alliances) c.alliances = [];
      if (!c.ceasefires) c.ceasefires = [];
      if (!c.embassies) c.embassies = [];
      // WONDER-EMBASSY-LOST: saves before the fix kept Marco Polo's embassies after the wonder
      // was lost. Without the wonder, an embassy with a civ never met can only be its leftover.
      if (!Array.isArray(c.wonderEmbassies)) {
        c.wonderEmbassies = [];
        const met = Array.isArray(c.met) ? c.met : [];
        const civRef = c as CivState;
        const holds = ['marco_polo', 'united_nations'].some((w) => civHasWonder(civRef, (Array.isArray(data.cities) ? data.cities : []) as City[], w));
        if (holds) c.wonderEmbassies = c.embassies.filter((id: number) => !met.includes(id));
        else c.embassies = c.embassies.filter((id: number) => met.includes(id));
      }
      if (!c.attitudes) c.attitudes = {};
      if (c.scienceRate === undefined) c.scienceRate = 5;
      if (c.luxRate === undefined) c.luxRate = 0;
      // CONQUEST-CONTACT: legacy saves lack inGame — infer seated civs.
      if (c.inGame === undefined && !c.isBarbarian) {
        c.inGame = c.alive || (c.techs?.length ?? 0) > 0 || (c.score ?? 0) > 0;
      }
      normalizedRates(c);
    }
    const units = data.units as Unit[];
    for (const u of units) {
      if (u.veteran === undefined) u.veteran = 0;
      if (!Array.isArray(u.cargo)) u.cargo = [];
      if (u.embarkedOn === undefined) u.embarkedOn = null;
      if (u.gotoPath === undefined) u.gotoPath = null;
      // Multi-turn terrain work / standing orders (rules2): absent in older saves.
      if (u.activity === undefined) u.activity = null;
      if (u.workTurns === undefined) u.workTurns = 0;
      if (u.orders === 'work' && !u.activity) u.orders = 'none';
      // Build 2 (Civ II parity): one veteran level; air range in move points × turns.
      if ((u.veteran as number) > 1) u.veteran = 1;
      {
        const ut = UNIT_TYPES.find((t) => t.id === u.typeId);
        const maxFuel = ut?.fuel ?? 0;
        if (u.fuel === undefined || u.maxFuel !== maxFuel) {
          u.fuel = u.fuel === undefined || !u.maxFuel ? maxFuel : Math.min(maxFuel, Math.round((u.fuel / u.maxFuel) * maxFuel));
          u.maxFuel = maxFuel;
        }
        if (u.airTurns === undefined) u.airTurns = 0;
      }
      // Combat rework: per-type HP pools. Rescale legacy 10-HP units proportionally.
      const hpMax = unitTypeHp(u.typeId);
      if (u.maxHp !== hpMax) {
        const frac = u.maxHp > 0 ? Math.max(0, Math.min(1, u.hp / u.maxHp)) : 1;
        u.maxHp = hpMax;
        u.hp = Math.max(1, Math.round(hpMax * frac));
      }
    }
    // Unit support: legacy units get the nearest own city as home (null = free).
    const legacyCities = (data.cities as City[]) ?? [];
    for (const u of units) {
      if (u.homeCityId !== undefined) continue;
      const ut = UNIT_TYPES.find((t) => t.id === u.typeId);
      const own = legacyCities.filter((c) => c.civId === u.civId);
      if (!ut || ut.role === 'spy' || ut.role === 'trade' || !own.length) {
        u.homeCityId = null;
        continue;
      }
      own.sort(
        (a, b) =>
          cheb(legacyGeo, a.x, a.y, u.x, u.y) - cheb(legacyGeo, b.x, b.y, u.x, u.y) ||
          a.id - b.id
      );
      u.homeCityId = own[0]!.id;
    }
    // Carriers: older saves parked aircraft beside the carrier; put them on deck as cargo.
    for (const carrier of units) {
      const cap = UNIT_TYPES.find((t) => t.id === carrier.typeId)?.carriesAir ?? 0;
      if (!cap) continue;
      for (const u of units) {
        if (carrier.cargo.length >= cap) break;
        if (u.embarkedOn !== null || u.civId !== carrier.civId || u.x !== carrier.x || u.y !== carrier.y) continue;
        if (UNIT_TYPES.find((t) => t.id === u.typeId)?.domain !== 'air') continue;
        if ((data.cities as City[] | undefined)?.some((c) => c.x === u.x && c.y === u.y)) continue;
        carrier.cargo.push(u.id);
        u.embarkedOn = carrier.id;
      }
    }
    const cities = data.cities as City[];
    for (const c of cities) {
      if (!Array.isArray(c.queue)) c.queue = [];
      hydrateCity(c);
      if (c.pollutionLocal === undefined) c.pollutionLocal = 0;
      if (c.disorderTurns === undefined) c.disorderTurns = 0;
      // Production switch penalty: shields in old saves belong to the current item.
      if (c.shieldCat === undefined) c.shieldCat = c.production && c.shields > 0 ? prodCategory(c.production) : null;
      if (c.preSwitchShields === undefined) c.preSwitchShields = null;
    }
    // SAVE-LOAD-ENDTURN-CRASH: hydrate idle queue omitted from legacy saves
    if (!Array.isArray(data.playerProductionIdleQueue)) {
      data.playerProductionIdleQueue = [];
    }
    const map = data.map as GameMap;
    if (map?.tiles) {
      // Saves from before round worlds (no flag) stay flat.
      map.wrap = !!map.wrap;
      unpackTiles(map.tiles);
      for (const row of map.tiles) {
        for (const t of row) {
          if (t.pollution === undefined) t.pollution = false;
          if (t.hut === undefined) t.hut = false;
          if (t.rail === undefined) t.rail = false;
          if (t.terrain === 'river') {
            t.terrain = 'grassland';
            t.river = true;
          }
          if (t.riverMask === undefined) t.riverMask = 0;
          // Content update: special resources are optional (absent = none).
          if (t.special === undefined) t.special = null;
          // Ensure visibility arrays long enough for full civ roster
          while (t.visible.length < CIVS.length) t.visible.push(false);
          while (t.explored.length < CIVS.length) t.explored.push(false);
        }
      }
      computeRiverMasks(map);
    }
    const cfg = data.config as GameConfig | undefined;
    if (cfg && cfg.barbarians === undefined) cfg.barbarians = 'restless';
    // Saves from before World options: fill defaults (unknown / missing values → DEFAULT_WORLD).
    if (cfg) cfg.world = resolveWorld(cfg.world);
  }

  /** Game data format this build writes and reads (`saveVersion` in every save). */
  static readonly SAVE_VERSION = 2;
  /** The last tryLoad refused the save because a newer build wrote it. */
  static lastLoadNewer = false;

  static tryLoad(key?: string): Game | null {
    type SaveData = {
      saveVersion?: number;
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
      cameraX?: number;
      cameraY?: number;
      zoom?: number;
      playerProductionIdleQueue?: {
        cityId: number;
        finishedId: string;
        finishedName: string;
      }[];
    };
    Game.lastLoadNewer = false;
    const data = loadGame<SaveData>(key);
    if (!data || !data.config) return null;
    // LOAD-FAIL-SILENT: a save from a later build (a newer data format) is not guessed at.
    if (typeof data.saveVersion === 'number' && data.saveVersion > Game.SAVE_VERSION) {
      Game.lastLoadNewer = true;
      return null;
    }
    Game.migrateSave(data as unknown as Record<string, unknown>);
    const g = Object.create(Game.prototype) as Game;
    Object.assign(g, data);
    applyTribeNames(g.config);
    // NEXTIDLE follow-up: strip own props that shadow Game.prototype methods
    // (corrupt saves / bad merges can leave non-function own props that break dispatch)
    {
      const proto = Game.prototype as unknown as Record<string, unknown>;
      const inst = g as unknown as Record<string, unknown>;
      for (const key of Object.keys(inst)) {
        if (typeof proto[key] === 'function' && typeof inst[key] !== 'function') {
          delete inst[key];
        }
      }
    }
    // Migrate / auto-fill worked tiles for saves that predate citizen assignment
    if (g.map && g.cities) {
      for (const c of g.cities) {
        hydrateCity(c);
        ensureWorkedTiles(c, g.map);
        // INLAND-CITY-HAS-PORT-FACILITY: scrub completed Port Facility inland
        g.scrubIllegalBuildings(c);
      }
    }
    g.saveVersion = 2;
    g.rng = new RNG(data.config.seed + data.turn);
    g.selectedUnitId = null;
    g.selectedCityId = null;
    g.pendingTradeUnitId = null;
    g.pendingArrival = null;
    g.pendingRansom = null;
    g.ransomOffers = {};
    // Class-field defaults do not run on Object.create — hydrate ephemeral / optional arrays
    // NEXTIDLE-PROD-LENGTH: ensure helper assigns a real array (after shadow strip)
    g.playerProductionIdleQueue = Array.isArray(g.playerProductionIdleQueue)
      ? g.playerProductionIdleQueue
      : [];
    if (typeof g.ensurePlayerProductionIdleQueue === 'function') {
      g.ensurePlayerProductionIdleQueue();
    }
    g.playerJustDiscovered = null;
    // Diplomacy state postdates early saves: fill defaults.
    g.diplo = hydrateDiploState((data as unknown as { diplo?: unknown }).diplo);
    g.pendingDiplomacy = hydrateDiploEvents((data as unknown as { pendingDiplomacy?: unknown }).pendingDiplomacy);
    ensureDiplo(g);
    // Engine prompts postdate early saves: start empty and treat today's governments as seen.
    if (!Array.isArray(g.pendingPrompts)) g.pendingPrompts = [];
    if (!g.warming || typeof g.warming.pressure !== 'number') g.warming = { pressure: 0, events: 0 };
    if (!g.nuclearWinter || typeof g.nuclearWinter.pressure !== 'number') g.nuclearWinter = { pressure: 0, events: 0 };
    if (!g.nukeUse || typeof g.nukeUse !== 'object') g.nukeUse = {};
    if (!Array.isArray(g.casualties)) g.casualties = [];
    g.lastNuke = null;
    g.lastInvestigation = null;
    g.cityShieldsThisTurn = new Map();
    g.unitRemovals = new Map();
    g.autoWorkHalted = null;
    g.autoWorkStopLogged = new Map();
    g.landChanges = [];
    g.landChangeSeq = 0;
    if (typeof g.nextPromptId !== 'number') g.nextPromptId = 1;
    // Older saves: Philosophy's bonus counts as taken once anyone knows it.
    if (typeof g.philosophyClaimed !== 'boolean') g.philosophyClaimed = g.civs.some((c) => Array.isArray(c.techs) && c.techs.includes('philosophy'));
    if (typeof g.philosophyClaimedBy !== 'number') {
      // An older save: the first is only certain when one civ alone holds it.
      const holders = g.civs.filter((c) => Array.isArray(c.techs) && c.techs.includes('philosophy'));
      g.philosophyClaimedBy = g.philosophyClaimed && holders.length === 1 ? holders[0]!.id : null;
    }
    if (!Array.isArray(g.knownGovernments)) {
      const pc = g.civs[g.config.playerCivId];
      g.knownGovernments = pc ? availableGovernments(pc).map((x) => x.id) : [];
    }
    // UX-LOAD-ZOOM: restore persisted zoom, or clamp to fresh-start default (Tiny = 1.45)
    const savedZoom = typeof data.zoom === 'number' && Number.isFinite(data.zoom) ? data.zoom : null;
    g.zoom = Game.clampZoom(savedZoom ?? Game.defaultZoomFor(data.config));
    const hasCam =
      typeof data.cameraX === 'number' &&
      Number.isFinite(data.cameraX) &&
      typeof data.cameraY === 'number' &&
      Number.isFinite(data.cameraY);
    if (hasCam) {
      g.cameraX = data.cameraX!;
      g.cameraY = data.cameraY!;
    } else {
      g.cameraX = 0;
      g.cameraY = 0;
    }
    // LOAD-STATUS-STALE follow-up: restore history, then force ticker to a load notice.
    // Do not leave statusMessage undefined/empty (falsy → updateHUD falls back to the
    // last saved log line, e.g. "Barbarians spotted…").
    g.logEntries = Array.isArray(g.logEntries) ? g.logEntries.slice() : [];
    // LOG-TAG-STRICT: a save from before the tagged log marks its untagged lines as legacy
    // once; only those get the default-show rule. New lines stay tag-strict.
    if ((data as { logTagV?: number }).logTagV !== 1) {
      for (const e of g.logEntries) if (e && !(Array.isArray(e.civIds) && e.civIds.length)) e.legacy = true;
    }
    g.lastCombatFeedback = null;
    g.playerAttackFeedbackQueue = [];
    g.playerCityLossAlerts = [];
    g.playerLossDisbands = [];
    g.pendingWorldEvent = null;
    g.combatFeedbackSeq = 0;
    // BUY-CURRENT-RESEARCH-CRASH: a loaded game is built with Object.create, so class field
    // initialisers never run; every per-session queue must be set here (e2e checks that a
    // loaded game has every own field a new game has).
    g.lastCombatAt = null;
    g.lastBarbSpot = null;
    g.playerHutFinds = [];
    g.playerTechGains = [];
    g.techGainVia = new Map();
    g.playerConquests = [];
    g.playerSpaceArrivals = [];
    g.lastSpoils = { plunder: 0 };
    g.premadeStarts = null;
    g.endTurnLogTurn = null;
    g.cityIndex = null;
    g.foodAtTurnEnd = new Map();
    g.newlyStarving = new Set();
    g.grewTo = new Map();
    // LOG-DIPLOMACY-HISTORY-LOST: saves before treaty history know today's status but not
    // when it began — record it with no turn (the card then shows nothing, not a wrong turn).
    if (!g.treatySince || typeof g.treatySince !== 'object' || Array.isArray(g.treatySince)) {
      g.treatySince = {};
      const me = g.civs?.[g.config.playerCivId];
      if (me && Array.isArray(me.met)) {
        ensureDiplo(g);
        for (const id of me.met) if (id !== me.id) g.treatySince[id] = { rel: relationLabel(me, id), turn: null };
      }
    }
    g.statusMessage = 'Game loaded.';
    g.log('Game loaded.', 'info', undefined, [g.config.playerCivId]);
    if (typeof g.peaceTurns !== 'number') g.peaceTurns = 0;
    if (!Array.isArray(g.scoreHistory)) g.scoreHistory = [];
    if (!Array.isArray(g.lostWonders)) g.lostWonders = [];
    if (!Array.isArray(g.retiredCityNames)) g.retiredCityNames = [];
    if (!Array.isArray(g.milestones)) g.milestones = [];
    ensurePresentation(g);
    g.continuedAfterVictory = !!g.continuedAfterVictory;
    // CONQUEST-LABEL: an older save stored the player's fall (several rivals left) as a rival
    // "conquest". Re-label it a plain elimination; the stored score stays.
    {
      const v = g.victory;
      const pid = g.config.playerCivId;
      const rivals = g.civs.filter((c) => c.id !== pid && c.alive && !c.isBarbarian && c.id !== BARBARIAN_CIV_ID && c.inGame !== false).length;
      if (v && v.type === 'conquest' && v.winnerCivId !== pid && rivals >= 2) {
        const e = eliminatedResult(rivals);
        v.type = e.type;
        v.winnerCivId = e.winnerCivId;
        v.message = e.message;
      }
    }
    // SCORE-MISMATCH-POSTGAME (b204): a save from before the fix keeps a stale running score
    // beside the frozen final; the final wins everywhere.
    if (g.victory?.final && g.civs[data.config.playerCivId]) g.civs[data.config.playerCivId]!.score = g.victory.final.score;
    g.screen = g.victory && !g.continuedAfterVictory
      ? g.victory.winnerCivId === data.config.playerCivId
        ? 'victory'
        : 'defeat'
      : 'playing';
    // POSTGAME-ELIMINATION-NO-SCREEN: a save where the player already fell after playing on
    // (including ones written before this check existed) opens on the defeat screen.
    if (!g.playerEliminated || typeof g.playerEliminated !== 'object') g.playerEliminated = null;
    g.playerLastCityLost = null;
    g.checkPlayerElimination({ quiet: true });
    ensureBarbarianCiv(g);
    // Saves from before the Carthaginians/Sioux (ids 20, 21): pad with civs that never played.
    g.ensureLateCivs(false);
    while (g.cityNameIdx.length < CIVS.length) g.cityNameIdx.push(0);
    g.installRules();
    // AUTOASSIGN-FOREIGN-TILE: with the tile rules bound, tiles an older build let a city work
    // (another civ's land, another city's tile) are released everywhere first, then their
    // citizens re-placed — before any yield read releases them one city at a time.
    settleWorkedTiles(g.cities, g.map);
    for (const c of g.cities) g.refreshCityMood(c);
    // QUEUE-DUPLICATE-IMPROVEMENT: saves made before the guard (QA fgb164: El-Amarna
    // building Walls with Walls queued again) lose the duplicate / already-built entries.
    for (const c of g.cities) g.pruneProductionQueue(c);
    // BARB-CITY-NO-LABEL: saves from before `seen` existed learn the known (explored) foreign
    // cities once, so their fogged labels are not blank.
    if (!g.cities.some((c) => c.seen !== undefined)) {
      const pid = g.config.playerCivId;
      for (const c of g.cities) {
        if (c.civId !== pid && g.map.tiles[c.y]?.[c.x]?.explored[pid]) g.noteCitySeen(c);
        else c.seen = null;
      }
    }
    if (!hasCam) g.centerOnPlayer();
    else {
      g.cameraX = wrapCamX(g.map, g.cameraX);
      g.cameraY = Math.max(0, Math.min(g.map.height - 1, g.cameraY));
      // LOAD-CAMERA: a saved view of empty sea / unexplored land (QA repro153) is not
      // restored; the player lands on their active unit or capital instead.
      if (!g.cameraNearPlayer()) g.focusPlayerHome();
    }
    // FOG-FOLLOWUP: saves made before city sight became the full 5×5 (PR #112) still hold
    // the old 21-tile disc; recompute vision on load so every city's 5×5 is known at once.
    g.refreshVision();
    return g;
  }
}

void VETERAN_LABELS;
