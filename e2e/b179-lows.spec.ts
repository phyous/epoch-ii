import { test, expect } from '@playwright/test';
import { tiny } from './b176-helpers';

test('SAVENAME-TYPE-DROP: a key typed while the triple-click is still down is kept (b181-… not 181-…)', async ({ page }) => {
  await tiny(page);
  await page.getByTestId('btn-menu').first().click();
  await page.getByText('Save Game…').first().click();
  const input = page.getByTestId('save-name-input');
  await input.waitFor();
  await page.waitForTimeout(300);
  const b = (await input.boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + b.height / 2);
  for (let i = 1; i <= 2; i++) {
    await page.mouse.down({ clickCount: i });
    await page.mouse.up({ clickCount: i });
  }
  await page.mouse.down({ clickCount: 3 });
  await page.keyboard.type('b', { delay: 0 });
  await page.mouse.up({ clickCount: 3 });
  await page.keyboard.type('181-arena-3-end', { delay: 0 });
  await expect(input).toHaveValue('b181-arena-3-end');
});

test('SAVENAME-TYPE-DROP guard: a plain triple-click still selects the whole name, typing replaces it', async ({ page }) => {
  await tiny(page);
  await page.keyboard.press('Control+s');
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeFocused();
  await input.press('End');
  const b = (await input.boundingBox())!;
  await page.mouse.click(b.x + 40, b.y + b.height / 2, { clickCount: 3 });
  await page.keyboard.type('b181-arena-3-end', { delay: 0 });
  await expect(input).toHaveValue('b181-arena-3-end');
});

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
