/**
 * WORLDEVENT-REPORT-HIDES-CARD: the one "is the map covered?" test shared by the turn
 * report's fade (App.turnReportCovered) and the volunteered advisor card (councilUi), so
 * the two cannot drift apart again.
 *
 * Covered: a dialog in the overlay (audience, pickers, city screen, Advisors…), a moment
 * (tech, wonder…), a herald or other pre-roll, a confirm-style window (`.confirm-layer`:
 * the End Turn world-event report, Retire, load confirms, City View), or a hidden tab.
 * `menus`: the ☰ menu panel (desktop) and the phone drawer count too — the advisor card
 * (z-index 800) would otherwise sit over the menu and time out while the player uses it.
 */
import { prerollActive } from './presShared';

export function screenCovered(root: ParentNode, opts: { menus?: boolean } = {}): boolean {
  const ov = root.querySelector('[data-testid="overlay"]');
  if (ov && !ov.classList.contains('hidden')) return true;
  if (prerollActive()) return true;
  if (root.querySelector('[data-testid="moment-layer"]:not(.hidden), [data-testid="herald"], .confirm-layer:not(.hidden)')) return true;
  if (opts.menus && root.querySelector('[data-testid="menu-panel"]:not([hidden]), #game.drawer-open')) return true;
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}
