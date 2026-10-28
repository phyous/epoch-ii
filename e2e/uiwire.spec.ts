import { test, expect, type Page } from '@playwright/test';
import { asMainGame } from './b176-helpers';
import { hudItem } from './hud-helpers'; // design wave 2: file/audio actions live in the ☰ menu

/**
 * UI wiring for the engine tracks: unit orders (upgrade, pillage, paradrop),
 * space race panel, city build queue, autosave + Continue, combat odds preview,
 * national borders, city work radius, advisors tabs, sentry wake, research goals.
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

/** Tank next to a lone enemy warrior on open ground (no city); camera centred between them. */
async function duelSetup(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const app = w.__epochApp;
    const p = g.config.playerCivId;
    const e = g.cities.find((c: any) => c.civId !== p).civId;
    const ax = 8;
    const ay = 9;
    g.units = g.units.filter((u: any) => !(Math.abs(u.x - ax) <= 2 && Math.abs(u.y - ay) <= 2));
    const tank = g.spawnUnit(p, 'tank', ax, ay);
    const foe = g.spawnUnit(e, 'warrior', ax + 1, ay);
    tank.movesLeft = 3;
    g.refreshVision();
    g.selectedUnitId = tank.id;
    g.cameraX = ax + 0.5;
    g.cameraY = ay;
    app.updateHUD();
    app.renderer.render(g);
    return { tankId: tank.id, foeId: foe.id, fx: foe.x, fy: foe.y };
  });
}

test.describe('UI wiring (desktop)', () => {
  // Build 2 (Civ II parity): units are no longer upgraded for gold — only Leonardo's
  // (Tinker's) Workshop upgrades them — so the Upgrade button and the U / Shift+U
  // upgrade hotkeys are gone. These replace the old paid-upgrade tests.
  test('no paid upgrade: no Upgrade button, and U wakes instead of upgrading', async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const u = g.spawnUnit(p, 'warrior', city.x, city.y);
      g.playerCiv.gold = 500;
      g.fortifyUnit(u);
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      return u.id;
    });
    await expect(page.getByTestId('btn-upgrade')).toHaveCount(0);
    await page.getByTestId('play-screen').focus();
    await page.keyboard.press('Shift+U');
    await page.keyboard.press('u');
    const after = await page.evaluate((uid) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.id === uid);
      return { type: u.typeId, fortified: u.fortified, gold: g.playerCiv.gold };
    }, id);
    expect(after).toEqual({ type: 'warrior', fortified: false, gold: 500 });
  });

  test('pillage: destroys the road and ends the turn; disabled button explains why', async ({ page }) => {
    await tiny(page);
    const setup = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      // PILLAGE-OWN-LAND (b217): a tile outside our borders (our own land asks first).
      let x = 7;
      let y = 8;
      for (let yy = 1; yy < g.map.height - 1 && g.tileOwner(x, y) === p; yy++)
        for (let xx = 0; xx < g.map.width; xx++)
          if (g.tileOwner(xx, yy) !== p && g.map.tiles[yy][xx].terrain !== 'ocean' && !g.cities.some((c: any) => c.x === xx && c.y === yy)) {
            x = xx;
            y = yy;
            break;
          }
      g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
      const t = g.map.tiles[y][x];
      t.road = true;
      t.improvement = null;
      const u = g.spawnUnit(p, 'rifleman', x, y);
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      return { id: u.id, x, y, info: g.pillageInfo(u) };
    });
    expect(setup.info.ok).toBe(true);
    const btn = page.getByTestId('btn-pillage');
    await expect(btn).toBeVisible();
    await expect(btn).toContainText(/Road/);
    await btn.click();
    const after = await page.evaluate(({ id, x, y }) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((q: any) => q.id === id);
      return { road: g.map.tiles[y][x].road, moves: u.movesLeft, log: g.logEntries.at(-1) };
    }, setup);
    expect(after.road).toBe(false);
    expect(after.moves).toBe(0);
    expect(after.log.text).toMatch(/pillaged the road/);
    expect(after.log.x).toBe(setup.x);
    // Nothing left: button stays but is disabled with a reason
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const u = w.__epochGame.units.find((q: any) => q.id === id);
      u.movesLeft = 1;
      w.__epochApp.updateHUD();
    }, setup.id);
    const dis = page.getByTestId('btn-pillage');
    await expect(dis).toHaveAttribute('aria-disabled', 'true');
    // aria-disabled (not disabled): a tap still explains why.
    // Design wave 2: the order row shows the best 5 orders; a disabled Pillage waits under More.
    if (!(await dis.isVisible())) await page.getByTestId('btn-sheet-more').click();
    await dis.click({ force: true });
    await expect(page.getByTestId('ui-toast')).toContainText(/Nothing to pillage/);
  });

  test('moves show in thirds after a road step', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      g.units = g.units.filter((u: any) => !(u.y === 10 && (u.x === 8 || u.x === 9)));
      g.map.tiles[10][8].road = true;
      g.map.tiles[10][9].road = true;
      const u = g.spawnUnit(p, 'rifleman', 8, 10);
      g.moveUnit(u, 9, 10);
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
    });
    await expect(page.getByTestId('unit-moves')).toHaveText('⅔');
    await expect(page.getByTestId('action-moves')).toHaveText('⅔');
  });

  test('combat odds: hover shows the engine win chance; click attacks and floats a result', async ({ page }) => {
    await tiny(page);
    const d = await duelSetup(page);
    const expected = await page.evaluate(({ tankId, fx, fy }) => {
      const g = (window as unknown as W).__epochGame;
      const t = g.units.find((u: any) => u.id === tankId);
      return Math.round(g.attackOdds(t, fx, fy).chance * 100);
    }, d);
    const pt = await tileClient(page, d.fx, d.fy);
    await page.mouse.move(pt.x, pt.y + 6);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as W).__epochApp.renderer.oddsPreview?.pct ?? null))
      .toBe(expected);
    const hpBefore = await page.evaluate((id) => (window as unknown as W).__epochGame.units.find((u: any) => u.id === id).hp, d.tankId);
    await page.mouse.click(pt.x, pt.y + 6);
    const after = await page.evaluate(({ foeId }) => {
      const w = window as unknown as W;
      return {
        seq: w.__epochGame.combatFeedbackSeq,
        foeAlive: w.__epochGame.units.some((u: any) => u.id === foeId),
        floaters: w.__epochApp.renderer.floaters.length,
      };
    }, d);
    expect(after.seq).toBeGreaterThan(0);
    expect(after.floaters).toBeGreaterThan(0);
    expect(hpBefore).toBeGreaterThan(0);
  });

  test('borders: rendered edges for both civs (renderer flag + pixel sample)', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const rd = app.renderer;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      g.selectedUnitId = null;
      g.cameraX = city.x;
      g.cameraY = city.y;
      // Player-owned tile whose east neighbour is unowned: sample the shared edge.
      const owner = rd.tileOwners(g);
      let edge: { x: number; y: number } | null = null;
      for (let dx = 2; dx >= -2 && !edge; dx--) {
        for (let dy = -2; dy <= 2; dy++) {
          const x = city.x + dx;
          const y = city.y + dy;
          if (owner[y * g.map.width + x] === p && owner[y * g.map.width + x + 1] !== p && !g.unitsAt(x, y).length && !g.unitsAt(x + 1, y).length) {
            edge = { x, y };
            break;
          }
        }
      }
      const sample = () => {
        rd.render(g);
        const cx = rd.viewW / 2;
        const cy = rd.viewH / 2 + 20;
        const s = rd.tileToScreen(edge!.x, edge!.y, g.cameraX, g.cameraY, g.zoom, cx, cy);
        // Midpoint of the right→bottom edge, pulled 12% toward the tile centre (where the line runs).
        const tw = 64 * g.zoom;
        const th = 32 * g.zoom;
        const mx = s.x + tw / 4;
        const my = s.y + th / 4;
        const px = mx + (s.x - mx) * 0.12;
        const py = my + (s.y - my) * 0.12;
        const d = rd.ctx.getImageData(Math.round(px * rd.dpr), Math.round(py * rd.dpr), 1, 1).data;
        return [d[0], d[1], d[2]];
      };
      rd.showBorders = true;
      const on = sample();
      const stats = { ...rd.lastBorderStats };
      rd.showBorders = false;
      const off = sample();
      rd.showBorders = true;
      rd.render(g);
      return { stats, on, off, p, found: !!edge };
    });
    expect(r.found).toBe(true);
    expect(r.stats.segments).toBeGreaterThan(8);
    expect(r.stats.civs).toContain(r.p);
    expect(r.stats.civs.length).toBeGreaterThanOrEqual(2);
    // The border changes the pixels on the shared edge.
    const diff = Math.abs(r.on[0] - r.off[0]) + Math.abs(r.on[1] - r.off[1]) + Math.abs(r.on[2] - r.off[2]);
    expect(diff).toBeGreaterThan(30);
  });

  test('city plate shows production turns; stack badge hidden at far zoom, shown at normal zoom', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const rd = w.__epochApp.renderer;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      g.cameraX = city.x;
      g.cameraY = city.y;
      g.spawnUnit(p, 'warrior', city.x, city.y);
      g.spawnUnit(p, 'warrior', city.x, city.y);
      g.zoom = 0.5;
      rd.render(g);
      const status = rd.lastCityStatus.find((s: any) => s.cityId === city.id);
      const farBadges = rd.lastStackBadges.length;
      g.zoom = 1;
      rd.render(g);
      const badge = rd.lastStackBadges[0];
      return { status, badge, farBadges };
    });
    expect(r.status.prod).toBeTruthy();
    expect(r.status.prodTurns).toBeGreaterThan(0);
    // Visual pass: ×N stack chips are hidden when zoomed out (they cluttered every city;
    // the unit fan still shows the stack) and shown again at normal zoom.
    expect(r.farBadges).toBe(0);
    expect(r.badge.label).toMatch(/^×\d+$/);
  });

  test('space race: panel from the header, launch with confirm, HUD countdown', async ({ page }) => {
    await tiny(page);
    await (await hudItem(page, 'btn-space')).click();
    await expect(page.getByTestId('space-modal')).toBeVisible();
    await expect(page.getByTestId('btn-launch')).toBeDisabled();
    await expect(page.getByTestId('ss-status')).toContainText(/Epoch Spire/);
    await page.getByTestId('btn-modal-close').click();
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId === p && c.buildings.includes('palace'));
      cap.buildings.push('apollo');
      // build3 (A3 SPC-02..04): a flyable Civ II ship needs habitation, life support and a
      // solar panel plus trusses to connect them (was 8 trusses / 2 drives / 2 generic modules).
      g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
      w.__epochApp.updateHUD();
    });
    await (await hudItem(page, 'btn-space')).click();
    await expect(page.getByTestId('ss-success')).toHaveText(/\d+%/);
    await expect(page.getByTestId('ss-part-module')).toContainText('3/12'); // Civ II cap 12 (was 6)
    await expect(page.getByTestId('ss-diagram')).toBeVisible();
    const launch = page.getByTestId('btn-launch');
    await expect(launch).toBeEnabled();
    await launch.click();
    await expect(page.getByTestId('btn-launch')).toContainText(/Confirm/);
    await page.getByTestId('btn-launch').click();
    await expect(page.getByTestId('ss-eta')).toBeVisible();
    await page.getByTestId('btn-modal-close').click();
    const chip = page.getByTestId('hud-space');
    await expect(chip).toBeVisible();
    await expect(chip).toContainText(/\d+t/);
    const launched = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.space.launchedTurn);
    expect(launched).not.toBeNull();
  });

  test('city: build queue via + buttons; completion starts the next item (no picker)', async ({ page }) => {
    await tiny(page);
    const cityId = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
      city.production = 'warrior';
      city.queue = [];
      w.__epochApp.openCityById(city.id);
      return city.id;
    });
    await expect(page.getByTestId('city-modal')).toBeVisible();
    await page.getByTestId('enqueue-rifleman').click();
    await page.getByTestId('prod-tabs').getByRole('button', { name: 'Buildings' }).click();
    const bld = await page.evaluate(() => {
      const el = document.querySelector('[data-testid^="enqueue-"]') as HTMLElement;
      return el.dataset.enqueue;
    });
    await page.getByTestId(`enqueue-${bld}`).click();
    await expect(page.getByTestId('queue-item')).toHaveCount(2);
    const r = await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === id);
      const q = [...city.queue];
      city.shields = g.prodCost('warrior');
      city.shields -= g.prodCost('warrior');
      g.completeProduction(city);
      return { q, prod: city.production, rest: city.queue, idle: g.playerProductionIdleQueue.length };
    }, cityId);
    expect(r.q).toEqual(['rifleman', bld]);
    expect(r.prod).toBe('rifleman');
    expect(r.rest).toEqual([bld]);
    expect(r.idle).toBe(0);
    // Remove from queue in the UI
    await page.evaluate(() => (window as unknown as W).__epochApp.showCity());
    await expect(page.getByTestId('queue-item')).toHaveCount(1);
    await page.locator('[data-queue-del="0"]').click();
    await expect(page.getByTestId('queue-item')).toHaveCount(0);
  });

  test('city: iso work radius, mood breakdown, per-unit upkeep', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      for (let i = 0; i < 5; i++) g.spawnUnit(p, 'rifleman', city.x, city.y);
      city.size = 9;
      w.__epochApp.openCityById(city.id);
    });
    await expect(page.getByTestId('city-radius-canvas')).toBeVisible();
    // 21 tile targets (20 workable + centre), each a diamond at least 42px tall on desktop
    await expect(page.locator('.city-radius-iso .mini-cell')).toHaveCount(21);
    const h = await page.locator('.city-radius-iso .mini-cell').first().boundingBox();
    expect(h!.height).toBeGreaterThanOrEqual(40);
    // The canvas really painted terrain (non-transparent pixels)
    const painted = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="city-radius-canvas"]') as HTMLCanvasElement;
      const d = c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data;
      return d[3];
    });
    expect(painted).toBeGreaterThan(0);
    await expect(page.getByTestId('mood-step-base')).toContainText(/Base/);
    await expect(page.getByTestId('support-unit').first()).toBeVisible();
    await expect(page.getByTestId('city-upkeep')).toBeVisible();
    // Tapping a tile updates the detail line
    const idle = page.locator('.city-radius-iso .mini-cell.idle').first();
    await idle.hover();
    await expect(page.getByTestId('city-tile-detail')).toContainText(/Grassland|Plains|Ocean|Hills|Forest/);
  });

  test('autosave every turn, Save/Load slots, title Continue loads the latest', async ({ page }) => {
    await tiny(page);
    await asMainGame(page);
    await page.evaluate(() => localStorage.clear());
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.movesLeft = 0;
      w.__epochApp.doEndTurn();
    });
    const saved = await page.evaluate(() => {
      const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index') || '{}');
      const auto = Object.values(idx).find((m: any) => m.kind === 'auto') as any;
      return { auto, raw: auto ? localStorage.getItem(auto.key)?.slice(0, 4) : null };
    });
    expect(saved.auto.turn).toBe(201);
    // SAVE-STORAGE-FULL: bodies are DEFLATE-packed now (old LZ1: bodies still load).
    expect(saved.raw).toBe('DF1:');
    // Manual slot from the Save/Load screen
    await (await hudItem(page, 'btn-saves')).click();
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    await page.getByTestId('save-to-epoch-ii-slot-1').click();
    await expect(page.getByTestId('save-row-epoch-ii-slot-1')).toContainText(/Turn 201/);
    await expect(page.getByTestId('save-row-epoch-ii-auto-0')).toContainText(/Turn 201/);
    await page.getByTestId('btn-modal-close').click();
    // Reload → title Continue picks the newest save
    await page.goto('/');
    const cont = page.getByTestId('btn-continue');
    await expect(cont).toBeEnabled();
    // Title v2 spells the turn out ("Romans · Turn 201 · …"), design task 15.
    await expect(cont).toContainText(/Turn 201/);
    await cont.click();
    await expect(page.getByTestId('play-screen')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(201);
  });

  test('autosave: full storage is handled with a persistent notice (no crash)', async ({ page }) => {
    await tiny(page);
    await asMainGame(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.evaluate(() => {
      const w = window as unknown as W;
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k.startsWith('epoch-ii-auto') || k.startsWith('epoch-ii-slot')) {
          throw new DOMException('full', 'QuotaExceededError');
        }
        return orig.call(this, k, v);
      };
      w.__epochApp.runAutosave();
    });
    // SAVE-STORAGE-FULL: a strip that stays on the map, not a toast that is easy to miss.
    await expect(page.getByTestId('autosave-warning')).toBeVisible();
    await expect(page.getByTestId('autosave-warning')).toContainText(/storage is full/i);
    expect(errors).toEqual([]);
  });

  test('advisors: sortable city list, military summary, filtered log with jump', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      g.spawnCity(p, 5, 10, 2);
      g.log('Test combat line at the front.', 'combat', { x: 10, y: 9 }, [g.config.playerCivId]);
      w.__epochApp.updateHUD();
    });
    await page.getByTestId('btn-advisors').click();
    await page.getByTestId('advisor-tab-cities').click();
    await expect(page.getByTestId('city-list-row')).toHaveCount(2);
    await page.getByTestId('city-sort-name').click();
    const first = await page.getByTestId('city-list-row').first().locator('.c-name strong').textContent();
    const names = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return g.cities.filter((c: any) => c.civId === g.config.playerCivId).map((c: any) => c.name).sort();
    });
    expect(first).toBe(names[0]);
    await page.getByTestId('advisor-tab-military').click();
    await expect(page.getByTestId('military-view')).toContainText(/Tank/);
    await expect(page.getByTestId('mil-row-tank')).toBeVisible();
    await page.getByTestId('advisor-tab-log').click();
    await page.getByTestId('log-filter-combat').click();
    const rows = page.getByTestId('log-row');
    await expect(rows.first()).toContainText(/Test combat line/);
    await rows.first().click();
    await expect(page.getByTestId('advisors-modal')).toBeHidden();
    const cam = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return { x: g.cameraX, y: g.cameraY };
    });
    expect(cam).toEqual({ x: 10, y: 9 });
  });

  test('turn report jumps to the pinned event tile', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.showTurnReport([{ turn: g.turn, text: 'Your warriors were attacked by barbarians.', kind: 'combat', x: 4, y: 12 }], g.turn);
    });
    const item = page.locator('[data-report-idx="0"]');
    await expect(item).toBeVisible();
    await item.click();
    const cam = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return { x: g.cameraX, y: g.cameraY };
    });
    expect(cam).toEqual({ x: 4, y: 12 });
  });

  test('paradrop: target mode highlights valid tiles; tap drops', async ({ page }) => {
    await tiny(page);
    const setup = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      g.playerCiv.techs.push('combined_arms');
      const city = g.cities.find((c: any) => c.civId === p);
      const u = g.spawnUnit(p, 'paratroopers', city.x, city.y);
      g.selectedUnitId = u.id;
      g.cameraX = city.x;
      g.cameraY = city.y;
      w.__epochApp.updateHUD();
      return { id: u.id, cx: city.x, cy: city.y };
    });
    await page.getByTestId('btn-paradrop').click();
    const targets = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.paradropTargets?.length ?? 0);
    expect(targets).toBeGreaterThan(5);
    const dest = await page.evaluate(({ cx, cy }) => {
      const t = (window as unknown as W).__epochApp.renderer.paradropTargets.find((q: any) => Math.abs(q.x - cx) + Math.abs(q.y - cy) === 2);
      return t;
    }, setup);
    const pt = await tileClient(page, dest.x, dest.y);
    await page.mouse.click(pt.x, pt.y + 4);
    const u = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const q = g.units.find((x: any) => x.id === id);
      return { x: q.x, y: q.y, mode: (window as unknown as W).__epochApp.targetMode };
    }, setup.id);
    expect({ x: u.x, y: u.y }).toEqual({ x: dest.x, y: dest.y });
    expect(u.mode).toBeNull();
  });

  test('sentry wakes when an enemy comes within 2 tiles (logged)', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      g.units = g.units.filter((u: any) => !(u.x >= 6 && u.x <= 10 && u.y >= 11 && u.y <= 14));
      const s = g.spawnUnit(p, 'rifleman', 7, 12);
      s.orders = 'sentry';
      const far = g.spawnUnit(p, 'rifleman', 7, 14);
      far.orders = 'sentry';
      g.refreshVision();
      const woken0 = g.wakeSentriesNearEnemies(p).length;
      const e = g.cities.find((c: any) => c.civId !== p).civId;
      // Build 2 (Civ II): units see 1 tile, so the raider must step into view (next to it).
      g.spawnUnit(e, 'warrior', 8, 12);
      g.refreshVision();
      const woken = g.wakeSentriesNearEnemies(p).map((u: any) => u.id);
      return { woken0, woken, s: s.id, far: far.id, orders: s.orders, log: g.logEntries.at(-1) };
    });
    expect(r.woken0).toBe(0);
    expect(r.woken).toContain(r.s);
    expect(r.orders).toBe('none');
    expect(r.log.text).toMatch(/wakes/);
    expect(r.log.x).toBe(7);
  });

  test('tech tree: set a multi-step goal; discovery continues along the path', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('epoch-ii-coach-dismissed', '1'));
    await page.goto('/');
    await page.getByTestId('btn-new').click();
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochApp.techSelectedId = 'currency';
      w.__epochApp.showTech();
    });
    await expect(page.getByTestId('tech-goal-btn')).toBeVisible();
    await page.getByTestId('tech-goal-btn').click();
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      const first = civ.researching;
      civ.researchProgress = 99999;
      g.endTurn();
      return { goal: civ.researchGoal, first, next: civ.researching, techs: civ.techs.slice() };
    });
    expect(r.goal).toBe('currency');
    expect(r.first).toBe('bronze_working');
    expect(r.techs).toContain('bronze_working');
    expect(r.next).toBe('currency');
  });
  test('tap on an adjacent empty enemy city captures it (no label swallowing)', async ({ page }) => {
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ec = g.cities.find((c: any) => c.civId !== p);
      g.units = g.units.filter((u: any) => !(u.x === ec.x && u.y === ec.y));
      g.units = g.units.filter((u: any) => !(u.x === ec.x - 1 && u.y === ec.y));
      const t = g.spawnUnit(p, 'tank', ec.x - 1, ec.y);
      g.refreshVision();
      g.selectedUnitId = t.id;
      g.cameraX = ec.x;
      g.cameraY = ec.y;
      w.__epochApp.updateHUD();
      w.__epochApp.renderer.render(g);
      return { x: ec.x, y: ec.y, id: ec.id };
    });
    const pt = await tileClient(page, d.x, d.y);
    // Tap the lower half of the city tile, where the name plate sits.
    await page.mouse.click(pt.x, pt.y + 10);
    const owner = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      return g.cities.find((c: any) => c.id === id).civId === g.config.playerCivId;
    }, d.id);
    expect(owner).toBe(true);
  });

  test('peace-time target asks to declare war before attacking', async ({ page }) => {
    await tiny(page);
    const d = await duelSetup(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.playerCiv;
      const e = g.cities.find((c: any) => c.civId !== p.id).civId;
      p.atWar = p.atWar.filter((x: number) => x !== e);
      g.civs[e].atWar = g.civs[e].atWar.filter((x: number) => x !== p.id);
    });
    const pt = await tileClient(page, d.fx, d.fy);
    await page.mouse.click(pt.x, pt.y + 6);
    await expect(page.getByTestId('btn-attack-confirm')).toHaveText(/Declare war/);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.combatFeedbackSeq)).toBe(0);
    await page.getByTestId('btn-attack-confirm').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.combatFeedbackSeq)).toBeGreaterThan(0);
  });

  test('stack picker lists the units on a tile; own city tap opens the city', async ({ page }) => {
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const x = 8;
      const y = 11;
      g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
      const a = g.spawnUnit(p, 'rifleman', x, y);
      const b = g.spawnUnit(p, 'tank', x, y);
      g.refreshVision();
      g.selectedUnitId = null;
      g.cameraX = x;
      g.cameraY = y;
      w.__epochApp.updateHUD();
      w.__epochApp.renderer.render(g);
      const city = g.cities.find((c: any) => c.civId === p);
      return { x, y, a: a.id, b: b.id, cx: city.x, cy: city.y };
    });
    const pt = await tileClient(page, d.x, d.y);
    await page.mouse.click(pt.x, pt.y + 4);
    await expect(page.getByTestId('stack-picker')).toBeVisible();
    await expect(page.getByTestId('stack-pick-unit')).toHaveCount(2);
    await page.getByTestId('stack-pick-unit').filter({ hasText: 'Tank' }).click();
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId)).toBe(d.b);
    // Own city (with garrison) opens on tap
    await page.evaluate(({ cx, cy }) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = null;
      w.__epochGame.cameraX = cx;
      w.__epochGame.cameraY = cy;
      w.__epochApp.updateHUD();
      w.__epochApp.renderer.render(w.__epochGame);
    }, d);
    const cp = await tileClient(page, d.cx, d.cy);
    await page.mouse.click(cp.x, cp.y + 8);
    await expect(page.getByTestId('city-modal')).toBeVisible();
  });

  test('city loss is a blocking alert; HUD shows net gold and a treasury warning', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.playerCityLossAlerts = ['Rome has fallen to the Egyptians!'];
      w.__epochApp.afterTurn();
    });
    await expect(page.getByTestId('city-loss-alert')).toBeVisible();
    await page.getByTestId('btn-loss-ok').click();
    await expect(page.getByTestId('city-loss-alert')).toBeHidden();
    const net = await page.evaluate(() => (window as unknown as W).__epochApp.netGold());
    await expect(page.getByTestId('hud-gold-net')).toHaveText(net.net > 0 ? `+${net.net}` : net.net < 0 ? `−${-net.net}` : '0');
    // Force a deficit: warning appears in the look-ahead
    const warn = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
      city.buildings.push('bank', 'university', 'factory', 'sewer', 'stock_exchange', 'research_lab');
      g.playerCiv.gold = 3;
      g.playerCiv.scienceRate = 10;
      g.playerCiv.luxRate = 0;
      w.__epochApp.updateHUD();
      return w.__epochApp.foresightWarnings().map((x: any) => x.text);
    });
    expect(warn.join(' ')).toMatch(/Treasury (will be|is) empty/);
    await expect(page.getByTestId('hud-gold')).toHaveClass(/hud-gold-warn/);
  });

  test('government: tap previews, Start revolution confirms', async ({ page }) => {
    await tiny(page);
    await page.getByTestId('btn-gov').click();
    await page.getByTestId('gov-monarchy').click();
    await expect(page.getByTestId('gov-confirm')).toContainText(/turn/);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.anarchyTurns)).toBe(0);
    await page.getByTestId('btn-revolution').click();
    const r = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv);
    expect(r.anarchyTurns).toBeGreaterThan(0);
    expect(r.pendingGovernment).toBe('monarchy');
    // Ratings differ between governments
    const texts = await page.locator('.gov-stats').allInnerTexts();
    expect(new Set(texts).size).toBeGreaterThan(3);
  });

  test('city: unworking a tile makes an entertainer; eaten shows true consumption', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      w.__epochApp.openCityById(city.id);
    });
    const before = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return g.cities.find((c: any) => c.id === g.selectedCityId).specialists.entertainer;
    });
    await page.locator('.city-radius-iso .mini-cell.worked.clickable').first().click();
    const after = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.id === g.selectedCityId);
      return { ent: c.specialists.entertainer, size: c.size };
    });
    expect(after.ent).toBe(before + 1);
    await expect(page.getByTestId('yield-food-eaten')).toContainText(new RegExp(`${after.size * 2} eaten`));
  });
});

test.describe('UI wiring (phone 390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('touch combat preview: first tap shows odds, second tap attacks', async ({ page }) => {
    await tiny(page);
    const d = await duelSetup(page);
    const pt = await tileClient(page, d.fx, d.fy);
    await page.touchscreen.tap(pt.x, pt.y + 6);
    await expect(page.getByTestId('attack-odds')).toHaveText(/\d+%/);
    const seq0 = await page.evaluate(() => (window as unknown as W).__epochGame.combatFeedbackSeq);
    expect(seq0).toBe(0);
    await page.touchscreen.tap(pt.x, pt.y + 6);
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.combatFeedbackSeq)).toBeGreaterThan(0);
  });

  test('new screens fit the phone: no overflow, 44px targets, 42px work tiles', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.openCityById(g.cities.find((c: any) => c.civId === g.config.playerCivId).id);
    });
    await expect(page.getByTestId('city-modal')).toBeVisible();
    const cell = await page.locator('.city-radius-iso .mini-cell').first().boundingBox();
    expect(cell!.height).toBeGreaterThanOrEqual(42);
    await noHorizontalOverflow(page, 'city');
    const smallQueue = await page.evaluate(() =>
      [...document.querySelectorAll('.prod-queue-add')]
        .map((b) => b.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.width < 44 || r.height < 44)).length
    );
    expect(smallQueue).toBe(0);
    await page.getByTestId('btn-modal-close').click();
    for (const [btn, modal] of [
      ['btn-space', 'space-modal'],
      ['btn-saves', 'saves-modal'],
      ['btn-advisors', 'advisors-modal'],
      ['btn-gov', 'gov-modal'],
    ]) {
      await page.getByTestId('btn-menu').click();
      await page.getByTestId(btn).click();
      await expect(page.getByTestId(modal)).toBeVisible();
      const box = (await page.getByTestId(modal).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(388);
      await noHorizontalOverflow(page, modal);
      if (btn === 'btn-advisors') {
        for (const tab of ['cities', 'military', 'log']) {
          await page.getByTestId(`advisor-tab-${tab}`).click();
          await noHorizontalOverflow(page, `advisors ${tab}`);
          const tb = (await page.getByTestId(`advisor-tab-${tab}`).boundingBox())!;
          expect(tb.height).toBeGreaterThanOrEqual(44);
        }
      }
      await page.getByTestId('btn-modal-close').click();
      await expect(page.getByTestId(modal)).toBeHidden();
    }
  });

  test('tech tree: zoom buttons scale the tree; tap shows details', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showTech());
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    const z0 = await page.getByTestId('tech-zoom-val').textContent();
    await page.getByTestId('tech-zoom-out').click();
    const z1 = await page.getByTestId('tech-zoom-val').textContent();
    expect(parseInt(z1!)).toBeLessThan(parseInt(z0!));
    await page.locator('.tech-node.tech-available').first().tap();
    await expect(page.getByTestId('tech-detail-name')).toBeVisible();
    await expect(page.getByTestId('tech-detail')).toBeInViewport();
    await noHorizontalOverflow(page, 'tech');
  });

  test('phone action bar: primaries in the bar, the rest behind More ▸ / Build ▸', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      g.playerCiv.techs.push('pottery');
      const s = g.spawnUnit(p, 'settler', 8, 11);
      g.selectedUnitId = s.id;
      w.__epochApp.updateHUD();
    });
    await expect(page.getByTestId('btn-sheet-build')).toBeVisible();
    await expect(page.getByTestId('btn-sheet-more')).toBeVisible();
    // Design wave 2: closed, the More orders stay in the DOM (hidden) so the ☰ Orders menu can list them.
    await expect(page.getByTestId('btn-disband')).toBeHidden();
    await page.getByTestId('btn-sheet-more').click();
    await expect(page.getByTestId('action-sheet-more')).toBeVisible();
    await expect(page.getByTestId('btn-disband')).toBeVisible();
    await page.getByTestId('btn-sheet-build').click();
    await expect(page.getByTestId('action-sheet-build')).toBeVisible();
    const road = page.getByTestId('btn-road');
    await expect(road).toBeVisible();
    const box = (await road.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await road.click();
    await expect(page.getByTestId('action-sheet-build')).toHaveCount(0);
  });
});
