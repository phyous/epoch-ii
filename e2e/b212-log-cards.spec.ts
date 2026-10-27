import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { loadExport } from './b204-helpers';

/** LOG-DROP-ON-ENDTURN-CARDS (b212): End Turn pressed while the turn's cards play, turn after turn, keeps every turn's Log lines. */
test('LOG-DROP-ON-ENDTURN-CARDS: End Turn during the cards for several turns keeps each turn in the Log', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => { (window as any).__epochMoments = 'full'; });
  await loadExport(page, readFileSync('e2e/fixtures/qa176-end.export.json.gz'), 525);
  await page.evaluate(() => { const a = (window as any).__epochApp; a.hideOverlay?.(); a.needsSciencePicker = () => false; for (const u of a.game.units) if (u.civId === a.game.config.playerCivId) u.fortified = true; a.updateHUD(); });
  const seen: Record<number, string[]> = {};
  const snap = () => page.evaluate(() => { const g = (window as any).__epochGame; const o: Record<number, string[]> = {}; for (const e of g.logEntries) if (e.turn >= 526 && g.logEntryVisible(e)) (o[e.turn] ??= []).push(e.text); return { turn: g.turn, o }; });
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => (window as any).__epochApp.menuEndTurn());
    await page.waitForTimeout(900);
    await page.evaluate(() => (window as any).__epochApp.menuEndTurn()); // pressed while the cards play
    await page.waitForTimeout(2500);
    const s = await snap();
    for (const [t, l] of Object.entries(s.o)) seen[+t] = [...new Set([...(seen[+t] ?? []), ...l])];
  }
  const end = await page.evaluate(() => {
    const a = (window as any).__epochApp; a.showAdvisors('log');
    return { turn: a.game.turn, heads: [...document.querySelectorAll('.log-turn-head')].map((h) => h.textContent), rows: [...document.querySelectorAll('[data-testid="log-row"] .log-text')].map((x) => x.textContent) };
  });
  expect(end.turn).toBeGreaterThanOrEqual(529);
  expect(Object.keys(seen).length).toBeGreaterThan(2);
  for (const [t, lines] of Object.entries(seen)) {
    expect(end.heads, `turn ${t}`).toContain(`Turn ${t}`);
    for (const l of lines) expect(end.rows, `turn ${t}: ${l}`).toContain(l);
  }
  // Each turn that played a report has a section (T527's pollution line was report-only).
  expect(end.heads).toContain('Turn 527');
});
