// Deterministic render() cost: pans the camera programmatically (no rAF, no input)
// through N frames per map size on a DPR-2 phone and reports mean / median / p95 ms.
// Complements pan-bench.mjs, whose frame timing is dominated by headless raster noise.
//
//   node e2e/tools/render-bench.mjs [--port=4231] [--frames=400] [--sizes=medium,large] [--flat=0]
import { chromium } from 'playwright';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1];
const PORT = Number(arg('port', 4231));
const FRAMES = Number(arg('frames', 400));
const SIZES = arg('sizes', 'medium,large').split(',');
const FLAT = arg('flat', '0') === '1';

const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--disable-gpu-compositing'] });
for (const size of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto(`http://127.0.0.1:${PORT}/?scenario=tiny`);
  await page.waitForFunction(() => !!window.__epochApp?.renderer);
  const res = await page.evaluate(({ size, frames, flat }) => {
    const app = window.__epochApp;
    app.startGame({ mapSize: size, difficulty: 'prince', playerCivId: 0, seed: 7, opponents: 5, barbarians: 'restless', rules: flat ? { flatWorld: true } : undefined });
    const g = window.__epochGame;
    const pid = g.config.playerCivId;
    for (const row of g.map.tiles) for (const t of row) {
      t.explored[pid] = true;
      t.visible[pid] = (t.x + t.y) % 3 !== 0;
    }
    app.hideOverlay?.();
    app.screen = 'playing';
    g.screen = 'playing';
    g.zoom = 1;
    const r = app.renderer;
    const W = g.map.width;
    const H = g.map.height;
    // Warm the chunk cache on the whole path first, then time a second pass.
    const path = [];
    for (let i = 0; i < frames; i++) {
      const t = i / frames;
      path.push([W * 0.25 + W * 0.5 * t, H * 0.35 + H * 0.3 * Math.sin(t * 6.283)]);
    }
    for (const [x, y] of path) { g.cameraX = x; g.cameraY = y; r.render(g); }
    const ms = [];
    let rebuilt = 0;
    let direct = 0;
    for (const [x, y] of path) {
      g.cameraX = x;
      g.cameraY = y;
      const t0 = performance.now();
      r.render(g);
      ms.push(performance.now() - t0);
      rebuilt += r.lastChunkStats.rebuilt;
      if (r.lastChunkStats.direct) direct++;
    }
    ms.sort((a, b) => a - b);
    const mean = ms.reduce((a, b) => a + b, 0) / ms.length;
    return { size, wrap: !!g.map.wrap, map: `${W}x${H}`, mean: +mean.toFixed(3), median: +ms[ms.length >> 1].toFixed(3), p95: +ms[Math.floor(ms.length * 0.95)].toFixed(3), rebuilt, direct };
  }, { size, frames: FRAMES, flat: FLAT });
  console.log(JSON.stringify(res));
  await ctx.close();
}
await browser.close();
