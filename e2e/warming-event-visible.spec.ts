import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';

/**
 * WARMING-EVENT-INVISIBLE — global warming (and its warning), nuclear winter and other
 *   positionless news reach the turn report, the notification stack and a climate card.
 * BUY-SWITCH-PENALTY-WORDING — after a buy, the notes say what a category change keeps.
 * COINAGE-ETA — Coinage shows '—', not a turn count.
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
}

/** Pollute enough land and set the warming gauge `frac` of the way to the limit, minus one. */
async function primeWarming(page: Page, frac: number) {
  await page.evaluate((frac) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const land: any[] = [];
    for (const row of g.map.tiles) for (const t of row) if (t.terrain !== 'ocean' && t.terrain !== 'lake') land.push(t);
    const safe = Math.max(6, Math.floor(land.length * 0.03));
    // Far from cities, so the AI's / player's workers do not clean them first.
    let n = 0;
    for (const t of land) {
      if (n >= safe + 12) break;
      if (g.cities.some((c: any) => Math.abs(c.x - t.x) <= 3 && Math.abs(c.y - t.y) <= 3)) continue;
      t.pollution = true;
      n++;
    }
    const limit = Math.max(400, land.length * 2.5);
    g.warming = { pressure: Math.ceil(limit * frac) - 1, events: 0 };
  }, frac);
}

const reportTexts = async (page: Page) => {
  await expect(page.getByTestId('turn-report')).toBeVisible();
  return page.locator('[data-testid="turn-report"] .turn-report-text').allTextContents();
};

test.describe('WARMING-EVENT-INVISIBLE', () => {
  test('global warming reaches the turn report, the notification stack and a climate card', async ({ page }) => {
    await boot(page);
    await primeWarming(page, 1);
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    const card = page.getByTestId('world-event-card');
    // b228 #1: the card waits for the turn report to close (it opened over it at T737).
    const texts = await reportTexts(page);
    expect(texts.some((t) => /^Global warming! \d+ fertile tiles?/.test(t))).toBe(true);
    await expect(card).toHaveCount(0);
    await page.evaluate(() => (window as unknown as W).__epochApp.hideTurnReport(true));
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('world-event-card-summary')).toContainText(/Global warming has struck: \d+ fertile tiles? turned to desert or swamp( and \d+ coastal tiles? flooded)?\./);
    await expect(page.getByTestId('world-event-card-hint')).toContainText('Mass Transit, Solar Plant');
    await expect(page.getByTestId('world-event-card-hint')).toContainText('clean up polluted tiles');
    await expect(page.locator('[data-testid="notif"]', { hasText: 'Global warming!' }).first()).toBeAttached();
    await page.getByTestId('world-event-card-ok').click();
    await expect(card).toHaveCount(0);
  });

  test("the 60% climate scientists' warning reaches the report and the stack (no card)", async ({ page }) => {
    await boot(page);
    await primeWarming(page, 0.6);
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    const texts = await reportTexts(page);
    expect(texts.some((t) => t.startsWith('Climate scientists warn of global warming'))).toBe(true);
    await expect(page.locator('[data-testid="notif"]', { hasText: 'Climate scientists warn' }).first()).toBeAttached();
    await expect(page.getByTestId('world-event-card')).toHaveCount(0);
  });

  test("the player's own positionless news (anarchy continues) is in the report", async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      g.playerCiv.anarchyTurns = 3;
      g.playerCiv.anarchyOedo = false;
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
    const texts = await reportTexts(page);
    expect(texts.some((t) => /Anarchy continues \(\d+ turns? left\)/.test(t))).toBe(true);
  });
});

test.describe('WARMING-EVENT-INVISIBLE (engine)', () => {
  test('nuclear winter is logged as a world event and queued for the climate card', () => {
    const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 11, scenario: 'tiny', barbarians: 'off' } as any);
    const land = g.map.tiles.flat().filter((t: any) => t.terrain !== 'ocean' && !g.cityAt(t.x, t.y));
    let found: any = null;
    for (let i = 0; i < 40 && !found; i++) {
      for (const t of land.slice(0, 30)) (t as any).fallout = true;
      g.nuclearWinter.pressure = 1000;
      g.pendingWorldEvent = null;
      g.endTurn();
      if (g.pendingWorldEvent?.kind === 'winter') found = g.pendingWorldEvent;
    }
    expect(found).toBeTruthy();
    const e = g.logEntries.find((x: any) => x.text.startsWith('Nuclear winter!'));
    expect(e?.tag).toBe('world');
    expect(found.text).toMatch(/^Nuclear winter! Fallout darkens the skies and \d+ land tiles? freezes?\.$/);
  });

  test('global warming and its warning are tagged world events', () => {
    const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 5, scenario: 'tiny', barbarians: 'off' } as any);
    const land = g.map.tiles.flat().filter((t: any) => t.terrain !== 'ocean' && t.terrain !== 'lake');
    for (const t of land.slice(0, Math.max(6, Math.floor(land.length * 0.03)) + 40)) (t as any).pollution = true;
    g.warming = { pressure: Math.max(400, land.length * 2.5) - 1, events: 0 };
    g.endTurn();
    const e = g.logEntries.find((x: any) => x.text.startsWith('Global warming!'));
    expect(e?.tag).toBe('world');
    expect(g.pendingWorldEvent?.kind).toBe('warming');
  });
});

test.describe('BUY-SWITCH-PENALTY-WORDING', () => {
  test('after buying a building, the units tab says the category change halves the kept shields', async ({ page }) => {
    await boot(page);
    const s = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
      const imp = ['library', 'temple', 'granary', 'barracks', 'marketplace', 'aqueduct', 'courthouse', 'city_walls'].find(
        (id) => !city.buildings.includes(id) && g.cityCanProduce(city, id)
      )!;
      g.setProduction(city.id, imp);
      city.shields = 9;
      city.shieldCat = 'improvement';
      city.preSwitchShields = null;
      city.boughtTurn = undefined;
      city.completedTurn = undefined;
      g.playerCiv.gold = 5000;
      g.hurryProduction(city.id);
      const unit = ['settlers', 'settler', 'warrior', 'warriors'].find((id) => g.cityCanProduce(city, id))!;
      return { id: city.id, imp, unit };
    });
    await page.evaluate((id) => {
      const app = (window as unknown as W).__epochApp;
      app.cityProdTab = 'units';
      app.openCityById(id);
    }, s.id);
    const note = page.getByTestId('prod-bought-note');
    await expect(note).toContainText('keeps 4 of the 9 shields from before it (category change halves them)');
    await page.evaluate(() => {
      const app = (window as unknown as W).__epochApp;
      app.cityProdTab = 'buildings';
      app.showCity();
    });
    await expect(note).toContainText('keeps the 9 shields from before it.');
    const after = await page.evaluate((s) => {
      const g = (window as unknown as W).__epochGame;
      g.setProduction(s.id, s.unit);
      return g.cities.find((c: any) => c.id === s.id).shields;
    }, s);
    expect(after).toBe(4);
  });
});

test.describe('COINAGE-ETA', () => {
  test("Coinage shows '—' in the build list, not '1t'", async ({ page }) => {
    await boot(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.hideOverlay();
      if (!g.playerCiv.techs.includes('the_corporation')) g.playerCiv.techs.push('the_corporation');
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
      w.__epochApp.cityProdTab = 'buildings';
      return city.id;
    });
    await page.evaluate((id) => (window as unknown as W).__epochApp.openCityById(id), id);
    await expect(page.getByTestId('prod-eta-coinage')).toHaveText('—');
  });
});
