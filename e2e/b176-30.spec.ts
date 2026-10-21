import { test, expect, type Page } from '@playwright/test';
import { tiny } from './b176-helpers';

type W = any;

const TECHS = ['bronze_working', 'horseback_riding', 'mathematics', 'iron_working', 'the_wheel', 'warrior_code', 'feudalism', 'monarchy', 'chivalry', 'gunpowder', 'navigation', 'map_making', 'seafaring', 'polytheism', 'alphabet', 'writing', 'literacy', 'philosophy', 'leadership', 'conscription', 'astronomy', 'university'];

async function openPicker(page: Page): Promise<void> {
  await page.evaluate((techs) => {
    const w = window as W;
    const g = w.__epochGame;
    for (const t of techs) if (!g.playerCiv.techs.includes(t)) g.playerCiv.techs.push(t);
    const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
    c.production = null;
    w.__epochApp.productionPickerTab = 'units';
    w.__epochApp.maybeShowProductionPicker();
  }, TECHS);
  await expect(page.getByTestId('production-picker')).toBeVisible();
  await page.waitForTimeout(700); // past the click grace window
}

/** Is the row fully inside the visible part of the list? */
async function rowInView(page: Page, id: string): Promise<boolean> {
  return page.evaluate((id) => {
    const list = document.querySelector('[data-testid="production-pick-list"]')!.getBoundingClientRect();
    const r = document.querySelector(`[data-testid="prod-pick-${id}"]`)!.getBoundingClientRect();
    return r.top >= list.top - 1 && r.bottom <= list.bottom + 1;
  }, id);
}

test.describe('b176-30', () => {
  test('PROD-LIST-NO-HIGHLIGHT: a row picked below the fold stays in view and highlighted', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await tiny(page);
    await openPicker(page);
    const ids = await page.locator('[data-testid="production-pick-list"] [data-prod]').evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.prod!));
    const last = ids[ids.length - 1]!;
    const scrolls = await page.evaluate(() => {
      const l = document.querySelector('[data-testid="production-pick-list"]') as HTMLElement;
      return l.scrollHeight > l.clientHeight + 20;
    });
    expect(scrolls).toBe(true);
    await page.getByTestId(`prod-pick-${last}`).scrollIntoViewIfNeeded();
    await page.getByTestId(`prod-pick-${last}`).click();
    await expect(page.getByTestId(`prod-pick-${last}`)).toHaveClass(/selected/);
    expect(await rowInView(page, last)).toBe(true);
    await expect(page.getByTestId('production-begin')).toBeEnabled();
    // Reopened with that choice: its row is scrolled into view.
    await page.evaluate(() => {
      const w = window as W;
      (document.querySelector('[data-testid="overlay"]') as HTMLElement).classList.add('hidden');
      w.__epochApp.maybeShowProductionPicker();
    });
    await expect(page.getByTestId(`prod-pick-${last}`)).toHaveClass(/selected/);
    expect(await rowInView(page, last)).toBe(true);
  });

  test('MENU-STAYS-OPEN: the ☰ menu closes after any item, the sound toggle included', async ({ page }) => {
    await tiny(page);
    await page.getByTestId('btn-menu').click();
    await expect(page.getByTestId('menu-panel')).toBeVisible();
    await page.locator('[data-testid="menu-panel"] [data-testid="btn-mute-sfx"]').click();
    await expect(page.getByTestId('menu-panel')).toBeHidden();
    await page.getByTestId('btn-menu').click();
    await page.locator('[data-testid="menu-panel"] [data-testid="btn-mute-music"]').click();
    await expect(page.getByTestId('menu-panel')).toBeHidden();
  });

  test('MENU-STAYS-OPEN (390): the drawer closes after the sound toggle', async ({ page }) => {
    await tiny(page, { phone: true });
    await page.getByTestId('btn-menu').click();
    await expect(page.getByTestId('play-screen')).toHaveClass(/drawer-open/);
    await page.locator('[data-testid="hud-drawer"] [data-testid="btn-mute-sfx"]').click();
    await expect(page.getByTestId('play-screen')).not.toHaveClass(/drawer-open/);
  });

  test('STARTUP-LOADS-STALE-GAME: an autosave that fails for room never lets Continue resume an older save', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as W;
      const g = w.__epochGame;
      const first = g.autosave();
      g.turn = 50;
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k !== 'epoch-ii-unsaved') {
          const e = new Error('full');
          (e as any).name = 'QuotaExceededError';
          throw e;
        }
        return orig.call(this, k, v);
      };
      try {
        w.__epochApp.runAutosave();
      } finally {
        Storage.prototype.setItem = orig;
      }
      return { first: first.ok };
    });
    expect(r.first).toBe(true);
    await page.goto('/');
    const cont = page.getByTestId('btn-continue');
    await expect(cont).toBeVisible();
    await expect(cont).toContainText('Turn 50 was not saved');
    await cont.click();
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    await expect(page.getByTestId('play-screen')).toHaveCount(0);
  });

  test('STARTUP-LOADS-STALE-GAME: a full ring still autosaves the newer turn over the newest autosave', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as W;
      const g = w.__epochGame;
      g.turn = 10;
      const a = g.autosave();
      g.turn = 11;
      const target = w.__epochSaves?.nextAutoSlot?.() ?? null;
      const orig = Storage.prototype.setItem;
      // The ring's next (empty) slot has no room; overwriting a stored autosave does.
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k.startsWith('epoch-ii-auto-') && this.getItem(k) === null) {
          const e = new Error('full');
          (e as any).name = 'QuotaExceededError';
          throw e;
        }
        return orig.call(this, k, v);
      };
      let b: any;
      try {
        b = g.autosave();
      } finally {
        Storage.prototype.setItem = orig;
      }
      return { a: a.ok, aKey: a.key, b: b.ok, bKey: b.key, target, unsaved: localStorage.getItem('epoch-ii-unsaved') };
    });
    expect(r.a).toBe(true);
    expect(r.b).toBe(true);
    expect(r.bKey).toBe(r.aKey);
    expect(r.unsaved).toBeNull();
    await page.goto('/');
    await expect(page.getByTestId('btn-continue')).toContainText('Turn 11');
  });
});

/** A free land tile next to our capital plus its neighbours' helpers. */
async function setupField(page: Page): Promise<any> {
  return page.evaluate(() => {
    const w = window as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    const tt = g.map.tiles;
    const tile = (x: number, y: number) => (Array.isArray(tt[0]) ? tt[y]?.[x] : tt[y * g.map.width + x]);
    const land = (x: number, y: number) => {
      const t = tile(x, y);
      return t && !['ocean', 'deep_ocean', 'sea', 'lake'].includes(t.terrain) && !g.cityAt(x, y) && !g.unitsAt(x, y).length;
    };
    const spots: { x: number; y: number }[] = [];
    for (let r = 1; r <= 5; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const x = city.x + dx, y = city.y + dy;
          if (Math.max(Math.abs(dx), Math.abs(dy)) === r && land(x, y) && !spots.some((s) => s.x === x && s.y === y)) spots.push({ x, y });
        }
    return { p, city: { x: city.x, y: city.y }, spots };
  });
}

test.describe('b176-30 follow-ups', () => {
  test('WAKE-SPAM: the same foe standing still beside a fortified unit wakes it once', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const tt = g.map.tiles;
      const tile = (x: number, y: number) => (Array.isArray(tt[0]) ? tt[y]?.[x] : tt[y * g.map.width + x]);
      const land = (x: number, y: number) => {
        const t = tile(x, y);
        return t && !['ocean', 'deep_ocean', 'sea', 'lake'].includes(t.terrain) && !g.cityAt(x, y) && !g.unitsAt(x, y).length;
      };
      let a: any = null, b: any = null;
      outer: for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const x = city.x + dx, y = city.y + dy;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 2 || !land(x, y)) continue;
          for (const [ex, ey] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) if (land(x + ex, y + ey) && Math.max(Math.abs(dx + ex), Math.abs(dy + ey)) >= 2) { a = { x, y }; b = { x: x + ex, y: y + ey }; break outer; }
        }
      const sp = g.spawnUnit(p, 'spearman', a.x, a.y);
      const foe = g.spawnUnit(19, 'musketman', b.x, b.y);
      for (const t of [tile(a.x, a.y), tile(b.x, b.y)]) { t.visible[p] = true; t.explored[p] = true; }
      const fort = () => { sp.fortified = true; sp.orders = 'fortify'; };
      fort();
      const n1 = g.wakeSentriesNearEnemies(p).length;
      fort();
      const n2 = g.wakeSentriesNearEnemies(p).length;
      fort();
      const n3 = g.wakeSentriesNearEnemies(p).length;
      // The situation changes (the foe moves): reported again.
      const free = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy })).find((s) => land(s.x, s.y));
      foe.x = free!.x; foe.y = free!.y;
      tile(foe.x, foe.y).visible[p] = true;
      fort();
      const n4 = g.wakeSentriesNearEnemies(p).length;
      return { n1, n2, n3, n4 };
    });
    expect(r).toEqual({ n1: 1, n2: 0, n3: 0, n4: 1 });
  });

  test('CAMERA-JUMPS-TO-TRIREME: after an order the next unit is the nearest one, not a far-off idle unit', async ({ page }) => {
    await tiny(page);
    const f = await setupField(page);
    const r = await page.evaluate((f: any) => {
      const w = window as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      for (const u of g.units) if (u.civId === f.p) u.movesLeft = 0;
      const near = f.spots[0];
      const far = f.spots[f.spots.length - 1];
      const a = g.spawnUnit(f.p, 'warrior', near.x, near.y);
      const farU = g.spawnUnit(f.p, 'warrior', far.x, far.y);
      const nb = f.spots.find((s: any) => Math.max(Math.abs(s.x - near.x), Math.abs(s.y - near.y)) === 1) ?? f.spots[1];
      const nearU = g.spawnUnit(f.p, 'warrior', nb.x, nb.y);
      a.movesLeft = 0;
      g.selectedUnitId = a.id;
      app.selectNextMovableUnit();
      const afterOrder = g.selectedUnitId;
      // An explicit Tab still cycles in list order.
      g.selectedUnitId = a.id;
      app.selectNextMovableUnit({ cycle: true });
      return { afterOrder, tab: g.selectedUnitId, near: nearU.id, far: farU.id };
    }, f);
    expect(r.afterOrder).toBe(r.near);
    expect(r.tab).toBe(r.far);
  });

  test('ODDS-BADGE-FLICKER: the hover odds badge does not blink out on a brief move off the tile', async ({ page }) => {
    await tiny(page);
    const f = await setupField(page);
    const pts = await page.evaluate((f: any) => {
      const w = window as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const a = f.spots.find((s: any) => f.spots.some((o: any) => Math.max(Math.abs(o.x - s.x), Math.abs(o.y - s.y)) === 1));
      const b = f.spots.find((o: any) => Math.max(Math.abs(o.x - a.x), Math.abs(o.y - a.y)) === 1);
      const me = g.spawnUnit(f.p, 'warrior', a.x, a.y);
      g.spawnUnit(19, 'warrior', b.x, b.y);
      const tt = g.map.tiles;
      for (const s of [a, b]) { const t = Array.isArray(tt[0]) ? tt[s.y][s.x] : tt[s.y * g.map.width + s.x]; t.visible[f.p] = true; t.explored[f.p] = true; }
      g.selectedUnitId = me.id;
      g.cameraX = a.x; g.cameraY = a.y;
      app.updateHUD();
      app.requestRender();
      const r = app.renderer;
      const rect = r.canvas.getBoundingClientRect();
      const at = (s: any) => { const p = r.tileToScreen(s.x, s.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20); return { x: rect.left + p.x, y: rect.top + p.y }; };
      return { foe: at(b), mine: at(a) };
    }, f);
    await page.waitForTimeout(300);
    await page.mouse.move(pts.foe.x, pts.foe.y + 6);
    await expect.poll(() => page.evaluate(() => !!(window as W).__epochApp.renderer.oddsPreview)).toBe(true);
    await page.mouse.move(pts.mine.x, pts.mine.y + 6);
    expect(await page.evaluate(() => !!(window as W).__epochApp.renderer.oddsPreview)).toBe(true);
    await page.mouse.move(pts.foe.x, pts.foe.y + 6);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => !!(window as W).__epochApp.renderer.oddsPreview)).toBe(true);
    // Staying away clears it.
    await page.mouse.move(pts.mine.x, pts.mine.y + 6);
    await expect.poll(() => page.evaluate(() => !!(window as W).__epochApp.renderer.oddsPreview)).toBe(false);
  });
});
