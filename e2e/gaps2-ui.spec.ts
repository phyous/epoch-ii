import { test, expect, type Page } from '@playwright/test';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * great/gaps2: tutorial help (GEN-24), instant advice (GEN-25), Always wait at end of
 * turn (GEN-21), clickable unit list (UI-46), lost wonders in the Wonders report (WON-05).
 * Screenshots (JPEG q55) land in docs/design/gaps2/.
 */
type W = Window & { __epochGame: any; __epochApp: any };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.resolve(HERE, '../docs/design/gaps2');

async function boot(page: Page, opts: { tips?: boolean; prefs?: Record<string, boolean> } = {}) {
  await page.addInitScript(
    ([tips, prefs]) => {
      (window as unknown as { __epochTutorial?: boolean }).__epochTutorial = !!tips;
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      if (!tips) localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
      else localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: false, seen: ['found', 'research', 'move', 'explore', 'huts', 'city', 'endturn'] }));
      if (prefs) localStorage.setItem('epoch-ii-options2', JSON.stringify(prefs));
    },
    [!!opts.tips, opts.prefs ?? null] as const
  );
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    const a = w.__epochApp;
    a.sciencePickerGate = false;
    a.productionPickerGate = false;
    a.hideOverlay();
    a.screen = 'playing';
    w.__epochGame.screen = 'playing';
  });
}

async function foundCity(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    const s = g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler);
    const c = g.spawnCity(pid, s.x, s.y, 1);
    w.__epochApp.updateHUD();
    return c.id;
  });
}

test.describe('gaps2: tutorial, advice, unit list, options', () => {
  test('GEN-24 tutorial card explains the first city; Turn off disables it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page, { tips: true });
    await foundCity(page);
    const card = page.getByTestId('tutorial-card');
    await expect(card).toBeVisible({ timeout: 5000 });
    await expect(card).toHaveAttribute('data-tutorial', 'city');
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/tutorial-1440.jpg`, type: 'jpeg', quality: 55 });
    await page.getByTestId('tutorial-ok').click();
    await expect(card).toHaveCount(0);
    // Next concept (growth) appears once it happens; "Turn off" silences the rest.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.cities.find((c: any) => c.civId === g.config.playerCivId).size = 3;
      w.__epochApp.updateHUD();
    });
    await expect(page.getByTestId('tutorial-card')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('tutorial-off').click();
    const off = await page.evaluate(() => JSON.parse(localStorage.getItem('epoch-ii-options2') ?? '{}').tutorial);
    expect(off).toBe(false);
  });

  test('GEN-24 tutorial card on a phone', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, baseURL: test.info().project.use.baseURL });
    const page = await ctx.newPage();
    await boot(page, { tips: true });
    await foundCity(page);
    await expect(page.getByTestId('tutorial-card')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/tutorial-390.jpg`, type: 'jpeg', quality: 55 });
    await ctx.close();
  });

  test('GEN-25 instant advice marks the advised production row', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page);
    const id = await foundCity(page);
    await page.evaluate((cid) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.id === cid);
      // Undefended: the Military adviser names a defender.
      g.units = g.units.filter((u: any) => !(u.x === c.x && u.y === c.y && !g.getUnitType(u.typeId).settler) || u.civId !== c.civId);
      w.__epochApp.cityProdTab = 'units';
      w.__epochApp.openCityById(cid);
    }, id);
    await expect(page.locator('[data-testid^="prod-advice-"]').first()).toBeVisible({ timeout: 5000 });
    await page.locator('[data-testid^="prod-advice-"]').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/advice-1440.jpg`, type: 'jpeg', quality: 55 });
    // Off in Game Options: no chips.
    await page.evaluate(() => {
      localStorage.setItem('epoch-ii-options2', JSON.stringify({ instantAdvice: false }));
      (window as unknown as W).__epochApp.showCity();
    });
    await expect(page.locator('[data-testid^="prod-advice-"]')).toHaveCount(0);
  });

  test('UI-46 clicking a unit in the list activates it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page);
    const ids = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const s = g.units.find((u: any) => u.civId === pid);
      const a = g.spawnUnit(pid, 'warrior', s.x, s.y);
      const b = g.spawnUnit(pid, 'archer', s.x, s.y);
      b.orders = 'sentry';
      g.selectedUnitId = a.id;
      w.__epochApp.updateHUD();
      return { a: a.id, b: b.id };
    });
    const list = page.locator('[data-testid="unit-panel"] [data-testid="unit-stack"]');
    await expect(list).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/unit-stack-1440.jpg`, type: 'jpeg', quality: 55, clip: { x: 1440 - 420, y: 0, width: 420, height: 900 } });
    await page.getByTestId(`unit-stack-${ids.b}`).click();
    const r = await page.evaluate((bid) => {
      const g = (window as unknown as W).__epochGame;
      return { sel: g.selectedUnitId, orders: g.units.find((u: any) => u.id === bid).orders };
    }, ids.b);
    expect(r.sel).toBe(ids.b);
    expect(r.orders).toBeNull();
  });

  test('GEN-21 with "Always wait" off the turn ends once every unit has orders', async ({ page }) => {
    await boot(page, { prefs: { alwaysWait: false } });
    await foundCity(page);
    const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.fortified = true;
      for (const c of g.cities.filter((x: any) => x.civId === g.config.playerCivId)) c.production = c.production ?? 'warrior';
      const civ = g.playerCiv;
      if (!civ.researching) civ.researching = g.availableTechs?.(civ)?.[0] ?? civ.researching;
      w.__epochApp.updateHUD();
    });
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn), { timeout: 10_000 }).toBeGreaterThan(t0);
  });

  test('GEN-21 default: the turn waits for the player', async ({ page }) => {
    await boot(page);
    await foundCity(page);
    const t0 = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.fortified = true;
      w.__epochApp.updateHUD();
      return g.turn;
    });
    await page.waitForTimeout(2000);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(t0);
  });

  test('WON-05 a wonder destroyed with its city is listed as lost', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const ru = g.units.find((u: any) => u.civId !== g.config.playerCivId && !g.civs[u.civId].isBarbarian);
      const rival = g.cities.find((c: any) => c.civId !== g.config.playerCivId) ?? g.spawnCity(ru.civId, ru.x, ru.y, 1);
      rival.buildings.push('pyramids');
      g.destroyCity(rival, `${rival.name} was destroyed.`, [rival.civId]);
      w.__epochApp.showToast?.('x');
    });
    await page.keyboard.press('F7');
    await expect(page.locator('[data-testid="wonder-row-pyramids"] [data-testid="wonder-lost"]')).toBeVisible();
  });
});

test.describe('gaps2: Graphic Options (GEN-22)', () => {
  test('Wonder movies off skips the wonder set piece; the options list every Civ II toggle', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __epochMoments?: string }).__epochMoments = 'full';
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
      localStorage.setItem('epoch-ii-options2', JSON.stringify({ wonderMovies: false, throneRoom: false }));
    });
    await page.goto('/?scenario=tiny');
    await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
      w.__epochApp.moments.reset();
      const g = w.__epochGame;
      const a = w.__epochApp;
      const pid = g.config.playerCivId;
      const s = g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler);
      g.foundCity(s);
      const cap = g.cities.find((c: any) => c.civId === pid);
      cap.production = 'colossus';
      cap.shields = g.prodCost('colossus');
      if (!g.playerCiv.techs.includes('bronze_working')) g.playerCiv.techs.push('bronze_working');
      if (!g.playerCiv.researching) g.playerCiv.researching = 'alphabet';
      g.playerProductionIdleQueue = [];
      g.pendingPrompts = [];
      g.pendingDiplomacy = [];
      a.productionPickerGate = false;
      a.sciencePickerGate = false;
      a.hideOverlay();
      a.screen = 'playing';
      g.screen = 'playing';
      a.doEndTurn();
    });
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.cities.some((c: any) => c.buildings.includes('colossus'))), { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(1500);
    await expect(page.getByTestId('moment-wonder')).toHaveCount(0);
    await expect(page.getByTestId('moment-palace')).toHaveCount(0);
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    for (const id of ['opt-throneRoom', 'opt-diploPortraits', 'opt-highCouncil', 'opt-wonderMovies', 'opt-alwaysWait', 'opt-instantAdvice', 'opt-tutorial']) {
      await expect(page.getByTestId(id)).toBeAttached();
    }
    await expect(page.getByTestId('opt-wonderMovies')).toHaveText('Off');
  });
});
