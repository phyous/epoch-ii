import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { compressToUTF16 } from '../src/game/lz';

/**
 * Shared by save-storage-full*.spec.ts.
 *
 * SAVE-STORAGE-FULL — with ~90 late-game saves the browser's localStorage was full: Save
 * failed ("Storage is full"), autosave was skipped every turn with a toast, the typed save
 * name was reset, and the player could not see what took the space.
 *
 * The fixture is a real T421 Classic Normal game (headless AI sim, 492K chars of JSON;
 * 49.6K chars as the old LZ1: body, QA's prod saves are 48–53K). The old-format store is
 * built the way the old build wrote it — LZ1: bodies, ~7.3K-char thumbnails inside the
 * index — until the quota refuses the next save (~90 saves on Chromium, ~49 on WebKit,
 * where a UTF-16 body costs 2 bytes per char), then topped up to within a few hundred
 * chars of the quota like QA's profile.
 */

export type W = Window & { __epochGame: any; __epochApp: any; __epochSaveStore: any; __seed: Seed };
interface Seed {
  keys: string[];
  names: Record<string, string>;
  variant: Record<string, number>;
  charsBefore: number;
}

const FIXTURE = gunzipSync(readFileSync(new URL('./fixtures/late-game-save.json.gz', import.meta.url))).toString('utf8');
const VARIANTS: string[] = [0, 1, 2].map((i) => {
  const d = JSON.parse(FIXTURE) as { turn: number };
  d.turn += i;
  return JSON.stringify(d);
});
export const OLD_BODIES = VARIANTS.map((j) => 'LZ1:' + compressToUTF16(j));
/** An old-build thumbnail: a ~7.3K-char webp data URL (QA: 7.3K each in the index). */
const OLD_THUMB = (() => {
  let x = 12345;
  const bytes = Buffer.alloc(5450);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (x = (x * 1103515245 + 12345) & 0x7fffffff) >> 16;
  return 'data:image/webp;base64,' + bytes.toString('base64');
})();

interface SeedOpts {
  count: number;
  /** Fill until the quota refuses the next save, then leave this many units free. */
  fillLeave?: number;
  /** Arm a quota failure for migration writes after this many of them. */
  failMigAfter?: number;
  /** Leave copies of an interrupted migration behind. */
  staleTemps?: boolean;
}

export async function prefs(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('ssf-prefs')) return;
    sessionStorage.setItem('ssf-prefs', '1');
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
}

/** Build an old-format (pre-fix) store in a fresh origin before the app boots. */
async function seedOldStore(page: Page, opts: SeedOpts): Promise<void> {
  await prefs(page);
  await page.addInitScript(
    ({ bodies, thumb, opts }) => {
      const w = window as unknown as W & { __failMig?: { n: number } | null };
      if (opts.failMigAfter !== undefined) {
        w.__failMig = { n: opts.failMigAfter };
        const orig = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k: string, v: string) {
          const f = (window as unknown as { __failMig?: { n: number } | null }).__failMig;
          if (f && !sessionStorage.getItem('ssf-seeding') && /^epoch-ii-(migtmp-|named-|thumb-|save-index)/.test(k) && f.n-- <= 0) {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          return orig.call(this, k, v);
        };
      }
      if (sessionStorage.getItem('ssf-seeded')) {
        w.__seed = JSON.parse(sessionStorage.getItem('ssf-seed')!);
        return;
      }
      sessionStorage.setItem('ssf-seeded', '1');
      sessionStorage.setItem('ssf-seeding', '1');
      const idx: Record<string, unknown> = {};
      const seed: Seed = { keys: [], names: {}, variant: {}, charsBefore: 0 };
      const base = Date.now() - 400 * 86_400_000;
      for (let n = 0; n < opts.count; n++) {
        const key = `epoch-ii-named-${base + n * 3_600_000}`;
        const v = n % bodies.length;
        try {
          localStorage.setItem(key, bodies[v]!);
        } catch {
          break;
        }
        const name = `Campaign ${n + 1}`;
        idx[key] = {
          civId: 0,
          civName: 'Romans',
          leader: 'Caesar',
          turn: 421 + v,
          year: 1920,
          mapSize: 'classic_normal',
          name,
          key,
          kind: 'named',
          date: base + n * 3_600_000,
          size: bodies[v]!.length,
          thumb,
        };
        try {
          localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
        } catch {
          localStorage.removeItem(key);
          delete idx[key];
          break;
        }
        seed.keys.push(key);
        seed.names[key] = name;
        seed.variant[key] = v;
      }
      if (opts.fillLeave !== undefined) {
        // The rest of the origin (QA's profile: quick slot, prefs): right up to the quota.
        let lo = 0;
        let hi = 400_000;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          try {
            localStorage.setItem('epoch-ii-test-rest', 'x'.repeat(mid));
            lo = mid;
          } catch {
            hi = mid - 1;
          }
        }
        localStorage.setItem('epoch-ii-test-rest', 'x'.repeat(Math.max(0, lo - opts.fillLeave)));
      }
      if (opts.staleTemps && seed.keys.length) {
        // A run cut short: a corrupt copy for a save, and a copy whose save was deleted.
        localStorage.setItem(`epoch-ii-migtmp-${seed.keys[0]}`, 'DF1:zz:garbage');
        localStorage.setItem('epoch-ii-migtmp-epoch-ii-named-1', 'DF1:3:abc');
      }
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        seed.charsBefore += k.length + (localStorage.getItem(k) ?? '').length;
      }
      sessionStorage.setItem('ssf-seed', JSON.stringify(seed));
      sessionStorage.removeItem('ssf-seeding');
      w.__seed = seed;
    },
    { bodies: OLD_BODIES, thumb: OLD_THUMB, opts }
  );
}

/** Every seeded save is present, named, and decodes to exactly the JSON it held. */
async function expectAllSavesIntact(page: Page): Promise<{ n: number; df: number; lz: number }> {
  return page.evaluate(
    ({ variants }) => {
      const w = window as unknown as W;
      const s = w.__seed;
      const idx = w.__epochSaveStore.readIndex();
      let df = 0;
      let lz = 0;
      const bad: string[] = [];
      for (const key of s.keys) {
        const raw = localStorage.getItem(key);
        if (!raw) bad.push(`${key}: missing`);
        else if (raw.startsWith('DF1:')) df++;
        else if (raw.startsWith('LZ1:')) lz++;
        if (idx[key]?.name !== s.names[key]) bad.push(`${key}: name ${idx[key]?.name}`);
        const thumb = localStorage.getItem(`epoch-ii-thumb-${key}`) ?? idx[key]?.thumb;
        if (!thumb || thumb.length < 7000) bad.push(`${key}: thumbnail lost`);
        const data = w.__epochSaveStore.readSlot(key);
        if (JSON.stringify(data) !== variants[s.variant[key]!]) bad.push(`${key}: body differs`);
      }
      if (bad.length) throw new Error(bad.slice(0, 5).join('; '));
      return { n: s.keys.length, df, lz };
    },
    { variants: VARIANTS }
  );
}

export function migrationTests(browserName: 'chromium' | 'webkit'): void {
  test.describe(`SAVE-STORAGE-FULL migration (${browserName})`, () => {
    test.describe.configure({ timeout: 240_000 });

    test('an old-format store full at ~90 saves migrates losing nothing, and every save still loads', async ({ page }) => {
      await seedOldStore(page, { count: 200, fillLeave: 300 });
      await page.goto('/');
      await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
      const seeded = await page.evaluate(() => (window as unknown as W).__seed);
      expect(seeded.keys.length).toBeGreaterThanOrEqual(browserName === 'webkit' ? 40 : 80);
      // The background migration finishes on its own.
      await expect
        .poll(() => page.evaluate(() => (window as unknown as W).__epochSaveStore?.migrationPending() ?? 'no store'), { timeout: 120_000 })
        .toBe(false);
      const r = await expectAllSavesIntact(page);
      expect(r).toEqual({ n: seeded.keys.length, df: seeded.keys.length, lz: 0 });
      const after = await page.evaluate(() => {
        const ks: string[] = [];
        let chars = 0;
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i)!;
          ks.push(k);
          chars += k.length + (localStorage.getItem(k) ?? '').length;
        }
        const idxRaw = localStorage.getItem('epoch-ii-save-index') ?? '';
        return { chars, temps: ks.filter((k) => k.startsWith('epoch-ii-migtmp-')), indexChars: idxRaw.length, indexThumbs: (idxRaw.match(/"thumb"/g) ?? []).length };
      });
      console.log(`[${browserName}] ${seeded.keys.length} old saves: ${seeded.charsBefore} chars → ${after.chars} chars; index ${after.indexChars} chars`);
      expect(after.temps).toEqual([]);
      expect(after.indexThumbs).toBe(0);
      expect(after.indexChars).toBeLessThan(seeded.keys.length * 400);
      expect(after.chars).toBeLessThan(seeded.charsBefore * 0.6);
      // A migrated save loads through the UI: the newest, and the oldest.
      for (const pick of ['last', 'first'] as const) {
        const key = pick === 'last' ? seeded.keys[seeded.keys.length - 1]! : seeded.keys[0]!;
        if (pick === 'first') {
          await page.goto('/');
          await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
        }
        await page.getByTestId('btn-title-load').click();
        await page.getByTestId(`load-${key}`).scrollIntoViewIfNeeded();
        await page.getByTestId(`load-${key}`).click();
        await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 60_000 });
        expect(await page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(421 + seeded.variant[key]!);
      }
    });

    test('saving succeeds at the save count that failed before', async ({ page }) => {
      await seedOldStore(page, { count: 200, fillLeave: 300 });
      await page.goto('/?scenario=tiny');
      await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
      const n = (await page.evaluate(() => (window as unknown as W).__seed)).keys.length;
      // Save right away: the write itself finishes any migration still pending.
      await page.keyboard.press('Control+s');
      const input = page.getByTestId('save-name-input');
      await expect(input).toBeFocused();
      await page.keyboard.type('Campaign next', { delay: 0 });
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('ui-toast')).toContainText('Saved “Campaign next”');
      await expect(page.getByTestId('save-error')).toHaveCount(0);
      const names = await page.evaluate(() =>
        Object.values((window as unknown as W).__epochSaveStore.readIndex() as Record<string, { kind: string; name?: string }>)
          .filter((m) => m.kind === 'named')
          .map((m) => m.name)
      );
      expect(names.length).toBe(n + 1);
      expect(names).toContain('Campaign next');
      await expectAllSavesIntact(page);
      // Once the background migration is done there is room for many more late-game saves.
      await expect
        .poll(() => page.evaluate(() => (window as unknown as W).__epochSaveStore.migrationPending()), { timeout: 120_000 })
        .toBe(false);
      await expectAllSavesIntact(page);
      const usage = await page.evaluate(() => (window as unknown as W).__epochSaveStore.storageUsage());
      expect(usage.used / usage.quota).toBeLessThan(0.6);
    });

    test('a quota error part-way through migration keeps the old data; the next run finishes', async ({ page }) => {
      await seedOldStore(page, { count: 12, failMigAfter: 7, staleTemps: true });
      await page.goto('/');
      await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
      // The background run hits the (simulated) full quota and stops.
      await expect.poll(() => page.evaluate(() => (window as unknown as { __failMig: { n: number } }).__failMig.n), { timeout: 30_000 }).toBeLessThan(0);
      await page.waitForTimeout(1500);
      const mid = await expectAllSavesIntact(page);
      expect(mid.n).toBe(12);
      expect(mid.df).toBeGreaterThan(0);
      expect(mid.lz).toBeGreaterThan(0);
      // Room again (the player deleted something): the next run completes and cleans up.
      const rep = await page.evaluate(() => {
        (window as unknown as { __failMig: null }).__failMig = null;
        return (window as unknown as W).__epochSaveStore.migrateSaveStorage();
      });
      expect(rep.remaining).toBe(false);
      const done = await expectAllSavesIntact(page);
      expect(done).toEqual({ n: 12, df: 12, lz: 0 });
      const left = await page.evaluate(() => {
        const out: string[] = [];
        for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i)!);
        return {
          temps: out.filter((k) => k.startsWith('epoch-ii-migtmp-')),
          thumbs: out.filter((k) => k.startsWith('epoch-ii-thumb-')).length,
          indexThumbs: (localStorage.getItem('epoch-ii-save-index')!.match(/"thumb"/g) ?? []).length,
          pending: (window as unknown as W).__epochSaveStore.migrationPending(),
        };
      });
      expect(left).toEqual({ temps: [], thumbs: 12, indexThumbs: 0, pending: false });
      // Idempotent: another run changes nothing.
      const again = await page.evaluate(() => (window as unknown as W).__epochSaveStore.migrateSaveStorage());
      expect(again).toEqual({ bodies: 0, thumbs: 0, remaining: false, unreadable: 0 });
    });
  });
}

