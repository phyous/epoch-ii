import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, asMainGame, type W } from './b176-helpers';

/* b182-6: the real T120 save (QA b182-5-on162, Monarchy). */
const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b182-5-on162.export.json.gz', import.meta.url)));

async function loadReal(page: Page): Promise<void> {
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'b182-5-on162.json', mimeType: 'application/json', buffer: SAVE });
  await page.getByTestId('load-confirm-yes').click();
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn === 120, null, { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
}

const prodOf = (page: Page, name: string) =>
  page.evaluate((n) => (window as unknown as W).__epochGame.cities.find((c: any) => c.name === n).production, name);

async function finishInAntium(page: Page, autoProd: string | null): Promise<void> {
  await page.evaluate((ap) => {
    const g = (window as unknown as W).__epochGame;
    const c = g.cities.find((x: any) => x.name === 'Antium');
    c.production = 'spearman';
    c.queue = [];
    c.shields = g.prodCost('spearman') - 1;
    c.autoProd = ap ?? undefined;
    if (!ap) g.prefs = { ...(g.prefs ?? {}) };
  }, autoProd);
}

async function menuEndTurn(page: Page): Promise<void> {
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('menu-endturn').click();
}

test.describe('b182-6', () => {
  test('UPKEEP-WARN-MISSING-ON-SWITCH: a unit that leaves a city with 0 net shields warns (real save, Antium and Cumae)', async ({ page }) => {
    await loadReal(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const a = g.cities.find((c: any) => c.name === 'Antium');
      const cu = g.cities.find((c: any) => c.name === 'Cumae');
      return { a: g.unitSupportWarning(a, 'horseman'), cu: g.unitSupportWarning(cu, 'horseman') };
    });
    expect(r.a).toMatch(/0 shields a turn/);
    expect(r.cu).toMatch(/0 shields a turn/);
    // The city screen shows it when switching Spearman → Horseman.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.openCityById(w.__epochGame.cities.find((c: any) => c.name === 'Antium').id);
    });
    await page.evaluate(() => {
      const w = window as unknown as W;
      const c = w.__epochGame.cities.find((x: any) => x.name === 'Antium');
      w.__epochGame.setProduction(c, 'horseman');
      w.__epochApp.render?.();
    });
    expect(await page.evaluate(() => {
      const w = window as unknown as W;
      return w.__epochGame.unitSupportWarning(w.__epochGame.cities.find((x: any) => x.name === 'Antium'), 'horseman');
    })).toContain('Horseman');
  });

  test('ENDTURN-REOPENS-PROD-DIALOG: ✕ on a finished-build box keeps the repeat build and Menu ▸ End Turn advances', async ({ page }) => {
    await loadReal(page);
    await finishInAntium(page, 'ask');
    await menuEndTurn(page);
    await page.waitForFunction(() => (window as unknown as W).__epochGame.turn === 121, null, { timeout: 30_000 });
    await page.waitForFunction(() => {
      const w = window as unknown as W;
      if (document.querySelector('[data-testid="production-picker"]')) return true;
      w.__epochApp.maybeShowProductionPicker();
      return false;
    }, null, { timeout: 15_000, polling: 400 });
    await page.getByTestId('production-picker-x').click();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
    await menuEndTurn(page);
    await page.waitForFunction(() => (window as unknown as W).__epochGame.turn === 122, null, { timeout: 30_000 });
  });

  test('ENDTURN-REOPENS-PROD-DIALOG: ✕ on a Repeat city keeps the finished unit', async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.autoProd = 'repeat';
      c.production = 'warrior';
      c.queue = [];
      c.shields = 100;
      g.completeProduction(c);
      c.production = null;
      w.__epochApp.maybeShowProductionPicker();
      return c.id;
    });
    await expect(page.getByTestId('production-picker')).toBeVisible();
    await page.getByTestId('production-picker-x').click();
    expect(await page.evaluate((i) => (window as unknown as W).__epochGame.cities.find((c: any) => c.id === i).production, id)).toBe('warrior');
  });

  test('X-CLEARS-BUILD: ✕ on an Ask city keeps the finished Warrior, and the box does not come back next turn', async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.autoProd = 'ask';
      c.production = 'warrior';
      c.queue = [];
      c.shields = g.prodCost('warrior') + 5;
      return c.id;
    });
    const turn0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await menuEndTurn(page);
    await expect(page.getByTestId('production-picker')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('production-picker-x').click();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
    expect(await page.evaluate((i) => (window as unknown as W).__epochGame.cities.find((c: any) => c.id === i).production, id)).toBe('warrior');
    // Not finished again next turn: no completion, so no reason to ask.
    await page.evaluate((i) => { (window as unknown as W).__epochGame.cities.find((c: any) => c.id === i).shields = 0; }, id);
    await menuEndTurn(page);
    await page.waitForFunction((t) => (window as unknown as W).__epochGame.turn >= t + 2, turn0, { timeout: 15_000 });
    await page.waitForTimeout(500);
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
    expect(await page.evaluate((i) => (window as unknown as W).__epochGame.cities.find((c: any) => c.id === i).production, id)).toBe('warrior');
  });

  test('PALACE-SWALLOWS-NEXT-CLICK: a press on Advisors as the palace card opens puts it off and opens Advisors', async ({ page }) => {
    await tiny(page);
    const box = await page.getByTestId('btn-advisors').boundingBox();
    await page.evaluate(() => { void (window as unknown as W).__epochApp.moments.demo('palace'); });
    await expect(page.getByTestId('moment-palace')).toBeVisible();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(page.getByTestId('moment-palace')).toHaveCount(0);
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
  });

  test('two Menu ▸ End Turn pairs back to back both end a turn', async ({ page }) => {
    await tiny(page);
    const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await menuEndTurn(page);
    await menuEndTurn(page);
    await page.waitForFunction((t) => (window as unknown as W).__epochGame.turn >= t + 2, t0, { timeout: 30_000 });
  });
});

test.describe('b182-6 b', () => {
  test('FORTIFY-SECOND-CLICK-LOST: a second deliberate Fortify press at the same spot fortifies the next unit', async ({ page }) => {
    await tiny(page);
    const ids = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      for (const u of g.units) if (u.civId === pid) u.movesLeft = 0;
      const c = g.cities.find((x: any) => x.civId === pid);
      const a = g.spawnUnit(pid, 'warrior', c.x, c.y);
      const b = g.spawnUnit(pid, 'warrior', c.x, c.y);
      g.selectedUnitId = a.id;
      w.__epochApp.updateHUD();
      return { a: a.id, b: b.id };
    });
    const box = (await page.getByTestId('btn-fortify').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => page.evaluate((b) => (window as unknown as W).__epochGame.selectedUnitId === b, ids.b), { intervals: [20] }).toBe(true);
    await page.waitForTimeout(350);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => page.evaluate((b) => (window as unknown as W).__epochGame.units.find((u: any) => u.id === b).fortified, ids.b)).toBe(true);
  });

  test('LOAD-CONFIRM-AD-NAN: an undefined turn and year read 4000 BC, never AD NaN', async ({ page }) => {
    await tiny(page);
    await asMainGame(page);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.save().ok)).toBe(true);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.turn = undefined;
      g.year = undefined;
      w.__epochApp.requestLoad();
    });
    const when = page.getByTestId('load-confirm-when');
    await expect(when).toBeVisible();
    await expect(when).not.toContainText('NaN');
    await expect(when).toHaveText('4000 BC');
  });

  test('PHILOSOPHY-NOTE-NO-SEPARATOR: the Science Advisor line separates the note and ends in one period', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      g.philosophyFirstNote = () => 'The Indians reached Philosophy first; no free advance.';
      g.playerCiv.researching = 'philosophy';
      g.playerCiv.researchGoal = null;
      g.playerCiv.techs = g.playerCiv.techs.filter((x: string) => x !== 'space_flight' && x !== 'philosophy');
      // Philosophy is not yet reachable on tiny: keep the science picker out of the way.
      (window as unknown as W).__epochApp.needsSciencePicker = () => false;
      (window as unknown as W).__epochApp.showAdvisors('overview');
    });
    await expect(page.getByTestId('advisor-science')).toBeVisible();
    const t = (await page.getByTestId('advisor-science').textContent())!;
    expect(t).toContain('Philosophy: The Indians reached Philosophy first; no free advance.');
    expect(t).not.toContain('advance..');
    expect(t).not.toContain('opens The Indians');
  });

  test('SCIENCE-CHIP-AMBIGUOUS: the overview Science chip says what is left and is not clipped', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      if (!civ.researching) civ.researching = 'alphabet';
      civ.researchProgress = Math.max(0, g.researchCost(civ, civ.researching) - 94);
    });
    await page.getByTestId('btn-advisors').click();
    const chip = page.locator('[data-testid="kpi-research"] .kpi-v');
    await expect(chip).toHaveText(/^94 left · (\d+ turns?|∞ turns)$/);
    await expect(chip.locator('span[title]')).toHaveAttribute('title', /^94 of \d+ beakers still to research$/);
    expect(await chip.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
});
