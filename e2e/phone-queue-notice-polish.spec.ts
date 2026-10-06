import { test, expect, type Page } from '@playwright/test';

/**
 * QA on 0520d7b.
 * Phone (390x844):
 *  1 LOCKED-ITEM-PLUS-MISLEADING   locked rows (Needs Bank / Factory / coast …) kept an active +
 *                                  and a tap answered "That cannot be built here."
 *  2 UPKEEP-NOTICE-TRUNCATED-390   "Byblos cannot pay unit upkeep …" clipped to one line under
 *                                  the HUD, folded after 3.2 s, and 'Game loaded' sat on it
 *  3 COINAGE-WAITS-TRUNCATED-390   "Waits — Coinage never finishes; change the build …" clipped,
 *                                  full text only in a title (no way to read it on touch)
 *  4 QUEUE-TOAST-COVERS-TABS-390   the city screen's toast sat on its tab bar
 * Desktop (1365x768):
 *  5 ADVISOR-SHOWME-DOESNT-OPEN-CITY  'Show me' on a city line only panned the map
 *  6 GRANARY-NOTE-WHILE-STARVING      "Starves in 1 turn · Granary keeps 24"
 *  7 HUD-TECH-PILL-TRUNCATED          the research pill read 'Nuclear Fiss…'
 */
type W = Window & { __epochGame: any; __epochApp: any };
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1365, height: 768 };

async function boot(page: Page, vp: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(vp);
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const rect = (page: Page, sel: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  }, sel);

/** The player's first city: only a Palace (+ `buildings`), building `production`. */
const city = (page: Page, o: { production?: string; queue?: string[]; buildings?: string[]; techs?: string[] } = {}) =>
  page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const civ = g.playerCiv;
    for (const t of o.techs ?? []) if (!civ.techs.includes(t)) civ.techs.push(t);
    const c = g.cities.find((x: any) => x.civId === civ.id);
    c.buildings = ['palace', ...(o.buildings ?? [])];
    c.production = o.production ?? 'warrior';
    c.shields = 0;
    c.queue = [...(o.queue ?? [])];
    return { id: c.id, name: c.name, x: c.x, y: c.y };
  }, o);

/** Open the city and its catalogue the way a player does (phone: "Add to queue"), on `tab`. */
async function openCatalog(page: Page, id: number, tab: 'Buildings' | 'Units' = 'Buildings'): Promise<void> {
  await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
  await expect(page.getByTestId('city-modal')).toBeVisible();
  const add = page.getByTestId('btn-city-queue-add');
  if (!(await page.getByTestId('city-catalog').isVisible())) await add.click();
  await expect(page.getByTestId('city-catalog')).toBeVisible();
  await page.getByTestId('prod-tabs').getByRole('button', { name: tab }).click();
}

for (const [label, vp] of [['phone', PHONE], ['desktop', DESK]] as const) {
  test.describe(`LOCKED-ITEM-PLUS-MISLEADING (${label})`, () => {
    test('a locked row greys its + with the specific reason (tooltip and tap toast); open rows stay live', async ({ page }) => {
      await boot(page, vp);
      const c = await city(page, { buildings: ['marketplace'], techs: ['banking', 'economics', 'electronics'] });
      await openCatalog(page, c.id);
      await expect(page.getByTestId('city-modal')).toBeVisible();
      const se = page.getByTestId('enqueue-stock_exchange');
      const hydro = page.getByTestId('enqueue-hydro_plant');
      await expect(se).toHaveClass(/is-blocked/);
      await expect(se).toHaveAttribute('aria-disabled', 'true');
      await expect(se).toHaveAttribute('title', 'Needs Bank.');
      await expect(hydro).toHaveClass(/is-blocked/);
      await expect(hydro).toHaveAttribute('title', 'Needs Factory.');
      expect(Number(await se.evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(0.6);
      // The open Bank keeps a live +.
      await expect(page.getByTestId('enqueue-bank')).not.toHaveClass(/is-blocked/);
      await se.scrollIntoViewIfNeeded();
      await se.click({ force: true });
      await expect(page.getByTestId('ui-toast')).toHaveText('Needs Bank.');
      expect(await page.evaluate((id) => (window as unknown as W).__epochGame.cities.find((x: any) => x.id === id).queue, c.id)).toEqual([]);
    });
  });
}

test.describe('LOCKED-ITEM-PLUS-MISLEADING (units, wonders)', () => {
  test('enqueue names the missing advance, coast or the wonder holder instead of "cannot be built here"', async ({ page }) => {
    await boot(page, DESK);
    const c = await city(page, { techs: ['map_making', 'masonry'] });
    const r = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const me = g.cities.find((x: any) => x.id === id);
      g.playerCiv.techs = g.playerCiv.techs.filter((t: string) => t !== 'gunpowder');
      const musket = g.enqueueProduction(id, 'musketman');
      // Inland: no ocean next to the city.
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const t = g.map.tiles[me.y + dy]?.[me.x + dx];
          if (t && t.terrain === 'ocean') t.terrain = 'grassland';
        }
      const trireme = g.enqueueProduction(id, 'trireme');
      const other = g.cities.find((x: any) => x.id !== id);
      other.buildings.push('pyramids');
      const wonder = g.enqueueProduction(id, 'pyramids');
      return { musket, trireme, wonder, other: other.name, queue: [...me.queue] };
    }, c.id);
    expect(r.musket).toBe('Needs Gunpowder.');
    expect(r.trireme).toBe('Needs coast.');
    expect(r.wonder).toBe(`Terraces of Toil already stands in ${r.other}.`);
    expect(r.queue).toEqual([]);
  });
});

test.describe('UPKEEP-NOTICE-TRUNCATED-390', () => {
  test('after a load the upkeep notice is readable on a phone: wrapped, key fact first, not under the toast, still up after 4 s', async ({ page }) => {
    await boot(page, PHONE);
    const f = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const pid = g.config.playerCivId;
      const civ = g.civs[pid];
      civ.government = 'senate';
      civ.anarchyTurns = 0;
      civ.gold = 0;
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
      const warrior = g.spawnUnit(pid, 'warrior', city.x, city.y);
      warrior.homeCityId = city.id;
      warrior.fortified = true;
      g.saveToSlot('pqn-upkeep');
      return { name: city.name };
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.loadFromSlot('pqn-upkeep'));
    const notice = page.locator('[data-testid="notif"] .notif-text', { hasText: 'will be disbanded' }).first();
    await expect(notice).toBeVisible();
    const read = () =>
      notice.evaluate((el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        const t = document.querySelector('[data-testid="ui-toast"]') as HTMLElement | null;
        const tr = t && !t.classList.contains('hidden') && t.getClientRects().length ? t.getBoundingClientRect() : null;
        return {
          text: el.textContent ?? '',
          sw: el.scrollWidth,
          cw: el.clientWidth,
          sh: el.scrollHeight,
          ch: el.clientHeight,
          box: { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height },
          toast: tr ? { left: tr.left, right: tr.right, top: tr.top, bottom: tr.bottom, width: tr.width, height: tr.height, text: t!.textContent } : null,
        };
      });
    const now = await read();
    // Leads with the key fact, all of it visible.
    expect(now.text).toContain(`${f.name}: Warrior (only defender) will be disbanded next turn`);
    expect(now.sw).toBeLessThanOrEqual(now.cw + 1);
    expect(now.sh).toBeLessThanOrEqual(now.ch + 1);
    expect(now.box.width).toBeGreaterThan(200);
    expect(now.box.left).toBeGreaterThanOrEqual(0);
    expect(now.box.right).toBeLessThanOrEqual(PHONE.width);
    // 'Game loaded' is up, and not on the notice.
    expect(now.toast?.text).toBe('Game loaded');
    expect(overlaps(now.toast!, now.box)).toBe(false);
    // Still unfolded and readable well past the old 3.2 s fold.
    await page.waitForTimeout(4500);
    const later = await read();
    expect(later.box.width).toBeGreaterThan(200);
    expect(later.sw).toBeLessThanOrEqual(later.cw + 1);
    expect(later.text).toContain('will be disbanded next turn');
    // The full sentence stays in the accessible name.
    await expect(page.locator('[data-testid="notif"] .notif', { hasText: 'will be disbanded' }).first()).toHaveAttribute('aria-label', /cannot pay unit upkeep .* leaving .* undefended/);
  });
});

test.describe('COINAGE-WAITS-TRUNCATED-390', () => {
  test('the waits subline fits at 390 px and a tap shows the full explanation', async ({ page }) => {
    await boot(page, PHONE);
    const c = await city(page, { production: 'coinage', queue: ['warrior', 'barracks'], techs: ['the_corporation'] });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), c.id);
    await expect(page.getByTestId('city-modal')).toBeVisible();
    const subs = page.getByTestId('city-queue').locator('.city-q-sub', { hasText: /Waits/ });
    await expect(subs).toHaveCount(2);
    for (const s of await subs.all()) {
      await s.scrollIntoViewIfNeeded();
      const m = await s.evaluate((el: HTMLElement) => ({ sw: el.scrollWidth, cw: el.clientWidth, text: el.textContent ?? '' }));
      expect(m.sw).toBeLessThanOrEqual(m.cw + 1);
      expect(m.text).toMatch(/change Coinage to start/);
    }
    await subs.first().click();
    await expect(page.getByTestId('ui-toast')).toBeVisible();
    await expect(page.getByTestId('ui-toast')).toContainText('Coinage never finishes');
  });
});

test.describe('QUEUE-TOAST-COVERS-TABS-390', () => {
  const controls = ['.city-tabs', '.city-head', '.city-land-tools', '[data-testid="prod-tabs"]', '[data-testid="city-actions"]'];
  for (const view of ['catalogue', 'scrolled', 'city'] as const) {
    test(`a toast on the city screen (${view}) never overlaps the title, tab or action bars`, async ({ page }) => {
      await boot(page, PHONE);
      const c = await city(page, { production: 'warrior' });
      if (view === 'catalogue') {
        await openCatalog(page, c.id, 'Units');
        const plus = page.getByTestId('city-catalog').locator('[data-testid^="enqueue-"]:not(.is-blocked)').last();
        await plus.scrollIntoViewIfNeeded();
        await plus.click();
        await expect(page.getByTestId('ui-toast')).toHaveText(/^Queued /);
      } else if (view === 'scrolled') {
        // The QA case: scrolled down the list, so the tab bar is pinned under the title.
        await openCatalog(page, c.id, 'Units');
        const scrolled = await page.evaluate(() => {
          const b = document.querySelector('[data-testid="city-modal"] .city-body') as HTMLElement;
          b.scrollTop = b.scrollHeight;
          return b.scrollTop;
        });
        expect(scrolled).toBeGreaterThan(100);
        await expect(page.locator('[data-testid="city-modal"] .city-tabs')).toBeInViewport();
        await page.evaluate(() => (window as unknown as W).__epochApp.showToast('Queued Rifleman.'));
      } else {
        await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), c.id);
        await expect(page.getByTestId('city-modal')).toBeVisible();
        await page.evaluate(() => (window as unknown as W).__epochApp.showToast('Queued Warrior.'));
      }
      await expect(page.getByTestId('ui-toast')).toBeVisible();
      await page.waitForTimeout(250);
      const t = (await rect(page, '[data-testid="ui-toast"]'))!;
      expect(t.top).toBeGreaterThanOrEqual(0);
      expect(t.bottom).toBeLessThanOrEqual(PHONE.height);
      let seen = 0;
      const covered: string[] = [];
      for (const sel of controls) {
        const r = await rect(page, `[data-testid="city-modal"] ${sel}`);
        if (!r || r.width === 0) continue;
        seen++;
        if (overlaps(t, r)) covered.push(sel);
      }
      expect(covered, 'controls under the toast').toEqual([]);
      expect(seen).toBeGreaterThanOrEqual(2);
    });
  }
});

/** A starving city (size 5, empty box, every citizen an entertainer) with a Granary. */
const starving = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid);
    g.cities = [c, ...g.cities.filter((x: any) => x !== c)];
    c.size = 5;
    c.food = 0;
    c.worked = [];
    c.specialists = { entertainer: 5, taxman: 0, scientist: 0 };
    c.buildings = ['palace', 'granary', 'temple'];
    c.celebrating = false;
    c.disorderTurns = 0;
    return { id: c.id, name: c.name, x: c.x, y: c.y };
  });

test.describe('ADVISOR-SHOWME-DOESNT-OPEN-CITY', () => {
  test("the Steward's 'Show me' on a starving city pans there and opens its city screen", async ({ page }) => {
    await boot(page, DESK);
    const c = await starving(page);
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('menu-council').click();
    const card = page.getByTestId('council-domestic');
    await expect(card).toContainText(`the granaries of ${c.name} are empty`);
    await card.getByRole('button', { name: 'Show me' }).click();
    await expect(page.getByTestId('high-council')).toHaveCount(0);
    await expect(page.getByTestId('city-modal')).toBeVisible();
    await expect(page.getByTestId('city-modal')).toContainText(c.name);
    const s = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return { sel: g.selectedCityId, x: g.cameraX, y: g.cameraY };
    });
    expect(s).toEqual({ sel: c.id, x: c.x, y: c.y });
  });
});

test.describe('GRANARY-NOTE-WHILE-STARVING', () => {
  test('no granary note while starving; "when it grows" while growing', async ({ page }) => {
    await boot(page, DESK);
    const c = await starving(page);
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), c.id);
    const eta = page.getByTestId('food-eta');
    await expect(eta).toContainText(/Starves in/);
    await expect(eta).not.toContainText('Granary');
    // The marker on the box states the real rule.
    await expect(page.getByTestId('granary-line')).toHaveAttribute('title', /keeps \d+ food when the city grows/);
    // Growing: the note says when it applies.
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((x: any) => x.id === id);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t) Object.assign(t, { terrain: 'grassland', improvement: 'irrigation', pollution: false });
        }
      city.size = 2;
      city.worked = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }];
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      w.__epochApp.showCity();
    }, c.id);
    await expect(eta).toContainText(/Grows in/);
    await expect(eta).toContainText(/Granary keeps \d+ when it grows/);
  });
});

test.describe('HUD-TECH-PILL-TRUNCATED', () => {
  for (const vp of [DESK, { width: 1280, height: 800 }, { width: 1440, height: 900 }]) {
    test(`the research pill shows the full tech name at ${vp.width}px, with name and turns in its accessible name`, async ({ page }) => {
      await boot(page, vp);
      for (const tech of ['nuclear_fission', 'genetic_engineering']) {
        const m = await page.evaluate((tech) => {
          const w = window as unknown as W;
          const g = w.__epochGame;
          const civ = g.playerCiv;
          civ.techs = civ.techs.filter((t: string) => t !== tech);
          civ.researching = tech;
          civ.researchProgress = 0;
          civ.gold = 6442;
          g.turn = 1169;
          w.__epochApp.updateHUD();
          return true;
        }, tech);
        expect(m).toBe(true);
        await page.waitForTimeout(150);
        const r = await page.evaluate(() => {
          const sci = document.querySelector('[data-testid="hud-science"]') as HTMLElement;
          const label = sci.querySelector('.hud-science-label') as HTMLElement;
          return { text: (label.textContent ?? '').trim(), sw: label.scrollWidth, cw: label.clientWidth, aria: sci.getAttribute('aria-label') ?? '', title: sci.getAttribute('title') ?? '' };
        });
        const name = tech === 'nuclear_fission' ? 'Nuclear Fission' : 'Genetic Engineering';
        expect(r.text).toBe(name);
        expect(r.sw).toBeLessThanOrEqual(r.cw + 1);
        expect(r.aria).toMatch(new RegExp(`${name}.*(turn|∞)`));
        expect(r.title).toContain(name);
      }
      // Nothing in the bar overlaps the nav (the fit levels compacted something else).
      const over = await page.evaluate(() => {
        const top = document.querySelector('.hud-top') as HTMLElement;
        const stats = top.querySelector('.hud-stats') as HTMLElement;
        return top.scrollWidth > top.clientWidth + 1 || stats.scrollWidth > stats.clientWidth + 1;
      });
      expect(over).toBe(false);
    });
  }
});
