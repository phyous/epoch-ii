// River review screenshots: generated maps (several seeds) centred on the densest river
// area, at close zoom, plus a hand-painted river (no flow data) to check inferred links.
//
//   npm run build && npx vite preview --port 4230 &
//   node e2e/tools/river-shots.mjs [baseURL] [outDir] [prefix]
import { chromium } from 'playwright';
import fs from 'fs';

const base = process.argv[2] || 'http://127.0.0.1:4230';
const out = process.argv[3] || 'docs/rivers';
const prefix = process.argv[4] || 'after';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('pageerror', e.message));
await page.addInitScript(() => {
  try {
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  } catch {}
});
await page.goto(`${base}/?scenario=tiny`);
await page.getByTestId('play-screen').waitFor();
await page.waitForTimeout(400);

async function show(cam, zoom) {
  await page.evaluate(({ cam, zoom, process_env_nocache }) => {
    const g = window.__epochGame;
    const app = window.__epochApp;
    g.cameraX = cam.x;
    g.cameraY = cam.y;
    g.zoom = zoom;
    g.selectedUnitId = null;
    if (process_env_nocache) app.renderer.terrainCache = false;
    app.renderer?.clearTerrainCache?.();
    app.closeOverlayToMap?.();
    app.hideOverlay?.();
    app.updateHUD?.();
  }, { cam, zoom, process_env_nocache: !!process.env.NOCACHE });
  await page.waitForTimeout(500);
}

for (const seed of [7, 11, 23]) {
  const cam = await page.evaluate((seed) => {
    const app = window.__epochApp;
    app.startGame({ mapSize: 'medium', difficulty: 'prince', playerCivId: 0, seed, opponents: 5, barbarians: 'restless' });
    const g = window.__epochGame;
    const p = g.config.playerCivId;
    for (const row of g.map.tiles) for (const t of row) { t.explored[p] = true; t.visible[p] = true; }
    g.units = g.units.filter((u) => false);
    g.cities = [];
    // Densest river window (7x7).
    let best = { n: -1, x: 0, y: 0 };
    for (let y = 4; y < g.map.height - 4; y++) for (let x = 4; x < g.map.width - 4; x++) {
      let n = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (g.map.tiles[y + dy][x + dx].river) n++;
      if (n > best.n) best = { n, x, y };
    }
    return best;
  }, seed);
  await page.waitForTimeout(300);
  for (const zoom of [1, 1.8]) {
    await show(cam, zoom);
    await page.screenshot({ path: `${out}/${prefix}-seed${seed}-z${zoom}.png` });
  }
}

// Hand-painted river (no flow data): an L-shaped river with a tributary, ending at the sea.
const cam = await page.evaluate(() => {
  const g = window.__epochGame;
  const ox = Math.floor(g.map.width / 2) - 6;
  const oy = Math.floor(g.map.height / 2) - 5;
  const at = (x, y) => g.map.tiles[y][x];
  for (let y = oy - 2; y < oy + 12; y++) for (let x = ox - 2; x < ox + 14; x++) {
    Object.assign(at(x, y), { terrain: x > ox + 10 ? 'ocean' : (x + y) % 5 === 0 ? 'plains' : 'grassland', river: false, riverMask: 0, riverFlow: undefined, road: false, rail: false, improvement: null, special: null, hut: false });
  }
  const pts = [];
  for (let y = oy; y <= oy + 5; y++) pts.push([ox + 2, y]);
  for (let x = ox + 3; x <= ox + 10; x++) pts.push([x, oy + 5]);
  for (let y = oy + 1; y <= oy + 4; y++) pts.push([ox + 7, y]);
  for (const [x, y] of pts) at(x, y).river = true;
  window.__epochApp.debugRefreshRivers?.();
  const dirs = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]];
  for (const [x, y] of pts) {
    let m = 0;
    for (const [dx, dy, bit] of dirs) { const n = at(x + dx, y + dy); if (n && (n.river || n.terrain === 'ocean')) m |= bit; }
    const t = at(x, y);
    t.riverMask = m;
    delete t.riverFlow;
  }
  return { x: ox + 6, y: oy + 4 };
});
for (const zoom of [1, 1.8]) {
  await show(cam, zoom);
  await page.screenshot({ path: `${out}/${prefix}-painted-z${zoom}.png` });
}
await browser.close();
