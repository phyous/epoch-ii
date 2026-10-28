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
async function byblos(page: Page, o: { gold: number; box?: number; field?: number; forest?: boolean; inside?: number }) {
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
    const inside: number[] = [];
    for (let i = 0; i < (o.inside ?? 0); i++) {
      const u = g.spawnUnit(pid, 'warrior', city.x, city.y);
      u.homeCityId = city.id;
      inside.push(u.id);
    }
    if (o.forest) Object.assign(g.map.tiles[city.y + 1][city.x - 1], { terrain: 'forest' });
    return { id: city.id, name: city.name, warrior: warrior.id, field, inside, x: city.x, y: city.y };
  }, o);
}

const warnFor = (page: Page, id: number) =>
  page.evaluate(
    (id) => (window as unknown as W).__epochApp.foresightWarnings().filter((x: any) => x.cityId === id && /unit upkeep/.test(x.text)).map((x: any) => x.text),
    id
  );

test.describe('LAST-DEFENDER-NO-WARNING', () => {
  test('QA Byblos: the city screen shows −1 and the undefended warning, and End Turn does exactly that', async ({ page }) => {
    await tiny(page);
    const f = await byblos(page, { gold: 0 });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), f.id);
    // The real net, not a clamped +0: "−1 shields/turn (0 − 1 unit upkeep)".
    await expect(page.getByTestId('yield-shield-rate')).toHaveText('−1');
    await expect(page.getByTestId('yield-upkeep')).toContainText('(0 − 1 unit upkeep)');
    await expect(page.getByTestId('city-well-shields').first()).toContainText('−1');
    const hint = page.getByTestId('upkeep-hint');
    await expect(hint).toContainText(`${f.name} cannot pay unit upkeep (−1 shield): Warrior, its only defender, will be disbanded next turn, leaving ${f.name} undefended.`);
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
    expect(r.lines).toContain(`${f.name} cannot support Warrior — unit disbanded; no Warriors left. ${f.name} is undefended.`);
  });

  test('Civ II: a full treasury does not keep the last defender; it is disbanded, with the warning the turn before', async ({ page }) => {
    await tiny(page);
    const f = await byblos(page, { gold: 100 });
    const undefended = `${f.name} cannot pay unit upkeep (−1 shield): Warrior, its only defender, will be disbanded next turn, leaving ${f.name} undefended. Work a tile with more shields (city screen) or rehome a unit to another city.`;
    expect(await warnFor(page, f.id)).toEqual([undefended]);
    // The treasury forecast has no upkeep gold in it.
    const net = await page.evaluate(() => {
      const w = window as unknown as W;
      return { upkeep: w.__epochApp.netGold().upkeep };
    });
    expect(net.upkeep).toBe(0);
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), f.id);
    await expect(page.getByTestId('upkeep-hint')).toContainText(undefended);
    await expect(page.getByTestId('upkeep-hint')).toHaveAttribute('data-undefended', '1');
    await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      g.processCity(city);
      return { alive: g.units.some((u: any) => u.id === f.warrior), gold: g.playerCiv.gold };
    }, f);
    expect(r).toEqual({ alive: false, gold: 100 });
  });

  test('Civ II: shields in the production box do not keep the last defender either', async ({ page }) => {
    await tiny(page);
    const f = await byblos(page, { gold: 100, box: 3 });
    expect(await warnFor(page, f.id)).toEqual([
      `${f.name} cannot pay unit upkeep (−1 shield): Warrior, its only defender, will be disbanded next turn, leaving ${f.name} undefended. Work a tile with more shields (city screen) or rehome a unit to another city.`,
    ]);
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id);
      g.processCity(city);
      return { alive: g.units.some((u: any) => u.id === f.warrior), box: city.shields, gold: g.playerCiv.gold };
    }, f);
    expect(r).toEqual({ alive: false, box: 3, gold: 100 });
  });

  test('forecast and End Turn share one plan: what the warning names is exactly what gets disbanded', async ({ page }) => {
    await tiny(page);
    // forest: the worked tile makes 2 shields (so only part of the upkeep is short);
    // inside: more Warriors in the city besides the fortified one.
    const cases = [
      { gold: 0, field: 0 },
      { gold: 0, field: 2 },
      { gold: 50, field: 3 },
      { gold: 0, box: 1, field: 2 },
      { gold: 0, forest: true, field: 2 },
      { gold: 0, forest: true, field: 1, inside: 1 },
      { gold: 0, inside: 2 },
      { gold: 0, forest: true, inside: 1, field: 2 },
    ];
    for (const c of cases) {
      const f = await byblos(page, c);
      const r = await page.evaluate((f) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const city = g.cities.find((c: any) => c.id === f.id);
        const plan = w.__epochApp.upkeepPlanFor(city);
        const said = w.__epochApp.foresightWarnings().filter((x: any) => x.cityId === f.id && /unit upkeep/.test(x.text)).map((x: any) => x.text);
        const ids = [f.warrior, ...f.field, ...f.inside];
        g.processCity(city);
        const gone = ids.filter((id: number) => !g.units.some((u: any) => u.id === id));
        const defended = g.units.some((u: any) => u.x === city.x && u.y === city.y && u.civId === city.civId && g.isCityDefender(u));
        return { planned: plan.disband.map((u: any) => u.id).sort(), gone: gone.sort(), said, undefended: !!plan.undefended, defended, deficit: plan.deficit };
      }, f);
      expect(r.gone, JSON.stringify({ c, r })).toEqual(r.planned);
      expect(r.said.length, JSON.stringify({ c, r })).toBe(r.deficit > 0 ? 1 : 0);
      if (r.said.length) expect(/leaving .* undefended/.test(r.said[0]), JSON.stringify({ c, r })).toBe(!r.defended);
      expect(r.undefended, JSON.stringify({ c, r })).toBe(!r.defended);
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
