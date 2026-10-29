/**
 * b230 QA: b184 (Babylonians T135-T200) and the b229 lows.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const B184 = () => fx('b184-1-t40.export.json.gz');
const load = async (page: Page, buf: Buffer = B184(), turn = 40) => {
  test.setTimeout(150_000);
  await loadExport(page, buf, turn);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};
const endTurn = async (page: Page) => {
  const t0 = await page.evaluate(() => { const a = (window as any).__epochApp; a.hideOverlay?.(); const t = a.game.turn as number; a.doEndTurnNow(); return t; });
  for (let k = 0; k < 80 && (await page.evaluate(() => (window as any).__epochGame.turn)) <= t0; k++) {
    await page.evaluate(() => {
      const b = document.querySelector('[data-testid="overlay"]:not(.hidden) [data-prod-id], [data-testid="overlay"]:not(.hidden) .prod-item') as HTMLElement | null;
      if (b) b.click(); else if (!document.querySelector('[data-testid="turn-report"]:not(.hidden)')) (window as any).__epochApp.hideOverlay?.();
    });
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1500);
};
const logTexts = (page: Page) => page.evaluate(() => ((window as any).__epochGame.logEntries ?? []).map((l: any) => `${l.turn}|${l.text}`) as string[]);

const B184_2 = () => fx('b184-2-end.export.json.gz');
const selectUnit = (page: Page, id: number) => page.evaluate((uid) => {
  const a = (window as any).__epochApp, g = a.game;
  g.selectedUnitId = uid; a.updateHUD?.(); a.renderActionBar?.();
}, id);
const away = async (page: Page) => { await page.mouse.move(5, 300); };
const B184_5 = () => fx('b184-5-end.export.json.gz');
const B184_7 = () => fx("b184-7-end.export.json.gz"); // T195

test('b230 SETTLER-AUTOREPEAT-STALL: Repeat and the advisor do not build another Settler while Settlers wait at home or food is stalled', async ({ page }) => {
  await load(page, B184_5(), 165);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp; const g = a.game; const pid = g.config.playerCivId;
    const sumer = g.cities.find((c: any) => c.name === 'Sumer');
    sumer.size = Math.max(sumer.size, 3);
    sumer.production = null; sumer.autoProd = 'repeat';
    for (const u of g.units) if (u.civId === pid && u.typeId === 'settler') u.homeCityId = sumer.id;
    g.units = g.units.filter((u: any) => !(u.homeCityId === sumer.id && u.typeId !== 'settler'));
    const sw = g.unitSupportWarning(sumer, 'settler');
    g.playerProductionIdleQueue = [{ cityId: sumer.id, finishedId: 'settler', finishedName: 'Settler' }];
    a.autoChooseProduction();
    const viaRepeat = sumer.production;
    sumer.production = null; sumer.autoProd = 'advisor';
    const viaAdvisor = a.suggestProduction(sumer, true);
    return { viaRepeat, viaAdvisor, sw };
  });
  expect(r.sw).toBeFalsy();
  expect(r.viaRepeat).not.toBe('settler');
  expect(r.viaAdvisor).not.toBe('settler');
});

test('b230 TRADE-NO-ADVICE: broke at max tax, the Trade advisor gives the fix and Uruk\'s advised build is not an upkeep building', async ({ page }) => {
  await load(page, B184_7(), 195);
  await page.evaluate(() => (window as any).__epochApp.showAdvisors('trade'));
  await expect(page.getByTestId('trade-advice')).toContainText(/Marketplace, open trade routes, disband units/);
  await expect(page.getByTestId('trade-advice')).toContainText('Coinage (needs The Corporation)');
  const pick = await page.evaluate(() => { const a = (window as any).__epochApp; return a.suggestProduction(a.game.cities.find((c: any) => c.name === 'Uruk'), true); });
  expect(['library', 'temple', 'granary']).not.toContain(pick);
});

test('b230 SAVE-NO-TOAST: a named save is still confirmed in the Save dialog after the toast has gone', async ({ page }) => {
  await load(page, B184_7(), 195);
  await page.locator('#game').focus().catch(() => {});
  await page.keyboard.press('Control+s');
  await page.getByTestId('save-name-input').fill('b230 probe');
  await page.getByTestId('save-named-btn').click();
  await page.waitForTimeout(4500);
  await expect(page.getByTestId('ui-toast')).toBeHidden();
  await expect(page.getByTestId('save-done')).toContainText('Saved “b230 probe” (turn 195)');
});

test('b230 FIRST-CLICK-ENDTURN: End Turn Now with a window held behind the menu is not a silent no-op', async ({ page }) => {
  await load(page, B184_7(), 195);
  await page.evaluate(() => (window as any).__epochApp.showAdvisors('trade'));
  await expect(page.getByTestId('overlay')).not.toHaveClass(/hidden/);
  await page.evaluate(() => (window as any).__epochApp.menuEndTurn());
  await expect(page.getByTestId('ui-toast')).toContainText('Finish the open window first');
});

test('b230 BUTTON-MORPHS-UNDER-CURSOR: a disc press right after it changes action is ignored; a later one works', async ({ page }) => {
  await load(page, B184_7(), 195);
  const bb = (await page.getByTestId('btn-endturn').boundingBox())!;
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game;
    const before = g.selectedUnitId;
    const disc = document.querySelector('[data-testid="btn-endturn"]') as HTMLElement;
    a.syncEndTurnToast();
    const st = disc.dataset.state;
    disc.dataset.state = 'production';
    a.syncEndTurnToast();
    disc.click();
    return { st, before, after: g.selectedUnitId, screen: a.screen };
  });
  expect(r.st).toBe('unit');
  expect(r.after).toBe(r.before);
  expect(r.screen).toBe('playing');
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => (window as any).__epochGame.selectedUnitId);
  await page.getByTestId('btn-endturn').click();
  await expect.poll(() => page.evaluate(() => (window as any).__epochGame.selectedUnitId)).not.toBe(before);
});

test('b230 JOIN-COUNTDOWN / JOIN-TOAST-KEY: armed Join counts down like Disband and its toast names the J key', async ({ page }) => {
  await load(page, B184_2(), 75);
  await selectUnit(page, 115);
  await page.getByTestId('btn-sheet-more').click();
  const join = page.locator('[data-action="join"]:visible').first();
  await join.click();
  await expect(join).toContainText(/Confirm \(1[12]s\)/);
  await expect(page.getByTestId('ui-toast')).toContainText('(or press J).');
  await page.waitForTimeout(2300);
  await expect(page.locator('[data-action="join"]:visible').first()).toContainText(/Confirm \((9|10)s\)/);
});

test('b230 DISCOVERY-NO-PICKER (regression guard, passes on base: not reproduced): Literacy found at T210 (a rival-wonder moment plays) asks for the next advance', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => { (window as any).__epochMoments = 'full'; });
  await loadExport(page, fx('qa195-t203.export.json.gz'), 203);
  const res = () => page.evaluate(() => (window as any).__epochGame.playerCiv.researching as string | null);
  const st = () => page.evaluate(() => { const a = (window as any).__epochApp; return `T ${a.game.turn} ${a.screen} ml=${document.querySelectorAll('[data-testid="moment-layer"]').length} rep=${!!document.querySelector('[data-testid="turn-report"]:not(.hidden)')} disc=${(document.querySelector('[data-testid="btn-endturn"]') as HTMLElement).dataset.state}`; });
  for (let i = 0; i < 12 && (await res()) !== null; i++) {
    const t0 = await page.evaluate(() => (window as any).__epochGame.turn);
    const anyway = page.locator('[data-testid="btn-endturn-anyway"]:not(.hidden)');
    if (await anyway.count()) await anyway.click(); else await page.getByTestId('btn-endturn').click();
    await expect.poll(() => page.evaluate(() => (window as any).__epochGame.turn), { timeout: 30_000 }).toBeGreaterThan(t0);
    await page.waitForTimeout(3000);
    for (let k = 0; k < 5 && (await page.getByTestId('moment-close').count()); k++) { await page.getByTestId('moment-close').first().click(); await page.waitForTimeout(500); }
    const x = page.locator('[data-testid="turn-report"]:not(.hidden) [data-testid="btn-turn-report-close"]');
    if ((await res()) !== null && (await x.count())) await x.click();
    await page.waitForTimeout(500);

  }
  expect(await res()).toBeNull();
  await expect(page.getByTestId('science-picker')).toBeVisible({ timeout: 5000 });
});

test('b230 D TRADE-NO-ADVICE at the tax cap: qa195 T203 (-1 gold/turn, tax at its government cap) gets Trade advice', async ({ page }) => {
  await load(page, fx('qa195-t203.export.json.gz'), 203);
  await page.evaluate(() => (window as any).__epochApp.showAdvisors('trade'));
  await expect(page.getByTestId('trade-advice')).toBeVisible();
});

test('b230 #4 TUTORIAL-COMES-BACK: a card is not closed and re-shown on every refresh by an urgent concept that already happened before the load', async ({ page }) => {
  await load(page, B184_7(), 195);
  await page.evaluate(() => {
    (window as any).__epochTutorial = true;
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: false }));
    localStorage.removeItem('epoch-ii-tutorial');
    (window as any).__epochApp.updateHUD();
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const g = (window as any).__epochGame;
    g.units.find((u: any) => u.civId === g.config.playerCivId).veteran = 1;
  });
  const ids: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => (window as any).__epochApp.updateHUD());
    await page.waitForTimeout(250);
    ids.push(await page.evaluate(() => { const el = document.querySelector('[data-testid="tutorial-card"]') as any; if (!el) return 'none'; el.__b230 ??= Math.random(); return `${el.dataset.tutorial}:${el.__b230}`; }));
  }
  expect(ids[0]).not.toBe('none');
  expect(new Set(ids).size).toBe(1);
  await page.getByTestId('tutorial-ok').click();
  await page.evaluate(() => (window as any).__epochApp.updateHUD());
  await page.waitForTimeout(250);
  const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('epoch-ii-tutorial') ?? '[]'));
  expect(seen).toContain(ids[0]!.split(':')[0]);
});

test('b230 UPKEEP-STALL-ADVICE: with unit upkeep eating production the advisor does not name a building 40+ turns away (Granary at 55)', async ({ page }) => {
  await load(page, B184_2(), 75);
  const r = await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game, pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid && x.name === 'Babylon');
    c.buildings = c.buildings.filter((b: string) => b !== 'granary' && b !== 'temple' && b !== 'library');
    c.size = 5;
    const proto = g.units.find((u: any) => u.civId === pid && u.typeId === 'warrior');
    for (let i = 0; i < 12; i++) g.units.push({ ...proto, id: 90000 + i, homeCityId: c.id, x: c.x, y: c.y });
    const y = g.cityYield(c);
    const id = a.suggestProduction(c);
    const left = id ? Math.max(0, g.prodCost(id) - (c.shields ?? 0)) : 0;
    return { id, up: y.upkeepShields, sh: y.shields, turns: id && y.shields > 0 ? Math.ceil(left / y.shields) : id ? 999 : 0, unit: !!id && g.getUnitType?.(id) != null && ['warrior', 'phalanx', 'archers', 'archer', 'spearman', 'settler'].includes(id) };
  });
  expect(r.up).toBeGreaterThan(0);
  if (r.id && !r.unit) expect(r.turns).toBeLessThanOrEqual(40);
});

test('b230 NEXT-UNIT-SILENT: Next unit walks every unit needing orders, not two on one tile in turn (qa195 T203)', async ({ page }) => {
  await load(page, fx('qa195-t203.export.json.gz'), 203);
  const n = await page.evaluate(() => (window as any).__epochApp.playerMovableUnits().length);
  const seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    await page.waitForTimeout(350);
    await page.getByTestId('btn-endturn').click();
    seen.add(await page.evaluate(() => (window as any).__epochGame.selectedUnitId));
  }
  expect(seen.size).toBe(n);
});

test('b230 GOTO-ONTO-CITY: Goto aimed at one of our cities sets the Goto, it does not open the city screen', async ({ page }) => {
  await load(page, fx('qa195-t203.export.json.gz'), 203);
  const t = await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game, pid = g.config.playerCivId;
    const u = g.units.find((x: any) => x.id === 360);
    const c = g.cities.filter((x: any) => x.civId === pid && (x.x !== u.x || x.y !== u.y)).sort((p: any, q: any) => (Math.abs(p.x - u.x) + Math.abs(p.y - u.y)) - (Math.abs(q.x - u.x) + Math.abs(q.y - u.y)))[0];
    g.selectedUnitId = u.id; g.cameraX = Math.round((u.x + c.x) / 2); g.cameraY = Math.round((u.y + c.y) / 2);
    a.updateHUD(); a.renderActionBar(); a.requestRender?.();
    return { x: c.x, y: c.y };
  });
  await page.waitForTimeout(300);
  await page.locator('[data-action="goto"]:visible').first().click();
  const pt = await page.evaluate(([tx, ty]) => {
    const w = window as any; const g = w.__epochGame; const r = w.__epochApp.renderer;
    const s = r.tileToScreen(tx, ty, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const rect = r.canvas.getBoundingClientRect();
    return { x: rect.left + s.x, y: rect.top + s.y };
  }, [t.x, t.y]);
  await page.mouse.dblclick(pt.x, pt.y);
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => { const a = (window as any).__epochApp, g = a.game; const u = g.units.find((x: any) => x.id === 360); return { screen: a.screen, goto: !!g.hasActiveGoto(u) || u.movesLeft === 0 }; });
  expect(r.screen).toBe('playing');
  expect(r.goto).toBe(true);
});

test('b230 FALSE-CASUALTY-WARN: a quiet turn report (T275 -> T277) does not read "Casualties: 1 unit lost" as if this turn lost a unit', async ({ page }) => {
  await load(page, fx('b184-12-end.export.json.gz'), 275);
  const texts: string[] = [];
  for (let i = 0; i < 2; i++) {
    await endTurn(page);
    texts.push(await page.evaluate(() => (document.querySelector('[data-testid="turn-report"]') as HTMLElement | null)?.innerText ?? ''));
  }
  const all = texts.join('\n');
  expect(all).not.toMatch(/Casualties: \d+ units? lost/);
});

test('b230 FALSE-CASUALTY-WARN (b184-13 T300 -> T301): one quiet turn does not report "Casualties: 1 unit lost"', async ({ page }) => {
  await load(page, fx('b184-13-end.export.json.gz'), 300);
  await endTurn(page);
  const t = await page.evaluate(() => (document.querySelector('[data-testid="turn-report"]') as HTMLElement | null)?.innerText ?? '');
  expect(t).not.toMatch(/Casualties: \d+ units? lost/);
});

test('b230 BARB-NEAR-UNDEFENDED: a city with no defender and Barbarians 2 tiles away gets a warning', async ({ page }) => {
  await load(page, fx('b184-12-end.export.json.gz'), 275);
  const name = await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game, pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid && x.name !== 'Babylon');
    for (const u of g.units) if (u.civId === pid && u.x === c.x && u.y === c.y) u.hp = 0;
    g.units = g.units.filter((u: any) => !(u.civId === pid && u.x === c.x && u.y === c.y));
    const barb = g.civs.find((x: any) => x.isBarbarian)?.id ?? 0;
    g.spawnUnit(barb, 'warrior', c.x + 2, c.y);
    return c.name as string;
  });
  const w = await page.evaluate(() => (window as any).__epochApp.foresightWarnings().map((x: any) => x.text as string));
  expect(w.join(' | ')).toMatch(new RegExp(`${name} has no defender.*Barbarian`));
});

test('b230 R2 WARS-VS-BARBARIANS: with WARS 0 the Military advisor does not say "At war with" (Barbarians only)', async ({ page }) => {
  await load(page, fx('b184-12-end.export.json.gz'), 275);
  await page.evaluate(() => (window as any).__epochApp.showAdvisors('overview'));
  await expect(page.getByTestId('kpi-wars')).toContainText('0');
  const mil = page.getByTestId('advisor-military');
  await expect(mil).toContainText('No wars with other civilizations (Barbarians are always hostile)');
  await expect(mil).not.toContainText('At war with');
});

test('b230 R1 IDLE-AFTER-LATER: a city put off with Later stays off the button and each turn report lists it with Open city', async ({ page }) => {
  await load(page, fx('b184-12-end.export.json.gz'), 275);
  const id = await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game, pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid && x.name === 'Sumer') ?? g.cities.find((x: any) => x.civId === pid);
    c.production = null; a.prodDeferredTurn.set(c.id, g.turn); a.dismissProductionPickerGate?.(); a.hideOverlay?.(); a.updateHUD();
    return c.id as number;
  });
  expect(await page.evaluate(() => (window as any).__epochApp.nextAction().state)).not.toBe('production');
  const name = await page.evaluate((i) => (window as any).__epochGame.cities.find((c: any) => c.id === i).name, id);
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => { const a = (window as any).__epochApp; a.autoChooseProduction = () => {}; a.maybeShowProductionPicker = () => false; });
    await endTurn(page);
    const rep = page.getByTestId('turn-report');
    await expect(rep).toContainText(`${name} is idle: choose production`);
  }
  await page.getByTestId('turn-report').locator('[data-testid="turn-report-open-city"]').first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__epochApp.screen)).toBe('city');
});

test('b230 PROD-ROW-PICK: in the city production list a click only highlights a row; OK or a double-click commits it', async ({ page }) => {
  await load(page, fx('b184-12-end.export.json.gz'), 275);
  const before = await page.evaluate(() => { const a = (window as any).__epochApp, g = a.game; const c = g.cities.find((x: any) => x.name === 'Babylon'); a.openCityById(c.id); return c.production as string; });
  await page.getByTestId('btn-city-change').click();
  const rows = page.locator(`[data-testid="prod-list"] [data-prod]:not([data-prod="${before}"])`);
  const row = rows.first();
  const id = (await row.getAttribute('data-prod'))!;
  await row.click();
  await expect(row).toHaveClass(/is-picked/);
  expect(await page.evaluate(() => (window as any).__epochGame.cities.find((x: any) => x.name === 'Babylon').production)).toBe(before);
  await page.getByTestId('btn-city-change').click();
  await page.locator('[data-testid="prod-switch-confirm"] button.btn--danger, [data-testid="prod-switch-confirm"] [data-confirm]').first().click({ timeout: 1500 }).catch(() => {});
  await expect.poll(() => page.evaluate(() => (window as any).__epochGame.cities.find((x: any) => x.name === 'Babylon').production)).toBe(id);
  const row2 = page.locator(`[data-testid="prod-list"] [data-prod]:not([data-prod="${id}"])`).first();
  const id2 = (await row2.getAttribute('data-prod'))!;
  await row2.dblclick();
  await page.locator('[data-testid="prod-switch-confirm"] button.btn--danger, [data-testid="prod-switch-confirm"] [data-confirm]').first().click({ timeout: 1500 }).catch(() => {});
  await expect.poll(() => page.evaluate(() => (window as any).__epochGame.cities.find((x: any) => x.name === 'Babylon').production)).toBe(id2);
});

test('b230 PALACE-INTERRUPTS: a palace reward earned on a discovery turn waits until the research picker is answered', async ({ page }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => { (window as any).__epochMoments = 'full'; });
  await loadExport(page, fx('b184-12-end.export.json.gz'), 275);
  await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game, civ = g.playerCiv;
    a.hideOverlay?.();
    civ.researchGoal = null;
    civ.researchProgress = 100000;
    const p = g.presentation ?? (g as any).presentation;
    if (p?.palace) p.palace.granted = p.palace.granted.filter((k: string) => !k.startsWith('cities-'));
  });
  const t0 = await page.evaluate(() => (window as any).__epochGame.turn);
  await page.evaluate(() => (window as any).__epochApp.doEndTurnNow());
  await expect.poll(() => page.evaluate(() => (window as any).__epochGame.turn), { timeout: 30_000 }).toBeGreaterThan(t0);
  const palaceUp = () => page.evaluate(() => /Improve your palace/.test(document.querySelector('[data-testid="moment-layer"]')?.textContent ?? ''));
  let sawPicker = false;
  for (let k = 0; k < 40 && !sawPicker; k++) {
    if (await page.getByTestId('science-picker').isVisible().catch(() => false)) sawPicker = true;
    else if (await palaceUp()) break;
    else if (await page.getByTestId('moment-close').count()) await page.getByTestId('moment-close').first().click().catch(() => {});
    await page.waitForTimeout(400);
  }
  expect(sawPicker, 'research picker came before the palace card').toBe(true);
  expect(await palaceUp()).toBe(false);
  await page.locator('[data-testid="science-picker"] [data-tech]').first().click();
  await page.getByTestId('science-begin').click({ timeout: 2000 }).catch(() => {});
  await expect.poll(palaceUp, { timeout: 15_000 }).toBe(true);
});

for (const at of ['after1', 'after2'] as const) test(`b230 SAVENAME-TRIPLECLICK-TYPED (${at}): keys typed while the triple-click is still in progress are kept`, async ({ page }) => {
  await load(page);
  {
    await page.getByTestId('btn-menu').click();
    await page.getByTestId('btn-saves').first().click();
    const input = page.getByTestId('save-name-input');
    await input.waitFor();
    await page.waitForTimeout(200);
    const b = (await input.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    for (let i = 1; i <= 3; i++) {
      await page.mouse.down({ clickCount: i });
      await page.mouse.up({ clickCount: i });
      if ((at === 'after1' && i === 1) || (at === 'after2' && i === 2)) await page.keyboard.type('b18');
    }
    await page.keyboard.type('4-13-t300');
    await expect(input).toHaveValue('b184-13-t300');
    await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
  }
});

test('b230 ENDTURN-NOW-STALL: after Menu > End Turn Now, a pointer resting on a brief card does not stall the discovery picker', async ({ page }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => { (window as any).__epochMoments = 'full'; });
  await loadExport(page, fx('b184-16-end.export.json.gz'), 375, (d) => { d.civs.find((c: any) => c.id === 6).researchProgress = 9999; });
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
  await page.waitForTimeout(1000);
  await page.getByTestId('btn-menu').click();
  const item = page.getByTestId('menu-endturn-now');
  const b = (await item.boundingBox())!;
  await item.click();
  await page.waitForFunction(() => (window as any).__epochGame.turn === 376, null, { timeout: 30_000 });
  // QA's hand rests near where End Turn Now was: the pointer moves a pixel over the brief card.
  await page.waitForSelector('[data-testid="moment-layer"].mo-k-rival-wonder', { timeout: 10_000 });
  const card = await page.evaluate(() => { const l = document.querySelector('[data-testid="moment-layer"]') as HTMLElement; const c = (l.querySelector('[class*="card"], [class*="sheet"], .mo-body') as HTMLElement) ?? l; const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, pe: getComputedStyle(l).pointerEvents, cls: c.className }; });
  await page.mouse.move(card.x, card.y);
  await page.mouse.move(card.x + 1, card.y + 1);
  await expect(page.locator('[data-testid="moment-layer"].mo-k-tech')).toBeVisible({ timeout: 15_000 });
});

test('b230 WONDER-LOST-OFFERED (T2): a wonder lost with its city is greyed out with the reason, and a disabled Begin says why', async ({ page }) => {
  await load(page, fx('b184-16-end.export.json.gz'), 375);
  await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game;
    const city = g.cities.find((c: any) => c.name === 'Babylon');
    city.production = null;
    g.playerProductionIdleQueue = [{ cityId: city.id, finishedId: 'idle', finishedName: '' }];
    a.productionPickerSelected = null;
    a.productionPickerTab = 'wonders';
    a.showProductionPicker();
  });
  await page.locator('[data-prod-pick-tab="wonders"]').click();
  const row = page.getByTestId('prod-pick-colossus');
  await expect(row).toBeVisible();
  await expect(row).toBeDisabled();
  await expect(page.getByTestId('prod-pick-why-colossus')).toContainText('lost when its city was destroyed');
  await page.evaluate(() => { const a = (window as any).__epochApp; a.productionPickerSelected = null; a.showProductionPicker(); });
  await expect(page.getByTestId('production-begin')).toBeDisabled();
  await expect(page.getByTestId('production-begin-why')).toContainText('Choose something');
});

test('b230 LOST-WONDER-CONFIRM: no enabled wonder row in the city list leads to a confirm that silently does nothing', async ({ page }) => {
  await load(page, fx('b184-16-end.export.json.gz'), 375);
  const open = () => page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game;
    const c = g.cities.find((x: any) => x.name === 'Babylon');
    c.production = 'granary'; c.shields = 20; c.shieldCat = 'improvement'; c.preSwitchShields = null;
    g.selectedCityId = c.id; a.cityCatalog = true; a.cityProdTab = 'wonders'; a.showCity();
  }).then(() => page.locator('[data-testid="prod-tabs"] [data-prod-tab="wonders"]').click());
  await open();
  await expect(page.locator('[data-testid="prod-list"] [data-prod="colossus"]:not([disabled])')).toHaveCount(0);
  await expect(page.getByTestId('wonder-lost-colossus')).toContainText('lost');
  const ids = await page.locator('[data-testid="prod-list"] [data-prod]:not([disabled])').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.prod!));
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) {
    await open();
    await page.locator(`[data-testid="prod-list"] [data-prod="${id}"]`).first().dblclick();
    const yes = page.getByTestId('prod-switch-confirm-yes');
    if (await yes.isVisible().catch(() => false)) await yes.click();
    await expect.poll(() => page.evaluate(() => (window as any).__epochGame.cities.find((x: any) => x.name === 'Babylon').production), { message: id }).toBe(id);
  }
});

test('b230 STARVE-FIX-UNDOES-TAXMAN: a starving layout is flagged on the city screen before End Turn, and the rearrangement says what it cost', async ({ page }) => {
  await load(page, fx('b184-17-end.export.json.gz'), 400);
  await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game;
    const c = g.cities.find((x: any) => x.name === 'Babylon');
    c.worked = c.worked.slice(0, 4);
    c.specialists = { entertainer: 0, taxman: c.size - 4, scientist: 0 };
    c.food = 0;
    g.selectedCityId = c.id; a.showCity();
  });
  const warn = page.getByTestId('city-layout-warn');
  await expect(warn).toContainText('This layout starves the city');
  await expect(warn).toContainText(/taxm[ae]n put to work on the land: -\d+ gold/);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
  await endTurn(page);
  const logs = await logTexts(page);
  expect(logs.find((l) => Number(l.split('|')[0]) >= 400 && l.includes('Babylon: citizens moved to avoid starvation'))).toMatch(/\(.*taxm[ae]n put to work on the land: -\d+ gold.*\)\.$/);
});

test('b230 HUD-VS-TURNEND: with a starving taxman layout the HUD forecast is what End Turn really pays', async ({ page }) => {
  await load(page, fx('b184-17-end.export.json.gz'), 400);
  const r0 = await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game;
    const c = g.cities.find((x: any) => x.name === 'Babylon');
    // QA T395: one tile freed for a taxman; food goes negative but the box holds many turns.
    c.worked = c.worked.slice(0, c.worked.length - 2);
    c.specialists = { entertainer: 0, taxman: (c.specialists?.taxman ?? 0) + 2, scientist: 0 };
    c.food = 40;
    g.playerCiv.gold = 300;
    a.updateHUD?.(); a.syncHudGold?.();
    (window as any).__dbg = { ng: a.netGold(), fix: g.pendingLayoutFix ? !!g.pendingLayoutFix(c) : null };
    const net = Number((document.querySelector('[data-testid="hud-gold-net"]') as HTMLElement).innerText.replace(/\u2212/g, '-').replace(/[^\d+-]/g, ''));
    return { dbg: JSON.stringify((window as any).__dbg), net, gold: g.playerCiv.gold, food: g.cityFood ? g.cityFood(c) : null, sp: JSON.stringify(c.specialists) };
  });
  expect(r0.food).toBeLessThan(0);
  await endTurn(page);
  const r1 = await page.evaluate(() => { const g = (window as any).__epochGame; const c = g.cities.find((x: any) => x.name === 'Babylon'); return { gold: g.playerCiv.gold, sp: JSON.stringify(c.specialists) }; });
  expect(r1.gold - r0.gold, r0.dbg).toBe(r0.net);
});

test('b230 WONDER-OBSOLETE-REASON: an obsolete wonder row says which known advance made it obsolete', async ({ page }) => {
  await load(page, fx('b184-16-end.export.json.gz'), 375);
  await page.evaluate(() => {
    const a = (window as any).__epochApp, g = a.game;
    g.lostWonders = [];
    const civ = g.civs.find((c: any) => c.id === g.config.playerCivId);
    if (!civ.techs.includes('flight')) civ.techs.push('flight');
    const city = g.cities.find((c: any) => c.name === 'Babylon');
    city.production = null;
    g.playerProductionIdleQueue = [{ cityId: city.id, finishedId: 'idle', finishedName: '' }];
    a.productionPickerSelected = null;
    a.productionPickerTab = 'wonders';
    a.showProductionPicker();
  });
  await page.locator('[data-prod-pick-tab="wonders"]').click();
  await expect(page.getByTestId('prod-pick-colossus')).toContainText('Obsolete: Flight known');
});

test('b230 RESEARCH-GAP-NO-RESEARCH: between a discovery and its picker the HUD never says No research', async ({ page }) => {
  await page.addInitScript(() => { (window as any).__epochMoments = 'full'; });
  await loadExport(page, fx('b184-17-end.export.json.gz'), 400, (d) => { d.civs.find((c: any) => c.id === 6).researchProgress = 9999; });
  await page.evaluate(() => {
    (window as any).__epochApp.hideOverlay?.();
    const w = window as any; w.__sciSeen = [];
    setInterval(() => { const t = document.querySelector('[data-testid="hud-science"]')?.textContent ?? ''; w.__sciSeen.push(t); }, 50);
  });
  await page.waitForTimeout(800);
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('menu-endturn-now').click();
  await expect(page.locator('[data-testid="moment-layer"].mo-k-tech')).toBeVisible({ timeout: 30_000 });
  const seen: string[] = await page.evaluate(() => (window as any).__sciSeen);
  expect(seen.some((t) => /Choosing next advance/.test(t))).toBe(true);
  expect(seen.filter((t) => /No research/.test(t))).toEqual([]);
});
