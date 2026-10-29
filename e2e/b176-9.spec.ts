import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/**
 * b176-9 … b176-12 QA items. Real saves (QA's exports, gzipped in e2e/fixtures):
 *  b176-11-end (T156, before #129) and b176-12-129 (T160, made on #129).
 */
const SAVE = (name: string) => gunzipSync(readFileSync(new URL(`./fixtures/${name}.export.json.gz`, import.meta.url)));

/** Imports a QA export the way the app does (Save/Load → Import). */
async function importSave(page: Page, name: string): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: `${name}.export.json`, mimeType: 'application/json', buffer: SAVE(name) });
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn > 130, null, { timeout: 30_000 });
  for (let i = 0; i < 3; i++) {
    const y = page.locator('[data-testid$="-yes"]').first();
    if (await y.count()) await y.click().catch(() => {});
  }
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
}

test.describe('b176-9', () => {
  test('GIFT-DEFAULT: the Diplomacy screen gift never defaults to the whole treasury', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const e = g.cities.find((c: any) => c.civId !== p && !g.civs[c.civId].isBarbarian).civId;
      if (!g.playerCiv.met.includes(e)) g.playerCiv.met.push(e);
      const out: Record<number, { sel: string; opts: string[] }> = {};
      for (const gold of [3, 12, 31, 36, 60, 250]) {
        g.playerCiv.gold = gold;
        w.__epochApp.hideOverlay?.();
        w.__epochApp.showDiplo();
        const s = document.querySelector(`[data-testid="gift-amt-${e}"]`) as HTMLSelectElement;
        out[gold] = { sel: s.value, opts: [...s.options].map((o) => o.textContent!) };
      }
      return out;
    });
    for (const [gold, x] of Object.entries(r)) {
      expect(x.sel, `${gold}: ${x.opts.join(',')}`).not.toBe('all');
      expect(Number(x.sel), `${gold}: ${x.opts.join(',')}`).toBeLessThan(Number(gold));
      expect(x.opts[x.opts.length - 1]).toBe(`All (${gold})`);
    }
    expect(r[31]!.opts).toEqual(['5', '10', '25', 'All (31)']);
  });

  for (const save of ['b176-11-end', 'b176-12-129']) {
    test(`LOG-FOG: no foreign tech, builds, growth or disorder without an embassy (${save}, real save)`, async ({ page }) => {
      test.setTimeout(90_000);
      await importSave(page, save);
      const r = await page.evaluate(() => {
        const w = window as unknown as W;
        w.__epochApp.doEndTurnNow();
        w.__epochApp.hideOverlay?.();
        w.__epochApp.showAdvisors('log');
        const text = (document.querySelector('[data-testid="overlay"]') as HTMLElement).innerText;
        return { emb: w.__epochGame.playerCiv.embassies, lines: text.split('\n').filter((l) => /(Russians|Greeks) discovered|Delphi built|Volgograd built|Moscow grew|Harappa|Hattusa|Gao |Petra /.test(l)) };
      });
      expect(r.emb).toEqual([]);
      expect(r.lines).toEqual([]);
    });
  }

  test('BARB-SEA-RAID-FOG-LEAK: a raid on an unmet civ\'s unseen city is not logged (b176-8-end + 6 turns, real save)', async ({ page }) => {
    test.setTimeout(90_000);
    await importSave(page, 'b176-8-end');
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      for (let i = 0; i < 6; i++) w.__epochApp.doEndTurnNow();
      const pid = g.config.playerCivId;
      const raids = g.logEntries.filter((e: any) => /Barbarian ships sighted off/.test(e.text) && g.logEntryVisible(e)).map((e: any) => {
        const c = g.cities.find((q: any) => e.text.includes(` off ${q.name} (`));
        const t = e.x !== undefined ? g.map.tiles[e.y][e.x] : null;
        return { text: e.text, owner: c?.civId, met: c ? c.civId === pid || g.playerCiv.met.includes(c.civId) : null, seen: !!t?.visible[pid] };
      });
      return { turn: g.turn, raids };
    });
    expect(r.turn).toBe(141);
    for (const x of r.raids) expect(x.met || x.seen, x.text).toBe(true);
    expect(r.raids.map((x) => x.text).join(' ')).not.toMatch(/Munich/);
  });

  test('DIPLO-TECH-NAME-LEAK: Alexander does not name an advance we cannot see (b176-11-end, real save)', async ({ page }) => {
    test.setTimeout(90_000);
    await importSave(page, 'b176-11-end');
    await page.evaluate(() => (window as unknown as W).__epochApp.showDiploMeeting(3));
    await page.getByTestId('dm-tab-knowledge').click();
    const opts = await page.evaluate(() => [...document.querySelectorAll('[data-testid="dm-swap-take"] option')].map((o) => o.textContent));
    expect(opts[0]).toBe('Unknown Classical advance #1');
    const pick = page.locator('[data-pick="swap"]');
    if (await pick.count()) await pick.click();
    await page.locator('[data-dm="swap"], [data-testid="dm-primary"]').first().click();
    await expect(page.getByTestId('dm-speech')).toContainText('not worth');
    const speech = await page.getByTestId('dm-speech').innerText();
    expect(speech).not.toMatch(/Seafaring|Mathematics|Writing|Warrior Code/);
    expect(speech).toMatch(/unknown Classical advance/);
  });

  test('TAX-HINT: Lux 0 → 10% that buys no luxuries says so; Cancel puts the rates back', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const civ = g.playerCiv;
      civ.scienceRate = 5;
      civ.luxRate = 0;
      // QA's case at low trade: a size-1 city working only its centre (a trade or two).
      for (const c of g.cities.filter((x: any) => x.civId === civ.id)) {
        c.size = 1;
        c.worked = [];
      }
      app.hideOverlay();
      app.screen = 'playing';
      app.showTaxRates();
      const lux0 = document.querySelector('[data-testid="tax-lux"]')!.textContent;
      const el = document.querySelector('[data-testid="tax-slider-lux"]') as HTMLInputElement;
      el.value = '1';
      el.dispatchEvent(new Event('change'));
      const lux1 = document.querySelector('[data-testid="tax-lux"]')!.textContent;
      const hint = document.querySelector('[data-testid="tax-no-change"]')?.textContent ?? null;
      const rates = [civ.scienceRate, civ.luxRate];
      (document.querySelector('[data-testid="btn-tax-cancel"]') as HTMLButtonElement | null)?.click();
      return { lux0, lux1, hint, rates, after: [civ.scienceRate, civ.luxRate], open: !!document.querySelector('[data-testid="tax-modal"]') };
    });
    expect(r.rates[1]).toBe(1);
    expect(r.lux1).toBe(r.lux0);
    expect(r.hint).toMatch(/Luxury 0% → 10% moved no luxuries/);
    expect(r.after).toEqual([5, 0]);
    expect(r.open).toBe(false);
  });

  test('GOTO-ENDS-IN-CITY: a land unit sent onto open sea is refused with a reason (b176-12-129, real save)', async ({ page }) => {
    test.setTimeout(90_000);
    await importSave(page, 'b176-12-129');
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      const bab = g.cities.find((c: any) => c.name === 'Babylon');
      const u = g.units.find((x: any) => x.civId === pid && x.typeId === 'settler');
      const ok = g.setGoto(u, bab.x, bab.y - 2); // open sea north of Babylon
      return { terrain: g.map.tiles[bab.y - 2][bab.x].terrain, ok, goto: u.orders, msg: g.statusMessage };
    });
    expect(r.terrain).toBe('ocean');
    expect(r.ok).toBe(false);
    expect(r.goto).not.toBe('goto');
    expect(r.msg).toBe('Settler cannot cross water without a ship.');
  });

  test('EXPLAIN-SHIELD-DROP: a unit past the free support says its upkeep in the build line', async ({ page }) => {
    await tiny(page);
    const line = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === pid);
      g.playerCiv.government = 'monarchy';
      for (let i = 0; i < 4; i++) g.spawnUnit(pid, 'warrior', c.x, c.y).homeCityId = c.id;
      c.production = 'warrior';
      c.shields = 999;
      g.completeProduction(c);
      return g.logEntries.filter((e: any) => /built Warrior/.test(e.text)).pop()?.text;
    });
    expect(line).toMatch(/built Warrior\. Unit upkeep now \d+ shields?\/turn \(\+1\)\./);
  });

  test('PROD-DIALOG-CLICK-GRACE: a click pressed before the production picker opened is ignored', async ({ page }) => {
    await tiny(page);
    const open = () =>
      page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
        c.production = null;
        g.selectedCityId = c.id;
        w.__epochApp.hideOverlay?.();
        w.__epochApp.productionPickerSelected = null;
        w.__epochApp.showProductionPicker();
      });
    // Arm the picker once so its pointer tracking is installed, then close it.
    await open();
    // The press starts on the map (End Turn's click), the picker opens, the release lands on a row.
    const sel = await page.evaluate(async () => {
      const w = window as unknown as W;
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.production = null;
      w.__epochApp.hideOverlay?.();
      w.__epochApp.productionPickerSelected = null;
      w.__epochApp.showProductionPicker();
      // b224: the advised row may be preselected on open; the stray click must not change it.
      const pre = w.__epochApp.productionPickerSelected;
      (document.querySelector('[data-testid="production-pick-list"] [data-prod]') as HTMLElement).click();
      return w.__epochApp.productionPickerSelected === pre ? null : w.__epochApp.productionPickerSelected;
    });
    expect(sel).toBeNull();
    // A fresh click (pressed after it opened) selects at once.
    await page.locator('[data-testid="production-pick-list"] [data-prod]').first().click();
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.productionPickerSelected)).not.toBeNull();
  });

  test('STALE-STACK-POPUP: opening the Advisors closes a map "units here" sheet', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId);
      g.spawnUnit(u.civId, 'warrior', u.x, u.y);
      w.__epochApp.showUnitsHere(u.x, u.y);
    });
    await expect(page.getByTestId('units-here')).toBeVisible();
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('cities'));
    await expect(page.getByTestId('units-here')).toBeHidden();
  });
});
