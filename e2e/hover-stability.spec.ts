import { test, expect, type Page } from '@playwright/test';

// Hover must never move or resize anything (owner report 2026-09-27: the title Continue button
// and the tutorial card buttons changed size on hover, shaking the layout). Every visible
// control on each screen is hovered in turn; its layout box and its parent's must hold still.
test.describe('Hover stability (desktop)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.setTimeout(180_000);

  type Box = { w: number; h: number; pw: number; ph: number; px: number; py: number };
  const CONTROLS = 'button, [role="button"], [role="radio"], [role="tab"], a[href], .title-item, .tech-node, .prod-row, .pedia-item';

  async function sweep(page: Page, scope: string, label: string): Promise<string[]> {
    const count = await page.evaluate(
      ({ scope, sel }) => {
        document.querySelectorAll('[data-hover-probe]').forEach((e) => e.removeAttribute('data-hover-probe'));
        const root = document.querySelector(scope);
        if (!root) return 0;
        const els = [...root.querySelectorAll<HTMLElement>(sel)].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
        });
        els.forEach((e, i) => (e.dataset.hoverProbe = String(i)));
        return els.length;
      },
      { scope, sel: CONTROLS }
    );
    const probe = (i: number) =>
      page.evaluate((i) => {
        const e = document.querySelector<HTMLElement>(`[data-hover-probe="${i}"]`);
        if (!e) return null;
        const p = e.parentElement!.getBoundingClientRect();
        return { w: e.offsetWidth, h: e.offsetHeight, pw: p.width, ph: p.height, px: p.x, py: p.y } as Box;
      }, i);
    const bad: string[] = [];
    for (let i = 0; i < Math.min(count, 80); i++) {
      await page.mouse.move(2, innerHeightFallback);
      const before = await probe(i);
      const loc = page.locator(`[data-hover-probe="${i}"]`);
      const box = await loc.boundingBox();
      if (!before || !box) continue;
      // Hover the element's own centre only if it is really the topmost thing there.
      const topmost = await page.evaluate(
        ({ i, x, y }) => {
          const e = document.elementFromPoint(x, y);
          return !!e && !!e.closest(`[data-hover-probe="${i}"]`);
        },
        { i, x: box.x + box.width / 2, y: box.y + box.height / 2 }
      );
      if (!topmost) continue;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(160);
      const after = await probe(i);
      if (!after) continue;
      const moved = (Object.keys(before) as (keyof Box)[]).filter((k) => Math.abs(before[k] - after[k]) > 0.5);
      if (moved.length) {
        const name = ((await loc.innerText().catch(() => '')) || (await loc.getAttribute('aria-label')) || (await loc.getAttribute('data-testid')) || '?').replace(/\s+/g, ' ').slice(0, 40);
        bad.push(`${label}: "${name}" ${moved.map((k) => `${k} ${before[k].toFixed(1)}→${after[k].toFixed(1)}`).join(', ')}`);
      }
    }
    await page.mouse.move(2, innerHeightFallback);
    return bad;
  }
  const innerHeightFallback = 898;

  const app = (page: Page, fn: string) =>
    page.evaluate((fn) => {
      const a = (window as unknown as { __epochApp: Record<string, () => void> }).__epochApp;
      a[fn]!();
    }, fn);

  test('title, new game and in-game windows keep still under the pointer', async ({ page }) => {
    await page.addInitScript(() => {
      (window as Window & { __epochTutorial?: boolean }).__epochTutorial = true;
      try { localStorage.removeItem('epoch-ii-tutorial-seen'); } catch { /* */ }
    });
    await page.goto('/');
    await expect(page.getByTestId('btn-new')).toBeVisible();
    await page.waitForTimeout(600);
    const bad: string[] = [];
    bad.push(...(await sweep(page, '#app', 'title')));

    await page.getByTestId('btn-new').click();
    await page.waitForTimeout(500);
    bad.push(...(await sweep(page, '#app', 'new game')));
    await page.getByRole('button', { name: /Start/i }).last().click();
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);
    bad.push(...(await sweep(page, '.hud2', 'hud')));

    // Found a city so the tutorial card and city-bound windows have something to show.
    await page.getByTestId('btn-found').click();
    for (let i = 0; i < 4 && (await page.getByTestId('overlay').isVisible()); i++) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }
    await page.evaluate(() => (window as unknown as { __epochApp: { updateHUD(): void } }).__epochApp.updateHUD());
    const card = page.getByTestId('tutorial-card');
    if (await card.isVisible().catch(() => false)) {
      await page.waitForTimeout(400);
      bad.push(...(await sweep(page, '[data-testid="tutorial-card"]', 'tutorial card')));
    }

    for (const fn of ['showGameOptions', 'showCity', 'showTech', 'showTaxRates', 'showGov', 'showPedia', 'showDiplo', 'showScore', 'showSpaceship']) {
      await app(page, fn).catch(() => undefined);
      await page.waitForTimeout(450);
      if (await page.getByTestId('overlay').isVisible()) bad.push(...(await sweep(page, '[data-testid="overlay"]', fn)));
      for (let i = 0; i < 3 && (await page.getByTestId('overlay').isVisible()); i++) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
