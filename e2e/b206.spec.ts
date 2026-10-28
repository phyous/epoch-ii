import { test, expect } from '@playwright/test';
import { headless, tiny, type W } from './b176-helpers';
import { readFileSync } from 'fs';
import { loadExport } from './b204-helpers';

/** b206: real-save can't-support catalogue, Repeat/advisor skip unsupportable units, the upkeep early warning, sentries in cities, poison wording. */

test('CANT-SUPPORT-PICKER-REAL: Change on a city that can support no unit opens its catalogue on Buildings', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loadExport(page, readFileSync('e2e/fixtures/b183-6-end.export.json.gz'), 110);
  const info = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const a = (window as unknown as W).__epochApp as any;
    const c = g.cities.find((x: any) => x.name === 'Pisae');
    a.cityProdTab = 'units';
    a.openCityById(c.id);
    return ['warrior', 'settler', 'spearman'].map((t) => !!g.unitSupportWarning(c, t));
  });
  expect(info).toEqual([true, true, true]);
  const tabs = page.getByTestId('prod-tabs');
  await expect(tabs.locator('[data-prod-tab="buildings"]')).toHaveClass(/active/);
  await expect(page.getByTestId('prod-row-temple')).toBeVisible();
  await expect(page.locator('[data-testid="prod-list"] .prod-unsupported')).toHaveCount(0);
  await tabs.locator('[data-prod-tab="units"]').click();
  await expect(page.getByTestId('city-no-support')).toContainText('buildings need no upkeep');
  await page.getByTestId('city-no-support-buildings').click();
  await expect(page.getByTestId('prod-row-temple')).toBeVisible();
});

test('REBUILD-AFTER-DISBAND: Repeat and the advisor skip a unit the city cannot support', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page);
  const out = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const a = (window as unknown as W).__epochApp as any;
    const p = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === p);
    c.production = null;
    c.autoProd = 'repeat';
    c.lastBuilt = 'warrior';
    g.playerProductionIdleQueue = [{ cityId: c.id, finishedId: 'warrior', finishedName: 'Warrior' }];
    // No unit at all can be supported here.
    g.unitSupportWarning = (cc: any, t: string) => (cc.id === c.id && t ? 'no support' : '');
    a.autoChooseProduction();
    const unit = (id: string | null) => !!id && ['warrior', 'archer', 'phalanx', 'spearman', 'settler', 'horseman', 'chariot', 'legion', 'catapult'].includes(id);
    return { prod: c.production, isUnit: unit(c.production), log: g.logEntries.map((e: any) => e.text).find((t: string) => /stops repeating/.test(t)) ?? '' };
  });
  expect(out.prod).not.toBe('warrior');
  expect(out.isUnit).toBe(false);
  expect(out.log).toMatch(/stops repeating Warrior/);
});

test('UPKEEP-ECONOMY early warning: a city whose upkeep takes every shield is named in the turn report', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loadExport(page, readFileSync('e2e/fixtures/b183-6-end.export.json.gz'), 110);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const a = (window as unknown as W).__epochApp as any;
    const p = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === p && (() => { const pl = g.cityUpkeepPlan(x); return !pl.deficit && pl.upkeep > 0 && pl.net === 0; })());
    if (!c) return null;
    const rows = a.foresightWarnings().filter((w: any) => w.cityId === c.id).map((w: any) => w.text);
    return { name: c.name, rows };
  });
  expect(r).not.toBeNull();
  expect(r!.rows.join(' ')).toMatch(new RegExp(`${r!.name} spends all \\d+ shields? supporting its units, none to spare: with one shield less .* would be disbanded`));
});

test('SENTRY-IN-CITY-GARRISON: a sentry in our city ignores a rival garrison in its own city, not a foe in the open', async () => {
  const { g, p } = headless();
  const gg = g as any;
  const foe = g.civs.find((c) => c && c.id !== p && c.alive && !c.isBarbarian)!;
  const me = g.civs[p]!;
  for (const [a, b] of [[me, foe], [foe, me]]) {
    if (!a.met.includes(b.id)) a.met.push(b.id);
    if (!a.atWar.includes(b.id)) a.atWar.push(b.id);
  }
  const s0 = g.units.find((u) => u.civId === p)!;
  const s = gg.spawnUnit(p, 'settler', s0.x, s0.y);
  const f = gg.spawnUnit(foe.id, 'warrior', s0.x + 1, s0.y);
  for (const t of [gg.map.tiles[f.y][f.x], gg.map.tiles[s.y][s.x]]) t.visible[p] = true;
  const orig = gg.cityAt.bind(gg);
  let foeInCity = true;
  gg.cityAt = (x: number, y: number) =>
    x === s.x && y === s.y ? { civId: p, name: 'Pisae', x, y } : x === f.x && y === f.y ? (foeInCity ? { civId: foe.id, name: 'Athens', x, y } : null) : orig(x, y);
  s.orders = 'sentry';
  expect(gg.wakeSentriesNearEnemies(p).includes(s)).toBe(false);
  foeInCity = false;
  s.orders = 'sentry';
  s.knownFoes = [];
  expect(gg.wakeSentriesNearEnemies(p).includes(s)).toBe(true);
});

test('POISON-SIZE-WORDING: our own Agent says "shrinks to size N"', async () => {
  const { performSpyAction } = await import('../src/game/espionage');
  const { g, p } = headless();
  const gg = g as any;
  const foe = g.civs.find((c) => c && c.id !== p && c.alive && !c.isBarbarian)!;
  const city = g.cities.find((c) => c.civId === foe.id)!;
  city.size = 5;
  const agent = gg.spawnUnit(p, 'agent', city.x, city.y);
  const rng = gg.rng;
  rng.chance = () => false;
  const r = performSpyAction(agent, city, 'poison', g.civs[p]!, foe, rng, 0);
  expect(r.message).toMatch(new RegExp(`shrinks to size ${city.size}\\.$`));
});
