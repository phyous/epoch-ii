import { test, expect, type Page } from '@playwright/test';

/** b183 JOIN-TOAST-SHORT: the Join City confirmation stays up well past the 1.8s default. */
type W = any;
async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`JOIN-TOAST-SHORT ${vp.width}: "grows to size" stays readable for 3.5s after Join City`, async ({ page }) => {
    await page.setViewportSize(vp);
    await tiny(page);
    const name = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      g.units = g.units.filter((u: any) => u.civId !== p || u.x !== c.x || u.y !== c.y);
      const s = g.spawnUnit(p, 'settler', c.x, c.y);
      s.homeCityId = c.id;
      g.selectedUnitId = s.id;
      w.__epochApp.hideOverlay?.();
      w.__epochApp.updateHUD();
      w.__epochApp.focusPlayShell?.();
      return c.name as string;
    });
    await page.keyboard.press('j');
    const toast = page.getByTestId('ui-toast');
    await expect(toast).toContainText(`${name} grows to size`);
    await page.waitForTimeout(3500);
    await expect(toast).toBeVisible();
    await expect(toast).toContainText(`${name} grows to size`);
  });
}
