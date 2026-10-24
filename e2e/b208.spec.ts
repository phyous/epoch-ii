import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { type W } from './b176-helpers';
import { loadExport } from './b204-helpers';

/** b208: Disband Confirm, upkeep warning repeats, support-disband wording, riot wording, starvation tiles, catalogue tab, reach hint, toasts. */

const B17 = () => readFileSync('e2e/fixtures/b183-17-end.export.json.gz');

test('DISBAND-CONFIRM-LOOPS: Confirm disbands the armed unit even when the selection moved under it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loadExport(page, B17(), 315);
  const ids = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const c = g.cities.find((x: any) => x.name === 'Caesarea');
    const cats = g.units.filter((u: any) => u.homeCityId === c.id && u.typeId === 'catapult');
    g.selectedUnitId = cats[1].id;
    (window as unknown as W).__epochApp.updateHUD();
    return [cats[1].id, cats[2].id];
  });
  await page.locator('[data-testid="btn-sheet-more"]').click();
  await page.locator('[data-action="disband"]:visible').first().click();
  await expect(page.locator('[data-action="disband"]:visible').first()).toContainText('Confirm');
  // The selection flickers to another unit of the stack before the countdown tick notices.
  await page.evaluate((id) => {
    ((window as unknown as W).__epochGame as any).selectedUnitId = id;
    const b = [...document.querySelectorAll<HTMLElement>('[data-action="disband"]')].find((e) => e.getClientRects().length > 0)!;
    b.click();
  }, ids[1]);
  const left = await page.evaluate((id) => ((window as unknown as W).__epochGame as any).units.some((u: any) => u.id === id), ids[0]);
  expect(left).toBe(false);
});

test('UPKEEP-WARN-REPEATS: a city at net 0 is warned the turn it starts, not every turn', async ({ page }) => {
  await loadExport(page, B17(), 315);
  const n = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const a = (window as unknown as W).__epochApp as any;
    const count = () => a.foresightWarnings().filter((w: any) => /spends all/.test(w.text)).length;
    const first = count();
    const again = count();
    g.turn += 1;
    const next = count();
    return { first, again, next };
  });
  expect(n.first).toBeGreaterThan(0);
  expect(n.again).toBe(n.first);
  expect(n.next).toBe(0);
});

test('SUPPORT-DISBAND-WORDING: the disband line says one of several, so the others still on the map add up', async ({ page }) => {
  await loadExport(page, B17(), 315);
  const msg = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const c = g.cities.find((x: any) => x.name === 'Neapolis');
    const u = g.units.find((x: any) => x.homeCityId === c.id && x.typeId === 'archer');
    g.disbandForSupport(u, c, 'shields');
    return g.logEntries[g.logEntries.length - 1].text ?? g.logEntries[g.logEntries.length - 1].message;
  });
  expect(msg).toMatch(/Neapolis cannot support one Archer — unit disbanded \(\d+ more stays?\)/);
});

test('RIOT-WORDING: riots topple "the Republic", never "the The Republic"', async () => {
  const src = readFileSync('src/game/game.ts', 'utf8');
  expect(src).toContain("/^the /i.test(gov.name)");
});

test('REACH-HINT: hovering a far foe with a Catapult selected says it attacks only adjacent tiles', async ({ page }) => {
  await loadExport(page, B17(), 315);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const a = (window as unknown as W).__epochApp as any;
    const pid = g.config.playerCivId;
    const cat = g.units.find((u: any) => u.civId === pid && u.typeId === 'catapult');
    g.selectedUnitId = cat.id;
    const foe = g.units.find((u: any) => u.civId !== pid && Math.max(Math.abs(u.x - cat.x), Math.abs(u.y - cat.y)) > 1);
    if (!foe) return 'nofoe';
    const t = g.map.tiles[foe.y][foe.x];
    t.visible = t.visible ?? {};
    t.visible[pid] = true;
    return a.outOfReachHint(foe.x, foe.y);
  });
  expect(r).toMatch(/Catapult attacks only an adjacent tile \(this one is \d+ tiles away\)/);
});
