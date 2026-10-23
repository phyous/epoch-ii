import { test, expect, type Page } from '@playwright/test';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { Game } from '../src/game/game';
import { resolveDiploEvent } from '../src/game/diplomacy';
import { writeSlot } from '../src/game/save';

/**
 * fix/goto-zero-move-followups
 *  GOTO-ZERO-MOVE-DESELECT (QA b176-4 ~T78, prod #125/#126 notes): a settler on Goto with 0
 *    moves left, Goto pressed — the selection jumped to the next unit (a Warrior) and that unit
 *    went into Goto mode. The 450 ms hop to the next unit armed by the last order fired after
 *    the player had pressed Goto. The unit stays selected, can be re-targeted, and the hint says
 *    the new goal applies next turn.
 *  BLOCKER-LEFT-SPURIOUS (#127 follow-up, QA b175-34-end T408→420): "…works its X tile to the D
 *    again: the unit that blocked it has left." for tiles no unit had blocked when End Turn was
 *    pressed (AI units crossing worked tiles mid-turn), and repeated. Said only for a tile that
 *    was blocked at End Turn and is worked again after it.
 *  GOTO-SEA-WANDER (b176-8 ~T122–127, Eridu Trireme to a tile 2 east, pre-existing — same on
 *    eafc33e): a known open-sea goal was accepted for a coast-only ship (findPath always lets a
 *    unit onto its goal) and failed only on the last step; unexplored tiles were planned as cheap
 *    open water, so each reveal sent the Trireme further along the coast and back.
 * (The one starvation phrasing, ", which would starve without it", is checked in
 *  lender-city-starves.spec.ts.)
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

async function tileClient(page: Page, x: number, y: number) {
  return page.evaluate(([tx, ty]) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const r = w.__epochApp.renderer;
    const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const rect = r.canvas.getBoundingClientRect();
    return { x: rect.left + s.x, y: rect.top + s.y };
  }, [x, y]);
}

test.describe('GOTO-ZERO-MOVE-DESELECT', () => {
  test('Goto on a 0-move unit already on Goto keeps it selected and re-targets it (no hop to the next unit)', async ({ page }) => {
    await boot(page);
    const ids = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const a = w.__epochApp;
      const p = g.config.playerCivId;
      a.hideOverlay();
      const c = g.cities.find((x: any) => x.civId === p);
      for (const u of g.units) if (u.civId === p) Object.assign(u, { movesLeft: 0, orders: 'fortify' });
      const s = g.spawnUnit(p, 'settler', c.x + 1, c.y);
      const wr = g.spawnUnit(p, 'warrior', c.x, c.y);
      s.movesLeft = 0;
      for (const [dx, dy] of [[4, 1], [4, -1], [-4, 1], [-4, -1], [3, 3], [-3, -3], [0, 4], [0, -4]]) if (g.setGoto(s, c.x + dx, c.y + dy)) break;
      g.selectedUnitId = s.id;
      g.cameraX = s.x;
      g.cameraY = s.y;
      a.updateHUD();
      a.renderActionBar();
      // The last order armed the hop to the next unit (as Go / a confirmed Goto does).
      a.maybeAutoAdvance();
      return { s: s.id, w: wr.id, sx: s.x, sy: s.y, goal: s.gotoPath?.[s.gotoPath.length - 1] ?? null, orders: s.orders };
    });
    expect(ids.orders).toBe('goto');
    await page.locator('[data-action="goto"]:visible').first().click();
    await page.waitForTimeout(1000);
    const st = await page.evaluate(() => {
      const w = window as unknown as W;
      return { sel: w.__epochGame.selectedUnitId, gotoMode: w.__epochApp.gotoMode, hint: document.querySelector('[data-testid="goto-hint"]')?.textContent ?? '' };
    });
    expect(st.sel).toBe(ids.s);
    expect(st.gotoMode).toBe(true);
    expect(st.hint).toContain('no moves left: it sets off next turn');
    // Re-target: preview, then confirm with a second tap on the same tile.
    const tgt = await page.evaluate(({ id, goal }) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((v: any) => v.id === id);
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, 2], [0, -2], [-2, 1], [2, -1], [-1, 2], [1, -2]]) {
        const x = u.x + dx;
        const y = u.y + dy;
        if (goal && x === goal.x && y === goal.y) continue;
        if (g.findUnitPath(u, x, y, { optimistic: true }).length) return { x, y };
      }
      return null;
    }, { id: ids.s, goal: ids.goal });
    expect(tgt).not.toBeNull();
    const pt = await tileClient(page, tgt!.x, tgt!.y);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(500);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(1000);
    const after = await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const u = g.units.find((v: any) => v.id === id);
      return { sel: g.selectedUnitId, x: u.x, y: u.y, orders: u.orders, goal: u.gotoPath?.[u.gotoPath.length - 1] ?? null };
    }, ids.s);
    expect([after.x, after.y]).toEqual([ids.sx, ids.sy]);
    expect(after.orders).toBe('goto');
    expect(after.goal).toEqual(tgt);
  });
});

function loadReal(): any {
  const exp = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./fixtures/b175-34-end.save.json', import.meta.url)), 'utf8'));
  const store = new Map<string, string>(Object.entries(exp.items as Record<string, string>));
  store.set('epoch-ii-save-index', JSON.stringify({ [exp.entry.key]: { ...exp.entry } }));
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
  };
  const g = (Game as any).tryLoad(exp.entry.key);
  if (!g) throw new Error('b175-34-end did not load');
  return g;
}

const dirOf = (o: { dx: number; dy: number }) => `${o.dy < 0 ? 'north' : o.dy > 0 ? 'south' : ''}${o.dy && o.dx ? '-' : ''}${o.dx < 0 ? 'west' : o.dx > 0 ? 'east' : ''}`;

test.describe('BLOCKER-LEFT-SPURIOUS: the real b175-34-end save, T408 → T420', () => {
  test('"…again: the unit that blocked it has left." only for a tile blocked at End Turn and worked after it, never twice', () => {
    test.setTimeout(240_000);
    const g = loadReal();
    expect(g.turn).toBe(408);
    const pid = g.config.playerCivId;
    const snap = () =>
      new Map<string, { blocked: { dx: number; dy: number }[]; worked: { dx: number; dy: number }[] }>(
        g.cities.filter((c: any) => c.civId === pid).map((c: any) => [c.name, { blocked: [...(c.displaced ?? [])], worked: [...(c.worked ?? [])] }])
      );
    const seen = new Set(g.logEntries ?? []);
    const bad: string[] = [];
    let said = 0;
    let before = snap();
    while (g.turn < 420) {
      g.endTurn();
      for (const d of [...(g.pendingDiplomacy ?? [])]) resolveDiploEvent(g, d, true);
      const fresh = (g.logEntries ?? []).filter((e: any) => !seen.has(e));
      for (const e of fresh) seen.add(e);
      const civP = g.civs[pid];
      if (!civP.researching && civP.techs.includes('the_corporation') && !civP.techs.includes('genetic_engineering')) civP.researching = 'genetic_engineering';
      const bristol = g.cities.find((c: any) => c.civId === pid && c.name === 'Bristol');
      if (bristol && !bristol.production) g.setProduction(bristol.id, 'university');
      const after = snap();
      const lines = fresh.map((e: any) => String(e.text)).filter((t: string) => / again: the unit that blocked it has left\.$/.test(t));
      if (new Set(lines).size !== lines.length) bad.push(`T${g.turn}: repeated: ${lines.join(' | ')}`);
      for (const l of lines) {
        said++;
        const m = /^(.+?) works its .+ tile to the ([a-z-]+) again/.exec(l);
        const city = m?.[1] ?? '';
        const dir = m?.[2] ?? '';
        const b = before.get(city);
        const a = after.get(city);
        const has = (list: { dx: number; dy: number }[] | undefined, o: { dx: number; dy: number }) => !!list?.some((w) => w.dx === o.dx && w.dy === o.dy);
        const real = b?.blocked.some((o) => dirOf(o) === dir && !has(b.worked, o) && has(a?.worked, o));
        if (!real) bad.push(`T${g.turn}: ${l} (no tile ${dir} of ${city} was blocked at End Turn and worked after it)`);
      }
      before = after;
    }
    expect(bad).toEqual([]);
    // The real ones are still said (London / Oxford / Hastings got their tiles back).
    expect(said).toBeGreaterThan(0);
  });
});

/** A small all-ocean, unexplored world with a landmass x 4..20, y 4..20 and a city at (20,12). */
function seaWorld(extraLand: [number, number][] = [], water: [number, number][] = []) {
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7, barbarians: 'off' } as any) as any;
  const m = g.map;
  for (const row of m.tiles) for (const t of row) Object.assign(t, { terrain: 'ocean', improvement: null, special: null, river: false, road: false, rail: false, hut: false, explored: t.explored.map(() => false) });
  g.units = [];
  g.cities = [];
  for (let y = 4; y <= 20; y++) for (let x = 4; x <= 20; x++) m.tiles[y][x].terrain = 'grassland';
  for (const [x, y] of extraLand) m.tiles[y][x].terrain = 'grassland';
  for (const [x, y] of water) m.tiles[y][x].terrain = 'ocean';
  const cx = 20;
  const cy = 12;
  g.foundCity(g.spawnUnit(0, 'settler', cx, cy));
  for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) m.tiles[y][x].explored[0] = true;
  const tri = g.spawnUnit(0, 'trireme', cx, cy);
  tri.movesLeft = g.unitMoveAllowance(tri);
  return { g, tri, cx, cy };
}

test.describe('GOTO-SEA-WANDER', () => {
  test('a known open-sea goal is no route for the player\'s Trireme: no preview path, the order is refused', () => {
    const { g, tri, cx, cy } = seaWorld();
    // (23,12): three tiles off the coast, explored, no land beside it.
    g.map.tiles[cy][cx + 3].explored[0] = true;
    expect(g.nearLand(cx + 3, cy)).toBe(false);
    expect(g.findUnitPath(tri, cx + 3, cy, { optimistic: true })).toEqual([]);
    expect(g.setGoto(tri, cx + 3, cy)).toBe(false);
    expect([tri.x, tri.y, tri.orders]).toEqual([cx, cy, 'none']);
    // A coastal goal is still fine.
    expect(g.findUnitPath(tri, cx + 1, cy + 2, { optimistic: true }).length).toBeGreaterThan(0);
  });

  test('Goto 3 tiles east across a strip of open sea: the Trireme keeps near the city and arrives (main: 9 tiles south and back, 8 turns)', () => {
    // A synthetic coast like Eridu's: open sea one tile off the coast between the city and the
    // goal, the goal itself unexplored beside unseen land (seed case k48 of 362).
    const { g, tri, cx, cy } = seaWorld(
      [[23, 7], [24, 10], [24, 11], [25, 14], [26, 15], [25, 16]],
      [[19, 10], [19, 11], [19, 14], [18, 15], [20, 15], [18, 16]]
    );
    const gx = cx + 3;
    const gy = cy;
    expect(g.setGoto(tri, gx, gy)).toBe(true);
    let far = Math.abs(tri.y - cy);
    let t = 0;
    for (; t < 30 && tri.orders === 'goto'; t++) {
      g.turn++;
      tri.movesLeft = g.unitMoveAllowance(tri);
      g.advanceGoto(tri);
      far = Math.max(far, Math.abs(tri.y - cy));
    }
    expect([tri.x, tri.y]).toEqual([gx, gy]);
    expect(t).toBeLessThanOrEqual(6);
    expect(far).toBeLessThanOrEqual(6);
  });

  /** QA's b176-7-end (T120): Eridu at (53,39), open sea one tile off its east coast. */
  function b1767(): any {
    const wrap = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./fixtures/b176-7-end.export.json', import.meta.url)), 'utf8'));
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
    };
    expect(writeSlot('epoch-ii-save-b1767', wrap.data, { ...wrap.meta, thumb: '' }).ok).toBe(true);
    const g = (Game as any).tryLoad('epoch-ii-save-b1767');
    expect(g.turn).toBe(120);
    return g;
  }

  test('b176-7-end: the Eridu Trireme\'s Goto 2 east is "No route" when that tile is known open sea', () => {
    const g = b1767();
    const e = g.cities.find((c: any) => c.name === 'Eridu');
    const tri = g.spawnUnit(g.config.playerCivId, 'trireme', e.x, e.y);
    tri.movesLeft = g.unitMoveAllowance(tri);
    expect(g.nearLand(e.x + 2, e.y)).toBe(false);
    expect(g.findUnitPath(tri, e.x + 2, e.y, { optimistic: true })).toEqual([]);
    expect(g.setGoto(tri, e.x + 2, e.y)).toBe(false);
  });

  test('b176-7-end: Goto to the unexplored tile 3 east, 1 north of Eridu ("2 turns") gives up within 3 turns instead of touring the coast (main: 10 turns, routes to 26 steps)', () => {
    const g = b1767();
    const pid = g.config.playerCivId;
    const e = g.cities.find((c: any) => c.name === 'Eridu');
    const tri = g.spawnUnit(pid, 'trireme', e.x, e.y);
    tri.movesLeft = g.unitMoveAllowance(tri);
    const gx = e.x + 3;
    const gy = e.y - 1;
    expect(g.map.tiles[gy][gx].explored[pid]).toBe(false);
    // The "2 turns" QA saw: 4 steps through the unseen tile 3 east, which is open sea.
    expect(g.findUnitPath(tri, gx, gy, { optimistic: true }).length).toBe(4);
    expect(g.setGoto(tri, gx, gy)).toBe(true);
    let longest = tri.gotoPath?.length ?? 0;
    let t = 0;
    for (; t < 20 && tri.orders === 'goto'; t++) {
      g.turn++;
      tri.movesLeft = g.unitMoveAllowance(tri);
      g.advanceGoto(tri);
      longest = Math.max(longest, tri.gotoPath?.length ?? 0);
    }
    expect(tri.orders).not.toBe('goto');
    expect(t).toBeLessThanOrEqual(3);
    expect(longest).toBeLessThanOrEqual(10);
    expect(g.logEntries.some((x: any) => /Trireme stopped \d+ tiles? short of its Goto (?:near|in) \w+: no coastal way there has turned up through the unexplored waters \(\d+ turns without progress\)\./.test(x.text))).toBe(true);
  });
});

test.describe('research picker', () => {
  async function bootMoments(page: Page, mode: 'full' | 'off') {
    await page.addInitScript((m) => {
      (window as unknown as W & { __epochMoments?: string }).__epochMoments = m;
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    }, mode);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?scenario=tiny');
    await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
      w.__epochApp.moments.reset();
      const g = w.__epochGame;
      const a = w.__epochApp;
      const pid = g.config.playerCivId;
      if (!g.cities.some((c: any) => c.civId === pid)) g.foundCity(g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler));
      for (const c of g.cities) if (c.civId === pid) c.production = 'warrior';
      const civ = g.playerCiv;
      // Monarchy known, no goal: the advisor reads the research plan (TECH-PICKER-ADVISED-NO-GOAL).
      civ.techs = ['alphabet', 'ceremonial_burial', 'code_of_laws', 'monarchy', 'masonry', 'pottery'];
      civ.government = 'monarchy';
      civ.researchGoal = null;
      civ.researching = 'bronze_working';
      civ.researchProgress = g.researchCost(civ, 'bronze_working') + 5;
      g.playerProductionIdleQueue = [];
      g.pendingPrompts = [];
      g.pendingDiplomacy = [];
      a.productionPickerGate = false;
      a.sciencePickerGate = false;
      a.hideOverlay();
      a.screen = 'playing';
      g.screen = 'playing';
      a.updateHUD();
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
  }

  test('TECH-PICKER-SELECT-NO-REPAINT: a real click on another advance (or on More…) settles the card at once: the highlight moves, the decorative loops stop', async ({ page }) => {
    await bootMoments(page, 'full');
    // The era card (Classical Age) comes first: skip to the discovery card.
    for (let i = 0; i < 4 && !(await page.getByTestId('moment-tech').isVisible()); i++) {
      await page.getByTestId('moment-skip').click();
      await page.waitForTimeout(400);
    }
    await expect(page.getByTestId('moment-tech')).toBeVisible();
    // On "More…" the card settles too (QA b176-8 T130: More… (4) did not repaint).
    await page.getByTestId('moment-next-more').locator('summary').click();
    await expect(page.getByTestId('moment-layer')).toHaveClass(/is-final/);
    const second = page.locator('.mo-next > .mo-opt').nth(1);
    const id = await second.getAttribute('data-tech');
    const b = (await second.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(second).toHaveClass(/is-sel/);
    await expect(page.locator('.mo-opt.is-sel')).toHaveCount(1);
    const st = await page.evaluate(() => {
      const rays = document.querySelector('.mo-rays') as HTMLElement | null;
      return { rays: rays ? getComputedStyle(rays).animationPlayState : 'none' };
    });
    expect(st.rays.split(',').every((s) => s.trim() === 'paused')).toBe(true);
    expect(await page.getByTestId('moment-research').textContent()).toContain(await page.getByTestId(`moment-next-${id}`).locator('b').textContent());
  });

  test('#125 gap: with Moments Off the classic picker leads with the advised advance, marked and pre-selected', async ({ page }) => {
    await bootMoments(page, 'off');
    await expect(page.getByTestId('science-picker')).toBeVisible();
    const first = page.locator('[data-testid="science-picker"] .science-pick-row').first();
    await expect(first.getByTestId('science-pick-advised')).toBeVisible();
    await expect(first).toHaveClass(/selected/);
    await expect(page.locator('[data-testid="science-picker"] .science-pick-row.selected')).toHaveCount(1);
  });
});

test.describe('GOTO-UNKNOWN-LANDMASS (b176 T130: a Warrior\'s Goto to an unexplored tile off its island was refused at once)', () => {
  /** Island x 8..14, y 8..14, its coast ring explored; a second, unexplored island x 24..28. */
  function islands() {
    const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7, barbarians: 'off' } as any) as any;
    const m = g.map;
    for (const row of m.tiles) for (const t of row) Object.assign(t, { terrain: 'ocean', improvement: null, special: null, river: false, road: false, rail: false, hut: false, explored: t.explored.map(() => false) });
    g.units = [];
    g.cities = [];
    for (let y = 8; y <= 14; y++) for (let x = 8; x <= 14; x++) m.tiles[y][x].terrain = 'grassland';
    for (let y = 8; y <= 14; y++) for (let x = 24; x <= 28; x++) m.tiles[y][x].terrain = 'grassland';
    for (let y = 7; y <= 15; y++) for (let x = 7; x <= 15; x++) m.tiles[y][x].explored[0] = true;
    const u = g.spawnUnit(0, 'warrior', 10, 11);
    return { g, u };
  }

  test('the order is accepted: the unit goes as far as it can toward the goal, then gives up with a line', () => {
    const { g, u } = islands();
    // No way is known (the island's coast is all explored water): the goal itself is unexplored.
    expect(g.findUnitPath(u, 26, 11, { optimistic: true })).toEqual([]);
    expect(g.setGoto(u, 26, 11)).toBe(true);
    expect(u.orders).toBe('goto');
    let t = 0;
    for (; t < 10 && u.orders === 'goto'; t++) {
      g.turn++;
      u.movesLeft = g.unitMoveAllowance(u);
      g.advanceGoto(u);
    }
    // It stands on the island's east shore, nearest the goal.
    expect([u.x, u.y]).toEqual([14, 11]);
    expect(u.orders).not.toBe('goto');
    expect(g.logEntries.some((e: any) => /Warrior stopped \d+ tiles? short of its Goto (?:(?:near|in) \w+|far from any known city): no way there has turned up through the unexplored land \(\d+ turns without progress\)\./.test(e.text))).toBe(true);
    // Nothing leaks: the stand-in is chosen from explored tiles only, the same with any hidden land.
    g.map.tiles[11][20].terrain = 'grassland';
    const { g: g2, u: u2 } = islands();
    g2.map.tiles[11][20].terrain = 'grassland';
    expect(g2.gotoStandIn(u2, 26, 11)).toEqual(islands().g.gotoStandIn(islands().u, 26, 11));
    // An explored goal with no way is still "No route".
    const { g: g3, u: u3 } = islands();
    g3.map.tiles[11][26].explored[0] = true;
    expect(g3.setGoto(u3, 26, 11)).toBe(false);
  });
});

test.describe('CITY-X-OPENS-MENU (b176 T120: closing Kish with its X opened the ☰ menu)', () => {
  test("the city window's X click closes the city and goes no further (never reaches the ☰ menu)", async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      w.__epochApp.openCityById(c.id);
      (w as any).__beyondX = 0;
      document.addEventListener('click', (e) => {
        if ((e.target as Element | null)?.closest?.('[data-testid="btn-modal-close"]') || !(e.target as Element).isConnected) (w as any).__beyondX++;
      });
    });
    const x = page.locator('[data-testid="overlay"] [data-testid="btn-modal-close"]').first();
    await expect(x).toBeVisible();
    const b = (await x.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => ({
      beyond: (window as any).__beyondX,
      overlayHidden: document.querySelector('[data-testid="overlay"]')!.classList.contains('hidden'),
      menuOpen: !(document.querySelector('[data-testid="menu-panel"]') as HTMLElement | null)?.hidden,
    }));
    expect(st.overlayHidden).toBe(true);
    expect(st.beyond).toBe(0);
    expect(st.menuOpen).toBe(false);
  });
});
