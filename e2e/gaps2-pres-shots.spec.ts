import { test, expect, type Page } from '@playwright/test';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Screenshots of the gaps2 presentation pieces at 390×844 and 1440×900 into docs/design/gaps2/.
 *   npx vite build && E2E_PORT=4235 npx playwright test -c e2e/pw.local.config.ts gaps2-pres-shots
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../docs/design/gaps2');
type W = Window & { __epochGame: any; __epochApp: any; __epochPres?: boolean; __epochPresFreeze?: number };

const SIZES = [
  { w: 390, h: 844, tag: '390', mobile: true },
  { w: 1440, h: 900, tag: '1440', mobile: false },
];

async function boot(page: Page, turns = 0) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    (window as unknown as W).__epochPres = true;
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  if (turns) {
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
      w.__epochApp.productionPickerGate = false;
      w.__epochApp.hideOverlay?.();
      w.__epochApp.screen = 'playing';
      g.screen = 'playing';
      w.__epochApp.updateHUD();
    }, turns);
  }
}

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 55 });

for (const s of SIZES) {
  test.describe(`${s.tag}`, () => {
    test.use({ viewport: { width: s.w, height: s.h }, hasTouch: s.mobile, isMobile: s.mobile });
    test.beforeAll(() => fs.mkdirSync(OUT, { recursive: true }));

    test(`herald ${s.tag}`, async ({ page }) => {
      await boot(page);
      await page.evaluate(() => {
        (window as unknown as W).__epochPresFreeze = 1200;
        (window as unknown as W).__epochApp.debugDiploEvent('demand-tribute');
      });
      await expect(page.getByTestId('herald')).toBeVisible();
      await page.waitForTimeout(1500);
      await shot(page, `herald-${s.tag}`);
    });

    test(`launch ${s.tag}`, async ({ page }) => {
      await boot(page);
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const cap = g.cities.find((c: any) => c.civId === p && c.buildings.includes('palace'));
        cap.buildings.push('apollo');
        g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
        w.__epochApp.updateHUD();
      });
      await page.evaluate(() => (window as unknown as W).__epochApp.showSpaceship());
      await page.getByTestId('btn-launch').click();
      for (const [t, name] of [
        [900, 'launch-pad'],
        [3700, 'launch'],
        [6300, 'launch-space'],
      ] as const) {
        await page.evaluate((ms) => ((window as unknown as W).__epochPresFreeze = ms), t);
        if (name === 'launch-pad') await page.getByTestId('btn-launch').click();
        await expect(page.getByTestId('launch-anim')).toBeVisible();
        await page.waitForTimeout(700);
        await shot(page, `${name}-${s.tag}`);
      }
    });

    test(`arrival ${s.tag}`, async ({ page }) => {
      await boot(page);
      await page.evaluate(() => {
        const w = window as unknown as W;
        w.__epochPresFreeze = 1500;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const cap = g.cities.find((c: any) => c.civId === p && c.buildings.includes('palace'));
        g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn - 10, arrivalTurn: g.turn, successAtLaunch: 1, launchCityId: cap.id };
        g.tickSpaceRace();
        w.__epochApp.syncEndGameUi();
      });
      await expect(page.getByTestId('arrival-anim')).toBeVisible();
      await page.waitForTimeout(700);
      await shot(page, `arrival-approach-${s.tag}`);
      await page.evaluate(() => ((window as unknown as W).__epochPresFreeze = 3700));
      await page.waitForTimeout(700);
      await shot(page, `arrival-descent-${s.tag}`);
      await page.evaluate(() => ((window as unknown as W).__epochPresFreeze = 6200));
      await page.waitForTimeout(900);
      await shot(page, `arrival-${s.tag}`);
    });

    test(`end ${s.tag}`, async ({ page }) => {
      await boot(page, 40);
      await page.evaluate(() => (window as unknown as W).__epochApp.showRetire());
      await page.getByTestId('retire-yes').click();
      await expect(page.locator('.eg')).toBeVisible();
      await page.waitForTimeout(1500);
      await shot(page, `end-anim-mid-${s.tag}`);
      await expect(page.locator('.eg')).toHaveAttribute('data-anim', 'done', { timeout: 8000 });
      await page.waitForTimeout(900);
      await shot(page, `end-anim-${s.tag}`);
    });
  });
}
