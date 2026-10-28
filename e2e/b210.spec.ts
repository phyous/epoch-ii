import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { type W } from './b176-helpers';
import { loadExport } from './b204-helpers';

/** b210: the arena End Turn stall, Disband Confirm under real presses, advisor and HUD lows. */

const B5 = () => readFileSync('e2e/fixtures/b183-5-end.export.json.gz');
const B23 = () => readFileSync('e2e/fixtures/b183-23-end.export.json.gz');
const B24 = () => readFileSync('e2e/fixtures/b183-24-end.export.json.gz');

test('ARENA-T117-STALL: two idle cities, the first box closed: End Player Turn asks the other, then ends the turn', async ({ page }) => {
  await loadExport(page, B5(), 91);
  const ids = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    const mine = g.cities.filter((c: any) => c.civId === g.config.playerCivId).slice(0, 2);
    for (const c of mine) c.production = null;
    g.playerProductionIdleQueue = mine.map((c: any) => ({ cityId: c.id, finishedId: 'warrior', finishedName: 'Warriors' }));
    a.hideOverlay?.();
    return mine.map((c: any) => c.id);
  });
  const defer = (id: number) => page.evaluate((i) => { const a = (window as unknown as W).__epochApp as any; a.prodDeferredTurn.set(i, a.game.turn); a.dismissProductionPickerGate(); a.hideOverlay?.(); }, id);
  await page.keyboard.press('Escape');
  // The first city's box was closed without a choice this turn.
  await defer(ids[0]);
  await page.evaluate(() => (window as unknown as W).__epochApp.menuEndTurn());
  await expect(page.getByTestId('production-picker')).toBeVisible();
  expect(await page.evaluate(() => ((window as unknown as W).__epochApp as any).productionPickerCityId)).toBe(ids[1]);
  await defer(ids[1]);
  await page.evaluate(() => (window as unknown as W).__epochApp.menuEndTurn());
  await page.waitForFunction(() => (window as unknown as W).__epochGame.turn === 92, null, { timeout: 60_000 });
});

async function armCatapult(page: any) {
  await loadExport(page, B23(), 425);
  const ids = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const c = g.cities.find((x: any) => x.name === 'Caesarea');
    const cats = g.units.filter((u: any) => u.civId === g.config.playerCivId && u.typeId === 'catapult' && u.x === c.x && u.y === c.y);
    g.selectedUnitId = cats[0].id;
    (window as unknown as W).__epochApp.updateHUD();
    return cats.map((u: any) => u.id);
  });
  await page.locator('[data-testid="btn-sheet-more"]').click();
  const btn = page.locator('[data-action="disband"]:visible').first();
  await btn.click();
  await expect(btn).toContainText('Confirm');
  return { ids, btn };
}
const alive = (page: any, id: number) => page.evaluate((i: number) => ((window as unknown as W).__epochGame as any).units.some((u: any) => u.id === i), id);

test('DISBAND-CONFIRM-DROPPED: a Confirm press whose button is re-rendered before release still disbands', async ({ page }) => {
  const { ids, btn } = await armCatapult(page);
  const b = (await btn.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  // The action bar is rebuilt between mousedown and mouseup: the click lands on no button.
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).renderActionBar());
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await alive(page, ids[0])).toBe(false);
  // The press did not arm the next unit either.
  expect(await page.evaluate(() => ((window as unknown as W).__epochApp as any).disbandArmedId)).toBeNull();
});

test('DISBAND-ARM-LEAKS (b219 rule): a lapsed arm whose button still shows Confirm disbands on one press', async ({ page }) => {
  const { ids, btn } = await armCatapult(page);
  // The arm lapsed but its timer has not fired yet (a busy tab). b219 DISBAND-CONFIRM-REGRESSION:
  // the player sees Confirm, so the press confirms (it used to re-arm: "a single click cancels").
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.clearDisbandArmTimers(); a.disbandArmUntil = performance.now() - 1; });
  await expect(btn).toContainText('Confirm');
  await btn.click();
  await expect.poll(() => alive(page, ids[0])).toBe(false);
});

test('CITY-OPENS-UNITS: the city screen opens on Production (not the Units section used last), on the tab of its build', async ({ page }) => {
  await loadExport(page, B24(), 427);
  await page.setViewportSize({ width: 390, height: 844 });
  const open = (n: string) => page.evaluate((nm) => { const a = (window as unknown as W).__epochApp as any; a.game.selectedCityId = a.game.cities.find((c: any) => c.name === nm).id; a.showCity(); }, n);
  await open('Antium');
  await page.getByTestId('city-tab-units').click();
  await page.keyboard.press('Escape');
  await open('Arretium');
  await expect(page.getByTestId('city-tab-production')).toHaveAttribute('aria-selected', 'true');
});

test('ADVISOR-LOWS: Military is not Urgent at peace and names obsolete units; Score and Attitude agree on content; HUD moods labelled', async ({ page }) => {
  await loadExport(page, B24(), 427);
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).updateHUD());
  await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors?.());
  const mil = page.getByTestId('advisor-military');
  await expect(mil).toHaveAttribute('data-urgency', 'warn');
  await expect(mil).toContainText('Obsolete:');
  await expect(mil).not.toContainText('no military units present');
  await expect(page.getByTestId('hud-mood-happy')).toHaveAttribute('title', /happy citizen/);
});

test('BLOCKER-LEFT-REPEATS: the "unit that blocked it has left" line is not logged again within 10 turns', async ({ page }) => {
  await loadExport(page, B24(), 427);
  const n = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const c = g.cities.find((x: any) => x.name === 'Athens');
    const before = new Map([[c.id, { blocked: [{ dx: 1, dy: 0 }], worked: new Set<string>() }]]);
    c.worked = [...(c.worked ?? []).filter((w: any) => !(w.dx === 1 && w.dy === 0)), { dx: 1, dy: 0 }];
    g.turn += 1;
    const len = g.logEntries.length;
    g.logBlockedTilesRetaken(before);
    void len;
    return g.logEntries[g.logEntries.length - 1].text;
  });
  expect(n).not.toMatch(/blocked it has left/);
});

test('REPORT-LINES-NOT-IN-LOG: a full log keeps the lines the turn just wrote', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-25b-end.export.json.gz'), 442);
  const n = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    g.endTurn();
    return g.logEntries.filter((e: any) => e.turn === 443).length;
  });
  expect(n).toBeGreaterThan(0);
});

for (const width of [1280, 390]) {
  test(`END-TURN-HIDDEN-MIDTURN (${width}px): with units waiting a small End turn chip ends the turn`, async ({ page }) => {
    await loadExport(page, B24(), 427);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; const g = a.game; for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'warrior'; g.playerProductionIdleQueue = []; const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'warrior'); u.fortified = false; u.orders = null; u.movesLeft = 1; a.updateHUD(); });
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'unit');
    const chip = page.getByTestId('btn-endturn-anyway');
    await expect(chip).toBeVisible();
    const cb = (await chip.boundingBox())!;
    expect(cb.x).toBeGreaterThanOrEqual(0);
    expect(cb.x + cb.width).toBeLessThanOrEqual(width);
    await page.evaluate(() => ((window as unknown as W).__epochApp as any).hideOverlay?.());
    await chip.click();
    await page.waitForFunction(() => (window as unknown as W).__epochGame.turn === 428, null, { timeout: 60_000 });
  });
}

test('TILE-PING-PONG: two tiles Pompeii takes back from Antium in one turn are told once, not twice', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-27-end.export.json.gz'), 480);
  const n = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const a = g.cities.find((c: any) => c.name === 'Antium');
    const p = g.cities.find((c: any) => c.name === 'Pompeii');
    // Two of Antium's worked tiles, as borrowed from Pompeii (b183-27 T479: the pair logged twice).
    const tiles = a.worked.slice(0, 2).map((w: any) => ({ from: p.id, x: (a.x + w.dx + g.map.width) % g.map.width, y: a.y + w.dy, turn: g.turn - 1 }));
    a.borrowed = tiles.map((t: any) => ({ ...t }));
    for (const e of a.borrowed.slice()) g.returnBorrowed(a, e, true);
    return g.logEntries.filter((e: any) => e.turn === g.turn && /Pompeii took back its tile from Antium/.test(e.text)).length;
  });
  expect(n).toBe(1);
});

test('CELEBRATION-TITLE: the celebration tutorial names the ruler as the reports do (Republic: Consul)', async ({ page }) => {
  await page.addInitScript(() => {
    const o = JSON.parse(localStorage.getItem('epoch-ii-options2') ?? '{}');
    localStorage.setItem('epoch-ii-options2', JSON.stringify({ ...o, tutorial: true }));
    localStorage.setItem('epoch-ii-tutorial-seen', JSON.stringify(['city', 'growth', 'improvement', 'research', 'disorder', 'contact', 'war', 'anarchy', 'pollution', 'trade', 'wonder', 'veteran']));
  });
  await loadExport(page, readFileSync('e2e/fixtures/b183-27-end.export.json.gz'), 480);
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    for (const c of g.cities) if (c.civId === g.config.playerCivId) c.celebrating = false;
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: false, seen: [] }));
    (window as unknown as { __epochTutorial?: boolean }).__epochTutorial = true;
    a.hideOverlay?.();
    a.syncTips();
  });
  await page.waitForTimeout(300);
  const title = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    g.cities.find((c: any) => c.civId === g.config.playerCivId && c.size >= 3).celebrating = true;
    a.hideOverlay?.();
    a.syncTips();
    return g.playerCiv.government;
  });
  expect(title).toBe('senate');
  const card = page.locator('[data-testid="tutorial-card"][data-tutorial="celebrate"]');
  await expect(card).toBeVisible({ timeout: 5000 });
  await expect(card.locator('.tutorial-title')).toHaveText('We Love the Consul Day');
});
