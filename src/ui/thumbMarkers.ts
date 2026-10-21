/**
 * Where a save thumbnail's city marker is drawn (top-left pixel), for the frame `f` of a W x H
 * thumbnail. Pure, so it is testable without a canvas.
 */
export function thumbMarkerAt(
  f: { sx: number; sy: number; ox: number; oy: number; k: number; mx: (x: number) => number },
  W: number,
  H: number,
  c: { x: number; y: number },
  half = 1
): readonly [number, number] {
  // Even pixel positions: a 2x2 dot then fills one whole chroma block of the webp/jpeg
  // encoding (4:2:0) instead of being smeared across four.
  const even = (v: number) => Math.round(v / 2) * 2;
  // Clamped inside the frame (with room for the capital mark's outline), never cut off.
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  // THUMB-MARKER-OFF-CENTRE: a marker is drawn from its top-left corner, so the tile centre is
  // shifted back by half the mark (1 px for the 2x2 dot, 2 px for the ring's 4-px core) before
  // rounding; else dots landed 1 px and the ring 2 px down-right of their cities.
  return [clamp(even(f.ox + (f.mx(c.x) - f.sx + 0.5) * f.k - half), 2, W - 6), clamp(even(f.oy + (c.y - f.sy + 0.5) * f.k - half), 2, H - 6)] as const;
}
