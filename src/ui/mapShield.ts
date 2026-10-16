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
 * menu under a dialog's X on a phone); inside the pressed control's rectangle, for 300 ms
 * (a double click's second press, not a deliberate next step), that whole press sequence
 * is swallowed too.
 *
 * The fix is one guard in the map's own input path (App.onMapPointerDown / onMapDblClick /
 * onMapContextMenu ask `mapShieldBlocks`), armed centrally:
 *   - a press on any page element that is not the map canvas remembers its control's
 *     rectangle and the panel it sits in (capture phase, before the handler closes it);
 *   - one MutationObserver sees any map-covering surface close (hidden / removed / faded),
 *     whoever closed it. A close of the panel a control was just pressed in arms the shield; so does
 *     a surface that closed by itself (`noteSurfaceAutoClosed`, called by the fade timers).
 * A surface closed by a press on one of its controls shields that control's spot (inflated a
 * little) for 650 ms: the rest of the screen stays live, so a deliberate quick press
 * elsewhere still works. A surface that closed by itself shields its whole former rectangle
 * for 650 ms and the whole map for 300 ms, since nobody chose that moment. A swallowed press
 * also voids the dblclick / contextmenu that follows it.
 */

type Rect = { left: number; top: number; right: number; bottom: number };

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
].join(', ');

/** Anywhere on the map after a surface closed. */
export const SHIELD_ANY_MS = 300;
/** Over the pressed control / the vanished surface (covers a slow double click). */
export const SHIELD_RECT_MS = 650;
/**
 * Over the pressed control, for a press on another page control (HUD, the next dialog):
 * only the second press of a real double click / double tap, never a deliberate next step.
 */
export const SHIELD_UI_MS = 300;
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
  /** A HUD / panel press swallowed at pointerdown: its pointerup / click go too. */
  uiSwallowAt: -1e9,
  installed: false,
};

const now = () => performance.now();

function inflate(r: DOMRect | Rect, by: number): Rect {
  return { left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by };
}

function inShieldRect(x: number, y: number, t: number, ms = SHIELD_RECT_MS): boolean {
  return st.rects.some((s) => t < Math.min(s.until, s.since + ms) && x >= s.r.left && x <= s.r.right && y >= s.r.top && y <= s.r.bottom);
}

function arm(rect: Rect | null, anywhere: boolean): void {
  const t = now();
  if (anywhere) st.anyUntil = Math.max(st.anyUntil, t + SHIELD_ANY_MS);
  st.rects = st.rects.filter((x) => x.until > t);
  if (rect && rect.right > rect.left && rect.bottom > rect.top) st.rects.push({ r: rect, until: t + SHIELD_RECT_MS, since: t });
}

/** True when a map press at (x, y) belongs to a panel that just closed (and records it). */
export function mapShieldBlocks(x: number, y: number): boolean {
  const t = now();
  let hit = t < st.anyUntil;
  if (!hit) hit = inShieldRect(x, y, t);
  if (hit) st.swallowedAt = t;
  return hit;
}

/** A dblclick / contextmenu whose press was swallowed (or that came right after a close). */
export function mapShieldBlocksFollowUp(x: number, y: number): boolean {
  if (now() - st.swallowedAt < 700) return true;
  return mapShieldBlocks(x, y);
}

/** A surface closed by itself (timer): presses aimed at it must not hit the map. */
export function noteSurfaceAutoClosed(el: Element | null | undefined): void {
  let rect: Rect | null = null;
  if (el && el.isConnected) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) rect = inflate(r, 6);
  }
  arm(rect, true);
}

function visibleBefore(oldClass: string | null): boolean {
  return !/\b(hidden|is-parked|is-out)\b/.test(oldClass ?? '');
}

function closedNow(el: Element): boolean {
  return el.classList.contains('hidden') || el.classList.contains('is-parked') || el.classList.contains('is-out') || el.hasAttribute('hidden');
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
    if (isMap(e.target)) return;
    const el = e.target instanceof Element ? e.target : null;
    if (!el) return;
    // The second press of a double click / double tap on a control that just closed its
    // panel lands on whatever was under it (the ☰ menu, a HUD button, the next dialog):
    // that press belongs to the closed control, not to the new target.
    const pe = e as PointerEvent;
    if (inShieldRect(pe.clientX, pe.clientY, now(), SHIELD_UI_MS)) {
      st.uiSwallowAt = now();
      swallow(e);
      return;
    }
    st.pressAt = now();
    st.pressSurfaces = [];
    for (let a: Element | null = el.closest(MAP_SURFACES); a; a = a.parentElement?.closest(MAP_SURFACES) ?? null) st.pressSurfaces.push(a);
    const ctl = el.closest('button, a, [role="button"], input, label, li') ?? el;
    const r = ctl.getBoundingClientRect();
    st.pressRect = r.width > 0 && r.height > 0 ? inflate(r, 8) : null;
  };
  window.addEventListener('pointerdown', onPress, true);
  const rest = (e: Event) => {
    if (now() - st.uiSwallowAt > 1000) return;
    swallow(e);
  };
  for (const type of ['pointerup', 'mousedown', 'mouseup', 'touchend', 'dblclick']) window.addEventListener(type, rest, { capture: true, passive: false });
  window.addEventListener('click', (e) => {
    if (now() - st.uiSwallowAt < 1000) {
      swallow(e);
      st.uiSwallowAt = -1e9;
      return;
    }
    if (isMap(e.target)) return;
    // The click (after pointerup) is when most panels close: keep the press "fresh".
    if (now() - st.pressAt < 2000) st.pressAt = now();
  }, true);
  if (typeof MutationObserver === 'undefined' || !document.body) return;
  // A re-render (hide + show, or a node swapped for a fresh copy) is not a close: only a
  // surface that is still gone when the observer runs counts.
  const stillGone = (el: Element): boolean => {
    if (el.isConnected) return closedNow(el);
    const id = el.getAttribute('data-testid');
    if (!id) return true;
    const again = document.querySelector(`[data-testid="${id}"]`);
    return !again || closedNow(again);
  };
  new MutationObserver((records) => {
    if (now() - st.pressAt >= PRESS_TO_CLOSE_MS || !st.pressSurfaces.length) return;
    // Only the panel the press was in counts (its X, its buttons): another surface closing at
    // the same moment (a menu folding as a HUD button is pressed) is not this press's doing.
    const own = (el: Element) => st.pressSurfaces.includes(el);
    let closed = false;
    for (const r of records) {
      if (r.type === 'attributes') {
        const t = r.target as Element;
        if (!t.matches?.(MAP_SURFACES) || !own(t)) continue;
        const wasOpen = r.attributeName === 'hidden' ? r.oldValue === null : visibleBefore(r.oldValue);
        if (wasOpen && stillGone(t)) closed = true;
      } else {
        for (const n of r.removedNodes) {
          if (n instanceof Element && n.matches(MAP_SURFACES) && own(n) && !closedNow(n) && stillGone(n)) closed = true;
        }
      }
      if (closed) break;
    }
    // Closed by a press on one of its controls: that control's spot is shielded.
    if (closed) arm(st.pressRect, false);
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'], attributeOldValue: true, childList: true });
}

/** E2E / debug. */
export function mapShieldState() {
  return { anyUntil: st.anyUntil, rects: st.rects.length, now: now() };
}

(window as unknown as { __epochMapShield: () => unknown }).__epochMapShield = () => ({ ...st, pressSurfaces: st.pressSurfaces.map((e) => e.getAttribute('data-testid') ?? e.className), now: now() });
