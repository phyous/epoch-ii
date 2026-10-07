import { test, expect, type Page } from '@playwright/test';

/**
 * QA (Egypt b166-17, T1299→1307):
 *  UPKEEP-WARN-COUNT-MISMATCH — Memphis size 1, 3 Alpine Troops, shield shortfall where
 *    freeing 2 is enough: the foresight listed 3; End Turn only disbanded 2. "Memphis is
 *    undefended" was glued to the first disband line even though another followed. Fix in
 *    Game.cityUpkeepPlan: simulate disbands sequentially until upkeep fits; put undefended
 *    on the last disband line only when no defender remains after every planned disband.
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

/** Size-1 Senate city, polluted jungle centre + optional forest/plains tile, N Alpine Troops inside. */
async function memphis(page: Page, o: { alpine: number; forest?: boolean; plains?: boolean }) {
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const civ = g.civs[pid];
    civ.government = 'senate';
    civ.anarchyTurns = 0;
    civ.gold = 50;
    const city = g.cities.find((c: any) => c.civId === pid)!;
    for (const c of g.cities) if (c !== city && c.civId === pid) c.civId = -1;
    g.cities = g.cities.filter((c: any) => c.civId !== -1);
    g.units = g.units.filter(
      (u: any) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y) && Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 3
    );
    Object.assign(g.map.tiles[city.y][city.x], {
      terrain: 'jungle',
      pollution: true,
      special: null,
      river: false,
      road: false,
      rail: false,
      improvement: null,
    });
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (t && (dx || dy))
          Object.assign(t, {
            terrain: 'ocean',
            pollution: false,
            special: null,
            river: false,
            improvement: null,
            road: false,
            rail: false,
          });
      }
    city.size = 1;
    city.food = 0;
    city.worked = [{ dx: -1, dy: 1 }];
    city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    city.buildings = city.buildings.filter((b: string) => b === 'palace');
    city.production = 'coinage';
    city.shields = 0;
    city.celebrating = false;
    city.disorderTurns = 0;
    if (o.forest)
      Object.assign(g.map.tiles[city.y + 1][city.x - 1], {
        terrain: 'forest',
        pollution: false,
        improvement: null,
        special: null,
        river: false,
        road: false,
        rail: false,
      });
    if (o.plains)
      Object.assign(g.map.tiles[city.y + 1][city.x - 1], {
        terrain: 'plains',
        pollution: false,
        improvement: null,
        special: null,
        river: false,
        road: false,
        rail: false,
      });
    const alpine: number[] = [];
    for (let i = 0; i < o.alpine; i++) {
      const u = g.spawnUnit(pid, 'alpine', city.x, city.y);
      u.homeCityId = city.id;
      u.fortified = true;
      alpine.push(u.id);
    }
    return { id: city.id, name: city.name, alpine, x: city.x, y: city.y };
  }, o);
}

test.describe('UPKEEP-WARN-COUNT-MISMATCH', () => {
  test('forecast lists only the units End Turn will disband; undefended on the last line only when empty', async ({ page }) => {
    await tiny(page);
    // Forest tile → 2 gross shields; 3 Alpine under Senate (0 free) → upkeep 3 → deficit 1.
    const f = await memphis(page, { alpine: 3, forest: true });
    const before = await page.evaluate((f) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      const plan = g.cityUpkeepPlan(city);
      const warn = w.__epochApp
        .foresightWarnings()
        .filter((x: any) => x.cityId === f.id && /unit upkeep/.test(x.text))
        .map((x: any) => x.text);
      return {
        deficit: plan.deficit,
        names: plan.disband.map((u: any) => g.getUnitType(u.typeId).name),
        undefendedId: plan.undefended?.id ?? null,
        warn,
      };
    }, f);
    expect(before.deficit, JSON.stringify(before)).toBe(1);
    expect(before.names, JSON.stringify(before)).toEqual(['Alpine Troops']);
    expect(before.warn.length).toBe(1);
    expect(before.warn[0]).toContain('Alpine Troops will be disbanded next turn');
    expect(before.warn[0]).not.toMatch(/Alpine Troops, Alpine Troops/);

    const after = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      const beforeLog = g.logEntries.length;
      g.processCity(city);
      const gone = f.alpine.filter((id: number) => !g.units.some((u: any) => u.id === id));
      const alive = f.alpine.filter((id: number) => g.units.some((u: any) => u.id === id));
      const lines = g.logEntries
        .slice(beforeLog)
        .map((e: any) => e.text)
        .filter((t: string) => /cannot support/.test(t));
      const defended = g.units.some(
        (u: any) => u.x === city.x && u.y === city.y && u.civId === city.civId && g.isCityDefender(u)
      );
      return { gone, alive, lines, defended };
    }, f);
    expect(after.gone.length, JSON.stringify(after)).toBe(1);
    expect(after.alive.length).toBe(2);
    expect(after.defended).toBe(true);
    expect(after.lines.length).toBe(1);
    expect(after.lines[0]).not.toContain('undefended');
  });

  test('when every defender goes, "undefended" is on the last disband line only', async ({ page }) => {
    await tiny(page);
    // No forest → 0 gross, 2 Alpine → deficit 2, city emptied.
    const f = await memphis(page, { alpine: 2 });
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      const plan = g.cityUpkeepPlan(city);
      const beforeLog = g.logEntries.length;
      g.processCity(city);
      const lines = g.logEntries
        .slice(beforeLog)
        .map((e: any) => e.text)
        .filter((t: string) => /cannot support/.test(t));
      return {
        planned: plan.disband.map((u: any) => u.id),
        undefendedId: plan.undefended?.id ?? null,
        lastPlanned: plan.disband[plan.disband.length - 1]?.id ?? null,
        lines,
        alive: f.alpine.filter((id: number) => g.units.some((u: any) => u.id === id)),
      };
    }, f);
    expect(r.planned.length).toBe(2);
    expect(r.undefendedId, JSON.stringify(r)).toBe(r.lastPlanned);
    expect(r.alive).toEqual([]);
    expect(r.lines.length).toBe(2);
    expect(r.lines[0]).not.toContain('undefended');
    expect(r.lines[1]).toContain('undefended');
  });

  test('two of three Alpine Troops go and one stays: forecast matches End Turn, no undefended note', async ({ page }) => {
    await tiny(page);
    // Polluted jungle centre (0) + plains (1) → gross 1; 3 Alpine → upkeep 3 → deficit 2.
    const f = await memphis(page, { alpine: 3, plains: true });
    const r = await page.evaluate((f) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      const plan = g.cityUpkeepPlan(city);
      const warn = w.__epochApp
        .foresightWarnings()
        .filter((x: any) => x.cityId === f.id && /unit upkeep/.test(x.text))
        .map((x: any) => x.text);
      const beforeLog = g.logEntries.length;
      g.processCity(city);
      const gone = f.alpine.filter((id: number) => !g.units.some((u: any) => u.id === id));
      const lines = g.logEntries
        .slice(beforeLog)
        .map((e: any) => e.text)
        .filter((t: string) => /cannot support/.test(t));
      const defended = g.units.some(
        (u: any) => u.x === city.x && u.y === city.y && u.civId === city.civId && g.isCityDefender(u)
      );
      return {
        deficit: plan.deficit,
        planned: plan.disband.length,
        undefended: !!plan.undefended,
        warn,
        gone: gone.length,
        lines,
        defended,
      };
    }, f);

    expect(r.deficit, JSON.stringify(r)).toBe(2);
    expect(r.planned).toBe(2);
    expect(r.gone).toBe(2);
    expect(r.defended).toBe(true);
    expect(r.undefended).toBe(false);
    expect(r.warn[0] || '').not.toContain('undefended');
    // Warning names exactly two units, not three.
    expect((r.warn[0] || '').match(/Alpine Troops/g)?.length ?? 0).toBe(2);
    expect(r.lines.every((t: string) => !t.includes('undefended'))).toBe(true);
    expect(r.lines.length).toBe(2);
  });
});
