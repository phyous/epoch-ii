import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { CIVS } from '../src/game/types';

/**
 * QA FOREIGN-CARAVAN-SALE-MSG (Egypt b166-43-end, T1515 → T1517): the turn report and
 * notification said "Gems sold in Thebes (in demand): 1023 gold and 1023 beakers." while
 * Egypt's gold only rose by its usual +16. The seller was a Japanese Freight: the bonus
 * rightly went to Japan, but its log line named no civ and was pinned to Thebes, so it read
 * as our income. Same for foreign wonder help ("Freight helps build Epoch Spire in
 * Washington (+50 shields).") and foreign trade routes. Fix (Game.enterMarketplace /
 * establishTradeRoute / helpWonder): a foreign unit's line names its civ (unitLabel) and
 * carries no gold / beaker / shield amounts; our own units' lines are unchanged.
 */
type W = Window & { __epochGame: any; __epochApp: any };

function headless(): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  const p = g.config.playerCivId;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  return { g, p, e };
}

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

const reportTexts = async (page: Page) => {
  await expect(page.getByTestId('turn-report')).toBeVisible();
  return page.locator('[data-testid="turn-report"] .turn-report-text').allTextContents();
};

/** A Freight of `seller` (homed in one of its cities) sells its cargo in `dest` during End Turn. */
async function saleDuringEndTurn(page: Page, foreign: boolean) {
  return page.evaluate((foreign) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const mine = g.cities.find((c: any) => c.civId === p);
    const rival = g.cities.find((c: any) => c.civId !== p);
    const foe = rival.civId;
    for (const [a, b] of [[p, foe], [foe, p]]) if (!g.civs[a].met.includes(b)) g.civs[a].met.push(b);
    g.playerCiv.atWar = g.playerCiv.atWar.filter((id: number) => id !== foe);
    g.civs[foe].atWar = g.civs[foe].atWar.filter((id: number) => id !== p);
    for (const id of [p, foe]) {
      if (!g.civs[id].researching) g.civs[id].researching = 'alphabet';
    }
    const seller = foreign ? foe : p;
    const dest = foreign ? mine : rival;
    const home = foreign ? rival : mine;
    const out: any = { seller, foe, destName: dest.name, adj: '', expected: '', bonus: 0, myDelta: NaN, sellerDelta: NaN, alive: true };
    const orig = g.endTurn.bind(g);
    g.endTurn = () => {
      const r = orig();
      delete (g as any).endTurn;
      const fr = g.spawnUnit(seller, 'freight', dest.x, dest.y);
      fr.homeCityId = home.id;
      fr.commodity = 'gems';
      const opts = g.caravanOptions(fr);
      out.bonus = opts.market.bonus;
      out.ok = opts.market.ok;
      out.demanded = opts.market.demanded;
      const myGold = g.playerCiv.gold;
      const sellerGold = g.civs[seller].gold;
      out.returned = g.enterMarketplace(fr);
      out.myDelta = foreign ? g.playerCiv.gold - myGold : 0;
      out.sellerDelta = g.civs[seller].gold - sellerGold;
      out.alive = g.units.includes(fr);
      return r;
    };
    w.__epochApp.hideOverlay();
    w.__epochApp.doEndTurn();
    return out;
  }, foreign);
}

test.describe('FOREIGN-CARAVAN-SALE-MSG', () => {
  test('a foreign Freight selling in our city: named, no amounts, and our gold is untouched', async ({ page }) => {
    await tiny(page);
    const r = await saleDuringEndTurn(page, true);
    expect(r.ok).toBe(true);
    expect(r.alive).toBe(false);
    expect(r.bonus).toBeGreaterThan(0);
    // The bonus goes to the seller only (Civ II); not one coin to us.
    expect(r.myDelta).toBe(0);
    expect(r.sellerDelta).toBe(r.bonus);
    const adj = CIVS[r.seller]!.adjective;
    const line = `${adj} Freight sold Gems in ${r.destName}${r.demanded ? ' (in demand)' : ''}.`;
    expect(r.returned).toBe(line);
    const texts = await reportTexts(page);
    const all = texts.join(' | ');
    expect(all).toContain(line);
    // No unnamed "Gems sold in <our city>: N gold and N beakers." anywhere the player looks.
    expect(all).not.toMatch(/\bsold in\b/);
    expect(all).not.toMatch(new RegExp(`${r.bonus} gold|${r.bonus} beaker`));
    const log = await page.evaluate(() => (window as unknown as W).__epochGame.logEntries.map((e: any) => e.text).join(' | '));
    expect(log).toContain(line);
    expect(log).not.toMatch(/Gems sold in/);
    const notifs = await page.evaluate(() => document.body.innerText);
    expect(notifs).not.toMatch(/Gems sold in/);
  });

  test('our own Freight selling abroad: the sale line (log) is unchanged, amounts shown', async ({ page }) => {
    await tiny(page);
    const r = await saleDuringEndTurn(page, false);
    expect(r.ok).toBe(true);
    expect(r.alive).toBe(false);
    expect(r.sellerDelta).toBe(r.bonus);
    const line = `Gems sold in ${r.destName}${r.demanded ? ' (in demand)' : ''}: ${r.bonus} gold and ${r.bonus} ${r.bonus === 1 ? 'beaker' : 'beakers'}.`;
    expect(r.returned).toBe(line);
    const log = await page.evaluate(() => (window as unknown as W).__epochGame.logEntries.map((e: any) => e.text));
    expect(log).toContain(line);
  });

  test('foreign wonder help and trade routes: named, no shield / gold amounts; ours unchanged', () => {
    const { g, p, e } = headless();
    for (const row of g.map.tiles) for (const t of row) { t.terrain = 'grassland'; t.hut = false; t.river = false; }
    g.civs[p]!.met.push(e);
    g.civs[e]!.met.push(p);
    // LOG-FOG-ALLOWLIST: a rival's own city news needs an embassy.
    (g.civs[p]!.embassies ??= []).push(e);
    const adj = CIVS[e]!.adjective;
    // Wonder help in the rival's own city.
    const theirs = g.cities.find((c) => c.civId === e)!;
    theirs.production = 'pyramids' as any;
    const help = g.spawnUnit(e, 'freight', theirs.x, theirs.y);
    help.homeCityId = theirs.id;
    expect(g.helpWonder(help)).toBe(true);
    const helpLine = g.logEntries[g.logEntries.length - 1]!.text;
    expect(helpLine).toBe(`${adj} Freight helps build a wonder in ${theirs.name}.`);
    expect(helpLine).not.toMatch(/shield|\+\d/);

    // A rival trade route into our city: named, no delivery bonus.
    const mine = g.cities.find((c) => c.civId === p)!;
    const car = g.spawnUnit(e, 'caravan', mine.x, mine.y);
    car.homeCityId = theirs.id;
    car.commodity = 'gems';
    const opts = g.caravanOptions(car);
    expect(opts.trade.ok, opts.trade.reason).toBe(true);
    const before = g.civs[p]!.gold;
    const msg = g.establishTradeRoute(car);
    expect(msg).toMatch(new RegExp(`^${adj} Caravan opened a trade route from ${theirs.name} to ${mine.name} \\(Gems(, in demand)?\\)\\.$`));
    expect(msg).not.toMatch(/Delivery bonus|gold|beaker/);
    expect(g.logEntries.map((x) => x.text)).toContain(msg);
    expect(g.civs[p]!.gold).toBe(before);

    // Our own wonder help keeps its wonder name and shields.
    mine.production = 'colossus' as any;
    const own = g.spawnUnit(p, 'caravan', mine.x, mine.y);
    own.homeCityId = mine.id;
    expect(g.helpWonder(own)).toBe(true);
    expect(g.logEntries[g.logEntries.length - 1]!.text).toMatch(/^Caravan helps build .+ in .+ \(\+50 shields\)\.$/);
  });
});
