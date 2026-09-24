// Art review screenshots: map with many unit types from several civs (plus specials, terrain
// improvements, huts and every city tier), the city screen, the production picker and the pedia.
// Usage (port 4215 by convention for the art branch):
//   npx vite build && npx vite preview --port 4215 &
//   node e2e/tools/art-shots.mjs [baseURL] [outDir]
import { chromium } from 'playwright';
import fs from 'fs';

const base = process.argv[2] || 'http://127.0.0.1:4215';
const out = process.argv[3] || 'docs/screenshots/art';
fs.mkdirSync(out, { recursive: true });

const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844, mobile: true },
  { name: '1280x800', width: 1280, height: 800, mobile: false },
];

/** Stage a mid-game map around the player's capital (runs in the page). */
function stageMap(opts) {
  const w = window;
  const g = w.__epochGame;
  const app = w.__epochApp;
  const p = g.config.playerCivId;
  const cap = g.cities.find((c) => c.civId === p);
  const civIds = [...new Set(g.civs.map((c) => c.id))].filter((id) => id !== p).slice(0, 3);
  const owners = [p, ...civIds];
  // Reveal everything so rival units draw.
  for (const row of g.map.tiles) for (const t of row) {
    t.explored[p] = true;
    t.visible[p] = true;
  }
  const W = g.map.width, H = g.map.height;
  const at = (x, y) => g.map.tiles[((y % H) + H) % H]?.[((x % W) + W) % W];
  // Clear stray units near the capital and lay out a unit gallery on a block of tiles.
  g.units = g.units.filter((u) => Math.abs(u.x - cap.x) > 10 || Math.abs(u.y - cap.y) > 12);
  const land = opts.land;
  const sea = opts.sea;
  const air = opts.air;
  let n = 0;
  const cells = [];
  // checkerboard so neighbouring sprites don't overlap
  for (let dy = -9; dy <= 9; dy++) for (let dx = -6; dx <= 6; dx++) if (((dx + dy) & 1) === 0 && !(dx === 0 && dy === 0)) cells.push([dx, dy]);
  cells.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - (Math.abs(b[0]) + Math.abs(b[1])));
  const put = (typeId, water) => {
    for (const [dx, dy] of cells) {
      const x = cap.x + dx, y = cap.y + dy;
      const t = at(x, y);
      if (!t || (t.terrain === 'ocean') !== water) continue;
      if (g.cityAt?.(x, y)) continue;
      if (g.units.some((u) => u.x === x && u.y === y)) continue;
      const u = g.spawnUnit(owners[n++ % owners.length], typeId, x, y);
      if (u && typeId !== 'settler' && n % 5 === 0) u.veteran = 1;
      if (u) u.hp = Math.max(1, Math.round(u.maxHp * [1, 0.8, 0.45, 0.2][n % 4]));
      return;
    }
  };
  for (const id of land) put(id, false);
  for (const id of air) put(id, false);
  for (const id of sea) put(id, true);
  // Terrain dressing: specials, improvements, huts, pollution.
  const specialsByTerrain = {};
  for (const s of opts.specials) for (const t of s.terrains) (specialsByTerrain[t] ??= []).push(s.id);
  let k = 0;
  for (let dy = -7; dy <= 7; dy++) for (let dx = -5; dx <= 5; dx++) {
    const t = at(cap.x + dx, cap.y + dy);
    if (!t) continue;
    const list = specialsByTerrain[t.terrain];
    if (list && (dx * 7 + dy * 3 + 99) % 4 === 0) t.special = list[k++ % list.length];
    if (t.terrain !== 'ocean' && !(dx === 0 && dy === 0)) {
      const r = (dx * 5 + dy * 11 + 200) % 13;
      if (r === 0) t.improvement = 'irrigation';
      else if (r === 1) t.improvement = 'mine';
      else if (r === 2) t.improvement = 'farmland';
      else if (r === 3) t.improvement = 'fortress';
      if (r === 4 || r === 5 || dy === 0) t.road = true;
      if (r === 6) { t.road = true; t.rail = true; }
      if (r === 7) t.pollution = true;
      if (r === 8 && !g.units.some((u) => u.x === t.x && u.y === t.y)) t.hut = true;
    }
  }
  // Cities: capital big + walls, rivals at different tiers.
  cap.size = 11;
  if (!cap.buildings.includes('walls')) cap.buildings.push('walls');
  const sizes = [2, 5, 8, 12, 4, 9];
  g.cities.filter((c) => c !== cap).forEach((c, i) => {
    c.size = sizes[i % sizes.length];
    if (i % 2 === 1 && !c.buildings.includes('walls')) c.buildings.push('walls');
  });
  g.cameraX = cap.x;
  g.cameraY = cap.y + 1;
  g.zoom = opts.zoom;
  g.selectedUnitId = null;
  app.renderer?.clearTerrainCache?.();
  app.closeOverlayToMap?.();
  app.updateHUD();
}

/** A few extra cities near the capital so every tier/walls variant shows. */
function addCities() {
  const g = window.__epochGame;
  const p = g.config.playerCivId;
  const cap = g.cities.find((c) => c.civId === p);
  const rivals = [...new Set(g.civs.map((c) => c.id))].filter((id) => id !== p);
  const spots = [[5, -4], [-5, 4], [5, 5], [-5, -5], [0, 9], [0, -9]];
  let i = 0;
  for (const [dx, dy] of spots) {
    const x = cap.x + dx, y = cap.y + dy;
    const t = g.map.tiles[y]?.[x];
    if (!t || t.terrain === 'ocean' || g.cityAt(x, y)) continue;
    const civ = i % 2 === 0 ? p : rivals[i % rivals.length] ?? p;
    const s = g.spawnUnit(civ, 'settler', x, y);
    if (s && g.foundCity(s)) i++;
  }
}

const LAND = [
  'warrior', 'archer', 'spearman', 'pikeman', 'horseman', 'chariot', 'elephant', 'swordsman', 'legion', 'catapult',
  'knight', 'crusader', 'musketman', 'dragoons', 'cannon', 'rifleman', 'cavalry', 'alpine', 'partisan',
  'artillery', 'tank', 'armor', 'mech_inf', 'paratroopers', 'howitzer', 'marines',
  'settler', 'engineers', 'explorer', 'envoy', 'agent', 'caravan', 'freight',
];
const AIR = ['fighter', 'bomber', 'helicopter', 'cruise_missile', 'stealth_fighter', 'stealth_bomber'];
const SEA = ['trireme', 'caravel', 'galleon', 'frigate', 'ironclad', 'destroyer', 'transport_ship', 'cruiser', 'submarine', 'battleship', 'shield_cruiser', 'carrier'];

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
      localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    } catch {}
  });
  await page.goto(`${base}/?scenario=tiny`);
  await page.getByTestId('play-screen').waitFor();
  await page.waitForTimeout(500);
  await page.evaluate(addCities);
  const SPECIALS = [
    { id: 'cattle', terrains: ['grassland'] }, { id: 'flax', terrains: ['grassland'] }, { id: 'wheat', terrains: ['plains'] }, { id: 'bison', terrains: ['plains'] },
    { id: 'pheasant', terrains: ['forest'] }, { id: 'silk', terrains: ['forest'] }, { id: 'coal', terrains: ['hills'] }, { id: 'wine', terrains: ['hills'] },
    { id: 'gold', terrains: ['mountains'] }, { id: 'iron', terrains: ['mountains'] }, { id: 'oasis', terrains: ['desert'] }, { id: 'oil', terrains: ['desert', 'glacier'] },
    { id: 'peat', terrains: ['swamp'] }, { id: 'spice', terrains: ['swamp'] }, { id: 'game', terrains: ['tundra'] }, { id: 'furs', terrains: ['tundra'] },
    { id: 'ivory', terrains: ['glacier'] }, { id: 'gems', terrains: ['jungle'] }, { id: 'fruit', terrains: ['jungle'] }, { id: 'fish', terrains: ['ocean'] }, { id: 'whales', terrains: ['ocean'] },
  ];
  const zooms = vp.mobile ? [1, 1.45] : [1, 1.6];
  for (const [i, zoom] of zooms.entries()) {
    await page.evaluate(stageMap, { land: LAND, sea: SEA, air: AIR, specials: SPECIALS, zoom });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/map-${i ? 'zoomed' : 'default'}-${vp.name}.png` });
  }

  // City screen with a spread of improvements + wonders.
  await page.evaluate(() => {
    const g = window.__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c) => c.civId === p);
    for (const b of ['palace', 'barracks', 'granary', 'temple', 'library', 'marketplace', 'walls', 'aqueduct', 'harbor', 'colosseum', 'university', 'bank', 'factory', 'pyramids', 'great_library', 'colossus'])
      if (!city.buildings.includes(b)) city.buildings.push(b);
    window.__epochApp.openCityById(city.id);
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/city-${vp.name}.png` });
  await page.evaluate(() => document.querySelector('[data-testid="bld-item-palace"]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/city-buildings-${vp.name}.png` });

  // Production picker: units / buildings / wonders tabs.
  for (const tab of ['units', 'buildings', 'wonders']) {
    await page.evaluate((t) => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p);
      for (const tech of ['bronze_working', 'masonry', 'pottery', 'ceremonial_burial', 'alphabet', 'writing', 'horseback_riding', 'warrior_code', 'iron_working', 'mathematics', 'the_wheel', 'mysticism', 'philosophy', 'literacy', 'currency', 'trade', 'construction', 'map_making', 'seafaring', 'astronomy', 'monarchy', 'feudalism', 'chivalry'])
        if (!g.playerCiv.techs.includes(tech)) g.playerCiv.techs.push(tech);
      city.buildings = city.buildings.filter((b) => ['palace', 'walls'].includes(b));
      app.closeOverlayToMap();
      app.productionPickerTab = t;
      city.production = null;
      g.playerProductionIdleQueue = [{ cityId: city.id, finishedId: 'idle', finishedName: '' }];
      app.showProductionPicker();
    }, tab);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/production-${tab}-${vp.name}.png` });
  }

  // Pedia: a unit, a building, a wonder, a resource.
  for (const [cat, id] of [['units', 'knight'], ['buildings', 'cathedral'], ['wonders', 'copernicus'], ['resources', 'res_whales']]) {
    await page.evaluate(({ cat, id }) => {
      const app = window.__epochApp;
      app.closeOverlayToMap();
      app.pediaCategory = cat;
      app.pediaQuery = '';
      app.pediaSelectedId = id;
      app.showPedia();
    }, { cat, id });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/pedia-${cat}-${vp.name}.png` });
  }
  await ctx.close();
}
await browser.close();
console.log('art screenshots →', out);
