// Seam screenshots (MAP-02 round world): desktop, desktop zoomed out wide (map copies),
// phone, and the minimap with its split viewport rect.
//   node e2e/tools/wrap-shots.mjs [outDir]   (preview on port 4231)
import { chromium } from 'playwright';
const PORT = 4231;
const out = process.argv[2] ?? '/tmp/epoch-wt-wrap/docs/screenshots/wrap';
const browser = await chromium.launch({ headless: true });
async function shoot(name, viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto(`http://127.0.0.1:${PORT}/?scenario=tiny`);
  await page.waitForFunction(() => !!window.__epochApp?.renderer);
  const info = await page.evaluate((o) => {
    const app = window.__epochApp;
    app.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7, opponents: 3, barbarians: 'restless' });
    const g = window.__epochGame;
    const pid = g.config.playerCivId;
    for (const row of g.map.tiles) for (const t of row) { t.explored[pid] = true; t.visible[pid] = true; }
    app.hideOverlay?.();
    app.screen = 'playing'; g.screen = 'playing';
    g.zoom = o.zoom;
    g.cameraX = 0; g.cameraY = g.map.height / 2;
    app.renderer.clearTerrainCache?.();
    app.requestRender?.();
    return { w: g.map.width, h: g.map.height, wrap: g.map.wrap };
  }, { zoom: opts.zoom ?? 1 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__epochApp.requestRender?.());
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}.png` });
  if (opts.mini) {
    await page.evaluate(() => {
      window.__epochApp.setMinimapOpen?.(true);
      window.__epochApp.requestRender?.();
    });
    await page.waitForTimeout(400);
    const rects = await page.evaluate(() => window.__epochApp.renderer.lastMinimapRects);
    console.log(name, 'minimap rects', JSON.stringify(rects));
    const frame = page.getByTestId('minimap-frame');
    if (await frame.isVisible()) await frame.screenshot({ path: `${out}/${name}-minimap.png` });
    else await page.screenshot({ path: `${out}/${name}-minimap.png` });
  }
  console.log(name, JSON.stringify(info));
  await ctx.close();
}
await shoot('desktop-seam', { width: 1280, height: 800 }, { mini: true });
await shoot('desktop-seam-wide', { width: 1280, height: 800 }, { zoom: 0.35 });
await shoot('phone-seam', { width: 390, height: 844 }, { mobile: true, dpr: 2, mini: true });
await browser.close();
