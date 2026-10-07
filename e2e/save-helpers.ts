import type { Page } from '@playwright/test';

/**
 * Shared save-store helpers for specs.
 *
 * SAVE-QUICK-UNCOMPRESSED: every save body, the quick save included, is stored compressed
 * (`DF1:`), so a spec never reads `localStorage` as JSON: it asks the game's own reader
 * (window.__epochSaveStore, which decodes DF1, LZ1 and plain JSON alike).
 */

export const QUICK_SAVE_KEY = 'epoch-ii-save';

/** A save slot's game data as the game reads it (null when empty or unreadable). */
export function readSaveSlot<T = Record<string, unknown>>(page: Page, key: string): Promise<T | null> {
  return page.evaluate((k) => {
    const store = (window as unknown as { __epochSaveStore?: { readSlot: (k: string) => unknown } }).__epochSaveStore;
    if (!store) throw new Error('save store not ready');
    return store.readSlot(k) as never;
  }, key);
}

/** The quick save's game data (HUD Quick Save / Quick Load). */
export function readQuickSave<T = Record<string, unknown>>(page: Page): Promise<T | null> {
  return readSaveSlot<T>(page, QUICK_SAVE_KEY);
}

/**
 * Store game data as the quick save the way builds before compression did: plain JSON.
 * Such a save still loads (and is compressed by the next start's migration); specs use it
 * to stand in for legacy saves (fields missing from an older schema).
 */
export function writeLegacyQuickSave(page: Page, data: unknown): Promise<void> {
  return page.evaluate(({ k, d }) => localStorage.setItem(k, JSON.stringify(d)), { k: QUICK_SAVE_KEY, d: data });
}
