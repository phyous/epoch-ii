import { test, expect, type Page, type Browser } from '@playwright/test';

/**
 * Phone disc / disband / AI disorder / leader names batch:
 * PHONE-NEXT-DISC-COVERS-ACTION-ROW — the round Next Unit / End Turn disc never covers an
 *   order tile or any control of the selection card, at any phone size (portrait, short,
 *   landscape, and a 390×844 phone at 200% zoom, i.e. 195×422 CSS px — QA's screenshots).
 * DISBAND-CONFIRM-HIDDEN-IN-MORE-SHEET — arming Disband keeps More open with its Confirm?.
 * AI-DISORDER-HIJACKS-STATUS — a foreign city's riot never takes the status line.
 * PLAYER-LEADER-NAME-IGNORED-IN-HUD — every leader name goes through Game.leaderOf.
 */
type W = Window & { __epochGame: any; __epochApp: any };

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

const nextFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

// ---------------------------------------------------------------------------------------
test.describe('PHONE-NEXT-DISC-COVERS-ACTION-ROW', () => {
  test.describe.configure({ timeout: 120_000 });

  /** Disc vs every visible control of the selection card; elementFromPoint on each order tile. */
  const audit = (page: Page) =>
    page.evaluate(() => {
      const disc = document.querySelector('[data-testid="btn-endturn"]') as HTMLElement;
      const d = disc.getBoundingClientRect();
      const shown = (e: Element) => {
        const r = e.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || e.closest('[hidden]')) return false;
        const cs = getComputedStyle(e);
        return cs.visibility !== 'hidden' && cs.display !== 'none';
      };
      const id = (e: Element) => (e as HTMLElement).dataset.testid || (e as HTMLElement).dataset.action || e.className.toString().slice(0, 40);
      const card = document.querySelector('[data-testid="hud-unit-card"]') as HTMLElement;
      const cardShown = shown(card) && card.dataset.kind !== 'empire';
      const controls = cardShown ? [...card.querySelectorAll('button, [role="button"], select, input, a[href]')].filter(shown) : [];
      const hitsDisc = controls
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left < d.right - 0.5 && d.left < r.right - 0.5 && r.top < d.bottom - 0.5 && d.top < r.bottom - 0.5;
        })
        .map(id);
      const tiles = cardShown ? [...card.querySelectorAll('.action-row .act-btn')].filter(shown) : [];
      const blocked = tiles
        .filter((e) => {
          const r = e.getBoundingClientRect();
          const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !h || !(h === e || e.contains(h));
        })
        .map((e) => {
          const r = e.getBoundingClientRect();
          const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) as HTMLElement | null;
          return `${id(e)}@${Math.round(r.top)} hit ${h ? id(h) + '<' + (h.parentElement ? id(h.parentElement) : '') : 'null'}`;
        });
      const rows = new Set(tiles.map((e) => Math.round(e.getBoundingClientRect().top))).size;
      return {
        cardShown,
        discShown: shown(disc),
        discInView: d.left >= -0.5 && d.top >= -0.5 && d.right <= innerWidth + 0.5 && d.bottom <= innerHeight + 0.5,
        controls: controls.length,
        tiles: tiles.map(id),
        rows,
        hitsDisc,
        blocked,
        rail: matchMedia('(max-height: 500px) and (min-width: 460px)').matches,
      };
    });

  const sizes: [number, number][] = [
    [390, 844],
    [360, 780],
    [320, 568],
    [195, 422], // 390×844 at 200% zoom (QA's screenshots)
    [844, 390],
    [667, 375],
    [568, 320],
  ];

  async function phonePage(browser: Browser, w: number, h: number) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    return { ctx, page };
  }

  /** Our units: Settler, Engineers (the worker) and Warrior stacked on a land tile beside a city. */
  const spawnTrio = (page: Page) =>
    page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === pid);
      let spot = { x: city.x, y: city.y };
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (t && t.terrain !== 'ocean' && !g.units.some((u: any) => u.x === city.x + dx && u.y === city.y + dy && u.civId !== pid)) {
          spot = { x: city.x + dx, y: city.y + dy };
          break;
        }
      }
      const ids: Record<string, number> = {};
      for (const t of ['settler', 'engineers', 'warrior']) ids[t] = g.spawnUnit(pid, t, spot.x, spot.y).id;
      return ids;
    });
  const select = async (page: Page, unitId: number | null) => {
    await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      g.selectedUnitId = id;
      (window as unknown as W).__epochApp.updateHUD();
    }, unitId);
    await nextFrames(page);
    await nextFrames(page);
  };
  const expectClear = async (page: Page, where: string, wantCard: boolean) => {
    const a = await audit(page);
    expect(a.discShown, `${where}: disc shown`).toBe(true);
    expect(a.discInView, `${where}: disc on screen`).toBe(true);
    expect(a.cardShown, `${where}: card shown`).toBe(wantCard);
    expect(a.hitsDisc, `${where}: card controls under the disc`).toEqual([]);
    expect(a.blocked, `${where}: order tiles not hit at their centre`).toEqual([]);
    if (wantCard) {
      expect(a.tiles.length, `${where}: order tiles`).toBeGreaterThan(1);
      // Portrait bar: one row of tiles (the landscape rail is a 2×3 grid by design).
      if (!a.rail) expect(a.rows, `${where}: order rows`).toBe(1);
    }
  };

  for (const [w, h] of sizes) {
    test(`${w}x${h}: settler, worker, warrior and no selection; Next Unit; hard load; switching`, async ({ browser }) => {
      const { ctx, page } = await phonePage(browser, w, h);
      await boot(page);
      const ids = await spawnTrio(page);
      await select(page, null);
      await expectClear(page, 'no selection', false);
      for (const t of ['settler', 'engineers', 'warrior']) {
        await select(page, ids[t]!);
        await expectClear(page, t, true);
      }
      // Switch straight from one unit to another.
      await select(page, ids.settler!);
      await select(page, ids.warrior!);
      await expectClear(page, 'switch settler→warrior', true);
      // Hard load: save, reload the page, load the slot.
      await page.evaluate(() => (window as unknown as W).__epochGame.saveToSlot('epoch-ii-named-e2e-disc'));
      await page.reload();
      await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
      await page.evaluate(() => (window as unknown as W).__epochApp.loadFromSlot('epoch-ii-named-e2e-disc'));
      await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
      await nextFrames(page);
      await nextFrames(page);
      const sel = await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId);
      await expectClear(page, 'after hard load', sel !== null && sel !== undefined);
      // Next Unit on the disc.
      await select(page, null);
      await page.evaluate(() => (window as unknown as W).__epochApp.runUnitAction('next'));
      await nextFrames(page);
      await nextFrames(page);
      const viaNext = await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId);
      expect(viaNext).not.toBeNull();
      await expectClear(page, 'after Next Unit', true);
      const disc = page.getByTestId('btn-endturn');
      if ((await disc.getAttribute('data-state')) === 'next') {
        await disc.tap();
        await nextFrames(page);
        await nextFrames(page);
        await expectClear(page, 'after tapping Next Unit', true);
      }
      await ctx.close();
    });
  }

  test('390x844: tapping Build and More opens their sheets (the disc does not take the tap)', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser, 390, 844);
    await boot(page);
    const ids = await spawnTrio(page);
    await select(page, ids.settler!);
    const before = await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId);
    await page.getByTestId('btn-sheet-build').tap();
    await expect(page.getByTestId('action-sheet-build')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId)).toBe(before);
    await page.getByTestId('btn-sheet-more').tap();
    await expect(page.locator('[data-testid="action-sheet-more"]:not([hidden])')).toBeVisible();
    await ctx.close();
  });

  test('195x422 (390x844 at 200%): Skip, Build and More are tappable', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser, 195, 422);
    await boot(page);
    const ids = await spawnTrio(page);
    await select(page, ids.settler!);
    await page.getByTestId('btn-sheet-build').tap();
    await expect(page.getByTestId('action-sheet-build')).toBeVisible();
    await page.getByTestId('btn-sheet-build').tap();
    await page.getByTestId('btn-sheet-more').tap();
    await expect(page.locator('[data-testid="action-sheet-more"]:not([hidden])')).toBeVisible();
    // SETTLER-SENTRY-390 (b178): a settler's Skip ranks below Sentry, so it sits under More.
    const sheetTop = await page.evaluate(() => document.querySelector('[data-testid="action-sheet-more"] .act-sheet, [data-testid="action-sheet-more"]')!.getBoundingClientRect().top);
    expect(sheetTop).toBeGreaterThanOrEqual(0);
    await page.getByTestId('btn-skip').tap();
    expect(await page.evaluate((id) => (window as unknown as W).__epochGame.units.find((u: any) => u.id === id)?.orders, ids.settler)).toBe('sleep');
    await ctx.close();
  });
});

// ---------------------------------------------------------------------------------------
test.describe('DISBAND-CONFIRM-HIDDEN-IN-MORE-SHEET', () => {
  const spawnWarrior = (page: Page) =>
    page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === pid);
      const u = g.spawnUnit(pid, 'warrior', city.x, city.y);
      g.selectedUnitId = u.id;
      (window as unknown as W).__epochApp.updateHUD();
      return u.id as number;
    });
  const alive = (page: Page, id: number) => page.evaluate((id) => (window as unknown as W).__epochGame.units.some((u: any) => u.id === id), id);
  const openMore = '[data-testid="action-sheet-more"]:not([hidden])';

  for (const phone of [false, true]) {
    test(`${phone ? '390x844' : 'desktop'}: the first tap shows Confirm? in the open More sheet; the second disbands`, async ({ browser }) => {
      const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await boot(page);
      const id = await spawnWarrior(page);
      await nextFrames(page);
      const press = (sel: string) => (phone ? page.locator(sel).tap() : page.locator(sel).click());
      await press('[data-testid="btn-sheet-more"]');
      await expect(page.locator(openMore)).toBeVisible();
      await press(`${openMore} [data-testid="btn-disband"]`);
      // Armed: the sheet stays up and its Disband tile now reads Confirm?.
      await expect(page.locator(openMore)).toBeVisible();
      await expect(page.locator(`${openMore} [data-testid="btn-disband"]`)).toContainText('Confirm?');
      expect(await alive(page, id)).toBe(true);
      await press(`${openMore} [data-testid="btn-disband"]`);
      await expect.poll(() => alive(page, id)).toBe(false);
      await ctx.close();
    });
  }

  test('Shift+D twice still disbands; once shows Confirm? and lapses back', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    let id = await spawnWarrior(page);
    await page.locator('#map-canvas').focus().catch(() => {});
    await page.evaluate(() => (window as unknown as W).__epochApp.focusPlayShell?.());
    await page.keyboard.press('Shift+D');
    await expect(page.locator(`${openMore} [data-testid="btn-disband"]`)).toContainText('Confirm?');
    await page.keyboard.press('Shift+D');
    await expect.poll(() => alive(page, id)).toBe(false);
    // One press, then wait out the arm (8 s, DISBAND-CONFIRM-TIMEOUT): the sheet it opened folds, Disband is back.
    id = await spawnWarrior(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.focusPlayShell?.());
    await page.keyboard.press('Shift+D');
    await expect(page.locator(`${openMore} [data-testid="btn-disband"]`)).toContainText('Confirm?');
    await expect(page.locator(openMore)).toHaveCount(0, { timeout: 11_000 });
    expect(await alive(page, id)).toBe(true);
    await expect(page.locator('[data-testid="btn-disband"]')).toContainText('Disband');
  });
});

// ---------------------------------------------------------------------------------------
test.describe('AI-DISORDER-HIJACKS-STATUS', () => {
  test("a foreign city's civil disorder and restored order stay off the status line, with no causes", async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      const theirs = g.cities.find((c: any) => c.civId !== pid && g.civs[c.civId] && !g.civs[c.civId].isBarbarian);
      const mine = g.cities.find((c: any) => c.civId === pid);
      for (const row of g.map.tiles) for (const t of row) t.explored[pid] = true;
      const realMood = g.refreshCityMood.bind(g);
      let riot = true;
      g.refreshCityMood = (c: any, y?: any) => {
        realMood(c, y);
        if (riot) {
          c.happy = 0;
          c.unhappy = Math.max(2, c.size);
        } else {
          c.happy = c.size;
          c.unhappy = 0;
          c.angry = 0;
        }
      };
      const out: Record<string, unknown> = {};
      g.statusMessage = 'MINE';
      theirs.disorderTurns = 0;
      g.processCity(theirs);
      out.aiRiotStatus = g.statusMessage;
      out.aiRiotLog = g.logEntries.filter((e: any) => e.text.startsWith(`${theirs.name} is in civil disorder`)).map((e: any) => e.text);
      riot = false;
      g.processCity(theirs);
      out.aiOrderStatus = g.statusMessage;
      // Our own city still speaks up, with its causes.
      riot = true;
      mine.disorderTurns = 0;
      g.processCity(mine);
      out.mineStatus = g.statusMessage;
      out.theirName = theirs.name;
      out.mineName = mine.name;
      g.refreshCityMood = realMood;
      return out;
    });
    expect(r.aiRiotStatus).toBe('MINE');
    expect(r.aiOrderStatus).toBe('MINE');
    for (const t of r.aiRiotLog as string[]) expect(t).toBe(`${r.theirName} is in civil disorder!`);
    expect(String(r.mineStatus)).toContain(`${r.mineName} is in civil disorder!`);
  });
});

// ---------------------------------------------------------------------------------------
test.describe('PLAYER-LEADER-NAME-IGNORED-IN-HUD', () => {
  test('Egyptians, Male: Ramesses in the setup list, HUD badge, tooltip, drawer and save metadata', async ({ page }) => {
    await prime(page);
    await page.goto('/');
    await page.getByTestId('btn-new').click();
    await page.getByTestId('sel-civ').waitFor();
    await page.getByTestId('sel-civ').selectOption('1');
    await page.getByTestId('sel-gender').selectOption('m');
    await expect(page.getByTestId('sel-civ').locator('option[value="1"]')).toHaveText('Ramesses — Egyptians');
    await expect(page.getByTestId('ng-leader-name')).toHaveText('Ramesses');
    await expect(page.locator('.civ-portrait-label')).toHaveText('Ramesses');
    await page.getByTestId('sel-gender').selectOption('f');
    await expect(page.getByTestId('sel-civ').locator('option[value="1"]')).toHaveText('Cleopatra — Egyptians');
    await expect(page.getByTestId('sel-civ').locator('option[value="0"]')).toHaveText('Livia — Romans');
    await page.getByTestId('sel-gender').selectOption('m');
    await page.getByTestId('btn-start').click();
    await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      (window as unknown as W).__epochApp.updateHUD();
      return {
        leader: g.leaderOf(g.config.playerCivId),
        sub: document.querySelector('.hud-civ-sub')?.textContent ?? '',
        title: document.querySelector('[data-testid="hud-civ"]')?.getAttribute('title') ?? '',
        drawer: document.querySelector('.drawer-title')?.textContent ?? '',
        meta: g.saveMeta().leader,
      };
    });
    expect(r.leader).toBe('Ramesses');
    expect(r.sub).toContain('Ramesses');
    expect(r.title).toContain('Ramesses');
    expect(r.drawer).toContain('Ramesses');
    expect(r.meta).toBe('Ramesses');
    for (const v of [r.sub, r.title, r.drawer]) expect(v).not.toContain('Cleopatra');
  });

  test('typed and edited leader names reach the HUD, first contact, Attitude, Intelligence, envoys and the victory messages', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const a = (window as unknown as W).__epochApp;
      const pid = g.config.playerCivId;
      // A typed leader name for us, edited names for every rival.
      g.config.leaderName = 'Quintus';
      const rivals = g.civs.filter((c: any) => c.id !== pid && !c.isBarbarian && c.alive);
      for (const c of rivals) c.leaderName = `Zed${c.id}`;
      a.updateHUD();
      const out: Record<string, unknown> = { sub: document.querySelector('.hud-civ-sub')?.textContent ?? '', meta: g.saveMeta().leader };
      // First contact: a rival we have not met steps next to our unit.
      const other = rivals[rivals.length - 1];
      g.playerCiv.met = g.playerCiv.met.filter((x: number) => x !== other.id);
      other.met = other.met.filter((x: number) => x !== pid);
      const mineU = g.units.find((u: any) => u.civId === pid);
      const theirU = g.spawnUnit(other.id, 'warrior', mineU.x, mineU.y);
      theirU.x = mineU.x + 1 < g.map.width ? mineU.x + 1 : mineU.x - 1;
      g.checkContacts(mineU);
      out.contact = g.logEntries.filter((e: any) => / meets /.test(e.text)).map((e: any) => e.text).slice(-1)[0] ?? '';
      out.otherId = other.id;
      // Reports.
      a.showAdvisors('attitude');
      out.attitude = document.querySelector('[data-testid="overlay"]')?.textContent ?? '';
      a.hideOverlay();
      a.showAdvisors('intel');
      out.intel = document.querySelector('[data-testid="overlay"]')?.textContent ?? '';
      a.hideOverlay();
      a.showDiplo();
      out.diplo = document.querySelector('[data-testid="overlay"]')?.textContent ?? '';
      a.hideOverlay();
      a.screen = 'playing';
      // Score victory names the winner's leader the game's way.
      g.retire();
      out.victory = g.victory?.message ?? '';
      out.winner = g.victory ? g.leaderOf(g.victory.winnerCivId) : '';
      return out;
    });
    expect(r.sub).toContain('Quintus');
    expect(r.meta).toBe('Quintus');
    expect(String(r.contact)).toMatch(new RegExp(`^Quintus of the Romans meets Zed${r.otherId} of the `));
    expect(String(r.attitude)).toContain('Zed1');
    expect(String(r.intel)).toContain('Zed1');
    expect(String(r.diplo)).toContain('Zed1');
    expect(String(r.victory)).toContain(`under ${r.winner}`);
    expect(String(r.winner)).toMatch(/^(Quintus|Zed\d+)$/);
  });

  test('conquest message names the winner the game way', async ({ page }) => {
    await boot(page);
    const msg = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      g.config.leaderName = 'Quintus';
      for (const c of g.civs) {
        if (c.id === pid || c.isBarbarian) continue;
        if (!g.playerCiv.met.includes(c.id)) g.playerCiv.met.push(c.id);
        c.alive = false;
      }
      g.units = g.units.filter((u: any) => u.civId === pid);
      g.cities = g.cities.filter((c: any) => c.civId === pid);
      g.evaluateVictory();
      return g.victory?.message ?? '';
    });
    expect(msg).toContain('under Quintus');
  });
});
