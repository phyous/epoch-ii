import { test, expect, type Page } from '@playwright/test';

/**
 * QA on 08d950d / 0749540 (Egypt, many named saves; desktop 1365×900 and phone 390):
 *  1 TITLE-LOAD-LIST-NOSCROLL         title Load Game list does not scroll when it grows
 *                                     past the viewport (.sv-body sh===ch; title-screen
 *                                     overflow:hidden) — Load buttons below the fold unreachable
 *  2 QUEUE-TOAST-TOP-WHEN-MIDSCROLLED  at 390 with .city-body scrollTop ~60–220, 'Queued X'
 *                                     parks at the top of the city modal instead of above Done/Buy
 */

type W = Window & { __epochGame: any; __epochApp: any };
const DESK = { width: 1365, height: 900 };
const PHONE = { width: 390, height: 844 };

async function mute(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
}

/** Enough named-save index rows that the title Load list overflows at 1365×900. */
async function seedNamedSaves(page: Page, n = 12): Promise<void> {
  await page.addInitScript((count) => {
    const idx: Record<string, unknown> = {};
    for (let i = 0; i < count; i++) {
      const key = `epoch-ii-named-overflow-${i}`;
      localStorage.setItem(key, JSON.stringify({ turn: 100 + i, placeholder: true }));
      idx[key] = {
        key,
        kind: 'named',
        civId: 0,
        civName: 'Egyptians',
        leader: 'Ramesses',
        turn: 100 + i,
        year: -2000 + i * 10,
        mapSize: 'classic_normal',
        date: Date.now() - i * 60_000,
        size: 800,
        name: `overflow-save-${String(i).padStart(2, '0')}`,
      };
    }
    localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
  }, n);
}

test.describe('TITLE-LOAD-LIST-NOSCROLL (desktop 1365×900)', () => {
  test.use({ viewport: DESK });

  test('title Load Game .sv-body scrolls so a below-the-fold Load is reachable', async ({ page }) => {
    await mute(page);
    await seedNamedSaves(page, 12);
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-title-load').click();
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    const body = page.locator('.title-modal-host .sv-body');
    await expect(body).toBeVisible();

    const metrics = await body.evaluate((el: HTMLElement) => ({
      sh: el.scrollHeight,
      ch: el.clientHeight,
      st: el.scrollTop,
      overflowY: getComputedStyle(el).overflowY,
    }));
    expect(metrics.sh, `scrollHeight ${metrics.sh} should exceed clientHeight ${metrics.ch}`).toBeGreaterThan(metrics.ch);
    expect(['auto', 'scroll']).toContain(metrics.overflowY);
    expect(metrics.st).toBe(0);

    // A Load that starts below the fold (QA: Load buttons around y≈1943 unreachable).
    const below = await page.evaluate(() => {
      const loads = [...document.querySelectorAll('.title-modal-host [data-testid^="load-"]')] as HTMLElement[];
      const vh = window.innerHeight;
      const hit = loads.find((b) => b.getBoundingClientRect().top > vh - 8);
      return hit ? { id: hit.getAttribute('data-testid')!, top: hit.getBoundingClientRect().top } : null;
    });
    expect(below, 'expected at least one Load button below the fold').not.toBeNull();

    // Wheel over the list must move the scrollport (QA: wheel left scrollTop at 0).
    await body.hover({ position: { x: 40, y: 40 } });
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(100);
    let st = await body.evaluate((el: HTMLElement) => el.scrollTop);
    if (st === 0) {
      await body.evaluate((el: HTMLElement) => {
        el.tabIndex = -1;
        el.focus();
      });
      await page.keyboard.press('PageDown');
      st = await body.evaluate((el: HTMLElement) => el.scrollTop);
    }
    expect(st, 'wheel/PageDown must move .sv-body scrollTop').toBeGreaterThan(0);

    // Scroll that below-the-fold Load into the scrollport and assert it is on-screen.
    await body.evaluate((el: HTMLElement, id: string) => {
      const btn = document.querySelector(`[data-testid="${id}"]`) as HTMLElement;
      const br = btn.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      el.scrollTop += br.top - er.top - (er.height / 2 - br.height / 2);
    }, below!.id);
    await page.waitForTimeout(50);

    const reached = await page.evaluate((id) => {
      const btn = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        inView: r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0,
      };
    }, below!.id);
    expect(reached?.inView, `Load ${below!.id} should be in the viewport after scrolling .sv-body`).toBe(true);
  });
});

test.describe('QUEUE-TOAST-TOP-WHEN-MIDSCROLLED (390)', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("a Queued toast stays above Done/Buy when .city-body is mid-scrolled", async ({ page }) => {
    await mute(page);
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const city = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const civ = g.playerCiv;
      for (const t of [
        'bronze_working',
        'iron_working',
        'horseback_riding',
        'the_wheel',
        'feudalism',
        'gunpowder',
        'conscription',
        'tactics',
        'explosives',
        'map_making',
        'masonry',
        'ceremonial_burial',
        'chivalry',
        'leadership',
        'mathematics',
      ])
        if (!civ.techs.includes(t)) civ.techs.push(t);
      const c = g.cities.find((x: any) => x.civId === civ.id);
      c.size = 3;
      c.buildings = ['palace'];
      c.production = 'walls';
      c.shields = 38;
      c.queue = [];
      return { id: c.id, name: c.name };
    });

    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), city.id);
    await expect(page.getByTestId('city-modal')).toBeVisible();
    if (!(await page.getByTestId('city-catalog').isVisible())) {
      await page.getByTestId('btn-city-queue-add').tap();
    }
    await expect(page.getByTestId('city-catalog')).toBeVisible();
    await page.getByTestId('prod-tabs').getByRole('button', { name: 'Units' }).tap();

    // Mid-range scroll (~60–220) as QA reported — tools leave the default top toast spot.
    const scrolled = await page.evaluate(() => {
      const b = document.querySelector('[data-testid="city-modal"] .city-body') as HTMLElement;
      b.scrollTop = 140;
      return b.scrollTop;
    });
    expect(scrolled).toBeGreaterThanOrEqual(60);
    expect(scrolled).toBeLessThanOrEqual(220);

    await page.evaluate(() => (window as unknown as W).__epochApp.showToast('Queued Rifleman.'));
    await expect(page.getByTestId('ui-toast')).toHaveText('Queued Rifleman.');
    await page.waitForTimeout(250);

    const place = await page.evaluate(() => {
      const toast = document.querySelector('[data-testid="ui-toast"]') as HTMLElement;
      const actions = document.querySelector('[data-testid="city-actions"]') as HTMLElement;
      const tr = toast.getBoundingClientRect();
      const ar = actions.getBoundingClientRect();
      return {
        toastTop: tr.top,
        toastBottom: tr.bottom,
        actionsTop: ar.top,
        midY: window.innerHeight / 2,
      };
    });
    // Must sit in the lower half, just above Done/Buy — not the default top (~72–113).
    expect(place.toastTop).toBeGreaterThan(place.midY);
    expect(place.toastBottom).toBeLessThanOrEqual(place.actionsTop + 1);
    expect(place.toastBottom).toBeGreaterThan(place.actionsTop - 80);
  });
});
