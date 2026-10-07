import { test, expect, type Page } from '@playwright/test';
import { TECHS } from '../src/game/types';
import { Game } from '../src/game/game';
import { councilAdvice, councilDebate } from '../src/game/council';

/**
 * QA COUNCIL-SPEARMAN-LINE (b166-40-end, T1491, wars cleared): the High Council debate
 * "Garrisons or growth" ended with the Marshal's hard-coded "A spearman costs little." in
 * the AD 2900s. Fix (council.ts councilDebate): the same pick as the Marshal's empty-city
 * advice (defenderChoice: best buildable defender the city can support), else "A garrison".
 * Also: the martial-law "Order" debate's "Spears quiet a street" → "Soldiers quiet a street".
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page): Promise<void> {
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
 * One empty player city (no other player cities, no units nearby), Senate (no free units).
 * `shields`: work a forest (2 shields: a new unit is supportable) or ocean (0 shields: none is).
 * `techs`: the civ's advances ('all' = every advance). `away`: a unit the city supports, standing elsewhere.
 */
async function emptyCity(page: Page, o: { techs: string[] | 'all'; shields: boolean; away?: string }) {
  const techs = o.techs === 'all' ? TECHS.map((t) => t.id) : o.techs;
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const civ = g.civs[pid];
    civ.government = 'senate';
    civ.anarchyTurns = 0;
    civ.atWar = [];
    civ.techs = [...o.techs];
    civ.researching = null;
    const city = g.cities.find((c: any) => c.civId === pid)!;
    g.cities = g.cities.filter((c: any) => c === city || c.civId !== pid);
    g.units = g.units.filter(
      (u: any) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y) && Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 3
    );
    Object.assign(g.map.tiles[city.y][city.x], { terrain: 'jungle', pollution: true, special: null, river: false, road: false, rail: false, improvement: null });
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (t && (dx || dy)) Object.assign(t, { terrain: 'ocean', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
      }
    if (o.shields) Object.assign(g.map.tiles[city.y + 1][city.x - 1], { terrain: 'forest', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
    city.size = 1;
    city.food = 0;
    city.worked = [{ dx: -1, dy: 1 }];
    city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    city.buildings = city.buildings.filter((b: string) => b === 'palace');
    city.production = 'coinage';
    city.shields = 0;
    city.celebrating = false;
    city.disorderTurns = 0;
    if (o.away) {
      // A land tile well away from the city (and from any enemy) for a unit the city supports.
      let spot: { x: number; y: number } | null = null;
      for (let r = 4; r < 12 && !spot; r++)
        for (let dy = -r; dy <= r && !spot; dy++)
          for (let dx = -r; dx <= r && !spot; dx++) {
            const x = city.x + dx;
            const y = city.y + dy;
            const t = g.map.tiles[y]?.[x];
            if (t && t.terrain !== 'ocean' && !g.cityAt(x, y) && !g.unitsAt(x, y).length) spot = { x, y };
          }
      const u = g.spawnUnit(pid, o.away, spot!.x, spot!.y);
      u.homeCityId = city.id;
    }
    return { id: city.id, name: city.name };
  }, { ...o, techs });
}

/** Open the High Council and read the "Garrisons or growth" debate's lines. */
async function guardDebate(page: Page): Promise<string[]> {
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('menu-council').click();
  await expect(page.getByTestId('high-council')).toBeVisible();
  await expect(page.getByTestId('council-debate')).toHaveAttribute('data-topic', 'guard-growth');
  const lines = await page.locator('[data-testid="council-debate"] [data-testid="debate-line"] .cd-text').allTextContents();
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
  return lines.map((l) => l.trim());
}

const PEACE = 'Peace is what you call the years before the barbarians come.';

test.describe('COUNCIL-SPEARMAN-LINE', () => {
  test('early era: the Marshal names the best early defender, read naturally (a Warrior, an Archer)', async ({ page }) => {
    await tiny(page);
    const c = await emptyCity(page, { techs: [], shields: true });
    let lines = await guardDebate(page);
    expect(lines[0]).toBe(`Sire, ${c.name} stands without a single defender. One raid and it is lost.`);
    expect(lines[2]).toBe(`${PEACE} A Warrior costs little.`);
    await emptyCity(page, { techs: ['warrior_code'], shields: true });
    lines = await guardDebate(page);
    expect(lines[2]).toBe(`${PEACE} An Archer costs little.`);
  });

  test('late era: a modern defender (Mech. Infantry; a unit of Alpine Troops), never a Spearman', async ({ page }) => {
    await tiny(page);
    await emptyCity(page, { techs: 'all', shields: true });
    let lines = await guardDebate(page);
    expect(lines[2]).toBe(`${PEACE} A Mech. Infantry costs little.`);
    expect(lines.join(' ')).not.toMatch(/spear/i);
    await emptyCity(page, { techs: ['tactics', 'conscription', 'feudalism', 'gunpowder'], shields: true });
    lines = await guardDebate(page);
    expect(lines[2]).toBe(`${PEACE} A unit of Alpine Troops costs little.`);
  });

  test('a city that cannot support any new unit: generic "A garrison costs little."', async ({ page }) => {
    await tiny(page);
    await emptyCity(page, { techs: 'all', shields: false });
    const lines = await guardDebate(page);
    expect(lines[2]).toBe(`${PEACE} A garrison costs little.`);
    expect(lines.join(' ')).not.toMatch(/spear/i);
  });

  test('martial-law "Order" debate: no era-bound weapon ("Soldiers quiet a street")', () => {
    const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
    const p = g.config.playerCivId;
    g.playerCiv.government = 'communism' as any;
    g.playerCiv.anarchyTurns = 0;
    g.playerCiv.atWar = [];
    g.playerCiv.techs = TECHS.map((t) => t.id);
    const city = g.cities.find((c) => c.civId === p)!;
    const lines = councilAdvice(g, 0).map((l) =>
      l.id === 'domestic' ? { ...l, topic: `disorder-${city.id}`, cityId: city.id, mood: 'worried' as const } : l.id === 'military' ? { ...l, mood: 'neutral' as const } : l
    );
    const d = councilDebate(g, lines);
    expect(d?.topic).toBe('order');
    expect(d!.lines[2]!.text).toBe('Soldiers quiet a street, not a people. They will riot again the moment you march away.');
    expect(d!.lines.map((l) => l.text).join(' ')).not.toMatch(/spear/i);
  });
});
