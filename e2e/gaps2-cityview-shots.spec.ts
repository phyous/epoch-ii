import { test, type Page } from '@playwright/test';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * gaps2 City View screenshots → docs/design/gaps2/ (JPEG q55).
 *   cityview-{390,1440}.jpg          mid-game Classical city with walls, several buildings and wonders
 *   cityview-modern-{390,1440}.jpg   the same city in the Modern era
 *   cityview-fareast-1440.jpg        a Far East city on a river
 *   cityview-map-styles.jpg          map crop: city sprites in different era / culture styles
 *
 *   npx vite build && E2E_PORT=4235 npx playwright test -c e2e/pw.local.config.ts gaps2-cityview-shots
 */
type W = Window & { __epochGame: any; __epochApp: any };
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/design/gaps2');

const MID = ['palace', 'temple', 'granary', 'barracks', 'library', 'marketplace', 'walls', 'aqueduct', 'courthouse', 'harbor', 'colosseum', 'pyramids', 'great_library', 'colossus'];
const MODERN = [...MID, 'factory', 'power_plant', 'university', 'bank', 'airport', 'police', 'supermarket', 'research_lab', 'eiffel', 'apollo'];

async function boot(page: Page, style: string, list: string[], size: number, techs: string[] = [], civId = 0): Promise<number> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  const id = await page.evaluate(
    ({ style, list, size, techs, civId }) => {
      const w = window as unknown as W;
      w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: civId, seed: 11 });
      const g = w.__epochGame;
      w.__epochApp.productionPickerGate = false;
      w.__epochApp.sciencePickerGate = false;
      g.config.cityStyle = style;
      for (const t of techs) if (!g.playerCiv.techs.includes(t)) g.playerCiv.techs.push(t);
      const pc = g.config.playerCivId;
      let cap = g.cities.find((c: any) => c.civId === pc);
      if (!cap) {
        const s = g.units.find((u: any) => u.civId === pc && u.typeId === 'settler');
        cap = g.spawnCity(pc, s.x, s.y, 1);
      }
      cap.size = size;
      for (const b of list) if (!cap.buildings.includes(b)) cap.buildings.push(b);
      return cap.id;
    },
    { style, list, size, techs, civId }
  );
  await page.evaluate((cid) => (window as unknown as W).__epochApp.openCityById(cid), id);
  await page.getByTestId('city-modal').waitFor();
  return id;
}

async function shot(page: Page, name: string): Promise<void> {
  await page.getByTestId('btn-city-view').click();
  await page.getByTestId('city-view').waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 55 });
}

test.describe('City View shots', () => {
  for (const [w, h, tag] of [
    [1440, 900, '1440'],
    [390, 844, '390'],
  ] as const) {
    test(`classical ${tag}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
      const page = await ctx.newPage();
      await boot(page, 'classical', MID, 10);
      await shot(page, `cityview-${tag}`);
      if (w < 500) {
        // a named building (tap its chip) and the lower half of the sheet
        await page.getByTestId('cv-item-great_library').tap();
        await page.waitForTimeout(200);
        await page.screenshot({ path: path.join(OUT, `cityview-${tag}-tip.jpg`), type: 'jpeg', quality: 55 });
      }
      await ctx.close();
    });
    test(`modern ${tag}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
      const page = await ctx.newPage();
      await boot(page, 'classical', MODERN, 16, ['industrialization', 'automobile']);
      await shot(page, `cityview-modern-${tag}`);
      await ctx.close();
    });
  }
  test('far east 1440', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await boot(page, 'fareast', ['palace', 'temple', 'marketplace', 'library', 'granary', 'walls', 'great_wall', 'sun_tzu'], 7);
    await shot(page, 'cityview-fareast-1440');
    await ctx.close();
  });
  test('map crop: era city sprites', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await boot(page, 'medieval', ['walls'], 8);
    const info = await page.evaluate(() => {
      const w = window as unknown as W;
      const a = w.__epochApp;
      const g = w.__epochGame;
      a.hideOverlay?.();
      g.screen = 'playing';
      a.screen = 'playing';
      const pc = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId === pc);
      const land = (t: any) => t && t.terrain !== 'ocean';
      const taken: { x: number; y: number }[] = g.cities.map((c: any) => ({ x: c.x, y: c.y }));
      const spots: { x: number; y: number }[] = [];
      for (let r = 2; r <= 6 && spots.length < 8; r++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const x = cap.x + dx;
            const y = cap.y + dy;
            const t = g.map.tiles[y]?.[x];
            if (!land(t) || spots.length >= 8) continue;
            if ([...taken, ...spots].some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) < 2)) continue;
            spots.push({ x, y });
          }
      const others = g.civs.filter((c: any) => c.id !== pc && !c.isBarbarian);
      // style per spawned city: [civ, techs]
      const plan: [any, string[]][] = [];
      for (const c of others) plan.push([c, []]);
      if (others[0]) plan.push([others[0], ['industrialization']]);
      const out: string[] = [];
      spots.slice(0, Math.min(spots.length, plan.length + 1)).forEach((p, i) => {
        const [civ, techs] = plan[i] ?? [g.playerCiv, []];
        for (const t of techs) if (!civ.techs.includes(t)) civ.techs.push(t);
        const c = g.spawnCity(civ.id, p.x, p.y, 3 + ((i * 3) % 10));
        if (i % 2) c.buildings.push('walls');
        out.push(`${civ.name ?? civ.id}`);
      });
      // one more civ turned Modern
      if (others[1]) for (const t of ['industrialization', 'automobile']) if (!others[1].techs.includes(t)) others[1].techs.push(t);
      for (const row of g.map.tiles) for (const t of row) {
        t.explored[pc] = true;
        t.visible[pc] = true;
      }
      g.cameraX = cap.x + 1;
      g.cameraY = cap.y + 1;
      g.zoom = 1.25;
      a.renderer?.clearTerrainCache?.();
      a.requestRender?.();
      return out;
    });
    console.log('map crop civs', info.join(', '));
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, 'cityview-map-styles.jpg'), type: 'jpeg', quality: 55, clip: { x: 270, y: 150, width: 900, height: 560 } });
    await ctx.close();
  });
});
