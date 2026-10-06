import { test, expect, type Page } from '@playwright/test';

/**
 * QA (Egypt T1059, save fgb152-end, on 41715d2):
 *  LAST-DEFENDER-NO-WARNING (Medium) — Byblos: size 1, Senate, Coinage, pollution on its
 *    jungle centre (0 shields) and one worked ocean tile, its only unit a fortified Warrior
 *    inside. The city screen read "+0 shields/turn (0 − 1 unit upkeep)" and "Unit upkeep uses
 *    all shields"; End Turn disbanded the Warrior ("Byblos cannot support Warrior — unit
 *    disbanded.") and barbarians took the empty city. The look-ahead warning only lived in
 *    the start-of-turn report, so a loaded game never showed it, and the city screen clamped
 *    the real −1 to +0 with its own, weaker check.
 *  AUTO-STOP-LOG-DUPES (Minor) — "Auto-work Engineers at (77,25) stopped: Barbarian Cavalry
 *    sighted at (72,25)." logged three times in one turn.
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
 * The QA Byblos in the tiny scenario: size 1 under the Senate (no free units), Coinage, a
 * polluted jungle centre and a worked ocean tile (0 shields gross), one homed Warrior inside.
 * `gold`: the treasury; `box`: shields in the production box (then building Warriors).
 */
async function byblos(page: Page, o: { gold: number; box?: number; field?: number }) {
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const civ = g.civs[pid];
    civ.government = 'senate';
    civ.anarchyTurns = 0;
    civ.gold = o.gold;
    const city = g.cities.find((c: any) => c.civId === pid)!;
    for (const c of g.cities) if (c !== city && c.civId === pid) c.civId = -1;
    g.cities = g.cities.filter((c: any) => c.civId !== -1);
    g.units = g.units.filter((u: any) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y) && Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 3);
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
    city.production = o.box ? 'warrior' : 'coinage';
    city.shields = o.box ?? 0;
    city.celebrating = false;
    city.disorderTurns = 0;
    const warrior = g.spawnUnit(pid, 'warrior', city.x, city.y);
    warrior.homeCityId = city.id;
    warrior.fortified = true;
    const field: number[] = [];
    for (let i = 0; i < (o.field ?? 0); i++) {
      const u = g.spawnUnit(pid, 'warrior', city.x + 1, city.y);
      u.homeCityId = city.id;
      field.push(u.id);
    }
    return { id: city.id, name: city.name, warrior: warrior.id, field, x: city.x, y: city.y };
  }, o);
}

const warnFor = (page: Page, id: number) =>
  page.evaluate(
    (id) => (window as unknown as W).__epochApp.foresightWarnings().filter((x: any) => x.cityId === id && /unit upkeep/.test(x.text)).map((x: any) => x.text),
    id
  );

test.describe('LAST-DEFENDER-NO-WARNING', () => {
  test('QA Byblos with an empty treasury: the city screen shows −1 and the undefended warning, and End Turn does exactly that', async ({ page }) => {
    await tiny(page);
    const f = await byblos(page, { gold: 0 });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), f.id);
    // The real net, not a clamped +0: "−1 shields/turn (0 − 1 unit upkeep)".
    await expect(page.getByTestId('yield-shield-rate')).toHaveText('−1');
    await expect(page.getByTestId('yield-upkeep')).toContainText('(0 − 1 unit upkeep)');
    await expect(page.getByTestId('city-well-shields').first()).toContainText('−1');
    const hint = page.getByTestId('upkeep-hint');
    await expect(hint).toContainText(`${f.name} cannot pay unit upkeep (-1 shields): Warrior, its only defender, will be disbanded next turn, leaving ${f.name} undefended.`);
    await expect(hint).toHaveAttribute('data-undefended', '1');
    // The look-ahead (turn report + notifications) says the same, first.
    const all = await page.evaluate(() => (window as unknown as W).__epochApp.foresightWarnings().map((x: any) => x.text));
    expect(all[0]).toContain(`Warrior, its only defender, will be disbanded next turn, leaving ${f.name} undefended.`);
    // End Turn's city step disbands exactly that unit, and says the city is now undefended.
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      const before = g.logEntries.length;
      g.processCity(city);
      return { alive: g.units.some((u: any) => u.id === f.warrior), lines: g.logEntries.slice(before).map((e: any) => e.text) };
    }, f);
    expect(r.alive).toBe(false);
    expect(r.lines).toContain(`${f.name} cannot support Warrior — unit disbanded. ${f.name} is undefended.`);
  });

  test('a last defender is kept while the treasury can pay its shield (2 gold), and the forecast says so', async ({ page }) => {
    await tiny(page);
    const f = await byblos(page, { gold: 100 });
    const warn = await warnFor(page, f.id);
    expect(warn).toEqual([`${f.name} cannot pay unit upkeep (-1 shields): Warrior, its only defender, is kept — the treasury pays 2 gold a turn instead. Work a tile with more shields or rehome a unit to stop it.`]);
    const net0 = await page.evaluate(() => (window as unknown as W).__epochApp.netGold());
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      g.processCity(city);
      return { alive: g.units.some((u: any) => u.id === f.warrior), gold: g.playerCiv.gold };
    }, f);
    expect(r.alive).toBe(true);
    expect(r.gold).toBe(98);
    // The treasury forecast counts it.
    expect(net0.upkeep).toBeGreaterThanOrEqual(2);
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), f.id);
    await expect(page.getByTestId('upkeep-hint')).toContainText('its only defender, is kept — the treasury pays 2 gold a turn');
    await expect(page.getByTestId('upkeep-hint')).toHaveAttribute('data-undefended', '0');
  });

  test('the shield box pays a last defender\'s shield before the treasury', async ({ page }) => {
    await tiny(page);
    const f = await byblos(page, { gold: 100, box: 3 });
    expect(await warnFor(page, f.id)).toEqual([
      `${f.name} cannot pay unit upkeep (-1 shields): Warrior, its only defender, is kept — its shield box pays 1 shield a turn instead. Work a tile with more shields or rehome a unit to stop it.`,
    ]);
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      g.processCity(city);
      return { alive: g.units.some((u: any) => u.id === f.warrior), box: city.shields, gold: g.playerCiv.gold };
    }, f);
    expect(r).toEqual({ alive: true, box: 2, gold: 100 });
  });

  test('forecast and End Turn share one plan: what the warning names is exactly what gets disbanded', async ({ page }) => {
    await tiny(page);
    const cases = [
      { gold: 0, field: 0 },
      { gold: 0, field: 2 },
      { gold: 1, field: 1 },
      { gold: 3, field: 0 },
      { gold: 50, field: 3 },
      { gold: 0, box: 1, field: 2 },
    ];
    for (const c of cases) {
      const f = await byblos(page, c);
      const r = await page.evaluate((f) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const city = g.cities.find((c: any) => c.id === f.id);
        const plan = w.__epochApp.upkeepPlanFor(city);
        const said = w.__epochApp.foresightWarnings().filter((x: any) => x.cityId === f.id && /unit upkeep/.test(x.text)).map((x: any) => x.text);
        const ids = [f.warrior, ...f.field];
        g.processCity(city);
        const gone = ids.filter((id: number) => !g.units.some((u: any) => u.id === id));
        return { planned: plan.disband.map((u: any) => u.id).sort(), gone: gone.sort(), said, undefended: !!plan.undefended, warriorGone: gone.includes(f.warrior) };
      }, f);
      expect(r.gone, JSON.stringify({ c, r })).toEqual(r.planned);
      expect(r.said.length, JSON.stringify({ c, r })).toBe(1);
      expect(/leaving .* undefended/.test(r.said[0]), JSON.stringify({ c, r })).toBe(r.warriorGone);
      expect(r.undefended).toBe(r.warriorGone);
    }
  });

  test('loading a game with a pending last-defender disband puts the warning on the notification stack', async ({ page }) => {
    await tiny(page);
    const f = await byblos(page, { gold: 0 });
    await page.evaluate(() => {
      const w = window as unknown as W;
      localStorage.setItem('epoch-ii-named-ldf', JSON.stringify(w.__epochGame.serialize()));
      w.__epochApp.notifs?.clear();
      w.__epochApp.loadFromSlot('epoch-ii-named-ldf');
    });
    const items = await page.evaluate(() => (window as unknown as W).__epochApp.notifs.items.map((n: any) => n.text));
    expect(items.some((t: string) => t.includes(`Warrior, its only defender, will be disbanded next turn, leaving ${f.name} undefended.`)), items.join(' | ')).toBe(true);
    await expect(page.getByTestId('notif').filter({ hasText: 'undefended' }).first()).toBeAttached();
  });
});

test.describe('AUTO-STOP-LOG-DUPES', () => {
  test('an automated crew stopped by the same raiders is logged once per turn (re-Auto, next unit, standing orders)', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p);
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -8; dx <= 8; dx++) {
          const t = g.map.tiles[home.y + dy]?.[home.x + dx];
          if (t) Object.assign(t, { terrain: 'grassland', river: false, hut: false, pollution: false });
        }
      g.units = g.units.filter((u: any) => Math.abs(u.x - home.x) > 9 || Math.abs(u.y - home.y) > 4 || u.civId === p);
      const eng = g.spawnUnit(p, 'engineers', home.x + 5, home.y);
      g.spawnUnit(19, 'cavalry', home.x + 7, home.y);
      const stops = (from: number) => g.logEntries.slice(from).filter((e: any) => /Auto-work Engineers .* stopped: Barbarian Cavalry sighted/.test(e.text)).length;
      const before = g.logEntries.length;
      // QA: Auto, re-Auto, then the next-unit pick / standing orders all stop it again.
      for (let i = 0; i < 3; i++) {
        eng.movesLeft = 0;
        g.setAutoWork(eng);
      }
      eng.orders = 'auto';
      g.interruptOrdersNearEnemies(p);
      eng.orders = 'auto';
      g.runStandingOrders(p);
      const sameTurn = stops(before);
      const stopped = eng.orders !== 'auto';
      // A new turn: the crew re-Autoed next to the raiders says it again, once.
      g.turn += 1;
      const mid = g.logEntries.length;
      g.setAutoWork(eng);
      g.setAutoWork(eng);
      return { sameTurn, stopped, nextTurn: stops(mid) };
    });
    expect(r.stopped).toBe(true);
    expect(r.sameTurn).toBe(1);
    expect(r.nextTurn).toBe(1);
  });
});
