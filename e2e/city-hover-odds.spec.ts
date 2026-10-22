import { test, expect } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

test('CITY-HOVER-NO-ODDS: hovering an enemy city beside an attacker shows odds vs its best defender', async ({ page }) => {
  await tiny(page);
  const d = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const p = g.config.playerCivId;
    const ec = g.cities.find((c: any) => c.civId !== p);
    g.spawnUnit(ec.civId, 'spearman', ec.x, ec.y);
    const a = g.spawnUnit(p, 'archer', ec.x - 1, ec.y); a.movesLeft = 3; g.selectedUnitId = a.id; w.__epochApp.updateHUD();
    g.cameraX = ec.x; g.cameraY = ec.y; w.__epochApp.requestRender();
    return { ex: ec.x, ey: ec.y };
  });
  await page.waitForTimeout(300);
  const pt = await page.evaluate(([tx, ty]) => { const w = window as unknown as W; const g = w.__epochGame; const r = w.__epochApp.renderer; const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20); const rect = r.canvas.getBoundingClientRect(); return { x: rect.left + s.x, y: rect.top + s.y }; }, [d.ex, d.ey]);
  await page.mouse.move(pt.x - 40, pt.y); await page.mouse.move(pt.x, pt.y, { steps: 3 }); await page.waitForTimeout(250);
  const tip = await page.evaluate(() => (window as any).__epochApp.renderer.canvas.title as string);
  expect(tip).toMatch(/at war · \d+% vs \w+/);
});
