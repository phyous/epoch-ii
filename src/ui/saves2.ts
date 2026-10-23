/**
 * Save extras (A4 SAVE-05/06, UI-07/10): named saves (any number), export to and
 * import from a JSON file, and the Quit flow with Save & Quit.
 */
import { thumbMarkerAt } from './thumbMarkers';
import { formatYear } from '../game/year';
import type { App } from './app';
import { CIVS } from '../game/types';
import { writeSlot, readSlot, readThumb, newNamedSlotKey, listSaves, savedLeaderName, type SaveMeta } from '../game/save';
import { confirmDialog } from './confirm';
import { sfxUiConfirm } from '../game/sound';

const FILE_FORMAT = 'epoch-ii-save';

/** Thumbnail frame in CSS px (3:2). The card shows it at 120x80 (96x64 on phones). */
export const THUMB_W = 120;
export const THUMB_H = 80;
/**
 * THUMB-HALF-SIZE: stored at 90x60 (0.75x of the card), smoothed up by the card's CSS.
 * Measured: a T421 late game 180x120 webp q0.5 = 3,079 chars, 90x60 = 1,535 (-50%); QA's
 * prod thumbnails averaged 3.6K chars, 27% of the store. Saves written before this are
 * re-encoded in the background (thumbShrink.ts).
 */
const THUMB_SCALE = 0.75;
/** Stored thumbnail size; mirrored by thumbShrink.ts. */
export const THUMB_STORE_W = Math.round(THUMB_W * THUMB_SCALE);
export const THUMB_STORE_H = Math.round(THUMB_H * THUMB_SCALE);
/**
 * SAVE-STORAGE-FULL: thumbnails count against the quota. 90x60 webp q0.5 is ~0.8K (early
 * game) to ~2.5K chars (a crowded long game); the jpeg fallback (Safari) ~1.1K to 2.8K.
 * Anything above this cap tries a lower quality, then stores no picture.
 */
const THUMB_MAX = 3000;

/**
 * Minimap thumbnail of the running game for the Save/Load cards: the explored part of the
 * world, framed at 3:2 on abyss, as a small webp (jpeg where webp is unavailable) data URL
 * of at most ~5K chars. Registered with save.ts by the App so every save path gets one.
 */
export function saveThumbnail(app: App): string | undefined {
  const g = app.game;
  const r = app.renderer;
  if (!g || !r || typeof document === 'undefined') return undefined;
  const W = g.map.width;
  const H = g.map.height;
  const pid = g.config.playerCivId;
  const px = 4;
  const full = document.createElement('canvas');
  full.width = W * px;
  full.height = H * px;
  let off = 0;
  try {
    off = r.renderMinimap(g, full, { thumb: true }) || 0;
  } catch {
    return undefined;
  }
  // THUMB-MARKERS-IGNORE-WRAP-ROTATION: on round maps the minimap is drawn rotated (capital
  // mid-picture), so the crop box and the city markers both work in rotated columns.
  const mx = (x: number) => (((x - off) % W) + W) % W;
  // THUMB-MOSTLY-BLACK: frame the player's home, not every explored tile. A ship's trail
  // along a coast (b176, T136+) explored a one-tile strip round the whole world, the box
  // grew to the full map and the island shrank to a dot on black. Only explored tiles within
  // HOME_R of the player's cities (units when there are none) are framed; all of them only
  // when nothing is near.
  const HOME_R = 10;
  const anchors: { x: number; y: number }[] = g.cities.filter((c) => c.civId === pid);
  if (!anchors.length) anchors.push(...g.units.filter((u) => u.civId === pid));
  const near = (x: number, y: number) =>
    anchors.some((a) => {
      let dx = Math.abs(a.x - x);
      if (g.map.wrap) dx = Math.min(dx, W - dx);
      return dx <= HOME_R && Math.abs(a.y - y) <= HOME_R;
    });
  const frame = (homeOnly: boolean) => {
    let x0 = W;
    let y0 = H;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < H; y++) {
      const row = g.map.tiles[y];
      if (!row) continue;
      for (let x = 0; x < W; x++) {
        if (!row[x]?.explored[pid]) continue;
        if (homeOnly && !near(x, y)) continue;
        const rx = mx(x);
        if (rx < x0) x0 = rx;
        if (rx > x1) x1 = rx;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    return { x0, y0, x1, y1 };
  };
  let box = anchors.length ? frame(true) : frame(false);
  if (box.x1 < 0) box = frame(false);
  const { x0, y0, x1, y1 } = box;
  if (x1 < 0) return undefined;
  // Pad the explored box, then grow it to the card's 3:2 aspect (clamped to the map).
  const pad = 2;
  let sx = Math.max(0, x0 - pad);
  let sy = Math.max(0, y0 - pad);
  let sw = Math.min(W, x1 + pad + 1) - sx;
  let sh = Math.min(H, y1 + pad + 1) - sy;
  const aspect = THUMB_W / THUMB_H;
  if (sw / sh < aspect) {
    const want = Math.min(W, Math.ceil(sh * aspect));
    sx = Math.max(0, Math.min(W - want, sx - Math.floor((want - sw) / 2)));
    sw = want;
  } else {
    const want = Math.min(H, Math.ceil(sw / aspect));
    sy = Math.max(0, Math.min(H - want, sy - Math.floor((want - sh) / 2)));
    sh = want;
  }
  const out = document.createElement('canvas');
  out.width = THUMB_STORE_W;
  out.height = THUMB_STORE_H;
  const ctx = out.getContext('2d');
  if (!ctx) return undefined;
  ctx.fillStyle = '#0a0f16';
  ctx.fillRect(0, 0, out.width, out.height);
  // THUMB-HALF-SIZE: ~1 px per tile now, so the 4 px/tile minimap is averaged down
  // (nearest-neighbour would drop whole tiles and coastlines).
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const k = Math.min(out.width / sw, out.height / sh);
  const dw = sw * k;
  const dh = sh * k;
  const ox = (out.width - dw) / 2;
  const oy = (out.height - dh) / 2;
  ctx.drawImage(full, sx * px, sy * px, sw * px, sh * px, ox, oy, dw, dh);
  drawThumbCityMarkers(ctx, g, { sx, sy, sw, sh, ox, oy, k, mx });
  for (const q of [0.5, 0.4, 0.3]) {
    let url = out.toDataURL('image/webp', q);
    if (!url.startsWith('data:image/webp')) url = out.toDataURL('image/jpeg', q);
    if (url.length <= THUMB_MAX) return url;
  }
  return undefined;
}

/**
 * THUMB-HALF-SIZE-SOFT: at 90x60 the minimap's city icons blur away, so the player's cities
 * are drawn again on top of the downscaled picture, crisp: a 2x2 dot in the civ colour, and the
 * capital (Palace) as a gold ringed dot with a thin dark outline.
 */
function drawThumbCityMarkers(
  ctx: CanvasRenderingContext2D,
  g: NonNullable<App['game']>,
  f: { sx: number; sy: number; sw: number; sh: number; ox: number; oy: number; k: number; mx: (x: number) => number }
): void {
  const pid = g.config.playerCivId;
  const color = CIVS[pid]?.color ?? '#f0e6c8';
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const mine = g.cities.filter((c) => c.civId === pid && f.mx(c.x) >= f.sx && f.mx(c.x) < f.sx + f.sw && c.y >= f.sy && c.y < f.sy + f.sh);
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const at = (c: { x: number; y: number }, half = 1) => thumbMarkerAt(f, W, H, c, half);
  const capital = mine.find((c) => c.buildings.includes('palace')) ?? null;
  for (const c of mine) {
    if (c === capital) continue;
    // No dark backing: an empire's cities sit ~2 px apart here, and backings would merge
    // into one dark blot over the player's land.
    const [x, y] = at(c);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 2, 2);
  }
  if (capital) {
    // A ringed dot: a gold ring (6 px, corners cut) with a dark centre, on a dark outline.
    // At 90x60 a 5-point star is a blob; the ring reads as "capital", unlike a gold square.
    const [x, y] = at(capital, 2);
    ctx.fillStyle = 'rgba(6, 8, 12, 0.85)';
    ctx.fillRect(x - 1, y - 2, 6, 8);
    ctx.fillRect(x - 2, y - 1, 8, 6);
    ctx.fillStyle = '#ffd34d';
    ctx.fillRect(x, y - 1, 4, 6);
    ctx.fillRect(x - 1, y, 6, 4);
    ctx.fillStyle = '#140f08';
    ctx.fillRect(x + 1, y + 1, 2, 2);
  }
  ctx.restore();
}

/**
 * SAVE-OVERWRITE-UNCONFIRMED (b201): the named save a typed name would replace, if any
 * (same rule as saveNamed: trimmed, case-insensitive), so the form can ask first.
 */
export function namedSaveFor(app: App, rawName: string): string | null {
  const name = rawName.trim().slice(0, 48) || defaultSaveName(app);
  const existing = listSaves().find((m) => m.kind === 'named' && (m.name ?? '').toLowerCase() === name.toLowerCase());
  return existing ? (existing.name ?? name) : null;
}

/** Save the running game under a player-chosen name. Same name = overwrite that save. */
export function saveNamed(app: App, rawName: string): { ok: boolean; key?: string; error?: string; evicted?: string[] } {
  const g = app.game;
  if (!g) return { ok: false, error: 'No game in progress.' };
  const name = rawName.trim().slice(0, 48) || defaultSaveName(app);
  const existing = listSaves().find((m) => m.kind === 'named' && (m.name ?? '').toLowerCase() === name.toLowerCase());
  const key = existing?.key ?? newNamedSlotKey();
  const r = writeSlot(key, g.serialize(), { ...g.saveMeta(), name });
  if (r.ok) sfxUiConfirm();
  return { ok: r.ok, key, error: r.error, evicted: r.evicted };
}

/**
 * NAMED-SAVE-EVICTS-AUTOSAVE-SILENTLY: what a successful save cost, for its toast
 * ("" when nothing was removed).
 */
export function evictedNote(evicted?: string[]): string {
  const n = evicted?.length ?? 0;
  if (!n) return '';
  return n === 1 ? ' — storage was full, so an old autosave was removed.' : ` — storage was full, so ${n} old autosaves were removed.`;
}

export function defaultSaveName(app: App): string {
  const g = app.game;
  if (!g) return 'My game';
  const civ = CIVS[g.config.playerCivId]?.name ?? 'Civ';
  const y = formatYear(g.year);
  return `${civ} ${y}`;
}

function download(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 500);
}

function fileSafe(s: string): string {
  return s.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'save';
}

/** Build the export payload for a slot (or the running game when `key` is null). */
export function exportPayload(app: App, key: string | null): { filename: string; text: string } | null {
  const g = app.game;
  let data: unknown;
  let meta: Partial<SaveMeta> | undefined;
  if (key) {
    data = readSlot<unknown>(key);
    const m = listSaves().find((x) => x.key === key);
    meta = m ? { ...m, thumb: readThumb(key, m) } : undefined;
  } else if (g) {
    data = g.serialize();
    meta = { ...g.saveMeta(), name: defaultSaveName(app) };
  }
  if (!data) return null;
  const civ = CIVS[meta?.civId ?? 0]?.name ?? 'epoch';
  const name = meta?.name || `${civ}-turn-${meta?.turn ?? 0}`;
  const text = JSON.stringify({ format: FILE_FORMAT, version: 1, exported: new Date().toISOString(), meta, data });
  return { filename: `epoch2-${fileSafe(name)}.json`, text };
}

export function exportSave(app: App, key: string | null): boolean {
  const p = exportPayload(app, key);
  if (!p) {
    app.showToast('Nothing to export');
    return false;
  }
  download(p.filename, p.text);
  app.showToast(`Exported ${p.filename}`);
  return true;
}

/**
 * Import a save file's text into a new named slot. Accepts our export wrapper or a raw
 * save object. Returns the slot key, or an error for the UI.
 */
export function importSaveText(text: string, filename = 'save.json'): { ok: boolean; key?: string; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file is not a readable save (bad JSON).' };
  }
  const wrap = parsed as { format?: string; data?: unknown; meta?: Partial<SaveMeta> };
  const data = (wrap && wrap.format === FILE_FORMAT ? wrap.data : parsed) as {
    config?: { playerCivId?: number; mapSize?: string };
    map?: unknown;
    turn?: number;
    year?: number;
    civs?: unknown[];
  };
  if (!data || typeof data !== 'object' || !data.config || !data.map || !Array.isArray(data.civs)) {
    return { ok: false, error: 'That file is not an Epoch II save.' };
  }
  const civId = data.config.playerCivId ?? 0;
  const name = (wrap?.meta?.name || filename.replace(/\.json$/i, '')).slice(0, 48);
  const key = newNamedSlotKey();
  const r = writeSlot(key, data, {
    civId,
    civName: CIVS[civId]?.name ?? '',
    leader: savedLeaderName(data, civId),
    turn: data.turn ?? 0,
    year: data.year ?? 0,
    mapSize: data.config.mapSize ?? '',
    name: `Imported: ${name}`,
    // Keep the exported thumbnail; never stamp the running game's map onto an import.
    thumb: typeof wrap?.meta?.thumb === 'string' ? wrap.meta.thumb : '',
  });
  return r.ok ? { ok: true, key } : { ok: false, error: r.error ?? 'Could not store the save.' };
}

/**
 * IMPORT-DOUBLE (b202): one file pick imports once. A repeated change event on the picker,
 * or a second picker opened by a doubled click whose dialog returns the same file, reuses
 * the slot the first import made instead of writing a second "Imported:" save.
 */
let lastImport: { sig: string; at: number; key?: string; pending: boolean } | null = null;
const IMPORT_DEDUPE_MS = 8000;

/** Open a file picker; on a valid save, store it and load it (asking first mid-game). */
export function pickImportFile(app: App, fromTitle: boolean, onStored?: () => void): void {
  // FORM-FIELD-IMPORT-INPUT-NO-NAME: an on-demand field still needs an id/name (Chrome's
  // form-field check ignores aria-label). A picker left behind by a cancelled dialog (no
  // change event) is replaced, so the id stays unique.
  document.getElementById('import-file-input')?.remove();
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.dataset.testid = 'import-file-input';
  input.id = 'import-file-input';
  input.name = 'import-file-input';
  input.setAttribute('aria-label', 'Saved game file');
  input.style.display = 'none';
  let handled = false;
  input.addEventListener('change', async () => {
    if (handled) return;
    const f = input.files?.[0];
    input.remove();
    if (!f) return;
    handled = true;
    const sig = `${f.name}|${f.size}|${f.lastModified}`;
    const now = Date.now();
    if (lastImport && lastImport.sig === sig && (lastImport.pending || now - lastImport.at < IMPORT_DEDUPE_MS)) {
      // IMPORT-DEDUPE-GAP (b203): a skipped duplicate says so.
      app.showToast('Already imported');
      return;
    }
    lastImport = { sig, at: now, pending: true };
    const r = importSaveText(await f.text(), f.name);
    // Only a successful import is remembered: a bad file picked again is read again.
    lastImport = r.ok ? { sig, at: Date.now(), key: r.key, pending: false } : null;
    if (!r.ok) {
      app.showToast(r.error ?? 'Import failed');
      return;
    }
    onStored?.();
    if (fromTitle || !app.game) app.loadFromSlot(r.key);
    else app.requestLoad(r.key);
  });
  document.body.appendChild(input);
  input.click();
}

/** Game ▸ Quit (Ctrl+Q): Cancel / Save & Quit / Quit without saving. */
export function quitFlow(app: App): void {
  const g = app.game;
  if (!g) return;
  const toTitle = () => {
    cancelAnimationFrame(app.raf);
    app.hideOverlay();
    app.game = null;
    app.showTitle();
  };
  void confirmDialog(app, {
    title: 'Quit to title?',
    body: `Your game${Number(g.turn) >= 1 ? ` (turn ${Math.floor(Number(g.turn))})` : ''} will close. Save it first to continue later: Save &amp; Quit writes a named save${g.victory ? '' : ' and your quick save'}.`,
    cancelLabel: 'Keep playing',
    confirmLabel: 'Quit without saving',
    danger: true,
    testId: 'quit-confirm',
    extra: [
      {
        label: 'Save &amp; Quit',
        testId: 'quit-confirm-save',
        primary: true,
        run: () => {
          const r = saveNamed(app, defaultSaveName(app));
          if (!r.ok) {
            app.showToast(r.error ?? 'Save failed; game not closed');
            return;
          }
          try {
            g.save();
          } catch {
            /* named save already written */
          }
          toTitle();
        },
      },
    ],
  }).then((ok) => {
    if (ok) toTitle();
  });
}
