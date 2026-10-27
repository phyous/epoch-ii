import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { type W } from './b176-helpers';
import { loadExport } from './b204-helpers';

/** b212: Settler Goto "Too close" noise on a pollution job; the research picker ending the turn. */

const B28 = () => readFileSync('e2e/fixtures/b183-28-end.export.json.gz');

test('SETTLER-GOTO-TOO-CLOSE-NOISE: a Settler sent to clean pollution beside a city gets no "Too close" line', async ({ page }) => {
  await loadExport(page, B28(), 500);
  await page.keyboard.press('Escape');
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const p = g.config.playerCivId;
    const city = g.cities.find((c: any) => c.civId === p);
    const W2 = g.map.width;
    const tile = (x: number, y: number) => g.map.tiles[y]?.[((x % W2) + W2) % W2];
    // a land tile next to the city, polluted; a settler 3 tiles away
    let goal: [number, number] | null = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const t = tile(city.x + dx, city.y + dy);
      if (t && t.terrain !== 'ocean' && !g.units.some((u: any) => u.x === city.x + dx && u.y === city.y + dy && u.civId !== p)) { goal = [city.x + dx, city.y + dy]; break; }
    }
    const [gx, gy] = goal!;
    tile(gx, gy).pollution = true;
    const s = g.spawnUnit(p, 'settler', city.x, city.y);
    s.movesLeft = 3;
    const mark = new Set(g.logEntries);
    g.setGoto(s, gx, gy);
    for (let i = 0; i < 4 && s.orders === 'goto'; i++) { s.movesLeft = 3; g.advanceGoto(s); }
    const lines = g.logEntries.filter((e: any) => !mark.has(e)).map((e: any) => e.text).filter((t: string) => /Goto|arrived/.test(t));
    return { lines, at: s.x === gx && s.y === gy, dbg: [s.x - city.x, s.y - city.y, gx - city.x, gy - city.y, s.orders] };
  });
  expect(r.lines.length, JSON.stringify(r)).toBeGreaterThan(0);
  for (const l of r.lines) expect(l).not.toContain('Too close');
});

test('RESEARCH-PICKER-ENDS-TURN: an End Turn press queued during the cards, Enter, Shift+Enter or the disc never end the turn under the research picker', async ({ page }) => {
  await loadExport(page, B28(), 500);
  await page.keyboard.press('Escape');
  const t0 = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    a.hideOverlay?.();
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'warrior';
    g.playerProductionIdleQueue = [];
    for (const u of g.units) if (u.civId === g.config.playerCivId) { u.fortified = true; u.movesLeft = 0; }
    a.updateHUD();
    // The picker a discovery opens (research still set by the goal), then the queued press.
    a.showSciencePicker(g.playerCiv.techs[g.playerCiv.techs.length - 1]);
    a.moments.endTurnPending = true;
    a.moments.flushEndTurn();
    return g.turn;
  });
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+Enter');
  await page.evaluate(() => (window as unknown as W).__epochApp.onEndTurnPressed(null, 'header'));
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    return { turn: a.game.turn, picker: !!document.querySelector('[data-testid="science-picker"]') };
  });
  expect(r.turn).toBe(t0);
  expect(r.picker).toBe(true);
});

test('LOG-TURN-SECTION-DROPPED: a full log trims oldest-first and never drops the previous turn', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/qa176-end.export.json.gz'), 525);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame as any;
    const p = g.config.playerCivId;
    const T = g.turn;
    g.logEntries = [];
    for (let i = 0; i < 268; i++) g.logEntries.push({ turn: 300 + Math.floor(i / 4), text: `Old own line ${i}.`, kind: 'info', civIds: [p] });
    // The previous turn: routine lines (no civ of ours), like "Canton built Engineers".
    for (let i = 0; i < 4; i++) g.logEntries.push({ turn: T - 1, text: `Prev turn line ${i}.`, kind: 'info', civIds: [1] , seen: true });
    for (let i = 0; i < 20; i++) g.log(`This turn line ${i}.`, 'info', undefined, [p]);
    const prev = g.logEntries.filter((e: any) => e.turn === T - 1).length;
    const oldest = g.logEntries[0].text;
    return { prev, oldest, n: g.logEntries.length, now: g.logEntries.filter((e: any) => e.turn === T).length };
  });
  expect(r.prev).toBe(4);
  expect(r.now).toBe(20);
  expect(r.oldest).not.toBe('Old own line 0.');
  expect(r.n).toBeLessThanOrEqual(270);
});

test('MIL-ATTENTION-BARBARIANS: Military names the barbarians when they are the only war', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/qa176-end.export.json.gz'), 525);
  await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors());
  await expect(page.getByText('At war with: only the Barbarians (no civilization)')).toBeVisible();
  await expect(page.getByText(/without a garrison: Pompeii \(Barbarians are hostile\)\./)).toBeVisible();
});
