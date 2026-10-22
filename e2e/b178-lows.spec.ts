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
