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

export type PediaCategory = 'units' | 'buildings' | 'techs' | 'governments' | 'terrain';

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
  return {
    id: u.id,
    category: 'units',
    name: u.name,
    blurb: `${u.domain} · A${u.attack}/D${u.defense} · Mv ${u.moves} · ${u.cost} shields`,
    lines: [
      `Domain: ${u.domain} · Role: ${u.role}`,
      `Attack ${u.attack} · Defense ${u.defense} · Moves ${u.moves}`,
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

function govEntry(g: GovernmentDef): PediaEntry {
  const req = g.requires ? `Requires ${g.requires.replace(/_/g, ' ')}` : 'Available from start';
  return {
    id: g.id,
    category: 'governments',
    name: g.name,
    blurb: g.desc,
    lines: [
      g.desc,
      `Corruption ×${g.corruption} · Production ×${g.production} · Science ×${g.science}`,
      `Free unit support: ${g.unitSupportFree} + ${g.unitSupportPerCity}/city`,
      `Happiness bonus: ${g.happiness}`,
      req,
    ],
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
      `Move cost: ${y.moveCost === 99 ? 'impassable (land units)' : String(y.moveCost)}`,
      `Defense multiplier: ×${y.defense}`,
      terrain === 'river' ? 'River is an overlay on land biomes in play.' : '',
    ].filter(Boolean),
  };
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
  ];
  return _cache;
}

export const PEDIA_CATEGORIES: { id: PediaCategory; label: string }[] = [
  { id: 'units', label: 'Units' },
  { id: 'buildings', label: 'Buildings' },
  { id: 'techs', label: 'Techs' },
  { id: 'governments', label: 'Governments' },
  { id: 'terrain', label: 'Terrain' },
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
