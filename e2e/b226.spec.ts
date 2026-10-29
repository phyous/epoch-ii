/**
 * b226 QA items on b183-41x / qa191 (T703): Disband Confirm on one ordinary click, Domestic
 * Advisor war wording, turn-report summary once per change, Pompeii's shield warnings agree,
 * Save Overwrite? cancel, Engineers plurals, research overflow, age pill.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

const T703 = () => readFileSync(new URL('./fixtures/qa191-b183-t703.export.json.gz', import.meta.url));
const load703 = async (page: Page, mutate?: (d: any) => void) => {
  test.setTimeout(120_000);
  await loadExport(page, T703(), 703, mutate);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};
const selectWarrior = (page: Page) => page.evaluate(() => {
  const a = (window as any).__epochApp; const g = a.game;
  const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'warrior');
  u.fortified = false; u.orders = null; u.sentry = false; g.selectedUnitId = u.id; a.updateHUD(); return u.id as number;
});
const alive = (page: Page, id: number) => page.evaluate((i) => (window as any).__epochGame.units.some((u: any) => u.id === i), id);

for (const where of ['bar', 'unit panel'] as const) {
  test(`b226 #1: Disband Confirm (${where}) disbands on one ordinary click, even after the pointer rested on it past 8 s`, async ({ page }) => {
    await load703(page);
    const id = await selectWarrior(page);
    let sel = '[data-testid="unit-panel-disband"]:visible';
    if (where === 'bar') {
      const more = page.locator('[data-testid="btn-sheet-more"]:visible');
      if (await more.count()) await more.first().click();
      sel = '[data-action="disband"]:visible';
    }
    const btn = page.locator(sel).first();
    await btn.click();
    await expect(btn).toContainText('Confirm');
    // The player reads the button (cursor still on it) longer than the 8 s window, then clicks.
    await page.waitForTimeout(9_500);
    expect(await alive(page, id)).toBe(true);
    await expect(page.locator(sel).first()).toContainText('Confirm');
    await page.locator(sel).first().click();
    await expect.poll(() => alive(page, id)).toBe(false);
  });
}

test('b226 #2: at war with only the Barbarians, the Domestic Advisor does not say "we are at war"', async ({ page }) => {
  await load703(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const civ = a.game.playerCiv;
    a.showGov();
    return {
      atWar: [...civ.atWar],
      text: (document.querySelector('[data-testid="gov-advice"]') as HTMLElement | null)?.innerText ?? '',
      real: a.govAdviceText({ ...civ, atWar: [19, 2], anarchyTurns: 0 }, ['collective', 'monarchy', 'commonwealth']),
    };
  });
  expect(r.atWar).toEqual([19]);
  expect(r.text).toMatch(/Domestic Advisor/);
  expect(r.text).not.toMatch(/at war/);
  expect(r.real).toMatch(/we are at war/);
});

test("b226 #3: the turn report's advisor summary lines are said once, and again only when they change", async ({ page }) => {
  await load703(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.foresightWarnings = () => [];
    const report = () => {
      g.turn += 1;
      a.showTurnReport([], g.turn);
      return (document.querySelector('[data-testid="turn-report"]') as HTMLElement | null)?.innerText ?? '';
    };
    const out = [report(), report()];
    // A change in the line (one more city without a garrison) is news again.
    const city = g.cities.find((c: any) => c.civId === g.config.playerCivId && c.name === 'Rome');
    const guards = g.units.filter((u: any) => u.civId === g.config.playerCivId && u.x === city.x && u.y === city.y);
    for (const u of guards) { u.x = -50; }
    out.push(report());
    return out;
  });
  expect(r[0]).toMatch(/no spare shields/);
  expect(r[0]).toMatch(/without a garrison/);
  expect(r[1]).not.toMatch(/no spare shields/);
  expect(r[1]).not.toMatch(/without a garrison/);
  expect(r[1]).not.toMatch(/only the Barbarians/);
  expect(r[2]).toMatch(/3 cities without a garrison/);
  expect(r[2]).not.toMatch(/no spare shields/);
});
