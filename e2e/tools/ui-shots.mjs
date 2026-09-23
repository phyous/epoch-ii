// Screenshots of the UI-wiring screens at phone and desktop sizes.
// Usage: node e2e/tools/ui-shots.mjs [baseURL] [outDir] [only]
// Requires a running preview server (default http://127.0.0.1:4207).
import { chromium } from 'playwright';
import fs from 'fs';

const base = process.argv[2] || 'http://127.0.0.1:4207';
const out = process.argv[3] || 'docs/screenshots/ui';
const only = process.argv[4] || '';
fs.mkdirSync(out, { recursive: true });

const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844, mobile: true },
  { name: '1280x800', width: 1280, height: 800, mobile: false },
  { name: '844x390', width: 844, height: 390, mobile: true },
];

/** Tiny duel, enriched: extra cities (borders), veterans, obsolete units, spaceship, logs. */
async function setup(page) {
  await page.goto(`${base}/?scenario=tiny`);
  await page.getByTestId('play-screen').waitFor();
  await page.evaluate(() => {
    const g = window.__epochGame;
    const app = window.__epochApp;
    const p = g.config.playerCivId;
    const e = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian).id;
    for (const [x, y] of [[9, 5], [5, 10]]) {
      const t = g.map.tiles[y][x];
      if (t.terrain === 'ocean') t.terrain = 'grassland';
      if (!g.cityAt(x, y)) g.spawnCity(p, x, y, 4);
    }
    const rival = g.spawnCity(e, 15, 11, 3);
    rival.production = 'pyramids';
    rival.shields = 90;
    g.playerCiv.embassies.push(e);
    const cap = g.cities.find((c) => c.civId === p && c.buildings.includes('palace'));
    cap.size = 7;
    cap.food = 30;
    cap.production = 'musketman';
    cap.queue = ['library', 'marketplace'];
    cap.buildings.push('oracle');
    g.onWonderCompleted && void 0;
    // Units: a veteran warrior (upgradeable) in the capital, a spearman in the field
    const w = g.spawnUnit(p, 'warrior', cap.x, cap.y);
    w.veteran = 2;
    const s = g.spawnUnit(p, 'swordsman', cap.x + 1, cap.y);
    s.homeCityId = cap.id;
    g.map.tiles[cap.y][cap.x + 1].road = true;
    g.playerCiv.gold = 400;
    // Space race in progress
    cap.buildings.push('apollo');
    g.playerCiv.techs.push('plastics', 'superconductor');
    g.playerCiv.space = { structure: 7, component: 2, module: 1, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
    const ec = g.civs[e];
    ec.space = { structure: 12, component: 4, module: 3, launchedTurn: g.turn - 3, arrivalTurn: g.turn + 9, successAtLaunch: 0.9, launchCityId: g.cities.find((c) => c.civId === e).id };
    g.log('Rome grew to size 7.', 'city', cap);
    g.log('Barbarians spotted near (3,13)!', 'combat');
    g.log('Rome built Library.', 'city', cap);
    g.refreshVision();
    g.selectedUnitId = w.id;
    g.cameraX = cap.x + 1;
    g.cameraY = cap.y;
    app.updateHUD();
  });
  await page.waitForTimeout(250);
}

const shots = {
  async map(page, vp) {
    await page.screenshot({ path: `${out}/map-${vp.name}.png` });
  },
  async actions(page, vp) {
    // Swordsman on a road outside the city: pillage + upgrade available
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const u = g.units.find((x) => x.civId === g.config.playerCivId && x.typeId === 'warrior' && x.veteran === 2);
      g.selectedUnitId = u.id;
      app.updateHUD();
    });
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const sc = document.querySelector('[data-testid="action-buttons"]');
      if (sc) sc.scrollLeft = sc.scrollWidth;
    });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/unit-actions-${vp.name}.png` });
    // Engineers: terraform labels + Transform
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const p = g.config.playerCivId;
      const cap = g.cities.find((c) => c.civId === p && c.buildings.includes('palace'));
      const x = cap.x - 1, y = cap.y + 1;
      g.map.tiles[y][x].terrain = 'forest';
      const e = g.spawnUnit(p, 'engineers', x, y);
      g.selectedUnitId = e.id;
      app.improveMenuOpen = true;
      app.updateHUD();
      const sc = document.querySelector('[data-testid="action-buttons"]');
      if (sc) sc.scrollLeft = sc.scrollWidth;
    });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/unit-engineers-${vp.name}.png` });
  },
  async odds(page, vp) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const t = g.units.find((x) => x.civId === g.config.playerCivId && x.typeId === 'tank');
      const foe = g.units.find((x) => x.civId !== g.config.playerCivId);
      g.selectedUnitId = t.id;
      g.cameraX = t.x;
      g.cameraY = t.y;
      app.updateHUD();
      const pv = app.attackPreviewAt(foe.x, foe.y);
      if (pv) app.showAttackPreview(foe.x, foe.y, pv, true);
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/combat-odds-${vp.name}.png` });
    await page.evaluate(() => window.__epochApp.confirmAttack());
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/combat-result-${vp.name}.png` });
  },
  async city(page, vp) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const cap = g.cities.find((c) => c.civId === g.config.playerCivId && c.buildings.includes('palace'));
      app.openCityById(cap.id);
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/city-${vp.name}.png` });
    if (vp.mobile) {
      await page.evaluate(() => {
        const b = document.querySelector('[data-testid="mood-breakdown"]');
        b?.scrollIntoView({ block: 'start' });
      });
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${out}/city-mood-${vp.name}.png` });
      await page.evaluate(() => document.querySelector('[data-testid="city-queue"]')?.scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${out}/city-queue-${vp.name}.png` });
    }
    await page.evaluate(() => {
      window.__epochApp.cityProdTab = 'wonders';
      window.__epochApp.showCity();
      document.querySelector('[data-testid="prod-list"]')?.scrollIntoView({ block: 'start' });
    });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/city-wonders-${vp.name}.png` });
    await page.evaluate(() => window.__epochApp.closeOverlayToMap());
  },
  async space(page, vp) {
    await page.evaluate(() => window.__epochApp.showSpaceship());
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/spaceship-${vp.name}.png` });
    await page.evaluate(() => window.__epochApp.closeOverlayToMap());
  },
  async saves(page, vp) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      g.save();
      g.saveToSlot('epoch-ii-slot-2');
      g.autosave();
      window.__epochApp.showSaves();
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/saves-${vp.name}.png` });
    await page.evaluate(() => window.__epochApp.closeOverlayToMap());
  },
  async advisors(page, vp) {
    for (const tab of ['cities', 'military', 'log']) {
      await page.evaluate((t) => window.__epochApp.showAdvisors(t), tab);
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${out}/advisors-${tab}-${vp.name}.png` });
    }
    await page.evaluate(() => window.__epochApp.closeOverlayToMap());
  },
  async gov(page, vp) {
    await page.evaluate(() => {
      window.__epochApp.showGov();
      window.__epochApp.govPick = 'monarchy';
      window.__epochApp.showGov();
    });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/government-${vp.name}.png` });
    await page.evaluate(() => {
      window.__epochApp.govPick = null;
      window.__epochApp.closeOverlayToMap();
    });
  },
  async tech(page, vp) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      g.playerCiv.researchGoal = 'computers';
      if (!g.playerCiv.techs.includes('computers')) {
        app.techSelectedId = 'the_theory_of_evolution';
      }
      app.techSelectedId = 'robotics';
      app.showTech();
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/tech-tree-${vp.name}.png` });
    await page.evaluate(() => window.__epochApp.closeOverlayToMap());
  },
  async sheets(page, vp) {
    if (!vp.mobile) return;
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const p = g.config.playerCivId;
      g.playerCiv.techs.push('pottery');
      const s = g.spawnUnit(p, 'settler', 8, 11);
      g.refreshVision();
      g.selectedUnitId = s.id;
      g.cameraX = 8; g.cameraY = 11;
      app.actionSheet = 'build';
      app.actionSheetUnit = s.id;
      app.updateHUD();
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/action-build-sheet-${vp.name}.png` });
    await page.evaluate(() => { window.__epochApp.actionSheet = 'more'; window.__epochApp.renderActionBar(); });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/action-more-sheet-${vp.name}.png` });
    await page.evaluate(() => { window.__epochApp.actionSheet = null; window.__epochApp.renderActionBar(); });
  },
  async stack(page, vp) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const p = g.config.playerCivId;
      g.spawnUnit(p, 'rifleman', 7, 11);
      g.spawnUnit(p, 'tank', 7, 11).veteran = 1;
      g.refreshVision();
      g.cameraX = 7; g.cameraY = 11;
      app.updateHUD();
      app.renderer.render(g);
      const r = app.renderer;
      const s = r.tileToScreen(7, 11, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
      const rect = r.canvas.getBoundingClientRect();
      app.showStackPicker(7, 11, rect.left + s.x, rect.top + s.y);
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/stack-picker-${vp.name}.png` });
    await page.evaluate(() => window.__epochApp.hideTileInfo());
  },
  async loss(page, vp) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      g.playerCityLossAlerts = ['Caesarea has fallen to the Egyptians!'];
      window.__epochApp.afterTurn();
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/city-loss-alert-${vp.name}.png` });
    await page.evaluate(() => { window.__epochGame.playerCityLossAlerts = []; window.__epochApp.closeOverlayToMap(); });
  },
  async turnreport(page, vp) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      for (const u of g.units.filter((x) => x.civId === g.config.playerCivId)) {
        u.movesLeft = 0;
      }
      app.doEndTurn();
      app.hideOverlay();
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/turn-report-${vp.name}.png` });
  },
};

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
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.error(`[${vp.name}] console`, m.text());
  });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    } catch {}
  });
  await setup(page);
  for (const [name, fn] of Object.entries(shots)) {
    if (only && !only.split(',').includes(name)) continue;
    try {
      await fn(page, vp);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (overflow > 0) console.warn(`[${vp.name}] ${name}: horizontal overflow ${overflow}px`);
    } catch (err) {
      console.error(`[${vp.name}] ${name} failed:`, err.message);
    }
  }
  await ctx.close();
}
await browser.close();
console.log('shots done');
