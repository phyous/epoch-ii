import { test, expect, type Page } from '@playwright/test';
import { asMainGame } from './b176-helpers';
import { migrationTests, prefs, OLD_BODIES, type W } from './save-storage-fixture';

/**
 * SAVE-STORAGE-FULL (Chromium): the old-format store migrates losing nothing (shared with
 * save-storage-full-webkit.spec.ts), Save works again at the count that failed, a failed
 * save keeps its typed name, Save/Load shows storage use, and autosave on a full store
 * warns persistently instead of a per-turn toast.
 */

migrationTests('chromium');

test.describe('SAVE-STORAGE-FULL', () => {
  async function tiny(page: Page): Promise<void> {
    await prefs(page);
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
  }

  test('a failed save keeps the typed name and says why in the dialog', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const orig = Storage.prototype.setItem;
      (window as unknown as { __unpatch: () => void }).__unpatch = () => (Storage.prototype.setItem = orig);
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k.startsWith('epoch-ii-named-')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return orig.call(this, k, v);
      };
    });
    await page.keyboard.press('Control+s');
    const input = page.getByTestId('save-name-input');
    await expect(input).toBeFocused();
    await page.keyboard.type('My long campaign', { delay: 0 });
    // A mouse click on Save (focus leaves the field: the old build reset it to the default).
    await page.getByTestId('save-named-btn').click();
    await expect(page.getByTestId('ui-toast')).toContainText(/Storage is full/);
    await expect(page.getByTestId('save-error')).toContainText(/Storage is full/);
    await expect(input).toHaveValue('My long campaign');
    // A list refresh keeps it too.
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    await expect(input).toHaveValue('My long campaign');
    // Room again: the same click saves under the typed name.
    await page.evaluate(() => (window as unknown as { __unpatch: () => void }).__unpatch());
    await page.getByTestId('save-named-btn').click();
    await expect(page.getByTestId('ui-toast')).toContainText('Saved “My long campaign”');
    await expect(page.getByTestId('save-error')).toHaveCount(0);
  });

  test('a save whose index entry cannot be written is rolled back; an orphaned body is listed again', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k === 'epoch-ii-save-index') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return orig.call(this, k, v);
      };
      const res = w.__epochSaveStore.writeSlot('epoch-ii-named-1790000000000', w.__epochGame.serialize(), { ...w.__epochGame.saveMeta(), name: 'Lost?' });
      Storage.prototype.setItem = orig;
      return { ok: res.ok, full: res.full, body: localStorage.getItem('epoch-ii-named-1790000000000') };
    });
    expect(r).toEqual({ ok: false, full: true, body: null });
    // An orphan from an older build (body, no index entry) shows up again, as recovered.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochSaveStore.writeSlot('epoch-ii-named-1790000000000', w.__epochGame.serialize());
      w.__epochApp.showSaves();
    });
    await expect(page.getByTestId('save-row-epoch-ii-named-1790000000000')).toContainText(/Recovered save \(turn \d+\)/);
  });

  test('Save/Load shows storage use, each save’s size, and sorts by largest or oldest (desktop and 390x844)', async ({ page }, info) => {
    await prefs(page);
    await page.addInitScript(
      ({ big }) => {
        if (sessionStorage.getItem('ssf-ind')) return;
        sessionStorage.setItem('ssf-ind', '1');
        const day = 86_400_000;
        const now = Date.now();
        const idx: Record<string, unknown> = {};
        const add = (key: string, body: string, name: string, date: number) => {
          localStorage.setItem(key, body);
          idx[key] = { key, kind: 'named', civId: 0, civName: 'Romans', leader: 'Caesar', turn: 421, year: 1920, mapSize: 'classic_normal', date, size: body.length, name };
        };
        add(`epoch-ii-named-${now - 2 * day}`, big, 'Big old campaign', now - 2 * day);
        localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
      },
      { big: OLD_BODIES[0]! }
    );
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    // Two fresh named saves of the running (tiny) game, one dated older than the big one.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochSaveStore.writeSlot('epoch-ii-named-1700000000000', g.serialize(), { ...g.saveMeta(), name: 'Ancient tiny' });
      const idx = w.__epochSaveStore.readIndex();
      idx['epoch-ii-named-1700000000000'].date = Date.now() - 30 * 86_400_000;
      localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
      w.__epochSaveStore.writeSlot('epoch-ii-named-1800000000000', g.serialize(), { ...g.saveMeta(), name: 'Fresh tiny' });
    });
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    const modal = page.getByTestId('saves-modal');
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('save-storage-text')).toHaveText(/^\d+(\.\d{1,2})? \/ 5 MB$/);
    const meter = page.getByTestId('save-storage').getByRole('meter');
    expect(Number(await meter.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    const names = () => page.locator('[data-testid="named-saves"] .sv-name').allTextContents();
    expect(await names()).toEqual(['Fresh tiny', 'Big old campaign', 'Ancient tiny']);
    for (const row of await page.locator('[data-testid="named-saves"] > li').all()) {
      await expect(row.locator('[data-testid^="save-bytes-"]')).toHaveText(/^\d+ KB$/);
    }
    await page.getByTestId('named-sort').selectOption('largest');
    expect((await names())[0]).toBe('Big old campaign');
    await page.getByTestId('named-sort').selectOption('oldest');
    expect(await names()).toEqual(['Ancient tiny', 'Big old campaign', 'Fresh tiny']);
    // Phone: compact, nothing runs off the edge.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    await expect(page.getByTestId('save-storage')).toBeVisible();
    const box = await page.getByTestId('save-storage').boundingBox();
    expect(box!.height).toBeLessThan(60);
    const fit = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="saves-modal"]') as HTMLElement;
      const over = [...m.querySelectorAll('.sv-storage, .sv-section, .sv-card')].filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth);
      return { docOver: document.documentElement.scrollWidth > innerWidth, over: over.length };
    });
    expect(fit).toEqual({ docOver: false, over: 0 });
    await page.screenshot({ path: info.outputPath('saves-390.png') });
  });

  test('autosave on a full store: only older autosaves make room; otherwise a persistent warning until there is room', async ({ page }) => {
    await tiny(page);
    await asMainGame(page);
    const fill = (leave: number) =>
      page.evaluate((leave) => {
        localStorage.removeItem('epoch-ii-test-rest');
        let lo = 0;
        let hi = 6_000_000;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          try {
            localStorage.setItem('epoch-ii-test-rest', 'x'.repeat(mid));
            lo = mid;
          } catch {
            hi = mid - 1;
          }
        }
        localStorage.setItem('epoch-ii-test-rest', 'x'.repeat(Math.max(0, lo - leave)));
      }, leave);
    const present = () =>
      page.evaluate(() =>
        ['epoch-ii-save', 'epoch-ii-slot-1', 'epoch-ii-named-1700000000000', 'epoch-ii-auto-0', 'epoch-ii-auto-1', 'epoch-ii-auto-2'].filter(
          (k) => localStorage.getItem(k) !== null
        )
      );
    await page.evaluate(async () => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      g.save();
      g.saveToSlot('epoch-ii-slot-1');
      w.__epochSaveStore.writeSlot('epoch-ii-named-1700000000000', g.serialize(), { ...g.saveMeta(), name: 'Keep me' });
      w.__epochApp.runAutosave(); // auto-0
      await new Promise((r) => setTimeout(r, 20));
      w.__epochApp.runAutosave(); // auto-1 (newest)
    });
    expect(await present()).toEqual(['epoch-ii-save', 'epoch-ii-slot-1', 'epoch-ii-named-1700000000000', 'epoch-ii-auto-0', 'epoch-ii-auto-1']);
    // Full: the next autosave (auto-2) takes the oldest autosave's room, nothing else.
    await fill(200);
    await page.evaluate(() => (window as unknown as W).__epochApp.runAutosave());
    await expect(page.getByTestId('ui-toast')).toContainText(/old autosave was removed/);
    expect(await present()).toEqual(['epoch-ii-save', 'epoch-ii-slot-1', 'epoch-ii-named-1700000000000', 'epoch-ii-auto-1', 'epoch-ii-auto-2']);
    await expect(page.getByTestId('autosave-warning')).toBeHidden();
    // Only the newest autosave left and no room (QA's profile): it is kept, the named save,
    // quick save and Slot 1 are never touched, and a warning stays up turn after turn.
    await page.evaluate(() => localStorage.removeItem('epoch-ii-auto-1'));
    await fill(1000);
    await page.evaluate(() => {
      const w = window as unknown as W;
      for (const u of w.__epochGame.units.filter((x: any) => x.civId === w.__epochGame.config.playerCivId)) u.movesLeft = 0;
      w.__epochApp.doEndTurnNow();
    });
    const warn = page.getByTestId('autosave-warning');
    await expect(warn).toBeVisible();
    await expect(warn).toContainText(/Autosave is off: storage is full/);
    expect(await present()).toEqual(['epoch-ii-save', 'epoch-ii-slot-1', 'epoch-ii-named-1700000000000', 'epoch-ii-auto-2']);
    await page.waitForTimeout(2500);
    await page.evaluate(() => {
      const w = window as unknown as W;
      for (const u of w.__epochGame.units.filter((x: any) => x.civId === w.__epochGame.config.playerCivId)) u.movesLeft = 0;
      w.__epochApp.doEndTurnNow();
    });
    await expect(warn).toBeVisible();
    await expect(page.getByTestId('ui-toast')).not.toContainText(/Autosave skipped/);
    // The warning points to Save / Load, which says what to do; deleting a save turns autosave back on.
    await page.getByTestId('autosave-warning-open').click();
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    await expect(page.getByTestId('save-storage-hint')).toContainText(/Autosave is off/);
    await page.getByTestId('del-epoch-ii-named-1700000000000').click();
    await page.getByTestId('del-epoch-ii-named-1700000000000').click();
    await expect(page.getByTestId('ui-toast')).toContainText(/Autosave is back on/);
    await expect(page.getByTestId('save-storage-hint')).not.toContainText(/Autosave is off/);
    await page.getByTestId('btn-modal-close').click();
    await expect(warn).toBeHidden();
  });
});
