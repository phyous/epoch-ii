import { test, expect, type Page } from '@playwright/test';

/**
 * QA on 4ac4aa6 (Egypt, El-Amarna, save fgb164-end; 390x844 DPR2 touch and 1365 desktop):
 *  1 PICKER-PLUS-SCROLL-RESET   a + in the production picker jumped the city screen (and, on
 *                               desktop, the picker list) back to the top; at 390 the rest of
 *                               the tap could open 'Ocean · WORKED · Stop working…' on the map
 *  2 QUEUE-TOAST-OVERLAP-390    'Queued Alpine Troops.' sat on the View / Auto-assign tools and
 *                               'Queued Engineers.' on the city tab bar (placed for the old layout)
 *  3 Lows: (a) the 3 unfolded notice slots went to the newest item first (a climate note folded
 *          'X is starving… shrink next turn'); (b) the unit-upkeep notice used the info icon
 *          after End Turn, war / shield after a load; (c) the first-run strip covered the
 *          unfolded notice after a load; (d) 'Grows next turn (rapture): 1 turn'.
 */
type W = Window & { __epochGame: any; __epochApp: any };
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1365, height: 768 };

async function boot(page: Page, o: { coach?: boolean } = {}): Promise<void> {
  await page.addInitScript((coach) => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    if (!coach) localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  }, !!o.coach);
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const rect = (page: Page, sel: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el || !el.getClientRects().length) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  }, sel);

/** QA's El-Amarna: a coastal city working ocean tiles, a long unit list (Alpine Troops, Engineers…). */
const elAmarna = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const civ = g.playerCiv;
    for (const t of ['bronze_working', 'iron_working', 'horseback_riding', 'the_wheel', 'feudalism', 'gunpowder', 'conscription', 'tactics', 'explosives', 'map_making', 'masonry', 'ceremonial_burial', 'chivalry', 'leadership', 'mathematics'])
      if (!civ.techs.includes(t)) civ.techs.push(t);
    const c = g.cities.find((x: any) => x.civId === civ.id);
    for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1]]) {
      const t = g.map.tiles[c.y + dy]?.[c.x + dx];
      if (t) Object.assign(t, { terrain: 'ocean', special: null, improvement: null, road: false, rail: false, river: false, pollution: false });
    }
    c.size = 3;
    c.worked = [{ dx: 1, dy: 0 }, { dx: 1, dy: 1 }, { dx: 0, dy: 1 }];
    c.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    c.buildings = ['palace'];
    c.production = 'warrior';
    c.shields = 0;
    c.queue = [];
    return { id: c.id, name: c.name };
  });

const cityState = (page: Page, id: number) =>
  page.evaluate((id) => {
    const g = (window as unknown as W).__epochGame;
    const c = g.cities.find((x: any) => x.id === id);
    return { worked: JSON.stringify(c.worked), ents: c.specialists.entertainer, queue: [...c.queue] as string[] };
  }, id);

async function openUnits(page: Page, id: number, touch: boolean): Promise<void> {
  await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
  await expect(page.getByTestId('city-modal')).toBeVisible();
  if (!(await page.getByTestId('city-catalog').isVisible())) {
    const add = page.getByTestId('btn-city-queue-add');
    if (touch) await add.tap();
    else await add.click();
  }
  await expect(page.getByTestId('city-catalog')).toBeVisible();
  const tab = page.getByTestId('prod-tabs').getByRole('button', { name: 'Units' });
  if (touch) await tab.tap();
  else await tab.click();
}

/** The tile card shows the default hint (no tile picked, no 'Stop working' on offer). */
const tileDetail = (page: Page) => page.evaluate(() => (document.querySelector('[data-testid="city-tile-detail"]')?.textContent ?? '').trim());

test.describe('PICKER-PLUS-SCROLL-RESET (390 touch)', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('a + keeps the city screen where it was, the tapped row under the finger, and never reaches the work grid', async ({ page }) => {
    await boot(page);
    const c = await elAmarna(page);
    await openUnits(page, c.id, true);
    const before = await cityState(page, c.id);
    const idle = await tileDetail(page);
    expect(idle).toMatch(/^Tap a tile/);
    const last = await page.getByTestId('city-catalog').locator('[data-testid^="enqueue-"]:not(.is-blocked)').last().getAttribute('data-enqueue');
    for (const unit of ['alpine', 'engineers', last!]) {
      await page.evaluate((id) => {
        const w = window as unknown as W;
        w.__epochGame.cities.find((x: any) => x.id === id).queue = [];
        w.__epochApp.showCity();
      }, c.id);
      const plus = page.getByTestId(`enqueue-${unit}`);
      // QA: scroll down the list so the row sits where the map is when the screen is at the top.
      const y0 = await plus.evaluate((el) => {
        const body = document.querySelector('[data-testid="city-modal"] .city-body') as HTMLElement;
        body.scrollTop += el.getBoundingClientRect().top - 220;
        return el.getBoundingClientRect().top;
      });
      const top0 = await page.evaluate(() => (document.querySelector('[data-testid="city-modal"] .city-body') as HTMLElement).scrollTop);
      expect(top0).toBeGreaterThan(300);
      const b = (await plus.boundingBox())!;
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      await page.touchscreen.tap(x, y);
      await expect(page.getByTestId('ui-toast')).toHaveText(/^Queued /);
      const after = await page.getByTestId(`enqueue-${unit}`).evaluate((el) => ({
        y: el.getBoundingClientRect().top,
        top: (document.querySelector('[data-testid="city-modal"] .city-body') as HTMLElement).scrollTop,
      }));
      // Not back at the top; the tapped + did not move.
      expect(after.top).toBeGreaterThan(300);
      expect(Math.abs(after.y - y0)).toBeLessThanOrEqual(2);
      // A second touch right behind it (a quick double tap / ghost click) lands on the same +,
      // not on a map tile that slid under the finger.
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(150);
      expect(await tileDetail(page)).toBe(idle);
      await expect(page.locator('[data-testid="city-modal"] .mini-cell.is-focus')).toHaveCount(0);
      const now = await cityState(page, c.id);
      expect(now.worked).toBe(before.worked);
      expect(now.ents).toBe(before.ents);
      expect(now.queue).toEqual([unit, unit]);
    }
  });

  test('a stray click on the work grid in the same moment as a queue tap is ignored (no worked tile changes)', async ({ page }) => {
    await boot(page);
    const c = await elAmarna(page);
    await openUnits(page, c.id, true);
    const before = await cityState(page, c.id);
    await page.getByTestId('enqueue-engineers').tap();
    // The rest of that tap reaching a worked ocean tile (it was 'Stop working: becomes Entertainer').
    await page.evaluate(() => (document.querySelector('[data-testid="city-modal"] .mini-cell.clickable[data-dx="1"][data-dy="0"]') as HTMLElement).click());
    const now = await cityState(page, c.id);
    expect(now.worked).toBe(before.worked);
    expect(now.ents).toBe(before.ents);
    expect(now.queue).toEqual(['engineers']);
    // A deliberate tap a moment later still works the grid as before.
    await page.waitForTimeout(600);
    await page.evaluate(() => (document.querySelector('[data-testid="city-modal"] .mini-cell.clickable[data-dx="1"][data-dy="0"]') as HTMLElement).click());
    expect((await cityState(page, c.id)).ents).toBe(before.ents + 1);
  });
});

test.describe('PICKER-PLUS-SCROLL-RESET (desktop 1365)', () => {
  test.use({ viewport: DESK });

  test('a + click keeps the picker list (and its column) scrolled where it was', async ({ page }) => {
    await boot(page);
    const c = await elAmarna(page);
    await openUnits(page, c.id, false);
    // Scroll the picker list to its end and the column so the list is in view, like a player
    // reading down the list.
    const scrolled = await page.evaluate(() => {
      const list = document.querySelector('[data-testid="city-catalog"] .prod-list') as HTMLElement;
      list.scrollTop = list.scrollHeight;
      list.scrollIntoView({ block: 'end' });
      const out: { cls: string; top: number }[] = [];
      for (let el: HTMLElement | null = list; el && !el.matches('[data-testid="overlay"]'); el = el.parentElement)
        if (el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) out.push({ cls: el.className, top: el.scrollTop });
      return out;
    });
    expect(scrolled.length).toBeGreaterThan(0);
    expect(scrolled[0]!.cls).toContain('prod-list');
    for (const s of scrolled) expect(s.top, s.cls).toBeGreaterThan(20);
    const plus = page.getByTestId('city-catalog').locator('[data-testid^="enqueue-"]:not(.is-blocked)').last();
    const id = (await plus.getAttribute('data-enqueue'))!;
    const b = (await plus.boundingBox())!;
    expect(b.y).toBeGreaterThan(0);
    expect(b.y + b.height).toBeLessThan(DESK.height);
    const y0 = b.y;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page.getByTestId('ui-toast')).toHaveText(/^Queued /);
    const after = await page.evaluate((cls) => cls.map((c) => ([...document.querySelectorAll('[data-testid="city-modal"] *')].find((e) => e.className === c) as HTMLElement | undefined)?.scrollTop ?? -1), scrolled.map((s) => s.cls));
    for (const [i, t] of after.entries()) expect(Math.abs(t - scrolled[i]!.top), scrolled[i]!.cls).toBeLessThanOrEqual(80);
    expect(after[0]).toBeGreaterThan(50);
    const y1 = (await page.getByTestId(`enqueue-${id}`).boundingBox())!.y;
    expect(Math.abs(y1 - y0)).toBeLessThanOrEqual(2);
  });
});

test.describe('QUEUE-TOAST-OVERLAP-390', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const controls = ['.city-tabs', '.city-head', '.city-land-tools', '[data-testid="prod-tabs"]', '[data-testid="city-actions"]'];

  test('after a + from a scrolled picker the toast clears the title, tab, map-tool and action bars', async ({ page }) => {
    await boot(page);
    const c = await elAmarna(page);
    await openUnits(page, c.id, true);
    const ids = await page.getByTestId('city-catalog').locator('[data-testid^="enqueue-"]:not(.is-blocked)').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.enqueue!));
    expect(ids.length).toBeGreaterThan(5);
    for (const [i, unit] of [...ids.slice(-4), 'alpine', 'engineers'].entries()) {
      await page.evaluate((id) => {
        const w = window as unknown as W;
        w.__epochGame.cities.find((x: any) => x.id === id).queue = [];
        w.__epochApp.showCity();
      }, c.id);
      // Scroll the list well down (the tab bar pins under the title), as QA did.
      await page.evaluate((i) => {
        const b = document.querySelector('[data-testid="city-modal"] .city-body') as HTMLElement;
        b.scrollTop = b.scrollHeight - b.clientHeight - i * 40;
      }, i);
      const plus = page.getByTestId(`enqueue-${unit}`);
      await plus.scrollIntoViewIfNeeded();
      await plus.tap();
      await expect(page.getByTestId('ui-toast')).toHaveText(/^Queued /);
      await page.waitForTimeout(300);
      const t = (await rect(page, '[data-testid="ui-toast"]'))!;
      expect(t.top).toBeGreaterThanOrEqual(0);
      expect(t.bottom).toBeLessThanOrEqual(PHONE.height);
      const covered: string[] = [];
      for (const sel of controls) {
        const r = await rect(page, `[data-testid="city-modal"] ${sel}`);
        if (r && r.width > 0 && r.bottom > 0 && r.top < PHONE.height && overlaps(t, r)) covered.push(`${sel} ${JSON.stringify(r)} toast ${JSON.stringify(t)}`);
      }
      expect(covered, `controls under '${await page.getByTestId('ui-toast').textContent()}'`).toEqual([]);
      await page.evaluate(() => (window as unknown as W).__epochApp.hideToast());
    }
  });
});

const upkeepNote = (name: string) => `${name} cannot pay unit upkeep (-1 shields): Pikeman, its only defender, will be disbanded next turn, leaving ${name} undefended. Work a tile with more shields (city screen) or rehome a unit to another city.`;

test.describe('NOTICE-SLOT-PRIORITY (390)', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test('unit / city losses unfold first, then starvation, then news (a climate note no longer folds starvation)', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      const n = w.__epochApp.notifs;
      n.clear();
      // Pushed in End Turn's order: the report's top line is pushed last (newest).
      const lines = [
        'Thebes grew to size 7.',
        'Pi-Ramesses is starving (-2 food/turn): it will shrink next turn.',
        'Memphis cannot pay unit upkeep (-1 shields): Pikeman, its only defender, will be disbanded next turn, leaving Memphis undefended. Work a tile with more shields (city screen) or rehome a unit to another city.',
        'Giza cannot support Musketeers — unit disbanded.',
        'Global warming! 3 fertile tiles turned to desert or swamp.',
      ];
      lines.forEach((text, i) => n.push({ id: `p${i}`, kind: 'info', text }));
      const items = [...document.querySelectorAll('[data-testid="notif-stack"] .notif-item')] as HTMLElement[];
      return items.map((li) => ({ text: li.querySelector('.notif')!.getAttribute('aria-label')!, unfold: li.classList.contains('unfold') }));
    });
    const unfolded = r.filter((x) => x.unfold).map((x) => x.text.slice(0, 12));
    expect(unfolded).toHaveLength(3);
    expect(unfolded).toEqual(['Giza cannot ', 'Memphis cann', 'Pi-Ramesses ']);
    // The order on screen follows the same priority; news after.
    expect(r.map((x) => x.text.slice(0, 6))).toEqual(['Giza c', 'Memphi', 'Pi-Ram', 'Global', 'Thebes']);
    await expect(page.locator('[data-testid="notif"].unfold', { hasText: 'Pi-Ramesses' }).locator('.notif-text')).toBeVisible();
  });

  test('without urgent notices the newest item still unfolds first', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      const n = w.__epochApp.notifs;
      n.clear();
      ['Thebes grew to size 7.', 'New advance: Bronze Working', 'Memphis built Barracks.'].forEach((text, i) => n.push({ id: `q${i}`, kind: 'info', text }));
      return [...document.querySelectorAll('[data-testid="notif-stack"] .notif-item')].map((li) => [li.querySelector('.notif')!.getAttribute('aria-label'), li.classList.contains('unfold')]);
    });
    expect(r).toEqual([
      ['Memphis built Barracks.', true],
      ['New advance: Bronze Working', false],
      ['Thebes grew to size 7.', false],
    ]);
  });
});

/** QA's Pi-Ramesses: one Pikeman (its only defender) the city cannot pay for. */
const shortCity = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const civ = g.civs[pid];
    civ.government = 'senate';
    civ.anarchyTurns = 0;
    civ.gold = 0;
    if (!civ.techs.includes('feudalism')) civ.techs.push('feudalism');
    const city = g.cities.find((c: any) => c.civId === pid)!;
    for (const c of g.cities) if (c !== city && c.civId === pid) c.civId = -1;
    g.cities = g.cities.filter((c: any) => c.civId !== -1);
    g.units = g.units.filter((u: any) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y) && Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 3);
    Object.assign(g.map.tiles[city.y][city.x], { terrain: 'jungle', pollution: true, special: null, river: false, road: false, rail: false, improvement: null });
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (t && (dx || dy)) Object.assign(t, { terrain: 'ocean', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
      }
    city.size = 1;
    city.food = 0;
    city.worked = [{ dx: -1, dy: 1 }];
    city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    city.buildings = ['palace'];
    city.production = 'coinage';
    city.shields = 0;
    city.celebrating = false;
    city.disorderTurns = 0;
    const pike = g.spawnUnit(pid, 'pikeman', city.x, city.y);
    pike.homeCityId = city.id;
    pike.fortified = true;
    return { name: city.name, id: city.id, unit: g.getUnitType(pike.typeId).name as string };
  });

const iconOf = (page: Page, re: RegExp) =>
  page.evaluate((src) => {
    const li = [...document.querySelectorAll('[data-testid="notif-stack"] .notif-item')].find((x) => new RegExp(src).test(x.querySelector('.notif')!.getAttribute('aria-label') ?? '')) as HTMLElement | undefined;
    return li ? { cls: [...li.classList].find((c) => c.startsWith('notif--')), sword: !!li.querySelector('.notif-ico svg, .notif-ico .glyph'), text: li.querySelector('.notif')!.getAttribute('aria-label') } : null;
  }, re.source);

test.describe('NOTICE-ICON-MISMATCH', () => {
  test('the unit-upkeep notice has the war icon on load and after End Turn alike', async ({ page }) => {
    await boot(page);
    const f = await shortCity(page);
    await page.evaluate(() => (window as unknown as W).__epochGame.saveToSlot('pst-upkeep'));
    await page.evaluate(() => (window as unknown as W).__epochApp.loadFromSlot('pst-upkeep'));
    await expect(page.locator('[data-testid="notif"]', { hasText: 'will be disbanded' }).first()).toBeAttached();
    const onLoad = await iconOf(page, /cannot pay unit upkeep/);
    expect(onLoad?.cls).toBe('notif--war');
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.hideOverlay();
      a.doEndTurn();
    });
    await expect(page.getByTestId('turn-report')).toBeVisible();
    const afterEnd = await iconOf(page, new RegExp(`${f.name} cannot (pay unit upkeep|support)`));
    expect(afterEnd, 'the upkeep notice is on the stack after End Turn').not.toBeNull();
    expect(afterEnd!.cls).toBe(onLoad!.cls);
    expect(afterEnd!.sword).toBe(onLoad!.sword);
  });
});

test.describe('COACH-COVERS-NOTICE-390', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test('fresh profile: the first-run strip never covers the unfolded upkeep notice after a load; it returns when the notice folds', async ({ page }) => {
    await boot(page, { coach: true });
    await expect(page.getByTestId('coach-strip')).toBeVisible();
    await shortCity(page);
    await page.evaluate(() => (window as unknown as W).__epochGame.saveToSlot('pst-coach'));
    await page.evaluate(() => (window as unknown as W).__epochApp.loadFromSlot('pst-coach'));
    const notice = page.locator('[data-testid="notif"].unfold', { hasText: 'will be disbanded' }).first();
    await expect(notice.locator('.notif-text')).toBeVisible();
    await page.waitForTimeout(300);
    const coach = page.getByTestId('coach-strip');
    const n = (await notice.locator('.notif').boundingBox())!;
    const shown = await coach.isVisible();
    if (shown) {
      const cb = (await coach.boundingBox())!;
      const box = (b: { x: number; y: number; width: number; height: number }) => ({ left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height, width: b.width, height: b.height });
      expect(overlaps(box(cb), box(n)), 'coach strip over the notice').toBe(false);
    }
    // Once the notices fold, the strip is back.
    await page.evaluate(() => document.querySelector('[data-testid="notif-stack"]')!.classList.remove('is-fresh', 'has-important'));
    await expect(coach).toBeVisible();
  });
});

test.describe('FOOD-RAPTURE-WORDING', () => {
  test("the food line reads 'Grows next turn (rapture)' without a repeated '1 turn'", async ({ page }) => {
    await boot(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      g.playerCiv.government = 'senate';
      g.playerCiv.anarchyTurns = 0;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
      for (const u of [...g.units]) if (u.homeCityId === city.id && g.getUnitType(u.typeId).settler) g.removeUnit(u, 'disband');
      const offs: { dx: number; dy: number }[] = [];
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (!t) continue;
          Object.assign(t, { terrain: dx === 0 && dy === 0 ? 'plains' : 'grassland', river: false, riverMask: 0, special: null, improvement: null, pollution: false });
          if (dx || dy) offs.push({ dx, dy });
        }
      city.size = 6;
      city.food = 0;
      city.worked = offs.slice(0, 6);
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      g.refreshCityMood = (c: any) => {
        c.happy = c.size;
        c.content = 0;
        c.unhappy = 0;
        c.angry = 0;
        c.celebrating = true;
      };
      g.refreshCityMood(city);
      return city.id;
    });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
    const eta = page.getByTestId('food-eta');
    await expect(eta).toHaveText('Grows next turn (rapture)');
  });
});
