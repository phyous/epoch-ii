import { test, expect, type Page } from '@playwright/test';

/**
 * QA on 7fb801d: buying the advance being researched in a loaded game threw inside gainTech
 * (per-session queues were never initialised on load) and left the offer live; a moved-into
 * unexplored tile dot was a dead click; the Knowledge tab's "nothing to trade" lines were
 * swapped; the tech detail progress row kept a stale ETA when the science slider moved.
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


/** Save and reload the running game (the per-session fields of a loaded game). */
async function saveAndReload(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochGame.saveToSlot('epoch-ii-save-reload-test');
    w.__epochApp.loadFromSlot('epoch-ii-save-reload-test');
    const a = w.__epochApp;
    const g = w.__epochGame;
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

async function tileClient(page: Page, x: number, y: number) {
  return page.evaluate(
    ([tx, ty]) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const r = w.__epochApp.renderer;
      const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
      const rect = r.canvas.getBoundingClientRect();
      return { x: rect.left + s.x, y: rect.top + s.y };
    },
    [x, y]
  );
}

test.describe('buy current research + follow-ups (desktop)', () => {
  test('a loaded game has every per-session field a new game has', async ({ page }) => {
    await boot(page);
    const missing = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.saveToSlot('epoch-ii-save-fields-test');
      const l = g.constructor.tryLoad('epoch-ii-save-fields-test');
      // Test-harness wrappers (__*) are not game state.
      return Object.keys(g).filter((k) => !k.startsWith('__') && !(k in l));
    });
    expect(missing).toEqual([]);
  });

  test('buying the advance being researched (loaded game): no error, told, picker, one charge, no penalty, next report', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await boot(page);
    await saveAndReload(page);
    const rival = await stageSeller(page, 'alphabet');
    const before = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      return { gold: g.playerCiv.gold as number, att: g.civs[id].attitudes[g.config.playerCivId] as number };
    }, rival);
    await page.evaluate((id) => (window as unknown as W).__epochApp.showDiploMeeting(id), rival);
    await page.getByTestId('dm-tab-knowledge').click();
    await page.getByTestId('dm-buy-tech').selectOption('alphabet');
    const buy = page.getByTestId('dm-buy');
    // A double click sends one offer.
    await buy.dblclick();
    await expect(page.getByTestId('dm-speech')).toContainText('Agreed');
    await expect(page.getByTestId('ui-toast')).toContainText(/New advance: Alphabet .*Choose new research\./);
    // The deal is done: Alphabet is no longer on offer.
    await expect(page.locator('[data-testid="dm-buy-tech"] option[value="alphabet"]')).toHaveCount(0);
    const after = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      return { gold: g.playerCiv.gold as number, att: g.civs[id].attitudes[g.config.playerCivId] as number, has: g.playerCiv.techs.includes('alphabet'), r: g.playerCiv.researching };
    }, rival);
    const price = before.gold - after.gold;
    expect(price).toBeGreaterThan(0);
    expect(after.has).toBe(true);
    expect(after.r).toBeNull();
    // Only the buy's goodwill (+4), no "Bad memories" for a second, moot offer.
    expect(after.att).toBeGreaterThanOrEqual(before.att);
    await page.getByTestId('dm-close').click();
    await expect(page.getByTestId('science-picker')).toBeVisible();
    await page.locator('[data-testid="science-picker"] [data-tech]').first().click();
    const turn = await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochApp.doEndTurn();
      return w.__epochGame.turn as number;
    });
    const report = page.getByTestId('turn-report');
    await expect(report).toContainText(`Turn ${turn} report`);
    await expect(report).toContainText(/buy Alphabet from the /);
    // One deal, one charge: a single purchase line in the log.
    const buys = await page.evaluate(() => (window as unknown as W).__epochGame.logEntries.filter((e: any) => /buy Alphabet from the /.test(e.text)).length);
    expect(buys).toBe(1);
    expect(errors).toEqual([]);
  });

  test('an offer that cannot happen (tech known, gold short) is declined without a penalty', async ({ page }) => {
    await boot(page);
    const rival = await stageSeller(page, 'pottery');
    const r = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const att0 = g.civs[id].attitudes[p];
      g.playerCiv.gold = 0;
      const a = g.playerPropose(id, { kind: 'buy-tech', take: 'masonry', gold: 20 });
      g.playerCiv.techs.push('masonry');
      g.playerCiv.gold = 300;
      const b = g.playerPropose(id, { kind: 'buy-tech', take: 'masonry', gold: 20 });
      return { a: a.accepted, b: b.accepted, att0, att1: g.civs[id].attitudes[p] };
    }, rival);
    expect(r.a).toBe(false);
    expect(r.b).toBe(false);
    expect(r.att1).toBe(r.att0);
  });

  test('Knowledge tab: "nothing to buy / nothing to sell" match the offers', async ({ page }) => {
    await boot(page);
    const rival = await stageSeller(page, 'pottery');
    // They know Masonry and Alphabet, which we lack; we know nothing they lack.
    await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const ai = g.civs[id];
      for (const t of g.playerCiv.techs) if (!ai.techs.includes(t)) ai.techs.push(t);
      (window as unknown as W).__epochApp.showDiploMeeting(id);
    }, rival);
    await page.getByTestId('dm-tab-knowledge').click();
    const panel = page.locator('[data-panel="knowledge"]');
    await expect(page.getByTestId('dm-buy-tech')).toBeVisible();
    await expect(panel).toContainText('We know nothing they lack: nothing to sell.');
    await expect(panel).not.toContainText('They know nothing we lack');
    // The other way round: we know Masonry and Alphabet too, they lack something of ours.
    await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const me = g.playerCiv;
      const ai = g.civs[id];
      for (const t of ai.techs) if (!me.techs.includes(t)) me.techs.push(t);
      ai.techs = ai.techs.filter((t: string) => t !== 'alphabet');
      (window as unknown as W).__epochApp.showDiploMeeting(id);
    }, rival);
    await page.getByTestId('dm-tab-knowledge').click();
    await expect(page.getByTestId('dm-sell-tech')).toBeVisible();
    await expect(panel).toContainText('They know nothing we lack: nothing to buy.');
    await expect(panel).not.toContainText('We know nothing they lack');
  });

  test('tech tree detail: the progress row ETA follows the science slider (0% → ∞)', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const c = w.__epochGame.playerCiv;
      c.researching = 'pottery';
      c.researchProgress = 0;
      c.scienceRate = 5;
      c.luxRate = 0;
      w.__epochApp.techSelectedId = 'pottery';
      w.__epochApp.showTech();
    });
    const eta = page.getByTestId('tech-detail-prog-eta');
    await expect(eta).toHaveText(/^\d+ turns?$/);
    const set = async (v: number) => {
      await page.getByTestId('sci-rate').evaluate((el, val) => {
        const i = el as HTMLInputElement;
        i.value = String(val);
        i.dispatchEvent(new Event('input', { bubbles: true }));
      }, v);
    };
    await set(0);
    await expect(page.getByTestId('tech-sum-rates')).toContainText('0/turn');
    await expect(eta).toHaveText('∞ turns');
    await set(6);
    const hud = (await page.getByTestId('hud-science-eta').textContent())!.trim();
    const m = /^(\d+) turns?$/.exec(hud);
    if (m) await expect(eta).toHaveText(new RegExp(`^${m[1]} turns?$`));
    else await expect(eta).toHaveText(/^\d+ turns?$/);
  });

  test('a move dot on an unexplored sea tile two tiles out is a real move (click sails there)', async ({ page }) => {
    await boot(page);
    const spot = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const H = g.map.height;
      const Wd = g.map.width;
      for (let y = 3; y < H - 3; y++) {
        for (let x = 3; x < Wd - 3; x++) {
          if (g.map.tiles[y][x].terrain !== 'ocean') continue;
          if (g.unitsAt(x, y).length || g.cityAt(x, y)) continue;
          const u = g.spawnUnit(p, 'trireme', x, y);
          for (let yy = 0; yy < H; yy++) {
            for (let xx = 0; xx < Wd; xx++) {
              if (Math.max(Math.abs(xx - x), Math.abs(yy - y)) >= 2) {
                g.map.tiles[yy][xx].explored[p] = false;
                g.map.tiles[yy][xx].visible[p] = false;
              }
            }
          }
          const tgt = g
            .moveAttackHints(u)
            .move.find((h: any) => !g.map.tiles[h.y][h.x].explored[p] && Math.max(Math.abs(h.x - x), Math.abs(h.y - y)) === 2);
          if (!tgt) {
            g.units = g.units.filter((o: any) => o.id !== u.id);
            continue;
          }
          g.selectedUnitId = u.id;
          g.cameraX = x;
          g.cameraY = y;
          w.__epochApp.updateHUD();
          return { id: u.id, x: tgt.x, y: tgt.y };
        }
      }
      return null;
    });
    expect(spot).not.toBeNull();
    await page.waitForTimeout(100);
    const pt = await tileClient(page, spot!.x, spot!.y);
    await page.mouse.click(pt.x, pt.y);
    await expect
      .poll(() => page.evaluate((id) => {
        const u = (window as unknown as W).__epochGame.units.find((o: any) => o.id === id);
        return u ? `${u.x},${u.y}` : '';
      }, spot!.id))
      .toBe(`${spot!.x},${spot!.y}`);
  });
});
