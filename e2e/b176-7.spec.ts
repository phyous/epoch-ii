import { test, expect } from '@playwright/test';
import { resolveDiploEvent, declareWar } from '../src/game/diplomacy';
import { tiny, headless, type W } from './b176-helpers';

/**
 * b176-7 (prod Babylon T107–120):
 *  TAX-SLIDER-NO-EFFECT   per-city rounding at a few trade a city (Civ II): the dialog says so
 *  PEACE-NOT-LOGGED       a treaty is logged with both civs, so the turn report lists it
 *  SWITCH-PENALTY-SILENT  a category change that halves the box says what it cost
 *  SETTLER-HOME-LABEL is b176-4.spec item 9 ("Home: Ninevah").
 */
test.describe('b176-7', () => {
  test('TAX-SLIDER-NO-EFFECT: a step that changes nothing says why; a step that does, does not', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const civ = g.playerCiv;
      const max = g.maxRate(civ);
      const ledger = () => [
        document.querySelector('[data-testid="tax-net"]')!.textContent,
        document.querySelector('[data-testid="tax-beakers"]')!.textContent,
        document.querySelector('[data-testid="tax-lux"]')!.textContent,
      ].join('|');
      const out: { same: boolean; hint: boolean }[] = [];
      for (let sci = 0; sci < max; sci++) {
        civ.scienceRate = sci;
        civ.luxRate = Math.max(0, 10 - sci - max);
        app.hideOverlay();
        app.screen = 'playing';
        app.showTaxRates();
        const before = ledger();
        const el = document.querySelector('[data-testid="tax-slider-sci"]') as HTMLInputElement;
        el.value = String(sci + 1);
        el.dispatchEvent(new Event('change'));
        if (civ.scienceRate !== sci + 1) continue;
        // b176-12: the hint now also covers a step whose own column (beakers here) stays put.
        const beakers = (t: string) => t.split('|')[1]!.replace(/→.*/, '');
        out.push({ same: ledger() === before || beakers(ledger()) === beakers(before), hint: !!document.querySelector('[data-testid="tax-no-change"]') });
      }
      return out;
    });
    const same = r.filter((x) => x.same);
    const moved = r.filter((x) => !x.same);
    expect(same.length, JSON.stringify(r)).toBeGreaterThan(0);
    expect(same.every((x) => x.hint)).toBe(true);
    expect(moved.every((x) => !x.hint)).toBe(true);
  });

  test('PEACE-NOT-LOGGED: an accepted treaty is logged with both civs (turn report + ticker)', () => {
    const { g, p, e } = headless();
    const me = g.civs[p]!;
    if (!me.met.includes(e)) me.met.push(e);
    if (!g.civs[e]!.met.includes(p)) g.civs[e]!.met.push(p);
    declareWar(g.civs[e]!, me);
    const cf = resolveDiploEvent(g, { id: 9000, kind: 'offer-ceasefire', from: e } as any, true);
    expect(cf).toMatch(/^Cease-fire/);
    expect(g.logEntries[g.logEntries.length - 1]!.civIds).toEqual(expect.arrayContaining([p, e]));
    const msg = resolveDiploEvent(g, { id: 9001, kind: 'offer-peace', from: e } as any, true);
    expect(msg).toMatch(/peace/);
    const entry = g.logEntries[g.logEntries.length - 1]!;
    expect(entry.text).toBe(msg);
    expect(entry.civIds).toEqual(expect.arrayContaining([p, e]));
    expect(g.statusMessage).toBe(msg);
    const r = g.playerPropose(e, { kind: 'gift-gold', gold: 5 } as any);
    if (r.accepted && r.message) {
      const last = g.logEntries[g.logEntries.length - 1]!;
      expect(last.text).toBe(r.message);
      expect(last.civIds).toEqual(expect.arrayContaining([p, e]));
    }
  });

  test('SWITCH-PENALTY-SILENT: Marketplace → Warrior says it kept 5 of 10 shields', () => {
    const { g, p } = headless();
    const c = g.cities.find((x) => x.civId === p)!;
    c.production = 'marketplace';
    c.shields = 10;
    (c as any).shieldCat = 'improvement';
    (c as any).preSwitchShields = null;
    g.setProduction(c.id, 'warrior');
    expect(c.production).toBe('warrior');
    expect(c.shields).toBe(5);
    expect(g.logEntries[g.logEntries.length - 1]!.text).toBe(`${c.name} switched from Marketplace to Warrior: a change of category keeps 5 of 10 shields (5 lost).`);
  });
});
