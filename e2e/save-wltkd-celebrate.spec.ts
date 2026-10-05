import { test, expect, type Page } from '@playwright/test';

/**
 * SAVE-NAME-DIGITS-HYPHEN — names with digits, '-', '=', space, Backspace never commit
 *   mid-string; only Enter in the field or the Save button commits, focus is never pulled
 *   off the field mid-name, Esc in the field closes Save/Load.
 * FOOD-WLTKD-WORDING — the celebration line only promises "+1 size" when rapture will grow.
 * CELEBRATE-AND-STARVE — a city cannot rapture-grow and then starve from the same accounting.
 */

type W = Window & { __epochGame: any; __epochApp: any; __epochPres?: boolean };

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

function namedSaves(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index') || '{}') as Record<string, { name?: string; kind?: string }>;
    return Object.entries(idx)
      .filter(([k]) => k.startsWith('epoch-ii-named-'))
      .map(([, m]) => m.name || '');
  });
}

async function openSaveField(page: Page) {
  await page.keyboard.press('Control+s');
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await expect(input).toHaveValue('');
  return input;
}

test.describe('SAVE-NAME-DIGITS-HYPHEN', () => {
  test('real-keyboard names with digits, hyphens and symbols never commit until Enter', async ({ page }) => {
    await boot(page);
    for (const name of ['fgb127-end', 'test-1', 'a1b2', 'Rome 3000 BC', 'x9-0=+.,/;', '12345']) {
      const input = await openSaveField(page);
      await page.keyboard.type(name, { delay: 25 });
      await expect(input).toHaveValue(name);
      await expect(input).toBeFocused();
      expect(await page.evaluate(() => (window as unknown as W).__epochApp.screen)).toBe('saves');
      expect(await namedSaves(page)).toEqual([]);
      // Backspace + retype the last char: still inert.
      await page.keyboard.press('Backspace');
      await page.keyboard.type(name.slice(-1));
      await expect(input).toHaveValue(name);
      expect(await namedSaves(page)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('saves-modal')).toHaveCount(0);
    }
    // Enter commits the exact name; the Save button does too.
    let input = await openSaveField(page);
    await page.keyboard.type('fgb127-end', { delay: 25 });
    await page.keyboard.press('Enter');
    await expect.poll(() => namedSaves(page)).toEqual(['fgb127-end']);
    await page.keyboard.press('Escape');
    input = await openSaveField(page);
    await page.keyboard.type('test-1', { delay: 25 });
    await page.getByTestId('save-named-btn').click();
    await expect.poll(async () => (await namedSaves(page)).sort()).toEqual(['fgb127-end', 'test-1']);
    void input;
  });

  test('Esc in the name field closes Save/Load without saving', async ({ page }) => {
    await boot(page);
    await openSaveField(page);
    await page.keyboard.type('a1b2', { delay: 20 });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('saves-modal')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.screen)).toBe('playing');
    expect(await namedSaves(page)).toEqual([]);
  });

  test('a late focus call (End Turn / report) does not pull focus off the name mid-typing', async ({ page }) => {
    await boot(page);
    const input = await openSaveField(page);
    await page.keyboard.type('fgb127-e', { delay: 20 });
    // What a late End Turn / turn-report / auto-advance callback does.
    await page.evaluate(() => (window as unknown as W).__epochApp.focusPlayShell());
    await page.keyboard.type('nd', { delay: 20 });
    await expect(input).toHaveValue('fgb127-end');
    await expect(input).toBeFocused();
    // Focus slipping to the dialog body: printable keys still land in the field, never hotkeys.
    await page.evaluate(() => (document.querySelector('[data-testid="saves-modal"]') as HTMLElement).setAttribute('tabindex', '-1'));
    await page.evaluate(() => (document.querySelector('[data-testid="saves-modal"]') as HTMLElement).focus());
    await page.keyboard.type('-2', { delay: 20 });
    await expect(input).toHaveValue('fgb127-end-2');
    expect(await namedSaves(page)).toEqual([]);
    await page.keyboard.press('Enter');
    await expect.poll(() => namedSaves(page)).toEqual(['fgb127-end-2']);
  });

  test('an IME-composition Enter or auto-repeat Enter does not commit', async ({ page }) => {
    await boot(page);
    const input = await openSaveField(page);
    await page.keyboard.type('fgb127-e', { delay: 20 });
    await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
    await input.dispatchEvent('keydown', { key: 'Enter', repeat: true, bubbles: true });
    expect(await namedSaves(page)).toEqual([]);
    await expect(input).toHaveValue('fgb127-e');
  });

  test('a Save/Load rebuild mid-name keeps the typed text and focus', async ({ page }) => {
    await boot(page);
    const input = await openSaveField(page);
    await page.keyboard.type('fgb127-e', { delay: 20 });
    // Re-render the open screen (an armed overwrite or export does this).
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    await page.keyboard.type('nd', { delay: 20 });
    await expect(input).toHaveValue('fgb127-end');
    expect(await namedSaves(page)).toEqual([]);
  });
});
