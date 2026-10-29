import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { buildAdvisorReports } from '../src/game/advisors';

/**
 * b186 (b180 lows):
 *  REPORT-REPEATS-LAST   the turn report replayed the previous turn's lines (war declaration
 *                        included) once trimLog dropped the report's marker entry.
 *  PROD-SWITCH-CLOSES-CITY  the city screen closed behind the "Change production?" confirm.
 *  QUEUE-ETA-MISMATCH    a queued Library read 13t in the catalog but 40 turns in the queue.
 *  CASUALTY-COORDS       the Military advisor's casualty lines said "lost at (17,14)".
 */
type W = any;

async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

test('REPORT-REPEATS-LAST: a trimmed log never makes the next report replay the last one (war line once)', async ({ page }) => {
  await tiny(page);
  const war = 'The Babylonians declare war on the Romans!';
  const endTurn = (extra: boolean) =>
    page.evaluate(
      ({ war, extra }) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const p = g.config.playerCivId;
        for (const u of g.units.filter((x: any) => x.civId === p)) u.movesLeft = 0;
        const orig = g.endTurn;
        if (extra) {
          // An AI declares war during End Turn (ai.ts startWar logs it, stamped with the new turn).
          g.endTurn = function (this: any, ...a: any[]) {
            const r = orig.apply(this, a);
            this.log(war, 'diplomacy', null, [p]);
            this.log('The Babylonians build Warriors.', 'info', null, [p]);
            return r;
          };
        }
        app.hideOverlay?.();
        app.doEndTurnNow();
        g.endTurn = orig;
        return (document.querySelector('[data-testid="turn-report"]') as HTMLElement).innerText;
      },
      { war, extra }
    );
  const first = await endTurn(true);
  expect(first).toContain(war);
  // A long game's log is at its cap: trimLog drops the line the last report ended on.
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const i = g.logEntries.indexOf(w.__epochApp.reportLogMark);
    if (i >= 0) g.logEntries.splice(i, 1);
  });
  const second = await endTurn(false);
  expect(second).not.toContain(war);
});

test('PROD-SWITCH-CLOSES-CITY: the city screen stays open behind "Change production?"', async ({ page }) => {
  await tiny(page);
  const prod = () => page.evaluate(() => { const g = (window as unknown as W).__epochGame; return g.cities.find((x: any) => x.civId === g.config.playerCivId).production; });
  const open = () =>
    page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.production = 'warrior'; c.shields = 10; c.shieldCat = 'unit'; c.preSwitchShields = null;
      c.buildings = c.buildings.filter((b: string) => b !== 'barracks');
      g.selectedCityId = c.id;
      w.__epochApp.cityCatalog = true;
      w.__epochApp.cityProdTab = 'buildings';
      w.__epochApp.showCity();
    });
  await open();
  await page.locator('[data-testid="prod-list"] [data-prod="barracks"]').first().dblclick();
  await expect(page.getByTestId('prod-switch-confirm-body')).toContainText('keeps 5 of 10 shields');
  // Both at once: the dialog over the city, not instead of it.
  await expect(page.getByTestId('city-modal')).toBeVisible();
  await page.getByTestId('prod-switch-confirm-no').click();
  await expect(page.getByTestId('city-modal')).toBeVisible();
  expect(await prod()).toBe('warrior');
  await open();
  await page.locator('[data-testid="prod-list"] [data-prod="barracks"]').first().dblclick();
  await expect(page.getByTestId('city-modal')).toBeVisible();
  await page.getByTestId('prod-switch-confirm-yes').click();
  await expect(page.getByTestId('city-modal')).toBeVisible();
  expect(await prod()).toBe('barracks');
});

test('QUEUE-ETA-MISMATCH: a queued item shows the same turns in the catalog and in the queue', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const civ = g.playerCiv;
    if (!civ.techs.includes('writing')) civ.techs.push('writing');
    const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
    c.buildings = c.buildings.filter((b: string) => b !== 'library' && b !== 'barracks');
    c.production = 'warrior'; c.shields = 0; c.shieldCat = 'unit'; c.preSwitchShields = null;
    c.queue = ['barracks', 'library'];
    g.selectedCityId = c.id;
    w.__epochApp.cityCatalog = true;
    w.__epochApp.cityProdTab = 'buildings';
    w.__epochApp.showCity();
  });
  const num = (s: string) => Number((s.match(/\d+/) ?? ['NaN'])[0]);
  const listEta = num(await page.getByTestId('prod-eta-library').first().innerText());
  const queueEta = num(await page.getByTestId('queue-eta').nth(1).innerText());
  expect(Number.isFinite(queueEta)).toBe(true);
  expect(listEta).toBe(queueEta);
});

test('CASUALTY-COORDS: casualty lines name the nearest known city, never "(x,y)"', () => {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  const p = g.config.playerCivId;
  const c = g.cities.find((x) => x.civId === p)!;
  g.casualties = [{ turn: g.turn, year: g.year, civId: p, typeId: 'archers', x: c.x + 2, y: c.y, byCivId: 19, n: 1, unit: 'Archer', enemy: 'Barbarian Legion' } as any];
  const text = buildAdvisorReports(g).flatMap((r) => r.lines.map((l) => l.text)).join(' | ');
  expect(text).toContain(`Archer lost near ${c.name} to Barbarian Legion`);
  expect(text).not.toMatch(/lost at \(\d+,\d+\)/);
});
