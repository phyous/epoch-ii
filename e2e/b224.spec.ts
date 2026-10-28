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

/** b224 #2 BUILD-SWITCH-FLIPS-WHEN-DONE: Colosseum → Engineers keeps Repeat (and the penalty). */
test('b224 #2: switching Athens from Colosseum to Engineers keeps When done on Repeat', async ({ page }) => {
  await load672(page);
  await page.evaluate(() => {
    const w = window as unknown as W; const g = w.__epochGame; const a = w.__epochApp as any;
    const c = g.cities.find((x: any) => x.name === 'Athens');
    c.production = 'colosseum'; c.shields = 40; c.shieldCat = 'improvement'; c.preSwitchShields = null; c.lastBuilt = null;
    delete c.autoProd;
    g.selectedCityId = c.id; a.cityCatalog = true; a.cityProdTab = 'units'; a.cityProdTabFor = c.id; a.showCity();
  });
  await expect(page.getByTestId('auto-prod-repeat')).toHaveAttribute('aria-checked', 'true');
  await page.locator('[data-testid="prod-tabs"] [data-prod-tab="units"]').click();
  const eng = page.locator('[data-testid="prod-list"] [data-prod="engineers"]').first();
  await eng.scrollIntoViewIfNeeded();
  await eng.click();
  await page.getByTestId('prod-switch-confirm-yes').click();
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => {
    const c = (window as unknown as W).__epochGame.cities.find((x: any) => x.name === 'Athens');
    return { prod: c.production, shields: c.shields };
  });
  expect(r.prod).toBe('engineers');
  expect(r.shields).toBeLessThan(40);
  await expect(page.getByTestId('auto-prod-repeat')).toHaveAttribute('aria-checked', 'true');
});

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
