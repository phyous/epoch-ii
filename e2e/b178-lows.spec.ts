import { test, expect } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

/** b178 lows. */
test('SETTLER-SENTRY-390: a Settler has Sentry on the main bar at 390', async ({ page }) => {
  await tiny(page, { phone: true });
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid);
    const u = g.spawnUnit(pid, 'settler', c.x + 1, c.y);
    g.selectedUnitId = u.id;
    w.__epochApp.updateHUD();
  });
  await expect(page.getByTestId('btn-sentry')).toBeVisible();
  await expect(page.getByTestId('btn-goto')).toBeVisible();
});

test('FORTIFY-WAKE-EVERY-TURN / NEXT-UNIT-REPROMPT: a fortified unit in the field holds its post (Civ II wakes sentries only)', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    const tt = g.map.tiles;
    const tile = (x: number, y: number) => (Array.isArray(tt[0]) ? tt[y]?.[x] : tt[y * g.map.width + x]);
    const land = (x: number, y: number) => {
      const t = tile(x, y);
      return t && !['ocean', 'deep_ocean', 'sea', 'lake'].includes(t.terrain) && !g.cityAt(x, y) && !g.unitsAt(x, y).length;
    };
    let a: any = null;
    const nb: any[] = [];
    outer: for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const x = city.x + dx, y = city.y + dy;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 2 || !land(x, y)) continue;
        const ns = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]].map(([ex, ey]) => ({ x: x + ex, y: y + ey })).filter((s) => land(s.x, s.y));
        if (ns.length >= 2) { a = { x, y }; nb.push(...ns); break outer; }
      }
    const sp = g.spawnUnit(p, 'spearman', a.x, a.y);
    const foe = g.spawnUnit(19, 'legion', nb[0].x, nb[0].y);
    for (const s of [a, ...nb]) { tile(s.x, s.y).visible[p] = true; tile(s.x, s.y).explored[p] = true; }
    sp.fortified = true; sp.orders = 'fortify';
    let woke = 0;
    let reprompt = 0;
    for (let i = 0; i < 4; i++) {
      const s = nb[i % 2];
      foe.x = s.x; foe.y = s.y;
      g.resetUnitMoves(sp, false);
      woke += g.wakeSentriesNearEnemies(p).length;
      if (g.unitNeedsOrders(sp)) reprompt++;
    }
    return { woke, reprompt, fortified: sp.fortified, orders: sp.orders };
  });
  expect(r).toEqual({ woke: 0, reprompt: 0, fortified: true, orders: 'fortify' });
});
