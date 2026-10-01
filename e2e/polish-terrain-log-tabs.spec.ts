import { test, expect, type Page } from '@playwright/test';

/**
 * QA evening sweep (Low polish):
 * TERRAIN-WORK-REPORT — a finished terrain job of the player's workers gets one log line
 *   ("Road built near Rome.") and a turn-report line; three or more in one turn share a line.
 * CHEAT-TILE-STALE — the cheat panel's hint said "Right-click or use View Pieces (V)", but
 *   with a unit selected a right-click issued Goto and the panel's tile went stale. While the
 *   panel is open a right-click on the map beside it picks the tile (never Goto), and Pick on
 *   map picks any tile; the panel keeps its tile until one is picked.
 * ADVISOR-TABS-HIDDEN-OVERFLOW — on phones the advisor tab strip shows an edge fade and a
 *   chevron while there is more to scroll, and the selected tab is always scrolled into view.
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

/** Put the player's workers on tiles next to the capital, one job each, about to finish. */
async function stageJobs(page: Page, jobs: { dx: number; dy: number; terrain: string; job: string }[]) {
  return page.evaluate((jobs) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    for (const j of jobs) {
      const x = city.x + j.dx;
      const y = city.y + j.dy;
      const t = g.map.tiles[y][x];
      Object.assign(t, { terrain: j.terrain, special: null, river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false, pollution: false });
      g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
      const u = g.spawnUnit(p, 'settler', x, y);
      u.activity = j.job;
      u.orders = 'work';
      u.workTurns = 99;
      u.movesLeft = 0;
    }
    g.pendingPrompts = [];
    g.pendingDiplomacy = [];
    if (!g.playerCiv.researching) g.playerCiv.researching = 'alphabet';
    return { city: city.name as string, x: city.x as number, y: city.y as number };
  }, jobs);
}

async function endTurn(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.doEndTurn();
    return w.__epochGame.turn as number;
  });
}

const logLines = (page: Page, turn: number) =>
  page.evaluate((turn) => (window as unknown as W).__epochGame.logEntries.filter((e: any) => e.turn === turn).map((e: any) => e.text as string), turn);

test.describe('TERRAIN-WORK-REPORT', () => {
  test('one finished job: one log line naming the work and the nearest city, also in the turn report', async ({ page }) => {
    await boot(page);
    const c = await stageJobs(page, [{ dx: 1, dy: 0, terrain: 'grassland', job: 'road' }]);
    // An AI worker finishing a job beside its own city says nothing to us.
    const ai = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((x: any) => x.civId !== p);
      if (!city) return null;
      const x = city.x + 1;
      const y = city.y;
      Object.assign(g.map.tiles[y][x], { terrain: 'grassland', road: false, river: false, improvement: null });
      g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
      const u = g.spawnUnit(city.civId, 'settler', x, y);
      u.activity = 'road';
      u.orders = 'work';
      u.workTurns = 99;
      return city.name as string;
    });
    const turn = await endTurn(page);
    const lines = await logLines(page, turn);
    const done = lines.filter((t) => /^Road built /.test(t));
    expect(done).toEqual([`Road built near ${c.city}.`]);
    if (ai) expect(lines.some((t) => t.includes(`near ${ai}`))).toBe(false);
    const report = page.getByTestId('turn-report');
    await expect(report).toContainText(`Turn ${turn} report`);
    const item = report.locator('[data-testid="turn-report-item"][data-work]');
    await expect(item).toHaveCount(1);
    await expect(item).toContainText(`Road built near ${c.city}.`);
    const road = await page.evaluate((c) => (window as unknown as W).__epochGame.map.tiles[c.y][c.x + 1].road, c);
    expect(road).toBe(true);
  });

  test('three jobs in one turn: three log lines, one grouped turn-report line', async ({ page }) => {
    await boot(page);
    const c = await stageJobs(page, [
      { dx: 1, dy: 0, terrain: 'grassland', job: 'road' },
      { dx: 0, dy: 1, terrain: 'grassland', job: 'irrigation' },
      { dx: -1, dy: 0, terrain: 'hills', job: 'mine' },
    ]);
    const turn = await endTurn(page);
    const lines = (await logLines(page, turn)).filter((t) => / (near|in|at) .+\.$/.test(t) && /built|cleaned|transformed|cleared|planted|turned/.test(t));
    expect(lines.sort()).toEqual([`Irrigation built near ${c.city}.`, `Mine built near ${c.city}.`, `Road built near ${c.city}.`].sort());
    const work = page.locator('[data-testid="turn-report"] [data-testid="turn-report-item"][data-work]');
    await expect(work).toHaveCount(1);
    await expect(work).toContainText('Terrain work finished: 3 jobs');
    for (const w of ['Road built', 'Irrigation built', 'Mine built']) await expect(work).toContainText(`${w} near ${c.city}`);
  });
});

async function openCheatPanel(page: Page) {
  const panel = page.getByTestId('cheat-modal');
  if (!(await page.evaluate(() => (window as unknown as W).__epochGame.config.cheated))) {
    await page.getByTestId('btn-menu').click();
    await page.waitForTimeout(200);
    await page.getByTestId('menu-cheatmode').click();
    await page.getByTestId('cheat-confirm-yes').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.config.cheated)).toBe(true);
    await page.evaluate(() => {
      document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
      const a = (window as unknown as W).__epochApp;
      a.hideOverlay();
      a.screen = 'playing';
    });
  }
  await page.getByTestId('btn-menu').click();
  await page.waitForTimeout(200);
  await page.getByTestId('menu-cheat-panel').click();
  await expect(panel).toBeVisible();
}

const cheatTile = async (page: Page) => {
  const m = /\((\d+), (\d+)\)/.exec((await page.getByTestId('cheat-cursor').textContent()) ?? '');
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
};

/** Select one of our units and return where it stands. */
const selectOurUnit = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const u = g.units.find((x: any) => x.civId === g.config.playerCivId);
    g.selectedUnitId = u.id;
    u.orders = 'none';
    u.gotoPath = null;
    return { id: u.id as number, x: u.x as number, y: u.y as number };
  });

const unitState = (page: Page, id: number) =>
  page.evaluate((id) => {
    const u = (window as unknown as W).__epochGame.units.find((x: any) => x.id === id);
    return { x: u.x as number, y: u.y as number, orders: u.orders as string };
  }, id);

test.describe('CHEAT-TILE-STALE', () => {
  test('with a unit selected, a right-click beside the open panel picks that tile and never issues Goto', async ({ page }) => {
    await boot(page);
    const u = await selectOurUnit(page);
    await openCheatPanel(page);
    expect(await cheatTile(page)).toEqual({ x: u.x, y: u.y });
    await expect(page.getByTestId('cheat-pick-hint')).toHaveText('To edit another tile, right-click it on the map beside this panel, or use Pick on map.');
    await expect(page.getByTestId('cheat-modal')).not.toContainText('View Pieces');
    const box = (await page.getByTestId('cheat-modal').boundingBox())!;
    const px = Math.max(20, box.x / 2);
    const want = await page.evaluate(([x, y]) => (window as unknown as W).__epochApp.tileFromClient(x, y), [px, 400]);
    expect(want).not.toBeNull();
    await page.mouse.click(px, 400, { button: 'right' });
    await expect.poll(() => cheatTile(page)).toEqual(want);
    expect(await unitState(page, u.id)).toEqual({ x: u.x, y: u.y, orders: 'none' });
    // The panel acts on the picked tile and keeps it across its own re-renders.
    await page.getByTestId('cheat-gold').click();
    expect(await cheatTile(page)).toEqual(want);
    await page.getByTestId('cheat-terrain').selectOption('mountains');
    await page.getByTestId('cheat-terrain-apply').click();
    const terrain = await page.evaluate((t) => (window as unknown as W).__epochGame.map.tiles[t!.y][t!.x].terrain, want);
    expect(terrain).toBe('mountains');
    expect(await cheatTile(page)).toEqual(want);
  });

  test('Pick on map: the next click picks the tile (no selection or Goto); Esc keeps the tile', async ({ page }) => {
    await boot(page);
    const u = await selectOurUnit(page);
    await openCheatPanel(page);
    await page.getByTestId('cheat-pick-tile').click();
    await expect(page.getByTestId('cheat-modal')).toHaveCount(0);
    await expect(page.getByTestId('cheat-pick-chip')).toBeVisible();
    const canvas = (await page.locator('#map-canvas').boundingBox())!;
    const cx = canvas.x + canvas.width * 0.3;
    const cy = canvas.y + canvas.height * 0.5;
    const want = await page.evaluate(([x, y]) => (window as unknown as W).__epochApp.tileFromClient(x, y), [cx, cy]);
    expect(want).not.toBeNull();
    await page.mouse.click(cx, cy);
    await expect(page.getByTestId('cheat-modal')).toBeVisible();
    await expect(page.getByTestId('cheat-pick-chip')).toHaveCount(0);
    expect(await cheatTile(page)).toEqual(want);
    expect(await unitState(page, u.id)).toEqual({ x: u.x, y: u.y, orders: 'none' });
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId)).toBe(u.id);
    // Esc in pick mode: back to the panel on the same tile.
    await page.getByTestId('cheat-pick-tile').click();
    await expect(page.getByTestId('cheat-pick-chip')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('cheat-modal')).toBeVisible();
    expect(await cheatTile(page)).toEqual(want);
    // A press on the HUD instead of the map leaves pick mode; the HUD works as usual.
    await page.getByTestId('cheat-pick-tile').click();
    await expect(page.getByTestId('cheat-pick-chip')).toBeVisible();
    await page.getByTestId('btn-menu').click();
    await expect(page.getByTestId('cheat-pick-chip')).toHaveCount(0);
    await expect(page.getByTestId('menu-cheat-panel')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.screen)).toBe('playing');
  });
});

test.describe('ADVISOR-TABS-HIDDEN-OVERFLOW (phone)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  const strip = (page: Page) =>
    page.evaluate(() => {
      const s = document.querySelector('[data-testid="advisor-tabs"]') as HTMLElement;
      const sr = s.getBoundingClientRect();
      const a = (s.querySelector('[aria-selected="true"]') as HTMLElement).getBoundingClientRect();
      return {
        scroll: s.scrollLeft,
        max: s.scrollWidth - s.clientWidth,
        activeInView: a.left >= sr.left - 0.5 && a.right <= sr.right + 0.5,
        wrap: (s.parentElement as HTMLElement).className,
      };
    });

  test('edge chevrons show only where there is more; the selected tab scrolls into view', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('overview'));
    const left = page.getByTestId('advisor-tabs-more-left');
    const right = page.getByTestId('advisor-tabs-more-right');
    let s = await strip(page);
    expect(s.max).toBeGreaterThan(0);
    expect(s.scroll).toBe(0);
    expect(s.wrap).toContain('can-right');
    expect(s.wrap).not.toContain('can-left');
    await expect(right).toBeVisible();
    await expect(left).toBeHidden();
    // The chevron scrolls to the hidden tabs.
    await right.click();
    await expect.poll(async () => (await strip(page)).scroll).toBeGreaterThan(0);
    await expect(left).toBeVisible();
    await expect(page.getByTestId('advisor-tab-log')).toBeInViewport();
    // Picking a tab re-renders the window: the strip stays put and the tab is fully in view.
    await page.getByTestId('advisor-tab-log').click();
    await expect(page.getByTestId('advisor-tab-log')).toHaveAttribute('aria-selected', 'true');
    s = await strip(page);
    expect(s.activeInView).toBe(true);
    // Opened straight on the last tab (e.g. from a menu): scrolled to it, nothing more to the right.
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.hideOverlay();
      a.screen = 'playing';
      a.showAdvisors('score');
    });
    s = await strip(page);
    expect(s.activeInView).toBe(true);
    expect(s.scroll).toBeGreaterThan(0);
    await expect(right).toBeHidden();
    await expect(left).toBeVisible();
    // Back to the first tab: scrolled home, chevron only on the right.
    await page.getByTestId('advisor-tabs-more-left').click();
    await page.getByTestId('advisor-tab-overview').click();
    s = await strip(page);
    expect(s.activeInView).toBe(true);
    await expect(right).toBeVisible();
  });
});

test.describe('ADVISOR-TABS-HIDDEN-OVERFLOW (desktop)', () => {
  test('no overflow, no chevrons', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('log'));
    await expect(page.getByTestId('advisor-tabs')).toBeVisible();
    await expect(page.getByTestId('advisor-tabs-more-left')).toBeHidden();
    await expect(page.getByTestId('advisor-tabs-more-right')).toBeHidden();
  });
});
