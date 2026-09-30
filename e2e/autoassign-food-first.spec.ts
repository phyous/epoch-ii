import { test, expect, type Page } from '@playwright/test';
import {
  autoAssignWorkedTiles,
  calcCityYield,
  ensureWorkedTiles,
  onCityGrowthAssign,
  onCityShrinkAssign,
  planWorkedTiles,
  registerCityRules,
} from '../src/game/economy';
import type { City, Tile } from '../src/game/types';
import type { GameMap } from '../src/game/map';

/**
 * CITY-AUTOASSIGN-ZERO-FOOD (QA on 134c9bd): a size-1 city founded on hills next to a
 * Mountain·Iron (0/3/0 under Despotism) and a free Plains (1/1/0) put its citizen on the
 * iron — 0 food surplus, "not growing". Default placement is food first (Civ II CITY-04):
 * never 0 / negative surplus when a tile gives a positive one. Player and AI share it.
 */
type W = Window & { __epochGame: any; __epochApp: any };

const tile = (x: number, y: number, terrain: string, extra: Record<string, unknown> = {}): Tile =>
  ({ x, y, terrain, river: false, riverMask: 0, road: false, rail: false, improvement: null, pollution: false, special: null, hut: false, explored: [], visible: [], ...extra }) as unknown as Tile;

/** 9×9 of plain mountains; the city at (4,4) on `centre`; `around` sets tiles by offset. */
function world(centre: string, around: Record<string, [string, string | null]>) {
  const tiles: Tile[][] = [];
  for (let y = 0; y < 9; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < 9; x++) row.push(tile(x, y, 'mountains'));
    tiles.push(row);
  }
  tiles[4]![4] = tile(4, 4, centre);
  for (const [k, [terrain, special]] of Object.entries(around)) {
    const [dx, dy] = k.split(',').map(Number) as [number, number];
    tiles[4 + dy]![4 + dx] = tile(4 + dx, 4 + dy, terrain, { special });
  }
  const map: GameMap = { width: 9, height: 9, tiles };
  const civ = { id: 0, government: 'despotism', anarchyTurns: 0, techs: [] as string[], taxRate: 4, scienceRate: 6, luxRate: 0 } as never;
  registerCityRules(map, { support: () => ({ shields: 0, food: 0 }), mood: () => ({ contentBase: 4, empirePenalty: 0, martialLaw: 0, militaryUnhappy: 0 }) as never, civOf: () => civ });
  const city = {
    id: 1, name: 'Caesarea', civId: 0, x: 4, y: 4, size: 1, food: 0, shields: 0, production: null, buildings: [], happy: 0, content: 1, unhappy: 0,
    celebrating: false, disorderTurns: 0, tradeRoutes: [], pollutionLocal: 0, worked: [], specialists: { entertainer: 0, taxman: 0, scientist: 0 },
  } as unknown as City;
  return { map, civ, city };
}

const surplus = (w: ReturnType<typeof world>) => calcCityYield(w.city, w.map, w.civ, 0).food;

test.describe('CITY-AUTOASSIGN-ZERO-FOOD: default placement is food first', () => {
  test('hills city, Mountain·Iron (0/3/0) vs Plains (1/1/0): works the plains, surplus > 0', () => {
    const w = world('hills', { '1,0': ['mountains', 'iron'], '-1,0': ['plains', null] });
    autoAssignWorkedTiles(w.city, w.map);
    expect(w.city.worked).toEqual([{ dx: -1, dy: 0 }]);
    expect(surplus(w)).toBeGreaterThan(0);
    // Auto-assign again (the city-screen button path) keeps it.
    w.city.worked = [{ dx: 1, dy: 0 }];
    autoAssignWorkedTiles(w.city, w.map);
    ensureWorkedTiles(w.city, w.map);
    expect(w.city.worked).toEqual([{ dx: -1, dy: 0 }]);
  });

  test("Rome's grassland case is unchanged: Grassland·Flax beats iron and plains", () => {
    const w = world('grassland', { '1,0': ['mountains', 'iron'], '-1,0': ['plains', null], '0,1': ['grassland', 'flax'] });
    autoAssignWorkedTiles(w.city, w.map);
    expect(w.city.worked).toEqual([{ dx: 0, dy: 1 }]);
    expect(surplus(w)).toBeGreaterThan(0);
  });

  test('every free tile has 0 food: still picks the best tile (the iron), no crash', () => {
    const w = world('hills', { '1,0': ['mountains', 'iron'] });
    autoAssignWorkedTiles(w.city, w.map);
    expect(w.city.worked).toEqual([{ dx: 1, dy: 0 }]);
    expect(surplus(w)).toBe(0);
    expect(planWorkedTiles(w.city, w.map, 0)).toEqual([]);
    // More citizens than tiles: works what exists.
    const bare = world('hills', {});
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (x !== 4 || y !== 4) bare.map.tiles[y]![x]!.terrain = 'glacier' as never;
    bare.city.size = 3;
    autoAssignWorkedTiles(bare.city, bare.map);
    expect(bare.city.worked.length).toBe(3);
  });

  test('growth and shrink (starvation) keep the city fed', () => {
    const w = world('hills', { '1,0': ['mountains', 'iron'], '-1,0': ['plains', null], '0,-1': ['grassland', null] });
    autoAssignWorkedTiles(w.city, w.map);
    expect(w.city.worked).toEqual([{ dx: 0, dy: -1 }]);
    w.city.size = 2;
    onCityGrowthAssign(w.city, w.map);
    expect(w.city.worked.length).toBe(2);
    // Size 2 working grassland + iron (by hand), then it shrinks to 1: the grassland stays.
    w.city.worked = [{ dx: 1, dy: 0 }, { dx: 0, dy: -1 }];
    w.city.size = 1;
    onCityShrinkAssign(w.city, w.map);
    expect(w.city.worked).toEqual([{ dx: 0, dy: -1 }]);
    expect(surplus(w)).toBeGreaterThan(0);
  });
});

async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** A clear 5×5 site more than 3 tiles from every city: hills centre, iron to the east, plains to the west, mountains elsewhere. */
async function stageSite(page: Page) {
  return page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const near = (x: number, y: number) => g.cities.some((c: any) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) <= 3);
    let site: { x: number; y: number } | null = null;
    for (let y = 3; y < g.map.height - 3 && !site; y++) for (let x = 3; x < g.map.width - 3 && !site; x++) if (!near(x, y)) site = { x, y };
    if (!site) throw new Error('no site');
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[site.y + dy][site.x + dx];
        Object.assign(t, { terrain: 'mountains', special: null, river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false, pollution: false });
        g.units = g.units.filter((u: any) => !(u.x === site!.x + dx && u.y === site!.y + dy));
      }
    g.map.tiles[site.y][site.x].terrain = 'hills';
    g.map.tiles[site.y][site.x + 1].special = 'iron';
    g.map.tiles[site.y][site.x - 1].terrain = 'plains';
    return site;
  });
}

test.describe('CITY-AUTOASSIGN-ZERO-FOOD in play', () => {
  test('founding Caesarea on hills works the plains (+1 / turn); Auto-assign keeps it', async ({ page }) => {
    await tiny(page);
    const site = await stageSite(page);
    await page.evaluate((s) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const u = g.spawnUnit(g.config.playerCivId, 'settler', s.x, s.y);
      u.homeCityId = null;
      if (!g.foundCity(u)) throw new Error('found failed');
      const c = g.cityAt(s.x, s.y);
      c.name = 'Caesarea';
      w.__epochApp.openCityById(c.id);
    }, site);
    const worked = () => page.evaluate((s) => (window as unknown as W).__epochGame.cityAt(s.x, s.y).worked, site);
    expect(await worked()).toEqual([{ dx: -1, dy: 0 }]);
    await expect(page.getByTestId('yield-food-net')).toHaveText('+1');
    // Put the citizen on the iron by hand, then Auto-assign: back to the plains.
    await page.evaluate((s) => {
      const w = window as unknown as W;
      const c = w.__epochGame.cityAt(s.x, s.y);
      c.worked = [{ dx: 1, dy: 0 }];
      w.__epochApp.showCity();
    }, site);
    await expect(page.getByTestId('yield-food-net')).toHaveText('0');
    await page.getByTestId('btn-city-autoassign').click();
    expect(await worked()).toEqual([{ dx: -1, dy: 0 }]);
    await expect(page.getByTestId('yield-food-net')).toHaveText('+1');
  });

  test('an AI city on the same site places its citizen the same way', async ({ page }) => {
    await tiny(page);
    const site = await stageSite(page);
    const r = await page.evaluate((s) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const foe = g.cities.find((c: any) => c.civId !== g.config.playerCivId).civId;
      const c = g.spawnCity(foe, s.x, s.y, 1);
      const atFound = JSON.stringify(c.worked);
      c.worked = [{ dx: 1, dy: 0 }];
      w.__epochApp.hideOverlay?.();
      w.__epochApp.doEndTurn();
      return { atFound, after: JSON.stringify(g.cityAt(s.x, s.y)?.worked ?? null) };
    }, site);
    expect(r.atFound).toBe(JSON.stringify([{ dx: -1, dy: 0 }]));
    expect(r.after).toBe(JSON.stringify([{ dx: -1, dy: 0 }]));
  });
});
