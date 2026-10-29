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

test('SILENT-SHRINK + SHRINK-FOG (b225): a rival shrink line is on the report only with an embassy or the city in view', async ({ page }) => {
  await loadExport(page, readFileSync(SAVE), 555);
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    const pid = g.config.playerCivId;
    const line = g.logEntries.find((e: any) => /Pisae built Engineers \(size 4 → 3\)/.test(e.text));
    if (!line) return null;
    const city = g.cities.find((c: any) => c.name === 'Pisae');
    const tile = g.map.tiles[city.y][city.x];
    const owner = city.civId;
    const emb0 = [...g.playerCiv.embassies];
    const vis0 = { ...(tile.visible ?? {}) };
    const show = () => {
      a.hideOverlay?.();
      a.showTurnReport(g.logEntries.filter((e: any) => e.turn === 555), 555);
      return (document.querySelector('[data-testid="turn-report"]') as HTMLElement).innerText.includes('Pisae built Engineers (size 4 → 3)');
    };
    // Fogged: no embassy, not seen then, not in view now.
    const seen0 = line.seen;
    delete line.seen;
    g.playerCiv.embassies = emb0.filter((c: number) => c !== owner);
    tile.visible = { ...vis0, [pid]: false };
    const fogged = show();
    // Embassy only.
    g.playerCiv.embassies = [...g.playerCiv.embassies, owner];
    const embassy = show();
    // In view only.
    g.playerCiv.embassies = emb0.filter((c: number) => c !== owner);
    line.seen = true;
    const visible = show();
    g.playerCiv.embassies = emb0; tile.visible = vis0; if (seen0) line.seen = seen0; else delete line.seen;
    return { fogged, embassy, visible };
  });
  expect(r).toEqual({ fogged: false, embassy: true, visible: true });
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
