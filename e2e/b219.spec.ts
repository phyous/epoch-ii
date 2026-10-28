import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
import { tiny, type W } from './b176-helpers';

const T561 = () => readFileSync('e2e/fixtures/qa183-t561.export.json.gz');
const clear = (page: Page) =>
  page.evaluate(() => {
    const a = (window as any).__epochApp;
    document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
    a.hideOverlay?.();
    a.game.screen = 'playing';
    a.screen = 'playing';
  });

test.describe('b219', () => {
  test('DISBAND-CONFIRM-REGRESSION: a visible Confirm disbands in one click even when the expiry timer has not run', async ({ page }) => {
    await loadExport(page, T561(), 561);
    await clear(page);
    const id = await page.evaluate(() => {
      const a = (window as any).__epochApp;
      const g = a.game;
      const athens = g.cities.find((c: any) => c.name === 'Athens');
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'warrior' && x.x === athens.x && x.y === athens.y);
      g.selectedUnitId = u.id;
      a.updateHUD();
      return u.id;
    });
    const more = page.locator('[data-testid="btn-sheet-more"]:visible');
    if (await more.count()) await more.first().click();
    await page.locator('[data-action="disband"]:visible').first().click();
    // A throttled tab: the 8 s window lapsed but the timers that reset the button never fired.
    await page.evaluate(() => {
      const a = (window as any).__epochApp;
      clearTimeout(a.disbandArmTimer);
      clearInterval(a.disbandArmTick);
      a.disbandArmTimer = null;
      a.disbandArmTick = null;
      a.disbandArmUntil = performance.now() - 100;
    });
    await expect(page.locator('[data-action="disband"]:visible').first()).toContainText(/Confirm/);
    await page.locator('[data-action="disband"]:visible').first().click();
    await expect.poll(() => page.evaluate((i) => (window as any).__epochGame.units.some((u: any) => u.id === i), id)).toBe(false);
  });

  test('REFUSAL-OUR-CITIES: a refusal citing troops says "our cities"', async ({ page }) => {
    await loadExport(page, T561(), 561);
    await page.evaluate(() => {
      const a = (window as any).__epochApp;
      const g = a.game;
      const p = g.config.playerCivId;
      const china = g.cities.find((c: any) => c.civId === 2);
      for (let i = 0; i < 6; i++) g.spawnUnit(p, 'legion', china.x + 1, china.y + 1);
      document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
      a.hideOverlay?.();
      a.game.pendingDiplomacy = [];
      a.showDiploMeeting(2);
    });
    await page.getByTestId('dm-peace').click();
    await page.getByTestId('dm-primary').click();
    const speech = page.getByTestId('dm-speech');
    await expect(speech).toContainText('of our cities');
    await expect(speech).not.toContainText('of their cities');
  });

  test('TILE-TIP-NOT-WORKED: right after a click the tip says the tile is now worked', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      w.__epochApp.openCityById(c.id);
    });
    const idle = page.locator('.city-radius-iso .mini-cell.idle').first();
    await idle.click();
    await expect(page.getByTestId('city-tile-detail')).toContainText(/Now worked|Freed: not worked now/);
  });

  test('GOV-PROMPT-MASTERED: a bought advance is not "mastered by our scholars"', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.government = 'despotism';
      civ.anarchyTurns = 0;
      civ.techs = [...new Set([...civ.techs, 'alphabet', 'code_of_laws', 'ceremonial_burial'])].filter((t: string) => t !== 'monarchy');
      g.knownGovernments = undefined;
      g.checkGovernmentPrompt();
      g.pendingPrompts = [];
      g.gainTech(civ, 'monarchy', 'bought');
      if (!g.pendingPrompts.length) g.checkGovernmentPrompt();
      w.__epochApp.maybeShowEnginePrompt();
    });
    const p = page.getByTestId('revolution-prompt');
    await expect(p).toBeVisible();
    await expect(p.locator('.prompt-lead')).toContainText('We have bought');
    await expect(p.locator('.prompt-lead')).not.toContainText('mastered');
  });

  test('CALL-TO-ARMS-AGAIN: a second copy of an answered call to arms does not come back after Continue', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame as any;
      const p = g.config.playerCivId;
      const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      const foe = g.civs.find((c: any) => c.id !== p && c.id !== ai.id && !c.isBarbarian) ?? g.civs.find((c: any) => c.id !== p && c.id !== ai.id);
      for (const c of [ai, foe]) { if (!g.playerCiv.met.includes(c.id)) g.playerCiv.met.push(c.id); if (!c.met.includes(p)) c.met.push(p); }
      if (!ai.atWar.includes(foe.id)) ai.atWar.push(foe.id);
      if (!foe.atWar.includes(ai.id)) foe.atWar.push(ai.id);
      g.pendingDiplomacy = [];
      w.__epochApp.debugDiploEvent('demand-tribute', ai.id);
      const list = g.pendingDiplomacy;
      list.length = 0;
      const base = { turn: g.turn, from: ai.id, kind: 'request-war', enemyId: foe.id, text: 'Declare war on them.' };
      list.push({ ...base, id: 90001 }, { ...base, id: 90002 });
      w.__epochApp.showDiploEvents();
    });
    const modal = page.getByTestId('diplo-event-modal');
    await expect(modal).toHaveAttribute('data-kind', 'request-war');
    await page.getByTestId('diplo-event-decline').click();
    await page.getByTestId('diplo-event-continue').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid="diplo-event-modal"]:visible')).toHaveCount(0);
  });

  test('STALE-TOAST-LABEL: end-of-turn news pushed as the turn opens reads "last turn"', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame as any;
      const e = g.makeLogEntry('The French completed Caravanserai of Envoys in Rome.', 'info', undefined, [g.config.playerCivId]);
      w.__epochApp.showTurnReport([e], g.turn);
    });
    const when = page.locator('[data-testid="notif"]', { hasText: 'Caravanserai' }).locator('.notif-when').first();
    await expect(when).toHaveText('last turn');
  });

  test('STARVE-NOW-FED-WRONG / STARVED-AND-WARNED: the shrink line says the city is still short, and no "is starving" line beside it', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame as any;
      const a = w.__epochApp as any;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.size = 6;
      c.worked = [];
      c.specialists = { entertainer: 5, taxman: 0, scientist: 0 };
      c.food = 0;
      const text = `${c.name} starved to size 6 (it was short 3 food/turn; now fed).`;
      g.log(text, 'city', c);
      const e = g.logEntries[g.logEntries.length - 1];
      a.showTurnReport([e], g.turn);
      return { name: c.name, line: e.text, report: document.querySelector('[data-testid="turn-report"]')?.textContent ?? '' };
    });
    expect(r.line).toMatch(/still short \d+ food\/turn/);
    expect(r.report).not.toContain(`${r.name} is starving`);
  });

  test('PRESENT-DISBAND-REHOME: Units present cards rehome and (with a confirm) disband', async ({ page }) => {
    await tiny(page);
    const id = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame as any;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      const u = g.spawnUnit(p, 'warrior', c.x, c.y);
      u.homeCityId = null;
      w.__epochApp.openCityById(c.id);
      return { u: u.id, c: c.id };
    });
    const row = page.locator('[data-testid="present-unit"]').filter({ has: page.locator(`[data-unit-id="${id.u}"]`) });
    await row.getByTestId('present-rehome').click();
    expect(await page.evaluate((i) => (window as any).__epochGame.units.find((u: any) => u.id === i).homeCityId, id.u)).toBe(id.c);
    const row2 = page.locator('[data-testid="present-unit"]').filter({ has: page.locator(`[data-unit-id="${id.u}"]`) });
    await row2.getByTestId('present-disband').click();
    expect(await page.evaluate((i) => (window as any).__epochGame.units.some((u: any) => u.id === i), id.u)).toBe(true);
    await page.locator(`[data-testid="present-disband"][data-unit-id="${id.u}"]`).click();
    expect(await page.evaluate((i) => (window as any).__epochGame.units.some((u: any) => u.id === i), id.u)).toBe(false);
  });

  test('REPORT-VS-LOG: the Idle line in the report is in the Log too', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame as any;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.production = null;
      w.__epochApp.showTurnReport([], g.turn);
      return { report: document.querySelector('[data-testid="turn-report"]')?.textContent ?? '', log: g.logEntries.map((e: any) => e.text) };
    });
    const idle = r.report.match(/Idle: [^.]*\./)?.[0];
    expect(idle, r.report).toBeTruthy();
    expect(r.log.some((t: string) => t.includes(idle!.slice(0, 20)))).toBe(true);
  });

  test('DIPLO-FACTOR-COUNT: the Diplomacy card says it shows the top 3 of more reasons', async ({ page }) => {
    await loadExport(page, T561(), 561);
    await page.evaluate(() => {
      const a = (window as any).__epochApp;
      const g = a.game;
      g.attitudeBreakdown = () => ({ total: -19, label: 'Icy', parts: [
        { key: 'a', label: 'Crowded borders', value: -18 }, { key: 'b', label: 'Aggressive', value: -5 },
        { key: 'c', label: 'Trade', value: 5 }, { key: 'd', label: 'Bad memories', value: -4 }, { key: 'e', label: 'Embassy', value: 3 }] });
      document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
      a.hideOverlay?.();
      a.showDiplo();
    });
    await expect(page.getByTestId('diplo-why-more-2')).toContainText('+2 more');
  });

  test('TILE-TAKEBACK / GIVE-BACK: an already-logged take-back adds no line; the give-back logs one', async ({ page }) => {
    await loadExport(page, readFileSync('e2e/fixtures/b183-29b-t531.export.json.gz'), 531);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame as any;
      const p = g.config.playerCivId;
      const mine = g.cities.filter((c: any) => c.civId === p);
      const [a, b] = mine;
      const k = `${a.x + 1},${a.y}`;
      // Take-back already logged by the take/return code: no second line.
      g.sharedTileOwners = () => new Map([[k, a.id]]);
      g.loggedTileMoves = new Set([k]);
      let before = new Set(g.logEntries);
      g.logSharedTileMoves(p, new Map([[k, b.id]]));
      const take = g.logEntries.filter((e: any) => !before.has(e)).map((e: any) => e.text);
      // Give-back (the tile returns to b): exactly one line.
      g.sharedTileOwners = () => new Map([[k, b.id]]);
      g.loggedTileMoves = new Set();
      before = new Set(g.logEntries);
      g.logSharedTileMoves(p, new Map([[k, a.id]]));
      const give = g.logEntries.filter((e: any) => !before.has(e)).map((e: any) => e.text);
      return { take, give, b: b.name };
    });
    expect(r.take).toEqual([]);
    expect(r.give.length, JSON.stringify(r)).toBe(1);
    expect(r.give[0]).toContain(`${r.b} now works`);
  });
  test('DISBAND-CONFIRM-REGRESSION (QA T577): More > Disband, then Confirm (8s) after the window lapsed in a throttled tab disbands, and the hint toast goes', async ({ page }) => {
    await loadExport(page, readFileSync('e2e/fixtures/b183-31x-t577.export.json.gz'), 577);
    await clear(page);
    const id = await page.evaluate(() => {
      const a = (window as any).__epochApp;
      const g = a.game;
      const athens = g.cities.find((c: any) => c.name === 'Athens');
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'warrior' && x.x === athens.x && x.y === athens.y);
      g.selectedUnitId = u.id;
      a.updateHUD();
      return u.id;
    });
    await page.locator('[data-testid="btn-sheet-more"]:visible, [data-action="more"]:visible').first().click();
    await page.locator('[data-action="disband"]:visible').first().click();
    await expect(page.locator('[data-action="disband"]:visible').first()).toContainText('Confirm');
    // Background / screenshotted tab: the countdown froze at "(8s)" and the expiry never ran,
    // while the real clock went past the 8 s window before the player clicked.
    await page.evaluate(() => {
      const a = (window as any).__epochApp;
      a.clearDisbandArmTimers();
      a.disbandArmUntil = performance.now() - 500;
    });
    await page.locator('[data-action="disband"]:visible').first().click();
    await expect.poll(() => page.evaluate((i) => (window as any).__epochGame.units.some((u: any) => u.id === i), id)).toBe(false);
    await expect(page.locator('[data-testid="ui-toast"]:visible').filter({ hasText: 'Disband again' })).toHaveCount(0);
  });

  test('ADVISOR-NUMBERS: frozen Civ Score says it is not today; Domestic shields say after upkeep', async ({ page }) => {
    await loadExport(page, readFileSync('e2e/fixtures/b183-31x-t577.export.json.gz'), 577);
    const t = await page.evaluate(() => {
      const a = (window as any).__epochApp;
      document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
      a.showAdvisors('score');
      const frozen = document.querySelector('[data-testid="score-frozen-note"]')?.textContent ?? '';
      a.showAdvisors('overview');
      return { frozen, dom: document.querySelector('[data-testid="overlay"]')?.textContent ?? '' };
    });
    expect(t.frozen).toContain('not today');
    expect(t.dom).toContain('after unit upkeep');
  });

  test('EMBASSY-DIRECTION: the Diplomacy card shows their embassy with us', async ({ page }) => {
    await loadExport(page, readFileSync('e2e/fixtures/b183-31x-t577.export.json.gz'), 577);
    await page.evaluate(() => {
      const a = (window as any).__epochApp;
      document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
      a.hideOverlay?.();
      a.showDiplo();
    });
    await expect(page.getByTestId('diplo-their-embassy-3')).toHaveCount(1);
  });
});
