/**
 * Diplomacy: treaties, leader personalities, attitude & reputation, negotiation,
 * and AI-initiated contact events for the human player.
 *
 * Determinism: every random roll goes through `game.rng`.
 * Persistence: `game.diplo` (DiploState) and `game.pendingDiplomacy` are saved;
 * `hydrateDiploState` fills defaults for older saves.
 */
import type { CivState, GovernmentId, Unit } from './types';
import { CIVS, BARBARIAN_CIV_ID, TECHS, UNIT_TYPES } from './types';
import type { Game, TechGainVia } from './game';
import { scoreBreakdown } from './victory';
import { advanceResearchGoal } from './tech';
import { cheb } from './geo';
import { plural } from './plural';

export type DiploAction =
  | 'peace'
  | 'war'
  | 'greet'
  | 'alliance'
  | 'ceasefire'
  | 'gift'
  | 'tech';

export interface DiploOffer {
  from: number;
  to: number;
  action: DiploAction;
  message: string;
  gold?: number;
  techId?: string;
}

// ---------------------------------------------------------------------------
// Core relation helpers (civ-state only; kept for engine callers)
// ---------------------------------------------------------------------------

function clampAttitude(n: number): number {
  return Math.max(-100, Math.min(100, n));
}

export function ensureAttitude(a: CivState, bId: number): number {
  if (a.attitudes[bId] === undefined) a.attitudes[bId] = 0;
  return a.attitudes[bId]!;
}

export function adjustAttitude(a: CivState, bId: number, delta: number): void {
  ensureAttitude(a, bId);
  a.attitudes[bId] = clampAttitude(a.attitudes[bId]! + delta);
}

/**
 * Most recent game the diplomacy layer touched. Treaty helpers that only get
 * CivStates (declareWar, makePeace…) use it to keep treaty bookkeeping in sync.
 */
let activeGame: Game | null = null;

/** The active game, only if these civ states belong to it. */
function gameOf(a: CivState, b: CivState): Game | null {
  const g = activeGame;
  if (!g || g.civs[a.id] !== a || g.civs[b.id] !== b) return null;
  return g;
}

export function meet(a: CivState, b: CivState): string {
  if (!a.met.includes(b.id)) a.met.push(b.id);
  if (!b.met.includes(a.id)) b.met.push(a.id);
  ensureAttitude(a, b.id);
  ensureAttitude(b, a.id);
  const ca = CIVS[a.id]!;
  const cb = CIVS[b.id]!;
  // PLAYER-LEADER-NAME-IGNORED-IN-HUD: the game's leader names (chosen gender, typed, edited).
  return `${leaderOf(a.id)} of the ${ca.name} meets ${leaderOf(b.id)} of the ${cb.name}.`;
}

export function declareWar(a: CivState, b: CivState): string {
  // DIPLO-WAR-UNKNOWN-CONTRADICTION: war implies contact — mark met so
  // Trade/Diplomacy never show Unknown / Not contacted while At war.
  meet(a, b);
  const wasWar = areAtWar(a, b);
  a.alliances = a.alliances.filter((id) => id !== b.id);
  b.alliances = b.alliances.filter((id) => id !== a.id);
  a.ceasefires = a.ceasefires.filter((c) => c.id !== b.id);
  b.ceasefires = b.ceasefires.filter((c) => c.id !== a.id);
  if (!a.atWar.includes(b.id)) a.atWar.push(b.id);
  if (!b.atWar.includes(a.id)) b.atWar.push(a.id);
  adjustAttitude(a, b.id, -40);
  adjustAttitude(b, a.id, -40);
  const g = gameOf(a, b);
  if (g && !wasWar && a.id !== BARBARIAN_CIV_ID && b.id !== BARBARIAN_CIV_ID) {
    const d = ensureDiplo(g);
    delete d.treaties[pairKey(a.id, b.id)];
    d.warSince[pairKey(a.id, b.id)] = g.turn;
    d.stats.wars++;
    const pid = g.config.playerCivId;
    if (a.id === pid || b.id === pid) g.addMilestone?.('war', `War between the ${CIVS[a.id]!.name} and the ${CIVS[b.id]!.name}`, [a.id, b.id]);
  }
  const ca = CIVS[a.id]!;
  const cb = CIVS[b.id]!;
  // Plural civ demonyms → plural verb + definite article
  return `The ${ca.name} declare war on the ${cb.name}!`;
}

export function makePeace(a: CivState, b: CivState): string {
  const ca = CIVS[a.id]!;
  const cb = CIVS[b.id]!;
  // DIPLO-PEACE-SPAM: already peaceful → no attitude farm / duplicate log
  if (!areAtWar(a, b)) {
    return `The ${ca.name} and the ${cb.name} are already at peace.`;
  }
  a.atWar = a.atWar.filter((id) => id !== b.id);
  b.atWar = b.atWar.filter((id) => id !== a.id);
  adjustAttitude(a, b.id, 15);
  adjustAttitude(b, a.id, 15);
  const g = gameOf(a, b);
  if (g) {
    const d = ensureDiplo(g);
    d.treaties[pairKey(a.id, b.id)] = 'peace';
    d.stats.peace++;
    const pid = g.config.playerCivId;
    if (a.id === pid || b.id === pid) g.addMilestone?.('peace', `Peace between the ${ca.name} and the ${cb.name}`, [a.id, b.id]);
  }
  return `The ${ca.name} and the ${cb.name} make peace.`;
}

export function makeCeasefire(a: CivState, b: CivState, turns = 16): string {
  // Already not at war: do not stack attitude or replace an active cease-fire casually
  if (!areAtWar(a, b)) {
    return `The ${CIVS[a.id]!.name} and the ${CIVS[b.id]!.name} are not at war.`;
  }
  a.atWar = a.atWar.filter((id) => id !== b.id);
  b.atWar = b.atWar.filter((id) => id !== a.id);
  a.ceasefires = a.ceasefires.filter((c) => c.id !== b.id);
  b.ceasefires = b.ceasefires.filter((c) => c.id !== a.id);
  a.ceasefires.push({ id: b.id, turns });
  b.ceasefires.push({ id: a.id, turns });
  adjustAttitude(a, b.id, 5);
  adjustAttitude(b, a.id, 5);
  const g = gameOf(a, b);
  if (g) {
    const d = ensureDiplo(g);
    d.stats.ceasefires++;
    // tune: when this pair last stopped fighting (AI war cool-down).
    if (!d.lastCeasefire) d.lastCeasefire = {};
    d.lastCeasefire[pairKey(a.id, b.id)] = g.turn;
  }
  return `Cease-fire between the ${CIVS[a.id]!.name} and the ${CIVS[b.id]!.name} (${plural(turns, 'turn')}).`;
}

export function formAlliance(a: CivState, b: CivState): string {
  makePeace(a, b);
  a.ceasefires = a.ceasefires.filter((c) => c.id !== b.id);
  b.ceasefires = b.ceasefires.filter((c) => c.id !== a.id);
  if (!a.alliances.includes(b.id)) a.alliances.push(b.id);
  if (!b.alliances.includes(a.id)) b.alliances.push(a.id);
  adjustAttitude(a, b.id, 25);
  adjustAttitude(b, a.id, 25);
  const g = gameOf(a, b);
  if (g) {
    const d = ensureDiplo(g);
    d.treaties[pairKey(a.id, b.id)] = 'peace';
    d.stats.alliances++;
  }
  return `The ${CIVS[a.id]!.name} and the ${CIVS[b.id]!.name} form an alliance!`;
}

/** End an alliance without war (the pair keeps a peace treaty). */
export function cancelAlliance(a: CivState, b: CivState): string {
  a.alliances = a.alliances.filter((id) => id !== b.id);
  b.alliances = b.alliances.filter((id) => id !== a.id);
  adjustAttitude(b, a.id, -10);
  return `The ${CIVS[a.id]!.name} end their alliance with the ${CIVS[b.id]!.name}.`;
}

export function giftGold(a: CivState, b: CivState, amount: number): string {
  const gold = Math.min(a.gold, Math.max(0, amount));
  if (gold <= 0) return 'No gold to gift.';
  a.gold -= gold;
  b.gold += gold;
  adjustAttitude(b, a.id, Math.min(30, Math.floor(gold / 10)));
  return `The ${CIVS[a.id]!.name} give ${gold} gold to the ${CIVS[b.id]!.name}.`;
}

export function exchangeTech(
  a: CivState,
  b: CivState,
  giveTech: string,
  takeTech: string
): string {
  if (!a.techs.includes(giveTech) || !b.techs.includes(takeTech)) {
    return 'Tech exchange invalid.';
  }
  if (b.techs.includes(giveTech) && a.techs.includes(takeTech)) {
    return 'Both already know these.';
  }
  grantTechRaw(b, giveTech);
  grantTechRaw(a, takeTech);
  adjustAttitude(a, b.id, 10);
  adjustAttitude(b, a.id, 10);
  return `Tech exchange completed.`;
}

export function areAtWar(a: CivState, b: CivState): boolean {
  return a.atWar.includes(b.id);
}

export function areAllied(a: CivState, b: CivState): boolean {
  return a.alliances.includes(b.id);
}

/**
 * Treaty status label for lists. Mirrors treatyState/treatyLabel exactly so the
 * diplomacy list and the leader audience always agree. (It used to fall back to
 * "Peace" — or "Friendly"/"Hostile" from raw attitude — for pairs with no treaty,
 * while the audience said "No treaty".) Attitude is shown separately.
 */
export function relationLabel(a: CivState, bId: number): string {
  if (!a.met.includes(bId)) return 'Unknown';
  if (a.atWar.includes(bId)) return 'At war';
  if (a.alliances.includes(bId)) return 'Alliance';
  if (a.ceasefires.some((c) => c.id === bId)) return 'Cease-fire';
  const g = activeGame;
  if (g && g.civs[a.id] === a && ensureDiplo(g).treaties[pairKey(a.id, bId)] === 'peace') return 'Peace treaty';
  return 'No treaty';
}

/**
 * DIPLO-CEASEFIRE-TURNS-HIDDEN: turns left on a cease-fire between `a` and `bId`, or null when
 * there is none. Cease-fires are the only timed treaty (peace and alliances are open-ended).
 */
export function ceasefireTurnsLeft(a: CivState, bId: number): number | null {
  const c = Array.isArray(a.ceasefires) ? a.ceasefires.find((x) => x.id === bId) : undefined;
  return c && Number.isFinite(c.turns) && c.turns > 0 ? Math.round(c.turns) : null;
}

/** "12 turns left" / "1 turn left" for a cease-fire, or '' when there is none. */
export function ceasefireLeftText(a: CivState, bId: number): string {
  const n = ceasefireTurnsLeft(a, bId);
  return n === null ? '' : `${n} turn${n === 1 ? '' : 's'} left`;
}

/** relationLabel for display: "Cease-fire · 12 turns left" when the treaty is timed. */
export function relationText(a: CivState, bId: number): string {
  const rel = relationLabel(a, bId);
  const left = rel === 'Cease-fire' ? ceasefireLeftText(a, bId) : '';
  return left ? `${rel} · ${left}` : rel;
}

export function attitudeLabel(n: number): string {
  if (n >= 50) return 'Enthusiastic';
  if (n >= 20) return 'Cordial';
  if (n >= -10) return 'Neutral';
  if (n >= -40) return 'Icy';
  return 'Furious';
}

export function tickCeasefires(civ: CivState): void {
  const next = civ.ceasefires.map((c) => ({ ...c, turns: c.turns - 1 }));
  civ.ceasefires = next.filter((c) => c.turns > 0);
  // DIP-02: a lapsed cease-fire (16 turns) returns to "no treaty" — say so, once per pair.
  const g = activeGame;
  if (!g || g.civs[civ.id] !== civ) return;
  for (const c of next) {
    if (c.turns > 0) continue;
    const other = g.civs[c.id];
    if (!other || !other.alive || civ.isBarbarian) continue;
    // Both sides tick; the lower civ id reports (unless that side is gone).
    if (civ.id > c.id && other.alive && !other.isBarbarian) continue;
    const pid = g.config.playerCivId;
    const text = `The cease-fire between the ${CIVS[civ.id]!.name} and the ${CIVS[c.id]!.name} has expired: no treaty now stands between them.`;
    if (civ.id === pid || c.id === pid) g.log(text, 'diplomacy', undefined, [civ.id, c.id]);
    else g.logQuiet(text, 'diplomacy', null, [civ.id, c.id]);
  }
}

// ---------------------------------------------------------------------------
// Leader personalities
// ---------------------------------------------------------------------------

/** Each axis is −1, 0 or +1. */
export interface Personality {
  /** +1 aggressive … −1 peaceful */
  aggression: number;
  /** +1 expansionist … −1 perfectionist */
  expansion: number;
  /** +1 militaristic … −1 civilized */
  militarism: number;
}

const P = (aggression: number, expansion: number, militarism: number): Personality => ({
  aggression,
  expansion,
  militarism,
});

/** Trait sets per civ id (0..21; 19 = Barbarians, always hostile). */
export const LEADER_TRAITS: Record<number, Personality> = {
  0: P(1, 1, 0), // Romans — road-building conquerors
  1: P(0, -1, 0), // Egyptians — monument builders
  2: P(0, 1, -1), // Chinese — vast and bureaucratic
  3: P(-1, 0, -1), // Greeks — philosophers and traders
  4: P(-1, 1, -1), // Americans — frontier settlers
  5: P(1, 0, 1), // Aztecs — flower wars
  6: P(-1, -1, -1), // Babylonians — scholars and lawgivers
  7: P(0, 1, 0), // English — sea-borne colonists
  8: P(1, 0, 1), // French — grand armies
  9: P(1, -1, 1), // Germans — disciplined and industrious
  10: P(-1, 1, -1), // Indians — populous and patient
  11: P(1, -1, 1), // Japanese — martial perfectionists
  12: P(1, 1, 1), // Mongols — the horde
  13: P(0, 1, 1), // Persians — imperial satraps
  14: P(0, 1, 1), // Russians — endless steppe
  15: P(0, 1, 0), // Spanish — conquistadors and missions
  16: P(1, 1, 1), // Zulus — impis
  17: P(1, 0, 1), // Vikings — raiders
  18: P(1, -1, 0), // Celts — proud tribes
  19: P(1, 1, 1), // Barbarians
  20: P(0, 1, 0), // Carthaginians — merchant thalassocracy
  21: P(1, 1, 0), // Sioux — horse nations of the plains
};

export function personalityOf(civId: number): Personality {
  const rolled = (activeGame as DiploHost | null)?.diplo?.personality?.[civId];
  return rolled ?? LEADER_TRAITS[civId] ?? P(0, 0, 0);
}

/**
 * Per-game leader temperaments (seeded from game.rng): each AI starts from its civ's
 * traits and each axis may drift one step. Every game gets at least one aggressive
 * rival, so small maps with three "Measured" neighbours no longer go dormant.
 * Stored in DiploState.personality (old saves keep the fixed LEADER_TRAITS).
 */
export function rollPersonalities(game: Game, aiIds: number[]): void {
  const d = ensureDiplo(game);
  const out: Record<number, Personality> = {};
  const clamp = (n: number) => Math.max(-1, Math.min(1, n));
  const drift = (v: number) => (game.rng.chance(0.3) ? clamp(v + (game.rng.chance(0.5) ? 1 : -1)) : v);
  for (const id of aiIds) {
    const b = LEADER_TRAITS[id] ?? P(0, 0, 0);
    out[id] = P(drift(b.aggression), drift(b.expansion), drift(b.militarism));
  }
  if (aiIds.length && !aiIds.some((id) => out[id]!.aggression > 0)) {
    // The most warlike candidate (ties broken by the seed) becomes aggressive.
    const ranked = [...aiIds].sort(
      (a, b) => out[b]!.aggression + out[b]!.militarism * 0.5 - (out[a]!.aggression + out[a]!.militarism * 0.5) || a - b
    );
    const top = ranked.filter(
      (id) => out[id]!.aggression + out[id]!.militarism * 0.5 === out[ranked[0]!]!.aggression + out[ranked[0]!]!.militarism * 0.5
    );
    const pick = top[game.rng.int(top.length)]!;
    out[pick] = { ...out[pick]!, aggression: 1 };
  }
  d.personality = out;
}

export function traitLabels(civId: number): string[] {
  const p = personalityOf(civId);
  return [
    p.aggression > 0 ? 'Aggressive' : p.aggression < 0 ? 'Peaceful' : 'Measured',
    p.expansion > 0 ? 'Expansionist' : p.expansion < 0 ? 'Perfectionist' : 'Balanced',
    // LEADER-TRAITS-CONTRADICT: this axis is what a leader builds (arms or improvements), not
    // war-mindedness (that is aggression) — "Peaceful · Militaristic" read as a contradiction.
    p.militarism > 0 ? 'Arms-first' : p.militarism < 0 ? 'Culture-first' : 'Pragmatic',
  ];
}

// ---------------------------------------------------------------------------
// Persistent diplomacy state
// ---------------------------------------------------------------------------

export type TreatyKind = 'peace';

export interface DiploStats {
  wars: number;
  peace: number;
  ceasefires: number;
  alliances: number;
  tributePaid: number;
  tributeRefused: number;
  techTrades: number;
  contacts: number;
  treatiesBroken: number;
  sneakAttacks: number;
  senateForced: number;
  invasionsLaunched: number;
  invasionsLanded: number;
  invasionCaptures: number;
  bombardments: number;
  shipsBuilt: number;
}

export interface DiploState {
  /** Global reputation per civ id, 0..100. */
  reputation: number[];
  /** Peace treaties by pair key "lo-hi". Cease-fires and alliances live on CivState. */
  treaties: Record<string, TreatyKind>;
  /** Turn a war between a pair started. */
  warSince: Record<string, number>;
  /** AI civ id → last turn it contacted the human. */
  lastContact: Record<number, number>;
  /** Pair key (or tagged key) → last turn of an AI↔AI deal attempt. */
  lastDeal: Record<string, number>;
  /** Runaway leader (score/cities far ahead), recomputed each turn. */
  runaway: number | null;
  nextEventId: number;
  stats: DiploStats;
  /** Per-game AI temperaments (rollPersonalities); absent in old saves. */
  personality?: Record<number, Personality>;
  /**
   * AI patience with the human's envoys (DIP-05): refused proposals in the current
   * window and the turn the window started. Absent in old saves.
   */
  patience?: Record<number, { refused: number; since: number }>;
  /** Turn civ a last took a city from civ b, keyed "a>b" (tune; absent in old saves). */
  lastGain?: Record<string, number>;
  /**
   * DIP-22 vendetta: civ a stays hostile to civ b until this turn, keyed "a>b". Set when b
   * incites a's city or breaks a treaty with a; remembered attitude decay cannot lift it.
   */
  vendetta?: Record<string, number>;
  /** Turn of each pair's last cease-fire, by pair key (tune; AI war cool-down). */
  lastCeasefire?: Record<string, number>;
}

/** Vendetta length (turns) after an incited city or a broken treaty. */
export const VENDETTA_TURNS = 150;

/** DIP-22: `holder` swears a vendetta against `target`. */
export function markVendetta(game: Game, holder: number, target: number): void {
  if (holder === BARBARIAN_CIV_ID || target === BARBARIAN_CIV_ID || holder === target) return;
  const d = ensureDiplo(game);
  if (!d.vendetta) d.vendetta = {};
  d.vendetta[`${holder}>${target}`] = game.turn + VENDETTA_TURNS;
}

/** Does `holder` hold a vendetta against `target` right now? */
export function hasVendetta(game: Game, holder: number, target: number): boolean {
  const until = ensureDiplo(game).vendetta?.[`${holder}>${target}`];
  return until !== undefined && game.turn < until;
}

/** Record a city taken in war (feeds warPressure: momentum vs stalemate). */
export function noteCityGain(game: Game, winner: number, loser: number): void {
  const d = ensureDiplo(game);
  if (!d.lastGain) d.lastGain = {};
  d.lastGain[`${winner}>${loser}`] = game.turn;
}

export type DiploEventKind =
  | 'offer-ceasefire'
  | 'offer-peace'
  | 'demand-tribute'
  | 'propose-tech-swap'
  | 'propose-alliance'
  | 'declare-war'
  | 'senate-ceasefire'
  | 'demand-withdraw'
  /** DIP-11: an AI asks the player to declare war on its enemy (`enemyId`). */
  | 'request-war'
  /** DIP-15: a beaten AI offers a cease-fire plus gold and advances (`gold`, `techs`). */
  | 'offer-surrender';

/** An AI leader contacting the human; the UI drains `game.pendingDiplomacy`. */
export interface DiploEvent {
  id: number;
  turn: number;
  from: number;
  kind: DiploEventKind;
  /** The leader's opening speech. */
  text: string;
  gold?: number;
  /** Tech the AI gives the player. */
  giveTech?: string;
  /** Tech the AI wants from the player. */
  takeTech?: string;
  enemyId?: number;
  /** Advances handed over (surrender terms). */
  techs?: string[];
}

const EMPTY_STATS = (): DiploStats => ({
  wars: 0,
  peace: 0,
  ceasefires: 0,
  alliances: 0,
  tributePaid: 0,
  tributeRefused: 0,
  techTrades: 0,
  contacts: 0,
  treatiesBroken: 0,
  sneakAttacks: 0,
  senateForced: 0,
  invasionsLaunched: 0,
  invasionsLanded: 0,
  invasionCaptures: 0,
  bombardments: 0,
  shipsBuilt: 0,
});

export const REPUTATION_START = 70;

export function createDiploState(): DiploState {
  return {
    reputation: CIVS.map(() => REPUTATION_START),
    treaties: {},
    warSince: {},
    lastContact: {},
    lastDeal: {},
    runaway: null,
    nextEventId: 1,
    stats: EMPTY_STATS(),
  };
}

/** Fill defaults for saves that predate (parts of) the diplomacy state. */
export function hydrateDiploState(raw: unknown): DiploState {
  const d = createDiploState();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<DiploState>;
  if (Array.isArray(r.reputation)) {
    for (let i = 0; i < d.reputation.length; i++) {
      const v = r.reputation[i];
      if (typeof v === 'number' && Number.isFinite(v)) d.reputation[i] = v;
    }
  }
  if (r.treaties && typeof r.treaties === 'object') d.treaties = { ...r.treaties };
  if (r.warSince && typeof r.warSince === 'object') d.warSince = { ...r.warSince };
  if (r.lastContact && typeof r.lastContact === 'object') d.lastContact = { ...r.lastContact };
  if (r.lastDeal && typeof r.lastDeal === 'object') d.lastDeal = { ...r.lastDeal };
  if (typeof r.runaway === 'number') d.runaway = r.runaway;
  if (typeof r.nextEventId === 'number') d.nextEventId = r.nextEventId;
  if (r.stats && typeof r.stats === 'object') d.stats = { ...EMPTY_STATS(), ...r.stats };
  if (r.personality && typeof r.personality === 'object') d.personality = { ...r.personality };
  if (r.patience && typeof r.patience === 'object') d.patience = { ...r.patience };
  if (r.lastGain && typeof r.lastGain === 'object') d.lastGain = { ...r.lastGain };
  if (r.vendetta && typeof r.vendetta === 'object') d.vendetta = { ...r.vendetta };
  if (r.lastCeasefire && typeof r.lastCeasefire === 'object') d.lastCeasefire = { ...r.lastCeasefire };
  return d;
}

export function hydrateDiploEvents(raw: unknown): DiploEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is DiploEvent =>
      !!e &&
      typeof e === 'object' &&
      typeof (e as DiploEvent).kind === 'string' &&
      typeof (e as DiploEvent).from === 'number'
  );
}

type DiploHost = Game & { diplo?: DiploState; pendingDiplomacy?: DiploEvent[] };

export function ensureDiplo(game: Game): DiploState {
  activeGame = game;
  const g = game as DiploHost;
  if (!g.diplo || !Array.isArray(g.diplo.reputation)) g.diplo = hydrateDiploState(g.diplo);
  if (!Array.isArray(g.pendingDiplomacy)) g.pendingDiplomacy = [];
  return g.diplo;
}

export function pendingEvents(game: Game): DiploEvent[] {
  ensureDiplo(game);
  return (game as DiploHost).pendingDiplomacy!;
}

export function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/**
 * Chance an AI declares war when the player refuses its tribute demand (Civ II: a refused
 * demand is a casus belli, cease-fire or not). Shown on the demand before the player picks.
 */
export function tributeRefusalWarChance(game: Game, fromId: number): number {
  const pid = game.config.playerCivId;
  const ai = game.civs[fromId];
  if (!ai) return 0;
  return senateBlocksWar(game, ai, pid) ? 0 : 0.3 + personalityOf(fromId).aggression * 0.25;
}

export function hasCeasefire(a: CivState, bId: number): boolean {
  return a.ceasefires.some((c) => c.id === bId);
}

export type TreatyState = 'war' | 'ceasefire' | 'none' | 'peace' | 'alliance';

/** Treaty ladder state between two civs. */
export function treatyState(game: Game, a: CivState, bId: number): TreatyState {
  if (a.atWar.includes(bId)) return 'war';
  if (a.alliances.includes(bId)) return 'alliance';
  if (hasCeasefire(a, bId)) return 'ceasefire';
  return ensureDiplo(game).treaties[pairKey(a.id, bId)] === 'peace' ? 'peace' : 'none';
}

export function treatyLabel(st: TreatyState): string {
  switch (st) {
    case 'war':
      return 'At war';
    case 'ceasefire':
      return 'Cease-fire';
    case 'none':
      return 'No treaty';
    case 'peace':
      return 'Peace treaty';
    case 'alliance':
      return 'Alliance';
  }
}

// ---------------------------------------------------------------------------
// Reputation
// ---------------------------------------------------------------------------

export function reputationOf(game: Game, civId: number): number {
  return ensureDiplo(game).reputation[civId] ?? REPUTATION_START;
}

export function adjustReputation(game: Game, civId: number, delta: number): void {
  const d = ensureDiplo(game);
  d.reputation[civId] = Math.max(0, Math.min(100, (d.reputation[civId] ?? REPUTATION_START) + delta));
}

export function reputationLabel(r: number): string {
  if (r >= 90) return 'Spotless';
  if (r >= 75) return 'Excellent';
  if (r >= 60) return 'Honorable';
  if (r >= 45) return 'Questionable';
  if (r >= 30) return 'Dishonorable';
  if (r >= 15) return 'Poor';
  return 'Despicable';
}

export function hasSenate(gov: GovernmentId | string): boolean {
  return gov === 'senate' || gov === 'commonwealth';
}

function senateName(gov: GovernmentId | string): string {
  return 'Senate'; // Civ II: The Republic and Democracy both have a Senate
}

/**
 * Bookkeeping when `a` goes to war with `b`: breaking a treaty (or attacking
 * without declaring) costs reputation with every civ and enrages the victim.
 * Call before declareWar (which clears the treaty).
 */
export function recordWarDeclaration(game: Game, aId: number, bId: number, sneak: boolean): void {
  if (aId === BARBARIAN_CIV_ID || bId === BARBARIAN_CIV_ID) return;
  const a = game.civs[aId];
  const b = game.civs[bId];
  if (!a || !b || areAtWar(a, b)) return;
  const d = ensureDiplo(game);
  const st = treatyState(game, a, bId);
  let rep = 0;
  if (st === 'alliance') rep = 30;
  else if (st === 'peace') rep = 20;
  else if (st === 'ceasefire') rep = 15;
  if (rep) d.stats.treatiesBroken++;
  // DIP-03: with no treaty either side may attack freely (Civ II: no black mark);
  // only an undeclared attack that breaks a treaty is a sneak attack.
  if (sneak && st !== 'none') {
    rep += 12;
    d.stats.sneakAttacks++;
  }
  if (rep) adjustReputation(game, aId, -rep);
  if (st !== 'none') adjustAttitude(b, aId, -25);
  if (sneak && st !== 'none') adjustAttitude(b, aId, -15);
  // DIP-22: betraying a peace treaty or an alliance earns a lasting vendetta.
  if (st === 'peace' || st === 'alliance') markVendetta(game, bId, aId);
  // Third parties dislike treaty-breakers.
  if (rep >= 15) {
    for (const o of game.civs) {
      if (o.id === aId || o.id === bId || !o.alive || o.isBarbarian) continue;
      if (o.met.includes(aId)) adjustAttitude(o, aId, -Math.round(rep / 4));
    }
  }
}

/**
 * Deterministic 0..1 roll for a Senate decision this turn (seeded from the game seed,
 * turn and the civs involved, so repeated UI checks in one turn agree and game.rng is
 * not consumed).
 */
export function senateRoll(game: Game, aId: number, salt: number): number {
  let h = (game.config.seed | 0) ^ 0x9e3779b9;
  for (const v of [game.turn, aId, salt]) {
    h = Math.imul(h ^ (v | 0), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}

/**
 * Does `a`'s Senate get its way this turn (DIP-18)? Civ II: the Republic's Senate
 * intervenes about half the time; Democracy's always, or half the time once its civ
 * owns the United Nations (Council of Nations).
 */
export function senateActs(game: Game, a: CivState, salt: number): boolean {
  if (!hasSenate(a.government)) return false;
  let p = a.government === 'commonwealth' ? 1 : 0.5;
  if (a.government === 'commonwealth' && game.hasWonder?.(a.id, 'united_nations')) p = 0.5;
  return p >= 1 || senateRoll(game, a.id, salt) < p;
}

/** Would the Senate stop `a` from starting a war with `b` right now? */
export function senateBlocksWar(game: Game, a: CivState, bId: number): boolean {
  if (!hasSenate(a.government)) return false;
  const st = treatyState(game, a, bId);
  if (st !== 'peace' && st !== 'alliance' && st !== 'ceasefire') return false;
  return senateActs(game, a, bId);
}

/**
 * The human attacks a civ it is not at war with (engine auto-declare path).
 * Returns ok=false when the Senate forbids the sneak attack.
 */
export function playerSneakAttack(game: Game, targetId: number): { ok: boolean; message: string } {
  const a = game.civs[game.config.playerCivId]!;
  const b = game.civs[targetId];
  // A sneak attack breaks a standing treaty; the Senate will not allow it.
  if (b && !b.isBarbarian && senateBlocksWar(game, a, targetId)) {
    return {
      ok: false,
      message: `The ${senateName(a.government)} forbids a sneak attack on the ${CIVS[targetId]!.name}. Declare war through Diplomacy first.`,
    };
  }
  recordWarDeclaration(game, a.id, targetId, true);
  return { ok: true, message: '' };
}

/** The human asks for war through Diplomacy (formal declaration). */
export function playerDeclareWarCheck(game: Game, targetId: number): { ok: boolean; message: string } {
  const a = game.civs[game.config.playerCivId]!;
  if (senateBlocksWar(game, a, targetId)) {
    return {
      ok: false,
      message: `The ${senateName(a.government)} refuses to break our treaty with the ${CIVS[targetId]!.name}.`,
    };
  }
  return { ok: true, message: '' };
}

// ---------------------------------------------------------------------------
// Power, attitude
// ---------------------------------------------------------------------------

interface TurnCache {
  turn: number;
  power: Map<number, number>;
  structural: Map<string, number>;
}

const CACHE = new WeakMap<Game, TurnCache>();

function turnCache(game: Game): TurnCache {
  let c = CACHE.get(game);
  if (!c || c.turn !== game.turn) {
    c = { turn: game.turn, power: new Map(), structural: new Map() };
    CACHE.set(game, c);
  }
  return c;
}

/** Forget cached power/attitude (after big swings mid-turn, e.g. a captured city). */
export function invalidateDiploCache(game: Game): void {
  CACHE.delete(game);
}

const UNIT_BY_ID = new Map(UNIT_TYPES.map((u) => [u.id, u]));

/** Military strength: unit attack/defense weighted by health, plus a little per city. */
export function civPower(game: Game, civId: number): number {
  const cache = turnCache(game);
  const hit = cache.power.get(civId);
  if (hit !== undefined) return hit;
  let p = 0;
  for (const u of game.units) {
    if (u.civId !== civId) continue;
    const t = UNIT_BY_ID.get(u.typeId);
    if (!t || (t.role !== 'military' && t.role !== 'naval')) continue;
    p += ((t.attack + t.defense) / 2) * (u.hp / Math.max(1, u.maxHp));
  }
  let cities = 0;
  for (const c of game.cities) if (c.civId === civId) cities++;
  p += cities * 1.5;
  cache.power.set(civId, p);
  return p;
}

type SpaceView = { launchedTurn?: number | null; lost?: boolean; launchCityId?: number; structure?: number };

function spaceOf(c: CivState | undefined): SpaceView | undefined {
  return (c as (CivState & { space?: SpaceView }) | undefined)?.space;
}

/** Recompute the runaway leader; others gang up on it. */
export function computeRunaway(game: Game): number | null {
  const seated = game.civs.filter((c) => c.alive && !c.isBarbarian && c.inGame !== false);
  if (seated.length < 3) return null;
  // A launched spaceship makes its owner the target no matter the score.
  for (const c of seated) {
    const sp = spaceOf(c);
    if (sp && sp.launchedTurn != null && !sp.lost) return c.id;
  }
  if (game.turn < 90) return null;
  const counts = new Map<number, number>();
  for (const c of game.cities) counts.set(c.civId, (counts.get(c.civId) ?? 0) + 1);
  const cityCount = (id: number) => counts.get(id) ?? 0;
  // Civ-specific part of the Civ II score (citizens, wonders, future techs): the world-wide
  // lines (peace, pollution, barbarian setting) are the same for everyone and would only
  // skew the ratio below.
  const strength = new Map<number, number>();
  for (const c of seated) {
    const b = scoreBreakdown(c, game.cities, { pollutedTiles: 0, peaceTurns: 0, barbarians: 'restless' });
    strength.set(c.id, b.citizenPts + b.wonderPts + b.futurePts);
  }
  const st = (c: CivState) => strength.get(c.id) ?? 0;
  const ranked = [...seated].sort((a, b) => st(b) - st(a) || a.id - b.id);
  const top = ranked[0]!;
  const second = ranked[1]!;
  const others = seated.filter((c) => c.id !== top.id);
  const avgCities = others.reduce((s, c) => s + cityCount(c.id), 0) / Math.max(1, others.length);
  const topCities = cityCount(top.id);
  if (st(top) >= st(second) * 1.35 && topCities >= Math.max(4, avgCities * 1.3)) return top.id;
  if (topCities >= avgCities * 2 && topCities >= 8) return top.id;
  return null;
}

/** City id of a rival's spaceship launch site / space capital, if any. */
export function spaceTargetCity(game: Game, civId: number): number | null {
  const sp = spaceOf(game.civs[civId]);
  if (!sp || sp.lost) return null;
  if (sp.launchedTurn != null && sp.launchCityId != null) return sp.launchCityId;
  if ((sp.structure ?? 0) > 0) {
    const cap = game.cities.find((x) => x.civId === civId && x.buildings.includes('palace'));
    return cap?.id ?? null;
  }
  return null;
}


/** One labelled reason behind an AI's attitude (see attitudeBreakdown). */
export interface AttitudePart {
  /** Stable key for tests/UI styling: 'memory', 'temperament', 'borders', 'troops', … */
  key: string;
  label: string;
  value: number;
}

/**
 * Attitude components from the situation (not remembered): temperament, borders,
 * troops near our cities, common enemies, relative power, reputation, runaway
 * leaders, standing treaties. Zero-valued parts are omitted.
 */
export function structuralAttitudeParts(game: Game, aId: number, bId: number): AttitudePart[] {
  const a = game.civs[aId]!;
  const b = game.civs[bId]!;
  const pa = personalityOf(aId);
  const parts: AttitudePart[] = [];
  const add = (key: string, label: string, value: number) => {
    if (value) parts.push({ key, label, value });
  };
  add('temperament', pa.aggression > 0 ? 'Aggressive temperament' : 'Peaceful temperament', -pa.aggression * 5);
  const mine = game.cities.filter((c) => c.civId === aId);
  const theirs = game.cities.filter((c) => c.civId === bId);
  // Shared borders.
  let minD = Infinity;
  let pair: [string, string] | null = null;
  for (const x of mine)
    for (const y of theirs) {
      const d = cheb(game.map, x.x, x.y, y.x, y.y);
      if (d < minD) {
        minD = d;
        pair = [x.name, y.name];
      }
    }
  const borderW = 1 + Math.max(0, pa.expansion) * 0.5;
  // CROWDED-BORDERS-UNEXPLAINED (b176-8, Greeks −18): name the two cities that crowd each other.
  const where = pair ? ` (${pair[0]} ${minD} tiles from ${pair[1]})` : '';
  if (minD <= 5) add('borders', `Crowded borders${where}`, -12 * borderW);
  else if (minD <= 8) add('borders', `Close borders${where}`, -6 * borderW);
  // Military buildup near our cities.
  let near = 0;
  if (mine.length) {
    for (const u of game.units) {
      if (u.civId !== bId || u.embarkedOn !== null) continue;
      const t = UNIT_BY_ID.get(u.typeId);
      if (!t || t.attack < 2 || t.role === 'civilian') continue;
      // DIPLO-WORDING (b217): garrisons at home are not a buildup near their cities.
      if (theirs.some((c) => c.x === u.x && c.y === u.y)) continue;
      if (mine.some((c) => cheb(game.map, c.x, c.y, u.x, u.y) <= 3)) near++;
    }
  }
  add('troops', `Your troops within 3 tiles of their cities (${near})`, -Math.min(25, near * 4));
  // Common enemy.
  const common = a.atWar.some(
    (e) => e !== BARBARIAN_CIV_ID && e !== bId && b.atWar.includes(e) && game.civs[e]?.alive
  );
  if (common) add('common-enemy', 'Common enemy', 20);
  // Relative power.
  const pwA = civPower(game, aId);
  const pwB = civPower(game, bId);
  if (pwB > pwA * 2) {
    add('power', pa.aggression > 0 ? 'Resents your power' : 'Respects your power', pa.aggression > 0 ? -8 : 6);
  } else if (pwA > pwB * 2 && pa.aggression > 0) add('power', 'Contempt for your weakness', -8);
  // Reputation.
  add('reputation', `Your reputation (${reputationLabel(reputationOf(game, bId))})`, Math.round((reputationOf(game, bId) - 60) / 3));
  // Runaway leader.
  const run = ensureDiplo(game).runaway;
  if (run === bId) add('runaway', 'You lead the world', -20);
  if (run !== null && run !== aId && run !== bId) add('runaway', 'Shared worry about the leader', 5);
  // Standing relations.
  if (a.alliances.includes(bId)) add('treaty', 'Alliance', 15);
  else if (ensureDiplo(game).treaties[pairKey(aId, bId)] === 'peace') add('treaty', 'Peace treaty', 5);
  if (a.embassies.includes(bId)) add('embassy', 'They have an embassy with you (theirs, not ours)', 3); // ATTITUDE-EMBASSY-MISMATCH (b180-15): their embassy, not ours
  // Iron Lattice Tower (Eiffel Tower, WON-30): the world thinks better of its owner.
  if (game.hasWonder?.(bId, 'eiffel')) add('wonder', 'Admires your Iron Lattice Tower', 15);
  // DIP-22: a vendetta outlasts every other grievance.
  if (hasVendetta(game, aId, bId)) add('vendetta', 'Vendetta: they will not forget your treachery', -50);
  return parts;
}

/**
 * Attitude from the situation (not remembered): the sum of structuralAttitudeParts.
 */
export function structuralAttitude(game: Game, aId: number, bId: number): number {
  const cache = turnCache(game);
  const key = `${aId}>${bId}`;
  const hit = cache.structural.get(key);
  if (hit !== undefined) return hit;
  const s = Math.round(structuralAttitudeParts(game, aId, bId).reduce((t, p) => t + p.value, 0));
  cache.structural.set(key, s);
  return s;
}

/**
 * Why `aiId` feels the way it does about `otherId`: labelled components that add up
 * to effectiveAttitude (the first part is the remembered history — wars, treaties,
 * gifts, broken promises — which decays over time; a 'clamp' part appears if the
 * total hit the ±100 bounds). For the audience/diplomacy UI.
 */
export function attitudeBreakdown(
  game: Game,
  aiId: number,
  otherId: number
): { total: number; label: string; parts: AttitudePart[] } {
  const a = game.civs[aiId];
  if (!a) return { total: 0, label: attitudeLabel(0), parts: [] };
  const parts: AttitudePart[] = [];
  const mem = Math.round(ensureAttitude(a, otherId));
  if (mem) parts.push({ key: 'memory', label: mem > 0 ? 'Good memories of past dealings' : 'Bad memories of past dealings', value: mem });
  const st = structuralAttitudeParts(game, aiId, otherId).map((p) => ({ ...p, value: Math.round(p.value) }));
  parts.push(...st.filter((p) => p.value !== 0));
  const total = effectiveAttitude(game, aiId, otherId);
  const sum = parts.reduce((t, p) => t + p.value, 0);
  if (sum !== total) parts.push({ key: 'clamp', label: 'Rounding / limits', value: total - sum });
  return { total, label: attitudeLabel(total), parts };
}

/** What `a` thinks of `b` right now: remembered events + the situation. */
export function effectiveAttitude(game: Game, aId: number, bId: number): number {
  const a = game.civs[aId];
  if (!a) return 0;
  return Math.round(clampAttitude(ensureAttitude(a, bId) + structuralAttitude(game, aId, bId)));
}

/**
 * Per-turn diplomacy upkeep (all civs): remembered attitude decays toward 0,
 * reputation slowly recovers, and the runaway leader is recomputed.
 */
export function diplomacyTick(game: Game): void {
  const d = ensureDiplo(game);
  invalidateDiploCache(game);
  for (const civ of game.civs) {
    if (!civ.alive || civ.isBarbarian) continue;
    for (const k of Object.keys(civ.attitudes)) {
      const id = Number(k);
      const v = civ.attitudes[id]!;
      if (v === 0) continue;
      // ~3% per turn toward zero (half-life ≈ 23 turns).
      const nv = v * 0.97;
      civ.attitudes[id] = Math.abs(nv) < 0.5 ? 0 : Math.round(nv * 100) / 100;
    }
    // Reputation heals slowly and never back to Spotless — except with the Iron Lattice
    // Tower (Eiffel Tower), which forgives twice as fast and all the way (DIP-20).
    const eiffel = !!game.hasWonder?.(civ.id, 'eiffel');
    const cap = eiffel ? 100 : 75;
    if (game.turn % (eiffel ? 2 : 5) === 0 && (d.reputation[civ.id] ?? REPUTATION_START) < cap) {
      adjustReputation(game, civ.id, 1);
    }
  }
  d.runaway = computeRunaway(game);
  // Wars started outside declareWar (old saves, scenarios) start their clock now.
  for (const a of game.civs) {
    if (!a.alive || a.isBarbarian) continue;
    for (const b of a.atWar) {
      if (b === BARBARIAN_CIV_ID) continue;
      const k = pairKey(a.id, b);
      if (d.warSince[k] === undefined) d.warSince[k] = game.turn;
    }
  }
  // Drop stale treaties (dead civs or pairs now at war).
  for (const k of Object.keys(d.treaties)) {
    const [x, y] = k.split('-').map(Number);
    const a = game.civs[x!];
    const b = game.civs[y!];
    if (!a || !b || !a.alive || !b.alive || areAtWar(a, b)) delete d.treaties[k];
  }
  // Stale events (e.g. a war that ended meanwhile) are dropped.
  const list = pendingEvents(game);
  for (let i = list.length - 1; i >= 0; i--) {
    if (!eventStillValid(game, list[i]!)) list.splice(i, 1);
  }
}

// ---------------------------------------------------------------------------
// Techs
// ---------------------------------------------------------------------------

const TECH_BY_ID = new Map(TECHS.map((t) => [t.id, t]));
const MILITARY_TECHS = new Set(
  UNIT_TYPES.filter((u) => (u.role === 'military' || u.role === 'naval') && u.requires).map((u) => u.requires!)
);

export function techName(id: string): string {
  return TECH_BY_ID.get(id)?.name ?? id.replace(/_/g, ' ');
}

/**
 * DIPLO-TECH-NAME-LEAK (b176-11): an advance as the human player may name it. Their own
 * advances, and any held by a civ they have an embassy with, by name; others only by era
 * ("an unknown Classical advance"), as in the trade dropdowns.
 */
export function techSeenName(game: Game, holderIds: number[], id: string): string {
  const pid = game.config.playerCivId;
  const me = game.civs[pid];
  if (!me || me.techs.includes(id)) return techName(id);
  if (holderIds.some((h) => h === pid || me.embassies.includes(h))) return techName(id);
  const era = TECH_BY_ID.get(id)?.era ?? 'ancient';
  return `unknown ${era[0]!.toUpperCase()}${era.slice(1)} advance`;
}

/** techSeenName for a sentence without a possessive: "an unknown Classical advance". */
export function techSeenNameA(game: Game, holderIds: number[], id: string): string {
  const n = techSeenName(game, holderIds, id);
  return n.startsWith('unknown ') ? `an ${n}` : n;
}

export function techValue(id: string): number {
  return TECH_BY_ID.get(id)?.cost ?? 40;
}

/** Techs `from` knows that `to` lacks and could use (prerequisites known). */
export function tradeableTechs(from: CivState, to: CivState): string[] {
  const known = new Set(to.techs);
  const out: string[] = [];
  for (const id of from.techs) {
    if (known.has(id) || id === 'future_tech') continue;
    const def = TECH_BY_ID.get(id);
    if (!def) continue;
    if (!def.requires.every((r) => known.has(r))) continue;
    out.push(id);
  }
  return out.sort((a, b) => techValue(b) - techValue(a) || a.localeCompare(b));
}

function grantTechRaw(civ: CivState, id: string): void {
  if (civ.techs.includes(id)) return;
  civ.techs.push(id);
  // Beakers already spent carry into the next pick; with a research goal set, the
  // next step of the goal is picked at once (no reset to "nothing").
  if (civ.researching === id) {
    civ.researching = null;
    advanceResearchGoal(civ);
  }
}

/** Give a tech to a civ, keeping research state and the player's picker consistent. */
/**
 * DIP-15: `loser` surrenders to `winner`: a cease-fire, `gold` from its treasury and the
 * listed advances. Returns the log line.
 */
export function surrenderTo(game: Game, loser: CivState, winner: CivState, gold: number, techs: string[]): string {
  const paid = Math.max(0, Math.min(Math.floor(gold), Math.floor(loser.gold)));
  loser.gold -= paid;
  winner.gold += paid;
  const given = techs.filter((t) => loser.techs.includes(t) && !winner.techs.includes(t));
  for (const t of given) grantTech(game, winner, t, 'surrender', loser.id);
  const cf = makeCeasefire(loser, winner);
  const names = given.map((t) => TECHS.find((x) => x.id === t)?.name ?? t);
  return `The ${CIVS[loser.id]!.name} surrender to the ${CIVS[winner.id]!.name}${paid ? `, paying ${paid} gold` : ''}${names.length ? ` and handing over ${names.join(' and ')}` : ''}. ${cf}`;
}

/** Surrender terms a beaten civ offers: half its treasury and up to two advances. */
export function surrenderTerms(game: Game, loser: CivState, winner: CivState): { gold: number; techs: string[] } {
  const techs = loser.techs
    .filter((t) => !winner.techs.includes(t))
    .sort((a, b) => (TECHS.find((x) => x.id === b)?.cost ?? 0) - (TECHS.find((x) => x.id === a)?.cost ?? 0) || a.localeCompare(b))
    .slice(0, 2);
  return { gold: Math.floor(loser.gold / 2), techs };
}

export function grantTech(game: Game, civ: CivState, id: string, via: TechGainVia = 'traded', fromCivId?: number): void {
  // The Game's one tech-gain path: research kept unless this was it, the player told.
  if (typeof game.gainTech === 'function') {
    game.gainTech(civ, id, via, fromCivId);
    return;
  }
  grantTechRaw(civ, id);
}

// ---------------------------------------------------------------------------
// Negotiation
// ---------------------------------------------------------------------------

export type Proposal =
  | { kind: 'ceasefire' }
  | { kind: 'peace' }
  | { kind: 'alliance' }
  /** Proposer gives `give`, receives `take`. */
  | { kind: 'tech-swap'; give: string; take: string }
  /** Proposer pays gold for `take`. */
  | { kind: 'buy-tech'; take: string; gold: number }
  /** Proposer sells `give` for gold. */
  | { kind: 'sell-tech'; give: string; gold: number }
  /** Proposer demands gold from the target. */
  | { kind: 'tribute'; gold: number }
  | { kind: 'share-maps' }
  | { kind: 'embassy' }
  | { kind: 'gift-gold'; gold: number }
  | { kind: 'gift-tech'; give: string }
  /** Proposer demands the target pull its troops out of the proposer's lands (DIP-14). */
  | { kind: 'withdraw' };

export interface Verdict {
  accept: boolean;
  /** The leader's reply line. */
  reason: string;
  /**
   * The offer cannot happen as asked (a tech already known, gold we do not have): refused
   * without souring the mood or using up patience (BUY-CURRENT-RESEARCH-CRASH follow-up).
   */
  moot?: boolean;
}

function leaderOf(id: number): string {
  return activeGame?.civs[id] ? activeGame.leaderOf(id) : CIVS[id]?.leader ?? 'Unknown';
}

export function turnsAtWar(game: Game, a: number, b: number): number {
  const since = ensureDiplo(game).warSince[pairKey(a, b)];
  return since === undefined ? 0 : game.turn - since;
}

/** War-weariness / pressure: > 0 means the evaluator wants out of the war. */
export function warPressure(game: Game, evalId: number, otherId: number): number {
  const pe = civPower(game, evalId);
  const po = civPower(game, otherId);
  const p = personalityOf(evalId);
  let s = 0;
  s += (po / Math.max(1, pe) - 1) * 40; // losing → positive
  const since = turnsAtWar(game, evalId, otherId);
  s += Math.min(30, since - 12); // weariness
  // tune: a war that has stopped paying (no city taken for a long while) grows
  // stale, and a recent conquest keeps the winner going. Endless stalemates kept
  // AIs in war governments at a 30% science rate for 100+ turns.
  const d = ensureDiplo(game);
  const gain = d.lastGain?.[`${evalId}>${otherId}`];
  const warStart = game.turn - since;
  const lastProgress = gain !== undefined && gain >= warStart ? gain : warStart;
  const stale = game.turn - lastProgress;
  if (stale > 50) s += Math.min(35, stale - 50);
  if (gain !== undefined && game.turn - gain <= 12 && gain >= warStart) s -= 15;
  s -= p.aggression * 12;
  s -= p.militarism * 5;
  if (hasSenate(game.civs[evalId]!.government)) s += 20;
  const run = ensureDiplo(game).runaway;
  if (run === otherId) s -= 20; // keep pressure on the leader
  return s;
}

/** Fair asking price for a tech sold by `sellerId` to `buyerId`. */
export function techAskPrice(game: Game, sellerId: number, buyerId: number, techId: string): number {
  const att = effectiveAttitude(game, sellerId, buyerId);
  const mood = 1.6 - Math.max(-40, Math.min(60, att)) / 100; // 1.0 … 2.0
  const military = MILITARY_TECHS.has(techId) ? 1.25 : 1;
  const raw = techValue(techId) * mood * military;
  return Math.max(20, Math.round(raw / 10) * 10);
}

/** What `buyerId` would pay for `techId` from `sellerId` (bounded by its treasury). */
export function techBidPrice(game: Game, buyerId: number, sellerId: number, techId: string): number {
  const buyer = game.civs[buyerId]!;
  const att = effectiveAttitude(game, buyerId, sellerId);
  const mood = 0.6 + Math.max(-40, Math.min(60, att)) / 300;
  const raw = Math.min(techValue(techId) * mood, buyer.gold * 0.6);
  return raw < 5 ? 0 : Math.max(5, Math.floor(raw / 5) * 5);
}

/** Tribute the demander asks for (also the amount AIs demand from the player). */
export function tributeAmount(game: Game, demanderId: number, targetId: number): number {
  const t = game.civs[targetId]!;
  const base = 30 + game.turn / 4 + civPower(game, demanderId) / 4;
  const cap = t.gold * 0.5;
  return Math.max(0, Math.round(Math.min(base, cap) / 10) * 10);
}

function exploredCount(game: Game, civId: number): number {
  let n = 0;
  for (const row of game.map.tiles) for (const t of row) if (t.explored[civId]) n++;
  return n;
}

/**
 * DISTRUST-REASON (b214): a refusal on attitude says what sours it (their mood and its worst
 * causes), not "we do not trust you" while your word reads Excellent.
 */
function coldReason(game: Game, toId: number, fromId: number, name: string, tail = 'We will not bind ourselves to you.'): string {
  const b = attitudeBreakdown(game, toId, fromId);
  const why = b.parts
    .filter((p) => p.value < 0 && p.key !== 'clamp' && p.key !== 'reputation')
    .sort((x, y) => x.value - y.value)
    .slice(0, 2)
    .map((p) => p.label.charAt(0).toLowerCase() + p.label.slice(1))
    // b219: spoken by the refusing ruler, the troops are near *our* cities.
    .map((l) => l.replace('of their cities', 'of our cities'));
  return `Our mood toward you is ${b.label}, ${name}${why.length ? `: ${why.join(' and ')}` : ''}. ${tail}`;
}

/**
 * How the target (`toId`) responds to a proposal from `fromId`.
 * Weighs attitude, power ratio, personality and the proposer's reputation.
 */
export function evaluateProposal(game: Game, fromId: number, toId: number, p: Proposal): Verdict {
  const from = game.civs[fromId];
  const to = game.civs[toId];
  const name = leaderOf(fromId);
  if (!from || !to || !to.alive || to.isBarbarian) return { accept: false, reason: '…' };
  const att = effectiveAttitude(game, toId, fromId);
  const rep = reputationOf(game, fromId);
  const pers = personalityOf(toId);
  const pwTo = civPower(game, toId);
  const pwFrom = civPower(game, fromId);
  const ratio = pwFrom / Math.max(1, pwTo); // > 1: proposer is stronger
  const st = treatyState(game, to, fromId);
  const senate = hasSenate(to.government);

  switch (p.kind) {
    case 'ceasefire': {
      if (st !== 'war') return { accept: false, reason: 'We are not at war.' };
      if (senate && senateActs(game, to, 1000 + fromId)) return { accept: true, reason: `Our ${senateName(to.government)} insists we accept your cease-fire.` };
      if (turnsAtWar(game, toId, fromId) < 5)
        return { accept: false, reason: `The war has only just begun, ${name}. Our honour demands blood.` };
      const score = warPressure(game, toId, fromId) + att / 3 + (rep - 50) / 5;
      if (score >= 0) return { accept: true, reason: 'Very well. Let the guns fall silent — for now.' };
      if (ratio < 0.7) return { accept: false, reason: `Beg all you like, ${name}. Our armies will crush you.` };
      return { accept: false, reason: `We have not finished with you, ${name}.` };
    }
    case 'peace': {
      if (st === 'war') return { accept: false, reason: `First let the guns fall silent, ${name}: propose a cease-fire.` };
      if (st === 'peace' || st === 'alliance') return { accept: false, reason: 'We already have a treaty.' };
      if (rep < 30) return { accept: false, reason: `A treaty with you is worth nothing, ${name}. We do not trust you.` };
      const need = 5 + pers.aggression * 12 - (senate ? 15 : 0) - (st === 'ceasefire' ? 10 : 0);
      if (att + (rep - 60) / 3 >= need) return { accept: true, reason: `Peace between our peoples, ${name}. May it last.` };
      if (att < -20) return { accept: false, reason: coldReason(game, toId, fromId, name) };
      // PEACE-REFUSAL-NO-REASONS (b218): a milder refusal still names the mood and its causes.
      return { accept: false, reason: coldReason(game, toId, fromId, name, 'We are not ready for a lasting treaty.') };
    }
    case 'withdraw': {
      if (st === 'war') return { accept: false, reason: `We are at war, ${name}. Our armies go where they please.` };
      const troops = troopsInTerritory(game, toId, fromId).length;
      if (!troops) return { accept: false, reason: 'We have no troops in your lands.' };
      if (to.alliances.includes(fromId)) return { accept: true, reason: 'As you wish, friend. We will pull back.' };
      if (att + (rep - 60) / 4 >= -15 || ratio >= 1.25)
        return { accept: true, reason: `Very well, ${name}. Our troops will return home.` };
      return { accept: false, reason: `Our troops stay where they are, ${name}.` };
    }
    case 'alliance': {
      if (st === 'war' || st === 'ceasefire') return { accept: false, reason: 'Make peace with us first.' };
      if (st === 'alliance') return { accept: false, reason: 'We are already allies.' };
      if (rep < 50) return { accept: false, reason: `Your word is not worth much, ${name}. We do not trust you.` };
      if (to.alliances.length >= 2) return { accept: false, reason: 'We have allies enough.' };
      if (from.alliances.some((x) => to.atWar.includes(x)))
        return { accept: false, reason: 'You are allied with our enemies.' };
      const common = from.atWar.some((e) => e !== BARBARIAN_CIV_ID && to.atWar.includes(e));
      const run = ensureDiplo(game).runaway;
      const vsLeader = run !== null && run !== fromId && run !== toId;
      const need = 45 - (common ? 25 : 0) - (vsLeader ? 15 : 0) - (st === 'peace' ? 5 : 0) + pers.aggression * 5;
      if (att >= need)
        return { accept: true, reason: common ? 'Together we will crush our common foe!' : `An alliance it is, ${name}.` };
      return {
        accept: false,
        reason: att < 0 ? coldReason(game, toId, fromId, name) : `We see no need for an alliance, ${name}.`,
      };
    }
    case 'tech-swap': {
      if (st === 'war') return { accept: false, reason: `We do not trade with enemies, ${name}.` };
      if (!from.techs.includes(p.give) || !to.techs.includes(p.take) || to.techs.includes(p.give))
        return { accept: false, reason: 'That exchange makes no sense.', moot: true };
      if (att < -25) return { accept: false, reason: `We do not share our secrets with you, ${name}.` };
      const gain = techValue(p.give);
      let loss = techValue(p.take);
      if (MILITARY_TECHS.has(p.take) && (att < 10 || ratio > 1.2)) loss *= 1.35;
      if (ratio > 1.5) loss *= 1.15;
      const margin = 0.9 + (att < 20 ? 0.2 : 0) - (att > 50 ? 0.15 : 0) + pers.militarism * 0.05;
      if (gain >= loss * margin) return { accept: true, reason: 'A fair exchange. Agreed.' };
      return {
        accept: false,
        reason: `Your ${techSeenName(game, [fromId], p.give)} is not worth our ${techSeenName(game, [toId], p.take)}, ${name}.`,
      };
    }
    case 'buy-tech': {
      if (st === 'war') return { accept: false, reason: `We do not trade with enemies, ${name}.` };
      if (!to.techs.includes(p.take) || from.techs.includes(p.take)) return { accept: false, reason: 'That makes no sense.', moot: true };
      if (from.gold < p.gold) return { accept: false, reason: 'You cannot afford it.', moot: true };
      if (att < -25) return { accept: false, reason: `No amount of gold will buy our secrets, ${name}.` };
      const ask = techAskPrice(game, toId, fromId, p.take);
      if (p.gold >= ask) return { accept: true, reason: 'Gold speaks clearly. Agreed.' };
      return { accept: false, reason: `We want at least ${ask} gold for ${techSeenNameA(game, [toId], p.take)}.` };
    }
    case 'sell-tech': {
      if (st === 'war') return { accept: false, reason: `We do not trade with enemies, ${name}.` };
      if (!from.techs.includes(p.give) || to.techs.includes(p.give)) return { accept: false, reason: 'We have no use for that.', moot: true };
      if (to.gold < p.gold) return { accept: false, reason: 'Our treasury cannot bear it.', moot: true };
      const bid = techBidPrice(game, toId, fromId, p.give);
      if (bid > 0 && p.gold <= bid) return { accept: true, reason: 'Knowledge is worth the gold. Agreed.' };
      return { accept: false, reason: bid > 0 ? `We would pay at most ${bid} gold for ${techSeenNameA(game, [fromId], p.give)}.` : 'We cannot spare the gold.' };
    }
    case 'tribute': {
      if (st === 'war') return { accept: false, reason: 'We are at war — take it if you can!' };
      if (to.gold < p.gold || p.gold <= 0) return { accept: false, reason: 'Our coffers are empty.' };
      // Pay only when clearly outmatched; proud / martial leaders need a bigger stick.
      const fear =
        ratio - 1.8 + (pers.aggression < 0 ? 0.25 : 0) - pers.aggression * 0.15 - pers.militarism * 0.15 - (att < -30 ? 0.3 : 0) + (senate ? 0.1 : 0);
      if (fear >= 0) return { accept: true, reason: `Take your gold, ${name}, and leave us in peace.` };
      return { accept: false, reason: `You will get nothing from us, ${name}!` };
    }
    case 'share-maps': {
      if (st === 'war') return { accept: false, reason: 'Show our maps to an enemy? Never.' };
      if (att < 5) return { accept: false, reason: `We do not trust you with our charts, ${name}.` };
      const mine = exploredCount(game, toId);
      const theirs = exploredCount(game, fromId);
      if (theirs >= mine * 0.6 || att >= 35) return { accept: true, reason: 'Our cartographers will copy your charts. Agreed.' };
      return { accept: false, reason: 'Your maps show us little we do not already know.' };
    }
    case 'embassy': {
      if (st === 'war') return { accept: false, reason: 'Not while we are at war.' };
      if (from.embassies.includes(toId) && to.embassies.includes(fromId))
        return { accept: false, reason: 'We already exchange envoys.' };
      if (att < -20) return { accept: false, reason: `We do not want your spies in our capital, ${name}.` };
      return { accept: true, reason: 'Our envoys will be honoured guests.' };
    }
    case 'gift-gold':
    case 'gift-tech':
      return { accept: true, reason: `Your generosity is noted, ${name}.` };
  }
}

/** Apply an accepted proposal. Returns a log line. */
export function executeProposal(game: Game, fromId: number, toId: number, p: Proposal): string {
  const from = game.civs[fromId]!;
  const to = game.civs[toId]!;
  const d = ensureDiplo(game);
  const cf = CIVS[fromId]!;
  const ct = CIVS[toId]!;
  switch (p.kind) {
    case 'ceasefire':
      return makeCeasefire(from, to);
    case 'peace': {
      if (areAtWar(from, to)) return makePeace(from, to);
      from.ceasefires = from.ceasefires.filter((c) => c.id !== toId);
      to.ceasefires = to.ceasefires.filter((c) => c.id !== fromId);
      d.treaties[pairKey(fromId, toId)] = 'peace';
      d.stats.peace++;
      if (fromId === game.config.playerCivId || toId === game.config.playerCivId) game.addMilestone?.('peace', `Peace treaty between the ${cf.name} and the ${ct.name}`, [fromId, toId]);
      adjustAttitude(from, toId, 10);
      adjustAttitude(to, fromId, 10);
      return `The ${cf.name} and the ${ct.name} sign a peace treaty.`;
    }
    case 'alliance':
      return formAlliance(from, to);
    case 'tech-swap': {
      grantTech(game, to, p.give, 'traded', fromId);
      grantTech(game, from, p.take, 'traded', toId);
      adjustAttitude(from, toId, 6);
      adjustAttitude(to, fromId, 6);
      d.stats.techTrades++;
      return `The ${cf.name} trade ${techSeenNameA(game, [fromId, toId], p.give)} to the ${ct.name} for ${techSeenNameA(game, [fromId, toId], p.take)}.`;
    }
    case 'buy-tech': {
      from.gold -= p.gold;
      to.gold += p.gold;
      grantTech(game, from, p.take, 'bought', toId);
      adjustAttitude(to, fromId, 4);
      d.stats.techTrades++;
      return `The ${cf.name} buy ${techSeenNameA(game, [fromId, toId], p.take)} from the ${ct.name} for ${p.gold} gold.`;
    }
    case 'sell-tech': {
      to.gold -= p.gold;
      from.gold += p.gold;
      grantTech(game, to, p.give, 'bought', fromId);
      adjustAttitude(to, fromId, 4);
      d.stats.techTrades++;
      return `The ${cf.name} sell ${techSeenNameA(game, [fromId, toId], p.give)} to the ${ct.name} for ${p.gold} gold.`;
    }
    case 'tribute': {
      const gold = Math.min(to.gold, p.gold);
      to.gold -= gold;
      from.gold += gold;
      adjustAttitude(to, fromId, -12);
      adjustAttitude(from, toId, 8);
      d.stats.tributePaid++;
      return `The ${ct.name} pay ${gold} gold in tribute to the ${cf.name}.`;
    }
    case 'share-maps': {
      for (const row of game.map.tiles) {
        for (const t of row) {
          if (t.explored[fromId]) t.explored[toId] = true;
          else if (t.explored[toId]) t.explored[fromId] = true;
        }
      }
      adjustAttitude(from, toId, 3);
      adjustAttitude(to, fromId, 3);
      return `The ${cf.name} and the ${ct.name} exchange world maps.`;
    }
    case 'embassy': {
      if (!from.embassies.includes(toId)) from.embassies.push(toId);
      if (!to.embassies.includes(fromId)) to.embassies.push(fromId);
      // A real exchange outlives any wonder-granted embassy.
      from.wonderEmbassies = (from.wonderEmbassies ?? []).filter((id) => id !== toId);
      to.wonderEmbassies = (to.wonderEmbassies ?? []).filter((id) => id !== fromId);
      adjustAttitude(from, toId, 4);
      adjustAttitude(to, fromId, 4);
      return `The ${cf.name} and the ${ct.name} exchange embassies.`;
    }
    case 'gift-gold':
      return giftGold(from, to, p.gold);
    case 'gift-tech': {
      grantTech(game, to, p.give, 'gift', fromId);
      adjustAttitude(to, fromId, Math.min(20, Math.round(techValue(p.give) / 8)));
      return `The ${cf.name} share ${techSeenNameA(game, [fromId, toId], p.give)} with the ${ct.name}.`;
    }
    case 'withdraw': {
      const n = withdrawTroops(game, toId, fromId);
      adjustAttitude(to, fromId, -4);
      return `The ${ct.name} withdraw ${n} unit${n === 1 ? '' : 's'} from the lands of the ${cf.name}.`;
    }
  }
}

/** Military land units of `civId` in `hostId`'s lands (within 2 tiles of its cities). */
export function troopsInTerritory(game: Game, civId: number, hostId: number): Unit[] {
  const hostCities = game.cities.filter((c) => c.civId === hostId);
  if (!hostCities.length) return [];
  return game.units.filter((u) => {
    if (u.civId !== civId || u.embarkedOn !== null) return false;
    const t = UNIT_BY_ID.get(u.typeId);
    if (!t || t.domain !== 'land' || t.attack <= 0 || (t.role !== 'military' && t.role !== 'spy')) return false;
    if (game.cities.some((c) => c.civId === civId && c.x === u.x && c.y === u.y)) return false;
    return hostCities.some((c) => cheb(game.map, c.x, c.y, u.x, u.y) <= 2);
  });
}

/**
 * DIP-14: `civId` pulls its troops out of `hostId`'s lands — each unit returns to its
 * nearest own city (Civ II teleports them home). Returns how many moved.
 */
export function withdrawTroops(game: Game, civId: number, hostId: number): number {
  const own = game.cities.filter((c) => c.civId === civId);
  if (!own.length) return 0;
  let n = 0;
  for (const u of troopsInTerritory(game, civId, hostId)) {
    const home = [...own].sort((a, b) => cheb(game.map, a.x, a.y, u.x, u.y) - cheb(game.map, b.x, b.y, u.x, u.y) || a.id - b.id)[0]!;
    // GOTO-SILENT-DROP: the player's Goto ends here — named in the log.
    game.noteGotoDropped(u, `stopped: withdrawn to ${home.name}`);
    u.x = home.x;
    u.y = home.y;
    u.movesLeft = 0;
    u.orders = 'none';
    u.gotoPath = null;
    u.fortified = false;
    n++;
  }
  if (n) game.refreshVision(civId);
  return n;
}

/** Proposals an AI hears from the human in one window (DIP-05; refused or accepted). */
export const PATIENCE_LIMIT = 3;
/** Turns the AI refuses further talks once its patience is exhausted. */
export const PATIENCE_WINDOW = 5;

/** The AI's patience with the human is exhausted (it will not hear more proposals). */
export function patienceExhausted(game: Game, aiId: number): boolean {
  const pt = ensureDiplo(game).patience?.[aiId];
  if (!pt) return false;
  if (game.turn - pt.since >= PATIENCE_WINDOW) return false;
  return pt.refused >= PATIENCE_LIMIT;
}

/**
 * b180-11 PATIENCE-CARRIES-OVER: as in Civ II, a leader's patience is spent by envoys sent in
 * one turn and is whole again on the next; only an exhausted leader (all of it spent in one
 * turn) holds the grudge for PATIENCE_WINDOW turns. A partly spent window from an earlier turn
 * no longer counts.
 */
function patienceSpent(game: Game, pt: { refused: number; since: number } | undefined): pt is { refused: number; since: number } {
  if (!pt) return false;
  if (game.turn - pt.since >= PATIENCE_WINDOW) return false;
  return pt.since === game.turn || pt.refused >= PATIENCE_LIMIT;
}

/** Proposals the human may still make to `aiId` before it loses patience. */
export function patienceLeft(game: Game, aiId: number): number {
  const pt = ensureDiplo(game).patience?.[aiId];
  if (!patienceSpent(game, pt)) return PATIENCE_LIMIT;
  return Math.max(0, PATIENCE_LIMIT - pt.refused);
}

function notePatience(game: Game, aiId: number): void {
  const d = ensureDiplo(game);
  if (!d.patience) d.patience = {};
  const pt = d.patience[aiId];
  if (!patienceSpent(game, pt)) d.patience[aiId] = { refused: 1, since: game.turn };
  else pt.refused += 1;
}

/** Propose a deal; applies it when accepted. */
export function proposeDeal(
  game: Game,
  fromId: number,
  toId: number,
  p: Proposal
): { accepted: boolean; reason: string; message: string } {
  ensureDiplo(game);
  const human = fromId === game.config.playerCivId && toId !== fromId;
  const gift = p.kind === 'gift-gold' || p.kind === 'gift-tech';
  if (human && !gift && patienceExhausted(game, toId)) {
    return {
      accepted: false,
      reason: `Our patience is exhausted, ${leaderOf(fromId)}. Do not trouble us again for a while.`,
      message: '',
    };
  }
  const v = evaluateProposal(game, fromId, toId, p);
  if (!v.accept) {
    // Insulting demands sour the mood; an offer that cannot happen (moot) is just declined.
    if (!v.moot) {
      adjustAttitude(game.civs[toId]!, fromId, p.kind === 'tribute' ? -8 : -1);
      if (human && !gift) notePatience(game, toId);
    }
    return { accepted: false, reason: v.reason, message: '' };
  }
  // BUY-CURRENT-RESEARCH-CRASH: once accepted, the deal stands. A fault in a side effect
  // (announcements, prompts) must not escape half-way and leave the Audience offering it again.
  let message = '';
  try {
    message = executeProposal(game, fromId, toId, p);
  } catch (err) {
    console.error('executeProposal failed after the deal was accepted', err);
  }
  // DIPLO-ALLIANCE-UNDER-PEACE: Civ II's patience counts every envoy, not just refusals —
  // the Audience's "N of 3 proposals" drops when a treaty is signed too.
  if (human && !gift) notePatience(game, toId);
  invalidateDiploCache(game);
  return { accepted: true, reason: v.reason, message };
}

// ---------------------------------------------------------------------------
// AI → human contact events
// ---------------------------------------------------------------------------

export const CONTACT_COOLDOWN = 8;

export function canContactPlayer(game: Game, aiId: number): boolean {
  const d = ensureDiplo(game);
  const last = d.lastContact[aiId];
  if (last !== undefined && game.turn - last < CONTACT_COOLDOWN) return false;
  if (pendingEvents(game).some((e) => e.from === aiId)) return false;
  return true;
}

export function queueDiploEvent(game: Game, ev: Omit<DiploEvent, 'id' | 'turn'>): DiploEvent {
  const d = ensureDiplo(game);
  const full: DiploEvent = { ...ev, id: d.nextEventId++, turn: game.turn };
  pendingEvents(game).push(full);
  d.lastContact[ev.from] = game.turn;
  d.stats.contacts++;
  return full;
}

export function eventChoices(ev: DiploEvent): { accept: string; decline: string | null } {
  switch (ev.kind) {
    case 'demand-tribute':
      return { accept: `Pay ${ev.gold ?? 0} gold`, decline: 'Refuse' };
    case 'declare-war':
      return { accept: 'So be it', decline: null };
    case 'senate-ceasefire':
      return { accept: 'Very well', decline: null };
    case 'demand-withdraw':
      return { accept: 'Withdraw our troops', decline: 'Refuse' };
    case 'request-war':
      return { accept: `Declare war on the ${CIVS[ev.enemyId ?? -1]?.name ?? 'enemy'}`, decline: 'Refuse' };
    case 'offer-surrender':
      return { accept: 'Accept their surrender', decline: 'Fight on' };
    default:
      return { accept: 'Accept', decline: 'Decline' };
  }
}

export function eventTitle(ev: DiploEvent): string {
  switch (ev.kind) {
    case 'offer-ceasefire':
      return 'Cease-fire offer';
    case 'offer-peace':
      return 'Peace proposal';
    case 'demand-tribute':
      return 'Tribute demanded';
    case 'propose-tech-swap':
      return 'Exchange of knowledge';
    case 'propose-alliance':
      return 'Alliance proposal';
    case 'declare-war':
      return 'Declaration of war';
    case 'senate-ceasefire':
      return 'The Senate intervenes';
    case 'demand-withdraw':
      return 'Withdraw your troops';
    case 'request-war':
      return 'A call to arms';
    case 'offer-surrender':
      return 'Terms of surrender';
  }
}

/** Is the event still meaningful (state may have changed since it was queued)? */
export function eventStillValid(game: Game, ev: DiploEvent): boolean {
  const ai = game.civs[ev.from];
  const me = game.civs[game.config.playerCivId];
  if (!ai || !me || !ai.alive || !me.alive) return false;
  const st = treatyState(game, me, ev.from);
  switch (ev.kind) {
    case 'offer-ceasefire':
      return st === 'war';
    case 'offer-peace':
      return st === 'ceasefire' || st === 'none';
    case 'demand-tribute':
      return st !== 'war';
    case 'propose-tech-swap':
      return (
        st !== 'war' &&
        !!ev.giveTech &&
        !!ev.takeTech &&
        ai.techs.includes(ev.giveTech) &&
        !me.techs.includes(ev.giveTech) &&
        me.techs.includes(ev.takeTech) &&
        !ai.techs.includes(ev.takeTech)
      );
    case 'propose-alliance':
      return st === 'peace' || st === 'none';
    case 'demand-withdraw':
      return (st === 'peace' || st === 'ceasefire') && troopsInTerritory(game, me.id, ev.from).length > 0;
    case 'request-war': {
      const foe = ev.enemyId !== undefined ? game.civs[ev.enemyId] : undefined;
      return !!foe && foe.alive && st !== 'war' && areAtWar(ai, foe) && !areAtWar(me, foe) && !me.alliances.includes(foe.id);
    }
    case 'offer-surrender':
      return st === 'war';
    default:
      return true;
  }
}

/** The human answers an AI contact. Returns the outcome line (also logged). */
export function resolveDiploEvent(game: Game, ev: DiploEvent, accept: boolean): string {
  const list = pendingEvents(game);
  const idx = list.findIndex((e) => e.id === ev.id);
  if (idx >= 0) list.splice(idx, 1);
  if (ev.kind === 'declare-war' || ev.kind === 'senate-ceasefire') return '';
  const pid = game.config.playerCivId;
  const me = game.civs[pid]!;
  const ai = game.civs[ev.from]!;
  const d = ensureDiplo(game);
  const leader = leaderOf(ev.from);
  if (!eventStillValid(game, ev)) return `${leader}'s envoy has already left.`;
  let msg = '';
  switch (ev.kind) {
    case 'offer-ceasefire':
      if (accept) {
        msg = makeCeasefire(ai, me);
        game.notifyDiplomacyAudio('peace');
      } else {
        adjustAttitude(ai, pid, -5);
        msg = `You reject ${leader}'s offer of a cease-fire.`;
      }
      break;
    case 'offer-peace':
      if (accept) msg = executeProposal(game, ev.from, pid, { kind: 'peace' });
      else {
        adjustAttitude(ai, pid, -5);
        msg = `You reject ${leader}'s peace proposal.`;
      }
      break;
    case 'demand-tribute': {
      const gold = ev.gold ?? 0;
      if (accept && me.gold >= gold) {
        msg = executeProposal(game, ev.from, pid, { kind: 'tribute', gold });
        adjustAttitude(ai, pid, 12);
      } else {
        d.stats.tributeRefused++;
        adjustAttitude(ai, pid, -20);
        const pWar = tributeRefusalWarChance(game, ev.from);
        if (game.rng.chance(pWar)) {
          // TRIBUTE-REFUSE-NO-WARNING: say so when the war tears up a standing cease-fire.
          const broke = hasCeasefire(ai, pid) ? `The ${CIVS[ev.from]!.name} broke the cease-fire. ` : '';
          recordWarDeclaration(game, ev.from, pid, false);
          msg = `${broke}${leader}: "Then we will take it by force!" ${declareWar(ai, me)}`;
          game.notifyDiplomacyAudio('war');
        } else {
          msg = `${leader}: "You will regret this insolence."`;
        }
      }
      break;
    }
    case 'propose-tech-swap':
      if (accept) {
        msg = executeProposal(game, ev.from, pid, { kind: 'tech-swap', give: ev.giveTech!, take: ev.takeTech! });
      } else {
        adjustAttitude(ai, pid, -3);
        msg = `You decline ${leader}'s exchange.`;
      }
      break;
    case 'propose-alliance':
      if (accept) msg = formAlliance(ai, me);
      else {
        adjustAttitude(ai, pid, -6);
        msg = `You decline an alliance with the ${CIVS[ev.from]!.name}.`;
      }
      break;
    case 'demand-withdraw':
      if (accept) {
        const n = withdrawTroops(game, pid, ev.from);
        adjustAttitude(ai, pid, 6);
        msg = `Our troops (${n}) withdraw from the lands of the ${CIVS[ev.from]!.name}.`;
      } else {
        // Civ II: refusing breaks the treaty (back to no treaty; they may now attack freely).
        const st = treatyState(game, me, ev.from);
        if (st === 'peace') delete d.treaties[pairKey(pid, ev.from)];
        me.ceasefires = me.ceasefires.filter((c) => c.id !== ev.from);
        ai.ceasefires = ai.ceasefires.filter((c) => c.id !== pid);
        adjustAttitude(ai, pid, -20);
        msg = `${leader}: "Then our treaty is void." The ${CIVS[ev.from]!.name} cancel their treaty with us.`;
      }
      break;
    case 'request-war': {
      const foe = game.civs[ev.enemyId!]!;
      if (accept && senateBlocksWar(game, me, foe.id)) {
        adjustAttitude(ai, pid, -3);
        msg = `Our ${senateName(me.government)} forbids a war on the ${CIVS[foe.id]!.name}.`;
      } else if (accept) {
        recordWarDeclaration(game, pid, foe.id, false);
        msg = `${declareWar(me, foe)} ${leader} is grateful.`;
        adjustAttitude(ai, pid, 15);
        game.notifyDiplomacyAudio('war');
      } else {
        adjustAttitude(ai, pid, -8);
        msg = `You refuse to join the ${CIVS[ev.from]!.name} against the ${CIVS[foe.id]!.name}.`;
      }
      break;
    }
    case 'offer-surrender':
      if (accept) {
        msg = surrenderTo(game, ai, me, ev.gold ?? 0, ev.techs ?? []);
        game.notifyDiplomacyAudio('peace');
      } else {
        adjustAttitude(ai, pid, -5);
        msg = `You reject the ${CIVS[ev.from]!.name} surrender. The war goes on.`;
      }
      break;
  }
  invalidateDiploCache(game);
  // PEACE-NOT-LOGGED: both civs tagged, so the turn report keeps the player's answer.
  if (msg) game.log(msg, 'diplomacy', undefined, [ev.from, pid]);
  return msg;
}

/** Headless / autoplay: the player seat answers like an AI would. */
export function aiAnswerEvent(game: Game, ev: DiploEvent): boolean {
  const pid = game.config.playerCivId;
  switch (ev.kind) {
    case 'offer-ceasefire':
      return evaluateProposal(game, ev.from, pid, { kind: 'ceasefire' }).accept;
    case 'offer-peace':
      return evaluateProposal(game, ev.from, pid, { kind: 'peace' }).accept;
    case 'demand-tribute':
      return evaluateProposal(game, ev.from, pid, { kind: 'tribute', gold: ev.gold ?? 0 }).accept;
    case 'request-war': {
      const me = game.civs[pid]!;
      const foe = ev.enemyId;
      if (foe === undefined || senateBlocksWar(game, me, foe)) return false;
      const st = treatyState(game, me, foe);
      return (st === 'none' || st === 'ceasefire') && effectiveAttitude(game, pid, foe) < -20 && civPower(game, pid) >= civPower(game, foe) * 1.2;
    }
    case 'offer-surrender':
      return true;
    case 'propose-tech-swap':
      return evaluateProposal(game, ev.from, pid, { kind: 'tech-swap', give: ev.giveTech!, take: ev.takeTech! }).accept;
    case 'propose-alliance':
      return evaluateProposal(game, ev.from, pid, { kind: 'alliance' }).accept;
    case 'demand-withdraw':
      return evaluateProposal(game, ev.from, pid, { kind: 'withdraw' }).accept;
    default:
      return true;
  }
}

// ---------------------------------------------------------------------------
// Single-call AI decision (kept for callers/tests)
// ---------------------------------------------------------------------------

export function aiDiploDecision(
  game: Game,
  ai: CivState,
  other: CivState,
  opts: {
    aggression?: number;
    /** When true, never unilaterally end war — human must accept peace/cease-fire. */
    otherIsHuman?: boolean;
    /** Random source in [0,1); defaults to game.rng. */
    rand?: () => number;
  } = {}
): DiploAction | null {
  const rand = opts.rand ?? (() => game.rng.next());
  if (!ai.met.includes(other.id) || other.isBarbarian || ai.isBarbarian) return null;
  const aggression = (opts.aggression ?? 0.7) * (1 + personalityOf(ai.id).aggression * 0.5);
  const att = effectiveAttitude(game, ai.id, other.id);
  const aiPower = civPower(game, ai.id);
  const otherPower = civPower(game, other.id);
  if (!areAtWar(ai, other)) {
    if (!senateBlocksWar(game, ai, other.id) && aiPower > otherPower * 1.4 && att < 10 && rand() < aggression * 0.12) {
      return 'war';
    }
    if (att > 40 && !areAllied(ai, other) && rand() < 0.08) return 'alliance';
    return null;
  }
  // DIPLO-AI-AUTO-PEACE: war with the human persists until they accept peace/cease-fire
  if (opts.otherIsHuman) return null;
  if (warPressure(game, ai.id, other.id) > 0 && rand() < 0.22) return rand() < 0.5 ? 'peace' : 'ceasefire';
  return null;
}
