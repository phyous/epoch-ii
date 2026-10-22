import { test, expect, type Page } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

const finish = (page: Page, prod: string, autoProd?: string, pref?: string) =>
  page.evaluate(([prod, autoProd, pref]) => {
    if (pref) localStorage.setItem('epoch-ii-prefs', JSON.stringify({ prodAsk: pref }));
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp; const p = g.config.playerCivId;
    const c = g.cities.find((c: any) => c.civId === p);
    for (const o of g.cities.filter((o: any) => o.civId === p && o !== c)) o.production = 'warrior';
    if (autoProd) c.autoProd = autoProd; else delete c.autoProd;
    c.buildings = (c.buildings ?? []).filter((b: string) => b !== prod);
    delete c.lastBuilt; g.setProduction(c.id, prod); c.shields = 999;
    for (const u of g.units.filter((u: any) => u.civId === p)) { u.orders = 'fortify'; u.fortified = true; }
    a.doEndTurn();
    return { prod: c.production ?? null, stored: c.autoProd ?? null };
  }, [prod, autoProd ?? '', pref ?? '']);

test.describe('REPEAT-DEFAULT', () => {
  test('an unset city repeats a finished unit', async ({ page }) => {
    await tiny(page);
    expect(await finish(page, 'warrior')).toEqual({ prod: 'warrior', stored: null });
  });
  test('a city set to Ask still asks; a stored Ask pref is honoured', async ({ page }) => {
    await tiny(page);
    expect((await finish(page, 'warrior', 'ask')).prod).toBeNull();
    expect((await finish(page, 'warrior', undefined, 'always')).prod).toBeNull();
  });
  test('a finished improvement still asks', async ({ page }) => {
    await tiny(page);
    expect((await finish(page, 'barracks')).prod).toBeNull();
  });
});

test('ODDS-LABEL-ORDER: badge reads "vs Defender · No moves left"', async ({ page }) => {
  await tiny(page);
  const label = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp; const p = g.config.playerCivId;
    const ec = g.cities.find((c: any) => c.civId !== p);
    const u = g.spawnUnit(p, 'archer', ec.x - 1, ec.y); u.movesLeft = 0; g.selectedUnitId = u.id;
    const pv = a.attackPreviewAt(ec.x, ec.y, true);
    a.showAttackPreview(ec.x, ec.y, pv, false);
    return a.renderer.oddsPreview.label as string;
  });
  expect(label).toMatch(/^vs \S+ · No moves left$/);
});

test.describe('ESC-DESELECT', () => {
  test('Esc lets go of the selected unit before opening the menu', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => { const w = window as unknown as W; const g = w.__epochGame; const p = g.config.playerCivId; g.selectedUnitId = g.units.find((u: any) => u.civId === p).id; w.__epochApp.updateHUD(); });
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId)).toBeNull();
    await expect(page.getByTestId('overlay')).toBeHidden();
  });
  test('Esc closes an open dialog first and keeps the unit selected', async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => { const w = window as unknown as W; const g = w.__epochGame; const p = g.config.playerCivId; const id = g.units.find((u: any) => u.civId === p).id; g.selectedUnitId = id; w.__epochApp.updateHUD(); w.__epochApp.showGameOptions(); return id; });
    await expect(page.getByTestId('overlay')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('overlay')).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId)).toBe(id);
  });
});

test('GOTO-ONE-CLICK: with a mouse, Goto mode sends the unit on one click', async ({ page }) => {
  await tiny(page);
  const d = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const p = g.config.playerCivId;
    const c = g.cities.find((c: any) => c.civId === p);
    const u = g.spawnUnit(p, 'warrior', c.x, c.y + 1); u.movesLeft = 1; g.selectedUnitId = u.id; w.__epochApp.updateHUD();
    g.cameraX = u.x; g.cameraY = u.y; w.__epochApp.requestRender();
    return { id: u.id, x: u.x, y: u.y - 3 >= 0 ? u.y - 3 : u.y + 3 };
  });
  await page.waitForTimeout(200);
  await page.keyboard.press('g');
  const pt = await page.evaluate(([tx, ty]) => { const w = window as unknown as W; const g = w.__epochGame; const r = w.__epochApp.renderer; const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20); const rect = r.canvas.getBoundingClientRect(); return { x: rect.left + s.x, y: rect.top + s.y }; }, [d.x + 3, d.y]);
  await page.mouse.click(pt.x, pt.y);
  await expect.poll(() => page.evaluate((id) => { const g = (window as unknown as W).__epochGame; const u = g.units.find((x: any) => x.id === id); return u.orders === 'goto' || u.x !== undefined && (u.gotoPath?.length ?? 0) > 0 || g.logEntries.some((e: any) => /ordered to Goto/.test(e.text)); }, d.id)).toBe(true);
});
