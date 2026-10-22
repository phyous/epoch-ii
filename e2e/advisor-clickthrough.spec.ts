import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/**
 * MARSHAL-THANKYOU-CLICKTHROUGH: "Thank you" on the Marshal's card went through to the map
 * and opened a Goto preview for the selected Trireme. Every button that dismisses its own
 * card owns its whole press.
 */
const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b176-30-end.export.json.gz', import.meta.url)));

async function importSave(page: Page): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'b176-30-end.export.json', mimeType: 'application/json', buffer: SAVE });
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn > 130, null, { timeout: 30_000 });
  for (let i = 0; i < 3; i++) {
    const y = page.locator('[data-testid$="-yes"]').first();
    if (await y.count()) await y.click().catch(() => {});
  }
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
}

async function armSpy(page: Page) {
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const w = window as any;
    w.__mapTaps = [];
    for (const k of ['handleForeignTap', 'handleGotoTap', 'pressOwnTile', 'previewGotoTo', 'showTileInfo']) {
      const o = a[k].bind(a);
      a[k] = (...x: unknown[]) => { w.__mapTaps.push(k); return o(...x); };
    }
  });
}

const MARSHAL = { id: 'military', mood: 'worried', text: 'Our cities stand undefended, Sire.', facts: [], urgency: 2, topic: 'e2e-marshal' };

for (const vp of [{ width: 1920, height: 1080 }, { width: 1280, height: 800 }]) {
  for (const how of ['plain', 'card replaced mid-press', 'card times out mid-press'] as const) {
    test(`${vp.width}: real mouse down/up on the Marshal's "Thank you" never reaches the map (${how})`, async ({ page }) => {
      await page.setViewportSize(vp);
      await importSave(page);
      await page.evaluate((line) => {
        const w = window as any;
        const a = w.__epochApp;
        const g = w.__epochGame;
        const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'trireme') ?? g.units.find((x: any) => x.civId === g.config.playerCivId && x.movesLeft > 0);
        g.selectedUnitId = u.id;
        g.cameraX = u.x;
        g.cameraY = u.y;
        a.render?.();
        w.__epochShowAdvisorPopup(a, line);
      }, MARSHAL);
      const btn = page.getByTestId('advisor-popup-dismiss');
      await expect(btn).toBeVisible();
      await armSpy(page);
      const b = (await btn.boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      if (how === 'card replaced mid-press') await page.evaluate(() => document.querySelector('[data-testid="advisor-popup"]')?.remove());
      if (how === 'card times out mid-press') await page.evaluate(() => document.querySelector('[data-testid="advisor-popup"]')?.classList.add('is-out'));
      await page.waitForTimeout(60);
      await page.mouse.up();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as any).__mapTaps)).toEqual([]);
      expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview)).toBeNull();
    });
  }

  test(`${vp.width}: the Marshal's card timing out just as "Thank you" is pressed does not hand the press to the map`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.clock.install();
    await importSave(page);
    await page.evaluate((line) => {
      const w = window as any;
      const a = w.__epochApp;
      const g = w.__epochGame;
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'trireme') ?? g.units.find((x: any) => x.civId === g.config.playerCivId && x.movesLeft > 0);
      g.selectedUnitId = u.id;
      g.cameraX = u.x;
      g.cameraY = u.y;
      a.render?.();
      w.__epochShowAdvisorPopup(a, line);
    }, MARSHAL);
    const btn = page.getByTestId('advisor-popup-dismiss');
    await expect(btn).toBeVisible();
    const b = (await btn.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    // The card fades after 16 s on screen; the press arrives 0.6 s into the fade-out.
    await page.mouse.move(5, 300);
    await page.clock.runFor(16_400);
    await expect(page.getByTestId('advisor-popup')).toHaveCount(0);
    await page.clock.runFor(600);
    await armSpy(page);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await page.clock.runFor(300);
    expect(await page.evaluate(() => (window as any).__mapTaps)).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview)).toBeNull();
  });
}

for (const order of ['picker first (End Turn order)', 'report first'] as const) {
  test(`PROD-CHOICE-REOPENS-REPORT (${order}): answering the production picker does not bring back the turn report`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    const report = () =>
      page.evaluate(() => {
        const a = (window as unknown as W).__epochApp;
        const g = (window as unknown as W).__epochGame;
        a.showTurnReport([{ turn: g.turn, kind: 'info', text: 'Babylon grows to size 2.' }], g.turn);
      });
    const picker = () =>
      page.evaluate(() => {
        const a = (window as unknown as W).__epochApp;
        const g = (window as unknown as W).__epochGame;
        const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
        city.production = null;
        g.playerProductionIdleQueue = [{ cityId: city.id, finishedId: 'idle', finishedName: '' }];
        a.showProductionPicker();
      });
    if (order === 'report first') {
      await report();
      await page.waitForTimeout(600);
      await picker();
    } else {
      // afterTurn opens the picker, then the report is shown behind it.
      await picker();
      await report();
    }
    await expect(page.getByTestId('production-picker')).toBeVisible();
    await page.waitForTimeout(600);
    await page.locator('[data-testid="production-pick-list"] [data-prod]').first().click();
    await page.getByTestId('production-begin').click();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
    await page.waitForTimeout(800);
    const shown = await page.evaluate(() => {
      const r = document.querySelector('[data-testid="turn-report"]') as HTMLElement;
      return !r.classList.contains('hidden') && getComputedStyle(r).visibility !== 'hidden';
    });
    expect(shown).toBe(false);
  });
}

test('SETTLER-GOTO-SILENT-DROP: a Goto the Settler cannot take is refused out loud, never dropped in silence', async ({ page }) => {
  await tiny(page);
  const d = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    for (const row of g.map.tiles) for (const t of row) t.explored[pid] = true;
    const c = g.cities.find((x: any) => x.civId === pid);
    const u = g.spawnUnit(pid, 'settler', c.x, c.y);
    // A land tile cut off by water on every side (Settlers have no ship).
    let goal: { x: number; y: number } | null = null;
    for (let y = 2; y < g.map.height - 2 && !goal; y++)
      for (let x = 2; x < g.map.width - 2 && !goal; x++) {
        if (Math.max(Math.abs(x - c.x), Math.abs(y - c.y)) < 5) continue;
        const t = g.map.tiles[y][x];
        if (t.terrain === 'ocean' || g.cityAt(x, y) || g.unitsAt(x, y).length) continue;
        let ok = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && (g.cityAt(x + dx, y + dy) || g.unitsAt(x + dx, y + dy).length)) ok = false;
        if (!ok) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) g.map.tiles[y + dy][x + dx].terrain = 'ocean';
        goal = { x, y };
      }
    if (!goal) return null;
    g.selectedUnitId = u.id;
    a.gotoPreview = { unitId: u.id, x: goal.x, y: goal.y, gx: goal.x, gy: goal.y, intent: null };
    a.confirmGotoPreview();
    return { orders: u.orders };
  });
  test.skip(!d, 'no unreachable land tile on this map');
  expect(d!.orders).not.toBe('goto');
  await expect(page.getByTestId('ui-toast')).toContainText(/no route|cannot go/i);
});
