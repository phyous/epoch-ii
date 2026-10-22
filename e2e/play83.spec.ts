import { test, expect, type Page } from '@playwright/test';

/**
 * QA play83: turn report covers the whole turn (tech, villages), anarchy length matches the
 * Oedo-year rule, the units-here sheet is never under the selection card, Move all previews
 * the whole stack (and lives under More), Pedia search keeps its letters, moment Skip
 * controls stay off the top bar, the Government footer has its own backdrop, city
 * catalogue rows fit their column, and city names paint over units.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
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

/** Clear any moments the End Turn queued so the report shows. */
async function settleMoments(page: Page) {
  for (let i = 0; i < 20; i++) {
    const busy = await page.evaluate(() => {
      const mo = document.querySelector('.mo-layer');
      if (!mo) return false;
      ((mo.querySelector('[data-mo-primary]') ?? mo.querySelector('[data-testid="moment-skip"]')) as HTMLElement | null)?.click();
      return true;
    });
    if (!busy) return;
    await page.waitForTimeout(250);
  }
}

/** Own city with three fresh units on it (warrior, horseman, archer); the warrior selected. */
async function stackInCity(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
    const ids = ['warrior', 'horseman', 'archer'].map((t) => g.spawnUnit(p, t, city.x, city.y).id);
    let target: any = null;
    for (const [dx, dy] of [[3, 0], [0, 3], [-3, 0], [0, -3], [3, 3], [-3, -3], [2, 0], [0, 2], [-2, 0], [0, -2]]) {
      const x = city.x + dx;
      const y = city.y + dy;
      const t = g.map.tiles[y]?.[x];
      if (!t || t.terrain === 'ocean' || g.cityAt(x, y) || g.unitsAt(x, y).length) continue;
      t.explored[p] = true;
      if (ids.every((id) => g.findUnitPath(g.units.find((o: any) => o.id === id), x, y).length)) {
        target = { x, y };
        break;
      }
    }
    g.selectedUnitId = ids[0];
    g.cameraX = city.x;
    g.cameraY = city.y;
    w.__epochApp.updateHUD();
    w.__epochApp.renderer.render(g);
    return { cx: city.x, cy: city.y, ids, target, name: city.name };
  });
}

test.describe('play83 turn report + anarchy (desktop)', () => {
  test('turn report lists a tech discovered at End Turn, not a village find already toasted during the turn', async ({ page }) => {
    await tiny(page);
    // A village found by our own unit mid-turn (forced gold roll): logged, toasted, reported.
    const hut = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      let spot: any = null;
      for (let dy = -4; dy <= 4 && !spot; dy++)
        for (let dx = -4; dx <= 4 && !spot; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 3) continue;
          const a = g.map.tiles[city.y + dy]?.[city.x + dx];
          const b = g.map.tiles[city.y + dy]?.[city.x + dx + 1];
          const free = (t: any) => t && t.terrain !== 'ocean' && !g.unitsAt(t.x, t.y).length && !g.cityAt(t.x, t.y);
          if (free(a) && free(b)) spot = [a, b];
        }
      const [from, to] = spot;
      to.hut = true;
      const u = g.spawnUnit(p, 'warrior', from.x, from.y);
      const next = g.rng.next.bind(g.rng);
      let first = true;
      g.rng.next = () => (first ? ((first = false), 0.01) : next());
      g.moveUnit(u, to.x, to.y);
      g.rng.next = next;
      w.__epochApp.updateHUD();
      return g.logEntries[g.logEntries.length - 1].text as string;
    });
    expect(hut).toMatch(/found \d+ gold in an abandoned village/);
    await expect(page.getByTestId('ui-toast')).toContainText(/abandoned village/);
    // Research that completes during End Turn.
    const tech = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      if (!civ.researching) civ.researching = 'mysticism';
      civ.researchProgress = g.researchCost(civ, civ.researching) + 5;
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) g.fortifyUnit(u);
      const name = civ.researching;
      w.__epochApp.doEndTurnNow();
      return name as string;
    });
    expect(tech).toBeTruthy();
    await settleMoments(page);
    const report = page.getByTestId('turn-report');
    await expect(report).toBeVisible();
    await expect(page.getByTestId('turn-report-quiet')).toHaveCount(0);
    await expect(report).toContainText(/discovered/);
    // VILLAGE-EVENT-REPEATED: the village gold was told by its toast when found (Civ II's
    // one message) — the next turn report does not repeat it.
    await expect(report).not.toContainText(/abandoned village/);
  });

  test('a turn report never names a civ the player has not met', async ({ page }) => {
    await tiny(page);
    const report = (met: boolean) =>
      page.evaluate((met) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const p = g.config.playerCivId;
        const rivalCity = g.cities.find((c: any) => c.civId !== p && !g.civs[c.civId]?.isBarbarian);
        const others = (g.playerCiv.met ?? []).filter((id: number) => id !== rivalCity.civId);
        g.playerCiv.met = met ? [...others, rivalCity.civId] : others;
        // LOG-FOG-ALLOWLIST: another civ's own diplomacy needs an embassy, not just contact.
        g.playerCiv.embassies = met ? [rivalCity.civId] : [];
        app.lastTurnDiff = null;
        // Through the engine's log fog (unmet civs' news never reaches the log).
        const text = `Envoys from ${rivalCity.name} sign a treaty (${met ? 'met' : 'unmet'}).`;
        g.log(text, 'diplomacy', null, [rivalCity.civId]);
        app.showTurnReport(g.logEntries.filter((e: any) => e.text === text), g.turn);
        return { name: rivalCity.name as string, text: document.querySelector('[data-testid="turn-report"]')!.textContent ?? '' };
      }, met);
    const hidden = await report(false);
    expect(hidden.text).not.toContain(hidden.name);
    const shown = await report(true);
    expect(shown.text).toContain(`Envoys from ${shown.name} sign a treaty (met)`);
  });

  for (const turn of [200, 201, 202, 203]) {
    test(`revolution on turn ${turn % 4 === 0 ? 'an Oedo year' : `Oedo+${turn % 4}`}: the promised anarchy length is what happens`, async ({ page }) => {
      await tiny(page);
      await page.evaluate((turn) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        g.turn = turn;
        g.playerCiv.government = 'autocracy';
        g.playerCiv.anarchyTurns = 0;
        g.playerCiv.pendingGovernment = null;
        if (!g.playerCiv.techs.includes('monarchy')) g.playerCiv.techs.push('monarchy');
        w.__epochApp.showGov();
      }, turn);
      const hint = await page.getByTestId('gov-anarchy-len').innerText();
      const promised = Number(/means (\d) turns?/.exec(hint)?.[1]);
      expect(promised).toBe(((4 - (turn % 4)) % 4) + 1);
      expect(hint).toMatch(/Oedo/);
      await page.getByTestId('gov-monarchy').click();
      await expect(page.getByTestId('gov-confirm')).toContainText(`${promised} turn${promised === 1 ? '' : 's'} of anarchy`);
      await page.getByTestId('btn-revolution').click();
      const actual = await page.evaluate(() => {
        const g = (window as unknown as W).__epochGame;
        const civ = g.playerCiv;
        const start = g.turn;
        const counter = [civ.anarchyTurns];
        for (let i = 0; i < 8 && civ.anarchyTurns > 0; i++) {
          g.endTurn();
          counter.push(civ.anarchyTurns);
        }
        return { turns: g.turn - start, gov: civ.government, counter };
      });
      expect(actual.gov).toBe('monarchy');
      expect(actual.turns).toBe(promised);
      // The on-screen countdown ("N → Monarchy") counts down to 0 in step with the turns.
      expect(actual.counter).toEqual(Array.from({ length: promised + 1 }, (_, i) => promised - i));
    });
  }

  test('government footer is its own strip: never over the cards', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.playerCiv.government = 'autocracy';
      g.playerCiv.anarchyTurns = 0;
      for (const t of ['monarchy', 'the_republic', 'communism']) if (!g.playerCiv.techs.includes(t)) g.playerCiv.techs.push(t);
      w.__epochApp.showGov();
    });
    await page.getByTestId('gov-monarchy').click();
    await page.evaluate(() => {
      const b = document.querySelector('.gov-modal .modal-body') as HTMLElement;
      b.scrollTop = b.scrollHeight;
    });
    const m = await page.evaluate(() => {
      const f = document.querySelector('[data-testid="gov-confirm"]')!.getBoundingClientRect();
      const body = document.querySelector('.gov-modal .modal-body')!.getBoundingClientRect();
      const t = document.querySelector('.gov-confirm-text')!.getBoundingClientRect();
      const hit = document.elementFromPoint(t.left + 4, t.top + t.height / 2);
      return { fTop: f.top, bodyBottom: body.bottom, inFooter: !!hit?.closest('[data-testid="gov-confirm"]'), bg: getComputedStyle(document.querySelector('[data-testid="gov-confirm"]')!).backgroundColor };
    });
    expect(m.fTop).toBeGreaterThanOrEqual(m.bodyBottom - 1);
    expect(m.inFooter).toBe(true);
    expect(m.bg).not.toBe('rgba(0, 0, 0, 0)');
  });
});

for (const vp of [
  { name: 'desktop', width: 1280, height: 800, touch: false },
  { name: '390x844', width: 390, height: 844, touch: true },
]) {
  test.describe(`play83 stack + moments (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch });

    test('units-here sheet: the unit list is on top, not under the selection card', async ({ page }) => {
      await tiny(page);
      const d = await stackInCity(page);
      const pt = await tileClient(page, d.cx, d.cy);
      if (vp.touch) await page.touchscreen.tap(pt.x, pt.y + 6);
      else await page.mouse.click(pt.x, pt.y + 6);
      const sheet = page.getByTestId('units-here');
      await expect(sheet).toBeVisible();
      await expect(sheet.getByTestId('stack-pick-unit')).toHaveCount(3);
      const r = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('[data-testid="units-here"] [data-testid="stack-pick-unit"]')];
        const hits = rows.map((b) => {
          const rc = b.getBoundingClientRect();
          const el = document.elementFromPoint(rc.left + rc.width / 2, rc.top + rc.height / 2);
          return !!el?.closest('[data-testid="units-here"]');
        });
        const card = document.querySelector('[data-testid="hud-unit-card"]') as HTMLElement | null;
        const list = document.querySelector('[data-testid="units-here"] .uh-list')!.getBoundingClientRect();
        const cr = card?.getBoundingClientRect();
        const cardShown = !!card && getComputedStyle(card).visibility !== 'hidden' && getComputedStyle(card).display !== 'none' && cr!.width > 0;
        const overlap = cardShown && cr!.left < list.right && cr!.right > list.left && cr!.top < list.bottom && cr!.bottom > list.top;
        return { hits, overlap };
      });
      expect(r.hits).toEqual([true, true, true]);
      expect(r.overlap).toBe(false);
    });

    test('Move all: the banner counts the whole stack with the slowest ETA; also under More', async ({ page }) => {
      await tiny(page);
      const d = await stackInCity(page);
      test.skip(!d.target, 'no reachable tile near the city for this seed');
      // From the More sheet of a unit in the stack.
      await page.evaluate(() => (window as unknown as W).__epochApp.renderActionBar());
      const more = page.getByTestId('btn-sheet-more');
      if (vp.touch) await more.tap();
      else await more.click();
      const mv = page.locator('[data-testid="action-sheet-more"]:not([hidden]) [data-testid="btn-move-all"]');
      await expect(mv).toBeVisible();
      await expect(mv).toContainText('3 units');
      if (vp.touch) await mv.tap();
      else await mv.click();
      await expect(page.getByTestId('goto-hint')).toContainText(/Move all 3/);
      await page.evaluate(([x, y]) => {
        const w = window as unknown as W;
        w.__epochGame.cameraX = x;
        w.__epochGame.cameraY = y;
        w.__epochApp.renderer.render(w.__epochGame);
      }, [d.target.x, d.target.y]);
      const tp = await tileClient(page, d.target.x, d.target.y);
      // GOTO-ONE-CLICK: a mouse click in Goto mode sends at once, so desktop builds the preview.
      if (vp.touch) await page.touchscreen.tap(tp.x, tp.y);
      else await page.evaluate(([x, y]) => (window as unknown as W).__epochApp.previewGotoTo(x, y), [d.target.x, d.target.y]);
      await expect(page.getByTestId('btn-goto-confirm')).toBeVisible();
      const want = await page.evaluate(([x, y, ids]) => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        return Math.max(...(ids as number[]).map((id) => {
          const u = g.units.find((o: any) => o.id === id);
          return w.__epochApp.gotoEtaTurns(u, g.findUnitPath(u, x, y));
        }));
      }, [d.target.x, d.target.y, d.ids] as const);
      const text = await page.locator('[data-testid="goto-hint"] .goto-hint-text').innerText();
      expect(text).toContain('3 units');
      expect(text).toContain(want === 1 ? '1 turn' : `${want} turns`);
      expect(text).not.toMatch(/^Warrior/);
    });

    test('moment Skip / Skip all never sit on the top bar', async ({ page }) => {
      await tiny(page);
      await page.evaluate(() => {
        const m = (window as unknown as W).__epochApp.moments;
        const play = m.play;
        m.play = () => Promise.resolve();
        m.demo('tech');
        m.demo('palace');
        m.demo('historians');
        m.play = play;
        m.play();
      });
      await expect(page.getByTestId('moment-skip-all')).toBeVisible();
      const hits = await page.evaluate(() => {
        const c = document.querySelector('.mo-controls')!.getBoundingClientRect();
        const hud = document.querySelector('[data-testid="hud"]')!.getBoundingClientRect();
        const nav = [...document.querySelectorAll('[data-testid="hud"] button')].filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.bottom > 0 && r.left >= 0;
        });
        return {
          overHud: c.top < hud.bottom && c.bottom > hud.top && c.left < hud.right && c.right > hud.left,
          buttons: nav.filter((b) => {
            const r = b.getBoundingClientRect();
            return r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top;
          }).map((b) => (b as HTMLElement).dataset.testid),
        };
      });
      expect(hits.overHud).toBe(false);
      expect(hits.buttons).toEqual([]);
    });
  });
}

test.describe('play83 odds and ends (desktop)', () => {
  test('hotkeys do not fire while typing in the Pedia search box', async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const u = g.spawnUnit(p, 'warrior', city.x, city.y);
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      return u.id;
    });
    await page.getByTestId('btn-pedia').click();
    await expect(page.getByTestId('pedia-modal')).toBeVisible();
    await page.getByTestId('pedia-search').click();
    await page.keyboard.type('fsxwgb', { delay: 20 });
    await expect(page.getByTestId('pedia-search')).toHaveValue('fsxwgb');
    await expect(page.getByTestId('pedia-modal')).toBeVisible();
    const u = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const x = g.units.find((o: any) => o.id === id);
      return { fortified: x.fortified, orders: x.orders, sel: g.selectedUnitId };
    }, id);
    expect(u.fortified).toBeFalsy();
    expect(['sentry', 'explore', 'goto', 'fortify', 'sleep']).not.toContain(u.orders);
    expect(u.sel).toBe(id);
  });

  test('city catalogue and queue rows fit their column; the wheel scrolls sideways strips', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.queue = ['warrior', 'granary', 'temple'];
      w.__epochApp.openCityById(c.id);
    });
    await page.getByTestId('btn-city-change').click();
    await page.locator('[data-prod-tab="wonders"]').click();
    const m = await page.evaluate(() => {
      const list = document.querySelector('[data-testid="prod-list"]') as HTMLElement;
      const q = document.querySelector('.city-q-list') as HTMLElement | null;
      const row = list.querySelector('.prod-row') as HTMLElement | null;
      return { lw: list.scrollWidth - list.clientWidth, qw: q ? q.scrollWidth - q.clientWidth : 0, title: row?.getAttribute('title') ?? '' };
    });
    expect(m.lw).toBeLessThanOrEqual(1);
    expect(m.qw).toBeLessThanOrEqual(1);
    expect(m.title.length).toBeGreaterThan(3);
    const town = page.locator('.town-row');
    const wide = await town.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    test.skip(!wide, 'town row fits at this size');
    const box = (await town.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 200);
    await expect.poll(() => town.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  });

  test('city name plates paint after the unit sprites', async ({ page }) => {
    await tiny(page);
    const order = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const r = w.__epochApp.renderer;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const rival = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      g.spawnUnit(rival.id, 'warrior', city.x, city.y + 1).fortified = false;
      const t = g.map.tiles[city.y + 1][city.x];
      t.visible[p] = true;
      t.explored[p] = true;
      g.cameraX = city.x;
      g.cameraY = city.y;
      const seq: string[] = [];
      const plate = r.drawCityPlate;
      const overlay = r.drawUnitOverlay;
      r.drawCityPlate = function (this: any, ...a: any[]) {
        if (!a[8]) seq.push('plate');
        return plate.apply(this, a);
      };
      r.drawUnitOverlay = function (this: any, ...a: any[]) {
        seq.push('unit');
        return overlay.apply(this, a);
      };
      r.render(g);
      r.drawCityPlate = plate;
      r.drawUnitOverlay = overlay;
      return { lastUnit: seq.lastIndexOf('unit'), firstPlate: seq.indexOf('plate'), n: seq.length };
    });
    expect(order.firstPlate).toBeGreaterThanOrEqual(0);
    expect(order.lastUnit).toBeGreaterThanOrEqual(0);
    expect(order.firstPlate).toBeGreaterThan(order.lastUnit);
  });
});
