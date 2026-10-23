import { test, expect, type Page } from '@playwright/test';

/**
 * QA (prod 0520d7b, save fgb173-end T1225):
 *  1 BUY-UNSUPPORTABLE-UNIT (Medium) — Heliopolis (size 2, no units, +0 shields under the
 *    Senate: no free units) building Alpine Troops: Buy for 900g went through with nothing
 *    that read as a warning; the unit was disbanded for upkeep the turn after it appeared.
 *  2 BOUGHT-ETA-INFINITE (Low) — once bought, the production box said "50 / 50 · ∞ turns"
 *    next to "Already bought this turn — it completes at turn end."
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page, vp = { width: 1280, height: 800 }): Promise<void> {
  await page.setViewportSize(vp);
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/**
 * The QA Heliopolis in the tiny scenario: the player's only city, size 2, 0 shields gross
 * (polluted jungle centre, two ocean tiles), building `production`, with `warriors` homed
 * Warriors standing in it, under `gov`.
 */
const heliopolis = (page: Page, o: { gov: string; production: string; warriors?: number }) =>
  page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const civ = g.civs[pid];
    civ.government = o.gov;
    civ.anarchyTurns = 0;
    civ.gold = 5000;
    for (const t of ['tactics', 'fundamentalism', 'ceremonial_burial']) if (!civ.techs.includes(t)) civ.techs.push(t);
    const city = g.cities.find((c: any) => c.civId === pid)!;
    for (const c of g.cities) if (c !== city && c.civId === pid) c.civId = -1;
    g.cities = g.cities.filter((c: any) => c.civId !== -1);
    g.units = g.units.filter((u: any) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y) && Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 3);
    Object.assign(g.map.tiles[city.y][city.x], { terrain: 'jungle', pollution: true, special: null, river: false, road: false, rail: false, improvement: null });
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (t && (dx || dy)) Object.assign(t, { terrain: 'ocean', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
      }
    city.size = 2;
    city.food = 10;
    city.worked = [{ dx: -1, dy: 1 }, { dx: 1, dy: 1 }];
    city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    city.buildings = ['palace', 'temple'];
    city.production = o.production;
    city.shields = 0;
    city.shieldCat = null;
    city.queue = [];
    city.celebrating = false;
    city.disorderTurns = 0;
    city.boughtTurn = undefined;
    city.completedTurn = undefined;
    const warriors: number[] = [];
    for (let i = 0; i < (o.warriors ?? 0); i++) {
      const u = g.spawnUnit(pid, 'warrior', city.x, city.y);
      u.homeCityId = city.id;
      warriors.push(u.id);
    }
    const plan = g.cityUpkeepPlan(city);
    return { id: city.id, name: city.name, gross: plan.gross, deficit: plan.deficit, warriors };
  }, o);

const openCity = (page: Page, id: number) => page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);

test.describe('BUY-UNSUPPORTABLE-UNIT', () => {
  test('Senate, 0 shields, no units: the city screen, the catalogue and the Buy dialog all warn first; Buy stays allowed', async ({ page }) => {
    await tiny(page);
    const c = await heliopolis(page, { gov: 'senate', production: 'alpine' });
    expect(c.gross).toBe(0);
    expect(c.deficit).toBe(0);
    const warn = `${c.name} makes 0 shields, upkeep would be 1: Alpine Troops can't be supported and will be disbanded next turn unless you work a shield tile.`;
    await openCity(page, c.id);
    // The city screen says it for the current build.
    await expect(page.getByTestId('prod-support-warn')).toHaveText(`⚠ ${warn}`);
    // The catalogue flags the unit, the reason in its tooltip.
    const flag = page.getByTestId('prod-support-flag-alpine');
    await expect(flag).toContainText("Can't support");
    await expect(flag).toHaveAttribute('title', warn);
    // Buy: the warning leads the dialog (before the price), in danger styling.
    await page.getByTestId('btn-hurry').click();
    const dlg = page.getByTestId('buy-confirm');
    await expect(dlg).toBeVisible();
    await expect(dlg.getByTestId('buy-upkeep-warn')).toHaveText(`⚠ ${warn}`);
    const order = await page.evaluate(() => {
      const w = document.querySelector('[data-testid="buy-upkeep-warn"]')!;
      const cost = document.querySelector('[data-testid="buy-cost"]')!;
      return !!(w.compareDocumentPosition(cost) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(order).toBe(true);
    const yes = page.getByTestId('buy-confirm-yes');
    await expect(yes).toHaveClass(/btn--danger/);
    await expect(yes).toHaveText(/^Buy anyway for \d+g$/);
    await yes.click();
    const after = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((x: any) => x.id === id);
      return { bought: city.boughtTurn === g.turn, full: city.shields >= g.prodCost('alpine') };
    }, c.id);
    expect(after).toEqual({ bought: true, full: true });
  });

  test('a free unit (Fanatics under Fundamentalism) and free support (Monarchy) give no warning; an extra unit names the Warrior End Turn really disbands', async ({ page }) => {
    await tiny(page);
    // Monarchy: 3 free units per city, so the 0-shield city supports a new unit.
    let c = await heliopolis(page, { gov: 'monarchy', production: 'alpine' });
    await openCity(page, c.id);
    await expect(page.getByTestId('city-modal')).toBeVisible();
    await expect(page.getByTestId('prod-support-warn')).toHaveCount(0);
    await expect(page.getByTestId('prod-support-flag-alpine')).toHaveCount(0);
    // Fundamentalism: 10 free, all used by Warriors; Fanatics cost no shields, Alpine Troops do.
    c = await heliopolis(page, { gov: 'creed', production: 'alpine', warriors: 10 });
    expect(c.deficit).toBe(0);
    const alpineWarn = `${c.name} makes 0 shields, upkeep would be 1 (11 units incl. the new Alpine Troops, 10 free under Fundamentalism): with the new Alpine Troops, Warrior can't be supported and will be disbanded next turn unless you work a shield tile.`;
    await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
    await openCity(page, c.id);
    await expect(page.getByTestId('prod-support-warn')).toHaveText(`⚠ ${alpineWarn}`);
    await expect(page.getByTestId('prod-support-flag-alpine')).toHaveAttribute('title', alpineWarn);
    await expect(page.getByTestId('prod-support-flag-fanatics')).toHaveCount(0);
    const w = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((x: any) => x.id === id);
      return { fanatics: g.unitSupportWarning(city, 'fanatics'), alpine: g.unitSupportWarning(city, 'alpine') };
    }, c.id);
    expect(w).toEqual({ fanatics: '', alpine: alpineWarn });
    // End Turn does exactly that: the bought Alpine Troops appear, then one Warrior goes.
    const r = await page.evaluate((c) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((x: any) => x.id === c.id);
      g.hurryProduction(city.id);
      g.processCity(city);
      const alpine = g.units.find((u: any) => u.typeId === 'alpine' && u.homeCityId === city.id);
      g.processCity(city);
      return {
        alpineAlive: !!alpine && g.units.includes(alpine),
        warriorsLeft: g.units.filter((u: any) => c.warriors.includes(u.id)).length,
      };
    }, c);
    expect(r).toEqual({ alpineAlive: true, warriorsLeft: 9 });
  });
});

test.describe('BUY-UNSUPPORTABLE-UNIT copy', () => {
  test('a 1-shield city reads "makes 1 shield" (the #93 plural helper), not "1 shields"', async ({ page }) => {
    await tiny(page);
    const c = await heliopolis(page, { gov: 'senate', production: 'alpine', warriors: 1 });
    const r = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((x: any) => x.id === id);
      Object.assign(g.map.tiles[city.y + 1][city.x - 1], { terrain: 'plains' });
      return { gross: g.cityUpkeepPlan(city).gross, warn: g.unitSupportWarning(city, 'alpine') };
    }, c.id);
    expect(r.gross).toBe(1);
    expect(r.warn).toContain(`${c.name} makes 1 shield, upkeep would be 2:`);
  });
});

test.describe('BUY-UNSUPPORTABLE-UNIT (phone, touch)', () => {
  test.use({ hasTouch: true });
  test('the 8 s armed Buy carries the warning: danger button and a danger hint toast', async ({ page }) => {
    await tiny(page, { width: 390, height: 844 });
    const c = await heliopolis(page, { gov: 'senate', production: 'alpine' });
    await openCity(page, c.id);
    const buy = page.getByTestId('btn-hurry');
    await buy.scrollIntoViewIfNeeded();
    await buy.tap();
    await expect(buy).toHaveClass(/armed-danger/);
    await expect(page.getByTestId('prod-support-warn')).toBeVisible();
    await expect(buy).toContainText(/^⚠ Confirm\? \(\d+s\)/);
    const toast = page.getByTestId('ui-toast');
    await expect(toast).toHaveClass(/ui-toast--danger/);
    await expect(toast).toContainText(`⚠ ${c.name} makes 0 shields, upkeep would be 1: Alpine Troops can't be supported`);
    await buy.tap();
    await expect(page.getByTestId('prod-turns')).toHaveText('next turn');
  });
});

test.describe('BOUGHT-ETA-INFINITE', () => {
  for (const prod of ['alpine', 'barracks'] as const) {
    test(`after buying ${prod} at 0 shields/turn every ETA says next turn, not ∞`, async ({ page }) => {
      await tiny(page);
      const c = await heliopolis(page, { gov: 'monarchy', production: prod });
      const msg = await page.evaluate((id) => (window as unknown as W).__epochGame.hurryProduction(id), c.id);
      expect(msg).toMatch(/^Bought: /);
      await openCity(page, c.id);
      const box = page.getByTestId('yield-shields');
      await expect(box).toContainText('next turn');
      await expect(box).not.toContainText('∞');
      await expect(page.getByTestId('city-actions')).toContainText('Already bought this turn');
      if (prod === 'barracks') await page.getByTestId('prod-tabs').getByRole('button', { name: 'Buildings' }).click();
      await expect(page.getByTestId(`prod-eta-${prod}`)).toHaveText('next turn');
      // The city list.
      await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
      await page.getByTestId('btn-advisors').click();
      await page.getByTestId('advisor-tab-cities').click();
      const row = page.getByTestId('city-list-row').filter({ hasText: c.name });
      await expect(page.getByTestId(`city-done-${c.id}`)).toHaveText('next turn');
    });
  }
});

test.describe('END-TURN-RAF-VIOLATION', () => {
  test('with Moments on, End Turn runs as its own task after "Waiting…" paints, not inside an animation frame', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as W & { __epochMoments?: string; __inRaf?: number };
      w.__epochMoments = 'brief';
      w.__inRaf = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb: FrameRequestCallback) =>
        raf((t) => {
          w.__inRaf!++;
          try {
            cb(t);
          } finally {
            w.__inRaf!--;
          }
        });
    });
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W & { __inRaf?: number; __endTurnInRaf?: boolean[] };
      const g = w.__epochGame;
      w.__endTurnInRaf = [];
      const end = g.endTurn.bind(g);
      g.endTurn = (...a: unknown[]) => {
        w.__endTurnInRaf!.push((w.__inRaf ?? 0) > 0);
        return end(...a);
      };
      w.__epochApp.hideOverlay();
      w.__epochApp.doEndTurn();
    });
    await expect.poll(() => page.evaluate(() => (window as unknown as W & { __endTurnInRaf?: boolean[] }).__endTurnInRaf?.length ?? 0)).toBe(1);
    expect(await page.evaluate(() => (window as unknown as W & { __endTurnInRaf?: boolean[] }).__endTurnInRaf)).toEqual([false]);
  });
});
