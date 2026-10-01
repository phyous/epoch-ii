/**
 * Map & view commands (A4 UI-13/15/16-22, MV-08/10, PRES-25):
 *   Find City (Shift+F), View Pieces mode (v) with a hover/right-click tile inspector,
 *   Show Hidden Terrain (t), zoom presets (z / Shift+Z / Ctrl+Z / Shift+X / Ctrl+X),
 *   unit slide animation (own + visible AI moves), and a better phone opening zoom.
 */
import { gamePref } from './reportPrefs';
import { tileAt, wrapX, cheb, adx } from '../game/geo';
import type { App } from './app';
import type { Game } from '../game/game';
import type { Unit } from '../game/types';
import { CIVS, UNIT_TYPES, activeSpecial } from '../game/types';
import { tileBaseYield, cityTileFlags } from '../game/economy';
import { esc } from './screens';
import { glyph } from './glyphs';
import { sfxUiClick, sfxUiOpenModal } from '../game/sound';
import { installCombatTracking } from './combatBeat';

export const ZOOM_STANDARD = 1;
export const ZOOM_MAX = 2.5;
export const ZOOM_MIN = 0.5;
/** Civ II "Medium Zoom Out" (Shift+X): half size. */
export const ZOOM_MEDIUM_OUT = 0.5 + (1 - 0.5) / 2;
/** Quick zoom toggle (z): standard ↔ close-up. */
export const ZOOM_CLOSE = 1.75;

// ---------------------------------------------------------------------------
// Zoom presets
// ---------------------------------------------------------------------------

function zoomTo(app: App, z: number): void {
  const r = app.renderer;
  const g = app.game;
  if (!g || !r) return;
  app.zoomAround(z, r.viewW / 2, r.viewH / 2 + 20);
  app.requestRender();
}

export function zoomStandard(app: App): void {
  zoomTo(app, ZOOM_STANDARD);
}
export function zoomMaxIn(app: App): void {
  zoomTo(app, ZOOM_MAX);
}
export function zoomMaxOut(app: App): void {
  zoomTo(app, ZOOM_MIN);
}
export function zoomMediumOut(app: App): void {
  zoomTo(app, ZOOM_MEDIUM_OUT);
}
/** z: step into a close-up, and back to standard zoom when already close. */
export function zoomToggle(app: App): void {
  const g = app.game;
  if (!g) return;
  zoomTo(app, g.zoom >= ZOOM_CLOSE - 0.05 ? ZOOM_STANDARD : ZOOM_CLOSE);
}

/** Phones: a fresh game opens close enough that the start fills the screen (not an island in black). */
export function applyOpeningZoom(app: App, game: Game): void {
  if (game.turn !== 1 || game.config.scenario || !app.isCompact()) return;
  if ((game as unknown as { __openingZoom?: boolean }).__openingZoom) return;
  (game as unknown as { __openingZoom?: boolean }).__openingZoom = true;
  game.zoom = Math.max(game.zoom, 1.6);
}

// ---------------------------------------------------------------------------
// Map overlays: hidden terrain (t) and View Pieces mode (v)
// ---------------------------------------------------------------------------

export const view = {
  /** View Pieces: a free-look cursor; clicks inspect instead of moving units. */
  pieces: false,
  cursor: { x: -1, y: -1 },
};

export function toggleHiddenTerrain(app: App): void {
  const r = app.renderer;
  if (!r) return;
  r.hideUnitsAndCities = !r.hideUnitsAndCities;
  app.showToast(r.hideUnitsAndCities ? 'Hidden terrain: units and cities hidden (T to restore)' : 'Units and cities shown');
  app.requestRender();
}

export function setViewPieces(app: App, on: boolean): void {
  const g = app.game;
  const r = app.renderer;
  if (!g || !r) return;
  view.pieces = on;
  app.root.querySelector('#game')?.classList.toggle('view-pieces', on);
  const chip = app.root.querySelector('[data-testid="view-mode-chip"]') as HTMLElement | null;
  if (on) {
    const u = g.selectedUnit();
    view.cursor = { x: u?.x ?? Math.round(g.cameraX), y: u?.y ?? Math.round(g.cameraY) };
    r.inspectX = view.cursor.x;
    r.inspectY = view.cursor.y;
    renderViewStatus(app);
  } else {
    r.inspectX = -1;
    r.inspectY = -1;
    chip?.remove();
  }
  app.requestRender();
}

export function toggleViewPieces(app: App): void {
  setViewPieces(app, !view.pieces);
}

/** One-line tile summary shown in View Pieces mode (and the hover status chip). */
export function tileSummary(app: App, x: number, y: number): string {
  const g = app.game!;
  const pid = g.config.playerCivId;
  const t = tileAt(g.map, x, y);
  if (!t) return '';
  if (!t.explored[pid]) return `<strong>Unexplored</strong> <span class="muted">(${x}, ${y})</span>`;
  const city = g.cityAt(x, y);
  const owner0 = city ? g.civs[city.civId] ?? g.playerCiv : g.playerCiv;
  // A city tile reads as its city square (TER-10), as on the city screen.
  const yl = city ? tileBaseYield(t, owner0, { ...cityTileFlags(city, owner0), cityCenter: true }) : tileBaseYield(t, g.playerCiv);
  const sp = activeSpecial(t);
  const units = g.unitsAt(x, y).filter((u) => u.embarkedOn === null && (u.civId === pid || t.visible[pid]));
  const owner = g.tileOwner(x, y);
  const bits = [
    `<strong>${esc(t.terrain.charAt(0).toUpperCase() + t.terrain.slice(1))}</strong>${sp ? ` · ${esc(sp.name)}` : ''}${t.river ? ' · river' : ''}`,
    `<span class="vs-y"><img class="pix-icon" src="./assets/city-ui/food.png" alt="food" width="16" height="16"/>${yl.food}<img class="pix-icon" src="./assets/city-ui/shield.png" alt="shields" width="16" height="16"/>${yl.shields}<img class="pix-icon" src="./assets/city-ui/trade.png" alt="trade" width="16" height="16"/>${yl.trade}</span>`,
    t.improvement ? esc(t.improvement) : '',
    t.rail ? 'railroad' : t.road ? 'road' : '',
    city ? `city: <strong>${esc(city.name)}</strong> (${esc(CIVS[city.civId]?.adjective ?? '')}, size ${city.size})` : owner !== null && CIVS[owner] ? `${esc(CIVS[owner]!.adjective)} land` : '',
    units.length ? `${units.length === 1 ? esc(unitName(units[0]!)) : `${units.length} units`}${units[0]!.civId !== pid ? ` (${esc(CIVS[units[0]!.civId]?.adjective ?? '')})` : ''}` : '',
    `<span class="muted">(${x}, ${y})</span>`,
  ];
  return bits.filter(Boolean).join(' · ');
}

function unitName(u: Unit): string {
  return u.barbLeader ? 'Barbarian Leader' : UNIT_TYPES.find((t) => t.id === u.typeId)?.name ?? u.typeId;
}

function renderViewStatus(app: App): void {
  const stage = app.root.querySelector('.map-stage');
  if (!stage) return;
  let chip = stage.querySelector('[data-testid="view-mode-chip"]') as HTMLElement | null;
  if (!chip) {
    chip = document.createElement('div');
    chip.className = 'view-mode-chip';
    chip.dataset.testid = 'view-mode-chip';
    chip.setAttribute('role', 'status');
    stage.appendChild(chip);
  }
  const { x, y } = view.cursor;
  chip.innerHTML = `<span class="vm-tag">${glyph('sentry')}View pieces</span><span class="vm-tile" data-testid="view-mode-tile">${tileSummary(app, x, y)}</span><span class="vm-hint">${app.usesTouch() ? 'Tap a tile for details' : 'Arrows move · click for details · V to exit'}</span>`;
}

/** Hover in View Pieces mode: the cursor follows the mouse. Returns true when handled. */
export function viewHover(app: App, x: number, y: number): boolean {
  if (!view.pieces || !app.renderer) return false;
  if (x === view.cursor.x && y === view.cursor.y) return true;
  view.cursor = { x, y };
  app.renderer.inspectX = x;
  app.renderer.inspectY = y;
  renderViewStatus(app);
  app.requestRender();
  return true;
}

/** Tap/click in View Pieces mode opens the full tile card instead of moving. */
export function viewTap(app: App, x: number, y: number, clientX: number, clientY: number): boolean {
  if (!view.pieces) return false;
  viewHover(app, x, y);
  app.showTileInfo(x, y, clientX, clientY);
  return true;
}

/** Arrow / numpad keys move the view cursor while in View Pieces mode. */
export function viewKey(app: App, e: KeyboardEvent): boolean {
  if (!view.pieces) return false;
  const g = app.game!;
  const d: Record<string, [number, number]> = {
    ArrowUp: [-1, -1], ArrowDown: [1, 1], ArrowLeft: [-1, 1], ArrowRight: [1, -1],
    Numpad8: [-1, -1], Numpad2: [1, 1], Numpad4: [-1, 1], Numpad6: [1, -1],
    Numpad7: [-1, 0], Numpad9: [0, -1], Numpad1: [0, 1], Numpad3: [1, 0],
  };
  const step = d[e.code] ?? d[e.key];
  if (!step) {
    if (e.key === 'Enter' || e.code === 'Numpad5') {
      const r = app.renderer!;
      const s = r.tileToScreen(view.cursor.x, view.cursor.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
      const rect = r.canvas.getBoundingClientRect();
      app.showTileInfo(view.cursor.x, view.cursor.y, rect.left + s.x, rect.top + s.y);
      return true;
    }
    return false;
  }
  // Round worlds: the cursor wraps across the east–west seam.
  const nx = g.map.wrap ? wrapX(g.map, view.cursor.x + step[0]) : Math.max(0, Math.min(g.map.width - 1, view.cursor.x + step[0]));
  const ny = Math.max(0, Math.min(g.map.height - 1, view.cursor.y + step[1]));
  viewHover(app, nx, ny);
  // Keep the cursor on screen.
  if (adx(g.map, g.cameraX, nx) + Math.abs(ny - g.cameraY) > 6 / g.zoom) {
    g.cameraX = nx;
    g.cameraY = ny;
  }
  app.hideTileInfo();
  app.renderer!.inspectX = nx;
  app.renderer!.inspectY = ny;
  return true;
}

// ---------------------------------------------------------------------------
// Find City (Shift+F)
// ---------------------------------------------------------------------------

export function showFindCity(app: App, query = ''): void {
  const g = app.game;
  if (!g) return;
  if ((app.screen as string) !== 'findcity') sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'findcity';
  const pid = g.config.playerCivId;
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  // Own cities plus every foreign city whose tile we have seen.
  const known = g.cities.filter((c) => c.civId === pid || tileAt(g.map, c.x, c.y)?.explored[pid]);
  const render = (q: string) => {
    const qq = q.trim().toLowerCase();
    const list = known
      .filter((c) => !qq || c.name.toLowerCase().includes(qq) || (CIVS[c.civId]?.name ?? '').toLowerCase().includes(qq))
      .sort((a, b) => (a.civId === pid ? 0 : 1) - (b.civId === pid ? 0 : 1) || a.name.localeCompare(b.name));
    return list.length
      ? list
          .map(
            (c, i) => `<li class="find-li"><button type="button" class="find-row${i === 0 ? ' is-first' : ''}" data-find-city="${c.id}" data-testid="find-city-row">
              <span class="civ-swatch" style="background:${CIVS[c.civId]?.color ?? '#888'}"></span>
              <strong>${esc(c.name)}</strong>
              <span class="muted">${esc(CIVS[c.civId]?.name ?? '')}${c.buildings.includes('palace') ? ' · capital' : ''}</span>
              <span class="find-size">size ${c.size}</span>
            </button></li>`
          )
          .join('')
      : '<li class="muted" data-testid="find-city-empty">No city matches.</li>';
  };
  overlay.innerHTML = `<div class="modal find-modal" data-testid="find-city-modal">
    ${app.modalTitlebar('Find City', `${known.length} known`)}
    <div class="modal-body">
      <input name="find-city-input" type="search" class="find-input" data-testid="find-city-input" aria-label="Find a city or civilization" placeholder="Type a city or civilization…" value="${esc(query)}" autocomplete="off" />
      <ul class="list find-list" data-testid="find-city-list">${render(query)}</ul>
      <p class="muted find-hint">Click a city, or press Enter for the first match, to centre the map on it.</p>
    </div>
  </div>`;
  app.bindModalClose(overlay);
  const input = overlay.querySelector('[data-testid="find-city-input"]') as HTMLInputElement;
  const list = overlay.querySelector('[data-testid="find-city-list"]') as HTMLElement;
  const go = (id: number) => {
    const c = g.cities.find((x) => x.id === id);
    if (!c) return;
    sfxUiClick();
    // Centre only (Civ II Find City); own cities are selected so Enter/click opens them next.
    app.jumpTo(c.x, c.y, -1);
    if (c.civId === pid) g.selectedCityId = c.id;
    app.showToast(`${c.name} (${CIVS[c.civId]?.name ?? ''})`);
  };
  const wire = () =>
    list.querySelectorAll('[data-find-city]').forEach((b) => b.addEventListener('click', () => go(Number((b as HTMLElement).dataset.findCity))));
  wire();
  input.addEventListener('input', () => {
    list.innerHTML = render(input.value);
    wire();
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      ev.stopPropagation();
      const first = list.querySelector('[data-find-city]') as HTMLElement | null;
      if (first) go(Number(first.dataset.findCity));
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      (list.querySelector('[data-find-city]') as HTMLElement | null)?.focus();
    }
  });
  list.addEventListener('keydown', (ev) => {
    const items = [...list.querySelectorAll('[data-find-city]')] as HTMLElement[];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (ev.key === 'ArrowDown' && i >= 0) {
      ev.preventDefault();
      items[Math.min(items.length - 1, i + 1)]?.focus();
    } else if (ev.key === 'ArrowUp' && i >= 0) {
      ev.preventDefault();
      if (i === 0) input.focus();
      else items[i - 1]?.focus();
    }
  });
  window.setTimeout(() => input.focus(), 30);
}

/** Shift+C: centre on the capital (or the first city). */
export function centerOnCapital(app: App): void {
  const g = app.game;
  if (!g) return;
  const pid = g.config.playerCivId;
  const own = g.cities.filter((c) => c.civId === pid);
  const cap = own.find((c) => c.buildings.includes('palace')) ?? own[0];
  if (!cap) {
    app.showToast('No capital yet.');
    return;
  }
  g.cameraX = cap.x;
  g.cameraY = cap.y;
  app.requestRender();
}

// ---------------------------------------------------------------------------
// Unit slide animation (MV-08) and watching AI moves (MV-10)
// ---------------------------------------------------------------------------

export type AnimPref = 'all' | 'own' | 'off';
const ANIM_KEY = 'epoch-ii-anim';
/** Per-step slide time. */
export const SLIDE_MS = 150;
/** More visible movers than this in one burst (a busy AI turn): skip the slides. */
export const SLIDE_BURST_MAX = 14;
/** Longest path replayed per unit (older steps are dropped). */
const SLIDE_MAX_STEPS = 3;

export function animPref(): AnimPref {
  try {
    const v = localStorage.getItem(ANIM_KEY);
    return v === 'own' || v === 'off' ? v : 'all';
  } catch {
    return 'all';
  }
}

export function setAnimPref(v: AnimPref): void {
  try {
    localStorage.setItem(ANIM_KEY, v);
  } catch {
    /* ignore */
  }
}

export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Wrap `game.moveUnit` on this instance so every successful step (player, goto, AI,
 * barbarians) queues a slide on the renderer. Engine code is untouched.
 */
export function installMoveTracking(app: App, game: Game): void {
  const gAny = game as unknown as { moveUnit: Game['moveUnit']; __b4Moves?: boolean };
  if (gAny.__b4Moves) return;
  gAny.__b4Moves = true;
  // Combat beat (task 17): snapshot both sides of each fight for the renderer.
  installCombatTracking(game);
  const orig = game.moveUnit.bind(game);
  // Burst bookkeeping: moves recorded during one synchronous run (e.g. End Turn).
  let burst = new Set<number>();
  let burstTimer = 0;
  gAny.moveUnit = (unit, x, y, opts) => {
    const ox = unit.x;
    const oy = unit.y;
    const ok = orig(unit, x, y, opts);
    try {
      if (ok && (unit.x !== ox || unit.y !== oy)) noteStep(app, game, unit, ox, oy, burst);
    } catch {
      /* animation is cosmetic */
    }
    if (!burstTimer) {
      burstTimer = window.setTimeout(() => {
        burstTimer = 0;
        const r = app.renderer;
        // Too many movers at once (fast AI turn): collapse to the final positions.
        if (r && burst.size > SLIDE_BURST_MAX) for (const id of burst) if (id !== game.selectedUnitId) r.slides.delete(id);
        burst = new Set();
      }, 0);
    }
    return ok;
  };
}

function noteStep(app: App, game: Game, unit: Unit, ox: number, oy: number, burst: Set<number>): void {
  const r = app.renderer;
  if (!r || app.game !== game || reducedMotion()) return;
  const pref = animPref();
  if (pref === 'off') return;
  const pid = game.config.playerCivId;
  const own = unit.civId === pid;
  if (!own && pref !== 'all') return;
  if (unit.embarkedOn !== null) return;
  // Only adjacent steps slide; teleports (airlifts, rebases) just appear.
  if (cheb(game.map, unit.x, unit.y, ox, oy) !== 1) return;
  const from = tileAt(game.map, ox, oy);
  const to = tileAt(game.map, unit.x, unit.y);
  if (!own && !(from?.visible[pid] || to?.visible[pid])) return;
  const cur = r.slides.get(unit.id);
  const now = performance.now();
  if (cur && cur.path[cur.path.length - 1]![0] === ox && cur.path[cur.path.length - 1]![1] === oy && (cur.start === 0 || now - cur.start < cur.path.length * cur.stepMs)) {
    cur.path.push([unit.x, unit.y]);
    if (cur.path.length > SLIDE_MAX_STEPS + 1) {
      cur.path.splice(0, cur.path.length - SLIDE_MAX_STEPS - 1);
      cur.start = 0;
    }
  } else {
    // GEN-21 "Fast piece slide": half-time slides.
    r.slides.set(unit.id, { path: [[ox, oy], [unit.x, unit.y]], start: 0, stepMs: gamePref('fastSlide') ? SLIDE_MS / 2 : SLIDE_MS });
  }
  if (!own) burst.add(unit.id);
  app.requestRender();
}
