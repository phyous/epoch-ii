// Screenshot harness for the responsive UI.
// Usage: node e2e/tools/shots.mjs [baseURL] [outDir]
// Requires a running preview server (default http://127.0.0.1:4202).
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:4202';
const out = process.argv[3] || 'docs/screenshots/mobile';
const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844, mobile: true },
  { name: '844x390', width: 844, height: 390, mobile: true },
  { name: '768x1024', width: 768, height: 1024, mobile: true },
  { name: '1280x800', width: 1280, height: 800, mobile: false },
];

const browser = await chromium.launch();
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.mobile ? 2 : 1,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[${vp.name}] pageerror`, e.message));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    } catch {}
  });
  await page.goto(`${base}/?scenario=tiny`);
  await page.getByTestId('play-screen').waitFor();
  await page.waitForTimeout(400);
  // Select the settler so the action bar shows context actions
  await page.evaluate(() => {
    const g = window.__epochGame;
    const app = window.__epochApp;
    const p = g.config.playerCivId;
    let s = g.units.find((u) => u.civId === p && u.typeId === 'settler');
    if (!s) {
      // Tiny scenario has no settler: drop one on open land next to the capital.
      const cap = g.cities.find((c) => c.civId === p);
      const spots = [[3, 0], [0, 3], [-3, 0], [0, -3], [3, 3], [2, 2]];
      for (const [dx, dy] of spots) {
        const x = cap.x + dx, y = cap.y + dy;
        const t = g.map.tiles[y]?.[x];
        if (t && t.terrain !== 'ocean' && !g.cityAt(x, y)) { s = g.spawnUnit(p, 'settler', x, y); break; }
      }
    }
    if (s) {
      g.selectedUnitId = s.id;
      g.cameraX = s.x;
      g.cameraY = s.y;
    }
    app.updateHUD();
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${vp.name}-map.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (overflow > 0) console.warn(`[${vp.name}] horizontal overflow ${overflow}px on map`);

  // City screen
  await page.evaluate(() => {
    const g = window.__epochGame;
    const app = window.__epochApp;
    const s = g.selectedUnit();
    if (s) g.foundCity(s);
    const c = g.cities.find((x) => x.civId === g.config.playerCivId);
    if (c) {
      g.selectedCityId = c.id;
      g.screen = 'city';
      app.sciencePickerGate = false;
      app.pendingSciencePickerAfterCity = false;
      app.showCity();
    }
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${vp.name}-city.png` });
  

  // Science / tech
  await page.evaluate(() => {
    const app = window.__epochApp;
    const g = window.__epochGame;
    app.hideOverlay();
    g.screen = 'playing';
    app.screen = 'playing';
    if (!g.playerCiv.researching) g.playerCiv.researching = 'alphabet';
    app.showTech();
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${vp.name}-science.png` });
  await ctx.close();
}
await browser.close();
console.log('done');
