import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { declareWar } from '../src/game/diplomacy';
import { resolveCombat, promotedClause } from '../src/game/combat';
import { tileImprovementAdds } from '../src/game/economy';

/**
 * QA on 0520d7b (copy):
 *  - COMBAT-PROMOTED-AMBIGUOUS: "Japanese veteran Artillery defeated Egyptian veteran Rifleman (promoted)."
 *    read as if the dead defender was promoted. The promotion is the winner's, named after
 *    the fight: "…; the Artillery is now a veteran." ("your Artillery" for ours).
 *  - PLURAL-SHIELDS: "(-1 shields)", "1 shields", "+1 shields to production", "Its 1 shields
 *    carry over", "Mine +1 shields"; the same bug for tiles, beakers, citizens, routes, turns.
 */
type W = Window & { __epochGame: any; __epochApp: any };

const JAPANESE = 11;
const EGYPTIAN = 1;

/** Headless tiny-scenario game (barbarians off) with `playerCivId` playing. */
function headless(playerCivId: number): { g: Game; p: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  return { g, p: g.config.playerCivId };
}

/** Clear grassland around (x, y), no units, no cities' worries. */
function clearAround(g: Game, x: number, y: number, r = 1): void {
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const t = g.map.tiles[y + dy]?.[x + dx];
      if (t) Object.assign(t, { terrain: 'grassland', river: false, improvement: null, hut: false, special: null });
    }
  g.units = g.units.filter((u) => Math.abs(u.x - x) > r || Math.abs(u.y - y) > r);
}

/**
 * One field fight between `atkCiv`'s `atkType` and `defCiv`'s `defType`, three tiles from
 * the player's capital. `attackerWins`: every round (and the promotion roll) goes to the
 * attacker; otherwise every round goes to the defender, which is then promoted.
 */
function fight(o: { player: number; atkCiv: number; defCiv: number; atkType: string; defType: string; attackerWins: boolean; defVet?: boolean }) {
  const { g, p } = headless(o.player);
  // The tiny scenario seats the player and the next civ; QA's pair is Japanese vs Egyptian.
  for (const id of [o.atkCiv, o.defCiv]) g.civs[id]!.alive = true;
  declareWar(g.civs[o.atkCiv]!, g.civs[o.defCiv]!);
  const home = g.cities.find((c) => c.civId === p)!;
  const x = home.x + 3;
  const y = home.y;
  clearAround(g, x, y, 2);
  const def = g.spawnUnit(o.defCiv, o.defType, x, y);
  if (o.defVet) def.veteran = 1;
  const atk = g.spawnUnit(o.atkCiv, o.atkType, x - 1, y);
  (g.rng as any).next = o.attackerWins ? () => 0 : () => (atk.hp > 0 ? 0.999 : 0);
  const mark = g.logEntries.length;
  g.tryMoveOrAttack(atk, x, y);
  const lines = g.logEntries.slice(mark).map((l) => l.text).filter((t) => /defeated|repelled/.test(t));
  return { lines, atk, def, fb: g.lastCombatFeedback as any, p };
}

test.describe('COMBAT-PROMOTED-AMBIGUOUS', () => {
  test("QA's line: our Artillery wins and is promoted; the clause names our Artillery, not the dead Rifleman", () => {
    const r = fight({ player: JAPANESE, atkCiv: JAPANESE, defCiv: EGYPTIAN, atkType: 'artillery', defType: 'rifleman', attackerWins: true, defVet: true });
    expect(r.atk.veteran).toBe(1);
    expect(r.lines).toEqual(['Japanese veteran Artillery defeated Egyptian veteran Rifleman; your Artillery is now a veteran.']);
    // The combat panel reads the very same line.
    expect(r.fb.log).toBe(r.lines[0]);
    expect(r.fb.log).not.toMatch(/\(promoted\)/);
  });

  test("a rival's attacker that wins is 'the' Artillery", () => {
    const r = fight({ player: EGYPTIAN, atkCiv: JAPANESE, defCiv: EGYPTIAN, atkType: 'artillery', defType: 'rifleman', attackerWins: true, defVet: true });
    expect(r.lines).toEqual(['Japanese veteran Artillery defeated Egyptian veteran Rifleman near Thebes; the Artillery is now a veteran.']);
  });

  test('a defense win names the defender as the one promoted ("defender promoted" is gone)', () => {
    const ours = fight({ player: EGYPTIAN, atkCiv: JAPANESE, defCiv: EGYPTIAN, atkType: 'artillery', defType: 'rifleman', attackerWins: false });
    expect(ours.def.veteran).toBe(1);
    expect(ours.lines).toEqual(['Egyptian veteran Rifleman repelled Japanese Artillery; your Rifleman is now a veteran.']);
    expect(ours.fb.log).toBe(ours.lines[0]);
    const theirs = fight({ player: JAPANESE, atkCiv: JAPANESE, defCiv: EGYPTIAN, atkType: 'artillery', defType: 'rifleman', attackerWins: false });
    expect(theirs.lines).toEqual(['Egyptian veteran Rifleman repelled Japanese Artillery near Kyoto; the Rifleman is now a veteran.']);
  });

  test('PROMOTED-ENGINEERS-PLURAL: type names that look plural still use "is now a veteran"', () => {
    const r = fight({ player: JAPANESE, atkCiv: JAPANESE, defCiv: EGYPTIAN, atkType: 'alpine', defType: 'warrior', attackerWins: true });
    expect(r.lines).toEqual(['Japanese veteran Alpine Troops defeated Egyptian Warrior; your Alpine Troops is now a veteran.']);
    expect(promotedClause('Fanatics*')).toBe('the Fanatics is now a veteran');
    expect(promotedClause('Engineers', 'your')).toBe('your Engineers is now a veteran');
    expect(promotedClause('Artillery', 'your')).toBe('your Artillery is now a veteran');
  });

  test("resolveCombat's own log says who was promoted", () => {
    const { g, p } = headless(JAPANESE);
    const home = g.cities.find((c) => c.civId === p)!;
    clearAround(g, home.x + 3, home.y, 2);
    const tile = g.map.tiles[home.y]![home.x + 3]!;
    const enemy = g.cities.find((c) => c.civId !== p)!.civId;
    let a = g.spawnUnit(p, 'artillery', home.x + 2, home.y);
    let d = g.spawnUnit(enemy, 'rifleman', home.x + 3, home.y);
    (g.rng as any).next = () => 0;
    let r = resolveCombat(a, d, tile, undefined, g.rng);
    expect(r.veteranGained).toBe(true);
    expect(r.log).toBe('Artillery defeated Rifleman! The Artillery is now a veteran.');
    a = g.spawnUnit(p, 'artillery', home.x + 2, home.y);
    d = g.spawnUnit(enemy, 'rifleman', home.x + 3, home.y);
    (g.rng as any).next = () => (a.hp > 0 ? 0.999 : 0);
    r = resolveCombat(a, d, tile, undefined, g.rng);
    expect(r.defenderPromoted).toBe(true);
    expect(r.log).toBe('Rifleman repelled Artillery! The Rifleman is now a veteran.');
  });
});

test.describe('PLURAL-SHIELDS', () => {
  test('engine lines: disband refund, wonder carry-over, upkeep shortfall, Mine yield', () => {
    const { g, p } = headless(0);
    const city = g.cities.find((c) => c.civId === p)!;
    // Disband refund: half the cost, here 1 shield (a 3-shield unit).
    const wt = g.getUnitType('warrior');
    const cost = wt.cost;
    try {
      (wt as any).cost = 3;
      const u = g.spawnUnit(p, 'warrior', city.x, city.y);
      expect(g.disbandUnit(u)).toBe(`Warrior disbanded in ${city.name}: +1 shield to production.`);
      (wt as any).cost = 4;
      expect(g.disbandUnit(g.spawnUnit(p, 'warrior', city.x, city.y))).toBe(`Warrior disbanded in ${city.name}: +2 shields to production.`);
    } finally {
      (wt as any).cost = cost;
    }
    // Wonder race lost with a single shield in the box.
    const rival = g.cities.find((c) => c.civId !== p)!;
    city.production = 'pyramids';
    city.shields = 1;
    const mark = g.logEntries.length;
    g.loseWonderRace(city, rival, 'pyramids');
    const carry = g.logEntries.slice(mark).map((l) => l.text).join(' | ');
    expect(carry).toContain('Its 1 shield carries over free to another wonder (half if switched to anything else).');
    expect(carry).not.toMatch(/\b1 shields\b/);
    // Upkeep shortfall of one shield.
    expect(g.upkeepPlanText(city, { deficit: 1, net: -1, disband: [] } as any)).toBe(`${city.name} cannot pay unit upkeep (−1 shield).`);
    expect(g.upkeepPlanText(city, { deficit: 2, net: -2, disband: [] } as any)).toBe(`${city.name} cannot pay unit upkeep (−2 shields).`);
    // Tile tooltips: a mined Desert (+1) and a 1-shield special.
    const t = g.map.tiles[city.y]![city.x + 1]!;
    Object.assign(t, { terrain: 'desert', improvement: 'mine', special: null, river: false });
    expect(tileImprovementAdds(t, g.civs[p]!)).toContain('Mine +1 shield');
    Object.assign(t, { terrain: 'hills' });
    expect(tileImprovementAdds(t, g.civs[p]!)).toContain('Mine +3 shields');
  });

  test('city screen: worked-tile labels and the supported-units list say "1 shield" / "1 tile away"', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
      localStorage.setItem('epoch-ii-lp-hint', '9');
    });
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const f = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const pid = g.config.playerCivId;
      const civ = g.civs[pid];
      civ.government = 'senate'; // no free units: every unit costs a shield
      civ.anarchyTurns = 0;
      const city = g.cities.find((c: any) => c.civId === pid)!;
      g.units = g.units.filter((u: any) => u.homeCityId !== city.id && Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 3);
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t && (dx || dy)) Object.assign(t, { terrain: 'plains', pollution: false, special: null, river: false, improvement: null, road: false, rail: false, hut: false });
        }
      // A forest to swap in: TILE-SWAP-DELTA-ABSOLUTE shows the change (0 food +1 shield).
      Object.assign(g.map.tiles[city.y][city.x - 1], { terrain: 'forest' });
      city.size = 1;
      city.worked = [{ dx: 1, dy: 0 }];
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      const u = g.spawnUnit(pid, 'warrior', city.x + 1, city.y + 1);
      u.homeCityId = city.id;
      return { id: city.id, name: city.name };
    });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), f.id);
    const row = page.getByTestId('support-unit').first().locator('button');
    await expect(row).toHaveAttribute('title', /Warrior — 1 tile away — upkeep 1 shield\. /);
    const tile = page.locator('[data-testid="worked-tile"][data-dx="1"][data-dy="0"]');
    await expect(tile).toHaveAttribute('aria-label', /— 1 food, 1 shield, 0 trade\./);
    const idle = page.locator('[data-testid="worked-tile"][data-dx="-1"][data-dy="0"]');
    await expect(idle).toHaveAttribute('aria-label', /Work this tile: ±0 food \+1 shield\b(?!s), replaces Plains \(1 food 1 shield\)/);
    const html = await page.evaluate(() => document.querySelector('[data-testid="city-modal"]')?.outerHTML ?? document.body.outerHTML);
    expect(html).not.toMatch(/\b1 (shields|tiles|turns|citizens|beakers|bulbs|routes)\b/);
  });
});
