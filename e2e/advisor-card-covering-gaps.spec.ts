import { test, expect, type Page } from '@playwright/test';
import { TECHS } from '../src/game/types';

/**
 * QA on PR #104 (STEWARD-CARD-VANISHES follow-ups, /workspace/pr104/REPORT.md):
 *  1 WORLDEVENT-REPORT-HIDES-CARD — the End Turn "Climate Scientists' Report" is a
 *    `.confirm-layer`, which the card's screenCovered() did not know: the card showed under
 *    it, was recorded as seen at once, timed out unseen and its topic was snoozed 25 turns.
 *    A hidden tab kept the clock running too. Fix: one shared covered test (covered.ts) for
 *    the turn report and the card — confirm windows and a hidden tab included.
 *  2 The ☰ menu panel (desktop) and drawer (phone) now cover the card too.
 *  3 A card back from under a cover keeps the time it had left (at least 5 s), instead of
 *    a fresh 16 s every time.
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/**
 * One empty player city (no other player cities, no units nearby), Senate (no free units).
 * `shields`: work a forest (2 shields: a new unit is supportable) or ocean (0 shields: none is).
 * `techs`: the civ's advances ('all' = every advance). `away`: a unit the city supports, standing elsewhere.
 */
async function emptyCity(page: Page, o: { techs: string[] | 'all'; shields: boolean; away?: string }) {
  const techs = o.techs === 'all' ? TECHS.map((t) => t.id) : o.techs;
  return page.evaluate((o) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const civ = g.civs[pid];
    civ.government = 'senate';
    civ.anarchyTurns = 0;
    civ.atWar = [];
    civ.techs = [...o.techs];
    civ.researching = null;
    const city = g.cities.find((c: any) => c.civId === pid)!;
    g.cities = g.cities.filter((c: any) => c === city || c.civId !== pid);
    g.units = g.units.filter(
      (u: any) => u.homeCityId !== city.id && !(u.x === city.x && u.y === city.y) && Math.max(Math.abs(u.x - city.x), Math.abs(u.y - city.y)) > 3
    );
    Object.assign(g.map.tiles[city.y][city.x], { terrain: 'jungle', pollution: true, special: null, river: false, road: false, rail: false, improvement: null });
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = g.map.tiles[city.y + dy]?.[city.x + dx];
        if (t && (dx || dy)) Object.assign(t, { terrain: 'ocean', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
      }
    if (o.shields) Object.assign(g.map.tiles[city.y + 1][city.x - 1], { terrain: 'forest', pollution: false, special: null, river: false, improvement: null, road: false, rail: false });
    city.size = 1;
    city.food = 0;
    city.worked = [{ dx: -1, dy: 1 }];
    city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
    city.buildings = city.buildings.filter((b: string) => b === 'palace');
    city.production = 'coinage';
    city.shields = 0;
    city.celebrating = false;
    city.disorderTurns = 0;
    if (o.away) {
      // A land tile well away from the city (and from any enemy) for a unit the city supports.
      let spot: { x: number; y: number } | null = null;
      for (let r = 4; r < 12 && !spot; r++)
        for (let dy = -r; dy <= r && !spot; dy++)
          for (let dx = -r; dx <= r && !spot; dx++) {
            const x = city.x + dx;
            const y = city.y + dy;
            const t = g.map.tiles[y]?.[x];
            if (t && t.terrain !== 'ocean' && !g.cityAt(x, y) && !g.unitsAt(x, y).length) spot = { x, y };
          }
      const u = g.spawnUnit(pid, o.away, spot!.x, spot!.y);
      u.homeCityId = city.id;
    }
    return { id: city.id, name: city.name };
  }, { ...o, techs });
}

const card = (page: Page) => page.getByTestId('advisor-popup');

/** Empty city at war (urgent Marshal line), advice rate limits cleared, turn ≥ 5. */
async function urgentEmpty(page: Page) {
  const c = await emptyCity(page, { techs: ['bronze_working'], shields: true });
  const foe = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const pid = g.config.playerCivId;
    const foe = g.civs.find((x: any) => x && x.id !== pid && x.alive && !x.isBarbarian && x.inGame !== false).id;
    if (!g.playerCiv.met.includes(foe)) g.playerCiv.met.push(foe);
    g.playerCiv.atWar = [foe];
    if (!g.civs[foe].atWar.includes(pid)) g.civs[foe].atWar.push(pid);
    g.turn = Math.max(g.turn, 20);
    g.presentation.adviceOff = false;
    g.presentation.adviceTurn = -999;
    g.presentation.adviceTopics = {};
    return foe;
  });
  return { ...c, foe };
}

const volunteer = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as W & { __epochVolunteerAdvice: (a: any) => void };
    w.__epochVolunteerAdvice(w.__epochApp);
  });

const recorded = (page: Page, key: string) =>
  page.evaluate((k) => (window as unknown as W).__epochGame.presentation.adviceTopics[k] ?? null, key);

/** The Steward's urgent line: the city (size 3 on 2 food) runs out of food. */
async function starving(page: Page, cityId: number, size: number) {
  await page.evaluate(
    ({ cityId, size }) => {
      const city = (window as unknown as W).__epochGame.cities.find((x: any) => x.id === cityId);
      city.size = size;
      city.food = 0;
    },
    { cityId, size }
  );
}

/** An AI envoy's proposal (the diplomacy event dialog), as at End Turn. */
async function proposal(page: Page, foe: number, herald = false) {
  await page.evaluate(
    ({ foe, herald }) => {
      const w = window as unknown as W;
      if (herald) (w as any).__epochPres = true;
      w.__epochApp.debugDiploEvent('propose-alliance', foe);
    },
    { foe, herald }
  );
}

async function closeProposal(page: Page) {
  const modal = page.getByTestId('diplo-event-modal');
  await expect(modal).toBeVisible();
  await page.getByTestId('diplo-event-decline').click();
  const cont = page.getByTestId('diplo-event-continue');
  if (await cont.isVisible().catch(() => false)) await cont.click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('overlay')).toHaveClass(/hidden/);
}

/** The card is on screen right now (no auto-retry). */
const visibleNow = (page: Page) => card(page).isVisible();

const steward = async (page: Page) => {
  const c = await urgentEmpty(page);
  await starving(page, c.id, 3);
  return { ...c, key: `domestic:starve-${c.id}` };
};

async function worldEventReport(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochGame.pendingWorldEvent = { kind: 'warming', desert: 3, flooded: 1, nearPlayer: 0, polluted: 12 };
    w.__epochApp.showWorldEventCard();
  });
  await expect(page.getByTestId('world-event-card')).toBeVisible();
}

/** Emulate the tab being hidden / shown again (document.visibilityState + the event). */
async function setTabHidden(page: Page, hidden: boolean) {
  await page.evaluate((hidden) => {
    const w = window as any;
    if (!w.__visPatched) {
      w.__visPatched = true;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (w.__tabHidden ? 'hidden' : 'visible') });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!w.__tabHidden });
    }
    w.__tabHidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

test.describe('WORLDEVENT-REPORT-HIDES-CARD: confirm windows and a hidden tab cover the card', () => {
  test("End Turn order: the card picked under the Climate Scientists' Report waits, unrecorded, and shows after OK", async ({ page }) => {
    await page.clock.install();
    await tiny(page);
    const c = await steward(page);
    await worldEventReport(page);
    await volunteer(page);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toBeHidden();
    expect(await recorded(page, c.key)).toBeNull();
    // QA waited 20 s before OK: the card must not time out unseen meanwhile.
    await page.clock.fastForward(30_000);
    await page.clock.runFor(1000);
    expect(await recorded(page, c.key)).toBeNull();
    await page.getByTestId('world-event-card-ok').click();
    await expect(page.getByTestId('world-event-card')).toHaveCount(0);
    await page.clock.runFor(500);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('.adv-pop-line')).toContainText(`the granaries of ${c.name} are empty`);
    expect(await recorded(page, c.key)).not.toBeNull();
    // The turn report reads the same covered test: covered under the report, not after.
    await worldEventReport(page);
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.turnReportCovered())).toBe(true);
    await page.getByTestId('world-event-card-ok').click();
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.turnReportCovered())).toBe(false);
  });

  test("a hidden tab pauses the card's clock", async ({ page }) => {
    await page.clock.install();
    await tiny(page);
    await steward(page);
    await volunteer(page);
    await expect(card(page)).toBeVisible();
    await page.clock.runFor(2000);
    await setTabHidden(page, true);
    await page.clock.fastForward(60_000);
    await page.clock.runFor(1000);
    await expect(card(page)).toHaveCount(1);
    await setTabHidden(page, false);
    await page.clock.runFor(500);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toBeVisible();
  });
});

for (const [label, vp] of [
  ['desktop', { width: 1280, height: 800 }],
  ['390', { width: 390, height: 844 }],
] as const) {
  test(`the open ☰ menu (${label}) hides the card and pauses its clock`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.clock.install();
    await tiny(page);
    await steward(page);
    await volunteer(page);
    await expect(card(page)).toBeVisible();
    await page.getByTestId('btn-menu').click();
    if (label === 'desktop') await expect(page.getByTestId('menu-panel')).toBeVisible();
    else await expect(page.getByTestId('play-screen')).toHaveClass(/drawer-open/);
    await page.clock.runFor(500);
    await expect(card(page)).toBeHidden();
    await page.clock.fastForward(30_000);
    await page.clock.runFor(1000);
    await expect(card(page)).toHaveCount(1);
    if (label === 'desktop') {
      await page.getByTestId('btn-menu').click();
      await expect(page.getByTestId('menu-panel')).toBeHidden();
    } else {
      await page.getByTestId('btn-drawer-close').click();
      await expect(page.getByTestId('play-screen')).not.toHaveClass(/drawer-open/);
    }
    await page.clock.runFor(500);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toBeVisible();
  });
}

test.describe('ADVISOR-CARD-REMAINING-TIME: back from a cover, the card keeps the time it had left', () => {
  test('6 s seen, a dialog, then about 10 s more (not a fresh 16 s)', async ({ page }) => {
    await page.clock.install();
    await tiny(page);
    const c = await steward(page);
    await volunteer(page);
    await expect(card(page)).toBeVisible();
    await page.clock.runFor(6000);
    await proposal(page, c.foe);
    await page.clock.runFor(5000);
    await closeProposal(page);
    await page.clock.runFor(300);
    await expect(card(page)).toBeVisible();
    // Snapshots, not retrying expects: the page clock also flows in real time.
    await page.clock.runFor(8500);
    expect(await visibleNow(page)).toBe(true);
    await page.clock.runFor(2500);
    expect(await card(page).count()).toBe(0);
  });

  test('14 s seen, a dialog, then the 5 s floor', async ({ page }) => {
    await page.clock.install();
    await tiny(page);
    const c = await steward(page);
    await volunteer(page);
    await expect(card(page)).toBeVisible();
    await page.clock.runFor(14_000);
    await expect(card(page)).toBeVisible();
    await proposal(page, c.foe);
    await page.clock.runFor(3000);
    await closeProposal(page);
    await page.clock.runFor(300);
    await expect(card(page)).toBeVisible();
    await page.clock.runFor(4000);
    expect(await visibleNow(page)).toBe(true);
    await page.clock.runFor(1500);
    expect(await card(page).count()).toBe(0);
  });
});
