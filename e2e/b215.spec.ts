import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

/**
 * b215: the climate card never opens over the menu opened from under the research picker
 * (POPUP-OVER-MENU), a turn is only quiet when nothing was logged and nothing stands
 * (QUIET-YEAR-WITH-WARNING), the idle reminder counts from Later per city (IDLE-CITY-REMINDER)
 * and the End turn pill stays at a research gate (RESEARCH-GATE-PILL).
 */
const QA = () => readFileSync('e2e/fixtures/qa180-end.export.json.gz');
async function base(page: Page): Promise<void> {
  await loadExport(page, QA(), 771);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.hideOverlay?.();
    document.querySelectorAll('[data-testid="world-event-card"]').forEach((e) => e.remove());
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'barracks';
    a.updateHUD();
  });
}
async function press(page: Page, sel: string): Promise<void> {
  const b = (await page.locator(sel).first().boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}
const warming = { kind: 'warming', desert: 3, flooded: 6, nearPlayer: 4, polluted: 97 };

test.describe('POPUP-OVER-MENU', () => {
  for (const when of ['after'] as string[]) {
    test(`T764: picker open, ☰ pressed, climate card raised ${when} the press waits for the menu`, async ({ page }) => {
      await base(page);
      await page.evaluate(() => { const a = (window as any).__epochApp; a.game.playerCiv.researching = null; a.maybeShowSciencePicker('radio'); });
      await expect(page.getByTestId('science-picker')).toBeVisible();
      const raise = (ev: object) => page.evaluate((e) => { const a = (window as any).__epochApp; a.game.pendingWorldEvent = e; a.showWorldEventCard(); }, ev);
      if (when === 'before') await raise(warming);
      await press(page, '[data-testid="btn-menu"]');
      if (when === 'after') { await page.waitForTimeout(100); await raise(warming); }
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => (window as any).__epochApp.menuIsOpen())).toBe(true);
      await expect(page.getByTestId('world-event-card-ok')).toBeHidden();
      await press(page, '[data-testid="btn-menu"]');
      await expect.poll(() => page.evaluate(() => (window as any).__epochApp.menuIsOpen())).toBe(false);
      // Raised after the press it waited and shows now; raised before, the ☰ press outside it
      // dismissed it (FIRST-CLICK-DROPPED, b213). Either way it never sat over the menu.
      if (when === 'after') await expect(page.getByTestId('world-event-card-ok')).toBeVisible();
    });
  }
});

test.describe('QUIET-YEAR-WITH-WARNING', () => {
  const report = (page: Page, setup: string) =>
    page.evaluate((src) => {
      const a = (window as any).__epochApp; const g = a.game;
      a.foresightWarnings = () => [];
      // eslint-disable-next-line no-new-func
      const entries = new Function('a', 'g', src)(a, g) ?? [];
      a.showTurnReport(entries, g.turn);
      return document.querySelector('[data-testid="turn-report"]')!.textContent ?? '';
    }, setup);
  test('a rival discovery and space part logged this turn are reported, not "A quiet year"', async ({ page }) => {
    await base(page);
    const t = await report(page, `
      const es = [{ turn: g.turn, text: 'Peking built a Space Truss (ship: 7 truss / 1 drive / 3 module).', kind: 'city', x: 2, y: 19, cityId: 2, civIds: [2] }];
      g.logEntries.push(...es); return es;`);
    expect(t).not.toMatch(/A quiet year/);
    expect(t).toMatch(/Space Truss|Advanced Flight/);
  });
  test('an idle city (left with Later) is not a quiet year', async ({ page }) => {
    await base(page);
    const t = await report(page, `const c = g.cities.find((x) => x.civId === g.config.playerCivId && x.name === 'Pompeii') || g.cities.find((x) => x.civId === g.config.playerCivId); c.production = null; a.prodDeferredTurn.set(c.id, g.turn - 1); return [];`);
    expect(t).not.toMatch(/A quiet year/);
    expect(t).toMatch(/is idle: choose production|Idle: .* nothing in production/);
  });
  test('a standing advisor warning (no spare shields) is not a quiet year', async ({ page }) => {
    await base(page);
    const t = await report(page, `return [];`);
    // the T771 save has cities making no spare shields
    expect(t).not.toMatch(/A quiet year/);
    expect(t).toMatch(/no spare shields/);
  });
});

test('IDLE-CITY-REMINDER (b230 R1: every turn after Later, per city)', async ({ page }) => {
  await base(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const mine = g.cities.filter((x: any) => x.civId === g.config.playerCivId);
    const c = mine[0];
    c.production = null;
    a.prodDeferredTurn.set(c.id, 756);
    a.idleSince.set?.(c.id, 756);
    // a warning stands so the idle city is not shown as the "not quiet" fallback
    a.foresightWarnings = () => [{ text: 'Something stands.' }];
    const out: Record<number, boolean> = {};
    for (const t of [757, 760, 761, 765, 766]) {
      a.showTurnReport([], t);
      out[t] = / is idle: choose production/.test(document.querySelector('[data-testid="turn-report"]')!.textContent ?? '');
    }
    return out;
  });
  expect(r).toEqual({ 757: true, 760: true, 761: true, 765: true, 766: true });
});

test('RESEARCH-GATE-PILL: the End turn pill stays at a research gate and says Choose research first', async ({ page }) => {
  await base(page);
  const t0 = await page.evaluate(() => { const a = (window as any).__epochApp; a.game.playerCiv.researching = null; a.hideOverlay(); a.updateHUD(); a.syncEndTurnToast(); return a.game.turn; });
  const pill = page.getByTestId('btn-endturn-anyway');
  await expect(pill).toBeVisible();
  await press(page, '[data-testid="btn-endturn-anyway"]');
  await expect(page.getByText(/Choose research first/).first()).toBeVisible({ timeout: 3000 });
  await expect(page.getByTestId('science-picker')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__epochGame.turn)).toBe(t0);
});
