import { test, expect, type Page } from '@playwright/test';

/**
 * SPACESHIP-STUCK-AFTER-CONTINUE — after "Continue playing" ships still land (post-game).
 * HUD-TURN-HIDDEN-WITH-SPACE-CHIP — the desktop top bar never drops the turn number.
 * CITY-HEADER-GROWTH-ETA — the Growth header reads rapture next turn / the size cap.
 * BUILD-LIST-1T-AFTER-BUY — change-production ETAs do not count this turn's purchase.
 * BARB-CITY-NO-LABEL — known (fogged) foreign and barbarian cities keep a last-seen label.
 * RESEARCH-TOOLTIP-PHONE — the research ETA explanation is reachable by tapping the chip.
 * CELEBRATION-HINT-AT-ZERO-FOOD — the celebration hint does not promise +1 at 0 food.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page, url = '/?scenario=tiny'): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto(url);
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

/** Put a rival ship in flight (arriving `inTurns` from now) from its capital. */
async function rivalFlight(page: Page, inTurns: number) {
  return page.evaluate((inTurns) => {
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    const cap = g.cities.find((c: any) => c.civId !== pid && c.civId !== 19 && c.buildings.includes('palace')) ?? g.cities.find((c: any) => c.civId !== pid);
    if (!cap.buildings.includes('palace')) cap.buildings.push('palace');
    const civ = g.civs[cap.civId];
    civ.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn - 5, arrivalTurn: g.turn + inTurns, successAtLaunch: 1, launchCityId: cap.id };
    if (!g.playerCiv.met.includes(civ.id)) g.playerCiv.met.push(civ.id);
    return civ.id;
  }, inTurns);
}

test.describe('SPACESHIP-STUCK-AFTER-CONTINUE', () => {
  test('after Continue playing a rival ship lands as a post-game event; the result stands; save/load keeps it', async ({ page }) => {
    await boot(page);
    const rival = await rivalFlight(page, 0);
    const r = await page.evaluate((rival) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.victory = { type: 'time', winnerCivId: null, message: 'Time is up.' };
      g.continuedAfterVictory = true;
      g.screen = 'playing';
      const before = JSON.stringify(g.victory);
      const logN = g.logEntries.length;
      g.tickSpaceRace();
      w.__epochApp.updateHUD();
      const sp = g.civs[rival].space;
      return {
        arrived: !!sp.arrived,
        victory: JSON.stringify(g.victory) === before,
        screen: g.screen,
        gameOver: g.gameOver,
        lines: g.logEntries.slice(logN).map((e: any) => e.text),
        chipHidden: document.querySelector('[data-testid="hud-space"]')!.classList.contains('hidden'),
      };
    }, rival);
    expect(r.arrived).toBe(true);
    expect(r.victory).toBe(true);
    expect(r.screen).toBe('playing');
    expect(r.gameOver).toBe(false);
    expect(r.lines.join(' ')).toMatch(/colony ship reached the Far Star \(after the game's end: the result stands\)/);
    expect(r.chipHidden).toBe(true);
    // The Space Race panel says arrived, not "in flight · 0 turns".
    await page.evaluate(() => (window as unknown as W).__epochApp.showSpaceship());
    await expect(page.getByTestId(`ss-rival-${rival}`)).toContainText('arrived');
    await expect(page.getByTestId(`ss-rival-${rival}`)).not.toContainText('in flight');
    // Save → load keeps the landing.
    const loaded = await page.evaluate(async (rival) => {
      const w = window as unknown as W;
      const r = w.__epochGame.saveToSlot('epoch-ii-slot-1');
      w.__epochApp.hideOverlay();
      w.__epochApp.loadFromSlot('epoch-ii-slot-1');
      await new Promise((res) => setTimeout(res, 300));
      const g = w.__epochGame;
      return { ok: r.ok, arrived: !!g.civs[rival].space?.arrived, continued: g.continuedAfterVictory, gameOver: g.gameOver };
    }, rival);
    expect(loaded).toEqual({ ok: true, arrived: true, continued: true, gameOver: false });
    await page.getByTestId('play-screen').waitFor();
    await expect(page.getByTestId('hud-space')).toHaveClass(/hidden/);
  });

  test("a launch after Continue playing does not promise a game-ending stake; the player's own ship lands too", async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      g.victory = { type: 'conquest', winnerCivId: pid, message: 'Won.' };
      g.continuedAfterVictory = true;
      const ai = g.cities.find((c: any) => c.civId !== pid && c.buildings.includes('palace'))!;
      ai.buildings.push('apollo');
      g.civs[ai.civId].space = { structure: 9, component: 2, module: 3, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
      const n = g.logEntries.length;
      const res = g.launchSpaceship(ai.civId);
      const launchLine = g.logEntries.slice(n).map((e: any) => e.text).join(' ');
      // Our own ship arriving after the continue.
      const cap = g.cities.find((c: any) => c.civId === pid && c.buildings.includes('palace'))!;
      g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn - 3, arrivalTurn: g.turn, successAtLaunch: 1, launchCityId: cap.id };
      const m = g.logEntries.length;
      g.tickSpaceRace();
      return { res, launchLine, own: !!g.playerCiv.space.arrived, ownLine: g.logEntries.slice(m).map((e: any) => e.text).join(' '), victory: g.victory.type, screen: g.screen };
    });
    expect(r.res).toBe('Launched.');
    expect(r.launchLine).not.toMatch(/capture .* to stop it/);
    expect(r.launchLine).toMatch(/the game is already decided/);
    expect(r.own).toBe(true);
    expect(r.ownLine).toMatch(/^Our colony ship reached the Far Star/);
    expect(r.victory).toBe('conquest');
    expect(r.screen).toBe('playing');
  });
});

test.describe('HUD-TURN-HIDDEN-WITH-SPACE-CHIP', () => {
  test('the turn number stays visible with a rival space chip at 1024–1920', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    await rivalFlight(page, 0);
    for (const w of [1024, 1280, 1366, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.evaluate(() => {
        const g = (window as unknown as W).__epochGame;
        g.playerCiv.gold = 3838;
        g.playerCiv.researching = 'genetic_engineering';
        (window as unknown as W).__epochApp.updateHUD();
      });
      await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
      const st = await page.evaluate(() => {
        const num = document.querySelector('[data-testid="hud-turn"] .hud-turn-num') as HTMLElement;
        const chip = document.querySelector('[data-testid="hud-space"]') as HTMLElement;
        const r = num.getBoundingClientRect();
        return { w: r.width, shown: getComputedStyle(document.querySelector('[data-testid="hud-turn"]')!).display !== 'none', chip: !chip.classList.contains('hidden') && chip.getBoundingClientRect().width > 0, fit: (document.querySelector('.hud-top') as HTMLElement).dataset.fit, title: document.querySelector('[data-testid="hud-year"]')?.getAttribute('title') ?? '' };
      });
      expect(st.chip, `space chip at ${w}`).toBe(true);
      expect(st.shown && st.w > 0, `turn visible at ${w} (fit ${st.fit})`).toBe(true);
      expect(st.title).toMatch(/Turn \d+/);
    }
  });
});

/** Senate city of size 6; free tiles are bare mountains unless `fed`. */
async function cityFixture(page: Page, opts: { celebrating: boolean; netZero?: boolean; fed?: boolean; size?: number }) {
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    g.playerCiv.government = 'senate';
    g.playerCiv.anarchyTurns = 0;
    const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
    for (const u of [...g.units]) if (u.homeCityId === city.id && g.getUnitType(u.typeId).settler) g.removeUnit(u, 'disband');
    city.buildings = city.buildings.filter((b: string) => b !== 'granary' && b !== 'aqueduct' && b !== 'sewer');
    const offs: { dx: number; dy: number }[] = [];
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (!t) continue;
        t.terrain = dx === 0 && dy === 0 ? 'plains' : o.fed ? 'grassland' : 'mountains';
        t.river = false;
        t.riverMask = 0;
        t.special = null;
        t.improvement = null;
        t.pollution = false;
        if (dx || dy) offs.push({ dx, dy });
      }
    const worked = offs.slice(0, 6);
    worked.forEach((of, i) => {
      g.map.tiles[city.y + of.dy][city.x + of.dx].terrain = i === 5 ? (o.netZero ? 'mountains' : 'forest') : 'grassland';
    });
    city.size = 6;
    city.food = 0;
    city.worked = worked;
    city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    g.refreshCityMood = (c: any) => {
      c.happy = o.celebrating ? c.size : 0;
      c.content = o.celebrating ? 0 : c.size;
      c.unhappy = 0;
      c.angry = 0;
      c.celebrating = o.celebrating;
    };
    g.refreshCityMood(city);
    return city.id;
  }, opts);
}

test.describe('CITY-HEADER-GROWTH-ETA', () => {
  test('the Growth header says rapture next turn when the food box says so', async ({ page }) => {
    await boot(page);
    const id = await cityFixture(page, { celebrating: true, fed: true });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
    await expect(page.getByTestId('food-box')).toContainText('Grows next turn (rapture)');
    await expect(page.getByTestId('city-growth-eta')).toHaveText('size 7 in 1 turn (rapture)');
  });

  test('the Growth header says capped (not "size 17 in 1 turn") when an Aqueduct / Sewer is missing', async ({ page }) => {
    await boot(page);
    const id = await cityFixture(page, { celebrating: false, fed: true });
    await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === id)!;
      const worked: { dx: number; dy: number }[] = [];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) if (dx || dy) worked.push({ dx, dy });
      for (const of of worked) g.map.tiles[city.y + of.dy][city.x + of.dx].terrain = 'grassland';
      city.size = 8;
      city.worked = worked;
      city.food = 200;
      g.refreshCityMood(city);
    }, id);
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
    const net = (await page.getByTestId('yield-food-net').textContent())?.trim() ?? '';
    expect(net.startsWith('-') || net.startsWith('−') || net === '0' || net === '+0').toBe(false);
    await expect(page.getByTestId('food-box')).toContainText('Size capped');
    await expect(page.getByTestId('city-growth-eta')).toHaveText('capped at size 8');
  });
});

test.describe('CELEBRATION-HINT-AT-ZERO-FOOD', () => {
  test('a non-celebrating Senate city at 0 food is not promised +1 growth', async ({ page }) => {
    await boot(page);
    const id = await cityFixture(page, { celebrating: false, netZero: true });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
    const hint = page.getByTestId('city-celebration-hint');
    await expect(hint).toBeVisible();
    await expect(hint).not.toContainText('grows +1');
    await expect(hint).toContainText('Effect: no growth: rapture needs +1 food (now +0).');
    // With a fed newcomer and +1 food the hint still promises rapture.
    const id2 = await cityFixture(page, { celebrating: false, fed: true });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id2);
    await expect(hint).toContainText('Effect: grows +1 each turn (rapture).');
  });
});

test.describe('BUILD-LIST-1T-AFTER-BUY', () => {
  test("after buying, other items' ETAs ignore the bought box; switching refunds the purchase", async ({ page }) => {
    await boot(page);
    const setup = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
      const can = (id: string) => !city.buildings.includes(id) && g.cityCanProduce(city, id);
      const imps = ['harbour', 'harbor', 'library', 'temple', 'granary', 'barracks', 'marketplace', 'aqueduct', 'courthouse', 'university', 'bank', 'city_walls'].filter(can);
      city.production = imps[0];
      city.shields = 0;
      city.shieldCat = null;
      city.preSwitchShields = null;
      city.boughtTurn = undefined;
      city.completedTurn = undefined;
      g.playerCiv.gold = 5000;
      return { id: city.id, buy: imps[0], other: imps[1] };
    });
    await page.evaluate((id) => {
      const app = (window as unknown as W).__epochApp;
      app.cityProdTab = 'buildings';
      app.openCityById(id);
    }, setup.id);
    const eta = page.getByTestId(`prod-eta-${setup.other}`);
    const before = (await eta.textContent())?.trim();
    expect(before).toBeTruthy();
    const goldBefore = await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const gold = g.playerCiv.gold;
      g.hurryProduction(id);
      w.__epochApp.showCity();
      return gold;
    }, setup.id);
    await expect(eta).toHaveText(before!);
    await expect(page.getByTestId('prod-bought-note')).toBeVisible();
    const after = await page.evaluate(
      ({ id, other }) => {
        const g = (window as unknown as W).__epochGame;
        const city = g.cities.find((c: any) => c.id === id)!;
        const paid = g.playerCiv.gold;
        g.setProduction(id, other);
        return { paid, gold: g.playerCiv.gold, shields: city.shields, bought: city.boughtTurn === g.turn };
      },
      setup
    );
    expect(after.paid).toBeLessThan(goldBefore);
    expect(after.gold).toBe(goldBefore);
    expect(after.shields).toBe(0);
    expect(after.bought).toBe(false);
  });
});

test.describe('BARB-CITY-NO-LABEL', () => {
  test('a barbarian-held city keeps its last-seen label in the fog; unexplored cities stay unlabeled', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId !== pid)!;
      city.civId = 19;
      g.civs[19].alive = true;
      const u = g.units.find((x: any) => x.civId === pid && x.embarkedOn === null)!;
      const home = { x: u.x, y: u.y };
      // See it once (a unit next to it), then walk away.
      u.x = city.x + 1;
      u.y = city.y;
      g.refreshVision();
      const seen = { ...(city.seen ?? {}) };
      u.x = home.x;
      u.y = home.y;
      g.refreshVision();
      // The fixture start may still see it; fog the tile by hand (it stays explored).
      g.map.tiles[city.y][city.x].visible[pid] = false;
      const fogged = !g.map.tiles[city.y][city.x].visible[pid];
      g.cameraX = city.x;
      g.cameraY = city.y;
      app.renderer.render(g);
      const labelled = app.renderer.lastCityLabels.some((l: any) => l.name === city.name);
      // Unexplored: no label.
      g.map.tiles[city.y][city.x].explored[pid] = false;
      app.renderer.render(g);
      const hidden = !app.renderer.lastCityLabels.some((l: any) => l.name === city.name);
      return { seen, fogged, labelled, hidden };
    });
    expect(r.seen).toMatchObject({ civId: 19 });
    expect(r.fogged).toBe(true);
    expect(r.labelled).toBe(true);
    expect(r.hidden).toBe(true);
  });
});

test.describe('RESEARCH-TOOLTIP-PHONE', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('tapping the research chip shows progress, beakers per turn and why the ETA moves', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      return { beakers: g.researchBeakers(civ), cost: g.researchCost(civ, civ.researching), progress: civ.researchProgress };
    });
    expect(r.beakers).toBeGreaterThan(0);
    await page.getByTestId('hud-science').tap();
    const why = page.getByTestId('tech-eta-why');
    await expect(why).toBeVisible();
    await expect(why).toContainText(`${Math.min(r.progress, r.cost)}/${r.cost} beakers at +${r.beakers}/turn`);
    await expect(why).toContainText("follow this turn's science output");
    await expect(why).toContainText('rise when you gain another advance');
  });
});

test.describe('SAVES-SCROLL-RESET (phone)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('re-rendering the Save/Load list keeps its scroll position', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      for (let i = 1; i <= 5; i++) g.saveToSlot('slot' + i);
      g.save();
      w.__epochApp.showSaves();
    });
    const body = page.locator('.sv-body');
    await expect(body).toBeVisible();
    const before = await body.evaluate((b: HTMLElement) => {
      b.scrollTop = b.scrollHeight;
      return b.scrollTop;
    });
    expect(before).toBeGreaterThan(0);
    await page.getByTestId('save-to-epoch-ii-slot-3').tap();
    await page.waitForTimeout(200);
    expect(await body.evaluate((b: HTMLElement) => b.scrollTop)).toBe(before);
  });
});

/** A city whose shields exactly pay upkeep for its homed Warriors (net 0); then optionally a new Rifleman. */
async function upkeepFixture(page: Page, opts: { ai?: boolean; rifleman?: boolean }) {
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const city = g.cities.find((c: any) => (o.ai ? c.civId !== pid && c.civId !== 19 : c.civId === pid))!;
    for (const u of [...g.units]) if (u.homeCityId === city.id) g.removeUnit(u, 'disband');
    city.production = 'warrior';
    city.shields = 0;
    const spawn = (type: string) => {
      const u = g.spawnUnit(city.civId, type, city.x, city.y);
      u.homeCityId = city.id;
      return u;
    };
    if (o.ai) {
      // AI: plenty of Warriors, well beyond what its shields pay for.
      for (let i = 0; i < 30; i++) spawn('warrior');
    } else {
      // Player: add Warriors until the foresight warning appears, then drop the last (net 0).
      const short = () => w.__epochApp.foresightWarnings().some((x: any) => x.cityId === city.id && /unit upkeep/.test(x.text));
      let guard = 0;
      let last: any = null;
      while (!short() && guard++ < 60) last = spawn('warrior');
      if (last) g.removeUnit(last, 'disband');
    }
    if (o.rifleman) spawn('rifleman');
    return { id: city.id, name: city.name, warriors: g.units.filter((u: any) => u.homeCityId === city.id && u.typeId === 'warrior').length };
  }, opts);
}

test.describe('UPKEEP-DISBANDS-NEW-UNIT', () => {
  for (const ai of [false, true]) {
    test(`${ai ? 'an AI' : 'a player'} city short of upkeep disbands an old Warrior, not the new Rifleman${ai ? '' : '; the warning names it'}`, async ({ page }) => {
      await boot(page);
      const f = await upkeepFixture(page, { ai, rifleman: true });
      expect(f.warriors).toBeGreaterThan(0);
      if (!ai) {
        const warn = await page.evaluate(() => (window as unknown as W).__epochApp.foresightWarnings().map((x: any) => x.text));
        expect(warn).toContain(`${f.name} cannot pay unit upkeep (-1 shields): Warrior will be disbanded next turn.`);
      }
      const r = await page.evaluate((id) => {
        const g = (window as unknown as W).__epochGame;
        const city = g.cities.find((c: any) => c.id === id)!;
        g.processCity(city);
        const left = g.units.filter((u: any) => u.homeCityId === id);
        return { rifle: left.filter((u: any) => u.typeId === 'rifleman').length, warriors: left.filter((u: any) => u.typeId === 'warrior').length };
      }, f.id);
      expect(r.rifle).toBe(1);
      if (ai) expect(r.warriors).toBeLessThan(f.warriors);
      else expect(r.warriors).toBe(f.warriors - 1);
    });
  }

  test('the Buy dialog warns when the bought unit would leave upkeep unpaid, naming what would be disbanded', async ({ page }) => {
    await boot(page);
    const f = await upkeepFixture(page, {});
    await page.evaluate((id) => {
      const w = window as unknown as W;
      w.__epochGame.playerCiv.gold = 5000;
      w.__epochApp.openCityById(id);
    }, f.id);
    await page.getByTestId('btn-hurry').click();
    const warn = page.getByTestId('buy-upkeep-warn');
    await expect(warn).toBeVisible();
    // BUY-UNSUPPORTABLE-UNIT: the warning leads the dialog and names the unit End Turn disbands.
    await expect(warn).toContainText(`with the new Warrior, an older Warrior can't be supported and will be disbanded next turn unless you work a shield tile.`);
  });
});
