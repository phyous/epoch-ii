import { test, expect, type Page } from '@playwright/test';

/**
 * QA play99: Go Home / Explore are disabled (with the reason) when they cannot run and the
 * H key obeys the same rule; every More slot is always present (T1, no city yet); an own
 * city's name plate opens the city even with units inside; a tap on a disabled order on a
 * phone says why.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** A Warrior two tiles from the first city on a bare tile, selected. */
async function fieldWarrior(page: Page, opts: { home: boolean; moves: number }) {
  return page.evaluate((opts) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    let x = city.x;
    let y = city.y;
    for (const [dx, dy] of [[2, 0], [0, 2], [-2, 0], [0, -2], [2, 2], [-2, -2]]) {
      const t = g.map.tiles[city.y + dy]?.[city.x + dx];
      if (t && t.terrain !== 'ocean' && !g.cityAt(city.x + dx, city.y + dy)) {
        x = city.x + dx;
        y = city.y + dy;
        break;
      }
    }
    g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
    const t = g.map.tiles[y][x];
    t.road = false;
    t.railroad = false;
    t.improvement = null;
    const u = g.spawnUnit(p, 'warrior', x, y);
    u.homeCityId = opts.home ? city.id : null;
    u.movesLeft = opts.moves;
    g.selectedUnitId = u.id;
    g.cameraX = x;
    g.cameraY = y;
    w.__epochApp.updateHUD();
    w.__epochApp.renderActionBar();
    return { id: u.id };
  }, opts);
}

const slot = (page: Page, action: string) =>
  page.evaluate((action) => {
    const b = document.querySelector(`[data-testid="action-sheet-more"] .act-btn[data-action="${action}"]`) as HTMLElement | null;
    return b ? { off: b.getAttribute('aria-disabled') === 'true', nativeOff: b.hasAttribute('disabled'), why: b.dataset.reason ?? '' } : null;
  }, action);

const hasGoto = (page: Page, id: number) =>
  page.evaluate((id) => {
    const g = (window as unknown as W).__epochGame;
    const u = g.units.find((o: any) => o.id === id);
    return !!g.hasActiveGoto(u);
  }, id);

test.describe('play99 More orders (desktop)', () => {
  test('Go Home: disabled with the reason for no home city and for no moves; menu and H key issue no Goto', async ({ page }) => {
    await tiny(page);
    // No home city (moves left).
    const a = await fieldWarrior(page, { home: false, moves: 1 });
    expect(await slot(page, 'gohome')).toEqual({ off: true, nativeOff: false, why: 'No home city.' });
    await page.keyboard.press('h');
    await expect(page.getByTestId('ui-toast')).toContainText('No home city.');
    expect(await hasGoto(page, a.id)).toBe(false);
    // Home city, but no moves left: Go Home and Explore both wait; Pillage says why too.
    const b = await fieldWarrior(page, { home: true, moves: 0 });
    expect(await slot(page, 'gohome')).toEqual({ off: true, nativeOff: false, why: 'No moves left.' });
    expect(await slot(page, 'explore')).toEqual({ off: true, nativeOff: false, why: 'No moves left.' });
    expect((await slot(page, 'pillage'))!.off).toBe(true);
    await page.getByTestId('btn-sheet-more').click();
    await page.locator('[data-testid="action-sheet-more"]:not([hidden]) [data-testid="btn-gohome"]').click({ force: true });
    await expect(page.getByTestId('ui-toast')).toContainText('No moves left.');
    await page.keyboard.press('Escape');
    await page.keyboard.press('h');
    await page.keyboard.press('x');
    const st = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((o: any) => o.id === id);
      return { goto: !!g.hasActiveGoto(u), orders: u.orders ?? null };
    }, b.id);
    expect(st.goto).toBe(false);
    expect(st.orders).not.toBe('explore');
    // With a home and moves: enabled, and it does go.
    const c = await fieldWarrior(page, { home: true, moves: 1 });
    expect((await slot(page, 'gohome'))!.off).toBe(false);
    const before = await page.evaluate((id) => {
      const u = (window as unknown as W).__epochGame.units.find((o: any) => o.id === id);
      return { x: u.x, y: u.y };
    }, c.id);
    await page.keyboard.press('h');
    // It goes: a Goto is set (or the first step is already taken).
    await expect
      .poll(() =>
        page.evaluate(
          ({ id, before }) => {
            const g = (window as unknown as W).__epochGame;
            const u = g.units.find((o: any) => o.id === id);
            return !!g.hasActiveGoto(u) || u.x !== before.x || u.y !== before.y;
          },
          { id: c.id, before }
        )
      )
      .toBe(true);
  });

  test('T1, no city yet: the Go Home slot is still there, disabled (No home city)', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      g.cities = g.cities.filter((c: any) => c.civId !== p);
      g.units = g.units.filter((u: any) => u.civId !== p);
      const u = g.spawnUnit(p, 'warrior', city.x, city.y);
      u.homeCityId = null;
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      w.__epochApp.renderActionBar();
    });
    const acts = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="action-sheet-more"] .act-btn')].map((b) => (b as HTMLElement).dataset.action)
    );
    expect(acts.slice(0, 5)).toEqual(['pillage', 'gohome', 'explore', 'move-all', 'disband']);
    expect(await slot(page, 'gohome')).toEqual({ off: true, nativeOff: false, why: 'No home city.' });
  });
});

for (const vp of [
  { name: 'desktop', width: 1280, height: 800, touch: false },
  { name: '390x844', width: 390, height: 844, touch: true },
]) {
  test.describe(`play99 map + phone (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch });

    test('the name plate of a city with 4 units inside opens the city (the tile keeps the stack panel)', async ({ page }) => {
      await tiny(page);
      const d = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const r = w.__epochApp.renderer;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        g.units = g.units.filter((u: any) => Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 2);
        for (const t of ['warrior', 'warrior', 'archer', 'horseman']) g.spawnUnit(p, t, city.x, city.y);
        g.selectedUnitId = null;
        g.cameraX = city.x;
        g.cameraY = city.y;
        w.__epochApp.updateHUD();
        r.render(g);
        const plate = r.cityPlateRects.get(city.id);
        const cx = r.viewW / 2;
        const cy = r.viewH / 2 + 20;
        const rect = r.canvas.getBoundingClientRect();
        const tc = r.tileToScreen(city.x, city.y, g.cameraX, g.cameraY, g.zoom, cx, cy);
        // Prefer a point on the plate that iso math puts on the city tile itself (the old code
        // opened the stack panel there), else any point on the plate.
        let pick: any = null;
        for (let fy = 0.2; fy < 0.9 && !pick; fy += 0.1) {
          const sx = plate.x + plate.w * 0.5;
          const sy = plate.y + plate.h * fy;
          const t = r.screenToTile(sx, sy, g.cameraX, g.cameraY, g.zoom, cx, cy);
          if (t.x === city.x && t.y === city.y) pick = { sx, sy };
        }
        pick ??= { sx: plate.x + plate.w / 2, sy: plate.y + plate.h / 2 };
        return {
          plate: { x: rect.left + pick.sx, y: rect.top + pick.sy },
          // The city tile well above its plate.
          tile: { x: rect.left + tc.x, y: rect.top + Math.min(tc.y, plate.y) - 4 },
        };
      });
      const tap = async (pt: { x: number; y: number }) => (vp.touch ? page.touchscreen.tap(pt.x, pt.y) : page.mouse.click(pt.x, pt.y));
      await tap(d.plate);
      await expect(page.getByTestId('city-modal')).toBeVisible();
      await expect(page.getByTestId('units-here')).toBeHidden();
      // The city tile itself (above the plate) keeps the units-here panel.
      await page.getByTestId('btn-modal-close').click();
      await expect(page.getByTestId('city-modal')).toHaveCount(0);
      await tap(d.tile);
      await expect(page.getByTestId('units-here')).toBeVisible();
    });

    test('a tap on a disabled Pillage says why (toast and in the sheet)', async ({ page }) => {
      await tiny(page);
      await fieldWarrior(page, { home: true, moves: 1 });
      const more = page.getByTestId('btn-sheet-more');
      if (vp.touch) await more.tap();
      else await more.click();
      const pil = page.locator('[data-testid="action-sheet-more"]:not([hidden]) [data-testid="btn-pillage"]');
      await expect(pil).toBeVisible();
      await expect(pil).toHaveAttribute('aria-disabled', 'true');
      expect(await pil.evaluate((b) => b.hasAttribute('disabled'))).toBe(false);
      const bb = (await pil.boundingBox())!;
      if (vp.touch) await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2);
      else await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
      await expect(page.getByTestId('ui-toast')).toContainText('Nothing to pillage here.');
      await expect(page.getByTestId('act-sheet-why')).toContainText('Nothing to pillage here.');
      // The sheet stays open; nothing was pillaged or ordered.
      await expect(pil).toBeVisible();
      // No native context menu on a long-press: the contextmenu event is cancelled.
      const prevented = await pil.evaluate((b) => {
        const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        b.dispatchEvent(ev);
        return ev.defaultPrevented;
      });
      expect(prevented).toBe(true);
      expect(await pil.evaluate((b) => getComputedStyle(b).getPropertyValue('-webkit-touch-callout') || 'none')).toBe('none');
    });
  });
}
