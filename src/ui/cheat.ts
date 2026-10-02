/**
 * Cheat mode & quick editors (A4 CHT-01…CHT-17, Civ II Ctrl+K).
 * Turning cheats on marks the game `config.cheated` for good (score / Hall of Fame).
 * One compact panel: reveal map, gold, advances, units, cities, government, year,
 * change / kill civilization, and a terrain editor for the cursor tile.
 */
import { tileAt, adx } from '../game/geo';
import { computeRiverMasks } from '../game/map';
import type { App } from './app';
import type { Game } from '../game/game';
import type { Unit } from '../game/types';
import { CIVS, UNIT_TYPES, BUILDINGS, TECHS, TERRAIN_NAMES, BARBARIAN_CIV_ID, type Terrain } from '../game/types';
import { GOVERNMENTS } from '../game/government';
import { grantTech } from '../game/diplomacy';
import { arrangeCity, ensureWorkedTiles, foodNeeded, hydrateCity } from '../game/economy';
import { confirmDialog } from './confirm';
import { refreshMenus } from './menus';
import { esc, fmtYear } from './screens';
import { sfxUiClick, sfxUiOpenModal } from '../game/sound';
import { showEditKing, showScenarioParams, showRulesEditor } from './editorsUi';
import { openMapEditor } from './mapEditor';

let cheatOn = false;
let lastGame: Game | null = null;

/** Cheat mode is per session and per game; loading another game turns it off. */
export function cheatActive(app: App): boolean {
  if (app.game !== lastGame) {
    lastGame = app.game;
    cheatOn = false;
  }
  return cheatOn;
}

export async function toggleCheatMode(app: App): Promise<void> {
  const g = app.game;
  if (!g) return;
  if (cheatActive(app)) {
    cheatOn = false;
    app.showToast('Cheat mode off (this game stays marked as cheated)');
    app.root.querySelector('#game')?.classList.remove('cheat-on');
    refreshMenus(app);
    return;
  }
  if (!g.config.cheated) {
    const ok = await confirmDialog(app, {
      title: 'Enable cheat mode?',
      body: 'Cheat commands let you reveal the map, add gold, give advances, create units and edit the world. This game will be <strong>marked as cheated</strong> for scoring, even if you turn cheats off again.',
      confirmLabel: 'Enable cheats',
      danger: true,
      testId: 'cheat-confirm',
    });
    if (!ok) return;
  }
  g.config.cheated = true;
  cheatOn = true;
  lastGame = g;
  app.root.querySelector('#game')?.classList.add('cheat-on');
  app.showToast('Cheat mode on');
  refreshMenus(app);
}

/** Tile the editors act on: inspected tile, hovered tile, selected unit, or map centre. */
export function cursorTile(app: App): { x: number; y: number } {
  const g = app.game!;
  const r = app.renderer;
  const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < g.map.width && y < g.map.height;
  if (r && ok(r.inspectX, r.inspectY)) return { x: r.inspectX, y: r.inspectY };
  const u = g.selectedUnit();
  if (u) return { x: u.x, y: u.y };
  if (r && ok(r.hoverX, r.hoverY)) return { x: r.hoverX, y: r.hoverY };
  return { x: Math.round(g.cameraX), y: Math.round(g.cameraY) };
}

// ---------------------------------------------------------------------------
// Commands (also reachable from Shift+F-keys while cheats are on)
// ---------------------------------------------------------------------------

export function cheatRevealMap(app: App): void {
  const g = app.game!;
  const pid = g.config.playerCivId;
  for (const row of g.map.tiles) for (const t of row) {
    t.explored[pid] = true;
    t.visible[pid] = true;
  }
  for (const c of g.civs) if (!c.isBarbarian && c.id !== pid && c.alive && !g.playerCiv.met.includes(c.id) && c.inGame !== false) g.playerCiv.met.push(c.id);
  app.renderer?.clearTerrainCache();
  app.requestRender();
  app.miniDirty = true;
  app.showToast('Map revealed');
}

export function cheatGold(app: App, civId: number, amount: number): void {
  const civ = app.game!.civs[civId];
  if (!civ) return;
  civ.gold = Math.max(0, civ.gold + amount);
  app.updateHUD();
}

export function cheatTech(app: App, civId: number, techId: string): void {
  const g = app.game!;
  const civ = g.civs[civId];
  if (!civ || civ.techs.includes(techId)) return;
  grantTech(g, civ, techId, 'cheat');
  app.updateHUD();
}

export function cheatCreateUnit(app: App, civId: number, typeId: string, x: number, y: number, veteran: boolean): string {
  const g = app.game!;
  const ut = UNIT_TYPES.find((u) => u.id === typeId);
  if (!ut) return 'Unknown unit.';
  if (g.unitsAt(x, y).some((u) => u.civId !== civId)) return 'Another civilization holds that tile.';
  const u = g.spawnUnit(civId, typeId, x, y);
  if (veteran) u.veteran = Math.max(1, u.veteran) as typeof u.veteran;
  g.refreshVision(civId);
  app.requestRender();
  app.updateHUD();
  return `${ut.name} created at (${x}, ${y}).`;
}

export function cheatDestroyUnitsAt(app: App, x: number, y: number): number {
  const g = app.game!;
  const list = g.units.filter((u) => u.x === x && u.y === y);
  for (const u of list) g.removeUnit(u);
  app.requestRender();
  app.updateHUD();
  return list.length;
}

export function cheatCitySize(app: App, cityId: number, size: number): void {
  const g = app.game!;
  const c = g.cities.find((x) => x.id === cityId);
  if (!c) return;
  hydrateCity(c);
  c.size = Math.max(1, Math.min(40, Math.round(size)));
  c.food = 0;
  // CHEAT-CITYSIZE-IDLE-CITIZENS: grown or shrunk, every citizen gets the default placement
  // (order first, then food first) — no idle citizens, no stale worked tiles.
  arrangeCity(c, g.map);
  ensureWorkedTiles(c, g.map);
  g.refreshCityMood(c);
  app.requestRender();
}

/**
 * Stored food in the city's box, clamped to 0..box capacity (QA: grow a city into an
 * entertainer, or stage the "Cannot keep order without starving" arrangement). Returns
 * the value set, or null when there is no such city.
 */
export function cheatCityFood(app: App, cityId: number, food: number): number | null {
  const g = app.game!;
  const c = g.cities.find((x) => x.id === cityId);
  if (!c) return null;
  hydrateCity(c);
  const cap = foodNeeded(c);
  c.food = Math.max(0, Math.min(cap, Number.isFinite(food) ? Math.round(food) : 0));
  app.requestRender();
  return c.food;
}

export function cheatAddBuilding(app: App, cityId: number, bldId: string): void {
  const g = app.game!;
  const c = g.cities.find((x) => x.id === cityId);
  if (!c || c.buildings.includes(bldId)) return;
  const b = BUILDINGS.find((x) => x.id === bldId);
  if (b?.wonder && g.cities.some((x) => x.buildings.includes(bldId))) return;
  c.buildings.push(bldId);
  g.refreshCityMood(c);
}

export function cheatRemoveBuilding(app: App, cityId: number, bldId: string): void {
  const g = app.game!;
  const c = g.cities.find((x) => x.id === cityId);
  if (!c || !c.buildings.includes(bldId)) return;
  c.buildings = c.buildings.filter((b) => b !== bldId);
  g.refreshCityMood(c);
}

/** CHT-14: rename a city (any civ). */
export function cheatRenameCity(app: App, cityId: number, name: string): boolean {
  const c = app.game!.cities.find((x) => x.id === cityId);
  const n = name.trim().slice(0, 24);
  if (!c || !n) return false;
  c.name = n;
  app.requestRender();
  return true;
}

/** CHT-14: set what a city builds and the shields in its box (no tech gate, no switch penalty). */
export function cheatCityProduction(app: App, cityId: number, prodId: string, shields: number): void {
  const g = app.game!;
  const c = g.cities.find((x) => x.id === cityId);
  if (!c) return;
  hydrateCity(c);
  if (prodId && (UNIT_TYPES.some((u) => u.id === prodId) || BUILDINGS.some((b) => b.id === prodId))) {
    c.production = prodId;
    c.shieldCat = null;
    c.preSwitchShields = null;
    g.reconcileProductionSwitch(c);
    g.clearPlayerProductionIdle(c.id);
  }
  if (Number.isFinite(shields)) c.shields = Math.max(0, Math.min(9999, Math.round(shields)));
  app.requestRender();
}

/** CHT-13: veteran, hit points, moves left and home city of one unit. */
export function cheatEditUnit(app: App, unitId: number, p: { veteran?: boolean; hp?: number; moves?: number; homeCityId?: number | null }): void {
  const g = app.game!;
  const u = g.units.find((x) => x.id === unitId);
  if (!u) return;
  if (p.veteran !== undefined) u.veteran = (p.veteran ? 1 : 0) as typeof u.veteran;
  if (p.hp !== undefined && Number.isFinite(p.hp)) u.hp = Math.max(1, Math.min(u.maxHp, Math.round(p.hp)));
  if (p.moves !== undefined && Number.isFinite(p.moves)) u.movesLeft = Math.max(0, Math.min(99, Math.round(p.moves)));
  if (p.homeCityId !== undefined) {
    const home = p.homeCityId === null ? null : g.cities.find((c) => c.id === p.homeCityId && c.civId === u.civId);
    if (p.homeCityId === null || home) u.homeCityId = home ? home.id : null;
    for (const c of g.cities) if (c.civId === u.civId) g.refreshCityMood(c);
  }
  app.requestRender();
  app.updateHUD();
}

export function cheatGovernment(app: App, civId: number, gov: string): void {
  const civ = app.game!.civs[civId];
  if (!civ) return;
  civ.government = gov as typeof civ.government;
  civ.pendingGovernment = null;
  civ.anarchyTurns = 0;
  app.updateHUD();
}

export function cheatYear(app: App, year: number): void {
  const g = app.game!;
  if (!Number.isFinite(year)) return;
  g.year = Math.round(year);
  app.updateHUD();
}

/** Play as another civilization (Civ II "Set Human Player"). */
export function cheatChangeCiv(app: App, civId: number): void {
  const g = app.game!;
  const civ = g.civs[civId];
  if (!civ || !civ.alive || civ.isBarbarian) return;
  g.config.playerCivId = civId;
  g.selectedUnitId = null;
  g.selectedCityId = null;
  g.refreshVision();
  const cap = g.cities.find((c) => c.civId === civId && c.buildings.includes('palace')) ?? g.cities.find((c) => c.civId === civId);
  if (cap) {
    g.cameraX = cap.x;
    g.cameraY = cap.y;
  } else g.centerOnPlayer();
  app.renderer?.clearTerrainCache();
  app.closeOverlayToMap();
  app.showToast(`You now lead the ${CIVS[civId]?.name ?? 'civilization'}.`);
}

export function cheatKillCiv(app: App, civId: number): void {
  const g = app.game!;
  const civ = g.civs[civId];
  if (!civ || civId === g.config.playerCivId) return;
  g.cities = g.cities.filter((c) => c.civId !== civId);
  for (const u of g.units.filter((x) => x.civId === civId)) g.removeUnit(u);
  civ.alive = false;
  g.log(CIVS[civId]?.name ? `The ${CIVS[civId]!.name} have been destroyed.` : 'A civilization has been destroyed.', 'victory');
  try {
    g.evaluateVictory();
  } catch {
    /* ignore */
  }
  app.renderer?.clearTerrainCache();
  app.requestRender();
  app.updateHUD();
}

export function cheatTerrain(app: App, x: number, y: number, patch: { terrain?: Terrain; road?: boolean; improvement?: string | null; pollution?: boolean; river?: boolean }): void {
  const g = app.game!;
  const t = tileAt(g.map, x, y);
  if (!t) return;
  if (patch.terrain) t.terrain = patch.terrain;
  if (patch.road !== undefined) {
    t.road = patch.road;
    if (!patch.road) t.rail = false;
  }
  if (patch.improvement !== undefined) t.improvement = patch.improvement as typeof t.improvement;
  if (patch.pollution !== undefined) t.pollution = patch.pollution;
  if (patch.river !== undefined || patch.terrain) {
    if (patch.river !== undefined) t.river = patch.river;
    computeRiverMasks(g.map);
  }
  const c = g.cityAt(x, y) ?? g.cities.find((cc) => adx(g.map, cc.x, x) <= 2 && Math.abs(cc.y - y) <= 2);
  if (c) ensureWorkedTiles(c, g.map);
  app.renderer?.clearTerrainCache();
  app.requestRender();
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

export type CheatSection = 'all' | 'editors' | 'unit' | 'unitedit' | 'reveal' | 'civ' | 'kill' | 'tech' | 'gov' | 'terrain' | 'gold' | 'city' | 'year';

/** Unit / city the editors last picked (kept while the panel re-renders). */
let editUnitId: number | null = null;
let editCityId: number | null = null;
/**
 * CHEAT-TILE-STALE: the tile the open panel works on. Taken from the cursor when the panel
 * opens, kept while it re-renders, and changed only by picking a tile (right-click on the
 * map beside the panel, or Pick on map), so it never drifts to another tile.
 */
let panelTile: { x: number; y: number } | null = null;
/**
 * CHEAT-CREATE-UNIT-FORM-RESETS: every action re-renders the panel (toast + fresh HTML), so
 * the "pick something, press a button" fields remember the last choice (per game) and are
 * rendered selected / checked, like the city and unit editors already do.
 */
const STICKY_FIELDS = [
  'cheat-gold-civ',
  'cheat-gold-amt',
  'cheat-tech-id',
  'cheat-unit-type',
  'cheat-unit-civ',
  'cheat-unit-vet',
  'cheat-gov-civ',
  'cheat-gov-id',
  'cheat-civ-id',
  'cheat-kill-id',
] as const;
type StickyField = (typeof STICKY_FIELDS)[number];
let stickyGame: Game | null = null;
let sticky: Partial<Record<StickyField, string>> = {};

/** Pick on map: hide the panel; the next click, tap or right-click on the map picks the tile. */
export function startCheatTilePick(app: App, focus: CheatSection = 'all'): void {
  const g = app.game;
  if (!g) return;
  app.hideOverlay();
  (app as unknown as { screen: string }).screen = 'cheat-pick';
  const stage = app.root.querySelector('.map-stage');
  const chip = document.createElement('div');
  chip.className = 'view-mode-chip';
  chip.dataset.testid = 'cheat-pick-chip';
  chip.setAttribute('role', 'status');
  chip.innerHTML = `<span class="vm-tag">Cheat</span><span class="vm-tile">${app.usesTouch() ? 'Tap' : 'Click'} the tile to edit</span><span class="vm-hint">Esc to cancel</span>`;
  stage?.appendChild(chip);
  const finish = (t: { x: number; y: number } | null, reopen = true) => {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('pointerdown', onOutside, true);
    chip.remove();
    app.tilePick = null;
    app.tilePickPointer = null;
    if (!app.game || !reopen) return;
    if (t) {
      panelTile = t;
      const city = app.game.cityAt(t.x, t.y);
      if (city) editCityId = city.id;
      editUnitId = null;
    }
    showCheatPanel(app, focus, true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      finish(null);
      return;
    }
    // A shortcut opened something else: leave pick mode quietly.
    if ((app.screen as string) !== 'cheat-pick') finish(null, false);
  };
  // A press anywhere but the map (HUD, menus) leaves pick mode and works as usual.
  const onOutside = (e: PointerEvent) => {
    if (e.target === app.renderer?.canvas) return;
    if ((app.screen as string) === 'cheat-pick') (app as unknown as { screen: string }).screen = 'playing';
    finish(null, false);
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', onOutside, true);
  app.tilePick = (x, y) => finish({ x, y });
}

/**
 * Right-click on the map around the open panel (the dimmed backdrop) picks that tile. The
 * map's own right-click (Goto with a unit selected) never runs while the panel is open.
 */
const backdropBound = new WeakSet<HTMLElement>();
function bindBackdropPick(app: App): void {
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
  if (!overlay || backdropBound.has(overlay)) return;
  backdropBound.add(overlay);
  overlay.addEventListener('contextmenu', (e) => {
    if ((app.screen as string) !== 'cheat' || !app.game) return;
    if ((e.target as HTMLElement | null)?.closest('.modal')) return;
    e.preventDefault();
    const rect = app.renderer?.canvas.getBoundingClientRect();
    if (!rect || e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
    const t = app.tileFromClient(e.clientX, e.clientY);
    if (!t) return;
    panelTile = t;
    const city = app.game.cityAt(t.x, t.y);
    if (city) editCityId = city.id;
    editUnitId = null;
    const sec = (overlay.querySelector('.cheat-sec.focus') as HTMLElement | null)?.dataset.cheatSec as CheatSection | undefined;
    showCheatPanel(app, sec ?? 'all', true);
  });
}

export function showCheatPanel(app: App, focus: CheatSection = 'all', keepTile = false): void {
  const g = app.game;
  if (!g) return;
  if (!cheatActive(app)) {
    void toggleCheatMode(app).then(() => {
      if (cheatActive(app)) showCheatPanel(app, focus);
    });
    return;
  }
  const reopen = (app.screen as string) === 'cheat';
  if (!reopen) sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'cheat';
  const pid = g.config.playerCivId;
  const inMap = (t: { x: number; y: number } | null): t is { x: number; y: number } =>
    !!t && t.x >= 0 && t.y >= 0 && t.x < g.map.width && t.y < g.map.height;
  if (!(reopen || keepTile) || !inMap(panelTile)) panelTile = cursorTile(app);
  const cur = panelTile!;
  const tile = tileAt(g.map, cur.x, cur.y)!;
  const civs = g.civs.filter((c) => c.alive && !c.isBarbarian && c.inGame !== false);
  const civOpts = (sel: number, withBarb = false) =>
    [...civs, ...(withBarb ? g.civs.filter((c) => c.id === BARBARIAN_CIV_ID) : [])]
      .map((c) => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${esc(CIVS[c.id]?.name ?? (c.id === BARBARIAN_CIV_ID ? 'Barbarians' : `Civ ${c.id}`))}</option>`)
      .join('');
  const missing = TECHS.filter((t) => !g.playerCiv.techs.includes(t.id));
  const cityHere = g.cityAt(cur.x, cur.y);
  const unitsHere = g.units.filter((u) => u.x === cur.x && u.y === cur.y && u.embarkedOn === null);
  const ownCities = g.cities.filter((c) => c.civId === pid);
  const citySel = g.cities.find((c) => c.id === editCityId) ?? cityHere ?? ownCities[0];
  const unitSel = unitsHere.find((u) => u.id === editUnitId) ?? unitsHere[0];
  const homeOpts = unitSel
    ? `<option value="">None (no upkeep)</option>` +
      g.cities
        .filter((c) => c.civId === unitSel.civId)
        .map((c) => `<option value="${c.id}"${c.id === unitSel.homeCityId ? ' selected' : ''}>${esc(c.name)}</option>`)
        .join('')
    : '';
  const prodOpts = (cur: string | null) =>
    `<optgroup label="Units">${UNIT_TYPES.map((u) => `<option value="${u.id}"${u.id === cur ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</optgroup>` +
    `<optgroup label="Improvements and wonders">${BUILDINGS.map((b) => `<option value="${b.id}"${b.id === cur ? ' selected' : ''}>${esc(b.name)}${b.wonder ? ' (wonder)' : ''}</option>`).join('')}</optgroup>`;
  const terrains = Object.keys(TERRAIN_NAMES) as Terrain[];
  if (stickyGame !== g) {
    stickyGame = g;
    sticky = {};
  }
  const stickyNum = (k: StickyField, dflt: number) => (sticky[k] != null && sticky[k] !== '' ? Number(sticky[k]) : dflt);
  const selIf = (k: StickyField, v: string) => (sticky[k] === v ? ' selected' : '');
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  const sec = (id: CheatSection, title: string, key: string, body: string) =>
    `<section class="card cheat-sec${focus === id ? ' focus' : ''}" data-cheat-sec="${id}"><h4>${title}<kbd>${key}</kbd></h4>${body}</section>`;
  overlay.innerHTML = `<div class="modal cheat-modal" data-testid="cheat-modal">
    ${app.modalTitlebar('Cheat', `<span class="cheat-flag" data-testid="cheat-flag">Game marked as cheated</span>`)}
    <div class="modal-body cheat-body">
      <p class="muted cheat-cursor">Cursor tile <strong data-testid="cheat-cursor">(${cur.x}, ${cur.y})</strong> · ${esc(TERRAIN_NAMES[tile.terrain] ?? tile.terrain)}${cityHere ? ` · ${esc(cityHere.name)}` : ''}. <span data-testid="cheat-pick-hint">${app.usesTouch() ? 'To edit another tile, use Pick on map.' : 'To edit another tile, right-click it on the map beside this panel, or use Pick on map.'}</span> <button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-pick-tile">Pick on map</button></p>
      <div class="cheat-grid">
        ${sec('reveal', 'Reveal map', 'Shift+F2', `<button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-reveal">Reveal the whole map</button>`)}
        ${sec('gold', 'Treasury', 'Shift+F9', `<div class="cheat-row"><select name="cheat-gold-civ" data-testid="cheat-gold-civ" aria-label="Civilization to pay">${civOpts(stickyNum('cheat-gold-civ', pid))}</select><input name="cheat-gold-amt" type="number" data-testid="cheat-gold-amt" aria-label="Gold amount" value="${esc(sticky['cheat-gold-amt'] || '500')}" step="100" /><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-gold">Add gold</button></div>`)}
        ${sec('tech', 'Advances', 'Shift+F6', `<div class="cheat-row"><select name="cheat-tech-id" data-testid="cheat-tech-id" aria-label="Advance">${[...missing, ...TECHS.filter((t) => g.playerCiv.techs.includes(t.id))].map((t) => `<option value="${t.id}"${selIf('cheat-tech-id', t.id)}>${esc(t.name)}${g.playerCiv.techs.includes(t.id) ? ' (known)' : ''}</option>`).join('')}</select><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-tech">Give</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-tech-remove">Remove</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-tech-all"${missing.length ? '' : ' disabled'}>All</button></div>`)}
        ${sec('unit', 'Create unit at cursor', 'Shift+F1', `<div class="cheat-row"><select name="cheat-unit-type" data-testid="cheat-unit-type" aria-label="Unit type">${UNIT_TYPES.map((u) => `<option value="${u.id}"${selIf('cheat-unit-type', u.id)}>${esc(u.name)}</option>`).join('')}</select><select name="cheat-unit-civ" data-testid="cheat-unit-civ" aria-label="Unit owner">${civOpts(stickyNum('cheat-unit-civ', pid), true)}</select><label class="cheat-chk"><input name="cheat-unit-vet" type="checkbox" data-testid="cheat-unit-vet"${sticky['cheat-unit-vet'] === '1' ? ' checked' : ''} />Veteran</label><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-unit">Create</button></div><div class="cheat-row"><button type="button" class="btn btn--sm btn--danger" data-testid="cheat-destroy-units">Destroy all units at cursor</button></div>`)}
        ${sec('unitedit', 'Edit unit at cursor', 'Ctrl+Shift+U', unitSel ? `<div class="cheat-row"><select name="cheat-edit-unit" data-testid="cheat-edit-unit" aria-label="Unit to edit">${unitsHere.map((u) => `<option value="${u.id}"${u.id === unitSel.id ? ' selected' : ''}>${esc(UNIT_TYPES.find((t) => t.id === u.typeId)?.name ?? u.typeId)} (${esc(CIVS[u.civId]?.adjective ?? 'Barbarian')}${u.veteran ? ', veteran' : ''}, ${u.hp}/${u.maxHp} HP)</option>`).join('')}</select></div><div class="cheat-row"><label class="cheat-chk"><input name="cheat-unit-edit-vet" type="checkbox" data-testid="cheat-unit-edit-vet"${unitSel.veteran ? ' checked' : ''} />Veteran</label><label class="cheat-lbl">HP <input name="cheat-unit-hp" type="number" min="1" max="${unitSel.maxHp}" data-testid="cheat-unit-hp" value="${unitSel.hp}" /></label><label class="cheat-lbl">Moves <input name="cheat-unit-mv" type="number" min="0" max="99" data-testid="cheat-unit-mv" value="${unitSel.movesLeft}" /></label></div><div class="cheat-row"><label class="cheat-lbl">Home city <select name="cheat-unit-home" data-testid="cheat-unit-home">${homeOpts}</select></label><button type="button" class="btn btn--sm btn--primary" data-testid="cheat-unit-apply">Apply</button></div><div class="cheat-row"><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-unit-vet-toggle">Toggle veteran</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-unit-heal">Full HP</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-unit-moves">Restore moves</button></div>` : '<p class="muted">No units on the cursor tile.</p>')}
        ${sec('city', 'Edit city', 'Ctrl+Shift+C', citySel ? `<div class="cheat-row"><select name="cheat-city-id" data-testid="cheat-city-id" aria-label="City to edit">${g.cities.map((c) => `<option value="${c.id}"${c.id === citySel.id ? ' selected' : ''}>${esc(c.name)} (${esc(CIVS[c.civId]?.adjective ?? '')}, ${c.size})</option>`).join('')}</select><input name="cheat-city-size" type="number" min="1" max="40" data-testid="cheat-city-size" aria-label="City size" value="${citySel.size}" /><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-city-apply">Set size</button></div><div class="cheat-row"><label class="cheat-lbl">Food box <input name="cheat-city-food" type="number" min="0" max="${foodNeeded(citySel)}" data-testid="cheat-city-food" value="${citySel.food}" /> <span class="muted" data-testid="cheat-city-food-cap">of ${foodNeeded(citySel)}</span></label><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-city-food-set">Set food box</button></div><div class="cheat-row"><input name="cheat-city-name" type="text" maxlength="24" data-testid="cheat-city-name" value="${esc(citySel.name)}" aria-label="City name" /><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-city-rename">Rename</button></div><div class="cheat-row"><select name="cheat-city-prod" data-testid="cheat-city-prod" aria-label="Production">${prodOpts(citySel.production)}</select><label class="cheat-lbl">Shields <input name="cheat-city-shields" type="number" min="0" max="9999" data-testid="cheat-city-shields" value="${citySel.shields}" /></label><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-city-prod-set">Set production</button></div><div class="cheat-row"><select name="cheat-city-bld" data-testid="cheat-city-bld" aria-label="Building to add">${BUILDINGS.filter((b) => !b.spacePart && !citySel.buildings.includes(b.id)).map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-city-add">Add improvement</button></div><div class="cheat-row"><select name="cheat-city-rm-bld" data-testid="cheat-city-rm-bld" aria-label="Building to remove"${citySel.buildings.length ? '' : ' disabled'}>${citySel.buildings.map((id) => `<option value="${id}">${esc(BUILDINGS.find((b) => b.id === id)?.name ?? id)}</option>`).join('') || '<option value="">No improvements</option>'}</select><button type="button" class="btn btn--sm btn--danger" data-testid="cheat-city-remove"${citySel.buildings.length ? '' : ' disabled'}>Remove</button></div>` : '<p class="muted">No cities yet.</p>')}
        ${sec('gov', 'Force government', 'Shift+F7', `<div class="cheat-row"><select name="cheat-gov-civ" data-testid="cheat-gov-civ" aria-label="Civilization">${civOpts(stickyNum('cheat-gov-civ', pid))}</select><select name="cheat-gov-id" data-testid="cheat-gov-id" aria-label="Government">${GOVERNMENTS.map((x) => `<option value="${x.id}"${selIf('cheat-gov-id', x.id)}>${esc(x.name)}</option>`).join('')}</select><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-gov">Set</button></div>`)}
        ${sec('year', 'Game year', 'Shift+F4', `<div class="cheat-row"><input name="cheat-year" type="number" data-testid="cheat-year" aria-label="Game year" value="${g.year}" step="10" /><span class="muted">${fmtYear(g.year)} (negative = BC)</span><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-year-set">Set</button></div>`)}
        ${sec('civ', 'Play as another civilization', 'Shift+F3', `<div class="cheat-row"><select name="cheat-civ-id" data-testid="cheat-civ-id" aria-label="Civilization to play">${civOpts(stickyNum('cheat-civ-id', pid))}</select><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-civ">Switch</button></div>`)}
        ${sec('kill', 'Destroy civilization', 'Shift+F5', `<div class="cheat-row"><select name="cheat-kill-id" data-testid="cheat-kill-id" aria-label="Civilization to destroy">${civs.filter((c) => c.id !== pid).map((c) => `<option value="${c.id}"${selIf('cheat-kill-id', String(c.id))}>${esc(CIVS[c.id]?.name ?? '')}</option>`).join('')}</select><button type="button" class="btn btn--sm btn--danger" data-testid="cheat-kill"${civs.length > 1 ? '' : ' disabled'}>Destroy</button></div>`)}
        ${sec('editors', 'Editors', 'Ctrl+Shift+K / P', `<div class="cheat-editors"><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-open-king">Edit King</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-open-scenario">Scenario Parameters</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-open-mapedit">Map Editor</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-open-rules">Rules Editor</button></div>`)}
        ${sec('terrain', 'Terrain at cursor', 'Shift+F8', `<div class="cheat-row"><select name="cheat-terrain" data-testid="cheat-terrain" aria-label="Terrain">${terrains.map((t) => `<option value="${t}"${t === tile.terrain ? ' selected' : ''}>${esc(TERRAIN_NAMES[t])}</option>`).join('')}</select><select name="cheat-terrain-imp" data-testid="cheat-terrain-imp" aria-label="Tile improvement"><option value="">No improvement</option>${['irrigation', 'farmland', 'mine', 'fortress'].map((i) => `<option value="${i}"${tile.improvement === i ? ' selected' : ''}>${i}</option>`).join('')}</select></div><div class="cheat-row"><label class="cheat-chk"><input name="cheat-terrain-road" type="checkbox" data-testid="cheat-terrain-road"${tile.road ? ' checked' : ''} />Road</label><label class="cheat-chk"><input name="cheat-terrain-river" type="checkbox" data-testid="cheat-terrain-river"${tile.river ? ' checked' : ''} />River</label><label class="cheat-chk"><input name="cheat-terrain-poll" type="checkbox" data-testid="cheat-terrain-poll"${tile.pollution ? ' checked' : ''} />Pollution</label><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-terrain-apply">Apply</button></div>`)}
      </div>
      <div class="win__foot"><button type="button" class="btn btn--secondary" data-testid="cheat-off">Turn cheats off</button><span class="spacer"></span><button type="button" class="btn btn--primary" data-testid="cheat-done">Done</button></div>
    </div>
  </div>`;
  app.bindModalClose(overlay);
  bindBackdropPick(app);
  const q = <T extends HTMLElement>(id: string) => overlay.querySelector(`[data-testid="${id}"]`) as T | null;
  const val = (id: string) => (q<HTMLInputElement>(id)?.value ?? '');
  const remember = () => {
    for (const k of STICKY_FIELDS) {
      const el = q<HTMLInputElement>(k);
      if (el) sticky[k] = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value;
    }
  };
  for (const k of STICKY_FIELDS) {
    q(k)?.addEventListener('change', remember);
    q(k)?.addEventListener('input', remember);
  }
  const on = (id: string, fn: () => void) =>
    q(id)?.addEventListener('click', () => {
      sfxUiClick();
      remember();
      fn();
    });
  const again = (msg: string) => {
    app.showToast(msg);
    showCheatPanel(app, focus);
  };
  on('cheat-reveal', () => {
    cheatRevealMap(app);
    showCheatPanel(app, focus);
  });
  on('cheat-gold', () => {
    cheatGold(app, Number(val('cheat-gold-civ')), Number(val('cheat-gold-amt')) || 0);
    again(`Treasury: ${g.civs[Number(val('cheat-gold-civ'))]?.gold ?? 0} gold`);
  });
  on('cheat-tech', () => {
    const id = val('cheat-tech-id');
    if (!id) return;
    cheatTech(app, pid, id);
    again(`Learned ${TECHS.find((t) => t.id === id)?.name ?? id}`);
  });
  on('cheat-tech-remove', () => {
    const id = val('cheat-tech-id');
    const civ = g.playerCiv;
    if (!id || !civ.techs.includes(id)) return;
    civ.techs = civ.techs.filter((t) => t !== id);
    app.updateHUD();
    again(`Forgot ${TECHS.find((t) => t.id === id)?.name ?? id}`);
  });
  const editUnit = (fn: (u: Unit) => void, msg: string) => {
    const u = g.units.find((x) => x.id === Number(val('cheat-edit-unit')));
    if (!u) return;
    fn(u);
    app.updateHUD();
    again(msg);
  };
  q<HTMLSelectElement>('cheat-edit-unit')?.addEventListener('change', () => {
    editUnitId = Number(val('cheat-edit-unit'));
    showCheatPanel(app, focus);
  });
  q<HTMLSelectElement>('cheat-city-id')?.addEventListener('change', () => {
    editCityId = Number(val('cheat-city-id'));
    showCheatPanel(app, focus);
  });
  on('cheat-unit-apply', () => {
    const id = Number(val('cheat-edit-unit'));
    editUnitId = id;
    const home = val('cheat-unit-home');
    cheatEditUnit(app, id, {
      veteran: !!q<HTMLInputElement>('cheat-unit-edit-vet')?.checked,
      hp: Number(val('cheat-unit-hp')),
      moves: Number(val('cheat-unit-mv')),
      homeCityId: home === '' ? null : Number(home),
    });
    again('Unit updated');
  });
  on('cheat-city-rename', () => {
    editCityId = Number(val('cheat-city-id'));
    again(cheatRenameCity(app, editCityId, val('cheat-city-name')) ? 'City renamed' : 'Enter a name');
  });
  on('cheat-city-prod-set', () => {
    editCityId = Number(val('cheat-city-id'));
    cheatCityProduction(app, editCityId, val('cheat-city-prod'), Number(val('cheat-city-shields')));
    again('Production set');
  });
  on('cheat-city-remove', () => {
    editCityId = Number(val('cheat-city-id'));
    cheatRemoveBuilding(app, editCityId, val('cheat-city-rm-bld'));
    again('Improvement removed');
  });
  on('cheat-unit-vet-toggle', () => editUnit((u) => (u.veteran = (u.veteran ? 0 : 1) as typeof u.veteran), 'Veteran status toggled'));
  on('cheat-unit-heal', () => editUnit((u) => (u.hp = u.maxHp), 'Unit healed'));
  on('cheat-unit-moves', () => editUnit((u) => (u.movesLeft = g.getUnitType(u.typeId).moves), 'Moves restored'));
  on('cheat-tech-all', () => {
    for (const t of TECHS) cheatTech(app, pid, t.id);
    again('All advances learned');
  });
  on('cheat-unit', () => again(cheatCreateUnit(app, Number(val('cheat-unit-civ')), val('cheat-unit-type'), cur.x, cur.y, !!q<HTMLInputElement>('cheat-unit-vet')?.checked)));
  on('cheat-destroy-units', () => again(`${cheatDestroyUnitsAt(app, cur.x, cur.y)} unit(s) destroyed`));
  on('cheat-city-apply', () => {
    editCityId = Number(val('cheat-city-id'));
    cheatCitySize(app, Number(val('cheat-city-id')), Number(val('cheat-city-size')));
    again('City size set');
  });
  on('cheat-city-food-set', () => {
    editCityId = Number(val('cheat-city-id'));
    const n = cheatCityFood(app, editCityId, Number(val('cheat-city-food')));
    again(n == null ? 'No such city' : `Food box set to ${n}`);
  });
  on('cheat-city-add', () => {
    editCityId = Number(val('cheat-city-id'));
    cheatAddBuilding(app, Number(val('cheat-city-id')), val('cheat-city-bld'));
    again('Improvement added');
  });
  on('cheat-gov', () => {
    cheatGovernment(app, Number(val('cheat-gov-civ')), val('cheat-gov-id'));
    again('Government set');
  });
  on('cheat-year-set', () => {
    cheatYear(app, Number(val('cheat-year')));
    again(`Year: ${fmtYear(g.year)}`);
  });
  on('cheat-civ', () => cheatChangeCiv(app, Number(val('cheat-civ-id'))));
  on('cheat-kill', () => {
    const id = Number(val('cheat-kill-id'));
    cheatKillCiv(app, id);
    again(`${CIVS[id]?.name ?? 'Civilization'} destroyed`);
  });
  on('cheat-terrain-apply', () => {
    cheatTerrain(app, cur.x, cur.y, {
      terrain: val('cheat-terrain') as Terrain,
      improvement: val('cheat-terrain-imp') || null,
      road: !!q<HTMLInputElement>('cheat-terrain-road')?.checked,
      river: !!q<HTMLInputElement>('cheat-terrain-river')?.checked,
      pollution: !!q<HTMLInputElement>('cheat-terrain-poll')?.checked,
    });
    again(`Tile (${cur.x}, ${cur.y}) changed`);
  });
  on('cheat-off', () => {
    void toggleCheatMode(app);
    app.closeOverlayToMap();
  });
  on('cheat-done', () => app.closeOverlayToMap());
  on('cheat-pick-tile', () => startCheatTilePick(app, focus));
  on('cheat-open-king', () => showEditKing(app));
  on('cheat-open-scenario', () => showScenarioParams(app));
  on('cheat-open-mapedit', () => openMapEditor(app));
  on('cheat-open-rules', () => showRulesEditor(app));
  overlay.querySelector('.cheat-sec.focus')?.scrollIntoView({ block: 'nearest' });
}
