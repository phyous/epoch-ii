/**
 * Game Options ▸ Always wait at end of turn (A3 GEN-21). On (the default) the turn only
 * ends when the player says so. Off: once every unit has orders, the turn ends by itself
 * after a short beat — but never while a window, prompt or picker is open.
 */
import type { App } from './app';
import { gamePref } from './reportPrefs';

let armedTurn = -1;
let timer: number | null = null;

function ready(app: App): boolean {
  const g = app.game;
  if (!g || g.gameOver || g.victory || app.screen !== 'playing') return false;
  if (!app.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden')) return false;
  if (app.root.querySelector('.confirm-layer, [data-testid="load-confirm"]')) return false;
  if (app.sciencePickerGate || app.productionPickerGate) return false;
  if ((g.pendingPrompts ?? []).length || (g.pendingDiplomacy ?? []).length) return false;
  const pid = g.config.playerCivId;
  if (!g.cities.some((c) => c.civId === pid)) return false;
  return app.playerMovableUnits().length === 0;
}

/** Called after each HUD refresh. */
export function maybeAutoEndTurn(app: App): void {
  const g = app.game;
  if (!g || gamePref('alwaysWait')) return;
  if (armedTurn === g.turn || timer !== null) return;
  if (!ready(app)) return;
  timer = window.setTimeout(() => {
    timer = null;
    if (!app.game || app.game !== g || gamePref('alwaysWait') || !ready(app)) return;
    armedTurn = g.turn;
    app.doEndTurn();
  }, 900);
}
