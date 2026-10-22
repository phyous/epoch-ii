import { test, expect } from '@playwright/test';
import type { W } from './b176-helpers';

/** Smoke: the test-only `?scenario=arena` land-war fixture loads and plays. */
test('scenario=arena: two rivals at war, mixed armies, odds vary, a capture does not end the game', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=arena');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const rivals = g.civs.filter((c: any) => c.inGame && c.alive && !c.isBarbarian && c.id !== p);
    const e = rivals[0].id;
    const mine = g.units.filter((u: any) => u.civId === p);
    const theirs = g.units.filter((u: any) => u.civId === e);
    const types = new Set(g.units.map((u: any) => u.typeId));
    const ec = g.cities.filter((c: any) => c.civId === e);
    // Odds from every player field unit against every adjacent enemy tile.
    const odds = new Set<number>();
    for (const u of mine) for (const t of theirs) {
      if (Math.max(Math.abs(u.x - t.x), Math.abs(u.y - t.y)) !== 1) continue;
      const o = g.attackOdds(u, t.x, t.y);
      if (o && o.kind === 'fight') odds.add(Math.round(o.chance * 100));
    }
    // Capture the size-1 village: clear its garrison and walk in.
    const village = ec.find((c: any) => c.size === 1);
    for (const u of g.units.filter((u: any) => u.x === village.x && u.y === village.y)) g.removeUnit(u);
    const taker = mine.find((u: any) => u.typeId === 'swordsman');
    taker.x = village.x - 1; taker.y = village.y; taker.movesLeft = 3;
    g.captureCity(village, taker);
    const after = { owner: village.civId, destroyed: !g.cities.includes(village), rivalAlive: g.civs[e].alive, victory: g.victory ?? null };
    return {
      scenario: g.config.scenario, rivals: rivals.length, atWar: g.civs[p].atWar.includes(e),
      mine: mine.length, theirs: theirs.length, vets: g.units.filter((u: any) => u.veteran).length,
      types: [...types], walled: ec.filter((c: any) => c.buildings.includes('walls')).length,
      unwalled: ec.filter((c: any) => !c.buildings.includes('walls')).length, size1: !!village,
      odds: [...odds], after,
    };
  });
  expect(r.scenario).toBe('arena');
  expect(r.rivals).toBe(1);
  expect(r.atWar).toBe(true);
  expect(r.mine).toBeGreaterThanOrEqual(6);
  expect(r.theirs).toBeGreaterThanOrEqual(6);
  expect(r.vets).toBeGreaterThanOrEqual(3);
  for (const t of ['warrior', 'archer', 'spearman', 'horseman', 'swordsman', 'catapult']) expect(r.types).toContain(t);
  expect(r.walled).toBeGreaterThanOrEqual(1);
  expect(r.unwalled).toBeGreaterThanOrEqual(1);
  expect(r.size1).toBe(true);
  expect(r.odds.length).toBeGreaterThanOrEqual(3);
  expect(r.after.rivalAlive).toBe(true);
  expect(r.after.victory).toBeNull();
  // The game plays on: End Turn advances.
  const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
  await page.evaluate(() => (window as unknown as W).__epochGame.endTurn());
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(t0 + 1);
  expect(await page.evaluate(() => (window as unknown as W).__epochGame.victory ?? null)).toBeNull();
});

test('ARENA-URL-RESUME: after the arena starts, ?scenario=arena leaves the URL and a reload resumes the save', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=arena');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => new URL(page.url()).searchParams.get('scenario')).toBeNull();
  const id = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === p);
    const u = g.spawnUnit(p, 'warrior', c.x, c.y);
    g.saveToSlot('epoch-ii-named-arenareload');
    return u.id;
  });
  await page.reload();
  await page.getByTestId('btn-continue').click({ timeout: 15_000 });
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  const back = await page.evaluate((uid) => {
    const g = (window as unknown as W).__epochGame;
    return { arena: g.config.scenario, has: g.units.some((u: any) => u.id === uid) };
  }, id);
  expect(back).toEqual({ arena: 'arena', has: true });
});
