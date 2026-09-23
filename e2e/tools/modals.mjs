// Capture every modal / overlay at a given viewport for visual review.
// Usage: node e2e/tools/modals.mjs <width> <height> [outDir] [baseURL]
import { chromium } from 'playwright';

const W = Number(process.argv[2] || 390);
const H = Number(process.argv[3] || 844);
const out = process.argv[4] || '/tmp/epoch-modals';
const base = process.argv[5] || 'http://127.0.0.1:4202';
const tag = `${W}x${H}`;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: W < 1000, hasTouch: W < 1000 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('pageerror', e.message));
await page.addInitScript(() => {
  localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
});
const shot = async (name) => {
  await page.waitForTimeout(250);
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (ov > 0) console.warn(`[${tag}] ${name}: horizontal overflow ${ov}px`);
  await page.screenshot({ path: `${out}/${tag}-${name}.png` });
};
const reset = () =>
  page.evaluate(() => {
    const app = window.__epochApp;
    app.hideOverlay();
    app.screen = 'playing';
    window.__epochGame.screen = 'playing';
    app.updateHUD();
  });

// Title + new game
await page.goto(base + '/');
await page.getByTestId('title-screen').waitFor();
await shot('title');
await page.getByTestId('btn-new').click();
await page.getByTestId('newgame-screen').waitFor();
await shot('newgame');

await page.goto(base + '/?scenario=tiny');
await page.getByTestId('play-screen').waitFor();
await shot('coach');
const call = (fn) => page.evaluate(fn);
await call(() => window.__epochApp.showDiplo());
await shot('diplo');
await reset();
await call(() => window.__epochApp.showGov());
await shot('gov');
await reset();
await call(() => window.__epochApp.showAdvisors());
await shot('advisors');
await reset();
await call(() => window.__epochApp.showPedia());
await shot('pedia');
await reset();
await call(() => window.__epochApp.showGameOptions());
await shot('options');
await reset();
await call(() => {
  const g = window.__epochGame;
  const c = g.cities.find((x) => x.civId === g.config.playerCivId);
  c.production = null;
  g.notePlayerProductionIdle?.(c, 'warrior', 'Warrior');
  window.__epochApp.maybeShowProductionPicker();
});
await shot('production-picker');
await reset();
await call(() => {
  const g = window.__epochGame;
  g.playerCiv.researching = null;
  window.__epochApp.showSciencePicker('alphabet');
});
await shot('science-picker');
await call(() => {
  const app = window.__epochApp;
  app.sciencePickerGate = false;
  window.__epochGame.playerCiv.researching = 'mysticism';
});
await reset();
await call(() => window.__epochApp.openDrawer());
await shot('drawer');
await call(() => window.__epochApp.closeDrawer());
await call(() => window.__epochApp.setMinimapOpen(true));
await shot('minimap');
await call(() => window.__epochApp.setMinimapOpen(false));
await call(() => {
  const g = window.__epochGame;
  const c = g.cities.find((x) => x.civId === g.config.playerCivId);
  const r = window.__epochApp.renderer;
  const s = r.tileToScreen(c.x, c.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
  const rect = r.canvas.getBoundingClientRect();
  window.__epochApp.showTileInfo(c.x, c.y, rect.left + s.x, rect.top + s.y);
});
await shot('tile-info');
await call(() => window.__epochApp.hideTileInfo());
await call(() => {
  const g = window.__epochGame;
  const c = g.cities.find((x) => x.civId === g.config.playerCivId);
  window.__epochApp.showTurnReport(
    [
      { turn: 1, text: `${c.name} grew to size ${c.size + 1}.`, kind: 'city' },
      { turn: 1, text: 'Discovered Bronze Working!', kind: 'tech' },
      { turn: 1, text: `${c.name} completed Barracks.`, kind: 'city' },
      { turn: 1, text: 'Contact made with the Babylonians.', kind: 'diplomacy' },
    ],
    g.turn - 1
  );
});
await shot('turn-report');
await call(() => window.__epochApp.hideTurnReport());
await call(() => {
  window.__epochApp.forceScienceVictory();
  window.__epochApp.updateHUD();
});
await shot('victory');
await browser.close();
console.log('done', tag);
