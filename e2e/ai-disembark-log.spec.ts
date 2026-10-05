import { test, expect, type Page } from '@playwright/test';

/**
 * AI-DISEMBARK-LEAKS-TO-PLAYER-LOG — AI cargo landings must not dump bare
 * "Spearman disembarked." into the player log / turn report / status ticker,
 * especially from fog. Visible landings use the civ adjective and a place;
 * fog landings stay silent. The player's own App "X landed." / toast paths
 * are unchanged.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

/** Ocean tile next to clear grassland, and a nearby player city name for "near X". */
async function coastPad(page: Page) {
  return page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    const home = g.cities.find((c: any) => c.civId === pid)!;
    // Carve a 3×2 ocean bay east of the capital, grassland on its west shore.
    const bx = Math.min(g.map.width - 5, home.x + 3);
    const by = Math.max(2, Math.min(g.map.height - 4, home.y));
    for (let y = by; y <= by + 1; y++) {
      for (let x = bx - 1; x <= bx + 2; x++) {
        const t = g.map.tiles[y][x];
        t.terrain = x >= bx ? 'ocean' : 'grassland';
        t.river = false;
        t.hut = false;
        t.special = null;
        t.improvement = null;
        t.road = false;
        t.rail = false;
        t.fortress = false;
        t.visible[pid] = true;
        t.explored[pid] = true;
      }
    }
    g.units = g.units.filter(
      (u: any) => !(u.x >= bx - 1 && u.x <= bx + 2 && u.y >= by && u.y <= by + 1 && u.civId !== pid)
    );
    // Keep player units off the pad so unloadBlock stays clear.
    for (const u of g.units) {
      if (u.x >= bx - 1 && u.x <= bx + 2 && u.y >= by && u.y <= by + 1) {
        u.x = home.x;
        u.y = home.y;
        u.embarkedOn = null;
      }
    }
    g.refreshVision(pid);
    return { shipX: bx, shipY: by, landX: bx - 1, landY: by, homeName: home.name, pid };
  });
}

test.describe('AI-DISEMBARK-LEAKS-TO-PLAYER-LOG', () => {
  test('visible AI landing: adjective + near city, off the status line; fog: silent; player: ticker', async ({
    page,
  }) => {
    await boot(page);
    const pad = await coastPad(page);

    const r = await page.evaluate((pad) => {
      const g = (window as unknown as W).__epochGame;
      const foe = g.civs.find((c: any) => c.id !== pad.pid && c.alive && !c.isBarbarian)!;
      const ship = g.spawnUnit(foe.id, 'trireme', pad.shipX, pad.shipY);
      const cat = g.spawnUnit(foe.id, 'catapult', pad.shipX, pad.shipY);
      ship.cargo = [cat.id];
      cat.embarkedOn = ship.id;
      // Meet them so fog-of-diplomacy is not the filter — visibility is.
      const me = g.civs[pad.pid];
      if (Array.isArray(me.met) && !me.met.includes(foe.id)) me.met.push(foe.id);

      const out: Record<string, unknown> = { foeAdj: g.unitLabel(cat).split(' ')[0], home: pad.homeName };

      // Visible landing: history only, never the ticker, never bare "disembarked".
      g.statusMessage = 'KEEP';
      g.logEntries = g.logEntries.filter((e: any) => !/disembarked|landed/.test(e.text));
      const okVis = g.disembark(ship, pad.landX, pad.landY, cat.id);
      out.visibleOk = okVis;
      out.visibleStatus = g.statusMessage;
      out.visibleLog = g.logEntries
        .filter((e: any) => /landed|disembarked/i.test(e.text))
        .map((e: any) => e.text);
      // Clear the shore so the fog landing is not blocked by the Catapult.
      g.units = g.units.filter((u: any) => u.id !== cat.id);

      // Reload cargo for the fog case.
      const ship2 = g.spawnUnit(foe.id, 'trireme', pad.shipX, pad.shipY);
      const spear = g.spawnUnit(foe.id, 'spearman', pad.shipX, pad.shipY);
      ship2.cargo = [spear.id];
      spear.embarkedOn = ship2.id;
      for (const row of g.map.tiles) for (const t of row) t.visible[pad.pid] = false;
      g.statusMessage = 'KEEP';
      g.logEntries = g.logEntries.filter((e: any) => !/disembarked|landed/.test(e.text));
      const okFog = g.disembark(ship2, pad.landX, pad.landY, spear.id);
      out.fogOk = okFog;
      out.fogStatus = g.statusMessage;
      out.fogLog = g.logEntries
        .filter((e: any) => /landed|disembarked/i.test(e.text))
        .map((e: any) => e.text);

      // Player landing still reaches the ticker (logFor → log).
      g.units = g.units.filter((u: any) => u.id !== spear.id);
      for (const row of g.map.tiles)
        for (const t of row) {
          t.visible[pad.pid] = true;
          t.explored[pad.pid] = true;
        }
      const pShip = g.spawnUnit(pad.pid, 'trireme', pad.shipX, pad.shipY);
      const war = g.spawnUnit(pad.pid, 'warrior', pad.shipX, pad.shipY);
      pShip.cargo = [war.id];
      war.embarkedOn = pShip.id;
      g.statusMessage = 'KEEP';
      g.logEntries = g.logEntries.filter((e: any) => !/disembarked|landed/.test(e.text));
      const okMine = g.disembark(pShip, pad.landX, pad.landY, war.id);
      out.mineOk = okMine;
      out.mineStatus = g.statusMessage;
      out.mineLog = g.logEntries
        .filter((e: any) => /landed|disembarked/i.test(e.text))
        .map((e: any) => e.text);

      return out;
    }, pad);

    expect(r.visibleOk).toBe(true);
    expect(r.visibleStatus).toBe('KEEP');
    expect(r.visibleLog as string[]).toHaveLength(1);
    expect((r.visibleLog as string[])[0]).toMatch(
      new RegExp(`^${r.foeAdj} Catapult landed near .+\\.$`)
    );
    expect((r.visibleLog as string[])[0]).not.toMatch(/disembarked/i);

    expect(r.fogOk).toBe(true);
    expect(r.fogStatus).toBe('KEEP');
    expect(r.fogLog).toEqual([]);

    expect(r.mineOk).toBe(true);
    expect(String(r.mineStatus)).toMatch(/Warrior landed near /);
    expect(String(r.mineStatus)).not.toMatch(/disembarked/i);
    expect(r.mineLog as string[]).toHaveLength(1);
    expect((r.mineLog as string[])[0]).toMatch(/Warrior landed near /);
  });
});
