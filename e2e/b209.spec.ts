import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { type W } from './b176-helpers';
import { loadExport } from './b204-helpers';

/** b209: city catalogue tab on every opening, odds on hover, Disband Confirm vs the cancel tick, 0% science hint. */

const B19 = () => readFileSync('e2e/fixtures/b183-19-end.export.json.gz');
const open = (page: any, name: string) =>
  page.evaluate((n: string) => {
    const g = (window as unknown as W).__epochGame as any;
    g.selectedCityId = g.cities.find((c: any) => c.name === n).id;
    (window as unknown as W).__epochApp.showCity();
  }, name);

test('FIRST-OPEN-TAB: reopening a city building an improvement opens Buildings, not the Units tab used last time', async ({ page }) => {
  await loadExport(page, B19(), 355);
  await open(page, 'Antium');
  const tab = page.locator('[data-prod-tab="buildings"].active');
  await expect(tab).toHaveCount(1);
  await page.locator('[data-prod-tab="units"]').first().click();
  await expect(page.locator('[data-prod-tab="units"].active')).toHaveCount(1);
  await page.locator('[data-testid="city-modal"] [data-testid="btn-modal-close"]').click();
  await open(page, 'Antium');
  await expect(tab).toHaveCount(1);
});

const B18 = () => readFileSync('e2e/fixtures/b183-18-end.export.json.gz');

test('ODDS-TOOLTIP-MISSING: hovering an adjacent enemy with a Catapult selected puts the odds in the tooltip', async ({ page }) => {
  await loadExport(page, B18(), 335);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); a.menuEndTurn(); });
  await page.waitForFunction(() => (window as unknown as W).__epochGame.turn === 336, null, { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  const pt = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    const u = g.units.find((v: any) => v.civId === 0 && v.typeId === 'catapult' && v.x === 6 && v.y === 13);
    g.selectedUnitId = u.id;
    g.cameraX = 6;
    g.cameraY = 13;
    a.updateHUD();
    a.requestRender();
    const r = a.renderer;
    const p = r.tileToScreen(7, 14, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const b = (document.querySelector('#map-canvas') as HTMLCanvasElement).getBoundingClientRect();
    return { x: b.left + p.x, y: b.top + p.y };
  });
  await page.waitForTimeout(300);
  await page.mouse.move(pt.x - 6, pt.y - 6);
  await page.mouse.move(pt.x, pt.y, { steps: 3 });
  await expect(page.locator('#map-canvas')).toHaveAttribute('title', /Catapult \d+% vs Musketman/);
});

test('DISBAND-CANCEL-RACES-CONFIRM: a Confirm press held across the countdown tick still disbands', async ({ page }) => {
  await loadExport(page, B19(), 355);
  const ids = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const c = g.cities.find((x: any) => x.name === 'Caesarea');
    const cats = g.units.filter((u: any) => u.homeCityId === c.id && u.typeId === 'catapult');
    g.selectedUnitId = cats[1].id;
    (window as unknown as W).__epochApp.updateHUD();
    return [cats[1].id, cats[2].id];
  });
  await page.locator('[data-testid="btn-sheet-more"]').click();
  const btn = page.locator('[data-action="disband"]:visible').first();
  await btn.click();
  await expect(btn).toContainText('Confirm');
  const b = (await btn.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.evaluate((id) => { ((window as unknown as W).__epochGame as any).selectedUnitId = id; }, ids[1]);
  await page.waitForTimeout(600);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const left = await page.evaluate((id) => ((window as unknown as W).__epochGame as any).units.some((u: any) => u.id === id), ids[0]);
  expect(left).toBe(false);
});

test('SCIENCE-ZERO-RATE: at 0% science the research ETA says why and what to do', async ({ page }) => {
  await loadExport(page, B19(), 355);
  await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    g.playerCiv.luxRate = Math.min(g.playerCiv.luxRate, 10);
    g.playerCiv.scienceRate = 0;
    (window as unknown as W).__epochApp.updateHUD();
  });
  await expect(page.getByTestId('hud-science-eta').first()).toContainText('science at 0%');
  await expect(page.getByTestId('hud-science-eta').first()).toHaveAttribute('title', /raise the science rate/);
});

test('T350-REPORT-SKIPPED: an End Turn press kept from the cards never ends the new turn over its report', async ({ page }) => {
  await loadExport(page, B19(), 355);
  const t = await page.evaluate(async () => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    a.hideOverlay?.();
    a.showTurnReport([{ turn: g.turn, text: 'Pisae has fallen to the Chinese!', kind: 'combat', civIds: [0] }], g.turn);
    a.moments.endTurnPending = true;
    a.moments.flushEndTurn();
    await new Promise((r) => setTimeout(r, 1500));
    return { turn: g.turn, report: !!document.querySelector('[data-testid="turn-report"]') };
  });
  expect(t).toEqual({ turn: 355, report: true });
});
