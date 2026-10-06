import { test, expect, type Page } from '@playwright/test';

/**
 * AUTOASSIGN-CAUSES-DISORDER (QA on 62abd87): Auto-assign put every citizen on a tile and
 * rioted a size-8 Rome (Chieftain, content limit 6). Civ II auto-arrange keeps order with
 * the fewest entertainers first (real happiness), then places the rest food first (#70).
 * Also CHEAT-CITYSIZE-IDLE-CITIZENS: the cheat's Set size places every citizen.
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

/**
 * The player's capital as QA had it: size `size`, Despotism, difficulty `diff`, no units in
 * it, lux 0, every radius tile plain grassland (enough food), food box `box`, worked by hand
 * as given (`ents` entertainers, the rest on tiles). Returns the city id.
 */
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
    city.name = 'Rome';
    g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (!t) continue;
        Object.assign(t, { terrain: 'grassland', special: null, river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false, pollution: false });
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

const state = (page: Page, id: number) =>
  page.evaluate((id) => {
    const g = (window as unknown as W).__epochGame;
    const c = g.cities.find((x: any) => x.id === id);
    return {
      happy: c.happy,
      content: c.content,
      unhappy: c.unhappy,
      angry: c.angry ?? 0,
      ents: c.specialists.entertainer,
      specs: c.specialists.entertainer + c.specialists.taxman + c.specialists.scientist,
      worked: c.worked.length,
      size: c.size,
      disorder: (c.unhappy ?? 0) + 2 * (c.angry ?? 0) > (c.happy ?? 0),
    };
  }, id);

async function autoAssign(page: Page) {
  await page.getByTestId('btn-city-autoassign').click();
}

test.describe('AUTOASSIGN-CAUSES-DISORDER', () => {
  test("QA's Rome (size 8, Chieftain, content limit 6, no martial law): Auto-assign keeps order with 1 entertainer; the city screen agrees", async ({ page }) => {
    await tiny(page);
    // All eight on tiles: 0 happy / 6 content / 2 unhappy → disorder (QA's after-state).
    const id = await rome(page, { size: 8, diff: 'chieftain', ents: 0, box: 16 });
    let s = await state(page, id);
    expect(s.disorder).toBe(true);
    await autoAssign(page);
    s = await state(page, id);
    expect(s.disorder).toBe(false);
    expect(s.ents).toBe(1);
    expect(s.worked + s.specs).toBe(8);
    expect({ h: s.happy, c: s.content, u: s.unhappy }).toEqual({ h: 1, c: 5, u: 1 });
    await expect(page.getByTestId('city-disorder')).toHaveCount(0);
    await expect(page.getByTestId('citizen-counts').first()).toContainText(`${s.happy} happy · ${s.content} content · ${s.unhappy} unhappy · 1 entertainer`);
    // The mood breakdown's final row matches too.
    const last = page.locator('[data-testid="mood-breakdown"] .mood-step').last();
    await expect(last.locator('.mood-happy')).toContainText(String(s.happy));
    await expect(last.locator('.mood-unhappy')).toContainText(String(s.unhappy));
    await expect(page.getByTestId('yield-food-net')).toHaveText(/^\+\d+$/);
  });

  test('a city in order stays in order after Auto-assign', async ({ page }) => {
    await tiny(page);
    const id = await rome(page, { size: 8, diff: 'chieftain', ents: 1, box: 16 });
    expect((await state(page, id)).disorder).toBe(false);
    await autoAssign(page);
    const s = await state(page, id);
    expect(s.disorder).toBe(false);
    expect(s.ents).toBe(1);
  });

  test('a small city that needs no entertainers gets none', async ({ page }) => {
    await tiny(page);
    const id = await rome(page, { size: 3, diff: 'prince', ents: 2, box: 0 });
    await autoAssign(page);
    const s = await state(page, id);
    expect(s.ents).toBe(0);
    expect(s.worked).toBe(3);
    expect(s.disorder).toBe(false);
  });

  test('order would starve the city: placed for food, warned, no crash', async ({ page }) => {
    await tiny(page);
    // Content limit 4: order needs 2 entertainers → −1 food with an empty box (shrinks next
    // turn); all eight on grassland feed the city (+3), so survival first, with a warning.
    const id = await rome(page, { size: 8, diff: 'prince', ents: 0, box: 0 });
    await autoAssign(page);
    const s = await state(page, id);
    expect(s.worked).toBe(8);
    expect(s.ents).toBe(0);
    await expect(page.getByTestId('ui-toast')).toContainText(/Cannot keep order without starving/);
    await expect(page.getByTestId('yield-food-net')).toHaveText('+3');
    // With food in the box the same city keeps order (stores cover the shortfall) and says so.
    await page.evaluate((id) => {
      const c = (window as unknown as W).__epochGame.cities.find((x: any) => x.id === id);
      c.food = 20;
    }, id);
    await autoAssign(page);
    const t = await state(page, id);
    expect(t.disorder).toBe(false);
    expect(t.ents).toBe(2);
    await expect(page.getByTestId('ui-toast')).toContainText(/Order needs 2 entertainers: food -1 \/ turn, the stores last 21 turns/);
  });

  test('growth keeps order: the new citizen entertains when a tile would riot', async ({ page }) => {
    await tiny(page);
    // Size 6 at content limit 6, in order; it grows to 7: a 7th worker would be unhappy (1 > 0).
    const id = await rome(page, { size: 6, diff: 'chieftain', ents: 0, box: 0 });
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.id === id);
      w.__epochApp.hideOverlay();
      c.food = 9999;
      g.endTurn();
    }, id);
    const s = await state(page, id);
    expect(s.size).toBe(7);
    expect(s.disorder).toBe(false);
    expect(s.worked + s.specs).toBe(7);
    expect(s.ents).toBeGreaterThanOrEqual(1);
  });

  test('an AI city at size 8 is in order after its turn', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const foe = g.cities.find((c: any) => c.civId !== p);
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[foe.y + dy]?.[foe.x + dx];
          if (t) Object.assign(t, { terrain: 'grassland', special: null, pollution: false });
        }
      g.units = g.units.filter((u: any) => !(u.x === foe.x && u.y === foe.y));
      foe.size = 8;
      foe.food = 30;
      foe.buildings = foe.buildings.filter((b: string) => b === 'palace');
      foe.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      foe.worked = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) foe.worked.push({ dx, dy });
      g.refreshCityMood(foe);
      const before = foe.unhappy + 2 * (foe.angry ?? 0) > foe.happy;
      w.__epochApp.hideOverlay();
      g.endTurn();
      const c = g.cities.find((x: any) => x.id === foe.id);
      return {
        before,
        after: c.unhappy + 2 * (c.angry ?? 0) > c.happy,
        placed: c.worked.length + c.specialists.entertainer + c.specialists.taxman + c.specialists.scientist,
        size: c.size,
        disorderTurns: c.disorderTurns ?? 0,
      };
    });
    expect(r.before).toBe(true);
    expect(r.after).toBe(false);
    expect(r.disorderTurns).toBe(0);
    expect(r.placed).toBe(r.size);
  });
});

test.describe('CHEAT-CITYSIZE-IDLE-CITIZENS', () => {
  test('cheat Set food box (clamped to 0..capacity) stages "Cannot keep order without starving": placed for food, no entertainers, stays in disorder', async ({ page }) => {
    await tiny(page);
    // Prince, size 8: order needs 2 entertainers → −1 food / turn; all eight on grassland +3.
    const id = await rome(page, { size: 8, diff: 'prince', ents: 0, box: 20 });
    await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
    await page.getByTestId('btn-menu').click();
    await page.waitForTimeout(200);
    await page.getByTestId('menu-cheatmode').click();
    await page.getByTestId('cheat-confirm-yes').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.config.cheated)).toBe(true);
    await page.evaluate(() => {
      document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
      (window as unknown as W).__epochApp.hideOverlay();
    });
    const openCheat = async () => {
      await page.getByTestId('btn-menu').click();
      await page.waitForTimeout(200);
      await page.getByTestId('menu-cheat-unitedit').click();
      await expect(page.getByTestId('cheat-modal')).toBeVisible();
      await page.selectOption('[data-testid="cheat-city-id"]', String(id));
    };
    const food = () => page.evaluate((id) => (window as unknown as W).__epochGame.cities.find((x: any) => x.id === id).food as number, id);
    await openCheat();
    const capText = Number(((await page.getByTestId('cheat-city-food-cap').textContent()) ?? '').replace(/\D+/g, ''));
    // Box capacity: (size + 1) × the food row (set when the game started).
    expect(capText).toBeGreaterThan(0);
    expect(capText % 9).toBe(0);
    // Clamped at both ends.
    await page.getByTestId('cheat-city-food').fill('99999');
    await page.getByTestId('cheat-city-food-set').click();
    expect(await food()).toBe(capText);
    await page.getByTestId('cheat-city-food').fill('-5');
    await page.getByTestId('cheat-city-food-set').click();
    expect(await food()).toBe(0);
    // Empty box: keeping order would shrink the city next turn, food-first keeps it fed.
    await page.evaluate((id) => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochApp.openCityById(id);
    }, id);
    await autoAssign(page);
    const s = await state(page, id);
    expect(s.worked).toBe(8);
    expect(s.ents).toBe(0);
    expect(s.disorder).toBe(true);
    await expect(page.getByTestId('ui-toast')).toContainText(/Cannot keep order without starving: Rome needs 2 entertainers, which leaves -1 food \/ turn/);
    await expect(page.getByTestId('yield-food-net')).toHaveText('+3');
    // Fill the box with the cheat: the stores cover the shortfall, so order wins again.
    await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
    await openCheat();
    await page.getByTestId('cheat-city-food').fill('20');
    await page.getByTestId('cheat-city-food-set').click();
    expect(await food()).toBe(20);
    await page.evaluate((id) => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochApp.openCityById(id);
    }, id);
    await autoAssign(page);
    const t = await state(page, id);
    expect(t.ents).toBe(2);
    expect(t.disorder).toBe(false);
  });

  test('Set size 1 → 9 and back to 3: every citizen placed, 0 idle', async ({ page }) => {
    await tiny(page);
    const id = await rome(page, { size: 1, diff: 'chieftain', ents: 0, box: 0 });
    await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
    await page.getByTestId('btn-menu').click();
    await page.waitForTimeout(200);
    await page.getByTestId('menu-cheatmode').click();
    await page.getByTestId('cheat-confirm-yes').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.config.cheated)).toBe(true);
    await page.evaluate(() => {
      document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
      (window as unknown as W).__epochApp.hideOverlay();
    });
    await page.getByTestId('btn-menu').click();
    await page.waitForTimeout(200);
    await page.getByTestId('menu-cheat-unitedit').click();
    await expect(page.getByTestId('cheat-modal')).toBeVisible();
    await page.selectOption('[data-testid="cheat-city-id"]', String(id));
    for (const n of [9, 3]) {
      await page.getByTestId('cheat-city-size').fill(String(n));
      await page.getByTestId('cheat-city-apply').click();
      const s = await state(page, id);
      expect(s.size).toBe(n);
      expect(s.worked + s.specs).toBe(n);
    }
    await page.evaluate((id) => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochApp.openCityById(id);
    }, id);
    await expect(page.getByTestId('specialist-idle')).toContainText('0 idle');
  });
});
