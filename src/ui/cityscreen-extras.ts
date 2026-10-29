/**
 * City screen additions (A4 CSC-05, CSC-10, CSC-18, CSC-22):
 *   units present with Activate / Sentry / Fortify, prev/next city (buttons + ←/→),
 *   food box with granary line and turns-to-grow, and click-the-centre auto-arrange.
 * app.ts calls these from showCity() with one line each.
 */
import type { App } from './app';
import type { City } from '../game/types';
import { UNIT_TYPES } from '../game/types';
import { arrangeCity, canGrow, foodKeptOnGrowth, ensureWorkedTiles, starveTurnsLeft } from '../game/economy';
import { esc } from './screens';
import { glyph } from './glyphs';
import { emptyState } from './emptyState';
import { sfxUiClick, sfxUnitSelect } from '../game/sound';
import { signed } from '../game/numfmt';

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

/** PRESENT-DISBAND (b219): the unit whose Disband button in Units present shows Confirm. */
let presentDisbandArmed: number | null = null;
/** b227 #1: when the armed Confirm lapses (performance.now()), so its countdown can tick. */
let presentArmUntil = 0;
const PRESENT_ARM_MS = 12_000;
/** b227 #1: 'Confirm (Ns)' counting down, 'Confirm?' once past the window (kept while hovered). */
function presentArmLabel(): string {
  const left = Math.ceil((presentArmUntil - performance.now()) / 1000);
  return left >= 1 ? `Confirm (${left}s)` : 'Confirm?';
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
        <span class="present-name">${esc(ut?.name ?? u.typeId)}${u.veteran ? '<span class="vet-badge" data-testid="present-vet" title="Veteran: +50% attack and defense">Vet</span>' : ''}<span class="muted">${state} · ${home}${u.hp < u.maxHp ? ` · ${u.hp}/${u.maxHp} HP` : ''}</span></span>
        <span class="present-acts">
          <button type="button" data-present-act="activate" data-unit-id="${u.id}" data-testid="present-activate" title="Activate (select on the map)">Activate</button>
          <button type="button" data-present-act="sentry" data-unit-id="${u.id}" data-testid="present-sentry" title="Sentry" aria-pressed="${u.orders === 'sentry'}"${u.orders === 'sentry' ? ' class="on"' : ''}>${glyph('sentry')}</button>
          ${canFort ? `<button type="button" data-present-act="fortify" data-unit-id="${u.id}" data-testid="present-fortify" title="${u.fortified ? 'Unfortify' : 'Fortify'}" aria-pressed="${u.fortified}"${u.fortified ? ' class="on"' : ''}>${glyph('fortify')}</button>` : ''}
          ${u.homeCityId !== city.id ? `<button type="button" data-present-act="rehome" data-unit-id="${u.id}" data-testid="present-rehome" title="Rehome: ${esc(city.name)} supports this unit">${glyph('home')}</button>` : ''}
          ${presentDisbandArmed === u.id
            ? `<button type="button" class="danger on" data-present-act="disband" data-armed="1" data-unit-id="${u.id}" data-testid="present-disband" title="Click again to disband" aria-label="Confirm disband">${presentArmLabel()}</button>`
            : `<button type="button" data-present-act="disband" data-unit-id="${u.id}" data-testid="present-disband" title="Disband (asks to confirm; half its cost goes to production)" aria-label="Disband">${glyph('disband')}</button>`}
        </span>
      </li>`;
    })
    .join('');
  return `<div class="units-present" data-testid="units-present">
    <div class="section-title">Units present <span class="muted">${units.length || ''}</span></div>
    <ul class="present-list">${rows || emptyState({ tag: 'li', compact: true, icon: 'fortify', line: 'No units in the city. It is undefended.', testId: 'present-empty' }).replace('class="empty-state', 'class="present-empty empty-state')}</ul>
  </div>`;
}

/**
 * Food box: stored/needed bar, the granary line (food kept on growth), and
 * turns-to-grow (or starve / capped).
 */
export function foodBoxHtml(city: City, foodPerTurn: number, needed: number, opts: { settlers?: boolean; foodUnitName?: string; raptureGrows?: boolean } = {}): string {
  const pct = needed > 0 ? Math.min(100, Math.floor((city.food / needed) * 100)) : 0;
  const kept = foodKeptOnGrowth(city, needed);
  const granaryPct = needed > 0 ? Math.round((kept / needed) * 100) : 0;
  let eta: string;
  let tone = '';
  // GRANARY-NOTE-WHILE-STARVING: the Granary only keeps food when the city grows (game.ts
  // growth branch; starving empties the box, rapture never resets it), so the note shows
  // only while the box is actually filling towards growth.
  let granaryNote = false;
  if (!canGrow(city) && foodPerTurn >= 0) {
    eta = `Size capped: needs ${city.size >= 16 ? 'a Sewer System' : 'an Aqueduct'} to grow`;
    tone = 'warn';
  } else if (opts.raptureGrows) {
    // FOOD-WLTKD-WORDING: a celebrating Senate / Commonwealth city grows next turn (rapture).
    // FOOD-RAPTURE-WORDING: "next turn" already says when ("…(rapture): 1 turn" said it twice).
    eta = 'Grows <strong data-testid="food-turns" data-turns="1">next turn</strong> (rapture)';
  } else if (foodPerTurn > 0) {
    const n = Math.max(1, Math.ceil((needed - city.food) / foodPerTurn));
    eta = `Grows in <strong data-testid="food-turns">${n}</strong> turn${n === 1 ? '' : 's'}`;
    granaryNote = kept > 0;
  } else if (foodPerTurn < 0 && (city.size > 1 || opts.settlers || opts.foodUnitName)) {
    // STARVE-WARN-SIZE1-NEVER-SHRINKS / STARVE-WARN-WRONG-UNIT: empty granary disbands the
    // supported Settler/Engineers the engine would pick; only size > 1 shrinks.
    const n = starveTurnsLeft(city.food, foodPerTurn);
    const unit = opts.foodUnitName || (opts.settlers ? 'Settler' : '');
    eta = unit
      ? `${unit} disbanded in <strong data-testid="food-turns">${n}</strong> turn${n === 1 ? '' : 's'}`
      : `Starves in <strong data-testid="food-turns">${n}</strong> turn${n === 1 ? '' : 's'}`;
    tone = 'bad';
  } else if (foodPerTurn < 0) {
    eta = 'Food deficit: a size 1 city cannot grow (it does not shrink)';
    tone = 'warn';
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
    <div class="box-nums">${city.food} / ${needed} <span class="muted">· ${signed(foodPerTurn)}/turn</span></div>
    <div class="fb-eta fb-${tone || 'ok'}" data-testid="food-eta">${eta}${granaryNote ? ` · <span class="muted" data-testid="granary-note">Granary keeps ${kept} when it grows</span>` : ''}</div>
  </div>`;
}

/** Wire prev/next, units-present orders, and centre-tile auto-arrange. */
/**
 * PLAY83: a vertical mouse wheel scrolls a strip that only scrolls sideways (the town row,
 * or any list wider than its box) instead of doing nothing.
 */
export function wheelToHorizontal(el: HTMLElement): void {
  el.addEventListener(
    'wheel',
    (ev) => {
      if (ev.ctrlKey || Math.abs(ev.deltaX) >= Math.abs(ev.deltaY)) return;
      const maxX = el.scrollWidth - el.clientWidth;
      // Only a strip that really scrolls sideways takes the wheel: it overflows horizontally
      // (a few px of vertical slack is fine) AND can be scrolled (overflow-x auto/scroll —
      // an overflow-x: hidden list still moves under scrollLeft and swallowed the wheel).
      // Anything else lets it through, so the column scrolls vertically.
      if (maxX <= 1 || el.scrollHeight - el.clientHeight > maxX) return;
      if (!/^(auto|scroll)$/.test(getComputedStyle(el).overflowX)) return;
      const step = ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? el.clientWidth : 1);
      const next = Math.max(0, Math.min(maxX, el.scrollLeft + step));
      if (next === el.scrollLeft) return;
      el.scrollLeft = next;
      ev.preventDefault();
    },
    { passive: false }
  );
}

/** Re-render the city screen keeping every scrolled box where it was (b221). */
function keepScroll(overlay: HTMLElement, render: () => void): void {
  const pos: [number, number, number][] = [];
  const all = [...overlay.querySelectorAll<HTMLElement>('*')];
  all.forEach((e, i) => {
    if (e.scrollTop || e.scrollLeft) pos.push([i, e.scrollTop, e.scrollLeft]);
  });
  render();
  const host = overlay.isConnected ? overlay : (document.querySelector<HTMLElement>('[data-testid="city-modal"]')?.parentElement ?? overlay);
  const now = [...host.querySelectorAll<HTMLElement>('*')];
  for (const [i, t, l] of pos) {
    const e = now[i];
    if (e) {
      e.scrollTop = t;
      e.scrollLeft = l;
    }
  }
}

export function bindCityExtras(app: App, overlay: HTMLElement, city: City): void {
  const g = app.game!;
  overlay.querySelectorAll<HTMLElement>('.town-row, .prod-list, .city-q-list, .prod-tabs').forEach(wheelToHorizontal);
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
      if (act !== 'disband') presentDisbandArmed = null;
      if (act === 'disband') {
        // PRESENT-DISBAND (b219): the first click arms (Confirm), the second disbands.
        // CITY-TRASH-DISBAND-NO-CONFIRM (b221): the first press arms in place (no re-render, so
        // a scrolled list does not jump and the next press lands on Confirm) and says so.
        const name = UNIT_TYPES.find((t) => t.id === u.typeId)?.name ?? 'the unit';
        if (presentDisbandArmed !== u.id || el.dataset.armed !== '1') {
          overlay.querySelectorAll<HTMLElement>('[data-present-act="disband"][data-armed="1"]').forEach((o) => {
            delete o.dataset.armed;
            o.classList.remove('danger', 'on');
            o.setAttribute('aria-label', 'Disband');
            o.innerHTML = glyph('disband');
          });
          presentDisbandArmed = u.id;
          el.dataset.armed = '1';
          el.classList.add('danger', 'on');
          el.title = 'Click again to disband';
          el.setAttribute('aria-label', 'Confirm disband');
          // DISBAND-WINDOW-12S (b228): 8 s lapsed twice for QA between the two clicks; 12 s.
          presentArmUntil = performance.now() + PRESENT_ARM_MS;
          el.textContent = presentArmLabel();
          const id = u.id;
          // b227 #1: the label counts down (it used to read a static 'Confirm' while the toast
          // said '8 s'), and the arm does not lapse while the pointer rests on Confirm, so a
          // slow second click still disbands (as the unit bar's Disband does since b226).
          const cur = () => overlay.querySelector<HTMLElement>(`[data-present-act="disband"][data-unit-id="${id}"]`);
          const tick = window.setInterval(() => {
            const b = cur();
            if (presentDisbandArmed !== id || !b || !b.isConnected) { window.clearInterval(tick); return; }
            const want = presentArmLabel();
            if (b.textContent !== want) b.textContent = want;
            if (performance.now() < presentArmUntil || b.matches(':hover')) return;
            window.clearInterval(tick);
            presentDisbandArmed = null;
            delete b.dataset.armed;
            b.classList.remove('danger', 'on');
            b.setAttribute('aria-label', 'Disband');
            b.innerHTML = glyph('disband');
          }, 250);
          sfxUiClick();
          app.showToast(`Press Confirm within ${PRESENT_ARM_MS / 1000} s to disband ${name}.`);
          return;
        }
        presentDisbandArmed = null;
        app.showToast(g.disbandUnit(u));
        keepScroll(overlay, () => app.showCity());
        app.updateHUD();
        app.requestRender?.();
        return;
      }
      if (act === 'rehome') {
        if (g.rehomeUnit(u)) app.showToast(`${UNIT_TYPES.find((t) => t.id === u.typeId)?.name ?? 'Unit'} now supported by ${city.name}.`);
        sfxUiClick();
        app.showCity();
        app.updateHUD();
        return;
      }
      if (act === 'activate') {
        g.wakeUnit(u);
        g.selectedUnitId = u.id;
        g.selectedCityId = null;
        sfxUnitSelect();
        app.closeOverlayToMap();
        app.centerOnSelection();
        return;
      }
      // ORDER-NO-FEEDBACK (b221): each order says what it did.
      const uname = UNIT_TYPES.find((t) => t.id === u.typeId)?.name ?? 'Unit';
      if (act === 'sentry') {
        if (u.orders === 'sentry') {
          g.wakeUnit(u);
          app.showToast(`${uname} woken: no longer on sentry.`);
        } else {
          g.clearGoto(u);
          u.fortified = false;
          u.orders = 'sentry';
          app.showToast(`${uname} on sentry: it wakes when an enemy comes near.`);
        }
      } else if (act === 'fortify') {
        if (u.fortified) {
          g.wakeUnit(u);
          app.showToast(`${uname} no longer fortified.`);
        } else {
          g.fortifyUnit(u);
          app.showToast(`${uname} fortified: +50% defense.`);
        }
      }
      sfxUiClick();
      keepScroll(overlay, () => app.showCity());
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
        // Civ II auto-arrange: order first with the fewest entertainers, then every other
        // citizen on the best tiles, food first (AUTOASSIGN-CAUSES-DISORDER).
        const res = arrangeCity(city, g.map);
        ensureWorkedTiles(city, g.map);
        g.refreshCityMood(city);
        g.statusMessage = res.warning ? `${city.name}: ${res.warning}` : `${city.name}: citizens rearranged for the best yield.`;
        sfxUiClick();
        app.cityTileFocus = null;
        app.cityTilePending = false;
        app.showCity();
        app.updateHUD();
        app.showToast(res.warning ?? (res.entertainers > 0 ? `Citizens auto-arranged · ${res.entertainers} entertainer${res.entertainers === 1 ? '' : 's'} keep order` : 'Citizens auto-arranged'));
      },
      true
    );
  }
}

