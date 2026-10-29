import { test, expect } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

/** b177 lows (PR B). */
test('SETTLER-GOTO-SILENT-DROP: a Goto the Settler cannot take is refused out loud, never dropped in silence', async ({ page }) => {
  await tiny(page);
  const d = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    for (const row of g.map.tiles) for (const t of row) t.explored[pid] = true;
    const c = g.cities.find((x: any) => x.civId === pid);
    const u = g.spawnUnit(pid, 'settler', c.x, c.y);
    // A land tile cut off by water on every side (Settlers have no ship).
    let goal: { x: number; y: number } | null = null;
    for (let y = 2; y < g.map.height - 2 && !goal; y++)
      for (let x = 2; x < g.map.width - 2 && !goal; x++) {
        if (Math.max(Math.abs(x - c.x), Math.abs(y - c.y)) < 5) continue;
        const t = g.map.tiles[y][x];
        if (t.terrain === 'ocean' || g.cityAt(x, y) || g.unitsAt(x, y).length) continue;
        let ok = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && (g.cityAt(x + dx, y + dy) || g.unitsAt(x + dx, y + dy).length)) ok = false;
        if (!ok) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) g.map.tiles[y + dy][x + dx].terrain = 'ocean';
        goal = { x, y };
      }
    if (!goal) return null;
    g.selectedUnitId = u.id;
    a.gotoPreview = { unitId: u.id, x: goal.x, y: goal.y, gx: goal.x, gy: goal.y, intent: null };
    a.confirmGotoPreview();
    return { orders: u.orders };
  });
  test.skip(!d, 'no unreachable land tile on this map');
  expect(d!.orders).not.toBe('goto');
  await expect(page.getByTestId('ui-toast')).toContainText(/no route|cannot go/i);
});

test.describe('b177-lows', () => {
  test('GOTO-WATER-BOARD-HINT: a land Goto refused across water names the ship nearby', async ({ page }) => {
    await tiny(page);
    const msg = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      for (const row of g.map.tiles) for (const t of row) t.explored[pid] = true;
      const c = g.cities.find((x: any) => x.civId === pid);
      const u = g.spawnUnit(pid, 'warrior', c.x, c.y);
      g.spawnUnit(pid, 'trireme', c.x, c.y);
      // A land tile cut off by water.
      for (let y = 2; y < g.map.height - 2; y++)
        for (let x = 2; x < g.map.width - 2; x++) {
          if (Math.max(Math.abs(x - c.x), Math.abs(y - c.y)) < 5) continue;
          if (g.map.tiles[y][x].terrain === 'ocean' || g.cityAt(x, y) || g.unitsAt(x, y).length) continue;
          let ok = true;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && (g.cityAt(x + dx, y + dy) || g.unitsAt(x + dx, y + dy).length)) ok = false;
          if (!ok) continue;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) g.map.tiles[y + dy][x + dx].terrain = 'ocean';
          g.statusMessage = '';
          g.setGoto(u, x, y);
          return g.statusMessage;
        }
      return null;
    });
    test.skip(msg === null, 'no tile to cut off');
    expect(msg).toMatch(/Move onto the Trireme (?:near|in) \w+ to board/);
  });

  test('PROD-PENALTY-CLOSES-CITY: the city screen stays open after the change-production penalty dialog', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.production = 'warrior';
      c.shields = 10;
      c.shieldCat = 'unit';
      c.preSwitchShields = null;
      c.buildings = c.buildings.filter((b: string) => b !== 'barracks');
      g.selectedCityId = c.id;
      w.__epochApp.cityCatalog = true;
      w.__epochApp.cityProdTab = 'buildings';
      w.__epochApp.showCity();
    });
    for (const choice of ['yes', 'no'] as const) {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
        c.production = 'warrior'; c.shields = 10; c.shieldCat = 'unit'; c.preSwitchShields = null;
        w.__epochApp.cityCatalog = true;
        w.__epochApp.cityProdTab = 'buildings';
        w.__epochApp.showCity();
      });
      await page.locator('[data-testid="prod-list"] [data-prod="barracks"]').first().dblclick();
      await page.getByTestId(`prod-switch-confirm-${choice}`).click();
      await page.waitForTimeout(300);
      await expect(page.getByTestId('city-modal')).toBeVisible();
    }
  });
});

test('GOTO-SURVIVES-UNLOAD: Unload all clears the Goto orders the cargo carried', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    for (let y = 2; y < g.map.height - 2; y++)
      for (let x = 2; x < g.map.width - 2; x++) {
        const t = g.map.tiles[y][x];
        if (t.terrain !== 'ocean' || g.unitsAt(x, y).length) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const l = g.map.tiles[y + dy]?.[x + dx];
          if (!l || l.terrain === 'ocean' || g.cityAt(x + dx, y + dy) || g.unitsAt(x + dx, y + dy).length) continue;
          const ship = g.spawnUnit(pid, 'trireme', x, y);
          const u = g.spawnUnit(pid, 'warrior', x, y);
          ship.cargo = [u.id]; u.embarkedOn = ship.id;
          u.orders = 'goto'; u.gotoPath = [{ x: x, y: y }, { x: x + dx, y: y + dy }];
          const n = g.unloadAll(ship, x + dx, y + dy);
          return { n, orders: u.orders, path: u.gotoPath };
        }
      }
    return null;
  });
  test.skip(!r, 'no coast');
  expect(r!.n).toBe(1);
  expect(r!.orders).not.toBe('goto');
  expect(r!.path).toBeNull();
});

test('FOREIGN-STACK-SHARE: a foreign city destroyed in view of the player is in the player log', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId !== pid);
    const other = g.civs.find((v: any, i: number) => v && i !== pid && i !== c.civId && i < 8);
    if (!c || !other) return null;
    const oid = g.civs.indexOf(other);
    g.map.tiles[c.y][c.x].visible[pid] = true;
    c.size = 0;
    const by = g.spawnUnit(oid, 'warrior', c.x, c.y);
    g.captureCity(c, by);
    return g.logEntries.filter((e: any) => /was destroyed by/.test(e.text) && (!e.civIds || e.civIds.includes(pid))).length;
  });
  test.skip(r === null, 'no third civ');
  expect(r).toBeGreaterThan(0);
});

test('IRON-WORKING-LEGION: Iron Working unlocks the Legion (Civ II name), not a Swordsman', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    return { name: g.getUnitType('swordsman').name };
  });
  expect(r.name).toBe('Legion');
});

test('SETTLER-SENTRY: a selected Settler has Sentry on the main bar, and Skip stays off the ticker', async ({ page }) => {
  await tiny(page);
  const quiet = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid);
    const u = g.spawnUnit(pid, 'settler', c.x, c.y);
    const s = g.spawnUnit(pid, 'settler', c.x, c.y);
    const before = g.statusMessage;
    g.skipUnit(s);
    const e = g.logEntries[g.logEntries.length - 1];
    g.selectedUnitId = u.id;
    w.__epochApp.updateHUD();
    return { ticker: g.statusMessage === before };
  });
  expect(quiet.ticker).toBe(true);
  await expect(page.getByTestId('btn-sentry')).toBeVisible();
});

test('PROD-PENALTY-HINT: a production row that changes category shows the shield loss before the click', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
    c.production = 'warrior'; c.shields = 10; c.shieldCat = 'unit'; c.preSwitchShields = null;
    c.buildings = c.buildings.filter((b: string) => b !== 'barracks');
    g.selectedCityId = c.id;
    w.__epochApp.cityCatalog = true;
    w.__epochApp.cityProdTab = 'buildings';
    w.__epochApp.showCity();
  });
  await expect(page.locator('[data-testid="prod-list"] [data-prod="barracks"] [data-testid="prod-penalty"]').first()).toHaveText('−5 to switch');
});

test('UNITS-PRESENT: veterans carry a Vet badge and the list is tall enough for a garrison', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid);
    for (let i = 0; i < 6; i++) g.spawnUnit(pid, 'warrior', c.x, c.y).veteran = i === 0 ? 1 : 0;
    g.selectedCityId = c.id;
    w.__epochApp.showCity();
  });
  await expect(page.getByTestId('present-vet').first()).toHaveText('Vet');
  const h = await page.locator('.present-list').first().evaluate((el) => parseFloat(getComputedStyle(el).maxHeight) || 9999);
  expect(h).toBeGreaterThanOrEqual(280);
});

test('HISTORIANS-FIRST-MENU-CLICK: the first click on Menu over the Historians card opens the menu', async ({ page }) => {
  await tiny(page);
  const box = (await page.getByTestId('btn-menu').boundingBox())!;
  await page.evaluate(() => void (window as unknown as W).__epochApp.moments.demo('historians'));
  await expect(page.locator('.mo-layer.mo-k-historians')).toBeVisible();
  await page.waitForTimeout(900);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
});

test('FORTIFY-AUTOADVANCE-MISCLICK: a double press on Fortify does not fortify the next unit too', async ({ page }) => {
  await tiny(page);
  const ids = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    for (const u of g.units) if (u.civId === pid) { u.movesLeft = 0; }
    const c = g.cities.find((x: any) => x.civId === pid);
    const a = g.spawnUnit(pid, 'warrior', c.x, c.y);
    const b = g.spawnUnit(pid, 'warrior', c.x, c.y);
    g.selectedUnitId = a.id;
    w.__epochApp.updateHUD();
    return { a: a.id, b: b.id };
  });
  await page.getByTestId('btn-fortify').click();
  // The bar hands the selection to the next unit ~450 ms later; a second press just after.
  await expect.poll(() => page.evaluate((b) => (window as unknown as W).__epochGame.selectedUnitId === b, ids.b), { intervals: [20] }).toBe(true);
  await page.getByTestId('btn-fortify').click();
  const r = await page.evaluate((ids) => {
    const g = (window as unknown as W).__epochGame;
    const f = (id: number) => g.units.find((u: any) => u.id === id).fortified;
    return { a: f(ids.a), b: f(ids.b), sel: g.selectedUnitId };
  }, ids);
  expect(r.a).toBe(true);
  expect(r.b).toBe(false);
});

test('AUTO-BOARD-TOAST: walking a land unit onto our ship says it boarded', async ({ page }) => {
  await tiny(page);
  const ok = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    for (let y = 2; y < g.map.height - 2; y++)
      for (let x = 2; x < g.map.width - 2; x++) {
        const t = g.map.tiles[y][x];
        if (t.terrain !== 'ocean' || g.unitsAt(x, y).length) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const l = g.map.tiles[y + dy]?.[x + dx];
          if (!l || l.terrain === 'ocean' || g.cityAt(x + dx, y + dy) || g.unitsAt(x + dx, y + dy).length) continue;
          g.spawnUnit(pid, 'trireme', x, y);
          const u = g.spawnUnit(pid, 'warrior', x + dx, y + dy);
          u.movesLeft = 1;
          g.selectedUnitId = u.id;
          g.moveUnit(u, x, y);
          w.__epochApp.updateHUD();
          return u.embarkedOn != null;
        }
      }
    return null;
  });
  test.skip(ok === null, 'no coast');
  expect(ok).toBe(true);
  await expect(page.getByTestId('ui-toast')).toContainText(/boarded the Trireme/);
});

test('ENEMY-CITY-HOVER-TIP: hovering a foreign city names it with no unit selected', async ({ page }) => {
  await tiny(page);
  const p = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const r = w.__epochApp.renderer;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId !== pid);
    for (const row of g.map.tiles) for (const t of row) t.explored[pid] = true;
    g.selectedUnitId = null;
    g.cameraX = c.x; g.cameraY = c.y;
    w.__epochApp.updateHUD();
    w.__epochApp.requestRender();
    const s = r.tileToScreen(c.x, c.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const rect = r.canvas.getBoundingClientRect();
    return { x: rect.left + s.x, y: rect.top + s.y, name: c.name };
  });
  await page.waitForTimeout(200);
  await page.mouse.move(p.x - 5, p.y - 5);
  await page.mouse.move(p.x, p.y);
  await expect(page.locator('canvas[data-hover-city]').first()).toHaveAttribute('data-hover-city', new RegExp(p.name));
});

test('ZERO-SHIELD-FIX-HINT: a 0-shield city names the units eating its shields and the fix', async ({ page }) => {
  await tiny(page);
  const t = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid);
    for (let i = 0; i < 2; i++) g.spawnUnit(pid, 'warrior', c.x, c.y).homeCityId = c.id;
    const y0 = g.cityYield.bind(g);
    g.cityYield = (cc: any) => ({ ...y0(cc), shields: 2, upkeepShields: 2 });
    g.cityNetShields = () => 0;
    return w.__epochApp.zeroShieldReason(c);
  });
  expect(t).toMatch(/Warriors/);
  expect(t).toMatch(/Fix: disband or rehome/);
});

test('ADVISOR-CARD-FORCE: the Marshal card can be forced; Thank you closes it without touching the map', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => void (window as unknown as W).__epochApp.moments.demo('advice-marshal'));
  const pop = page.getByTestId('advisor-popup');
  await expect(pop).toContainText('The Marshal');
  const sel = await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId);
  await page.getByTestId('advisor-popup-dismiss').click();
  await expect(pop).toHaveCount(0, { timeout: 2000 });
  const after = await page.evaluate(() => ({ sel: (window as unknown as W).__epochGame.selectedUnitId, pv: !!(window as unknown as W).__epochApp.gotoPreview }));
  expect(after).toEqual({ sel, pv: false });
});

test('ADVISOR-CARD-FORCE: a self-closing advisor card can be forced and closes by itself', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => void (window as unknown as W).__epochApp.moments.demo('advice-auto'));
  const pop = page.getByTestId('advisor-popup');
  await expect(pop).toBeVisible();
  await expect(pop).toHaveCount(0, { timeout: 8000 });
});

test('SAVENAME-CLICK-IN-FOCUSED: one click in the untouched default name, then typing, replaces it', async ({ page }) => {
  await tiny(page);
  await page.keyboard.press('Control+s');
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeFocused();
  const b = (await input.boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.6, b.y + b.height / 2);
  await page.keyboard.type('myname');
  await expect(input).toHaveValue('myname');
});
