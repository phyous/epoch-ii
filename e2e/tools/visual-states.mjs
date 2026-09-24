// Generate reusable save states (early / mid / late game) for the visual audit.
// Usage: node e2e/tools/visual-states.mjs [baseURL] [outFile]
// Writes a JSON map { early, mid, late } of localStorage snapshots.
import { chromium } from 'playwright';
import fs from 'fs';

const base = process.argv[2] || 'http://127.0.0.1:4216';
const outFile = process.argv[3] || '/tmp/epoch-visual-states.json';
const TARGETS = { early: [12, 'small', 7, 5], mid: [111, 'small', 7, 5], late: [230, 'medium', 11, 6] };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.error('pageerror', e.message));
await page.addInitScript(() => {
  try {
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
  } catch {}
});
await page.goto(base + '/?scenario=tiny');
await page.getByTestId('play-screen').waitFor();
const result = {};
let cur = '';
for (const [name, [turn, size, seed, opp]] of Object.entries(TARGETS)) {
  const t0 = Date.now();
  if (cur !== size + seed) {
    cur = size + seed;
    await page.evaluate(([s, sd, op]) => {
      localStorage.clear();
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      window.__epochApp.startGame({ mapSize: s, difficulty: 'prince', playerCivId: 0, seed: sd, opponents: op });
    }, [size, seed, opp]);
  }
  while (true) {
    const done = await page.evaluate((target) => {
      const g = window.__epochGame;
      for (let i = 0; i < 10 && g.turn < target; i++) {
        if (g.victory || g.screen === 'victory' || g.screen === 'defeat') return 'over';
        const pc = g.config.playerCivId;
        g.config.playerCivId = -1;
        try { g.runAiCiv(pc); } finally { g.config.playerCivId = pc; }
        g.endTurn();
        g.pendingPrompts && (g.pendingPrompts.length = 0);
      }
      return g.turn >= target ? 'ok' : 'more';
    }, turn);
    if (done !== 'more') { console.log(name, done); break; }
  }
  const snap = await page.evaluate(() => {
    const g = window.__epochGame;
    g.save();
    const o = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      o[k] = localStorage.getItem(k);
    }
    return { turn: g.turn, cities: g.cities.filter((c) => c.civId === g.config.playerCivId).length, alive: g.playerCiv.alive, ls: o };
  });
  console.log(name, 'turn', snap.turn, 'player cities', snap.cities, 'alive', snap.alive, ((Date.now() - t0) / 1000).toFixed(1) + 's');
  result[name] = snap.ls;
}
fs.writeFileSync(outFile, JSON.stringify(result));
await browser.close();
