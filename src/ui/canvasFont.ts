/**
 * Canvas type (DIRECTION.md §1.1 item 6). The map canvas uses the same UI family as the DOM,
 * so city labels, floaters and badges match the HTML chrome.
 */
export const CANVAS_UI_FAMILY = '"Alegreya Sans", "Gill Sans", system-ui, sans-serif';

/** `ctx.font` string in the UI family, e.g. canvasFont(800, 13). */
export function canvasFont(weight: number | string, px: number): string {
  return `${weight} ${Math.round(px * 10) / 10}px ${CANVAS_UI_FAMILY}`;
}

/**
 * Resolve the canvas faces before the first map frame so it never paints in the fallback
 * font. Canvas text does not trigger a webfont load by itself. Capped by a timeout so a
 * blocked font never holds the game hostage.
 */
export function loadCanvasFonts(timeoutMs = 2500): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve();
  const faces = ['800 13px "Alegreya Sans"', '700 13px "Alegreya Sans"', '500 13px "Alegreya Sans"'];
  const all = Promise.all(faces.map((f) => document.fonts.load(f))).then(() => undefined);
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));
  return Promise.race([all, timeout]).catch(() => undefined);
}
