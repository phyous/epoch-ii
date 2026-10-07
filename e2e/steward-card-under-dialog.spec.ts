import { test, expect, type Page } from '@playwright/test';
import { TECHS } from '../src/game/types';

/**
 * QA STEWARD-CARD-VANISHES (prod T1584): a volunteered advisor card ("Sire, the granaries
 * of Elephantine are empty…") vanished with no input when an AI alliance proposal opened
 * over it. Root cause (councilUi.ts showAdvisorPopup): the card faded 16 s after it
 * appeared whatever covered it, and volunteeredAdvice had already recorded its topic as
 * seen (6-turn gap, 25-turn topic snooze). Fix: the card is held back (hidden, clock
 * stopped) while a dialog / herald / moment owns the screen and returns after; dropped if
 * its condition no longer holds; recorded only once really shown. The Steward's starving
 * city and the Marshal's empty city are the conditions these tests control.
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

test.describe('STEWARD-CARD-VANISHES', () => {
  test('a card under a diplomacy proposal is held back, then shown again (exactly one) when it closes', async ({ page }) => {
    await page.clock.install();
    await tiny(page);
    const c = await urgentEmpty(page);
    await starving(page, c.id, 3);
    await volunteer(page);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('.adv-pop-who')).toContainText('The Steward');
    const text = (await card(page).locator('.adv-pop-line').textContent())!;
    expect(text).toContain(`the granaries of ${c.name} are empty`);
    expect(await recorded(page, `domestic:starve-${c.id}`)).not.toBeNull();

    await proposal(page, c.foe);
    await expect(page.getByTestId('diplo-event-modal')).toBeVisible();
    // Not drawn over the dialog, and its 16 s clock does not run while the dialog is up.
    await expect(card(page)).toBeHidden();
    await page.clock.fastForward(30_000);
    await page.clock.runFor(1000);
    await closeProposal(page);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('.adv-pop-line')).toHaveText(text);
    // Barely seen before the dialog, so nearly its full 16 s left (covering-gaps spec), then it fades.
    await page.clock.runFor(10_000);
    await expect(card(page)).toBeVisible();
    await page.clock.runFor(8_000);
    await expect(card(page)).toHaveCount(0);
  });

  test('resolved while covered: the card does not come back', async ({ page }) => {
    await page.clock.install();
    await tiny(page);
    const c = await urgentEmpty(page);
    await starving(page, c.id, 3);
    await volunteer(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('.adv-pop-who')).toContainText('The Steward');
    await proposal(page, c.foe);
    await expect(page.getByTestId('diplo-event-modal')).toBeVisible();
    await expect(card(page)).toBeHidden();
    // The city is back to size 1 while the dialog is up: it cannot starve, the worry is gone.
    await starving(page, c.id, 1);
    await closeProposal(page);
    await page.clock.runFor(1000);
    await expect(card(page)).toHaveCount(0);
  });

  test('picked under a herald (End Turn order): not counted as seen until it is really shown', async ({ page }) => {
    await page.clock.install();
    await tiny(page);
    const c = await urgentEmpty(page);
    // The envoy's herald plays first (the overlay is still hidden), then the card is picked.
    await proposal(page, c.foe, true);
    await expect(page.getByTestId('herald')).toBeVisible();
    await volunteer(page);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toBeHidden();
    await expect(card(page).locator('.adv-pop-who')).toContainText('The Marshal');
    expect(await recorded(page, `military:empty-${c.id}`)).toBeNull();
    await page.clock.runFor(3000);
    await closeProposal(page);
    await page.clock.runFor(500);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toBeVisible();
    expect(await recorded(page, `military:empty-${c.id}`)).not.toBeNull();
  });
});
