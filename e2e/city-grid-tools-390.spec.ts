import { test, expect } from '@playwright/test';

/**
 * CITY-GRID-TOOLS-COVER-TILES-390 (QA on #120): at 390x844 the View / Auto-assign buttons
 * (.city-land-tools, x 226–378, y 76–124) sat over the top row of the work grid, so tiles
 * (-1,-2) and (0,-2) could not be tapped. They now sit on their own row above the grid.
 */
type W = Window & { __epochGame: any; __epochApp: any };

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('390x844: every tile centre of the city grid hits its tile, and the land tools sit outside the grid', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
    w.__epochApp.openCityById(c.id);
  });
  const grid = page.getByTestId('city-radius');
  await expect(grid).toBeVisible();
  const tools = page.locator('.city-land-tools');
  await expect(tools).toBeVisible();
  await page.waitForTimeout(400); // the sheet slides in
  const r = await page.evaluate(() => {
    const cells = [...document.querySelectorAll<HTMLElement>('[data-testid="city-radius"] [data-testid="worked-tile"][data-dx][data-dy]')].filter((el) => el.getBoundingClientRect().width > 0);
    const misses: string[] = [];
    for (const el of cells) {
      const b = el.getBoundingClientRect();
      const x = b.left + b.width / 2;
      const y = b.top + b.height / 2;
      const hit = document.elementFromPoint(x, y);
      const tile = hit?.closest('[data-testid="worked-tile"]');
      if (tile !== el) misses.push(`(${el.dataset.dx},${el.dataset.dy}) at ${Math.round(x)},${Math.round(y)} -> ${hit ? `${hit.tagName.toLowerCase()}.${String(hit.className).split(' ')[0]}` : 'nothing'}`);
    }
    const t = document.querySelector('.city-land-tools')!.getBoundingClientRect();
    const tops = cells.filter((el) => el.dataset.dy === '-2').map((el) => el.getBoundingClientRect());
    const overTop = tops.some((c) => c.left < t.right && c.right > t.left && c.top < t.bottom && c.bottom > t.top);
    return { n: cells.length, misses, overTop };
  });
  expect(r.n).toBe(20); // the 20 radius tiles around the centre
  expect(r.misses, r.misses.join('\n')).toEqual([]);
  expect(r.overTop).toBe(false);
  // A real tap on the formerly covered tile reaches it (the tile card names it).
  const cell = page.locator('[data-testid="city-radius"] [data-testid="worked-tile"][data-dx="0"][data-dy="-2"]');
  const before = await page.evaluate(() => ({
    state: document.querySelector('[data-testid="city-radius"] [data-testid="worked-tile"][data-dx="0"][data-dy="-2"]')?.getAttribute('data-state'),
    detail: document.querySelector('[data-testid="city-tile-detail"]')?.textContent ?? '',
  }));
  const box = (await cell.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect
    .poll(() =>
      page.evaluate(
        (b) =>
          document.querySelector('[data-testid="city-radius"] [data-testid="worked-tile"][data-dx="0"][data-dy="-2"]')?.getAttribute('data-state') !== b.state ||
          (document.querySelector('[data-testid="city-tile-detail"]')?.textContent ?? '') !== b.detail,
        before
      )
    )
    .toBe(true);
});
