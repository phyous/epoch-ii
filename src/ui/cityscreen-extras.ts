/**
 * City screen additions (A4 CSC-05, CSC-10, CSC-18, CSC-22):
 *   units present with Activate / Sentry / Fortify, prev/next city (buttons + ←/→),
 *   food box with granary line and turns-to-grow, and click-the-centre auto-arrange.
 * app.ts calls these from showCity() with one line each.
 */
import type { App } from './app';
import type { City } from '../game/types';
import { UNIT_TYPES, BUILDINGS, CIVS } from '../game/types';
import { autoAssignWorkedTiles, canGrow, foodKeptOnGrowth, emptySpecialists, ensureWorkedTiles } from '../game/economy';
import { esc } from './screens';
import { glyph } from './glyphs';
import { sfxUiClick, sfxUnitSelect } from '../game/sound';

/** Own cities in a stable order (capital first, then founding order). */
export function ownCityCycle(app: App): City[] {
  const g = app.game!;
  const pid = g.config.playerCivId;
  return g.cities
    .filter((c) => c.civId === pid)
    .sort((a, b) => (b.buildings.includes('palace') ? 1 : 0) - (a.buildings.includes('palace') ? 1 : 0) || a.id - b.id);
}

export function cycleCity(app: App, dir: 1 | -1): boolean {
  const g = app.game;
  const cur = g?.selectedCity();
  if (!g || !cur) return false;
  const list = ownCityCycle(app);
  if (list.length < 2) return false;
  const i = list.findIndex((c) => c.id === cur.id);
  const next = list[(i + dir + list.length) % list.length]!;
  sfxUiClick();
  app.cityTileFocus = null;
  app.cityTilePending = false;
  app.openCityById(next.id);
  return true;
}

/** Prev / next city arrows for the city sheet header. */
const BIG_KEY = 'epoch-ii-city-big';
export function cityBig(): boolean {
  try {
    return localStorage.getItem(BIG_KEY) === '1';
  } catch {
    return false;
  }
}

export function cityNavHtml(app: App, city: City): string {
  const list = ownCityCycle(app);
  const big = `<button type="button" class="city-nav-btn city-big-btn" data-city-big data-testid="city-enlarge" aria-pressed="${cityBig()}" title="${cityBig() ? 'Normal city window' : 'Large city window'} (View ▸ City Window)" aria-label="${cityBig() ? 'Normal city window' : 'Large city window'}">${glyph(cityBig() ? 'collapse' : 'expand')}</button>`;
  if (list.length < 2) return `<div class="city-nav" data-testid="city-nav">${big}</div>`;
  const i = list.findIndex((c) => c.id === city.id);
  const prev = list[(i - 1 + list.length) % list.length]!;
  const next = list[(i + 1) % list.length]!;
  return `<div class="city-nav" data-testid="city-nav">
    <button type="button" class="city-nav-btn" data-city-step="-1" data-testid="city-prev" aria-label="Previous city: ${esc(prev.name)}" title="Previous city: ${esc(prev.name)} (←)">${glyph('chevleft')}<span>${esc(prev.name)}</span></button>
    <span class="city-nav-pos muted">${i + 1} / ${list.length}</span>
    <button type="button" class="city-nav-btn" data-city-step="1" data-testid="city-next" aria-label="Next city: ${esc(next.name)}" title="Next city: ${esc(next.name)} (→)"><span>${esc(next.name)}</span>${glyph('chevright')}</button>
    ${big}
  </div>`;
}

/** Units standing in the city (Civ II "units present"), with quick orders. */
export function unitsPresentHtml(app: App, city: City): string {
  const g = app.game!;
  const units = g.units
    .filter((u) => u.x === city.x && u.y === city.y && u.civId === city.civId && u.embarkedOn === null)
    .sort((a, b) => a.id - b.id);
  const rows = units
    .map((u) => {
      const ut = UNIT_TYPES.find((t) => t.id === u.typeId);
      const state = u.fortified ? 'Fortified' : u.orders === 'sentry' ? 'Sentry' : u.orders === 'sleep' ? 'Sleeping' : g.hasActiveGoto(u) ? 'Goto' : u.movesLeft > 0 ? 'Ready' : 'Done';
      const home = u.homeCityId == null ? 'no home' : u.homeCityId === city.id ? 'home' : `from ${esc(g.cities.find((c) => c.id === u.homeCityId)?.name ?? '?')}`;
      const canFort = !!ut && ut.domain === 'land' && !ut.settler && ut.role !== 'trade' && ut.role !== 'spy';
      return `<li class="present-row${u.id === g.selectedUnitId ? ' current' : ''}" data-testid="present-unit">
        <span class="prod-unit-sprite present-ico" style="${app.unitSpriteStyle(u.typeId, 32, u.civId)}"></span>
        <span class="present-name">${esc(ut?.name ?? u.typeId)}${u.veteran ? '<span class="vet-star">★</span>' : ''}<span class="muted">${state} · ${home}${u.hp < u.maxHp ? ` · ${u.hp}/${u.maxHp} HP` : ''}</span></span>
        <span class="present-acts">
          <button type="button" data-present-act="activate" data-unit-id="${u.id}" data-testid="present-activate" title="Activate (select on the map)">Activate</button>
          <button type="button" data-present-act="sentry" data-unit-id="${u.id}" data-testid="present-sentry" title="Sentry" aria-pressed="${u.orders === 'sentry'}"${u.orders === 'sentry' ? ' class="on"' : ''}>${glyph('sentry')}</button>
          ${canFort ? `<button type="button" data-present-act="fortify" data-unit-id="${u.id}" data-testid="present-fortify" title="Fortify" aria-pressed="${u.fortified}"${u.fortified ? ' class="on"' : ''}>${glyph('fortify')}</button>` : ''}
        </span>
      </li>`;
    })
    .join('');
  return `<div class="units-present" data-testid="units-present">
    <div class="section-title">Units present <span class="muted">${units.length || ''}</span></div>
    <ul class="present-list">${rows || '<li class="muted present-empty">No units in the city. It is undefended.</li>'}</ul>
  </div>`;
}

/**
 * Food box: stored/needed bar, the granary line (food kept on growth), and
 * turns-to-grow (or starve / capped).
 */
export function foodBoxHtml(city: City, foodPerTurn: number, needed: number): string {
  const pct = needed > 0 ? Math.min(100, Math.floor((city.food / needed) * 100)) : 0;
  const kept = foodKeptOnGrowth(city, needed);
  const granaryPct = needed > 0 ? Math.round((kept / needed) * 100) : 0;
  let eta: string;
  let tone = '';
  if (!canGrow(city) && foodPerTurn >= 0) {
    eta = `Size capped: needs ${city.size >= 16 ? 'a Sewer System' : 'an Aqueduct'} to grow`;
    tone = 'warn';
  } else if (foodPerTurn > 0) {
    const n = Math.max(1, Math.ceil((needed - city.food) / foodPerTurn));
    eta = `Grows in <strong data-testid="food-turns">${n}</strong> turn${n === 1 ? '' : 's'}`;
  } else if (foodPerTurn < 0) {
    const n = Math.max(1, Math.ceil((city.food + 1) / -foodPerTurn));
    eta = `Starves in <strong data-testid="food-turns">${n}</strong> turn${n === 1 ? '' : 's'}`;
    tone = 'bad';
  } else {
    eta = 'No food surplus: the city will not grow';
    tone = 'warn';
  }
  // Civ II food box: one cell per `step` food (at most 30 cells), the granary line marks
  // how much stays in the box when the city grows.
  const step = Math.max(1, Math.ceil(needed / 30));
  const cells = Math.max(1, Math.ceil(needed / step));
  const full = Math.floor(city.food / step);
  const grid = Array.from({ length: cells }, (_, i) => `<i class="fb-cell${i < full ? ' on' : ''}"></i>`).join('');
  return `<div class="storage-box food-box" data-testid="food-box">
    <div class="box-title">Food Storage</div>
    <div class="fb-meter" role="progressbar" aria-label="Food stored" aria-valuemin="0" aria-valuemax="${needed}" aria-valuenow="${city.food}" data-pct="${pct}">
      <div class="fb-grid" style="--fb-cells:${cells}">${grid}</div>
      ${kept ? `<div class="granary-line" data-testid="granary-line" style="left:${granaryPct}%" title="Granary: keeps ${kept} food when the city grows"><span>Granary</span></div>` : ''}
    </div>
    <div class="box-nums">${city.food} / ${needed} <span class="muted">· ${foodPerTurn >= 0 ? '+' : ''}${foodPerTurn}/turn</span></div>
    <div class="fb-eta fb-${tone || 'ok'}" data-testid="food-eta">${eta}${kept ? ` · <span class="muted">Granary keeps ${kept}</span>` : ''}</div>
  </div>`;
}

/** Wire prev/next, units-present orders, and centre-tile auto-arrange. */
export function bindCityExtras(app: App, overlay: HTMLElement, city: City): void {
  const g = app.game!;
  // View ▸ City Window size (UI-25): large = nearly the whole screen on desktop.
  overlay.querySelector('[data-testid="city-modal"]')?.classList.toggle('city-big', cityBig());
  overlay.querySelector('[data-city-big]')?.addEventListener('click', () => {
    try {
      localStorage.setItem(BIG_KEY, cityBig() ? '0' : '1');
    } catch {
      /* ignore */
    }
    sfxUiClick();
    app.showCity();
  });
  overlay.querySelectorAll('[data-city-step]').forEach((b) =>
    b.addEventListener('click', () => cycleCity(app, Number((b as HTMLElement).dataset.cityStep) as 1 | -1))
  );
  overlay.querySelectorAll('[data-present-act]').forEach((b) =>
    b.addEventListener('click', () => {
      const el = b as HTMLElement;
      const u = g.units.find((x) => x.id === Number(el.dataset.unitId));
      if (!u) return;
      const act = el.dataset.presentAct;
      if (act === 'activate') {
        g.wakeUnit(u);
        g.selectedUnitId = u.id;
        g.selectedCityId = null;
        sfxUnitSelect();
        app.closeOverlayToMap();
        app.centerOnSelection();
        return;
      }
      if (act === 'sentry') {
        if (u.orders === 'sentry') g.wakeUnit(u);
        else {
          g.clearGoto(u);
          u.fortified = false;
          u.orders = 'sentry';
        }
      } else if (act === 'fortify') {
        if (u.fortified) g.wakeUnit(u);
        else g.fortifyUnit(u);
      }
      sfxUiClick();
      app.showCity();
      app.updateHUD();
    })
  );
  // CSC-22: the city centre tile re-optimises tile assignment.
  const centre = overlay.querySelector('.mini-cell.is-city') as HTMLElement | null;
  if (centre && city.civId === g.config.playerCivId) {
    centre.classList.add('cg-arrange');
    centre.dataset.testid = 'city-centre-tile';
    centre.title = 'Auto-arrange citizens on the best tiles';
    centre.addEventListener(
      'click',
      (ev) => {
        ev.stopImmediatePropagation();
        ev.preventDefault();
        // Civ II: every citizen goes back to the best tiles; leftovers become specialists.
        city.specialists = emptySpecialists();
        autoAssignWorkedTiles(city, g.map);
        ensureWorkedTiles(city, g.map);
        g.refreshCityMood(city);
        g.statusMessage = `${city.name}: citizens rearranged for the best yield.`;
        sfxUiClick();
        app.cityTileFocus = null;
        app.cityTilePending = false;
        app.showCity();
        app.updateHUD();
        app.showToast('Citizens auto-arranged');
      },
      true
    );
  }
}

/**
 * Investigate City (CSC-24): a read-only city report after an Envoy/Agent investigates.
 * Shows what the Civ II read-only city screen shows; nothing in it can be changed.
 */
export function showInvestigateReport(app: App, x: number, y: number): void {
  const g = app.game;
  if (!g) return;
  const city = g.cityAt(x, y);
  if (!city) return;
  const last = g.logEntries[g.logEntries.length - 1];
  if (!last || !last.text.startsWith(`Report on ${city.name}`)) return;
  const owner = CIVS[city.civId];
  const prodName = city.production ? UNIT_TYPES.find((u) => u.id === city.production)?.name ?? BUILDINGS.find((b) => b.id === city.production)?.name ?? city.production : 'Nothing';
  const cost = city.production ? g.prodCost(city.production) : 0;
  const units = g.units.filter((u) => u.x === city.x && u.y === city.y && u.embarkedOn === null);
  const face = (k: string, n: number) => (n > 0 ? `<span class="mood-face"><img class="pix-icon" src="./assets/city-ui/${k}.png" alt="${k}" width="16" height="16" />${n}</span>` : '');
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  (app as unknown as { screen: string }).screen = 'investigate';
  overlay.innerHTML = `<div class="modal investigate-modal" data-testid="investigate-modal">
    ${app.modalTitlebar(`${city.name}`, `${owner?.adjective ?? ''} · size ${city.size} · read-only`)}
    <div class="modal-body">
      <p class="muted inv-lead">Our agent's report. This city belongs to the ${esc(owner?.name ?? 'enemy')}; nothing here can be changed.</p>
      <div class="inv-grid">
        <div class="card inv-card"><div class="section-title">Citizens</div><div>${face('happy', city.happy)}${face('content', city.content)}${face('unhappy', city.unhappy)}</div></div>
        <div class="card inv-card"><div class="section-title">Production</div><div data-testid="inv-prod"><strong>${esc(prodName)}</strong>${cost ? ` <span class="muted">${city.shields} / ${cost}</span>` : ''}</div></div>
        <div class="card inv-card"><div class="section-title">Food</div><div>${city.food} stored</div></div>
      </div>
      <div class="section-title">Improvements</div>
      <ul class="inv-blds" data-testid="inv-buildings">${
        city.buildings
          .map((id) => `<li><span class="bld-icon" style="${app.buildingIconStyle(id, 24)}"></span>${esc(BUILDINGS.find((b) => b.id === id)?.name ?? id)}</li>`)
          .join('') || '<li class="muted">None</li>'
      }</ul>
      <div class="section-title">Units in the city</div>
      <ul class="inv-units">${
        units
          .map((u) => `<li><span class="prod-unit-sprite" style="${app.unitSpriteStyle(u.typeId, 28, u.civId)}"></span>${esc(UNIT_TYPES.find((t) => t.id === u.typeId)?.name ?? u.typeId)}${u.veteran ? ' ★' : ''}</li>`)
          .join('') || '<li class="muted">Undefended</li>'
      }</ul>
    </div>
  </div>`;
  app.bindModalClose(overlay);
}
