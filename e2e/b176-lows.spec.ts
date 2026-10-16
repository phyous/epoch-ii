import { test, expect, type Page } from '@playwright/test';

/**
 * QA leads from prod game b176 (Babylon, T1–52):
 * - GOTO-REUSES-OLD-DEST: pressing Goto on a unit already on Goto (0/1 moves) left its old
 *   route and destination drawn while the new destination was being picked.
 * - TECH-PICKER-HIDES-SUGGESTED: after Alphabet the discovery card pre-selected Map Making and
 *   hid Code of Laws (the way to Monarchy) under "More…".
 * - VILLAGE-TECH-SCHOLARS-TEXT: an advance from village scrolls found during End Turn was
 *   announced as "Your scholars have discovered".
 * - HISTORIANS-GOLD-MISMATCH: the Historians' wealth ranking (new treasury) sat over a top bar
 *   still showing last turn's gold.
 */
type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string };

async function boot(page: Page, moments: 'full' | 'off' = 'off', newGame = false): Promise<void> {
  await page.addInitScript((m) => {
    (window as unknown as W).__epochMoments = m;
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  }, moments);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  if (newGame) {
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
      w.__epochApp.moments.reset();
      const g = w.__epochGame;
      const a = w.__epochApp;
      const pid = g.config.playerCivId;
      if (!g.cities.some((c: any) => c.civId === pid)) g.foundCity(g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler));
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
}

test.describe('b176 lows', () => {
  test('GOTO-REUSES-OLD-DEST: while a new destination is picked, the old route is not drawn; Cancel keeps the old order', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 835 });
    await boot(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      const u = g.spawnUnit(p, 'warrior', c.x, c.y);
      g.setGoto(u, u.x - 5, u.y + 1); // one step now, the rest on later turns
      g.selectedUnitId = u.id;
      w.__epochApp.renderActionBar();
      w.__epochApp.updateHUD();
      return u.id as number;
    });
    const drawn = () => page.evaluate((id) => ((window as unknown as W).__epochApp.renderer.lastGotoDrawn ?? []).includes(id), id);
    const unit = () => page.evaluate((id) => {
      const u = (window as unknown as W).__epochGame.units.find((v: any) => v.id === id);
      return { moves: u.movesLeft, orders: u.orders, goal: u.gotoPath?.[u.gotoPath.length - 1] ?? null };
    }, id);
    const before = await unit();
    expect(before).toMatchObject({ moves: 0, orders: 'goto' });
    await expect.poll(drawn).toBe(true);
    await page.locator('[data-action="goto"]:visible').first().click();
    await expect(page.getByTestId('goto-hint')).toContainText('tap / click a destination');
    await expect.poll(drawn).toBe(false);
    // Nothing moved and the order is untouched until a new destination is confirmed.
    expect(await unit()).toEqual(before);
    await page.getByTestId('btn-goto-cancel').click();
    await expect.poll(drawn).toBe(true);
    expect(await unit()).toEqual(before);
  });

  test('TECH-PICKER-HIDES-SUGGESTED: Code of Laws (the way to Monarchy) leads and is pre-selected; a research goal is never under More…', async ({ page }) => {
    await boot(page, 'full', true);
    const opts = async () => {
      await expect(page.getByTestId('moment-tech')).toBeVisible();
      return page.evaluate(() => ({
        shown: [...document.querySelectorAll('.mo-next > .mo-opt')].map((b) => (b as HTMLElement).dataset.tech),
        sel: (document.querySelector('.mo-next .mo-opt.is-sel') as HTMLElement | null)?.dataset.tech,
        text: (document.querySelector('.mo-next > .mo-opt') as HTMLElement | null)?.textContent?.replace(/\s+/g, ' ').trim(),
        cta: document.querySelector('[data-testid="moment-research"]')?.textContent?.trim(),
      }));
    };
    // QA T36: Babylon (Despotism) knows Ceremonial Burial, Horseback Riding, Bronze Working and just learned Alphabet.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const civ = w.__epochGame.playerCiv;
      civ.government = 'autocracy';
      civ.techs = ['ceremonial_burial', 'horseback_riding', 'bronze_working', 'alphabet'];
      civ.researching = null;
      civ.researchGoal = null;
      void w.__epochApp.moments.techGained(['alphabet'], 'Your scholars have discovered');
    });
    const a = await opts();
    expect(a.shown[0]).toBe('code_of_laws');
    expect(a.sel).toBe('code_of_laws');
    expect(a.text).toContain('Advised: leads to Monarchy');
    expect(a.cta).toBe('Research Code of Laws');
    await page.getByTestId('moment-research').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
    // T52: Code of Laws learned — Monarchy itself leads.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const civ = w.__epochGame.playerCiv;
      civ.techs.push('code_of_laws');
      civ.researching = null;
      void w.__epochApp.moments.techGained(['code_of_laws'], 'Your scholars have discovered');
    });
    const b = await opts();
    expect(b.shown[0]).toBe('monarchy');
    expect(b.sel).toBe('monarchy');
    await page.getByTestId('moment-research').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
    // A research goal's next step leads (Currency is not among the top-ranked picks).
    await page.evaluate(() => {
      const w = window as unknown as W;
      const civ = w.__epochGame.playerCiv;
      civ.techs.push('monarchy');
      civ.government = 'monarchy';
      civ.researching = null;
      civ.researchGoal = 'currency';
      void w.__epochApp.moments.techGained(['monarchy'], 'Your scholars have discovered');
    });
    const c = await opts();
    expect(c.shown[0]).toBe('currency');
    expect(c.sel).toBe('currency');
    expect(c.text).toContain('Your research goal');
  });

  test('VILLAGE-TECH-SCHOLARS-TEXT: village scrolls found during End Turn are the villagers\' secret, not the scholars\'', async ({ page }) => {
    await boot(page, 'full', true);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.researching = 'alphabet';
      civ.researchProgress = 0;
      // A unit on standing orders walks into a village during End Turn.
      const orig = g.endOfTurnHazards.bind(g);
      let done = false;
      g.endOfTurnHazards = (id: number) => {
        orig(id);
        if (done) return;
        done = true;
        g.gainTech(civ, 'pottery', 'village');
      };
      w.__epochApp.doEndTurn();
    });
    await expect(page.getByTestId('moment-tech')).toBeVisible();
    await expect(page.getByTestId('moment-tech-name')).toHaveText('Pottery');
    await expect(page.locator('.mo-tech-head .mo-eyebrow')).toHaveText('The villagers share the secret of');
  });

  test('HISTORIANS-GOLD-MISMATCH: the top bar shows the new treasury behind the Historians\' wealth ranking', async ({ page }) => {
    await boot(page, 'full', true);
    const net = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.scienceRate = 0;
      civ.luxRate = 0;
      civ.gold = 75;
      g.turn = 49;
      w.__epochApp.updateHUD();
      return w.__epochApp.netGold().net as number;
    });
    expect(net).toBeGreaterThan(0);
    await expect(page.locator('.hud-gold-num')).toHaveText('75');
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    await expect(page.getByTestId('moment-historians')).toBeVisible();
    const row = await page.locator('.mo-hist-row.is-player .mo-hist-val').textContent();
    const gold = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.gold);
    expect(gold).toBeGreaterThan(75);
    expect(row).toBe(`${gold} gold`);
    await expect(page.locator('.hud-gold-num')).toHaveText(String(gold));
  });
});
