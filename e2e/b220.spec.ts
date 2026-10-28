import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

const T592 = () => readFileSync('e2e/fixtures/b183-32x-t592.export.json.gz');
async function clean(page: Page) {
  await page.evaluate(() => {
    const a = (window as any).__epochApp;
    document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
    a.hideOverlay?.();
    a.hideTurnReport?.();
  });
}
async function select(page: Page, id: number) {
  await page.evaluate((i) => {
    const a = (window as any).__epochApp;
    a.game.selectedUnitId = i;
    a.renderActionBar();
    a.updateHUD();
  }, id);
}

test.describe('b220', () => {
  test('DISBAND-NO-FEEDBACK: More > Disband > Confirm on a field Catapult toasts and logs this turn', async ({ page }) => {
    await loadExport(page, T592(), 592);
    await clean(page);
    await select(page, 356);
    await page.locator('[data-action="sheet-more"]:visible').first().click();
    await page.locator('[data-action="disband"]:visible').first().click();
    await page.locator('[data-action="disband"]:visible').first().click();
    await expect.poll(() => page.evaluate(() => (window as any).__epochGame.units.some((u: any) => u.id === 356))).toBe(false);
    await expect(page.locator('[data-testid="ui-toast"]:visible').filter({ hasText: 'Catapult disbanded' })).toHaveCount(1);
    const e = await page.evaluate(() => {
      const g = (window as any).__epochGame;
      return g.logEntries.filter((x: any) => /Catapult disbanded/.test(x.text)).map((x: any) => x.turn === g.turn);
    });
    expect(e).toContain(true);
  });

  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    test(`NO-PANEL-DISBAND: a field Swordsman has Disband on its unit card (${vp.width}px)`, async ({ page }) => {
      await page.setViewportSize(vp);
      await loadExport(page, T592(), 592);
      await clean(page);
      await select(page, 126);
      const b = page.getByTestId('unit-panel-disband');
      await expect(b).toBeVisible();
      await b.click();
      await expect(page.getByTestId('unit-panel-disband')).toHaveText('Confirm');
      await page.getByTestId('unit-panel-disband').click();
      await expect.poll(() => page.evaluate(() => (window as any).__epochGame.units.some((u: any) => u.id === 126))).toBe(false);
    });
  }

  test('MISSING-REPORT: a report opened under the research picker comes back once it is answered', async ({ page }) => {
    await loadExport(page, T592(), 592);
    await clean(page);
    await page.evaluate(() => {
      const a = (window as any).__epochApp;
      a.showSciencePicker('tactics');
      a.showTurnReport([{ turn: a.game.turn, text: 'Caesarea built Colosseum.', kind: 'city' }], a.game.turn);
    });
    await page.waitForTimeout(800);
    await page.evaluate(() => (window as any).__epochApp.hideOverlay());
    await page.waitForTimeout(1000);
    await expect(page.locator('[data-testid="turn-report"]')).not.toHaveClass(/hidden/);
  });

  test('NEAPOLIS-UPKEEP-WORDING: support disbands read "N left" and the risk line no longer says nothing is disbanded', async ({ page }) => {
    await loadExport(page, T592(), 592);
    const r = await page.evaluate(() => {
      const g = (window as any).__epochGame;
      const cz = g.cities.find((c: any) => c.name === 'Caesarea');
      const rome = g.cities.find((c: any) => c.name === 'Rome');
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'warrior' && x.homeCityId !== cz.id);
      g.disbandForSupport(u, cz, 'shields');
      const msg = g.logEntries[g.logEntries.length - 1].text;
      return { msg, cz: g.upkeepAtRiskText(cz), rome: g.upkeepAtRiskText(rome) };
    });
    expect(r.msg).not.toMatch(/more stays?/);
    expect(r.cz).toContain("After this turn's disbanding");
    expect(r.cz).not.toContain('Nothing is disbanded');
    expect(r.rome).toContain('Nothing is disbanded');
  });

  test('MISSING-STARVE-LINE: a city shrinking within 5 turns is warned every turn', async ({ page }) => {
    await loadExport(page, T592(), 592);
    const r = await page.evaluate(() => {
      const a = (window as any).__epochApp;
      const g = a.game;
      const has = () => a.foresightWarnings({ throttle: true }).some((x: any) => /Neapolis is starving/.test(x.text));
      const w1 = has();
      g.turn++;
      const w2 = has();
      return { w1, w2 };
    });
    expect(r).toEqual({ w1: true, w2: true });
  });
});
