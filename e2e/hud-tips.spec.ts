import { test, expect } from '@playwright/test';

test.describe('HUD tooltips and Esc menu', () => {
  test('top-bar icon buttons show a styled tooltip on hover', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const tip = page.getByTestId('hud-tip');
    await page.getByTestId('btn-saves').hover();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Save / Load');
    await page.getByTestId('btn-save').hover();
    await expect(tip).toContainText('Quick Save');
    await page.getByTestId('btn-load').hover();
    await expect(tip).toContainText('Quick Load');
    await page.getByTestId('btn-options').hover();
    await expect(tip).toContainText('Options');
    // Native title removed so the browser tip does not double up; name kept for a11y.
    await expect(page.getByTestId('btn-saves')).not.toHaveAttribute('title', /.+/);
    await expect(page.getByTestId('btn-saves')).toHaveAttribute('aria-label', /Save/);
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
