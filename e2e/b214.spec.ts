import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

/**
 * b214: every modal waits for the open menu (MODALS-OVER-MENU-ALL); no end-turn path skips a
 * pending research choice (END-TURN-RESEARCH-GUARD); a click outside the turn report closes it
 * and still reaches its target (REPORT-OUTSIDE-CLICK).
 */
const B32 = () => readFileSync('e2e/fixtures/b183-32-end.export.json.gz');

async function base(page: Page): Promise<void> {
  await loadExport(page, B32(), 565);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.hideOverlay?.();
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'warriors';
    a.updateHUD();
  });
}
async function press(page: Page, sel: string): Promise<void> {
  const b = (await page.locator(sel).first().boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}
const turn = (page: Page) => page.evaluate(() => (window as any).__epochGame.turn as number);

// ---- Item 2: research guard on every end-turn path ----
async function researchPending(page: Page): Promise<void> {
  await base(page);
  await page.evaluate(() => { const a = (window as any).__epochApp; a.game.playerCiv.researching = null; a.hideOverlay?.(); a.updateHUD(); });
  expect(await page.evaluate(() => (window as any).__epochApp.needsSciencePicker())).toBe(true);
}
async function expectHeld(page: Page): Promise<void> {
  await expect(page.getByText(/Choose research first/).first()).toBeVisible({ timeout: 3000 });
  await page.waitForTimeout(1500);
  expect(await turn(page)).toBe(565);
  await expect(page.getByTestId('science-picker')).toBeVisible();
}

test.describe('END-TURN-RESEARCH-GUARD', () => {
  test('Menu > End Turn Now after the picker was put off with Later', async ({ page }) => {
    await researchPending(page);
    await page.evaluate(() => (window as any).__epochApp.maybeShowSciencePicker('radio'));
    await page.getByTestId('science-later').click();
    await expect(page.getByTestId('science-picker')).toBeHidden();
    await press(page, '[data-testid="btn-menu"]');
    await press(page, '[data-testid="menu-endturn-now"]');
    await expectHeld(page);
  });
  test('Menu > End Turn after the picker was put off with Later', async ({ page }) => {
    await researchPending(page);
    await page.evaluate(() => (window as any).__epochApp.maybeShowSciencePicker('radio'));
    await page.getByTestId('science-later').click();
    await press(page, '[data-testid="btn-menu"]');
    await press(page, '[data-testid="menu-endturn"]');
    await expectHeld(page);
  });
  test('Menu > End Turn Now', async ({ page }) => {
    await researchPending(page);
    await press(page, '[data-testid="btn-menu"]');
    await press(page, '[data-testid="menu-endturn-now"]');
    await expectHeld(page);
  });
  test('Menu > End Turn', async ({ page }) => {
    await researchPending(page);
    await press(page, '[data-testid="btn-menu"]');
    await press(page, '[data-testid="menu-endturn"]');
    await expectHeld(page);
  });
  test('End Turn chip', async ({ page }) => {
    await researchPending(page);
    await page.evaluate(() => (window as any).__epochApp.placeEndAnyway(true));
    await press(page, '[data-testid="btn-endturn-anyway"]');
    await expectHeld(page);
  });
  test('HUD End Turn button', async ({ page }) => {
    await researchPending(page);
    await press(page, '[data-testid="btn-endturn"]');
    await expectHeld(page);
  });
  test('Shift+Enter', async ({ page }) => {
    await researchPending(page);
    await page.evaluate(() => (window as any).__epochApp.focusPlayShell());
    await page.keyboard.press('Shift+Enter');
    await expectHeld(page);
  });
  test('Ctrl+N', async ({ page }) => {
    await researchPending(page);
    await page.evaluate(() => (window as any).__epochApp.focusPlayShell());
    await page.keyboard.press('Control+n');
    await expectHeld(page);
  });
  test('End Turn Now command', async ({ page }) => {
    await researchPending(page);
    await page.evaluate(() => (window as any).__epochApp.requestEndTurn(true));
    await expectHeld(page);
  });
});

// ---- Item 1: modals wait for the open menu ----
async function menuOpen(page: Page): Promise<void> {
  await press(page, '[data-testid="btn-menu"]');
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(700);
}
test.describe('MODALS-OVER-MENU-ALL', () => {
  test('the Science Advisor research picker waits for the menu', async ({ page }) => {
    await base(page);
    await menuOpen(page);
    await page.evaluate(() => { const a = (window as any).__epochApp; a.game.playerCiv.researching = null; a.maybeShowSciencePicker('chivalry'); });
    await page.waitForTimeout(400);
    await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('science-picker')).toBeHidden();
    await press(page, '[data-testid="btn-menu"]');
    await expect(page.getByTestId('science-picker')).toBeVisible();
  });
  test('a world-event card waits for the menu', async ({ page }) => {
    await base(page);
    await menuOpen(page);
    await page.evaluate(() => { const a = (window as any).__epochApp; a.game.pendingWorldEvent = { kind: 'warming', desert: 3, flooded: 1, nearPlayer: 1, polluted: 84 }; a.showWorldEventCard(); });
    await page.waitForTimeout(400);
    await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('world-event-card')).toBeHidden();
    await press(page, '[data-testid="btn-menu"]');
    await expect(page.getByTestId('world-event-card')).toBeVisible();
  });
  test('a confirm dialog waits for the menu', async ({ page }) => {
    await base(page);
    await menuOpen(page);
    await page.evaluate(() => { (window as any).__epochApp.showConfirmDialog({ testid: 'b214-confirm', title: 'Test', body: 'Body', confirm: 'OK' }, () => {}); });
    await page.waitForTimeout(400);
    await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('[data-testid="overlay"]:visible')).toHaveCount(0);
    await press(page, '[data-testid="btn-menu"]');
    await expect(page.locator('[data-testid="overlay"]:visible').first()).toBeVisible();
  });
});

// ---- Item 3: a click outside the turn report closes it and goes through ----
async function report(page: Page): Promise<void> {
  await base(page);
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.showTurnReport(g.logEntries.slice(-4), g.turn);
  });
  await expect(page.getByTestId('turn-report')).toBeVisible();
}
test.describe('REPORT-OUTSIDE-CLICK', () => {
  for (let i = 0; i < 3; i++) test(`map: a click on an empty tile closes the report and gives a Goto preview there (${i})`, async ({ page }) => {
    await report(page);
    const pt = await page.evaluate(() => {
      const a = (window as any).__epochApp; const g = a.game; const r = a.renderer;
      const rc = r.canvas.getBoundingClientRect();
      const mine: any[] = [];
      for (let y = 0; y < g.map.height; y++) for (let x = 0; x < g.map.width; x++) {
        const t = g.map.tiles[y][x];
        if (t.terrain !== 'ocean' && !g.cityAt(x, y) && !g.units.some((u: any) => u.x === x && u.y === y) && g.isExplored?.(g.config.playerCivId, x, y) !== false) mine.push({ x, y, name: `${x},${y}` });
      }
      const u = g.units.find((v: any) => v.civId === g.config.playerCivId && v.embarkedOn === null && !g.cities.some((c: any) => c.x === v.x && c.y === v.y) && g.getUnitType(v.typeId)?.domain === 'land');
      if (!u) return null;
      u.fortified = false; u.orders = null; u.movesLeft = Math.max(u.movesLeft ?? 0, 3); g.selectedUnitId = u.id; a.updateHUD();
      for (const c of mine) {
        const s = r.tileToScreen(c.x, c.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
        const x = rc.x + s.x * (rc.width / r.viewW), y = rc.y + s.y * (rc.height / r.viewH);
        if (document.elementFromPoint(x, y) !== r.canvas) continue;
        const p = a.pickMapTile(x - rc.x, y - rc.y);
        if (!p || p.x !== c.x || p.y !== c.y) continue;
        if (Math.abs(c.x - u.x) + Math.abs(c.y - u.y) < 2 || Math.abs(c.x - u.x) + Math.abs(c.y - u.y) > 5) continue;
        return { x, y, name: c.name as string };
      }
      return null;
    });
    test.skip(!pt, 'no empty land on screen');
    await page.waitForTimeout(150 * i);
    const snap = () => page.evaluate(() => { const a = (window as any).__epochApp; const g = a.game; return JSON.stringify({ s: a.screen, sel: g.selectedUnitId, ti: !!document.querySelector('[data-testid="tile-info"]:not(.hidden)'), uh: !!document.querySelector('[data-testid="units-here"]:not(.hidden)'), ov: !!document.querySelector('[data-testid="overlay"]:not(.hidden)'), cam: [g.cameraX, g.cameraY], goto: a.gotoPreview ? [a.gotoPreview.gx, a.gotoPreview.gy] : null, ux: g.selectedUnit?.()?.x, uy: g.selectedUnit?.()?.y }); });
    const before = await snap();
    await page.mouse.click(pt!.x, pt!.y);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (document.querySelector('[data-testid="turn-report"]') as HTMLElement).classList.contains('hidden'))).toBe(true);
    // The click still reached the map (a Goto preview for the selected unit).
    await expect.poll(snap).not.toBe(before);
  });
  test('map (QA T746 save): after a real End Turn, a click on an own unit selects it and closes the Turn report', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await loadExport(page, readFileSync('e2e/fixtures/b183-46-end.export.json.gz'), 746);
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const a = (window as any).__epochApp; const g = a.game;
      a.hideOverlay?.();
      if (!g.playerCiv.researching) a.needsSciencePicker = () => false;
      for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'coinage';
      a.updateHUD();
      a.doEndTurn(true);
    });
    await page.waitForFunction(() => (window as any).__epochGame.turn === 747, null, { timeout: 60_000 });
    for (let i = 0; i < 6; i++) {
      const ok = page.locator('[data-testid="world-event-card-ok"]:visible, [data-testid="production-later"]:visible, [data-testid="science-later"]:visible').first();
      if (await ok.isVisible().catch(() => false)) await ok.click();
      await page.waitForTimeout(400);
    }
    await expect(page.getByTestId('turn-report')).toBeVisible({ timeout: 20_000 });
    const pt = await page.evaluate(() => {
      const a = (window as any).__epochApp; const g = a.game; const r = a.renderer;
      const rc = r.canvas.getBoundingClientRect();
      const mine = g.units.filter((u: any) => u.civId === g.config.playerCivId && u.embarkedOn == null && u.id !== g.selectedUnitId);
      for (const u of mine) {
        const s = r.tileToScreen(u.x, u.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
        const x = rc.x + s.x * (rc.width / r.viewW), y = rc.y + s.y * (rc.height / r.viewH);
        if (document.elementFromPoint(x, y) !== r.canvas) continue;
        const p = a.pickMapTile(x - rc.x, y - rc.y);
        if (!p || p.x !== u.x || p.y !== u.y) continue;
        return { x, y, id: u.id, ux: u.x, uy: u.y };
      }
      return { dbg: mine.length, sel: g.selectedUnitId, hit: mine.slice(0,5).map((u: any) => { const s = r.tileToScreen(u.x, u.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20); const x = rc.x + s.x * (rc.width / r.viewW), y = rc.y + s.y * (rc.height / r.viewH); return [u.x,u.y,Math.round(x),Math.round(y),(document.elementFromPoint(x,y) as any)?.dataset?.testid ?? document.elementFromPoint(x,y)?.tagName]; }) } as any;
    });
    test.skip(!pt || (pt as any).dbg !== undefined, 'no own unit on screen');
    await page.mouse.click(pt!.x, pt!.y);
    // At once (not the report's own fade a few seconds later).
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (document.querySelector('[data-testid="turn-report"]') as HTMLElement).classList.contains('hidden'))).toBe(true);

    await expect.poll(() => page.evaluate(() => { const g = (window as any).__epochGame; const u = g.units.find((x: any) => x.id === g.selectedUnitId); return (u ? `${u.x},${u.y}` : '') + (document.querySelector('[data-testid="units-here"]:not(.hidden)') ? ' list' : ''); })).toMatch(new RegExp(`^${pt!.ux},${pt!.uy}| list$`));
  });
  for (const pre of ['none', 'same'] as const) test(`map: a click on an own unit (selected before: ${pre}) selects it and closes the report`, async ({ page }) => {
    await report(page);
    const pt = await page.evaluate((pre) => {
      const a = (window as any).__epochApp; const g = a.game; const r = a.renderer;
      const rc = r.canvas.getBoundingClientRect();
      const mine = g.units.filter((u: any) => u.civId === g.config.playerCivId && u.embarkedOn === null && !g.cities.some((c: any) => c.x === u.x && c.y === u.y) && g.units.filter((v: any) => v.x === u.x && v.y === u.y).length === 1);
      for (const u of mine) {
        const s = r.tileToScreen(u.x, u.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
        const x = rc.x + s.x * (rc.width / r.viewW), y = rc.y + s.y * (rc.height / r.viewH);
        if (document.elementFromPoint(x, y) !== r.canvas) continue;
        const p = a.pickMapTile(x - rc.x, y - rc.y);
        if (!p || p.x !== u.x || p.y !== u.y) continue;
        g.selectedUnitId = pre === 'same' ? u.id : null; a.updateHUD();
        return { x, y, id: u.id };
      }
      return null;
    }, pre);
    test.skip(!pt, 'no own unit on screen');
    await expect(page.getByTestId('turn-report')).toBeVisible();
    await page.mouse.click(pt!.x, pt!.y);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (document.querySelector('[data-testid="turn-report"]') as HTMLElement).classList.contains('hidden'))).toBe(true);
    await expect.poll(() => page.evaluate(() => (window as any).__epochGame.selectedUnitId)).toBe(pt!.id);
  });
  test('HUD: a click inside the report keeps it; one click on Science opens it and closes the report', async ({ page }) => {
    await report(page);
    const b = (await page.getByTestId('turn-report').boundingBox())!;
    const ok = await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return !!e && !e.closest('button, [data-report-idx]'); }, { x: b.x + 12, y: b.y + 8 });
    expect(ok).toBe(true);
    await page.mouse.click(b.x + 12, b.y + 8);
    await expect(page.getByTestId('turn-report')).toBeVisible();
    await press(page, '[data-testid="btn-tech"]:visible');
    await expect(page.getByTestId('turn-report')).toBeHidden();
    await expect(page.locator('[data-testid="overlay"]:not(.hidden)')).toBeVisible();
  });
});

// ---- Item 5: the menu button is never dead under the research picker ----
test('MENU-DEAD-UNDER-PICKER: one click on Menu with the research picker up opens the menu', async ({ page }) => {
  await base(page);
  await page.evaluate(() => { const a = (window as any).__epochApp; a.game.playerCiv.researching = null; a.maybeShowSciencePicker('chivalry'); });
  await expect(page.getByTestId('science-picker')).toBeVisible();
  await page.waitForTimeout(600);
  await press(page, '[data-testid="btn-menu"]');
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('menu-panel')).toBeVisible();
  await expect(page.getByTestId('science-picker')).toBeHidden();
});
