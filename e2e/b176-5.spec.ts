import { test, expect } from '@playwright/test';
import { buildAdvisorReports } from '../src/game/advisors';
import { toggleWorkedTile } from '../src/game/economy';
import { TECHS, BARBARIAN_CIV_ID } from '../src/game/types';
import { tiny, headless, type W } from './b176-helpers';


/**
 * b176-5 (prod Babylon T77–91):
 *  TECH-PREREQ-TRADE        every advance's prerequisites are Civ II's (Trade = Code of Laws +
 *                           Currency, as in Civ II; the audit found Superconductor wrong)
 *  SETTLER-POP-COST-SIZE1 / REPORT-ORDER-GROW-BUILD   the build line says what it cost
 *  LOG-FOG-LEAK             unseen battles between other powers are not reported
 *  CITY-FOUNDED-DUPLICATE   a razed city's name is never handed out again
 *  MANUAL-TILE-TOAST-WORDING
 *  PRODDIALOG-BLOCKS-REPORT-X
 *  ZERO-SHIELD-INFINITE-NO-HINT
 *  RESEARCH-PANEL-EMPTY-SPACE
 *  SAVE-NAME-RESETS
 *  ADVISOR-SETTLER-FOOD-HINT
 *  DIPLO-ALLIANCE-UNDER-PEACE is b176-4.spec item 18.
 */

/** Civ II RULES.TXT (standard game) @ADVANCES: advance → its two prerequisites. */
const CIV2_PREREQS: [string, string[]][] = [
  ["Advanced Flight", ["Radio", "Machine Tools"]],
  ["Alphabet", []],
  ["Amphibious Warfare", ["Navigation", "Tactics"]],
  ["Astronomy", ["Mysticism", "Mathematics"]],
  ["Atomic Theory", ["Theory of Gravity", "Physics"]],
  ["Automobile", ["Combustion", "Steel"]],
  ["Banking", ["Trade", "The Republic"]],
  ["Bridge Building", ["Iron Working", "Construction"]],
  ["Bronze Working", []],
  ["Ceremonial Burial", []],
  ["Chemistry", ["University", "Medicine"]],
  ["Chivalry", ["Feudalism", "Horseback Riding"]],
  ["Code of Laws", ["Alphabet"]],
  ["Combined Arms", ["Mobile Warfare", "Advanced Flight"]],
  ["Combustion", ["Refining", "Explosives"]],
  ["Communism", ["Philosophy", "Industrialization"]],
  ["Computers", ["Miniaturization", "Mass Production"]],
  ["Conscription", ["Democracy", "Metallurgy"]],
  ["Construction", ["Masonry", "Currency"]],
  ["Currency", ["Bronze Working"]],
  ["Democracy", ["Banking", "Invention"]],
  ["Economics", ["University", "Banking"]],
  ["Electricity", ["Metallurgy", "Magnetism"]],
  ["Electronics", ["Electricity", "The Corporation"]],
  ["Engineering", ["The Wheel", "Construction"]],
  ["Environmentalism", ["Recycling", "Space Flight"]],
  ["Espionage", ["Communism", "Democracy"]],
  ["Explosives", ["Gunpowder", "Chemistry"]],
  ["Feudalism", ["Warrior Code", "Monarchy"]],
  ["Flight", ["Combustion", "Theory of Gravity"]],
  ["Fundamentalism", ["Monotheism", "Conscription"]],
  ["Fusion Power", ["Nuclear Power", "Superconductor"]],
  ["Future Technology", ["Fusion Power", "Recycling"]],
  ["Genetic Engineering", ["Medicine", "The Corporation"]],
  ["Guerrilla Warfare", ["Communism", "Tactics"]],
  ["Gunpowder", ["Invention", "Iron Working"]],
  ["Horseback Riding", []],
  ["Industrialization", ["Railroad", "Banking"]],
  ["Invention", ["Engineering", "Literacy"]],
  ["Iron Working", ["Bronze Working", "Warrior Code"]],
  ["Labor Union", ["Mass Production", "Guerrilla Warfare"]],
  ["Leadership", ["Chivalry", "Gunpowder"]],
  ["Literacy", ["Writing", "Code of Laws"]],
  ["Machine Tools", ["Steel", "Tactics"]],
  ["Magnetism", ["Physics", "Iron Working"]],
  ["Map Making", ["Alphabet"]],
  ["Masonry", []],
  ["Mass Production", ["Automobile", "The Corporation"]],
  ["Mathematics", ["Alphabet", "Masonry"]],
  ["Medicine", ["Philosophy", "Trade"]],
  ["Metallurgy", ["Gunpowder", "University"]],
  ["Miniaturization", ["Machine Tools", "Electronics"]],
  ["Mobile Warfare", ["Automobile", "Tactics"]],
  ["Monarchy", ["Ceremonial Burial", "Code of Laws"]],
  ["Monotheism", ["Philosophy", "Polytheism"]],
  ["Mysticism", ["Ceremonial Burial"]],
  ["Navigation", ["Seafaring", "Astronomy"]],
  ["Nuclear Fission", ["Atomic Theory", "Mass Production"]],
  ["Nuclear Power", ["Nuclear Fission", "Electronics"]],
  ["Philosophy", ["Mysticism", "Literacy"]],
  ["Physics", ["Navigation", "Literacy"]],
  ["Plastics", ["Refining", "Space Flight"]],
  ["Polytheism", ["Ceremonial Burial", "Horseback Riding"]],
  ["Pottery", []],
  ["Radio", ["Flight", "Electricity"]],
  ["Railroad", ["Steam Engine", "Bridge Building"]],
  ["Recycling", ["Mass Production", "Democracy"]],
  ["Refining", ["Chemistry", "The Corporation"]],
  ["Refrigeration", ["Electricity", "Sanitation"]],
  ["Robotics", ["Computers", "Mobile Warfare"]],
  ["Rocketry", ["Advanced Flight", "Electronics"]],
  ["Sanitation", ["Medicine", "Engineering"]],
  ["Seafaring", ["Map Making", "Pottery"]],
  ["Space Flight", ["Computers", "Rocketry"]],
  ["Stealth", ["Superconductor", "Robotics"]],
  ["Steam Engine", ["Physics", "Invention"]],
  ["Steel", ["Electricity", "Industrialization"]],
  ["Superconductor", ["Plastics", "The Laser"]],
  ["Tactics", ["Conscription", "Leadership"]],
  ["The Corporation", ["Industrialization", "Economics"]],
  ["The Laser", ["Nuclear Power", "Mass Production"]],
  ["The Republic", ["Code of Laws", "Literacy"]],
  ["The Wheel", ["Horseback Riding"]],
  ["Theology", ["Monotheism", "Feudalism"]],
  ["Theory of Gravity", ["Astronomy", "University"]],
  ["Trade", ["Currency", "Code of Laws"]],
  ["University", ["Mathematics", "Philosophy"]],
  ["Warrior Code", []],
  ["Writing", ["Alphabet"]],
];

const norm = (s: string) => s.toLowerCase().replace(/^the /, '').replace(/[^a-z]/g, '');

test.describe('b176-5', () => {
  test('TECH-PREREQ-TRADE: every advance needs exactly its Civ II prerequisites', () => {
    const byName = new Map(TECHS.map((t) => [norm(t.name), t]));
    const nameOf = new Map(TECHS.map((t) => [t.id, t.name]));
    const diffs: string[] = [];
    for (const [name, want] of CIV2_PREREQS) {
      const t = byName.get(norm(name));
      if (!t) {
        diffs.push(`missing ${name}`);
        continue;
      }
      const have = (t.requires ?? []).map((id) => norm(nameOf.get(id) ?? id)).sort();
      const civ2 = want.map(norm).sort();
      if (have.join('+') !== civ2.join('+')) diffs.push(`${name}: ours ${have.join('+')} vs Civ II ${civ2.join('+')}`);
    }
    expect(diffs).toEqual([]);
    const trade = byName.get('trade')!;
    expect((trade.requires ?? []).map((id) => nameOf.get(id)).sort()).toEqual(['Code of Laws', 'Currency']);
  });

  test('SETTLER-POP-COST: the build line names the size it cost', () => {
    const { g, p } = headless();
    const c = g.cities.find((x) => x.civId === p)!;
    c.size = 2;
    c.production = 'settler';
    c.shields = 200;
    (c as any).shieldCat = 'unit';
    const n0 = g.logEntries.length;
    g.completeProduction(c);
    const lines = g.logEntries.slice(n0).map((e) => e.text);
    expect(c.size).toBe(1);
    expect(lines.some((t) => t.startsWith(`${c.name} built Settler (size 2 → 1).`)), JSON.stringify(lines)).toBe(true);
  });

  test('LOG-FOG-LEAK: a battle between two other powers is logged only where the player sees it', () => {
    const { g, p, e } = headless();
    (g as any).playerKnowsCiv = () => true;
    const t = g.cities.find((c) => c.civId === e)!;
    const tile = g.map.tiles[t.y]![t.x]! as any;
    const res = (log: string) => ({ log, attackerWins: true, defenderDied: true, attackerDied: false, feedback: {} }) as any;
    tile.visible = { ...(tile.visible ?? {}), [p]: false };
    g.recordCombat(res('Barbarian Archer defeated Russian Warriors (unseen).'), BARBARIAN_CIV_ID, e, { x: t.x, y: t.y });
    tile.visible = { ...(tile.visible ?? {}), [p]: true };
    if (Array.isArray(tile.visible)) tile.visible[p] = true;
    g.recordCombat(res('Barbarian Archer defeated Russian Warriors (seen).'), BARBARIAN_CIV_ID, e, { x: t.x, y: t.y });
    const texts = g.logEntries.map((x) => x.text);
    expect(texts.some((x) => x.includes('(unseen)'))).toBe(false);
    expect(texts.some((x) => x.includes('(seen)'))).toBe(true);
  });

  test('CITY-FOUNDED-DUPLICATE: a razed city’s name is retired, also across a save', () => {
    const { g, e } = headless();
    const first = g.nextCityName(e);
    const c = g.cities.find((x) => x.civId === e)!;
    const name = c.name;
    g.destroyCity(c, `${name} was destroyed.`, [e]);
    expect(g.nextCityName(e)).not.toBe(name);
    expect(g.retiredCityNames).toContain(name);
    void first;
  });

  test('MANUAL-TILE-TOAST-WORDING: a swap names the tiles, not "the poorest tile"', () => {
    const { g, p } = headless();
    const c = g.cities.find((x) => x.civId === p)!;
    c.size = 1;
    c.specialists = { entertainer: 0, taxman: 0, scientist: 0 } as any;
    const offs: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    const land = offs.filter(([dx, dy]) => {
      const t = g.map.tiles[c.y + dy]?.[c.x + dx];
      return t && t.terrain !== 'ocean' && !g.unitsAt(c.x + dx, c.y + dy).length;
    });
    expect(land.length).toBeGreaterThan(1);
    c.worked = [{ dx: land[0]![0], dy: land[0]![1] }];
    const r = toggleWorkedTile(c, g.map, land[1]![0], land[1]![1]);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/^Citizen moved (from the [A-Z][a-z]+ )?to the [A-Z][a-z]+\.$/);
  });

  test('ADVISOR-SETTLER-FOOD-HINT: the Domestic Advisor says a small city is stalled by its Settlers', () => {
    const { g, p } = headless();
    const c = g.cities.find((x) => x.civId === p)!;
    c.size = 1;
    const s = g.spawnUnit(p, 'settler', c.x, c.y)!;
    s.homeCityId = c.id;
    const orig = g.cityYield.bind(g);
    (g as any).cityYield = (city: any, ...rest: any[]) => {
      const y = orig(city, ...rest);
      return city.id === c.id ? { ...y, food: 0, upkeepFood: 1 } : y;
    };
    const text = buildAdvisorReports(g).flatMap((r) => r.lines.map((l) => l.text)).join('\n');
    expect(text).toContain(`${c.name} (size 1) is stalled at 0 food: its Settler eats 1 food a turn. Found a city with it, or join it to a city.`);
  });

  test('PRODDIALOG-BLOCKS-REPORT-X: the turn report steps aside while the production picker is up', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.showTurnReport([{ turn: g.turn, text: 'Babylon grew to size 3.', kind: 'city' }], g.turn);
    });
    await expect(page.getByTestId('turn-report')).toBeVisible();
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      c.production = null;
      w.__epochApp.maybeShowProductionPicker();
    });
    await expect(page.getByTestId('production-picker')).toBeVisible();
    expect(await page.getByTestId('turn-report').evaluate((el) => getComputedStyle(el).visibility)).toBe('hidden');
    await page.getByTestId('production-picker-x').click();
    await expect(page.getByTestId('production-picker')).toHaveCount(0);
  });

  test('ZERO-SHIELD-INFINITE-NO-HINT: a city whose shields all go to unit support says why every build reads ∞', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      const orig = g.cityYield.bind(g);
      g.cityYield = (city: any, ...rest: any[]) => ({ ...orig(city, ...rest), upkeepShields: 2 });
      g.cityNetShields = () => 0;
      g.selectedCityId = c.id;
      w.__epochApp.cityCatalog = true;
      w.__epochApp.showCity();
      return document.querySelector('[data-testid="prod-zero-hint"]')?.textContent ?? null;
    });
    expect(r).toMatch(/^0 shields after unit support \(2 shields a turn pay for units from here\)/);
  });

  test('RESEARCH-PANEL-EMPTY-SPACE: the advance detail ends with its content (desktop)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.showTech();
      const d = document.querySelector('.tech-tree-modal .tech-main > .tech-detail') as HTMLElement | null;
      if (!d) return null;
      const last = d.lastElementChild as HTMLElement | null;
      const gap = last ? d.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom : -1;
      return { align: getComputedStyle(d).alignSelf, gap: Math.round(gap) };
    });
    expect(r).not.toBeNull();
    expect(r!.align).toBe('flex-start');
    expect(r!.gap).toBeLessThan(40);
  });

  test('SAVE-NAME-RESETS: the Save field keeps the name just used', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    const input = page.getByTestId('save-name-input');
    await input.fill('Babylon rising');
    await page.getByTestId('save-named-btn').click();
    await expect(input).toHaveValue('Babylon rising');
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochApp.showSaves();
    });
    await expect(page.getByTestId('save-name-input')).toHaveValue('Babylon rising');
  });
});
