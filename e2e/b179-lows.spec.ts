import { test, expect } from '@playwright/test';
import { tiny } from './b176-helpers';

test('ATTACK-CARD-SKIPPED: two of our attacks in one go each get their combat card', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => {
    const w = window as any;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const home = g.cities.find((c: any) => c.civId === p);
    const foe = g.cities.find((c: any) => c.civId !== p).civId;
    if (!g.playerCiv.met.includes(foe)) g.playerCiv.met.push(foe);
    if (!g.civs[foe].met.includes(p)) g.civs[foe].met.push(p);
    if (!g.playerCiv.atWar.includes(foe)) g.playerCiv.atWar.push(foe);
    if (!g.civs[foe].atWar.includes(p)) g.civs[foe].atWar.push(p);
    const x = home.x + 3;
    const y = home.y;
    for (const [xx, yy] of [[x, y], [x - 1, y], [x - 1, y + 1]]) {
      const t = g.map.tiles[yy][xx];
      t.terrain = 'grassland'; t.river = false; t.improvement = null; t.hut = false;
      g.units = g.units.filter((u: any) => !(u.x === xx && u.y === yy));
    }
    g.spawnUnit(foe, 'spearman', x, y);
    g.spawnUnit(foe, 'spearman', x, y);
    const archer = g.spawnUnit(p, 'archer', x - 1, y);
    const horse = g.spawnUnit(p, 'horseman', x - 1, y + 1);
    g.refreshVision();
    const seen: string[] = (w.__seenCards = []);
    const m = document.querySelector('[data-testid="combat-feedback-match"]')!;
    new MutationObserver(() => seen.push(m.textContent ?? '')).observe(m, { childList: true, characterData: true, subtree: true });
    const next = g.rng.next;
    g.rng.next = () => 0.999;
    g.tryMoveOrAttack(archer, x, y);
    g.tryMoveOrAttack(horse, x, y);
    g.rng.next = next;
    w.__epochApp.updateHUD();
  });
  await expect.poll(() => page.evaluate(() => [...new Set((window as any).__seenCards as string[])].map((s) => s.split(' → ')[0])), { timeout: 15_000 }).toEqual(['Archer', 'Horseman']);
});

test('SCENARIO-URL-RESTARTS: ?scenario=tiny leaves the URL after the first load', async ({ page }) => {
  await tiny(page);
  expect(new URL(page.url()).searchParams.get('scenario')).toBeNull();
});

test('GOTO-AFTER-RELOAD: a saved Goto is kept but does not move until the turn runs it', async ({ page }) => {
  await tiny(page);
  const before = await page.evaluate(() => {
    const g = (window as any).__epochGame;
    const p = g.config.playerCivId;
    const home = g.cities.find((c: any) => c.civId === p);
    const u = g.spawnUnit(p, 'warrior', home.x, home.y);
    for (let dx = 1; dx <= 4; dx++) {
      const t = g.map.tiles[home.y][home.x + dx];
      t.terrain = 'grassland'; t.hut = false;
    }
    g.setGoto(u, home.x + 4, home.y);
    u.movesLeft = 0;
    g.saveToSlot('epoch-ii-named-gotoreload');
    return { id: u.id, x: u.x, y: u.y, orders: u.orders };
  });
  expect(before.orders).toBe('goto');
  await page.reload();
  await page.getByTestId('btn-continue').click();
  await page.getByTestId('play-screen').waitFor();
  await page.waitForTimeout(1500);
  const after = await page.evaluate((id) => {
    const u = (window as any).__epochGame.units.find((x: any) => x.id === id);
    return u ? { id: u.id, x: u.x, y: u.y, orders: u.orders } : null;
  }, before.id);
  expect(after).toEqual(before);
});

test('TRIBUTE-RISK-UPFRONT: the herald of a tribute demand already says what refusing risks', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    (window as any).__epochPres = true;
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => (window as any).__epochApp.debugDiploEvent('demand-tribute'));
  await expect(page.getByTestId('herald')).toBeVisible();
  await expect(page.getByTestId('herald-risk')).toHaveText(/^\d+ gold · (refusing risks war \(about \d+%\)|their Senate bars war over it)/);
});

test('SENTRY-ADJACENT-CITY: a sentried unit next to an enemy city wakes for its garrison (Civ II), once', async ({ page }) => {
  await tiny(page);
  const out = await page.evaluate(() => {
    const g = (window as any).__epochGame; const p = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId !== p); const foe = c.civId;
    for (const [a, b] of [[p, foe], [foe, p]]) { const civ = g.civs[a]; if (!civ.met.includes(b)) civ.met.push(b); if (!civ.atWar.includes(b)) civ.atWar.push(b); }
    const t = g.map.tiles[c.y][c.x - 1]; t.terrain = 'grassland'; t.hut = false;
    g.units = g.units.filter((u: any) => !(u.x === c.x - 1 && u.y === c.y));
    if (!g.units.some((u: any) => u.x === c.x && u.y === c.y)) g.spawnUnit(foe, 'warrior', c.x, c.y);
    const s = g.spawnUnit(p, 'warrior', c.x - 1, c.y); s.orders = 'sentry';
    g.refreshVision();
    // The garrison was already known when we sentried.
    s.knownFoes = g.units.filter((u: any) => u.civId === foe).map((u: any) => u.id);
    const first = g.wakeSentriesNearEnemies(p).includes(s);
    s.orders = 'sentry';
    const again = g.wakeSentriesNearEnemies(p).includes(s);
    return { first, again };
  });
  expect(out).toEqual({ first: true, again: false });
});
