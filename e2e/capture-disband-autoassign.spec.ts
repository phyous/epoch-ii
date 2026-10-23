import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planWorkedTiles, registerCityRules, calcCityYield } from '../src/game/economy';
import { unitPlural, plural } from '../src/game/plural';
import type { City, Tile } from '../src/game/types';
import type { GameMap } from '../src/game/map';

/**
 * QA b166-49/50/51 (Egypt, T1571–T1579, on fa42eec; saves in e2e/fixtures, from QA's
 * saves.json):
 *  SILENT-DISBAND-ON-CAPTURE (Medium) — Giza fell at T1572 and its Alpine Troops, the only
 *    unit garrisoning Memphis, were disbanded (Civ II: units a lost city supports go with
 *    it). The player only read "1 unit supported by Giza disbanded.": no type, no place,
 *    nothing about Memphis being left empty.
 *  AUTOASSIGN-STARVE-WORSE (Medium) — with no surplus reachable the planner dropped its food
 *    guard and went by score: Thebes (size 15, box 0) went from a reachable 0/turn back to
 *    −1 (Desert 0/1/3 beat Swamp 1/0/0 on shields and trade); Elephantine stayed at −2.
 *  AUTOASSIGN-FOREIGN-TILE (Low) — Auto-assign worked tiles the city grid shows as "Can't
 *    work / Inside … land" (Elephantine on (1,−2), New Chicago's land): the grid blocked
 *    foreign territory, the engine did not.
 */
type W = Window & { __epochGame: any; __epochApp: any };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', `${name}.save.json`), 'utf8'));

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** Load one of QA's saves (the Load Game path: Game.tryLoad via App.loadFromSlot). */
async function loadSave(page: Page, name: string): Promise<void> {
  await boot(page);
  const f = fixture(name);
  const ok = await page.evaluate((f) => {
    const w = window as unknown as W;
    localStorage.setItem(f.key, f.value);
    const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index') || '{}');
    idx[f.key] = f.meta;
    localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
    w.__epochApp.hideOverlay();
    return w.__epochApp.loadFromSlot(f.key);
  }, f);
  expect(ok).toBe(true);
  expect(await page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(f.meta.turn);
}

// ---------------------------------------------------------------------------------------
test.describe('SILENT-DISBAND-ON-CAPTURE', () => {
  test("QA's repro (b166-50-end): Giza falls; the City lost dialog, the turn report and the notices name the Alpine Troops and say Memphis is undefended", async ({ page }) => {
    test.setTimeout(240_000);
    await loadSave(page, 'b166-50-end');
    const before = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const memphis = g.cities.find((c: any) => c.name === 'Memphis');
      const giza = g.cities.find((c: any) => c.name === 'Giza');
      const here = g.units.filter((u: any) => u.x === memphis.x && u.y === memphis.y);
      return { here: here.map((u: any) => ({ type: u.typeId, home: u.homeCityId })), giza: giza.id, pid: g.config.playerCivId, gizaCiv: giza.civId };
    });
    // Memphis's only unit is an Alpine Troops supported by Giza.
    expect(before.here).toEqual([{ type: 'alpine', home: before.giza }]);
    expect(before.gizaCiv).toBe(before.pid);
    // QA: the RNG is reseeded on load; one draw before End Turn makes the Japanese take Giza.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochGame.rng.next();
      w.__epochApp.doEndTurnNow();
    });
    const line = 'Alpine Troops in Memphis (supported by Giza) disbanded. Memphis is undefended.';
    const modal = page.getByTestId('city-loss-alert');
    await expect(modal).toBeVisible({ timeout: 120_000 });
    await expect(modal.locator('.loss-line').first()).toContainText('Giza has fallen to the Japanese!');
    await expect(page.getByTestId('city-loss-disbanded')).toHaveCount(1);
    await expect(page.locator('[data-testid="city-loss-disbanded"] li')).toHaveText([line]);
    const after = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const memphis = g.cities.find((c: any) => c.name === 'Memphis');
      return {
        memphisUnits: g.units.filter((u: any) => u.x === memphis.x && u.y === memphis.y).length,
        memphisMine: memphis.civId === g.config.playerCivId,
        log: g.logEntries.filter((e: any) => /supported by Giza/.test(e.text)).map((e: any) => ({ text: e.text, x: e.x, y: e.y, civIds: e.civIds })),
        mx: memphis.x,
        my: memphis.y,
      };
    });
    expect(after.memphisMine).toBe(true);
    expect(after.memphisUnits).toBe(0);
    // The log line names the unit and where it stood (pinned to Memphis), never a bare count.
    expect(after.log).toEqual([{ text: line, x: after.mx, y: after.my, civIds: [before.pid] }]);
    await page.getByTestId('btn-loss-ok').click();
    // Turn report: right under "Giza has fallen…", within the rows shown.
    const report = page.getByTestId('turn-report');
    await expect(report).toBeVisible({ timeout: 60_000 });
    const rows = report.locator('.turn-report-text');
    await expect(rows.filter({ hasText: line })).toHaveCount(1);
    const texts = await rows.allTextContents();
    const fell = texts.findIndex((t) => t.startsWith('Giza has fallen'));
    expect(fell).toBeGreaterThanOrEqual(0);
    expect(texts[fell + 1]).toBe(line);
    // Notification stack: the same line, as a "war" notice (a city left undefended).
    const items = await page.evaluate(() => (window as unknown as W).__epochApp.notifs.items.map((n: any) => ({ text: n.text, kind: n.kind, cityId: n.cityId })));
    const memphisId = await page.evaluate(() => (window as unknown as W).__epochGame.cities.find((c: any) => c.name === 'Memphis').id);
    expect(items).toContainEqual({ text: line, kind: 'war', cityId: memphisId });
  });

  /**
   * Player city A (supporting the units) next to its own cities B and C on the tiny map:
   * B holds only units A supports (2 Warriors, an Engineers), C a Warrior from A and one of
   * its own; one more Warrior from A stands in the field.
   */
  async function stage(page: Page) {
    await boot(page);
    return page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const pid = g.config.playerCivId;
      const a = g.cities.find((c: any) => c.civId === pid);
      // Two more player cities on free land nearby.
      const spots: { x: number; y: number }[] = [];
      for (let r = 3; r <= 8 && spots.length < 3; r++)
        for (let dy = -r; dy <= r && spots.length < 3; dy++)
          for (let dx = -r; dx <= r && spots.length < 3; dx++) {
            const x = a.x + dx;
            const y = a.y + dy;
            const t = g.map.tiles[y]?.[x];
            if (!t || t.terrain === 'ocean' || g.cityAt(x, y) || g.unitsAt(x, y).length) continue;
            if (spots.some((s) => Math.max(Math.abs(s.x - x), Math.abs(s.y - y)) < 2)) continue;
            if (g.cities.some((c: any) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) < 3)) continue;
            spots.push({ x, y });
          }
      const b = g.spawnCity(pid, spots[0]!.x, spots[0]!.y);
      const c = g.spawnCity(pid, spots[1]!.x, spots[1]!.y);
      const field = spots[2]!;
      // Only the units staged below are supported by A.
      for (const u of g.units) if (u.homeCityId === a.id) u.homeCityId = null;
      g.units = g.units.filter((u: any) => !(u.civId === pid && ((u.x === b.x && u.y === b.y) || (u.x === c.x && u.y === c.y) || (u.x === field.x && u.y === field.y))));
      const mk = (type: string, at: { x: number; y: number }, home: any) => {
        const u = g.spawnUnit(pid, type, at.x, at.y);
        u.homeCityId = home.id;
        return u.id;
      };
      const ids = [mk('warrior', b, a), mk('engineers', b, a), mk('warrior', b, a), mk('warrior', c, a), mk('warrior', c, c), mk('warrior', field, a)];
      const enemy = g.civs.find((v: any) => v.id !== pid && v.alive && !v.isBarbarian).id;
      return { a: { id: a.id, name: a.name }, b: { id: b.id, name: b.name }, c: { id: c.id, name: c.name }, field, near: g.combatPlaceLabel(field.x, field.y, a), ids, enemy, pid };
    });
  }

  const expected = (s: Awaited<ReturnType<typeof stage>>) => [
    `2 Warriors in ${s.b.name} (supported by ${s.a.name}) disbanded. ${s.b.name} is undefended.`,
    `Engineers in ${s.b.name} (supported by ${s.a.name}) disbanded.`,
    `Warrior in ${s.c.name} (supported by ${s.a.name}) disbanded.`,
    // b188: field units are placed 'near' the nearest standing city (combatPlaceLabel), never raw coords.
    `Warrior ${s.near} (supported by ${s.a.name}) disbanded.`,
  ];

  test('revolt path: one line per unit type and place, "<City> is undefended." once, on the last defender line, only for the emptied city', async ({ page }) => {
    const s = await stage(page);
    const r = await page.evaluate((s) => {
      const g = (window as unknown as W).__epochGame;
      const a = g.cities.find((c: any) => c.id === s.a.id);
      const n = g.logEntries.length;
      const ok = g.revoltCity(a, s.enemy);
      return {
        ok,
        lines: g.logEntries.slice(n).map((e: any) => e.text),
        left: s.ids.filter((id: number) => g.units.some((u: any) => u.id === id)),
        disbands: g.playerLossDisbands.map((d: any) => ({ city: d.city, lines: d.lines.map((l: any) => l.text) })),
        alerts: [...g.playerCityLossAlerts],
      };
    }, s);
    expect(r.ok).toBe(true);
    // Only C's own Warrior is left (Civ II: every unit A supported is disbanded).
    expect(r.left).toEqual([s.ids[4]]);
    expect(r.lines.slice(0, 4)).toEqual(expected(s));
    expect(r.lines.filter((l) => / is undefended\./.test(l))).toHaveLength(1);
    expect(r.disbands).toEqual([{ city: s.a.name, lines: expected(s) }]);
    expect(r.alerts).toHaveLength(1);
    expect(r.alerts[0]).toMatch(new RegExp(`^${s.a.name} revolted and joined `));
    // The City lost dialog lists them under the loss.
    await page.evaluate(() => (window as unknown as W).__epochApp.afterTurn());
    await expect(page.getByTestId('city-loss-alert')).toBeVisible();
    await expect(page.locator('[data-testid="city-loss-disbanded"] li')).toHaveText(expected(s));
    await expect(page.getByTestId('city-loss-note')).toHaveText('Units supported by a lost city are disbanded, and its wonders pass to the new owner.');
  });

  test('capture path: the same lines, and the AI is told nothing (no log, no dialog list)', async ({ page }) => {
    const s = await stage(page);
    const r = await page.evaluate((s) => {
      const g = (window as unknown as W).__epochGame;
      const a = g.cities.find((c: any) => c.id === s.a.id);
      a.size = Math.max(a.size, 3);
      g.units = g.units.filter((u: any) => !(u.x === a.x && u.y === a.y));
      const by = g.spawnUnit(s.enemy, 'warrior', a.x, a.y);
      const n = g.logEntries.length;
      g.captureCity(a, by);
      return { lines: g.logEntries.slice(n).map((e: any) => e.text), owner: a.civId, disbands: g.playerLossDisbands.map((d: any) => d.lines.map((l: any) => l.text)) };
    }, s);
    expect(r.owner).toBe(s.enemy);
    expect(r.lines.slice(0, 4)).toEqual(expected(s));
    expect(r.disbands).toEqual([expected(s)]);
    // An AI city changing hands: its units go quietly, as before.
    const ai = await page.evaluate((s) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.civId === s.enemy && c.id !== s.a.id);
      const u = g.spawnUnit(s.enemy, 'warrior', city.x, city.y);
      u.homeCityId = city.id;
      const n = g.logEntries.length;
      const before = g.playerLossDisbands.length;
      g.revoltCity(city, s.pid);
      return { disbandLines: g.logEntries.slice(n).filter((e: any) => /disbanded/.test(e.text)).length, added: g.playerLossDisbands.length - before };
    }, s);
    expect(ai).toEqual({ disbandLines: 0, added: 0 });
  });

  test('unit names pluralise for counted groups', () => {
    expect(plural(2, 'Rifleman', unitPlural('Rifleman'))).toBe('2 Riflemen');
    expect(plural(3, 'Alpine Troops', unitPlural('Alpine Troops'))).toBe('3 Alpine Troops');
    expect(plural(2, 'Armor', unitPlural('Armor'))).toBe('2 Armor');
    expect(plural(2, 'Mech. Infantry', unitPlural('Mech. Infantry'))).toBe('2 Mech. Infantry');
    expect(plural(2, 'Warrior', unitPlural('Warrior'))).toBe('2 Warriors');
    expect(plural(2, 'Musketman', unitPlural('Musketman'))).toBe('2 Musketmen');
  });
});

// ---------------------------------------------------------------------------------------
/** A city's net food and mood as the engine (and the city screen) computes them. */
const cityNow = (page: Page, name: string) =>
  page.evaluate((name) => {
    const g = (window as unknown as W).__epochGame;
    const c = g.cities.find((x: any) => x.name === name);
    const m = g.arrangementMood({ ...c, worked: c.worked.map((o: any) => ({ ...o })), specialists: { ...c.specialists } });
    return {
      id: c.id,
      size: c.size,
      food: m.food,
      order: m.unhappy + 2 * m.angry <= m.happy,
      happy: m.happy,
      specs: c.specialists.entertainer + c.specialists.taxman + c.specialists.scientist,
      worked: c.worked.map((o: any) => `${o.dx},${o.dy}`),
    };
  }, name);

/**
 * The most net food any in-order arrangement reaches (0–2 entertainers), by brute force over
 * the radius tiles the engine lets the city work (Game.blockedTiles).
 */
const bestFoodInOrder = (page: Page, name: string) =>
  page.evaluate((name) => {
    const g = (window as unknown as W).__epochGame;
    const c = g.cities.find((x: any) => x.name === name);
    const b = g.blockedTiles(c);
    const legal: { dx: number; dy: number }[] = [];
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if ((!dx && !dy) || (Math.abs(dx) === 2 && Math.abs(dy) === 2)) continue;
        const x = (((c.x + dx) % g.map.width) + g.map.width) % g.map.width;
        const y = c.y + dy;
        if (y < 0 || y >= g.map.height) continue;
        const k = `${x},${y}`;
        if (b.units.has(k) || b.others.has(k) || b.foreign?.has(k)) continue;
        legal.push({ dx, dy });
      }
    let best = -Infinity;
    const pick: { dx: number; dy: number }[] = [];
    const walk = (start: number, need: number, ents: number) => {
      if (need === 0) {
        const m = g.arrangementMood({ ...c, worked: pick.map((o) => ({ ...o })), specialists: { entertainer: ents, taxman: 0, scientist: 0 } });
        if (m.unhappy + 2 * m.angry <= m.happy && m.food > best) best = m.food;
        return;
      }
      for (let i = start; i <= legal.length - need; i++) {
        pick.push(legal[i]!);
        walk(i + 1, need - 1, ents);
        pick.pop();
      }
    };
    for (let k = 0; k <= 2; k++) walk(0, Math.min(c.size - k, legal.length), c.size - Math.min(c.size - k, legal.length));
    return best;
  }, name);

async function autoAssign(page: Page, id: number): Promise<void> {
  await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
  await page.getByTestId('btn-city-autoassign').click();
}

test.describe('AUTOASSIGN-STARVE-WORSE', () => {
  test("QA's Thebes (b166-51-end: size 15, box 0, −1/turn): Auto-assign reaches 0/turn, all in order; from QA's manual 0 it stays 0", async ({ page }) => {
    test.setTimeout(180_000);
    await loadSave(page, 'b166-51-end');
    const t0 = await cityNow(page, 'Thebes');
    expect({ size: t0.size, food: t0.food, order: t0.order }).toEqual({ size: 15, food: -1, order: true });
    expect(await bestFoodInOrder(page, 'Thebes')).toBe(0);
    await autoAssign(page, t0.id);
    const t1 = await cityNow(page, 'Thebes');
    expect(t1.food).toBe(0);
    expect(t1.order).toBe(true);
    expect(t1.worked.length + t1.specs).toBe(15);
    await expect(page.getByTestId('yield-food-net')).toHaveText(/^[+±]?0$/);
    await expect(page.getByTestId('city-disorder')).toHaveCount(0);
    // QA's manual fix (Desert (1,−1) off, Swamp (−1,−2) on), then Auto-assign: never back to −1.
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.id === id);
      c.worked = [
        { dx: 0, dy: 1 }, { dx: 1, dy: 0 }, { dx: 2, dy: 1 }, { dx: -1, dy: 1 }, { dx: -2, dy: 0 }, { dx: -1, dy: -1 }, { dx: -1, dy: 0 }, { dx: -1, dy: 2 },
        { dx: 0, dy: 2 }, { dx: 1, dy: 2 }, { dx: 0, dy: -2 }, { dx: 1, dy: 1 }, { dx: 2, dy: 0 }, { dx: -1, dy: -2 }, { dx: 1, dy: -2 },
      ];
      c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      g.refreshCityMood(c);
      w.__epochApp.showCity();
    }, t0.id);
    expect((await cityNow(page, 'Thebes')).food).toBe(0);
    await page.getByTestId('btn-city-autoassign').click();
    const t2 = await cityNow(page, 'Thebes');
    expect(t2.food).toBe(0);
    expect(t2.order).toBe(true);
  });

  test("QA's Elephantine (b166-51-end: size 9, box 10): Auto-assign reaches the best in-order food (−1 or better), never −2", async ({ page }) => {
    test.setTimeout(180_000);
    await loadSave(page, 'b166-51-end');
    const e0 = await cityNow(page, 'Elephantine');
    expect(e0.size).toBe(9);
    const best = await bestFoodInOrder(page, 'Elephantine');
    expect(best).toBeGreaterThanOrEqual(-1);
    await autoAssign(page, e0.id);
    const e1 = await cityNow(page, 'Elephantine');
    expect(e1.order).toBe(true);
    expect(e1.food).toBe(best);
    expect(e1.food).toBeGreaterThanOrEqual(-1);
    expect(e1.food).toBeGreaterThanOrEqual(e0.food);
    expect(e1.worked.length + e1.specs).toBe(9);
    await expect(page.getByTestId('city-disorder')).toHaveCount(0);
  });

  test('planner: with no surplus in reach, food comes first (Swamp 1/0/0 over Desert·river·road 0/1/2)', () => {
    const tile = (x: number, y: number, terrain: string, extra: Record<string, unknown> = {}): Tile =>
      ({ x, y, terrain, river: false, riverMask: 0, road: false, rail: false, improvement: null, pollution: false, special: null, hut: false, explored: [], visible: [], ...extra }) as unknown as Tile;
    const tiles: Tile[][] = [];
    for (let y = 0; y < 9; y++) {
      const row: Tile[] = [];
      for (let x = 0; x < 9; x++) row.push(tile(x, y, 'glacier'));
      tiles.push(row);
    }
    tiles[4]![4] = tile(4, 4, 'grassland');
    tiles[4]![5] = tile(5, 4, 'desert', { river: true, road: true });
    tiles[4]![3] = tile(3, 4, 'swamp');
    const map: GameMap = { width: 9, height: 9, tiles };
    const civ = { id: 0, government: 'monarchy', anarchyTurns: 0, techs: [] as string[], taxRate: 4, scienceRate: 6, luxRate: 0 } as never;
    registerCityRules(map, { support: () => ({ shields: 0, food: 0 }), mood: () => ({ contentBase: 4, empirePenalty: 0, martialLaw: 0, militaryUnhappy: 0 }) as never, civOf: () => civ });
    const city = {
      id: 1, name: 'Thebes', civId: 0, x: 4, y: 4, size: 3, food: 0, shields: 0, production: null, buildings: [], happy: 0, content: 3, unhappy: 0,
      celebrating: false, disorderTurns: 0, tradeRoutes: [], pollutionLocal: 0, worked: [], specialists: { entertainer: 2, taxman: 0, scientist: 0 },
    } as unknown as City;
    // No surplus in reach (3 citizens eat 6).
    city.worked = [{ dx: -1, dy: 0 }];
    const swamp = calcCityYield(city, map, civ, 0).food;
    city.worked = [{ dx: 1, dy: 0 }];
    const desert = calcCityYield(city, map, civ, 0).food;
    expect(swamp).toBeLessThanOrEqual(0);
    expect(swamp).toBe(desert + 1);
    // One worker: the swamp, one food better (the old score took the desert's shield and trade).
    expect(planWorkedTiles(city, map, 1)).toEqual([{ dx: -1, dy: 0 }]);
    // Two workers take both (the plan never drops food for shields while starving).
    expect(planWorkedTiles(city, map, 2).map((o) => `${o.dx},${o.dy}`).sort()).toEqual(['-1,0', '1,0']);
  });
});

// ---------------------------------------------------------------------------------------
test.describe('AUTOASSIGN-FOREIGN-TILE', () => {
  /** Worked tiles inside another civ's land (Game.tileOwner), for every city of every civ. */
  const foreignWorked = (page: Page) =>
    page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const out: string[] = [];
      for (const c of g.cities)
        for (const o of c.worked) {
          const x = (((c.x + o.dx) % g.map.width) + g.map.width) % g.map.width;
          const owner = g.tileOwner(x, c.y + o.dy);
          if (owner !== null && owner !== c.civId) out.push(`${c.name}(${c.civId}) ${o.dx},${o.dy} → civ ${owner}`);
        }
      return out;
    });

  test("QA's Elephantine (b166-50-end): Auto-assign never works (1,−2), New Chicago's land; the grid and the engine agree", async ({ page }) => {
    test.setTimeout(180_000);
    await loadSave(page, 'b166-50-end');
    const e0 = await cityNow(page, 'Elephantine');
    const owner = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.id === id);
      return g.tileOwner(c.x + 1, c.y - 2);
    }, e0.id);
    expect(owner).not.toBe(await page.evaluate(() => (window as unknown as W).__epochGame.config.playerCivId));
    await autoAssign(page, e0.id);
    const e1 = await cityNow(page, 'Elephantine');
    expect(e1.worked).not.toContain('1,-2');
    expect(e1.worked.length + e1.specs).toBe(9);
    // The grid cannot work (1,−2) either (foreign land, now worked by New Chicago itself).
    const cell = page.locator('[data-testid="worked-tile"][data-dx="1"][data-dy="-2"]');
    await expect(cell).toHaveAttribute('data-state', /^(blocked|locked)$/);
    await expect(cell).toHaveAttribute('data-action', 'none');
    // Every foreign tile nobody works reads "Inside … land" on the grid — the engine's own rule.
    const foreign = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.id === id);
      const b = g.blockedTiles(c);
      const out: string[] = [];
      for (const [k] of b.foreign ?? new Map()) {
        if (b.others.has(k) || b.units.has(k)) continue;
        const [x, y] = k.split(',').map(Number);
        let dx = x - c.x;
        if (dx > g.map.width / 2) dx -= g.map.width;
        if (dx < -g.map.width / 2) dx += g.map.width;
        out.push(`${dx},${y - c.y}`);
      }
      return out;
    }, e0.id);
    expect(foreign.length).toBeGreaterThan(0);
    for (const k of foreign) {
      const [dx, dy] = k.split(',');
      const f = page.locator(`[data-testid="worked-tile"][data-dx="${dx}"][data-dy="${dy}"]`);
      await expect(f).toHaveAttribute('data-state', 'blocked');
      await expect(f.getByTestId('tile-action')).toContainText(/Inside \S+ land — can’t be worked\./);
    }
    // Every tile Auto-assign chose is one the grid shows as worked by this city.
    for (const k of e1.worked) {
      const [dx, dy] = k.split(',');
      await expect(page.locator(`[data-testid="worked-tile"][data-dx="${dx}"][data-dy="${dy}"]`)).toHaveAttribute('data-state', 'worked');
    }
    // Neither side works the other's land after a load (QA saw 22 such tiles, ours and the AI's).
    expect(await foreignWorked(page)).toEqual([]);
  });

  test("b166-51-end: Elephantine's three foreign tiles (and Palmyra's on our land) are released on load and their citizens re-placed", async ({ page }) => {
    test.setTimeout(180_000);
    await loadSave(page, 'b166-51-end');
    expect(await foreignWorked(page)).toEqual([]);
    const e = await cityNow(page, 'Elephantine');
    for (const k of ['1,-2', '2,1', '-2,0']) expect(e.worked).not.toContain(k);
    expect(e.worked.length + e.specs).toBe(9);
    // Re-placed after every city let go (Palmyra freed our Grassland (2,−1)): no worse fed
    // than the save's −2, though three of its tiles were foreign.
    expect(e.food).toBeGreaterThanOrEqual(-2);
    // End Turn keeps it that way (turn start re-checks every city).
    await page.evaluate(() => (window as unknown as W).__epochGame.endTurn());
    expect(await foreignWorked(page)).toEqual([]);
  });
});
