import { test, expect, type Page } from '@playwright/test';
import { starveTurnsLeft } from '../src/game/economy';

/**
 * AUTOASSIGN-STARVE-ETA-MISMATCH — Auto-assign toast "the stores last N turns" must match
 * Growth "Starves in N turns". Base used floor(food/deficit); Growth / turn report use
 * ceil((food+1)/deficit) ≡ floor(food/deficit)+1 (processCity shrinks when box+net < 0).
 */

type W = Window & { __epochGame: any; __epochApp: any };

test('starveTurnsLeft matches Growth and the old floor formula differs at food=1', () => {
  expect(starveTurnsLeft(1, -1)).toBe(2);
  expect(Math.floor(1 / 1)).toBe(1); // base toast (wrong)
  expect(starveTurnsLeft(0, -1)).toBe(1);
  expect(starveTurnsLeft(20, -1)).toBe(21);
  expect(starveTurnsLeft(5, -2)).toBe(3);
  expect(starveTurnsLeft(4, -2)).toBe(3);
  expect(starveTurnsLeft(10, 1)).toBe(0);
});

async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** Same setup as autoassign-avoid-disorder's rome helper. */
async function rome(page: Page, o: { size: number; diff: string; ents: number; box: number }) {
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    g.config.difficulty = o.diff;
    const civ = g.playerCiv;
    civ.government = 'despotism';
    civ.anarchyTurns = 0;
    civ.luxRate = 0;
    const city = g.cities.find((c: any) => c.civId === p);
    city.name = 'Memphis';
    g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (!t) continue;
        Object.assign(t, {
          terrain: 'grassland',
          special: null,
          river: false,
          riverMask: 0,
          improvement: null,
          road: false,
          rail: false,
          hut: false,
          pollution: false,
        });
        if (dx || dy) g.units = g.units.filter((u: any) => !(u.x === city.x + dx && u.y === city.y + dy && u.civId !== p));
      }
    city.buildings = city.buildings.filter((b: string) => b === 'palace');
    city.size = o.size;
    city.food = o.box;
    city.specialists = { entertainer: o.ents, taxman: 0, scientist: 0 };
    const offs: { dx: number; dy: number }[] = [];
    for (let dy = -2; dy <= 2 && offs.length < o.size - o.ents; dy++)
      for (let dx = -2; dx <= 2 && offs.length < o.size - o.ents; dx++) {
        if ((dx || dy) && !(Math.abs(dx) === 2 && Math.abs(dy) === 2)) offs.push({ dx, dy });
      }
    city.worked = offs;
    g.refreshCityMood(city);
    w.__epochApp.openCityById(city.id);
    return city.id;
  }, o);
}

test('Auto-assign toast matches Growth when food=1 and order needs entertainers (−1/turn)', async ({ page }) => {
  await tiny(page);
  // Prince content limit 4 → order needs 2 entertainers → −1 food/turn (same as the
  // autoassign-avoid-disorder stores-last case). Box = 1 → Growth Starves in 2 turns;
  // base toast said "stores last 1 turn".
  const id = await rome(page, { size: 8, diff: 'prince', ents: 0, box: 1 });
  await page.getByTestId('btn-city-autoassign').click();
  await expect(page.getByTestId('yield-food-net')).toHaveText(/[-−]1/);
  await expect(page.getByTestId('food-eta')).toContainText('Starves in');
  await expect(page.getByTestId('food-turns')).toHaveText('2');
  await expect(page.getByTestId('ui-toast')).toContainText(/Order needs 2 entertainers: food -1 \/ turn, the stores last 2 turns/);
  // Sanity: helper agrees.
  expect(starveTurnsLeft(1, -1)).toBe(2);
  void id;
});
