import { test, expect, type Page } from '@playwright/test';
import { hudItem } from './hud-helpers'; // design wave 2: file/audio actions live in the ☰ menu

/**
 * Phone layouts: portrait 390×844 and landscape 844×390 with touch emulation.
 * Everything here is driven through the touch UI (bottom action bar, drawer,
 * map taps) — `page.evaluate` is only used to read state or locate tiles.
 */

type W = Window & { __epochGame: any; __epochApp: any };

const VIEWPORTS = [
  { name: 'portrait', width: 390, height: 844 },
  { name: 'landscape', width: 844, height: 390 },
];

async function noHorizontalOverflow(page: Page, label: string) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  expect(m.sw, `horizontal overflow at ${label}`).toBeLessThanOrEqual(m.iw);
}

/** Client coords of a map tile centre. */
async function tileClient(page: Page, x: number, y: number) {
  return page.evaluate(
    ([tx, ty]) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const r = w.__epochApp.renderer;
      const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
      const rect = r.canvas.getBoundingClientRect();
      return { x: rect.left + s.x, y: rect.top + s.y };
    },
    [x, y]
  );
}

/** Resolve blocking pickers (science / production) through their own UI. */
async function settlePickers(page: Page) {
  for (let i = 0; i < 4; i++) {
    if (await page.getByTestId('science-picker').isVisible()) {
      await page.locator('[data-testid="science-picker"] .science-pick-row').first().click();
      await page.getByTestId('science-begin').click();
      continue;
    }
    if (await page.getByTestId('production-picker').isVisible()) {
      await page.locator('[data-testid="production-picker"] .science-pick-row').first().click();
      await page.getByTestId('production-begin').click();
      continue;
    }
    break;
  }
}

async function startNewGame(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
  });
  await page.goto('/');
  await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
  await noHorizontalOverflow(page, 'title');
  await page.getByTestId('btn-new').click();
  await expect(page.getByTestId('newgame-screen')).toBeVisible();
  await noHorizontalOverflow(page, 'new game');
  // Tap the Advanced disclosure like a player would, then pin the seed.
  await page.locator('details.advanced-seed > summary').click();
  await page.getByTestId('input-seed').fill('42');
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  // Design wave 2: the unit panel folds away until a unit is selected; the next-action disc is always there.
  await expect(page.getByTestId('btn-endturn')).toBeVisible();
}

for (const vp of VIEWPORTS) {
  test.describe(`mobile ${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });

    test('phone chrome: strip, full-bleed map, bar with big targets, crisp canvas', async ({ page }) => {
      await startNewGame(page);
      await noHorizontalOverflow(page, 'play');
      // Design wave 2: the unit panel is the bottom unit card, and a new game opens with the
      // first unit active (Civ II; ergonomics fix 2026-09-26), so the card is on screen.
      await expect(page.getByTestId('unit-panel')).toBeVisible();
      await expect(page.getByTestId('btn-menu')).toBeVisible();
      // Design wave 2: one next-action disc (btn-endturn) replaced the phone bar's Next/End button.
      const bar = page.getByTestId('btn-endturn');
      await expect(bar).toBeVisible();
      const barBox = (await bar.boundingBox())!;
      expect(barBox.height).toBeGreaterThanOrEqual(44);
      expect(barBox.x + barBox.width).toBeLessThanOrEqual(vp.width);
      expect(barBox.y + barBox.height).toBeLessThanOrEqual(vp.height);
      for (const id of ['hud-year', 'hud-gold', 'hud-science']) {
        await expect(page.getByTestId(id)).toBeVisible();
      }
      // Design wave 2 (mock hud-phone): the floating bar shows the year only; the turn number
      // stays in the DOM for the drawer title and screen readers.
      await expect(page.getByTestId('hud-turn')).toBeAttached();
      // Map canvas: full width, backing store scaled by devicePixelRatio.
      const canvas = await page.evaluate(() => {
        const c = document.querySelector('#map-canvas') as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        return { cw: c.width, rw: r.width, dpr: devicePixelRatio, touch: getComputedStyle(c).touchAction };
      });
      expect(canvas.rw).toBeGreaterThanOrEqual(vp.width - 1);
      expect(canvas.cw).toBeGreaterThanOrEqual(Math.floor(canvas.rw * 2) - 2);
      expect(canvas.touch).toBe('none');
      // Every action button meets the touch target size.
      const small = await page.evaluate(() =>
        [...document.querySelectorAll('[data-testid="action-bar"] button')]
          .filter((b) => (b as HTMLElement).offsetParent !== null)
          .map((b) => b.getBoundingClientRect())
          .filter((r) => r.height < 44 || r.width < 44).length
      );
      expect(small).toBe(0);
    });

    test('found a city from the bar, change production in the city sheet, end turn', async ({ page }) => {
      await startNewGame(page);
      // Cycle with the bar's Next Unit button until a Settler is selected.
      for (let i = 0; i < 8; i++) {
        if (await page.getByTestId('btn-found').isVisible()) break;
        await page.getByTestId('btn-endturn').click(); // wave 2: the disc selects the next unit
      }
      const found = page.getByTestId('btn-found');
      await expect(found).toBeVisible();
      await expect(page.getByTestId('action-unit-name')).toHaveText(/Settler/i);
      if (!(await found.isEnabled())) {
        // Rare seed: step the settler one tile with a tap, then retry.
        const pos = await page.evaluate(() => {
          const g = (window as unknown as W).__epochGame;
          const u = g.selectedUnit();
          return { x: u.x + 1, y: u.y };
        });
        const c = await tileClient(page, pos.x, pos.y);
        await page.touchscreen.tap(c.x, c.y);
      }
      await found.click();
      await settlePickers(page);
      const cityId = await page.evaluate(() => {
        const g = (window as unknown as W).__epochGame;
        return g.cities.find((c: any) => c.civId === g.config.playerCivId)?.id ?? null;
      });
      expect(cityId).not.toBeNull();

      // Open the city by tapping it on the map.
      if (!(await page.getByTestId('city-modal').isVisible())) {
        const pos = await page.evaluate(() => {
          const g = (window as unknown as W).__epochGame;
          const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
          g.cameraX = c.x;
          g.cameraY = c.y;
          return { x: c.x, y: c.y };
        });
        await page.waitForTimeout(100);
        const pt = await tileClient(page, pos.x, pos.y);
        await page.touchscreen.tap(pt.x, pt.y - 10);
        if (!(await page.getByTestId('city-modal').isVisible())) {
          await page.getByTestId('btn-view-city').click();
        }
      }
      const modal = page.getByTestId('city-modal');
      await expect(modal).toBeVisible();
      await noHorizontalOverflow(page, 'city');
      const close = page.getByTestId('btn-modal-close');
      const closeBox = (await close.boundingBox())!;
      expect(closeBox.width).toBeGreaterThanOrEqual(40);
      // Sheet: fills the viewport width, body scrolls vertically.
      const sheet = (await modal.boundingBox())!;
      expect(sheet.width).toBeGreaterThanOrEqual(vp.width - 2);
      // City v2 (design wave 2): on phones the catalogue opens from the dock's Change button.
      if (!(await page.locator('[data-prod-tab="units"]').isVisible())) await page.getByTestId('btn-city-change').click();
      await page.locator('[data-prod-tab="units"]').click();
      const row = page.getByTestId('prod-row-warrior');
      await row.scrollIntoViewIfNeeded();
      await row.click();
      await expect
        .poll(() =>
          page.evaluate(() => {
            const g = (window as unknown as W).__epochGame;
            return g.cities.find((c: any) => c.civId === g.config.playerCivId)?.production;
          })
        )
        .toBe('warrior');
      await page.getByTestId('btn-modal-close').click();
      await expect(modal).toBeHidden();
      await settlePickers(page);

      // End turn from the bar: skip remaining units, then the button becomes End Turn.
      const turn0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
      for (let i = 0; i < 12; i++) {
        const t = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
        if (t > turn0) break;
        await settlePickers(page);
        // Design wave 2: the next-action disc cycles units, then reads End turn.
        const barBtn = page.getByTestId('btn-endturn');
        const state = await barBtn.getAttribute('data-state');
        if (state === 'unit' && (await page.getByTestId('btn-skip').isVisible())) await page.getByTestId('btn-skip').click();
        else await barBtn.click();
      }
      await expect
        .poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn))
        .toBeGreaterThan(turn0);
      await noHorizontalOverflow(page, 'after end turn');
    });

    test('zoom: buttons and two-finger pinch', async ({ page }) => {
      // Design wave 2 (DIRECTION §6.2): zoom buttons are off on touch by default; the Options
      // toggle "Zoom buttons" brings them back for accessibility.
      await page.addInitScript(() => localStorage.setItem('epoch-ii-zoom-buttons', '1'));
      await startNewGame(page);
      const z0 = await page.evaluate(() => (window as unknown as W).__epochGame.zoom);
      await page.getByTestId('btn-zoom-in').click();
      const z1 = await page.evaluate(() => (window as unknown as W).__epochGame.zoom);
      expect(z1).toBeGreaterThan(z0);
      await page.getByTestId('btn-zoom-out').click();
      await page.getByTestId('btn-zoom-out').click();
      const z2 = await page.evaluate(() => (window as unknown as W).__epochGame.zoom);
      expect(z2).toBeLessThan(z1);

      // Pinch out via CDP touch points (Chromium derives pointer events from these).
      const cdp = await page.context().newCDPSession(page);
      const box = (await page.getByTestId('map-canvas').boundingBox())!;
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const pts = (d: number) => [
        { x: cx - d, y: cy, id: 1 },
        { x: cx + d, y: cy, id: 2 },
      ];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(30) });
      for (let d = 40; d <= 120; d += 10) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const z3 = await page.evaluate(() => (window as unknown as W).__epochGame.zoom);
      expect(z3).toBeGreaterThan(z2 * 1.5);
      // The pinch must not have been read as a tap / move order.
      await expect(page.getByTestId('tile-info')).toBeHidden();
    });

    test('tap distant tile previews a route; second tap confirms; long-press shows tile info', async ({ page }) => {
      await startNewGame(page);
      await page.getByTestId('btn-endturn').click(); // select first unit (wave 2: the next-action disc)
      const target = await page.evaluate(() => {
        const g = (window as unknown as W).__epochGame;
        const u = g.selectedUnit();
        g.cameraX = u.x;
        g.cameraY = u.y;
        const pid = g.config.playerCivId;
        for (const [dx, dy] of [[3, 0], [0, 3], [-3, 0], [0, -3], [2, 2], [-2, -2], [2, 0], [0, 2], [-2, 0], [0, -2], [2, -2], [-2, 2], [2, 1], [1, 2]]) {
          const x = u.x + dx;
          const y = u.y + dy;
          const t = g.map.tiles[y]?.[x];
          if (!t || !t.explored[pid] || t.terrain === 'ocean') continue;
          if (g.unitsAt(x, y).length || g.cityAt(x, y)) continue;
          if (g.findUnitPath(u, x, y).length) return { x, y, id: u.id };
        }
        return null;
      });
      test.skip(!target, 'no reachable explored tile near the first unit for this seed');
      await page.waitForTimeout(100);
      const pt = await tileClient(page, target!.x, target!.y);
      await page.touchscreen.tap(pt.x, pt.y);
      await expect(page.getByTestId('goto-hint')).toBeVisible();
      await expect(page.getByTestId('goto-hint')).toContainText(/tap again/i);
      const notMoved = await page.evaluate((id) => {
        const g = (window as unknown as W).__epochGame;
        const u = g.units.find((x: any) => x.id === id);
        return { x: u.x, y: u.y, preview: !!(window as unknown as W).__epochApp.renderer.previewPath };
      }, target!.id);
      expect(notMoved.preview).toBe(true);
      await page.touchscreen.tap(pt.x, pt.y);
      await expect(page.getByTestId('goto-hint')).toBeHidden();
      const after = await page.evaluate((id) => {
        const g = (window as unknown as W).__epochGame;
        const u = g.units.find((x: any) => x.id === id);
        return { x: u.x, y: u.y, goto: u.orders === 'goto' };
      }, target!.id);
      expect(after.goto || after.x !== notMoved.x || after.y !== notMoved.y).toBe(true);

      // Long-press on the map → tile info popup
      const box = (await page.getByTestId('map-canvas').boundingBox())!;
      const cdp = await page.context().newCDPSession(page);
      const p = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
      await page.waitForTimeout(700);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(page.getByTestId('tile-info')).toBeVisible();
      await noHorizontalOverflow(page, 'tile info');
      await page.locator('[data-testid="tile-info"] [data-tile-close]').click();
      await expect(page.getByTestId('tile-info')).toBeHidden();
    });

    test('drawer opens every screen and each closes', async ({ page }) => {
      await startNewGame(page);
      await settlePickers(page);
      const screens: [string, string][] = [
        ['btn-tech', 'tech-modal'],
        ['btn-diplo', 'diplo-modal'],
        ['btn-gov', 'gov-modal'],
        ['btn-advisors', 'advisors-modal'],
        ['btn-pedia', 'pedia-modal'],
        ['btn-options', 'game-options-modal'],
      ];
      for (const [btn, modal] of screens) {
        await page.getByTestId('btn-menu').click();
        await expect(page.getByTestId('hud-drawer')).toBeInViewport();
        await noHorizontalOverflow(page, `drawer before ${btn}`);
        await page.getByTestId(btn).click();
        await settlePickers(page);
        if (btn === 'btn-tech' && !(await page.getByTestId(modal).isVisible())) {
          // Science picker gate opened instead; the tree is one tap away.
          await page.getByTestId('btn-menu').click();
          await page.getByTestId(btn).click();
        }
        const m = page.getByTestId(modal);
        await expect(m).toBeVisible();
        const box = (await m.boundingBox())!;
        // Design wave 2 (DIRECTION §5.2): on landscape phones sm/md windows are 420 px side panels.
        const sidePanel = vp.height < 480 && modal === 'game-options-modal';
        expect(box.width).toBeGreaterThanOrEqual(sidePanel ? Math.min(420, vp.width) - 2 : vp.width - 2);
        await noHorizontalOverflow(page, modal);
        const x = page.getByTestId('btn-modal-close');
        const xb = (await x.boundingBox())!;
        expect(Math.min(xb.width, xb.height)).toBeGreaterThanOrEqual(40);
        await x.click();
        await expect(m).toBeHidden();
      }
      // Save / load from the drawer
      await page.getByTestId('btn-menu').click();
      await (await hudItem(page, 'btn-save')).click();
      await expect(page.getByTestId('ui-toast')).toHaveText(/saved/i);
      await expect(page.getByTestId('hud-drawer')).not.toBeInViewport();
      // Minimap overlay toggles
      await page.getByTestId('btn-minimap-toggle').click();
      await expect(page.getByTestId('minimap')).toBeVisible();
      await page.getByTestId('btn-minimap-toggle').click();
      await expect(page.getByTestId('minimap')).toBeHidden();
    });
  });
}
