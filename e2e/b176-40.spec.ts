import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/**
 * #139 follow-ups.
 * OFFSCREEN-SELECT-GUARD-DEAD-CODE: the TRIREME-SELECTED-OFFSCREEN guard sat in the unused
 *   onMapClick; the live tap path (onMapPointerUp) never asked it. A click / tap on the map
 *   with the selected unit panned off screen opened a Goto preview for it.
 * MAP-AUTOPAN-AFTER-ACTION (touch): the "pointer busy" clock only ran on mouse hover.
 * REPORT-X-CLICKTHROUGH: any close control that vanishes mid-press owns the rest of the press.
 * HISTORIANS-TOPBAR-UNDIMMED / DIPLO-PEACE-LABEL.
 */
const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b176-30-end.export.json.gz', import.meta.url)));

async function importSave(page: Page, phone = false): Promise<void> {
  await tiny(page, { phone });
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
  // A map press right after a dialog closes belongs to that dialog (REPORT-X-CLICKTHROUGH).
  await page.waitForTimeout(450);
}

/** Select warrior #277, pan the camera ~25 tiles away, return a visible land tile's client point. */
async function selectAndPanAway(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const a = w.__epochApp;
    const u = g.units.find((x: any) => x.id === 277);
    g.selectedUnitId = 277;
    a.render?.();
    g.cameraX = u.x - 25;
    g.cameraY = u.y;
    a.render?.();
    const r = a.renderer;
    const rect = r.canvas.getBoundingClientRect();
    const t = r.screenToTile(r.viewW / 2, r.viewH / 2, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const s = r.tileToScreen(t.x, t.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    return { onScreen: a.tileOnScreen(u.x, u.y), x: rect.left + s.x, y: rect.top + s.y, ux: u.x, uy: u.y };
  });
}

async function afterTap(page: Page) {
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const w = window as unknown as W;
    const u = w.__epochGame.units.find((x: any) => x.id === 277);
    return { sel: w.__epochGame.selectedUnitId, preview: w.__epochApp.gotoPreview, x: u.x, y: u.y, goto: u.gotoX ?? u.goto ?? null };
  });
}

test.describe('b176-40 OFFSCREEN-SELECT-GUARD', () => {
  test('1280: a real click on the map with the selected unit panned off screen is a tile click', async ({ page }) => {
    await importSave(page);
    const p = await selectAndPanAway(page);
    expect(p.onScreen).toBe(false);
    await page.mouse.click(p.x, p.y);
    const r = await afterTap(page);
    expect(r.preview).toBeNull();
    expect(r.sel).not.toBe(277);
    expect([r.x, r.y]).toEqual([p.ux, p.uy]);
    await expect(page.getByTestId('goto-hint')).toBeHidden();
  });

  test.describe('phone (touch)', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    test('390: a real tap with the selected unit off screen opens no Goto preview', async ({ page }) => {
      await importSave(page, true);
      const p = await selectAndPanAway(page);
      expect(p.onScreen).toBe(false);
      await page.touchscreen.tap(p.x, p.y);
      const r = await afterTap(page);
      expect(r.preview).toBeNull();
      expect(r.sel).not.toBe(277);
      expect([r.x, r.y]).toEqual([p.ux, p.uy]);
    });

    test('390: a touch drag on the map counts as "pointer busy" for the auto-advance pan', async ({ page }) => {
      await importSave(page, true);
      const p = await selectAndPanAway(page);
      await page.evaluate(() => ((window as unknown as W).__epochApp.mapPointerAt = -1e9));
      // A finger panning the map sends no mouse events at all (unlike a tap's compat mousemove).
      const cdp = await page.context().newCDPSession(page);
      const pt = (dx: number) => [{ x: p.x + dx, y: p.y, id: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(0) });
      for (const dx of [10, 25, 40]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(dx) });
      const ago = await page.evaluate(() => performance.now() - (window as unknown as W).__epochApp.mapPointerAt);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      expect(ago).toBeLessThan(1500);
    });
  });
});

test.describe('b176-40 REPORT-X-CLICKTHROUGH', () => {
  test('1920: a close X outside the listed surfaces that vanishes mid-press does not reach the map', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await tiny(page);
    await page.evaluate(() => {
      const w = window as any;
      const card = document.createElement('div');
      card.setAttribute('data-testid', 'probe-report');
      card.style.cssText = 'position:fixed;left:700px;top:100px;width:100px;height:60px;z-index:50;background:#333';
      card.innerHTML = '<button type="button" data-testid="probe-report-close" style="position:absolute;left:62px;top:14px;width:30px;height:24px">×</button>';
      document.body.appendChild(card);
      card.querySelector('button')!.addEventListener('pointerdown', () => card.remove());
      w.__mapHits = 0;
      const c = document.querySelector('canvas')!;
      for (const t of ['pointerup', 'click']) c.addEventListener(t, () => (w.__mapHits += 1));
    });
    await page.mouse.click(777, 126);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as any).__mapHits)).toBe(0);
    await expect(page.getByTestId('ui-toast')).not.toContainText(/Unexplored|No route/);
  });
});

test.describe('b176-40 Lows', () => {
  test('1280: Historians dims the top bar; clicking Menu closes the report and opens the menu', async ({ page }) => {
    await tiny(page);
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('menu-historians').click();
    await expect(page.getByTestId('historians-report')).toBeVisible();
    const f = await page.locator('.hud-top').evaluate((el) => getComputedStyle(el).filter);
    expect(f).toContain('brightness');
    const mb = (await page.getByTestId('btn-menu').boundingBox())!;
    await page.mouse.click(mb.x + mb.width / 2, mb.y + mb.height / 2);
    await expect(page.getByTestId('historians-report')).toHaveCount(0);
    await expect(page.getByTestId('menu-panel')).toBeVisible();
  });

  test('at war the diplomacy card offers Cease-fire, not Peace', async ({ page }) => {
    await importSave(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showDiplo());
    // DIPLO-DUPLICATE-CEASEFIRE: exactly one Cease-fire on a card at war, and no Peace.
    const card = page.locator('article.dl-card:has([data-testid^="diplo-cease-"]:not([hidden]))').first();
    await expect(card.getByRole('button', { name: /^Cease-fire/ })).toHaveCount(1);
    await expect(card.locator('[data-testid^="diplo-peace-"]')).toBeHidden();
  });
});

test.describe('b176-40 TURNREPORT-X-1920', () => {
  for (const how of ['plain', 'auto-hide mid-press', 'covered mid-press', 'hidden by the game just before the press'] as const) {
    test(`1920x1080: real mouse down/up on the end-of-turn report X never reaches the map (${how})`, async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await importSave(page);
      await page.evaluate(() => {
        const a = (window as unknown as W).__epochApp;
        const g = (window as unknown as W).__epochGame;
        a.showTurnReport([{ turn: g.turn, kind: 'info', text: 'Babylon grows to size 6.' }, { turn: g.turn, kind: 'info', text: 'Uruk builds Warriors.' }], g.turn);
        const w = window as any;
        w.__mapHits = [];
        for (const k of ['handleForeignTap', 'handleGotoTap', 'pressOwnTile', 'previewGotoTo', 'showTileInfo', 'showToast']) {
          const o = a[k].bind(a);
          a[k] = (...x: unknown[]) => { if (k !== 'showToast' || /Unexplored|No route/.test(String(x[0]))) w.__mapHits.push(k); return o(...x); };
        }
      });
      const x = page.getByTestId('btn-turn-report-close');
      await expect(x).toBeVisible();
      const b = (await x.boundingBox())!;
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
      await page.mouse.move(cx, cy);
      if (how === 'hidden by the game just before the press') {
        await page.evaluate(() => (window as unknown as W).__epochApp.hideTurnReport());
        await page.waitForTimeout(120);
      }
      await page.mouse.down();
      if (how === 'auto-hide mid-press') await page.evaluate(() => (window as unknown as W).__epochApp.hideTurnReport());
      // A Goto hint (or the Save dialog) hides the report by CSS only (visibility), no class change.
      if (how === 'covered mid-press') await page.evaluate(() => document.querySelector('[data-testid="goto-hint"]')?.classList.remove('hidden'));
      await page.waitForTimeout(60);
      await page.mouse.up();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as any).__mapHits)).toEqual([]);
      if (how !== 'covered mid-press') await expect(page.getByTestId('turn-report')).toHaveClass(/hidden/);
    });
  }
});
