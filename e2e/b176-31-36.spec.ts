import { test, expect, type Page } from '@playwright/test';
import { tiny, headless } from './b176-helpers';
import { buildAdvisorReports } from '../src/game/advisors';

/** b176-31..36 papercuts (QA notes b176-31 to b176-36). */
type W = any;

/** A met rival (optionally at war); returns its id. */
async function rival(page: Page, war = false): Promise<number> {
  return page.evaluate((war) => {
    const w = window as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
    if (!g.playerCiv.met.includes(ai.id)) g.playerCiv.met.push(ai.id);
    if (!ai.met.includes(p)) ai.met.push(p);
    g.pendingDiplomacy = [];
    if (war) g.playerDiplo(ai.id, 'war');
    return ai.id;
  }, war);
}

test.describe('b176-31-36', () => {
  test('TRIBUTE-X-REFUSES: X on a tribute demand is not a refusal; Refuse warns of war first', async ({ page }) => {
    await tiny(page);
    const id = await rival(page);
    await page.evaluate((id) => {
      const g = (window as W).__epochGame;
      g.playerCiv.gold = 300;
      (window as W).__epochApp.debugDiploEvent('demand-tribute', id);
    }, id);
    const modal = page.getByTestId('diplo-event-modal');
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('de-refuse-warn')).toContainText(/Refusing risks war|Senate/);
    const before = await page.evaluate(() => {
      const g = (window as W).__epochGame;
      return { refused: g.diplo.stats.tributeRefused, pending: g.pendingDiplomacy.length };
    });
    // CEASEFIRE-NO-X (b180): the demand has no ✕ at all, and Esc is not an answer.
    await expect(page.getByTestId('diplo-event-x')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(modal).toBeVisible();
    const after = await page.evaluate(() => {
      const g = (window as W).__epochGame;
      return { refused: g.diplo.stats.tributeRefused, pending: g.pendingDiplomacy.length };
    });
    expect(after).toEqual(before);
  });

  test('TRIBUTE-REFUSE-NO-WARNING: refusing during a cease-fire warns, and the war logs the broken cease-fire', async ({ page }) => {
    await tiny(page);
    const id = await rival(page, true);
    await page.evaluate((id) => {
      const w = window as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ai = g.civs[id];
      for (const [a, b] of [[g.playerCiv, ai], [ai, g.playerCiv]]) {
        a.atWar = a.atWar.filter((x: number) => x !== b.id);
        a.ceasefires = a.ceasefires.filter((c: any) => c.id !== b.id);
        a.ceasefires.push({ id: b.id, turns: 16 });
      }
      void p;
      g.playerCiv.gold = 300;
      g.rng.chance = () => true;
      w.__epochApp.debugDiploEvent('demand-tribute', id);
    }, id);
    await expect(page.getByTestId('de-refuse-warn')).toContainText('break our cease-fire');
    await page.getByTestId('diplo-event-decline').click();
    await expect(page.getByTestId('de-speech')).toContainText('broke the cease-fire');
    const logged = await page.evaluate(() => (window as W).__epochGame.logEntries.some((e: any) => /broke the cease-fire/.test(e.text)));
    expect(logged).toBe(true);
  });

  test('CEASEFIRE-AUTO-PROPOSE: the card button opens the audience with the offer picked, nothing proposed', async ({ page }) => {
    await tiny(page);
    const id = await rival(page, true);
    const att = () => page.evaluate((id) => { const g = (window as W).__epochGame; return g.civs[id].attitudes[g.config.playerCivId]; }, id);
    await page.evaluate(() => (window as W).__epochApp.showDiplo());
    const before = await att();
    await page.getByTestId(`diplo-cease-${id}`).click();
    await expect(page.getByTestId('diplo-meeting')).toBeVisible();
    await expect(page.getByTestId('dm-primary')).toHaveText('Propose cease-fire');
    await expect(page.getByTestId('dm-speech')).not.toContainText('Refused');
    expect(await att()).toBe(before);
  });

  test('DIPLO-X-CLOSES-ALL: X in an audience returns to the Diplomacy list', async ({ page }) => {
    await tiny(page);
    const id = await rival(page);
    await page.evaluate(() => (window as W).__epochApp.showDiplo());
    await page.getByTestId(`diplo-meet-${id}`).click();
    await expect(page.getByTestId('diplo-meeting')).toBeVisible();
    await page.locator('[data-testid="diplo-meeting"] [data-testid="btn-modal-close"]').first().click();
    await expect(page.getByTestId('diplo-meeting')).toHaveCount(0);
    await expect(page.getByTestId('diplo-modal')).toBeVisible();
  });

  test('MEET-BUTTON-INDEX: one Meet button per leader, named for that leader', async ({ page }) => {
    await tiny(page);
    const id = await rival(page);
    await page.evaluate(() => (window as W).__epochApp.showDiplo());
    const leader = await page.evaluate((id) => (window as W).__epochGame.leaderOf(id), id);
    const meets = page.getByRole('button', { name: /^Meet\b/ });
    const n = await page.locator('[data-meet]').count();
    await expect(meets).toHaveCount(n);
    await page.getByRole('button', { name: new RegExp(`^Meet ${leader}\\b`) }).click();
    await expect(page.getByTestId('diplo-meeting')).toContainText(leader);
  });

  test('HISTORIANS-MODAL-BLOCKS-MENU: a click on the dimmed backdrop closes the report', async ({ page }) => {
    await tiny(page);
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('menu-historians').click();
    await expect(page.getByTestId('historians-report')).toBeVisible();
    await page.getByTestId('overlay').click({ position: { x: 5, y: 5 } });
    await expect(page.getByTestId('historians-report')).toHaveCount(0);
  });

  test('PROD-PROMPT-EVERY-ENVOY: choosing the finished unit again keeps building it without a prompt', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      delete c.autoProd;
      c.production = 'warrior';
      c.shields = 10;
      g.completeProduction(c);
      const first = { prod: c.production, queued: g.playerProductionIdleQueue.some((e: any) => e.cityId === c.id) };
      g.setProduction(c.id, 'warrior');
      c.shields = 10;
      g.completeProduction(c);
      w.__epochApp.afterTurn();
      return { first, second: { prod: c.production, mode: w.__epochApp.cityAutoProd(c) } };
    });
    expect(r.first).toEqual({ prod: null, queued: true });
    expect(r.second).toEqual({ prod: 'warrior', mode: 'repeat' });
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
  });

  test('CAPTURE-TOOLTIP-HIDES-DESTROY: an empty size-1 city reads Destroy, not Capture', async ({ page }) => {
    await tiny(page);
    const id = await rival(page, true);
    const reason = await page.evaluate((id) => {
      const g = (window as W).__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === id);
      city.size = 1;
      g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y));
      const u = g.units.find((x: any) => x.civId === p && g.getUnitType(x.typeId).attack > 0 && g.getUnitType(x.typeId).domain === 'land');
      const w = g.map.width;
      u.x = (city.x + 1) % w;
      u.y = city.y;
      u.movesLeft = 3;
      return g.attackOdds(u, city.x, city.y)?.reason ?? '';
    }, id);
    expect(reason).toMatch(/^Destroy /);
  });

  test('GOTO-SIGHTED-NO-REPROMPT: a unit whose Goto a sighting stopped is offered for orders first', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const mine = g.units.filter((u: any) => u.civId === p);
      for (const u of mine) u.movesLeft = 1;
      const target = mine[mine.length - 1];
      g.noteOrderStop(target);
      g.selectedUnitId = mine[0].id === target.id ? null : mine[0].id;
      w.__epochApp.selectNextMovableUnit();
      return { sel: g.selectedUnitId, want: target.id };
    });
    expect(r.sel).toBe(r.want);
  });

  test('FORTIFY-NEEDS-ORDERS-COUNT: Fortify all leaves no unit of the stack needing orders', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      g.units = g.units.filter((u: any) => !(u.x === c.x && u.y === c.y));
      g.spawnUnit(p, 'warrior', c.x, c.y);
      g.spawnUnit(p, 'caravan', c.x, c.y);
      for (const u of g.units) if (u.x === c.x && u.y === c.y) u.movesLeft = 1;
      const before = w.__epochApp.playerMovableUnits().filter((u: any) => u.x === c.x && u.y === c.y).length;
      w.__epochApp.showUnitsHere(c.x, c.y);
      return { before, x: c.x, y: c.y };
    });
    expect(r.before).toBe(2);
    await page.getByTestId('btn-uh-fortify-all').click();
    const after = await page.evaluate(({ x, y }) => (window as W).__epochApp.playerMovableUnits().filter((u: any) => u.x === x && u.y === y).length, r);
    expect(after).toBe(0);
  });

  test('OVERVIEW-SHIELDS-MISLEADING: cities with no spare shields are flagged', () => {
    const { g } = headless();
    const orig = g.cityYield.bind(g);
    (g as any).cityYield = (c: any) => ({ ...orig(c), shields: 0 });
    const dom = buildAdvisorReports(g).find((r) => r.id === 'domestic')!;
    expect(dom.lines.some((l: any) => /no spare shields/.test(l.text))).toBe(true);
  });

  test('AUTOSAVE-OFF-AT-4.4MB: with autosave blocked the storage bar reads full', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as W;
      w.__epochApp.autosaveBlocked = 'Storage full';
    });
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-saves').first().click();
    const meter = page.getByTestId('save-storage');
    await expect(meter).toHaveClass(/is-full/);
    await expect(page.getByTestId('save-storage-text')).toContainText('full');
  });
  test('SELL-NO-UPKEEP-WARNING / SELL-LOG-LATE: the sell confirm warns of a disband; the sale is told at once', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      if (!c.buildings.includes('factory')) c.buildings.push('factory');
      delete c.soldTurn;
      const orig = g.cityYield.bind(g);
      g.cityYield = (cc: any) => ({ ...orig(cc), shields: cc.id === c.id && !cc.buildings.includes('factory') ? -2 : 3 });
      g.selectedCityId = c.id;
      g.screen = 'city';
      w.__epochApp.showCity();
    });
    await page.getByTestId('btn-sell-factory').click();
    await expect(page.getByTestId('sell-upkeep-warn')).toContainText('disbanded');
    await page.getByTestId('sell-confirm').getByRole('button', { name: /Sell for/ }).click();
    await expect(page.getByTestId('ui-toast')).toContainText(/sold Factory/);
  });

  test('ARRIVE-NO-SIGHTED-ALERT: a Goto that arrives beside an enemy reports it sighted', async ({ page }) => {
    await tiny(page);
    const id = await rival(page, true);
    const r = await page.evaluate((id) => {
      const g = (window as W).__epochGame;
      const p = g.config.playerCivId;
      const u = g.units.find((x: any) => x.civId === p && g.getUnitType(x.typeId).domain === 'land');
      const w = g.map.width;
      const land = (x: number, y: number) => { const t = g.map.tiles[y]?.[x]; return !!t && t.terrain !== 'ocean' && t.terrain !== 'coast' && !g.cityAt(x, y) && !g.unitsAt(x, y).length; };
      let dest: any = null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const x = (u.x + dx + w) % w; const y = u.y + dy;
        if (land(x, y)) { dest = { x, y }; break; }
      }
      const foe = g.spawnUnit(id, 'warrior', u.x, u.y + 0);
      // put the foe two tiles past the destination on land, any free tile within 2
      let placed = false;
      for (let dx = -2; dx <= 2 && !placed; dx++) for (let dy = -2; dy <= 2 && !placed; dy++) {
        const x = (dest.x + dx + w) % w; const y = dest.y + dy;
        if ((x === u.x && y === u.y) || (x === dest.x && y === dest.y) || Math.max(Math.abs(dx), Math.abs(dy)) < 1) continue;
        if (land(x, y)) { foe.x = x; foe.y = y; placed = true; }
      }
      u.knownFoes = [];
      u.orders = 'goto';
      u.gotoPath = [dest];
      u.movesLeft = 1;
      g.advanceGoto(u);
      const last = g.logEntries.filter((e: any) => /arrived at destination/.test(e.text)).pop();
      return last?.text ?? '';
    }, id);
    expect(r).toMatch(/sighted (?:near|in) \w+/);
  });

  test('NO-ODDS-WHEN-NO-MOVES: hovering an enemy with a spent unit shows greyed odds, labelled', async ({ page }) => {
    await tiny(page);
    const id = await rival(page, true);
    const pv = await page.evaluate((id) => {
      const w = window as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const u = g.units.find((x: any) => x.civId === p && g.getUnitType(x.typeId).attack > 0 && g.getUnitType(x.typeId).domain === 'land');
      const ww = g.map.width;
      g.spawnUnit(id, 'warrior', (u.x + 1) % ww, u.y);
      u.movesLeft = 0;
      g.selectedUnitId = u.id;
      return { hover: w.__epochApp.attackPreviewAt((u.x + 1) % ww, u.y, true), tap: w.__epochApp.attackPreviewAt((u.x + 1) % ww, u.y) };
    }, id);
    expect(pv.tap).toBeNull();
    expect(pv.hover?.noMoves).toBe(true);
    expect(pv.hover?.label).toMatch(/^vs .+ · No moves left$/);
  });
});

