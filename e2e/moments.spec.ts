import { test, expect, type Page } from '@playwright/test';
import { hudItem } from './hud-helpers'; // design wave 2: file/audio actions live in the ☰ menu

/**
 * Presentation wave (DIRECTION.md §7, tasks 11/14/23/24/26/33/34/35): moments play after
 * End Turn and before the report, are skippable, batch, and respect Brief / Off / reduced
 * motion; the palace persists in saves; the High Council reads real state.
 *
 * Moments default to Off under automation (navigator.webdriver); these tests opt in with
 * `window.__epochMoments`.
 */

type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string; __epochMomentsLog?: string[] };

async function boot(page: Page, mode: 'full' | 'brief' | 'off' = 'full', keepIntro = false): Promise<void> {
  await page.addInitScript((m) => {
    (window as unknown as W).__epochMoments = m;
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  }, mode);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate((keep) => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    if (!keep) w.__epochApp.moments.reset();
  }, keepIntro);
}

/** Found the capital, set production, clear pickers: a quiet map ready for End Turn. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const a = w.__epochApp;
    const pid = g.config.playerCivId;
    if (!g.cities.some((c: any) => c.civId === pid)) {
      const s = g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler);
      g.foundCity(s);
    }
    for (const c of g.cities) if (c.civId === pid) c.production = 'warrior';
    const civ = g.playerCiv;
    if (!civ.researching) civ.researching = 'alphabet';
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

async function endTurn(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
}

test.describe('Moments', () => {
  test('off under automation by default: End Turn stays synchronous with no moment layer', async ({ page }) => {
    await boot(page, 'off');
    await settle(page);
    const t = await page.evaluate(() => {
      const w = window as unknown as W;
      const before = w.__epochGame.turn;
      w.__epochApp.doEndTurn();
      return { before, after: w.__epochGame.turn, layer: !!document.querySelector('[data-testid="moment-layer"]') };
    });
    expect(t.after).toBe(t.before + 1);
    expect(t.layer).toBe(false);
  });

  test('intro plays on a new game and Begin / Esc skips it', async ({ page }) => {
    await boot(page, 'full', true);
    await expect(page.getByTestId('moment-intro')).toBeVisible();
    await expect(page.getByTestId('moment-intro-civ')).toContainText('The ');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
    // The intro is recorded in the save state and does not replay.
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.presentation.introShown)).toBe(true);
  });

  test('turn transition: waiting, year ribbon, tech moment with an inline research choice, then the report', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      civ.researching = 'bronze_working';
      civ.researchGoal = null;
      civ.researchProgress = g.researchCost(civ, 'bronze_working') + 5;
    });
    await endTurn(page);
    await expect(page.getByTestId('year-ribbon')).toBeVisible();
    await expect(page.getByTestId('moment-tech')).toBeVisible();
    await expect(page.getByTestId('moment-tech-name')).toHaveText('Bronze Working');
    // The report waits until the moments are done.
    await expect(page.getByTestId('turn-report')).toBeHidden();
    const opt = page.locator('[data-testid^="moment-next-"]').nth(1);
    const pick = (await opt.getAttribute('data-testid'))!.replace('moment-next-', '');
    await opt.click();
    await expect(page.getByTestId('moment-research')).toContainText('Research ');
    await page.getByTestId('moment-research').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
    const st = await page.evaluate(() => ({ r: (window as unknown as W).__epochGame.playerCiv.researching, screen: (window as unknown as W).__epochApp.screen }));
    expect(st.r).toBe(pick);
    // No science picker: the moment made the choice.
    expect(st.screen).not.toBe('science-picker');
    await expect(page.getByTestId('science-picker')).toHaveCount(0);
    await expect(page.getByTestId('turn-report')).toBeVisible();
  });

  test('tech moment: "Tech tree" opens the full tree from the discovery card', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      civ.researching = 'bronze_working';
      civ.researchGoal = null;
      civ.researchProgress = g.researchCost(civ, 'bronze_working') + 5;
    });
    await endTurn(page);
    await expect(page.getByTestId('moment-tech')).toBeVisible();
    await page.getByTestId('moment-tech-tree').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    // Nothing else stacks over the tree while the player plans.
    await page.waitForTimeout(800);
    await expect(page.getByTestId('tech-modal')).toBeVisible();
    await expect(page.getByTestId('science-picker')).toHaveCount(0);
  });

  test('tech moment: tap jumps to the final state, a second tap advances; skipping leaves the picker as fallback', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      civ.researching = 'pottery';
      civ.researchGoal = null;
      civ.researchProgress = g.researchCost(civ, 'pottery') + 5;
    });
    await endTurn(page);
    const layer = page.getByTestId('moment-layer');
    await expect(page.getByTestId('moment-tech')).toBeVisible();
    // HISTORIANS-SWALLOWS-CLICK: a fresh card ignores presses on its body for a short grace.
    await page.waitForTimeout(650);
    await page.mouse.click(20, 400);
    await expect(layer).toHaveClass(/is-final/);
    await page.mouse.click(20, 400);
    await expect(layer).toHaveCount(0);
    // Research was not chosen in the moment, so the Science picker takes over.
    await expect(page.getByTestId('science-picker')).toBeVisible();
  });

  test('several discoveries in one turn batch into one card', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      // Learned mid-turn (trade, huts) plus one finished by End Turn.
      civ.techs.push('alphabet', 'masonry');
      civ.researching = 'pottery';
      civ.researchGoal = null;
      civ.researchProgress = g.researchCost(civ, 'pottery') + 5;
      const app = (window as unknown as W).__epochApp;
      // Re-snapshot as if alphabet and masonry arrived during this turn.
      const snap = app.moments.snapshot.bind(app.moments);
      app.moments.snapshot = () => {
        const s = snap();
        s.techs.delete('alphabet');
        s.techs.delete('masonry');
        app.moments.snapshot = snap;
        return s;
      };
    });
    await endTurn(page);
    await expect(page.getByTestId('moment-tech')).toBeVisible();
    await expect(page.getByTestId('moment-tech')).toContainText('3 advances discovered');
    const kinds = await page.evaluate(() => (window as unknown as W).__epochMomentsLog!.filter((k) => k === 'tech').length);
    expect(kinds).toBe(1);
    await page.getByTestId('moment-skip').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
  });

  test('wonder completion: full ceremony with the ledger; rival completions are brief and dismiss themselves', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId === pid);
      cap.production = 'colossus';
      cap.shields = g.prodCost('colossus');
      if (!g.playerCiv.techs.includes('bronze_working')) g.playerCiv.techs.push('bronze_working');
    });
    await endTurn(page);
    await expect(page.getByTestId('moment-wonder')).toBeVisible();
    await expect(page.getByTestId('moment-wonder-name')).toHaveText('Colossus of Dawn');
    await expect(page.getByTestId('moment-ledger')).toContainText('Wonders 1 /');
    await page.getByTestId('moment-continue').click();
    // A wonder is also a palace milestone: the reward follows once other dialogs close (b230 PALACE-INTERRUPTS); Later keeps it.
    await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
    await expect(page.getByTestId('moment-palace')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('palace-later').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);

    // A rival's wonder: brief sheet, auto-advances.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      if (!g.cities.some((c: any) => c.civId !== pid && !g.civs[c.civId]?.isBarbarian)) {
        const s = g.units.find((u: any) => u.civId !== pid && !g.civs[u.civId]?.isBarbarian && g.getUnitType(u.typeId).settler);
        g.foundCity(s);
      }
      void w.__epochApp.moments.demo('rival-wonder');
    });
    await expect(page.getByTestId('moment-rival-wonder')).toBeVisible();
    await expect(page.getByTestId('moment-layer')).toHaveClass(/is-brief/);
    await expect(page.getByTestId('moment-layer')).toHaveCount(0, { timeout: 6000 });
  });

  test('PRES-08: a rival (with an embassy) starting our wonder gets a notice once', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    const ok = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      if (!g.cities.some((c: any) => c.civId !== pid && !g.civs[c.civId]?.isBarbarian)) {
        const s = g.units.find((u: any) => u.civId !== pid && !g.civs[u.civId]?.isBarbarian && g.getUnitType(u.typeId).settler);
        if (s) g.foundCity(s);
      }
      const rival = g.cities.find((c: any) => c.civId !== pid && !g.civs[c.civId]?.isBarbarian);
      if (!rival) return false;
      const cap = g.cities.find((c: any) => c.civId === pid);
      cap.production = 'pyramids';
      cap.shields = 0;
      for (const civ of [g.playerCiv, g.civs[rival.civId]]) if (!civ.techs.includes('masonry')) civ.techs.push('masonry');
      g.playerCiv.embassies.push(rival.civId);
      rival.production = 'pyramids';
      return true;
    });
    test.skip(!ok, 'no rival city on this seed');
    // The check End Turn runs (the AI may switch production during its own turn).
    const first = await page.evaluate(() => {
      const m = (window as unknown as W).__epochApp.moments;
      const specs = m.rivalStarts();
      for (const sp of specs) m.enqueue(sp);
      void m.play();
      return specs.length;
    });
    expect(first).toBe(1);
    await expect(page.getByTestId('moment-rival-start-text')).toContainText('have begun Terraces of Toil');
    await page.getByTestId('moment-skip').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
    // Announced once only.
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.moments.rivalStarts().length)).toBe(0);
  });

  test('era change card plays on the first tech of a new era', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      for (const t of ['bronze_working', 'warrior_code']) if (!civ.techs.includes(t)) civ.techs.push(t);
      civ.researching = 'iron_working';
      civ.researchGoal = null;
      civ.researchProgress = g.researchCost(civ, 'iron_working') + 5;
    });
    await endTurn(page);
    await expect(page.getByTestId('moment-era-title')).toHaveText('The Classical Age');
    // Esc skips the era card; the tech card follows.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('moment-tech')).toBeVisible();
    await page.keyboard.press('Escape');
    // Entering an era is a palace milestone too (after other dialogs close, b230 PALACE-INTERRUPTS).
    await expect(async () => {
      await page.evaluate(() => { const a = (window as any).__epochApp; const c = a.game.playerCiv; if (!c.researching) c.researching = 'currency'; a.hideOverlay?.(); });
      await expect(page.getByTestId('moment-palace')).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
  });

  test('Brief mode: no stagger, the final state at once', async ({ page }) => {
    await boot(page, 'brief');
    await settle(page);
    await page.evaluate(() => void (window as unknown as W).__epochApp.moments.demo('era'));
    const layer = page.getByTestId('moment-layer');
    await expect(layer).toHaveClass(/is-brief/);
    await expect(layer).toHaveClass(/is-final/);
    await expect(layer).toHaveCount(0, { timeout: 5000 });
  });

  test('reduced motion: moments cross-fade with no rays', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => void (window as unknown as W).__epochApp.moments.demo('tech'));
    const layer = page.getByTestId('moment-layer');
    await expect(layer).toHaveClass(/is-reduced/);
    await expect(layer).toHaveClass(/is-final/);
    await expect(page.locator('.mo-rays')).toBeHidden();
  });

  test('city founded: a map beat with Rename, and the City window does not open', async ({ page }) => {
    await boot(page, 'full');
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const s = g.units.find((u: any) => u.civId === g.config.playerCivId && g.getUnitType(u.typeId).settler);
      g.playerCiv.researching = 'alphabet';
      g.selectedUnitId = s.id;
      w.__epochApp.updateHUD();
      w.__epochApp.runUnitAction('found');
    });
    await expect(page.getByTestId('beat-city-name')).toBeVisible();
    await expect(page.locator('[data-testid="overlay"] .city-modal')).toHaveCount(0);
    await page.getByTestId('beat-city-rename').click();
    await page.getByTestId('beat-city-rename-input').fill('Aurora');
    await page.getByTestId('beat-city-rename-ok').click();
    const name = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return g.cities.find((c: any) => c.civId === g.config.playerCivId).name;
    });
    expect(name).toBe('Aurora');
  });

  test('palace: a milestone grants an improvement, the choice persists through save and load', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      // Three cities: the first palace milestone.
      const cap = g.cities.find((c: any) => c.civId === pid);
      let made = 0;
      for (let dy = -6; dy <= 6 && made < 2; dy += 3) {
        for (let dx = -6; dx <= 6 && made < 2; dx += 3) {
          if (!dx && !dy) continue;
          const t = g.map.tiles[cap.y + dy]?.[cap.x + dx];
          if (!t || t.terrain === 'ocean' || g.cityAt(t.x, t.y) || g.tooCloseToCity(t.x, t.y)) continue;
          const c = g.spawnCity(pid, t.x, t.y);
          c.production = 'warrior';
          made++;
        }
      }
    });
    await endTurn(page);
    await expect(page.getByTestId('moment-palace')).toBeVisible();
    await page.getByTestId('palace-area-throne').click();
    await page.getByTestId('palace-build').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0, { timeout: 5000 });
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.presentation.palace.tiers.throne)).toBe(1);

    // Save, change the hall in memory, load: the saved choice comes back.
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      g.save();
      g.presentation.palace.tiers.throne = 0;
    });
    await (await hudItem(page, 'btn-load')).click();
    await page.getByTestId('load-confirm-yes').click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game loaded/i);
    const after = await page.evaluate(() => (window as unknown as W).__epochGame.presentation.palace);
    expect(after.tiers.throne).toBe(1);
    expect(after.granted).toContain('cities-3');

    // Kingdom ▸ View Throne Room (Shift+H) shows the hall.
    await page.locator('#game').focus();
    await page.keyboard.press('Shift+H');
    await expect(page.getByTestId('throne-room')).toBeVisible();
    await expect(page.getByTestId('palace-hall')).toBeVisible();
  });

  test('palace moment: Later keeps the point', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => void (window as unknown as W).__epochApp.moments.demo('palace'));
    await page.getByTestId('palace-later').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.presentation.palace.points)).toBe(1);
  });

  test('historians report every 50 turns', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => {
      (window as unknown as W).__epochGame.turn = 49;
    });
    await endTurn(page);
    await expect(page.getByTestId('moment-historians')).toBeVisible();
    await expect(page.getByTestId('historians-list').locator('li')).not.toHaveCount(0);
    await page.getByTestId('moment-continue').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.presentation.historiansTurn)).toBe(50);
  });

  test('High Council: five advisors, each with one line and a mood from real state', async ({ page }) => {
    await boot(page, 'off');
    await settle(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      g.playerCiv.researching = null;
    });
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('menu-council').click();
    await expect(page.getByTestId('high-council')).toBeVisible();
    for (const id of ['domestic', 'trade', 'science', 'military', 'foreign']) {
      await expect(page.getByTestId(`council-${id}`)).toBeVisible();
      await expect(page.getByTestId(`council-${id}`).locator('.council-line')).not.toBeEmpty();
    }
    // Research is idle: the Scholar is worried.
    await expect(page.getByTestId('council-science')).toHaveAttribute('data-mood', 'worried');
  });

  test('ADV-09: an urgent advisor volunteers advice once, and can be dismissed', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      g.turn = 12;
      const cap = g.cities.find((c: any) => c.civId === pid);
      // At war with an undefended capital: the Marshal speaks up.
      const rival = g.civs.find((c: any) => c && c.id !== pid && c.alive && c.inGame && !c.isBarbarian);
      if (!g.playerCiv.met.includes(rival.id)) g.playerCiv.met.push(rival.id);
      if (!g.playerCiv.atWar.includes(rival.id)) g.playerCiv.atWar.push(rival.id);
      if (!rival.atWar.includes(pid)) rival.atWar.push(pid);
      g.units = g.units.filter((u: any) => !(u.civId === pid && u.x === cap.x && u.y === cap.y));
    });
    await endTurn(page);
    await expect(page.getByTestId('advisor-popup')).toBeVisible({ timeout: 8000 });
    await page.getByTestId('advisor-popup-dismiss').click();
    await expect(page.getByTestId('advisor-popup')).toHaveCount(0);
  });

  test('Options: Moments Full / Brief / Off and Reduce motion persist', async ({ page }) => {
    await boot(page, 'off');
    await settle(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    await page.getByTestId('opt-moments-brief').click();
    await page.getByTestId('opt-motion-on').click();
    const st = await page.evaluate(() => ({ m: localStorage.getItem('epoch-ii-moments'), r: localStorage.getItem('epoch-ii-reduce-motion'), cls: document.documentElement.classList.contains('reduce-motion') }));
    expect(st).toEqual({ m: 'brief', r: 'on', cls: true });
  });

  test('Wonders Ledger and Historians screens open from the World menu', async ({ page }) => {
    await boot(page, 'off');
    await settle(page);
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('menu-ledger').click();
    await expect(page.getByTestId('wonders-ledger')).toBeVisible();
    expect(await page.locator('.ldg-card').count()).toBeGreaterThanOrEqual(28);
    await page.keyboard.press('Escape');
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('menu-historians').click();
    await expect(page.getByTestId('historians-report')).toBeVisible();
    await page.getByTestId('hist-tab-advanced').click();
    await expect(page.getByTestId('historians-report')).toContainText('Most Advanced');
  });
});
