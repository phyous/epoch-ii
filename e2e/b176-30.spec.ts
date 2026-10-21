import { test, expect, type Page } from '@playwright/test';
import { tiny } from './b176-helpers';

type W = any;

const TECHS = ['bronze_working', 'horseback_riding', 'mathematics', 'iron_working', 'the_wheel', 'warrior_code', 'feudalism', 'monarchy', 'chivalry', 'gunpowder', 'navigation', 'map_making', 'seafaring', 'polytheism', 'alphabet', 'writing', 'literacy', 'philosophy', 'leadership', 'conscription', 'astronomy', 'university'];

async function openPicker(page: Page): Promise<void> {
  await page.evaluate((techs) => {
    const w = window as W;
    const g = w.__epochGame;
    for (const t of techs) if (!g.playerCiv.techs.includes(t)) g.playerCiv.techs.push(t);
    const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
    c.production = null;
    w.__epochApp.productionPickerTab = 'units';
    w.__epochApp.maybeShowProductionPicker();
  }, TECHS);
  await expect(page.getByTestId('production-picker')).toBeVisible();
  await page.waitForTimeout(700); // past the click grace window
}

/** Is the row fully inside the visible part of the list? */
async function rowInView(page: Page, id: string): Promise<boolean> {
  return page.evaluate((id) => {
    const list = document.querySelector('[data-testid="production-pick-list"]')!.getBoundingClientRect();
    const r = document.querySelector(`[data-testid="prod-pick-${id}"]`)!.getBoundingClientRect();
    return r.top >= list.top - 1 && r.bottom <= list.bottom + 1;
  }, id);
}

test.describe('b176-30', () => {
  test('PROD-LIST-NO-HIGHLIGHT: a row picked below the fold stays in view and highlighted', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await tiny(page);
    await openPicker(page);
    const ids = await page.locator('[data-testid="production-pick-list"] [data-prod]').evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.prod!));
    const last = ids[ids.length - 1]!;
    const scrolls = await page.evaluate(() => {
      const l = document.querySelector('[data-testid="production-pick-list"]') as HTMLElement;
      return l.scrollHeight > l.clientHeight + 20;
    });
    expect(scrolls).toBe(true);
    await page.getByTestId(`prod-pick-${last}`).scrollIntoViewIfNeeded();
    await page.getByTestId(`prod-pick-${last}`).click();
    await expect(page.getByTestId(`prod-pick-${last}`)).toHaveClass(/selected/);
    expect(await rowInView(page, last)).toBe(true);
    await expect(page.getByTestId('production-begin')).toBeEnabled();
    // Reopened with that choice: its row is scrolled into view.
    await page.evaluate(() => {
      const w = window as W;
      (document.querySelector('[data-testid="overlay"]') as HTMLElement).classList.add('hidden');
      w.__epochApp.maybeShowProductionPicker();
    });
    await expect(page.getByTestId(`prod-pick-${last}`)).toHaveClass(/selected/);
    expect(await rowInView(page, last)).toBe(true);
  });

  test('MENU-STAYS-OPEN: the ☰ menu closes after any item, the sound toggle included', async ({ page }) => {
    await tiny(page);
    await page.getByTestId('btn-menu').click();
    await expect(page.getByTestId('menu-panel')).toBeVisible();
    await page.locator('[data-testid="menu-panel"] [data-testid="btn-mute-sfx"]').click();
    await expect(page.getByTestId('menu-panel')).toBeHidden();
    await page.getByTestId('btn-menu').click();
    await page.locator('[data-testid="menu-panel"] [data-testid="btn-mute-music"]').click();
    await expect(page.getByTestId('menu-panel')).toBeHidden();
  });

  test('MENU-STAYS-OPEN (390): the drawer closes after the sound toggle', async ({ page }) => {
    await tiny(page, { phone: true });
    await page.getByTestId('btn-menu').click();
    await expect(page.getByTestId('play-screen')).toHaveClass(/drawer-open/);
    await page.locator('[data-testid="hud-drawer"] [data-testid="btn-mute-sfx"]').click();
    await expect(page.getByTestId('play-screen')).not.toHaveClass(/drawer-open/);
  });

  test('STARTUP-LOADS-STALE-GAME: an autosave that fails for room never lets Continue resume an older save', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as W;
      const g = w.__epochGame;
      const first = g.autosave();
      g.turn = 50;
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k !== 'epoch-ii-unsaved') {
          const e = new Error('full');
          (e as any).name = 'QuotaExceededError';
          throw e;
        }
        return orig.call(this, k, v);
      };
      try {
        w.__epochApp.runAutosave();
      } finally {
        Storage.prototype.setItem = orig;
      }
      return { first: first.ok };
    });
    expect(r.first).toBe(true);
    await page.goto('/');
    const cont = page.getByTestId('btn-continue');
    await expect(cont).toBeVisible();
    await expect(cont).toContainText('Turn 50 was not saved');
    await cont.click();
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    await expect(page.getByTestId('play-screen')).toHaveCount(0);
  });

  test('STARTUP-LOADS-STALE-GAME: a full ring still autosaves the newer turn over the newest autosave', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as W;
      const g = w.__epochGame;
      g.turn = 10;
      const a = g.autosave();
      g.turn = 11;
      const target = w.__epochSaves?.nextAutoSlot?.() ?? null;
      const orig = Storage.prototype.setItem;
      // The ring's next (empty) slot has no room; overwriting a stored autosave does.
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k.startsWith('epoch-ii-auto-') && this.getItem(k) === null) {
          const e = new Error('full');
          (e as any).name = 'QuotaExceededError';
          throw e;
        }
        return orig.call(this, k, v);
      };
      let b: any;
      try {
        b = g.autosave();
      } finally {
        Storage.prototype.setItem = orig;
      }
      return { a: a.ok, aKey: a.key, b: b.ok, bKey: b.key, target, unsaved: localStorage.getItem('epoch-ii-unsaved') };
    });
    expect(r.a).toBe(true);
    expect(r.b).toBe(true);
    expect(r.bKey).toBe(r.aKey);
    expect(r.unsaved).toBeNull();
    await page.goto('/');
    await expect(page.getByTestId('btn-continue')).toContainText('Turn 11');
  });
});
