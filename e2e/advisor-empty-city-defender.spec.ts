import { test, expect, type Page } from '@playwright/test';
import { TECHS } from '../src/game/types';

/**
 * QA ADVISOR-SPEARMAN-ANACHRONISM (Egypt b166-43-end, T1515 AD 2964): with Pi-Ramesses
 * empty, the Marshal said "A single spearman would do." — hard-coded whatever the era
 * (Egypt fields Mech. Infantry), and bad advice there: the city nets 0 shields, so every
 * unit in its build list shows "Can't support" and a new one would be disbanded next turn.
 * Fix (council.ts emptyCityRemedy): name the best defender the city can build (the
 * picker's buildability check, highest defense) that it can support (unitSupportWarning);
 * when it can support none, advise moving in a unit another city supports / rehoming.
 */

type W = Window & { __epochGame: any; __epochApp: any };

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

/**
 * One empty player city (no other player cities, no units nearby), Senate (no free units).
 * `shields`: work a forest (2 shields: a new unit is supportable) or ocean (0 shields: none is).
 * `techs`: the civ's advances ('all' = every advance). `away`: a unit the city supports, standing elsewhere.
 */
async function emptyCity(page: Page, o: { techs: string[] | 'all'; shields: boolean; away?: string }) {
  const techs = o.techs === 'all' ? TECHS.map((t) => t.id) : o.techs;
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const civ = g.civs[pid];
    civ.government = 'senate';
    civ.anarchyTurns = 0;
    civ.atWar = [];
    civ.techs = [...o.techs];
    civ.researching = null;
    const city = g.cities.find((c: any) => c.civId === pid)!;
    g.cities = g.cities.filter((c: any) => c === city || c.civId !== pid);
    g.units = g.units.filter(
      (u: any) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y) && Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 3
    );
    Object.assign(g.map.tiles[city.y][city.x], { terrain: 'jungle', pollution: true, special: null, river: false, road: false, rail: false, improvement: null });
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (t && (dx || dy)) Object.assign(t, { terrain: 'ocean', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
      }
    if (o.shields) Object.assign(g.map.tiles[city.y + 1][city.x - 1], { terrain: 'forest', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
    city.size = 1;
    city.food = 0;
    city.worked = [{ dx: -1, dy: 1 }];
    city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    city.buildings = city.buildings.filter((b: string) => b === 'palace');
    city.production = 'coinage';
    city.shields = 0;
    city.celebrating = false;
    city.disorderTurns = 0;
    if (o.away) {
      // A land tile well away from the city (and from any enemy) for a unit the city supports.
      let spot: { x: number; y: number } | null = null;
      for (let r = 4; r < 12 && !spot; r++)
        for (let dy = -r; dy <= r && !spot; dy++)
          for (let dx = -r; dx <= r && !spot; dx++) {
            const x = city.x + dx;
            const y = city.y + dy;
            const t = g.map.tiles[y]?.[x];
            if (t && t.terrain !== 'ocean' && !g.cityAt(x, y) && !g.unitsAt(x, y).length) spot = { x, y };
          }
      const u = g.spawnUnit(pid, o.away, spot!.x, spot!.y);
      u.homeCityId = city.id;
    }
    return { id: city.id, name: city.name };
  }, { ...o, techs });
}

async function marshal(page: Page): Promise<string> {
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('menu-council').click();
  await expect(page.getByTestId('high-council')).toBeVisible();
  const text = (await page.getByTestId('council-military').locator('.council-line').textContent()) ?? '';
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
  return text.trim();
}

/** The production picker's "Can't support" flag for unit `id` in the city (Game.unitSupportWarning). */
async function cantSupport(page: Page, cityId: number, id: string): Promise<boolean> {
  return page.evaluate(
    ({ cityId, id }) => {
      const g = (window as unknown as W).__epochGame;
      return !!g.unitSupportWarning(g.cities.find((c: any) => c.id === cityId), id);
    },
    { cityId, id }
  );
}

test.describe('ADVISOR-SPEARMAN-ANACHRONISM', () => {
  test('early era: the Marshal names the best defender the city can build (Warrior, then Spearman)', async ({ page }) => {
    await tiny(page);
    const c = await emptyCity(page, { techs: [], shields: true });
    expect(await cantSupport(page, c.id, 'warrior')).toBe(false);
    expect(await marshal(page)).toBe(`Sire, ${c.name} stands undefended. A single Warrior would do.`);

    await emptyCity(page, { techs: ['bronze_working'], shields: true });
    expect(await marshal(page)).toBe(`Sire, ${c.name} stands undefended. A single Spearman would do.`);
  });

  test('late era: the Marshal names the modern defender (Mech. Infantry; Alpine Troops before Labor Union)', async ({ page }) => {
    await tiny(page);
    const c = await emptyCity(page, { techs: 'all', shields: true });
    expect(await cantSupport(page, c.id, 'mech_inf')).toBe(false);
    const line = await marshal(page);
    expect(line).toBe(`Sire, ${c.name} stands undefended. A single Mech. Infantry would do.`);
    expect(line).not.toMatch(/spearman/i);

    // Tactics without Labor Union: Alpine Troops (defense 5, cheaper than Armor), a plural name.
    await emptyCity(page, { techs: ['tactics', 'conscription', 'feudalism', 'gunpowder'], shields: true });
    expect(await marshal(page)).toBe(`Sire, ${c.name} stands undefended. A single unit of Alpine Troops would do.`);
  });

  test("0-shield city: no build advice; move in a unit another city supports (or rehome one of its own)", async ({ page }) => {
    await tiny(page);
    const c = await emptyCity(page, { techs: 'all', shields: false });
    // Every defender in the build list shows "Can't support" (the QA save's Pi-Ramesses).
    for (const id of ['mech_inf', 'alpine', 'rifleman']) expect(await cantSupport(page, c.id, id)).toBe(true);
    const line = await marshal(page);
    expect(line).toBe(`Sire, ${c.name} stands undefended. It cannot support a new unit; move in one that another city supports.`);
    expect(line).not.toMatch(/would do|spearman|build|buy/i);

    // The city pays for a unit standing elsewhere: rehoming it to another city frees that support.
    await emptyCity(page, { techs: 'all', shields: false, away: 'engineers' });
    const withUnit = await marshal(page);
    expect(withUnit).toBe(
      `Sire, ${c.name} stands undefended. It cannot support a new unit; move in one that another city supports, or rehome one of its units to another city.`
    );
    expect(withUnit).not.toMatch(/would do|build|buy/i);
  });
});
