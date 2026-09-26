// Wave-2 (Layout and life) captures at the four design viewports ("after" only).
// Usage: node docs/design/tools/capture-wave2.mjs <outDir> [base | route:<distDir>]
//   needs /tmp/epoch-d1-stage-mid.json and -late.json (stage.mjs with that prefix).
//   base "route:/abs/dist" serves a build through Playwright routing (no port needed).
//   ONLY=13-city,18-audience VP=phone,desktop narrow the run.
// Writes JPEG q50 downsized with `sips` so no file is wider than 1100 px.
import { chromium } from 'playwright';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { routeDist, BASE } from './route-dist.mjs';
const out = process.argv[2] || 'docs/design/wave2';
const baseArg = process.argv[3] || 'http://127.0.0.1:4234';
const routed = baseArg.startsWith('route:') ? baseArg.slice(6) : '';
const base = routed ? BASE : baseArg;
const onlyVp = process.env.VP || '';
const only = (process.env.ONLY || '').split(',').filter(Boolean);
fs.mkdirSync(out, { recursive: true });
const VPS = [
  { name: 'phone', width: 390, height: 844, dpr: 3, touch: true, px: 780 },
  { name: 'phoneland', width: 844, height: 390, dpr: 3, touch: true, px: 1100 },
  { name: 'tablet', width: 768, height: 1024, dpr: 2, touch: true, px: 1024 },
  { name: 'desktop', width: 1440, height: 900, dpr: 2, touch: false, px: 1100 },
].filter((v) => !onlyVp || onlyVp.split(',').includes(v.name));
const stage = (n) => JSON.parse(fs.readFileSync(`/tmp/epoch-d1-stage-${n}.json`, 'utf8'));
const browser = await chromium.launch();

async function ctxFor(vp, storage) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr,
    hasTouch: vp.touch, isMobile: vp.touch && vp.width < 1000,
  });
  if (storage) await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, storage);
  if (routed) await routeDist(ctx, routed);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${vp.name}] pageerror`, e.message));
  return { ctx, page };
}
let n = 0;
const want = (name) => !only.length || only.includes(name);
async function shot(page, vp, name) {
  if (!want(name)) return;
  await page.waitForTimeout(450);
  const p = `${out}/${name}-${vp.name}.jpg`;
  await page.screenshot({ path: p, type: 'jpeg', quality: 50 });
  try { execFileSync('sips', ['--resampleWidth', String(vp.px), '-s', 'formatOptions', '50', p], { stdio: 'ignore' }); } catch {}
  n++;
}
async function safe(label, fn) { try { await fn(); } catch (e) { console.log('  !', label, e.message.split('\n')[0]); } }
const ev = (page, f, a) => page.evaluate(f, a);
const toMap = (page) => ev(page, () => { try { window.__epochApp.closeOverlayToMap(); } catch {} });
async function continueGame(page) {
  await page.goto(base + '/');
  await page.getByTestId('title-screen').waitFor();
  await page.getByTestId('btn-continue').click();
  await page.getByTestId('play-screen').waitFor();
  await page.waitForTimeout(600);
  await ev(page, () => {
    const g = window.__epochGame; const a = window.__epochApp;
    g.pendingPrompts = [];
    try { a.closeOverlayToMap(); } catch {}
    document.querySelector('[data-testid="btn-coach-dismiss"]')?.click();
    const cs = g.cities.filter((c) => c.civId === g.config.playerCivId).sort((x, y) => y.size - x.size);
    if (cs[0]) { g.cameraX = cs[0].x; g.cameraY = cs[0].y; }
    a.updateHUD(); a.requestRender && a.requestRender();
  });
  await page.waitForTimeout(400);
}

for (const vp of VPS) {
  console.log('==', vp.name);
  {
    const { ctx, page } = await ctxFor(vp, stage('mid'));
    await page.goto(base + '/');
    await page.getByTestId('title-screen').waitFor();
    await page.waitForTimeout(900);
    await shot(page, vp, '01-title');
    await safe('options', async () => { await page.getByTestId('btn-options').click(); await shot(page, vp, '01b-title-options'); await page.keyboard.press('Escape'); });
    await page.goto(base + '/');
    await page.getByTestId('btn-new').click();
    await page.waitForTimeout(400);
    await shot(page, vp, '02-newgame');
    await page.getByTestId('btn-start').click();
    await page.getByTestId('play-screen').waitFor();
    await page.waitForTimeout(1200);
    await shot(page, vp, '03-turn1');
    await ctx.close();
  }
  {
    const { ctx, page } = await ctxFor(vp, stage('mid'));
    await continueGame(page);
    await shot(page, vp, '10-mid-map');
    await safe('unitsel', async () => {
      await ev(page, () => { const g = window.__epochGame; const a = window.__epochApp; const u = g.units.find((u) => u.civId === g.config.playerCivId && !['settlers','workers'].includes(u.typeId)) || g.units.find((u) => u.civId === g.config.playerCivId); if (u) { g.selectedUnitId = u.id; g.cameraX = u.x; g.cameraY = u.y; } a.updateHUD(); a.requestRender && a.requestRender(); });
      await shot(page, vp, '11-unit');
    });
    await safe('drawer', async () => { if (!want('12-menu')) return; await page.getByTestId('btn-menu').click(); await shot(page, vp, '12-menu'); await page.keyboard.press('Escape'); await ev(page, () => { const a = window.__epochApp; a.closeDrawer(); document.querySelector('[data-testid="menu-panel"]')?.setAttribute('hidden', ''); }); await toMap(page); });
    await safe('city', async () => {
      await ev(page, () => { const g = window.__epochGame; const c = g.cities.filter((c) => c.civId === g.config.playerCivId).sort((a, b) => b.size - a.size)[0]; window.__epochApp.openCityById(c.id); });
      await shot(page, vp, '13-city');
      await toMap(page);
      await ev(page, () => { const g = window.__epochGame; const c = g.cities.filter((c) => c.civId === g.config.playerCivId).sort((a, b) => b.size - a.size)[0]; c.production = null; window.__epochApp.showProductionPicker(); });
      await shot(page, vp, '14-production');
      await toMap(page);
    });
    const open = async (label, name, fn) => safe(label, async () => { if (!want(name)) return; await ev(page, fn); await shot(page, vp, name); await toMap(page); });
    await open('tech', '15-tech', () => window.__epochApp.showTech());
    await open('sci', '16-science', () => window.__epochApp.showSciencePicker('bronze_working'));
    await open('diplo', '17-diplomacy', () => window.__epochApp.showDiplo());
    await open('meeting', '18-audience', () => { const g = window.__epochGame; const e = g.civs.find((c) => c.id !== g.config.playerCivId && c.alive && !c.isBarbarian); window.__epochApp.showDiploMeeting(e.id); });
    await open('gov', '19-government', () => window.__epochApp.showGov());
    await open('adv', '20-advisors', () => window.__epochApp.showAdvisors());
    await open('pedia', '21-pedia', () => window.__epochApp.showPedia());
    await open('opts', '22-options', () => window.__epochApp.showGameOptions());
    await open('saves', '23-saves', () => window.__epochApp.showSaves());
    await safe('report', async () => {
      if (!want('24-report')) return;
      await ev(page, () => { const g = window.__epochGame; const pc = g.config.playerCivId; g.config.playerCivId = -1; try { g.runAiCiv(pc); } finally { g.config.playerCivId = pc; } window.__epochApp.doEndTurn(); });
      await shot(page, vp, '24-report');
      await toMap(page);
    });
    await ctx.close();
  }
  {
    const { ctx, page } = await ctxFor(vp, stage('late'));
    await continueGame(page);
    await safe('victory', async () => {
      if (!want('40-victory')) return;
      await ev(page, () => { const a = window.__epochApp; try { a.forceScienceVictory(); } catch {} a.showEndScreen(); });
      await shot(page, vp, '40-victory');
    });
    await ctx.close();
  }
}
console.log('shots', n);
await browser.close();
