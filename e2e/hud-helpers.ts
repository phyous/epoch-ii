import type { Locator, Page } from '@playwright/test';

/**
 * Design wave 2 (DIRECTION §6.1, task 9): the desktop top bar keeps only the labelled nav;
 * file, audio, tax and space actions (btn-save, btn-load, btn-saves, btn-options,
 * btn-mute-sfx, btn-mute-music, btn-tax, btn-space) moved into the ☰ menu (desktop panel
 * quick strip, phone drawer). Returns the button, opening ☰ first when it is not showing.
 */
export async function hudItem(page: Page, id: string): Promise<Locator> {
  const el = page.getByTestId(id);
  if (!(await el.isVisible())) {
    await page.getByTestId('btn-menu').click();
    await el.waitFor({ state: 'visible', timeout: 10_000 });
  }
  return el;
}
