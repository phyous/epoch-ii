import { test, expect, type Page } from '@playwright/test';

/**
 * PRES-15..18 sound parity in the browser (audio muted so CI stays quiet):
 * the Pick Music window lists the era tracks, era advances swap the automatic bed,
 * pinning still works, and game events log the right cue in window.__epochSound.
 * Also captures the music picker at phone and desktop sizes into docs/design/gaps2/.
 *
 *   npx vite build && E2E_PORT=4235 npx playwright test -c e2e/pw.local.config.ts gaps2-sound
 */
type W = Window & {
  __epochGame: any;
  __epochApp: any;
  __epochSound: { currentMusicKey: () => string | null; soundEvents: string[]; pickedMusic: () => string };
};

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  // A gesture unlocks audio (music stays muted).
  await page.mouse.click(5, 5);
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
    const a = w.__epochApp;
    a.productionPickerGate = false;
    a.sciencePickerGate = false;
    a.hideOverlay();
    a.screen = 'playing';
    w.__epochGame.screen = 'playing';
    a.updateHUD();
  });
}

async function openPicker(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.hideOverlay();
    w.__epochApp.closeDrawer?.();
  });
  await page.getByTestId('btn-menu').click();
  await page.waitForTimeout(250);
  await page.getByTestId('menu-music-pick').click();
  await page.getByTestId('music-modal').waitFor();
}

const key = (page: Page) => page.evaluate(() => (window as unknown as W).__epochSound.currentMusicKey());

test('era music: picker lists era tracks and era advance swaps the bed', async ({ page }) => {
  await boot(page);
  expect(await key(page)).toBe('peace');

  await openPicker(page);
  for (const id of ['auto', 'title', 'peace', 'war', 'medieval-peace', 'medieval-war', 'industrial-peace', 'industrial-war', 'modern-peace', 'modern-war']) {
    await expect(page.getByTestId(`music-track-${id}`)).toBeVisible();
  }
  await page.getByTestId('music-track-industrial-peace').click();
  await expect(page.getByTestId('music-track-industrial-peace')).toHaveAttribute('aria-checked', 'true');
  expect(await key(page)).toBe('industrial-peace');
  await page.getByTestId('music-track-auto').click();
  expect(await key(page)).toBe('peace');

  // Grant a medieval advance and end the turn: the automatic bed follows the era.
  const k = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const civ = g.playerCiv;
    for (const t of ['feudalism', 'monotheism', 'chivalry']) if (!civ.techs.includes(t)) civ.techs.push(t);
    w.__epochApp.hideOverlay();
    const pc = g.config.playerCivId;
    g.config.playerCivId = -1;
    g.runAiCiv(pc);
    g.config.playerCivId = pc;
    g.endTurn();
    return { era: g.musicEra(), key: w.__epochSound.currentMusicKey() };
  });
  expect(k.era).toBe('medieval');
  expect(k.key).toBe('medieval-peace');
});

test('game events log distinct cues', async ({ page }) => {
  await boot(page);
  const ev = await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pc = g.config.playerCivId;
    const log = w.__epochSound.soundEvents;
    log.length = 0;
    const settler = g.units.find((u: any) => u.civId === pc && u.typeId === 'settler');
    g.foundCity(settler);
    const cap = g.cities.find((c: any) => c.civId === pc);
    cap.production = 'barracks';
    g.completeProduction(cap);
    const bomber = g.spawnUnit(pc, 'bomber', cap.x, cap.y);
    const nx = cap.x + 1;
    g.moveUnitAlongPath(bomber, nx, cap.y);
    return [...log];
  });
  expect(ev).toContain('city:founded');
  expect(ev).toContain('city:building');
  expect(ev).toContain('move:air');
});

for (const [name, vp] of [
  ['390', { width: 390, height: 844 }],
  ['1440', { width: 1440, height: 900 }],
] as const) {
  test(`music picker screenshot ${name}`, async ({ page }) => {
    await page.setViewportSize(vp);
    await boot(page);
    await openPicker(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `docs/design/gaps2/music-picker-${name}.jpg`, type: 'jpeg', quality: 55 });
  });
}
