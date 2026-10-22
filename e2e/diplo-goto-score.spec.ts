import { test, expect, type Page, type Browser } from '@playwright/test';

/**
 * Small Low-UX batch:
 * DIPLO-CEASEFIRE-TURNS-HIDDEN — a cease-fire shows its countdown in Diplomacy (card, Audience,
 *   Attitude, Intelligence), not only in the one-shot herald.
 * GOTO-CONFIRM-CLICKTHROUGH — pressing Go / Cancel on the Goto banner never reaches the map
 *   under it (a press that lands on the map there, or the second tap of a double tap, is not a
 *   map tap and cannot retarget the route).
 * DEFEAT-SCORE-CHART-EMPTY — the score history is sampled every 2 turns and always ends on the
 *   game-over score; the end-screen chart never stays clipped at its first year.
 */
type W = Window & { __epochGame: any; __epochApp: any; __epochPres?: boolean };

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

// ---------------------------------------------------------------------------------------
test.describe('DIPLO-CEASEFIRE-TURNS-HIDDEN', () => {
  /** At war with the tiny-scenario rival, then a cease-fire; returns its civ id. */
  const ceasefire = (page: Page) =>
    page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!g.playerCiv.met.includes(ai.id)) g.playerCiv.met.push(ai.id);
      if (!ai.met.includes(p)) ai.met.push(p);
      if (!g.playerCiv.atWar.includes(ai.id)) g.playerDiplo(ai.id, 'war');
      g.playerDiplo(ai.id, 'ceasefire');
      g.pendingDiplomacy = [];
      return ai.id as number;
    });
  const turnsLeft = (page: Page, id: number) =>
    page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      return g.playerCiv.ceasefires.find((c: any) => c.id === id)?.turns as number | undefined;
    }, id);

  test('Diplomacy card and Audience show the turns left; it counts down after End Turn', async ({ page }) => {
    await boot(page);
    const id = await ceasefire(page);
    const n = await turnsLeft(page, id);
    expect(n).toBe(16);
    await page.evaluate(() => (window as unknown as W).__epochApp.showDiplo());
    await expect(page.getByTestId(`diplo-treaty-${id}`)).toContainText('Cease-fire');
    await expect(page.getByTestId(`diplo-cease-left-${id}`)).toHaveText('16 turns left');
    // The Audience head keeps the treaty word and adds the countdown beside it.
    await page.getByTestId(`diplo-meet-${id}`).click();
    await expect(page.getByTestId('diplo-meeting')).toBeVisible();
    await expect(page.getByTestId('dm-treaty')).toHaveText('Cease-fire');
    await expect(page.getByTestId('dm-cease-left')).toHaveText('(16 turns left)');
    await page.keyboard.press('Escape');
    await page.evaluate(() => (window as unknown as W).__epochApp.closeOverlayToMap?.());

    // A turn later the count is one lower, and it matches the engine.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochGame.endTurn();
      w.__epochApp.hideOverlay?.();
      w.__epochApp.screen = 'playing';
      w.__epochGame.screen = 'playing';
      w.__epochApp.updateHUD();
    });
    const m = await turnsLeft(page, id);
    expect(m).toBe(15);
    await page.evaluate(() => (window as unknown as W).__epochApp.showDiplo());
    await expect(page.getByTestId(`diplo-cease-left-${id}`)).toHaveText('15 turns left');

    // Attitude and Intelligence say it too.
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('attitude'));
    await expect(page.getByTestId(`att-civ-${id}`).getByTestId('att-rel')).toHaveText('Cease-fire · 15 turns left');
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('intel'));
    await expect(page.getByTestId(`intel-civ-${id}`).locator('.intel-rel')).toHaveText('Cease-fire · 15 turns left');
  });

  test('1 turn left is singular; peace (open-ended) shows no countdown', async ({ page }) => {
    await boot(page);
    const id = await ceasefire(page);
    await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      g.playerCiv.ceasefires.find((c: any) => c.id === id).turns = 1;
      (window as unknown as W).__epochApp.showDiplo();
    }, id);
    await expect(page.getByTestId(`diplo-cease-left-${id}`)).toHaveText('1 turn left');
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      // The cease-fire turned into a peace treaty (open-ended).
      g.playerCiv.ceasefires = g.playerCiv.ceasefires.filter((c: any) => c.id !== id);
      g.civs[id].ceasefires = g.civs[id].ceasefires.filter((c: any) => c.id !== p);
      g.diplo.treaties[p < id ? `${p}-${id}` : `${id}-${p}`] = 'peace';
      w.__epochApp.showDiplo();
    }, id);
    await expect(page.getByTestId(`diplo-treaty-${id}`)).toHaveText('Peace treaty');
    await expect(page.getByTestId(`diplo-cease-left-${id}`)).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------------------
test.describe('GOTO-CONFIRM-CLICKTHROUGH', () => {
  test.describe.configure({ timeout: 90_000 });

  async function page4(browser: Browser, touch: boolean) {
    const ctx = await browser.newContext(
      touch ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }
    );
    const page = await ctx.newPage();
    await boot(page);
    return { ctx, page };
  }

  /** Small map, all revealed, a fresh Warrior with a destination 4–6 tiles away under the camera. */
  async function setup(page: Page) {
    return page.evaluate(() => {
      const w = window as unknown as W;
      const app = w.__epochApp;
      app.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      for (const row of g.map.tiles) for (const t of row) t.explored[pid] = true;
      const s0 = g.units.find((u: any) => u.civId === pid);
      const u = g.spawnUnit(pid, 'warrior', s0.x, s0.y);
      let dest: { x: number; y: number } | null = null;
      for (let r = 4; r <= 6 && !dest; r++)
        for (const [dx, dy] of [[r, 0], [0, r], [-r, 0], [0, -r], [r, r], [-r, -r]]) {
          const t = g.map.tiles[u.y + dy]?.[u.x + dx];
          if (t && t.terrain !== 'ocean' && !g.cityAt(u.x + dx, u.y + dy) && !g.unitsAt(u.x + dx, u.y + dy).length && g.findUnitPath(u, u.x + dx, u.y + dy).length) {
            dest = { x: u.x + dx, y: u.y + dy };
            break;
          }
        }
      g.selectedUnitId = u.id;
      g.cameraX = dest!.x;
      g.cameraY = dest!.y;
      app.hideOverlay?.();
      app.screen = 'playing';
      g.screen = 'playing';
      app.updateHUD();
      return { id: u.id as number, dest: dest! };
    });
  }

  const tileClient = (page: Page, x: number, y: number) =>
    page.evaluate(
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

  /** Count every map-tap branch from now on. */
  const spyMapTaps = (page: Page) =>
    page.evaluate(() => {
      const app = (window as unknown as W).__epochApp as any;
      (window as any).__mapTaps = [];
      for (const k of ['handleForeignTap', 'handleGotoTap', 'pressOwnTile', 'previewGotoTo', 'showCity', 'showTileInfo']) {
        const orig = app[k].bind(app);
        app[k] = (...a: unknown[]) => {
          (window as any).__mapTaps.push(k);
          return orig(...a);
        };
      }
    });
  const mapTaps = (page: Page) => page.evaluate(() => (window as any).__mapTaps as string[]);

  async function preview(page: Page, touch: boolean, dest: { x: number; y: number }) {
    // GOTO-ONE-CLICK: with a mouse, G + click now sends at once; the desktop banner is
    // still shown for a far click without Goto mode, so build it directly here.
    const p = await tileClient(page, dest.x, dest.y);
    if (touch) await page.touchscreen.tap(p.x, p.y);
    else await page.evaluate(([x, y]) => (window as unknown as W).__epochApp.previewGotoTo(x, y), [dest.x, dest.y]);
    await expect(page.getByTestId('btn-goto-confirm')).toBeVisible();
    const pv = await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview);
    expect({ x: pv.gx, y: pv.gy }).toEqual(dest);
    const box = (await page.getByTestId('btn-goto-confirm').boundingBox())!;
    const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // The banner sits over real map tiles (that is the bug's setting).
    const under = await page.evaluate(([x, y]) => (window as unknown as W).__epochApp.tileFromClient(x, y), [c.x, c.y]);
    expect(under, 'a map tile under the Go button').not.toBeNull();
    return c;
  }

  const unitGoal = (page: Page, id: number) =>
    page.evaluate((id) => {
      const u = (window as unknown as W).__epochGame.units.find((v: any) => v.id === id);
      const last = u?.gotoPath?.[u.gotoPath.length - 1];
      return { orders: u?.orders as string, at: { x: u?.x, y: u?.y }, goal: last ? { x: last.x, y: last.y } : null };
    }, id);

  for (const touch of [true, false]) {
    test(`${touch ? '390x844 touch: double tap' : 'desktop: double click'} on Go — one route, to the chosen tile; the map never sees the press`, async ({ browser }) => {
      const { ctx, page } = await page4(browser, touch);
      const { id, dest } = await setup(page);
      const go = await preview(page, touch, dest);
      await spyMapTaps(page);
      if (touch) {
        await page.touchscreen.tap(go.x, go.y);
        await page.waitForTimeout(90);
        await page.touchscreen.tap(go.x, go.y);
      } else {
        await page.mouse.dblclick(go.x, go.y);
      }
      await page.waitForTimeout(250);
      expect(await mapTaps(page)).toEqual([]);
      const s = await unitGoal(page, id);
      // Went (or is going) to the chosen tile, nowhere else.
      if (s.orders === 'goto') expect(s.goal).toEqual(dest);
      else expect(s.at).not.toEqual({ x: undefined, y: undefined });
      expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview)).toBeNull();
      await ctx.close();
    });
  }

  test('390x844: a press that lands on the map under the banner (captured / passed-through) does not retarget the route', async ({ browser }) => {
    const { ctx, page } = await page4(browser, true);
    const { id, dest } = await setup(page);
    const go = await preview(page, true, dest);
    await spyMapTaps(page);
    // What a pass-through looks like to the map: pointer events on the canvas at the Go button.
    await page.evaluate(([x, y]) => {
      const c = document.querySelector('[data-testid="map-canvas"]') as HTMLCanvasElement;
      const o = { bubbles: true, cancelable: true, composed: true, pointerId: 41, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y };
      c.dispatchEvent(new PointerEvent('pointerdown', o));
      c.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
    }, [go.x, go.y]);
    await page.waitForTimeout(100);
    expect(await mapTaps(page)).toEqual([]);
    const pv = await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview);
    expect(pv && { x: pv.gx, y: pv.gy }).toEqual(dest);
    await page.getByTestId('btn-goto-confirm').tap();
    const s = await unitGoal(page, id);
    if (s.orders === 'goto') expect(s.goal).toEqual(dest);
    await ctx.close();
  });

  test('390x844: double tap on Cancel cancels and the map never sees the press', async ({ browser }) => {
    const { ctx, page } = await page4(browser, true);
    const { id, dest } = await setup(page);
    await preview(page, true, dest);
    const box = (await page.getByTestId('btn-goto-cancel').boundingBox())!;
    const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await spyMapTaps(page);
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForTimeout(90);
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForTimeout(250);
    expect(await mapTaps(page)).toEqual([]);
    expect((await unitGoal(page, id)).orders).not.toBe('goto');
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.gotoPreview)).toBeNull();
    // Later taps on the map work as usual (the shield is brief).
    await page.waitForTimeout(700);
    const p = await tileClient(page, dest.x, dest.y);
    await page.touchscreen.tap(p.x, p.y);
    await expect(page.getByTestId('btn-goto-confirm')).toBeVisible();
    await ctx.close();
  });
});

// ---------------------------------------------------------------------------------------
test.describe('DEFEAT-SCORE-CHART-EMPTY', () => {
  test.describe.configure({ timeout: 90_000 });

  /** Small map, `n` turns of real turn processing. */
  const play = (page: Page, n: number) =>
    page.evaluate((n) => {
      const w = window as unknown as W;
      w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
      const g = w.__epochGame;
      for (let i = 0; i < n && !g.victory; i++) g.endTurn();
      return g.turn as number;
    }, n);

  test('samples every 2 turns and the time-up end always records the final score as the last point', async ({ page }) => {
    await boot(page);
    await play(page, 23);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const ts = g.scoreHistory.map((h: any) => h.t);
      // Time is up at the next End Turn.
      g.year = 2020;
      g.endTurn();
      const last = g.scoreHistory[g.scoreHistory.length - 1];
      return {
        ts,
        type: g.victory?.type,
        turn: g.turn,
        lastT: last.t,
        lastY: last.y,
        year: g.year,
        mine: last.s[g.config.playerCivId],
        final: g.victory?.final?.score,
        civs: Object.keys(last.s).length,
      };
    });
    const gaps = r.ts.slice(1).map((t: number, i: number) => t - r.ts[i]);
    expect(Math.max(...gaps), `sample gaps ${gaps.join(',')}`).toBeLessThanOrEqual(2);
    expect(r.ts.length).toBeGreaterThanOrEqual(11);
    expect(r.type).toBe('score');
    expect(r.lastT).toBe(r.turn);
    expect(r.lastY).toBe(r.year);
    expect(r.mine).toBe(r.final);
    expect(r.civs).toBeGreaterThan(1);
  });

  test('a same-turn sample taken before the end is replaced by the final one (retire)', async ({ page }) => {
    await boot(page);
    await play(page, 10);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      // A stale sample this turn (as an earlier score refresh would have left it).
      g.scoreHistory.push({ t: g.turn, y: g.year, s: { [pid]: 1 } });
      g.retire();
      const last = g.scoreHistory[g.scoreHistory.length - 1];
      return { n: g.scoreHistory.filter((h: any) => h.t === g.turn).length, mine: last.s[pid], final: g.victory.final.score, civs: Object.keys(last.s).length };
    });
    expect(r.n).toBe(1);
    expect(r.mine).toBe(r.final);
    expect(r.civs).toBeGreaterThan(1);
  });

  test('time-up Defeat: the chart is complete even when animation frames stall', async ({ page }) => {
    await page.addInitScript(() => ((window as unknown as W).__epochPres = true));
    await boot(page);
    await play(page, 40);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      // Make sure the player loses on score (a Defeat screen, like QA's).
      g.playerCiv.score = 0;
      const ai = g.civs.find((c: any) => c.id !== g.config.playerCivId && c.alive && !c.isBarbarian);
      if (!g.playerCiv.met.includes(ai.id)) g.playerCiv.met.push(ai.id);
      g.year = 2020;
      g.endTurn();
      // A background tab / throttled window: no animation frames at all from here on.
      w.requestAnimationFrame = (() => 0) as unknown as typeof requestAnimationFrame;
      w.__epochApp.hideOverlay?.();
      w.__epochApp.screen = 'playing';
      w.__epochApp.syncEndGameUi();
    });
    const eg = page.locator('.eg');
    await expect(eg).toBeVisible();
    await expect(page.locator('.eg h1, .eg .eg__title, .eg').first()).toContainText(/Defeat|Victory/);
    await expect(eg).toHaveAttribute('data-anim', 'done', { timeout: 7_000 });
    const c = await page.evaluate(() => {
      const svg = document.querySelector('[data-testid="eg-chart"]') as SVGSVGElement;
      const clip = svg.querySelector('clipPath rect');
      return {
        clip: clip ? Number(clip.getAttribute('width')) : 640,
        lines: [...svg.querySelectorAll('polyline')].map((p) => p.getAttribute('points')!.split(' ').length),
        dots: svg.querySelectorAll('circle.eg-chart-end').length,
      };
    });
    expect(c.clip).toBeGreaterThanOrEqual(640);
    expect(c.lines.length).toBeGreaterThan(1);
    for (const n of c.lines) expect(n).toBeGreaterThanOrEqual(15);
    expect(c.dots).toBe(c.lines.length);
  });
});
