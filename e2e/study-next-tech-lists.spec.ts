import { test, expect, type Page } from '@playwright/test';

/**
 * STUDY-NEXT-INCOMPLETE / TECH-PREREQ-MISMATCH: popup, Advisors > Science and the tree
 * all list every researchable advance (researchableTechs); locked tree costs are projected.
 *
 * Moments default to Off under automation (navigator.webdriver); these tests opt in with
 * `window.__epochMoments`.
 */

type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string; __epochMomentsLog?: string[] };

async function boot(page: Page, mode: 'full' | 'brief' | 'off' = 'full', keepIntro = false): Promise<void> {
  await page.addInitScript((m) => {
    (window as unknown as W).__epochMoments = m;
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  }, mode);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate((keep) => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    if (!keep) w.__epochApp.moments.reset();
  }, keepIntro);
}

/** Found the capital, set production, clear pickers: a quiet map ready for End Turn. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const a = w.__epochApp;
    const pid = g.config.playerCivId;
    if (!g.cities.some((c: any) => c.civId === pid)) {
      const s = g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler);
      g.foundCity(s);
    }
    for (const c of g.cities) if (c.civId === pid) c.production = 'warrior';
    const civ = g.playerCiv;
    if (!civ.researching) civ.researching = 'alphabet';
    g.playerProductionIdleQueue = [];
    g.pendingPrompts = [];
    g.pendingDiplomacy = [];
    a.productionPickerGate = false;
    a.sciencePickerGate = false;
    a.hideOverlay();
    a.screen = 'playing';
    g.screen = 'playing';
    a.updateHUD();
  });
}

async function endTurn(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as W).__epochApp.doEndTurn());
}

const START = ['alphabet', 'ceremonial_burial', 'horseback_riding', 'masonry', 'pottery'];
// Researchable once Bronze Working lands (prereq table, Civ II).
const EXPECT = ['warrior_code', 'code_of_laws', 'map_making', 'writing', 'mysticism', 'currency', 'the_wheel', 'polytheism', 'mathematics'];

async function setTechs(page: Page, finish: boolean): Promise<void> {
  await page.evaluate(({ start, finish }) => {
    const g = (window as unknown as W).__epochGame;
    const civ = g.playerCiv;
    civ.techs = finish ? [...start] : [...start, 'bronze_working'];
    civ.researchGoal = null;
    civ.futureTechs = 0;
    civ.researching = finish ? 'bronze_working' : null;
    civ.researchProgress = finish ? g.researchCost(civ, 'bronze_working') + 5 : 0;
  }, { start: START, finish });
}

test.describe('study next: every researchable advance is reachable', () => {
  test('discovery card: 3 recommended up front, the rest under More…, all pickable', async ({ page }) => {
    await boot(page, 'full');
    await settle(page);
    await setTechs(page, true);
    await endTurn(page);
    await expect(page.getByTestId('moment-tech')).toBeVisible();
    await expect(page.getByTestId('moment-tech-name')).toHaveText('Bronze Working');
    const ids = await page.locator('[data-testid^="moment-next-"].mo-opt').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.tech));
    expect([...ids].sort()).toEqual([...EXPECT].sort());
    await expect(page.locator('.mo-next > .mo-opt')).toHaveCount(3);
    await page.getByTestId('moment-next-more').locator('summary').click();
    await page.getByTestId('moment-next-writing').click();
    await expect(page.getByTestId('moment-research')).toHaveText('Research Writing');
    await page.getByTestId('moment-research').click();
    await expect(page.getByTestId('moment-layer')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.researching)).toBe('writing');
  });

  test('Advisors > Science lists every researchable advance (no cap of 5)', async ({ page }) => {
    await boot(page, 'off');
    await settle(page);
    await setTechs(page, false);
    await page.evaluate(() => {
      const w = window as unknown as W;
      // (null would open the science picker first; the current target is listed separately)
      w.__epochGame.playerCiv.researching = 'mathematics';
      w.__epochApp.showAdvisors('overview');
    });
    const line = page.locator('.advisor-lines', { hasText: 'Available next:' }).getByText(/Available next:/);
    await expect(line).toBeVisible();
    const txt = (await line.textContent()) ?? '';
    for (const n of ['Warrior Code', 'Code of Laws', 'Map Making', 'Writing', 'Mysticism', 'Currency', 'The Wheel', 'Polytheism']) expect(txt).toContain(n);
  });

  test('tech tree: a locked advance shows its cost once reached, not the flat next-advance cost', async ({ page }) => {
    await boot(page, 'off');
    await settle(page);
    await setTechs(page, false);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochGame.playerCiv.researching = 'writing';
      w.__epochApp.techSelectedId = null;
      w.__epochApp.showTech();
      const meta = (id: string) => (document.querySelector(`.tech-node[data-tech="${id}"] .tech-node-meta`) as HTMLElement).textContent!;
      return { avail: meta('currency'), locked: meta('monarchy'), known: meta('alphabet') };
    });
    const num = (s: string) => Number(/\d+/.exec(s)![0]);
    expect(r.locked.startsWith('~')).toBe(true);
    expect(num(r.locked)).toBeGreaterThan(num(r.avail));
    expect(r.known.startsWith('—')).toBe(true);
  });
});
