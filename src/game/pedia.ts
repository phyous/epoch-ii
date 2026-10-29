import { TECH_CATEGORY_LABEL, techUnlockList } from './tech';
/**
 * Civilopedia — read-only encyclopedia entries from game data (original text only).
 */
import {
  UNIT_TYPES,
  BUILDINGS,
  TECHS,
  TERRAIN_YIELD,
  TERRAIN_NAMES,
  TERRAFORM,
  SPECIALS,
  RIVER_TRADE,

  type SpecialDef,
  type Terrain,
  type UnitType,
  type BuildingType,
  type TechDef,
  type GovernmentDef,
} from './types';
import { GOVERNMENTS } from './government';
import { plural } from './plural';
import { RIVER_BONUS } from './combat';
import { ROAD_COST } from './pathfinding';

export type PediaCategory = 'units' | 'buildings' | 'wonders' | 'techs' | 'governments' | 'terrain' | 'resources' | 'rules';

export interface PediaEntry {
  id: string;
  category: PediaCategory;
  name: string;
  /** Short list subtitle */
  blurb: string;
  /** Detail lines for the pane */
  lines: string[];
}

/**
 * Cross-reference token: `[[id]]` in a detail line renders as a link to that entry
 * (the UI swaps in the entry's name; search sees the name too).
 */
export function ref(id: string): string {
  return `[[${id}]]`;
}

const REF_RE = /\[\[([a-z0-9_]+)\]\]/g;

/** Display name for an entry id (techs, units, buildings, governments, terrain). */
export function pediaName(id: string): string {
  return (
    TECHS.find((t) => t.id === id)?.name ??
    UNIT_TYPES.find((u) => u.id === id)?.name ??
    BUILDINGS.find((b) => b.id === id)?.name ??
    GOVERNMENTS.find((g) => g.id === id)?.name ??
    (TERRAIN_NAMES as Record<string, string>)[id] ??
    id.replace(/_/g, ' ')
  );
}

/** A line with its `[[id]]` tokens replaced by names (plain text). */
export function plainLine(line: string): string {
  return line.replace(REF_RE, (_, id: string) => pediaName(id));
}

/** Split a line into text and link parts for rendering. */
export function lineParts(line: string): ({ text: string } | { id: string; name: string })[] {
  const out: ({ text: string } | { id: string; name: string })[] = [];
  let last = 0;
  for (const m of line.matchAll(REF_RE)) {
    if (m.index! > last) out.push({ text: line.slice(last, m.index) });
    out.push({ id: m[1]!, name: pediaName(m[1]!) });
    last = m.index! + m[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last) });
  return out;
}

const refList = (ids: string[]) => ids.map(ref).join(', ');

function unitEntry(u: UnitType): PediaEntry {
  const req = u.unbuildable
    ? u.id === 'barbarian_leader'
      ? 'Barbarians only: never built'
      : 'No longer built (kept from older games)'
    : u.nuclear
      ? `Requires ${ref(u.requires ?? '')} and the Manhattan Project built by any civilization`
      : u.requires
        ? `Requires ${ref(u.requires)}`
        : 'No tech requirement';
  const extras: string[] = [];
  if (u.settler) extras.push('Can found cities and improve tiles');
  if (u.transport) extras.push(`Transport capacity: ${u.transport} (tap land next to the ship to unload there)`);
  if (u.fuel) {
    const turns = Math.max(1, Math.round(u.fuel / Math.max(1, u.moves)));
    extras.push(`Range: ${turns} turn${turns > 1 ? 's' : ''} aloft (${u.fuel} moves); must end ${turns > 1 ? 'its second' : 'each'} turn in a city, airbase or carrier or it crashes`);
  }
  if (u.domain === 'air' && !u.interceptor && !u.hpDrain) extras.push('Only Fighters can attack it in flight');
  if (u.interceptor) extras.push('Can attack aircraft in flight; catches Helicopters at FP 1; defends ×2 against Bombers');
  if (u.coastalOnly) extras.push('Must stay next to land (Seafaring or the Beacon of the Straits lifts this); may be lost ending a turn at sea');
  if (u.vision && u.vision > 1) extras.push(`Sees ${u.vision} tiles`);
  if (u.submerged) extras.push('Submerged: hidden unless a unit is next to it; attacks ships only');
  if (u.detectsSubs) extras.push('Spots submarines next to it');
  if (u.carriesMissiles) extras.push(`Carries up to ${u.carriesMissiles} missiles`);
  if (u.nuclear) extras.push('Nuclear warhead: destroys every unit within 1 tile, halves city populations and leaves fallout; SDI Defense shoots it down within 3 tiles');
  if (u.spy) extras.push(u.id === 'agent' ? 'Espionage: all missions; may escape home and become a veteran' : 'Espionage: consumed by each mission');
  if (u.caravan) extras.push('Establishes trade routes');
  if (u.popCost) extras.push(`Costs ${u.popCost} population; a size-${u.popCost} city cannot finish it`);
  if (u.antiMounted) extras.push('Defense ×2 against mounted units');
  if (u.mounted) extras.push('Mounted (Pikemen defend ×2 against it)');
  if (u.ignoreZoc) extras.push('Ignores zones of control');
  if (u.amphibious) extras.push('May attack straight from a ship');
  if (u.allTerrainAsRoad) extras.push('Treats all land as road (1/3 move per tile)');
  if (u.ignoreWalls) extras.push('Ignores City Walls');
  if (u.bombard) extras.push('Bomber: an attack ends its turn; it stays aloft');
  if (u.missile) extras.push('One-shot: destroyed after it strikes');
  if (u.carriesAir) extras.push(`Carrier deck: carries up to ${u.carriesAir} aircraft, which sail with it, refuel aboard and launch from it`);
  if (u.paradropRange) extras.push(`Paradrop from a city up to ${u.paradropRange} tiles (full moves)`);
  if (u.engineer) extras.push('Double work speed (one move per job); may Transform terrain');
  if (u.antiAir) extras.push(`Defense ×${u.antiAir} against aircraft`);
  if (u.hpDrain) extras.push(`Loses ${u.hpDrain} HP each turn away from a city or carrier`);
  if (u.attack <= 0) extras.push('Cannot attack');
  if (u.obsoleteBy) {
    const next = UNIT_TYPES.find((x) => x.id === u.obsoleteBy);
    extras.push(`Obsolete once ${next ? ref(next.id) : u.obsoleteBy} is available`);
  }
  const hp = u.hp ?? 10;
  const fp = u.firepower ?? 1;
  return {
    id: u.id,
    category: 'units',
    name: u.name,
    blurb: `${u.domain} · A${u.attack}/D${u.defense} · Mv ${u.moves} · HP ${hp} · FP ${fp} · ${u.cost} shields`,
    lines: [
      `Domain: ${u.domain} · Role: ${u.role}`,
      `Attack ${u.attack} · Defense ${u.defense} · Moves ${u.moves}`,
      `Hit points ${hp} · Firepower ${fp} (each won combat round deals ${fp} damage)`,
      `Production cost: ${u.cost} shields`,
      req,
      ...extras,
    ],
  };
}


function buildingEntry(b: BuildingType): PediaEntry {
  const req = b.requires ? `Requires ${ref(b.requires)}` : 'No tech requirement';
  const kind = b.wonder ? 'Wonder' : b.spacePart ? 'Spaceship part' : 'Improvement';
  const extra: string[] = [];
  if (b.wonder)
    extra.push(
      'Only one civilization may build it. If a rival finishes it first, cities racing for it keep their shields: they switch free to another wonder (to a unit or improvement at half).'
    );
  if (b.obsoleteBy) extra.push(`Effect ends once its owner learns ${ref(b.obsoleteBy)}.`);
  if (b.spacePart) extra.push('Needs the Epoch Spire standing somewhere in the world. Adds to your spaceship (launch from the capital).');
  if (b.requiresCoast) extra.push('Coastal cities only.');
  return {
    id: b.id,
    category: b.wonder ? 'wonders' : 'buildings',
    name: b.name,
    blurb: `${kind} · ${b.cost} shields · maint ${b.maintenance}`,
    lines: [
      kind,
      `Effect: ${b.effect}`,
      `Production cost: ${b.cost} shields`,
      `Maintenance: ${b.maintenance} gold/turn`,
      b.wonder || b.id === 'palace'
        ? 'Cannot be sold'
        : `Sells for ${b.cost} gold (one sale per city per turn)`,
      req,
      ...extra,
    ],
  };
}

function techEntry(t: TechDef): PediaEntry {
  const prereq = t.requires.length === 0 ? 'No prerequisites' : `Requires: ${refList(t.requires)}`;
  const leads = TECHS.filter((x) => x.requires.includes(t.id)).map((x) => x.id);
  const units = UNIT_TYPES.filter((u) => u.requires === t.id).map((u) => u.id);
  const blds = BUILDINGS.filter((b) => b.requires === t.id).map((b) => b.id);
  const govs = GOVERNMENTS.filter((g) => g.requires === t.id).map((g) => g.id);
  const allows = [...units, ...blds, ...govs];
  return {
    id: t.id,
    category: 'techs',
    name: t.name,
    blurb: `${t.category ? `${TECH_CATEGORY_LABEL[t.category]!.label} · ` : ''}${t.era} · base ${t.cost} beakers · ${techUnlockList(t.id).join(' / ') || t.unlocks}`,
    lines: [
      t.category ? `Category: ${TECH_CATEGORY_LABEL[t.category]!.label}` : '',
      `Era: ${t.era}`,
      `Base research cost: ${t.cost} beakers (scaled in-game by map size, difficulty, and techs known)`,
      `Unlocks: ${techUnlockList(t.id).join(' / ') || t.unlocks}`,
      prereq,
      ...(allows.length ? [`Allows: ${refList(allows)}`] : []),
      ...(leads.length ? [`Leads to: ${refList(leads)}`] : []),
    ].filter(Boolean),
  };
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function govEntry(g: GovernmentDef): PediaEntry {
  const req = g.requires ? `Requires ${ref(g.requires)}` : 'Available from start';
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
      `Ruler title: ${g.rulerTitle} (celebrations are "We Love the ${g.rulerTitle} Day")`,
      (g.wasteCap ?? 0) > 0
        ? `Waste: ${(g.wastePerTile ?? 0) > 0 ? `${pct(g.wasteBase ?? 0)} + ${pct(g.wastePerTile ?? 0)} per tile from the capital (max ${pct(g.wasteCap ?? 0)})` : `flat ${pct(g.wasteBase ?? 0)}`} of shields`
        : 'Waste: none',
      g.science !== 1 ? `Science ×${g.science}` : '',
      g.tilePenalty ? `−1 on tiles yielding more than 2 food/shields/trade${g.celebrationLiftsPenalty ? ' (lifted while celebrating)' : ''}` : '',
      g.tradeBonus ? '+1 trade on tiles that already yield trade' : '',
      g.celebrationTrade ? 'Celebrating cities: +1 trade on trade tiles' : '',
      g.raptureGrow ? 'Celebrating cities with a food surplus grow +1 each turn' : '',
      `Unit support: ${g.unitSupportPerCity} free per city, then 1 shield each; Settlers eat ${g.settlerFood} food`,
      g.martialLawMax > 0
        ? `Martial law: up to ${g.martialLawMax} units each calm ${g.martialLawEach} unhappy citizen${g.martialLawEach > 1 ? 's' : ''}`
        : '',
      g.unhappyPerAggressor > 0
        ? `Each aggressive unit abroad${g.firstAggressorFree ? ' beyond the first' : ''} makes ${g.unhappyPerAggressor} citizen${g.unhappyPerAggressor > 1 ? 's' : ''} unhappy (a Police Station: 1 fewer each)`
        : '',
      g.freeGovUnits ? 'Fanatics can be built and cost no shields' : '',
      g.noUnhappy ? 'No citizen is ever unhappy' : '',
      g.tithes ? 'Tithes: temples, colosseums and cathedrals pay gold instead of upkeep' : '',
      g.collapsesOnDisorder ? `${g.collapseTurns ?? 2} turns of civil disorder in a city topple the government` : '',
      g.id === 'commonwealth' ? 'Spies cannot incite its cities; a Courthouse makes 1 citizen happy' : '',
      g.noEmpireUnhappy ? 'No unhappiness from empire size' : '',
      g.empireBase < 50
        ? `Empire size: beyond ${g.empireBase} cities, one fewer content citizen per ${g.empireStep} cities`
        : '',
      req,
    ].filter(Boolean),
  };
}

function specialEntry(sp: SpecialDef): PediaEntry {
  const bits: string[] = [];
  if (sp.food) bits.push(`+${sp.food} food`);
  if (sp.shields) bits.push(`+${plural(sp.shields, 'shield')}`);
  if (sp.trade) bits.push(`+${sp.trade} trade`);
  const where = sp.terrains.map((t) => TERRAIN_NAMES[t]).join(' / ');
  return {
    id: `res_${sp.id}`,
    category: 'resources',
    name: sp.name,
    blurb: `${where} · ${bits.join(' · ')}`,
    lines: [
      `Found on: ${where}`,
      `Bonus over the base terrain: ${bits.join(', ')}`,
      'Special resources appear on about one land tile in twelve, plus Fish and Whales in shallow seas.',
      'Terraforming the tile into another terrain hides the resource; restoring the terrain brings it back.',
    ],
  };
}

function terraformLine(terrain: Terrain): string {
  const tf = TERRAFORM[terrain];
  const part = (v: number | Terrain | null, what: string) =>
    v === null ? 'no' : typeof v === 'number' ? `+${plural(v, what)}` : `becomes ${TERRAIN_NAMES[v]}`;
  return `Irrigate: ${part(tf.irrigate, 'food')} · Mine: ${part(tf.mine, 'shield')} · Transform (Engineers): ${tf.transform ? TERRAIN_NAMES[tf.transform] : 'no'}`;
}

/**
 * PEDIA-RIVER-STALE: a river is an overlay on a land tile, not a terrain of its own. The
 * entry lists only what the overlay changes, with the numbers the game uses.
 */
function riverEntry(): PediaEntry {
  const third = ROAD_COST === 1 / 3 ? '1/3' : String(Math.round(ROAD_COST * 100) / 100);
  const irrigable = (Object.keys(TERRAFORM) as Terrain[])
    .filter((t) => t !== 'river' && typeof TERRAFORM[t].irrigate === 'number')
    .map((t) => TERRAIN_NAMES[t].toLowerCase());
  return {
    id: 'river',
    category: 'terrain',
    name: TERRAIN_NAMES.river,
    blurb: `Overlay on land · +${RIVER_TRADE} trade · defence ×${RIVER_BONUS} · move ${third} along it`,
    lines: [
      'A river runs across a land tile; the tile keeps its own terrain, food and shields.',
      `Trade: +${RIVER_TRADE} on the tile (a Tundra tile with a river gives 1 food, 0 shields, 1 trade).`,
      `Defence: units on a river tile defend at ×${RIVER_BONUS}, on top of the terrain's own multiplier.`,
      `Movement: moving from one river tile to the next costs ${third} of a move, like a road.`,
      `Irrigation: a river is a water source for its own tile and the eight around it. It does not make terrain irrigable: only ${irrigable.join(', ')} can be irrigated.`,
      'Roads on a river tile need Bridge Building.',
    ],
  };
}

function terrainEntry(terrain: Terrain): PediaEntry {
  if (terrain === 'river') return riverEntry();
  const y = TERRAIN_YIELD[terrain];
  const specials = SPECIALS.filter((s) => s.terrains.includes(terrain)).map((s) => s.name);
  return {
    id: terrain,
    category: 'terrain',
    name: TERRAIN_NAMES[terrain],
    blurb: `Food ${y.food} · Shields ${y.shields} · Trade ${y.trade} · move ${y.moveCost} · def ×${y.defense}`,
    lines: [
      `Food ${y.food} · Shields ${y.shields} · Trade ${y.trade}`,
      `Move cost: ${y.moveCost === 99 ? 'impassable (land units)' : String(y.moveCost)} (roads and rivers 1/3, rail free)`,
      `Defense multiplier: ×${y.defense}${terrain === 'ocean' ? '' : ' (rivers ×1.5 more)'}`,
      terrain === 'glacier' || terrain === 'tundra' ? 'Found near the poles.' : '',
      terrain === 'jungle' ? 'Found near the equator.' : '',
      specials.length ? `Special resources: ${specials.join(', ')}` : '',
      terrain === 'ocean' ? '' : terraformLine(terrain),
    ].filter(Boolean),
  };
}

/** Terrain the city square irrigates by itself (numeric irrigation bonus in TERRAFORM). */
const CITY_SQUARE_IRRIGABLE = (Object.keys(TERRAFORM) as Terrain[])
  .filter((t) => t !== 'river' && typeof TERRAFORM[t].irrigate === 'number')
  .map((t) => TERRAIN_NAMES[t].toLowerCase())
  .join(', ');

/** Core rules reference (combat, movement, happiness, support). Original text. */
const RULES: { id: string; name: string; blurb: string; lines: string[] }[] = [
  {
    id: 'rules_combat',
    name: 'Combat',
    blurb: 'Rounds of attack vs defense; firepower sets the damage',
    lines: [
      'Each round the attacker wins with chance Attack ÷ (Attack + Defense). The loser of the round loses HP equal to the winner\'s firepower (units have 10, 20, 30 or 40 HP). Fights continue until one unit dies; the winner keeps its wounds.',
      'Defense multipliers: hills ×2, mountains ×3, forest/jungle/swamp ×1.5, river ×1.5; fortified or inside a city ×1.5; fortress ×2.',
      'City Walls triple defense against land attacks; a Coastal Battery doubles it against ships; a Flak Battery doubles it against aircraft; SDI Defense doubles it against missiles.',
      'Veterans fight at +50% (one veteran level). A winner becomes a veteran half the time. Barracks, Port Facility and Airport build veterans. Pikemen defend at ×2 against mounted units. Howitzers ignore City Walls; Shield Cruisers defend ×5 against aircraft. Ships bombarding land fight at firepower 1 on both sides.',
      'A unit with less than one full move left attacks at that fraction of its strength (1/3 move = 1/3 attack).',
      'Only Fighters can attack aircraft in flight (anyone may attack a Helicopter). Submarines attack ships only.',
      'The best defender on a tile (defense × HP × firepower; combat units before civilians) answers the attack. If it loses outside a city or fortress, every unit on that tile is destroyed.',
      'Barbarians attack at ×0.25 (Chieftain), ×0.5 (Warlord), ×0.75 (Prince) or ×1 (King) strength.',
      'Units with 0 attack cannot attack. An attack costs one move point.',
    ],
  },
  {
    id: 'rules_movement',
    name: 'Movement & Zones of Control',
    blurb: 'Terrain costs, roads, rail, and enemy zones of control',
    lines: [
      'Grassland/plains/desert cost 1 move, hills/forest/swamp 2, mountains 3. Moving road to road (cities count as roads) or along a river costs 1/3; rail to rail is free.',
      'A unit with full moves, or enough moves for the terrain, always enters an adjacent tile. With fewer moves left than the tile costs it may still try: it gets in with chance moves left ÷ cost, and otherwise stops for the turn.',
      'Damaged land units move in proportion to their remaining HP (at least 1).',
      'Most units see 1 tile; aircraft, Agents and big warships see 2. Submarines are hidden unless a unit is next to them.',
      'Allied units may enter each other\'s cities, share them and heal there.',
      'Aircraft must end their turn in a city, airbase or carrier (Bombers: within two turns) or they crash. Airports airlift one land unit per turn to another Airport city.',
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
      'When empire size pushes the content limit below zero, the extra citizens are Angry: they count as two unhappy for disorder and calm to unhappy first.',
      'A Temple calms 1 unhappy citizen (2 with Mysticism; the Oracle doubles it). A Colosseum calms 3 (4 with Electronics). A Cathedral calms 3 (+1 with Theology, −1 with Communism). Under Despotism, Monarchy and Communism, military units in a city impose martial law.',
      'Under The Republic and Democracy, aggressive units deployed abroad make citizens unhappy (the Senate forgives the first one per city). There is no unrest merely for being at war.',
      'Taxmen (+3 gold) and scientists (+3 beakers) need a city of size 5 or more; smaller cities may only have entertainers.',
      'Civil disorder (unhappy, with angry counting double, outnumber happy): the city produces no shields, taxes or science. Two turns of disorder topple a Democracy, three a Republic.',
      'Celebration ("We Love the <ruler> Day"): size 3+, at least half happy and none unhappy. Despotism loses its tile penalty; Monarchy/Communism/Fundamentalism gain +1 trade on trade tiles; Republic/Democracy cities grow by 1 each turn instead. Anarchy cancels celebrations.',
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
      'Cities cannot grow past 8 without an Aqueduct or past 16 without a Sewer System.',
      'Distant cities lose shields to waste (a Courthouse halves it); the capital has none. Building a Palace elsewhere moves the capital.',
      'Buy the rest of the current project for 2r + r²/20 gold (r = shields left); units cost double, wonders double, and an empty box doubles again. One improvement per city per turn may be sold, for its full shield cost.',
      'If the treasury cannot pay building upkeep, an improvement is sold. Anarchy collects no taxes and pays no upkeep.',
      'Land military units can pillage tile improvements (farmland, irrigation, mines, fortresses, rail, roads) — on foreign land only at war.',
    ],
  },
];

RULES.push(
  {
    id: 'rules_research',
    name: 'Research',
    blurb: 'Beakers, switching and research goals',
    lines: [
      'Your cities\' beakers (the science share of their trade, plus scientists) fill the advance you are researching; when it is complete you choose the next one.',
      'Switching to a different advance loses every beaker already collected toward the current one (Civ II rule). The game asks first whenever beakers would be lost; choosing the next advance after a discovery costs nothing.',
      'A research goal picks each prerequisite in turn and never interrupts the advance under way.',
    ],
  },
  {
    id: 'rules_trade',
    name: 'Trade Routes & Commodities',
    blurb: 'Caravans, routes, supply and demand',
    lines: [
      'Every city supplies three commodities (from the land it works) and demands three others. A Caravan or Freight carries one of its home city\'s supplies.',
      'In a city at least 10 tiles from home (any distance if foreign), a trade unit can open a trade route. Both cities earn (their trade + 4) ÷ 8 extra trade every turn, doubled for a foreign partner.',
      'Opening a route pays a one-time bonus in gold and beakers: (distance + 10) × both cities\' trade ÷ 24, doubled abroad, doubled across the sea, +50% for Freight, and multiplied by the cargo\'s price when the city demands it.',
      'A city holds at most 3 routes; a better new route replaces the weakest. "Enter marketplace" sells the cargo for the bonus without opening a route. Routes end when a partner city is captured or destroyed.',
    ],
  },
  {
    id: 'rules_terraform',
    name: 'Terraforming',
    blurb: 'Irrigate, mine, road, transform',
    lines: [
      'Settlers and Engineers improve the tile they stand on. Irrigation adds food and needs water next to it: a river, lake or ocean, an irrigated tile or a city.',
      'On some terrain the orders change the land instead: irrigating forest clears it to plains, irrigating swamp or jungle drains it to grassland, mining grassland or plains plants forest.',
      'Engineers work twice as fast (each job costs one move instead of the whole turn) and can Transform terrain in one full turn — e.g. swamp → plains, forest → grassland, glacier → tundra.',
      'Mines add shields on hills, mountains, desert and glacier. Roads add +1 trade on grassland, plains and desert only (a city square counts as a road).',
    ],
  },
  {
    id: 'rules_city_square',
    name: 'City Square',
    blurb: 'The city tile: free, irrigated where possible, at least 1 shield',
    lines: [
      'The tile a city stands on is always worked, for free, on top of its citizens.',
      `It counts as irrigated wherever the terrain can be irrigated, with no water source needed: +1 food on ${CITY_SQUARE_IRRIGABLE}. Forest, jungle, swamp, mountains and glacier get no irrigation. With a Supermarket the square counts as farmland (+50% food).`,
      'It always yields at least 1 shield, so a city on hills or grassland still builds.',
      'It counts as a road: +1 trade on grassland, plains and desert, and road movement into and out of the city. A river on the city tile adds its trade as usual.',
      'Example: a city on hills works a 2 food · 1 shield square; on grassland 3 food · 1 shield · 1 trade (before government penalties or bonuses).',
    ],
  },
  {
    id: 'rules_upgrades',
    name: 'Unit Upgrades',
    blurb: 'Obsolete units and Tinker\'s Workshop',
    lines: [
      'A unit is obsolete once its successor can be built; existing units stay in service.',
      'Units are never upgraded for gold. Tinker\'s Workshop (Leonardo) upgrades one obsolete unit for free every turn.',
    ],
  },
  {
    id: 'rules_espionage',
    name: 'Espionage',
    blurb: 'Envoys, Agents, missions and incidents',
    lines: [
      'Move an Envoy or Agent into a foreign city to choose a mission: establish an embassy (always succeeds), investigate the city, steal a technology, sabotage production or an improvement, or incite a revolt for gold. Agents may also poison the water supply, subvert a treaty partner\'s city at double price, and plant a nuclear device once the Manhattan Project exists.',
      'Envoys are used up by every mission and may rob each city only once. Agents may pick what to steal or sabotage (at more risk), may escape to the nearest city afterwards and may become veterans.',
      'Incite cost grows with the owner\'s treasury and the city\'s size and falls with distance from the capital; it halves for cities in disorder or without defenders and doubles with a Courthouse. Capitals and Democracy cities cannot be incited. The city\'s units and the units it supports change sides.',
      'An Envoy or Agent next to a lone foreign unit may bribe it (Agents may also sabotage it, halving its hit points). A bribed Barbarian Leader becomes an Envoy.',
      'Envoys and Agents inside a city defend it: each catches intruders 20% (Envoy), 40% (Agent) or 60% (veteran Agent) of the time, up to three. A mission that is exposed causes an international incident.',
    ],
  },
  {
    id: 'rules_nuclear',
    name: 'Nuclear Weapons',
    blurb: 'Manhattan Project, Nuclear Missiles, SDI, fallout',
    lines: [
      'Once any civilization completes the Manhattan Project, every civilization with Rocketry may build Nuclear Missiles.',
      'A nuclear blast destroys every unit within one tile of the target, halves the population of cities there and scatters fallout. Every nation condemns the attacker, and the victim declares war.',
      'SDI Defense destroys any nuclear missile aimed within three tiles of the city.',
      'Fallout must be cleaned like pollution (p). Too much fallout brings nuclear winter, which freezes land into tundra.',
      'A city with a Nuclear Plant may melt down while in civil disorder, unless its owner knows Fusion Power.',
    ],
  },
  {
    id: 'rules_keys',
    name: 'Keyboard',
    blurb: 'Civ II keys for units and the map',
    lines: [
      'Move the selected unit: numeric keypad 1–9, the arrow keys, or Home / End / Page Up / Page Down for the diagonals.',
      'Pan the map: Shift + arrow keys, drag with the mouse (left or middle button), move the mouse to the screen edge, or drag with a finger.',
      'Space: no orders this turn · w: wait (next unit) · Tab / .: next unit · c: centre on the unit · Enter or Ctrl+N: end the turn.',
      'f: fortify (Settlers: build a fortress) · s: sentry · u: unload a ship / wake a unit · g: go to · h: go home (in a city: make it home) · x: explore · k: automate Settlers.',
      'b: found a city · j: join a city · r: road (railroad on a road) · i: irrigate (farmland on irrigation) · m: mine · o: transform (Engineers) · e: airbase.',
      'p: clean pollution or fallout (Settlers), paradrop (Paratroopers), pillage (other units, asks first) · Shift+P: pillage · l: airlift from an Airport · Shift+D: disband.',
      '+ / −: zoom · Esc: close a dialog or open the game menu.',
      'Stacks: click (tap) a tile with two or more of your units, or your city, to list the units there. Move all sends the whole stack with one Goto (the preview shows the slowest unit\'s time); Wake all and Fortify all order every unit at once. Move all is also under More when the selected unit shares its tile.',
    ],
  },
  {
    id: 'rules_space',
    name: 'Space Race',
    blurb: 'Epoch Spire, spaceship parts, launch',
    lines: [
      'Once any civilization completes the Epoch Spire, every civilization with Space Flight may build spaceship parts: Space Truss (frame), Drive Component (Plastics) and Habitat Module (Superconductor).',
      'Each component needs two trusses and each module three. Success odds fall if the frame is too small; one module gives 50% life support, two 80%, three or more 100%.',
      'Flight time is counted in turns (at least 5): it grows with the ship\'s mass and shrinks with each connected thrust + fuel pair (Fusion Power adds 25% thrust). While a ship is in flight, AD years advance one per turn. The ship launches from the capital; if that city falls before arrival the ship is lost.',
      'A ship that arrives safely wins the game for its civilization.',
    ],
  }
);

function rulesEntries(): PediaEntry[] {
  return RULES.map((r) => ({ ...r, category: 'rules' as const }));
}

let _cache: PediaEntry[] | null = null;
const EXTRA: PediaEntry[] = [];

/** Add entries built elsewhere (e.g. the UI's keyboard-shortcut article). */
export function addPediaEntries(entries: PediaEntry[]): void {
  for (const e of entries) if (!EXTRA.some((x) => x.id === e.id)) EXTRA.push(e);
  _cache = null;
}

export function allPediaEntries(): PediaEntry[] {
  if (_cache) return _cache;
  _cache = [
    ...UNIT_TYPES.map(unitEntry),
    ...BUILDINGS.map(buildingEntry),
    ...TECHS.map(techEntry),
    ...GOVERNMENTS.map(govEntry),
    ...(Object.keys(TERRAIN_YIELD) as Terrain[]).map(terrainEntry),
    ...SPECIALS.map(specialEntry),
    ...rulesEntries(),
    ...EXTRA,
  ];
  return _cache;
}

export const PEDIA_CATEGORIES: { id: PediaCategory; label: string }[] = [
  { id: 'units', label: 'Units' },
  { id: 'buildings', label: 'Buildings' },
  { id: 'wonders', label: 'Wonders' },
  { id: 'techs', label: 'Techs' },
  { id: 'governments', label: 'Governments' },
  { id: 'terrain', label: 'Terrain' },
  { id: 'resources', label: 'Resources' },
  { id: 'rules', label: 'Rules' },
];

export function filterPediaEntries(
  category: PediaCategory | 'all',
  query: string
): PediaEntry[] {
  const q = query.trim().toLowerCase();
  const inCat = allPediaEntries().filter((e) => category === 'all' || e.category === category);
  if (!q) return inCat;
  // Every word must appear somewhere in the entry: title, subtitle or body text
  // ("carrier aircraft" finds the Carrier by its description). Title hits first.
  const words = q.split(/\s+/).filter(Boolean);
  const plain = (t: string) => plainLine(t).replace(/<[^>]*>/g, ' ').toLowerCase();
  const scored: { e: PediaEntry; rank: number; i: number }[] = [];
  inCat.forEach((e, i) => {
    const name = e.name.toLowerCase();
    const hay = `${name} ${e.id.toLowerCase().replace(/_/g, ' ')} ${e.category} ${plain(e.blurb)} ${e.lines.map(plain).join(' ')}`;
    if (!words.every((w) => hay.includes(w))) return;
    const rank = name.startsWith(q) ? 0 : words.every((w) => name.includes(w)) ? 1 : 2;
    scored.push({ e, rank, i });
  });
  return scored.sort((a, b) => a.rank - b.rank || a.i - b.i).map((x) => x.e);
}
