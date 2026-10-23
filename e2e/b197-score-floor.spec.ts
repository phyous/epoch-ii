import { test, expect, type Page, type Locator } from '@playwright/test';
import { asMainGame } from './b176-helpers';

/**
 * SCORE-FLOOR-LINE (b197): Civ II never shows a negative score, so the Total is floored at 0
 * while Barbarians can be −50 ("Villages only"). The breakdown must still add up: the floor
 * is shown as its own line, on the Civ Score advisor and the end screen.
 */
async function sumOf(table: Locator): Promise<number> {
  const pts = await table.locator('tbody [data-testid^="score-row-"] .score-pts').allTextContents();
  return pts.reduce((a, t) => a + Number(t.replace('+', '').replace('−', '-')), 0);
}

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await asMainGame(page);
  await page.evaluate(() => { (window as any).__epochGame.config.barbarians = 'off'; });
}

test.describe('b197 score breakdown adds up', () => {
  test('Civ Score advisor: Barbarians −50 with a floored Total of 0 shows the floor line', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => (window as any).__epochApp.showAdvisors('score'));
    const table = page.locator('[data-testid="score-tab"] [data-testid="score-table"]');
    await expect(table).toBeVisible();
    await expect(table.getByTestId('score-row-barbarians').locator('.score-pts')).toHaveText('-50');
    const total = Number(await table.getByTestId('score-total').textContent());
    expect(total).toBe(0);
    await expect(table.getByTestId('score-row-floor')).toBeVisible();
    expect(await sumOf(table)).toBe(total);
  });

  test('end screen: the lines add up to the final score of 0', async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page);
    await page.evaluate(() => {
      const w = window as any;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId !== pid && c.civId !== 19);
      if (!cap.buildings.includes('palace')) cap.buildings.push('palace');
      const civ = g.civs[cap.civId];
      civ.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn - 5, arrivalTurn: g.turn + 1, successAtLaunch: 1, launchCityId: cap.id };
      w.__epochApp.hideOverlay();
      for (const u of g.units.filter((x: any) => x.civId === pid)) u.movesLeft = 0;
      w.__epochApp.doEndTurnNow();
    });
    await expect(page.getByTestId('defeat-screen')).toBeVisible({ timeout: 60_000 });
    const table = page.locator('[data-testid="end-score-details"] [data-testid="score-table"]');
    await table.scrollIntoViewIfNeeded();
    const final = Number(await page.getByTestId('end-final-score').textContent());
    expect(Number(await table.getByTestId('score-total').textContent())).toBe(final);
    expect(final).toBe(0);
    expect(await sumOf(table)).toBe(final);
  });
});
