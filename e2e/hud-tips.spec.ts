import { test, expect } from '@playwright/test';
test.describe('HUD tooltips and Esc menu', () => {
  test('top-bar icon buttons show a styled tooltip on hover', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const tip = page.getByTestId('hud-tip');
    // Design wave 2: the top bar is a labelled nav (Science, Diplomacy, Government, Advisors,
    // Pedia); file and audio buttons moved into the ☰ menu, so the tooltips are checked on the nav.
    await page.getByTestId('btn-tech').hover();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Science');
    await page.getByTestId('btn-diplo').hover();
    await expect(tip).toContainText('Diplomacy');
    await page.getByTestId('btn-advisors').hover();
    await expect(tip).toContainText('Advisors');
    await page.getByTestId('btn-pedia').hover();
    await expect(tip).toContainText('Civilopedia');
    // Native title removed so the browser tip does not double up; name kept for a11y.
    await expect(page.getByTestId('btn-tech')).not.toHaveAttribute('title', /.+/);
    await expect(page.getByTestId('btn-tech')).toHaveAttribute('aria-label', /Science/);
    await page.mouse.move(400, 500);
    await expect(tip).toBeHidden();
  });

  test('Esc with nothing open brings up Options; Esc again closes it', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.mouse.move(400, 500);
    const overlay = page.getByTestId('overlay');
    // Clear anything open (tile info, sheets), then one more Esc opens the menu.
    for (let i = 0; i < 4 && !(await overlay.isVisible()); i++) {
      await page.keyboard.press('Escape');
    }
    await expect(overlay).toBeVisible();
    await expect(overlay).toContainText('Options');
    await page.keyboard.press('Escape');
    await expect(overlay).toBeHidden();
  });
});
