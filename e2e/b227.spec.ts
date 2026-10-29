/**
 * b227 QA items on b183 / qa192 (T715) and qa193 (T728).
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

const T715 = () => readFileSync(new URL('./fixtures/qa192-b183-t715.export.json.gz', import.meta.url));
const T728 = () => readFileSync(new URL('./fixtures/qa193-b183-t728.export.json.gz', import.meta.url));
const load = async (page: Page, which: 715 | 728 = 715, mutate?: (d: any) => void) => {
  test.setTimeout(120_000);
  await loadExport(page, which === 715 ? T715() : T728(), which, mutate);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};
const openCity = (page: Page, name: string) => page.evaluate((n) => {
  const a = (window as any).__epochApp; const g = a.game;
  const c = g.cities.find((x: any) => x.name === n); g.selectedCityId = c.id; a.showCity(); return c.id as number;
}, name);
const alive = (page: Page, id: number) => page.evaluate((i) => (window as any).__epochGame.units.some((u: any) => u.id === i), id);

test("b227 #1: the city screen's Units-present Confirm counts down, and a second ordinary click ~5 s and ~9 s later disbands", async ({ page }) => {
  await load(page);
  await openCity(page, 'Neapolis');
  const id = await page.evaluate(() => {
    const g = (window as any).__epochGame; const c = g.cities.find((x: any) => x.name === 'Neapolis');
    return g.units.find((x: any) => x.x === c.x && x.y === c.y && x.typeId === 'catapult').id as number;
  });
  const b = page.locator(`[data-testid="present-disband"][data-unit-id="${id}"]`);
  await b.click();
  await expect(b).toHaveText(/^Confirm \(12s\)$/);
  await page.waitForTimeout(2_200);
  await expect(b).toHaveText(/^Confirm \((9|10)s\)$/);
  // The pointer rests on Confirm past the 12 s window (QA's screenshots between clicks).
  await page.waitForTimeout(11_000);
  await expect(b).toHaveText('Confirm?');
  expect(await alive(page, id)).toBe(true);
  await b.click();
  await expect.poll(() => alive(page, id)).toBe(false);
});

test('b227 #2: a city that grows into a size it cannot feed says so in one consistent line (Ravenna T712)', async ({ page }) => {
  await load(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const c = g.cities.find((x: any) => x.name === 'Ravenna');
    // One turn before T712: size 8 with a full-but-one food box.
    c.size = 8; c.worked = c.worked.slice(0, 8); c.celebrating = false;
    c.food = 10_000;
    g.endTurn();
    const lines = g.logEntries.filter((e: any) => e.turn === g.logTurn() && /Ravenna/.test(e.text)).map((e: any) => e.text);
    return { size: c.size, lines, warn: a.foresightWarnings().map((w: any) => w.text).filter((t: string) => /Ravenna/.test(t)) };
  });
  expect(r.size).toBe(9);
  const starve = [...r.lines, ...r.warn].find((t: string) => /Ravenna is starving/.test(t));
  expect(starve, JSON.stringify(r)).toBeTruthy();
  expect(starve).toMatch(/Ravenna is starving \(-\d+ food\/turn\) since it grew to size 9: .* shrink back to size 8 in \d+ turns/);
});

test('b227 #3: over 10 real End Turns the standing advisor lines (no spare shields, Barbarians, no garrison) are reported at most once each', async ({ page }) => {
  await load(page);
  test.setTimeout(240_000);
  const seen: Record<string, number[]> = {};
  for (let i = 0; i < 10; i++) {
    const t0 = await page.evaluate(() => (window as any).__epochGame.turn);
    await page.evaluate(() => { const a = (window as any).__epochApp; a.hideOverlay?.(); a.doEndTurnNow(); });
    await page.waitForFunction((t) => (window as any).__epochGame.turn > t, t0, { timeout: 30_000 });
    await page.waitForTimeout(300);
    const text = await page.evaluate(() => (document.querySelector('[data-testid="turn-report"]') as HTMLElement | null)?.innerText ?? '');
    for (const k of ['make no spare shields', 'Barbarians are always hostile', 'without a garrison']) if (text.includes(k)) (seen[k] ??= []).push(t0 + 1);
  }
  console.log("b227#3", JSON.stringify(seen));
  for (const [k, turns] of Object.entries(seen)) expect(turns.length, `${k} at ${turns}`).toBeLessThanOrEqual(1);
});

test("b227 #5: right after buying, the HUD city card says the build is bought (ready at turn end), not 'Size 9 · Bank' as if built", async ({ page }) => {
  await load(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const c = g.cities.find((x: any) => x.name === 'Antium');
    const before = c.buildings.includes('bank');
    const res = g.buyProduction(c);
    g.selectedUnitId = null; g.selectedCityId = c.id; a.hideOverlay?.(); a.updateHUD();
    const txt = [...document.querySelectorAll('[data-testid="orders-city-prod"], .act-sum-stats')].map((e) => (e as HTMLElement).textContent).filter(Boolean);
    return { before, ok: res.ok, txt };
  });
  expect(r.before).toBe(false);
  expect(r.ok).toBe(true);
  expect(r.txt.length).toBeGreaterThan(0);
  for (const t of r.txt) expect(t).toMatch(/Bank \(bought, ready at turn end\)/);
});

test('b227 #6: the climate card waits for the Science Advisor to close, and does not say "0 coastal tiles flooded"', async ({ page }) => {
  await load(page);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.showSciencePicker ? a.showSciencePicker() : a.showTech();
    g.pendingWorldEvent = { kind: 'warming', desert: 6, flooded: 0, nearPlayer: 2, polluted: 71 };
    a.showWorldEventCard();
    return { overlay: !document.querySelector('[data-testid="overlay"]')!.classList.contains('hidden'), card: !!document.querySelector('[data-testid="world-event-card"]') };
  });
  expect(r.overlay).toBe(true);
  expect(r.card).toBe(false);
  await page.waitForTimeout(600);
  await expect(page.getByTestId('world-event-card')).toHaveCount(0);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay());
  await expect(page.getByTestId('world-event-card')).toBeVisible();
  const s = await page.getByTestId('world-event-card-summary').innerText();
  expect(s).toContain('6 fertile tiles turned to desert or swamp.');
  expect(s).not.toMatch(/\b0 coastal/);
});

const endTurn = async (page: Page) => {
  const t0 = await page.evaluate(() => { const a = (window as any).__epochApp; a.hideOverlay?.(); a.doEndTurnNow(); return a.game.turn as number; });
  for (let k = 0; k < 80 && (await page.evaluate(() => (window as any).__epochGame.turn)) <= t0; k++) {
    await page.evaluate(() => {
      const b = document.querySelector('[data-testid="overlay"]:not(.hidden) [data-prod-id], [data-testid="overlay"]:not(.hidden) .prod-item') as HTMLElement | null;
      if (b) b.click(); else if (!document.querySelector('[data-testid="turn-report"]:not(.hidden)')) (window as any).__epochApp.hideOverlay?.();
    });
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(800);
};

test('b227 #7: a bought build is told once ("Antium built Bank."), report lines are not shown twice on screen, and "a Chinese Engineers unit"', async ({ page }) => {
  await load(page);
  await page.evaluate(() => { const g = (window as any).__epochGame; g.hurryProduction(g.cities.find((x: any) => x.name === 'Antium').id); });
  await endTurn(page);
  const rep = await page.locator('[data-testid="turn-report"] .turn-report-text').allTextContents();
  expect(rep.some((t) => t.startsWith('Antium built Bank'))).toBe(true);
  expect(rep.some((t) => t.startsWith('Bought: Bank in Antium'))).toBe(false);
  // Its stack copy waits behind the report, and is there once the report closes.
  const chip = page.locator('[data-testid="notif"]', { hasText: 'Antium built Bank' });
  await expect(chip).toHaveCount(1);
  await expect(chip).toBeHidden();
  await page.evaluate(() => (window as any).__epochApp.hideTurnReport());
  await expect(chip).toBeVisible();
  // Article for a plural-named unit.
  const label = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const pompeii = g.cities.find((c: any) => c.name === 'Pompeii');
    const chinese = g.civs.findIndex((c: any) => c && /Chin/.test(String(c.name ?? c.civName ?? '')));
    const civId = chinese >= 0 ? chinese : g.units.find((u: any) => u.typeId === 'engineers' && u.civId !== g.config.playerCivId)?.civId;
    const u = g.spawnUnit(civId, 'engineers', pompeii.x - 1, pompeii.y + 1);
    const out = a.unitOnTileLabel(pompeii, u.x, u.y, true);
    g.units = g.units.filter((x: any) => x !== u);
    return out;
  });
  expect(label).toMatch(/^An? \w+ Engineers unit$/);
});

test('b227 #8: the Mao audience cease-fire row does not read as a running truce when not at war', async ({ page }) => {
  await load(page, 728);
  const id = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    const id = g.civs.findIndex((c: any, i: number) => c && i !== g.config.playerCivId && /Mao/.test(g.leaderOf(i) ?? ''));
    a.showDiplo();
    return id;
  });
  expect(id).toBeGreaterThan(0);
  await page.getByTestId(`diplo-meet-${id}`).click();
  const m = page.getByTestId('diplo-meeting');
  await expect(m).toBeVisible();
  await expect(m).not.toContainText('16 turns without fighting');
  await expect(m).not.toContainText('no treaty stands');
});

for (const turn of [715, 728] as const) {
  test(`b227 #9/#10: no adviser recommends a build that never finishes (T${turn})`, async ({ page }) => {
    await load(page, turn);
    const names: string[] = await page.evaluate(() => { const g = (window as any).__epochGame; return g.cities.filter((x: any) => x.civId === g.config.playerCivId).map((c: any) => c.name); });
    const stuck: string[] = []; const bad: string[] = [];
    for (const n of names) {
      await openCity(page, n);
      const r = await page.evaluate((name) => {
        const a = (window as any).__epochApp; const g = a.game;
        const c = g.cities.find((x: any) => x.name === name);
        const ids = [...new Set([...document.querySelectorAll('[data-testid^="prod-advice-"]')].map((e) => e.getAttribute('data-testid')!.slice('prod-advice-'.length)))];
        const isUnit = (id: string) => { try { return !!g.getUnitType(id)?.domain; } catch { return false; } };
        const never = ids.filter((id) => g.cityNetShields(c, g.cityYield(c), id) <= 0 || (isUnit(id) && !!g.unitSupportWarning(c, id)));
        a.hideOverlay?.();
        return { stuck: g.cityNetShields(c, g.cityYield(c), null) <= 0, never };
      }, n);
      if (r.stuck) stuck.push(n);
      bad.push(...r.never.map((id) => `${n}:${id}`));
    }
    console.log(turn, JSON.stringify({ stuck, bad }));
    expect(stuck.length).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });
}

test('b227 #12: the Science Advisor lists what Rocketry opens from the same source as the science dialog (incl. Nuclear Missile)', async ({ page }) => {
  await load(page, 715);
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game; const civ = g.playerCiv;
    civ.researching = 'rocketry'; civ.researchGoal = null;
  });
  const html: string = await page.evaluate(() => (window as any).__epochApp.techAdviceHtml());
  expect(html).toContain('Rocketry opens');
  const line = html.match(/Rocketry opens [^.]*\./)![0];
  for (const n of ['Shield Cruiser', 'Cruise Missile', 'Nuclear Missile', 'Flak Battery']) expect(line).toContain(n);
});

test('b227 (b226 check): the Domestic Advisor on the Government screen does not say "we are at war" (only Barbarians)', async ({ page }) => {
  await load(page, 715);
  await page.evaluate(() => (window as any).__epochApp.showGov());
  const adv = page.getByTestId('gov-advice');
  if (await adv.count()) await expect(adv).not.toContainText(/at war/i);
  await expect(page.getByTestId('overlay')).not.toContainText(/we are at war/i);
});
