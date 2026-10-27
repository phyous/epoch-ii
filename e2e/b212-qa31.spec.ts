import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

type W = { __epochApp?: unknown };
const SAVE = 'e2e/fixtures/b183-31-end.export.json.gz';

test('TAX-SHIFT-TOAST: the Science screen slider, driven by keys, toasts every tax move (60→50→60)', async ({ page }) => {
  await loadExport(page, readFileSync(SAVE), 555);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); a.showTech(); });
  const sci = page.getByTestId('sci-rate');
  await expect(sci).toBeVisible();
  const before = Number(await sci.inputValue());
  await sci.focus();
  await page.keyboard.press('ArrowRight');
  expect(Number(await sci.inputValue())).toBe(before + 1);
  await expect(page.getByText(/Tax falls to \d+%/).first()).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText(/Tax rises to \d+%/).first()).toBeVisible();
});

test('SILENT-SHRINK: a seen rival city losing population to an Engineers build is in the turn report (Pisae 4 → 3, T555)', async ({ page }) => {
  await loadExport(page, readFileSync(SAVE), 555);
  const text = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    const line = g.logEntries.find((e: any) => /Pisae built Engineers \(size 4 → 3\)/.test(e.text));
    if (!line || !g.logEntryVisible(line)) return 'no visible log line';
    a.hideOverlay?.();
    a.showTurnReport(g.logEntries.filter((e: any) => e.turn === 555), 555);
    return (document.querySelector('[data-testid="turn-report"]') as HTMLElement).innerText;
  });
  expect(text).toContain('Pisae built Engineers (size 4 → 3)');
});

test('PROD-PROMPT-REPEATS: Antium put off with Later is not asked again at the next turn start', async ({ page }) => {
  await loadExport(page, readFileSync(SAVE), 555);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); a.maybeShowProductionPicker(true); });
  await expect(page.getByText(/Antium .*What shall we (build next|produce)\?/).first()).toBeVisible();
  await page.getByTestId('production-later').click();
  const reopened = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const out: boolean[] = [];
    for (let i = 0; i < 3; i++) { a.game.turn++; out.push(!!a.maybeShowProductionPicker(true)); }
    return out;
  });
  expect(reopened).toEqual([false, false, false]);
  // Still reachable on demand, and the city still counts as idle.
  expect(await page.evaluate(() => ((window as unknown as W).__epochApp as any).game.cities.find((c: any) => c.name === 'Antium').production)).toBeNull();
});

test('PROMPT-CLOSES-MENU: a turn-start production prompt waits for the open menu, then shows', async ({ page }) => {
  await loadExport(page, readFileSync(SAVE), 555);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); });
  await page.getByTestId('btn-menu').click();
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).maybeShowProductionPicker(true));
  await page.waitForTimeout(300);
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('production-later')).toBeHidden();
  await page.getByTestId('btn-menu').click();
  await expect(page.getByTestId('production-later')).toBeVisible();
});

test('UPKEEP-LINE-REPEATS: a city\'s "spends all N shields" line is said once, not every turn', async ({ page }) => {
  await loadExport(page, readFileSync(SAVE), 555);
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const pick = () => a.foresightWarnings({ throttle: true }).map((w: any) => w.text).filter((t: string) => /spends all/.test(t));
    const first = pick();
    a.game.turn++;
    const second = pick();
    a.game.turn++;
    return { first, second, third: pick() };
  });
  expect(r.first.length).toBeGreaterThan(0);
  expect(r.second).toEqual([]);
  expect(r.third).toEqual([]);
});
