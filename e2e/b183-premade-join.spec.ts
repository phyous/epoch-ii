import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { BARBARIAN_CIV_ID } from '../src/game/types';
import { prefs, OLD_BODIES } from './save-storage-fixture';

/** b183 JOIN-TOAST-SHORT: the Join City confirmation stays up well past the 1.8s default. */
type W = any;
async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`JOIN-TOAST-SHORT ${vp.width}: "grows to size" stays readable for 3.5s after Join City`, async ({ page }) => {
    await page.setViewportSize(vp);
    await tiny(page);
    const name = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      g.units = g.units.filter((u: any) => u.civId !== p || u.x !== c.x || u.y !== c.y);
      const s = g.spawnUnit(p, 'settler', c.x, c.y);
      s.homeCityId = c.id;
      g.selectedUnitId = s.id;
      w.__epochApp.hideOverlay?.();
      w.__epochApp.updateHUD();
      w.__epochApp.focusPlayShell?.();
      return c.name as string;
    });
    await page.keyboard.press('j');
    const toast = page.getByTestId('ui-toast');
    await expect(toast).toContainText(`${name} grows to size`);
    await page.waitForTimeout(3500);
    await expect(toast).toBeVisible();
    await expect(toast).toContainText(`${name} grows to size`);
  });
}


/**
 * b183 SAVE-STORAGE-RACE: the background save migration finishing while Save/Load is open
 * used to rebuild the whole screen, so the storage bar (and every button) a reader just
 * found was swapped out from under them (save-storage-full:73 flaking 4/10). It now updates
 * the open screen in place.
 */
test('SAVE-STORAGE-RACE 390: migration finishing under an open Save/Load keeps its nodes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prefs(page);
  await page.addInitScript(({ bodies }) => {
    if (sessionStorage.getItem('b183-race')) return;
    sessionStorage.setItem('b183-race', '1');
    const idx: Record<string, unknown> = {};
    const now = Date.now();
    bodies.forEach((body: string, i: number) => {
      const key = `epoch-ii-named-${now - (i + 1) * 86_400_000}`;
      localStorage.setItem(key, body);
      idx[key] = { key, kind: 'named', civId: 0, civName: 'Romans', leader: 'Caesar', turn: 421, year: 1920, mapSize: 'classic_normal', date: now - (i + 1) * 86_400_000, size: body.length, name: `Old ${i}` };
    });
    localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
  }, { bodies: [...OLD_BODIES, ...OLD_BODIES, ...OLD_BODIES].slice(0, 12) });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  const pending = await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.showSaves();
    (document.querySelector('[data-testid="save-storage"]') as any).__b183 = 1;
    (document.querySelector('[data-testid="saves-modal"]') as any).__b183 = 1;
    return w.__epochSaveStore.migrationPending();
  });
  expect(pending, 'migration still running when Save/Load opened').toBe(true);
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochSaveStore.migrationPending()), { timeout: 120_000 }).toBe(false);
  await page.waitForTimeout(300);
  const same = await page.evaluate(() => ({
    bar: (document.querySelector('[data-testid="save-storage"]') as any)?.__b183 ?? 0,
    modal: (document.querySelector('[data-testid="saves-modal"]') as any)?.__b183 ?? 0,
  }));
  expect(same).toEqual({ bar: 1, modal: 1 });
  await expect(page.getByTestId('save-storage-text')).toHaveText(/^\d+(\.\d{1,2})? \/ 5 MB$/);
});


/** b183 SENTRY-WAKE-COORDS: the wake line names a nearby city, like the death toasts. */
test('SENTRY-WAKE-COORDS: a woken sentry says "spotted near <city>", never raw (x,y)', () => {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  const p = g.config.playerCivId;
  const c = g.cities.find((x) => x.civId === p)!;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const t = g.map.tiles[c.y + dy]?.[c.x + dx];
    if (t) Object.assign(t, { terrain: 'grassland', hut: false });
  }
  g.units = g.units.filter((u) => Math.max(Math.abs(u.x - c.x), Math.abs(u.y - c.y)) > 4);
  const s = g.spawnUnit(p, 'warrior', c.x, c.y)!;
  s.orders = 'sentry';
  const foe = g.spawnUnit(BARBARIAN_CIV_ID, 'warrior', c.x + 2, c.y)!;
  const woken = g.wakeSentriesNearEnemies(p);
  expect(woken.map((u) => u.id)).toContain(s.id);
  const line = g.logEntries.map((e) => e.text).find((t) => t.includes(' wakes: '))!;
  expect(line).toContain(`spotted near ${c.name}`);
  expect(line).not.toContain(`(${foe.x},${foe.y})`);
});
