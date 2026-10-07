import { test, expect, type Page } from '@playwright/test';

/**
 * QA (Egypt b166-17 / b166-18, T1299→1315):
 *  UPKEEP-WARN-COUNT-MISMATCH — Memphis size 1, 3 Alpine Troops, shield shortfall where
 *    freeing 2 is enough: the foresight listed 3; End Turn only disbanded 2. Undefended
 *    was glued to the first disband line even when another disband followed / a unit may
 *    survive. Fix: cityUpkeepPlan simulates sequentially; undefended on the last line only
 *    when the city is truly empty of defenders after every planned disband.
 *  CITY-CYCLE-SKIPS-CITIES — Prev/Next walked only 6 of 8 owned cities (Alexandria & Sidon
 *    never appeared). Cycle must recompute every owned city each click (Number() civId/id
 *    so save quirks still count), and a full Next loop visits each exactly once.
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

/** Size-1 Senate city, polluted jungle centre + optional forest tile, N Alpine Troops inside. */
async function memphis(page: Page, o: { alpine: number; forest?: boolean; field?: number }) {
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
    const centre = g.map.tiles[city.y][city.x];
    Object.assign(centre, { terrain: 'jungle', pollution: true, special: null, river: false, road: false, rail: false, improvement: null });
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (t && (dx || dy)) Object.assign(t, { terrain: 'ocean', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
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
    if (o.forest) Object.assign(g.map.tiles[city.y + 1][city.x - 1], { terrain: 'forest', pollution: false });
    const alpine: number[] = [];
    for (let i = 0; i < o.alpine; i++) {
      const u = g.spawnUnit(pid, 'alpine', city.x, city.y);
      u.homeCityId = city.id;
      u.fortified = true;
      alpine.push(u.id);
    }
    const field: number[] = [];
    for (let i = 0; i < (o.field ?? 0); i++) {
      const u = g.spawnUnit(pid, 'alpine', city.x + 1, city.y);
      u.homeCityId = city.id;
      field.push(u.id);
    }
    return { id: city.id, name: city.name, alpine, field, x: city.x, y: city.y };
  }, o);
}

test.describe('UPKEEP-WARN-COUNT-MISMATCH', () => {
  test('forecast lists only the units End Turn will disband; undefended on the last line only when empty', async ({ page }) => {
    await tiny(page);
    // Forest tile → 2 gross shields; 3 Alpine under Senate (0 free) → upkeep 3 → deficit 1.
    // One disband frees 1 shield and upkeep fits — never warn about all three.
    const f = await memphis(page, { alpine: 3, forest: true });
    const before = await page.evaluate((f) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      const plan = g.cityUpkeepPlan(city);
      const warn = w.__epochApp.foresightWarnings().filter((x: any) => x.cityId === f.id && /unit upkeep/.test(x.text)).map((x: any) => x.text);
      return {
        deficit: plan.deficit,
        names: plan.disband.map((u: any) => g.getUnitType(u.typeId).name),
        undefendedId: plan.undefended?.id ?? null,
        warn,
        net: plan.net,
        upkeep: plan.upkeep,
        gross: plan.gross,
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
      const lines = g.logEntries.slice(beforeLog).map((e: any) => e.text).filter((t: string) => /cannot support/.test(t));
      const defended = g.units.some((u: any) => u.x === city.x && u.y === city.y && u.civId === city.civId && g.isCityDefender(u));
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
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      const plan = g.cityUpkeepPlan(city);
      const beforeLog = g.logEntries.length;
      g.processCity(city);
      const lines = g.logEntries.slice(beforeLog).map((e: any) => e.text).filter((t: string) => /cannot support/.test(t));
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

  test('two of three go and one stays in the city: no undefended note', async ({ page }) => {
    await tiny(page);
    // 0 gross, 3 Alpine → deficit 3 would empty the city; with a forest (gross 2) deficit 1 —
    // use field units so 2 leave and 1 city defender remains: jungle+no forest, but only
    // deficit 2 via… Senate 3 units 0 gross = deficit 3. Instead: forest (gross 2) + 3 inside
    // → deficit 1. For "2 of 3": need gross 1. Hills mine tile.
    const f = await page.evaluate(() => {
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
      Object.assign(g.map.tiles[city.y][city.x], { terrain: 'jungle', pollution: true, special: null, river: false, road: false, rail: false, improvement: null });
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t && (dx || dy)) Object.assign(t, { terrain: 'ocean', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
        }
      // Plains tile for 1 shield gross (polluted jungle centre is 0).
      Object.assign(g.map.tiles[city.y + 1][city.x - 1], { terrain: 'plains', pollution: false, improvement: null, special: null, river: false, road: false, rail: false });
      city.size = 1;
      city.food = 0;
      city.worked = [{ dx: -1, dy: 1 }];
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.buildings = city.buildings.filter((b: string) => b === 'palace');
      city.production = 'coinage';
      city.shields = 0;
      city.celebrating = false;
      city.disorderTurns = 0;
      const alpine: number[] = [];
      for (let i = 0; i < 3; i++) {
        const u = g.spawnUnit(pid, 'alpine', city.x, city.y);
        u.homeCityId = city.id;
        u.fortified = true;
        alpine.push(u.id);
      }
      return { id: city.id, name: city.name, alpine };
    });

    const r = await page.evaluate((f) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      const plan = g.cityUpkeepPlan(city);
      const warn = w.__epochApp.foresightWarnings().filter((x: any) => x.cityId === f.id && /unit upkeep/.test(x.text)).map((x: any) => x.text);
      const beforeLog = g.logEntries.length;
      g.processCity(city);
      const gone = f.alpine.filter((id: number) => !g.units.some((u: any) => u.id === id));
      const lines = g.logEntries.slice(beforeLog).map((e: any) => e.text).filter((t: string) => /cannot support/.test(t));
      const defended = g.units.some((u: any) => u.x === city.x && u.y === city.y && Number(u.civId) === Number(city.civId) && g.isCityDefender(u));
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

    // gross 1, upkeep 3 → deficit 2; one Alpine stays → still defended.
    expect(r.deficit, JSON.stringify(r)).toBe(2);
    expect(r.planned).toBe(2);
    expect(r.gone).toBe(2);
    expect(r.defended).toBe(true);
    expect(r.undefended).toBe(false);
    expect(r.warn[0] || '').not.toContain('undefended');
    expect(r.lines.every((t: string) => !t.includes('undefended'))).toBe(true);
  });
});

test.describe('CITY-CYCLE-SKIPS-CITIES', () => {
  test('Prev/Next walks every owned city exactly once, including string civIds from saves', async ({ page }) => {
    await tiny(page);
    const setup = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const pid = g.config.playerCivId;
      // Keep the capital; found more cities so the empire has 8+.
      const home = g.cities.find((c: any) => c.civId === pid)!;
      const names: string[] = [home.name];
      const spots: { x: number; y: number }[] = [];
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          if (!dx && !dy) continue;
          const x = home.x + dx;
          const y = home.y + dy;
          const t = g.map.tiles[y]?.[x];
          if (!t || t.terrain === 'ocean') continue;
          if (g.cityAt(x, y)) continue;
          spots.push({ x, y });
        }
      }
      for (let i = 0; i < 7 && i < spots.length; i++) {
        const s = spots[i]!;
        // Clear ocean / ensure land.
        Object.assign(g.map.tiles[s.y][s.x], { terrain: 'grassland', river: false });
        const c = g.spawnCity(pid, s.x, s.y, 1 + (i % 3));
        names.push(c.name);
      }
      const owned = g.cities.filter((c: any) => Number(c.civId) === Number(pid));
      // Simulate a save quirk: two non-capital cities get string civIds (still "ours").
      const quirks = owned.filter((c: any) => c.id !== home.id).slice(0, 2);
      for (const c of quirks) c.civId = String(pid) as any;
      return {
        names: owned.map((c: any) => c.name),
        quirks: quirks.map((c: any) => c.name),
        startId: home.id,
        count: owned.length,
      };
    });
    expect(setup.count).toBeGreaterThanOrEqual(7);

    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), setup.startId);
    await expect(page.getByTestId('city-modal')).toBeVisible();

    const loop = await page.evaluate(async (setup) => {
      const w = window as unknown as W;
      const seen: string[] = [];
      const n = setup.count;
      for (let i = 0; i < n; i++) {
        const city = w.__epochGame.selectedCity();
        seen.push(city?.name ?? '?');
        // Click Next the same way the UI does.
        const btn = document.querySelector('[data-testid="city-next"]') as HTMLButtonElement | null;
        if (!btn) return { seen, error: 'no next btn', pos: null };
        btn.click();
      }
      const pos = document.querySelector('[data-testid="city-nav"] .city-nav-pos')?.textContent ?? null;
      const list = (w as any).__epochApp
        ? // ownCityCycle is not on app; re-read from game with the same rule the UI uses.
          w.__epochGame.cities.filter((c: any) => Number(c.civId) === Number(w.__epochGame.config.playerCivId)).map((c: any) => c.name)
        : [];
      return { seen, error: null as string | null, pos, list, backOnStart: w.__epochGame.selectedCity()?.id === setup.startId };
    }, setup);

    // Full loop of N Next clicks returns N names then back to start on the Nth click… 
    // After N clicks from start, we should be back on start; `seen` is the city before each click.
    expect(loop.error).toBeNull();
    expect(loop.seen.length).toBe(setup.count);
    const unique = new Set(loop.seen);
    expect(unique.size, JSON.stringify(loop)).toBe(setup.count);
    for (const name of setup.names) {
      expect(loop.seen, `missing ${name}: ${JSON.stringify(loop)}`).toContain(name);
    }
    // Quirk cities (string civId) must appear.
    for (const name of setup.quirks) {
      expect(loop.seen, `quirk skipped ${name}`).toContain(name);
    }
  });

  test('a lost city leaves the cycle; newly owned cities are included immediately', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const pid = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === pid)!;
      const spots: { x: number; y: number }[] = [];
      for (let d = 2; d <= 6; d++) {
        for (const [dx, dy] of [
          [d, 0],
          [-d, 0],
          [0, d],
          [0, -d],
        ]) {
          const x = home.x + dx;
          const y = home.y + dy;
          const t = g.map.tiles[y]?.[x];
          if (t && t.terrain !== 'ocean' && !g.cityAt(x, y)) spots.push({ x, y });
        }
      }
      const extra: any[] = [];
      for (let i = 0; i < 3 && i < spots.length; i++) {
        Object.assign(g.map.tiles[spots[i]!.y][spots[i]!.x], { terrain: 'grassland' });
        extra.push(g.spawnCity(pid, spots[i]!.x, spots[i]!.y, 2));
      }
      const before = g.cities.filter((c: any) => Number(c.civId) === Number(pid)).map((c: any) => c.name);
      // Flip one city to a rival — must drop out of the cycle immediately.
      const lost = extra[0]!;
      lost.civId = (pid + 1) % 7 || 2;
      const afterLoss = g.cities.filter((c: any) => Number(c.civId) === Number(pid)).map((c: any) => c.name);
      // Found another — must appear immediately.
      const spot = spots[3];
      let gained: string | null = null;
      if (spot) {
        Object.assign(g.map.tiles[spot.y][spot.x], { terrain: 'grassland' });
        gained = g.spawnCity(pid, spot.x, spot.y, 1).name;
      }
      const afterGain = g.cities.filter((c: any) => Number(c.civId) === Number(pid)).map((c: any) => c.name);
      w.__epochApp.openCityById(home.id);
      const navPos = document.querySelector('[data-testid="city-nav"] .city-nav-pos')?.textContent ?? '';
      const titles: string[] = [];
      for (let i = 0; i < afterGain.length; i++) {
        titles.push(g.selectedCity()?.name ?? '?');
        (document.querySelector('[data-testid="city-next"]') as HTMLButtonElement | null)?.click();
      }
      return {
        before,
        afterLoss,
        lost: lost.name,
        gained,
        afterGain,
        navPos,
        titles,
        unique: [...new Set(titles)],
      };
    });
    expect(r.afterLoss).not.toContain(r.lost);
    if (r.gained) expect(r.afterGain).toContain(r.gained);
    expect(r.unique.sort()).toEqual([...r.afterGain].sort());
    expect(r.unique).not.toContain(r.lost);
  });
});
