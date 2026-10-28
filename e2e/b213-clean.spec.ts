import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { type W } from './b176-helpers';
import { loadExport } from './b204-helpers';

/**
 * b213 CLEAN-AS-TRANSFORM: Engineers on a polluted tile (b183-41, T685, forest north of Rome's
 * crew) had only Transform in view at 1280; Clean hid in the Build grid. Clean is now a direct
 * order (bar and Menu > Orders), one click starts it, and the tile ends up clean.
 */
for (const width of [1280, 390]) {
  test(`CLEAN-DIRECT ${width}: one click on Clean pollution starts the job and the tile is cleaned`, async ({ page }) => {
    test.setTimeout(120_000);
    await loadExport(page, readFileSync('e2e/fixtures/b183-41-end.export.json.gz'), 685);
    await page.setViewportSize({ width, height: 844 });
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); const g = a.game;
      const u = g.units.find((x: any) => x.id === 694); u.x = 9; u.y = 11; u.movesLeft = 2;
      g.selectedUnitId = 694; a.updateHUD();
    });
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.map.tiles[11][9].pollution)).toBe(true);
    const btn = page.locator('[data-testid="btn-clean-direct"]:visible').first();
    await expect(btn).toBeVisible();
    await expect(btn).not.toHaveAttribute('aria-disabled', 'true');
    const b = (await btn.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.units.find((x: any) => x.id === 694).activity)).toBe('clean');
    const cleaned = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame as any;
      for (let i = 0; i < 4 && g.map.tiles[11][9].pollution; i++) g.endTurn();
      return !g.map.tiles[11][9].pollution;
    });
    expect(cleaned, 'tile clean within a few turns').toBe(true);
  });
}

/**
 * b213 UPKEEP-WARN-STALE: Rome (b183-36, T610) pays its Musketmen with every shield it has,
 * none to spare. Nothing is disbanded at End Turn, so the line no longer says one is.
 */
test('UPKEEP-WARN-STALE: a city with no shield to spare is warned it would lose a unit, never that one is disbanded at End Turn', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-36-end.export.json.gz'), 610);
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any; const g = a.game;
    const rome = g.cities.find((c: any) => c.name === 'Rome');
    const mine = () => g.units.filter((u: any) => u.homeCityId === rome.id);
    const units = g.units.filter((u: any) => u.homeCityId === rome.id).length;
    const before = g.turn;
    const risk = g.upkeepAtRiskText(rome);
    g.endTurn();
    return { units, risk, after: g.units.filter((u: any) => u.homeCityId === rome.id).length, turned: g.turn > before };
  });
  if (r.risk) expect(r.risk).not.toMatch(/is disbanded at End Turn/);
  expect(r.risk, 'Rome is at net 0').toMatch(/Rome spends all .* would be disbanded/);
  expect(r.after, 'nothing was disbanded').toBe(r.units);
});

/** b213 DISBAND-RECENTRES: after a disband the map stays put when the next unit is in view. */
test('DISBAND-RECENTRES: disbanding keeps the camera when the next unit is already on screen', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-41-end.export.json.gz'), 685);
  await page.keyboard.press('Escape');
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); const g = a.game; const p = g.config.playerCivId;
    const mine = g.units.filter((u: any) => u.civId === p && u.typeId !== 'engineers');
    const u = mine.find((x: any) => g.cities.some((c: any) => c.x === x.x && c.y === x.y))!;
    const near = mine.find((x: any) => x !== u && x.domain !== 'sea' && (x.x !== u.x || x.y !== u.y))!;
    near.x = u.x; near.y = u.y + 1;
    for (const x of g.units) if (x.civId === p) x.fortified = true;
    u.fortified = false; near.fortified = false; near.orders = 'none'; near.movesLeft = 1; u.movesLeft = 1;
    g.selectedUnitId = u.id; g.cameraX = u.x; g.cameraY = u.y; a.updateHUD();
    const cam = [g.cameraX, g.cameraY];
    a.runUnitAction('disband'); a.runUnitAction('disband');
    return { gone: !g.units.includes(u), sel: g.selectedUnitId, near: near.id, cam, after: [g.cameraX, g.cameraY], onScreen: a.tileComfortablyOnScreen(near.x, near.y) };
  });
  expect(r.gone, JSON.stringify(r)).toBe(true);
  expect(r.sel).toBe(r.near);
  expect(r.onScreen).toBe(true);
  expect(r.after, 'camera stays on the city').toEqual(r.cam);
});

/** b213 TILE-HOVER-TIP / SPIRE-OWNER (b183-41, T685). */
test('TILE-HOVER-TIP: hovering a polluted tile explains the skull; hovering plain land names it', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-41-end.export.json.gz'), 685);
  await page.keyboard.press('Escape');
  const tips = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.();
    const out: string[] = [];
    for (const [x, y] of [[9, 11], [9, 12]]) {
      a.pickMapTile = () => ({ x, y });
      const c = a.renderer.canvas.getBoundingClientRect();
      a.onMapHover(new MouseEvent('mousemove', { clientX: c.x + c.width / 2, clientY: c.y + c.height / 2 }));
      out.push(a.renderer.canvas.title);
    }
    return out;
  });
  expect(tips[0]).toMatch(/^Forest · Pollution: .*clean it/);
  expect(tips[1]).toMatch(/^Hills/);
});

test('SPIRE-OWNER: the Space Race screen says who owns the Epoch Spire', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-41-end.export.json.gz'), 685);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSpaceship());
  await expect(page.getByTestId('ss-spire-owner')).toContainText(/Shanghai \(Chinese\)/);
});
