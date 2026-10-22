import { test, expect } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

/** b177-5 rulings: MOVE-ALL-NEXT-TO-DISBAND, GOTO-WATER-BOARD-HINT, PROD-PENALTY-CLOSES-CITY. */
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

  test('GOTO-WATER-BOARD-HINT: a land Goto refused across water names the ship nearby', async ({ page }) => {
    await tiny(page);
    const msg = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      for (const row of g.map.tiles) for (const t of row) t.explored[pid] = true;
      const c = g.cities.find((x: any) => x.civId === pid);
      const u = g.spawnUnit(pid, 'warrior', c.x, c.y);
      g.spawnUnit(pid, 'trireme', c.x, c.y);
      // A land tile cut off by water.
      for (let y = 2; y < g.map.height - 2; y++)
        for (let x = 2; x < g.map.width - 2; x++) {
          if (Math.max(Math.abs(x - c.x), Math.abs(y - c.y)) < 5) continue;
          if (g.map.tiles[y][x].terrain === 'ocean' || g.cityAt(x, y) || g.unitsAt(x, y).length) continue;
          let ok = true;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && (g.cityAt(x + dx, y + dy) || g.unitsAt(x + dx, y + dy).length)) ok = false;
          if (!ok) continue;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) g.map.tiles[y + dy][x + dx].terrain = 'ocean';
          g.statusMessage = '';
          g.setGoto(u, x, y);
          return g.statusMessage;
        }
      return null;
    });
    test.skip(msg === null, 'no tile to cut off');
    expect(msg).toMatch(/Move onto the Trireme at \(\d+, \d+\) to board/);
  });

  test('PROD-PENALTY-CLOSES-CITY: the city screen stays open after the change-production penalty dialog', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.production = 'warrior';
      c.shields = 10;
      c.shieldCat = 'unit';
      c.preSwitchShields = null;
      c.buildings = c.buildings.filter((b: string) => b !== 'barracks');
      g.selectedCityId = c.id;
      w.__epochApp.cityCatalog = true;
      w.__epochApp.cityProdTab = 'buildings';
      w.__epochApp.showCity();
    });
    for (const choice of ['yes', 'no'] as const) {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
        c.production = 'warrior'; c.shields = 10; c.shieldCat = 'unit'; c.preSwitchShields = null;
        w.__epochApp.cityCatalog = true;
        w.__epochApp.cityProdTab = 'buildings';
        w.__epochApp.showCity();
      });
      await page.locator('[data-testid="prod-list"] [data-prod="barracks"]').first().click();
      await page.getByTestId(`prod-switch-confirm-${choice}`).click();
      await page.waitForTimeout(300);
      await expect(page.getByTestId('city-modal')).toBeVisible();
    }
  });
});
