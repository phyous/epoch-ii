import type { Game } from './game';
import { CIVS, UNIT_TYPES, TECHS, BUILDINGS, BARBARIAN_CIV_ID, BARBARIAN_LEVEL_LABELS } from './types';
import { getGovernment } from './government';
import { calcCityYield, isInDisorder, civBuildingMaintenance } from './economy';
import { countGlobalPollution } from './pollution';
import { relationLabel } from './diplomacy';
import { availableTechs } from './tech';

export interface AdvisorReport {
  id: 'domestic' | 'science' | 'military' | 'trade';
  title: string;
  lines: string[];
}

export function buildAdvisorReports(game: Game): AdvisorReport[] {
  const pid = game.config.playerCivId;
  const civ = game.civs[pid]!;
  const cities = game.cities.filter((c) => c.civId === pid);
  const units = game.units.filter((u) => u.civId === pid);
  const gov = getGovernment(civ.government);

  // Domestic
  let foodNet = 0;
  let shieldNet = 0;
  let unhappyCities = 0;
  for (const city of cities) {
    const cap = cities.find((c) => c.buildings.includes('palace'));
    const dist = cap ? Math.hypot(cap.x - city.x, cap.y - city.y) : 0;
    const y = calcCityYield(city, game.map, civ, dist, game.cities);
    foodNet += y.food;
    shieldNet += y.shields;
    if (isInDisorder(city)) unhappyCities++;
  }
  const domestic: AdvisorReport = {
    id: 'domestic',
    title: 'Domestic Advisor',
    lines: [
      `Government: ${gov.name}${civ.anarchyTurns ? ` (anarchy ${civ.anarchyTurns})` : ''}`,
      `Cities: ${cities.length} · Pop: ${cities.reduce((s, c) => s + c.size, 0)}`,
      `Net food ${foodNet >= 0 ? '+' : ''}${foodNet} · Shields +${shieldNet}`,
      unhappyCities
        ? `${unhappyCities} cities in disorder — raise luxuries or build temples.`
        : 'People are content.',
      `Treasury: ${civ.gold} gold · Building maint −${civBuildingMaintenance(game.cities, pid)}/turn.`,
      `Pollution tiles: ${countGlobalPollution(game.map)}.`,
    ],
  };

  const tech = civ.researching
    ? TECHS.find((t) => t.id === civ.researching)
    : null;
  const avail = availableTechs(civ);
  // BALANCE-EARLY: only recommend Library when Writing is known / Library buildable
  let libraryTip: string;
  if (cities.some((c) => c.buildings.includes('library'))) {
    libraryTip = 'Libraries boosting research.';
  } else if (civ.techs.includes('writing')) {
    libraryTip = 'Consider Libraries for beakers.';
  } else {
    // Pre-Writing: growth/science-rate only — never say Library/Libraries
    libraryTip = 'Raise science rate or grow cities.';
  }
  const science: AdvisorReport = {
    id: 'science',
    title: 'Science Advisor',
    lines: [
      `Researching: ${tech?.name ?? 'Nothing'} (${civ.researchProgress}/${tech?.cost ?? 0})`,
      `Rates: sci ${civ.scienceRate * 10}% / lux ${civ.luxRate * 10}% / tax ${(10 - civ.scienceRate - civ.luxRate) * 10}% · Techs: ${civ.techs.length}`,
      `Available next: ${avail
        .slice(0, 5)
        .map((t) => t.name)
        .join(', ') || '—'}`,
      libraryTip,
      civ.techs.includes('space_flight')
        ? 'Epoch Spire is available — path to science victory.'
        : 'Space Flight unlocks the Epoch Spire.',
    ],
  };

  const militaryUnits = units.filter((u) => {
    const t = UNIT_TYPES.find((x) => x.id === u.typeId);
    return t && (t.role === 'military' || t.role === 'naval' || t.role === 'air');
  });
  const wars = civ.atWar.filter((id) => id !== BARBARIAN_CIV_ID && game.civs[id]?.alive);
  const military: AdvisorReport = {
    id: 'military',
    title: 'Military Advisor',
    lines: [
      `Forces: ${militaryUnits.length} combat units · ${units.length} total`,
      `At war with: ${wars.map((id) => CIVS[id]!.name).join(', ') || 'none'}`,
      `Alliances: ${civ.alliances.map((id) => CIVS[id]!.name).join(', ') || 'none'}`,
      cities.filter((c) => !game.unitsAt(c.x, c.y).some((u) => u.civId === pid)).length
        ? 'Warning: some cities lack garrison!'
        : 'Cities have garrisons.',
      `Naval: ${units.filter((u) => UNIT_TYPES.find((t) => t.id === u.typeId)?.domain === 'sea').length} · Air: ${units.filter((u) => UNIT_TYPES.find((t) => t.id === u.typeId)?.domain === 'air').length}`,
      `Barbarians: ${BARBARIAN_LEVEL_LABELS[game.config.barbarians ?? 'restless']}`,
    ],
  };

  const routes = cities.reduce((n, c) => n + c.tradeRoutes.length, 0);
  const trade: AdvisorReport = {
    id: 'trade',
    title: 'Trade Advisor',
    lines: [
      `Active trade routes: ${routes}`,
      `Markets: ${cities.filter((c) => c.buildings.includes('marketplace')).length} · Banks: ${cities.filter((c) => c.buildings.includes('bank')).length}`,
      `Caravans: ${units.filter((u) => UNIT_TYPES.find((t) => t.id === u.typeId)?.caravan).length}`,
      ...cities.slice(0, 4).map((c) => {
        const bonus = c.tradeRoutes.length;
        return `${c.name}: ${bonus} routes · building ${BUILDINGS.find((b) => b.id === c.production)?.name ?? UNIT_TYPES.find((u) => u.id === c.production)?.name ?? c.production ?? '—'}`;
      }),
      `Relations: ${game.civs
        .filter((c) => c.id !== pid && !c.isBarbarian && c.alive)
        .map((c) => `${CIVS[c.id]!.name}=${relationLabel(civ, c.id)}`)
        .join(', ')}`,
    ],
  };

  return [domestic, science, military, trade];
}
