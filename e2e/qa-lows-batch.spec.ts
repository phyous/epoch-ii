import { test, expect, type Page } from '@playwright/test';

/**
 * QA lows batch:
 * TERRAIN-JOB-GROUPING-MISSING — three Engineers each building a road near the capital log
 *   three identical lines ("Road built near Rome."); the turn report deduped them by text
 *   and so never formed its "Terrain work finished: 3 jobs" group. Grouping is a turn-report
 *   feature; the Log keeps one line per job (each pinned to its tile).
 * ADVISOR-TABS-DESKTOP-CHEVRON — at 1280x800 the Advisors strip measured its tabs before the
 *   window took its final width, so a right chevron stuck on although all tabs fit.
 * CITY-LOST-DESTROYED-TEXT — the City lost footnote says what really happened to the units
 *   and wonders of a destroyed (not captured) city.
 * PEACE-BORDER-BLOCK-SILENT — a Goto or step that stops short says why.
 * CIV-PLURAL-GRAMMAR — "The Romans have been destroyed." (plural civ names, plural verbs).
 * PEDIA-TABS-NO-SCROLL-HINT — on phones the Civilopedia (and world report) tab strips ran
 *   past the screen edge with no hint; they now get the advisor strip's fade and chevrons.
 * FORM-FIELDS-NO-ID-NAME — every input/select/textarea has an id or name and a label, and
 *   re-rendered screens replace their fields instead of piling them up. The on-demand file
 *   pickers (premade world, save import) are opened and checked too.
 *
 * Set EPOCH_QA_SHOTS=1 to also write the QA screenshots under /workspace.
 */
type W = Window & { __epochGame: any; __epochApp: any };
const SHOTS = !!process.env.EPOCH_QA_SHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(700); // let window open animations finish
  await page.screenshot({ path: `/workspace/${name}` });
};

async function prime(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
}

async function boot(page: Page): Promise<void> {
  await prime(page);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

async function enableCheats(page: Page): Promise<void> {
  if (await page.evaluate(() => (window as unknown as W).__epochGame.config.cheated)) return;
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

async function menu(page: Page, id: string): Promise<void> {
  await page.getByTestId('btn-menu').click();
  await page.waitForTimeout(150);
  await page.getByTestId(`menu-${id}`).click();
}

const closeAll = (page: Page) =>
  page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
    a.hideOverlay();
    a.screen = 'playing';
  });

/** Client point over map tile (x, y), found by probing the canvas. */
async function clientOfTile(page: Page, x: number, y: number): Promise<{ cx: number; cy: number } | null> {
  return page.evaluate(([tx, ty]) => {
    const a = (window as unknown as W).__epochApp;
    const c = document.querySelector('#map-canvas') as HTMLElement;
    const r = c.getBoundingClientRect();
    let best: { cx: number; cy: number; n: number } | null = null;
    // Prefer the middle of the tile: count how many probe points around it stay on it.
    for (let py = r.top + 4; py < r.bottom - 4; py += 6) {
      for (let px = r.left + 4; px < r.right - 4; px += 6) {
        const t = a.tileFromClient(px, py);
        if (!t || t.x !== tx || t.y !== ty) continue;
        let n = 0;
        for (const [dx, dy] of [[-8, 0], [8, 0], [0, -5], [0, 5]]) {
          const o = a.tileFromClient(px + dx, py + dy);
          if (o && o.x === tx && o.y === ty) n++;
        }
        if (!best || n > best.n) best = { cx: px, cy: py, n };
      }
    }
    return best ? { cx: best.cx, cy: best.cy } : null;
  }, [x, y]);
}

// ---------------------------------------------------------------------------------------
test.describe('TERRAIN-JOB-GROUPING-MISSING', () => {
  test('QA repro: 3 cheat-created Engineers press R near the capital → one grouped report line, three log lines', async ({ page }) => {
    await boot(page);
    await enableCheats(page);
    // Three plain grassland tiles next to the capital, each with an Engineers unit (the
    // cheat's Create Unit puts a unit on the cursor tile; same engine call).
    const staged = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const ids: number[] = [];
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0]]) {
        const x = city.x + dx;
        const y = city.y + dy;
        Object.assign(g.map.tiles[y][x], { terrain: 'grassland', special: null, river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false, pollution: false });
        g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
        ids.push(g.spawnUnit(p, 'engineers', x, y).id);
      }
      g.pendingPrompts = [];
      g.pendingDiplomacy = [];
      if (!g.playerCiv.researching) g.playerCiv.researching = 'alphabet';
      return { city: city.name as string, ids };
    });
    for (const id of staged.ids) {
      await page.evaluate((uid) => {
        const w = window as unknown as W;
        w.__epochGame.selectedUnitId = uid;
        w.__epochApp.updateHUD();
      }, id);
      await page.getByTestId('play-screen').focus();
      await page.keyboard.press('r');
    }
    const acts = await page.evaluate((ids) => ids.map((id) => (window as unknown as W).__epochGame.units.find((u: any) => u.id === id)?.activity), staged.ids);
    expect(acts).toEqual(['road', 'road', 'road']);
    const turn = await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.doEndTurn();
      return w.__epochGame.turn as number;
    });
    const want = `Road built near ${staged.city}.`;
    // The Log: one line per job, each pinned to its own tile.
    const lines = await page.evaluate(
      ([turn, want]) => (window as unknown as W).__epochGame.logEntries.filter((e: any) => e.turn === turn && e.text === want).map((e: any) => `${e.x},${e.y}`),
      [turn, want] as const
    );
    expect(lines).toHaveLength(3);
    expect(new Set(lines).size).toBe(3);
    // The turn report: one grouped line listing the jobs.
    const work = page.locator('[data-testid="turn-report"] [data-testid="turn-report-item"][data-work]');
    await expect(work).toHaveCount(1);
    await expect(work).toContainText('Terrain work finished: 3 jobs');
    await expect(work).toContainText(`Road built near ${staged.city} ×3`);
    await shot(page, 'epoch-ii-confirm125-05-terrain-log.png');
    if (SHOTS) {
      await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('log'));
      await page.waitForTimeout(300);
      await shot(page, 'epoch-ii-confirm125-05b-terrain-log-advisors.png');
    }
  });

  test('two identical jobs stay two report lines (grouping starts at three)', async ({ page }) => {
    await boot(page);
    const city = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      for (const [dx, dy] of [[1, 0], [-1, 0]]) {
        const x = c.x + dx;
        const y = c.y + dy;
        Object.assign(g.map.tiles[y][x], { terrain: 'grassland', river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false });
        g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
        const u = g.spawnUnit(p, 'settler', x, y);
        Object.assign(u, { activity: 'road', orders: 'work', workTurns: 99, movesLeft: 0 });
      }
      g.pendingPrompts = [];
      g.pendingDiplomacy = [];
      if (!g.playerCiv.researching) g.playerCiv.researching = 'alphabet';
      return c.name as string;
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    const work = page.locator('[data-testid="turn-report"] [data-testid="turn-report-item"][data-work]');
    await expect(work).toHaveCount(2);
    for (let i = 0; i < 2; i++) await expect(work.nth(i)).toContainText(`Road built near ${city}`);
  });
});

// ---------------------------------------------------------------------------------------
test.describe('ADVISOR-TABS-DESKTOP-CHEVRON (1280x800)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  const state = (page: Page) =>
    page.evaluate(() => {
      const s = document.querySelector('[data-testid="advisor-tabs"]') as HTMLElement;
      const wrap = s.parentElement as HTMLElement;
      const r = s.getBoundingClientRect();
      const tabs = [...s.querySelectorAll('[role="tab"]')].map((t) => t.getBoundingClientRect());
      return {
        overflow: s.scrollWidth - s.clientWidth,
        allTabsVisible: tabs.every((t) => t.left >= r.left - 0.5 && t.right <= r.right + 0.5),
        canLeft: wrap.classList.contains('can-left'),
        canRight: wrap.classList.contains('can-right'),
      };
    });

  const expectNoChevrons = async (page: Page) => {
    await expect(page.getByTestId('advisor-tabs')).toBeVisible();
    // The bug left a stale chevron for good: let the window settle (size class, fonts),
    // then the state must match what is really scrollable.
    await page.waitForTimeout(600);
    const s = await state(page);
    expect(s.allTabsVisible).toBe(true);
    expect(s.overflow).toBeLessThanOrEqual(2);
    expect(s.canRight).toBe(false);
    expect(s.canLeft).toBe(false);
    await expect(page.getByTestId('advisor-tabs-more-left')).toBeHidden();
    await expect(page.getByTestId('advisor-tabs-more-right')).toBeHidden();
  };

  test('Overview opened fresh and after a reload: all 8 tabs fit, no chevrons', async ({ page }) => {
    await boot(page);
    // Overview opens at scroll 0, so no scroll event ever re-measured the strip (the old
    // desktop test opened the Log tab, whose scroll-into-view masked the stale chevron).
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('overview'));
    await expect(page.locator('[data-testid="advisor-tabs"] [role="tab"]')).toHaveCount(8);
    await expectNoChevrons(page);
    await shot(page, 'epoch-ii-confirm126-01-desktop-advisors.png');
    await page.reload();
    await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('overview'));
    await expectNoChevrons(page);
    await shot(page, 'epoch-ii-confirm126-05-desktop-after-reload.png');
  });

  test('the chevron follows late size changes of the tabs (no scroll or window resize)', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('overview'));
    await expectNoChevrons(page);
    // Tabs grow (e.g. a wider web font swapping in): a chevron appears and really scrolls.
    await page.addStyleTag({ content: '[data-testid="advisor-tabs"] [role="tab"] { min-width: 220px !important; flex: none !important; }' }).then((h) => h.evaluate((el) => el.setAttribute('data-qa-wide', '')));
    await expect(page.getByTestId('advisor-tabs-more-right')).toBeVisible();
    await page.getByTestId('advisor-tabs-more-right').click();
    await expect.poll(() => page.evaluate(() => (document.querySelector('[data-testid="advisor-tabs"]') as HTMLElement).scrollLeft)).toBeGreaterThan(0);
    // They shrink back: the strip fits again and both chevrons go.
    await page.evaluate(() => {
      document.querySelector('style[data-qa-wide]')?.remove();
      (document.querySelector('[data-testid="advisor-tabs"]') as HTMLElement).scrollLeft = 0;
    });
    await expect(page.getByTestId('advisor-tabs-more-right')).toBeHidden();
    await expect(page.getByTestId('advisor-tabs-more-left')).toBeHidden();
  });
});

// ---------------------------------------------------------------------------------------
test.describe('CITY-LOST-DESTROYED-TEXT', () => {
  /** A second player city (so the game goes on), and a barbarian next to the target. */
  const stage = (page: Page, size: number) =>
    page.evaluate((size) => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      city.size = size;
      if (!city.buildings.includes('pyramids')) city.buildings.push('pyramids');
      // Keep the civ alive: a Settler elsewhere.
      g.spawnUnit(p, 'settler', city.x + 3, city.y + 3);
      const homed = g.spawnUnit(p, 'warrior', city.x + 2, city.y);
      homed.homeCityId = city.id;
      g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
      const barb = g.spawnUnit(19, 'legion', city.x + 1, city.y + 1);
      g.captureCity(city, barb);
      return {
        alerts: [...g.playerCityLossAlerts] as string[],
        cityGone: !g.cities.some((c: any) => c.id === city.id),
        barbOwns: g.cities.some((c: any) => c.id === city.id && c.civId === 19 && c.buildings.includes('pyramids')),
        homedGone: !g.units.some((u: any) => u.id === homed.id),
        lostWonders: [...(g.lostWonders ?? [])] as string[],
      };
    }, size);

  test('a destroyed city: units disbanded, wonders lost for ever (and the modal says so)', async ({ page }) => {
    await boot(page);
    const r = await stage(page, 1);
    expect(r.alerts.some((m) => / was destroyed by the Barbarians!/.test(m))).toBe(true);
    expect(r.cityGone).toBe(true);
    expect(r.homedGone).toBe(true);
    expect(r.lostWonders).toContain('pyramids');
    await page.evaluate(() => (window as unknown as W).__epochApp.afterTurn());
    const modal = page.getByTestId('city-loss-alert');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('was destroyed by the Barbarians!');
    const note = page.getByTestId('city-loss-note');
    await expect(note).toHaveCount(1);
    await expect(note).toHaveText('Units supported by the city are disbanded, and any wonders in it are lost for ever.');
    await expect(modal).not.toContainText('pass to the new owner');
    await shot(page, 'epoch-ii-fresh132-84-city-lost.png');
  });

  test('a captured city keeps the old footnote: wonders pass to the new owner', async ({ page }) => {
    await boot(page);
    const r = await stage(page, 4);
    expect(r.alerts.some((m) => / has fallen to the Barbarians!/.test(m))).toBe(true);
    expect(r.barbOwns).toBe(true);
    expect(r.homedGone).toBe(true);
    await page.evaluate(() => (window as unknown as W).__epochApp.afterTurn());
    await expect(page.getByTestId('city-loss-note')).toHaveText('Units supported by a lost city are disbanded, and its wonders pass to the new owner.');
  });
});

// ---------------------------------------------------------------------------------------
test.describe('PEACE-BORDER-BLOCK-SILENT', () => {
  /** Peace with civ 1 (the tiny duel opens at war). */
  const makePeace = (page: Page) =>
    page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const me = g.playerCiv;
      if (!me.met.includes(1)) me.met.push(1);
      if (!g.civs[1].met.includes(me.id)) g.civs[1].met.push(me.id);
      g.playerDiplo(1, 'peace');
      g.pendingPrompts = [];
      g.pendingDiplomacy = [];
      return g.diplo.treaties['0-1'] as string;
    });

  test('a peace treaty does not bar stepping or Goto into the partner’s lands', async ({ page }) => {
    await boot(page);
    expect(await makePeace(page)).toBe('peace');
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const theirs = g.cities.find((c: any) => c.civId === 1);
      const land = (x: number, y: number) => g.map.tiles[y]?.[x] && g.map.tiles[y][x].terrain !== 'ocean';
      const free = (x: number, y: number) => land(x, y) && !g.unitsAt(x, y).length && !g.cityAt(x, y);
      let pick: any = null;
      for (let dy = -3; dy <= 3 && !pick; dy++)
        for (let dx = -3; dx <= 3 && !pick; dx++) {
          const x = theirs.x + dx;
          const y = theirs.y + dy;
          if (!free(x, y) || g.tileOwner(x, y) === 1) continue;
          for (const [ex, ey] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
            if (!pick && free(x + ex, y + ey) && g.tileOwner(x + ex, y + ey) === 1) pick = { x, y, dx: ex, dy: ey };
          }
        }
      const u = g.spawnUnit(p, 'warrior', pick.x, pick.y);
      g.selectedUnitId = u.id;
      w.__epochApp.keyMoveSelected(pick.dx, pick.dy);
      const stepped = u.x === pick.x + pick.dx && u.y === pick.y + pick.dy && g.tileOwner(u.x, u.y) === 1;
      // Goto deeper into their lands (next to their city).
      const goal = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, b]) => ({ x: theirs.x + a, y: theirs.y + b })).find((t) => free(t.x, t.y) && !(t.x === u.x && t.y === u.y));
      u.movesLeft = 9;
      const ok = g.setGoto(u, goal!.x, goal!.y);
      return { stepped, ok, arrived: u.x === goal!.x && u.y === goal!.y, last: g.logEntries.slice(-1)[0]?.text as string };
    });
    expect(r.stepped).toBe(true);
    expect(r.ok).toBe(true);
    expect(r.arrived).toBe(true);
    expect(r.last).not.toMatch(/blocked/);
  });

  /**
   * A one-tile land bridge A–B–C with water all round; a partner's unit stands on B.
   * B is fogged when the order is given, as when it is planned through unseen land.
   */
  const stageBridge = (page: Page, partnerOnBridge: boolean) =>
    page.evaluate((partnerOnBridge) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const x0 = 3;
      const y0 = 3;
      for (let y = y0 - 1; y <= y0 + 1; y++)
        for (let x = x0 - 1; x <= x0 + 3; x++) {
          g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
          g.cities = g.cities.filter((c: any) => !(c.x === x && c.y === y));
          Object.assign(g.map.tiles[y][x], { terrain: y === y0 && x >= x0 && x <= x0 + 2 ? 'grassland' : 'ocean', river: false, riverMask: 0, road: false, hut: false, improvement: null, special: null });
          g.map.tiles[y][x].explored[p] = true;
        }
      if (partnerOnBridge) g.spawnUnit(1, 'warrior', x0 + 1, y0);
      g.map.tiles[y0][x0 + 1].explored[p] = false;
      const u = g.spawnUnit(p, 'warrior', x0, y0);
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      w.__epochApp.requestRender?.();
      g.cameraX = x0 + 1;
      g.cameraY = y0;
      return { id: u.id as number, a: { x: x0, y: y0 }, c: { x: x0 + 2, y: y0 } };
    }, partnerOnBridge);

  test('Goto stopped by a peace partner’s unit: the toast and log say the treaty forbids attacking it', async ({ page }) => {
    await boot(page);
    await makePeace(page);
    const s = await stageBridge(page, true);
    await page.waitForTimeout(250);
    const at = await clientOfTile(page, s.c.x, s.c.y);
    expect(at).not.toBeNull();
    await page.mouse.click(at!.cx, at!.cy, { button: 'right' });
    const want = 'Our peace treaty with the Egyptians forbids attacking their units.';
    await expect(page.getByTestId('ui-toast')).toHaveText(want);
    const u = await page.evaluate((id) => (window as unknown as W).__epochGame.units.find((x: any) => x.id === id), s.id);
    expect({ x: u.x, y: u.y, orders: u.orders }).toEqual({ x: s.a.x, y: s.a.y, orders: 'none' });
    const log = await page.evaluate(() => (window as unknown as W).__epochGame.logEntries.slice(-1)[0].text as string);
    expect(log).toMatch(new RegExp(`^Warrior stopped \\d+ tiles? short of its Goto (?:near|in) \\w+: ${want.replace(/\.$/, '').replace(/\./g, '\\.')}\\.$`)); // GOTO-STOP-WORDING-UNEVEN (b202)
    await expect(page.getByTestId('log-panel')).toHaveText(log);
    await shot(page, 'epoch-ii-long128-10-border-blocked.png');
  });

  test('Goto into water and a direct step into water: the reason is shown', async ({ page }) => {
    await boot(page);
    await makePeace(page);
    const s = await stageBridge(page, false);
    // Goal: the fogged bridge tile turned to water (the "blocked at" case of the QA report).
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      Object.assign(g.map.tiles[3][4], { terrain: 'ocean' });
    });
    await page.waitForTimeout(250);
    const at = await clientOfTile(page, 4, 3);
    expect(at).not.toBeNull();
    await page.mouse.click(at!.cx, at!.cy, { button: 'right' });
    await expect(page.getByTestId('ui-toast')).toHaveText('Warrior cannot cross water without a ship.');
    const log = await page.evaluate(() => (window as unknown as W).__epochGame.logEntries.slice(-1)[0].text as string);
    expect(log).toMatch(/^Warrior stopped \d+ tiles? short of its Goto (?:near|in) \w+: it cannot cross water without a ship\.$/); // GOTO-STOP-WORDING-UNEVEN (b202)
    // Direct step (keypad) into the sea: same reason as a toast, the unit stays put.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.map.tiles[3][4].explored[g.config.playerCivId] = true;
      w.__epochApp.hideToast?.();
      (document.querySelector('[data-testid="ui-toast"]') as HTMLElement).textContent = '';
      w.__epochApp.keyMoveSelected(1, 0);
    });
    await expect(page.getByTestId('ui-toast')).toHaveText('Warrior cannot cross water without a ship.');
    const u = await page.evaluate((id) => (window as unknown as W).__epochGame.units.find((x: any) => x.id === id), s.id);
    expect({ x: u.x, y: u.y }).toEqual(s.a);
  });
});

// ---------------------------------------------------------------------------------------
test.describe('CIV-PLURAL-GRAMMAR', () => {
  test('cheat Destroy civilization: "The Egyptians have been destroyed."', async ({ page }) => {
    await boot(page);
    await enableCheats(page);
    await menu(page, 'cheat-panel');
    await expect(page.getByTestId('cheat-modal')).toBeVisible();
    await page.getByTestId('cheat-kill-id').selectOption('1');
    await page.getByTestId('cheat-kill').click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as W).__epochGame.logEntries.map((e: any) => e.text as string).filter((t: string) => /destroyed\.$/.test(t))))
      .toContain('The Egyptians have been destroyed.');
    const bad = await page.evaluate(() => (window as unknown as W).__epochGame.logEntries.map((e: any) => e.text as string).filter((t: string) => /\b(Egyptians|Romans) (has|is|was)\b/.test(t)));
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------
test.describe('FORM-FIELDS-NO-ID-NAME', () => {
  type Audit = { n: number; nodes: number; noIdName: string[]; unlabeled: string[] };
  const audit = (page: Page): Promise<Audit> =>
    page.evaluate(() => {
      const els = [...document.querySelectorAll('input, select, textarea')] as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
      const tag = (e: Element) => (e as HTMLElement).dataset.testid || e.outerHTML.slice(0, 90);
      return {
        n: els.length,
        nodes: document.getElementsByTagName('*').length,
        // Chrome's form-field check wants an id or a name: aria-label alone does not count.
        noIdName: els.filter((e) => !e.id && !e.getAttribute('name')).map(tag),
        unlabeled: els
          .filter((e) => (e as HTMLInputElement).type !== 'hidden' && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !(e.labels && e.labels.length))
          .map(tag),
      };
    });

  test('every input/select/textarea on the main screens has an id or name and a label', async ({ page }) => {
    test.setTimeout(120_000);
    const seen: Record<string, number> = {};
    const problems: string[] = [];
    const check = async (where: string) => {
      const a = await audit(page);
      seen[where] = a.n;
      for (const f of a.noIdName) problems.push(`${where}: no id/name: ${f}`);
      for (const f of a.unlabeled) problems.push(`${where}: no label: ${f}`);
    };
    await prime(page);
    // Title ▸ Options, Title ▸ New Game setup.
    await page.goto('/');
    await page.getByTestId('btn-new').waitFor({ timeout: 30_000 });
    await page.getByTestId('btn-options').click();
    await page.waitForTimeout(250);
    await check('title-options');
    // On-demand pickers (created with createElement when asked for): Title ▸ Premade World.
    const picker = async (where: string, open: () => Promise<unknown>) => {
      const chooser = page.waitForEvent('filechooser');
      await open();
      const el = (await chooser).element();
      const idName = await el.evaluate((e) => ({ id: e.id, name: e.getAttribute('name') }));
      if (!idName.id || !idName.name) problems.push(`${where}: picker without id+name: ${JSON.stringify(idName)}`);
      await check(where);
    };
    await page.goto('/');
    await page.getByTestId('btn-premade').waitFor({ timeout: 30_000 });
    await picker('title-premade-picker', () => page.getByTestId('btn-premade').click());
    await page.goto('/');
    await page.getByTestId('btn-new').click();
    await page.getByTestId('sel-civ').waitFor();
    await check('new-game');
    // In game.
    await page.goto('/?scenario=tiny');
    await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const me = g.playerCiv;
      if (!me.met.includes(1)) me.met.push(1);
      if (!g.civs[1].met.includes(me.id)) g.civs[1].met.push(me.id);
      for (const t of ['bronze_working', 'alphabet', 'ceremonial_burial']) if (!me.techs.includes(t)) me.techs.push(t);
      g.civs[1].techs = g.civs[1].techs.filter((t: string) => !['bronze_working', 'alphabet', 'ceremonial_burial'].includes(t));
      for (const t of ['pottery', 'masonry']) if (!g.civs[1].techs.includes(t)) g.civs[1].techs.push(t);
      me.techs = me.techs.filter((t: string) => !['pottery', 'masonry'].includes(t));
      me.gold = 500;
    });
    const screens: [string, () => Promise<void>][] = [
      ['city', () => page.evaluate(() => { const g = (window as unknown as W).__epochGame; (window as unknown as W).__epochApp.openCityById(g.cities.find((c: any) => c.civId === g.config.playerCivId).id); })],
      ['diplomacy', () => page.evaluate(() => (window as unknown as W).__epochApp.showDiplo())],
      ['science', () => page.evaluate(() => (window as unknown as W).__epochApp.showTech())],
      ['tax', () => page.evaluate(() => (window as unknown as W).__epochApp.showTaxRates())],
      ['pedia', () => page.evaluate(() => (window as unknown as W).__epochApp.showPedia())],
      ['options', () => page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions())],
      ['saves', () => page.evaluate(() => (window as unknown as W).__epochApp.showSaves())],
      ['spaceship', () => page.evaluate(() => (window as unknown as W).__epochApp.showSpaceship())],
      ['find-city', () => menu(page, 'findcity')],
    ];
    for (const [name, open] of screens) {
      await open();
      await page.waitForTimeout(250);
      await check(name);
      if (name === 'saves') await picker('saves-import-picker', () => page.getByTestId('import-save').click());
      await closeAll(page);
    }
    await picker('menu-import-picker', () => menu(page, 'import'));
    // Audience: every tab.
    await page.evaluate(() => (window as unknown as W).__epochApp.showDiploMeeting(1));
    await page.locator('[data-testid^="dm-tab-"]').first().waitFor();
    for (const t of await page.locator('[data-testid^="dm-tab-"]').all()) {
      await t.click();
      await page.waitForTimeout(150);
      await check(`audience-${await t.getAttribute('data-tab')}`);
    }
    await closeAll(page);
    // Cheat screens.
    await enableCheats(page);
    for (const id of ['cheat-panel', 'cheat-king', 'cheat-scenario', 'cheat-rules']) {
      await menu(page, id);
      await page.waitForTimeout(250);
      await check(id);
      await closeAll(page);
    }
    expect(problems).toEqual([]);
    // The screens with fields were really visited.
    for (const k of ['title-premade-picker', 'saves-import-picker', 'menu-import-picker', 'new-game', 'city', 'diplomacy', 'science', 'tax', 'cheat-panel', 'cheat-king', 'cheat-scenario', 'cheat-rules']) expect(seen[k], k).toBeGreaterThan(0);
    expect(Math.max(...Object.entries(seen).filter(([k]) => k.startsWith('audience-')).map(([, v]) => v))).toBeGreaterThan(0);
  });

  test('opening and closing city, diplomacy, audience and science screens does not pile up fields or nodes', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      if (!g.playerCiv.met.includes(1)) g.playerCiv.met.push(1);
      if (!g.civs[1].met.includes(g.playerCiv.id)) g.civs[1].met.push(g.playerCiv.id);
    });
    const cycle = async () => {
      for (const fn of [
        () => { const g = (window as unknown as W).__epochGame; (window as unknown as W).__epochApp.openCityById(g.cities.find((c: any) => c.civId === g.config.playerCivId).id); },
        () => (window as unknown as W).__epochApp.showDiplo(),
        () => (window as unknown as W).__epochApp.showDiploMeeting(1),
        () => (window as unknown as W).__epochApp.showTech(),
        () => (window as unknown as W).__epochApp.showTaxRates(),
      ]) {
        await page.evaluate(fn);
        await page.waitForTimeout(120);
        // While open, the screen holds exactly one copy of its fields.
        const dup = await page.evaluate(() => {
          const ids = [...document.querySelectorAll('input, select, textarea')].map((e) => (e as HTMLElement).dataset.testid ?? '');
          return ids.filter((id, i) => id && ids.indexOf(id) !== i);
        });
        expect(dup).toEqual([]);
        await closeAll(page);
      }
      await page.waitForTimeout(150);
      return audit(page);
    };
    const first = await cycle();
    const counts: number[] = [];
    const nodes: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = await cycle();
      counts.push(a.n);
      nodes.push(a.nodes);
    }
    expect(counts.every((n) => n === first.n)).toBe(true);
    expect(Math.max(...nodes) - Math.min(...nodes, first.nodes)).toBeLessThanOrEqual(5);
  });
});

// ---------------------------------------------------------------------------------------
const stripState = (page: Page, tid: string) =>
  page.evaluate((tid) => {
    const s = document.querySelector(`[data-testid="${tid}"]`) as HTMLElement;
    const sr = s.getBoundingClientRect();
    const a = s.querySelector('[aria-selected="true"]') as HTMLElement | null;
    const ar = a?.getBoundingClientRect();
    const modal = s.closest('.modal') as HTMLElement;
    return {
      wrapped: !!s.parentElement?.classList.contains('tab-scroll'),
      scroll: s.scrollLeft,
      max: s.scrollWidth - s.clientWidth,
      // The strip itself is no wider than its window (it scrolls instead of being cut).
      fits: sr.right <= Math.max(modal.getBoundingClientRect().right, window.innerWidth) + 0.5,
      activeInView: !ar || (ar.left >= sr.left - 0.5 && ar.right <= sr.right + 0.5),
    };
  }, tid);

test.describe('PEDIA-TABS-NO-SCROLL-HINT (phone 390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('Civilopedia categories: the strip scrolls, with a fade and chevrons where there is more', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showPedia());
    const left = page.getByTestId('pedia-cats-more-left');
    const right = page.getByTestId('pedia-cats-more-right');
    let s = await stripState(page, 'pedia-cats');
    expect(s.wrapped).toBe(true);
    expect(s.fits).toBe(true);
    expect(s.max).toBeGreaterThan(40);
    await expect(right).toBeVisible();
    await expect(left).toBeHidden();
    await expect(page.getByTestId('pedia-cats-scroll')).toHaveClass(/can-right/);
    await shot(page, 'epoch-ii-mob154-07-pedia.png');
    // The chevron reveals the cut-off tabs.
    await right.click();
    await expect.poll(async () => (await stripState(page, 'pedia-cats')).scroll).toBeGreaterThan(0);
    await expect(left).toBeVisible();
    await page.getByTestId('pedia-cat-governments').click();
    await expect(page.getByTestId('pedia-cat-governments')).toHaveAttribute('aria-selected', 'true');
    s = await stripState(page, 'pedia-cats');
    expect(s.activeInView).toBe(true);
    // Last category: scrolled to the end, nothing more to the right.
    await page.getByTestId('pedia-cat-rules').click();
    await expect(page.getByTestId('pedia-cat-rules')).toHaveAttribute('aria-selected', 'true');
    s = await stripState(page, 'pedia-cats');
    expect(s.activeInView).toBe(true);
    await expect(right).toBeHidden();
    await expect(left).toBeVisible();
  });

  test('world report tabs get the same hint', async ({ page }) => {
    await boot(page);
    await menu(page, 'wonders');
    const s = await stripState(page, 'world-tabs');
    expect(s.wrapped).toBe(true);
    expect(s.max).toBeGreaterThan(2);
    await expect(page.getByTestId('world-tabs-more-right')).toBeVisible();
    await expect(page.getByTestId('world-tabs-more-left')).toBeHidden();
  });
});

test.describe('PEDIA-TABS-NO-SCROLL-HINT (desktop 1280x800)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('Civilopedia and world report strips fit: no chevrons, fresh and after a reload', async ({ page }) => {
    await boot(page);
    for (const pass of [0, 1]) {
      if (pass) {
        await page.reload();
        await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
      }
      await page.evaluate(() => (window as unknown as W).__epochApp.showPedia());
      await page.waitForTimeout(600);
      let s = await stripState(page, 'pedia-cats');
      expect(s.wrapped).toBe(true);
      expect(s.max).toBeLessThanOrEqual(2);
      await expect(page.getByTestId('pedia-cats-more-right')).toBeHidden();
      await expect(page.getByTestId('pedia-cats-more-left')).toBeHidden();
      await closeAll(page);
      await menu(page, 'wonders');
      await page.waitForTimeout(600);
      s = await stripState(page, 'world-tabs');
      expect(s.max).toBeLessThanOrEqual(2);
      await expect(page.getByTestId('world-tabs-more-right')).toBeHidden();
      await expect(page.getByTestId('world-tabs-more-left')).toBeHidden();
      await closeAll(page);
    }
  });
});
