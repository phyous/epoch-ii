// Stage mid/late-game saves by letting the AI play the player's seat.
// Usage: node docs/design/tools/stage.mjs [base] -> writes /tmp/epoch-stage-{early,mid,late}.json (localStorage dumps)
import { chromium } from 'playwright';
import fs from 'fs';
const base = process.argv[2] || 'http://127.0.0.1:4220';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(base + '/');
await page.getByTestId('title-screen').waitFor();
await page.evaluate(() => { localStorage.clear(); });
await page.getByTestId('btn-new').click();
await page.waitForTimeout(300);
await page.evaluate(() => window.__epochApp && 0);
// start game directly through app
await page.evaluate(() => {
  const app = document.querySelector('#app') && window;
});
await page.getByTestId('btn-start').click();
await page.getByTestId('play-screen').waitFor();
async function ff(n) {
  for (let i = 0; i < n; i++) {
    const r = await page.evaluate(() => {
      const g = window.__epochGame;
      if (g.victory) return 'victory';
      const pc = g.config.playerCivId;
      g.config.playerCivId = -1;
      try { g.runAiCiv(pc); } finally { g.config.playerCivId = pc; }
      g.endTurn();
      // clear any pending prompts so the loop keeps going
      return g.turn;
    });
    if (r === 'victory') { console.log('victory reached'); break; }
    if (i % 20 === 0) console.log('turn', r);
  }
}
async function dump(name) {
  await page.evaluate(() => { const g = window.__epochGame; g.save(); });
  const ls = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
  fs.writeFileSync(`/tmp/epoch-stage-${name}.json`, ls);
  const info = await page.evaluate(() => { const g = window.__epochGame; const c = g.playerCiv; return { turn: g.turn, year: g.year, cities: g.cities.filter(x=>x.civId===g.config.playerCivId).length, techs: c.techs.length, gov: c.government }; });
  console.log(name, JSON.stringify(info));
}
await dump('start');
await ff(Number(process.env.MID || 90)); await dump('mid');
await ff(Number(process.env.LATE || 160)); await dump('late');
await browser.close();
