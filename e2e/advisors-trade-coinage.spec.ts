import { test, expect, type Page } from '@playwright/test';

/**
 * QA on 201ed2e (Egypt, Advisors from fgb166-end):
 *  1 TRADE-OMITS-COINAGE      Trade tab Net ignored Coinage; upkeep ignored civ (Anarchy/tithes)
 *  2 TRADE-ROUTES-COUNT-MISMATCH  Overview/Trade listed only routes we opened; incoming omitted
 *  3 CIV-SCORE-NO-FREEZE-DATE Final-score note did not name the freeze turn/year
 *  4a CITIES-SHRINKS-IGNORES-SETTLER  Cities tab said "shrinks Nt" while a Settler/Engineers would be lost
 *  4b CITIES-COINAGE-SHOWS-1T Done-in showed 1t for Coinage (ceil of zero cost)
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

test.describe('TRADE-OMITS-COINAGE', () => {
  test('Trade tab lists Coinage and Net matches HUD / App.netGold', async ({ page }) => {
    await tiny(page);
    const expected = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      app.hideOverlay();
      const civ = g.playerCiv;
      if (!civ.techs.includes('the_corporation')) civ.techs.push('the_corporation');
      const city = g.cities.find((c: any) => c.civId === civ.id)!;
      city.production = 'coinage';
      city.shields = 0;
      const centre = g.map.tiles[city.y][city.x];
      Object.assign(centre, { terrain: 'hills', special: 'iron', road: true, rail: false, pollution: false });
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const t = g.map.tiles[city.y + dy]?.[city.x + dx];
          if (t) Object.assign(t, { terrain: 'grassland', special: null, road: true, pollution: false });
        }
      city.worked = [
        { dx: 0, dy: 0 },
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
      ];
      city.size = Math.max(city.size, 4);
      city.specialists = { entertainer: 0, taxman: 0, scientist: 0 };
      g.refreshCityMood(city);
      const ng = app.netGold();
      return { net: ng.net, coinage: ng.coinage, income: ng.income, upkeep: ng.upkeep };
    });
    expect(expected.coinage).toBeGreaterThan(0);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('trade'));
    await expect(page.getByTestId('trade-view')).toBeVisible();
    await expect(page.getByTestId('trade-coinage')).toContainText(`+${expected.coinage}`);
    await expect(page.getByTestId('trade-income')).toHaveText(`+${expected.income}`);
    const netText = (await page.getByTestId('trade-net').innerText()).replace(/\s/g, '').replace(/\u2212/g, '-');
    expect(netText).toBe((expected.net >= 0 ? '+' : '') + String(expected.net));
    await expect(page.getByTestId('trade-upkeep')).toContainText(String(expected.upkeep));
  });
});

test.describe('TRADE-ROUTES-COUNT-MISMATCH', () => {
  test('incoming foreign routes count in Overview, Trade tab, and the route list', async ({ page }) => {
    await tiny(page);
    const setup = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      app.hideOverlay();
      const pid = g.config.playerCivId;
      const ours = g.cities.find((c: any) => c.civId === pid)!;
      const foe = g.cities.find((c: any) => c.civId !== pid)!;
      ours.tradeRoutes = [];
      foe.tradeRoutes = [{ fromCityId: foe.id, toCityId: ours.id, establishedTurn: 100 }];
      const names = [foe.name];
      // Two more foreign owners on free land near the capital (tiny map is 20×16).
      for (const [name, x, y] of [
        ['Sendai', 3, 3],
        ['New Chicago', 9, 3],
      ] as const) {
        const c = g.spawnCity(foe.civId, x, y, 3);
        c.name = name;
        c.tradeRoutes = [{ fromCityId: c.id, toCityId: ours.id, establishedTurn: 100 + names.length }];
        names.push(name);
      }
      return { oursId: ours.id, names };
    });

    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('overview'));
    const overview = await page.getByTestId('advisor-trade').innerText();
    expect(overview).toMatch(/Active trade routes:\s*3/);
    expect(overview).toMatch(/3\s*trade routes/i);

    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('trade'));
    await expect(page.getByTestId('trade-view')).toBeVisible();
    await expect(page.getByTestId(`trade-routes-count-${setup.oursId}`)).toContainText('3');
    await expect(page.getByTestId(`trade-routes-count-${setup.oursId}`)).toContainText('cap');
    await expect(page.getByTestId('trade-routes-empty')).toHaveCount(0);
    await expect(page.getByTestId('trade-route-row')).toHaveCount(3);
    const listText = await page.getByTestId('trade-routes').innerText();
    for (const n of setup.names) expect(listText).toContain(n);
  });
});

test.describe('CIV-SCORE-NO-FREEZE-DATE'
, () => {
  test('Civ Score names the turn and year the final score was frozen', async ({ page }) => {
    await tiny(page);
    const meta = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      app.hideOverlay();
      g.turn = 571;
      g.year = 2020;
      g.victory = {
        type: 'score',
        winnerCivId: g.config.playerCivId,
        message: 'Time has run out.',
      };
      g.continuedAfterVictory = true;
      const final = g.finalScore();
      return { turn: final.turn, year: final.year };
    });
    expect(meta.turn).toBe(571);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('score'));
    const note = page.getByTestId('score-final-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText(`Final score from turn ${meta.turn}`);
    await expect(note).toContainText('AD 2020');
    await expect(note).toContainText('turns after the end are not scored');
  });
});

test.describe('CITIES-SHRINKS-IGNORES-SETTLER', () => {
  test('Cities tab says Engineers lost in Nt when that unit would be disbanded first', async ({ page }) => {
    await tiny(page);
    const cityId = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      app.hideOverlay();
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId)!;
      for (const u of [...g.units]) {
        if (u.homeCityId === city.id && g.getUnitType(u.typeId).settler) g.removeUnit(u, 'disband');
      }
      const eng = g.spawnUnit(g.config.playerCivId, 'engineers', city.x, city.y);
      eng.homeCityId = city.id;
      city.size = 4;
      city.food = 20;
      city.worked = [];
      city.specialists = { entertainer: city.size, taxman: 0, scientist: 0 };
      city.celebrating = false;
      g.refreshCityMood(city);
      return city.id;
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('cities'));
    const grow = page.getByTestId(`city-grow-${cityId}`);
    await expect(grow).toContainText('Engineers lost in');
    await expect(grow).not.toContainText('shrinks');
  });
});

test.describe('CITIES-COINAGE-SHOWS-1T', () => {
  test('Cities Done-in shows — for Coinage, not 1t', async ({ page }) => {
    await tiny(page);
    const cityId = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      app.hideOverlay();
      const civ = g.playerCiv;
      if (!civ.techs.includes('the_corporation')) civ.techs.push('the_corporation');
      const city = g.cities.find((c: any) => c.civId === civ.id)!;
      city.production = 'coinage';
      city.shields = 0;
      const t = g.map.tiles[city.y][city.x];
      Object.assign(t, { terrain: 'hills', special: 'iron', road: true, pollution: false });
      city.worked = [{ dx: 0, dy: 0 }];
      city.size = Math.max(city.size, 1);
      return city.id;
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('cities'));
    await expect(page.getByTestId(`city-done-${cityId}`)).toHaveText('—');
  });
});

test.describe('PLURAL-1-WARS', () => {
  test('Overview Military KPI says "1 war" not "1 wars"', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      app.hideOverlay();
      const pid = g.config.playerCivId;
      const foe = g.civs.find((c: any) => c.id !== pid && c.alive && !c.isBarbarian)!;
      g.playerCiv.atWar = [foe.id];
      foe.atWar = [pid];
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('overview'));
    const mil = page.getByTestId('advisor-military');
    await expect(mil).toBeVisible();
    const wars = page.getByTestId('kpi-wars');
    await expect(wars).toBeVisible();
    await expect(wars).toContainText('1');
    await expect(wars.locator('.kpi-l')).toHaveText(/war/i);
    const label = (await wars.locator('.kpi-l').innerText()).trim().toLowerCase();
    expect(label).toBe('war');
    expect(label).not.toBe('wars');
  });
});
