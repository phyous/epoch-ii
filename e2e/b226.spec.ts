/**
 * b226 QA items on b183-41x / qa191 (T703): Disband Confirm on one ordinary click, Domestic
 * Advisor war wording, turn-report summary once per change, Pompeii's shield warnings agree,
 * Save Overwrite? cancel, Engineers plurals, research overflow, age pill.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
import { tiny } from './b176-helpers';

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

test("b226 #4: Pompeii's two shield-support warnings agree (the Rifleman build never finishes; only buying it would cost a unit)", async ({ page }) => {
  await load703(page);
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const c = g.cities.find((x: any) => x.name === 'Pompeii');
    c.production = 'rifleman';
    a.openCityById(c.id);
  });
  const body = page.getByTestId('city-modal');
  await expect(body).toContainText('Pompeii spends all 1 shield supporting its units');
  await expect(body).toContainText('Rifleman never finishes at 0 shields a turn. If you buy it: Pompeii makes 1 shield, upkeep would be 2');
  await expect(body).not.toContainText('disbanded next turn');
});

test('b226 #5: an armed "Overwrite?" in the Save dialog has a Cancel, and a click elsewhere disarms it', async ({ page }) => {
  await tiny(page);
  await page.keyboard.press('Control+s');
  await page.getByTestId('save-name-input').fill('b226-keep');
  await page.getByTestId('save-named-btn').click();
  await expect(page.getByTestId('ui-toast')).toContainText('Saved “b226-keep”');
  const row = page.locator('[data-testid^="save-row-"]').filter({ hasText: 'b226-keep' }).first();
  const btn = row.locator('[data-save-to]');
  const turnOf = () => page.evaluate(() => Object.keys(localStorage).length);
  const before = await turnOf();
  await btn.click();
  await expect(btn).toHaveText('Overwrite?');
  const cancel = row.locator('[data-save-cancel]');
  await expect(cancel).toBeVisible();
  await cancel.click();
  await expect(btn).toHaveText('Save here');
  await expect(row.locator('[data-save-cancel]')).toHaveCount(0);
  // Arm again, then click a neutral spot (the row's title): disarmed, nothing saved.
  await btn.click();
  await expect(btn).toHaveText('Overwrite?');
  await row.locator('.sv-info').click();
  await expect(btn).toHaveText('Save here');
  // The next press arms again (it is not taken as the second press of the old arm).
  await btn.click();
  await expect(btn).toHaveText('Overwrite?');
  expect(await turnOf()).toBe(before);
});

test('b226 #6: a support disband of Engineers reads "one of its Engineers … 2 Engineers left" (no "one Engineers", no "Engineerss")', async ({ page }) => {
  await load703(page);
  const text = await page.evaluate(() => {
    const g = (window as any).__epochGame; const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.name === 'Rome');
    const us = [0, 1, 2].map(() => { const u = g.spawnUnit(pid, 'engineers', c.x, c.y); u.homeCityId = c.id; return u; });
    g.disbandForSupport(us[0], c, 'shields');
    return String(g.logEntries[g.logEntries.length - 1].text);
  });
  expect(text).toContain('Rome cannot support one of its Engineers — unit disbanded; 2 Engineers left.');
  expect(text).not.toMatch(/Engineerss|one Engineers/);
});

test('b226 #7: research overflow as in Civ II: the completing city’s surplus is lost, later cities carry to the next pick', async ({ page }) => {
  await load703(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game; const civ = g.playerCiv;
    let cost = 0;
    const run = (parts: number[]) => {
      civ.techs = civ.techs.filter((t: string) => t !== 'radio');
      cost = g.researchCost(civ, 'radio');
      civ.researching = 'radio';
      civ.researchProgress = cost - 10;
      g.researchBeakerParts = () => parts;
      g.processCivEconomy(civ);
      return { got: civ.techs.includes('radio'), left: civ.researchProgress - (civ.techs.includes('radio') ? 0 : cost) };
    };
    const multi = run([30, 20, 5]);
    const one = run([30]);
    const short = run([4, 5]);
    // The pick after a discovery starts with the carried beakers.
    run([30, 20, 5]);
    const known = new Set(civ.techs);
    let picked: string | null = null;
    for (const id of ['recycling', 'computers', 'refining', 'electronics', 'automobile', 'mass_production', 'refrigeration', 'electricity', 'economics', 'theology']) {
      if (known.has(id)) continue;
      a.beginResearchFromPicker(id);
      if (civ.researching === id) { picked = id; break; }
    }
    return { multi, one, short, picked, after: civ.researchProgress };
  });
  expect(r.multi).toEqual({ got: true, left: 25 });
  expect(r.one).toEqual({ got: true, left: 0 });
  expect(r.short).toEqual({ got: false, left: -1 });
  expect(r.picked).not.toBeNull();
  expect(r.after).toBe(25);
});

test("b226 #8: the tech tree's era pill names the era as its column does ('Modern Age')", async ({ page }) => {
  await load703(page);
  await page.evaluate(() => {
    const a = (window as any).__epochApp;
    a.techSelectedId = 'computers';
    a.showTech();
  });
  const pill = page.getByTestId('tech-detail-era');
  await expect(pill).toHaveText('Modern Age');
  const cols = await page.locator('.tech-era-label').allInnerTexts();
  expect(cols.map((t) => t.toLowerCase())).toContain('modern age');
  expect((await pill.innerText()).toLowerCase()).toBe('modern age');
});
