import { test, expect } from '@playwright/test';
import { tiny, headless, asMainGame, type W } from './b176-helpers';

/**
 * b198 lows: ADVISOR-SCIENCE-BEAKERS, LOAD-CONFIRM-TURN-BLANK, SCIENCE-ADVISOR-PHONE,
 * GOTO-NEAR-WRONG-CITY.
 */
test.describe('b198 lows', () => {
  test('ADVISOR-SCIENCE-BEAKERS: the overview Science card writes "N beakers · T turns", not "(48/130)" and "9t"', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      if (!g.playerCiv.researching) g.playerCiv.researching = 'alphabet';
      g.playerCiv.researchProgress = 3;
      (window as unknown as W).__epochApp.showAdvisors('overview');
    });
    const card = page.getByTestId('advisor-science');
    await expect(card).toBeVisible();
    await expect(card).toContainText(/Researching: .+ \(3\/\d+ beakers\)/);
    const kpi = card.locator('.kpi-v').nth(1);
    await expect(kpi).toHaveText(/^\d+ beakers? left · (\d+ turns?|∞ turns)$/);
    await expect(card).not.toContainText(/\d+t\b/);
  });

  test('LOAD-CONFIRM-TURN-BLANK: a missing or 0 turn is not printed as "(turn , 4000 BC)"', async ({ page }) => {
    await tiny(page);
    await asMainGame(page);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.save().ok)).toBe(true);
    for (const turn of [undefined, 0, 7]) {
      await page.evaluate((t) => {
        const w = window as unknown as W;
        (w.__epochGame as any).turn = t;
        w.__epochApp.requestLoad();
      }, turn);
      const p = page.getByTestId('load-confirm').locator('p').first();
      await expect(p).toBeVisible();
      const s = (await p.textContent())!;
      expect(s).not.toMatch(/turn\s*(,|\)|0\b|undefined|NaN)/);
      if (turn === 7) expect(s).toMatch(/\(turn 7, /);
      else expect(s).toMatch(/^The game in progress \([^,()]+\) will be replaced/);
      await page.getByTestId('load-confirm-no').click();
    }
  });

  test('SCIENCE-ADVISOR-PHONE: at 390px the menu has a Science Advisor entry that opens Science', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await tiny(page);
    await page.getByTestId('btn-menu').click();
    const item = page.getByTestId('drawer-group-advisors').getByRole('button', { name: 'Science Advisor' });
    await item.scrollIntoViewIfNeeded();
    await expect(item).toBeVisible();
    await expect(item).toContainText('Science Advisor');
    await item.click();
    await expect(page.locator('.tech-tree-modal, [data-testid="science-picker"]').first()).toBeVisible();
  });

  test('GOTO-NEAR-WRONG-CITY: "near X" names the closer of two cities at the same step count', () => {
    const { g, p } = headless();
    const a = g.cities.find((c) => c.civId === p)!;
    const tx = a.x, ty = a.y;
    const W = g.map.width;
    // Two known cities 3 steps away: one diagonal (listed first), one straight east.
    const diag = { ...a, id: 90001, name: 'Diagonia', x: (tx - 3 + W) % W, y: ty - 3 } as any;
    const east = { ...a, id: 90002, name: 'Eastholm', x: (tx + 3) % W, y: ty } as any;
    const keep = g.cities.slice();
    g.cities.length = 0;
    g.cities.push(diag, east);
    try {
      expect(g.combatPlaceLabel(tx, ty, a)).toBe('near Eastholm');
    } finally {
      g.cities.length = 0;
      g.cities.push(...keep);
    }
  });
});
