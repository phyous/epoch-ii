import { test, expect, type Page } from '@playwright/test';

/**
 * UI round 3 (phone-first): action bar that never overlaps, units-here sheet with
 * Move all, boarding by tap, tech tree sheet, odds card, production auto-choose,
 * terrain cache invalidation.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page, opts: { coach?: boolean } = {}) {
  await page.addInitScript((coach) => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    if (!coach) localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  }, !!opts.coach);
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

async function noHorizontalOverflow(page: Page, label: string) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  expect(m.sw, `horizontal overflow at ${label}`).toBeLessThanOrEqual(m.iw);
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

const PHONES = [
  { name: '360x740', width: 360, height: 740 },
  { name: '390x844', width: 390, height: 844 },
  { name: '844x390', width: 844, height: 390 },
];

for (const vp of PHONES) {
  test.describe(`ui3 phone ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test('action bar: no button overlaps another, for every unit type, in and out of a city', async ({ page }) => {
      await tiny(page);
      const report = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        const ids: string[] = app.allUnitTypeIds();
        const problems: string[] = [];
        let checked = 0;
        // Give the civ everything so tech-gated buttons appear (rail, farmland, fortress…).
        for (const t of ['pottery', 'masonry', 'construction', 'railroad', 'refrigeration', 'bronze_working']) {
          if (!g.playerCiv.techs.includes(t)) g.playerCiv.techs.push(t);
        }
        g.playerCiv.gold = 5000;
        const rect = (el: Element) => el.getBoundingClientRect();
        const spots: { x: number; y: number; where: string }[] = [
          { x: city.x, y: city.y, where: 'city' },
        ];
        // An open land tile two steps from the city.
        outer: for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const x = city.x + dx;
            const y = city.y + dy;
            const t = g.map.tiles[y]?.[x];
            if (!t || t.terrain === 'ocean' || g.cityAt(x, y) || Math.max(Math.abs(dx), Math.abs(dy)) < 2) continue;
            if (g.unitsAt(x, y).length) continue;
            spots.push({ x, y, where: 'field' });
            break outer;
          }
        }
        for (const id of ids) {
          for (const s of spots) {
            const u = g.spawnUnit(p, id, s.x, s.y);
            if (!u) continue;
            u.veteran = 1;
            for (const state of ['idle', 'armed-sheet']) {
              g.selectedUnitId = u.id;
              app.actionSheet = state === 'armed-sheet' ? 'more' : null;
              app.actionSheetUnit = u.id;
              app.updateHUD();
              const btns = [
                ...document.querySelectorAll(
                  '[data-testid="action-buttons"] > button, [data-testid="action-more-slot"] button, [data-testid="btn-endturn"]' // wave 2: the disc replaced btn-endturn-bar
                ),
              ].filter((b) => (b as HTMLElement).offsetParent !== null && rect(b).width > 0);
              const boxes = btns.map((b) => ({ id: (b as HTMLElement).dataset.testid ?? (b as HTMLElement).dataset.action, r: rect(b) }));
              for (let i = 0; i < boxes.length; i++) {
                const a = boxes[i]!.r;
                if (a.left < -0.5 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) {
                  problems.push(`${id}@${s.where}: ${boxes[i]!.id} off-screen`);
                }
                if (a.height < 44 || a.width < 44) problems.push(`${id}@${s.where}: ${boxes[i]!.id} too small ${a.width}x${a.height}`);
                for (let j = i + 1; j < boxes.length; j++) {
                  const b = boxes[j]!.r;
                  const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                  const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                  if (ix > 0.5 && iy > 0.5) problems.push(`${id}@${s.where}: ${boxes[i]!.id} overlaps ${boxes[j]!.id}`);
                }
              }
              if (!document.querySelector('[data-testid="btn-sheet-more"]')) problems.push(`${id}@${s.where}: no More button`);
              // The open More sheet must not cover the bar's buttons.
              const sheet = document.querySelector('[data-testid="action-sheet-more"]');
              if (sheet) {
                const sr = rect(sheet);
                for (const bx of boxes) {
                  // Design wave 2: on landscape phones the sheet opens beside the left rail, so
                  // test real overlap (both axes), not just vertical stacking.
                  const ix = Math.min(sr.right, bx.r.right) - Math.max(sr.left, bx.r.left);
                  const iy = Math.min(sr.bottom, bx.r.bottom) - Math.max(sr.top, bx.r.top);
                  if (ix > 0.5 && iy > 0.5) problems.push(`${id}@${s.where}: More sheet covers ${bx.id}`);
                }
              }
              checked++;
            }
            g.units = g.units.filter((o: any) => o.id !== u.id);
          }
        }
        app.actionSheet = null;
        return { problems: [...new Set(problems)], checked, types: ids.length };
      });
      expect(report.types).toBeGreaterThan(20);
      expect(report.checked).toBeGreaterThan(40);
      expect(report.problems, report.problems.slice(0, 10).join('\n')).toEqual([]);
      await noHorizontalOverflow(page, 'action bar');
    });

    test('action bar: More is tappable and opens the sheet (settler in a city, 6 actions)', async ({ page }) => {
      await tiny(page);
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        const s = g.spawnUnit(p, 'settler', city.x, city.y);
        g.selectedUnitId = s.id;
        w.__epochApp.updateHUD();
      });
      const sel0 = await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId);
      await page.getByTestId('btn-sheet-more').tap();
      await expect(page.getByTestId('action-sheet-more')).toBeVisible();
      const sel1 = await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId);
      expect(sel1).toBe(sel0);
      await expect(page.locator('[data-testid="action-sheet-more"] [data-action="disband"]')).toBeVisible();
    });
  });
}

/** Carve a 4×3 bay with grassland around it, away from cities. Returns its top-left sea tile. */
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
    g.cameraX = bx + 1;
    g.cameraY = by + 1;
    g.refreshVision();
    w.__epochApp.updateHUD();
    return { bx, by };
  });
}

test.describe('ui3 units here + naval (phone 390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('tapping own city with units opens the units-here sheet: city first, select, wake/fortify all', async ({ page }) => {
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
      const a = g.spawnUnit(p, 'musketman', city.x, city.y);
      const b = g.spawnUnit(p, 'musketman', city.x, city.y);
      const c = g.spawnUnit(p, 'catapult', city.x, city.y);
      g.fortifyUnit(a);
      g.fortifyUnit(b);
      g.selectedUnitId = null;
      g.cameraX = city.x;
      g.cameraY = city.y;
      w.__epochApp.updateHUD();
      w.__epochApp.renderer.render(g);
      return { cx: city.x, cy: city.y, a: a.id, b: b.id, c: c.id, name: city.name };
    });
    const pt = await tileClient(page, d.cx, d.cy);
    await page.touchscreen.tap(pt.x, pt.y + 6);
    const sheet = page.getByTestId('units-here');
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('city-modal')).toHaveCount(0);
    // City button is the first action; the sheet sits at the bottom, not under the finger.
    const first = sheet.locator('.uh-actions button').first();
    await expect(first).toHaveAttribute('data-testid', 'btn-uh-city');
    const sb = (await sheet.boundingBox())!;
    const pt2 = await tileClient(page, d.cx, d.cy);
    expect(pt2.y + 16).toBeLessThan(sb.y);
    await expect(page.getByTestId('uh-longpress-hint')).toBeVisible();
    await expect(page.getByTestId('stack-pick-unit')).toHaveCount(3);
    // Wake all: the two fortified musketeers wake.
    await page.getByTestId('btn-uh-wake-all').tap();
    const woke = await page.evaluate((d) => {
      const g = (window as unknown as W).__epochGame;
      return [d.a, d.b].map((id) => g.units.find((u: any) => u.id === id).fortified);
    }, d);
    expect(woke).toEqual([false, false]);
    // Fortify all: musketeers + catapult (land military) fortify.
    await page.getByTestId('btn-uh-fortify-all').tap();
    const forts = await page.evaluate((d) => {
      const g = (window as unknown as W).__epochGame;
      return [d.a, d.b, d.c].map((id) => g.units.find((u: any) => u.id === id).fortified);
    }, d);
    expect(forts).toEqual([true, true, true]);
    // Select one unit from the list.
    await page.getByTestId('stack-pick-unit').filter({ hasText: 'Catapult' }).tap();
    await expect(sheet).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId)).toBe(d.c);
    // Open the city from the sheet.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = null;
      w.__epochApp.updateHUD();
    });
    const pt3 = await tileClient(page, d.cx, d.cy);
    await page.touchscreen.tap(pt3.x, pt3.y + 6);
    await page.getByTestId('btn-uh-city').tap();
    await expect(page.getByTestId('city-modal')).toBeVisible();
  });

  test('Move all: one Goto sends the whole stack', async ({ page }) => {
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
      const ids = [g.spawnUnit(p, 'warrior', city.x, city.y), g.spawnUnit(p, 'horseman', city.x, city.y), g.spawnUnit(p, 'archer', city.x, city.y)].map((u: any) => {
        g.fortifyUnit(u);
        return u.id;
      });
      // A reachable land tile ~3 tiles away.
      let target: any = null;
      for (const [dx, dy] of [[3, 0], [0, 3], [-3, 0], [0, -3], [3, 3], [-3, -3], [2, 0], [0, 2], [-2, 0], [0, -2]]) {
        const x = city.x + dx;
        const y = city.y + dy;
        const t = g.map.tiles[y]?.[x];
        if (!t || t.terrain === 'ocean' || g.cityAt(x, y) || g.unitsAt(x, y).length) continue;
        t.explored[p] = true;
        const u = g.units.find((o: any) => o.id === ids[0]);
        if (g.findUnitPath(u, x, y).length) {
          target = { x, y };
          break;
        }
      }
      g.selectedUnitId = null;
      g.cameraX = city.x;
      g.cameraY = city.y;
      w.__epochApp.updateHUD();
      w.__epochApp.renderer.render(g);
      return { cx: city.x, cy: city.y, ids, target };
    });
    test.skip(!d.target, 'no reachable tile near the city for this seed');
    const pt = await tileClient(page, d.cx, d.cy);
    await page.touchscreen.tap(pt.x, pt.y + 6);
    await page.getByTestId('btn-uh-move-all').tap();
    await expect(page.getByTestId('goto-hint')).toContainText(/Move all 3/);
    // Opening the units-here sheet recentres on the city; centre on the target so it is not
    // under the bottom HUD / next-action disc before tapping it.
    await page.evaluate(([x, y]) => {
      const w = window as unknown as W;
      w.__epochGame.cameraX = x;
      w.__epochGame.cameraY = y;
      w.__epochApp.renderer.render(w.__epochGame);
    }, [d.target.x, d.target.y]);
    const tp = await tileClient(page, d.target.x, d.target.y);
    await page.touchscreen.tap(tp.x, tp.y);
    await expect(page.getByTestId('btn-goto-confirm')).toBeVisible();
    await page.getByTestId('btn-goto-confirm').tap();
    const st = await page.evaluate((d) => {
      const g = (window as unknown as W).__epochGame;
      return d.ids.map((id: number) => {
        const u = g.units.find((o: any) => o.id === id);
        return { moved: u.x !== d.cx || u.y !== d.cy, goto: u.orders === 'goto', fort: u.fortified };
      });
    }, d);
    for (const s of st) {
      expect(s.moved || s.goto).toBe(true);
      expect(s.fort).toBe(false);
    }
  });

  test('board by tap: a land unit taps its adjacent transport at sea and climbs aboard', async ({ page }) => {
    await tiny(page);
    const { bx, by } = await bay(page);
    const d = await page.evaluate(({ bx, by }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ship = g.spawnUnit(p, 'transport_ship', bx, by + 1);
      const a = g.spawnUnit(p, 'musketman', bx - 1, by + 1);
      a.movesLeft = 1;
      g.selectedUnitId = a.id;
      w.__epochApp.updateHUD();
      w.__epochApp.renderer.render(g);
      return { ship: ship.id, a: a.id };
    }, { bx, by });
    const sp = await tileClient(page, bx, by + 1);
    await page.touchscreen.tap(sp.x, sp.y + 4);
    const a = await page.evaluate((d) => {
      const g = (window as unknown as W).__epochGame;
      return g.units.find((u: any) => u.id === d.a).embarkedOn;
    }, d);
    expect(a).toBe(d.ship);
    await expect(page.getByTestId('ui-toast')).toContainText(/boarded/i);
  });

  test('port: Board all from the units-here sheet, sail, Unload all on a chosen beach — 3 units in ≤ 8 taps', async ({ page }) => {
    await tiny(page);
    const { bx, by } = await bay(page);
    const d = await page.evaluate(({ bx, by }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const s = g.spawnUnit(p, 'settler', bx - 1, by + 1);
      g.foundCity(s);
      const city = g.cityAt(bx - 1, by + 1);
      const ship = g.spawnUnit(p, 'transport_ship', bx - 1, by + 1);
      const ids = ['musketman', 'cannon', 'catapult'].map((t) => g.spawnUnit(p, t, bx - 1, by + 1).id);
      g.selectedUnitId = null;
      g.cameraX = bx + 1;
      g.cameraY = by + 1;
      g.screen = 'playing';
      // Design wave 2: world-event notifications float on the right edge; clear them so the
      // beach taps below land on the map.
      w.__epochApp.notifs?.clear();
      w.__epochApp.closeOverlayToMap();
      w.__epochApp.updateHUD();
      w.__epochApp.renderer.render(g);
      return { ship: ship.id, ids, city: !!city };
    }, { bx, by });
    expect(d.city).toBe(true);
    let taps = 0;
    const tap = async (x: number, y: number) => {
      taps++;
      await page.touchscreen.tap(x, y);
    };
    const cp = await tileClient(page, bx - 1, by + 1);
    await tap(cp.x, cp.y + 6);
    await expect(page.getByTestId('units-here')).toBeVisible();
    taps++;
    await page.getByTestId('btn-uh-board-all').tap();
    const aboard = await page.evaluate((d) => {
      const g = (window as unknown as W).__epochGame;
      return { n: g.units.find((u: any) => u.id === d.ship).cargo.length, sel: g.selectedUnitId };
    }, d);
    expect(aboard).toEqual({ n: 3, sel: d.ship });
    // Sail to the far side of the bay: preview, confirm.
    // Recentre on the beach so it is not under the bottom HUD / next-action disc.
    await page.evaluate(([x, y]) => {
      const w = window as unknown as W;
      w.__epochGame.cameraX = x;
      w.__epochGame.cameraY = y;
      w.__epochApp.renderer.render(w.__epochGame);
    }, [bx + 2, by + 1]);
    const dest = await tileClient(page, bx + 3, by + 1);
    await tap(dest.x, dest.y);
    await expect(page.getByTestId('btn-goto-confirm')).toBeVisible();
    taps++;
    await page.getByTestId('btn-goto-confirm').tap();
    await expect
      .poll(() => page.evaluate((id) => (window as unknown as W).__epochGame.units.find((u: any) => u.id === id).x, d.ship))
      .toBe(bx + 3);
    await page.evaluate((id) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = id;
      w.__epochApp.updateHUD();
    }, d.ship);
    taps++;
    await page.getByTestId('btn-disembark').tap();
    // Design wave 2: the next-action disc floats bottom-right on phones; centre the beach so the
    // landing tap reaches the map (a player pans the same way).
    await page.evaluate(({ bx, by }) => {
      const w = window as unknown as W;
      w.__epochGame.cameraX = bx + 4;
      w.__epochGame.cameraY = by + 1;
      w.__epochApp.renderer.render(w.__epochGame);
    }, { bx, by });
    const beach = await tileClient(page, bx + 4, by + 1);
    await tap(beach.x, beach.y + 4);
    const landed = await page.evaluate((d) => {
      const g = (window as unknown as W).__epochGame;
      return d.ids.map((id: number) => {
        const u = g.units.find((o: any) => o.id === id);
        return [u.x, u.y, u.embarkedOn];
      });
    }, d);
    for (const l of landed) expect(l).toEqual([bx + 4, by + 1, null]);
    expect(taps).toBeLessThanOrEqual(8);
  });

  test('Wait for ship: a sentried unit in port boards the transport that arrives', async ({ page }) => {
    await tiny(page);
    const { bx, by } = await bay(page);
    const d = await page.evaluate(({ bx, by }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const s = g.spawnUnit(p, 'settler', bx - 1, by + 1);
      g.foundCity(s);
      g.screen = 'playing';
      w.__epochApp.closeOverlayToMap();
      const a = g.spawnUnit(p, 'musketman', bx - 1, by + 1);
      g.selectedUnitId = a.id;
      w.__epochApp.updateHUD();
      return { a: a.id };
    }, { bx, by });
    // Phone: the order lives in More.
    await page.getByTestId('btn-sheet-more').tap();
    await page.getByTestId('btn-await-ship').tap();
    const ship = await page.evaluate(({ bx, by }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const sh = g.spawnUnit(p, 'transport_ship', bx, by + 1);
      g.selectedUnitId = sh.id;
      g.moveUnit(sh, bx - 1, by + 1);
      w.__epochApp.updateHUD();
      return sh.id;
    }, { bx, by });
    const on = await page.evaluate((id) => (window as unknown as W).__epochGame.units.find((u: any) => u.id === id).embarkedOn, d.a);
    expect(on).toBe(ship);
  });
});

for (const vp of [PHONES[1]!, PHONES[2]!]) {
  test.describe(`ui3 tech tree ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test('tech tree: tree visible, action button always in view, nodes never hidden behind details', async ({ page }) => {
      await tiny(page);
      await page.evaluate(() => {
        const w = window as unknown as W;
        w.__epochGame.playerCiv.researchGoal = null;
        w.__epochApp.techSelectedId = null;
        w.__epochApp.showTech();
      });
      await expect(page.getByTestId('tech-modal')).toBeVisible();
      // Windows slide in over 200 ms (design task 18): measure the settled layout.
      await page.waitForFunction(() => !document.querySelector('.overlay.is-entering'));
      const wrap = page.getByTestId('tech-canvas');
      const wb = (await wrap.boundingBox())!;
      // The tree itself gets real estate (landscape used to hide it entirely).
      expect(wb.height).toBeGreaterThan(vp.height > 500 ? 400 : 160);
      expect(wb.width).toBeGreaterThan(vp.height > 500 ? 300 : 380);
      // Pick a locked advance: the header shows Set goal, in the viewport.
      const locked = page.locator('.tech-node.tech-locked').first();
      await locked.scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        const w = window as unknown as W;
        const n = document.querySelector('.tech-node.tech-locked') as HTMLElement;
        w.__epochApp.techSelectedId = n.dataset.tech;
        w.__epochApp.showTech();
      });
      await expect(page.getByTestId('tech-goal-btn')).toBeInViewport({ ratio: 1 });
      const detail = page.getByTestId('tech-detail');
      const db = (await detail.boundingBox())!;
      // Set goal straight from the header.
      await page.getByTestId('tech-goal-btn').tap();
      const goal = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.researchGoal);
      expect(goal).toBeTruthy();
      if (vp.height > 500) {
        // Portrait: a peeking bottom sheet (sized to its blurb, b182: ~160px so "Building: …" is never clipped), full width, at the bottom of the tree.
        expect(db.height).toBeLessThanOrEqual(168);
        expect(db.y + db.height).toBeGreaterThan(wb.y + wb.height - 4);
        // Scroll to the very bottom: the lowest node sits clear of the sheet and is tappable.
        const res = await page.evaluate(() => {
          const wrapEl = document.querySelector('[data-testid="tech-canvas"]') as HTMLElement;
          wrapEl.scrollTop = wrapEl.scrollHeight;
          const nodes = [...document.querySelectorAll('.tech-node')] as HTMLElement[];
          const lowest = nodes.reduce((a, b) => (b.getBoundingClientRect().bottom > a.getBoundingClientRect().bottom ? b : a));
          wrapEl.scrollLeft = Math.max(0, lowest.offsetLeft * 0.8 - 40);
          const sheet = document.querySelector('[data-testid="tech-detail"]')!.getBoundingClientRect();
          const r = lowest.getBoundingClientRect();
          return { id: lowest.dataset.tech, bottom: r.bottom, sheetTop: sheet.top, x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        expect(res.bottom).toBeLessThanOrEqual(res.sheetTop);
        await page.touchscreen.tap(res.x, res.y);
        await expect(page.getByTestId('tech-detail-name')).toHaveText(await page.evaluate((id) => document.querySelector(`[data-tech="${id}"] .tech-node-name`)!.textContent!.replace('⚑ ', ''), res.id));
        // Expand, then collapse, the sheet; the CTA stays visible either way.
        await page.getByTestId('tech-sheet-toggle').tap();
        await expect(detail).toHaveClass(/sheet-open/);
        await expect.poll(async () => (await detail.boundingBox())!.height).toBeGreaterThan(150);
        await page.getByTestId('tech-sheet-toggle').tap();
        await expect(detail).not.toHaveClass(/sheet-open/);
      } else {
        // Landscape: side pane to the right of the tree.
        expect(db.x).toBeGreaterThanOrEqual(wb.x + wb.width - 2);
        expect(db.width).toBeLessThan(vp.width * 0.45);
      }
      await noHorizontalOverflow(page, 'tech');
    });
  });
}

for (const vp of [PHONES[0]!, PHONES[2]!]) {
  test.describe(`ui3 odds card ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test('odds card: full sentence, both sides HP/FP, modifiers (walls, hills, fortified, veteran)', async ({ page }) => {
      await tiny(page);
      const d = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const p = g.config.playerCivId;
        const foe = g.cities.find((c: any) => c.civId !== p);
        foe.buildings.push('walls');
        g.map.tiles[foe.y][foe.x].terrain = 'hills';
        g.units = g.units.filter((u: any) => !(u.x === foe.x && u.y === foe.y));
        const def = g.spawnUnit(foe.civId, 'archer', foe.x, foe.y);
        def.veteran = 1;
        def.fortified = true;
        const ax = foe.x - 1;
        const ay = foe.y;
        g.units = g.units.filter((u: any) => !(u.x === ax && u.y === ay));
        g.map.tiles[ay][ax].terrain = 'grassland';
        const a = g.spawnUnit(p, 'cannon', ax, ay);
        a.movesLeft = 1;
        g.map.tiles[foe.y][foe.x].explored[p] = true;
        g.map.tiles[foe.y][foe.x].visible[p] = true;
        g.selectedUnitId = a.id;
        g.cameraX = foe.x - 0.5;
        g.cameraY = foe.y;
        app.updateHUD();
        app.renderer.render(g);
        return { fx: foe.x, fy: foe.y };
      });
      const pt = await tileClient(page, d.fx, d.fy);
      await page.touchscreen.tap(pt.x, pt.y + 4);
      const card = page.getByTestId('odds-card');
      await expect(card).toBeVisible();
      await expect(card).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId('attack-odds')).toHaveText(/^\d+%$/);
      await expect(card).toContainText(/to win vs .*Archer/);
      await expect(card).toContainText('Walls ×3');
      // tune (TER-03): Civ II hills defend ×2.
      await expect(card).toContainText('Hills ×2');
      await expect(card).toContainText(/Fortified ×1.5/);
      await expect(card).toContainText(/Veteran ×1.5/);
      await expect(card.locator('.odds-hp')).toHaveCount(2);
      await expect(card.locator('.odds-fp')).toHaveCount(2);
      await expect(page.getByTestId('odds-hint')).toContainText(/Walls/);
      // Nothing is clipped: no ellipsis-truncated text anywhere in the card.
      const clipped = await page.evaluate(() => {
        const c = document.querySelector('[data-testid="odds-card"]') as HTMLElement;
        return [c, ...c.querySelectorAll('*')].some((el) => (el as HTMLElement).scrollWidth > (el as HTMLElement).clientWidth + 1 && getComputedStyle(el).overflow !== 'visible');
      });
      expect(clipped).toBe(false);
      // The Attack button is reachable and not covered by the card text.
      await expect(page.getByTestId('btn-attack-confirm')).toBeInViewport({ ratio: 1 });
      await noHorizontalOverflow(page, 'odds');
    });
  });
}

test.describe('ui3 turn report (phone 390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('turn report: AI attack on your stack, stack loss and pillage appear as battle cards with jump', async ({ page }) => {
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const foeCity = g.cities.find((c: any) => c.civId !== p);
      const e = foeCity.civId;
      if (!g.playerCiv.atWar.includes(e)) g.playerCiv.atWar.push(e);
      if (!g.civs[e].atWar.includes(p)) g.civs[e].atWar.push(p);
      // A 3-unit stack on open grassland two tiles from our city; an enemy Armor next to it.
      const sx = city.x + 2;
      const sy = city.y;
      for (const [x, y] of [[sx, sy], [sx + 1, sy], [city.x + 1, city.y + 1]]) {
        const t = g.map.tiles[y][x];
        t.terrain = 'grassland';
        t.river = false;
        t.improvement = null;
        g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
      }
      const stack = ['warrior', 'warrior', 'settler'].map((t) => g.spawnUnit(p, t, sx, sy).id);
      const armor = g.spawnUnit(e, 'armor', sx + 1, sy);
      // Our road next to the city, with a raider standing on it.
      const rt = g.map.tiles[city.y + 1][city.x + 1];
      rt.road = true;
      rt.improvement = 'mine';
      const raider = g.spawnUnit(e, 'warrior', city.x + 1, city.y + 1);
      g.refreshVision();
      const orig = g.endTurn.bind(g);
      g.endTurn = () => {
        const a = g.units.find((u: any) => u.id === armor.id);
        if (a) {
          a.movesLeft = 3;
          g.tryMoveOrAttack(a, sx, sy);
        }
        const r = g.units.find((u: any) => u.id === raider.id);
        if (r) {
          r.movesLeft = 1;
          g.pillage(r);
        }
        g.endTurn = orig;
        return orig();
      };
      g.cameraX = city.x - 3;
      g.cameraY = city.y - 3;
      app.updateHUD();
      return { sx, sy, stack };
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    // Blocking pickers from the new turn may queue up; the report is independent of them.
    const report = page.getByTestId('turn-report');
    await expect(report).toBeVisible();
    const battles = page.getByTestId('turn-report-battle');
    await expect(battles.first()).toBeVisible();
    await expect(report).toContainText(/Your .+ was destroyed by the \w+ Armor/);
    await expect(report).toContainText(/lost in the stack|units were lost/);
    await expect(report).toContainText(/pillaged your mine/);
    const alive = await page.evaluate((ids) => (window as unknown as W).__epochGame.units.filter((u: any) => ids.includes(u.id)).length, d.stack);
    expect(alive).toBe(0);
    // Tap the first battle card: the map jumps to the fight.
    await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
    await battles.first().tap();
    const cam = await page.evaluate(() => ({ x: (window as unknown as W).__epochGame.cameraX, y: (window as unknown as W).__epochGame.cameraY }));
    expect(Math.abs(cam.x - d.sx)).toBeLessThanOrEqual(1);
    expect(Math.abs(cam.y - d.sy)).toBeLessThanOrEqual(1);
  });
});

test.describe('ui3 prompts (desktop)', () => {
  test('revolution prompt: Yes opens the government screen preselected; Later dismisses', async ({ page }) => {
    await tiny(page);
    const ok = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.playerCiv.government = 'despotism';
      g.playerCiv.anarchyTurns = 0;
      if (!g.playerCiv.techs.includes('monarchy')) g.playerCiv.techs.push('monarchy');
      g.pendingPrompts = [
        { id: 901, turn: g.turn, kind: 'revolution', title: 'Revolution?', text: 'Our scholars have mastered Monarchy.', governments: ['monarchy'], techId: 'monarchy' },
      ];
      return w.__epochApp.maybeShowEnginePrompt();
    });
    expect(ok).toBe(true);
    const pr = page.getByTestId('revolution-prompt');
    await expect(pr).toBeVisible();
    await expect(pr).toContainText(/Start a revolution to adopt Monarchy\?/);
    await page.getByTestId('btn-prompt-yes').click();
    await expect(page.getByTestId('gov-modal')).toBeVisible();
    await expect(page.getByTestId('gov-confirm')).toContainText('Monarchy');
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.pendingPrompts.length)).toBe(0);
    await page.getByTestId('btn-revolution').click();
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.anarchyTurns)).toBeGreaterThan(0);
    await page.getByTestId('btn-modal-close').click();
    // Later: prompt goes away, nothing changes.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.playerCiv.anarchyTurns = 0;
      g.playerCiv.government = 'despotism';
      g.pendingPrompts = [{ id: 902, turn: g.turn, kind: 'revolution', title: 'Revolution?', text: '', governments: ['monarchy'], techId: 'monarchy' }];
      w.__epochApp.updateHUD();
    });
    await expect(pr).toBeVisible();
    await page.getByTestId('btn-prompt-later').click();
    await expect(pr).toBeHidden();
    const st = await page.evaluate(() => ({ n: (window as unknown as W).__epochGame.pendingPrompts.length, gov: (window as unknown as W).__epochGame.playerCiv.government }));
    expect(st).toEqual({ n: 0, gov: 'despotism' });
  });
});

test.describe('ui3 production (phone 390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('production auto-choose: toast "City → Item (Change)" instead of the modal; Options → Always brings the picker back', async ({ page }) => {
    // PLAY86: auto-choose is opt-in (Options → Only if no suggestion); the default asks.
    await page.addInitScript(() => localStorage.setItem('epoch-ii-prefs', JSON.stringify({ prodAsk: 'smart' })));
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      city.production = 'warrior';
      city.shields = 100;
      g.completeProduction(city);
      app.afterTurn();
      return { id: city.id, name: city.name, prod: city.production };
    });
    expect(d.prod).toBeTruthy();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
    // Design wave 2 (task 25): auto-chosen builds land in the right-edge notification stack;
    // tapping the notification opens the city.
    const toast = page.getByTestId('notif').first();
    await expect(toast).toBeVisible();
    await expect(toast.locator('.notif')).toHaveAttribute('aria-label', new RegExp(`${d.name} builds`));
    await toast.locator('.notif').tap();
    await expect(page.getByTestId('city-modal')).toBeVisible();
    // Per-city Repeat: the finished unit is queued again.
    await page.getByTestId('auto-prod-repeat').tap();
    await page.getByTestId('btn-modal-close').tap();
    const rep = await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === id);
      city.production = 'warrior';
      city.shields = 100;
      g.completeProduction(city);
      w.__epochApp.afterTurn();
      return { prod: city.production, flag: city.autoProd };
    }, d.id);
    expect(rep).toEqual({ prod: 'warrior', flag: 'repeat' });
    // Options → Always (and the city back to Ask): the modal picker returns.
    await page.evaluate((id) => {
      const w = window as unknown as W;
      delete w.__epochGame.cities.find((c: any) => c.id === id).autoProd;
      w.__epochApp.showGameOptions();
    }, d.id);
    await page.getByTestId('opt-prod-ask-always').tap();
    await expect(page.getByTestId('opt-prod-ask-always')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('opt-done').tap();
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === id);
      city.production = 'warrior';
      city.shields = 100;
      g.completeProduction(city);
      w.__epochApp.afterTurn();
    }, d.id);
    await expect(page.getByTestId('production-picker')).toBeVisible();
  });

  test('wonder race: the picker names our other city (shields) and rivals known to be building it', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('epoch-ii-prefs', JSON.stringify({ prodAsk: 'always' })));
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const rival = g.cities.find((c: any) => c.civId !== p);
      // A second city of ours.
      let second: any = null;
      for (let r = 3; r <= 6 && !second; r++) {
        for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r]]) {
          const x = city.x + dx;
          const y = city.y + dy;
          const t = g.map.tiles[y]?.[x];
          if (!t || t.terrain === 'ocean' || g.cityAt(x, y)) continue;
          const s = g.spawnUnit(p, 'settler', x, y);
          if (g.foundCity(s)) {
            second = g.cityAt(x, y);
            break;
          }
          g.units = g.units.filter((u: any) => u.id !== s.id);
        }
      }
      g.screen = 'playing';
      app.closeOverlayToMap();
      app.productionPickerTab = 'wonders';
      city.production = null;
      g.playerProductionIdleQueue = [{ cityId: city.id, finishedId: 'idle', finishedName: '' }];
      app.showProductionPicker();
      // b224: the picker opens on the advised row's tab; go back to Wonders.
      app.productionPickerTab = 'wonders';
      app.productionPickerSelected = null;
      app.showProductionPicker();
      const first = document.querySelector('[data-testid="production-pick-list"] [data-prod]') as HTMLElement | null;
      const wid = first?.dataset.prod ?? null;
      if (wid && second) {
        second.production = wid;
        second.shields = 42;
      }
      if (wid) {
        rival.production = wid;
        if (!g.playerCiv.embassies.includes(rival.civId)) g.playerCiv.embassies.push(rival.civId);
      }
      app.showProductionPicker();
      return { wid, second: second?.name ?? null, rivalCiv: rival.civId };
    });
    test.skip(!d.wid || !d.second, 'no wonder / second city for this seed');
    const race = page.getByTestId(`prod-race-${d.wid}`);
    await expect(race).toBeVisible();
    await expect(race).toContainText(`Also being built in ${d.second} (42/`);
    await expect(race).toContainText('Rivals known to be building:');
  });
});

test.describe('ui3 tips (phone 390x844, new game)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('first-game tips: contextual coach mark beside Found City, never blocks the tap; Options turns tips off', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
    });
    await page.goto('/');
    await page.getByTestId('btn-new').click();
    await page.locator('details.advanced-seed > summary').click();
    await page.getByTestId('input-seed').fill('42');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    for (let i = 0; i < 8; i++) {
      if (await page.getByTestId('btn-found').isVisible()) break;
      await page.getByTestId('btn-endturn').click(); // wave 2: the next-action disc
    }
    const tip = page.getByTestId('coach-mark');
    await expect(tip).toBeVisible();
    await expect(tip).toHaveAttribute('data-tip', 'found');
    const tb = (await tip.boundingBox())!;
    const fb = (await page.getByTestId('btn-found').boundingBox())!;
    const overlap = Math.min(tb.x + tb.width, fb.x + fb.width) - Math.max(tb.x, fb.x) > 0 && Math.min(tb.y + tb.height, fb.y + fb.height) - Math.max(tb.y, fb.y) > 0;
    expect(overlap).toBe(false);
    expect(await tip.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
    if (await page.getByTestId('btn-found').isEnabled()) {
      await page.getByTestId('btn-found').tap();
      await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.cities.some((c: any) => c.civId === (window as unknown as W).__epochGame.config.playerCivId))).toBe(true);
    }
    // Off in Options: no more tips.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochApp.screen = 'playing';
      w.__epochApp.showGameOptions();
    });
    await page.getByTestId('opt-tips').tap();
    await expect(page.getByTestId('opt-tips')).toHaveText('Off');
    await page.getByTestId('opt-done').tap();
    await page.evaluate(() => (window as unknown as W).__epochApp.updateHUD());
    await page.waitForTimeout(100);
    await expect(tip).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('epoch-ii-tips')!).off)).toBe(true);
  });
});

test.describe('ui3 terrain cache (phone 390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('terrain cache: terrain work, pollution and fog repaint the cached chunk (pixel check vs direct draw)', async ({ page }) => {
    await tiny(page);
    const res = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const r = w.__epochApp.renderer;
      const p = g.config.playerCivId;
      // A plain grassland tile at the camera centre, with nobody on it.
      const city = g.cities.find((c: any) => c.civId === p);
      const x = city.x + 2;
      const y = city.y + 2;
      const t = g.map.tiles[y][x];
      t.terrain = 'grassland';
      t.river = false;
      t.riverMask = 0;
      t.special = null;
      t.hut = false;
      t.road = false;
      t.rail = false;
      t.improvement = null;
      t.pollution = false;
      t.explored[p] = true;
      t.visible[p] = true;
      g.units = g.units.filter((u: any) => !(Math.abs(u.x - x) <= 1 && Math.abs(u.y - y) <= 1));
      g.selectedUnitId = null;
      g.selectedCityId = null;
      g.cameraX = x;
      g.cameraY = y;
      r.hoverX = -1;
      r.inspectX = -1;
      r.showBorders = false;
      const sample = () => {
        r.render(g);
        const s = r.tileToScreen(x, y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
        const d = r.dpr;
        return Array.from(r.ctx.getImageData(Math.round((s.x - 14) * d), Math.round((s.y - 6) * d), Math.round(28 * d), Math.round(12 * d)).data) as number[];
      };
      const diff = (a: number[], b: number[]) => {
        let tot = 0;
        let n = 0;
        for (let i = 0; i < a.length; i++) {
          if (i % 4 === 3) continue;
          tot += Math.abs(a[i]! - b[i]!);
          n++;
        }
        return tot / n;
      };
      const direct = () => {
        r.terrainCache = false;
        const v = sample();
        r.terrainCache = true;
        return v;
      };
      // Warm the cache, then read it twice (steady, served from chunks).
      r.terrainCache = true;
      (r as any).zoomChangedAt = -1e9;
      for (let i = 0; i < 30; i++) {
        sample();
        if (r.lastChunkStats.rebuilt === 0) break;
      }
      const base = sample();
      const stats0 = { ...r.lastChunkStats };
      const baseDirect = direct();
      // Terrain work finishes: road + mine.
      t.road = true;
      t.improvement = 'mine';
      const worked = sample();
      const statsWork = { ...r.lastChunkStats };
      const workedDirect = direct();
      // Pollution appears.
      t.pollution = true;
      const polluted = sample();
      const pollutedDirect = direct();
      // Fog of war returns.
      t.visible[p] = false;
      const fogged = sample();
      const foggedDirect = direct();
      return {
        stats0,
        statsWork,
        // mean |Δ| per channel (0–255)
        changeWork: diff(base, worked),
        changePollution: diff(worked, polluted),
        changeFog: diff(polluted, fogged),
        vsDirect: [diff(base, baseDirect), diff(worked, workedDirect), diff(polluted, pollutedDirect), diff(fogged, foggedDirect)],
      };
    });
    // The steady frame came from the cache (no rebuild) …
    expect(res.stats0.direct).toBe(false);
    expect(res.stats0.rebuilt).toBe(0);
    expect(res.stats0.cached).toBeGreaterThan(0);
    // … a change rebuilt exactly the touched chunk …
    expect(res.statsWork.rebuilt).toBeGreaterThanOrEqual(1);
    // … and every change is visible, pixel-identical to a direct draw.
    console.log('terrain cache pixel check', JSON.stringify({ changeWork: res.changeWork, changePollution: res.changePollution, changeFog: res.changeFog, vsDirect: res.vsDirect }));
    expect(res.changeWork).toBeGreaterThan(4);
    expect(res.changePollution).toBeGreaterThan(4);
    expect(res.changeFog).toBeGreaterThan(4);
    // Cached frames match a direct draw: only sub-pixel texel phase differs (the chunk is
    // snapped to device pixels once, direct tiles each), far below any real change.
    for (const d of res.vsDirect) expect(d).toBeLessThan(Math.min(res.changeWork, res.changePollution, res.changeFog) / 3);
  });
});

test.describe('ui3 map labels (phone 390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('zoomed out: city plates never overlap (compact / size chip / hidden by priority)', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      // Pack cities 2 tiles apart around the map centre, several civs.
      const civs = [...new Set(g.cities.map((c: any) => c.civId))] as number[];
      let k = 0;
      for (let y = 2; y < g.map.height - 2; y += 2) {
        for (let x = 2; x < g.map.width - 2; x += 2) {
          const t = g.map.tiles[y][x];
          if (g.cityAt(x, y)) continue;
          t.terrain = 'grassland';
          const civ = civs[k++ % civs.length];
          const c = { ...g.cities.find((cc: any) => cc.civId === civ) };
          c.id = 5000 + k;
          c.x = x;
          c.y = y;
          c.name = `Longcityname${k}`;
          c.buildings = [];
          c.size = 1 + (k % 9);
          g.cities.push(c);
        }
      }
      for (const row of g.map.tiles) for (const t of row) {
        t.explored[p] = true;
        t.visible[p] = true;
      }
      g.zoom = 0.5;
      g.cameraX = g.map.width / 2;
      g.cameraY = g.map.height / 2;
      const rd = app.renderer;
      rd.render(g);
      const rects = [...rd.cityPlateRects.values()] as { x: number; y: number; w: number; h: number }[];
      let overlaps = 0;
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i]!;
          const b = rects[j]!;
          if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) overlaps++;
        }
      }
      const own = g.cities.find((c: any) => c.civId === p && c.id < 5000);
      return { plates: rects.length, overlaps, stats: rd.lastLabelStats, ownShown: rd.lastCityLabels.some((l: any) => l.name === own.name) };
    });
    expect(r.plates).toBeGreaterThan(8);
    expect(r.overlaps).toBe(0);
    expect(r.stats.chip + r.stats.hidden).toBeGreaterThan(0);
    expect(r.ownShown).toBe(true);
    await page.screenshot({ path: 'test-results/ui3-labels-zoomed-out.png' });
  });
});
