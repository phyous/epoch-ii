import { test, expect, type Page } from '@playwright/test';

/**
 * SAVE-NAME-GARBLED-TYPING — typing a multi-character name quickly into Save/Load yields
 * exactly what was typed (no out-of-order chars / caret jump). Ctrl+A selects all; Backspace
 * deletes. A rebuild mid-edit keeps the live draft. Focus-slip keys insert at the caret.
 *
 * SHOWME-CARD-OVER-CITY — 'Show me' on a volunteered Steward card opens the city and the
 * advisor popup is gone (not drawn over the city screen at z-index 800).
 *
 * ENDTURN-NEEDS-TWO-CLICKS — after dismissing the turn report, one End Turn click advances
 * when the disc says endturn (documents leftover overlays / swallowed clicks).
 */

type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page, moments = 'off'): Promise<void> {
  await page.addInitScript((mode) => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-moments', JSON.stringify({ mode }));
  }, moments);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

async function openSaveViaMenu(page: Page) {
  await page.getByTestId('btn-menu').click();
  await page.getByTestId('btn-saves').click();
  const input = page.getByTestId('save-name-input');
  await expect(input).toBeVisible();
  await input.click();
  await expect(input).toBeFocused();
  return input;
}

/** Starve the player's first city so the Steward's volunteered line has panel:'city'. */
async function starvePlayerCity(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const pid = g.config.playerCivId;
    const c = g.cities.find((x: any) => x.civId === pid)!;
    g.cities = [c, ...g.cities.filter((x: any) => x !== c)];
    c.size = 5;
    c.food = 0;
    c.worked = [];
    c.specialists = { entertainer: 5, taxman: 0, scientist: 0 };
    c.buildings = ['palace', 'granary', 'temple'];
    c.celebrating = false;
    c.disorderTurns = 0;
    return { id: c.id, name: c.name, x: c.x, y: c.y };
  });
}

test.describe('SAVE-NAME-GARBLED-TYPING', () => {
  test('fast multi-char type matches; Ctrl+A selects all; Backspace deletes', async ({ page }) => {
    await boot(page);
    const input = await openSaveViaMenu(page);

    await page.keyboard.press('Control+a');
    const sel = await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd, el.value.length]);
    expect(sel[0]).toBe(0);
    expect(sel[1]).toBe(sel[2]);

    await page.keyboard.type('QuickSave-42', { delay: 0 });
    await expect(input).toHaveValue('QuickSave-42');

    await page.keyboard.press('Control+a');
    await expect
      .poll(() => input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd, el.value.length]))
      .toEqual([0, 12, 12]);

    await page.keyboard.press('Backspace');
    await expect(input).toHaveValue('');
    await page.keyboard.type('abc', { delay: 0 });
    await input.evaluate((el: HTMLInputElement) => el.setSelectionRange(1, 1));
    await page.keyboard.type('XY', { delay: 0 });
    await expect(input).toHaveValue('aXYbc');

    // Rebuild mid-edit keeps the live draft (not the default name).
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    await expect(page.getByTestId('save-name-input')).toHaveValue('aXYbc');
  });

  test('focus-slip printable keys insert at the caret (no jump-to-end scramble)', async ({ page }) => {
    await boot(page);
    const input = await openSaveViaMenu(page);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('hello', { delay: 0 });
    await input.evaluate((el: HTMLInputElement) => el.setSelectionRange(2, 2));
    await page.evaluate(() => (document.querySelector('[data-testid="play-screen"]') as HTMLElement).focus());
    await page.keyboard.type('ZZ', { delay: 0 });
    await expect(input).toHaveValue('heZZllo');
  });
});

test.describe('SHOWME-CARD-OVER-CITY', () => {
  test("volunteered Steward 'Show me' opens the city and removes the advisor card", async ({ page }) => {
    await boot(page, 'full');
    const city = await starvePlayerCity(page);

    // Prefer the e2e hook; fall back to moments.demo('advice') (also calls showAdvisorPopup).
    await page.evaluate((c) => {
      const w = window as unknown as W & { __epochShowAdvisorPopup?: (app: any, l: any) => void };
      if (typeof w.__epochShowAdvisorPopup === 'function') {
        w.__epochShowAdvisorPopup(w.__epochApp, {
          id: 'domestic',
          mood: 'worried',
          text: `My lord, the granaries of ${c.name} are empty.`,
          facts: [],
          urgency: 2,
          topic: `starve-${c.id}`,
          cityId: c.id,
          panel: 'city',
        });
      } else {
        void w.__epochApp.moments.demo('advice');
      }
    }, city);
    const popup = page.getByTestId('advisor-popup');
    await expect(popup).toBeVisible();
    const act = page.getByTestId('advisor-popup-act');
    // demo('advice') picks the first worried line — with a starving city that is the Steward.
    await expect(act).toHaveText('Show me');

    // Before the click the card sits above the overlay (z-index 800 > 100).
    const z = await popup.evaluate((el) => Number(getComputedStyle(el as HTMLElement).zIndex));
    expect(z).toBeGreaterThanOrEqual(100);

    await act.click();
    await expect(page.getByTestId('city-modal')).toBeVisible();
    // Immediate dismiss — not a 160 ms fade left drawn over the city (base keeps .adv-pop).
    await expect(page.getByTestId('advisor-popup')).toHaveCount(0);
    await expect(page.getByTestId('city-modal')).toContainText(city.name);
  });
});

test.describe('ENDTURN-NEEDS-TWO-CLICKS', () => {
  test('after closing the turn report, one End Turn click advances the turn', async ({ page }) => {
    await boot(page, 'off');
    const allDone = async () => {
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) {
          u.moved = true;
          u.movesLeft = 0;
          u.fortified = true;
          u.sentry = false;
        }
        g.selectedUnitId = null;
        w.__epochApp.updateHUD();
      });
    };
    await allDone();
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'endturn');
    await page.getByTestId('btn-endturn').click();
    await page.waitForTimeout(500);
    const report = page.getByTestId('turn-report');
    if (await report.isVisible()) {
      await page.getByTestId('btn-turn-report-close').click();
      await expect(report).toBeHidden();
    }
    await allDone();
    await expect(page.getByTestId('btn-endturn')).toHaveAttribute('data-state', 'endturn');

    const blocked = await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="btn-endturn"]') as HTMLElement;
      return {
        waiting: btn.classList.contains('is-waiting'),
        pe: getComputedStyle(btn).pointerEvents,
        overlay: !document.querySelector('[data-testid="overlay"]')?.classList.contains('hidden'),
        popup: !!document.querySelector('[data-testid="advisor-popup"]'),
        mo: !!document.querySelector('[data-testid="moment-layer"]'),
        confirm: !!document.querySelector('.confirm-layer'),
      };
    });
    expect(blocked).toEqual({
      waiting: false,
      pe: 'auto',
      overlay: false,
      popup: false,
      mo: false,
      confirm: false,
    });

    const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await page.getByTestId('btn-endturn').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBeGreaterThan(t0);
  });
});
