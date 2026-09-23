import { test, expect, type Page } from '@playwright/test';

/**
 * Screenshots of every screen changed in UI round 3, at 390×844, 844×390 and 1280×800.
 * Opt-in (they rewrite docs/screenshots/ui3/*): UI3_SHOTS=1 npx playwright test ui3-shots
 */

type W = Window & { __epochGame: any; __epochApp: any };
const OUT = 'docs/screenshots/ui3';
const ONLY = process.env.UI3_ONLY ?? '';

const VPS = [
  { name: '390x844', width: 390, height: 844, touch: true },
  { name: '844x390', width: 844, height: 390, touch: true },
  { name: '1280x800', width: 1280, height: 800, touch: false },
];

async function tiny(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

async function shot(page: Page, name: string, vp: string) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${name}-${vp}.png` });
}

type Scene = { name: string; run: (page: Page, vp: (typeof VPS)[number]) => Promise<void> };

const SCENES: Scene[] = [
  {
    name: 'action-bar-settler-in-city',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        g.playerCiv.techs.push('pottery');
        const s = g.spawnUnit(p, 'settler', city.x, city.y);
        g.selectedUnitId = s.id;
        g.cameraX = city.x;
        g.cameraY = city.y;
        w.__epochApp.updateHUD();
      });
    },
  },
  {
    name: 'action-bar-more-open',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        const s = g.spawnUnit(p, 'engineers', city.x, city.y);
        g.selectedUnitId = s.id;
        g.cameraX = city.x;
        g.cameraY = city.y;
        w.__epochApp.actionSheet = 'more';
        w.__epochApp.actionSheetUnit = s.id;
        w.__epochApp.updateHUD();
      });
    },
  },
  {
    name: 'units-here-port',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
        const a = g.spawnUnit(p, 'musketman', city.x, city.y);
        g.fortifyUnit(a);
        g.spawnUnit(p, 'cannon', city.x, city.y);
        g.spawnUnit(p, 'catapult', city.x, city.y);
        g.spawnUnit(p, 'transport_ship', city.x, city.y);
        localStorage.removeItem('epoch-ii-lp-hint');
        g.selectedUnitId = null;
        g.cameraX = city.x;
        g.cameraY = city.y;
        app.updateHUD();
        app.showUnitsHere(city.x, city.y);
      });
    },
  },
  {
    name: 'tech-tree',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        g.playerCiv.researchGoal = null;
        w.__epochApp.techSelectedId = 'monotheism';
        w.__epochApp.showTech();
      });
    },
  },
  {
    name: 'tech-tree-sheet-open',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        w.__epochApp.techSelectedId = 'theory_of_gravity';
        w.__epochApp.techSheetOpen = true;
        w.__epochApp.showTech();
      });
    },
  },
  {
    name: 'odds-card-walls',
    run: async (page) => {
      const pt = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const p = g.config.playerCivId;
        const foe = g.cities.find((c: any) => c.civId !== p);
        foe.buildings.push('walls');
        g.map.tiles[foe.y][foe.x].terrain = 'hills';
        g.units = g.units.filter((u: any) => !(u.x === foe.x && u.y === foe.y));
        const d = g.spawnUnit(foe.civId, 'archer', foe.x, foe.y);
        d.veteran = 1;
        d.fortified = true;
        const ax = foe.x - 1;
        const ay = foe.y;
        g.units = g.units.filter((u: any) => !(u.x === ax && u.y === ay));
        g.map.tiles[ay][ax].terrain = 'grassland';
        const a = g.spawnUnit(p, 'cannon', ax, ay);
        a.movesLeft = 1;
        g.map.tiles[foe.y][foe.x].explored[p] = true;
        g.map.tiles[foe.y][foe.x].visible[p] = true;
        g.selectedUnitId = a.id;
        g.cameraX = foe.x - 0.5;
        g.cameraY = foe.y;
        app.updateHUD();
        const pv = app.attackPreviewAt(foe.x, foe.y);
        app.showAttackPreview(foe.x, foe.y, pv, true);
        return true;
      });
      void pt;
    },
  },
];

test.describe('ui3 screenshots', () => {
  test.skip(!process.env.UI3_SHOTS, 'set UI3_SHOTS=1 to regenerate docs/screenshots/ui3');
  for (const vp of VPS) {
    test.describe(vp.name, () => {
      test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch, deviceScaleFactor: 1 });
      for (const sc of SCENES) {
        if (ONLY && !sc.name.includes(ONLY)) continue;
        test(sc.name, async ({ page }) => {
          await tiny(page);
          await sc.run(page, vp);
          await shot(page, sc.name, vp.name);
        });
      }
    });
  }
});
