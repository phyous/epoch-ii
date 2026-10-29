import { test, expect, type Page } from '@playwright/test';

/**
 * DISBAND-CONFIRM-TIMEOUT — the first Disband press arms a 12 s window (b229: one shared window) that is visible
 * (the button reads 'Confirm? (Ns)' and counts down, with a draining bar); a second press
 * inside it disbands; when it lapses the button reverts and a toast says Disband was
 * cancelled; a press after that re-arms with the same feedback instead of doing nothing.
 * Same flow on the bar, in the More sheet (#79) and with Shift+D.
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

const spawnWarrior = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === pid);
    const u = g.spawnUnit(pid, 'warrior', city.x, city.y);
    g.selectedUnitId = u.id;
    (window as unknown as W).__epochApp.updateHUD();
    return u.id as number;
  });
const alive = (page: Page, id: number) => page.evaluate((id) => (window as unknown as W).__epochGame.units.some((u: any) => u.id === id), id);
const openMore = '[data-testid="action-sheet-more"]:not([hidden])';
const disbandBtn = (page: Page) => page.locator(`${openMore} [data-testid="btn-disband"], [data-testid="action-buttons"] [data-testid="btn-disband"]`).first();
const secondsLeft = async (page: Page) => Number(/Confirm\? \((\d+)s\)/.exec((await disbandBtn(page).textContent()) ?? '')?.[1] ?? NaN);

test.describe('DISBAND-CONFIRM-TIMEOUT', () => {
  test.describe.configure({ timeout: 60_000 });

  test('armed Disband shows a countdown and still confirms after 5 s', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    const id = await spawnWarrior(page);
    await page.getByTestId('btn-sheet-more').click();
    await disbandBtn(page).click();
    await expect(disbandBtn(page)).toContainText(/Confirm\? \(12s\)/);
    await expect(disbandBtn(page)).toHaveClass(/armed/);
    await expect(page.getByTestId('ui-toast')).toContainText('within 12 s');
    // b229 #10: the countdown holds under the pointer, so move off to watch it run.
    await page.mouse.move(5, 300);
    const first = await secondsLeft(page);
    await page.waitForTimeout(2200);
    const later = await secondsLeft(page);
    expect(later).toBeLessThan(first);
    expect(later).toBeGreaterThanOrEqual(5);
    // Past the old 3.5 s window: Confirm? still disbands.
    await page.waitForTimeout(2800);
    expect(await alive(page, id)).toBe(true);
    await expect(disbandBtn(page)).toContainText('Confirm?');
    await disbandBtn(page).click();
    await expect.poll(() => alive(page, id)).toBe(false);
  });

  test('when the arm lapses the button reverts with a toast, and the next press re-arms visibly', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    const id = await spawnWarrior(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.focusPlayShell?.());
    await page.keyboard.press('Shift+D');
    await expect(disbandBtn(page)).toContainText('Confirm? (12s)');
    // Lapse: the toast says so and no Confirm? is left anywhere.
    await expect(page.getByTestId('ui-toast')).toContainText('Disband cancelled', { timeout: 15_000 });
    await expect(page.locator('[data-testid="btn-disband"]').filter({ hasText: 'Confirm?' })).toHaveCount(0);
    await expect(page.locator('[data-testid="btn-disband"].armed')).toHaveCount(0);
    expect(await alive(page, id)).toBe(true);
    // A press after expiry re-arms (countdown + hint), it does not silently do nothing.
    await page.evaluate(() => (window as unknown as W).__epochApp.focusPlayShell?.());
    await page.keyboard.press('Shift+D');
    await expect(disbandBtn(page)).toContainText('Confirm? (12s)');
    await expect(page.getByTestId('ui-toast')).toContainText('Disband again');
    expect(await alive(page, id)).toBe(true);
    await page.keyboard.press('Shift+D');
    await expect.poll(() => alive(page, id)).toBe(false);
  });

  test('phone: the More-sheet Confirm? counts down and lapses back with a toast', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await boot(page);
    const id = await spawnWarrior(page);
    await page.getByTestId('btn-sheet-more').tap();
    await page.locator(`${openMore} [data-testid="btn-disband"]`).tap();
    await expect(page.locator(`${openMore} [data-testid="btn-disband"]`)).toContainText(/Confirm\? \(1[12]s\)/);
    await expect(page.getByTestId('ui-toast')).toContainText('Disband cancelled', { timeout: 16_000 });
    await expect(page.locator('[data-testid="btn-disband"]').filter({ hasText: 'Confirm?' })).toHaveCount(0);
    expect(await alive(page, id)).toBe(true);
    await ctx.close();
  });

  test('DISBAND-CONFIRM-TOAST: the arming hint goes as soon as the unit is disbanded, or the arm is cancelled', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    const toast = page.getByTestId('ui-toast');
    // Disbanded: the hint is gone at once (it used to linger for its full 1.8 s).
    let id = await spawnWarrior(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.focusPlayShell?.());
    await page.keyboard.press('Shift+D');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText('Disband again (tap, or Shift+D)');
    await page.keyboard.press('Shift+D');
    await expect.poll(() => alive(page, id)).toBe(false);
    // DISBAND-NO-FEEDBACK (b220): the hint is replaced by the result at once.
    await expect(toast.filter({ hasText: 'Disband again' })).toHaveCount(0, { timeout: 400 });
    await expect(toast).toContainText('disbanded');
    await page.evaluate(() => (window as unknown as W).__epochApp.hideToast?.());
    // Cancelled by selecting another unit: the hint goes with the arm.
    id = await spawnWarrior(page);
    const other = await spawnWarrior(page);
    await page.evaluate((id) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = id;
      w.__epochApp.updateHUD();
      w.__epochApp.focusPlayShell?.();
    }, id);
    await page.keyboard.press('Shift+D');
    await expect(toast).toContainText('Disband again');
    await page.evaluate((o) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = o;
      w.__epochApp.updateHUD();
    }, other);
    await expect(toast).toBeHidden({ timeout: 800 });
    await expect(page.locator('[data-testid="btn-disband"]').filter({ hasText: 'Confirm?' })).toHaveCount(0);
    expect(await alive(page, id)).toBe(true);
    // Back on the first unit, one press arms afresh (it is not still half-armed).
    await page.evaluate((id) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = id;
      w.__epochApp.updateHUD();
      w.__epochApp.focusPlayShell?.();
    }, id);
    await page.keyboard.press('Shift+D');
    await expect(disbandBtn(page)).toContainText('Confirm? (12s)');
    expect(await alive(page, id)).toBe(true);
  });
});
