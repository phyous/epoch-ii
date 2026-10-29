/**
 * b230 QA: b184 (Babylonians T135-T200) and the b229 lows.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const B184 = () => fx('b184-1-t40.export.json.gz');
const load = async (page: Page, buf: Buffer = B184(), turn = 40) => {
  test.setTimeout(150_000);
  await loadExport(page, buf, turn);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};
const endTurn = async (page: Page) => {
  const t0 = await page.evaluate(() => { const a = (window as any).__epochApp; a.hideOverlay?.(); const t = a.game.turn as number; a.doEndTurnNow(); return t; });
  for (let k = 0; k < 80 && (await page.evaluate(() => (window as any).__epochGame.turn)) <= t0; k++) {
    await page.evaluate(() => {
      const b = document.querySelector('[data-testid="overlay"]:not(.hidden) [data-prod-id], [data-testid="overlay"]:not(.hidden) .prod-item') as HTMLElement | null;
      if (b) b.click(); else if (!document.querySelector('[data-testid="turn-report"]:not(.hidden)')) (window as any).__epochApp.hideOverlay?.();
    });
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1500);
};
const logTexts = (page: Page) => page.evaluate(() => ((window as any).__epochGame.logEntries ?? []).map((l: any) => `${l.turn}|${l.text}`) as string[]);

const B184_2 = () => fx('b184-2-end.export.json.gz');
const selectUnit = (page: Page, id: number) => page.evaluate((uid) => {
  const a = (window as any).__epochApp, g = a.game;
  g.selectedUnitId = uid; a.updateHUD?.(); a.renderActionBar?.();
}, id);
const away = async (page: Page) => { await page.mouse.move(5, 300); };
const B184_5 = () => fx('b184-5-end.export.json.gz');
const B184_7 = () => fx("b184-7-end.export.json.gz"); // T195

test('b230 SETTLER-AUTOREPEAT-STALL: Repeat and the advisor do not build another Settler while Settlers wait at home or food is stalled', async ({ page }) => {
  await load(page, B184_5(), 165);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game; const pid = g.config.playerCivId;
    const sumer = g.cities.find((c: any) => c.name === 'Sumer');
    sumer.size = Math.max(sumer.size, 3);
    sumer.production = null; sumer.autoProd = 'repeat';
    for (const u of g.units) if (u.civId === pid && u.typeId === 'settler') u.homeCityId = sumer.id;
    g.units = g.units.filter((u: any) => !(u.homeCityId === sumer.id && u.typeId !== 'settler'));
    const sw = g.unitSupportWarning(sumer, 'settler');
    g.playerProductionIdleQueue = [{ cityId: sumer.id, finishedId: 'settler', finishedName: 'Settler' }];
    a.autoChooseProduction();
    const viaRepeat = sumer.production;
    sumer.production = null; sumer.autoProd = 'advisor';
    const viaAdvisor = a.suggestProduction(sumer, true);
    return { viaRepeat, viaAdvisor, sw };
  });
  expect(r.sw).toBeFalsy();
  expect(r.viaRepeat).not.toBe('settler');
  expect(r.viaAdvisor).not.toBe('settler');
});

test('b230 TRADE-NO-ADVICE: broke at max tax, the Trade advisor gives the fix and Uruk\'s advised build is not an upkeep building', async ({ page }) => {
  await load(page, B184_7(), 195);
  await page.evaluate(() => (window as any).__epochApp.showAdvisors('trade'));
  await expect(page.getByTestId('trade-advice')).toContainText(/Marketplace, open trade routes, disband units/);
  await expect(page.getByTestId('trade-advice')).toContainText('Coinage (needs The Corporation)');
  const pick = await page.evaluate(() => { const a = (window as any).__epochApp; return a.suggestProduction(a.game.cities.find((c: any) => c.name === 'Uruk'), true); });
  expect(['library', 'temple', 'granary']).not.toContain(pick);
});

test('b230 SAVE-NO-TOAST: a named save is still confirmed in the Save dialog after the toast has gone', async ({ page }) => {
  await load(page, B184_7(), 195);
  await page.locator('#game').focus().catch(() => {});
  await page.keyboard.press('Control+s');
  await page.getByTestId('save-name-input').fill('b230 probe');
  await page.getByTestId('save-named-btn').click();
  await page.waitForTimeout(4500);
  await expect(page.getByTestId('ui-toast')).toBeHidden();
  await expect(page.getByTestId('save-done')).toContainText('Saved “b230 probe” (turn 195)');
});

test('b230 FIRST-CLICK-ADVISORS: with a research choice pending, the first Advisors click opens the Advisors', async ({ page }) => {
  await load(page, B184_7(), 195);
  await page.evaluate(() => { const c = (window as any).__epochGame.playerCiv; c.researching = null; c.researchGoal = null; });
  const pending = await page.evaluate(() => (window as any).__epochApp.needsSciencePicker());
  test.skip(!pending, 'research auto-chosen');
  await page.getByTestId('btn-advisors').click();
  await expect.poll(() => page.evaluate(() => (window as any).__epochApp.screen)).toBe('advisors');
});

test('b230 FIRST-CLICK-ENDTURN: End Turn Now with a window held behind the menu is not a silent no-op', async ({ page }) => {
  await load(page, B184_7(), 195);
  await page.evaluate(() => (window as any).__epochApp.showAdvisors('trade'));
  await expect(page.getByTestId('overlay')).not.toHaveClass(/hidden/);
  await page.evaluate(() => (window as any).__epochApp.menuEndTurn());
  await expect(page.getByTestId('ui-toast')).toContainText('Finish the open window first');
});
