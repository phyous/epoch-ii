import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
import { tiny, type W } from './b176-helpers';

const TECHS = ["bronze_working", "alphabet", "code_of_laws", "ceremonial_burial", "monarchy", "writing", "literacy", "the_republic", "warrior_code", "masonry", "iron_working", "currency", "pottery", "mathematics", "horseback_riding", "the_wheel", "polytheism", "mysticism", "philosophy", "map_making", "construction", "trade", "seafaring", "monotheism", "feudalism", "astronomy", "university", "banking", "engineering", "invention", "gunpowder", "medicine", "sanitation", "navigation", "theology", "physics", "economics", "democracy", "theory_of_gravity", "bridge_building", "steam_engine", "railroad", "industrialization", "metallurgy", "conscription", "magnetism", "electricity", "the_corporation", "electronics", "steel"];

test.describe('b217', () => {
  test('STARVE-COUNTDOWN-STUCK / STALE-DUP-REPORT-LINES: each city has one current starvation line', async ({ page }) => {
    test.setTimeout(300_000);
    await loadExport(page, readFileSync('e2e/fixtures/b183-29b-t531.export.json.gz'), 531);
    const bad: string[] = [];
    for (let i = 0; i < 6; i++) {
      const t = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
      await page.evaluate(() => {
        const a = (window as any).__epochApp;
        const g = a.game;
        document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
        a.hideOverlay?.();
        for (const c of g.cities) if (c.civId === g.config.playerCivId && !c.production) c.production = 'barracks';
        g.playerProductionIdleQueue = [];
        g.pendingPrompts = [];
        a.productionPickerGate = false;
        a.sciencePickerGate = false;
        a.doEndTurn();
      });
      await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.turn), { timeout: 60_000 }).toBe(t + 1);
      await page.waitForTimeout(3000);
      bad.push(
        ...(await page.evaluate(() => {
          const a = (window as any).__epochApp;
          const items: string[] = (a.turnReportItems ?? []).map((p: { text: string }) => p.text);
          const live: string[] = a.foresightWarnings().map((w: { text: string }) => w.text);
          const out: string[] = [];
          const per = new Map<string, number>();
          for (const s of items) {
            const m = /^(?:⚠ )?(.+?) (?:is starving|cannot grow) \((-?\d+) food\/turn\)/.exec(s);
            if (!m) continue;
            per.set(m[1]!, (per.get(m[1]!) ?? 0) + 1);
            const when = /(next turn|in \d+ turns)/.exec(s)?.[1] ?? '';
            const head = s.replace(/^⚠ /, '').slice(0, s.replace(/^⚠ /, '').indexOf(')') + 1);
            if (!live.some((l) => l.startsWith(head) && (!when || l.includes(when)))) out.push(`T${a.game.turn} stale: ${s}`);
          }
          for (const [c, n] of per) if (n > 1) out.push(`T${a.game.turn} ${c}: ${n} lines`);
          return out;
        }))
      );
    }
    expect(bad).toEqual([]);
  });

  test('PILLAGE-OWN-LAND: pillaging our own land asks first', async ({ page }) => {
    await tiny(page);
    const s = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      const x = c.x + 1;
      const y = c.y;
      g.units = g.units.filter((u: any) => !(u.x === x && u.y === y));
      const t = g.map.tiles[y][x];
      t.road = true;
      t.improvement = null;
      const u = g.spawnUnit(p, 'rifleman', x, y);
      g.selectedUnitId = u.id;
      w.__epochApp.updateHUD();
      w.__epochApp.runUnitAction('pillage');
      return { x, y, own: g.tileOwner(x, y) === p, road: g.map.tiles[y][x].road };
    });
    expect(s.own).toBe(true);
    expect(s.road).toBe(true);
    await expect(page.getByTestId('pillage-own-land')).toBeVisible();
  });

  test('TECH-ADVICE-ANACHRONISM: after Steel the advisor does not advise Chivalry', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate((techs) => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const civ = g.playerCiv;
      civ.techs = [...techs];
      civ.researching = null;
      civ.researchGoal = null;
      civ.government = 'democracy';
      w.__epochApp.hideOverlay?.();
      w.__epochApp.showSciencePicker();
      const adv = document.querySelector('[data-testid="science-pick-advised"]')?.closest('[data-tech]') as HTMLElement | null;
      const chiv = !!document.querySelector('[data-testid="science-pick-chivalry"]');
      return { adv: adv?.dataset.tech ?? null, chiv };
    }, TECHS);
    expect(r.chiv).toBe(true);
    expect(r.adv).not.toBeNull();
    expect(r.adv).not.toBe('chivalry');
  });

  test('DIPLO-WORDING: no-treaty primary says peace treaty; home garrisons are not troops near their cities', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
      if (!g.playerCiv.met.includes(ai.id)) g.playerCiv.met.push(ai.id);
      if (!ai.met.includes(p)) ai.met.push(p);
      ai.atWar = ai.atWar.filter((x: number) => x !== p);
      g.playerCiv.atWar = g.playerCiv.atWar.filter((x: number) => x !== ai.id);
      ai.ceasefires = ai.ceasefires.filter((x: any) => x.id !== p);
      g.playerCiv.ceasefires = g.playerCiv.ceasefires.filter((x: any) => x.id !== ai.id);
      // A city of ours two tiles from theirs, garrisoned by two riflemen, and no other troops.
      const theirs = g.cities.find((c: any) => c.civId === ai.id);
      const mine = g.cities.find((c: any) => c.civId === p);
      g.units = g.units.filter((u: any) => u.civId !== p);
      mine.x = theirs.x + 2;
      mine.y = theirs.y;
      g.spawnUnit(p, 'rifleman', mine.x, mine.y);
      g.spawnUnit(p, 'rifleman', mine.x, mine.y);
      const b = JSON.stringify(g.attitudeBreakdown(ai.id, p));
      g.pendingDiplomacy = [];
      w.__epochApp.showDiploMeeting(ai.id);
      return { troops: /troops/i.test(b), b };
    });
    expect(r.troops, r.b).toBe(false);
    await expect(page.getByTestId('dm-primary')).toHaveText('Propose peace treaty');
  });

  test('NO-SPARE-SHIELDS-NO-ACTION: the no-spare-shields warning opens its city', async ({ page }) => {
    await tiny(page);
    const name = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const a = w.__epochApp as any;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      g.upkeepAtRiskText = (x: any) => (x.id === c.id ? `${c.name} spends all 2 shields supporting its units, none to spare: with one shield less (the city shrinks or loses a worked tile) Warrior would be disbanded.` : '');
      for (const x of g.cities) if (x.civId === g.config.playerCivId && !x.production) x.production = 'barracks';
      g.pendingPrompts = [];
      a.productionPickerGate = false;
      a.sciencePickerGate = false;
      a.hideOverlay?.();
      a.doEndTurn();
      return c.name as string;
    });
    const fix = page.getByTestId('turn-report-open-city').first();
    await expect(fix).toBeVisible({ timeout: 30_000 });
    await expect(fix.locator('xpath=..')).toContainText(`${name} spends all`);
    await fix.click();
    await expect.poll(() => page.evaluate(() => (window as any).__epochApp.screen)).toBe('city');
  });
});
