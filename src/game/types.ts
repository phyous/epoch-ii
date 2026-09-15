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
  corruption: number;
  production: number;
  science: number;
  unitSupportFree: number;
  unitSupportPerCity: number;
  happiness: number;
  requires: string | null;
  desc: string;
}

export interface Tile {
  x: number;
  y: number;
  terrain: Terrain;
  river: boolean;
  improvement: Improvement | null;
  road: boolean;
  pollution: boolean;
  visible: boolean[];
  explored: boolean[];
}

export type Improvement = 'irrigation' | 'mine' | 'fortress';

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
}

export interface BuildingType {
  id: string;
  name: string;
  cost: number;
  requires?: string;
  effect: string;
  wonder?: boolean;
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
  /** Cargo unit ids aboard this transport */
  cargo: number[];
  /** Transport unit id if embarked */
  embarkedOn: number | null;
  /** Air fuel remaining */
  fuel: number;
  maxFuel: number;
}

export interface TradeRoute {
  fromCityId: number;
  toCityId: number;
  establishedTurn: number;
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
  tradeRoutes: TradeRoute[];
  /** Local pollution points this turn */
  pollutionLocal: number;
}

export type TreatyKind = 'peace' | 'war' | 'alliance' | 'ceasefire';

export interface AttitudeMap {
  [civId: number]: number; // -100..100
}

export interface CivState {
  id: number;
  gold: number;
  science: number;
  scienceRate: number; // 0-10, rest to gold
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
}

export type Relation = 'peace' | 'war' | 'alliance' | 'ceasefire' | 'unknown';

export interface GameConfig {
  mapSize: MapSize;
  difficulty: Difficulty;
  playerCivId: number;
  seed: number;
  /** Number of AI civilizations (1–3). Default 3. */
  opponents?: number;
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
  | 'gov';

export interface VictoryInfo {
  type: 'conquest' | 'science' | 'wonder';
  winnerCivId: number;
  message: string;
}

export const BARBARIAN_CIV_ID = 4;

export const MAP_DIMS: Record<MapSize, { w: number; h: number }> = {
  tiny: { w: 20, h: 16 },
  small: { w: 32, h: 24 },
  medium: { w: 48, h: 36 },
  large: { w: 64, h: 48 },
};

export const CIVS: CivDef[] = [
  {
    id: 0,
    name: 'Aurora',
    adjective: 'Auroran',
    leader: 'Queen Lyra',
    color: '#4a90d9',
    colorDark: '#1e4a7a',
  },
  {
    id: 1,
    name: 'Solara',
    adjective: 'Solaran',
    leader: 'Emperor Sol',
    color: '#d94a4a',
    colorDark: '#7a1e1e',
  },
  {
    id: 2,
    name: 'Verdant',
    adjective: 'Verdanti',
    leader: 'Chief Thorn',
    color: '#4ad96a',
    colorDark: '#1e7a30',
  },
  {
    id: 3,
    name: 'Obsidian',
    adjective: 'Obsidian',
    leader: 'Lord Basalt',
    color: '#9a4ad9',
    colorDark: '#4a1e7a',
  },
  {
    id: 4,
    name: 'Raiders',
    adjective: 'Raider',
    leader: 'Warlord Ash',
    color: '#8a6a3a',
    colorDark: '#4a3a1a',
  },
];

export const UNIT_TYPES: UnitType[] = [
  {
    id: 'settler',
    name: 'Settler',
    domain: 'land',
    attack: 0,
    defense: 1,
    moves: 1,
    cost: 40,
    settler: true,
    role: 'civilian',
  },
  {
    id: 'warrior',
    name: 'Warrior',
    domain: 'land',
    attack: 1,
    defense: 1,
    moves: 1,
    cost: 10,
    role: 'military',
  },
  {
    id: 'archer',
    name: 'Archer',
    domain: 'land',
    attack: 3,
    defense: 2,
    moves: 1,
    cost: 20,
    requires: 'archery',
    role: 'military',
  },
  {
    id: 'spearman',
    name: 'Spearman',
    domain: 'land',
    attack: 2,
    defense: 3,
    moves: 1,
    cost: 20,
    requires: 'bronze_working',
    role: 'military',
  },
  {
    id: 'horseman',
    name: 'Horseman',
    domain: 'land',
    attack: 3,
    defense: 1,
    moves: 2,
    cost: 30,
    requires: 'horseback',
    role: 'military',
  },
  {
    id: 'swordsman',
    name: 'Swordsman',
    domain: 'land',
    attack: 4,
    defense: 2,
    moves: 1,
    cost: 30,
    requires: 'iron_working',
    role: 'military',
  },
  {
    id: 'knight',
    name: 'Knight',
    domain: 'land',
    attack: 5,
    defense: 3,
    moves: 2,
    cost: 50,
    requires: 'chivalry',
    role: 'military',
  },
  {
    id: 'musketman',
    name: 'Musketman',
    domain: 'land',
    attack: 6,
    defense: 4,
    moves: 1,
    cost: 60,
    requires: 'gunpowder',
    role: 'military',
  },
  {
    id: 'cannon',
    name: 'Cannon',
    domain: 'land',
    attack: 8,
    defense: 1,
    moves: 1,
    cost: 70,
    requires: 'metallurgy',
    role: 'military',
  },
  {
    id: 'rifleman',
    name: 'Rifleman',
    domain: 'land',
    attack: 8,
    defense: 6,
    moves: 1,
    cost: 80,
    requires: 'rifling',
    role: 'military',
  },
  {
    id: 'cavalry',
    name: 'Cavalry',
    domain: 'land',
    attack: 9,
    defense: 3,
    moves: 3,
    cost: 80,
    requires: 'military_tradition',
    role: 'military',
  },
  {
    id: 'tank',
    name: 'Tank',
    domain: 'land',
    attack: 14,
    defense: 8,
    moves: 3,
    cost: 120,
    requires: 'automobile',
    role: 'military',
  },
  // Naval
  {
    id: 'trireme',
    name: 'Trireme',
    domain: 'sea',
    attack: 1,
    defense: 1,
    moves: 3,
    cost: 40,
    requires: 'mapmaking',
    role: 'naval',
    transport: 2,
    coastalOnly: true,
  },
  {
    id: 'caravel',
    name: 'Caravel',
    domain: 'sea',
    attack: 2,
    defense: 2,
    moves: 4,
    cost: 50,
    requires: 'navigation',
    role: 'naval',
    transport: 3,
  },
  {
    id: 'frigate',
    name: 'Frigate',
    domain: 'sea',
    attack: 4,
    defense: 3,
    moves: 4,
    cost: 70,
    requires: 'magnetism',
    role: 'naval',
    transport: 2,
  },
  {
    id: 'battleship',
    name: 'Battleship',
    domain: 'sea',
    attack: 12,
    defense: 10,
    moves: 4,
    cost: 140,
    requires: 'combustion',
    role: 'naval',
    transport: 0,
  },
  // Air
  {
    id: 'fighter',
    name: 'Fighter',
    domain: 'air',
    attack: 6,
    defense: 4,
    moves: 6,
    cost: 90,
    requires: 'flight',
    role: 'air',
    fuel: 6,
  },
  {
    id: 'bomber',
    name: 'Bomber',
    domain: 'air',
    attack: 10,
    defense: 2,
    moves: 8,
    cost: 120,
    requires: 'flight',
    role: 'air',
    fuel: 8,
  },
  // Espionage & trade
  {
    id: 'envoy',
    name: 'Envoy',
    domain: 'land',
    attack: 0,
    defense: 1,
    moves: 2,
    cost: 30,
    requires: 'writing',
    role: 'spy',
    spy: true,
  },
  {
    id: 'agent',
    name: 'Agent',
    domain: 'land',
    attack: 0,
    defense: 1,
    moves: 3,
    cost: 60,
    requires: 'espionage',
    role: 'spy',
    spy: true,
  },
  {
    id: 'caravan',
    name: 'Caravan',
    domain: 'land',
    attack: 0,
    defense: 1,
    moves: 1,
    cost: 40,
    requires: 'trade',
    role: 'trade',
    caravan: true,
  },
  {
    id: 'freight',
    name: 'Freight',
    domain: 'land',
    attack: 0,
    defense: 1,
    moves: 2,
    cost: 50,
    requires: 'industrialization',
    role: 'trade',
    caravan: true,
  },
];

export const BUILDINGS: BuildingType[] = [
  { id: 'granary', name: 'Granary', cost: 40, effect: 'Halves growth food needed' },
  { id: 'barracks', name: 'Barracks', cost: 30, effect: 'New units start veteran' },
  { id: 'library', name: 'Library', cost: 50, requires: 'writing', effect: '+50% science' },
  { id: 'marketplace', name: 'Marketplace', cost: 50, requires: 'currency', effect: '+50% gold' },
  { id: 'temple', name: 'Temple', cost: 30, requires: 'ceremonial', effect: '-1 unhappy' },
  { id: 'walls', name: 'Walls', cost: 40, requires: 'masonry', effect: '+100% city defense' },
  { id: 'aqueduct', name: 'Aqueduct', cost: 80, requires: 'construction', effect: 'City may grow past 8' },
  { id: 'colosseum', name: 'Colosseum', cost: 70, requires: 'construction', effect: '-2 unhappy' },
  { id: 'cathedral', name: 'Cathedral', cost: 100, requires: 'theology', effect: '-3 unhappy' },
  { id: 'university', name: 'University', cost: 100, requires: 'education', effect: '+50% science' },
  { id: 'bank', name: 'Bank', cost: 90, requires: 'banking', effect: '+50% gold' },
  { id: 'factory', name: 'Factory', cost: 120, requires: 'industrialization', effect: '+50% shields' },
  { id: 'power_plant', name: 'Power Plant', cost: 100, requires: 'electronics', effect: '+50% factory shields; pollution' },
  { id: 'recycling', name: 'Recycling Center', cost: 80, requires: 'recycling_tech', effect: 'Cuts city pollution' },
  { id: 'airport', name: 'Airport', cost: 120, requires: 'flight', effect: 'Build/rebase air units' },
  { id: 'port', name: 'Port Facility', cost: 60, requires: 'mapmaking', effect: 'Coastal: build ships faster' },
  { id: 'police', name: 'Police Station', cost: 70, requires: 'communism_tech', effect: '-2 unhappy under Collective' },
  { id: 'courthouse', name: 'Courthouse', cost: 60, requires: 'code_of_laws', effect: 'Halves corruption' },
  { id: 'palace', name: 'Palace', cost: 100, effect: 'Capital; reduces corruption' },
  {
    id: 'oracle',
    name: 'Oracle of Epochs',
    cost: 200,
    requires: 'mysticism',
    effect: 'Wonder: +2 happy all cities',
    wonder: true,
  },
  {
    id: 'colossus',
    name: 'Colossus of Dawn',
    cost: 200,
    requires: 'bronze_working',
    effect: 'Wonder: +1 trade on coastal tiles',
    wonder: true,
  },
  {
    id: 'great_library',
    name: 'Archive of Ages',
    cost: 250,
    requires: 'literacy',
    effect: 'Wonder: +1 science all cities',
    wonder: true,
  },
  {
    id: 'hanging_gardens',
    name: 'Sky Gardens',
    cost: 200,
    requires: 'pottery',
    effect: 'Wonder: +1 happy in host city',
    wonder: true,
  },
  {
    id: 'sun_temple',
    name: 'Sun Temple',
    cost: 220,
    requires: 'theology',
    effect: 'Wonder: temples give -2 unhappy',
    wonder: true,
  },
  {
    id: 'ironworks',
    name: 'Ironworks',
    cost: 280,
    requires: 'industrialization',
    effect: 'Wonder: +50% shields in host city',
    wonder: true,
  },
  {
    id: 'apollo',
    name: 'Epoch Spire',
    cost: 400,
    requires: 'space_flight',
    effect: 'Wonder: Science Victory',
    wonder: true,
  },
];

export const TECHS: TechDef[] = [
  { id: 'alphabet', name: 'Alphabet', cost: 20, requires: [], unlocks: 'Writing path', era: 'ancient' },
  { id: 'pottery', name: 'Pottery', cost: 15, requires: [], unlocks: 'Granary / Sky Gardens', era: 'ancient' },
  { id: 'ceremonial', name: 'Ceremonial Burial', cost: 15, requires: [], unlocks: 'Temple', era: 'ancient' },
  { id: 'masonry', name: 'Masonry', cost: 25, requires: [], unlocks: 'Walls', era: 'ancient' },
  { id: 'bronze_working', name: 'Bronze Working', cost: 25, requires: [], unlocks: 'Spearman', era: 'ancient' },
  { id: 'archery', name: 'Archery', cost: 20, requires: [], unlocks: 'Archer', era: 'ancient' },
  { id: 'horseback', name: 'Horseback Riding', cost: 30, requires: [], unlocks: 'Horseman', era: 'ancient' },
  { id: 'wheel', name: 'The Wheel', cost: 30, requires: [], unlocks: 'Roads bonus', era: 'ancient' },
  { id: 'writing', name: 'Writing', cost: 35, requires: ['alphabet'], unlocks: 'Library / Envoy', era: 'ancient' },
  { id: 'mysticism', name: 'Mysticism', cost: 40, requires: ['ceremonial'], unlocks: 'Oracle', era: 'ancient' },
  { id: 'mapmaking', name: 'Map Making', cost: 40, requires: ['alphabet'], unlocks: 'Trireme / Port', era: 'ancient' },
  { id: 'code_of_laws', name: 'Code of Laws', cost: 35, requires: ['alphabet'], unlocks: 'Courthouse', era: 'ancient' },
  { id: 'iron_working', name: 'Iron Working', cost: 45, requires: ['bronze_working'], unlocks: 'Swordsman', era: 'classical' },
  { id: 'mathematics', name: 'Mathematics', cost: 50, requires: ['alphabet', 'masonry'], unlocks: 'Engineering path', era: 'classical' },
  { id: 'currency', name: 'Currency', cost: 40, requires: ['bronze_working'], unlocks: 'Marketplace', era: 'classical' },
  { id: 'trade', name: 'Trade', cost: 45, requires: ['currency', 'writing'], unlocks: 'Caravan', era: 'classical' },
  { id: 'literacy', name: 'Literacy', cost: 50, requires: ['writing'], unlocks: 'Education / Archive', era: 'classical' },
  { id: 'philosophy', name: 'Philosophy', cost: 55, requires: ['mysticism', 'literacy'], unlocks: 'Senate path', era: 'classical' },
  { id: 'republic', name: 'Republic', cost: 60, requires: ['literacy', 'code_of_laws'], unlocks: 'Senate government', era: 'classical' },
  { id: 'monarchy', name: 'Monarchy', cost: 55, requires: ['ceremonial', 'writing'], unlocks: 'Monarchy government', era: 'classical' },
  { id: 'construction', name: 'Construction', cost: 60, requires: ['masonry', 'mathematics'], unlocks: 'Aqueduct / Colosseum', era: 'classical' },
  { id: 'engineering', name: 'Engineering', cost: 70, requires: ['construction', 'wheel'], unlocks: 'Roads+', era: 'medieval' },
  { id: 'feudalism', name: 'Feudalism', cost: 65, requires: ['monarchy', 'iron_working'], unlocks: 'Chivalry path', era: 'medieval' },
  { id: 'chivalry', name: 'Chivalry', cost: 75, requires: ['feudalism', 'horseback'], unlocks: 'Knight', era: 'medieval' },
  { id: 'theology', name: 'Theology', cost: 70, requires: ['philosophy', 'feudalism'], unlocks: 'Cathedral', era: 'medieval' },
  { id: 'education', name: 'Education', cost: 80, requires: ['philosophy'], unlocks: 'University', era: 'medieval' },
  { id: 'invention', name: 'Invention', cost: 85, requires: ['engineering', 'literacy'], unlocks: 'Gunpowder path', era: 'medieval' },
  { id: 'gunpowder', name: 'Gunpowder', cost: 90, requires: ['invention', 'iron_working'], unlocks: 'Musketman', era: 'medieval' },
  { id: 'navigation', name: 'Navigation', cost: 80, requires: ['mapmaking', 'astronomy'], unlocks: 'Caravel', era: 'medieval' },
  { id: 'astronomy', name: 'Astronomy', cost: 70, requires: ['mathematics', 'mysticism'], unlocks: 'Navigation path', era: 'medieval' },
  { id: 'banking', name: 'Banking', cost: 85, requires: ['trade', 'republic'], unlocks: 'Bank', era: 'medieval' },
  { id: 'democracy', name: 'Democracy', cost: 100, requires: ['republic', 'literacy'], unlocks: 'Commonwealth', era: 'industrial' },
  { id: 'collective_gov', name: 'Collectivism', cost: 100, requires: ['philosophy', 'industrialization'], unlocks: 'Collective government', era: 'industrial' },
  { id: 'creed_gov', name: 'Doctrine', cost: 90, requires: ['theology', 'monarchy'], unlocks: 'Creed government', era: 'industrial' },
  { id: 'communism_tech', name: 'Central Planning', cost: 95, requires: ['collective_gov'], unlocks: 'Police Station', era: 'industrial' },
  { id: 'metallurgy', name: 'Metallurgy', cost: 95, requires: ['gunpowder', 'university_tech'], unlocks: 'Cannon', era: 'industrial' },
  { id: 'university_tech', name: 'University', cost: 80, requires: ['education'], unlocks: 'Campus', era: 'medieval' },
  { id: 'magnetism', name: 'Magnetism', cost: 90, requires: ['physics', 'navigation'], unlocks: 'Frigate', era: 'industrial' },
  { id: 'physics', name: 'Physics', cost: 85, requires: ['education', 'invention'], unlocks: 'Science', era: 'industrial' },
  { id: 'steam_power', name: 'Steam Power', cost: 110, requires: ['physics', 'metallurgy'], unlocks: 'Railroad path', era: 'industrial' },
  { id: 'railroad', name: 'Railroad', cost: 120, requires: ['steam_power'], unlocks: 'Double move roads', era: 'industrial' },
  { id: 'industrialization', name: 'Industrialization', cost: 130, requires: ['railroad'], unlocks: 'Factory / Freight', era: 'industrial' },
  { id: 'rifling', name: 'Rifling', cost: 115, requires: ['metallurgy'], unlocks: 'Rifleman', era: 'industrial' },
  { id: 'military_tradition', name: 'Military Tradition', cost: 110, requires: ['chivalry', 'gunpowder'], unlocks: 'Cavalry', era: 'industrial' },
  { id: 'combustion', name: 'Combustion', cost: 140, requires: ['industrialization', 'steam_power'], unlocks: 'Automobile / Battleship', era: 'industrial' },
  { id: 'automobile', name: 'Automobile', cost: 150, requires: ['combustion'], unlocks: 'Tank', era: 'industrial' },
  { id: 'electronics', name: 'Electronics', cost: 160, requires: ['industrialization', 'physics'], unlocks: 'Power Plant', era: 'industrial' },
  { id: 'flight', name: 'Flight', cost: 150, requires: ['combustion', 'physics'], unlocks: 'Fighter / Bomber / Airport', era: 'modern' },
  { id: 'espionage', name: 'Espionage', cost: 100, requires: ['writing', 'democracy'], unlocks: 'Agent', era: 'industrial' },
  { id: 'recycling_tech', name: 'Recycling', cost: 110, requires: ['industrialization'], unlocks: 'Recycling Center', era: 'modern' },
  { id: 'space_flight', name: 'Space Flight', cost: 200, requires: ['electronics', 'flight'], unlocks: 'Epoch Spire', era: 'modern' },
];

export const TERRAIN_YIELD: Record<
  Terrain,
  { food: number; shields: number; trade: number; moveCost: number; defense: number }
> = {
  ocean: { food: 1, shields: 0, trade: 2, moveCost: 99, defense: 1 },
  grassland: { food: 2, shields: 0, trade: 1, moveCost: 1, defense: 1 },
  plains: { food: 1, shields: 1, trade: 1, moveCost: 1, defense: 1 },
  forest: { food: 1, shields: 2, trade: 0, moveCost: 2, defense: 1.5 },
  hills: { food: 1, shields: 1, trade: 0, moveCost: 2, defense: 2 },
  mountains: { food: 0, shields: 1, trade: 0, moveCost: 3, defense: 3 },
  desert: { food: 0, shields: 1, trade: 0, moveCost: 1, defense: 1 },
  swamp: { food: 1, shields: 0, trade: 0, moveCost: 2, defense: 1.5 },
  river: { food: 2, shields: 0, trade: 2, moveCost: 1, defense: 1.5 },
};

export const CITY_NAMES: string[][] = [
  ['Lyra', 'Polaris', 'Vega', 'Altair', 'Deneb', 'Sirius', 'Rigel', 'Castor'],
  ['Helios', 'Phoenix', 'Solara', 'Ember', 'Cinder', 'Ashfall', 'Suncrest', 'Pyre'],
  ['Oakhold', 'Mossvale', 'Thornwick', 'Greenhaven', 'Willowmere', 'Fernwood', 'Briar', 'Aspen'],
  ['Basalt', 'Obsidia', 'Nightfall', 'Shade', 'Onyx', 'Umbral', 'Ravenpeak', 'Voidspire'],
  ['Camp Ash', 'Raidhold', 'Soot', 'Spoil', 'Wreck', 'Plunder', 'Cinderden', 'Skullford'],
];

export const VETERAN_LABELS = ['Recruit', 'Veteran', 'Hardened', 'Elite'] as const;
