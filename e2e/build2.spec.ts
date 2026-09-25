import { test, expect, type Page } from '@playwright/test';

/**
 * Build 2 (Civ II military parity): keypad / arrow movement, Shift+arrow panning,
 * wake keeps spent moves spent, the espionage mission dialog (desktop and phone),
 * airlift between Airport cities, and the nuclear strike confirmation.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** Client coords of a map tile centre. */
async function tileClient(page: Page, x: number, y: number) {
  return page.evaluate(
    ([tx, ty]) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const r = w.__epochApp.renderer;
      const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
      const rect = r.canvas.getBoundingClientRect();
      return { x: rect.left + s.x, y: rect.top + s.y };
    },
    [x, y]
  );
}

/** A fresh player Rifleman on open grassland at (x, y), selected, camera on it. */
async function soloUnit(page: Page, x = 8, y = 9, type = 'rifleman') {
  return page.evaluate(
    ([ux, uy, t]) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      g.units = g.units.filter((u: any) => Math.max(Math.abs(u.x - (ux as number)), Math.abs(u.y - (uy as number))) > 2);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const tt = g.map.tiles[(uy as number) + dy]?.[(ux as number) + dx];
        if (tt) {
          tt.terrain = 'grassland';
          tt.road = false;
          tt.river = false;
        }
      }
      const u = g.spawnUnit(p, t, ux, uy);
      g.refreshVision();
      g.selectedUnitId = u.id;
      g.cameraX = ux;
      g.cameraY = uy;
      w.__epochApp.updateHUD();
      return u.id as number;
    },
    [x, y, type] as const
  );
}

const unitPos = (page: Page, id: number) =>
  page.evaluate((uid) => {
    const u = (window as unknown as W).__epochGame.units.find((x: any) => x.id === uid);
    return u ? { x: u.x, y: u.y, moves: u.movesLeft } : null;
  }, id);

test.describe('Build 2: Civ II keys and military dialogs', () => {
  test('keypad and arrow keys move the selected unit in 8 directions; Shift+arrows pan', async ({ page }) => {
    await tiny(page);
    const id = await soloUnit(page, 9, 9, 'armor');
    await page.getByTestId('play-screen').focus();
    // Iso map: keypad 8 / ArrowUp = up the screen = (-1,-1); 6 / ArrowRight = (+1,-1).
    await page.keyboard.press('Numpad8');
    expect(await unitPos(page, id)).toMatchObject({ x: 8, y: 8 });
    await page.keyboard.press('ArrowDown');
    expect(await unitPos(page, id)).toMatchObject({ x: 9, y: 9 });
    await page.keyboard.press('Numpad6');
    expect(await unitPos(page, id)).toMatchObject({ x: 10, y: 8 });
    // Fresh moves (and re-select: an exhausted unit hands the selection on), then the
    // diagonals by Home / End / PgUp / PgDn.
    await page.evaluate((uid) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.units.find((u: any) => u.id === uid).movesLeft = 3;
      g.selectedUnitId = uid;
      w.__epochApp.updateHUD();
    }, id);
    await page.getByTestId('play-screen').focus();
    await page.keyboard.press('Home');
    expect(await unitPos(page, id)).toMatchObject({ x: 9, y: 8 });
    await page.keyboard.press('PageDown');
    expect(await unitPos(page, id)).toMatchObject({ x: 10, y: 8 });
    await page.keyboard.press('End');
    expect(await unitPos(page, id)).toMatchObject({ x: 10, y: 9 });
    // Shift+arrow pans the camera and leaves the unit alone.
    const before = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return { cx: g.cameraX, cy: g.cameraY };
    });
    await page.keyboard.down('Shift');
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(400);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('Shift');
    const after = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return { cx: g.cameraX, cy: g.cameraY };
    });
    expect(Math.abs(after.cx - before.cx) + Math.abs(after.cy - before.cy)).toBeGreaterThan(0.2);
    expect(await unitPos(page, id)).toMatchObject({ x: 10, y: 9 });
  });

  test('fortify then wake does not give an exhausted unit its moves back', async ({ page }) => {
    await tiny(page);
    const id = await soloUnit(page, 9, 9, 'rifleman');
    await page.getByTestId('play-screen').focus();
    await page.keyboard.press('Numpad2');
    expect(await unitPos(page, id)).toMatchObject({ x: 10, y: 10, moves: 0 });
    await page.evaluate((uid) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = uid;
      w.__epochApp.updateHUD();
    }, id);
    await page.getByTestId('play-screen').focus();
    await page.keyboard.press('f');
    await page.evaluate((uid) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = uid;
      w.__epochApp.updateHUD();
    }, id);
    await page.getByTestId('play-screen').focus();
    await page.keyboard.press('u');
    const u = await page.evaluate((uid) => {
      const x = (window as unknown as W).__epochGame.units.find((v: any) => v.id === uid);
      return { moves: x.movesLeft, fortified: x.fortified, orders: x.orders };
    }, id);
    expect(u).toEqual({ moves: 0, fortified: false, orders: 'none' });
    // A unit fortified with its moves intact gets exactly those back on wake.
    const fresh = await soloUnit(page, 5, 11, 'rifleman');
    await page.getByTestId('play-screen').focus();
    await page.keyboard.press('f');
    expect((await unitPos(page, fresh))!.moves).toBe(0);
    await page.evaluate((uid) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = uid;
      w.__epochApp.updateHUD();
    }, fresh);
    await page.getByTestId('play-screen').focus();
    await page.keyboard.press('u');
    expect((await unitPos(page, fresh))!.moves).toBe(1);
  });

  /** A non-capital rival city (size 4, one advance we lack) with our spy next to it. */
  async function spyNextToCity(page: Page, type = 'agent') {
    return page.evaluate((t) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const e = g.cities.find((c: any) => c.civId !== p).civId;
      const ec = g.spawnCity(e, 13, 10, 4);
      ec.buildings = ec.buildings.filter((b: string) => b !== 'palace');
      g.civs[e].techs.push('monotheism', 'theology', 'astronomy');
      g.playerCiv.embassies = g.playerCiv.embassies.filter((c: number) => c !== e);
      g.playerCiv.gold = 5000;
      const x = ec.x - 1;
      const y = ec.y;
      g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
      const u = g.spawnUnit(p, t, x, y);
      g.refreshVision();
      g.selectedUnitId = u.id;
      g.cameraX = ec.x;
      g.cameraY = ec.y;
      w.__epochApp.updateHUD();
      return { id: u.id, cx: ec.x, cy: ec.y, cityId: ec.id, civ: ec.civId };
    }, type);
  }

  test('desktop: an Agent entering a foreign city gets the mission dialog with gold quotes', async ({ page }) => {
    await tiny(page);
    const s = await spyNextToCity(page, 'agent');
    // Walk in with the keypad (Numpad6 = +1,-1 … use a tap instead: click the city).
    const c = await tileClient(page, s.cx, s.cy);
    await page.mouse.click(c.x, c.y);
    const dlg = page.getByTestId('spy-dialog');
    await expect(dlg).toBeVisible();
    await expect(page.getByTestId('spy-mission-embassy')).toBeVisible();
    await expect(page.getByTestId('spy-mission-investigate')).toBeVisible();
    await expect(page.getByTestId('spy-mission-poison')).toBeVisible();
    await expect(page.getByTestId('spy-cost-incite')).toContainText(/\d+ gold/);
    // No truncation: the full mission name is visible.
    await expect(page.getByTestId('spy-mission-sabotage')).toContainText('Industrial Sabotage');
    // Agents pick the target: steal → tech list.
    await page.getByTestId('spy-mission-steal_tech').click();
    await expect(page.getByTestId('spy-tech-random')).toBeVisible();
    await page.getByTestId('spy-back').click();
    await page.getByTestId('spy-mission-embassy').click();
    await expect(dlg).toBeHidden();
    const res = await page.evaluate((civ) => {
      const g = (window as unknown as W).__epochGame;
      return g.playerCiv.embassies.includes(civ);
    }, s.civ);
    expect(res).toBe(true);
  });

  test('Keep moving closes the mission dialog and leaves the spy outside the city', async ({ page }) => {
    await tiny(page);
    const s = await spyNextToCity(page, 'envoy');
    const c = await tileClient(page, s.cx, s.cy);
    await page.mouse.click(c.x, c.y);
    await expect(page.getByTestId('spy-dialog')).toBeVisible();
    await page.getByTestId('spy-cancel').click();
    await expect(page.getByTestId('spy-dialog')).toBeHidden();
    expect(await unitPos(page, s.id)).toMatchObject({ x: s.cx - 1, y: s.cy, moves: 2 });
  });

  test('the mission button is disabled outside a foreign city (no stray menu)', async ({ page }) => {
    await tiny(page);
    await soloUnit(page, 9, 9, 'envoy');
    const btn = page.getByTestId('btn-spy-menu');
    await expect(btn).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('spy-dialog')).toHaveCount(0);
  });

  test('phone: the Envoy mission dialog fits the screen and lists prices', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await tiny(page);
    const s = await spyNextToCity(page, 'envoy');
    await page.evaluate(({ id, cx, cy }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const u = g.units.find((x: any) => x.id === id);
      g.tryMoveOrAttack(u, cx, cy);
      w.__epochApp.handlePendingArrival();
    }, s);
    const dlg = page.getByTestId('spy-dialog');
    await expect(dlg).toBeVisible();
    const box = await dlg.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(390);
    await expect(page.getByTestId('spy-cost-incite')).toContainText(/\d+ gold/);
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    expect(m.sw).toBeLessThanOrEqual(m.iw);
    await page.getByTestId('spy-mission-investigate').tap();
    await expect(page.getByTestId('spy-report')).toBeVisible();
    await ctx.close();
  });

  test('airlift: a land unit flies between Airport cities once per turn', async ({ page }) => {
    await tiny(page);
    const s = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p);
      if (!home.buildings.includes('airport')) home.buildings.push('airport');
      const far = g.spawnCity(p, home.x + 3, home.y + 3, 3);
      far.buildings.push('airport');
      const u = g.spawnUnit(p, 'rifleman', home.x, home.y);
      g.refreshVision();
      g.selectedUnitId = u.id;
      g.cameraX = home.x + 1.5;
      g.cameraY = home.y + 1.5;
      w.__epochApp.updateHUD();
      return { id: u.id, fx: far.x, fy: far.y };
    });
    await page.getByTestId('play-screen').focus();
    await page.keyboard.press('l');
    await expect(page.getByTestId('goto-hint')).toContainText(/Airlift/);
    const c = await tileClient(page, s.fx, s.fy);
    await page.mouse.click(c.x, c.y);
    expect(await unitPos(page, s.id)).toMatchObject({ x: s.fx, y: s.fy, moves: 0 });
    const again = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p);
      const u2 = g.spawnUnit(p, 'rifleman', home.x, home.y);
      return g.airliftInfo(u2).ok;
    });
    expect(again).toBe(false);
  });

  test('nuclear strike asks for confirmation before launching', async ({ page }) => {
    await tiny(page);
    const s = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ec = g.cities.find((c: any) => c.civId !== p);
      ec.size = 8;
      const x = ec.x - 3;
      const y = ec.y;
      const n = g.spawnUnit(p, 'nuclear_msl', x, y);
      g.refreshVision();
      g.selectedUnitId = n.id;
      g.cameraX = ec.x - 1.5;
      g.cameraY = ec.y;
      w.__epochApp.updateHUD();
      return { id: n.id, cx: ec.x, cy: ec.y, cityId: ec.id };
    });
    const c = await tileClient(page, s.cx, s.cy);
    await page.mouse.click(c.x, c.y);
    const dlg = page.getByTestId('nuke-confirm');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText(/condemns/);
    // Cancel: nothing happens.
    await page.getByTestId('nuke-confirm-no').click();
    await expect(dlg).toBeHidden();
    expect(await unitPos(page, s.id)).not.toBeNull();
    await page.mouse.click(c.x, c.y);
    await page.getByTestId('nuke-confirm-yes').click();
    const after = await page.evaluate(({ id, cityId }) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === cityId);
      return { missile: g.units.some((u: any) => u.id === id), size: city?.size ?? 0 };
    }, s);
    expect(after.missile).toBe(false);
    expect(after.size).toBe(4);
  });
});
