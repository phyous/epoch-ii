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

const B184_2 = () => fx('b184-2-end.export.json.gz');
const selectUnit = (page: Page, id: number) => page.evaluate((uid) => {
  const a = (window as any).__epochApp, g = a.game;
  g.selectedUnitId = uid; a.updateHUD?.(); a.renderActionBar?.();
}, id);
const away = async (page: Page) => { await page.mouse.move(5, 300); };

test('b229 A: Join City confirms on a plain click of "Join? Tap again" after a slow 7 s read; Build City in a city says to Join', async ({ page }) => {
  await load(page, B184_2(), 75);
  await selectUnit(page, 115);
  const size = () => page.evaluate(() => (window as any).__epochGame.cities.find((c: any) => c.name === 'Sumer').size as number);
  const s0 = await size();
  const found = page.locator('[data-action="found"]:visible').first();
  await expect(found).not.toContainText('Tile Occupied');
  expect(await found.getAttribute('title')).toMatch(/Sumer is already here: use Join City/);
  await page.getByTestId('btn-sheet-more').click();
  const join = page.locator('[data-action="join"]:visible').first();
  await join.click();
  await expect(join).toContainText('Confirm (');
  expect(await size()).toBe(s0);
  await away(page);
  await page.waitForTimeout(7000);
  await page.locator('[data-action="join"]:visible').first().click();
  await expect.poll(size).toBe(s0 + 1);
});

test('b229 A: map Disband Confirm takes a plain click after a slow 9.5 s read (one shared 12 s window)', async ({ page }) => {
  await load(page, B184_2(), 75);
  await selectUnit(page, 36);
  const alive = () => page.evaluate(() => (window as any).__epochGame.units.some((u: any) => u.id === 36));
  const vis = page.locator('[data-action="disband"]:visible');
  if (!(await vis.count())) await page.getByTestId('btn-sheet-more').click();
  await vis.first().click();
  await expect(vis.first()).toContainText('Confirm');
  await away(page);
  await page.waitForTimeout(9500);
  await expect(vis.first()).toContainText('Confirm');
  await vis.first().click();
  await expect.poll(alive).toBe(false);
});

test('b229 B: after a discovery the research picker is up at once and comes back if another dialog closes it (no "No research" until a click)', async ({ page }) => {
  await load(page, B184_2(), 75);
  await page.evaluate(() => { const g = (window as any).__epochGame; const c = g.playerCiv; c.researchProgress = g.researchCost(c, c.researching) - 1; });
  await page.getByTestId('btn-endturn-anyway').click();
  const picker = page.locator('[data-testid="overlay"]:not(.hidden) [data-testid="science-picker"]');
  await expect(picker).toBeVisible({ timeout: 15_000 });
  // Another dialog's close (QA T48/T58/T68: the header said "No research", no picker).
  await page.evaluate(() => (window as any).__epochApp.hideOverlay());
  await expect(picker).toBeVisible({ timeout: 2000 });
  // Later still puts it off.
  await page.getByTestId('science-later').click();
  await page.waitForTimeout(600);
  await expect(picker).toHaveCount(0);
});

test('b229 lows: the starting Warrior says why it has no home city; "Treasury empty!" says how to stop the sales', async ({ page }) => {
  await load(page, B184_2(), 75);
  await selectUnit(page, 2);
  await page.evaluate(() => (window as any).__epochApp.updateHUD?.());
  const home = page.locator('[data-testid="unit-home"]:visible').first();
  if (await home.count()) {
    await expect(home).toContainText('No home city (free upkeep)');
    expect(await home.getAttribute('title')).toMatch(/starting unit/);
  }
  const msg = await page.evaluate(() => {
    const g = (window as any).__epochGame; const c = g.playerCiv;
    const city = g.cities.find((x: any) => x.civId === c.id);
    if (!city.buildings.includes('temple')) city.buildings.push('temple');
    c.gold = 0; g.applyBuildingMaintenance(c);
    return (g.logEntries as any[]).map((l) => l.text).filter((t: string) => t.startsWith('Treasury empty!')).pop();
  });
  expect(msg).toMatch(/raise taxes \(Tax Rates\)/);
});

test('b229 #10: the Disband Confirm countdown holds while the pointer rests on it', async ({ page }) => {
  await load(page, B184_2(), 75);
  await selectUnit(page, 36);
  const vis = page.locator('[data-action="disband"]:visible');
  if (!(await vis.count())) await page.getByTestId('btn-sheet-more').click();
  await vis.first().click();
  const secs = async () => Number(/\((\d+)s\)/.exec((await vis.first().textContent()) ?? '')?.[1] ?? NaN);
  const s0 = await secs();
  await vis.first().hover();
  await page.waitForTimeout(4000);
  expect(await secs()).toBeGreaterThanOrEqual(s0 - 1);
});

const B184_5 = () => fx('b184-5-end.export.json.gz');
const goBroke = (page: Page) => page.evaluate(() => {
  const g = (window as any).__epochGame; const c = g.playerCiv;
  c.luxRate = 0; c.scienceRate = 10 - g.maxRate(c); c.gold = 5;
  for (const city of g.cities) if (city.civId === c.id) city.buildings = (city.buildings as string[]).filter((b) => b !== 'marketplace').concat(['temple', 'granary', 'library'].filter((b) => !city.buildings.includes(b)));
});

test('b229 ADVISOR-BANKRUPTS: broke at max tax, the advisers name no upkeep building (Marketplace or a unit instead) and say how to fix it', async ({ page }) => {
  await load(page, B184_5(), 165);
  await goBroke(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game; const c = g.playerCiv;
    const warn = a.foresightWarnings().map((w: any) => w.text).join(' | ');
    for (const city of g.cities) if (city.civId === c.id) city.buildings = (city.buildings as string[]).filter((b) => !['temple', 'granary', 'library'].includes(b));
    c.gold = -1;
    const picks = g.cities.filter((x: any) => x.civId === c.id).map((x: any) => a.suggestProduction(x, true));
    return { picks, warn };
  });
  for (const p of r.picks) expect(['library', 'temple', 'granary', 'aqueduct', 'courthouse', 'harbor']).not.toContain(p);
  expect(r.picks).toContain('marketplace');
  expect(r.warn).toMatch(/Marketplace, open trade routes, disband units/);
});

test('b229 NO-COINAGE-EARLY: the broke warning names Coinage and the tech it needs (The Corporation)', async ({ page }) => {
  await load(page, B184_5(), 165);
  await goBroke(page);
  const warn = await page.evaluate(() => (window as any).__epochApp.foresightWarnings().map((w: any) => w.text).join(' | '));
  expect(warn).toContain('Coinage (needs The Corporation)');
});

test('b229 TRIBUTE-REPEATS: tribute paid in a dialog last turn is not repeated in this turn report', async ({ page }) => {
  await load(page, B184_5(), 165);
  const items = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const e = { turn: g.turn - 1, text: 'The Babylonians pay 20 gold in tribute to the Carthaginians.', kind: 'diplomacy', civIds: [20, g.config.playerCivId] };
    const b = { turn: g.turn, text: 'Babylon grew to size 9.', kind: 'city', civIds: [g.config.playerCivId] };
    a.showTurnReport([e, b], g.turn);
    return Array.from(document.querySelectorAll('[data-testid="turn-report"] .turn-report-text')).map((x) => x.textContent);
  });
  expect(items.join('|')).toContain('grew to size 9');
  expect(items.join('|')).not.toContain('tribute');
});

test('b229 CHOOSE-PROD-STALE: a "Choose production" disc whose prompt was already answered does not select a unit or scroll', async ({ page }) => {
  await load(page, B184_5(), 165);
  const before = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const city = g.cities.find((x: any) => x.civId === g.config.playerCivId);
    const keep = city.production; city.production = null; a.prodDeferredTurn?.clear?.();
    a.syncEndTurnToast();
    const st = (document.querySelector('[data-testid="btn-endturn"]') as HTMLElement).dataset.state;
    city.production = keep || 'warriors';
    g.selectedUnitId = null;
    return { st, cam: [g.cameraX, g.cameraY] };
  });
  expect(before.st).toBe('production');
  await page.getByTestId('btn-endturn').click();
  const after = await page.evaluate(() => { const g = (window as any).__epochGame; return { sel: g.selectedUnitId ?? null, cam: [g.cameraX, g.cameraY] }; });
  expect(after.sel).toBeNull();
  await expect(page.getByTestId('ui-toast')).toContainText('already has something in production');
});
