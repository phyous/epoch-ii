/**
 * Era art screenshots (ADV-08 / PRES-05 / PRES-23): the High Council in each art era at
 * 390×844 and 1440×900, each staged so a different pair of advisors argues, plus the city
 * screen's citizen faces at desktop size. JPEG q55 into docs/design/eraart/.
 *
 *   npx vite build && npx vite preview --port 4236 &
 *   E2E_PORT=4236 node scripts/art/shots-eraart.mjs [era]
 */
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../docs/design/eraart');
const BASE = `http://127.0.0.1:${process.env.E2E_PORT || 4236}`;
const ERAS = {
  ancient: { techs: [], setup: 'guard' },
  medieval: { techs: ['monotheism', 'feudalism', 'chivalry'], setup: 'budget' },
  industrial: { techs: ['railroad', 'industrialization', 'electricity'], setup: 'war' },
  modern: { techs: ['computers', 'automobile', 'electronics'], setup: 'books' },
};
const only = process.argv[2];
const forms = [
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['desk', { viewport: { width: 1440, height: 900 } }],
];
const browser = await chromium.launch();
for (const [form, opts] of forms) {
  for (const [era, spec] of Object.entries(ERAS)) {
    if (only && only !== era) continue;
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    });
    await page.goto(BASE + '/?scenario=tiny');
    await page.getByTestId('play-screen').waitFor({ timeout: 30000 });
    await page.evaluate(({ techs, setup }) => {
      const w = window;
      w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
      const g = w.__epochGame;
      for (let i = 0; i < 12; i++) { const pc = g.config.playerCivId; g.config.playerCivId = -1; g.runAiCiv(pc); g.config.playerCivId = pc; g.endTurn(); }
      const pc = g.config.playerCivId, civ = g.playerCiv;
      for (const t of techs) if (!civ.techs.includes(t)) civ.techs.push(t);
      const cap = g.cities.find((c) => c.civId === pc);
      const rival = g.civs.find((c) => c && c.alive && !c.isBarbarian && c.id !== pc && c.inGame !== false);
      const mine = () => g.units.filter((u) => u.civId === pc && g.getUnitType(u.typeId).attack > 0 && !g.getUnitType(u.typeId).settler);
      if (setup === 'guard') {
        for (const u of [...g.units]) if (u.civId === pc && u.x === cap.x && u.y === cap.y && !g.getUnitType(u.typeId).settler) g.removeUnit(u);
        civ.atWar = [];
        civ.researching = null;
      } else if (setup === 'budget') {
        civ.gold = 14;
        if (rival) {
          if (!civ.met.includes(rival.id)) civ.met.push(rival.id);
          if (!civ.atWar.includes(rival.id)) civ.atWar.push(rival.id);
          g.spawnUnit(rival.id, 'legion', cap.x + 2, cap.y);
          g.spawnUnit(rival.id, 'legion', cap.x + 2, cap.y + 1);
        }
      } else if (setup === 'war') {
        if (rival) {
          if (!civ.met.includes(rival.id)) civ.met.push(rival.id);
          if (!civ.atWar.includes(rival.id)) civ.atWar.push(rival.id);
          if (!rival.atWar.includes(pc)) rival.atWar.push(pc);
        }
        for (let i = 0; i < 3; i++) g.spawnUnit(pc, 'musketman', cap.x, cap.y);
      } else if (setup === 'books') {
        civ.gold = 40;
        if (rival) {
          if (!civ.met.includes(rival.id)) civ.met.push(rival.id);
          for (const t of ['alphabet', 'writing', 'code_of_laws', 'currency', 'masonry', 'pottery', 'bronze_working', 'ceremonial_burial', 'the_wheel', 'mysticism', 'literacy', 'mathematics'])
            if (!rival.techs.includes(t)) rival.techs.push(t);
          while (rival.techs.length <= civ.techs.length + 3) rival.techs.push('x' + rival.techs.length);
        }
        civ.atWar = [];
      }
      w.__epochApp.productionPickerGate = false;
      w.__epochApp.sciencePickerGate = false;
      w.__epochApp.hideOverlay();
      w.__epochApp.updateHUD();
    }, spec);
    await page.evaluate(() => { window.__epochMoments = 'full'; void window.__epochApp.moments.demo('council'); });
    await page.getByTestId('high-council').waitFor({ timeout: 5000 });
    const hasDebate = await page.getByTestId('council-debate').isVisible().catch(() => false);
    if (hasDebate) {
      await page.waitForTimeout(700);
      const n = await page.getByTestId('debate-line').count();
      for (let i = 1; i < n; i++) { await page.getByTestId('council-debate-next').click(); await page.waitForTimeout(350); }
    }
    await page.waitForTimeout(600);
    const topic = await page.getByTestId('council-debate').getAttribute('data-topic').catch(() => null);
    await page.screenshot({ path: `${OUT}/council-${era}-${form}.jpg`, type: 'jpeg', quality: 55 });
    console.log(form, era, 'debate', topic, 'era attr', await page.getByTestId('high-council').getAttribute('data-era'));
    if (form === 'desk') {
      await page.evaluate(() => { const w = window; w.__epochApp.hideOverlay(); const g = w.__epochGame; const c = g.cities.find((x) => x.civId === g.config.playerCivId); c.size = Math.max(c.size, 7); c.specialists = { entertainer: 1, taxman: 1, scientist: 1 }; g.refreshCityMood?.(c); g.selectedCityId = c.id; w.__epochApp.showCity(); });
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${OUT}/city-${era}-${form}.jpg`, type: 'jpeg', quality: 55 });
    }
    await ctx.close();
  }
}
await browser.close();
