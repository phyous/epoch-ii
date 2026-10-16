import { test, expect, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { seedThumbStore } from './thumb-half-size-fixture';
import { hudItem } from './hud-helpers';

/**
 * #119 polish (QA / Overseer Lows):
 *  - THUMBS-BLACK-ON-REOPEN: reopening Save/Load mid-game showed black boxes for 1–2 s; the
 *    cards now get their already-decoded picture at once, on a parchment (never black) frame;
 *  - THUMB-DONE-RERENDER-LONGTASK: the re-encode finishing under an open list updates it in
 *    place (meter, sizes, pictures): the card nodes stay, no long task;
 *  - THUMB-HALF-SIZE-SOFT: new 90x60 thumbnails draw the player's cities (and the capital)
 *    crisply after the downscale, still under the 3,000-char cap.
 */
type W = Window & { __epochThumbShrink: any; __epochSaveStore: any; __epochApp: any; __epochGame: any; __longTasks: { start: number; dur: number }[] };

const LATE = gunzipSync(readFileSync(new URL('./fixtures/late-game-save.json.gz', import.meta.url))).toString('utf8');
/** QA's b166-50-end (T1571, a crowded long game): the largest thumbnail we know of. */
const B166 = JSON.parse(readFileSync(new URL('./fixtures/b166-50-end.save.json', import.meta.url), 'utf8')).value as string;

async function waitShrunk(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => { const t = (window as unknown as W).__epochThumbShrink; return t ? !!t.stats()?.done && t.pendingThumbKeys().length === 0 : 'none'; }), { timeout: 150_000 })
    .toBe(true);
}

/** Right after showSaves(), in the same task: each visible frame's picture and background. */
function openAndInspect(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as W;
    w.__epochApp.showSaves();
    const frames = [...document.querySelectorAll<HTMLElement>('[data-testid="saves-modal"] .sv-thumb')].slice(0, 6);
    return frames.map((f) => {
      const img = f.querySelector('img');
      const bg = getComputedStyle(f).backgroundColor.match(/\d+/g)!.map(Number);
      return { painted: !!img && img.complete && img.naturalWidth > 0, bgLum: Math.round((bg[0]! + bg[1]! + bg[2]!) / 3) };
    });
  });
}

test.describe('THUMBS-BLACK-ON-REOPEN', () => {
  test('reopening Save/Load mid-game: every visible card has its picture at once, on a parchment frame', async ({ page }) => {
    test.setTimeout(240_000);
    await seedThumbStore(page, { count: 40 });
    await page.goto('/?scenario=tiny');
    await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
    await waitShrunk(page);
    await page.waitForTimeout(3500); // the idle prewarm after boot
    for (let round = 0; round < 3; round++) {
      const frames = await openAndInspect(page);
      expect(frames.length, `round ${round}`).toBe(6);
      for (const f of frames) {
        expect(f.painted, `round ${round}: picture ready in the first frame`).toBe(true);
        expect(f.bgLum, `round ${round}: frame background is not black`).toBeGreaterThan(150);
      }
      await page.evaluate(() => (window as unknown as W).__epochApp.closeOverlayToMap());
    }
  });
});

test.describe('THUMB-DONE-RERENDER-LONGTASK', () => {
  test('the re-encode finishing under an open Load list updates it in place: same card nodes, new pictures and meter, no long task', async ({ page }) => {
    test.setTimeout(300_000);
    await page.addInitScript(() => {
      const w = window as unknown as W;
      w.__longTasks = [];
      try {
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__longTasks.push({ start: e.startTime, dur: e.duration }); }).observe({ type: 'longtask', buffered: true });
      } catch { /* unsupported */ }
    });
    await seedThumbStore(page, { count: 340 });
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-title-load').click();
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    const before = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('[data-testid="named-saves"] .sv-card')];
      cards.forEach((c, i) => ((c as unknown as { __tag: number }).__tag = i + 1));
      return { n: cards.length, meter: document.querySelector('[data-testid="save-storage-text"]')!.textContent, done: (window as unknown as W).__epochThumbShrink.stats()?.done ?? false };
    });
    expect(before.n).toBe(340);
    expect(before.done).toBe(false);
    await waitShrunk(page);
    // In place: the meter drops and the first cards show their new 90x60 pictures.
    await expect.poll(() => page.locator('[data-testid="save-storage-text"]').textContent(), { timeout: 30_000 }).not.toBe(before.meter);
    await expect
      .poll(() => page.evaluate(() => {
        const imgs = [...document.querySelectorAll<HTMLImageElement>('[data-testid="named-saves"] .sv-thumb img')].slice(0, 5);
        return imgs.every((i) => i.complete && i.naturalWidth === 90);
      }), { timeout: 30_000 })
      .toBe(true);
    const after = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('[data-testid="named-saves"] .sv-card')];
      const w = window as unknown as W;
      const s = w.__epochThumbShrink.stats();
      return {
        n: cards.length,
        tagged: cards.filter((c, i) => (c as unknown as { __tag?: number }).__tag === i + 1).length,
        longAfterDone: w.__longTasks.filter((t) => t.start >= s.endedAt - 5).map((t) => Math.round(t.dur)),
      };
    });
    console.log(`[thumb-polish] long tasks after the re-encode finished: ${JSON.stringify(after.longAfterDone)}`);
    expect(after.n).toBe(340);
    expect(after.tagged).toBe(340);
    expect(after.longAfterDone.filter((d) => d > 50)).toEqual([]);
  });
});

test.describe('THUMB-HALF-SIZE-SOFT', () => {
  for (const which of ['late', 'b166', 'tiny'] as const) {
    test(`new thumbnails mark the player's cities and capital crisply, under 3,000 chars (${which})`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.addInitScript(() => {
        localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
        localStorage.setItem('epoch-ii-coach-dismissed', '1');
        localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
      });
      await page.goto('/?scenario=tiny');
      await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
      if (which !== 'tiny') {
        await page.evaluate((json) => {
          localStorage.setItem('epoch-ii-named-1', json);
          (window as unknown as W).__epochApp.loadFromSlot('epoch-ii-named-1');
        }, which === 'late' ? LATE : B166);
      } else {
        await page.evaluate(() => {
          const g = (window as unknown as W).__epochGame;
          const pid = g.config.playerCivId;
          if (!g.cities.some((c: any) => c.civId === pid)) g.foundCity(g.units.find((u: any) => u.civId === pid && u.typeId === 'settler'));
          const c = g.cities.find((x: any) => x.civId === pid);
          if (!c.buildings.includes('palace')) c.buildings.push('palace');
        });
      }
      await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
      await (await hudItem(page, 'btn-save')).click();
      await expect(page.getByTestId('ui-toast')).toHaveText(/Game saved/i);
      const r = await page.evaluate(async () => {
        const t = localStorage.getItem('epoch-ii-thumb-epoch-ii-save')!;
        const img = new Image();
        img.src = t;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let gold = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i]! > 200 && d[i + 1]! > 160 && d[i + 2]! < 140 && d[i]! - d[i + 2]! > 110) gold++;
        (window as unknown as { __thumbUrl: string }).__thumbUrl = t;
        return { len: t.length, w: img.naturalWidth, h: img.naturalHeight, gold };
      });
      if (process.env.THUMB_SHOT_DIR) {
        const url = await page.evaluate(() => (window as unknown as { __thumbUrl: string }).__thumbUrl);
        writeFileSync(`${process.env.THUMB_SHOT_DIR}/new-${which}.webp`, Buffer.from(url.split(',')[1]!, 'base64'));
      }
      console.log(`[thumb-polish] ${which}: ${r.len} chars, ${r.w}x${r.h}, ${r.gold} capital-gold px`);
      expect([r.w, r.h]).toEqual([90, 60]);
      expect(r.len).toBeLessThan(3000);
      // The minimap's own (blurred) icons never show this gold on a real game; the tiny
      // scenario's start can, so it only checks size and dimensions.
      if (which !== 'tiny') expect(r.gold).toBeGreaterThanOrEqual(4);
    });
  }
});
