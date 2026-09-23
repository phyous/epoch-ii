import { test, expect, type Page } from '@playwright/test';

/**
 * UI round 3 (phone-first): action bar that never overlaps, units-here sheet with
 * Move all, boarding by tap, tech tree sheet, odds card, production auto-choose,
 * terrain cache invalidation.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page, opts: { coach?: boolean } = {}) {
  await page.addInitScript((coach) => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    if (!coach) localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  }, !!opts.coach);
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

async function noHorizontalOverflow(page: Page, label: string) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  expect(m.sw, `horizontal overflow at ${label}`).toBeLessThanOrEqual(m.iw);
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

const PHONES = [
  { name: '360x740', width: 360, height: 740 },
  { name: '390x844', width: 390, height: 844 },
  { name: '844x390', width: 844, height: 390 },
];

for (const vp of PHONES) {
  test.describe(`ui3 phone ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test('action bar: no button overlaps another, for every unit type, in and out of a city', async ({ page }) => {
      await tiny(page);
      const report = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        const ids: string[] = app.allUnitTypeIds();
        const problems: string[] = [];
        let checked = 0;
        // Give the civ everything so tech-gated buttons appear (rail, farmland, fortress…).
        for (const t of ['pottery', 'masonry', 'construction', 'railroad', 'refrigeration', 'bronze_working']) {
          if (!g.playerCiv.techs.includes(t)) g.playerCiv.techs.push(t);
        }
        g.playerCiv.gold = 5000;
        const rect = (el: Element) => el.getBoundingClientRect();
        const spots: { x: number; y: number; where: string }[] = [
          { x: city.x, y: city.y, where: 'city' },
        ];
        // An open land tile two steps from the city.
        outer: for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const x = city.x + dx;
            const y = city.y + dy;
            const t = g.map.tiles[y]?.[x];
            if (!t || t.terrain === 'ocean' || g.cityAt(x, y) || Math.max(Math.abs(dx), Math.abs(dy)) < 2) continue;
            if (g.unitsAt(x, y).length) continue;
            spots.push({ x, y, where: 'field' });
            break outer;
          }
        }
        for (const id of ids) {
          for (const s of spots) {
            const u = g.spawnUnit(p, id, s.x, s.y);
            if (!u) continue;
            u.veteran = 1;
            for (const state of ['idle', 'armed-sheet']) {
              g.selectedUnitId = u.id;
              app.actionSheet = state === 'armed-sheet' ? 'more' : null;
              app.actionSheetUnit = u.id;
              app.updateHUD();
              const btns = [
                ...document.querySelectorAll(
                  '[data-testid="action-buttons"] > button, [data-testid="action-more-slot"] button, [data-testid="btn-endturn-bar"]'
                ),
              ].filter((b) => (b as HTMLElement).offsetParent !== null && rect(b).width > 0);
              const boxes = btns.map((b) => ({ id: (b as HTMLElement).dataset.testid ?? (b as HTMLElement).dataset.action, r: rect(b) }));
              for (let i = 0; i < boxes.length; i++) {
                const a = boxes[i]!.r;
                if (a.left < -0.5 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) {
                  problems.push(`${id}@${s.where}: ${boxes[i]!.id} off-screen`);
                }
                if (a.height < 44 || a.width < 44) problems.push(`${id}@${s.where}: ${boxes[i]!.id} too small ${a.width}x${a.height}`);
                for (let j = i + 1; j < boxes.length; j++) {
                  const b = boxes[j]!.r;
                  const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                  const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                  if (ix > 0.5 && iy > 0.5) problems.push(`${id}@${s.where}: ${boxes[i]!.id} overlaps ${boxes[j]!.id}`);
                }
              }
              if (!document.querySelector('[data-testid="btn-sheet-more"]')) problems.push(`${id}@${s.where}: no More button`);
              // The open More sheet must not cover the bar's buttons.
              const sheet = document.querySelector('[data-testid="action-sheet-more"]');
              if (sheet) {
                const sr = rect(sheet);
                for (const bx of boxes) {
                  const iy = Math.min(sr.bottom, bx.r.bottom) - Math.max(sr.top, bx.r.top);
                  if (iy > 0.5) problems.push(`${id}@${s.where}: More sheet covers ${bx.id}`);
                }
              }
              checked++;
            }
            g.units = g.units.filter((o: any) => o.id !== u.id);
          }
        }
        app.actionSheet = null;
        return { problems: [...new Set(problems)], checked, types: ids.length };
      });
      expect(report.types).toBeGreaterThan(20);
      expect(report.checked).toBeGreaterThan(40);
      expect(report.problems, report.problems.slice(0, 10).join('\n')).toEqual([]);
      await noHorizontalOverflow(page, 'action bar');
    });

    test('action bar: More is tappable and opens the sheet (settler in a city, 6 actions)', async ({ page }) => {
      await tiny(page);
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        const s = g.spawnUnit(p, 'settler', city.x, city.y);
        g.selectedUnitId = s.id;
        w.__epochApp.updateHUD();
      });
      const sel0 = await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId);
      await page.getByTestId('btn-sheet-more').tap();
      await expect(page.getByTestId('action-sheet-more')).toBeVisible();
      const sel1 = await page.evaluate(() => (window as unknown as W).__epochGame.selectedUnitId);
      expect(sel1).toBe(sel0);
      await expect(page.locator('[data-testid="action-sheet-more"] [data-action="disband"]')).toBeVisible();
    });
  });
}
