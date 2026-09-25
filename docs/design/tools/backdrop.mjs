// Clean map-canvas backdrops (the game's own renderer, HUD hidden) for the HTML mockups.
import { chromium } from 'playwright';
import fs from 'fs';
const base = 'http://127.0.0.1:4220';
const storage = JSON.parse(fs.readFileSync(`/tmp/epoch-stage-${process.env.STAGE || 'mid'}.json`, 'utf8'));
const browser = await chromium.launch();
for (const vp of [
  { name: 'desktop', width: 1770, height: 1100, dpr: 2, zoom: 1 },
  { name: 'phone', width: 390, height: 844, dpr: 3, zoom: 1 },
]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr });
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, storage);
  const page = await ctx.newPage();
  await page.goto(base + '/');
  await page.getByTestId('btn-continue').click();
  await page.getByTestId('play-screen').waitFor();
  await page.waitForTimeout(500);
  const info = await page.evaluate(({ fx, fy }) => {
    const g = window.__epochGame; const a = window.__epochApp;
    g.pendingPrompts = [];
    try { a.closeOverlayToMap(); } catch {}
    const cs = g.cities.filter((c) => c.civId === g.config.playerCivId);
    const cx = cs.reduce((s, c) => s + c.x, 0) / cs.length, cy = cs.reduce((s, c) => s + c.y, 0) / cs.length;
    g.cameraX = cx + fx; g.cameraY = cy + fy;
    const u = g.units.find((u) => u.civId === g.config.playerCivId && u.typeId === 'horseman') || g.units.find((u) => u.civId === g.config.playerCivId && !u.fortified);
    g.selectedUnitId = null;
    a.updateHUD();
    const hide = document.createElement('style');
    hide.textContent = '.hud-side,.hud-top,.action-bar,.status-bar,.coach-strip,.map-controls{display:none!important}';
    document.head.appendChild(hide);
    window.dispatchEvent(new Event('resize'));
    const st = document.createElement('style');
    st.textContent = 'body *:not(#map-canvas):not(.map-stage):not(.game-main):not(.play-root):not(#app){visibility:hidden!important} #map-canvas{visibility:visible!important}';
    document.head.appendChild(st);
    return { w: g.map.width, h: g.map.height, cx, cy, sel: u && u.typeId };
  }, { fx: Number(process.env.FX || -3), fy: Number(process.env.FY || -3) });
  console.log(vp.name, JSON.stringify(info));
  await page.waitForTimeout(400);
  await page.evaluate(({ fx, fy }) => { const g = window.__epochGame; const cs = g.cities.filter((c) => c.civId === g.config.playerCivId); g.cameraX = cs.reduce((s, c) => s + c.x, 0) / cs.length + fx; g.cameraY = cs.reduce((s, c) => s + c.y, 0) / cs.length + fy; g.selectedUnitId = null; window.__epochApp.requestRender?.(); }, { fx: Number(process.env.FX || 0), fy: Number(process.env.FY || 0) });
  if (process.env.NOLABELS) await page.evaluate(() => {
    const r = window.__epochApp.renderer; const orig = r.drawCityPlate.bind(r);
    r.drawCityPlate = (ctx, game, city, cx, top, zoom, own, mode) => orig(ctx, game, city, cx, top, zoom, own, mode, true);
    window.__epochApp.requestRender?.();
  });
  await page.waitForTimeout(600);
  const labels = await page.evaluate(() => {
    const r = window.__epochApp.renderer; const g = window.__epochGame;
    return g.cities.filter((c) => r.cityPlateRects.has(c.id)).map((c) => { const q = r.cityPlateRects.get(c.id); return { name: c.name, size: c.size, civ: c.civId, own: c.civId === g.config.playerCivId, prod: c.production, x: q.x, y: q.y, w: q.w, h: q.h }; });
  });
  fs.writeFileSync(`docs/design/mock/assets/map-${process.env.STAGE || 'mid'}-${vp.name}${process.env.NOLABELS ? '-bare' : ''}.json`, JSON.stringify(labels, null, 1));
  const el = await page.$('#map-canvas');
  await el.screenshot({ path: `docs/design/mock/assets/map-${process.env.STAGE || 'mid'}-${vp.name}${process.env.NOLABELS ? '-bare' : ''}.png` });
  await ctx.close();
}
await browser.close();
