// A richer medium-map staging for mock backdrops: medium map, AI plays the seat 140 turns, map explored.
import { chromium } from 'playwright';
import fs from 'fs';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto('http://127.0.0.1:4220/');
await page.getByTestId('title-screen').waitFor();
await page.evaluate(() => localStorage.clear());
await page.getByTestId('btn-new').click();
await page.selectOption('[data-testid="sel-size"]', 'medium');
await page.getByTestId('btn-start').click();
await page.getByTestId('play-screen').waitFor();
const turns = Number(process.env.TURNS || 140);
for (let i = 0; i < turns; i++) {
  await page.evaluate(() => { const g = window.__epochGame; if (g.victory) return; const pc = g.config.playerCivId; g.config.playerCivId = -1; try { g.runAiCiv(pc); } finally { g.config.playerCivId = pc; } g.endTurn(); });
}
const info = await page.evaluate(() => {
  const g = window.__epochGame; const p = g.config.playerCivId;
  for (const row of g.map.tiles) for (const t of row) t.explored[p] = true;
  g.pendingPrompts = []; g.refreshVision(); g.save();
  return { turn: g.turn, year: g.year, w: g.map.width, h: g.map.height, cities: g.cities.filter((c) => c.civId === p).length };
});
console.log(JSON.stringify(info));
fs.writeFileSync('/tmp/epoch-stage-rich.json', await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage)))));
await browser.close();
