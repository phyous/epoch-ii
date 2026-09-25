import { test, expect } from '@playwright/test';

type W = { __epochGame: { config: { world?: Record<string, string | number> }; map: { tiles: { terrain: string }[][] } } };

test.describe('New Game → World options', () => {
  test('picks reach GameConfig.world and shape the map', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    // build3 (design direction, New Game): World options sit in a collapsed disclosure.
    await page.getByTestId('world-details').locator('summary').click();
    await expect(page.getByTestId('world-options')).toBeVisible();
    // Defaults: normal / varied / normal / temperate / 4 billion.
    await expect(page.getByTestId('sel-landmass')).toHaveValue('normal');
    await expect(page.getByTestId('sel-landform')).toHaveValue('varied');
    await expect(page.getByTestId('sel-climate')).toHaveValue('normal');
    await expect(page.getByTestId('sel-temperature')).toHaveValue('temperate');
    await expect(page.getByTestId('sel-age')).toHaveValue('4');
    await page.getByTestId('sel-landform').selectOption('archipelago');
    await expect(page.locator('[data-hint-for="landform"]')).toContainText('islands');
    await page.getByTestId('sel-landmass').selectOption('large');
    await page.getByTestId('sel-age').selectOption('3');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });
    const res = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      let land = 0;
      let all = 0;
      for (const row of g.map.tiles) for (const t of row) (all++, t.terrain !== 'ocean' && land++);
      return { world: g.config.world, land: land / all };
    });
    expect(res.world).toEqual({ landmass: 'large', landform: 'archipelago', climate: 'normal', temperature: 'temperate', age: 3 });
    expect(res.land).toBeGreaterThan(0.44);
  });

  test('Randomize resolves every option at start; controls are touch-sized', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    // build3 (design direction, New Game): World options sit in a collapsed disclosure.
    await page.getByTestId('world-details').locator('summary').click();
    await page.getByTestId('btn-world-random').click();
    for (const k of ['landmass', 'landform', 'climate', 'temperature', 'age']) {
      await expect(page.getByTestId(`sel-${k}`)).toHaveValue('random');
      const box = await page.getByTestId(`sel-${k}`).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    for (const id of ['btn-world-random', 'btn-world-default']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });
    const world = await page.evaluate(() => (window as unknown as W).__epochGame.config.world!);
    expect(['small', 'normal', 'large']).toContain(world.landmass);
    expect(['archipelago', 'varied', 'continents', 'pangaea']).toContain(world.landform);
    expect(['arid', 'normal', 'wet']).toContain(world.climate);
    expect(['cool', 'temperate', 'warm']).toContain(world.temperature);
    expect([3, 4, 5]).toContain(world.age);
  });
});
