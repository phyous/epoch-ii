import { test, expect, type Page } from '@playwright/test';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
import { type W } from './b176-helpers';

const QA34 = () => gunzipSync(readFileSync(new URL('./fixtures/qa-b183-34x-t618.export.json.gz', import.meta.url)));

async function openAthens(page: Page, width: number) {
  await loadExport(page, QA34(), 618);
  await page.setViewportSize({ width, height: width > 500 ? 800 : 844 });
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const c = g.cities.find((x: any) => x.name === 'Athens');
    for (let k = 0; k < 6; k++) g.spawnUnit(c.civId, k % 2 ? 'horseman' : 'warrior', c.x, c.y);
    g.selectedCityId = c.id;
    w.__epochApp.showCity();
  });
  if (width < 500) await page.getByTestId('city-tab-units').click();
  await page.getByTestId('units-present').waitFor({ timeout: 15_000 });
}

/** Every visible trash button's centre hits that button, not a neighbour card's control. */
const trashHits = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid="present-disband"]')].map((b) => {
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) as HTMLElement | null;
      let sc: HTMLElement | null = b.parentElement;
      while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
      const cr = sc ? sc.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      const cy = r.y + r.height / 2;
      const vis = r.width > 0 && cy > Math.max(0, cr.top) + 2 && cy < Math.min(innerHeight, cr.bottom) - 2;
      return { vis, ok: !vis || !!hit?.closest('[data-testid="present-disband"]') && hit.closest('[data-testid="present-disband"]') === b, hit: hit?.dataset.testid ?? hit?.className, sc: sc?.className, cr: [cr.top, cr.bottom], r: [r.x, r.y, r.width, r.height] };
    })
  );

for (const width of [1280, 390]) {
  test(`b222 #1 @${width}: trash in the scrolled Units present grid disbands-arms that card, never activates a neighbour`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height: width > 500 ? 800 : 844 });
    await openAthens(page, width);
    expect(await page.evaluate(() => innerWidth)).toBe(width);
    const btns = page.getByTestId('present-disband');
    const n = await btns.count();
    expect(n).toBeGreaterThan(6);
    const target = btns.nth(n - 2);
    await target.scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(200);
    await target.scrollIntoViewIfNeeded();
    const hits = await trashHits(page);
    expect(hits.filter((h) => !h.ok), JSON.stringify(hits)).toEqual([]);
    const sel0 = await page.evaluate(() => (window as any).__epochGame.selectedUnitId);
    await target.click({ noWaitAfter: true });
    await expect(page.getByTestId('city-modal')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__epochGame.selectedUnitId)).toBe(sel0);
    await expect(target).toHaveText(/^Confirm/);
  });
}

/** b222 #2 ZERO-MOVES-ORDER: Engineers with 0 moves on pollution take Clean; it starts next turn. */
for (const width of [1280, 390]) {
  test(`b222 #2 @${width}: Clean ordered with 0 moves is kept and the tile is cleaned`, async ({ page }) => {
    test.setTimeout(120_000);
    await loadExport(page, readFileSync('e2e/fixtures/b183-41-end.export.json.gz'), 685);
    await page.setViewportSize({ width, height: 844 });
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); const g = a.game;
      const u = g.units.find((x: any) => x.id === 694); u.x = 9; u.y = 11; u.movesLeft = 0;
      g.selectedUnitId = 694; a.updateHUD();
    });
    const btn = page.locator('[data-testid="btn-clean-direct"]:visible').first();
    await expect(btn).toBeVisible();
    await expect(btn).not.toHaveAttribute('aria-disabled', 'true');
    const b = (await btn.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page.getByTestId('ui-toast')).toContainText(/next turn/);
    await expect(page.getByTestId('ui-toast')).not.toContainText('No moves left.');
    const st = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame as any;
      const u = g.units.find((x: any) => x.id === 694);
      const t0 = g.turn; const act = u.activity;
      let n = 0;
      while (n < 8 && g.map.tiles[11][9].pollution) { g.endTurn(); n++; }
      return { act, orders: u.orders, cleaned: !g.map.tiles[11][9].pollution, turns: g.turn - t0 };
    });
    expect(st.act).toBe('clean');
    expect(st.cleaned).toBe(true);
  });
}

/** b222 #3 TOAST-IN-REPORT: last turn's refusal toast is not a line on the next turn's card. */
test('b222 #3: a "No moves left." refusal stays a toast, off the next turn report', async ({ page }) => {
  test.setTimeout(120_000);
  await loadExport(page, readFileSync('e2e/fixtures/b183-41-end.export.json.gz'), 685);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.keyboard.press('Escape');
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const a = w.__epochApp as any; a.hideOverlay?.(); const g = a.game;
    const pid = g.config.playerCivId;
    const u = g.units.find((x: any) => x.id === 694); u.x = 9; u.y = 11;
    const n0 = g.logEntries.length;
    // A refused job (Clean where there is nothing to clean) is said once, not filed in the Log.
    const t = g.map.tiles[11][9]; const was = [t.pollution, t.fallout];
    t.pollution = false; t.fallout = false;
    u.movesLeft = 0; u.activity = undefined;
    g.improveTile(u, 'clean');
    [t.pollution, t.fallout] = was;
    const toast = g.statusMessage;
    const logged = g.logEntries.slice(n0).map((e: any) => e.text);
    // And any path that still files a refusal in the Log: the card leaves it out.
    const mk = (text: string, kind: string) => ({ ...g.makeLogEntry(text, kind, undefined, [pid]), turn: g.turn - 1 });
    const entries = [mk('No moves left.', 'info'), mk('Cannot work here.', 'info'), mk('Rome grew to size 9.', 'city')];
    a.showTurnReport(a.midTurnReportable(entries), g.turn);
    const el = document.querySelector('[data-testid="turn-report"]') as HTMLElement | null;
    return { toast, logged, text: el?.innerText ?? '' };
  });
  expect(r.text).toContain('Rome grew to size 9');
  expect(r.text).not.toContain('No moves left');
  expect(r.text).not.toContain('Cannot work here');
  expect(r.logged).toEqual([]);
  expect(r.toast).toBeTruthy();
});
