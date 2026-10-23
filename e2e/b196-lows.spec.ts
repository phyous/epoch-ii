import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';

const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b182-3-end.export.json.gz', import.meta.url)));

async function importEnd(page: Page): Promise<void> {
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => (window as any).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'b182-3-end.json', mimeType: 'application/json', buffer: SAVE });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction(() => (window as any).__epochGame?.turn === 80);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
}

test.describe('b196 #160 follow-ups', () => {
  test('RESEARCH-COST-TEXT: the Research tree writes costs as "N beakers · T turns" (nodes, tooltip, detail)', async ({ page }) => {
    await importEnd(page);
    const r = await page.evaluate(() => {
      const a = (window as any).__epochApp;
      const g = (window as any).__epochGame;
      a.techSelectedId = g.playerCiv.researching;
      a.showTech();
      const node = document.querySelector('.tech-node.tech-researching .tech-node-meta, .tech-node.tech-available .tech-node-meta') as HTMLElement;
      const el = node.closest('.tech-node') as HTMLElement;
      return { meta: node.textContent!.trim(), title: el.title.split('\n')[1], detail: document.querySelector('[data-testid="tech-detail-cost"]')?.textContent?.trim() ?? '' };
    });
    expect(r.meta, JSON.stringify(r)).toMatch(/^\d+ beakers · (\d+ turns?|∞ turns)$/);
    expect(r.title).toMatch(/^Cost \d+ beakers · /);
    expect(r.detail).toMatch(/^Cost \d+ beakers · /);
  });

  test('END-PLAYER-TURN (b197): Menu ▸ End Turn ends the turn with 3 units still waiting, without a "need orders" toast', async ({ page }) => {
    await importEnd(page);
    const na = await page.evaluate(() => (window as any).__epochApp.nextAction());
    expect(na.state).toBe('unit');
    expect(na.count).toBe(3);
    // A real blocker (an open modal) still stops it.
    await page.evaluate(() => { const a = (window as any).__epochApp; a.showSaves(); a.menuEndTurn(); });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as any).__epochGame.turn)).toBe(80);
    await page.evaluate(() => (window as any).__epochApp.hideOverlay());
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('menu-endturn').click();
    await page.waitForFunction(() => (window as any).__epochGame.turn === 81, null, { timeout: 30_000 });
    await expect(page.getByTestId('ui-toast').filter({ hasText: 'need orders' })).toHaveCount(0);
  });
});
