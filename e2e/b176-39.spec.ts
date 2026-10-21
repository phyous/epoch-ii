import { test, expect } from '@playwright/test';
import { tiny } from './b176-helpers';

type W = any;

test.describe('b176-39', () => {
  for (const how of ['triple-click', 'select-then-type-fast'] as const) {
    test(`SAVENAME-DROPS-LEADING-CHARS (${how}): typing over the selected prefilled name keeps every character`, async ({ page }) => {
      await tiny(page);
      await page.getByTestId('btn-menu').click();
      await page.getByTestId('btn-saves').first().click();
      const input = page.getByTestId('save-name-input');
      await expect(input).toBeVisible();
      if (how === 'triple-click') await input.click({ clickCount: 3 });
      else await input.evaluate((el: HTMLInputElement) => { el.blur(); el.select(); });
      await page.keyboard.type('b176-39-end', { delay: how === 'triple-click' ? 30 : 0 });
      await expect(input).toHaveValue('b176-39-end');
      const sel = await page.evaluate(() => (window as W).__epochGame.selectedUnitId);
      expect(sel === null || typeof sel === 'number').toBe(true);
    });
  }

  test('SAVENAME-DROPS-LEADING-CHARS: the name field has focus, prefill selected, before the first keystroke', async ({ page }) => {
    await tiny(page);
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-saves').first().click();
    const input = page.getByTestId('save-name-input');
    await expect(input).toBeFocused();
    await page.keyboard.type('b176-39-end');
    await expect(input).toHaveValue('b176-39-end');
  });

  test('CLICKTHROUGH-TOAST: closing a report with X does not reach the map', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => (window as W).__epochApp.showAdvisors?.());
    const x = page.locator('[data-testid="overlay"] [data-testid="btn-modal-close"]').first();
    await expect(x).toBeVisible();
    const box = (await x.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.evaluate(() => {
      const w = window as W;
      (w.__mapHits = 0);
      const c = document.querySelector('canvas');
      for (const t of ['pointerup', 'click']) c?.addEventListener(t, () => (w.__mapHits += 1), true);
      window.addEventListener('click', (e) => { if ((e.target as HTMLElement).tagName === 'CANVAS') w.__mapHits += 1; }, true);
    });
    // The panel goes while the button is still held (a close on press, or a timer).
    await page.evaluate(() => (window as W).__epochApp.closeOverlayToMap());
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('overlay')).toHaveClass(/hidden/);
    const hits = await page.evaluate(() => (window as W).__mapHits);
    expect(hits).toBe(0);
    await expect(page.getByTestId('ui-toast')).not.toContainText('Unexplored');
  });
});
