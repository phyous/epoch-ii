import { test, expect } from '@playwright/test';
import { headless, tiny, type W } from './b176-helpers';

/**
 * b190 (b180-13 lows):
 *  PHILOSOPHY-NO-BONUS-SILENT  Philosophy learned after another civ took its free advance says so
 *                              ("The X reached Philosophy first; no free advance."), in the log and
 *                              in the tech picker / card text, instead of promising the bonus.
 *  HISTORIANS-EATS-END-TURN    End Turn pressed while the historians' report is up closes it and
 *                              ends the turn: no second press.
 */

test('PHILOSOPHY-NO-BONUS-SILENT: a late Philosophy says who reached it first, and no advance is granted', () => {
  const { g, p, e } = headless();
  const ai = g.civs[e]!;
  const me = g.civs[p]!;
  for (const t of ['alphabet', 'code_of_laws', 'writing', 'literacy', 'ceremonial_burial', 'mysticism']) {
    if (!me.techs.includes(t)) me.techs.push(t);
    if (!ai.techs.includes(t)) ai.techs.push(t);
  }
  if (!me.met.includes(e)) me.met.push(e);
  // The AI gets there first and takes the free advance.
  expect(g.philosophyClaimed).toBe(false);
  for (const c of [ai, me]) c.techs = c.techs.filter((t) => t !== 'philosophy');
  ai.researching = 'philosophy';
  ai.researchProgress = 1e6;
  g.processCivEconomy(ai);
  expect(ai.techs).toContain('philosophy');
  expect(g.philosophyClaimedBy).toBe(e);
  const note = g.philosophyFirstNote(p);
  expect(note).toMatch(/^The \w+ reached Philosophy first; no free advance\.$/);
  // Then the player.
  const before = me.techs.length;
  me.researching = 'philosophy';
  me.researchProgress = 1e6;
  g.processCivEconomy(me);
  expect(me.techs).toContain('philosophy');
  expect(me.techs.length).toBe(before + 1);
  expect(g.logEntries.some((l) => l.text === note)).toBe(true);
});

test('HISTORIANS-EATS-END-TURN: End Turn pressed over the historians report ends the turn once it closes', async ({ page }) => {
  await tiny(page, { moments: 'full' });
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    g.turn = 199;
    // Only the historians' card (no era / palace cards in between).
    const m = w.__epochApp.moments;
    const o = m.collect.bind(m);
    m.collect = (b: unknown, md: unknown) => o(b, md).filter((x: any) => x.kind === 'historians');
    (window as any).__idle = () => { for (const u of g.units) if (u.civId === g.config.playerCivId) { u.movesLeft = 0; u.fortified = true; u.orders = 'fortify'; } };
    (window as any).__idle();
  });
  await page.getByTestId('btn-endturn').click();
  await page.getByTestId('moment-continue').waitFor();
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as any).__idle());
  expect(await page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(200);
  const bb = (await page.getByTestId('btn-endturn').boundingBox())!;
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn), { timeout: 15_000 }).toBe(201);
});

test('ODDS-VET-STAR: the odds badge spells out a veteran defender ("vs veteran X"), no "X*"', async ({ page }) => {
  await tiny(page);
  const label = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp; const p = g.config.playerCivId;
    const ec = g.cities.find((c: any) => c.civId !== p);
    for (const d of g.units.filter((x: any) => x.x === ec.x && x.y === ec.y)) d.veteran = true;
    const u = g.spawnUnit(p, 'archer', ec.x - 1, ec.y); g.selectedUnitId = u.id;
    return a.attackPreviewAt(ec.x, ec.y, true)?.label as string;
  });
  expect(label).toMatch(/^vs veteran \S/);
  expect(label).not.toContain('*');
});
