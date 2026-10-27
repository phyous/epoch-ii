import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { type W } from './b176-helpers';
import { loadExport } from './b204-helpers';

/** b211: palace Later click-through, palace peace wording, End turn chip race, … */

const B24 = () => readFileSync('e2e/fixtures/b183-24-end.export.json.gz');

test('END-TURN-CHIP-RACE: a resize after the HUD was rebuilt keeps the End turn chip of a unit turn', async ({ page }) => {
  await loadExport(page, B24(), 427);
  await page.keyboard.press('Escape');
  const st = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'warrior';
    g.playerProductionIdleQueue = [];
    const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'warrior');
    u.fortified = false; u.orders = null; u.movesLeft = 1;
    a.updateHUD();
    const chips = document.querySelectorAll('[data-testid="btn-endturn-anyway"]').length;
    return { chips, state: (document.querySelector('[data-testid="btn-endturn"]') as HTMLElement).dataset.state };
  });
  expect(st.state).toBe('unit');
  for (const w of [390, 1280, 390]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await expect(page.getByTestId('btn-endturn-anyway')).toBeVisible({ timeout: 1000 });
  }
});

test('PALACE-LATER-CLICKTHROUGH: a second tap on the palace Later spot just after it closed is not a map tap', async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { __epochMoments?: string }).__epochMoments = 'full'; });
  await loadExport(page, readFileSync('e2e/fixtures/b183-28-end.export.json.gz'), 500);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    a.hideOverlay?.();
    a.game.selectedUnitId = null;
    void a.moments.demo('palace');
  });
  const later = page.getByTestId('palace-later');
  await later.waitFor();
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    (window as any).__presses = 0;
    const po = a.pressOwnTile.bind(a);
    a.pressOwnTile = (...r: any[]) => { (window as any).__presses++; return po(...r); };
  });
  const b = (await later.boundingBox())!;
  await later.click();
  await page.waitForTimeout(700);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__presses)).toBe(0);
});

test('PALACE-PEACE-WORDING: the palace counts turns without war, and says so (no "turns of peace" with no treaty)', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-28-end.export.json.gz'), 500);
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    a.hideOverlay?.();
    a.game.presentation.palace.points = 0;
    a.showThroneRoom ? a.showThroneRoom() : null;
  });
  await page.locator('#game').focus();
  if (!(await page.getByTestId('throne-room').isVisible())) await page.keyboard.press('Shift+H');
  const room = page.getByTestId('throne-room');
  await expect(room).toBeVisible();
  await expect(room).toContainText('turns in a row without war');
  await expect(room).not.toContainText('turns of peace');
});

test('AI-POLLUTION-ISLANDS: AI crews work their own landmass and islands raise their own (b183-28: China\'s crews idled in Cumae)', async ({ page }) => {
  test.setTimeout(120_000);
  await loadExport(page, readFileSync('e2e/fixtures/b183-28-end.export.json.gz'), 500);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const W2 = g.map.width;
    const land = (x: number, y: number) => {
      // Flood fill over land (8 neighbours, wrapping east-west).
      const isL = (t: any) => !['ocean', 'deep_ocean', 'sea', 'lake'].includes(t.terrain);
      const seen = new Set<string>([`${x},${y}`]);
      const q = [[x, y]];
      while (q.length) {
        const [cx, cy] = q.pop()!;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          const nx = (cx + dx + W2) % W2, ny = cy + dy;
          const t = g.map.tiles[ny]?.[nx];
          if (t && isL(t) && !seen.has(`${nx},${ny}`)) { seen.add(`${nx},${ny}`); q.push([nx, ny]); }
        }
      }
      return seen;
    };
    const main = land(2, 12);
    for (let i = 0; i < 10; i++) g.endTurn();
    // Each Chinese landmass other than the mainland with 2+ polluted tiles in its cities' land.
    const out: string[] = [];
    const done = new Set<string>();
    for (const c of g.cities.filter((x: any) => x.civId === 2 && !main.has(`${x.x},${x.y}`))) {
      if (done.has(`${c.x},${c.y}`)) continue;
      const isl = land(c.x, c.y);
      for (const k of isl) done.add(k);
      const mates = g.cities.filter((x: any) => x.civId === 2 && isl.has(`${x.x},${x.y}`));
      const pol = new Set<string>();
      for (const m of mates) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
        const x = (m.x + dx + W2) % W2, y = m.y + dy;
        if (g.map.tiles[y]?.[x]?.pollution && isl.has(`${x},${y}`)) pol.add(`${x},${y}`);
      }
      if (pol.size < 2) continue;
      const crews = g.units.filter((u: any) => u.civId === 2 && g.getUnitType(u.typeId).settler && isl.has(`${u.x},${u.y}`)).length;
      const building = mates.filter((m: any) => m.production === 'engineers' || m.production === 'settler').length;
      out.push(`${mates.map((m: any) => m.name).join('/')}: ${pol.size} polluted, ${crews} crews, ${building} building`);
    }
    return out;
  });
  expect(r.length).toBeGreaterThan(0);
  for (const line of r) expect(line).not.toMatch(/ 0 crews, 0 building/);
});

test('SCIENCE-ZERO-WORDING: at 0% science Research says research stops, like the HUD; tax taking the share is told', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-28-end.export.json.gz'), 500);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); a.showTaxRates(); });
  const sci = page.getByTestId('tax-slider-sci');
  await sci.fill('0');
  await sci.dispatchEvent('change');
  await expect(page.getByText(/Tax rises to \d+%/).first()).toBeVisible();
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); a.screen = 'playing'; a.showTech(); });
  await expect(page.getByTestId('tech-zero-hint')).toContainText('Science is at 0%');
});
