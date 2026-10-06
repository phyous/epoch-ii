import { test, expect, type Page } from '@playwright/test';

/**
 * AUTOMOBILE-DISCOVERY-ART — the Automobile discovery plate shows Superhighways (cars on an
 *   overpass; no car sprite exists), not a Battleship. The Republic / Fundamentalism plates
 *   show the government emblem, not the unbuildable Legion or Fanatics-drawn-as-Partisan.
 * TURN-REPORT-AUTOCLOSE — the turn report's auto-fade is held while an AI audience (tribute
 *   demand) or any modal covers it, so it is still there to read after the popup.
 */
type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string };

async function boot(page: Page, moments: 'full' | 'off'): Promise<void> {
  await page.addInitScript((m) => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
    (window as unknown as W).__epochMoments = m;
  }, moments);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

test.describe('AUTOMOBILE-DISCOVERY-ART', () => {
  for (const [tech, art] of [
    ['automobile', 'building:superhighways'],
    ['the_republic', 'emblem:government'],
    ['fundamentalism', 'emblem:government'],
    ['steel', 'unit:cruiser'],
    ['bronze_working', 'wonder:colossus'],
  ] as const) {
    test(`${tech} discovery plate shows ${art}`, async ({ page }) => {
      await boot(page, 'full');
      await page.evaluate((tech) => {
        const w = window as unknown as W;
        w.__epochApp.moments.reset();
        const civ = w.__epochGame.playerCiv;
        if (!civ.techs.includes(tech)) civ.techs.push(tech);
        void w.__epochApp.moments.techGained([tech], 'Your scholars have discovered');
      }, tech);
      await expect(page.getByTestId('moment-layer')).toBeVisible();
      await expect(page.getByTestId('moment-tech-plate-art')).toHaveAttribute('data-plate-art', art);
    });
  }
});

test.describe('TURN-REPORT-AUTOCLOSE', () => {
  test.describe.configure({ timeout: 90_000 });

  test('a tribute demand right after End Turn does not take the turn report with it', async ({ page }) => {
    await boot(page, 'off');
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      app.productionPickerGate = false;
      app.sciencePickerGate = false;
      const pid = g.config.playerCivId;
      const from = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian).id;
      if (!g.playerCiv.met.includes(from)) g.playerCiv.met.push(from);
      if (!g.civs[from].met.includes(pid)) g.civs[from].met.push(pid);
      g.playerCiv.gold = Math.max(g.playerCiv.gold, 400);
      const real = g.endTurn.bind(g);
      g.endTurn = (...a: unknown[]) => {
        const r = real(...a);
        // Japan-style audience: queued during the AI phase, shown by afterTurn.
        g.pendingDiplomacy = g.pendingDiplomacy || [];
        g.pendingDiplomacy.push({ id: 90001, turn: g.turn, from, kind: 'demand-tribute', gold: 340, text: 'Pay us 340 gold, or face the consequences.' });
        return r;
      };
      app.doEndTurn();
    });
    const report = page.getByTestId('turn-report');
    const modal = page.getByTestId('diplo-event-modal');
    await expect(modal).toBeVisible({ timeout: 15_000 });
    await expect(report).not.toHaveClass(/hidden/);
    // The player reads the demand for longer than the report's own fade (14 s; 3.5 s quiet).
    await page.waitForTimeout(15_500);
    await expect(modal).toBeVisible();
    await expect(report).not.toHaveClass(/hidden/);
    await page.getByTestId('diplo-event-decline').click();
    // The envoy answers the refusal; Continue closes the audience.
    await page.getByTestId('diplo-event-continue').click();
    await expect(modal).toHaveCount(0);
    // Still there to read after the popup (it gets its reading time again from here).
    await page.waitForTimeout(2_000);
    await expect(report).not.toHaveClass(/hidden/);
    await expect(report).toBeVisible();
  });
});
