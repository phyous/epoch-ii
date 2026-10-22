import { test, expect } from '@playwright/test';
import { tiny } from './b176-helpers';

// CEASEFIRE-NO-X (b180): an AI offer with a real choice has no ✕; Esc and the backdrop do not
// answer it either — the player picks (Civ II). Offers with a single answer keep their ✕.
for (const kind of ['offer-ceasefire', 'offer-peace', 'propose-alliance', 'offer-surrender', 'demand-tribute'] as const) {
  test(`CEASEFIRE-NO-X: ${kind} has no ✕; Esc and the backdrop leave it open`, async ({ page }) => {
    await tiny(page);
    await page.evaluate((k) => {
      const w = window as any;
      if (k === 'offer-surrender' || k === 'offer-ceasefire') {
        const g = w.__epochGame; const p = g.config.playerCivId;
        const foe = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian).id;
        for (const [a, b] of [[p, foe], [foe, p]]) { const civ = g.civs[a]; if (!civ.met.includes(b)) civ.met.push(b); if (!civ.atWar.includes(b)) civ.atWar.push(b); }
      }
      w.__epochApp.debugDiploEvent(k);
    }, kind);
    const modal = page.getByTestId('diplo-event-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute('data-kind', kind);
    await expect(page.getByTestId('diplo-event-x')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.mouse.click(4, 4);
    await page.waitForTimeout(300);
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('diplo-event-decline')).toBeVisible();
    await expect(page.getByTestId('de-speech')).toContainText('“');
  });
}

test('CEASEFIRE-NO-X: a declaration of war (one answer) keeps its ✕', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => (window as any).__epochApp.debugDiploEvent('declare-war'));
  await expect(page.getByTestId('diplo-event-x')).toBeVisible();
});
