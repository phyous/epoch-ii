import { test, expect, type Page } from '@playwright/test';
import * as fs from 'node:fs';

/**
 * Cheat-mode editors (A4 CHT-13…CHT-18, SAVE-04): Edit Unit (home city, HP, moves),
 * Edit City (rename, production, improvements), Edit King, Scenario Parameters, the
 * Map Editor (paint + drag + Save Map + Start on Premade World round-trip) and the
 * Rules Editor (override survives save/load; another game gets stock rules).
 *
 *   npx vite build && E2E_PORT=4235 npx playwright test -c e2e/pw.local.config.ts gaps2-editors.spec
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page, turns = 6): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate((n) => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    const g = w.__epochGame;
    for (let i = 0; i < n && !g.victory; i++) {
      const pc = g.config.playerCivId;
      g.config.playerCivId = -1;
      g.runAiCiv(pc);
      g.config.playerCivId = pc;
      g.endTurn();
    }
  }, turns);
  await reset(page);
}

async function reset(page: Page): Promise<void> {
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    const g = (window as unknown as W).__epochGame;
    document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
    a.closeDrawer?.();
    a.hideOverlay();
    a.hideTileInfo?.();
    a.hideTurnReport?.();
    a.hideProdToasts?.();
    a.sciencePickerGate = false;
    a.productionPickerGate = false;
    a.screen = 'playing';
    g.screen = 'playing';
    a.updateHUD();
  });
  await page.waitForTimeout(60);
}

async function menu(page: Page, id: string): Promise<void> {
  await page.getByTestId('btn-menu').click();
  await page.waitForTimeout(200);
  await page.getByTestId(`menu-${id}`).click();
  await page.waitForTimeout(200);
}

async function cheatsOn(page: Page): Promise<void> {
  await reset(page);
  await menu(page, 'cheatmode');
  await page.getByTestId('cheat-confirm-yes').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.config.cheated)).toBe(true);
}

/** Client point of the centre of tile (x, y) on the map canvas. */
async function tilePoint(page: Page, x: number, y: number): Promise<{ cx: number; cy: number }> {
  return page.evaluate(
    ([tx, ty]) => {
      const a = (window as unknown as W).__epochApp;
      const g = (window as unknown as W).__epochGame;
      const r = a.renderer;
      const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
      const rect = r.canvas.getBoundingClientRect();
      return { cx: rect.left + (s.x * rect.width) / r.viewW, cy: rect.top + (s.y * rect.height) / r.viewH };
    },
    [x, y]
  );
}

const G = <T>(page: Page, fn: (g: any, a: any) => T) =>
  page.evaluate(`(${fn.toString()})(window.__epochGame, window.__epochApp)`) as Promise<T>;

test.describe('gaps2 editors', () => {
  test('CHT-13 / CHT-14: Edit Unit (vet, HP, moves, home) and Edit City (rename, production, improvements)', async ({ page }) => {
    await boot(page);
    await cheatsOn(page);
    // Put a unit of ours on a city tile and select it (the cursor tile).
    const setup = await G(page, (g) => {
      const pc = g.config.playerCivId;
      const mine = g.cities.filter((c: any) => c.civId === pc);
      const cap = mine[0];
      g.cities.forEach((c: any) => c.civId === pc && c.buildings.push('granary'));
      const u = g.spawnUnit(pc, 'legion', cap.x, cap.y);
      u.hp = 3;
      g.selectedUnitId = u.id;
      return { uid: u.id, cities: mine.map((c: any) => c.id), cap: cap.id };
    });
    await menu(page, 'cheat-unitedit');
    await expect(page.getByTestId('cheat-modal')).toBeVisible();
    await page.selectOption('[data-testid="cheat-edit-unit"]', String(setup.uid));
    await page.getByTestId('cheat-unit-edit-vet').check();
    await page.getByTestId('cheat-unit-hp').fill('7');
    await page.getByTestId('cheat-unit-mv').fill('2');
    await page.selectOption('[data-testid="cheat-unit-home"]', '');
    await page.getByTestId('cheat-unit-apply').click();
    let u = await G(page, (g) => g.units.find((x: any) => x.id === g.selectedUnitId));
    expect(u.veteran).toBe(1);
    expect(u.hp).toBe(7);
    expect(u.movesLeft).toBe(2);
    expect(u.homeCityId).toBeNull();
    await page.selectOption('[data-testid="cheat-unit-home"]', String(setup.cap));
    await page.getByTestId('cheat-unit-apply').click();
    u = await G(page, (g) => g.units.find((x: any) => x.id === g.selectedUnitId));
    expect(u.homeCityId).toBe(setup.cap);

    // Edit City in the same panel.
    await page.selectOption('[data-testid="cheat-city-id"]', String(setup.cap));
    await page.getByTestId('cheat-city-name').fill('Editopolis');
    await page.getByTestId('cheat-city-rename').click();
    await page.selectOption('[data-testid="cheat-city-prod"]', 'colossus');
    await page.getByTestId('cheat-city-shields').fill('55');
    await page.getByTestId('cheat-city-prod-set').click();
    await page.selectOption('[data-testid="cheat-city-bld"]', 'library');
    await page.getByTestId('cheat-city-add').click();
    await page.selectOption('[data-testid="cheat-city-rm-bld"]', 'granary');
    await page.getByTestId('cheat-city-remove').click();
    await page.getByTestId('cheat-city-size').fill('9');
    await page.getByTestId('cheat-city-apply').click();
    const c = await G(page, (g) => g.cities.find((x: any) => x.name === 'Editopolis'));
    expect(c).toBeTruthy();
    expect(c.production).toBe('colossus');
    expect(c.shields).toBe(55);
    expect(c.buildings).toContain('library');
    expect(c.buildings).not.toContain('granary');
    expect(c.size).toBe(9);
    // The probe's legacy buttons still work.
    await page.getByTestId('cheat-unit-vet-toggle').click();
    await expect(page.getByTestId('cheat-modal')).toBeVisible();
  });

  test('CHT-15 Edit King: leader, treasury, reputation, attitude, vendetta', async ({ page }) => {
    await boot(page);
    await cheatsOn(page);
    const ai = await G(page, (g) => g.civs.find((c: any) => c.inGame && c.alive && !c.isBarbarian && c.id !== g.config.playerCivId).id);
    await menu(page, 'cheat-king');
    await expect(page.getByTestId('edit-king')).toBeVisible();
    await page.selectOption('[data-testid="king-civ"]', String(ai));
    await page.getByTestId('king-leader').fill('Hatshepsut the Editor');
    await page.getByTestId('king-gold').fill('777');
    await page.getByTestId('king-rep').fill('20');
    await page.getByTestId('king-att-0').fill('-60');
    await page.getByTestId('king-vend-0').check();
    await page.getByTestId('king-apply').click();
    const r = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      return { leader: g.leaderOf(id), gold: g.civs[id].gold, rep: g.diplo.reputation[id], att: g.civs[id].attitudes[0], vend: g.diplo.vendetta?.[`${id}>0`] > g.turn };
    }, ai);
    expect(r).toEqual({ leader: 'Hatshepsut the Editor', gold: 777, rep: 20, att: -60, vend: true });
    await expect(page.getByTestId('king-leader')).toHaveValue('Hatshepsut the Editor');
  });

  test('CHT-16 Scenario Parameters: stored, honoured, villages wiped', async ({ page }) => {
    await boot(page, 2);
    await cheatsOn(page);
    await menu(page, 'cheat-scenario');
    await expect(page.getByTestId('scenario-params')).toBeVisible();
    await page.getByTestId('scn-name').fill('Bronze Age Test');
    await page.getByTestId('scn-maxturns').fill('5');
    await page.getByTestId('scn-research').fill('150');
    await page.getByTestId('scn-space').uncheck();
    await page.getByTestId('scn-apply').click();
    const cfg = await G(page, (g) => ({ sp: g.config.scenarioParams, bl: !!g.config.rules?.bloodlust }));
    expect(cfg.sp).toEqual({ name: 'Bronze Age Test', maxTurns: 5, researchPct: 150 });
    expect(cfg.bl).toBe(true);
    await page.getByTestId('scn-huts-wipe').click();
    await expect(page.getByTestId('scn-huts')).toContainText('0 on the map');
    // The turn limit ends the game.
    const v = await G(page, (g) => {
      for (let i = 0; i < 6 && !g.victory; i++) g.endTurn();
      return { turn: g.turn, type: g.victory?.type ?? null };
    });
    expect(v.type).toBe('score');
    expect(v.turn).toBeLessThanOrEqual(6);
  });

  test('CHT-17 / SAVE-04 Map Editor: paint, drag, Save Map, Start on Premade World round-trip', async ({ page }) => {
    await boot(page, 1);
    await cheatsOn(page);
    await menu(page, 'cheat-mapedit');
    await expect(page.getByTestId('map-editor')).toBeVisible();
    await page.getByTestId('med-reveal').click();
    // Target: two land tiles near the camera, clear of cities.
    const tgt = await G(page, (g) => {
      const cx = Math.round(g.cameraX);
      const cy = Math.round(g.cameraY);
      const ok = (x: number, y: number) => !g.cities.some((c: any) => Math.abs(c.x - x) <= 1 && Math.abs(c.y - y) <= 1);
      for (let r = 0; r < 6; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        const x = cx + dx + 2;
        const y = cy + dy - 2;
        if (ok(x, y) && ok(x + 1, y)) return { x, y };
      }
      return { x: cx + 2, y: cy - 2 };
    });
    await page.getByTestId('med-tool-terrain').click();
    await page.selectOption('[data-testid="med-value"]', 'mountains');
    const p1 = await tilePoint(page, tgt.x, tgt.y);
    await page.mouse.click(p1.cx, p1.cy);
    await expect.poll(() => page.evaluate(([x, y]) => (window as unknown as W).__epochGame.map.tiles[y][x].terrain, [tgt.x, tgt.y])).toBe('mountains');
    await expect(page.getByTestId('med-status')).toContainText('Mountains');
    // The click painted, it did not select or move a unit / open anything.
    expect(await page.evaluate(() => document.querySelector('[data-testid="overlay"]')?.classList.contains('hidden'))).toBe(true);
    // Drag with a 3×3 desert brush.
    await page.getByTestId('med-size-3').click();
    await page.selectOption('[data-testid="med-value"]', 'desert');
    const a = await tilePoint(page, tgt.x, tgt.y + 4);
    const b = await tilePoint(page, tgt.x + 3, tgt.y + 4);
    await page.mouse.move(a.cx, a.cy);
    await page.mouse.down();
    await page.mouse.move((a.cx + b.cx) / 2, (a.cy + b.cy) / 2, { steps: 4 });
    await page.mouse.move(b.cx, b.cy, { steps: 4 });
    await page.mouse.up();
    const desert = await page.evaluate(([x, y]) => {
      const g = (window as unknown as W).__epochGame;
      let n = 0;
      for (let dx = -1; dx <= 4; dx++) if (g.map.tiles[y][(x + dx + g.map.width) % g.map.width].terrain === 'desert') n++;
      return n;
    }, [tgt.x, tgt.y + 4]);
    expect(desert).toBeGreaterThanOrEqual(4);
    // Resource + river brushes.
    await page.getByTestId('med-size-1').click();
    await page.getByTestId('med-tool-special').click();
    await page.selectOption('[data-testid="med-value"]', 'gold');
    await page.mouse.click(p1.cx, p1.cy);
    expect(await page.evaluate(([x, y]) => (window as unknown as W).__epochGame.map.tiles[y][x].special, [tgt.x, tgt.y])).toBe('gold');

    // Save Map downloads a world file.
    const dl = page.waitForEvent('download');
    await page.getByTestId('med-save').click();
    const file = await (await dl).path();
    const world = JSON.parse(fs.readFileSync(file!, 'utf8'));
    expect(world.kind).toBe('epoch-world');
    await page.getByTestId('med-done').click();
    await expect(page.getByTestId('map-editor')).toHaveCount(0);

    // The Game menu offers the same file as "Save Map…".
    await page.getByTestId('btn-menu').click();
    await expect(page.getByTestId('menu-savemap')).toContainText('Save Map');
    await page.keyboard.press('Escape');

    // Reload it: Title ▸ Start on Premade World ▸ New Game on that terrain.
    await page.evaluate(() => (window as unknown as W).__epochApp.showTitle());
    await expect(page.getByTestId('btn-premade')).toBeVisible();
    await page.getByTestId('btn-premade').click();
    await page.locator('[data-testid="world-file-input"]').setInputFiles({ name: 'edited.json', mimeType: 'application/json', buffer: fs.readFileSync(file!) });
    await expect(page.getByTestId('ng-premade')).toBeVisible();
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const t = await page.evaluate(([x, y]) => {
      const g = (window as unknown as W).__epochGame;
      return { ter: g.map.tiles[y][x].terrain, sp: g.map.tiles[y][x].special, cheated: !!g.config.cheated };
    }, [tgt.x, tgt.y]);
    expect(t.ter).toBe('mountains');
    expect(t.sp).toBe('gold');
    expect(t.cheated).toBe(false);
  });

  test('CHT-18 Rules Editor: unit stat change persists across save/load, not into other games', async ({ page }) => {
    await boot(page, 1);
    await cheatsOn(page);
    const base = await G(page, (g) => g.getUnitType('warrior').attack);
    await menu(page, 'cheat-rules');
    await expect(page.getByTestId('rules-editor')).toBeVisible();
    await page.getByTestId('rules-filter').fill('warr');
    await page.getByTestId('rules-u-warrior-attack').fill('6');
    await page.getByTestId('rules-u-warrior-attack').press('Tab');
    await expect(page.getByTestId('rules-count')).toContainText('1 change');
    await page.getByTestId('rules-tab-buildings').click();
    await page.getByTestId('rules-b-granary-cost').fill('11');
    await page.getByTestId('rules-b-granary-cost').press('Tab');
    await expect(page.getByTestId('rules-count')).toContainText('2 changes');
    expect(await G(page, (g) => [g.getUnitType('warrior').attack, g.config.cheated])).toEqual([6, true]);
    // Save, start another game (stock rules), load the save (edited rules back).
    expect(await G(page, (g) => g.saveToSlot('epoch-ii-slot-editors').ok)).toBe(true);
    await page.evaluate(() => (window as unknown as W).__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 1, seed: 9 }));
    expect(await G(page, (g) => g.getUnitType('warrior').attack)).toBe(base);
    const loaded = await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      return a.loadFromSlot('epoch-ii-slot-editors');
    });
    expect(loaded).toBe(true);
    const r = await G(page, (g) => ({ att: g.getUnitType('warrior').attack, ov: g.config.ruleOverrides }));
    expect(r.att).toBe(6);
    expect(r.ov.units.warrior.attack).toBe(6);
    expect(r.ov.buildings.granary.cost).toBe(11);
  });

  test('phone: map editor palette paints with a tap', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await boot(page, 1);
    await cheatsOn(page);
    await menu(page, 'cheat-mapedit');
    await expect(page.getByTestId('map-editor')).toBeVisible();
    const box = (await page.getByTestId('map-editor').boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(390);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    await page.getByTestId('med-tool-terrain').click();
    await page.selectOption('[data-testid="med-value"]', 'glacier');
    // A tile in the upper part of the map (above the palette).
    const pt = { cx: 195, cy: Math.max(120, box.y / 2) };
    const tile = await page.evaluate(([x, y]) => (window as unknown as W).__epochApp.tileFromClient(x, y), [pt.cx, pt.cy]);
    await page.touchscreen.tap(pt.cx, pt.cy);
    await expect.poll(() => page.evaluate(([x, y]) => (window as unknown as W).__epochGame.map.tiles[y][x].terrain, [tile.x, tile.y])).toBe('glacier');
    await ctx.close();
  });
});
