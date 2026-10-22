/**
 * Clickable unit list (A4 UI-46, Civ II status panel): every own unit on a tile as a
 * compact row; clicking one activates it (selects it and wakes it from sentry / sleep).
 *
 * A self-contained component so the layout owner can place it anywhere:
 *   container.innerHTML = unitStackHtml(app, x, y); bindUnitStack(app, container);
 * or simply `mountUnitStack(app, container, x, y)` (appends, and binds).
 */
import type { App } from './app';
import type { Unit } from '../game/types';
import { UNIT_TYPES } from '../game/types';
import { sameXY } from '../game/geo';
import { sfxUnitSelect } from '../game/sound';
import './unitStack.css';
import { plural } from '../game/plural';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function status(u: Unit): string {
  if (u.orders === 'sentry') return 'Sentry';
  if (u.orders === 'sleep') return 'Skipped';
  if (u.fortified) return 'Fortified';
  if ((u.orders as string) === 'work') return 'Working';
  if ((u.orders as string) === 'goto' || (u.gotoPath?.length ?? 0) > 0) return 'Goto';
  if (u.embarkedOn !== null && u.embarkedOn !== undefined) return 'Aboard';
  return u.movesLeft > 0 ? '' : 'Done';
}

function moves(n: number): string {
  const whole = Math.floor(n + 1e-6);
  const thirds = Math.round((n - whole) * 3);
  return thirds ? `${whole ? `${whole} ` : ''}${thirds}/3` : String(whole);
}

/**
 * The player's units on (x, y) in a fixed order (oldest first, by id). STACK-ORDER-STABLE
 * (QA on #142): the selected unit used to jump to the top, so the list reshuffled on every
 * pick; it now stays put and is marked by the is-current highlight instead.
 */
export function unitsOnTile(app: App, x: number, y: number): Unit[] {
  const g = app.game;
  if (!g) return [];
  const pid = g.config.playerCivId;
  return g.units
    .filter((u) => u.civId === pid && sameXY(g.map, u.x, u.y, x, y))
    .sort((a, b) => a.id - b.id);
}

/** Markup for the list (empty string when fewer than `min` units stand there). */
export function unitStackHtml(app: App, x: number, y: number, min = 2): string {
  const g = app.game;
  if (!g) return '';
  const units = unitsOnTile(app, x, y);
  if (units.length < min) return '';
  const rows = units
    .map((u) => {
      const ut = UNIT_TYPES.find((t) => t.id === u.typeId);
      const name = ut?.name ?? u.typeId;
      const st = status(u);
      const cur = u.id === g.selectedUnitId;
      const max = g.unitMaxMoves(u.civId, u.typeId);
      return `<li><button type="button" class="unit-stack-row${cur ? ' is-current' : ''}${u.movesLeft <= 0 ? ' is-spent' : ''}" data-unit="${u.id}" data-testid="unit-stack-${u.id}" aria-pressed="${cur}" title="${esc(`Activate ${name}`)}">
        <span class="unit-stack-sprite" style="${app.unitSpriteStyle(u.typeId, 24, u.civId)}" aria-hidden="true"></span>
        <span class="unit-stack-name">${esc(name)}${u.veteran > 0 ? ' <span class="unit-stack-vet" title="Veteran">★</span>' : ''}</span>
        <span class="unit-stack-meta">${st ? `<span class="unit-stack-status">${st}</span>` : ''}<span class="unit-stack-mp">${moves(u.movesLeft)}/${max}</span></span>
      </button></li>`;
    })
    .join('');
  return `<div class="unit-stack" data-testid="unit-stack"><div class="t-eyebrow unit-stack-head">${plural(units.length, 'unit')} here</div><ul class="unit-stack-list">${rows}</ul></div>`;
}

/** Activate a unit: select it and wake it from sentry / skip (Civ II status-panel click). */
export function activateUnit(app: App, id: number): boolean {
  const g = app.game;
  const u = g?.units.find((o) => o.id === id);
  if (!g || !u || u.civId !== g.config.playerCivId) return false;
  if (u.orders === 'sentry' || u.orders === 'sleep') u.orders = null as unknown as Unit['orders'];
  g.selectedUnitId = u.id;
  sfxUnitSelect();
  app.updateHUD();
  app.requestRender?.();
  return true;
}

export function bindUnitStack(app: App, root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.unit-stack [data-unit]').forEach((b) =>
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      activateUnit(app, Number(b.dataset.unit));
    })
  );
}

/** Append the list for (x, y) to `container` and wire it. */
export function mountUnitStack(app: App, container: HTMLElement, x: number, y: number): void {
  const html = unitStackHtml(app, x, y);
  if (!html) return;
  container.insertAdjacentHTML('beforeend', html);
  bindUnitStack(app, container);
}
