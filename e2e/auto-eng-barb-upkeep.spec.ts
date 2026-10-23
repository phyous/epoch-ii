import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { BARBARIAN_CIV_ID } from '../src/game/types';
import { calcCityYield } from '../src/game/economy';

/**
 * QA (Egypt T1059-1067, saves fgb152-end / fgb153-end):
 *  1 AUTO-ENGINEERS-WALK-INTO-BARBS     2 unit-loss grammar for plural names ("Engineers were")
 *  3 BARB-ULTIMATUM-REFUSAL-REPORT-LATE 4 UPKEEP-DISBANDS-LAST-DEFENDER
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

/** Open grassland around the player's first city (no rivers, huts or foreign units). */
const field = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const p = g.config.playerCivId;
    const home = g.cities.find((c: any) => c.civId === p);
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -5; dx <= 6; dx++) {
        const t = g.map.tiles[home.y + dy]?.[home.x + dx];
        if (!t) continue;
        t.terrain = 'grassland';
        t.river = false;
        t.hut = false;
        t.pollution = false;
        if (dx !== 0 || dy !== 0) {
          t.improvement = null;
          t.road = false;
        }
        t.visible[p] = true;
      }
    g.units = g.units.filter((u: any) => Math.abs(u.x - home.x) > 6 || Math.abs(u.y - home.y) > 3 || (u.civId === p && u.x === home.x && u.y === home.y));
    g.cities = g.cities.filter((c: any) => c === home || Math.abs(c.x - home.x) > 7 || Math.abs(c.y - home.y) > 4);
    return { p, hx: home.x, hy: home.y, homeId: home.id, homeName: home.name, barb: !!g.civs[19] };
  });

test.describe('AUTO-ENGINEERS-WALK-INTO-BARBS', () => {
  test('a hostile counts as a threat within its move range (Cavalry: 2 tiles), barbarians included', async ({ page }) => {
    await tiny(page);
    const f = await field(page);
    expect(f.barb).toBe(true);
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const eng = g.spawnUnit(f.p, 'engineers', f.hx - 2, f.hy);
      const out: Record<string, boolean> = {};
      const probe = (type: string, dx: number) => {
        const o = g.spawnUnit(19, type, eng.x + dx, eng.y);
        const hit = g.autoWorkThreat(eng);
        g.removeUnit(o);
        return hit?.id === o.id;
      };
      out.cav2 = probe('cavalry', -2);
      out.cav3 = probe('cavalry', -3);
      out.war2 = probe('warrior', -2);
      out.war1 = probe('warrior', -1);
      // Our own city is a safe tile.
      g.spawnUnit(19, 'cavalry', f.hx + 2, f.hy);
      out.city = !!g.autoWorkThreat(eng, f.hx, f.hy);
      return out;
    }, f);
    expect(r).toEqual({ cav2: true, cav3: false, war2: false, war1: true, city: false });
  });

  test('Engineers on Auto with Barbarian Cavalry 2 tiles away stop (even a foe seen before) and fall back', async ({ page }) => {
    await tiny(page);
    const f = await field(page);
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const eng = g.spawnUnit(f.p, 'engineers', f.hx + 2, f.hy);
      const cav = g.spawnUnit(19, 'cavalry', f.hx + 4, f.hy);
      eng.orders = 'auto';
      eng.movesLeft = g.unitMaxMoves(f.p, 'engineers');
      // QA: the raiders were already in view when the crew was set to Auto.
      eng.knownFoes = [cav.id];
      const before = g.logEntries.length;
      g.interruptOrdersNearEnemies(f.p);
      g.runStandingOrders(f.p);
      const lines = g.logEntries.slice(before).map((e: any) => e.text);
      const d = Math.max(Math.abs(eng.x - cav.x), Math.abs(eng.y - cav.y));
      return { orders: eng.orders, activity: eng.activity, inCity: eng.x === f.hx && eng.y === f.hy, d, alive: g.units.includes(eng), lines };
    }, f);
    expect(r.alive).toBe(true);
    expect(r.orders).not.toBe('auto');
    expect(r.activity ?? null).toBeNull();
    expect(r.inCity || r.d > 2, JSON.stringify(r)).toBe(true);
    expect(r.lines.join(' | ')).toMatch(/Auto-work Engineers (?:near|in) \w+ stopped: Barbarian Cavalry sighted (?:near|in) \w+; fell back to /);
  });

  test("an automated crew does not walk to a job inside a hostile's reach", async ({ page }) => {
    await tiny(page);
    const f = await field(page);
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const home = g.cities.find((c: any) => c.id === f.homeId);
      // The only job left: a road on the one worked tile, (+2, 0); everything else is done.
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[f.hy + dy]?.[f.hx + dx];
          if (!t || (dx === 0 && dy === 0)) continue;
          t.road = true;
          t.improvement = 'irrigation';
        }
      const job = g.map.tiles[f.hy][f.hx + 2];
      job.road = false;
      job.improvement = null;
      home.worked = [{ dx: 2, dy: 0 }];
      // Cavalry 2 tiles past the job: out of reach of the crew, in reach of the job tile.
      const cav = g.spawnUnit(19, 'cavalry', f.hx + 4, f.hy);
      const eng = g.spawnUnit(f.p, 'engineers', f.hx - 2, f.hy);
      eng.orders = 'auto';
      eng.movesLeft = g.unitMaxMoves(f.p, 'engineers');
      const before = g.logEntries.length;
      g.runAutoWork(eng);
      const d = Math.max(Math.abs(eng.x - cav.x), Math.abs(eng.y - cav.y));
      const lines = g.logEntries.slice(before).map((e: any) => e.text);
      return { d, x: eng.x - f.hx, activity: eng.activity, orders: eng.orders, lines };
    }, f);
    expect(r.d, JSON.stringify(r)).toBeGreaterThan(2);
    expect(r.orders).not.toBe('auto');
    expect(r.lines.join(' | ')).toMatch(/Auto-work Engineers (?:near|in) \w+ stopped: Barbarian Cavalry sighted/);
  });

  test('a hostile that comes into view mid-route stops the crew short of its reach', async ({ page }) => {
    await tiny(page);
    const f = await field(page);
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const home = g.cities.find((c: any) => c.id === f.homeId);
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[f.hy + dy]?.[f.hx + dx];
          if (!t || (dx === 0 && dy === 0)) continue;
          t.road = true;
          t.improvement = 'irrigation';
        }
      const job = g.map.tiles[f.hy][f.hx + 2];
      job.road = false;
      job.improvement = null;
      home.worked = [{ dx: 2, dy: 0 }];
      const eng = g.spawnUnit(f.p, 'engineers', f.hx - 2, f.hy);
      // Unseen when the walk starts; revealed by the walk itself.
      const cav = g.spawnUnit(19, 'cavalry', f.hx + 4, f.hy);
      for (let dy = -3; dy <= 3; dy++) for (let dx = 3; dx <= 6; dx++) { const t = g.map.tiles[f.hy + dy]?.[f.hx + dx]; if (t) t.visible[f.p] = false; }
      const orig = g.moveUnit.bind(g);
      g.moveUnit = (u: any, x: number, y: number, ...rest: any[]) => {
        const ok = orig(u, x, y, ...rest);
        if (ok && u === eng && x >= f.hx) g.map.tiles[cav.y][cav.x].visible[f.p] = true;
        return ok;
      };
      eng.orders = 'auto';
      eng.movesLeft = g.unitMaxMoves(f.p, 'engineers');
      const before = g.logEntries.length;
      g.runAutoWork(eng);
      g.moveUnit = orig;
      const d = Math.max(Math.abs(eng.x - cav.x), Math.abs(eng.y - cav.y));
      const lines = g.logEntries.slice(before).map((e: any) => e.text);
      return { d, x: eng.x - f.hx, inCity: eng.x === f.hx && eng.y === f.hy, orders: eng.orders, lines };
    }, f);
    expect(r.inCity || r.d > 2, JSON.stringify(r)).toBe(true);
    expect(r.orders).not.toBe('auto');
    expect(r.lines.join(' | ')).toMatch(/stopped: Barbarian Cavalry sighted/);
  });
});

test.describe('unit-loss grammar: plural unit names', () => {
  test('battle cards and loss lines say "Your Engineers were …", singular units keep "was"', async ({ page }) => {
    await tiny(page);
    const out = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p);
      const x = home.x + 2;
      const y = home.y;
      const b = (defenderName: string, defenderDied: boolean) => ({
        seq: 1, turn: g.turn, attackerCivId: 19, defenderCivId: p, at: { x, y }, attackerName: 'Cavalry*', defenderName,
        attack: 3, defense: 2, damageToAttacker: 0, damageToDefender: defenderDied ? 20 : 5, attackerWins: true, attackerDied: false, defenderDied, stackLost: 0,
      });
      const atk = { ...b('Warrior', false), attackerCivId: p, defenderCivId: 19, attackerName: 'Alpine Troops', defenderName: 'Warrior', attackerWins: false, attackerDied: true };
      const empty = { units: [], land: new Map() };
      const t = (battles: any[], snap: any = empty) => app.describeTurnDiff({ snap, battles }, []).map((r: any) => r.text);
      g.spawnUnit(19, 'cavalry', x + 1, y);
      const lostSnap = { units: [{ id: 1e6, typeId: 'engineers', x, y, hp: 20 }], land: new Map() };
      return {
        eng: t([b('Engineers', true)]),
        engVet: t([b('Engineers*', true)]),
        dmg: t([b('Paratroopers', false)]),
        war: t([b('Warrior', true)]),
        atk: t([atk]),
        lost: t([], lostSnap),
      };
    });
    expect(out.eng[0]).toBe('Your Engineers were destroyed by the Barbarian Cavalry* near Rome.');
    expect(out.engVet[0]).toBe('Your Engineers* were destroyed by the Barbarian Cavalry* near Rome.');
    expect(out.dmg[0]).toBe('Your Paratroopers were damaged by the Barbarian Cavalry*.');
    expect(out.war[0]).toBe('Your Warrior was destroyed by the Barbarian Cavalry* near Rome.');
    expect(out.atk[0]).toMatch(/^Your Alpine Troops were destroyed attacking the Barbarian Warrior( (in|near) \w+| at \(\d+,\d+\))\.$/);
    // b186 CASUALTY-COORDS: the loss line names the nearest known city, never raw coordinates.
    expect(out.lost.join(' | ')).toContain('Your Engineers were lost near Rome.');
  });

  test('"Engineers have no moves left this turn." (not "has")', async ({ page }) => {
    await tiny(page);
    const f = await field(page);
    await page.evaluate((f) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const eng = g.spawnUnit(f.p, 'engineers', f.hx + 1, f.hy);
      eng.movesLeft = 0;
      g.selectedUnitId = eng.id;
      w.__epochApp.updateHUD();
      w.__epochApp.keyMoveSelected(1, 0);
    }, f);
    await expect(page.getByTestId('ui-toast')).toHaveText('Engineers have no moves left this turn.');
  });
});

test.describe('BARB-ULTIMATUM-REFUSAL-REPORT-LATE', () => {
  for (const pay of [false, true]) {
    test(`${pay ? 'paying' : 'refusing'} the ultimatum toasts now, is logged this turn, and is not in the next turn report`, async ({ page }) => {
      await tiny(page);
      const f = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        w.__epochApp.hideOverlay();
        const home = g.cities.find((c: any) => c.civId === g.config.playerCivId);
        return { homeId: home.id, homeName: home.name };
      });
      await page.evaluate((f) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        g.playerCiv.gold = 500;
        g.pendingRansom = { cityId: f.homeId, gold: 100 };
        w.__epochApp.maybeShowRansom(() => {});
      }, f);
      const dlg = page.getByTestId('ransom-dialog');
      await expect(dlg).toBeVisible();
      await dlg.getByRole('button', { name: pay ? 'Pay 100 gold' : 'Refuse' }).click();
      const line = pay ? `${f.homeName} paid the barbarians 100 gold; the raiders withdraw.` : "We refuse the barbarians' demand for 100 gold.";
      await expect(page.getByTestId('ui-toast')).toHaveText(line);
      const logged = await page.evaluate((line) => {
        const g = (window as unknown as W).__epochGame;
        const e = g.logEntries.find((x: any) => x.text === line);
        return { turn: e?.turn, now: g.turn };
      }, line);
      expect(logged.turn).toBe(logged.now);
      await page.evaluate(() => {
        const w = window as unknown as W;
        const app = w.__epochApp;
        app.productionPickerGate = false;
        app.sciencePickerGate = false;
        // Something else to report, so the report opens either way.
        const g = w.__epochGame;
        g.log('Scouts report barbarian campfires to the north.', 'info', undefined, [g.config.playerCivId]);
        app.hideOverlay();
        app.doEndTurn();
      });
      await expect.poll(() => page.evaluate((t) => (window as unknown as W).__epochGame.turn > t, logged.now)).toBe(true);
      const report = page.getByTestId('turn-report');
      await expect(report).toBeVisible();
      const texts = (await report.locator('.turn-report-text').allTextContents()).join(' | ');
      expect(texts).toContain('barbarian campfires');
      expect(texts).not.toContain(line);
    });
  }
});

/** One of the city's homed Warriors stands inside it (its only defender); `outside` more stand in the field. */
async function lastDefenderFixture(page: Page, o: { outside: number }) {
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === pid)!;
    g.units = g.units.filter((u: any) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y));
    city.production = 'warrior';
    city.shields = 0;
    const spawn = (x: number, y: number) => {
      const u = g.spawnUnit(city.civId, 'warrior', x, y);
      u.homeCityId = city.id;
      return u;
    };
    // The defender is the oldest unit (lowest id): the old pick took it first.
    const guard = spawn(city.x, city.y);
    const field: number[] = [];
    for (let i = 0; i < o.outside; i++) {
      const tx = city.x + (i % 2 ? -1 : 1);
      const ty = city.y + (i >= 2 ? 1 : 0);
      field.push(spawn(tx, ty).id);
    }
    // Upkeep one shield more than the city makes.
    const orig = g.citySupportCost.bind(g);
    let extra = 0;
    g.citySupportCost = (c: any) => {
      const s = orig(c);
      return c.id === city.id ? { ...s, shields: s.shields + extra } : s;
    };
    // Raise upkeep until the city is one shield short.
    while (extra < 60 && !w.__epochApp.foresightWarnings().some((x: any) => x.cityId === city.id && /unit upkeep/.test(x.text))) extra++;
    return { id: city.id, name: city.name, guard: guard.id, field, extra };
  }, o);
}

test.describe('UPKEEP-DISBANDS-LAST-DEFENDER', () => {
  test('the warning a turn ahead says the only defender goes and the city is left undefended', async ({ page }) => {
    await tiny(page);
    const f = await lastDefenderFixture(page, { outside: 0 });
    const warn = await page.evaluate((id) => (window as unknown as W).__epochApp.foresightWarnings().filter((x: any) => x.cityId === id && /unit upkeep/.test(x.text)).map((x: any) => x.text), f.id);
    expect(warn).toHaveLength(1);
    expect(warn[0]).toContain(`${f.name} cannot pay unit upkeep (−1 shield): Warrior, its only defender, will be disbanded next turn, leaving ${f.name} undefended.`);
    expect(warn[0]).toMatch(/shields/);
    expect(warn[0]).toMatch(/Work a tile with more shields|change production/i);
  });

  test('a player city short of upkeep disbands a field unit before its last defender', async ({ page }) => {
    await tiny(page);
    const f = await lastDefenderFixture(page, { outside: 1 });
    const warn = await page.evaluate((id) => (window as unknown as W).__epochApp.foresightWarnings().filter((x: any) => x.cityId === id && /unit upkeep/.test(x.text)).map((x: any) => x.text), f.id);
    expect(warn).toEqual([`${f.name} cannot pay unit upkeep (−1 shield): Warrior will be disbanded next turn.`]);
    const r = await page.evaluate((f) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === f.id)!;
      const order = g.upkeepDisbandOrder(city).map((u: any) => u.id);
      g.processCity(city);
      return { order, guard: g.units.some((u: any) => u.id === f.guard), field: f.field.filter((id: number) => g.units.some((u: any) => u.id === id)).length };
    }, f);
    expect(r.order[r.order.length - 1]).toBe(f.guard);
    expect(r.guard).toBe(true);
    expect(r.field).toBe(0);
  });

  test('an AI city uses the same order: the field unit goes, the last defender stays', () => {
    const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
    const pid = g.config.playerCivId;
    const city = g.cities.find((c) => c.civId !== pid && c.civId !== BARBARIAN_CIV_ID)!;
    const civ = g.civs[city.civId]!;
    g.units = g.units.filter((u) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y));
    city.production = 'warrior';
    city.shields = 0;
    const spawn = (x: number, y: number) => {
      const u = g.spawnUnit(city.civId, 'warrior', x, y);
      u.homeCityId = city.id;
      return u;
    };
    const guard = spawn(city.x, city.y);
    const fieldUnit = spawn(city.x + 1, city.y);
    const net = () => calcCityYield(city, g.map, civ, g.capitalDistance(city), g.cities).shields;
    const orig = g.citySupportCost.bind(g);
    const extra = Math.max(0, net()) + 1;
    g.citySupportCost = (c) => {
      const s = orig(c);
      return c.id === city.id ? { ...s, shields: s.shields + extra } : s;
    };
    expect(net()).toBe(-1);
    expect(g.upkeepDisbandPick(city, 1).map((u) => u.id)).toEqual([fieldUnit.id]);
    g.processCity(city);
    expect(g.units.includes(guard)).toBe(true);
    expect(g.units.includes(fieldUnit)).toBe(false);
  });
});

test.describe('gold at End Turn (QA: 3185 → 3191 with "+33" shown)', () => {
  test('GOLD-FORECAST-COINAGE: the HUD net counts Coinage, so it matches what End Turn adds to the treasury', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      app.hideOverlay();
      const civ = g.playerCiv;
      if (!civ.techs.includes('the_corporation')) civ.techs.push('the_corporation');
      const city = g.cities.find((c: any) => c.civId === civ.id);
      city.production = 'coinage';
      city.food = 0;
      // The scenario city is inland: processCity would drop its Port Facility mid-test.
      city.buildings = city.buildings.filter((b: string) => b !== 'port');
      civ.gold = 3185;
      const ng = app.netGold();
      app.updateHUD();
      const hud = document.querySelector('[data-testid="hud-gold-net"]')?.textContent ?? '';
      const before = civ.gold;
      // End Turn's economy for our civ: cities (Coinage), then taxes and building upkeep.
      for (const c of g.cities.filter((c: any) => c.civId === civ.id)) g.processCity(c);
      g.processCivEconomy(civ);
      return { net: ng.net, ng, coinage: ng.coinage, hud, gained: civ.gold - before };
    });
    expect(r.coinage).toBeGreaterThan(0);
    expect(r.gained, JSON.stringify(r)).toBe(r.net);
    expect(r.hud.replace('−', '-')).toBe(`${r.net >= 0 ? '+' : ''}${r.net}`);
  });
});
