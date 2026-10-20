import { test, expect } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

/** OWN-LOG-GAPS (pr132 prod triage): our own history in old saves must not be trimmed away first. */
test.describe('OWN-LOG-GAPS', () => {
  test('old untagged lines of ours outlast routine foreign news when the log trims', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const other = g.civs.find((c: any) => c.id !== p && !c.isBarbarian).id;
      const ours = `${g.leaderOf(p)} signs a test charter.`;
      // Old-save style: untagged own lines (adjective / "Our" / own city id), oldest first.
      const mine = g.cities.find((c: any) => c.civId === p);
      const oldOwn = [
        { turn: 1, kind: 'tech', text: `Our test discovery line.`, legacy: true },
        { turn: 1, kind: 'city', text: `${mine.name} built Test.`, cityId: mine.id, legacy: true },
        { turn: 1, kind: 'info', text: `${ours}`, legacy: true },
      ];
      g.logEntries = [...oldOwn, ...g.logEntries];
      (g.playerCiv.embassies ??= []).push(other); // so their routine news is kept, and trims
      for (let i = 0; i < 150; i++) g.logQuiet(`Foreign routine ${i}.`, 'city', undefined, [other]);
      const texts = g.logEntries.map((e: any) => e.text);
      return { kept: oldOwn.map((e) => texts.includes(e.text)), n: g.logEntries.length };
    });
    expect(r.kept).toEqual([true, true, true]);
    // New games: our founding and revolution start are logged and tagged as ours (they were
    // logged before too; old saves lost them to the trim above, untagged).
    const r2 = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const s = g.units.find((u: any) => u.civId === p && u.typeId === 'settler') ?? g.spawnUnit(p, 'settler', g.cities.find((c: any) => c.civId === p).x + 4, g.cities.find((c: any) => c.civId === p).y);
      const made: any[] = [];
      const mk = g.makeLogEntry.bind(g);
      g.makeLogEntry = (...a: any[]) => { const e = mk(...a); made.push(e); return e; };
      const founded = g.foundCity(s);
      const next = g.playerCiv.government === 'monarchy' ? 'despotism' : 'monarchy';
      g.changeGovernment(next);
      const fresh = made.filter((e: any) => g.logEntries.includes(e) || g.logEntries.some((x: any) => x.text === e.text)).map((e: any) => ({ text: e.text, ours: (e.civIds ?? []).includes(p), vis: g.logEntryVisible(e) }));
      return { founded, fresh };
    });
    if (r2.founded) expect(r2.fresh.some((e: any) => /founded!/.test(e.text) && e.ours && e.vis)).toBe(true);
    expect(r2.fresh.filter((e: any) => !/founded!/.test(e.text)).some((e: any) => e.ours && e.vis)).toBe(true);
  });
});
