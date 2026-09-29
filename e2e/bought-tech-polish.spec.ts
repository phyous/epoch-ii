import { test, expect, type Page } from '@playwright/test';

/**
 * QA on a8fc784: a bought advance is announced (toast / card) and reaches the turn report
 * without wiping research; phones show the Move all count; the city screen's right column
 * scrolls with the wheel; zero upkeep shows no "−0"; the tree header follows the science
 * slider; Load Game lists autosaves newest first; the Hall of Fame header fits a phone;
 * a Shift+P badge stays clear of its icon.
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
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
    if (!g.playerCiv.researching) g.playerCiv.researching = 'bronze_working';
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

/** A met rival that knows Masonry and Alphabet (we know neither) and will sell. */
async function stageSeller(page: Page, researching: string): Promise<number> {
  return page.evaluate((res) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const me = g.civs[p];
    const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian && c.inGame);
    if (!me.met.includes(ai.id)) me.met.push(ai.id);
    if (!ai.met.includes(p)) ai.met.push(p);
    me.gold = 300;
    ai.gold = 140;
    me.techs = me.techs.filter((t: string) => t !== 'masonry' && t !== 'alphabet');
    for (const t of ['masonry', 'alphabet']) if (!ai.techs.includes(t)) ai.techs.push(t);
    ai.attitudes[p] = 30;
    me.researching = res;
    me.researchProgress = 3;
    me.researchGoal = null;
    w.__epochApp.updateHUD();
    return ai.id as number;
  }, researching);
}

async function buyFromAudience(page: Page, rival: number, tech: string): Promise<void> {
  await page.evaluate((id) => (window as unknown as W).__epochApp.showDiploMeeting(id), rival);
  await page.getByTestId('dm-tab-knowledge').click();
  await page.getByTestId('dm-buy-tech').selectOption(tech);
  await page.getByTestId('dm-buy').click();
}

test.describe('bought tech + polish (desktop)', () => {
  test('buying an advance: toast over the Audience, research kept, a line in the next turn report', async ({ page }) => {
    await boot(page);
    const rival = await stageSeller(page, 'alphabet');
    await buyFromAudience(page, rival, 'masonry');
    const toast = page.getByTestId('ui-toast');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText(/New advance: Masonry \(bought from the /);
    // Visible above the Audience window (it used to render underneath it).
    const onTop = await page.evaluate(() => {
      const t = document.querySelector('[data-testid="ui-toast"]')!.getBoundingClientRect();
      const el = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
      const overlayZ = Number(getComputedStyle(document.querySelector('[data-testid="overlay"]')!).zIndex);
      const toastZ = Number(getComputedStyle(document.querySelector('[data-testid="ui-toast"]')!).zIndex);
      return { toastZ, overlayZ, onToast: !!el?.closest('[data-testid="ui-toast"]') || getComputedStyle(document.querySelector('[data-testid="ui-toast"]')!).pointerEvents === 'none' };
    });
    expect(onTop.toastZ).toBeGreaterThan(onTop.overlayZ);
    // NO-TOAST-DISCOVERY: the gain also lands in the notification stack.
    await expect(page.locator('[data-testid="notif"] .notif[aria-label^="New advance: Masonry (bought from the "]')).toHaveCount(1);
    const st = await page.evaluate(() => {
      const c = (window as unknown as W).__epochGame.playerCiv;
      return { r: c.researching, p: c.researchProgress, has: c.techs.includes('masonry') };
    });
    expect(st).toEqual({ r: 'alphabet', p: 3, has: true });
    await page.getByTestId('dm-close').click();
    await expect(page.getByTestId('science-picker')).toHaveCount(0);
    await expect(page.getByTestId('hud-science')).toContainText('Alphabet');
    const turn = await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.doEndTurn();
      return w.__epochGame.turn as number;
    });
    const report = page.getByTestId('turn-report');
    await expect(report).toContainText(`Turn ${turn} report`);
    await expect(report).toContainText(/buy Masonry from the /);
  });

  test('a researched advance lands in the notification stack too (NO-TOAST-DISCOVERY)', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const c = w.__epochGame.playerCiv;
      c.techs = c.techs.filter((t: string) => t !== 'pottery');
      c.researching = 'pottery';
      c.researchGoal = null;
      c.researchProgress = 9999;
      w.__epochApp.notifs?.clear();
      w.__epochApp.doEndTurn();
    });
    const pill = page.locator('[data-testid="notif"] .notif[aria-label="New advance: Pottery"]');
    await expect(pill).toHaveCount(1, { timeout: 15_000 });
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.techs.includes('pottery'))).toBe(true);
  });

  test('the end of anarchy says the new government took effect: stack and turn report', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const c = w.__epochGame.playerCiv;
      c.government = 'anarchy';
      c.pendingGovernment = 'monarchy';
      c.anarchyTurns = 1;
      c.anarchyOedo = undefined;
      w.__epochApp.notifs?.clear();
      w.__epochApp.doEndTurn();
    });
    await expect(page.locator('[data-testid="notif"] .notif[aria-label="Order restored: Monarchy takes effect"]')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId('turn-report')).toContainText(/now under Monarchy/);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.government)).toBe('monarchy');
  });

  test('buying the advance being researched asks for new research instead of silently clearing it', async ({ page }) => {
    await boot(page);
    const rival = await stageSeller(page, 'alphabet');
    await buyFromAudience(page, rival, 'alphabet');
    await expect(page.getByTestId('ui-toast')).toContainText(/New advance: Alphabet .*Choose new research\./);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.researching)).toBeNull();
    // Leaving the Audience opens the Science picker, as after a discovery.
    await page.getByTestId('dm-close').click();
    await expect(page.getByTestId('science-picker')).toBeVisible();
    await expect(page.getByTestId('science-picker')).toContainText('Alphabet');
  });

  test('buying the advance being researched with moments on: the discovery card, with the next pick', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __epochMoments: string }).__epochMoments = 'full';
    });
    await boot(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.moments.reset());
    const rival = await stageSeller(page, 'alphabet');
    await buyFromAudience(page, rival, 'alphabet');
    const card = page.getByTestId('moment-layer');
    await expect(card).toBeVisible();
    await expect(page.getByTestId('moment-tech-name')).toHaveText('Alphabet');
    await expect(card).toContainText(/bought from the /i);
    await page.getByTestId('moment-research').click();
    await expect(card).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.researching)).toBeTruthy();
    await expect(page.getByTestId('diplo-meeting')).toBeVisible();
  });

  test('city screen: the wheel over the queue and the catalogue scrolls the right column', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.size = 3;
      for (const b of ['granary', 'barracks', 'temple', 'walls']) if (!c.buildings.includes(b)) c.buildings.push(b);
      c.queue = ['settler', 'warrior', 'granary', 'temple', 'library'];
      w.__epochApp.openCityById(c.id);
    });
    const col = page.locator('[data-testid="city-modal"] .city-col-right');
    await expect(col).toBeVisible();
    const canScroll = await col.evaluate((el) => el.scrollHeight - el.clientHeight);
    test.skip(canScroll < 50, 'right column fits without scrolling at this size');
    for (const sel of ['.city-q-list .city-q-name', '.prod-list .prod-row']) {
      await col.evaluate((el) => (el.scrollTop = 0));
      const box = (await page.locator(`[data-testid="city-modal"] .city-col-right ${sel}`).first().boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 200);
      await expect.poll(() => col.evaluate((el) => el.scrollTop), { message: `wheel over ${sel}` }).toBeGreaterThan(50);
    }
  });

  test('zero building upkeep reads "0", never "−0" (advisors, trade, taxes)', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      for (const c of g.cities) if (c.civId === g.config.playerCivId) c.buildings = c.buildings.filter((b: string) => b === 'palace');
      (window as unknown as W).__epochApp.showAdvisors('overview');
    });
    const adv = page.getByTestId('advisors-modal');
    await expect(adv).toBeVisible();
    await expect(adv).toContainText('Building maint 0/turn');
    await expect(adv).not.toContainText('−0');
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('trade'));
    await expect(page.getByTestId('trade-upkeep')).toHaveText('0');
    await expect(page.getByTestId('advisors-modal')).not.toContainText(/−0(?!\d)/);
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.hideOverlay();
      a.screen = 'playing';
      a.showTaxRates();
    });
    await expect(page.getByTestId('tax-upkeep')).toHaveText('0 gold');
  });

  test('tech tree header follows the science slider (same beakers and ETA as the HUD)', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.playerCiv;
      c.researching = 'pottery';
      c.researchProgress = 0;
      c.scienceRate = 5;
      c.luxRate = 0;
      w.__epochApp.showTech();
    });
    const rates = page.getByTestId('tech-sum-rates');
    await expect(rates).toContainText('Sci 50%');
    const set = async (v: number) => {
      await page.getByTestId('sci-rate').evaluate((el, val) => {
        const i = el as HTMLInputElement;
        i.value = String(val);
        i.dispatchEvent(new Event('input', { bubbles: true }));
      }, v);
    };
    for (const v of [2, 6]) {
      await set(v);
      const want = await page.evaluate(() => {
        const w = window as unknown as W;
        const a = w.__epochApp;
        return { pct: w.__epochGame.playerCiv.scienceRate * 10, beakers: a.playerEmpireBeakers() as number };
      });
      await expect(rates).toContainText(`Sci ${want.pct}% · ${want.beakers}/turn`);
      const eta = (await page.getByTestId('hud-science-eta').textContent())!.trim();
      const m = /^(\d+) turns?$/.exec(eta);
      if (m) await expect(page.getByTestId('tech-sum-current')).toContainText(`Pottery · ${m[1]}t`);
    }
  });

  test('Load Game lists autosaves newest first, numbered in that order', async ({ page }) => {
    await boot(page);
    // Four autosaves rotate through three slots: slot order is then not time order.
    for (const turn of [27, 28, 29, 30]) {
      await page.evaluate((t) => {
        const g = (window as unknown as W).__epochGame;
        g.turn = t;
        g.autosave();
      }, turn);
      await page.waitForTimeout(15);
    }
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-title-load').click();
    const modal = page.getByTestId('saves-modal');
    await expect(modal).toBeVisible();
    const rows = await modal.locator('[data-testid^="save-row-epoch-ii-auto"]').evaluateAll((els) =>
      els.map((e) => ({ title: e.querySelector('.sv-eyebrow')?.textContent?.trim(), turn: Number(/Turn (\d+)/.exec(e.textContent ?? '')?.[1] ?? 0) }))
    );
    expect(rows.map((r) => r.turn)).toEqual([30, 29, 28]);
    expect(rows.map((r) => r.title)).toEqual(['Autosave 1', 'Autosave 2', 'Autosave 3']);
  });

  test('More: the Shift+P badge stays clear of the Pillage icon', async ({ page }) => {
    await boot(page);
    const ok = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      if (!city) return false;
      // Nothing to pillage here: the order sits (disabled) under More, with its Shift+P badge.
      const u = g.spawnUnit(p, 'warrior', city.x, city.y);
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      w.__epochApp.renderActionBar();
      return true;
    });
    expect(ok).toBe(true);
    await page.getByTestId('btn-sheet-more').click();
    const pil = page.locator('[data-testid="action-sheet-more"]:not([hidden]) [data-action="pillage"]');
    test.skip((await pil.count()) === 0, 'no pillage order on this tile');
    await expect(pil).toBeVisible();
    const r = await pil.evaluate((b) => {
      const k = b.querySelector('.act-key')!.getBoundingClientRect();
      const i = b.querySelector('.act-ico')!.getBoundingClientRect();
      const bb = b.getBoundingClientRect();
      const overlap = k.left < i.right && k.right > i.left && k.top < i.bottom && k.bottom > i.top;
      return { overlap, inside: k.right <= bb.right + 0.5 && k.top >= bb.top - 0.5, text: b.querySelector('.act-key')!.textContent, title: b.querySelector('.act-key')!.getAttribute('title') };
    });
    expect(r.text).toContain('⇧');
    expect(r.title).toBe('Shift+P');
    expect(r.overlap).toBe(false);
    expect(r.inside).toBe(true);
  });
});

test.describe('bought tech + polish (phone 390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('More ▸ Move all shows the stack count on a phone', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
      const ids = ['warrior', 'warrior', 'warrior'].map((t) => g.spawnUnit(p, t, city.x, city.y).id);
      g.selectedUnitId = ids[0];
      g.cameraX = city.x;
      g.cameraY = city.y;
      w.__epochApp.updateHUD();
      w.__epochApp.renderActionBar();
    });
    await page.getByTestId('btn-sheet-more').tap();
    const mv = page.locator('[data-testid="action-sheet-more"]:not([hidden]) [data-testid="btn-move-all"]');
    await expect(mv).toBeVisible();
    // innerText: only what is rendered (the desktop sub line is display:none on phones).
    expect((await mv.innerText()).replace(/\s+/g, ' ')).toContain('Move all ×3');
  });

  test('Hall of Fame: the title stays on one line and the subtitle is not cut', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true })));
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-hof').tap();
    await expect(page.getByTestId('hof-modal')).toBeVisible();
    const m = await page.evaluate(() => {
      const t = document.querySelector<HTMLElement>('.hof-win .win__title')!;
      const s = document.querySelector<HTMLElement>('.hof-win .win__meta')!;
      return { th: t.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(t).lineHeight), sw: s.scrollWidth, cw: s.clientWidth, text: s.textContent };
    });
    expect(m.th).toBeLessThan(m.lh * 1.5);
    expect(m.sw).toBeLessThanOrEqual(m.cw + 1);
    expect(m.text).toBe('top 5 by rating');
  });
});
