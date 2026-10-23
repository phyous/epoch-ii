import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { headless, tiny, type W } from './b176-helpers';

/** b201: save overwrite confirm, revolution prompt names The Republic, stack-kill names, Science label. */

function namedSaves(page: Page): Promise<{ name: string; turn: number }[]> {
  return page.evaluate(() => {
    const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index') || '{}') as Record<string, { name?: string; turn?: number }>;
    return Object.entries(idx).filter(([k]) => k.startsWith('epoch-ii-named-')).map(([, m]) => ({ name: m.name || '', turn: Number(m.turn) }));
  });
}

async function saveAs(page: Page, name: string) {
  await page.keyboard.press('Control+s');
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeFocused();
  await page.keyboard.type(name, { delay: 0 });
  await page.keyboard.press('Enter');
}

test.describe('SAVE-OVERWRITE-UNCONFIRMED', () => {
  test('saving onto an existing name asks first; Cancel keeps the old save, Overwrite replaces it, each with a toast', async ({ page }) => {
    await tiny(page);
    await saveAs(page, 'b182-1');
    await expect(page.getByTestId('ui-toast').filter({ hasText: 'Saved “b182-1”' })).toBeVisible();
    expect(await namedSaves(page)).toEqual([{ name: 'b182-1', turn: await page.evaluate(() => (window as unknown as W).__epochGame.turn) }]);
    const t0 = (await namedSaves(page))[0]!.turn;
    await page.keyboard.press('Escape');
    await page.evaluate(() => { (window as unknown as W).__epochGame.turn += 5; });
    // Same name, different case: must not overwrite without a confirm.
    await saveAs(page, 'B182-1');
    const dlg = page.getByTestId('save-overwrite-confirm');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('Overwrite “b182-1”?');
    expect((await namedSaves(page))[0]!.turn).toBe(t0);
    await page.getByTestId('save-overwrite-confirm-no').click();
    await expect(page.getByTestId('ui-toast').filter({ hasText: 'Not saved' })).toBeVisible();
    expect(await namedSaves(page)).toEqual([{ name: 'b182-1', turn: t0 }]);
    await expect(page.getByTestId('save-name-input')).toHaveValue('B182-1');
    await page.getByTestId('save-name-input').focus();
    await page.keyboard.press('Enter');
    await page.getByTestId('save-overwrite-confirm-yes').click();
    await expect(page.getByTestId('ui-toast').filter({ hasText: 'Saved “B182-1”' })).toBeVisible();
    const after = await namedSaves(page);
    expect(after).toHaveLength(1);
    expect(after[0]!.turn).toBe(t0 + 5);
  });

  test('a fast-typed new name saves whole, with one Saved toast and no confirm', async ({ page }) => {
    await tiny(page);
    await saveAs(page, 'b182-11-on166-end');
    await expect(page.getByTestId('ui-toast').filter({ hasText: 'Saved “b182-11-on166-end”' })).toBeVisible();
    await expect(page.getByTestId('save-overwrite-confirm')).toHaveCount(0);
    expect((await namedSaves(page)).map((s) => s.name)).toEqual(['b182-11-on166-end']);
  });
});

test('REVOLUTION-NAMES-SENATE: the Republic revolution prompt names The Republic', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame;
    const civ = g.playerCiv;
    civ.government = 'autocracy'; civ.anarchyTurns = 0;
    civ.techs = [...new Set([...civ.techs, 'code_of_laws', 'literacy', 'the_republic'])];
    g.knownGovernments = ['autocracy', 'monarchy']; g.pendingPrompts = [];
    g.checkGovernmentPrompt();
    w.__epochApp.maybeShowEnginePrompt();
  });
  const p = page.getByTestId('revolution-prompt');
  await expect(p).toBeVisible();
  await expect(p.locator('.prompt-lead')).toContainText('adopt Senate (The Republic)');
  expect(await page.evaluate(() => (window as unknown as W).__epochGame.pendingPrompts[0].text)).toContain('The Republic');
});

test.describe('STACK-KILL-UNCLEAR', () => {
  function setup(extra: string[]) {
    const { g, p, e } = headless();
    const gg = g as any;
    const city = g.cities.find((c) => c.civId === p)!;
    let spot: { x: number; y: number } | null = null;
    for (let dy = -4; dy <= 4 && !spot; dy++) for (let dx = -4; dx <= 4 && !spot; dx++) {
      const x = city.x + dx, y = city.y + dy;
      const t = gg.map.tiles[y]?.[x], t2 = gg.map.tiles[y]?.[x + 1];
      if (t?.terrain === 'grassland' && t2 && t2.terrain !== 'ocean' && !t.improvement && Math.abs(dx) > 1 && !g.cityAt(x, y) && !g.cityAt(x + 1, y) && !gg.unitsAt(x, y).length && !gg.unitsAt(x + 1, y).length) spot = { x, y };
    }
    const s = spot!;
    const mine = [gg.spawnUnit(p, 'spearman', s.x, s.y), ...extra.map((t) => gg.spawnUnit(p, t, s.x, s.y))];
    for (const u of mine) u.hp = 1;
    const arm = gg.spawnUnit(e, 'armor', s.x + 1, s.y);
    const before = gg.units.filter((u: any) => u.civId === p).length;
    expect(g.tryAttack(arm, s.x, s.y)).toBe(true);
    const removed = before - gg.units.filter((u: any) => u.civId === p).length;
    const log = String(gg.logEntries.at(-1)?.text ?? '');
    return { removed, log };
  }
  test('a stack kill names what fell, and the count equals the units removed', () => {
    const r = setup(['warrior', 'warrior', 'archer', 'catapult']);
    expect(r.removed).toBe(5);
    expect(r.log).toContain('(5 units lost: Spearman, 2 Warriors, Archer, Catapult)');
  });
  test('a lone Spearman reports no stack loss', () => {
    const r = setup([]);
    expect(r.removed).toBe(1);
    expect(r.log).not.toMatch(/units lost/);
  });
});

const SAVE = gunzipSync(readFileSync(new URL('./fixtures/b182-10-on164.export.json.gz', import.meta.url)));
for (const vp of [{ width: 1280, height: 800 }, { width: 1024, height: 768 }]) {
  test(`SCIENCE-LABEL-CLIPPED (b201): Monarchy / Monotheism show whole on a real save (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.addInitScript(() => { localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true })); localStorage.setItem('epoch-ii-coach-dismissed', '1'); localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true })); });
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => (window as any).__epochApp.showSaves());
    await page.getByTestId('import-save').waitFor({ state: 'attached' });
    await page.evaluate(() => { HTMLInputElement.prototype.click = function () {}; (document.querySelector('[data-testid="import-save"]') as HTMLElement).click(); });
    await page.locator('#import-file-input').setInputFiles({ name: 'r.json', mimeType: 'application/json', buffer: SAVE });
    await page.getByTestId('load-confirm-yes').click({ timeout: 15_000 });
    await page.waitForFunction(() => (window as any).__epochGame?.turn === 171);
    for (const id of ['monarchy', 'monotheism']) {
      await page.evaluate((id) => { const a = (window as any).__epochApp, c = (window as any).__epochGame.playerCiv; c.techs = c.techs.filter((t: string) => t !== id); c.researching = id; a.hideOverlay?.(); a.syncHudResearch(); }, id);
      const fits = (sel: string) => page.locator(sel).evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
      await expect(page.locator('.hud-science-label')).toHaveText(id === 'monarchy' ? 'Monarchy' : 'Monotheism');
      expect(await fits('.hud-science-label')).toBe(true);
      await page.evaluate(() => (window as any).__epochApp.showAdvisors('overview'));
      await expect(page.locator('[data-testid="kpi-research"] .kpi-l')).toHaveText(id === 'monarchy' ? 'Monarchy' : 'Monotheism');
      expect(await fits('[data-testid="kpi-research"] .kpi-l')).toBe(true);
    }
  });
}
