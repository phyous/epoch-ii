import { formatYear } from './year';
import type { Game } from './game';
import type { City, Unit } from './types';
import { CIVS, UNIT_TYPES, TECHS, BUILDINGS, BARBARIAN_CIV_ID, BARBARIAN_LEVEL_LABELS } from './types';
import { getGovernment, governmentLabel } from './government';
import { calcCityYield, isInDisorder, civBuildingMaintenance, hydrateCity } from './economy';
import { countGlobalPollution, countCivPollution } from './pollution';
import { COMMODITIES, citySupplies, cityDemands, routesOf, uniqueRoutesTouching, commodityKnown } from './trade';
import { relationLabel } from './diplomacy';
import { researchableTechs, techNodeState, techUnlockList } from './tech';
import type { TechDef } from './types';
import { dist } from './geo';
import { plural } from './plural';
import { researchCostText } from './researchText';
import { signed, minus } from './numfmt';

/** Card / tip severity — war=danger, warn=attention, ok=all clear. */
export type AdvisorUrgency = 'war' | 'warn' | 'ok';

export type AdvisorPanel = 'city' | 'tech' | 'gov' | 'diplomacy';

export interface AdvisorLink {
  label: string;
  panel: AdvisorPanel;
  /** Required when panel === 'city' */
  cityId?: number;
}

export interface AdvisorLine {
  text: string;
  /** Optional deep-link — tip renders clickable */
  link?: AdvisorLink;
  /** Line tint when elevated (defaults to none / inherit) */
  tone?: AdvisorUrgency;
}

export interface AdvisorReport {
  id: 'domestic' | 'science' | 'military' | 'trade';
  title: string;
  urgency: AdvisorUrgency;
  lines: AdvisorLine[];
  /** Footer deep-link buttons (Open city / Tech / Gov / Diplo) */
  links: AdvisorLink[];
}

/** Casualties (Civ II Defense Minister): count plus the five most recent losses. */
function casualtyLines(game: Game): AdvisorLine[] {
  // One tally for every civ (Game.casualties); this card lists the player's own losses.
  const pid = game.config.playerCivId;
  const list = (Array.isArray(game.casualties) ? game.casualties : []).filter((c) => c.civId === undefined || c.civId === pid);
  const total = list.reduce((a, c) => a + (c.n ?? 1), 0);
  if (!total) return [line('Casualties: none so far.', { tone: 'ok' })];
  // FALSE-CASUALTY-WARN (b230): the tally is the whole game's; a turn report years after the
  // one loss read "Casualties: 1 unit lost" (warn) on a quiet year. Say "so far", and warn
  // only when a loss is recent.
  const recent = list.some((c) => typeof c.turn === 'number' && game.turn - c.turn <= 1);
  const out = [line(`Casualties so far: ${total} unit${total === 1 ? '' : 's'} lost`, recent ? { tone: 'warn' } : undefined)];
  for (const c of list.slice(-3).reverse()) {
    const when = formatYear(c.year);
    // b186 CASUALTY-COORDS: where, as the death toasts say it ('near Rome'), not (x,y).
    const where = typeof game.combatPlaceLabel === 'function' ? game.combatPlaceLabel(c.x, c.y) : `at (${c.x},${c.y})`;
    out.push(line(`${when}: ${c.unit} lost ${where} to ${c.enemy}`));
  }
  return out;
}

function line(text: string, opts?: { link?: AdvisorLink; tone?: AdvisorUrgency }): AdvisorLine {
  return { text, link: opts?.link, tone: opts?.tone };
}

/** All cities owned by the player civ — shared by Domestic/Trade + Empire sidebar. */
export function ownedCities(game: Game): City[] {
  const pid = game.config.playerCivId;
  // Coerce ids so save/UI stringization cannot drop owned cities (ADVISOR-CITY-COUNT-DESYNC).
  return game.cities.filter((c) => Number(c.civId) === Number(pid));
}

/** All units owned by the player civ — shared by Military Advisor + Empire sidebar. */
export function ownedUnits(game: Game): Unit[] {
  const pid = game.config.playerCivId;
  return game.units.filter((u) => Number(u.civId) === Number(pid));
}

export function buildAdvisorReports(game: Game): AdvisorReport[] {
  const pid = game.config.playerCivId;
  const civ = game.civs[pid]!;
  // NEXTIDLE follow-up3: hydrate before any .includes / .length on city arrays
  if (Array.isArray(game.cities)) {
    for (const c of game.cities) hydrateCity(c);
  }
  const cities = ownedCities(game);
  const units = ownedUnits(game);
  const hasBld = (c: City, id: string) =>
    (Array.isArray(c.buildings) ? c.buildings : []).includes(id);
  const capital = cities.find((c) => hasBld(c, 'palace')) ?? cities[0] ?? null;

  // Domestic — refresh mood before disorder tips so "People are content" matches
  // engine / city screen (CONTENT-CITY-REVOLT-TO-BARBARIANS).
  let foodNet = 0;
  let shieldNet = 0;
  // OVERVIEW-SHIELDS-MISLEADING: cities whose surplus is zero (production never finishes).
  const idleShieldCities: City[] = [];
  // ADVISOR-SETTLER-FOOD-HINT: small cities whose home Settlers eat the whole surplus.
  const settlerFed: { city: City; food: number; eat: number }[] = [];
  for (const city of cities) {
    const y = game.cityYield(city);
    game.refreshCityMood(city, y);
    foodNet += y.food;
    shieldNet += y.shields;
    if (y.shields <= 0) idleShieldCities.push(city);
    const eat = Math.max(0, y.upkeepFood ?? 0);
    if (city.size <= 2 && eat > 0 && y.food <= 0 && y.food + eat > 0) settlerFed.push({ city, food: y.food, eat });
  }
  const settlerLine = (() => {
    const first = settlerFed[0];
    if (!first) return null;
    const pid2 = game.config.playerCivId;
    const homed = game.units.filter((u) => u.civId === pid2 && u.homeCityId === first.city.id && (game.getUnitType(u.typeId).popCost ?? 0) > 0);
    // b229: "its Settler eats" / "its 2 Settlers eat" (QA: "its Settler eat 2 food").
    const nm = homed.length ? game.getUnitType(homed[0]!.typeId).name : 'Settler';
    const who = homed.length === 1 ? `${nm} eats` : homed.length > 1 ? `${homed.length} ${nm}s eat` : 'Settlers eat';
    const more = settlerFed.length > 1 ? ` (${plural(settlerFed.length - 1, 'more city', 'more cities')} likewise)` : '';
    return line(
      `${first.city.name} (size ${first.city.size}) is stalled at ${signed(first.food)} food: its ${who} ${first.eat} food a turn. Found a city with ${homed.length === 1 ? 'it' : 'them'}, or join ${homed.length === 1 ? 'it' : 'them'} to a city${more}.`,
      { tone: 'warn', link: { label: `Open ${first.city.name}`, panel: 'city', cityId: first.city.id } }
    );
  })();
  const disorderCities = cities.filter((c) => isInDisorder(c));
  const unhappyCities = disorderCities.length;
  const firstDisorder = disorderCities[0] ?? null;
  const domesticUrgency: AdvisorUrgency = unhappyCities
    ? 'war'
    : foodNet < 0 || !!civ.anarchyTurns
      ? 'warn'
      : 'ok';
  const govLink: AdvisorLink = { label: 'Open Gov', panel: 'gov' };
  const domesticCityLink: AdvisorLink | null = firstDisorder
    ? { label: `Open ${firstDisorder.name}`, panel: 'city', cityId: firstDisorder.id }
    : capital
      ? { label: `Open ${capital.name}`, panel: 'city', cityId: capital.id }
      : null;
  const domestic: AdvisorReport = {
    id: 'domestic',
    title: 'Domestic Advisor',
    urgency: domesticUrgency,
    lines: [
      line(`Government: ${governmentLabel(civ)}${civ.anarchyTurns ? ` (${civ.anarchyTurns} → ${civ.pendingGovernment ? getGovernment(civ.pendingGovernment).name : '—'})` : ''}`, {
        link: govLink,
        tone: civ.anarchyTurns ? 'warn' : undefined,
      }),
      line(`Cities: ${cities.length} · Pop: ${cities.reduce((s, c) => s + c.size, 0)}`),
      line(`Net food ${signed(foodNet)} · Shields ${signed(shieldNet)} after unit upkeep`, {
        tone: foodNet < 0 ? 'warn' : undefined,
        link: domesticCityLink ?? undefined,
      }),
      ...(idleShieldCities.length
        ? [
            line(
              `${idleShieldCities.length === 1 ? `${idleShieldCities[0]!.name} makes` : `${plural(idleShieldCities.length, 'city', 'cities')} make`} no spare shields: ${idleShieldCities.length === 1 ? 'its' : 'their'} production never finishes.`,
              { tone: 'warn', link: { label: `Open ${idleShieldCities[0]!.name}`, panel: 'city', cityId: idleShieldCities[0]!.id } }
            ),
          ]
        : []),
      unhappyCities
        ? line(`${plural(unhappyCities, 'city', 'cities')} in disorder — raise luxuries or build temples.`, {
            tone: 'war',
            link: firstDisorder
              ? { label: `Open ${firstDisorder.name}`, panel: 'city', cityId: firstDisorder.id }
              : govLink,
          })
        : line('People are content.', { tone: 'ok' }),
      ...(settlerLine ? [settlerLine] : []),
      line(`Treasury: ${civ.gold} gold · Building maint ${minus(civBuildingMaintenance(game.cities, pid, civ))}/turn.`),
      line(`Pollution tiles: ${countCivPollution(game.map, game.cities, pid)} near our cities (${countGlobalPollution(game.map)} worldwide).`),
    ],
    links: [govLink, ...(domesticCityLink ? [domesticCityLink] : [])],
  };

  const tech = civ.researching
    ? TECHS.find((t) => t.id === civ.researching)
    : null;
  // SCIENCE-ADVISOR-AVAILABLE-CURRENT: "Available next" is alternatives, not current
  const avail = researchableTechs(civ).filter(
    (t) => t.id !== civ.researching && techNodeState(civ, t.id) !== 'researching'
  );
  // BALANCE-EARLY: never mention Library/Libraries until Writing is known
  let libraryTip: AdvisorLine;
  if (!(Array.isArray(civ.techs) ? civ.techs : []).includes('writing')) {
    // Pre-Writing: growth/science-rate only (even if a Library building somehow exists)
    libraryTip = line('Raise science rate or grow cities.', {
      link: { label: 'Open Tech', panel: 'tech' },
    });
  } else if (cities.some((c) => hasBld(c, 'library'))) {
    libraryTip = line('Libraries boosting research.', { tone: 'ok' });
  } else {
    libraryTip = line('Consider Libraries for beakers.', {
      tone: 'warn',
      link: capital
        ? { label: `Open ${capital.name}`, panel: 'city', cityId: capital.id }
        : { label: 'Open Tech', panel: 'tech' },
    });
  }
  const techLink: AdvisorLink = { label: 'Open Tech', panel: 'tech' };
  const scienceUrgency: AdvisorUrgency = !civ.researching
    ? 'warn'
    : !(Array.isArray(civ.techs) ? civ.techs : []).includes('writing')
      ? 'ok'
      : cities.length > 0 && !cities.some((c) => hasBld(c, 'library'))
        ? 'warn'
        : 'ok';
  const science: AdvisorReport = {
    id: 'science',
    title: 'Science Advisor',
    urgency: scienceUrgency,
    lines: [
      line(`Researching: ${tech?.name ?? 'Nothing'}${tech ? ` (${civ.researchProgress}/${researchCostText(game.researchCost(civ, tech.id), null)})` : ''}`, {
        link: techLink,
        tone: !civ.researching ? 'warn' : undefined,
      }),
      line(
        `Rates: sci ${civ.scienceRate * 10}% / lux ${civ.luxRate * 10}% / tax ${(10 - civ.scienceRate - civ.luxRate) * 10}% · Techs: ${(Array.isArray(civ.techs) ? civ.techs : []).length}`,
        { link: techLink }
      ),
      line(
        `Available next: ${avail
          .map((t) => t.name)
          .join(', ') || '—'}`,
        { link: techLink }
      ),
      libraryTip,
      (Array.isArray(civ.techs) ? civ.techs : []).includes('space_flight')
        ? line('Epoch Spire is available — path to science victory.', {
            tone: 'ok',
            link: techLink,
          })
        : nearScienceHint(civ, tech, game),
    ],
    links: [techLink],
  };

  const militaryUnits = units.filter((u) => {
    const t = UNIT_TYPES.find((x) => x.id === u.typeId);
    return t && (t.role === 'military' || t.role === 'naval' || t.role === 'air');
  });
  const wars = (Array.isArray(civ.atWar) ? civ.atWar : []).filter((id) => id !== BARBARIAN_CIV_ID && game.civs[id]?.alive);
  const barbWar = (Array.isArray(civ.atWar) ? civ.atWar : []).includes(BARBARIAN_CIV_ID);
  const hasGarrison = (c: (typeof cities)[number]) =>
    game.unitsAt(c.x, c.y).some((u) => {
      if (u.civId !== pid) return false;
      const t = UNIT_TYPES.find((x) => x.id === u.typeId);
      // Any military presence counts — fortify optional
      return !!t && (t.role === 'military' || t.role === 'naval' || t.role === 'air');
    });
  const ungarrisoned = cities.filter((c) => !hasGarrison(c));
  const firstUngarrisoned = ungarrisoned[0] ?? null;
  const diploLink: AdvisorLink = { label: 'Open Diplo', panel: 'diplomacy' };
  const militaryUrgency: AdvisorUrgency =
    // MIL-URGENT-AT-PEACE (b210): Urgent is for a war; an empty city at peace needs attention.
    wars.length > 0
      ? 'war'
      : ungarrisoned.length > 0
        ? 'warn'
      : militaryUnits.length === 0
        ? 'warn'
        : 'ok';
  const militaryCityLink: AdvisorLink | null = firstUngarrisoned
    ? { label: `Open ${firstUngarrisoned.name}`, panel: 'city', cityId: firstUngarrisoned.id }
    : capital
      ? { label: `Open ${capital.name}`, panel: 'city', cityId: capital.id }
      : null;
  const military: AdvisorReport = {
    id: 'military',
    title: 'Military Advisor',
    urgency: militaryUrgency,
    lines: [
      line(`Forces: ${plural(militaryUnits.length, 'combat unit')} · ${units.length} total`, {
        tone: militaryUnits.length === 0 ? 'warn' : undefined,
      }),
      // MIL-ATTENTION-BARBARIANS (b212): a war with the barbarians alone is named, not "none".
      // b230 R2: WARS counts civilizations only; the line agrees with it.
      line(wars.length ? `At war with: ${wars.map((id) => CIVS[id]!.name).join(', ')}` : barbWar ? 'No wars with other civilizations (Barbarians are always hostile)' : 'At war with: none', {
        tone: wars.length ? 'war' : barbWar ? 'warn' : 'ok',
        link: wars.length ? diploLink : undefined,
      }),
      line(`Alliances: ${(Array.isArray(civ.alliances) ? civ.alliances : []).map((id) => CIVS[id]!.name).join(', ') || 'none'}`, {
        link: diploLink,
      }),
      ungarrisoned.length
        ? line(`${plural(ungarrisoned.length, 'city', 'cities')} without a garrison: ${ungarrisoned.slice(0, 3).map((c) => c.name).join(', ')}${ungarrisoned.length > 3 ? ', …' : ''}${!wars.length && barbWar ? ' (Barbarians are hostile)' : ''}.`, {
            tone: wars.length ? 'war' : 'warn',
            link: firstUngarrisoned
              ? {
                  label: `Open ${firstUngarrisoned.name}`,
                  panel: 'city',
                  cityId: firstUngarrisoned.id,
                }
              : undefined,
          })
        : line('Cities have garrisons.', { tone: 'ok' }),
      line(
        `Naval: ${units.filter((u) => UNIT_TYPES.find((t) => t.id === u.typeId)?.domain === 'sea').length} · Air: ${units.filter((u) => UNIT_TYPES.find((t) => t.id === u.typeId)?.domain === 'air').length}`
      ),
      // OBSOLETE-UNITS (b210): the Defense Minister names units our advances have outdated.
      ...(() => {
        const old = new Map<string, number>();
        for (const u of militaryUnits) {
          let up: unknown = null;
          try {
            up = game.upgradeTarget(u);
          } catch {
            up = null;
          }
          if (up) old.set(u.typeId, (old.get(u.typeId) ?? 0) + 1);
        }
        if (!old.size) return [];
        const names = [...old].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${n} ${UNIT_TYPES.find((t) => t.id === id)?.name ?? id}`);
        return [line(`Obsolete: ${names.join(', ')}. Newer units are available: upgrade or disband them to save upkeep.`, { tone: 'warn' })];
      })(),
      line(`Barbarians: ${BARBARIAN_LEVEL_LABELS[game.config.barbarians ?? 'restless']}`),
      // Civ II Defense Minister casualty list: our latest losses with date, place and enemy.
      ...casualtyLines(game),
    ],
    links: [diploLink, ...(militaryCityLink ? [militaryCityLink] : [])],
  };

  // TRADE-ROUTES-COUNT-MISMATCH: unique routes that touch our cities (incoming + outgoing).
  const routes = uniqueRoutesTouching(cities, game.cities).length;
  // Civ II "Supply and Demand": which of our cities supply / demand each commodity.
  const supplyDemand = COMMODITIES.filter((com) => commodityKnown(Array.isArray(civ.techs) ? civ.techs : [], com.id)).map((com) => {
    const sup = cities.filter((c) => citySupplies(c, game.map).includes(com.id)).map((c) => c.name);
    const dem = cities.filter((c) => cityDemands(c, game.map).includes(com.id)).map((c) => c.name);
    return { com, sup, dem };
  }).filter((r) => r.sup.length || r.dem.length);
  const tradeUrgency: AdvisorUrgency =
    cities.length > 0 && routes === 0 ? 'warn' : 'ok';
  const tradeCity = cities[0] ?? null;
  const tradeCityLink: AdvisorLink | null = tradeCity
    ? { label: `Open ${tradeCity.name}`, panel: 'city', cityId: tradeCity.id }
    : null;
  const trade: AdvisorReport = {
    id: 'trade',
    title: 'Trade Advisor',
    urgency: tradeUrgency,
    lines: [
      line(`Active trade routes: ${routes}`, {
        tone: routes === 0 && cities.length > 0 ? 'warn' : 'ok',
        link: tradeCityLink ?? undefined,
      }),
      line(
        `Markets: ${cities.filter((c) => hasBld(c, 'marketplace')).length} · Banks: ${cities.filter((c) => hasBld(c, 'bank')).length}`
      ),
      line(
        `Caravans: ${units.filter((u) => UNIT_TYPES.find((t) => t.id === u.typeId)?.caravan).length}`
      ),
      ...cities.map((c) =>
        line(
          `${c.name}: ${plural(routesOf(c, game.cities).length, 'route')} · building ${BUILDINGS.find((b) => b.id === c.production)?.name ?? UNIT_TYPES.find((u) => u.id === c.production)?.name ?? c.production ?? '—'}`,
          { link: { label: `Open ${c.name}`, panel: 'city', cityId: c.id } }
        )
      ),
      line(
        `Supply and demand — we supply: ${supplyDemand.filter((r) => r.sup.length).map((r) => `${r.com.name} (${r.sup.join(', ')})`).join('; ') || 'nothing'}`
      ),
      line(
        `We demand: ${supplyDemand.filter((r) => r.dem.length).map((r) => `${r.com.name} ×${r.com.mult} (${r.dem.join(', ')})`).join('; ') || 'nothing'}`
      ),
      line(
        `Relations: ${game.civs
          .filter((c) => c.id !== pid && !c.isBarbarian && c.alive)
          .map((c) => `${CIVS[c.id]!.name}=${relationLabel(civ, c.id)}`)
          .join(', ')}`,
        { link: diploLink }
      ),
    ],
    links: [diploLink, ...(tradeCityLink ? [tradeCityLink] : [])],
  };

  return [domestic, science, military, trade];
}

/**
 * OVERVIEW-SCIENCE-HINT-FAR: what the current research (else the research goal) brings —
 * not the end-game Epoch Spire from the first turns. Read from the advance's own unlocks.
 */
function nearScienceHint(civ: { researchGoal?: string | null }, tech: TechDef | null | undefined, game?: Game): AdvisorLine {
  const techLink: AdvisorLink = { label: 'Open Tech', panel: 'tech' };
  const goal = civ.researchGoal ? TECHS.find((t) => t.id === civ.researchGoal) : null;
  const opens = (t: TechDef | null | undefined) => (t ? techUnlockList(t.id) : []);
  const pick = tech && opens(tech).length ? tech : goal && opens(goal).length ? goal : null;
  if (!pick) return line(tech ? `${tech.name} leads on to new advances.` : 'Choose an advance to research.', { link: techLink });
  const head = pick === goal && pick !== tech ? `Goal ${pick.name}` : pick.name;
  // PHILOSOPHY-NOTE-NO-SEPARATOR (b182-6): "Philosophy opens The Indians reached…first; no free advance.."
  const note = pick.id === 'philosophy' ? game?.philosophyFirstNote() : null;
  if (note) return line(`${head}: ${note.replace(/\.+$/, '')}.`, { link: techLink });
  return line(`${head} opens ${opens(pick).join(', ')}.`, { link: techLink });
}
