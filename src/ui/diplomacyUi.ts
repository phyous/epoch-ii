/**
 * Diplomacy meeting screen (player → AI proposals) and AI contact modal
 * (AI → player events drained from game.pendingDiplomacy).
 * Mobile: both render as `.overlay > .modal`, which responsive.css turns into
 * full-screen sheets with a sticky footer action row.
 */
import './diplomacy.css';
import { emptyState } from './emptyState';
import type { Game } from '../game/game';
import { CIVS, BARBARIAN_CIV_ID, TECHS } from '../game/types';
import { rulerTitle, governmentLabel } from '../game/government';
import { meetingGreeting } from '../game/aiDiplo';
import {
  attitudeLabel,
  civPower,
  effectiveAttitude,
  ensureDiplo,
  eventChoices,
  eventTitle,
  hasSenate,
  pendingEvents,
  personalityOf,
  queueDiploEvent,
  reputationLabel,
  reputationOf,
  resolveDiploEvent,
  techAskPrice,
  techBidPrice,
  techName,
  tradeableTechs,
  traitLabels,
  troopsInTerritory,
  patienceLeft,
  patienceExhausted,
  PATIENCE_LIMIT,
  treatyLabel,
  treatyState,
  tributeAmount,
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
    return parts.filter((p) => p && p.value).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  } catch {
    return [];
  }
}

function attitudeWhyHtml(g: Game, civId: number): string {
  const parts = attitudeParts(g, civId);
  if (!parts.length) return '';
  const rows = parts
    .map((p) => `<li class="${p.value > 0 ? 'att-pos' : 'att-neg'}"><span class="att-val">${p.value > 0 ? '+' : '−'}${Math.abs(p.value)}</span> ${esc(p.label)}</li>`)
    .join('');
  return `<details class="att-why" data-testid="dm-attitude-why"><summary>Why they feel this way</summary><ul>${rows}</ul></details>`;
}

export function portraitHtml(civId: number, cls: string, testId: string): string {
  const c = CIVS[civId]!;
  return `<div class="diplo-bust ${cls}" data-testid="${testId}" data-civ="${civId}" style="--civ-color:${c.color}; --civ-dark:${c.colorDark}">
      <div class="civ-portrait-inner" role="img" aria-label="Portrait of ${esc(c.leader)}">
        <img class="civ-portrait-img" alt="" decoding="async" />
        <span class="leader-hair" aria-hidden="true"></span>
      </div>
    </div>`;
}

function bindPortraits(host: DiploUiHost, scope: HTMLElement): void {
  scope.querySelectorAll('.diplo-bust').forEach((el) => {
    const bust = el as HTMLElement;
    const civId = Number(bust.dataset.civ);
    host.bindLeaderPortrait(bust, civId, CIVS[civId]?.leader ?? 'Leader');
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
  return `<div class="dm-advances" data-testid="dm-advances" aria-label="Their leading advances">${top
    .map((t) => `<span class="dm-adv" title="${esc(t.name)}"><img class="pix-icon" src="./assets/city-ui/science.png" alt="" width="12" height="12" />${esc(t.name)}</span>`)
    .join('')}</div>`;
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
// Meeting screen
// ---------------------------------------------------------------------------

interface MeetingState {
  civId: number;
  speech: string;
  mood: 'neutral' | 'yes' | 'no';
}

let meeting: MeetingState | null = null;

export function showDiploMeeting(host: DiploUiHost, civId: number, speech?: string, mood: MeetingState['mood'] = 'neutral'): void {
  const g = host.game;
  const overlay = overlayOf(host);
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
  meeting = { civId, speech: speech ?? greeting(g, civId), mood };
  host.screen = 'diplomacy';
  g.screen = 'diplomacy';
  overlay.classList.remove('hidden');

  const st = treatyState(g, me, civId);
  const att = effectiveAttitude(g, civId, pid);
  const rep = reputationOf(g, pid);
  const theirRep = reputationOf(g, civId);
  const traits = traitLabels(civId);
  const pers = personalityOf(civId);
  const traitCls = (i: number) => {
    const v = i === 0 ? pers.aggression : i === 1 ? pers.expansion : pers.militarism;
    return v > 0 ? 'hot' : v < 0 ? 'cool' : 'mid';
  };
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
  const giftAmts = [25, 50, 100, 200].filter((n) => n <= treasury);
  const buyFirst = takeList[0];
  const sellFirst = giveList[0];
  const ask = buyFirst ? techAskPrice(g, civId, pid, buyFirst) : 0;
  const bid = sellFirst ? techBidPrice(g, civId, pid, sellFirst) : 0;
  const senate = hasSenate(me.government);

  const btn = (kind: string, label: string, enabled: boolean, title = '', cls = '') =>
    `<button type="button" class="dm-btn ${cls}" data-dm="${kind}" data-testid="dm-${kind}" ${enabled ? '' : 'disabled'} ${title ? `title="${esc(title)}"` : ''}>${label}</button>`;

  overlay.innerHTML = `
    <div class="modal diplo-meet-modal" data-testid="diplo-meeting" role="dialog" aria-label="Meeting with ${esc(c.leader)}">
      ${host.modalTitlebar(`Audience with ${esc(rulerTitle(ai))} ${esc(c.leader)}`, esc(c.name))}
      <div class="modal-body dm-body">
        <section class="dm-head">
          ${portraitHtml(civId, 'dm-portrait', 'dm-portrait')}
          <div class="dm-id">
            <div class="dm-name"><span class="civ-swatch" style="background:${c.color}"></span><strong data-testid="dm-ruler">${esc(rulerTitle(ai))} ${esc(c.leader)}</strong> of the ${esc(c.name)}</div>
            <div class="dm-traits">${traits.map((t, i) => `<span class="dm-trait ${traitCls(i)}">${t}</span>`).join('')}</div>
            <dl class="dm-facts">
              <div><dt>Government</dt><dd data-testid="dm-government"><span class="dm-gov-badge" data-gov="${esc(ai.anarchyTurns > 0 ? 'anarchy' : ai.government)}" aria-hidden="true">${esc(governmentLabel(ai).slice(0, 1))}</span> ${esc(governmentLabel(ai))}</dd></div>
              <div><dt>Treaty</dt><dd data-testid="dm-treaty">${treatyLabel(st)}</dd></div>
              <div><dt>Attitude</dt><dd data-testid="dm-attitude">${attitudeLabel(att)} <span class="dm-num">(${att > 0 ? '+' : ''}${att})</span></dd></div>
              <div><dt>Military</dt><dd>${powerWord(g, civId)}</dd></div>
              <div><dt>Their word</dt><dd>${reputationLabel(theirRep)}</dd></div>
              <div><dt>Our word</dt><dd data-testid="dm-reputation">${reputationLabel(rep)}</dd></div>
              <div><dt>Treasury</dt><dd data-testid="dm-treasury">${embassy ? `${Math.floor(ai.gold)} gold` : '<span class="dm-hidden" title="Establish an embassy to see their treasury">Unknown — no embassy</span>'}</dd></div>
              <div><dt>Patience</dt><dd data-testid="dm-patience">${exhausted ? '<span class="dm-exhausted">Exhausted</span>' : `${patience} of ${PATIENCE_LIMIT} proposals`}</dd></div>
            </dl>
            ${advancesHtml(g, civId, embassy)}
            ${attitudeWhyHtml(g, civId)}
          </div>
        </section>
        <div class="dm-speech dm-mood-${meeting.mood}" data-testid="dm-speech" aria-live="polite">
          <span class="dm-speaker">${esc(c.leader)}:</span> “${esc(meeting.speech)}”
        </div>
        <div class="dm-grid">
          <section class="dm-card">
            <h4>Treaties</h4>
            <div class="dm-row">
              ${btn('ceasefire', 'Cease-fire', st === 'war', st === 'war' ? 'Propose a cease-fire' : 'Only when at war')}
              ${btn('peace', 'Peace treaty', st === 'ceasefire' || st === 'none', st === 'war' ? 'Agree a cease-fire first' : st === 'peace' || st === 'alliance' ? 'Already at peace' : 'Propose a lasting peace')}
              ${btn('alliance', 'Alliance', st === 'peace' || st === 'none', st === 'alliance' ? 'Already allied' : 'Propose an alliance')}
              ${btn('war', 'Declare war', !atWar, senate && (st === 'peace' || st === 'alliance' || st === 'ceasefire') ? 'The Senate will refuse to break a treaty' : 'Declare war', 'danger')}
            </div>
          </section>
          <section class="dm-card">
            <h4>Exchange knowledge</h4>
            ${
              giveList.length && takeList.length
                ? `<label class="dm-field"><span>We give</span><select data-testid="dm-swap-give">${opt(giveList)}</select></label>
                   <label class="dm-field"><span>We receive</span><select data-testid="dm-swap-take">${opt(takeList, true)}</select></label>
                   <div class="dm-row">${btn('swap', 'Propose exchange', !atWar)}</div>`
                : `<p class="dm-empty">${takeList.length ? 'We know nothing they lack.' : giveList.length ? 'They know nothing we lack.' : 'Our scholars know the same things.'}</p>`
            }
          </section>
          <section class="dm-card">
            <h4>Gold for knowledge</h4>
            ${
              takeList.length
                ? `<label class="dm-field"><span>Buy</span><select data-testid="dm-buy-tech">${opt(takeList, true)}</select></label>
                   <div class="dm-row">${btn('buy', `Offer <b data-testid="dm-buy-price">${ask}</b> gold`, !atWar && treasury >= ask, treasury >= ask ? '' : 'Not enough gold')}</div>`
                : ''
            }
            ${
              giveList.length
                ? `<label class="dm-field"><span>Sell</span><select data-testid="dm-sell-tech">${opt(giveList)}</select></label>
                   <div class="dm-row">${btn('sell', `Ask <b data-testid="dm-sell-price">${bid}</b> gold`, !atWar && bid > 0, bid > 0 ? '' : 'They cannot pay')}</div>`
                : ''
            }
            ${!takeList.length && !giveList.length ? emptyState({ compact: true, icon: 'swap', line: 'Nothing to trade.', sub: 'Neither of you knows an advance the other lacks.' }).replace('class="empty-state', 'class="dm-empty empty-state') : ''}
          </section>
          <section class="dm-card">
            <h4>Envoys &amp; demands</h4>
            <div class="dm-row">
              ${btn('embassy', 'Exchange embassies', !atWar && !me.embassies.includes(civId), me.embassies.includes(civId) ? 'Embassy already open' : '')}
              ${btn('maps', 'Share maps', !atWar)}
              ${btn('tribute', `Demand ${tribute} gold`, !atWar && tribute > 0, tribute > 0 ? 'Demand tribute' : 'Their coffers are empty')}
              ${btn('withdraw', intrusions ? `Withdraw troops (${intrusions})` : 'Withdraw troops', !atWar && intrusions > 0, atWar ? 'Not while at war' : intrusions ? `Demand they pull ${intrusions} unit${intrusions === 1 ? '' : 's'} out of our lands` : 'None of their troops are in our lands')}
            </div>
            <div class="dm-row dm-gift">
              <label class="dm-field dm-inline"><span>Gift</span>
                <select data-testid="dm-gift-amt" ${treasury > 0 ? '' : 'disabled'}>
                  ${giftAmts.map((n) => `<option value="${n}">${n}</option>`).join('')}
                  ${treasury > 0 ? `<option value="${treasury}">All (${treasury})</option>` : '<option value="0">0</option>'}
                </select>
              </label>
              ${btn('gift', 'Send gift', treasury > 0)}
            </div>
          </section>
        </div>
        <div class="btn-row dm-footer">
          <button type="button" class="menu-btn secondary" data-testid="dm-back">All leaders</button>
          <button type="button" class="menu-btn" data-testid="dm-close">Take leave</button>
        </div>
      </div>
    </div>`;
  if (keepBust) overlay.querySelector('[data-testid="dm-portrait"]')?.replaceWith(keepBust);
  else bindPortraits(host, overlay);
  const close = () => {
    meeting = null;
    host.hideOverlay();
    g.screen = 'playing';
    host.screen = 'playing';
    host.updateHUD();
  };
  overlay.querySelector('[data-testid="btn-modal-close"]')?.addEventListener('click', close);
  overlay.querySelector('[data-testid="dm-close"]')?.addEventListener('click', close);
  overlay.querySelector('[data-testid="dm-back"]')?.addEventListener('click', () => {
    meeting = null;
    host.showDiplo();
  });
  const sel = (id: string) => overlay.querySelector(`[data-testid="${id}"]`) as HTMLSelectElement | null;
  sel('dm-buy-tech')?.addEventListener('change', (e) => {
    const t = (e.target as HTMLSelectElement).value;
    const p = techAskPrice(g, civId, pid, t);
    const b = overlay.querySelector('[data-testid="dm-buy-price"]');
    if (b) b.textContent = String(p);
    const button = overlay.querySelector('[data-dm="buy"]') as HTMLButtonElement | null;
    if (button) button.disabled = atWar || me.gold < p;
  });
  sel('dm-sell-tech')?.addEventListener('change', (e) => {
    const t = (e.target as HTMLSelectElement).value;
    const p = techBidPrice(g, civId, pid, t);
    const b = overlay.querySelector('[data-testid="dm-sell-price"]');
    if (b) b.textContent = String(p);
    const button = overlay.querySelector('[data-dm="sell"]') as HTMLButtonElement | null;
    if (button) button.disabled = atWar || p <= 0;
  });
  const propose = (p: Proposal) => {
    const r = g.playerPropose(civId, p);
    host.updateHUD();
    showDiploMeeting(host, civId, r.accepted ? `${r.reason}` : r.reason, r.accepted ? 'yes' : 'no');
    if (r.accepted && r.message) host.showToast(r.message);
  };
  overlay.querySelectorAll('[data-dm]').forEach((el) => {
    el.addEventListener('click', () => {
      const kind = (el as HTMLElement).dataset.dm!;
      switch (kind) {
        case 'ceasefire':
        case 'peace':
        case 'alliance':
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
  const ev = list[0];
  if (!ev) return false;
  renderEvent(host, overlay, ev, onDone);
  return true;
}

function eventDetails(g: Game, ev: DiploEvent): string {
  const me = g.civs[g.config.playerCivId]!;
  switch (ev.kind) {
    case 'demand-tribute':
      return `<p class="de-detail">Demand: <b>${ev.gold ?? 0} gold</b> · Our treasury: <b data-testid="de-treasury">${Math.floor(me.gold)}</b></p>`;
    case 'propose-tech-swap':
      return `<p class="de-detail">They offer <b>${esc(techName(ev.giveTech ?? ''))}</b> for our <b>${esc(techName(ev.takeTech ?? ''))}</b>.</p>`;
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
    <div class="modal diplo-event-modal ${warTone ? 'de-hostile' : ''}" data-testid="diplo-event-modal" data-kind="${ev.kind}" role="alertdialog" aria-label="${esc(eventTitle(ev))}">
      ${host.modalTitlebar(esc(eventTitle(ev)), outcome ? '' : remaining > 1 ? `${remaining} envoys waiting` : '', 'diplo-event-x')}
      <div class="modal-body de-body">
        <div class="de-stage">
          ${portraitHtml(ev.from, 'de-portrait', 'de-portrait')}
          <div class="de-who">
            <strong>${g.civs[ev.from] ? `${esc(rulerTitle(g.civs[ev.from]!))} ` : ''}${esc(c.leader)}</strong>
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
  const finish = () => {
    if (showNextDiploEvent(host, onDone)) return;
    host.hideOverlay();
    g.screen = 'playing';
    host.screen = 'playing';
    host.updateHUD();
    onDone?.();
  };
  const answer = (accept: boolean) => {
    const msg = resolveDiploEvent(g, ev, accept);
    host.updateHUD();
    if (msg) renderEvent(host, overlay, ev, onDone, msg);
    else finish();
  };
  overlay.querySelector('[data-testid="diplo-event-continue"]')?.addEventListener('click', finish);
  overlay.querySelector('[data-testid="diplo-event-accept"]')?.addEventListener('click', () => answer(true));
  overlay.querySelector('[data-testid="diplo-event-decline"]')?.addEventListener('click', () => answer(false));
  overlay.querySelector('[data-testid="diplo-event-x"]')?.addEventListener('click', () => {
    if (outcome) finish();
    else answer(!choices.decline);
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
  const leader = CIVS[pid]!.leader;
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
