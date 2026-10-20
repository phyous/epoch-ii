import { test, expect, type Page } from '@playwright/test';

/**
 * SAVE-NAME-FIRST-KEY-COMMITS — typing a save name never commits mid-string.
 * FOOD-DISPLAY-ZERO-STILL-STARVES — celebrating must not fake +1 food on the city screen.
 * HERALD-SKIP-MAY-SKIP-UNIT — herald Skip dismisses only the herald, not the unit.
 * AI-GOV-OSCILLATION — restoring Senate does not re-collapse in the same economy tick.
 * STARVE-WARN-WRONG-UNIT — starve foresight names Engineers/Settler the engine will disband.
 * RIGHTCLICK-FOREIGN-ISSUES-GOTO — right-click a foreign unit inspects; does not Goto.
 */

type W = Window & { __epochGame: any; __epochApp: any; __epochPres?: boolean };

async function boot(page: Page, opts: { pres?: boolean } = {}): Promise<void> {
  await page.addInitScript((pres) => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    (window as unknown as W).__epochPres = !!pres;
  }, opts.pres === true);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

function namedHas(page: Page, name: string) {
  return page.evaluate((n) => {
    const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index') || '{}') as Record<string, { name?: string }>;
    return Object.values(idx).some((m) => (m.name || '').toLowerCase() === n.toLowerCase());
  }, name);
}

function clearNamed(page: Page) {
  return page.evaluate(() => {
    const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index') || '{}') as Record<string, unknown>;
    for (const k of Object.keys(idx)) {
      if (String(k).startsWith('epoch-ii-named-')) {
        localStorage.removeItem(k);
        delete idx[k];
      }
    }
    localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
  });
}

test.describe('SAVE-NAME-FIRST-KEY-COMMITS', () => {
  test('typing a full name never commits mid-string; form submit is ignored; Enter saves', async ({ page }) => {
    await boot(page);
    await clearNamed(page);
    await page.keyboard.press('Control+s');
    const input = page.getByTestId('save-name-input');
    await input.waitFor();
    await input.click();
    await input.fill('');
    await input.pressSequentially('fgb114-end', { delay: 30 });
    await expect(input).toHaveValue('fgb114-end');
    await expect(input).toBeFocused();
    expect(await namedHas(page, 'fgb')).toBe(false);
    expect(await namedHas(page, 'fgb114-end')).toBe(false);

    // A spurious form submit (the old type=submit path) must not commit a partial name.
    await page.evaluate(() => {
      const form = document.querySelector('[data-testid="save-named-form"]') as HTMLFormElement | null;
      const inp = document.querySelector('[data-testid="save-name-input"]') as HTMLInputElement | null;
      if (inp) inp.value = 'fgb';
      form?.requestSubmit();
    });
    expect(await namedHas(page, 'fgb')).toBe(false);
    // Restore the full name and commit with Enter.
    await input.fill('fgb114-end');
    await input.press('Enter');
    await expect.poll(() => namedHas(page, 'fgb114-end')).toBe(true);
    expect(await namedHas(page, 'fgb')).toBe(false);
  });
});

test.describe('FOOD-DISPLAY-ZERO-STILL-STARVES', () => {
  test('celebrating does not add a phantom +1 food to the city-screen net', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const app = (window as unknown as W).__epochApp;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
      city.size = 5;
      city.food = 0;
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      for (const u of [...g.units]) {
        if (u.homeCityId === city.id && g.getUnitType(u.typeId).settler) g.removeUnit(u, 'disband');
      }
      const real = g.refreshCityMood.bind(g);
      g.refreshCityMood = (c: any, y?: any) => {
        real(c, y);
        if (c.id === city.id) c.celebrating = true;
      };
      (window as unknown as W & { __foodMoodRestore?: any }).__foodMoodRestore = real;
      app.openCityById(city.id);
    });
    await page.getByTestId('city-modal').waitFor();
    await page.getByTestId('btn-city-autoassign').click();
    const nums = await page.evaluate(() => {
      const netEl = document.querySelector('[data-testid="yield-food-net"]');
      const prodEl = document.querySelector('[data-testid="yield-food-produced"]');
      const eatEl = document.querySelector('[data-testid="yield-food-eaten"]');
      const parseSigned = (s: string) => {
        const t = s.replace(/,/g, '').replace('−', '-').replace(/[^\d+-]/g, '');
        return parseInt(t, 10);
      };
      const produced = parseInt((prodEl?.textContent || '').replace(/\D/g, ''), 10);
      const eaten = parseInt(((eatEl?.textContent || '').match(/(\d+)\s*eaten/) || [])[1] || '0', 10);
      const shown = parseSigned(netEl?.textContent || '0');
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
      const real = (window as unknown as W & { __foodMoodRestore?: any }).__foodMoodRestore;
      if (real) g.refreshCityMood = real;
      return { produced, eaten, shown, celebrating: !!city.celebrating };
    });
    expect(nums.celebrating).toBe(true);
    expect(nums.produced).toBeGreaterThan(0);
    expect(nums.eaten).toBeGreaterThan(0);
    expect(nums.shown).toBe(nums.produced - nums.eaten);
  });
});

test.describe('HERALD-SKIP-MAY-SKIP-UNIT', () => {
  test('clicking herald Skip dismisses the herald without skipping the selected unit', async ({ page }) => {
    await boot(page, { pres: true });
    const before = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const app = (window as unknown as W).__epochApp;
      let u = g.units.find((x: any) => x.civId === g.config.playerCivId && g.unitNeedsOrders(x));
      if (!u) u = g.units.find((x: any) => x.civId === g.config.playerCivId);
      if (!u) return null;
      u.movesLeft = Math.max(2, u.movesLeft || 0);
      u.orders = 'none';
      u.fortified = false;
      g.selectedUnitId = u.id;
      app.screen = 'playing';
      g.screen = 'playing';
      app.updateHUD();
      return { id: u.id, moves: u.movesLeft, orders: u.orders };
    });
    expect(before).not.toBeNull();
    await page.evaluate(() => (window as unknown as W).__epochApp.debugDiploEvent('demand-tribute'));
    await expect(page.getByTestId('herald')).toBeVisible();
    const box = await page.getByTestId('pres-skip').boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    // HERALD-SKIP-MAY-SKIP-UNIT: pointerdown alone must not dismiss (base finished on
    // pointerdown, then the click fell through to Skip Unit under the banner).
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await expect(page.getByTestId('herald')).toBeVisible();
    await page.mouse.up();
    await expect(page.getByTestId('herald')).toHaveCount(0);
    const after = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.id === id);
      return u ? { id: u.id, moves: u.movesLeft, orders: u.orders } : null;
    }, before!.id);
    expect(after).not.toBeNull();
    expect(after!.moves).toBe(before!.moves);
    expect(after!.orders).toBe('none');
  });
});

test.describe('AI-GOV-OSCILLATION', () => {
  test('restoring Senate does not re-collapse in the same economy tick', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const foe = g.civs.find((c: any) => c.id !== g.config.playerCivId && c.alive && !c.isBarbarian)!;
      foe.government = 'autocracy';
      foe.pendingGovernment = 'senate';
      foe.anarchyTurns = 1;
      foe.anarchyOedo = false;
      for (const c of g.cities) if (c.civId === foe.id) c.disorderTurns = 5;
      const me = g.civs[g.config.playerCivId];
      if (Array.isArray(me.met) && !me.met.includes(foe.id)) me.met.push(foe.id);
      (me.embassies ??= []).push(foe.id); // LOG-FOG-ALLOWLIST: their city news needs an embassy
      g.logEntries = [];
      g.processCivEconomy(foe);
      return {
        gov: foe.government,
        anarchyTurns: foe.anarchyTurns,
        pending: foe.pendingGovernment,
        disorder: g.cities.filter((c: any) => c.civId === foe.id).map((c: any) => c.disorderTurns),
        restore: g.logEntries.filter((e: any) => /Order restored/i.test(e.text)).length,
        topple: g.logEntries.filter((e: any) => /topple|fall into anarchy/i.test(e.text)).length,
      };
    });
    expect(r.gov).toBe('senate');
    expect(r.anarchyTurns).toBe(0);
    expect(r.pending).toBeNull();
    expect(r.disorder.every((d: number) => d === 0)).toBe(true);
    expect(r.restore).toBe(1);
    expect(r.topple).toBe(0);
  });
});

test.describe('STARVE-WARN-WRONG-UNIT', () => {
  test('foresight names Engineers when that is the unit the engine will disband', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const app = (window as unknown as W).__epochApp;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
      // Clear other food-support units; leave Engineers only.
      for (const u of [...g.units]) {
        if (u.homeCityId === city.id && g.getUnitType(u.typeId).settler) g.removeUnit(u, 'disband');
      }
      const eng = g.spawnUnit(g.config.playerCivId, 'engineers', city.x, city.y);
      eng.homeCityId = city.id;
      // Force a food deficit next turn.
      city.size = 4;
      city.food = 0;
      city.worked = [];
      city.specialists = { entertainer: city.size, taxman: 0, scientist: 0 };
      g.refreshCityMood(city);
      // WARN-DISBAND-FALSE-ALARM (b176-4): all-entertainer layouts are re-arranged (and fed) by
      // the engine at End Turn, so foresight rightly stays quiet; this test is about which unit
      // is named, so take the deficit as one the turn check cannot fix.
      g.turnCheckFeeds = () => false;
      const warns = app.foresightWarnings().map((w: any) => w.text);
      // Engine pick matches the warning.
      const pick = g.supportedUnits(city).find((u: any) => g.getUnitType(u.typeId).settler);
      return {
        warns,
        pick: pick ? g.getUnitType(pick.typeId).name : null,
        engId: eng.id,
      };
    });
    expect(r.pick).toBe('Engineers');
    expect(r.warns.some((t: string) => /Engineers will be disbanded next turn/.test(t))).toBe(true);
    expect(r.warns.some((t: string) => /a Settler will be disbanded/.test(t))).toBe(false);
  });
});

test.describe('RIGHTCLICK-FOREIGN-ISSUES-GOTO', () => {
  test('right-clicking a foreign unit opens tile info and does not issue Goto', async ({ page }) => {
    await boot(page);
    const setup = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const app = (window as unknown as W).__epochApp;
      const pid = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === pid)!;
      const foe = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian)!;
      // Own Engineers selected; foreign Rifleman two tiles east.
      for (const u of [...g.units]) {
        if (u.x === home.x + 2 && u.y === home.y) g.removeUnit(u, 'disband');
      }
      const eng = g.spawnUnit(pid, 'engineers', home.x, home.y);
      eng.movesLeft = 2;
      eng.orders = 'none';
      eng.fortified = false;
      eng.gotoPath = null;
      g.selectedUnitId = eng.id;
      const fx = home.x + 2;
      const fy = home.y;
      const rifle = g.spawnUnit(foe.id, 'rifleman', fx, fy);
      // Ensure the tile is visible so unitVisibleTo passes.
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const t = g.map.tiles[fy + dy]?.[fx + dx];
        if (t) {
          t.visible[pid] = true;
          t.explored[pid] = true;
        }
      }
      g.cameraX = home.x;
      g.cameraY = home.y;
      app.updateHUD();
      const r = app.renderer;
      const s = r.tileToScreen(fx, fy, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
      const rect = r.canvas.getBoundingClientRect();
      return {
        engId: eng.id,
        rifleId: rifle.id,
        fx,
        fy,
        clientX: rect.left + s.x,
        clientY: rect.top + s.y,
      };
    });
    await page.mouse.click(setup.clientX, setup.clientY, { button: 'right' });
    await expect(page.getByTestId('tile-info')).not.toHaveClass(/hidden/);
    const after = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.id === id);
      return {
        orders: u?.orders,
        goto: u?.gotoPath,
        selected: g.selectedUnitId,
      };
    }, setup.engId);
    expect(after.selected).toBe(setup.engId);
    expect(after.orders).toBe('none');
    expect(after.goto).toBeNull();
  });
});
