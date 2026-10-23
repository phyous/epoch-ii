import { type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

export const ON167 = gunzipSync(readFileSync(new URL('./fixtures/b182-17-on167.export.json.gz', import.meta.url)));

/** Import b182-17-on167 (T305 Romans) through the Saves screen and load it. */
export async function loadOn167(page: Page, mutate?: (d: any) => void, turn = 305): Promise<void> {
  let buf = ON167;
  if (mutate) { const j = JSON.parse(ON167.toString()); mutate(j.data); buf = Buffer.from(JSON.stringify(j)); }
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'on167.json', mimeType: 'application/json', buffer: buf });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction((t) => (window as unknown as W).__epochGame?.turn === t, turn, { timeout: 20_000 });
}

/** Import any exported save (raw or gzipped bytes) through the Saves screen and load it. */
export async function loadExport(page: Page, raw: Buffer, turn: number, mutate?: (d: any) => void): Promise<void> {
  let buf = raw[0] === 0x1f ? gunzipSync(raw) : raw;
  if (mutate) { const j = JSON.parse(buf.toString()); mutate(j.data); buf = Buffer.from(JSON.stringify(j)); }
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'save.json', mimeType: 'application/json', buffer: buf });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction((t) => (window as unknown as W).__epochGame?.turn === t, turn, { timeout: 20_000 });
}
