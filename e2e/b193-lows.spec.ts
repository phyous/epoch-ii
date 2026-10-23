import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { headless, tiny, type W } from './b176-helpers';
import { checkVictory } from '../src/game/victory';

/**
 * b193 (b182 queue / fix/b182-lows):
 *  CONQUEST-LABEL  The player wiped out while several rivals live is a plain elimination with no
 *                  rival winner, not "the Carthaginians won a conquest victory" (b180-auto-T260).
 */
const fx = (n: string) => gunzipSync(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));

async function loadSave(page: Page, file: string, turn: number): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: file.replace('.gz', ''), mimeType: 'application/json', buffer: fx(file) });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction((t) => (window as unknown as W).__epochGame?.turn === t, turn, { timeout: 30_000 });
}

test('CONQUEST-LABEL: wiped out with several rivals alive is an elimination, no rival winner', () => {
  const { g, p, e } = headless();
  // A second living rival (the tiny map seats one).
  const other = g.civs.find((c) => c.id !== p && c.id !== e && !c.isBarbarian)!;
  other.alive = true;
  (other as { inGame?: boolean }).inGame = true;
  g.cities = g.cities.filter((c) => c.civId !== p);
  g.units = g.units.filter((u) => u.civId !== p);
  const v = checkVictory(g.civs, g.cities, g.units, p);
  expect(v?.type).toBe('eliminated');
  expect(v?.winnerCivId).toBe(-1);
  expect(v?.message).toBe('Your civilization has been destroyed. 2 rival civilizations remain.');
});

test('CONQUEST-LABEL: QA\'s T260 save loads as an elimination; the end screen names no conqueror', async ({ page }) => {
  await loadSave(page, 'b180-auto-T260.export.json.gz', 260);
  const v = await page.evaluate(() => (window as unknown as W).__epochGame.victory);
  expect([v.type, v.winnerCivId]).toEqual(['eliminated', -1]);
  await page.evaluate(() => (window as unknown as W).__epochApp.showEndScreen());
  const screen = page.getByTestId('defeat-screen');
  await expect(screen).toBeVisible();
  await expect(screen.locator('.eg__hero')).not.toContainText(/conquest|Carthaginians|prevail/i);
  await expect(screen.locator('.eg__title')).toHaveText('Eliminated');
});

const longReport = (page: Page, n: number) =>
  page.evaluate((n) => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp; const p = g.config.playerCivId;
    const entries = Array.from({ length: n }, (_, i) => ({ text: `Event number ${i + 1} for us, a fairly long line of text.`, kind: 'city', turn: g.turn, civIds: [p] }));
    a.lastTurnDiff = null;
    a.showTurnReport(entries as any, g.turn);
  }, n);

test('REPORT-NO-SCROLL-CUE: a report taller than its box shows "+N below" and a fade, gone at the end', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await tiny(page);
  await longReport(page, 12);
  const chip = page.getByTestId('turn-report-below');
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText(/^\+\d+ below$/);
  await expect(page.getByTestId('turn-report')).toHaveClass(/turn-report--more-below/);
  await page.evaluate(() => { const l = document.querySelector('.turn-report-list') as HTMLElement; l.scrollTop = l.scrollHeight; });
  await expect(chip).toBeHidden();
  await expect(page.getByTestId('turn-report')).not.toHaveClass(/turn-report--more-below/);
  // A short report has no cue.
  await longReport(page, 2);
  await expect(page.getByTestId('turn-report-below')).toBeHidden();
});

test('REPORT-COVERS-TOASTS: the turn report sits clear of the top-right toast stack', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await tiny(page);
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    for (let i = 0; i < 3; i++) a.notifs.push({ id: `b193-${i}`, kind: 'info', text: `The French completed Caravanserai of Envoys in Rome ${i}.` });
  });
  await expect(page.locator('[data-notif="b193-0"]')).toBeVisible();
  await longReport(page, 9);
  await expect(page.getByTestId('turn-report')).toBeVisible();
  await page.waitForTimeout(400);
  const o = await page.evaluate(() => {
    const r = document.querySelector('[data-testid="turn-report"]')!.getBoundingClientRect();
    const ts = [...document.querySelectorAll('[data-testid="notif-stack"] .notif-item')].map((e) => e.getBoundingClientRect());
    (window as any).__dbg = JSON.stringify({ r, ts, st: (document.querySelector("[data-testid=turn-report]") as HTMLElement).style.cssText, tf: getComputedStyle(document.querySelector("[data-testid=turn-report]")!).transform });
    return { r: { l: r.left, r: r.right, w: r.width }, overlap: ts.some((t) => t.left < r.right && t.right > r.left && t.top < r.bottom && t.bottom > r.top) };
  });
  expect(o.overlap, await page.evaluate(() => (window as any).__dbg)).toBe(false);
  expect(o.r.l).toBeGreaterThanOrEqual(0);
  expect(o.r.w).toBeGreaterThanOrEqual(280);
});

test('PALACE-CARD-BLOCKS-ENDTURN: End Turn through the palace card puts it off (Later) and ends the turn', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page, { moments: 'full' });
  const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
  const pts0 = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    void a.moments.demo('palace');
    return (window as unknown as W).__epochGame.presentation?.palace?.points ?? 0;
  });
  await expect(page.getByTestId('moment-palace')).toBeVisible();
  // End Turn needs nothing else first (no unit waiting).
  await page.evaluate(() => { const g = (window as unknown as W).__epochGame; for (const u of g.units) if (u.civId === g.config.playerCivId) u.movesLeft = 0; (window as unknown as W).__epochApp.updateHUD(); });
  await page.waitForTimeout(1500);
  const b = await page.getByTestId('btn-endturn').boundingBox();
  await page.mouse.click(b!.x + b!.width / 2, b!.y + b!.height / 2);
  await expect(page.getByTestId('moment-palace')).toBeHidden({ timeout: 5000 });
  await page.waitForFunction((t) => (window as unknown as W).__epochGame.turn === t + 1, t0, { timeout: 30_000 });
  const pts1 = await page.evaluate(() => (window as unknown as W).__epochGame.presentation?.palace?.points ?? 0);
  expect(pts1).toBeGreaterThanOrEqual(pts0);
});

/** PLAYER-ELIM-RECORD (b182): every path that leaves us with no city and no Settler records the fall. */
function lastStand(keep: 'city' | 'settler') {
  const { g, p, e } = headless();
  const mine = g.cities.filter((c) => c.civId === p);
  const city = mine[0]!;
  g.cities = g.cities.filter((c) => c.civId !== p || (keep === 'city' && c === city));
  g.units = g.units.filter((u) => u.civId !== p || u.typeId !== 'settler');
  let settler: any = null;
  if (keep === 'settler') {
    const any = g.units.find((u) => u.civId === p)!;
    settler = { ...any, id: g.nextUnitId++, typeId: 'settler', orders: null, cargo: [], fortified: false };
    g.units.push(settler);
  }
  const att = g.units.find((u) => u.civId === e)!;
  return { g, p, e, city, settler, att };
}
const expectFallen = (g: any, p: number) => {
  expect(g.playerEliminated, 'record').not.toBeNull();
  expect(g.playerEliminated.turn).toBe(g.turn);
  expect(g.civs[p].alive).toBe(false);
  expect(g.victory, 'a result').not.toBeNull();
  expect(g.screen).toBe('defeat');
  expect(g.logEntries.some((l: any) => /You have been eliminated/.test(l.text ?? l.msg ?? ''))).toBe(true);
};

test('PLAYER-ELIM-RECORD: losing the last city (captured) records the fall', () => {
  const { g, p, city, att } = lastStand('city');
  g.units = g.units.filter((u) => !(u.civId === p && u.x === city.x && u.y === city.y));
  att.x = city.x; att.y = city.y;
  g.captureCity(city, att);
  g.evaluateVictory();
  expectFallen(g, p);
});
test('PLAYER-ELIM-RECORD: the last city destroyed records the fall', () => {
  const { g, p, city } = lastStand('city');
  g.destroyCity(city, `${city.name} was destroyed.`, [p]);
  g.evaluateVictory();
  expectFallen(g, p);
});
test('PLAYER-ELIM-RECORD: after the cities, disbanding the last Settler records the fall', () => {
  const { g, p, settler } = lastStand('settler');
  g.disbandUnit(settler);
  g.evaluateVictory();
  expectFallen(g, p);
});
test('PLAYER-ELIM-RECORD: after the cities, the last Settler killed records the fall', () => {
  const { g, p, settler } = lastStand('settler');
  g.removeUnit(settler, 'killed' as any);
  g.checkCivFallen(p);
  expectFallen(g, p);
});
test('PLAYER-ELIM-RECORD: a fall found at turn end (checkAlive) records it', () => {
  const { g, p } = lastStand('settler');
  g.units = g.units.filter((u) => !(u.civId === p && u.typeId === 'settler'));
  g.checkAlive();
  expectFallen(g, p);
});
test('PLAYER-ELIM-RECORD: the last Settler founding a city is no fall', () => {
  const { g, p, settler } = lastStand('settler');
  const spot = (() => { for (let y = 0; y < g.map.height; y++) for (let x = 0; x < g.map.width; x++) { const t = g.map.tiles[y][x]; if (t.terrain !== 'ocean' && t.terrain !== 'lake' && !g.tooCloseToCity(x, y) && !g.units.some((u) => u.x === x && u.y === y && u.civId !== p)) return [x, y]; } return null; })()!;
  settler.x = spot[0]; settler.y = spot[1]; settler.movesLeft = 1;
  expect(g.foundCity(settler)).toBe(true);
  g.evaluateVictory();
  expect(g.playerEliminated).toBeNull();
  expect(g.civs[p].alive).toBe(true);
  expect(g.victory).toBeNull();
});

test('CONQUEST-LABEL / PLAYER-ELIM-RECORD: the T259 QA save plays on to a plain elimination with the fall recorded', async ({ page }) => {
  test.setTimeout(120_000);
  await loadSave(page, 'b180-auto-T259.export.json.gz', 259);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    while (!g.victory && g.turn < 280) {
      for (const u of g.units) if (u.civId === g.config.playerCivId) u.movesLeft = 0;
      g.endTurn();
    }
    return { v: g.victory, elim: g.playerEliminated, turn: g.turn, log: g.logEntries.slice(-12).map((l: any) => l.text) };
  });
  expect(r.v?.type).toBe('eliminated');
  expect(r.v?.winnerCivId).toBe(-1);
  expect(r.v?.message).not.toMatch(/conquer|Carthaginian/);
  expect(r.elim?.turn).toBe(r.turn);
  expect(r.log.join('\n')).toContain('You have been eliminated');
});

test('SAVE-NAME-STALE-PREFILL: another game\'s last save name is never prefilled; the loaded game gets a fresh default', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  const input = page.getByTestId('save-name-input');
  await input.fill('b180-157-end');
  await page.getByTestId('save-named-btn').click();
  await expect(input).toHaveValue('b180-157-end');
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
  // Another game.
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => { HTMLInputElement.prototype.click = function () {}; (document.querySelector('[data-testid="import-save"]') as HTMLElement).click(); });
  await page.locator('#import-file-input').setInputFiles({ name: 'b180-auto-T259.export.json', mimeType: 'application/json', buffer: fx('b180-auto-T259.export.json.gz') });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn === 259, null, { timeout: 30_000 });
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp; a.hideOverlay(); a.showSaves(); });
  const v = await page.getByTestId('save-name-input').inputValue();
  expect(v).not.toBe('b180-157-end');
  expect(v).toMatch(/^Romans /);
  // Its own name, once used, is offered again.
  await page.getByTestId('save-name-input').fill('Rome T259');
  await page.getByTestId('save-named-btn').click();
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp; a.hideOverlay(); a.showSaves(); });
  await expect(page.getByTestId('save-name-input')).toHaveValue('Rome T259');
});

test('WRAP-LABEL-GHOSTS / WRAP-DUPLICATES: a round world wider on screen than itself draws each city (and its label) once', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loadSave(page, 'b180-auto-T259.export.json.gz', 259);
  for (const z of [0.5, 0.75, 1]) {
    const r = await page.evaluate(async (z) => {
      const w = window as unknown as W; const g = w.__epochGame as any; const a = w.__epochApp as any;
      a.hideOverlay?.();
      g.zoom = z; if (a.zoom !== undefined) a.zoom = z;
      a.requestRender(); await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const s = a.renderer.lastLabelStats;
      const pid = g.config.playerCivId;
      const known = g.cities.filter((c: any) => { const t = g.map.tiles[c.y][c.x]; return t.explored[pid] && (t.visible[pid] || c.civId === pid || !!c.seen); }).length;
      return { drawn: s.full + s.chip + s.hidden, known, wrap: g.map.wrap, width: g.map.width };
    }, z);
    expect(r.wrap).toBe(true);
    expect(r.drawn, `zoom ${z}`).toBeLessThanOrEqual(r.known);
  }
});
