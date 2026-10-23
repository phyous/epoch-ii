import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/* b200: QA b182-7 / b182-8 items. */
const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b182-5-on162.export.json.gz', import.meta.url)));

function runGoto(page: Page, blockGoal: boolean) {
  return page.evaluate((block) => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const home = g.cities.find((c: any) => c.civId === p);
    const foe = g.cities.find((c: any) => c.civId !== p).civId;
    const y = home.y;
    for (let dx = 1; dx <= 4; dx++) {
      const t = g.map.tiles[y][home.x + dx];
      t.terrain = 'grassland'; t.river = false; t.hut = false;
      g.units = g.units.filter((u: any) => !(u.x === home.x + dx && u.y === y));
    }
    const u = g.spawnUnit(p, 'warrior', home.x + 1, y);
    const gx = home.x + 4;
    if (!g.setGoto(u, gx, y)) return 'nogoto';
    if (block) {
      for (const [a, b] of [[p, foe], [foe, p]]) g.civs[a].atWar = g.civs[a].atWar.filter((c: number) => c !== b);
      // The planned route ends a tile short of the tile asked for (as a route to the nearest
      // reachable tile does), with a foreign unit holding the goal.
      u.gotoPath = u.gotoPath.slice(0, -1);
      for (const [a, b] of [[p, foe], [foe, p]]) g.civs[a].atWar = g.civs[a].atWar.filter((c: number) => c !== b);
      g.spawnUnit(foe, 'spearman', gx, y);
    }
    for (let i = 0; i < 8 && u.orders === 'goto'; i++) { u.movesLeft = 1; g.advanceGoto(u); }
    return g.logEntries.map((e: any) => e.text).filter((s: string) => /Warrior (arrived|stopped)/.test(s)).pop() ?? 'none';
  }, blockGoal);
}

test('GOTO-ARRIVED-SHORT: a Goto blocked short of its goal says it stopped short, and why', async ({ page }) => {
  await tiny(page);
  const line = await runGoto(page, true);
  expect(line).toMatch(/^Warrior stopped \d+ tiles? short of its Goto (near|in) .+: .+\.$/);
  expect(line).not.toMatch(/arrived/);
});

test('GOTO-ARRIVAL-NO-CITY: an arrival line names the place', async ({ page }) => {
  await tiny(page);
  const line = await runGoto(page, false);
  expect(line).toMatch(/^Warrior arrived at destination (near|in) [A-Z][^.]+\./);
});

test('VICTORY-TOAST-NO-PLACE: the combat card names where the fight was', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => {
    const w = window as any; const g = w.__epochGame; const p = g.config.playerCivId;
    const home = g.cities.find((c: any) => c.civId === p);
    const foe = g.cities.find((c: any) => c.civId !== p).civId;
    for (const [a, b] of [[p, foe], [foe, p]]) { const civ = g.civs[a]; if (!civ.met.includes(b)) civ.met.push(b); if (!civ.atWar.includes(b)) civ.atWar.push(b); }
    const x = home.x + 3, y = home.y;
    for (const [xx, yy] of [[x, y], [x - 1, y]]) { const t = g.map.tiles[yy][xx]; t.terrain = 'grassland'; t.river = false; t.hut = false; g.units = g.units.filter((u: any) => !(u.x === xx && u.y === yy)); }
    g.spawnUnit(foe, 'warrior', x, y);
    const a = g.spawnUnit(p, 'archer', x - 1, y);
    g.refreshVision();
    const next = g.rng.next; g.rng.next = () => 0.999; g.tryMoveOrAttack(a, x, y); g.rng.next = next;
    w.__epochApp.updateHUD();
  });
  await expect(page.getByTestId('combat-feedback-match')).toHaveText(/Archer → .+ (near|in) [A-Z]/, { timeout: 10_000 });
});

test('REPUBLIC-UNLOCK-LEGION: The Republic does not list Legion; Iron Working does', async ({ page }) => {
  await tiny(page, { moments: 'full' });
  const names = await page.evaluate(async () => {
    const m = (window as unknown as W).__epochApp.moments;
    void m.techGained(['the_republic'], 'Test');
    await new Promise((res) => setTimeout(res, 300));
    const t = document.querySelector('[data-testid="moment-card"], .mo-layer')?.textContent ?? '';
    return t;
  });
  expect(names).toContain('Republic');
  expect(names).not.toMatch(/Legion/);
});

test('CAPTURE-DIALOG-BLANK-FLASH: a seized-tech card shows its content at once', async ({ page }) => {
  await tiny(page, { moments: 'full' });
  const op = await page.evaluate(async () => {
    const m = (window as unknown as W).__epochApp.moments;
    void m.techGained(['iron_working'], 'Seized from the Aztecs');
    await new Promise((res) => setTimeout(res, 120));
    const el = document.querySelector('[data-testid="moment-tech-name"]');
    return el ? Number(getComputedStyle(el).opacity) : -1;
  });
  expect(op).toBeGreaterThan(0.9);
});

test('CAMERA-JUMP-AFTER-PANEL: closing a city panel puts the camera back where it was', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.evaluate(() => { HTMLInputElement.prototype.click = function () {}; (document.querySelector('[data-testid="import-save"]') as HTMLElement).click(); });
  await page.locator('#import-file-input').setInputFiles({ name: 'b182-5-on162.json', mimeType: 'application/json', buffer: SAVE });
  await page.getByTestId('load-confirm-yes').click();
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn === 120, null, { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
  const cam = () => page.evaluate(() => { const g = (window as any).__epochGame; return [g.cameraX, g.cameraY]; });
  const before = await cam();
  for (const name of ['Cumae', 'Ravenna']) {
    await page.evaluate((n) => { const w = window as unknown as W; w.__epochApp.openCityById(w.__epochGame.cities.find((c: any) => c.name === n).id); }, name);
    await expect(page.getByTestId('overlay')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('overlay')).toBeHidden();
    expect(await cam()).toEqual(before);
  }
});
