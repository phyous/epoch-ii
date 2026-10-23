import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { CIVS, TECHS, UNIT_TYPES } from '../src/game/types';
import { arrangeCity } from '../src/game/economy';
import { domesticAdvice } from '../src/game/council';
import { declareWar, ensureDiplo } from '../src/game/diplomacy';
import { aiConsiderPeace } from '../src/game/aiDiplo';

/**
 * QA on 460709c (turn report and small text Lows):
 *  1 TURN-REPORT-STACK-LOST-MISCOUNT   2 TURN-REPORT-DISBAND-SHOWN-AS-LOST
 *  3 CARAVAN-TRADE-SHOWN-AS-LOST       4 Caravan Goto arrival at a wonder city asks (Civ II)
 *  5 RESEARCH-GOAL-SELF-STUDY-LINE     6 STARVE-WARN-SIZE1-NEVER-SHRINKS (+ city screen)
 *  7 AUTOARRANGE-ORDER-NEEDS-0-ENTERTAINERS   8 SENATE-CEASEFIRE-LOG-PLURAL
 *  9 GOV-RESTORED-DOUBLE-TOAST         10 CELEBRATION-HINT-NESTED-PARENS
 * 11 GOTO-HINT-CARAVAN-SAYS-ATTACK     12 SUPPORTED-UNIT-ROW-NOT-CLICKABLE
 */
type W = Window & { __epochGame: any; __epochApp: any };

function headless(playerCivId = 0): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  const p = g.config.playerCivId;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  return { g, p, e };
}

async function tiny(page: Page, opts: { phone?: boolean } = {}): Promise<void> {
  if (opts.phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** Met + at war (or not) with the rival; clears and grassifies tiles around `home + (dx, 0)`. */
const setup = (page: Page, o: { war: boolean }) =>
  page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const home = g.cities.find((c: any) => c.civId === p);
    const foe = g.cities.find((c: any) => c.civId !== p).civId;
    if (!g.playerCiv.met.includes(foe)) g.playerCiv.met.push(foe);
    if (!g.civs[foe].met.includes(p)) g.civs[foe].met.push(p);
    g.playerCiv.atWar = g.playerCiv.atWar.filter((id: number) => id !== foe);
    g.civs[foe].atWar = g.civs[foe].atWar.filter((id: number) => id !== p);
    if (o.war) {
      g.playerCiv.atWar.push(foe);
      g.civs[foe].atWar.push(p);
    }
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 4; dx++) {
        const t = g.map.tiles[home.y + dy]?.[home.x + dx];
        if (!t) continue;
        t.terrain = 'grassland';
        t.river = false;
        t.hut = false;
        if (dx !== 0 || dy !== 0) t.improvement = null;
      }
    g.units = g.units.filter((u: any) => Math.abs(u.x - home.x) > 2 || Math.abs(u.y - home.y) > 2 || u.civId === p);
    return { p, foe, hx: home.x, hy: home.y, homeId: home.id, homeName: home.name };
  }, o);

const reportTexts = async (page: Page) => {
  const items = page.locator('[data-testid="turn-report"] .turn-report-text');
  await expect(page.getByTestId('turn-report')).toBeVisible();
  return items.allTextContents();
};

test.describe('turn report: stack, disband and trade are not losses', () => {
  test('TURN-REPORT-STACK-LOST-MISCOUNT: a defender killed in a city never claims a stack loss', async ({ page }) => {
    await tiny(page);
    const s = await setup(page, { war: true });
    await page.evaluate((s) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === s.homeId);
      city.size = 4;
      g.units = g.units.filter((u: any) => !(u.x === s.hx && u.y === s.hy));
      const extra = g.spawnUnit(s.p, 'warrior', s.hx, s.hy);
      g.spawnUnit(s.p, 'warrior', s.hx, s.hy);
      g.spawnUnit(s.p, 'catapult', s.hx, s.hy);
      const pike = g.spawnUnit(s.foe, 'pikeman', s.hx + 1, s.hy);
      pike.veteran = 1;
      for (const u of g.units) if (u.x === s.hx && u.y === s.hy) u.homeCityId = city.id;
      const orig = g.endTurn.bind(g);
      g.endTurn = () => {
        // A unit disbanded for lack of support, then a Pikeman kills a defender in the city.
        (g as any).disbandForSupport(extra, city, 'shields');
        const next = g.rng.next;
        g.rng.next = () => 0;
        pike.movesLeft = 1;
        g.tryMoveOrAttack(pike, s.hx, s.hy);
        g.rng.next = next;
        delete (g as any).endTurn;
        return orig();
      };
      w.__epochApp.hideOverlay();
      w.__epochApp.doEndTurn();
    }, s);
    const texts = await reportTexts(page);
    const card = texts.find((t) => /^Your (veteran )?\w+\*? was destroyed by the \w+ (veteran )?Pikeman\*? (in|near) \w+\.ATK/.test(t));
    expect(card, texts.join(' | ')).toBeTruthy();
    expect(texts.join(' | ')).not.toMatch(/lost in the stack|was lost (at|near|in) |units were lost/);
  });

  test('TURN-REPORT-STACK-LOST-MISCOUNT: the suffix uses the engine stack count, not every unit gone from the tile', async ({ page }) => {
    await tiny(page);
    const out = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const foe = g.cities.find((c: any) => c.civId !== p).civId;
      const home = g.cities.find((c: any) => c.civId === p);
      // An open tile two steps from home (no city), 3 of our units "gone" from it.
      const x = home.x + 2;
      const y = home.y;
      g.map.tiles[y][x].improvement = null;
      const snap = { units: [1e6, 1e6 + 1, 1e6 + 2].map((id) => ({ id, typeId: 'warrior', x, y, hp: 10 })), land: new Map() };
      const b = (stackLost: number) => ({
        seq: 1, turn: g.turn, attackerCivId: foe, defenderCivId: p, at: { x, y }, attackerName: 'Archer*', defenderName: 'Warrior',
        attack: 3, defense: 1, damageToAttacker: 0, damageToDefender: 10, attackerWins: true, attackerDied: false, defenderDied: true, stackLost,
      });
      const one = app.describeTurnDiff({ snap, battles: [b(0)] }, []).map((r: any) => r.text);
      const two = app.describeTurnDiff({ snap, battles: [b(1)] }, []).map((r: any) => r.text);
      // In a city: never a stack suffix, whatever the count says.
      const hb = { ...b(2), at: { x: home.x, y: home.y } };
      const city = app.describeTurnDiff({ snap: { units: [], land: new Map() }, battles: [hb] }, []).map((r: any) => r.text);
      return { one, two, city };
    });
    expect(out.one[0]).toMatch(/^Your Warrior was destroyed by the \w+ Archer\* near \w+\.$/);
    expect(out.two[0]).toMatch(/^Your Warrior was destroyed by the \w+ Archer\* near \w+ — 2 units lost in the stack\.$/);
    expect(out.city[0]).toMatch(/^Your Warrior was destroyed by the \w+ Archer\* in \w+\.$/);
  });

  test('TURN-REPORT-DISBAND-SHOWN-AS-LOST: a support disband beside a foreign unit is not "lost at"', async ({ page }) => {
    await tiny(page);
    const s = await setup(page, { war: false });
    await page.evaluate((s) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === s.homeId);
      const horse = g.spawnUnit(s.p, 'horseman', s.hx + 2, s.hy);
      horse.homeCityId = city.id;
      const orig = g.endTurn.bind(g);
      g.endTurn = () => {
        const r = orig();
        g.spawnUnit(s.foe, 'warrior', s.hx + 3, s.hy);
        (g as any).disbandForSupport(horse, city, 'shields');
        delete (g as any).endTurn;
        return r;
      };
      w.__epochApp.hideOverlay();
      w.__epochApp.doEndTurn();
    }, s);
    const texts = await reportTexts(page);
    expect(texts.join(' | ')).toMatch(/cannot support Horseman/);
    expect(texts.join(' | ')).not.toMatch(/Horseman was lost (at|near|in) |units were lost/);
  });

  test('CARAVAN-TRADE-SHOWN-AS-LOST: a delivered Caravan is not "lost at"', async ({ page }) => {
    await tiny(page);
    const s = await setup(page, { war: false });
    const ok = await page.evaluate((s) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const rival = g.cities.find((c: any) => c.civId === s.foe);
      const home = g.cities.find((c: any) => c.id === s.homeId);
      const car = g.spawnUnit(s.p, 'caravan', rival.x, rival.y);
      car.homeCityId = home.id;
      const can = g.caravanOptions(car).trade.ok || g.caravanOptions(car).market.ok;
      // Before End Turn it waits beside the rival city, next to a rival unit.
      const nx = rival.x + (rival.x > 0 ? -1 : 1);
      car.x = nx;
      car.y = rival.y;
      const orig = g.endTurn.bind(g);
      g.endTurn = () => {
        const r = orig();
        car.x = rival.x;
        car.y = rival.y;
        g.spawnUnit(s.foe, 'warrior', nx, rival.y + 1);
        if (g.caravanOptions(car).trade.ok) g.establishTradeRoute(car);
        else g.enterMarketplace(car);
        delete (g as any).endTurn;
        return r;
      };
      w.__epochApp.hideOverlay();
      w.__epochApp.doEndTurn();
      return can;
    }, s);
    expect(ok).toBe(true);
    const all = (await reportTexts(page)).join(' | ');
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.units.some((u: any) => u.typeId === 'caravan'))).toBe(false);
    expect(all).not.toMatch(/Caravan was lost (at|near|in) |units were lost/);
  });

  test('removal reasons: trade, wonder, support, fuel, founding and disband are recorded; combat is a loss', () => {
    const { g, p } = headless(0);
    const home = g.cities.find((c) => c.civId === p)!;
    const a = g.spawnUnit(p, 'warrior', home.x, home.y);
    g.disbandUnit(a);
    expect(g.removalReason(a.id)).toBe('disband');
    const b = g.spawnUnit(p, 'warrior', home.x, home.y);
    (g as any).disbandForSupport(b, home, 'shields');
    expect(g.removalReason(b.id)).toBe('support');
    const c = g.spawnUnit(p, 'warrior', home.x, home.y);
    g.removeUnit(c, 'combat');
    expect(g.removalReason(c.id)).toBe('combat');
    const d = g.spawnUnit(p, 'warrior', home.x, home.y);
    g.removeUnit(d);
    expect(g.removalReason(d.id)).toBe('unknown');
  });
});

test.describe('Caravan Goto arrival in a city building a wonder (Civ II)', () => {
  function stage(civPlayer: boolean) {
    const { g, p, e } = headless(0);
    const civ = civPlayer ? p : e;
    // Two own cities 12 tiles apart on open land; the destination builds a wonder.
    for (const row of g.map.tiles) for (const t of row) { t.terrain = 'grassland'; t.hut = false; t.river = false; }
    g.cities = g.cities.filter((c) => c.civId !== civ);
    g.units = g.units.filter((u) => u.civId !== civ);
    const from = g.spawnCity(civ, 2, 4, 3);
    const to = g.spawnCity(civ, 14, 4, 3);
    const wonder = ['pyramids', 'colossus', 'great_library', 'hanging_gardens', 'oracle', 'great_wall', 'lighthouse'].find(Boolean)!;
    to.production = wonder;
    const car = g.spawnUnit(civ, 'caravan', 13, 4);
    car.homeCityId = from.id;
    car.arrivalAction = 'trade';
    car.x = to.x;
    car.y = to.y;
    return { g, car, to, civ };
  }

  test('the player is asked (Help Wonder or the route); without a wonder the route still opens; AI unchanged', () => {
    const s = stage(true);
    const opts = s.g.caravanOptions(s.car);
    expect(opts.trade.ok, opts.trade.reason).toBe(true);
    expect(opts.wonder.ok, opts.wonder.reason).toBe(true);
    s.g.noteArrival(s.car);
    expect(s.g.units.includes(s.car)).toBe(true);
    expect(s.g.pendingArrival).toMatchObject({ unitId: s.car.id, kind: 'caravan' });

    // Not building a wonder: the route opens on arrival as before.
    const t = stage(true);
    t.to.production = 'warriors' as any;
    t.to.production = UNIT_TYPES[0]!.id as any;
    t.g.noteArrival(t.car);
    expect(t.g.units.includes(t.car)).toBe(false);
    expect(t.g.removalReason(t.car.id)).toBe('trade');

    // AI caravans keep their pre-chosen route.
    const a = stage(false);
    a.g.noteArrival(a.car);
    expect(a.g.units.includes(a.car)).toBe(false);
  });

  test('in play: an end-of-turn Goto arrival opens the caravan choice with both options', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      for (const row of g.map.tiles) for (const t of row) { t.terrain = 'grassland'; t.hut = false; t.river = false; }
      const home = g.cities.find((c: any) => c.civId === p);
      const to = g.spawnCity(p, home.x + 11 < g.map.width ? home.x + 11 : home.x - 11, home.y, 3);
      to.production = 'pyramids';
      const car = g.spawnUnit(p, 'caravan', to.x - Math.sign(to.x - home.x), to.y);
      car.homeCityId = home.id;
      const ok = g.caravanOptions({ ...car, x: to.x, y: to.y });
      g.finishTradeRoute(car, to);
      car.movesLeft = 0; // it walks in during End Turn
      w.__epochApp.hideOverlay();
      w.__epochApp.doEndTurn();
      return { trade: ok.trade.ok, wonder: ok.wonder.ok, why: ok.wonder.reason + ' / ' + ok.trade.reason, alive: g.units.some((u: any) => u.id === car.id), at: [car.x, car.y, to.x, to.y] };
    });
    expect(r.trade && r.wonder, r.why).toBe(true);
    expect(r.alive, JSON.stringify(r.at)).toBe(true);
    await expect(page.getByTestId('caravan-wonder')).toBeVisible();
    await expect(page.getByTestId('caravan-trade')).toBeVisible();
  });
});

test.describe('research, food and arrangement wording', () => {
  test('RESEARCH-GOAL-SELF-STUDY-LINE: the last step names the goal once', () => {
    const { g, p } = headless(0);
    const civ = g.civs[p]!;
    const known = new Set(civ.techs);
    const avail = (t: (typeof TECHS)[number]) => !known.has(t.id) && t.requires.every((r) => known.has(r));
    // Goal one step past an available advance X, needing only X beyond what we know.
    const pair = TECHS.filter(avail)
      .map((x) => ({ x, y: TECHS.find((y) => !known.has(y.id) && y.requires.includes(x.id) && y.requires.every((r) => r === x.id || known.has(r))) }))
      .find((q) => !!q.y)!;
    civ.researching = pair.x.id;
    civ.researchGoal = pair.y!.id;
    civ.researchProgress = 100000;
    const mark = g.logEntries.length;
    g.processCivEconomy(civ);
    const lines = g.logEntries.slice(mark).map((l) => l.text);
    expect(lines).toContain(`Now researching ${pair.y!.name}, our goal.`);
    expect(lines.join(' | ')).not.toMatch(/Research continues toward (.+): now studying \1\./);

    // Two steps away: the usual line.
    const deep = headless(0);
    const c2 = deep.g.civs[deep.p]!;
    const k2 = new Set(c2.techs);
    const x2 = TECHS.find((t) => !k2.has(t.id) && t.requires.every((r) => k2.has(r)))!;
    const goal2 = TECHS.find(
      (z) => !k2.has(z.id) && z.requires.some((r) => !k2.has(r) && r !== x2.id) && z.requires.every((r) => k2.has(r) || TECHS.find((t) => t.id === r)!.requires.every((q) => k2.has(q) || q === x2.id))
    );
    if (goal2) {
      c2.researching = x2.id;
      c2.researchGoal = goal2.id;
      c2.researchProgress = 100000;
      const m2 = deep.g.logEntries.length;
      deep.g.processCivEconomy(c2);
      const l2 = deep.g.logEntries.slice(m2).map((l) => l.text).join(' | ');
      expect(l2).toMatch(new RegExp(`Research continues toward ${goal2.name}: now studying (?!${goal2.name}\\.)`));
    }
  });

  test('STARVE-WARN-SIZE1-NEVER-SHRINKS: engine, End Turn warning, Steward and city screen agree at size 1', async ({ page }) => {
    // Engine + Steward (headless): a size-1 city on glacier eats 2, grows 0, never shrinks.
    {
      const { g, p } = headless(0);
      const c = g.cities.find((x) => x.civId === p)!;
      g.cities = g.cities.filter((x) => x.civId !== p || x.id === c.id);
      for (const row of g.map.tiles) for (const t of row) if (Math.abs(t.x - c.x) <= 3 && Math.abs(t.y - c.y) <= 3) { t.terrain = 'glacier'; t.river = false; t.improvement = null; (t as any).special = null; }
      g.units = g.units.filter((u) => !(u.homeCityId === c.id && g.getUnitType(u.typeId).settler));
      c.size = 1;
      c.food = 0;
      c.worked = [];
      c.specialists = { entertainer: 1, taxman: 0, scientist: 0 };
      expect(domesticAdvice(g).text).not.toMatch(/before it shrinks/);
      for (let i = 0; i < 3; i++) g.processCity(c);
      expect(c.size).toBe(1);
      expect(c.food).toBe(0);
      // Above size 1 the Steward still warns, and the engine shrinks.
      c.size = 3;
      c.worked = [];
      c.specialists = { entertainer: 3, taxman: 0, scientist: 0 };
      expect(domesticAdvice(g).text).toMatch(new RegExp(`granaries of ${c.name} are empty.*before it shrinks`));
      g.processCity(c);
      expect(c.size).toBe(2);
    }
    await tiny(page);
    const stage = (withSettler: boolean) =>
      page.evaluate((withSettler) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        app.hideOverlay();
        const p = g.config.playerCivId;
        const c = g.cities.find((x: any) => x.civId === p);
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const t = g.map.tiles[c.y + dy]?.[c.x + dx];
          if (t) { t.terrain = 'glacier'; t.river = false; t.improvement = null; t.special = null; }
        }
        g.units = g.units.filter((u: any) => !(u.homeCityId === c.id && g.getUnitType(u.typeId).settler));
        if (withSettler) g.spawnUnit(p, 'settler', c.x, c.y).homeCityId = c.id;
        c.size = 1;
        c.food = 0;
        c.celebrating = false;
        c.worked = [];
        c.specialists = { entertainer: 1, taxman: 0, scientist: 0 };
        // SIZE1-STARVING-FALSE: a size-1 city's stall is told the turn it starts (fresh).
        g.newlyStarving.add(c.id);
        const warn = app.foresightWarnings().map((x: any) => x.text);
        app.openCityById(c.id);
        return { name: c.name, warn };
      }, withSettler);
    const a = await stage(false);
    expect(a.warn.some((t: string) => new RegExp(`^${a.name} cannot grow \\(-\\d+ food/turn\\): (?:no layout feeds it|Auto-assign can feed it) — at size 1 it does not shrink\\.$`).test(t))).toBe(true);
    expect(a.warn.join(' | ')).not.toMatch(/will shrink/);
    const box = page.getByTestId('food-box');
    await expect(box).toContainText('Food deficit: a size 1 city cannot grow');
    await expect(box).not.toContainText('Starves in');
    await expect(page.locator('.city-growth .city-eyebrow-r')).toHaveText('not growing');
    // A supported Settler is disbanded instead (engine and text agree).
    const b = await stage(true);
    expect(b.warn.some((t: string) => t.startsWith(`${b.name} is starving (`) && /\): (?:no layout feeds it|Auto-assign can feed it) — a Settler will be disbanded next turn\.$/.test(t))).toBe(true);
    await expect(page.getByTestId('food-box')).toContainText(/Settler disbanded in \d+ turn/);
    const gone = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      g.processCity(c);
      return { size: c.size, settlers: g.units.filter((u: any) => u.homeCityId === c.id && u.typeId === 'settler').length };
    });
    expect(gone).toEqual({ size: 1, settlers: 0 });
  });

  test('AUTOARRANGE-ORDER-NEEDS-0-ENTERTAINERS: a food deficit with no entertainer names the land, not order', () => {
    const { g, p } = headless(0);
    const c = g.cities.find((x) => x.civId === p)!;
    for (const row of g.map.tiles) for (const t of row) if (Math.abs(t.x - c.x) <= 3 && Math.abs(t.y - c.y) <= 3) { t.terrain = 'glacier'; t.river = false; t.improvement = null; (t as any).special = null; }
    // Keep one tile with a little food so the citizen works land (no entertainer needed).
    g.map.tiles[c.y]![c.x + 1]!.terrain = 'tundra';
    c.size = 1;
    c.food = 0;
    const r = arrangeCity(c, g.map, { civ: g.civs[p] });
    expect(r.entertainers).toBe(0);
    expect(r.warning).toBe(`${c.name} has a food deficit (${r.food} / turn) on its best tiles: it cannot grow.`);
    expect(r.warning).not.toMatch(/Order needs 0|will starve/);
  });
});

test.describe('diplomacy and government lines', () => {
  test('SENATE-CEASEFIRE-LOG-PLURAL: the forced cease-fire uses the adjective', () => {
    // Pick a player so that the rival's name and adjective differ (Aztecs / Aztec…).
    let st = headless(0);
    for (const pc of [0, 3, 5, 9, 12, 16]) {
      st = headless(pc);
      if (CIVS[st.e]!.name !== CIVS[st.e]!.adjective) break;
    }
    const { g, p, e } = st;
    expect(CIVS[e]!.name).not.toBe(CIVS[e]!.adjective);
    declareWar(g.civs[p]!, g.civs[e]!);
    const d = ensureDiplo(g);
    d.warSince[`${Math.min(p, e)}-${Math.max(p, e)}`] = g.turn - 60;
    for (const k of Object.keys(d.warSince)) d.warSince[k] = g.turn - 60;
    d.lastDeal[`sr${e}`] = g.turn; // no surrender offer this time
    for (const gov of ['commonwealth', 'senate'] as const) {
      g.civs[p]!.government = gov;
      g.civs[p]!.anarchyTurns = 0;
      if (!g.civs[p]!.atWar.includes(e)) declareWar(g.civs[p]!, g.civs[e]!);
      d.lastDeal[`cf${e}`] = -999;
      d.lastContact[e] = -999;
      (g as any).pendingDiplomacy = [];
      (g.rng as any).next = () => 0;
      const mark = g.logEntries.length;
      let acted = false;
      for (let salt = 0; salt < 40 && !acted; salt++) {
        g.turn += 1;
        acted = aiConsiderPeace(g, g.civs[e]!, g.civs[p]!, false) && !g.civs[p]!.atWar.includes(e);
        d.lastDeal[`cf${e}`] = -999;
        d.lastContact[e] = -999;
        (g as any).pendingDiplomacy = [];
      }
      const lines = g.logEntries.slice(mark).map((l) => l.text);
      const who = 'Senate'; // Civ II: Democracy has a Senate too (b203)
      if (gov === 'commonwealth') expect(acted).toBe(true);
      if (acted) {
        expect(lines).toContain(`Your ${who} accepts the ${CIVS[e]!.adjective} cease-fire.`);
        expect(lines.join(' | ')).not.toContain(`the ${CIVS[e]!.name} cease-fire`);
      }
    }
  });

  test('GOV-RESTORED-DOUBLE-TOAST: anarchy ends with one notification and one log line', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.government = 'autocracy';
      civ.anarchyTurns = 1;
      civ.anarchyOedo = undefined;
      civ.pendingGovernment = 'senate';
      w.__epochApp.notifs?.clear();
      w.__epochApp.hideOverlay();
      w.__epochApp.doEndTurn();
    });
    await expect(page.getByTestId('turn-report')).toBeVisible();
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      return {
        gov: g.playerCiv.government,
        notifs: w.__epochApp.notifs.items.map((n: any) => n.text).filter((t: string) => /Order restored/i.test(t)),
        logs: g.logEntries.filter((e: any) => e.turn === g.turn && /Order restored/i.test(e.text)).length,
      };
    });
    expect(r.gov).toBe('senate');
    expect(r.notifs).toEqual(['Order restored: The Republic takes effect']);
    expect(r.logs).toBe(1);
  });
});

test.describe('city screen and Goto hints', () => {
  test('CELEBRATION-HINT-NESTED-PARENS: the effect is its own sentence', async ({ page }) => {
    await tiny(page);
    const hint = page.getByTestId('city-celebration-hint');
    const open = (gov: string) =>
      page.evaluate((gov) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        w.__epochApp.hideOverlay();
        g.playerCiv.government = gov;
        g.playerCiv.anarchyTurns = 0;
        const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
        c.size = Math.max(4, c.size);
        c.celebrating = false;
        w.__epochApp.openCityById(c.id);
      }, gov);
    await open('senate');
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(/^Celebration: .+ needed\. Effect: grows \+1 each turn \(rapture\)\.$/);
    for (const gov of ['monarchy', 'autocracy', 'collective']) {
      await open(gov);
      const t = (await hint.textContent()) ?? '';
      expect(t).toMatch(/^Celebration: .+ needed\. Effect: [^()]+\.$/);
      expect(t).not.toMatch(/\([^)]*\(/);
    }
  });

  test('GOTO-HINT-CARAVAN-SAYS-ATTACK: trade, enter, attack only at war, else move next to', async ({ page }) => {
    await tiny(page);
    const hint = async (typeId: string, war: boolean) =>
      page.evaluate(
        ([typeId, war]) => {
          const w = window as unknown as W;
          const g = w.__epochGame;
          const app = w.__epochApp;
          const p = g.config.playerCivId;
          const rival = g.cities.find((c: any) => c.civId !== p);
          const foe = rival.civId;
          if (!g.playerCiv.met.includes(foe)) g.playerCiv.met.push(foe);
          g.playerCiv.atWar = g.playerCiv.atWar.filter((id: number) => id !== foe);
          g.civs[foe].atWar = g.civs[foe].atWar.filter((id: number) => id !== p);
          if (war) {
            g.playerCiv.atWar.push(foe);
            g.civs[foe].atWar.push(p);
          }
          for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
            const t = g.map.tiles[rival.y + dy]?.[rival.x + dx];
            if (!t) continue;
            t.terrain = 'grassland';
            t.hut = false;
            for (const k of Object.keys(t.explored)) t.explored[k] = true;
            t.explored[p] = true;
          }
          g.units = g.units.filter((u: any) => !(u.civId === p && Math.abs(u.x - rival.x) <= 3 && Math.abs(u.y - rival.y) <= 3));
          const sx = rival.x + (rival.x >= 3 ? -3 : 3);
          const u = g.spawnUnit(p, typeId, sx, rival.y);
          g.selectedUnitId = u.id;
          app.clearGotoPreview?.();
          app.previewGotoTo(rival.x, rival.y);
          const text = (document.querySelector('[data-testid="goto-hint"] .goto-hint-text') as HTMLElement | null)?.innerText ?? '';
          app.clearGotoPreview?.();
          g.units = g.units.filter((x: any) => x.id !== u.id);
          return { text, city: rival.name };
        },
        [typeId, war] as [string, boolean]
      );
    const car = await hint('caravan', false);
    expect(car.text).toContain(`then trade with ${car.city}`);
    const carWar = await hint('caravan', true);
    expect(carWar.text).not.toMatch(/attack/);
    const spy = await hint('envoy', true);
    expect(spy.text).toContain(`then enter ${spy.city}`);
    const peace = await hint('warrior', false);
    expect(peace.text).toContain(`then move next to ${peace.city}`);
    const war = await hint('warrior', true);
    expect(war.text).toContain(`then attack ${war.city}`);
  });

  for (const phone of [false, true]) {
    test(`SUPPORTED-UNIT-ROW-NOT-CLICKABLE: a row shows, selects and wakes the unit (${phone ? '390x844' : 'desktop'})`, async ({ page }) => {
      await tiny(page, { phone });
      const d = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const c = g.cities.find((x: any) => x.civId === p);
        for (let dx = 1; dx <= 3; dx++) {
          const t = g.map.tiles[c.y][c.x + dx];
          if (t) t.terrain = 'grassland';
        }
        const a = g.spawnUnit(p, 'warrior', c.x + 3, c.y);
        a.homeCityId = c.id;
        a.orders = 'sentry';
        const b = g.spawnUnit(p, 'warrior', c.x + 2, c.y);
        b.homeCityId = c.id;
        b.fortified = true;
        g.cameraX = c.x - 8;
        g.cameraY = c.y - 6;
        w.__epochApp.hideOverlay();
        w.__epochApp.openCityById(c.id);
        return { a: a.id, b: b.id, ax: a.x, ay: a.y, bx: b.x, by: b.y };
      });
      if (phone) await page.getByTestId('city-tab-units').click();
      const row = page.locator(`button[data-support-unit="${d.a}"]`);
      await expect(row).toBeVisible();
      // A full-size touch target on the phone layout.
      if (phone) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await row.click();
      await expect(page.locator(`button[data-support-unit="${d.a}"]`)).toHaveCount(0);
      const a = await page.evaluate((id) => {
        const g = (window as unknown as W).__epochGame;
        const u = g.units.find((x: any) => x.id === id);
        return { sel: g.selectedUnitId, orders: u.orders, cam: [g.cameraX, g.cameraY], screen: (window as unknown as W).__epochApp.screen };
      }, d.a);
      expect(a).toEqual({ sel: d.a, orders: 'none', cam: [d.ax, d.ay], screen: 'playing' });
      // Keyboard: Enter on a focused row does the same (and wakes a fortified unit).
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        w.__epochApp.openCityById(g.cities.find((x: any) => x.civId === g.config.playerCivId).id);
      });
      if (phone) await page.getByTestId('city-tab-units').click();
      await page.locator(`button[data-support-unit="${d.b}"]`).focus();
      await page.keyboard.press('Enter');
      const b = await page.evaluate((id) => {
        const g = (window as unknown as W).__epochGame;
        const u = g.units.find((x: any) => x.id === id);
        return { sel: g.selectedUnitId, fortified: u.fortified, cam: [g.cameraX, g.cameraY] };
      }, d.b);
      expect(b).toEqual({ sel: d.b, fortified: false, cam: [d.bx, d.by] });
    });
  }
});
