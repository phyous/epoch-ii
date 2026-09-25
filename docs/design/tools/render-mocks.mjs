// Render the HTML mockups in docs/design/mock/ to PNG.
// Usage: node docs/design/tools/render-mocks.mjs [name ...]
import { chromium } from 'playwright';
import path from 'path';
const dir = path.resolve('docs/design/mock');
const MOCKS = {
  'title-desktop': { w: 1440, h: 900, dpr: 1 },
  'hud-desktop': { w: 1440, h: 900, dpr: 1 },
  'hud-phone': { w: 390, h: 844, dpr: 2 },
  'city-desktop': { w: 1440, h: 900, dpr: 1 },
  'city-phone': { w: 390, h: 844, dpr: 2 },
  'discovery-phone': { w: 390, h: 844, dpr: 2 },
  'discovery-desktop': { w: 1440, h: 900, dpr: 1 },
  'audience-desktop': { w: 1440, h: 900, dpr: 1 },
  'wonder-desktop': { w: 1440, h: 900, dpr: 1 },
};
const want = process.argv.slice(2);
const browser = await chromium.launch();
for (const [name, v] of Object.entries(MOCKS)) {
  if (want.length && !want.includes(name)) continue;
  const page = await (await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.dpr })).newPage();
  page.on('console', (m) => m.type() === 'error' && console.log(name, m.text()));
  page.on('pageerror', (e) => console.log(name, 'pageerror', e.message));
  try {
    await page.goto('file://' + path.join(dir, name + '.html'));
  } catch { console.log('missing', name); continue; }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(dir, name + '.png') });
  console.log('ok', name);
}
await browser.close();
