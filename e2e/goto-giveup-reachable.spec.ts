import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { adviseResearch } from '../src/game/tech';

/**
 * GOTO-GIVEUP-REACHABLE (#123 regression, QA qa-goto-fjord.ts): Goto gave up after 5 turns on
 *   goals it could reach — the same landmass behind an unexplored inlet 7+ tiles deep (2 wide)
 *   or a 1-wide channel. Main before #123 arrived in 14–35 turns. The island case #123 fixed
 *   (circling an island toward a goal across the sea) must still give up.
 * GOTO-GIVEUP-MSG-HIDDEN: the give-up line was only in the full log, not the turn report.
 * TECH-PICKER-ADVISED-NO-GOAL (#123 item 9, prod b176-4-end T80 after Currency): with no
 *   research goal and Monarchy known, the picker led with Map Making and no advised marker.
 */
type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string };

/** QA's world: a small map, all ocean and unexplored. */
function world() {
  const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7, barbarians: 'off' } as any);
  const m = g.map;
  for (const row of m.tiles) for (const t of row) Object.assign(t, { terrain: 'ocean', improvement: null, special: null, river: false, road: false, rail: false, hut: false, explored: t.explored.map(() => false) });
  g.units = [];
  g.cities = [];
  const land = (x0: number, x1: number, y0: number, y1: number, terr = 'grassland') => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) (m.tiles[y]![x] as any).terrain = terr;
  };
  const reveal = (cx: number, cy: number) => {
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) if (m.tiles[y]?.[x]) m.tiles[y]![x]!.explored[0] = true;
  };
  return { g, land, reveal };
}
/** Standing orders for one unit, a turn at a time. */
function run(g: Game, u: any, max = 80) {
  let t = 0;
  for (; t < max && u.orders === 'goto'; t++) {
    g.turn++;
    u.movesLeft = g.unitMoveAllowance(u);
    g.advanceGoto(u);
  }
  const gaveUp = g.logEntries.some((e: any) => /gave up its Goto|stopped \d+ tiles? short of its Goto/.test(e.text));
  return { turns: t, gaveUp };
}

test.describe('GOTO-GIVEUP-REACHABLE', () => {
  for (const depth of [7, 9, 16]) {
    test(`same landmass behind an unexplored inlet ${depth} deep: the Warrior goes round and arrives`, () => {
      const { g, land, reveal } = world();
      land(4, 30, 2, 20);
      land(16, 17, 2, 2 + depth, 'ocean');
      const u = g.spawnUnit(0, 'warrior', 13, 4);
      reveal(13, 4);
      expect(g.setGoto(u, 21, 4)).toBe(true);
      const r = run(g, u);
      expect(r.gaveUp).toBe(false);
      expect([u.x, u.y, u.orders]).toEqual([21, 4, 'none']);
      expect(r.turns).toBeLessThanOrEqual(2 * depth + 4);
    });
  }

  test('same landmass across a 1-wide channel: the Warrior goes round and arrives', () => {
    const { g, land, reveal } = world();
    land(4, 30, 2, 22);
    land(15, 15, 2, 19, 'ocean');
    const u = g.spawnUnit(0, 'warrior', 12, 3);
    reveal(12, 3);
    g.setGoto(u, 18, 3);
    const r = run(g, u);
    expect(r.gaveUp).toBe(false);
    expect([u.x, u.y]).toEqual([18, 3]);
  });

  test('GOTO-UNEXPLORED-WANDERS stays fixed: a goal across the sea is given up within 16 turns', () => {
    const { g, land } = world();
    land(12, 27, 7, 21);
    land(4, 7, 2, 5);
    const u = g.spawnUnit(0, 'warrior', 22, 15);
    for (let y = 14; y <= 16; y++) for (let x = 21; x <= 23; x++) g.map.tiles[y]![x]!.explored[0] = true;
    g.setGoto(u, 5, 3);
    const r = run(g, u, 60);
    expect(u.orders).not.toBe('goto');
    expect(r.gaveUp).toBe(true);
    expect(r.turns).toBeLessThanOrEqual(16);
  });
});

async function boot(page: Page, moments: 'full' | 'off' = 'off'): Promise<void> {
  await page.addInitScript((m) => {
    (window as unknown as W).__epochMoments = m;
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  }, moments);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

test('GOTO-GIVEUP-MSG-HIDDEN: a given-up Goto is in the turn report', async ({ page }) => {
  await boot(page);
  const ok = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    w.__epochApp.hideOverlay();
    const c = g.cities.find((x: any) => x.civId === p);
    // An unexplored sea tile: the route runs through the unknown and the goal is on no landmass.
    let goal: any = null;
    for (const row of g.map.tiles) for (const t of row) if (!goal && t.terrain === 'ocean' && !t.explored[p] && Math.abs(t.x - c.x) + Math.abs(t.y - c.y) > 4) goal = t;
    if (!goal) {
      // Tiny scenario fully explored: hide a distant sea tile and its ring.
      const sea = g.map.tiles.flat().filter((t: any) => t.terrain === 'ocean').sort((a: any, b: any) => Math.abs(b.x - c.x) + Math.abs(b.y - c.y) - (Math.abs(a.x - c.x) + Math.abs(a.y - c.y)));
      goal = sea[0];
      for (const t of g.map.tiles.flat()) if (Math.abs(t.x - goal.x) <= 1 && Math.abs(t.y - goal.y) <= 1) t.explored[p] = false;
    }
    const u = g.spawnUnit(p, 'warrior', c.x, c.y);
    if (!g.setGoto(u, goal.x, goal.y)) return false;
    // Three stalled turns behind it: the next stalled turn gives up.
    u.gotoStall = 3;
    u.gotoLen = 1;
    u.gotoBest = 0;
    u.gotoTurn = -1;
    w.__epochApp.updateHUD();
    return true;
  });
  expect(ok).toBe(true);
  await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
  await expect(page.getByTestId('turn-report')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="turn-report"] .turn-report-text', { hasText: /gave up its Goto|stopped \d+ tiles? short of its Goto/ }).first()).toBeAttached();
});

test('TECH-PICKER-ADVISED-NO-GOAL: with no research goal and Monarchy known, the advised advance leads, pre-selected and marked', async ({ page }) => {
  const techs = ['ceremonial_burial', 'horseback_riding', 'bronze_working', 'alphabet', 'code_of_laws', 'monarchy', 'currency', 'pottery', 'masonry'];
  const want = adviseResearch({ government: 'monarchy', techs, researchGoal: null } as any);
  expect(want).not.toBeNull();
  await boot(page, 'full');
  await page.evaluate((techs) => {
    const w = window as unknown as W;
    w.__epochApp.hideOverlay();
    const civ = w.__epochGame.playerCiv;
    civ.government = 'monarchy';
    civ.techs = techs;
    civ.researching = null;
    civ.researchGoal = null;
    void w.__epochApp.moments.techGained(['currency'], 'Your scholars have discovered');
  }, techs);
  await expect(page.getByTestId('moment-tech')).toBeVisible();
  const o = await page.evaluate(() => ({
    first: (document.querySelector('.mo-next > .mo-opt') as HTMLElement | null)?.dataset.tech,
    sel: (document.querySelector('.mo-next .mo-opt.is-sel') as HTMLElement | null)?.dataset.tech,
    text: (document.querySelector('.mo-next > .mo-opt') as HTMLElement | null)?.textContent?.replace(/\s+/g, ' ').trim(),
  }));
  expect(o.first).toBe(want!.step);
  expect(o.sel).toBe(want!.step);
  expect(o.text).toMatch(/Advised/);
});
