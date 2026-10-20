import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { buildAdvisorReports } from '../src/game/advisors';
import { traitLabels } from '../src/game/diplomacy';
import { historiansReport } from '../src/game/presentation';
import { CIVS } from '../src/game/types';

/**
 * b176-3 / b176-4 playtest and the #121 QA notes:
 *  1 SETTLER-JOIN-CITY-NO-CONFIRM   2 GOTO-SILENT-DROP            3 LOG-FOG-LEAK
 *  4 GOV-ANARCHY-HINT-STALE         5 GOV-LOCK-LABEL              6 RESEARCH-HINT-STALE
 *  7 ADVISORS-DIALOG-JUMPS          8 END-TURN-NOW-MOVES          9 UNIT-HOME-LABEL
 * 10 HUD-MOOD-AFTER-ANARCHY        11 GOTO-CONFIRM-MAP-JUMPS     12 CITY-FOUNDED-BANNER-CLIPPED
 * 13 VILLAGE-EVENT-REPEATED (play83.spec)                       14 SIZE2-NOTICE-SPAM
 * 15 MULTI-BLOCKED-WORDING         16 STORAGE-FULL-TOAST-COVERS-HEADER-390
 * 17 WARN-DISBAND-FALSE-ALARM
 * b176-5 (prod, T77–80):
 * 18 DIPLO-ALLIANCE-UNDER-PEACE    19 TURNREPORT-X-CLICKTHROUGH (panel-clickthrough-map.spec)
 * 20 TREASURY-UNKNOWN-VS-HISTORIANS 21 TRADE-UPKEEP-SIGN          22 OVERVIEW-SCIENCE-HINT-FAR
 * 23 LEADER-TRAITS-CONTRADICT      24 SENTRY-COSTS-MOVE          25 BUILD-ETA-ROUNDS-DOWN
 */
type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string };

async function tiny(page: Page, opts: { phone?: boolean; moments?: string } = {}): Promise<void> {
  if (opts.phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((m) => {
    if (m) (window as unknown as W).__epochMoments = m;
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  }, opts.moments ?? '');
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

function headless(): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  const p = g.config.playerCivId;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  return { g, p, e };
}

/** A Settlers in the player's city, selected; the map clear around it. Returns ids. */
const settlerInCity = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === p);
    g.units = g.units.filter((u: any) => u.civId !== p || u.x !== c.x || u.y !== c.y);
    const s = g.spawnUnit(p, 'settler', c.x, c.y);
    s.homeCityId = c.id;
    g.selectedUnitId = s.id;
    w.__epochApp.hideOverlay?.();
    w.__epochApp.updateHUD();
    return { sid: s.id, cid: c.id, size: c.size as number };
  });

test.describe('b176-4', () => {
  test('1 Join City lives in More, a tap asks once more; the J key joins at once (Civ II)', async ({ page }) => {
    await tiny(page);
    const d = await settlerInCity(page);
    // Not on the primary bar beside Goto.
    await expect(page.locator('[data-testid="action-buttons"] [data-action="join"]')).toHaveCount(0);
    await page.getByTestId('btn-sheet-more').click();
    const join = page.locator('[data-testid="action-sheet-more"] [data-action="join"]');
    await expect(join).toBeVisible();
    await join.click();
    // First tap arms: nothing joined yet, the button asks.
    expect(await page.evaluate((id) => (window as unknown as W).__epochGame.cities.find((c: any) => c.id === id).size, d.cid)).toBe(d.size);
    await expect(page.locator('[data-testid="action-sheet-more"] [data-action="join"]')).toContainText('Tap again');
    await page.locator('[data-testid="action-sheet-more"] [data-action="join"]').click();
    expect(await page.evaluate((id) => (window as unknown as W).__epochGame.cities.find((c: any) => c.id === id).size, d.cid)).toBe(d.size + 1);
    // The J key: no confirm.
    const d2 = await settlerInCity(page);
    await page.locator('canvas').first().focus().catch(() => {});
    await page.evaluate(() => (window as unknown as W).__epochApp.focusPlayShell?.());
    await page.keyboard.press('j');
    expect(await page.evaluate((id) => (window as unknown as W).__epochGame.cities.find((c: any) => c.id === id).size, d2.cid)).toBe(d2.size + 1);
  });

  test('2 a Goto never ends unsaid: waking logs it, a supported-unit row keeps it, End Turn keeps a shown route', async ({ page }) => {
    // Engine: waking a unit on its way, and being attacked, name the Goto.
    const { g, p, e } = headless();
    const c = g.cities.find((x) => x.civId === p)!;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const t = g.map.tiles[c.y + dy]?.[c.x + dx];
      if (t) Object.assign(t, { terrain: 'grassland', hut: false, river: false });
    }
    const u = g.spawnUnit(p, 'warrior', c.x, c.y);
    u.movesLeft = 0;
    g.setGoto(u, c.x - 3, c.y);
    expect(g.hasActiveGoto(u)).toBe(true);
    g.wakeUnit(u);
    const wname = g.getUnitType('warrior').name;
    expect(g.logEntries[g.logEntries.length - 1]!.text).toBe(`${wname}'s Goto to (${c.x - 3},${c.y}) cancelled: the unit is awake and awaits orders.`);
    void e;

    // UI: a supported-unit row selects the unit and keeps its Goto; End Turn keeps a previewed route.
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const t = g.map.tiles[c.y + dy]?.[c.x + dx];
        if (t) Object.assign(t, { terrain: 'grassland', hut: false, river: false });
      }
      const a = g.spawnUnit(p, 'warrior', c.x, c.y);
      a.homeCityId = c.id;
      a.movesLeft = 0;
      g.setGoto(a, c.x - 3, c.y);
      app.focusSupportedUnit(a.id);
      const kept = g.hasActiveGoto(a);
      // A route previewed (one tap) and End Turn pressed.
      const b = g.spawnUnit(p, 'warrior', c.x, c.y);
      g.selectedUnitId = b.id;
      app.previewGotoTo(c.x, c.y - 3);
      const shown = !!app.gotoPreview;
      app.doEndTurnNow();
      return { kept, shown, bMoved: b.y < c.y || g.hasActiveGoto(b), bOrders: b.orders };
    });
    expect(r.kept).toBe(true);
    expect(r.shown).toBe(true);
    expect(r.bMoved, JSON.stringify(r)).toBe(true);
  });

  test('3 Advisors > Log: a contacted civ’s city affairs need an embassy; wonders are world news', () => {
    const { g, p, e } = headless();
    const me = g.civs[p]!;
    if (!me.met.includes(e)) me.met.push(e);
    me.embassies = (me.embassies ?? []).filter((x) => x !== e);
    const foe = g.cities.find((c) => c.civId === e)!;
    for (const row of g.map.tiles) for (const t of row) if (Array.isArray(t.visible)) t.visible[p] = false;
    const n0 = g.logEntries.length;
    g.log(`${foe.name} grew to size 3.`, 'city', foe);
    g.log(`${foe.name} built Settlers.`, 'city', foe);
    g.log(`The Test completed Colossus in ${foe.name}.`, 'city', foe);
    const after = g.logEntries.slice(n0).map((x) => x.text);
    expect(after).toEqual([`The Test completed Colossus in ${foe.name}.`]);
    // b176-11 ruling: an embassy AND a city in view (an embassy alone is not enough).
    me.embassies = [...(me.embassies ?? []), e];
    g.log(`${foe.name} grew to size 4.`, 'city', foe);
    expect(g.logEntries[g.logEntries.length - 1]!.text).not.toBe(`${foe.name} grew to size 4.`);
    g.map.tiles[foe.y]![foe.x]!.visible[p] = true;
    g.log(`${foe.name} grew to size 5.`, 'city', foe);
    expect(g.logEntries[g.logEntries.length - 1]!.text).toBe(`${foe.name} grew to size 5.`);
  });

  test('4–5 Government screen: the anarchy countdown, and locked governments say what they need', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.techs = civ.techs.filter((t: string) => t !== 'monarchy' && t !== 'the_republic' && t !== 'republic');
      civ.anarchyTurns = 2;
      civ.pendingGovernment = 'monarchy';
      w.__epochApp.showGov();
    });
    const hint = await page.getByTestId('gov-anarchy-len').innerText();
    expect(hint).not.toMatch(/A revolution now means/);
    expect(hint).toMatch(/Anarchy ends in 2 turns; then Monarchy takes effect\./);
    const lock = page.locator('[data-testid^="gov-lock-"]').first();
    await expect(lock).toBeVisible();
    await expect(lock).toContainText(/^Needs /);
    await expect(lock.locator('svg')).toHaveCount(1);
  });

  test('6 Science picker: the hint follows the pick', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.playerCiv.researching = null;
      w.__epochApp.showSciencePicker(null);
    });
    const picker = page.getByTestId('science-picker');
    await expect(picker).toBeVisible();
    // #125 gap (fix/goto-zero-move-followups): the advised advance is pre-selected, so the hint
    // names it from the start; picking another one moves the hint with it.
    const sel = picker.locator('.science-pick-row.selected .science-pick-name');
    const first = ((await sel.textContent()) ?? '').replace(/(Advised|Your research goal)\s*$/, '').trim();
    await expect(picker.getByTestId('science-picker-hint')).toHaveText(`Begin Research to study ${first}.`);
    const row = picker.locator('.science-pick-row:not(.selected)').first();
    await row.click();
    await expect(picker.getByTestId('science-picker-hint')).toHaveText(/^Begin Research to study [A-Z][\w ']+\.$/);
    await expect(picker.getByTestId('science-picker-hint')).not.toHaveText(`Begin Research to study ${first}.`);
  });

  test('7 Advisors: the window’s top stays put from tab to tab (desktop)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('overview'));
    const modal = page.getByTestId('advisors-modal');
    await expect(modal).toBeVisible();
    const tops: number[] = [];
    for (const tab of ['overview', 'cities', 'log', 'military']) {
      await page.evaluate((t) => (window as unknown as W).__epochApp.showAdvisors(t), tab);
      await expect(modal).toBeVisible();
      await page.waitForTimeout(350); // past the open animation's few-pixel rise
      tops.push(Math.round((await modal.boundingBox())!.y));
    }
    // Base: 37,270,242,124. A pixel or two of animation under load is not a jump.
    expect(Math.max(...tops) - Math.min(...tops), tops.join(',')).toBeLessThanOrEqual(3);
  });

  test('8 Menu: End Turn Now keeps its place whether or not a unit is selected', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    const pos = async (withUnit: boolean) => {
      await page.evaluate((withUnit) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const u = g.units.find((x: any) => x.civId === p);
        g.selectedUnitId = withUnit && u ? u.id : null;
        w.__epochApp.updateHUD();
      }, withUnit);
      await page.getByTestId('btn-menu').click();
      const group = page.getByTestId('menu-group-orders');
      await expect(group).toBeVisible();
      const ids = await group.locator('.menu-item').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.testid));
      await page.keyboard.press('Escape');
      return ids.indexOf('menu-endturn-now');
    };
    const a = await pos(false);
    const b = await pos(true);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b).toBe(a);
  });

  test('9 the unit card labels the home city', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    const name = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      const u = g.spawnUnit(p, 'warrior', c.x + 1, c.y);
      u.homeCityId = c.id;
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      return c.name as string;
    });
    await expect(page.getByTestId('unit-home')).toHaveText(`Home: ${name}`);
  });

  test('10 top-bar moods: live counts; in anarchy the tooltip says luxuries take all trade', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.anarchyTurns = 2;
      civ.pendingGovernment = 'monarchy';
      for (const c of g.cities) if (c.civId === civ.id) g.refreshCityMood(c);
      w.__epochApp.updateHUD();
      const el = w.__epochApp.root.querySelector('[data-testid="hud-mood"]');
      const sum = g.cities.filter((c: any) => c.civId === civ.id).reduce((a: number, c: any) => a + (c.happy ?? 0), 0);
      return { title: el.title as string, nums: [...el.querySelectorAll('.hud-num')].map((n: any) => Number(n.textContent)), sum };
    });
    expect(r.title).toMatch(/Anarchy: all trade goes to luxuries/);
    expect(r.nums[0]).toBe(r.sum);
  });

  test('11 confirming a Goto does not move the map to a next unit already on screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    const r = await page.evaluate(async () => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const t = g.map.tiles[c.y + dy]?.[c.x + dx];
        if (t) Object.assign(t, { terrain: 'grassland', hut: false, river: false });
      }
      for (const u of g.units) if (u.civId === p) u.movesLeft = 0;
      const a = g.spawnUnit(p, 'warrior', c.x, c.y);
      const b = g.spawnUnit(p, 'warrior', c.x + 1, c.y + 1);
      void b;
      g.selectedUnitId = a.id;
      g.cameraX = c.x;
      g.cameraY = c.y;
      app.updateHUD();
      const cam0 = [g.cameraX, g.cameraY];
      app.previewGotoTo(c.x - 1, c.y);
      app.confirmGotoPreview();
      await new Promise((res) => setTimeout(res, 800));
      return { cam0, cam1: [g.cameraX, g.cameraY], sel: g.selectedUnitId, b: b.id, aMoves: a.movesLeft };
    });
    expect(r.sel, JSON.stringify(r)).toBe(r.b);
    expect(r.cam1).toEqual(r.cam0);
  });

  test('12 city founded banner: never unfurled by clipping (no cut-off text mid-way)', async ({ page }) => {
    await tiny(page, { moments: 'full' });
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      w.__epochApp.moments.reset?.();
      const ok = w.__epochApp.moments.cityFounded(c);
      const el = w.__epochApp.root.querySelector('[data-testid="beat-city-founded"]');
      const parts = [el.querySelector('.mo-found-ribbon'), el.querySelector('.mo-found-name')];
      const frames = parts.flatMap((p: any) => p.getAnimations().flatMap((a: any) => a.effect.getKeyframes()));
      return { ok, n: frames.length, clip: frames.filter((f: any) => f.clipPath && f.clipPath !== 'none').length };
    });
    expect(r.ok).toBe(true);
    expect(r.n).toBeGreaterThan(0);
    expect(r.clip).toBe(0);
  });

  test('14 a Settlers held for growth: the notice once, with what to do; the panel says what it waits for', async ({ page }) => {
    const { g, p } = headless();
    const c = g.cities.find((x) => x.civId === p)!;
    c.size = 1;
    c.production = 'settler';
    c.shields = g.prodCost('settler');
    g.processCity(c);
    g.processCity(c);
    g.processCity(c);
    const lines = g.logEntries.filter((e) => e.text.includes('must grow to size 2'));
    expect(lines.length, lines.map((l) => l.text).join(' | ')).toBe(1);
    expect(lines[0]!.text).toMatch(/must grow to size 2 before completing Settlers? — (it grows in \d+ turns?; switch production meanwhile to use the shields|it is not growing: work more food tiles or switch production)\.$/);

    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.size = 1;
      c.production = 'settler';
      c.shields = g.prodCost('settler');
      w.__epochApp.openCityById(c.id);
    });
    await expect(page.getByTestId('prod-turns').first()).toHaveText('waits for size 2');
  });

  test('15 several blocked tiles: each direction once, the count when they share one', async ({ page }) => {
    await tiny(page);
    const warn = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const civ = g.playerCiv;
      civ.government = 'monarchy';
      civ.anarchyTurns = 0;
      const foe = g.civs.find((c: any) => c.id !== p && !c.isBarbarian && c.alive !== false);
      civ.atWar = civ.atWar.filter((id: number) => id !== foe.id);
      foe.atWar = foe.atWar.filter((id: number) => id !== p);
      const city = g.cities.find((c: any) => c.civId === p);
      city.name = 'Londinium';
      g.units = g.units.filter((u: any) => u.civId !== p);
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t) Object.assign(t, { terrain: dx === 0 && dy === 0 ? 'grassland' : 'tundra', special: null, river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false, pollution: false, fallout: false });
        }
      const blocked = [{ dx: 1, dy: -1 }, { dx: 2, dy: -1 }, { dx: 1, dy: -2 }, { dx: 0, dy: 1 }];
      for (const o of blocked) {
        g.map.tiles[city.y + o.dy][city.x + o.dx].terrain = 'grassland';
        g.spawnUnit(foe.id, 'warrior', city.x + o.dx, city.y + o.dy).fortified = true;
      }
      Object.assign(city, {
        size: 4,
        food: 0,
        worked: [{ dx: -1, dy: 0 }, { dx: -1, dy: 1 }, { dx: -1, dy: -1 }, { dx: 1, dy: 0 }],
        displaced: blocked,
        specialists: { entertainer: 0, taxman: 0, scientist: 0 },
        production: 'coinage',
        shields: 0,
        queue: [],
      });
      g.refreshCityMood(city);
      return (w.__epochApp.foresightWarnings() as any[]).map((x) => x.text).find((t: string) => t.startsWith('Londinium is starving')) ?? '';
    });
    expect(warn).toBeTruthy();
    expect(warn).toContain('4 of its tiles, to the north-east and south, are blocked by');
    expect(warn).not.toMatch(/north-east and north-east/);
  });

  test('16 full storage at 390: the toast keeps to one sentence and clears the Save / Load title', async ({ page }) => {
    await tiny(page, { phone: true });
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.runAutosave();
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k.startsWith('epoch-ii-named-')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return orig.call(this, k, v);
      };
    });
    await page.keyboard.press('Control+s');
    const input = page.getByTestId('save-name-input');
    await input.fill('Third');
    await page.getByTestId('save-named-btn').click();
    await expect(page.getByTestId('save-error')).toContainText('Your newest autosave is kept on purpose');
    const toast = page.getByTestId('ui-toast');
    await expect(toast).toHaveText('Storage is full — delete a save slot to make room.');
    const t = (await toast.boundingBox())!;
    const head = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="overlay"] .modal')!;
      const bar = m.querySelector('.civ2-titlebar')!.getBoundingClientRect();
      const count = m.querySelector('.sv-count, [data-testid="save-count"], .title-meta');
      const cr = count ? count.getBoundingClientRect() : bar;
      return { top: bar.top, bottom: Math.max(bar.bottom, cr.bottom) };
    });
    const overlaps = t.y < head.bottom && t.y + t.height > head.top;
    expect(overlaps, JSON.stringify({ t, head })).toBe(false);
  });

  test('17 a starving city that End Turn’s own layout check will feed gets no disband / shrink forecast', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const civ = g.playerCiv;
      civ.government = 'monarchy';
      civ.anarchyTurns = 0;
      const city = g.cities.find((c: any) => c.civId === p);
      city.name = 'Rome';
      g.cities = g.cities.filter((c: any) => c.civId !== p || c === city);
      g.units = g.units.filter((u: any) => u.civId !== p);
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          const grass = (dx === 0 && dy === 0) || dy === 1;
          if (t) Object.assign(t, { terrain: grass ? 'grassland' : 'hills', special: null, river: false, riverMask: 0, improvement: null, road: false, rail: false, hut: false, pollution: false, fallout: false });
        }
      Object.assign(city, {
        size: 3,
        food: 0,
        // Three hills: 0 food each — starving, though three grassland tiles would feed it.
        worked: [{ dx: -1, dy: -1 }, { dx: 0, dy: -1 }, { dx: 1, dy: -1 }],
        specialists: { entertainer: 0, taxman: 0, scientist: 0 },
        buildings: ['palace', 'temple'],
        production: 'coinage',
        shields: 0,
        queue: [],
      });
      const s = g.spawnUnit(p, 'settler', city.x, city.y);
      s.homeCityId = city.id;
      g.refreshCityMood(city);
      const net = g.cityYield(city).food;
      const warn = (w.__epochApp.foresightWarnings() as any[]).map((x) => x.text).filter((t: string) => t.startsWith('Rome is starving'));
      const units0 = g.units.filter((u: any) => u.civId === p).length;
      const size0 = city.size;
      g.processCity(city);
      return { net, warn, feeds: g.turnCheckFeeds ? true : null, kept: g.units.filter((u: any) => u.civId === p).length === units0 && city.size === size0, foodAfter: g.cityYield(city).food };
    });
    expect(r.net).toBeLessThan(0);
    expect(r.kept, JSON.stringify(r)).toBe(true);
    expect(r.foodAfter).toBeGreaterThanOrEqual(0);
    expect(r.warn, JSON.stringify(r)).toEqual([]);
  });

  test('18 an accepted peace suggests nothing in its place (no Propose alliance under the cursor) and costs patience', async ({ page }) => {
    await tiny(page);
    const ai = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!g.playerCiv.met.includes(ai.id)) g.playerCiv.met.push(ai.id);
      if (!ai.met.includes(p)) ai.met.push(p);
      // No treaty, no war: the ladder's next rung is peace.
      ai.atWar = ai.atWar.filter((x: number) => x !== p);
      g.playerCiv.atWar = g.playerCiv.atWar.filter((x: number) => x !== ai.id);
      ai.ceasefires = ai.ceasefires.filter((x: any) => x.id !== p);
      g.playerCiv.ceasefires = g.playerCiv.ceasefires.filter((x: any) => x.id !== ai.id);
      ai.attitudes[p] = 100;
      g.pendingDiplomacy = [];
      w.__epochApp.showDiploMeeting(ai.id);
      return ai.id as number;
    });
    const primary = page.getByTestId('dm-primary');
    await expect(primary).toHaveText('Propose peace');
    await expect(page.getByTestId('dm-patience')).toHaveText('3 of 3 proposals');
    await page.waitForTimeout(600); // past the Audience's entrance animation
    const at = (await primary.boundingBox())!;
    await primary.click();
    await expect(page.getByTestId('dm-treaty')).toHaveText(/Peace/);
    // Same spot, nothing proposed by a second press: a disabled placeholder, not the next rung.
    await expect(primary).toBeVisible();
    await expect(primary).toBeDisabled();
    await expect(primary).not.toContainText('alliance');
    await page.waitForTimeout(600);
    const at2 = (await primary.boundingBox())!;
    // The footer is right-aligned: the button keeps its right edge, and the old press point is on it.
    expect(Math.abs(at2.x + at2.width - (at.x + at.width))).toBeLessThan(2);
    expect(at2.x).toBeLessThanOrEqual(at.x + at.width / 2);
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await page.waitForTimeout(200);
    expect(await page.evaluate((id) => (window as unknown as W).__epochGame.playerCiv.alliances.includes(id), ai)).toBe(false);
    await expect(page.getByTestId('dm-treaty')).toHaveText(/Peace/);
    // Civ II patience counts every envoy, accepted or not.
    await expect(page.getByTestId('dm-patience')).toHaveText('2 of 3 proposals');
    await expect(page.getByTestId('diplo-meeting')).toBeVisible();
  });

  test('20 Historians keep a treasury Diplomacy calls Unknown hidden; the bars line up', async ({ page }) => {
    const { g, p, e } = headless();
    g.civs[p]!.met = [...new Set([...(g.civs[p]!.met ?? []), e])];
    g.civs[p]!.embassies = (g.civs[p]!.embassies ?? []).filter((x: number) => x !== e);
    g.civs[e]!.gold = 152;
    const row = historiansReport(g, 'wealth').rows.find((r) => r.civId === e)!;
    expect(row.known).toBe(true);
    expect(row.hidden).toBe(true);
    expect(historiansReport(g, 'wealth').rows.find((r) => r.civId === p)!.hidden).toBeFalsy();
    expect(historiansReport(g, 'largest').rows.find((r) => r.civId === e)!.hidden).toBeFalsy();
    g.civs[p]!.embassies = [...(g.civs[p]!.embassies ?? []), e];
    expect(historiansReport(g, 'wealth').rows.find((r) => r.civId === e)!.hidden).toBeFalsy();
    // Each row is its own grid: values of different widths must not shift the bars.
    await tiny(page);
    const bars = await page.evaluate(() => {
      const host = document.createElement('div');
      host.className = 'mo-hist-card s-parch';
      host.style.cssText = 'position:fixed;left:0;top:0;width:600px;z-index:99999';
      host.innerHTML = `<ol class="mo-hist">${['8 gold', '152 gold', 'Unknown', '12,345 gold']
        .map((v) => `<li class="mo-hist-row" style="--w:50%;animation:none"><span class="mo-hist-rank">1</span><span class="mo-hist-name">Romans</span><span class="mo-hist-bar"><i></i></span><span class="mo-hist-val">${v}</span></li>`)
        .join('')}</ol>`;
      document.body.appendChild(host);
      const r = [...host.querySelectorAll('.mo-hist-bar')].map((b) => b.getBoundingClientRect()).map((b) => [Math.round(b.left), Math.round(b.right)]);
      host.remove();
      return r;
    });
    for (const b of bars) expect(b, JSON.stringify(bars)).toEqual(bars[0]);
  });

  test('21 the Trade tab lists each city\'s upkeep unsigned, like the upkeep table', async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      if (!c.buildings.includes('temple')) c.buildings.push('temple');
      w.__epochApp.showAdvisors('trade');
      return c.id as number;
    });
    const cell = page.getByTestId(`trade-city-upkeep-${id}`);
    await expect(cell).toBeVisible();
    await expect(cell).toHaveText(/^\d+$/);
    expect(Number(await cell.textContent())).toBeGreaterThan(0);
  });

  test('22 the science overview hints at the current research, not the Epoch Spire', () => {
    const { g, p } = headless();
    const civ = g.civs[p]!;
    civ.techs = ['alphabet'];
    civ.researchGoal = null;
    civ.researching = 'bronze_working';
    const sci = buildAdvisorReports(g).find((r) => r.id === 'science')!;
    const text = sci.lines.map((l) => l.text).join('\n');
    expect(text).not.toContain('Space Flight unlocks the Epoch Spire');
    expect(text).toContain('Bronze Working opens Spearman, Colossus of Dawn.');
  });

  test('23 leader traits never read as a contradiction (Peaceful · Militaristic)', () => {
    for (const c of CIVS) {
      const t = traitLabels(c.id);
      expect(t).not.toContain('Militaristic');
      expect(t).not.toContain('Civilized');
      expect(t.every((x) => typeof x === 'string' && x.length > 0)).toBe(true);
    }
  });

  test('24 Sentry ends the unit\'s turn without spending its moves (Civ II); the card shows them', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      const u = g.spawnUnit(p, 'warrior', c.x, c.y);
      g.selectedUnitId = u.id;
      app.updateHUD();
      const before = u.movesLeft;
      app.runUnitAction('sentry');
      const queued = app.playerMovableUnits().some((x: any) => x.id === u.id);
      g.selectedUnitId = u.id;
      app.updateHUD();
      return { before, queued, orders: u.orders };
    });
    expect(r.orders).toBe('sentry');
    expect(r.queued).toBe(false);
    await expect(page.getByTestId('unit-moves')).toHaveText(String(r.before));
  });

  test('25 a build row shows the stored shields its ETA counts: ceil((cost − stored) / rate)', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      Object.assign(c, { production: null, shields: 1, shieldCat: null, preSwitchShields: null, queue: [] });
      g.playerProductionIdleQueue = [{ cityId: c.id, finishedId: 'idle', finishedName: '' }];
      g.screen = 'playing';
      app.closeOverlayToMap();
      app.productionPickerTab = 'units';
      app.showProductionPicker();
      const cost = g.prodCost('settler');
      const per = g.cityNetShields(c, g.cityYield(c), 'settler');
      return { cost, per };
    });
    const meta = page.getByTestId('prod-cost-eta-settler');
    await expect(meta).toBeVisible();
    const eta = r.per > 0 ? `${Math.ceil((r.cost - 1) / r.per)}t` : '∞';
    await expect(meta).toHaveText(`1/${r.cost} · ${eta}`);
    await expect(meta).toHaveAttribute('title', new RegExp(`^1 of ${r.cost} shields stored · \\+${r.per}/turn$`));
  });
});
