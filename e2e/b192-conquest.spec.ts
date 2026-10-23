import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/** b192 (conquest / elimination). Fixture: QA's b180-14-end (T235, Caesarea at 18,11, at war with the Mongols). */
const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b180-14-end.export.json.gz', import.meta.url)));

async function loadQa(page: Page): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'b180-14-end.export.json', mimeType: 'application/json', buffer: SAVE });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn === 235, null, { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
}


/** Leave only Romans (0) and one rival: every other civ loses its cities and units. */
async function onlyRival(page: Page): Promise<number> {
  return page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const rival = g.civs.find((c: any) => c && c.alive && c.id !== 0 && !c.isBarbarian && g.cities.some((x: any) => x.civId === c.id))!;
    const keep = new Set([0, rival.id]);
    for (const c of g.civs) if (c && !c.isBarbarian && !keep.has(c.id)) c.alive = false;
    g.cities = g.cities.filter((c: any) => keep.has(c.civId) || g.civs[c.civId]?.isBarbarian);
    g.units = g.units.filter((u: any) => keep.has(u.civId) || g.civs[u.civId]?.isBarbarian);
    return rival.id;
  });
}

test('CONQUEST-WIN-WHILE-ALIVE: no rival conquest while we still hold a city, even with a stale alive flag', async ({ page }) => {
  await loadQa(page);
  await onlyRival(page);
  const v = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    g.civs[0].alive = false; // stale: Caesarea is still ours
    g.evaluateVictory();
    return { v: g.victory, ours: g.cities.filter((c: any) => c.civId === 0).length };
  });
  expect(v.ours).toBeGreaterThan(0);
  expect(v.v).toBeNull();
});

test('CONQUEST-WIN-WHILE-ALIVE: a real conquest (we have no cities and no units) still ends the game', async ({ page }) => {
  await loadQa(page);
  const rid = await onlyRival(page);
  const v = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    g.cities = g.cities.filter((c: any) => c.civId !== 0);
    g.units = g.units.filter((u: any) => u.civId !== 0);
    g.evaluateVictory();
    return g.victory;
  });
  expect(v?.type).toBe('conquest');
  expect(v?.winnerCivId).toBe(rid);
});
