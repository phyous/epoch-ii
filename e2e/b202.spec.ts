import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { headless, tiny, type W } from './b176-helpers';

/** b202: Goto stop wording, Science-rate chip, phone research chip, single import. */

const SHORT = /^(\w+) stopped (\d+) tiles? short of its Goto (?:near|in) \w+: /;

test.describe('GOTO-STOP-WORDING-UNEVEN', () => {
  function stage() {
    const { g, p, e } = headless();
    const gg = g as any;
    const s0 = g.units.find((x) => x.civId === p)!;
    const u = gg.spawnUnit(p, 'settler', s0.x, s0.y);
    return { g, gg, p, e, u };
  }
  test('an enemy sighted mid-Goto uses the "stopped N tiles short of its Goto near X: reason" form', () => {
    const { gg, e, u } = stage();
    const goal = { x: u.x + 4, y: u.y };
    u.orders = 'goto';
    u.gotoGoal = { ...goal };
    u.gotoPath = [{ x: u.x + 1, y: u.y }, { x: u.x + 2, y: u.y }, { x: u.x + 3, y: u.y }, goal];
    u.knownFoes = [];
    const f = gg.spawnUnit(e, 'legion', u.x + 1, u.y + 1); if (gg.gotoIgnoresFoe(u, f)) throw new Error('foe ignored: ' + JSON.stringify([gg.isThreatTo(f, u), f.x, f.y]));
    expect(gg.checkOrderInterrupt(u)).toBe(true);
    const line = String(gg.logEntries.at(-1).text);
    expect(line).toMatch(SHORT);
    expect(line).toMatch(/: \w+ \w+ sighted (?:near|in) \w+\.$/);
    expect(line.match(SHORT)![2]).toBe('4');
  });
  test('a Goto blocked by water uses the same form ("it cannot cross water without a ship")', () => {
    const { gg, u } = stage();
    expect(gg.gotoStopLine(u, { x: u.x + 2, y: u.y }, `${gg.getUnitType(u.typeId).name} cannot cross water without a ship.`, 'Goto blocked')).toMatch(/ stopped 2 tiles short of its Goto (?:near|in) \w+: it cannot cross water without a ship\.$/);
  });
});

for (const vp of [{ width: 1280, height: 800 }, { width: 1024, height: 768 }]) {
  test(`SCIENCE-RATE-CHIP-CLIPPED: the Science card's "50% science rate" chip fits (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await tiny(page);
    await page.evaluate(() => {
      const c = (window as unknown as W).__epochGame.playerCiv;
      c.scienceRate = 5; c.techs = c.techs.filter((t: string) => t !== 'theory_of_gravity'); c.researching = 'theory_of_gravity';
      (window as unknown as W).__epochApp.showAdvisors('overview');
    });
    const cards = page.locator('[data-testid="kpi-research"]').locator('..').locator('.kpi');
    await expect(cards.nth(2)).toContainText('50%');
    const clipped = await cards.evaluateAll((ks) => ks.flatMap((k) => [...k.children]).filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent));
    expect(clipped).toEqual([]);
  });
}

for (const w of [380, 400]) {
  test(`HUD-RESEARCH-CLIPPED-PHONE: the research chip shows "Theory of Gravity" and "The Republic" whole (${w}px)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 844 });
    await tiny(page);
    const well = await page.getByTestId('hud-science').evaluate((el) => (el as HTMLElement).offsetHeight);
    for (const id of ['theory_of_gravity', 'the_republic']) {
      await page.evaluate((id) => { const a = (window as unknown as W).__epochApp, c = a.game.playerCiv; c.techs = c.techs.filter((t: string) => t !== id); c.researching = id; a.syncHudResearch(); }, id);
      const m = await page.locator('.hud-science-label').evaluate((el) => ({ t: el.textContent, sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight }));
      expect(m.sw, JSON.stringify(m)).toBeLessThanOrEqual(m.cw + 1);
      expect(m.sh, JSON.stringify(m)).toBeLessThanOrEqual(m.ch + 1);
      expect(await page.getByTestId('hud-science').evaluate((el) => (el as HTMLElement).offsetHeight)).toBe(well);
    }
  });
}

const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b182-10-on164.export.json.gz', import.meta.url)));
function imported(page: Page): Promise<number> {
  return page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('epoch-ii-save-index') || '{}') as Record<string, { name?: string }>).filter((m) => /^Imported: /.test(m.name ?? '')).length);
}
test.describe('IMPORT-DOUBLE', () => {
  test('a repeated change event on the picker imports the file once', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    await page.getByTestId('import-save').waitFor({ state: 'attached' });
    await page.evaluate(() => {
      HTMLInputElement.prototype.click = function () { (window as any).__pick = this; };
      (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
    });
    await page.locator('#import-file-input').setInputFiles({ name: 'r.json', mimeType: 'application/json', buffer: SAVE });
    await page.evaluate(() => (window as any).__pick.dispatchEvent(new Event('change')));
    await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
    await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn === 171);
    await page.waitForTimeout(400);
    expect(await imported(page)).toBe(1);
  });
  test('a doubled Import click whose two pickers both get the file imports it once', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    await page.getByTestId('import-save').waitFor({ state: 'attached' });
    await page.evaluate(() => {
      const w = window as any; w.__picks = [];
      HTMLInputElement.prototype.click = function () { w.__picks.push(this); };
      const b = document.querySelector('[data-testid="import-save"]') as HTMLElement;
      b.click(); b.click();
    });
    // The second picker replaced the first; hand the same file to both (the first's dialog was still open).
    await page.locator('#import-file-input').setInputFiles({ name: 'r.json', mimeType: 'application/json', buffer: SAVE });
    await page.evaluate(async () => {
      const w = window as any; const [first, second] = w.__picks as HTMLInputElement[];
      const dt = new DataTransfer(); dt.items.add(second.files![0]!);
      first.files = dt.files; first.dispatchEvent(new Event('change'));
    });
    await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
    await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn === 171);
    await page.waitForTimeout(400);
    expect(await imported(page)).toBe(1);
  });
});

test('NAMED-SAVE-SILENT-DROP: a Save press that does not commit says "Not saved yet" and saves nothing', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.keyboard.type('b182-14-t230');
  await expect(page.getByTestId('save-name-input')).toHaveValue('b182-14-t230');
  await page.evaluate(() => (document.querySelector('[data-testid="save-named-btn"]') as HTMLElement).click());
  await expect(page.getByTestId('ui-toast')).toContainText('Not saved yet');
  expect(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('epoch-ii-save-index') || '{}') as Record<string, { name?: string }>).some((m) => m.name === 'b182-14-t230'))).toBe(false);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ui-toast')).toContainText('Saved “b182-14-t230”');
  await expect(page.locator('.sv-name', { hasText: 'b182-14-t230' })).toHaveCount(1);
});
