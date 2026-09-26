import { test, expect } from '@playwright/test';

// First-turn ergonomics found in a phone play-through (2026-09-26).
test.describe('First-turn ergonomics (phone)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a new game opens with the first unit active, so Found City is on screen', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('btn-new').tap();
    await page.getByRole('button', { name: /Start/i }).last().tap();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('btn-found')).toBeVisible();
  });

  test('a tutorial card never sits on top of an open window', async ({ page }) => {
    // Tutorials are off under automation unless a test opts in.
    await page.addInitScript(() => {
      (window as Window & { __epochTutorial?: boolean }).__epochTutorial = true;
      try { localStorage.removeItem('epoch-ii-tutorial-seen'); } catch { /* */ }
    });
    await page.goto('/');
    await page.getByTestId('btn-new').tap();
    await page.getByRole('button', { name: /Start/i }).last().tap();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-found').tap();
    // With moments off, founding may open the city window; the card must wait for it to close.
    const overlay = page.getByTestId('overlay');
    const card = page.getByTestId('tutorial-card');
    for (let i = 0; i < 4 && (await overlay.isVisible()); i++) {
      await expect(card).toBeHidden();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }
    await expect(overlay).toBeHidden();
    await page.evaluate(() => (window as unknown as { __epochApp: { updateHUD(): void } }).__epochApp.updateHUD());
    await expect(card).toBeVisible();
    // A window opening over it (Esc with nothing open → Options) sends the card aside…
    await page.evaluate(() => (window as unknown as { __epochApp: { showGameOptions(): void } }).__epochApp.showGameOptions());
    await expect(page.getByTestId('overlay')).toBeVisible();
    await expect(card).toBeHidden();
    // …and it returns once the window closes.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('overlay')).toBeHidden();
    await page.evaluate(() => (window as unknown as { __epochApp: { updateHUD(): void } }).__epochApp.updateHUD());
    await expect(card).toBeVisible();
  });

  test('the controls hint leaves the right-edge notification column clear', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('btn-new').tap();
    await page.getByRole('button', { name: /Start/i }).last().tap();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const strip = page.getByTestId('coach-strip');
    if (await strip.isVisible()) {
      const box = (await strip.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(390 - 64);
    }
  });
});
