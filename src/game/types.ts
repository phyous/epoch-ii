export type Terrain =
  | 'ocean'
  | 'grassland'
  | 'plains'
  | 'forest'
  | 'hills'
  | 'mountains'
  | 'desert'
  | 'swamp'
  | 'river';

export type MapSize = 'tiny' | 'small' | 'medium' | 'large';
export type Difficulty = 'chieftain' | 'warlord' | 'prince' | 'king';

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
  /** Civil disorder lasting 2+ turns collapses the government into anarchy. */
  collapsesOnDisorder?: boolean;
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
  improvement: Improvement | null;
  road: boolean;
  /** Railroad upgrade on a road (requires Railroad tech to build). */
  rail: boolean;
  pollution: boolean;
  /** Tribal village ("goody hut"); popped by the first land unit to enter. */
  hut: boolean;
  visible: boolean[];
  explored: boolean[];
}

export type Improvement = 'irrigation' | 'mine' | 'fortress' | 'farmland';

export interface CivDef {
  id: number;
  name: string;
  adjective: string;
  leader: string;
  color: string;
  colorDark: string;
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
  /** Full-health hit points (Civ II scale: 10 per "hit"). Defaults to 10. */
  hp?: number;
  /** Damage dealt per won combat round = firepower × 10. Defaults to 1. */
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
}

export interface TechDef {
  id: string;
  name: string;
  cost: number;
  requires: string[];
  unlocks: string;
  era: 'ancient' | 'classical' | 'medieval' | 'industrial' | 'modern';
}

export type VeteranLevel = 0 | 1 | 2 | 3;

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
  orders: 'none' | 'fortify' | 'sentry' | 'goto' | 'sleep';
  /** Remaining waypoints for Civ-style Goto (exclusive of current tile). */
  gotoPath: { x: number; y: number }[] | null;
  /** Cargo unit ids aboard this transport */
  cargo: number[];
  /** Transport unit id if embarked */
  embarkedOn: number | null;
  /** Air fuel remaining */
  fuel: number;
  maxFuel: number;
  /** City that pays this unit's upkeep (null = free / homeless). */
  homeCityId?: number | null;
}

export interface TradeRoute {
  fromCityId: number;
  toCityId: number;
  establishedTurn: number;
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
  celebrating: boolean;
  /** Consecutive turns in civil disorder (unhappy > happy). */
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
}

export type TreatyKind = 'peace' | 'war' | 'alliance' | 'ceasefire';

export interface AttitudeMap {
  [civId: number]: number; // -100..100
}

export interface CivState {
  id: number;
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
}

export type Relation = 'peace' | 'war' | 'alliance' | 'ceasefire' | 'unknown';

/** Civ II–style barbarian activity. Off = never spawn. */
export type BarbarianLevel = 'off' | 'sedentary' | 'restless' | 'raging';

export const BARBARIAN_LEVEL_LABELS: Record<BarbarianLevel, string> = {
  off: 'Off',
  sedentary: 'Sedentary',
  restless: 'Restless',
  raging: 'Raging',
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
  scenario?: string;
}

export interface GameLogEntry {
  turn: number;
  text: string;
  kind: 'info' | 'combat' | 'diplomacy' | 'tech' | 'city' | 'victory' | 'spy' | 'pollution';
}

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
  type: 'conquest' | 'science' | 'wonder';
  winnerCivId: number;
  message: string;
}

/**
 * Classic Civ II–style playable roster (ids 0..18) + Barbarians (non-playable).
 * City roof art sheet still has 4 tint columns — renderers use civId % 4.
 */
export const BARBARIAN_CIV_ID = 19;

/** Max AI opponents on New Game (also capped by playable−1). */
export const MAX_OPPONENTS = 7;

export const MAP_DIMS: Record<MapSize, { w: number; h: number }> = {
  tiny: { w: 20, h: 16 },
  small: { w: 32, h: 24 },
  medium: { w: 48, h: 36 },
  large: { w: 64, h: 48 },
};

export const CIVS: CivDef[] = [
  { id: 0, name: 'Romans', adjective: 'Roman', leader: 'Caesar', color: '#4a90d9', colorDark: '#1e4a7a' },
  { id: 1, name: 'Egyptians', adjective: 'Egyptian', leader: 'Cleopatra', color: '#d4a017', colorDark: '#7a5a08' },
  { id: 2, name: 'Chinese', adjective: 'Chinese', leader: 'Mao', color: '#d94a4a', colorDark: '#7a1e1e' },
  { id: 3, name: 'Greeks', adjective: 'Greek', leader: 'Alexander', color: '#4ad9d0', colorDark: '#1e6a66' },
  { id: 4, name: 'Americans', adjective: 'American', leader: 'Lincoln', color: '#3a5fd9', colorDark: '#1a2a7a' },
  { id: 5, name: 'Aztecs', adjective: 'Aztec', leader: 'Montezuma', color: '#c45a12', colorDark: '#6a2e08' },
  { id: 6, name: 'Babylonians', adjective: 'Babylonian', leader: 'Hammurabi', color: '#b8860b', colorDark: '#6a4e08' },
  { id: 7, name: 'English', adjective: 'English', leader: 'Elizabeth', color: '#c0c0d8', colorDark: '#505068' },
  { id: 8, name: 'French', adjective: 'French', leader: 'Napoleon', color: '#5a7ad9', colorDark: '#2a3a7a' },
  { id: 9, name: 'Germans', adjective: 'German', leader: 'Frederick', color: '#6a6a6a', colorDark: '#2a2a2a' },
  { id: 10, name: 'Indians', adjective: 'Indian', leader: 'Gandhi', color: '#e8a838', colorDark: '#8a6010' },
  { id: 11, name: 'Japanese', adjective: 'Japanese', leader: 'Tokugawa', color: '#e05070', colorDark: '#7a2038' },
  { id: 12, name: 'Mongols', adjective: 'Mongol', leader: 'Genghis Khan', color: '#8b6914', colorDark: '#4a3808' },
  { id: 13, name: 'Persians', adjective: 'Persian', leader: 'Xerxes', color: '#9a4ad9', colorDark: '#4a1e7a' },
  { id: 14, name: 'Russians', adjective: 'Russian', leader: 'Catherine', color: '#e8e8e8', colorDark: '#606070' },
  { id: 15, name: 'Spanish', adjective: 'Spanish', leader: 'Philip II', color: '#d9c44a', colorDark: '#7a6a1e' },
  { id: 16, name: 'Zulus', adjective: 'Zulu', leader: 'Shaka', color: '#4ad96a', colorDark: '#1e7a30' },
  { id: 17, name: 'Vikings', adjective: 'Viking', leader: 'Canute', color: '#4a8a9a', colorDark: '#1e4a5a' },
  { id: 18, name: 'Celts', adjective: 'Celtic', leader: 'Brennus', color: '#3a9a4a', colorDark: '#1e5a28' },
  { id: 19, name: 'Barbarians', adjective: 'Barbarian', leader: 'Attila', color: '#8a6a3a', colorDark: '#4a3a1a' },
];

/** Playable civilizations (excludes Barbarians). */
export const PLAYABLE_CIVS: CivDef[] = CIVS.filter((c) => c.id !== BARBARIAN_CIV_ID);

export const PLAYABLE_CIV_COUNT = PLAYABLE_CIVS.length;

export function maxOpponents(): number {
  return Math.min(MAX_OPPONENTS, PLAYABLE_CIV_COUNT - 1);
}

/** City roof atlas has 4 tint columns; cycle by civId % 4. */
export function cityRoofColumn(civId: number, roofColumns = 4): number {
  return ((civId % roofColumns) + roofColumns) % roofColumns;
}

/**
 * Unit roster. Combat follows Civ II-style rounds: each round the loser loses
 * `firepower × 10` HP (see combat.ts). `hp` is the full-health pool on that scale
 * (10 = one "hit", 20 = two, …). A/D/Mv mirror the classic ladder with original names.
 */
export const UNIT_TYPES: UnitType[] = [
  { id: 'settler', name: 'Settler', domain: 'land', attack: 0, defense: 1, moves: 1, hp: 20, firepower: 1, cost: 40, settler: true, role: 'civilian', popCost: 1 },
  { id: 'warrior', name: 'Warrior', domain: 'land', attack: 1, defense: 1, moves: 1, hp: 10, firepower: 1, cost: 10, role: 'military', obsoleteBy: 'spearman' },
  { id: 'archer', name: 'Archer', domain: 'land', attack: 3, defense: 2, moves: 1, hp: 10, firepower: 1, cost: 20, requires: 'warrior_code', role: 'military', obsoleteBy: 'musketman' },
  { id: 'spearman', name: 'Spearman', domain: 'land', attack: 1, defense: 2, moves: 1, hp: 10, firepower: 1, cost: 20, requires: 'bronze_working', role: 'military', antiMounted: true, obsoleteBy: 'musketman' },
  { id: 'horseman', name: 'Horseman', domain: 'land', attack: 2, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 20, requires: 'horseback_riding', role: 'military', mounted: true, obsoleteBy: 'knight' },
  { id: 'chariot', name: 'Chariot', domain: 'land', attack: 3, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 30, requires: 'the_wheel', role: 'military', mounted: true, obsoleteBy: 'knight' },
  { id: 'swordsman', name: 'Swordsman', domain: 'land', attack: 4, defense: 2, moves: 1, hp: 10, firepower: 1, cost: 40, requires: 'iron_working', role: 'military', obsoleteBy: 'musketman' },
  { id: 'knight', name: 'Knight', domain: 'land', attack: 4, defense: 2, moves: 2, hp: 10, firepower: 1, cost: 40, requires: 'chivalry', role: 'military', mounted: true, obsoleteBy: 'cavalry' },
  { id: 'musketman', name: 'Musketman', domain: 'land', attack: 3, defense: 3, moves: 1, hp: 20, firepower: 1, cost: 40, requires: 'gunpowder', role: 'military', obsoleteBy: 'rifleman' },
  { id: 'cannon', name: 'Cannon', domain: 'land', attack: 8, defense: 1, moves: 1, hp: 20, firepower: 1, cost: 50, requires: 'metallurgy', role: 'military' },
  { id: 'rifleman', name: 'Rifleman', domain: 'land', attack: 5, defense: 4, moves: 1, hp: 20, firepower: 1, cost: 50, requires: 'conscription', role: 'military' },
  { id: 'cavalry', name: 'Cavalry', domain: 'land', attack: 8, defense: 3, moves: 2, hp: 20, firepower: 1, cost: 60, requires: 'leadership', role: 'military', mounted: true, obsoleteBy: 'tank' },
  { id: 'tank', name: 'Tank', domain: 'land', attack: 10, defense: 5, moves: 3, hp: 30, firepower: 1, cost: 80, requires: 'automobile', role: 'military' },
  // Naval
  { id: 'trireme', name: 'Trireme', domain: 'sea', attack: 1, defense: 1, moves: 3, hp: 10, firepower: 1, cost: 40, requires: 'map_making', role: 'naval', transport: 2, coastalOnly: true, obsoleteBy: 'caravel' },
  { id: 'caravel', name: 'Caravel', domain: 'sea', attack: 2, defense: 1, moves: 3, hp: 10, firepower: 1, cost: 40, requires: 'navigation', role: 'naval', transport: 3, obsoleteBy: 'frigate' },
  { id: 'frigate', name: 'Frigate', domain: 'sea', attack: 4, defense: 2, moves: 4, hp: 20, firepower: 1, cost: 50, requires: 'magnetism', role: 'naval', transport: 2 },
  { id: 'battleship', name: 'Battleship', domain: 'sea', attack: 12, defense: 12, moves: 4, hp: 40, firepower: 2, cost: 140, requires: 'combustion', role: 'naval', transport: 0 },
  // Air
  { id: 'fighter', name: 'Fighter', domain: 'air', attack: 4, defense: 3, moves: 6, hp: 20, firepower: 2, cost: 60, requires: 'flight', role: 'air', fuel: 6 },
  { id: 'bomber', name: 'Bomber', domain: 'air', attack: 12, defense: 1, moves: 8, hp: 20, firepower: 2, cost: 120, requires: 'flight', role: 'air', fuel: 8 },
  // Espionage & trade
  { id: 'envoy', name: 'Envoy', domain: 'land', attack: 0, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 30, requires: 'writing', role: 'spy', spy: true, ignoreZoc: true, obsoleteBy: 'agent' },
  { id: 'agent', name: 'Agent', domain: 'land', attack: 0, defense: 1, moves: 3, hp: 10, firepower: 1, cost: 60, requires: 'espionage', role: 'spy', spy: true, ignoreZoc: true },
  { id: 'marines', name: 'Landing Corps', domain: 'land', attack: 8, defense: 5, moves: 1, hp: 20, firepower: 1, cost: 60, requires: 'amphibious_warfare', role: 'military', amphibious: true },
  { id: 'caravan', name: 'Caravan', domain: 'land', attack: 0, defense: 1, moves: 1, hp: 10, firepower: 1, cost: 40, requires: 'trade', role: 'trade', caravan: true, ignoreZoc: true, obsoleteBy: 'freight' },
  { id: 'freight', name: 'Freight', domain: 'land', attack: 0, defense: 1, moves: 2, hp: 10, firepower: 1, cost: 50, requires: 'industrialization', role: 'trade', caravan: true, ignoreZoc: true },
];

export const BUILDINGS: BuildingType[] = [
  { id: 'granary', name: 'Granary', cost: 40, maintenance: 1, requires: 'pottery', effect: 'Keeps 50% of stored food when the city grows' },
  { id: 'barracks', name: 'Barracks', cost: 18, maintenance: 1, effect: 'New units start veteran (land units); units here fully heal each turn' },
  { id: 'library', name: 'Library', cost: 50, maintenance: 1, requires: 'writing', effect: '+50% science' },
  { id: 'marketplace', name: 'Marketplace', cost: 50, maintenance: 1, requires: 'currency', effect: '+50% gold' },
  { id: 'temple', name: 'Temple', cost: 30, maintenance: 1, requires: 'ceremonial_burial', effect: '-1 unhappy' },
  { id: 'walls', name: 'Walls', cost: 40, maintenance: 1, requires: 'masonry', effect: 'Triples defense vs land attacks; no stack loss' },
  { id: 'aqueduct', name: 'Aqueduct', cost: 80, maintenance: 2, requires: 'construction', effect: 'City may grow past 8' },
  { id: 'sewer', name: 'Sewer System', cost: 100, maintenance: 2, requires: 'sanitation', effect: 'City may grow past 12' },
  { id: 'clinic', name: 'Gene Clinic', cost: 120, maintenance: 2, requires: 'genetic_engineering', effect: '+1 food; −1 unhappy' },
  { id: 'atomics_lab', name: 'Atomics Lab', cost: 140, maintenance: 3, requires: 'nuclear_fission', effect: '+2 science' },
  { id: 'colosseum', name: 'Colosseum', cost: 70, maintenance: 2, requires: 'construction', effect: '-2 unhappy' },
  { id: 'cathedral', name: 'Cathedral', cost: 100, maintenance: 2, requires: 'theology', effect: '-3 unhappy' },
  { id: 'university', name: 'University', cost: 100, maintenance: 2, requires: 'university', effect: '+50% science' },
  { id: 'bank', name: 'Bank', cost: 90, maintenance: 2, requires: 'banking', effect: '+50% gold' },
  { id: 'factory', name: 'Factory', cost: 120, maintenance: 3, requires: 'industrialization', effect: '+50% shields' },
  { id: 'power_plant', name: 'Power Plant', cost: 100, maintenance: 2, requires: 'electronics', effect: '+50% factory shields; pollution' },
  { id: 'recycling', name: 'Recycling Center', cost: 80, maintenance: 1, requires: 'recycling', effect: 'Cuts city pollution' },
  { id: 'airport', name: 'Airport', cost: 120, maintenance: 2, requires: 'flight', effect: 'Build/rebase air units' },
  { id: 'port', name: 'Port Facility', cost: 60, maintenance: 1, requires: 'map_making', effect: 'Coastal: build ships faster', requiresCoast: true },
  { id: 'police', name: 'Police Station', cost: 70, maintenance: 1, requires: 'communism', effect: 'Unit unrest −1 (Senate) / −2 (Commonwealth); −2 unhappy under Collective' },
  { id: 'coastal_defense', name: 'Coastal Battery', cost: 60, maintenance: 1, requires: 'metallurgy', effect: 'Doubles defense vs ships', requiresCoast: true },
  { id: 'sam_battery', name: 'Flak Battery', cost: 70, maintenance: 2, requires: 'rocketry', effect: 'Doubles defense vs air' },
  { id: 'courthouse', name: 'Courthouse', cost: 60, maintenance: 1, requires: 'code_of_laws', effect: 'Halves corruption' },
  { id: 'palace', name: 'Palace', cost: 100, maintenance: 0, effect: 'Capital; +1 science; +2 free shields; reduces corruption' },
  {
    id: 'oracle',
    name: 'Oracle of Epochs',
    cost: 200,
    maintenance: 0,
    requires: 'mysticism',
    effect: 'Wonder: +2 happy all cities',
    wonder: true,
  },
  {
    id: 'colossus',
    name: 'Colossus of Dawn',
    cost: 200,
    maintenance: 0,
    requires: 'bronze_working',
    effect: 'Wonder: +1 trade on coastal tiles',
    wonder: true,
  },
  {
    id: 'great_library',
    name: 'Archive of Ages',
    cost: 250,
    maintenance: 0,
    requires: 'literacy',
    effect: 'Wonder: +1 science all cities',
    wonder: true,
  },
  {
    id: 'hanging_gardens',
    name: 'Sky Gardens',
    cost: 200,
    maintenance: 0,
    requires: 'pottery',
    effect: 'Wonder: +1 happy in host city',
    wonder: true,
  },
  {
    id: 'sun_temple',
    name: 'Sun Temple',
    cost: 220,
    maintenance: 0,
    requires: 'theology',
    effect: 'Wonder: temples give -2 unhappy',
    wonder: true,
  },
  {
    id: 'ironworks',
    name: 'Ironworks',
    cost: 280,
    maintenance: 0,
    requires: 'industrialization',
    effect: 'Wonder: +50% shields in host city',
    wonder: true,
  },
  {
    id: 'apollo',
    name: 'Epoch Spire',
    cost: 400,
    maintenance: 0,
    requires: 'space_flight',
    effect: 'Wonder: Science Victory',
    wonder: true,
  },
];

export const TECHS: TechDef[] = [
  { id: 'alphabet', name: 'Alphabet', cost: 11, requires: [], unlocks: '+1 science all cities', era: 'ancient' },
  { id: 'bronze_working', name: 'Bronze Working', cost: 11, requires: [], unlocks: 'Spearman / Colossus', era: 'ancient' },
  { id: 'ceremonial_burial', name: 'Ceremonial Burial', cost: 11, requires: [], unlocks: 'Temple', era: 'ancient' },
  { id: 'horseback_riding', name: 'Horseback Riding', cost: 11, requires: [], unlocks: 'Horseman', era: 'ancient' },
  { id: 'masonry', name: 'Masonry', cost: 11, requires: [], unlocks: 'Walls', era: 'ancient' },
  { id: 'pottery', name: 'Pottery', cost: 11, requires: [], unlocks: 'Granary / Sky Gardens', era: 'ancient' },
  { id: 'warrior_code', name: 'Warrior Code', cost: 11, requires: [], unlocks: 'Archer', era: 'ancient' },
  { id: 'code_of_laws', name: 'Code of Laws', cost: 24, requires: ['alphabet'], unlocks: 'Courthouse', era: 'ancient' },
  { id: 'map_making', name: 'Map Making', cost: 24, requires: ['alphabet'], unlocks: 'Trireme / Port', era: 'ancient' },
  { id: 'writing', name: 'Writing', cost: 24, requires: ['alphabet'], unlocks: 'Library / Envoy', era: 'ancient' },
  { id: 'mysticism', name: 'Mysticism', cost: 24, requires: ['ceremonial_burial'], unlocks: 'Oracle', era: 'ancient' },
  { id: 'currency', name: 'Currency', cost: 24, requires: ['bronze_working'], unlocks: 'Marketplace', era: 'ancient' },
  { id: 'the_wheel', name: 'The Wheel', cost: 24, requires: ['horseback_riding'], unlocks: 'Roads / Chariot', era: 'ancient' },
  { id: 'polytheism', name: 'Polytheism', cost: 24, requires: ['ceremonial_burial', 'horseback_riding'], unlocks: 'Temples −2 unhappy', era: 'ancient' },
  { id: 'iron_working', name: 'Iron Working', cost: 48, requires: ['bronze_working', 'warrior_code'], unlocks: 'Swordsman', era: 'classical' },
  { id: 'mathematics', name: 'Mathematics', cost: 48, requires: ['alphabet', 'masonry'], unlocks: 'Astronomy / University tech', era: 'classical' },
  { id: 'construction', name: 'Construction', cost: 54, requires: ['currency', 'masonry'], unlocks: 'Aqueduct / Colosseum', era: 'classical' },
  { id: 'literacy', name: 'Literacy', cost: 54, requires: ['code_of_laws', 'writing'], unlocks: 'Archive of Ages', era: 'classical' },
  { id: 'monarchy', name: 'Monarchy', cost: 54, requires: ['ceremonial_burial', 'code_of_laws'], unlocks: 'Monarchy government', era: 'classical' },
  { id: 'trade', name: 'Trade', cost: 54, requires: ['code_of_laws', 'currency'], unlocks: 'Caravan', era: 'classical' },
  { id: 'seafaring', name: 'Seafaring', cost: 54, requires: ['map_making', 'pottery'], unlocks: 'Open ocean (Trireme)', era: 'classical' },
  { id: 'astronomy', name: 'Astronomy', cost: 54, requires: ['mathematics', 'mysticism'], unlocks: 'Navigation / Theory of Gravity', era: 'classical' },
  { id: 'the_republic', name: 'The Republic', cost: 60, requires: ['code_of_laws', 'literacy'], unlocks: 'Senate government', era: 'classical' },
  { id: 'philosophy', name: 'Philosophy', cost: 60, requires: ['literacy', 'mysticism'], unlocks: '+1 science all cities', era: 'classical' },
  { id: 'feudalism', name: 'Feudalism', cost: 88, requires: ['monarchy', 'warrior_code'], unlocks: 'Chivalry / Theology', era: 'medieval' },
  { id: 'bridge_building', name: 'Bridge Building', cost: 88, requires: ['construction', 'iron_working'], unlocks: 'Roads across rivers', era: 'medieval' },
  { id: 'engineering', name: 'Engineering', cost: 88, requires: ['construction', 'the_wheel'], unlocks: 'Invention / Sanitation', era: 'medieval' },
  { id: 'navigation', name: 'Navigation', cost: 88, requires: ['astronomy', 'seafaring'], unlocks: 'Caravel', era: 'medieval' },
  { id: 'banking', name: 'Banking', cost: 94, requires: ['the_republic', 'trade'], unlocks: 'Bank', era: 'medieval' },
  { id: 'medicine', name: 'Medicine', cost: 94, requires: ['philosophy', 'trade'], unlocks: 'Chemistry / Sanitation', era: 'medieval' },
  { id: 'university', name: 'University', cost: 94, requires: ['mathematics', 'philosophy'], unlocks: 'University building', era: 'medieval' },
  { id: 'monotheism', name: 'Monotheism', cost: 94, requires: ['philosophy', 'polytheism'], unlocks: '+1 happy all cities', era: 'medieval' },
  { id: 'invention', name: 'Invention', cost: 94, requires: ['engineering', 'literacy'], unlocks: '+1 shield all cities', era: 'medieval' },
  { id: 'chivalry', name: 'Chivalry', cost: 94, requires: ['feudalism', 'horseback_riding'], unlocks: 'Knight', era: 'medieval' },
  { id: 'physics', name: 'Physics', cost: 94, requires: ['literacy', 'navigation'], unlocks: 'Steam Engine / Magnetism', era: 'medieval' },
  { id: 'theology', name: 'Theology', cost: 100, requires: ['feudalism', 'monotheism'], unlocks: 'Cathedral / Sun Temple', era: 'medieval' },
  { id: 'democracy', name: 'Democracy', cost: 130, requires: ['banking', 'invention'], unlocks: 'Commonwealth', era: 'industrial' },
  { id: 'economics', name: 'Economics', cost: 130, requires: ['banking', 'university'], unlocks: '+1 gold all cities', era: 'industrial' },
  { id: 'sanitation', name: 'Sanitation', cost: 130, requires: ['engineering', 'medicine'], unlocks: 'Sewer System (grow past 12)', era: 'industrial' },
  { id: 'steam_engine', name: 'Steam Engine', cost: 130, requires: ['invention', 'physics'], unlocks: '+1 shield all cities', era: 'industrial' },
  { id: 'chemistry', name: 'Chemistry', cost: 130, requires: ['medicine', 'university'], unlocks: 'Explosives / Refining', era: 'industrial' },
  { id: 'magnetism', name: 'Magnetism', cost: 130, requires: ['iron_working', 'physics'], unlocks: 'Frigate', era: 'industrial' },
  { id: 'theory_of_gravity', name: 'Theory of Gravity', cost: 130, requires: ['astronomy', 'university'], unlocks: 'Flight / Atomic Theory', era: 'industrial' },
  { id: 'gunpowder', name: 'Gunpowder', cost: 130, requires: ['invention', 'iron_working'], unlocks: 'Musketman', era: 'industrial' },
  { id: 'railroad', name: 'Railroad', cost: 136, requires: ['bridge_building', 'steam_engine'], unlocks: 'Build railroads (1/10 move on rail)', era: 'industrial' },
  { id: 'atomic_theory', name: 'Atomic Theory', cost: 136, requires: ['physics', 'theory_of_gravity'], unlocks: '+1 science all cities', era: 'industrial' },
  { id: 'explosives', name: 'Explosives', cost: 136, requires: ['chemistry', 'gunpowder'], unlocks: 'Mines +1 shield', era: 'industrial' },
  { id: 'leadership', name: 'Leadership', cost: 136, requires: ['chivalry', 'gunpowder'], unlocks: 'Cavalry', era: 'industrial' },
  { id: 'metallurgy', name: 'Metallurgy', cost: 136, requires: ['gunpowder', 'university'], unlocks: 'Cannon / Coastal Battery', era: 'industrial' },
  { id: 'industrialization', name: 'Industrialization', cost: 142, requires: ['banking', 'railroad'], unlocks: 'Factory / Freight / Ironworks', era: 'industrial' },
  { id: 'conscription', name: 'Conscription', cost: 142, requires: ['democracy', 'metallurgy'], unlocks: 'Rifleman', era: 'industrial' },
  { id: 'electricity', name: 'Electricity', cost: 142, requires: ['magnetism', 'metallurgy'], unlocks: '+1 gold all cities', era: 'industrial' },
  { id: 'communism', name: 'Communism', cost: 148, requires: ['industrialization', 'philosophy'], unlocks: 'Collective / Police Station', era: 'industrial' },
  { id: 'the_corporation', name: 'The Corporation', cost: 148, requires: ['economics', 'industrialization'], unlocks: 'Electronics / Mass Production', era: 'industrial' },
  { id: 'steel', name: 'Steel', cost: 148, requires: ['electricity', 'industrialization'], unlocks: 'Automobile / Machine Tools', era: 'industrial' },
  { id: 'refrigeration', name: 'Refrigeration', cost: 148, requires: ['electricity', 'sanitation'], unlocks: 'Farmland (+2 food on irrigated land)', era: 'industrial' },
  { id: 'tactics', name: 'Tactics', cost: 148, requires: ['conscription', 'leadership'], unlocks: 'Land units +1 attack', era: 'industrial' },
  { id: 'fundamentalism', name: 'Fundamentalism', cost: 148, requires: ['conscription', 'theology'], unlocks: 'Creed government', era: 'industrial' },
  { id: 'espionage', name: 'Espionage', cost: 154, requires: ['communism', 'democracy'], unlocks: 'Agent', era: 'industrial' },
  { id: 'genetic_engineering', name: 'Genetic Engineering', cost: 204, requires: ['medicine', 'the_corporation'], unlocks: 'Gene Clinic', era: 'modern' },
  { id: 'electronics', name: 'Electronics', cost: 204, requires: ['the_corporation', 'electricity'], unlocks: 'Power Plant', era: 'modern' },
  { id: 'guerrilla_warfare', name: 'Guerrilla Warfare', cost: 204, requires: ['communism', 'tactics'], unlocks: '+1 defense in cities', era: 'modern' },
  { id: 'refining', name: 'Refining', cost: 204, requires: ['chemistry', 'the_corporation'], unlocks: 'Combustion / Plastics', era: 'modern' },
  { id: 'machine_tools', name: 'Machine Tools', cost: 204, requires: ['steel', 'tactics'], unlocks: 'Factories +25% shields', era: 'modern' },
  { id: 'amphibious_warfare', name: 'Amphibious Warfare', cost: 204, requires: ['navigation', 'tactics'], unlocks: 'Landing Corps', era: 'modern' },
  { id: 'combustion', name: 'Combustion', cost: 210, requires: ['explosives', 'refining'], unlocks: 'Battleship', era: 'modern' },
  { id: 'miniaturization', name: 'Miniaturization', cost: 210, requires: ['electronics', 'machine_tools'], unlocks: '+1 science all cities', era: 'modern' },
  { id: 'automobile', name: 'Automobile', cost: 216, requires: ['combustion', 'steel'], unlocks: 'Tank', era: 'modern' },
  { id: 'flight', name: 'Flight', cost: 216, requires: ['combustion', 'theory_of_gravity'], unlocks: 'Fighter / Bomber / Airport', era: 'modern' },
  { id: 'mass_production', name: 'Mass Production', cost: 222, requires: ['automobile', 'the_corporation'], unlocks: 'Computers / Recycling', era: 'modern' },
  { id: 'radio', name: 'Radio', cost: 222, requires: ['electricity', 'flight'], unlocks: '+1 happy all cities', era: 'modern' },
  { id: 'mobile_warfare', name: 'Mobile Warfare', cost: 222, requires: ['automobile', 'tactics'], unlocks: 'Tanks +1 move', era: 'modern' },
  { id: 'recycling', name: 'Recycling', cost: 228, requires: ['democracy', 'mass_production'], unlocks: 'Recycling Center', era: 'modern' },
  { id: 'computers', name: 'Computers', cost: 228, requires: ['mass_production', 'miniaturization'], unlocks: '+25% science', era: 'modern' },
  { id: 'nuclear_fission', name: 'Nuclear Fission', cost: 228, requires: ['atomic_theory', 'mass_production'], unlocks: 'Atomics Lab', era: 'modern' },
  { id: 'labor_union', name: 'Labor Union', cost: 228, requires: ['guerrilla_warfare', 'mass_production'], unlocks: '+1 free unit support / city', era: 'modern' },
  { id: 'advanced_flight', name: 'Advanced Flight', cost: 228, requires: ['machine_tools', 'radio'], unlocks: 'Fighters +1 attack', era: 'modern' },
  { id: 'robotics', name: 'Robotics', cost: 234, requires: ['computers', 'mobile_warfare'], unlocks: '+1 shield all cities', era: 'modern' },
  { id: 'nuclear_power', name: 'Nuclear Power', cost: 234, requires: ['electronics', 'nuclear_fission'], unlocks: 'Clean Power Plants', era: 'modern' },
  { id: 'combined_arms', name: 'Combined Arms', cost: 234, requires: ['advanced_flight', 'mobile_warfare'], unlocks: 'Land units +1 attack', era: 'modern' },
  { id: 'rocketry', name: 'Rocketry', cost: 234, requires: ['advanced_flight', 'electronics'], unlocks: 'Bombers +1 attack / Flak Battery', era: 'modern' },
  { id: 'laser', name: 'Laser', cost: 240, requires: ['mass_production', 'nuclear_power'], unlocks: 'Military +1 defense', era: 'modern' },
  { id: 'space_flight', name: 'Space Flight', cost: 240, requires: ['computers', 'rocketry'], unlocks: 'Epoch Spire', era: 'modern' },
  { id: 'environmentalism', name: 'Environmentalism', cost: 246, requires: ['recycling', 'space_flight'], unlocks: '−50% pollution', era: 'modern' },
  { id: 'plastics', name: 'Plastics', cost: 246, requires: ['refining', 'space_flight'], unlocks: 'Recycling clears pollution', era: 'modern' },
  { id: 'superconductor', name: 'Superconductor', cost: 252, requires: ['laser', 'plastics'], unlocks: 'Fusion Power / Stealth', era: 'modern' },
  { id: 'stealth', name: 'Stealth', cost: 258, requires: ['robotics', 'superconductor'], unlocks: 'Air units +1 defense', era: 'modern' },
  { id: 'fusion_power', name: 'Fusion Power', cost: 258, requires: ['nuclear_power', 'superconductor'], unlocks: 'Future Technology', era: 'modern' },
  { id: 'future_tech', name: 'Future Technology', cost: 264, requires: ['fusion_power', 'recycling'], unlocks: '+50 score', era: 'modern' },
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

export const TERRAIN_YIELD: Record<
  Terrain,
  { food: number; shields: number; trade: number; moveCost: number; defense: number }
> = {
  ocean: { food: 1, shields: 0, trade: 2, moveCost: 99, defense: 1 },
  grassland: { food: 2, shields: 0, trade: 1, moveCost: 1, defense: 1 },
  plains: { food: 1, shields: 1, trade: 1, moveCost: 1, defense: 1 },
  forest: { food: 1, shields: 2, trade: 0, moveCost: 2, defense: 1.25 },
  hills: { food: 1, shields: 1, trade: 0, moveCost: 2, defense: 1.5 },
  mountains: { food: 0, shields: 1, trade: 0, moveCost: 3, defense: 2 },
  desert: { food: 0, shields: 1, trade: 0, moveCost: 1, defense: 1 },
  swamp: { food: 1, shields: 0, trade: 0, moveCost: 2, defense: 1.25 },
  river: { food: 2, shields: 0, trade: 2, moveCost: 1, defense: 1.25 },
};

export const CITY_NAMES: string[][] = [
  // 0 Romans
  ['Rome', 'Caesarea', 'Antium', 'Cumae', 'Neapolis', 'Pompeii', 'Pisae', 'Ravenna'],
  // 1 Egyptians
  ['Thebes', 'Memphis', 'Heliopolis', 'Elephantine', 'Alexandria', 'Pi-Ramesses', 'Byblos', 'El-Amarna'],
  // 2 Chinese
  ['Peking', 'Shanghai', 'Canton', 'Nanking', 'Tsingtao', 'Xian', 'Chengdu', 'Hangchow'],
  // 3 Greeks
  ['Athens', 'Sparta', 'Corinth', 'Delphi', 'Eretria', 'Pharsalos', 'Argos', 'Mycenae'],
  // 4 Americans
  ['Washington', 'New York', 'Boston', 'Philadelphia', 'Atlanta', 'Chicago', 'Seattle', 'San Francisco'],
  // 5 Aztecs
  ['Tenochtitlan', 'Teotihuacan', 'Tlatelolco', 'Texcoco', 'Calixtlahuaca', 'Tzintzuntzan', 'Malinalco', 'Tula'],
  // 6 Babylonians
  ['Babylon', 'Sumer', 'Uruk', 'Ninevah', 'Ashur', 'Ellipi', 'Akkad', 'Eridu'],
  // 7 English
  ['London', 'York', 'Nottingham', 'Hastings', 'Canterbury', 'Coventry', 'Warwick', 'Newcastle'],
  // 8 French
  ['Paris', 'Orleans', 'Lyons', 'Rheims', 'Tours', 'Chartres', 'Marseille', 'Besancon'],
  // 9 Germans
  ['Berlin', 'Leipzig', 'Hamburg', 'Cologne', 'Frankfurt', 'Munich', 'Heidelberg', 'Nuremberg'],
  // 10 Indians
  ['Delhi', 'Bombay', 'Madras', 'Bangalore', 'Calcutta', 'Lahore', 'Karachi', 'Kolhapur'],
  // 11 Japanese
  ['Kyoto', 'Osaka', 'Tokyo', 'Satsuma', 'Kagoshima', 'Nara', 'Nagoya', 'Izumo'],
  // 12 Mongols
  ['Samarkand', 'Bokhara', 'Nishapur', 'Karakorum', 'Kashgar', 'Tabriz', 'Aleppo', 'Kabul'],
  // 13 Persians
  ['Persepolis', 'Susa', 'Pasargadae', 'Ecbatana', 'Tarsus', 'Antioch', 'Gordium', 'Bactra'],
  // 14 Russians
  ['Moscow', 'St. Petersburg', 'Kiev', 'Minsk', 'Smolensk', 'Odessa', 'Sevastopol', 'Tblisi'],
  // 15 Spanish
  ['Madrid', 'Barcelona', 'Seville', 'Toledo', 'Santiago', 'Salamanca', 'Cordoba', 'Valencia'],
  // 16 Zulus
  ['Zimbabwe', 'Ulundi', 'Bapedi', 'Hlobane', 'Isandhlwana', 'Intombe', 'Mpondo', 'Ngome'],
  // 17 Vikings
  ['Trondheim', 'Oslo', 'Bergen', 'Reykjavik', 'Kaupang', 'Jelling', 'Birka', 'Uppsala'],
  // 18 Celts
  ['Cardiff', 'Dublin', 'Edinburgh', 'Cork', 'Limerick', 'Caernarfon', 'Armagh', 'Tintagel'],
  // 19 Barbarians
  ['Camp', 'Horde', 'Outpost', 'Raider Den', 'Spoil', 'Wreckage', 'Plunder', 'Skullford'],
];

export const VETERAN_LABELS = ['Recruit', 'Veteran', 'Hardened', 'Elite'] as const;
