import { test, expect } from '@playwright/test';
import { headless, tiny, type W } from './b176-helpers';
import { readFileSync } from 'fs';
import { loadExport } from './b204-helpers';

/** b205: a late second Save open never clobbers typed text; Goto stall counts from the best distance. */

test('SAVE-NAME-FIRST-CHAR-DROP: a second Save open landing mid-typing keeps the first letter', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page);
  await page.keyboard.press('Control+s');
  const field = page.getByTestId('save-name-input');
  await expect(field).toBeFocused();
  await page.keyboard.type('b');
  // A late or doubled open (the screen flag already moved on) re-runs Save while typing.
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    a.screen = 'map';
    a.showSaves();
  });
  await page.keyboard.type('183-1-end');
  await expect(field).toHaveValue('b183-1-end');
});

test.describe('GOTO-GIVEUP-STALL-RESETS', () => {
  function stage(same: boolean) {
    const { g, p } = headless();
    const gg = g as any;
    const s0 = g.units.find((x) => x.civId === p)!;
    const u = gg.spawnUnit(p, 'warrior', s0.x, s0.y);
    const x0 = u.x, y0 = u.y;
    const goal = { x: x0 + 3, y: y0 };
    gg.sameLandmass = () => same;
    for (let x = x0 + 1; x <= goal.x; x++) gg.map.tiles[y0][x].explored[p] = false;
    u.orders = 'goto';
    return { g, gg, u, x0, y0, goal };
  }
  // Circling a coast: the distance never beats its first best, the route shortens every other turn.
  function circle(st: ReturnType<typeof stage>, turns: number) {
    const { g, gg, u, x0, y0, goal } = st;
    const seen: number[] = [];
    let gaveUp = -1;
    for (let k = 0; k < turns && gaveUp < 0; k++) {
      g.turn++;
      u.x = x0; u.y = y0 + (k % 3 === 0 ? 0 : k % 3); // distance 3, then 4, 5, 3, 4, 5…
      const len = k % 2 === 0 ? 6 : 4;
      u.gotoPath = Array.from({ length: len - 1 }, () => ({ x: x0 + 1, y: y0 })).concat([goal]);
      if (gg.gotoGivesUp(u, true)) gaveUp = k;
      seen.push(u.gotoStall);
    }
    return { seen, gaveUp };
  }
  test('an off-landmass goal circled without a new best gives up', () => {
    const st = stage(false);
    const r = circle(st, 16);
    expect(r.gaveUp, JSON.stringify(r.seen)).toBeGreaterThan(0);
    expect(r.seen.slice(1, 4)).toEqual([1, 2, 3]);
  });
  test('a same-landmass goal circled says "still looking" once and keeps going', () => {
    const st = stage(true);
    const mark = st.g.logEntries.length;
    const r = circle(st, 16);
    expect(r.gaveUp).toBe(-1);
    const lines = st.g.logEntries.slice(mark).map((e: any) => e.text).filter((t: string) => /still looking for a way round/.test(t));
    expect(lines.length).toBe(1);
  });
  test('a new best distance resets the count', () => {
    const st = stage(false);
    const { g, gg, u, x0, y0, goal } = st;
    const step = (x: number, y: number) => { g.turn++; u.x = x; u.y = y; u.gotoPath = [{ x: x0 + 1, y: y0 }, goal]; gg.gotoGivesUp(u, true); return u.gotoStall; };
    step(x0, y0 + 2); step(x0, y0 + 3); expect(step(x0, y0 + 1)).toBe(0);
  });
});

test.describe('AI-SPY-NEVER-POISONS', () => {
  test('an AI Agent at war poisons a size-3+ city; the victim reads "<Adj> Agent poisoned…"', async () => {
    const { runAiSpies } = await import('../src/game/aiSpy');
    const { CIVS } = await import('../src/game/types');
    const { g, p } = headless();
    const gg = g as any;
    const me = g.civs[p]!;
    const ai = g.civs.find((c) => c && c.id !== p && c.alive && !c.isBarbarian)!;
    const city = g.cities.find((c) => c.civId === p) ?? gg.foundCity?.(p, g.units.find((u) => u.civId === p)!.x, g.units.find((u) => u.civId === p)!.y);
    expect(city).toBeTruthy();
    city.size = 5;
    for (const [a, b] of [[ai, me], [me, ai]]) {
      if (!a.met.includes(b.id)) a.met.push(b.id);
      if (!a.atWar.includes(b.id)) a.atWar.push(b.id);
      if (!a.embassies.includes(b.id)) a.embassies.push(b.id);
    }
    const agent = gg.spawnUnit(ai.id, 'agent', city.x, city.y);
    agent.movesLeft = 3;
    const rng = gg.rng;
    // Only the 1-in-4 poison pick succeeds; no defender catch, no exposure.
    rng.chance = (q: number) => q === 0.25;
    runAiSpies(g, ai, [agent]);
    const adj = CIVS[ai.id]?.adjective ?? '';
    const line = g.logEntries.map((e: any) => e.text).find((t: string) => /poisoned the water supply/.test(t));
    expect(line).toBe(`${adj} Agent poisoned the water supply of ${city.name}: the city shrinks to size ${city.size}.`);
    expect(city.size).toBeLessThan(5);
  });
});

test('CANT-SUPPORT-ALL-OPTIONS: a city that can support no unit opens on Buildings, none flagged', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loadExport(page, readFileSync('e2e/fixtures/b183-2-end.export.json.gz'), 45);
  await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const a = (window as unknown as W).__epochApp as any;
    for (const c of g.cities) if (c.civId === g.config.playerCivId) c.production = c.name === 'Cumae' ? null : c.production || 'warrior';
    a.productionPickerTab = 'units';
    a.productionPickerSelected = null;
    a.showProductionPicker();
  });
  const picker = page.getByTestId('production-picker');
  await expect(picker).toBeVisible();
  await expect(picker.locator('[data-prod-pick-tab="buildings"]')).toHaveClass(/active/);
  await expect(page.getByTestId('prod-pick-barracks')).toBeVisible();
  await expect(picker.locator('.prod-support-flag')).toHaveCount(0);
  await picker.locator('[data-prod-pick-tab="units"]').click();
  await expect(page.getByTestId('production-no-support')).toContainText('buildings need no upkeep');
  await page.getByTestId('production-no-support-buildings').click();
  await expect(page.getByTestId('prod-pick-temple')).toBeVisible();
});

test.describe('b205 lows', () => {
  test('END-HEADER-FINAL-TURN / RETIRE-ZERO-TRIUMPH / HOF-GAME-COLUMN-390', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await tiny(page);
    const t0 = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame as any;
      const orig = g.scoreBreakdownFor.bind(g);
      g.scoreBreakdownFor = (id?: number) => {
        const b = orig(id);
        return id === undefined || id === g.config.playerCivId ? { ...b, total: -5 } : b;
      };
      g.retire();
      const t = g.victory.final.turn;
      g.turn = t + 4; // played on afterwards
      (window as any).__epochApp.showEndScreen();
      return t;
    });
    await expect(page.getByTestId('end-final-score')).toHaveText('0');
    await expect(page.getByTestId('end-meta')).toContainText(`Turns: ${t0} ·`);
    const eyebrow = page.locator('.eg__hero .t-eyebrow');
    await expect(eyebrow).toContainText(/A retirement/i);
    await expect(eyebrow).not.toContainText(/triumph/i);
    const th = page.locator('[data-testid="hof-table"] th').last();
    await th.scrollIntoViewIfNeeded();
    await expect(th).toBeVisible();
    await expect(page.locator('[data-testid="hof-row"] td').last()).toBeVisible();
  });

  test('AI-SCORE-CLAMP: a rival with a negative breakdown scores 0', async () => {
    const { g, p } = headless();
    const gg = g as any;
    const ai = g.civs.find((c) => c && c.id !== p && c.alive && !c.isBarbarian)!;
    for (const c of g.cities.filter((x) => x.civId === ai.id))
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const t = gg.map.tiles[c.y + dy]?.[c.x + dx]; if (t) t.pollution = true; }
    expect(gg.scoreBreakdownFor(ai.id).total).toBeLessThan(0);
    g.updateCivScores();
    expect(ai.score).toBe(0);
  });

  test('LATER-NULL-BUILD: Later with an invalid previous build falls back to a valid one', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame as any; const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p)!;
      c.production = null; c.lastBuilt = 'no_such_unit';
      (window as any).__epochApp.showProductionPicker();
    });
    await page.getByTestId('production-later').click();
    const prod = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame as any; const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p)!;
      return { id: c.production, ok: !!c.production && g.cityCanProduce(c, c.production) };
    });
    expect(prod.id).toBeTruthy();
    expect(prod.ok).toBe(true);
  });
});
