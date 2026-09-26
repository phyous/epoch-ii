import { test, expect, type Page } from '@playwright/test';

/**
 * great/tune: New Game tribe / titles / city style (GEN-19/20), Game Options sections and
 * City Report filter (GEN-21/22/23), premade world start (GEN-01 / MAP-16).
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
  });
  await page.goto('/');
  await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
}

async function settlePickers(page: Page) {
  for (let i = 0; i < 4; i++) {
    if (await page.getByTestId('science-picker').isVisible()) {
      await page.locator('[data-testid="science-picker"] .science-pick-row').first().click();
      await page.getByTestId('science-begin').click();
      continue;
    }
    if (await page.getByTestId('production-picker').isVisible()) {
      await page.locator('[data-testid="production-picker"] .science-pick-row').first().click();
      await page.getByTestId('production-begin').click();
      continue;
    }
    break;
  }
}

test.describe('tune: New Game, options and premade worlds', () => {
  test('custom tribe, titles and city style reach the game', async ({ page }) => {
    await boot(page);
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('[data-testid="ng-tribe"]').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-tribe').fill('Latins');
    await page.getByTestId('input-tribe-adj').fill('Latin');
    await page.getByTestId('input-title-autocracy').fill('Dux');
    await page.getByTestId('sel-city-style').selectOption('fareast');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return { style: g.config.cityStyle, titles: g.civs[g.config.playerCivId].customTitles, tribe: g.config.tribeName };
    });
    expect(r.style).toBe('fareast');
    expect(r.tribe).toBe('Latins');
    expect(r.titles?.autocracy).toBe('Dux');
  });

  test('options: game, graphics and city-report sections persist', async ({ page }) => {
    await boot(page);
    await page.getByTestId('btn-new').click();
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await settlePickers(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    await expect(page.getByTestId('opt-section-cityreport')).toBeVisible();
    const disorder = page.getByTestId('opt-cr-disorder');
    await expect(disorder).toHaveText('On');
    await disorder.click();
    await expect(disorder).toHaveText('Off');
    await page.getByTestId('opt-autosave').click();
    await expect(page.getByTestId('opt-autosave')).toHaveText('Off');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('epoch-ii-options2') ?? '{}'));
    expect(stored.cr_disorder).toBe(false);
    expect(stored.autosave).toBe(false);
  });

  test('Start on Premade World opens New Game on the file\'s terrain', async ({ page }) => {
    await boot(page);
    await expect(page.getByTestId('btn-premade')).toBeVisible();
    // A 24x16 world: ocean rim, a grassland island with a hill ridge.
    const w = 24;
    const h = 16;
    let terrain = '';
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) terrain += x < 2 || y < 2 || x >= w - 2 || y >= h - 2 ? 'o' : x === 12 ? 'h' : 'g';
    const world = { kind: 'epoch-world', v: 1, name: 'Test Isle', width: w, height: h, terrain, rivers: '0'.repeat(w * h), specials: [] };
    await page.getByTestId('btn-premade').click();
    await page.locator('[data-testid="world-file-input"]').setInputFiles({ name: 'isle.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(world)) });
    await expect(page.getByTestId('ng-premade')).toContainText('Test Isle');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return { w: g.map.width, h: g.map.height, hill: g.map.tiles[5][12].terrain, name: g.config.premadeName };
    });
    expect(r).toEqual({ w: 24, h: 16, hill: 'hills', name: 'Test Isle' });
  });
});
