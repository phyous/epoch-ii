import { test, expect, type Page } from '@playwright/test';

/**
 * QA b169-22 (prod index-C9h0X5FB.js):
 *  SHIELD-OFF-BY-ONE (High) / CITYWIN-VS-ADVISOR-SHIELDS / PICKER-IGNORES-UPKEEP — China had
 *  lost its Palace. End Turn (and Advisors > Cities) treat a capital-less civ as 12 tiles from
 *  a capital (Civ II waste); the city window and production picker recomputed the yield with
 *  distance 0, skipped waste and showed one shield more than the box ever gains
 *  (Nanking "+1/turn (4 − 3 upkeep)" stuck at 0/80; Walls "80 · 80t" with a real net of 0).
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** The player's city, no Palace anywhere, Despotism, two forests worked, `units` homed Warriors. */
const nanking = (page: Page, units: number) =>
  page.evaluate((units) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const civ = g.civs[pid];
    civ.government = 'despotism';
    civ.anarchyTurns = 0;
    const city = g.cities.find((c: any) => c.civId === pid)!;
    for (const c of g.cities) if (c !== city && c.civId === pid) c.civId = -1;
    g.cities = g.cities.filter((c: any) => c.civId !== -1);
    g.units = g.units.filter((u: any) => u.homeCityId !== city.id && Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 3);
    Object.assign(g.map.tiles[city.y][city.x], { terrain: 'grassland', pollution: false, special: null, river: false, road: false, rail: false, improvement: null });
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (t && (dx || dy)) Object.assign(t, { terrain: 'ocean', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
      }
    Object.assign(g.map.tiles[city.y + 1][city.x + 1], { terrain: 'forest' });
    Object.assign(g.map.tiles[city.y + 1][city.x - 1], { terrain: 'forest' });
    city.size = 2;
    city.food = 0;
    city.worked = [{ dx: -1, dy: 1 }, { dx: 1, dy: 1 }];
    city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    city.buildings = ['temple'];
    city.production = 'walls';
    city.shields = 0;
    city.shieldCat = 'improvement';
    city.preSwitchShields = null;
    city.queue = [];
    city.celebrating = false;
    city.disorderTurns = 0;
    for (let i = 0; i < units; i++) {
      const u = g.spawnUnit(pid, 'warrior', city.x, city.y);
      u.homeCityId = city.id;
    }
    // units < 0: top up Warriors until the engine's net is exactly 0.
    while (units < 0 && g.cityUpkeepPlan(city).net > 0) {
      const u = g.spawnUnit(pid, 'warrior', city.x, city.y);
      u.homeCityId = city.id;
    }
    return city.id as number;
  }, units);

const openCity = (page: Page, id: number) => page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);

/** Shields End Turn really adds (one engine turn, then restore the box). */
const realGain = (page: Page, id: number) =>
  page.evaluate((id) => {
    const g = (window as unknown as W).__epochGame;
    const city = g.cities.find((c: any) => c.id === id);
    const before = city.shields;
    g.endTurn();
    const gain = city.shields - before;
    return gain;
  }, id);

test.describe('SHIELD-OFF-BY-ONE', () => {
  test('capital-less civ: city window net, ETA and catalogue agree with End Turn', async ({ page }) => {
    await tiny(page);
    // Warriors until End Turn's net is 0: waste from distance 12 is the shield the window missed.
    const id = await nanking(page, -1);
    await openCity(page, id);
    const well = page.getByTestId('city-well-shields').first();
    await expect(well).toBeVisible();
    const shown = Number((await well.innerText()).replace(/[^\d−-]/g, '').replace('−', '-'));
    const eta = await page.getByTestId('prod-turns').first().innerText();
    const walls = page.getByTestId('prod-eta-walls');
    const wallsEta = (await walls.count()) ? await walls.first().innerText() : null;
    await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
    const gain = await realGain(page, id);
    expect(gain).toBe(0);
    expect(shown).toBe(gain);
    expect(eta).toMatch(/∞/);
    if (wallsEta !== null) expect(wallsEta).toBe('∞');
  });

  test('capital-less civ, positive net: the shown +N is what the box gains', async ({ page }) => {
    await tiny(page);
    const id = await nanking(page, 0);
    await openCity(page, id);
    const well = page.getByTestId('city-well-shields').first();
    const shown = Number((await well.innerText()).replace(/[^\d]/g, ''));
    await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
    const gain = await realGain(page, id);
    expect(gain).toBeGreaterThan(0);
    expect(shown).toBe(gain);
  });
});
