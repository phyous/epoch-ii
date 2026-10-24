import { test, expect } from '@playwright/test';
import { tiny, type W } from './b176-helpers';
import { readFileSync } from 'fs';
import { loadExport } from './b204-helpers';

/** b207: report order and dedupe, Anarchy HUD, the catalogue's switch-cost and zero-shield flags. */

const report = async (page: any, entries: (pid: number, turn: number) => any[], card?: string, warn?: string) =>
  page.evaluate(
    ({ src, card, warn }: { src: string; card?: string; warn?: string }) => {
      const w = window as unknown as W;
      const g = w.__epochGame as any;
      const a = w.__epochApp as any;
      a.hideOverlay?.();
      const pid = g.config.playerCivId;
      if (card) {
        a.describeTurnDiff = () => [{ text: card, kind: 'combat', card: true }];
        a.lastTurnDiff = { snap: { units: [], land: new Map(), landSeq: 0 }, battles: [], pollution: [] };
      }
      if (warn) a.foresightWarnings = () => [{ text: warn }];
      a.showTurnReport((0, eval)(src)(pid, g.turn), g.turn);
      return (document.querySelector('[data-testid="turn-report"]') as HTMLElement).innerText;
    },
    { src: `(${entries.toString()})`, card, warn }
  );

test('COMBAT-BEFORE-DECLARATION: a war declared this turn reads above the attack it opened', async ({ page }) => {
  await tiny(page);
  const txt: string = await report(
    page,
    (pid, turn) => [{ turn, kind: 'diplomacy', text: 'The Chinese declare war on the Romans!', civIds: [pid + 1, pid] }],
    'Your Warrior was destroyed by the Chinese Archer near Canton.'
  );
  expect(txt).toContain('declare war');
  expect(txt.indexOf('declare war')).toBeLessThan(txt.indexOf('Your Warrior was destroyed'));
});

test('NOTIF-SPAM: Sentry confirmations and "the unit that blocked it has left" stay out of the report', async ({ page }) => {
  await tiny(page);
  const txt: string = await report(page, (pid, turn) => [
    { turn, kind: 'info', text: 'Settler on sentry duty.', civIds: [pid] },
    { turn, kind: 'city', text: 'Athens works its grassland tile to the east again: the unit that blocked it has left.', civIds: [pid] },
    { turn, kind: 'city', text: 'Babylon grew to size 3.', civIds: [pid] },
  ]);
  expect(txt).toContain('grew to size 3');
  expect(txt).not.toContain('on sentry duty');
  expect(txt).not.toContain('blocked it has left');
});

test('DISORDER-MSG-TRIPLED: a city in disorder is named once in the turn report', async ({ page }) => {
  await tiny(page);
  const txt: string = await report(
    page,
    (pid, turn) => [{ turn, kind: 'city', text: 'Pisae is in civil disorder! (empire size −1 content, only 4 content by default)', civIds: [pid] }],
    undefined,
    'Pisae is in civil disorder: empire size −1 content, only 4 content by default.'
  );
  expect(txt.match(/civil disorder/g)?.length).toBe(1);
});

test('ANARCHY-HUD-INFINITY: research reads "paused in Anarchy", not "∞ turns"', async ({ page }) => {
  await tiny(page);
  const eta = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame as any;
    const a = w.__epochApp as any;
    const civ = g.playerCiv;
    civ.anarchyTurns = 2;
    civ.government = 'anarchy';
    if (!civ.researching) civ.researching = 'alphabet';
    a.playerEmpireBeakers = () => 0;
    a.syncHudResearch();
    a.updateHUD?.();
    a.playerEmpireBeakers = () => 0;
    a.syncHudResearch();
    return (document.querySelector('[data-testid="hud-science-eta"]') as HTMLElement).textContent;
  });
  expect(eta).toBe('paused in Anarchy');
});

test('CAESAREA-MINUS-27: the catalogue says the −N is a switch cost, and a 0-shield unit is not "Can\'t support"', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-14-end.export.json.gz'), 270);
  await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const a = (window as unknown as W).__epochApp as any;
    const c = g.cities.find((x: any) => x.name === 'Caesarea');
    a.hideOverlay?.();
    g.selectedCityId = c.id;
    a.cityCatalog = true;
    a.cityProdTab = 'units';
    a.showCity();
    a.cityProdTab = 'units';
    a.showCity();
  });
  await expect(page.locator('[data-testid="prod-row-settler"] [data-testid="prod-penalty"]')).toHaveText(/^−\d+ to switch$/);
  await expect(page.getByTestId('prod-support-flag-settler')).toHaveText('⚠ Leaves 0 shields');
});
