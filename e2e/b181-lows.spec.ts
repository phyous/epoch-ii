import { test, expect } from '@playwright/test';
import type { W } from './b176-helpers';

const quiet = () => {
  localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
  localStorage.setItem('epoch-ii-coach-dismissed', '1');
  localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  localStorage.setItem('epoch-ii-lp-hint', '9');
};
async function arena(page: import('@playwright/test').Page) {
  await page.addInitScript(quiet);
  await page.goto('/?scenario=arena');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

test('SENTRY-RESENTRY-NO-WAKE: a Warrior re-sentried beside garrisoned Thebes wakes again (arena)', async ({ page }) => {
  await arena(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.name === 'Thebes');
    let spot: number[] | null = null;
    for (let dx = -1; dx <= 1 && !spot; dx++) for (let dy = -1; dy <= 1 && !spot; dy++) {
      const t = g.map.tiles[c.y + dy]?.[c.x + dx];
      if ((dx || dy) && t && t.terrain !== 'ocean' && !g.units.some((u: any) => u.x === c.x + dx && u.y === c.y + dy)) spot = [c.x + dx, c.y + dy];
    }
    const u = g.spawnUnit(p, 'warrior', spot![0], spot![1]);
    g.refreshVision();
    g.sentryUnit(u);
    const first = g.wakeSentriesNearEnemies(p).includes(u);
    g.sentryUnit(u); // the player posts it again (a later turn)
    const second = g.wakeSentriesNearEnemies(p).includes(u);
    return { garrisoned: g.units.some((o: any) => o.x === c.x && o.y === c.y && o.civId === c.civId), first, second };
  });
  expect(r).toEqual({ garrisoned: true, first: true, second: true });
});

test('DEATH-TOAST-NEAR-CITY: a loss far from any city says near the nearest known city, never a city unseen', async ({ page }) => {
  await arena(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const mine = g.cities.find((c: any) => c.civId === p);
    const theirs = g.cities.find((c: any) => c.civId !== p);
    // A tile 5+ from every city.
    let far: number[] | null = null;
    for (let y = 0; y < g.map.height && !far; y++) for (let x = 0; x < g.map.width && !far; x++) {
      if (g.cities.every((c: any) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) >= 5)) far = [x, y];
    }
    g.map.tiles[theirs.y][theirs.x].explored[p] = false;
    const hidden = g.combatPlaceLabel(theirs.x + 1, theirs.y);
    return { far: far ? g.combatPlaceLabel(far[0], far[1]) : 'none', hidden, mine: mine.name, theirs: theirs.name };
  });
  expect(r.far).toMatch(/^near \w+$/);
  expect(r.hidden).toBe(`near ${r.mine}`);
});

test('GOTO-ZOC-NO-ROUTE: a unit pinned by enemy zones of control near Thebes is told so, not "No route"; a free unit still routes in', async ({ page }) => {
  await arena(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const app = w.__epochApp;
    const p = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.name === 'Thebes');
    const free = (x: number, y: number) => { const t = g.map.tiles[y]?.[x]; return t && t.terrain !== 'ocean' && !g.unitsAt(x, y).length && !g.cityAt(x, y); };
    const zoc = g.enemyZocTiles(p);
    // The arena's front: (-4,3) from Thebes is boxed in by five enemy units (every step is
    // from one enemy-adjacent tile to another).
    const pin = [c.x - 4, c.y + 3];
    if (!free(pin[0], pin[1]) || !zoc.has(`${pin[0]},${pin[1]}`)) throw new Error('arena front changed');
    const goal = [c.x + 2, c.y - 2];
    const u = g.spawnUnit(p, 'warrior', pin[0], pin[1]);
    g.selectedUnitId = u.id;
    const toasts: string[] = [];
    const orig = app.showToast.bind(app);
    app.showToast = (m: string, ...rest: any[]) => { toasts.push(m); return orig(m, ...rest); };
    app.previewGotoTo(goal[0], goal[1]);
    const pinned = toasts.slice();
    // A free unit far west routes into Egyptian land at war.
    let far: number[] | null = null;
    for (let dx = -12; dx <= -8 && !far; dx++) for (let dy = -3; dy <= 3 && !far; dy++) if (free(c.x + dx, c.y + dy) && !zoc.has(`${c.x + dx},${c.y + dy}`)) far = [c.x + dx, c.y + dy];
    const v = g.spawnUnit(p, 'warrior', far![0], far![1]);
    return { pinned, routes: g.findUnitPath(v, goal[0], goal[1], { optimistic: true }).length > 0 };
  });
  expect(r.pinned.join(' | ')).toMatch(/zone of control/);
  expect(r.routes).toBe(true);
});

