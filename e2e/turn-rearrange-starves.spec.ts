import { test, expect, type Page } from '@playwright/test';

/**
 * TURN-REARRANGE-STARVES-CITY (QA b175-35, Nottingham T408–T411; the AUTOASSIGN-STARVE-WORSE
 * family): a size-7 city fed at exactly 0 after Auto-assign was found at −2 the next turn —
 * an AI unit walking across a worked 3-food tile pushed the citizen onto a 1-food tile and
 * the city never took the tile back. Turn processing now re-optimises with the Auto-assign
 * optimiser once the tile is free, and never processes a starving layout when a fed one exists.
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

/** Nottingham, synthetic: size 7, the only 3-food tiles at (-1,2) and (0,2), 6 units at 1 shield. */
async function nottingham(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const civ = g.playerCiv;
    civ.government = 'monarchy';
    civ.anarchyTurns = 0;
    civ.luxRate = 0;
    const city = g.cities.find((c: any) => c.civId === p);
    city.name = 'Nottingham';
    g.cities = g.cities.filter((c: any) => c.civId !== p || c === city);
    g.units = g.units.filter((u: any) => u.civId !== p);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (!t) continue;
        const food3 = (dx === -1 || dx === 0) && dy === 2;
        const terrain = dx === 0 && dy === 0 ? 'grassland' : food3 ? 'grassland' : dx > 0 && dy < 0 ? 'ocean' : 'forest';
        Object.assign(t, { terrain, special: null, river: false, riverMask: 0, improvement: food3 ? 'irrigation' : null, road: false, rail: false, hut: false, pollution: false, fallout: false });
      }
    Object.assign(city, {
      size: 7,
      food: 20,
      worked: [],
      specialists: { entertainer: 0, taxman: 0, scientist: 0 },
      buildings: ['palace', 'temple', 'marketplace', 'colosseum', 'cathedral', 'granary'],
      production: 'coinage',
      shields: 0,
      queue: [],
      tradeRoutes: [],
    });
    for (let i = 0; i < 6; i++) g.spawnUnit(p, 'warrior', city.x, city.y).homeCityId = city.id;
    for (const u of g.units) if (u.civId === p) u.fortified = true;
    g.refreshCityMood(city);
    w.__epochApp.openCityById(city.id);
    return city.id;
  });
}

const cityState = (page: Page, id: number) =>
  page.evaluate((id) => {
    const g = (window as unknown as W).__epochGame;
    const c = g.cities.find((x: any) => x.id === id);
    const y = g.cityYield(c);
    return { size: c.size, box: c.food, food: y.food, shields: y.shields, worked: c.worked.map((o: any) => `${o.dx},${o.dy}`) };
  }, id);

test.describe('TURN-REARRANGE-STARVES-CITY', () => {
  test('a unit passing over a worked 3-food tile no longer starves the city at End Turn', async ({ page }) => {
    await tiny(page);
    const id = await nottingham(page);
    await page.getByTestId('btn-city-autoassign').click();
    let s = await cityState(page, id);
    expect(s.food).toBe(0);
    expect(s.worked).toEqual(expect.arrayContaining(['-1,2', '0,2']));
    await expect(page.getByTestId('yield-food-net')).not.toHaveText(/^-/);
    // A foreign unit steps onto (-1,2) and walks on (QA: AI stacks crossing English land).
    const pushed = await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.id === id);
      const foe = g.civs.find((v: any) => v.id !== g.config.playerCivId && v.alive && !v.isBarbarian).id;
      const u = g.spawnUnit(foe, 'warrior', c.x - 1, c.y + 2);
      const off = !c.worked.some((o: any) => o.dx === -1 && o.dy === 2);
      g.units = g.units.filter((x: any) => x !== u);
      w.__epochApp.hideOverlay();
      return off;
    }, id);
    expect(pushed).toBe(true);
    for (let turn = 0; turn < 3; turn++) {
      const before = (await cityState(page, id)).box;
      await page.evaluate(({ id, turn }) => {
        const g = (window as unknown as W).__epochGame;
        if (turn > 0) {
          const c = g.cities.find((x: any) => x.id === id);
          const foe = g.civs.find((v: any) => v.id !== g.config.playerCivId && v.alive && !v.isBarbarian).id;
          const u = g.spawnUnit(foe, 'warrior', c.x + (turn === 2 ? 0 : -1), c.y + 2);
          g.units = g.units.filter((x: any) => x !== u);
        }
        g.endTurn();
      }, { id, turn });
      s = await cityState(page, id);
      expect(s.size, `turn ${turn}`).toBe(7);
      expect(s.box, `turn ${turn}: the food box must not drop`).toBeGreaterThanOrEqual(before);
      expect(s.food, `turn ${turn}: the turn opens fed`).toBeGreaterThanOrEqual(0);
      expect(s.worked).toEqual(expect.arrayContaining(['-1,2', '0,2']));
    }
    // The city screen agrees: not starving.
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
    await expect(page.getByTestId('yield-food-net')).not.toHaveText(/^-/);
  });

  test("a fed manual layout is kept at End Turn; a starving one is re-placed", async ({ page }) => {
    await tiny(page);
    const id = await nottingham(page);
    await page.getByTestId('btn-city-autoassign').click();
    // Fed manual pick: a forest swapped for an ocean tile (same food) stays.
    const manual = await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.id === id);
      const i = c.worked.findIndex((o: any) => !(o.dy === 2 && (o.dx === -1 || o.dx === 0)));
      c.worked[i] = { dx: 1, dy: -1 };
      g.refreshCityMood(c);
      w.__epochApp.hideOverlay();
      g.endTurn();
      return c.worked.map((o: any) => `${o.dx},${o.dy}`).sort().join(' ');
    }, id);
    let s = await cityState(page, id);
    expect(s.worked.slice().sort().join(' ')).toBe(manual);
    expect(s.worked).toContain('1,-1');
    // Starving manual pick: (0,2) swapped for a forest → −2; End Turn re-places instead of starving.
    const before = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.id === id);
      c.worked = c.worked.map((o: any) => (o.dx === 0 && o.dy === 2 ? { dx: -2, dy: 1 } : o));
      if (c.worked.filter((o: any) => o.dx === -2 && o.dy === 1).length > 1) c.worked = c.worked.map((o: any, i: number, a: any[]) => (o.dx === -2 && o.dy === 1 && a.findIndex((q: any) => q.dx === -2 && q.dy === 1) !== i ? { dx: -2, dy: 0 } : o));
      g.refreshCityMood(c);
      return { box: c.food, food: g.cityYield(c).food };
    }, id);
    expect(before.food).toBeLessThan(0);
    await page.evaluate(() => (window as unknown as W).__epochGame.endTurn());
    s = await cityState(page, id);
    expect(s.box).toBeGreaterThanOrEqual(before.box);
    expect(s.food).toBeGreaterThanOrEqual(0);
    expect(s.worked).toContain('0,2');
  });
});
