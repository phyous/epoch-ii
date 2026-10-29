/**
 * b225 QA items on b183-41x (T696): hamburger after Diplomacy, Peace on a no-treaty card,
 * Government advice, research countdown, shield-strain warning once per change, default
 * save name never taken.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
import { tiny } from './b176-helpers';

const T696 = () => readFileSync(new URL('./fixtures/b183-41x-t696.export.json.gz', import.meta.url));
const load696 = async (page: Page) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await loadExport(page, T696(), 696);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};

test('b225 #1: after Meet Mao → X → Diplomacy X, one ☰ click opens the menu (also from a stale open panel)', async ({ page }) => {
  await load696(page);
  await page.locator('[data-testid="btn-diplo"]:visible').first().click();
  await page.getByTestId('diplo-meet-2').click();
  await expect(page.getByTestId('diplo-meeting')).toBeVisible();
  await page.locator('[data-testid="diplo-meeting"] .au-head__x').click();
  await expect(page.getByTestId('diplo-modal')).toBeVisible();
  await page.locator('[data-testid="diplo-modal"] .modal-x').first().click();
  await expect(page.locator('[data-testid="overlay"]')).toHaveClass(/hidden/);
  await page.locator('[data-testid="btn-menu"]:visible').click();
  await expect(page.getByTestId('menu-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('menu-panel')).toBeHidden();
  // A panel some path left un-hidden without saying so (aria-expanded false): one click opens.
  await page.evaluate(() => {
    (document.querySelector('[data-testid="menu-panel"]') as HTMLElement).hidden = false;
    document.querySelector('[data-testid="btn-menu"]')!.setAttribute('aria-expanded', 'false');
  });
  await page.locator('[data-testid="btn-menu"]:visible').click();
  await expect(page.getByTestId('menu-panel')).toBeVisible();
  await expect(page.locator('[data-testid="btn-menu"]:visible')).toHaveAttribute('aria-expanded', 'true');
});

test('b225 #2: a no-treaty card (Mao) offers Peace, which opens the audience on a peace offer', async ({ page }) => {
  await load696(page);
  await page.locator('[data-testid="btn-diplo"]:visible').first().click();
  await expect(page.getByTestId('diplo-treaty-2')).toContainText('No treaty');
  const peace = page.getByTestId('diplo-peace-2');
  await expect(peace).toBeVisible();
  await expect(peace).toBeEnabled();
  await peace.click();
  await expect(page.getByTestId('diplo-meeting')).toBeVisible();
});

test("b225 #3: the Government screen carries the Domestic Advisor's recommendation", async ({ page }) => {
  await load696(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp;
    const civ = a.game.playerCiv;
    a.showGov();
    const el = document.querySelector('[data-testid="gov-advice"]') as HTMLElement | null;
    return {
      text: el?.innerText ?? '',
      war: a.govAdviceText({ ...civ, atWar: [1], anarchyTurns: 0 }, ['collective', 'monarchy', 'commonwealth']),
      peace: a.govAdviceText({ ...civ, atWar: [], anarchyTurns: 0, government: 'monarchy' }, ['collective', 'monarchy', 'commonwealth']),
    };
  });
  expect(r.text).toMatch(/Domestic Advisor/);
  expect(r.war).toContain('Communism');
  expect(r.peace).toContain('recommend Democracy');
});

test('b225 #5: Radio counts 4, 3, 2, 1 at 62 beakers a turn from T696 (the estimate follows the beakers)', async ({ page }) => {
  await load696(page);
  const seen: number[] = [];
  for (let i = 0; i < 4; i++) {
    const r = await page.evaluate(() => {
      const w = window as any; const g = w.__epochGame; const a = w.__epochApp; const civ = g.playerCiv;
      const b = a.playerEmpireBeakers();
      return { t: g.turn, left: Math.ceil((g.researchCost(civ, civ.researching) - civ.researchProgress) / b), res: civ.researching };
    });
    expect(r.res).toBe('radio');
    seen.push(r.left);
    await page.evaluate(() => { const a = (window as any).__epochApp; a.hideOverlay?.(); a.doEndTurn(); });
    await page.waitForFunction((t) => (window as any).__epochGame.turn > t, r.t, { timeout: 60000 });
  }
  expect(seen).toEqual([4, 3, 2, 1]);
});

test('b225 #6: the "spends all N shields" warning is said once, not again when it lapses and returns or after a reload', async ({ page }) => {
  await load696(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const c = g.cities.find((x: any) => x.name === 'Pompeii');
    const real = g.upkeepAtRiskText.bind(g);
    const text = `${c.name} spends all 1 shield supporting its units, none to spare: test.`;
    let on = true;
    g.upkeepAtRiskText = (x: any) => (x === c ? (on ? text : '') : real(x));
    const said = () => a.foresightWarnings({ throttle: true }).filter((w: any) => w.text === text).length;
    const out: number[] = [];
    g.turn += 1; out.push(said());
    g.turn += 1; out.push(said());
    on = false; g.turn += 1; out.push(said());
    on = true; g.turn += 1; out.push(said());
    // A reload forgets the in-memory memo; the Log's copy still counts.
    a.upkeepRiskSeen.clear();
    g.logEntries.push(g.makeLogEntry(text, 'city', c, [g.config.playerCivId]));
    g.turn += 1; out.push(said());
    return out;
  });
  expect(r).toEqual([1, 0, 0, 0, 0]);
});

test("b225 #8: with no last save name, the '<Civ> <year>' default is bumped when a save already has it", async ({ page }) => {
  await tiny(page);
  await page.keyboard.press('Control+s');
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeFocused();
  const def = await input.inputValue();
  expect(def).toMatch(/^\S+ \d+ (BC|AD)$/);
  await page.getByTestId('save-named-btn').click();
  await expect(page.getByTestId('ui-toast')).toContainText(`Saved “${def}”`);
  // A reload forgets the session's last save name; the save itself stays.
  await page.reload();
  await tiny(page);
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-name-input')).toHaveValue(`${def}-2`);
});
