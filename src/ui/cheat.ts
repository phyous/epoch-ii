/**
 * Cheat mode & quick editors (A4 CHT-01…CHT-17, Civ II Ctrl+K).
 * Turning cheats on marks the game `config.cheated` for good (score / Hall of Fame).
 * One compact panel: reveal map, gold, advances, units, cities, government, year,
 * change / kill civilization, and a terrain editor for the cursor tile.
 */
import { tileAt, adx } from '../game/geo';
import type { App } from './app';
import type { Game } from '../game/game';
import type { Unit } from '../game/types';
import { CIVS, UNIT_TYPES, BUILDINGS, TECHS, TERRAIN_NAMES, BARBARIAN_CIV_ID, type Terrain } from '../game/types';
import { GOVERNMENTS } from '../game/government';
import { grantTech } from '../game/diplomacy';
import { ensureWorkedTiles, hydrateCity } from '../game/economy';
import { confirmDialog } from './confirm';
import { refreshMenus } from './menus';
import { esc, fmtYear } from './screens';
import { sfxUiClick, sfxUiOpenModal } from '../game/sound';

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
  grantTech(g, civ, techId);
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
  ensureWorkedTiles(c, g.map);
  g.refreshCityMood(c);
  app.requestRender();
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
  g.log(`${CIVS[civId]?.name ?? 'A civilization'} has been destroyed.`, 'victory');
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
  if (patch.river !== undefined) t.river = patch.river;
  const c = g.cityAt(x, y) ?? g.cities.find((cc) => adx(g.map, cc.x, x) <= 2 && Math.abs(cc.y - y) <= 2);
  if (c) ensureWorkedTiles(c, g.map);
  app.renderer?.clearTerrainCache();
  app.requestRender();
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

export type CheatSection = 'all' | 'unit' | 'unitedit' | 'reveal' | 'civ' | 'kill' | 'tech' | 'gov' | 'terrain' | 'gold' | 'city' | 'year';

export function showCheatPanel(app: App, focus: CheatSection = 'all'): void {
  const g = app.game;
  if (!g) return;
  if (!cheatActive(app)) {
    void toggleCheatMode(app).then(() => {
      if (cheatActive(app)) showCheatPanel(app, focus);
    });
    return;
  }
  if ((app.screen as string) !== 'cheat') sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'cheat';
  const pid = g.config.playerCivId;
  const cur = cursorTile(app);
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
  const citySel = cityHere ?? ownCities[0];
  const terrains = Object.keys(TERRAIN_NAMES) as Terrain[];
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  const sec = (id: CheatSection, title: string, key: string, body: string) =>
    `<section class="card cheat-sec${focus === id ? ' focus' : ''}" data-cheat-sec="${id}"><h4>${title}<kbd>${key}</kbd></h4>${body}</section>`;
  overlay.innerHTML = `<div class="modal cheat-modal" data-testid="cheat-modal">
    ${app.modalTitlebar('Cheat', `<span class="cheat-flag" data-testid="cheat-flag">Game marked as cheated</span>`)}
    <div class="modal-body cheat-body">
      <p class="muted cheat-cursor">Cursor tile <strong data-testid="cheat-cursor">(${cur.x}, ${cur.y})</strong> · ${esc(TERRAIN_NAMES[tile.terrain] ?? tile.terrain)}${cityHere ? ` · ${esc(cityHere.name)}` : ''}. Right-click or use View Pieces (V) to pick another tile.</p>
      <div class="cheat-grid">
        ${sec('reveal', 'Reveal map', 'Shift+F2', `<button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-reveal">Reveal the whole map</button>`)}
        ${sec('gold', 'Treasury', 'Shift+F9', `<div class="cheat-row"><select data-testid="cheat-gold-civ">${civOpts(pid)}</select><input type="number" data-testid="cheat-gold-amt" value="500" step="100" /><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-gold">Add gold</button></div>`)}
        ${sec('tech', 'Advances', 'Shift+F6', `<div class="cheat-row"><select data-testid="cheat-tech-id">${[...missing, ...TECHS.filter((t) => g.playerCiv.techs.includes(t.id))].map((t) => `<option value="${t.id}">${esc(t.name)}${g.playerCiv.techs.includes(t.id) ? ' (known)' : ''}</option>`).join('')}</select><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-tech">Give</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-tech-remove">Remove</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-tech-all"${missing.length ? '' : ' disabled'}>All</button></div>`)}
        ${sec('unit', 'Create unit at cursor', 'Shift+F1', `<div class="cheat-row"><select data-testid="cheat-unit-type">${UNIT_TYPES.map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select><select data-testid="cheat-unit-civ">${civOpts(pid, true)}</select><label class="cheat-chk"><input type="checkbox" data-testid="cheat-unit-vet" />Veteran</label><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-unit">Create</button></div><div class="cheat-row"><button type="button" class="btn btn--sm btn--danger" data-testid="cheat-destroy-units">Destroy all units at cursor</button></div>`)}
        ${sec('unitedit', 'Edit unit at cursor', 'Ctrl+Shift+U', unitsHere.length ? `<div class="cheat-row"><select data-testid="cheat-edit-unit">${unitsHere.map((u) => `<option value="${u.id}">${esc(UNIT_TYPES.find((t) => t.id === u.typeId)?.name ?? u.typeId)} (${esc(CIVS[u.civId]?.adjective ?? 'Barbarian')}${u.veteran ? ', veteran' : ''}, ${u.hp}/${u.maxHp} HP)</option>`).join('')}</select></div><div class="cheat-row"><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-unit-vet-toggle">Toggle veteran</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-unit-heal">Full HP</button><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-unit-moves">Restore moves</button></div>` : '<p class="muted">No units on the cursor tile.</p>')}
        ${sec('city', 'Edit city', 'Ctrl+Shift+C', citySel ? `<div class="cheat-row"><select data-testid="cheat-city-id">${g.cities.map((c) => `<option value="${c.id}"${c.id === citySel.id ? ' selected' : ''}>${esc(c.name)} (${esc(CIVS[c.civId]?.adjective ?? '')}, ${c.size})</option>`).join('')}</select><input type="number" min="1" max="40" data-testid="cheat-city-size" value="${citySel.size}" /><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-city-apply">Set size</button></div><div class="cheat-row"><select data-testid="cheat-city-bld">${BUILDINGS.filter((b) => !b.spacePart).map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-city-add">Add improvement</button></div>` : '<p class="muted">No cities yet.</p>')}
        ${sec('gov', 'Force government', 'Shift+F7', `<div class="cheat-row"><select data-testid="cheat-gov-civ">${civOpts(pid)}</select><select data-testid="cheat-gov-id">${GOVERNMENTS.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-gov">Set</button></div>`)}
        ${sec('year', 'Game year', 'Shift+F4', `<div class="cheat-row"><input type="number" data-testid="cheat-year" value="${g.year}" step="10" /><span class="muted">${fmtYear(g.year)} (negative = BC)</span><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-year-set">Set</button></div>`)}
        ${sec('civ', 'Play as another civilization', 'Shift+F3', `<div class="cheat-row"><select data-testid="cheat-civ-id">${civOpts(pid)}</select><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-civ">Switch</button></div>`)}
        ${sec('kill', 'Destroy civilization', 'Shift+F5', `<div class="cheat-row"><select data-testid="cheat-kill-id">${civs.filter((c) => c.id !== pid).map((c) => `<option value="${c.id}">${esc(CIVS[c.id]?.name ?? '')}</option>`).join('')}</select><button type="button" class="btn btn--sm btn--danger" data-testid="cheat-kill"${civs.length > 1 ? '' : ' disabled'}>Destroy</button></div>`)}
        ${sec('terrain', 'Terrain at cursor', 'Shift+F8', `<div class="cheat-row"><select data-testid="cheat-terrain">${terrains.map((t) => `<option value="${t}"${t === tile.terrain ? ' selected' : ''}>${esc(TERRAIN_NAMES[t])}</option>`).join('')}</select><select data-testid="cheat-terrain-imp"><option value="">No improvement</option>${['irrigation', 'farmland', 'mine', 'fortress'].map((i) => `<option value="${i}"${tile.improvement === i ? ' selected' : ''}>${i}</option>`).join('')}</select></div><div class="cheat-row"><label class="cheat-chk"><input type="checkbox" data-testid="cheat-terrain-road"${tile.road ? ' checked' : ''} />Road</label><label class="cheat-chk"><input type="checkbox" data-testid="cheat-terrain-river"${tile.river ? ' checked' : ''} />River</label><label class="cheat-chk"><input type="checkbox" data-testid="cheat-terrain-poll"${tile.pollution ? ' checked' : ''} />Pollution</label><button type="button" class="btn btn--sm btn--secondary" data-testid="cheat-terrain-apply">Apply</button></div>`)}
      </div>
      <div class="win__foot"><button type="button" class="btn btn--secondary" data-testid="cheat-off">Turn cheats off</button><span class="spacer"></span><button type="button" class="btn btn--primary" data-testid="cheat-done">Done</button></div>
    </div>
  </div>`;
  app.bindModalClose(overlay);
  const q = <T extends HTMLElement>(id: string) => overlay.querySelector(`[data-testid="${id}"]`) as T | null;
  const val = (id: string) => (q<HTMLInputElement>(id)?.value ?? '');
  const on = (id: string, fn: () => void) =>
    q(id)?.addEventListener('click', () => {
      sfxUiClick();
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
    cheatCitySize(app, Number(val('cheat-city-id')), Number(val('cheat-city-size')));
    again('City size set');
  });
  on('cheat-city-add', () => {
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
  overlay.querySelector('.cheat-sec.focus')?.scrollIntoView({ block: 'nearest' });
}
