import { test, expect, type Page } from '@playwright/test';
import { tileBaseYield } from '../src/game/economy';
import { allPediaEntries } from '../src/game/pedia';

/**
 * QA on 2f96ac0: taking or razing a city tells the player at once (toast with the plunder)
 * and in that turn's report, whatever the path (click-move, Goto, attack-then-walk-in);
 * the tech card's Continue fits a phone; the River entry describes the overlay; the city
 * square is irrigated where possible and yields at least 1 shield (TER-10).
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

async function tileClient(page: Page, x: number, y: number) {
  return page.evaluate(
    ([tx, ty]) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const r = w.__epochApp.renderer;
      const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
      const rect = r.canvas.getBoundingClientRect();
      return { x: rect.left + s.x, y: rect.top + s.y };
    },
    [x, y]
  );
}

/**
 * At war with the rival; a rival city named `name` of `size` three tiles east of our city on
 * cleared grassland, optionally with a Warrior inside; our units `ours` on (cx - dist, cy).
 */
async function stage(page: Page, o: { name: string; size: number; defender?: boolean; ours: string[]; dist: number; gold?: number }) {
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const app = w.__epochApp;
    const p = g.config.playerCivId;
    const home = g.cities.find((c: any) => c.civId === p);
    const foe = g.cities.find((c: any) => c.civId !== p).civId;
    if (!g.playerCiv.atWar.includes(foe)) g.playerCiv.atWar.push(foe);
    if (!g.civs[foe].atWar.includes(p)) g.civs[foe].atWar.push(p);
    const cx = home.x + 3;
    const cy = home.y;
    for (let x = cx - 2; x <= cx; x++) {
      const t = g.map.tiles[cy][x];
      t.terrain = 'grassland';
      t.river = false;
      t.improvement = null;
      t.hut = false;
      g.units = g.units.filter((u: any) => !(u.x === x && u.y === cy));
    }
    const city = g.spawnCity(foe, cx, cy, o.size);
    city.name = o.name;
    g.civs[foe].gold = o.gold ?? 100;
    if (o.defender) g.spawnUnit(foe, 'warrior', cx, cy);
    const ids = o.ours.map((t) => g.spawnUnit(p, t, cx - o.dist, cy).id);
    g.refreshVision();
    g.selectedUnitId = ids[0];
    g.cameraX = cx - 1;
    g.cameraY = cy;
    app.notifs?.clear();
    app.updateHUD();
    return { cx, cy, ids, foe, gold: g.playerCiv.gold as number };
  }, o);
}

const playerLine = (page: Page, re: string) =>
  page.evaluate((src) => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    return g.logEntries.filter((e: any) => new RegExp(src).test(e.text) && Array.isArray(e.civIds) && e.civIds.includes(p) && e.turn === g.turn).length;
  }, re);

async function endTurnReport(page: Page) {
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    a.hideOverlay();
    a.doEndTurn();
  });
  return page.getByTestId('turn-report');
}

test.describe('city captured / destroyed: immediate feedback (desktop)', () => {
  test('click-move into an empty size-1 enemy city: toast with the plunder, tagged log line, same-turn report', async ({ page }) => {
    await tiny(page);
    const d = await stage(page, { name: 'Paris', size: 1, ours: ['warrior'], dist: 1 });
    await page.waitForTimeout(100);
    const pt = await tileClient(page, d.cx, d.cy);
    await page.mouse.click(pt.x, pt.y);
    const plunder = await page.evaluate((g0) => (window as unknown as W).__epochGame.playerCiv.gold - g0, d.gold);
    expect(plunder).toBeGreaterThan(0);
    expect(await page.evaluate(([x, y]) => !!(window as unknown as W).__epochGame.cityAt(x, y), [d.cx, d.cy])).toBe(false);
    await expect(page.getByTestId('ui-toast')).toHaveText(`Paris destroyed! We plundered ${plunder} gold.`);
    await expect(page.locator('[data-testid="notif"] .notif[aria-label^="Paris destroyed!"]')).toHaveCount(1);
    expect(await playerLine(page, `^Paris was destroyed by the Romans! The Romans plundered ${plunder} gold\\.$`)).toBe(1);
    const report = await endTurnReport(page);
    await expect(report).toContainText(`Paris was destroyed by the Romans! The Romans plundered ${plunder} gold.`);
  });

  test('attack, then walk into the emptied city (QA\'s Paris): the razing line survives the battle card', async ({ page }) => {
    await tiny(page);
    const d = await stage(page, { name: 'Paris', size: 2, defender: true, ours: ['armor', 'warrior'], dist: 1 });
    // The Armor kills the only defender: Paris drops to size 1 and stands empty.
    await page.evaluate((d) => {
      const g = (window as unknown as W).__epochGame;
      const a = g.units.find((u: any) => u.id === d.ids[0]);
      g.tryMoveOrAttack(a, d.cx, d.cy);
      g.selectedUnitId = d.ids[1];
      (window as unknown as W).__epochApp.updateHUD();
    }, d);
    expect(await page.evaluate(([x, y]) => (window as unknown as W).__epochGame.cityAt(x, y)?.size, [d.cx, d.cy])).toBe(1);
    const pt = await tileClient(page, d.cx, d.cy);
    await page.mouse.click(pt.x, pt.y);
    await expect(page.getByTestId('ui-toast')).toContainText(/^Paris destroyed! We plundered \d+ gold\.$/);
    const report = await endTurnReport(page);
    await expect(report).toContainText(/Your Armor\*? destroyed the \w+ Warrior(?:; your Armor is now a veteran)?\./);
    await expect(report).toContainText(/Paris was destroyed by the Romans! The Romans plundered \d+ gold\./);
  });

  test('Goto into an empty size-1 enemy city: same toast and report line', async ({ page }) => {
    await tiny(page);
    const d = await stage(page, { name: 'Susa', size: 1, ours: ['horseman'], dist: 2 });
    const ok = await page.evaluate((d) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.id === d.ids[0]);
      const r = g.setGoto(u, d.cx, d.cy);
      (window as unknown as W).__epochApp.updateHUD();
      return r;
    }, d);
    expect(ok).toBe(true);
    const plunder = await page.evaluate((g0) => (window as unknown as W).__epochGame.playerCiv.gold - g0, d.gold);
    expect(plunder).toBeGreaterThan(0);
    await expect(page.getByTestId('ui-toast')).toHaveText(`Susa destroyed! We plundered ${plunder} gold.`);
    expect(await playerLine(page, '^Susa was destroyed by the Romans!')).toBe(1);
    const report = await endTurnReport(page);
    await expect(report).toContainText(`Susa was destroyed by the Romans! The Romans plundered ${plunder} gold.`);
  });

  test('capturing a size-3 city: toast "captured" with the plunder, report line', async ({ page }) => {
    await tiny(page);
    const d = await stage(page, { name: 'Thebes', size: 3, ours: ['warrior'], dist: 1 });
    const pt = await tileClient(page, d.cx, d.cy);
    await page.mouse.click(pt.x, pt.y);
    const r = await page.evaluate(([x, y]) => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cityAt(x, y);
      return { owner: c?.civId, size: c?.size, pid: g.config.playerCivId };
    }, [d.cx, d.cy]);
    expect(r.owner).toBe(r.pid);
    expect(r.size).toBe(2);
    const plunder = await page.evaluate((g0) => (window as unknown as W).__epochGame.playerCiv.gold - g0, d.gold);
    expect(plunder).toBeGreaterThan(0);
    await expect(page.getByTestId('ui-toast')).toContainText(new RegExp(`^Thebes captured! We plundered ${plunder} gold`));
    expect(await playerLine(page, '^Thebes captured by the Romans from the ')).toBe(1);
    const report = await endTurnReport(page);
    await expect(report).toContainText(/Thebes captured by the Romans from the /);
  });
});

test.describe('city square (TER-10) and the River entry', () => {
  const civ = { id: 0, government: 'autocracy', anarchyTurns: 0, techs: [] as string[] } as never;
  const tile = (terrain: string, extra: Record<string, unknown> = {}) =>
    ({ x: 0, y: 0, terrain, river: false, riverMask: 0, road: false, rail: false, improvement: null, pollution: false, special: null, hut: false, explored: [], visible: [], ...extra }) as never;

  test('a city on hills works a 2 food · 1 shield square; grassland stays 3/1/1; forest is not irrigated', () => {
    const hills = tileBaseYield(tile('hills'), civ, { cityCenter: true });
    expect(hills.food).toBeGreaterThanOrEqual(2);
    expect(hills.shields).toBeGreaterThanOrEqual(1);
    expect(hills).toEqual({ food: 2, shields: 1, trade: 0 });
    expect(tileBaseYield(tile('grassland'), civ, { cityCenter: true })).toEqual({ food: 3, shields: 1, trade: 1 });
    // Already irrigated by Settlers: never twice.
    expect(tileBaseYield(tile('grassland', { improvement: 'irrigation' }), civ, { cityCenter: true }).food).toBe(3);
    // Terrain that cannot be irrigated gets no automatic irrigation; still at least 1 shield.
    expect(tileBaseYield(tile('forest'), civ, { cityCenter: true })).toEqual({ food: 1, shields: 2, trade: 0 });
    expect(tileBaseYield(tile('tundra', { river: true }), civ, { cityCenter: true })).toEqual({ food: 2, shields: 1, trade: 1 });
    // Off the centre, nothing changes.
    expect(tileBaseYield(tile('hills'), civ)).toEqual({ food: 1, shields: 0, trade: 0 });
  });

  test('Pedia: River lists only the overlay\'s modifiers; City Square explains the rule', () => {
    const all = allPediaEntries();
    const river = all.find((e) => e.id === 'river')!;
    const text = [river.blurb, ...river.lines].join('\n');
    expect(text).toContain('+1 trade');
    expect(text).toContain('×1.5');
    expect(text).toMatch(/1\/3 of a move/);
    expect(text).toMatch(/water source/);
    expect(text).not.toMatch(/Food 2|Mine:|Transform/);
    const sq = all.find((e) => e.id === 'rules_city_square')!;
    expect(sq.lines.join(' ')).toMatch(/hills/);
    expect(sq.lines.join(' ')).toMatch(/at least 1 shield/);
  });

  test('city screen: a hills capital shows its square in "from land", matching the food produced', async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const t = g.map.tiles[city.y][city.x];
      t.terrain = 'hills';
      t.river = false;
      t.improvement = null;
      t.special = null;
      city.size = 1;
      city.worked = city.worked.slice(0, 1);
      w.__epochApp.openCityById(city.id);
      return city.id;
    });
    expect(id).toBeGreaterThan(0);
    const sum = page.getByTestId('citygrid-summary');
    await expect(sum).toBeVisible();
    const land = Number((await sum.locator('.cg-tot .cg-y b').first().textContent())!.trim());
    const produced = Number(/(\d+) produced/.exec((await page.getByTestId('yield-food-produced').textContent())!)![1]);
    expect(land).toBe(produced);
  });
});

test.describe('tech card on a phone (390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('bought advance card: "Research continues" above, Continue fully visible and ≥ 44 px wide', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __epochMoments: string }).__epochMoments = 'full';
    });
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const a = w.__epochApp;
      a.moments.reset();
      const c = g.playerCiv;
      c.techs = c.techs.filter((t: string) => t !== 'ceremonial_burial' && t !== 'map_making');
      c.researching = 'map_making';
      c.researchProgress = 0;
      g.gainTech(c, 'ceremonial_burial', 'bought', g.cities.find((x: any) => x.civId !== g.config.playerCivId).civId);
      a.updateHUD();
    });
    const layer = page.getByTestId('moment-layer');
    await expect(layer).toBeVisible();
    const cont = page.getByTestId('moment-continue');
    await expect(cont).toBeVisible();
    await expect(layer).toContainText('Research continues');
    const r = await cont.evaluate((b) => {
      const bb = b.getBoundingClientRect();
      const card = (b.closest('.mo-tech-card') ?? b.closest('.mo-card') ?? b.parentElement!)!.getBoundingClientRect();
      const note = b.parentElement!.querySelector('.mo-continues')?.getBoundingClientRect();
      return { bb: { l: bb.left, r: bb.right, t: bb.top, b: bb.bottom, w: bb.width }, card: { l: card.left, r: card.right, t: card.top, b: card.bottom }, vw: innerWidth, vh: innerHeight, noteAbove: note ? note.bottom <= bb.top + 0.5 : true, fits: b.scrollWidth <= b.clientWidth + 1 };
    });
    expect(r.bb.w).toBeGreaterThanOrEqual(44);
    expect(r.bb.l).toBeGreaterThanOrEqual(0);
    expect(r.bb.r).toBeLessThanOrEqual(r.vw);
    expect(r.bb.b).toBeLessThanOrEqual(r.vh);
    expect(r.bb.l).toBeGreaterThanOrEqual(r.card.l - 0.5);
    expect(r.bb.r).toBeLessThanOrEqual(r.card.r + 0.5);
    expect(r.noteAbove).toBe(true);
    expect(r.fits).toBe(true);
  });

  test('discovery card with a next pick: "Research X" and Tech tree both fit', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __epochMoments: string }).__epochMoments = 'full';
    });
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const a = w.__epochApp;
      a.moments.reset();
      const c = g.playerCiv;
      c.techs = c.techs.filter((t: string) => t !== 'ceremonial_burial');
      c.researching = null;
      c.researchGoal = null;
      g.gainTech(c, 'ceremonial_burial', 'bought', g.cities.find((x: any) => x.civId !== g.config.playerCivId).civId);
      a.updateHUD();
    });
    await expect(page.getByTestId('moment-layer')).toBeVisible();
    for (const id of ['moment-research', 'moment-tech-tree']) {
      const b = page.getByTestId(id);
      await expect(b).toBeVisible();
      const r = await b.evaluate((el) => {
        const bb = el.getBoundingClientRect();
        return { l: bb.left, r: bb.right, b: bb.bottom, w: bb.width, vw: innerWidth, vh: innerHeight };
      });
      expect(r.w).toBeGreaterThanOrEqual(44);
      expect(r.l).toBeGreaterThanOrEqual(0);
      expect(r.r).toBeLessThanOrEqual(r.vw);
      expect(r.b).toBeLessThanOrEqual(r.vh);
    }
  });
});
