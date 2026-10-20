import { test, expect, type Page } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

/**
 * Diplomacy: AI envoy (tribute demand) modal on desktop and a phone, and the
 * negotiation meeting screen (screenshots into docs/screenshots/diplomacy/).
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(__dirname, '../docs/screenshots/diplomacy');

type W = Window & { __epochGame: any; __epochApp: any };

test.beforeAll(() => {
  fs.mkdirSync(SHOTS, { recursive: true });
});

async function settlePickers(page: Page) {
  for (let i = 0; i < 4; i++) {
    if (await page.getByTestId('science-picker').isVisible()) {
      await page.locator('[data-testid="science-picker"] .science-pick-row').first().click();
      await page.getByTestId('science-begin').click();
      continue;
    }
    if (await page.getByTestId('production-picker').isVisible()) {
      await page.locator('[data-testid="production-picker"] .science-pick-row').first().click();
      await page.getByTestId('production-begin').click();
      continue;
    }
    break;
  }
}

async function startGame(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
  });
  await page.goto('/');
  await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('btn-new').click();
  await expect(page.getByTestId('newgame-screen')).toBeVisible();
  await page.locator('details.advanced-seed').evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await page.getByTestId('input-seed').fill('42');
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  await settlePickers(page);
}

/** Give the player a rival with some history so the meeting has content. */
async function stageRival(page: Page): Promise<number> {
  return page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const me = g.civs[p];
    const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian && c.inGame);
    if (!me.met.includes(ai.id)) me.met.push(ai.id);
    if (!ai.met.includes(p)) ai.met.push(p);
    me.gold = 180;
    ai.gold = 140;
    for (const t of ['alphabet', 'ceremonial_burial', 'pottery', 'writing']) if (!me.techs.includes(t)) me.techs.push(t);
    for (const t of ['bronze_working', 'masonry', 'horseback_riding', 'the_wheel']) if (!ai.techs.includes(t)) ai.techs.push(t);
    ai.attitudes[p] = 12;
    (window as unknown as W).__epochApp.updateHUD();
    return ai.id as number;
  });
}

async function noHorizontalOverflow(page: Page, label: string) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  expect(m.sw, `horizontal overflow at ${label}`).toBeLessThanOrEqual(m.iw);
}

async function tributeFlow(page: Page, shot: string) {
  await startGame(page);
  const rival = await stageRival(page);
  const opened = await page.evaluate((id) => (window as unknown as W).__epochApp.debugDiploEvent('demand-tribute', id), rival);
  expect(opened).toBe(true);
  const modal = page.getByTestId('diplo-event-modal');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('data-kind', 'demand-tribute');
  await expect(page.getByTestId('de-speech')).toContainText('gold');
  await expect(page.getByTestId('diplo-event-accept')).toBeVisible();
  await expect(page.getByTestId('diplo-event-decline')).toBeVisible();
  // Portrait art loads.
  await expect(page.locator('[data-testid="de-portrait"] .civ-portrait-img.is-loaded')).toHaveCount(1);
  await noHorizontalOverflow(page, 'tribute modal');
  // The modal fits inside the viewport (full-screen sheet on phones).
  const box = await modal.boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.width).toBeLessThanOrEqual(vp.width + 1);
  await page.screenshot({ path: path.join(SHOTS, shot) });
  const goldBefore = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    return g.civs[g.config.playerCivId].gold as number;
  });
  await page.getByTestId('diplo-event-accept').click();
  await expect(page.getByTestId('diplo-event-continue')).toBeVisible();
  await expect(page.getByTestId('de-speech')).toContainText('tribute');
  const goldAfter = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    return g.civs[g.config.playerCivId].gold as number;
  });
  expect(goldAfter).toBeLessThan(goldBefore);
  await page.getByTestId('diplo-event-continue').click();
  await expect(page.getByTestId('diplo-event-modal')).toHaveCount(0);
  await expect(page.getByTestId('overlay')).toHaveClass(/hidden/);
  const pending = await page.evaluate(() => (window as unknown as W).__epochGame.pendingDiplomacy.length);
  expect(pending).toBe(0);
}

test.describe('Diplomacy desktop 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('AI tribute demand modal appears and can be paid', async ({ page }) => {
    await tributeFlow(page, 'envoy-tribute-1280x800.png');
  });

  test('refusing tribute resolves the envoy and sours relations', async ({ page }) => {
    await startGame(page);
    const rival = await stageRival(page);
    await page.evaluate((id) => (window as unknown as W).__epochApp.debugDiploEvent('demand-tribute', id), rival);
    await expect(page.getByTestId('diplo-event-modal')).toBeVisible();
    const before = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      return g.civs[id].attitudes[g.config.playerCivId] as number;
    }, rival);
    await page.getByTestId('diplo-event-decline').click();
    await expect(page.getByTestId('diplo-event-continue')).toBeVisible();
    const after = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      return g.civs[id].attitudes[g.config.playerCivId] as number;
    }, rival);
    expect(after).toBeLessThan(before);
    await page.getByTestId('diplo-event-continue').click();
    await expect(page.getByTestId('overlay')).toHaveClass(/hidden/);
  });

  test('envoys queued during a turn show after End Turn', async ({ page }) => {
    await startGame(page);
    const rival = await stageRival(page);
    await page.evaluate((id) => {
      const w = window as unknown as W;
      // Queue without showing; the end-of-turn flow must drain it.
      const g = w.__epochGame;
      g.pendingDiplomacy.push({ id: 9001, turn: g.turn, from: id, kind: 'propose-alliance', text: 'Let us stand together.' });
      w.__epochApp.afterTurn();
    }, rival);
    await expect(page.getByTestId('diplo-event-modal')).toHaveAttribute('data-kind', 'propose-alliance');
    await page.getByTestId('diplo-event-decline').click();
    await page.getByTestId('diplo-event-continue').click();
    await expect(page.getByTestId('diplo-event-modal')).toHaveCount(0);
  });

  test('meeting screen: proposals get an answer with a reason', async ({ page }) => {
    await startGame(page);
    const rival = await stageRival(page);
    await page.getByTestId('btn-diplo').click();
    await expect(page.getByTestId('diplo-modal')).toBeVisible();
    await expect(page.getByTestId(`diplo-meet-${rival}`)).toBeVisible();
    await expect(page.locator(`[data-testid="diplo-bust-${rival}"] .civ-portrait-img.is-loaded`)).toHaveCount(1);
    await page.screenshot({ path: path.join(SHOTS, 'leaders-1280x800.png') });
    await page.getByTestId(`diplo-meet-${rival}`).click();
    const meet = page.getByTestId('diplo-meeting');
    await expect(meet).toBeVisible();
    await expect(page.locator('[data-testid="dm-portrait"] .civ-portrait-img.is-loaded')).toHaveCount(1);
    await expect(page.getByTestId('dm-treaty')).toHaveText('No treaty');
    await page.screenshot({ path: path.join(SHOTS, 'meeting-1280x800.png') });
    // Embassy exchange is readily accepted.
    // design2 audience scene: proposals are grouped under text tabs (Treaties · Knowledge ·
    // Envoys & gifts); open the tab that holds the proposal before clicking it.
    await page.getByTestId('dm-tab-envoys').click();
    // play82: rows select, the footer primary proposes (same on every tab).
    await page.getByTestId('dm-embassy').click();
    await expect(page.getByTestId('dm-primary')).toHaveText('Propose embassies');
    await page.getByTestId('dm-primary').click();
    await expect(page.getByTestId('dm-speech')).toContainText(/envoys/i);
    // A tech swap gets a verdict line either way.
    await page.getByTestId('dm-tab-knowledge').click();
    await page.getByTestId('dm-swap').click();
    await expect(page.getByTestId('dm-speech')).not.toHaveText('');
    await expect(page.locator('[data-testid="dm-portrait"] .civ-portrait-img.is-loaded')).toHaveCount(1);
    await page.screenshot({ path: path.join(SHOTS, 'meeting-reply-1280x800.png') });
    // TAKE-LEAVE: an audience opened from the Diplomacy list returns to it.
    await page.getByTestId('dm-close').click();
    await expect(page.locator('[data-meet]').first()).toBeVisible();
  });
});

test.describe('Diplomacy phone 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('AI tribute demand modal appears and can be answered by touch', async ({ page }) => {
    await tributeFlow(page, 'envoy-tribute-390x844.png');
  });

  test('meeting screen is a full-screen sheet', async ({ page }) => {
    await startGame(page);
    const rival = await stageRival(page);
    await page.evaluate((id) => (window as unknown as W).__epochApp.showDiploMeeting(id), rival);
    const meet = page.getByTestId('diplo-meeting');
    await expect(meet).toBeVisible();
    await expect(page.locator('[data-testid="dm-portrait"] .civ-portrait-img.is-loaded')).toHaveCount(1);
    const box = await meet.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(385);
    await noHorizontalOverflow(page, 'meeting');
    await page.screenshot({ path: path.join(SHOTS, 'meeting-390x844.png') });
    // design2 audience scene: tribute lives under the "Envoys & gifts" tab.
    await page.getByTestId('dm-tab-envoys').tap();
    await page.getByTestId('dm-tribute').tap();
    await expect(page.getByTestId('dm-primary')).toContainText('Demand');
    await page.getByTestId('dm-primary').tap();
    await expect(page.getByTestId('dm-speech')).not.toHaveText('');
    await expect(page.locator('[data-testid="dm-portrait"] .civ-portrait-img.is-loaded')).toHaveCount(1);
    await page.screenshot({ path: path.join(SHOTS, 'meeting-reply-390x844.png') });
    await page.getByTestId('dm-close').tap();
    await expect(page.getByTestId('overlay')).toHaveClass(/hidden/);
  });
});
