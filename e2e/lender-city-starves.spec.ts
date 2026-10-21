import { test, expect, type Page } from '@playwright/test';

/**
 * LENDER-CITY-STARVES (QA on #120, b175-34-end T409–T416): London borrowed Canterbury's tile
 * (a unit blocked its own); Canterbury then grew and starved 8 → 5 with the tile still lent
 * out, and Canterbury / Nottingham's warnings named no cause. A lender now takes its tile back
 * the moment it would starve, and every starvation warning names its cause.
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
 * Dover (size 6): grassland at (-1,0), (0,1), (1,0), (1,1), forest elsewhere. Folkestone, 3
 * tiles east: all forest except Dover's (1,0)/(1,1) grassland on its west edge. `unit`: a
 * rival (peace) warrior stands on Dover's (1,0) grassland and never moves.
 */
async function setup(page: Page, unit: boolean): Promise<{ dover: number; fol: number }> {
  return page.evaluate((unit) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const civ = g.playerCiv;
    civ.government = 'monarchy';
    civ.anarchyTurns = 0;
    const foe = g.civs.find((c: any) => c.id !== p && !c.isBarbarian && c.alive !== false);
    civ.atWar = civ.atWar.filter((id: number) => id !== foe.id);
    foe.atWar = foe.atWar.filter((id: number) => id !== p);
    const dover = g.cities.find((c: any) => c.civId === p);
    g.cities = g.cities.filter((c: any) => c.civId !== p || c === dover);
    g.units = g.units.filter((u: any) => u.civId !== p);
    const fol = g.spawnCity(p, dover.x + 3, dover.y);
    const paint = (c: any, f: (dx: number, dy: number) => string) => {
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[c.y + dy]?.[c.x + dx];
          if (t) Object.assign(t, { terrain: dx || dy ? f(dx, dy) : 'grassland', special: null, river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false, pollution: false, fallout: false });
        }
    };
    paint(fol, () => 'forest');
    paint(dover, (dx, dy) => ((dx === -1 && dy === 0) || (dx === 0 && dy === 1) || (dx === 1 && (dy === 0 || dy === 1)) ? 'grassland' : 'forest'));
    const common = { specialists: { entertainer: 0, taxman: 0, scientist: 0 }, production: 'coinage', shields: 0, queue: [], tradeRoutes: [] };
    Object.assign(dover, common, { name: 'Dover', size: 6, food: 30, buildings: ['palace', 'temple', 'marketplace', 'colosseum'], worked: [{ dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 1, dy: 0 }, { dx: -1, dy: -1 }, { dx: 0, dy: -1 }, { dx: 1, dy: -1 }] });
    Object.assign(fol, common, { name: 'Folkestone', size: 1, food: 0, buildings: ['temple', 'marketplace', 'colosseum'], worked: [{ dx: -2, dy: 1 }] });
    g.refreshCityMood(dover);
    g.refreshCityMood(fol);
    if (unit) {
      const u = g.spawnUnit(foe.id, 'warrior', dover.x + 1, dover.y);
      const reset = g.resetUnitMoves.bind(g);
      g.resetUnitMoves = (x: any, ai: boolean) => {
        reset(x, ai);
        if (x.id === u.id) x.movesLeft = 0;
      };
    }
    return { dover: dover.id, fol: fol.id };
  }, unit);
}

const state = (page: Page, ids: { dover: number; fol: number }) =>
  page.evaluate((ids) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const d = g.cities.find((x: any) => x.id === ids.dover);
    const f = g.cities.find((x: any) => x.id === ids.fol);
    const at = (x: number, y: number) => g.cities.find((c: any) => c.worked.some((o: any) => c.x + o.dx === x && c.y + o.dy === y))?.name ?? null;
    return {
      dover: g.cityYield(d).food,
      fol: g.cityYield(f).food,
      folSize: f.size,
      shared: at(d.x + 1, d.y + 1),
      warnings: w.__epochApp.foresightWarnings().map((x: any) => x.text) as string[],
      log: g.logEntries.map((e: any) => e.text) as string[],
    };
  }, ids);

async function endTurn(page: Page): Promise<void> {
  const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
  await page.evaluate(() => (window as unknown as W).__epochGame.endTurn());
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(t0 + 1);
}

test.describe('LENDER-CITY-STARVES', () => {
  test('a lender that would starve takes its tile back, stays fed, and the borrower\'s warning names both causes', async ({ page }) => {
    await tiny(page);
    const ids = await setup(page, true);
    await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      g.governCity(g.cities.find((c: any) => c.id === id));
    }, ids.dover);
    const lent = await state(page, ids);
    expect(lent.shared).toBe('Dover');
    expect(lent.dover).toBeGreaterThanOrEqual(0);
    expect(lent.fol).toBeGreaterThanOrEqual(0);
    // Folkestone grows to size 4 on its forests (rapture growth at prod T411): −1 without its tile.
    await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const f = g.cities.find((c: any) => c.id === id);
      Object.assign(f, { size: 4, worked: [{ dx: -2, dy: -1 }, { dx: -1, dy: -2 }, { dx: -1, dy: -1 }, { dx: -1, dy: 0 }] });
      g.refreshCityMood(f);
    }, ids.fol);
    expect((await state(page, ids)).fol).toBeLessThan(0);
    const owners: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      await endTurn(page);
      const s = await state(page, ids);
      owners.push(s.shared);
      expect(s.fol, `turn ${i}`).toBeGreaterThanOrEqual(0);
      expect(s.folSize).toBe(4);
    }
    expect(owners).toEqual(['Folkestone', 'Folkestone', 'Folkestone']);
    const s = await state(page, ids);
    expect(s.log).toContain('Folkestone took back its tile from Dover to avoid starvation.');
    expect(s.warnings.some((t) => t.startsWith('Folkestone is starving'))).toBe(false);
    const warn = s.warnings.find((t) => t.startsWith('Dover is starving'));
    expect(warn).toMatch(/^Dover is starving \(-\d+ food\/turn\): its grassland tile to the east is blocked by an? [A-Z][a-z]+ (?:unit|Warrior), and its grassland tile to the south-east is worked by Folkestone, which would starve without it — it will shrink (next turn|in \d+ turns)\.$/);
  });

  test('a city starving because a neighbour works its tile says so (Nottingham at prod T409)', async ({ page }) => {
    await tiny(page);
    const ids = await setup(page, false);
    await page.evaluate((ids) => {
      const g = (window as unknown as W).__epochGame;
      const d = g.cities.find((c: any) => c.id === ids.dover);
      const f = g.cities.find((c: any) => c.id === ids.fol);
      // Dover works both east grassland tiles; Folkestone, size 4, has only forest left.
      d.worked = [{ dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 1, dy: 0 }, { dx: 1, dy: 1 }, { dx: 0, dy: -1 }, { dx: 1, dy: -1 }];
      Object.assign(f, { size: 4, food: 0, worked: [{ dx: -2, dy: -1 }, { dx: -1, dy: -2 }, { dx: -1, dy: -1 }, { dx: -1, dy: 0 }] });
      g.refreshCityMood(d);
      g.refreshCityMood(f);
    }, ids);
    const s = await state(page, ids);
    expect(s.fol).toBeLessThan(0);
    const warn = s.warnings.find((t) => t.startsWith('Folkestone is starving'));
    // Both of Dover's east grassland tiles (Folkestone's west / south-west) would feed it:
    // WARNING-CAUSE-INCOMPLETE counts every one.
    expect(warn).toMatch(new RegExp(`^Folkestone is starving \\(${s.fol} food/turn\\): 2 of its tiles are worked by Dover — it will shrink next turn\\.$`));
  });
});
