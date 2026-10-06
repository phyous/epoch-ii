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
    await expect(toast).toContainText('Disband cancelled', { timeout: 6000 });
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
    return { name: c.name, warn: app.foresightWarnings().map((x: any) => x.text), id: c.id };
  }, o);
}

test.describe('GROWTH-REPORT-STARVING-MISMATCH', () => {
  test('a size-1 city at negative food is reported as starving, not "no food surplus"', async ({ page }) => {
    await boot(page);
    const a = await starve(page, { size: 1, food: 0 });
    const line = a.warn.find((t: string) => t.startsWith(a.name));
    expect(line).toMatch(new RegExp(`^${a.name} is starving \\(-\\d+ food/turn\\): at size 1 it does not shrink, but it cannot grow\\.$`));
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
    expect(r.warn).toContain(`${r.name} is starving (${r.net} food/turn): it will shrink in 3 turns.`);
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
