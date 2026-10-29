/**
 * b229 QA: b184 (Babylonians T40) and pr194 (Romans T746 / T760 / T767).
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

test('b229 TOP: a queued item the city can no longer build is not dropped silently; the city screen queue (+) survives Repeat', async ({ page }) => {
  await load(page);
  // The QA flow: Warrior on Repeat about to finish, + Settler from the city screen.
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const c = g.cities.find((x: any) => x.name === 'Babylon');
    c.production = 'warrior'; c.shields = 10; c.queue = []; c.autoProd = 'repeat'; c.lastBuilt = 'warrior';
    a.openCityById(c.id);
  });
  if (!(await page.getByTestId('city-catalog').isVisible())) await page.getByTestId('btn-city-queue-add').click();
  await page.getByTestId('prod-tabs').getByRole('button', { name: 'Units' }).click();
  await page.getByTestId('enqueue-settler').click();
  await page.getByTestId('enqueue-spearman').click();
  await page.evaluate(() => {
    // Spearman becomes unbuildable before it is reached (here: the advance is lost).
    const g = (window as any).__epochGame; g.playerCiv.techs = g.playerCiv.techs.filter((t: string) => t !== 'bronze_working');
    const c = g.cities.find((x: any) => x.name === 'Babylon'); c.queue = ['spearman', 'settler'];
  });
  await endTurn(page);
  const r = await page.evaluate(() => { const c = (window as any).__epochGame.cities.find((x: any) => x.name === 'Babylon'); return { p: c.production, q: c.queue }; });
  expect(r.p).toBe('settler');
  const log = (await logTexts(page)).join('\n');
  expect(log).toMatch(/Babylon skipped Spearman from the queue: needs Bronze Working\./);
});

test('b229 #1: a chip pushed again a turn later keeps its first-seen turn (not "this turn" again)', async ({ page }) => {
  await load(page);
  await page.evaluate(() => { const a = (window as any).__epochApp; a.notifs.push({ id: 'zz-a', kind: 'shield', text: 'Babylon builds Warrior' }); });
  await expect(page.locator('[data-testid="notif"]', { hasText: 'Babylon builds Warrior' }).locator('.notif-when')).toHaveText('this turn');
  await endTurn(page);
  await page.evaluate(() => { const a = (window as any).__epochApp; a.hideTurnReport?.(true); a.notifs.push({ id: `zz-b${a.game.turn}`, kind: 'shield', text: 'Babylon builds Warrior' }); });
  await expect(page.locator('[data-testid="notif"]', { hasText: 'Babylon builds Warrior' }).locator('.notif-when')).toHaveText('last turn');
});

test('b229 #2: Repeat building the unit just finished adds no "builds Warrior" chip beside "built Warrior"', async ({ page }) => {
  await load(page);
  const chips: string[] = [];
  for (let i = 0; i < 3; i++) {
    await endTurn(page);
    await page.evaluate(() => (window as any).__epochApp.hideTurnReport?.(true));
    chips.push(...await page.evaluate(() => [...document.querySelectorAll('[data-testid="notif"] .notif-text')].map((e) => e.textContent ?? '')));
  }
  expect(chips.some((t) => /^Sumer built Warrior/.test(t))).toBe(true);
  expect(chips.filter((t) => /builds Warrior$/.test(t))).toEqual([]);
});

test('b229 #3: "stops repeating Settler" is never followed by building a Settler, and names what the city builds instead', async ({ page }) => {
  test.setTimeout(240_000);
  await load(page);
  for (let i = 0; i < 6; i++) await endTurn(page);
  const log = (await logTexts(page)).filter((t) => /stops repeating|Babylon builds|producing/.test(t));
  const stops = log.filter((t) => /stops repeating/.test(t) && Number(t.split("|")[0]) > 40);
  for (const t of stops) expect(t).toMatch(/ (It builds (?!Settler)[A-Z][\w ]+ instead|Choose what it builds next)\.$/);
  const babylon = await page.evaluate(() => (window as any).__epochGame.cities.find((x: any) => x.name === 'Babylon').production);
  if (stops.some((t) => /Babylon stops repeating Settler.* instead\./.test(t))) expect(babylon).not.toBe('settler');
});
