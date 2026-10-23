import { test, expect, type Page } from '@playwright/test';

/**
 * QA (Egypt T1113-1115, save fgb159-end, on 41715d2):
 *  PILLAGE-MISATTRIBUTION (Low) — "American Engineers pillaged your irrigation at (75, 20)."
 *    showed as a combat card the turn global warming struck, though the Americans were at No
 *    treaty and nothing pillaged anything. The turn report diffed our land against the map
 *    after End Turn and called every lost improvement, road or railroad a pillage, naming
 *    whatever foreign unit stood on the tile (or "Raiders"). Now only a real pillage event,
 *    with its own actor, makes a pillage line; global warming / flooding / nuclear winter get
 *    a neutral grouped line, and finished terrain work is not a loss.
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

/** An irrigated grassland tile next to the player's first city (no road, river or special). */
async function irrigatedTile(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === pid)!;
    // A land neighbour (turning water into land could make the city inland).
    const t = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]
      .map(([dx, dy]) => g.map.tiles[city.y + dy]?.[city.x + dx])
      .find((x: any) => x && x.terrain !== 'ocean' && x.terrain !== 'lake' && !g.cityAt(x.x, x.y));
    Object.assign(t, { terrain: 'grassland', improvement: 'irrigation', road: false, rail: false, river: false, special: null, pollution: false, hut: false });
    g.units = g.units.filter((u: any) => !(u.x === t.x && u.y === t.y));
    const ai = g.civs.find((c: any) => c.alive && !c.isBarbarian && c.id !== pid && c.id !== 19)!;
    return { pid, ai: ai.id, x: t.x, y: t.y, cityName: city.name };
  });
}

const reportTexts = async (page: Page) => {
  await expect(page.getByTestId('turn-report')).toBeVisible({ timeout: 20_000 });
  return page.locator('[data-testid="turn-report"] .turn-report-text').allTextContents();
};

test.describe('PILLAGE-MISATTRIBUTION', () => {
  test('global warming ruins our irrigation under a peaceful foreign unit: a warming line, no pillage blamed', async ({ page }) => {
    await boot(page);
    const f = await irrigatedTile(page);
    const r = await page.evaluate((f) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      // QA: American Engineers (No treaty, not war) standing on our irrigation.
      g.civs[f.pid].atWar = g.civs[f.pid].atWar.filter((id: number) => id !== f.ai);
      g.civs[f.ai].atWar = g.civs[f.ai].atWar.filter((id: number) => id !== f.pid);
      const eng = g.spawnUnit(f.ai, 'engineers', f.x, f.y);
      eng.orders = 'sentry';
      const atWar = g.civs[f.pid].atWar.includes(f.ai);
      // Global warming strikes this End Turn: enough pollution far away and a full gauge…
      const land: any[] = [];
      for (const row of g.map.tiles) for (const t of row) if (t.terrain !== 'ocean' && t.terrain !== 'lake') land.push(t);
      let n = 0;
      for (const t of land) {
        if (n >= Math.max(6, Math.floor(land.length * 0.03)) + 12) break;
        if (g.cities.some((c: any) => Math.abs(c.x - t.x) <= 3 && Math.abs(c.y - t.y) <= 3)) continue;
        t.pollution = true;
        n++;
      }
      g.warming = { pressure: Math.ceil(Math.max(400, land.length * 2.5)) + 10, events: 0 };
      // …and its first random tile is ours (the warming roll is random; script its first pick).
      const real = g.rng;
      const script = [f.x, f.y];
      let armed = false;
      g.rng = new Proxy(real, {
        get(t: any, k: string) {
          if (k === 'int' && armed && script.length) return () => script.shift();
          const v = t[k];
          return typeof v === 'function' ? v.bind(t) : v;
        },
      });
      const alive = g.civs.filter((c: any) => c.alive && !c.isBarbarian);
      const lastId = alive[alive.length - 1].id;
      const orig = g.processCivEconomy.bind(g);
      g.processCivEconomy = (civ: any) => {
        orig(civ);
        if (civ.id === lastId) armed = true;
      };
      return { atWar, engId: eng.id };
    }, f);
    expect(r.atWar).toBe(false);
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    const texts = await reportTexts(page);
    const tile = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const t = g.map.tiles[f.y][f.x];
      return { terrain: t.terrain, imp: t.improvement };
    }, f);
    expect(['desert', 'swamp']).toContain(tile.terrain);
    expect(tile.imp).toBeNull();
    const all = texts.join(' | ');
    expect(all).not.toMatch(/pillag/i);
    expect(all).toMatch(/Global warming ruined your irrigation (in|near) \w+\./); // b188: places, not coordinates
    // A neutral line, not a combat card.
    await expect(page.getByTestId('turn-report-battle').filter({ hasText: `(${f.x}, ${f.y})` })).toHaveCount(0);
    expect(all).toMatch(/Global warming! \d+ fertile tiles?/);
  });

  test('a real enemy pillage during End Turn is still reported, naming the unit that did it', async ({ page }) => {
    await boot(page);
    const f = await irrigatedTile(page);
    await page.evaluate((f) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.playerDiplo(f.ai, 'war');
      if (!g.civs[f.pid].atWar.includes(f.ai)) g.civs[f.pid].atWar.push(f.ai);
      if (!g.civs[f.ai].atWar.includes(f.pid)) g.civs[f.ai].atWar.push(f.pid);
      const legion = g.spawnUnit(f.ai, 'legion', f.x, f.y);
      // A bystander of a third civ on the same tile must not be blamed instead.
      const third = g.civs.find((c: any) => c.alive && !c.isBarbarian && c.id !== f.pid && c.id !== f.ai && c.id !== 19);
      if (third) g.spawnUnit(third.id, 'engineers', f.x, f.y);
      // The raider pillages during End Turn (after the player's terrain work, before the AI moves).
      const orig = g.processTerrainWork.bind(g);
      g.processTerrainWork = () => {
        orig();
        legion.movesLeft = 1;
        g.pillage(legion);
        g.removeUnit(legion);
      };
    }, f);
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    const texts = await reportTexts(page);
    const adj = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      return g.unitLabel({ civId: id, typeId: 'legion', veteran: false }).replace(/ Legion$/, '');
    }, f.ai);
    await expect(page.getByTestId('turn-report-battle').filter({ hasText: new RegExp(`${adj} Legion pillaged your irrigation (in|near) \\w+\\.`) })).toHaveCount(1);
    expect(texts.join(' | ')).not.toMatch(/Engineers pillaged|Raiders pillaged/);
  });

  test("our own Engineers planting forest over irrigation are terrain work, not a pillage", async ({ page }) => {
    await boot(page);
    const f = await irrigatedTile(page);
    await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const eng = g.spawnUnit(f.pid, 'engineers', f.x, f.y);
      // A foreign unit on the tile too: the old report blamed it.
      g.spawnUnit(f.ai, 'engineers', f.x, f.y);
      eng.activity = 'mine';
      eng.orders = 'work';
      eng.workTurns = 99;
    }, f);
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    const texts = await reportTexts(page);
    const terrain = await page.evaluate((f) => (window as unknown as W).__epochGame.map.tiles[f.y][f.x].terrain, f);
    expect(terrain).toBe('forest');
    const all = texts.join(' | ');
    expect(all).not.toMatch(/pillag/i);
    expect(all).not.toMatch(/is gone/);
    expect(all).toMatch(/Grassland planted with Forest|Terrain work finished/);
  });

  test('an improvement lost without a recorded cause is stated plainly, with no culprit', async ({ page }) => {
    await boot(page);
    const f = await irrigatedTile(page);
    await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      g.spawnUnit(f.ai, 'engineers', f.x, f.y);
      const orig = g.processTerrainWork.bind(g);
      g.processTerrainWork = () => {
        orig();
        g.map.tiles[f.y][f.x].improvement = null;
      };
    }, f);
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    const all = (await reportTexts(page)).join(' | ');
    expect(all).not.toMatch(/pillag/i);
    expect(all).toMatch(/Your irrigation (in|near) \w+ is gone\./);
  });
});
