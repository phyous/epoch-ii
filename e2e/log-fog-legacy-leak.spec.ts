import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/**
 * WONDER-EMBASSY-LOST (b176-27-end, T305): Babylon built the Caravanserai of Envoys (Marco
 * Polo) and lost it with Babylon at T298, but its embassies with civs we never met (Americans,
 * Germans) stayed, so their tech and government news leaked into the log.
 * MOMENT-NO-X: the historians' report card closes from an X as well as Continue/Skip.
 */
const SAVE = (name: string) => gunzipSync(readFileSync(new URL(`./fixtures/${name}.export.json.gz`, import.meta.url)));

async function importSave(page: Page, name: string): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: `${name}.export.json`, mimeType: 'application/json', buffer: SAVE(name) });
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn > 130, null, { timeout: 30_000 });
  for (let i = 0; i < 3; i++) {
    const y = page.locator('[data-testid$="-yes"]').first();
    if (await y.count()) await y.click().catch(() => {});
  }
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
}


test.describe('WONDER-EMBASSY-LOST', () => {
  test('b176-27-end: lost Marco Polo embassies close; American news hidden, wonders still show', async ({ page }) => {
    await importSave(page, 'b176-27-end');
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame as any;
      const vis = (re: RegExp) => g.logEntries.filter((e: any) => re.test(e.text)).map((e: any) => g.logEntryVisible(e));
      return {
        emb: [...g.playerCiv.embassies].sort((a: number, b: number) => a - b),
        republic: vis(/^Americans discovered The Republic!/),
        order: vis(/^Americans: Order restored/),
        starVault: vis(/Americans completed Star Vault/),
      };
    });
    expect(r).toEqual({ emb: [3, 5, 12, 14], republic: [false], order: [false], starVault: [true] });
  });

  test('embassies granted by the wonder close when it is lost; exchanged ones stay', async ({ page }) => {
    await importSave(page, 'b176-16-end');
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame as any;
      const me = g.playerCiv;
      const city = g.cities.find((c: any) => c.civId === me.id);
      const before = [...me.embassies];
      city.buildings.push('marco_polo');
      g.applyWonderUpkeep(me);
      const granted = me.embassies.filter((id: number) => !before.includes(id));
      city.buildings = city.buildings.filter((b: string) => b !== 'marco_polo');
      g.applyWonderUpkeep(me);
      return { granted: granted.length > 0, after: [...me.embassies].sort(), before: before.sort() };
    });
    expect(r.granted).toBe(true);
    expect(r.after).toEqual(r.before);
  });
});

test('MOMENT-NO-X: the historians report closes from an X', async ({ page }) => {
  await tiny(page, { moments: 'full' } as any);
  await page.evaluate(() => { void (window as unknown as W).__epochApp.moments.demo('historians'); });
  const x = page.locator('.mo-layer [data-testid="moment-close"]');
  await expect(x).toBeVisible();
  await x.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochApp.moments.current?.spec?.kind ?? null)).toBeNull();
});
