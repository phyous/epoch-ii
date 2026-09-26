import { test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Build 4 screenshots (menus, reports, city extras, Civilopedia, saves, cheats) at
 * 1280×800 and 390×844. Writes docs/screenshots/build4/{desk,phone}-*.png.
 *
 *   npx vite build && E2E_PORT=4229 npx playwright test -c e2e/pw.local.config.ts build4-shots
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../docs/screenshots/build4');
type W = Window & { __epochGame: any; __epochApp: any };

const FORMS = {
  desk: { viewport: { width: 1280, height: 800 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
} as const;

async function boot(page: Page, turns: number): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-anim', 'off');
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate((n) => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    const g = w.__epochGame;
    for (let i = 0; i < n && !g.victory; i++) {
      const pc = g.config.playerCivId;
      g.config.playerCivId = -1;
      g.runAiCiv(pc);
      g.config.playerCivId = pc;
      g.endTurn();
    }
    // Something to report on: an embassy, a granary, a few casualties.
    const pc = g.playerCiv;
    for (const c of g.civs) if (c.id !== pc.id && c.alive && !c.isBarbarian && c.inGame !== false) {
      if (!pc.met.includes(c.id)) pc.met.push(c.id);
      if (!pc.embassies.includes(c.id)) pc.embassies.push(c.id);
    }
    const city = g.cities.filter((c: any) => c.civId === pc.id).sort((a: any, b: any) => b.size - a.size)[0];
    if (city && !city.buildings.includes('granary')) city.buildings.push('granary');
    if (!g.casualties.length) {
      g.casualties.push({ turn: g.turn - 3, year: g.year - 60, civId: pc.id, typeId: 'warrior', x: city.x + 1, y: city.y, byCivId: 1, n: 1 });
      g.casualties.push({ turn: g.turn - 1, year: g.year - 20, civId: 1, typeId: 'archer', x: city.x, y: city.y, byCivId: pc.id, n: 2 });
    }
    w.__epochApp.productionPickerGate = false;
    w.__epochApp.sciencePickerGate = false;
  }, turns);
  const needs = await page.evaluate(() => (window as unknown as W).__epochApp.needsSciencePicker());
  if (needs) {
    await page.evaluate(() => (window as unknown as W).__epochApp.showSciencePicker());
    await page.locator('[data-testid^="science-pick-"]:not([data-testid="science-pick-eta"]):not([data-testid="science-pick-list"])').first().click();
    await page.getByTestId('science-begin').click();
  }
  await reset(page);
}

async function reset(page: Page): Promise<void> {
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
    a.closeDrawer?.();
    a.hideOverlay();
    a.hideTileInfo?.();
    a.sciencePickerGate = false;
    a.productionPickerGate = false;
    a.screen = 'playing';
    a.game.screen = 'playing';
    const p = document.querySelector('[data-testid="menu-panel"]') as HTMLElement | null;
    if (p) p.hidden = true;
    a.updateHUD();
  });
  await page.waitForTimeout(80);
}

async function shot(page: Page, form: string, name: string): Promise<void> {
  fs.mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, `${form}-${name}.png`) });
}

const cityOpen = async (page: Page) => {
  await reset(page);
  await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const c = g.cities.filter((x: any) => x.civId === g.config.playerCivId).sort((a: any, b: any) => b.size - a.size)[0];
    (window as unknown as W).__epochApp.openCityById(c.id);
  });
  await page.getByTestId('city-modal').waitFor();
};

for (const form of ['desk', 'phone'] as const) {
  test.describe(`build4 shots [${form}]`, () => {
    test.use(FORMS[form]);
    test.setTimeout(240_000);
    test(`screens ${form}`, async ({ page }) => {
      await boot(page, 45);
      // Menus
      await page.getByTestId('btn-menu').click();
      await shot(page, form, 'menu');
      await reset(page);
      if (form === 'desk') {
        await page.keyboard.press('?');
        await shot(page, form, 'keys');
        await reset(page);
      }
      // Advisors
      for (const tab of ['overview', 'attitude', 'trade', 'intel', 'casualties', 'military']) {
        await page.evaluate((t) => (window as unknown as W).__epochApp.showAdvisors(t), tab);
        await shot(page, form, `adv-${tab}`);
      }
      await reset(page);
      // World
      for (const tab of ['wonders', 'top5', 'demographics']) {
        if (form === 'desk') await page.keyboard.press(tab === 'wonders' ? 'F7' : tab === 'top5' ? 'F8' : 'F11');
        if (form === 'phone') {
          await reset(page);
          await page.getByTestId('btn-menu').click();
          await page.getByTestId(`menu-${tab}`).click();
        }
        await shot(page, form, `world-${tab}`);
        await reset(page);
      }
      // City
      await cityOpen(page);
      await shot(page, form, 'city');
      await page.evaluate(() => {
        const b = document.querySelector('[data-testid="food-box"]');
        b?.scrollIntoView({ block: 'center' });
      });
      await shot(page, form, 'city-food');
      await page.evaluate(() => {
        const b = document.querySelector('[data-testid="prod-list"]');
        b?.scrollIntoView({ block: 'end' });
      });
      await shot(page, form, 'city-prod');
      await page.evaluate(() => {
        const g = (window as unknown as W).__epochGame;
        g.playerCiv.gold = 3000;
        const c = g.selectedCity();
        // A building the city lacks and can build (Barracks needs no advance; the world decides the rest).
        c.production = ['barracks', 'temple', 'granary', 'city_walls', 'library', 'marketplace'].find((b) => !c.buildings.includes(b)) ?? 'temple';
        c.shields = 6;
        c.completedTurn = undefined;
        (window as unknown as W).__epochApp.showCity();
        document.querySelector('[data-testid="btn-hurry"]')?.scrollIntoView({ block: 'center' });
      });
      // Phone: a real tap arms the button (two-tap); desktop: a click opens the dialog.
      if (form === 'phone') await page.getByTestId('btn-hurry').tap();
      else await page.getByTestId('btn-hurry').click();
      await shot(page, form, 'city-buy-confirm');
      await reset(page);
      // Civilopedia
      await page.evaluate(() => {
        const a = (window as unknown as W).__epochApp;
        a.pediaCategory = 'techs';
        a.pediaQuery = '';
        a.pediaSelectedId = 'currency';
        a.showPedia();
      });
      await shot(page, form, 'pedia-links');
      await page.evaluate(() => {
        const a = (window as unknown as W).__epochApp;
        a.pediaCategory = 'units';
        a.pediaSelectedId = 'swordsman';
        a.showPedia();
      });
      await shot(page, form, 'pedia-units');
      await reset(page);
      // Find city
      if (form === 'desk') await page.keyboard.press('Shift+F');
      else {
        await page.getByTestId('btn-menu').click();
        await page.getByTestId('menu-findcity').click();
      }
      await shot(page, form, 'find-city');
      await reset(page);
      // View pieces
      if (form === 'desk') {
        await page.keyboard.press('v');
        const box = (await page.getByTestId('map-canvas').boundingBox())!;
        await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5);
        await shot(page, form, 'view-pieces');
        await page.keyboard.press('v');
      }
      await reset(page);
      // Saves
      await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
      await page.getByTestId('save-named-btn').click();
      await shot(page, form, 'saves');
      await reset(page);
      // Options + quit
      await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
      await page.evaluate(() => document.querySelector('[data-testid="opt-about"]')?.scrollIntoView({ block: 'center' }));
      await shot(page, form, 'options');
      await page.getByTestId('opt-quit').click();
      await shot(page, form, 'quit');
      await reset(page);
      // Cheat
      await page.evaluate(() => {
        (window as unknown as W).__epochGame.config.cheated = true;
      });
      if (form === 'desk') await page.keyboard.press('Control+k');
      else {
        await page.getByTestId('btn-menu').click();
        await page.getByTestId('menu-cheatmode').click();
      }
      await page.waitForTimeout(200);
      if (form === 'desk') {
        await page.getByTestId('btn-menu').click();
        await shot(page, form, 'menu-cheat');
        await reset(page);
        await page.keyboard.press('Shift+F8');
      } else {
        await page.getByTestId('btn-menu').click();
        await page.getByTestId('menu-cheat-panel').click();
      }
      await shot(page, form, 'cheat');
      await reset(page);
      // About
      await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
      await page.getByTestId('opt-about-open').click();
      await shot(page, form, 'about');
      await reset(page);
      // Opening framing on a fresh (non-scenario) game
      await page.evaluate(() => (window as unknown as W).__epochApp.startGame({ mapSize: 'small', difficulty: 'warlord', playerCivId: 0, seed: 11 }));
      await page.waitForTimeout(400);
      await reset(page);
      await shot(page, form, 'opening');
      // Title credits
      await page.goto('/');
      await page.getByTestId('title-screen').waitFor();
      await page.evaluate(() => (document.querySelector('[data-testid="btn-credits"]') as HTMLElement).click());
      await shot(page, form, 'credits');
    });
  });
}
