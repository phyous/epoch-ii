import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
import { tiny, type W } from './b176-helpers';

test.describe('b218', () => {
  test('TILE-TAKEBACK-DOUBLE-LINE: a tile moving between our cities logs one line', async ({ page }) => {
    await loadExport(page, readFileSync('e2e/fixtures/b183-29b-t531.export.json.gz'), 531);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame as any;
      const p = g.config.playerCivId;
      const mine = g.cities.filter((c: any) => c.civId === p);
      const from = mine[0];
      const to = mine[1];
      const k = `${from.x + 1},${from.y}`;
      g.sharedTileOwners = () => new Map([[k, to.id]]);
      g.loggedTileMoves = new Set();
      const before = new Set(g.logEntries);
      g.logSharedTileMoves(p, new Map([[k, from.id]]));
      return { fn: typeof g.logSharedTileMoves, two: from.id !== to.id, lines: g.logEntries.filter((e: any) => !before.has(e)).map((e: any) => e.text) };
    });
    expect(r.two, JSON.stringify(r)).toBe(true);
    expect(r.lines.length, JSON.stringify(r)).toBe(1);
    expect(r.lines[0]).toMatch(/now works the .* tile .* worked\./);
  });

  test('PEACE-REFUSAL-NO-REASONS: Mao refuses peace with his mood and its causes', async ({ page }) => {
    await loadExport(page, readFileSync('e2e/fixtures/qa183-t561.export.json.gz'), 561);
    await page.evaluate(() => {
      const a = (window as any).__epochApp;
      document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
      a.hideOverlay?.();
      a.game.pendingDiplomacy = [];
      a.showDiploMeeting(2);
    });
    await page.getByTestId('dm-peace').click();
    await page.getByTestId('dm-primary').click();
    const speech = page.getByTestId('dm-speech');
    await expect(speech).toContainText('Our mood toward you is');
    await expect(speech).toContainText('not ready for a lasting treaty');
  });

  test('MISSING-STARVE-LINE: the shrink line carries the starvation it ends', async ({ page }) => {
    test.setTimeout(300_000);
    await loadExport(page, readFileSync('e2e/fixtures/b183-29b-t531.export.json.gz'), 531);
    let line = '';
    for (let i = 0; i < 10 && !line; i++) {
      const t = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
      await page.evaluate(() => {
        const a = (window as any).__epochApp;
        const g = a.game;
        document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
        a.hideOverlay?.();
        for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'barracks';
        g.playerProductionIdleQueue = [];
        g.pendingPrompts = [];
        a.productionPickerGate = false;
        a.sciencePickerGate = false;
        a.doEndTurn();
      });
      await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn), { timeout: 60_000 }).toBe(t + 1);
      line = await page.evaluate(() => (window as any).__epochGame.logEntries.filter((e: any) => e.turn > 531).map((e: any) => e.text).find((s: string) => / starved to size \d+/.test(s)) ?? '');
    }
    expect(line).toMatch(/starved to size \d+ \(it was short \d+ food\/turn; (now fed|still short \d+ food\/turn( — [^)]*)?)\)\./);
  });
});
