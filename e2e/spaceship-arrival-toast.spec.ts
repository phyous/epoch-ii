import { test, expect, type Page } from '@playwright/test';

/**
 * SPACESHIP-ARRIVAL-QUIET-AFTER-CONTINUE — after Continue playing, a colony ship that
 * lands gets a one-shot toast (and stack pill); the result stands; no victory/defeat
 * modal; the HUD space chip clears; the turn-report line stays.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page, url = '/?scenario=tiny'): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto(url);
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

/** Put a rival ship in flight (arriving `inTurns` from now) from its capital. */
async function rivalFlight(page: Page, inTurns: number): Promise<number> {
  return page.evaluate((inTurns) => {
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    const cap =
      g.cities.find((c: any) => c.civId !== pid && c.civId !== 19 && c.buildings.includes('palace')) ??
      g.cities.find((c: any) => c.civId !== pid);
    if (!cap.buildings.includes('palace')) cap.buildings.push('palace');
    const civ = g.civs[cap.civId];
    civ.space = {
      structure: 9,
      component: 2,
      module: 3,
      launchedTurn: g.turn - 5,
      arrivalTurn: g.turn + inTurns,
      successAtLaunch: 1,
      launchCityId: cap.id,
    };
    if (!g.playerCiv.met.includes(civ.id)) g.playerCiv.met.push(civ.id);
    return civ.id as number;
  }, inTurns);
}

test.describe('SPACESHIP-ARRIVAL-QUIET-AFTER-CONTINUE', () => {
  test('after Continue playing a rival arrival fires a one-shot toast; chip clears; result stands', async ({ page }) => {
    await boot(page);
    const rivalId = await rivalFlight(page, 0);
    const r = await page.evaluate((rivalId) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.victory = { type: 'time', winnerCivId: null, message: 'Time is up.' };
      g.continuedAfterVictory = true;
      g.screen = 'playing';
      const before = JSON.stringify(g.victory);
      const logN = g.logEntries.length;
      g.tickSpaceRace();
      const queued = [...(g.playerSpaceArrivals ?? [])];
      w.__epochApp.updateHUD();
      const toast = document.querySelector('[data-testid="ui-toast"]') as HTMLElement | null;
      const notif = [...document.querySelectorAll('[data-testid="notif-text"]')].map((el) => el.textContent ?? '');
      const sp = g.civs[rivalId].space;
      return {
        arrived: !!sp.arrived,
        victory: JSON.stringify(g.victory) === before,
        screen: g.screen,
        gameOver: g.gameOver,
        lines: g.logEntries.slice(logN).map((e: any) => e.text),
        chipHidden: document.querySelector('[data-testid="hud-space"]')!.classList.contains('hidden'),
        queued,
        toastText: toast?.textContent ?? '',
        toastHidden: !!toast?.classList.contains('hidden'),
        notif,
        queueAfter: [...(g.playerSpaceArrivals ?? [])],
      };
    }, rivalId);
    expect(r.arrived).toBe(true);
    expect(r.victory).toBe(true);
    expect(r.screen).toBe('playing');
    expect(r.gameOver).toBe(false);
    expect(r.lines.join(' ')).toMatch(/colony ship reached the Far Star \(after the game's end: the result stands\)/);
    expect(r.chipHidden).toBe(true);
    // Queued before updateHUD, consumed after — toast must fire once.
    expect(r.queued.length).toBe(1);
    expect(r.queueAfter).toEqual([]);
    expect(r.toastHidden).toBe(false);
    expect(r.toastText).toMatch(/colony ship reached the Far Star \(after the game's end: the result stands\)/);
    expect(r.notif.some((t) => /colony ship reached the Far Star/.test(t))).toBe(true);
    // A second HUD refresh must not re-toast the same landing.
    const again = await page.evaluate(() => {
      const w = window as unknown as W;
      const toast = document.querySelector('[data-testid="ui-toast"]') as HTMLElement;
      toast.classList.add('hidden');
      toast.textContent = '';
      w.__epochApp.updateHUD();
      return {
        text: toast.textContent ?? '',
        hidden: toast.classList.contains('hidden'),
        queue: [...(w.__epochGame.playerSpaceArrivals ?? [])],
      };
    });
    expect(again.queue).toEqual([]);
    expect(again.hidden).toBe(true);
    expect(again.text).toBe('');
  });

  test("the player's own post-continue arrival also toasts once; no second victory", async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      g.victory = { type: 'conquest', winnerCivId: pid, message: 'Won.' };
      g.continuedAfterVictory = true;
      g.screen = 'playing';
      const cap = g.cities.find((c: any) => c.civId === pid && c.buildings.includes('palace'))!;
      g.playerCiv.space = {
        structure: 9,
        component: 2,
        module: 3,
        launchedTurn: g.turn - 3,
        arrivalTurn: g.turn,
        successAtLaunch: 1,
        launchCityId: cap.id,
      };
      g.tickSpaceRace();
      w.__epochApp.updateHUD();
      const toast = document.querySelector('[data-testid="ui-toast"]') as HTMLElement | null;
      return {
        own: !!g.playerCiv.space.arrived,
        victory: g.victory.type,
        screen: g.screen,
        toast: toast?.textContent ?? '',
        toastShown: !!toast && !toast.classList.contains('hidden'),
      };
    });
    expect(r.own).toBe(true);
    expect(r.victory).toBe('conquest');
    expect(r.screen).toBe('playing');
    expect(r.toastShown).toBe(true);
    expect(r.toast).toMatch(/^Our colony ship reached the Far Star/);
  });

  test('End Turn after Continue: arrival is in the turn report and the toast fires', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const cap =
        g.cities.find((c: any) => c.civId !== pid && c.civId !== 19 && c.buildings.includes('palace')) ??
        g.cities.find((c: any) => c.civId !== pid);
      if (!cap.buildings.includes('palace')) cap.buildings.push('palace');
      g.civs[cap.civId].space = {
        structure: 9,
        component: 2,
        module: 3,
        launchedTurn: g.turn - 5,
        arrivalTurn: g.turn + 1, // lands on the next turn (after End Turn advances)
        successAtLaunch: 1,
        launchCityId: cap.id,
      };
      if (!g.playerCiv.met.includes(cap.civId)) g.playerCiv.met.push(cap.civId);
      g.victory = { type: 'time', winnerCivId: null, message: 'Time is up.' };
      g.continuedAfterVictory = true;
      g.screen = 'playing';
      for (const u of g.units) if (u.civId === pid) u.movesLeft = 0;
      w.__epochApp.updateHUD();
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    await expect(page.getByTestId('turn-report')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('turn-report')).toContainText(
      /colony ship reached the Far Star \(after the game's end: the result stands\)/
    );
    await expect(page.getByTestId('ui-toast')).toContainText(
      /colony ship reached the Far Star \(after the game's end: the result stands\)/
    );
    await expect(page.getByTestId('ui-toast')).not.toHaveClass(/hidden/);
    await expect(page.getByTestId('play-screen')).toBeVisible();
    await expect(page.locator('[data-testid="victory-screen"], [data-testid="defeat-screen"]')).toHaveCount(0);
    await expect(page.getByTestId('hud-space')).toHaveClass(/hidden/);
  });
});
