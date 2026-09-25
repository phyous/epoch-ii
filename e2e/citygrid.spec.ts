import { test, expect, type Page } from '@playwright/test';
import { midGameCity } from './citygrid-fixture';

/** City-screen work grid (UX-CITYGRID): terrain first, pips on worked tiles, tap-to-preview. */

type W = Window & { __epochGame: any; __epochApp: any };

const cell = (page: Page, dx: number, dy: number) =>
  page.locator(`.city-radius-iso .mini-cell[data-dx="${dx}"][data-dy="${dy}"]`);
const pips = (page: Page, dx: number, dy: number) =>
  page.locator(`[data-testid="tile-pips"][data-dx="${dx}"][data-dy="${dy}"]`);
const isWorked = (page: Page, dx: number, dy: number) =>
  page.evaluate(
    ([dx, dy]) => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.id === g.selectedCityId);
      return c.worked.some((o: any) => o.dx === dx && o.dy === dy);
    },
    [dx, dy]
  );

test.describe('city grid (desktop)', () => {
  test('pips on worked tiles only; Show all reveals; hover explains; click commits', async ({ page }) => {
    await midGameCity(page);
    await expect(page.getByTestId('city-radius-canvas')).toBeVisible();
    // Worked tile (-1,0) shows its pips (one per point) and the city tile is marked worked
    await expect(pips(page, -1, 0).locator('.cg-pip').first()).toBeVisible();
    await expect(pips(page, -1, 0)).toHaveClass(/is-worked/);
    await expect(cell(page, 0, 0)).toHaveClass(/is-city/);
    await expect(pips(page, 0, 0).locator('.cg-pip').first()).toBeVisible();
    // Unworked tile (2,0) has no visible pips by default
    await expect(pips(page, 2, 0)).toHaveClass(/is-ghost/);
    await expect(pips(page, 2, 0).locator('.cg-pip').first()).toBeHidden();
    // A yield of 4+ reads as one icon with a count. Build 1 (Civ II): Explosives no longer
    // adds +1 to mines, so the plain mined hill (0,-1) makes 3 — use the mined Coal hill.
    await expect(pips(page, 2, -1).locator('.cg-n')).toHaveText(/^[4-9]$/);
    // Summary strip
    await expect(page.getByTestId('citygrid-citizens')).toHaveText(/6 of 7 citizens working · 1 entertainer/);
    // Show all yields
    await page.getByTestId('btn-show-all-yields').click();
    await expect(pips(page, 2, 0).locator('.cg-pip').first()).toBeVisible();
    await expect(page.getByTestId('btn-show-all-yields')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('btn-show-all-yields').click();
    await expect(pips(page, 2, 0).locator('.cg-pip').first()).toBeHidden();
    // Hover previews in plain language
    await cell(page, 2, 0).hover();
    const detail = page.getByTestId('city-tile-detail');
    await expect(detail).toContainText('Plains · irrigated · river');
    // Build 1 (Civ II): plains have no base trade (river +1, Commonwealth +1).
    await expect(detail.getByTestId('tile-action')).toContainText(/Work this tile: \+2 \+1 \+2/);
    await expect(detail.getByTestId('net-food')).toBeVisible();
    await expect(pips(page, 2, 0).locator('.cg-pip').first()).toBeVisible();
    await cell(page, -1, 0).hover();
    await expect(detail.getByTestId('tile-action')).toHaveText('Stop working: becomes Entertainer (+2 lux)');
    // One click commits on desktop
    await cell(page, 2, 0).click();
    expect(await isWorked(page, 2, 0)).toBe(true);
    await expect(pips(page, 2, 0)).toHaveClass(/is-worked/);
    // Tile another city works: locked, clicking explains and changes nothing
    await expect(cell(page, 2, 1)).toHaveAttribute('data-state', 'locked');
    await cell(page, 2, 1).click();
    await expect(detail).toContainText(/already works this tile/);
    expect(await isWorked(page, 2, 1)).toBe(false);
    // Unexplored tiles are inert
    await expect(cell(page, -1, 2)).toHaveAttribute('data-state', 'fog');
    await expect(cell(page, -1, 2)).not.toHaveClass(/clickable/);
  });
});

test.describe('city grid (phone 390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('large crisp tiles; first tap previews, second tap commits; Confirm works', async ({ page }) => {
    await midGameCity(page);
    await expect(page.getByTestId('city-radius-canvas')).toBeVisible();
    // Sheets slide up over 200 ms (design task 18): tap coordinates need the settled layout.
    await page.waitForFunction(() => !document.querySelector('.overlay.is-entering'));
    // ≥42px targets and whole device pixels per art pixel (canvas = 4 tiles × 64 × n)
    const box = (await cell(page, 1, 0).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(42);
    const cw = await page.evaluate(() => (document.querySelector('[data-testid="city-radius-canvas"]') as HTMLCanvasElement).width);
    expect(cw % 256).toBe(0);
    const tap = async (dx: number, dy: number) => {
      const c = cell(page, dx, dy);
      await c.scrollIntoViewIfNeeded();
      const b = (await c.boundingBox())!;
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    const detail = page.getByTestId('city-tile-detail');
    // First tap: preview only
    await tap(2, 0);
    await expect(detail.getByTestId('tile-action')).toContainText('Work this tile');
    await expect(detail.getByTestId('tile-confirm')).toBeVisible();
    await expect(pips(page, 2, 0).locator('.cg-pip').first()).toBeVisible();
    expect(await isWorked(page, 2, 0)).toBe(false);
    // Second tap on the same tile commits
    await tap(2, 0);
    await expect.poll(() => isWorked(page, 2, 0)).toBe(true);
    await expect(pips(page, 2, 0)).toHaveClass(/is-worked/);
    await expect(detail.getByTestId('tile-confirm')).toHaveCount(0);
    // Preview a worked tile, then commit with Confirm → becomes an entertainer
    const ent0 = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return g.cities.find((x: any) => x.id === g.selectedCityId).specialists.entertainer;
    });
    await tap(-1, 0);
    await expect(detail.getByTestId('tile-action')).toHaveText('Stop working: becomes Entertainer (+2 lux)');
    expect(await isWorked(page, -1, 0)).toBe(true);
    await detail.getByTestId('tile-confirm').click();
    await expect.poll(() => isWorked(page, -1, 0)).toBe(false);
    const ent1 = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return g.cities.find((x: any) => x.id === g.selectedCityId).specialists.entertainer;
    });
    expect(ent1).toBe(ent0 + 1);
    // Tapping a different tile moves the preview instead of committing
    await tap(1, 1);
    await tap(1, -1);
    expect(await isWorked(page, 1, 1)).toBe(false);
    expect(await isWorked(page, 1, -1)).toBe(false);
    await expect(detail).toContainText('Grassland · road');
    await expect(detail.getByTestId('tile-confirm')).toBeVisible();
  });
});
