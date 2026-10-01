import { test, expect, type Page } from '@playwright/test';
import { hudItem } from './hud-helpers'; // design wave 2: file/audio actions live in the ☰ menu

/**
 * gaps2 presentation set pieces: PRES-12 herald (+ GEN-22 "Animated heralds" toggle),
 * PRES-24 launch / arrival / rival launch notice, PRES-20 animated end sequence.
 * Pre-rolls are off under automation unless `window.__epochPres = true` (set below).
 *
 *   npx vite build && E2E_PORT=4235 npx playwright test -c e2e/pw.local.config.ts gaps2-pres.spec
 */

type W = Window & { __epochGame: any; __epochApp: any; __epochPres?: boolean; __epochPresLog?: string[] };

async function boot(page: Page, opts: { pres?: boolean; turns?: number; prefs?: Record<string, boolean> } = {}) {
  await page.addInitScript(
    ([pres, prefs]) => {
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
      if (prefs) localStorage.setItem('epoch-ii-options2', JSON.stringify(prefs));
      (window as unknown as W).__epochPres = pres as boolean;
    },
    [opts.pres !== false, opts.prefs ?? null] as const
  );
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  if (opts.turns) {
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
    }, opts.turns);
  }
}

test.describe('PRES-12 herald', () => {
  test('plays before an AI audience, names the civ, skips on Esc into the audience', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.debugDiploEvent('demand-tribute'));
    const herald = page.getByTestId('herald');
    await expect(herald).toBeVisible();
    await expect(page.getByTestId('diplo-event-modal')).toHaveCount(0);
    await expect(herald).toContainText(/Herald of the/);
    await expect(herald).toContainText(/brings demands/);
    // Livery: the banner colour is the foreign civ's.
    const civ = await herald.evaluate((el) => getComputedStyle(el).getPropertyValue('--hr-civ').trim());
    expect(civ).toMatch(/^#[0-9a-f]{6}$/i);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('herald')).toHaveCount(0);
    await expect(page.getByTestId('diplo-event-modal')).toBeVisible();
  });

  test('is brief: the audience opens on its own', async ({ page }) => {
    await boot(page);
    const t0 = Date.now();
    await page.evaluate(() => (window as unknown as W).__epochApp.debugDiploEvent('offer-ceasefire'));
    await expect(page.getByTestId('herald')).toBeVisible();
    await expect(page.getByTestId('diplo-event-modal')).toBeVisible({ timeout: 4000 });
    expect(Date.now() - t0).toBeLessThan(4000);
    await expect(page.getByTestId('herald')).toHaveCount(0);
  });

  test('click skips too', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.debugDiploEvent('demand-tribute'));
    await page.getByTestId('herald').click({ position: { x: 20, y: 20 } });
    await expect(page.getByTestId('diplo-event-modal')).toBeVisible();
  });

  test('GEN-22: Graphic Options "Animated heralds" off skips the herald', async ({ page }) => {
    await boot(page);
    await page.keyboard.press('Control+p');
    const opt = page.getByTestId('opt-heralds');
    await expect(opt).toBeVisible();
    await expect(opt).toHaveAttribute('aria-pressed', 'true');
    await opt.click();
    await expect(opt).toHaveAttribute('aria-pressed', 'false');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('epoch-ii-options2') ?? '{}').heralds);
    expect(stored).toBe(false);
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.hideOverlay();
      a.screen = 'playing';
      a.debugDiploEvent('demand-tribute');
    });
    await expect(page.getByTestId('diplo-event-modal')).toBeVisible();
    await expect(page.getByTestId('herald')).toHaveCount(0);
  });

  test('reduced motion skips the herald', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.debugDiploEvent('demand-tribute'));
    await expect(page.getByTestId('diplo-event-modal')).toBeVisible();
    await expect(page.getByTestId('herald')).toHaveCount(0);
  });
});

async function readyShip(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const cap = g.cities.find((c: any) => c.civId === p && c.buildings.includes('palace'));
    cap.buildings.push('apollo');
    g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
    w.__epochApp.updateHUD();
  });
}

test.describe('PRES-24 launch and arrival', () => {
  test('launch plays a canvas film over the space screen and can be skipped', async ({ page }) => {
    await boot(page);
    await readyShip(page);
    await (await hudItem(page, 'btn-space')).click();
    await page.getByTestId('btn-launch').click();
    await page.getByTestId('btn-launch').click();
    const film = page.getByTestId('launch-anim');
    await expect(film).toBeVisible();
    await expect(film.locator('canvas')).toBeVisible();
    await expect(page.getByTestId('launch-caption')).toContainText(/Launch from/);
    // Time advances (animated), then a click skips to the space screen.
    await expect.poll(async () => Number(await film.getAttribute('data-t'))).toBeGreaterThan(600);
    const px = await film.locator('canvas').evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let lit = 0;
      for (let i = 0; i < d.length; i += 4 * 97) if (d[i]! + d[i + 1]! + d[i + 2]! > 60) lit++;
      return lit;
    });
    expect(px).toBeGreaterThan(50);
    await film.click({ position: { x: 30, y: 30 } });
    await expect(page.getByTestId('launch-anim')).toHaveCount(0);
    await expect(page.getByTestId('space-modal')).toBeVisible();
    await expect(page.getByTestId('ss-eta')).toBeVisible();
    const log = await page.evaluate(() => (window as unknown as W).__epochPresLog);
    expect(log).toContain('launch');
  });

  test('arrival plays before the victory screen (Esc skips)', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId === p && c.buildings.includes('palace'));
      g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn - 10, arrivalTurn: g.turn, successAtLaunch: 1, launchCityId: cap.id };
      g.tickSpaceRace();
      w.__epochApp.syncEndGameUi();
    });
    const film = page.getByTestId('arrival-anim');
    await expect(film).toBeVisible();
    await expect(page.getByTestId('victory-screen')).toHaveCount(0);
    await expect(page.getByTestId('arrival-caption')).toContainText(/Far Star/);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('arrival-anim')).toHaveCount(0);
    await expect(page.getByTestId('victory-screen')).toBeVisible();
  });

  test('arrival leads into the end screen on its own', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId === p && c.buildings.includes('palace'));
      g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn - 10, arrivalTurn: g.turn, successAtLaunch: 1, launchCityId: cap.id };
      g.tickSpaceRace();
      w.__epochApp.syncEndGameUi();
    });
    await expect(page.getByTestId('arrival-anim')).toBeVisible();
    await expect(page.getByTestId('victory-screen')).toBeVisible({ timeout: 10_000 });
  });

  test('a rival launch shows a small notice', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian && g.cities.some((x: any) => x.civId === c.id));
      if (!g.playerCiv.met.includes(ai.id)) g.playerCiv.met.push(ai.id);
      const cap = g.cities.find((c: any) => c.civId === ai.id);
      ai.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn, arrivalTurn: g.turn + 12, successAtLaunch: 0.8, launchCityId: cap.id };
      w.__epochApp.updateHUD();
    });
    const note = page.getByTestId('ai-launch-notice');
    await expect(note).toBeVisible();
    await expect(note).toContainText(/launched a spaceship/);
    // SPACE-RACE-TEXT-NITS: flight time is in turns.
    await expect(note).toContainText(/reaches the Far Star in 12 turns\./);
    await page.getByTestId('ai-launch-close').click();
    await expect(note).toHaveCount(0);
    // Announced once.
    await page.evaluate(() => (window as unknown as W).__epochApp.updateHUD());
    await expect(page.getByTestId('ai-launch-notice')).toHaveCount(0);
  });
});

test.describe('PRES-20 animated end sequence', () => {
  test('retire: score counts up, history replays, Esc skips to the final state, Hall of Fame entry marked', async ({ page }) => {
    await boot(page, { turns: 16 });
    await page.evaluate(() => (window as unknown as W).__epochApp.showRetire());
    await page.getByTestId('retire-yes').click();
    const eg = page.locator('.eg');
    await expect(eg).toBeVisible();
    await expect(eg).toHaveAttribute('data-anim', 'playing');
    const final = await page.getByTestId('end-final-score').getAttribute('data-final');
    expect(final).toMatch(/^\d+$/);
    await expect(page.getByTestId('eg-chart-cursor')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(eg).toHaveAttribute('data-anim', 'done');
    await expect(page.getByTestId('end-final-score')).toHaveText(final!);
    await expect(page.getByTestId('eg-chart-cursor')).toBeHidden();
    // Esc skipped the animation; it did not leave the end screen.
    await expect(eg).toBeVisible();
    await expect(page.getByTestId('hof-new')).toBeVisible();
    await expect(page.locator('.hof-current.hof-glow')).toHaveCount(1);
    // Replay the history sweep.
    await page.getByTestId('eg-replay').click();
    await expect(eg).toHaveAttribute('data-replay', 'playing');
    await expect(eg).toHaveAttribute('data-replay', 'done', { timeout: 6000 });
    await expect(page.getByTestId('eg-chart-cursor')).toBeHidden();
  });

  test('the sequence finishes on its own and the dock works', async ({ page }) => {
    await boot(page, { turns: 12 });
    await page.evaluate(() => (window as unknown as W).__epochApp.showRetire());
    await page.getByTestId('retire-yes').click();
    const eg = page.locator('.eg');
    await expect(eg).toHaveAttribute('data-anim', 'done', { timeout: 8000 });
    const shown = await page.getByTestId('end-final-score').textContent();
    expect(shown).toBe(await page.getByTestId('end-final-score').getAttribute('data-final'));
    await page.getByTestId('btn-continue-playing').click();
    await expect(eg).toHaveCount(0);
  });

  test('without the opt-in (automation default) the end screen is static and final', async ({ page }) => {
    await boot(page, { pres: false, turns: 6 });
    await page.evaluate(() => (window as unknown as W).__epochApp.showRetire());
    await page.getByTestId('retire-yes').click();
    await expect(page.locator('.eg')).toHaveAttribute('data-anim', 'done');
  });
});
