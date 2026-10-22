import { test, expect } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

/** b178 lows. */
test('SETTLER-SENTRY-390: a Settler has Sentry on the main bar at 390', async ({ page }) => {
  await tiny(page, { phone: true });
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid);
    const u = g.spawnUnit(pid, 'settler', c.x + 1, c.y);
    g.selectedUnitId = u.id;
    w.__epochApp.updateHUD();
  });
  await expect(page.getByTestId('btn-sentry')).toBeVisible();
  await expect(page.getByTestId('btn-goto')).toBeVisible();
});

test('FORTIFY-WAKE-EVERY-TURN / NEXT-UNIT-REPROMPT: a fortified unit in the field holds its post (Civ II wakes sentries only)', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    const tt = g.map.tiles;
    const tile = (x: number, y: number) => (Array.isArray(tt[0]) ? tt[y]?.[x] : tt[y * g.map.width + x]);
    const land = (x: number, y: number) => {
      const t = tile(x, y);
      return t && !['ocean', 'deep_ocean', 'sea', 'lake'].includes(t.terrain) && !g.cityAt(x, y) && !g.unitsAt(x, y).length;
    };
    let a: any = null;
    const nb: any[] = [];
    outer: for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const x = city.x + dx, y = city.y + dy;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 2 || !land(x, y)) continue;
        const ns = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]].map(([ex, ey]) => ({ x: x + ex, y: y + ey })).filter((s) => land(s.x, s.y));
        if (ns.length >= 2) { a = { x, y }; nb.push(...ns); break outer; }
      }
    const sp = g.spawnUnit(p, 'spearman', a.x, a.y);
    const foe = g.spawnUnit(19, 'legion', nb[0].x, nb[0].y);
    for (const s of [a, ...nb]) { tile(s.x, s.y).visible[p] = true; tile(s.x, s.y).explored[p] = true; }
    sp.fortified = true; sp.orders = 'fortify';
    let woke = 0;
    let reprompt = 0;
    for (let i = 0; i < 4; i++) {
      const s = nb[i % 2];
      foe.x = s.x; foe.y = s.y;
      g.resetUnitMoves(sp, false);
      woke += g.wakeSentriesNearEnemies(p).length;
      if (g.unitNeedsOrders(sp)) reprompt++;
    }
    return { woke, reprompt, fortified: sp.fortified, orders: sp.orders };
  });
  expect(r).toEqual({ woke: 0, reprompt: 0, fortified: true, orders: 'fortify' });
});

for (const narrow of [false, true])
  test(`CANT-SUPPORT-TRUNCATED (narrow=${narrow}): the "Can't support" flag is never cut off`, async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const pid = g.config.playerCivId;
      const civ = g.civs[pid];
      civ.government = 'senate';
      civ.anarchyTurns = 0;
      for (const t of ['tactics', 'fundamentalism', 'ceremonial_burial', 'feudalism', 'iron_working', 'bronze_working', 'horseback_riding']) if (!civ.techs.includes(t)) civ.techs.push(t);
      const city = g.cities.find((c: any) => c.civId === pid)!;
      g.units = g.units.filter((u: any) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y));
      Object.assign(g.map.tiles[city.y][city.x], { terrain: 'jungle', pollution: true, special: null, river: false, road: false, rail: false, improvement: null });
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t && (dx || dy)) Object.assign(t, { terrain: 'ocean', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
        }
      city.size = 2;
      city.worked = [{ dx: -1, dy: 1 }, { dx: 1, dy: 1 }];
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.buildings = ['palace', 'temple'];
      city.production = 'warrior';
      city.queue = [];
      g.selectedCityId = city.id;
      w.__epochApp.cityCatalog = true;
      w.__epochApp.cityProdTab = 'units';
      w.__epochApp.showCity();
      return city.id;
    });
    void id;
    const flags = page.locator('[data-testid^="prod-support-flag-"]');
    await expect(flags.first()).toBeAttached();
    // The catalogue column is narrow on small desktops / split windows: squeeze it.
    if (narrow) await page.evaluate(() => { for (const l of document.querySelectorAll('[data-testid="prod-list"]')) (l as HTMLElement).style.width = '270px'; });
    const cut = await flags.evaluateAll((els) =>
      els
        .filter((e) => (e as HTMLElement).offsetParent)
        .map((e) => ({ t: e.textContent, sw: e.scrollWidth, cw: (e as HTMLElement).clientWidth }))
        .filter((m) => m.sw > m.cw + 1)
    );
    expect(cut).toEqual([]);
  });

test('STALE-ADVANCE-TOAST: the "New advance" pill does not linger into the next turn', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W;
    const app = w.__epochApp;
    const g = w.__epochGame;
    app.notifyTechGained([{ tech: 'pottery' }]);
    const shown = !!document.querySelector('[data-notif="tech-pottery"]');
    app.notifs.newTurn(g.turn + 1);
    return { shown, after: !!document.querySelector('[data-notif="tech-pottery"]') };
  });
  expect(r).toEqual({ shown: true, after: false });
});

test('DEATH-NOTICE-LOCATION: the notice that one of our units died names where', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    const ours = g.spawnUnit(p, 'warrior', city.x + 1, city.y);
    const foe = g.spawnUnit(19, 'archer', city.x + 2, city.y);
    const res: any = { attackerWins: true, defenderDied: true, attackerDied: false, log: '', feedback: {} };
    g.recordCombat(res, 19, p, { x: ours.x, y: ours.y }, { attacker: foe, defender: ours, stackLost: 0 });
    const lost = res.log;
    const res2: any = { attackerWins: false, defenderDied: false, attackerDied: true, log: '', feedback: {} };
    g.recordCombat(res2, p, 19, { x: foe.x, y: foe.y }, { attacker: ours, defender: foe, stackLost: 0 });
    const res3: any = { attackerWins: true, defenderDied: true, attackerDied: false, log: '', feedback: {} };
    g.recordCombat(res3, p, 19, { x: foe.x, y: foe.y }, { attacker: ours, defender: foe, stackLost: 0 });
    return { lost, repelled: res2.log, won: res3.log, city: city.name };
  });
  expect(r.lost).toBe(`Barbarian Archer defeated Roman Warrior near ${r.city}.`.replace('Roman', r.lost.split(' defeated ')[1].split(' ')[0]));
  expect(r.lost).toContain(`near ${r.city}.`);
  expect(r.repelled).toContain(`near ${r.city}`);
  expect(r.won).not.toContain('near');
});

test('SETTLER-ARRIVED-TOO-CLOSE: a Settler Goto ending beside a city says why it cannot found there', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    const s = g.spawnUnit(p, 'settler', city.x + 3, city.y);
    s.movesLeft = 3;
    g.setGoto(s, city.x + 1, city.y);
    for (let i = 0; i < 3 && s.orders === 'goto'; i++) { s.movesLeft = 3; g.advanceGoto(s); }
    const lines = g.logEntries.map((e: any) => e.text).filter((t: string) => /arrived at destination/.test(t));
    return { at: [s.x - city.x, s.y - city.y], line: lines[lines.length - 1] ?? '', city: city.name };
  });
  expect(r.at).toEqual([1, 0]);
  expect(r.line).toContain(`Too close to ${r.city} to found a city here.`);
});

test('NEXT-UNIT-AFTER-FORTIFY: fortifying with the F key hands the orders to the next unit', async ({ page }) => {
  await tiny(page);
  const ids = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame; const p = g.config.playerCivId;
    const c = g.cities.find((c: any) => c.civId === p);
    const a = g.spawnUnit(p, 'warrior', c.x + 1, c.y + 1);
    g.spawnUnit(p, 'warrior', c.x - 1, c.y - 1);
    g.selectedUnitId = a.id; (window as unknown as W).__epochApp.updateHUD();
    return a.id;
  });
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate((id) => {
    const g = (window as unknown as W).__epochGame; const u = g.units.find((x: any) => x.id === id);
    return { fortifying: !!(u.fortified || u.orders === 'fortify'), moved: g.selectedUnitId !== id };
  }, ids)).toEqual({ fortifying: true, moved: true });
});

test('CITY-HOVER-NO-ODDS: hovering an enemy city beside an attacker shows odds vs its best defender', async ({ page }) => {
  await tiny(page);
  const d = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const p = g.config.playerCivId;
    const ec = g.cities.find((c: any) => c.civId !== p);
    g.spawnUnit(ec.civId, 'spearman', ec.x, ec.y);
    const a = g.spawnUnit(p, 'archer', ec.x - 1, ec.y); a.movesLeft = 3; g.selectedUnitId = a.id; w.__epochApp.updateHUD();
    g.cameraX = ec.x; g.cameraY = ec.y; w.__epochApp.requestRender();
    return { ex: ec.x, ey: ec.y };
  });
  await page.waitForTimeout(300);
  const pt = await page.evaluate(([tx, ty]) => { const w = window as unknown as W; const g = w.__epochGame; const r = w.__epochApp.renderer; const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20); const rect = r.canvas.getBoundingClientRect(); return { x: rect.left + s.x, y: rect.top + s.y }; }, [d.ex, d.ey]);
  await page.mouse.move(pt.x - 40, pt.y); await page.mouse.move(pt.x, pt.y, { steps: 3 }); await page.waitForTimeout(250);
  const tip = await page.evaluate(() => (window as any).__epochApp.renderer.canvas.title as string);
  expect(tip).toMatch(/at war · \d+% vs \w+/);
});

test('SETTLER-GOTO-TOO-CLOSE: setting a Settler Goto beside a city warns at once', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    const s = g.spawnUnit(p, 'settler', city.x + 4, city.y);
    s.movesLeft = 1;
    g.setGoto(s, city.x + 1, city.y);
    const lines = g.logEntries.map((e: any) => e.text).filter((t: string) => /ordered to Goto/.test(t));
    return { line: lines[lines.length - 1] ?? '', status: g.statusMessage ?? '', city: city.name };
  });
  expect(r.line).toContain(`Too close to ${r.city} to found a city there.`);
  expect(r.status).toMatch(/too close/i);
});
