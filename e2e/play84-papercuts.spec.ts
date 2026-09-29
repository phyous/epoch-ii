import { test, expect, type Page } from '@playwright/test';

/**
 * QA play84 papercuts: singular "1 beaker/turn", log turn stamps match the HUD turn for an
 * End Turn discovery, the title Credits window is a real dialog that Esc closes, ETAs carry
 * no tiny "~", and a research pick made right as the picker opens always registers.
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page): Promise<void> {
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
    const g = w.__epochGame;
    const a = w.__epochApp;
    const pid = g.config.playerCivId;
    if (!g.cities.some((c: any) => c.civId === pid)) {
      const s = g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler);
      g.foundCity(s);
    }
    for (const c of g.cities) if (c.civId === pid) c.production = 'warrior';
    if (!g.playerCiv.researching) g.playerCiv.researching = 'alphabet';
    g.playerProductionIdleQueue = [];
    g.pendingPrompts = [];
    g.pendingDiplomacy = [];
    a.productionPickerGate = false;
    a.sciencePickerGate = false;
    a.hideOverlay();
    a.screen = 'playing';
    g.screen = 'playing';
    a.updateHUD();
  });
}

test.describe('play84 papercuts', () => {
  test('tech tree rates bar: "1 beaker/turn" (singular); ETAs have no "~"', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.playerEmpireBeakers = () => 1;
      a.showTech();
    });
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    await expect(page.getByTestId('tech-beakers')).toHaveText('1 beaker/turn');
    await expect(page.getByTestId('tech-current')).toContainText(/\d+ turns?\)/);
    await expect(page.getByTestId('tech-modal')).not.toContainText('~');
  });

  test('HUD research ETA reads "N turns" with no tilde', async ({ page }) => {
    await boot(page);
    const eta = page.getByTestId('hud-science-eta');
    await expect(eta).toHaveText(/^\d+ turns?$/);
    await expect(page.getByTestId('hud-science')).not.toContainText('~');
  });

  test('End Turn discovery: Log, turn report and HUD agree on the turn', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.researching = 'bronze_working';
      civ.researchGoal = null;
      civ.researchProgress = g.researchCost(civ, 'bronze_working') + 5;
      const before = g.turn as number;
      w.__epochApp.doEndTurn();
      const e = g.logEntries.find((x: any) => /discovered Bronze Working/.test(x.text));
      return { before, turn: g.turn as number, logTurn: e?.turn as number | undefined, text: e?.text as string | undefined };
    });
    expect(r.turn).toBe(r.before + 1);
    expect(r.text).toBeTruthy();
    expect(r.logTurn).toBe(r.turn);
    await expect(page.getByTestId('hud-turn')).toContainText(String(r.turn));
    await expect(page.getByTestId('turn-report')).toContainText(`Turn ${r.turn} report`);
    // Advisors → Log files the line under the same turn heading.
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.dismissSciencePickerGate();
      a.hideOverlay();
      a.screen = 'playing';
      (window as unknown as W).__epochGame.playerCiv.researching = 'alphabet';
      a.showAdvisors('log');
    });
    await expect(page.getByTestId('log-view')).toBeVisible();
    const head = await page.evaluate((text) => {
      const rows = [...document.querySelectorAll('[data-testid="log-view"] .log-list > li')];
      const i = rows.findIndex((li) => li.textContent?.includes(text));
      for (let j = i; j >= 0; j--) if (rows[j]!.classList.contains('log-turn-head')) return rows[j]!.textContent;
      return null;
    }, r.text!);
    expect(head).toBe(`Turn ${r.turn}`);
  });

  test('title Credits: role=dialog, labelled, takes focus, Esc closes and focus returns', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true })));
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    const opener = page.getByTestId('btn-credits');
    await opener.focus();
    await opener.click();
    const modal = page.getByTestId('credits-modal');
    await expect(modal).toBeVisible();
    const dlg = modal.locator('[role="dialog"]');
    await expect(dlg).toHaveAttribute('aria-modal', 'true');
    const labelled = await dlg.getAttribute('aria-labelledby');
    expect(labelled).toBeTruthy();
    await expect(page.locator(`#${labelled}`)).toHaveText('Credits');
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[data-testid="credits-modal"]'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    await expect(opener).toBeFocused();
    // Same for the other title windows: Options and Hall of Fame.
    for (const [btn, id] of [['btn-options', 'options-modal'], ['btn-hof', 'hof-modal']] as const) {
      await page.getByTestId(btn).click();
      const m = page.getByTestId(id);
      await expect(m).toBeVisible();
      const d = id === 'hof-modal' ? m : m.locator('[role="dialog"]');
      await expect(d).toHaveAttribute('role', 'dialog');
      await expect(d).toHaveAttribute('aria-modal', 'true');
      await page.keyboard.press('Escape');
      await expect(m).toHaveCount(0);
    }
  });

  test('research picker: a click right as it opens (even across a re-open) enables Begin', async ({ page }) => {
    await boot(page);
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const a = w.__epochApp;
        a.hideOverlay();
        a.screen = 'playing';
        a.dismissSciencePickerGate();
        w.__epochGame.playerCiv.researching = null;
        a.maybeShowSciencePicker();
      });
      const row = page.locator('.science-pick-row').first();
      const box = (await row.boundingBox())!;
      // Press, have the game ask for the picker again (first city's delayed picker, afterTurn),
      // then release: the pick must still land.
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.evaluate(() => (window as unknown as W).__epochApp.maybeShowSciencePicker());
      await page.mouse.up();
      await expect(page.getByTestId('science-begin')).toBeEnabled();
      await expect(row).toHaveClass(/selected/);
    }
    // Plain immediate click after opening.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const a = w.__epochApp;
      a.hideOverlay();
      a.screen = 'playing';
      a.dismissSciencePickerGate();
      w.__epochGame.playerCiv.researching = null;
      a.maybeShowSciencePicker();
    });
    await page.locator('.science-pick-row').nth(1).click();
    await expect(page.getByTestId('science-begin')).toBeEnabled();
    await page.getByTestId('science-begin').click();
    await expect(page.getByTestId('science-picker')).toHaveCount(0);
  });
});
