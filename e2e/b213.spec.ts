import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

/** b213: End Turn and the Later hold, prompts over the menu, starvation warnings in the Log, Science Later. */
type W = { __epochApp?: unknown };
const B32 = () => readFileSync('e2e/fixtures/b183-32-end.export.json.gz');

/** Record every production prompt lead the page shows. */
async function watchPrompts(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const w = window as any;
    w.__leads = [];
    new MutationObserver(() => {
      const el = document.querySelector('[data-testid="production-picker"] .science-picker-lead, [data-testid="production-picker"] [data-testid="production-picker-lead"]') as HTMLElement | null;
      const t = (document.querySelector('[data-testid="production-picker"]') as HTMLElement | null)?.innerText.match(/[A-Z][a-z]+ (finished [^.]+\.|is idle\.) What shall we [a-z ]+\?/)?.[0] ?? el?.innerText;
      if (t && w.__leads[w.__leads.length - 1] !== t) w.__leads.push(t);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
}

test('END-TURN-PROMPT-HOLD: Menu > End Turn asks an idle city once, never re-asks one put off with Later, and ends the turn', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await watchPrompts(page);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); a.maybeShowProductionPicker(true); });
  await expect(page.getByText(/Antium .*What shall we/).first()).toBeVisible();
  await page.getByTestId('production-later').click();
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).menuEndTurn());
  // Athens (not yet asked) is asked once …
  await expect(page.getByText(/Athens .*What shall we/).first()).toBeVisible();
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).beginProductionFromPicker('coinage'));
  // … then the turn ends, Antium is not asked again.
  await page.waitForFunction(() => (window as any).__epochGame.turn === 566, null, { timeout: 30_000 });
  const leads: string[] = await page.evaluate(() => (window as any).__leads);
  expect(leads.filter((l) => /^Antium/.test(l)).length, leads.join(' | ')).toBe(1);
});

test('END-TURN-PROMPT-LATER: answering End Turn\'s prompt with Later ends the turn', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); a.menuEndTurn(); });
  for (let i = 0; i < 4; i++) {
    const later = page.getByTestId('production-later');
    if (!(await later.isVisible().catch(() => false))) break;
    await later.click();
    await page.waitForTimeout(150);
  }
  await page.waitForFunction(() => (window as any).__epochGame.turn === 566, null, { timeout: 30_000 });
});

test('PROMPT-OVER-MENU: no production prompt path opens over the open menu; it shows once the menu closes', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); });
  await page.getByTestId('btn-menu').click();
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  // The End-Turn / mid-turn paths call it with no arguments.
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).maybeShowProductionPicker());
  await page.waitForTimeout(300);
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('production-later')).toBeHidden();
  await page.getByTestId('btn-menu').click();
  await expect(page.getByTestId('production-later')).toBeVisible();
});

test('STARVE-WARN-LOGGED: a blocked-tile starvation warning is in the Log once per city, again only when it changes', async ({ page }) => {
  test.setTimeout(180_000);
  await loadExport(page, readFileSync('e2e/fixtures/qa176-end.export.json.gz'), 525);
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    for (let i = 0; i < 8; i++) g.endTurn();
    const warned: string[] = [];
    for (let i = 0; i < 4; i++) {
      if (i) g.turn++;
      for (const w of a.foresightWarnings({ throttle: true })) if (/is starving.*blocked/.test(w.text)) warned.push(w.text);
    }
    const logged = g.logEntries.filter((e: any) => /is starving.*blocked/.test(e.text)).map((e: any) => `${e.turn} ${e.text}`);
    return { warned, logged };
  });
  expect(r.warned.length).toBeGreaterThan(0);
  for (const w of new Set(r.warned)) expect(r.logged.filter((l: string) => l.endsWith(w)).length, JSON.stringify(r)).toBe(1);
});

test('LOG-TURN-566: after End Turn from T565, the new turn\'s report lines and warnings have a Log section', async ({ page }) => {
  test.setTimeout(180_000);
  await loadExport(page, B32(), 565);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); a.menuEndTurn(); });
  for (let i = 0; i < 4; i++) {
    const later = page.getByTestId('production-later');
    if (!(await later.isVisible().catch(() => false))) break;
    await later.click();
    await page.waitForTimeout(150);
  }
  await page.waitForFunction(() => (window as any).__epochGame.turn === 566, null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    const warn = a.foresightWarnings().map((w: any) => w.text);
    return { warn, t566: g.logEntries.filter((e: any) => e.turn === 566).map((e: any) => e.text) };
  });
  expect(r.warn.length, JSON.stringify(r)).toBeGreaterThan(0);
  for (const w of r.warn) if (/is starving|spends all/.test(w)) expect(r.t566, JSON.stringify(r)).toContain(w);
  expect(r.t566.length).toBeGreaterThan(0);
});

test('SCIENCE-PICKER-LATER: the new-advance research prompt has Later, which closes it', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); a.game.playerCiv.researching = null; a.maybeShowSciencePicker('chivalry'); });
  await expect(page.getByTestId('science-picker')).toBeVisible();
  await page.getByTestId('science-later').click();
  await expect(page.getByTestId('science-picker')).toBeHidden();
});
