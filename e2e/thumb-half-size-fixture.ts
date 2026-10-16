import type { Page } from '@playwright/test';

/**
 * THUMB-HALF-SIZE fixture: a store like QA's prod one (342 saves, 1.18 MB of thumbnails at
 * ~3.6K chars each): `count` saves whose thumbnails are real 180x120 webp q0.5 minimaps
 * (land, sea, fog, cities, roads: generated here, drawn the way the old build drew them),
 * small DF1-looking bodies and an index entry each, plus a few large bodies.
 * Seeded from a same-origin page that is not the app, so nothing runs before the test looks.
 */
export async function seedThumbStore(page: Page, opts: { count: number; bigBodies?: string[] }): Promise<{ thumbChars: number; n: number }> {
  await page.goto('/favicon.svg');
  return page.evaluate(
    ({ count, big }) => {
      localStorage.clear();
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
      const mk = (w: number, h: number) => {
        const c = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas') as HTMLCanvasElement;
        c.width = w;
        c.height = h;
        return c;
      };
      let seed = 99;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      const W = 80;
      const H = 50;
      const civ = ['#c0392b', '#2e86de', '#f1c40f', '#8e44ad', '#16a085', '#e67e22', '#ecf0f1'];
      const thumb = (n: number) => {
        // Value noise continents.
        const g: number[][] = [];
        const cells = 4 + (n % 4);
        const pts = Array.from({ length: cells * cells }, () => rnd());
        const at = (x: number, y: number) => {
          const fx = (x / W) * (cells - 1);
          const fy = (y / H) * (cells - 1);
          const ix = Math.floor(fx);
          const iy = Math.floor(fy);
          const tx = fx - ix;
          const ty = fy - iy;
          const p = (a: number, b: number) => pts[Math.min(cells - 1, b) * cells + Math.min(cells - 1, a)]!;
          return (p(ix, iy) * (1 - tx) + p(ix + 1, iy) * tx) * (1 - ty) + (p(ix, iy + 1) * (1 - tx) + p(ix + 1, iy + 1) * tx) * ty;
        };
        const full = mk(W * 4, H * 4);
        const ctx = full.getContext('2d')!;
        const fogR = 0.35 + rnd() * 0.4;
        const cx = W * (0.3 + rnd() * 0.4);
        const cy = H * (0.3 + rnd() * 0.4);
        for (let y = 0; y < H; y++) {
          g.push([]);
          for (let x = 0; x < W; x++) {
            const v = at(x, y);
            const fog = Math.hypot((x - cx) / W, (y - cy) / H) > fogR;
            let col = '#000';
            if (!fog) {
              if (v < 0.42) col = v < 0.3 ? '#123a6b' : '#1f5a94';
              else {
                const t = rnd() < 0.01 ? rnd() : at(W - 1 - x, H - 1 - y);
                col = v > 0.8 ? '#8a8a8a' : v > 0.7 ? '#7b6a3a' : t < 0.35 ? '#3f8f3a' : t < 0.6 ? '#9fae4a' : t < 0.8 ? '#2b6a2a' : '#c9b26a';
              }
            }
            g[y]!.push(fog ? -1 : v);
            ctx.fillStyle = col;
            ctx.fillRect(x * 4, y * 4, 4, 4);
          }
        }
        // Cities (civ colours) and roads between some of them.
        const cities: [number, number][] = [];
        for (let i = 0; i < 12 + (n % 24); i++) {
          const x = Math.floor(rnd() * W);
          const y = Math.floor(rnd() * H);
          if ((g[y]![x] ?? -1) < 0.42) continue;
          cities.push([x, y]);
          ctx.fillStyle = civ[Math.floor(rnd() * civ.length)]!;
          ctx.fillRect(x * 4 - 2, y * 4 - 2, 8, 8);
        }
        ctx.strokeStyle = '#a0522d';
        ctx.lineWidth = 2;
        for (let i = 1; i < cities.length; i += 2) {
          ctx.beginPath();
          ctx.moveTo(cities[i - 1]![0] * 4 + 2, cities[i - 1]![1] * 4 + 2);
          ctx.lineTo(cities[i]![0] * 4 + 2, cities[i]![1] * 4 + 2);
          ctx.stroke();
        }
        // The old build: 180x120, nearest neighbour, webp q0.5 (q0.4/0.3 above 5,000 chars).
        const out = mk(180, 120);
        const o = out.getContext('2d')!;
        o.fillStyle = '#0a0f16';
        o.fillRect(0, 0, 180, 120);
        o.imageSmoothingEnabled = false;
        const k = Math.min(180 / W, 120 / H);
        o.drawImage(full, (180 - W * k) / 2, (120 - H * k) / 2, W * k, H * k);
        for (const q of [0.5, 0.4, 0.3]) {
          const u = out.toDataURL('image/webp', q);
          if (u.length <= 5000) return u;
        }
        return out.toDataURL('image/webp', 0.3);
      };
      const idx: Record<string, unknown> = {};
      const base = Date.now() - 300 * 86_400_000;
      let thumbChars = 0;
      const body = (i: number) => (big[i] !== undefined ? big[i]! : 'DF1:2s:' + String.fromCharCode(...Array.from({ length: 2400 }, (_, j) => 0x4e00 + ((i * 31 + j * 7) % 0x2000))));
      for (let i = 0; i < count; i++) {
        const key = `epoch-ii-named-${base + i * 3_600_000}`;
        const b = body(i);
        localStorage.setItem(key, b);
        const t = thumb(i);
        localStorage.setItem(`epoch-ii-thumb-${key}`, t);
        thumbChars += t.length;
        idx[key] = { civId: i % 7, civName: 'Romans', leader: 'Caesar', turn: 300 + i, year: 1900, mapSize: 'classic_normal', name: `b17${i % 6}-${i}-end`, key, kind: 'named', date: base + i * 3_600_000, size: b.length, fmt: 1 };
      }
      localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
      return { thumbChars, n: count };
    },
    { count: opts.count, big: opts.bigBodies ?? [] }
  );
}

/** Every save body and the index, exactly as stored. */
export function snapshotSaves(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const out: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (/^epoch-ii-(named-|auto-|slot-|save$|save-index$)/.test(k)) out[k] = localStorage.getItem(k)!;
    }
    return out;
  });
}

export function thumbStats(page: Page): Promise<{ n: number; chars: number; big: number; dims: Record<string, number> }> {
  return page.evaluate(() => {
    let n = 0;
    let chars = 0;
    let big = 0;
    const dims: Record<string, number> = {};
    const dimsOf = (window as unknown as { __epochThumbShrink?: { dataUrlDims: (u: string) => { w: number; h: number } | null } }).__epochThumbShrink?.dataUrlDims;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (!k.startsWith('epoch-ii-thumb-')) continue;
      const v = localStorage.getItem(k)!;
      n++;
      chars += v.length;
      if (v.length > 2600) big++;
      const d = dimsOf ? dimsOf(v) : null;
      const label = d ? `${d.w}x${d.h}` : '?';
      dims[label] = (dims[label] ?? 0) + 1;
    }
    return { n, chars, big, dims };
  });
}
