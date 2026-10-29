import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { getGovernment } from '../src/game/government';
import { headless, tiny, type W } from './b176-helpers';

/** b203: diplomacy Cease-fire wording with no treaty; Senate named with The Republic. */
async function meet(page: import('@playwright/test').Page, setup: 'none' | 'war', gov: string) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page);
  const id = await page.evaluate(([setup, gov]) => {
    const g = (window as unknown as W).__epochGame; const p = g.config.playerCivId; const me = g.civs[p];
    const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian && c.inGame);
    if (!me.met.includes(ai.id)) me.met.push(ai.id);
    if (!ai.met.includes(p)) ai.met.push(p);
    ai.government = gov; ai.anarchyTurns = 0;
    me.atWar = me.atWar.filter((x: number) => x !== ai.id); ai.atWar = ai.atWar.filter((x: number) => x !== p);
    if (setup === 'war') { me.atWar.push(ai.id); ai.atWar.push(p); }
    (window as unknown as W).__epochApp.updateHUD();
    return ai.id as number;
  }, [setup, gov]);
  await page.evaluate(() => (window as unknown as W).__epochApp.showDiplo());
  await page.getByTestId(`diplo-meet-${id}`).click();
  await expect(page.getByTestId('diplo-meeting')).toBeVisible();
}

test('CEASEFIRE-GREYED-AT-WAR: with no treaty, Cease-fire says why (not at war) and points at peace', async ({ page }) => {
  await meet(page, 'none', 'monarchy');
  await expect(page.getByTestId('dm-treaty')).toHaveText('No treaty');
  const cf = page.getByTestId('dm-ceasefire');
  await expect(cf).toBeDisabled();
  await expect(page.getByTestId('diplo-meeting')).toContainText('You are not at war, so there is nothing to pause; propose peace instead');
  await expect(page.getByTestId('dm-peace')).toBeEnabled();
});

test('CEASEFIRE-GREYED-AT-WAR: at war, Cease-fire is offered', async ({ page }) => {
  await meet(page, 'war', 'monarchy');
  await expect(page.getByTestId('dm-treaty')).toHaveText('At war');
  await expect(page.getByTestId('dm-ceasefire')).toBeEnabled();
});

test('DIPLO-GOV-SENATE: a Republic reads "The Republic" in the meeting (Civ II name)', async ({ page }) => {
  await meet(page, 'none', 'senate');
  await expect(page.getByTestId('dm-government')).toHaveText('The Republic');
});

test('CIV2-GOV-NAMES: every government carries its Civ II name', () => {
  const names = ['autocracy', 'monarchy', 'senate', 'commonwealth', 'collective', 'creed'].map((id) => getGovernment(id as any).name);
  expect(names).toEqual(['Despotism', 'Monarchy', 'The Republic', 'Democracy', 'Communism', 'Fundamentalism']);
});

test('CIV2-GOV-NAMES: the Democracy revolution prompt reads "adopt Democracy?"', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame;
    const civ = g.playerCiv;
    civ.government = 'autocracy'; civ.anarchyTurns = 0;
    civ.techs = [...new Set([...civ.techs, 'code_of_laws', 'literacy', 'the_republic', 'banking', 'invention', 'democracy'])];
    g.knownGovernments = ['autocracy', 'monarchy', 'senate']; g.pendingPrompts = [];
    g.checkGovernmentPrompt();
    w.__epochApp.maybeShowEnginePrompt();
  });
  const p = page.getByTestId('revolution-prompt');
  await expect(p).toBeVisible();
  await expect(p.locator('.prompt-lead')).toContainText('adopt Democracy?');
});

test('CIV2-GOV-NAMES: the Intelligence advisor names The Republic', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const p = g.config.playerCivId; const me = g.civs[p];
    const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian && c.inGame);
    if (!me.met.includes(ai.id)) me.met.push(ai.id);
    if (!me.embassies.includes(ai.id)) me.embassies.push(ai.id);
    ai.government = 'senate'; ai.anarchyTurns = 0;
    w.__epochApp.showAdvisors('intel');
  });
  await expect(page.getByTestId('intel-gov').first()).toHaveText('The Republic');
});

const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b182-10-on164.export.json.gz', import.meta.url)));
async function picker(page: import('@playwright/test').Page) {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    const w = window as any; const a = w.__epochApp; w.__toasts = [];
    const orig = a.showToast.bind(a); a.showToast = (t: string, ...r: unknown[]) => { w.__toasts.push(t); return orig(t, ...r); };
    HTMLInputElement.prototype.click = function () { w.__pick = this; };
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
}
/** Pick the file the first picker got again, through a fresh Import click (same name, size and date). */
async function pickAgain(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const w = window as any; const f = w.__pick.files[0] as File;
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
    const dt = new DataTransfer(); dt.items.add(f);
    w.__pick.files = dt.files; w.__pick.dispatchEvent(new Event('change'));
  });
}
test.describe('IMPORT-DEDUPE-GAP', () => {
  test('a bad file picked again is read again (two error toasts), not silently skipped', async ({ page }) => {
    await picker(page);
    await page.locator('#import-file-input').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('not a save') });
    await page.waitForFunction(() => (window as any).__toasts.length === 1);
    await pickAgain(page);
    await page.waitForFunction(() => (window as any).__toasts.length === 2, null, { timeout: 5000 });
    const t = await page.evaluate(() => (window as any).__toasts as string[]);
    expect(t[1]).toBe(t[0]);
    expect(t[1]).not.toBe('Already imported');
  });
  test('a skipped duplicate of a good file toasts "Already imported"', async ({ page }) => {
    await picker(page);
    await page.locator('#import-file-input').setInputFiles({ name: 'r.json', mimeType: 'application/json', buffer: SAVE });
    await pickAgain(page);
    await page.waitForFunction(() => (window as any).__toasts.includes('Already imported'), null, { timeout: 5000 });
  });
});

test.describe('GOTO-NEVER-RESOLVES', () => {
  function stage(stall: number) {
    const { g, p } = headless();
    const gg = g as any;
    const s0 = g.units.find((x) => x.civId === p)!;
    const u = gg.spawnUnit(p, 'warrior', s0.x, s0.y);
    const goal = { x: u.x + 3, y: u.y };
    gg.sameLandmass = () => true;
    for (let x = u.x + 1; x <= goal.x; x++) gg.map.tiles[u.y][x].explored[p] = false;
    u.orders = 'goto';
    u.gotoPath = [{ x: u.x + 1, y: u.y }, { x: u.x + 2, y: u.y }, goal];
    u.gotoLen = 3; u.gotoBest = 3; u.gotoStall = stall; u.gotoTurn = g.turn - 1;
    return { g, gg, u };
  }
  test('a same-landmass Goto with no progress for 2x the stall limit reports it is stuck, in the "N tiles short of its Goto near X: reason" form', () => {
    const { g, gg, u } = stage(7);
    const mark = g.logEntries.length;
    expect(gg.gotoGivesUp(u, true)).toBe(false); // it always has a way there: it keeps looking
    const lines = g.logEntries.slice(mark).map((e: any) => e.text);
    expect(lines.some((t: string) => /^Warrior is 3 tiles short of its Goto (?:near|in) .+: no progress in 8 turns through the unexplored land; still looking for a way round\.$/.test(t))).toBe(true);
  });
  test('the stuck report is said once, not every turn', () => {
    const { g, gg, u } = stage(8);
    const mark = g.logEntries.length;
    gg.gotoGivesUp(u, true);
    expect(g.logEntries.slice(mark).some((e: any) => /short of its Goto/.test(e.text))).toBe(false);
  });
  test('a give-up off the landmass uses the "stopped N tiles short of its Goto near X: reason" form', () => {
    const { gg, u } = stage(4);
    expect(gg.gotoGiveUpLine(u, u.gotoPath[2], false)).toMatch(/^Warrior stopped 3 tiles short of its Goto (?:near|in) .+: no way there has turned up through the unexplored land \(4 turns without progress\)\.$/);
  });
});
