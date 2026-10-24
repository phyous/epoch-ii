import type { City, CivState, Unit } from './types';
import { UNIT_TYPES, CIVS, TECHS, BUILDINGS } from './types';
import type { RNG } from './rng';
import { availableTechs } from './tech';
import { cheb, type GeoMap } from './geo';
const FLAT: GeoMap = { width: 1e9, height: 1e9 };

/**
 * Civ II espionage (Envoy = Diplomat, Agent = Spy).
 *
 * City missions: establish embassy, investigate, steal technology, industrial sabotage,
 * incite revolt (subvert for treaty partners), and for Agents poison water and plant a
 * nuclear device. Unit missions (bribe, sabotage unit) live on Game (bribeUnit /
 * sabotageUnit) because they need the map.
 *
 * Rules: an embassy always succeeds. Every other mission first faces the city's
 * defending Envoys/Agents (Civ II: 20% / 40% / 60% per Diplomat / Spy / veteran Spy,
 * up to three). Hostile missions (steal, sabotage, poison, plant) also risk exposure
 * (Police Station, Communism/Fundamentalism). Envoys are consumed by every mission;
 * Agents may escape to the nearest own city and become veterans. An incite, once paid
 * and past the defenders, always succeeds. Exposed missions cause an international
 * incident (Game.doSpy applies it).
 */
export type SpyAction =
  | 'investigate'
  | 'steal_tech'
  | 'sabotage'
  | 'incite'
  | 'embassy'
  | 'subvert'
  | 'poison'
  | 'plant_nuke';

export interface SpyResult {
  success: boolean;
  consumed: boolean;
  message: string;
  stolenTech?: string;
  /** When set, caller must apply ownership via revoltCity (full logging / palace / eliminaton). */
  inciteToCivId?: number;
  /** Subvert (treaty partner): the city keeps its improvements. */
  keepBuildings?: boolean;
  /** Agent survived: the caller moves it to the nearest own city. */
  escaped?: boolean;
  /** Agent became a veteran on escape. */
  promoted?: boolean;
  /** The mission was exposed: international incident (reputation / attitude). */
  incident?: boolean;
  /** Plant Nuclear Device succeeded: detonate on the city. */
  detonate?: boolean;
  /** Plant Nuclear Device exposed: every civ declares war on the actor. */
  nuclearOutrage?: boolean;
  /** Investigate: structured report for the read-only city dialog. */
  report?: InvestigateReport;
}

export interface InvestigateReport {
  cityId: number;
  name: string;
  size: number;
  production: string | null;
  shields: number;
  buildings: string[];
  units: string[];
  gold: number;
}

/** Mission options chosen in the dialog (Agents pick targets). */
export interface SpyOptions {
  /** steal_tech: the advance to steal (Agents only). */
  techId?: string;
  /** sabotage: 'production' or a building id (Agents only). */
  target?: string;
}

/** World hooks the pure mission code needs (registered by the live Game). */
export interface SpyRules {
  /** Units on a tile. */
  unitsAt(x: number, y: number): Unit[];
  /** The civ's capital (city with a Palace), if any. */
  capitalOf(civId: number): City | undefined;
  /** Any civ has built the Manhattan Project. */
  manhattanBuilt(): boolean;
  /** Two civs are at war. */
  atWar(a: number, b: number): boolean;
  /** City is in civil disorder. */
  inDisorder(city: City): boolean;
  /** Map geometry (distances wrap east–west on round worlds). */
  geo(): GeoMap;
  /** Give `civ` a stolen advance through the Game's one tech-gain path (research, UI notice). */
  gainTech?(civ: CivState, techId: string, fromCivId: number): void;
}

let spyRules: SpyRules | null = null;

export function registerSpyRules(rules: SpyRules | null): void {
  spyRules = rules;
}

const typeOf = (id: string) => UNIT_TYPES.find((u) => u.id === id);
const isAgent = (u: Unit) => u.typeId === 'agent';

function isSpy(unit: Unit): boolean {
  return !!typeOf(unit.typeId)?.spy;
}

/** Buildings sabotage may never destroy (Civ II: Palace, SDI; wonders are not improvements). */
const SABOTAGE_IMMUNE = new Set(['palace', 'sdi']);

/** Has this civ's Diplomat already stolen from this city (Civ II: once per city)? */
export function cityRobbedBy(city: City, civId: number): boolean {
  return Array.isArray(city.techStolenBy) && city.techStolenBy.includes(civId);
}

/** Capitals and Democracies (Commonwealth) cannot be incited (Civ II). */
export function inciteImmune(city: City, target: CivState): string | null {
  if (city.buildings.includes('palace')) return 'A capital cannot be incited to revolt.';
  if (target.government === 'commonwealth' && target.anarchyTurns <= 0) return 'The citizens of a Democracy cannot be incited.';
  return null;
}

/**
 * Civ II incite cost: the owner's treasury (+1000) times the city's size, divided by its
 * distance to the capital (+3), plus the units and improvements in it. Halved in civil
 * disorder or with no defenders; a Courthouse doubles it. Communism counts every city
 * as 10 tiles from the capital; a civ without a capital counts 32.
 */
export function inciteCost(city: City, target: CivState): number {
  const cap = spyRules?.capitalOf(target.id);
  let dist = cap ? Math.min(32, cheb(spyRules?.geo() ?? FLAT, cap.x, cap.y, city.x, city.y)) : 32;
  if (target.government === 'collective') dist = 10;
  const units = spyRules ? spyRules.unitsAt(city.x, city.y).filter((u) => u.civId === city.civId) : [];
  const unitCost = units.reduce((a, u) => a + (typeOf(u.typeId)?.cost ?? 0), 0);
  const bldCost = city.buildings.reduce((a, b) => a + (BUILDINGS.find((x) => x.id === b && !x.wonder)?.cost ?? 0), 0);
  let cost = ((Math.max(0, target.gold) + 1000) * Math.max(1, city.size) + unitCost * 2 + bldCost) / (dist + 3);
  if (spyRules?.inDisorder(city)) cost /= 2;
  if (spyRules && !units.some((u) => typeOf(u.typeId)?.role === 'military')) cost /= 2;
  if (city.buildings.includes('courthouse')) cost *= 2;
  if (target.isBarbarian) cost = Math.min(cost, 100 + city.size * 20);
  return Math.max(50, Math.round(cost));
}

/** Subversion of a treaty partner's city costs double (Civ II MGE). */
export function subvertCost(city: City, target: CivState): number {
  return inciteCost(city, target) * 2;
}

/** Advances the actor could steal from the target. */
export function stealableTechs(actor: CivState, target: CivState): string[] {
  return target.techs.filter((t) => !actor.techs.includes(t) && TECHS.some((d) => d.id === t));
}

/** Missions that apply to `unit` in `city` (Civ II mission list). */
export function spyActionsAvailable(unit: Unit, city: City, actor?: CivState, target?: CivState): SpyAction[] {
  if (!isSpy(unit)) return [];
  if (city.civId === unit.civId) return [];
  const agent = isAgent(unit);
  const acts: SpyAction[] = [];
  if (!actor || !actor.embassies.includes(city.civId) || actor.wonderEmbassies?.includes(city.civId)) acts.push('embassy');
  acts.push('investigate');
  if (!actor || !target || stealableTechs(actor, target).length) {
    if (agent || !actor || !cityRobbedBy(city, actor.id)) acts.push('steal_tech');
  }
  acts.push('sabotage');
  const atWar = actor && target && spyRules ? spyRules.atWar(actor.id, target.id) : true;
  if (!target || !inciteImmune(city, target)) {
    acts.push('incite');
    // Treaty partners (not at war): Agents may subvert at double price, keeping the buildings.
    if (agent && (!atWar || !actor)) acts.push('subvert');
  }
  if (agent && city.size > 1) acts.push('poison');
  if (agent && actor && spyRules?.manhattanBuilt() && actor.techs.includes('rocketry')) acts.push('plant_nuke');
  return acts;
}

/** Chance the city's defending Envoys/Agents catch `unit` (Civ II, up to three defenders). */
export function defenseCatchChance(unit: Unit, city: City): number {
  if (!spyRules) return 0;
  const defenders = spyRules
    .unitsAt(city.x, city.y)
    .filter((u) => u.civId === city.civId && isSpy(u))
    .map((u) => (isAgent(u) ? (u.veteran ? 0.6 : 0.4) : 0.2))
    .sort((a, b) => b - a)
    .slice(0, 3);
  if (!defenders.length) return 0;
  let slip = 1;
  for (const p of defenders) slip *= 1 - p;
  let catchP = 1 - slip;
  // Spies slip past guards more easily than Diplomats; veterans more easily still.
  if (isAgent(unit)) catchP *= 0.75;
  if (unit.veteran) catchP *= 0.75;
  return Math.min(0.95, catchP);
}

/** Base exposure chance of a hostile mission (Police Station, Communism, Creed). */
export function exposureChance(unit: Unit, city: City, target: CivState, action: SpyAction): number {
  let c = 0.1;
  if (city.buildings.includes('police')) c += 0.2;
  if (target.government === 'creed' || target.government === 'collective') c += 0.1;
  if (action === 'plant_nuke') c += 0.2;
  if (isAgent(unit)) c *= 0.75;
  if (unit.veteran) c *= 0.75;
  return Math.min(0.5, c);
}

const HOSTILE: ReadonlySet<SpyAction> = new Set<SpyAction>(['steal_tech', 'sabotage', 'poison', 'plant_nuke']);

function unitName(unit: Unit): string {
  return typeOf(unit.typeId)?.name ?? 'spy';
}

/** An Agent's getaway after a mission: escape (and maybe promotion) or capture. */
function getaway(unit: Unit, rng: RNG): { consumed: boolean; escaped?: boolean; promoted?: boolean } {
  if (!isAgent(unit)) return { consumed: true };
  if (!rng.chance(unit.veteran ? 0.85 : 0.7)) return { consumed: true };
  const promoted = !unit.veteran && rng.chance(0.5);
  if (promoted) unit.veteran = 1;
  return { consumed: false, escaped: true, promoted };
}

export function performSpyAction(
  unit: Unit,
  city: City,
  action: SpyAction,
  actor: CivState,
  target: CivState,
  rng: RNG,
  goldCostIncite: number,
  opts: SpyOptions = {}
): SpyResult {
  if (!isSpy(unit)) {
    return { success: false, consumed: false, message: 'Not an espionage unit.' };
  }
  if (city.civId === unit.civId) {
    return { success: false, consumed: false, message: 'Cannot spy on own city.' };
  }
  const name = unitName(unit);
  const civName = CIVS[target.id]?.name ?? 'rivals';
  const agent = isAgent(unit);

  // Establish Embassy: always succeeds (Civ II). Envoys are consumed; Agents move on.
  if (action === 'embassy') {
    if (target.isBarbarian) {
      return { success: true, consumed: !agent, message: `Our ${name} meets the barbarian chieftain, Attila. There is no one to treat with.` };
    }
    // WONDER-EMBASSY-LOST: a Diplomat embassy is permanent (Civ II). One over a wonder-granted
    // embassy becomes real, so it outlasts the wonder.
    if (actor.wonderEmbassies?.includes(target.id)) {
      actor.wonderEmbassies = actor.wonderEmbassies.filter((id) => id !== target.id);
      return { success: true, consumed: !agent, message: `Embassy established with the ${civName}.` };
    }
    if (actor.embassies.includes(target.id)) {
      return { success: false, consumed: false, message: 'Embassy already established.' };
    }
    actor.embassies.push(target.id);
    return { success: true, consumed: !agent, message: `Embassy established with the ${civName}.` };
  }

  // Defending Envoys/Agents in the city (Civ II duel).
  if (rng.chance(defenseCatchChance(unit, city))) {
    return {
      success: false,
      consumed: true,
      incident: HOSTILE.has(action) || action === 'incite' || action === 'subvert',
      message: `Our ${name} was caught by defending agents in ${city.name}!`,
    };
  }
  // Base exposure for hostile missions (counter-espionage, police).
  if (HOSTILE.has(action) && rng.chance(exposureChance(unit, city, target, action))) {
    return {
      success: false,
      consumed: true,
      incident: true,
      nuclearOutrage: action === 'plant_nuke',
      message: `Our ${name} was caught by counterspies in ${city.name}! The mission failed.`,
    };
  }

  switch (action) {
    case 'investigate': {
      const prod = city.production ?? 'idle';
      const blds = city.buildings.map((b) => BUILDINGS.find((x) => x.id === b)?.name ?? b);
      const units = spyRules ? spyRules.unitsAt(city.x, city.y).filter((u) => u.civId === city.civId).map((u) => unitName(u)) : [];
      const prodName = UNIT_TYPES.find((u) => u.id === prod)?.name ?? BUILDINGS.find((b) => b.id === prod)?.name ?? prod;
      return {
        success: true,
        consumed: !agent,
        message: `Report on ${city.name}: size ${city.size}, building ${prodName}, improvements [${blds.join(', ') || 'none'}], gold ${target.gold}.`,
        report: {
          cityId: city.id,
          name: city.name,
          size: city.size,
          production: city.production,
          shields: city.shields,
          buildings: [...city.buildings],
          units,
          gold: target.gold,
        },
      };
    }
    case 'steal_tech': {
      const theirs = stealableTechs(actor, target);
      if (!theirs.length) {
        return { success: false, consumed: false, message: 'They know nothing we do not.' };
      }
      const robbed = cityRobbedBy(city, actor.id);
      if (robbed && !agent) {
        return { success: false, consumed: false, message: `${city.name} has already been robbed by our Diplomats.` };
      }
      // Spies may try again (lower odds) and pick the advance (riskier).
      const chosen = agent && opts.techId && theirs.includes(opts.techId) ? opts.techId : null;
      let odds = robbed ? 0.5 : 1;
      if (chosen) odds *= 0.75;
      if (!rng.chance(odds)) {
        return { success: false, consumed: true, incident: true, message: `Our ${name} was caught stealing secrets in ${city.name}!` };
      }
      const tech = chosen ?? rng.pick(theirs);
      if (spyRules?.gainTech) spyRules.gainTech(actor, tech, target.id);
      else actor.techs.push(tech);
      city.techStolenBy = [...(city.techStolenBy ?? []).filter((c) => c !== actor.id), actor.id];
      const techName = TECHS.find((t) => t.id === tech)?.name ?? tech;
      return { success: true, ...getaway(unit, rng), message: `Stole ${techName} from the ${civName}!`, stolenTech: tech };
    }
    case 'sabotage': {
      const destroyable = city.buildings.filter((b) => !SABOTAGE_IMMUNE.has(b) && !BUILDINGS.find((x) => x.id === b)?.wonder);
      let pick: string;
      let odds = 1;
      if (agent && opts.target && (opts.target === 'production' || destroyable.includes(opts.target))) {
        pick = opts.target;
        // Targeted sabotage is riskier; City Walls and Coastal Batteries hardest of all.
        odds = pick === 'walls' || pick === 'coastal_defense' ? 0.25 : 0.5;
      } else {
        // Random: production or any improvement, Walls last (Civ II).
        const pool = ['production', ...destroyable.filter((b) => b !== 'walls')];
        pick = pool.length > 1 || !destroyable.includes('walls') ? rng.pick(pool) : 'walls';
      }
      if (!rng.chance(odds)) {
        return { success: false, consumed: true, incident: true, message: `Our ${name} was caught sabotaging ${city.name}!` };
      }
      let what: string;
      if (pick === 'production') {
        city.shields = 0;
        what = 'production';
      } else {
        city.buildings = city.buildings.filter((b) => b !== pick);
        what = BUILDINGS.find((x) => x.id === pick)?.name ?? pick;
      }
      return { success: true, ...getaway(unit, rng), message: `Our ${name} destroyed the ${what} of ${city.name}!` };
    }
    case 'poison': {
      if (!agent) return { success: false, consumed: false, message: 'Only Agents can poison a water supply.' };
      if (city.size <= 1) return { success: false, consumed: false, message: `${city.name} is too small to poison.` };
      city.size -= 1;
      city.food = 0;
      city.worked = city.worked.slice(0, city.size);
      return { success: true, ...getaway(unit, rng), message: `Our ${name} poisoned the water supply of ${city.name}: the city shrinks to size ${city.size}.` };
    }
    case 'plant_nuke': {
      if (!agent) return { success: false, consumed: false, message: 'Only Agents can plant a nuclear device.' };
      return { success: true, consumed: true, detonate: true, message: `Our ${name} detonated a nuclear device in ${city.name}!` };
    }
    case 'incite':
    case 'subvert': {
      const immune = inciteImmune(city, target);
      if (immune) return { success: false, consumed: false, message: immune };
      if (actor.gold < goldCostIncite) {
        return { success: false, consumed: false, message: `Need ${goldCostIncite} gold to ${action === 'subvert' ? 'subvert' : 'incite'} ${city.name}.` };
      }
      actor.gold -= goldCostIncite;
      // Ownership transfer happens in Game.revoltCity so palace / elimination / logs run.
      return {
        success: true,
        consumed: !agent,
        keepBuildings: action === 'subvert',
        message: `${city.name} revolted and joined the ${CIVS[actor.id]?.name ?? 'us'}!`,
        inciteToCivId: actor.id,
      };
    }
  }
  return { success: false, consumed: false, message: 'Unknown mission.' };
}

/**
 * Civ II bribe price for a lone unit: the owner's treasury (+750) over its distance to
 * the capital (+2), scaled by the unit's cost and health. Settlers cost double;
 * barbarians (no treasury or capital) are cheap.
 */
export function bribeCost(target: Unit, owner: CivState): number {
  const ut = typeOf(target.typeId);
  const cost = Math.max(10, ut?.cost ?? 10);
  if (owner.isBarbarian) return Math.max(20, cost);
  const cap = spyRules?.capitalOf(owner.id);
  const dist = cap ? Math.min(32, cheb(spyRules?.geo() ?? FLAT, cap.x, cap.y, target.x, target.y)) : 32;
  let price = ((Math.max(0, owner.gold) + 750) / (dist + 2)) * (cost / 10);
  if (ut?.settler) price *= 2;
  price *= 0.5 + 0.5 * (target.hp / Math.max(1, target.maxHp));
  if (target.veteran) price *= 1.5;
  return Math.max(30, Math.round(price));
}

export function autoPickResearchTowardMilitary(civ: CivState): void {
  const military = [
    'bronze_working',
    'iron_working',
    'gunpowder',
    'metallurgy',
    'conscription',
    'leadership',
    'automobile',
    'flight',
    'combustion',
  ];
  // availableTechs excludes civ.researching — keep an in-progress military target
  if (
    civ.researching &&
    military.includes(civ.researching) &&
    !civ.techs.includes(civ.researching)
  ) {
    return;
  }
  const avail = availableTechs(civ);
  const pick = avail.find((t) => military.includes(t.id)) ?? avail[0];
  if (pick) civ.researching = pick.id;
}
