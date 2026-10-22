import { test, expect, type Page } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

/** STACK-ORDER-STABLE (QA on #142): picking a unit never reorders the stack list. */
async function tileClient(page: Page, x: number, y: number) {
  return page.evaluate(([tx, ty]) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const r = w.__epochApp.renderer;
    const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const rect = r.canvas.getBoundingClientRect();
    return { x: rect.left + s.x, y: rect.top + s.y };
  }, [x, y]);
}
const order = (page: Page) =>
  page.evaluate(() => {
    const box = [...document.querySelectorAll('[data-testid="units-here"], [data-testid="tile-info"]')].find((b) => !b.classList.contains('hidden') && b.querySelector('[data-testid="stack-pick-unit"]'));
    return [...(box?.querySelectorAll('[data-testid="stack-pick-unit"]') ?? [])].map((b) => (b as HTMLElement).dataset.tileUnit);
  });

for (const vp of [
  { name: 'desktop', width: 1280, height: 800, touch: false },
  { name: '390x844', width: 390, height: 844, touch: true },
]) {
  test.describe(`stack order (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch });
    test('selecting a unit and reopening the list keeps the same order and highlights the pick', async ({ page }) => {
      await tiny(page);
      const d = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const p = g.config.playerCivId;
        const city = g.cities.find((c: any) => c.civId === p);
        g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
        const ids = ['warrior', 'horseman', 'archer', 'spearman'].map((t) => g.spawnUnit(p, t, city.x, city.y).id);
        g.selectedUnitId = ids[0];
        g.cameraX = city.x; g.cameraY = city.y;
        w.__epochApp.updateHUD();
        w.__epochApp.renderer.render(g);
        return { cx: city.x, cy: city.y, ids };
      });
      const tap = async () => {
        const pt = await tileClient(page, d.cx, d.cy);
        if (vp.touch) await page.touchscreen.tap(pt.x, pt.y + 6);
        else await page.mouse.click(pt.x, pt.y + 6);
      };
      const sheet = page.locator('[data-testid="units-here"]:visible, [data-testid="tile-info"]:visible').first();
      await tap();
      await expect(sheet.getByTestId('stack-pick-unit')).toHaveCount(4);
      const first = await order(page);
      for (const pick of [2, 3, 1]) {
        await sheet.getByTestId('stack-pick-unit').nth(pick).click();
        const picked = first[pick];
        await expect.poll(() => page.evaluate(() => String((window as unknown as W).__epochGame.selectedUnitId))).toBe(picked);
        await page.waitForTimeout(450);
        await tap();
        await expect(sheet.getByTestId('stack-pick-unit')).toHaveCount(4);
        expect(await order(page)).toEqual(first);
        await expect(sheet.locator(`[data-testid="stack-pick-unit"][data-tile-unit="${picked}"]`)).toHaveClass(/current/);
      }
    });
  });
}

test.describe('stack order (unit panel, 1440)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('picking a unit in the unit panel list keeps the order; the pick is highlighted', async ({ page }) => {
    await tiny(page);
    const ids = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const s = g.units.find((u: any) => u.civId === pid);
      const out = [s.id, ...['warrior', 'archer', 'horseman'].map((t) => g.spawnUnit(pid, t, s.x, s.y).id)];
      g.selectedUnitId = out[0];
      w.__epochApp.updateHUD();
      return out;
    });
    const rows = page.locator('[data-testid="unit-panel"] [data-testid="unit-stack"] .unit-stack-row');
    const order = () => rows.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.unit));
    await expect(rows.first()).toBeVisible();
    const first = await order();
    expect(first.length).toBeGreaterThanOrEqual(4);
    for (const pick of [first[2]!, first[3]!, first[1]!]) {
      await page.getByTestId(`unit-stack-${pick}`).click();
      await expect.poll(() => page.evaluate(() => String((window as unknown as W).__epochGame.selectedUnitId))).toBe(pick);
      // Reopen: deselect, then select the picked unit again (the list is rebuilt).
      await page.evaluate((id) => {
        const w = window as unknown as W;
        w.__epochGame.selectedUnitId = null;
        w.__epochApp.updateHUD();
        w.__epochGame.selectedUnitId = Number(id);
        w.__epochApp.updateHUD();
      }, pick);
      await expect(rows.first()).toBeVisible();
      expect(await order()).toEqual(first);
      await expect(page.getByTestId(`unit-stack-${pick}`)).toHaveClass(/is-current/);
    }
    expect(ids.length).toBe(4);
  });
});
