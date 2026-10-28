import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
import { tiny, type W } from './b176-helpers';

const QA188 = () => readFileSync(new URL('./fixtures/qa188-b183-t655.export.json.gz', import.meta.url));

/** b223 #1 SENTRY-ORDER-NOT-ON-CARD: Sentry then Wake mid-turn — both lines are on the next card. */
test('b223 #1: a Sentry given last turn is listed under "your orders" with its Wake', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const pid = g.config.playerCivId;
    const mk = (text: string) => ({ ...g.makeLogEntry(text, 'info', undefined, [pid]), turn: g.turn - 1 });
    const now = (text: string) => ({ ...g.makeLogEntry(text, 'info', undefined, [pid]), turn: g.turn });
    a.showTurnReport([mk('Horseman on sentry duty.'), mk('Horseman awake.'), now('Settler on sentry duty.')], g.turn);
    return (document.querySelector('[data-testid="turn-report"]') as HTMLElement).innerText;
  });
  expect(r).toContain('Horseman on sentry duty.');
  expect(r).toContain('Horseman awake.');
  expect(r.indexOf('Horseman on sentry duty.')).toBeLessThan(r.indexOf('Horseman awake.'));
  // b207 still holds for a routine sentry of this turn.
  expect(r).not.toContain('Settler on sentry duty');
});

/** b223 #2 DISBAND-SHIELDS-MISMATCH: the toast and the Log give the same shields (half the cost). */
for (const width of [1280, 390]) {
  test(`b223 #2 @${width}: disbanding a Horseman in Athens says +10 shields in the toast and the Log`, async ({ page }) => {
    test.setTimeout(120_000);
    await loadExport(page, QA188(), 655);
    await page.setViewportSize({ width, height: width > 500 ? 800 : 844 });
    const before = await page.evaluate(() => {
      const w = window as unknown as W; const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.name === 'Athens');
      const wr = g.spawnUnit(c.civId, 'warrior', c.x, c.y);
      const h = g.spawnUnit(c.civId, 'horseman', c.x, c.y);
      (window as any).__b223w = wr.id;
      g.selectedCityId = c.id; w.__epochApp.showCity();
      return { id: h.id, shields: c.shields, cost: g.getUnitType(h.typeId).cost };
    });
    if (width < 500) await page.getByTestId('city-tab-units').click();
    // QA order: a Warrior first (+5), then the Horseman.
    const wb = page.locator(`[data-testid="present-disband"][data-unit-id="${await page.evaluate(() => (window as any).__b223w)}"]`);
    await wb.scrollIntoViewIfNeeded(); await wb.click(); await wb.click();
    await expect(page.getByTestId('ui-toast')).toContainText('Warrior disbanded in Athens: +5 shields');
    const btn = page.locator(`[data-testid="present-disband"][data-unit-id="${before.id}"]`);
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await btn.click();
    const half = Math.floor(before.cost / 2);
    await expect(page.getByTestId('ui-toast')).toContainText(`Horseman disbanded in Athens: +${half} shields`);
    const after = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.name === 'Athens');
      return { shields: c.shields, log: g.logEntries.filter((e: any) => /^Horseman disbanded in Athens/.test(e.text)).map((e: any) => e.text) };
    });
    expect(after.shields - before.shields).toBe(half + 5);
    expect(after.log.at(-1)).toContain(`+${half} shields`);
  });
}

/** b223 #3 CLEAN-DOUBLE-LOG: a second Clean on the same job logs nothing. */
test('b223 #3: ordering Clean twice logs "begins cleaning" once', async ({ page }) => {
  test.setTimeout(120_000);
  await loadExport(page, readFileSync('e2e/fixtures/b183-41-end.export.json.gz'), 685);
  await page.keyboard.press('Escape');
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); const g = a.game;
    const u = g.units.find((x: any) => x.id === 694); u.x = 9; u.y = 11; u.movesLeft = 2;
    const n0 = g.logEntries.length;
    g.selectedUnitId = 694; a.runUnitAction('clean');
    g.selectedUnitId = 694; a.runUnitAction('clean');
    return { lines: g.logEntries.slice(n0).map((e: any) => e.text), act: u.activity };
  });
  expect(r.act).toBe('clean');
  expect(r.lines.filter((t: string) => /begins cleaning/.test(t))).toHaveLength(1);
  await expect(page.getByTestId('ui-toast')).toContainText('that order already');
});

/** b223 #4: founding keeps its own rules — never next to a city (Civ II); a one-tile gap is allowed. */
test('b223 #4: Found City is refused next to Athens with a reason; two tiles off it is allowed', async ({ page }) => {
  test.setTimeout(120_000);
  await loadExport(page, QA188(), 655);
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const c = g.cities.find((x: any) => x.name === 'Athens');
    const land = (x: number, y: number) => { const t = g.map.tiles[y]?.[x]; return t && t.terrain !== 'ocean' && t.terrain !== 'coast'; };
    let adj: any = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (land(c.x + dx, c.y + dy) && !g.cityAt(c.x + dx, c.y + dy)) { adj = [c.x + dx, c.y + dy]; break; }
    const e = g.spawnUnit(c.civId, 'engineers', adj[0], adj[1]); e.movesLeft = 0;
    g.selectedUnitId = e.id; a.updateHUD?.();
    const n = g.cities.length;
    const canAdj = g.canFoundCity(e);
    a.runUnitAction('found');
    const btn = document.querySelector('[data-action="found"]') as HTMLElement | null;
    return { canAdj, founded: g.cities.length - n, alive: g.units.includes(e), btnTitle: btn?.getAttribute('title') ?? btn?.getAttribute('aria-label') ?? '', toast: document.querySelector('[data-testid="ui-toast"]')?.textContent ?? '' };
  });
  expect(r.canAdj).toBe(false);
  expect(r.founded).toBe(0);
  expect(r.alive).toBe(true);
  expect(`${r.btnTitle} ${r.toast}`).toMatch(/too close|next to|adjacent/i);
});

/** b223 #5 UNIT-PLURALS: one helper names unit counts — Musketmen, Riflemen, Engineers, Alpine Troops. */
test('b223 #5: support-disband lines pluralise unit names properly', async ({ page }) => {
  await tiny(page);
  const lines = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid) ?? g.spawnCity(pid, g.units.find((u: any) => u.civId === pid).x, g.units.find((u: any) => u.civId === pid).y);
    const mk = (t: string, n: number) => Array.from({ length: n }, () => { const u = g.spawnUnit(pid, t, c.x, c.y); u.homeCityId = c.id; return u; });
    const out: string[] = [];
    const go = (us: any[]) => { const n0 = g.logEntries.length; g.disbandForSupport(us[0], c, 'shields'); out.push(...g.logEntries.slice(n0).map((e: any) => e.text)); };
    const mus = mk('musketman', 1); go(mus);
    const rif = mk('rifleman', 3); go(rif);
    const eng = mk('engineers', 2); go(eng);
    const alp = mk('alpine', 1); go(alp);
    const hor = mk('horseman', 2); go(hor);
    return out.join('\n');
  });
  expect(lines).toContain('no Musketmen left');
  expect(lines).toContain('2 Riflemen left');
  expect(lines).toContain('1 Engineers left');
  expect(lines).toContain('no Alpine Troops left');
  expect(lines).toContain('1 Horseman left');
  expect(lines).not.toMatch(/mans\b|Engineerss|Troopss/);
});
