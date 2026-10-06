import { test, expect, type Page } from '@playwright/test';

/**
 * QA on 41715d2 (Egypt, El-Amarna, save fgb164-end T1153):
 *  1 QUEUE-DUPLICATE-IMPROVEMENT  Walls current and "Walls, 40 turns" queued behind it
 *  2 QUEUE-AFTER-COINAGE-ETA      items queued behind Coinage showed a turn count
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page, phone = false): Promise<void> {
  if (phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** The player's first city with only a Palace, the techs for Walls / Temple / Coinage, `production` and `queue`. */
const fixture = (page: Page, o: { production: string | null; queue: string[]; buildings?: string[] }) =>
  page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const civ = g.playerCiv;
    for (const t of ['masonry', 'ceremonial_burial', 'the_corporation', 'bronze_working']) if (!civ.techs.includes(t)) civ.techs.push(t);
    const city = g.cities.find((c: any) => c.civId === civ.id);
    city.buildings = ['palace', ...(o.buildings ?? [])];
    city.production = o.production;
    city.shields = 0;
    city.queue = [...o.queue];
    return { id: city.id, name: city.name };
  }, o);

const queueOf = (page: Page, id: number) =>
  page.evaluate((id) => [...(window as unknown as W).__epochGame.cities.find((c: any) => c.id === id).queue], id);

test.describe('QUEUE-DUPLICATE-IMPROVEMENT', () => {
  test('the queue refuses an improvement that is current, queued or built (with the reason); units queue twice', async ({ page }) => {
    await tiny(page);
    const c = await fixture(page, { production: 'walls', queue: [], buildings: ['temple'] });
    const r = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      return {
        current: g.enqueueProduction(id, 'walls'),
        barracks: g.enqueueProduction(id, 'barracks'),
        barracks2: g.enqueueProduction(id, 'barracks'),
        built: g.enqueueProduction(id, 'temple'),
        w1: g.enqueueProduction(id, 'warrior'),
        w2: g.enqueueProduction(id, 'warrior'),
      };
    }, c.id);
    expect(r.current).toBe('Walls is already being built.');
    expect(r.barracks).toBe('Queued Barracks.');
    expect(r.barracks2).toBe('Barracks is already in the queue.');
    expect(r.built).toBe('Temple is already built here.');
    expect(r.w1).toBe('Queued Warrior.');
    expect(r.w2).toBe('Queued Warrior.');
    expect(await queueOf(page, c.id)).toEqual(['barracks', 'warrior', 'warrior']);
  });

  test('city screen: + is greyed out for the current and a queued improvement, a tap says why; units stay open', async ({ page }) => {
    await tiny(page);
    const c = await fixture(page, { production: 'walls', queue: ['barracks'] });
    await page.evaluate((id) => {
      const app = (window as unknown as W).__epochApp;
      app.openCityById(id);
      app.cityCatalog = true;
      app.cityProdTab = 'units';
      app.showCity();
    }, c.id);
    await expect(page.getByTestId('city-modal')).toBeVisible();
    const unit = page.getByTestId('city-catalog').locator('[data-testid^="enqueue-"]').first();
    await expect(unit).toBeVisible();
    await expect(unit).not.toHaveClass(/is-blocked/);
    await expect(unit).not.toHaveAttribute('aria-disabled', 'true');
    await page.getByTestId('prod-tabs').getByRole('button', { name: 'Buildings' }).click();
    const walls = page.getByTestId('enqueue-walls');
    await expect(walls).toHaveClass(/is-blocked/);
    await expect(walls).toHaveAttribute('aria-disabled', 'true');
    await expect(walls).toHaveAttribute('title', 'Walls is already being built.');
    await expect(page.getByTestId('enqueue-barracks')).toHaveAttribute('title', 'Barracks is already in the queue.');
    // aria-disabled (greyed) but still tappable: the tap explains.
    await walls.click({ force: true });
    await expect(page.getByTestId('ui-toast')).toHaveText('Walls is already being built.');
    expect(await queueOf(page, c.id)).toEqual(['barracks']);
  });

  test('switching to an improvement that is also queued drops the queued copy (QA: Walls, then Walls 40 turns)', async ({ page }) => {
    await tiny(page);
    const c = await fixture(page, { production: 'warrior', queue: ['walls', 'warrior', 'barracks'] });
    const q = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      g.setProduction(id, 'walls');
      return [...g.cities.find((x: any) => x.id === id).queue];
    }, c.id);
    expect(q).toEqual(['warrior', 'barracks']);
  });

  test('completion, purchase and a wonder built elsewhere drop the now-built improvement from the queue', async ({ page }) => {
    await tiny(page);
    const c = await fixture(page, { production: 'barracks', queue: [] });
    const r = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((x: any) => x.id === id);
      // Legacy queue (from before the guard): a duplicate of the build and of each other.
      city.queue = ['barracks', 'warrior', 'temple', 'temple', 'pyramids'];
      g.playerCiv.gold = 99999;
      if (!g.buyProduction(city).ok) throw new Error('buy failed');
      const afterBuy = [...city.queue];
      // Barracks completes; Warrior starts from the queue.
      g.completeProduction(city);
      const afterDone = { prod: city.production, q: [...city.queue] };
      // The wonder goes up in another city: it leaves this queue.
      const other = g.cities.find((x: any) => x.id !== id);
      other.buildings.push('pyramids');
      g.onWonderCompleted(other, 'pyramids');
      return { afterBuy, afterDone, afterWonder: [...city.queue] };
    }, c.id);
    expect(r.afterBuy).toEqual(['warrior', 'temple', 'pyramids']);
    expect(r.afterDone).toEqual({ prod: 'warrior', q: ['temple', 'pyramids'] });
    expect(r.afterWonder).toEqual(['temple']);
  });

  test('an existing save with a duplicate / built improvement in the queue is cleaned on load', async ({ page }) => {
    await tiny(page);
    const c = await fixture(page, { production: 'walls', queue: [], buildings: ['temple'] });
    const q = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((x: any) => x.id === id);
      city.queue = ['walls', 'warrior', 'temple', 'barracks', 'barracks', 'warrior'];
      g.saveToSlot('epoch-ii-queue-dup-test');
      const l = g.constructor.tryLoad('epoch-ii-queue-dup-test');
      return [...l.cities.find((x: any) => x.id === id).queue];
    }, c.id);
    expect(q).toEqual(['warrior', 'barracks', 'warrior']);
  });
});

test.describe('QUEUE-AFTER-COINAGE-ETA', () => {
  for (const phone of [false, true]) {
    test(`items queued behind Coinage wait instead of showing a turn count; the + hint says so${phone ? ' (phone)' : ''}`, async ({ page }) => {
      await tiny(page, phone);
      const c = await fixture(page, { production: 'coinage', queue: ['warrior', 'barracks'] });
      await page.evaluate((id) => {
        const app = (window as unknown as W).__epochApp;
        app.openCityById(id);
        app.cityCatalog = true;
        app.showCity();
      }, c.id);
      await expect(page.getByTestId('city-modal')).toBeVisible();
      const etas = page.getByTestId('city-queue').getByTestId('queue-eta');
      await expect(etas).toHaveCount(2);
      expect(await etas.allTextContents()).toEqual(['waits', 'waits']);
      await expect(page.getByTestId('city-queue').getByTestId('queue-item').first()).toContainText('Waits — Coinage runs until you change it');
      await expect(page.getByTestId('city-queue')).not.toContainText(/\d+ turns?/);
      await expect(page.getByTestId('queue-after-hint')).toHaveText('+ queues after Coinage (Coinage never finishes; change the build to start it)');
    });
  }

  test('a Coinage entry inside the queue: it never ends and everything after it waits', async ({ page }) => {
    await tiny(page);
    const c = await fixture(page, { production: 'warrior', queue: ['barracks', 'coinage', 'warrior'] });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), c.id);
    const etas = page.getByTestId('city-queue').getByTestId('queue-eta');
    await expect(etas).toHaveCount(3);
    const t = await etas.allTextContents();
    expect(t[0]).toMatch(/^\d+ turns?$/);
    expect(t.slice(1)).toEqual(['never ends', 'waits']);
  });
});
