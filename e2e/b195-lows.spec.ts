import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';

const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b182-3-end.export.json.gz', import.meta.url)));

async function importEnd(page: Page, w = 1280, h = 800): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => (window as any).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'b182-3-end.json', mimeType: 'application/json', buffer: SAVE });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction(() => (window as any).__epochGame?.turn === 80);
}

test.describe('b195 #159 follow-ups', () => {
  test('MAP-GHOST-COPY: panned across the seam and zoomed out, every city sits inside one centred world strip', async ({ page }) => {
    await importEnd(page);
    for (const [camX, camY, zoom] of [[23.25, 0, 0.7], [0.5, 12, 0.5], [31.5, 12, 0.35], [6.75, 23, 0.5]] as const) {
      const bad = await page.evaluate(([camX, camY, zoom]) => {
        const g = (window as any).__epochGame;
        const r = (window as any).__epochApp.renderer;
        const cx = r.viewW / 2;
        // One world width along a row is W tiles × TILE_W/2 px (TILE_W from a neighbouring tile).
        const a = r.tileToScreen(0, 0, 0, 0, zoom, 0, 0);
        const b = r.tileToScreen(1, 0, 0, 0, zoom, 0, 0);
        const half = (g.map.width * (b.x - a.x)) / 2 + 1;
        const out: string[] = [];
        for (const c of g.cities) {
          const s = r.tileToScreen(c.x, c.y, camX, camY, zoom, cx, r.viewH / 2 + 20);
          if (Math.abs(s.x - cx) > half) out.push(`${c.name}@${camX},${camY},${zoom}: ${Math.round(s.x - cx)} > ${Math.round(half)}`);
        }
        return out;
      }, [camX, camY, zoom]);
      expect(bad).toEqual([]);
    }
  });
});

test('ELIM-CONQUEST-WORDING: a 2-civ fall that is the rival\'s conquest says "The X conquered the world", no "Type: conquest"', async ({ page }) => {
  await importEnd(page);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
  const rid = await page.evaluate(() => {
    const g = (window as any).__epochGame;
    const rival = g.civs.find((c: any) => c && c.alive && c.id !== 0 && !c.isBarbarian && g.cities.some((x: any) => x.civId === c.id))!;
    const keep = new Set([0, rival.id]);
    for (const c of g.civs) if (c && !c.isBarbarian && !keep.has(c.id)) c.alive = false;
    g.cities = g.cities.filter((c: any) => keep.has(c.civId) || g.civs[c.civId]?.isBarbarian);
    g.units = g.units.filter((u: any) => keep.has(u.civId) || g.civs[u.civId]?.isBarbarian);
    const steps = g.endTurnSteps.bind(g);
    g.endTurnSteps = () => {
      const mine = g.cities.filter((x: any) => x.civId === 0);
      const u = g.spawnUnit(rival.id, 'horseman', mine[0].x, mine[0].y);
      for (const c of mine) g.captureCity(c, u);
      g.units = g.units.filter((x: any) => x.civId !== 0);
      steps();
    };
    return rival.id;
  });
  await page.evaluate(() => (window as any).__epochApp.doEndTurn());
  await expect(page.getByTestId('defeat-screen')).toBeVisible({ timeout: 20000 });
  const name = await page.evaluate((r) => (window as any).__epochGame.civs[r].name ?? null, rid);
  const res = page.getByTestId('eliminated-result');
  await expect(res).toContainText(/The \w+ conquered the world in /);
  if (name) await expect(res).toContainText(`The ${name} conquered the world`);
  await expect(res).not.toContainText('already decided');
  await expect(page.locator('.eg__hero')).not.toContainText('Type: conquest');
  await expect(page.getByTestId('end-meta')).toContainText('Conquest');
});

test('TOAST-OVER-REPORT-390: a toast does not cover the open turn report at 390×844', async ({ page }) => {
  await importEnd(page, 390, 844);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
  await page.evaluate(() => (window as any).__epochApp.doEndTurn());
  await expect(page.getByTestId('turn-report')).toBeVisible();
  for (const before of [false, true]) {
    if (before) {
      // Toast first, then the report opens under it.
      await page.evaluate(() => { const a = (window as any).__epochApp; a.hideTurnReport(); a.showToast('Game saved "b182-3-on159".', 8000); a.doEndTurn(); });
      await expect(page.getByTestId('turn-report')).toBeVisible();
    } else await page.evaluate(() => (window as any).__epochApp.showToast('Game saved "b182-3-on159".', 6000));
    if (!(await page.getByTestId('turn-report').isVisible())) continue;
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const a = document.querySelector('[data-testid="turn-report"]')!.getBoundingClientRect();
      const b = document.querySelector('[data-testid="ui-toast"]')!.getBoundingClientRect();
      return { rep: [a.top, a.bottom], toast: [b.top, b.bottom], hit: b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top };
    });
    expect(r, JSON.stringify(r)).toMatchObject({ hit: false });
  }
});

test('TIP-OVER-COACH-1024: a map tip does not cover the controls strip at 1024px', async ({ page }) => {
  await importEnd(page, 1024, 768);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
  const strip = page.getByTestId('coach-strip');
  const tip = page.locator('[data-testid="coach-mark"]:not(.hidden)');
  await expect(strip).toBeVisible();
  await expect(tip).toBeVisible({ timeout: 10_000 });
  const r = await page.evaluate(() => {
    const a = document.querySelector('[data-testid="coach-strip"]')!.getBoundingClientRect();
    const b = document.querySelector('[data-testid="coach-mark"]')!.getBoundingClientRect();
    return { strip: [a.left, a.top, a.right, a.bottom].map(Math.round), tip: [b.left, b.top, b.right, b.bottom].map(Math.round), hit: b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top };
  });
  expect(r, JSON.stringify(r)).toMatchObject({ hit: false });
});
