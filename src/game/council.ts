/**
 * The High Council (Civ II PRES-05 / UI-34) and volunteered advice (ADV-09).
 *
 * Five fictional advisors each read the real game state and give one sentence of
 * advice with a mood (neutral / pleased / worried) that drives their portrait.
 * `councilAdvice` is pure apart from reading the game; the UI renders it.
 */
import type { Game } from './game';
import type { City, Unit } from './types';
import { CIVS, TECHS, BARBARIAN_CIV_ID, BUILDINGS } from './types';
import { calcCityYield, isInDisorder, civBuildingMaintenance, foodNeeded } from './economy';
import { estimateResearchTurns, unlockedUnits, adviseResearch, canProduce } from './tech';
import { effectiveAttitude } from './diplomacy';
import { ensurePresentation } from './presentation';
import { cheb } from './geo';
import { plural, nounFor, isAre, isPluralName, aOrAn } from './plural';
import { signed } from './numfmt';

export type AdvisorId = 'domestic' | 'trade' | 'science' | 'military' | 'foreign';
export type AdvisorMood = 'neutral' | 'pleased' | 'worried';

export const ADVISORS: { id: AdvisorId; name: string; title: string; role: string }[] = [
  { id: 'domestic', name: 'Aldric Venn', title: 'The Steward', role: 'Domestic affairs' },
  { id: 'trade', name: 'Sabra Quill', title: 'The Merchant', role: 'Trade and treasury' },
  { id: 'science', name: 'Ilyan Thorne', title: 'The Scholar', role: 'Science' },
  { id: 'military', name: 'Brenna Stahl', title: 'The Marshal', role: 'Defence' },
  { id: 'foreign', name: 'Casimir Dove', title: 'The Envoy', role: 'Foreign affairs' },
];

export interface CouncilLine {
  id: AdvisorId;
  mood: AdvisorMood;
  /** One sentence of advice, in the advisor's voice. */
  text: string;
  /** Short facts under the line. */
  facts: string[];
  /** 0 = nothing to say, 1 = worth mentioning, 2 = urgent (may volunteer a popup). */
  urgency: 0 | 1 | 2;
  /** Stable topic key for rate limiting volunteered advice. */
  topic: string;
  /** Optional target: a city to open. */
  cityId?: number;
  /** Optional screen the advice points at. */
  panel?: 'tech' | 'tax' | 'diplomacy' | 'city' | 'gov';
}

function sire(game: Game): string {
  // Civ II addresses the ruler by title; keep it short and consistent.
  return game.playerCiv.anarchyTurns > 0 ? 'My lord' : 'Sire';
}

function yieldOf(game: Game, c: City) {
  return calcCityYield(c, game.map, game.playerCiv, game.capitalDistance(c), game.cities);
}

function isDefender(game: Game, typeId: string): boolean {
  const t = game.getUnitType(typeId);
  return t.domain === 'land' && t.defense > 0 && !t.settler;
}

/**
 * ADVISOR-SPEARMAN-ANACHRONISM: the defenders `city` can build now, best first (highest
 * defense among the land units the production picker offers — unlockedUnits +
 * Game.cityCanProduce — that can hold a city, cheapest on a tie), and the best of them it
 * can support (Game.unitSupportWarning, the picker's "Can't support" flag), or null.
 */
function defenderChoice(game: Game, city: City): { candidates: number; best: string | null } {
  const civ = game.civs[city.civId];
  const candidates = (civ ? unlockedUnits(civ) : [])
    .filter((id) => game.cityCanProduce(city, id))
    .map((id) => game.getUnitType(id))
    .filter((t) => t.domain === 'land' && game.isCityDefender({ typeId: t.id, embarkedOn: null } as unknown as Unit))
    .sort((a, b) => b.defense - a.defense || a.cost - b.cost);
  const best = candidates.find((t) => !game.unitSupportWarning(city, t.id) && game.buildWouldFinish(city, t.id));
  if (!best) return { candidates: candidates.length, best: null };
  const name = nounFor(1, best.name);
  // "Mech. Infantry", but "unit of Alpine Troops" (UNIT-PLURAL-GRAMMAR).
  return { candidates: candidates.length, best: isPluralName(name) ? `unit of ${name}` : name };
}

/**
 * The Marshal's advice for an undefended city: "A single <best defender> would do." When
 * every candidate would be disbanded for upkeep (Civ II: a shortfall disbands units, no
 * treasury fallback), advise moving in a unit another city supports instead — or
 * rehoming one of the city's own units elsewhere to free support.
 */
function emptyCityRemedy(game: Game, city: City, solo: boolean): string {
  const { candidates, best } = defenderChoice(game, city);
  if (best) return `A single ${best} would do.`;
  if (!candidates) return 'A single defender would do.';
  // Units this city pays support for (Game.upkeepDisbandOrder skips free ones): rehoming
  // one to another city frees the support a defender here would need.
  const rehome = game.upkeepDisbandOrder(city).length > 0;
  // Alone it reads "It cannot…"; after "X and 2 other cities", the city is named.
  return `${solo ? 'It' : city.name} cannot support a new unit; move in one that another city supports${rehome ? ', or rehome one of its units to another city' : ''}.`;
}

export function domesticAdvice(game: Game): CouncilLine {
  const pid = game.config.playerCivId;
  const s = sire(game);
  const cities = game.cities.filter((c) => c.civId === pid);
  if (!cities.length) {
    return { id: 'domestic', mood: 'worried', text: `${s}, we have no city. Let our settlers raise one at once.`, facts: [], urgency: 1, topic: 'no-city' };
  }
  const disorder = cities.filter((c) => isInDisorder(c));
  const pop = cities.reduce((a, c) => a + c.size, 0);
  const facts = [`${cities.length} cit${cities.length === 1 ? 'y' : 'ies'}, ${plural(pop, 'citizen')}`];
  if (disorder.length) {
    const c = disorder[0]!;
    return {
      id: 'domestic',
      mood: 'worried',
      text: `${s}, ${c.name}${disorder.length > 1 ? ` and ${disorder.length - 1} other cit${disorder.length === 2 ? 'y' : 'ies'}` : ''} ${disorder.length > 1 ? 'are' : 'is'} in open disorder. Raise luxuries or build a temple.`,
      facts,
      urgency: 2,
      topic: `disorder-${c.id}`,
      cityId: c.id,
      panel: 'city',
    };
  }
  // STARVE-WARN-SIZE1-NEVER-SHRINKS: an empty granary disbands a supported Settler, else
  // shrinks the city, but never below size 1 (that city only stops growing).
  const foodSupport = (c: City) => {
    try {
      return game.supportedUnits(c).find((u) => game.getUnitType(u.typeId).settler) ?? null;
    } catch {
      return null;
    }
  };
  const starving = cities.find((c) => c.food + yieldOf(game, c).food < 0 && (c.size > 1 || !!foodSupport(c)));
  if (starving) {
    const unit = foodSupport(starving);
    const unitName = unit ? game.getUnitType(unit.typeId).name : null;
    return {
      id: 'domestic',
      mood: 'worried',
      text: `${s}, the granaries of ${starving.name} are empty. Put its people to work on farmland before ${unitName ? `its ${unitName} ${isAre(unitName)} disbanded` : 'it shrinks'}.`,
      facts,
      urgency: 2,
      topic: `starve-${starving.id}`,
      cityId: starving.id,
      panel: 'city',
    };
  }
  const celebrating = cities.filter((c) => c.celebrating);
  if (celebrating.length) {
    return {
      id: 'domestic',
      mood: 'pleased',
      text: `${s}, ${celebrating[0]!.name} celebrates in your honour. The people have never been happier.`,
      facts,
      urgency: 0,
      topic: 'celebrate',
    };
  }
  const growing = cities
    .map((c) => ({ c, f: yieldOf(game, c).food }))
    .filter((x) => x.f > 0)
    .sort((a, b) => (foodNeeded(a.c) - a.c.food) / a.f - (foodNeeded(b.c) - b.c.food) / b.f)[0];
  if (growing) {
    return {
      id: 'domestic',
      mood: 'pleased',
      text: `${s}, the people are content and ${growing.c.name} grows well. The realm is at ease.`,
      facts,
      urgency: 0,
      topic: 'ok',
    };
  }
  return { id: 'domestic', mood: 'neutral', text: `${s}, the people are quiet, but our cities have stopped growing. More farms would help.`, facts, urgency: 1, topic: 'no-growth' };
}

export function tradeAdvice(game: Game): CouncilLine {
  const pid = game.config.playerCivId;
  const civ = game.playerCiv;
  const s = sire(game);
  // TRADE-OMITS-COINAGE: match End Turn / App.netGold — Coinage shields become gold.
  let income = 0;
  let coinage = 0;
  for (const c of game.cities) {
    if (c.civId !== pid || isInDisorder(c)) continue;
    const y = yieldOf(game, c);
    income += Math.max(0, y.gold);
    if (c.production && BUILDINGS.find((b) => b.id === c.production)?.coinage) coinage += Math.max(0, y.shields);
  }
  income += coinage;
  const upkeep = civBuildingMaintenance(game.cities, pid, civ);
  const net = income - upkeep;
  const facts = [`Treasury ${civ.gold} gold`, `${signed(net)} gold a turn`];
  if (net < 0 && civ.gold + net * 5 < 0) {
    return {
      id: 'trade',
      mood: 'worried',
      text: `${s}, we spend ${-net} gold a turn more than we earn. In ${plural(Math.max(0, Math.floor(civ.gold / -net)), 'turn')} the treasury is empty and buildings will be sold.${treasuryBroke(game) ? ` ${brokeFixes(game)}` : ''}`,
      facts,
      urgency: 2,
      topic: 'bankrupt',
      panel: 'tax',
    };
  }
  if (net < 0) {
    return { id: 'trade', mood: 'worried', text: treasuryBroke(game) ? `${s}, our coffers are shrinking by ${-net} gold each turn. ${brokeFixes(game)}` : `${s}, our coffers are shrinking by ${-net} gold each turn. A higher tax rate would steady them.`, facts, urgency: 1, topic: 'deficit', panel: 'tax' };
  }
  if (civ.gold >= 300) {
    return { id: 'trade', mood: 'pleased', text: `${s}, the treasury overflows with ${civ.gold} gold. We could hurry a great work.`, facts, urgency: 0, topic: 'rich' };
  }
  if (net >= 5) {
    return { id: 'trade', mood: 'pleased', text: `${s}, trade is brisk: ${net} gold flows into the treasury every turn.`, facts, urgency: 0, topic: 'ok' };
  }
  return { id: 'trade', mood: 'neutral', text: `${s}, the treasury is steady but thin. Roads and marketplaces would fatten it.`, facts, urgency: 0, topic: 'thin' };
}

export function scienceAdvice(game: Game, beakers: number): CouncilLine {
  const civ = game.playerCiv;
  const s = sire(game);
  const facts = [`${plural(civ.techs.length, 'advance')} known`];
  const rivals = game.civs.filter((c) => c && c.alive && !c.isBarbarian && c.id !== civ.id && c.inGame !== false && civ.met.includes(c.id));
  const ahead = rivals.filter((c) => c.techs.length > civ.techs.length + 2);
  if (!civ.researching) {
    // TECH-PICKER-HIDES-SUGGESTED: the advisor names the advance the picker leads with.
    const advice = adviseResearch(civ);
    const tip = advice ? ` I advise ${TECHS.find((t) => t.id === advice.step)?.name}${advice.step === advice.toward ? '' : `, the way to ${TECHS.find((t) => t.id === advice.toward)?.name}`}.` : '';
    return { id: 'science', mood: 'worried', text: `${s}, our scholars sit idle. Tell them what to study next.${tip}`, facts, urgency: 2, topic: 'idle', panel: 'tech' };
  }
  const tech = TECHS.find((t) => t.id === civ.researching);
  const turns = tech && beakers > 0 ? estimateResearchTurns(civ, tech, beakers, game.researchCost(civ, tech.id)) : Infinity;
  if (tech) facts.push(`${tech.name}: ${Number.isFinite(turns) ? `${turns} turn${turns === 1 ? '' : 's'}` : 'stalled'}`);
  if (!Number.isFinite(turns)) {
    return { id: 'science', mood: 'worried', text: `${s}, no beakers reach our scholars. ${tech?.name ?? 'Our research'} will never be finished at this rate.`, facts, urgency: 2, topic: 'stalled', panel: 'tax' };
  }
  if (ahead.length) {
    const r = ahead[0]!;
    return { id: 'science', mood: 'worried', text: `${s}, the ${CIVS[r.id]?.name ?? 'rivals'} know ${plural(r.techs.length - civ.techs.length, 'advance')} we do not. Libraries would close the gap.`, facts, urgency: 1, topic: 'behind', panel: 'tech' };
  }
  if (rivals.length && rivals.every((r) => r.techs.length < civ.techs.length)) {
    return { id: 'science', mood: 'pleased', text: `${s}, no people we know is more learned than ours. ${tech?.name ?? 'Our next advance'} comes in ${turns} turn${turns === 1 ? '' : 's'}.`, facts, urgency: 0, topic: 'lead' };
  }
  return { id: 'science', mood: 'neutral', text: `${s}, ${tech?.name ?? 'our research'} will be ours in ${turns} turn${turns === 1 ? '' : 's'}.`, facts, urgency: 0, topic: 'ok' };
}

export function militaryAdvice(game: Game): CouncilLine {
  const pid = game.config.playerCivId;
  const civ = game.playerCiv;
  const s = sire(game);
  const cities = game.cities.filter((c) => c.civId === pid);
  const units = game.units.filter((u) => u.civId === pid);
  const facts = [`${units.length} unit${units.length === 1 ? '' : 's'} under arms`];
  const enemies = game.units.filter((u) => u.civId !== pid && (u.civId === BARBARIAN_CIV_ID || civ.atWar.includes(u.civId)) && game.getUnitType(u.typeId).attack > 0);
  const threatened = cities.find((c) => enemies.some((e) => cheb(game.map, e.x, e.y, c.x, c.y) <= 3));
  const empty = cities.filter((c) => !units.some((u) => u.x === c.x && u.y === c.y && isDefender(game, u.typeId)));
  if (threatened) {
    const bare = empty.includes(threatened);
    return {
      id: 'military',
      mood: 'worried',
      text: bare
        ? `${s}, enemy troops march on ${threatened.name} and not one soldier guards its walls!`
        : `${s}, enemy troops gather near ${threatened.name}. Strengthen its garrison.`,
      facts,
      urgency: bare ? 2 : 1,
      topic: `threat-${threatened.id}`,
      cityId: threatened.id,
      panel: 'city',
    };
  }
  if (empty.length) {
    return {
      id: 'military',
      mood: civ.atWar.length ? 'worried' : 'neutral',
      text: `${s}, ${empty[0]!.name}${empty.length > 1 ? ` and ${empty.length - 1} other cit${empty.length === 2 ? 'y' : 'ies'}` : ''} ${empty.length > 1 ? 'stand' : 'stands'} undefended. ${emptyCityRemedy(game, empty[0]!, empty.length === 1)}`,
      facts,
      urgency: civ.atWar.length ? 2 : 1,
      topic: `empty-${empty[0]!.id}`,
      cityId: empty[0]!.id,
      panel: 'city',
    };
  }
  if (civ.atWar.some((id) => id !== BARBARIAN_CIV_ID)) {
    return { id: 'military', mood: 'neutral', text: `${s}, we are at war, but every city is garrisoned. The troops await your orders.`, facts, urgency: 0, topic: 'war-ok' };
  }
  return { id: 'military', mood: 'pleased', text: `${s}, every city is guarded and no enemy stirs. The army is ready.`, facts, urgency: 0, topic: 'ok' };
}

export function foreignAdvice(game: Game): CouncilLine {
  const pid = game.config.playerCivId;
  const civ = game.playerCiv;
  const s = sire(game);
  const known = civ.met.filter((id) => id !== BARBARIAN_CIV_ID && game.civs[id]?.alive && !game.civs[id]?.isBarbarian);
  const facts = [`${known.length} civilization${known.length === 1 ? '' : 's'} known`];
  if (!known.length) {
    return { id: 'foreign', mood: 'neutral', text: `${s}, we know of no other people yet. Explorers would find them.`, facts, urgency: 0, topic: 'alone' };
  }
  const wars = known.filter((id) => civ.atWar.includes(id));
  if (wars.length) {
    const n = CIVS[wars[0]!]?.name ?? 'enemy';
    return { id: 'foreign', mood: 'worried', text: `${s}, we are at war with the ${n}${wars.length > 1 ? ` and ${wars.length - 1} more` : ''}. Their envoys may yet accept a ceasefire.`, facts, urgency: 1, topic: `war-${wars[0]}`, panel: 'diplomacy' };
  }
  let worst = { id: -1, v: 999 };
  for (const id of known) {
    let v = 0;
    try {
      v = effectiveAttitude(game, id, pid);
    } catch {
      v = 0;
    }
    if (v < worst.v) worst = { id, v };
  }
  if (worst.id >= 0 && worst.v <= -30) {
    return { id: 'foreign', mood: 'worried', text: `${s}, the ${CIVS[worst.id]?.name ?? 'rivals'} speak of us with open hostility. War may come.`, facts, urgency: 1, topic: `hostile-${worst.id}`, panel: 'diplomacy' };
  }
  const allies = known.filter((id) => civ.alliances.includes(id));
  if (allies.length) {
    return { id: 'foreign', mood: 'pleased', text: `${s}, our alliance with the ${CIVS[allies[0]!]?.name ?? 'allies'} holds firm.`, facts, urgency: 0, topic: 'allied' };
  }
  return { id: 'foreign', mood: 'pleased', text: `${s}, we are at peace with every people we know.`, facts, urgency: 0, topic: 'peace' };
}

/** All five advisors' lines, in council order. */
export function councilAdvice(game: Game, beakers: number): CouncilLine[] {
  const safe = (f: () => CouncilLine, id: AdvisorId): CouncilLine => {
    try {
      return f();
    } catch {
      return { id, mood: 'neutral', text: 'I have nothing to add, Sire.', facts: [], urgency: 0, topic: 'none' };
    }
  };
  return [
    safe(() => domesticAdvice(game), 'domestic'),
    safe(() => tradeAdvice(game), 'trade'),
    safe(() => scienceAdvice(game, beakers), 'science'),
    safe(() => militaryAdvice(game), 'military'),
    safe(() => foreignAdvice(game), 'foreign'),
  ];
}

/** Minimum turns between volunteered popups, and before the same topic repeats. */
export const ADVICE_GAP = 6;
export const ADVICE_TOPIC_GAP = 25;

/**
 * The advisor who should speak up unasked this turn (ADV-09), or null. Rate-limited:
 * at most one popup every ADVICE_GAP turns, the same topic at most every
 * ADVICE_TOPIC_GAP turns, only urgent items, never in the first 5 turns.
 * Pure: STEWARD-CARD-VANISHES — the pick is recorded (recordVolunteeredAdvice) only once
 * the card is really on screen, so a card held back under a dialog is never "seen".
 */
export function pickVolunteeredAdvice(game: Game, beakers: number): CouncilLine | null {
  const p = ensurePresentation(game);
  if (p.adviceOff || game.turn < 5) return null;
  if (game.turn - p.adviceTurn < ADVICE_GAP) return null;
  const lines = councilAdvice(game, beakers).filter((l) => l.urgency >= 2 && l.id !== 'science');
  for (const l of lines) {
    const last = p.adviceTopics[`${l.id}:${l.topic}`];
    if (last !== undefined && game.turn - last < ADVICE_TOPIC_GAP) continue;
    return l;
  }
  return null;
}

/** Note a volunteered line as shown, so the rate limits above respect it. */
export function recordVolunteeredAdvice(game: Game, l: CouncilLine): void {
  const p = ensurePresentation(game);
  p.adviceTurn = game.turn;
  p.adviceTopics[`${l.id}:${l.topic}`] = game.turn;
  // Keep the topic map small.
  const keys = Object.keys(p.adviceTopics);
  if (keys.length > 40) for (const k of keys.slice(0, keys.length - 40)) delete p.adviceTopics[k];
}

/** Pick and record in one step (callers that show the line at once). */
export function volunteeredAdvice(game: Game, beakers: number): CouncilLine | null {
  const l = pickVolunteeredAdvice(game, beakers);
  if (l) recordVolunteeredAdvice(game, l);
  return l;
}

/**
 * STEWARD-CARD-VANISHES: whether a volunteered line still holds — the advisor would say
 * the same thing (same topic) now. A card held back under a dialog is dropped otherwise.
 */
export function adviceStillHolds(game: Game, beakers: number, l: CouncilLine): boolean {
  if (ensurePresentation(game).adviceOff) return false;
  const now = councilAdvice(game, beakers).find((x) => x.id === l.id);
  return !!now && now.topic === l.topic;
}

/* ------------------------------------------------------------------ */
/* The council argues (Civ II PRES-05)                                  */
/* ------------------------------------------------------------------ */

export interface DebateLine {
  id: AdvisorId;
  mood: AdvisorMood;
  text: string;
}

/** A short exchange between two advisors who disagree about the real state of the realm. */
export interface CouncilDebate {
  /** Stable key: war-budget, order, war-peace, books-budget, guard-growth, tax-science. */
  topic: string;
  /** Short headline for the exchange. */
  title: string;
  /** Left and right speakers (a opens, b answers). */
  a: AdvisorId;
  b: AdvisorId;
  /** 2–3 lines, alternating speakers. */
  lines: DebateLine[];
}

const MARTIAL_GOVS = new Set(['anarchy', 'despotism', 'monarchy', 'communism']);

/**
 * ADVISOR-BANKRUPTS (b229): the treasury is broke when it is negative or earns nothing,
 * and tax is already at the government's cap, so a higher tax cannot fix it.
 */
export function treasuryBroke(game: Game): boolean {
  const civ = game.playerCiv;
  const tax = 10 - (civ.scienceRate ?? 0) - (civ.luxRate ?? 0);
  return (civ.gold < 0 || netGold(game) <= 0) && tax >= game.maxRate(civ);
}

/** NO-COINAGE-EARLY (b229): Coinage is gated by The Corporation, as in Civ II. */
export const COINAGE_TECH_NAME = TECHS.find((t) => t.id === BUILDINGS.find((b) => b.id === 'coinage')?.requires)?.name ?? 'The Corporation';

/** What a broke treasury can do instead of new upkeep: names Coinage, or the tech it needs. */
export function brokeFixes(game: Game): string {
  const coin = canProduce(game.playerCiv, 'coinage') ? 'set a city to Coinage' : `Coinage (needs ${COINAGE_TECH_NAME})`;
  return `Tax is at its limit: build a Marketplace, open trade routes, disband units we cannot pay for, or ${coin}. New Libraries, Temples and Granaries only add upkeep.`;
}

function netGold(game: Game): number {
  const pid = game.config.playerCivId;
  let income = 0;
  let coinage = 0;
  for (const c of game.cities) {
    if (c.civId !== pid || isInDisorder(c)) continue;
    const y = yieldOf(game, c);
    income += Math.max(0, y.gold);
    if (c.production && BUILDINGS.find((b) => b.id === c.production)?.coinage) coinage += Math.max(0, y.shields);
  }
  return income + coinage - civBuildingMaintenance(game.cities, pid, game.playerCiv);
}

function armyOf(game: Game, civId: number): number {
  return game.units.filter((u) => {
    if (u.civId !== civId) return false;
    const t = game.getUnitType(u.typeId);
    return t.attack > 0 && !t.settler;
  }).length;
}

const perTurn = (n: number) => `${signed(n)} gold a turn`;

/**
 * When two advisors' advice pulls in opposite directions, the exchange they have about
 * it (PRES-05), or null when the council agrees. Pure: reads the game and the lines.
 * Priority: war budget, disorder, war or peace, research funding, garrisons, tax split.
 */
export function councilDebate(game: Game, lines: CouncilLine[]): CouncilDebate | null {
  const by = new Map(lines.map((l) => [l.id, l]));
  const dom = by.get('domestic'), trade = by.get('trade'), sci = by.get('science'), mil = by.get('military'), fo = by.get('foreign');
  if (!dom || !trade || !sci || !mil || !fo) return null;
  const civ = game.playerCiv;
  const pid = game.config.playerCivId;
  const s = sire(game);
  const gold = civ.gold;
  let net = 0;
  try {
    net = netGold(game);
  } catch {
    net = 0;
  }
  const cityName = (id?: number) => game.cities.find((c) => c.id === id)?.name ?? 'our cities';
  const wars = civ.atWar.filter((id) => id !== BARBARIAN_CIV_ID && game.civs[id]?.alive && !game.civs[id]?.isBarbarian);
  const ours = armyOf(game, pid);
  const tax = Math.max(0, 10 - civ.scienceRate - civ.luxRate) * 10;
  const sciPct = civ.scienceRate * 10;
  const luxPct = civ.luxRate * 10;

  // 1. The Marshal wants war spending; the Merchant guards a thin treasury.
  if (mil.mood === 'worried' && trade.mood !== 'pleased') {
    const where = cityName(mil.cityId);
    return {
      topic: 'war-budget',
      title: 'Swords or savings',
      a: 'military',
      b: 'trade',
      lines: [
        { id: 'military', mood: 'worried', text: `${s}, ${mil.topic.startsWith('threat') ? `enemy troops close on ${where}` : `${where} has no garrison`}. We must raise more troops, whatever they cost.` },
        { id: 'trade', mood: 'worried', text: `With what gold? We hold ${gold} gold and make ${perTurn(net)}. Every new regiment is upkeep we cannot pay.` },
        { id: 'military', mood: 'neutral', text: `Gold will not matter if ${where} falls. Raise the tax rate and let me arm the walls.` },
      ],
    };
  }

  // 2. Disorder: the Steward wants luxuries; the Marshal (martial law) or the Merchant objects.
  if (dom.topic.startsWith('disorder')) {
    const where = cityName(dom.cityId);
    if (MARTIAL_GOVS.has(String(civ.government)) && ours > 0) {
      return {
        topic: 'order',
        title: `Order in ${where}`,
        a: 'domestic',
        b: 'military',
        lines: [
          { id: 'domestic', mood: 'worried', text: `${s}, ${where} is in uproar. Raise the luxury rate above ${luxPct}% or build a temple there.` },
          { id: 'military', mood: 'neutral', text: `A few soldiers in the square keep order cheaper than any temple. Send me to ${where}.` },
          { id: 'domestic', mood: 'worried', text: `Soldiers quiet a street, not a people. They will riot again the moment you march away.` },
        ],
      };
    }
    return {
      topic: 'order',
      title: `Order in ${where}`,
      a: 'domestic',
      b: 'trade',
      lines: [
        { id: 'domestic', mood: 'worried', text: `${s}, ${where} is in uproar. Raise the luxury rate above ${luxPct}% before it spreads.` },
        { id: 'trade', mood: 'worried', text: `Every tenth we give to luxuries is gold we do not collect. We make only ${perTurn(net)} as it is.` },
        { id: 'domestic', mood: 'neutral', text: `A city in riot pays no taxes at all. Buy peace now or lose the whole harvest.` },
      ],
    };
  }

  // 3. At war: the Envoy wants a ceasefire; the Marshal wants to fight on.
  if (wars.length) {
    const foe = wars[0]!;
    const n = CIVS[foe]?.name ?? 'enemy';
    const theirs = armyOf(game, foe);
    const stronger = ours >= theirs;
    return {
      topic: 'war-peace',
      title: `War or peace with the ${n}`,
      a: 'foreign',
      b: 'military',
      lines: [
        { id: 'foreign', mood: 'worried', text: `${s}, the ${n} would hear our envoys. A ceasefire now spares our cities and our trade.` },
        {
          id: 'military',
          mood: stronger ? 'pleased' : 'worried',
          text: stronger
            ? `A ceasefire now throws away our advantage: ${plural(ours, 'unit', 'units')} of ours against ${theirs} of theirs.`
            : `They field ${plural(theirs, 'unit')} to our ${ours}. Talk if you must, but only from behind strong walls.`,
        },
        { id: 'foreign', mood: stronger ? 'worried' : 'neutral', text: `Every turn of war costs us trade and the people's patience. Let me open talks.` },
      ],
    };
  }

  // 4. The Scholar wants research funded; the Merchant needs the gold.
  if ((sci.topic === 'behind' || sci.topic === 'stalled') && trade.mood !== 'pleased') {
    const behind = sci.topic === 'behind';
    return {
      topic: 'books-budget',
      title: 'Books or budget',
      a: 'science',
      b: 'trade',
      lines: [
        {
          id: 'science',
          mood: 'worried',
          text: behind
            ? `${s}, our rivals are ahead of us in learning. Give my scholars more than ${sciPct}% of our trade.`
            : `${s}, not one beaker reaches my scholars. Our research has stopped.`,
        },
        { id: 'trade', mood: 'worried', text: `And pay our upkeep with what? At ${tax}% tax we make ${perTurn(net)}.` },
        { id: 'science', mood: 'neutral', text: `An empty head costs more than an empty purse. Libraries pay for themselves.` },
      ],
    };
  }

  // 5. Undefended cities in peacetime: the Marshal wants garrisons; the Steward wants growth.
  if (mil.topic.startsWith('empty')) {
    const where = cityName(mil.cityId);
    // COUNCIL-SPEARMAN-LINE: the best defender the city can build and support (as the
    // Marshal's own advice), else a generic garrison — never a Spearman in AD 2900.
    const emptyCity = game.cities.find((c) => c.id === mil.cityId);
    const best = emptyCity ? defenderChoice(game, emptyCity).best : null;
    const garrison = best ? aOrAn(best, true) : 'A garrison';
    return {
      topic: 'guard-growth',
      title: 'Garrisons or growth',
      a: 'military',
      b: 'domestic',
      lines: [
        { id: 'military', mood: 'worried', text: `${s}, ${where} stands without a single defender. One raid and it is lost.` },
        { id: 'domestic', mood: 'neutral', text: `We are at peace. Soldiers eat and build nothing; ${where} needs settlers and granaries.` },
        { id: 'military', mood: 'worried', text: `Peace is what you call the years before the barbarians come. ${garrison} costs little.` },
      ],
    };
  }

  // 6. A thin treasury: the Merchant wants taxes up; the Scholar resists.
  if ((trade.topic === 'thin' || trade.topic === 'deficit') && civ.scienceRate > 0) {
    return {
      topic: 'tax-science',
      title: 'Tax or science',
      a: 'trade',
      b: 'science',
      lines: [
        { id: 'trade', mood: net < 0 ? 'worried' : 'neutral', text: `${s}, we make ${perTurn(net)}. Move a tenth of our trade from science to taxes.` },
        { id: 'science', mood: 'worried', text: `Cut science below ${sciPct}% and every advance will come later.` },
      ],
    };
  }
  return null;
}
