import { test, expect, type Page } from '@playwright/test';

/**
 * DISBAND-HINT-TOAST-SHORT — the 'Disband again…' hint stays up for the whole arm window.
 * GROWTH-REPORT-STARVING-MISMATCH — the turn report's starving line uses the city's real
 *   net food (as the city list) and says when the city shrinks.
 * CLIMATE-WARNING-LOG-TRIMMED — the 60% climate warning stays in Advisors → Log.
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

test.describe('DISBAND-HINT-TOAST-SHORT', () => {
  test.describe.configure({ timeout: 60_000 });
  test('the arm hint is still visible 5 s in, and goes when the arm lapses', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === pid);
      const u = g.spawnUnit(pid, 'warrior', city.x, city.y);
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      w.__epochApp.focusPlayShell?.();
    });
    await page.keyboard.press('Shift+D');
    const toast = page.getByTestId('ui-toast');
    await expect(toast).toContainText('Disband again');
    await page.waitForTimeout(5000);
    // Checked once, right now (no auto-wait): 5 s in, the hint is on screen.
    expect(await toast.isVisible()).toBe(true);
    expect(await toast.textContent()).toContain('Disband again');
    // Lapse: replaced by the cancel toast.
    await expect(toast).toContainText('Disband cancelled', { timeout: 10_000 });
  });
});

/** The player's first city, starving on glacier: `size`, granary `food`, optional Settler. */
async function starve(page: Page, o: { size: number; food: number }) {
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const app = w.__epochApp;
    app.hideOverlay();
    const p = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === p);
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const t = g.map.tiles[c.y + dy]?.[c.x + dx];
        if (t) Object.assign(t, { terrain: 'glacier', river: false, improvement: null, special: null });
      }
    g.units = g.units.filter((u: any) => !(u.homeCityId === c.id && g.getUnitType(u.typeId).settler));
    c.size = o.size;
    c.food = o.food;
    c.celebrating = false;
    c.worked = [];
    c.specialists = { entertainer: o.size, taxman: 0, scientist: 0 };
    // SIZE1-STARVING-FALSE: a size-1 city's stall is told the turn it starts (fresh).
    g.newlyStarving.add(c.id);
    return { name: c.name, warn: app.foresightWarnings().map((x: any) => x.text), id: c.id };
  }, o);
}

test.describe('GROWTH-REPORT-STARVING-MISMATCH', () => {
  test('a size-1 city at negative food is reported as starving, not "no food surplus"', async ({ page }) => {
    await boot(page);
    const a = await starve(page, { size: 1, food: 0 });
    const line = a.warn.find((t: string) => t.startsWith(a.name));
    expect(line).toMatch(new RegExp(`^${a.name} cannot grow \\(-\\d+ food/turn\\): (?:no layout feeds it|Auto-assign can feed it|its \\w+ tile to the [a-z-]+ is worked by \\w+(?:, but Auto-assign can feed it)?) — at size 1 it does not shrink\\.$`));
    expect(a.warn.join(' | ')).not.toContain('no food surplus');
  });

  test('a bigger city with food in the box says when it shrinks', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      app.hideOverlay();
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const t = g.map.tiles[c.y + dy]?.[c.x + dx];
          if (t) Object.assign(t, { terrain: 'glacier', river: false, improvement: null, special: null });
        }
      g.units = g.units.filter((u: any) => !(u.homeCityId === c.id && g.getUnitType(u.typeId).settler));
      c.size = 3;
      c.celebrating = false;
      c.worked = [];
      c.specialists = { entertainer: 3, taxman: 0, scientist: 0 };
      c.food = 0;
      const net0 = app.foresightWarnings().find((x: any) => x.text.startsWith(c.name))?.text ?? '';
      const net = Number(/\((-\d+) food\/turn\)/.exec(net0)?.[1] ?? 'NaN');
      // Enough in the box for exactly 2 more turns, then it runs out on the 3rd.
      c.food = -net * 2;
      const warn = app.foresightWarnings().map((x: any) => x.text);
      // The engine agrees: two turns keep the size, the third shrinks it.
      const sizes: number[] = [];
      for (let i = 0; i < 3; i++) {
        g.processCity(c);
        sizes.push(c.size);
      }
      return { name: c.name, net, warn, sizes };
    });
    expect(r.net).toBeLessThan(0);
    // LENDER-CITY-STARVES: the warning names its cause between the head and the tail.
    expect(r.warn.find((t: string) => t.startsWith(`${r.name} is starving (${r.net} food/turn): `))).toMatch(/: (?:no layout feeds it|Auto-assign can feed it) — it will shrink in 3 turns\.$/);
    expect(r.sizes).toEqual([3, 3, 2]);
  });
});

test.describe('CLIMATE-WARNING-LOG-TRIMMED', () => {
  test('the climate warning survives 150 later routine log lines', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      g.logWorld('Climate scientists warn of global warming: 40 polluted tiles. Clean them up!', 'pollution');
      for (let i = 0; i < 150; i++) g.log(`Routine city note ${i}.`, 'city');
      return g.logEntries.some((e: any) => e.text.startsWith('Climate scientists warn'));
    });
    expect(r).toBe(true);
    await page.evaluate(() => {
      const app = (window as unknown as W).__epochApp;
      app.logFilter = 'all';
      app.showAdvisors('log');
    });
    await expect(page.getByTestId('log-view')).toContainText('Climate scientists warn of global warming');
  });
});

/** Pollute a clean land tile 1 from the city of `which` during the next End Turn. */
async function polluteDuringEndTurn(page: Page, which: 'mine' | 'rival', withLog: boolean) {
  return page.evaluate(
    ({ which, withLog }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const pid = g.config.playerCivId;
      const c = g.cities.find((x: any) => (which === 'mine' ? x.civId === pid : x.civId !== pid && x.civId !== 19));
      let t: any = null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const cand = g.map.tiles[c.y + dy]?.[c.x + dx];
        if (cand && cand.terrain !== 'ocean' && !cand.pollution) {
          t = cand;
          break;
        }
      }
      if (which === 'rival') {
        // Keep it away from our cities.
        for (const m of g.cities.filter((x: any) => x.civId === pid)) if (Math.max(Math.abs(m.x - t.x), Math.abs(m.y - t.y)) <= 2) return null;
      }
      const orig = g.endTurn.bind(g);
      g.endTurn = () => {
        const r = orig();
        t.pollution = true;
        if (withLog) g.log(`Pollution near ${c.name}.`, 'pollution', null, which === 'mine' ? undefined : [c.civId]);
        delete g.endTurn;
        return r;
      };
      w.__epochApp.doEndTurn();
      return c.name as string;
    },
    { which, withLog }
  );
}

test.describe('QUIET-YEAR-WITH-POLLUTION', () => {
  test('new pollution near our city is a report item with a hint, not a quiet year', async ({ page }) => {
    await boot(page);
    const name = await polluteDuringEndTurn(page, 'mine', false);
    await expect(page.getByTestId('turn-report')).toBeVisible();
    await expect(page.getByTestId('turn-report-quiet')).toHaveCount(0);
    const item = page.locator('[data-testid="turn-report"] .turn-report-text', { hasText: `Pollution appeared near ${name}.` });
    await expect(item).toHaveCount(1);
    await expect(item).toContainText('Settlers or Engineers clean them (p)');
    await expect(page.locator('[data-testid="notif"]', { hasText: `Pollution appeared near ${name}` }).first()).toBeAttached();
  });

  test("with the engine's log line too it is listed once", async ({ page }) => {
    await boot(page);
    const name = await polluteDuringEndTurn(page, 'mine', true);
    await expect(page.getByTestId('turn-report')).toBeVisible();
    const texts = await page.locator('[data-testid="turn-report"] .turn-report-text').allTextContents();
    expect(texts.filter((t) => t.includes(`Pollution appeared near ${name}.`)).length).toBe(1);
    expect(texts.some((t) => t === `Pollution near ${name}.`)).toBe(false);
  });

  test('rival-only pollution stays out of the report', async ({ page }) => {
    await boot(page);
    const name = await polluteDuringEndTurn(page, 'rival', true);
    test.skip(!name, 'rival city too close to ours in this map');
    await expect(page.getByTestId('turn-report')).toBeVisible();
    const texts = await page.locator('[data-testid="turn-report"] .turn-report-text').allTextContents();
    expect(texts.join(' | ')).not.toContain('Pollution');
  });
});

test.describe('BUY-CONFIRM-WINDOW-SHORT (phone)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test.describe.configure({ timeout: 60_000 });

  const openBuy = (page: Page) =>
    page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
      const imp = ['library', 'temple', 'granary', 'barracks', 'marketplace', 'city_walls'].find((id) => !city.buildings.includes(id) && g.cityCanProduce(city, id))!;
      g.setProduction(city.id, imp);
      city.shields = 0;
      city.boughtTurn = undefined;
      city.completedTurn = undefined;
      g.playerCiv.gold = 5000;
      w.__epochApp.openCityById(city.id);
      return city.id;
    });
  const gold = (page: Page) => page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.gold as number);

  test('the armed Buy counts down from 12 s (b229), the hint lasts, and a tap 5 s later still buys', async ({ page }) => {
    await boot(page);
    await openBuy(page);
    const buy = page.getByTestId('btn-hurry');
    await buy.scrollIntoViewIfNeeded();
    await buy.tap();
    await expect(buy).toContainText(/Confirm\? \(12s\) · \d+ gold/);
    const toast = page.getByTestId('ui-toast');
    await expect(toast).toContainText('Tap Buy again within 12 s');
    const g0 = await gold(page);
    await page.waitForTimeout(5000);
    expect(await toast.isVisible()).toBe(true);
    expect(await buy.textContent()).toMatch(/Confirm\? \([5-7]s\)/);
    expect(await gold(page)).toBe(g0);
    await buy.tap();
    await expect.poll(() => gold(page)).toBeLessThan(g0);
  });

  test('when the window lapses the button reverts visibly and nothing is bought', async ({ page }) => {
    await boot(page);
    await openBuy(page);
    const buy = page.getByTestId('btn-hurry');
    await buy.scrollIntoViewIfNeeded();
    const g0 = await gold(page);
    await buy.tap();
    await expect(buy).toContainText('Confirm?');
    await expect(page.getByTestId('ui-toast')).toContainText('Purchase not made', { timeout: 15_000 });
    await expect(buy).not.toContainText('Confirm?');
    await expect(buy).not.toHaveClass(/armed/);
    expect(await gold(page)).toBe(g0);
  });
});
