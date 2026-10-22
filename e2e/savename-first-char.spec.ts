import { test, expect } from '@playwright/test';
import { tiny } from './b176-helpers';

test('SAVENAME-TYPE-DROP: a key typed while the triple-click is still down is kept (b181-… not 181-…)', async ({ page }) => {
  await tiny(page);
  await page.getByTestId('btn-menu').first().click();
  await page.getByText('Save Game…').first().click();
  const input = page.getByTestId('save-name-input');
  await input.waitFor();
  await page.waitForTimeout(300);
  const b = (await input.boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + b.height / 2);
  for (let i = 1; i <= 2; i++) {
    await page.mouse.down({ clickCount: i });
    await page.mouse.up({ clickCount: i });
  }
  await page.mouse.down({ clickCount: 3 });
  await page.keyboard.type('b', { delay: 0 });
  await page.mouse.up({ clickCount: 3 });
  await page.keyboard.type('181-arena-3-end', { delay: 0 });
  await expect(input).toHaveValue('b181-arena-3-end');
});

test('SAVENAME-TYPE-DROP guard: a plain triple-click still selects the whole name, typing replaces it', async ({ page }) => {
  await tiny(page);
  await page.keyboard.press('Control+s');
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeFocused();
  await input.press('End');
  const b = (await input.boundingBox())!;
  await page.mouse.click(b.x + 40, b.y + b.height / 2, { clickCount: 3 });
  await page.keyboard.type('b181-arena-3-end', { delay: 0 });
  await expect(input).toHaveValue('b181-arena-3-end');
});

test('SAVENAME-CLICK-THEN-TYPE (#142): one click in the untouched default, then fast typing, keeps the first key', async ({ page }) => {
  await tiny(page);
  await page.getByTestId('btn-menu').first().click();
  await page.getByText('Save Game…').first().click();
  const input = page.getByTestId('save-name-input');
  await input.waitFor();
  const b = (await input.boundingBox())!;
  await page.mouse.click(b.x + 40, b.y + b.height / 2);
  await page.keyboard.type('b181-arena-3-end', { delay: 0 });
  await expect(input).toHaveValue('b181-arena-3-end');
});
