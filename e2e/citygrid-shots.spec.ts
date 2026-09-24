import { test, expect } from '@playwright/test';
import { midGameCity } from './citygrid-fixture';

/**
 * City-screen work grid screenshots at 390×844 (DPR 2), 844×390 and 1280×800.
 * Opt-in (writes docs/citygrid/*): CITYGRID_SHOTS=1 CITYGRID_TAG=after npx playwright test citygrid-shots
 */

const OUT = 'docs/citygrid';
const TAG = process.env.CITYGRID_TAG ?? 'after';

const VPS = [
  { name: '390x844', width: 390, height: 844, touch: true, dpr: 2 },
  { name: '844x390', width: 844, height: 390, touch: true, dpr: 2 },
  { name: '1280x800', width: 1280, height: 800, touch: false, dpr: 1 },
];

test.describe('city grid screenshots', () => {
  test.skip(!process.env.CITYGRID_SHOTS, 'opt-in: CITYGRID_SHOTS=1');
  for (const vp of VPS) {
    test.describe(vp.name, () => {
      test.use({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.touch,
        isMobile: vp.touch,
        deviceScaleFactor: vp.dpr,
      });
      test(`city grid ${vp.name}`, async ({ page }) => {
        await midGameCity(page);
        await expect(page.getByTestId('city-radius-canvas')).toBeVisible();
        const grid = page.getByTestId('city-radius');
        await grid.scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${OUT}/${TAG}-${vp.name}.png` });
        // Preview an unworked tile (hover on desktop, first tap on touch)
        const idle = page.locator('.city-radius-iso .mini-cell.idle.clickable[data-dx="2"][data-dy="0"]');
        if (await idle.count()) {
          if (vp.touch) {
            const b = (await idle.boundingBox())!;
            await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
          } else await idle.hover();
          await page.waitForTimeout(300);
          await page.getByTestId('city-tile-detail').scrollIntoViewIfNeeded();
          await page.screenshot({ path: `${OUT}/${TAG}-${vp.name}-preview.png` });
        }
        const all = page.getByTestId('btn-show-all-yields');
        if (await all.count()) {
          await all.click();
          await grid.scrollIntoViewIfNeeded();
          await page.waitForTimeout(200);
          await page.screenshot({ path: `${OUT}/${TAG}-${vp.name}-showall.png` });
          await all.click();
        }
      });
    });
  }
});
