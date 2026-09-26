import { test, expect, type Page } from '@playwright/test';

/**
 * MAP-02 round world: pan the camera across the east–west seam and move a unit from
 * x = W-1 onto x = 0, on desktop (mouse drag + click) and phone (touch drag + tap).
 * `page.evaluate` sets up the board and reads state; panning and moving go through
 * the real pointer / touch input.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function startRoundGame(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.waitForFunction(() => !!(window as unknown as W).__epochApp?.renderer);
  return page.evaluate(() => {
    const w = window as unknown as W;
    const app = w.__epochApp;
    app.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 11, opponents: 3, barbarians: 'villages' });
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    const Wd = g.map.width;
    const y = g.map.height >> 1;
    // A land bridge across the seam, nobody else nearby, everything known.
    g.units = g.units.filter((u: any) => u.civId === pid && u.typeId === 'settlers');
    g.units = g.units.filter((u: any) => Math.min(u.x, Wd - u.x) > 4);
    g.cities = g.cities.filter((c: any) => Math.min(c.x, Wd - c.x) > 4);
    for (const row of g.map.tiles) for (const t of row) {
      t.explored[pid] = true;
      t.visible[pid] = true;
    }
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const t = g.map.tiles[y + dy][(dx + Wd) % Wd];
        t.terrain = 'grassland';
        t.hut = false;
        t.special = null;
      }
    }
    const u = g.spawnUnit(pid, 'warrior', Wd - 1, y);
    g.selectedUnitId = u.id;
    g.selectedCityId = null;
    app.hideOverlay?.();
    app.screen = 'playing';
    g.screen = 'playing';
    g.zoom = 1;
    g.cameraX = Wd - 3;
    g.cameraY = y;
    app.renderer.clearTerrainCache?.();
    app.requestRender?.();
    return { W: Wd, y, unitId: u.id, wrap: !!g.map.wrap };
  });
}

/** Client coords of a tile centre (its copy nearest the camera). */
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

const camera = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    return { x: g.cameraX, y: g.cameraY };
  });

/** Map drawn this frame: terrain chunks on screen and a non-void pixel at the centre. */
async function mapDrawn(page: Page) {
  return page.evaluate(() => {
    const r = (window as unknown as W).__epochApp.renderer;
    r.render((window as unknown as W).__epochGame);
    const c = r.canvas as HTMLCanvasElement;
    const px = c.getContext('2d')!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data;
    return { drawn: r.lastChunkStats.drawn + (r.lastChunkStats.direct ? 1 : 0), rgb: [px[0], px[1], px[2]] };
  });
}

/** Screen direction that moves the camera by +x tiles (iso: x runs down-right). */
async function panEastVector(page: Page, tiles: number) {
  const a = await tileClient(page, 0, 0);
  const b = await tileClient(page, 1, 0);
  // Dragging the map left-up by one tile step moves the camera one tile east.
  return { dx: -(b.x - a.x) * tiles, dy: -(b.y - a.y) * tiles };
}

test.describe('round world (MAP-02) desktop', () => {
  test('pan across the seam and move a unit from x=W-1 to x=0', async ({ page }) => {
    const info = await startRoundGame(page);
    expect(info.wrap).toBe(true);
    const canvas = page.locator('canvas').first();
    const box = (await canvas.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    // Drag east across the seam in small steps.
    const v = await panEastVector(page, 6);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(cx + (v.dx * i) / 12, cy + (v.dy * i) / 12);
    await page.mouse.up();
    const cam = await camera(page);
    // Started at W-3; six tiles east is x≈3 (wrapped), never clamped at W-1.
    expect(cam.x).toBeGreaterThan(1.5);
    expect(cam.x).toBeLessThan(4.5);
    const d = await mapDrawn(page);
    expect(d.drawn).toBeGreaterThan(0);
    expect(d.rgb.some((c: number) => c > 30)).toBe(true);
    // Back west across the seam.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(cx - (v.dx * i) / 12, cy - (v.dy * i) / 12);
    await page.mouse.up();
    const back = await camera(page);
    expect(back.x).toBeGreaterThan(info.W - 4.5);
    expect(back.x).toBeLessThan(info.W - 1.5);
    // Move: click the tile across the seam.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.cameraX = g.map.width - 0.5;
      w.__epochApp.requestRender?.();
    });
    const target = await tileClient(page, 0, info.y);
    await page.mouse.click(target.x, target.y);
    await expect
      .poll(() => page.evaluate((id) => (window as unknown as W).__epochGame.units.find((u: any) => u.id === id)?.x, info.unitId))
      .toBe(0);
    await page.screenshot({ path: 'test-results/wrap-desktop-after-move.png' });
  });
});

test.describe('round world (MAP-02) phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test('touch-pan across the seam and tap-move a unit from x=W-1 to x=0', async ({ page }) => {
    const info = await startRoundGame(page);
    expect(info.wrap).toBe(true);
    const canvas = page.locator('canvas').first();
    const box = (await canvas.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const v = await panEastVector(page, 6);
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type: string, x: number, y: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', cx, cy);
    for (let i = 1; i <= 12; i++) await touch('touchMove', cx + (v.dx * i) / 12, cy + (v.dy * i) / 12);
    await touch('touchEnd', 0, 0);
    const cam = await camera(page);
    expect(cam.x).toBeGreaterThan(1.5);
    expect(cam.x).toBeLessThan(4.5);
    const d = await mapDrawn(page);
    expect(d.drawn).toBeGreaterThan(0);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.cameraX = g.map.width - 0.5;
      w.__epochApp.requestRender?.();
    });
    const target = await tileClient(page, 0, info.y);
    await page.touchscreen.tap(target.x, target.y);
    // A touch move may ask for a confirming second tap (goto preview).
    const moved = () => page.evaluate((id) => (window as unknown as W).__epochGame.units.find((u: any) => u.id === id)?.x, info.unitId);
    if ((await moved()) !== 0) {
      await page.waitForTimeout(300);
      await page.touchscreen.tap(target.x, target.y);
    }
    await expect.poll(moved).toBe(0);
    await page.screenshot({ path: 'test-results/wrap-phone-after-move.png' });
  });
});
