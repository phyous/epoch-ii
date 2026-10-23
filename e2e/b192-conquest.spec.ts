import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/** b192 (conquest / elimination). Fixture: QA's b180-14-end (T235, Caesarea at 18,11, at war with the Mongols). */
const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b180-14-end.export.json.gz', import.meta.url)));

async function loadQa(page: Page): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'b180-14-end.export.json', mimeType: 'application/json', buffer: SAVE });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn === 235, null, { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
}


/** Leave only Romans (0) and one rival: every other civ loses its cities and units. */
async function onlyRival(page: Page): Promise<number> {
  return page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const rival = g.civs.find((c: any) => c && c.alive && c.id !== 0 && !c.isBarbarian && g.cities.some((x: any) => x.civId === c.id))!;
    const keep = new Set([0, rival.id]);
    for (const c of g.civs) if (c && !c.isBarbarian && !keep.has(c.id)) c.alive = false;
    g.cities = g.cities.filter((c: any) => keep.has(c.civId) || g.civs[c.civId]?.isBarbarian);
    g.units = g.units.filter((u: any) => keep.has(u.civId) || g.civs[u.civId]?.isBarbarian);
    return rival.id;
  });
}

test('CONQUEST-WIN-WHILE-ALIVE: no rival conquest while we still hold a city, even with a stale alive flag', async ({ page }) => {
  await loadQa(page);
  await onlyRival(page);
  const v = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    g.civs[0].alive = false; // stale: Caesarea is still ours
    g.evaluateVictory();
    return { v: g.victory, ours: g.cities.filter((c: any) => c.civId === 0).length };
  });
  expect(v.ours).toBeGreaterThan(0);
  expect(v.v).toBeNull();
});

test('CONQUEST-WIN-WHILE-ALIVE: a real conquest (we have no cities and no units) still ends the game', async ({ page }) => {
  await loadQa(page);
  const rid = await onlyRival(page);
  const v = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    g.cities = g.cities.filter((c: any) => c.civId !== 0);
    g.units = g.units.filter((u: any) => u.civId !== 0);
    g.evaluateVictory();
    return g.victory;
  });
  expect(v?.type).toBe('conquest');
  expect(v?.winnerCivId).toBe(rid);
});

/** Our last city falls inside End Turn, so the rival's conquest is decided mid-turn (QA T259→T260). */
async function fallInEndTurn(page: Page, rid: number, pres: boolean) {
  await page.evaluate(({ r, pres }) => {
    const w = window as unknown as W & { __epochPres?: boolean };
    if (pres) w.__epochPres = true;
    const g = w.__epochGame;
    const steps = g.endTurnSteps.bind(g);
    g.endTurnSteps = () => {
      const mine = g.cities.filter((x: any) => x.civId === 0);
      const u = g.spawnUnit(r, 'horseman', mine[0].x, mine[0].y);
      for (const c of mine) g.captureCity(c, u);
      g.units = g.units.filter((x: any) => x.civId !== 0);
      steps();
    };
  }, { r: rid, pres });
  await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
  await expect(page.getByTestId('defeat-screen')).toBeVisible({ timeout: 20000 });
}

test('ELIM-DATE-MISMATCH: a fall decided in End Turn has one date on the header, milestones and Hall of Fame', async ({ page }) => {
  await loadQa(page);
  const rid = await onlyRival(page);
  await fallInEndTurn(page, rid, false);
  // PLAYER-ELIM-RECORD (b193): the fall goes straight to Eliminated (no Continue Playing).
  await expect(page.getByTestId('btn-continue-playing')).toHaveCount(0);
  await expect(page.locator('[data-eliminated="1"]')).toBeVisible();
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    return { elim: g.playerEliminated, fin: [g.victory.final.turn, g.victory.final.year], turn: g.turn, year: g.year,
      ms: (g.milestones as any[]).filter((m) => m.turn >= 235).map((m) => [m.turn, m.year]) };
  });
  expect(r.fin).toEqual([r.turn, r.year]);
  expect([r.elim.turn, r.elim.year]).toEqual([r.turn, r.year]);
  for (const m of r.ms) expect(m).toEqual([r.turn, r.year]);
  const yr = await page.locator('.eg__hero .t-eyebrow').textContent();
  const y = /AD \d+/.exec(yr ?? '')![0];
  await expect(page.locator('.hof-current')).toContainText(`Defeated, ${y}`);
  await expect(page.getByTestId('eliminated-result')).toContainText(`in ${y} (turn ${r.turn})`);
});

test('ELIM-SCORE-MISMATCH: the Eliminated screen shows the stored score at once, matching its text and the Hall of Fame', async ({ page }) => {
  await loadQa(page);
  const rid = await onlyRival(page);
  await fallInEndTurn(page, rid, true);
  // PLAYER-ELIM-RECORD (b193): the fall goes straight to Eliminated (no Continue Playing).
  await expect(page.getByTestId('btn-continue-playing')).toHaveCount(0);
  await expect(page.locator('[data-eliminated="1"]')).toBeVisible();
  const f = await page.evaluate(() => (window as unknown as W).__epochGame.victory.final);
  const shown = await page.evaluate(() => [
    document.querySelector('[data-testid="end-final-score"]')?.textContent,
    document.querySelector('[data-testid="end-rating-pct"]')?.textContent,
  ]);
  expect(shown).toEqual([String(f.score), `${f.rating}%`]);
  await expect(page.getByTestId('eliminated-result')).toContainText(`final score of ${f.score}`);
  await expect(page.locator('.hof-current')).toContainText(String(f.score));
});

test('ODDS-VS-WRONG-UNIT: the odds name the defender Civ II would use (defence × HP × firepower) on a mixed stack', async ({ page }) => {
  await loadQa(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const me = g.units.find((u: any) => u.civId === 0 && g.getUnitType(u.typeId).attack > 0 && g.getUnitType(u.typeId).domain === 'land');
    const [x, y] = [me.x + 1, me.y];
    g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
    const tile = g.map.tiles[y][x]; tile.terrain = 'grassland'; tile.river = false;
    if (g.cities.some((c: any) => c.x === x && c.y === y)) return null;
    if (!g.playerCiv.atWar.includes(12)) g.playerCiv.atWar.push(12);
    me.movesLeft = 3; g.selectedUnitId = me.id;
    const add = (t: string, vet: boolean, hp?: number) => { const u = g.spawnUnit(12, t, x, y); u.veteran = vet; if (hp != null) u.hp = hp; u.fortified = false; return u; };
    const out: string[] = [];
    add('caravan', false); const cat = add('catapult', true);
    out.push(w.__epochApp.attackPreviewAt(x, y).label);
    const can = add('cannon', true);
    out.push(w.__epochApp.attackPreviewAt(x, y).label);
    can.hp = 2; cat.hp = 3; // badly hurt: the healthy Caravan now rates best (Civ II rule)
    out.push(w.__epochApp.attackPreviewAt(x, y).label);
    return out;
  });
  expect(r).toEqual(['vs veteran Catapult', 'vs veteran Cannon', 'vs Caravan']);
});
