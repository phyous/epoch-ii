import { test, expect } from '@playwright/test';
import { aiSpyAct } from '../src/game/aiSpy';
import { headless, tiny, type W } from './b176-helpers';
import { loadOn167 } from './b204-helpers';

/** b204: post-game score agreement, logged AI poisoning, production Later, Hall of Fame in the menu. */

test('SCORE-MISMATCH-POSTGAME: the Score tab row and total both read the frozen final score', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loadOn167(page, (d) => {
    const p = d.config.playerCivId;
    d.civs[p].score = 131;
    d.victory = {
      type: 'science', winnerCivId: 10, message: 'The Indians reached Alpha Centauri.',
      final: { score: 50, rating: 12, title: 'Chieftain', breakdown: [], conquestBonus: 0, turn: 304, year: d.year },
    };
    d.continuedAfterVictory = true;
  });
  await page.evaluate(() => (window as any).__epochApp.showAdvisors('score'));
  await expect(page.getByTestId('score-total')).toHaveText('50');
  await expect(page.getByTestId('score-rival-0')).toContainText('50');
  await expect(page.getByTestId('score-rival-0')).not.toContainText('131');
  expect(await page.evaluate(() => (window as unknown as W).__epochGame.civs[0]!.score)).toBe(50);
});

test('RAVENNA-SHRINK-UNEXPLAINED: an AI poisoning a player city logs the shrink', () => {
  const { g, p, e } = headless();
  const city = g.cities.find((c) => c.civId === p)!;
  const lines: string[] = [];
  const orig = g.log.bind(g);
  (g as any).log = (t: string, ...rest: any[]) => { lines.push(t); return (orig as any)(t, ...rest); };
  let shrank = 0;
  for (let i = 0; i < 60 && !shrank; i++) {
    city.size = 5;
    const u = g.spawnUnit(e, 'agent', city.x, city.y);
    aiSpyAct(g, u, city, 'poison');
    if (city.size < 5) shrank = city.size;
  }
  expect(shrank).toBeGreaterThan(0);
  expect(lines.some((l) => /poisoned the water supply of .*size \d/.test(l))).toBe(true);
});

test('CITY-PROMPT-NO-LATER: the what-next production prompt offers Later', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page);
  await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame; const p = g.config.playerCivId;
    const c = g.cities.find((x) => x.civId === p)!;
    (c as any).production = null; (c as any).productionId = null;
    (window as any).__epochApp.showProductionPicker();
  });
  const later = page.getByTestId('production-later');
  await expect(later).toBeVisible();
  await later.click();
  await expect(later).toHaveCount(0);
});

test('HOF-NOT-IN-MENU: the in-game World menu opens the Hall of Fame', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page);
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('menu-hof').click();
  await expect(page.getByTestId('hof-modal')).toBeVisible();
});
