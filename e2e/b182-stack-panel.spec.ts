import { test, expect } from '@playwright/test';

const quiet = () => {
  localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
  localStorage.setItem('epoch-ii-coach-dismissed', '1');
  localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  localStorage.setItem('epoch-ii-lp-hint', '9');
};

for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`STACK-PANEL-SHIFT ${vp.width}: entering a stacked city (Open City + "units here") moves no order under the pointer`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.addInitScript(quiet);
    await page.goto('/?scenario=arena');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    const row = () =>
      page.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll<HTMLElement>('[data-testid="action-buttons"] [data-action]')].map((e) => {
            const b = e.getBoundingClientRect();
            return [e.dataset.action!, [Math.round(b.x), Math.round(b.y), Math.round(b.width)]];
          })
        )
      );
    await page.evaluate(() => {
      const w = window as any;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      g.spawnUnit(p, 'warrior', c.x, c.y);
      const a = g.spawnUnit(p, 'warrior', c.x + 1, c.y);
      a.movesLeft = 2;
      g.selectedUnitId = a.id;
      w.__a = a.id;
      w.__c = [c.x, c.y];
      w.__epochApp.updateHUD();
    });
    const before = await row();
    expect(before.fortify).toBeTruthy();
    // The unit steps into its city: the panel gains the units-here list and Open City.
    await page.evaluate(() => {
      const w = window as any;
      const g = w.__epochGame;
      const a = g.units.find((u: any) => u.id === w.__a);
      g.tryMoveOrAttack(a, w.__c[0], w.__c[1]);
      g.selectedUnitId = a.id;
      w.__epochApp.updateHUD();
    });
    await expect(page.getByTestId('unit-stack')).toBeVisible();
    const after = await row();
    expect(after['view-city']).toBeTruthy();
    for (const k of Object.keys(before)) expect(after[k], k).toEqual(before[k]);
    // A click where Fortify was still fortifies (it used to open the city).
    const [x, y, w] = before.fortify!;
    await page.mouse.click(x + w / 2, y + 20);
    const r = await page.evaluate(() => {
      const w = window as any;
      const u = w.__epochGame.units.find((o: any) => o.id === w.__a);
      return { fort: u.orders === 'fortify' || u.fortified, city: w.__epochApp.screen };
    });
    expect(r).toEqual({ fort: true, city: 'playing' });
  });
}

test('TECH-PEEK-CLIPPED 390: the tech sheet peek shows "Building: Marketplace" whole, also while researching', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(quiet);
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  for (const researching of [null, 'currency']) {
    await page.evaluate((res) => {
      const w = window as any;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.techs = civ.techs.filter((t: string) => !['currency', 'trade', 'construction'].includes(t));
      if (!civ.techs.includes('bronze_working')) civ.techs.push('bronze_working');
      civ.researching = res;
      w.__epochApp.techSelectedId = 'currency';
      w.__epochApp.showTech();
    }, researching);
    await page.waitForTimeout(400);
    const line = page.locator('[data-testid="tech-detail"] .tech-detail-blurb');
    await expect(line).toContainText('Building: Marketplace');
    const m = await page.evaluate(() => {
      const d = document.querySelector('[data-testid="tech-detail"]')!.getBoundingClientRect();
      const b = document.querySelector('[data-testid="tech-detail"] .tech-detail-blurb')!.getBoundingClientRect();
      return { top: b.top >= d.top, bottom: b.bottom <= d.bottom + 0.5, h: b.height > 0, inView: b.bottom <= innerHeight };
    });
    expect(m, String(researching)).toEqual({ top: true, bottom: true, h: true, inView: true });
  }
});
