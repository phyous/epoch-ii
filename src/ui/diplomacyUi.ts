/**
 * Diplomacy audience (player → AI proposals) and AI contact modal (AI → player events
 * drained from game.pendingDiplomacy).
 *
 * The audience is a *scene* (DIRECTION §10, task 22): the leader's portrait in a brass arch
 * between drapes in the civ's colour, a name plaque, the leader's words on a parchment card,
 * and a parchment "Audience" window with the relationship facts, an attitude meter with its
 * reasons, tabbed proposals with acceptance odds, and a war / leave / primary footer.
 * Phone: portrait header, speech, then the terms as a sheet with a sticky dock.
 */
import './diplomacy.css';
import type { Game } from '../game/game';
import { govPromptName } from '../game/game';
import { CIVS, BARBARIAN_CIV_ID, TECHS } from '../game/types';
import { rulerTitle, governmentLabel } from '../game/government';
import { meetingGreeting } from '../game/aiDiplo';
import { formatYear } from '../game/year';
import { glyph } from './glyphs';
import {
  attitudeLabel,
  civPower,
  effectiveAttitude,
  ensureDiplo,
  evaluateProposal,
  eventChoices,
  eventTitle,
  hasSenate,
  pendingEvents,
  personalityOf,
  queueDiploEvent,
  reputationLabel,
  reputationOf,
  resolveDiploEvent,
  senateActs,
  senateBlocksWar,
  techAskPrice,
  techBidPrice,
  techName,
  techSeenNameA,
  techValue,
  tradeableTechs,
  traitLabels,
  troopsInTerritory,
  turnsAtWar,
  warPressure,
  patienceLeft,
  patienceExhausted,
  PATIENCE_LIMIT,
  treatyLabel,
  treatyState,
  ceasefireLeftText,
  tributeAmount,
  tributeRefusalWarChance,
  hasCeasefire,
  type DiploEvent,
  type DiploEventKind,
  type Proposal,
} from '../game/diplomacy';

export interface DiploUiHost {
  game: Game | null;
  root: HTMLElement;
  screen: string;
  modalTitlebar(title: string, meta?: string, testId?: string): string;
  bindLeaderPortrait(portrait: HTMLElement, civId: number, leader: string): void;
  hideOverlay(): void;
  showToast(message: string): void;
  updateHUD(): void;
  showDiplo(): void;
  confirmDiploWar(tid: number, name: string): void;
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function overlayOf(host: DiploUiHost): HTMLElement | null {
  return host.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
}

/** Labelled reasons behind an AI's attitude (engine `attitudeBreakdown`), when available. */
export function attitudeParts(g: Game, civId: number): { label: string; value: number }[] {
  const fn = (g as unknown as { attitudeBreakdown?: (a: number, b?: number) => { parts?: { label: string; value: number }[] } }).attitudeBreakdown;
  if (typeof fn !== 'function') return [];
  try {
    const parts = fn.call(g, civId)?.parts ?? [];
    // The engine's 'clamp' part (rounding / the ±100 bounds) is bookkeeping, not a reason.
    return parts
      .filter((p) => p && p.value && (p as { key?: string }).key !== 'clamp')
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  } catch {
    return [];
  }
}

/** Signed value with a real minus sign ("+5", "−12"). */
function signed(n: number): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;
}

/**
 * Attitude bands (engine `attitudeLabel` thresholds) laid out as five equal segments of the
 * meter, so the marker sits inside the segment its label names.
 */
const ATT_BANDS: { label: string; lo: number; hi: number }[] = [
  { label: 'Furious', lo: -100, hi: -40 },
  { label: 'Icy', lo: -40, hi: -10 },
  { label: 'Neutral', lo: -10, hi: 20 },
  { label: 'Cordial', lo: 20, hi: 50 },
  { label: 'Enthusiastic', lo: 50, hi: 100 },
];

/** 0..100: where `att` sits on the five-band meter. */
export function attitudeMeterPos(att: number): number {
  const a = Math.max(-100, Math.min(100, att));
  const i = Math.max(0, ATT_BANDS.findIndex((b) => a < b.hi || b.hi === 100));
  const b = ATT_BANDS[i]!;
  const f = (a - b.lo) / (b.hi - b.lo);
  return Math.round((i + Math.max(0, Math.min(1, f))) * 20 * 10) / 10;
}

/** Attitude ring / tone key: war (furious), cold (icy), neutral, warm (cordial), glad (enthusiastic). */
export function attitudeTone(att: number): 'war' | 'cold' | 'neutral' | 'warm' | 'glad' {
  if (att >= 50) return 'glad';
  if (att >= 20) return 'warm';
  if (att >= -10) return 'neutral';
  if (att >= -40) return 'cold';
  return 'war';
}

export function portraitHtml(civId: number, cls: string, testId: string, leader = CIVS[civId]?.leader ?? 'Leader'): string {
  const c = CIVS[civId]!;
  return `<div class="diplo-bust ${cls}" data-testid="${testId}" data-civ="${civId}" style="--civ-color:${c.color}; --civ-dark:${c.colorDark}">
      <div class="civ-portrait-inner" role="img" aria-label="Portrait of ${esc(leader)}">
        <img class="civ-portrait-img" alt="" decoding="async" />
        <span class="leader-hair" aria-hidden="true"></span>
      </div>
    </div>`;
}

function bindPortraits(host: DiploUiHost, scope: HTMLElement): void {
  scope.querySelectorAll('.diplo-bust').forEach((el) => {
    const bust = el as HTMLElement;
    const civId = Number(bust.dataset.civ);
    host.bindLeaderPortrait(bust, civId, host.game?.civs[civId] ? host.game.leaderOf(civId) : CIVS[civId]?.leader ?? 'Leader');
  });
}

function greeting(game: Game, civId: number): string {
  return meetingGreeting(game, civId);
}

/**
 * DIP-23: up to six of the leader's most advanced discoveries (Civ II shows advance
 * icons). Needs an embassy, like the treasury.
 */
function advancesHtml(game: Game, civId: number, embassy: boolean): string {
  if (!embassy) return '';
  const ai = game.civs[civId]!;
  const top = [...ai.techs]
    .map((id) => TECHS.find((t) => t.id === id))
    .filter((t): t is (typeof TECHS)[number] => !!t)
    .sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name))
    .slice(0, 6);
  if (!top.length) return '';
  return `<div class="au-advances" data-testid="dm-advances" aria-label="Their leading advances">
      <span class="au-eyebrow">Their leading advances</span>
      <div class="au-advances__list">${top
        .map((t) => `<span class="au-adv" title="${esc(t.name)}"><img class="pix-icon" src="./assets/city-ui/science.png" alt="" width="16" height="16" />${esc(t.name)}</span>`)
        .join('')}</div>
    </div>`;
}

function powerWord(game: Game, civId: number): string {
  const pid = game.config.playerCivId;
  const ratio = civPower(game, civId) / Math.max(1, civPower(game, pid));
  if (ratio >= 2) return 'Far stronger than us';
  if (ratio >= 1.25) return 'Stronger than us';
  if (ratio > 0.8) return 'About our equal';
  if (ratio > 0.5) return 'Weaker than us';
  return 'Far weaker than us';
}

// ---------------------------------------------------------------------------
// Acceptance odds
// ---------------------------------------------------------------------------

export type OddsBand = 'Certain' | 'Likely' | 'Possible' | 'Unlikely';
export interface Odds {
  pct: number;
  band: OddsBand;
}

function explored(game: Game, civId: number): number {
  let n = 0;
  for (const row of game.map.tiles) for (const t of row) if (t.explored[civId]) n++;
  return n;
}

/**
 * How comfortably the AI clears (> 0) or misses (< 0) its bar for `p`, in rough "steps"
 * of the evaluator's own units. Mirrors the terms `evaluateProposal` weighs; null when the
 * answer is a flat rule (senate insists, too soon, not trusted, fixed price…).
 */
function proposalMargin(g: Game, civId: number, p: Proposal): number | null {
  const pid = g.config.playerCivId;
  const me = g.civs[pid]!;
  const ai = g.civs[civId]!;
  const att = effectiveAttitude(g, civId, pid);
  const rep = reputationOf(g, pid);
  const pers = personalityOf(civId);
  const ratio = civPower(g, pid) / Math.max(1, civPower(g, civId));
  const st = treatyState(g, ai, pid);
  const senate = hasSenate(ai.government);
  switch (p.kind) {
    case 'ceasefire': {
      if (senate && senateActs(g, ai, 1000 + pid)) return null;
      if (turnsAtWar(g, civId, pid) < 5) return null;
      return (warPressure(g, civId, pid) + att / 3 + (rep - 50) / 5) / 15;
    }
    case 'peace': {
      if (rep < 30) return null;
      const need = 5 + pers.aggression * 12 - (senate ? 15 : 0) - (st === 'ceasefire' ? 10 : 0);
      return (att + (rep - 60) / 3 - need) / 12;
    }
    case 'alliance': {
      if (rep < 50 || ai.alliances.length >= 2) return null;
      const common = me.atWar.some((e) => e !== BARBARIAN_CIV_ID && ai.atWar.includes(e));
      const run = ensureDiplo(g).runaway;
      const vsLeader = run !== null && run !== pid && run !== civId;
      const need = 45 - (common ? 25 : 0) - (vsLeader ? 15 : 0) - (st === 'peace' ? 5 : 0) + pers.aggression * 5;
      return (att - need) / 12;
    }
    case 'withdraw': {
      if (ai.alliances.includes(pid)) return null;
      return Math.max((att + (rep - 60) / 4 + 15) / 10, (ratio - 1.25) / 0.25);
    }
    case 'tech-swap': {
      if (att < -25) return null;
      const gain = techValue(p.give);
      const loss = techValue(p.take) * (ratio > 1.5 ? 1.15 : 1);
      const margin = 0.9 + (att < 20 ? 0.2 : 0) - (att > 50 ? 0.15 : 0) + pers.militarism * 0.05;
      return (gain / Math.max(1, loss * margin) - 1) / 0.2;
    }
    case 'tribute': {
      const fear =
        ratio - 1.8 + (pers.aggression < 0 ? 0.25 : 0) - pers.aggression * 0.15 - pers.militarism * 0.15 - (att < -30 ? 0.3 : 0) + (senate ? 0.1 : 0);
      return fear / 0.35;
    }
    case 'share-maps': {
      if (att < 5) return null;
      const mine = explored(g, civId);
      const theirs = explored(g, pid);
      return Math.max((theirs / Math.max(1, mine * 0.6) - 1) / 0.3, (att - 35) / 10);
    }
    default:
      return null;
  }
}

/**
 * Acceptance odds for a proposal, derived from the AI's own decision (`evaluateProposal`)
 * without changing it: the engine's verdict sets the side of 50% (accepted ⇔ ≥ 55%), and the
 * margin by which the leader clears or misses its bar sets how far from even the odds sit.
 * Patience spent: they refuse everything but gifts.
 */
export function acceptanceOdds(g: Game, civId: number, p: Proposal): Odds {
  if (p.kind === 'gift-gold' || p.kind === 'gift-tech') return { pct: 100, band: 'Certain' };
  const pid = g.config.playerCivId;
  let pct: number;
  if (patienceExhausted(g, civId)) pct = 2;
  else {
    const v = evaluateProposal(g, pid, civId, p);
    const raw = proposalMargin(g, civId, p);
    if (raw === null || !Number.isFinite(raw)) pct = v.accept ? 95 : 4;
    else {
      const m = v.accept ? Math.max(0, raw) : Math.min(0, raw);
      pct = v.accept ? 55 + 40 * (1 - Math.exp(-m * 1.4)) : 45 * Math.exp(m * 1.4);
      pct = Math.round(Math.max(3, Math.min(95, pct)));
    }
  }
  const band: OddsBand = pct >= 65 ? 'Likely' : pct >= 35 ? 'Possible' : 'Unlikely';
  return { pct, band };
}

function oddsHtml(o: Odds): string {
  const tone = o.band === 'Certain' || o.band === 'Likely' ? 'go' : o.band === 'Possible' ? 'mid' : 'war';
  return `<span class="au-odds__band">${o.band}</span><b class="au-odds__pct au-odds--${tone}">${o.pct}%</b>`;
}

/** One line on what declaring war on `tid` costs (for the war confirmation). */
export function warConsequence(g: Game, tid: number): string {
  const me = g.civs[g.config.playerCivId]!;
  const name = CIVS[tid]?.name ?? 'them';
  if (senateBlocksWar(g, me, tid)) return 'Our Senate will refuse to break the treaty.';
  switch (treatyState(g, me, tid)) {
    case 'alliance':
      return `This betrays our alliance. Our word will be worth far less, and the ${name} will swear a vendetta.`;
    case 'peace':
      return `This breaks our peace treaty. Our word will suffer, and the ${name} will swear a vendetta.`;
    case 'ceasefire':
      return 'This breaks the cease-fire. Every leader will think less of our word.';
    case 'war':
      return `We are already at war with the ${name}.`;
    default:
      return 'No treaty stands between us, so our word is not broken.';
  }
}

// ---------------------------------------------------------------------------
// Audience scene
// ---------------------------------------------------------------------------

type AudienceTab = 'treaties' | 'knowledge' | 'envoys';

let meetingFromList = false;

interface MeetingState {
  civId: number;
  speech: string;
  mood: 'neutral' | 'yes' | 'no';
  tab: AudienceTab;
  /**
   * The simple proposal row the player picked (play82): rows select, the footer
   * primary proposes, on every tab (Treaties, Envoys) alike. Cleared by each re-render.
   */
  pick?: string | null;
}

let meeting: MeetingState | null = null;

interface OptRow {
  kind: string;
  tab: AudienceTab;
  glyph: string;
  title: string;
  desc: string;
  enabled: boolean;
  /** Why the option is unavailable (shown instead of the odds). */
  why?: string;
  proposal?: Proposal;
  /** Inline controls (selects); the row then has its own action button. */
  controls?: string;
  action?: string;
}

const TAB_LABEL: Record<AudienceTab, string> = {
  treaties: 'Treaties',
  knowledge: 'Knowledge',
  envoys: 'Envoys &amp; gifts',
};

/**
 * DIPLO-CARD-PEACE-CEASEFIRE-SILENT: the one way a human proposal is put to an AI leader,
 * shared by the Audience's Propose and the Diplomacy overview's Peace / Cease-fire / Alliance
 * buttons. The engine (proposeDeal) applies the attitude and patience effect once and refuses
 * without penalty when patience is exhausted; this shows the answer in the Audience: the
 * leader's line, the ACCEPTED / REFUSED stamp, the new relation and the patience banner.
 */
export function proposeAndAnswer(
  host: DiploUiHost,
  civId: number,
  p: Proposal
): { accepted: boolean; reason: string; message: string } {
  const g = host.game;
  let r: { accepted: boolean; reason: string; message: string } = { accepted: false, reason: '…', message: '' };
  if (!g) return r;
  try {
    r = g.playerPropose(civId, p);
  } catch (err) {
    console.error('playerPropose failed', err);
  }
  // Always redraw from the game state: a deal that went through is no longer on offer.
  // DIPLO-ALLIANCE-UNDER-PEACE: the redraw suggests nothing — no "Propose alliance" swapped
  // into the button just pressed for peace; it stays in place, disabled, until a row is picked
  // (so "Take leave" does not slide under the cursor either).
  answeredCiv = civId;
  answeredPrimaryW = (overlayOf(host)?.querySelector('[data-testid="dm-primary"]') as HTMLElement | null)?.offsetWidth ?? 0;
  showDiploMeeting(host, civId, r.reason, r.accepted ? 'yes' : 'no');
  if (r.accepted && r.message) host.showToast(r.message);
  // After the reply: an advance bought or traded is announced over it (discovery card / toast).
  host.updateHUD();
  return r;
}

/** The leader just answered a proposal: the next redraw suggests nothing (see proposeAndAnswer). */
let answeredCiv: number | null = null;
/** Width of the footer button that was pressed: its placeholder keeps the spot exactly. */
let answeredPrimaryW = 0;

/**
 * GIFT-DEFAULT (b176-8, b176-12): the gold-gift amounts below the whole treasury, smallest
 * first. Both gift pickers (the audience and the Diplomacy screen's cards) use this, and
 * add "All (n)" last, so the default (the first option) is never everything unless 1 gold.
 */
export function giftAmounts(treasury: number): number[] {
  const t = Math.max(0, Math.floor(treasury));
  return [1, 5, 10, 25, 50, 100, 200].filter((n) => n < t && (n >= 5 || t < 10));
}

/**
 * CEASEFIRE-AUTO-PROPOSE / DIPLO-PEACE-BURNS-PATIENCE: the Diplomacy list's Peace /
 * Cease-fire / Alliance buttons open the Audience with that offer selected; nothing is
 * proposed (and no patience spent) until the player clicks the Audience's Propose button.
 */
let pendingPick: string | null = null;
export function showDiploMeetingOn(host: DiploUiHost, civId: number, kind: string): void {
  pendingPick = kind;
  try {
    showDiploMeeting(host, civId);
  } finally {
    pendingPick = null;
  }
}

export function showDiploMeeting(host: DiploUiHost, civId: number, speech?: string, mood: MeetingState['mood'] = 'neutral'): void {
  const g = host.game;
  const overlay = overlayOf(host);
  const justAnswered = answeredCiv === civId;
  const holdW = justAnswered ? answeredPrimaryW : 0;
  answeredCiv = null;
  if (!g || !overlay) return;
  ensureDiplo(g);
  const pid = g.config.playerCivId;
  const me = g.civs[pid]!;
  const ai = g.civs[civId];
  const c = CIVS[civId];
  if (!ai || !c || !ai.alive || civId === BARBARIAN_CIV_ID) return;
  // Keep an already-loaded portrait across re-renders (no flash of the fallback bust).
  const prevBust = overlay.querySelector('[data-testid="dm-portrait"]') as HTMLElement | null;
  const keepBust = prevBust && prevBust.dataset.civ === String(civId) && prevBust.classList.contains('has-art') ? prevBust : null;
  const sameLeader = !!meeting && meeting.civId === civId;
  const tab: AudienceTab = sameLeader ? meeting!.tab : 'treaties';
  // TAKE-LEAVE: remember whether the audience was opened from the Diplomacy list, so
  // "Take leave" returns there instead of closing Diplomacy altogether.
  if (!sameLeader) meetingFromList = host.screen === 'diplomacy' && !meeting;
  meeting = { civId, speech: speech ?? greeting(g, civId), mood, tab, ...(pendingPick ? { pick: pendingPick } : {}) };
  if (pendingPick && sameLeader) meeting.tab = 'treaties';
  host.screen = 'diplomacy';
  g.screen = 'diplomacy';
  overlay.classList.remove('hidden');

  const st = treatyState(g, me, civId);
  const att = effectiveAttitude(g, civId, pid);
  const rep = reputationOf(g, pid);
  const theirRep = reputationOf(g, civId);
  const traits = traitLabels(civId);
  const giveList = tradeableTechs(me, ai);
  const takeList = tradeableTechs(ai, me);
  // DIP-27 / DIP-29: without an embassy their treasury and the advances they could
  // offer stay hidden — offers show only the era of an unknown advance.
  const embassy = me.embassies.includes(civId);
  const eraLabel = (id: string) => {
    const era = TECHS.find((t) => t.id === id)?.era ?? 'ancient';
    return `Unknown ${era[0]!.toUpperCase()}${era.slice(1)} advance`;
  };
  const opt = (ids: string[], theirs = false) =>
    ids
      .map((id, i) => `<option value="${id}">${esc(theirs && !embassy ? `${eraLabel(id)} #${i + 1}` : techName(id))}</option>`)
      .join('');
  const intrusions = st === 'war' ? 0 : troopsInTerritory(g, civId, pid).length;
  const patience = patienceLeft(g, civId);
  const exhausted = patienceExhausted(g, civId);
  const atWar = st === 'war';
  const tribute = tributeAmount(g, pid, civId);
  const treasury = Math.max(0, Math.floor(me.gold));
  // GIFT-DEFAULTS-TO-TREASURY (b176-8): with 15 gold the only choice was "All (15)". Offer
  // small sums below the treasury; the smallest is the default, "All" is always last.
  const giftAmts = giftAmounts(treasury);
  const buyFirst = takeList[0];
  const sellFirst = giveList[0];
  const ask = buyFirst ? techAskPrice(g, civId, pid, buyFirst) : 0;
  const bid = sellFirst ? techBidPrice(g, civId, pid, sellFirst) : 0;
  const senate = hasSenate(me.government);
  const cities = g.cities.filter((x) => x.civId === civId).length;
  const leader = g.leaderOf(civId);
  const title = rulerTitle(ai);
  const gov = ai.anarchyTurns > 0 ? 'anarchy' : ai.government;

  // ——— Proposals, grouped by tab ———
  const rows: OptRow[] = [
    {
      kind: 'ceasefire',
      tab: 'treaties',
      glyph: 'scroll',
      title: 'Cease-fire',
      // CEASEFIRE-ROW-WORDING (b227 #8): "16 turns without fighting" beside "Not at war" read as
      // if the truce were running; it describes what a cease-fire does, and only during a war.
      desc: atWar ? 'Stop the fighting for 16 turns.' : 'Pauses a war for 16 turns.',
      enabled: atWar,
      // CEASEFIRE-GREYED-AT-WAR (b203): with no treaty (e.g. one voided by a refused
      // withdrawal) there is no war to pause; say so and point at peace instead.
      why: st === 'none' ? 'You are not at war, so there is nothing to pause; propose peace instead' : 'Only while at war',
      proposal: { kind: 'ceasefire' },
    },
    {
      kind: 'peace',
      tab: 'treaties',
      glyph: 'diplo',
      title: 'Peace treaty',
      desc: 'A lasting peace. Troops must leave each other’s lands.',
      enabled: st === 'ceasefire' || st === 'none',
      why: atWar ? 'Agree a cease-fire first' : 'Already at peace',
      proposal: { kind: 'peace' },
    },
    {
      kind: 'alliance',
      tab: 'treaties',
      glyph: 'crown',
      title: 'Alliance',
      desc: 'Fight side by side against common enemies.',
      enabled: st === 'peace' || st === 'none',
      why: st === 'alliance' ? 'Already allied' : 'Make peace first',
      proposal: { kind: 'alliance' },
    },
  ];
  if (giveList.length && takeList.length) {
    rows.push({
      kind: 'swap',
      tab: 'knowledge',
      glyph: 'swap',
      title: 'Exchange knowledge',
      desc: 'Trade one of our advances for one of theirs.',
      enabled: !atWar,
      why: 'Not while at war',
      proposal: { kind: 'tech-swap', give: giveList[0]!, take: takeList[0]! },
      controls: `<label class="au-field"><span>We give</span><select name="dm-swap-give" class="au-select" data-testid="dm-swap-give">${opt(giveList)}</select></label>
        <label class="au-field"><span>We receive</span><select name="dm-swap-take" class="au-select" data-testid="dm-swap-take">${opt(takeList, true)}</select></label>`,
      action: 'Propose',
    });
  }
  if (takeList.length) {
    rows.push({
      kind: 'buy',
      tab: 'knowledge',
      glyph: 'tech',
      title: 'Buy an advance',
      desc: 'Pay their asking price in gold.',
      enabled: !atWar && treasury >= ask,
      why: atWar ? 'Not while at war' : 'Not enough gold',
      proposal: { kind: 'buy-tech', take: buyFirst!, gold: ask },
      controls: `<label class="au-field"><span>Buy</span><select name="dm-buy-tech" class="au-select" data-testid="dm-buy-tech">${opt(takeList, true)}</select></label>`,
      action: `Offer <b data-testid="dm-buy-price">${ask}</b> gold`,
    });
  }
  if (giveList.length) {
    rows.push({
      kind: 'sell',
      tab: 'knowledge',
      glyph: 'quill',
      title: 'Sell an advance',
      desc: 'Teach them one of ours for gold.',
      enabled: !atWar && bid > 0,
      why: atWar ? 'Not while at war' : 'They cannot pay',
      proposal: { kind: 'sell-tech', give: sellFirst!, gold: bid },
      controls: `<label class="au-field"><span>Sell</span><select name="dm-sell-tech" class="au-select" data-testid="dm-sell-tech">${opt(giveList)}</select></label>`,
      action: `Ask <b data-testid="dm-sell-price">${bid}</b> gold`,
    });
  }
  rows.push(
    {
      kind: 'embassy',
      tab: 'envoys',
      glyph: 'city',
      title: 'Exchange embassies',
      desc: 'See their treasury and advances; they see ours.',
      enabled: !atWar && !embassy,
      why: embassy ? 'Embassy already open' : 'Not while at war',
      proposal: { kind: 'embassy' },
    },
    {
      kind: 'maps',
      tab: 'envoys',
      glyph: 'map',
      title: 'Share maps',
      desc: 'Our cartographers copy each other’s charts.',
      enabled: !atWar,
      why: 'Not while at war',
      proposal: { kind: 'share-maps' },
    },
    {
      kind: 'tribute',
      tab: 'envoys',
      glyph: 'military',
      title: `Demand ${tribute} gold`,
      desc: 'Tribute, backed by our armies. A refusal sours the mood.',
      enabled: !atWar && tribute > 0,
      why: atWar ? 'Not while at war' : 'Their coffers are empty',
      proposal: { kind: 'tribute', gold: tribute },
    },
    {
      kind: 'withdraw',
      tab: 'envoys',
      glyph: 'home',
      title: intrusions ? `Withdraw troops (${intrusions})` : 'Withdraw troops',
      desc: intrusions ? `Demand they pull ${intrusions} unit${intrusions === 1 ? '' : 's'} out of our lands.` : 'None of their troops are in our lands.',
      enabled: !atWar && intrusions > 0,
      why: atWar ? 'Not while at war' : 'No troops to withdraw',
      proposal: { kind: 'withdraw' },
    },
    {
      kind: 'gift',
      tab: 'envoys',
      glyph: 'star',
      title: 'Send a gift',
      desc: 'Gold warms any court.',
      enabled: treasury > 0,
      why: 'Our treasury is empty',
      proposal: { kind: 'gift-gold', gold: Math.min(treasury, giftAmts[0] ?? treasury) },
      controls: `<label class="au-field au-field--inline"><span>Gold</span>
          <select name="dm-gift-amt" class="au-select" data-testid="dm-gift-amt" ${treasury > 0 ? '' : 'disabled'}>
            ${giftAmts.map((n) => `<option value="${n}">${n}</option>`).join('')}
            ${treasury > 0 ? `<option value="${treasury}">All (${treasury})</option>` : '<option value="0">0</option>'}
          </select></label>`,
      action: 'Send gift',
    }
  );

  // The one primary: the next rung of the treaty ladder, else an easy envoy.
  const ladder = atWar ? 'ceasefire' : st === 'ceasefire' || st === 'none' ? 'peace' : st === 'peace' ? 'alliance' : null;
  const byKind = new Map(rows.map((r) => [r.kind, r]));
  const primaryKind = [ladder, 'embassy', 'swap'].find((k) => k && byKind.get(k)?.enabled) ?? null;
  const primaryLabel: Record<string, string> = {
    ceasefire: 'Propose cease-fire',
    // DIPLO-WORDING (b217): with no treaty and no war there is no peace to restore; name the treaty.
    peace: 'Propose peace treaty',
    alliance: 'Propose alliance',
    embassy: 'Propose embassies',
    maps: 'Propose map exchange',
    tribute: `Demand ${tribute} gold`,
    withdraw: 'Demand withdrawal',
    swap: 'Propose exchange',
  };
  // Select-then-Propose: the highlighted row is what the footer button proposes; it starts
  // on the suggestion and moves when another row is clicked.
  const pickable = (k: string | null | undefined) => {
    const r = k ? byKind.get(k) : undefined;
    return !!r && r.enabled && !r.controls;
  };
  const picked = pickable(meeting.pick) ? meeting.pick! : justAnswered ? null : primaryKind;

  const rowHtml = (r: OptRow): string => {
    const odds = r.enabled && r.proposal ? acceptanceOdds(g, civId, r.proposal) : null;
    const side = odds ? `<span class="au-odds" data-odds="${r.kind}">${oddsHtml(odds)}</span>` : `<span class="au-odds au-odds--na">${esc(r.why ?? '')}</span>`;
    const disc = `<span class="au-disc" aria-hidden="true">${glyph(r.glyph)}</span>`;
    const sel = r.kind === picked ? ' is-suggested' : '';
    const titleAttr = !r.enabled && r.why ? ` title="${esc(r.why)}"` : '';
    if (r.controls) {
      return `<div class="au-opt au-opt--form${sel}${r.enabled ? '' : ' is-off'}" data-row="${r.kind}">
          ${disc}
          <div class="au-opt__text"><span class="au-opt__title">${esc(r.title)}</span><span class="au-opt__desc">${esc(r.desc)}</span>
            <div class="au-opt__controls">${r.controls}</div></div>
          <div class="au-opt__side">${side}
            <button type="button" class="btn btn--secondary btn--sm au-opt__go" data-dm="${r.kind}" data-testid="dm-${r.kind}" ${r.enabled ? '' : 'disabled'}${titleAttr}>${r.action}</button></div>
        </div>`;
    }
    return `<button type="button" class="au-opt${sel}" data-pick="${r.kind}" data-testid="dm-${r.kind}" aria-pressed="${r.kind === picked}" ${r.enabled ? '' : 'disabled'}${titleAttr}>
        ${disc}
        <span class="au-opt__text"><span class="au-opt__title">${esc(r.title)}</span><span class="au-opt__desc">${esc(r.desc)}</span></span>
        <span class="au-opt__side">${side}</span>
      </button>`;
  };
  const tabs: AudienceTab[] = ['treaties', 'knowledge', 'envoys'];
  const knowledgeEmpty = !giveList.length && !takeList.length;
  const panelHtml = (t: AudienceTab): string => {
    const list = rows.filter((r) => r.tab === t);
    let body = list.map(rowHtml).join('');
    if (t === 'knowledge') {
      const note = knowledgeEmpty
        ? 'Our scholars know the same things.'
        : // KNOWLEDGE-TEXT-CONTRADICTS: takeList = what they know and we lack (to buy);
          // giveList = what we know and they lack (to sell). The two lines were swapped.
          !takeList.length
          ? 'They know nothing we lack: nothing to buy.'
          : !giveList.length
            ? 'We know nothing they lack: nothing to sell.'
            : '';
      body = `${advancesHtml(g, civId, embassy)}${body}${note ? `<p class="au-empty">${glyph('tech')}<span>${note}</span></p>` : ''}`;
    }
    return `<div class="au-panel" role="tabpanel" id="au-panel-${t}" aria-labelledby="au-tab-${t}" data-panel="${t}" ${t === tab ? '' : 'hidden'}>${body}</div>`;
  };

  // ——— Attitude ———
  const parts = attitudeParts(g, civId);
  const why = parts.length
    ? `<ul class="au-why" data-testid="dm-attitude-why">${parts
        .map((p) => `<li><span class="au-why__v ${p.value > 0 ? 'is-pos' : 'is-neg'}">${signed(p.value)}</span><span>${esc(p.label)}</span></li>`)
        .join('')}</ul>`
    : '';
  const tone = attitudeTone(att);

  const moodLine =
    meeting.mood === 'yes'
      ? `<span class="au-verdict is-yes">${glyph('check')}Agreed</span>`
      : meeting.mood === 'no'
        ? `<span class="au-verdict is-no">${glyph('close')}Refused</span>`
        : '';

  overlay.innerHTML = `
    <div class="au-scene" data-testid="diplo-meeting" role="dialog" aria-modal="true" aria-labelledby="au-leader-name"
      data-civ="${civId}" style="--civ:${c.color}; --civ-dark:${c.colorDark}">
      <section class="au-stage" aria-label="${esc(title)} ${esc(leader)}">
        <div class="au-drape au-drape--l" aria-hidden="true"></div>
        <div class="au-drape au-drape--r" aria-hidden="true"></div>
        <div class="au-arch au-tone--${tone}">
          ${portraitHtml(civId, 'au-portrait dm-portrait', 'dm-portrait', g.leaderOf(civId))}
        </div>
        <div class="au-plate">
          <h2 class="au-plate__name" id="au-leader-name" data-testid="dm-ruler">${esc(leader)}</h2>
          <div class="au-plate__meta">${esc(title)} of the ${esc(c.name)} · ${cities} ${cities === 1 ? 'city' : 'cities'}</div>
          <div class="au-chips">${traits.map((t) => `<span class="au-chip">${esc(t)}</span>`).join('')}</div>
        </div>
        <div class="au-speech au-speech--${meeting.mood}" data-testid="dm-speech" aria-live="polite">
          <div class="au-speech__who"><span>${esc(leader)}</span>${moodLine}</div>
          <p class="au-speech__text">“${esc(meeting.speech)}”</p>
        </div>
      </section>

      <section class="au-terms" aria-label="Terms">
        <header class="au-head">
          <button type="button" class="btn btn--icon au-head__back" data-testid="dm-back" aria-label="All leaders" title="All leaders">${glyph('chevleft')}</button>
          <span class="au-head__title">Audience</span>
          <span class="au-head__meta"><span data-testid="dm-treaty">${treatyLabel(st)}</span>${st === 'ceasefire' && ceasefireLeftText(me, civId) ? ` <span class="au-head__left" data-testid="dm-cease-left">(${ceasefireLeftText(me, civId)})</span>` : ''} · ${formatYear(g.year)}</span>
          <button type="button" class="btn btn--icon au-head__x" data-testid="btn-modal-close" aria-label="Close" title="Close (Esc)">${glyph('close')}</button>
        </header>
        <div class="au-body">
          <dl class="au-facts">
            <div><dt>Military</dt><dd>${powerWord(g, civId)}</dd></div>
            <div><dt>Their word</dt><dd>${reputationLabel(theirRep)}</dd></div>
            <div><dt>Treasury</dt><dd data-testid="dm-treasury">${
              embassy
                ? `<img class="pix-icon" src="./assets/city-ui/gold.png" alt="" width="16" height="16" /> ${Math.floor(ai.gold)}`
                : '<span class="au-muted" title="Establish an embassy to see their treasury">Unknown</span>'
            }</dd></div>
            <div><dt>Government</dt><dd data-testid="dm-government">${esc(ai.anarchyTurns > 0 ? governmentLabel(ai) : govPromptName(ai.government))}</dd></div>
            <div><dt>Our word</dt><dd data-testid="dm-reputation">${reputationLabel(rep)}</dd></div>
            <div><dt>Patience</dt><dd data-testid="dm-patience">${exhausted ? '<span class="au-warn">Exhausted</span>' : `${patience} of ${PATIENCE_LIMIT} proposals`}</dd></div>
          </dl>
          <div class="au-mood">
            <div class="au-eyebrow">Attitude · <span data-testid="dm-attitude">${attitudeLabel(att)} <span class="au-num">(${signed(att) || '0'})</span></span></div>
            <div class="au-meter" role="meter" aria-label="Attitude" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="${att}" aria-valuetext="${attitudeLabel(att)}">
              <span class="au-meter__pin" style="left:${attitudeMeterPos(att)}%"></span>
            </div>
            <div class="au-meter__labels" aria-hidden="true">${ATT_BANDS.map((b) => `<span${b.label === attitudeLabel(att) ? ' class="is-now"' : ''}>${b.label}</span>`).join('')}</div>
            ${why}
          </div>
          ${exhausted ? `<p class="au-banner">${glyph('info')}<span>Their patience is exhausted. They will hear no proposals for a few turns, though gifts are still welcome.</span></p>` : ''}
          <div class="au-tabs" role="tablist" aria-label="Proposals">${tabs
            .map(
              (t) =>
                `<button type="button" role="tab" class="au-tab" id="au-tab-${t}" data-tab="${t}" data-testid="dm-tab-${t}" aria-controls="au-panel-${t}" aria-selected="${t === tab}" tabindex="${t === tab ? 0 : -1}">${TAB_LABEL[t]}</button>`
            )
            .join('')}</div>
          ${tabs.map(panelHtml).join('')}
        </div>
        <footer class="au-foot">
          <button type="button" class="btn btn--danger au-foot__war" data-dm="war" data-testid="dm-war" ${atWar ? 'disabled title="Already at war"' : senate && (st === 'peace' || st === 'alliance' || st === 'ceasefire') ? 'title="The Senate will refuse to break a treaty"' : ''}>${glyph('sword')}<span class="au-lbl-long">Declare war</span><span class="au-lbl-short">War</span></button>
          <span class="au-foot__spacer"></span>
          <button type="button" class="btn ${picked ? 'btn--secondary' : 'btn--primary'}" data-testid="dm-close">Take leave</button>
          <button type="button" class="btn btn--primary au-foot__primary" data-dm="${picked ?? ''}" data-testid="dm-primary"${picked ? '' : justAnswered ? ` disabled title="Choose an offer first"${holdW > 0 ? ` style="min-width:${holdW}px"` : ''}` : ' hidden'}>${picked ? primaryLabel[picked] ?? 'Propose' : 'Propose'}</button>
        </footer>
      </section>
    </div>`;
  if (keepBust) overlay.querySelector('[data-testid="dm-portrait"]')?.replaceWith(keepBust);
  else bindPortraits(host, overlay);
  const scene = overlay.querySelector('.au-scene') as HTMLElement;
  const close = () => {
    meeting = null;
    host.hideOverlay();
    g.screen = 'playing';
    host.screen = 'playing';
    host.updateHUD();
  };
  // DIPLO-X-CLOSES-ALL: the Audience's X closes the Audience only (back to the Diplomacy
  // list when it was opened from there), like Take leave.
  const leave = () => {
    if (!meetingFromList) return close();
    meeting = null;
    host.showDiplo();
  };
  overlay.querySelector('[data-testid="btn-modal-close"]')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    leave();
  });
  overlay.querySelector('[data-testid="dm-close"]')?.addEventListener('click', leave);
  overlay.querySelector('[data-testid="dm-back"]')?.addEventListener('click', () => {
    meeting = null;
    host.showDiplo();
  });

  // Tabs: views of one list; switching keeps the chosen selects (no re-render).
  const tabEls = [...scene.querySelectorAll<HTMLButtonElement>('.au-tab')];
  const selectTab = (t: AudienceTab, focus = false) => {
    if (meeting) meeting.tab = t;
    for (const el of tabEls) {
      const on = el.dataset.tab === t;
      el.setAttribute('aria-selected', String(on));
      el.tabIndex = on ? 0 : -1;
      if (on && focus) el.focus();
    }
    scene.querySelectorAll<HTMLElement>('.au-panel').forEach((p) => (p.hidden = p.dataset.panel !== t));
    scopePrimary();
  };
  // ALLIANCE-BUTTON: the footer primary proposes only what is picked on the visible tab,
  // so "Propose alliance" never sits beside the Knowledge tab's trade Propose.
  const scopePrimary = () => {
    const pb = overlay.querySelector('[data-testid="dm-primary"]') as HTMLButtonElement | null;
    const k = pb?.dataset.dm;
    if (!pb || !k) return;
    const cur = meeting?.tab ?? tab;
    const panel = scene.querySelector<HTMLElement>(`.au-panel[data-panel="${cur}"]`);
    const onTab = !!panel?.querySelector(`[data-pick="${k}"],[data-row="${k}"]`);
    pb.style.display = onTab ? '' : 'none';
  };
  tabEls.forEach((el, i) => {
    el.addEventListener('click', () => selectTab(el.dataset.tab as AudienceTab));
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      e.stopPropagation();
      const next = tabEls[(i + (e.key === 'ArrowRight' ? 1 : tabEls.length - 1)) % tabEls.length]!;
      selectTab(next.dataset.tab as AudienceTab, true);
    });
  });

  const sel = (id: string) => overlay.querySelector(`[data-testid="${id}"]`) as HTMLSelectElement | null;
  const setOdds = (kind: string, p: Proposal | null) => {
    const el = scene.querySelector(`[data-odds="${kind}"]`);
    if (el && p) el.innerHTML = oddsHtml(acceptanceOdds(g, civId, p));
  };
  const swapChanged = () => {
    const give = sel('dm-swap-give')?.value;
    const take = sel('dm-swap-take')?.value;
    if (give && take) setOdds('swap', { kind: 'tech-swap', give, take });
  };
  sel('dm-swap-give')?.addEventListener('change', swapChanged);
  sel('dm-swap-take')?.addEventListener('change', swapChanged);
  sel('dm-buy-tech')?.addEventListener('change', (e) => {
    const t = (e.target as HTMLSelectElement).value;
    const p = techAskPrice(g, civId, pid, t);
    const b = overlay.querySelector('[data-testid="dm-buy-price"]');
    if (b) b.textContent = String(p);
    const button = overlay.querySelector('[data-dm="buy"]') as HTMLButtonElement | null;
    if (button) button.disabled = atWar || me.gold < p;
    setOdds('buy', { kind: 'buy-tech', take: t, gold: p });
  });
  sel('dm-sell-tech')?.addEventListener('change', (e) => {
    const t = (e.target as HTMLSelectElement).value;
    const p = techBidPrice(g, civId, pid, t);
    const b = overlay.querySelector('[data-testid="dm-sell-price"]');
    if (b) b.textContent = String(p);
    const button = overlay.querySelector('[data-dm="sell"]') as HTMLButtonElement | null;
    if (button) button.disabled = atWar || p <= 0;
    setOdds('sell', { kind: 'sell-tech', give: t, gold: p });
  });
  // Row click = select (no deal yet); the footer primary then proposes it.
  const primaryBtn = overlay.querySelector('[data-testid="dm-primary"]') as HTMLButtonElement | null;
  const leaveBtn = overlay.querySelector('[data-testid="dm-close"]') as HTMLButtonElement | null;
  const selectRow = (kind: string) => {
    if (!meeting || !pickable(kind)) return;
    meeting.pick = kind;
    scene.querySelectorAll<HTMLElement>('.au-opt').forEach((el) => {
      const on = (el.dataset.pick ?? el.dataset.row) === kind;
      el.classList.toggle('is-suggested', on);
      if (el.dataset.pick) el.setAttribute('aria-pressed', String(on));
    });
    if (primaryBtn) {
      primaryBtn.dataset.dm = kind;
      delete primaryBtn.dataset.armed;
      primaryBtn.textContent = primaryLabel[kind] ?? 'Propose';
      primaryBtn.hidden = false;
      primaryBtn.disabled = false;
      primaryBtn.removeAttribute('title');
      primaryBtn.style.minWidth = '';
    }
    leaveBtn?.classList.replace('btn--primary', 'btn--secondary');
    scopePrimary();
  };
  scopePrimary();
  overlay.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((el) => {
    el.addEventListener('click', () => {
      if (el.disabled) return;
      selectRow(el.dataset.pick!);
    });
  });
  // One answer per offer: a repeat click or a fault never re-sends the deal (the click
  // handler also drops the second click of a double click, which would land on the
  // redrawn window's next offer).
  let proposing = false;
  const propose = (p: Proposal) => {
    if (proposing) return;
    proposing = true;
    overlay.querySelectorAll<HTMLButtonElement>('[data-dm]').forEach((b) => (b.disabled = true));
    proposeAndAnswer(host, civId, p);
  };
  overlay.querySelectorAll('[data-dm]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      if ((el as HTMLButtonElement).disabled) return;
      if ((ev as MouseEvent).detail > 1) return;
      const kind = (el as HTMLElement).dataset.dm!;
      if (!kind) return;
      switch (kind) {
        case 'alliance':
          // A second, explicit click: an alliance drags us into their wars.
          if ((el as HTMLElement).dataset.armed !== '1') {
            (el as HTMLElement).dataset.armed = '1';
            el.textContent = 'Confirm alliance';
            break;
          }
          propose({ kind });
          break;
        case 'ceasefire':
        case 'peace':
          propose({ kind });
          break;
        case 'war':
          host.confirmDiploWar(civId, c.name);
          break;
        case 'swap': {
          const give = sel('dm-swap-give')?.value;
          const take = sel('dm-swap-take')?.value;
          if (give && take) propose({ kind: 'tech-swap', give, take });
          break;
        }
        case 'buy': {
          const take = sel('dm-buy-tech')?.value;
          if (take) propose({ kind: 'buy-tech', take, gold: techAskPrice(g, civId, pid, take) });
          break;
        }
        case 'sell': {
          const give = sel('dm-sell-tech')?.value;
          if (give) propose({ kind: 'sell-tech', give, gold: techBidPrice(g, civId, pid, give) });
          break;
        }
        case 'embassy':
          propose({ kind: 'embassy' });
          break;
        case 'maps':
          propose({ kind: 'share-maps' });
          break;
        case 'tribute':
          propose({ kind: 'tribute', gold: tribute });
          break;
        case 'withdraw':
          propose({ kind: 'withdraw' });
          break;
        case 'gift': {
          const amt = Math.min(Math.floor(me.gold), Number(sel('dm-gift-amt')?.value ?? 0));
          if (amt > 0) propose({ kind: 'gift-gold', gold: amt });
          break;
        }
      }
    });
  });
}

// ---------------------------------------------------------------------------
// AI contact events
// ---------------------------------------------------------------------------

/**
 * Show the next pending AI contact (if any). `onDone` runs once the queue is
 * empty (e.g. to continue the end-of-turn pickers). Returns true if shown.
 */
export function showNextDiploEvent(host: DiploUiHost, onDone?: () => void): boolean {
  const g = host.game;
  const overlay = overlayOf(host);
  if (!g || !overlay) return false;
  const list = pendingEvents(g);
  // CALL-TO-ARMS-AGAIN (b219): an envoy already answered never comes back (a second,
  // deferred showDiploEvents chain re-opened it once after Continue).
  // A duplicate of an answered ask (same envoy, same request, same turn) is dropped too.
  const done = answeredOf(g);
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i]!;
    if (done.has(e.id) || done.has(dupKey(e))) list.splice(i, 1);
  }
  const ev = list[0];
  if (!ev) return false;
  // Already on screen (a second chain): keep it, do not rebuild under the player's press.
  const open = overlay.querySelector<HTMLElement>('[data-testid="diplo-event-modal"]');
  if (open && open.dataset.evId === String(ev.id) && !overlay.classList.contains('hidden')) return true;
  renderEvent(host, overlay, ev, onDone);
  return true;
}

const answeredByGame = new WeakMap<Game, Set<number | string>>();
const dupKey = (e: DiploEvent) => `${e.turn}|${e.from}|${e.kind}|${e.enemyId ?? ''}`;
function answeredOf(g: Game): Set<number | string> {
  let s = answeredByGame.get(g);
  if (!s) answeredByGame.set(g, (s = new Set()));
  return s;
}

function eventDetails(g: Game, ev: DiploEvent): string {
  const me = g.civs[g.config.playerCivId]!;
  switch (ev.kind) {
    case 'demand-tribute':
    {
      // TRIBUTE-REFUSE-NO-WARNING: what refusing risks, before the player chooses.
      const pct = Math.round(tributeRefusalWarChance(g, ev.from) * 100);
      const cease = hasCeasefire(me, ev.from);
      const risk = pct <= 0
        ? 'Their Senate will not let them declare war over it.'
        : `Refusing risks war (about ${pct}%)${cease ? ' and would break our cease-fire' : ''}.`;
      return `<p class="de-detail">Demand: <b>${ev.gold ?? 0} gold</b> · Our treasury: <b data-testid="de-treasury">${Math.floor(me.gold)}</b></p>
        <p class="de-detail de-warn" data-testid="de-refuse-warn">${esc(risk)}</p>`;
    }
    case 'propose-tech-swap':
      return `<p class="de-detail">They offer <b>${esc(techSeenNameA(g, [ev.from], ev.giveTech ?? ''))}</b> for our <b>${esc(techName(ev.takeTech ?? ''))}</b>.</p>`;
    case 'propose-alliance':
      return ev.enemyId !== undefined
        ? `<p class="de-detail">Common enemy: <b>${esc(CIVS[ev.enemyId]?.name ?? '?')}</b></p>`
        : '';
    case 'senate-ceasefire':
      return `<p class="de-detail">A cease-fire is now in force for 16 turns.</p>`;
    case 'request-war':
      return `<p class="de-detail">Their enemy: <b>${esc(CIVS[ev.enemyId ?? -1]?.name ?? '?')}</b></p>`;
    case 'offer-surrender': {
      const techs = (ev.techs ?? []).map((t) => TECHS.find((x) => x.id === t)?.name ?? t);
      return `<p class="de-detail" data-testid="de-terms">Terms: cease-fire, <b>${ev.gold ?? 0} gold</b>${techs.length ? `, and <b>${esc(techs.join(', '))}</b>` : ''}</p>`;
    }
    default:
      return '';
  }
}

function renderEvent(host: DiploUiHost, overlay: HTMLElement, ev: DiploEvent, onDone?: () => void, outcome?: string): void {
  const g = host.game!;
  const c = CIVS[ev.from]!;
  const choices = eventChoices(ev);
  const me = g.civs[g.config.playerCivId]!;
  const canAccept = ev.kind !== 'demand-tribute' || me.gold >= (ev.gold ?? 0);
  host.screen = 'diplomacy';
  g.screen = 'diplomacy';
  overlay.classList.remove('hidden');
  const remaining = pendingEvents(g).length;
  const warTone = ev.kind === 'declare-war' || ev.kind === 'demand-tribute';
  overlay.innerHTML = `
    <div class="modal diplo-event-modal ${warTone ? 'de-hostile' : ''}" data-testid="diplo-event-modal" data-ev-id="${outcome ? '' : ev.id}" data-kind="${ev.kind}"${!outcome && choices.decline ? ' data-needs-answer="1"' : ''} role="alertdialog" aria-label="${esc(eventTitle(ev))}">
      ${(() => {
        const bar = host.modalTitlebar(esc(eventTitle(ev)), outcome ? '' : remaining > 1 ? `${remaining} envoys waiting` : '', 'diplo-event-x');
        // CEASEFIRE-NO-X (b180): an offer with a real choice has no ✕ (Civ II: the envoy waits
        // for an answer). Only one-answer notices and the outcome keep it.
        return !outcome && choices.decline ? bar.replace(/<button[^>]*class="modal-x"[\s\S]*?<\/button>/, '') : bar;
      })()}
      <div class="modal-body de-body">
        <div class="de-stage">
          ${portraitHtml(ev.from, 'de-portrait', 'de-portrait', g.leaderOf(ev.from))}
          <div class="de-who">
            <strong>${g.civs[ev.from] ? `${esc(rulerTitle(g.civs[ev.from]!))} ` : ''}${esc(g.leaderOf(ev.from))}</strong>
            <span>of the ${esc(c.name)}</span>
          </div>
        </div>
        <div class="dm-speech de-speech ${outcome ? 'dm-mood-yes' : ''}" data-testid="de-speech">
          ${outcome ? esc(outcome) : `“${esc(ev.text)}”`}
        </div>
        ${outcome ? '' : eventDetails(g, ev)}
        <div class="btn-row de-actions">
          ${
            outcome
              ? `<button type="button" class="menu-btn" data-testid="diplo-event-continue">Continue</button>`
              : `${choices.decline ? `<button type="button" class="menu-btn secondary ${ev.kind === 'demand-tribute' ? 'danger' : ''}" data-testid="diplo-event-decline">${esc(choices.decline)}</button>` : ''}
                 <button type="button" class="menu-btn" data-testid="diplo-event-accept" ${canAccept ? '' : 'disabled title="Not enough gold"'}>${esc(choices.accept)}</button>`
          }
        </div>
      </div>
    </div>`;
  bindPortraits(host, overlay);
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (showNextDiploEvent(host, onDone)) return;
    host.hideOverlay();
    g.screen = 'playing';
    host.screen = 'playing';
    host.updateHUD();
    onDone?.();
  };
  const answer = (accept: boolean) => {
    if (answeredOf(g).has(ev.id)) return;
    answeredOf(g).add(ev.id);
    if (ev.kind !== 'demand-tribute') answeredOf(g).add(dupKey(ev));
    const msg = resolveDiploEvent(g, ev, accept);
    host.updateHUD();
    if (msg) renderEvent(host, overlay, ev, onDone, msg);
    else finish();
  };
  overlay.querySelector('[data-testid="diplo-event-continue"]')?.addEventListener('click', finish);
  overlay.querySelector('[data-testid="diplo-event-accept"]')?.addEventListener('click', () => answer(true));
  overlay.querySelector('[data-testid="diplo-event-decline"]')?.addEventListener('click', () => answer(false));
  overlay.querySelector('[data-testid="diplo-event-x"]')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (outcome) finish();
    else if (ev.kind === 'demand-tribute') {
      // TRIBUTE-X-REFUSES: closing the demand is not an answer; ask for Pay or Refuse.
      const row = overlay.querySelector('.de-actions');
      if (row && !overlay.querySelector('[data-testid="de-need-choice"]')) {
        row.insertAdjacentHTML('beforebegin', '<p class="de-detail de-warn" data-testid="de-need-choice" role="status">The envoy awaits an answer: pay or refuse.</p>');
      }
      (overlay.querySelector('[data-testid="diplo-event-decline"]') as HTMLElement | null)?.focus();
    } else answer(!choices.decline);
  });
  (overlay.querySelector('[data-testid="diplo-event-continue"], [data-testid="diplo-event-accept"]') as HTMLElement | null)?.focus();
}

/** Debug / e2e hook: queue a contact from `fromId` (or the first met AI). */
export function debugQueueDiploEvent(g: Game, kind: DiploEventKind = 'demand-tribute', fromId?: number): DiploEvent | null {
  const pid = g.config.playerCivId;
  const me = g.civs[pid]!;
  const from =
    fromId ??
    g.civs.find((c) => c.id !== pid && c.alive && !c.isBarbarian && c.inGame !== false)?.id;
  if (from === undefined) return null;
  const ai = g.civs[from]!;
  if (!me.met.includes(from)) me.met.push(from);
  if (!ai.met.includes(pid)) ai.met.push(pid);
  const leader = g.leaderOf(pid);
  if (kind === 'demand-tribute') {
    const gold = Math.max(20, Math.min(me.gold, tributeAmount(g, from, pid) || 50));
    if (me.gold < gold) me.gold = gold + 30;
    return queueDiploEvent(g, {
      from,
      kind,
      gold,
      text: `Our armies are mighty, ${leader}, and yours are few. Pay us ${gold} gold, or face the consequences.`,
    });
  }
  if (kind === 'offer-ceasefire') {
    if (!me.atWar.includes(from)) me.atWar.push(from);
    if (!ai.atWar.includes(pid)) ai.atWar.push(pid);
    return queueDiploEvent(g, { from, kind, text: `This war profits neither of us, ${leader}. Will you agree to a cease-fire?` });
  }
  return queueDiploEvent(g, { from, kind, text: `Greetings, ${leader}.` });
}
