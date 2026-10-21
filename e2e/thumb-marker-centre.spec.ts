import { test, expect } from '@playwright/test';
import { thumbMarkerAt } from '../src/ui/thumbMarkers';

/**
 * THUMB-MARKER-OFF-CENTRE (Low, QA pr126 s1-markers.mjs): save-thumbnail markers were placed by
 * their top-left pixel at the city's centre, so the 2x2 dots landed 1 px and the capital ring
 * 2 px down-right. On main the placement is inline in saves2.ts (no thumbMarkers module).
 */
test.describe('THUMB-MARKER-OFF-CENTRE (pr126 QA s1-markers: dots 1 px, the ring 2 px down-right)', () => {
  test('dots and the capital ring are centred on their cities (mean offset under 0.5 px)', () => {
    // The marker's top-left as drawThumbCityMarkers places it: the 2x2 dot (centre +1) and the ring,
    // whose 2x2 dark core sits at +1..+3 of its anchor (centre +2).
    const f = { sx: 0, sy: 0, ox: 0, oy: 1.875, k: 1.125, mx: (x: number) => x };
    const d: number[][] = [[], [], [], []];
    for (let x = 4; x < 70; x++)
      for (let y = 4; y < 44; y += 3) {
        const ex = f.ox + (x + 0.5) * f.k;
        const ey = f.oy + (y + 0.5) * f.k;
        const [dx, dy] = thumbMarkerAt(f, 90, 60, { x, y }, 1);
        const [rx, ry] = thumbMarkerAt(f, 90, 60, { x, y }, 2);
        d[0]!.push(dx + 1 - ex);
        d[1]!.push(dy + 1 - ey);
        d[2]!.push(rx + 2 - ex);
        d[3]!.push(ry + 2 - ey);
      }
    const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
    for (const a of d) {
      expect(Math.abs(mean(a))).toBeLessThan(0.5);
      expect(Math.max(...a.map(Math.abs))).toBeLessThanOrEqual(1.01);
    }
  });
});
