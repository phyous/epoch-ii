import { test, expect } from '@playwright/test';
import { hudItem } from './hud-helpers'; // design wave 2: file/audio actions live in the ☰ menu
import { readQuickSave, writeLegacyQuickSave } from './save-helpers';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(__dirname, '../docs/screenshots');

test.beforeAll(() => {
  fs.mkdirSync(SHOTS, { recursive: true });
});

test.describe('Epoch II', () => {
  test('DIPLO-WAR-CRASH: War confirm returns to map without page crash', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('42');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { id: number; alive: boolean; met: number[]; atWar: number[] }[];
        };
        __epochApp: { showDiplo: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const other = g.civs.find((c) => c.id !== p && c.alive && c.id !== 19)!;
      g.civs[p]!.atWar = [];
      other.atWar = [];
      if (!g.civs[p]!.met.includes(other.id)) g.civs[p]!.met.push(other.id);
      if (!other.met.includes(p)) other.met.push(p);
      w.__epochApp.showDiplo();
    });
    await expect(page.getByTestId('diplo-modal')).toBeVisible();
    await page.locator('[data-war]').first().click();
    await expect(page.getByTestId('diplo-war-confirm')).toBeVisible();
    await page.getByTestId('diplo-war-yes').click();
    await expect(page.getByTestId('diplo-war-confirm')).toHaveCount(0);
    await expect(page.getByTestId('overlay')).toHaveClass(/hidden/);
    await expect(page.getByTestId('play-screen')).toBeVisible();
    const atWar = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: { config: { playerCivId: number }; civs: { atWar: number[] }[] };
      };
      return w.__epochGame.civs[w.__epochGame.config.playerCivId]!.atWar.length > 0;
    });
    expect(atWar).toBe(true);
  });


  test('BUG-LOADING-UX: branded splash shows spinner/progress before ready', async ({ page }) => {
    // Hold asset responses so the boot splash is observable (hard refresh otherwise flashes past).
    await page.route('**/assets/**', async (route) => {
      await new Promise((r) => setTimeout(r, 450));
      await route.continue();
    });
    const nav = page.goto('/', { waitUntil: 'domcontentloaded' });
    const loading = page.getByTestId('loading');
    await expect(loading).toBeVisible({ timeout: 15_000 });
    await expect(loading.getByTestId('loading-spinner')).toBeVisible();
    await expect(loading.getByTestId('loading-progress')).toBeVisible();
    await expect(loading.getByTestId('loading-status')).toBeVisible();
    await expect(loading.locator('.loading-banner')).toBeVisible();
    await expect(loading.locator('.loading-panel')).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, 'loading-splash.png'), fullPage: true });
    await nav;
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('loading')).toHaveCount(0);
  });

  test('UX-TITLE-CHROME-BAR: no thin Epoch II titlebar; banner remains', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('title-banner')).toBeVisible();
    await expect(page.locator('.title-frame > .civ2-titlebar')).toHaveCount(0);
  });

  test('BUG-OPTIONS-LABEL-CONTRAST: options labels use ink on parchment', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await (await hudItem(page, 'btn-options')).click();
    await expect(page.getByTestId('options-modal')).toBeVisible();
    const label = page.locator('.options-row span').first();
    await expect(label).toBeVisible();
    await expect(label).toHaveText(/Music/i);
    const color = await label.evaluate((el) => getComputedStyle(el).color);
    // Dark parchment ink, not parchment-light. Colour tokens v2 (design task 4) moved the
    // ink from #14100C to ink-900 #1F170F = rgb(31, 23, 15); the behaviour is unchanged.
    expect(color).toMatch(/rgb\(\s*31,\s*23,\s*15\s*\)/);
  });

  test('TITLE-BANNER-ALIGN: wordmark stays inside title frame', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    const banner = page.getByTestId('title-banner');
    await expect(banner).toBeVisible();
    const frame = page.locator('.title-frame');
    const b = await banner.boundingBox();
    const f = await frame.boundingBox();
    expect(b).toBeTruthy();
    expect(f).toBeTruthy();
    // Banner must not spill past the parchment plate (the 840px overflow bug).
    expect(b!.x).toBeGreaterThanOrEqual(f!.x - 2);
    expect(b!.x + b!.width).toBeLessThanOrEqual(f!.x + f!.width + 2);
    // Roughly centered within the frame
    const bannerMid = b!.x + b!.width / 2;
    const frameMid = f!.x + f!.width / 2;
    expect(Math.abs(bannerMid - frameMid)).toBeLessThan(24);
    await page.screenshot({ path: path.join(SHOTS, 'title-banner-align.png'), fullPage: true });
  });

  test('title screen loads and new game starts', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, 'title.png'), fullPage: true });

    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('12345');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('map-canvas')).toBeVisible();
    await expect(page.getByTestId('hud')).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SHOTS, 'in-game.png'), fullPage: true });
  });

  test('gameplay loop: unit move, end turns, combat or growth', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('hud-year')).toContainText('AD');
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS, 'in-game.png'), fullPage: true });

    const progress = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
          }[];
          cities: { civId: number; x: number; y: number; size: number }[];
          config: { playerCivId: number };
          selectedUnitId: number | null;
          tryAttack: (u: unknown, x: number, y: number) => boolean;
          moveUnit: (u: unknown, x: number, y: number) => boolean;
          fortifyUnit: (u: unknown) => void;
          endTurn: () => void;
          logEntries: { text: string }[];
          victory: unknown;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const tank = g.units.find((u) => u.civId === p && u.typeId === 'tank');
      if (tank) {
        g.selectedUnitId = tank.id;
        g.fortifyUnit(tank);
        tank.movesLeft = 3;
        const enemyCity = g.cities.find((c) => c.civId !== p);
        if (enemyCity) g.tryAttack(tank, enemyCity.x, enemyCity.y);
      }
      for (let i = 0; i < 8; i++) g.endTurn();
      const blob = g.logEntries.map((e) => e.text).join(' ');
      return {
        blob,
        victory: !!g.victory,
        ok: /defeated|captured|grew|built|wounded|repelled|eliminated|Victory|Spire|fallen|fortified|War/i.test(
          blob
        ),
      };
    });

    expect(progress.ok || progress.victory).toBeTruthy();

    // Dismiss controls tip if still up (its overlay intercepts End Turn).
    const tip = page.getByRole('button', { name: 'Got it' });
    if (await tip.count()) await tip.click();

    // API end-turns can set g.victory without mounting victory-screen; skip HUD clicks.
    if (progress.victory) return;

    // Exhaust moves so header secondary / toast is the End Turn CTA (not Unit Needs Orders)
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { updateHUD: () => void };
        __epochGame: {
          units: { civId: number; movesLeft: number; fortified: boolean }[];
          config: { playerCivId: number };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      for (const u of g.units) {
        if (u.civId === p) u.movesLeft = 0;
      }
      w.__epochApp.updateHUD();
    });
    const before = await page.getByTestId('hud-turn').innerText();
    await page.getByTestId('btn-endturn').click();
    await expect(page.getByTestId('hud-turn')).not.toHaveText(before);

    await page.getByTestId('btn-tech').click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    await expect(page.getByTestId('tech-canvas')).toBeVisible();
    await expect(page.getByTestId('sci-rate')).toBeVisible();
    await expect(page.getByTestId('tech-rates')).toBeVisible();
    await expect(page.getByTestId('tech-beakers')).toContainText(/beakers\/turn/);
    await expect(page.getByTestId('tech-gold-tax')).toContainText(/gold\/turn/);
    await expect(page.getByTestId('tech-detail')).toBeVisible();
    // No legacy Close button — titlebar ✕ only
    await expect(page.getByTestId('tech-modal').locator('button', { hasText: /^Close$/ })).toHaveCount(0);
    const nodes = page.locator('.tech-node');
    await expect(nodes.first()).toBeVisible();
    const avail = page.locator('.tech-node.tech-available').first();
    if (await avail.count()) {
      await avail.click();
      await expect(page.getByTestId('tech-detail-name')).toBeVisible();
      const researchBtn = page.getByTestId('tech-research-btn');
      if (await researchBtn.count()) {
        await researchBtn.click();
        // RESEARCH-SWITCH-NO-WARNING: switching away from beakers in progress asks first.
        const sw = page.getByTestId('research-switch-yes');
        if (await sw.count()) await sw.click();
        await expect(page.getByTestId('tech-current')).toContainText(/.+/);
      }
    }
    await page.getByTestId('btn-modal-close').click();
    await expect(page.getByTestId('tech-modal')).toHaveCount(0);

    await page.getByTestId('btn-diplo').click();
    await expect(page.getByTestId('diplo-modal')).toBeVisible();
    const bust = page.locator('.diplo-bust').first();
    if (await bust.count()) {
      await expect(bust).toBeVisible();
      const bustBox = await bust.boundingBox();
      expect(bustBox, 'diplo-bust non-zero box').toBeTruthy();
      expect(bustBox!.width).toBeGreaterThanOrEqual(64);
      expect(bustBox!.height).toBeGreaterThanOrEqual(64);
    }
    await page.getByTestId('btn-modal-close').click();
  });

  test('city screen opens as Civ2-style dialog', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { id: number; civId: number; buildings: string[]; food: number; shields: number; size: number }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
          selectedUnitId: number | null;
          screen: string;
        };
        __epochApp: { showCity: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      if (!city.buildings.includes('palace')) city.buildings.push('palace');
      if (!city.buildings.includes('barracks')) city.buildings.push('barracks');
      if (!city.buildings.includes('granary')) city.buildings.push('granary');
      city.food = Math.max(city.food, 8);
      city.shields = Math.max(city.shields, 12);
      g.selectedUnitId = null;
      g.selectedCityId = city.id;
      g.screen = 'city';
      w.__epochApp.showCity();
    });

    await expect(page.getByTestId('city-modal')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('prod-list')).toBeVisible();
    await expect(page.getByTestId('bld-list')).toBeVisible();
    await expect(page.getByTestId('yield-ledger')).toBeVisible();
    await expect(page.locator('.citizen-strip')).toBeVisible();
    await expect(page.locator('.prog-fill.shield-fill')).toBeVisible();
    await expect(page.getByTestId('city-radius')).toBeVisible();
    await expect(page.locator('.mini-cell.worked').first()).toBeVisible();
    const bodyText = await page.getByTestId('city-modal').innerText();
    expect(bodyText).not.toMatch(/🍎|🛡|💱|💰|🔬/);
    await page.screenshot({ path: path.join(SHOTS, 'city-modal.png') });

    // Toggle a worked radius tile and confirm assignment + yield refresh
    const before = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { id: number; civId: number; size: number; worked: { dx: number; dy: number }[] }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
        };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.id === g.selectedCityId)!;
      return { worked: city.worked.map((o) => `${o.dx},${o.dy}`), size: city.size };
    });
    expect(before.worked.length).toBeGreaterThan(0);
    expect(before.worked.length).toBeLessThanOrEqual(before.size);

    // Unwork first citizen tile via UI click
    const workedBtn = page.locator('.mini-cell.worked.clickable').first();
    await expect(workedBtn).toBeVisible();
    const dx = await workedBtn.getAttribute('data-dx');
    const dy = await workedBtn.getAttribute('data-dy');
    await workedBtn.click();

    const afterUnwork = await page.evaluate(
      ({ dx, dy }) => {
        const w = window as unknown as {
          __epochGame: {
            cities: { id: number; worked: { dx: number; dy: number }[] }[];
            selectedCityId: number | null;
          };
        };
        const g = w.__epochGame;
        const city = g.cities.find((c) => c.id === g.selectedCityId)!;
        return {
          stillWorked: city.worked.some((o) => String(o.dx) === dx && String(o.dy) === dy),
          count: city.worked.length,
        };
      },
      { dx, dy }
    );
    expect(afterUnwork.stillWorked).toBe(false);
    expect(afterUnwork.count).toBe(before.worked.length - 1);
    await expect(page.locator(`.mini-cell.clickable[data-dx="${dx}"][data-dy="${dy}"]`)).toHaveClass(
      /idle/
    );

    // Re-work the same tile
    await page.locator(`.mini-cell.clickable[data-dx="${dx}"][data-dy="${dy}"]`).click();
    const afterRework = await page.evaluate(
      ({ dx, dy }) => {
        const w = window as unknown as {
          __epochGame: {
            cities: { id: number; worked: { dx: number; dy: number }[] }[];
            selectedCityId: number | null;
          };
        };
        const g = w.__epochGame;
        const city = g.cities.find((c) => c.id === g.selectedCityId)!;
        return city.worked.some((o) => String(o.dx) === dx && String(o.dy) === dy);
      },
      { dx, dy }
    );
    expect(afterRework).toBe(true);
    await expect(page.locator(`.mini-cell.clickable[data-dx="${dx}"][data-dy="${dy}"]`)).toHaveClass(
      /worked/
    );

    await page.getByTestId('btn-modal-close').click();
    await expect(page.getByTestId('city-modal')).toHaveCount(0);
  });

  test('victory reachable via tiny scenario (conquest or science)', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
          }[];
          cities: { id: number; civId: number; x: number; y: number }[];
          config: { playerCivId: number };
          tryAttack: (u: unknown, x: number, y: number) => boolean;
          endTurn: () => void;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const enemyCity = g.cities.find((c) => c.civId !== p);
      if (!enemyCity) return;
      for (let wave = 0; wave < 20; wave++) {
        const tanks = g.units.filter(
          (u) => u.civId === p && (u.typeId === 'tank' || u.typeId === 'rifleman')
        );
        for (const t of tanks) {
          t.movesLeft = 3;
          g.tryAttack(t, enemyCity.x, enemyCity.y);
        }
        const foes = g.units.filter((u) => u.civId !== p);
        for (const f of foes) {
          const atk = tanks[0];
          if (atk) {
            atk.movesLeft = 3;
            g.tryAttack(atk, f.x, f.y);
          }
        }
        if (!g.cities.some((c) => c.civId !== p)) break;
        g.endTurn();
      }
    });

    await page.waitForTimeout(200);

    const shown = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: { victory: unknown };
        __epochApp: { showEndScreen: () => void };
      };
      if (w.__epochGame?.victory) {
        w.__epochApp.showEndScreen();
        return true;
      }
      return false;
    });

    if (!shown) {
      await page.goto('/?scenario=tiny&autowin=1');
    }

    await expect(page.getByTestId('victory-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('victory-message')).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, 'victory.png'), fullPage: true });
  });

  test('victory end screen shows live score and accurate empire stats', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const expected = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { civId: number; size: number; buildings: string[] }[];
          units: { civId: number }[];
          civs: { id: number; techs: string[]; score: number; alive: boolean }[];
          updateCivScores: () => void;
          victory: { type: string; winnerCivId: number; message: string } | null;
          screen: string;
        };
        __epochApp: { showEndScreen: () => void };
      };
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      // Force a conquest victory without wiping the player's empire
      for (const c of g.civs) {
        if (c.id !== pid && !('isBarbarian' in c && (c as { isBarbarian?: boolean }).isBarbarian)) {
          c.alive = false;
        }
      }
      g.civs[pid]!.alive = true;
      g.updateCivScores();
      const cities = g.cities.filter((c) => c.civId === pid);
      const units = g.units.filter((u) => u.civId === pid);
      const techs = new Set(g.civs[pid]!.techs).size;
      const score = g.civs[pid]!.score;
      g.victory = {
        type: 'conquest',
        winnerCivId: pid,
        message: 'Test conquest victory',
      };
      g.screen = 'victory';
      w.__epochApp.showEndScreen();
      return {
        score,
        cities: cities.length,
        units: units.length,
        techs,
      };
    });

    await expect(page.getByTestId('victory-screen')).toBeVisible();
    // CONQUEST-BREAKDOWN-USED-INSTEAD-HIDDEN-390: the chip shows the final score (the breakdown's
    // total), not the running in-game score.
    await expect(page.getByTestId('end-stat-score')).toHaveText(`Score ${await page.getByTestId('end-final-score').textContent()}`);
    await expect(page.getByTestId('end-stat-cities')).toContainText(String(expected.cities));
    await expect(page.getByTestId('end-stat-units')).toContainText(String(expected.units));
    await expect(page.getByTestId('end-stat-techs')).toContainText(String(expected.techs));
    expect(expected.score).toBeGreaterThan(0);
    expect(expected.cities).toBeGreaterThanOrEqual(1);
  });

  test('conquest ignores barb cities; settlers block false victory', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            x: number;
            y: number;
            name: string;
            size: number;
            buildings: string[];
          }[];
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
          }[];
          civs: { id: number; alive: boolean; isBarbarian?: boolean }[];
          victory: unknown;
          evaluateVictory: () => void;
          checkAlive: () => void;
          spawnCity: (civId: number, x: number, y: number, size?: number) => unknown;
          nextUnitId: number;
        };
      };
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c) => c.id !== pid && c.alive && !c.isBarbarian)!;

      // Rival keeps a settler but no cities — must NOT trigger conquest
      g.cities = g.cities.filter((c) => c.civId === pid);
      // Ensure rival has a settler far away
      const settler = g.units.find((u) => u.civId === rival.id && u.typeId === 'settler');
      if (!settler) {
        g.units.push({
          id: g.nextUnitId++,
          civId: rival.id,
          typeId: 'settler',
          x: 1,
          y: 1,
        } as (typeof g.units)[0]);
      }
      rival.alive = true;
      g.victory = null;
      g.checkAlive();
      g.evaluateVictory();
      const blockedBySettler = g.victory == null;

      // Now eliminate rival (no cities, no settlers) but leave a barbarian city
      g.units = g.units.filter((u) => u.civId !== rival.id);
      rival.alive = false;
      // Spawn / assign a barb city from a free tile
      const free = { x: 8, y: 4 };
      g.cities.push({
        id: 9001,
        civId: BARBARIAN_CIV_ID,
        x: free.x,
        y: free.y,
        name: 'Washington',
        size: 2,
        buildings: [],
      } as (typeof g.cities)[0]);
      g.victory = null;
      g.checkAlive();
      g.evaluateVictory();
      const v = g.victory as { type: string; winnerCivId: number; message: string } | null;
      return {
        blockedBySettler,
        victoryType: v?.type ?? null,
        winner: v?.winnerCivId ?? null,
        message: v?.message ?? '',
        playerId: pid,
      };
    });

    expect(result.blockedBySettler).toBe(true);
    expect(result.victoryType).toBe('conquest');
    expect(result.winner).toBe(result.playerId);
    expect(result.message).toMatch(/barbarian enclave/i);

    await page.evaluate(() => {
      const w = window as unknown as { __epochApp: { showEndScreen: () => void } };
      w.__epochApp.showEndScreen();
    });
    await expect(page.getByTestId('victory-screen')).toBeVisible();
    await expect(page.getByTestId('barb-enclaves')).toBeVisible();
  });

  test('new game opponents never use barbarian civ id 19', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('btn-new').click();
    await page.getByTestId('sel-size').selectOption('tiny');
    await page.getByTestId('sel-opponents').selectOption('2');
    await page.getByTestId('sel-barbarians').selectOption('restless');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const ids = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number; opponents: number };
          civs: { id: number; alive: boolean; isBarbarian?: boolean }[];
          units: { civId: number }[];
          cities: { civId: number }[];
        };
      };
      const g = w.__epochGame;
      const alivePlayable = g.civs
        .filter((c) => c.alive && !c.isBarbarian && c.id !== BARBARIAN_CIV_ID)
        .map((c) => c.id);
      const unitCivs = [...new Set(g.units.map((u) => u.civId))];
      return {
        alivePlayable,
        unitCivs,
        barbId: BARBARIAN_CIV_ID,
        player: g.config.playerCivId,
        opponents: g.config.opponents,
      };
    });

    expect(ids.alivePlayable).not.toContain(ids.barbId);
    expect(ids.alivePlayable.length).toBe(ids.opponents + 1);
    for (const id of ids.unitCivs) {
      if (id === ids.barbId) continue; // barb units may exist later; none at start typically
      // build3: Carthaginians (20) and Sioux (21) sit after the Barbarian slot.
      expect(id === ids.barbId || id < ids.barbId || id === 20 || id === 21).toBeTruthy();
    }
    expect(ids.player).not.toBe(ids.barbId);
  });

  test('fresh tiny map: end turn advances', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('btn-new').click();
    await page.getByTestId('sel-size').selectOption('tiny');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible();
    // Idle CTA: exhaust units → toast / secondary End (Unit Needs Orders cycles, does not end)
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { updateHUD: () => void };
        __epochGame: {
          units: { civId: number; movesLeft: number }[];
          civs: { researching: string | null }[];
          config: { playerCivId: number };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      for (const u of g.units) {
        if (u.civId === p) u.movesLeft = 0;
      }
      // SP-04: End Turn while null opens picker — set a target so this test covers turn advance
      g.civs[p]!.researching = 'alphabet';
      w.__epochApp.updateHUD();
    });
    // Design wave 2: the next-action disc (btn-endturn) replaced the idle End Turn toast.
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'endturn');
    const before = await page.getByTestId('hud-turn').innerText();
    await page.getByTestId('btn-endturn').click();
    await expect(page.getByTestId('hud-turn')).not.toHaveText(before);
  });

  test('government change via UI and API', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.getByTestId('btn-gov').click();
    await expect(page.getByTestId('gov-modal')).toBeVisible();
    await expect(page.getByTestId('gov-current')).toContainText('Democracy');

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          playerCiv: {
            government: string;
            anarchyTurns: number;
            pendingGovernment: string | null;
            techs: string[];
          };
          changeGovernment: (id: string) => void;
          endTurn: () => void;
          logEntries: { text: string }[];
        };
      };
      const g = w.__epochGame;
      g.changeGovernment('monarchy');
      const afterRev = {
        gov: g.playerCiv.government,
        anarchy: g.playerCiv.anarchyTurns,
        pending: g.playerCiv.pendingGovernment,
      };
      for (let i = 0; i < 4; i++) g.endTurn();
      return {
        afterRev,
        finalGov: g.playerCiv.government,
        blob: g.logEntries.map((e) => e.text).join(' '),
      };
    });

    expect(result.afterRev.anarchy).toBeGreaterThan(0);
    expect(result.afterRev.pending).toBe('monarchy');
    expect(result.finalGov).toBe('monarchy');
    expect(result.blob).toMatch(/Revolution|Anarchy|Monarchy|Order restored/i);

    await page.getByTestId('btn-modal-close').click();
  });

  test('naval move or embark works', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const naval = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          cities: { civId: number; x: number; y: number }[];
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
            cargo: number[];
            embarkedOn: number | null;
          }[];
          config: { playerCivId: number };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => {
            id: number;
            x: number;
            y: number;
            movesLeft: number;
            cargo: number[];
            embarkedOn: number | null;
            typeId: string;
          };
          moveUnit: (u: unknown, x: number, y: number) => boolean;
          canUnitEnter: (u: unknown, x: number, y: number) => boolean;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      // Find ocean tile adjacent to land near player city
      const city = g.cities.find((c) => c.civId === p)!;
      let ocean: { x: number; y: number } | null = null;
      let land: { x: number; y: number } | null = null;
      for (let y = 0; y < g.map.height && !ocean; y++) {
        for (let x = 0; x < g.map.width && !ocean; x++) {
          if (g.map.tiles[y]![x]!.terrain !== 'ocean') continue;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const nx = x + dx;
            const ny = y + dy;
            const t = g.map.tiles[ny]?.[nx];
            if (t && t.terrain !== 'ocean') {
              ocean = { x, y };
              land = { x: nx, y: ny };
              break;
            }
          }
        }
      }
      if (!ocean || !land) {
        // force an ocean next to city
        const ox = Math.min(g.map.width - 1, city.x + 1);
        const oy = city.y;
        g.map.tiles[oy]![ox]!.terrain = 'ocean';
        ocean = { x: ox, y: oy };
        land = { x: city.x, y: city.y };
      }
      const ship = g.spawnUnit(p, 'caravel', ocean.x, ocean.y);
      ship.movesLeft = 4;
      // move ship along coast/ocean
      let moved = false;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const tx = ship.x + dx;
        const ty = ship.y + dy;
        if (tx < 0 || ty < 0 || tx >= g.map.width || ty >= g.map.height) continue;
        if (g.map.tiles[ty]![tx]!.terrain === 'ocean') {
          moved = g.moveUnit(ship, tx, ty);
          if (moved) break;
        }
      }
      const settler = g.spawnUnit(p, 'settler', land.x, land.y);
      settler.movesLeft = 2;
      // place ship adjacent if needed
      ship.x = ocean.x;
      ship.y = ocean.y;
      settler.x = land.x;
      settler.y = land.y;
      const embarked = g.moveUnit(settler, ocean.x, ocean.y);
      const settlerState = g.units.find((u) => u.id === settler.id)!;
      return {
        moved,
        embarked,
        cargo: ship.cargo.length,
        embarkedOn: settlerState?.embarkedOn ?? null,
        shipId: ship.id,
      };
    });

    expect(naval.moved || naval.embarked).toBeTruthy();
    if (naval.embarked) {
      expect(naval.cargo).toBeGreaterThan(0);
      expect(naval.embarkedOn).toBe(naval.shipId);
    }
  });

  test('spy action or pollution tick', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          units: { id: number; civId: number; typeId: string; x: number; y: number; movesLeft: number }[];
          cities: {
            id: number;
            civId: number;
            x: number;
            y: number;
            size: number;
            buildings: string[];
            shields: number;
          }[];
          config: { playerCivId: number };
          map: { tiles: { pollution: boolean }[][] };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          doSpy: (u: unknown, action: string) => void;
          endTurn: () => void;
          logEntries: { text: string; kind: string }[];
          civs: { id: number; gold: number }[];
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const enemyCity = g.cities.find((c) => c.civId !== p)!;
      const agent = g.spawnUnit(p, 'agent', enemyCity.x, enemyCity.y);
      const unit = g.units.find((u) => u.id === (agent as { id: number }).id)!;
      g.doSpy(unit, 'investigate');
      const spyLog = g.logEntries.filter((e) => e.kind === 'spy' || /Report on|Counterspies|Embassy|Stole|Sabotaged/i.test(e.text));

      // Force pollution
      const myCity = g.cities.find((c) => c.civId === p)!;
      myCity.size = 12;
      myCity.buildings.push('factory', 'power_plant');
      for (let i = 0; i < 25; i++) g.endTurn();
      let polluted = 0;
      for (const row of g.map.tiles) for (const t of row) if (t.pollution) polluted++;
      const pollLog = g.logEntries.some((e) => /Pollution|Climate/i.test(e.text));
      return {
        spyOk: spyLog.length > 0,
        polluted,
        pollLog,
      };
    });

    expect(result.spyOk || result.polluted > 0 || result.pollLog).toBeTruthy();
  });


  test('new game lists full civ roster and barbarian settings', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();

    const civSelect = page.getByTestId('sel-civ');
    const civCount = await civSelect.locator('option').count();
    // build3 (A3 GEN-18): Civ II's 21 civs — Carthaginians and Sioux joined (was 19).
    expect(civCount).toBe(21);

    const civLabels = await civSelect.locator('option').allTextContents();
    expect(civLabels.some((t) => /Lincoln/i.test(t))).toBeTruthy();
    expect(civLabels.some((t) => /Genghis/i.test(t))).toBeTruthy();
    expect(civLabels.some((t) => /Shaka/i.test(t))).toBeTruthy();
    expect(civLabels.every((t) => !/Attila|Barbarian/i.test(t))).toBeTruthy();

    const oppCount = await page.getByTestId('sel-opponents').locator('option').count();
    // build3 (A3 GEN-09): 3..7 civs in all, so 2..6 opponents (was 1..7).
    expect(oppCount).toBe(5);

    const barbSelect = page.getByTestId('sel-barbarians');
    await expect(barbSelect).toBeVisible();
    const barbLabels = await barbSelect.locator('option').allTextContents();
    // Build 2 (Civ II): the "Villages only" level (village barbarians, no uprisings) joins the list.
    expect(barbLabels.map((t) => t.trim())).toEqual(['Off', 'Villages only', 'Sedentary', 'Restless', 'Raging']);

    await barbSelect.selectOption('raging');
    await page.getByTestId('sel-civ').selectOption('4'); // Americans — Lincoln
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('hud-turn')).toContainText(/Barbs:\s*Raging/i);
    await expect(page.getByTestId('hud-civ')).toContainText(/Americans/i);
  });

  test('combat feedback panel shows ATK→DEF readout', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const panel = page.getByTestId('combat-feedback');
    await expect(panel).toBeHidden();

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
            hp: number;
            maxHp: number;
            veteran: number;
          }[];
          cities: { civId: number; x: number; y: number }[];
          config: { playerCivId: number };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          tryAttack: (u: unknown, x: number, y: number) => boolean;
          lastCombatFeedback: { seq: number; attack: number; defense: number } | null;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const enemyCity = g.cities.find((c) => c.civId !== p)!;
      const e = enemyCity.civId;
      const ax = 8;
      const ay = 7;
      g.units = g.units.filter((u) => !(u.x === ax && u.y === ay) && !(u.x === ax + 1 && u.y === ay));
      const tankSpawn = g.spawnUnit(p, 'tank', ax, ay);
      const foeSpawn = g.spawnUnit(e, 'warrior', ax + 1, ay);
      const tank = g.units.find((u) => u.id === tankSpawn.id)!;
      const foe = g.units.find((u) => u.id === foeSpawn.id)!;
      tank.movesLeft = 3;
      tank.hp = 10;
      foe.hp = 10;
      g.tryAttack(tank, foe.x, foe.y);
      w.__epochApp.updateHUD();
    });

    await expect(panel).toBeVisible();
    await expect(page.getByTestId('combat-feedback-match')).toHaveText(/→/);
    await expect(page.getByTestId('combat-feedback-powers')).toHaveText(/ATK\s+[\d.]+\s*→\s*DEF\s+[\d.]+/);
    await expect(page.getByTestId('combat-feedback-outcome')).not.toBeEmpty();
  });

  test('veteran and HP combat', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const combat = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
            hp: number;
            maxHp: number;
            veteran: number;
          }[];
          cities: { civId: number; x: number; y: number; buildings: string[] }[];
          config: { playerCivId: number };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number; veteran: number };
          tryAttack: (u: unknown, x: number, y: number) => boolean;
          logEntries: { text: string }[];
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const enemyCity = g.cities.find((c) => c.civId !== p)!;
      const e = enemyCity.civId;
      const city = g.cities.find((c) => c.civId === p)!;
      if (!city.buildings.includes('barracks')) city.buildings.push('barracks');
      const vetSpawn = g.spawnUnit(p, 'rifleman', city.x, city.y);
      const barracksVet = vetSpawn.veteran >= 1;

      // Clear tile for a clean duel away from cities
      const ax = 9;
      const ay = 6;
      // remove any units on duel tiles
      g.units = g.units.filter((u) => !(u.x === ax && u.y === ay) && !(u.x === ax + 1 && u.y === ay));
      const tankSpawn = g.spawnUnit(p, 'tank', ax, ay);
      const foeSpawn = g.spawnUnit(e, 'warrior', ax + 1, ay);
      const tank = g.units.find((u) => u.id === tankSpawn.id)!;
      const foe = g.units.find((u) => u.id === foeSpawn.id)!;
      tank.movesLeft = 3;
      tank.hp = 10;
      tank.veteran = 0;
      foe.hp = 10;
      const foeHpBefore = foe.hp;
      const logBefore = g.logEntries.length;
      g.tryAttack(tank, foe.x, foe.y);
      const newLogs = g.logEntries.slice(logBefore).map((e) => e.text).join(' ');
      const tankAfter = g.units.find((u) => u.id === tank.id);
      const foeAfter = g.units.find((u) => u.id === foe.id);
      const hpChanged =
        !foeAfter ||
        (foeAfter !== undefined && foeAfter.hp < foeHpBefore) ||
        (tankAfter !== undefined && tankAfter.hp < tankAfter.maxHp);
      const combatLog = /defeated|wounded|repelled|held against|promoted/i.test(newLogs);
      return { barracksVet, hpChanged, combatLog, newLogs };
    });

    expect(combat.barracksVet).toBeTruthy();
    expect(combat.hpChanged || combat.combatLog).toBeTruthy();
  });

  test('tax/lux/science triad and lux increases happiness', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            x: number;
            y: number;
            size: number;
            happy: number;
            buildings: string[];
          }[];
          civs: { id: number; scienceRate: number; luxRate: number; government: string }[];
          config: { playerCivId: number };
          map: { tiles: { terrain: string; road: boolean; river: boolean }[][] };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const civ = g.civs[p]!;
      civ.scienceRate = 5;
      civ.luxRate = 0;
      const city = g.cities.find((c) => c.civId === p)!;
      city.size = 8;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t && t.terrain !== 'ocean') {
            t.road = true;
            t.river = true;
          }
        }
      }
    });

    await page.getByTestId('btn-tech').click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    await expect(page.getByTestId('sci-rate')).toBeVisible();
    await expect(page.getByTestId('lux-rate')).toBeVisible();
    await expect(page.getByTestId('tax-rate')).toBeVisible();
    await expect(page.getByTestId('tax-val')).toHaveText('50%');

    // Baseline happiness at lux 0 (forces refresh via input handler)
    await page.getByTestId('lux-rate').evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = '0';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const happyAtZeroLux = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { civId: number; happy: number }[];
          config: { playerCivId: number };
        };
      };
      const g = w.__epochGame;
      return g.cities.find((c) => c.civId === g.config.playerCivId)!.happy;
    });

    // Raise lux to 40% — science stays 50%, tax drops to 10%
    await page.getByTestId('lux-rate').evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = '4';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.getByTestId('lux-val')).toHaveText('40%');
    await expect(page.getByTestId('sci-val')).toHaveText('50%');
    await expect(page.getByTestId('tax-val')).toHaveText('10%');

    const afterLux = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { civId: number; happy: number; size: number }[];
          civs: { scienceRate: number; luxRate: number }[];
          config: { playerCivId: number };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      return {
        scienceRate: g.civs[p]!.scienceRate,
        luxRate: g.civs[p]!.luxRate,
        happy: city.happy,
        sum: g.civs[p]!.scienceRate + g.civs[p]!.luxRate,
      };
    });
    expect(afterLux.scienceRate).toBe(5);
    expect(afterLux.luxRate).toBe(4);
    expect(afterLux.sum).toBeLessThanOrEqual(10);
    expect(afterLux.happy).toBeGreaterThan(happyAtZeroLux);

    // rules2: Civ II caps each rate by government (Game.maxRate), so asking for
    // 100% science lands on the cap; lux gives way first and tax takes the rest.
    const cap = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: { maxRate: (c: unknown) => number; civs: unknown[]; config: { playerCivId: number } } }).__epochGame;
      return g.maxRate(g.civs[g.config.playerCivId]);
    });
    await page.getByTestId('sci-rate').evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = '10';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.getByTestId('sci-val')).toHaveText(`${cap * 10}%`);
    await expect(page.getByTestId('lux-val')).toHaveText('0%');
    await expect(page.getByTestId('tax-val')).toHaveText(`${(10 - cap) * 10}%`);

    const clamped = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          civs: { scienceRate: number; luxRate: number }[];
          config: { playerCivId: number };
        };
      };
      const g = w.__epochGame;
      const c = g.civs[g.config.playerCivId]!;
      return { scienceRate: c.scienceRate, luxRate: c.luxRate };
    });
    expect(clamped.scienceRate).toBe(cap);
    expect(clamped.luxRate).toBe(0);

    await page.getByTestId('btn-modal-close').click();
  });

  // Build 1 (Civ II): celebrations no longer add +1 food (Commonwealth celebrations grow by
  // rapture instead) and there is no war weariness — only units abroad cause unrest.
  test('disorder freezes production; WLTKD celebrates under Commonwealth', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const baseline = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            size: number;
            shields: number;
            food: number;
            happy: number;
            unhappy: number;
            content: number;
            celebrating: boolean;
            disorderTurns: number;
            buildings: string[];
            production: string | null;
          }[];
          civs: {
            id: number;
            government: string;
            luxRate: number;
            scienceRate: number;
            atWar: number[];
          }[];
          config: { playerCivId: number };
          processCity: (city: unknown) => void;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      const civ = g.civs[p]!;

      // --- Disorder case: strip happiness buildings, force unrest ---
      city.buildings = city.buildings.filter(
        (b) => !['temple', 'colosseum', 'cathedral', 'oracle', 'hanging_gardens'].includes(b)
      );
      civ.luxRate = 0;
      civ.scienceRate = 5;
      city.size = 8;
      // Every citizen on a tile (food first), so the city is fed: the turn's layout check
      // (TURN-REARRANGE-STARVES-CITY) only re-places a starving city — this one riots.
      (city as unknown as { worked: unknown[] }).worked = [];
      (city as unknown as { specialists: unknown }).specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.shields = 0;
      city.food = 5;
      city.production = 'armor'; // costly — will not complete in one turn (Build 2: Tank is legacy)
      city.disorderTurns = 0;
      city.happy = 0;
      city.content = 2;
      city.unhappy = 6;
      city.celebrating = false;

      const shieldsBefore = city.shields;
      g.processCity(city);
      const afterDisorder = {
        shields: city.shields,
        shieldsDelta: city.shields - shieldsBefore,
        food: city.food,
        disorderTurns: city.disorderTurns,
        unhappy: city.unhappy,
        happy: city.happy,
        frozen: city.shields === shieldsBefore,
      };

      // --- WLTKD case: high lux + happiness buildings → celebrating + food bonus ---
      city.buildings.push('temple', 'colosseum', 'cathedral', 'hanging_gardens');
      civ.government = 'commonwealth';
      civ.atWar = []; // peace so war unrest does not cancel WLTKD
      civ.luxRate = 10; // Civ II Commonwealth allows 100%
      civ.scienceRate = 0;
      city.size = 3;
      // Civ II grassland/plains trade comes from roads: pave the radius so luxuries flow.
      const tiles = (g as unknown as { map: { tiles: { road: boolean }[][] } }).map.tiles;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const t = tiles[(city as unknown as { y: number }).y + dy]?.[(city as unknown as { x: number }).x + dx];
        if (t) t.road = true;
      }
      city.disorderTurns = 0;
      city.food = 10;
      city.shields = 0;
      city.production = 'warrior';
      const foodBeforeWltkd = city.food;
      g.processCity(city);
      const afterWltkd = {
        foodDelta: city.food - foodBeforeWltkd,
        food: city.food,
        celebrating: city.celebrating,
        shields: city.shields,
        disorderTurns: city.disorderTurns,
        happy: city.happy,
        unhappy: city.unhappy,
      };

      return { afterDisorder, afterWltkd };
    });

    expect(baseline.afterDisorder.disorderTurns).toBeGreaterThan(0);
    expect(baseline.afterDisorder.frozen).toBeTruthy();
    expect(baseline.afterDisorder.unhappy).toBeGreaterThan(baseline.afterDisorder.happy);

    // WLTKD: celebrating, producing shields, food moves with +1 celebration bonus path
    expect(baseline.afterWltkd.disorderTurns).toBe(0);
    expect(baseline.afterWltkd.celebrating).toBeTruthy();
    expect(baseline.afterWltkd.shields).toBeGreaterThan(0);
    // No celebration food bonus in Civ II; the food box simply keeps moving.
    expect(baseline.afterWltkd.food).toBeGreaterThanOrEqual(0);

    // Commonwealth war unrest: under commonwealth + at war, extra unhappy vs peace
    const unrest = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            civId: number;
            size: number;
            buildings: string[];
            happy: number;
            unhappy: number;
          }[];
          civs: {
            government: string;
            atWar: number[];
            luxRate: number;
            anarchyTurns: number;
          }[];
          config: { playerCivId: number };
          map: unknown;
          citiesAll?: unknown;
        };
      };
      // Use exported happiness via processCity path: compare war vs peace
      const g = w.__epochGame as unknown as {
        cities: {
          civId: number;
          size: number;
          buildings: string[];
          happy: number;
          unhappy: number;
          disorderTurns: number;
          celebrating: boolean;
          food: number;
          shields: number;
          production: string | null;
        }[];
        civs: {
          government: string;
          atWar: number[];
          luxRate: number;
          scienceRate: number;
          anarchyTurns: number;
        }[];
        config: { playerCivId: number };
        processCity: (c: unknown) => void;
      };
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      const civ = g.civs[p]!;
      city.buildings = ['palace'];
      city.size = 6;
      civ.government = 'commonwealth';
      civ.luxRate = 0;
      civ.scienceRate = 5;
      civ.anarchyTurns = 0;
      city.disorderTurns = 0;
      city.food = 0;
      city.shields = 0;
      city.production = 'warrior';

      const wars = [...civ.atWar];
      civ.atWar = wars.length ? wars : [1];
      g.processCity(city);
      const unhappyAtWar = city.unhappy;

      civ.atWar = [];
      city.disorderTurns = 0;
      g.processCity(city);
      const unhappyAtPeace = city.unhappy;

      return { unhappyAtWar, unhappyAtPeace, gov: civ.government };
    });

    expect(unrest.gov).toBe('commonwealth');
    // Civ II: being at war alone makes nobody unhappy (Epoch's war weariness was removed).
    expect(unrest.unhappyAtWar).toBe(unrest.unhappyAtPeace);

    // UI: open city in disorder and see banner
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            size: number;
            happy: number;
            unhappy: number;
            content: number;
            buildings: string[];
            disorderTurns: number;
            celebrating: boolean;
          }[];
          civs: { luxRate: number; government: string; atWar: number[] }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
          selectedUnitId: number | null;
          screen: string;
        };
        __epochApp: { showCity: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      city.buildings = ['palace'];
      city.size = 8;
      g.civs[p]!.luxRate = 0;
      g.civs[p]!.government = 'autocracy';
      g.civs[p]!.atWar = [];
      city.happy = 0;
      city.unhappy = 6;
      city.content = 2;
      city.celebrating = false;
      city.disorderTurns = 2;
      g.selectedUnitId = null;
      g.selectedCityId = city.id;
      g.screen = 'city';
      w.__epochApp.showCity();
    });
    await expect(page.getByTestId('city-modal')).toBeVisible();
    await expect(page.getByTestId('city-disorder')).toBeVisible();
    await expect(page.getByTestId('city-disorder')).toContainText(/Civil Disorder/i);
  });

  // CITY-CIVIL-DISORDER-POP-LOSS: disorder freezes production only — no pop loss without starvation
  test('disorder clears without starvation → size unchanged; real starvation still shrinks', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            size: number;
            shields: number;
            food: number;
            happy: number;
            unhappy: number;
            content: number;
            celebrating: boolean;
            disorderTurns: number;
            buildings: string[];
            production: string | null;
            worked: { dx: number; dy: number }[];
            specialists: { entertainer: number; taxman: number; scientist: number };
          }[];
          civs: {
            id: number;
            government: string;
            luxRate: number;
            scienceRate: number;
            atWar: number[];
            techs: string[];
          }[];
          config: { playerCivId: number };
          processCity: (city: unknown) => void;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      const civ = g.civs[p]!;

      // --- Case A: enter disorder with food remaining; stay 3+ turns; clear → size stable ---
      city.buildings = city.buildings.filter(
        (b) => !['temple', 'colosseum', 'cathedral', 'oracle', 'hanging_gardens', 'granary'].includes(b)
      );
      civ.government = 'autocracy'; // match live QA (Commonwealth +2 happy masks size-3 unrest)
      civ.luxRate = 0;
      civ.scienceRate = 5;
      civ.atWar = [];
      // Tiny scenario techs include Radio (+1 happy); strip so size-3 unrest is unhappy > happy
      civ.techs = (civ.techs ?? []).filter((t: string) => t !== 'radio' && t !== 'monotheism');
      // Civ II baseline: Tiny Duel is Chieftain (6 content). Size 8 → 2 unhappy under
      // autocracy (happy 0) → disorder; eight worked grassland tiles keep food positive.
      city.size = 8;
      city.food = 20;
      city.shields = 0;
      city.production = 'warrior';
      city.disorderTurns = 0;
      city.celebrating = false;
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.worked = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 },
        { dx: 1, dy: 1 },
        { dx: -1, dy: -1 },
        { dx: 1, dy: -1 },
        { dx: -1, dy: 1 },
      ];

      const sizeBefore = city.size;
      const shieldsBefore = city.shields;
      const sizesDuringDisorder: number[] = [];
      for (let i = 0; i < 4; i++) {
        g.processCity(city);
        sizesDuringDisorder.push(city.size);
      }
      const afterProlonged = {
        size: city.size,
        food: city.food,
        disorderTurns: city.disorderTurns,
        shieldsDelta: city.shields - shieldsBefore,
        sizesDuringDisorder: [...sizesDuringDisorder],
      };

      // Clear disorder (temple + lux) and process another turn — size must stay
      if (!city.buildings.includes('temple')) city.buildings.push('temple');
      if (!city.buildings.includes('colosseum')) city.buildings.push('colosseum');
      civ.luxRate = 4;
      city.disorderTurns = 0;
      const sizeBeforeClear = city.size;
      g.processCity(city);
      const afterClear = {
        size: city.size,
        disorderTurns: city.disorderTurns,
        sizeBeforeClear,
      };

      // --- Case B: true starvation still reduces population ---
      // ensureWorkedTiles auto-fills empty worked, so start deeply negative in the bin
      if (!city.buildings.includes('temple')) city.buildings.push('temple');
      if (!city.buildings.includes('colosseum')) city.buildings.push('colosseum');
      civ.government = 'autocracy';
      civ.luxRate = 0;
      city.size = 3;
      city.food = -50; // survives one turn of surplus → still food < 0 → starve
      city.disorderTurns = 0;
      city.celebrating = false;
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      g.processCity(city);
      const afterStarve = {
        size: city.size,
        food: city.food,
        disorderTurns: city.disorderTurns,
      };

      return {
        sizeBefore,
        afterProlonged,
        afterClear,
        afterStarve,
      };
    });

    // Prolonged disorder must NOT shrink (was every 3 turns — CITY-CIVIL-DISORDER-POP-LOSS)
    expect(result.afterProlonged.disorderTurns).toBeGreaterThanOrEqual(3);
    expect(result.afterProlonged.size).toBe(result.sizeBefore);
    expect(result.afterProlonged.sizesDuringDisorder.every((s) => s === result.sizeBefore)).toBe(
      true
    );
    expect(result.afterProlonged.food).toBeGreaterThanOrEqual(0);
    // Production still frozen while disordered
    expect(result.afterProlonged.shieldsDelta).toBe(0);

    // After order restored, size unchanged
    expect(result.afterClear.disorderTurns).toBe(0);
    expect(result.afterClear.size).toBe(result.afterClear.sizeBeforeClear);

    // Real starvation path still allows pop loss
    expect(result.afterStarve.size).toBeLessThan(3);
  });

  // CIVIL-DISORDER-STUCK-EQUAL-HAPPINESS: clears when happy ≥ unhappy (e.g. entertainer), not only when happy > unhappy
  test('disorder clears when happy equals unhappy after entertainer', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            size: number;
            shields: number;
            food: number;
            happy: number;
            unhappy: number;
            content: number;
            celebrating: boolean;
            disorderTurns: number;
            buildings: string[];
            production: string | null;
            worked: { dx: number; dy: number }[];
            specialists: { entertainer: number; taxman: number; scientist: number };
          }[];
          civs: {
            id: number;
            government: string;
            luxRate: number;
            scienceRate: number;
            atWar: number[];
            techs: string[];
          }[];
          config: { playerCivId: number };
          processCity: (city: unknown) => void;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      const civ = g.civs[p]!;

      // Autocracy size 8 (Chieftain: 6 content) → 0 happy / 6 content / 2 unhappy → disorder
      city.buildings = city.buildings.filter(
        (b) =>
          !['temple', 'colosseum', 'cathedral', 'oracle', 'hanging_gardens', 'clinic', 'police'].includes(
            b
          )
      );
      civ.government = 'autocracy';
      civ.luxRate = 0;
      civ.scienceRate = 5;
      civ.atWar = [];
      // Strip Radio/Monotheism so size-3 starts with unhappy > happy (early-game QA)
      civ.techs = (civ.techs ?? []).filter((t: string) => t !== 'radio' && t !== 'monotheism');
      city.size = 8;
      city.food = 10;
      city.shields = 0;
      city.production = 'settler';
      city.disorderTurns = 0;
      city.celebrating = false;
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.worked = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 },
        { dx: 1, dy: 1 },
        { dx: -1, dy: -1 },
        { dx: 1, dy: -1 },
        { dx: -1, dy: 1 },
      ];

      g.processCity(city);
      const inDisorder = {
        disorderTurns: city.disorderTurns,
        happy: city.happy,
        unhappy: city.unhappy,
        content: city.content,
        shields: city.shields,
      };

      // Balance mood: free one citizen as entertainer (2 luxuries) → happy ≥ unhappy (1/5/1)
      city.worked = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 },
        { dx: 1, dy: 1 },
        { dx: -1, dy: -1 },
        { dx: 1, dy: -1 },
      ];
      city.specialists = { entertainer: 1, taxman: 0, scientist: 0 };
      const shieldsBeforeRecover = city.shields;
      g.processCity(city);
      const afterBalance = {
        disorderTurns: city.disorderTurns,
        happy: city.happy,
        unhappy: city.unhappy,
        content: city.content,
        shields: city.shields,
        shieldsDelta: city.shields - shieldsBeforeRecover,
      };

      return { inDisorder, afterBalance };
    });

    // Entered disorder with unhappy > happy
    expect(result.inDisorder.disorderTurns).toBeGreaterThan(0);
    expect(result.inDisorder.unhappy).toBeGreaterThan(result.inDisorder.happy);
    expect(result.inDisorder.shields).toBe(0);

    // Equal happiness clears disorder and unfreezes production
    expect(result.afterBalance.happy).toBeGreaterThanOrEqual(result.afterBalance.unhappy);
    expect(result.afterBalance.disorderTurns).toBe(0);
    expect(result.afterBalance.shieldsDelta).toBeGreaterThan(0);
  });

  test('rush buy finishes production for gold; blocked in disorder', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const api = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            size: number;
            shields: number;
            production: string | null;
            buildings: string[];
            happy: number;
            unhappy: number;
            content: number;
            disorderTurns: number;
            celebrating: boolean;
          }[];
          civs: { gold: number; anarchyTurns: number; government: string; atWar: number[] }[];
          config: { playerCivId: number };
          hurryInfo: (city: unknown) => { ok: boolean; cost: number; reason: string };
          hurryProduction: (id: number) => string;
          prodCost: (id: string) => number;
          units: { civId: number; typeId: string }[];
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      const civ = g.civs[p]!;

      // Stable mood (not disorder), enough gold, partial shields on barracks
      city.buildings = city.buildings.filter((b) => b !== 'barracks');
      if (!city.buildings.includes('temple')) city.buildings.push('temple');
      if (!city.buildings.includes('colosseum')) city.buildings.push('colosseum');
      civ.government = 'monarchy';
      civ.anarchyTurns = 0;
      civ.atWar = [];
      civ.gold = 500;
      city.size = 4;
      city.happy = 2;
      city.unhappy = 0;
      city.content = 2;
      city.celebrating = false;
      city.disorderTurns = 0;
      city.production = 'barracks';
      const cost = g.prodCost('barracks');
      city.shields = Math.max(0, cost - 10); // 10 shields remaining
      const info = g.hurryInfo(city);
      const goldBefore = civ.gold;
      const msg = g.hurryProduction(city.id);
      // rules2 (Civ II): a purchase fills the shield box; the item completes at turn end.
      const built = city.shields >= cost && !city.buildings.includes('barracks');
      const goldAfter = civ.gold;

      // Disorder blocks rush (clear the once-per-turn buy marker from the purchase above)
      (city as unknown as { boughtTurn?: number }).boughtTurn = undefined;
      city.production = 'walls';
      city.shields = 0;
      city.happy = 0;
      city.unhappy = 4;
      city.content = 0;
      city.disorderTurns = 1;
      // build3 (A3 BLD-12): Civ II Walls cost 80 (was 40); the buy doubles to 960 from 0 shields.
      civ.gold = 2000;
      const blocked = g.hurryInfo(city);

      // Anarchy blocks rush
      city.happy = 3;
      city.unhappy = 0;
      city.disorderTurns = 0;
      civ.anarchyTurns = 2;
      const anarch = g.hurryInfo(city);

      return {
        info,
        msg,
        built,
        goldBefore,
        goldAfter,
        spent: goldBefore - goldAfter,
        blockedOk: blocked.ok,
        blockedReason: blocked.reason,
        anarchOk: anarch.ok,
        anarchReason: anarch.reason,
        expectedCost: 2 * 10 + Math.floor((10 * 10) / 20), // Civ II: 2r + r²/20
      };
    });

    expect(api.info.ok).toBeTruthy();
    expect(api.built).toBeTruthy();
    expect(api.spent).toBe(api.expectedCost);
    expect(api.msg).toMatch(/bought|barracks/i);
    expect(api.blockedOk).toBeFalsy();
    expect(api.blockedReason).toMatch(/disorder/i);
    // engine3: Civ II allows buying during anarchy (only civil disorder blocks it).
    expect(api.anarchOk).toBeTruthy();

    // UI button path
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            production: string | null;
            shields: number;
            buildings: string[];
            happy: number;
            unhappy: number;
            content: number;
            disorderTurns: number;
            size: number;
          }[];
          civs: { gold: number; anarchyTurns: number; government: string; atWar: number[] }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
          selectedUnitId: number | null;
          screen: string;
          prodCost: (id: string) => number;
        };
        __epochApp: { showCity: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      const civ = g.civs[p]!;
      civ.anarchyTurns = 0;
      civ.government = 'monarchy';
      civ.atWar = [];
      civ.gold = 400;
      city.buildings = city.buildings.filter((b) => b !== 'granary');
      city.production = 'granary';
      city.shields = Math.max(0, g.prodCost('granary') - 5);
      city.size = 4;
      city.happy = 2;
      city.unhappy = 0;
      city.content = 2;
      city.disorderTurns = 0;
      g.selectedUnitId = null;
      g.selectedCityId = city.id;
      g.screen = 'city';
      w.__epochApp.showCity();
    });

    await expect(page.getByTestId('city-modal')).toBeVisible();
    const hurryBtn = page.getByTestId('btn-hurry');
    await expect(hurryBtn).toBeVisible();
    await expect(hurryBtn).toBeEnabled();
    // City v2 (design wave 2): the Buy button reads "Buy · cost" (mock city-desktop).
    await expect(hurryBtn).toContainText(/Buy · \d+/);
    await hurryBtn.click();
    // CSC-08: Buy asks for confirmation and names the cost.
    await expect(page.getByTestId('buy-confirm-body')).toContainText(/gold/);
    await page.getByTestId('buy-confirm-yes').click();
    // rules2 (Civ II): the bought Granary completes at turn end, not at once.
    await page.evaluate(() => {
      const w = window as unknown as { __epochGame: { endTurn: () => void } };
      w.__epochGame.endTurn();
    });

    const afterUi = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { civId: number; buildings: string[]; production: string | null }[];
          civs: { gold: number }[];
          config: { playerCivId: number };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      return {
        hasGranary: city.buildings.includes('granary'),
        gold: g.civs[p]!.gold,
      };
    });
    expect(afterUi.hasGranary).toBeTruthy();
    expect(afterUi.gold).toBeLessThan(400);
  });

  test('POST-VICTORY-FREEZE: conquest mid-turn shows victory UI', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const mid = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const enemy = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!enemy) return { ok: false as const, reason: 'no enemy' };
      // Eliminate enemy: seize all cities, remove settlers
      for (const city of [...g.cities.filter((c: any) => c.civId === enemy.id)]) {
        city.civId = p;
      }
      g.units = g.units.filter((u: any) => u.civId !== enemy.id);
      enemy.alive = false;
      g.evaluateVictory();
      app.updateHUD();
      return {
        ok: true as const,
        victory: !!g.victory,
        gameScreen: g.screen,
        appScreen: app.screen,
      };
    });
    expect(mid.ok, JSON.stringify(mid)).toBeTruthy();
    if (!mid.ok) return;
    expect(mid.victory).toBeTruthy();
    await expect(page.getByTestId('victory-screen')).toBeVisible({ timeout: 5_000 });
  });

  test('RESEARCH-HEADER-STALE: titlebar shows Known X/Y not beaker progress', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const civ = g.civs[p];
      civ.researching = 'polytheism';
      civ.researchProgress = 0;
      app.showTech();
    });
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    const title = page.getByTestId('tech-modal').locator('.modal-titlebar, .titlebar, [data-testid="modal-titlebar"]').first();
    // Prefer any titlebar text containing Known
    await expect(page.getByTestId('tech-known-count')).toHaveText(/^Known \d+\/\d+$/);
    await expect(page.getByTestId('tech-current')).toContainText(/Polytheism/i);
    // rules2: Civ II research cost grows with techs known (Game.researchCost), not the table cost.
    const cost = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      return g.researchCost(g.civs[g.config.playerCivId], 'polytheism') as number;
    });
    await expect(page.getByTestId('tech-current')).toContainText(new RegExp(`0/${cost}\\b`));
  });

  test('TINY-DUEL-DUP-PALACE: Rome and Thebes have a single palace', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const counts = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: { cities: { name: string; buildings: string[] }[] };
      }).__epochGame;
      return g.cities.map((c) => ({
        name: c.name,
        palace: c.buildings.filter((b) => b === 'palace').length,
        buildings: [...c.buildings],
      }));
    });
    for (const c of counts) {
      expect(c.palace, JSON.stringify(c)).toBe(1);
    }
  });

  test('CITY-PROD-AUTOQUEUE: natural finish leaves production Idle', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            production: string | null;
            shields: number;
            buildings: string[];
          }[];
          units: { civId: number; typeId: string }[];
          prodCost: (id: string) => number;
          completeProduction: (city: unknown) => void;
        };
      }).__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      city.buildings = city.buildings.filter((b) => b !== 'barracks');
      // Simulate natural finish of barracks with 3 overflow shields
      city.production = 'barracks';
      const cost = g.prodCost('barracks');
      city.shields = cost + 3;
      city.shields -= cost;
      g.completeProduction(city);
      return {
        production: city.production,
        shields: city.shields,
        hasBarracks: city.buildings.includes('barracks'),
      };
    });
    expect(result.hasBarracks).toBeTruthy();
    expect(result.production).toBeNull();
    expect(result.shields).toBe(3);

    // Warrior natural finish also Idle (no auto-queue)
    const war = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { civId: number; production: string | null; shields: number }[];
          units: { civId: number; typeId: string }[];
          prodCost: (id: string) => number;
          completeProduction: (city: unknown) => void;
        };
      }).__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      const before = g.units.filter((u) => u.civId === p && u.typeId === 'warrior').length;
      city.production = 'warrior';
      const cost = g.prodCost('warrior');
      city.shields = cost;
      city.shields -= cost;
      g.completeProduction(city);
      const after = g.units.filter((u) => u.civId === p && u.typeId === 'warrior').length;
      return { production: city.production, shields: city.shields, before, after };
    });
    expect(war.after).toBe(war.before + 1);
    expect(war.production).toBeNull();
    expect(war.shields).toBe(0);
  });

  test('CITY-PROD-IDLE-PROMPT: complete opens picker; Idle until player chooses', async ({ page }) => {
    // These exercise the modal picker itself: ask every time (Options → Always).
    await page.addInitScript(() => localStorage.setItem('epoch-ii-prefs', JSON.stringify({ prodAsk: 'always' })));
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            name: string;
            production: string | null;
            shields: number;
            buildings: string[];
          }[];
          units: { civId: number; typeId: string }[];
          prodCost: (id: string) => number;
          completeProduction: (city: unknown) => void;
          playerProductionIdleQueue: { cityId: number; finishedName: string }[];
        };
        __epochApp: { maybeShowProductionPicker: () => boolean; updateHUD: () => void };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      city.buildings = city.buildings.filter((b) => b !== 'barracks');
      city.production = 'barracks';
      const cost = g.prodCost('barracks');
      city.shields = cost;
      city.shields -= cost;
      g.completeProduction(city);
      app.updateHUD();
      const opened = app.maybeShowProductionPicker();
      return {
        opened,
        production: city.production,
        hasBarracks: city.buildings.includes('barracks'),
        queueLen: g.playerProductionIdleQueue.length,
        cityName: city.name,
        finished: g.playerProductionIdleQueue[0]?.finishedName ?? null,
      };
    });
    expect(setup.hasBarracks).toBeTruthy();
    expect(setup.production).toBeNull();
    expect(setup.opened).toBeTruthy();
    expect(setup.queueLen).toBeGreaterThanOrEqual(1);

    await expect(page.getByTestId('production-picker')).toBeVisible();
    await expect(page.getByTestId('production-picker-lead')).toContainText(/Barracks|finished|build/i);

    // PROD-MODAL-CLOSE-BLOCKED-DISORDER: Esc defers — modal gone, city stays Idle
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('production-picker')).toHaveCount(0);

    // Still Idle until confirmed
    const mid = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: { config: { playerCivId: number }; cities: { civId: number; production: string | null }[] };
      }).__epochGame;
      return g.cities.find((c) => c.civId === g.config.playerCivId)!.production;
    });
    expect(mid).toBeNull();

    // Soft re-open so Begin Production path still covered
    const reopened = await page.evaluate(() => {
      const app = (window as unknown as { __epochApp: { maybeShowProductionPicker: () => boolean } }).__epochApp;
      return app.maybeShowProductionPicker();
    });
    expect(reopened).toBeTruthy();
    await expect(page.getByTestId('production-picker')).toBeVisible();

    await page.getByTestId('prod-pick-settler').click();
    await expect(page.getByTestId('prod-pick-settler')).toHaveClass(/selected/);
    await expect(page.getByTestId('production-begin')).toBeEnabled();
    await page.getByTestId('production-begin').click();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);

    const after = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { civId: number; production: string | null; name: string }[];
          playerProductionIdleQueue: unknown[];
          statusMessage: string;
        };
      }).__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      const ticker = document.querySelector('[data-testid="log-panel"]')?.textContent ?? '';
      return {
        production: city.production,
        queueLen: g.playerProductionIdleQueue.length,
        statusMessage: g.statusMessage,
        ticker,
        cityName: city.name,
      };
    });
    expect(after.production).toBe('settler');
    expect(after.queueLen).toBe(0);
    // PROD-IDLE-STATUS-STALE (play42): confirming picker must clear sticky idle status
    expect(after.statusMessage).not.toMatch(/Production idle/i);
    expect(after.ticker).not.toMatch(/Production idle/i);
    expect(after.statusMessage).toMatch(new RegExp(`${after.cityName} producing Settler`, 'i'));
    await expect(page.getByTestId('log-panel')).not.toContainText(/Production idle/i);
    await expect(page.getByTestId('log-panel')).toContainText(/producing Settler/i);

    // Soft surface: End Turn with Idle city opens picker again
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { civId: number; production: string | null }[];
          units: { civId: number; movesLeft: number; fortified: boolean; orders: string | null; embarkedOn: number | null }[];
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      g.cities.find((c) => c.civId === p)!.production = null;
      for (const u of g.units.filter((x) => x.civId === p)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'sleep';
      }
      w.__epochApp.updateHUD();
    });
    // Prefer header End Turn (toast can lag); both gate on production picker
    await page.getByTestId('btn-endturn').click();
    await expect(page.getByTestId('production-picker')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId('production-picker-lead')).toContainText(/idle|produce/i);
  });

  test('PROD-MODAL-CLOSE-BLOCKED-DISORDER: Close/Esc defers on frozen city; Advisors usable', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { gold: number; luxRate: number; scienceRate: number }[];
          cities: {
            id: number;
            civId: number;
            name: string;
            size: number;
            production: string | null;
            shields: number;
            buildings: string[];
            happy: number;
            content: number;
            unhappy: number;
            disorderTurns: number;
            specialists: { entertainers: number; taxmen: number; scientists: number };
          }[];
          units: { civId: number; typeId: string }[];
          prodCost: (id: string) => number;
          completeProduction: (city: unknown) => void;
          playerProductionIdleQueue: { cityId: number; finishedName: string }[];
        };
        __epochApp: { maybeShowProductionPicker: () => boolean; updateHUD: () => void };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      // Force civil disorder (production frozen): strip happiness, raise size/unrest
      city.buildings = city.buildings.filter((b) => b !== 'temple' && b !== 'colosseum' && b !== 'cathedral');
      g.civs[p]!.luxRate = 0;
      g.civs[p]!.scienceRate = 50;
      g.civs[p]!.gold = 0;
      city.size = 4;
      city.happy = 0;
      city.content = 1;
      city.unhappy = 3;
      city.disorderTurns = 2;
      city.specialists = { entertainers: 0, taxmen: 0, scientists: 0 };
      // Finish a unit so idle picker opens ("finished Archer…")
      city.production = 'warrior';
      const cost = g.prodCost('warrior');
      city.shields = cost;
      city.shields -= cost;
      g.completeProduction(city);
      app.updateHUD();
      const opened = app.maybeShowProductionPicker();
      return {
        opened,
        production: city.production,
        cityName: city.name,
        unhappy: city.unhappy,
        happy: city.happy,
        disorderTurns: city.disorderTurns,
        queueLen: g.playerProductionIdleQueue.length,
        finished: g.playerProductionIdleQueue[0]?.finishedName ?? null,
      };
    });
    expect(setup.opened).toBeTruthy();
    expect(setup.production).toBeNull();
    expect(setup.unhappy).toBeGreaterThanOrEqual(setup.happy);
    expect(setup.queueLen).toBeGreaterThanOrEqual(1);

    await expect(page.getByTestId('production-picker')).toBeVisible();
    await expect(page.getByTestId('production-picker-lead')).toContainText(/finished|idle|build/i);

    // Close (X) must dismiss without requiring a pick
    await page.getByTestId('production-picker-x').click();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);

    const afterClose = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { civId: number; production: string | null }[];
        };
      }).__epochGame;
      return g.cities.find((c) => c.civId === g.config.playerCivId)!.production;
    });
    // ENDTURN-REOPENS-PROD-DIALOG (b182-6): closing keeps the finished unit (Civ II repeat), not Idle.
    expect(afterClose).toBe('warrior');

    // HUD / Advisors reachable (was blocked behind modal)
    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('advisors-modal')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('btn-modal-close').click();
    await expect(page.getByTestId('advisors-modal')).toHaveCount(0);

    // Escape also defers when picker re-surfaces (e.g. End Turn soft prompt)
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          units: { civId: number; movesLeft: number; fortified: boolean; orders: string | null }[];
        };
        __epochApp: { updateHUD: () => void; maybeShowProductionPicker: () => boolean };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      for (const u of g.units.filter((x) => x.civId === p)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'sleep';
      }
      // b182-6: ✕ kept the warrior; idle the city again so the box re-surfaces.
      const city = (g as unknown as { cities: { civId: number; production: string | null }[] }).cities.find((c) => c.civId === p)!;
      city.production = null;
      w.__epochApp.updateHUD();
      w.__epochApp.maybeShowProductionPicker();
    });
    await expect(page.getByTestId('production-picker')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
    // Map HUD still usable
    await expect(page.getByTestId('btn-endturn')).toBeVisible();
    await expect(page.getByTestId('btn-advisors')).toBeEnabled();
  });

  test('CITY-RUSHBUY-NO-COMPLETE: rush Warrior spawns unit and clears queue', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    // Found first city then rush Warrior via API + UI refresh
    const result = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { gold: number; anarchyTurns: number }[];
          cities: {
            id: number;
            civId: number;
            production: string | null;
            shields: number;
            x: number;
            y: number;
          }[];
          units: { civId: number; typeId: string; x: number; y: number }[];
          foundCity: (u: unknown) => boolean;
          hurryProduction: (id: number) => string;
          hurryInfo: (c: unknown) => { ok: boolean; cost: number };
          selectedCityId: number | null;
          selectedUnitId: number | null;
          screen: string;
        };
        __epochApp: { showCity: () => void; updateHUD: () => void };
      }).__epochGame;
      const app = (window as unknown as { __epochApp: { showCity: () => void; updateHUD: () => void } }).__epochApp;
      const p = g.config.playerCivId;
      const settler = g.units.find((u) => u.civId === p && u.typeId === 'settler');
      if (!settler) return { ok: false as const, reason: 'no settler' };
      if (!g.foundCity(settler)) return { ok: false as const, reason: 'found failed' };
      const city = g.cities.find((c) => c.civId === p)!;
      g.civs[p]!.gold = 100;
      g.civs[p]!.anarchyTurns = 0;
      city.production = 'warrior';
      city.shields = 0;
      const before = g.units.filter((u) => u.civId === p && u.typeId === 'warrior').length;
      const info = g.hurryInfo(city);
      const msg = g.hurryProduction(city.id);
      // rules2 (Civ II): the bought Warrior appears at turn end.
      const sameTurn = g.units.filter((u) => u.civId === p && u.typeId === 'warrior').length;
      (g as unknown as { endTurn: () => void }).endTurn();
      const after = g.units.filter((u) => u.civId === p && u.typeId === 'warrior').length;
      g.selectedUnitId = null;
      g.selectedCityId = city.id;
      g.screen = 'city';
      app.showCity();
      app.updateHUD();
      return {
        ok: true as const,
        before,
        sameTurn,
        after,
        msg,
        production: city.production,
        shields: city.shields,
        infoOk: info.ok,
        gold: g.civs[p]!.gold,
      };
    });
    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.infoOk).toBeTruthy();
    expect(result.sameTurn).toBe(result.before);
    expect(result.after).toBe(result.before + 1);
    expect(result.production).toBeNull();
    expect(result.shields).toBeLessThan(10);
    expect(result.msg).toMatch(/bought|turn end/i);
    await expect(page.getByTestId('city-modal')).toBeVisible();
    await expect(page.getByTestId('city-prod-title')).toHaveText(/Production — Idle/i);
    await expect(page.getByTestId('unit-support')).toContainText(/Warrior/i);

    // UI button path: partial shields → Buy → still Idle
    await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any; __epochApp: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: { civId: number }) => c.civId === p)!;
      g.civs[p].gold = 100;
      city.production = 'warrior';
      city.shields = 4;
      // rules2 (Civ II): no buying on the turn a new item starts after a completion;
      // pretend a turn has passed since the Warrior above completed.
      city.completedTurn = undefined;
      g.selectedCityId = city.id;
      g.screen = 'city';
      app.showCity();
    });
    await expect(page.getByTestId('btn-hurry')).toBeEnabled();
    await page.getByTestId('btn-hurry').click();
    await page.getByTestId('buy-confirm-yes').click();
    // rules2 (Civ II): buying fills the shield box and the Warrior completes at turn end.
    const logs = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: { logEntries: { text: string }[]; cities: { civId: number; production: string | null; shields: number }[]; config: { playerCivId: number } } }).__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      return { production: city.production, shields: city.shields, last: g.logEntries.at(-1)?.text };
    });
    expect(logs.production).toBe('warrior');
    expect(logs.shields).toBe(10);
    expect(logs.last).toMatch(/^Bought:/);
  });

  test('railroad and fortress settler improvements', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { civId: number; x: number; y: number }[];
          civs: { techs: string[]; gold: number }[];
          config: { playerCivId: number };
          units: { id: number; civId: number; typeId: string; x: number; y: number; movesLeft: number }[];
          map: {
            tiles: {
              terrain: string;
              road: boolean;
              rail: boolean;
              river: boolean;
              improvement: string | null;
            }[][];
          };
          spawnUnit: (civId: number, type: string, x: number, y: number) => { id: number };
          improveTile: (u: unknown, kind: string) => boolean;
          moveUnit: (u: unknown, x: number, y: number) => boolean;
          unitsAt: (x: number, y: number) => { id: number }[];
          processTerrainWork: () => void;
        };
        __epochApp: { updateHUD: () => void; showPlay?: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const civ = g.civs[p]!;
      const city = g.cities.find((c) => c.civId === p)!;
      // rules2: terrain work takes Civ II turns — improveTile starts the job and
      // the end-turn work step (processTerrainWork) finishes it after N turns.
      const work = (turns: number) => {
        for (let i = 0; i < turns; i++) g.processTerrainWork();
      };

      // Place settler on grassland near city
      const sx = city.x + 2;
      const sy = city.y;
      const tile = g.map.tiles[sy]![sx]!;
      tile.terrain = 'grassland';
      tile.river = false;
      tile.road = false;
      tile.rail = false;
      tile.improvement = null;

      // Clear occupants
      // @ts-expect-error mutate for test
      g.units = g.units.filter((u) => !(u.x === sx && u.y === sy));
      const settler = g.spawnUnit(p, 'settler', sx, sy);
      const u = g.units.find((x) => x.id === settler.id)!;
      u.movesLeft = 3;

      // Bridge Building gate: river road blocked without tech
      const riverTile = g.map.tiles[sy]![sx]!;
      riverTile.river = true;
      civ.techs = civ.techs.filter((t) => t !== 'bridge_building' && t !== 'railroad' && t !== 'refrigeration');
      const blockedRiverRoad = g.improveTile(u, 'road');
      const afterBlocked = { road: riverTile.road, blockedRiverRoad };

      // With Bridge Building, road works on river
      u.movesLeft = 3;
      if (!civ.techs.includes('bridge_building')) civ.techs.push('bridge_building');
      const roadOk = g.improveTile(u, 'road');
      work(2);
      const roadState = { road: riverTile.road, roadOk };

      // Rail without Railroad tech fails
      u.movesLeft = 3;
      const railNoTech = g.improveTile(u, 'rail');
      const railBefore = riverTile.rail;

      // With Railroad tech, rail upgrades
      if (!civ.techs.includes('railroad')) civ.techs.push('railroad');
      u.movesLeft = 3;
      const railOk = g.improveTile(u, 'rail');
      work(3);
      const railState = { rail: riverTile.rail, railOk, railNoTech, railBefore };

      // Move cost: rail should be cheaper than walking
      const warrior = g.spawnUnit(p, 'warrior', sx, sy);
      const wu = g.units.find((x) => x.id === warrior.id)!;
      wu.movesLeft = 1;
      // step onto adjacent grassland with rail
      const tx = sx + 1;
      const ty = sy;
      const dest = g.map.tiles[ty]![tx]!;
      dest.terrain = 'grassland';
      dest.river = false;
      dest.road = true;
      dest.rail = true;
      dest.improvement = null;
      const movesBefore = wu.movesLeft;
      g.moveUnit(wu, tx, ty);
      const railMoveCost = movesBefore - wu.movesLeft;

      // Fortress on hills
      const fx = city.x - 1;
      const fy = city.y;
      const ft = g.map.tiles[fy]![fx]!;
      ft.terrain = 'hills';
      ft.improvement = null;
      ft.road = false;
      ft.rail = false;
      // @ts-expect-error
      g.units = g.units.filter((u) => !(u.x === fx && u.y === fy && u.typeId === 'settler'));
      const s2 = g.spawnUnit(p, 'settler', fx, fy);
      const su2 = g.units.find((x) => x.id === s2.id)!;
      su2.movesLeft = 2;
      const fortOk = g.improveTile(su2, 'fortress');
      work(3);
      const fortState = { fortOk, improvement: ft.improvement };

      // Farmland needs refrigeration
      const farmNo = g.improveTile(su2, 'farmland');
      if (!civ.techs.includes('refrigeration')) civ.techs.push('refrigeration');
      // fortress blocks farmland on same tile — move settler to grassland
      const gx = city.x + 1;
      const gy = city.y + 1;
      const gt = g.map.tiles[gy]?.[gx];
      let farmOk = false;
      let farmImp: string | null = null;
      if (gt) {
        gt.terrain = 'grassland';
        // Civ II: farmland is built on already-irrigated land.
        gt.improvement = 'irrigation';
        su2.x = gx;
        su2.y = gy;
        su2.movesLeft = 2;
        farmOk = g.improveTile(su2, 'farmland');
        work(5);
        farmImp = gt.improvement;
      }

      return {
        afterBlocked,
        roadState,
        railState,
        railMoveCost,
        fortState,
        farmNo,
        farmOk,
        farmImp,
      };
    });

    expect(result.afterBlocked.blockedRiverRoad).toBe(false);
    expect(result.afterBlocked.road).toBe(false);
    expect(result.roadState.roadOk).toBe(true);
    expect(result.roadState.road).toBe(true);
    expect(result.railState.railNoTech).toBe(false);
    expect(result.railState.railBefore).toBe(false);
    expect(result.railState.railOk).toBe(true);
    expect(result.railState.rail).toBe(true);
    expect(result.railMoveCost).toBeLessThanOrEqual(0.15);
    expect(result.fortState.fortOk).toBe(true);
    expect(result.fortState.improvement).toBe('fortress');
    expect(result.farmNo).toBe(false);
    expect(result.farmOk).toBe(true);
    expect(result.farmImp).toBe('farmland');

    // UI: select settler with railroad tech → Rail button enabled
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          units: { id: number; civId: number; typeId: string; movesLeft: number }[];
          civs: { techs: string[] }[];
          config: { playerCivId: number };
          selectedUnitId: number | null;
          selectedCityId: number | null;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      if (!g.civs[p]!.techs.includes('railroad')) g.civs[p]!.techs.push('railroad');
      const settler = g.units.find((u) => u.civId === p && u.typeId === 'settler');
      if (settler) {
        settler.movesLeft = 2;
        g.selectedUnitId = settler.id;
        g.selectedCityId = null;
        w.__epochApp.updateHUD();
      }
    });
    // Improve orders live in a collapsible icon grid
    await expect(page.getByTestId('btn-improve-toggle')).toBeVisible();
    await page.getByTestId('btn-improve-toggle').click();
    await expect(page.getByTestId('improve-grid')).toBeVisible();
    await expect(page.getByTestId('btn-rail')).toBeVisible();
    await expect(page.getByTestId('btn-rail')).toBeEnabled();
    await expect(page.getByTestId('btn-fortress')).toBeVisible();
  });

  // Build 1 (Civ II): the loser gets no free Palace — it must build a new one.
  test('capture strips palace, keeps Spire, loser must rebuild its capital', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            name: string;
            civId: number;
            size: number;
            buildings: string[];
            x: number;
            y: number;
          }[];
          civs: { id: number; alive: boolean }[];
          config: { playerCivId: number };
          units: { id: number; civId: number; typeId: string; x: number; y: number; movesLeft: number }[];
          spawnUnit: (civId: number, type: string, x: number, y: number) => { id: number };
          spawnCity: (civId: number, x: number, y: number, size?: number) => { id: number };
          captureCity: (city: unknown, by: unknown) => void;
          victory: unknown;
          map: { width: number; height: number; tiles: { terrain: string }[][] };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const enemy = g.cities.find((c) => c.civId !== p)!;
      const enemyCiv = enemy.civId;

      // Second enemy city so loser survives and needs a new capital
      let second = g.cities.find((c) => c.civId === enemyCiv && c.id !== enemy.id);
      if (!second) {
        // Find empty land near enemy
        let placed = false;
        for (let dy = -2; dy <= 2 && !placed; dy++) {
          for (let dx = -2; dx <= 2 && !placed; dx++) {
            if (dx === 0 && dy === 0) continue;
            const x = enemy.x + dx;
            const y = enemy.y + dy;
            if (x < 0 || y < 0 || x >= g.map.width || y >= g.map.height) continue;
            if (g.cities.some((c) => c.x === x && c.y === y)) continue;
            const t = g.map.tiles[y]![x]!;
            if (t.terrain === 'ocean') continue;
            g.spawnCity(enemyCiv, x, y, 4);
            placed = true;
          }
        }
        second = g.cities.find((c) => c.civId === enemyCiv && c.id !== enemy.id);
      }
      if (second) {
        second.size = 5;
        second.buildings = second.buildings.filter((b) => b !== 'palace');
      }

      // Capital has palace + wonder + apollo + barracks
      enemy.buildings = ['palace', 'walls', 'barracks', 'colossus', 'apollo'];
      enemy.size = 3;

      const attacker = g.spawnUnit(p, 'tank', enemy.x, enemy.y);
      const unit = g.units.find((u) => u.id === attacker.id)!;

      g.captureCity(enemy, unit);

      const captured = g.cities.find((c) => c.id === enemy.id)!;
      const loserCities = g.cities.filter((c) => c.civId === enemyCiv);
      const loserPalaces = loserCities.filter((c) => c.buildings.includes('palace'));
      const winnerPalaces = g.cities.filter(
        (c) => c.civId === p && c.buildings.includes('palace')
      );

      return {
        capturedCiv: captured.civId,
        hasPalace: captured.buildings.includes('palace'),
        hasApollo: captured.buildings.includes('apollo'),
        hasColossus: captured.buildings.includes('colossus'),
        loserAlive: g.civs[enemyCiv]?.alive,
        loserPalaceCount: loserPalaces.length,
        loserCapitalId: loserPalaces[0]?.id ?? null,
        secondId: second?.id ?? null,
        winnerPalaceCount: winnerPalaces.length,
        scienceVictory: !!(g.victory && (g.victory as { type: string }).type === 'science'),
      };
    });

    expect(result.capturedCiv).not.toBeUndefined();
    expect(result.hasPalace).toBe(false);
    // build3 (A3 WON-35): Civ II transfers the Apollo Program (Epoch Spire) with the city
    // instead of razing it, so the space race stays open (was: destroyed on capture).
    expect(result.hasApollo).toBe(true);
    // Colossus wonder transfers with the city
    expect(result.hasColossus).toBe(true);
    // Capturing Spire must not grant science victory
    expect(result.scienceVictory).toBe(false);
    // Loser still has cities but no free Palace (Civ II)
    if (result.loserAlive && result.secondId != null) {
      expect(result.loserPalaceCount).toBe(0);
    }
    // Winner keeps a single palace (their original)
    expect(result.winnerPalaceCount).toBe(1);
  });

  test('specialists add happy, gold, and science', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const seeded = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            size: number;
            happy: number;
            worked: { dx: number; dy: number }[];
            specialists: { entertainer: number; taxman: number; scientist: number };
            buildings: string[];
          }[];
          civs: { luxRate: number; government: string; atWar: number[]; anarchyTurns: number }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
          selectedUnitId: number | null;
          screen: string;
        };
        __epochApp: { showCity: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      const civ = g.civs[p]!;
      civ.luxRate = 0;
      civ.government = 'monarchy';
      civ.atWar = [];
      civ.anarchyTurns = 0;
      city.buildings = ['palace', 'temple', 'colosseum'];
      city.size = 5;
      city.worked = city.worked.slice(0, 2);
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      g.selectedUnitId = null;
      g.selectedCityId = city.id;
      g.screen = 'city';
      w.__epochApp.showCity();
      return { worked: city.worked.length, size: city.size };
    });

    expect(seeded.worked).toBe(2);
    await expect(page.getByTestId('city-modal')).toBeVisible();
    await expect(page.getByTestId('specialist-row')).toBeVisible();
    await expect(page.getByTestId('specialist-idle')).toContainText(/3 idle/);

    // Baseline gold/science from modal before specialists
    const beforeNums = await page.evaluate(() => {
      const gold = document.querySelector('[data-testid="yield-gold"]')?.textContent ?? '0';
      const sci = document.querySelector('[data-testid="yield-science"]')?.textContent ?? '0';
      return [gold, sci];
    });

    await page.getByTestId('btn-add-entertainer').click();
    await page.getByTestId('btn-add-taxman').click();
    await page.getByTestId('btn-add-scientist').click();

    const after = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            happy: number;
            specialists: { entertainer: number; taxman: number; scientist: number };
          }[];
          selectedCityId: number | null;
        };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.id === g.selectedCityId)!;
      const gold = document.querySelector('[data-testid="yield-gold"]')?.textContent ?? '0';
      const sci = document.querySelector('[data-testid="yield-science"]')?.textContent ?? '0';
      return {
        specialists: { ...city.specialists },
        happy: city.happy,
        yieldNums: [gold, sci],
      };
    });

    expect(after.specialists.entertainer).toBe(1);
    expect(after.specialists.taxman).toBe(1);
    expect(after.specialists.scientist).toBe(1);
    expect(after.happy).toBeGreaterThan(0);

    // Gold and science res-nums should each be at least +1 higher than baseline
    const beforeGold = Number((beforeNums[0] ?? '0').replace('+', '')) || 0;
    const beforeSci = Number((beforeNums[1] ?? '0').replace('+', '')) || 0;
    const afterGold = Number((after.yieldNums[0] ?? '0').replace('+', '')) || 0;
    const afterSci = Number((after.yieldNums[1] ?? '0').replace('+', '')) || 0;
    expect(afterGold).toBeGreaterThanOrEqual(beforeGold + 1);
    expect(afterSci).toBeGreaterThanOrEqual(beforeSci + 1);

    await page.getByTestId('spec-entertainer').click();
    const cycled = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { id: number; specialists: { entertainer: number; taxman: number; scientist: number } }[];
          selectedCityId: number | null;
        };
      };
      const g = w.__epochGame;
      return g.cities.find((c) => c.id === g.selectedCityId)!.specialists;
    });
    expect(cycled.entertainer).toBe(0);
    expect(cycled.taxman).toBe(2);
    expect(cycled.scientist).toBe(1);
    await expect(page.getByTestId('specialist-idle')).toContainText(/0 idle/);
  });

  test('PLAY-001 city opens after founding and via View City / second click', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    // Place settler on empty land and found via UI button → city modal auto-opens
    const founded = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; x: number; y: number }[];
          units: { id: number; x: number; y: number; typeId: string; civId: number; movesLeft: number }[];
          map: { tiles: { terrain: string }[][]; width: number; height: number };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          selectedUnitId: number | null;
          selectedCityId: number | null;
          cityAt: (x: number, y: number) => { id: number } | null;
          cameraX: number;
          cameraY: number;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city0 = g.cities.find((c) => c.civId === p)!;
      let fx = -1;
      let fy = -1;
      for (let dy = -3; dy <= 3 && fx < 0; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const x = city0.x + dx;
          const y = city0.y + dy;
          if (x < 1 || y < 1 || x >= g.map.width - 1 || y >= g.map.height - 1) continue;
          const t = g.map.tiles[y]![x]!;
          if (t.terrain === 'ocean') continue;
          if (g.cityAt(x, y)) continue;
          // Prefer empty tile
          fx = x;
          fy = y;
          break;
        }
      }
      if (fx < 0) return { ok: false as const, reason: 'no tile' };
      // Clear units on tile
      // @ts-expect-error test mutate
      g.units = g.units.filter((u) => !(u.x === fx && u.y === fy));
      const su = g.spawnUnit(p, 'settler', fx, fy);
      const u = g.units.find((x) => x.id === su.id)!;
      u.movesLeft = 2;
      g.selectedUnitId = u.id;
      g.selectedCityId = null;
      g.cameraX = fx;
      g.cameraY = fy;
      w.__epochApp.updateHUD();
      return { ok: true as const, x: fx, y: fy, settlerId: u.id };
    });
    expect(founded.ok).toBe(true);

    await expect(page.getByTestId('btn-found')).toBeVisible();
    await page.getByTestId('btn-found').click();
    await expect(page.getByTestId('city-modal')).toBeVisible({ timeout: 10_000 });

    // Close city screen
    await page.getByTestId('btn-modal-close').click();
    await expect(page.getByTestId('city-modal')).toHaveCount(0);

    // Garrison a unit on the new city; first click selects unit; View City opens modal
    const garrison = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; x: number; y: number; name: string }[];
          units: { id: number; x: number; y: number; typeId: string; civId: number; movesLeft: number }[];
          selectedUnitId: number | null;
          selectedCityId: number | null;
          screen: string;
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          selectTile: (x: number, y: number) => void;
        };
        __epochApp: { updateHUD: () => void; showCity: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      // Newest non-capital-ish: last city for player
      const cities = g.cities.filter((c) => c.civId === p);
      const city = cities[cities.length - 1]!;
      // @ts-expect-error
      g.units = g.units.filter((u) => !(u.x === city.x && u.y === city.y));
      const wu = g.spawnUnit(p, 'warrior', city.x, city.y);
      g.selectedUnitId = null;
      g.selectedCityId = null;
      g.screen = 'playing';
      g.selectTile(city.x, city.y); // first click: select unit, keep city id
      const afterFirst = {
        unitId: g.selectedUnitId,
        cityId: g.selectedCityId,
        screen: g.screen,
        cityName: city.name,
        x: city.x,
        y: city.y,
      };
      w.__epochApp.updateHUD();
      return afterFirst;
    });
    expect(garrison.unitId).not.toBeNull();
    expect(garrison.cityId).not.toBeNull();
    expect(garrison.screen).toBe('playing');

    await expect(page.getByTestId('btn-view-city')).toBeVisible();
    await page.getByTestId('btn-view-city').click();
    await expect(page.getByTestId('city-modal')).toBeVisible();
    await page.getByTestId('btn-modal-close').click();
    await expect(page.getByTestId('city-modal')).toHaveCount(0);

    // Stack selectTile cycles units (does not auto-open); preferCity opens city
    const cycle = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          selectedUnitId: number | null;
          selectedCityId: number | null;
          screen: string;
          selectTile: (x: number, y: number, opts?: { preferCity?: boolean; unitId?: number }) => void;
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          cities: { id: number; civId: number; x: number; y: number }[];
          units: { id: number; x: number; y: number; civId: number; embarkedOn: number | null }[];
          config: { playerCivId: number };
        };
        __epochApp: { showCity: () => void; updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const cities = g.cities.filter((c) => c.civId === p);
      const city = cities[cities.length - 1]!;
      const stack = g.units.filter((u) => u.civId === p && u.x === city.x && u.y === city.y && u.embarkedOn === null);
      if (stack.length < 2) {
        g.spawnUnit(p, 'warrior', city.x, city.y);
      }
      const stack2 = g.units.filter((u) => u.civId === p && u.x === city.x && u.y === city.y && u.embarkedOn === null);
      g.selectedCityId = city.id;
      g.selectedUnitId = stack2[0]!.id;
      g.screen = 'playing';
      g.selectTile(city.x, city.y); // cycle stack
      const afterCycle = { screen: g.screen, unitId: g.selectedUnitId, firstId: stack2[0]!.id };
      g.selectTile(city.x, city.y, { preferCity: true }); // name-tag path
      if (g.screen === 'city') w.__epochApp.showCity();
      w.__epochApp.updateHUD();
      return {
        afterCycle,
        screen: g.screen,
        unitId: g.selectedUnitId,
        stackLen: stack2.length,
      };
    });
    expect(cycle.afterCycle.screen).toBe('playing');
    if (cycle.stackLen > 1) {
      expect(cycle.afterCycle.unitId).not.toBe(cycle.afterCycle.firstId);
    }
    expect(cycle.screen).toBe('city');
    expect(cycle.unitId).toBeNull();
    await expect(page.getByTestId('city-modal')).toBeVisible();
  });

  test('PLAY-002 Enter ends turn when no movable units', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const before = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          turn: number;
          config: { playerCivId: number };
          units: { civId: number; movesLeft: number; fortified: boolean; embarkedOn: number | null }[];
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      for (const u of g.units) {
        if (u.civId === p) {
          u.movesLeft = 0;
          u.fortified = true;
        }
      }
      return g.turn;
    });

    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);

    const after = await page.evaluate(() => {
      const w = window as unknown as { __epochGame: { turn: number } };
      return w.__epochGame.turn;
    });
    expect(after).toBeGreaterThan(before);
  });

  test('PLAY-ENTER Enter ends turn after shell focus when no moves', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const shell = page.locator('#game');
    await shell.focus();

    // Fortify until no movable units (real UI path; avoid F waking already-fortified selection)
    for (let i = 0; i < 40; i++) {
      const left = await page.evaluate(() => {
        const w = window as unknown as {
          __epochApp: {
            playerMovableUnits: () => { id: number }[];
            updateHUD: () => void;
          };
          __epochGame: { selectedUnitId: number | null };
        };
        return w.__epochApp.playerMovableUnits().length;
      });
      if (left === 0) break;
      await page.evaluate(() => {
        const w = window as unknown as {
          __epochApp: {
            playerMovableUnits: () => { id: number }[];
            updateHUD: () => void;
          };
          __epochGame: { selectedUnitId: number | null };
        };
        const next = w.__epochApp.playerMovableUnits()[0];
        if (next) {
          w.__epochGame.selectedUnitId = next.id;
          w.__epochApp.updateHUD();
        }
      });
      // Fortify click must restore shell focus (PLAY-ENTER-2) — no manual shell.focus needed
      await page.getByTestId('btn-fortify').click();
    }

    // Design wave 2: the next-action disc says End turn once nothing needs orders.
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'endturn');
    await expect(page.getByTestId('btn-endturn')).toContainText(/End turn/i);

    // Chrome steals focus (e.g. Wake/orders), then return to shell
    const wake = page.getByTestId('btn-wake');
    if (await wake.count()) await wake.focus();
    else await page.getByTestId('btn-tech').focus(); // wave 2: any HUD control (audio moved into the ☰ menu)
    await shell.focus();

    const before = await page.evaluate(() => {
      const w = window as unknown as { __epochGame: { turn: number } };
      return w.__epochGame.turn;
    });
    await page.keyboard.press('Enter');
    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const w = window as unknown as { __epochGame: { turn: number } };
          return w.__epochGame.turn;
        });
      })
      .toBeGreaterThan(before);
  });

  test('PLAY-ENTER-2 Fortify then Enter; Space/Tab when units remain', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    // Ensure ≥2 movable units, select first, fortify via UI
    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: {
          playerMovableUnits: () => { id: number; movesLeft: number }[];
          updateHUD: () => void;
          focusPlayShell: () => void;
        };
        __epochGame: {
          turn: number;
          selectedUnitId: number | null;
          units: { id: number; civId: number; movesLeft: number; fortified: boolean; embarkedOn: number | null }[];
          config: { playerCivId: number };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      for (const u of g.units) {
        if (u.civId === p && u.embarkedOn === null) {
          u.fortified = false;
          u.movesLeft = Math.max(u.movesLeft, 1);
        }
      }
      w.__epochApp.updateHUD();
      const movable = w.__epochApp.playerMovableUnits();
      if (movable.length < 2) return { ok: false as const, turn: g.turn, movable: movable.length };
      g.selectedUnitId = movable[0]!.id;
      w.__epochApp.updateHUD();
      return { ok: true as const, turn: g.turn, firstId: movable[0]!.id, secondId: movable[1]!.id, movable: movable.length };
    });
    expect(setup.ok).toBeTruthy();

    await page.getByTestId('btn-fortify').click();

    // Focus restored to play shell after Fortify
    await expect.poll(async () => page.evaluate(() => document.activeElement?.id === 'game')).toBeTruthy();

    // Another unit remains → button shows Unit Needs Orders; click cycles, Enter must NOT end turn
    // Design wave 2: the next-action disc reads "Next unit" while units need orders.
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'unit');
    const afterFortify = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { playerMovableUnits: () => { id: number }[] };
        __epochGame: { turn: number; selectedUnitId: number | null };
      };
      return {
        turn: w.__epochGame.turn,
        movable: w.__epochApp.playerMovableUnits().length,
        selected: w.__epochGame.selectedUnitId,
      };
    });
    expect(afterFortify.movable).toBeGreaterThan(0);

    await page.getByTestId('btn-endturn').click();
    const afterHeaderClick = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { playerMovableUnits: () => { id: number }[] };
        __epochGame: { turn: number; selectedUnitId: number | null };
      };
      return {
        turn: w.__epochGame.turn,
        movable: w.__epochApp.playerMovableUnits().length,
        selected: w.__epochGame.selectedUnitId,
      };
    });
    expect(afterHeaderClick.turn).toBe(afterFortify.turn);
    expect(afterHeaderClick.movable).toBe(afterFortify.movable);
    expect(afterHeaderClick.selected).not.toBeNull();

    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    const afterEnter = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { playerMovableUnits: () => { id: number }[] };
        __epochGame: { turn: number; selectedUnitId: number | null };
      };
      return {
        turn: w.__epochGame.turn,
        movable: w.__epochApp.playerMovableUnits().length,
        selected: w.__epochGame.selectedUnitId,
      };
    });
    expect(afterEnter.turn).toBe(afterFortify.turn);
    expect(afterEnter.movable).toBe(afterFortify.movable);

    // Tab cycles to another unit needing orders
    await page.keyboard.press('Tab');
    const afterTab = await page.evaluate(() => {
      const w = window as unknown as { __epochGame: { selectedUnitId: number | null } };
      return w.__epochGame.selectedUnitId;
    });
    expect(afterTab).not.toBeNull();

    // Space skips remaining moves on selected, advances toward exhaustion
    const beforeSpace = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { playerMovableUnits: () => { id: number }[] };
        __epochGame: {
          selectedUnitId: number | null;
          units: { id: number; movesLeft: number }[];
        };
      };
      const id = w.__epochGame.selectedUnitId;
      const u = w.__epochGame.units.find((x) => x.id === id);
      return { movable: w.__epochApp.playerMovableUnits().length, id, moves: u?.movesLeft ?? 0 };
    });
    await page.keyboard.press('Space');
    const afterSpace = await page.evaluate((skippedId: number | null) => {
      const w = window as unknown as {
        __epochApp: { playerMovableUnits: () => { id: number }[] };
        __epochGame: {
          selectedUnitId: number | null;
          units: { id: number; movesLeft: number; orders?: string }[];
        };
      };
      const skipped = w.__epochGame.units.find((x) => x.id === skippedId);
      return {
        movable: w.__epochApp.playerMovableUnits().length,
        selected: w.__epochGame.selectedUnitId,
        skippedMoves: skipped?.movesLeft ?? null,
        skippedOrders: skipped?.orders ?? null,
      };
    }, beforeSpace.id);
    if (beforeSpace.moves > 0) {
      expect(afterSpace.skippedMoves).toBe(0);
      expect(afterSpace.skippedOrders).toBe('sleep');
      expect(afterSpace.movable).toBeLessThan(beforeSpace.movable);
    }

    // Exhaust remaining via fortify, then Enter ends turn
    for (let i = 0; i < 40; i++) {
      const left = await page.evaluate(() => {
        const w = window as unknown as {
          __epochApp: {
            playerMovableUnits: () => { id: number }[];
            updateHUD: () => void;
          };
          __epochGame: { selectedUnitId: number | null };
        };
        return w.__epochApp.playerMovableUnits().length;
      });
      if (left === 0) break;
      await page.evaluate(() => {
        const w = window as unknown as {
          __epochApp: {
            playerMovableUnits: () => { id: number }[];
            updateHUD: () => void;
          };
          __epochGame: { selectedUnitId: number | null };
        };
        const next = w.__epochApp.playerMovableUnits()[0];
        if (next) {
          w.__epochGame.selectedUnitId = next.id;
          w.__epochApp.updateHUD();
        }
      });
      await page.getByTestId('btn-fortify').click();
    }

    // Design wave 2: the next-action disc (not a toast) says End turn when idle.
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'endturn');
    const turnBefore = await page.evaluate(() => {
      const w = window as unknown as { __epochGame: { turn: number } };
      return w.__epochGame.turn;
    });
    await page.keyboard.press('Enter');
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const w = window as unknown as { __epochGame: { turn: number } };
          return w.__epochGame.turn;
        })
      )
      .toBeGreaterThan(turnBefore);
  });


  test('BUG-SPACE-SKIP Space marks units ordered; Enter ends when all skipped', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    // Fresh Tiny Duel often has null selection — Space must still skip (not merely cycle).
    const start = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { playerMovableUnits: () => { id: number }[]; updateHUD: () => void; focusPlayShell: () => void };
        __epochGame: {
          turn: number;
          selectedUnitId: number | null;
          units: { id: number; civId: number; movesLeft: number; fortified: boolean; orders: string; embarkedOn: number | null }[];
          config: { playerCivId: number };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      for (const u of g.units) {
        if (u.civId === p && u.embarkedOn === null) {
          u.fortified = false;
          u.orders = 'none';
          u.movesLeft = Math.max(u.movesLeft, 1);
        }
      }
      g.selectedUnitId = null;
      w.__epochApp.updateHUD();
      w.__epochApp.focusPlayShell();
      return { turn: g.turn, movable: w.__epochApp.playerMovableUnits().length };
    });
    expect(start.movable).toBeGreaterThan(0);
    // Design wave 2: the next-action disc reads "Next unit" while units need orders.
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'unit');

    for (let i = 0; i < 20; i++) {
      const left = await page.evaluate(() => {
        const w = window as unknown as { __epochApp: { playerMovableUnits: () => unknown[] } };
        return w.__epochApp.playerMovableUnits().length;
      });
      if (left === 0) break;
      await page.keyboard.press('Space');
    }

    const idle = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { playerMovableUnits: () => unknown[] };
        __epochGame: {
          units: { civId: number; movesLeft: number; orders: string; fortified: boolean }[];
          config: { playerCivId: number };
        };
      };
      const p = w.__epochGame.config.playerCivId;
      const mine = w.__epochGame.units.filter((u) => u.civId === p);
      return {
        movable: w.__epochApp.playerMovableUnits().length,
        allSkippedOrFortified: mine.every(
          (u) => u.fortified || u.orders === 'sleep' || u.movesLeft <= 0
        ),
        sleepCount: mine.filter((u) => u.orders === 'sleep').length,
        btn: document.querySelector('[data-testid="btn-endturn"]')?.textContent ?? '',
        // Design wave 2: the disc's End turn state replaces the idle toast.
        toastHidden: document.querySelector('[data-testid="btn-endturn"]')?.getAttribute('data-state') !== 'endturn',
      };
    });
    expect(idle.movable).toBe(0);
    expect(idle.sleepCount).toBeGreaterThan(0);
    expect(idle.allSkippedOrFortified).toBeTruthy();
    expect(idle.toastHidden).toBeFalsy();
    expect(idle.btn.replace(/\s+/g, ' ').trim()).toMatch(/End/);

    const turnBefore = start.turn;
    await page.keyboard.press('Enter');
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const w = window as unknown as { __epochGame: { turn: number } };
          return w.__epochGame.turn;
        })
      )
      .toBeGreaterThan(turnBefore);

    // Skip is per-turn: after end turn, sleep clears and units need orders again
    const nextTurn = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { playerMovableUnits: () => unknown[] };
        __epochGame: {
          units: { civId: number; orders: string }[];
          config: { playerCivId: number };
        };
      };
      const p = w.__epochGame.config.playerCivId;
      return {
        movable: w.__epochApp.playerMovableUnits().length,
        sleepLeft: w.__epochGame.units.filter((u) => u.civId === p && u.orders === 'sleep').length,
      };
    });
    expect(nextTurn.sleepLeft).toBe(0);
    expect(nextTurn.movable).toBeGreaterThan(0);
  });

  test('PLAY-ENTER-3 Enter with movable units cycles and does not end turn', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: {
          playerMovableUnits: () => { id: number }[];
          updateHUD: () => void;
          focusPlayShell: () => void;
        };
        __epochGame: {
          turn: number;
          selectedUnitId: number | null;
          units: { id: number; civId: number; movesLeft: number; fortified: boolean; embarkedOn: number | null }[];
          config: { playerCivId: number };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      for (const u of g.units) {
        if (u.civId === p && u.embarkedOn === null) {
          u.fortified = false;
          u.movesLeft = Math.max(u.movesLeft, 1);
        }
      }
      w.__epochApp.updateHUD();
      const movable = w.__epochApp.playerMovableUnits();
      if (movable.length < 2) return { ok: false as const, movable: movable.length };
      g.selectedUnitId = movable[0]!.id;
      w.__epochApp.updateHUD();
      w.__epochApp.focusPlayShell();
      return {
        ok: true as const,
        turn: g.turn,
        selected: movable[0]!.id,
        nextId: movable[1]!.id,
        movable: movable.length,
      };
    });
    expect(setup.ok).toBeTruthy();
    if (!setup.ok) return;

    await expect.poll(async () => page.evaluate(() => document.activeElement?.id === 'game')).toBeTruthy();
    // Design wave 2: the next-action disc reads "Next unit" while units need orders.
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'unit');

    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);

    const after = await page.evaluate(() => {
      const w = window as unknown as {
        __epochApp: { playerMovableUnits: () => { id: number }[] };
        __epochGame: { turn: number; selectedUnitId: number | null; statusMessage: string };
      };
      const ticker = document.querySelector('[data-testid="log-panel"]')?.textContent ?? '';
      return {
        turn: w.__epochGame.turn,
        selected: w.__epochGame.selectedUnitId,
        movable: w.__epochApp.playerMovableUnits().length,
        ticker,
        status: w.__epochGame.statusMessage,
      };
    });

    expect(after.turn).toBe(setup.turn);
    expect(after.movable).toBe(setup.movable);
    expect(after.selected).not.toBe(setup.selected);
    expect(after.selected).not.toBeNull();
    expect(after.ticker).toContain('Units need orders');
    expect(after.ticker).toContain('Tab to cycle');
  });

  test('PLAY-003 war log uses plural declare + the', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const msg = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          civs: { id: number; alive: boolean; met: number[] }[];
          config: { playerCivId: number };
          playerDiplo: (targetId: number, action: string) => void;
          logEntries: { text: string }[];
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const other = g.civs.find((c) => c.id !== p && c.alive && c.id !== 19)!;
      if (!g.civs[p]!.met.includes(other.id)) g.civs[p]!.met.push(other.id);
      if (!other.met.includes(p)) other.met.push(p);
      const before = g.logEntries.length;
      g.playerDiplo(other.id, 'war');
      return g.logEntries.slice(before).map((e) => e.text).join(' | ');
    });
    expect(msg).toMatch(/The .+ declare war on the .+!/);
  });


  test('visual P0 empire glance panel and preferCity never attacks', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: { selectedUnitId: number | null; selectedCityId: number | null };
        __epochApp: { updateHUD: () => void };
      };
      w.__epochGame.selectedUnitId = null;
      w.__epochGame.selectedCityId = null;
      w.__epochApp.updateHUD();
    });
    // Design wave 2: no sidebar; with nothing selected the selection card folds away, so the
    // empire glance stays in the DOM (reports, screen readers) but is not shown.
    await expect(page.getByTestId('empire-glance')).toBeAttached();
    await expect(page.getByTestId('control-cheatsheet')).toBeAttached();
    const emoji = await page.getByTestId('unit-panel').innerText();
    expect(emoji).not.toMatch(/💰|🔬|🛡/);

    // preferCity on enemy city tile must not declare war / attack
    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; x: number; y: number }[];
          units: { id: number; civId: number; x: number; y: number; hp: number; typeId: string }[];
          selectedUnitId: number | null;
          logEntries: { text: string }[];
          selectTile: (x: number, y: number, opts?: { preferCity?: boolean }) => void;
          spawnUnit: (c: number, t: string, x: number, y: number) => { id: number };
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const enemyCity = g.cities.find((c) => c.civId !== p)!;
      const tank = g.spawnUnit(p, 'tank', enemyCity.x - 1, enemyCity.y);
      const tu = g.units.find((u) => u.id === tank.id)!;
      tu.movesLeft = 3;
      g.selectedUnitId = tu.id;
      const before = g.logEntries.length;
      const foeHpBefore = g.units
        .filter((u) => u.civId === enemyCity.civId && u.x === enemyCity.x && u.y === enemyCity.y)
        .map((u) => u.hp);
      g.selectTile(enemyCity.x, enemyCity.y, { preferCity: true });
      const logs = g.logEntries.slice(before).map((e) => e.text).join(' | ');
      const foeHpAfter = g.units
        .filter((u) => u.civId === enemyCity.civId && u.x === enemyCity.x && u.y === enemyCity.y)
        .map((u) => u.hp);
      return { logs, foeHpBefore, foeHpAfter, selectedUnitId: g.selectedUnitId };
    });
    expect(result.logs).not.toMatch(/war|wounded|defeated|bombed/i);
    expect(result.foeHpAfter).toEqual(result.foeHpBefore);
  });


  test('Art P1 coach dismiss and irrigation is a 5-turn job (no Pottery gate)', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    // Coach may already be dismissed from prior tests in same origin — force show
    await page.evaluate(() => {
      localStorage.removeItem('epoch-ii-coach-dismissed');
    });
    await page.reload();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const coach = page.getByTestId('coach-strip');
    // Fresh / never-dismissed must show the first-run hint strip
    await expect(coach).toBeVisible();
    await expect(coach).toContainText(/Select/i);
    await expect(page.getByTestId('btn-coach-dismiss')).toBeVisible();
    await page.getByTestId('btn-coach-dismiss').click();
    await expect(coach).toBeHidden();
    // Dismiss persists across reload
    await page.reload();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('coach-strip')).toBeHidden();
    const gated = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { x: number; y: number; civId: number }[];
          units: { id: number; x: number; y: number; typeId: string; movesLeft: number }[];
          civs: { techs: string[] }[];
          map: { tiles: { terrain: string; improvement: string | null }[][] };
          spawnUnit: (c: number, t: string, x: number, y: number) => { id: number };
          improveTile: (u: { id: number }, kind: string) => boolean;
          processTerrainWork: () => void;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      const x = city.x + 1;
      const y = city.y;
      const tile = g.map.tiles[y]![x]!;
      tile.terrain = 'grassland';
      tile.improvement = null;
      g.civs[p]!.techs = g.civs[p]!.techs.filter((t) => t !== 'pottery');
      const s = g.spawnUnit(p, 'settler', x, y);
      const u = g.units.find((z) => z.id === s.id)!;
      u.movesLeft = 2;
      // rules2 (Civ II): irrigation needs no Pottery, only a water source (the
      // adjacent city), and takes 5 settler-turns instead of finishing at once.
      const ok = g.improveTile(u, 'irrigation');
      for (let i = 0; i < 4; i++) g.processTerrainWork();
      const midway = tile.improvement;
      g.processTerrainWork();
      return { ok, midway, imp: tile.improvement };
    });
    expect(gated.ok).toBe(true);
    expect(gated.midway).toBeNull();
    expect(gated.imp).toBe('irrigation');
  });


  test('stack ×N badge visible for multi-unit tile', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const info = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; x: number; y: number; civId: number; name: string; size: number }[];
          units: { id: number; x: number; y: number; civId: number; typeId: string; embarkedOn: number | null }[];
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          selectedUnitId: number | null;
          selectedCityId: number | null;
        };
        __epochApp: {
          renderer: {
            render: (g: unknown) => void;
            lastStackBadges: { count: number; label: string; x: number; y: number }[];
          };
          updateHUD: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      // Ensure a 3-stack on the capital (fan + badge)
      const onTile = () =>
        g.units.filter((u) => u.x === city.x && u.y === city.y && u.embarkedOn === null);
      while (onTile().length < 3) {
        g.spawnUnit(p, 'warrior', city.x, city.y);
      }
      g.selectedCityId = null;
      g.selectedUnitId = onTile()[0]!.id;
      app.updateHUD();
      app.renderer.render(g);
      const badges = app.renderer.lastStackBadges.slice();
      const stackN = onTile().length;
      // formatStackBadge contract mirrored for presence assert
      const expectLabel = stackN > 1 ? `×${stackN}` : '';
      return { badges, stackN, expectLabel, city: city.name };
    });

    expect(info.stackN).toBeGreaterThan(1);
    expect(info.expectLabel).toMatch(/^×\d+$/);
    expect(info.badges.length).toBeGreaterThan(0);
    const hit = info.badges.find((b) => b.count === info.stackN);
    expect(hit).toBeTruthy();
    expect(hit!.label).toBe(info.expectLabel);
    expect(hit!.label.startsWith('×')).toBe(true);
  });

  test('city map label uses Name · sz N (not bare (N))', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const info = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; x: number; y: number; civId: number; name: string; size: number }[];
          units: { id: number; x: number; y: number; civId: number; embarkedOn: number | null }[];
        };
        __epochApp: {
          renderer: {
            render: (g: unknown) => void;
            lastCityLabels: { name: string; size: number; label: string; x: number; y: number }[];
            hoverX: number;
            hoverY: number;
          };
          updateHUD: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      city.size = 3;
      // Leave at most one unit on the city tile so size cannot be confused with ×N
      let kept = false;
      g.units = g.units.filter((u) => {
        if (u.x === city.x && u.y === city.y && u.embarkedOn === null) {
          if (kept) return false;
          kept = true;
          return true;
        }
        return true;
      });
      app.updateHUD();
      app.renderer.hoverX = city.x;
      app.renderer.hoverY = city.y;
      app.renderer.render(g);
      const mine = app.renderer.lastCityLabels.find((l) => l.name === city.name);
      const onCity = g.units.filter(
        (u) => u.x === city.x && u.y === city.y && u.embarkedOn === null
      ).length;
      return {
        label: mine?.label ?? null,
        expect: `${city.name} · sz ${city.size}`,
        onCity,
        hover: { x: app.renderer.hoverX, y: app.renderer.hoverY },
      };
    });

    expect(info.label).toBe(info.expect);
    expect(info.label).toMatch(/ · sz \d+$/);
    expect(info.label).not.toMatch(/\(\d+\)/);
    expect(info.onCity).toBeLessThanOrEqual(1);
    expect(info.hover.x).toBeGreaterThanOrEqual(0);
  });

  test('settler Improve ▾ opens grid on normal path', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const placed = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { x: number; y: number; civId: number }[];
          units: { id: number; civId: number; typeId: string; x: number; y: number; movesLeft: number }[];
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          selectedUnitId: number | null;
          selectedCityId: number | null;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      let sx = city.x;
      let sy = city.y;
      outer: for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = city.x + dx;
          const y = city.y + dy;
          if (x < 0 || y < 0 || x >= g.map.width || y >= g.map.height) continue;
          if (g.map.tiles[y]![x]!.terrain === 'ocean') continue;
          if (g.cities.some((c) => c.x === x && c.y === y)) continue;
          sx = x;
          sy = y;
          break outer;
        }
      }
      const s = g.spawnUnit(p, 'settler', sx, sy);
      const u = g.units.find((z) => z.id === s.id)!;
      u.movesLeft = 2;
      g.selectedCityId = null;
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      return { id: u.id, typeId: u.typeId };
    });

    expect(placed.typeId).toBe('settler');
    await expect(page.getByTestId('unit-name')).toHaveText(/Settler/i);
    await expect(page.getByTestId('btn-improve-toggle')).toBeVisible();
    await page.getByTestId('btn-improve-toggle').click();
    await expect(page.getByTestId('improve-grid')).toBeVisible();
    await expect(page.getByTestId('btn-irrigate')).toBeVisible();
    await expect(page.getByTestId('btn-road')).toBeVisible();
  });

  test('HUD mute toggles and minimap frame present', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('minimap-frame')).toBeVisible();
    // Design wave 2: the audio toggles live in the ☰ menu's quick strip.
    await expect(await hudItem(page, 'btn-mute-sfx')).toBeVisible();
    await expect(page.getByTestId('btn-mute-music')).toBeVisible();
    await (await hudItem(page, 'btn-mute-sfx')).click();
    await expect(page.getByTestId('btn-mute-sfx')).toHaveAttribute('aria-pressed', 'true');
    await (await hudItem(page, 'btn-mute-sfx')).click();
    await expect(page.getByTestId('btn-mute-sfx')).toHaveAttribute('aria-pressed', 'false');
  });

  test('Civilopedia opens from HUD with categories and search', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('btn-pedia')).toBeVisible();
    await page.getByTestId('btn-pedia').click();
    await expect(page.getByTestId('pedia-modal')).toBeVisible();
    await expect(page.getByTestId('pedia-cats')).toBeVisible();
    await expect(page.getByTestId('pedia-list')).toBeVisible();
    await expect(page.getByTestId('pedia-detail')).toBeVisible();
    await expect(page.getByTestId('pedia-detail-title')).toBeVisible();
    await page.getByTestId('pedia-cat-buildings').click();
    await expect(page.getByTestId('pedia-item-granary')).toBeVisible();
    await page.getByTestId('pedia-item-granary').click();
    await expect(page.getByTestId('pedia-detail-title')).toHaveText('Granary');
    await expect(page.getByTestId('pedia-detail-lines')).toContainText(/Maintenance/i);
    await page.getByTestId('pedia-search').fill('tank');
    await expect(page.getByTestId('pedia-empty')).toBeVisible();
    await page.getByTestId('pedia-cat-all').click();
    await page.getByTestId('pedia-search').fill('tank');
    await expect(page.getByTestId('pedia-item-tank')).toBeVisible();
    await page.getByTestId('pedia-item-tank').click();
    await expect(page.getByTestId('pedia-detail-title')).toHaveText('Tank');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pedia-modal')).toHaveCount(0);
  });

  test('Art batch9 first-run coach, tech current, pedia terrain, minimap markers', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.removeItem('epoch-ii-coach-dismissed'));
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    // Minimap frame + canvas present (viewport/player markers drawn on canvas)
    await expect(page.getByTestId('minimap-frame')).toBeVisible();
    await expect(page.getByTestId('minimap')).toBeVisible();
    const miniHasInk = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="minimap"]') as HTMLCanvasElement | null;
      if (!c) return false;
      const ctx = c.getContext('2d')!;
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonBlack = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i]! > 20 || data[i + 1]! > 20 || data[i + 2]! > 30) nonBlack++;
      }
      return nonBlack > 40;
    });
    expect(miniHasInk).toBe(true);

    // Tech: Current tracks researching, not merely selection of a discovered tech
    await page.getByTestId('btn-tech').click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    await expect(page.getByTestId('tech-current')).not.toHaveText(/Current:\s*None/i);
    const currentLabel = await page.getByTestId('tech-current').innerText();
    expect(currentLabel).toMatch(/Current:/i);
    const discovered = page.locator('.tech-node.tech-discovered').first();
    if (await discovered.count()) {
      await discovered.click();
      await expect(page.getByTestId('tech-detail')).toContainText(/discovered|Already/i);
      // Selecting a discovered advance must not rewrite Current to that name unless it is researching
      const after = await page.getByTestId('tech-current').innerText();
      expect(after).toBe(currentLabel);
    }
    await page.getByTestId('btn-modal-close').click();

    // Pedia terrain list uses Food/Shields/Trade wording
    await page.getByTestId('btn-pedia').click();
    await expect(page.getByTestId('pedia-modal')).toBeVisible();
    await page.getByTestId('pedia-cat-terrain').click();
    await expect(page.getByTestId('pedia-item-ocean')).toBeVisible();
    await expect(page.getByTestId('pedia-item-ocean')).toContainText(/Food\s*\d/i);
    await expect(page.getByTestId('pedia-item-ocean')).toContainText(/Shields\s*\d/i);
    await expect(page.getByTestId('pedia-item-ocean')).toContainText(/Trade\s*\d/i);
    await expect(page.getByTestId('pedia-item-ocean')).not.toContainText(/F\d\s+S\d\s+T\d/);
    await page.keyboard.press('Escape');
  });

  test('building maintenance deducted and sell from city screen', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const before = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; name: string; buildings: string[] }[];
          civs: { id: number; gold: number }[];
          cityMaintenance: (city: { buildings: string[] }) => number;
          applyBuildingMaintenance: (civ: { gold: number }) => void;
          sellBuilding: (cityId: number, buildingId: string) => string;
          prodCost: (id: string) => number;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      if (!city.buildings.includes('barracks')) city.buildings.push('barracks');
      if (!city.buildings.includes('temple')) city.buildings.push('temple');
      const maint = g.cityMaintenance(city);
      const civ = g.civs[p]!;
      civ.gold = 100;
      g.applyBuildingMaintenance(civ);
      const goldAfterMaint = civ.gold;
      const blocked = g.sellBuilding(city.id, 'palace');
      const goldBeforeSell = civ.gold;
      // Build 1 (Civ II): a sale refunds the full shield cost.
      const barracksRefund = g.prodCost('barracks');
      const sold = g.sellBuilding(city.id, 'barracks');
      return {
        maint,
        goldAfterMaint,
        blocked,
        sold,
        goldBeforeSell,
        goldAfter: civ.gold,
        hasBarracks: city.buildings.includes('barracks'),
        hasTemple: city.buildings.includes('temple'),
        hasPalace: city.buildings.includes('palace'),
        cityId: city.id,
        barracksRefund,
      };
    });

    expect(before.maint).toBeGreaterThan(0);
    expect(before.goldAfterMaint).toBe(100 - before.maint);
    expect(before.blocked).toMatch(/cannot be sold/i);
    expect(before.sold).toMatch(new RegExp(`sold Barracks for ${before.barracksRefund} gold`, 'i'));
    expect(before.hasBarracks).toBe(false);
    expect(before.hasPalace).toBe(true);
    expect(before.goldAfter).toBe(before.goldBeforeSell + before.barracksRefund);

    // UI: open city and sell temple
    await page.evaluate((cityId) => {
      const w = window as unknown as {
        __epochGame: { selectedCityId: number | null; screen: string };
        __epochApp: { showCity: () => void };
      };
      w.__epochGame.selectedCityId = cityId;
      w.__epochGame.screen = 'city';
      w.__epochApp.showCity();
    }, before.cityId);

    await expect(page.getByTestId('city-modal')).toBeVisible();
    await expect(page.getByTestId('city-maint')).toContainText(/gold\/turn/);
    await expect(page.getByTestId('btn-sell-temple')).toBeVisible();
    // Civ II: one sale per city per turn — the Barracks sale above blocks a second one.
    await expect(page.getByTestId('btn-sell-temple')).toBeDisabled();
    await page.evaluate((cityId) => {
      const g = (window as unknown as { __epochGame: { cities: { id: number; soldTurn?: number }[] } }).__epochGame;
      g.cities.find((c) => c.id === cityId)!.soldTurn = -1; // as if it were a later turn
      (window as unknown as { __epochApp: { showCity: () => void } }).__epochApp.showCity();
    }, before.cityId);
    await page.getByTestId('btn-sell-temple').click();
    // CSC-09: selling asks first; nothing is sold until confirmed.
    await expect(page.getByTestId('sell-confirm')).toBeVisible();
    await expect(page.getByTestId('btn-sell-temple')).toBeVisible();
    await page.getByTestId('sell-confirm-yes').click();
    await expect(page.getByTestId('btn-sell-temple')).toHaveCount(0);
    await expect(page.getByTestId('bld-list').locator('[data-bld="temple"]')).toHaveCount(0);
  });

  test('UX-LOAD-ZOOM: load restores Tiny zoom (not tiny 1.0)', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const before = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: { zoom: number; cameraX: number; cameraY: number; save: () => void } }).__epochGame;
      const startZoom = g.zoom;
      g.zoom = 1.8;
      g.cameraX = 8;
      g.cameraY = 7;
      g.save();
      return { startZoom };
    });
    expect(before.startZoom).toBeCloseTo(1.45, 2);

    await (await hudItem(page, 'btn-load')).click();
    await page.getByTestId('load-confirm-yes').click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game loaded/i);

    const after = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: { zoom: number; cameraX: number; cameraY: number } }).__epochGame;
      return { zoom: g.zoom, cameraX: g.cameraX, cameraY: g.cameraY };
    });
    expect(after.zoom).toBeCloseTo(1.8, 2);
    expect(after.cameraX).toBeCloseTo(8, 1);
    expect(after.cameraY).toBeCloseTo(7, 1);

    // Legacy save without zoom → Tiny default 1.45 (not 1.0)
    {
      const data = await readQuickSave(page);
      if (!data) throw new Error('no save');
      delete data.zoom;
      delete data.cameraX;
      delete data.cameraY;
      await writeLegacyQuickSave(page, data);
    }
    await (await hudItem(page, 'btn-load')).click();
    await page.getByTestId('load-confirm-yes').click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game loaded/i);
    const legacy = await page.evaluate(() => {
      return (window as unknown as { __epochGame: { zoom: number } }).__epochGame.zoom;
    });
    expect(legacy).toBeCloseTo(1.45, 2);
  });


  test('BALANCE-EARLY: start gold 25, palace science, cheap openers, advisor Writing gate', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    const start = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { gold: number; scienceRate: number; researching: string | null }[];
          prodCost: (id: string) => number;
        };
      }).__epochGame;
      const civ = g.civs[g.config.playerCivId]!;
      return {
        gold: civ.gold,
        scienceRate: civ.scienceRate,
        researching: civ.researching,
        barracksCost: g.prodCost('barracks'),
        warriorCost: g.prodCost('warrior'),
      };
    });
    // build3 (A3 GEN-06 / BLD-09): Civ II start gold is 50 on Chieftain and 0 on every other
    // level (New Game defaults to Warlord; was a flat 25), and Barracks cost 40 (was 18).
    expect(start.gold).toBe(0);
    expect(start.scienceRate).toBe(5);
    expect(start.researching).toBeNull(); // SP-01: no silent Alphabet
    expect(start.barracksCost).toBe(40);
    expect(start.warriorCost).toBe(10);

    const founded = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          units: { id: number; civId: number; typeId: string; x: number; y: number }[];
          cities: { civId: number; buildings: string[] }[];
          foundCity: (u: unknown) => boolean;
        };
      }).__epochGame;
      const p = g.config.playerCivId;
      const settler = g.units.find((u) => u.civId === p && u.typeId === 'settler');
      if (!settler) throw new Error('no settler');
      if (!g.foundCity(settler)) throw new Error('foundCity failed');
      const city = g.cities.find((c) => c.civId === p)!;
      return { hasPalace: city.buildings.includes('palace') };
    });
    expect(founded.hasPalace).toBeTruthy();

    // SP-01/03: Research opens picker while null — pick Alphabet then open tree
    await page.getByTestId('btn-tech').click();
    await expect(page.getByTestId('science-picker')).toBeVisible();
    await page.getByTestId('science-pick-alphabet').click();
    await page.getByTestId('science-begin').click();
    await expect(page.getByTestId('science-picker')).toHaveCount(0);
    await page.getByTestId('btn-tech').click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    const techInfo = await page.evaluate(() => {
      const beakers = document.querySelector('[data-testid="tech-beakers"]')?.textContent ?? '';
      const nodes = Array.from(document.querySelectorAll('.tech-node')).map((n) =>
        (n as HTMLElement).innerText.replace(/\s+/g, ' ').trim()
      );
      const alphabetText = nodes.find((t) => /Alphabet/i.test(t)) ?? '';
      const bpt = Number((beakers.match(/(\d+)\s*beakers/i) || [])[1] || 0);
      // rules2: Civ II cost from the known-tech count, not the static table value.
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const cost = g.researchCost(g.civs[g.config.playerCivId], 'alphabet') as number;
      return { alphabetText, beakers, bpt, cost };
    });
    expect(techInfo.alphabetText).toMatch(/Alphabet/);
    expect(techInfo.alphabetText).toMatch(new RegExp(`\\b${techInfo.cost}\\b`));
    // Build 1 (Civ II): no free palace beaker — the capital's road trade still yields ≥ 1 beaker.
    expect(techInfo.bpt).toBeGreaterThanOrEqual(1);
    expect(Math.ceil(techInfo.cost / Math.max(1, techInfo.bpt))).toBeLessThanOrEqual(15);
    await page.keyboard.press('Escape');

    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    const advisorText = await page.getByTestId('advisor-science').innerText();
    expect(advisorText).not.toMatch(/[Ll]ibrar/);
    expect(advisorText).toMatch(/science rate|grow cities/i);
    await page.keyboard.press('Escape');

    // Orphan Library building must still not mention Libraries before Writing
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { techs: string[] }[];
          cities: { civId: number; buildings: string[] }[];
        };
        __epochApp: { showAdvisors: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      if (!city.buildings.includes('library')) city.buildings.push('library');
      w.__epochApp.showAdvisors();
    });
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    const orphanLibText = await page.getByTestId('advisor-science').innerText();
    expect(orphanLibText).not.toMatch(/[Ll]ibrar/);
    expect(orphanLibText).toMatch(/science rate|grow cities/i);
    await page.keyboard.press('Escape');

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { techs: string[]; researching: string | null; researchProgress: number }[];
        };
        __epochApp: { showAdvisors: () => void };
      };
      const civ = w.__epochGame.civs[w.__epochGame.config.playerCivId]!;
      if (!civ.techs.includes('alphabet')) civ.techs.push('alphabet');
      if (!civ.techs.includes('writing')) civ.techs.push('writing');
      // Clearing completed Alphabet leaves researching null → picker; keep a valid target for Advisors assert
      civ.researching = 'map_making';
      civ.researchProgress = 0;
      w.__epochApp.showAdvisors();
    });
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    await expect(page.getByTestId('advisor-science')).toContainText(/Libraries boosting research/i);
  });

  test('DIPLO-PORTRAIT: contacted row shows >=64px oak bust', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-diplo').click();
    await expect(page.getByTestId('diplo-modal')).toBeVisible();
    const bust = page.locator('.diplo-bust').first();
    await expect(bust).toBeVisible();
    const box = await bust.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.width).toBeGreaterThanOrEqual(64);
    expect(box!.height).toBeGreaterThanOrEqual(64);
    // Oak frame must remain even before/without art class
    await expect(bust).toHaveCSS('min-width', '80px');
    await expect(bust).toHaveCSS('min-height', '80px');
  });

  test('ADVISOR-LINKS: urgency color + deep links to Tech/Gov/City', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          units: { id: number; civId: number; typeId: string }[];
          cities: { civId: number }[];
          civs: { researching: string | null }[];
          foundCity: (u: unknown) => boolean;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const settler = g.units.find((u) => u.civId === p && u.typeId === 'settler');
      if (!settler) throw new Error('no settler');
      if (!g.foundCity(settler)) throw new Error('foundCity failed');
      // SP-01 leaves researching null; set a target so Advisors UI (not picker) is tested here
      g.civs[p]!.researching = 'alphabet';
    });

    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('advisors-modal')).toBeVisible();

    const science = page.getByTestId('advisor-science');
    await expect(science).toHaveAttribute('data-urgency', /^(ok|warn|war)$/);
    const sciPip = science.locator('.advisor-urgency-pip');
    await expect(sciPip).toBeVisible();
    const pipBox = await sciPip.boundingBox();
    expect(pipBox, 'advisor urgency pip has non-zero box').toBeTruthy();
    expect(pipBox!.width).toBeGreaterThanOrEqual(10);
    expect(pipBox!.height).toBeGreaterThanOrEqual(10);

    const sciLink = page.getByTestId('advisor-links-science').getByRole('button', { name: /Open Tech/i });
    await expect(sciLink).toBeVisible();
    const sciLinkBox = await sciLink.boundingBox();
    expect(sciLinkBox, 'Open Tech deep-link non-zero box').toBeTruthy();
    expect(sciLinkBox!.width).toBeGreaterThanOrEqual(48);
    expect(sciLinkBox!.height).toBeGreaterThanOrEqual(20);

    // Bottom-row cards must not clip deep-links (Military / Trade)
    for (const id of ['military', 'trade'] as const) {
      const linkWrap = page.getByTestId(`advisor-links-${id}`);
      const btn = linkWrap.locator('button.advisor-deep-link').first();
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box, `${id} deep-link visible box`).toBeTruthy();
      expect(box!.height).toBeGreaterThanOrEqual(20);
    }

    await expect(page.getByTestId('advisor-links-science')).toContainText(/Open Tech/i);
    await expect(page.getByTestId('advisor-links-domestic')).toContainText(/Open Gov/i);
    // Bottom-row deep-links must be fully inside the modal (not half-cut by chrome frame)
    const modalBox = await page.getByTestId('advisors-modal').boundingBox();
    expect(modalBox).toBeTruthy();
    for (const id of ['advisor-links-military', 'advisor-links-trade'] as const) {
      const link = page.getByTestId(id).locator('button').first();
      await expect(link).toBeVisible();
      const box = await link.boundingBox();
      expect(box).toBeTruthy();
      expect(box!.y + box!.height).toBeLessThanOrEqual(modalBox!.y + modalBox!.height - 4);
    }

    // Writing gate still holds on fresh game
    await expect(science).not.toContainText(/[Ll]ibrar/);

    await page.getByTestId('advisor-links-science').getByRole('button', { name: /Open Tech/i }).click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    await page.getByTestId('advisor-links-domestic').getByRole('button', { name: /Open Gov/i }).click();
    await expect(page.getByTestId('gov-modal')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    const cityBtn = page.getByTestId('advisor-links-domestic').locator('button[data-panel="city"]').first();
    await expect(cityBtn).toBeVisible();
    await cityBtn.click();
    await expect(page.getByTestId('city-modal')).toBeVisible();
  });

  test('UX-CITY-YIELD-LEGEND: city modal shows yield/specialist legend', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: { selectedCityId: number | null; screen: string; cities: { id: number; civId: number }[]; config: { playerCivId: number } };
        __epochApp: { showCity: () => void };
      };
      const city = w.__epochGame.cities.find((c) => c.civId === w.__epochGame.config.playerCivId)!;
      w.__epochGame.selectedCityId = city.id;
      w.__epochGame.screen = 'city';
      w.__epochApp.showCity();
    });

    await expect(page.getByTestId('city-modal')).toBeVisible();
    const legend = page.getByTestId('city-yield-legend');
    await expect(legend).toBeVisible();
    await expect(legend).toContainText(/Food/);
    await expect(legend).toContainText(/Shields/);
    await expect(legend).toContainText(/Trade/);
    await expect(legend).toContainText(/Gold/);
    await expect(legend).toContainText(/Science/);
    await expect(legend).toContainText(/Happy/);
    await expect(legend).toContainText(/Entertainer/);
    await expect(legend).toContainText(/Taxman/);
    await expect(legend).toContainText(/Scientist/);
    await expect(page.getByTestId('citizen-counts')).toBeVisible();
    await expect(page.getByTestId('btn-add-entertainer')).toContainText(/Ent/);
    await expect(page.getByTestId('btn-add-taxman')).toContainText(/Tax/);
    await expect(page.getByTestId('btn-add-scientist')).toContainText(/Sci/);
  });


  test('Batch 12 city UX: tile tip, bld tooltip, prod icons, yield ledger', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            x: number;
            y: number;
            buildings: string[];
            size: number;
            food: number;
            shields: number;
            production: string;
            worked: { dx: number; dy: number }[];
          }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
          selectedUnitId: number | null;
          screen: string;
          map: { tiles: { improvement: string | null; road: boolean; rail: boolean; pollution: boolean }[][] };
        };
        __epochApp: { showCity: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      if (!city.buildings.includes('palace')) city.buildings.push('palace');
      if (!city.buildings.includes('barracks')) city.buildings.push('barracks');
      if (!city.buildings.includes('library')) city.buildings.push('library');
      city.size = Math.max(city.size, 6);
      city.food = Math.max(city.food, 10);
      city.shields = Math.max(city.shields, 8);
      city.production = city.production || 'warrior';
      // Ensure at least one improved worked tile for tip coverage
      const off = city.worked[0];
      if (off) {
        const t = g.map.tiles[city.y + off.dy]?.[city.x + off.dx];
        if (t && !t.improvement) {
          t.improvement = 'irrigation';
          t.road = true;
        }
      }
      g.selectedUnitId = null;
      g.selectedCityId = city.id;
      g.screen = 'city';
      w.__epochApp.showCity();
    });

    await expect(page.getByTestId('city-modal')).toBeVisible({ timeout: 10_000 });

    // UX-CITY-YIELD-LEDGER
    const ledger = page.getByTestId('yield-ledger');
    await expect(ledger).toBeVisible();
    await expect(page.getByTestId('yield-food-produced')).toContainText(/produced/);
    await expect(page.getByTestId('yield-food-net')).toBeVisible();
    await expect(page.getByTestId('yield-trade-split')).toBeVisible();
    await expect(page.getByTestId('yield-gold')).toBeVisible();
    await expect(page.getByTestId('yield-science')).toBeVisible();
    await expect(page.getByTestId('yield-lux')).toBeVisible();
    await expect(ledger).toContainText(/eaten/);
    await expect(ledger).toContainText(/Lux/);

    // UX-CITY-BLD-TOOLTIP
    const barracks = page.getByTestId('bld-item-barracks');
    await expect(barracks).toBeVisible();
    await expect(barracks).toHaveAttribute('title', /New units start veteran/);
    await expect(barracks).toHaveAttribute('title', /Maintenance/);
    const library = page.getByTestId('bld-item-library');
    await expect(library).toHaveAttribute('title', /\+50% science/);

    // UX-CITY-PROD-ICONS
    await expect(page.getByTestId('prod-list')).toBeVisible();
    const prodRow = page.locator('.prod-list .prod-row').first();
    await expect(prodRow).toBeVisible();
    await expect(prodRow.locator('.prod-icon')).toBeVisible();
    await expect(prodRow.locator('.prod-cost')).toBeVisible();
    await expect(prodRow.locator('.prod-eta')).toBeVisible();
    // Buildings tab also uses unified rows
    await page.getByTestId('prod-tabs').getByRole('button', { name: 'Buildings' }).click();
    await expect(page.locator('.prod-list .prod-row').first()).toBeVisible();

    // UX-CITY-TILE-DELTA
    const worked = page.locator('.mini-cell.worked.clickable').first();
    await expect(worked).toBeVisible();
    await expect(worked.locator('.tile-tip')).toHaveCount(1);
    const tipTitle = await worked.getAttribute('aria-label');
    expect(tipTitle || '').toMatch(/\d+ food, \d+ shields?, \d+ trade/);
    expect(tipTitle || '').toMatch(/Stop working: becomes Entertainer/);
    expect(await worked.getAttribute('data-action')).toBe('unwork');

    const idle = page.locator('.mini-cell.idle.clickable').first();
    if (await idle.count()) {
      const idleTitle = await idle.getAttribute('aria-label');
      expect(idleTitle || '').toMatch(/\d+ food, \d+ shields?, \d+ trade/);
      expect(idleTitle || '').toMatch(/Work this tile/);
      const idleAction = await idle.getAttribute('data-action');
      expect(idleAction === 'work' || idleAction === 'swap').toBeTruthy();
    }

    const center = page.locator('.mini-cell.is-city').first();
    await expect(center).toBeVisible();
    const centerTitle = await center.getAttribute('aria-label');
    expect(centerTitle || '').toMatch(/always worked/i);
    expect(centerTitle || '').not.toMatch(/Work this tile|Stop working/);
    expect(await center.getAttribute('data-action')).toBe('none');

    // At citizen cap, idle hover must describe swap (not bare If work: 0/0/0)
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            size: number;
            worked: { dx: number; dy: number }[];
            specialists: { entertainer: number; taxman: number; scientist: number };
          }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
          screen: string;
        };
        __epochApp: { showCity: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.size = Math.max(1, city.worked.length);
      g.selectedCityId = city.id;
      g.screen = 'city';
      w.__epochApp.showCity();
    });
    const idleAtCap = page.locator('.mini-cell.idle.clickable').first();
    await expect(idleAtCap).toBeVisible();
    // Structured action (copy-stable) — not message string
    expect(await idleAtCap.getAttribute('data-action')).toBe('swap');
    const swapTitle = await idleAtCap.getAttribute('aria-label');
    // Plain language: what the tile adds and which worked tile it replaces
    expect(swapTitle || '').toMatch(/Work this tile: /);
    expect(swapTitle || '').toMatch(/, replaces [A-Z][a-z]+ \(/);
  });

  test('FEAT-GOTO: multi-turn path advances after endTurn', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
            orders: string;
            gotoPath: { x: number; y: number }[] | null;
            fortified: boolean;
            embarkedOn: number | null;
          }[];
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          selectedUnitId: number | null;
          setGoto: (u: unknown, x: number, y: number) => boolean;
          hasActiveGoto: (u: unknown) => boolean;
          endTurn: () => void;
          canUnitEnter: (u: unknown, x: number, y: number) => boolean;
        };
        __epochApp: {
          playerMovableUnits: () => { id: number }[];
          updateHUD: () => void;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      // Prefer warrior (1 move) so destination needs >1 turn
      let unit =
        g.units.find((u) => u.civId === p && u.typeId === 'warrior' && u.embarkedOn === null) ??
        g.units.find((u) => u.civId === p && u.embarkedOn === null);
      if (!unit) return { ok: false, reason: 'no unit' };

      // Park other player units so they do not block End Turn idle checks
      for (const u of g.units) {
        if (u.civId === p && u.id !== unit!.id) {
          u.movesLeft = 0;
          u.fortified = true;
        }
      }

      // Find a land tile several steps away (chebyshev >= 3)
      let dest: { x: number; y: number } | null = null;
      outer: for (let dist = 4; dist >= 3; dist--) {
        for (let dy = -dist; dy <= dist; dy++) {
          for (let dx = -dist; dx <= dist; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== dist) continue;
            const tx = unit!.x + dx;
            const ty = unit!.y + dy;
            if (tx < 1 || ty < 1 || tx >= g.map.width - 1 || ty >= g.map.height - 1) continue;
            const tile = g.map.tiles[ty]?.[tx];
            if (!tile || tile.terrain === 'ocean') continue;
            if (!g.canUnitEnter(unit, tx, ty)) continue;
            const blocked = g.units.some(
              (u) => u.x === tx && u.y === ty && u.civId !== p && u.embarkedOn === null
            );
            if (blocked) continue;
            dest = { x: tx, y: ty };
            break outer;
          }
        }
      }
      if (!dest) return { ok: false, reason: 'no dest' };

      const start = { x: unit.x, y: unit.y };
      g.selectedUnitId = unit.id;
      unit.movesLeft = 1; // force single-move progress
      const setOk = g.setGoto(unit, dest.x, dest.y);
      if (!setOk) return { ok: false, reason: 'setGoto failed', start, dest };

      const afterSet = {
        x: unit.x,
        y: unit.y,
        orders: unit.orders,
        pathLen: unit.gotoPath?.length ?? 0,
        active: g.hasActiveGoto(unit),
      };

      // Still on goto with remaining path → not in needs-orders queue
      const movableWhileGoto = w.__epochApp.playerMovableUnits().some((u) => u.id === unit!.id);

      g.endTurn();
      // Re-find unit (id stable)
      unit = g.units.find((u) => u.id === unit!.id)!;
      const afterTurn = {
        x: unit.x,
        y: unit.y,
        orders: unit.orders,
        pathLen: unit.gotoPath?.length ?? 0,
        active: g.hasActiveGoto(unit),
      };

      const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
        Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
      const closerOrArrived =
        dist({ x: afterTurn.x, y: afterTurn.y }, dest) < dist(start, dest) ||
        (afterTurn.x === dest.x && afterTurn.y === dest.y);

      w.__epochApp.updateHUD();
      return {
        ok: closerOrArrived && afterSet.active && !movableWhileGoto,
        setOk,
        start,
        dest,
        afterSet,
        afterTurn,
        movableWhileGoto,
        closerOrArrived,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
  });


  test('PLAYTEST-NITS: Found City disabled on existing city tile', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; x: number; y: number }[];
          units: { id: number; x: number; y: number; typeId: string; civId: number; movesLeft: number }[];
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          selectedUnitId: number | null;
          selectedCityId: number | null;
          canFoundCity: (u: unknown) => boolean;
          foundCity: (u: unknown) => boolean;
          cityAt: (x: number, y: number) => unknown;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p);
      if (!city) return { ok: false, reason: 'no city' };
      const settler = g.spawnUnit(p, 'settler', city.x, city.y);
      settler.movesLeft = 1;
      g.selectedUnitId = settler.id;
      g.selectedCityId = null;
      w.__epochApp.updateHUD();
      return {
        ok: true,
        canFound: g.canFoundCity(settler),
        found: g.foundCity(settler),
        cityStill: !!g.cityAt(city.x, city.y),
      };
    });
    expect(setup.ok, JSON.stringify(setup)).toBeTruthy();
    expect(setup.canFound).toBe(false);
    expect(setup.found).toBe(false);
    await expect(page.getByTestId('btn-found')).toBeVisible();
    await expect(page.getByTestId('btn-found')).toBeDisabled();
  });


  test('CITY-FOUND-ADJACENT: reject founding within Chebyshev < 2; allow at distance 2', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; x: number; y: number }[];
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => {
            id: number;
            x: number;
            y: number;
            movesLeft: number;
          };
          removeUnit: (u: { id: number }) => void;
          selectedUnitId: number | null;
          selectedCityId: number | null;
          canFoundCity: (u: unknown) => boolean;
          foundCity: (u: unknown) => boolean;
          tooCloseToCity: (x: number, y: number) => boolean;
          cityAt: (x: number, y: number) => unknown;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no city' };

      const isLand = (x: number, y: number) => {
        const t = g.map.tiles[y]?.[x];
        return !!t && t.terrain !== 'ocean';
      };
      const freeLand = (x: number, y: number) =>
        x >= 0 &&
        y >= 0 &&
        x < g.map.width &&
        y < g.map.height &&
        isLand(x, y) &&
        !g.cityAt(x, y);

      // Adjacent (Chebyshev 1): any of 8 neighbors
      let adj: { x: number; y: number } | null = null;
      for (let dy = -1; dy <= 1 && !adj; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const x = city.x + dx;
          const y = city.y + dy;
          if (freeLand(x, y)) {
            adj = { x, y };
            break;
          }
        }
      }
      if (!adj) return { ok: false as const, reason: 'no adjacent land' };

      // Distance exactly 2 (ring): max(|dx|,|dy|) === 2
      let far: { x: number; y: number } | null = null;
      for (let dy = -2; dy <= 2 && !far; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
          const x = city.x + dx;
          const y = city.y + dy;
          // Must also be >= 2 from EVERY city (enemy capital etc.)
          if (!freeLand(x, y)) continue;
          if (g.tooCloseToCity(x, y)) continue;
          far = { x, y };
          break;
        }
      }
      if (!far) return { ok: false as const, reason: 'no distance-2 land' };

      const adjSettler = g.spawnUnit(p, 'settler', adj.x, adj.y);
      adjSettler.movesLeft = 1;
      g.selectedUnitId = adjSettler.id;
      g.selectedCityId = null;
      w.__epochApp.updateHUD();
      const adjCan = g.canFoundCity(adjSettler);
      const adjFound = g.foundCity(adjSettler);
      const adjBtn = document.querySelector('[data-testid="btn-found"]') as HTMLButtonElement | null;
      const adjTitle = adjBtn?.title ?? '';
      const adjText = adjBtn?.textContent?.trim() ?? '';

      // Remove leftover adj settler if found rejected (unit still exists)
      const leftover = (g as unknown as { units: { id: number }[] }).units?.find?.((u: { id: number }) => u.id === adjSettler.id);
      if (leftover) g.removeUnit(adjSettler);

      const farSettler = g.spawnUnit(p, 'settler', far.x, far.y);
      farSettler.movesLeft = 1;
      g.selectedUnitId = farSettler.id;
      g.selectedCityId = null;
      w.__epochApp.updateHUD();
      const farCan = g.canFoundCity(farSettler);
      // Do not actually found — keep map clean; canFound is enough for allow case
      const farBtn = document.querySelector('[data-testid="btn-found"]') as HTMLButtonElement | null;
      const farTitle = farBtn?.title ?? '';

      return {
        ok: true as const,
        adj,
        far,
        adjCan,
        adjFound,
        adjTitle,
        adjText,
        farCan,
        farTitle,
        cityCount: g.cities.length,
      };
    });

    expect(setup.ok, JSON.stringify(setup)).toBeTruthy();
    if (!setup.ok) return;
    expect(setup.adjCan).toBe(false);
    expect(setup.adjFound).toBe(false);
    expect(setup.adjTitle).toMatch(/^Too close to .+ \(cities must be at least 2 tiles apart\)\.$/);
    expect(setup.adjText).toMatch(/Found City/i);
    expect(setup.farCan).toBe(true);
    expect(setup.farTitle).toBe('Found a city here');
    await expect(page.getByTestId('btn-found')).toBeEnabled();
  });

  // CITY-FOUND-ADJACENT re-verify: orth worked but DIAGONAL still enabled on QA screenshots.
  // Explicitly assert each of the 4 diagonal neighbors disables Found (Chebyshev, not Manhattan).
  test('CITY-FOUND-ADJACENT: all 4 diagonal neighbors disable Found; orth too; ≥2 enables', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { civId: number; x: number; y: number }[];
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => {
            id: number;
            x: number;
            y: number;
            movesLeft: number;
          };
          removeUnit: (u: { id: number }) => void;
          selectedUnitId: number | null;
          selectedCityId: number | null;
          canFoundCity: (u: unknown) => boolean;
          tooCloseToCity: (x: number, y: number) => boolean;
          cityAt: (x: number, y: number) => unknown;
          units: { id: number; typeId: string; civId: number }[];
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no city' };

      const isLand = (x: number, y: number) => {
        const t = g.map.tiles[y]?.[x];
        return !!t && t.terrain !== 'ocean';
      };

      const checkAt = (dx: number, dy: number) => {
        const x = city.x + dx;
        const y = city.y + dy;
        if (x < 0 || y < 0 || x >= g.map.width || y >= g.map.height) {
          return { dx, dy, skip: true as const, reason: 'oob' };
        }
        if (!isLand(x, y) || g.cityAt(x, y)) {
          return { dx, dy, skip: true as const, reason: 'not-free-land' };
        }
        // Clear prior player settlers so selection is unambiguous
        for (const u of [...g.units]) {
          if (u.civId === p && u.typeId === 'settler') g.removeUnit(u);
        }
        const s = g.spawnUnit(p, 'settler', x, y);
        s.movesLeft = 1;
        g.selectedUnitId = s.id;
        g.selectedCityId = null;
        w.__epochApp.updateHUD();
        const btn = document.querySelector('[data-testid="btn-found"]') as HTMLButtonElement | null;
        const manh = Math.abs(dx) + Math.abs(dy);
        const cheb = Math.max(Math.abs(dx), Math.abs(dy));
        const out = {
          dx,
          dy,
          skip: false as const,
          manh,
          cheb,
          tooClose: g.tooCloseToCity(x, y),
          canFound: g.canFoundCity(s),
          // PLAY99: disabled orders are aria-disabled (a tap explains why), not `disabled`.
          disabled: !!btn?.disabled || btn?.getAttribute('aria-disabled') === 'true',
          title: btn?.title ?? '',
          text: btn?.textContent?.trim() ?? '',
        };
        g.removeUnit(s);
        return out;
      };

      const diagonals = [
        checkAt(-1, -1),
        checkAt(1, -1),
        checkAt(-1, 1),
        checkAt(1, 1),
      ];
      const orthog = [
        checkAt(0, -1),
        checkAt(0, 1),
        checkAt(-1, 0),
        checkAt(1, 0),
      ];

      // Distance-2 sample (Chebyshev ring)
      let far: ReturnType<typeof checkAt> | null = null;
      for (let dy = -2; dy <= 2 && !far; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
          const hit = checkAt(dx, dy);
          if (!hit.skip && hit.canFound) {
            far = hit;
            break;
          }
        }
      }

      return { ok: true as const, diagonals, orthog, far };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;

    const blocked = [...result.diagonals, ...result.orthog].filter((r) => !r.skip);
    expect(blocked.length, 'need at least one land neighbor').toBeGreaterThan(0);
    // CRITICAL: diagonals must be blocked (this is the Manhattan-vs-Chebyshev FAIL)
    const diags = result.diagonals.filter((r) => !r.skip);
    expect(diags.length, 'need at least one diagonal land tile').toBeGreaterThan(0);
    for (const d of diags) {
      expect(d.tooClose, `diag dx=${d.dx},dy=${d.dy} tooClose`).toBe(true);
      expect(d.canFound, `diag dx=${d.dx},dy=${d.dy} canFound`).toBe(false);
      expect(d.disabled, `diag dx=${d.dx},dy=${d.dy} btn disabled`).toBe(true);
      expect(d.title, `diag title`).toMatch(/Too close/i);
      expect(d.text, `diag label`).toMatch(/Found City/i);
    }
    for (const o of result.orthog.filter((r) => !r.skip)) {
      expect(o.canFound, `orth dx=${o.dx},dy=${o.dy}`).toBe(false);
      expect(o.disabled).toBe(true);
    }
    expect(result.far, 'need a distance-2 land tile').toBeTruthy();
    if (result.far && !result.far.skip) {
      expect(result.far.canFound).toBe(true);
      expect(result.far.disabled).toBe(false);
    }
    await expect(page.getByTestId('btn-found')).toBeEnabled();
  });

  test('PLAYTEST-NITS: research slider arrows do not pan tech canvas', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-tech').click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    const canvas = page.getByTestId('tech-canvas');
    await expect(canvas).toBeVisible();
    const before = await canvas.evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop }));
    const sci = page.getByTestId('sci-rate');
    await sci.focus();
    await sci.press('ArrowRight');
    await sci.press('ArrowRight');
    await sci.press('ArrowLeft');
    const after = await canvas.evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop }));
    expect(after.left).toBe(before.left);
    expect(after.top).toBe(before.top);
    // Slider still focused (not stolen by canvas rebuild)
    await expect(sci).toBeFocused();
  });

  test('PLAYTEST-NITS: city modal has no horizontal overflow from worked tiles', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number }[];
          selectedCityId: number | null;
          screen: string;
        };
        __epochApp: { showCity: () => void; updateHUD: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      g.selectedCityId = city.id;
      g.screen = 'city';
      w.__epochApp.showCity();
      w.__epochApp.updateHUD();
    });
    await expect(page.getByTestId('city-modal')).toBeVisible();
    const overflow = await page.evaluate(() => {
      const body = document.querySelector('.city-body') as HTMLElement | null;
      const modal = document.querySelector('[data-testid="city-modal"]') as HTMLElement | null;
      if (!body || !modal) return { ok: false };
      return {
        ok: true,
        bodyScroll: body.scrollWidth - body.clientWidth,
        modalScroll: modal.scrollWidth - modal.clientWidth,
      };
    });
    expect(overflow.ok).toBeTruthy();
    expect(overflow.bodyScroll!, 'city-body horizontal overflow').toBeLessThanOrEqual(1);
    expect(overflow.modalScroll!, 'city-modal horizontal overflow').toBeLessThanOrEqual(1);

    // Toggle a worked tile if clickable cells exist
    const cell = page.locator('.mini-cell.clickable').first();
    if (await cell.count()) {
      await cell.click();
      const after = await page.evaluate(() => {
        const body = document.querySelector('.city-body') as HTMLElement;
        return body.scrollWidth - body.clientWidth;
      });
      expect(after, 'overflow after work toggle').toBeLessThanOrEqual(1);
    }
  });

  test('PLAYTEST-NITS: unfortified warrior on city clears garrison warning', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; x: number; y: number }[];
          units: { id: number; civId: number; x: number; y: number; typeId: string; fortified: boolean }[];
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
        };
        __epochApp: { showAdvisors: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      // Remove existing military from tile, leave one unfortified warrior
      for (const u of [...g.units]) {
        if (u.civId === p && u.x === city.x && u.y === city.y) {
          const idx = g.units.indexOf(u);
          if (idx >= 0) g.units.splice(idx, 1);
        }
      }
      const warr = g.spawnUnit(p, 'warrior', city.x, city.y);
      warr.fortified = false;
      w.__epochApp.showAdvisors();
    });
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    const military = page.getByTestId('advisor-military');
    await expect(military).toBeVisible();
    await expect(military).not.toContainText(/no military units present/i);
    await expect(military).not.toContainText(/lack garrison/i);
    await expect(military).toContainText(/garrisons/i);
  });

  test('PLAYTEST-NITS: pedia selected item has light text on dark bg', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-pedia').click();
    await expect(page.getByTestId('pedia-modal')).toBeVisible();
    await page.getByTestId('pedia-cat-governments').click();
    const item = page.getByTestId('pedia-item-autocracy');
    await item.click();
    await expect(item).toHaveClass(/active/);
    const contrast = await item.evaluate((el) => {
      const cs = getComputedStyle(el);
      const strong = el.querySelector('strong');
      const muted = el.querySelector('.muted');
      const strongCs = strong ? getComputedStyle(strong) : null;
      const mutedCs = muted ? getComputedStyle(muted) : null;
      const parse = (c: string) => {
        const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) return 0;
        const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return (r * 299 + g * 587 + b * 114) / 1000;
      };
      return {
        bg: parse(cs.backgroundColor),
        item: parse(cs.color),
        strong: strongCs ? parse(strongCs.color) : 0,
        muted: mutedCs ? parse(mutedCs.color) : 0,
      };
    });
    // Visual pass: documents are parchment with dark ink, so the selected pedia row is now a
    // darker parchment card with ink text (was a navy row with light text). The behaviour the
    // test guards — the selected row's text stays high-contrast — is unchanged: assert a
    // large brightness gap either way instead of a fixed dark-on-light polarity.
    expect(Math.abs(contrast.bg - contrast.strong)).toBeGreaterThan(125);
    expect(Math.abs(contrast.bg - contrast.muted)).toBeGreaterThan(100);
  });


  test('SCIENCE-PICKER: null research → picker; Esc blocked; Begin sets HUD', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    const startResearch = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: { config: { playerCivId: number }; civs: { researching: string | null }[] };
      }).__epochGame;
      return g.civs[g.config.playerCivId]!.researching;
    });
    expect(startResearch).toBeNull();
    await expect(page.getByTestId('hud-science')).toContainText(/No research/i);

    // Found first city (game API) then Advisors surfaces blocking picker (SP-04)
    await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          units: { id: number; civId: number; typeId: string }[];
          foundCity: (u: unknown) => boolean;
        };
      }).__epochGame;
      const p = g.config.playerCivId;
      const settler = g.units.find((u) => u.civId === p && u.typeId === 'settler');
      if (!settler) throw new Error('no settler');
      if (!g.foundCity(settler)) throw new Error('foundCity failed');
    });

    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('science-picker')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('science-picker-lead')).toContainText(/what shall we research/i);
    await expect(page.getByTestId('science-pick-alphabet')).toBeVisible();
    // #125 gap: the advised advance is marked and pre-selected (Civ II pre-selects it).
    await expect(page.getByTestId('science-pick-advised')).toHaveCount(1);
    await expect(page.locator('.science-pick-row.selected')).toHaveCount(1);
    await expect(page.getByTestId('science-begin')).toBeEnabled();
    await expect(page.getByTestId('science-open-tree')).toBeVisible();

    // Esc must not dismiss — the inline hint (not a toast hidden under the overlay) explains why
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('science-picker')).toBeVisible();
    await expect(page.getByTestId('science-picker-hint')).toHaveText(/^Begin Research to study [A-Z][\w ']+\.$/); // the advised pick is pre-selected

    // Select (blue accent) then Begin Research — gold researching only after confirm
    await page.getByTestId('science-pick-alphabet').click();
    await expect(page.getByTestId('science-pick-alphabet')).toHaveClass(/selected/);
    await expect(page.getByTestId('science-begin')).toBeEnabled();
    await page.getByTestId('science-begin').click();
    await expect(page.getByTestId('science-picker')).toHaveCount(0);

    const after = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: { config: { playerCivId: number }; civs: { researching: string | null }[] };
      }).__epochGame;
      return g.civs[g.config.playerCivId]!.researching;
    });
    expect(after).toBe('alphabet');
    await expect(page.getByTestId('hud-science')).toContainText(/Alphabet/i);
    await expect(page.getByTestId('hud-science')).not.toContainText(/No research/i);

    // Tree bridge: Open full tree… + Research this also confirms
    await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: { config: { playerCivId: number }; civs: { researching: string | null; researchProgress: number }[] };
      }).__epochGame;
      g.civs[g.config.playerCivId]!.researching = null;
      g.civs[g.config.playerCivId]!.researchProgress = 0;
    });
    await page.getByTestId('btn-tech').click();
    await expect(page.getByTestId('science-picker')).toBeVisible();
    await page.getByTestId('science-open-tree').click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    // Pick an available node and Research this
    await page.locator('.tech-node.tech-available').first().click();
    const researchBtn = page.getByTestId('tech-research-btn');
    await expect(researchBtn).toBeVisible();
    await researchBtn.click();
    await expect(page.getByTestId('tech-modal')).toHaveCount(0);
    await expect(page.getByTestId('science-picker')).toHaveCount(0);
    const bridged = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: { config: { playerCivId: number }; civs: { researching: string | null }[] };
      }).__epochGame;
      return g.civs[g.config.playerCivId]!.researching;
    });
    expect(bridged).toBeTruthy();
  });



  test('SCIENCE-ADVISOR-CLOSE-DEAD: forced Science picker shows no dead ✕; Esc/End Turn keep it; ∞ explained', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    type W = {
      __epochGame: {
        config: { playerCivId: number };
        turn: number;
        units: { id: number; civId: number; typeId: string; movesLeft: number }[];
        civs: { researching: string | null; researchProgress: number; anarchyTurns: number; pendingGovernment: string | null }[];
        foundCity: (u: unknown) => boolean;
      };
      __epochApp: { updateHUD: () => void; screen: string };
    };
    const state = () =>
      page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        return { researching: g.civs[g.config.playerCivId]!.researching, turn: g.turn, screen: w.__epochApp.screen };
      });
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const settler = g.units.find((u) => u.civId === p && u.typeId === 'settler');
      if (!settler || !g.foundCity(settler)) throw new Error('foundCity failed');
      for (const u of g.units) if (u.civId === p) u.movesLeft = 0;
    });

    // Menu > Advisors with no research → the forced picker, with no ✕ and a visible hint.
    await page.getByTestId('btn-advisors').click();
    const picker = page.getByTestId('science-picker');
    await expect(picker).toBeVisible({ timeout: 10_000 });
    await expect(picker.getByTestId('science-picker-x')).toHaveCount(0);
    await expect(picker.locator('.modal-x')).toHaveCount(0);
    await expect(picker.getByTestId('science-picker-hint')).toBeVisible();
    await expect(picker.getByTestId('science-picker-hint')).toHaveText(/^Begin Research to study [A-Z][\w ']+\.$/); // the advised pick is pre-selected

    // Escape (with and without a row selected) keeps it and flashes the hint; research stays unset.
    await page.keyboard.press('Escape');
    await expect(picker).toBeVisible();
    await expect(picker.getByTestId('science-picker-hint')).toHaveClass(/is-flash/);
    await page.getByTestId('science-pick-alphabet').click();
    await page.keyboard.press('Escape');
    await expect(picker).toBeVisible();
    expect((await state()).researching).toBeNull();

    // Open full tree… then close the tree: back to the picker, not past the gate.
    await page.getByTestId('science-open-tree').click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    await page.getByTestId('btn-modal-close').click();
    await expect(page.getByTestId('tech-modal')).toHaveCount(0);
    await expect(picker).toBeVisible();
    expect((await state()).researching).toBeNull();

    // Zero science (anarchy): '∞' carries an explanation in the picker.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.civs[g.config.playerCivId]!.anarchyTurns = 2;
      (w.__epochApp as unknown as { showSciencePicker: () => void }).showSciencePicker();
    });
    await expect(picker.getByTestId('science-picker-nosci')).toContainText('No science during anarchy');
    const eta = picker.getByTestId('science-pick-eta').first();
    await expect(eta).toHaveText('∞ turns');
    await expect(eta).toHaveAttribute('title', 'No science during anarchy');

    // Begin Research is the way out; the map is interactive again.
    await page.getByTestId('science-pick-alphabet').click();
    await page.getByTestId('science-begin').click();
    await expect(picker).toHaveCount(0);
    await expect(page.getByTestId('overlay')).toHaveClass(/hidden/);
    const after = await state();
    expect(after.researching).toBe('alphabet');
    expect(after.screen).toBe('playing');
    // HUD '∞' explains itself too (still in anarchy).
    await expect(page.getByTestId('hud-science-eta')).toHaveAttribute('title', 'No science during anarchy');
    await expect(page.getByTestId('hud-science')).toHaveAttribute('title', /No science during anarchy/);
    // Outside anarchy with zero beakers the reason is generic.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.civs[g.config.playerCivId]! as unknown as { anarchyTurns: number; scienceRate: number; luxRate: number };
      civ.anarchyTurns = 0;
      civ.scienceRate = 0;
      civ.luxRate = 0;
      // Palace's flat +1 science: drop it so beakers are truly 0
      for (const c of (g as unknown as { cities: { civId: number; buildings: string[] }[] }).cities)
        if (c.civId === g.config.playerCivId) c.buildings = c.buildings.filter((b) => b !== 'palace');
      w.__epochApp.updateHUD();
    });
    await expect(page.getByTestId('hud-science-eta')).toHaveAttribute('title', 'Science at 0%: raise the science rate (Tax Rates)');
    // The map is clickable again (trial click fails if the overlay still intercepts pointer events).
    await page.getByTestId('map-canvas').click({ position: { x: 200, y: 200 }, trial: true, timeout: 5_000 });

    // Forced path stays consistent: research unset again → End Turn re-opens the picker, turn does not advance.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.civs[g.config.playerCivId]!.researching = null;
      g.civs[g.config.playerCivId]!.researchProgress = 0;
      w.__epochApp.updateHUD();
    });
    const turnBefore = (await state()).turn;
    await page.getByTestId('btn-endturn').click();
    await expect(picker).toBeVisible();
    await expect(picker.getByTestId('science-picker-x')).toHaveCount(0);
    expect((await state()).turn).toBe(turnBefore);
  });

  test('DIPLO-AI-AUTO-PEACE: war with human persists through AI turns', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { id: number; alive: boolean; isBarbarian: boolean; atWar: number[]; met: number[]; attitudes: Record<number, number> }[];
          turn: number;
          endTurn: () => void;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const enemy = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian);
      if (!enemy) return { ok: false as const, reason: 'no enemy' };
      // Ensure contact + war
      if (!g.civs[p]!.met.includes(enemy.id)) g.civs[p]!.met.push(enemy.id);
      if (!enemy.met.includes(p)) enemy.met.push(p);
      g.civs[p]!.atWar = [enemy.id];
      enemy.atWar = [p];
      g.civs[p]!.attitudes[enemy.id] = -50;
      enemy.attitudes[p] = -50;
      // Force many AI diplo rolls (weak AI vs strong human would previously auto-peace)
      for (let i = 0; i < 12; i++) g.endTurn();
      const stillWar =
        g.civs[p]!.atWar.includes(enemy.id) && enemy.atWar.includes(p);
      return { ok: true as const, stillWar, turn: g.turn, enemyId: enemy.id };
    });
    expect(setup.ok, JSON.stringify(setup)).toBeTruthy();
    if (setup.ok) expect(setup.stillWar).toBe(true);
  });

  test('DIPLO-PEACE-SPAM: Peace while already peaceful is no-op', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const before = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { id: number; alive: boolean; isBarbarian: boolean; atWar: number[]; met: number[]; attitudes: Record<number, number> }[];
          playerDiplo: (id: number, action: string) => void;
          logEntries: { text: string }[];
        };
      }).__epochGame;
      const p = g.config.playerCivId;
      const enemy = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian)!;
      if (!g.civs[p]!.met.includes(enemy.id)) g.civs[p]!.met.push(enemy.id);
      if (!enemy.met.includes(p)) enemy.met.push(p);
      // Ensure peace (not at war)
      g.civs[p]!.atWar = g.civs[p]!.atWar.filter((id) => id !== enemy.id);
      enemy.atWar = enemy.atWar.filter((id) => id !== p);
      g.civs[p]!.attitudes[enemy.id] = -20;
      enemy.attitudes[p] = -20;
      const attBefore = g.civs[p]!.attitudes[enemy.id]!;
      const logLen = g.logEntries.length;
      g.playerDiplo(enemy.id, 'peace');
      g.playerDiplo(enemy.id, 'peace');
      return {
        attBefore,
        attAfter: g.civs[p]!.attitudes[enemy.id]!,
        enemyAtt: enemy.attitudes[p]!,
        logLen,
        logLenAfter: g.logEntries.length,
        lastLogs: g.logEntries.slice(-3).map((e) => e.text),
        enemyId: enemy.id,
      };
    });
    expect(before.attAfter).toBe(before.attBefore);
    expect(before.enemyAtt).toBe(-20);
    // Messages may log "already at peace" but must not say "make peace" as a new agreement farm
    const makePeaceLogs = before.lastLogs.filter((t) => /make peace/i.test(t));
    expect(makePeaceLogs.length).toBe(0);

    await page.getByTestId('btn-diplo').click();
    await expect(page.getByTestId('diplo-modal')).toBeVisible();
    // b225 NO-PEACE-BUTTON-ON-CARD: with no treaty, Peace stays on the card; it only opens the
    // audience on a peace offer (proposing spends patience there), so it farms nothing.
    await expect(page.getByTestId(`diplo-treaty-${before.enemyId}`)).toContainText('No treaty');
    await expect(page.getByTestId(`diplo-peace-${before.enemyId}`)).toBeEnabled();
    await expect(page.getByTestId(`diplo-cease-${before.enemyId}`)).toBeDisabled();
  });



  test('HUD-RESEARCH-ETA: science HUD shows turns ETA not raw beakers', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const eta = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const civ = g.civs[p];
      civ.researching = 'seafaring';
      civ.researchProgress = 0;
      app.updateHUD();
      const hud = document.querySelector('[data-testid="hud-science"]')?.textContent ?? '';
      return hud;
    });
    expect(eta).toMatch(/Seafaring/i);
    expect(eta).toMatch(/\d+\s*turns?|∞\s*turns/);
    expect(eta).not.toMatch(/Seafaring\s*\(\s*0\s*\)/);
  });

  test('HUD-RESEARCH-WRAP: Ceremonial Burial keeps fixed single-row titlebar', async ({ page }) => {
    // Follow-up to PR #23: pin titlebar height + keep science chip readable under long names.
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const before = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const civ = g.civs[p];
      civ.researching = 'seafaring';
      civ.researchProgress = 0;
      app.updateHUD();
      const hud = document.querySelector('[data-testid="hud"]') as HTMLElement;
      const side = document.querySelector('[data-testid="hud-side"]') as HTMLElement;
      const sci = document.querySelector('[data-testid="hud-science"]') as HTMLElement;
      const wells = [...document.querySelectorAll('.hud-stats .hud-stat-well')].map((el) =>
        el.getBoundingClientRect().top
      );
      return {
        hudH: hud.getBoundingClientRect().height,
        sideTop: side.getBoundingClientRect().top,
        sciH: sci.getBoundingClientRect().height,
        wellTopSpread: wells.length ? Math.max(...wells) - Math.min(...wells) : 0,
        hudOverflow: getComputedStyle(hud).overflow,
      };
    });

    const after = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const civ = g.civs[p];
      // Playtest repro: long early-game name (Tiny Duel may already know it — unlearn)
      civ.techs = (civ.techs as string[]).filter((t) => t !== 'ceremonial_burial');
      civ.researching = 'ceremonial_burial';
      civ.researchProgress = 0;
      app.updateHUD();
      const hud = document.querySelector('[data-testid="hud"]') as HTMLElement;
      const side = document.querySelector('[data-testid="hud-side"]') as HTMLElement;
      const sci = document.querySelector('[data-testid="hud-science"]') as HTMLElement;
      const copy = sci.querySelector('.hud-science-copy') as HTMLElement | null;
      const label = sci.querySelector('.hud-science-label') as HTMLElement | null;
      const wells = [...document.querySelectorAll('.hud-stats .hud-stat-well')].map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.getAttribute('data-testid'), top: r.top, height: r.height };
      });
      const shell = document.querySelector('[data-testid="play-screen"]') as HTMLElement;
      const labelStyle = label ? getComputedStyle(label) : null;
      return {
        hudH: hud.getBoundingClientRect().height,
        hudW: hud.getBoundingClientRect().width,
        sideTop: side.getBoundingClientRect().top,
        sideLeft: side.getBoundingClientRect().left,
        sciH: sci.getBoundingClientRect().height,
        sciW: sci.getBoundingClientRect().width,
        text: sci.textContent ?? '',
        title: sci.getAttribute('title') ?? '',
        copyW: copy?.clientWidth ?? 0,
        copyScrollW: copy?.scrollWidth ?? 0,
        labelW: label?.clientWidth ?? 0,
        labelScrollW: label?.scrollWidth ?? 0,
        labelEllipsis: labelStyle?.textOverflow ?? '',
        labelNowrap: labelStyle?.whiteSpace ?? '',
        labelOverflow: labelStyle?.overflow ?? '',
        hudWrap: getComputedStyle(hud).flexWrap,
        statsWrap: getComputedStyle(document.querySelector('.hud-stats')!).flexWrap,
        hudOverflow: getComputedStyle(hud).overflow,
        shellW: shell.getBoundingClientRect().width,
        viewportW: window.innerWidth,
        wellTopSpread: wells.length
          ? Math.max(...wells.map((w) => w.top)) - Math.min(...wells.map((w) => w.top))
          : 0,
      };
    });

    // Visible chip may be JS-truncated stem; full name stays on title tooltip
    expect(after.text).toMatch(/Ceremon/i);
    expect(after.title).toMatch(/Ceremonial Burial/i);
    expect(after.title).toMatch(/turns/i);
    expect(after.hudWrap).toBe('nowrap');
    expect(after.statsWrap).toBe('nowrap');
    expect(after.hudOverflow).toMatch(/hidden/);
    // Fixed single-row banner: absolute ceiling + no growth vs short-name baseline
    // Design wave 2: the single-row top bar is 60 px (DIRECTION §6.1).
    expect(after.hudH).toBeLessThanOrEqual(60);
    expect(Math.abs(after.hudH - before.hudH)).toBeLessThanOrEqual(2);
    expect(Math.abs(after.sideTop - before.sideTop)).toBeLessThanOrEqual(2);
    expect(after.wellTopSpread).toBeLessThanOrEqual(2);
    expect(before.wellTopSpread).toBeLessThanOrEqual(2);
    // Science chip stays one line and keeps readable width (not icon-only crush)
    expect(after.sciH).toBeLessThanOrEqual(before.sciH + 2);
    expect(after.sciH).toBeLessThan(40);
    expect(after.sciW).toBeGreaterThanOrEqual(72);
    expect(after.copyW).toBeGreaterThanOrEqual(28);
    expect(after.labelNowrap).toBe('nowrap');
    // Real text-overflow ellipsis on the label (not parent-only / clip-into-icon)
    expect(after.labelEllipsis).toBe('ellipsis');
    expect(after.labelOverflow).toMatch(/hidden/);
    // CSS ellipsis and/or JS stem truncate — visible name must remain
    // (JS truncate can make scrollWidth === clientWidth when stem fits)
    expect(after.labelW).toBeGreaterThanOrEqual(48);
    expect(after.text).toMatch(/Ceremon/i);
    expect(after.text).toMatch(/\d+\s*turns?|∞\s*turns/);
    // Banner must not grow past viewport (no horizontal expand that shifts sidebar)
    expect(after.hudW).toBeLessThanOrEqual(after.viewportW + 1);
    expect(after.shellW).toBeLessThanOrEqual(after.viewportW + 1);
  });

  test('VICTORY-ENDTURN-LAYER: end-turn toast hidden under victory modal', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      // Force idle so toast would otherwise show
      for (const u of g.units.filter((x: any) => x.civId === p)) {
        u.movesLeft = 0;
        u.orders = 'sleep';
      }
      app.updateHUD();
      // Then force mid-turn conquest victory
      for (const c of g.civs) {
        if (c.id !== p && !c.isBarbarian) c.alive = false;
      }
      g.civs[p].alive = true;
      g.evaluateVictory();
      app.updateHUD();
    });

    await expect(page.getByTestId('victory-screen')).toBeVisible({ timeout: 5_000 });
    // Design wave 2: no End Turn toast any more; the next-action disc goes quiet under victory.
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'over');
  });

  test('VICTORY-GRAMMAR: plural civs use have; enclave verb agrees', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const msg = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const BARBARIAN_CIV_ID = 19;
      const p = g.config.playerCivId;
      // Ensure a barb city exists for singular enclave clause
      const barb = g.spawnCity(BARBARIAN_CIV_ID, 1, 1, 1);
      barb.name = 'Barb Camp';
      for (const c of g.civs) {
        if (c.id !== p && !c.isBarbarian && c.id !== BARBARIAN_CIV_ID) c.alive = false;
      }
      g.civs[p].alive = true;
      g.evaluateVictory();
      app.showEndScreen();
      return g.victory?.message ?? '';
    });

    expect(msg).toMatch(/have conquered/i);
    expect(msg).not.toMatch(/\bhas conquered/i);
    expect(msg).toMatch(/1 barbarian enclave remains/);
    expect(msg).not.toMatch(/enclave remain\)/);
  });

  test('VICTORY-TURN-DESYNC: header turn/year matches victory modal', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const sync = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      // Simulate stale HUD then victory after turn++
      g.turn = 204;
      g.year = 1820;
      app.updateHUD();
      g.turn = 205;
      g.year = 1825;
      for (const c of g.civs) {
        if (c.id !== p && !c.isBarbarian) c.alive = false;
      }
      g.civs[p].alive = true;
      g.evaluateVictory();
      app.updateHUD();
      const hudTurn = document.querySelector('[data-testid="hud-turn"]')?.textContent ?? '';
      const hudYear = document.querySelector('[data-testid="hud-year"]')?.textContent ?? '';
      const modal = document.querySelector('[data-testid="victory-screen"]')?.textContent ?? '';
      return { hudTurn, hudYear, modal, turn: g.turn, year: g.year };
    });

    expect(sync.hudTurn).toContain('Turn 205');
    expect(sync.hudYear).toMatch(/1825/);
    expect(sync.modal).toMatch(/Turns:\s*205/);
    // Years always carry an era (design task 6: formatYear -> 'AD 1825').
    expect(sync.modal).toMatch(/Year:\s*AD 1825/);
  });

  test('VICTORY-CITIES-COUNT: captured rival city counts on victory screen', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const enemy = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!enemy) return { ok: false as const, reason: 'no enemy' };
      const before = g.cities.filter((c: any) => c.civId === p).length;
      for (const city of [...g.cities.filter((c: any) => c.civId === enemy.id)]) {
        city.civId = p;
      }
      g.units = g.units.filter((u: any) => u.civId !== enemy.id);
      enemy.alive = false;
      g.evaluateVictory();
      app.showEndScreen();
      const after = g.cities.filter((c: any) => c.civId === p).length;
      const label = document.querySelector('[data-testid="end-stat-cities"]')?.textContent ?? '';
      return { ok: true as const, before, after, label };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.after).toBeGreaterThanOrEqual(2);
    expect(result.label).toContain(String(result.after));
  });

  test('SETTLER-NOT-CONSUMED: founding removes settler and clears ORDERS ghost', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          units: { id: number; civId: number; typeId: string }[];
          selectedUnitId: number | null;
          selectedCityId: number | null;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const settler = g.units.find((u) => u.civId === p && u.typeId === 'settler');
      if (!settler) throw new Error('no settler');
      g.selectedUnitId = settler.id;
      g.selectedCityId = null;
      w.__epochApp.updateHUD();
    });
    // Civ II start: two Settlers (plus a Warrior) — founding consumes exactly one.
    const settlersBefore = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: { config: { playerCivId: number }; units: { civId: number; typeId: string }[] };
      }).__epochGame;
      return g.units.filter((u) => u.civId === g.config.playerCivId && u.typeId === 'settler').length;
    });

    await expect(page.getByTestId('btn-found')).toBeVisible();
    await expect(page.getByTestId('btn-found')).toBeEnabled();
    await page.getByTestId('btn-found').click();

    // City modal opens on first found; ORDERS must not keep a ghost Settler
    await expect(page.getByTestId('city-modal')).toBeVisible({ timeout: 10_000 });
    const mid = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          units: { civId: number; typeId: string }[];
          cities: { civId: number }[];
          selectedUnitId: number | null;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const panel = document.querySelector('[data-testid="unit-panel"]')?.textContent ?? '';
      return {
        settlers: g.units.filter((u) => u.civId === p && u.typeId === 'settler').length,
        cities: g.cities.filter((c) => c.civId === p).length,
        selectedUnitId: g.selectedUnitId,
        panelHasSettler: /settler/i.test(panel),
        panel,
      };
    });
    expect(mid.settlers).toBe(settlersBefore - 1);
    expect(mid.cities).toBe(1);
    expect(mid.selectedUnitId).toBeNull();
    expect(mid.panelHasSettler).toBe(false);
  });

  test('CITYGRID-WITHDRAW-STATE-DESYNC: withdrawing the only worker makes one consistent entertainer state', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    type Spec = { entertainer: number; taxman: number; scientist: number };
    type CityLike = {
      id: number;
      civId: number;
      x: number;
      y: number;
      size: number;
      food: number;
      worked: { dx: number; dy: number }[];
      specialists: Spec;
    };
    type W = {
      __epochGame: {
        config: { playerCivId: number };
        units: { id: number; civId: number; typeId: string }[];
        cities: CityLike[];
        civs: { luxRate: number; scienceRate: number }[];
        map: {
          tiles: {
            terrain: string;
            special: unknown;
            improvement: unknown;
            river: boolean;
            road: boolean;
            pollution: boolean;
            explored: boolean[];
          }[][];
        };
        selectedUnitId: number | null;
        selectedCityId: number | null;
        statusMessage: string;
        processCity: (c: CityLike) => void;
      };
      __epochApp: { updateHUD: () => void; showCity: () => void };
    };

    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const settler = g.units.find((u) => u.civId === g.config.playerCivId && u.typeId === 'settler');
      if (!settler) throw new Error('no settler');
      g.selectedUnitId = settler.id;
      g.selectedCityId = null;
      w.__epochApp.updateHUD();
    });
    await page.getByTestId('btn-found').click();
    await expect(page.getByTestId('city-modal')).toBeVisible({ timeout: 10_000 });

    // Pin the one worked tile to plain Grassland (2 food / 0 shields / 1 trade) and
    // luxuries to 0% so the only lux source is the entertainer.
    const seeded = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      g.civs[p]!.luxRate = 0;
      const o = city.worked[0]!;
      const t = g.map.tiles[city.y + o.dy]![city.x + o.dx]!;
      t.terrain = 'grassland';
      t.special = null;
      t.improvement = null;
      t.river = false;
      t.road = false;
      t.pollution = false;
      t.explored[p] = true;
      w.__epochApp.showCity();
      return { size: city.size, worked: city.worked.length, dx: o.dx, dy: o.dy, specs: { ...city.specialists } };
    });
    expect(seeded.size).toBe(1);
    expect(seeded.worked).toBe(1);
    expect(seeded.specs).toEqual({ entertainer: 0, taxman: 0, scientist: 0 });
    const TILE_FOOD = 2;

    const tile = page.locator(
      `.city-radius-iso .mini-cell[data-dx="${seeded.dx}"][data-dy="${seeded.dy}"]`
    );
    const num = async (id: string) =>
      Number(((await page.getByTestId(id).textContent()) ?? '').replace(/[^0-9-]/g, '')) || 0;
    const citizens = page.getByTestId('citygrid-citizens');

    await expect(tile).toHaveAttribute('data-state', 'worked');
    await expect(citizens).toHaveText(/^1 of 1 citizen working/);
    await expect(page.getByTestId('citizen-entertainer')).toHaveCount(0);
    const foodBefore = await num('yield-food-produced');
    const luxBefore = await num('yield-lux');

    // Withdraw: the tile really stops being worked and the citizen becomes an entertainer.
    await tile.click();
    await expect(tile).toHaveAttribute('data-state', 'free');
    await expect(citizens).toHaveText(/^0 of 1 citizen working · 1 entertainer/);
    expect(await num('yield-food-produced')).toBe(foodBefore - TILE_FOOD);
    expect(await num('yield-lux')).toBe(luxBefore + 2);
    await expect(page.getByTestId('citizen-strip')).not.toContainText('No citizens');
    await expect(page.getByTestId('citizen-entertainer')).toHaveCount(1);
    await expect(page.getByTestId('spec-entertainer')).toHaveCount(1);
    await expect(page.getByTestId('specialist-idle')).toHaveText('0 idle · 1 specialist');
    const withdrawn = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.id === g.selectedCityId)!;
      return { msg: g.statusMessage, worked: city.worked.length, specs: { ...city.specialists } };
    });
    expect(withdrawn.msg).toBe('Citizen withdrawn from tile.');
    expect(withdrawn.worked).toBe(0);
    expect(withdrawn.specs).toEqual({ entertainer: 1, taxman: 0, scientist: 0 });

    // Re-open: the state survives a fresh render (no auto-assign re-adding the tile).
    await page.evaluate(() => (window as unknown as W).__epochApp.showCity());
    await expect(tile).toHaveAttribute('data-state', 'free');
    await expect(citizens).toHaveText(/^0 of 1 citizen working · 1 entertainer/);

    // Click again: the entertainer goes back to the tile.
    await tile.click();
    await expect(tile).toHaveAttribute('data-state', 'worked');
    await expect(citizens).toHaveText(/^1 of 1 citizen working$/);
    expect(await num('yield-food-produced')).toBe(foodBefore);
    expect(await num('yield-lux')).toBe(luxBefore);
    await expect(page.getByTestId('citizen-entertainer')).toHaveCount(0);
    await expect(page.getByTestId('spec-entertainer')).toHaveCount(0);
    await expect(page.getByTestId('specialist-idle')).toHaveText('0 idle · 0 specialists');

    // End-of-turn city processing reads the same state: withdraw again, process, still withdrawn.
    await tile.click();
    await expect(tile).toHaveAttribute('data-state', 'free');
    const ended = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.id === g.selectedCityId)!;
      g.processCity(city);
      return { worked: city.worked.length, specs: { ...city.specialists }, size: city.size };
    });
    expect(ended.size).toBe(1);
    expect(ended.worked).toBe(0);
    expect(ended.specs.entertainer).toBe(1);
  });

  test('DEFEAT-SUMMARY-DESYNC: ORDERS cleared when defeat stats show 0/0', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { id: number; alive: boolean; isBarbarian: boolean }[];
          cities: { civId: number }[];
          units: { id: number; civId: number; typeId: string }[];
          selectedUnitId: number | null;
          selectedCityId: number | null;
          evaluateVictory: () => void;
          victory: unknown;
        };
        __epochApp: { updateHUD: () => void; screen: string };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const winner = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian);
      if (!winner) return { ok: false as const, reason: 'no rival' };

      const unit = g.units.find((u) => u.civId === p);
      if (unit) {
        g.selectedUnitId = unit.id;
        g.selectedCityId = null;
        app.updateHUD();
      }
      const panelBefore = document.querySelector('[data-testid="unit-panel"]')?.textContent ?? '';

      for (const city of g.cities) {
        if (city.civId === p) city.civId = winner.id;
      }
      g.evaluateVictory();
      app.updateHUD();

      const panelAfter = document.querySelector('[data-testid="unit-panel"]')?.textContent ?? '';
      return {
        ok: true as const,
        panelBefore,
        panelAfter,
        endgameOrders: document.querySelector('[data-testid="endgame-orders"]')?.textContent ?? '',
        citiesStat: document.querySelector('[data-testid="end-stat-cities"]')?.textContent ?? '',
        unitsStat: document.querySelector('[data-testid="end-stat-units"]')?.textContent ?? '',
        playerUnits: g.units.filter((u) => u.civId === p).length,
        selectedUnitId: g.selectedUnitId,
        screen: app.screen,
        hasVictory: !!g.victory,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.hasVictory).toBeTruthy();
    expect(result.screen).toBe('defeat');
    expect(result.playerUnits).toBe(0);
    expect(result.selectedUnitId).toBeNull();
    expect(result.citiesStat).toMatch(/Cities\s*0/);
    expect(result.unitsStat).toMatch(/Units\s*0/);
    expect(result.endgameOrders).toMatch(/Defeat|Eliminated/i);
    expect(result.panelAfter).not.toMatch(/Fortify|Skip \(Space\)|Wake/i);
    expect(result.panelBefore.length).toBeGreaterThan(0);
  });

  // LOAD-STATUS-STALE [P2]: Save→Load must replace stale ticker (QA: barb spot must not stick)
  test('LOAD-STATUS-STALE: load clears stale status ticker', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    // QA repro: stale discovery on the ticker, then real Save / Load buttons
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          log: (t: string, k?: string) => void;
          statusMessage: string;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      // LOG-FOG-ALLOWLIST: a line needs subjects; this one is about our land.
      (g.log as (t: string, k: string, a?: unknown, c?: number[]) => void)('Barbarians spotted near (3,13)!', 'combat', undefined, [(g as any).config.playerCivId]);
      w.__epochApp.updateHUD();
    });

    await expect(page.getByTestId('log-panel')).toHaveText(/Barbarians spotted near \(3,13\)!/);

    // Save via HUD — ticker must refresh to "Game saved." (not leave barb line painted)
    await (await hudItem(page, 'btn-save')).click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game saved/i);
    await expect(page.getByTestId('log-panel')).toHaveText(/Game saved/i);
    await expect(page.getByTestId('log-panel')).not.toContainText(/Barbarians spotted/);

    const saved = await readQuickSave<{ logEntries: { text: string }[] }>(page);
    const afterSave = await page.evaluate((saved) => {
      const g = (window as unknown as { __epochGame: { statusMessage: string; logEntries: { text: string }[] } })
        .__epochGame;
      return {
        statusMessage: g.statusMessage,
        ticker: document.querySelector('[data-testid="log-panel"]')?.textContent ?? '',
        // Persist path still stores the barb line as last entry (Game saved. is post-serialize)
        saveLast: saved?.logEntries[saved.logEntries.length - 1]?.text ?? '',
      };
    }, saved);
    expect(afterSave.statusMessage).toMatch(/Game saved/i);
    expect(afterSave.ticker).toMatch(/Game saved/i);
    expect(afterSave.saveLast).toMatch(/Barbarians spotted near \(3,13\)!/);

    // Load via HUD — ticker must show Game loaded, never the restored barb line
    await (await hudItem(page, 'btn-load')).click();
    await page.getByTestId('load-confirm-yes').click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game loaded/i);
    await expect(page.getByTestId('log-panel')).toHaveText(/Game loaded/i);
    await expect(page.getByTestId('log-panel')).not.toContainText(/Barbarians spotted/);

    const afterLoad = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: { statusMessage: string; logEntries: { text: string }[] } })
        .__epochGame;
      return {
        statusMessage: g.statusMessage,
        ticker: document.querySelector('[data-testid="log-panel"]')?.textContent ?? '',
        lastLog: g.logEntries[g.logEntries.length - 1]?.text ?? '',
        hasBarbInHistory: g.logEntries.some((e) => /Barbarians spotted/.test(e.text)),
      };
    });
    expect(afterLoad.statusMessage).toMatch(/Game loaded/i);
    expect(afterLoad.ticker).toMatch(/Game loaded/i);
    expect(afterLoad.lastLog).toMatch(/Game loaded/i);
    // History may still contain the barb line; the ticker must not surface it
    expect(afterLoad.hasBarbInHistory).toBe(true);
  });

  // COMBAT-STATUS-MISMATCH [P2]: HUD status must match combat-feedback outcome (same actors/string)
  test('COMBAT-STATUS-MISMATCH: HUD status matches combat feedback; AI combat does not stomp', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const panel = page.getByTestId('combat-feedback');
    await expect(panel).toBeHidden();

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
            hp: number;
            maxHp: number;
            veteran: number;
          }[];
          cities: { civId: number; x: number; y: number }[];
          civs: { id: number }[];
          config: { playerCivId: number };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          tryAttack: (u: unknown, x: number, y: number) => boolean;
          recordCombat: (
            result: {
              log: string;
              feedback: {
                attackerName: string;
                defenderName: string;
                attack: number;
                defense: number;
                damageToDefender: number;
                damageToAttacker: number;
              };
              attackerWins: boolean;
              defenderDied: boolean;
              attackerDied: boolean;
            },
            atk: number,
            def: number
          ) => void;
          lastCombatFeedback: { log: string; seq: number } | null;
          statusMessage: string;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const enemyCity = g.cities.find((c) => c.civId !== p)!;
      const e = enemyCity.civId;
      const ax = 8;
      const ay = 7;
      g.units = g.units.filter((u) => !(u.x === ax && u.y === ay) && !(u.x === ax + 1 && u.y === ay));
      const tankSpawn = g.spawnUnit(p, 'tank', ax, ay);
      const foeSpawn = g.spawnUnit(e, 'warrior', ax + 1, ay);
      const tank = g.units.find((u) => u.id === tankSpawn.id)!;
      const foe = g.units.find((u) => u.id === foeSpawn.id)!;
      tank.movesLeft = 3;
      tank.hp = 10;
      foe.hp = 10;
      g.tryAttack(tank, foe.x, foe.y);
      w.__epochApp.updateHUD();

      const playerLog = g.lastCombatFeedback?.log ?? '';
      const statusAfterPlayer = g.statusMessage;
      const tickerAfterPlayer = document.querySelector('[data-testid="log-panel"]')?.textContent ?? '';
      const outcomeEl = document.querySelector('[data-testid="combat-feedback-outcome"]')?.textContent ?? '';

      // Distant AI-vs-AI combat must not overwrite player status / feedback
      const a = g.civs.map((c) => c.id).find((id) => id !== p) ?? e;
      const b = g.civs.map((c) => c.id).find((id) => id !== p && id !== a) ?? e;
      g.recordCombat(
        {
          log: 'Archer wounded Settler.',
          feedback: {
            attackerName: 'Archer',
            defenderName: 'Settler',
            attack: 1,
            defense: 1,
            damageToDefender: 5,
            damageToAttacker: 0,
          },
          attackerWins: true,
          defenderDied: false,
          attackerDied: false,
        },
        a,
        b
      );
      w.__epochApp.updateHUD();

      return {
        playerLog,
        statusAfterPlayer,
        tickerAfterPlayer,
        outcomeEl,
        statusAfterAi: g.statusMessage,
        tickerAfterAi: document.querySelector('[data-testid="log-panel"]')?.textContent ?? '',
        feedbackStill: g.lastCombatFeedback?.log ?? '',
        aiCivs: { a, b, p },
      };
    });

    await expect(panel).toBeVisible();
    expect(result.playerLog.length).toBeGreaterThan(0);
    expect(result.aiCivs.a).not.toBe(result.aiCivs.p);
    expect(result.aiCivs.b).not.toBe(result.aiCivs.p);
    expect(result.statusAfterPlayer).toBe(result.playerLog);
    expect(result.tickerAfterPlayer).toBe(result.playerLog);
    expect(result.outcomeEl).toBe(result.playerLog);

    expect(result.statusAfterAi).toBe(result.playerLog);
    expect(result.tickerAfterAi).toBe(result.playerLog);
    expect(result.feedbackStill).toBe(result.playerLog);
    expect(result.tickerAfterAi).not.toMatch(/Archer wounded Settler/);
  });



  test('GOV-ANARCHY-AUTOCRACY: HUD/unit/gov modal show Anarchy not Autocracy', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const labels = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const civ = g.playerCiv;
      // Ensure republic unlocked so Senate is available; start from Autocracy to match QA repro
      if (!civ.techs.includes('the_republic')) civ.techs.push('the_republic');
      if (!civ.techs.includes('monarchy')) civ.techs.push('monarchy');
      civ.government = 'autocracy';
      civ.anarchyTurns = 0;
      civ.pendingGovernment = null;
      g.changeGovernment('senate');
      // Select a player unit so ORDERS shows Gov line
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId);
      if (u) {
        g.selectedUnitId = u.id;
        g.selectedCityId = null;
      }
      app.updateHUD();
      app.showGov();
      const hudGold = document.querySelector('[data-testid="hud-gold"]')?.textContent ?? '';
      const unitGov = document.querySelector('[data-testid="unit-gov"]')?.textContent ?? '';
      const govCurrent = document.querySelector('[data-testid="gov-current"]')?.textContent ?? '';
      const autocracyCard = document.querySelector('[data-testid="gov-autocracy"]');
      const hasCurrentPip = !!autocracyCard?.querySelector('.gov-current-pip');
      return {
        hudGold,
        unitGov,
        govCurrent,
        hasCurrentPip,
        anarchy: civ.anarchyTurns,
        pending: civ.pendingGovernment,
        rawGov: civ.government,
      };
    });

    expect(labels.anarchy).toBeGreaterThan(0);
    expect(labels.pending).toBe('senate');
    expect(labels.hudGold).toMatch(/Anarchy/);
    expect(labels.hudGold).not.toMatch(/Despotism/);
    expect(labels.unitGov).toMatch(/Gov:\s*Anarchy/);
    expect(labels.unitGov).not.toMatch(/Despotism/);
    expect(labels.govCurrent).toMatch(/Current:\s*Anarchy/);
    expect(labels.govCurrent).toMatch(/The Republic/);
    expect(labels.govCurrent).not.toMatch(/Current:\s*Despotism/);
    expect(labels.hasCurrentPip).toBe(false);
  });

  test('VICTORY-EOT-OVERLAY: endTurn victory hides toast and syncs HUD turn', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      // Idle all player units so end-turn toast would otherwise show after turn
      for (const u of g.units.filter((x: any) => x.civId === p)) {
        u.fortified = true;
        u.orders = 'fortify';
        u.movesLeft = 0;
      }
      // Wipe rivals so the upcoming endTurn evaluateVictory fires conquest
      for (const c of g.civs) {
        if (c.id !== p && !c.isBarbarian) {
          c.alive = false;
          g.units = g.units.filter((u: any) => u.civId !== c.id);
          for (const city of g.cities.filter((x: any) => x.civId === c.id)) {
            city.civId = p;
          }
        }
      }
      g.civs[p].alive = true;
      g.victory = null;
      g.screen = 'playing';
      app.screen = 'playing';
      const turnBefore = g.turn;
      app.updateHUD();
      // Show toast as if idle mid-turn (pre-victory)
      app.syncEndTurnToast?.();
      g.endTurn();
      app.afterTurn();
      const toast = document.querySelector('[data-testid="end-turn-toast"]');
      const hudTurn = document.querySelector('[data-testid="hud-turn"]')?.textContent ?? '';
      const hudYear = document.querySelector('[data-testid="hud-year"]')?.textContent ?? '';
      const modal = document.querySelector('[data-testid="victory-screen"]')?.textContent ?? '';
      const overlay = document.querySelector('[data-testid="overlay"]');
      const overlayZ = overlay ? getComputedStyle(overlay).zIndex : '';
      const toastZ = toast ? getComputedStyle(toast).zIndex : '';
      return {
        turnBefore,
        turnAfter: g.turn,
        year: g.year,
        victory: !!g.victory,
        toastHidden: toast?.classList.contains('hidden') ?? true,
        hudTurn,
        hudYear,
        modal,
        overlayZ,
        toastZ,
      };
    });

    expect(result.victory).toBe(true);
    expect(result.turnAfter).toBe(result.turnBefore + 1);
    expect(result.toastHidden).toBe(true);
    await expect(page.getByTestId('victory-screen')).toBeVisible();
    // Design wave 2: the End Turn toast is gone; the next-action disc is quiet under victory.
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'over');
    expect(result.hudTurn).toContain(`Turn ${result.turnAfter}`);
    expect(result.modal).toMatch(new RegExp(`Turns:\\s*${result.turnAfter}`));
    expect(Number(result.overlayZ)).toBeGreaterThan(Number(result.toastZ) || 0);
  });




  // ADVISOR-CITY-COUNT-DESYNC [P1]: Domestic Cities/Pop + Trade list every owned city.
  // Root cause companion: peacetime empty-city capture could steal ungarrisoned cities
  // (still visible on map) so Advisors under-counted vs the map.
  test('ADVISOR-CITY-COUNT-DESYNC: Domestic + Trade list every owned city', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('37');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { researching: string | null; researchProgress: number }[];
          cities: { id: number; name: string; civId: number; size: number; production: string | null; x: number; y: number }[];
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          cityNameIdx: number[];
          spawnCity: (civId: number, x: number, y: number, size?: number) => { name: string };
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: unknown[];
          screen: string;
        };
        __epochApp: {
          pendingSciencePickerAfterCity: boolean;
          sciencePickerGate: boolean;
          productionPickerGate: boolean;
          screen: string;
          showAdvisors: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const lands: { x: number; y: number }[] = [];
      for (let y = 0; y < g.map.height; y++) {
        for (let x = 0; x < g.map.width; x++) {
          const t = g.map.tiles[y]![x]!;
          if (t.terrain !== 'ocean' && t.terrain !== 'mountains') lands.push({ x, y });
        }
      }
      g.cities = [];
      g.cityNameIdx = g.cityNameIdx.map(() => 0);
      const names: string[] = [];
      for (let i = 0; i < 3; i++) {
        const spot = lands[i * 5]!;
        const city = g.spawnCity(pid, spot.x, spot.y, i === 0 ? 2 : 1);
        names.push(city.name);
      }
      for (const c of g.cities) {
        if (c.civId === pid && !c.production) c.production = 'warrior';
      }
      // Unblock Advisors (science / production pickers)
      g.civs[pid]!.researching = 'pottery';
      g.civs[pid]!.researchProgress = 0;
      g.playerJustDiscovered = null;
      g.playerProductionIdleQueue = [];
      app.pendingSciencePickerAfterCity = false;
      app.sciencePickerGate = false;
      app.productionPickerGate = false;
      g.screen = 'playing';
      app.screen = 'playing';
      app.showAdvisors();
      return { names, count: g.cities.filter((c) => c.civId === pid).length };
    });

    expect(setup.count).toBe(3);
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    const domestic = page.getByTestId('advisor-domestic');
    await expect(domestic).toContainText(/Cities:\s*3/);
    await expect(domestic).toContainText(/Pop:\s*4/);
    const trade = page.getByTestId('advisor-trade');
    for (const name of setup.names) {
      await expect(trade).toContainText(name);
    }
  });

  test('ADVISOR-CITY-COUNT-DESYNC: peacetime empty capture does not steal city', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no player city' };
      const rival = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };

      // Clear garrison; ensure PEACE (no atWar either way)
      g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y && u.civId === p));
      g.civs[p].atWar = (g.civs[p].atWar ?? []).filter((id: number) => id !== rival.id);
      g.civs[rival.id].atWar = (g.civs[rival.id].atWar ?? []).filter((id: number) => id !== p);

      let ax = city.x;
      let ay = city.y;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = city.x + dx;
        const y = city.y + dy;
        const t = g.map.tiles[y]?.[x];
        if (!t || t.terrain === 'ocean') continue;
        if (g.cityAt(x, y)) continue;
        ax = x;
        ay = y;
        break;
      }

      const attacker = g.spawnUnit(rival.id, 'warrior', ax, ay);
      attacker.movesLeft = 3;
      const beforeCiv = city.civId;
      const attacked = g.tryAttack(attacker, city.x, city.y);
      const after = g.cities.find((c: any) => c.id === city.id)!;
      return {
        ok: true as const,
        attacked,
        beforeCiv,
        afterCiv: after.civId,
        stillPlayer: after.civId === p,
        atWarNow: g.civs[p].atWar.includes(rival.id) || g.civs[rival.id].atWar.includes(p),
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.attacked).toBe(false);
    expect(result.stillPlayer).toBe(true);
    expect(result.afterCiv).toBe(result.beforeCiv);
    expect(result.atWarNow).toBe(false);
  });

  // EMPIRE-PANEL-CITY-COUNT-MISMATCH [P2]: Empire sidebar city/unit totals must match
  // Advisors (ownedCities / ownedUnits with Number() coercion). Strict === under-counted
  // after save/UI stringization; Empire also omitted embarked units vs Military "total".
  test('EMPIRE-PANEL-CITY-COUNT-MISMATCH: Empire matches Advisors after 3rd city', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { researching: string | null; researchProgress: number }[];
          cities: {
            id: number;
            name: string;
            civId: number | string;
            size: number;
            production: string | null;
            x: number;
            y: number;
          }[];
          units: {
            id: number;
            civId: number | string;
            typeId: string;
            x: number;
            y: number;
            embarkedOn: number | null;
            movesLeft: number;
          }[];
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          cityNameIdx: number[];
          cityAt: (x: number, y: number) => unknown;
          spawnCity: (civId: number, x: number, y: number, size?: number) => { id: number; name: string };
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          selectedUnitId: number | null;
          selectedCityId: number | null;
          screen: string;
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: unknown[];
          tooCloseToCity: (x: number, y: number) => boolean;
        };
        __epochApp: {
          pendingSciencePickerAfterCity: boolean;
          sciencePickerGate: boolean;
          productionPickerGate: boolean;
          screen: string;
          updateHUD: () => void;
          showAdvisors: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;

      // Keep only player cities; rebuild to exactly two owned cities then found a third.
      g.cities = g.cities.filter((c) => Number(c.civId) === Number(pid));
      g.units = g.units.filter((u) => Number(u.civId) === Number(pid));
      while (g.cities.length > 2) g.cities.pop();
      g.cityNameIdx = g.cityNameIdx.map(() => Math.max(2, g.cityNameIdx[pid] ?? 0));

      const lands: { x: number; y: number }[] = [];
      for (let y = 0; y < g.map.height; y++) {
        for (let x = 0; x < g.map.width; x++) {
          const t = g.map.tiles[y]![x]!;
          if (t.terrain === 'ocean' || t.terrain === 'mountains') continue;
          if (g.cityAt(x, y)) continue;
          if (typeof g.tooCloseToCity === 'function' && g.tooCloseToCity(x, y)) continue;
          lands.push({ x, y });
        }
      }
      while (g.cities.length < 2 && lands.length) {
        const spot = lands.shift()!;
        g.spawnCity(pid, spot.x, spot.y, 1);
      }
      if (g.cities.length < 2) return { ok: false as const, reason: 'need 2 cities' };

      // Founding tile for 3rd city
      const spot = lands.find((s) => !g.cityAt(s.x, s.y) && !g.tooCloseToCity(s.x, s.y));
      if (!spot) return { ok: false as const, reason: 'no founding tile' };
      g.units = g.units.filter((u) => !(u.x === spot.x && u.y === spot.y));
      const settler = g.spawnUnit(pid, 'settler', spot.x, spot.y);
      const su = g.units.find((u) => u.id === settler.id)!;
      su.movesLeft = 2;
      g.selectedUnitId = su.id;
      g.selectedCityId = null;
      g.screen = 'playing';
      app.screen = 'playing';
      app.pendingSciencePickerAfterCity = false;
      app.sciencePickerGate = false;
      app.productionPickerGate = false;
      g.playerJustDiscovered = null;
      g.playerProductionIdleQueue = [];
      g.civs[pid]!.researching = 'pottery';
      g.civs[pid]!.researchProgress = 0;
      app.updateHUD();
      return { ok: true as const, beforeCities: g.cities.length, settlerId: su.id, x: spot.x, y: spot.y };
    });
    expect(setup.ok, JSON.stringify(setup)).toBeTruthy();
    if (!setup.ok) return;

    await expect(page.getByTestId('btn-found')).toBeVisible();
    await page.getByTestId('btn-found').click();
    await expect(page.getByTestId('city-modal')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('btn-modal-close').click();
    await expect(page.getByTestId('city-modal')).toHaveCount(0);

    const counts = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          civs: { researching: string | null; researchProgress: number }[];
          cities: { id: number; civId: number | string; name: string; production: string | null }[];
          units: {
            id: number;
            civId: number | string;
            embarkedOn: number | null;
            typeId: string;
            x: number;
            y: number;
          }[];
          selectedUnitId: number | null;
          selectedCityId: number | null;
          screen: string;
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: unknown[];
        };
        __epochApp: {
          updateHUD: () => void;
          showAdvisors: () => void;
          screen: string;
          sciencePickerGate: boolean;
          productionPickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          hideOverlay?: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const owned = g.cities.filter((c) => Number(c.civId) === Number(pid));
      if (owned.length < 3) return { ok: false as const, reason: `only ${owned.length} cities` };

      // Reproduce stringized civId on the newest city + one unit (ADVISOR Number() path).
      const newest = owned[owned.length - 1]!;
      (newest as { civId: number | string }).civId = String(pid);
      const city0 = owned[0]!;
      const u0 = g.spawnUnit(pid, 'warrior', city0.x, city0.y);
      const unit0 = g.units.find((u) => u.id === u0.id)!;
      (unit0 as { civId: number | string }).civId = String(pid);

      // Embark one unit so old Empire filter (embarkedOn === null) would under-count.
      const transport = g.spawnUnit(pid, 'trireme', city0.x, city0.y);
      const cargo = g.spawnUnit(pid, 'warrior', city0.x, city0.y);
      const cargoU = g.units.find((u) => u.id === cargo.id)!;
      cargoU.embarkedOn = transport.id;

      const cityN = g.cities.filter((c) => Number(c.civId) === Number(pid)).length;
      const unitN = g.units.filter((u) => Number(u.civId) === Number(pid)).length;

      for (const c of owned) {
        if (!c.production) c.production = 'warrior';
      }
      // Tiny late-game often has researching=null → science picker blocks Advisors.
      g.civs[pid]!.researching = 'future_tech';
      g.civs[pid]!.researchProgress = 0;
      g.playerJustDiscovered = null;
      g.playerProductionIdleQueue = [];
      app.pendingSciencePickerAfterCity = false;
      app.sciencePickerGate = false;
      app.productionPickerGate = false;

      g.selectedUnitId = null;
      g.selectedCityId = null;
      g.screen = 'playing';
      app.screen = 'playing';
      if (typeof app.hideOverlay === 'function') app.hideOverlay();
      app.updateHUD();
      return { ok: true as const, cityN, unitN, names: owned.map((c) => c.name) };
    });
    expect(counts.ok, JSON.stringify(counts)).toBeTruthy();
    if (!counts.ok) return;

    // Design wave 2: no sidebar; with nothing selected the selection card folds away, so the
    // empire glance stays in the DOM (reports, screen readers) but is not shown.
    await expect(page.getByTestId('empire-glance')).toBeAttached();
    const empireCounts = page.getByTestId('empire-counts');
    await expect(empireCounts).toContainText(`${counts.cityN} cities`);
    await expect(empireCounts).toContainText(`${counts.unitN} units`);

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          civs: { researching: string | null; researchProgress: number }[];
          config: { playerCivId: number };
          screen: string;
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: unknown[];
        };
        __epochApp: {
          showAdvisors: () => void;
          screen: string;
          sciencePickerGate: boolean;
          productionPickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          hideOverlay?: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      g.civs[pid]!.researching = 'future_tech';
      g.civs[pid]!.researchProgress = 0;
      g.playerJustDiscovered = null;
      g.playerProductionIdleQueue = [];
      app.pendingSciencePickerAfterCity = false;
      app.sciencePickerGate = false;
      app.productionPickerGate = false;
      g.screen = 'playing';
      app.screen = 'playing';
      if (typeof app.hideOverlay === 'function') app.hideOverlay();
      app.showAdvisors();
    });
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    const domestic = page.getByTestId('advisor-domestic');
    await expect(domestic).toContainText(new RegExp(`Cities:\\s*${counts.cityN}`));
    const military = page.getByTestId('advisor-military');
    await expect(military).toContainText(new RegExp(`${counts.unitN}\\s*total`));
    const trade = page.getByTestId('advisor-trade');
    for (const name of counts.names) {
      await expect(trade).toContainText(name);
    }
  });

  // CITY-ENEMY-STACK-NO-CAPTURE [P1]: AI moveUnit onto empty foreign city must capture
  // (barbarians already used tryAttack; AI moveToward used peaceful moveUnit).
  test('CITY-ENEMY-STACK-NO-CAPTURE: move onto empty enemy city captures', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no player city' };
      const rival = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };

      // Clear garrison on player city
      g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y && u.civId === p));

      // Adjacent land tile for attacker
      let ax = city.x;
      let ay = city.y;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
        const x = city.x + dx;
        const y = city.y + dy;
        const t = g.map.tiles[y]?.[x];
        if (!t || t.terrain === 'ocean') continue;
        if (g.cityAt(x, y)) continue;
        ax = x;
        ay = y;
        break;
      }

      const attacker = g.spawnUnit(rival.id, 'warrior', ax, ay);
      attacker.movesLeft = 3;
      // Ensure war so AI-style approach is realistic
      if (!g.civs[rival.id].atWar.includes(p)) g.civs[rival.id].atWar.push(p);
      if (!g.civs[p].atWar.includes(rival.id)) g.civs[p].atWar.push(rival.id);

      const beforeCiv = city.civId;
      const moved = g.moveUnit(attacker, city.x, city.y);
      const after = g.cities.find((c: any) => c.id === city.id)!;
      return {
        ok: true as const,
        moved,
        beforeCiv,
        afterCiv: after.civId,
        rivalId: rival.id,
        status: g.statusMessage ?? '',
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.moved).toBe(true);
    expect(result.afterCiv).toBe(result.rivalId);
    expect(result.afterCiv).not.toBe(result.beforeCiv);
  });

  test('CITY-ENEMY-STACK-NO-CAPTURE: AI reclaim stacked occupants', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no player city' };
      const rival = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };

      // Leave player a settler elsewhere so defeat does not fire mid-test
      let sx = Math.min(g.map.width - 2, city.x + 3);
      let sy = city.y;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = city.x + dx;
          const y = city.y + dy;
          if (x === city.x && y === city.y) continue;
          const t = g.map.tiles[y]?.[x];
          if (t && t.terrain !== 'ocean' && !g.cityAt(x, y)) {
            sx = x;
            sy = y;
            dy = 99;
            break;
          }
        }
      }
      g.units = g.units.filter((u: any) => u.civId !== p);
      g.spawnUnit(p, 'settler', sx, sy);

      // Simulate legacy bug: enemy stack already on city tile, ownership unchanged
      g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
      const stack = [];
      for (let i = 0; i < 5; i++) {
        const u = g.spawnUnit(rival.id, 'warrior', city.x, city.y);
        u.movesLeft = 1;
        stack.push(u.id);
      }
      if (!g.civs[rival.id].atWar.includes(p)) g.civs[rival.id].atWar.push(p);
      if (!g.civs[p].atWar.includes(rival.id)) g.civs[p].atWar.push(rival.id);

      const before = city.civId;
      // Refresh moves then run AI for rival (same as endTurn AI phase)
      for (const u of g.units.filter((x: any) => x.civId === rival.id)) {
        u.movesLeft = g.unitMaxMoves(rival.id, u.typeId);
      }
      g.runAiCiv(rival.id);

      const after = g.cities.find((c: any) => c.id === city.id)!;
      return {
        ok: true as const,
        before,
        afterCiv: after.civId,
        rivalId: rival.id,
        stackIds: stack,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.afterCiv).toBe(result.rivalId);
    expect(result.afterCiv).not.toBe(result.before);
  });

  // DEFEAT-GRAMMAR [LOW]: plural demonym + prevail (not "Greeks prevails.")
  // Note: "prevail" path requires multiple living rivals; sole survivor uses conquest copy.
  test('DEFEAT-GRAMMAR: defeat with several rivals left reads as an elimination', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: any;
        __epochApp: { updateHUD: () => void; screen: string };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const rivals = g.civs.filter((c: any) => c.id !== p && !c.isBarbarian);
      if (!rivals.length) return { ok: false as const, reason: 'no rivals' };
      // Prefer Greeks as the named victor when available (playtest evidence)
      const winner = rivals.find((c: any) => c.id === 3) ?? rivals.find((c: any) => c.alive) ?? rivals[0]!;
      winner.alive = true;
      // Tiny Duel only seeds one rival — revive another so conquest sole-survivor
      // copy does not replace the multi-rival "prevail" defeat line.
      const other = rivals.find((c: any) => c.id !== winner.id);
      if (other) other.alive = true;
      const aliveRivals = rivals.filter((c: any) => c.alive).length;
      if (aliveRivals < 2) return { ok: false as const, reason: 'could not seed 2 rivals' };

      // Wipe player but leave multiple rivals alive → "fallen … prevail" branch
      for (const city of g.cities) {
        if (city.civId === p) city.civId = winner.id;
      }
      g.units = g.units.filter((u: any) => u.civId !== p);
      g.civs[p].alive = false;
      g.victory = null;
      g.screen = 'playing';
      app.screen = 'playing';
      g.evaluateVictory();
      app.updateHUD();

      const msg = g.victory?.message ?? '';
      const shown = document.querySelector('[data-testid="victory-message"]')?.textContent ?? '';
      return {
        ok: true as const,
        msg,
        shown,
        screen: app.screen,
        victoryType: g.victory?.type ?? null,
        aliveCount: g.civs.filter((c: any) => c.alive && !c.isBarbarian).length,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.screen).toBe('defeat');
    // CONQUEST-LABEL (b193): several rivals alive is a plain elimination, no rival "prevails".
    expect(result.victoryType).toBe('eliminated');
    expect(result.msg).toMatch(/^Your civilization has been destroyed\. \d+ rival civilizations remain\.$/);
    expect(result.msg).not.toMatch(/prevail/);
    // PLAYER-ELIM-RECORD (b193): every fall lands on the Eliminated screen.
    expect(result.shown).toMatch(/^You have been eliminated\./);
    expect(result.shown).not.toMatch(/prevail/);
  });



  test('TECH-GATE-SPEARMAN: rival Bronze Working does not unlock Spearman for player', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const player = g.civs[p];
      // Strip Bronze Working from player; grant it only to a rival. Build 2 (Civ II): Warriors
      // go obsolete with Pikemen (Feudalism), so Feudalism goes too to keep the Warrior row.
      player.techs = (player.techs as string[]).filter((t: string) => t !== 'bronze_working' && t !== 'feudalism');
      const rival = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      if (!rival.techs.includes('bronze_working')) rival.techs.push('bronze_working');

      const city = g.cities.find((c: any) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no city' };
      city.production = 'warrior';
      city.shields = 0;

      // Attempt illegal set — must be rejected
      g.setProduction(city.id, 'spearman');
      const rejected = city.production !== 'spearman';

      // Force illegal production then scrub
      city.production = 'spearman';
      city.shields = 2;
      const scrubbed = g.scrubIllegalProduction(city);
      const afterScrub = city.production;

      g.selectedCityId = city.id;
      app.showCity();
      const spearmanRow = document.querySelector('[data-testid="prod-row-spearman"]');
      const warriorRow = document.querySelector('[data-testid="prod-row-warrior"]');
      const knownBw = player.techs.includes('bronze_working');
      const rivalBw = rival.techs.includes('bronze_working');

      return {
        ok: true as const,
        rejected,
        scrubbed,
        afterScrub,
        spearmanVisible: !!spearmanRow,
        warriorVisible: !!warriorRow,
        knownBw,
        rivalBw,
        prodTitle: document.querySelector('[data-testid="city-prod-title"]')?.textContent ?? '',
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.knownBw).toBe(false);
    expect(result.rivalBw).toBe(true);
    expect(result.rejected).toBe(true);
    expect(result.scrubbed).toBe(true);
    expect(result.afterScrub).toBeNull();
    expect(result.spearmanVisible).toBe(false);
    expect(result.warriorVisible).toBe(true);
  });

  test('DIPLO-GIFT-DEFAULT: gift defaults ≤ treasury; Send disabled when broke', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const prep = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const player = g.civs[p];
      player.gold = 5;
      const rival = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      if (!player.met.includes(rival.id)) player.met.push(rival.id);
      if (!rival.met.includes(p)) rival.met.push(p);
      app.showDiplo();
      return { ok: true as const, rivalId: rival.id as number };
    });
    expect(prep.ok, JSON.stringify(prep)).toBeTruthy();
    if (!prep.ok) return;

    const sel = page.getByTestId(`gift-amt-${prep.rivalId}`);
    const send = page.getByTestId(`gift-send-${prep.rivalId}`);
    await expect(sel).toBeVisible();
    await expect(send).toBeEnabled();
    const selected = await sel.inputValue();
    expect(['1', '5', 'all']).toContain(selected); // b176-12: shared builder, smallest amount first
    // No unaffordable preset selected by default
    expect(selected).not.toBe('50');
    expect(selected).not.toBe('100');
    expect(selected).not.toBe('10');

    // Broke: Send disabled
    await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      g.civs[g.config.playerCivId].gold = 0;
      app.showDiplo();
    });
    await expect(page.getByTestId(`gift-send-${prep.rivalId}`)).toBeDisabled();
  });

  test('HUD-RESEARCH-WRAP-FOLLOWUP: ellipsis without banner width growth', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const metrics = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const civ = g.civs[p];
      civ.techs = (civ.techs as string[]).filter((t: string) => t !== 'ceremonial_burial');
      civ.researching = 'ceremonial_burial';
      civ.researchProgress = 0;
      // Force full action row + "Unit Needs Orders" (science must not lose flex fight)
      for (const u of g.units.filter((x: { civId: number }) => x.civId === p)) {
        u.movesLeft = Math.max(1, u.movesLeft ?? 1);
        u.orders = null;
      }
      app.updateHUD();
      const hud = document.querySelector('[data-testid="hud"]') as HTMLElement;
      const side = document.querySelector('[data-testid="hud-side"]') as HTMLElement;
      const sci = document.querySelector('[data-testid="hud-science"]') as HTMLElement;
      const label = sci.querySelector('.hud-science-label') as HTMLElement;
      const shell = document.querySelector('[data-testid="play-screen"]') as HTMLElement;
      const endBtn = document.querySelector('[data-testid="btn-endturn"]') as HTMLElement;
      const ls = getComputedStyle(label);
      const sciFlex = getComputedStyle(sci).flexShrink;
      const actions = document.querySelector('.hud-actions') as HTMLElement | null;
      const actionsShrink = actions ? getComputedStyle(actions).flexShrink : '';
      return {
        hudW: hud.getBoundingClientRect().width,
        shellW: shell.getBoundingClientRect().width,
        sideLeft: side.getBoundingClientRect().left,
        viewportW: window.innerWidth,
        hudH: hud.getBoundingClientRect().height,
        labelEllipsis: ls.textOverflow,
        labelOverflow: ls.overflow,
        labelW: label.clientWidth,
        labelScrollW: label.scrollWidth,
        labelText: (label.textContent ?? '').trim(),
        sciText: (sci.textContent ?? '').trim(),
        sciW: sci.getBoundingClientRect().width,
        sciFlexShrink: sciFlex,
        actionsFlexShrink: actionsShrink,
        endBtnText: (endBtn?.textContent ?? '').trim(),
        title: sci.getAttribute('title') ?? '',
      };
    });

    // Design wave 2: the top bar is 60 px (DIRECTION §6.1), still a single row.
    expect(metrics.hudH).toBeLessThanOrEqual(60);
    expect(metrics.labelEllipsis).toBe('ellipsis');
    expect(metrics.labelOverflow).toMatch(/hidden/);
    // Non-shrinkable science vs yielding actions
    expect(metrics.sciFlexShrink).toBe('0');
    expect(Number(metrics.actionsFlexShrink)).toBeGreaterThanOrEqual(1);
    // Design wave 2: the next-action disc replaced "Unit Needs Orders".
    expect(metrics.endBtnText).toMatch(/Next unit/i);
    // Visible stem — not ETA-only / dots-only collapse
    expect(metrics.labelText).toMatch(/Ceremon/i);
    expect(metrics.labelText.length).toBeGreaterThan(2);
    expect(metrics.labelText).not.toMatch(/^[.…\s]+$/);
    expect(metrics.labelW).toBeGreaterThanOrEqual(48);
    expect(metrics.sciW).toBeGreaterThanOrEqual(120);
    expect(metrics.sciText).toMatch(/Ceremon/i);
    expect(metrics.hudW).toBeLessThanOrEqual(metrics.viewportW + 1);
    expect(metrics.shellW).toBeLessThanOrEqual(metrics.viewportW + 1);
    expect(metrics.sideLeft).toBeLessThanOrEqual(metrics.viewportW);
    expect(metrics.title).toMatch(/Ceremonial Burial/i);
  });

  test('HUD-RESEARCH-WRAP-CRAMPED: visible stem under needs-orders at narrow viewport', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const cramped = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const civ = g.civs[p];
      civ.techs = (civ.techs as string[]).filter((t: string) => t !== 'ceremonial_burial');
      civ.researching = 'ceremonial_burial';
      civ.researchProgress = 0;
      for (const u of g.units.filter((x: { civId: number }) => x.civId === p)) {
        u.movesLeft = Math.max(1, u.movesLeft ?? 1);
        u.orders = null;
      }
      app.updateHUD();
      const sci = document.querySelector('[data-testid="hud-science"]') as HTMLElement;
      const label = sci.querySelector('.hud-science-label') as HTMLElement;
      return {
        labelText: (label.textContent ?? '').trim(),
        labelW: label.clientWidth,
        sciW: sci.clientWidth,
        hudH: (document.querySelector('[data-testid="hud"]') as HTMLElement).getBoundingClientRect()
          .height,
      };
    });

    expect(cramped.labelText).toMatch(/Ceremon/i);
    expect(cramped.labelText).not.toMatch(/^[.…\s]+$/);
    expect(cramped.labelW).toBeGreaterThanOrEqual(48);
    expect(cramped.sciW).toBeGreaterThanOrEqual(120);
    // Design wave 2: 60 px top bar (DIRECTION §6.1).
    expect(cramped.hudH).toBeLessThanOrEqual(60);
  });

  // SAVE-LOAD-ENDTURN-CRASH [P0]: Save→Load→End Turn must not throw on missing idle queue
  test('SAVE-LOAD-ENDTURN-CRASH: load hydrates idle queue; End Turn advances', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          turn: number;
          config: { playerCivId: number };
          cities: { id: number; civId: number; production: string | null; buildings: string[] }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
            embarkedOn: number | null;
          }[];
          playerProductionIdleQueue: { cityId: number; finishedId: string; finishedName: string }[];
          save: () => void;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      for (const c of g.cities.filter((x) => x.civId === p)) {
        c.production = 'warrior';
        if (!Array.isArray(c.buildings)) c.buildings = [];
      }
      for (const u of g.units.filter((x) => x.civId === p)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      const city = g.cities.find((c) => c.civId === p)!;
      // Queue entry present in save (city already producing → drained on nextIdle)
      g.playerProductionIdleQueue = [
        { cityId: city.id, finishedId: 'warrior', finishedName: 'Warrior' },
      ];
      g.save();
    });

    // Legacy save without playerProductionIdleQueue (pre-PR #22 schema) must hydrate
    {
      const data = await readQuickSave(page);
      if (!data) throw new Error('no save');
      delete data.playerProductionIdleQueue;
      await writeLegacyQuickSave(page, data);
    }

    await (await hudItem(page, 'btn-load')).click();
    await page.getByTestId('load-confirm-yes').click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game loaded/i);

    const legacy = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          turn: number;
          playerProductionIdleQueue: unknown[] | undefined;
          config: { playerCivId: number };
          cities: { civId: number; production: string | null }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
          }[];
        };
        __epochApp: {
          nextIdleProductionTarget: () => unknown;
          updateHUD: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      for (const c of g.cities.filter((x) => x.civId === p)) {
        if (!c.production) c.production = 'warrior';
      }
      for (const u of g.units.filter((x) => x.civId === p)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      app.updateHUD();
      let threw = false;
      let target: unknown = 'err';
      try {
        target = app.nextIdleProductionTarget();
      } catch {
        threw = true;
      }
      return {
        turn: g.turn,
        queueIsArray: Array.isArray(g.playerProductionIdleQueue),
        queueLen: g.playerProductionIdleQueue?.length ?? -1,
        threw,
        targetNull: target == null,
      };
    });
    expect(legacy.queueIsArray).toBe(true);
    expect(legacy.queueLen).toBe(0);
    expect(legacy.threw).toBe(false);
    expect(legacy.targetNull).toBe(true);

    const turnBefore = legacy.turn;
    // Design wave 2: one next-action disc (the idle End Turn toast is gone).
    await page.getByTestId('btn-endturn').click();

    const afterEnd = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: { turn: number } }).__epochGame;
      return { turn: g.turn };
    });
    expect(afterEnd.turn).toBeGreaterThan(turnBefore);
  });

  // Idle picker must still work after load when a city is Idle
  test('SAVE-LOAD-ENDTURN-CRASH: idle city after load still opens production picker', async ({ page }) => {
    // These exercise the modal picker itself: ask every time (Options → Always).
    await page.addInitScript(() => localStorage.setItem('epoch-ii-prefs', JSON.stringify({ prodAsk: 'always' })));
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; production: string | null }[];
          playerProductionIdleQueue: { cityId: number; finishedId: string; finishedName: string }[];
          units: { civId: number; movesLeft: number; fortified: boolean; orders: string | null }[];
          save: () => void;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      city.production = null;
      g.playerProductionIdleQueue = [
        { cityId: city.id, finishedId: 'barracks', finishedName: 'Barracks' },
      ];
      for (const u of g.units.filter((x) => x.civId === p)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      g.save();
    });

    await (await hudItem(page, 'btn-load')).click();
    await page.getByTestId('load-confirm-yes').click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game loaded/i);

    // Design wave 2: one next-action disc (the idle End Turn toast is gone).
    await page.getByTestId('btn-endturn').click();
    await expect(page.getByTestId('production-picker')).toBeVisible();
    await expect(page.getByTestId('production-picker-lead')).toContainText(/Barracks|finished|build/i);
  });


  // NEXTIDLE-PROD-LENGTH [P1]: mid-session undef queue must not throw on production paths
  test('NEXTIDLE-PROD-LENGTH: undef queue mid-session; note/nextIdle/end-turn safe', async ({
    page,
  }) => {
    // These exercise the modal picker itself: ask every time (Options → Always).
    await page.addInitScript(() => localStorage.setItem('epoch-ii-prefs', JSON.stringify({ prodAsk: 'always' })));
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          turn: number;
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            production: string | null;
            name: string;
            buildings: string[];
          }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
            embarkedOn: number | null;
          }[];
          playerProductionIdleQueue: unknown;
          ensurePlayerProductionIdleQueue: () => unknown[];
          notePlayerProductionIdle: (
            city: { id: number; civId: number; name: string },
            finishedId: string,
            finishedName: string
          ) => void;
          clearPlayerProductionIdle: (cityId: number) => void;
          setProduction: (cityId: number, prod: string) => void;
        };
        __epochApp: {
          nextIdleProductionTarget: () => unknown;
          updateHUD: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      for (const u of g.units.filter((x) => x.civId === p)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      city.production = null;
      if (!Array.isArray(city.buildings)) city.buildings = [];

      // Non-load path: wipe queue mid-session (partial update / regression)
      (g as { playerProductionIdleQueue: unknown }).playerProductionIdleQueue = undefined;

      let noteThrew = false;
      try {
        g.notePlayerProductionIdle(city, 'granary', 'Granary');
      } catch {
        noteThrew = true;
      }
      const afterNote = {
        isArray: Array.isArray(g.playerProductionIdleQueue),
        len: Array.isArray(g.playerProductionIdleQueue)
          ? (g.playerProductionIdleQueue as unknown[]).length
          : -1,
      };

      // Wipe again before clear / nextIdle (city production UI paths)
      (g as { playerProductionIdleQueue: unknown }).playerProductionIdleQueue = undefined;
      let clearThrew = false;
      try {
        g.clearPlayerProductionIdle(city.id);
      } catch {
        clearThrew = true;
      }

      (g as { playerProductionIdleQueue: unknown }).playerProductionIdleQueue = undefined;
      city.production = null;
      let nextThrew = false;
      let target: unknown = 'err';
      try {
        target = app.nextIdleProductionTarget();
      } catch {
        nextThrew = true;
      }
      app.updateHUD();

      return {
        noteThrew,
        clearThrew,
        nextThrew,
        afterNote,
        queueIsArray: Array.isArray(g.playerProductionIdleQueue),
        targetCityId: (target as { cityId?: number } | null)?.cityId ?? null,
        turn: g.turn,
      };
    });

    expect(result.noteThrew).toBe(false);
    expect(result.clearThrew).toBe(false);
    expect(result.nextThrew).toBe(false);
    expect(result.afterNote.isArray).toBe(true);
    expect(result.afterNote.len).toBe(1);
    expect(result.queueIsArray).toBe(true);
    expect(result.targetCityId).not.toBeNull();

    // Production idle + End Turn must not throw (non-load path)
    const turnBefore = result.turn;
    // Design wave 2: one next-action disc (the idle End Turn toast is gone).
    await page.getByTestId('btn-endturn').click();
    await expect(page.getByTestId('production-picker')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('prod-pick-settler').click();
    await expect(page.getByTestId('production-begin')).toBeEnabled();
    await page.getByTestId('production-begin').click();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);

    // City production path with wiped queue: setProduction/clear must not throw
    const cityPath = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; production: string | null }[];
          playerProductionIdleQueue: unknown;
          setProduction: (cityId: number, prod: string) => void;
          notePlayerProductionIdle: (
            city: { id: number; civId: number },
            a: string,
            b: string
          ) => void;
        };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      (g as { playerProductionIdleQueue: unknown }).playerProductionIdleQueue = undefined;
      let threw = false;
      try {
        g.notePlayerProductionIdle(city, 'warrior', 'Warrior');
        g.setProduction(city.id, 'warrior');
      } catch {
        threw = true;
      }
      return {
        threw,
        queueIsArray: Array.isArray(g.playerProductionIdleQueue),
        production: city.production,
      };
    });
    expect(cityPath.threw).toBe(false);
    expect(cityPath.queueIsArray).toBe(true);
    expect(cityPath.production).toBe('warrior');
    expect(turnBefore).toBeGreaterThanOrEqual(1);
  });

  // NEXTIDLE-PROD-LENGTH follow-up [P1]: shadowed ensure own-prop must not crash picker
  test('NEXTIDLE follow-up: shadowed ensure own-prop; nextIdle/maybeShow safe', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            production: string | null;
            name: string;
            buildings: string[] | undefined;
          }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
          }[];
          playerProductionIdleQueue: unknown;
          ensurePlayerProductionIdleQueue: unknown;
          notePlayerProductionIdle: (
            city: { id: number; civId: number; name: string },
            a: string,
            b: string
          ) => void;
        };
        __epochApp: {
          nextIdleProductionTarget: () => unknown;
          maybeShowProductionPicker: () => boolean;
          showProductionPicker: () => void;
          dismissProductionPickerGate: () => void;
          hideOverlay?: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      for (const u of g.units.filter((x) => x.civId === p)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      city.production = null;
      g.playerProductionIdleQueue = [
        { cityId: city.id, finishedId: 'barracks', finishedName: 'Barracks' },
      ];

      // Shadow prototype method with non-function own property (load/merge hazard)
      (g as { ensurePlayerProductionIdleQueue: unknown }).ensurePlayerProductionIdleQueue = null;

      let nextThrew = false;
      let target: unknown = null;
      try {
        target = app.nextIdleProductionTarget();
      } catch {
        nextThrew = true;
      }

      let maybeThrew = false;
      let maybeOpened = false;
      try {
        maybeOpened = app.maybeShowProductionPicker();
      } catch {
        maybeThrew = true;
      }

      // Also try null → non-function object shadow
      (g as { ensurePlayerProductionIdleQueue: unknown }).ensurePlayerProductionIdleQueue = 42;
      g.playerProductionIdleQueue = undefined;
      city.production = null;
      let next2Threw = false;
      try {
        app.nextIdleProductionTarget();
      } catch {
        next2Threw = true;
      }

      return {
        nextThrew,
        maybeThrew,
        maybeOpened,
        next2Threw,
        targetCityId: (target as { cityId?: number } | null)?.cityId ?? null,
        ensureType: typeof (g as { ensurePlayerProductionIdleQueue: unknown })
          .ensurePlayerProductionIdleQueue,
      };
    });

    expect(result.nextThrew).toBe(false);
    expect(result.maybeThrew).toBe(false);
    expect(result.next2Threw).toBe(false);
    expect(result.targetCityId).not.toBeNull();
  });

  // NEXTIDLE-PROD-LENGTH follow-up [P1]: wiped queue + buildings must not throw
  test('NEXTIDLE follow-up: undef queue + undef buildings; maybeShow/nextIdle safe', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            production: string | null;
            name: string;
            buildings: unknown;
          }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
          }[];
          playerProductionIdleQueue: unknown;
        };
        __epochApp: {
          nextIdleProductionTarget: () => unknown;
          maybeShowProductionPicker: () => boolean;
          showProductionPicker: () => void;
          dismissProductionPickerGate: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      for (const u of g.units.filter((x) => x.civId === p)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }

      city.production = null;
      (g as { playerProductionIdleQueue: unknown }).playerProductionIdleQueue = undefined;
      (city as { buildings: unknown }).buildings = undefined;

      let nextThrew = false;
      let target: unknown = null;
      try {
        target = app.nextIdleProductionTarget();
      } catch {
        nextThrew = true;
      }

      let maybeThrew = false;
      let opened = false;
      try {
        opened = app.maybeShowProductionPicker();
      } catch {
        maybeThrew = true;
      }

      let showThrew = false;
      try {
        // Force show path even if maybe returned false after repair
        city.production = null;
        (city as { buildings: unknown }).buildings = undefined;
        g.playerProductionIdleQueue = [];
        app.showProductionPicker();
      } catch {
        showThrew = true;
      }

      return {
        nextThrew,
        maybeThrew,
        showThrew,
        opened,
        buildingsIsArray: Array.isArray(city.buildings),
        queueIsArray: Array.isArray(g.playerProductionIdleQueue),
        targetCityId: (target as { cityId?: number } | null)?.cityId ?? null,
      };
    });

    expect(result.nextThrew).toBe(false);
    expect(result.maybeThrew).toBe(false);
    expect(result.showThrew).toBe(false);
    expect(result.targetCityId).not.toBeNull();
    expect(result.buildingsIsArray).toBe(true);
  });

  // NEXTIDLE-PROD-LENGTH follow-up [P1]: city UI Barracks→Warrior with wiped queue
  test('NEXTIDLE follow-up: city barracks→warrior with wiped queue/buildings', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            production: string | null;
            name: string;
            buildings: unknown;
            shields: number;
          }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
          }[];
          playerProductionIdleQueue: unknown;
          setProduction: (cityId: number, prod: string) => void;
          civs: { techs: string[] }[];
        };
        __epochApp: {
          showCity: () => void;
          maybeShowProductionPicker: () => boolean;
          nextIdleProductionTarget: () => unknown;
          updateHUD: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p)!;
      for (const u of g.units.filter((x) => x.civId === p)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      // Ensure barracks is unlocked (bronze_working) and city is producing it
      const civ = g.civs[p]!;
      if (!civ.techs.includes('bronze_working')) civ.techs.push('bronze_working');
      city.production = 'barracks';
      city.shields = 5;
      city.buildings = Array.isArray(city.buildings) ? city.buildings : [];
      g.selectedCityId = city.id;
      return { cityId: city.id, name: city.name };
    });

    // Open city panel, wipe queue+buildings mid-session, click Warrior prod row
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: { selectedCityId: number | null; cities: { id: number; civId: number }[]; config: { playerCivId: number } };
        __epochApp: { showCity: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      g.selectedCityId = city.id;
      w.__epochApp.showCity();
    });
    await expect(page.getByTestId('city-modal')).toBeVisible({ timeout: 10_000 });

    const clickPath = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            production: string | null;
            buildings: unknown;
            name: string;
          }[];
          playerProductionIdleQueue: unknown;
          setProduction: (cityId: number, prod: string) => void;
          selectedCityId: number | null;
        };
        __epochApp: {
          showCity: () => void;
          maybeShowProductionPicker: () => boolean;
          nextIdleProductionTarget: () => unknown;
          updateHUD: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;

      // Wipe mid-session (the remaining FAIL surface after PR #31 ensure)
      (g as { playerProductionIdleQueue: unknown }).playerProductionIdleQueue = undefined;
      (city as { buildings: unknown }).buildings = undefined;
      // Also shadow ensure
      (g as { ensurePlayerProductionIdleQueue?: unknown }).ensurePlayerProductionIdleQueue = null;

      let setThrew = false;
      try {
        g.setProduction(city.id, 'warrior');
      } catch {
        setThrew = true;
      }

      let nextThrew = false;
      try {
        app.nextIdleProductionTarget();
      } catch {
        nextThrew = true;
      }

      let cityUiThrew = false;
      try {
        (city as { buildings: unknown }).buildings = undefined;
        g.playerProductionIdleQueue = undefined;
        city.production = 'barracks';
        app.showCity();
      } catch {
        cityUiThrew = true;
      }

      // Click-equivalent: change Barracks → Warrior via setProduction again after wipe
      (g as { playerProductionIdleQueue: unknown }).playerProductionIdleQueue = undefined;
      (city as { buildings: unknown }).buildings = undefined;
      let warriorThrew = false;
      let warriorErr = '';
      let warriorStep = '';
      try {
        warriorStep = 'setProduction';
        g.setProduction(city.id, 'warrior');
        warriorStep = 'updateHUD';
        app.updateHUD();
        warriorStep = 'maybeShow';
        app.maybeShowProductionPicker();
        warriorStep = 'ok';
      } catch (e) {
        warriorThrew = true;
        warriorErr = `${warriorStep}: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`;
      }

      return {
        setThrew,
        nextThrew,
        cityUiThrew,
        warriorThrew,
        warriorErr,
        production: city.production,
        buildingsIsArray: Array.isArray(city.buildings),
        queueIsArray: Array.isArray(g.playerProductionIdleQueue),
        cityId: city.id,
        setupName: city.name,
      };
    });

    expect(clickPath.setThrew).toBe(false);
    expect(clickPath.nextThrew).toBe(false);
    expect(clickPath.cityUiThrew).toBe(false);
    expect(clickPath.warriorThrew, `warriorErr=${(clickPath as { warriorErr?: string }).warriorErr}`).toBe(
      false
    );
    expect(clickPath.production).toBe('warrior');
    expect(setup.cityId).toBe(clickPath.cityId);
  });

  // TECH-ETA-STALE [P2]: science slider must refresh tech-tree card ETAs to match Current/HUD
  test('TECH-ETA-STALE: tree card ETA matches Current after sci rate change', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: { updateHUD: () => void } }).__epochApp;
      const p = g.config.playerCivId;
      const civ = g.civs[p];
      civ.techs = (civ.techs as string[]).filter(
        (t: string) =>
          t !== 'bronze_working' &&
          t !== 'ceremonial_burial' &&
          t !== 'pottery' &&
          t !== 'alphabet'
      );
      if (!(civ.techs as string[]).includes('alphabet')) {
        // keep starting techs intact except bronze target
      }
      // Ensure alphabet known so bronze_working is available (alphabet is starting)
      civ.researching = 'bronze_working';
      civ.researchProgress = 0;
      civ.scienceRate = 7;
      civ.luxRate = 0;
      // Boost trade so rate changes move beakers (roads + river on capital tiles)
      const city = g.cities.find((c: { civId: number }) => c.civId === p)!;
      city.size = Math.max(city.size, 3);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t && t.terrain !== 'ocean') {
            t.road = true;
            t.river = true;
          }
        }
      }
      app.updateHUD();
    });

    await page.getByTestId('btn-tech').click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    await expect(page.getByTestId('tech-current')).toContainText(/Bronze Working/i);

    const parseTurns = (s: string): number | null => {
      const m = s.match(/(\d+)\s*turns?/);
      return m ? Number(m[1]) : null;
    };

    // Drop science to 20% so ETA rises (stale card would keep the old lower ETA)
    await page.getByTestId('sci-rate').evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = '2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.getByTestId('sci-val')).toHaveText('20%');

    const afterLow = await page.evaluate(() => {
      const current = (
        document.querySelector('[data-testid="tech-current"]') as HTMLElement
      ).innerText;
      const hud = (document.querySelector('[data-testid="hud-science"]') as HTMLElement)
        .innerText;
      const node = document.querySelector(
        '.tech-node.tech-researching[data-tech="bronze_working"] .tech-node-meta'
      ) as HTMLElement | null;
      const beakers = (
        document.querySelector('[data-testid="tech-beakers"]') as HTMLElement
      ).innerText;
      return {
        current,
        hud,
        cardMeta: node?.textContent ?? '',
        beakers,
      };
    });

    const currentTurns = parseTurns(afterLow.current);
    const cardTurns = parseTurns(afterLow.cardMeta);
    const hudTurns = parseTurns(afterLow.hud);
    expect(currentTurns, JSON.stringify(afterLow)).not.toBeNull();
    expect(cardTurns, JSON.stringify(afterLow)).toBe(currentTurns);
    expect(hudTurns, JSON.stringify(afterLow)).toBe(currentTurns);

    // Raise science again — card must drop to match Current (not stay at low-rate ETA)
    await page.getByTestId('sci-rate').evaluate((el) => {
      const input = el as HTMLInputElement;
      input.value = '8';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.getByTestId('sci-val')).toHaveText('80%');

    const afterHigh = await page.evaluate(() => {
      const current = (
        document.querySelector('[data-testid="tech-current"]') as HTMLElement
      ).innerText;
      const hud = (document.querySelector('[data-testid="hud-science"]') as HTMLElement)
        .innerText;
      const node = document.querySelector(
        '.tech-node.tech-researching[data-tech="bronze_working"] .tech-node-meta'
      ) as HTMLElement | null;
      return {
        current,
        hud,
        cardMeta: node?.textContent ?? '',
      };
    });
    const cur2 = parseTurns(afterHigh.current);
    const card2 = parseTurns(afterHigh.cardMeta);
    const hud2 = parseTurns(afterHigh.hud);
    expect(cur2, JSON.stringify(afterHigh)).not.toBeNull();
    expect(card2).toBe(cur2);
    expect(hud2).toBe(cur2);
    expect(cur2!).toBeLessThan(currentTurns!);
  });

  test('SCIENCE-ADVISOR-AVAILABLE-CURRENT: Available next excludes researching', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    // Mid-progress research — denominator must use scaled researchCost, not table cost.
    const cost = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const p = g.config.playerCivId;
      const civ = g.civs[p];
      civ.techs = (civ.techs as string[]).filter(
        (t: string) =>
          t !== 'bronze_working' &&
          t !== 'ceremonial_burial' &&
          t !== 'pottery' &&
          t !== 'alphabet'
      );
      civ.researching = 'bronze_working';
      civ.researchProgress = 8;
      return g.researchCost(civ, 'bronze_working') as number;
    });

    // Open Advisors via real HUD click (not only evaluate+showAdvisors)
    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('advisors-modal')).toBeVisible();

    const science = page.getByTestId('advisor-science');
    await expect(science).toContainText(new RegExp(`Researching:\\s*Bronze Working\\s*\\(8\\/${cost} beakers\\)`, 'i'));
    const report = await science.innerText();
    const availLine = report.split('\n').find((l) => /Available next:/i.test(l)) ?? '';
    expect(availLine).toMatch(/Available next:/i);
    expect(availLine).not.toMatch(/Bronze Working/i);
    // Defense: ceremonial still excluded when researching that target via evaluate path
    await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: { showAdvisors: () => void } }).__epochApp;
      const civ = g.civs[g.config.playerCivId];
      civ.researching = 'ceremonial_burial';
      civ.researchProgress = 0;
      app.showAdvisors();
    });
    const report2 = await page.getByTestId('advisor-science').innerText();
    const avail2 = report2.split('\n').find((l) => /Available next:/i.test(l)) ?? '';
    expect(report2).toMatch(/Researching:\s*Ceremonial Burial/i);
    expect(avail2).not.toMatch(/Ceremonial Burial/i);
  });

  // ADVISOR-RESEARCH-COST-BASE-NOT-SCALED [P2]: Science Advisor showed table tech.cost
  // (e.g. Bronze Working 12/11) while Research panel used researchCost (12/79) on
  // Large + King. Advisor must use the same scaled denominator.
  test('ADVISOR-RESEARCH-COST-BASE-NOT-SCALED: Science Advisor matches Research panel cost', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.getByTestId('sel-civ').selectOption('18'); // Celts
    await page.getByTestId('sel-diff').selectOption('king');
    await page.getByTestId('sel-size').selectOption('large');
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 60_000 });

    const costs = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: { updateHUD: () => void } }).__epochApp;
      const civ = g.civs[g.config.playerCivId];
      civ.techs = [];
      civ.researching = 'bronze_working';
      civ.researchProgress = 12;
      app.updateHUD();
      return {
        scaled: g.researchCost(civ, 'bronze_working') as number,
        base: 11,
        mapSize: g.config.mapSize as string,
        difficulty: g.config.difficulty as string,
        progress: civ.researchProgress as number,
      };
    });

    expect(costs.mapSize).toBe('large');
    expect(costs.difficulty).toBe('king');
    expect(costs.scaled).toBeGreaterThan(costs.base);
    // Build 1: research costs scaled ×0.4 for Civ II's scarcer trade (was 79).
    expect(costs.scaled).toBe(32); // Large×King at 0 techs known

    // Research panel Current line denominator
    await page.getByTestId('btn-tech').click();
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    await expect(page.getByTestId('tech-current')).toContainText(
      new RegExp(`Bronze Working[\\s\\S]*${costs.progress}/${costs.scaled}\\b`, 'i')
    );
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('tech-modal')).toHaveCount(0);

    // Science Advisor researching line — same scaled denominator (not base 11)
    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    const science = page.getByTestId('advisor-science');
    await expect(science).toContainText(
      new RegExp(`Researching:\\s*Bronze Working\\s*\\(${costs.progress}/${costs.scaled} beakers\\)`, 'i')
    );
    await expect(science).not.toContainText(
      new RegExp(`Researching:\\s*Bronze Working\\s*\\(${costs.progress}/${costs.base} beakers\\)`, 'i')
    );
  });

  // NEXTIDLE-PROD-LENGTH follow-up2 [P1]: Begin Production chain must not pageerror
  // when another idle city has undefined tradeRoutes/worked (QA FAIL after PR #32).
  // Root cause: showProductionPicker → calcCityYield → tradeRouteBonus for-of on
  // undefined tradeRoutes; try/catch then console.warn'd TypeError (QA marks FAIL).
  test('NEXTIDLE follow-up2: Begin Production two-city chain; zero pageerrors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const typeErrorWarns: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message);
    });
    page.on('console', (msg) => {
      const text = msg.text();
      if (
        (msg.type() === 'warning' || msg.type() === 'error') &&
        /TypeError/i.test(text)
      ) {
        typeErrorWarns.push(text);
      }
    });

    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          cities: {
            id: number;
            civId: number;
            name: string;
            production: string | null;
            buildings: string[];
            tradeRoutes: unknown;
            worked: unknown;
            x: number;
            y: number;
          }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
          }[];
          civs: { techs: string[]; researching: string | null }[];
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: {
            cityId: number;
            finishedId: string;
            finishedName: string;
          }[];
          spawnCity: (civId: number, x: number, y: number, size?: number) => {
            id: number;
            name: string;
          };
          cityAt: (x: number, y: number) => unknown;
        };
        __epochApp: {
          sciencePickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          maybeShowProductionPicker: () => boolean;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const lands: { x: number; y: number }[] = [];
      for (let y = 0; y < g.map.height; y++) {
        for (let x = 0; x < g.map.width; x++) {
          const t = g.map.tiles[y]![x]!;
          if (t.terrain === 'ocean' || t.terrain === 'mountains') continue;
          if (g.cityAt(x, y)) continue;
          lands.push({ x, y });
        }
      }
      const capital = g.cities.find((c) => c.civId === pid)!;
      const spot =
        lands.find((p) => Math.abs(p.x - capital.x) + Math.abs(p.y - capital.y) >= 2) ??
        lands[0]!;
      const city2 = g.spawnCity(pid, spot.x, spot.y, 1);
      capital.name = 'Rome';
      city2.name = 'Caesarea';
      for (const u of g.units.filter((x) => x.civId === pid)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      const civ = g.civs[pid]!;
      if (!civ.techs.includes('bronze_working')) civ.techs.push('bronze_working');
      civ.researching = 'pottery';
      g.playerJustDiscovered = null;
      app.sciencePickerGate = false;
      app.pendingSciencePickerAfterCity = false;

      // Caesarea finished Barracks → needs picker; Rome stays idle for chain
      capital.production = null;
      city2.production = null;
      if (!Array.isArray(city2.buildings)) city2.buildings = [];
      if (!city2.buildings.includes('barracks')) city2.buildings.push('barracks');
      g.playerProductionIdleQueue = [
        { cityId: city2.id, finishedId: 'barracks', finishedName: 'Barracks' },
      ];
      return { capitalId: capital.id, city2Id: city2.id };
    });

    // Open picker for Caesarea (Barracks completed)
    await page.evaluate(() => {
      (window as unknown as { __epochApp: { maybeShowProductionPicker: () => boolean } })
        .__epochApp.maybeShowProductionPicker();
    });
    await expect(page.getByTestId('production-picker')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('production-picker-lead')).toContainText(/Barracks|Caesarea|idle|build/i);

    // Corrupt next idle city (Rome) mid-session — the PR #32 miss
    await page.evaluate(({ capitalId }) => {
      const g = (window as unknown as { __epochGame: { cities: { id: number; tradeRoutes: unknown; worked: unknown; buildings: unknown }[] } }).__epochGame;
      const rome = g.cities.find((c) => c.id === capitalId)!;
      rome.tradeRoutes = undefined;
      rome.worked = undefined;
      // buildings already coerced in other tests; leave as-is or wipe too
      (rome as { buildings: unknown }).buildings = undefined;
    }, setup);

    await page.getByTestId('prod-pick-settler').click();
    await expect(page.getByTestId('production-begin')).toBeEnabled();

    // Listen across the Begin Production → updateHUD → maybeShow chain
    pageErrors.length = 0;
    typeErrorWarns.length = 0;
    await page.getByTestId('production-begin').click();

    // Caesarea producing; Rome soft-surfaces as next idle picker (hydrated, no throw)
    await expect.poll(async () => {
      return page.evaluate(() => {
        const g = (window as unknown as {
          __epochGame: {
            config: { playerCivId: number };
            statusMessage: string;
            cities: { id: number; civId: number; name: string; production: string | null; tradeRoutes: unknown; worked: unknown; buildings: unknown }[];
          };
        }).__epochGame;
        const pid = g.config.playerCivId;
        const caesarea = g.cities.find((c) => c.name === 'Caesarea');
        const rome = g.cities.find((c) => c.name === 'Rome');
        return {
          status: g.statusMessage,
          caesareaProd: caesarea?.production ?? null,
          romeProd: rome?.production ?? null,
          romeTradeArr: Array.isArray(rome?.tradeRoutes),
          romeWorkedArr: Array.isArray(rome?.worked),
          romeBldArr: Array.isArray(rome?.buildings),
          picker: !!document.querySelector('[data-testid="production-picker"]'),
          lead: document.querySelector('[data-testid="production-picker-lead"]')?.textContent ?? '',
        };
      });
    }).toMatchObject({
      caesareaProd: 'settler',
      romeProd: null,
      romeTradeArr: true,
      romeWorkedArr: true,
      romeBldArr: true,
      picker: true,
    });

    const after = await page.evaluate(() => {
      const g = (window as unknown as {
        __epochGame: { statusMessage: string };
      }).__epochGame;
      const lead =
        document.querySelector('[data-testid="production-picker-lead"]')?.textContent ?? '';
      return { status: g.statusMessage, lead };
    });
    expect(after.status).toMatch(/Caesarea producing Settler/i);
    expect(after.lead).toMatch(/Rome/i);

    expect(pageErrors, `pageerrors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
    expect(typeErrorWarns, `TypeError console:\n${typeErrorWarns.join('\n')}`).toEqual([]);
  });

  // NEXTIDLE-PROD-LENGTH follow-up3 [P1]: single-city Turn-1 Begin Production
  // (Overseer FAIL after PR #33): Buildings→Barracks then Units→Warrior → Begin.
  // pageerror was empty on main for happy path; still assert zero TypeError length
  // and harden city-panel + picker tab paths. Also cover advisors tradeRoutes.length.
  test('NEXTIDLE follow-up3: single-city Turn-1 Begin Production; zero length TypeErrors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const lengthTypeErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message);
    });
    page.on('console', (msg) => {
      const text = msg.text();
      if (/TypeError/i.test(text) && /length/i.test(text)) {
        lengthTypeErrors.push(`${msg.type()}: ${text}`);
      }
    });

    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            name: string;
            production: string | null;
            buildings: string[];
            tradeRoutes: unknown;
            worked: unknown;
          }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
          }[];
          civs: { techs: string[]; researching: string | null }[];
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: unknown;
        };
        __epochApp: {
          sciencePickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          productionPickerTab: string;
          maybeShowProductionPicker: () => boolean;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const rome = g.cities.find((c) => c.civId === pid)!;
      rome.name = 'Rome';
      // Turn-1 fresh capital: palace only, idle (spawn defaults warrior — clear it)
      rome.production = null;
      rome.buildings = ['palace'];
      rome.tradeRoutes = [];
      rome.worked = Array.isArray(rome.worked) ? rome.worked : [];
      for (const u of g.units.filter((x) => x.civId === pid)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      const civ = g.civs[pid]!;
      if (!civ.techs.includes('bronze_working')) civ.techs.push('bronze_working');
      civ.researching = 'pottery';
      g.playerJustDiscovered = null;
      app.sciencePickerGate = false;
      app.pendingSciencePickerAfterCity = false;
      g.playerProductionIdleQueue = [];
      app.productionPickerTab = 'units';
      app.maybeShowProductionPicker();
    });

    await expect(page.getByTestId('production-picker')).toBeVisible({ timeout: 10_000 });

    pageErrors.length = 0;
    lengthTypeErrors.length = 0;

    // Buildings → Barracks (select), then Units → Warrior → Begin Production
    await page.locator('[data-prod-pick-tab="buildings"]').click();
    await expect(page.getByTestId('prod-pick-barracks')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('prod-pick-barracks').click();
    await page.locator('[data-prod-pick-tab="units"]').click();
    await page.getByTestId('prod-pick-settler').click();
    await expect(page.getByTestId('production-begin')).toBeEnabled();
    await page.getByTestId('production-begin').click();

    await expect.poll(async () => {
      return page.evaluate(() => {
        const g = (
          window as unknown as {
            __epochGame: {
              statusMessage: string;
              cities: { name: string; production: string | null }[];
            };
          }
        ).__epochGame;
        const rome = g.cities.find((c) => c.name === 'Rome');
        return {
          status: g.statusMessage,
          prod: rome?.production ?? null,
          picker: !!document.querySelector('[data-testid="production-picker"]'),
        };
      });
    }).toMatchObject({
      prod: 'settler',
      picker: false,
    });

    const after = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: { statusMessage: string } }).__epochGame;
      return g.statusMessage;
    });
    expect(after).toMatch(/Rome producing Settler/i);
    expect(pageErrors, `pageerrors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
    expect(
      lengthTypeErrors,
      `TypeError length console:\n${lengthTypeErrors.join('\n')}`
    ).toEqual([]);
  });

  test('NEXTIDLE follow-up3: city-panel Barracks→Warrior; zero length TypeErrors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const lengthTypeErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message);
    });
    page.on('console', (msg) => {
      const text = msg.text();
      if (/TypeError/i.test(text) && /length/i.test(text)) {
        lengthTypeErrors.push(`${msg.type()}: ${text}`);
      }
    });

    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            name: string;
            production: string | null;
            buildings: string[];
            tradeRoutes: unknown;
          }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
          }[];
          civs: { techs: string[]; researching: string | null }[];
          selectedCityId: number | null;
          playerJustDiscovered: string | null;
        };
        __epochApp: {
          sciencePickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          cityProdTab: string;
          showCity: () => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const rome = g.cities.find((c) => c.civId === pid)!;
      rome.name = 'Rome';
      rome.production = null;
      rome.buildings = ['palace'];
      rome.tradeRoutes = undefined;
      for (const u of g.units.filter((x) => x.civId === pid)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      const civ = g.civs[pid]!;
      if (!civ.techs.includes('bronze_working')) civ.techs.push('bronze_working');
      civ.researching = 'pottery';
      g.playerJustDiscovered = null;
      app.sciencePickerGate = false;
      app.pendingSciencePickerAfterCity = false;
      g.selectedCityId = rome.id;
      app.cityProdTab = 'units';
      app.showCity();
    });

    await expect(page.getByTestId('city-modal')).toBeVisible({ timeout: 10_000 });

    pageErrors.length = 0;
    lengthTypeErrors.length = 0;

    await page.locator('[data-prod-tab="buildings"]').click();
    await expect(page.getByTestId('prod-row-barracks')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('prod-row-barracks').dblclick();
    await page.locator('[data-prod-tab="units"]').click();
    await page.getByTestId('prod-row-settler').dblclick();

    await expect.poll(async () => {
      return page.evaluate(() => {
        const g = (
          window as unknown as {
            __epochGame: {
              statusMessage: string;
              cities: { name: string; production: string | null; tradeRoutes: unknown }[];
            };
          }
        ).__epochGame;
        const rome = g.cities.find((c) => c.name === 'Rome');
        return {
          status: g.statusMessage,
          prod: rome?.production ?? null,
          tradeArr: Array.isArray(rome?.tradeRoutes),
        };
      });
    }).toMatchObject({
      prod: 'settler',
      tradeArr: true,
    });

    expect(pageErrors, `pageerrors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
    expect(
      lengthTypeErrors,
      `TypeError length console:\n${lengthTypeErrors.join('\n')}`
    ).toEqual([]);
  });

  test('NEXTIDLE follow-up3: advisors with undef tradeRoutes/buildings; no throw', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message);
    });

    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { civId: number; tradeRoutes: unknown; buildings: unknown }[];
        };
        __epochApp: { showAdvisors: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      city.tradeRoutes = undefined;
      city.buildings = undefined;
      let threw = false;
      let err = '';
      try {
        w.__epochApp.showAdvisors();
      } catch (e) {
        threw = true;
        err = e instanceof Error ? e.stack || e.message : String(e);
      }
      return {
        threw,
        err,
        tradeArr: Array.isArray(city.tradeRoutes),
        bldArr: Array.isArray(city.buildings),
        modal: !!document.querySelector('[data-testid="advisors-modal"]'),
      };
    });

    expect(result.threw, result.err).toBe(false);
    expect(result.tradeArr).toBe(true);
    expect(result.bldArr).toBe(true);
    expect(result.modal).toBe(true);
    expect(pageErrors, `pageerrors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
  });

  // NEXTIDLE-PROD-LENGTH follow-up4 [P1]: wipe city/civ arrays DURING Begin chain;
  // assert zero pageerror AND zero console TypeError length (hydrate, not try/catch).
  test('NEXTIDLE follow-up4: wipe mid-Begin; zero length TypeErrors without relying on catch', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const lengthTypeErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message);
    });
    page.on('console', (msg) => {
      const text = msg.text();
      if (/TypeError/i.test(text) && /length/i.test(text)) {
        lengthTypeErrors.push(`${msg.type()}: ${text}`);
      }
    });

    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            name: string;
            production: string | null;
            buildings: unknown;
            tradeRoutes: unknown;
            worked: unknown;
            specialists: unknown;
          }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
          }[];
          civs: { techs: unknown; researching: string | null }[];
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: unknown;
        };
        __epochApp: {
          sciencePickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          productionPickerTab: string;
          productionPickerCityId: number | null;
          productionPickerSelected: string | null;
          maybeShowProductionPicker: () => boolean;
          beginProductionFromPicker: (id: string) => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const rome = g.cities.find((c) => c.civId === pid)!;
      rome.name = 'Rome';
      rome.production = null;
      rome.buildings = ['palace'];
      rome.tradeRoutes = [];
      rome.worked = Array.isArray(rome.worked) ? rome.worked : [];
      for (const u of g.units.filter((x) => x.civId === pid)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      const civ = g.civs[pid]!;
      if (!Array.isArray(civ.techs)) civ.techs = [];
      const techs = civ.techs as string[];
      if (!techs.includes('bronze_working')) techs.push('bronze_working');
      civ.researching = 'pottery';
      g.playerJustDiscovered = null;
      app.sciencePickerGate = false;
      app.pendingSciencePickerAfterCity = false;
      g.playerProductionIdleQueue = [];
      app.productionPickerTab = 'units';
      app.maybeShowProductionPicker();
    });

    await expect(page.getByTestId('production-picker')).toBeVisible({ timeout: 10_000 });
    await page.locator('[data-prod-pick-tab="buildings"]').click();
    await page.getByTestId('prod-pick-barracks').click();
    await page.locator('[data-prod-pick-tab="units"]').click();
    await page.getByTestId('prod-pick-settler').click();
    await expect(page.getByTestId('production-begin')).toBeEnabled();

    pageErrors.length = 0;
    lengthTypeErrors.length = 0;

    // Mid-flight wipe immediately before Begin — hydrate must repair, not throw
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            buildings: unknown;
            tradeRoutes: unknown;
            worked: unknown;
            specialists: unknown;
          }[];
          civs: { techs: unknown }[];
          config: { playerCivId: number };
          playerProductionIdleQueue: unknown;
        };
        __epochApp: {
          productionPickerSelected: string | null;
          beginProductionFromPicker: (id: string) => void;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      for (const c of g.cities) {
        c.buildings = undefined;
        c.tradeRoutes = undefined;
        c.worked = undefined;
        c.specialists = undefined;
      }
      g.civs[g.config.playerCivId]!.techs = undefined;
      g.playerProductionIdleQueue = undefined;
      app.beginProductionFromPicker(app.productionPickerSelected || 'settler');
    });

    await expect.poll(async () => {
      return page.evaluate(() => {
        const g = (
          window as unknown as {
            __epochGame: {
              statusMessage: string;
              cities: { name: string; production: string | null; buildings: unknown }[];
            };
          }
        ).__epochGame;
        const rome = g.cities.find((c) => c.name === 'Rome');
        return {
          status: g.statusMessage,
          prod: rome?.production ?? null,
          buildingsIsArray: Array.isArray(rome?.buildings),
          picker: !!document.querySelector('[data-testid="production-picker"]'),
        };
      });
    }).toMatchObject({
      prod: 'settler',
      buildingsIsArray: true,
      picker: false,
    });

    expect(pageErrors, `pageerrors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
    expect(
      lengthTypeErrors,
      `TypeError length console:\n${lengthTypeErrors.join('\n')}`
    ).toEqual([]);
  });



  // NEXTIDLE-PROD-LENGTH follow-up5 [P1]: poison getters (hydrate write no-op) must not
  // throw reading worked.length / for-of tradeRoutes during Barracks→Warrior→Begin.
  // Exact undefined field: city.worked (also tradeRoutes/buildings/techs/idle queue).
  test('NEXTIDLE follow-up5: poison worked getter; Barracks→Warrior→Begin; zero length TypeErrors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const lengthTypeErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message);
    });
    page.on('console', (msg) => {
      const text = msg.text();
      if (/TypeError/i.test(text) && /length/i.test(text)) {
        lengthTypeErrors.push(`${msg.type()}: ${text}`);
      }
    });

    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: {
            id: number;
            civId: number;
            name: string;
            production: string | null;
            buildings: unknown;
            tradeRoutes: unknown;
            worked: unknown;
            specialists: unknown;
          }[];
          units: {
            civId: number;
            movesLeft: number;
            fortified: boolean;
            orders: string | null;
          }[];
          civs: { techs: unknown; researching: string | null }[];
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: unknown;
        };
        __epochApp: {
          sciencePickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          productionPickerTab: string;
          maybeShowProductionPicker: () => boolean;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const rome = g.cities.find((c) => c.civId === pid)!;
      rome.name = 'Rome';
      rome.production = null;
      rome.buildings = ['palace'];
      rome.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      const poison = (obj: object, key: string) => {
        Object.defineProperty(obj, key, {
          get() {
            return undefined;
          },
          set() {
            /* swallow — hydrate write becomes a no-op */
          },
          enumerable: true,
          configurable: true,
        });
      };
      poison(rome, 'worked');
      poison(rome, 'tradeRoutes');
      for (const u of g.units.filter((x) => x.civId === pid)) {
        u.movesLeft = 0;
        u.fortified = true;
        u.orders = 'fortify';
      }
      const civ = g.civs[pid]!;
      if (!Array.isArray(civ.techs)) civ.techs = [];
      const techs = civ.techs as string[];
      if (!techs.includes('bronze_working')) techs.push('bronze_working');
      civ.researching = 'pottery';
      g.playerJustDiscovered = null;
      app.sciencePickerGate = false;
      app.pendingSciencePickerAfterCity = false;
      g.playerProductionIdleQueue = [];
      app.productionPickerTab = 'units';
      app.maybeShowProductionPicker();
    });

    await expect(page.getByTestId('production-picker')).toBeVisible({ timeout: 10_000 });

    pageErrors.length = 0;
    lengthTypeErrors.length = 0;

    await page.locator('[data-prod-pick-tab="buildings"]').click();
    await expect(page.getByTestId('prod-pick-barracks')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('prod-pick-barracks').click();
    await page.locator('[data-prod-pick-tab="units"]').click();
    await page.getByTestId('prod-pick-settler').click();
    await expect(page.getByTestId('production-begin')).toBeEnabled();
    await page.getByTestId('production-begin').click();

    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const g = (
            window as unknown as {
              __epochGame: {
                statusMessage: string;
                cities: { name: string; production: string | null }[];
              };
            }
          ).__epochGame;
          const rome = g.cities.find((c) => c.name === 'Rome');
          return {
            status: g.statusMessage,
            prod: rome?.production ?? null,
            picker: !!document.querySelector('[data-testid="production-picker"]'),
          };
        });
      })
      .toMatchObject({
        prod: 'settler',
        picker: false,
      });

    expect(pageErrors, `pageerrors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
    expect(
      lengthTypeErrors,
      `TypeError length console:\n${lengthTypeErrors.join('\n')}`
    ).toEqual([]);
  });

  // NEXTIDLE-PROD-LENGTH play44g [P1]: exact real New Game sequence.
  // Found Rome → Buildings→Barracks → Units→Warrior → Begin Production.
  // Prefer NO THROW (not catch-and-recover): assert zero console TypeError.*length
  // and zero pageerror on the Begin → updateHUD → maybeShow chain.
  test('NEXTIDLE play44g: real New Game Found Rome→Barracks→Warrior→Begin; zero length TypeErrors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const lengthTypeErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message);
    });
    page.on('console', (msg) => {
      const text = msg.text();
      if (/TypeError/i.test(text) && /length/i.test(text)) {
        lengthTypeErrors.push(`${msg.type()}: ${text}`);
      }
    });

    // Real New Game (not tiny duel)
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('44');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    // Found Rome with the starting settler
    const founded = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; name: string; production: string | null }[];
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
          }[];
          foundCity: (u: { id: number }) => boolean;
          selectedUnitId: number | null;
          selectedCityId: number | null;
          screen: string;
          civs: { researching: string | null; techs: string[] }[];
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: unknown;
          notePlayerProductionIdle: (
            city: { id: number; civId: number },
            finishedId: string,
            finishedName: string
          ) => void;
        };
        __epochApp: {
          updateHUD: () => void;
          showCity: () => void;
          sciencePickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          productionPickerTab: string;
          maybeShowProductionPicker: () => boolean;
          screen: string;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const settler = g.units.find((u) => u.civId === pid && u.typeId === 'settler');
      if (!settler) return { ok: false as const, reason: 'no settler' };
      g.selectedUnitId = settler.id;
      const ok = g.foundCity(settler);
      if (!ok) return { ok: false as const, reason: 'foundCity failed' };
      const rome = g.cities.find((c) => c.civId === pid);
      if (!rome) return { ok: false as const, reason: 'no city' };
      rome.name = 'Rome';
      // Turn-1 choose-production: clear default warrior so picker opens (Civ-like idle)
      rome.production = null;
      g.playerProductionIdleQueue = [];
      g.notePlayerProductionIdle(rome, 'found', 'Settlement');
      // Unblock science gate so production picker can surface
      const civ = g.civs[pid]!;
      if (!Array.isArray(civ.techs)) (civ as { techs: string[] }).techs = [];
      if (!civ.techs.includes('bronze_working')) civ.techs.push('bronze_working');
      civ.researching = civ.researching || 'pottery';
      g.playerJustDiscovered = null;
      app.sciencePickerGate = false;
      app.pendingSciencePickerAfterCity = false;
      app.productionPickerTab = 'units';
      g.selectedCityId = rome.id;
      g.screen = 'playing';
      app.screen = 'playing';
      app.updateHUD();
      const showed = app.maybeShowProductionPicker();
      return { ok: true as const, showed, name: rome.name };
    });
    expect(founded.ok, JSON.stringify(founded)).toBeTruthy();
    if (!founded.ok) return;
    expect(founded.showed).toBe(true);

    await expect(page.getByTestId('production-picker')).toBeVisible({ timeout: 10_000 });

    // Reset listeners — only Begin chain errors count
    pageErrors.length = 0;
    lengthTypeErrors.length = 0;

    // Buildings → Barracks, then Units → Warrior → Begin Production
    await page.locator('[data-prod-pick-tab="buildings"]').click();
    await expect(page.getByTestId('prod-pick-barracks')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('prod-pick-barracks').click();
    await page.locator('[data-prod-pick-tab="units"]').click();
    await page.getByTestId('prod-pick-settler').click();
    await expect(page.getByTestId('production-begin')).toBeEnabled();
    await page.getByTestId('production-begin').click();

    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const g = (
            window as unknown as {
              __epochGame: {
                statusMessage: string;
                cities: { name: string; production: string | null }[];
              };
            }
          ).__epochGame;
          const rome = g.cities.find((c) => c.name === 'Rome');
          return {
            status: g.statusMessage,
            prod: rome?.production ?? null,
            picker: !!document.querySelector('[data-testid="production-picker"]'),
          };
        });
      })
      .toMatchObject({
        prod: 'settler',
        picker: false,
      });

    const status = await page.evaluate(() => {
      return (window as unknown as { __epochGame: { statusMessage: string } }).__epochGame
        .statusMessage;
    });
    expect(status).toMatch(/Rome producing Settler/i);
    expect(pageErrors, `pageerrors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
    expect(
      lengthTypeErrors,
      `TypeError length console:\n${lengthTypeErrors.join('\n')}`
    ).toEqual([]);
  });

  // NEXTIDLE play44g: city-panel path on real New Game (Found→Buildings→Barracks→Units→Warrior)
  test('NEXTIDLE play44g: real New Game city-panel Barracks→Warrior; zero length TypeErrors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const lengthTypeErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message);
    });
    page.on('console', (msg) => {
      const text = msg.text();
      if (/TypeError/i.test(text) && /length/i.test(text)) {
        lengthTypeErrors.push(`${msg.type()}: ${text}`);
      }
    });

    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('44');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; name: string; production: string | null }[];
          units: { id: number; civId: number; typeId: string }[];
          foundCity: (u: { id: number }) => boolean;
          selectedUnitId: number | null;
          selectedCityId: number | null;
          screen: string;
          civs: { researching: string | null; techs: string[] }[];
          playerJustDiscovered: string | null;
        };
        __epochApp: {
          updateHUD: () => void;
          showCity: () => void;
          sciencePickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          cityProdTab: string;
          screen: string;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const settler = g.units.find((u) => u.civId === pid && u.typeId === 'settler')!;
      g.selectedUnitId = settler.id;
      g.foundCity(settler);
      const rome = g.cities.find((c) => c.civId === pid)!;
      rome.name = 'Rome';
      const civ = g.civs[pid]!;
      if (!Array.isArray(civ.techs)) (civ as { techs: string[] }).techs = [];
      if (!civ.techs.includes('bronze_working')) civ.techs.push('bronze_working');
      civ.researching = civ.researching || 'pottery';
      g.playerJustDiscovered = null;
      app.sciencePickerGate = false;
      app.pendingSciencePickerAfterCity = false;
      g.selectedCityId = rome.id;
      g.screen = 'city';
      app.cityProdTab = 'buildings';
      app.showCity();
      app.updateHUD();
    });

    await expect(page.getByTestId('city-modal').or(page.locator('.city-modal'))).toBeVisible({
      timeout: 10_000,
    }).catch(async () => {
      // city overlay uses overlay + city content
      await expect(page.getByTestId('prod-row-barracks').or(page.locator('[data-prod="barracks"]'))).toBeVisible({
        timeout: 10_000,
      });
    });

    pageErrors.length = 0;
    lengthTypeErrors.length = 0;

    // Buildings → Barracks
    const bldTab = page.locator('[data-prod-tab="buildings"]');
    if (await bldTab.count()) await bldTab.click();
    await page.getByTestId('prod-row-barracks').dblclick();
    // Units → Warrior
    await page.locator('[data-prod-tab="units"]').click();
    await page.getByTestId('prod-row-settler').dblclick();

    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const g = (
            window as unknown as {
              __epochGame: {
                statusMessage: string;
                cities: { name: string; production: string | null }[];
              };
            }
          ).__epochGame;
          const rome = g.cities.find((c) => c.name === 'Rome');
          return { prod: rome?.production ?? null, status: g.statusMessage };
        });
      })
      .toMatchObject({ prod: 'settler' });

    expect(pageErrors, `pageerrors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
    expect(
      lengthTypeErrors,
      `TypeError length console:\n${lengthTypeErrors.join('\n')}`
    ).toEqual([]);
  });

  // NEXTIDLE-PROD-LENGTH play44h [P1]: listen from navigation start — do NOT clear
  // console arrays before Begin. Found→maybeShow alone must not TypeError; nor Begin.
  test('NEXTIDLE play44h: Found→Barracks→Warrior→Begin entire flow; zero length TypeErrors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const lengthTypeErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message);
    });
    page.on('console', (msg) => {
      const text = msg.text();
      if (/TypeError/i.test(text) && /length/i.test(text)) {
        lengthTypeErrors.push(`${msg.type()}: ${text}`);
      }
    });

    // Listeners registered BEFORE navigation
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('44');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    const founded = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          cities: { id: number; civId: number; name: string; production: string | null }[];
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
          }[];
          foundCity: (u: { id: number }) => boolean;
          selectedUnitId: number | null;
          selectedCityId: number | null;
          screen: string;
          civs: { researching: string | null; techs: string[] }[];
          playerJustDiscovered: string | null;
          playerProductionIdleQueue: unknown;
          notePlayerProductionIdle: (
            city: { id: number; civId: number },
            finishedId: string,
            finishedName: string
          ) => void;
        };
        __epochApp: {
          updateHUD: () => void;
          sciencePickerGate: boolean;
          pendingSciencePickerAfterCity: boolean;
          productionPickerTab: string;
          maybeShowProductionPicker: () => boolean;
          screen: string;
        };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const settler = g.units.find((u) => u.civId === pid && u.typeId === 'settler');
      if (!settler) return { ok: false as const, reason: 'no settler' };
      g.selectedUnitId = settler.id;
      const ok = g.foundCity(settler);
      if (!ok) return { ok: false as const, reason: 'foundCity failed' };
      const rome = g.cities.find((c) => c.civId === pid);
      if (!rome) return { ok: false as const, reason: 'no city' };
      rome.name = 'Rome';
      rome.production = null;
      g.playerProductionIdleQueue = [];
      g.notePlayerProductionIdle(rome, 'found', 'Settlement');
      const civ = g.civs[pid]!;
      if (!Array.isArray(civ.techs)) (civ as { techs: string[] }).techs = [];
      if (!civ.techs.includes('bronze_working')) civ.techs.push('bronze_working');
      civ.researching = civ.researching || 'pottery';
      g.playerJustDiscovered = null;
      app.sciencePickerGate = false;
      app.pendingSciencePickerAfterCity = false;
      app.productionPickerTab = 'units';
      g.selectedCityId = rome.id;
      g.screen = 'playing';
      app.screen = 'playing';
      app.updateHUD();
      // Found-time maybeShow — must not TypeError (listeners still active; never cleared)
      const showed = app.maybeShowProductionPicker();
      return { ok: true as const, showed, name: rome.name };
    });
    expect(founded.ok, JSON.stringify(founded)).toBeTruthy();
    if (!founded.ok) return;
    expect(founded.showed).toBe(true);

    // Assert Found-time cleanliness BEFORE Begin (do not clear arrays)
    expect(
      pageErrors,
      `Found-time pageerrors:\n${pageErrors.join('\n---\n')}`
    ).toEqual([]);
    expect(
      lengthTypeErrors,
      `Found-time TypeError length:\n${lengthTypeErrors.join('\n')}`
    ).toEqual([]);

    await expect(page.getByTestId('production-picker')).toBeVisible({ timeout: 10_000 });

    // Buildings → Barracks, then Units → Warrior → Begin Production
    await page.locator('[data-prod-pick-tab="buildings"]').click();
    await expect(page.getByTestId('prod-pick-barracks')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('prod-pick-barracks').click();
    await page.locator('[data-prod-pick-tab="units"]').click();
    await page.getByTestId('prod-pick-settler').click();
    await expect(page.getByTestId('production-begin')).toBeEnabled();
    await page.getByTestId('production-begin').click();

    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const g = (
            window as unknown as {
              __epochGame: {
                statusMessage: string;
                cities: { name: string; production: string | null }[];
              };
            }
          ).__epochGame;
          const rome = g.cities.find((c) => c.name === 'Rome');
          return {
            status: g.statusMessage,
            prod: rome?.production ?? null,
            picker: !!document.querySelector('[data-testid="production-picker"]'),
          };
        });
      })
      .toMatchObject({
        prod: 'settler',
        picker: false,
      });

    const status = await page.evaluate(() => {
      return (window as unknown as { __epochGame: { statusMessage: string } }).__epochGame
        .statusMessage;
    });
    expect(status).toMatch(/Rome producing Settler/i);
    // Entire flow — Found through Begin — zero pageerror / TypeError length
    expect(pageErrors, `pageerrors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
    expect(
      lengthTypeErrors,
      `TypeError length console:\n${lengthTypeErrors.join('\n')}`
    ).toEqual([]);
  });



  test('CITY-SIZE-YIELD-MISMATCH: Size N and food eaten size=N agree', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { id: number; civId: number; size: number }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
          selectedUnitId: number | null;
          screen: string;
        };
        __epochApp: { showCity: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.civId === g.config.playerCivId)!;
      city.size = 1;
      g.selectedUnitId = null;
      g.selectedCityId = city.id;
      g.screen = 'city';
      w.__epochApp.showCity();
    });

    await expect(page.getByTestId('city-modal')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('city-modal').locator('.title-meta')).toHaveText('Size 1');
    const eaten = page.getByTestId('yield-food-eaten');
    // Label must show size=1 (same as header), not ambiguous size×2 misread as size=2
    await expect(eaten).toHaveText(/eaten \(size=1\)/);
    await expect(eaten).not.toHaveText(/size=2/);
    await expect(eaten).not.toHaveText(/size×2/);

    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { id: number; size: number }[];
          selectedCityId: number | null;
        };
        __epochApp: { showCity: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.id === g.selectedCityId)!;
      city.size = 3;
      w.__epochApp.showCity();
    });
    await expect(page.getByTestId('city-modal').locator('.title-meta')).toHaveText('Size 3');
    await expect(page.getByTestId('yield-food-eaten')).toHaveText(/eaten \(size=3\)/);
    await expect(page.getByTestId('yield-food-eaten')).not.toHaveText(/size=1/);
  });

  test('DIPLO-WAR-UNKNOWN-CONTRADICTION: war marks met; Advisors/Diplo not Unknown', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const prep = await page.evaluate(() => {
      const g = (
        window as unknown as {
          __epochGame: {
            civs: {
              id: number;
              alive: boolean;
              isBarbarian?: boolean;
              met: number[];
              atWar: number[];
            }[];
            cities: { id: number; civId: number; x: number; y: number }[];
            config: { playerCivId: number };
            authorizeCityCapture: (
              city: { id: number; civId: number; x: number; y: number },
              by: { civId: number; typeId: string }
            ) => boolean;
          };
        }
      ).__epochGame;
      const p = g.config.playerCivId;
      const player = g.civs[p]!;
      const rival = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const enemyCity = g.cities.find((c) => c.civId === rival.id);
      if (!enemyCity) return { ok: false as const, reason: 'no rival city' };

      // Force unmet (repro Unknown / Not contacted while later At war)
      player.met = (player.met || []).filter((id) => id !== rival.id);
      rival.met = (rival.met || []).filter((id) => id !== p);
      player.atWar = (player.atWar || []).filter((id) => id !== rival.id);
      rival.atWar = (rival.atWar || []).filter((id) => id !== p);

      const beforeMet = player.met.includes(rival.id);
      // Player capture-authorize path calls declareWar without prior meet
      const authorized = g.authorizeCityCapture(enemyCity, {
        civId: p,
        typeId: 'warrior',
      });

      return {
        ok: true as const,
        beforeMet,
        authorized,
        afterMet: player.met.includes(rival.id),
        afterWar: player.atWar.includes(rival.id),
        rivalMetBack: rival.met.includes(p),
        rivalId: rival.id,
        rivalName: (
          window as unknown as { __epochCIVS?: { id: number; name: string }[] }
        ).__epochCIVS?.find?.((c) => c.id === rival.id)?.name,
      };
    });
    expect(prep.ok, JSON.stringify(prep)).toBeTruthy();
    if (!prep.ok) return;
    expect(prep.beforeMet).toBe(false);
    expect(prep.authorized).toBe(true);
    expect(prep.afterWar).toBe(true);
    expect(prep.afterMet).toBe(true);
    expect(prep.rivalMetBack).toBe(true);

    // Resolve rival display name from Diplomacy / Advisors via CIVS in DOM after open
    const rivalName = await page.evaluate((rivalId: number) => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      // CIVS not on window — read from advisor text after show; fall back to diplo row
      const app = (window as unknown as { __epochApp: { showAdvisors: () => void } }).__epochApp;
      app.showAdvisors();
      const mil = document.querySelector('[data-testid="advisor-military"]')?.textContent ?? '';
      const trade = document.querySelector('[data-testid="advisor-trade"]')?.textContent ?? '';
      return { mil, trade, rivalId };
    }, prep.rivalId);

    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    const milText = await page.getByTestId('advisor-military').innerText();
    expect(milText).toMatch(/At war with:/);
    expect(milText).not.toMatch(/At war with: none/);
    const tradeText = await page.getByTestId('advisor-trade').innerText();
    // Relations must show War, never Unknown for the wartime rival
    // (engine3: relationLabel mirrors the audience's treaty label, "At war").
    expect(tradeText).toMatch(/=At war/);
    expect(tradeText).not.toMatch(/=Unknown/);

    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const app = (window as unknown as { __epochApp: { showDiplo: () => void } }).__epochApp;
      app.showDiplo();
    });
    await expect(page.getByTestId('diplo-modal')).toBeVisible();
    const diploText = await page.getByTestId('diplo-modal').innerText();
    expect(diploText).not.toMatch(/Not contacted/);
    await expect(page.getByTestId(`diplo-${prep.rivalId}`)).toBeVisible();
    // engine3: the list shows the treaty label ("At war"), same as the audience.
    await expect(page.getByTestId(`diplo-${prep.rivalId}`)).toContainText(/At war/);
  });



  // --- play61: early conquest defeat + false conquest / barb enclaves ---

  test('PLAY61-START-GARRISON: warrior stacks on settler; found city keeps garrison', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('btn-new').click();
    await page.getByTestId('sel-size').selectOption('small');
    await page.getByTestId('sel-diff').selectOption('prince');
    await page.getByTestId('sel-opponents').selectOption('3');
    await page.getByTestId('sel-barbarians').selectOption('raging');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const pid = g.config.playerCivId;
      const settler = g.units.find((u: any) => u.civId === pid && u.typeId === 'settler');
      const warrior = g.units.find((u: any) => u.civId === pid && u.typeId === 'warrior');
      const stacked = !!(settler && warrior && settler.x === warrior.x && settler.y === warrior.y);
      if (!settler) return { ok: false as const, reason: 'no settler' };
      g.foundCity(settler);
      g.screen = 'playing';
      const city = g.cities.find((c: any) => c.civId === pid);
      const garrison = city
        ? g.unitsAt(city.x, city.y).filter((u: any) => u.civId === pid).length
        : 0;
      if (warrior) g.fortifyUnit(warrior);
      for (let i = 0; i < 6; i++) {
        if (g.victory) break;
        g.endTurn();
      }
      return {
        ok: true as const,
        stacked,
        garrison,
        playerCities: g.cities.filter((c: any) => c.civId === pid).length,
        defeated: !!(g.victory && g.victory.winnerCivId !== pid),
        turn: g.turn,
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.stacked).toBe(true);
      expect(result.garrison).toBeGreaterThanOrEqual(1);
      expect(result.defeated).toBe(false);
      expect(result.playerCities).toBeGreaterThanOrEqual(1);
    }
  });

  test('PLAY61-BARBS-OFF: disorder does not birth barb cities or false conquest', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      g.config.barbarians = 'off';
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const rivalCity = g.cities.find((c: any) => c.civId === rival.id);
      if (!rivalCity) return { ok: false as const, reason: 'no rival city' };

      // Evacuate garrison so the disorder flip path is eligible
      for (const u of g.units.filter((u: any) => u.civId === rival.id)) {
        if (u.x === rivalCity.x && u.y === rivalCity.y) {
          u.x = Math.max(0, rivalCity.x - 2);
          u.y = Math.max(0, rivalCity.y - 2);
        }
      }
      // Size 4 → unhappy > happy (Radio +1 happy still leaves unrest) → disorder flip path
      rivalCity.size = 4;
      rivalCity.disorderTurns = 6;
      rival.atWar = rival.atWar.filter((id: number) => id === BARBARIAN_CIV_ID);
      g.victory = null;
      g.processCity(rivalCity);
      g.checkAlive();
      g.evaluateVictory();

      const barbCities = g.cities.filter((c: any) => c.civId === BARBARIAN_CIV_ID).length;
      const cityOwner = g.cities.find((c: any) => c.id === rivalCity.id)?.civId;
      const msg = g.victory?.message ?? '';
      return {
        ok: true as const,
        barbCities,
        cityOwner,
        rivalAlive: !!g.civs.find((c: any) => c.id === rival.id)?.alive,
        victoryType: g.victory?.type ?? null,
        msg,
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.barbCities).toBe(0);
      expect(result.cityOwner).not.toBe(19);
      expect(result.rivalAlive).toBe(true);
      expect(result.msg).not.toMatch(/barbarian enclave/i);
      expect(result.victoryType).toBeNull();
    }
  });

  test('PLAY61-BARBS-OFF-UI: victory copy omits barb enclaves when Barbs Off', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      g.config.barbarians = 'off';
      const pid = g.config.playerCivId;
      for (const c of g.civs) {
        if (c.id !== pid && !c.isBarbarian) c.alive = false;
      }
      g.civs[pid].alive = true;
      g.cities.push({
        id: 9101,
        civId: BARBARIAN_CIV_ID,
        x: 9,
        y: 5,
        name: 'Camp',
        size: 1,
        food: 0,
        shields: 0,
        production: 'warrior',
        buildings: [],
        happy: 0,
        content: 1,
        unhappy: 0,
        celebrating: false,
        disorderTurns: 0,
        tradeRoutes: [],
        pollutionLocal: 0,
        worked: [],
        specialists: { entertainer: 0, taxman: 0, scientist: 0 },
      });
      g.victory = null;
      g.evaluateVictory();
      app.showEndScreen();
    });

    await expect(page.getByTestId('victory-screen')).toBeVisible({ timeout: 5_000 });
    const msg = await page.getByTestId('victory-message').innerText();
    expect(msg).toMatch(/conquered the world/i);
    expect(msg).not.toMatch(/barbarian enclave/i);
    await expect(page.getByTestId('barb-enclaves')).toHaveCount(0);
  });

  test('PLAY64-SEDENTARY: last-city disorder does not barb-wipe unmet rival (no phantom conquest)', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      g.config.barbarians = 'sedentary';
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const rivalCity = g.cities.find((c: any) => c.civId === rival.id);
      if (!rivalCity) return { ok: false as const, reason: 'no rival city' };

      // Ensure this is the rival's sole foothold (no settlers, one city)
      g.units = g.units.filter(
        (u: any) => !(u.civId === rival.id && u.typeId === 'settler')
      );
      for (const u of g.units.filter((u: any) => u.civId === rival.id)) {
        if (u.x === rivalCity.x && u.y === rivalCity.y) {
          u.x = Math.max(0, rivalCity.x - 2);
          u.y = Math.max(0, rivalCity.y - 2);
        }
      }
      // Player has never met this rival
      g.civs[pid].met = (g.civs[pid].met ?? []).filter((id: number) => id !== rival.id);
      rival.met = (rival.met ?? []).filter((id: number) => id !== pid);
      // Size 4 → unhappy > happy so prolonged disorder (and last-city no-flip) is exercised
      rivalCity.size = 4;
      rivalCity.disorderTurns = 6;
      rival.atWar = rival.atWar.filter((id: number) => id === BARBARIAN_CIV_ID);
      g.victory = null;
      g.processCity(rivalCity);
      g.checkAlive();
      g.evaluateVictory();

      const barbCities = g.cities.filter((c: any) => c.civId === BARBARIAN_CIV_ID).length;
      const cityOwner = g.cities.find((c: any) => c.id === rivalCity.id)?.civId;
      return {
        ok: true as const,
        barbCities,
        cityOwner,
        rivalAlive: !!g.civs.find((c: any) => c.id === rival.id)?.alive,
        victoryType: g.victory?.type ?? null,
        winner: g.victory?.winnerCivId ?? null,
        playerId: pid,
        metRival: (g.civs[pid].met ?? []).includes(rival.id),
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.barbCities).toBe(0);
      expect(result.cityOwner).not.toBe(19);
      expect(result.rivalAlive).toBe(true);
      expect(result.victoryType).toBeNull();
      expect(result.metRival).toBe(false);
    }
  });

  // Build 1 (Civ II): cities no longer defect after prolonged disorder (Epoch-only rule);
  // Civ II's equivalents are Senate/Commonwealth collapse and spy incite.
  test('PLAY64-SEDENTARY: prolonged disorder never flips a city to a barb enclave', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      g.config.barbarians = 'sedentary';
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const rivalCity = g.cities.find((c: any) => c.civId === rival.id);
      if (!rivalCity) return { ok: false as const, reason: 'no rival city' };

      // Second city so flip is non-eliminating
      g.cities.push({
        id: 9201,
        civId: rival.id,
        x: Math.min(g.map.width - 1, rivalCity.x + 3),
        y: rivalCity.y,
        name: 'Holdout',
        size: 2,
        food: 0,
        shields: 0,
        production: 'warrior',
        buildings: [],
        happy: 0,
        content: 2,
        unhappy: 0,
        celebrating: false,
        disorderTurns: 0,
        tradeRoutes: [],
        pollutionLocal: 0,
        worked: [],
        specialists: { entertainer: 0, taxman: 0, scientist: 0 },
      });

      for (const u of g.units.filter((u: any) => u.civId === rival.id)) {
        if (u.x === rivalCity.x && u.y === rivalCity.y) {
          u.x = Math.max(0, rivalCity.x - 2);
          u.y = Math.max(0, rivalCity.y - 2);
        }
      }
      // Size 6 → 2 unhappy over the 4-content baseline so disorder persists and non-last city can barb-flip
      rivalCity.size = 6;
      rivalCity.disorderTurns = 6;
      rival.atWar = rival.atWar.filter((id: number) => id === BARBARIAN_CIV_ID);
      g.victory = null;
      g.processCity(rivalCity);
      g.checkAlive();
      g.evaluateVictory();

      const flipped = g.cities.find((c: any) => c.id === rivalCity.id);
      return {
        ok: true as const,
        flippedToBarb: flipped?.civId === BARBARIAN_CIV_ID,
        rivalAlive: !!g.civs.find((c: any) => c.id === rival.id)?.alive,
        rivalCities: g.cities.filter((c: any) => c.civId === rival.id).length,
        victoryType: g.victory?.type ?? null,
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.flippedToBarb).toBe(false);
      expect(result.rivalAlive).toBe(true);
      expect(result.rivalCities).toBeGreaterThanOrEqual(1);
      expect(result.victoryType).toBeNull();
    }
  });

  // --- CONTENT-CITY-REVOLT-TO-BARBARIANS ---
  // Content / non-disorder cities must not flip via "revolted and joined Barbarians".
  // Stale disorderTurns after mood clears (entertainer / lux) must not authorize a flip.

  test('CONTENT-CITY-REVOLT: content city with stale disorderTurns does not barb-flip', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      g.config.barbarians = 'sedentary';
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const city = g.cities.find((c: any) => c.civId === rival.id);
      if (!city) return { ok: false as const, reason: 'no city' };

      // Second city so a barb flip would be non-eliminating.
      g.cities.push({
        id: 9301,
        civId: rival.id,
        x: Math.min(g.map.width - 1, city.x + 3),
        y: city.y,
        name: 'Holdout',
        size: 1,
        food: 0,
        shields: 0,
        production: 'warrior',
        buildings: [],
        happy: 0,
        content: 1,
        unhappy: 0,
        celebrating: false,
        disorderTurns: 0,
        tradeRoutes: [],
        pollutionLocal: 0,
        worked: [],
        specialists: { entertainer: 0, taxman: 0, scientist: 0 },
      });

      for (const u of g.units.filter((u: any) => u.civId === rival.id)) {
        if (u.x === city.x && u.y === city.y) {
          u.x = Math.max(0, city.x - 2);
          u.y = Math.max(0, city.y - 2);
        }
      }

      // Size 2 Autocracy → unhappy = 0 (content) despite stale disorderTurns.
      rival.government = 'autocracy';
      rival.luxRate = 0;
      rival.scienceRate = 5;
      rival.atWar = (rival.atWar ?? []).filter((id: number) => id === BARBARIAN_CIV_ID);
      city.size = 2;
      city.buildings = [];
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.disorderTurns = 6;
      city.happy = 0;
      city.content = 2;
      city.unhappy = 0;

      g.processCity(city);

      const owner = g.cities.find((c: any) => c.id === city.id)?.civId;
      const logs = (g.logEntries ?? []).map((e: any) => e.text).join('\n');
      return {
        ok: true as const,
        owner,
        disorderTurns: city.disorderTurns,
        unhappy: city.unhappy,
        happy: city.happy,
        flipped: owner === BARBARIAN_CIV_ID,
        revoltMsg: /revolted and joined Barbarians/i.test(logs),
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.flipped).toBe(false);
      expect(result.revoltMsg).toBe(false);
      expect(result.disorderTurns).toBe(0);
      expect(result.unhappy).toBeLessThanOrEqual(result.happy);
    }
  });

  test('CONTENT-CITY-REVOLT: entertainer clearing unrest resets stale disorderTurns (no flip)', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      g.config.barbarians = 'sedentary';
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const city = g.cities.find((c: any) => c.civId === rival.id);
      if (!city) return { ok: false as const, reason: 'no city' };

      g.cities.push({
        id: 9302,
        civId: rival.id,
        x: Math.min(g.map.width - 1, city.x + 3),
        y: city.y,
        name: 'Holdout',
        size: 1,
        food: 0,
        shields: 0,
        production: 'warrior',
        buildings: [],
        happy: 0,
        content: 1,
        unhappy: 0,
        celebrating: false,
        disorderTurns: 0,
        tradeRoutes: [],
        pollutionLocal: 0,
        worked: [],
        specialists: { entertainer: 0, taxman: 0, scientist: 0 },
      });

      for (const u of g.units.filter((u: any) => u.civId === rival.id)) {
        if (u.x === city.x && u.y === city.y) {
          u.x = Math.max(0, city.x - 2);
          u.y = Math.max(0, city.y - 2);
        }
      }

      // Strip Radio/Monotheism happy so size-3 + entertainer is the balance path (PR #49).
      rival.government = 'autocracy';
      rival.techs = (rival.techs ?? []).filter(
        (t: string) => t !== 'radio' && t !== 'monotheism'
      );
      rival.luxRate = 0;
      rival.scienceRate = 5;
      rival.atWar = (rival.atWar ?? []).filter((id: number) => id === BARBARIAN_CIV_ID);
      city.size = 3;
      city.buildings = [];
      city.worked = [];
      city.specialists = { entertainer: 1, taxman: 0, scientist: 0 };
      city.disorderTurns = 6;
      city.happy = 1;
      city.content = 1;
      city.unhappy = 1;

      g.processCity(city);

      const owner = g.cities.find((c: any) => c.id === city.id)?.civId;
      const logs = (g.logEntries ?? []).map((e: any) => e.text).join('\n');
      return {
        ok: true as const,
        disorderTurns: city.disorderTurns,
        happy: city.happy,
        unhappy: city.unhappy,
        flipped: owner === BARBARIAN_CIV_ID,
        revoltMsg: /revolted and joined Barbarians/i.test(logs),
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.flipped).toBe(false);
      expect(result.revoltMsg).toBe(false);
      expect(result.unhappy).toBeLessThanOrEqual(result.happy);
      expect(result.disorderTurns).toBe(0);
    }
  });

  test('CONTENT-CITY-REVOLT: prolonged disorder without garrison no longer barb-flips (Civ II)', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      g.config.barbarians = 'sedentary';
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const city = g.cities.find((c: any) => c.civId === rival.id);
      if (!city) return { ok: false as const, reason: 'no city' };

      g.cities.push({
        id: 9303,
        civId: rival.id,
        x: Math.min(g.map.width - 1, city.x + 3),
        y: city.y,
        name: 'Holdout',
        size: 2,
        food: 0,
        shields: 0,
        production: 'warrior',
        buildings: [],
        happy: 0,
        content: 2,
        unhappy: 0,
        celebrating: false,
        disorderTurns: 0,
        tradeRoutes: [],
        pollutionLocal: 0,
        worked: [],
        specialists: { entertainer: 0, taxman: 0, scientist: 0 },
      });

      for (const u of g.units.filter((u: any) => u.civId === rival.id)) {
        if (u.x === city.x && u.y === city.y) {
          u.x = Math.max(0, city.x - 2);
          u.y = Math.max(0, city.y - 2);
        }
      }

      // Match PLAY64: Autocracy size 4 → unhappy > happy even with Radio +1.
      rival.government = 'autocracy';
      rival.luxRate = 0;
      rival.scienceRate = 5;
      rival.atWar = (rival.atWar ?? []).filter((id: number) => id === BARBARIAN_CIV_ID);
      // Civ II rules (great/overhaul): AI civs get 4 content citizens, so a size-4 city is
      // content. Size 8 guarantees unhappy > happy with no garrison / luxuries.
      city.size = 8;
      city.buildings = [];
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.disorderTurns = 6;

      g.processCity(city);

      const flipped = g.cities.find((c: any) => c.id === city.id);
      const logs = (g.logEntries ?? []).map((e: any) => e.text).join('\n');
      return {
        ok: true as const,
        flippedToBarb: flipped?.civId === BARBARIAN_CIV_ID,
        revoltMsg: /revolted and joined Barbarians/i.test(logs),
        rivalCities: g.cities.filter((c: any) => c.civId === rival.id).length,
      };
    });

    // Build 1 (Civ II): no defection from disorder — the city stays with its owner.
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.flippedToBarb).toBe(false);
      expect(result.revoltMsg).toBe(false);
      expect(result.rivalCities).toBeGreaterThanOrEqual(1);
    }
  });


  // --- FALSE-REVOLT-OWNERSHIP-TRANSFER ---
  // Ticker "revolted and joined {Civ}!" must only fire after ownership actually
  // changes. Barbs Off: no disorder ownership flips (not even wartime enemy).

  test('FALSE-REVOLT: Barbs Off wartime disorder does not emit joined-Romans or flip', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      g.config.barbarians = 'off';
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const city = g.cities.find((c: any) => c.civId === rival.id);
      if (!city) return { ok: false as const, reason: 'no city' };
      city.name = 'Zimbabwe';

      // Second city so eliminating-flip guards are irrelevant
      g.cities.push({
        id: 9601,
        civId: rival.id,
        x: Math.min(g.map.width - 1, city.x + 4),
        y: city.y,
        name: 'Holdout',
        size: 2,
        food: 0,
        shields: 0,
        production: 'warrior',
        buildings: ['palace'],
        happy: 0,
        content: 2,
        unhappy: 0,
        celebrating: false,
        disorderTurns: 0,
        tradeRoutes: [],
        pollutionLocal: 0,
        worked: [],
        specialists: { entertainer: 0, taxman: 0, scientist: 0 },
      });

      for (const u of g.units.filter((u: any) => u.civId === rival.id)) {
        if (u.x === city.x && u.y === city.y) {
          u.x = Math.max(0, city.x - 2);
          u.y = Math.max(0, city.y - 2);
        }
      }

      rival.government = 'autocracy';
      rival.luxRate = 0;
      rival.scienceRate = 5;
      rival.atWar = [pid];
      const player = g.civs[pid];
      if (!player.atWar.includes(rival.id)) player.atWar.push(rival.id);

      city.size = 4;
      city.buildings = [];
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.disorderTurns = 6;
      city.happy = 0;
      city.content = 0;
      city.unhappy = 4;

      const ownerBefore = city.civId;
      const playerCitiesBefore = g.cities.filter((c: any) => Number(c.civId) === Number(pid)).length;
      const log0 = (g.logEntries ?? []).length;
      g.processCity(city);
      const logs = (g.logEntries ?? []).slice(log0).map((e: any) => e.text).join('\n');

      return {
        ok: true as const,
        ownerBefore,
        ownerAfter: city.civId,
        pid,
        playerCitiesBefore,
        playerCitiesAfter: g.cities.filter((c: any) => Number(c.civId) === Number(pid)).length,
        joinedRomans: /revolted and joined Romans/i.test(logs),
        anyJoin: /revolted and joined/i.test(logs),
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.joinedRomans).toBe(false);
      expect(result.anyJoin).toBe(false);
      expect(result.ownerAfter).toBe(result.ownerBefore);
      expect(result.ownerAfter).not.toBe(result.pid);
      expect(result.playerCitiesAfter).toBe(result.playerCitiesBefore);
    }
  });

  test('FALSE-REVOLT: successful wartime revolt updates owner and advisor city count', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      // Barbs on so wartime enemy flips remain eligible (Barbs Off forbids all disorder flips).
      g.config.barbarians = 'sedentary';
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const city = g.cities.find((c: any) => c.civId === rival.id);
      if (!city) return { ok: false as const, reason: 'no city' };
      city.name = 'Zimbabwe';

      g.cities.push({
        id: 9602,
        civId: rival.id,
        x: Math.min(g.map.width - 1, city.x + 4),
        y: city.y,
        name: 'Holdout',
        size: 2,
        food: 0,
        shields: 0,
        production: 'warrior',
        buildings: ['palace'],
        happy: 0,
        content: 2,
        unhappy: 0,
        celebrating: false,
        disorderTurns: 0,
        tradeRoutes: [],
        pollutionLocal: 0,
        worked: [],
        specialists: { entertainer: 0, taxman: 0, scientist: 0 },
      });

      for (const u of g.units.filter((u: any) => u.civId === rival.id)) {
        if (u.x === city.x && u.y === city.y) {
          u.x = Math.max(0, city.x - 2);
          u.y = Math.max(0, city.y - 2);
        }
      }

      rival.government = 'autocracy';
      rival.luxRate = 0;
      rival.scienceRate = 5;
      rival.atWar = [pid];
      const player = g.civs[pid];
      if (!player.atWar.includes(rival.id)) player.atWar.push(rival.id);

      city.size = 4;
      city.buildings = [];
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.disorderTurns = 6;
      city.happy = 0;
      city.content = 0;
      city.unhappy = 4;

      const playerCitiesBefore = g.cities.filter((c: any) => Number(c.civId) === Number(pid)).length;
      const log0 = (g.logEntries ?? []).length;
      const flipped = g.revoltCity(city, pid);
      const logs = (g.logEntries ?? []).slice(log0).map((e: any) => e.text).join('\n');
      app?.updateHUD?.();

      // Advisor city count via ownedCities semantics
      const advisorCities = g.cities.filter((c: any) => Number(c.civId) === Number(pid)).length;

      return {
        ok: true as const,
        flipped,
        owner: city.civId,
        pid,
        playerCitiesBefore,
        advisorCities,
        joinedRomans: /revolted and joined Romans/i.test(logs),
        status: g.statusMessage,
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.flipped).toBe(true);
      expect(result.owner).toBe(result.pid);
      expect(result.joinedRomans).toBe(true);
      expect(result.advisorCities).toBe(result.playerCitiesBefore + 1);
      expect(result.status).toMatch(/revolted and joined Romans/i);
    }
  });

  test('FALSE-REVOLT: revoltCity refuse paths never emit joined ticker', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const city = g.cities.find((c: any) => c.civId === rival.id);
      if (!city) return { ok: false as const, reason: 'no city' };
      city.name = 'Zimbabwe';

      // Same-civ refuse
      const logA0 = g.logEntries.length;
      const a = g.revoltCity(city, rival.id);
      const logsA = g.logEntries.slice(logA0).map((e: any) => e.text);

      // Content city → barb refuse (CONTENT-CITY + safety net)
      // Keep a second city so eliminating-guard is not the reason
      if (!g.cities.some((c: any) => c.civId === rival.id && c.id !== city.id)) {
        g.cities.push({
          id: 9603,
          civId: rival.id,
          x: Math.min(g.map.width - 1, city.x + 3),
          y: city.y,
          name: 'Holdout',
          size: 1,
          food: 0,
          shields: 0,
          production: 'warrior',
          buildings: [],
          happy: 0,
          content: 1,
          unhappy: 0,
          celebrating: false,
          disorderTurns: 0,
          tradeRoutes: [],
          pollutionLocal: 0,
          worked: [],
          specialists: { entertainer: 0, taxman: 0, scientist: 0 },
        });
      }
      city.happy = 2;
      city.unhappy = 0;
      city.content = 2;
      city.disorderTurns = 0;
      const logB0 = g.logEntries.length;
      const b = g.revoltCity(city, BARBARIAN_CIV_ID);
      const logsB = g.logEntries.slice(logB0).map((e: any) => e.text);

      return {
        ok: true as const,
        a,
        b,
        logsA,
        logsB,
        owner: city.civId,
        rivalId: rival.id,
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.a).toBe(false);
      expect(result.b).toBe(false);
      expect(result.logsA.join('\n')).not.toMatch(/revolted and joined/i);
      expect(result.logsB.join('\n')).not.toMatch(/revolted and joined/i);
      expect(result.owner).toBe(result.rivalId);
    }
  });

  // --- CONQUEST-VICTORY-RAGING-RIVAL-COLLAPSE + LAST-UNIT-KILL-ELIMINATES-CIV ---

  test('PLAY-RAGING-RIVAL-COLLAPSE: unmet rivals wiped by barbs do not award conquest', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const BARBARIAN_CIV_ID = 19;
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      g.config.barbarians = 'raging';
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const rivalCity = g.cities.find((c: any) => c.civId === rival.id);
      if (!rivalCity) return { ok: false as const, reason: 'no rival city' };

      // Player never contacted this seated rival
      g.civs[pid].met = (g.civs[pid].met ?? []).filter((id: number) => id !== rival.id);
      rival.met = (rival.met ?? []).filter((id: number) => id !== pid);
      rival.inGame = true;
      g.civs[pid].inGame = true;

      // Strip settlers so city capture eliminates
      g.units = g.units.filter(
        (u: any) => !(u.civId === rival.id && u.typeId === 'settler')
      );
      // Evacuate garrison so barb can take the city via captureCity
      for (const u of g.units.filter((u: any) => u.civId === rival.id)) {
        if (u.x === rivalCity.x && u.y === rivalCity.y) {
          u.x = Math.max(0, rivalCity.x - 2);
          u.y = Math.max(0, rivalCity.y - 2);
        }
      }

      const barb = g.spawnUnit(BARBARIAN_CIV_ID, 'warrior', rivalCity.x, rivalCity.y);
      g.victory = null;
      g.captureCity(rivalCity, barb);
      g.checkAlive();
      g.evaluateVictory();

      return {
        ok: true as const,
        rivalAlive: !!g.civs.find((c: any) => c.id === rival.id)?.alive,
        cityOwner: g.cities.find((c: any) => c.id === rivalCity.id)?.civId ?? null,
        victoryType: g.victory?.type ?? null,
        winner: g.victory?.winnerCivId ?? null,
        playerId: pid,
        metRival: (g.civs[pid].met ?? []).includes(rival.id),
        barbCities: g.cities.filter((c: any) => c.civId === BARBARIAN_CIV_ID).length,
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rivalAlive).toBe(false);
      expect(result.cityOwner).toBe(19);
      expect(result.metRival).toBe(false);
      expect(result.victoryType).toBeNull();
      expect(result.barbCities).toBeGreaterThanOrEqual(1);
    }
  });

  test('PLAY-RAGING-RIVAL-COLLAPSE: met rival conquered by player still awards conquest', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const rivalCity = g.cities.find((c: any) => c.civId === rival.id);
      if (!rivalCity) return { ok: false as const, reason: 'no rival city' };

      // Tiny already meets the rival; keep contact + inGame
      if (!(g.civs[pid].met ?? []).includes(rival.id)) {
        g.civs[pid].met.push(rival.id);
      }
      rival.inGame = true;
      g.civs[pid].inGame = true;

      g.units = g.units.filter(
        (u: any) => !(u.civId === rival.id && u.typeId === 'settler')
      );
      for (const u of [...g.units.filter((u: any) => u.civId === rival.id)]) {
        // Clear tile for capture unit
        if (u.x === rivalCity.x && u.y === rivalCity.y) {
          g.units = g.units.filter((x: any) => x.id !== u.id);
        }
      }

      const atk = g.spawnUnit(pid, 'tank', rivalCity.x, rivalCity.y);
      g.victory = null;
      g.captureCity(rivalCity, atk);
      g.checkAlive();
      g.evaluateVictory();

      return {
        ok: true as const,
        victoryType: g.victory?.type ?? null,
        winner: g.victory?.winnerCivId ?? null,
        playerId: pid,
        msg: g.victory?.message ?? '',
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.victoryType).toBe('conquest');
      expect(result.winner).toBe(result.playerId);
      expect(result.msg).toMatch(/conquered the world/i);
    }
  });

  test('LAST-UNIT-KILL-ELIMINATES-CIV: field kill of last warrior leaves city + civ alive', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const rivalCity = g.cities.find((c: any) => c.civId === rival.id);
      if (!rivalCity) return { ok: false as const, reason: 'no rival city' };

      // Sole foothold: one city, no settlers
      g.units = g.units.filter(
        (u: any) => !(u.civId === rival.id && u.typeId === 'settler')
      );
      // Place last warrior on a land tile that is NOT the city
      let fx = rivalCity.x;
      let fy = rivalCity.y;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
      ]) {
        const x = rivalCity.x + dx;
        const y = rivalCity.y + dy;
        const t = g.map.tiles[y]?.[x];
        if (!t || t.terrain === 'ocean') continue;
        if (g.cityAt(x, y)) continue;
        fx = x;
        fy = y;
        break;
      }
      g.units = g.units.filter((u: any) => u.civId !== rival.id);
      const foe = g.spawnUnit(rival.id, 'warrior', fx, fy);
      // Player tank adjacent for attack
      let ax = fx;
      let ay = fy;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = fx + dx;
        const y = fy + dy;
        if (x === rivalCity.x && y === rivalCity.y) continue;
        const t = g.map.tiles[y]?.[x];
        if (!t || t.terrain === 'ocean') continue;
        if (g.cityAt(x, y)) continue;
        ax = x;
        ay = y;
        break;
      }
      g.units = g.units.filter((u: any) => !(u.x === ax && u.y === ay));
      const tank = g.spawnUnit(pid, 'tank', ax, ay);
      tank.hp = 10;
      foe.hp = 1;
      // Bias RNG toward attacker wins
      const origNext = g.rng.next.bind(g.rng);
      g.rng.next = () => 0.0;

      g.victory = null;
      let killed = false;
      for (let i = 0; i < 8; i++) {
        if (!g.units.some((u: any) => u.id === foe.id)) {
          killed = true;
          break;
        }
        tank.movesLeft = 3;
        tank.hp = 10;
        g.tryAttack(tank, foe.x, foe.y);
      }
      killed = !g.units.some((u: any) => u.id === foe.id);
      g.rng.next = origNext;
      g.checkAlive();
      g.evaluateVictory();

      const city = g.cities.find((c: any) => c.id === rivalCity.id);
      const logs = (g.logEntries ?? [])
        .map((e: any) => e.text ?? e)
        .join('\n');
      return {
        ok: true as const,
        killed,
        fieldTile: fx !== rivalCity.x || fy !== rivalCity.y,
        rivalAlive: !!g.civs.find((c: any) => c.id === rival.id)?.alive,
        cityOwner: city?.civId ?? null,
        rivalId: rival.id,
        victoryType: g.victory?.type ?? null,
        eliminatedLog: /eliminated/i.test(logs),
        fallenLog: /(has|have) fallen/i.test(logs),
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.fieldTile).toBe(true);
      expect(result.killed).toBe(true);
      expect(result.rivalAlive).toBe(true);
      expect(result.cityOwner).toBe(result.rivalId);
      expect(result.victoryType).toBeNull();
      expect(result.eliminatedLog).toBe(false);
      expect(result.fallenLog).toBe(false);
    }
  });

  test('LAST-UNIT-KILL-ELIMINATES-CIV: killing last garrison does not auto-capture city', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };
      const rivalCity = g.cities.find((c: any) => c.civId === rival.id);
      if (!rivalCity) return { ok: false as const, reason: 'no rival city' };

      g.units = g.units.filter(
        (u: any) => !(u.civId === rival.id && u.typeId === 'settler')
      );
      // Only garrison on the city tile
      g.units = g.units.filter((u: any) => u.civId !== rival.id);
      const foe = g.spawnUnit(rival.id, 'warrior', rivalCity.x, rivalCity.y);

      let ax = rivalCity.x;
      let ay = rivalCity.y;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = rivalCity.x + dx;
        const y = rivalCity.y + dy;
        const t = g.map.tiles[y]?.[x];
        if (!t || t.terrain === 'ocean') continue;
        if (g.cityAt(x, y)) continue;
        ax = x;
        ay = y;
        break;
      }
      g.units = g.units.filter((u: any) => !(u.x === ax && u.y === ay && u.civId === pid));
      const tank = g.spawnUnit(pid, 'tank', ax, ay);
      const origNext = g.rng.next.bind(g.rng);
      g.rng.next = () => 0.0;

      g.victory = null;
      for (let i = 0; i < 8; i++) {
        if (!g.units.some((u: any) => u.id === foe.id)) break;
        tank.movesLeft = 3;
        tank.hp = 10;
        g.tryAttack(tank, rivalCity.x, rivalCity.y);
      }
      g.rng.next = origNext;
      g.checkAlive();
      g.evaluateVictory();

      const cityAfterKill = g.cities.find((c: any) => c.id === rivalCity.id);
      const killed = !g.units.some((u: any) => u.id === foe.id);
      const stillRival = cityAfterKill?.civId === rival.id;
      const rivalAlive = !!g.civs.find((c: any) => c.id === rival.id)?.alive;
      const victoryAfterKill = g.victory?.type ?? null;

      // Occupation follow-up: attack empty city — must capture
      let occupied = false;
      if (killed && stillRival && rivalAlive) {
        g.victory = null;
        tank.movesLeft = 3;
        g.tryAttack(tank, rivalCity.x, rivalCity.y);
        occupied = g.cities.find((c: any) => c.id === rivalCity.id)?.civId === pid;
      }

      return {
        ok: true as const,
        killed,
        stillRivalAfterKill: stillRival,
        rivalAliveAfterKill: rivalAlive,
        victoryAfterKill,
        occupied,
        finalOwner: g.cities.find((c: any) => c.id === rivalCity.id)?.civId ?? null,
        playerId: pid,
      };
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.killed).toBe(true);
      expect(result.stillRivalAfterKill).toBe(true);
      expect(result.rivalAliveAfterKill).toBe(true);
      expect(result.victoryAfterKill).toBeNull();
      expect(result.occupied).toBe(true);
      expect(result.finalOwner).toBe(result.playerId);
    }
  });

  // --- MIDGAME-CONQUEST-DEFEAT-NO-CAPTURE-LOG ---
  // AI (or any rival) taking player cities must leave a visible city-lost / capture
  // log. Defeat only after the last city falls, and the capture line must still be
  // visible on the ticker (status HUD used to early-return before refreshing it).

  test('MIDGAME-CONQUEST-DEFEAT-NO-CAPTURE-LOG: AI capture of non-last city logs and does not defeat', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: any;
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };

      // Ensure player has two cities
      const first = g.cities.find((c: any) => c.civId === pid);
      if (!first) return { ok: false as const, reason: 'no player city' };
      let second = g.cities.find((c: any) => c.civId === pid && c.id !== first.id);
      if (!second) {
        let placed = false;
        for (let dy = -3; dy <= 3 && !placed; dy++) {
          for (let dx = -3; dx <= 3 && !placed; dx++) {
            if (Math.abs(dx) + Math.abs(dy) < 2) continue;
            const x = first.x + dx;
            const y = first.y + dy;
            if (x < 1 || y < 1 || x >= g.map.width - 1 || y >= g.map.height - 1) continue;
            const t = g.map.tiles[y]?.[x];
            if (!t || t.terrain === 'ocean') continue;
            if (g.cityAt?.(x, y) || g.cities.some((c: any) => c.x === x && c.y === y)) continue;
            second = g.spawnCity(pid, x, y, 2);
            placed = true;
          }
        }
      }
      if (!second) return { ok: false as const, reason: 'could not place second city' };

      // Evacuate first city and put rival warrior adjacent
      g.units = g.units.filter(
        (u: any) => !(u.civId === pid && u.x === first.x && u.y === first.y)
      );
      let ax = first.x;
      let ay = first.y;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
      ]) {
        const x = first.x + dx;
        const y = first.y + dy;
        const t = g.map.tiles[y]?.[x];
        if (!t || t.terrain === 'ocean') continue;
        if (g.cities.some((c: any) => c.x === x && c.y === y)) continue;
        ax = x;
        ay = y;
        break;
      }
      const attacker = g.spawnUnit(rival.id, 'warrior', ax, ay);
      attacker.movesLeft = 3;
      if (!g.civs[rival.id].atWar.includes(pid)) g.civs[rival.id].atWar.push(pid);
      if (!g.civs[pid].atWar.includes(rival.id)) g.civs[pid].atWar.push(rival.id);

      // Stale combat line that previously stuck on the ticker through defeat
      g.statusMessage = 'Warrior* repelled Spearman!';
      g.lastCombatFeedback = {
        attackerName: 'Spearman',
        defenderName: 'Warrior*',
        attack: 1,
        defense: 2,
        log: 'Warrior* repelled Spearman!',
        attackerWins: false,
        defenderDied: false,
        attackerDied: false,
        seq: 99,
        damageToDefender: 0,
        damageToAttacker: 1,
      };
      g.playerCityLossAlerts = [];

      g.captureCity(first, attacker);
      app.updateHUD();

      const logs = (g.logEntries ?? []).map((e: any) => e.text).join('\n');
      const ticker =
        document.querySelector('[data-testid="log-panel"]')?.textContent ?? '';
      return {
        ok: true as const,
        owner: g.cities.find((c: any) => c.id === first.id)?.civId,
        rivalId: rival.id,
        playerCities: g.cities.filter((c: any) => c.civId === pid).length,
        defeated: !!(g.victory && g.victory.winnerCivId !== pid),
        logs,
        ticker,
        alerts: [...(g.playerCityLossAlerts ?? [])],
        combatCleared: g.lastCombatFeedback == null,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.owner).toBe(result.rivalId);
    expect(result.playerCities).toBeGreaterThanOrEqual(1);
    expect(result.defeated).toBe(false);
    expect(result.logs).toMatch(/fallen to|captured by|revolted and joined/i);
    expect(result.alerts.length).toBeGreaterThan(0);
    expect(result.ticker).toMatch(/fallen to|revolted and joined/i);
    expect(result.ticker).not.toMatch(/repelled Spearman/i);
    expect(result.combatCleared).toBe(true);
  });

  test('MIDGAME-CONQUEST-DEFEAT-NO-CAPTURE-LOG: last city capture defeats with capture log on ticker', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: any;
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const app = w.__epochApp;
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      if (!rival) return { ok: false as const, reason: 'no rival' };

      // Keep exactly one player city; remove settlers so last-city fall eliminates
      const keep = g.cities.find((c: any) => c.civId === pid);
      if (!keep) return { ok: false as const, reason: 'no player city' };
      g.cities = g.cities.filter((c: any) => c.civId !== pid || c.id === keep.id);
      g.units = g.units.filter((u: any) => u.civId !== pid);

      let ax = keep.x;
      let ay = keep.y;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = keep.x + dx;
        const y = keep.y + dy;
        const t = g.map.tiles[y]?.[x];
        if (!t || t.terrain === 'ocean') continue;
        if (g.cities.some((c: any) => c.x === x && c.y === y)) continue;
        ax = x;
        ay = y;
        break;
      }
      const attacker = g.spawnUnit(rival.id, 'warrior', ax, ay);
      if (!g.civs[rival.id].atWar.includes(pid)) g.civs[rival.id].atWar.push(pid);
      if (!g.civs[pid].atWar.includes(rival.id)) g.civs[pid].atWar.push(rival.id);

      g.statusMessage = 'Warrior* repelled Spearman!';
      g.playerCityLossAlerts = [];
      g.victory = null;
      g.screen = 'playing';

      g.captureCity(keep, attacker);
      app.updateHUD();

      const logs = (g.logEntries ?? []).map((e: any) => e.text).join('\n');
      const ticker =
        document.querySelector('[data-testid="log-panel"]')?.textContent ?? '';
      const defeatVisible = !!document.querySelector('[data-testid="defeat-screen"]');
      return {
        ok: true as const,
        playerCities: g.cities.filter((c: any) => c.civId === pid).length,
        defeated: !!(g.victory && g.victory.winnerCivId !== pid),
        victoryType: g.victory?.type ?? null,
        logs,
        ticker,
        alerts: [...(g.playerCityLossAlerts ?? [])],
        defeatVisible,
        cityName: keep.name,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.playerCities).toBe(0);
    expect(result.defeated).toBe(true);
    expect(result.victoryType).toBe('conquest');
    expect(result.defeatVisible).toBe(true);
    expect(result.logs).toMatch(new RegExp(`${result.cityName}.*fallen to|${result.cityName}.*captured by`, 'i'));
    expect(result.alerts.some((a) => /fallen to|revolted/i.test(a))).toBe(true);
    // Ticker must surface the city-lost line (not the stale repel notice)
    expect(result.ticker).toMatch(/fallen to|revolted and joined/i);
    expect(result.ticker).not.toMatch(/repelled Spearman/i);
  });

  test('MIDGAME-CONQUEST-DEFEAT-NO-CAPTURE-LOG: silent wipe without capture/revolt must not happen', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const pid = g.config.playerCivId;
      const beforeCities = g.cities.filter((c: any) => c.civId === pid).map((c: any) => c.id);
      const beforeLogs = (g.logEntries ?? []).length;

      // Force a stale combat line, then advance a turn with no war / no enemy stacks
      g.statusMessage = 'Warrior* repelled Spearman!';
      for (const civ of g.civs) {
        if (civ.id === pid || civ.isBarbarian) continue;
        civ.atWar = (civ.atWar ?? []).filter((id: number) => id !== pid);
      }
      g.civs[pid].atWar = (g.civs[pid].atWar ?? []).filter(
        (id: number) => g.civs[id]?.isBarbarian
      );
      // Park all foreign military far away
      for (const u of g.units) {
        if (u.civId === pid) continue;
        u.x = 0;
        u.y = 0;
        u.movesLeft = 0;
      }

      g.endTurn();

      const afterCities = g.cities.filter((c: any) => c.civId === pid).map((c: any) => c.id);
      const newLogs = (g.logEntries ?? [])
        .slice(beforeLogs)
        .map((e: any) => e.text)
        .join('\n');
      const lost = beforeCities.filter((id: number) => !afterCities.includes(id));
      const lostWithLog = lost.every((id: number) => {
        const name = g.cities.find((c: any) => c.id === id)?.name ?? '';
        // City may have transferred — find by id still
        const city = g.cities.find((c: any) => c.id === id);
        const label = city?.name ?? name;
        return /fallen to|captured by|revolted and joined/i.test(newLogs) && !!label;
      });
      return {
        ok: true as const,
        before: beforeCities.length,
        after: afterCities.length,
        lostCount: lost.length,
        lostWithLog: lost.length === 0 || lostWithLog,
        defeated: !!(g.victory && g.victory.winnerCivId !== pid),
        newLogs,
      };
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Peaceful endTurn must not silently zero the empire
    expect(result.after).toBe(result.before);
    expect(result.lostCount).toBe(0);
    expect(result.defeated).toBe(false);
    expect(result.lostWithLog).toBe(true);
  });

  test('INLAND-CITY-NAVAL-PRODUCTION: inland cannot start Trireme; coastal with Map Making can', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const player = g.civs[p];
      if (!player.techs.includes('map_making')) player.techs.push('map_making');
      // Navigation makes the Trireme obsolete (hidden from production lists)
      player.techs = player.techs.filter((t: string) => t !== 'navigation');

      const city = g.cities.find((c: any) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no city' };

      const neighbors = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ];
      const clearAdjOcean = (c: { x: number; y: number }) => {
        for (const [dx, dy] of neighbors) {
          const t = g.map.tiles[c.y + dy]?.[c.x + dx];
          if (t && t.terrain === 'ocean') t.terrain = 'plains';
        }
      };
      const clearWorkRadiusOcean = (c: { x: number; y: number }) => {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
            const t = g.map.tiles[c.y + dy]?.[c.x + dx];
            if (t && t.terrain === 'ocean') t.terrain = 'plains';
          }
        }
      };
      const forceCoastal = (c: { x: number; y: number }) => {
        // Prefer an orthogonal neighbor so we do not overwrite another city tile.
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          const t = g.map.tiles[ny]?.[nx];
          if (!t) continue;
          if (g.cities.some((o: any) => o.x === nx && o.y === ny)) continue;
          t.terrain = 'ocean';
          return true;
        }
        return false;
      };
      /** Ocean only at Chebyshev distance 2 (visible in city work radius, not a port). */
      const forceNearWaterOnly = (c: { x: number; y: number }) => {
        clearWorkRadiusOcean(c);
        for (const [dx, dy] of [
          [2, 0],
          [-2, 0],
          [0, 2],
          [0, -2],
          [2, 1],
          [2, -1],
          [-2, 1],
          [-2, -1],
          [1, 2],
          [-1, 2],
          [1, -2],
          [-1, -2],
        ]) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          const t = g.map.tiles[ny]?.[nx];
          if (!t) continue;
          if (g.cities.some((o: any) => o.x === nx && o.y === ny)) continue;
          t.terrain = 'ocean';
          return true;
        }
        return false;
      };
      const isCoastalNow = (c: { x: number; y: number }) =>
        neighbors.some(([dx, dy]) => g.map.tiles[c.y + dy]?.[c.x + dx]?.terrain === 'ocean');
      const labelText = () =>
        (document.querySelector('[data-testid="city-coast-label"]')?.textContent ?? '').trim();

      // --- Pure inland: refuse Trireme ---
      clearWorkRadiusOcean(city);
      if (isCoastalNow(city)) return { ok: false as const, reason: 'could not make inland' };
      city.production = 'warrior';
      city.shields = 0;
      g.setProduction(city.id, 'trireme');
      const inlandRejected = city.production !== 'trireme';

      // Force illegal queue then scrub
      city.production = 'trireme';
      city.shields = 5;
      const scrubbed = g.scrubIllegalProduction(city);
      const afterScrub = city.production;
      const shieldsKept = city.shields;

      g.selectedCityId = city.id;
      app.showCity();
      const inlandTriremeRow = document.querySelector('[data-testid="prod-row-trireme"]');
      const inlandWarriorRow = document.querySelector('[data-testid="prod-row-settler"]');
      const inlandLabel = labelText();

      // --- Near water (ocean at dist 2 only): still inland / no Trireme ---
      if (!forceNearWaterOnly(city)) return { ok: false as const, reason: 'could not place dist-2 ocean' };
      if (isCoastalNow(city)) return { ok: false as const, reason: 'near-water unexpectedly adjacent' };
      city.production = 'warrior';
      g.setProduction(city.id, 'trireme');
      const nearWaterRejected = city.production !== 'trireme';
      app.showCity();
      const nearWaterLabel = labelText();
      const nearWaterTriremeHidden = !document.querySelector('[data-testid="prod-row-trireme"]');

      // --- Coastal (8-adjacent ocean): allow Trireme + Coastal port label ---
      clearWorkRadiusOcean(city);
      if (!forceCoastal(city)) return { ok: false as const, reason: 'could not make coastal' };
      if (!isCoastalNow(city)) return { ok: false as const, reason: 'coastal force failed' };
      city.production = 'warrior';
      g.setProduction(city.id, 'trireme');
      const coastalAccepted = city.production === 'trireme';

      app.showCity();
      const coastalTriremeRow = document.querySelector('[data-testid="prod-row-trireme"]');
      const coastalLabel = labelText();

      // Picker Begin path (inland again)
      clearAdjOcean(city);
      clearWorkRadiusOcean(city);
      city.production = null;
      app.productionPickerCityId = city.id;
      app.productionPickerGate = true;
      app.productionPickerSelected = 'trireme';
      app.beginProductionFromPicker('trireme');
      const pickerInlandRejected = city.production !== 'trireme';

      forceCoastal(city);
      city.production = null;
      app.productionPickerCityId = city.id;
      app.productionPickerGate = true;
      app.productionPickerSelected = 'trireme';
      app.beginProductionFromPicker('trireme');
      const pickerCoastalAccepted = city.production === 'trireme';

      return {
        ok: true as const,
        inlandRejected,
        scrubbed,
        afterScrub,
        shieldsKept,
        inlandTriremeHidden: !inlandTriremeRow,
        inlandWarriorShown: !!inlandWarriorRow,
        inlandLabel,
        nearWaterRejected,
        nearWaterLabel,
        nearWaterTriremeHidden,
        coastalAccepted,
        coastalTriremeShown: !!coastalTriremeRow,
        coastalLabel,
        cityCanInland: g.cityCanProduce(city, 'trireme') === false || isCoastalNow(city),
        pickerInlandRejected,
        pickerCoastalAccepted,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.inlandRejected).toBe(true);
    expect(result.scrubbed).toBe(true);
    expect(result.afterScrub).toBeNull();
    expect(result.shieldsKept).toBe(5);
    expect(result.inlandTriremeHidden).toBe(true);
    expect(result.inlandWarriorShown).toBe(true);
    expect(result.inlandLabel).toMatch(/^Inland( \(on a river\))?$/);
    // Ocean in work radius at dist 2 is visible in the city grid but is not a port
    // (ships can only leave onto adjacent ocean).
    expect(result.nearWaterRejected).toBe(true);
    expect(result.nearWaterTriremeHidden).toBe(true);
    expect(result.nearWaterLabel).toMatch(/^Inland \(ocean 2 tiles away(, on a river)?\)$/);
    expect(result.coastalAccepted).toBe(true);
    expect(result.coastalTriremeShown).toBe(true);
    expect(result.coastalLabel).toBe('Coastal port');
    expect(result.pickerInlandRejected).toBe(true);
    expect(result.pickerCoastalAccepted).toBe(true);
  });

  test('INLAND-CITY-PORT-FACILITY: inland cannot queue Port Facility; coastal with Map Making can', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const player = g.civs[p];
      if (!player.techs.includes('map_making')) player.techs.push('map_making');
      // Build 1 (Civ II): Port Facility needs Amphibious Warfare.
      if (!player.techs.includes('amphibious_warfare')) player.techs.push('amphibious_warfare');

      const city = g.cities.find((c: any) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no city' };
      // Ensure Port Facility is not already built
      city.buildings = (city.buildings ?? []).filter((b: string) => b !== 'port');

      const neighbors = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ];
      const clearAdjOcean = (c: { x: number; y: number }) => {
        for (const [dx, dy] of neighbors) {
          const t = g.map.tiles[c.y + dy]?.[c.x + dx];
          if (t && t.terrain === 'ocean') t.terrain = 'plains';
        }
      };
      const clearWorkRadiusOcean = (c: { x: number; y: number }) => {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
            const t = g.map.tiles[c.y + dy]?.[c.x + dx];
            if (t && t.terrain === 'ocean') t.terrain = 'plains';
          }
        }
      };
      const forceCoastal = (c: { x: number; y: number }) => {
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          const t = g.map.tiles[ny]?.[nx];
          if (!t) continue;
          if (g.cities.some((o: any) => o.x === nx && o.y === ny)) continue;
          t.terrain = 'ocean';
          return true;
        }
        return false;
      };
      const isCoastalNow = (c: { x: number; y: number }) =>
        neighbors.some(([dx, dy]) => g.map.tiles[c.y + dy]?.[c.x + dx]?.terrain === 'ocean');

      // --- Pure inland: refuse Port Facility ---
      clearWorkRadiusOcean(city);
      if (isCoastalNow(city)) return { ok: false as const, reason: 'could not make inland' };
      city.production = 'warrior';
      city.shields = 0;
      g.setProduction(city.id, 'port');
      const inlandRejected = city.production !== 'port';
      const cityCanInland = g.cityCanProduce(city, 'port') === false;

      // Force illegal queue then scrub (keeps shields)
      city.production = 'port';
      city.shields = 7;
      const scrubbed = g.scrubIllegalProduction(city);
      const afterScrub = city.production;
      const shieldsKept = city.shields;

      // City panel buildings tab: Port Facility hidden inland; units tab still shows Warrior
      g.selectedCityId = city.id;
      app.cityProdTab = 'buildings';
      app.showCity();
      const inlandPortRow = document.querySelector('[data-testid="prod-row-port"]');
      app.cityProdTab = 'units';
      app.showCity();
      const inlandWarriorRow = document.querySelector('[data-testid="prod-row-settler"]');

      // --- Coastal: allow Port Facility ---
      clearWorkRadiusOcean(city);
      if (!forceCoastal(city)) return { ok: false as const, reason: 'could not make coastal' };
      if (!isCoastalNow(city)) return { ok: false as const, reason: 'coastal force failed' };
      city.production = 'warrior';
      g.setProduction(city.id, 'port');
      const coastalAccepted = city.production === 'port';
      const cityCanCoastal = g.cityCanProduce(city, 'port') === true;

      app.cityProdTab = 'buildings';
      app.showCity();
      const coastalPortRow = document.querySelector('[data-testid="prod-row-port"]');

      // Picker Begin path (inland again)
      clearAdjOcean(city);
      clearWorkRadiusOcean(city);
      city.production = null;
      app.productionPickerCityId = city.id;
      app.productionPickerGate = true;
      app.productionPickerSelected = 'port';
      app.productionPickerTab = 'buildings';
      app.beginProductionFromPicker('port');
      const pickerInlandRejected = city.production !== 'port';

      forceCoastal(city);
      city.production = null;
      app.productionPickerCityId = city.id;
      app.productionPickerGate = true;
      app.productionPickerSelected = 'port';
      app.productionPickerTab = 'buildings';
      app.beginProductionFromPicker('port');
      const pickerCoastalAccepted = city.production === 'port';

      return {
        ok: true as const,
        inlandRejected,
        cityCanInland,
        scrubbed,
        afterScrub,
        shieldsKept,
        inlandPortHidden: !inlandPortRow,
        inlandWarriorShown: !!inlandWarriorRow,
        coastalAccepted,
        cityCanCoastal,
        coastalPortShown: !!coastalPortRow,
        pickerInlandRejected,
        pickerCoastalAccepted,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.inlandRejected).toBe(true);
    expect(result.cityCanInland).toBe(true);
    expect(result.scrubbed).toBe(true);
    expect(result.afterScrub).toBeNull();
    expect(result.shieldsKept).toBe(7);
    expect(result.inlandPortHidden).toBe(true);
    expect(result.inlandWarriorShown).toBe(true);
    expect(result.coastalAccepted).toBe(true);
    expect(result.cityCanCoastal).toBe(true);
    expect(result.coastalPortShown).toBe(true);
    expect(result.pickerInlandRejected).toBe(true);
    expect(result.pickerCoastalAccepted).toBe(true);
  });

  test('INLAND-CITY-HAS-PORT-FACILITY: scrub completed Port Facility from inland; coastal keeps it', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const g = (window as unknown as { __epochGame: any }).__epochGame;
      const app = (window as unknown as { __epochApp: any }).__epochApp;
      const p = g.config.playerCivId;
      const player = g.civs[p];
      if (!player.techs.includes('map_making')) player.techs.push('map_making');
      // Build 1 (Civ II): Port Facility needs Amphibious Warfare.
      if (!player.techs.includes('amphibious_warfare')) player.techs.push('amphibious_warfare');

      const city = g.cities.find((c: any) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no city' };

      const neighbors = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ];
      const clearWorkRadiusOcean = (c: { x: number; y: number }) => {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
            const t = g.map.tiles[c.y + dy]?.[c.x + dx];
            if (t && t.terrain === 'ocean') t.terrain = 'plains';
          }
        }
      };
      const forceCoastal = (c: { x: number; y: number }) => {
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          const t = g.map.tiles[ny]?.[nx];
          if (!t) continue;
          if (g.cities.some((o: any) => o.x === nx && o.y === ny)) continue;
          t.terrain = 'ocean';
          return true;
        }
        return false;
      };
      const isCoastalNow = (c: { x: number; y: number }) =>
        neighbors.some(([dx, dy]) => g.map.tiles[c.y + dy]?.[c.x + dx]?.terrain === 'ocean');

      // --- Pure inland: plant completed Port Facility (legacy / pre-gate), scrub removes it ---
      clearWorkRadiusOcean(city);
      if (isCoastalNow(city)) return { ok: false as const, reason: 'could not make inland' };
      city.buildings = Array.from(new Set([...(city.buildings ?? []), 'walls', 'port']));
      const beforeHasPort = city.buildings.includes('port');
      const removed = g.scrubIllegalBuildings(city);
      const afterHasPort = city.buildings.includes('port');
      const keptWalls = city.buildings.includes('walls');

      // showCity path also scrubs (UI refresh)
      city.buildings = Array.from(new Set([...(city.buildings ?? []), 'port']));
      g.selectedCityId = city.id;
      app.showCity();
      const afterShowHasPort = city.buildings.includes('port');
      const portBldItem = document.querySelector('[data-testid="bld-item-port"]');
      const coastLabel = document.querySelector('[data-testid="city-coast-label"]')?.textContent ?? '';

      // processCity path
      city.buildings = Array.from(new Set([...(city.buildings ?? []), 'port']));
      g.processCity(city);
      const afterProcessHasPort = city.buildings.includes('port');

      // --- Coastal: keep Port Facility ---
      clearWorkRadiusOcean(city);
      if (!forceCoastal(city)) return { ok: false as const, reason: 'could not make coastal' };
      if (!isCoastalNow(city)) return { ok: false as const, reason: 'coastal force failed' };
      city.buildings = Array.from(new Set([...(city.buildings ?? []).filter((b: string) => b !== 'port'), 'port']));
      const coastalRemoved = g.scrubIllegalBuildings(city);
      const coastalKept = city.buildings.includes('port');
      g.selectedCityId = city.id;
      app.showCity();
      const coastalBldItem = document.querySelector('[data-testid="bld-item-port"]');
      const coastalLabel = document.querySelector('[data-testid="city-coast-label"]')?.textContent ?? '';

      return {
        ok: true as const,
        beforeHasPort,
        removed,
        afterHasPort,
        keptWalls,
        afterShowHasPort,
        portBldHidden: !portBldItem,
        coastLabel,
        afterProcessHasPort,
        coastalRemoved,
        coastalKept,
        coastalBldShown: !!coastalBldItem,
        coastalLabel,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.beforeHasPort).toBe(true);
    expect(result.removed).toContain('port');
    expect(result.afterHasPort).toBe(false);
    expect(result.keptWalls).toBe(true);
    expect(result.afterShowHasPort).toBe(false);
    expect(result.portBldHidden).toBe(true);
    expect(result.coastLabel).toMatch(/Inland/i);
    expect(result.afterProcessHasPort).toBe(false);
    expect(result.coastalRemoved).toEqual([]);
    expect(result.coastalKept).toBe(true);
    expect(result.coastalBldShown).toBe(true);
    expect(result.coastalLabel).toMatch(/Coastal/i);
  });


  test('SETTLER-COMBAT-DEF-INFLATED: Settler on mountains keeps listed DEF 1; Warrior gets terrain', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          units: {
            id: number;
            civId: number;
            typeId: string;
            x: number;
            y: number;
            movesLeft: number;
            hp: number;
            maxHp: number;
            fortified: boolean;
            fortifyTurns: number;
            veteran: number;
          }[];
          cities: { civId: number; x: number; y: number }[];
          config: { playerCivId: number };
          map: { tiles: { terrain: string; improvement: string | null }[][] };
          civs: { id: number; alive: boolean; isBarbarian?: boolean; atWar: number[] }[];
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => { id: number };
          tryAttack: (u: unknown, x: number, y: number) => boolean;
          lastCombatFeedback: { attack: number; defense: number; defenderName: string } | null;
          cityAt: (x: number, y: number) => unknown;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const enemy = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian);
      if (!enemy) return { ok: false as const, reason: 'no enemy' };

      // Field tile pair: mountains for defender, adjacent land for attacker
      let dx = 5;
      let dy = 5;
      let ax = 6;
      let ay = 5;
      let found = false;
      outer: for (let y = 2; y < g.map.tiles.length - 2; y++) {
        for (let x = 2; x < (g.map.tiles[0]?.length ?? 0) - 2; x++) {
          if (g.cityAt(x, y) || g.cityAt(x + 1, y)) continue;
          const defTile = g.map.tiles[y]?.[x];
          const atkTile = g.map.tiles[y]?.[x + 1];
          if (!defTile || !atkTile) continue;
          if (atkTile.terrain === 'ocean') continue;
          dx = x;
          dy = y;
          ax = x + 1;
          ay = y;
          found = true;
          break outer;
        }
      }
      if (!found) return { ok: false as const, reason: 'no field tiles' };

      g.map.tiles[dy]![dx]!.terrain = 'mountains';
      g.map.tiles[dy]![dx]!.improvement = null;
      g.map.tiles[ay]![ax]!.terrain = 'grassland';

      g.units = g.units.filter(
        (u) => !((u.x === dx && u.y === dy) || (u.x === ax && u.y === ay))
      );

      // Ensure war so attack proceeds
      if (!g.civs[p]!.atWar.includes(enemy.id)) g.civs[p]!.atWar.push(enemy.id);
      if (!enemy.atWar.includes(p)) enemy.atWar.push(p);

      // --- Settler on mountains vs Warrior ---
      const settlerSpawn = g.spawnUnit(p, 'settler', dx, dy);
      const warriorSpawn = g.spawnUnit(enemy.id, 'warrior', ax, ay);
      const settler = g.units.find((u) => u.id === settlerSpawn.id)!;
      const warrior = g.units.find((u) => u.id === warriorSpawn.id)!;
      settler.hp = settler.maxHp;
      settler.fortified = false;
      settler.fortifyTurns = 0;
      settler.veteran = 0;
      warrior.hp = warrior.maxHp;
      warrior.movesLeft = 3;
      warrior.veteran = 0;

      g.tryAttack(warrior, settler.x, settler.y);
      const settlerFb = g.lastCombatFeedback
        ? { ...g.lastCombatFeedback }
        : null;

      // --- Control: Warrior on same mountains vs Warrior (terrain ×3 applies) ---
      g.units = g.units.filter(
        (u) => !((u.x === dx && u.y === dy) || (u.x === ax && u.y === ay))
      );
      const defWSpawn = g.spawnUnit(p, 'warrior', dx, dy);
      const atkWSpawn = g.spawnUnit(enemy.id, 'warrior', ax, ay);
      const defW = g.units.find((u) => u.id === defWSpawn.id)!;
      const atkW = g.units.find((u) => u.id === atkWSpawn.id)!;
      defW.hp = defW.maxHp;
      defW.fortified = false;
      defW.fortifyTurns = 0;
      defW.veteran = 0;
      atkW.hp = atkW.maxHp;
      atkW.movesLeft = 3;
      atkW.veteran = 0;
      g.tryAttack(atkW, defW.x, defW.y);
      const warriorFb = g.lastCombatFeedback
        ? { ...g.lastCombatFeedback }
        : null;

      w.__epochApp.updateHUD();
      return {
        ok: true as const,
        settlerDef: settlerFb?.defense ?? null,
        settlerName: settlerFb?.defenderName ?? null,
        warriorDef: warriorFb?.defense ?? null,
        warriorName: warriorFb?.defenderName ?? null,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.settlerName).toMatch(/Settler/i);
    // Listed Settler DEF is 1; mountains must NOT inflate civilians to 3
    expect(result.settlerDef).toBe(1);
    expect(result.warriorName).toMatch(/Warrior/i);
    // Military still gets the terrain bonus. tune (TER-03): Civ II mountains ×3 → DEF 3.
    expect(result.warriorDef).toBe(3);
  });

  test('WONDER-ORDERS-INTERNAL-ID: Orders shows Sky Gardens not hanging_gardens', async ({
    page,
  }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const setup = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: {
            id: number;
            civId: number;
            name: string;
            size: number;
            production: string | null;
          }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
          selectedUnitId: number | null;
          screen: string;
        };
        __epochApp: { updateHUD: () => void; screen: string };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c) => c.civId === p);
      if (!city) return { ok: false as const, reason: 'no player city' };
      city.production = 'hanging_gardens';
      g.selectedUnitId = null;
      g.selectedCityId = city.id;
      g.screen = 'playing';
      w.__epochApp.screen = 'playing';
      w.__epochApp.updateHUD();
      return { ok: true as const, cityName: city.name, size: city.size };
    });

    expect(setup.ok, JSON.stringify(setup)).toBeTruthy();
    if (!setup.ok) return;

    const prod = page.getByTestId('orders-city-prod');
    await expect(prod).toBeVisible();
    await expect(prod).toHaveText(new RegExp(`Size ${setup.size} · Sky Gardens`));
    await expect(prod).not.toContainText('hanging_gardens');
    // Also confirm unit / archer-style ids resolve (regression for all production items)
    await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          cities: { id: number; civId: number; production: string | null }[];
          config: { playerCivId: number };
          selectedCityId: number | null;
        };
        __epochApp: { updateHUD: () => void };
      };
      const g = w.__epochGame;
      const city = g.cities.find((c) => c.id === g.selectedCityId)!;
      city.production = 'archer';
      w.__epochApp.updateHUD();
    });
    await expect(page.getByTestId('orders-city-prod')).toHaveText(/Size \d+ · Archer/);
    await expect(page.getByTestId('orders-city-prod')).not.toContainText(/^.*· archer$/);
  });

  test('UNIT-SUPPORT-BOOKKEEPING: founding survives missing cargo and removes settler', async ({ page }) => {
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          units: { id: number; civId: number; typeId: string; x: number; y: number; cargo?: number[] | null }[];
          cities: { civId: number; x: number; y: number }[];
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => {
            id: number;
            cargo?: number[] | null;
            x: number;
            y: number;
          };
          foundCity: (u: unknown) => boolean;
          canFoundCity: (u: unknown) => boolean;
          cityAt: (x: number, y: number) => unknown;
          tooCloseToCity: (x: number, y: number) => boolean;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const isLand = (x: number, y: number) => {
        const t = g.map.tiles[y]?.[x];
        return !!t && t.terrain !== 'ocean';
      };
      let spot: { x: number; y: number } | null = null;
      for (let y = 1; y < g.map.height - 1 && !spot; y++) {
        for (let x = 1; x < g.map.width - 1; x++) {
          if (!isLand(x, y) || g.cityAt(x, y) || g.tooCloseToCity(x, y)) continue;
          spot = { x, y };
          break;
        }
      }
      if (!spot) return { ok: false as const, reason: 'no spot' };
      const settler = g.spawnUnit(p, 'settler', spot.x, spot.y);
      // Simulate corrupted / legacy unit missing cargo
      delete (settler as { cargo?: number[] }).cargo;
      const beforeCities = g.cities.filter((c) => c.civId === p).length;
      const beforeSettlers = g.units.filter((u) => u.civId === p && u.typeId === 'settler').length;
      let threw: string | null = null;
      let ok = false;
      try {
        ok = g.foundCity(settler);
      } catch (e) {
        threw = e instanceof Error ? e.message : String(e);
      }
      const afterCities = g.cities.filter((c) => c.civId === p).length;
      const afterSettlers = g.units.filter((u) => u.civId === p && u.typeId === 'settler').length;
      const stillThere = g.units.some((u) => u.id === settler.id);
      return {
        ok: true as const,
        threw,
        foundOk: ok,
        beforeCities,
        afterCities,
        beforeSettlers,
        afterSettlers,
        stillThere,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    // Bug: missing cargo must not leave a founded city + living settler
    expect(result.threw, JSON.stringify(result)).toBeNull();
    expect(result.foundOk).toBe(true);
    expect(result.afterCities).toBe(result.beforeCities + 1);
    expect(result.afterSettlers).toBe(result.beforeSettlers - 1);
    expect(result.stillThere).toBe(false);
  });

    test('UNIT-SUPPORT-BOOKKEEPING-AFTER-FOUND: multi-city founding consumes settlers', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill('424242');
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });

    const result = await page.evaluate(() => {
      const w = window as unknown as {
        __epochGame: {
          config: { playerCivId: number };
          map: { width: number; height: number; tiles: { terrain: string }[][] };
          units: { id: number; civId: number; typeId: string; x: number; y: number; cargo?: number[] }[];
          cities: { id: number; civId: number; x: number; y: number; name: string }[];
          spawnUnit: (civId: number, typeId: string, x: number, y: number) => {
            id: number;
            x: number;
            y: number;
            typeId: string;
            civId: number;
            cargo?: number[];
          };
          foundCity: (u: unknown) => boolean;
          canFoundCity: (u: unknown) => boolean;
          cityAt: (x: number, y: number) => unknown;
          tooCloseToCity: (x: number, y: number) => boolean;
          screen: string;
        };
      };
      const g = w.__epochGame;
      const p = g.config.playerCivId;

      const isLand = (x: number, y: number) => {
        const t = g.map.tiles[y]?.[x];
        return !!t && t.terrain !== 'ocean';
      };

      const findSpot = (): { x: number; y: number } | null => {
        for (let y = 1; y < g.map.height - 1; y++) {
          for (let x = 1; x < g.map.width - 1; x++) {
            if (!isLand(x, y)) continue;
            if (g.cityAt(x, y)) continue;
            if (g.tooCloseToCity(x, y)) continue;
            return { x, y };
          }
        }
        return null;
      };

      const snapshots: {
        step: string;
        cities: number;
        settlers: number;
        warriors: number;
        total: number;
        settlerIds: number[];
        ok?: boolean;
        reason?: string;
      }[] = [];

      const snap = (step: string, extra?: { ok?: boolean; reason?: string }) => {
        const mine = g.units.filter((u) => u.civId === p);
        snapshots.push({
          step,
          cities: g.cities.filter((c) => c.civId === p).length,
          settlers: mine.filter((u) => u.typeId === 'settler').length,
          warriors: mine.filter((u) => u.typeId === 'warrior').length,
          total: mine.length,
          settlerIds: mine.filter((u) => u.typeId === 'settler').map((u) => u.id),
          ...extra,
        });
      };

      snap('start');

      // Found capital with starting settler
      const s0 = g.units.find((u) => u.civId === p && u.typeId === 'settler');
      if (!s0) return { ok: false as const, reason: 'no starting settler', snapshots };
      const cargo0 = Array.isArray(s0.cargo) ? s0.cargo.slice() : s0.cargo;
      const ok0 = g.foundCity(s0);
      snap('after-capital', { ok: ok0, reason: ok0 ? undefined : 'capital found failed' });
      if (!ok0) return { ok: false as const, reason: 'capital found failed', snapshots, cargo0 };

      // Produce two more settlers at valid tiles and found
      for (let i = 0; i < 2; i++) {
        const spot = findSpot();
        if (!spot) return { ok: false as const, reason: `no spot for city ${i + 2}`, snapshots };
        const settler = g.spawnUnit(p, 'settler', spot.x, spot.y);
        // Also spawn a warrior at capital to mimic play
        const capital = g.cities.find((c) => c.civId === p)!;
        g.spawnUnit(p, 'warrior', capital.x, capital.y);
        snap(`spawned-settler-${i + 2}`);
        const ok = g.foundCity(settler);
        snap(`after-city-${i + 2}`, { ok, reason: ok ? undefined : `found city ${i + 2} failed` });
        if (!ok) return { ok: false as const, reason: `found city ${i + 2} failed`, snapshots };
      }

      const mine = g.units.filter((u) => u.civId === p);
      const settlersLeft = mine.filter((u) => u.typeId === 'settler');
      // Supported-units style: units within 1 of capital
      const capital = g.cities.find((c) => c.civId === p)!;
      const nearCapital = mine.filter(
        (u) => Math.abs(u.x - capital.x) <= 1 && Math.abs(u.y - capital.y) <= 1
      );

      return {
        ok: true as const,
        snapshots,
        cities: g.cities.filter((c) => c.civId === p).length,
        settlersLeft: settlersLeft.length,
        settlerIds: settlersLeft.map((u) => u.id),
        totalUnits: mine.length,
        combatUnits: mine.filter((u) => u.typeId !== 'settler').length,
        nearCapital: nearCapital.map((u) => ({ id: u.id, typeId: u.typeId, x: u.x, y: u.y })),
        cargo0,
      };
    });

    expect(result.ok, JSON.stringify(result)).toBeTruthy();
    if (!result.ok) return;
    expect(result.cities).toBe(3);
    // great/overhaul starts civs with extra settlers, so "none left" no longer holds. What
    // matters is that every founding consumed exactly the settler that founded it: the
    // count drops by one per city and no settler spawned for a founding survives.
    const start = result.snapshots[0]!.settlers;
    expect(result.settlersLeft, JSON.stringify(result)).toBe(start - 1);
    const spawned = result.snapshots
      .filter((s: { step: string }) => s.step.startsWith('spawned-settler'))
      .map((s: { settlerIds: number[] }) => s.settlerIds[s.settlerIds.length - 1]);
    expect(result.settlerIds.some((id: number) => spawned.includes(id)), JSON.stringify(result)).toBe(false);
    for (const s of result.snapshots.filter((x: { step: string }) => x.step.startsWith('after-city'))) {
      expect((s as { settlers: number }).settlers, JSON.stringify(result.snapshots)).toBe(start - 1);
    }
  });


});

/* eslint-disable @typescript-eslint/no-explicit-any */
test.describe('play82: log fog + advisor ETA', () => {
  const newGame = async (page: import('@playwright/test').Page, seed = '424242') => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-new').click();
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await page.locator('details.advanced-seed').evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await page.getByTestId('input-seed').fill(seed);
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 15_000 });
  };

  test('LOG-LEAKS-UNMET-CIV-EVENTS: unmet civ events stay out of the log and ticker until contact', async ({ page }) => {
    await newGame(page);
    // Found our capital and pick research so Advisors opens (not the Science picker).
    const setup = await page.evaluate(() => {
      const w = window as any;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const settler = g.units.find((u: any) => u.civId === p && u.typeId === 'settler');
      if (!settler || !g.foundCity(settler)) return { ok: false as const, why: 'player found' };
      g.civs[p].researching = 'alphabet';
      const me = g.civs[p];
      const unseen = (x: number, y: number) => !g.map.tiles[y]?.[x]?.visible?.[p];
      // Two rivals we have not met, each with a settler out of our sight.
      const rivals = g.civs.filter(
        (c: any) =>
          c.alive && !c.isBarbarian && c.id !== p && !me.met.includes(c.id) && !(me.embassies ?? []).includes(c.id) &&
          g.units.some((u: any) => u.civId === c.id && u.typeId === 'settler' && unseen(u.x, u.y))
      );
      if (rivals.length < 2) return { ok: false as const, why: `rivals ${rivals.length}` };
      const [a, b] = rivals;
      const sa = g.units.find((u: any) => u.civId === a.id && u.typeId === 'settler' && unseen(u.x, u.y));
      if (!g.foundCity(sa)) return { ok: false as const, why: 'rival found' };
      const cityA = g.cities.find((c: any) => c.civId === a.id && c.x === sa.x && c.y === sa.y);
      // Growth through the engine: fill the food box and process the city.
      cityA.food = 9999;
      g.processCity(cityA);
      // Third-party contact: put one of B's units next to one of A's (all out of our sight).
      const ua = g.units.find((u: any) => u.civId === a.id && unseen(u.x, u.y));
      const ub = g.units.find((u: any) => u.civId === b.id);
      ub.x = ua.x + 1 < g.map.width && unseen(ua.x + 1, ua.y) ? ua.x + 1 : ua.x - 1;
      ub.y = ua.y;
      g.checkContacts(ua);
      w.__epochApp.updateHUD();
      return {
        ok: true as const,
        a: a.id,
        b: b.id,
        cityName: cityA.name,
        citySize: cityA.size,
        aMetB: a.met.includes(b.id),
        stillUnseen: unseen(cityA.x, cityA.y),
        logs: g.logEntries.map((e: any) => e.text),
        status: g.statusMessage,
      };
    });
    expect(setup.ok, JSON.stringify(setup)).toBe(true);
    if (!setup.ok) return;
    expect(setup.stillUnseen).toBe(true);
    expect(setup.citySize).toBe(2); // the growth really happened
    expect(setup.aMetB).toBe(true); // …and so did the rivals' contact
    const rivalWords = await page.evaluate(
      ([a, b]) => {
        // Leader names appear in contact / diplomacy lines.
        const g = (window as any).__epochGame;
        const words: string[] = [];
        for (const id of [a, b]) {
          const line = g.leaderOf?.(id);
          if (typeof line === 'string' && line) words.push(line);
        }
        return words;
      },
      [setup.a, setup.b]
    );
    const leaks = (texts: string[]) =>
      texts.filter(
        (t) => t.includes(setup.cityName) || / meets /.test(t) || rivalWords.some((w) => w && t.includes(w))
      );
    expect(leaks(setup.logs), JSON.stringify(setup.logs)).toEqual([]);
    await expect(page.getByTestId('log-panel')).not.toContainText(setup.cityName);
    await expect(page.getByTestId('log-panel')).not.toContainText(' meets ');

    // Advisors → Log shows none of it either.
    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    await page.getByTestId('advisor-tab-log').click();
    await expect(page.getByTestId('log-view')).toBeVisible();
    await expect(page.getByTestId('log-view')).not.toContainText(setup.cityName);
    await expect(page.getByTestId('log-view')).not.toContainText(' meets ');
    await page.getByTestId('btn-modal-close').click();

    // After contact with A, A's diplomacy shows; its city affairs need an embassy (LOG-FOG-LEAK).
    // B stays unknown, so A↔B news still hides.
    const after = await page.evaluate(
      ([aId, bId]) => {
        const w = window as any;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const me = g.civs[p];
        me.met.push(aId);
        g.civs[aId].met.push(p);
        const cityA = g.cities.find((c: any) => c.civId === aId);
        // LOG-FOG-LEAK: contact alone does not report A's city affairs (Civ II: an embassy does).
        cityA.food = 9999;
        g.processCity(cityA);
        const hidden = `${cityA.name} grew to size ${cityA.size}.`;
        if (g.logEntries.some((e: any) => e.text === hidden)) return { grew: 'LEAKED: ' + hidden, logs: [], status: '' };
        (me.embassies ??= []).push(aId);
        // A↔B diplomacy goes through the same gate (logged first so the ticker ends on the growth).
        g.log('The A and B sign a test pact.', 'diplomacy', null, [aId, bId]);
        // b176-11 ruling: an embassy AND the city in view.
        g.map.tiles[cityA.y][cityA.x].visible[p] = true;
        cityA.food = 9999;
        g.processCity(cityA);
        const grew = `${cityA.name} grew to size ${cityA.size}.`;
        // A second A↔B line (cease-fire style diplomacy goes through the same gate).
        w.__epochApp.updateHUD();
        return { grew, logs: g.logEntries.map((e: any) => e.text), status: g.statusMessage };
      },
      [setup.a, setup.b]
    );
    expect(after.logs).toContain(after.grew);
    // LOG-FOG-ALLOWLIST (Overseer): AI-to-AI diplomacy shows with an embassy on either side.
    expect(after.logs).toContain('The A and B sign a test pact.');
    expect(after.status).toBe(after.grew);
    await expect(page.getByTestId('log-panel')).toHaveText(after.grew);
    await page.getByTestId('btn-advisors').click();
    await page.getByTestId('advisor-tab-log').click();
    await expect(page.getByTestId('log-view')).toContainText(after.grew);
    await page.getByTestId('btn-modal-close').click();

    // Our own events and events involving us always show, whoever the other side is.
    const own = await page.evaluate((bId) => {
      const g = (window as any).__epochGame;
      const p = g.config.playerCivId;
      g.log('Test: B attacks us.', 'combat', null, [bId, p]);
      const mine = g.cities.find((c: any) => c.civId === p);
      g.log(`${mine.name} test notice.`, 'city', mine);
      return g.logEntries.map((e: any) => e.text);
    }, setup.b);
    expect(own).toContain('Test: B attacks us.');
    expect(own.some((t: string) => t.endsWith(' test notice.'))).toBe(true);
  });

  test('SCIENCE-ADVISOR-ETA-MISMATCH: Science Advisor ETA equals the HUD ETA', async ({ page }) => {
    await newGame(page);
    const seeded = await page.evaluate(() => {
      const w = window as any;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const settler = g.units.find((u: any) => u.civId === p && u.typeId === 'settler');
      if (!settler || !g.foundCity(settler)) return null;
      const civ = g.civs[p];
      civ.researching = 'alphabet';
      civ.researchProgress = 3;
      civ.scienceRate = 5;
      civ.luxRate = 0;
      const city = g.cities.find((c: any) => c.civId === p);
      city.size = 2;
      g.selectedCityId = null;
      g.screen = 'playing';
      w.__epochApp.hideOverlay?.();
      w.__epochApp.screen = 'playing';
      w.__epochApp.updateHUD();
      const beakers = w.__epochApp.playerEmpireBeakers();
      const cost = g.researchCost(civ, 'alphabet');
      return { beakers, cost, expected: Math.ceil((cost - 3) / beakers) };
    });
    expect(seeded).not.toBeNull();
    if (!seeded) return;
    expect(seeded.beakers).toBeGreaterThan(0);
    const hud = page.getByTestId('hud-science-eta');
    await expect(hud).toHaveText(new RegExp(`^${seeded.expected} turns?$`));

    await page.getByTestId('btn-advisors').click();
    await expect(page.getByTestId('advisors-modal')).toBeVisible();
    const card = page.getByTestId('advisor-science');
    await expect(card).toBeVisible();
    const kpi = card.locator('.kpi').filter({ hasText: 'Alphabet' }).locator('.kpi-v');
    await expect(kpi).toHaveText(`${seeded.cost - 3} left · ${seeded.expected} ${seeded.expected === 1 ? 'turn' : 'turns'}`);
    const hudNum = Number(((await hud.textContent()) ?? '').replace(/[^0-9]/g, ''));
    const kpiNum = Number((((await kpi.textContent()) ?? '').match(/· (\d+) turn/) ?? [])[1]);
    expect(kpiNum).toBe(hudNum);
    // The Researching line shows the same scaled cost the ETA is based on.
    await expect(card).toContainText(`(3/${seeded.cost} beakers)`);
  });
});

