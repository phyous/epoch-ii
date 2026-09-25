// Capture the whole Epoch II experience at four viewports. JPEG q75 -> docs/design/current/
// Needs `node docs/design/tools/stage.mjs` first (writes /tmp/epoch-stage-*.json) and a preview on :4220.
import { chromium } from 'playwright';
import fs from 'fs';
const base = process.argv[2] || 'http://127.0.0.1:4220';
const out = 'docs/design/current';
const onlyVp = process.env.VP || '';
fs.mkdirSync(out, { recursive: true });
const VPS = [
  { name: 'phone', width: 390, height: 844, dpr: 3, touch: true },
  { name: 'phoneland', width: 844, height: 390, dpr: 3, touch: true },
  { name: 'tablet', width: 768, height: 1024, dpr: 2, touch: true },
  { name: 'desktop', width: 1440, height: 900, dpr: 2, touch: false },
].filter((v) => !onlyVp || onlyVp.split(',').includes(v.name));
const stage = (n) => JSON.parse(fs.readFileSync(`/tmp/epoch-stage-${n}.json`, 'utf8'));
const browser = await chromium.launch();

async function ctxFor(vp, storage) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr,
    hasTouch: vp.touch, isMobile: vp.touch && vp.width < 1000,
  });
  if (storage) await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, storage);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${vp.name}] pageerror`, e.message));
  return { ctx, page };
}
let n = 0;
async function shot(page, vp, name) {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${out}/${name}-${vp.name}.jpg`, type: 'jpeg', quality: 75 });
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
  // dismiss anything modal left from load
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
  // ---- title / new game / first turns
  {
    const { ctx, page } = await ctxFor(vp, {});
    await page.goto(base + '/');
    await page.getByTestId('title-screen').waitFor();
    await page.waitForTimeout(800);
    await shot(page, vp, '01-title');
    await safe('options', async () => { await page.getByTestId('btn-options').click(); await shot(page, vp, '01b-title-options'); await page.keyboard.press('Escape'); });
    await page.goto(base + '/');
    await page.getByTestId('btn-new').click();
    await page.waitForTimeout(400);
    await shot(page, vp, '02-newgame');
    await safe('newgame-scroll', async () => { await ev(page, () => { const s = document.querySelector('.screen'); s && s.scrollTo(0, 99999); document.scrollingElement.scrollTo(0, 99999); }); await shot(page, vp, '02b-newgame-bottom'); });
    await page.getByTestId('btn-start').click();
    await page.getByTestId('play-screen').waitFor();
    await page.waitForTimeout(1200);
    await shot(page, vp, '03-turn1');
    await safe('found', async () => {
      await ev(page, () => { const a = window.__epochApp; try { a.closeOverlayToMap(); } catch {} });
      await ev(page, () => { const g = window.__epochGame; const u = g.units.find((u) => u.civId === g.config.playerCivId && u.typeId === 'settler'); g.selectedUnitId = u.id; window.__epochApp.updateHUD(); });
      await page.waitForTimeout(200);
      const r = await ev(page, () => { const b = [...document.querySelectorAll('button')].find((b) => /Found City/.test(b.textContent)); if (b) { b.click(); return 'clicked'; } const g = window.__epochGame; const u = g.units.find((u) => u.civId === g.config.playerCivId && u.typeId === 'settlers'); return 'none ' + (u && u.typeId); });
      console.log('  found', r);
      await page.waitForTimeout(600);
      await shot(page, vp, '04-after-found');
    });
    await safe('first city', async () => {
      await ev(page, () => { const g = window.__epochGame; const c = g.cities.find((c) => c.civId === g.config.playerCivId); if (c) window.__epochApp.openCityById(c.id); });
      await shot(page, vp, '05-first-city');
      await toMap(page);
    });
    await safe('endturn1', async () => {
      await ev(page, () => window.__epochApp.doEndTurn());
      await shot(page, vp, '06-turn2-report');
    });
    await ctx.close();
  }
  // ---- mid game
  {
    const { ctx, page } = await ctxFor(vp, stage('mid'));
    await continueGame(page);
    await shot(page, vp, '10-mid-map');
    await safe('unitsel', async () => {
      await ev(page, () => { const g = window.__epochGame; const a = window.__epochApp; const u = g.units.find((u) => u.civId === g.config.playerCivId && !['settlers','workers'].includes(u.typeId)) || g.units.find((u) => u.civId === g.config.playerCivId); if (u) { g.selectedUnitId = u.id; g.cameraX = u.x; g.cameraY = u.y; } a.updateHUD(); a.requestRender && a.requestRender(); });
      await shot(page, vp, '11-mid-unit-actionbar');
    });
    await safe('drawer', async () => { await ev(page, () => window.__epochApp.openDrawer()); await shot(page, vp, '12-menu-drawer'); await toMap(page); await ev(page, () => { document.querySelector('[data-testid="btn-drawer-close"]')?.click(); }); });
    await safe('city', async () => {
      await ev(page, () => { const g = window.__epochGame; const c = g.cities.filter((c) => c.civId === g.config.playerCivId).sort((a, b) => b.size - a.size)[0]; window.__epochApp.openCityById(c.id); });
      await shot(page, vp, '13-city');
      await ev(page, () => { const m = document.querySelector('.modal-body') || document.querySelector('.city-screen'); m && m.scrollTo(0, 700); });
      await shot(page, vp, '13b-city-scrolled');
      await toMap(page);
      await ev(page, () => { const g = window.__epochGame; const c = g.cities.filter((c) => c.civId === g.config.playerCivId).sort((a, b) => b.size - a.size)[0]; c.production = null; window.__epochApp.showProductionPicker(); });
      await shot(page, vp, '14-production-picker');
      await toMap(page);
    });
    await safe('tech', async () => { await ev(page, () => window.__epochApp.showTech()); await shot(page, vp, '15-tech'); await toMap(page); });
    await safe('sci', async () => { await ev(page, () => window.__epochApp.showSciencePicker('bronze_working')); await shot(page, vp, '16-science-picker'); await toMap(page); });
    await safe('diplo', async () => { await ev(page, () => window.__epochApp.showDiplo()); await shot(page, vp, '17-diplomacy'); await toMap(page); });
    await safe('meeting', async () => {
      await ev(page, () => { const g = window.__epochGame; const e = g.civs.find((c) => c.id !== g.config.playerCivId && c.alive && !c.isBarbarian); window.__epochApp.showDiploMeeting(e.id); });
      await shot(page, vp, '18-diplo-audience'); await toMap(page);
    });
    await safe('gov', async () => { await ev(page, () => window.__epochApp.showGov()); await shot(page, vp, '19-government'); await toMap(page); });
    await safe('adv', async () => { await ev(page, () => window.__epochApp.showAdvisors()); await shot(page, vp, '20-advisors'); await toMap(page); });
    await safe('pedia', async () => { await ev(page, () => window.__epochApp.showPedia()); await shot(page, vp, '21-pedia'); await toMap(page); });
    await safe('opts', async () => { await ev(page, () => window.__epochApp.showGameOptions()); await shot(page, vp, '22-options'); await toMap(page); });
    await safe('saves', async () => { await ev(page, () => window.__epochApp.showSaves()); await shot(page, vp, '23-saves'); await toMap(page); });
    await safe('report', async () => {
      await ev(page, () => { const g = window.__epochGame; const pc = g.config.playerCivId; g.config.playerCivId = -1; try { g.runAiCiv(pc); } finally { g.config.playerCivId = pc; } window.__epochApp.doEndTurn(); });
      await shot(page, vp, '24-turn-report');
      await toMap(page);
    });
    await safe('combat', async () => {
      const ok = await ev(page, () => {
        const g = window.__epochGame; const a = window.__epochApp; const p = g.config.playerCivId;
        const me = g.units.find((u) => u.civId === p && ['warrior','horsemen','archers','legion','phalanx','swordsman','chariot','catapult'].includes(u.typeId));
        if (!me) return false;
        const e = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian).id;
        const t = g.map.tiles[me.y][me.x + 1]; if (t.terrain === 'ocean') t.terrain = 'grassland';
        const foe = g.spawnUnit(e, 'warrior', me.x + 1, me.y);
        try { g.declareWar?.(p, e); } catch {}
        me.movesLeft = 3; g.selectedUnitId = me.id; g.cameraX = me.x; g.cameraY = me.y; g.refreshVision(); a.updateHUD();
        const pv = a.attackPreviewAt(foe.x, foe.y); if (pv) { a.showAttackPreview(foe.x, foe.y, pv, true); return true; } return 'nopv';
      });
      console.log('  combat', ok);
      await shot(page, vp, '25-combat-odds');
      await ev(page, () => window.__epochApp.confirmAttack());
      await page.waitForTimeout(400);
      await shot(page, vp, '26-combat-result');
    });
    await ctx.close();
  }
  // ---- late game
  {
    const { ctx, page } = await ctxFor(vp, stage('late'));
    await continueGame(page);
    await shot(page, vp, '30-late-map');
    await safe('zoomout', async () => { await ev(page, () => { document.querySelector('[data-testid="btn-zoom-out"]')?.click(); document.querySelector('[data-testid="btn-zoom-out"]')?.click(); }); await shot(page, vp, '30b-late-map-zoomout'); await ev(page, () => { document.querySelector('[data-testid="btn-zoom-in"]')?.click(); document.querySelector('[data-testid="btn-zoom-in"]')?.click(); }); });
    await safe('city', async () => {
      await ev(page, () => { const g = window.__epochGame; const c = g.cities.filter((c) => c.civId === g.config.playerCivId).sort((a, b) => b.size - a.size)[0]; window.__epochApp.openCityById(c.id); });
      await shot(page, vp, '31-late-city'); await toMap(page);
    });
    await safe('tech', async () => { await ev(page, () => window.__epochApp.showTech()); await shot(page, vp, '32-late-tech'); await toMap(page); });
    await safe('space', async () => {
      await ev(page, () => { const g = window.__epochGame; g.playerCiv.space = { structure: 9, component: 4, module: 2, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 }; const cap = g.cities.find((c) => c.civId === g.config.playerCivId); if (!cap.buildings.includes('apollo')) cap.buildings.push('apollo'); window.__epochApp.showSpaceship(); });
      await shot(page, vp, '33-spaceship'); await toMap(page);
    });
    await safe('wonder', async () => {
      await ev(page, () => { window.__epochApp.cityProdTab = 'wonders'; const g = window.__epochGame; const c = g.cities.find((c) => c.civId === g.config.playerCivId); c.production = null; window.__epochApp.showProductionPicker(); });
      await shot(page, vp, '34-wonders-picker'); await toMap(page);
    });
    await safe('victory', async () => {
      await ev(page, () => { const a = window.__epochApp; a.forceScienceVictory(); a.showEndScreen(); });
      await shot(page, vp, '40-victory');
    });
    await ctx.close();
  }
  {
    const { ctx, page } = await ctxFor(vp, stage('late'));
    await continueGame(page);
    await safe('defeat', async () => {
      await ev(page, () => { const g = window.__epochGame; const e = g.civs.find((c) => c.id !== g.config.playerCivId && c.alive && !c.isBarbarian); g.victory = { type: 'conquest', winnerCivId: e.id, message: 'The Aztecs have conquered the world.' }; g.screen = 'defeat'; window.__epochApp.showEndScreen(); });
      await shot(page, vp, '41-defeat');
    });
    await ctx.close();
  }
}
console.log('shots', n);
await browser.close();
