import { test, expect, type Page } from '@playwright/test';

/**
 * QA on #116 (b175-34-end, T408–T419):
 * - PEACE-UNIT-LABELLED-ENEMY: a worked tile blocked by a unit of a civ we are at peace with
 *   read "An enemy unit stands here". It now names the civ, and says "enemy" only at war.
 * - HASTINGS-SILENT-STARVE: foreign units stopping on two worked grassland tiles during the AI
 *   phase dropped Hastings from 0 to −2 food with no message (its granary lasted > 5 turns, the
 *   warning's look-ahead). A city that turns from fed to starving over an End Turn is now named
 *   at once, with the unit standing on its worked tile.
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** Hastings, synthetic: size 5, two grassland (2/0/0) and three forest tiles — food 10 / 10. */
async function hastings(page: Page, war: boolean): Promise<number> {
  return page.evaluate((war) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const civ = g.playerCiv;
    civ.government = 'monarchy';
    civ.anarchyTurns = 0;
    civ.luxRate = 2;
    const foe = g.civs.find((c: any) => c.id !== p && !c.isBarbarian && c.alive !== false);
    civ.atWar = civ.atWar.filter((id: number) => id !== foe.id);
    foe.atWar = foe.atWar.filter((id: number) => id !== p);
    if (war) {
      civ.atWar.push(foe.id);
      foe.atWar.push(p);
    }
    const city = g.cities.find((c: any) => c.civId === p);
    city.name = 'Hastings';
    g.cities = g.cities.filter((c: any) => c.civId !== p || c === city);
    g.units = g.units.filter((u: any) => u.civId !== p);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (!t) continue;
        const grass = (dx === 0 && dy === 0) || ((dx === -1 || dx === 0) && dy === 1);
        Object.assign(t, { terrain: grass ? 'grassland' : 'forest', special: null, river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false, pollution: false, fallout: false });
      }
    Object.assign(city, {
      size: 5,
      food: 20,
      worked: [{ dx: -1, dy: 1 }, { dx: 0, dy: 1 }, { dx: 1, dy: -1 }, { dx: 0, dy: -1 }, { dx: -1, dy: -1 }],
      specialists: { entertainer: 0, taxman: 0, scientist: 0 },
      buildings: ['palace', 'temple', 'marketplace'],
      production: 'coinage',
      shields: 0,
      queue: [],
      tradeRoutes: [],
    });
    g.refreshCityMood(city);
    // Two of the rival's units stop on both grassland tiles during the AI phase.
    const orig = g.endOfTurnHazards.bind(g);
    let done = false;
    g.endOfTurnHazards = (id: number) => {
      orig(id);
      if (done || id === p) return;
      done = true;
      for (const dx of [-1, 0]) {
        const u = g.spawnUnit(foe.id, 'warrior', city.x + dx, city.y + 1);
        u.fortified = true;
      }
    };
    return city.id;
  }, war);
}

const state = (page: Page, id: number) =>
  page.evaluate((id) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const c = g.cities.find((x: any) => x.id === id);
    return { food: g.cityYield(c).food, warnings: w.__epochApp.foresightWarnings().map((x: any) => x.text) as string[] };
  }, id);

async function endTurn(page: Page): Promise<void> {
  const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
  await page.evaluate(() => (window as unknown as W).__epochGame.endTurn());
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(t0 + 1);
}

test.describe('blocked worked tile: wording and starvation warning', () => {
  test('at peace: no "enemy" on the tile, and the new starvation is announced with its cause', async ({ page }) => {
    await tiny(page);
    const id = await hastings(page, false);
    expect((await state(page, id)).food).toBe(0);
    await endTurn(page);
    const s = await state(page, id);
    expect(s.food).toBe(-2);
    // The granary (20 food) lasts 10+ turns — beyond the 5-turn look-ahead — yet it is named now.
    const warn = s.warnings.find((t) => t.startsWith('Hastings is starving'));
    expect(warn, s.warnings.join(' | ')).toBeTruthy();
    expect(warn).toMatch(/^Hastings is starving \(-2 food\/turn\): its tiles to the south-west and south are blocked by [A-Z][a-z]+ units \([A-Z][A-Za-z, ]+\), and no layout feeds it — it will shrink in \d+ turns\.$/);
    expect(warn).not.toMatch(/enemy/);
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
    const cell = page.locator('[data-testid="worked-tile"][data-dx="-1"][data-dy="1"]');
    await expect(cell).toHaveAttribute('data-state', 'blocked');
    await expect(cell.getByTestId('tile-action')).toContainText(/^An? [A-Z][a-z]+ unit stands here — can’t be worked\.$/);
    await expect(cell.getByTestId('tile-action')).not.toContainText('enemy');
  });

  test('at war the blocker is still called an enemy, and named', async ({ page }) => {
    await tiny(page);
    const id = await hastings(page, true);
    await endTurn(page);
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
    const cell = page.locator('[data-testid="worked-tile"][data-dx="0"][data-dy="1"]');
    await expect(cell).toHaveAttribute('data-state', 'blocked');
    await expect(cell.getByTestId('tile-action')).toContainText(/^An enemy [A-Z][a-z]+ unit stands here — can’t be worked\.$/);
  });
});
