/**
 * PANEL-X-CLICKTHROUGH-MAP: a press meant for a panel must never become a map order.
 *
 * Root cause. The map canvas only acts on a pointer sequence that starts on it, and none of
 * the panels over the map is inside the canvas, so a single click on a panel button never
 * reached the map. What did reach it was the press right after a panel vanished: every
 * panel closes synchronously on click (the Turn Report X, the advisor card buttons, Save /
 * Load, Diplomacy, the City window, the modal X…), and the closing window's fade-out copy
 * (motion.ts) is `pointer-events: none`. So
 *   - the second click of a double click (or a quick second tap, or a press that was aimed
 *     while the fade was still showing) went straight to the canvas under it: a Goto
 *     preview, a "No route" / "Unexplored land" toast, a real step for the selected unit,
 *     and through `dblclick` the city under the button opened;
 *   - a panel that closes by itself (the 14 s Turn Report fade, the 3.5 s quiet-year note,
 *     the advisor card's timeout) could vanish between aiming and pressing, and the press
 *     landed on the map where its button had been.
 *
 * The same press can instead land on a HUD control that the closed panel covered (the ☰
 * menu under a dialog's X on a phone); inside the pressed control's rectangle the second
 * click of that double click / double tap (click detail ≥ 2) is swallowed too.
 *
 * The fix is one guard in the map's own input path (App.onMapPointerDown / onMapDblClick /
 * onMapContextMenu ask `mapShieldBlocks`), armed centrally:
 *   - a press on any page element that is not the map canvas remembers its control's
 *     rectangle and the panel it sits in (capture phase, before the handler closes it);
 *   - one MutationObserver sees any map-covering surface close (hidden / removed / faded),
 *     whoever closed it. A close of the panel a control was just pressed in arms the shield; so does
 *     a surface that closed by itself (`noteSurfaceAutoClosed`, called by the fade timers).
 * A surface closed by a press on one of its controls shields that control's spot (inflated a
 * little) for 400 ms: the rest of the screen stays live, so a deliberate quick press
 * elsewhere still works, and a deliberate tap on the same spot a moment later (≥ 400 ms, on
 * touch or mouse) is a normal map tap again. A surface that closed by itself shields its whole
 * former rectangle for 400 ms and the whole map for 300 ms, since nobody chose that moment. A swallowed press
 * also voids the dblclick / contextmenu that follows it.
 */

type Rect = { left: number; top: number; right: number; bottom: number };

const DRAWER_SURFACES = '[data-testid="hud-drawer"], [data-testid="drawer-scrim"]';
const NOTIF_STACK = '[data-testid="notif-stack"]';

/** Surfaces that sit over the map and close (a close is what lets a press fall through). */
export const MAP_SURFACES = [
  '[data-testid="overlay"]',
  '[data-testid="turn-report"]',
  '[data-testid="advisor-popup"]',
  '[data-testid="goto-hint"]',
  '[data-testid="tile-info"]',
  '[data-testid="units-here"]',
  '[data-testid="moment-layer"]',
  '[data-testid="herald"]',
  '[data-testid="menu-panel"]',
  '[data-testid="coach-mark"]',
  '.confirm-layer',
  '.title-modal-host',
  // DRAWER-SCRIM-DOUBLETAP-MOVES / DRAWER-X-DOUBLETAP-OPENS-SCIENCE: the phone ☰ drawer and
  // its dark backdrop (open while #game has .drawer-open), the unit's More / Build action
  // sheets, and the notification list (open while the stack has .is-list).
  DRAWER_SURFACES,
  '[data-testid="action-sheet-host"]',
  NOTIF_STACK,
].join(', ');

/** Anywhere on the map after a surface closed. */
export const SHIELD_ANY_MS = 300;
/** Over the pressed control / the vanished surface: the trailing second press of a double
 *  click / tap (≈ 90–300 ms), never a deliberate tap a beat later (Overseer c10b: ≤ 400 ms). */
export const SHIELD_RECT_MS = 400;
/** A press that follows a surface closing this soon after a control press "caused" it. */
const PRESS_TO_CLOSE_MS = 400;

const st = {
  anyUntil: 0,
  rects: [] as { r: Rect; until: number; since: number }[],
  pressAt: -1e9,
  pressRect: null as Rect | null,
  /** The map-covering surfaces the last press was inside (its own panel, outermost last). */
  pressSurfaces: [] as Element[],
  swallowedAt: -1e9,
  /** CLICKTHROUGH-TOAST: the pointer that pressed a panel control is still down/clicking. */
  seqId: -1 as number,
  seqClosed: false,
  /** REPORT-X-CLICKTHROUGH: the control the sequence started on (any panel, listed or not). */
  pressEl: null as Element | null,
  /** Last press that started on the map (its own panels re-render: not a panel close). */
  mapPressAt: -1e9,
  installed: false,
};

const now = () => performance.now();

function inflate(r: DOMRect | Rect, by: number): Rect {
  return { left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by };
}

function inShieldRect(x: number, y: number, t: number): boolean {
  return st.rects.some((s) => t < s.until && x >= s.r.left && x <= s.r.right && y >= s.r.top && y <= s.r.bottom);
}

function arm(rect: Rect | null, anywhere: boolean, ms = SHIELD_RECT_MS): void {
  const t = now();
  if (anywhere) st.anyUntil = Math.max(st.anyUntil, t + SHIELD_ANY_MS);
  st.rects = st.rects.filter((x) => x.until > t);
  if (rect && rect.right > rect.left && rect.bottom > rect.top) st.rects.push({ r: rect, until: t + ms, since: t });
}

/**
 * REPORT-X-CLICKTHROUGH (prod, ~1 in 12 closes after #140): a press aimed at a panel's X can
 * reach the canvas while the panel is still sliding in (its entry animation moves the X under
 * the pointer), or just after it re-rendered / closed under a slow press. Any open surface
 * that is animating shields its rectangle; a surface that closed or re-rendered shields its
 * last rectangle for SHIELD_SURFACE_MS.
 */
export const SHIELD_SURFACE_MS = 350;
const surfaceRects = new Map<Element, Rect>();
/** Map-only shields (a closed / re-rendered surface): never swallow a click on a panel. */
const surfaceShields: { r: Rect; until: number }[] = [];
function armSurface(r: Rect): void {
  const t = now();
  for (let i = surfaceShields.length - 1; i >= 0; i--) if (surfaceShields[i]!.until <= t) surfaceShields.splice(i, 1);
  surfaceShields.push({ r, until: t + SHIELD_SURFACE_MS });
}
function inSurfaceShield(x: number, y: number): boolean {
  const t = now();
  return surfaceShields.some((s) => t < s.until && x >= s.r.left && x <= s.r.right && y >= s.r.top && y <= s.r.bottom);
}

function animating(el: Element): boolean {
  try {
    // Entry / exit transitions only (finite, short): a looping pulse on a badge is not motion.
    return el.getAnimations({ subtree: false }).some((a) => {
      if (a.playState !== 'running') return false;
      const t = a.effect?.getComputedTiming();
      return !!t && Number.isFinite(t.endTime as number) && Number(t.endTime) <= 1500;
    });
  } catch {
    return false;
  }
}

function inAnimatingSurface(x: number, y: number): boolean {
  if (typeof document === 'undefined') return false;
  for (const el of document.querySelectorAll(MAP_SURFACES)) {
    if (!openNow(el) || !animating(el)) continue;
    const r = inflate(el.getBoundingClientRect(), 24);
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  }
  return false;
}

/** True when a map press at (x, y) belongs to a panel that just closed (and records it). */
export function mapShieldBlocks(x: number, y: number): boolean {
  const t = now();
  let hit = t < st.anyUntil;
  if (!hit) hit = inShieldRect(x, y, t);
  if (!hit) hit = inSurfaceShield(x, y) || inAnimatingSurface(x, y);
  if (hit) st.swallowedAt = t;
  return hit;
}

/** The shield is up at (x, y) (no side effect): the hover outline waits too. */
export function mapShieldCovers(x: number, y: number): boolean {
  const t = now();
  return t < st.anyUntil || inShieldRect(x, y, t) || t - st.swallowedAt < 400;
}

/** A dblclick / contextmenu whose press was swallowed (or that came right after a close). */
export function mapShieldBlocksFollowUp(x: number, y: number): boolean {
  if (now() - st.swallowedAt < 700) return true;
  return mapShieldBlocks(x, y);
}

/**
 * TURNREPORT-X-CLICKTHROUGH: a surface that closes by itself vanishes under a pointer already
 * travelling to its close button; that press comes well after the 400 ms rect shield (QA: the
 * Turn Report's X, then "No route to that tile."). Its X stays shielded this long.
 */
export const SHIELD_AUTO_CLOSE_X_MS = 1200;
const CLOSE_CONTROLS = '[data-testid$="-close"], [data-testid$="-x"], .turn-report-x, [aria-label="Close"]';
const DISMISS_CONTROLS = 'button, [role="button"], a[href]';

/** A surface closed by itself (timer): presses aimed at it must not hit the map. */
export function noteSurfaceAutoClosed(el: Element | null | undefined): void {
  let rect: Rect | null = null;
  if (el && el.isConnected) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) rect = inflate(r, 6);
    // MARSHAL-THANKYOU-CLICKTHROUGH: not only an X: every button on a card that went by
    // itself (Thank you, Don't advise me, Show me, a toast's or moment card's Continue…)
    // may be what the pointer is travelling to.
    el.querySelectorAll(`${CLOSE_CONTROLS}, ${DISMISS_CONTROLS}`).forEach((x) => {
      const xr = x.getBoundingClientRect();
      if (xr.width > 0 && xr.height > 0) arm(inflate(xr, 10), false, SHIELD_AUTO_CLOSE_X_MS);
    });
  }
  arm(rect, true);
}

function visibleBefore(oldClass: string | null): boolean {
  return !/\b(hidden|is-parked|is-out)\b/.test(oldClass ?? '');
}

function closedNow(el: Element): boolean {
  return el.classList.contains('hidden') || el.classList.contains('is-parked') || el.classList.contains('is-out') || el.hasAttribute('hidden');
}

/** The pressed control left the screen (removed, display:none, hidden or click-through fade). */
function controlGone(el: Element): boolean {
  if (!el.isConnected) return true;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return true;
  for (let a: Element | null = el; a; a = a.parentElement) if (closedNow(a)) return true;
  // visibility and pointer-events inherit: the control's own computed value says it all.
  const cs = getComputedStyle(el);
  return cs.visibility === 'hidden' || cs.pointerEvents === 'none';
}

/** Is this surface open (on screen over the map) right now? */
function openNow(el: Element): boolean {
  if (!el.isConnected) {
    // Swapped for a fresh copy (a re-render) is not a close.
    const id = el.getAttribute('data-testid');
    const again = id ? document.querySelector(`[data-testid="${id}"]`) : null;
    return !!again && again !== el && openNow(again);
  }
  // The drawer and its backdrop are always in the DOM: open is a class on the shell.
  if (el.matches(DRAWER_SURFACES)) return !!el.closest('.drawer-open');
  // The notification stack stays on screen; only its expanded list covers the map.
  if (el.matches(NOTIF_STACK)) return el.classList.contains('is-list') && !closedNow(el);
  return !closedNow(el);
}

/**
 * Install once. `isMap(target)` tells the map canvas apart from every other element: presses
 * there are map presses, anything else is a panel / HUD control.
 */
export function installMapShield(isMap: (t: EventTarget | null) => boolean): void {
  if (st.installed || typeof window === 'undefined') return;
  st.installed = true;
  const swallow = (e: Event) => {
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
  };
  const onPress = (e: Event) => {
    if (isMap(e.target)) {
      st.mapPressAt = now();
      st.seqId = -1;
      st.seqClosed = false;
      return;
    }
    const el = e.target instanceof Element ? e.target : null;
    if (!el) return;
    st.seqId = (e as PointerEvent).pointerId ?? 0;
    st.seqClosed = false;
    st.pressEl = el.closest('button, a, [role="button"], [data-testid]') ?? el;
    st.pressAt = now();
    st.pressSurfaces = [];
    // Only a surface that is open at the press can be closed by it.
    for (let a: Element | null = el.closest(MAP_SURFACES); a; a = a.parentElement?.closest(MAP_SURFACES) ?? null) if (openNow(a)) st.pressSurfaces.push(a);
    const ctl = el.closest('button, a, [role="button"], input, label, li') ?? el;
    const r = ctl.getBoundingClientRect();
    st.pressRect = r.width > 0 && r.height > 0 ? inflate(r, 8) : null;
  };
  window.addEventListener('pointerdown', onPress, true);
  // CLICKTHROUGH-TOAST: a panel that closed during a press (its X) owns the rest of that
  // pointer sequence: the pointerup and click that land on the map under it are swallowed,
  // so no "Unexplored land" toast or order follows the close.
  const tail = (e: Event) => {
    if (st.seqId < 0) return;
    const pe = e as PointerEvent;
    const same = e.type === 'click' || e.type === 'mouseup' || (pe.pointerId ?? 0) === st.seqId;
    if (!same) return;
    if (!st.seqClosed && st.pressSurfaces.length && st.pressSurfaces.some((el) => !openNow(el))) st.seqClosed = true;
    // Document level: whatever panel it was in (listed surface or not), a pressed control
    // that is gone by now (removed, hidden, faded) closed during this press.
    if (!st.seqClosed && st.pressEl && controlGone(st.pressEl)) st.seqClosed = true;
    const closing = st.seqClosed;
    if (e.type === 'click') {
      st.seqId = -1;
      st.seqClosed = false;
    }
    if (closing && isMap(e.target)) {
      st.swallowedAt = now();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (e.cancelable) e.preventDefault();
    }
  };
  window.addEventListener('pointerup', tail, true);
  window.addEventListener('mouseup', tail, true);
  window.addEventListener(
    'click',
    (e) => {
      tail(e);
      if (isMap(e.target)) return;
      // The second click of a double click / double tap (detail ≥ 2) on a control that just
      // closed its panel lands on whatever was under it (the ☰ menu, a HUD button, the next
      // dialog): it belongs to the closed control, not to the new target. Separate clicks
      // (detail 1) always go through, however quick.
      // DISBAND-CONFIRM-REARM: an armed confirm ('Confirm? (8s)') always takes its press.
      const armedConfirm = e.target instanceof Element && !!e.target.closest('[data-action].armed');
      if (e.detail >= 2 && !armedConfirm && inShieldRect(e.clientX, e.clientY, now())) {
        swallow(e);
        return;
      }
      // The click (after pointerup) is when most panels close: keep the press "fresh".
      if (now() - st.pressAt < 2000) st.pressAt = now();
    },
    true
  );
  if (typeof MutationObserver === 'undefined' || !document.body) return;
  // A re-render (hide + show, or a node swapped for a fresh copy) is not a close: only a
  // surface still gone when the observer runs counts. Only the panel the press was in counts
  // (its X, its buttons, the drawer's backdrop): another surface closing at the same moment
  // (a menu folding as a HUD button is pressed) is not this press's doing.
  new MutationObserver((muts) => {
    // REPORT-X-CLICKTHROUGH: remember where each open surface sits; one that closes, or whose
    // content is replaced (the turn report re-rendering under a held press), shields that spot.
    const changed = new Set<Element>();
    for (const m of muts) {
      const host = m.target instanceof Element ? (m.target.matches(MAP_SURFACES) ? m.target : m.target.closest(MAP_SURFACES)) : null;
      if (host) changed.add(host);
    }
    const byMap = now() - st.mapPressAt < 600;
    // A surface the player just closed with one of its own buttons is covered by that
    // button's press shield; this one is for closes nobody chose (timers, the game).
    const byOwnButton = (el: Element) => now() - st.pressAt < PRESS_TO_CLOSE_MS && !!st.pressEl && (el.contains(st.pressEl) || st.pressSurfaces.includes(el) || !st.pressEl.isConnected);
    for (const [el, r] of [...surfaceRects]) {
      if (byOwnButton(el)) {
        if (!openNow(el) || !el.isConnected) surfaceRects.delete(el);
        continue;
      }
      if (!openNow(el) || !el.isConnected) {
        surfaceRects.delete(el);
        if (!byMap) armSurface(r);
      } else if (changed.has(el) && !byMap) armSurface(r);
    }
    for (const el of changed) {
      if (!el.isConnected || !openNow(el)) continue;
      const b = el.getBoundingClientRect();
      if (b.width > 0 && b.height > 0) surfaceRects.set(el, inflate(b, 10));
    }
    if (now() - st.pressAt >= PRESS_TO_CLOSE_MS || !st.pressSurfaces.length) return;
    if (!st.pressSurfaces.some((el) => !openNow(el))) return;
    if (st.seqId >= 0) st.seqClosed = true;
    st.pressSurfaces = [];
    // Closed by a press on one of its controls: that control's spot is shielded.
    arm(st.pressRect, false);
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'], attributeOldValue: true, childList: true });
}

/** E2E / debug. */
export function mapShieldState() {
  return { anyUntil: st.anyUntil, rects: st.rects.length, now: now() };
}

(window as unknown as { __epochMapShield: () => unknown }).__epochMapShield = () => ({ ...st, pressSurfaces: st.pressSurfaces.map((e) => e.getAttribute('data-testid') ?? e.className), now: now() });
