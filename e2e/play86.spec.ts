import { test, expect, type Page } from '@playwright/test';

/**
 * QA play86: Choose Production opens the picker (Ask never auto-picks, and the disc never
 * goes stale), the odds badge clears on commands / selection / mouseleave, the More sheet
 * keeps fixed slots in and out of a city, the anarchy line states one number, unit upkeep
 * is shown next to the shield rate, and a city's name plate is clickable.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page, prefs?: Record<string, unknown>) {
  await page.addInitScript((prefs) => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
    if (prefs) localStorage.setItem('epoch-ii-prefs', JSON.stringify(prefs));
  }, prefs ?? null);
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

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

async function settleMoments(page: Page) {
  for (let i = 0; i < 20; i++) {
    const busy = await page.evaluate(() => {
      const mo = document.querySelector('.mo-layer');
      if (!mo) return false;
      ((mo.querySelector('[data-mo-primary]') ?? mo.querySelector('[data-testid="moment-skip"]')) as HTMLElement | null)?.click();
      return true;
    });
    if (!busy) return;
    await page.waitForTimeout(250);
  }
}

/** The player's first city finishes a Warrior now (queue empty). */
async function finishBuild(page: Page, autoProd?: string) {
  return page.evaluate((autoProd) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
    if (autoProd) city.autoProd = autoProd;
    city.production = 'warrior';
    city.queue = [];
    city.shields = 100;
    g.completeProduction(city);
    w.__epochApp.afterTurn();
    return { id: city.id, name: city.name, prod: city.production };
  }, autoProd ?? null);
}

test.describe('play86 production', () => {
  test('Choose Production opens the picker and nothing is auto-picked (Options: Always ask)', async ({ page }) => {
    // REPEAT-DEFAULT: unset now repeats units; a chosen Always-ask is honoured.
    await tiny(page, { prodAsk: 'always' });
    const d = await finishBuild(page);
    expect(d.prod).toBeNull();
    const picker = page.getByTestId('production-picker');
    await expect(picker).toBeVisible();
    await page.getByTestId('production-picker-x').click();
    await expect(picker).toHaveCount(0);
    const disc = page.getByTestId('btn-endturn');
    await expect(disc).toContainText(/Choose production/i);
    await expect(disc).toContainText(d.name);
    await disc.click();
    await expect(picker).toBeVisible();
    expect(await page.evaluate((id) => (window as unknown as W).__epochGame.cities.find((c: any) => c.id === id).production, d.id)).toBeNull();
    // The city screen says Ask for this city.
    await page.getByTestId('production-picker-x').click();
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), d.id);
    await expect(page.getByTestId('auto-prod-ask')).toHaveAttribute('aria-checked', 'true');
  });

  test('a city set to Ask is never auto-picked, even with Options → Only if no suggestion, through End Turn', async ({ page }) => {
    await tiny(page, { prodAsk: 'smart' });
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
      city.autoProd = 'ask';
      city.production = 'warrior';
      city.queue = [];
      city.shields = 100;
      // Nothing else to do this turn: End Turn runs straight through.
      for (const u of g.units) if (u.civId === g.config.playerCivId) u.movesLeft = 0;
      w.__epochApp.doEndTurnNow();
      return city.id;
    });
    await settleMoments(page);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as W).__epochApp.nextAction().state))
      .toBe('production');
    const st = await page.evaluate((id) => {
      const w = window as unknown as W;
      const c = w.__epochGame.cities.find((o: any) => o.id === id);
      return { prod: c.production, autoPicks: w.__epochApp.autoChooseProduction(), after: c.production };
    }, id);
    expect(st).toEqual({ prod: null, autoPicks: 0, after: null });
  });

  test('when the advisor does pick, the disc stops saying Choose production at once', async ({ page }) => {
    await tiny(page, { prodAsk: 'smart' });
    const d = await finishBuild(page);
    expect(d.prod).toBeTruthy();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
    await expect(page.getByTestId('btn-endturn')).not.toContainText(/Choose production/i);
  });
});

test.describe('play86 map', () => {
  test('odds preview clears on Fortify, on a new selection and when the mouse leaves the map', async ({ page }) => {
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const e = g.cities.find((c: any) => c.civId !== p).civId;
      const ax = 8;
      const ay = 9;
      g.units = g.units.filter((u: any) => !(Math.abs(u.x - ax) <= 2 && Math.abs(u.y - ay) <= 2));
      const a = g.spawnUnit(p, 'warrior', ax, ay);
      const b = g.spawnUnit(p, 'warrior', ax, ay);
      const foe = g.spawnUnit(e, 'spearman', ax + 1, ay);
      g.refreshVision();
      g.selectedUnitId = a.id;
      g.cameraX = ax + 0.5;
      g.cameraY = ay;
      app.updateHUD();
      app.renderer.render(g);
      return { a: a.id, b: b.id, fx: foe.x, fy: foe.y };
    });
    const odds = () => page.evaluate(() => (window as unknown as W).__epochApp.renderer.oddsPreview);
    const pt = await tileClient(page, d.fx, d.fy);
    const hover = async () => {
      await page.mouse.move(pt.x - 30, pt.y - 30);
      await page.mouse.move(pt.x, pt.y + 6);
      await expect.poll(odds).not.toBeNull();
    };
    // 1) Fortify (the F key) with the pointer still on the enemy.
    await hover();
    await page.keyboard.press('f');
    await expect.poll(odds).toBeNull();
    // 2) Selection change.
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const u = w.__epochGame.units.find((o: any) => o.id === id);
      u.fortified = false;
      u.movesLeft = 1;
      w.__epochGame.selectedUnitId = id;
      w.__epochApp.updateHUD();
    }, d.a);
    await hover();
    await page.evaluate((id) => {
      const w = window as unknown as W;
      w.__epochGame.selectedUnitId = id;
      w.__epochApp.updateHUD();
    }, d.b);
    await expect.poll(odds).toBeNull();
    // 3) Pointer leaves the map (over the top bar).
    await hover();
    await page.mouse.move(pt.x, 5);
    await expect.poll(odds).toBeNull();
  });

  test('clicking a city name plate opens the city', async ({ page }) => {
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const r = w.__epochApp.renderer;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
      g.units = g.units.filter((u: any) => Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 2);
      g.selectedUnitId = null;
      g.cameraX = city.x;
      g.cameraY = city.y;
      w.__epochApp.updateHUD();
      r.render(g);
      const plate = r.cityPlateRects.get(city.id);
      // A point on the plate whose own tile (iso math) is not the city's.
      const cx = r.viewW / 2;
      const cy = r.viewH / 2 + 20;
      let pick: any = null;
      for (let fy = 0.9; fy > 0.1 && !pick; fy -= 0.1) {
        for (const fx of [0.5, 0.2, 0.8]) {
          const sx = plate.x + plate.w * fx;
          const sy = plate.y + plate.h * fy;
          const t = r.screenToTile(sx, sy, g.cameraX, g.cameraY, g.zoom, cx, cy);
          if (t.x !== city.x || t.y !== city.y) {
            pick = { sx, sy };
            break;
          }
        }
      }
      const rect = r.canvas.getBoundingClientRect();
      return { id: city.id, pt: pick ? { x: rect.left + pick.sx, y: rect.top + pick.sy } : null };
    });
    expect(d.pt).not.toBeNull();
    await page.mouse.click(d.pt!.x, d.pt!.y);
    await expect(page.getByTestId('city-modal')).toBeVisible();
  });
});

for (const vp of [
  { name: 'desktop', width: 1280, height: 800, touch: false },
  { name: '390x844', width: 390, height: 844, touch: true },
]) {
  test.describe(`play86 More sheet (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch });

    test('the More sheet keeps the same slot order inside and outside a city', async ({ page }) => {
      await tiny(page);
      const slots = async (where: 'city' | 'field') =>
        page.evaluate((where) => {
          const w = window as unknown as W;
          const g = w.__epochGame;
          const p = g.config.playerCivId;
          const city = g.cities.find((c: any) => c.civId === p);
          let x = city.x;
          let y = city.y;
          if (where === 'field') {
            for (const [dx, dy] of [[2, 0], [0, 2], [-2, 0], [0, -2], [2, 2], [-2, -2]]) {
              const t = g.map.tiles[city.y + dy]?.[city.x + dx];
              if (t && t.terrain !== 'ocean' && !g.cityAt(city.x + dx, city.y + dy)) {
                x = city.x + dx;
                y = city.y + dy;
                break;
              }
            }
          }
          g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
          const u = g.spawnUnit(p, 'warrior', x, y);
          u.homeCityId = city.id;
          if (where === 'city') g.spawnUnit(p, 'warrior', x, y);
          g.selectedUnitId = u.id;
          w.__epochApp.updateHUD();
          w.__epochApp.renderActionBar();
          const btns = [...document.querySelectorAll('[data-testid="action-sheet-more"] .act-btn')] as HTMLElement[];
          return btns.map((b) => ({ a: b.dataset.action, off: b.getAttribute('aria-disabled') === 'true' || b.hasAttribute('disabled'), why: b.dataset.reason ?? '' }));
        }, where);
      const field = await slots('field');
      const inCity = await slots('city');
      const core = ['pillage', 'gohome', 'explore', 'move-all', 'disband'];
      expect(field.slice(0, 5).map((s) => s.a)).toEqual(core);
      expect(inCity.slice(0, 5).map((s) => s.a)).toEqual(core);
      // Not applicable here: shown, disabled, with the reason.
      const gohome = inCity.find((s) => s.a === 'gohome')!;
      expect(gohome.off).toBe(true);
      expect(gohome.why).toMatch(/home city|in a city/i);
      const moveAll = field.find((s) => s.a === 'move-all')!;
      expect(moveAll.off).toBe(true);
      expect(moveAll.why).toMatch(/No other units/);
      expect(inCity.find((s) => s.a === 'move-all')!.off).toBe(false);
      expect(field.find((s) => s.a === 'gohome')!.off).toBe(false);
    });
  });
}

test.describe('play86 city + government text', () => {
  test('the anarchy line states the number for now, then the rule (no 1–4 range)', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.turn = 201;
      g.playerCiv.government = 'despotism';
      g.playerCiv.anarchyTurns = 0;
      g.playerCiv.pendingGovernment = null;
      if (!g.playerCiv.techs.includes('monarchy')) g.playerCiv.techs.push('monarchy');
      w.__epochApp.showGov();
    });
    const hint = await page.getByTestId('gov-anarchy-len').innerText();
    expect(hint).toContain('A revolution now means 4 turns of anarchy (anarchy ends on the next Oedo year, every 4th turn)');
    expect(hint).not.toMatch(/1[–-]4/);
    expect(hint).not.toMatch(/depending/);
  });

  test('unit upkeep is shown next to the shield rate, with a hint when it eats every shield', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      for (const u of g.units) if (u.homeCityId === city.id) u.homeCityId = null;
      for (let i = 0; i < 10; i++) {
        const u = g.spawnUnit(p, 'warrior', city.x, city.y);
        u.homeCityId = city.id;
      }
      city.production = 'warrior';
      w.__epochApp.openCityById(city.id);
    });
    const line = page.getByTestId('yield-upkeep');
    await expect(line).toBeVisible();
    const txt = await line.innerText();
    const m = /\((-?\d+) − (\d+) unit upkeep\)/.exec(txt);
    expect(m).not.toBeNull();
    expect(Number(m![2])).toBeGreaterThan(0);
    // LAST-DEFENDER-NO-WARNING: the real net, a shortfall shown as a negative rate.
    const rate = Number((await page.getByTestId('yield-shield-rate').innerText()).replace('+', '').replace('−', '-'));
    expect(rate).toBe(Number(m![1]) - Number(m![2]));
    expect(await line.getAttribute('title')).toMatch(/Supported units/);
    // Ten supported Warriors cost more than the gross: the hint says which units End Turn disbands.
    expect(rate).toBeLessThan(0);
    const hint = page.getByTestId('upkeep-hint');
    await expect(hint).toContainText(`cannot pay unit upkeep (−${-rate} shield${rate === -1 ? '' : 's'}): Warrior`);
    await expect(hint).toContainText('will be disbanded next turn.');
    expect(await hint.getAttribute('title')).toMatch(/Rehome or disband/);
  });
});
