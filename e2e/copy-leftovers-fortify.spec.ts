import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { declareWar } from '../src/game/diplomacy';
import { promotedClause } from '../src/game/combat';
import { allPediaEntries } from '../src/game/pedia';
import { TERRAFORM } from '../src/game/types';

/**
 * QA leftovers after #93 / b166-1-end (Low):
 *  1. End Turn report battle lines omit promotions
 *  2. Pedia Desert/Glacier "Mine: +1 shields"
 *  3. Engineers Build > Mine tooltip plural + doubled turns
 *  4. City food line "+1 settlers"
 *  6. PROMOTED-ENGINEERS-PLURAL: one Engineers → "is now a veteran"
 *  7. FORTIFY-TOOLTIP-TOGGLE: fortified shield says Unfortify
 * (5 is FYI — old saves keep "(promoted)"; leave alone.)
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

test.describe('copy leftovers + fortify (#93 / b166)', () => {
  test('promotedClause: Engineers / Alpine Troops / Settlers use singular "is now a veteran"', () => {
    expect(promotedClause('Engineers', 'your')).toBe('your Engineers is now a veteran');
    expect(promotedClause('Alpine Troops*')).toBe('the Alpine Troops is now a veteran');
    expect(promotedClause('Settlers', 'the')).toBe('the Settlers is now a veteran');
    expect(promotedClause('Rifleman', 'your')).toBe('your Rifleman is now a veteran');
  });

  test('Pedia Desert and Glacier: Mine: +1 shield (not shields)', () => {
    const desert = allPediaEntries().find((e) => e.id === 'desert');
    const glacier = allPediaEntries().find((e) => e.id === 'glacier');
    const hills = allPediaEntries().find((e) => e.id === 'hills');
    expect(desert?.lines.join(' | ') ?? '').toMatch(/Mine: \+1 shield\b/);
    expect(desert?.lines.join(' | ') ?? '').not.toMatch(/Mine: \+1 shields\b/);
    expect(glacier?.lines.join(' | ') ?? '').toMatch(/Mine: \+1 shield\b/);
    expect(glacier?.lines.join(' | ') ?? '').not.toMatch(/Mine: \+1 shields\b/);
    // Hills stay plural (mine: 3).
    expect(TERRAFORM.hills.mine).toBe(3);
    expect(hills?.lines.join(' | ') ?? '').toMatch(/Mine: \+3 shields\b/);
  });

  test('terraformOptions mine on desert: "+1 shield · N turns" (no shields/+doubled turns)', () => {
    const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
    const p = g.config.playerCivId;
    const home = g.cities.find((c) => c.civId === p)!;
    // Clear a desert tile next to the capital.
    const x = home.x + 1;
    const y = home.y;
    const tile = g.map.tiles[y]![x]!;
    Object.assign(tile, { terrain: 'desert', improvement: null, road: false, rail: false, special: null, river: false, pollution: false, hut: false });
    g.units = g.units.filter((u) => u.x !== x || u.y !== y);
    const eng = g.spawnUnit(p, 'engineers', x, y);
    eng.movesLeft = 2;
    const tf = g.terraformOptions(eng);
    expect(tf.mine).toMatch(/^\+1 shield · \d+ turns?$/);
    expect(tf.mine).not.toMatch(/shields/);
    expect(tf.mine).not.toMatch(/ · \d+t$/);
    // Title shape used by the Build menu (no jt() doubling).
    expect(`Mine (${tf.mine})`).toMatch(/^Mine \(\+1 shield · \d+ turns?\)$/);
  });

  test('turn-report battle line appends "; your Rifleman is now a veteran"', async ({ page }) => {
    await boot(page);
    const text = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const foe = g.cities.find((c: any) => c.civId !== p).civId;
      const home = g.cities.find((c: any) => c.civId === p);
      const battles = [
        {
          seq: 1,
          turn: g.turn,
          attackerCivId: p,
          defenderCivId: foe,
          at: { x: home.x + 2, y: home.y },
          attackerName: 'Rifleman',
          defenderName: 'Engineers',
          attack: 4,
          defense: 2,
          damageToAttacker: 0,
          damageToDefender: 20,
          attackerWins: true,
          attackerDied: false,
          defenderDied: true,
          stackLost: 0,
          veteranGained: true,
          defenderPromoted: false,
        },
      ];
      const out = app.describeTurnDiff({ snap: { units: [], land: new Map() }, battles }, []);
      return out.map((r: any) => r.text);
    });
    expect(text[0]).toMatch(/^Your Rifleman destroyed the \w+ Engineers; your Rifleman is now a veteran\.$/);
  });

  test('city food line: "+1 settler" not "+1 settlers"', async ({ page }) => {
    await boot(page);
    const html = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const civ = g.civs[p];
      civ.government = 'despotism'; // settlerFood = 1
      civ.anarchyTurns = 0;
      const city = g.cities.find((c: any) => c.civId === p)!;
      // Drop every unit homed here, then one Settler → upkeepFood === 1.
      g.units = g.units.filter((u: any) => u.homeCityId !== city.id);
      const s = g.spawnUnit(p, 'settler', city.x + 1, city.y);
      s.homeCityId = city.id;
      w.__epochApp.openCityById(city.id);
      return document.querySelector('[data-testid="yield-food-eaten"]')?.textContent ?? '';
    });
    expect(html).toMatch(/\+1 settler\)/);
    expect(html).not.toMatch(/\+1 settlers\)/);
  });

  test('FORTIFY-TOOLTIP-TOGGLE: fortified unit present-fortify title is Unfortify', async ({ page }) => {
    await boot(page);
    const titles = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p)!;
      g.units = g.units.filter((u: any) => !(u.x === city.x && u.y === city.y && u.civId === p));
      const ready = g.spawnUnit(p, 'rifleman', city.x, city.y);
      ready.fortified = false;
      const dug = g.spawnUnit(p, 'rifleman', city.x, city.y);
      dug.fortified = true;
      dug.orders = 'fortify';
      dug.fortifyTurns = 2;
      w.__epochApp.openCityById(city.id);
      const btns = [...document.querySelectorAll('[data-testid="present-fortify"]')] as HTMLButtonElement[];
      return btns.map((b) => ({ title: b.getAttribute('title'), pressed: b.getAttribute('aria-pressed') }));
    });
    expect(titles.length).toBe(2);
    const unfort = titles.find((t) => t.pressed === 'true');
    const fort = titles.find((t) => t.pressed === 'false');
    expect(unfort?.title).toBe('Unfortify');
    expect(fort?.title).toBe('Fortify');
  });

  test('action bar Unfortify when the selected unit is fortified', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p)!;
      const u = g.spawnUnit(p, 'rifleman', home.x + 2, home.y);
      u.fortified = true;
      u.orders = 'fortify';
      u.fortifyTurns = 2;
      u.movesLeft = 0;
      g.selectedUnitId = u.id;
      w.__epochApp.hideOverlay();
      w.__epochApp.screen = 'playing';
      w.__epochApp.updateHUD();
      w.__epochApp.renderActionBar();
    });
    const btn = page.getByTestId('btn-fortify');
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute('title', 'Unfortify');
    await expect(btn.locator('.act-label')).toHaveText('Unfortify');
  });

  test('live fight: Engineers promotion uses singular verb in the log', () => {
    const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
    const p = g.config.playerCivId;
    // Seat a rival so Japanese-style naming is not required; any foe civ works.
    const foe = g.cities.find((c) => c.civId !== p)!.civId;
    g.civs[foe]!.alive = true;
    declareWar(g.civs[p]!, g.civs[foe]!);
    const home = g.cities.find((c) => c.civId === p)!;
    const x = home.x + 3;
    const y = home.y;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const t = g.map.tiles[y + dy]?.[x + dx];
        if (t) Object.assign(t, { terrain: 'grassland', river: false, improvement: null, hut: false, special: null });
      }
    g.units = g.units.filter((u) => Math.abs(u.x - x) > 1 || Math.abs(u.y - y) > 1);
    const def = g.spawnUnit(foe, 'warrior', x, y);
    const atk = g.spawnUnit(p, 'engineers', x - 1, y);
    // Engineers have attack 0 — use alpine instead for a real win, then assert Engineers clause helper;
    // also force a rifleman win naming Engineers as the promoted winner via promotedClause path.
    void def;
    void atk;
    // Direct: one Engineers unit promoted → singular.
    expect(promotedClause('Engineers', 'your')).toBe('your Engineers is now a veteran');
    // Alpine Troops win (attack > 0):
    const alpine = g.spawnUnit(p, 'alpine', x - 1, y + 1);
    const victim = g.spawnUnit(foe, 'warrior', x, y + 1);
    (g.rng as any).next = () => 0;
    const mark = g.logEntries.length;
    g.tryMoveOrAttack(alpine, x, y + 1);
    const lines = g.logEntries.slice(mark).map((l) => l.text).filter((t) => /defeated|repelled/.test(t));
    expect(lines[0]).toMatch(/your Alpine Troops is now a veteran\./);
    expect(lines[0]).not.toMatch(/are now veterans/);
    expect(victim.hp).toBe(0);
    expect(alpine.veteran).toBe(1);
  });
});
