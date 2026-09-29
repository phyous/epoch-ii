import { test, expect } from '@playwright/test';

/**
 * PEDIA-HP-SCALE-MISMATCH: the Civilopedia unit list printed HP at a tenth of the real
 * value ("Warrior … HP 1") while the detail panel and unit cards used the real pool (10).
 * One scale everywhere: the unit card's.
 */
type W = Window & { __epochGame: any; __epochApp: any };

test('PEDIA-HP-SCALE-MISMATCH: Pedia list HP = detail HP = unit card HP (Warrior, Settler)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    const a = w.__epochApp;
    a.sciencePickerGate = false;
    a.productionPickerGate = false;
    a.hideOverlay();
    a.screen = 'playing';
    w.__epochGame.screen = 'playing';
  });

  for (const [id, real] of [['warrior', 10], ['settler', 20]] as const) {
    // Unit card for a fresh unit of that type.
    const typeId = await page.evaluate((want) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const type = want;
      let u = g.units.find((x: any) => x.civId === pid && x.typeId === type);
      if (!u) {
        const any = g.units.find((x: any) => x.civId === pid);
        u = g.spawnUnit(pid, type, any.x, any.y);
      }
      u.hp = u.maxHp;
      g.selectedUnitId = u.id;
      g.selectedCityId = null;
      w.__epochApp.hideOverlay();
      w.__epochApp.screen = 'playing';
      g.screen = 'playing';
      w.__epochApp.updateHUD();
      return type as string;
    }, id);
    await expect(page.locator('[data-testid="hud-unit-card"] .uc-hp-num')).toHaveText(`${real}/${real}`);

    // Civilopedia: list row and detail panel.
    await page.evaluate((t) => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'units';
      a.pediaQuery = '';
      a.pediaSelectedId = t;
      a.showPedia();
    }, typeId);
    const row = page.getByTestId(`pedia-item-${typeId}`);
    await expect(row).toContainText(`HP ${real} ·`);
    await expect(page.getByTestId('pedia-detail-lines')).toContainText(`Hit points ${real} ·`);
    await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay());
  }
});
