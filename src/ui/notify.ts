/**
 * Notifications stack (DIRECTION §5.4, §12 task 25). World events (growth, disorder,
 * completed builds, audiences, raids) collect on the right edge of the map instead of
 * the old status bar and production toasts.
 *   Desktop: 44 px pills (icon disc, text, time). Phone: 44 px discs with an unread dot;
 *   a fresh item shows its text for a few seconds, then folds to the disc.
 *   Tap jumps the camera (or opens the item). Swipe right (or the × on hover) dismisses.
 *   At most 5 show; the rest collapse into "+N", which opens the full list.
 */
import { glyph } from './glyphs';

export type NotifKind = 'food' | 'shield' | 'gold' | 'science' | 'unhappy' | 'happy' | 'trade' | 'war' | 'diplo' | 'leader' | 'info';

export interface Notif {
  id: string;
  kind: NotifKind;
  text: string;
  turn: number;
  x?: number;
  y?: number;
  cityId?: number;
  /** Leader portrait (civ id) for audience requests. */
  civId?: number;
  unread?: boolean;
  born?: number;
  /** STALE-TOAST-LABEL (b219): the turn the news happened in (turn-end processing), when older than `turn`. */
  newsTurn?: number;
  /** What a tap does when there is no place to jump to (e.g. a new advance opens the tech tree). */
  onOpen?: () => void;
  /** b227 #7: mirrors a line of the turn report; hidden while that report is on screen. */
  fromReport?: boolean;
}

export interface NotifHost {
  root: HTMLElement;
  sheetIcon(name: string, title?: string): string;
  leaderPortraitSrc(civId: number): string;
  jumpTo(x: number, y: number, cityId?: number): void;
  openCityById(id: number): void;
  isCompact(): boolean;
  game: { turn: number } | null;
}

const MAX_SHOWN = 5;
const PIXEL: Partial<Record<NotifKind, string>> = {
  food: 'food', shield: 'shield', gold: 'gold', science: 'science', unhappy: 'unhappy', happy: 'happy', trade: 'trade',
};

/** Pick an icon from the wording of a report line. */
export function notifKindFor(text: string, kind = ''): NotifKind {
  const t = text.toLowerCase();
  // NOTICE-ICON-MISMATCH: a unit lost to upkeep reads the same after End Turn as after a load
  // (the load path set war / shield itself; the turn report path fell through to info).
  // SILENT-DISBAND-ON-CAPTURE: "Alpine Troops in Memphis (supported by Giza) disbanded."
  if (/cannot pay unit upkeep|will be disbanded|unit disbanded|\(supported by [^)]*\) disbanded/.test(t)) return /undefended/.test(t) ? 'war' : 'shield';
  if (/\b(built|builds|completed?|finished|produced)\b/.test(t) && !/captur|destroy/.test(t)) return 'shield';
  if (kind === 'diplomacy' || /treaty|peace|alliance|embassy|audience|envoy|ceasefire|cease-fire/.test(t)) return 'diplo';
  if (/captur|destroy|lost|attack|barbarian|raid|pillag|war\b|defeat|killed|sunk/.test(t)) return 'war';
  if (/disorder|riot|unhappy|revolt/.test(t)) return 'unhappy';
  if (/celebrat|we love/.test(t)) return 'happy';
  if (/grew|growth|starv|famine|food/.test(t)) return 'food';
  if (/built|complete|produc|build|wonder/.test(t)) return 'shield';
  if (/treasury|gold|sold|tax/.test(t)) return 'gold';
  if (/discover|learn|research|advance/.test(t) || kind === 'tech') return 'science';
  if (/trade route|caravan|market/.test(t)) return 'trade';
  return 'info';
}

/**
 * UPKEEP-NOTICE-TRUNCATED-390: notices the player must act on before next turn (a unit
 * disbanded for upkeep, a city left undefended, starvation). On a phone they unfold on
 * 2-3 lines (not one clipped line) and stay up long enough to read.
 */
export function isImportantNotif(text: string): boolean {
  return /cannot pay unit upkeep|undefended|starv|famine|will be disbanded/i.test(text) || notifRank(text) === 0;
}

/**
 * NOTICE-SLOT-PRIORITY: how urgent a notice is, for the visible slots and the unfolded ones.
 * 0 = losing a unit or a city, 1 = starving / shrinking, 2 = everything else (news, info).
 */
export function notifRank(text: string): number {
  if (/cannot pay unit upkeep|will be disbanded|unit disbanded|\(supported by [^)]*\) disbanded|undefended|\bhas fallen to\b|\brevolted and joined\b|^civil war!|\b(we|you) lost\b/i.test(text)) return 0;
  if (/starv|famine|shrink/i.test(text)) return 1;
  return 2;
}

/**
 * A short phone form that leads with the key fact, or null to show the text as is:
 * "Byblos cannot pay unit upkeep (-1 shields): Warrior, its only defender, will be disbanded
 * next turn, leaving Byblos undefended. …" → "Byblos: Warrior (only defender) will be
 * disbanded next turn".
 */
export function shortNotifText(text: string): string | null {
  const m = /^(.+?) cannot pay unit upkeep \([^)]*\): (.+?) will be disbanded ([^.]*?)(?:, leaving [^.]*)?\.(?:\s|$)/.exec(text);
  if (!m) return null;
  const who = m[2]!.replace(/,\s*its only defender,?/g, ' (only defender)').replace(/,\s*$/, '').trim();
  return `${m[1]}: ${who} will be disbanded ${m[3]!.trim()}`;
}

/** How long a fresh notice stays unfolded on a phone (ms); important ones longer. */
const FOLD_MS = 3200;
const FOLD_IMPORTANT_MS = 9000;

export class Notifications {
  items: Notif[] = [];
  private host: NotifHost;
  private seen = new Map<string, { first: number; last: number }>();
  private seenGame: unknown = null;
  private foldTimer: number | null = null;
  private listOpen = false;

  constructor(host: NotifHost) {
    this.host = host;
  }

  private el(): HTMLElement | null {
    return this.host.root.querySelector('[data-testid="notif-stack"]');
  }

  /** Add (or refresh) a notification; newest first. */
  push(n: Omit<Notif, 'turn' | 'born' | 'unread'> & { turn?: number }): void {
    const turn = n.turn ?? this.host.game?.turn ?? 0;
    // STALE-TOAST-THIS-TURN (b229 #1): the b228 first-seen rule for every chip, not only
    // report lines: a notice pushed again on the next turn (a standing "builds Warrior", a
    // line the report repeats) keeps the turn it first showed instead of reading 'this turn'
    // again. Only an unbroken run of turns carries it.
    if (this.seenGame !== this.host.game) {
      this.seenGame = this.host.game;
      this.seen = new Map();
    }
    const seen = this.seen.get(n.text);
    const first = seen && seen.last >= turn - 1 && seen.first < turn ? seen.first : turn;
    this.seen.set(n.text, { first, last: turn });
    if (this.seen.size > 400) this.seen.delete(this.seen.keys().next().value as string);
    if (first < turn && (n.newsTurn === undefined || n.newsTurn > first)) n = { ...n, newsTurn: first };
    // TICKER-DUPLICATES (b176-8, Kish starving each turn): the same notice again replaces the
    // older copy instead of stacking (now · T121 · T122).
    this.items = this.items.filter((o) => o.id !== n.id && o.text !== n.text);
    this.items.unshift({ ...n, turn, unread: true, born: performance.now() });
    if (this.items.length > 30) this.items.length = 30;
    this.render(true);
  }

  /** A new turn: last turn's items that were never opened stay, older ones go. */
  newTurn(turn: number): void {
    // STALE-ADVANCE-TOAST (b178): an advance pill is news for the turn it came; the card,
    // the picker and the turn report already told it, so it does not ride into the next turn.
    // STALE-TOASTS (b214): last turn's pills leave when a new turn opens; only an audience
    // request still waiting on an answer carries over.
    this.items = this.items.filter((o) => o.unread && (o.turn >= turn || (o.kind === 'leader' && o.turn >= turn - 1)));
    this.listOpen = false;
    this.render();
  }

  dismiss(id: string): void {
    this.items = this.items.filter((o) => o.id !== id);
    this.render();
  }

  clear(): void {
    this.items = [];
    this.listOpen = false;
    this.render();
  }

  private icon(n: Notif): string {
    if (n.kind === 'leader' && n.civId !== undefined) {
      return `<img class="notif-lead" src="${this.host.leaderPortraitSrc(n.civId)}" alt="" onerror="this.remove()">`;
    }
    const px = PIXEL[n.kind];
    if (px) return `<span class="notif-px">${this.host.sheetIcon(px, '')}</span>`;
    const g = n.kind === 'war' ? 'sword' : n.kind === 'diplo' ? 'diplo' : 'info';
    return glyph(g, 'glyph notif-glyph');
  }

  private when(n: Notif): string {
    const t = this.host.game?.turn ?? n.turn;
    // TOAST-LINGER (b180-15): turns, not clock time; 'now' read as stuck for the whole turn.
    // STALE-TOAST-LABEL (b219): the end-of-turn news pushed as the new turn opens happened last
    // turn; it no longer reads 'this turn'.
    const at = Math.min(n.turn, n.newsTurn ?? n.turn);
    return at >= t ? 'this turn' : at === t - 1 ? 'last turn' : `T${at}`;
  }

  private row(n: Notif, unfold = false): string {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const jump = n.x !== undefined || n.cityId !== undefined || !!n.onOpen;
    const important = isImportantNotif(n.text);
    const shown = important && this.host.isCompact() ? shortNotifText(n.text) ?? n.text : n.text;
    return `<li class="notif-item notif--${n.kind}${n.unread ? ' is-unread' : ''}${important ? ' is-important' : ''}${unfold ? ' unfold' : ''}${n.fromReport ? ' is-report' : ''}" data-notif="${esc(n.id)}" data-testid="notif">
      <button type="button" class="notif" data-notif-open="${esc(n.id)}" title="${esc(n.text)}${jump ? ' — show' : ''}" aria-label="${esc(n.text)}">
        <span class="notif-ico" aria-hidden="true">${this.icon(n)}</span>
        <span class="notif-text" data-testid="notif-text">${esc(shown)}</span>
        <span class="notif-when">${this.when(n)}</span>
      </button>
      <button type="button" class="notif-x" data-notif-x="${esc(n.id)}" aria-label="Dismiss" title="Dismiss">${glyph('close')}</button>
    </li>`;
  }

  render(fresh = false): void {
    const el = this.el();
    if (!el) return;
    // NOTICE-SLOT-PRIORITY: unread notices that cost a unit or a city lead, then starvation,
    // then news; newest first within each. (Newest-first alone let a climate note push
    // 'X is starving… shrink next turn' out of the unfolded slots.)
    const rank = (n: Notif) => (n.unread ? notifRank(n.text) : 2);
    const ordered = this.items.map((n, i) => ({ n, i })).sort((a, b) => rank(a.n) - rank(b.n) || a.i - b.i).map((x) => x.n);
    const shown = this.listOpen ? ordered : ordered.slice(0, MAX_SHOWN);
    const extra = this.items.length - shown.length;
    // Up to 3 unfold when fresh (phone): unread important notices in that order, then the newest.
    const unfold = new Set<Notif>();
    for (const n of shown) {
      if (unfold.size >= 3) break;
      if (n.unread && isImportantNotif(n.text)) unfold.add(n);
    }
    if (unfold.size < 3 && shown[0]) unfold.add(shown.includes(this.items[0]!) ? this.items[0]! : shown[0]);
    const paint = (list: Notif[], more: number) => {
      el.innerHTML = list.length
        ? `<ul class="notif-list">${list.map((n) => this.row(n, unfold.has(n))).join('')}</ul>${
            more > 0
              ? `<button type="button" class="notif-more" data-notif-more data-testid="notif-more" aria-label="${more} more notifications">+${more}</button>`
              : this.listOpen && this.items.length > MAX_SHOWN
                ? `<button type="button" class="notif-more" data-notif-less aria-label="Fewer notifications">${glyph('chevup')}</button>`
                : ''
          }`
        : '';
    };
    paint(shown, extra);
    // TOAST-TRUNCATED (b194): desktop notices wrap to whole lines, so a tall stack could run
    // under the Next Unit disc (1024 wide). Fold the oldest into "+N" until it clears the disc.
    if (!this.listOpen && !this.host.isCompact() && shown.length > 1) {
      const disc = document.querySelector<HTMLElement>('.hud2 .next-disc');
      const d = disc && disc.offsetParent ? disc.getBoundingClientRect() : null;
      if (d && d.height > 0) {
        let list = shown.slice();
        const clash = () => {
          const r = el.getBoundingClientRect();
          return r.height > 0 && r.bottom > d.top - 8 && r.left < d.right && r.right > d.left;
        };
        while (list.length > 1 && clash()) {
          list = list.slice(0, -1);
          paint(list, this.items.length - list.length);
        }
      }
    }
    el.classList.toggle('hidden', !shown.length);
    el.classList.toggle('is-list', this.listOpen);
    if (fresh) {
      // Phone: the newest item unfolds its text for a moment.
      el.classList.add('is-fresh');
      if (this.foldTimer !== null) window.clearTimeout(this.foldTimer);
      const important = shown.some((n) => n.unread && isImportantNotif(n.text));
      el.classList.toggle('has-important', important);
      this.foldTimer = window.setTimeout(() => {
        this.el()?.classList.remove('is-fresh', 'has-important');
        this.foldTimer = null;
      }, important ? FOLD_IMPORTANT_MS : FOLD_MS);
    }
  }

  /** Wire click, keyboard and swipe on the stack host (once per HUD mount). */
  bind(): void {
    const el = this.el();
    if (!el) return;
    el.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      const x = t.closest('[data-notif-x]') as HTMLElement | null;
      if (x) {
        this.dismissAnimated(x.dataset.notifX!);
        return;
      }
      if (t.closest('[data-notif-more]')) {
        this.listOpen = true;
        this.render();
        return;
      }
      if (t.closest('[data-notif-less]')) {
        this.listOpen = false;
        this.render();
        return;
      }
      const open = t.closest('[data-notif-open]') as HTMLElement | null;
      if (!open) return;
      if (open.dataset.swiped === '1') return;
      this.open(open.dataset.notifOpen!);
    });
    // Swipe right to dismiss (touch and mouse drag).
    let drag: { id: string; x0: number; y0: number; li: HTMLElement; pid: number; moved: boolean } | null = null;
    el.addEventListener('pointerdown', (ev) => {
      const li = (ev.target as HTMLElement).closest('.notif-item') as HTMLElement | null;
      if (!li || (ev.target as HTMLElement).closest('[data-notif-x]')) return;
      drag = { id: li.dataset.notif!, x0: ev.clientX, y0: ev.clientY, li, pid: ev.pointerId, moved: false };
    });
    el.addEventListener('pointermove', (ev) => {
      if (!drag || ev.pointerId !== drag.pid) return;
      const dx = ev.clientX - drag.x0;
      const dy = ev.clientY - drag.y0;
      if (!drag.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        drag.moved = true;
        try {
          drag.li.setPointerCapture(ev.pointerId);
        } catch {
          /* ignore */
        }
      }
      if (drag.moved) {
        const d = Math.max(0, dx);
        drag.li.style.transform = `translateX(${d}px)`;
        drag.li.style.opacity = String(Math.max(0.2, 1 - d / 160));
      }
    });
    const end = (ev: PointerEvent) => {
      if (!drag || ev.pointerId !== drag.pid) return;
      const d = drag;
      drag = null;
      if (!d.moved) return;
      const btn = d.li.querySelector('[data-notif-open]') as HTMLElement | null;
      if (btn) {
        btn.dataset.swiped = '1';
        window.setTimeout(() => delete btn.dataset.swiped, 50);
      }
      if (ev.clientX - d.x0 > 60) this.dismissAnimated(d.id);
      else {
        d.li.style.transform = '';
        d.li.style.opacity = '';
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  private dismissAnimated(id: string): void {
    const li = this.el()?.querySelector(`[data-notif="${CSS.escape(id)}"]`) as HTMLElement | null;
    if (!li || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.dismiss(id);
      return;
    }
    li.classList.add('is-leaving');
    window.setTimeout(() => this.dismiss(id), 160);
  }

  open(id: string): void {
    const n = this.items.find((o) => o.id === id);
    if (!n) return;
    n.unread = false;
    if (n.onOpen && n.x === undefined && n.cityId === undefined) n.onOpen();
    else if (n.cityId !== undefined && n.x === undefined) this.host.openCityById(n.cityId);
    else if (n.x !== undefined && n.y !== undefined) this.host.jumpTo(n.x, n.y, n.cityId);
    this.render();
  }
}
