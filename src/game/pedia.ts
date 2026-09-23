/**
 * Civilopedia — read-only encyclopedia entries from game data (original text only).
 */
import {
  UNIT_TYPES,
  BUILDINGS,
  TECHS,
  TERRAIN_YIELD,
  type Terrain,
  type UnitType,
  type BuildingType,
  type TechDef,
  type GovernmentDef,
} from './types';
import { GOVERNMENTS } from './government';

export type PediaCategory = 'units' | 'buildings' | 'techs' | 'governments' | 'terrain' | 'rules';

export interface PediaEntry {
  id: string;
  category: PediaCategory;
  name: string;
  /** Short list subtitle */
  blurb: string;
  /** Detail lines for the pane */
  lines: string[];
}

const TERRAIN_NAMES: Record<Terrain, string> = {
  ocean: 'Ocean',
  grassland: 'Grassland',
  plains: 'Plains',
  forest: 'Forest',
  hills: 'Hills',
  mountains: 'Mountains',
  desert: 'Desert',
  swamp: 'Swamp',
  river: 'River',
};

function unitEntry(u: UnitType): PediaEntry {
  const req = u.requires ? `Requires ${u.requires.replace(/_/g, ' ')}` : 'No tech requirement';
  const extras: string[] = [];
  if (u.settler) extras.push('Can found cities and improve tiles');
  if (u.transport) extras.push(`Transport capacity: ${u.transport}`);
  if (u.fuel) extras.push(`Fuel / range: ${u.fuel}`);
  if (u.coastalOnly) extras.push('Coastal waters only');
  if (u.spy) extras.push('Espionage actions');
  if (u.caravan) extras.push('Establishes trade routes');
  if (u.popCost) extras.push(`Costs ${u.popCost} population; a size-${u.popCost} city cannot finish it`);
  if (u.antiMounted) extras.push('Defense ×2 against mounted units');
  if (u.mounted) extras.push('Mounted (Spearmen defend ×2 against it)');
  if (u.ignoreZoc) extras.push('Ignores zones of control');
  if (u.amphibious) extras.push('May attack straight from a ship');
  if (u.attack <= 0) extras.push('Cannot attack');
  if (u.obsoleteBy) {
    const next = UNIT_TYPES.find((x) => x.id === u.obsoleteBy);
    extras.push(`Obsolete once ${next?.name ?? u.obsoleteBy} is available`);
  }
  const hp = u.hp ?? 10;
  const fp = u.firepower ?? 1;
  return {
    id: u.id,
    category: 'units',
    name: u.name,
    blurb: `${u.domain} · A${u.attack}/D${u.defense} · Mv ${u.moves} · HP ${hp / 10} · FP ${fp} · ${u.cost} shields`,
    lines: [
      `Domain: ${u.domain} · Role: ${u.role}`,
      `Attack ${u.attack} · Defense ${u.defense} · Moves ${u.moves}`,
      `Hit points ${hp} · Firepower ${fp} (each won combat round deals ${fp * 10} damage)`,
      `Production cost: ${u.cost} shields`,
      req,
      ...extras,
    ],
  };
}

function buildingEntry(b: BuildingType): PediaEntry {
  const req = b.requires ? `Requires ${b.requires.replace(/_/g, ' ')}` : 'No tech requirement';
  const kind = b.wonder ? 'Wonder' : 'Improvement';
  return {
    id: b.id,
    category: 'buildings',
    name: b.name,
    blurb: `${kind} · ${b.cost} shields · maint ${b.maintenance}`,
    lines: [
      kind,
      `Effect: ${b.effect}`,
      `Production cost: ${b.cost} shields`,
      `Maintenance: ${b.maintenance} gold/turn`,
      b.wonder || b.id === 'palace'
        ? 'Cannot be sold'
        : `Sell refund: ${Math.floor(b.cost / 2)} gold`,
      req,
    ],
  };
}

function techEntry(t: TechDef): PediaEntry {
  const prereq =
    t.requires.length === 0
      ? 'No prerequisites'
      : `Requires: ${t.requires.map((r) => r.replace(/_/g, ' ')).join(', ')}`;
  return {
    id: t.id,
    category: 'techs',
    name: t.name,
    blurb: `${t.era} · ${t.cost} beakers · ${t.unlocks}`,
    lines: [
      `Era: ${t.era}`,
      `Research cost: ${t.cost} beakers`,
      `Unlocks: ${t.unlocks}`,
      prereq,
    ],
  };
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function govEntry(g: GovernmentDef): PediaEntry {
  const req = g.requires ? `Requires ${g.requires.replace(/_/g, ' ')}` : 'Available from start';
  return {
    id: g.id,
    category: 'governments',
    name: g.name,
    blurb: g.desc,
    lines: [
      g.desc,
      g.corruptionPerTile > 0
        ? `Corruption: ${pct(g.corruptionBase)} + ${pct(g.corruptionPerTile)} per tile from the capital (max ${pct(g.corruptionCap)})`
        : `Corruption: flat ${pct(g.corruptionBase)}, regardless of distance`,
      g.science !== 1 ? `Science ×${g.science}` : '',
      g.tilePenalty ? '−1 on tiles yielding more than 2 food/shields/trade (lifted while celebrating)' : '',
      g.tradeBonus ? '+1 trade on tiles that already yield trade' : '',
      g.celebrationTrade ? 'Celebrating cities: +1 trade on trade tiles' : '',
      g.raptureGrow ? 'Celebrating cities with a food surplus grow +1 each turn' : '',
      `Unit support: ${g.unitSupportPerCity} free per city, then 1 shield each; Settlers eat ${g.settlerFood} food`,
      g.martialLawMax > 0
        ? `Martial law: up to ${g.martialLawMax} units each calm ${g.martialLawEach} unhappy citizen${g.martialLawEach > 1 ? 's' : ''}`
        : '',
      g.unhappyPerAggressor > 0
        ? `Each aggressive unit abroad makes ${g.unhappyPerAggressor} citizen${g.unhappyPerAggressor > 1 ? 's' : ''} unhappy`
        : '',
      g.noUnhappy ? 'No citizen is ever unhappy' : '',
      g.tithes ? 'Tithes: temples, colosseums and cathedrals also pay gold' : '',
      g.collapsesOnDisorder ? 'Two turns of civil disorder topple the government' : '',
      g.empireBase < 50
        ? `Empire size: beyond ${g.empireBase} cities, one fewer content citizen per ${g.empireStep} cities`
        : '',
      req,
    ].filter(Boolean),
  };
}

function terrainEntry(terrain: Terrain): PediaEntry {
  const y = TERRAIN_YIELD[terrain];
  return {
    id: terrain,
    category: 'terrain',
    name: TERRAIN_NAMES[terrain],
    blurb: `Food ${y.food} · Shields ${y.shields} · Trade ${y.trade} · move ${y.moveCost} · def ×${y.defense}`,
    lines: [
      `Food ${y.food} · Shields ${y.shields} · Trade ${y.trade}`,
      `Move cost: ${y.moveCost === 99 ? 'impassable (land units)' : String(y.moveCost)} (roads and rivers 1/3, rail free)`,
      `Defense multiplier: ×${y.defense}${terrain === 'ocean' ? '' : ' (rivers ×1.25 more)'}`,
      terrain === 'river' ? 'River is an overlay on land biomes in play.' : '',
    ].filter(Boolean),
  };
}

/** Core rules reference (combat, movement, happiness, support). Original text. */
const RULES: { id: string; name: string; blurb: string; lines: string[] }[] = [
  {
    id: 'rules_combat',
    name: 'Combat',
    blurb: 'Rounds of attack vs defense; firepower sets the damage',
    lines: [
      'Each round the attacker wins with chance Attack ÷ (Attack + Defense). The loser of the round loses 10 HP per point of the winner\'s firepower. Fights continue until one unit dies; the winner keeps its wounds.',
      'Defense multipliers: hills ×1.5, mountains ×2, forest/swamp ×1.25, river ×1.25; fortified or inside a city ×1.5; fortress ×2.',
      'City Walls triple defense against land attacks; a Coastal Battery doubles it against ships; a Flak Battery doubles it against aircraft.',
      'Veterans fight at +50%. Spearmen defend at ×2 against mounted units. Ships bombarding land fight at firepower 1 on both sides.',
      'The strongest defender on a tile always answers the attack. If it loses outside a city or fortress, every unit on that tile is destroyed.',
      'Units with 0 attack cannot attack. An attack costs one move point.',
    ],
  },
  {
    id: 'rules_movement',
    name: 'Movement & Zones of Control',
    blurb: 'Terrain costs, roads, rail, and enemy zones of control',
    lines: [
      'Grassland/plains/desert cost 1 move, hills/forest/swamp 2, mountains 3. Moving road to road (cities count as roads) or along a river costs 1/3; rail to rail is free.',
      'A unit with full moves, or at least one whole move left, may always enter an adjacent tile.',
      'Damaged land units move in proportion to their remaining HP (at least 1).',
      'Zone of control: a land unit may not move directly from one tile next to an enemy land unit to another such tile, unless it enters its own city or a tile holding its own units. Envoys, Agents, Caravans and Freight ignore zones of control.',
      'Healing: resting units recover 10% (25% in a fortress); units in their own city recover a third, or fully with Barracks / Port Facility / Airport.',
    ],
  },
  {
    id: 'rules_happiness',
    name: 'Happiness & Celebration',
    blurb: 'Content limit, luxuries, martial law, disorder',
    lines: [
      'The first 4 working citizens of a city are content (difficulty adjusts this for the player); the rest are unhappy. Large empires lose content citizens depending on government.',
      'Every 2 luxuries turn a content citizen happy (or an unhappy one content). Entertainers produce 2 luxuries each.',
      'Temples, Colosseums and Cathedrals calm unhappy citizens. Under Autocracy, Monarchy and Collective, military units in a city impose martial law.',
      'Under Senate and Commonwealth, aggressive units deployed abroad make citizens unhappy, and wars breed weariness.',
      'Civil disorder (more unhappy than happy): the city produces no shields, taxes or science.',
      'Celebration: size 3+, more than half happy and none unhappy. Autocracy loses its tile penalty; Monarchy/Collective/Senate/Commonwealth gain +1 trade on trade tiles; Senate/Commonwealth cities also grow by 1 each turn.',
    ],
  },
  {
    id: 'rules_growth',
    name: 'Growth & Unit Support',
    blurb: 'Food box, Settlers, shield upkeep',
    lines: [
      'The food box grows with city size. A Granary keeps half the box when the city grows. Starvation disbands a food-eating Settler first, then shrinks the city.',
      'Settlers cost 1 population; a size-1 city waits until it grows. Settlers can rejoin a city.',
      'Each city supports the units it built. Beyond the government\'s free units each costs 1 shield; Settlers also eat food. A shortfall disbands units.',
      'If the treasury cannot pay building upkeep, an improvement is sold.',
      'Land military units can pillage tile improvements (farmland, irrigation, mines, fortresses, rail, roads) — on foreign land only at war.',
    ],
  },
];

function rulesEntries(): PediaEntry[] {
  return RULES.map((r) => ({ ...r, category: 'rules' as const }));
}

let _cache: PediaEntry[] | null = null;

export function allPediaEntries(): PediaEntry[] {
  if (_cache) return _cache;
  _cache = [
    ...UNIT_TYPES.map(unitEntry),
    ...BUILDINGS.map(buildingEntry),
    ...TECHS.map(techEntry),
    ...GOVERNMENTS.map(govEntry),
    ...(Object.keys(TERRAIN_YIELD) as Terrain[]).map(terrainEntry),
    ...rulesEntries(),
  ];
  return _cache;
}

export const PEDIA_CATEGORIES: { id: PediaCategory; label: string }[] = [
  { id: 'units', label: 'Units' },
  { id: 'buildings', label: 'Buildings' },
  { id: 'techs', label: 'Techs' },
  { id: 'governments', label: 'Governments' },
  { id: 'terrain', label: 'Terrain' },
  { id: 'rules', label: 'Rules' },
];

export function filterPediaEntries(
  category: PediaCategory | 'all',
  query: string
): PediaEntry[] {
  const q = query.trim().toLowerCase();
  return allPediaEntries().filter((e) => {
    if (category !== 'all' && e.category !== category) return false;
    if (!q) return true;
    return (
      e.name.toLowerCase().includes(q) ||
      e.blurb.toLowerCase().includes(q) ||
      e.lines.some((l) => l.toLowerCase().includes(q)) ||
      e.id.toLowerCase().includes(q)
    );
  });
}
