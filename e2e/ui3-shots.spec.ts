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
  {
    name: 'turn-report-battles',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        const e = g.cities.find((c: any) => c.civId !== p).civId;
        if (!g.playerCiv.atWar.includes(e)) g.playerCiv.atWar.push(e);
        if (!g.civs[e].atWar.includes(p)) g.civs[e].atWar.push(p);
        const sx = city.x + 2;
        const sy = city.y;
        for (const [x, y] of [[sx, sy], [sx + 1, sy], [city.x + 1, city.y + 1]]) {
          g.map.tiles[y][x].terrain = 'grassland';
          g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
        }
        ['musketman', 'catapult', 'settler'].forEach((t) => g.spawnUnit(p, t, sx, sy));
        const armor = g.spawnUnit(e, 'armor', sx + 1, sy);
        const rt = g.map.tiles[city.y + 1][city.x + 1];
        rt.road = true;
        rt.improvement = 'mine';
        const raider = g.spawnUnit(e, 'warrior', city.x + 1, city.y + 1);
        g.refreshVision();
        const orig = g.endTurn.bind(g);
        g.endTurn = () => {
          const a = g.units.find((u: any) => u.id === armor.id);
          if (a) {
            a.movesLeft = 3;
            g.tryMoveOrAttack(a, sx, sy);
          }
          const r = g.units.find((u: any) => u.id === raider.id);
          if (r) {
            r.movesLeft = 1;
            g.pillage(r);
          }
          g.endTurn = orig;
          return orig();
        };
        g.cameraX = city.x + 1;
        g.cameraY = city.y;
        app.doEndTurn();
        app.hideOverlay();
        app.screen = 'playing';
        g.screen = 'playing';
        app.hideProdToasts?.();
        const panel = document.querySelector('[data-testid="combat-feedback"]');
        panel?.classList.add('hidden');
      });
    },
  },
  {
    name: 'revolution-prompt',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        g.playerCiv.government = 'despotism';
        g.playerCiv.anarchyTurns = 0;
        if (!g.playerCiv.techs.includes('monarchy')) g.playerCiv.techs.push('monarchy');
        g.pendingPrompts = [{ id: 1, turn: g.turn, kind: 'revolution', title: 'Revolution?', text: '', governments: ['monarchy'], techId: 'monarchy' }];
        w.__epochApp.maybeShowEnginePrompt();
      });
    },
  },
  {
    name: 'production-toast',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        for (const city of g.cities.filter((c: any) => c.civId === p)) {
          city.production = 'warrior';
          city.shields = 100;
          g.completeProduction(city);
        }
        w.__epochApp.afterTurn();
      });
    },
  },
  {
    name: 'production-picker-race',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        localStorage.setItem('epoch-ii-prefs', JSON.stringify({ prodAsk: 'always' }));
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        const rival = g.cities.find((c: any) => c.civId !== p);
        const s = g.spawnUnit(p, 'settler', city.x + 4, city.y);
        g.map.tiles[city.y][city.x + 4].terrain = 'grassland';
        g.foundCity(s);
        const second = g.cityAt(city.x + 4, city.y);
        app.closeOverlayToMap();
        app.productionPickerTab = 'wonders';
        city.production = null;
        g.playerProductionIdleQueue = [{ cityId: city.id, finishedId: 'idle', finishedName: '' }];
        app.showProductionPicker();
        const first = document.querySelector('[data-testid="production-pick-list"] [data-prod]') as HTMLElement | null;
        const wid = first?.dataset.prod;
        if (wid) {
          if (second) {
            second.production = wid;
            second.shields = 42;
          }
          rival.production = wid;
          rival.shields = 90;
          if (!g.playerCiv.embassies.includes(rival.civId)) g.playerCiv.embassies.push(rival.civId);
        }
        app.showProductionPicker();
      });
    },
  },
  {
    name: 'options',
    run: async (page) => {
      await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    },
  },
  {
    name: 'city-sheet-when-done',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
        city.autoProd = 'repeat';
        w.__epochApp.openCityById(city.id);
        document.querySelector('[data-testid="city-auto-prod"]')?.scrollIntoView({ block: 'center' });
      });
    },
  },
  {
    name: 'city-list-flags',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const base = g.cities.find((c: any) => c.civId === p);
        const mk = (dx: number, name: string, size: number, ring: string, prod: string | null) => {
          const c = JSON.parse(JSON.stringify(base));
          c.id = 7000 + dx;
          c.x = base.x + dx;
          c.name = name;
          c.size = size;
          c.buildings = [];
          c.production = prod;
          for (let yy = -2; yy <= 2; yy++) for (let xx = -2; xx <= 2; xx++) {
            const t = g.map.tiles[c.y + yy]?.[c.x + xx];
            if (!t) continue;
            t.terrain = xx || yy ? ring : 'plains';
            t.improvement = null;
            t.special = null;
            t.river = false;
          }
          c.worked = [];
          for (let yy = -1; yy <= 1 && c.worked.length < size; yy++) for (let xx = -1; xx <= 1 && c.worked.length < size; xx++) if (xx || yy) c.worked.push({ dx: xx, dy: yy });
          g.cities.push(c);
        };
        mk(5, 'Neapolis', 6, 'tundra', 'warrior');
        mk(10, 'Ostia', 2, 'plains', null);
        w.__epochApp.showAdvisors('cities');
      });
    },
  },
  {
    name: 'diplomacy-list',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        for (const c of g.civs) if (c && c.id !== p && c.alive && g.playerCiv.contacts) g.playerCiv.contacts[c.id] = true;
        w.__epochApp.showDiplo();
      });
    },
  },
  {
    name: 'diplomacy-audience-why',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const other = g.civs.find((c: any) => c && c.alive && c.id !== g.config.playerCivId && !c.isBarbarian);
        w.__epochApp.showDiploMeeting(other.id);
        const d = document.querySelector('[data-testid="dm-attitude-why"]') as HTMLDetailsElement | null;
        if (d) d.open = true;
      });
    },
  },
  {
    name: 'map-labels-zoomed-out',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const civs = [...new Set(g.cities.map((c: any) => c.civId))] as number[];
        const names = ['Alexandria', 'Babylon', 'Carthage', 'Delphi', 'Ephesus', 'Gordium', 'Halicarnassus', 'Isfahan', 'Jericho', 'Knossos', 'Lagash', 'Memphis', 'Nineveh', 'Olympia', 'Persepolis', 'Sardis', 'Thebes II', 'Ur', 'Xian', 'Yazd'];
        let k = 0;
        for (let y = 2; y < g.map.height - 2; y += 2) {
          for (let x = 2; x < g.map.width - 2; x += 2) {
            if (g.cityAt(x, y) || g.map.tiles[y][x].terrain === 'ocean') continue;
            const civ = civs[k % civs.length];
            const c = JSON.parse(JSON.stringify(g.cities.find((cc: any) => cc.civId === civ)));
            c.id = 6000 + k;
            c.x = x;
            c.y = y;
            c.name = names[k % names.length];
            c.buildings = [];
            c.size = 1 + (k % 9);
            g.cities.push(c);
            k++;
          }
        }
        for (const row of g.map.tiles) for (const t of row) {
          t.explored[p] = true;
          t.visible[p] = true;
        }
        g.zoom = 0.5;
        g.cameraX = g.map.width / 2;
        g.cameraY = g.map.height / 2;
        w.__epochApp.updateHUD();
      });
    },
  },
  {
    name: 'coach-mark-found',
    run: async (page) => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        localStorage.removeItem('epoch-ii-tips');
        w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 42, opponents: 3, barbarians: 'restless' });
        const g = w.__epochGame;
        const s = g.units.find((u: any) => u.civId === g.config.playerCivId && u.typeId === 'settler');
        g.selectedUnitId = s.id;
        g.cameraX = s.x;
        g.cameraY = s.y;
        w.__epochApp.updateHUD();
      });
      await page.waitForTimeout(300);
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
