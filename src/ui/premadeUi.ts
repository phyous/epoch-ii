/**
 * Premade worlds in the UI (A3 GEN-01 / MAP-16): Game ▸ Export World writes the current
 * world to a file; the title menu's "Start on Premade World" reads one (a world file, or
 * any exported saved game) and opens New Game on that terrain.
 */
import type { App } from './app';
import { CIVS } from '../game/types';
import type { GameMap } from '../game/map';
import { exportWorld, premadeError, type PremadeWorld } from '../game/premade';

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

/**
 * Game ▸ Save Map (SAVE-04 / CHT-17; formerly Export World): download the running game's
 * terrain, rivers, resources and map-editor start positions as a premade world file.
 * Title ▸ Start on Premade World loads it. Returns the file name.
 */
export function exportWorldFile(app: App, opts: { map?: boolean } = {}): string {
  const g = app.game;
  if (!g) return '';
  const scen = g.config.scenarioParams?.name;
  const name = scen || `${CIVS[g.config.playerCivId]?.adjective ?? 'Epoch'} world (${g.map.width}×${g.map.height})`;
  const w = exportWorld(g.map, name, g.config.mapStarts);
  const file = `epoch2-map-${g.map.width}x${g.map.height}-seed${g.config.seed}-t${g.turn}.json`;
  download(file, JSON.stringify(w));
  app.showToast(`${opts.map ? 'Map saved' : 'Saved map'}: ${file}`);
  return file;
}

/** Parse a world file — or take the world of an exported saved game. */
export function parseWorldText(text: string, filename = 'world.json'): { world?: PremadeWorld; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: 'That file is not readable (bad JSON).' };
  }
  const p = parsed as { kind?: string; format?: string; data?: { map?: GameMap }; map?: GameMap };
  if (p && p.kind === 'epoch-world') {
    const err = premadeError(p);
    return err ? { error: err } : { world: p as PremadeWorld };
  }
  const map = p?.format === 'epoch-ii-save' ? p.data?.map : p?.map;
  if (map && Array.isArray(map.tiles) && map.width && map.height) {
    const w = exportWorld(map, filename.replace(/\.json$/i, ''));
    const err = premadeError(w);
    return err ? { error: err } : { world: w };
  }
  return { error: 'That file is neither an Epoch II world nor a saved game.' };
}

/** Title ▸ Start on Premade World: pick a file, then open New Game on it. */
export function pickWorldFile(app: App, onWorld: (w: PremadeWorld) => void): void {
  document.getElementById('world-file-input')?.remove();
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.dataset.testid = 'world-file-input';
  input.id = 'world-file-input';
  input.name = 'world-file-input';
  input.setAttribute('aria-label', 'Premade world file');
  input.style.display = 'none';
  input.addEventListener('cancel', () => input.remove());
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.remove();
    if (!f) return;
    const r = parseWorldText(await f.text(), f.name);
    if (!r.world) {
      app.showToast(r.error ?? 'Could not read that world.');
      return;
    }
    onWorld(r.world);
  });
  document.body.appendChild(input);
  input.click();
}
