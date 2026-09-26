import { test, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Screenshots of the cheat-mode editors at phone and desktop size (docs/design/gaps2/).
 *   npx vite build && E2E_PORT=4235 npx playwright test -c e2e/pw.local.config.ts gaps2-editors-shots
 */
type W = Window & { __epochGame: any; __epochApp: any };
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/design/gaps2');

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    const g = w.__epochGame;
    for (let i = 0; i < 8; i++) {
      const pc = g.config.playerCivId;
      g.config.playerCivId = -1;
      g.runAiCiv(pc);
      g.config.playerCivId = pc;
      g.endTurn();
    }
    const a = w.__epochApp;
    a.hideOverlay();
    a.hideTurnReport?.();
    a.sciencePickerGate = false;
    a.productionPickerGate = false;
    a.screen = 'playing';
    g.screen = 'playing';
    a.updateHUD();
  });
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('menu-cheatmode').click();
  await page.getByTestId('cheat-confirm-yes').click();
  await page.waitForTimeout(200);
}

async function open(page: Page, id: string): Promise<void> {
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
  await page.getByTestId('btn-menu').click();
  await page.waitForTimeout(150);
  await page.getByTestId(`menu-${id}`).click();
  await page.waitForTimeout(450);
}

for (const [label, vp] of [
  ['390', { width: 390, height: 844 }],
  ['1440', { width: 1440, height: 900 }],
] as const) {
  test(`editor shots ${label}`, async ({ browser }) => {
    fs.mkdirSync(OUT, { recursive: true });
    const ctx = await browser.newContext({ viewport: vp, ...(label === '390' ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
    const page = await ctx.newPage();
    await boot(page);
    const shot = (name: string) => page.screenshot({ path: path.join(OUT, `${name}-${label}.jpg`), type: 'jpeg', quality: 55 });

    await open(page, 'cheat-king');
    await shot('edit-king');
    await open(page, 'cheat-scenario');
    await shot('scenario-params');
    await open(page, 'cheat-rules');
    await page.getByTestId('rules-u-warrior-attack').fill('3');
    await page.getByTestId('rules-u-warrior-attack').press('Tab');
    await shot('rules-editor');
    await page.getByTestId('rules-done').click();
    await open(page, 'cheat-mapedit');
    await page.getByTestId('med-reveal').click();
    await page.getByTestId('med-tool-special').click();
    await page.waitForTimeout(300);
    await shot('map-editor');
    await ctx.close();
  });
}
