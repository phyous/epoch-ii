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
