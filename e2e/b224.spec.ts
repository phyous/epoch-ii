import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
import { tiny, type W } from './b176-helpers';

const T672 = () => readFileSync(new URL('./fixtures/b183-39x-t672.export.json.gz', import.meta.url));
const load672 = async (page: Page) => {
  test.setTimeout(120_000);
  await loadExport(page, T672(), 672);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};

/** b224 #1 REPORT-POPUP-EATS-MAP-CLICKS: a click as the report fades in reaches the map. */
test('b224 #1: the turn report lets clicks through to the map while it is still appearing', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    a.showTurnReport([g.makeLogEntry('Zzyzx built Barracks.', 'info', undefined, [g.config.playerCivId])], g.turn);
    const el = document.querySelector('[data-testid="turn-report"]') as HTMLElement;
    const b = el.getBoundingClientRect();
    const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return { inside: !!hit && el.contains(hit), shown: !el.classList.contains('hidden') };
  });
  expect(r.shown).toBe(true);
  expect(r.inside).toBe(false);
  await page.waitForTimeout(900);
  const later = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="turn-report"]') as HTMLElement;
    const b = el.getBoundingClientRect();
    const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return !!hit && el.contains(hit);
  });
  expect(later).toBe(true);
});

/** b224 #2 BUILD-SWITCH-FLIPS-WHEN-DONE: a switch keeps Repeat, except to Engineers/Settlers (Ask, b194). */
for (const [to, want] of [['rifleman', 'repeat'], ['engineers', 'ask']] as const) {
  test(`b224 #2: switching Athens from Colosseum to ${to} leaves When done on ${want}`, async ({ page }) => {
    await load672(page);
    await page.evaluate(() => {
      const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
      const c = g.cities.find((x: any) => x.name === 'Athens');
      c.production = 'colosseum'; c.shields = 40; c.shieldCat = 'improvement'; c.preSwitchShields = null; c.lastBuilt = null;
      delete c.autoProd;
      g.selectedCityId = c.id; a.cityCatalog = true; a.cityProdTab = 'units'; a.cityProdTabFor = c.id; a.showCity();
    });
    await page.locator('[data-testid="prod-tabs"] [data-prod-tab="units"]').click();
    const row = page.locator(`[data-testid="prod-list"] [data-prod="${to}"]`).first();
    await row.scrollIntoViewIfNeeded();
    await row.dblclick();
    await page.getByTestId('prod-switch-confirm-yes').click();
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const c = (window as unknown as W).__epochGame.cities.find((x: any) => x.name === 'Athens');
      return { prod: c.production, shields: c.shields, auto: c.autoProd ?? null };
    });
    expect(r.prod).toBe(to);
    expect(r.shields).toBeLessThan(40);
    await expect(page.getByTestId(`auto-prod-${want}`)).toHaveAttribute('aria-checked', 'true');
    if (want === 'repeat') expect(r.auto).toBe('repeat');
  });
}

/** b224 #3 NO-LAYOUT-FEEDS-IT: the starving hint names remedies that apply to the city. */
test('b224 #3: a starving city with no feeding layout is told concrete remedies, not a generic one', async ({ page }) => {
  await load672(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const c = g.cities.find((x: any) => x.name === 'Athens');
    const before = a.starveRemedies(c).join('; ');
    const w0 = c.worked[0];
    g.map.tiles[c.y + w0.dy][(c.x + w0.dx + g.map.width) % g.map.width].pollution = true;
    return { before, after: a.starveRemedies(c).join('; '), best: g.bestLayoutFood(c) };
  });
  // Auto-assign is already optimal here (no layout feeds Athens), so the hint names the fixes.
  expect(r.best).toBeLessThan(0);
  expect(r.after).toMatch(/clean (?:the|its \d+) polluted tiles?/);
  expect(r.after).not.toBe('irrigate a worked tile or build a Harbor');
});

/** b224 #4 NEW-CITY-DEFAULT-UNSUPPORTABLE: a new city never starts on a unit it cannot support. */
test('b224 #4: a city founded with 0 spare shields does not default to a Warrior', async ({ page }) => {
  await load672(page);
  const r = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const c = g.cities.find((x: any) => x.name === 'Mediolanum');
    c.production = 'warrior';
    const warn = g.unitSupportWarning(c, 'warrior');
    g.pickSupportableStart(c);
    return { warn, prod: c.production, after: c.production ? g.unitSupportWarning(c, c.production) : '' };
  });
  if (r.warn) {
    expect(r.prod).not.toBe('warrior');
    expect(r.after).toBeFalsy();
  }
});

/** b224 #5 F6 Science Advisor: the Research screen shows the advisor's Overview lines. */
test('b224 #5: F6 shows the Science Advisor advice from Advisors > Overview', async ({ page }) => {
  await load672(page);
  await page.keyboard.press('F6');
  const adv = page.getByTestId('tech-advice');
  await expect(adv).toBeVisible();
  const lines = await page.getByTestId('tech-advice-line').allInnerTexts();
  expect(lines.length).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const overview = await page.evaluate(async () => {
    const a = (window as unknown as W).__epochApp as any;
    a.showAdvisors?.('overview');
    await new Promise((r) => setTimeout(r, 300));
    return (document.querySelector('[data-testid="overlay"]') as HTMLElement)?.innerText ?? '';
  });
  if (overview.includes('Science')) expect(overview).toContain(lines[0]!.trim());
});

/** b224 #6 EVENTS-UNDER-YOUR-ORDERS: only the player's own orders sit under that heading. */
test('b224 #6: pollution and a refused attack are not listed under "your orders"', async ({ page }) => {
  await tiny(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const pid = g.config.playerCivId;
    const prev = (text: string) => ({ ...g.makeLogEntry(text, 'info', undefined, [pid]), turn: g.turn - 1 });
    a.showTurnReport([prev('Warrior disbanded.'), prev('Pollution appeared near Zzyzx. Polluted tiles yield less.'), prev('This unit cannot attack.')], g.turn);
    const el = document.querySelector('[data-testid="turn-report"]') as HTMLElement;
    const lis = [...el.querySelectorAll('li')];
    const under: string[] = [];
    let inPrev = false;
    for (const li of lis) {
      if (li.matches('[data-testid="turn-report-sec-prev"]')) { inPrev = true; continue; }
      if (li.classList.contains('turn-report-sec')) { inPrev = false; continue; }
      if (inPrev) under.push((li as HTMLElement).innerText);
    }
    return { text: el.innerText, under };
  });
  expect(r.text.toLowerCase()).toContain('your orders');
  expect(r.under.join(' ')).toContain('Warrior disbanded');
  expect(r.under.join(' ')).not.toContain('Pollution');
  expect(r.text).not.toContain('This unit cannot attack');
});

/** b224 #7 TOAST-CHIP-AGE-LABELS: chips of one report share one age label. */
test('b224 #7: an event and a warning from the same report both read "this turn"', async ({ page }) => {
  await tiny(page);
  await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame;
    const pid = g.config.playerCivId;
    const e = g.makeLogEntry('Zzyzx starved to size 5.', 'info', undefined, [pid]);
    w.__epochApp.showTurnReport([e], g.turn);
  });
  const when = page.locator('[data-testid="notif"]', { hasText: 'starved' }).locator('.notif-when').first();
  await expect(when).toHaveText('this turn');
});

/** b224 #8 SAVE-NAME-PREFILL-OVERWRITE-RISK: reopening Save offers a new name. */
test('b224 #8: reopening Save prefills an auto-incremented name; the old name needs an explicit Overwrite', async ({ page }) => {
  await tiny(page);
  await page.keyboard.press('Control+s');
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeFocused();
  await input.fill('qa224-run');
  await page.getByTestId('save-named-btn').click();
  await expect(page.getByTestId('ui-toast')).toContainText('Saved “qa224-run”');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-name-input')).toHaveValue('qa224-run-2');
  await page.getByTestId('save-named-btn').click();
  await expect(page.getByTestId('ui-toast')).toContainText('Saved “qa224-run-2”');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-name-input')).toHaveValue('qa224-run-3');
  await page.getByTestId('save-name-input').fill('qa224-run');
  await page.getByTestId('save-named-btn').click();
  await expect(page.getByTestId('save-overwrite-confirm')).toBeVisible();
});

/** b224 #10 PROD-PROMPT-NO-ADVICE: the picker after Walls marks and preselects an advised row. */
test('b224 #10: Pompeii\'s production prompt has an Advised row, preselected; its chip leaves once it builds', async ({ page }) => {
  await load672(page);
  await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const pid = g.config.playerCivId;
    for (const c of g.cities) if (c.civId === pid && !c.production) c.production = 'coinage';
    const p = g.cities.find((x: any) => x.name === 'Pompeii');
    if (!p.buildings.includes('walls')) p.buildings.push('walls');
    p.production = null;
    a.productionPickerSelected = null;
    a.productionPickerFinishedName = 'Walls';
    a.showProductionPicker();
  });
  await expect(page.locator('[data-testid^="prod-advice-"]').first()).toBeVisible();
  const r = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    const sel = document.querySelector('[data-testid="production-picker"] .science-pick-row.selected') as HTMLElement | null;
    return { sel: sel?.dataset.prod ?? null, picked: a.productionPickerSelected };
  });
  expect(r.sel).toBeTruthy();
  expect(await page.locator(`[data-testid="prod-advice-${r.sel}"]`).count()).toBeGreaterThan(0);
  await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const p = g.cities.find((x: any) => x.name === 'Pompeii');
    a.notifs.push({ id: `needprod-${p.id}`, kind: 'shield', text: 'Pompeii needs production', cityId: p.id });
    a.hideOverlay();
    g.setProduction(p.id, 'coinage');
    a.updateHUD();
  });
  await expect(page.locator('[data-testid="notif"]', { hasText: 'Pompeii needs production' })).toHaveCount(0);
});

const T684 = () => readFileSync(new URL('./fixtures/b183-40x-t684.export.json.gz', import.meta.url));
const load684 = async (page: Page) => {
  test.setTimeout(120_000);
  await loadExport(page, T684(), 684);
  await page.evaluate(() => (window as any).__epochApp.hideOverlay?.());
};

/** b224 #11 FOREIGN-EVENT-IN-REPORT: rival city news (via embassy) stays in the Log, off the card. */
test('b224 #11: Peking\'s disband and Pisae\'s growth are not on our turn report; the embassy Log keeps them', async ({ page }) => {
  await load684(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const ents = g.logEntries.filter((e: any) => e.turn === 682);
    const pis = g.cities.find((c: any) => c.name === 'Pisae'); const pek = g.cities.find((c: any) => c.name === 'Peking');
    const fresh = [g.makeLogEntry('Pisae grew to size 5.', 'city', pis), g.makeLogEntry('Peking cannot feed one Settlers — unit disbanded; no Settlers left.', 'city', pek)];
    // As after a real End Turn: our units stood next to both cities (the turn diff).
    const mine = g.units.filter((u: any) => u.civId === g.config.playerCivId).slice(0, 2);
    a.lastTurnDiff = { snap: { units: [{ ...mine[0], x: pis.x, y: pis.y }, { ...mine[1], x: pek.x, y: pek.y }], land: new Map(), landSeq: Infinity }, battles: [], pollution: [] };
    a.showTurnReport(fresh, g.turn);
    const el = document.querySelector('[data-testid="turn-report"]') as HTMLElement;
    return { card: el.innerText, log: g.logEntries.filter((e: any) => g.logEntryVisible(e)).map((e: any) => e.text).join('\n'), own: ents.filter((e: any) => (e.civIds ?? []).includes(g.config.playerCivId)).length };
  });
  expect(r.card).not.toContain('Peking cannot feed');
  expect(r.card).not.toContain('Pisae grew');
  expect(r.card).toContain('Turn');
  expect(r.log).toContain('Pisae grew to size 4.');
});

/** b224 #12 GOTO-FOUNDCITY-WORDING: a Goto beside a city carries no founding rule. */
test('b224 #12: Engineers sent beside Athens log a plain Goto; the Found City button keeps its reason', async ({ page }) => {
  await load684(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.name === 'Athens');
    const land = (x: number, y: number) => { const t = g.map.tiles[y]?.[(x + g.map.width) % g.map.width]; return t && t.terrain !== 'ocean' && !g.cityAt((x + g.map.width) % g.map.width, y) && !g.unitsAt((x + g.map.width) % g.map.width, y).some((o: any) => o.civId !== pid); };
    let goal: any = null, start: any = null;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) {
      if (!land(c.x + dx, c.y + dy)) continue;
      for (const k of [3, 2]) if (land(c.x + dx * k, c.y + dy * k)) { goal = { x: (c.x + dx + g.map.width) % g.map.width, y: c.y + dy }; start = { x: (c.x + dx * k + g.map.width) % g.map.width, y: c.y + dy * k }; break; }
      if (goal) break;
    }
    const u = g.spawnUnit(pid, 'engineers', start.x, start.y);
    u.movesLeft = 0;
    const n0 = g.logEntries.length;
    g.statusMessage = '';
    const ok = g.setGoto(u, goal.x, goal.y);
    const dbg = JSON.stringify({ ok, st: g.statusMessage, start, goal, n: g.logEntries.length - n0, last: g.logEntries.at(-1)?.text });
    const lines = g.logEntries.slice(-2).filter((e: any) => /Engineers/.test(e.text)).map((e: any) => e.text);
    u.x = goal.x; u.y = goal.y; u.movesLeft = 2; u.goto = null; u.gotoGoal = undefined; g.selectedUnitId = u.id;
    a.updateHUD?.(); a.renderActionBar?.();
    const status = g.statusMessage;
    g.statusMessage = '';
    const founded = g.foundCity(u);
    return { lines, status, dbg, founded, foundMsg: g.statusMessage };
  });
  expect(r.lines.join(' '), r.dbg).toContain('ordered to Goto');
  expect(r.lines.join(' ')).not.toContain('Too close');
  expect(r.status ?? '').not.toContain('Too close');
  // Founding there still states the rule.
  expect(r.founded).toBe(false);
  expect(r.foundMsg).toContain('Too close to Athens');
  const found = page.locator('[data-action="found"], [data-testid="act-found"]').first();
  if (await found.count()) {
    await expect(found).not.toContainText('Too Close');
    await expect(found).toHaveAttribute('title', /Too close to Athens/);
  }
});

/** b224 #13 BEAKER-COST-MISMATCH: the tree and the Science Advisor give one cost. */
test('b224 #13: the tech tree cost of the current research matches the advisor\'s cost note', async ({ page }) => {
  await load684(page);
  const r = await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const civ = g.playerCiv;
    return { tree: a.treeCostLabel(civ, civ.researching), cost: g.researchCost(civ, civ.researching), other: a.treeCostLabel(civ, 'refining') };
  });
  expect(r.tree).toBe(String(r.cost));
  await page.keyboard.press('F6');
  await expect(page.getByTestId('tech-current')).toContainText(`/${r.cost}`);
});

/** b224 #14 IDLE-COINAGE: an idle city's picker leads with Coinage and says what it does. */
test('b224 #14: an idle city sees Coinage first in Buildings, with a nudge in the prompt', async ({ page }) => {
  await load684(page);
  await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const pid = g.config.playerCivId;
    for (const c of g.cities) if (c.civId === pid && !c.production) c.production = 'coinage';
    const p = g.cities.find((x: any) => x.name === 'Pompeii');
    p.production = null;
    a.productionPickerSelected = null; a.productionPickerFinishedName = null; a.productionPickerLead = null;
    a.productionPickerTab = 'buildings';
    a.showProductionPicker();
  });
  await expect(page.getByTestId('production-picker')).toContainText('Coinage turns its shields into gold');
  const tab = page.locator('[data-testid="production-picker"] [data-tab="buildings"], [data-testid="prod-tab-buildings"]').first();
  if (await tab.count()) await tab.click();
  const first = await page.locator('[data-testid="production-picker"] [data-prod]').first().getAttribute('data-prod');
  expect(first).toBe('coinage');
});
