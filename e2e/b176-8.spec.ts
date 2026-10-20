import { test, expect } from '@playwright/test';
import { buildAdvisorReports } from '../src/game/advisors';
import { structuralAttitudeParts } from '../src/game/diplomacy';
import { cityDemands } from '../src/game/trade';
import { tiny, headless, type W } from './b176-helpers';

/**
 * b176-8 Lows (prod Babylon T120–135):
 *  TRADE-ANACHRONISTIC-GOODS   CROWDED-BORDERS-UNEXPLAINED   GIFT-DEFAULTS-TO-TREASURY
 *  SAVE-DIALOG-REPORT-SHOWS-THROUGH   TICKER-DUPLICATES   SUMER-STAGNANT-NO-REASON
 *  KISH "shrinks 1t" is b176-6.spec SIZE1-STARVING-FALSE; the dialog jump is PROD-DIALOG-LAYOUT-SHIFT.
 */
test.describe('b176-8', () => {
  test('TRADE-ANACHRONISTIC-GOODS: Oil and Uranium are not named before Refining / Atomic Theory', () => {
    const { g, p } = headless();
    const civ = g.civs[p]!;
    civ.techs = civ.techs.filter((t) => t !== 'refining' && t !== 'atomic_theory');
    // Several cities so that supply / demand covers most goods.
    const c = g.cities.find((x) => x.civId === p)!;
    // Pick a city id whose (rotating) demand list names Oil, as Sumer's did on the T130 save.
    for (let k = 0; k < 200 && !cityDemands(c, g.map).includes('oil'); k++) c.id = 1000 + k;
    expect(cityDemands(c, g.map)).toContain('oil');
    const trade = buildAdvisorReports(g).find((r) => r.id === 'trade')!;
    const text = trade.lines.map((l) => l.text).join('\n');
    expect(text).toMatch(/Supply and demand/);
    expect(text).not.toMatch(/\b(Oil|Uranium)\b/);
  });

  test('CROWDED-BORDERS-UNEXPLAINED: the attitude line names the cities that crowd each other', () => {
    const { g, p, e } = headless();
    const mine = g.cities.find((c) => c.civId === p)!;
    const theirs = g.cities.find((c) => c.civId === e)!;
    theirs.x = (mine.x + 4) % g.map.width;
    theirs.y = mine.y;
    const part = structuralAttitudeParts(g, e, p).find((x) => x.key === 'borders')!;
    expect(part.label).toBe(`Crowded borders (${theirs.name} 4 tiles from ${mine.name})`);
  });

  test('GIFT-DEFAULTS-TO-TREASURY: with 15 gold the gift offers a small sum first, not all of it', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const e = g.cities.find((c: any) => c.civId !== p && !g.civs[c.civId].isBarbarian).civId;
      if (!g.playerCiv.met.includes(e)) g.playerCiv.met.push(e);
      if (!g.civs[e].met.includes(p)) g.civs[e].met.push(p);
      g.playerCiv.gold = 15;
      w.__epochApp.showDiploMeeting(e);
      const sel = document.querySelector('[data-testid="dm-gift-amt"]') as HTMLSelectElement | null;
      return sel ? { value: sel.value, options: [...sel.options].map((o) => o.value) } : null;
    });
    expect(r).not.toBeNull();
    expect(r!.value).toBe('5');
    expect(r!.options).toEqual(['5', '10', '15']);
  });

  test('SAVE-DIALOG-REPORT-SHOWS-THROUGH: the turn report steps aside under Save / Load', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.showTurnReport([{ turn: g.turn, text: 'Babylon grew to size 3.', kind: 'city' }], g.turn);
    });
    await expect(page.getByTestId('turn-report')).toBeVisible();
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    expect(await page.getByTestId('turn-report').evaluate((el) => getComputedStyle(el).visibility)).toBe('hidden');
  });

  test('TICKER-DUPLICATES: the same notice on a later turn replaces the older copy', async ({ page }) => {
    await tiny(page);
    const n = await page.evaluate(() => {
      const w = window as unknown as W;
      const app = w.__epochApp;
      const text = 'Kish cannot grow (-1 food/turn) — at size 1 it does not shrink.';
      app.notifs.push({ id: 't121-kish', kind: 'warn', text, turn: 121 });
      app.notifs.push({ id: 't122-kish', kind: 'warn', text, turn: 122 });
      return app.notifs.items.filter((x: any) => x.text === text).length;
    });
    expect(n).toBe(1);
  });

  test('SUMER-STAGNANT-NO-REASON: the city list says unit upkeep takes all the shields', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      c.production = 'walls';
      for (let i = 0; i < 12; i++) {
        const u = g.spawnUnit(p, 'warrior', c.x, c.y);
        u.homeCityId = c.id;
      }
      g.playerCiv.government = 'despotism';
      w.__epochApp.showAdvisors('cities');
      const cell = document.querySelector(`[data-testid="city-done-${c.id}"]`);
      return { text: cell?.textContent ?? '', upkeep: !!cell?.querySelector('[data-testid="city-done-upkeep"]') };
    });
    expect(r.upkeep, r.text).toBe(true);
    expect(r.text).toBe('∞ upkeep');
  });
});
