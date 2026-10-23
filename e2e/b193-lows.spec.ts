import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { headless, tiny, type W } from './b176-helpers';
import { checkVictory } from '../src/game/victory';

/**
 * b193 (b182 queue / fix/b182-lows):
 *  CONQUEST-LABEL  The player wiped out while several rivals live is a plain elimination with no
 *                  rival winner, not "the Carthaginians won a conquest victory" (b180-auto-T260).
 */
const fx = (n: string) => gunzipSync(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));

async function loadSave(page: Page, file: string, turn: number): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: file.replace('.gz', ''), mimeType: 'application/json', buffer: fx(file) });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction((t) => (window as unknown as W).__epochGame?.turn === t, turn, { timeout: 30_000 });
}

test('CONQUEST-LABEL: wiped out with several rivals alive is an elimination, no rival winner', () => {
  const { g, p, e } = headless();
  // A second living rival (the tiny map seats one).
  const other = g.civs.find((c) => c.id !== p && c.id !== e && !c.isBarbarian)!;
  other.alive = true;
  (other as { inGame?: boolean }).inGame = true;
  g.cities = g.cities.filter((c) => c.civId !== p);
  g.units = g.units.filter((u) => u.civId !== p);
  const v = checkVictory(g.civs, g.cities, g.units, p);
  expect(v?.type).toBe('eliminated');
  expect(v?.winnerCivId).toBe(-1);
  expect(v?.message).toBe('Your civilization has been destroyed. 2 rival civilizations remain.');
});

test('CONQUEST-LABEL: QA\'s T260 save loads as an elimination; the end screen names no conqueror', async ({ page }) => {
  await loadSave(page, 'b180-auto-T260.export.json.gz', 260);
  const v = await page.evaluate(() => (window as unknown as W).__epochGame.victory);
  expect([v.type, v.winnerCivId]).toEqual(['eliminated', -1]);
  await page.evaluate(() => (window as unknown as W).__epochApp.showEndScreen());
  const screen = page.getByTestId('defeat-screen');
  await expect(screen).toBeVisible();
  await expect(screen.locator('.eg__hero')).not.toContainText(/conquest|Carthaginians|prevail/i);
  await expect(screen.locator('.eg__title')).toHaveText('Eliminated');
});
