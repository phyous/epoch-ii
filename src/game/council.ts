/**
 * The High Council (Civ II PRES-05 / UI-34) and volunteered advice (ADV-09).
 *
 * Five fictional advisors each read the real game state and give one sentence of
 * advice with a mood (neutral / pleased / worried) that drives their portrait.
 * `councilAdvice` is pure apart from reading the game; the UI renders it.
 */
import type { Game } from './game';
import type { City } from './types';
import { CIVS, TECHS, BARBARIAN_CIV_ID } from './types';
import { calcCityYield, isInDisorder, civBuildingMaintenance, foodNeeded } from './economy';
import { estimateResearchTurns } from './tech';
import { effectiveAttitude } from './diplomacy';
import { ensurePresentation } from './presentation';
import { cheb } from './geo';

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

export function domesticAdvice(game: Game): CouncilLine {
  const pid = game.config.playerCivId;
  const s = sire(game);
  const cities = game.cities.filter((c) => c.civId === pid);
  if (!cities.length) {
    return { id: 'domestic', mood: 'worried', text: `${s}, we have no city. Let our settlers raise one at once.`, facts: [], urgency: 1, topic: 'no-city' };
  }
  const disorder = cities.filter((c) => isInDisorder(c));
  const pop = cities.reduce((a, c) => a + c.size, 0);
  const facts = [`${cities.length} cit${cities.length === 1 ? 'y' : 'ies'}, ${pop} citizens`];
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
  const starving = cities.find((c) => c.food + yieldOf(game, c).food < 0);
  if (starving) {
    return {
      id: 'domestic',
      mood: 'worried',
      text: `${s}, the granaries of ${starving.name} are empty. Put its people to work on farmland before it shrinks.`,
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
  let income = 0;
  for (const c of game.cities) {
    if (c.civId !== pid || isInDisorder(c)) continue;
    income += Math.max(0, yieldOf(game, c).gold);
  }
  const upkeep = civBuildingMaintenance(game.cities, pid, civ);
  const net = income - upkeep;
  const facts = [`Treasury ${civ.gold} gold`, `${net >= 0 ? '+' : ''}${net} gold a turn`];
  if (net < 0 && civ.gold + net * 5 < 0) {
    return {
      id: 'trade',
      mood: 'worried',
      text: `${s}, we spend ${-net} gold a turn more than we earn. In ${Math.max(0, Math.floor(civ.gold / -net))} turns the treasury is empty and buildings will be sold.`,
      facts,
      urgency: 2,
      topic: 'bankrupt',
      panel: 'tax',
    };
  }
  if (net < 0) {
    return { id: 'trade', mood: 'worried', text: `${s}, our coffers are shrinking by ${-net} gold each turn. A higher tax rate would steady them.`, facts, urgency: 1, topic: 'deficit', panel: 'tax' };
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
  const facts = [`${civ.techs.length} advances known`];
  const rivals = game.civs.filter((c) => c && c.alive && !c.isBarbarian && c.id !== civ.id && c.inGame !== false && civ.met.includes(c.id));
  const ahead = rivals.filter((c) => c.techs.length > civ.techs.length + 2);
  if (!civ.researching) {
    return { id: 'science', mood: 'worried', text: `${s}, our scholars sit idle. Tell them what to study next.`, facts, urgency: 2, topic: 'idle', panel: 'tech' };
  }
  const tech = TECHS.find((t) => t.id === civ.researching);
  const turns = tech && beakers > 0 ? estimateResearchTurns(civ, tech, beakers, game.researchCost(civ, tech.id)) : Infinity;
  if (tech) facts.push(`${tech.name}: ${Number.isFinite(turns) ? `${turns} turn${turns === 1 ? '' : 's'}` : 'stalled'}`);
  if (!Number.isFinite(turns)) {
    return { id: 'science', mood: 'worried', text: `${s}, no beakers reach our scholars. ${tech?.name ?? 'Our research'} will never be finished at this rate.`, facts, urgency: 2, topic: 'stalled', panel: 'tax' };
  }
  if (ahead.length) {
    const r = ahead[0]!;
    return { id: 'science', mood: 'worried', text: `${s}, the ${CIVS[r.id]?.name ?? 'rivals'} know ${r.techs.length - civ.techs.length} advances we do not. Libraries would close the gap.`, facts, urgency: 1, topic: 'behind', panel: 'tech' };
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
      text: `${s}, ${empty[0]!.name}${empty.length > 1 ? ` and ${empty.length - 1} other cit${empty.length === 2 ? 'y' : 'ies'}` : ''} ${empty.length > 1 ? 'stand' : 'stands'} undefended. A single spearman would do.`,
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
 * Records the pick so the next call respects the limits.
 */
export function volunteeredAdvice(game: Game, beakers: number): CouncilLine | null {
  const p = ensurePresentation(game);
  if (p.adviceOff || game.turn < 5) return null;
  if (game.turn - p.adviceTurn < ADVICE_GAP) return null;
  const lines = councilAdvice(game, beakers).filter((l) => l.urgency >= 2 && l.id !== 'science');
  for (const l of lines) {
    const key = `${l.id}:${l.topic}`;
    const last = p.adviceTopics[key];
    if (last !== undefined && game.turn - last < ADVICE_TOPIC_GAP) continue;
    p.adviceTurn = game.turn;
    p.adviceTopics[key] = game.turn;
    // Keep the topic map small.
    const keys = Object.keys(p.adviceTopics);
    if (keys.length > 40) for (const k of keys.slice(0, keys.length - 40)) delete p.adviceTopics[k];
    return l;
  }
  return null;
}
