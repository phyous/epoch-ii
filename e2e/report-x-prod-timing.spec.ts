import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/**
 * REPORT-X-CLICKTHROUGH on prod (~1 in 12 closes after #140), against the production bundle
 * (preview serves dist) at 1920x1080 with human timing: a pointer that travels to the X, a
 * 50–300 ms press, the report sliding in / re-rendering / fading under it, CPU throttled 4x.
 */
const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b176-30-end.export.json.gz', import.meta.url)));

async function importSave(page: Page): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'b176-30-end.export.json', mimeType: 'application/json', buffer: SAVE });
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn > 130, null, { timeout: 30_000 });
  for (let i = 0; i < 3; i++) {
    const y = page.locator('[data-testid$="-yes"]').first();
    if (await y.count()) await y.click().catch(() => {});
  }
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
}

const show = (page: Page, n: number) =>
  page.evaluate((n) => {
    const a = (window as unknown as W).__epochApp;
    const g = (window as unknown as W).__epochGame;
    const lines = Array.from({ length: n }, (_, i) => ({ turn: g.turn, kind: 'city', text: `Uruk built Warriors ${i + 1}.`, cityId: g.cities.find((c: any) => c.civId === g.config.playerCivId)?.id }));
    a.showTurnReport(lines, g.turn);
  }, n);

for (const how of ['slides in under the pointer', 'slow press while it re-renders', 'slow press while it re-renders shorter', 'game hides it mid-press'] as const) {
  test(`1920 prod bundle, CPU 4x: a human press on the turn report X never reaches the map (${how})`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await importSave(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp as any;
      const w = window as any;
      w.__mapTaps = [];
      for (const k of ['handleForeignTap', 'handleGotoTap', 'pressOwnTile', 'previewGotoTo', 'showTileInfo']) {
        const o = a[k].bind(a);
        a[k] = (...x: unknown[]) => { w.__mapTaps.push(k); return o(...x); };
      }
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.movesLeft > 0);
      g.selectedUnitId = u?.id ?? null;
    });
    // Where the X sits once the report has settled.
    await show(page, 6);
    await page.waitForTimeout(700);
    const b = (await page.getByTestId('btn-turn-report-close').boundingBox())!;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    await page.evaluate(() => (window as unknown as W).__epochApp.hideTurnReport(true));
    await page.mouse.move(cx - 300, cy + 200);
    await page.waitForTimeout(500);
    for (let round = 0; round < 6; round++) {
      await page.evaluate(() => ((window as any).__mapTaps = []));
      if (how === 'slides in under the pointer') {
        await show(page, 6);
        // The pointer is already on its way: arrives while the entry animation runs.
        await page.mouse.move(cx, cy, { steps: 3 });
        await page.mouse.down();
        await page.waitForTimeout(50 + round * 20);
        await page.mouse.up();
      } else {
        await show(page, 6);
        await page.waitForTimeout(600);
        await page.mouse.move(cx, cy, { steps: 12 });
        await page.mouse.down();
        await page.waitForTimeout(100);
        if (how === 'slow press while it re-renders') await show(page, 6);
        if (how === 'slow press while it re-renders shorter') await show(page, 1);
        if (how === 'game hides it mid-press') await page.evaluate(() => (window as unknown as W).__epochApp.hideTurnReport());
        await page.waitForTimeout(100 + round * 30);
        await page.mouse.up();
      }
      await page.waitForTimeout(450);
      expect(await page.evaluate(() => (window as any).__mapTaps), `round ${round}`).toEqual([]);
      expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview), `round ${round}`).toBeNull();
      await page.evaluate(() => (window as unknown as W).__epochApp.hideTurnReport(true));
      await page.mouse.move(cx - 300, cy + 200, { steps: 5 });
      await page.waitForTimeout(500);
    }
  });
}

test('REPORT-X: a slow press on the X that ends on the re-rendered X still closes the report', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await importSave(page);
  await show(page, 6);
  await page.waitForTimeout(700);
  const b = (await page.getByTestId('btn-turn-report-close').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.down();
  await page.waitForTimeout(150);
  await show(page, 6);
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect(page.getByTestId('turn-report')).toHaveClass(/hidden/);
});

test('SAVENAME-TRIPLECLICK-NOSELECT: one click then a triple-click selects the default name; typing replaces it', async ({ page }) => {
  await tiny(page);
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('btn-saves').first().click();
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeVisible();
  await input.click();
  await page.waitForTimeout(400);
  await input.click({ clickCount: 3 });
  await page.keyboard.type('mine');
  await expect(input).toHaveValue('mine');
});
