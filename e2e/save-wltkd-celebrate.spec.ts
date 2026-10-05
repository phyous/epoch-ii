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

/** Senate city of size 6 with +1 food whose only free tiles are bare mountains (0 food). */
async function raptureFixture(page: Page, opts: { forestWorked?: boolean } = {}) {
  return page.evaluate((o) => {
    const w = window as unknown as W & { __raptureCityId?: number };
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    g.playerCiv.government = 'senate';
    g.playerCiv.anarchyTurns = 0;
    const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
    w.__raptureCityId = city.id;
    for (const u of [...g.units]) if (u.homeCityId === city.id && g.getUnitType(u.typeId).settler) g.removeUnit(u, 'disband');
    city.buildings = city.buildings.filter((b: string) => b !== 'granary');
    const offs: { dx: number; dy: number }[] = [];
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (!t) continue;
        t.terrain = dx === 0 && dy === 0 ? 'plains' : 'mountains';
        t.river = false;
        t.riverMask = 0;
        t.special = null;
        t.improvement = null;
        t.pollution = false;
        if (dx || dy) offs.push({ dx, dy });
      }
    const worked = offs.slice(0, 6);
    worked.forEach((of, i) => {
      g.map.tiles[city.y + of.dy][city.x + of.dx].terrain = i === 5 && o.forestWorked !== false ? 'forest' : 'grassland';
    });
    city.size = 6;
    city.food = 0;
    city.worked = worked;
    city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    // Keep the city celebrating and in order (the mood itself is not under test here).
    g.refreshCityMood = (c: any) => {
      c.happy = c.size;
      c.content = 0;
      c.unhappy = 0;
      c.angry = 0;
      c.celebrating = true;
    };
    g.refreshCityMood(city);
    return city.id;
  }, opts);
}

test.describe('CELEBRATE-AND-STARVE', () => {
  test('a celebrating city never rapture-grows into starvation; it stores the food instead', async ({ page }) => {
    await boot(page);
    const id = await raptureFixture(page);
    const r = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === id)!;
      const name = city.name;
      const sizes: number[] = [city.size];
      const foods: number[] = [city.food];
      const before = g.logEntries.length;
      for (let i = 0; i < 4; i++) {
        g.processCity(city);
        sizes.push(city.size);
        foods.push(city.food);
      }
      const lines = g.logEntries.slice(before).map((e: any) => String(e.text)).filter((t: string) => t.includes(name));
      return { sizes, foods, grew: lines.filter((t: string) => /rapture/.test(t)).length, starved: lines.filter((t: string) => /starved/.test(t)).length, outlook: g.raptureOutlook?.(city) ?? null };
    }, id);
    // Base: 6 → 7 (rapture) → 6 (starved) → 7 → 6…
    expect(r.starved).toBe(0);
    expect(r.grew).toBe(0);
    expect(r.sizes.every((s) => s === 6)).toBe(true);
    expect(r.foods[4]).toBeGreaterThan(r.foods[0]);
    expect(r.outlook).toMatchObject({ grows: false, reason: 'would-starve' });
  });

  test('a celebrating city whose newcomer is fed still rapture-grows every turn', async ({ page }) => {
    await boot(page);
    const id = await raptureFixture(page, { forestWorked: false });
    // Feed the newcomer: grassland next to the city instead of bare mountain.
    const r = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === id)!;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t && (dx || dy)) t.terrain = 'grassland';
        }
      const sizes = [city.size];
      for (let i = 0; i < 2; i++) {
        g.processCity(city);
        sizes.push(city.size);
      }
      return { sizes };
    }, id);
    expect(r.sizes).toEqual([6, 7, 8]);
  });
});

test.describe('FOOD-WLTKD-WORDING', () => {
  test('the celebration banner only promises growth when rapture will grow the city', async ({ page }) => {
    await boot(page);
    const id = await raptureFixture(page);
    const banner = page.getByTestId('city-celebration');
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
    await expect(banner).toBeVisible();
    await expect(banner).not.toContainText('grows +1');
    await expect(banner).toContainText(/cannot grow: one more citizen would starve/);

    // Net food 0: celebrating, no growth promised.
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === id)!;
      const of = city.worked[5];
      g.map.tiles[city.y + of.dy][city.x + of.dx].terrain = 'mountains';
      w.__epochApp.hideOverlay();
      w.__epochApp.openCityById(id);
    }, id);
    await expect(page.getByTestId('yield-food-net')).toContainText('0');
    await expect(banner).not.toContainText('grows +1');
    await expect(banner).toContainText(/no growth: rapture needs \+1 food/);

    // Fed newcomer and +1 food: "grows +1 next turn", and the food box agrees.
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === id)!;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t && (dx || dy)) t.terrain = 'grassland';
        }
      w.__epochApp.hideOverlay();
      w.__epochApp.openCityById(id);
    }, id);
    await expect(banner).toContainText('grows +1 next turn (rapture)');
    await expect(page.getByTestId('food-box')).toContainText('Grows next turn (rapture)');
  });
});

test.describe('QUICKSAVE-NO-DELETE', () => {
  test('the Quick Save slot has the same two-press Delete as other saves', async ({ page }) => {
    await boot(page);
    await page.keyboard.press('Control+s');
    await page.getByTestId('saves-modal').waitFor();
    // Write the Quick Save (empty slot: one press).
    await page.getByTestId('save-to-epoch-ii-save').first().click();
    await expect.poll(() => page.evaluate(() => !!localStorage.getItem('epoch-ii-save'))).toBe(true);
    const del = page.getByTestId('del-epoch-ii-save');
    await expect(del).toBeVisible();
    await del.click();
    await expect(del).toHaveText('Delete?');
    expect(await page.evaluate(() => !!localStorage.getItem('epoch-ii-save'))).toBe(true);
    await del.click();
    await expect.poll(() => page.evaluate(() => !!localStorage.getItem('epoch-ii-save'))).toBe(false);
    await expect(page.getByTestId('del-epoch-ii-save')).toHaveCount(0);
    await expect(page.getByTestId('save-row-epoch-ii-save')).toContainText('Empty slot');
  });
});

test.describe('SCIENCE-ETA-JUMPS', () => {
  test('the HUD research tooltip explains the ETA; it is ceil((cost − progress) / beakers now)', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      if (!civ.researching) civ.researching = g.availableTechs?.(civ)?.[0]?.id ?? civ.researching;
      w.__epochApp.updateHUD();
      const beakers = g.researchBeakers(civ);
      const cost = g.researchCost(civ, civ.researching);
      const eta = g.researchTurns(civ);
      const title = document.querySelector('[data-testid="hud-science"]')?.getAttribute('title') ?? '';
      return { beakers, cost, eta, progress: civ.researchProgress, title };
    });
    expect(r.beakers).toBeGreaterThan(0);
    expect(r.eta).toBe(Math.ceil((r.cost - r.progress) / r.beakers));
    expect(r.title).toContain(`${Math.min(r.progress, r.cost)}/${r.cost} beakers at +${r.beakers}/turn`);
    expect(r.title).toMatch(/follow this turn's science output/);
  });
});
