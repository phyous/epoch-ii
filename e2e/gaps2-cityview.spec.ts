import { test, expect, type Page } from '@playwright/test';

/**
 * gaps2 City View (A4 CSC-16 View button, PRES-09 City View animation) and era city
 * sprites on the map (MV-06 / PRES-23).
 *
 *   npx vite build && E2E_PORT=4235 npx playwright test -c e2e/pw.local.config.ts gaps2-cityview.spec
 */
type W = Window & { __epochGame: any; __epochApp: any };

const BUILDINGS = ['palace', 'temple', 'granary', 'barracks', 'library', 'marketplace', 'walls', 'aqueduct', 'courthouse', 'pyramids', 'great_library'];

async function boot(page: Page): Promise<number> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  return page.evaluate((list) => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    const g = w.__epochGame;
    w.__epochApp.productionPickerGate = false;
    w.__epochApp.sciencePickerGate = false;
    const pc = g.config.playerCivId;
    let cap = g.cities.find((c: any) => c.civId === pc);
    if (!cap) {
      const s = g.units.find((u: any) => u.civId === pc && u.typeId === 'settler');
      cap = g.spawnCity(pc, s.x, s.y, 1);
    }
    cap.size = 9;
    for (const b of list) if (!cap.buildings.includes(b)) cap.buildings.push(b);
    return cap.id;
  }, BUILDINGS);
}

async function openCity(page: Page, id: number): Promise<void> {
  await page.evaluate((cid) => {
    const w = window as unknown as W;
    w.__epochApp.hideOverlay?.();
    w.__epochApp.openCityById(cid);
  }, id);
  await expect(page.getByTestId('city-modal')).toBeVisible();
}

async function canvasInk(page: Page): Promise<number> {
  return page.evaluate(() => {
    const c = document.querySelector('[data-testid="city-view-canvas"]') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n / (c.width * c.height);
  });
}

test.describe('City View', () => {
  test('View button opens an animated diorama of the city; names buildings; Esc closes', async ({ page }) => {
    const id = await boot(page);
    await openCity(page, id);
    await page.getByTestId('btn-city-view').click();
    const view = page.getByTestId('city-view');
    await expect(view).toBeVisible();
    await expect(page.getByTestId('city-view-canvas')).toBeVisible();

    // Canvas is painted (not blank) and animates.
    expect(await canvasInk(page)).toBeGreaterThan(0.3);
    const sig = () =>
      page.evaluate(() => {
        const c = document.querySelector('[data-testid="city-view-canvas"]') as HTMLCanvasElement;
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let h = 0;
        for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i]! + d[i + 1]! * 7 + d[i + 2]! * 13) >>> 0;
        return h;
      });
    const a = await sig();
    await page.waitForTimeout(700);
    expect(await sig()).not.toBe(a);

    // Legend lists the city's buildings and wonders.
    for (const b of ['temple', 'granary', 'barracks', 'library', 'marketplace', 'aqueduct', 'courthouse', 'palace', 'walls']) {
      await expect(page.getByTestId(`cv-item-${b}`)).toBeVisible();
    }
    await expect(page.getByTestId('city-view-wonders').getByTestId('cv-item-pyramids')).toBeVisible();
    await expect(page.getByTestId('cv-item-great_library')).toBeVisible();

    // Every listed building owns pixels on the canvas; hovering one names it.
    const target = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="city-view-canvas"]') as HTMLCanvasElement & { cvScene: any };
      const s = c.cvScene;
      const idx = s.items.findIndex((it: any) => it.id === 'pyramids');
      const seen = new Set<number>();
      let px = -1;
      let py = -1;
      for (let i = 0; i < s.owner.length; i++) {
        seen.add(s.owner[i]);
        if (s.owner[i] === idx && px < 0) {
          px = i % s.w;
          py = Math.floor(i / s.w);
        }
      }
      const r = c.getBoundingClientRect();
      return {
        allVisible: s.items.every((_: any, i: number) => seen.has(i)),
        x: r.left + ((px + 0.5) / s.w) * r.width,
        y: r.top + ((py + 1.5) / s.h) * r.height,
      };
    });
    expect(target.allVisible).toBe(true);
    await page.mouse.move(target.x, target.y);
    const tip = page.getByTestId('city-view-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Terraces of Toil');
    await expect(tip).toContainText('Wonder');

    // Chip click pins a building's name.
    await page.getByTestId('cv-item-temple').click();
    await expect(tip).toContainText('Temple');

    // Esc closes the City View, the city screen stays.
    await page.keyboard.press('Escape');
    await expect(view).toHaveCount(0);
    await expect(page.getByTestId('city-modal')).toBeVisible();

    // The close button works too.
    await page.getByTestId('btn-city-view').click();
    await expect(view).toBeVisible();
    await page.getByTestId('btn-city-view-close').click();
    await expect(view).toHaveCount(0);
  });

  test('era styles: a Modern city looks modern; View menu command opens it', async ({ page }) => {
    const id = await boot(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      for (const t of ['industrialization', 'automobile']) if (!g.playerCiv.techs.includes(t)) g.playerCiv.techs.push(t);
    });
    await openCity(page, id);
    await page.getByTestId('btn-city-view').click();
    await expect(page.getByTestId('city-view')).toHaveAttribute('data-style', 'modern');
    await expect(page.getByTestId('city-view-caption')).toContainText('Modern');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('city-view')).toHaveCount(0);
  });

  test('phone: fits 390 wide, tap names a building, zoom toggles', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const id = await boot(page);
    await openCity(page, id);
    await page.getByTestId('btn-city-view').tap();
    await expect(page.getByTestId('city-view')).toBeVisible();
    const box = await page.getByTestId('city-view-canvas').boundingBox();
    expect(box!.width).toBeGreaterThan(300);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    await page.getByTestId('cv-item-pyramids').tap();
    await expect(page.getByTestId('city-view-tip')).toContainText('Terraces of Toil');
    await page.getByTestId('city-view-zoom').tap();
    await expect(page.getByTestId('city-view-zoom')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('btn-city-view-close').tap();
    await expect(page.getByTestId('city-view')).toHaveCount(0);
    await ctx.close();
  });

  test('map: city sprites come from the era style sheet', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      const assets = a.assets ?? a.renderer?.assets;
      return { loaded: !!assets?.cityStyles, styles: assets?.cityStylesMeta?.styles ?? [] };
    });
    expect(r.loaded).toBe(true);
    expect(r.styles).toEqual(['bronze', 'classical', 'fareast', 'medieval', 'industrial', 'modern']);
  });
});
