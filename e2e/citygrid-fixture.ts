import { expect, type Page } from '@playwright/test';

type W = Window & { __epochGame: any; __epochApp: any };

/** Mid-game size-7 city: irrigation, mines, roads, a river, a special, a shared tile and fog. */
export async function midGameCity(page: Page): Promise<number> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    // Keep the whole radius (plus a neighbour city) on the map.
    const W0 = g.map.width;
    const H0 = g.map.height;
    const nx = Math.max(3, Math.min(W0 - 7, city.x));
    const ny = Math.max(3, Math.min(H0 - 4, city.y));
    for (const u of g.units) if (u.x === city.x && u.y === city.y) { u.x = nx; u.y = ny; }
    city.x = nx;
    city.y = ny;
    const L: Record<string, any> = {
      '0,0': { t: 'grassland', road: true, river: true },
      '-1,0': { t: 'grassland', imp: 'irrigation', road: true },
      '1,0': { t: 'plains', imp: 'irrigation', road: true, river: true },
      '0,-1': { t: 'hills', imp: 'mine' },
      '0,1': { t: 'grassland', sp: 'cattle' },
      '-1,-1': { t: 'forest' },
      '1,1': { t: 'plains', imp: 'irrigation', river: true },
      '-1,1': { t: 'ocean', sp: 'fish' },
      '1,-1': { t: 'grassland', road: true },
      '-2,0': { t: 'ocean' },
      '-2,1': { t: 'ocean' },
      '-2,-1': { t: 'forest', sp: 'pheasant' },
      '2,0': { t: 'plains', imp: 'irrigation', river: true },
      '2,1': { t: 'grassland', road: true },
      '2,-1': { t: 'hills', imp: 'mine', sp: 'coal' },
      '0,-2': { t: 'mountains' },
      '-1,-2': { t: 'forest' },
      '1,-2': { t: 'hills' },
      '0,2': { t: 'grassland' },
      '-1,2': { t: 'ocean' },
      '1,2': { t: 'desert', sp: 'oasis' },
    };
    for (const [k, v] of Object.entries(L)) {
      const [dx, dy] = k.split(',').map(Number);
      const tile = g.map.tiles[city.y + dy!][city.x + dx!];
      tile.terrain = v.t;
      tile.improvement = v.imp ?? null;
      tile.road = !!v.road;
      tile.rail = false;
      tile.river = !!v.river;
      tile.riverMask = 0;
      tile.special = v.sp ?? null;
      tile.hut = false;
      tile.pollution = false;
      tile.explored[p] = true;
      tile.visible[p] = true;
    }
    // Two fogged tiles at the far edge
    for (const [dx, dy] of [[-1, 2], [-2, 1]]) g.map.tiles[city.y + dy!][city.x + dx!].explored[p] = false;
    // A second own city nearby that works one of the shared tiles
    const other = g.spawnCity(p, city.x + 4, city.y + 1, 3);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) g.map.tiles[other.y + dy][other.x + dx].explored[p] = true;
    // AUTOASSIGN-FOREIGN-TILE: not (1,0) — that tile is as near the Thebes next door, which
    // (lower id) owns it, so Caesarea may not work it.
    other.worked = [{ dx: -2, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }];
    city.size = 7;
    city.specialists = { entertainer: 1, taxman: 0, scientist: 0 };
    city.worked = [
      { dx: -1, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: -1 },
      { dx: 0, dy: 1 },
      { dx: 2, dy: -1 },
      { dx: -1, dy: 1 },
    ];
    g.renderer?.invalidate?.();
    w.__epochApp.openCityById(city.id);
    return city.id;
  });
}
