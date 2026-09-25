// Grab the game's own city work-radius render (rich save, biggest own city) for the city mock.
import { chromium } from 'playwright';
import fs from 'fs';
const storage = JSON.parse(fs.readFileSync('/tmp/epoch-stage-rich.json', 'utf8'));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, storage);
const page = await ctx.newPage();
await page.goto('http://127.0.0.1:4220/');
await page.getByTestId('btn-continue').click();
await page.getByTestId('play-screen').waitFor();
await page.waitForTimeout(600);
const info = await page.evaluate(() => {
  const g = window.__epochGame; g.pendingPrompts = [];
  const c = g.cities.filter((c) => c.civId === g.config.playerCivId).sort((a, b) => b.size - a.size || b.buildings.length - a.buildings.length)[0];
  window.__epochApp.openCityById(c.id);
  return { name: c.name, size: c.size, buildings: c.buildings, production: c.production, food: c.food, shields: c.shields, x: c.x, y: c.y };
});
console.log(JSON.stringify(info));
await page.waitForTimeout(500);
const el = await page.$('.city-radius-iso canvas') || await page.$('.city-radius-iso');
await el.screenshot({ path: 'docs/design/mock/assets/city-radius.png' });
await browser.close();
