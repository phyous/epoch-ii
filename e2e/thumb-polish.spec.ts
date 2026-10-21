import { test, expect, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { seedThumbStore } from './thumb-half-size-fixture';
import { hudItem } from './hud-helpers';
import { CIVS } from '../src/game/types';

/**
 * #119 polish (QA / Overseer Lows):
 *  - THUMBS-BLACK-ON-REOPEN: reopening Save/Load mid-game showed black boxes for 1–2 s; the
 *    cards now get their already-decoded picture at once, on a parchment (never black) frame;
 *  - THUMB-DONE-RERENDER-LONGTASK: the re-encode finishing under an open list updates it in
 *    place (meter, sizes, pictures): the card nodes stay, no long task;
 *  - THUMB-HALF-SIZE-SOFT: new 90x60 thumbnails draw the player's cities (and the capital)
 *    crisply after the downscale, still under the 3,000-char cap;
 *  - THUMB-MARKERS-IGNORE-WRAP-ROTATION (QA #122): on round maps the markers follow the
 *    minimap's rotation (the star sits on the capital);
 *  - THUMB-PREDECODE-STALE (QA #122): every card gets its new picture after the re-encode.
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
    await seedThumbStore(page, { count: 342 });
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-title-load').click();
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    const before = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('[data-testid="named-saves"] .sv-card')];
      cards.forEach((c, i) => ((c as unknown as { __tag: number }).__tag = i + 1));
      return { n: cards.length, meter: document.querySelector('[data-testid="save-storage-text"]')!.textContent, done: (window as unknown as W).__epochThumbShrink.stats()?.done ?? false };
    });
    expect(before.n).toBe(342);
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
    // THUMB-PREDECODE-STALE: every card (not just the first few) ends up on its new picture,
    // without a reopen. The idle prewarm used to cache it first and the refresh skipped ~200.
    await expect
      .poll(() => page.evaluate(() => {
        const frames = [...document.querySelectorAll<HTMLElement>('[data-testid="named-saves"] .sv-thumb[data-thumb-key]')];
        const stale = frames.filter((f) => f.querySelector('img')?.getAttribute('src') !== localStorage.getItem(`epoch-ii-thumb-${f.dataset.thumbKey}`));
        return { frames: frames.length, stale: stale.length };
      }), { timeout: 60_000 })
      .toEqual({ frames: 342, stale: 0 });
    console.log(`[thumb-polish] long tasks after the re-encode finished: ${JSON.stringify(after.longAfterDone)}`);
    expect(after.n).toBe(342);
    expect(after.tagged).toBe(342);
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
      // The player's civ colour (the markers' own palette).
      const civColor = CIVS[await page.evaluate(() => (window as unknown as W).__epochGame.config.playerCivId as number)]?.color ?? null;
      expect(civColor, 'civ colour').toBeTruthy();
      await page.evaluate((c) => ((window as unknown as { __epochCivColor?: string }).__epochCivColor = c as string), civColor);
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
        for (let i = 0; i < d.length; i += 4) if (d[i]! > 180 && d[i + 1]! > 150 && d[i + 2]! < 150 && d[i]! - d[i + 2]! > 60) gold++;
        (window as unknown as { __thumbUrl: string }).__thumbUrl = t;
        // THUMB-MARKERS-IGNORE-WRAP-ROTATION: where the capital is in the picture. Round maps
        // are drawn rotated with the capital mid-map; the picture is the explored box (in those
        // rotated columns), padded by 2 and grown to 3:2, fitted into 90x60.
        const goldAt: { x: number; y: number }[] = [];
        for (let i = 0, p = 0; i < d.length; i += 4, p++) if (d[i]! > 180 && d[i + 1]! > 150 && d[i + 2]! < 150 && d[i]! - d[i + 2]! > 60) goldAt.push({ x: p % c.width, y: Math.floor(p / c.width) });
        const g = (window as unknown as W).__epochGame;
        const pid = g.config.playerCivId;
        const W0 = g.map.width;
        const H0 = g.map.height;
        const cap = g.cities.find((x: any) => x.civId === pid && x.buildings.includes('palace'));
        const off = g.map.wrap && cap ? ((Math.round(cap.x + 0.5 - W0 / 2) % W0) + W0) % W0 : 0;
        const mx = (x: number) => (((x - off) % W0) + W0) % W0;
        let x0 = W0, y0 = H0, x1 = -1, y1 = -1;
        // THUMB-MOSTLY-BLACK: only explored tiles within 10 of a player city are framed.
        const homes = g.cities.filter((x: any) => x.civId === pid);
        const near = (x: number, y: number) => !homes.length || homes.some((a: any) => { let dx = Math.abs(a.x - x); if (g.map.wrap) dx = Math.min(dx, W0 - dx); return dx <= 10 && Math.abs(a.y - y) <= 10; });
        for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) if (g.map.tiles[y][x].explored[pid] && near(x, y)) { const r = mx(x); x0 = Math.min(x0, r); x1 = Math.max(x1, r); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        let sx = Math.max(0, x0 - 2), sy = Math.max(0, y0 - 2);
        let sw = Math.min(W0, x1 + 3) - sx, sh = Math.min(H0, y1 + 3) - sy;
        if (sw / sh < 1.5) { const want = Math.min(W0, Math.ceil(sh * 1.5)); sx = Math.max(0, Math.min(W0 - want, sx - Math.floor((want - sw) / 2))); sw = want; }
        else { const want = Math.min(H0, Math.ceil(sw / 1.5)); sy = Math.max(0, Math.min(H0 - want, sy - Math.floor((want - sh) / 2))); sh = want; }
        const k = Math.min(90 / sw, 60 / sh);
        const capPx = cap ? { x: (90 - sw * k) / 2 + (mx(cap.x) - sx + 0.5) * k, y: (60 - sh * k) / 2 + (cap.y - sy + 0.5) * k } : null;
        // The capital's gold ring (about 16 px) is centred on its pixel (THUMB-MARKER-OFF-CENTRE).
        const onCap = capPx ? goldAt.filter((q) => q.x >= capPx.x - 4 && q.x <= capPx.x + 4 && q.y >= capPx.y - 4 && q.y <= capPx.y + 4).length : 0;
        // Every other city of the player: its 2x2 civ-colour dot is drawn on the city's own
        // pixel (rotated column), inside the frame.
        const civHex: string = (window as unknown as { __epochCivColor?: string }).__epochCivColor ?? '';
        const civRgb = civHex ? [1, 3, 5].map((i) => parseInt(civHex.slice(i, i + 2), 16)) : null;
        const even = (v: number) => Math.round(v / 2) * 2;
        const ox = (90 - sw * k) / 2;
        const oy = (60 - sh * k) / 2;
        const dots = g.cities
          .filter((x: any) => x.civId === pid && x !== cap && mx(x.x) >= sx && mx(x.x) < sx + sw && x.y >= sy && x.y < sy + sh)
          .map((x: any) => {
            // THUMB-MARKER-OFF-CENTRE: the 2x2 dot's top-left is half a dot up-left of the centre.
            const px = even(ox + (mx(x.x) - sx + 0.5) * k - 1);
            const py = even(oy + (x.y - sy + 0.5) * k - 1);
            const inside = px >= 0 && px + 1 < 90 && py >= 0 && py + 1 < 60;
            let near = Infinity;
            if (inside && civRgb) for (const [ddx, ddy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
              const i = ((py + ddy!) * c.width + px + ddx!) * 4;
              near = Math.min(near, Math.hypot(d[i]! - civRgb[0]!, d[i + 1]! - civRgb[1]!, d[i + 2]! - civRgb[2]!));
            }
            // Lossy WebP washes a 2x2 dot toward its surroundings (#130's home framing puts some on
            // busier terrain): a dot also counts when it is clearly nearer the civ colour than the
            // pixels ringing it.
            let ring = Infinity;
            if (inside && civRgb) for (let yy = -1; yy <= 2; yy++) for (let xx = -1; xx <= 2; xx++) {
              if (xx >= 0 && xx <= 1 && yy >= 0 && yy <= 1) continue;
              const qx = px + xx, qy = py + yy;
              if (qx < 0 || qy < 0 || qx >= 90 || qy >= 60) continue;
              const i = (qy * c.width + qx) * 4;
              ring = Math.min(ring, Math.hypot(d[i]! - civRgb[0]!, d[i + 1]! - civRgb[1]!, d[i + 2]! - civRgb[2]!));
            }
            if (near >= 60 && near < 90 && ring - near >= 20) near = 59;
            // A dot under the capital's ring (drawn last) is covered by it.
            const underCap = !!capPx && Math.abs(px + 1 - capPx.x) <= 6 && Math.abs(py + 1 - capPx.y) <= 6;
            return { inside, near: underCap ? 0 : near };
          });
        return { len: t.length, w: img.naturalWidth, h: img.naturalHeight, gold, wrap: !!g.map.wrap, onCap, capPx, dots };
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
      if (which !== 'tiny') {
        expect(r.gold).toBeGreaterThanOrEqual(4);
        // Both saves are round maps: the star sits on the capital's own pixel, inside the card.
        expect(r.wrap).toBe(true);
        console.log(`[thumb-polish] ${which}: capital at ${JSON.stringify(r.capPx)}, ${r.onCap} gold px on it`);
        expect(r.capPx!.x).toBeGreaterThan(3);
        expect(r.capPx!.x).toBeLessThan(85);
        expect(r.onCap).toBeGreaterThanOrEqual(10);
        const onColour = r.dots.filter((q: { near: number }) => q.near < 60).length;
        console.log(`[thumb-polish] ${which}: ${r.dots.length} city dots, ${onColour} in the civ colour on the city's pixel`);
        expect(r.dots.length).toBeGreaterThan(0);
        expect(r.dots.every((q: { inside: boolean }) => q.inside)).toBe(true);
        expect(onColour / r.dots.length).toBeGreaterThanOrEqual(0.75);
      }
    });
  }
});
