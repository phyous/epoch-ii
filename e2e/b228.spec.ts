/**
 * b228 QA on qa192pr (T734).
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

const T734 = () => readFileSync(new URL('./fixtures/qa192pr-b183-t734.export.json.gz', import.meta.url));
const load = async (page: Page) => {
  test.setTimeout(120_000);
  await loadExport(page, T734(), 734);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};

const endTurn = async (page: Page) => {
  const t0 = await page.evaluate(() => { const a = (window as any).__epochApp; a.hideOverlay?.(); a.doEndTurnNow(); return a.game.turn as number; });
  for (let k = 0; k < 80 && (await page.evaluate(() => (window as any).__epochGame.turn)) <= t0; k++) {
    await page.evaluate(() => {
      const b = document.querySelector('[data-testid="overlay"]:not(.hidden) [data-prod-id], [data-testid="overlay"]:not(.hidden) .prod-item') as HTMLElement | null;
      if (b) b.click(); else if (!document.querySelector('[data-testid="turn-report"]:not(.hidden)')) (window as any).__epochApp.hideOverlay?.();
    });
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1500);
};

test('b228: a report line unchanged from last turn is not badged "this turn" again, and Pompeii says it stops repeating once', async ({ page }) => {
  test.setTimeout(300_000);
  await load(page);
  const seen: { turn: number; rep: string[]; chips: [string, string][] }[] = [];
  for (let i = 0; i < 5; i++) {
    await endTurn(page);
    seen.push(await page.evaluate(() => ({
      turn: (window as any).__epochGame.turn,
      rep: [...document.querySelectorAll('[data-testid="turn-report"] .turn-report-text')].map((e) => (e.firstChild?.textContent ?? '').replace(/^⚠\s*/, '')),
      chips: [...document.querySelectorAll('[data-testid="notif"]')].map((e) => [e.querySelector('.notif-text')?.textContent ?? '', e.querySelector('.notif-when')?.textContent ?? ''] as [string, string]),
    })));
  }
  const stops = seen.filter((s) => s.rep.some((t) => /stops repeating/.test(t)));
  expect(stops.length).toBe(1);
  for (let k = 1; k < seen.length; k++) {
    for (const [text, when] of seen[k]!.chips) {
      if (seen[k - 1]!.rep.some((t) => t.startsWith(text.slice(0, 50)))) expect(`${text} | ${when}`).not.toMatch(/\| this turn$/);
    }
  }
  // QA's wording (Athens/Pompeii/Ravenna blocked-tile warnings): "a Chinese Engineers unit".
  const all = seen.flatMap((s) => s.rep).join('\n');
  expect(all).toContain('a Chinese Engineers unit');
  expect(all).not.toMatch(/a Chinese Engineers(?! unit)/);
});

const T741 = () => readFileSync(new URL('./fixtures/qa193pr-b183-t741.export.json.gz', import.meta.url));
const load741 = async (page: Page) => {
  test.setTimeout(120_000);
  await loadExport(page, T741(), 741);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};

test('b228 #1: the climate card waits for the open turn report to close', async ({ page }) => {
  await load741(page);
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.showTurnReport([], g.turn);
    g.pendingWorldEvent = { kind: 'warming', desert: 2, flooded: 3, nearPlayer: 1, polluted: 80 };
    a.showWorldEventCard();
  });
  await expect(page.getByTestId('turn-report')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByTestId('world-event-card')).toHaveCount(0);
  await page.evaluate(() => (window as any).__epochApp.hideTurnReport(true));
  await expect(page.getByTestId('world-event-card')).toBeVisible();
});

test('b228 #2: Coinage at 0 shields is not listed first and starting it gives no "will never finish" warning', async ({ page }) => {
  await load741(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const toasts: string[] = []; const o = a.showToast.bind(a); a.showToast = (t: string, ...x: any[]) => { toasts.push(String(t)); return o(t, ...x); };
    const c = g.cities.find((x: any) => x.name === 'Pompeii');
    const net = g.cityNetShields(c, g.cityYield(c), 'coinage');
    for (const x of g.cities) if (x.civId === g.config.playerCivId && x !== c && !x.production) x.production = 'coinage';
    c.production = null;
    a.showProductionPicker();
    const rows = [...document.querySelectorAll('[data-testid="production-picker"] [data-prod]')].map((e) => e.getAttribute('data-prod'));
    const tab = (document.querySelector('[data-testid="production-picker"] [data-prod-pick-tab].on, [data-testid="production-picker"] [data-prod-pick-tab][aria-selected="true"]') as HTMLElement | null)?.dataset.prodPickTab;
    a.beginProductionFromPicker('coinage');
    return { net, rows, tab, prod: c.production, toasts };
  });
  expect(r.net).toBeLessThanOrEqual(0);
  expect(r.prod).toBe('coinage');
  expect(r.rows.length).toBeGreaterThan(0);
  expect(r.rows[0]).not.toBe('coinage');
  expect(r.toasts.join('\n')).not.toMatch(/Coinage in Pompeii will never finish/);
});

test('b228 #3: city Units-present Confirm stays armed while the real mouse keeps moving on it, and the window is 12 s', async ({ page }) => {
  test.setTimeout(120_000);
  await load741(page);
  const id = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const c = g.cities.find((x: any) => g.units.some((u: any) => u.x === x.x && u.y === x.y && u.civId === g.config.playerCivId) && x.civId === g.config.playerCivId);
    g.selectedCityId = c.id; a.showCity();
    return g.units.find((u: any) => u.x === c.x && u.y === c.y && u.civId === g.config.playerCivId).id as number;
  });
  const b = page.locator(`[data-testid="present-disband"][data-unit-id="${id}"]`);
  await b.scrollIntoViewIfNeeded();
  const box = (await b.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.mouse.up();
  await expect(b).toHaveText(/^Confirm \(12s\)$/);
  // 15 s of small real pointer moves over the button (QA's tool kept nudging the mouse).
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(1000);
    const bb = (await b.boundingBox())!;
    await page.mouse.move(bb.x + bb.width / 2 + (i % 2 ? 3 : -3), bb.y + bb.height / 2, { steps: 3 });
  }
  await expect(b).toHaveText('Confirm?');
  const bb = (await b.boundingBox())!;
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await expect.poll(() => page.evaluate((i) => (window as any).__epochGame.units.some((u: any) => u.id === i), id)).toBe(false);
});
