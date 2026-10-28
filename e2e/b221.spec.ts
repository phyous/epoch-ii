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
