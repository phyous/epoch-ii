/**
 * Map Editor (A4 CHT-17, SAVE-04; Civ II's map editor / Fantastic Worlds tool).
 *
 * A small floating palette over the live map: pick a brush (terrain, river, special
 * resource, irrigation / mine…, road, railroad, pollution, village, start position),
 * add or erase, 1 tile or 3×3, then click or drag on the map. "Move map" hands the
 * pointer back to the map for panning. "Save Map" writes a world file (premade world
 * JSON, with start positions) that Title ▸ Start on Premade World loads again.
 *
 * Hooks: opened from the Cheat menu; pointer events on the map canvas are captured at
 * the app root while painting (no changes to App's own pointer code); Esc closes it
 * (one line in commands.ts handleHotkey).
 */
import type { App } from './app';
import { tileAt } from '../game/geo';
import { ensureWorkedTiles } from '../game/economy';
import { TERRAIN_NAMES, SPECIALS, type Terrain } from '../game/types';
import { paintTiles, mapStarts, EDITOR_TERRAINS, EDITOR_IMPROVEMENTS, type Brush, type BrushKind } from '../game/editors';
import { exportWorldFile } from './premadeUi';
import { cheatActive, cheatRevealMap } from './cheat';
import { esc } from './screens';
import { glyph } from './glyphs';
import { sfxUiClick, sfxUiOpenModal } from '../game/sound';
import './editors.css';

const TOOLS: { kind: BrushKind; label: string }[] = [
  { kind: 'terrain', label: 'Terrain' },
  { kind: 'river', label: 'River' },
  { kind: 'special', label: 'Resource' },
  { kind: 'improvement', label: 'Improve' },
  { kind: 'road', label: 'Road' },
  { kind: 'rail', label: 'Rail' },
  { kind: 'pollution', label: 'Pollution' },
  { kind: 'hut', label: 'Village' },
  { kind: 'start', label: 'Start' },
];

const IMP_LABEL: Record<string, string> = { irrigation: 'Irrigation', farmland: 'Farmland', mine: 'Mine', fortress: 'Fortress' };

interface EditorState {
  brush: Brush;
  pan: boolean;
  painting: number | null;
  last: string;
  host: HTMLElement | null;
  detach: (() => void) | null;
  lastTile: { x: number; y: number } | null;
  game: unknown;
}

const st: EditorState = {
  brush: { kind: 'terrain', value: 'grassland', on: true, size: 1 },
  pan: false,
  painting: null,
  last: '',
  host: null,
  detach: null,
  lastTile: null,
  game: null,
};

export function mapEditorOpen(): boolean {
  return !!st.host;
}

/** Esc (commands.ts handleHotkey): close the palette. */
export function mapEditorEsc(app: App): boolean {
  if (!st.host) return false;
  closeMapEditor(app);
  return true;
}

function valueOptions(kind: BrushKind, cur: string | undefined): string {
  if (kind === 'terrain')
    return EDITOR_TERRAINS.map((t) => `<option value="${t}"${t === cur ? ' selected' : ''}>${esc(TERRAIN_NAMES[t])}</option>`).join('');
  if (kind === 'special')
    return (
      `<option value=""${!cur ? ' selected' : ''}>None (clear)</option>` +
      SPECIALS.filter((s) => !s.patterned)
        .map((s) => `<option value="${s.id}"${s.id === cur ? ' selected' : ''}>${esc(s.name)} (${s.terrains.map((t) => TERRAIN_NAMES[t as Terrain]).join(', ')})</option>`)
        .join('')
    );
  if (kind === 'improvement')
    return `<option value=""${!cur ? ' selected' : ''}>None (clear)</option>` + EDITOR_IMPROVEMENTS.map((i) => `<option value="${i}"${i === cur ? ' selected' : ''}>${IMP_LABEL[i]}</option>`).join('');
  return '';
}

function defaultValue(kind: BrushKind): string | undefined {
  if (kind === 'terrain') return 'grassland';
  if (kind === 'special') return 'wheat';
  if (kind === 'improvement') return 'irrigation';
  return undefined;
}

function tileLine(app: App, x: number, y: number): string {
  const g = app.game!;
  const t = tileAt(g.map, x, y);
  if (!t) return '';
  const bits = [TERRAIN_NAMES[t.terrain] ?? t.terrain];
  if (t.river) bits.push('river');
  if (t.special) bits.push(SPECIALS.find((s) => s.id === t.special)?.name ?? t.special);
  if (t.improvement) bits.push(IMP_LABEL[t.improvement] ?? t.improvement);
  if (t.rail) bits.push('railroad');
  else if (t.road) bits.push('road');
  if (t.pollution) bits.push('pollution');
  if (t.hut) bits.push('village');
  if (mapStarts(g).some((s) => s.x === t.x && s.y === t.y)) bits.push('start position');
  return `(${x}, ${y}) ${bits.join(' · ')}`;
}

function refreshMap(app: App): void {
  const g = app.game;
  if (!g) return;
  if (app.renderer) {
    app.renderer.paradropTargets = st.host ? mapStarts(g).slice() : null;
    app.renderer.clearTerrainCache();
  }
  app.miniDirty = true;
  app.requestRender();
}

/** Paint the current brush at a tile (also used by tests). Returns tiles changed. */
export function paintAt(app: App, x: number, y: number): number {
  const g = app.game;
  if (!g) return 0;
  const n = paintTiles(g, x, y, st.brush);
  st.lastTile = { x, y };
  if (n) refreshMap(app);
  if (n && st.brush.kind === 'start') render(app);
  const status = st.host?.querySelector('[data-testid="med-status"]');
  if (status) status.textContent = tileLine(app, x, y);
  return n;
}

function render(app: App): void {
  const host = st.host;
  const g = app.game;
  if (!host || !g) return;
  const b = st.brush;
  const needsValue = b.kind === 'terrain' || b.kind === 'special' || b.kind === 'improvement';
  const starts = mapStarts(g).length;
  host.innerHTML = `
    ${app.modalTitlebar('Map Editor', `${g.map.width}×${g.map.height}${g.map.wrap ? ' · round' : ' · flat'}`, 'med-close')}
    <div class="med__body">
      <div class="med__tools" role="radiogroup" aria-label="Brush">
        ${TOOLS.map((t) => `<button type="button" class="med__tool${t.kind === b.kind ? ' is-on' : ''}" role="radio" aria-checked="${t.kind === b.kind}" data-kind="${t.kind}" data-testid="med-tool-${t.kind}">${esc(t.label)}</button>`).join('')}
      </div>
      <div class="med__row">
        ${
          needsValue
            ? `<select name="med-value" data-testid="med-value" aria-label="Brush value">${valueOptions(b.kind, b.value)}</select>`
            : `<div class="med__seg" role="group" aria-label="Add or erase"><button type="button" class="med__segbtn${b.on !== false ? ' is-on' : ''}" data-testid="med-add" aria-pressed="${b.on !== false}">${glyph('plus')}Add</button><button type="button" class="med__segbtn${b.on === false ? ' is-on' : ''}" data-testid="med-erase" aria-pressed="${b.on === false}">${glyph('minus')}Erase</button></div>`
        }
        <div class="med__seg" role="group" aria-label="Brush size"><button type="button" class="med__segbtn${b.size !== 3 ? ' is-on' : ''}" data-testid="med-size-1" aria-pressed="${b.size !== 3}">1 tile</button><button type="button" class="med__segbtn${b.size === 3 ? ' is-on' : ''}" data-testid="med-size-3" aria-pressed="${b.size === 3}">3×3</button></div>
      </div>
      <div class="med__row">
        <div class="med__seg" role="group" aria-label="Pointer"><button type="button" class="med__segbtn${!st.pan ? ' is-on' : ''}" data-testid="med-paint" aria-pressed="${!st.pan}">${glyph('build')}Paint</button><button type="button" class="med__segbtn${st.pan ? ' is-on' : ''}" data-testid="med-pan" aria-pressed="${st.pan}">${glyph('map')}Move map</button></div>
        <span class="med__meta">${starts} start${starts === 1 ? '' : 's'}</span>
      </div>
      <p class="med__status" data-testid="med-status" aria-live="polite">${st.lastTile ? esc(tileLine(app, st.lastTile.x, st.lastTile.y)) : b.kind === 'start' ? 'Click land to place a start position (Civ order: yours first).' : 'Click or drag on the map to paint.'}</p>
      <div class="med__foot">
        <button type="button" class="btn btn--sm btn--ghost" data-testid="med-reveal">Reveal map</button>
        <span class="spacer"></span>
        <button type="button" class="btn btn--sm btn--secondary" data-testid="med-save">${glyph('save')}Save Map</button>
        <button type="button" class="btn btn--sm btn--primary" data-testid="med-done">Done</button>
      </div>
    </div>`;
  const on = (id: string, fn: () => void) =>
    host.querySelector(`[data-testid="${id}"]`)?.addEventListener('click', () => {
      sfxUiClick();
      fn();
    });
  host.querySelectorAll<HTMLElement>('[data-kind]').forEach((el) =>
    el.addEventListener('click', () => {
      sfxUiClick();
      const kind = el.dataset.kind as BrushKind;
      st.brush = { kind, value: defaultValue(kind), on: true, size: st.brush.size };
      render(app);
    })
  );
  host.querySelector<HTMLSelectElement>('[data-testid="med-value"]')?.addEventListener('change', (e) => {
    st.brush.value = (e.target as HTMLSelectElement).value;
  });
  on('med-add', () => ((st.brush.on = true), render(app)));
  on('med-erase', () => ((st.brush.on = false), render(app)));
  on('med-size-1', () => ((st.brush.size = 1), render(app)));
  on('med-size-3', () => ((st.brush.size = 3), render(app)));
  on('med-paint', () => ((st.pan = false), render(app)));
  on('med-pan', () => ((st.pan = true), render(app)));
  on('med-reveal', () => {
    cheatRevealMap(app);
    refreshMap(app);
  });
  on('med-save', () => exportWorldFile(app, { map: true }));
  on('med-done', () => closeMapEditor(app));
  on('med-close', () => closeMapEditor(app));
}

/** Pointer capture at the app root: while painting, map canvas clicks paint instead. */
function attach(app: App): () => void {
  const root = app.root;
  const isCanvas = (e: Event) => e.target instanceof HTMLCanvasElement && e.target.id === 'map-canvas';
  const tileOf = (e: MouseEvent) => app.tileFromClient(e.clientX, e.clientY);
  const down = (e: PointerEvent) => {
    if (st.host && (!st.host.isConnected || app.game !== st.game)) {
      closeMapEditor(app);
      return;
    }
    if (!st.host || st.pan || !isCanvas(e) || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    st.painting = e.pointerId;
    st.last = '';
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
    const t = tileOf(e);
    if (t) {
      st.last = `${t.x},${t.y}`;
      paintAt(app, t.x, t.y);
    }
  };
  const move = (e: PointerEvent) => {
    if (!st.host || st.pan || !isCanvas(e)) return;
    if (st.painting !== e.pointerId) return;
    e.stopPropagation();
    const t = tileOf(e);
    if (!t || `${t.x},${t.y}` === st.last) return;
    st.last = `${t.x},${t.y}`;
    paintAt(app, t.x, t.y);
  };
  const up = (e: PointerEvent) => {
    if (!st.host || st.pan || !isCanvas(e)) return;
    e.stopPropagation();
    st.painting = null;
  };
  const swallow = (e: Event) => {
    if (!st.host || st.pan || !isCanvas(e)) return;
    e.stopPropagation();
    e.preventDefault();
  };
  root.addEventListener('pointerdown', down, true);
  root.addEventListener('pointermove', move, true);
  root.addEventListener('pointerup', up, true);
  root.addEventListener('pointercancel', up, true);
  for (const t of ['click', 'dblclick', 'contextmenu'] as const) root.addEventListener(t, swallow, true);
  return () => {
    root.removeEventListener('pointerdown', down, true);
    root.removeEventListener('pointermove', move, true);
    root.removeEventListener('pointerup', up, true);
    root.removeEventListener('pointercancel', up, true);
    for (const t of ['click', 'dblclick', 'contextmenu'] as const) root.removeEventListener(t, swallow, true);
  };
}

export function openMapEditor(app: App): void {
  const g = app.game;
  if (!g) return;
  if (!cheatActive(app)) {
    app.showToast('Turn on cheat mode (Ctrl+K) to edit the map.');
    return;
  }
  app.closeOverlayToMap();
  if (st.host) {
    render(app);
    return;
  }
  sfxUiOpenModal();
  const host = document.createElement('div');
  host.className = 'med modal';
  host.dataset.testid = 'map-editor';
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-label', 'Map Editor');
  (app.root.querySelector('#game') ?? app.root).appendChild(host);
  st.host = host;
  st.game = g;
  st.lastTile = null;
  st.pan = false;
  st.detach = attach(app);
  g.config.cheated = true;
  app.root.querySelector('#game')?.classList.add('med-on');
  render(app);
  refreshMap(app);
}

export function closeMapEditor(app: App): void {
  st.detach?.();
  st.detach = null;
  st.host?.remove();
  st.host = null;
  st.painting = null;
  app.root.querySelector('#game')?.classList.remove('med-on');
  if (app.renderer) app.renderer.paradropTargets = null;
  const g = app.game;
  // Cities whose squares were repainted re-pick their tiles.
  if (g) for (const c of g.cities) {
    ensureWorkedTiles(c, g.map);
    g.refreshCityMood(c);
  }
  app.miniDirty = true;
  app.requestRender();
  app.updateHUD();
}

/** Editor state for tests. */
export function mapEditorBrush(): Brush {
  return { ...st.brush };
}
export function setMapEditorBrush(b: Partial<Brush>): void {
  st.brush = { ...st.brush, ...b };
}
