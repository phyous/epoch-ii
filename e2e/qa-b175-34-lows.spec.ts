import { test, expect, type Page } from '@playwright/test';
import { asMainGame } from './b176-helpers';

/**
 * QA on #116 (b175-34 / b175-prearrival-T428), the Lows folded into BLOCKED-TILE-NO-FALLBACK:
 *  - HOF-STALE-ON-REPLAY: the same game ending again (an earlier save replayed) kept its old
 *    Hall of Fame row (131 / 25%) next to the new final score (129 / 24%).
 *  - SPACE-LOSS-CITIES-LINE-MISSING: "Your N cities still stand" lived only in the sidebar's
 *    orders panel, under the end screen — never seen.
 *  - 390 polish: city name clipped ('NOTTINGH…'), the grid clipped to a strip and the tile
 *    card over it; celebrating names pale yellow on cream and 'Engineers lost in…' clipped on
 *    the Advisors cards; the year ribbon over the turn report's header; the postgame score
 *    lines without their explanations and the fixed dock over the milestones; no way to end
 *    the turn from the phone menu while a unit waits (desktop has End Turn Now, Ctrl+N).
 */
type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string };
const PHONE = { width: 390, height: 844 };
type Box = { left: number; right: number; top: number; bottom: number };
const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const rect = (page: Page, sel: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  }, sel);

async function boot(page: Page, vp?: { width: number; height: number }, moments?: string): Promise<void> {
  if (vp) await page.setViewportSize(vp);
  await page.addInitScript((m) => {
    if (m) (window as unknown as W).__epochMoments = m;
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  }, moments ?? '');
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

test.describe('HOF-STALE-ON-REPLAY', () => {
  test('the same game ending again replaces its Hall of Fame row with the new result', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showRetire());
    await page.getByTestId('retire-yes').click();
    await expect(page.getByTestId('hof-new')).toBeVisible();
    // The first ending scored higher (QA: 131 / 25%); the replay ends lower (129 / 24%).
    const final = await page.evaluate(() => {
      const w = window as unknown as W;
      const key = 'epoch2.hallOfFame.v1';
      const list = JSON.parse(localStorage.getItem(key) ?? '[]');
      const me = w.__epochApp.hallEntry(w.__epochGame);
      const row = list.find((e: any) => e.id === me.id);
      row.score = me.score + 2;
      row.rating = me.rating + 1;
      localStorage.setItem(key, JSON.stringify(list));
      w.__epochApp.showEndScreen();
      return { score: me.score, rating: me.rating, id: me.id };
    });
    const cur = page.locator('.hof-current');
    await expect(cur).toHaveCount(1);
    await expect(page.getByTestId('end-final-score')).toHaveText(String(final.score));
    await expect(cur.locator('td').nth(3)).toHaveText(String(final.score));
    await expect(cur.locator('td').nth(2)).toContainText(`${final.rating}%`);
    const stored = await page.evaluate((id) => JSON.parse(localStorage.getItem('epoch2.hallOfFame.v1') ?? '[]').filter((e: any) => e.id === id), final.id);
    expect(stored.length).toBe(1);
    expect(stored[0].score).toBe(final.score);
  });
});

test.describe('SPACE-LOSS-CITIES-LINE-MISSING', () => {
  for (const vp of [undefined, PHONE]) {
    test(`a lost space race says the cities still stand on the end screen (${vp ? '390' : 'desktop'})`, async ({ page }) => {
      await boot(page, vp);
      const n = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const pid = g.config.playerCivId;
        const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
        g.updateCivScores();
        g.victory = { type: 'science', winnerCivId: rival.id, message: 'A colony ship reached the Far Star.' };
        g.finalScore();
        w.__epochApp.showEndScreen();
        return g.cities.filter((c: any) => c.civId === pid).length as number;
      });
      await expect(page.getByTestId('defeat-screen')).toBeVisible();
      await expect(page.getByTestId('victory-message')).toContainText('The space race is lost.');
      const line = page.getByTestId('defeat-cities');
      await expect(line).toBeVisible();
      await expect(line).toHaveText(n === 1 ? 'Your 1 city still stands.' : `Your ${n} cities still stand.`);
    });
  }
});

test.describe('390 polish', () => {
  test('city screen: the whole name, the whole grid, and the tile card below the grid', async ({ page }) => {
    await boot(page, PHONE);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.name = 'Nottingham';
      w.__epochApp.openCityById(c.id);
      return c.id;
    });
    expect(id).toBeGreaterThanOrEqual(0);
    const title = page.locator('.city-head .city-title');
    await expect(title).toHaveText('Nottingham');
    expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const grid = (await rect(page, '[data-testid="city-radius"] .cg-stage'))!;
    expect(grid.left).toBeGreaterThanOrEqual(0);
    expect(grid.right).toBeLessThanOrEqual(PHONE.width);
    await page.locator('[data-testid="worked-tile"][data-state="worked"]').first().click();
    const card = page.getByTestId('city-tile-detail');
    await expect(card).toBeVisible();
    // The card may scroll into view; measure both once they have settled.
    await expect
      .poll(async () => {
        const c = (await rect(page, '[data-testid="city-tile-detail"]'))!;
        const g = (await rect(page, '[data-testid="city-radius"] .cg-stage'))!;
        return overlaps(c, g) ? JSON.stringify({ c, g }) : 'apart';
      })
      .toBe('apart');
    const c = (await rect(page, '[data-testid="city-tile-detail"]'))!;
    expect(c.left).toBeGreaterThanOrEqual(0);
    expect(c.right).toBeLessThanOrEqual(PHONE.width);
  });

  test('Advisors city cards: a celebrating name is readable and "Engineers lost in…" is whole', async ({ page }) => {
    await boot(page, PHONE);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      const e = g.spawnUnit(g.config.playerCivId, 'engineers', c.x, c.y);
      e.homeCityId = c.id;
      c.food = 1;
      c.worked = [];
      c.specialists = { entertainer: c.size, taxman: 0, scientist: 0 };
      c.celebrating = true;
      w.__epochApp.showAdvisors('cities');
    });
    const row = page.getByTestId('city-list-row').first();
    await expect(row).toBeVisible();
    const contrast = await row.evaluate((tr) => {
      const name = tr.querySelector('.c-name strong') as HTMLElement;
      const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
      };
      let el: HTMLElement | null = tr as HTMLElement;
      let bg = 'rgba(0, 0, 0, 0)';
      while (el && /rgba\(.*, 0\)$|transparent/.test((bg = getComputedStyle(el).backgroundColor))) el = el.parentElement;
      const a = lum(rgb(getComputedStyle(name).color));
      const b = lum(rgb(bg));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    const grow = row.locator('[data-testid^="city-grow-"]');
    await expect(grow).toContainText(/Engineers lost in \d+t/);
    expect(await grow.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });

  test('the year ribbon does not cover the turn report', async ({ page }) => {
    await boot(page, PHONE, 'full');
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
      w.__epochApp.moments.reset();
      const g = w.__epochGame;
      const a = w.__epochApp;
      const pid = g.config.playerCivId;
      if (!g.cities.some((c: any) => c.civId === pid)) g.foundCity(g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler));
      for (const c of g.cities) if (c.civId === pid) c.production = 'warrior';
      if (!g.playerCiv.researching) g.playerCiv.researching = 'alphabet';
      for (const u of g.units.filter((x: any) => x.civId === pid)) u.movesLeft = 0;
      g.playerProductionIdleQueue = [];
      g.pendingPrompts = [];
      g.pendingDiplomacy = [];
      a.productionPickerGate = false;
      a.sciencePickerGate = false;
      a.hideOverlay();
      a.screen = 'playing';
      g.screen = 'playing';
      a.updateHUD();
      a.doEndTurn();
    });
    await expect(page.getByTestId('turn-report')).toBeVisible();
    // REPORT-TITLE-OVERLAP (b191): the ribbon now leaves once the report shows; if it is
    // still up it must not cover the report.
    if (!(await page.getByTestId('year-ribbon').count())) return;
    const r = (await rect(page, '[data-testid="year-ribbon"]'))!;
    const t = (await rect(page, '[data-testid="turn-report"]'))!;
    expect(overlaps(r, t), JSON.stringify({ r, t })).toBe(false);
  });

  test('postgame: each score line keeps its explanation, and the buttons never cover the milestones', async ({ page }) => {
    await boot(page, PHONE);
    await page.evaluate(() => (window as unknown as W).__epochApp.showRetire());
    await page.getByTestId('retire-yes').click();
    await expect(page.locator('.eg')).toHaveAttribute('data-anim', 'done', { timeout: 20_000 });
    const detail = page.locator('[data-testid="end-score-details"] [data-testid="score-row-citizens"] .score-detail');
    await detail.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect(detail).toBeVisible();
    await expect(detail).toContainText(/happy/);
    for (const block of ['center', 'end'] as const) {
      await page.locator('.eg__timeline').evaluate((el, block) => el.scrollIntoView({ block }), block);
      const m = (await rect(page, '.eg__timeline'))!;
      const d = (await rect(page, '.eg__dock'))!;
      expect(overlaps(m, d), JSON.stringify({ m, d, block })).toBe(false);
    }
    await page.getByTestId('btn-continue-playing').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('btn-continue-playing')).toBeInViewport();
  });

  test('phone menu: End Turn Now ends the turn while a unit still waits (as desktop’s Ctrl+N)', async ({ page }) => {
    await boot(page, PHONE);
    const t0 = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const a = w.__epochApp;
      a.hideOverlay();
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      const u = g.spawnUnit(g.config.playerCivId, 'warrior', c.x, c.y);
      u.fortified = false;
      u.movesLeft = 1;
      a.updateHUD();
      return g.turn as number;
    });
    await page.getByTestId('btn-menu').click();
    // "End Turn" keeps desktop's behaviour (the next unit waiting for orders first) ...
    await expect(page.getByTestId('menu-endturn')).toBeVisible();
    // ... and "End Turn Now" ends it, as on desktop.
    const now = page.getByTestId('menu-endturn-now');
    await expect(now).toBeVisible();
    await now.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(t0 + 1);
  });
});

/**
 * QA on #117 / #118 (pr117-118-notes.md):
 *  - LOAD-ERROR-OFFSCREEN: the load-failure message sat at the top of the scrolled list.
 *  - CONQUEST-BREAKDOWN-USED-INSTEAD-HIDDEN-390 and the 'Score 330' chip.
 *  - METER-HINT-NEARLY-FULL-WHEN-FULL, NAMED-SAVE-EVICTS-AUTOSAVE-SILENTLY.
 *  - MILESTONE-SCIENCE-VICTORY-ON-DEFEAT.
 */
test.describe('QA #117 / #118 leftovers', () => {
  for (const vp of [{ width: 1280, height: 800 }, PHONE]) {
    test(`a damaged save low in the Load list says why next to its row, in view (${vp.width})`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.addInitScript(() => {
        if (sessionStorage.getItem('leo-seeded')) return;
        sessionStorage.setItem('leo-seeded', '1');
        localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
        localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
        const meta = { kind: 'named', civId: 0, civName: 'Romans', leader: 'Caesar', turn: 300, year: 1500, mapSize: 'classic_normal', size: 10 };
        const idx: Record<string, unknown> = {};
        for (let i = 0; i < 12; i++) {
          const key = `epoch-ii-named-17000000000${String(i).padStart(2, '0')}`;
          localStorage.setItem(key, 'DF1:zz:garbage');
          idx[key] = { ...meta, key, name: i === 0 ? 'Damaged oldest' : `Save ${i}`, date: 1700000000000 + i * 1000 };
        }
        localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
      });
      await page.goto('/');
      await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('btn-title-load').click();
      const key = 'epoch-ii-named-1700000000000';
      await page.getByTestId(`load-${key}`).click();
      const err = page.getByTestId('load-error');
      await expect(err).toHaveCount(1);
      await expect(err).toHaveText(/This save can’t be opened/);
      await expect(err).toBeInViewport();
      // It is the damaged save's own row that says so.
      await expect(page.getByTestId(`save-row-${key}`).getByTestId('load-error')).toHaveCount(1);
    });
  }

  test('conquest: the replaced lines are marked at 390, a note says why, and the chip is the final score', async ({ page }) => {
    await boot(page, PHONE);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.updateCivScores();
      g.victory = { type: 'conquest', winnerCivId: g.config.playerCivId, message: 'You have conquered the world!' };
      g.finalScore();
      w.__epochApp.showEndScreen();
    });
    await expect(page.getByTestId('victory-screen')).toBeVisible();
    const table = page.locator('[data-testid="end-score-details"] [data-testid="score-table"]');
    await expect(table.getByTestId('score-row-conquest')).toBeVisible();
    const total = await page.getByTestId('end-final-score').textContent();
    await expect(table.getByTestId('score-total')).toHaveText(total!);
    await expect(table.getByTestId('score-row-conquest').locator('.score-pts')).toHaveText(total!);
    // The base lines read as replaced, not added (struck through), at 390.
    const deco = await table.getByTestId('score-row-citizens').locator('.score-pts').evaluate((el) => getComputedStyle(el).textDecorationLine);
    expect(deco).toContain('line-through');
    const note = page.getByTestId('score-conquest-note');
    await note.scrollIntoViewIfNeeded();
    await expect(note).toBeVisible();
    await expect(note).toContainText(new RegExp(`World conquest scores ${total} instead of the lines above \\(-?\\d+\\); they are not added together\\.`));
    await expect(page.getByTestId('end-stat-score')).toHaveText(`Score ${total}`);
  });

  test('a full store: named saves say when an autosave made room, never take the newest, and the meter says Full', async ({ page }) => {
    await boot(page);
    await asMainGame(page);
    const fill = (leave: number) =>
      page.evaluate((leave) => {
        localStorage.removeItem('epoch-ii-test-rest');
        let lo = 0;
        let hi = 6_000_000;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          try {
            localStorage.setItem('epoch-ii-test-rest', 'x'.repeat(mid));
            lo = mid;
          } catch {
            hi = mid - 1;
          }
        }
        localStorage.setItem('epoch-ii-test-rest', 'x'.repeat(Math.max(0, lo - leave)));
      }, leave);
    const autos = () => page.evaluate(() => ['epoch-ii-auto-0', 'epoch-ii-auto-1', 'epoch-ii-auto-2'].filter((k) => localStorage.getItem(k) !== null));
    await page.evaluate(async () => {
      const w = window as unknown as W;
      w.__epochApp.runAutosave(); // auto-0
      await new Promise((r) => setTimeout(r, 20));
      w.__epochApp.runAutosave(); // auto-1 (newest)
    });
    expect(await autos()).toEqual(['epoch-ii-auto-0', 'epoch-ii-auto-1']);
    await fill(200);
    await page.keyboard.press('Control+s');
    const input = page.getByTestId('save-name-input');
    await input.fill('First');
    await page.getByTestId('save-named-btn').click();
    await expect(page.getByTestId('ui-toast')).toContainText('Saved “First” — storage was full, so an old autosave was removed.');
    expect(await autos()).toEqual(['epoch-ii-auto-1']);
    // Only the newest autosave is left: a named save does not take it.
    await fill(200);
    await input.fill('Second');
    await page.getByTestId('save-named-btn').click();
    // QA on #120: the error says why the remaining autosave was not used to make room.
    await expect(page.getByTestId('save-error')).toContainText('Storage is full — delete a save slot to make room. Your newest autosave is kept on purpose, so there is always one to go back to.');
    expect(await autos()).toEqual(['epoch-ii-auto-1']);
    await expect(page.getByTestId('save-storage-hint')).toHaveText(/^Full: /);
    await page.evaluate(() => localStorage.removeItem('epoch-ii-test-rest'));
  });

  test('a rival’s colony ship: the milestone names the winner and is not our Science Victory', async ({ page }) => {
    await boot(page);
    const rival = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId !== pid && c.civId !== 19);
      if (!cap.buildings.includes('palace')) cap.buildings.push('palace');
      const civ = g.civs[cap.civId];
      civ.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn - 5, arrivalTurn: g.turn + 1, successAtLaunch: 1, launchCityId: cap.id };
      if (!g.playerCiv.met.includes(civ.id)) g.playerCiv.met.push(civ.id);
      w.__epochApp.hideOverlay();
      for (const u of g.units.filter((x: any) => x.civId === pid)) u.movesLeft = 0;
      w.__epochApp.doEndTurnNow();
      return civ.id as number;
    });
    await expect(page.getByTestId('defeat-screen')).toBeVisible({ timeout: 60_000 });
    const tl = page.locator('.eg__timeline');
    await expect(tl).not.toContainText('Science Victory');
    await expect(tl).toContainText(/colony ship reached the Far Star — the \S+ won the space race\./);
    expect(rival).toBeGreaterThan(0);
  });
});
