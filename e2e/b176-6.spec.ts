import { test, expect } from '@playwright/test';
import { tiny, headless, type W } from './b176-helpers';

/**
 * b176-6 (prod Babylon T92–107):
 *  PROD-ROW-SINGLECLICK-COMMIT   SIZE1-STARVING-FALSE          HISTORIANS-SWALLOWS-CLICK
 *  TECH-DISCOVERY-NO-NOTICE (a research choice survives Skip all; the palace card is drawn at once)
 *  PALACE-MOVES-CAPITAL          COASTAL-LABEL
 *  papercuts: FOUND-BANNER-CLIPPED, ADVISORS-LAST-TAB, CASUALTY-DATE-BEHIND,
 *  PROD-DIALOG-LAYOUT-SHIFT, GOTO-HOVER-OFF-BY-ONE
 */
test.describe('b176-6', () => {
  test('PROD-ROW-SINGLECLICK-COMMIT: a category switch that loses shields asks first', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.production = 'warrior';
      c.shields = 10;
      c.shieldCat = 'unit';
      c.preSwitchShields = null;
      c.buildings = c.buildings.filter((b: string) => b !== 'barracks');
      g.selectedCityId = c.id;
      w.__epochApp.cityCatalog = true;
      w.__epochApp.cityProdTab = 'buildings';
      w.__epochApp.showCity();
    });
    await page.locator('[data-testid="prod-list"] [data-prod="barracks"]').first().dblclick();
    await expect(page.getByTestId('prod-switch-confirm-body')).toContainText('keeps 5 of 10 shields and loses 5 shields');
    expect(await page.evaluate(() => { const g = (window as unknown as W).__epochGame; return g.cities.find((x: any) => x.civId === g.config.playerCivId).production; })).toBe('warrior');
    await page.getByTestId('prod-switch-confirm-no').click();
    expect(await page.evaluate(() => { const g = (window as unknown as W).__epochGame; return g.cities.find((x: any) => x.civId === g.config.playerCivId).production; })).toBe('warrior');
  });

  test('SIZE1-STARVING-FALSE: a size 1 city with a food deficit and no Settlers reads "Cannot grow", not Starving', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      g.units = g.units.filter((u: any) => !(u.civId === c.civId && u.homeCityId === c.id && u.typeId === 'settler'));
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[c.y + dy]?.[c.x + dx];
        if (t) { t.terrain = 'glacier'; t.special = null; t.river = false; t.improvement = null; t.irrigation = false; }
      }
      c.size = 1;
      c.worked = [];
      c.specialists = { entertainer: 1, taxman: 0, scientist: 0 };
      w.__epochApp.showAdvisors('cities');
      const row = [...document.querySelectorAll('[data-testid="city-list-row"]')].find((el) => el.textContent?.includes(c.name));
      return {
        starving: !!row?.querySelector('[data-testid="city-flag-starving"]'),
        cannot: !!row?.querySelector('[data-testid="city-flag-cannot-grow"]'),
        stalled: !!row?.querySelector('[data-testid="city-grow-stalled"]'),
      };
    });
    expect(r).toEqual({ starving: false, cannot: true, stalled: true });
  });

  test('HISTORIANS-SWALLOWS-CLICK: a card that just opened ignores presses on its body', async ({ page }) => {
    await tiny(page, { moments: 'full' } as any);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const m = w.__epochApp.moments;
      m.demo('historians');
      const layer = document.querySelector('.mo-layer') as HTMLElement;
      layer.click();
      layer.click();
      return { kind: m.current?.spec?.kind ?? null, open: !!document.querySelector('.mo-layer')?.isConnected };
    });
    expect(r).toEqual({ kind: 'historians', open: true });
  });

  test('TECH-DISCOVERY-NO-NOTICE: a discovery that needs a research choice survives Skip all', async ({ page }) => {
    await tiny(page, { moments: 'full' } as any);
    await page.evaluate(() => {
      const m = (window as unknown as W).__epochApp.moments;
      const play = m.play;
      m.play = () => Promise.resolve();
      m.demo('era');
      m.demo('tech');
      m.play = play;
      void m.play();
    });
    await page.getByTestId('moment-skip-all').click();
    await expect(page.getByTestId('moment-research')).toBeVisible();
  });

  test('TECH-DISCOVERY-NO-NOTICE: the Improve your palace card is drawn at once (no blank rise-in)', async ({ page }) => {
    await tiny(page, { moments: 'full' } as any);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.moments.demo('palace');
      const layer = document.querySelector('.mo-layer');
      return { kind: w.__epochApp.moments.current?.spec?.kind, final: !!layer?.classList.contains('is-final') };
    });
    expect(r).toEqual({ kind: 'palace', final: true });
  });

  test('PALACE-MOVES-CAPITAL: in a non-capital city the Palace row says it moves the capital here', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      if (!g.playerCiv.techs.includes('masonry')) g.playerCiv.techs.push('masonry');
      const cap = g.cities.find((x: any) => x.civId === p && x.buildings.includes('palace'));
      const other = g.cities.find((x: any) => x.civId !== p && !g.civs[x.civId]?.isBarbarian);
      other.civId = p;
      other.buildings = other.buildings.filter((b: string) => b !== 'palace');
      g.selectedCityId = other.id;
      w.__epochApp.cityCatalog = true;
      w.__epochApp.cityProdTab = 'buildings';
      w.__epochApp.showCity();
      return { cap: cap.name, row: document.querySelector('[data-testid="prod-list"] [data-prod="palace"]')?.textContent ?? '' };
    });
    expect(r.row).toContain(`Moves your capital here from ${r.cap}`);
  });

  test('COASTAL-LABEL: ocean two tiles off reads as such, not "Inland (near water)"', async ({ page }) => {
    await tiny(page);
    const label = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[c.y + dy]?.[c.x + dx];
        if (t) { t.terrain = 'grassland'; t.river = false; }
      }
      g.map.tiles[c.y][c.x + 2].terrain = 'ocean';
      g.selectedCityId = c.id;
      w.__epochApp.showCity();
      const el = document.querySelector('[data-testid="city-coast-label"]') as HTMLElement;
      return { text: el.textContent, title: el.title };
    });
    expect(label.text).toBe('Inland (ocean 2 tiles away)');
    expect(label.title).toContain('no ocean on the 8 tiles around the city');
  });

  test('FOUND-BANNER-CLIPPED: a city at the top of the view keeps its banner below the top bar', async ({ page }) => {
    await tiny(page, { moments: 'full' } as any);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const m = w.__epochApp.moments;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      const stage = (document.querySelector('.map-stage') as HTMLElement).getBoundingClientRect();
      m.tileClient = () => ({ x: stage.left + 4, y: stage.top + 10, scale: 1 });
      m.cityFounded(c);
      const ribbon = document.querySelector('[data-testid="beat-city-founded"] .mo-found-ribbon') as HTMLElement;
      ribbon.getAnimations().forEach((a) => a.finish());
      const rr = ribbon.getBoundingClientRect();
      const hud = (document.querySelector('.hud-top') as HTMLElement).getBoundingClientRect();
      return { top: rr.top, left: rr.left, hudBottom: hud.bottom, stageLeft: stage.left };
    });
    expect(r.top).toBeGreaterThanOrEqual(r.hudBottom);
    expect(r.left).toBeGreaterThanOrEqual(r.stageLeft);
  });

  test('ADVISORS-LAST-TAB: the Advisors button reopens the tab last viewed', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.showAdvisors('trade');
      w.__epochApp.hideOverlay();
    });
    await page.getByTestId('btn-advisors').click();
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.advisorTab)).toBe('trade');
  });

  test('CASUALTY-DATE-BEHIND: a loss in the AI phase is dated the turn the player sees it', () => {
    const { g, p, e } = headless();
    const mine = g.units.find((u) => u.civId === p)!;
    const theirs = g.spawnUnit(e, 'warrior', mine.x, mine.y)!;
    const t0 = g.turn;
    const y1 = g.advanceYear(g.year);
    (g as any).endTurnLogTurn = t0 + 1;
    g.noteCasualties({ defenderDied: true, attackerDied: false } as any, e, p, { x: mine.x, y: mine.y }, { attacker: theirs, defender: mine });
    (g as any).endTurnLogTurn = null;
    const last = g.casualties[g.casualties.length - 1]!;
    expect({ turn: last.turn, year: last.year }).toEqual({ turn: t0 + 1, year: y1 });
  });

  test('PROD-DIALOG-LAYOUT-SHIFT: the production dialog keeps its size from tab to tab', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.playerCiv.techs.length = 0;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.production = null;
      w.__epochApp.maybeShowProductionPicker();
    });
    const boxes: number[][] = [];
    for (const t of ['units', 'buildings', 'wonders']) {
      await page.locator(`[data-prod-pick-tab="${t}"]`).click();
      // B198 flake: under parallel workers the first read could land mid open-animation or
      // before fonts settle. Wait for fonts and for the box to hold still over a few frames
      // (and no running animations), then compare exactly as before.
      const b = await page.evaluate(async () => {
        await document.fonts.ready;
        const read = () => {
          const m = document.querySelector('[data-testid="production-picker"]')!.getBoundingClientRect();
          const tabs = document.querySelector('[data-testid="production-picker-tabs"]')!.getBoundingClientRect();
          return [Math.round(m.top), Math.round(m.height), Math.round(tabs.top)];
        };
        const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
        let last = read();
        let still = 0;
        for (let i = 0; i < 240 && still < 5; i++) {
          await frame();
          const running = document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity);
          const cur = read();
          still = !running && cur.join() === last.join() ? still + 1 : 0;
          last = cur;
        }
        return last;
      });
      boxes.push(b);
    }
    expect(boxes[1]).toEqual(boxes[0]);
    expect(boxes[2]).toEqual(boxes[0]);
  });

  test('GOTO-HOVER-OFF-BY-ONE: hovering a city’s name plate highlights the city, as a tap would pick', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    await page.waitForTimeout(300);
    const pt = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const r = app.renderer;
      const rect = r.canvas.getBoundingClientRect();
      const kx = rect.width / r.viewW;
      const ky = rect.height / r.viewH;
      for (const [id, pr] of r.cityPlateRects as Map<number, { x: number; y: number; w: number; h: number }>) {
        const c = g.cities.find((x: any) => x.id === id);
        if (!c) continue;
        for (let fy = 0.2; fy <= 0.8; fy += 0.3)
          for (let fx = 0.2; fx <= 0.8; fx += 0.3) {
            const sx = pr.x + pr.w * fx;
            const sy = pr.y + pr.h * fy;
            const raw = r.screenToTile(sx, sy, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
            if (raw.x !== c.x || raw.y !== c.y) return { cx: rect.left + sx * kx, cy: rect.top + sy * ky, city: [c.x, c.y], raw: [raw.x, raw.y] };
          }
      }
      return null;
    });
    expect(pt, 'a name plate over another tile').not.toBeNull();
    await page.mouse.move(pt!.cx, pt!.cy);
    await page.mouse.move(pt!.cx + 1, pt!.cy);
    const hover = await page.evaluate(() => { const r = (window as unknown as W).__epochApp.renderer; return [r.hoverX, r.hoverY]; });
    expect(hover).toEqual(pt!.city);
  });
});
