import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

/**
 * b215 endgame (QA b183-pre782, T781 → T782): a rival ship landing after the end year gets an
 * informational card that keeps the end-year result (SPACE-LOSS-NO-SCREEN), the Space Race
 * header says the race is over (SPACE-HEADER-STALE) and the HUD countdown chip is the new
 * turn's from the start (SPACE-CHIP-STALE).
 */
const PRE = () => readFileSync('e2e/fixtures/b183-pre782.export.json.gz');
async function endTo782(page: Page): Promise<void> {
  await loadExport(page, PRE(), 781);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.hideOverlay?.();
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'barracks';
    a.productionPickerGate = false; a.sciencePickerGate = false;
    a.doEndTurn();
  });
  await expect.poll(() => page.evaluate(() => (window as any).__epochGame.turn), { timeout: 30_000 }).toBe(782);
}

test('SPACE-CHIP-STALE: the Chinese countdown chip is updated as T782 opens, before the cards clear', async ({ page }) => {
  await loadExport(page, PRE(), 781);
  await expect(page.getByTestId('hud-space')).toContainText(/1\s*t/);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.hideOverlay?.();
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'barracks';
    a.productionPickerGate = false; a.sciencePickerGate = false;
    a.doEndTurn();
  });
  await expect.poll(() => page.evaluate(() => (window as any).__epochGame.turn), { timeout: 30_000 }).toBe(782);
  // The discovery card (Rocketry) is still up; the chip must not read last turn's "1t".
  await page.waitForTimeout(300);
  // Hidden or not while the cards play, the chip must not still hold last turn's "arrives in 1 turn".
  const chip = await page.evaluate(() => { const el = document.querySelector('[data-testid="hud-space"]') as HTMLElement | null; return el ? `${el.title} ${el.textContent}` : ''; });
  expect(chip).not.toMatch(/arrives in 1 turn|\b1\s*t\b/);
});

test('SPACE-LOSS-NO-SCREEN: the post-game landing shows a card; the end-year result stands; one Hall of Fame entry', async ({ page }) => {
  await endTo782(page);
  const card = page.getByTestId('space-arrival-card');
  await expect(card).toBeAttached({ timeout: 30_000 });
  await expect(card).toContainText('The Chinese colony ship reached the Far Star.');
  await expect(card).toContainText('Your game already ended in AD 2020; the final score stands.');
  const st = await page.evaluate(() => { const g = (window as any).__epochGame; return { type: g.victory.type, winner: g.victory.winnerCivId, turn: g.victory.final.turn }; });
  expect(st).toEqual({ type: 'score', winner: 15, turn: 521 });
  const hall = await page.evaluate(() => Object.keys(localStorage).filter((k) => /hall/i.test(k)).map((k) => JSON.parse(localStorage.getItem(k)!)).flat().length);
  expect(hall).toBe(1);
  await page.evaluate(() => { document.querySelectorAll('.menu-deferred').forEach((e) => e.classList.remove('menu-deferred')); (document.querySelector('[data-testid="space-arrival-card-keep"]') as HTMLElement).click(); });
  await expect(card).toHaveCount(0);
});

test('SPACE-HEADER-STALE: the Space Race panel reads "Race over: Chinese arrived T782"', async ({ page }) => {
  await endTo782(page);
  await page.evaluate(() => { const a = (window as any).__epochApp; document.querySelectorAll('.confirm-layer').forEach((e) => e.remove()); a.hideOverlay(); a.showSpaceship(); });
  await expect(page.getByTestId('space-modal')).toContainText('Race over: Chinese arrived T782');
});
