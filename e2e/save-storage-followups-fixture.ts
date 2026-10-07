import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { deflate16 } from '../src/game/deflate16';
import { prefs, OLD_BODIES, type W } from './save-storage-fixture';
import { QUICK_SAVE_KEY, readQuickSave } from './save-helpers';

/**
 * Shared by save-storage-followups*.spec.ts (Chromium and WebKit).
 *
 * SAVE-QUICK-UNCOMPRESSED: PR #105 compressed every save but the quick save, which stayed
 * plain JSON (QA: a late-game quick save was 514,020 chars, ~10% of the quota). It is `DF1:`
 * now, and an existing plain quick save is migrated in the background with the same
 * verify-then-replace steps as the other bodies.
 */

/** The fixture game (a real T421 Classic Normal game, 492K chars of JSON). */
export const LATE_JSON = gunzipSync(readFileSync(new URL('./fixtures/late-game-save.json.gz', import.meta.url))).toString('utf8');
/** The same game as the old build's LZ1 body (turn 421). */
export const LATE_LZ1 = OLD_BODIES[0]!;
/** An old-build thumbnail kept in the index. */
const OLD_THUMB = 'data:image/webp;base64,' + 'QUFB'.repeat(1800);

/**
 * A store as PR #105's build left it: the quick save in plain JSON (its index entry with the
 * old in-index thumbnail), plus one LZ1 named save. `extra` adds raw keys (interrupted copies).
 */
export async function seedRawQuickStore(page: Page, opts: { quick?: string; extra?: Record<string, string> } = {}): Promise<void> {
  await prefs(page);
  await page.addInitScript(
    ({ quick, lz, thumb, extra }) => {
      if (sessionStorage.getItem('sqf-seeded')) return;
      sessionStorage.setItem('sqf-seeded', '1');
      const now = Date.now();
      localStorage.setItem('epoch-ii-save', quick);
      localStorage.setItem('epoch-ii-named-1700000000000', lz);
      const meta = { civId: 0, civName: 'Romans', leader: 'Caesar', turn: 421, year: 1920, mapSize: 'classic_normal' };
      localStorage.setItem(
        'epoch-ii-save-index',
        JSON.stringify({
          'epoch-ii-save': { ...meta, key: 'epoch-ii-save', kind: 'quick', date: now - 1000, size: quick.length, thumb },
          'epoch-ii-named-1700000000000': { ...meta, key: 'epoch-ii-named-1700000000000', kind: 'named', name: 'Old LZ save', date: now - 5000, size: lz.length, thumb },
        })
      );
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    },
    { quick: opts.quick ?? LATE_JSON, lz: LATE_LZ1, thumb: OLD_THUMB, extra: opts.extra ?? {} }
  );
}

export async function waitMigrated(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => (window as unknown as W).__epochSaveStore?.migrationPending() ?? 'no store'), { timeout: 120_000 })
    .toBe(false);
}

export function quickSaveMigrationTests(browserName: 'chromium' | 'webkit'): void {
  test.describe(`SAVE-QUICK-UNCOMPRESSED: quick-save migration (${browserName})`, () => {
    test.describe.configure({ timeout: 180_000 });

    test('a plain-JSON quick save is compressed in the background, losing nothing, and still loads', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await seedRawQuickStore(page);
      await page.goto('/');
      await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
      await waitMigrated(page);
      const after = await page.evaluate(() => {
        const ks: string[] = [];
        for (let i = 0; i < localStorage.length; i++) ks.push(localStorage.key(i)!);
        const raw = localStorage.getItem('epoch-ii-save')!;
        const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index')!);
        return {
          prefix: raw.slice(0, 4),
          chars: raw.length,
          indexSize: idx['epoch-ii-save'].size,
          indexThumb: 'thumb' in idx['epoch-ii-save'],
          thumbKey: (localStorage.getItem('epoch-ii-thumb-epoch-ii-save') ?? '').length,
          temps: ks.filter((k) => k.startsWith('epoch-ii-migtmp-')),
          ric: typeof (window as unknown as { requestIdleCallback?: unknown }).requestIdleCallback,
        };
      });
      console.log(`[${browserName}] quick save ${LATE_JSON.length} → ${after.chars} chars (requestIdleCallback: ${after.ric})`);
      expect(after.prefix).toBe('DF1:');
      expect(after.chars).toBeLessThan(LATE_JSON.length / 15);
      expect(after.indexSize).toBe(after.chars);
      expect(after.indexThumb).toBe(false);
      expect(after.thumbKey).toBe(OLD_THUMB.length);
      expect(after.temps).toEqual([]);
      // Exactly the same game, through the game's own reader.
      expect(JSON.stringify(await readQuickSave(page))).toBe(LATE_JSON);
      // Idempotent: another run has nothing to do.
      const again = await page.evaluate(() => (window as unknown as W).__epochSaveStore.migrateSaveStorage());
      expect(again).toEqual({ bodies: 0, thumbs: 0, remaining: false, unreadable: 0 });
      // It loads from Load Game.
      await page.getByTestId('btn-title-load').click();
      await page.getByTestId(`load-${QUICK_SAVE_KEY}`).click();
      await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 60_000 });
      expect(await page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(JSON.parse(LATE_JSON).turn);
      expect(errors).toEqual([]);
    });

    test('an interrupted quick-save migration is finished; an unreadable quick save is never touched', async ({ page }) => {
      // (A) A verified copy was staged before the replace: the next start finishes it.
      await seedRawQuickStore(page, { extra: { 'epoch-ii-migtmp-epoch-ii-save': deflate16(LATE_JSON) } });
      await page.goto('/');
      await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
      await waitMigrated(page);
      const a = await page.evaluate(() => ({ prefix: localStorage.getItem('epoch-ii-save')!.slice(0, 4), temp: localStorage.getItem('epoch-ii-migtmp-epoch-ii-save') }));
      expect(a).toEqual({ prefix: 'DF1:', temp: null });
      expect(JSON.stringify(await readQuickSave(page))).toBe(LATE_JSON);
      // (B) A torn copy (cut off mid-write) is never used: the body is re-encoded from the original.
      await page.evaluate(({ json }) => {
        localStorage.setItem('epoch-ii-save', json);
        localStorage.setItem('epoch-ii-migtmp-epoch-ii-save', 'DF1:zz:garbage');
      }, { json: LATE_JSON });
      await page.reload();
      await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
      await waitMigrated(page);
      expect(await page.evaluate(() => [localStorage.getItem('epoch-ii-save')!.slice(0, 4), localStorage.getItem('epoch-ii-migtmp-epoch-ii-save')])).toEqual(['DF1:', null]);
      expect(JSON.stringify(await readQuickSave(page))).toBe(LATE_JSON);
      // (C) A plain quick save that is not valid JSON stays exactly as it was.
      const broken = LATE_JSON.slice(0, 5000);
      await page.evaluate((b) => localStorage.setItem('epoch-ii-save', b), broken);
      await page.reload();
      await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
      await waitMigrated(page);
      expect(await page.evaluate(() => localStorage.getItem('epoch-ii-save'))).toBe(broken);
    });
  });
}
