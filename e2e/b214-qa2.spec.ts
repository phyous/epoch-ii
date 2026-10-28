import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

/**
 * b214 QA round 2: every turn has a Log header (LOG-SKIPS-QUIET-TURNS), a standing warning is
 * not "a quiet year" (QUIET-WITH-WARNING), Begin on a 0-shield city warns (ZERO-SHIELD-BEGIN),
 * last turn's notices leave (STALE-TOASTS), a cold refusal says why (DISTRUST-REASON) and idle
 * cities get a gentle reminder (IDLE-CITY-REMINDER).
 */
const B32 = () => readFileSync('e2e/fixtures/b183-32-end.export.json.gz');
async function base(page: Page): Promise<void> {
  await loadExport(page, B32(), 565);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.hideOverlay?.();
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'warriors';
    a.updateHUD();
  });
}

test('LOG-SKIPS-QUIET-TURNS: a turn with no entries still gets its header', async ({ page }) => {
  await base(page);
  const heads = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid);
    g.logEntries = [
      { turn: g.turn - 4, text: 'Old line A', kind: 'city', cityId: c.id, civIds: [pid] },
      { turn: g.turn - 1, text: 'Caesarea warning', kind: 'city', cityId: c.id, civIds: [pid] },
      { turn: g.turn, text: 'Now line', kind: 'city', cityId: c.id, civIds: [pid] },
    ];
    a.showAdvisors('log');
    return [...document.querySelectorAll('[data-testid="log-view"] .log-turn-head')].map((h) => h.textContent);
  });
  const t = await page.evaluate(() => (window as any).__epochGame.turn as number);
  expect(heads).toEqual([`Turn ${t}`, `Turn ${t - 1}`, `Turn ${t - 2}`, `Turn ${t - 3}`, `Turn ${t - 4}`]);
  await expect(page.getByTestId('log-quiet')).toHaveCount(2);
});

test('QUIET-WITH-WARNING: a report with a warning still standing is not "A quiet year"', async ({ page }) => {
  await base(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp;
    // Shown in an earlier report: the throttled call no longer repeats it, but it still stands.
    a.foresightWarnings = (o: any = {}) => (o.throttle ? [] : [{ text: 'Caesarea spends all its shields on unit support.' }]);
    a.showTurnReport([], a.game.turn);
    const el = document.querySelector('[data-testid="turn-report"]')!;
    return el.textContent ?? '';
  });
  expect(r).not.toMatch(/A quiet year/);
  expect(r).toMatch(/Caesarea spends all its shields/);
});

test('ZERO-SHIELD-BEGIN: Begin Production in a 0-shield city warns it will never finish', async ({ page }) => {
  await base(page);
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
    c.production = null;
    a.zeroShieldReason = () => '0 shields after unit support — every build shows ∞. Fix: disband or rehome one of them.';
    a.productionPickerCityId = c.id;
    for (const id of ['barracks', 'granary', 'temple', 'library', 'marketplace', 'courthouse', 'city_walls', 'harbour', 'aqueduct', 'colosseum']) {
      a.beginProductionFromPicker(id);
      if (c.production) break;
    }
    if (!c.production) throw new Error('nothing began');
  });
  await expect(page.getByTestId('ui-toast')).toContainText(/never finish.*rehome/i);
});

test('STALE-TOASTS: last turn\'s notices are gone when the next turn opens', async ({ page }) => {
  await base(page);
  const n = await page.evaluate(() => {
    const a = (window as any).__epochApp; const t = a.game.turn;
    a.notifs.push({ id: 'old-1', kind: 'info', text: 'Old news from last turn', turn: t - 1 });
    a.notifs.newTurn(t);
    return a.notifs.items.filter((o: any) => o.id === 'old-1').length;
  });
  expect(n).toBe(0);
});

test('DISTRUST-REASON: a refusal on attitude names the mood, not "we do not trust you"', async ({ page }) => {
  await base(page);
  const r = await page.evaluate(() => {
    const g = (window as any).__epochGame; const pid = g.config.playerCivId;
    const o = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
    o.atWar = o.atWar.filter((x: number) => x !== pid); g.playerCiv.atWar = g.playerCiv.atWar.filter((x: number) => x !== o.id);
    o.alliances = o.alliances.filter((x: number) => x !== pid);
    g.diplo.reputation[pid] = 100;
    o.attitudes[pid] = -100;
    return g.playerPropose(o.id, { kind: 'peace' }).reason as string;
  });
  expect(r).not.toMatch(/do not trust you/);
  expect(r).toMatch(/Icy|Hostile|Cold|mood/i);
});

test('IDLE-CITY-REMINDER: Domestic advisor lists idle cities', async ({ page }) => {
  await base(page);
  const name = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
    c.production = null;
    a.showAdvisors('overview');
    return c.name as string;
  });
  await expect(page.getByTestId('advisor-idle-cities')).toContainText(name);
});
