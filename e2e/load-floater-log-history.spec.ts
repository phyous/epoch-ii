import { test, expect, type Page } from '@playwright/test';
import { allPediaEntries } from '../src/game/pedia';

/**
 * QA on 1031852:
 *  - COMBAT-FLOATER-INVERTED-AFTER-LOAD: after an AI attack and a mid-session Load, the
 *    player's own attack floated the opposite result; the camera after Load could sit on
 *    empty sea.
 *  - LOG-DIPLOMACY-HISTORY-LOST: city notices pushed diplomacy out of the log, saves kept
 *    40 lines; the Diplomacy card now says when the current treaty status began.
 *  - RESEARCH-SWITCH-NO-WARNING: switching research asks before beakers are lost.
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** At war with the rival; returns its civ id. */
const war = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const foe = g.cities.find((c: any) => c.civId !== p).civId;
    if (!g.playerCiv.met.includes(foe)) g.playerCiv.met.push(foe);
    if (!g.civs[foe].met.includes(p)) g.civs[foe].met.push(p);
    if (!g.playerCiv.atWar.includes(foe)) g.playerCiv.atWar.push(foe);
    if (!g.civs[foe].atWar.includes(p)) g.civs[foe].atWar.push(p);
    return foe as number;
  });

test.describe('COMBAT-FLOATER-INVERTED-AFTER-LOAD', () => {
  test('an AI attack, Load the same save, then our attack: the floater scores it from our side', async ({ page }) => {
    await tiny(page);
    const foe = await war(page);
    // End Turn during which an enemy attacks us (feedback seq 1 = the App's aiFeedbackSeq).
    const ai = await page.evaluate((foe) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p);
      const orig = g.endTurn.bind(g);
      g.endTurn = () => {
        orig();
        g.recordCombat(
          {
            attackerWins: false,
            attackerDied: true,
            defenderDied: false,
            log: 'Enemy Warrior was repelled by Roman Warrior.',
            feedback: { attackerName: 'Warrior', defenderName: 'Warrior', attack: 1, defense: 1, damageToDefender: 3, damageToAttacker: 10 },
          },
          foe,
          p,
          { x: home.x, y: home.y }
        );
        delete (g as any).endTurn;
      };
      app.hideOverlay();
      app.doEndTurn();
      app.updateHUD();
      return { seq: g.combatFeedbackSeq, aiSeq: app.aiFeedbackSeq, floater: app.renderer.floaters.at(-1)?.text ?? null };
    }, foe);
    expect(ai.seq).toBe(1);
    expect(ai.aiSeq).toBe(1);
    // Defending successfully is a win for us.
    expect(ai.floater).toMatch(/Won|Victory/);

    // Esc > Load the same save, no page reload.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochGame.save();
      w.__epochApp.loadFromSlot();
    });
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p);
      const foe = g.cities.find((c: any) => c.civId !== p).civId;
      // Our Armor next to an enemy Warrior on open grassland: we attack.
      const ax = home.x + 2;
      const ay = home.y;
      for (const x of [ax, ax + 1]) {
        Object.assign(g.map.tiles[ay][x], { terrain: 'grassland', river: false, improvement: null, hut: false });
        g.units = g.units.filter((u: any) => !(u.x === x && u.y === ay));
      }
      const tank = g.spawnUnit(p, 'armor', ax, ay);
      g.spawnUnit(foe, 'warrior', ax + 1, ay);
      g.refreshVision?.();
      const seqBefore = g.combatFeedbackSeq;
      g.tryMoveOrAttack(tank, ax + 1, ay);
      app.updateHUD();
      const fb = g.lastCombatFeedback;
      return { seqBefore, seq: g.combatFeedbackSeq, attackerWins: fb?.attackerWins, floater: app.renderer.floaters.at(-1)?.text ?? null, aiSeq: app.aiFeedbackSeq };
    });
    expect(r.seqBefore).toBe(0);
    expect(r.seq).toBe(1);
    // Before the fix, seq 1 === the stale aiFeedbackSeq 1 and the result flipped.
    expect(r.floater).toBe(r.attackerWins ? 'Victory!' : 'Defeat');
    expect(r.aiSeq).toBe(-1);
  });

  test('Load lands on the player when the saved view shows none of their cities or units', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p);
      for (const u of g.units) if (u.civId === p) { u.x = home.x; u.y = home.y; }
      let far: { x: number; y: number } | null = null;
      for (let y = 0; y < g.map.height && !far; y++)
        for (let x = 0; x < g.map.width && !far; x++) {
          g.cameraX = x;
          g.cameraY = y;
          if (!g.cameraNearPlayer()) far = { x, y };
        }
      if (!far) throw new Error('no far tile');
      g.cameraX = far.x;
      g.cameraY = far.y;
      g.save();
      w.__epochApp.loadFromSlot();
      const h = w.__epochGame;
      const units = h.units.filter((u: any) => u.civId === p);
      return { far, cam: { x: h.cameraX, y: h.cameraY }, home: { x: home.x, y: home.y }, near: h.cameraNearPlayer(), onUnit: units.some((u: any) => u.x === h.cameraX && u.y === h.cameraY) };
    });
    expect(r.near).toBe(true);
    expect(r.cam).toEqual(r.home);
  });
});

test.describe('LOG-DIPLOMACY-HISTORY-LOST', () => {
  test('city spam cannot evict diplomacy or combat; saves keep the same entries', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const foe = g.cities.find((c: any) => c.civId !== p).civId;
      g.log('First contact with the Testers.', 'diplomacy', undefined, [p, foe]);
      g.log('Roman Warrior defeated Tester Warrior.', 'combat', undefined, [p, foe]);
      for (let i = 0; i < 300; i++) g.log(`Rome builds thing ${i}.`, 'city', undefined, [g.config.playerCivId]);
      const kept = g.logEntries.map((e: any) => e.text);
      g.save();
      w.__epochApp.loadFromSlot();
      const h = w.__epochGame;
      return {
        mem: kept.length,
        hasDiplo: kept.includes('First contact with the Testers.'),
        hasCombat: kept.includes('Roman Warrior defeated Tester Warrior.'),
        cities: kept.filter((t: string) => t.startsWith('Rome builds')).length,
        loaded: h.logEntries.map((e: any) => e.text),
      };
    });
    expect(r.hasDiplo).toBe(true);
    expect(r.hasCombat).toBe(true);
    expect(r.cities).toBeLessThanOrEqual(100);
    expect(r.mem).toBeLessThanOrEqual(270);
    // Saved = in memory (plus the "Game saved." / "Game loaded." lines).
    expect(r.loaded).toContain('First contact with the Testers.');
    expect(r.loaded).toContain('Roman Warrior defeated Tester Warrior.');
    expect(r.loaded.filter((t: string) => t.startsWith('Rome builds')).length).toBeGreaterThan(40);
  });

  test('Diplomacy card: "At war since T<n>" after declaring war; survives Load; old saves show nothing', async ({ page }) => {
    await tiny(page);
    const foe = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const foe = g.cities.find((c: any) => c.civId !== p).civId;
      if (!g.playerCiv.met.includes(foe)) g.playerCiv.met.push(foe);
      if (!g.civs[foe].met.includes(p)) g.civs[foe].met.push(p);
      g.playerCiv.atWar = g.playerCiv.atWar.filter((c: number) => c !== foe);
      g.civs[foe].atWar = g.civs[foe].atWar.filter((c: number) => c !== p);
      w.__epochApp.updateHUD();
      w.__epochApp.showDiplo();
      return foe as number;
    });
    const turn = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await page.getByTestId(`diplo-war-${foe}`).click();
    await page.getByTestId('diplo-war-yes').click();
    await expect.poll(() => page.evaluate((f) => (window as unknown as W).__epochGame.playerCiv.atWar.includes(f), foe)).toBe(true);
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.hideOverlay();
      a.showDiplo();
    });
    await expect(page.getByTestId(`diplo-since-${foe}`)).toHaveText(`At war since T${turn}`);
    // Save / Load keeps it.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochGame.save();
      w.__epochApp.loadFromSlot();
      w.__epochApp.showDiplo();
    });
    await expect(page.getByTestId(`diplo-since-${foe}`)).toHaveText(`At war since T${turn}`);
    // A save from before treaty history: no line rather than a wrong turn.
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.hideOverlay();
      w.__epochGame.treatySince = undefined;
      w.__epochGame.save();
      w.__epochApp.loadFromSlot();
      w.__epochApp.showDiplo();
    });
    await expect(page.getByTestId(`diplo-${foe}`)).toBeVisible();
    await expect(page.getByTestId(`diplo-since-${foe}`)).toHaveCount(0);
  });
});

test.describe('RESEARCH-SWITCH-NO-WARNING', () => {
  async function tree(page: Page, o: { researching: string | null; progress: number; select: string }) {
    await page.evaluate((o) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.playerCiv;
      c.techs = c.techs.filter((t: string) => !['alphabet', 'bronze_working'].includes(t));
      c.researching = o.researching;
      c.researchProgress = o.progress;
      c.researchGoal = null;
      w.__epochApp.techSelectedId = o.select;
      w.__epochApp.showTech();
    }, o);
  }
  const cur = (page: Page) =>
    page.evaluate(() => {
      const c = (window as unknown as W).__epochGame.playerCiv;
      return { r: c.researching, p: c.researchProgress };
    });

  test('tech tree: switching with beakers asks; Keep keeps them, Switch loses them', async ({ page }) => {
    await tiny(page);
    await tree(page, { researching: 'alphabet', progress: 3, select: 'bronze_working' });
    await page.getByTestId('tech-research-btn').click();
    await expect(page.getByTestId('research-switch')).toBeVisible();
    await expect(page.getByTestId('research-switch-body')).toHaveText('Switching research loses your 3 beakers toward Alphabet. Switch anyway?');
    await expect(page.getByTestId('research-switch-no')).toHaveText('Keep researching');
    await page.getByTestId('research-switch-no').click();
    expect(await cur(page)).toEqual({ r: 'alphabet', p: 3 });
    await page.getByTestId('tech-research-btn').click();
    await page.getByTestId('research-switch-yes').click();
    await expect.poll(() => cur(page)).toEqual({ r: 'bronze_working', p: 0 });
  });

  test('no prompt with 0 beakers, nor when picking after a discovery', async ({ page }) => {
    await tiny(page);
    await tree(page, { researching: 'alphabet', progress: 0, select: 'bronze_working' });
    await page.getByTestId('tech-research-btn').click();
    await expect(page.getByTestId('research-switch')).toHaveCount(0);
    expect(await cur(page)).toEqual({ r: 'bronze_working', p: 0 });
    // After a discovery nothing is under way (carry-over beakers are not "toward" anything).
    await tree(page, { researching: null, progress: 5, select: 'alphabet' });
    await page.getByTestId('tech-research-btn').click();
    await expect(page.getByTestId('research-switch')).toHaveCount(0);
    expect((await cur(page)).r).toBe('alphabet');
    // The science picker likewise.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const c = w.__epochGame.playerCiv;
      c.techs = c.techs.filter((t: string) => t !== 'bronze_working');
      c.researching = null;
      w.__epochApp.beginResearchFromPicker('bronze_working');
    });
    await expect(page.getByTestId('research-switch')).toHaveCount(0);
    expect((await cur(page)).r).toBe('bronze_working');
  });

  test('science picker switch with beakers asks too; Pedia rules say so', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const c = w.__epochGame.playerCiv;
      c.techs = c.techs.filter((t: string) => !['alphabet', 'bronze_working'].includes(t));
      c.researching = 'alphabet';
      c.researchProgress = 1;
      w.__epochApp.beginResearchFromPicker('bronze_working');
    });
    await expect(page.getByTestId('research-switch-body')).toHaveText('Switching research loses your 1 beaker toward Alphabet. Switch anyway?');
    await page.getByTestId('research-switch-yes').click();
    await expect.poll(() => cur(page)).toEqual({ r: 'bronze_working', p: 0 });
    const rule = allPediaEntries().find((e) => e.id === 'rules_research')!;
    expect(rule.lines.join(' ')).toMatch(/Switching to a different advance loses every beaker/);
  });
});
