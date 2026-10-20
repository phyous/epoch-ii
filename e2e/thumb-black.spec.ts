import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { hudItem } from './hud-helpers';

/** A late game on a full-size round map (the tiny scenario is too narrow to frame). */
const LATE = gunzipSync(readFileSync(new URL('./fixtures/late-game-save.json.gz', import.meta.url))).toString('utf8');

/**
 * THUMB-MOSTLY-BLACK (b176-9/10, prod): after a ship explored a one-tile strip of sea round
 * the whole world, new save thumbnails framed the full map: black, with the island a dot
 * under the capital ring. Not a #126 regression (eafc33e does the same on the b176 save):
 * the crop box took every explored tile. The thumbnail now frames the player's home.
 */
type W = { __epochApp: any; __epochGame: any };

async function thumbLitShare(page: Page): Promise<number> {
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
  await page.evaluate(() => localStorage.removeItem('epoch-ii-thumb-epoch-ii-save'));
  await (await hudItem(page, 'btn-save')).click();
  await expect(page.getByTestId('ui-toast')).toHaveText(/Game saved/i);
  return page.evaluate(async () => {
    const url = localStorage.getItem('epoch-ii-thumb-epoch-ii-save')!;
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 90) lit++;
    return lit / (d.length / 4);
  });
}

test('THUMB-MOSTLY-BLACK: a sea trail round the world does not shrink the home island to a dot', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  await page.evaluate((json) => {
    localStorage.setItem('epoch-ii-named-1', json);
    (window as unknown as W).__epochApp.loadFromSlot('epoch-ii-named-1');
  }, LATE);
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.map.width)).toBeGreaterThanOrEqual(30);
  const far = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    if (!g.cities.some((c: any) => c.civId === pid)) g.foundCity(g.units.find((u: any) => u.civId === pid && u.typeId === 'settler'));
    const c = g.cities.find((x: any) => x.civId === pid);
    if (!c.buildings.includes('palace')) c.buildings.push('palace');
    // Home: explored within 4 tiles of the capital, nothing else.
    for (let y = 0; y < g.map.height; y++)
      for (let x = 0; x < g.map.width; x++) {
        const t = g.map.tiles[y][x];
        let dx = Math.abs(x - c.x);
        if (g.map.wrap) dx = Math.min(dx, g.map.width - dx);
        t.explored[pid] = dx <= 4 && Math.abs(y - c.y) <= 4;
      }
    // The farthest row from the capital, for the trail.
    return { row: c.y < g.map.height / 2 ? g.map.height - 1 : 0, w: g.map.width, h: g.map.height };
  });
  expect(far.w).toBeGreaterThanOrEqual(30);
  const home = await thumbLitShare(page);
  await page.evaluate((row) => {
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    for (let x = 0; x < g.map.width; x++) g.map.tiles[row][x].explored[pid] = true;
  }, far.row);
  const withTrail = await thumbLitShare(page);
  console.log(`[thumb-black] lit share: home ${home.toFixed(2)}, with a world-wide trail ${withTrail.toFixed(2)}`);
  expect(home).toBeGreaterThan(0.3);
  expect(withTrail).toBeGreaterThan(home * 0.7);
});
