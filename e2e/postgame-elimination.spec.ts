import { test, expect, type Page } from '@playwright/test';

/**
 * POSTGAME-ELIMINATION-NO-SCREEN (QA on fa42eec): in a "Continue playing" game with a stored
 * result, losing the last city only showed the generic City Lost dialog and an "eliminated"
 * toast; the HUD stayed live and End Turn kept working for a dead civilization, because
 * evaluateVictory returned early once a victory was stored.
 *
 * Now one shared check (Game.checkPlayerElimination) notices the player's fall on every path,
 * the City Lost dialog says the city was the last one, and the defeat screen ("Eliminated")
 * follows it, keeping the stored result. End Turn is dead and a reload lands on the screen.
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function prime(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
}

async function boot(page: Page): Promise<void> {
  await prime(page);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

/**
 * Leave the player one city (no settlers) next to a rival warrior at war with them, and
 * optionally store a time victory for the rival and "Continue playing" (as QA's game).
 */
async function stage(page: Page, opts: { size?: number; victory?: boolean } = {}) {
  return page.evaluate(({ size, victory }) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const app = w.__epochApp;
    const pid = g.config.playerCivId;
    let keep = g.cities.find((c: any) => c.civId === pid);
    if (!keep) {
      const settler = g.units.find((u: any) => u.civId === pid && u.typeId === 'settler');
      g.foundCity(settler);
      keep = g.cities.find((c: any) => c.civId === pid);
    }
    g.cities = g.cities.filter((c: any) => c.civId !== pid || c === keep);
    g.units = g.units.filter((u: any) => !(u.civId === pid && u.typeId === 'settler'));
    keep.size = size;
    const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
    let ax = keep.x;
    let ay = keep.y;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const x = keep.x + dx;
      const y = keep.y + dy;
      const t = g.map.tiles[y]?.[x];
      if (!t || t.terrain === 'ocean') continue;
      if (g.cities.some((c: any) => c.x === x && c.y === y)) continue;
      ax = x;
      ay = y;
      break;
    }
    const attacker = g.spawnUnit(rival.id, 'warrior', ax, ay);
    if (!g.civs[rival.id].atWar.includes(pid)) g.civs[rival.id].atWar.push(pid);
    if (!g.civs[pid].atWar.includes(rival.id)) g.civs[pid].atWar.push(rival.id);
    if (victory) {
      g.victory = {
        type: 'score',
        winnerCivId: rival.id,
        message: `Time has run out. The ${rival.name ?? 'rivals'} lead history.`,
      };
      g.continuePlaying();
      app.hideOverlay();
      app.screen = 'playing';
      app.updateHUD();
    }
    return {
      pid,
      rivalId: rival.id,
      cityId: keep.id,
      cityName: keep.name as string,
      attackerId: attacker.id,
      turn: g.turn as number,
      finalYear: g.victory?.final?.year as number | undefined,
      finalTurn: g.victory?.final?.turn as number | undefined,
      finalScore: g.victory?.final?.score as number | undefined,
    };
  }, { size: opts.size ?? 3, victory: opts.victory ?? true });
}

/** Have the rival take the city during the AI phase of the next End Turn (as on QA's T1655). */
async function captureDuringEndTurn(page: Page, s: { pid: number; cityId: number; attackerId: number }) {
  await page.evaluate(({ pid, cityId, attackerId }) => {
    const g = (window as unknown as W).__epochGame;
    const orig = g.endOfTurnHazards.bind(g);
    let fired = false;
    g.endOfTurnHazards = (civId: number) => {
      if (!fired && civId !== pid) {
        fired = true;
        const city = g.cities.find((c: any) => c.id === cityId);
        const by = g.units.find((u: any) => u.id === attackerId);
        if (city && by) g.captureCity(city, by);
      }
      return orig(civId);
    };
  }, s);
}

const endTurnDisc = (page: Page) => page.getByTestId('btn-endturn');

test.describe('POSTGAME-ELIMINATION-NO-SCREEN', () => {
  test('last city lost after Continue playing: last-city dialog, then the Eliminated screen; End Turn is dead', async ({ page }) => {
    await boot(page);
    const s = await stage(page, { size: 3 });
    expect(s.finalYear).toBeDefined();
    await captureDuringEndTurn(page, s);
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurnNow());

    // 1. The City Lost dialog comes first and says it was the last city; no end screen under it.
    const alert = page.getByTestId('city-loss-alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(`${s.cityName} has fallen to the`);
    await expect(page.getByTestId('city-loss-last')).toHaveText(`${s.cityName} was your last city.`);
    await expect(alert).toContainText('your civilization has been eliminated');
    await expect(alert).not.toContainText('Units supported by a lost city are disbanded');
    await expect(page.getByTestId('defeat-screen')).toHaveCount(0);
    await expect(endTurnDisc(page)).toBeDisabled();

    // 2. Closing it brings up the defeat screen, Eliminated variant, keeping the stored result.
    await page.getByTestId('btn-loss-ok').click();
    const screen = page.getByTestId('defeat-screen');
    await expect(screen).toBeVisible();
    await expect(screen).toHaveAttribute('data-eliminated', '1');
    await expect(screen.locator('.eg__title')).toHaveText('Eliminated');
    await expect(page.getByTestId('victory-message')).toContainText('You have been eliminated.');
    await expect(page.getByTestId('victory-message')).toContainText(`${s.cityName}, your last city, fell to the`);
    const result = page.getByTestId('eliminated-result');
    await expect(result).toContainText('The game was already decided');
    await expect(result).toContainText('won a time victory in');
    await expect(result).toContainText(`(turn ${s.finalTurn})`);
    await expect(result).toContainText(`final score of ${s.finalScore} stand`);
    await expect(page.getByTestId('btn-continue-playing')).toHaveCount(0);
    await expect(page.getByTestId('btn-title')).toBeVisible();
    await expect(page.getByTestId('btn-play-again')).toBeVisible();
    await expect(page.getByTestId('endgame-orders')).toHaveText('Eliminated');

    // 3. The stored victory is untouched; no further turns run for the dead player.
    const after = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const turn = g.turn;
      const hist = g.scoreHistory.length;
      app.onEndTurnPressed(null, 'key');
      app.doEndTurnNow();
      g.endTurn();
      return {
        gameOver: g.gameOver,
        alive: g.playerCiv.alive,
        screen: g.screen,
        appScreen: app.screen,
        victory: { type: g.victory.type, winner: g.victory.winnerCivId },
        elim: g.playerEliminated,
        turnBefore: turn,
        turnAfter: g.turn,
        histSame: g.scoreHistory.length === hist,
        nextAction: app.nextAction().state,
      };
    });
    expect(after.gameOver).toBe(true);
    expect(after.alive).toBe(false);
    expect(after.screen).toBe('defeat');
    expect(after.appScreen).toBe('defeat');
    expect(after.victory).toEqual({ type: 'score', winner: s.rivalId });
    expect(after.elim).toMatchObject({ lastCity: s.cityName, byCivId: s.rivalId });
    expect(after.turnAfter).toBe(after.turnBefore);
    expect(after.histSame).toBe(true);
    expect(after.nextAction).toBe('over');
    await expect(endTurnDisc(page)).toBeDisabled();
    await expect(page.getByTestId('defeat-screen')).toBeVisible();
  });

  test('every elimination path reaches the same check (destroyed, revolt, lost last settler); AI falls do not', async ({ page }) => {
    await boot(page);
    const paths = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const snap = JSON.stringify(g.serialize());
      const out: Record<string, unknown> = {};
      const reset = () => {
        const d = JSON.parse(snap);
        for (const k of ['cities', 'units', 'civs', 'victory', 'continuedAfterVictory', 'playerEliminated', 'turn', 'year', 'scoreHistory', 'milestones'])
          (g as any)[k] = d[k];
        g.playerLastCityLost = null;
        g.playerCityLossAlerts = [];
        g.screen = 'playing';
      };
      const prep = (size: number) => {
        reset();
        const keep = g.cities.find((c: any) => c.civId === pid);
        g.cities = g.cities.filter((c: any) => c.civId !== pid || c === keep);
        g.units = g.units.filter((u: any) => !(u.civId === pid && u.typeId === 'settler'));
        keep.size = size;
        const rival = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian);
        g.victory = { type: 'score', winnerCivId: rival.id, message: 'Time has run out.' };
        g.continuePlaying();
        const t = g.map.tiles;
        let at = { x: keep.x, y: keep.y };
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const tt = t[keep.y + dy]?.[keep.x + dx];
          if (tt && tt.terrain !== 'ocean' && !g.cities.some((c: any) => c.x === keep.x + dx && c.y === keep.y + dy)) {
            at = { x: keep.x + dx, y: keep.y + dy };
            break;
          }
        }
        return { keep, rival, at };
      };
      const res = () => ({
        over: g.gameOver,
        screen: g.screen,
        alive: g.playerCiv.alive,
        elim: g.playerEliminated,
        last: g.playerLastCityLost?.name ?? null,
      });

      // Size-1 city destroyed on capture (destroyCity path).
      {
        const { keep, rival, at } = prep(1);
        g.captureCity(keep, g.spawnUnit(rival.id, 'warrior', at.x, at.y));
        out.destroyed = { ...res(), name: keep.name, gone: !g.cities.includes(keep) };
      }
      // Barbarians take the last city.
      {
        const { keep, at } = prep(3);
        const barb = g.civs.find((c: any) => c.isBarbarian);
        out.barbarians = { ...res(), name: keep.name, barb: !!barb };
        if (barb) {
          g.captureCity(keep, g.spawnUnit(barb.id, 'warrior', at.x, at.y));
          out.barbarians = { ...res(), name: keep.name, barb: true };
        }
      }
      // The last city revolts to a rival (revoltCity path).
      {
        const { keep, rival } = prep(3);
        const ok = g.revoltCity(keep, rival.id);
        out.revolt = { ...res(), ok, name: keep.name };
      }
      // No city left and the last settler is lost: noticed by checkAlive at End Turn.
      {
        const { keep } = prep(3);
        g.cities = g.cities.filter((c: any) => c !== keep);
        const before = res();
        g.endTurn();
        out.settler = { before, after: res() };
      }
      // A rival AI falls after the result is stored: unchanged (game goes on).
      {
        const { keep, rival } = prep(3);
        void keep;
        const rcities = g.cities.filter((c: any) => c.civId === rival.id);
        const myUnit = g.units.find((u: any) => u.civId === pid) ?? g.spawnUnit(pid, 'warrior', rcities[0].x, rcities[0].y);
        g.cities = g.cities.filter((c: any) => c.civId !== rival.id || c === rcities[0]);
        g.units = g.units.filter((u: any) => !(u.civId === rival.id && u.typeId === 'settler'));
        rcities[0].size = 3;
        g.captureCity(rcities[0], myUnit);
        out.ai = { ...res(), rivalAlive: g.civs[rival.id].alive, victoryKept: g.victory.winnerCivId === rival.id };
      }
      return out;
    });
    const fell = { over: true, screen: 'defeat', alive: false };
    const d = paths.destroyed as any;
    expect(d.gone).toBe(true);
    expect(d).toMatchObject({ ...fell, last: d.name });
    expect(d.elim).toMatchObject({ lastCity: d.name });
    expect(d.elim.byCivId).toBeUndefined();
    const b = paths.barbarians as any;
    expect(b.barb).toBe(true);
    expect(b).toMatchObject({ ...fell, last: b.name });
    const r = paths.revolt as any;
    expect(r).toMatchObject({ ok: true, ...fell, last: r.name });
    const st = paths.settler as any;
    expect(st.before.over).toBe(false);
    expect(st.after).toMatchObject(fell);
    expect(st.after.elim.lastCity).toBeUndefined();
    const ai = paths.ai as any;
    expect(ai).toMatchObject({ over: false, screen: 'playing', alive: true, elim: null, rivalAlive: false, victoryKept: true });
  });

  test('loading a save where the player already fell after playing on opens the Eliminated screen', async ({ page }) => {
    await boot(page);
    const s = await stage(page, { size: 3 });
    // A save as the old build wrote it: player dead, still "playing on", no elimination record.
    await page.evaluate(({ cityId, attackerId }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const city = g.cities.find((c: any) => c.id === cityId);
      const by = g.units.find((u: any) => u.id === attackerId);
      g.captureCity(city, by);
      g.playerEliminated = null;
      g.screen = 'playing';
      localStorage.clear();
      g.save();
    }, s);
    await page.goto('/');
    await page.getByTestId('btn-continue').click();
    const screen = page.getByTestId('defeat-screen');
    await expect(screen).toBeVisible();
    await expect(screen).toHaveAttribute('data-eliminated', '1');
    await expect(page.getByTestId('victory-message')).toContainText('You have been eliminated.');
    await expect(page.getByTestId('eliminated-result')).toContainText('won a time victory in');
    await expect(page.getByTestId('btn-continue-playing')).toHaveCount(0);
    await expect(endTurnDisc(page)).toBeDisabled();
    const st = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const t = g.turn;
      w.__epochApp.doEndTurnNow();
      return { over: g.gameOver, screen: w.__epochApp.screen, same: g.turn === t, cont: g.continuedAfterVictory };
    });
    expect(st).toEqual({ over: true, screen: 'defeat', same: true, cont: true });

    // Saved after the fix (record kept): same screen again.
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      localStorage.clear();
      g.save();
    });
    await page.goto('/');
    await page.getByTestId('btn-continue').click();
    await expect(page.getByTestId('defeat-screen')).toHaveAttribute('data-eliminated', '1');
  });

  test('before any result, losing the last city still ends in the normal Defeat screen', async ({ page }) => {
    await boot(page);
    const s = await stage(page, { size: 3, victory: false });
    await page.evaluate(({ cityId, attackerId }) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.captureCity(g.cities.find((c: any) => c.id === cityId), g.units.find((u: any) => u.id === attackerId));
      w.__epochApp.updateHUD();
    }, s);
    const screen = page.getByTestId('defeat-screen');
    await expect(screen).toBeVisible();
    await expect(screen).not.toHaveAttribute('data-eliminated', '1');
    await expect(screen.locator('.eg__title')).toHaveText('Defeat');
    await expect(page.getByTestId('eliminated-result')).toHaveCount(0);
    await expect(page.getByTestId('btn-continue-playing')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.playerEliminated ?? null)).toBeNull();
    // A fallen player cannot "play on" into a live HUD: Continue Playing lands on Eliminated.
    await page.getByTestId('btn-continue-playing').click();
    await expect(page.getByTestId('defeat-screen')).toHaveAttribute('data-eliminated', '1');
    await expect(page.getByTestId('btn-continue-playing')).toHaveCount(0);
    await expect(endTurnDisc(page)).toBeDisabled();
  });
});
