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
