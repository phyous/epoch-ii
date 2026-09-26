import { test, expect, type Page } from '@playwright/test';
import { hudItem } from './hud-helpers'; // design wave 2: file/audio actions live in the ☰ menu

/**
 * great/gaps: carriers carry aircraft (land, sail, launch), choose-tile unload
 * (mouse + touch), load confirmation, Civilopedia body-text search.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** Client coords of a map tile centre. */
async function tileClient(page: Page, x: number, y: number) {
  return page.evaluate(
    ([tx, ty]) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const r = w.__epochApp.renderer;
      const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
      const rect = r.canvas.getBoundingClientRect();
      return { x: rect.left + s.x, y: rect.top + s.y };
    },
    [x, y]
  );
}

/**
 * Carve a 4×3 bay of ocean (bx..bx+3, by..by+2) with a grassland strip on its west
 * edge (x = bx-1), clear of cities and units, explored and centred on screen.
 */
async function bay(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const free = (x0: number, y0: number) => {
      for (let y = y0 - 2; y <= y0 + 4; y++) {
        for (let x = x0 - 3; x <= x0 + 5; x++) {
          if (x < 0 || y < 0 || x >= g.map.width || y >= g.map.height) return false;
          if (g.cities.some((c: any) => Math.abs(c.x - x) <= 1 && Math.abs(c.y - y) <= 1)) return false;
        }
      }
      return true;
    };
    let bx = -1;
    let by = -1;
    for (let y = 2; y < g.map.height - 5 && bx < 0; y++) {
      for (let x = 4; x < g.map.width - 6; x++) {
        if (free(x, y)) {
          bx = x;
          by = y;
          break;
        }
      }
    }
    for (let y = by - 2; y <= by + 4; y++) {
      for (let x = bx - 3; x <= bx + 5; x++) {
        const t = g.map.tiles[y][x];
        const sea = x >= bx && x <= bx + 3 && y >= by && y <= by + 2;
        t.terrain = sea ? 'ocean' : 'grassland';
        t.river = false;
        t.hut = false;
        t.special = null;
        t.improvement = null;
        t.explored[p] = true;
      }
    }
    g.units = g.units.filter((u: any) => !(u.x >= bx - 3 && u.x <= bx + 5 && u.y >= by - 2 && u.y <= by + 4));
    g.cameraX = bx;
    g.cameraY = by + 1;
    g.refreshVision();
    return { bx, by };
  });
}

test.describe('Carriers and unloading (desktop)', () => {
  test('carrier: fighter rebases onto the deck, sails with it, launches from it', async ({ page }) => {
    await tiny(page);
    const { bx, by } = await bay(page);
    const ids = await page.evaluate(({ bx, by }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      if (!g.playerCiv.techs.includes('advanced_flight')) g.playerCiv.techs.push('advanced_flight');
      const carrier = g.spawnUnit(p, 'carrier', bx + 1, by + 1);
      const fighter = g.spawnUnit(p, 'fighter', bx - 1, by + 1);
      g.selectedUnitId = fighter.id;
      g.refreshVision();
      w.__epochApp.updateHUD();
      return { carrier: carrier.id, fighter: fighter.id };
    }, { bx, by });
    // Rebase highlights the carrier; tapping it lands the fighter on the deck.
    await page.getByTestId('btn-rebase').click();
    const onTargets = await page.evaluate(({ bx, by }) => {
      const t = (window as unknown as W).__epochApp.targetMode;
      return !!t && t.targets.some((q: any) => q.x === bx + 1 && q.y === by + 1);
    }, { bx, by });
    expect(onTargets).toBe(true);
    const deck = await tileClient(page, bx + 1, by + 1);
    await page.mouse.click(deck.x, deck.y + 4);
    const landed = await page.evaluate((ids) => {
      const g = (window as unknown as W).__epochGame;
      const f = g.units.find((u: any) => u.id === ids.fighter);
      const c = g.units.find((u: any) => u.id === ids.carrier);
      return { on: f.embarkedOn, cargo: c.cargo.includes(f.id), fuel: f.fuel, max: f.maxFuel };
    }, ids);
    expect(landed.on).toBe(ids.carrier);
    expect(landed.cargo).toBe(true);
    expect(landed.fuel).toBe(landed.max);

    // Carrier selected: the air wing shows as a cargo chip; the carrier sails, the fighter rides along.
    await page.evaluate((ids) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = ids.carrier;
      w.__epochApp.updateHUD();
    }, ids);
    await expect(page.getByTestId('btn-cargo-unit')).toHaveCount(1);
    await expect(page.getByTestId('air-wing')).toContainText('1/');
    const sea = await tileClient(page, bx + 2, by + 1);
    await page.mouse.click(sea.x, sea.y + 4);
    const sailed = await page.evaluate((ids) => {
      const g = (window as unknown as W).__epochGame;
      const f = g.units.find((u: any) => u.id === ids.fighter);
      const c = g.units.find((u: any) => u.id === ids.carrier);
      return { c: [c.x, c.y], f: [f.x, f.y], on: f.embarkedOn };
    }, ids);
    expect(sailed.c).toEqual([bx + 2, by + 1]);
    expect(sailed.f).toEqual(sailed.c);
    expect(sailed.on).toBe(ids.carrier);

    // Next turn (moves restored): pick the fighter from the deck and fly it out.
    await page.evaluate((ids) => {
      const g = (window as unknown as W).__epochGame;
      const f = g.units.find((u: any) => u.id === ids.fighter);
      f.movesLeft = g.unitMoveAllowance(f);
      (window as unknown as W).__epochApp.updateHUD();
    }, ids);
    await page.getByTestId('btn-cargo-unit').click();
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId)).toBe(ids.fighter);
    await expect(page.getByTestId('unit-aboard')).toContainText('Carrier');
    const out = await tileClient(page, bx + 3, by);
    await page.mouse.click(out.x, out.y + 4);
    const launched = await page.evaluate((ids) => {
      const g = (window as unknown as W).__epochGame;
      const f = g.units.find((u: any) => u.id === ids.fighter);
      const c = g.units.find((u: any) => u.id === ids.carrier);
      return { f: [f.x, f.y], on: f.embarkedOn, cargo: c.cargo.length };
    }, ids);
    expect(launched.on).toBeNull();
    expect(launched.cargo).toBe(0);
    expect(launched.f).toEqual([bx + 3, by]);
  });

  test('unload: click land next to a loaded transport lands all cargo; a cargo chip lands one unit', async ({ page }) => {
    await tiny(page);
    const { bx, by } = await bay(page);
    const ids = await page.evaluate(({ bx, by }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ship = g.spawnUnit(p, 'transport_ship', bx, by + 1);
      const a = g.spawnUnit(p, 'warrior', bx - 1, by + 1);
      const b = g.spawnUnit(p, 'warrior', bx - 1, by + 1);
      g.moveUnit(a, bx, by + 1);
      g.moveUnit(b, bx, by + 1);
      a.movesLeft = 1;
      b.movesLeft = 1;
      g.selectedUnitId = ship.id;
      w.__epochApp.updateHUD();
      return { ship: ship.id, a: a.id, b: b.id, aboard: ship.cargo.length };
    }, { bx, by });
    expect(ids.aboard).toBe(2);
    await expect(page.getByTestId('btn-disembark')).toBeVisible();
    await expect(page.getByTestId('btn-cargo-unit')).toHaveCount(2);
    // One unit: chip, then its landing tile.
    await page.getByTestId('btn-cargo-unit').first().click();
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId)).toBe(ids.a);
    const north = await tileClient(page, bx - 1, by);
    await page.mouse.click(north.x, north.y + 4);
    const one = await page.evaluate((ids) => {
      const g = (window as unknown as W).__epochGame;
      const a = g.units.find((u: any) => u.id === ids.a);
      const b = g.units.find((u: any) => u.id === ids.b);
      return { a: [a.x, a.y, a.embarkedOn], b: b.embarkedOn };
    }, ids);
    expect(one.a).toEqual([bx - 1, by, null]);
    expect(one.b).toBe(ids.ship);
    // All cargo: select the ship, click another land tile.
    await page.evaluate((ids) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = ids.ship;
      w.__epochApp.updateHUD();
    }, ids);
    const south = await tileClient(page, bx - 1, by + 2);
    await page.mouse.click(south.x, south.y + 4);
    const all = await page.evaluate((ids) => {
      const g = (window as unknown as W).__epochGame;
      const b = g.units.find((u: any) => u.id === ids.b);
      const s = g.units.find((u: any) => u.id === ids.ship);
      return { b: [b.x, b.y, b.embarkedOn], left: s.cargo.length, ship: [s.x, s.y] };
    }, ids);
    expect(all.b).toEqual([bx - 1, by + 2, null]);
    expect(all.left).toBe(0);
    expect(all.ship).toEqual([bx, by + 1]); // the ship stayed put
  });

  test('Landing Corps attack straight from the ship; others are told to land first', async ({ page }) => {
    await tiny(page);
    const { bx, by } = await bay(page);
    const r = await page.evaluate(({ bx, by }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const e = g.cities.find((c: any) => c.civId !== p).civId;
      if (!g.playerCiv.atWar.includes(e)) {
        g.playerCiv.atWar.push(e);
        g.civs[e].atWar.push(p);
      }
      const ship = g.spawnUnit(p, 'transport_ship', bx, by + 1);
      const m = g.spawnUnit(p, 'marines', bx - 1, by);
      const w2 = g.spawnUnit(p, 'warrior', bx - 1, by);
      g.moveUnit(m, bx, by + 1);
      g.moveUnit(w2, bx, by + 1);
      m.movesLeft = 1;
      w2.movesLeft = 1;
      const foe = g.spawnUnit(e, 'warrior', bx - 1, by + 1);
      g.refreshVision();
      g.selectedUnitId = w2.id;
      const warriorPv = w.__epochApp.attackPreviewAt(bx - 1, by + 1);
      g.selectedUnitId = m.id;
      const marinePv = w.__epochApp.attackPreviewAt(bx - 1, by + 1);
      w.__epochApp.updateHUD();
      return { foe: foe.id, m: m.id, warrior: warriorPv?.kind, marine: marinePv?.kind };
    }, { bx, by });
    expect(r.warrior).toBe('blocked');
    expect(r.marine).toBe('fight');
    const foeTile = await tileClient(page, bx - 1, by + 1);
    await page.mouse.click(foeTile.x, foeTile.y + 4);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as W).__epochGame.combatFeedbackSeq))
      .toBeGreaterThan(0);
  });

  test('load asks for confirmation while a game is in progress', async ({ page }) => {
    await tiny(page);
    const turn0 = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      g.save();
      return g.turn;
    });
    await (await hudItem(page, 'btn-load')).click();
    await expect(page.getByTestId('load-confirm')).toBeVisible();
    await expect(page.getByTestId('load-confirm')).toContainText(`turn ${turn0}`);
    const before = await page.evaluate(() => {
      const w = window as unknown as W;
      (w as any).__marker = w.__epochGame;
      return true;
    });
    expect(before).toBe(true);
    await page.getByTestId('load-confirm-no').click();
    await expect(page.getByTestId('load-confirm')).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__marker === (window as unknown as W).__epochGame)).toBe(true);
    await (await hudItem(page, 'btn-load')).click();
    await page.getByTestId('load-confirm-yes').click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game loaded/i);
    expect(await page.evaluate(() => (window as any).__marker === (window as unknown as W).__epochGame)).toBe(false);
  });

  test('Civilopedia search matches body text, not just titles', async ({ page }) => {
    await tiny(page);
    await page.getByTestId('btn-pedia').click();
    await expect(page.getByTestId('pedia-modal')).toBeVisible();
    await page.getByTestId('pedia-search').fill('carrier aircraft');
    await expect(page.getByTestId('pedia-item-carrier')).toBeVisible();
    await page.getByTestId('pedia-search').fill('transport capacity');
    await expect(page.getByTestId('pedia-item-galleon')).toBeVisible();
    await expect(page.getByTestId('pedia-item-transport_ship')).toBeVisible();
  });
});

test.describe('Unloading (phone 390x844, touch)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('Unload picks the landing tile by tap; tapping land next to the ship also unloads', async ({ page }) => {
    await tiny(page);
    const { bx, by } = await bay(page);
    const ids = await page.evaluate(({ bx, by }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ship = g.spawnUnit(p, 'transport_ship', bx, by + 1);
      const a = g.spawnUnit(p, 'warrior', bx - 1, by + 1);
      g.moveUnit(a, bx, by + 1);
      g.selectedUnitId = ship.id;
      w.__epochApp.updateHUD();
      return { ship: ship.id, a: a.id };
    }, { bx, by });
    await page.getByTestId('btn-disembark').click();
    const tm = await page.evaluate(() => {
      const t = (window as unknown as W).__epochApp.targetMode;
      return t ? { kind: t.kind, n: t.targets.length } : null;
    });
    expect(tm).toEqual({ kind: 'unload', n: 3 });
    await expect(page.getByTestId('goto-hint')).toContainText(/Unload/);
    const pt = await tileClient(page, bx - 1, by + 2);
    await page.touchscreen.tap(pt.x, pt.y + 4);
    const a = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.id === id);
      return [u.x, u.y, u.embarkedOn, (window as unknown as W).__epochApp.targetMode];
    }, ids.a);
    expect(a).toEqual([bx - 1, by + 2, null, null]);

    // Board a second unit, then just tap land next to the ship (no Unload button).
    const b = await page.evaluate(({ bx, by, ship }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const u = g.spawnUnit(p, 'warrior', bx - 1, by);
      g.moveUnit(u, bx, by + 1);
      g.selectedUnitId = ship;
      w.__epochApp.updateHUD();
      return u.id;
    }, { bx, by, ship: ids.ship });
    // Straight left of the ship (tiles above it sit behind the ship's sprite).
    const west = await tileClient(page, bx - 1, by + 2);
    await page.touchscreen.tap(west.x, west.y + 4);
    // Land just behind the ship (its sprite overlaps that tile) still unloads there.
    const c = await page.evaluate(({ bx, by, ship }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const u = g.spawnUnit(g.config.playerCivId, 'warrior', bx - 1, by);
      g.moveUnit(u, bx, by + 1);
      g.selectedUnitId = ship;
      w.__epochApp.updateHUD();
      return u.id;
    }, { bx, by, ship: ids.ship });
    const behind = await tileClient(page, bx - 1, by);
    await page.touchscreen.tap(behind.x, behind.y + 4);
    const cPos = await page.evaluate((id) => {
      const u = (window as unknown as W).__epochGame.units.find((x: any) => x.id === id);
      return [u.x, u.y, u.embarkedOn];
    }, c);
    expect(cPos).toEqual([bx - 1, by, null]);
    const bPos = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.id === id);
      return [u.x, u.y, u.embarkedOn];
    }, b);
    expect(bPos).toEqual([bx - 1, by + 2, null]);
  });
});
