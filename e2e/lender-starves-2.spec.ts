import { test, expect, type Page } from '@playwright/test';

/**
 * LENDER-STARVES-STILL / WARNING-CAUSE-INCOMPLETE / TILE-PINGPONG (QA prod replay of
 * b175-34-end on #121, T408–T420): Canterbury and Liverpool kept Nottingham's overlap tiles —
 * none of them recorded borrows — while Nottingham starved 7 → 3, and its warning named only
 * one of them. Starving cities now get the civ's shared tiles rebalanced (a neighbour that
 * stays fed gives one up), every take is logged by both cities, and the warning counts every
 * tile by the city working it. Plus the two Lows: a blocked tile's desktop text names the unit,
 * and a swap shows the change against the tile it replaces.
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/**
 * Canterbury (size 6) has grassland to the east and south (out of Nottingham's reach); it works the two grasslands on
 * its west edge that are also Nottingham's (1,0) / (1,1), and has spare grassland it
 * could use instead. Nottingham, 3 tiles west, has only forest left (size 5):
 * starving. Liverpool, 3 south of Nottingham, works Nottingham's (0,2) grassland. None of
 * these is a recorded borrow (Auto-assign / growth took them).
 */
async function setup(page: Page): Promise<{ cant: number; nott: number; liv: number }> {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const civ = g.playerCiv;
    civ.government = 'monarchy';
    civ.anarchyTurns = 0;
    const cant = g.cities.find((c: any) => c.civId === p);
    g.cities = g.cities.filter((c: any) => c.civId !== p || c === cant);
    g.units = g.units.filter((u: any) => u.civId !== p);
    const nott = g.spawnCity(p, cant.x - 3, cant.y);
    const liv = g.spawnCity(p, cant.x - 3, cant.y + 3);
    const plain = { special: null, river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false, pollution: false, fallout: false };
    const paint = (c: any, f: (dx: number, dy: number) => string) => {
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[c.y + dy]?.[c.x + dx];
          if (t) Object.assign(t, plain, { terrain: dx || dy ? f(dx, dy) : 'grassland' });
        }
    };
    paint(liv, () => 'forest');
    paint(nott, () => 'forest');
    paint(cant, (dx, dy) => ((dx === -2 && (dy === 0 || dy === 1)) || (dx >= 0 && (dx >= 1 || dy === 1)) ? 'grassland' : 'forest'));
    Object.assign(g.map.tiles[nott.y + 2][nott.x], plain, { terrain: 'grassland' });
    const common = { specialists: { entertainer: 0, taxman: 0, scientist: 0 }, production: 'coinage', shields: 0, queue: [], tradeRoutes: [], buildings: ['temple', 'marketplace', 'colosseum'] };
    Object.assign(cant, common, { name: 'Canterbury', size: 6, food: 30, buildings: ['palace', 'temple', 'marketplace', 'colosseum'], worked: [{ dx: -2, dy: 0 }, { dx: -2, dy: 1 }, { dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }, { dx: 1, dy: -1 }] });
    Object.assign(nott, common, { name: 'Nottingham', size: 5, food: 0, worked: [{ dx: -1, dy: 0 }, { dx: -1, dy: -1 }, { dx: 0, dy: -1 }, { dx: -1, dy: 1 }, { dx: -2, dy: 0 }] });
    Object.assign(liv, common, { name: 'Liverpool', size: 1, food: 0, worked: [{ dx: 0, dy: -1 }] });
    for (const c of [cant, nott, liv]) g.refreshCityMood(c);
    return { cant: cant.id, nott: nott.id, liv: liv.id };
  });
}

const state = (page: Page, ids: { cant: number; nott: number; liv: number }) =>
  page.evaluate((ids) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const by = (id: number) => g.cities.find((x: any) => x.id === id);
    const [c, n, l] = [by(ids.cant), by(ids.nott), by(ids.liv)];
    const at = (x: number, y: number) => g.cities.find((k: any) => k.worked.some((o: any) => k.x + o.dx === x && k.y + o.dy === y))?.name ?? null;
    return {
      cant: g.cityYield(c).food,
      nott: g.cityYield(n).food,
      liv: g.cityYield(l).food,
      nottSize: n.size,
      shared: [at(n.x + 1, n.y), at(n.x + 1, n.y + 1), at(n.x, n.y + 2)],
      warnings: w.__epochApp.foresightWarnings().map((x: any) => x.text) as string[],
      log: g.logEntries.map((e: any) => e.text) as string[],
    };
  }, ids);

async function endTurn(page: Page): Promise<void> {
  const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
  await page.evaluate(() => (window as unknown as W).__epochGame.endTurn());
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(t0 + 1);
}

test.describe('LENDER-STARVES-STILL', () => {
  test('a starving city takes an unrecorded overlap tile from a neighbour that stays fed; warning lists every taken tile', async ({ page }) => {
    await tiny(page);
    const ids = await setup(page);
    const s0 = await state(page, ids);
    expect(s0.nott).toBeLessThan(0);
    expect(s0.shared).toEqual(['Canterbury', 'Canterbury', 'Liverpool']);
    const warn = s0.warnings.find((t) => t.startsWith('Nottingham is starving'));
    expect.soft(warn).toMatch(/^Nottingham is starving \(-\d+ food\/turn\): 3 of its tiles are worked by Canterbury \(2\) and Liverpool \(1\) — it will shrink next turn\.$/);
    const sizes: number[] = [];
    const owners: string[] = [];
    for (let i = 0; i < 4; i++) {
      await endTurn(page);
      const s = await state(page, ids);
      sizes.push(s.nottSize);
      owners.push(s.shared.join('/'));
      expect(s.nott, `turn ${i}`).toBeGreaterThanOrEqual(0);
      expect(s.cant, `turn ${i}`).toBeGreaterThanOrEqual(0);
      expect(s.liv, `turn ${i}`).toBeGreaterThanOrEqual(0);
    }
    expect(sizes.every((n) => n >= 5), `sizes ${sizes}`).toBe(true);
    // TILE-PINGPONG: once taken, nothing changes hands while every city stays fed.
    expect(new Set(owners).size).toBe(1);
    const s = await state(page, ids);
    // TILE-LEND-DOUBLE-MSG (b217): the lend is one line, no "taken over" twin.
    expect(s.log.filter((t) => /^Nottingham: a tile was taken over from/.test(t)).length).toBe(0);
    expect(s.log.some((t) => /^(Canterbury|Liverpool) lent a tile to Nottingham, which was starving\.$/.test(t))).toBe(true);
    expect(s.warnings.some((t) => t.startsWith('Nottingham is starving'))).toBe(false);
  });
});

test.describe('city tile tooltips (desktop)', () => {
  test('a blocked tile names the unit; a swap shows the change against the replaced tile', async ({ page }) => {
    await tiny(page);
    const ids = await setup(page);
    await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const foe = g.civs.find((c: any) => c.id !== p && !c.isBarbarian && c.alive !== false);
      g.playerCiv.atWar = g.playerCiv.atWar.filter((x: number) => x !== foe.id);
      foe.atWar = foe.atWar.filter((x: number) => x !== p);
      const c = g.cities.find((x: any) => x.id === id);
      // A rival unit on Canterbury's free south-east grassland (1,1); all six citizens work.
      g.spawnUnit(foe.id, 'warrior', c.x + 1, c.y + 1);
      (window as unknown as W).__epochApp.openCityById(id);
    }, ids.cant);
    const cell = (dx: number, dy: number) => page.locator(`[data-testid="worked-tile"][data-dx="${dx}"][data-dy="${dy}"]`);
    await expect(cell(1, 1)).toHaveAttribute('data-state', 'blocked');
    await expect(cell(1, 1)).toHaveAttribute('aria-label', /— 2 food, 0 shields, 0 trade\. An? [A-Z][a-z]+ unit stands here — can’t be worked\.$/);
    // Free forest (-1,-2) in place of a worked tile: the change, not the forest's own yield.
    const forest = cell(-1, -2);
    await expect(forest).toHaveAttribute('data-action', 'swap');
    const aria = (await forest.getAttribute('aria-label')) ?? '';
    const m = aria.match(/^Forest — (.*)\. Work this tile: (.*), replaces ([A-Z][a-z]+) \((.*)\)$/);
    expect(m, aria).not.toBeNull();
    const words = (s: string) => Object.fromEntries([...s.matchAll(/([+−-]?\d+) (food|shields?|trade)/g)].map((x) => [x[2]!.replace(/s$/, ''), Number(x[1]!.replace('−', '-'))]));
    const own = words(m![1]!);
    const delta = words(m![2]!);
    const dropped = words(m![4]!);
    // The change is the forest's yield minus the replaced tile's, not the forest's own yield.
    for (const k of ['food', 'shield'] as const) expect(delta[k] ?? 0, k).toBe((own[k] ?? 0) - (dropped[k] ?? 0));
    expect(m![2]).not.toBe(m![1]);
    await forest.hover();
    await expect(page.getByTestId('city-tile-detail').getByTestId('tile-action')).toContainText(/Work this tile: (?:[+−±]|no change)/);
  });
});
