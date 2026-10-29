export type Terrain =
  | 'ocean'
  | 'grassland'
  | 'plains'
  | 'forest'
  | 'hills'
  | 'mountains'
  | 'desert'
  | 'swamp'
  | 'tundra'
  | 'glacier'
  | 'jungle'
  | 'river';

/**
 * Map sizes. tiny..large are Epoch's quick maps; the classic_* presets are Civ II's
 * Small / Normal / Large (2,000 / 4,000 / 9,000 tiles); 'custom' uses GameConfig.customDims.
 */
export type MapSize = 'tiny' | 'small' | 'medium' | 'large' | 'classic_small' | 'classic_normal' | 'classic_large' | 'custom';
export type Difficulty = 'chieftain' | 'warlord' | 'prince' | 'king' | 'emperor' | 'deity';

export type GovernmentId =
  | 'autocracy'
  | 'monarchy'
  | 'senate'
  | 'commonwealth'
  | 'collective'
  | 'creed';

export interface GovernmentDef {
  id: GovernmentId;
  name: string;
  /** Relative corruption level (UI meter). Actual rates: corruptionBase/corruptionPerTile. */
  corruption: number;
  production: number;
  science: number;
  /** Civ-wide free units (legacy; per-city support below is what the engine uses). */
  unitSupportFree: number;
  /** Units each city supports for free before paying 1 shield each. */
  unitSupportPerCity: number;
  /** Legacy flat happy bonus (0 for all Civ II-style governments). */
  happiness: number;
  requires: string | null;
  desc: string;
  /** Flat share of trade lost to corruption in non-capital cities. */
  corruptionBase: number;
  /** Extra share lost per tile of distance to the capital. */
  corruptionPerTile: number;
  /** Max corruption share. */
  corruptionCap: number;
  /** −1 on any tile yield above 2 unless the city celebrates (Despotism-style). */
  tilePenalty: boolean;
  /** +1 trade on tiles already producing trade (Republic-style). */
  tradeBonus: boolean;
  /** Food each Settler eats from its home city. */
  settlerFood: number;
  /** Military units in a city that each calm 1 unhappy citizen (martial law). */
  martialLawMax: number;
  /** Unhappy citizens each calmed per martial-law unit. */
  martialLawEach: number;
  /** Unhappy citizens caused by each aggressive unit deployed abroad. */
  unhappyPerAggressor: number;
  /** Cities before empire size begins adding unhappiness; then 1 per `empireStep` more. */
  empireBase: number;
  empireStep: number;
  /** No citizen is ever unhappy (Creed). */
  noUnhappy?: boolean;
  /** Content-making buildings also pay tithes in gold. */
  tithes?: boolean;
  /** Celebration gains the +1 trade bonus (autocracy/monarchy/collective style rapture). */
  celebrationTrade: boolean;
  /** Celebrating cities with a food surplus grow +1 per turn (rapture growth). */
  raptureGrow: boolean;
  /** Civil disorder lasting `collapseTurns` (default 2) turns collapses the government into anarchy. */
  collapsesOnDisorder?: boolean;
  /** Turns of disorder in one city before the government collapses (Civ II Democracy 2). */
  collapseTurns?: number;
  /** Civ II ruler title (dialogs, "We Love the <title> Day"). */
  rulerTitle: string;
  /** A celebrating city ignores the tile penalty (Despotism only; never under Anarchy). */
  celebrationLiftsPenalty?: boolean;
  /** Shield waste (Civ II): flat share, per tile of distance to the capital, and cap. */
  wasteBase?: number;
  wastePerTile?: number;
  wasteCap?: number;
  /** Republic: the first aggressive unit abroad per city causes no unhappiness. */
  firstAggressorFree?: boolean;
  /** No empire-size unhappiness (Communism, Fundamentalism). */
  noEmpireUnhappy?: boolean;
  /** Units of this government only (Fanatics under Fundamentalism) cost no shield upkeep. */
  freeGovUnits?: boolean;
}

/**
 * LENDER-CITY-STARVES / LENDER-STARVES-STILL: a tile one city works out of another of its
 * civ's cities' share (absolute map coordinates). `turn`: when it was taken; `okSince`: the
 * turn since which the borrower has not needed it (TILE-PINGPONG hysteresis).
 */
export interface TileBorrow {
  from: number;
  x: number;
  y: number;
  turn?: number;
  okSince?: number;
}

export interface Tile {
  x: number;
  y: number;
  terrain: Terrain;
  /** True when a river runs through this land tile (overlay; biome stays). */
  river: boolean;
  /**
   * 4-dir river connection bitmask for overlay sprites.
   * N=1, E=2, S=4, W=8 (map neighbors). 0 if no river.
   */
  riverMask: number;
  /**
   * Downstream neighbour of a river tile: one of N=1, E=2, S=4, W=8 (the next river tile,
   * or the sea / lake at the mouth). 0 / missing = none known (a sink, a hand-painted
   * river or an old save): src/game/rivers.ts infers it from the neighbours.
   */
  riverFlow?: number;
  improvement: Improvement | null;
  road: boolean;
  /** Railroad upgrade on a road (requires Railroad tech to build). */
  rail: boolean;
  pollution: boolean;
  /** Nuclear fallout (Civ II): a separate pollution that feeds nuclear winter. Optional for old saves. */
  fallout?: boolean;
  /** Special resource id (see SPECIALS); absent/null on plain tiles. Optional for old saves. */
  special?: string | null;
  /** Tribal village ("goody hut"); popped by the first land unit to enter. */
  hut: boolean;
  visible: boolean[];
  explored: boolean[];
}

export type Improvement = 'irrigation' | 'mine' | 'fortress' | 'farmland' | 'airbase';

/** Civ II colour groups: only one civ per group takes part in a game (GEN-26). */
export type ColorGroup = 'white' | 'green' | 'blue' | 'yellow' | 'cyan' | 'orange' | 'purple' | 'red';

export interface CivDef {
  id: number;
  name: string;
  adjective: string;
  /** Default leader (the AI's leader; Epoch's historical pick). */
  leader: string;
  color: string;
  colorDark: string;
  /** Civ II male and female leaders (New Game gender choice, GEN-17/GEN-27). */
  leaderMale: string;
  leaderFemale: string;
  /** Civ II colour group (GEN-26). */
  group: ColorGroup;
}

export interface UnitType {
  id: string;
  name: string;
  domain: 'land' | 'sea' | 'air';
  attack: number;
  defense: number;
  moves: number;
  cost: number;
  requires?: string;
  settler?: boolean;
  role: 'civilian' | 'military' | 'naval' | 'air' | 'spy' | 'trade';
  /** Transport capacity for sea units */
  transport?: number;
  /** Max air range / fuel */
  fuel?: number;
  /** Coastal-only (early ships) */
  coastalOnly?: boolean;
  /** Can perform espionage */
  spy?: boolean;
  /** Trade / caravan */
  caravan?: boolean;
  /** Full-health hit points (Civ II scale: 10 / 20 / 30 / 40). Defaults to 10. */
  hp?: number;
  /** Damage dealt per won combat round (HP). Defaults to 1. */
  firepower?: number;
  /** Horse-borne unit (Spearman-type defenders get ×2 against these). */
  mounted?: boolean;
  /** Defends at ×2 against mounted attackers. */
  antiMounted?: boolean;
  /** Ignores enemy zones of control (envoys, caravans). */
  ignoreZoc?: boolean;
  /** May attack directly from a transport (Landing Corps). */
  amphibious?: boolean;
  /** City size consumed when this unit is completed (settlers). */
  popCost?: number;
  /** Once the owning civ can build this unit, this type leaves production lists. */
  obsoleteBy?: string;
  /** Every land step costs as if on a road (Explorer, Alpine Troops, Partisans). */
  allTerrainAsRoad?: boolean;
  /** Attacks ignore City Walls (Howitzer). */
  ignoreWalls?: boolean;
  /** Air unit that bombards (damages without the usual duel). */
  bombard?: boolean;
  /** One-shot: destroyed after attacking (Cruise Missile). */
  missile?: boolean;
  /** Air units that may refuel/land on this ship (Carrier). */
  carriesAir?: number;
  /** May paradrop from an own city onto land within this range (Paratroopers). */
  paradropRange?: number;
  /** Terraforms at double speed and may Transform terrain (Engineers). */
  engineer?: boolean;
  /** Defense multiplier against air attacks (Shield Cruiser). */
  antiAir?: number;
  /** Loses HP each turn away from a city (Helicopter). */
  hpDrain?: number;
  /** Sight radius in tiles (Civ II: 1 for most units; 2 for some ships, aircraft and Spies). */
  vision?: number;
  /** May attack aircraft in flight (Fighters). Other units can only attack Helicopters. */
  interceptor?: boolean;
  /** Hidden from foreign units unless one is adjacent (Submarine); attacks ships only. */
  submerged?: boolean;
  /** Reveals adjacent submarines (Destroyer, Cruiser, Shield Cruiser, Helicopter). */
  detectsSubs?: boolean;
  /** Missiles this ship may carry (Submarine). */
  carriesMissiles?: number;
  /** Nuclear warhead (Nuclear Missile): detonates on impact. */
  nuclear?: boolean;
  /** Never offered for production (legacy / barbarian-only types). */
  unbuildable?: boolean;
  /** Buildable only under this government (Civ II Fanatics: Fundamentalism). */
  govOnly?: GovernmentId;
}

export interface BuildingType {
  id: string;
  name: string;
  cost: number;
  /** Gold upkeep per turn (0 for palace / wonders). */
  maintenance: number;
  requires?: string;
  effect: string;
  wonder?: boolean;
  /** Must be built in an isCoastal city (Port Facility, etc.). */
  requiresCoast?: boolean;
  /** Wonder effect expires once the OWNER learns this tech (Civ II obsolescence). */
  obsoleteBy?: string;
  /** Spaceship part: completing it adds to the civ's ship instead of the city. */
  spacePart?: 'structure' | 'component' | 'module';
  /** Coinage / Capitalization: shields become gold each turn; never completes or appears in the city. */
  coinage?: boolean;
  /** Civ II prerequisite building in the same city (Bank needs Marketplace). */
  needs?: string;
  /** Power source (Power / Hydro / Nuclear / Solar Plant): only one per city. */
  plant?: 'power' | 'hydro' | 'nuclear' | 'solar';
}

/** Special resource on a tile (2 per land terrain + ocean fish/whales). */
export interface SpecialDef {
  id: string;
  name: string;
  terrains: Terrain[];
  food: number;
  shields: number;
  trade: number;
  /**
   * Not placed by the map generator: follows a fixed map pattern instead (Civ II's
   * grassland shields, see grassShieldAt).
   */
  patterned?: boolean;
}

/** Civ II–style spaceship under construction / in flight. */
export interface SpaceshipState {
  structure: number;
  component: number;
  module: number;
  /** Turn launched (null = still on the pad). */
  launchedTurn: number | null;
  /** Turn it arrives (null until launched). */
  arrivalTurn: number | null;
  /** Success chance locked in at launch (0..1). */
  successAtLaunch: number;
  /** Ship lost (capital captured / failed arrival). */
  lost?: boolean;
  /** City id the ship launched from (its capture loses the ship). */
  launchCityId?: number | null;
  /**
   * Kind of each SS Module in build order (Civ II: habitation, life support, solar panel).
   * Old saves omit it; modules then follow the habitation → life support → solar rotation.
   */
  moduleKinds?: SpaceModuleKind[];
  /** Kind the next completed module becomes (player choice on the Space screen). */
  nextModule?: SpaceModuleKind | null;
  /** Ship reached Alpha Centauri (score: colonists × success, VIC-09). */
  arrived?: boolean;
  /** Colonists aboard at arrival (10,000 per habitation module). */
  colonists?: number;
}

export type SpaceModuleKind = 'habitation' | 'life' | 'solar';

export interface TechDef {
  id: string;
  name: string;
  cost: number;
  requires: string[];
  unlocks: string;
  era: 'ancient' | 'classical' | 'medieval' | 'industrial' | 'modern';
  /** Civ II advance category (Civilopedia / tech tree icon). */
  category?: TechCategory;
  /** Civ II AI research value (rules.txt) and civilized(+)/militaristic(−) modifier. */
  aiValue?: number;
  civMod?: number;
}

export type TechCategory = 'military' | 'economic' | 'social' | 'academic' | 'applied';

/** Civ II has one veteran level (+50%). */
export type VeteranLevel = 0 | 1;

export interface Unit {
  id: number;
  typeId: string;
  civId: number;
  x: number;
  y: number;
  movesLeft: number;
  fortified: boolean;
  fortifyTurns: number;
  hp: number;
  maxHp: number;
  veteran: VeteranLevel;
  /**
   * Standing orders. 'work' = busy on a terrain job (see `activity`), 'explore' =
   * auto-explore, 'auto' = automated settler/engineer work.
   */
  orders: 'none' | 'fortify' | 'sentry' | 'goto' | 'sleep' | 'work' | 'explore' | 'auto';
  /** Remaining waypoints for Civ-style Goto (exclusive of current tile). */
  gotoPath: { x: number; y: number }[] | null;
  /**
   * GOTO-UNEXPLORED-WANDERS: progress of a Goto routed through unexplored land — the route's
   * length (steps) at the last turn counted, the nearest it has come to the goal, the turns in
   * a row it moved without either improving, and the turn last counted (optional; old saves
   * omit them).
   */
  gotoLen?: number;
  gotoBest?: number;
  gotoStall?: number;
  gotoTurn?: number;
  /** GOTO-SEA-WANDER: the route's length when the Goto was ordered (optional; old saves omit it). */
  gotoLen0?: number;
  /** GOTO-UNKNOWN-LANDMASS: the unexplored goal a Goto heads for when no way there is known yet
   *  (the route ends at the nearest reachable tile; arriving there gives the order up, said). */
  gotoFar?: { x: number; y: number };
  /** GOTO-ARRIVED-SHORT (b200): the tile the player sent the unit to. */
  gotoGoal?: { x: number; y: number };
  /** Cargo unit ids aboard this transport */
  cargo: number[];
  /** Transport unit id if embarked */
  embarkedOn: number | null;
  /** Air fuel remaining */
  fuel: number;
  maxFuel: number;
  /** City that pays this unit's upkeep (null = free / homeless). */
  homeCityId?: number | null;
  /** Terrain job in progress (Civ II multi-turn work). Optional for old saves. */
  activity?: TerrainJob | null;
  /** Work points this unit has put into `activity` (settlers 1/turn, engineers 2/turn). */
  workTurns?: number;
  /** ZERO-MOVES-ORDER (b222): a job ordered with no moves left starts adding work this turn number. */
  workFrom?: number;
  /** Hostile unit ids already in view when an explore/goto/sentry order was last checked. */
  knownFoes?: number[];
  /** WAKE-SPAM: the last wake-up (foe id and both positions), not repeated while unchanged. */
  lastWake?: string;
  /** Caravan: what to do on reaching its Goto city (chosen before it set out). */
  arrivalAction?: 'trade' | 'wonder' | null;
  /** Barbarian leader (Civ II): captured alone for a ransom (own type and sprite 'barbarian_leader'). */
  barbLeader?: boolean;
  /** Aircraft: whole turns ended away from a base (Civ II range in turns). Optional for old saves. */
  airTurns?: number;
  /** Moves left when Fortify / Sentry / Skip was given, and on which turn (wake restores them). */
  movesBeforeOrder?: { turn: number; moves: number } | null;
  /** Airlifted this turn (Civ II: one airlift per unit per turn arrives with no moves). */
  airliftedTurn?: number;
  /** Caravan/Freight cargo: the Civ II commodity supplied by its home city (see trade.ts). */
  commodity?: string;
}

/** Settler/Engineer terrain jobs. */
export type TerrainJob =
  | 'irrigation'
  | 'mine'
  | 'road'
  | 'rail'
  | 'fortress'
  | 'farmland'
  | 'clean'
  | 'transform'
  | 'airbase';

export interface TradeRoute {
  fromCityId: number;
  toCityId: number;
  establishedTurn: number;
  /** Commodity delivered when the route opened (optional; old saves omit it). */
  commodity?: string;
}

/** Relative offset from city center for a citizen-worked tile (center is never stored). */
export type SpecialistKind = 'entertainer' | 'taxman' | 'scientist';

export interface CitySpecialists {
  entertainer: number;
  taxman: number;
  scientist: number;
}

export interface WorkedOffset {
  dx: number;
  dy: number;
}

export interface City {
  id: number;
  name: string;
  civId: number;
  x: number;
  y: number;
  size: number;
  food: number;
  shields: number;
  production: string | null;
  buildings: string[];
  happy: number;
  content: number;
  unhappy: number;
  /** Civ II angry citizens (empire size beyond the content limit). Optional for old saves. */
  angry?: number;
  celebrating: boolean;
  /** Consecutive turns in civil disorder (unhappy > happy). Cleared whenever mood is content. */
  disorderTurns: number;
  tradeRoutes: TradeRoute[];
  /** Local pollution points this turn */
  pollutionLocal: number;
  /**
   * Citizen-worked tiles as offsets from the city center.
   * City center is always worked automatically (Civ II) and is not listed here.
   * Length is capped at `size` (one citizen per worked tile).
   * `worked.length + specialistCount ≤ size` — idle/specialist labor.
   */
  worked: WorkedOffset[];
  /** Citizens not working tiles: entertainers (+happy), taxmen (+gold), scientists (+beakers). */
  specialists: CitySpecialists;
  /**
   * TURN-REARRANGE-STARVES-CITY / CITY-NO-RETILE-AFTER-ENEMY-LEAVES: worked tiles a foreign
   * unit pushed the city's citizens off. When one is workable again the city re-optimises
   * (Game.governCity); entries go once the unit is gone (optional; old saves omit it).
   */
  displaced?: WorkedOffset[];
  /**
   * SIZE2-NOTICE-SPAM: the build (a Settler-type unit) whose "must grow to size N" notice was
   * already logged for this hold, so it is said once, not every turn (optional; old saves omit it).
   */
  popHoldNoted?: string;
  /**
   * LENDER-CITY-STARVES: tiles this city borrowed from another of its civ's cities because a
   * foreign unit blocked one of its own (Game.borrowSharedTile). Absolute map coordinates; the
   * lender takes a tile back as soon as it would starve, and every tile goes back once the
   * borrower's blocked tiles are free (optional; old saves omit it).
   */
  borrowed?: TileBorrow[];
  /** LENDER-CITY-STARVES: the turn this city last took a lent tile back (no re-borrow for a while). */
  reclaimedTurn?: number;
  /** LENDER-STARVES-3: the last turn End Turn processed this city starving (it lends nothing for a while). */
  starvedTurn?: number;
  /** Player build queue: started in order when current production completes (optional; old saves omit it). */
  queue?: string[];
  /**
   * Category the accumulated shields belong to ('unit' | 'improvement' | 'wonder');
   * null = free to switch (fresh city / just completed). Civ II switch penalty.
   */
  shieldCat?: 'unit' | 'improvement' | 'wonder' | null;
  /** Shields before a penalized category switch this turn (switching back restores them). */
  preSwitchShields?: number | null;
  /** PROD-PROMPT-EVERY-ENVOY: the unit this city last finished (null after a building). */
  lastBuilt?: string | null;
  /**
   * Set when the city lost a wonder race to another city of the same civ: its wonder
   * shields may move to an improvement without the switch penalty (once).
   */
  freeBuildingSwitch?: boolean;
  /**
   * BARB-CITY-NO-LABEL: what the human player last saw of this foreign city (owner, size,
   * turn). Fogged map labels show this, never the live state. Optional for old saves.
   */
  seen?: { civId: number; size: number; turn: number } | null;
  /** Turn the city last bought production (once per turn). */
  boughtTurn?: number;
  /**
   * BUILD-LIST-1T-AFTER-BUY: the box before this turn's purchase. The bought shields belong
   * to the bought item; switching away this turn refunds the gold and restores this box.
   */
  boughtFrom?: { prod: string; shields: number; preSwitchShields: number | null; shieldCat: City['shieldCat']; gold: number; turn: number } | null;
  /** Turn the city last completed an item (no buying that turn). */
  completedTurn?: number;
  /** Civs whose Diplomats already stole a tech here (Civ II: once per city). Optional for old saves. */
  techStolenBy?: number[];
  /** Turn this city last sent or received an airlift (Civ II: one per Airport per turn). */
  airliftTurn?: number;
  /** Barbarian-held city: the unit type that captured it (Civ II: the only unit it builds). */
  captorType?: string | null;
  /** Turn the city last sold an improvement (Civ II: one sale per city per turn). */
  soldTurn?: number;
  /** Size at which the player was last warned that growth is capped (Aqueduct / Sewer). */
  capWarnedSize?: number;
}

export type TreatyKind = 'peace' | 'war' | 'alliance' | 'ceasefire';

export interface AttitudeMap {
  [civId: number]: number; // -100..100
}

export interface CivState {
  id: number;
  /** MAP-20: this revolution ends on an Oedo year (missing: fixed length, old saves). */
  anarchyOedo?: boolean;
  /** Turns of anarchy this revolution lasts (for the Order restored line). */
  anarchyLength?: number;
  /** Leader is a woman (GEN-17 titles). Missing (old saves) = the civ's default leader. */
  leaderFemale?: boolean;
  /** Player's own government titles (GEN-19), by government id ('anarchy' too). */
  customTitles?: Partial<Record<string, string>>;
  gold: number;
  science: number;
  /** 0–10 tenths of trade to science. scienceRate + luxRate ≤ 10; remainder is tax (gold). */
  scienceRate: number;
  /** 0–10 tenths of trade to luxuries (happy citizens). */
  luxRate: number;
  techs: string[];
  researching: string | null;
  researchProgress: number;
  met: number[];
  atWar: number[];
  alliances: number[];
  ceasefires: { id: number; turns: number }[];
  embassies: number[];
  /** WONDER-EMBASSY-LOST: embassies granted only by Marco Polo / the UN; they close with the wonder. */
  wonderEmbassies?: number[];
  attitudes: AttitudeMap;
  government: GovernmentId;
  pendingGovernment: GovernmentId | null;
  anarchyTurns: number;
  alive: boolean;
  score: number;
  isBarbarian?: boolean;
  /**
   * True if this civ was seated into the game (player or picked AI opponent).
   * Roster fillers left inactive at setup stay false so they do not affect conquest.
   */
  inGame?: boolean;
  /** Spaceship parts / flight (space race). Optional for old saves. */
  space?: SpaceshipState;
  /** Multi-step research goal: the engine picks the next prerequisite on completion. */
  researchGoal?: string | null;
  /** Future Technology levels learned (Civ II Future Tech 1, 2, 3 …). */
  futureTechs?: number;
  /** CHT-15 Edit King: leader name set in the editor (missing = the civ's own leader). */
  leaderName?: string;
}

export type Relation = 'peace' | 'war' | 'alliance' | 'ceasefire' | 'unknown';

/**
 * Civ II–style barbarian activity. Off = never spawn (Epoch extra); Villages only =
 * no uprisings, but villages may still release barbarians (Civ II's lowest level).
 */
export type BarbarianLevel = 'off' | 'villages' | 'sedentary' | 'restless' | 'raging';

export const BARBARIAN_LEVEL_LABELS: Record<BarbarianLevel, string> = {
  off: 'Off',
  villages: 'Villages only',
  sedentary: 'Sedentary',
  restless: 'Restless',
  raging: 'Raging',
};

/** Civ II–style world-shaping parameters (New Game → World). */
export type LandMass = 'small' | 'normal' | 'large';
export type LandForm = 'archipelago' | 'varied' | 'continents' | 'pangaea';
export type Climate = 'arid' | 'normal' | 'wet';
export type Temperature = 'cool' | 'temperate' | 'warm';
/** Planet age in billions of years: young = rugged, old = eroded. */
export type WorldAge = 3 | 4 | 5;

export interface WorldOptions {
  landmass: LandMass;
  landform: LandForm;
  climate: Climate;
  temperature: Temperature;
  age: WorldAge;
}

/** New Game picks; 'random' is resolved with game.rng when the world is made. */
export type WorldChoice = { [K in keyof WorldOptions]: WorldOptions[K] | 'random' };

export const DEFAULT_WORLD: WorldOptions = {
  landmass: 'normal',
  landform: 'varied',
  climate: 'normal',
  temperature: 'temperate',
  age: 4,
};

export interface GameConfig {
  mapSize: MapSize;
  difficulty: Difficulty;
  playerCivId: number;
  seed: number;
  /** Number of AI civilizations. Default 3. Cap: min(7, playable−1). */
  opponents?: number;
  /** Barbarian activity. Default restless. */
  barbarians?: BarbarianLevel;
  /**
   * World shape (land mass, land form, climate, temperature, age). Missing = DEFAULT_WORLD
   * (old saves). New games store the resolved values (never 'random').
   */
  world?: Partial<WorldChoice>;
  /** Player's leader name (New Game); missing = the civ's leader for the chosen gender. */
  leaderName?: string;
  /** Player leads as a woman (Civ II gender choice: female leader and titles). */
  leaderFemale?: boolean;
  /** Custom tribe name and adjective for the player's civ (GEN-19; blank = the civ's own). */
  tribeName?: string;
  tribeAdjective?: string;
  /** Custom government titles for the player (GEN-19), by government id. */
  customTitles?: Partial<Record<string, string>>;
  /** GEN-01 / MAP-16: start on this premade world (dropped once the map is built). */
  premade?: import('./premade').PremadeWorld;
  /** Name of the premade world this game started on. */
  premadeName?: string;
  /** Player's city art style (GEN-20); missing = the civ's Civ II default. */
  cityStyle?: 'bronze' | 'classical' | 'fareast' | 'medieval';
  /**
   * Opponents picked on New Game (GEN-13). Seats not listed are filled at random,
   * one civ per colour group. Missing = all random.
   */
  opponentCivs?: number[];
  /** Custom map size (MAP-04): width × height when mapSize is 'custom'. */
  customDims?: { w: number; h: number };
  scenario?: string;
  /**
   * Cheat mode was switched on at some point (Civ II Ctrl+K). Sticky: the game is
   * marked "cheated" for scoring/Hall of Fame even after cheats are turned off.
   */
  cheated?: boolean;
  rules?: { simplifiedCombat?: boolean; [k: string]: boolean | undefined };
  /** CHT-16 Scenario Parameters (end year, turn limit, calendar, tech paradigm…); missing = defaults. */
  scenarioParams?: import('./editors').ScenarioParams;
  /** CHT-18 Rules editor: this game's unit / improvement stat overrides (re-applied on load). */
  ruleOverrides?: import('./editors').RuleOverrides;
  /** CHT-17 Map editor: start positions painted on this map (saved with Save Map). */
  mapStarts?: { x: number; y: number }[];
}

export interface GameLogEntry {
  turn: number;
  text: string;
  kind: 'info' | 'combat' | 'diplomacy' | 'tech' | 'city' | 'victory' | 'spy' | 'pollution';
  /** Map tile the event happened on (optional; old saves / global events omit it). */
  x?: number;
  y?: number;
  /** City the event concerns (optional). */
  cityId?: number;
  /**
   * Civs involved (combat: [attacker, defender]; capture: [captor, old owner];
   * pillage: [pillager, tile owner]). The turn report shows every entry whose
   * `civIds` includes the player. Optional (old saves / non-combat events omit it).
   */
  civIds?: number[];
  /**
   * 'work': a finished terrain job of the player's workers (the turn report groups them).
   * 'world': a global world event with no map position (global warming and its warning,
   * nuclear winter): the turn report and the notification stack always show it.
   * 'told': the player already saw it as it happened (a toast for their own answer to a
   * prompt, e.g. a barbarian ultimatum); the next turn report does not repeat it as new.
   */
  tag?: 'work' | 'world' | 'told';
  /**
   * LOG-FOG-ALLOWLIST: the event's map tile was in the player's view when it happened
   * (combat and destruction seen there). Optional; old saves omit it.
   */
  seen?: boolean;
  /** LOG-FOG-ALLOWLIST: a message type that is never someone else's news ('hut'). */
  type?: 'hut';
  /** Loaded from a save made before log lines carried civ tags (pre-#132): default-show applies. */
  legacy?: boolean;
}

/**
 * A yes/no question the engine wants the UI to put to the player (Civ II pop-ups).
 * The UI renders `game.pendingPrompts` and answers with `game.resolvePrompt(id, accept, choice?)`.
 * Persisted with the save.
 */
export interface EnginePrompt {
  id: number;
  turn: number;
  /** 'revolution': a newly learned tech unlocked one or more governments. */
  kind: 'revolution';
  /** Short heading, e.g. "Revolution?". */
  title: string;
  /** Body text, e.g. "Our scholars have mastered Monarchy. Start a revolution?" */
  text: string;
  /** Governments newly available (best first); `resolvePrompt(id, true, gov)` picks one. */
  governments: GovernmentId[];
  /** Tech that unlocked them (null if unknown). */
  techId: string | null;
  /** How the tech came (b219 GOV-PROMPT-MASTERED): 'bought', 'traded'…; absent = researched. */
  techVia?: string;
}

/** Where a log event happened: a tile, a city or a unit (anything with x/y). */
export type LogAt = { x: number; y: number; cityId?: number } | null | undefined;

export type Screen =
  | 'title'
  | 'newgame'
  | 'playing'
  | 'city'
  | 'tech'
  | 'diplomacy'
  | 'victory'
  | 'defeat'
  | 'advisors'
  | 'gov'
  | 'pedia';

export interface VictoryInfo {
  /** 'retired': the player retired early (Game > Retire, VIC-20). */
  type: 'conquest' | 'science' | 'wonder' | 'score' | 'retired' | 'eliminated';
  /** CONQUEST-LABEL: -1 for 'eliminated' (the player fell with several rivals left: no winner). */
  winnerCivId: number;
  message: string;
  /** Final standings (score / time victory), best first. */
  scores?: { civId: number; score: number }[];
  /** The player's final Civ II score, rating and title (set when the game ends). */
  final?: FinalScore;
  /**
   * SPACE-DEFEAT-NO-FINAL-SAVE: the game-over state was written to the autosave ring once
   * ('result' when the game ended, 'eliminated' when the player then fell after playing on).
   */
  finalSaved?: 'result' | 'eliminated';
}

/** One entry of the game's timeline (end screen). */
export interface Milestone {
  turn: number;
  year: number;
  kind: 'city' | 'wonder' | 'war' | 'peace' | 'space' | 'fall' | 'end';
  text: string;
  civIds: number[];
}

/** Player's final tally (end screen, Hall of Fame). `breakdown` is a victory.ts ScoreBreakdown. */
export interface FinalScore {
  score: number;
  /** Civilization Rating % (VIC-13). */
  rating: number;
  /** Ruler epithet from the rating (VIC-14). */
  title: string;
  breakdown: {
    happy: number;
    content: number;
    unhappy: number;
    specialists: number;
    citizenPts: number;
    wonders: number;
    wonderPts: number;
    futureTechs: number;
    futurePts: number;
    peaceTurns: number;
    peacePts: number;
    pollutedTiles: number;
    pollutionPts: number;
    colonists: number;
    spacePts: number;
    barbarians: BarbarianLevel;
    barbarianPts: number;
    total: number;
  };
  /** Domination bonus used instead of the normal score (0 when not used). */
  conquestBonus: number;
  turn: number;
  year: number;
}

/**
 * Civ II playable roster: ids 0..18 and 20..21 (Carthaginians, Sioux) + Barbarians (19,
 * non-playable). The two late civs sit after the Barbarians so save ids never moved.
 * City roof art sheet still has 4 tint columns — renderers use civId % 4.
 */
export const BARBARIAN_CIV_ID = 19;

/**
 * AI opponents on New Game: Civ II seats 3..7 civilizations including the player
 * (one per colour group), so 2..6 opponents (GEN-09).
 */
export const MAX_OPPONENTS = 6;
export const MIN_OPPONENTS = 2;

export const MAP_DIMS: Record<MapSize, { w: number; h: number }> = {
  tiny: { w: 20, h: 16 },
  small: { w: 32, h: 24 },
  medium: { w: 48, h: 36 },
  large: { w: 64, h: 48 },
  // Civ II presets (MAP-04): Small 2,000, Normal 4,000, Large 9,000 tiles.
  classic_small: { w: 50, h: 40 },
  classic_normal: { w: 80, h: 50 },
  classic_large: { w: 120, h: 75 },
  // Placeholder; a custom game stores its own size in GameConfig.customDims.
  custom: { w: 60, h: 40 },
};

/** Civ II custom map limits: 1,000..10,000 tiles, each side 20..250. */
export const CUSTOM_MAP_LIMITS = { minArea: 1000, maxArea: 10000, minSide: 20, maxSide: 250 };

/** Why a custom size is refused ('' when it is fine). */
export function customMapError(w: number, h: number): string {
  const L = CUSTOM_MAP_LIMITS;
  if (!Number.isInteger(w) || !Number.isInteger(h)) return 'Width and height must be whole numbers.';
  if (w < L.minSide || h < L.minSide || w > L.maxSide || h > L.maxSide) return `Each side must be ${L.minSide}–${L.maxSide} tiles.`;
  const a = w * h;
  if (a < L.minArea || a > L.maxArea) return `Area must be ${L.minArea.toLocaleString('en-US')}–${L.maxArea.toLocaleString('en-US')} tiles (now ${a.toLocaleString('en-US')}).`;
  return '';
}

/** Width/height for a game's map size (custom games use their stored dims when valid). */
export function mapDims(size: MapSize, custom?: { w: number; h: number } | null): { w: number; h: number } {
  if (size === 'custom' && custom && !customMapError(custom.w, custom.h)) return { w: custom.w, h: custom.h };
  return MAP_DIMS[size] ?? MAP_DIMS.small;
}

export const CIVS: CivDef[] = [
  { id: 0, name: 'Romans', adjective: 'Roman', leader: 'Caesar', color: '#60a8fc', colorDark: '#284b74', leaderMale: 'Caesar', leaderFemale: 'Livia', group: 'white' },
  { id: 1, name: 'Egyptians', adjective: 'Egyptian', leader: 'Cleopatra', color: '#f0b400', colorDark: '#6e5100', leaderMale: 'Ramesses', leaderFemale: 'Cleopatra', group: 'yellow' },
  { id: 2, name: 'Chinese', adjective: 'Chinese', leader: 'Mao', color: '#f00018', colorDark: '#6e0005', leaderMale: 'Mao', leaderFemale: 'Wu Zhao', group: 'cyan' },
  { id: 3, name: 'Greeks', adjective: 'Greek', leader: 'Alexander', color: '#6cf0fc', colorDark: '#2e6e74', leaderMale: 'Alexander', leaderFemale: 'Hippolyta', group: 'orange' },
  { id: 4, name: 'Americans', adjective: 'American', leader: 'Lincoln', color: '#48549c', colorDark: '#1c2245', leaderMale: 'Lincoln', leaderFemale: 'Eleanor Roosevelt', group: 'cyan' },
  { id: 5, name: 'Aztecs', adjective: 'Aztec', leader: 'Montezuma', color: '#f07830', colorDark: '#6e3410', leaderMale: 'Montezuma', leaderFemale: 'Nazca', group: 'yellow' },
  { id: 6, name: 'Babylonians', adjective: 'Babylonian', leader: 'Hammurabi', color: '#9c7860', colorDark: '#453428', leaderMale: 'Hammurabi', leaderFemale: 'Ishtari', group: 'green' },
  { id: 7, name: 'English', adjective: 'English', leader: 'Elizabeth', color: '#b4a8cc', colorDark: '#514b5d', leaderMale: 'Henry VIII', leaderFemale: 'Elizabeth', group: 'orange' },
  { id: 8, name: 'French', adjective: 'French', leader: 'Napoleon', color: '#846cfc', colorDark: '#392e74', leaderMale: 'Napoleon', leaderFemale: 'Joan of Arc', group: 'blue' },
  { id: 9, name: 'Germans', adjective: 'German', leader: 'Frederick', color: '#6c6c6c', colorDark: '#2e2e2e', leaderMale: 'Frederick', leaderFemale: 'Maria Theresa', group: 'blue' },
  { id: 10, name: 'Indians', adjective: 'Indian', leader: 'Gandhi', color: '#e4a890', colorDark: '#684b3f', leaderMale: 'Gandhi', leaderFemale: 'Indira Gandhi', group: 'purple' },
  { id: 11, name: 'Japanese', adjective: 'Japanese', leader: 'Tokugawa', color: '#fc609c', colorDark: '#742845', leaderMale: 'Tokugawa', leaderFemale: 'Amaterasu', group: 'green' },
  { id: 12, name: 'Mongols', adjective: 'Mongol', leader: 'Genghis Khan', color: '#607818', colorDark: '#283405', leaderMale: 'Genghis Khan', leaderFemale: 'Bortei', group: 'purple' },
  { id: 13, name: 'Persians', adjective: 'Persian', leader: 'Xerxes', color: '#a860b4', colorDark: '#4b2851', leaderMale: 'Xerxes', leaderFemale: 'Scheherazade', group: 'cyan' },
  { id: 14, name: 'Russians', adjective: 'Russian', leader: 'Catherine', color: '#e4e4d8', colorDark: '#686863', leaderMale: 'Lenin', leaderFemale: 'Catherine', group: 'white' },
  { id: 15, name: 'Spanish', adjective: 'Spanish', leader: 'Philip II', color: '#fcf030', colorDark: '#746e10', leaderMale: 'Philip II', leaderFemale: 'Isabella', group: 'yellow' },
  { id: 16, name: 'Zulus', adjective: 'Zulu', leader: 'Shaka', color: '#a8e478', colorDark: '#4b6834', leaderMale: 'Shaka', leaderFemale: 'Shakala', group: 'green' },
  { id: 17, name: 'Vikings', adjective: 'Viking', leader: 'Canute', color: '#489c90', colorDark: '#1c453f', leaderMale: 'Canute', leaderFemale: 'Gunnhild', group: 'blue' },
  { id: 18, name: 'Celts', adjective: 'Celtic', leader: 'Brennus', color: '#48b460', colorDark: '#1c5128', leaderMale: 'Brennus', leaderFemale: 'Boadicea', group: 'white' },
  { id: 19, name: 'Barbarians', adjective: 'Barbarian', leader: 'Attila', color: '#78543c', colorDark: '#342216', leaderMale: 'Attila', leaderFemale: 'Attila', group: 'red' },
  // Civ II's 20th and 21st tribes, added after the Barbarians so older ids never move.
  { id: 20, name: 'Carthaginians', adjective: 'Carthaginian', leader: 'Hannibal', color: '#cc3c78', colorDark: '#5d1634', leaderMale: 'Hannibal', leaderFemale: 'Dido', group: 'orange' },
  { id: 21, name: 'Sioux', adjective: 'Sioux', leader: 'Sitting Bull', color: '#cc5448', colorDark: '#5d221c', leaderMale: 'Sitting Bull', leaderFemale: 'Sacajawea', group: 'purple' },
];

/** Playable civilizations (excludes Barbarians). */
export const PLAYABLE_CIVS: CivDef[] = CIVS.filter((c) => c.id !== BARBARIAN_CIV_ID);

/**
 * MAP-20: every 4th turn is an "Oedo year" (Civ II): anarchy ends and scheduled
 * barbarian raids arrive only then.
 */
export function isOedoYear(turn: number): boolean {
  return turn % 4 === 0;
}

/** Stock tribe names, so a custom tribe (GEN-19) never leaks into the next game. */
const STOCK_TRIBES = CIVS.map((c) => ({ name: c.name, adjective: c.adjective }));

/**
 * GEN-19: the player's custom tribe name / adjective replace the civ's own for this game
 * (every screen reads CIVS[id].name). Resets all other civs to stock first.
 */
export function applyTribeNames(config: { playerCivId: number; tribeName?: string; tribeAdjective?: string }): void {
  CIVS.forEach((c, i) => {
    c.name = STOCK_TRIBES[i]!.name;
    c.adjective = STOCK_TRIBES[i]!.adjective;
  });
  const c = CIVS[config.playerCivId];
  if (!c) return;
  const name = config.tribeName?.trim().slice(0, 24);
  const adj = config.tribeAdjective?.trim().slice(0, 24);
  if (name) c.name = name;
  if (adj) c.adjective = adj;
  else if (name) c.adjective = name;
}

export const PLAYABLE_CIV_COUNT = PLAYABLE_CIVS.length;

export function maxOpponents(): number {
  return Math.min(MAX_OPPONENTS, PLAYABLE_CIV_COUNT - 1);
}


/**
 * Unit roster. Combat follows Civ II-style rounds: each round the loser loses
 * HP equal to the winner's firepower (see combat.ts). `hp` is the full-health pool
 * (10 / 20 / 30 / 40 as in Civ II), so a firepower-1 fight lasts 10+ rounds. A/D/Mv mirror the classic ladder with original names.
 */
export const UNIT_TYPES: UnitType[] = [
  // Civ II unit table (A/D/M, HP, FP, cost, prerequisite). Epoch names differ for some units.
  { id: 'settler', name: 'Settler', domain: 'land', attack: 0, defense: 1, moves: 1, hp: 20, firepower: 1, cost: 30, settler: true, role: 'civilian', popCost: 1 },
  { id: 'engineers', name: 'Engineers', domain: 'land', attack: 0, defense: 2, moves: 2, hp: 20, firepower: 1, cost: 40, requires: 'explosives', settler: true, engineer: true, role: 'civilian', popCost: 1 },
  { id: 'explorer', name: 'Explorer', domain: 'land', attack: 0, defense: 1, moves: 1, hp: 10, firepower: 1, cost: 30, requires: 'seafaring', role: 'civilian', ignoreZoc: true, allTerrainAsRoad: true, obsoleteBy: 'partisan' },
  { id: 'warrior', name: 'Warrior', domain: 'land', attack: 1, defense: 1, moves: 1, hp: 10, firepower: 1, cost: 10, role: 'military', obsoleteBy: 'pikeman' },
  { id: 'archer', name: 'Archer', domain: 'land', attack: 3, defense: 2, moves: 1, hp: 10, firepower: 1, cost: 30, requires: 'warrior_code', role: 'military', obsoleteBy: 'musketman' },
  { id: 'spearman', name: 'Spearman', domain: 'land', attack: 1, defense: 2, moves: 1, hp: 10, firepower: 1, cost: 20, requires: 'bronze_working', role: 'military', obsoleteBy: 'pikeman' },
  { id: 'pikeman', name: 'Pikeman', domain: 'land', attack: 1, defense: 2, moves: 1, hp: 10, firepower: 1, cost: 20, requires: 'feudalism', role: 'military', antiMounted: true, obsoleteBy: 'musketman' },
  { id: 'horseman', name: 'Horseman', domain: 'land', attack: 2, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 20, requires: 'horseback_riding', role: 'military', mounted: true, obsoleteBy: 'knight' },
  { id: 'chariot', name: 'Chariot', domain: 'land', attack: 3, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 30, requires: 'the_wheel', role: 'military', mounted: true, obsoleteBy: 'elephant' },
  { id: 'elephant', name: 'War Elephant', domain: 'land', attack: 4, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 40, requires: 'polytheism', role: 'military', mounted: true, obsoleteBy: 'crusader' },
  { id: 'swordsman', name: 'Legion', domain: 'land', attack: 4, defense: 2, moves: 1, hp: 10, firepower: 1, cost: 40, requires: 'iron_working', role: 'military', obsoleteBy: 'musketman' },
  // Legacy Epoch unit (no Civ II counterpart; id 'swordsman' is Civ II's Legion and shows that name): kept for old saves, never built.
  { id: 'legion', name: 'Legion', domain: 'land', attack: 5, defense: 2, moves: 1, hp: 10, firepower: 1, cost: 40, requires: 'the_republic', role: 'military', obsoleteBy: 'musketman', unbuildable: true },
  { id: 'catapult', name: 'Catapult', domain: 'land', attack: 6, defense: 1, moves: 1, hp: 10, firepower: 1, cost: 40, requires: 'mathematics', role: 'military', obsoleteBy: 'cannon' },
  { id: 'knight', name: 'Knight', domain: 'land', attack: 4, defense: 2, moves: 2, hp: 10, firepower: 1, cost: 40, requires: 'chivalry', role: 'military', mounted: true, obsoleteBy: 'dragoons' },
  { id: 'crusader', name: 'Crusader', domain: 'land', attack: 5, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 40, requires: 'monotheism', role: 'military', mounted: true, obsoleteBy: 'dragoons' },
  { id: 'musketman', name: 'Musketman', domain: 'land', attack: 3, defense: 3, moves: 1, hp: 20, firepower: 1, cost: 30, requires: 'gunpowder', role: 'military', obsoleteBy: 'rifleman' },
  { id: 'dragoons', name: 'Dragoons', domain: 'land', attack: 5, defense: 2, moves: 2, hp: 20, firepower: 1, cost: 50, requires: 'leadership', role: 'military', mounted: true, obsoleteBy: 'cavalry' },
  { id: 'cannon', name: 'Cannon', domain: 'land', attack: 8, defense: 1, moves: 1, hp: 20, firepower: 1, cost: 40, requires: 'metallurgy', role: 'military', obsoleteBy: 'artillery' },
  { id: 'rifleman', name: 'Rifleman', domain: 'land', attack: 5, defense: 4, moves: 1, hp: 20, firepower: 1, cost: 40, requires: 'conscription', role: 'military' },
  { id: 'cavalry', name: 'Cavalry', domain: 'land', attack: 8, defense: 3, moves: 2, hp: 20, firepower: 1, cost: 60, requires: 'tactics', role: 'military', mounted: true, obsoleteBy: 'armor' },
  { id: 'alpine', name: 'Alpine Troops', domain: 'land', attack: 5, defense: 5, moves: 1, hp: 20, firepower: 1, cost: 50, requires: 'tactics', role: 'military', allTerrainAsRoad: true },
  { id: 'partisan', name: 'Partisan', domain: 'land', attack: 4, defense: 4, moves: 1, hp: 20, firepower: 1, cost: 50, requires: 'guerrilla_warfare', role: 'military', ignoreZoc: true, allTerrainAsRoad: true },
  { id: 'artillery', name: 'Artillery', domain: 'land', attack: 10, defense: 1, moves: 1, hp: 20, firepower: 2, cost: 50, requires: 'machine_tools', role: 'military', obsoleteBy: 'howitzer' },
  // Legacy Epoch unit (Civ II has only Armor): kept for old saves and fixtures, never built.
  { id: 'tank', name: 'Tank', domain: 'land', attack: 10, defense: 5, moves: 3, hp: 30, firepower: 1, cost: 80, requires: 'automobile', role: 'military', obsoleteBy: 'armor', unbuildable: true },
  { id: 'armor', name: 'Armor', domain: 'land', attack: 10, defense: 5, moves: 3, hp: 30, firepower: 1, cost: 80, requires: 'mobile_warfare', role: 'military' },
  { id: 'mech_inf', name: 'Mech. Infantry', domain: 'land', attack: 6, defense: 6, moves: 3, hp: 30, firepower: 1, cost: 50, requires: 'labor_union', role: 'military' },
  { id: 'paratroopers', name: 'Paratroopers', domain: 'land', attack: 6, defense: 4, moves: 1, hp: 20, firepower: 1, cost: 60, requires: 'combined_arms', role: 'military', paradropRange: 10 },
  { id: 'howitzer', name: 'Howitzer', domain: 'land', attack: 12, defense: 2, moves: 2, hp: 30, firepower: 2, cost: 70, requires: 'robotics', role: 'military', ignoreWalls: true },
  // Naval
  { id: 'trireme', name: 'Trireme', domain: 'sea', attack: 1, defense: 1, moves: 3, hp: 10, firepower: 1, cost: 40, requires: 'map_making', role: 'naval', transport: 2, coastalOnly: true, obsoleteBy: 'caravel' },
  { id: 'caravel', name: 'Caravel', domain: 'sea', attack: 2, defense: 1, moves: 3, hp: 10, firepower: 1, cost: 40, requires: 'navigation', role: 'naval', transport: 3, obsoleteBy: 'galleon' },
  { id: 'galleon', name: 'Galleon', domain: 'sea', attack: 0, defense: 2, moves: 4, hp: 20, firepower: 1, cost: 40, requires: 'magnetism', role: 'naval', transport: 4, obsoleteBy: 'transport_ship' },
  { id: 'frigate', name: 'Frigate', domain: 'sea', attack: 4, defense: 2, moves: 4, hp: 20, firepower: 1, cost: 50, requires: 'magnetism', role: 'naval', transport: 2, obsoleteBy: 'ironclad' },
  { id: 'ironclad', name: 'Ironclad', domain: 'sea', attack: 4, defense: 4, moves: 4, hp: 30, firepower: 1, cost: 60, requires: 'steam_engine', role: 'naval', obsoleteBy: 'destroyer' },
  { id: 'destroyer', name: 'Destroyer', domain: 'sea', attack: 4, defense: 4, moves: 6, hp: 30, firepower: 1, cost: 60, requires: 'electricity', role: 'naval', vision: 2, detectsSubs: true },
  { id: 'transport_ship', name: 'Transport', domain: 'sea', attack: 0, defense: 3, moves: 5, hp: 30, firepower: 1, cost: 50, requires: 'industrialization', role: 'naval', transport: 8 },
  { id: 'cruiser', name: 'Cruiser', domain: 'sea', attack: 6, defense: 6, moves: 5, hp: 30, firepower: 2, cost: 80, requires: 'steel', role: 'naval', obsoleteBy: 'shield_cruiser', vision: 2, detectsSubs: true },
  { id: 'submarine', name: 'Submarine', domain: 'sea', attack: 10, defense: 2, moves: 3, hp: 30, firepower: 2, cost: 60, requires: 'combustion', role: 'naval', vision: 2, submerged: true, carriesMissiles: 8 },
  { id: 'battleship', name: 'Battleship', domain: 'sea', attack: 12, defense: 12, moves: 4, hp: 40, firepower: 2, cost: 160, requires: 'automobile', role: 'naval', transport: 0, vision: 2 },
  { id: 'shield_cruiser', name: 'Shield Cruiser', domain: 'sea', attack: 8, defense: 8, moves: 5, hp: 30, firepower: 2, cost: 100, requires: 'rocketry', role: 'naval', antiAir: 5, vision: 2, detectsSubs: true },
  { id: 'carrier', name: 'Carrier', domain: 'sea', attack: 1, defense: 9, moves: 5, hp: 40, firepower: 2, cost: 160, requires: 'advanced_flight', role: 'naval', carriesAir: 8, vision: 2 },
  // Air. `fuel` is the range in move points: moves × turns aloft (Civ II: Fighters 1 turn,
  // Bombers 2). An aircraft must end its last turn aloft in an own city, airbase or carrier.
  { id: 'fighter', name: 'Fighter', domain: 'air', attack: 4, defense: 3, moves: 10, hp: 20, firepower: 2, cost: 60, requires: 'flight', role: 'air', fuel: 10, interceptor: true, obsoleteBy: 'stealth_fighter' },
  { id: 'bomber', name: 'Bomber', domain: 'air', attack: 12, defense: 1, moves: 8, hp: 20, firepower: 2, cost: 120, requires: 'advanced_flight', role: 'air', fuel: 16, bombard: true, obsoleteBy: 'stealth_bomber' },
  { id: 'helicopter', name: 'Helicopter', domain: 'air', attack: 10, defense: 3, moves: 6, hp: 20, firepower: 2, cost: 100, requires: 'combined_arms', role: 'air', hpDrain: 2, detectsSubs: true },
  { id: 'cruise_missile', name: 'Cruise Missile', domain: 'air', attack: 18, defense: 0, moves: 12, hp: 10, firepower: 3, cost: 60, requires: 'rocketry', role: 'air', fuel: 12, missile: true },
  { id: 'nuclear_msl', name: 'Nuclear Missile', domain: 'air', attack: 99, defense: 0, moves: 16, hp: 10, firepower: 1, cost: 160, requires: 'rocketry', role: 'air', fuel: 16, missile: true, nuclear: true },
  { id: 'stealth_fighter', name: 'Stealth Fighter', domain: 'air', attack: 8, defense: 4, moves: 14, hp: 20, firepower: 2, cost: 80, requires: 'stealth', role: 'air', fuel: 14, interceptor: true },
  { id: 'stealth_bomber', name: 'Stealth Bomber', domain: 'air', attack: 14, defense: 5, moves: 12, hp: 20, firepower: 2, cost: 160, requires: 'stealth', role: 'air', fuel: 24, bombard: true },
  // Espionage & trade
  { id: 'envoy', name: 'Envoy', domain: 'land', attack: 0, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 30, requires: 'writing', role: 'spy', spy: true, ignoreZoc: true, obsoleteBy: 'agent' },
  { id: 'agent', name: 'Agent', domain: 'land', attack: 0, defense: 0, moves: 3, hp: 10, firepower: 1, cost: 30, requires: 'espionage', role: 'spy', spy: true, ignoreZoc: true, vision: 2 },
  { id: 'marines', name: 'Landing Corps', domain: 'land', attack: 8, defense: 5, moves: 1, hp: 20, firepower: 1, cost: 60, requires: 'amphibious_warfare', role: 'military', amphibious: true },
  { id: 'caravan', name: 'Caravan', domain: 'land', attack: 0, defense: 1, moves: 1, hp: 10, firepower: 1, cost: 50, requires: 'trade', role: 'trade', caravan: true, ignoreZoc: true, obsoleteBy: 'freight' },
  { id: 'freight', name: 'Freight', domain: 'land', attack: 0, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 50, requires: 'the_corporation', role: 'trade', caravan: true, ignoreZoc: true },
  // Barbarian-only (Civ II): travels with raiders, captured alone for a ransom. Never built.
  { id: 'barbarian_leader', name: 'Barbarian Leader', domain: 'land', attack: 0, defense: 0, moves: 1, hp: 10, firepower: 1, cost: 0, role: 'civilian', unbuildable: true },
  // Civ II Fanatics: Fundamentalism only, no shield upkeep there. Art: TODO(art) — renders with the Partisan sprite for now.
  { id: 'fanatics', name: 'Fanatics', domain: 'land', attack: 4, defense: 4, moves: 1, hp: 20, firepower: 1, cost: 20, requires: 'fundamentalism', role: 'military', govOnly: 'creed' },
];

export const BUILDINGS: BuildingType[] = [
  { id: 'granary', name: 'Granary', cost: 60, maintenance: 1, requires: 'pottery', effect: 'Keeps 50% of stored food when the city grows' },
  { id: 'barracks', name: 'Barracks', cost: 40, maintenance: 1, effect: 'New units start veteran (land units); units here fully heal each turn' },
  { id: 'library', name: 'Library', cost: 80, maintenance: 1, requires: 'writing', effect: '+50% science' },
  { id: 'marketplace', name: 'Marketplace', cost: 80, maintenance: 1, requires: 'currency', effect: '+50% tax and luxury' },
  { id: 'temple', name: 'Temple', cost: 40, maintenance: 1, requires: 'ceremonial_burial', effect: '1 unhappy becomes content (2 with Mysticism); the Oracle doubles it' },
  { id: 'walls', name: 'Walls', cost: 80, maintenance: 0, requires: 'masonry', effect: 'Triples defense vs land attacks; no stack loss' },
  { id: 'aqueduct', name: 'Aqueduct', cost: 80, maintenance: 2, requires: 'construction', effect: 'City may grow past 8' },
  { id: 'sewer', name: 'Sewer System', cost: 120, maintenance: 2, requires: 'sanitation', effect: 'City may grow past 16 (needs Aqueduct)', needs: 'aqueduct' },
  { id: 'clinic', name: 'Gene Clinic', cost: 120, maintenance: 2, requires: 'genetic_engineering', effect: '+1 food; −1 unhappy' },
  { id: 'atomics_lab', name: 'Atomics Lab', cost: 140, maintenance: 3, requires: 'nuclear_fission', effect: '+2 science' },
  { id: 'colosseum', name: 'Colosseum', cost: 100, maintenance: 4, requires: 'construction', effect: '3 unhappy become content (4 with Electronics)' },
  { id: 'cathedral', name: 'Cathedral', cost: 120, maintenance: 3, requires: 'monotheism', effect: '3 unhappy become content (+1 with Theology, −1 with Communism)' },
  { id: 'university', name: 'University', cost: 160, maintenance: 3, requires: 'university', effect: '+50% science (needs Library)', needs: 'library' },
  { id: 'bank', name: 'Bank', cost: 120, maintenance: 3, requires: 'banking', effect: '+50% tax and luxury (needs Marketplace)', needs: 'marketplace' },
  { id: 'factory', name: 'Factory', cost: 200, maintenance: 4, requires: 'industrialization', effect: '+25% shields; pollutes' },
  { id: 'power_plant', name: 'Power Plant', cost: 160, maintenance: 4, requires: 'refining', effect: '+25% shields with a Factory (+25% more with a Manufacturing Plant); pollutes', needs: 'factory', plant: 'power' },
  { id: 'recycling', name: 'Recycling Center', cost: 200, maintenance: 2, requires: 'recycling', effect: 'Cuts city pollution' },
  { id: 'airport', name: 'Airport', cost: 160, maintenance: 3, requires: 'radio', effect: 'Build/rebase air units' },
  { id: 'port', name: 'Port Facility', cost: 80, maintenance: 3, requires: 'amphibious_warfare', effect: 'Coastal: build ships faster', requiresCoast: true },
  { id: 'police', name: 'Police Station', cost: 60, maintenance: 2, requires: 'communism', effect: 'Each unit abroad causes 1 less unhappy citizen (The Republic / Democracy)' },
  { id: 'coastal_defense', name: 'Coastal Battery', cost: 80, maintenance: 1, requires: 'metallurgy', effect: 'Doubles defense vs ships', requiresCoast: true },
  { id: 'sam_battery', name: 'Flak Battery', cost: 100, maintenance: 2, requires: 'rocketry', effect: 'Doubles defense vs air' },
  { id: 'sdi', name: 'SDI Defense', cost: 200, maintenance: 4, requires: 'laser', effect: 'Destroys nuclear missiles aimed within 3 tiles; doubles defense vs missiles' },
  { id: 'courthouse', name: 'Courthouse', cost: 80, maintenance: 1, requires: 'code_of_laws', effect: 'Halves corruption and waste; +1 happy under Democracy' },
  { id: 'coinage', name: 'Coinage', cost: 0, maintenance: 0, requires: 'the_corporation', coinage: true, effect: 'Converts the city\'s shields into gold every turn (never completes)' },
  { id: 'palace', name: 'Palace', cost: 100, maintenance: 0, requires: 'masonry', effect: 'Capital: no corruption or waste here; elsewhere they grow with distance. Building it moves the capital.' },
  // Regular improvements added for the full Civ II ladder
  { id: 'harbor', name: 'Harbor', cost: 60, maintenance: 1, requires: 'seafaring', effect: '+1 food on worked ocean tiles', requiresCoast: true },
  { id: 'stock_exchange', name: 'Stock Exchange', cost: 160, maintenance: 4, requires: 'economics', effect: '+50% tax and luxury (needs Bank)', needs: 'bank' },
  { id: 'research_lab', name: 'Research Lab', cost: 160, maintenance: 3, requires: 'computers', effect: '+50% science (needs University)', needs: 'university' },
  { id: 'mass_transit', name: 'Mass Transit', cost: 160, maintenance: 4, requires: 'mass_production', effect: 'No pollution from population' },
  { id: 'offshore_platform', name: 'Offshore Platform', cost: 160, maintenance: 3, requires: 'miniaturization', effect: '+1 shield on worked ocean tiles', requiresCoast: true },
  { id: 'mfg_plant', name: 'Manufacturing Plant', cost: 320, maintenance: 6, requires: 'robotics', effect: '+25% shields (needs Factory); pollutes', needs: 'factory' },
  // Civ II power sources (one per city; each needs a Factory). Art: generic building icon for now.
  { id: 'hydro_plant', name: 'Hydro Plant', cost: 240, maintenance: 4, requires: 'electronics', effect: 'As Power Plant, and halves factory pollution', needs: 'factory', plant: 'hydro' },
  { id: 'nuclear_plant', name: 'Nuclear Plant', cost: 160, maintenance: 2, requires: 'nuclear_power', effect: 'As Power Plant, and halves factory pollution', needs: 'factory', plant: 'nuclear' },
  { id: 'solar_plant', name: 'Solar Plant', cost: 320, maintenance: 4, requires: 'environmentalism', effect: 'As Power Plant with no factory pollution; slows global warming', needs: 'factory', plant: 'solar' },
  // Civ II late-game improvements (build3).
  { id: 'supermarket', name: 'Supermarket', cost: 80, maintenance: 3, requires: 'refrigeration', effect: 'Farmland tiles give +50% food (the city tile counts as farmland)' },
  { id: 'superhighways', name: 'Superhighways', cost: 200, maintenance: 5, requires: 'automobile', effect: '+50% trade on road and railroad tiles (not farmland); +50% trade route income' },
  // Spaceship parts (need the Epoch Spire built somewhere in the world)
  { id: 'ss_structure', name: 'Space Truss', cost: 80, maintenance: 0, requires: 'space_flight', effect: 'Spaceship frame (max 39): connects 1 per drive component and 2 per module', spacePart: 'structure' },
  { id: 'ss_component', name: 'Drive Component', cost: 160, maintenance: 0, requires: 'plastics', effect: 'Spaceship drive (max 16): alternately thrust and fuel; each pair cuts flight time', spacePart: 'component' },
  { id: 'ss_module', name: 'Habitat Module', cost: 320, maintenance: 0, requires: 'superconductor', effect: 'Spaceship module (max 12): habitation (10,000 colonists), life support or solar panel', spacePart: 'module' },
  // ---- Wonders (one per world). Effects implemented in wonders.ts / economy / game. ----
  { id: 'oracle', name: 'Oracle of Epochs', cost: 300, maintenance: 0, requires: 'mysticism', effect: 'Wonder: doubles the effect of your Temples', wonder: true, obsoleteBy: 'theology' },
  { id: 'colossus', name: 'Colossus of Dawn', cost: 200, maintenance: 0, requires: 'bronze_working', effect: 'Wonder: +1 trade on every tile already producing trade in its city', wonder: true, obsoleteBy: 'flight' },
  { id: 'great_library', name: 'Archive of Ages', cost: 300, maintenance: 0, requires: 'literacy', effect: 'Wonder: learn any advance already known by two or more civilizations you have met', wonder: true, obsoleteBy: 'electricity' },
  { id: 'hanging_gardens', name: 'Sky Gardens', cost: 200, maintenance: 0, requires: 'pottery', effect: 'Wonder: +1 content in all your cities (+3 in its own city)', wonder: true, obsoleteBy: 'railroad' },
  { id: 'sun_temple', name: 'Sun Temple', cost: 400, maintenance: 0, requires: 'theology', effect: 'Wonder: 2 unhappy become content in every city on its continent', wonder: true },
  { id: 'ironworks', name: 'Ironworks', cost: 300, maintenance: 0, requires: 'engineering', effect: 'Wonder: +1 shield on every tile worked by its city', wonder: true, obsoleteBy: 'industrialization' },
  { id: 'apollo', name: 'Epoch Spire', cost: 600, maintenance: 0, requires: 'space_flight', effect: 'Wonder: opens the space race for every civ with Space Flight; every civ sees every city', wonder: true },
  { id: 'manhattan', name: 'Manhattan Project', cost: 600, maintenance: 0, requires: 'nuclear_fission', effect: 'Wonder: every civ with Rocketry may build Nuclear Missiles', wonder: true },
  { id: 'pyramids', name: 'Terraces of Toil', cost: 200, maintenance: 0, requires: 'masonry', effect: 'Wonder: +25% shields in host city', wonder: true },
  { id: 'great_wall', name: 'Rampart of Ages', cost: 300, maintenance: 0, requires: 'masonry', effect: 'Wonder: acts as Walls in all your cities; ×2 defense vs barbarians', wonder: true, obsoleteBy: 'metallurgy' },
  { id: 'lighthouse', name: 'Beacon of the Straits', cost: 200, maintenance: 0, requires: 'map_making', effect: 'Wonder: Triremes sail open ocean; new ships veteran; +1 move for ships', wonder: true, obsoleteBy: 'magnetism' },
  { id: 'marco_polo', name: 'Caravanserai of Envoys', cost: 200, maintenance: 0, requires: 'trade', effect: 'Wonder: embassy with every civilization', wonder: true, obsoleteBy: 'communism' },
  { id: 'crossroads', name: 'Crossroads Bazaar', cost: 320, maintenance: 0, requires: 'banking', effect: 'Wonder: trade route revenue doubled in all your cities', wonder: true },
  { id: 'copernicus', name: 'Star Vault', cost: 300, maintenance: 0, requires: 'astronomy', effect: 'Wonder: +50% science in host city', wonder: true },
  { id: 'sun_tzu', name: 'Drillfield of the Strategist', cost: 300, maintenance: 0, requires: 'feudalism', effect: 'Wonder: new land units are veterans in all your cities', wonder: true, obsoleteBy: 'mobile_warfare' },
  { id: 'michelangelo', name: 'Choir of Vaults', cost: 400, maintenance: 0, requires: 'monotheism', effect: 'Wonder: counts as a Cathedral in every city', wonder: true },
  { id: 'leonardo', name: 'Tinker\'s Workshop', cost: 400, maintenance: 0, requires: 'invention', effect: 'Wonder: upgrades one obsolete unit each turn', wonder: true, obsoleteBy: 'automobile' },
  { id: 'shakespeare', name: 'Grand Playhouse', cost: 300, maintenance: 0, requires: 'medicine', effect: 'Wonder: no unhappy citizens in host city', wonder: true },
  { id: 'newton', name: 'Orrery of Laws', cost: 400, maintenance: 0, requires: 'theory_of_gravity', effect: 'Wonder: +100% science in host city', wonder: true },
  { id: 'adam_smith', name: 'Counting House of Plenty', cost: 400, maintenance: 0, requires: 'economics', effect: 'Wonder: pays the upkeep of every 1-gold building', wonder: true },
  { id: 'darwin', name: 'Voyage of Origins', cost: 400, maintenance: 0, requires: 'railroad', effect: 'Wonder: grants two free advances on completion', wonder: true },
  { id: 'liberty', name: 'Hall of Free Assembly', cost: 400, maintenance: 0, requires: 'democracy', effect: 'Wonder: adopt any government, even one not yet discovered; revolutions last 1 turn', wonder: true },
  { id: 'suffrage', name: 'Suffrage Monument', cost: 600, maintenance: 0, requires: 'industrialization', effect: 'Wonder: counts as a Police Station in every city', wonder: true },
  { id: 'hoover', name: 'Great Turbine Dam', cost: 600, maintenance: 0, requires: 'electronics', effect: 'Wonder: Power Plant effect in all your cities on its continent (no plant pollution)', wonder: true },
  { id: 'cure', name: 'Panacea Institute', cost: 600, maintenance: 0, requires: 'genetic_engineering', effect: 'Wonder: +1 happy citizen in all your cities', wonder: true },
  { id: 'seti', name: 'Listening Array', cost: 600, maintenance: 0, requires: 'computers', effect: 'Wonder: +50% science in all your cities', wonder: true },
  // Civ II wonders with original names (build3): Magellan's Expedition, Eiffel Tower, United Nations.
  { id: 'magellan', name: 'Horizon Fleet', cost: 400, maintenance: 0, requires: 'navigation', effect: 'Wonder: +2 moves for all your ships', wonder: true },
  { id: 'eiffel', name: 'Iron Lattice Tower', cost: 300, maintenance: 0, requires: 'steam_engine', effect: 'Wonder: other civilizations think better of you; your reputation recovers fully and twice as fast', wonder: true },
  { id: 'united_nations', name: 'Council of Nations', cost: 600, maintenance: 0, requires: 'communism', effect: 'Wonder: embassy with every civilization; enemies pressed to make peace; a Democracy’s Senate is only half as binding', wonder: true },
  { id: 'verdant', name: 'Verdant Accord', cost: 600, maintenance: 0, requires: 'environmentalism', effect: 'Wonder: halves pollution in your cities and scrubs one polluted tile per turn', wonder: true },
];

export const TECHS: TechDef[] = [
  { id: 'alphabet', name: 'Alphabet', cost: 11, requires: [], unlocks: 'Code of Laws / Writing / Map Making', era: 'ancient' },
  { id: 'bronze_working', name: 'Bronze Working', cost: 11, requires: [], unlocks: 'Spearman / Colossus of Dawn', era: 'ancient' },
  { id: 'ceremonial_burial', name: 'Ceremonial Burial', cost: 11, requires: [], unlocks: 'Temple', era: 'ancient' },
  { id: 'horseback_riding', name: 'Horseback Riding', cost: 11, requires: [], unlocks: 'Horseman', era: 'ancient' },
  { id: 'masonry', name: 'Masonry', cost: 11, requires: [], unlocks: 'Palace / Walls / Terraces of Toil / Rampart of Ages', era: 'ancient' },
  { id: 'pottery', name: 'Pottery', cost: 11, requires: [], unlocks: 'Granary / Sky Gardens', era: 'ancient' },
  { id: 'warrior_code', name: 'Warrior Code', cost: 11, requires: [], unlocks: 'Archer', era: 'ancient' },
  { id: 'code_of_laws', name: 'Code of Laws', cost: 24, requires: ['alphabet'], unlocks: 'Courthouse', era: 'ancient' },
  { id: 'map_making', name: 'Map Making', cost: 24, requires: ['alphabet'], unlocks: 'Trireme / Beacon of the Straits', era: 'ancient' },
  { id: 'writing', name: 'Writing', cost: 24, requires: ['alphabet'], unlocks: 'Library / Envoy', era: 'ancient' },
  { id: 'mysticism', name: 'Mysticism', cost: 24, requires: ['ceremonial_burial'], unlocks: 'Oracle of Epochs; Temples calm 2', era: 'ancient' },
  { id: 'currency', name: 'Currency', cost: 24, requires: ['bronze_working'], unlocks: 'Marketplace', era: 'ancient' },
  { id: 'the_wheel', name: 'The Wheel', cost: 24, requires: ['horseback_riding'], unlocks: 'Roads / Chariot', era: 'ancient' },
  { id: 'polytheism', name: 'Polytheism', cost: 24, requires: ['ceremonial_burial', 'horseback_riding'], unlocks: 'War Elephant', era: 'ancient' },
  { id: 'iron_working', name: 'Iron Working', cost: 48, requires: ['bronze_working', 'warrior_code'], unlocks: 'Legion', era: 'classical' },
  { id: 'mathematics', name: 'Mathematics', cost: 48, requires: ['alphabet', 'masonry'], unlocks: 'Catapult', era: 'classical' },
  { id: 'construction', name: 'Construction', cost: 54, requires: ['currency', 'masonry'], unlocks: 'Aqueduct / Colosseum', era: 'classical' },
  { id: 'literacy', name: 'Literacy', cost: 54, requires: ['code_of_laws', 'writing'], unlocks: 'Archive of Ages', era: 'classical' },
  { id: 'monarchy', name: 'Monarchy', cost: 54, requires: ['ceremonial_burial', 'code_of_laws'], unlocks: 'Monarchy government', era: 'classical' },
  { id: 'trade', name: 'Trade', cost: 54, requires: ['code_of_laws', 'currency'], unlocks: 'Caravan / Caravanserai of Envoys', era: 'classical' },
  { id: 'seafaring', name: 'Seafaring', cost: 54, requires: ['map_making', 'pottery'], unlocks: 'Explorer / Harbor; Triremes sail open ocean', era: 'classical' },
  { id: 'astronomy', name: 'Astronomy', cost: 54, requires: ['mathematics', 'mysticism'], unlocks: 'Star Vault', era: 'classical' },
  { id: 'the_republic', name: 'The Republic', cost: 60, requires: ['code_of_laws', 'literacy'], unlocks: 'The Republic government', era: 'classical' },
  { id: 'philosophy', name: 'Philosophy', cost: 60, requires: ['literacy', 'mysticism'], unlocks: 'First civilization to learn it gains a free advance', era: 'classical' },
  { id: 'feudalism', name: 'Feudalism', cost: 88, requires: ['monarchy', 'warrior_code'], unlocks: 'Pikeman / Drillfield of the Strategist', era: 'medieval' },
  { id: 'bridge_building', name: 'Bridge Building', cost: 88, requires: ['construction', 'iron_working'], unlocks: 'Roads across rivers', era: 'medieval' },
  { id: 'engineering', name: 'Engineering', cost: 88, requires: ['construction', 'the_wheel'], unlocks: 'Ironworks', era: 'medieval' },
  { id: 'navigation', name: 'Navigation', cost: 88, requires: ['astronomy', 'seafaring'], unlocks: 'Caravel', era: 'medieval' },
  { id: 'banking', name: 'Banking', cost: 94, requires: ['the_republic', 'trade'], unlocks: 'Bank / Crossroads Bazaar', era: 'medieval' },
  { id: 'medicine', name: 'Medicine', cost: 94, requires: ['philosophy', 'trade'], unlocks: 'Grand Playhouse', era: 'medieval' },
  { id: 'university', name: 'University', cost: 94, requires: ['mathematics', 'philosophy'], unlocks: 'University building', era: 'medieval' },
  { id: 'monotheism', name: 'Monotheism', cost: 94, requires: ['philosophy', 'polytheism'], unlocks: 'Crusader / Cathedral / Choir of Vaults', era: 'medieval' },
  { id: 'invention', name: 'Invention', cost: 94, requires: ['engineering', 'literacy'], unlocks: 'Tinker\'s Workshop', era: 'medieval' },
  { id: 'chivalry', name: 'Chivalry', cost: 94, requires: ['feudalism', 'horseback_riding'], unlocks: 'Knight', era: 'medieval' },
  { id: 'physics', name: 'Physics', cost: 94, requires: ['literacy', 'navigation'], unlocks: 'Steam Engine / Magnetism', era: 'medieval' },
  { id: 'theology', name: 'Theology', cost: 100, requires: ['feudalism', 'monotheism'], unlocks: 'Sun Temple; Cathedrals calm 1 more; Oracle obsolete', era: 'medieval' },
  { id: 'democracy', name: 'Democracy', cost: 130, requires: ['banking', 'invention'], unlocks: 'Democracy government / Hall of Free Assembly', era: 'industrial' },
  { id: 'economics', name: 'Economics', cost: 130, requires: ['banking', 'university'], unlocks: 'Stock Exchange / Counting House of Plenty', era: 'industrial' },
  { id: 'sanitation', name: 'Sanitation', cost: 130, requires: ['engineering', 'medicine'], unlocks: 'Sewer System (grow past 16)', era: 'industrial' },
  { id: 'steam_engine', name: 'Steam Engine', cost: 130, requires: ['invention', 'physics'], unlocks: 'Ironclad', era: 'industrial' },
  { id: 'chemistry', name: 'Chemistry', cost: 130, requires: ['medicine', 'university'], unlocks: 'Refining / Explosives', era: 'industrial' },
  { id: 'magnetism', name: 'Magnetism', cost: 130, requires: ['iron_working', 'physics'], unlocks: 'Frigate / Galleon', era: 'industrial' },
  { id: 'theory_of_gravity', name: 'Theory of Gravity', cost: 130, requires: ['astronomy', 'university'], unlocks: 'Orrery of Laws', era: 'industrial' },
  { id: 'gunpowder', name: 'Gunpowder', cost: 130, requires: ['invention', 'iron_working'], unlocks: 'Musketman', era: 'industrial' },
  { id: 'railroad', name: 'Railroad', cost: 136, requires: ['bridge_building', 'steam_engine'], unlocks: 'Railroads / Voyage of Origins', era: 'industrial' },
  { id: 'atomic_theory', name: 'Atomic Theory', cost: 136, requires: ['physics', 'theory_of_gravity'], unlocks: 'Electricity / Nuclear Fission', era: 'industrial' },
  { id: 'explosives', name: 'Explosives', cost: 136, requires: ['chemistry', 'gunpowder'], unlocks: 'Engineers (transform terrain)', era: 'industrial' },
  { id: 'leadership', name: 'Leadership', cost: 136, requires: ['chivalry', 'gunpowder'], unlocks: 'Dragoons', era: 'industrial' },
  { id: 'metallurgy', name: 'Metallurgy', cost: 136, requires: ['gunpowder', 'university'], unlocks: 'Cannon / Coastal Battery', era: 'industrial' },
  { id: 'industrialization', name: 'Industrialization', cost: 142, requires: ['banking', 'railroad'], unlocks: 'Factory / Transport / Suffrage Monument; Ironworks obsolete', era: 'industrial' },
  { id: 'conscription', name: 'Conscription', cost: 142, requires: ['democracy', 'metallurgy'], unlocks: 'Rifleman', era: 'industrial' },
  { id: 'electricity', name: 'Electricity', cost: 142, requires: ['magnetism', 'metallurgy'], unlocks: 'Destroyer; Archive of Ages obsolete', era: 'industrial' },
  { id: 'communism', name: 'Communism', cost: 148, requires: ['industrialization', 'philosophy'], unlocks: 'Communism government / Police Station; Cathedrals calm 1 less', era: 'industrial' },
  { id: 'the_corporation', name: 'The Corporation', cost: 148, requires: ['economics', 'industrialization'], unlocks: 'Freight / Coinage', era: 'industrial' },
  { id: 'steel', name: 'Steel', cost: 148, requires: ['electricity', 'industrialization'], unlocks: 'Cruiser', era: 'industrial' },
  { id: 'refrigeration', name: 'Refrigeration', cost: 148, requires: ['electricity', 'sanitation'], unlocks: 'Farmland (+2 food on irrigated land)', era: 'industrial' },
  { id: 'tactics', name: 'Tactics', cost: 148, requires: ['conscription', 'leadership'], unlocks: 'Cavalry / Alpine Troops', era: 'industrial' },
  { id: 'fundamentalism', name: 'Fundamentalism', cost: 148, requires: ['conscription', 'monotheism'], unlocks: 'Fundamentalism government / Fanatics', era: 'industrial' },
  { id: 'espionage', name: 'Espionage', cost: 154, requires: ['communism', 'democracy'], unlocks: 'Agent', era: 'industrial' },
  { id: 'genetic_engineering', name: 'Genetic Engineering', cost: 204, requires: ['medicine', 'the_corporation'], unlocks: 'Gene Clinic / Panacea Institute', era: 'modern' },
  { id: 'electronics', name: 'Electronics', cost: 204, requires: ['the_corporation', 'electricity'], unlocks: 'Hydro Plant / Great Turbine Dam; Colosseums calm 1 more', era: 'modern' },
  { id: 'guerrilla_warfare', name: 'Guerrilla Warfare', cost: 204, requires: ['communism', 'tactics'], unlocks: 'Partisan', era: 'modern' },
  { id: 'refining', name: 'Refining', cost: 204, requires: ['chemistry', 'the_corporation'], unlocks: 'Power Plant', era: 'modern' },
  { id: 'machine_tools', name: 'Machine Tools', cost: 204, requires: ['steel', 'tactics'], unlocks: 'Artillery', era: 'modern' },
  { id: 'amphibious_warfare', name: 'Amphibious Warfare', cost: 204, requires: ['navigation', 'tactics'], unlocks: 'Landing Corps / Port Facility', era: 'modern' },
  { id: 'combustion', name: 'Combustion', cost: 210, requires: ['explosives', 'refining'], unlocks: 'Submarine', era: 'modern' },
  { id: 'miniaturization', name: 'Miniaturization', cost: 210, requires: ['electronics', 'machine_tools'], unlocks: 'Offshore Platform', era: 'modern' },
  { id: 'automobile', name: 'Automobile', cost: 216, requires: ['combustion', 'steel'], unlocks: 'Tank / Battleship', era: 'modern' },
  { id: 'flight', name: 'Flight', cost: 216, requires: ['combustion', 'theory_of_gravity'], unlocks: 'Fighter; Colossus of Dawn obsolete', era: 'modern' },
  { id: 'mass_production', name: 'Mass Production', cost: 222, requires: ['automobile', 'the_corporation'], unlocks: 'Mass Transit', era: 'modern' },
  { id: 'radio', name: 'Radio', cost: 222, requires: ['electricity', 'flight'], unlocks: 'Airport', era: 'modern' },
  { id: 'mobile_warfare', name: 'Mobile Warfare', cost: 222, requires: ['automobile', 'tactics'], unlocks: 'Armor', era: 'modern' },
  { id: 'recycling', name: 'Recycling', cost: 228, requires: ['democracy', 'mass_production'], unlocks: 'Recycling Center', era: 'modern' },
  { id: 'computers', name: 'Computers', cost: 228, requires: ['mass_production', 'miniaturization'], unlocks: 'Research Lab / Listening Array', era: 'modern' },
  { id: 'nuclear_fission', name: 'Nuclear Fission', cost: 228, requires: ['atomic_theory', 'mass_production'], unlocks: 'Atomics Lab', era: 'modern' },
  { id: 'labor_union', name: 'Labor Union', cost: 228, requires: ['guerrilla_warfare', 'mass_production'], unlocks: 'Mech. Infantry', era: 'modern' },
  { id: 'advanced_flight', name: 'Advanced Flight', cost: 228, requires: ['machine_tools', 'radio'], unlocks: 'Bomber / Carrier', era: 'modern' },
  { id: 'robotics', name: 'Robotics', cost: 234, requires: ['computers', 'mobile_warfare'], unlocks: 'Howitzer / Manufacturing Plant', era: 'modern' },
  { id: 'nuclear_power', name: 'Nuclear Power', cost: 234, requires: ['electronics', 'nuclear_fission'], unlocks: 'Nuclear Plant; ships +1 move', era: 'modern' },
  { id: 'combined_arms', name: 'Combined Arms', cost: 234, requires: ['advanced_flight', 'mobile_warfare'], unlocks: 'Paratroopers / Helicopter', era: 'modern' },
  { id: 'rocketry', name: 'Rocketry', cost: 234, requires: ['advanced_flight', 'electronics'], unlocks: 'Shield Cruiser / Cruise Missile / Nuclear Missile / Flak Battery', era: 'modern' },
  { id: 'laser', name: 'Laser', cost: 240, requires: ['mass_production', 'nuclear_power'], unlocks: 'Superconductor', era: 'modern' },
  { id: 'space_flight', name: 'Space Flight', cost: 240, requires: ['computers', 'rocketry'], unlocks: 'Epoch Spire / Space Truss', era: 'modern' },
  { id: 'environmentalism', name: 'Environmentalism', cost: 246, requires: ['recycling', 'space_flight'], unlocks: 'Solar Plant / Verdant Accord; −50% pollution', era: 'modern' },
  { id: 'plastics', name: 'Plastics', cost: 246, requires: ['refining', 'space_flight'], unlocks: 'Drive Component; more population pollution', era: 'modern' },
  { id: 'superconductor', name: 'Superconductor', cost: 252, requires: ['laser', 'plastics'], unlocks: 'Habitat Module', era: 'modern' },
  { id: 'stealth', name: 'Stealth', cost: 258, requires: ['robotics', 'superconductor'], unlocks: 'Stealth Fighter / Stealth Bomber', era: 'modern' },
  { id: 'fusion_power', name: 'Fusion Power', cost: 258, requires: ['nuclear_power', 'superconductor'], unlocks: 'Spaceship flights 2 turns shorter, +10% success', era: 'modern' },
  { id: 'future_tech', name: 'Future Technology', cost: 264, requires: ['fusion_power', 'recycling'], unlocks: 'Repeatable: Future Tech 1, 2, 3 … (+5 score each)', era: 'modern' },
];

/**
 * Research pacing: later eras cost more beakers (Civ II-style rising costs).
 * Tuned with scripts/sim/batch.ts so AI leaders reach the industrial era
 * around turn 200 on a small map. Applied once to the table above.
 */
export const TECH_ERA_COST_SCALE: Record<TechDef['era'], number> = {
  ancient: 1,
  classical: 1.6,
  medieval: 2.3,
  industrial: 3.2,
  modern: 4.2,
};
for (const t of TECHS) t.cost = Math.round(t.cost * TECH_ERA_COST_SCALE[t.era]);

/** Civ II advance category, AI value and civilized/militaristic modifier (rules.txt, via the spec table). */
export const TECH_META: Record<string, [TechCategory, number, number]> = {
  advanced_flight: ['applied', 4, -2],
  alphabet: ['academic', 5, 1],
  amphibious_warfare: ['military', 3, -2],
  astronomy: ['academic', 4, 1],
  atomic_theory: ['academic', 4, -1],
  automobile: ['applied', 6, -1],
  banking: ['economic', 4, 1],
  bridge_building: ['applied', 4, 0],
  bronze_working: ['applied', 6, -1],
  ceremonial_burial: ['social', 5, 0],
  chemistry: ['academic', 5, -1],
  chivalry: ['military', 4, -2],
  code_of_laws: ['social', 4, 1],
  combined_arms: ['military', 5, -1],
  combustion: ['applied', 5, -1],
  communism: ['social', 5, 0],
  computers: ['applied', 4, 1],
  conscription: ['military', 7, -1],
  construction: ['applied', 4, 0],
  the_corporation: ['economic', 4, 0],
  currency: ['economic', 4, 1],
  democracy: ['social', 5, 1],
  economics: ['economic', 4, 1],
  electricity: ['applied', 4, 0],
  electronics: ['applied', 4, 1],
  engineering: ['applied', 4, 0],
  environmentalism: ['social', 3, 1],
  espionage: ['military', 2, -1],
  explosives: ['applied', 5, 0],
  feudalism: ['military', 4, -1],
  flight: ['applied', 4, -1],
  fundamentalism: ['social', 3, -2],
  fusion_power: ['academic', 3, 0],
  future_tech: ['academic', 1, 0],
  genetic_engineering: ['academic', 3, 2],
  guerrilla_warfare: ['military', 4, 1],
  gunpowder: ['military', 8, -2],
  horseback_riding: ['military', 4, -1],
  industrialization: ['economic', 6, 0],
  invention: ['applied', 6, 0],
  iron_working: ['applied', 5, -1],
  labor_union: ['social', 4, -1],
  laser: ['academic', 4, 0],
  leadership: ['military', 5, -1],
  literacy: ['academic', 5, 2],
  machine_tools: ['applied', 4, -2],
  magnetism: ['academic', 4, -1],
  map_making: ['economic', 6, -1],
  masonry: ['applied', 4, 1],
  mass_production: ['applied', 5, 0],
  mathematics: ['academic', 4, -1],
  medicine: ['economic', 4, 0],
  metallurgy: ['military', 6, -2],
  miniaturization: ['applied', 4, 1],
  mobile_warfare: ['military', 8, -1],
  monarchy: ['social', 5, 1],
  monotheism: ['social', 5, 1],
  mysticism: ['social', 4, 0],
  navigation: ['economic', 6, -1],
  nuclear_fission: ['academic', 6, -2],
  nuclear_power: ['academic', 3, 0],
  philosophy: ['social', 6, 1],
  physics: ['academic', 4, -1],
  plastics: ['applied', 4, 1],
  polytheism: ['social', 4, 0],
  pottery: ['economic', 4, 1],
  radio: ['applied', 5, -1],
  railroad: ['economic', 6, 0],
  recycling: ['social', 2, 1],
  refining: ['applied', 4, 0],
  refrigeration: ['economic', 3, 1],
  the_republic: ['social', 5, 1],
  robotics: ['military', 5, -2],
  rocketry: ['military', 6, -2],
  sanitation: ['economic', 4, 2],
  seafaring: ['economic', 4, 1],
  space_flight: ['academic', 4, 1],
  stealth: ['military', 3, -2],
  steam_engine: ['academic', 4, -1],
  steel: ['applied', 4, -1],
  superconductor: ['academic', 4, 1],
  tactics: ['military', 6, -1],
  theology: ['social', 3, 2],
  theory_of_gravity: ['academic', 4, 0],
  trade: ['economic', 4, 2],
  university: ['academic', 5, 1],
  warrior_code: ['military', 4, -1],
  the_wheel: ['applied', 4, -1],
  writing: ['academic', 4, 2],
};
for (const t of TECHS) {
  const m = TECH_META[t.id];
  if (m) [t.category, t.aiValue, t.civMod] = m;
}

// TER-03 (tune): Civ II terrain defence — Hills x2, Mountains x3, Forest/Jungle/Swamp x1.5, River +50%.
export const TERRAIN_YIELD: Record<
  Terrain,
  { food: number; shields: number; trade: number; moveCost: number; defense: number }
> = {
  ocean: { food: 1, shields: 0, trade: 2, moveCost: 99, defense: 1 },
  grassland: { food: 2, shields: 0, trade: 0, moveCost: 1, defense: 1 },
  plains: { food: 1, shields: 1, trade: 0, moveCost: 1, defense: 1 },
  forest: { food: 1, shields: 2, trade: 0, moveCost: 2, defense: 1.5 },
  hills: { food: 1, shields: 0, trade: 0, moveCost: 2, defense: 2 },
  mountains: { food: 0, shields: 1, trade: 0, moveCost: 3, defense: 3 },
  desert: { food: 0, shields: 1, trade: 0, moveCost: 1, defense: 1 },
  swamp: { food: 1, shields: 0, trade: 0, moveCost: 2, defense: 1.5 },
  tundra: { food: 1, shields: 0, trade: 0, moveCost: 1, defense: 1 },
  glacier: { food: 0, shields: 0, trade: 0, moveCost: 2, defense: 1 },
  jungle: { food: 1, shields: 0, trade: 0, moveCost: 2, defense: 1.5 },
  river: { food: 2, shields: 0, trade: 2, moveCost: 1, defense: 1.5 },
};

/** A river on a land tile adds this much trade (Civ II); the Civilopedia reads it too. */
export const RIVER_TRADE = 1;

/** Human-readable terrain names (pedia, tile info). */
export const TERRAIN_NAMES: Record<Terrain, string> = {
  ocean: 'Ocean',
  grassland: 'Grassland',
  plains: 'Plains',
  forest: 'Forest',
  hills: 'Hills',
  mountains: 'Mountains',
  desert: 'Desert',
  swamp: 'Swamp',
  tundra: 'Tundra',
  glacier: 'Glacier',
  jungle: 'Jungle',
  river: 'River',
};

/**
 * Special resources — two per land terrain plus Fish/Whales at sea (Civ II layout,
 * original selection). Yields ADD to the terrain's base yield.
 */
export const SPECIALS: SpecialDef[] = [
  { id: 'cattle', name: 'Cattle', terrains: ['grassland'], food: 1, shields: 1, trade: 0 },
  { id: 'flax', name: 'Flax', terrains: ['grassland'], food: 0, shields: 1, trade: 2 },
  { id: 'wheat', name: 'Wheat', terrains: ['plains'], food: 2, shields: 0, trade: 0 },
  { id: 'bison', name: 'Bison', terrains: ['plains'], food: 0, shields: 2, trade: 0 },
  { id: 'pheasant', name: 'Pheasant', terrains: ['forest'], food: 2, shields: 0, trade: 0 },
  { id: 'silk', name: 'Silk', terrains: ['forest'], food: 0, shields: 0, trade: 3 },
  { id: 'coal', name: 'Coal', terrains: ['hills'], food: 0, shields: 2, trade: 0 },
  { id: 'wine', name: 'Wine', terrains: ['hills'], food: 0, shields: 0, trade: 4 },
  { id: 'gold', name: 'Gold', terrains: ['mountains'], food: 0, shields: 0, trade: 6 },
  { id: 'iron', name: 'Iron', terrains: ['mountains'], food: 0, shields: 3, trade: 0 },
  { id: 'oasis', name: 'Oasis', terrains: ['desert'], food: 3, shields: 0, trade: 0 },
  { id: 'oil', name: 'Oil', terrains: ['desert', 'glacier'], food: 0, shields: 3, trade: 0 },
  { id: 'peat', name: 'Peat', terrains: ['swamp'], food: 0, shields: 4, trade: 0 },
  { id: 'spice', name: 'Spice', terrains: ['swamp'], food: 2, shields: 0, trade: 4 },
  { id: 'game', name: 'Game', terrains: ['tundra'], food: 2, shields: 1, trade: 0 },
  { id: 'furs', name: 'Furs', terrains: ['tundra'], food: 1, shields: 0, trade: 3 },
  { id: 'ivory', name: 'Ivory', terrains: ['glacier'], food: 1, shields: 1, trade: 4 },
  { id: 'gems', name: 'Gems', terrains: ['jungle'], food: 0, shields: 0, trade: 4 },
  { id: 'fruit', name: 'Fruit', terrains: ['jungle'], food: 3, shields: 0, trade: 1 },
  { id: 'fish', name: 'Fish', terrains: ['ocean'], food: 2, shields: 0, trade: 0 },
  { id: 'whales', name: 'Whales', terrains: ['ocean'], food: 1, shields: 2, trade: 1 },
  // Civ II "shield" grassland: pattern-placed (see grassShieldAt), never a tile.special.
  { id: 'grass_shield', name: 'Shield (grassland)', terrains: ['grassland'], food: 0, shields: 1, trade: 0, patterned: true },
];

/**
 * Civ II "shield" grassland (TER-06): about half of all grassland (and river grassland)
 * carries +1 shield in a fixed checker pattern tied to the map square, so it follows
 * terraforming (a tile turned into grassland gains or lacks it by position). A tile with
 * a real special never shows it.
 */
export const GRASS_SHIELD: SpecialDef = SPECIALS.find((s) => s.id === 'grass_shield')!;

export function grassShieldAt(tile: { x?: number; y?: number; terrain: Terrain; special?: string | null }): boolean {
  if (tile.terrain !== 'grassland' || typeof tile.x !== 'number' || typeof tile.y !== 'number') return false;
  if (activeSpecial(tile)) return false;
  return ((tile.x + tile.y) & 1) === 0;
}

export function getSpecial(id: string | null | undefined): SpecialDef | undefined {
  return id ? SPECIALS.find((s) => s.id === id) : undefined;
}

/** Special on this tile that still matches its terrain (terraforming can orphan one). */
export function activeSpecial(tile: { special?: string | null; terrain: Terrain }): SpecialDef | undefined {
  const sp = getSpecial(tile.special);
  return sp && sp.terrains.includes(tile.terrain) ? sp : undefined;
}

/**
 * Civ II terraforming table. `irrigate`/`mine`: a number = yield bonus (food / shields),
 * a Terrain = the tile converts to that terrain, null = not allowed.
 * `transform` = Engineers-only Transform result.
 */
export const TERRAFORM: Record<
  Terrain,
  { irrigate: number | Terrain | null; mine: number | Terrain | null; transform: Terrain | null }
> = {
  ocean: { irrigate: null, mine: null, transform: null },
  grassland: { irrigate: 1, mine: 'forest', transform: 'hills' },
  plains: { irrigate: 1, mine: 'forest', transform: 'grassland' },
  forest: { irrigate: 'plains', mine: 'swamp', transform: 'grassland' },
  hills: { irrigate: 1, mine: 3, transform: 'plains' },
  mountains: { irrigate: null, mine: 2, transform: 'hills' },
  desert: { irrigate: 1, mine: 1, transform: 'plains' },
  swamp: { irrigate: 'grassland', mine: 'forest', transform: 'plains' },
  tundra: { irrigate: 1, mine: null, transform: 'desert' },
  glacier: { irrigate: null, mine: 1, transform: 'tundra' },
  jungle: { irrigate: 'grassland', mine: 'forest', transform: 'plains' },
  river: { irrigate: 1, mine: 'forest', transform: 'hills' },
};

export const CITY_NAMES: string[][] = [
  // 0 Romans
  ['Rome', 'Caesarea', 'Antium', 'Cumae', 'Neapolis', 'Pompeii', 'Pisae', 'Ravenna', 'Arretium', 'Mediolanum', 'Capua', 'Brundisium', 'Tarentum', 'Aquileia', 'Verona', 'Ostia', 'Syracuse', 'Genua', 'Florentia', 'Placentia', 'Ariminum', 'Londinium'],
  // 1 Egyptians
  ['Thebes', 'Memphis', 'Heliopolis', 'Elephantine', 'Alexandria', 'Pi-Ramesses', 'Byblos', 'El-Amarna', 'Giza', 'Abydos', 'Hermopolis', 'Tanis', 'Sais', 'Bubastis', 'Edfu', 'Kom Ombo', 'Dendera', 'Buto', 'Coptos', 'Avaris', 'Naukratis', 'Philae'],
  // 2 Chinese
  ['Peking', 'Shanghai', 'Canton', 'Nanking', 'Tsingtao', 'Xian', 'Chengdu', 'Hangchow', 'Luoyang', 'Kaifeng', 'Suzhou', 'Wuchang', 'Tientsin', 'Foochow', 'Changsha', 'Kunming', 'Lanchow', 'Taiyuan', 'Yangchow', 'Ningpo', 'Anyang', 'Datong'],
  // 3 Greeks
  ['Athens', 'Sparta', 'Corinth', 'Delphi', 'Eretria', 'Pharsalos', 'Argos', 'Mycenae', 'Aegina', 'Olympia', 'Megara', 'Chalcis', 'Miletus', 'Ephesus', 'Rhodes', 'Knossos', 'Pella', 'Larissa', 'Mytilene', 'Halicarnassus', 'Byzantium', 'Delos'],
  // 4 Americans
  ['Washington', 'New York', 'Boston', 'Philadelphia', 'Atlanta', 'Chicago', 'Seattle', 'San Francisco', 'Los Angeles', 'Baltimore', 'Charleston', 'New Orleans', 'St. Louis', 'Detroit', 'Denver', 'Richmond', 'Pittsburgh', 'Houston', 'Cleveland', 'Savannah', 'Portland', 'Santa Fe'],
  // 5 Aztecs
  ['Tenochtitlan', 'Teotihuacan', 'Tlatelolco', 'Texcoco', 'Calixtlahuaca', 'Tzintzuntzan', 'Malinalco', 'Tula', 'Tlacopan', 'Xochimilco', 'Cholula', 'Tlaxcala', 'Coyoacan', 'Azcapotzalco', 'Chalco', 'Cuauhnahuac', 'Culhuacan', 'Tepeyac', 'Iztapalapa', 'Huexotzinco', 'Oaxaca', 'Tamuin'],
  // 6 Babylonians
  ['Babylon', 'Sumer', 'Uruk', 'Ninevah', 'Ashur', 'Ellipi', 'Akkad', 'Eridu', 'Kish', 'Nippur', 'Lagash', 'Ur', 'Larsa', 'Sippar', 'Borsippa', 'Isin', 'Mari', 'Umma', 'Kutha', 'Dilbat', 'Eshnunna', 'Nuzi'],
  // 7 English
  ['London', 'York', 'Nottingham', 'Hastings', 'Canterbury', 'Coventry', 'Warwick', 'Newcastle', 'Oxford', 'Cambridge', 'Bristol', 'Liverpool', 'Manchester', 'Leeds', 'Norwich', 'Exeter', 'Plymouth', 'Dover', 'Winchester', 'Lincoln', 'Durham', 'Salisbury'],
  // 8 French
  ['Paris', 'Orleans', 'Lyons', 'Rheims', 'Tours', 'Chartres', 'Marseille', 'Besancon', 'Bordeaux', 'Toulouse', 'Rouen', 'Nantes', 'Dijon', 'Avignon', 'Grenoble', 'Nancy', 'Amiens', 'Limoges', 'Brest', 'Calais', 'Metz', 'Carcassonne'],
  // 9 Germans
  ['Berlin', 'Leipzig', 'Hamburg', 'Cologne', 'Frankfurt', 'Munich', 'Heidelberg', 'Nuremberg', 'Dresden', 'Bremen', 'Hanover', 'Stuttgart', 'Mainz', 'Aachen', 'Lubeck', 'Magdeburg', 'Augsburg', 'Worms', 'Trier', 'Regensburg', 'Konigsberg', 'Weimar'],
  // 10 Indians
  ['Delhi', 'Bombay', 'Madras', 'Bangalore', 'Calcutta', 'Lahore', 'Karachi', 'Kolhapur', 'Agra', 'Benares', 'Patna', 'Hyderabad', 'Jaipur', 'Ahmedabad', 'Lucknow', 'Mysore', 'Pune', 'Ujjain', 'Madurai', 'Vijayanagara', 'Taxila', 'Nalanda'],
  // 11 Japanese
  ['Kyoto', 'Osaka', 'Tokyo', 'Satsuma', 'Kagoshima', 'Nara', 'Nagoya', 'Izumo', 'Edo', 'Kamakura', 'Sendai', 'Hiroshima', 'Nagasaki', 'Kobe', 'Sakai', 'Kanazawa', 'Hakodate', 'Fukuoka', 'Niigata', 'Okayama', 'Kumamoto', 'Matsue'],
  // 12 Mongols
  ['Samarkand', 'Bokhara', 'Nishapur', 'Karakorum', 'Kashgar', 'Tabriz', 'Aleppo', 'Kabul', 'Otrar', 'Merv', 'Herat', 'Urgench', 'Almaliq', 'Khanbaliq', 'Sarai', 'Kharkhorin', 'Balkh', 'Ghazni', 'Termez', 'Khotan', 'Turfan', 'Beshbaliq'],
  // 13 Persians
  ['Persepolis', 'Susa', 'Pasargadae', 'Ecbatana', 'Tarsus', 'Antioch', 'Gordium', 'Bactra', 'Isfahan', 'Shiraz', 'Rayy', 'Hamadan', 'Ctesiphon', 'Sardis', 'Kerman', 'Yazd', 'Qazvin', 'Tus', 'Arbela', 'Gundeshapur', 'Nisa', 'Hormuz'],
  // 14 Russians
  ['Moscow', 'St. Petersburg', 'Kiev', 'Minsk', 'Smolensk', 'Odessa', 'Sevastopol', 'Tblisi', 'Novgorod', 'Vladimir', 'Kazan', 'Yaroslavl', 'Tver', 'Pskov', 'Ryazan', 'Rostov', 'Kursk', 'Astrakhan', 'Arkhangelsk', 'Omsk', 'Irkutsk', 'Volgograd'],
  // 15 Spanish
  ['Madrid', 'Barcelona', 'Seville', 'Toledo', 'Santiago', 'Salamanca', 'Cordoba', 'Valencia', 'Granada', 'Zaragoza', 'Bilbao', 'Burgos', 'Leon', 'Cadiz', 'Malaga', 'Pamplona', 'Segovia', 'Murcia', 'Oviedo', 'Toro', 'Avila', 'Merida'],
  // 16 Zulus
  ['Zimbabwe', 'Ulundi', 'Bapedi', 'Hlobane', 'Isandhlwana', 'Intombe', 'Mpondo', 'Ngome', 'Swazi', 'Tugela', 'Umtata', 'Umfolozi', 'Ibabanago', 'Isipezi', 'Amatikulu', 'Zunguin', 'Nongoma', 'Eshowe', 'Mahlabatini', 'Babanango', 'Nkandla', 'Kwadukuza'],
  // 17 Vikings
  ['Trondheim', 'Oslo', 'Bergen', 'Reykjavik', 'Kaupang', 'Jelling', 'Birka', 'Uppsala', 'Hedeby', 'Roskilde', 'Ribe', 'Aarhus', 'Stavanger', 'Sigtuna', 'Lund', 'Visby', 'Tonsberg', 'Skara', 'Dyflin', 'Jorvik', 'Kirkwall', 'Brattahlid'],
  // 18 Celts
  ['Cardiff', 'Dublin', 'Edinburgh', 'Cork', 'Limerick', 'Caernarfon', 'Armagh', 'Tintagel', 'Galway', 'Kilkenny', 'Tara', 'Cashel', 'Perth', 'Aberdeen', 'Inverness', 'Swansea', 'Bangor', 'Derry', 'Sligo', 'Alesia', 'Bibracte', 'Gergovia'],
  // 19 Barbarians
  ['Camp', 'Horde', 'Outpost', 'Raider Den', 'Spoil', 'Wreckage', 'Plunder', 'Skullford'],
  // 20 Carthaginians
  ['Carthage', 'Utica', 'Hadrumetum', 'Hippo Regius', 'Leptis Magna', 'Gades', 'Carthago Nova', 'Panormus', 'Lilybaeum', 'Motya', 'Tharros', 'Nora', 'Sulci', 'Thapsus', 'Kerkouane', 'Sabratha', 'Oea', 'Malaca', 'Ebusus', 'Tingis', 'Lixus', 'Rusadir'],
  // 21 Sioux
  ['Black Hills', 'Pahasapa', 'Wounded Knee', 'Little Bighorn', 'Standing Rock', 'Pine Ridge', 'Rosebud', 'Cheyenne River', 'Crow Creek', 'Spirit Lake', 'Blue Earth', 'Mni Sota', 'Sisseton', 'Wahpeton', 'Yankton', 'Oglala', 'Minneconjou', 'Hunkpapa', 'Sicangu', 'Itazipco', 'Oohenumpa', 'Mdewakanton'],
];

/**
 * Shared overflow names (ancient and medieval towns not in any civ list), handed out in
 * order once a civ exhausts its own list; after these, "New <own city>" names.
 */
export const OVERFLOW_CITY_NAMES: string[] = [
  'Troy', 'Jericho', 'Damascus', 'Tyre', 'Sidon', 'Petra', 'Palmyra', 'Nineveh', 'Hattusa',
  'Ugarit', 'Mohenjo-daro', 'Harappa', 'Axum', 'Meroe', 'Timbuktu', 'Djenne', 'Gao', 'Kilwa', 'Great Zimbabwe',
  'Angkor', 'Pagan', 'Ayutthaya', 'Malacca', 'Cuzco', 'Machu Picchu', 'Chan Chan', 'Tikal', 'Palenque', 'Chichen Itza',
  'Uxmal', 'Copan', 'Cahokia', 'Mesa Verde', 'Samarra', 'Baghdad', 'Constantinople', 'Venice', 'Genoa', 'Trebizond',
];

/**
 * Placeholder art for content added before its sprite exists (Build 1 Civ II parity).
 * TODO(art): draw Fanatics and the Hydro / Nuclear / Solar Plant icons, then drop these.
 */
export const ART_ALIAS: Record<string, string> = {
  fanatics: 'partisan',
  hydro_plant: 'power_plant',
  nuclear_plant: 'power_plant',
  solar_plant: 'power_plant',
  // Build 2 (military): TODO(art) — Nuclear Missile, Manhattan Project and SDI Defense.
  nuclear_msl: 'cruise_missile',
  manhattan: 'apollo',
  sdi: 'sam_battery',
};

export const VETERAN_LABELS = ['Recruit', 'Veteran'] as const;

/**
 * One combat loss (Defense Minister casualties, casualty timeline). `n` > 1 when a whole
 * stack died with its defender. `unit` / `enemy` are nation-named labels. Old saves may
 * hold player-only records without civId / typeId (treat as the player's losses).
 */
export interface CasualtyRecord {
  turn: number;
  year: number;
  civId: number;
  typeId: string;
  x: number;
  y: number;
  byCivId: number;
  n: number;
  unit: string;
  enemy: string;
}
