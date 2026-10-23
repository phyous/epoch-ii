import { test, expect, type Page } from '@playwright/test';

type W = { __epochGame: any; __epochApp: any };

async function tiny(page: Page, size = { width: 1280, height: 800 }) {
  await page.setViewportSize(size);
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

const LONG = [
  'Settler Goto blocked near Tenochtitlan: Settler cannot cross water without a ship.',
  'Too close to Bangalore to found a city (cities must be at least 2 tiles apart).',
  'Rome switched from Settler to Library: a change of category keeps 0 of 1 shields (1 lost).',
  'Settler arrived at destination. Too close to Bangalore to found a city (cities must be at least 2 tiles apart).',
  'Settler ordered to Goto near Rome. Too close to Rome to found a city there.',
];

test.describe('b194 lows', () => {
  test('TOAST-TRUNCATED: desktop notices wrap whole, never cut, and stay clear of Next Unit at 1024', async ({ page }) => {
    await tiny(page, { width: 1024, height: 640 });
    const r = await page.evaluate((texts) => {
      const a = (window as unknown as W).__epochApp;
      a.hideOverlay?.();
      texts.forEach((t, i) => a.notifs.push({ id: `long${i}`, kind: 'info', text: t }));
      a.notifs.render(true);
      const els = [...document.querySelectorAll<HTMLElement>('[data-testid="notif-text"]')];
      const disc = document.querySelector('.hud2 .next-disc')!.getBoundingClientRect();
      const stack = document.querySelector('.hud2 .notif-stack')!.getBoundingClientRect();
      return {
        clipped: els.filter((e) => e.scrollWidth > e.clientWidth + 1 || getComputedStyle(e).whiteSpace === 'nowrap').map((e) => e.textContent),
        shown: els.map((e) => e.textContent),
        more: document.querySelector('[data-testid="notif-more"]')?.textContent ?? '',
        overlap: stack.bottom > disc.top && stack.left < disc.right && stack.right > disc.left,
      };
    }, LONG);
    expect(r.clipped).toEqual([]);
    for (const t of r.shown) expect(LONG.concat(r.shown)).toContain(t);
    expect(r.overlap, JSON.stringify(r)).toBe(false);
    // Folded notices are counted, not lost.
    if (r.shown.length < LONG.length + 1) expect(r.more).toMatch(/^\+\d+$/);
  });

  test('SETTLER-DEFAULT-REPEAT: Settlers and Engineers default to Ask, other units to Repeat; stored choices stand', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      localStorage.removeItem('epoch-ii-prefs');
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
      delete city.autoProd;
      const out: Record<string, string> = {
        settler: app.cityAutoProd(city, 'settler'),
        engineers: app.cityAutoProd(city, 'engineers'),
        warrior: app.cityAutoProd(city, 'warrior'),
      };
      city.production = 'settler';
      out.cityScreen = app.cityAutoProd(city);
      city.autoProd = 'repeat';
      out.stored = app.cityAutoProd(city, 'settler');
      // Re-picking the Settler just finished must not store Repeat for it.
      delete city.autoProd;
      city.production = null;
      city.lastBuilt = 'settler';
      if (city.size < 2) city.size = 2;
      g.setProduction(city.id, 'settler');
      out.afterRepick = String(city.autoProd ?? 'unset');
      // A finished Settler with no stored choice waits for the player.
      city.production = null;
      g.playerProductionIdleQueue = [{ cityId: city.id, finishedId: 'settler', finishedName: 'Settler' }];
      app.autoChooseProduction();
      out.autoPicked = String(city.production ?? 'none');
      return out;
    });
    expect(r).toEqual({ settler: 'ask', engineers: 'ask', warrior: 'repeat', cityScreen: 'ask', stored: 'repeat', afterRepick: 'unset', autoPicked: 'none' });
  });

  test('SCIENCE-ADVISOR-SAME-LABEL: equal Civ II costs are explained once and labelled as beakers', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const app = (window as unknown as W).__epochApp;
      app.hideOverlay?.();
      app.showSciencePicker();
    });
    const picker = page.getByTestId('science-picker');
    await expect(picker).toBeVisible();
    const metas = await picker.locator('.science-pick-meta').allTextContents();
    expect(metas.length).toBeGreaterThan(1);
    const costs = new Set(metas.map((m) => m.split('·')[0]!.trim()));
    expect(costs.size).toBe(1);
    expect([...costs][0]).toMatch(/^\d+ beakers$/);
    await expect(page.getByTestId('science-pick-cost-note')).toContainText('the price depends on how many advances we know');
  });

  test('ANARCHY-MSGS-SAME-TURN: a one-turn anarchy says so when it starts and when order returns', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      if (!civ.techs.includes('monarchy')) civ.techs.push('monarchy');
      civ.government = 'autocracy';
      civ.anarchyTurns = 0;
      g.turn = 40; // an Oedo year: Civ II ends this revolution after one turn
      g.changeGovernment('monarchy');
      const start = g.logEntries.map((e: any) => e.text).filter((t: string) => /Revolution!/.test(t)).pop();
      const turns = civ.anarchyTurns;
      g.endTurn();
      const end = g.logEntries.map((e: any) => e.text).filter((t: string) => /Order restored/.test(t)).pop();
      return { start, end, turns, gov: civ.government };
    });
    expect(r.turns).toBe(1);
    expect(r.start).toMatch(/Monarchy after one turn of anarchy, it takes effect next turn/);
    expect(r.end).toMatch(/Order restored after 1 turn of anarchy: now under Monarchy/);
    expect(r.gov).toBe('monarchy');
  });

  test('MONARCHY-UPKEEP: six units cost 3 shields under Monarchy, and the build warning says the 4 includes the new unit', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      civ.government = 'monarchy';
      civ.anarchyTurns = 0;
      const city = g.cities.find((c: any) => c.civId === civ.id);
      g.units = g.units.filter((u: any) => u.homeCityId !== city.id);
      for (const t of ['warrior', 'warrior', 'warrior', 'spearman', 'spearman', 'settler']) {
        const u = g.spawnUnit(civ.id, t, city.x, city.y);
        u.homeCityId = city.id;
      }
      const cost = g.citySupportCost(city).shields;
      // Rome's T71 shape: 3 shields (plains centre + one forest), the rest ocean.
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t) Object.assign(t, { terrain: dx || dy ? 'ocean' : 'plains', special: null, river: false, road: false, rail: false, improvement: null, pollution: false, mine: false });
        }
      Object.assign(g.map.tiles[city.y + 1][city.x + 1], { terrain: 'forest' });
      city.size = 1;
      city.worked = [{ dx: 1, dy: 1 }];
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.buildings = ['palace'];
      const plan = g.cityUpkeepPlan(city);
      return { cost, gross: plan.gross, warn: g.unitSupportWarning(city, 'warrior') };
    });
    expect(r.cost).toBe(3);
    expect(r.gross, JSON.stringify(r)).toBe(3);
    expect(r.warn).toMatch(/^.+ makes 3 shields, upkeep would be 4 with a new Warrior \(7 units, 3 free under Monarchy\): /);
  });
});
