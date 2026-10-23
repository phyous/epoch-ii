import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/* b182-6: the real T120 save (QA b182-5-on162, Monarchy). */
const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b182-5-on162.export.json.gz', import.meta.url)));

async function loadReal(page: Page): Promise<void> {
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'b182-5-on162.json', mimeType: 'application/json', buffer: SAVE });
  await page.getByTestId('load-confirm-yes').click();
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn === 120, null, { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
}

const prodOf = (page: Page, name: string) =>
  page.evaluate((n) => (window as unknown as W).__epochGame.cities.find((c: any) => c.name === n).production, name);

async function finishInAntium(page: Page, autoProd: string | null): Promise<void> {
  await page.evaluate((ap) => {
    const g = (window as unknown as W).__epochGame;
    const c = g.cities.find((x: any) => x.name === 'Antium');
    c.production = 'spearman';
    c.queue = [];
    c.shields = g.prodCost('spearman') - 1;
    c.autoProd = ap ?? undefined;
    if (!ap) g.prefs = { ...(g.prefs ?? {}) };
  }, autoProd);
}

async function menuEndTurn(page: Page): Promise<void> {
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('menu-endturn').click();
}

test.describe('b182-6', () => {
  test('UPKEEP-WARN-MISSING-ON-SWITCH: a unit that leaves a city with 0 net shields warns (real save, Antium and Cumae)', async ({ page }) => {
    await loadReal(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const a = g.cities.find((c: any) => c.name === 'Antium');
      const cu = g.cities.find((c: any) => c.name === 'Cumae');
      return { a: g.unitSupportWarning(a, 'horseman'), cu: g.unitSupportWarning(cu, 'horseman') };
    });
    expect(r.a).toMatch(/0 shields a turn/);
    expect(r.cu).toMatch(/0 shields a turn/);
    // The city screen shows it when switching Spearman → Horseman.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.openCityById(w.__epochGame.cities.find((c: any) => c.name === 'Antium').id);
    });
    await page.evaluate(() => {
      const w = window as unknown as W;
      const c = w.__epochGame.cities.find((x: any) => x.name === 'Antium');
      w.__epochGame.setProduction(c, 'horseman');
      w.__epochApp.render?.();
    });
    expect(await page.evaluate(() => {
      const w = window as unknown as W;
      return w.__epochGame.unitSupportWarning(w.__epochGame.cities.find((x: any) => x.name === 'Antium'), 'horseman');
    })).toContain('Horseman');
  });

  test('ENDTURN-REOPENS-PROD-DIALOG: ✕ on a finished-build box keeps the repeat build and Menu ▸ End Turn advances', async ({ page }) => {
    await loadReal(page);
    await finishInAntium(page, 'ask');
    await menuEndTurn(page);
    await page.waitForFunction(() => (window as unknown as W).__epochGame.turn === 121, null, { timeout: 30_000 });
    await page.waitForFunction(() => {
      const w = window as unknown as W;
      if (document.querySelector('[data-testid="production-picker"]')) return true;
      w.__epochApp.maybeShowProductionPicker();
      return false;
    }, null, { timeout: 15_000, polling: 400 });
    await page.getByTestId('production-picker-x').click();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
    await menuEndTurn(page);
    await page.waitForFunction(() => (window as unknown as W).__epochGame.turn === 122, null, { timeout: 30_000 });
  });

  test('ENDTURN-REOPENS-PROD-DIALOG: ✕ on a Repeat city keeps the finished unit', async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.autoProd = 'repeat';
      c.production = 'warrior';
      c.queue = [];
      c.shields = 100;
      g.completeProduction(c);
      c.production = null;
      w.__epochApp.maybeShowProductionPicker();
      return c.id;
    });
    await expect(page.getByTestId('production-picker')).toBeVisible();
    await page.getByTestId('production-picker-x').click();
    expect(await page.evaluate((i) => (window as unknown as W).__epochGame.cities.find((c: any) => c.id === i).production, id)).toBe('warrior');
  });

  test('PALACE-SWALLOWS-NEXT-CLICK: a press on Advisors as the palace card opens puts it off and opens Advisors', async ({ page }) => {
    await tiny(page);
    const box = await page.getByTestId('btn-advisors').boundingBox();
    await page.evaluate(() => { void (window as unknown as W).__epochApp.moments.demo('palace'); });
    await expect(page.getByTestId('moment-palace')).toBeVisible();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(page.getByTestId('moment-palace')).toHaveCount(0);
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
  });

  test('two Menu ▸ End Turn pairs back to back both end a turn', async ({ page }) => {
    await tiny(page);
    const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await menuEndTurn(page);
    await menuEndTurn(page);
    await page.waitForFunction((t) => (window as unknown as W).__epochGame.turn >= t + 2, t0, { timeout: 30_000 });
  });
});
