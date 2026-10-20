import { test, expect, type Page } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { gunzipSync } from 'zlib';
import { tiny, type W } from './b176-helpers';

/**
 * LOG-FOG-ALLOWLIST: the log is an allowlist. A line shows only if its structured
 * subjects (civIds fixed at event time) pass the Overseer's rule; untagged lines,
 * including ones in old saves, are hidden. Real saves: b176-16-end (T207, pre-#131)
 * and b176-17-130 (T209, on #130/#131, carries the T208 Teotihuacan line).
 */
const SAVE = (name: string) => gunzipSync(readFileSync(new URL(`./fixtures/${name}.export.json.gz`, import.meta.url)));

async function importSave(page: Page, name: string): Promise<void> {
  await tiny(page);
  await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
  await page.getByTestId('import-save').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    HTMLInputElement.prototype.click = function () {};
    (document.querySelector('[data-testid="import-save"]') as HTMLElement).click();
  });
  await page.locator('#import-file-input').setInputFiles({ name: `${name}.export.json`, mimeType: 'application/json', buffer: SAVE(name) });
  await page.waitForFunction(() => (window as unknown as W).__epochGame?.turn > 130, null, { timeout: 30_000 });
  for (let i = 0; i < 3; i++) {
    const y = page.locator('[data-testid$="-yes"]').first();
    if (await y.count()) await y.click().catch(() => {});
  }
  await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
}

/** Every `.log(` / `.logQuiet(` call in src with its top-level arguments. */
function logCalls(): { at: string; args: string[] }[] {
  const root = new URL('../src', import.meta.url).pathname;
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.ts')) files.push(p); } };
  walk(root);
  const out: { at: string; args: string[] }[] = [];
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    const re = /\.(log|logQuiet)\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      if (/console$/.test(s.slice(Math.max(0, m.index - 7), m.index))) continue;
      let i = m.index + m[0].length, depth = 1, cur = '', q: string | null = null, td = 0;
      const args: string[] = [];
      while (i < s.length && depth > 0) {
        const c = s[i]!;
        if (q) { cur += c; if (c === '\\') cur += s[++i]; else if (q === '`' && c === '$' && s[i + 1] === '{') td++; else if (q === '`' && c === '}' && td) td--; else if (c === q && !td) q = null; i++; continue; }
        if (c === '"' || c === "'" || c === '`') { q = c; cur += c; i++; continue; }
        if ('([{'.includes(c)) depth++;
        if (')]}'.includes(c)) depth--;
        if (depth === 0) break;
        if (c === ',' && depth === 1) { args.push(cur.trim()); cur = ''; } else cur += c;
        i++;
      }
      if (cur.trim()) args.push(cur.trim());
      out.push({ at: `${f.slice(root.length + 1)}:${s.slice(0, m.index).split('\n').length}`, args });
    }
  }
  return out;
}

test.describe('LOG-FOG-ALLOWLIST', () => {
  test('every log source carries structured subjects (a new untagged call fails the build)', () => {
    const calls = logCalls();
    expect(calls.length).toBeGreaterThan(150);
    const bad = calls.filter(({ args }) =>
      !/'victory'/.test(args[1] ?? '') && !(args.length >= 4) && !(args.length === 3 && !/^(null|undefined|\{)/.test(args[2]!)));
    // (A City or Unit as the third argument names its owner; a bare {x, y} names nobody.)
    expect(bad.map((b) => `${b.at} ${b.args[0]?.slice(0, 60)}`)).toEqual([]);
    // Village finds are typed so nobody else's ever shows.
    expect(readFileSync(new URL('../src/game/huts.ts', import.meta.url), 'utf8')).toMatch(/type: 'hut'/);
  });

  test('every entry logged while turns play carries subjects, a world tag or victory', async ({ page }) => {
    test.setTimeout(120_000);
    await importSave(page, 'b176-17-130');
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const app = (window as unknown as W).__epochApp;
      const made: any[] = [];
      const orig = g.makeLogEntry.bind(g);
      g.makeLogEntry = (...a: any[]) => { const e = orig(...a); made.push(e); return e; };
      for (let i = 0; i < 4; i++) { app.doEndTurnNow(); app.hideOverlay?.(); }
      return { n: made.length, bad: made.filter((e) => e.kind !== 'victory' && e.tag !== 'world' && !(e.civIds?.length)).map((e) => `${e.kind}: ${e.text}`) };
    });
    expect(r.n).toBeGreaterThan(20);
    expect(r.bad).toEqual([]);
  });

  test('untagged lines (old saves) are hidden; player lines still show', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const other = g.civs.find((c: any) => c.id !== p && !c.isBarbarian).id;
      const barb = g.civs.find((c: any) => c.isBarbarian)?.id ?? 99;
      const e = (o: any) => g.logEntryVisible({ turn: 1, kind: 'info', ...o });
      return {
        // Old untagged lines (LOG-FOG-UNTAGGED-DEFAULT): hidden only when provably foreign.
        untagged: e({ legacy: true, text: `${g.cities.find((c: any) => c.civId === other).name} needs an Aqueduct to grow.`, kind: 'city' }),
        untaggedTech: e({ legacy: true, text: `The ${(window as any).__epochCivs?.[other]?.name ?? g.leaderOf(other)} learned Bronze Working.`.replace(/^The (\S+) learned/, `${g.leaderOf(other)} learned`), kind: 'tech' }),
        untaggedOwn: e({ legacy: true, text: 'Spearman embarked on Trireme.' }),
        mine: e({ text: 'Babylon grew to size 3.', kind: 'city', civIds: [p] }),
        theirCity: e({ text: 'Pharsalos cannot feed a Settler.', kind: 'city', civIds: [other] }),
        theirHut: e({ text: 'The Mongols found 50 gold.', civIds: [other], type: 'hut' }),
        unseenCombat: e({ text: 'X defeated Barbarian Archer.', kind: 'combat', civIds: [other, barb] }),
        seenCombat: e({ text: 'X defeated Barbarian Archer.', kind: 'combat', civIds: [other], seen: true }),
      };
    });
    expect(r).toEqual({ untagged: false, untaggedTech: false, untaggedOwn: true, mine: true, theirCity: false, theirHut: false, unseenCombat: false, seenCombat: true });
  });

  for (const save of ['b176-16-end', 'b176-17-130']) {
    test(`QA's leaked lines stay hidden on a real save (${save})`, async ({ page }) => {
      test.setTimeout(120_000);
      await importSave(page, save);
      const r = await page.evaluate(() => {
        const g = (window as unknown as W).__epochGame;
        const app = (window as unknown as W).__epochApp;
        app.doEndTurnNow(); app.hideOverlay?.();
        const pat = /Teotihuacan|Pharsalos|Sacked in Charleston|Genghis Khan of the Mongols meets Catherine|Mongols found|Rhodes|Knossos|Astrakhan|Rostov/;
        const all = g.logEntries.filter((e: any) => pat.test(e.text));
        app.showAdvisors('log');
        const shown = [...document.querySelectorAll('[data-testid="log-view"] li')].map((x) => (x as HTMLElement).innerText);
        return { found: all.length, visible: all.filter((e: any) => g.logEntryVisible(e)).map((e: any) => e.text), ui: shown.filter((t) => pat.test(t)), uiN: shown.length };
      });
      expect(r.found).toBeGreaterThan(0);
      expect(r.visible).toEqual([]);
      expect(r.ui).toEqual([]);
      expect(r.uiN).toBeGreaterThan(5);
    });
  }
});

test.describe('b176-16/17 UI Lows', () => {
  async function meetAtPeace(page: Page): Promise<number> {
    await importSave(page, 'b176-17-130');
    return page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const me = g.civs[p];
      (window as unknown as W).__epochApp.showDiplo();
      const id = Number((document.querySelector('[data-meet]') as HTMLElement).dataset.meet);
      me.atWar = me.atWar.filter((x: number) => x !== id);
      g.civs[id].atWar = g.civs[id].atWar.filter((x: number) => x !== p);
      me.alliances = me.alliances.filter((x: number) => x !== id);
      g.diplo.treaties[p < id ? `${p}-${id}` : `${id}-${p}`] = 'peace';
      (window as unknown as W).__epochApp.hideOverlay();
      (window as unknown as W).__epochApp.showDiplo();
      return id;
    });
  }

  test('ALLIANCE-BUTTON: "Propose alliance" is not offered beside the Knowledge trade, and needs a confirm', async ({ page }) => {
    test.setTimeout(90_000);
    const id = await meetAtPeace(page);
    await page.locator(`[data-meet="${id}"]`).first().click();
    const prim = page.getByTestId('dm-primary');
    await expect(prim).toHaveText('Propose alliance');
    await page.getByTestId('dm-tab-knowledge').click();
    await expect(prim).toBeHidden();
    await page.getByTestId('dm-tab-treaties').click();
    await expect(prim).toBeVisible();
    await prim.click();
    await expect(prim).toHaveText('Confirm alliance');
    expect(await page.evaluate((c) => (window as unknown as W).__epochGame.playerCiv.alliances.includes(c), id)).toBe(false);
  });

  test('TAKE-LEAVE: leaving an audience opened from Diplomacy returns to the leader list', async ({ page }) => {
    test.setTimeout(90_000);
    const id = await meetAtPeace(page);
    await page.locator(`[data-meet="${id}"]`).first().click();
    await page.getByTestId('dm-close').click();
    await expect(page.locator(`[data-meet="${id}"]`).first()).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as W).__epochApp.screen)).toBe('diplomacy');
  });

  test('MIL-ROW-SELECT: a Military deployment row selects the unit it lists', async ({ page }) => {
    test.setTimeout(90_000);
    await importSave(page, 'b176-17-130');
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.showAdvisors('military');
      const rows = [...document.querySelectorAll<HTMLElement>('[data-jump-x]')];
      const row = rows.find((b) => {
        const u = g.units.find((x: any) => x.id === Number(b.dataset.jumpUnit));
        return u && u.id !== g.selectedUnitId && !g.cityAt(u.x, u.y);
      });
      if (!row) return null;
      const want = Number(row.dataset.jumpUnit);
      row.click();
      return { want, got: g.selectedUnitId, text: row.innerText };
    });
    expect(r).not.toBeNull();
    expect(r!.got, r!.text).toBe(r!.want);
  });
});

test.describe('PR #130/#131 QA Lows (b176-11-end, real save)', () => {
  test('LOG-FOG-STALE-CITYID + BARB-SPOTTED-FAR-AWAY: stale-city and unseen barbarian lines stay hidden', async ({ page }) => {
    test.setTimeout(90_000);
    await importSave(page, 'b176-11-end');
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pat = /^Rhodes built Spearman\.|Barbarians spotted near \(62,30\)|Barbarians rise in the hills near \(10,20\)/;
      const stored = g.logEntries.filter((e: any) => pat.test(e.text));
      const rhodes = stored.find((e: any) => /^Rhodes built/.test(e.text));
      w.__epochApp.showAdvisors('log');
      const ui = [...document.querySelectorAll('[data-testid="log-view"] li')].map((x) => (x as HTMLElement).innerText).filter((t) => pat.test(t));
      // A live city of ours still resolves by its stored id when a line is untagged.
      const mine = g.cities.find((c: any) => c.civId === g.config.playerCivId);
      const ownOld = g.logEntryVisible({ turn: 1, kind: 'city', text: `${mine.name} built Warriors.`, x: mine.x, y: mine.y, cityId: mine.id });
      return { n: stored.length, rhodesCity: rhodes?.cityId, rhodesLive: g.cities.some((c: any) => c.id === rhodes?.cityId), vis: stored.filter((e: any) => g.logEntryVisible(e)).map((e: any) => e.text), ui, ownOld };
    });
    expect(r.n).toBeGreaterThanOrEqual(3);
    expect(r.rhodesCity).toBe(151);
    expect(r.rhodesLive).toBe(false);
    expect(r.vis).toEqual([]);
    expect(r.ui).toEqual([]);
    expect(r.ownOld).toBe(true);
  });

});

test.describe('LOG-FOG-UNTAGGED-DEFAULT (pre-#132 saves keep their own history)', () => {
  test('b176-16-end: our own untagged lines show; untagged foreign news stays hidden', async ({ page }) => {
    test.setTimeout(90_000);
    await importSave(page, 'b176-16-end');
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const vis = (re: RegExp) => g.logEntries.filter((e: any) => re.test(e.text)).map((e: any) => [e.text, !e.civIds?.length, g.logEntryVisible(e)]);
      return {
        mine: [
          ...vis(/^Babylonians discovered Mathematics!/),
          ...vis(/^The Babylonians and the Russians sign a peace treaty\./),
          ...vis(/^Spearman embarked on Trireme\./),
          ...vis(/^Game loaded\./),
        ],
        foreign: [
          ...vis(/^Rhodes built Spearman|^Pharsalos cannot feed|^Sacked in Charleston|^Barbarian Archer defeated Russian Settler|Barbarians spotted near \(62,30\)|near \(10,20\)/),
        ],
      };
    });
    const old = r.mine.filter((x: any) => x[1]);
    expect(old.length).toBeGreaterThanOrEqual(4);
    expect(old.filter((x: any) => !x[2]).map((x: any) => x[0])).toEqual([]);
    expect(r.foreign.length).toBeGreaterThan(0);
    expect(r.foreign.filter((x: any) => x[2]).map((x: any) => x[0])).toEqual([]);
  });
});

test.describe('LOG-TAG-STRICT (Overseer review of #134)', () => {
  test('a new untagged foreign-sounding line is hidden; the same text from an old save shows', async ({ page }) => {
    test.setTimeout(90_000);
    await importSave(page, 'b176-16-end');
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const text = 'A Wonder was completed in a distant land.';
      const fresh = g.makeLogEntry(text, 'city');
      const old = { ...fresh, legacy: true };
      const n0 = g.logEntries.length;
      g.log(text, 'city');
      const stored = g.logEntries.slice(n0).some((e: any) => e.text === text);
      // Lines that came with this pre-#132 save are the legacy ones.
      const untagged = g.logEntries.filter((e: any) => !(e.civIds?.length));
      return {
        fresh: g.logEntryVisible(fresh),
        old: g.logEntryVisible(old),
        stored,
        legacyMarked: untagged.length > 0 && untagged.every((e: any) => e.legacy === true),
      };
    });
    expect(r).toEqual({ fresh: false, old: true, stored: false, legacyMarked: true });
  });

  test('a save written by this build marks nothing legacy on reload', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const data = JSON.parse(JSON.stringify(g.serialize()));
      data.logEntries.push({ turn: g.turn, kind: 'city', text: 'A Wonder was completed in a distant land.' });
      return { v: data.logTagV };
    });
    expect(r.v).toBe(1);
  });

  test("b175-36-end: every visible foreign line has an embassy with a side (Celts–Chinese via China)", async ({ page }) => {
    test.setTimeout(90_000);
    await importSave(page, 'b175-36-end');
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const emb: number[] = g.playerCiv.embassies ?? [];
      const barb = (c: number) => !!g.civs[c]?.isBarbarian;
      const bad: string[] = [];
      let foreign = 0;
      for (const e of g.logEntries) {
        if (!g.logEntryVisible(e) || e.kind === 'victory') continue;
        let ids: number[] = (e.civIds ?? []).filter((c: number) => !barb(c));
        if (!ids.length && Number.isInteger(e.cityId)) {
          const c = g.cities.find((x: any) => x.id === e.cityId);
          if (c) ids = [c.civId];
        }
        if (!ids.length || ids.includes(p)) continue;
        foreign++;
        const ok = e.kind === 'diplomacy' ? ids.some((c) => emb.includes(c)) : ids.every((c) => emb.includes(c));
        if (!ok) bad.push(`T${e.turn} ${e.text}`);
      }
      const celtsChina = g.logEntries.filter((e: any) => /The Celts declare war on the Chinese!/.test(e.text));
      const neither = g.logEntries.filter((e: any) => (e.civIds ?? []).length >= 2 && e.civIds.every((c: number) => !emb.includes(c) && c !== p && !barb(c)));
      return { foreign, bad, celtsChina: celtsChina.map((e: any) => g.logEntryVisible(e)), neitherShown: neither.filter((e: any) => g.logEntryVisible(e)).map((e: any) => e.text), neither: neither.length };
    });
    expect(r.foreign).toBeGreaterThan(30);
    expect(r.bad).toEqual([]);
    expect(r.celtsChina.length).toBeGreaterThan(0);
    expect(r.celtsChina.every(Boolean)).toBe(true);
    expect(r.neither).toBeGreaterThan(0);
    expect(r.neitherShown).toEqual([]);
  });
});

test.describe('UPRISING-OUT-OF-VIEW-DROPPED', () => {
  test('b176-16-end: an uprising on an explored tile shows (out of view); on an unexplored tile it stays hidden', async ({ page }) => {
    test.setTimeout(90_000);
    await importSave(page, 'b176-16-end');
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const barb = g.civs.find((c: any) => c.isBarbarian).id;
      const t = g.map.tiles[43][54];
      let dark: [number, number] | null = null;
      for (let y = 0; y < g.map.height && !dark; y++) for (let x = 0; x < g.map.width && !dark; x++) if (!g.map.tiles[y][x].explored?.[p]) dark = [x, y];
      const line = (x: number, y: number) => `An uprising! Barbarians rise in the hills near (${x},${y})! The Huns threaten our lands.`;
      const seen = g.makeLogEntry(line(54, 43), 'combat', { x: 54, y: 43 }, [barb]);
      const unseen = g.makeLogEntry(line(dark![0], dark![1]), 'combat', { x: dark![0], y: dark![1] }, [barb]);
      return { explored: !!t.explored?.[p], inView: !!t.visible?.[p], seen: g.logEntryVisible(seen), unseen: g.logEntryVisible(unseen) };
    });
    expect(r).toEqual({ explored: true, inView: false, seen: true, unseen: false });
  });
});
