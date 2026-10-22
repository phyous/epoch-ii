import { test, expect } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

/** b177-5 ruling: MOVE-ALL-NEXT-TO-DISBAND. */
test.describe('b177-5', () => {
  test('MOVE-ALL-NEXT-TO-DISBAND: Disband ends the More sheet after a divider, styled as danger', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const u = g.spawnUnit(p, 'warrior', city.x, city.y);
      g.spawnUnit(p, 'warrior', city.x, city.y);
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      w.__epochApp.renderActionBar();
    });
    await page.getByTestId('btn-sheet-more').click();
    const sheet = page.locator('[data-testid="action-sheet-more"]:not([hidden])');
    await expect(sheet).toBeVisible();
    const order = await sheet.locator('.act-sheet-grid > *').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.action ?? (e as HTMLElement).dataset.testid ?? ''));
    expect(order[order.length - 1]).toBe('disband');
    expect(order[order.length - 2]).toBe('act-sheet-divider');
    await expect(sheet.locator('[data-action="disband"]')).toHaveClass(/act-danger/);
  });
});
