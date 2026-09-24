// Terrain review screenshots: a terrain gallery (every terrain in 3×3 blocks, a river that
// ends in a delta, a coastline), a natural revealed medium map, a late-game map with cities,
// units and improvements, and the city screen work grid. Zoom 0.6 / 1 / 1.6 at
// 1280×800 and 390×844, DPR 2. Zoom-0.6 shots also get a greyscale copy (shape check).
//
//   npm run build && npx vite preview --port 4217 &
//   node e2e/tools/terrain-shots.mjs [baseURL] [outDir]
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import fs from 'fs';

const base = process.argv[2] || 'http://127.0.0.1:4217';
const out = process.argv[3] || 'docs/terrain/after';
fs.mkdirSync(out, { recursive: true });

const VIEWPORTS = [
  { name: '1280x800', width: 1280, height: 800, mobile: false },
  { name: '390x844', width: 390, height: 844, mobile: true },
];

const LAND = ['grassland', 'plains', 'forest', 'hills', 'mountains', 'desert', 'swamp', 'tundra', 'glacier', 'jungle'];

/** Rewrite a block of the map into a terrain gallery; returns its centre. */
function stageGallery(land) {
  const g = window.__epochGame;
  const p = g.config.playerCivId;
  for (const row of g.map.tiles) for (const t of row) {
    t.explored[p] = true;
    t.visible[p] = true;
  }
  const ox = Math.floor(g.map.width / 2) - 8;
  const oy = Math.floor(g.map.height / 2) - 5;
  const at = (x, y) => g.map.tiles[y]?.[x];
  // Ocean frame around the gallery (coast on every side).
  for (let y = oy - 3; y < oy + 10; y++) for (let x = ox - 3; x < ox + 19; x++) {
    const t = at(x, y);
    if (!t) continue;
    Object.assign(t, { terrain: 'ocean', river: false, riverMask: 0, road: false, rail: false, improvement: null, special: null, pollution: false, hut: false });
  }
  land.forEach((terrain, i) => {
    const bx = ox + (i % 5) * 3;
    const by = oy + Math.floor(i / 5) * 3;
    for (let y = by; y < by + 3; y++) for (let x = bx; x < bx + 3; x++) at(x, y).terrain = terrain;
  });
  // Row 3: a strip of mixed pairs (transitions), plains/grassland shoreline.
  const strip = ['grassland', 'plains', 'grassland', 'desert', 'plains', 'forest', 'grassland', 'hills', 'plains', 'tundra', 'glacier', 'tundra', 'swamp', 'jungle', 'grassland'];
  strip.forEach((terrain, i) => { at(ox + i, oy + 6).terrain = terrain; });
  // A river along row 1 from the grassland block to the sea on the right.
  const ry = oy + 1;
  for (let x = ox + 1; x <= ox + 14; x++) at(x, ry).river = true;
  // A second river bending south into row 3 then to the southern sea.
  at(ox + 1, ry + 1).river = true; at(ox + 1, ry + 2).river = true; at(ox + 1, ry + 3).river = true; at(ox + 1, ry + 4).river = true; at(ox + 1, ry + 5).river = true;
  const dirs = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]];
  for (let y = oy - 1; y < oy + 9; y++) for (let x = ox - 1; x < ox + 17; x++) {
    const t = at(x, y);
    if (!t) continue;
    if (t.terrain === 'ocean') { t.river = false; t.riverMask = 0; continue; }
    if (!t.river) { t.riverMask = 0; continue; }
    let m = 0;
    for (const [dx, dy, bit] of dirs) {
      const n = at(x + dx, y + dy);
      if (n && (n.river || n.terrain === 'ocean')) m |= bit;
    }
    t.riverMask = m;
  }
  g.units = g.units.filter((u) => u.x < ox - 4 || u.x > ox + 20 || u.y < oy - 4 || u.y > oy + 11);
  g.cities = g.cities.filter((c) => c.x < ox - 4 || c.x > ox + 20 || c.y < oy - 4 || c.y > oy + 11);
  return { x: ox + 7, y: oy + 3 };
}

async function newGame(page, size) {
  await page.evaluate((size) => {
    const app = window.__epochApp;
    app.startGame({ mapSize: size, difficulty: 'prince', playerCivId: 0, seed: 7, opponents: 5, barbarians: 'restless' });
  }, size);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const app = window.__epochApp;
    const g = window.__epochGame;
    app.closeOverlayToMap?.();
    app.hideOverlay?.();
    g.selectedUnitId = null;
  });
}

async function show(page, cam, zoom) {
  await page.evaluate(({ cam, zoom }) => {
    const g = window.__epochGame;
    const app = window.__epochApp;
    g.cameraX = cam.x;
    g.cameraY = cam.y;
    g.zoom = zoom;
    g.selectedUnitId = null;
    app.renderer?.clearTerrainCache?.();
    app.closeOverlayToMap?.();
    app.updateHUD?.();
  }, { cam, zoom });
  await page.waitForTimeout(450);
}

function greyscale(file) {
  const png = PNG.sync.read(fs.readFileSync(file));
  const d = png.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    d[i] = d[i + 1] = d[i + 2] = l;
  }
  fs.writeFileSync(file.replace(/\.png$/, '-grey.png'), PNG.sync.write(png));
}

/** Late-game dressing around the player's capital: cities, units, improvements. */
function stageLate() {
  const g = window.__epochGame;
  const p = g.config.playerCivId;
  for (const row of g.map.tiles) for (const t of row) {
    t.explored[p] = true;
    t.visible[p] = (t.x * 7 + t.y * 3) % 11 !== 0;
  }
  for (const civ of g.civs) {
    if (g.cities.some((c) => c.civId === civ.id)) continue;
    const s = g.units.find((u) => u.civId === civ.id && u.typeId === 'settler');
    if (s) g.foundCity(s);
  }
  const cap = g.cities.find((c) => c.civId === p) ?? g.cities[0];
  const rivals = [...new Set(g.civs.map((c) => c.id))].filter((id) => id !== p);
  let i = 0;
  for (const [dx, dy] of [[4, -3], [-4, 3], [4, 4], [-4, -4], [0, 6], [0, -6], [7, 0], [-7, 0]]) {
    const x = cap.x + dx, y = cap.y + dy;
    const t = g.map.tiles[y]?.[x];
    if (!t || t.terrain === 'ocean' || g.cityAt(x, y)) continue;
    const civ = i % 3 === 2 ? rivals[i % rivals.length] ?? p : p;
    const s = g.spawnUnit(civ, 'settler', x, y);
    if (s && g.foundCity(s)) i++;
  }
  g.cities.forEach((c, k) => { c.size = [11, 6, 8, 3, 12, 5, 9][k % 7]; });
  for (let dy = -8; dy <= 8; dy++) for (let dx = -9; dx <= 9; dx++) {
    const t = g.map.tiles[cap.y + dy]?.[cap.x + dx];
    if (!t || t.terrain === 'ocean' || g.cityAt(t.x, t.y)) continue;
    const r = (dx * 5 + dy * 11 + 200) % 9;
    if (r === 0 && ['grassland', 'plains', 'desert'].includes(t.terrain)) t.improvement = 'irrigation';
    if (r === 1 && ['hills', 'mountains'].includes(t.terrain)) t.improvement = 'mine';
    if (r === 2 && ['grassland', 'plains'].includes(t.terrain)) t.improvement = 'farmland';
    if (dy === 0 || dx === 0 || r === 4) t.road = true;
    if (dy === 0 && Math.abs(dx) < 5) t.rail = true;
  }
  const kinds = ['musketman', 'cannon', 'knight', 'rifleman', 'settler', 'engineers', 'cavalry', 'artillery'];
  let n = 0;
  for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 3) {
    const t = g.map.tiles[cap.y + dy]?.[cap.x + dx];
    if (!t || t.terrain === 'ocean' || g.cityAt(t.x, t.y)) continue;
    g.spawnUnit(n % 4 === 3 ? rivals[0] ?? p : p, kinds[n % kinds.length], t.x, t.y);
    n++;
  }
  return { x: cap.x, y: cap.y + 1, cityId: cap.id };
}

const browser = await chromium.launch();
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, isMobile: vp.mobile, hasTouch: vp.mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[${vp.name}] pageerror`, e.message));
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

  // Gallery
  await newGame(page, 'medium');
  const gal = await page.evaluate(stageGallery, LAND);
  for (const zoom of [0.6, 1, 1.6]) {
    await show(page, gal, zoom);
    const f = `${out}/gallery-z${zoom}-${vp.name}.png`;
    await page.screenshot({ path: f });
    if (zoom === 0.6) greyscale(f);
  }
  // Options → Show grid (off by default)
  await page.evaluate(() => { window.__epochApp.renderer.showGrid = true; });
  await show(page, gal, 1);
  await page.screenshot({ path: `${out}/gallery-grid-z1-${vp.name}.png` });
  await page.evaluate(() => { window.__epochApp.renderer.showGrid = false; });
  // Natural revealed map
  await newGame(page, 'medium');
  const mid = await page.evaluate(() => {
    const g = window.__epochGame;
    const p = g.config.playerCivId;
    for (const row of g.map.tiles) for (const t of row) { t.explored[p] = true; t.visible[p] = true; }
    const cap = g.cities.find((c) => c.civId === p) ?? g.units.find((u) => u.civId === p);
    return { x: cap?.x ?? g.map.width / 2, y: cap?.y ?? g.map.height / 2 };
  });
  for (const zoom of [0.6, 1, 1.6]) {
    await show(page, mid, zoom);
    const f = `${out}/map-z${zoom}-${vp.name}.png`;
    await page.screenshot({ path: f });
    if (zoom === 0.6) greyscale(f);
  }
  // Partly explored: feathered unexplored edge + fog
  await newGame(page, 'medium');
  const fogCam = await page.evaluate(() => {
    const g = window.__epochGame;
    const p = g.config.playerCivId;
    const u = g.units.find((x) => x.civId === p);
    for (const row of g.map.tiles) for (const t of row) {
      const d = Math.hypot(t.x - u.x, (t.y - u.y) * 1.2);
      t.explored[p] = d < 9 + ((t.x * 13 + t.y * 7) % 3);
      t.visible[p] = d < 5;
    }
    return { x: u.x, y: u.y };
  });
  await show(page, fogCam, 1);
  await page.screenshot({ path: `${out}/fog-z1-${vp.name}.png` });
  // Late game
  await page.goto(`${base}/?scenario=tiny`);
  await page.getByTestId('play-screen').waitFor();
  await page.waitForTimeout(300);
  await newGame(page, 'medium');
  const late = await page.evaluate(stageLate);
  await show(page, late, 1);
  await page.screenshot({ path: `${out}/late-z1-${vp.name}.png` });
  await show(page, late, 0.6);
  await page.screenshot({ path: `${out}/late-z0.6-${vp.name}.png` });
  await page.evaluate((id) => window.__epochApp.openCityById(id), late.cityId);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/city-${vp.name}.png` });
  await ctx.close();
}
await browser.close();
console.log('terrain screenshots →', out);
