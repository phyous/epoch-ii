/**
 * b227 QA items on b183 / qa192 (T715) and qa193 (T728).
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

const T715 = () => readFileSync(new URL('./fixtures/qa192-b183-t715.export.json.gz', import.meta.url));
const T728 = () => readFileSync(new URL('./fixtures/qa193-b183-t728.export.json.gz', import.meta.url));
const load = async (page: Page, which: 715 | 728 = 715, mutate?: (d: any) => void) => {
  test.setTimeout(120_000);
  await loadExport(page, which === 715 ? T715() : T728(), which, mutate);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};
const openCity = (page: Page, name: string) => page.evaluate((n) => {
  const a = (window as any).__epochApp; const g = a.game;
  const c = g.cities.find((x: any) => x.name === n); g.selectedCityId = c.id; a.showCity(); return c.id as number;
}, name);
const alive = (page: Page, id: number) => page.evaluate((i) => (window as any).__epochGame.units.some((u: any) => u.id === i), id);

test("b227 #1: the city screen's Units-present Confirm counts down, and a second ordinary click ~5 s and ~9 s later disbands", async ({ page }) => {
  await load(page);
  await openCity(page, 'Neapolis');
  const id = await page.evaluate(() => {
    const g = (window as any).__epochGame; const c = g.cities.find((x: any) => x.name === 'Neapolis');
    return g.units.find((x: any) => x.x === c.x && x.y === c.y && x.typeId === 'catapult').id as number;
  });
  const b = page.locator(`[data-testid="present-disband"][data-unit-id="${id}"]`);
  await b.click();
  await expect(b).toHaveText(/^Confirm \(8s\)$/);
  await page.waitForTimeout(2_200);
  await expect(b).toHaveText(/^Confirm \([56]s\)$/);
  // The pointer rests on Confirm past the 8 s window (QA's screenshots between clicks).
  await page.waitForTimeout(7_000);
  await expect(b).toHaveText('Confirm?');
  expect(await alive(page, id)).toBe(true);
  await b.click();
  await expect.poll(() => alive(page, id)).toBe(false);
});
