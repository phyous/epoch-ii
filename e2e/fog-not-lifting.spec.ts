import { test, expect, type Page } from '@playwright/test';

/**
 * FOG-NOT-LIFTING (b172-1): units see 1 tile, cities see their whole radius-2 5×5 (it was
 * the rounded 21-tile disc); Explore ranks frontier tiles by how much they reveal so the
 * scout pushes outward instead of filling the capital's corners. MOVE-INTO-UNEXPLORED:
 * a click next to the unit moves it or says why; a Goto whose route turns out to be water
 * re-plans at 0 moves left instead of dropping the order; a refused numpad step says why.
 * The render check guards the outer ring of a 3×3 view staying visible.
 */
type W = Window & { __epochGame: any; __epochApp: any };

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
/** FOG-390-CAMERA: only points where the map canvas itself is on top (not the unit panel / HUD). */
async function mapVisible(page: Page, pts: { x: number; y: number }[]): Promise<boolean[]> {
  return page.evaluate((pts) => {
    const c = (window as unknown as W).__epochApp.renderer.canvas;
    return pts.map((p) => p.x >= 4 && p.y >= 4 && p.x < innerWidth - 4 && p.y < innerHeight - 4 && document.elementFromPoint(p.x, p.y) === c);
  }, pts);
}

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

test.describe('FOG-NOT-LIFTING', () => {
  test('state: founding reveals the city view; Explore pushes outward (Medium, 12 turns)', async ({ page }) => {
    await start(page, 2024);
    expect(await known(page)).toBe(9); // Settler + Warrior: 3×3
    const res = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const s = g.units.find((u: any) => u.civId === p && u.typeId === 'settler');
      const w = g.units.find((u: any) => u.civId === p && u.typeId === 'warrior');
      g.foundCity(s);
      const city = g.cities.find((c: any) => c.civId === p);
      // Radius-2 city view (21 tiles) is all known.
      let cityView = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[(city.x + dx + g.map.width) % g.map.width];
        if (t?.explored[p]) cityView++;
      }
      g.setExplore(w);
      const far: number[] = [];
      for (let i = 0; i < 12; i++) {
        g.endTurn();
        if (g.units.includes(w)) far.push(Math.max(Math.abs(w.x - city.x), Math.abs(w.y - city.y)));
      }
      return { cityView, far, orders: w.orders, status: g.statusMessage };
    });
    // Cities see radius 2: the whole 5×5 (corners too), not the rounded 21-tile disc.
    expect(res.cityView).toBe(25);
    // 25-tile city view + a 1-sight scout for 12 turns: well past radius-1 coverage.
    expect(await known(page)).toBeGreaterThanOrEqual(75);
    // The scout keeps moving away from the capital instead of circling its corners.
    expect(Math.max(...res.far)).toBeGreaterThanOrEqual(6);
    expect(res.status).not.toContain('Not enough movement points');
  });

  for (const vw of [1280, 390] as const)
  test(`render @${vw}: the outer ring of a 3×3 view is drawn solid, not faded to the abyss`, async ({ page }) => {
    if (vw === 390) await page.setViewportSize({ width: 390, height: 844 });
    await start(page, 4242);
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      const g = a.game;
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId);
      g.cameraX = u.x;
      g.cameraY = u.y;
      a.requestRender();
    });
    await page.waitForTimeout(800);
    const u = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const s = g.units.find((x: any) => x.civId === g.config.playerCivId);
      return { x: s.x, y: s.y };
    });
    // Mean luminance of a small patch at a tile centre, read from the composited screen.
    const shot = await page.screenshot();
    const { PNG } = await import('pngjs');
    const png = PNG.sync.read(shot);
    const lum = (px: number, py: number) => {
      let sum = 0;
      let n = 0;
      for (let y = Math.round(py) - 3; y <= Math.round(py) + 3; y++)
        for (let x = Math.round(px) - 3; x <= Math.round(px) + 3; x++) {
          const k = (y * png.width + x) * 4;
          sum += 0.2126 * png.data[k]! + 0.7152 * png.data[k + 1]! + 0.0722 * png.data[k + 2]!;
          n++;
        }
      return sum / n;
    };
    const abyssAll = await Promise.all([[4, 4], [-4, -4], [4, -4], [-4, 4]].map(([dx, dy]) => tilePoint(page, u.x + dx!, u.y + dy!)));
    const abyssSeen = await mapVisible(page, abyssAll);
    const abyss = abyssAll.find((_, i) => abyssSeen[i])!;
    expect(abyss).toBeTruthy();
    const ringPts: { x: number; y: number }[] = [];
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const p = await tilePoint(page, u.x + dx!, u.y + dy!);
      ringPts.push({ x: p.x, y: p.y + 6 });
    }
    const ringSeen = await mapVisible(page, ringPts);
    expect(ringSeen.filter(Boolean).length).toBeGreaterThanOrEqual(5);
    const edges = ringPts.filter((_, i) => ringSeen[i]).map((p) => lum(p.x, p.y));
    const dark = lum(abyss.x, abyss.y);
    // Every explored neighbour reads clearly brighter than the unexplored abyss.
    for (const e of edges) expect(e - dark, `edges ${edges.map((v) => v.toFixed(0)).join(',')} abyss ${dark.toFixed(0)}`).toBeGreaterThan(25);
  });

  test('click: a selected Settler steps into an adjacent unexplored land tile', async ({ page }) => {
    await start(page, 4242);
    const t = await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      const g = a.game;
      const p = g.config.playerCivId;
      const s = g.units.find((u: any) => u.civId === p && u.typeId === 'settler');
      g.selectedUnitId = s.id;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const x = (s.x + dx + g.map.width) % g.map.width;
        const y = s.y + dy;
        const tile = g.map.tiles[y]?.[x];
        if (!tile || tile.terrain === 'ocean' || g.unitsAt(x, y).length) continue;
        // Forget this tile and its outer ring (as if the view had never reached it).
        tile.explored[p] = false;
        tile.visible[p] = false;
        g.cameraX = s.x;
        g.cameraY = s.y;
        a.requestRender();
        return { x, y, id: s.id };
      }
      return null;
    });
    expect(t).not.toBeNull();
    await page.waitForTimeout(500);
    const pt = await tilePoint(page, t!.x, t!.y);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(400);
    let pos = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.id === id);
      return { x: u.x, y: u.y };
    }, t!.id);
    if (pos.x !== t!.x || pos.y !== t!.y) {
      // Some flows confirm with a second click on the same tile.
      await page.mouse.click(pt.x, pt.y);
      await page.waitForTimeout(400);
      pos = await page.evaluate((id) => {
        const g = (window as unknown as W).__epochGame;
        const u = g.units.find((x: any) => x.id === id);
        return { x: u.x, y: u.y };
      }, t!.id);
    }
    expect(pos).toEqual({ x: t!.x, y: t!.y });
    expect(await page.evaluate(([x, y]) => (window as unknown as W).__epochGame.map.tiles[y][x].explored[7], [t!.x, t!.y])).toBe(true);
  });
});

/** Selected Warrior with every tile 2+ away forgotten; returns its id and position. */
async function darkRing(page: Page): Promise<{ id: number; x: number; y: number }> {
  return page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    const g = a.game;
    const p = g.config.playerCivId;
    const w = g.units.find((u: any) => u.civId === p && u.typeId === 'warrior');
    for (const row of g.map.tiles) for (const t of row) if (Math.max(Math.abs(t.x - w.x), Math.abs(t.y - w.y)) >= 2) { t.explored[p] = false; t.visible[p] = false; }
    g.selectedUnitId = w.id;
    g.cameraX = w.x;
    g.cameraY = w.y;
    a.updateHUD();
    a.requestRender();
    return { id: w.id, x: w.x, y: w.y };
  });
}
const unitPos = (page: Page, id: number) =>
  page.evaluate((id) => {
    const u = (window as unknown as W).__epochGame.units.find((x: any) => x.id === id);
    return { x: u.x, y: u.y, orders: u.orders, path: u.gotoPath?.length ?? 0 };
  }, id);

test.describe('MOVE-INTO-UNEXPLORED (QA refined)', () => {
  test('(a) one click on an adjacent known tile moves the selected unit', async ({ page }) => {
    await start(page, 4242);
    const w = await darkRing(page);
    const tgt = await page.evaluate(({ x, y }) => {
      const g = (window as unknown as W).__epochGame;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const t = g.map.tiles[y + dy!]?.[x + dx!];
        if (t && t.terrain === 'grassland' || t?.terrain === 'plains') if (!g.unitsAt(x + dx!, y + dy!).length && !g.cityAt(x + dx!, y + dy!)) return { x: x + dx!, y: y + dy! };
      }
      return null;
    }, w);
    expect(tgt).not.toBeNull();
    await page.waitForTimeout(400);
    const pt = await tilePoint(page, tgt!.x, tgt!.y);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(400);
    const pos = await unitPos(page, w.id);
    expect({ x: pos.x, y: pos.y }).toEqual(tgt);
  });

  test('(b) Goto into the dark keeps its order across turns and arrives', async ({ page }) => {
    await start(page, 4242);
    const w = await darkRing(page);
    const goal = await page.evaluate(({ x, y }) => {
      const g = (window as unknown as W).__epochGame;
      for (const [dx, dy] of [[2, 0], [0, 2], [-2, 0], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]]) {
        const t = g.map.tiles[y + dy!]?.[x + dx!];
        if (t && (t.terrain === 'grassland' || t.terrain === 'plains')) return { x: x + dx!, y: y + dy! };
      }
      return null;
    }, w);
    expect(goal).not.toBeNull();
    await page.waitForTimeout(400);
    await page.keyboard.press('g');
    await page.waitForTimeout(200);
    const pt = await tilePoint(page, goal!.x, goal!.y);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(300);
    let pos = await unitPos(page, w.id);
    if (pos.orders !== 'goto' && pos.x === w.x && pos.y === w.y) {
      await page.mouse.click(pt.x, pt.y); // preview → confirm
      await page.waitForTimeout(300);
      pos = await unitPos(page, w.id);
    }
    expect(pos.x !== w.x || pos.y !== w.y).toBe(true); // took its first step
    expect(pos.orders).toBe('goto');
    await page.evaluate(() => (window as unknown as W).__epochGame.endTurn());
    pos = await unitPos(page, w.id);
    expect({ x: pos.x, y: pos.y }).toEqual(goal);
  });

  test('(b) a Goto whose next step turns out to be water re-paths at 0 moves instead of dropping', async ({ page }) => {
    await start(page, 4242);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const w = g.units.find((u: any) => u.civId === p && u.typeId === 'warrior');
      g.units = g.units.filter((u: any) => u.civId === p || Math.max(Math.abs(u.x - w.x), Math.abs(u.y - w.y)) > 6);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 4; dx++) {
        const t = g.map.tiles[w.y + dy][w.x + dx];
        t.terrain = dx === 2 && dy === 0 ? 'ocean' : 'grassland';
        t.special = null; t.river = false; t.riverMask = 0; t.hut = false;
      }
      for (const row of g.map.tiles) for (const t of row) if (Math.max(Math.abs(t.x - w.x), Math.abs(t.y - w.y)) >= 2) { t.explored[p] = false; t.visible[p] = false; }
      const goal = { x: w.x + 3, y: w.y };
      g.setGoto(w, goal.x, goal.y);
      const after1 = { x: w.x, y: w.y, orders: w.orders };
      g.endTurn();
      const after2 = { x: w.x, y: w.y, orders: w.orders };
      g.endTurn();
      return { start: after1, mid: after2, end: { x: w.x, y: w.y, orders: w.orders }, goal };
    });
    expect(r.start.orders).toBe('goto');
    expect(r.mid.orders === 'goto' || (r.mid.x === r.goal.x && r.mid.y === r.goal.y)).toBe(true);
    expect({ x: r.end.x, y: r.end.y }).toEqual(r.goal);
  });

  test('(a) a click on an adjacent dark tile that is really water says why', async ({ page }) => {
    await start(page, 4242);
    const w = await darkRing(page);
    await page.evaluate(({ x, y }) => {
      const g = (window as unknown as W).__epochGame;
      const t = g.map.tiles[y][x + 1];
      t.terrain = 'ocean';
      t.special = null;
      t.explored[g.config.playerCivId] = false;
      t.visible[g.config.playerCivId] = false;
      (window as unknown as W).__epochApp.requestRender();
    }, w);
    await page.waitForTimeout(400);
    const pt = await tilePoint(page, w.x + 1, w.y);
    await page.mouse.click(pt.x, pt.y);
    await expect(page.getByTestId('ui-toast')).toContainText(/water|cannot/i, { timeout: 3000 });
    const pos = await unitPos(page, w.id);
    expect({ x: pos.x, y: pos.y }).toEqual({ x: w.x, y: w.y });
  });

  test('(c) a numpad step into water says why', async ({ page }) => {
    await start(page, 4242);
    const w = await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      const g = a.game;
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'warrior');
      // Make the tile east of the Warrior sea.
      const t = g.map.tiles[u.y][(u.x + 1) % g.map.width];
      t.terrain = 'ocean';
      t.special = null;
      g.selectedUnitId = u.id;
      a.keyMoveSelected(1, 0);
      return { x: u.x, y: u.y };
    });
    await expect(page.getByTestId('ui-toast')).toContainText(/water|cannot/i, { timeout: 3000 }); await expect(page.getByTestId('ui-toast')).toBeVisible({ timeout: 3000 });
    void w;
  });
});
