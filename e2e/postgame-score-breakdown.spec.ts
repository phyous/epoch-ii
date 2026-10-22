import { test, expect, type Page } from '@playwright/test';
import { asMainGame } from './b176-helpers';

/**
 * POSTGAME-SCORE-BREAKDOWN-EMPTY (b175, an AI space-race defeat): the end screen's
 * "Score breakdown" heading had nothing under it (a collapsed <details> with no marker).
 * The Civ II score lines are now always shown under it and add up to the final score, on
 * victory, defeat and elimination.
 * Plus the science-defeat Lows:
 *  - SPACE-DEFEAT-TEXT: losing the space race does not say "Your civilization has fallen."
 *    (nor "Science Victory!" under a Defeat heading);
 *  - SPACE-COUNTDOWN-STALE-AFTER-ARRIVAL: the top bar drops the ship that landed at once;
 *  - SPACE-DEFEAT-NO-FINAL-SAVE: the finished game is autosaved once (elimination too).
 */
type W = Window & { __epochGame: any; __epochApp: any; __epochSaveStore: any };

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('psb-primed')) return;
    sessionStorage.setItem('psb-primed', '1');
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

/** The table is on screen (not folded away), and its lines add up to the final score. */
async function expectBreakdown(page: Page): Promise<void> {
  const table = page.locator('[data-testid="end-score-details"] [data-testid="score-table"]');
  await table.scrollIntoViewIfNeeded();
  await expect(table).toBeVisible();
  const rows = table.locator('tbody [data-testid^="score-row-"]');
  expect(await rows.count()).toBeGreaterThanOrEqual(7);
  for (const key of ['citizens', 'wonders', 'future', 'peace', 'pollution', 'space', 'barbarians']) {
    await expect(table.getByTestId(`score-row-${key}`)).toBeVisible();
  }
  const pts = await rows.locator('.score-pts').allTextContents();
  const sum = pts.reduce((a, t) => a + Number(t.replace('+', '')), 0);
  const final = Number(await page.getByTestId('end-final-score').textContent());
  expect(Number(await table.getByTestId('score-total').textContent())).toBe(final);
  expect(sum).toBe(final);
  // The known techs are named next to Future Technology (only Future Tech scores in Civ II).
  await expect(table.getByTestId('score-row-future')).toContainText(/\d+ techs? known/);
}

test.describe('POSTGAME-SCORE-BREAKDOWN-EMPTY + science defeat', () => {
  test('an AI colony ship landing: breakdown shown, science-defeat wording, countdown cleared, final autosave', async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page);
    await asMainGame(page);
    const s = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId !== pid && c.civId !== 19);
      if (!cap.buildings.includes('palace')) cap.buildings.push('palace');
      const civ = g.civs[cap.civId];
      civ.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn - 5, arrivalTurn: g.turn + 1, successAtLaunch: 1, launchCityId: cap.id };
      if (!g.playerCiv.met.includes(civ.id)) g.playerCiv.met.push(civ.id);
      // Our own ship, still two turns out after theirs lands: the countdown moves on to it.
      const mine = g.cities.find((c: any) => c.civId === pid);
      if (!mine.buildings.includes('palace')) mine.buildings.push('palace');
      g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn - 2, arrivalTurn: g.turn + 3, successAtLaunch: 1, launchCityId: mine.id };
      w.__epochApp.updateHUD();
      return { rival: civ.id as number, name: civ.name ?? '', chip: document.querySelector('[data-testid="hud-space"]')!.textContent ?? '', turn: g.turn as number };
    });
    expect(s.chip).toMatch(/1t\s*\+1/);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.movesLeft = 0;
      w.__epochApp.doEndTurnNow();
    });
    await expect(page.getByTestId('defeat-screen')).toBeVisible({ timeout: 60_000 });
    const v = await page.evaluate(() => (window as unknown as W).__epochGame.victory);
    expect(v.type).toBe('science');
    expect(v.winnerCivId).toBe(s.rival);

    await expectBreakdown(page);

    // SPACE-DEFEAT-TEXT
    const lead = page.getByTestId('victory-message');
    await expect(lead).toContainText('colony ship reached the Far Star first');
    await expect(lead).toContainText('The space race is lost.');
    await expect(lead).not.toContainText('Science Victory');
    await expect(page.getByTestId('endgame-orders')).toHaveText('Defeat');
    const line = page.getByTestId('endgame-orders-text');
    await expect(line).toContainText('won the space race');
    await expect(line).toContainText(/Your \d+ cit(y|ies) still stand/);
    await expect(line).not.toContainText('fallen');

    // SPACE-COUNTDOWN-STALE-AFTER-ARRIVAL: the landed ship is gone; ours is next.
    const chip = page.getByTestId('hud-space');
    await expect(chip).not.toContainText(/\+1/);
    await expect(chip).toContainText(/Our ship\s*2t/);
    expect(await chip.getAttribute('title')).not.toContain('arrives in 0 turns');

    // SPACE-DEFEAT-NO-FINAL-SAVE: one autosave of the finished game.
    const saved = await page.evaluate(() => {
      const st = (window as unknown as W).__epochSaveStore;
      const autos = (st.listSaves() as { key: string; kind: string; turn: number; date: number }[]).filter((m) => m.kind === 'auto').sort((a, b) => b.date - a.date);
      const data = autos[0] ? (st.readSlot(autos[0].key) as { victory?: { type: string; finalSaved?: string }; turn: number }) : null;
      return { n: autos.length, turn: data?.turn, victory: data?.victory?.type, finalSaved: data?.victory?.finalSaved };
    });
    expect(saved).toEqual({ n: 1, turn: s.turn + 1, victory: 'science', finalSaved: 'result' });
    // Shown again (reload, or a re-render): no further autosave.
    await page.evaluate(() => (window as unknown as W).__epochApp.showEndScreen());
    expect(await page.evaluate(() => ((window as unknown as W).__epochSaveStore.listSaves() as { kind: string }[]).filter((m) => m.kind === 'auto').length)).toBe(1);
  });

  test('victory and elimination screens show the breakdown too; elimination autosaves its final state once', async ({ page }) => {
    await boot(page);
    await asMainGame(page);
    // A time victory for the player.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.updateCivScores();
      g.victory = { type: 'score', winnerCivId: g.config.playerCivId, message: 'Time has run out. You lead history.' };
      g.finalScore();
      w.__epochApp.showEndScreen();
    });
    await expect(page.getByTestId('victory-screen')).toBeVisible();
    await expectBreakdown(page);

    // A rival's time victory, played on, then the player falls: Eliminated.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      g.victory = { type: 'score', winnerCivId: rival.id, message: 'Time has run out. They lead history.' };
      g.finalScore();
      g.continuedAfterVictory = true;
      g.playerEliminated = { turn: g.turn, year: g.year };
      w.__epochApp.showEndScreen();
    });
    await expect(page.locator('[data-testid="defeat-screen"][data-eliminated="1"]')).toBeVisible();
    await expectBreakdown(page);
    const autos = await page.evaluate(() => {
      const w = window as unknown as W;
      const st = w.__epochSaveStore;
      return {
        n: (st.listSaves() as { kind: string }[]).filter((m) => m.kind === 'auto').length,
        finalSaved: w.__epochGame.victory.finalSaved,
      };
    });
    // One for the victory screen, one for the elimination.
    expect(autos).toEqual({ n: 2, finalSaved: 'eliminated' });
  });
});
