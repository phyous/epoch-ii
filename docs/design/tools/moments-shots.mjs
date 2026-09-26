// Screenshot every moment and presentation screen (wave "moments") at three viewports.
//   npx vite build && npx vite preview --port 4233 &
//   node docs/design/tools/moments-shots.mjs [http://127.0.0.1:4233]
// PNGs go to /tmp/moments-shots; docs/design/tools/jpeg.py turns them into small JPEGs
// in docs/design/wave-moments/ (q60, max 1280 wide).
import { chromium } from 'playwright';
import fs from 'fs';

const base = process.argv[2] || 'http://127.0.0.1:4233';
const out = '/tmp/moments-shots';
fs.mkdirSync(out, { recursive: true });
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const VPS = [
  { name: 'desktop', width: 1440, height: 900, dpr: 1, touch: false },
  { name: 'phone', width: 390, height: 844, dpr: 2, touch: true },
  { name: 'phoneland', width: 844, height: 390, dpr: 2, touch: true },
].filter((v) => !process.env.VP || process.env.VP.split(',').includes(v.name));

const browser = await chromium.launch();

async function boot(vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr, hasTouch: vp.touch, isMobile: vp.touch });
  await ctx.addInitScript(() => {
    window.__epochMoments = 'full';
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${vp.name}] pageerror`, e.message));
  await page.goto(base + '/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30000 });
  await page.evaluate(() => {
    const w = window;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 11 });
    w.__epochApp.moments.reset();
    const g = w.__epochGame;
    for (let i = 0; i < 60 && !g.victory; i++) {
      const pc = g.config.playerCivId;
      g.config.playerCivId = -1;
      g.runAiCiv(pc);
      g.config.playerCivId = pc;
      g.endTurn();
    }
    const a = w.__epochApp;
    a.productionPickerGate = false;
    a.sciencePickerGate = false;
    a.hideOverlay();
    a.screen = 'playing';
    g.screen = 'playing';
    const cap = g.cities.find((c) => c.civId === g.config.playerCivId);
    if (cap) { g.cameraX = cap.x; g.cameraY = cap.y; }
    a.hideTurnReport?.();
    g.pendingPrompts = [];
    g.pendingDiplomacy = [];
    a.updateHUD();
  });
  await page.waitForTimeout(600);
  return { ctx, page };
}

async function shot(page, vp, name) {
  await page.screenshot({ path: `${out}/${name}-${vp.name}.png` });
  console.log('  shot', name, vp.name);
}

const MOMENTS = [
  ['intro', 5200],
  ['tech', 1800],
  ['tech3', 1800],
  ['wonder', 2900],
  ['rival-wonder', 700],
  ['rival-start', 700],
  ['era', 1800],
  ['palace', 1200],
  ['historians', 1400],
];

for (const vp of VPS) {
  const { ctx, page } = await boot(vp);
  for (const [kind, wait] of MOMENTS) {
    if (only.length && !only.includes(kind)) continue;
    await page.evaluate((k) => { void window.__epochApp.moments.demo(k); }, kind);
    await page.waitForTimeout(wait);
    if (process.env.DEBUG) console.log(kind, await page.evaluate(() => [!!document.querySelector('[data-testid=moment-layer]'), window.__epochMomentsLog?.join(',')]));
    await shot(page, vp, `moment-${kind}`);
    await page.evaluate(() => window.__epochApp.moments.reset());
    await page.waitForTimeout(150);
  }
  for (const [kind, wait] of [['found', 1900], ['grow', 350], ['fireworks', 1000], ['ribbon', 450], ['advice', 500]]) {
    if (only.length && !only.includes(kind)) continue;
    await page.evaluate((k) => window.__epochApp.moments.demo(k), kind);
    await page.waitForTimeout(wait);
    await shot(page, vp, `beat-${kind}`);
    await page.evaluate(() => { window.__epochApp.moments.reset(); document.querySelectorAll('[data-testid="advisor-popup"]').forEach((e) => e.remove()); });
  }
  for (const kind of ['throne', 'council', 'ledger', 'historians-screen']) {
    if (only.length && !only.includes(kind)) continue;
    await page.evaluate((k) => window.__epochApp.moments.demo(k), kind);
    await page.waitForTimeout(900);
    await shot(page, vp, `screen-${kind}`);
    if (kind === 'throne') {
      // give points and preview an area
      await page.evaluate(() => { const g = window.__epochGame; g.presentation.palace.points = 2; window.__epochApp.moments.demo('throne'); });
      await page.waitForTimeout(300);
      await page.getByTestId('palace-area-throne').click();
      await page.waitForTimeout(300);
      await shot(page, vp, 'screen-throne-preview');
    }
    await page.evaluate(() => window.__epochApp.hideOverlay());
  }
  if (!only.length || only.includes('options')) {
    await page.evaluate(() => window.__epochApp.showGameOptions());
    await page.waitForTimeout(300);
    await page.getByTestId('opt-moments-full').scrollIntoViewIfNeeded();
    await shot(page, vp, 'screen-options');
    await page.evaluate(() => window.__epochApp.hideOverlay());
  }
  await ctx.close();
}
await browser.close();
