/**
 * Newer management screens, kept out of app.ts: spaceship, save slots, event log,
 * city list and military summary (Advisors tabs), government comparison helpers.
 * Each takes the App and renders into the shared overlay.
 */
import { formatYear } from '../game/year';
import { cheb } from '../game/geo';
import type { App } from './app';
import type { Game } from '../game/game';
import type { City, GameLogEntry, GovernmentDef, Unit } from '../game/types';
import { CIVS, UNIT_TYPES, BUILDINGS } from '../game/types';
import { glyph } from './glyphs';
import { citizenSrc, type CitizenKind } from './eraArt';
import { playExit } from './motion';
import { SPACE_CAPS, SPACE_PART_IDS, MODULE_LABEL, MODULE_KINDS, MODULE_KIND_CAP, nextModuleKind, type SpacePartSlot } from '../game/space';
import type { SpaceModuleKind } from '../game/types';
import { calcCityYield, foodNeeded, isInDisorder, canGrow, coerceArrayProp, starveTurnsLeft } from '../game/economy';
import { freeUnitsPerCity, getGovernment, GOVERNMENTS, MAX_RATE, rulerTitle } from '../game/government';
import { listSaves, deleteSlot, readThumb, saveCost, storageUsage, MANUAL_SLOTS, AUTO_SLOTS, QUICK_SLOT, STORAGE_FULL_MSG, type SaveMeta } from '../game/save';

/**
 * STORAGE-FULL-TOAST-COVERS-HEADER-390: inside Save / Load the full error is said in place
 * (save-error); the toast keeps to its first sentence so it never covers the window's title.
 */
function saveToastText(err: string): string {
  return err.startsWith(STORAGE_FULL_MSG) ? STORAGE_FULL_MSG : err;
}
import { sfxUiClick, sfxUiConfirm, sfxUiOpenModal } from '../game/sound';
import { confirmDialog } from './confirm';
import { saveNamed, namedSaveFor, defaultSaveName, exportSave, pickImportFile, evictedNote } from './saves2';
import { emptyState, emptyRow } from './emptyState';
import { playLaunch } from './launchUi';
import { plural, nounFor } from '../game/plural';

export function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Year label: see formatYear (game/year.ts). */
export const fmtYear = formatYear;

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
    if (!sp || sp.lost || sp.arrived || sp.launchedTurn == null || sp.arrivalTurn == null) continue;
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
 * Ship viewport (SPC-05, DIRECTION §10 Spaceship): an abyss window with an isometric ship
 * assembled from the part sprites (ss_structure / ss_component / ss_module). The truss
 * spine runs along one iso axis, drive pairs (thrust, fuel) sit at the stern and modules
 * branch off both sides. Parts the frame does not reach yet are dashed red and faded.
 */
export function shipViewportHtml(layout: SpacePartSlot[], structure: number, launched: boolean, iconStyle: (id: string) => string): string {
  const kindColor: Record<string, string> = { thrust: '#e08a3a', fuel: '#4a8ad8', habitation: '#58b060', life: '#3aa8a0', solar: '#e0c040' };
  const kindName = (k: string) => (k === 'thrust' ? 'Thrust' : k === 'fuel' ? 'Fuel' : MODULE_LABEL[k as SpaceModuleKind]);
  const iso = (gx: number, gy: number) => ({ x: (gx - gy) * 22, y: (gx + gy) * 11 });
  const items: { x: number; y: number; html: string; z: number }[] = [];
  const need = Math.max(structure, ...layout.map((p) => p.needs), 0);
  for (let i = 0; i < need; i++) {
    const p = iso(i, 0);
    const loose = i >= structure;
    items.push({ ...p, z: i, html: `<span class="ss-viewport__part${loose ? ' is-loose' : ''}" style="left:${p.x}px;top:${p.y}px;${iconStyle('ss_structure')}${loose ? ';opacity:0.18' : ''}" title="${loose ? 'Space Truss still needed' : 'Space Truss'}"></span>` });
  }
  let drive = 0;
  let mod = 0;
  layout.forEach((p) => {
    const isDrive = p.kind === 'thrust' || p.kind === 'fuel';
    let gx: number;
    let gy: number;
    if (isDrive) {
      gx = -1 - Math.floor(drive / 2);
      gy = drive % 2 === 0 ? -1 : 1;
      drive++;
    } else {
      gx = 1 + Math.floor(mod / 2) * 2;
      gy = mod % 2 === 0 ? -2 : 2;
      mod++;
    }
    const q = iso(gx, gy);
    const title = `${kindName(p.kind)}${p.connected ? '' : ' — not connected: build more Space Trusses'}`;
    const plume = isDrive && p.kind === 'thrust' && launched && p.connected ? `<span class="ss-viewport__plume" style="left:${q.x - 14}px;top:${q.y + 4}px"></span>` : '';
    items.push({
      ...q,
      z: gx + gy + 50,
      html: `${plume}<span class="ss-viewport__part${p.connected ? '' : ' is-loose'}" style="left:${q.x}px;top:${q.y}px;${iconStyle(isDrive ? 'ss_component' : 'ss_module')}" title="${title}" aria-label="${title}"><i class="ss-kind" style="background:${kindColor[p.kind]}"></i></span>`,
    });
  });
  if (!items.length) {
    return `<div class="ss-viewport s-abyss" data-testid="ss-diagram"><div class="ss-viewport__empty">No parts built yet — Space Trusses come first.</div></div>`;
  }
  const xs = items.map((i) => i.x);
  const ys = items.map((i) => i.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  // Fit big ships into the window (integer-friendly steps keep the pixel art crisp).
  const spanX = Math.max(...xs) - Math.min(...xs) + 40;
  const spanY = Math.max(...ys) - Math.min(...ys) + 40;
  const fit = Math.min(1, 600 / spanX, 210 / spanY);
  const scale = fit >= 1 ? 1 : fit >= 0.75 ? 0.75 : 0.5;
  const body = items
    .sort((a, b) => a.z - b.z)
    .map((i) => i.html.replace(/left:(-?[\d.]+)px;top:(-?[\d.]+)px/g, (_m, lx, ty) => `left:${Number(lx) - cx}px;top:${Number(ty) - cy}px`))
    .join('');
  const legend = ['thrust', 'fuel', 'habitation', 'life', 'solar'].map((k) => `<span><i style="background:${kindColor[k]}"></i>${kindName(k)}</span>`).join('');
  return `<div class="ss-viewport s-abyss" data-testid="ss-diagram" role="img" aria-label="Spaceship layout"><div class="ss-viewport__stage" style="transform:scale(${scale})">${body}</div><div class="ss-viewport__legend">${legend}</div></div>`;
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
    : st.arrived
      ? '<span class="ss-good" data-testid="ss-arrived">Our colony ship has arrived.</span>'
      : st.launched
      ? `<span class="ss-good">In flight — arrives in <strong data-testid="ss-eta">${st.turnsToArrival ?? '?'}</strong> turn${st.turnsToArrival === 1 ? '' : 's'} (turn ${st.arrivalTurn}).</span>`
      : !st.raceOpen
        ? 'The race opens once the <strong>Epoch Spire</strong> stands somewhere in the world.'
        : st.canLaunch
          ? '<span class="ss-good">Ready for launch.</span>'
          : esc(st.reason);
  // SPIRE-OWNER (b213): say who raised the Epoch Spire (it lets every civ see every city).
  const spireCity = g.cities.find((c) => c.buildings.includes('apollo'));
  const spireLine = spireCity
    ? `<p class="ss-spire muted" data-testid="ss-spire-owner">The Epoch Spire stands in <strong>${esc(spireCity.name)}</strong> (${spireCity.civId === pid ? 'ours' : esc(CIVS[spireCity.civId]?.name ?? 'a rival')}).</p>`
    : '';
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
        : r.arrived
          ? '<span class="ss-done">arrived</span>'
          : r.launched
          ? `<span class="ss-warn">in flight · <strong>${r.turnsToArrival}</strong> ${nounFor(r.turnsToArrival ?? 0, 'turn')} · ${Math.round(r.success * 100)}%</span>`
          : `building · ${r.structure}/${r.component}/${r.module}`;
      return `<li class="ss-rival" data-testid="ss-rival-${c.id}"><span class="civ-swatch" style="background:${met ? def.color : '#777'}"></span>
        <strong>${met ? esc(def.name) : 'Unknown civilization'}</strong> <span class="ss-rival-state">${state}</span></li>`;
    })
    .join('');
  // SPACE-HEADER-STALE (b215): once a rival's ship has landed the race is not "open".
  const rivalArrivedCiv = g.civs.find((c) => c.id !== civ.id && !c.isBarbarian && g.spaceshipStatus(c.id).arrived);
  const rivalArrived = rivalArrivedCiv ? (CIVS[rivalArrivedCiv.id]?.adjective ?? 'Rival') : '';
  const rivalArrivedTurn = (rivalArrivedCiv?.space as { arrivalTurn?: number | null } | undefined)?.arrivalTurn ?? null;
  const armed = app.launchArmed;
  const nextKind = civ.space ? nextModuleKind(civ.space) : 'habitation';
  overlay.innerHTML = `
    <div class="modal space-modal ds" data-testid="space-modal">
      ${app.modalTitlebar('Space Race', st.arrived ? 'Arrived' : st.launched ? 'In flight' : rivalArrived ? `Race over: ${rivalArrived} arrived${rivalArrivedTurn ? ` T${rivalArrivedTurn}` : ''}` : st.raceOpen ? 'Race open' : 'Closed')}
      <div class="modal-body space-body">
        <p class="ss-status" data-testid="ss-status">${statusLine}</p>${spireLine}
        ${shipViewportHtml(st.layout, st.structure, st.launched, (id) => app.buildingIconStyle(id, 32))}
        <div class="ss-odds" data-testid="ss-odds">
          <span class="t-eyebrow">Odds of arrival</span>
          <div class="bar bar--thick" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Chance the colonists survive"><i style="width:${pct}%"></i></div>
          <span class="num">${pct}%</span>
        </div>
        <div class="btn-row ss-launch-row">
          ${!st.canLaunch && !st.launched ? `<span class="t-caption ss-launch-why">${esc(st.reason)}</span>` : ''}
          <span class="spacer" style="flex:1"></span>
          <button type="button" class="btn btn--primary btn--lg ss-launch${armed ? ' armed' : ''}${st.canLaunch ? ' ready' : ''}" data-testid="btn-launch" ${st.canLaunch ? '' : 'disabled'} title="${esc(st.canLaunch ? 'Launch from the capital' : st.reason)}">
            ${glyph('space')} ${st.launched ? 'Launched' : armed ? `Confirm launch (${pct}%)` : st.canLaunch ? 'Launch' : 'Launch'}
          </button>
        </div>
        <div class="ss-stats">
          <div class="ss-stat"><span class="lbl">Success</span><strong data-testid="ss-success">${pct}%</strong></div>
          <div class="ss-stat"><span class="lbl">Flight time</span><strong data-testid="ss-flight">${st.flightTurns ? `${st.flightTurns} turn${st.flightTurns === 1 ? '' : 's'}` : '—'}</strong></div>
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
          <select name="ss-next-module" data-testid="ss-next-module">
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
            <ul class="ss-rivals" data-testid="ss-rivals">${rivals || emptyState({ tag: 'li', compact: true, icon: 'space', line: 'No rival ship parts reported.', sub: 'Embassies would tell you if anyone began building.' })}</ul>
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
    if (msg === 'Launched.') playLaunch(app, pid, () => {});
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

function slotTitle(key: string, meta?: SaveMeta): string {
  if (meta?.name) return meta.name;
  if (key === QUICK_SLOT) return 'Quick save';
  const m = MANUAL_SLOTS.indexOf(key as (typeof MANUAL_SLOTS)[number]);
  if (m >= 0) return `Slot ${m + 1}`;
  const a = AUTO_SLOTS.indexOf(key as (typeof AUTO_SLOTS)[number]);
  return `Autosave ${a + 1}`;
}

/** "just now", "2 min ago", "3 h ago", "yesterday", "4 days ago", then a date. */
export function relativeTime(ms: number, now = Date.now()): string {
  if (!ms) return 'Some time ago';
  const min = Math.max(0, Math.round((now - ms) / 60000));
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d > 300 ? 'numeric' : undefined });
}

/** Civ crest: a shield in the civ colour with an engraved crown. */
function crest(civId: number, cls = ''): string {
  const c = CIVS[civId]?.color ?? '#8a7a5a';
  return `<span class="sv-crest${cls ? ` ${cls}` : ''}" style="--crest:${c}" aria-hidden="true">${glyph('crown')}</span>`;
}

/**
 * THUMBS-BLACK-ON-REOPEN: every Save/Load (re)build used to emit a fresh
 * `<img src="data:…" loading="lazy" decoding="async">` per card, so each open re-ran
 * lazy-load, the data-URL fetch and an async decode for every visible thumbnail, painting
 * the frame's abyss-black background until each finished (1–2 s in a busy game). Now the
 * decoded <img> element of each save is kept per key and moved into the new card, so a
 * reopen shows the picture in the first frame; it is replaced only when the stored
 * thumbnail changes. A picture still decoding sits on parchment, not black.
 */
const thumbImgs = new Map<string, { raw: string; img: HTMLImageElement }>();
const THUMB_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

function thumbImage(key: string, raw: string): HTMLImageElement {
  const hit = thumbImgs.get(key);
  if (hit && hit.raw === raw) return hit.img;
  const img = new Image(120, 80);
  img.alt = '';
  img.decoding = 'async';
  img.src = raw;
  thumbImgs.set(key, { raw, img });
  img.decode().catch(() => undefined);
  return img;
}

/** Put each card's (cached, decoded) picture into its frame. */
function mountThumbs(root: ParentNode, raws: Map<string, string>): void {
  root.querySelectorAll<HTMLElement>('.sv-thumb[data-thumb-key]').forEach((frame) => {
    const key = frame.dataset.thumbKey!;
    const raw = raws.get(key);
    if (!raw) return;
    setFrameImage(frame, thumbImage(key, raw));
  });
}

function setFrameImage(frame: HTMLElement, img: HTMLImageElement): void {
  const ready = img.complete && img.naturalWidth > 0;
  frame.classList.toggle('is-loading', !ready);
  if (!ready) img.addEventListener('load', () => frame.classList.remove('is-loading'), { once: true });
  if (frame.firstElementChild !== img) frame.replaceChildren(img);
}

/**
 * Decode every save's thumbnail ahead of the first Save/Load open, a few per idle slice
 * (the app calls this once the game or title is up).
 */
export function prewarmSaveThumbs(): void {
  const metas = listSaves();
  let i = 0;
  const step = (d?: { timeRemaining(): number }) => {
    const t0 = performance.now();
    while (i < metas.length && performance.now() - t0 < 6 && (!d || d.timeRemaining() > 1)) {
      const m = metas[i++]!;
      const raw = readThumb(m.key, m);
      if (raw && THUMB_RE.test(raw)) thumbImage(m.key, raw);
    }
    if (i < metas.length) idleSlice(step);
  };
  idleSlice(step);
}

function idleSlice(cb: (d?: { timeRemaining(): number }) => void): void {
  const ric = (globalThis as { requestIdleCallback?: (cb: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (typeof ric === 'function') ric.call(globalThis, cb, { timeout: 1000 });
  else setTimeout(() => cb(), 16);
}

/**
 * THUMB-DONE-RERENDER-LONGTASK: after the background thumbnail re-encode, an open Save/Load
 * screen updates in place (the storage meter, each card's size and the pictures that
 * changed, a batch per idle slice) instead of rebuilding all ~340 cards in one task.
 */
export function refreshSavesInPlace(app: App): void {
  const modal = app.root.querySelector('[data-testid="saves-modal"]') as HTMLElement | null;
  if (!modal) return;
  const meter = modal.querySelector('[data-testid="save-storage"]');
  if (meter) {
    const tpl = document.createElement('template');
    tpl.innerHTML = storageHtml(app).trim();
    // b183 SAVE-STORAGE-RACE: refresh the meter in place (same node, new attributes and
    // children). Swapping the node made a just-opened Save/Load lose its storage bar
    // mid-read, since a re-encode can finish right as the screen opens.
    const fresh = tpl.content.firstElementChild;
    if (fresh) {
      for (const a of [...meter.attributes]) if (!fresh.hasAttribute(a.name)) meter.removeAttribute(a.name);
      for (const a of [...fresh.attributes]) meter.setAttribute(a.name, a.value);
      meter.replaceChildren(...fresh.childNodes);
    }
  }
  const metas = new Map(listSaves().map((m) => [m.key, m]));
  const frames = [...modal.querySelectorAll<HTMLElement>('.sv-thumb[data-thumb-key]')];
  let i = 0;
  const step = (d?: { timeRemaining(): number }) => {
    const t0 = performance.now();
    while (i < frames.length && performance.now() - t0 < 6 && (!d || d.timeRemaining() > 1)) {
      const frame = frames[i++]!;
      if (!frame.isConnected) continue;
      const key = frame.dataset.thumbKey!;
      const m = metas.get(key);
      if (!m) continue;
      const raw = readThumb(key, m);
      // THUMB-PREDECODE-STALE: compare with the picture the card actually shows. The idle
      // prewarm runs alongside and may already have cached the new picture under this key,
      // so the cache alone said "unchanged" and ~200 of 342 cards kept the old one.
      const shown = frame.firstElementChild instanceof HTMLImageElement ? frame.firstElementChild.getAttribute('src') : null;
      if (raw && THUMB_RE.test(raw) && shown !== raw) {
        const img = thumbImage(key, raw);
        // Swap once decoded, so the old picture stays until the new one can paint.
        img.decode().then(
          () => frame.isConnected && setFrameImage(frame, img),
          () => undefined
        );
      }
      const bytes = modal.querySelector(`[data-testid="save-bytes-${key}"]`);
      if (bytes) bytes.textContent = fmtStore(saveCost(key, m));
    }
    if (i < frames.length) idleSlice(step);
  };
  idleSlice(step);
}

/** Card art: the save's minimap thumbnail (mounted by mountThumbs), or an abyss plate with the crest (older saves). */
function thumbHtml(m: SaveMeta, raws: Map<string, string>): string {
  const thumb = readThumb(m.key, m);
  if (thumb && THUMB_RE.test(thumb)) {
    raws.set(m.key, thumb);
    return `<span class="sv-thumb" data-thumb-key="${esc(m.key)}"></span>`;
  }
  return `<span class="sv-thumb sv-thumb--none">${crest(m.civId, 'sv-crest--lg')}</span>`;
}

const saveFormBound = new WeakSet<HTMLFormElement>();
const saveFormOpts = new WeakMap<HTMLFormElement, { fromTitle?: boolean; focusName?: boolean }>();

/**
 * SAVE-NAME-GARBLED-TYPING: live draft for the open Save/Load name field.
 * The input is uncontrolled — we never re-apply a React-style value from app state on
 * each keystroke. This string is the only seed used when the dialog rebuilds (armed
 * overwrite / delete / list refresh), so a mid-burst full rebuild cannot reset the field
 * to defaultSaveName and scramble the caret. Cleared when Save/Load closes.
 */
let saveNameLive: string | null = null;
/** SAVENAME-DROPS-LEADING-CHARS: the player has typed in the name field since Save/Load opened. */
let saveNameEdited = false;
/** SAVE-NAME-RESETS: the name of the last named save this session — the next seed (Civ II). */
const lastSaveNames = new Map<string, string>();
/**
 * SAVE-NAME-STALE-PREFILL (b182): the last name is per game. Another game's last name
 * ('b180-157-end' over a fresh game) is never offered; that game gets a fresh default.
 */
function saveGameKey(app: App): string {
  const g = app.game;
  return g ? `${g.config.seed}|${g.config.playerCivId}|${g.config.mapSize}|${g.config.scenario ?? ''}` : '';
}
function lastSaveNameFor(app: App): string | null {
  return lastSaveNames.get(saveGameKey(app)) ?? null;
}
/**
 * SAVE-NAME-PREFILL-OVERWRITE-RISK (b224): reopening Save offers a NEW name, the last one
 * auto-incremented ('b183-39x-t672' → 'b183-39x-t672-2', 'run-2' → 'run-3') until no save
 * has it, so one click never overwrites; replacing a save stays an explicit Overwrite.
 */
export function bumpSaveName(name: string, taken: (n: string) => boolean): string {
  const m = /^(.*?)-(\d+)$/.exec(name);
  let stem = name;
  let n = 2;
  // A trailing '-N' counts up; a '-tNNN' turn tag or other text gets a fresh '-2'.
  if (m && m[2]!.length <= 3) {
    stem = m[1]!;
    n = Number(m[2]) + 1;
  }
  for (let i = 0; i < 999; i++, n++) {
    const cand = `${stem}-${n}`.slice(0, 48);
    if (!taken(cand)) return cand;
  }
  return `${stem}-${Date.now() % 100000}`.slice(0, 48);
}
export function suggestedSaveName(app: App): string {
  // SAVE-DEFAULT-NAME-TAKEN (b225): with no last name the '<Civ> <year>' default goes through
  // the same bump-until-free step, so it never prefills an existing save's name.
  const taken = (n: string) => !!namedSaveFor(app, n);
  const last = lastSaveNameFor(app);
  if (!last) {
    const def = defaultSaveName(app);
    return taken(def) ? bumpSaveName(def, taken) : def;
  }
  return bumpSaveName(last, taken);
}
/** SAVE-STORAGE-FULL: the last failed save's message, shown under the name field. */
let saveErrorLive: string | null = null;
/** SAVE-NO-TOAST-2 (b230): the last save's confirmation stays in the dialog (a toast alone was missed). */
let saveDoneLive: string | null = null;
/** LOAD-FAIL-SILENT: why the last Load did not open the save, shown at the top of the list. */
let loadErrorLive: string | null = null;
/** LOAD-ERROR-OFFSCREEN: the save the last Load failed on (its row carries the message). */
let loadErrorKey: string | null = null;
export function setSaveLoadError(msg: string | null, key: string | null = null): void {
  loadErrorLive = msg;
  loadErrorKey = msg ? key : null;
}
/** Named-save order in Save/Load (kept for the session). */
type NamedSort = 'newest' | 'oldest' | 'largest';
let namedSort: NamedSort = 'newest';

/** Clear the live save-name draft (Save/Load closed or a named save committed). */
export function clearSaveNameDraft(): void {
  saveNameLive = null;
  saveNameEdited = false;
  saveErrorLive = null;
  saveDoneLive = null;
}

/** "26 KB" / "1.2 MB" for storage cost units (≈ chars; see save.ts strCost). */
function fmtStore(units: number): string {
  if (units >= 1024 * 1024) return `${(units / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(units / 1024))} KB`;
}

function namedSortHtml(): string {
  const opts: [NamedSort, string][] = [
    ['newest', 'Newest'],
    ['oldest', 'Oldest'],
    ['largest', 'Largest'],
  ];
  return opts.map(([v, l]) => `<option value="${v}"${namedSort === v ? ' selected' : ''}>${l}</option>`).join('');
}

/** Compact storage meter for Save/Load: "Storage 2.4 / 5 MB", a bar, and what to do when full. */
function storageHtml(app: App): string {
  const { used, quota } = storageUsage();
  // AUTOSAVE-OFF-AT-4.4MB: the browser refused the autosave, so the store is full whatever
  // the nominal 5 MB says (its real limit is lower). The bar and its hint say full too.
  const blocked = !!app.autosaveBlocked;
  const pct = blocked ? 100 : Math.min(100, (used / quota) * 100);
  const level = blocked || pct >= 97 ? 'full' : pct >= 85 ? 'warn' : 'ok';
  const mb = (n: number) => {
    const v = n / (1024 * 1024);
    return v > 0 && v < 0.1 ? v.toFixed(2) : v.toFixed(1).replace(/\.0$/, '');
  };
  const hint = app.autosaveBlocked
    ? 'Autosave is off until there is room: delete saves you no longer need (sort by Largest or Oldest).'
    : level === 'full' || /full/i.test(saveErrorLive ?? '')
      ? // METER-HINT-NEARLY-FULL-WHEN-FULL: at the top of the meter (or once a save failed for
        // room) it is full, not "nearly" full.
        'Full: new saves fail until you delete saves you no longer need (sort by Largest or Oldest).'
      : level !== 'ok'
        ? 'Nearly full: delete saves you no longer need (sort by Largest or Oldest).'
        : '';
  return `<div class="sv-storage is-${level}" data-testid="save-storage" data-used="${used}" data-quota="${quota}">
    <span class="sv-storage-label">Storage</span>
    <span class="sv-meter" role="meter" aria-label="Browser storage used" aria-valuemin="0" aria-valuemax="${quota}" aria-valuenow="${used}" aria-valuetext="${mb(used)} of ${mb(quota)} MB"><span style="width:${pct.toFixed(1)}%"></span></span>
    <span class="sv-storage-num num" data-testid="save-storage-text">${blocked ? `${mb(used)} MB · full` : `${mb(used)} / ${mb(quota)} MB`}</span>
    ${hint ? `<span class="sv-storage-hint" data-testid="save-storage-hint">${esc(hint)}</span>` : ''}
  </div>`;
}

/**
 * SAVE-NAME-FAST-TYPING: rebuild the open Save/Load screen around its existing name form.
 * Everything else (title bar, lists, notes) is replaced with the fresh markup; the form node
 * stays in the document untouched, so a focused field keeps its focus, value and caret.
 * Returns false (caller does a full rebuild) when the markup does not line up.
 */
function keepSaveForm(host: HTMLElement, prevForm: HTMLFormElement, body: string): boolean {
  const prevModal = prevForm.closest('[data-testid="saves-modal"]') as HTMLElement | null;
  const prevBody = prevForm.parentElement;
  if (!prevModal || prevModal.parentElement !== host || !prevBody || prevBody.parentElement !== prevModal) return false;
  const tpl = document.createElement('template');
  tpl.innerHTML = body;
  const nextModal = tpl.content.querySelector('[data-testid="saves-modal"]') as HTMLElement | null;
  const nextForm = nextModal?.querySelector('[data-testid="save-named-form"]') as HTMLElement | null;
  const nextBody = nextForm?.parentElement;
  if (!nextModal || !nextForm || !nextBody || nextBody.parentElement !== nextModal) return false;
  if (nextModal.parentNode !== tpl.content) return false;
  // Outside the modal (whitespace only for the in-game screen).
  for (const n of [...host.childNodes]) if (n !== prevModal) n.remove();
  prevModal.className = nextModal.className;
  // Modal chrome around the body (title bar).
  for (const n of [...prevModal.childNodes]) if (n !== prevBody) n.remove();
  const nextModalKids = [...nextModal.childNodes];
  const bi = nextModalKids.indexOf(nextBody);
  prevBody.before(...nextModalKids.slice(0, bi));
  prevBody.after(...nextModalKids.slice(bi + 1));
  prevBody.className = nextBody.className;
  // Body content around the form (lists, file row).
  for (const n of [...prevBody.childNodes]) if (n !== prevForm) n.remove();
  const nextBodyKids = [...nextBody.childNodes];
  const fi = nextBodyKids.indexOf(nextForm);
  prevForm.before(...nextBodyKids.slice(0, fi));
  prevForm.after(...nextBodyKids.slice(fi + 1));
  return true;
}

/** Wire the named-save form once (a kept form survives rebuilds with these listeners). */
function bindSaveForm(app: App, host: HTMLElement, form: HTMLFormElement, nameInput: HTMLInputElement, saveBtn: HTMLButtonElement): void {
  const opts = () => saveFormOpts.get(form) ?? {};
  const close = () => {
    app.saveArmed = null;
    clearSaveNameDraft();
    loadErrorLive = null;
    loadErrorKey = null;
    if (opts().fromTitle) {
      playExit(host);
      host.hidden = true;
      host.innerHTML = '';
    } else app.closeOverlayToMap();
  };
  const refocusField = () => {
    if (!nameInput.isConnected) return;
    nameInput.focus({ preventScroll: true });
    const n = nameInput.value.length;
    try {
      nameInput.setSelectionRange(n, n);
    } catch {
      /* ignore */
    }
  };
  // SAVE-NAME-FIRST-KEY-COMMITS: only an explicit Save click or Enter commits. Never the
  // first letter, and never a mid-name form submit / rebuild that truncates "fgb114-end"
  // to a toast Saved "fgb". The rebuild after a save keeps the field node: if the player is
  // still in it, their text, caret and focus stay; otherwise it shows the next default.
  let confirming = false;
  const commitNamed = () => {
    const typed = nameInput.value;
    // SAVE-OVERWRITE-UNCONFIRMED (b201): a name that matches an existing named save never
    // replaces it silently; the player confirms the overwrite (Cancel keeps both the old
    // save and the typed name in the field).
    const clash = namedSaveFor(app, typed);
    if (clash) {
      if (confirming) return;
      confirming = true;
      void confirmDialog(app, {
        title: `Overwrite “${clash}”?`,
        body: `A save named “${clash}” already exists. Replace it with the current game?`,
        confirmLabel: 'Overwrite',
        danger: true,
        testId: 'save-overwrite-confirm',
      }).then((yes) => {
        confirming = false;
        if (yes) writeNamed(typed);
        else {
          app.showToast(`Not saved — “${clash}” kept`, 3500);
          refocusField();
        }
      });
      return;
    }
    writeNamed(typed);
  };
  const writeNamed = (typed: string) => {
    const r = saveNamed(app, typed);
    // SAVE-TOAST-MISSED (b176-8): 1.8 s was gone before a slow glance; a save confirms for 3.5 s.
    app.showToast(r.ok ? `Saved “${typed.trim() || defaultSaveName(app)}”${evictedNote(r.evicted)}` : saveToastText(r.error || 'Save failed'), r.ok ? (r.evicted?.length ? 5000 : 3500) : 4000, { danger: !r.ok, hold: r.ok });
    app.saveArmed = null;
    if (!r.ok) {
      // SAVE-STORAGE-FULL (a): a failed save keeps the typed name (and says why, in place).
      saveErrorLive = r.error || 'Save failed';
      saveNameLive = typed;
      showSaves(app, { ...opts(), focusName: false });
      if (nameInput.isConnected && nameInput.value !== typed) nameInput.value = typed;
      return;
    }
    saveErrorLive = null;
    saveDoneLive = `Saved “${typed.trim() || defaultSaveName(app)}” (turn ${app.game?.turn ?? ''})`;
    // After a save the next default name is the seed; clear the live draft so a rebuild
    // does not keep the just-saved string as the only seed when the field is not focused.
    // SAVE-NAME-RESETS: the field keeps the name just used (the next save offers it again).
    if (typed.trim()) lastSaveNames.set(saveGameKey(app), typed.trim());
    else lastSaveNames.delete(saveGameKey(app));
    saveNameLive = typed;
    showSaves(app, { ...opts(), focusName: false });
    if (nameInput.isConnected && nameInput.value !== typed) nameInput.value = typed;
  };
  form.addEventListener('submit', (ev) => {
    // Swallow implicit submits; do not save. Enter is handled on the input below.
    ev.preventDefault();
    ev.stopPropagation();
  });
  // SAVE-NAME-FAST-TYPING: the Save button commits only on a real click: a trusted pointer
  // click, or Enter/Space on the button after the player moved focus there themselves (Tab
  // or a press). A script click, or Enter/Space reaching the button because focus slipped
  // onto it mid-name, puts the caret back in the field instead of saving a partial name.
  saveBtn.addEventListener('click', (ev) => {
    ev.preventDefault();
    const deliberate = ev.isTrusted && (ev.detail > 0 || app.isDeliberateFocus(saveBtn));
    if (!deliberate) {
      refocusField();
      // NAMED-SAVE-SILENT-DROP (b202): a Save press that does not commit says so, so a
      // name that only "read back" in the field is never mistaken for a saved game.
      app.showToast('Not saved yet — press Enter or click Save', 3500);
      return;
    }
    commitNamed();
  });
  // SAVE-NAME-DIGITS-HYPHEN: Enter (or the Save button) is the only key that commits. Digits,
  // '-', '=', letters, space and Backspace only edit the field. An IME composition's Enter or a
  // held-down auto-repeating Enter never commits; Esc closes Save/Load from inside the field.
  nameInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      ev.stopPropagation();
      // SAVE-NAME-FAST-TYPING: a script-dispatched Enter never commits either.
      if (!ev.isTrusted || ev.isComposing || ev.keyCode === 229 || ev.repeat) return;
      commitNamed();
      return;
    }
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      close();
      return;
    }
    // SAVE-NAME-GARBLED-TYPING: Ctrl/Cmd+A must select the whole name even when a parent
    // has user-select:none or a capture-phase handler would otherwise swallow it.
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'a') {
      ev.preventDefault();
      ev.stopPropagation();
      nameInput.select();
      return;
    }
    ev.stopPropagation();
  });
  // SAVE-NAME-GARBLED-TYPING: keep the live draft in sync with what the player typed. Never
  // write nameInput.value from app state while they are editing — only seed on open/rebuild.
  nameInput.addEventListener('input', () => {
    saveNameEdited = true;
    saveNameLive = nameInput.value;
  });
  // SAVENAME-CLICK-IN-FOCUSED (b177-4/5): a click in the pre-selected, untouched default
  // used to drop the selection (caret at the click), so typing appended to the date name.
  // While the name is untouched, the first mouseup keeps the whole name selected.
  let clickSelected = false;
  nameInput.addEventListener('mouseup', (ev) => {
    if (saveNameEdited || clickSelected) return;
    clickSelected = true;
    ev.preventDefault();
    nameInput.select();
  });
  // SAVE-NAME-FAST-TYPING: the field's keyup / keypress never reach a global handler either.
  for (const t of ['keyup', 'keypress'] as const) nameInput.addEventListener(t, (ev) => ev.stopPropagation());
}

/** Save / Load screen. `fromTitle` hides saving (no game) and loads straight into play. */
const saveDisarmHandlers = new WeakMap<HTMLElement, (ev: Event) => void>();

export function showSaves(app: App, opts: { fromTitle?: boolean; focusName?: boolean } = {}): void {
  const g = app.game;
  const canSave = !!g && !opts.fromTitle && !g.gameOver;
  // SAVE-NAME-FIRST-CHAR-DROP (b205): a second open that lands while the player is already
  // typing in a showing name field (a late or doubled open, or the screen flag changed under
  // it) is a rebuild of that screen, not a fresh open: it never re-prefills the default, which
  // used to overwrite the first typed letter and select the default ('b183-1-end' saved as
  // '183-1-end').
  const liveOverlay = opts.fromTitle ? null : (app.root.querySelector('[data-testid="overlay"]') as HTMLElement | null);
  const typingLive =
    !!liveOverlay && !liveOverlay.classList.contains('hidden') && saveNameEdited &&
    !!(liveOverlay.querySelector('[data-testid="saves-modal"] [data-testid="save-name-input"]') as HTMLInputElement | null)?.isConnected;
  const host = opts.fromTitle
    ? (app.root.querySelector('[data-testid="title-modal-host"]') as HTMLElement | null)
    : overlayEl(app);
  if (!host) return;
  const wasOpen = (!opts.fromTitle && app.screen === 'saves' && !host.hidden) || typingLive;
  if (!opts.fromTitle) app.screen = 'saves';
  host.hidden = false;
  // SAVE-NAME-GARBLED-TYPING: opening fresh (not a mid-edit rebuild) starts from the default.
  if (!wasOpen) clearSaveNameDraft();
  const saves = new Map(listSaves().map((m) => [m.key, m]));
  const armed = app.saveArmed;
  // One primary per view: Save (named form) in game; from the title, Load on the newest save.
  const newest = [...saves.values()].sort((a, b) => b.date - a.date || b.turn - a.turn)[0]?.key ?? null;
  const primaryLoad = !canSave ? newest : null;
  const raws = new Map<string, string>();
  const row = (key: string, kind: 'quick' | 'manual' | 'auto' | 'named', label?: string) => {
    const m = saves.get(key);
    const title = esc(label ?? slotTitle(key, m));
    if (!m) {
      if (canSave && kind !== 'auto') {
        return `<li class="sv-card is-empty" data-testid="save-row-${key}">
          <button type="button" class="sv-empty" data-save-to="${key}" data-testid="save-to-${key}">
            <span class="sv-empty-ico" aria-hidden="true">${glyph('plus')}</span>
            <span class="sv-empty-text"><span class="sv-empty-title">${title}</span><span class="sv-empty-line">Empty slot · Save here</span></span>
          </button>
        </li>`;
      }
      const why = kind === 'auto' ? 'Written for you at the end of each turn.' : 'Nothing saved here yet.';
      return `<li class="sv-card is-empty" data-testid="save-row-${key}">
        <div class="sv-empty is-static">
          <span class="sv-empty-ico" aria-hidden="true">${glyph(kind === 'auto' ? 'load' : 'save')}</span>
          <span class="sv-empty-text"><span class="sv-empty-title">${title}</span><span class="sv-empty-line">Empty slot · ${why}</span></span>
        </div>
      </li>`;
    }
    const def = CIVS[m.civId];
    const civName = esc(m.civName || def?.name || 'Unknown');
    const leader = esc(m.leader || def?.leader || '');
    const isArmedSave = armed === `save:${key}`;
    const isArmedDel = armed === `del:${key}`;
    const saveBtn =
      canSave && kind !== 'auto'
        ? `<button type="button" data-save-to="${key}" data-testid="save-to-${key}" class="btn btn--sm ${isArmedSave ? 'btn--danger armed' : 'btn--secondary'}">${isArmedSave ? 'Overwrite?' : 'Save here'}</button>${isArmedSave ? `<button type="button" class="btn btn--sm btn--ghost" data-save-cancel="${key}" data-testid="save-cancel-${key}">Cancel</button>` : ''}`
        : '';
    const loadBtn = `<button type="button" class="btn btn--sm ${primaryLoad === key ? 'btn--primary' : 'btn--secondary'}" data-load="${key}" data-testid="load-${key}">${glyph('load')}Load</button>`;
    // QUICKSAVE-NO-DELETE: the Quick Save gets the same two-press Delete as every other save.
    const delBtn = isArmedDel
      ? `<button type="button" class="btn btn--sm btn--danger armed" data-del="${key}" data-testid="del-${key}" aria-label="Delete ${title}">Delete?</button>`
      : `<button type="button" class="btn btn--icon btn--sm btn--ghost sv-icon" data-del="${key}" data-testid="del-${key}" aria-label="Delete ${title}" title="Delete this save">${glyph('disband')}</button>`;
    const expBtn = `<button type="button" class="btn btn--icon btn--sm btn--ghost sv-icon save-export" data-export="${key}" data-testid="export-${key}" title="Download this save as a file" aria-label="Export ${title} to a file">${glyph('unload')}</button>`;
    const kindLabel = kind === 'named' ? 'Named save' : kind === 'auto' ? 'Autosave' : kind === 'quick' ? 'Quick save' : 'Slot';
    return `<li class="sv-card${kind === 'named' ? ' named' : ''}${primaryLoad === key ? ' is-newest' : ''}" data-testid="save-row-${key}" style="--crest:${def?.color ?? '#8a7a5a'}">
      ${thumbHtml(m, raws)}
      <div class="sv-info">
        <div class="sv-eyebrow">${kind === 'named' ? kindLabel : title}</div>
        <div class="sv-title">${kind === 'named' ? `<span class="sv-name">${title}</span>` : `${crest(m.civId)}<span class="sv-name">${civName}</span>${leader ? `<span class="sv-leader">${leader}</span>` : ''}`}</div>
        ${kind === 'named' ? `<div class="sv-civ">${crest(m.civId)}<span>${civName}${leader ? ` · ${leader}` : ''}</span></div>` : ''}
        <div class="sv-meta"><span class="num">Turn ${m.turn}</span> · <span>${fmtYear(m.year)}</span>${m.mapSize ? ` · <span class="sv-size">${esc(m.mapSize)} map</span>` : ''}</div>
        <div class="sv-when">${esc(relativeTime(m.date))} · <span class="sv-bytes num" data-testid="save-bytes-${key}" title="Browser storage this save takes">${fmtStore(cost.get(key) ?? 0)}</span></div>
      </div>
      <div class="sv-actions">${delBtn}${expBtn}${saveBtn}${loadBtn}</div>
      ${loadErrorLive && loadErrorKey === key ? `<p class="sv-error sv-row-error" role="alert" data-testid="load-error">${esc(loadErrorLive)}</p>` : ''}
    </li>`;
  };
  const cost = new Map([...saves.values()].map((m) => [m.key, saveCost(m.key, m)]));
  const named = [...saves.values()]
    .filter((m) => m.kind === 'named')
    .sort((a, b) =>
      namedSort === 'largest'
        ? (cost.get(b.key) ?? 0) - (cost.get(a.key) ?? 0) || a.date - b.date
        : namedSort === 'oldest'
          ? a.date - b.date
          : b.date - a.date
    );
  // Autosaves rotate through their slots: list them newest first (empty slots last) and
  // number them in that order, so "Autosave 1" is always the latest.
  const autoKeys = AUTO_SLOTS.map((k, i) => ({ k, i, m: saves.get(k) }))
    .sort((a, b) => (b.m?.date ?? -1) - (a.m?.date ?? -1) || (b.m?.turn ?? -1) - (a.m?.turn ?? -1) || a.i - b.i)
    .map((x) => x.k);
  const nothing = !saves.size;
  const body = `
    ${opts.fromTitle ? '<div class="title-modal-backdrop" data-testid="title-saves-backdrop">' : ''}
    <div class="modal saves-modal sv-modal${opts.fromTitle ? ' title-saves' : ''}" data-testid="saves-modal">
      ${app.modalTitlebar(opts.fromTitle ? 'Load Game' : 'Save / Load', named.length && named.length !== saves.size ? `${saves.size} saved · ${named.length} named` : `${saves.size} saved`)}
      <div class="modal-body saves-body sv-body">
        ${
          canSave
            ? `<form class="save-named-form sv-form" data-testid="save-named-form">
            <label class="sv-section" for="save-name-input">Save game as</label>
            <div class="save-named-row sv-form-row">
              <input type="text" id="save-name-input" class="save-name-input" data-testid="save-name-input" name="epoch-save-as" maxlength="48" value="${esc(saveNameLive ?? suggestedSaveName(app))}" autocomplete="off" autocorrect="off" spellcheck="false" />
              <button type="button" class="btn btn--primary" data-testid="save-named-btn">${glyph('save')}Save</button>
            </div>
          </form>
          ${saveErrorLive ? `<p class="sv-error" role="alert" data-testid="save-error">${esc(saveErrorLive)}</p>` : saveDoneLive ? `<p class="sv-done muted" role="status" data-testid="save-done">${glyph('save')}${esc(saveDoneLive)}</p>` : ''}`
            : ''
        }
        ${loadErrorLive && !(loadErrorKey && saves.has(loadErrorKey)) ? `<p class="sv-error sv-load-error" role="alert" data-testid="load-error">${esc(loadErrorLive)}</p>` : ''}
        ${storageHtml(app)}
        ${
          nothing
            ? emptyState({
                icon: 'scroll',
                line: 'No saved games yet.',
                sub: 'Autosaves appear here after your first turn. You can also bring in a save file.',
                testId: 'saves-empty',
              })
            : ''
        }
        ${
          named.length
            ? `<div class="sv-section">Named saves <span class="sv-count">${named.length}</span><span class="sv-grow"></span><label class="sv-sort-label" for="named-sort">Sort</label><select id="named-sort" name="named-sort" class="sv-sort" data-testid="named-sort">${namedSortHtml()}</select></div>
        <ul class="sv-list save-list" data-testid="named-saves">${named.map((m) => row(m.key, 'named')).join('')}</ul>`
            : ''
        }
        <div class="sv-section">Slots</div>
        <ul class="sv-list save-list">
          ${row(QUICK_SLOT, 'quick')}
          ${MANUAL_SLOTS.map((k) => row(k, 'manual')).join('')}
        </ul>
        <div class="sv-section">Autosaves <span class="sv-count">every turn · newest 3 kept</span></div>
        <ul class="sv-list save-list">
          ${autoKeys.map((k, i) => row(k, 'auto', `Autosave ${i + 1}`)).join('')}
        </ul>
        <div class="save-file-row sv-files">
          ${canSave ? `<button type="button" class="btn btn--sm btn--ghost" data-testid="export-current" title="Download the game in progress as a JSON file">${glyph('unload')}Export game to file</button>` : ''}
          <button type="button" class="btn btn--sm btn--ghost" data-testid="import-save" title="Load a save file (.json) exported from Epoch II">${glyph('load')}Import from file…</button>
          <span class="sv-spacer"></span>
          <span class="save-note sv-note">Autosaves are cleared first when storage fills</span>
        </div>
      </div>
    </div>${opts.fromTitle ? '</div>' : ''}`;
  // SAVES-SCROLL-RESET (#85): a rebuild (arming an overwrite, saving, deleting) keeps the list
  // where the player had scrolled it instead of jumping back to the top (phone, 390x844).
  // Read before either rebuild path: the kept-form path empties the same .sv-body first,
  // which clamps its scrollTop.
  const prevSvBody = host.querySelector('.sv-body') as HTMLElement | null;
  const prevScroll = prevSvBody && (opts.fromTitle || wasOpen) ? prevSvBody.scrollTop : 0;
  // SAVE-NAME-FAST-TYPING: a rebuild of the open Save/Load screen (an armed overwrite or
  // delete, a list refresh after a save, a late re-render) swaps everything around the name
  // form but keeps the form itself: the same <input> node, so its value, caret and focus are
  // never replaced or reset mid-burst, and focus can never land on the Save button.
  const prevForm = wasOpen && canSave ? (host.querySelector('[data-testid="save-named-form"]') as HTMLFormElement | null) : null;
  const kept = !!prevForm && keepSaveForm(host, prevForm, body);
  // SAVE-NAME-DIGITS-HYPHEN: fallback for a full rebuild while the player is mid-name.
  const prevInput = kept ? null : (host.querySelector('[data-testid="save-name-input"]') as HTMLInputElement | null);
  // Prefer the live draft (updated on every input) over a stale DOM read when a full rebuild
  // races with a keystroke still in flight.
  const draft =
    wasOpen && prevInput && prevInput.isConnected && opts.focusName !== false
      ? {
          value: saveNameLive ?? prevInput.value,
          start: prevInput.selectionStart,
          end: prevInput.selectionEnd,
          focused: document.activeElement === prevInput,
        }
      : null;
  if (!kept) host.innerHTML = body;
  mountThumbs(host, raws);
  for (const k of [...thumbImgs.keys()]) if (!saves.has(k)) thumbImgs.delete(k);
  if (prevScroll > 0) {
    const nextSvBody = host.querySelector('.sv-body') as HTMLElement | null;
    if (nextSvBody) nextSvBody.scrollTop = prevScroll;
  }
  // LOAD-ERROR-OFFSCREEN: the failed save's row says why, and is brought into view (the
  // message used to sit at the top of the list, out of sight for a save further down).
  const rowErr = host.querySelector('.sv-row-error') as HTMLElement | null;
  rowErr?.scrollIntoView({ block: 'nearest' });
  const close = () => {
    app.saveArmed = null;
    clearSaveNameDraft();
    loadErrorLive = null;
    loadErrorKey = null;
    if (opts.fromTitle) {
      playExit(host);
      host.hidden = true;
      host.innerHTML = '';
    } else app.closeOverlayToMap();
  };
  const x = host.querySelector('[data-testid="btn-modal-close"]');
  x?.addEventListener('click', close);
  // SAVE-OVERWRITE-NO-CANCEL (b226): an armed "Overwrite?" (or "Delete?") has a Cancel, and a
  // click anywhere else in the dialog disarms it (the arm never sits there waiting).
  const disarm = (ev: Event) => {
    const t = ev.target as HTMLElement | null;
    if (!app.saveArmed?.startsWith('save:') || t?.closest?.('[data-save-to],[data-del]')) return;
    app.saveArmed = null;
    // In place, not a re-render: the click may be focusing the name field or submitting the form.
    host.querySelectorAll<HTMLElement>('[data-save-to].armed').forEach((b) => {
      b.classList.remove('btn--danger', 'armed');
      b.classList.add('btn--secondary');
      b.textContent = 'Save here';
    });
    host.querySelectorAll('[data-save-cancel]').forEach((b) => b.remove());
  };
  const prevDisarm = saveDisarmHandlers.get(host);
  if (prevDisarm) host.removeEventListener('click', prevDisarm);
  saveDisarmHandlers.set(host, disarm);
  host.addEventListener('click', disarm);
  host.querySelectorAll('[data-save-to]').forEach((b) =>
    b.addEventListener('click', () => {
      const key = (b as HTMLElement).dataset.saveTo!;
      if (saves.has(key) && app.saveArmed !== `save:${key}`) {
        app.saveArmed = `save:${key}`;
        showSaves(app, opts);
        return;
      }
      app.saveArmed = null;
      const r = key === QUICK_SLOT ? g!.save() : g!.saveToSlot(key);
      if (r.ok) sfxUiConfirm();
      app.showToast(r.ok ? `Saved to ${slotTitle(key, saves.get(key))}${evictedNote(r.evicted)}` : saveToastText(r.error || 'Save failed'), r.ok ? (r.evicted?.length ? 5000 : 3500) : 4000, { danger: !r.ok, hold: r.ok });
      saveErrorLive = r.ok ? null : r.error || 'Save failed';
      saveDoneLive = r.ok ? `Saved to ${slotTitle(key, saves.get(key))} (turn ${g!.turn})` : null;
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
  const form = host.querySelector('[data-testid="save-named-form"]') as HTMLFormElement | null;
  const nameInput = host.querySelector('[data-testid="save-name-input"]') as HTMLInputElement | null;
  const saveBtn = host.querySelector('[data-testid="save-named-btn"]') as HTMLButtonElement | null;
  if (form && nameInput && saveBtn) {
    // A kept form already has its listeners; they read the latest opts from here.
    saveFormOpts.set(form, opts);
    if (!saveFormBound.has(form)) {
      saveFormBound.add(form);
      bindSaveForm(app, host, form, nameInput, saveBtn);
    }
    if (saveNameLive === null) saveNameLive = nameInput.value;
  }
  if (nameInput && !nameInput.dataset.selBound) {
    // SAVENAME-TRIPLECLICK-NOSELECT: a triple-click (after any click) selects the whole name,
    // and focusing the untouched default selects it, so typing replaces it, never appends.
    nameInput.dataset.selBound = '1';
    const untouched = () => !saveNameEdited && (nameInput.value === defaultSaveName(app) || nameInput.value === suggestedSaveName(app));
    nameInput.addEventListener('focus', () => {
      if (untouched()) nameInput.select();
    });
    // SAVENAME-TYPE-DROP (b181): a key typed between the third press and its release replaced
    // the selection, then the click-time select-all swallowed it ('b181-…' saved as '181-…').
    // The click only re-selects when nothing was typed since the press.
    let pressValue: string | null = null;
    // SAVENAME-TRIPLECLICK-TYPED (b230): keys typed while the triple-click was still in
    // progress (after the first or second press) were wiped by the third press's select-all
    // or the double-click word select ('b184-13-t300' saved as '4-13-t300'). Once the name
    // changed since the first press of this click run, later presses keep the caret at the end.
    let runValue: string | null = null;
    let typedInRun = false;
    nameInput.addEventListener('mousedown', (e) => {
      if (e.detail <= 1) { runValue = nameInput.value; typedInRun = false; }
      if (e.detail >= 2 && runValue !== null && nameInput.value !== runValue) {
        e.preventDefault();
        nameInput.focus();
        const n = nameInput.value.length;
        nameInput.setSelectionRange(n, n);
        pressValue = null;
        typedInRun = true;
        return;
      }
      if (e.detail >= 3) {
        e.preventDefault();
        nameInput.focus();
        nameInput.select();
        pressValue = nameInput.value;
      }
    });
    nameInput.addEventListener('click', (e) => {
      if (e.detail >= 3 && !typedInRun && (pressValue === null || nameInput.value === pressValue)) nameInput.select();
      if (e.detail >= 3) typedInRun = false;
      pressValue = null;
    });
  }
  if (draft && nameInput) {
    nameInput.value = draft.value;
    if (draft.focused) {
      nameInput.focus({ preventScroll: true });
      try {
        nameInput.setSelectionRange(draft.start ?? draft.value.length, draft.end ?? draft.value.length);
      } catch {
        /* ignore */
      }
    }
  } else if ((opts.focusName || !wasOpen) && !saveNameEdited && nameInput && !opts.fromTitle && document.activeElement !== nameInput) {
    // SAVENAME-DROPS-LEADING-CHARS: the field has focus before the first keystroke however
    // Save/Load was opened (menu, button or Ctrl+S). Once the player typed, a rebuild never
    // selects the field again (a select-all after "b1" made the next key replace it).
    // Focus now (no 30ms race that select()-wipes mid-typing). Only select-all when the
    // field is still the untouched default suggestion.
    const def = defaultSaveName(app);
    nameInput.focus();
    if (nameInput.value === def || nameInput.value === suggestedSaveName(app)) nameInput.select();
  }
  host.querySelector('[data-testid="named-sort"]')?.addEventListener('change', (ev) => {
    namedSort = (ev.target as HTMLSelectElement).value as NamedSort;
    showSaves(app, { ...opts, focusName: false });
  });
  host.querySelector('[data-testid="export-current"]')?.addEventListener('click', () => exportSave(app, null));
  host.querySelector('[data-testid="import-save"]')?.addEventListener('click', () => pickImportFile(app, !!opts.fromTitle, () => showSaves(app, opts)));
  host.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', () => exportSave(app, (b as HTMLElement).dataset.export!)));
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
      saveErrorLive = null;
      // Room again: a blocked autosave is retried right away.
      if (!opts.fromTitle) app.retryBlockedAutosave();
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
    .filter(({ e }) => g.logEntryVisible(e) && logMatches(e, f))
    .reverse();
  const counts = new Map<LogFilter, number>();
  for (const lf of LOG_FILTERS) counts.set(lf.id, coerceArrayProp<GameLogEntry>(g, 'logEntries').filter((e) => g.logEntryVisible(e) && logMatches(e, lf.id)).length);
  const chips = LOG_FILTERS.map(
    (lf) =>
      `<button type="button" class="log-chip${f === lf.id ? ' active' : ''}" data-log-filter="${lf.id}" data-testid="log-filter-${lf.id}" aria-pressed="${f === lf.id}">${lf.label} <span class="log-chip-n">${counts.get(lf.id) ?? 0}</span></button>`
  ).join('');
  let lastTurn = -1;
  const rows = entries.length
    ? entries
        .map(({ e, i }) => {
          const t = logTarget(g, e);
          // LOG-SKIPS-QUIET-TURNS (b214): every turn gets its header, a quiet one says so, so a
          // line always sits under its own turn and no turn seems to be missing.
          let gap = '';
          if (f === 'all' && lastTurn > 0) for (let q = lastTurn - 1; q > e.turn; q--) gap += `<li class="log-turn-head" data-testid="log-turn-head">Turn ${q}</li><li class="log-quiet muted" data-testid="log-quiet">A quiet year.</li>`;
          if (f === 'all' && lastTurn < 0) for (let q = g.turn; q > e.turn; q--) gap += `<li class="log-turn-head" data-testid="log-turn-head">Turn ${q}</li><li class="log-quiet muted" data-testid="log-quiet">A quiet year.</li>`;
          const head = gap + (e.turn !== lastTurn ? `<li class="log-turn-head" data-testid="log-turn-head">Turn ${e.turn}</li>` : '');
          lastTurn = e.turn;
          return `${head}<li><button type="button" class="log-row log-kind-${e.kind}" data-log-idx="${i}" ${t ? '' : 'data-no-jump'} data-testid="log-row">
            <span class="turn-report-dot" aria-hidden="true"></span><span class="log-text">${esc(e.text)}</span>${t ? `<span class="log-go" aria-hidden="true">${glyph('next')}</span>` : ''}
          </button></li>`;
        })
        .join('')
    : emptyState({
        tag: 'li',
        icon: 'log',
        line: f === 'all' ? 'The chronicle is still blank.' : 'Nothing of this kind has been recorded yet.',
        sub: f === 'all' ? 'Events are written here as the turns pass.' : undefined,
        action: f === 'all' ? undefined : { label: 'Show every entry', attrs: 'data-log-filter="all"', testId: 'log-empty-all' },
        testId: 'log-empty',
      });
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
  /** CITIES-COINAGE-SHOWS-1T: Coinage never finishes — Done column shows "—". */
  coinage: boolean;
  grow: number | null;
  /** CITIES-SHRINKS-IGNORES-SETTLER: food-eating Settler/Engineers the engine would disband first. */
  starveUnit: string | null;
  happy: number;
  unhappy: number;
  disorder: boolean;
  /** Shields / food a turn spent on units from here (SUMER-STAGNANT-NO-REASON). */
  upkeepShields: number;
  upkeepFood: number;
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
      // FOOD-DISPLAY-ZERO-STILL-STARVES: match engine foodGain (rapture ≠ +1 food).
      const food = y.food;
      const coinage = !!city.production && !!BUILDINGS.find((b) => b.id === city.production)?.coinage;
      // BOUGHT-ETA-INFINITE: productionTurns already nulls Coinage; a full box is 1 (turn end).
      // PROD-ETA-MISMATCH: the shared ETA (End Turn's net shields, Port ×1.5 for ships).
      const turns = g.productionEta(city, y);
      // FOOD-WLTKD-WORDING: a rapture-growing city grows next turn.
      const grow = city.celebrating && g.raptureOutlook(city, food, disorder)?.grows ? 1 : food > 0 && canGrow(city) ? Math.max(1, Math.ceil(Math.max(0, foodNeeded(city) - city.food) / food)) : null;
      // CITIES-SHRINKS-IGNORES-SETTLER: same pick as processCity / city screen (first supported settler).
      const foodUnit = food < 0 ? g.supportedUnits(city).find((u) => g.getUnitType(u.typeId).settler) : undefined;
      const starveUnit = foodUnit ? g.getUnitType(foodUnit.typeId).name : null;
      return {
        city,
        food,
        shields,
        trade: y.trade,
        gold: y.gold,
        science: y.science,
        prod: prodName(city.production),
        turns,
        coinage,
        grow,
        starveUnit,
        happy: city.happy,
        unhappy: city.unhappy,
        disorder,
        upkeepShields: Math.max(0, y.upkeepShields ?? 0),
        upkeepFood: Math.max(0, y.upkeepFood ?? 0),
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
    `<th class="${cls}"><button type="button" class="sort-btn${key === k ? ` sorted ${dir}` : ''}" data-city-sort="${k}" data-testid="city-sort-${k}">${label}${key === k ? glyph(dir === 'asc' ? 'chevup' : 'chevdown', 'glyph glyph-inline') : ''}</button></th>`;
  const totals = rows.reduce(
    (a, r) => ({ size: a.size + r.city.size, food: a.food + r.food, shields: a.shields + r.shields, trade: a.trade + r.trade }),
    { size: 0, food: 0, shields: 0, trade: 0 }
  );
  const icon = (k: string) => `<img class="pix-icon" src="./assets/city-ui/${k}.png" alt="" width="16" height="16" />`;
  const face = (k: string, n: number) =>
    n > 0 ? `<span class="mood-face mood-${k}" title="${n} ${k}"><img class="pix-icon" src="${citizenSrc(k as CitizenKind, g)}" alt="${k}" width="16" height="16" />${n}</span>` : '';
  const growCell = (r: CityRow): string => {
    if (r.grow != null) return `${r.grow}t`;
    if (r.food < 0) {
      const n = starveTurnsLeft(r.city.food, r.food);
      const when = plural(n, 'turn');
      // SIZE1-STARVING-FALSE: a size-1 city with no Settlers to lose never shrinks — it just
      // cannot grow (the city screen and Auto-assign say the same).
      if (!r.starveUnit && r.city.size <= 1) return `<span class="muted" title="A size 1 city does not shrink; with a food deficit it cannot grow" data-testid="city-grow-stalled">stalled</span>`;
      return r.starveUnit
        ? `<span class="neg" title="${esc(r.starveUnit)} disbanded when the food box empties (${when})">${esc(r.starveUnit)} lost in ${n}t</span>`
        : `<span class="neg" title="Food box empties in ${when}">shrinks ${n}t</span>`;
    }
    return canGrow(r.city) ? '—' : 'capped';
  };
  const body = rows
    .map(
      (r) => `<tr class="city-row${r.disorder ? ' is-disorder' : ''}${r.city.celebrating ? ' is-celebrating' : ''}" data-city-open="${r.city.id}" data-testid="city-list-row" tabindex="0">
        <td class="c-name" data-label="City"><strong>${esc(r.city.name)}</strong>${r.city.buildings.includes('palace') ? ' <span class="cap-tag" title="Capital">★</span>' : ''}${r.disorder ? ' <span class="riot-tag" data-testid="city-flag-disorder">Riot</span>' : r.city.celebrating ? ' <span class="celeb-tag">Celebrating</span>' : ''}${
          r.food < 0 && r.city.size <= 1 && !r.starveUnit
            ? ' <span class="city-flag flag-stagnant" data-testid="city-flag-cannot-grow" title="Food deficit: a size 1 city cannot grow (it does not shrink)">Cannot grow</span>'
            : r.food < 0
            ? ` <span class="city-flag flag-starving" data-testid="city-flag-starving" title="${r.starveUnit ? `Eats more than it grows: ${esc(r.starveUnit)} will be disbanded` : 'Eats more than it grows: the city will shrink'}">Starving</span>`
            : r.food === 0 && canGrow(r.city)
              ? ` <span class="city-flag flag-stagnant" data-testid="city-flag-stagnant" title="${r.upkeepFood ? `No food surplus: its units eat ${r.upkeepFood} food a turn` : 'No food surplus: its citizens eat all the food it grows'} — the city will not grow">Stagnant</span>`
              : ''
        }${!r.city.production ? ' <span class="city-flag flag-idle" data-testid="city-flag-idle">Idle</span>' : ''}</td>
        <td data-label="Size" class="num">${r.city.size}</td>
        <td data-label="Food" class="num ${r.food < 0 ? 'neg' : ''}">${icon('food')}${r.food > 0 ? '+' : ''}${r.food}</td>
        <td data-label="Shields" class="num">${icon('shield')}${r.shields}</td>
        <td data-label="Trade" class="num">${icon('trade')}${r.trade}</td>
        <td data-label="Building" class="c-prod">${esc(r.prod)}</td>
        <td data-label="Done in" class="num" data-testid="city-done-${r.city.id}">${g.productionReadyAtTurnEnd(r.city) ? 'next turn' : r.turns == null ? (r.coinage || !r.city.production ? '—' : r.shields <= 0 && r.upkeepShields > 0 && !r.disorder ? `<span class="neg" data-testid="city-done-upkeep" title="0 shields: unit upkeep takes all ${plural(r.upkeepShields, 'shield')} it makes. Rehome or disband a unit.">∞ upkeep</span>` : r.disorder ? '<span class="neg" title="No shields in civil disorder">∞ disorder</span>' : `<span class="neg" data-testid="city-done-noshields" title="${esc(app.zeroShieldReason(r.city) || 'No shields reach the build this turn.')}">∞ no shields</span>`) : `${r.turns}t`}</td>
        <td data-label="Grows in" class="num c-grow" data-testid="city-grow-${r.city.id}">${growCell(r)}</td>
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
        `<button type="button" class="log-chip${key === k ? ' active' : ''}" data-city-sort="${k}">${l}${key === k ? glyph(dir === 'asc' ? 'chevup' : 'chevdown', 'glyph glyph-inline') : ''}</button>`
    )
    .join('')}</div>`;
  return `<div class="city-list-wrap" data-testid="city-list">
    ${sortBar}
    <p class="muted city-list-sum">${plural(rows.length, 'city', 'cities')} · ${plural(totals.size, 'citizen')} · ${icon('food')}${totals.food} ${icon('shield')}${totals.shields} ${icon('trade')}${totals.trade} per turn</p>
    <table class="city-table">
      <thead><tr>${th('name', 'City')}${th('size', 'Size', 'num')}${th('food', 'Food', 'num')}${th('shields', 'Shields', 'num')}${th('trade', 'Trade', 'num')}${th('prod', 'Building')}${th('turns', 'Done', 'num')}${th('grow', 'Grow', 'num')}${th('mood', 'Mood', 'num')}</tr></thead>
      <tbody>${body || emptyRow(9, { icon: 'found', line: 'No cities yet.', sub: 'Found your first city with a Settler to fill this ledger.' })}</tbody>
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
  // Defense Minister: units in production per type (ADV-12), including types not yet fielded.
  const building = new Map<string, number>();
  for (const c of g.cities.filter((x) => x.civId === pid)) {
    if (c.production && UNIT_TYPES.some((t) => t.id === c.production)) building.set(c.production, (building.get(c.production) ?? 0) + 1);
  }
  for (const id of building.keys()) if (!byType.has(id)) byType.set(id, []);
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
        <td data-label="In production" class="num" data-testid="mil-building-${typeId}">${building.get(typeId) ?? '—'}</td>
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
      .sort((a, b) => cheb(g.map, a.x, a.y, x, y) - cheb(g.map, b.x, b.y, x, y))[0];
  const deploy = [...stacks.entries()]
    .slice(0, 24)
    .map(([k, list]) => {
      const [x, y] = k.split(',').map(Number) as [number, number];
      const near = nearestCity(x, y);
      const dist = near ? cheb(g.map, near.x, near.y, x, y) : 0;
      const names = list.map((u) => g.getUnitType(u.typeId).name);
      const summary = [...new Set(names)].map((n) => `${names.filter((m) => m === n).length}× ${n}`).join(', ');
      // MIL-ROW-SELECT: the row selects the unit it names, not just the map spot.
      const pick = list.find((u) => u.movesLeft > 0 && !u.fortified) ?? list[0]!;
      return `<li><button type="button" class="mil-deploy" data-jump-x="${x}" data-jump-y="${y}" data-jump-unit="${pick.id}">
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
    <p class="mil-sum">${plural(units.length, 'unit')} · upkeep <strong>${totalSh}</strong> ${nounFor(totalSh, 'shield')}/turn · ${free} free per city under ${esc(getGovernment(civ.government).name)}${atWar.length ? ` · <span class="neg">At war: ${esc(atWar.join(', '))}</span>` : ''}</p>
    <table class="city-table mil-table">
      <thead><tr><th>Unit</th><th class="num">Count</th><th class="num">In cities</th><th class="num">Field</th><th class="num">Vet</th><th class="num">Hurt</th><th class="num">Upkeep</th><th class="num" title="Cities building this unit">Building</th></tr></thead>
      <tbody>${typeRows || emptyRow(8, { icon: `<span class="es-sprite" style="${app.unitSpriteStyle('warrior', 32, pid)}"></span>`, line: 'No units under arms.', sub: 'Any city can train defenders from its production list.', testId: 'mil-empty' })}</tbody>
    </table>
    <div class="mil-cols">
      <div>
        <div class="section-title">In the field</div>
        <ul class="mil-list">${deploy || emptyState({ tag: 'li', compact: true, icon: 'home', line: units.length ? 'Every unit is home.' : 'No units in the field.' })}</ul>
      </div>
      <div>
        <div class="section-title">Upkeep by city</div>
        <ul class="mil-list">${
          cityUpkeep
            .map(
              (r) => `<li><button type="button" class="mil-deploy" data-city-open="${r.c.id}"><span><strong>${esc(r.c.name)}</strong> supports ${r.n}</span><span class="muted">${r.sh ? `${r.sh}⛨` : 'free'}${r.fd ? ` · ${r.fd} food` : ''}</span></button></li>`
            )
            .join('') || emptyState({ tag: 'li', compact: true, icon: 'cities', line: 'No city supports any units.' })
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
      const g = app.game;
      const u = el.dataset.jumpUnit ? g?.units.find((x) => x.id === Number(el.dataset.jumpUnit)) : undefined;
      if (g && u && u.civId === g.config.playerCivId && g.screen === 'playing') {
        g.selectedUnitId = u.id;
        app.updateHUD();
        app.requestRender();
      }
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
    { label: 'Ruler', value: rulerTitle(fakeCiv) },
    { label: 'Empire size', value: gov.empireBase >= 99 ? 'no penalty' : `−1 content per ${gov.empireStep} cities over ${gov.empireBase}` },
    { label: 'Celebration', value: gov.raptureGrow ? 'city grows +1 / turn' : gov.celebrationTrade ? '+1 trade on trade tiles' : gov.celebrationLiftsPenalty ? 'lifts tile penalty' : 'none', tone: gov.raptureGrow || gov.celebrationTrade ? 'good' : undefined },
    { label: 'Max rate', value: `${MAX_RATE[gov.id] * 10}%` },
    ...(gov.noUnhappy ? [{ label: 'Special', value: 'no unhappy citizens; tithes', tone: 'good' as const }] : []),
    ...(gov.collapsesOnDisorder ? [{ label: 'Risk', value: `${gov.collapseTurns ?? 2} turns of disorder → anarchy`, tone: 'bad' as const }] : []),
  ];
}

export { GOVERNMENTS };
