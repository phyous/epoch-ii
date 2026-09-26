/**
 * Save extras (A4 SAVE-05/06, UI-07/10): named saves (any number), export to and
 * import from a JSON file, and the Quit flow with Save & Quit.
 */
import { formatYear } from '../game/year';
import type { App } from './app';
import { CIVS } from '../game/types';
import { writeSlot, readSlot, newNamedSlotKey, listSaves, type SaveMeta } from '../game/save';
import { confirmDialog } from './confirm';
import { sfxUiConfirm } from '../game/sound';

const FILE_FORMAT = 'epoch-ii-save';

/** Save the running game under a player-chosen name. Same name = overwrite that save. */
export function saveNamed(app: App, rawName: string): { ok: boolean; key?: string; error?: string } {
  const g = app.game;
  if (!g) return { ok: false, error: 'No game in progress.' };
  const name = rawName.trim().slice(0, 48) || defaultSaveName(app);
  const existing = listSaves().find((m) => m.kind === 'named' && (m.name ?? '').toLowerCase() === name.toLowerCase());
  const key = existing?.key ?? newNamedSlotKey();
  const r = writeSlot(key, g.serialize(), { ...g.saveMeta(), name });
  if (r.ok) sfxUiConfirm();
  return { ok: r.ok, key, error: r.error };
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
    meta = listSaves().find((m) => m.key === key);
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
    leader: CIVS[civId]?.leader ?? '',
    turn: data.turn ?? 0,
    year: data.year ?? 0,
    mapSize: data.config.mapSize ?? '',
    name: `Imported: ${name}`,
  });
  return r.ok ? { ok: true, key } : { ok: false, error: r.error ?? 'Could not store the save.' };
}

/** Open a file picker; on a valid save, store it and load it (asking first mid-game). */
export function pickImportFile(app: App, fromTitle: boolean, onStored?: () => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.dataset.testid = 'import-file-input';
  input.style.display = 'none';
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.remove();
    if (!f) return;
    const r = importSaveText(await f.text(), f.name);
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
    body: `Your game (turn ${g.turn}) will close. Save it first to continue later: Save &amp; Quit writes a named save${g.victory ? '' : ' and your quick save'}.`,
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
