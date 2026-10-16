import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { deflate16 } from '../src/game/deflate16';
import { seedThumbStore, snapshotSaves, thumbStats } from './thumb-half-size-fixture';
import { hudItem } from './hud-helpers';

/**
 * THUMB-HALF-SIZE: QA's prod store was 4.32 / 5 MB, thumbnails 1.18 MB of it (342 at ~3.6K
 * chars, 180x120 webp). New thumbnails are 90x60, and the stored ones are re-encoded once in
 * the background: per key, resumable, only `epoch-ii-thumb-*` keys written, idle slices.
 */
type W = Window & { __epochThumbShrink: any; __epochSaveStore: any; __longTasks: { start: number; dur: number }[] };

const LATE = gunzipSync(readFileSync(new URL('./fixtures/late-game-save.json.gz', import.meta.url))).toString('utf8');

async function observeLongTasks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.__longTasks = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__longTasks.push({ start: e.startTime, dur: e.duration });
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      /* not supported */
    }
  });
}

async function waitShrunk(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const t = (window as unknown as W).__epochThumbShrink;
          return t ? !!t.stats()?.done && t.pendingThumbKeys().length === 0 : 'no shrink';
        }),
      { timeout: 150_000 }
    )
    .toBe(true);
}

test.describe('THUMB-HALF-SIZE', () => {
  test('340 prod-size thumbnails are re-encoded at 90x60 (≥45% smaller), resuming after a reload; bodies and index untouched; no long tasks', async ({ page }) => {
    test.setTimeout(300_000);
    const big = [0, 1, 2].map((i) => {
      const d = JSON.parse(LATE) as { turn: number };
      d.turn += i;
      return deflate16(JSON.stringify(d));
    });
    await observeLongTasks(page);
    const seeded = await seedThumbStore(page, { count: 340, bigBodies: big });
    const before = await thumbStats(page);
    const saves = await snapshotSaves(page);
    expect(before.n).toBe(340);
    expect(before.chars / before.n).toBeGreaterThan(3000); // prod: ~3.6K each
    expect(Object.keys(saves).length).toBe(341);

    // First run: the page reloads right after the 120th thumbnail is replaced (a closed tab).
    await page.addInitScript(() => {
      if (location.pathname !== '/' || sessionStorage.getItem('th-interrupted')) return;
      let n = 0;
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        orig.call(this, k, v);
        if (k.startsWith('epoch-ii-thumb-') && ++n === 120) {
          sessionStorage.setItem('th-interrupted', String(performance.now()));
          location.reload();
        }
      };
    });
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('th-interrupted')).catch(() => null), { timeout: 60_000 }).not.toBeNull();
    await page.waitForLoadState('load');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    const mid = await thumbStats(page);
    expect(mid.n).toBe(340);
    expect(mid.dims['90x60']).toBeGreaterThanOrEqual(120);
    expect(mid.dims['180x120']).toBeGreaterThan(100);

    // The resumed run does only what is left, and finishes.
    await waitShrunk(page);
    const st = await page.evaluate(() => (window as unknown as W).__epochThumbShrink.stats());
    const after = await thumbStats(page);
    console.log(`[thumb-half] ${seeded.n} thumbnails: ${before.chars} → ${after.chars} chars (−${(100 * (1 - after.chars / before.chars)).toFixed(1)}%); resumed run shrank ${st.shrunk}, skipped ${st.skipped}, failed ${st.failed}; longest step ${st.maxStepMs.toFixed(1)} ms over ${st.slices} slices`);
    expect(after.n).toBe(340);
    expect(after.dims).toEqual({ '90x60': 340 });
    expect(st.shrunk).toBe(340 - mid.dims['90x60']!);
    expect(st.failed).toBe(0);
    expect(after.chars).toBeLessThanOrEqual(before.chars * 0.55);

    // Bodies and index: byte-identical.
    const savesAfter = await snapshotSaves(page);
    expect(Object.keys(savesAfter).sort()).toEqual(Object.keys(saves).sort());
    const changed = Object.keys(saves).filter((k) => savesAfter[k] !== saves[k]);
    expect(changed).toEqual([]);

    // Responsive: bounded synchronous steps, and no long task while it ran.
    expect(st.maxStepMs).toBeLessThan(50);
    const longs = await page.evaluate(() => {
      const w = window as unknown as W;
      const s = w.__epochThumbShrink.stats();
      return w.__longTasks.filter((t) => t.start >= s.startedAt && t.start <= s.endedAt).map((t) => Math.round(t.dur));
    });
    console.log(`[thumb-half] long tasks during the resumed run: ${JSON.stringify(longs)}`);
    expect(longs.filter((d) => d > 50)).toEqual([]);

    // Every thumbnail decodes as a 90x60 image.
    const decoded = await page.evaluate(async () => {
      const urls: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        if (k.startsWith('epoch-ii-thumb-')) urls.push(localStorage.getItem(k)!);
      }
      let ok = 0;
      for (const u of urls) {
        const img = new Image();
        img.src = u;
        try {
          await img.decode();
          if (img.naturalWidth === 90 && img.naturalHeight === 60) ok++;
        } catch {
          /* counted as bad */
        }
      }
      return ok;
    });
    expect(decoded).toBe(340);

    // The Load list draws them, 3:2, filling the card's frame.
    await page.getByTestId('btn-title-load').click();
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    const img = page.locator('.sv-thumb img').first();
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(90);
    const box = (await img.boundingBox())!;
    expect(Math.round(box.width)).toBe(120);
    expect(Math.round(box.height)).toBe(80);
  });

  test('new saves get a 90x60 thumbnail; broken, small and orphaned thumbnails are left exactly as they were', async ({ page }) => {
    test.setTimeout(120_000);
    await seedThumbStore(page, { count: 3 });
    const odd = await page.evaluate(() => {
      const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index')!);
      const keys = Object.keys(idx);
      // A thumbnail that does not decode, a small one, and one whose save is gone.
      const broken = 'data:image/webp;base64,' + 'UklGR'.padEnd(4000, 'A');
      localStorage.setItem(`epoch-ii-thumb-${keys[0]}`, broken);
      const small = localStorage.getItem(`epoch-ii-thumb-${keys[1]}`)!.slice(0, 0) + 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
      localStorage.setItem(`epoch-ii-thumb-${keys[1]}`, small);
      const orphan = localStorage.getItem(`epoch-ii-thumb-${keys[2]}`)!;
      localStorage.setItem('epoch-ii-thumb-epoch-ii-named-1', orphan);
      return { k0: keys[0], k1: keys[1], broken, small, orphan };
    });
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await waitShrunk(page);
    const r = await page.evaluate((o) => {
      const st = (window as unknown as W).__epochThumbShrink;
      return {
        broken: localStorage.getItem(`epoch-ii-thumb-${o.k0}`) === o.broken,
        small: localStorage.getItem(`epoch-ii-thumb-${o.k1}`) === o.small,
        orphan: localStorage.getItem('epoch-ii-thumb-epoch-ii-named-1') === o.orphan,
        stats: st.stats(),
      };
    }, odd);
    expect(r).toMatchObject({ broken: true, small: true, orphan: true });
    expect(r.stats.shrunk).toBe(1);
    // HUD Quick Save: the new thumbnail is 90x60 and well under the old size.
    await (await hudItem(page, 'btn-save')).click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game saved/i);
    const q = await page.evaluate(() => {
      const t = localStorage.getItem('epoch-ii-thumb-epoch-ii-save')!;
      return { dims: (window as unknown as W).__epochThumbShrink.dataUrlDims(t), len: t.length, type: t.slice(0, 15) };
    });
    expect(q.dims).toEqual({ w: 90, h: 60 });
    expect(q.type).toBe('data:image/webp');
    expect(q.len).toBeLessThan(3000);
  });
});
