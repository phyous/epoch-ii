import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/**
 * b192 lows:
 *  PHILOSOPHY-CLAIM-ANY-HOLDER  Philosophy's bonus reads as gone whenever any other civ knows it,
 *                               even with no recorded claimer (older saves): tech tree tooltip,
 *                               Unlocks section and the Civilopedia entry.
 *  ENEMY-CARD-TITLE             A view-only stack card names the unit, owner and place: no
 *                               "Choose a unit", no coordinates.
 */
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

test('PHILOSOPHY-CLAIM-ANY-HOLDER: no recorded claimer, rivals know Philosophy: tree, Unlocks and Civilopedia say the bonus is gone', async ({ page }) => {
  await loadQa(page);
  await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    g.philosophyClaimed = false;
    g.philosophyClaimedBy = null;
    g.civs[0].techs = g.civs[0].techs.filter((t: string) => t !== 'philosophy');
    let n = 0;
    for (const c of g.civs) if (c.id !== 0 && !c.isBarbarian && c.alive && n < 2) { if (!c.techs.includes('philosophy')) c.techs.push('philosophy'); n++; }
  });
  const note = 'Another civilization reached Philosophy first; no free advance.';
  const r = await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.techSelectedId = 'philosophy';
    w.__epochApp.showTech();
    const node = document.querySelector('[data-tech="philosophy"]') as HTMLElement;
    const tree = [node?.title ?? '', (document.querySelector('.tech-unlocks') as HTMLElement)?.innerText ?? ''];
    w.__epochApp.pediaCategory = 'all';
    w.__epochApp.pediaQuery = 'Philosophy';
    w.__epochApp.pediaSelectedId = 'philosophy';
    w.__epochApp.showPedia();
    return [...tree, (document.querySelector('[data-testid="overlay"]') as HTMLElement).innerText];
  });
  for (const t of r) {
    expect(t).toContain(note);
    expect(t).not.toContain('First civilization to learn it gains a free advance');
  }
});

test('ENEMY-CARD-TITLE: a view-only stack card names unit, owner and place, with no coordinates', async ({ page }) => {
  await loadQa(page);
  const t = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const c = g.cities.find((x: any) => x.id === 14);
    const [x, y] = [c.x + 2, c.y];
    g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
    const tile = g.map.tiles[y][x]; tile.terrain = 'grassland'; tile.explored[0] = true; tile.visible[0] = 1;
    const u = g.spawnUnit(12, 'catapult', x, y); u.veteran = true;
    w.__epochApp.showTileInfo(x, y, 300, 300, true);
    return (document.querySelector('[data-testid="tile-info-title"]') as HTMLElement).innerText;
  });
  expect(t).not.toMatch(/Choose|\(\d+, \d+\)/);
  expect(t).toMatch(/^Mongol veteran Catapult\s+near Caesarea$/);
});
