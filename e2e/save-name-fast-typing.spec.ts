import { test, expect, type Page } from '@playwright/test';

/**
 * SAVE-NAME-FAST-TYPING — typing a save name in one fast burst never saves a partial name
 * (toast Saved "fgb143" + a stray save) and never leaves the field reset to the default with
 * the rest of the burst appended ('Egyptians AD 2436-end').
 *  - Enter / Space reaching the Save button because focus slipped onto it mid-name is not a
 *    click; a script click or script Enter is not one either.
 *  - A rebuild of the open screen keeps the very same name <input> (focus, caret, value).
 *  - After a save, keys still in flight go into the typed name, not onto the default.
 */

type W = Window & { __epochGame: any; __epochApp: any };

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
    const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index') || '{}') as Record<string, { name?: string }>;
    return Object.entries(idx)
      .filter(([k]) => k.startsWith('epoch-ii-named-'))
      .map(([, m]) => m.name || '')
      .sort();
  });
}

/** Ctrl+S: the field is focused with the default name selected (typing replaces it). */
async function openSave(page: Page) {
  await page.keyboard.press('Control+s');
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeFocused();
  const def = await input.inputValue();
  expect(def.length).toBeGreaterThan(0);
  expect(await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, def.length]);
  return { input, def };
}

test.describe('SAVE-NAME-FAST-TYPING', () => {
  test('focus slipping onto the Save button mid-burst: Enter / Space never save the partial name', async ({ page }) => {
    await boot(page);
    const { input } = await openSave(page);
    await page.keyboard.type('fgb143', { delay: 0 });
    // A rebuild / late focus call lands focus on the Save button mid-burst.
    const slip = () => page.evaluate(() => (document.querySelector('[data-testid="save-named-btn"]') as HTMLElement).focus());
    await slip();
    await page.keyboard.press('Enter');
    expect(await namedSaves(page)).toEqual([]);
    await expect(input).toBeFocused();
    await page.keyboard.type('-end', { delay: 0 });
    await expect(input).toHaveValue('fgb143-end');
    await slip();
    await page.keyboard.type(' ok', { delay: 0 });
    await page.waitForTimeout(100);
    expect(await namedSaves(page)).toEqual([]);
    await expect(input).toHaveValue('fgb143-end ok');
    await expect(input).toBeFocused();
    // The player's own Enter in the field saves the whole name, once.
    await page.keyboard.press('Enter');
    await expect.poll(() => namedSaves(page)).toEqual(['fgb143-end ok']);
  });

  test('a script click on Save or a script Enter in the field never commits; field keys stay local', async ({ page }) => {
    await boot(page);
    const { input } = await openSave(page);
    await page.evaluate(() => {
      const w = window as unknown as W & { __upKeys?: string[] };
      w.__upKeys = [];
      window.addEventListener('keyup', (e) => w.__upKeys!.push(e.key));
      window.addEventListener('keypress', (e) => w.__upKeys!.push(e.key));
    });
    await page.keyboard.type('fgb', { delay: 0 });
    await page.evaluate(() => (document.querySelector('[data-testid="save-named-btn"]') as HTMLButtonElement).click());
    await input.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true });
    expect(await namedSaves(page)).toEqual([]);
    await expect(input).toBeFocused();
    await page.keyboard.type('143-end', { delay: 0 });
    await expect(input).toHaveValue('fgb143-end');
    // keyup / keypress from the field never reach window-level (hotkey) listeners.
    expect(await page.evaluate(() => (window as unknown as { __upKeys: string[] }).__upKeys)).toEqual([]);
    expect(await namedSaves(page)).toEqual([]);
  });

  test('a rebuild mid-burst keeps the same name input, its focus, caret and value', async ({ page }) => {
    await boot(page);
    const { input } = await openSave(page);
    await page.evaluate(() => ((document.querySelector('[data-testid="save-name-input"]') as any).__orig = true));
    await page.keyboard.type('fgb143', { delay: 0 });
    // A list refresh: plain re-render, then an armed Delete (two-press) re-render.
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    const same = () =>
      page.evaluate(() => {
        const el = document.querySelector('[data-testid="save-name-input"]') as any;
        return { orig: !!el?.__orig, focused: document.activeElement === el, value: el?.value, caret: el?.selectionStart };
      });
    expect(await same()).toEqual({ orig: true, focused: true, value: 'fgb143', caret: 6 });
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochGame.saveToSlot('epoch-ii-named-other');
      w.__epochApp.saveArmed = 'del:epoch-ii-named-other';
      w.__epochApp.showSaves();
    });
    await expect(page.getByTestId('del-epoch-ii-named-other')).toHaveText('Delete?');
    expect(await same()).toEqual({ orig: true, focused: true, value: 'fgb143', caret: 6 });
    // A rebuild fired from inside the burst (on a key's keyup) loses nothing either.
    await page.evaluate(() => {
      let n = 0;
      window.addEventListener(
        'keyup',
        () => {
          if (++n === 2) (window as unknown as W).__epochApp.showSaves();
        },
        true
      );
    });
    await page.keyboard.type('-end', { delay: 0 });
    await expect(input).toHaveValue('fgb143-end');
    expect(await same()).toMatchObject({ orig: true, focused: true });
    expect((await namedSaves(page)).filter((n) => n.startsWith('fgb'))).toEqual([]);
  });

  test('after a save, keys still in flight go into the typed name, never onto the default', async ({ page }) => {
    await boot(page);
    const { input, def } = await openSave(page);
    await page.keyboard.type('fgb143', { delay: 0 });
    await page.keyboard.press('Enter');
    await page.keyboard.type('-end', { delay: 0 });
    await expect(page.getByTestId('ui-toast')).toContainText('Saved “fgb143”');
    expect(await namedSaves(page)).toEqual(['fgb143']);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('fgb143-end');
    expect(await input.inputValue()).not.toContain(def);
  });

  test('toast + autosave + list rebuild landing on every key of the burst (sync and async) lose nothing', async ({ page }) => {
    // QA saw the stray save intermittently (T987 yes, T995 no): force the timing instead of
    // hoping for it. Every keydown / keyup of the burst writes an autosave, shows a toast and
    // rebuilds Save/Load, right away, in a microtask and on the next task; right after '3'
    // the rebuild also drops focus on the Save button (where a key in flight would hit it).
    await boot(page);
    const { input } = await openSave(page);
    await page.evaluate(() => {
      const w = window as unknown as W & { __hits: number; __swaps: number };
      w.__hits = 0;
      w.__swaps = 0;
      const orig = document.querySelector('[data-testid="save-name-input"]');
      const hit = () => {
        w.__hits++;
        w.__epochGame.autosave?.();
        w.__epochApp.showToast('Autosaved');
        w.__epochApp.showSaves();
        if (document.querySelector('[data-testid="save-name-input"]') !== orig) w.__swaps++;
      };
      let ups = 0;
      window.addEventListener('keydown', () => queueMicrotask(hit), true);
      window.addEventListener(
        'keyup',
        () => {
          hit();
          setTimeout(hit, 0);
          if (++ups === 6) {
            (document.querySelector('[data-testid="save-named-btn"]') as HTMLElement).focus();
          }
        },
        true
      );
    });
    await page.keyboard.type('fgb143', { delay: 0 });
    await page.waitForTimeout(20);
    // A key in flight right as focus lands on Save: Enter, then Space.
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('-end', { delay: 0 });
    await page.waitForTimeout(50);
    expect(await namedSaves(page)).toEqual([]);
    await expect(input).toHaveValue('fgb143-end');
    await expect(input).toBeFocused();
    const r = await page.evaluate(() => ({ hits: (window as any).__hits as number, swaps: (window as any).__swaps as number }));
    expect(r.hits).toBeGreaterThan(30);
    expect(r.swaps).toBe(0);
    await page.keyboard.press('Enter');
    await expect.poll(() => namedSaves(page)).toEqual(['fgb143-end']);
  });

  test('one fast burst (type delay 0 and per-key press) saves exactly the typed name', async ({ page }) => {
    await boot(page);
    // A busy Save/Load list (thumbnails, many cards) like a long game.
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      for (let i = 0; i < 12; i++) g.saveToSlot(`epoch-ii-named-busy${i}`);
    });
    const base = (await namedSaves(page)).length;
    let { input } = await openSave(page);
    await page.keyboard.type('fgb143-end', { delay: 0 });
    await expect(input).toHaveValue('fgb143-end');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await namedSaves(page)).filter((n) => n.startsWith('fgb'))).toEqual(['fgb143-end']);
    await page.keyboard.press('Escape');
    ({ input } = await openSave(page));
    for (const ch of 'fgb144-end') await page.keyboard.press(ch === ' ' ? 'Space' : ch);
    await expect(input).toHaveValue('fgb144-end');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await namedSaves(page)).filter((n) => n.startsWith('fgb'))).toEqual(['fgb143-end', 'fgb144-end']);
    expect((await namedSaves(page)).length).toBe(base + 2);
  });

  test('keyboard users can still Tab to Save and press Enter or Space; a mouse click still saves', async ({ page }) => {
    await boot(page);
    let { input } = await openSave(page);
    await page.keyboard.type('tab-enter', { delay: 0 });
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('save-named-btn')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => namedSaves(page)).toEqual(['tab-enter']);
    await page.keyboard.press('Escape');
    ({ input } = await openSave(page));
    await page.keyboard.type('tab-space', { delay: 0 });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect.poll(() => namedSaves(page)).toEqual(['tab-enter', 'tab-space']);
    await page.keyboard.press('Escape');
    ({ input } = await openSave(page));
    await page.keyboard.type('mouse-1', { delay: 0 });
    await page.getByTestId('save-named-btn').click();
    await expect.poll(() => namedSaves(page)).toEqual(['mouse-1', 'tab-enter', 'tab-space']);
    // SAVE-NAME-RESETS (b176-5): the field keeps the name just used (Civ II), selected on reopen.
    await expect(input).toHaveValue('mouse-1');
  });
});
