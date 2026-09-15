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

export interface Tile {
  x: number;
  y: number;
  terrain: Terrain;
  river: boolean;
  improvement: Improvement | null;
  road: boolean;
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
  role: 'civilian' | 'military';
}

export interface BuildingType {
  id: string;
  name: string;
  cost: number;
  requires?: string;
  effect: string;
}

export interface TechDef {
  id: string;
  name: string;
  cost: number;
  requires: string[];
  unlocks: string;
  era: 'ancient' | 'classical' | 'medieval' | 'industrial';
}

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
  orders: 'none' | 'fortify' | 'sentry' | 'goto';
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
  alive: boolean;
  score: number;
}

export type Relation = 'peace' | 'war' | 'unknown';

export interface GameConfig {
  mapSize: MapSize;
  difficulty: Difficulty;
  playerCivId: number;
  seed: number;
  scenario?: string;
}

export interface GameLogEntry {
  turn: number;
  text: string;
  kind: 'info' | 'combat' | 'diplomacy' | 'tech' | 'city' | 'victory';
}

export type Screen =
  | 'title'
  | 'newgame'
  | 'playing'
  | 'city'
  | 'tech'
  | 'diplomacy'
  | 'victory'
  | 'defeat';

export interface VictoryInfo {
  type: 'conquest' | 'science' | 'wonder';
  winnerCivId: number;
  message: string;
}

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
];

export const BUILDINGS: BuildingType[] = [
  { id: 'granary', name: 'Granary', cost: 40, effect: 'Halves growth food needed' },
  { id: 'barracks', name: 'Barracks', cost: 30, effect: 'New units start veteran' },
  { id: 'library', name: 'Library', cost: 50, requires: 'writing', effect: '+50% science' },
  { id: 'marketplace', name: 'Marketplace', cost: 50, requires: 'currency', effect: '+50% gold' },
  { id: 'temple', name: 'Temple', cost: 30, requires: 'ceremonial', effect: '-1 unhappy' },
  { id: 'walls', name: 'Walls', cost: 40, requires: 'masonry', effect: '+100% city defense' },
  { id: 'university', name: 'University', cost: 100, requires: 'education', effect: '+50% science' },
  { id: 'factory', name: 'Factory', cost: 120, requires: 'industrialization', effect: '+50% shields' },
  { id: 'palace', name: 'Palace', cost: 100, effect: 'Capital; reduces corruption' },
  {
    id: 'oracle',
    name: 'Oracle of Epochs',
    cost: 200,
    requires: 'mysticism',
    effect: 'Wonder: +2 happy all cities',
  },
  {
    id: 'colossus',
    name: 'Colossus of Dawn',
    cost: 200,
    requires: 'bronze_working',
    effect: 'Wonder: +1 trade coastal',
  },
  {
    id: 'apollo',
    name: 'Epoch Spire',
    cost: 400,
    requires: 'space_flight',
    effect: 'Wonder: Science Victory',
  },
];

export const TECHS: TechDef[] = [
  { id: 'alphabet', name: 'Alphabet', cost: 20, requires: [], unlocks: 'Writing path', era: 'ancient' },
  { id: 'pottery', name: 'Pottery', cost: 15, requires: [], unlocks: 'Granary', era: 'ancient' },
  { id: 'ceremonial', name: 'Ceremonial Burial', cost: 15, requires: [], unlocks: 'Temple', era: 'ancient' },
  { id: 'masonry', name: 'Masonry', cost: 25, requires: [], unlocks: 'Walls', era: 'ancient' },
  { id: 'bronze_working', name: 'Bronze Working', cost: 25, requires: [], unlocks: 'Spearman', era: 'ancient' },
  { id: 'archery', name: 'Archery', cost: 20, requires: [], unlocks: 'Archer', era: 'ancient' },
  { id: 'horseback', name: 'Horseback Riding', cost: 30, requires: [], unlocks: 'Horseman', era: 'ancient' },
  { id: 'wheel', name: 'The Wheel', cost: 30, requires: [], unlocks: 'Roads bonus', era: 'ancient' },
  { id: 'writing', name: 'Writing', cost: 35, requires: ['alphabet'], unlocks: 'Library', era: 'ancient' },
  { id: 'mysticism', name: 'Mysticism', cost: 40, requires: ['ceremonial'], unlocks: 'Oracle', era: 'ancient' },
  { id: 'iron_working', name: 'Iron Working', cost: 45, requires: ['bronze_working'], unlocks: 'Swordsman', era: 'classical' },
  { id: 'mathematics', name: 'Mathematics', cost: 50, requires: ['alphabet', 'masonry'], unlocks: 'Catapult path', era: 'classical' },
  { id: 'currency', name: 'Currency', cost: 40, requires: ['bronze_working'], unlocks: 'Marketplace', era: 'classical' },
  { id: 'literacy', name: 'Literacy', cost: 50, requires: ['writing'], unlocks: 'Education path', era: 'classical' },
  { id: 'philosophy', name: 'Philosophy', cost: 55, requires: ['mysticism', 'literacy'], unlocks: 'Republic path', era: 'classical' },
  { id: 'republic', name: 'Republic', cost: 60, requires: ['literacy'], unlocks: 'Government', era: 'classical' },
  { id: 'monarchy', name: 'Monarchy', cost: 55, requires: ['ceremonial', 'writing'], unlocks: 'Government', era: 'classical' },
  { id: 'construction', name: 'Construction', cost: 60, requires: ['masonry', 'mathematics'], unlocks: 'Aqueduct', era: 'classical' },
  { id: 'engineering', name: 'Engineering', cost: 70, requires: ['construction', 'wheel'], unlocks: 'Roads+', era: 'medieval' },
  { id: 'feudalism', name: 'Feudalism', cost: 65, requires: ['monarchy', 'iron_working'], unlocks: 'Chivalry path', era: 'medieval' },
  { id: 'chivalry', name: 'Chivalry', cost: 75, requires: ['feudalism', 'horseback'], unlocks: 'Knight', era: 'medieval' },
  { id: 'theology', name: 'Theology', cost: 70, requires: ['philosophy', 'feudalism'], unlocks: 'Cathedral', era: 'medieval' },
  { id: 'education', name: 'Education', cost: 80, requires: ['philosophy'], unlocks: 'University', era: 'medieval' },
  { id: 'invention', name: 'Invention', cost: 85, requires: ['engineering', 'literacy'], unlocks: 'Gunpowder path', era: 'medieval' },
  { id: 'gunpowder', name: 'Gunpowder', cost: 90, requires: ['invention', 'iron_working'], unlocks: 'Musketman', era: 'medieval' },
  { id: 'democracy', name: 'Democracy', cost: 100, requires: ['republic', 'literacy'], unlocks: 'Government', era: 'industrial' },
  { id: 'metallurgy', name: 'Metallurgy', cost: 95, requires: ['gunpowder', 'university_tech'], unlocks: 'Cannon', era: 'industrial' },
  { id: 'university_tech', name: 'University', cost: 80, requires: ['education'], unlocks: 'Campus', era: 'medieval' },
  { id: 'magnetism', name: 'Magnetism', cost: 90, requires: ['physics'], unlocks: 'Navigation', era: 'industrial' },
  { id: 'physics', name: 'Physics', cost: 85, requires: ['education', 'invention'], unlocks: 'Science', era: 'industrial' },
  { id: 'steam_power', name: 'Steam Power', cost: 110, requires: ['physics', 'metallurgy'], unlocks: 'Railroad path', era: 'industrial' },
  { id: 'railroad', name: 'Railroad', cost: 120, requires: ['steam_power'], unlocks: 'Double move roads', era: 'industrial' },
  { id: 'industrialization', name: 'Industrialization', cost: 130, requires: ['railroad'], unlocks: 'Factory', era: 'industrial' },
  { id: 'rifling', name: 'Rifling', cost: 115, requires: ['metallurgy'], unlocks: 'Rifleman', era: 'industrial' },
  { id: 'military_tradition', name: 'Military Tradition', cost: 110, requires: ['chivalry', 'gunpowder'], unlocks: 'Cavalry', era: 'industrial' },
  { id: 'combustion', name: 'Combustion', cost: 140, requires: ['industrialization', 'steam_power'], unlocks: 'Automobile', era: 'industrial' },
  { id: 'automobile', name: 'Automobile', cost: 150, requires: ['combustion'], unlocks: 'Tank', era: 'industrial' },
  { id: 'electronics', name: 'Electronics', cost: 160, requires: ['industrialization', 'physics'], unlocks: 'Modern age', era: 'industrial' },
  { id: 'space_flight', name: 'Space Flight', cost: 200, requires: ['electronics', 'automobile'], unlocks: 'Epoch Spire', era: 'industrial' },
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
];
