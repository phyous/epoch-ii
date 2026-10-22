/** TECH-PICK-TALLER-THAN-SCREEN (b179): the discovery card with More… open must wheel-scroll to its Research button (phones failed on base: the card's overscroll-behavior: none stopped the wheel). */
import { test, expect, type Page } from '@playwright/test';
type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string };
const START = ['alphabet', 'ceremonial_burial', 'masonry', 'horseback_riding', 'pottery'];
for (const [vw, vh] of [[390, 700], [390, 844], [1280, 620], [844, 390]]) test(`TECH-PICK-FITS ${vw}x${vh}: discovery card with More… open fits and wheel-scrolls to Research`, async ({ page }) => {
  await page.setViewportSize({ width: vw, height: vh });
  await page.addInitScript(() => {
    (window as unknown as W).__epochMoments = 'full';
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate((start) => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    w.__epochApp.moments.reset();
    const g = w.__epochGame; const a = w.__epochApp; const pid = g.config.playerCivId;
    if (!g.cities.some((c: any) => c.civId === pid)) g.foundCity(g.units.find((u: any) => u.civId === pid && g.getUnitType(u.typeId).settler));
    for (const c of g.cities) if (c.civId === pid) c.production = 'warrior';
    g.playerProductionIdleQueue = []; g.pendingPrompts = []; g.pendingDiplomacy = [];
    a.productionPickerGate = false; a.sciencePickerGate = false; a.hideOverlay(); a.screen = 'playing'; g.screen = 'playing';
    const civ = g.playerCiv;
    civ.techs = [...start]; civ.researchGoal = null; civ.futureTechs = 0; civ.researching = 'bronze_working';
    civ.researchProgress = g.researchCost(civ, 'bronze_working') + 5;
    a.doEndTurn();
  }, START);
  await expect(page.getByTestId('moment-tech')).toBeVisible();
  await page.getByTestId('moment-next-more').locator('summary').click();
  await page.waitForTimeout(1600);
  const card = page.locator('.mo-tech-card');
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="moment-research"]')!.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, vh: innerHeight };
  });
  expect(r.top).toBeGreaterThanOrEqual(0);
  expect(r.bottom).toBeLessThanOrEqual(r.vh);
});
