import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

/** b213: End Turn and the Later hold, prompts over the menu, starvation warnings in the Log, Science Later. */
type W = { __epochApp?: unknown };
const B32 = () => readFileSync('e2e/fixtures/b183-32-end.export.json.gz');

/** Record every production prompt lead the page shows. */
async function watchPrompts(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const w = window as any;
    w.__leads = [];
    new MutationObserver(() => {
      const el = document.querySelector('[data-testid="production-picker"] .science-picker-lead, [data-testid="production-picker"] [data-testid="production-picker-lead"]') as HTMLElement | null;
      const t = (document.querySelector('[data-testid="production-picker"]') as HTMLElement | null)?.innerText.match(/[A-Z][a-z]+ (finished [^.]+\.|is idle\.) What shall we [a-z ]+\?/)?.[0] ?? el?.innerText;
      if (t && w.__leads[w.__leads.length - 1] !== t) w.__leads.push(t);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
}

test('END-TURN-PROMPT-HOLD: Menu > End Turn asks an idle city once, never re-asks one put off with Later, and ends the turn', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await watchPrompts(page);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); a.maybeShowProductionPicker(true); });
  await expect(page.getByText(/Antium .*What shall we/).first()).toBeVisible();
  await page.getByTestId('production-later').click();
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).menuEndTurn());
  // Athens (not yet asked) is asked once …
  await expect(page.getByText(/Athens .*What shall we/).first()).toBeVisible();
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).beginProductionFromPicker('coinage'));
  // … then the turn ends, Antium is not asked again.
  await page.waitForFunction(() => (window as any).__epochGame.turn === 566, null, { timeout: 30_000 });
  const leads: string[] = await page.evaluate(() => (window as any).__leads);
  expect(leads.filter((l) => /^Antium/.test(l)).length, leads.join(' | ')).toBe(1);
});

test('END-TURN-PROMPT-LATER: answering End Turn\'s prompt with Later ends the turn', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); a.menuEndTurn(); });
  for (let i = 0; i < 4; i++) {
    const later = page.getByTestId('production-later');
    if (!(await later.isVisible().catch(() => false))) break;
    await later.click();
    await page.waitForTimeout(150);
  }
  await page.waitForFunction(() => (window as any).__epochGame.turn === 566, null, { timeout: 30_000 });
});

test('PROMPT-OVER-MENU: no production prompt path opens over the open menu; it shows once the menu closes', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); });
  await page.getByTestId('btn-menu').click();
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  // The End-Turn / mid-turn paths call it with no arguments.
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).maybeShowProductionPicker());
  await page.waitForTimeout(300);
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('production-later')).toBeHidden();
  await page.getByTestId('btn-menu').click();
  await expect(page.getByTestId('production-later')).toBeVisible();
});

test('STARVE-WARN-LOGGED: a blocked-tile starvation warning is in the Log once per city, again only when it changes', async ({ page }) => {
  test.setTimeout(180_000);
  await loadExport(page, readFileSync('e2e/fixtures/qa176-end.export.json.gz'), 525);
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    for (let i = 0; i < 8; i++) g.endTurn();
    const warned: string[] = [];
    for (let i = 0; i < 4; i++) {
      if (i) g.turn++;
      for (const w of a.foresightWarnings({ throttle: true })) if (/is starving.*blocked/.test(w.text)) warned.push(w.text);
    }
    const logged = g.logEntries.filter((e: any) => /is starving.*blocked/.test(e.text)).map((e: any) => `${e.turn} ${e.text}`);
    return { warned, logged };
  });
  expect(r.warned.length).toBeGreaterThan(0);
  for (const w of new Set(r.warned)) expect(r.logged.filter((l: string) => l.endsWith(w)).length, JSON.stringify(r)).toBe(1);
});

test('LOG-TURN-566: after End Turn from T565, the new turn\'s report lines and warnings have a Log section', async ({ page }) => {
  test.setTimeout(180_000);
  await loadExport(page, B32(), 565);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); a.menuEndTurn(); });
  for (let i = 0; i < 4; i++) {
    const later = page.getByTestId('production-later');
    if (!(await later.isVisible().catch(() => false))) break;
    await later.click();
    await page.waitForTimeout(150);
  }
  await page.waitForFunction(() => (window as any).__epochGame.turn === 566, null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const g = a.game;
    const warn = a.foresightWarnings().map((w: any) => w.text);
    return { warn, t566: g.logEntries.filter((e: any) => e.turn === 566).map((e: any) => e.text) };
  });
  expect(r.warn.length, JSON.stringify(r)).toBeGreaterThan(0);
  for (const w of r.warn) if (/is starving|spends all/.test(w)) expect(r.t566, JSON.stringify(r)).toContain(w);
  expect(r.t566.length).toBeGreaterThan(0);
});

test('SCIENCE-PICKER-LATER: the new-advance research prompt has Later, which closes it', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); a.game.playerCiv.researching = null; a.maybeShowSciencePicker('chivalry'); });
  await expect(page.getByTestId('science-picker')).toBeVisible();
  await page.getByTestId('science-later').click();
  await expect(page.getByTestId('science-picker')).toBeHidden();
});

test('LOG-WARN-DURING-CARDS: End Turn while the cards play still logs each turn\'s starvation / upkeep warnings', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => { (window as any).__epochMoments = 'full'; });
  await loadExport(page, B32(), 565);
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.hideOverlay?.(); a.needsSciencePicker = () => false;
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) a.prodDeferredTurn.set(c.id, g.turn); // put off with Later
    for (const u of g.units) if (u.civId === g.config.playerCivId) u.fortified = true;
    a.updateHUD();
  });
  const warned: { turn: number; text: string }[] = [];
  for (let i = 0; i < 4; i++) {
    const t0 = await page.evaluate(() => (window as any).__epochGame.turn);
    await page.evaluate(() => (window as any).__epochApp.menuEndTurn());
    // End Turn asks once about a city that just finished its build: Later ends the turn.
    for (let k = 0; k < 60 && (await page.evaluate((t) => (window as any).__epochGame.turn === t, t0)); k++) {
      await page.waitForTimeout(500);
      const later = page.getByTestId('production-later');
      if (await later.isVisible().catch(() => false)) await later.evaluate((b: HTMLElement) => b.click());
      else if (k % 4 === 1 && (await page.locator('.mo-layer').isVisible().catch(() => false))) await page.keyboard.press('Escape');
      else if (k % 4 === 3) await page.evaluate(() => { const a = (window as any).__epochApp; a.hideOverlay?.(); a.menuEndTurn(); });
    }
    await page.waitForFunction((t) => (window as any).__epochGame.turn > t, t0, { timeout: 30_000 });
    await page.waitForTimeout(300);
    // Pressed again while this turn's cards play: their report never shows.
    const w = await page.evaluate(() => { const a = (window as any).__epochApp; const g = a.game; return a.foresightWarnings().filter((x: any) => /is starving|spends all|cannot pay/.test(x.text)).map((x: any) => ({ turn: g.turn, text: x.text })); });
    warned.push(...w);
  }
  const log = await page.evaluate(() => (window as any).__epochGame.logEntries.map((e: any) => `${e.turn}|${e.text}`));
  expect(warned.length, 'some standing warning in four turns').toBeGreaterThan(0);
  for (const w of new Map(warned.map((x) => [x.text, x])).values()) expect(log.some((l: string) => l.endsWith(`|${w.text}`)), w.text).toBe(true);
});

test('MODALS-WAIT-FOR-MENU: a turn\'s cards, report and prompts wait while the menu is open', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => { (window as any).__epochMoments = 'full'; });
  await loadExport(page, B32(), 565);
  await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game;
    a.hideOverlay?.(); a.needsSciencePicker = () => false;
    for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) a.prodDeferredTurn.set(c.id, g.turn);
    a.updateHUD();
  });
  await page.getByTestId('btn-menu').click();
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  await page.evaluate(() => (window as any).__epochApp.menuEndTurn());
  await page.waitForFunction(() => (window as any).__epochGame.turn === 566, null, { timeout: 30_000 });
  await page.waitForTimeout(5000);
  await expect(page.getByTestId('btn-menu')).toHaveAttribute('aria-expanded', 'true');
  const shown = await page.evaluate(() => ({
    overlay: !document.querySelector('[data-testid="overlay"]')?.classList.contains('hidden'),
    report: !!(document.querySelector('[data-testid="turn-report"]') as HTMLElement | null)?.offsetParent,
  }));
  expect(shown).toEqual({ overlay: false, report: false });
  await page.getByTestId('btn-menu').click();
  await expect(page.locator('[data-testid="turn-report"]:visible, .mo-layer:visible, [data-testid="production-later"]:visible').first()).toBeVisible({ timeout: 30_000 });
});

test('RESEARCH-FIRST-TOAST: End Turn under the research picker says to choose research first', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.hideOverlay?.(); a.game.playerCiv.researching = null; a.maybeShowSciencePicker('chivalry'); });
  await expect(page.getByTestId('science-picker')).toBeVisible();
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).menuEndTurn());
  await expect(page.getByText(/Choose research first/).first()).toBeVisible();
  expect(await page.evaluate(() => (window as any).__epochGame.turn)).toBe(565);
});

test('LATER-HOLDS-NEXT-TURN: Antium put off with Later is not asked when another city\'s prompt chains on a later turn', async ({ page }) => {
  await loadExport(page, B32(), 565);
  await watchPrompts(page);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.needsSciencePicker = () => false; a.hideOverlay?.(); a.maybeShowProductionPicker(true); });
  await expect(page.getByText(/Antium .*What shall we/).first()).toBeVisible();
  await page.getByTestId('production-later').click();
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.game.turn++; a.maybeShowProductionPicker(true); });
  await expect(page.getByText(/Athens .*What shall we/).first()).toBeVisible();
  await page.evaluate(() => ((window as unknown as W).__epochApp as any).beginProductionFromPicker('coinage'));
  await page.waitForTimeout(500);
  const leads: string[] = await page.evaluate(() => (window as any).__leads);
  expect(leads.filter((l) => /^Antium/.test(l)).length, leads.join(' | ')).toBe(1);
});

const B35 = () => readFileSync('e2e/fixtures/b183-35-end.export.json.gz');

test('ENDTURN-FIRST-CLICK: Menu > End Turn pressed while the cards hold the turn ends the turn once they close (not Next Unit)', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__epochMoments = 'full'; });
  await loadExport(page, B35(), 595);
  await page.evaluate(() => { const a = (window as any).__epochApp; a.hideOverlay?.(); a.needsSciencePicker = () => false; const g = a.game; for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) g.setProduction(c.id, 'coinage'); a.moments.busy = true; a.moments.endTurnBegunAt = -Infinity; a.updateHUD(); });
  expect(await page.evaluate(() => (window as any).__epochApp.nextAction().state)).toBe('unit');
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('menu-endturn').click();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__epochGame.turn), 'held while the cards play').toBe(595);
  // The cards finish: the held press is End Player Turn, as pressed.
  await page.evaluate(() => { const m = (window as any).__epochApp.moments; m.busy = false; m.flushEndTurn(); });
  await page.waitForFunction(() => (window as any).__epochGame.turn === 596, null, { timeout: 30_000 });
});

test('ROME-PROMPT-EVERY-TURN: a city put off with Later is not asked again by the End Turn disc on later turns', async ({ page }) => {
  await loadExport(page, B35(), 595);
  await watchPrompts(page);
  await page.evaluate(() => { const a = (window as any).__epochApp; const g = a.game; a.needsSciencePicker = () => false; a.hideOverlay?.(); for (const u of g.units) if (u.civId === g.config.playerCivId) u.fortified = true; a.maybeShowProductionPicker(true); });
  for (let k = 0; k < 4; k++) {
    const later = page.getByTestId('production-later');
    if (!(await later.isVisible().catch(() => false))) break;
    await later.click();
    await page.waitForTimeout(300);
  }
  for (let t = 0; t < 2; t++) {
    const t0 = await page.evaluate(() => (window as any).__epochGame.turn);
    await page.evaluate(() => { const a = (window as any).__epochApp; const g = a.game; for (const u of g.units) if (u.civId === g.config.playerCivId) u.fortified = true; a.hideOverlay?.(); a.onEndTurnPressed(null); });
    for (let k = 0; k < 12 && (await page.evaluate((x) => (window as any).__epochGame.turn === x, t0)); k++) {
      await page.waitForTimeout(400);
      const later = page.getByTestId('production-later');
      if (await later.isVisible().catch(() => false)) await later.evaluate((b: HTMLElement) => b.click());
      else await page.evaluate(() => { const a = (window as any).__epochApp; if (a.nextAction().state !== 'waiting') { a.hideOverlay?.(); a.onEndTurnPressed(null); } });
    }
    await page.waitForFunction((x) => (window as any).__epochGame.turn > x, t0, { timeout: 30_000 });
    await page.waitForTimeout(500);
  }
  const leads: string[] = await page.evaluate(() => (window as any).__leads);
  expect(leads.filter((l) => /^Rome/.test(l)).length, leads.join(' | ')).toBe(1);
});

test('ATHENS-ENTERTAINERS-HINT: the auto-assign starvation hint says unhappiness forces the entertainers and names blocked tiles', async ({ page }) => {
  await loadExport(page, readFileSync('e2e/fixtures/b183-36-end.export.json.gz'), 610);
  await page.evaluate(() => { const a = (window as any).__epochApp; const g = a.game; a.hideOverlay?.(); const c = g.cities.find((x: any) => x.name === 'Athens');
    // A foreign unit on one of Athens' tiles, as at T601-602.
    const foe = g.units.find((u: any) => u.civId !== g.config.playerCivId); foe.x = c.x + 1; foe.y = c.y; a.openCityById(c.id); });
  await page.getByTestId('btn-city-autoassign').click();
  await expect(page.getByTestId('ui-toast')).toContainText(/food deficit|Order needs/);
  await expect(page.getByTestId('ui-toast')).toContainText(/Blocked: \d+ tiles? under a foreign unit/);
});
