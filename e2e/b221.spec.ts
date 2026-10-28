import { test, expect, type Page } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

const endTurn = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const app = w.__epochApp;
    for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.movesLeft = 0;
    document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
    app.hideOverlay?.();
    app.doEndTurnNow();
    const el = document.querySelector('[data-testid="turn-report"]') as HTMLElement;
    return { text: el.innerText, turn: g.turn, html: el.innerHTML };
  });

test.describe('b221 TURN-CARD-LAG', () => {
  test('a disband before End Turn shows on the card under its own turn, as the Log files it, and not again', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    const t0 = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId === p);
      const u = g.spawnUnit(p, 'warrior', city.x, city.y);
      g.disbandUnit(u);
      return g.turn;
    });
    const r1 = await endTurn(page);
    expect(r1.turn).toBe(t0 + 1);
    expect(r1.text).toContain('Warrior disbanded');
    expect(r1.html).toContain(`Turn ${t0} · your orders`);
    // Heading comes before the line.
    expect(r1.html.indexOf(`Turn ${t0} · your orders`)).toBeLessThan(r1.html.indexOf('Warrior disbanded'));
    expect(r1.text).not.toContain('A quiet year');
    const r2 = await endTurn(page);
    expect(r2.text).not.toContain('Warrior disbanded');
  });

  test('a line the report itself logs (new pollution) is not repeated on the next card', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await tiny(page);
    const t = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
      app.lastTurnDiff = { snap: app.snapshotPlayer(), battles: [], pollution: [{ cityId: city.id, cityName: 'Zzyzx', x: city.x, y: city.y }] };
      app.showTurnReport([], g.turn);
      return (document.querySelector('[data-testid="turn-report"]') as HTMLElement).innerText;
    });
    expect(t).toContain('Pollution appeared near Zzyzx');
    const r = await endTurn(page);
    expect(r.text).not.toContain('Zzyzx');
  });
});

import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
const QA186 = gunzipSync(readFileSync(new URL('./fixtures/qa186-t604.export.json.gz', import.meta.url)));

test.describe('b221 QA186 starve countdown and upkeep disband', () => {
  test('Caesarea: every turn it is short food the card says when it shrinks, the shrink turn included', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await loadExport(page, QA186, 604);
    // Grow Caesarea and hang Settlers on it so it stays short through a shrink (QA T602: starved
    // to size 4, still short, and the card carried no countdown).
    const setup = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.name === 'Caesarea');
      c.size = 5;
      c.food = 0;
      for (let k = 0; k < 4; k++) {
        const u = g.spawnUnit(c.civId, 'settler', c.x, c.y);
        u.homeCityId = c.id;
        u.fortified = true;
      }
      return g.cityYield(c).food;
    });
    expect(setup).toBeLessThan(0);
    const seen: any[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await endTurn(page);
      const info = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const c = g.cities.find((x: any) => x.name === 'Caesarea');
        const net = g.cityYield(c).food;
        return { size: c.size, food: c.food, net, left: net < 0 ? Math.max(1, Math.ceil((Math.max(0, c.food) + 1) / -net)) : 0 };
      });
      const lines = r.text.split('\n').filter((l: string) => l.includes('Caesarea') && /shrink|starv/.test(l)).join(' | ');
      const m = lines.match(/shrink (?:in (\d+) turns|next turn)/);
      seen.push({ turn: r.turn, ...info, n: m ? (m[1] ? +m[1] : 1) : null, lines });
    }
    expect(seen.some((x) => /starved to size/.test(x.lines))).toBe(true);
    for (const x of seen) {
      if (x.net < 0 && x.size > 1) expect(x.n, `T${x.turn}: ${x.lines}`).toBe(x.left);
    }
  });

  test('Neapolis: a unit disbanded for upkeep says none are left, and the card has no "Nothing is disbanded" line that turn', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await loadExport(page, QA186, 604);
    const before = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.name === 'Neapolis');
      const sh = g.cityYield(c).shields;
      // Exactly one Archer over what the shields pay for (QA T595).
      const n = g.units.filter((u: any) => u.homeCityId === c.id).length;
      for (let k = 0; k < sh + 1 - n + 3; k++) {
        const u = g.spawnUnit(c.civId, 'archer', c.x, c.y);
        u.homeCityId = c.id;
        u.fortified = true;
      }
      return { sh, n };
    });
    const r = await endTurn(page);
    const log = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return g.logEntries.filter((e: any) => e.turn >= 604 && /^Neapolis cannot support/.test(e.text)).map((e: any) => e.text);
    });
    expect(log.length).toBeGreaterThan(0);
    for (const t of log) expect(t).toMatch(/; (no \w+|\d+ \w+) left\.$/);
    expect(log.some((t: string) => /no Archers left/.test(t))).toBe(true);
    expect(r.text).not.toContain('Nothing is disbanded while it keeps them');
  });

  test('QA replay T592→T604: Caesarea warns every turn within 5 of shrinking, the countdown matches its food, the shrink turn included', async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const raw = gunzipSync(readFileSync(new URL('./fixtures/qa186-t592.export.json.gz', import.meta.url)));
    await loadExport(page, raw, 592);
    for (let i = 0; i < 12; i++) {
      const r = await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const app = w.__epochApp;
        for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.movesLeft = 0;
        document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
        app.hideOverlay?.();
        app.doEndTurnNow();
        const el = document.querySelector('[data-testid="turn-report"]') as HTMLElement;
        const c = g.cities.find((x: any) => x.name === 'Caesarea');
        const net = g.cityYield(c).food;
        return {
          turn: g.turn,
          size: c.size,
          left: net < 0 ? Math.max(1, Math.ceil((Math.max(0, c.food) + 1) / -net)) : 0,
          lines: [...el.querySelectorAll('li')].map((x) => (x.textContent ?? '').trim()).filter((t) => t.startsWith('⚠ Caesarea is starving') || t.startsWith('Caesarea starved')),
          disband: [...el.querySelectorAll('li')].map((x) => (x.textContent ?? '').trim()).filter((t) => /^Neapolis cannot support/.test(t)),
        };
      });
      const txt = r.lines.join(' | ');
      if (r.left > 0 && r.left <= 5 && r.size > 1) {
        const m = txt.match(/shrink (?:in (\d+) turns|next turn)/);
        expect(m, `T${r.turn}: ${txt}`).not.toBeNull();
        expect(m![1] ? +m![1] : 1, `T${r.turn}: ${txt}`).toBe(r.left);
      }
      for (const d of r.disband) expect(d, `T${r.turn}`).toMatch(/; (no \w+|\d+ \w+) left\.$/);
    }
  });
});
