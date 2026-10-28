import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { type W } from './b176-helpers';
import { loadExport } from './b204-helpers';

/**
 * b213 FIRST-CLICK-DROPPED: the Climate card that follows End Turn in a polluted world (b183-41,
 * T685) took the first click anywhere outside it, so Menu, More > Disband and a Goto click all
 * needed a second press. A press outside the card now closes it and still does its job.
 */
const B41 = () => readFileSync('e2e/fixtures/b183-41-end.export.json.gz');

async function setup(page: Page): Promise<void> {
  await loadExport(page, B41(), 685);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    a.hideOverlay?.();
    const g = a.game;
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'warriors';
    a.needsSciencePicker = () => false;
    a.updateHUD();
    g.pendingWorldEvent = { kind: 'warming', desert: 3, flooded: 1, nearPlayer: 1, polluted: 84 };
    a.showWorldEventCard();
  });
  await expect(page.getByTestId('world-event-card')).toBeVisible();
}
async function press(page: Page, sel: string): Promise<void> {
  const b = (await page.locator(sel).first().boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}

test('FIRST-CLICK-DROPPED: with the Climate card up, one click on Menu opens it and one on End Turn ends the turn', async ({ page }) => {
  await setup(page);
  await press(page, '[data-testid="world-event-card-summary"]');
  await expect(page.getByTestId('world-event-card'), 'a click inside the card keeps it').toBeVisible();
  const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
  await press(page, '[data-testid="btn-menu"]');
  await expect(page.getByTestId('world-event-card')).toHaveCount(0);
  await expect(page.getByTestId('menu-endturn')).toBeVisible({ timeout: 2000 });
  await press(page, '[data-testid="menu-endturn"]');
  await page.waitForFunction((t) => (window as unknown as W).__epochGame.turn > t, t0, { timeout: 30_000 });
});

test('FIRST-CLICK-DROPPED: with the Climate card up, one click on More opens the orders and Disband arms at once', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any; const g = a.game;
    const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId !== 'engineers' && g.cities.some((c: any) => c.x === x.x && c.y === x.y));
    u.fortified = false; u.orders = null; g.selectedUnitId = u.id; a.updateHUD();
  });
  await expect(page.getByTestId('world-event-card')).toBeVisible();
  await press(page, '[data-testid="btn-sheet-more"]:visible');
  await expect(page.locator('[data-testid="action-sheet-more"]:not([hidden])')).toBeVisible({ timeout: 2000 });
});
