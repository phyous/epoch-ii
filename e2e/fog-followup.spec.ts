import { test, expect, type Page } from '@playwright/test';

/**
 * FOG-FOLLOWUP (QA b172-5-end on PR #112):
 * - CITY-5x5-ON-LOAD: city sight became the whole 5×5, but a save made before that kept the
 *   21-tile disc until something refreshed vision. Load (and every turn start) recomputes it.
 * - The city's outer ring is drawn, not just known (render matches state).
 * - EXPLORE-WANDERS: land Explore picks the frontier tile that reveals the most, by real
 *   path cost; on open unknown land the known-tile count rises every turn.
 */
async function start(page: Page, seed: number): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
    localStorage.setItem('epoch-ii-anim', 'off');
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate((seed) => (window as unknown as W).__epochApp.startGame({ mapSize: 'medium', difficulty: 'warlord', playerCivId: 7, seed, opponents: 4 }), seed);
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    a.hideOverlay?.();
    a.screen = 'playing';
  });
}

const known = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    let n = 0;
    for (const row of g.map.tiles) for (const t of row) if (t.explored[p]) n++;
    return n;
  });

/** Screen point (page coords) of a tile centre, with the camera on `cam`. */
async function tilePoint(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(([x, y]) => {
    const a = (window as unknown as W).__epochApp;
    const g = a.game;
    const r = a.renderer;
    const s = r.tileToScreen(x, y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const rc = r.canvas.getBoundingClientRect();
    return { x: rc.left + s.x, y: rc.top + s.y };
  }, [x, y]);
}


/** FOG-390-CAMERA: only points where the map canvas itself is on top (not the unit panel / HUD). */
async function mapVisible(page: Page, pts: { x: number; y: number }[]): Promise<boolean[]> {
  return page.evaluate((pts) => {
    const c = (window as unknown as W).__epochApp.renderer.canvas;
    return pts.map((p) => p.x >= 4 && p.y >= 4 && p.x < innerWidth - 4 && p.y < innerHeight - 4 && document.elementFromPoint(p.x, p.y) === c);
  }, pts);
}

/** Every own city's 5×5: how many tiles are known. */
const cityBoxes = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    return g.cities
      .filter((c: any) => c.civId === p)
      .map((c: any) => {
        let n = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const t = g.map.tiles[c.y + dy]?.[(c.x + dx + g.map.width) % g.map.width];
            if (!t || t.explored[p]) n++;
          }
        return n;
      });
  });

/** Mean luminance of a 7×7 patch on the composited screen. */
async function lumAt(page: Page, pts: { x: number; y: number }[]): Promise<number[]> {
  const { PNG } = await import('pngjs');
  const png = PNG.sync.read(await page.screenshot());
  return pts.map(({ x: px, y: py }) => {
    let sum = 0;
    let n = 0;
    for (let y = Math.round(py) - 3; y <= Math.round(py) + 3; y++)
      for (let x = Math.round(px) - 3; x <= Math.round(px) + 3; x++) {
        const k = (y * png.width + x) * 4;
        sum += 0.2126 * png.data[k]! + 0.7152 * png.data[k + 1]! + 0.0722 * png.data[k + 2]!;
        n++;
      }
    return sum / n;
  });
}

test.describe('FOG-FOLLOWUP', () => {
  test('an old-format save (21-tile city view) shows every city 5×5 after load and turn start', async ({ page }) => {
    await start(page, 4242);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const s = g.units.find((u: any) => u.civId === p && u.typeId === 'settler');
      g.foundCity(s);
      // Second city 6 tiles away (a hut-joined York, say).
      const c0 = g.cities.find((c: any) => c.civId === p);
      const w = g.units.find((u: any) => u.civId === p && u.typeId === 'warrior');
      w.x = c0.x + 6;
      w.y = c0.y;
      const t = g.map.tiles[w.y][w.x];
      t.terrain = 'grassland';
      g.spawnCity(p, w.x, w.y);
      g.refreshVision(p);
      // Old format: the 21-tile disc only (no 5×5 corners), as saved before PR #112.
      for (const c of g.cities.filter((c: any) => c.civId === p))
        for (const [dx, dy] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) {
          const tt = g.map.tiles[c.y + dy!]?.[(c.x + dx! + g.map.width) % g.map.width];
          if (tt) { tt.explored[p] = false; tt.visible[p] = false; }
        }
      g.saveToSlot('fog-followup-old');
    });
    expect((await cityBoxes(page)).every((n) => n < 25)).toBe(true); // the old state
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      const G = (window as unknown as W).__epochGame.constructor;
      a.attachGame(G.tryLoad('fog-followup-old'));
    });
    await page.waitForTimeout(400);
    const boxes = await cityBoxes(page);
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (const n of boxes) expect(n).toBe(25);
    await page.evaluate(() => (window as unknown as W).__epochGame.endTurn());
    for (const n of await cityBoxes(page)) expect(n).toBe(25);
  });

  for (const vw of [1280, 390] as const)
  test(`render @${vw}: a new city's whole 5×5 is drawn (outer ring and corners), unknown beyond stays dark`, async ({ page }) => {
    if (vw === 390) await page.setViewportSize({ width: 390, height: 844 });
    await start(page, 4242);
    const c = await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      const g = a.game;
      const p = g.config.playerCivId;
      const s = g.units.find((u: any) => u.civId === p && u.typeId === 'settler');
      g.foundCity(s);
      g.units = g.units.filter((u: any) => u.civId !== p); // only the city's own sight
      g.refreshVision(p);
      const city = g.cities.find((x: any) => x.civId === p);
      g.selectedUnitId = null;
      g.cameraX = city.x;
      g.cameraY = city.y;
      a.requestRender();
      return { x: city.x, y: city.y };
    });
    await page.waitForTimeout(900);
    const ring: { x: number; y: number }[] = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) ring.push({ x: c.x + dx, y: c.y + dy });
    const all = (await Promise.all(ring.map((t) => tilePoint(page, t.x, t.y)))).map((p) => ({ x: p.x, y: p.y + 4 }));
    const seen = await mapVisible(page, all);
    const pts = all.filter((_, i) => seen[i]);
    expect(pts.length).toBeGreaterThanOrEqual(8); // most of the ring is on screen
    const farAll = await Promise.all([[4, 0], [0, 4], [-4, 0], [0, -4], [3, 0], [0, -3], [-3, 0], [0, 3], [3, -3], [-3, 3]].map(([dx, dy]) => tilePoint(page, c.x + dx!, c.y + dy!)));
    const farSeen = await mapVisible(page, farAll);
    const far = farAll.filter((_, i) => farSeen[i]);
    expect(far.length).toBeGreaterThanOrEqual(2);
    const lit = await lumAt(page, pts);
    const dark = await lumAt(page, far);
    const abyss = Math.max(...dark);
    // Every tile of the outer ring (corners included) reads clearly brighter than the abyss.
    for (const v of lit) expect(v - abyss, `ring ${lit.map((v) => v.toFixed(0)).join(',')} abyss ${dark.map((v) => v.toFixed(0)).join(',')}`).toBeGreaterThan(20);
  });

  test('land Explore: known tiles rise every turn while unknown land is reachable', async ({ page }) => {
    await start(page, 4242);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      // Open grassland and forest continent, nobody else nearby, nothing known.
      for (const row of g.map.tiles)
        for (const t of row) {
          t.terrain = (t.x * 7 + t.y * 3) % 5 === 0 ? 'forest' : (t.x + t.y * 5) % 9 === 0 ? 'hills' : 'grassland';
          t.special = null; t.hut = false; t.river = false; t.riverMask = 0;
          t.explored[p] = false; t.visible[p] = false;
        }
      // Keep the player alive (a capital); the scout starts on its own, 8 tiles east.
      const s = g.units.find((u: any) => u.civId === p && u.typeId === 'settler');
      const w = g.units.find((u: any) => u.civId === p && u.typeId === 'warrior');
      g.foundCity(s);
      w.x = (w.x + 8) % g.map.width;
      g.units = g.units.filter((u: any) => u.civId === p || Math.max(Math.abs(u.x - w.x), Math.abs(u.y - w.y)) > 20);
      g.cities = g.cities.filter((c: any) => c.civId === p || Math.max(Math.abs(c.x - w.x), Math.abs(c.y - w.y)) > 20);
      for (const row of g.map.tiles) for (const t of row) { t.explored[p] = false; t.visible[p] = false; }
      g.refreshVision();
      const count = () => g.map.tiles.flat().filter((t: any) => t.explored[p]).length;
      g.setExplore(w);
      const seq = [count()];
      const targetsKnownNoFrontier: string[] = [];
      for (let i = 0; i < 15; i++) {
        const tg = g.exploreTarget(w);
        if (tg) {
          let unk = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!g.map.tiles[tg.y + dy]?.[tg.x + dx]?.explored[p]) unk++;
          if (!unk) targetsKnownNoFrontier.push(`${tg.x},${tg.y}`);
        }
        g.endTurn();
        seq.push(count());
      }
      return { seq, orders: w.orders, bad: targetsKnownNoFrontier };
    });
    expect(r.orders).toBe('explore');
    expect(r.bad).toEqual([]);
    for (let i = 1; i < r.seq.length; i++) expect(r.seq[i]!, `known per turn ${r.seq.join(',')}`).toBeGreaterThan(r.seq[i - 1]!);
  });

  test('land Explore on a real Medium map (seed 12345): 20 turns, no turn without new tiles', async ({ page }) => {
    await start(page, 12345);
    const seq = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const s = g.units.find((u: any) => u.civId === p && u.typeId === 'settler');
      const w = g.units.find((u: any) => u.civId === p && u.typeId === 'warrior');
      g.foundCity(s);
      g.setExplore(w);
      const count = () => g.map.tiles.flat().filter((t: any) => t.explored[p]).length;
      const out = [count()];
      for (let i = 0; i < 20; i++) {
        g.endTurn();
        out.push(count());
      }
      return out;
    });
    // PR #112 doubled back over explored forest here (two turns, +0 each).
    for (let i = 1; i < seq.length; i++) expect(seq[i]!, `known per turn ${seq.join(',')}`).toBeGreaterThan(seq[i - 1]!);
  });

  /** Warrior with everything 2+ away dark and a hidden water channels 2 tiles east and west (every row: no real land route out). */
  async function hiddenChannel(page: Page): Promise<{ id: number; x: number; y: number }> {
    return page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      const g = a.game;
      const p = g.config.playerCivId;
      const w = g.units.find((u: any) => u.civId === p && u.typeId === 'warrior');
      g.units = g.units.filter((u: any) => u.civId === p || Math.max(Math.abs(u.x - w.x), Math.abs(u.y - w.y)) > 10);
      for (const row of g.map.tiles)
        for (const t of row) {
          const dx = t.x - w.x;
          if (dx >= -2 && dx <= 7) { t.terrain = Math.abs(dx) === 2 ? 'ocean' : 'grassland'; t.special = null; t.hut = false; } // a strip walled by water, top to bottom
          if (Math.max(Math.abs(dx), Math.abs(t.y - w.y)) >= 2) { t.explored[p] = false; t.visible[p] = false; }
        }
      g.selectedUnitId = w.id;
      g.cameraX = w.x + 2;
      g.cameraY = w.y;
      a.updateHUD();
      a.requestRender();
      return { id: w.id, x: w.x, y: w.y };
    });
  }

  test('GOTO-PREVIEW-LEAKS-HIDDEN-WATER: a far click on a dark tile previews through the unknown', async ({ page }) => {
    // (G + click now sends at once with a mouse, GOTO-ONE-CLICK; a far click still previews.)
    await start(page, 4242);
    const w = await hiddenChannel(page);
    await page.waitForTimeout(400);
    const pt = await tilePoint(page, w.x + 4, w.y);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(300);
    const pv = await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview);
    // The real map has no land route (the channel); the preview must not reveal that.
    expect(pv).not.toBeNull();
    await expect(page.getByTestId('goto-hint')).toContainText('into the unknown');
  });

  test('TAP-FAR-DARK-NO-FEEDBACK: a click on a dark tile 3+ away starts an optimistic Goto preview', async ({ page }) => {
    await start(page, 4242);
    const w = await hiddenChannel(page);
    await page.waitForTimeout(400);
    const pt = await tilePoint(page, w.x + 4, w.y);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(300);
    const pv = await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview);
    expect(pv).toMatchObject({ unitId: w.id, x: w.x + 4, y: w.y });
    await page.mouse.click(pt.x, pt.y); // tap again to go
    await page.waitForTimeout(300);
    const u = await page.evaluate((id) => (window as unknown as W).__epochGame.units.find((x: any) => x.id === id), w.id);
    expect(u.x !== w.x || u.y !== w.y || u.orders === 'goto').toBe(true);
  });

  for (const which of ['own', 'label'] as const) {
    test(`TRADE-ROUTE-NO-DEST: after Trade Route, a click on a city (${which === 'own' ? 'its tile' : 'its name plate'}) sets the route and Goto`, async ({ page }) => {
      await start(page, 4242);
      const r = await page.evaluate(() => {
        const a = (window as unknown as W).__epochApp;
        const g = a.game;
        const p = g.config.playerCivId;
        const s = g.units.find((u: any) => u.civId === p && u.typeId === 'settler');
        g.foundCity(s);
        const home = g.cities.find((c: any) => c.civId === p);
        // Second city 11 tiles east (domestic routes need distance) on open land, all known.
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 14; dx++) {
          const t = g.map.tiles[home.y + dy][home.x + dx];
          if (dx !== 0 || dy !== 0) { t.terrain = 'grassland'; t.special = null; t.hut = false; }
          t.explored[p] = true;
        }
        g.units = g.units.filter((u: any) => u.civId === p || Math.max(Math.abs(u.x - home.x), Math.abs(u.y - home.y)) > 14);
        const dest = g.spawnCity(p, home.x + 11, home.y);
        g.refreshVision(p);
        const c = g.spawnUnit(p, 'caravan', home.x + 1, home.y);
        c.homeCityId = home.id;
        g.selectedUnitId = c.id;
        g.beginTradeRoute(c);
        g.cameraX = home.x + 8;
        g.cameraY = home.y;
        a.updateHUD();
        a.requestRender();
        return { id: c.id, pending: g.pendingTradeUnitId, dest: { x: dest.x, y: dest.y } };
      });
      expect(r.pending).toBe(r.id);
      await page.waitForTimeout(500);
      const pt = await tilePoint(page, r.dest.x, r.dest.y);
      if (which === 'label') {
        const box = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.cityLabelRects?.length ?? 0);
        void box;
      }
      await page.mouse.click(pt.x, pt.y + (which === 'label' ? 10 : 0));
      await page.waitForTimeout(400);
      const u = await page.evaluate((id) => {
        const g = (window as unknown as W).__epochGame;
        const c = g.units.find((x: any) => x.id === id);
        return { orders: c.orders, action: c.arrivalAction, pending: g.pendingTradeUnitId, screen: (window as unknown as W).__epochApp.screen };
      }, r.id);
      expect(u.pending).toBeNull();
      expect(u.orders).toBe('goto');
      expect(u.action).toBe('trade');
      expect(u.screen).toBe('playing');
    });
  }

  test('FOG-390-CAMERA: at 390 a newly founded city sits above the unit panel with its 5×5 on screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await start(page, 4242);
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      const g = a.game;
      const s = g.units.find((u: any) => u.civId === g.config.playerCivId && u.typeId === 'settler');
      g.selectedUnitId = s.id;
      a.updateHUD();
      a.runUnitAction('found');
      a.hideOverlay?.();
      a.screen = 'playing';
      g.screen = 'playing';
      a.updateHUD();
      a.requestRender();
    });
    await page.waitForTimeout(600);
    const city = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      return { x: c.x, y: c.y };
    });
    const panelTop = await page.getByTestId('unit-panel').evaluate((el) => el.getBoundingClientRect().top);
    const pts: { x: number; y: number }[] = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) pts.push(await tilePoint(page, city.x + dx, city.y + dy));
    const centre = await tilePoint(page, city.x, city.y);
    expect(centre.y).toBeLessThan(panelTop - 40);
    // The south ring (iso bottom: dx + dy ≥ 2) is on the map, not under the panel. The far
    // east/west corners may sit past a 390 screen's sides; at least 23 of 25 are visible.
    const seen = await mapVisible(page, pts);
    const south = pts.map((_, i) => ({ dx: (i % 5) - 2, dy: Math.floor(i / 5) - 2 })).map((d, i) => (d.dx + d.dy >= 2 ? seen[i] : true));
    expect(south.every(Boolean), `visible ${seen.map((v) => (v ? 1 : 0)).join('')}`).toBe(true);
    expect(seen.filter(Boolean).length).toBeGreaterThanOrEqual(23);
  });
});
