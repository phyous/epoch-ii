import { test, expect } from '@playwright/test';
import { headless, tiny, type W } from './b176-helpers';

/**
 * b188 (b180 lows, round 2):
 *  PLACE-LABEL-SINGLE-SOURCE  player-facing places read 'in X' / 'near X' (a city that still
 *                             stands), never '(16,13)': City Lost disband lines, the Military
 *                             advisor's casualty timeline, landings.
 *  VETERAN-MARKER-PROSE       prose spells out 'veteran' ("French veteran Legion"), no raw marker.
 *  ZOC-RULING-ONE-NOTICE      a step refused by zones of control gives the #150 'pinned' message,
 *                             not a second, generic "Blocked by an enemy zone of control."
 */
const ZOC_PINNED_MSG = 'Enemy units pin this unit: no step from one enemy-adjacent tile to another (zone of control). Attack or move out first.';

function land(g: any, x: number, y: number): boolean {
  const tt = g.map.tiles;
  const t = Array.isArray(tt[0]) ? tt[y]?.[x] : tt[y * g.map.width + x];
  return !!t && !['ocean', 'deep_ocean', 'sea', 'lake'].includes(t.terrain) && !g.cityAt(x, y) && !g.unitsAt(x, y).length;
}

test('PLACE-LABEL-SINGLE-SOURCE: City Lost disband lines name the nearest standing city, not coordinates', () => {
  const { g, p, e } = headless();
  const a = g.cities.find((c) => c.civId === p)!;
  const b = g.cities.find((c) => c.civId === e)!;
  for (const row of g.map.tiles as any) for (const t of Array.isArray(row) ? row : [row]) t.explored[p] = true;
  let spot: { x: number; y: number } | null = null;
  for (let r = 2; r < 6 && !spot; r++) for (let dx = -r; dx <= r && !spot; dx++) if (land(g, a.x + dx, a.y + r)) spot = { x: a.x + dx, y: a.y + r };
  const w = g.spawnUnit(p, 'warrior', spot!.x, spot!.y);
  w.homeCityId = a.id;
  const lines: string[] = (g as any).disbandHomedUnits(a, p);
  const line = lines.find((l) => l.includes('Warrior'))!;
  // The losing city itself is not "the nearest city" for its own disband list (it may be razed).
  expect(line).toBe(`Warrior near ${b.name} (supported by ${a.name}) disbanded.`);
});

test('PLACE-LABEL-SINGLE-SOURCE: the Military advisor casualty timeline says "near X", never "(x, y)"', async ({ page }) => {
  await tiny(page);
  const name = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const a = g.cities.find((c: any) => c.civId === p);
    const e = g.cities.find((c: any) => c.civId !== p).civId;
    g.casualties = [{ turn: g.turn, year: g.year, civId: p, typeId: 'warrior', x: a.x + 2, y: a.y, byCivId: e, n: 1, unit: 'Roman Warrior', enemy: 'Babylonian Legion' }];
    w.__epochApp.showAdvisors('casualties');
    return a.name;
  });
  const tl = page.getByTestId('casualty-timeline');
  await expect(tl).toContainText(`near ${name}`);
  expect(await tl.innerText()).not.toMatch(/\(\d+, ?\d+\)/);
});

test('VETERAN-MARKER-PROSE: unit labels in prose spell out "veteran"', () => {
  const { g, e } = headless();
  const u = g.spawnUnit(e, 'legion', 0, 0);
  u.veteran = true;
  const label = g.unitLabel(u);
  expect(label).toMatch(/^\w+ veteran Legion$/);
  expect(label).not.toMatch(/[*°]/);
});

test('ZOC-RULING-ONE-NOTICE: a step refused by zones of control says the "pinned" message', () => {
  const { g, p, e } = headless();
  g.civs[p]!.atWar.push(e);
  g.civs[e]!.atWar.push(p);
  let a: { x: number; y: number } | null = null;
  for (let y = 2; y < g.map.height - 2 && !a; y++)
    for (let x = 2; x < g.map.width - 3 && !a; x++)
      if (land(g, x, y) && land(g, x + 1, y) && land(g, x + 2, y) && land(g, x + 1, y - 1)) a = { x, y };
  const s = g.spawnUnit(p, 'settler', a!.x, a!.y);
  g.spawnUnit(e, 'legion', a!.x + 1, a!.y - 1); // both a and a+1 sit next to it
  expect(g.zocBlocks(s, a!.x, a!.y, a!.x + 1, a!.y)).toBe(true);
  expect((g as any).stepBlockReason(s, a!.x + 1, a!.y)).toBe(ZOC_PINNED_MSG);
  g.statusMessage = '';
  expect(g.moveUnit(s, a!.x + 1, a!.y)).toBe(false);
  expect(g.statusMessage).toBe(ZOC_PINNED_MSG);
});
