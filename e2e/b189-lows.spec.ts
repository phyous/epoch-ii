import { test, expect } from '@playwright/test';
import { headless, tiny, type W } from './b176-helpers';
import { ensureDiplo, patienceLeft } from '../src/game/diplomacy';

/**
 * b189 (b180-11 lows):
 *  PATIENCE-CARRIES-OVER       Civ II: a leader's patience is per turn; envoys spent last turn
 *                              no longer count (only an exhausted leader stays closed for a while).
 *  BUILT-STAYS-IN-PRODUCTION   an improvement the city already has is dropped from production and
 *                              its shields carry to the next queued item; it cannot be chosen again.
 *  PLACE-LABEL-NO-COORDS       Goto / sighted / barbarian lines name a place, never "(x, y)".
 *  PLACE-LABEL-SAME-MOMENT     a fight's report card names the same place as its log line.
 */

test('PATIENCE-CARRIES-OVER: patience spent last turn is whole again; an exhausted leader stays closed', () => {
  const { g, e } = headless();
  const d = ensureDiplo(g) as any;
  d.patience = { [e]: { refused: 1, since: g.turn } };
  expect(patienceLeft(g, e)).toBe(2);
  g.turn += 1;
  expect(patienceLeft(g, e)).toBe(3);
  d.patience = { [e]: { refused: 3, since: g.turn } };
  g.turn += 2;
  expect(patienceLeft(g, e)).toBe(0);
});

test('BUILT-STAYS-IN-PRODUCTION: Walls already built leave production, shields go to the next item', () => {
  const { g, p } = headless();
  const c = g.cities.find((x) => x.civId === p)!;
  c.buildings = [...c.buildings.filter((b) => b !== 'walls'), 'walls'];
  c.production = 'walls';
  c.shields = 7;
  c.queue = ['warrior'];
  expect(g.cityCanProduce(c, 'walls')).toBe(false);
  g.scrubIllegalProduction(c);
  expect(c.production).toBe('warrior');
  expect(c.shields).toBe(7);
  expect(g.logEntries.some((l) => /Walls is already built here/.test(l.text))).toBe(true);
});

test('PLACE-LABEL-NO-COORDS: a Goto order line names the nearest known city, not coordinates', () => {
  const { g, p } = headless();
  const c = g.cities.find((x) => x.civId === p)!;
  const u = g.units.find((x) => x.civId === p && !g.getUnitType(x.typeId).settler) ?? g.spawnUnit(p, 'warrior', c.x, c.y);
  const n0 = g.logEntries.length;
  let ordered = false;
  for (let dx = 2; dx <= 4 && !ordered; dx++) for (const dy of [0, 1, -1, 2]) {
    if (ordered) break;
    const x = c.x + dx, y = c.y + dy;
    const t: any = Array.isArray((g.map.tiles as any)[0]) ? (g.map.tiles as any)[y]?.[x] : null;
    if (!t || /ocean|sea|lake/.test(t.terrain)) continue;
    ordered = !!(g as any).setGoto(u, x, y);
  }
  const lines = g.logEntries.slice(n0).map((l) => l.text).filter((t) => /ordered to Goto/.test(t));
  expect(lines.length).toBeGreaterThan(0);
  for (const t of lines) {
    expect(t).not.toMatch(/\(\d+, ?\d+\)/);
    expect(t).toMatch(/ordered to Goto (near|in) \w+/);
  }
});

test('PLACE-LABEL-SAME-MOMENT: a fight report card names the place its log line named, even once another city is known', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const app = w.__epochApp;
    const p = g.config.playerCivId;
    const theirs = g.cities.find((c: any) => c.civId !== p);
    const land = (x: number, y: number) => { const t = g.map.tiles[y]?.[x]; return t && !/ocean|sea|lake/.test(t.terrain) && !g.cityAt(x, y); };
    let at: any = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (!at && land(theirs.x + dx, theirs.y + dy)) at = { x: theirs.x + dx, y: theirs.y + dy };
    g.map.tiles[theirs.y][theirs.x].explored[p] = false;
    const mine = g.spawnUnit(p, 'warrior', at.x, at.y);
    const foe = g.spawnUnit(theirs.civId, 'warrior', at.x, at.y);
    const n = app.combatHistory.length;
    const result: any = { attackerWins: true, attackerDied: false, defenderDied: true, log: '', feedback: { attackerName: 'Warriors', defenderName: 'Warriors', attack: 1, defense: 1, damageToAttacker: 0, damageToDefender: 10 } };
    g.recordCombat(result, theirs.civId, p, at, { attacker: foe, defender: mine });
    const log = g.logEntries[g.logEntries.length - 1].text;
    g.map.tiles[theirs.y][theirs.x].explored[p] = true;
    const cards = app.describeTurnDiff({ snap: app.snapshotPlayer(), battles: app.combatHistory.slice(n), pollution: [] });
    return { log, card: cards.find((c: any) => c.kind === 'combat')?.text ?? '', hidden: theirs.name };
  });
  const place = /(near|in) [A-Z][\w-]*/.exec(r.log)?.[0];
  expect(place).toBeTruthy();
  expect(place).not.toContain(r.hidden);
  expect(r.card).toContain(place!);
});
