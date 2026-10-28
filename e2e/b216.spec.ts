import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
import { tiny, type W } from './b176-helpers';

/**
 * b216 (QA PR #181 recheck, b183-29b): the Far Star card survives a look at the Hall of Fame
 * (FARSTAR-HOF-CLOSES-CARD), a replayed ending is not a "New entry" (HOF-NEW-ENTRY-ON-REPLAY),
 * one name per era (ERA-NAME-MISMATCH), the scored pollution count is own land in the city
 * radius and says so (POLLUTION-COUNT-UNCLEAR), and the AI never builds a unit its city
 * cannot support (BUILD-DISBAND-LOOP).
 */
const PRE = () => readFileSync('e2e/fixtures/b183-pre782.export.json.gz');
const T531 = () => readFileSync('e2e/fixtures/b183-29b-t531.export.json.gz');

async function endTurn(page: Page): Promise<void> {
  const t = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp; const g = a.game;
    document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
    a.hideOverlay?.();
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'barracks';
    g.playerProductionIdleQueue = []; g.pendingPrompts = [];
    a.productionPickerGate = false; a.sciencePickerGate = false;
    a.doEndTurn();
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn), { timeout: 60_000 }).toBe(t + 1);
}

test('FARSTAR-HOF-CLOSES-CARD: closing the Hall of Fame from the Far Star card brings the card back', async ({ page }) => {
  await loadExport(page, PRE(), 781);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp; const g = a.game;
    a.hideOverlay?.();
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'barracks';
    a.productionPickerGate = false; a.sciencePickerGate = false;
    a.doEndTurn();
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn), { timeout: 30_000 }).toBe(782);
  const card = page.getByTestId('space-arrival-card');
  await expect(card).toBeAttached({ timeout: 30_000 });
  await page.evaluate(() => { document.querySelectorAll('.menu-deferred').forEach((e) => e.classList.remove('menu-deferred')); (document.querySelector('[data-testid="space-arrival-card-hall"]') as HTMLElement).click(); });
  await expect(page.getByTestId('hof-modal')).toBeVisible();
  await page.evaluate(() => (document.querySelector('[data-testid="btn-modal-close"]') as HTMLElement).click());
  await expect(page.getByTestId('hof-modal')).toHaveCount(0);
  await expect(card).toBeAttached();
  await expect(page.getByTestId('space-arrival-card-keep')).toBeVisible();
  await page.evaluate(() => (document.querySelector('[data-testid="space-arrival-card-keep"]') as HTMLElement).click());
  await expect(card).toHaveCount(0);
});

test('HOF-NEW-ENTRY-ON-REPLAY: the same result ending again is not a "New entry"', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showRetire());
  await page.getByTestId('retire-yes').click();
  await expect(page.getByTestId('hof-new')).toContainText('New entry');
  // Drawn again for the same ending, it is still this game's new entry.
  await page.evaluate(() => (window as unknown as W).__epochApp.showEndScreen());
  await expect(page.getByTestId('hof-new')).toContainText('New entry');
  // Replay the same ending in a fresh game (an identical row is already stored): no row is added.
  await page.reload();
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.showRetire());
  await page.getByTestId('retire-yes').click();
  await expect(page.getByTestId('hof-new')).toBeVisible();
  await expect(page.getByTestId('hof-new')).not.toContainText('New entry');
  await expect(page.getByTestId('hof-new')).toContainText('This game');
  const rows = await page.evaluate(() => JSON.parse(localStorage.getItem('epoch2.hallOfFame.v1') ?? '[]').length);
  expect(rows).toBe(1);
});

test('ERA-NAME-MISMATCH: the discovery card names the era as the era card does ("… Age")', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as W).__epochMoments = 'full';
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    w.__epochApp.moments.reset();
    const g = w.__epochGame; const a = w.__epochApp; const pid = g.config.playerCivId;
    if (!g.cities.some((c: any) => c.civId === pid)) g.foundCity(g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler));
    for (const c of g.cities) if (c.civId === pid) c.production = 'warrior';
    g.playerProductionIdleQueue = []; g.pendingPrompts = []; g.pendingDiplomacy = [];
    a.productionPickerGate = false; a.sciencePickerGate = false; a.hideOverlay(); a.screen = 'playing'; g.screen = 'playing';
    const civ = g.playerCiv;
    civ.techs = ['alphabet', 'ceremonial_burial', 'masonry', 'horseback_riding', 'pottery']; civ.researchGoal = null; civ.researching = 'bronze_working';
    civ.researchProgress = g.researchCost(civ, 'bronze_working') + 5;
    a.doEndTurn();
  });
  await expect(page.getByTestId('moment-tech')).toBeVisible();
  const era = (await page.locator('.mo-era').first().textContent()) ?? '';
  expect(era).toMatch(/^Ancient Age · /);
  expect(era).not.toMatch(/\bera\b/);
});

test('POLLUTION-COUNT-UNCLEAR: only polluted tiles in the 21-tile city radius are scored, and the labels say whose', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame; const pid = g.config.playerCivId;
    for (const row of g.map.tiles) for (const t of row) t.pollution = false;
    const mine = g.cities.filter((c: any) => c.civId === pid);
    const c = mine[0];
    const at = (x: number, y: number) => g.map.tiles[y]?.[((x % g.map.width) + g.map.width) % g.map.width];
    // A 5×5 corner is outside Civ II's city radius (unless another of our cities covers it).
    const covered = (x: number, y: number) => mine.some((o: any) => { const dx = Math.abs(o.x - x), dy = Math.abs(o.y - y); return dx <= 2 && dy <= 2 && !(dx === 2 && dy === 2); });
    const corner = [[2, 2], [-2, 2], [2, -2], [-2, -2]].map(([dx, dy]) => [c.x + dx, c.y + dy]).find(([x, y]) => at(x, y) && !covered(x, y))!;
    at(corner[0], corner[1]).pollution = true;
    const cornerCount = g.scoreContext().pollutedTiles(pid);
    at(c.x + 1, c.y).pollution = true;
    const inside = g.scoreContext().pollutedTiles(pid);
    const a = (window as unknown as W).__epochApp; a.updateHUD();
    return { cornerCount, inside, hud: document.querySelector('[data-testid="hud-warming"]')?.getAttribute('title') ?? '' };
  });
  expect(r.cornerCount).toBe(0);
  expect(r.inside).toBe(1);
  expect(r.hud).toMatch(/2 polluted tiles in the world, 1 on your cities' land/);
  await page.evaluate(() => (window as unknown as W).__epochApp.showRetire());
  await page.getByTestId('retire-yes').click();
  await expect(page.getByTestId('overlay')).toContainText("1 polluted tile in your cities' land × -10");
});

test('BUILD-DISBAND-LOOP: AI cities do not build a unit their shields cannot support (b183-29b, T531)', async ({ page }) => {
  test.setTimeout(240_000);
  await loadExport(page, T531(), 531);
  const bad: string[] = [];
  for (let i = 0; i < 4; i++) {
    await endTurn(page);
    bad.push(...(await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame; const pid = g.config.playerCivId;
      const out: string[] = [];
      for (const c of g.cities) {
        if (c.civId === pid || g.civs[c.civId]?.isBarbarian || !c.production) continue;
        let ut: any = null;
        try { ut = g.getUnitType(c.production); } catch { ut = null; }
        if (!ut || ut.id !== c.production) continue;
        // Undefended cities still raise their defender (the last defender goes last).
        const defended = g.units.some((u: any) => u.civId === c.civId && u.x === c.x && u.y === c.y && g.getUnitType(u.typeId).defense > 0 && !g.getUnitType(u.typeId).settler);
        if (!defended && ut.role === 'military') continue;
        const s = g.upkeepShortfallIfCompleted(c, c.production);
        // The new unit, a military unit or a crew would be disbanded for support.
        const lost = s?.units.filter((u: any) => u === s.ghost || g.getUnitType(u.typeId).role === 'military' || g.getUnitType(u.typeId).settler) ?? [];
        if (lost.length) out.push(`T${g.turn} ${c.name}: ${c.production} (loses ${lost.map((u: any) => u.typeId).join(',')})`);
      }
      return out;
    })));
  }
  expect(bad).toEqual([]);
});
