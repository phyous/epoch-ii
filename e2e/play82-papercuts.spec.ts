import { test, expect, type Page } from '@playwright/test';

/**
 * QA play82 papercuts (Low): HUD date behind the discovery card, rival-village wording,
 * "First contact" tutorial timing, singular/plural, City-screen specialist buttons with no
 * idle citizen, and select-then-Propose on the Envoys tab.
 */
type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string; __epochTutorial?: boolean };

async function boot(page: Page, opts: { moments?: 'full' | 'off'; tutorial?: boolean } = {}): Promise<void> {
  await page.addInitScript(
    ([m, tut]) => {
      const w = window as unknown as W;
      w.__epochMoments = m as string;
      w.__epochTutorial = !!tut;
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem(
        'epoch-ii-tips',
        JSON.stringify(tut ? { off: false, seen: ['found', 'research', 'move', 'explore', 'huts', 'city', 'endturn'] } : { off: true })
      );
    },
    [opts.moments ?? 'off', !!opts.tutorial] as const
  );
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    w.__epochApp.moments?.reset?.();
  });
}

/** Found the capital, pick production and research, clear pickers. Returns the city id. */
async function settle(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const a = w.__epochApp;
    const pid = g.config.playerCivId;
    let city = g.cities.find((c: any) => c.civId === pid);
    if (!city) {
      const s = g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler);
      g.foundCity(s);
      city = g.cities.find((c: any) => c.civId === pid);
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
    return city.id as number;
  });
}

test.describe('play82 papercuts', () => {
  test('pluralize: "1 turn", "Goto · 1 step", "0 idle · 1 specialist"', async ({ page }) => {
    await boot(page);
    const cityId = await settle(page);
    // HUD research ETA at one turn to go.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.researching = 'alphabet';
      civ.researchProgress = Math.max(0, g.researchCost(civ, 'alphabet') - 1);
      w.__epochApp.updateHUD();
    });
    await expect(page.getByTestId('hud-science-eta')).toHaveText('1 turn');
    // Goto with one step left (unit orders summary).
    const gotoText = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const u = g.units.find((x: any) => x.civId === pid && !g.getUnitType(x.typeId).settler) ?? g.units.find((x: any) => x.civId === pid);
      u.orders = 'goto';
      u.gotoPath = [{ x: u.x, y: u.y }];
      g.selectedUnitId = u.id;
      g.selectedCityId = null;
      w.__epochApp.updateHUD();
      return [...document.querySelectorAll('.act-sum-status')].map((e) => e.textContent ?? '');
    });
    expect(gotoText.some((t) => t.includes('Goto · 1 step'))).toBe(true);
    expect(gotoText.some((t) => /1 steps/.test(t))).toBe(false);
    // City screen: one entertainer, nobody idle.
    await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === id);
      city.size = 2;
      city.worked = city.worked.slice(0, 1);
      city.specialists = { entertainer: 1, taxman: 0, scientist: 0 };
      g.selectedUnitId = null;
      g.selectedCityId = id;
      w.__epochApp.showCity();
    }, cityId);
    await expect(page.getByTestId('specialist-idle')).toHaveText('0 idle · 1 specialist');
  });

  test('HUD shows the new date, turn and research while the discovery card is up', async ({ page }) => {
    await boot(page, { moments: 'full' });
    await settle(page);
    const before = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.researching = 'bronze_working';
      civ.researchGoal = null;
      civ.researchProgress = g.researchCost(civ, 'bronze_working') + 5;
      w.__epochApp.updateHUD();
      return {
        year: document.querySelector('[data-testid="hud-year"]')?.textContent ?? '',
        turn: g.turn as number,
        sci: document.querySelector('[data-testid="hud-science"]')?.textContent ?? '',
      };
    });
    expect(before.sci).toContain('Bronze Working');
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    await expect(page.getByTestId('moment-tech')).toBeVisible();
    const during = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      return {
        year: document.querySelector('[data-testid="hud-year"]')?.textContent ?? '',
        turnText: document.querySelector('[data-testid="hud-turn"]')?.textContent ?? '',
        turn: g.turn as number,
        sci: document.querySelector('[data-testid="hud-science"]')?.textContent ?? '',
        eta: document.querySelector('[data-testid="hud-science-eta"]')?.textContent ?? '',
      };
    });
    expect(during.turn).toBe(before.turn + 1);
    expect(during.year).not.toBe(before.year);
    expect(during.turnText).toContain(String(during.turn));
    // The finished advance and its "1 turn" are gone from the research well.
    expect(during.sci).not.toContain('Bronze Working');
    expect(during.eta).toBe('');
  });

  test('village wording: "joins them" for a rival, "joins us" for the player', async ({ page }) => {
    await boot(page);
    await settle(page);
    const msgs = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const rival = g.civs.find((c: any) => c.alive && !c.isBarbarian && c.id !== pid);
      // Meet them, so the village line is news we are allowed to see.
      if (!g.playerCiv.met.includes(rival.id)) g.playerCiv.met.push(rival.id);
      if (!rival.met.includes(pid)) rival.met.push(pid);
      const land = (x: number, y: number) => {
        const t = g.map.tiles[y]?.[x];
        return t && t.terrain !== 'ocean' && t.terrain !== 'deep_ocean' && !t.hut;
      };
      const farFromCities = (x: number, y: number) => !g.cities.some((c: any) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) <= 5);
      const empty = (x: number, y: number) => !g.units.some((u: any) => u.x === x && u.y === y);
      const spots: { sx: number; sy: number; tx: number; ty: number }[] = [];
      for (let y = 2; y < g.map.height - 2 && spots.length < 2; y++)
        for (let x = 2; x < g.map.width - 2 && spots.length < 2; x++) {
          if (!land(x, y) || !land(x + 1, y) || !farFromCities(x, y) || !empty(x, y) || !empty(x + 1, y)) continue;
          if (spots.some((s) => Math.abs(s.sx - x) < 10 && Math.abs(s.sy - y) < 10)) continue;
          spots.push({ sx: x, sy: y, tx: x + 1, ty: y });
        }
      if (spots.length < 2) return { err: 'no spots' };
      const out: string[] = [];
      // LOG-FOG-ALLOWLIST: a rival's village find is never shown, so read what was written.
      const made: any[] = [];
      const mk = g.makeLogEntry.bind(g);
      g.makeLogEntry = (...a: any[]) => { const e = mk(...a); made.push(e); return e; };
      const realNext = g.rng.next.bind(g.rng);
      for (const [i, civId] of [rival.id, pid].entries()) {
        const s = spots[i]!;
        const u = g.spawnUnit(civId, 'warrior', s.sx, s.sy);
        u.movesLeft = 3;
        g.map.tiles[s.ty][s.tx].hut = true;
        // Pin the village roll to "a friendly village joins" (weights: gold 30, tech 20,
        // mercenaries 18, city 8 …; no barbarians this early).
        g.rng.next = () => 70 / 87;
        try {
          g.moveUnit(u, s.tx, s.ty);
        } finally {
          g.rng.next = realNext;
        }
        const line = [...made].reverse().find((e: any) => /friendly village/.test(e.text));
        out.push(line?.text ?? '');
      }
      return { rival: out[0], mine: out[1] };
    });
    expect(msgs.err).toBeUndefined();
    expect(msgs.rival).toMatch(/^The \S+ found a friendly village that joins them as the city of /);
    expect(msgs.rival).not.toContain('joins us');
    expect(msgs.mine).toContain('Your explorers found a friendly village that joins us as the city of');
  });

  test('Envoys: clicking "Exchange embassies" selects it; the deal waits for Propose', async ({ page }) => {
    await boot(page);
    await settle(page);
    const rival = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!g.playerCiv.met.includes(ai.id)) g.playerCiv.met.push(ai.id);
      if (!ai.met.includes(p)) ai.met.push(p);
      ai.attitudes[p] = 30;
      w.__epochApp.showDiploMeeting(ai.id);
      return ai.id as number;
    });
    const embassies = () =>
      page.evaluate((id) => {
        const g = (window as unknown as W).__epochGame;
        return (g.playerCiv.embassies ?? []).includes(id) as boolean;
      }, rival);
    await expect(page.getByTestId('diplo-meeting')).toBeVisible();
    const speech = await page.getByTestId('dm-speech').textContent();
    await page.getByTestId('dm-tab-envoys').click();
    await page.getByTestId('dm-embassy').click();
    // Selected, not proposed.
    await expect(page.getByTestId('dm-embassy')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('dm-embassy')).toHaveClass(/is-suggested/);
    await expect(page.getByTestId('dm-primary')).toHaveText('Propose embassies');
    expect(await embassies()).toBe(false);
    await expect(page.getByTestId('dm-speech')).toHaveText(speech ?? '');
    // Picking another row moves the selection and the footer label.
    await page.getByTestId('dm-maps').click();
    await expect(page.getByTestId('dm-embassy')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('dm-primary')).toHaveText('Propose map exchange');
    await page.getByTestId('dm-embassy').click();
    await page.getByTestId('dm-primary').click();
    await expect(page.getByTestId('dm-speech')).toHaveClass(/au-speech--(yes|no)/);
    await expect(page.getByTestId('dm-speech')).toContainText(/envoys/i);
    expect(await embassies()).toBe(true);
  });

  test('City screen: Ent works with no idle citizen (takes the poorest worked tile)', async ({ page }) => {
    await boot(page);
    const cityId = await settle(page);
    const before = await page.evaluate((id) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === id);
      city.size = 3;
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      city.worked = [{ dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }];
      g.selectedCityId = id;
      w.__epochApp.showCity();
      return city.worked.length as number;
    }, cityId);
    expect(before).toBe(3);
    await expect(page.getByTestId('specialist-idle')).toContainText('0 idle');
    const ent = page.getByTestId('btn-add-entertainer');
    await expect(ent).toBeEnabled();
    await expect(ent).toHaveAttribute('title', /poorest worked tile/);
    // Size < 5: taxmen and scientists stay unavailable, with the reason.
    await expect(page.getByTestId('btn-add-taxman')).toBeDisabled();
    await expect(page.getByTestId('btn-add-taxman')).toHaveAttribute('title', /size 5/);
    await ent.click();
    const after = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const city = g.cities.find((c: any) => c.id === id);
      return { worked: city.worked.length as number, ent: city.specialists.entertainer as number, size: city.size as number };
    }, cityId);
    expect(after).toEqual({ worked: 2, ent: 1, size: 3 });
    await expect(page.getByTestId('specialist-idle')).toHaveText('0 idle · 1 specialist');
  });

  test('tutorial: "First contact" shows when you meet someone, ahead of a queued card', async ({ page }) => {
    await boot(page, { tutorial: true });
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const a = w.__epochApp;
      a.sciencePickerGate = false;
      a.productionPickerGate = false;
      a.hideOverlay();
      a.screen = 'playing';
      g.screen = 'playing';
      const s = g.units.find((u: any) => u.civId === g.config.playerCivId && g.getUnitType(u.typeId).settler);
      g.spawnCity(g.config.playerCivId, s.x, s.y, 1);
      a.updateHUD();
    });
    const card = page.getByTestId('tutorial-card');
    await expect(card).toHaveAttribute('data-tutorial', 'city', { timeout: 5000 });
    // Contact happens while the city card is still up: the contact card takes over at once.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const ai = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
      g.playerCiv.met.push(ai.id);
      w.__epochApp.updateHUD();
    });
    await expect(card).toHaveAttribute('data-tutorial', 'contact', { timeout: 5000 });
    await page.getByTestId('tutorial-ok').click();
    // The city card was not marked read: it comes back.
    await page.evaluate(() => (window as unknown as W).__epochApp.updateHUD());
    await expect(page.getByTestId('tutorial-card')).toHaveAttribute('data-tutorial', 'city', { timeout: 5000 });
  });
});
