/**
 * Newer management screens, kept out of app.ts: spaceship, save slots, event log,
 * city list and military summary (Advisors tabs), government comparison helpers.
 * Each takes the App and renders into the shared overlay.
 */
import type { App } from './app';
import type { Game } from '../game/game';
import type { City, GameLogEntry, GovernmentDef, Unit } from '../game/types';
import { CIVS, UNIT_TYPES, BUILDINGS } from '../game/types';
import { glyph } from './glyphs';
import { SPACE_CAPS, SPACE_PART_IDS, MODULE_LABEL, MODULE_KINDS, MODULE_KIND_CAP, nextModuleKind, type SpacePartSlot } from '../game/space';
import type { SpaceModuleKind } from '../game/types';
import { calcCityYield, foodNeeded, isInDisorder, canGrow, coerceArrayProp } from '../game/economy';
import { freeUnitsPerCity, getGovernment, GOVERNMENTS, MAX_RATE } from '../game/government';
import { listSaves, deleteSlot, MANUAL_SLOTS, AUTO_SLOTS, QUICK_SLOT, type SaveMeta } from '../game/save';
import { sfxUiClick, sfxUiConfirm, sfxUiOpenModal } from '../game/sound';

export function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function fmtYear(y: number): string {
  return y < 0 ? `${Math.abs(y)} BC` : `${y} AD`;
}

function overlayEl(app: App): HTMLElement {
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  return overlay;
}

function prodName(id: string | null | undefined): string {
  if (!id) return 'Idle';
  return UNIT_TYPES.find((u) => u.id === id)?.name ?? BUILDINGS.find((b) => b.id === id)?.name ?? id;
}

// ---------------------------------------------------------------------------
// Space race
// ---------------------------------------------------------------------------

/** Civs with a ship in flight (for the HUD countdown). */
export function spaceFlights(g: Game): { civId: number; turns: number; success: number }[] {
  const out: { civId: number; turns: number; success: number }[] = [];
  for (const civ of g.civs) {
    const sp = civ.space;
    if (!sp || sp.lost || sp.launchedTurn == null || sp.arrivalTurn == null) continue;
    out.push({ civId: civ.id, turns: Math.max(0, sp.arrivalTurn - g.turn), success: sp.successAtLaunch });
  }
  return out.sort((a, b) => a.turns - b.turns);
}

function pips(n: number, cap: number, need = 0, cls = ''): string {
  let h = '';
  for (let i = 0; i < cap; i++) {
    const on = i < n;
    const req = !on && i < need;
    h += `<span class="ss-pip${on ? ' on' : ''}${req ? ' need' : ''}${cls ? ` ${cls}` : ''}"></span>`;
  }
  return h;
}

/**
 * Ship diagram (SPC-05): an SVG built from the ship's parts. A truss spine runs left to
 * right; each drive pair (thrust orange, fuel blue) hangs at the stern, then modules
 * (habitation green, life support teal, solar gold) branch off the spine. Parts the
 * frame does not reach yet are outlined in red.
 */
export function shipDiagramSvg(layout: SpacePartSlot[], structure: number, launched: boolean): string {
  const W = 360;
  const H = 150;
  const cy = H / 2;
  const fill: Record<string, string> = { thrust: '#e08a3a', fuel: '#4a8ad8', habitation: '#58b060', life: '#3aa8a0', solar: '#e0c040' };
  const modules = layout.filter((p) => p.kind !== 'thrust' && p.kind !== 'fuel').length;
  const x0 = 20;
  // The spine reaches the last module; trusses still missing are drawn as a dashed red frame.
  const spineEnd = Math.max(x0 + 60, x0 + 8 * 13 + Math.ceil(modules / 2) * 34);
  const need = Math.max(structure, layout.length ? Math.max(...layout.map((p) => p.needs)) : 0, 1);
  const segW = (spineEnd - x0) / need;
  let out = '';
  for (let i = 0; i < need; i++) {
    const x = x0 + i * segW;
    if (i < structure) {
      out += `<rect x="${x.toFixed(1)}" y="${cy - 5}" width="${Math.max(2, segW - 1).toFixed(1)}" height="10" fill="#8a94a8" stroke="#2a3040" stroke-width="1"/>`;
      out += `<line x1="${x.toFixed(1)}" y1="${cy - 5}" x2="${(x + segW - 1).toFixed(1)}" y2="${cy + 5}" stroke="#4a5468" stroke-width="1"/>`;
    } else {
      out += `<rect x="${x.toFixed(1)}" y="${cy - 5}" width="${Math.max(2, segW - 1).toFixed(1)}" height="10" fill="none" stroke="#ff4040" stroke-width="1" stroke-dasharray="2 2"/>`;
    }
  }
  // Parts: drives stack at the stern (left), modules alternate above / below the spine.
  let drive = 0;
  let mod = 0;
  layout.forEach((p, i) => {
    const bad = !p.connected;
    const stroke = bad ? '#ff4040' : '#141820';
    const dash = bad ? ' stroke-dasharray="3 2"' : '';
    const title = `<title>${p.kind === 'thrust' ? 'Thrust' : p.kind === 'fuel' ? 'Fuel' : MODULE_LABEL[p.kind as SpaceModuleKind]}${bad ? ' — not connected: build more Space Trusses' : ''}</title>`;
    if (p.kind === 'thrust' || p.kind === 'fuel') {
      const col = Math.floor(drive / 2);
      const row = drive % 2;
      const x = x0 - 2 + col * 13;
      const y = row === 0 ? cy - 26 : cy + 8;
      out += `<g data-part="${i}">${title}<rect x="${x}" y="${y}" width="11" height="18" rx="2" fill="${fill[p.kind]}" stroke="${stroke}" stroke-width="${bad ? 2 : 1}"${dash}/>`;
      if (p.kind === 'thrust' && launched && !bad) out += `<polygon points="${x},${y + 4} ${x - 12},${y + 9} ${x},${y + 14}" fill="#ffd060"/>`;
      out += '</g>';
      drive++;
    } else {
      const slot = Math.floor(mod / 2);
      const up = mod % 2 === 0;
      const x = x0 + 8 * 13 + slot * 34;
      const y = up ? cy - 44 : cy + 12;
      if (p.kind === 'solar') {
        out += `<g data-part="${i}">${title}<rect x="${x}" y="${y + 6}" width="30" height="20" fill="${fill.solar}" stroke="${stroke}" stroke-width="${bad ? 2 : 1}"${dash}/>`;
        for (let k = 1; k < 3; k++) out += `<line x1="${x + k * 10}" y1="${y + 6}" x2="${x + k * 10}" y2="${y + 26}" stroke="#806010" stroke-width="1"/>`;
        out += '</g>';
      } else {
        out += `<g data-part="${i}">${title}<rect x="${x}" y="${y}" width="30" height="32" rx="${p.kind === 'habitation' ? 8 : 3}" fill="${fill[p.kind]}" stroke="${stroke}" stroke-width="${bad ? 2 : 1}"${dash}/>`;
        if (p.kind === 'habitation') out += `<circle cx="${x + 9}" cy="${y + 12}" r="3" fill="#dff"/><circle cx="${x + 21}" cy="${y + 12}" r="3" fill="#dff"/>`;
        out += '</g>';
      }
      mod++;
    }
  });
  const empty = !structure && !layout.length ? `<text x="${W / 2}" y="${cy + 4}" text-anchor="middle" fill="#8090a8" font-size="12">No parts built yet</text>` : '';
  return `<svg class="ss-diagram" data-testid="ss-diagram" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Spaceship layout"><rect width="${W}" height="${H}" fill="#070c18"/>${Array.from({ length: 24 }, (_, i) => `<circle cx="${(i * 97) % W}" cy="${(i * 53) % H}" r="0.8" fill="#9ab"/>`).join('')}${out}${empty}</svg>`;
}

export function showSpaceship(app: App): void {
  const g = app.game;
  if (!g) return;
  if (app.screen !== 'space') sfxUiOpenModal();
  app.screen = 'space';
  const pid = g.config.playerCivId;
  const civ = g.playerCiv;
  const st = g.spaceshipStatus(pid);
  const overlay = overlayEl(app);
  const pct = Math.round(st.success * 100);
  const hasTech = (t: string) => civ.techs.includes(t);
  const statusLine = st.lost
    ? '<span class="ss-bad">Our ship was lost.</span>'
    : st.launched
      ? `<span class="ss-good">In flight — arrives in <strong data-testid="ss-eta">${st.turnsToArrival ?? '?'}</strong> turn${st.turnsToArrival === 1 ? '' : 's'} (turn ${st.arrivalTurn}).</span>`
      : !st.raceOpen
        ? 'The race opens once the <strong>Epoch Spire</strong> stands somewhere in the world.'
        : st.canLaunch
          ? '<span class="ss-good">Ready for launch.</span>'
          : esc(st.reason);
  const partRow = (
    id: 'structure' | 'component' | 'module',
    label: string,
    tech: string,
    blurb: string,
    n: number,
    need = 0
  ) => {
    const b = BUILDINGS.find((x) => x.id === SPACE_PART_IDS[id])!;
    const known = hasTech(tech);
    return `<div class="ss-part" data-testid="ss-part-${id}">
      <div class="ss-part-head"><strong>${label}</strong> <span class="ss-count">${n}/${SPACE_CAPS[id]}</span>
        <span class="muted">${b.cost} shields${known ? '' : ` · needs ${esc(tech.replace(/_/g, ' '))}`}</span></div>
      <div class="ss-pips">${pips(n, SPACE_CAPS[id], need)}</div>
      <div class="muted ss-blurb">${esc(blurb)}</div>
    </div>`;
  };
  // Where the player can build the next part
  const cities = g.cities.filter((c) => c.civId === pid);
  const next = st.nextPart;
  const builders = cities
    .map((c) => {
      const building = c.production && BUILDINGS.find((b) => b.id === c.production)?.spacePart;
      const can = next ? g.cityCanProduce(c, next) : false;
      return { c, building: !!building, can };
    })
    .filter((r) => r.building || r.can)
    .slice(0, 8);
  const buildRows = builders.length
    ? builders
        .map(
          ({ c, building, can }) => `<li class="ss-builder">
            <span><strong>${esc(c.name)}</strong> <span class="muted">· ${esc(prodName(c.production))}</span></span>
            ${building ? '<span class="ss-tag">building part</span>' : ''}
            ${can && !building ? `<button type="button" data-ss-build="${c.id}">Build ${esc(prodName(next))}</button>` : ''}
            <button type="button" class="ss-open" data-ss-city="${c.id}">Open</button>
          </li>`
        )
        .join('')
    : `<li class="muted">${st.raceOpen ? (next ? 'No city can build the next part yet.' : 'The ship is complete — launch when ready.') : 'No parts can be built yet.'}</li>`;
  // Rival programmes
  const rivals = g.civs
    .filter((c) => c.id !== pid && !c.isBarbarian && c.space && (c.space.structure + c.space.component + c.space.module > 0 || c.space.launchedTurn != null))
    .map((c) => {
      const met = civ.met.includes(c.id) || civ.embassies.includes(c.id);
      const def = CIVS[c.id]!;
      const r = g.spaceshipStatus(c.id);
      const state = r.lost
        ? '<span class="ss-bad">lost</span>'
        : r.launched
          ? `<span class="ss-warn">in flight · <strong>${r.turnsToArrival}</strong> turns · ${Math.round(r.success * 100)}%</span>`
          : `building · ${r.structure}/${r.component}/${r.module}`;
      return `<li class="ss-rival" data-testid="ss-rival-${c.id}"><span class="civ-swatch" style="background:${met ? def.color : '#777'}"></span>
        <strong>${met ? esc(def.name) : 'Unknown civilization'}</strong> <span class="ss-rival-state">${state}</span></li>`;
    })
    .join('');
  const armed = app.launchArmed;
  const nextKind = civ.space ? nextModuleKind(civ.space) : 'habitation';
  overlay.innerHTML = `
    <div class="modal space-modal" data-testid="space-modal">
      ${app.modalTitlebar('Space Race', st.launched ? 'In flight' : st.raceOpen ? 'Race open' : 'Closed')}
      <div class="modal-body space-body">
        <p class="ss-status" data-testid="ss-status">${statusLine}</p>
        <div class="btn-row ss-launch-row">
          <button type="button" class="menu-btn-primary ss-launch${armed ? ' armed' : ''}${st.canLaunch ? ' ready' : ''}" data-testid="btn-launch" ${st.canLaunch ? '' : 'disabled'} title="${esc(st.canLaunch ? 'Launch from the capital' : st.reason)}">
            ${glyph('space')} ${st.launched ? 'Launched' : armed ? `Confirm launch (${pct}%)` : st.canLaunch ? `Launch (${pct}% success)` : 'Launch'}
          </button>
          ${!st.canLaunch && !st.launched ? `<span class="muted ss-launch-why">${esc(st.reason)}</span>` : ''}
        </div>
        ${shipDiagramSvg(st.layout, st.structure, st.launched)}
        <div class="ss-stats">
          <div class="ss-stat"><span class="lbl">Success</span><strong data-testid="ss-success">${pct}%</strong></div>
          <div class="ss-stat"><span class="lbl">Flight time</span><strong data-testid="ss-flight">${st.flightTurns ? `${st.flightTurns} yrs` : '—'}</strong></div>
          <div class="ss-stat"><span class="lbl">Frame</span><strong>${st.structure}/${st.structureNeeded || '—'}</strong></div>
          <div class="ss-stat"><span class="lbl">Population</span><strong data-testid="ss-pop">${st.population.toLocaleString('en-US')}</strong></div>
          <div class="ss-stat"><span class="lbl">Support</span><strong data-testid="ss-support">${Math.round(st.support * 100)}%</strong></div>
          <div class="ss-stat"><span class="lbl">Energy</span><strong data-testid="ss-energy">${Math.round(st.energy * 100)}%</strong></div>
          <div class="ss-stat"><span class="lbl">Fuel</span><strong>${Math.round(st.fuelPct * 100)}%</strong></div>
          <div class="ss-stat"><span class="lbl">Mass</span><strong>${st.mass.toLocaleString('en-US')} t</strong></div>
        </div>
        <div class="ss-parts">
          ${partRow('structure', 'Space Truss', 'space_flight', 'Frame: 1 per drive component and 2 per module. Unconnected parts (red) do not count.', st.structure, st.structureNeeded)}
          ${partRow('component', 'Drive Component', 'plastics', `Alternately thrust and fuel: ${st.thrust} thrust / ${st.fuel} fuel. Each pair shortens the flight.`, st.component)}
          ${partRow('module', 'Habitat Module', 'superconductor', `Habitation ${st.habitation} · Life Support ${st.lifeSupport} · Solar ${st.solar} (max ${MODULE_KIND_CAP} each). Life support must match habitation; each solar panel powers two modules.`, st.module)}
        </div>
        ${
          st.launched || st.lost
            ? ''
            : `<label class="ss-next-module">Next module becomes
          <select data-testid="ss-next-module">
            ${MODULE_KINDS.map((k) => `<option value="${k}" ${nextKind === k ? 'selected' : ''}>${MODULE_LABEL[k]}</option>`).join('')}
          </select>
        </label>`
        }
        <div class="ss-cols">
          <div class="ss-col">
            <div class="section-title">Build parts</div>
            <ul class="ss-builders" data-testid="ss-builders">${buildRows}</ul>
          </div>
          <div class="ss-col">
            <div class="section-title">Rival programmes</div>
            <ul class="ss-rivals" data-testid="ss-rivals">${rivals || '<li class="muted">No rival ship parts reported.</li>'}</ul>
          </div>
        </div>
      </div>
    </div>`;
  app.bindModalClose(overlay, () => {
    app.launchArmed = false;
    app.closeOverlayToMap();
  });
  overlay.querySelector('[data-testid="btn-launch"]')?.addEventListener('click', () => {
    if (!g.spaceshipStatus(pid).canLaunch) return;
    if (!app.launchArmed) {
      app.launchArmed = true;
      sfxUiClick();
      showSpaceship(app);
      return;
    }
    app.launchArmed = false;
    sfxUiConfirm();
    const msg = g.launchSpaceship(pid);
    app.showToast(msg === 'Launched.' ? 'Spaceship launched!' : msg);
    app.updateHUD();
    showSpaceship(app);
  });
  overlay.querySelector('[data-testid="ss-next-module"]')?.addEventListener('change', (e) => {
    g.setNextSpaceModule(pid, (e.target as HTMLSelectElement).value as SpaceModuleKind);
    sfxUiClick();
    showSpaceship(app);
  });
  overlay.querySelectorAll('[data-ss-build]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = Number((b as HTMLElement).dataset.ssBuild);
      if (next) g.setProduction(id, next);
      sfxUiConfirm();
      app.updateHUD();
      showSpaceship(app);
    })
  );
  overlay.querySelectorAll('[data-ss-city]').forEach((b) =>
    b.addEventListener('click', () => app.openCityById(Number((b as HTMLElement).dataset.ssCity)))
  );
}

// ---------------------------------------------------------------------------
// Save / Load slots
// ---------------------------------------------------------------------------

function slotTitle(key: string): string {
  if (key === QUICK_SLOT) return 'Quick save';
  const m = MANUAL_SLOTS.indexOf(key as (typeof MANUAL_SLOTS)[number]);
  if (m >= 0) return `Slot ${m + 1}`;
  const a = AUTO_SLOTS.indexOf(key as (typeof AUTO_SLOTS)[number]);
  return `Autosave ${a + 1}`;
}

function metaLine(m: SaveMeta | undefined): string {
  if (!m) return '<span class="muted">Empty</span>';
  const def = CIVS[m.civId];
  const when = m.date ? new Date(m.date).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'earlier';
  return `<span class="civ-swatch" style="background:${def?.color ?? '#888'}"></span>
    <strong>${esc(m.civName || def?.name || 'Unknown')}</strong>
    <span class="save-meta-bits">Turn ${m.turn} · ${fmtYear(m.year)}${m.mapSize ? ` · ${esc(m.mapSize)}` : ''}</span>
    <span class="muted save-date">${esc(when)}</span>`;
}

/** Save / Load screen. `fromTitle` hides saving (no game) and loads straight into play. */
export function showSaves(app: App, opts: { fromTitle?: boolean } = {}): void {
  const g = app.game;
  const canSave = !!g && !opts.fromTitle && !g.gameOver;
  const host = opts.fromTitle
    ? (app.root.querySelector('[data-testid="title-modal-host"]') as HTMLElement | null)
    : overlayEl(app);
  if (!host) return;
  if (!opts.fromTitle) app.screen = 'saves';
  host.hidden = false;
  const saves = new Map(listSaves().map((m) => [m.key, m]));
  const armed = app.saveArmed;
  const row = (key: string, kind: 'quick' | 'manual' | 'auto') => {
    const m = saves.get(key);
    const saveBtn =
      canSave && kind !== 'auto'
        ? `<button type="button" data-save-to="${key}" data-testid="save-to-${key}" class="${armed === `save:${key}` ? 'armed' : ''}">${m ? (armed === `save:${key}` ? 'Overwrite?' : 'Save here') : 'Save'}</button>`
        : '';
    const loadBtn = m ? `<button type="button" class="primary" data-load="${key}" data-testid="load-${key}">Load</button>` : '';
    const delBtn = m && kind !== 'quick' ? `<button type="button" class="danger" data-del="${key}" data-testid="del-${key}" aria-label="Delete ${esc(slotTitle(key))}">${armed === `del:${key}` ? 'Delete?' : glyph('disband')}</button>` : '';
    return `<li class="save-row${m ? '' : ' empty'}" data-testid="save-row-${key}">
      <div class="save-slot-name">${glyph(kind === 'auto' ? 'load' : 'save')} ${esc(slotTitle(key))}</div>
      <div class="save-meta">${metaLine(m)}</div>
      <div class="save-actions">${saveBtn}${loadBtn}${delBtn}</div>
    </li>`;
  };
  const used = [...saves.values()].reduce((a, m) => a + (m.size || 0), 0);
  const body = `
    ${opts.fromTitle ? '<div class="title-modal-backdrop" data-testid="title-saves-backdrop">' : ''}
    <div class="modal saves-modal${opts.fromTitle ? ' title-saves' : ''}" data-testid="saves-modal">
      ${app.modalTitlebar(opts.fromTitle ? 'Load Game' : 'Save / Load', `${saves.size} saved`)}
      <div class="modal-body saves-body">
        <div class="section-title">Manual saves</div>
        <ul class="save-list">
          ${row(QUICK_SLOT, 'quick')}
          ${MANUAL_SLOTS.map((k) => row(k, 'manual')).join('')}
        </ul>
        <div class="section-title">Autosaves <span class="muted">(every turn, newest 3 kept)</span></div>
        <ul class="save-list">
          ${AUTO_SLOTS.map((k) => row(k, 'auto')).join('')}
        </ul>
        <p class="muted save-note" data-testid="save-storage">Browser storage used by saves: ${(used / 1024).toFixed(0)} KB. Autosaves are removed first if storage fills up.</p>
      </div>
    </div>${opts.fromTitle ? '</div>' : ''}`;
  host.innerHTML = body;
  const close = () => {
    app.saveArmed = null;
    if (opts.fromTitle) {
      host.hidden = true;
      host.innerHTML = '';
    } else app.closeOverlayToMap();
  };
  const x = host.querySelector('[data-testid="btn-modal-close"]');
  x?.addEventListener('click', close);
  host.querySelectorAll('[data-save-to]').forEach((b) =>
    b.addEventListener('click', () => {
      const key = (b as HTMLElement).dataset.saveTo!;
      if (saves.has(key) && app.saveArmed !== `save:${key}`) {
        app.saveArmed = `save:${key}`;
        showSaves(app, opts);
        return;
      }
      app.saveArmed = null;
      const r = key === QUICK_SLOT ? (g!.save(), { ok: true, error: '' }) : g!.saveToSlot(key);
      sfxUiConfirm();
      app.showToast(r.ok ? `Saved to ${slotTitle(key)}` : r.error || 'Save failed');
      showSaves(app, opts);
    })
  );
  host.querySelectorAll('[data-load]').forEach((b) =>
    b.addEventListener('click', () => {
      const key = (b as HTMLElement).dataset.load!;
      app.saveArmed = null;
      // A game in progress asks first (its unsaved turns would be lost).
      if (opts.fromTitle) app.loadFromSlot(key);
      else app.requestLoad(key);
    })
  );
  host.querySelectorAll('[data-del]').forEach((b) =>
    b.addEventListener('click', () => {
      const key = (b as HTMLElement).dataset.del!;
      if (app.saveArmed !== `del:${key}`) {
        app.saveArmed = `del:${key}`;
        showSaves(app, opts);
        return;
      }
      app.saveArmed = null;
      deleteSlot(key);
      sfxUiClick();
      showSaves(app, opts);
    })
  );
}

// ---------------------------------------------------------------------------
// Advisors tabs: event log, city list, military
// ---------------------------------------------------------------------------

export type LogFilter = 'all' | 'city' | 'combat' | 'diplomacy' | 'tech' | 'other';

const LOG_FILTERS: { id: LogFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'city', label: 'Cities' },
  { id: 'combat', label: 'Combat' },
  { id: 'diplomacy', label: 'Diplomacy' },
  { id: 'tech', label: 'Science' },
  { id: 'other', label: 'Other' },
];

function logMatches(e: GameLogEntry, f: LogFilter): boolean {
  if (f === 'all') return true;
  if (f === 'other') return !['city', 'combat', 'diplomacy', 'tech'].includes(e.kind);
  return e.kind === f;
}

/** Where a log entry points (explicit coords, else a named city). */
export function logTarget(g: Game, e: GameLogEntry): { x: number; y: number; cityId?: number } | null {
  if (typeof e.x === 'number' && typeof e.y === 'number') return { x: e.x, y: e.y, cityId: e.cityId };
  if (typeof e.cityId === 'number') {
    const c = g.cities.find((x) => x.id === e.cityId);
    if (c) return { x: c.x, y: c.y, cityId: c.id };
  }
  return null;
}

export function renderLogTab(app: App): string {
  const g = app.game!;
  const f = app.logFilter;
  const entries = coerceArrayProp<GameLogEntry>(g, 'logEntries')
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => logMatches(e, f))
    .reverse();
  const counts = new Map<LogFilter, number>();
  for (const lf of LOG_FILTERS) counts.set(lf.id, coerceArrayProp<GameLogEntry>(g, 'logEntries').filter((e) => logMatches(e, lf.id)).length);
  const chips = LOG_FILTERS.map(
    (lf) =>
      `<button type="button" class="log-chip${f === lf.id ? ' active' : ''}" data-log-filter="${lf.id}" data-testid="log-filter-${lf.id}" aria-pressed="${f === lf.id}">${lf.label} <span class="log-chip-n">${counts.get(lf.id) ?? 0}</span></button>`
  ).join('');
  let lastTurn = -1;
  const rows = entries.length
    ? entries
        .map(({ e, i }) => {
          const t = logTarget(g, e);
          const head = e.turn !== lastTurn ? `<li class="log-turn-head">Turn ${e.turn}</li>` : '';
          lastTurn = e.turn;
          return `${head}<li><button type="button" class="log-row log-kind-${e.kind}" data-log-idx="${i}" ${t ? '' : 'data-no-jump'} data-testid="log-row">
            <span class="turn-report-dot" aria-hidden="true"></span><span class="log-text">${esc(e.text)}</span>${t ? `<span class="log-go" aria-hidden="true">${glyph('next')}</span>` : ''}
          </button></li>`;
        })
        .join('')
    : '<li class="muted">No entries.</li>';
  return `<div class="log-view" data-testid="log-view">
    <div class="log-chips" role="toolbar" aria-label="Filter log">${chips}</div>
    <ul class="log-list">${rows}</ul>
  </div>`;
}

export function bindLogTab(app: App, root: HTMLElement): void {
  const g = app.game!;
  root.querySelectorAll('[data-log-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      app.logFilter = (b as HTMLElement).dataset.logFilter as LogFilter;
      sfxUiClick();
      app.showAdvisors('log');
    })
  );
  root.querySelectorAll('[data-log-idx]').forEach((b) =>
    b.addEventListener('click', () => {
      const e = coerceArrayProp<GameLogEntry>(g, 'logEntries')[Number((b as HTMLElement).dataset.logIdx)];
      if (!e) return;
      const t = logTarget(g, e);
      if (!t) return;
      app.jumpTo(t.x, t.y, t.cityId);
    })
  );
}

export type CitySortKey = 'name' | 'size' | 'food' | 'shields' | 'trade' | 'prod' | 'turns' | 'grow' | 'mood';

interface CityRow {
  city: City;
  food: number;
  shields: number;
  trade: number;
  gold: number;
  science: number;
  prod: string;
  turns: number | null;
  grow: number | null;
  happy: number;
  unhappy: number;
  disorder: boolean;
}

export function cityRows(g: Game): CityRow[] {
  const pid = g.config.playerCivId;
  const civ = g.playerCiv;
  return g.cities
    .filter((c) => c.civId === pid)
    .map((city) => {
      const y = calcCityYield(city, g.map, civ, g.capitalDistance(city), g.cities);
      const disorder = isInDisorder(city);
      const shields = disorder ? 0 : Math.max(0, y.shields);
      const food = y.food + (city.celebrating ? 1 : 0);
      const turns = city.production ? (shields > 0 ? Math.max(1, Math.ceil(Math.max(0, g.prodCost(city.production) - city.shields) / shields)) : null) : null;
      const grow = food > 0 && canGrow(city) ? Math.max(1, Math.ceil(Math.max(0, foodNeeded(city) - city.food) / food)) : null;
      return {
        city,
        food,
        shields,
        trade: y.trade,
        gold: y.gold,
        science: y.science,
        prod: prodName(city.production),
        turns,
        grow,
        happy: city.happy,
        unhappy: city.unhappy,
        disorder,
      };
    });
}

export function renderCitiesTab(app: App): string {
  const g = app.game!;
  const rows = cityRows(g);
  const { key, dir } = app.citySort;
  const val = (r: CityRow): number | string => {
    switch (key) {
      case 'name': return r.city.name;
      case 'size': return r.city.size;
      case 'food': return r.food;
      case 'shields': return r.shields;
      case 'trade': return r.trade;
      case 'prod': return r.prod;
      case 'turns': return r.turns ?? 9999;
      case 'grow': return r.grow ?? 9999;
      case 'mood': return r.happy - r.unhappy;
    }
  };
  rows.sort((a, b) => {
    const va = val(a);
    const vb = val(b);
    const c = typeof va === 'string' ? va.localeCompare(String(vb)) : (va as number) - (vb as number);
    return (dir === 'asc' ? c : -c) || a.city.id - b.city.id;
  });
  const th = (k: CitySortKey, label: string, cls = '') =>
    `<th class="${cls}"><button type="button" class="sort-btn${key === k ? ` sorted ${dir}` : ''}" data-city-sort="${k}" data-testid="city-sort-${k}">${label}${key === k ? (dir === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>`;
  const totals = rows.reduce(
    (a, r) => ({ size: a.size + r.city.size, food: a.food + r.food, shields: a.shields + r.shields, trade: a.trade + r.trade }),
    { size: 0, food: 0, shields: 0, trade: 0 }
  );
  const icon = (k: string) => `<img class="pix-icon" src="./assets/city-ui/${k}.png" alt="" width="16" height="16" />`;
  const face = (k: string, n: number) =>
    n > 0 ? `<span class="mood-face mood-${k}" title="${n} ${k}"><img class="pix-icon" src="./assets/city-ui/${k}.png" alt="${k}" width="16" height="16" />${n}</span>` : '';
  const body = rows
    .map(
      (r) => `<tr class="city-row${r.disorder ? ' is-disorder' : ''}${r.city.celebrating ? ' is-celebrating' : ''}" data-city-open="${r.city.id}" data-testid="city-list-row" tabindex="0">
        <td class="c-name" data-label="City"><strong>${esc(r.city.name)}</strong>${r.city.buildings.includes('palace') ? ' <span class="cap-tag" title="Capital">★</span>' : ''}${r.disorder ? ' <span class="riot-tag" data-testid="city-flag-disorder">Riot</span>' : r.city.celebrating ? ' <span class="celeb-tag">Celebrating</span>' : ''}${
          r.food < 0
            ? ' <span class="city-flag flag-starving" data-testid="city-flag-starving" title="Eats more than it grows: the city will shrink">Starving</span>'
            : r.food === 0 && canGrow(r.city)
              ? ' <span class="city-flag flag-stagnant" data-testid="city-flag-stagnant" title="No food surplus: the city will not grow">Stagnant</span>'
              : ''
        }${!r.city.production ? ' <span class="city-flag flag-idle" data-testid="city-flag-idle">Idle</span>' : ''}</td>
        <td data-label="Size" class="num">${r.city.size}</td>
        <td data-label="Food" class="num ${r.food < 0 ? 'neg' : ''}">${icon('food')}${r.food > 0 ? '+' : ''}${r.food}</td>
        <td data-label="Shields" class="num">${icon('shield')}${r.shields}</td>
        <td data-label="Trade" class="num">${icon('trade')}${r.trade}</td>
        <td data-label="Building" class="c-prod">${esc(r.prod)}</td>
        <td data-label="Done in" class="num">${r.turns == null ? (r.city.production ? '∞' : '—') : `${r.turns}t`}</td>
        <td data-label="Grows in" class="num">${
          r.grow != null
            ? `${r.grow}t`
            : r.food < 0
              ? `<span class="neg" title="Food box empties in ${Math.max(1, Math.ceil((r.city.food + 1) / -r.food))} turns">shrinks ${Math.max(1, Math.ceil((r.city.food + 1) / -r.food))}t</span>`
              : canGrow(r.city) ? '—' : 'capped'
        }</td>
        <td data-label="Mood" class="num"><span class="c-mood">${face('happy', r.happy)}${face('content', r.city.content)}${face('unhappy', r.unhappy)}</span></td>
      </tr>`
    )
    .join('');
  const sortBar = `<div class="city-sort-bar" role="toolbar" aria-label="Sort cities">${(
    [
      ['size', 'Size'],
      ['food', 'Food'],
      ['shields', 'Shields'],
      ['trade', 'Trade'],
      ['turns', 'Done'],
      ['name', 'Name'],
    ] as [CitySortKey, string][]
  )
    .map(
      ([k, l]) =>
        `<button type="button" class="log-chip${key === k ? ' active' : ''}" data-city-sort="${k}">${l}${key === k ? (dir === 'asc' ? ' ▲' : ' ▼') : ''}</button>`
    )
    .join('')}</div>`;
  return `<div class="city-list-wrap" data-testid="city-list">
    ${sortBar}
    <p class="muted city-list-sum">${rows.length} cities · ${totals.size} citizens · ${icon('food')}${totals.food} ${icon('shield')}${totals.shields} ${icon('trade')}${totals.trade} per turn</p>
    <table class="city-table">
      <thead><tr>${th('name', 'City')}${th('size', 'Size', 'num')}${th('food', 'Food', 'num')}${th('shields', 'Shields', 'num')}${th('trade', 'Trade', 'num')}${th('prod', 'Building')}${th('turns', 'Done', 'num')}${th('grow', 'Grow', 'num')}${th('mood', 'Mood', 'num')}</tr></thead>
      <tbody>${body || '<tr><td colspan="9" class="muted">No cities yet.</td></tr>'}</tbody>
    </table>
  </div>`;
}

export function bindCitiesTab(app: App, root: HTMLElement): void {
  root.querySelectorAll('[data-city-sort]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = (b as HTMLElement).dataset.citySort as CitySortKey;
      const cur = app.citySort;
      app.citySort = { key: k, dir: cur.key === k ? (cur.dir === 'asc' ? 'desc' : 'asc') : k === 'name' || k === 'prod' ? 'asc' : 'desc' };
      sfxUiClick();
      app.showAdvisors('cities');
    })
  );
  root.querySelectorAll('[data-city-open]').forEach((row) => {
    const open = () => {
      const id = Number((row as HTMLElement).dataset.cityOpen);
      app.openCityById(id);
    };
    row.addEventListener('click', open);
    row.addEventListener('keydown', (ev) => {
      if ((ev as KeyboardEvent).key === 'Enter') open();
    });
  });
}

/** Per-city support: which of its units are free and what the rest cost. */
export function citySupportRows(g: Game, city: City): { unit: Unit; shield: number; food: number }[] {
  const civ = g.civs[city.civId];
  if (!civ) return [];
  const gov = civ.anarchyTurns > 0 ? getGovernment('autocracy') : getGovernment(civ.government);
  const free = freeUnitsPerCity(civ);
  const units = g.units
    .filter((u) => u.homeCityId === city.id && u.civId === city.civId)
    .sort((a, b) => a.id - b.id);
  return units.map((u, i) => ({
    unit: u,
    shield: i < free ? 0 : 1,
    food: g.getUnitType(u.typeId).settler ? gov.settlerFood : 0,
  }));
}

export function renderMilitaryTab(app: App): string {
  const g = app.game!;
  const pid = g.config.playerCivId;
  const units = g.units.filter((u) => u.civId === pid);
  const byType = new Map<string, Unit[]>();
  for (const u of units) {
    const l = byType.get(u.typeId) ?? [];
    l.push(u);
    byType.set(u.typeId, l);
  }
  const shieldCost = new Map<number, number>();
  for (const c of g.cities.filter((x) => x.civId === pid)) {
    for (const r of citySupportRows(g, c)) shieldCost.set(r.unit.id, r.shield);
  }
  const typeRows = [...byType.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([typeId, list]) => {
      const ut = UNIT_TYPES.find((t) => t.id === typeId)!;
      const inCity = list.filter((u) => g.cityAt(u.x, u.y)?.civId === pid).length;
      const aboard = list.filter((u) => u.embarkedOn !== null).length;
      const field = list.length - inCity - aboard;
      const upkeep = list.reduce((a, u) => a + (shieldCost.get(u.id) ?? 0), 0);
      const vets = list.filter((u) => u.veteran > 0).length;
      const hurt = list.filter((u) => u.hp < u.maxHp).length;
      return `<tr data-testid="mil-row-${typeId}">
        <td data-label="Unit"><span class="mil-sprite" style="${app.unitSpriteStyle(typeId, 28)}"></span><strong>${esc(ut.name)}</strong> <span class="muted">${ut.attack}/${ut.defense}/${ut.moves}</span></td>
        <td data-label="Count" class="num"><strong>${list.length}</strong></td>
        <td data-label="In cities" class="num">${inCity}</td>
        <td data-label="Field" class="num">${field}${aboard ? ` <span class="muted">+${aboard} aboard</span>` : ''}</td>
        <td data-label="Veteran" class="num">${vets || '—'}</td>
        <td data-label="Wounded" class="num">${hurt || '—'}</td>
        <td data-label="Upkeep" class="num">${upkeep ? `${upkeep}⛨` : 'free'}</td>
      </tr>`;
    })
    .join('');
  // Deployments: stacks outside cities
  const stacks = new Map<string, Unit[]>();
  for (const u of units) {
    if (u.embarkedOn !== null) continue;
    if (g.cityAt(u.x, u.y)?.civId === pid) continue;
    const k = `${u.x},${u.y}`;
    const l = stacks.get(k) ?? [];
    l.push(u);
    stacks.set(k, l);
  }
  const nearestCity = (x: number, y: number) =>
    g.cities
      .filter((c) => c.civId === pid)
      .sort((a, b) => Math.max(Math.abs(a.x - x), Math.abs(a.y - y)) - Math.max(Math.abs(b.x - x), Math.abs(b.y - y)))[0];
  const deploy = [...stacks.entries()]
    .slice(0, 24)
    .map(([k, list]) => {
      const [x, y] = k.split(',').map(Number) as [number, number];
      const near = nearestCity(x, y);
      const dist = near ? Math.max(Math.abs(near.x - x), Math.abs(near.y - y)) : 0;
      const names = list.map((u) => g.getUnitType(u.typeId).name);
      const summary = [...new Set(names)].map((n) => `${names.filter((m) => m === n).length}× ${n}`).join(', ');
      return `<li><button type="button" class="mil-deploy" data-jump-x="${x}" data-jump-y="${y}">
        <span>${esc(summary)}</span>
        <span class="muted">${near ? `${dist} from ${esc(near.name)}` : `(${x}, ${y})`}${g.isAggressivelyDeployed(list[0]!) ? ' · abroad' : ''}</span>
      </button></li>`;
    })
    .join('');
  const civ = g.playerCiv;
  const free = freeUnitsPerCity(civ);
  const cityUpkeep = g.cities
    .filter((c) => c.civId === pid)
    .map((c) => {
      const rows = citySupportRows(g, c);
      const sh = rows.reduce((a, r) => a + r.shield, 0);
      const fd = rows.reduce((a, r) => a + r.food, 0);
      return { c, n: rows.length, sh, fd };
    })
    .filter((r) => r.n > 0)
    .sort((a, b) => b.sh - a.sh || b.n - a.n);
  const totalSh = cityUpkeep.reduce((a, r) => a + r.sh, 0);
  const atWar = civ.atWar.filter((id) => g.civs[id]?.alive && !g.civs[id]?.isBarbarian).map((id) => CIVS[id]?.name ?? '?');
  return `<div class="mil-view" data-testid="military-view">
    <p class="mil-sum">${units.length} units · upkeep <strong>${totalSh}</strong> shields/turn · ${free} free per city under ${esc(getGovernment(civ.government).name)}${atWar.length ? ` · <span class="neg">At war: ${esc(atWar.join(', '))}</span>` : ''}</p>
    <table class="city-table mil-table">
      <thead><tr><th>Unit</th><th class="num">Count</th><th class="num">In cities</th><th class="num">Field</th><th class="num">Vet</th><th class="num">Hurt</th><th class="num">Upkeep</th></tr></thead>
      <tbody>${typeRows || '<tr><td colspan="7" class="muted">No units.</td></tr>'}</tbody>
    </table>
    <div class="mil-cols">
      <div>
        <div class="section-title">In the field</div>
        <ul class="mil-list">${deploy || '<li class="muted">All units are home.</li>'}</ul>
      </div>
      <div>
        <div class="section-title">Upkeep by city</div>
        <ul class="mil-list">${
          cityUpkeep
            .map(
              (r) => `<li><button type="button" class="mil-deploy" data-city-open="${r.c.id}"><span><strong>${esc(r.c.name)}</strong> supports ${r.n}</span><span class="muted">${r.sh ? `${r.sh}⛨` : 'free'}${r.fd ? ` · ${r.fd} food` : ''}</span></button></li>`
            )
            .join('') || '<li class="muted">No supported units.</li>'
        }</ul>
      </div>
    </div>
  </div>`;
}

export function bindMilitaryTab(app: App, root: HTMLElement): void {
  root.querySelectorAll('[data-jump-x]').forEach((b) =>
    b.addEventListener('click', () => {
      const el = b as HTMLElement;
      app.jumpTo(Number(el.dataset.jumpX), Number(el.dataset.jumpY));
    })
  );
  root.querySelectorAll('.mil-view [data-city-open]').forEach((b) =>
    b.addEventListener('click', () => app.openCityById(Number((b as HTMLElement).dataset.cityOpen)))
  );
}

// ---------------------------------------------------------------------------
// Government comparison (real effects from the data)
// ---------------------------------------------------------------------------

export function govEffectRows(gov: GovernmentDef, civ: Game['civs'][number]): { label: string; value: string; tone?: 'good' | 'bad' }[] {
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const corr =
    gov.corruptionPerTile > 0
      ? `${pct(gov.corruptionBase)} + ${pct(gov.corruptionPerTile)}/tile (max ${pct(gov.corruptionCap)})`
      : `flat ${pct(gov.corruptionBase)}`;
  const fakeCiv = { ...civ, government: gov.id, anarchyTurns: 0 };
  return [
    { label: 'Corruption', value: corr, tone: gov.corruptionCap <= 0.15 ? 'good' : gov.corruptionCap >= 0.6 ? 'bad' : undefined },
    { label: 'Tile yields', value: gov.tilePenalty ? '−1 on yields above 2' : gov.tradeBonus ? '+1 trade on trade tiles' : 'normal', tone: gov.tilePenalty ? 'bad' : gov.tradeBonus ? 'good' : undefined },
    { label: 'Science', value: gov.science === 1 ? 'normal' : `×${gov.science}`, tone: gov.science < 1 ? 'bad' : undefined },
    { label: 'Free units / city', value: String(freeUnitsPerCity(fakeCiv)), tone: gov.unitSupportPerCity === 0 ? 'bad' : gov.unitSupportPerCity >= 6 ? 'good' : undefined },
    { label: 'Settler food', value: `${gov.settlerFood} / turn`, tone: gov.settlerFood > 1 ? 'bad' : undefined },
    { label: 'Martial law', value: gov.martialLawMax ? `${gov.martialLawMax} units × ${gov.martialLawEach} unhappy` : 'none', tone: gov.martialLawMax ? 'good' : undefined },
    { label: 'Units abroad', value: gov.unhappyPerAggressor ? `${gov.unhappyPerAggressor} unhappy each${gov.firstAggressorFree ? ' (first free)' : ''}` : 'no unrest', tone: gov.unhappyPerAggressor ? 'bad' : undefined },
    { label: 'Ruler', value: gov.rulerTitle },
    { label: 'Empire size', value: gov.empireBase >= 99 ? 'no penalty' : `−1 content per ${gov.empireStep} cities over ${gov.empireBase}` },
    { label: 'Celebration', value: gov.raptureGrow ? 'city grows +1 / turn' : gov.celebrationTrade ? '+1 trade on trade tiles' : gov.celebrationLiftsPenalty ? 'lifts tile penalty' : 'none', tone: gov.raptureGrow || gov.celebrationTrade ? 'good' : undefined },
    { label: 'Max rate', value: `${MAX_RATE[gov.id] * 10}%` },
    ...(gov.noUnhappy ? [{ label: 'Special', value: 'no unhappy citizens; tithes', tone: 'good' as const }] : []),
    ...(gov.collapsesOnDisorder ? [{ label: 'Risk', value: `${gov.collapseTurns ?? 2} turns of disorder → anarchy`, tone: 'bad' as const }] : []),
  ];
}

export { GOVERNMENTS };
