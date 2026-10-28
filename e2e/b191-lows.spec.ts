import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/** b191 (b180-15 lows). Fixture: QA's b180-14-end (T235, Caesarea at 18,11, at war with the Mongols). */
const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b180-14-end.export.json.gz', import.meta.url)));

async function loadQa(page: Page): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: 'b180-14-end.export.json', mimeType: 'application/json', buffer: SAVE });
  await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn === 235, null, { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
}

async function tileCenter(page: Page, x: number, y: number) {
  return page.evaluate(([tx, ty]) => {
    const w = window as unknown as W; const g = w.__epochGame; const r = w.__epochApp.renderer;
    const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const rect = r.canvas.getBoundingClientRect();
    return { x: rect.left + s.x, y: rect.top + s.y };
  }, [x, y]);
}

test('HOVER-ODDS-MISSING: an enemy stack under our city\'s name plate still shows the odds badge', async ({ page }) => {
  await loadQa(page);
  await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame;
    for (const u of g.units) if (u.civId === 0) u.hp = u.maxHp;
    for (let i = 0; i < 3; i++) g.spawnUnit(12, 'catapult', 19, 11).veteran = 1;
    g.selectedUnitId = 195; g.cameraX = 18; g.cameraY = 11;
    w.__epochApp.updateHUD(); w.__epochApp.requestRender();
  });
  await page.waitForTimeout(300);
  // The plate really covers that tile's centre (the bug's precondition).
  expect(await page.evaluate(() => { const w = window as unknown as W; const g = w.__epochGame; const r = w.__epochApp.renderer; const s = r.tileToScreen(19, 11, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20); return r.pickTile(s.x, s.y, g).label ?? false; })).toBe(true);
  const pt = await tileCenter(page, 19, 11);
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.move(pt.x + 1, pt.y);
  await page.waitForTimeout(700);
  const op = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.oddsPreview);
  expect(op).toMatchObject({ x: 19, y: 11 });
  expect(op.label).toMatch(/^vs /);
});

test('ATTITUDE-EMBASSY-MISMATCH: the +3 embassy line says whose embassy it is', async () => {
  const { attitudeBreakdown } = await import('../src/game/diplomacy');
  const { headless } = await import('./b176-helpers');
  const { g, p, e } = headless();
  g.civs[e]!.embassies = [p];
  g.civs[p]!.embassies = [];
  const part = attitudeBreakdown(g, e, p).parts.find((x) => x.value === 3 && /mbassy/.test(x.label));
  expect(part?.label).toContain('They have an embassy with you');
});

test('DEFEAT-FLOAT-WRONG-SPOT: the Defeat floater sits on our fight, not on a later AI battle elsewhere', async ({ page }) => {
  await tiny(page);
  const fl = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp; const p = g.config.playerCivId;
    const mine = g.cities.find((c: any) => c.civId === p);
    const ai = g.cities.find((c: any) => c.civId !== p);
    const others = g.civs.filter((c: any) => c && c.alive && c.id !== p && c.id !== ai.civId && !c.isBarbarian);
    const res = (atk: boolean) => ({
      attackerWins: atk, defenderDied: atk, attackerDied: !atk, log: 'fight',
      feedback: { attackerName: 'veteran Catapult', defenderName: 'Spearman', attack: 9, defense: 6.8, damageToAttacker: 7, damageToDefender: 10 },
    });
    a.renderer.floaters.length = 0;
    // Ours: a Catapult takes Caesarea's Spearman. Then two AIs fight at another city.
    g.recordCombat(res(true) as any, ai.civId, p, { x: mine.x, y: mine.y } as any);
    g.recordCombat(res(true) as any, ai.civId, others[0]?.id ?? 99, { x: ai.x, y: ai.y } as any);
    a.syncCombatFeedback();
    const f = a.renderer.floaters.find((x: any) => x.text === 'Defeat');
    return { f: f && [f.x, f.y], want: [mine.x, mine.y] };
  });
  expect(fl.f).toEqual(fl.want);
});

test('ENEMY-CLICK-NO-INFO: clicking a foreign unit with nothing selected opens its info card', async ({ page }) => {
  await tiny(page);
  const t = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const p = g.config.playerCivId;
    const mc = g.cities.find((c: any) => c.civId === p);
    const ai = g.cities.find((c: any) => c.civId !== p);
    let spot: any = null;
    for (let dy = -2; dy <= 2 && !spot; dy++) for (let dx = -2; dx <= 2 && !spot; dx++) {
      const x = mc.x + dx, y = mc.y + dy; const tl = g.map.tiles[y]?.[x];
      if (Math.max(Math.abs(dx), Math.abs(dy)) === 2 && tl && tl.terrain !== 'ocean' && tl.terrain !== 'coast' && !g.unitsAt(x, y).length && !g.cityAt(x, y)) spot = { x, y };
    }
    g.spawnUnit(ai.civId, 'catapult', spot.x, spot.y);
    g.refreshVision?.();
    g.selectedUnitId = null; g.cameraX = spot.x; g.cameraY = spot.y; w.__epochApp.updateHUD(); w.__epochApp.requestRender();
    return spot;
  });
  await page.waitForTimeout(300);
  const pt = await tileCenter(page, t.x, t.y);
  await page.mouse.click(pt.x, pt.y);
  const box = page.getByTestId('tile-info');
  await expect(box).toBeVisible();
  await expect(box).toContainText('Catapult');
});

test('TOAST-LINGER: a notice of this turn says "this turn", not a clock-like "now"', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.notifs.push({ id: 'b191-t', kind: 'info', text: 'The French completed Caravanserai of Envoys in Rome.' }));
  const when = page.locator('[data-notif="b191-t"] .notif-when');
  await expect(when).toHaveText('this turn');
});

test('REPORT-TITLE-OVERLAP / REPORT-COLLAPSES-AT-6: 8 events all listed, no "+2 more", and the year ribbon is off the title', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page, { moments: 'full' });
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp; const p = g.config.playerCivId;
    a.moments.showYearRibbon(g.year - 2, g.year);
    const entries = Array.from({ length: 8 }, (_, i) => ({ text: `Event number ${i + 1} for us.`, kind: 'city', turn: g.turn, civIds: [p] }));
    a.lastTurnDiff = null;
    a.showTurnReport(entries as any, g.turn);
    const list = document.querySelector('[data-testid="turn-report"] .turn-report-list') as HTMLElement;
    return {
      items: document.querySelectorAll('[data-testid="turn-report"] [data-testid="turn-report-item"]').length,
      more: document.querySelector('[data-testid="btn-turn-report-log"]')?.textContent ?? '',
      ribbon: !!document.querySelector('.mo-ribbon'),
      scrolls: list.scrollHeight > list.clientHeight + 2,
    };
  });
  expect(r.items).toBe(8);
  expect(r.more).not.toMatch(/\+\d+ more/);
  expect(r.ribbon).toBe(false);
  expect(r.scrolls).toBe(false);
});

test('PROD-ETA-MISMATCH: the map label ETA is the city window\'s (one shared calculation, Port ×1.5 for ships)', async ({ page }) => {
  await loadQa(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame;
    const c = g.cities.find((x: { id: number }) => x.id === 14)!;
    if (!c.buildings.includes('port')) c.buildings.push('port');
    c.production = 'trireme'; c.shields = 0;
    const gross = Math.max(0, g.cityYield(c).shields);
    const label = w.__epochApp.renderer.cityStatus(g, c).prodTurns;
    return { gross, label, expected: Math.ceil(40 / Math.floor(gross * 1.5)) };
  });
  expect(Math.floor(r.gross * 1.5)).toBeGreaterThan(r.gross);
  expect(r.label).toBe(r.expected);
});

test('HISTORIANS-BUILDERS-COUNT: Greatest Builders reads as points (wonders 5, improvements 1), not "wonders"', async ({ page }) => {
  await loadQa(page);
  await page.evaluate(() => { (window as unknown as W).__epochGame.turn = 250; });
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('menu-historians').click();
  const rep = page.getByTestId('historians-report');
  await expect(rep).toContainText('Greatest Builders');
  await expect(page.getByTestId('hist-val-0')).toContainText('points');
  await expect(rep).not.toContainText(/\d wonders/);
});

test('TUTORIAL-AFTER-IMPORT: an imported T235 game does not teach "First contact" / "At war" again', async ({ page }) => {
  await page.addInitScript(() => { (window as Window & { __epochTutorial?: boolean }).__epochTutorial = true; });
  await loadQa(page);
  await page.evaluate(() => { localStorage.removeItem('epoch-ii-tips'); localStorage.removeItem('epoch-ii-tutorial-seen'); });
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => (window as unknown as W).__epochApp.updateHUD());
    await page.waitForTimeout(300);
  }
  // Count now (the card times out on its own after 16s, so a polling toHaveCount(0) would pass).
  expect(await page.locator('[data-testid="tutorial-card"][data-tutorial="contact"], [data-testid="tutorial-card"][data-tutorial="war"]').count()).toBe(0);
});

test('PHILOSOPHY-CLAIMED-PROMISE: the Philosophy card stops promising a free advance once it is claimed, naming the holder', async ({ page }) => {
  await loadQa(page);
  const detail = page.getByTestId('tech-detail');
  const open = async () => {
    await page.evaluate(() => { const a = (window as unknown as W).__epochApp; a.techSelectedId = 'philosophy'; a.showTech(); });
    await expect(detail).toBeVisible();
  };
  // Old save: claimed, no holder recorded.
  await page.evaluate(() => { const g = (window as unknown as W).__epochGame; g.philosophyClaimed = true; g.philosophyClaimedBy = null; });
  await open();
  await expect(detail).toContainText('Another civilization reached Philosophy first; no free advance.');
  await expect(detail).not.toContainText('First civilization to learn it gains a free advance');
  // Fresh claim by an AI civ through the engine records and names it.
  const name = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const civ = g.civs.find((c: { id: number; alive: boolean; isBarbarian?: boolean }) => c.id !== 0 && c.alive && !c.isBarbarian && g.playerKnowsCiv(c.id))!;
    civ.techs = civ.techs.filter((t: string) => t !== 'philosophy');
    for (const t of ['literacy', 'mysticism']) if (!civ.techs.includes(t)) civ.techs.push(t);
    g.philosophyClaimed = false; g.philosophyClaimedBy = null;
    civ.researching = 'philosophy'; civ.researchProgress = 99999;
    g.processCivEconomy(civ);
    return { by: g.philosophyClaimedBy, id: civ.id };
  });
  expect(name.by).toBe(name.id);
  await open();
  await expect(detail).toContainText(/The [A-Z]\w+ reached Philosophy first; no free advance\./);
  await expect(detail).not.toContainText('First civilization to learn it gains a free advance');
});

test('COMBAT-TEXT-LOW-CONTRAST: the combat panel\'s title and damage line are readable on its parchment plate', async ({ page }) => {
  await tiny(page);
  const ratios = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp; const p = g.config.playerCivId;
    const mine = g.cities.find((c: any) => c.civId === p); const ai = g.cities.find((c: any) => c.civId !== p);
    g.recordCombat({ attackerWins: true, defenderDied: true, attackerDied: false, log: 'fight', feedback: { attackerName: 'veteran Catapult', defenderName: 'Spearman', attack: 9, defense: 6.8, damageToAttacker: 7, damageToDefender: 10 } } as any, ai.civId, p, { x: mine.x, y: mine.y } as any);
    a.syncCombatFeedback();
    const lum = (c: string) => { const m = c.match(/[\d.]+/g)!.map(Number); const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]!) + 0.7152 * f(m[1]!) + 0.0722 * f(m[2]!); };
    const bg = (e: Element | null): string => { while (e) { const b = getComputedStyle(e).backgroundColor; if (b && !/rgba\(0, 0, 0, 0\)|transparent/.test(b)) return b; e = e.parentElement; } return 'rgb(255,255,255)'; };
    return ['.combat-feedback-title', '.combat-feedback-dmg'].map((s) => {
      const e = document.querySelector(`.combat-feedback ${s}`)!; const L1 = lum(getComputedStyle(e).color), L2 = lum(bg(e));
      return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    });
  });
  for (const r of ratios) expect(r).toBeGreaterThanOrEqual(4.5);
});
