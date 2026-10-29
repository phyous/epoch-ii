import { test, expect, type Page, type Browser } from '@playwright/test';

/**
 * PANEL-X-CLICKTHROUGH-MAP (QA High, b175 T148: the Turn Report X moved the selected Caravan,
 * which barbarians then killed). A press meant for a panel over the map must never act on the
 * map: no step, no Goto preview, no "No route" / "Unexplored land" toast, no city opening.
 * The panels close on click, so the second press of a double click / double tap (and a press
 * aimed at a panel that fades by itself just before it lands) used to reach the canvas.
 *
 * GOTO-CANCEL-X-IGNORED: the turn report sat over the Goto banner, so its Cancel X was
 * unreachable and the route stayed armed.
 * Merchant "Tax rates" on the advisor card opens the tax screen.
 */
type W = Window & { __epochGame: any; __epochApp: any; __epochShowAdvisorPopup: any };

const VIEWPORTS = [
  { name: '1280 mouse', touch: false, viewport: { width: 1280, height: 800 } },
  { name: '390 touch', touch: true, viewport: { width: 390, height: 844 } },
];

async function open(browser: Browser, touch: boolean, viewport: { width: number; height: number }) {
  const ctx = await browser.newContext(touch ? { viewport, hasTouch: true, isMobile: true } : { viewport });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
    (window as any).__epochMoments = 'full';
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as unknown as W;
    const app = w.__epochApp;
    app.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    for (const row of g.map.tiles) for (const t of row) t.explored[pid] = true;
    const settler = g.units.find((u: any) => u.civId === pid && u.typeId === 'settler');
    if (settler) g.foundCity(settler);
    const city = g.cities.find((c: any) => c.civId === pid);
    // A fresh Warrior next to the city (moves left), selected; the camera on it.
    let spot = { x: city.x, y: city.y };
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]]) {
      const t = g.map.tiles[city.y + dy]?.[city.x + dx];
      if (t && t.terrain !== 'ocean' && !g.unitsAt(city.x + dx, city.y + dy).length) {
        spot = { x: city.x + dx, y: city.y + dy };
        break;
      }
    }
    const u = g.spawnUnit(pid, 'warrior', spot.x, spot.y);
    (window as any).__unitId = u.id;
    (window as any).__cityId = city.id;
    const ai = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
    if (!g.playerCiv.met.includes(ai.id)) g.playerCiv.met.push(ai.id);
    if (!ai.met.includes(pid)) ai.met.push(pid);
    (window as any).__aiId = ai.id;
    if (!g.playerCiv.researching) g.playerCiv.researching = 'alphabet';
    app.productionPickerGate = false;
    app.sciencePickerGate = false;
    app.moments.reset?.();
    app.hideOverlay?.();
    app.screen = 'playing';
    g.screen = 'playing';
    g.selectedUnitId = u.id;
    app.updateHUD();
    // A camera where the whole viewport is map, so every panel button sits over real tiles.
    const fits = () => {
      for (let i = 0; i <= 8; i++)
        for (let j = 0; j <= 8; j++) if (!app.tileFromClient((innerWidth * i) / 8, (innerHeight * j) / 8)) return false;
      return true;
    };
    const cx = Math.floor(g.map.width / 2);
    const cy = Math.floor(g.map.height / 2);
    let ok = false;
    for (const z of [g.zoom, 1.5, 2, 2.5]) {
      if (ok) break;
      g.zoom = z;
      for (let r = 0; r < Math.max(g.map.width, g.map.height) && !ok; r++)
        for (let dx = -r; dx <= r && !ok; dx++)
          for (const dy of [-r + Math.abs(dx), r - Math.abs(dx)]) {
            g.cameraX = cx + dx;
            g.cameraY = Math.max(0, Math.min(g.map.height - 1, cy + dy));
            if (fits()) {
              ok = true;
              break;
            }
          }
    }
    (window as any).__cameraFits = { ok, zoom: g.zoom };
    app.requestRender();
    // Every map-tap branch is counted from here on.
    (window as any).__mapTaps = [];
    for (const k of ['onMapTap', 'handleForeignTap', 'handleGotoTap', 'pressOwnTile', 'previewGotoTo', 'showTileInfo', 'showUnitsHere', 'openCityById']) {
      const orig = app[k].bind(app);
      app[k] = (...a: unknown[]) => {
        (window as any).__mapTaps.push(k);
        return orig(...a);
      };
    }
  });
  return { ctx, page };
}

/** Back to the plain map with the Warrior selected, after any shield has lapsed. */
async function reset(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as W;
    const app = w.__epochApp;
    const g = w.__epochGame;
    app.hideOverlay?.();
    app.hideTurnReport?.();
    document.querySelectorAll('[data-testid="advisor-popup"]').forEach((e) => e.remove());
    app.screen = 'playing';
    g.screen = 'playing';
    g.selectedUnitId = (window as any).__unitId;
    app.clearGotoPreview();
    app.updateHUD();
  });
  await page.waitForTimeout(800);
}

const unitState = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const u = g.units.find((v: any) => v.id === (window as any).__unitId);
    return { x: u.x, y: u.y, moves: u.movesLeft, orders: u.orders, selected: g.selectedUnitId === u.id };
  });

async function pressTwice(page: Page, touch: boolean, p: { x: number; y: number }) {
  if (touch) {
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(90);
    await page.touchscreen.tap(p.x, p.y);
  } else {
    await page.mouse.dblclick(p.x, p.y);
  }
}

/** Centre of a control, asserting a real map tile lies under it (the bug's setting). */
async function overMap(page: Page, testId: string, within?: string, label = testId) {
  const loc = within ? page.getByTestId(within).getByTestId(testId).first() : page.getByTestId(testId).first();
  await expect(loc).toBeVisible();
  const b = (await loc.boundingBox())!;
  const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const under = await page.evaluate(([x, y]) => (window as unknown as W).__epochApp.tileFromClient(x, y), [c.x, c.y]);
  expect(under, `${label}: a map tile under ${testId}`).not.toBeNull();
  return c;
}

async function expectMapUntouched(page: Page, label: string, before: Awaited<ReturnType<typeof unitState>>) {
  await page.waitForTimeout(450);
  expect(await page.evaluate(() => (window as any).__mapTaps), `${label}: no map tap`).toEqual([]);
  expect(await unitState(page), `${label}: unit not moved, still selected`).toEqual(before);
  expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview), `${label}: no Goto preview`).toBeNull();
  await expect(page.getByTestId('goto-hint'), `${label}: no Goto banner`).toHaveClass(/hidden/);
  await expect(page.getByTestId('ui-toast'), `${label}: no map toast`).toHaveClass(/hidden/);
}

/** Every overlay type, each closed by a double press on its close / action button. */
const SURFACES: { name: string; open: (page: Page) => Promise<void>; button: string; within?: string; after?: (page: Page) => Promise<void> }[] = [
  {
    name: 'Turn Report X',
    open: (page) =>
      page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        w.__epochApp.showTurnReport([{ text: 'The Babylonians sent an envoy.', kind: 'diplomacy', turn: g.turn, civIds: [0] }], g.turn);
      }),
    button: 'btn-turn-report-close',
  },
  {
    name: "Turn Report 'open the log' then the log's X",
    open: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        w.__epochApp.showTurnReport([{ text: 'The Babylonians sent an envoy.', kind: 'diplomacy', turn: g.turn, civIds: [0] }], g.turn);
      });
      await page.getByTestId('btn-turn-report-log').click();
      await expect(page.getByTestId('overlay')).not.toHaveClass(/hidden/);
      await page.waitForTimeout(800);
    },
    button: 'btn-modal-close',
  },
  {
    name: "Advisor card 'Thank you'",
    open: (page) =>
      page.evaluate(() => {
        const w = window as unknown as W;
        w.__epochShowAdvisorPopup(w.__epochApp, { id: 'military', mood: 'worried', text: 'Our cities need defenders.', facts: [], urgency: 2, topic: 'probe-a' });
      }),
    button: 'advisor-popup-dismiss',
  },
  {
    name: "Advisor card 'Don't advise me'",
    open: (page) =>
      page.evaluate(() => {
        const w = window as unknown as W;
        w.__epochShowAdvisorPopup(w.__epochApp, { id: 'domestic', mood: 'worried', text: 'The granaries are thin.', facts: [], urgency: 2, topic: 'probe-b' });
      }),
    button: 'advisor-popup-off',
  },
  { name: 'Save / Load X', open: (page) => page.evaluate(() => (window as unknown as W).__epochApp.showSaves()), button: 'btn-modal-close' },
  { name: 'Diplomacy X', open: (page) => page.evaluate(() => (window as unknown as W).__epochApp.showDiplo()), button: 'btn-modal-close' },
  {
    name: 'Audience (Declare War flow) X',
    open: async (page) => {
      await page.evaluate(() => (window as unknown as W).__epochApp.showDiplo());
      await page.getByTestId(`diplo-meet-${await page.evaluate(() => (window as any).__aiId)}`).click();
      await expect(page.getByTestId('diplo-meeting')).toBeVisible();
      await page.waitForTimeout(800);
    },
    button: 'btn-modal-close',
    within: 'diplo-meeting',
  },
  {
    name: 'City window X',
    open: (page) => page.evaluate(() => (window as unknown as W).__epochApp.openCityById((window as any).__cityId)),
    button: 'btn-modal-close',
    within: 'city-modal',
  },
  { name: 'Science (tech) X', open: (page) => page.evaluate(() => (window as unknown as W).__epochApp.showTech()), button: 'btn-modal-close' },
  {
    name: 'Discovery moment Continue',
    open: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const civ = w.__epochGame.playerCiv;
        if (!civ.techs.includes('bronze_working')) civ.techs.push('bronze_working');
        void w.__epochApp.moments.techGained(['bronze_working'], 'Your scholars have discovered');
      });
      await expect(page.getByTestId('moment-layer')).toBeVisible();
      await page.waitForTimeout(900);
    },
    button: 'moment-continue',
  },
];

for (const vp of VIEWPORTS) {
  test.describe(`PANEL-X-CLICKTHROUGH-MAP @ ${vp.name}`, () => {
    test.describe.configure({ timeout: 180_000 });

    test('closing every overlay type never reaches the map under its button', async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      for (const s of SURFACES) {
        await reset(page);
        await s.open(page);
        await page.evaluate(() => {
          const w = window as unknown as W;
          w.__epochGame.selectedUnitId = (window as any).__unitId;
        });
        const p = await overMap(page, s.button, s.within, s.name);
        // Let enter animations finish so the press lands on the settled button.
        await page.waitForTimeout(300);
        const before = await unitState(page);
        expect(before.selected, `${s.name}: the unit is selected`).toBe(true);
        expect(before.moves, `${s.name}: the unit has moves`).toBeGreaterThan(0);
        await page.evaluate(() => {
          (window as any).__mapTaps = [];
          document.querySelector('[data-testid="ui-toast"]')?.classList.add('hidden');
        });
        await pressTwice(page, vp.touch, p);
        await expectMapUntouched(page, s.name, before);
      }
      await ctx.close();
    });

    test('a press aimed at the Turn Report as it fades by itself does not act on the map', async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      await reset(page);
      await SURFACES[0]!.open(page);
      const p = await overMap(page, 'btn-turn-report-close');
      const before = await unitState(page);
      await page.evaluate(() => {
        (window as any).__mapTaps = [];
        (window as unknown as W).__epochApp.armTurnReportFade(250);
      });
      await page.waitForFunction(() => document.querySelector('[data-testid="turn-report"]')?.classList.contains('hidden'), null, { polling: 'raf' });
      if (vp.touch) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await expectMapUntouched(page, 'auto-faded report', before);
      // The shield is short: a real map press a moment later works again (on the Warrior).
      await page.waitForTimeout(800);
      const m = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const r = w.__epochApp.renderer;
        const u = g.selectedUnit();
        const s = r.tileToScreen(u.x, u.y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
        const rect = r.canvas.getBoundingClientRect();
        return { x: rect.left + s.x, y: rect.top + s.y };
      });
      if (vp.touch) await page.touchscreen.tap(m.x, m.y);
      else await page.mouse.click(m.x, m.y);
      await page.waitForTimeout(200);
      expect((await page.evaluate(() => (window as any).__mapTaps)).length).toBeGreaterThan(0);
      await ctx.close();
    });

    // Mouse only: a touch tap there was already ignored before this fix (base check).
    if (!vp.touch)
    test('TURNREPORT-X-CLICKTHROUGH (b176-5): a press on the X a beat after the report faded by itself is not a map tap', async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      await reset(page);
      await SURFACES[0]!.open(page);
      const p = await overMap(page, 'btn-turn-report-close');
      const before = await unitState(page);
      if (!vp.touch) await page.mouse.move(2, vp.viewport.height - 2);
      await page.evaluate(() => {
        (window as any).__mapTaps = [];
        (window as unknown as W).__epochApp.armTurnReportFade(250);
      });
      await page.waitForFunction(() => document.querySelector('[data-testid="turn-report"]')?.classList.contains('hidden'), null, { polling: 'raf' });
      // Past the 400 ms rect / 300 ms map shields: the pointer was still on its way to the X.
      await page.waitForTimeout(700);
      if (vp.touch) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await expectMapUntouched(page, 'X pressed after the auto-fade', before);
      await ctx.close();
    });

    if (!vp.touch)
      test('TURNREPORT-X-CLICKTHROUGH (b176-5): the report never fades out from under the mouse', async ({ browser }) => {
        const { ctx, page } = await open(browser, vp.touch, vp.viewport);
        await reset(page);
        await SURFACES[0]!.open(page);
        const b = (await page.getByTestId('turn-report').boundingBox())!;
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.evaluate(() => (window as unknown as W).__epochApp.armTurnReportFade(250));
        await page.waitForTimeout(1200);
        await expect(page.getByTestId('turn-report')).not.toHaveClass(/hidden/);
        await page.mouse.move(2, vp.viewport.height - 2);
        await expect(page.getByTestId('turn-report')).toHaveClass(/hidden/, { timeout: 4000 });
        await ctx.close();
      });

    test("the Merchant's 'Tax rates' opens the tax screen; the press never reaches the map", async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      await reset(page);
      await page.evaluate(() => {
        const w = window as unknown as W;
        w.__epochShowAdvisorPopup(w.__epochApp, { id: 'trade', mood: 'worried', text: 'The treasury runs dry.', facts: [], urgency: 2, topic: 'probe-tax', panel: 'tax' });
      });
      const p = await overMap(page, 'advisor-popup-act');
      await expect(page.getByTestId('advisor-popup-act')).toHaveText('Tax rates');
      await page.waitForTimeout(300);
      const before = await unitState(page);
      await page.evaluate(() => ((window as any).__mapTaps = []));
      await pressTwice(page, vp.touch, p);
      await expect(page.getByTestId('tax-row-tax')).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as W).__epochApp.screen)).toBe('tax');
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => (window as any).__mapTaps)).toEqual([]);
      expect(await unitState(page)).toEqual(before);
      await ctx.close();
    });

    test('GOTO-CANCEL-X-IGNORED: the Goto banner X cancels the route even with the turn report up', async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      await reset(page);
      await SURFACES[0]!.open(page);
      const dest = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const u = g.selectedUnit();
        for (let r = 3; r < 7; r++)
          for (const [dx, dy] of [[r, 0], [0, r], [-r, 0], [0, -r], [r, r], [-r, -r]]) {
            const x = u.x + dx;
            const y = u.y + dy;
            const t = g.map.tiles[y]?.[x];
            if (t && t.terrain !== 'ocean' && !g.cityAt(x, y) && g.findUnitPath(u, x, y).length) {
              w.__epochApp.previewGotoTo(x, y);
              return { x, y };
            }
          }
        return null;
      });
      expect(dest).not.toBeNull();
      await expect(page.getByTestId('btn-goto-cancel')).toBeVisible();
      const b = (await page.getByTestId('btn-goto-cancel').boundingBox())!;
      const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      // Nothing (the turn report) sits over the banner's X.
      const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid]')?.getAttribute('data-testid'), [c.x, c.y]);
      expect(top).toBe('btn-goto-cancel');
      const before = await unitState(page);
      if (vp.touch) await page.touchscreen.tap(c.x, c.y);
      else await page.mouse.click(c.x, c.y);
      await expect(page.getByTestId('goto-hint')).toHaveClass(/hidden/);
      expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview)).toBeNull();
      const after = await unitState(page);
      expect({ x: after.x, y: after.y, orders: after.orders }).toEqual({ x: before.x, y: before.y, orders: before.orders });
      // The report comes back once the banner is gone.
      await expect(page.getByTestId('turn-report')).toBeVisible();
      await ctx.close();
    });

    test('QA (a): with NO unit selected, closing the Turn Report X gives no tile feedback (no tap, outline or toast)', async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      await reset(page);
      await SURFACES[0]!.open(page);
      const p = await overMap(page, 'btn-turn-report-close');
      // The tiles under the X are dark: a tap there would say "Unexplored land. Select a unit…".
      await page.evaluate(([x, y]) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const t = app.tileFromClient(x, y);
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const tile = g.map.tiles[t.y + dy]?.[t.x + dx];
            if (tile && !g.cityAt(t.x + dx, t.y + dy) && !g.unitsAt(t.x + dx, t.y + dy).length) tile.explored[g.config.playerCivId] = false;
          }
        g.selectedUnitId = null;
        app.updateHUD();
        app.requestRender();
        (window as any).__mapTaps = [];
        document.querySelector('[data-testid="ui-toast"]')?.classList.add('hidden');
      }, [p.x, p.y]);
      await page.waitForTimeout(300);
      const sel = () => page.evaluate(() => { const g = (window as unknown as W).__epochGame; return { u: g.selectedUnitId, c: g.selectedCityId }; });
      const before = await sel();
      await pressTwice(page, vp.touch, p);
      await page.waitForTimeout(450);
      expect(await page.evaluate(() => (window as any).__mapTaps)).toEqual([]);
      await expect(page.getByTestId('ui-toast')).toHaveClass(/hidden/);
      expect(await sel()).toEqual(before);
      const hover = await page.evaluate(([x, y]) => {
        const w = window as unknown as W;
        const r = w.__epochApp.renderer;
        const t = w.__epochApp.tileFromClient(x, y);
        return r.hoverX === t.x && r.hoverY === t.y;
      }, [p.x, p.y]);
      expect(hover, 'no outline on the tile under the X').toBe(false);
      await ctx.close();
    });

    test('QA (b): a Caravan whose Goto was stopped never moves: preview cancelled, End Turn, report X; the Goto does not resume', async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      await reset(page);
      const setup = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const pid = g.config.playerCivId;
        // Keep End Turn quiet around the Caravan: no barbarians anywhere.
        g.units = g.units.filter((u: any) => u.civId !== 19);
        const warrior = g.units.find((u: any) => u.id === (window as any).__unitId);
        const cv = g.spawnUnit(pid, 'caravan', warrior.x, warrior.y);
        let dest: { x: number; y: number } | null = null;
        for (let r = 4; r <= 7 && !dest; r++)
          for (const [dx, dy] of [[r, 0], [0, r], [-r, 0], [0, -r], [r, r], [-r, -r]]) {
            const t = g.map.tiles[cv.y + dy]?.[cv.x + dx];
            if (t && t.terrain !== 'ocean' && !g.cityAt(cv.x + dx, cv.y + dy) && g.findUnitPath(cv, cv.x + dx, cv.y + dy).length > 3) {
              dest = { x: cv.x + dx, y: cv.y + dy };
              break;
            }
          }
        g.setGoto(cv, dest!.x, dest!.y);
        // setGoto may already have walked this turn; give it its move back for the test.
        cv.movesLeft = 1;
        cv.arrivalAction = 'trade';
        // A Barbarian Archer comes into view right beside it: the Goto stops.
        let spot: { x: number; y: number } | null = null;
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const t = g.map.tiles[cv.y + dy]?.[cv.x + dx];
          if (t && t.terrain !== 'ocean' && !g.cityAt(cv.x + dx, cv.y + dy) && !g.unitsAt(cv.x + dx, cv.y + dy).length) {
            spot = { x: cv.x + dx, y: cv.y + dy };
            break;
          }
        }
        const archer = g.spawnUnit(19, 'archer', spot!.x, spot!.y);
        const hit = g.interruptOrdersNearEnemies(pid).map((u: any) => u.id);
        const log = g.logEntries.slice(-3).map((e: any) => e.text).join(' | ');
        g.removeUnit(archer);
        g.selectedUnitId = cv.id;
        app.updateHUD();
        (window as any).__unitId = cv.id;
        return { id: cv.id, hit, log, orders: cv.orders, arrival: cv.arrivalAction, dest };
      });
      expect(setup.hit).toContain(setup.id);
      expect(setup.log).toMatch(/Caravan stopped \d+ tiles? short of its Goto .*: Barbarian Archer sighted/);
      expect(setup.orders).toBe('none');
      expect(setup.arrival).toBeNull();
      // A new Goto preview, cancelled with the banner X.
      await page.evaluate((d) => (window as unknown as W).__epochApp.previewGotoTo(d.x, d.y), setup.dest!);
      const xb = (await page.getByTestId('btn-goto-cancel').boundingBox())!;
      if (vp.touch) await page.touchscreen.tap(xb.x + xb.width / 2, xb.y + xb.height / 2);
      else await page.mouse.click(xb.x + xb.width / 2, xb.y + xb.height / 2);
      await expect(page.getByTestId('goto-hint')).toHaveClass(/hidden/);
      const at = await unitState(page);
      expect(at.orders).toBe('none');
      // End Turn, then the turn report's X.
      await page.evaluate(async () => {
        const w = window as unknown as W;
        await w.__epochApp.doEndTurn();
      });
      await page.waitForFunction(() => (window as unknown as W).__epochApp.screen === 'playing' && !(window as unknown as W).__epochGame.endTurnBusy, null, { timeout: 30_000 }).catch(() => {});
      await page.waitForTimeout(600);
      await page.evaluate(() => {
        const w = window as unknown as W;
        const app = w.__epochApp;
        app.hideOverlay?.();
        app.screen = 'playing';
        w.__epochGame.screen = 'playing';
        w.__epochGame.selectedUnitId = (window as any).__unitId;
        app.updateHUD();
        if (!document.querySelector('[data-testid="btn-turn-report-close"]') || document.querySelector('[data-testid="turn-report"]')?.classList.contains('hidden')) {
          const g = w.__epochGame;
          app.showTurnReport([{ text: 'The Babylonians sent an envoy.', kind: 'diplomacy', turn: g.turn, civIds: [0] }], g.turn);
        }
      });
      const afterEnd = await unitState(page);
      expect({ x: afterEnd.x, y: afterEnd.y, orders: afterEnd.orders }, 'End Turn did not resume the stopped Goto').toEqual({ x: at.x, y: at.y, orders: 'none' });
      const p = await overMap(page, 'btn-turn-report-close');
      await page.waitForTimeout(300);
      const before = await unitState(page);
      await page.evaluate(() => ((window as any).__mapTaps = []));
      await pressTwice(page, vp.touch, p);
      await expectMapUntouched(page, 'Caravan: report X', before);
      // And the next turn start does not pick the old route up either.
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        g.runStandingOrders(g.config.playerCivId);
      });
      const later = await unitState(page);
      expect({ x: later.x, y: later.y, orders: later.orders }).toEqual({ x: at.x, y: at.y, orders: 'none' });
      await ctx.close();
    });

    test('QA (c): the Goto preview X (single and double press) cancels with no move', async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      for (const twice of [false, true]) {
        await reset(page);
        const dest = await page.evaluate(() => {
          const w = window as unknown as W;
          const g = w.__epochGame;
          const u = g.selectedUnit();
          for (let r = 3; r < 7; r++)
            for (const [dx, dy] of [[r, 0], [0, r], [-r, 0], [0, -r], [r, r], [-r, -r]]) {
              const x = u.x + dx;
              const y = u.y + dy;
              const t = g.map.tiles[y]?.[x];
              if (t && t.terrain !== 'ocean' && !g.cityAt(x, y) && g.findUnitPath(u, x, y).length) {
                w.__epochApp.previewGotoTo(x, y);
                return { x, y };
              }
            }
          return null;
        });
        expect(dest).not.toBeNull();
        const b = (await page.getByTestId('btn-goto-cancel').boundingBox())!;
        const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        const before = await unitState(page);
        await page.evaluate(() => ((window as any).__mapTaps = []));
        if (twice) await pressTwice(page, vp.touch, c);
        else if (vp.touch) await page.touchscreen.tap(c.x, c.y);
        else await page.mouse.click(c.x, c.y);
        await expectMapUntouched(page, `Goto X ${twice ? 'double' : 'single'}`, before);
      }
      await ctx.close();
    });

    for (const twice of [false, true]) {
      test(`QA b175-17: Steward 'Show me' (${twice ? 'double' : 'single'} press) with a Caravan selected opens the starving city; the Caravan stays put`, async ({ browser }) => {
        const { ctx, page } = await open(browser, vp.touch, vp.viewport);
        await reset(page);
        const ids = await page.evaluate(() => {
          const w = window as unknown as W;
          const g = w.__epochGame;
          const app = w.__epochApp;
          const pid = g.config.playerCivId;
          const warrior = g.units.find((u: any) => u.id === (window as any).__unitId);
          const cv = g.spawnUnit(pid, 'caravan', warrior.x, warrior.y);
          g.selectedUnitId = cv.id;
          (window as any).__unitId = cv.id;
          const city = g.cities.find((c: any) => c.id === (window as any).__cityId);
          app.updateHUD();
          // The Steward's starving-city card (panel 'city': Show me).
          w.__epochShowAdvisorPopup(app, { id: 'domestic', mood: 'worried', text: `${city.name} is starving.`, facts: [], urgency: 2, topic: `starve-${city.id}`, panel: 'city', cityId: city.id });
          return { cv: cv.id, city: city.id };
        });
        await expect(page.getByTestId('advisor-popup-act')).toHaveText('Show me');
        const p = await overMap(page, 'advisor-popup-act');
        await page.waitForTimeout(300);
        const before = await page.evaluate((id) => {
          const u = (window as unknown as W).__epochGame.units.find((v: any) => v.id === id);
          return { x: u.x, y: u.y, moves: u.movesLeft, orders: u.orders };
        }, ids.cv);
        await page.evaluate(() => ((window as any).__mapTaps = []));
        if (twice) await pressTwice(page, vp.touch, p);
        else if (vp.touch) await page.touchscreen.tap(p.x, p.y);
        else await page.mouse.click(p.x, p.y);
        await expect(page.getByTestId('city-modal')).toBeVisible();
        await page.waitForTimeout(450);
        expect(await page.evaluate(() => (window as unknown as W).__epochGame.selectedCityId)).toBe(ids.city);
        await expect(page.getByTestId('city-modal')).toBeVisible();
        const after = await page.evaluate((id) => {
          const u = (window as unknown as W).__epochGame.units.find((v: any) => v.id === id);
          return { x: u.x, y: u.y, moves: u.movesLeft, orders: u.orders };
        }, ids.cv);
        expect(after, 'the Caravan did not move').toEqual(before);
        expect(await page.evaluate(() => (window as any).__mapTaps.filter((k: string) => k !== 'openCityById'))).toEqual([]);
        expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview)).toBeNull();
        await expect(page.getByTestId('goto-hint')).toHaveClass(/hidden/);
        await ctx.close();
      });
    }

    // Overseer c10b: the shield eats only the trailing press of the closing gesture — a
    // deliberate tap on the same spot a beat later (450 ms, 1 s) is a normal map tap.
    for (const delay of [450, 1000]) {
      test(`a deliberate tap on the Turn Report X's spot ${delay} ms after closing it reaches the map`, async ({ browser }) => {
        const { ctx, page } = await open(browser, vp.touch, vp.viewport);
        await reset(page);
        await page.evaluate(() => {
          const w = window as unknown as W;
          const g = w.__epochGame;
          w.__epochApp.showTurnReport([{ text: 'The Babylonians sent an envoy.', kind: 'diplomacy', turn: g.turn, civIds: [0] }], g.turn);
        });
        const p = await overMap(page, 'btn-turn-report-close');
        await page.waitForTimeout(300);
        await page.evaluate(() => ((window as any).__mapTaps = []));
        if (vp.touch) await page.touchscreen.tap(p.x, p.y);
        else await page.mouse.click(p.x, p.y);
        await expect(page.getByTestId('turn-report')).toBeHidden();
        // (On a phone the report's line then shows in the notification stack, which can sit on
        // that spot: a press on it is a HUD press, not a map tap. Keep it out of the way here.)
        await page.evaluate(() => document.querySelectorAll<HTMLElement>('.notif-stack').forEach((e) => (e.style.display = 'none')));
        await page.waitForTimeout(delay - 50);
        const top = await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement | null)?.dataset.testid ?? document.elementFromPoint(x, y)?.tagName, [p.x, p.y]);
        expect(top, 'the spot is plain map now').toBe('map-canvas');
        expect(await page.evaluate(() => (window as any).__mapTaps), 'the closing press itself never reached the map').toEqual([]);
        if (vp.touch) await page.touchscreen.tap(p.x, p.y);
        else await page.mouse.click(p.x, p.y);
        await expect.poll(() => page.evaluate(() => (window as any).__mapTaps as string[]), { timeout: 2000 }).toContain('onMapTap');
        await ctx.close();
      });
    }

    for (const lost of ['gone', 'captured'] as const) {
      for (const twice of [false, true]) {
        test(`QA b175-17: 'Show me' (${twice ? 'double' : 'single'} press) on a card whose city is ${lost} says so and never moves the selected Caravan`, async ({ browser }) => {
          const { ctx, page } = await open(browser, vp.touch, vp.viewport);
          await reset(page);
          const ids = await page.evaluate(() => {
            const w = window as unknown as W;
            const g = w.__epochGame;
            const app = w.__epochApp;
            const warrior = g.units.find((u: any) => u.id === (window as any).__unitId);
            const cv = g.spawnUnit(g.config.playerCivId, 'caravan', warrior.x, warrior.y);
            g.selectedUnitId = cv.id;
            (window as any).__unitId = cv.id;
            const city = g.cities.find((c: any) => c.id === (window as any).__cityId);
            app.updateHUD();
            w.__epochShowAdvisorPopup(app, { id: 'domestic', mood: 'worried', text: `${city.name} is starving.`, facts: [], urgency: 2, topic: `starve-${city.id}`, panel: 'city', cityId: city.id });
            return { cv: cv.id, city: city.id, name: city.name as string };
          });
          const p = await overMap(page, 'advisor-popup-act');
          await page.waitForTimeout(300);
          const before = await unitState(page);
          // The city starves out / falls between the card appearing and the press landing.
          await page.evaluate((lost) => {
            const g = (window as unknown as W).__epochGame;
            const i = g.cities.findIndex((c: any) => c.id === (window as any).__cityId);
            if (lost === 'gone') g.cities.splice(i, 1);
            else g.cities[i].civId = g.civs.find((c: any) => c.id !== g.config.playerCivId).id;
            (window as any).__mapTaps = [];
          }, lost);
          if (twice) await pressTwice(page, vp.touch, p);
          else if (vp.touch) await page.touchscreen.tap(p.x, p.y);
          else await page.mouse.click(p.x, p.y);
          await page.waitForTimeout(450);
          await expect(page.getByTestId('advisor-popup')).toHaveCount(0);
          expect(await page.evaluate(() => (window as any).__mapTaps.filter((k: string) => k !== 'openCityById'))).toEqual([]);
          const after = await unitState(page);
          expect({ x: after.x, y: after.y, moves: after.moves, orders: after.orders }, 'the Caravan did not move').toEqual({ x: before.x, y: before.y, moves: before.moves, orders: before.orders });
          expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview)).toBeNull();
          await expect(page.getByTestId('goto-hint')).toHaveClass(/hidden/);
          await expect(page.getByTestId('city-modal')).toHaveCount(0);
          expect(ids.cv).toBeGreaterThan(0);
          await ctx.close();
        });
      }
    }

    test("QA b175-17: a press aimed at 'Show me' just as the card is hidden (parked under a cover) never moves the Caravan", async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      await reset(page);
      const cvId = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const warrior = g.units.find((u: any) => u.id === (window as any).__unitId);
        const cv = g.spawnUnit(g.config.playerCivId, 'caravan', warrior.x, warrior.y);
        g.selectedUnitId = cv.id;
        (window as any).__unitId = cv.id;
        const city = g.cities.find((c: any) => c.id === (window as any).__cityId);
        app.updateHUD();
        w.__epochShowAdvisorPopup(app, { id: 'domestic', mood: 'worried', text: `${city.name} is starving.`, facts: [], urgency: 2, topic: `starve-${city.id}`, panel: 'city', cityId: city.id });
        return cv.id as number;
      });
      const p = await overMap(page, 'advisor-popup-act');
      await page.waitForTimeout(300);
      const before = await unitState(page);
      // Something covers the screen (a herald / pre-roll here; the ☰ menu, a moment, a confirm
      // window do the same): the card is parked (hidden) on its next tick…
      await page.evaluate(() => {
        (window as any).__mapTaps = [];
        const h = document.createElement('div');
        h.dataset.testid = 'herald';
        h.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none';
        (window as unknown as W).__epochApp.root.appendChild(h);
      });
      await expect(page.getByTestId('advisor-popup')).toHaveClass(/is-parked/, { timeout: 2000 });
      // …and the press aimed at its Show me lands where it was.
      if (vp.touch) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(450);
      await page.evaluate(() => (window as unknown as W).__epochApp.root.querySelector(':scope > [data-testid="herald"]')?.remove());
      expect(await page.evaluate(() => (window as any).__mapTaps)).toEqual([]);
      const after = await unitState(page);
      expect({ x: after.x, y: after.y, moves: after.moves, orders: after.orders }).toEqual({ x: before.x, y: before.y, moves: before.moves, orders: before.orders });
      expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview)).toBeNull();
      expect(cvId).toBeGreaterThan(0);
      await ctx.close();
    });

    test('every advisor-card action button runs its action (the card closing first never eats it)', async ({ browser }) => {
      const { ctx, page } = await open(browser, vp.touch, vp.viewport);
      for (const [panel, label, screen] of [
        ['tech', 'Science', 'tech'],
        ['tax', 'Tax rates', 'tax'],
        ['diplomacy', 'Diplomacy', 'diplomacy'],
        ['gov', 'Government', 'gov'],
      ] as const) {
        await reset(page);
        await page.evaluate((panel) => {
          const w = window as unknown as W;
          w.__epochShowAdvisorPopup(w.__epochApp, { id: 'trade', mood: 'worried', text: 'Sire.', facts: [], urgency: 2, topic: `probe-${panel}`, panel });
        }, panel);
        await expect(page.getByTestId('advisor-popup-act')).toHaveText(label);
        const p = await overMap(page, 'advisor-popup-act');
        await page.waitForTimeout(300);
        const before = await unitState(page);
        await page.evaluate(() => ((window as any).__mapTaps = []));
        if (vp.touch) await page.touchscreen.tap(p.x, p.y);
        else await page.mouse.click(p.x, p.y);
        await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochApp.screen), { message: label }).toBe(screen);
        await expect(page.getByTestId('overlay')).not.toHaveClass(/hidden/);
        expect(await page.evaluate(() => (window as any).__mapTaps)).toEqual([]);
        expect(await unitState(page)).toEqual(before);
      }
      await ctx.close();
    });
  });
}

/** Client point of a map tile's centre. */
const tileToClient = (page: Page, x: number, y: number) =>
  page.evaluate(([x, y]) => {
    const app = (window as unknown as W).__epochApp;
    const g = (window as unknown as W).__epochGame;
    // Search the client grid for the point whose tile is (x, y), nearest the tile's centre.
    const rc = app.renderer.canvas.getBoundingClientRect();
    const hits: { px: number; py: number }[] = [];
    for (let py = rc.top + 4; py < rc.bottom; py += 4) for (let px = rc.left + 4; px < rc.right; px += 4) {
      const t = app.tileFromClient(px, py);
      if (t && t.x === x && t.y === y) hits.push({ px, py });
    }
    if (!hits.length) return null;
    const cx = hits.reduce((a, h) => a + h.px, 0) / hits.length;
    const cy = hits.reduce((a, h) => a + h.py, 0) / hits.length;
    void g;
    return { x: cx, y: cy };
  }, [x, y]);

test.describe('PANEL-X-CLICKTHROUGH-MAP @ 390 touch: the ☰ drawer', () => {
  test.describe.configure({ timeout: 90_000 });

  test('DRAWER-SCRIM-DOUBLETAP-MOVES: a double tap on the backdrop over a land tile next to the unit closes the drawer and never moves the unit; a tap 1 s later does', async ({ browser }) => {
    const { ctx, page } = await open(browser, true, { width: 390, height: 844 });
    await reset(page);
    await page.getByTestId('btn-menu').tap();
    await expect(page.locator('#game')).toHaveClass(/drawer-open/);
    await page.waitForTimeout(400);
    // A land tile next to the Warrior that only the dark backdrop covers.
    const aim = await (async () => {
      const u = await unitState(page);
      for (const [cx, cy] of [[0, 0], [-2, 0], [-3, 0], [-4, 0], [-3, -2], [-3, 2], [2, 0], [0, 3], [0, -3]]) {
      await page.evaluate(([x, y]) => {
        const g = (window as unknown as W).__epochGame;
        g.cameraX = x;
        g.cameraY = y;
        (window as unknown as W).__epochApp.requestRender();
      }, [u.x + cx, u.y + cy]);
      await page.waitForTimeout(100);
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const tx = u.x + dx;
        const ty = u.y + dy;
        const land = await page.evaluate(([x, y]) => {
          const g = (window as unknown as W).__epochGame;
          const t = g.map.tiles[y]?.[x];
          return !!t && t.terrain !== 'ocean' && !g.cityAt(x, y) && !g.unitsAt(x, y).length;
        }, [tx, ty]);
        if (!land) continue;
        const p = await tileToClient(page, tx, ty);
        if (!p) continue;
        const top = await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement | null)?.dataset.testid, [p.x, p.y]);
        if (top === 'drawer-scrim') return { p, t: { x: tx, y: ty } };
      }
      }
      return null;
    })();
    expect(aim, 'a land tile next to the unit under the backdrop').not.toBeNull();
    const before = await unitState(page);
    await page.evaluate(() => ((window as any).__mapTaps = []));
    await pressTwice(page, true, aim!.p);
    await expect(page.locator('#game')).not.toHaveClass(/drawer-open/);
    await expectMapUntouched(page, 'drawer backdrop double tap', before);
    // A deliberate tap on the same tile a beat later is a normal map tap.
    await page.waitForTimeout(1000);
    await page.touchscreen.tap(aim!.p.x, aim!.p.y);
    await expect.poll(() => page.evaluate(() => (window as any).__mapTaps as string[]), { timeout: 2000 }).toContain('onMapTap');
    await ctx.close();
  });

  test("DRAWER-X-DOUBLETAP-OPENS-SCIENCE: a double tap on the drawer's X closes it and opens nothing underneath", async ({ browser }) => {
    const { ctx, page } = await open(browser, true, { width: 390, height: 844 });
    await reset(page);
    await page.getByTestId('btn-menu').tap();
    await expect(page.locator('#game')).toHaveClass(/drawer-open/);
    await page.waitForTimeout(400);
    const b = (await page.getByTestId('btn-drawer-close').boundingBox())!;
    const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const before = await unitState(page);
    await page.evaluate(() => ((window as any).__mapTaps = []));
    await pressTwice(page, true, p);
    await page.waitForTimeout(500);
    await expect(page.locator('#game')).not.toHaveClass(/drawer-open/);
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.screen), 'no screen opened by the second tap').toBe('playing');
    await expect(page.getByTestId('overlay')).toHaveClass(/hidden/);
    await expectMapUntouched(page, 'drawer X double tap', before);
    // A deliberate tap on what lies under the X, a beat later, works.
    await page.waitForTimeout(1000);
    const top = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y) as HTMLElement | null; return e?.closest('[data-testid]')?.getAttribute('data-testid') ?? null; }, [p.x, p.y]);
    if (top && top !== 'map-canvas') {
      await page.touchscreen.tap(p.x, p.y);
      await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochApp.screen), { message: `a later tap on ${top} acts` }).not.toBe('playing');
    }
    await ctx.close();
  });
});

for (const vp of VIEWPORTS) {
  test.describe(`DISBAND-CONFIRM-REARM @ ${vp.name}`, () => {
    test.describe.configure({ timeout: 90_000 });
    for (const gap of [150, 1000]) {
      test(`More → Disband → one deliberate press on 'Confirm?' ${gap} ms later disbands (never re-arms)`, async ({ browser }) => {
        const { ctx, page } = await open(browser, vp.touch, vp.viewport);
        await reset(page);
        const id = await page.evaluate(() => (window as any).__unitId as number);
        const tap = async (p: { x: number; y: number }) => (vp.touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
        const centre = async (sel: string) => {
          const b = (await page.locator(sel).first().boundingBox())!;
          return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        };
        if (await page.getByTestId('btn-sheet-more').isVisible()) {
          await tap(await centre('[data-testid="btn-sheet-more"]'));
          await page.waitForTimeout(400);
        }
        const p = await centre('[data-testid="btn-disband"]:visible');
        await tap(p);
        await expect(page.locator('[data-testid="btn-disband"]:visible').first()).toContainText(/Confirm\? \(1[12]s\)/);
        await page.waitForTimeout(gap);
        await tap(p);
        await expect.poll(() => page.evaluate((id) => (window as unknown as W).__epochGame.units.some((u: any) => u.id === id), id), { message: 'disbanded by the one Confirm press', timeout: 2000 }).toBe(false);
        expect(await page.evaluate(() => (window as unknown as W).__epochApp.disbandArmedId)).toBeNull();
        await ctx.close();
      });
    }
  });
}
