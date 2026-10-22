import { expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';

export type W = Window & { __epochGame: any; __epochApp: any; __epochMoments?: string };

export async function tiny(page: Page, opts: { phone?: boolean; moments?: string } = {}): Promise<void> {
  if (opts.phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((m) => {
    if (m) (window as unknown as W).__epochMoments = m;
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  }, opts.moments ?? '');
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

export function headless(): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  const p = g.config.playerCivId;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  return { g, p, e };
}

/**
 * AUTOSAVE-SHARED-ACROSS-GAMES (b182): test scenarios (tiny, arena) autosave apart and never
 * feed the main ring or Continue. A test of the main save path seeds a normal game: the
 * loaded tiny map, with the scenario tag dropped.
 */
export async function asMainGame(page: Page): Promise<void> {
  await page.evaluate(() => {
    delete (window as unknown as W).__epochGame.config.scenario;
  });
}
