// Design wave 2 · screens: fast captures of the research board, save/load, empty states,
// loading, palace and moments at the four design viewports, served without a port.
// Usage: node docs/design/tools/capture-screens2.mjs <outDir> <distDir>
//   ONLY=tech,saves VP=phone,desktop narrow the run. Needs /tmp/epoch-d1-stage-mid.json (stage.mjs).
import { chromium } from 'playwright';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { routeDist, BASE } from './route-dist.mjs';

const out = process.argv[2] || '/tmp/d2-screens-shots';
const dist = process.argv[3] || '/tmp/d2-screens-dist';
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (n) => !only.length || only.includes(n);
fs.mkdirSync(out, { recursive: true });
const VPS = [
  { name: 'phone', width: 390, height: 844, dpr: 3, touch: true, px: 780 },
  { name: 'phoneland', width: 844, height: 390, dpr: 3, touch: true, px: 1100 },
  { name: 'tablet', width: 768, height: 1024, dpr: 2, touch: true, px: 1024 },
  { name: 'desktop', width: 1440, height: 900, dpr: 2, touch: false, px: 1100 },
].filter((v) => !process.env.VP || process.env.VP.split(',').includes(v.name));
const stage = JSON.parse(fs.readFileSync('/tmp/epoch-d1-stage-mid.json', 'utf8'));
const browser = await chromium.launch();

async function shot(page, vp, name) {
  await page.waitForTimeout(500);
  const p = `${out}/${name}-${vp.name}.jpg`;
  await page.screenshot({ path: p, type: 'jpeg', quality: 60 });
  try { execFileSync('sips', ['--resampleWidth', String(vp.px), '-s', 'formatOptions', '60', p], { stdio: 'ignore' }); } catch {}
  console.log('  shot', name, vp.name);
}
const ev = (page, f, a) => page.evaluate(f, a);
const toMap = (page) => ev(page, () => { try { window.__epochApp.moments?.reset(); } catch {} try { window.__epochApp.closeOverlayToMap(); } catch {} });

async function ctxFor(vp, { storage = stage, init } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr, hasTouch: vp.touch, isMobile: vp.touch && vp.width < 1000 });
  await ctx.addInitScript((s) => {
    window.__epochMoments = 'full';
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear();
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      sessionStorage.setItem('seeded', '1');
    }
  }, storage);
  if (init) await ctx.addInitScript(init);
  await routeDist(ctx, dist);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${vp.name}] pageerror`, e.message));
  return { ctx, page };
}
async function continueGame(page) {
  await page.goto(BASE + '/');
  await page.getByTestId('title-screen').waitFor();
  await page.getByTestId('btn-continue').click();
  await page.getByTestId('play-screen').waitFor();
  await page.waitForTimeout(500);
  await ev(page, () => {
    const g = window.__epochGame; const a = window.__epochApp;
    g.pendingPrompts = [];
    try { a.closeOverlayToMap(); } catch {}
    document.querySelector('[data-testid="btn-coach-dismiss"]')?.click();
    const cs = g.cities.filter((c) => c.civId === g.config.playerCivId).sort((x, y) => y.size - x.size);
    if (cs[0]) { g.cameraX = cs[0].x; g.cameraY = cs[0].y; }
    a.updateHUD(); a.requestRender && a.requestRender();
  });
}

// name -> async (page, vp) that leaves the screen ready to shoot (in the mid-game)
const SCENES = {
  tech: (p) => ev(p, () => window.__epochApp.showTech()),
  'tech-locked': (p) => ev(p, () => { const a = window.__epochApp; const g = window.__epochGame; const t = document.querySelector('.tech-node.tech-locked'); a.showTech(); const n = document.querySelector('.tech-node.tech-locked'); a.techSelectedId = n?.dataset.tech; a.techSheetOpen = true; a.showTech(); }),
  saves: (p) => ev(p, () => { const g = window.__epochGame; g.saveToSlot('epoch-ii-slot-2'); g.saveToSlot('epoch-ii-auto-0'); window.__epochApp.showSaves(); }),
  'adv-overview': (p) => ev(p, () => window.__epochApp.showAdvisors('overview')),
  'adv-trade': (p) => ev(p, () => window.__epochApp.showAdvisors('trade')),
  'adv-military': (p) => ev(p, () => window.__epochApp.showAdvisors('military')),
  'adv-log-empty': (p) => ev(p, () => { const g = window.__epochGame; g.logEntries = []; window.__epochApp.showAdvisors('log'); }),
  'adv-casualties': (p) => ev(p, () => { window.__epochApp.combatHistory = []; window.__epochApp.showAdvisors('casualties'); }),
  pedia: (p) => ev(p, () => window.__epochApp.showPedia()),
  'pedia-empty': (p) => ev(p, () => { const a = window.__epochApp; a.pediaQuery = 'zzzz'; a.showPedia(); a.pediaQuery = ''; }),
  space: (p) => ev(p, () => window.__epochApp.showSpaceship()),
  palace: async (p) => { await ev(p, () => { const g = window.__epochGame; g.presentation = { palace: { tiers: { throne: 2, floor: 1, pillars: 3, walls: 1, windows: 0, hangings: 2 }, points: 0 } }; window.__epochApp.moments.demo('throne'); }); await p.waitForTimeout(700); },
  'palace-points': async (p) => { await ev(p, () => { const g = window.__epochGame; g.presentation.palace.points = 2; window.__epochApp.moments.demo('throne'); }); await p.waitForTimeout(500); },
  'moment-tech': async (p) => { await ev(p, () => void window.__epochApp.moments.demo('tech')); await p.waitForTimeout(2200); },
  'moment-wonder': async (p) => { await ev(p, () => void window.__epochApp.moments.demo('wonder')); await p.waitForTimeout(3200); },
  'moment-palace': async (p) => { await ev(p, () => void window.__epochApp.moments.demo('palace')); await p.waitForTimeout(1600); },
  'moment-historians': async (p) => { await ev(p, () => void window.__epochApp.moments.demo('historians')); await p.waitForTimeout(1800); },
  'adv-trade-empty': async (p) => { await ev(p, () => { window.__epochApp.showAdvisors('trade'); const el = document.querySelector('[data-testid="trade-routes-empty"]'); el?.scrollIntoView({ block: 'center' }); }); },
  'report-quiet': async (p) => { await ev(p, () => { const a = window.__epochApp; a.foresightWarnings = () => []; a.lastTurnDiff = null; a.showTurnReport([], window.__epochGame.turn); }); await p.waitForTimeout(300); },
  'saves-title': async (p) => { await ev(p, () => { window.__epochApp.game = null; window.__epochApp.showTitle(); }); await p.waitForTimeout(300); await ev(p, () => window.__epochApp.showSaves(true)); },
};

for (const vp of VPS) {
  console.log('==', vp.name);
  const names = Object.keys(SCENES).filter(want);
  if (names.length) {
    const { ctx, page } = await ctxFor(vp);
    await continueGame(page);
    for (const n of names) {
      try {
        await SCENES[n](page, vp);
        await shot(page, vp, n);
      } catch (e) { console.log('  !', n, e.message.split('\n')[0]); }
      await toMap(page);
    }
    await ctx.close();
  }
  if (want('loading')) {
    // Freeze the loader: hold every sprite request so the splash, tip and bar stay up.
    const { ctx, page } = await ctxFor(vp);
    let release;
    const held = new Promise((r) => (release = r));
    await ctx.route('**/assets/**/*.png', async (route) => { if (/title_(splash|banner)/.test(route.request().url())) return route.fallback(); await held; await route.fallback().catch(() => {}); });
    await page.goto(BASE + '/', { waitUntil: 'commit' }).catch(() => {});
    await page.getByTestId('loading').waitFor();
    await page.waitForTimeout(1500);
    await shot(page, vp, 'loading');
    release();
    await ctx.close();
  }
  if (want('hof-empty')) {
    const { ctx, page } = await ctxFor(vp, { storage: {} });
    await page.goto(BASE + '/');
    await page.getByTestId('title-screen').waitFor();
    await page.getByTestId('btn-hof').click();
    await shot(page, vp, 'hof-empty');
    await ctx.close();
  }
}
console.log('done');
await browser.close();
