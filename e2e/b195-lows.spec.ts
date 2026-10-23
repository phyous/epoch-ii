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
