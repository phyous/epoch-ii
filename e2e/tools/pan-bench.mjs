// Panning benchmark: a 1-second finger drag on a DPR-3 phone (390×844) with headless
// software rendering, on medium and large maps with the whole map revealed.
// Reports render() cost and rAF frame intervals (median / p95).
//
//   node e2e/tools/pan-bench.mjs [--port=4214] [--dpr=3] [--sizes=medium,large]
import { chromium } from 'playwright';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1];
const PORT = Number(arg('port', 4214));
const DPR = Number(arg('dpr', 3));
const SIZES = arg('sizes', 'medium,large').split(',');
const RUNS = Number(arg('runs', 3));
const MODE = arg('mode', 'touch');
const CACHE = arg('cache', 'on');

const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))] ?? 0;
};

const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--disable-gpu-compositing'] });
const results = [];
for (const size of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.addInitScript((c) => { window.__benchCache = c; }, CACHE);
  await page.goto(`http://127.0.0.1:${PORT}/?scenario=tiny`);
  await page.waitForFunction(() => !!window.__epochApp?.renderer);
  const info = await page.evaluate((size) => {
    const app = window.__epochApp;
    app.startGame({ mapSize: size, difficulty: 'prince', playerCivId: 0, seed: 7, opponents: 5, barbarians: 'restless' });
    const g = window.__epochGame;
    const pid = g.config.playerCivId;
    // Mid-game look: whole map known, half of it in view (fog on the rest).
    for (const row of g.map.tiles) for (const t of row) {
      t.explored[pid] = true;
      t.visible[pid] = (t.x + t.y) % 3 !== 0;
    }
    app.hideOverlay?.();
    app.screen = 'playing';
    g.screen = 'playing';
    g.zoom = 1;
    g.cameraX = g.map.width / 2;
    g.cameraY = g.map.height / 2;
    const r = app.renderer;
    if (window.__benchCache === 'off') r.terrainCache = false;
    const orig = r.render.bind(r);
    window.__renderMs = [];
    r.render = (game) => {
      const t0 = performance.now();
      orig(game);
      window.__renderMs.push(performance.now() - t0);
    };
    return { w: g.map.width, h: g.map.height, canvas: [r.canvas.width, r.canvas.height], dpr: r.dpr };
  }, size);
  await page.waitForTimeout(600);
  if (MODE === 'flush') {
    // Synchronous pan: move the camera, render, force the deferred raster with a 1-px
    // readback. Measures what our drawing really costs (compositor excluded).
    const m = await page.evaluate((frames) => {
      const g = window.__epochGame;
      const r = window.__epochApp.renderer;
      const out = [];
      const orig = r.render;
      for (let k = 0; k < frames; k++) {
        g.cameraX = Math.max(2, Math.min(g.map.width - 2, g.map.width / 2 - 6 + k * 0.1));
        g.cameraY = Math.max(2, Math.min(g.map.height - 2, g.map.height / 2 - 3 + k * 0.05));
        const t0 = performance.now();
        orig.call(r, g);
        r.ctx.getImageData(0, 0, 1, 1);
        out.push(performance.now() - t0);
      }
      return out;
    }, 120);
    const steady = m.slice(10);
    const row = {
      mode: 'flush',
      cache: CACHE,
      size,
      map: `${info.w}x${info.h}`,
      canvas: info.canvas.join('x'),
      dpr: info.dpr,
      frameMsMedian: +pct(steady, 0.5).toFixed(1),
      frameMsP95: +pct(steady, 0.95).toFixed(1),
      firstFrameMs: +m[0].toFixed(1),
      fpsEquivalent: +(1000 / Math.max(1, pct(steady, 0.5))).toFixed(0),
    };
    console.log(JSON.stringify(row));
    await ctx.close();
    continue;
  }
  if (MODE === 'raf') {
    // Camera moves every animation frame for 2 s: measures pure render throughput.
    const m = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const g = window.__epochGame;
          window.__renderMs = [];
          const frames = [];
          const t0 = performance.now();
          const step = (t) => {
            frames.push(t);
            g.cameraX = Math.max(2, Math.min(g.map.width - 2, g.cameraX + 0.06));
            g.cameraY = Math.max(2, Math.min(g.map.height - 2, g.cameraY + 0.03));
            if (t - t0 < 2000) requestAnimationFrame(step);
            else {
              const d = [];
              for (let k = 1; k < frames.length; k++) d.push(frames[k] - frames[k - 1]);
              resolve({ render: window.__renderMs.slice(), frame: d, secs: (t - t0) / 1000 });
            }
          };
          requestAnimationFrame(step);
        })
    );
    const row = {
      mode: 'raf',
      size,
      map: `${info.w}x${info.h}`,
      canvas: info.canvas.join('x'),
      dpr: info.dpr,
      fps: +(m.frame.length / m.secs).toFixed(1),
      rendersPerSec: +(m.render.length / m.secs).toFixed(1),
      renderMedian: +pct(m.render, 0.5).toFixed(1),
      renderP95: +pct(m.render, 0.95).toFixed(1),
      frameMedian: +pct(m.frame, 0.5).toFixed(1),
      frameP95: +pct(m.frame, 0.95).toFixed(1),
    };
    console.log(JSON.stringify(row));
    await ctx.close();
    continue;
  }
  const box = await page.getByTestId('map-canvas').boundingBox();
  const cdp = await ctx.newCDPSession(page);
  const all = { render: [], frame: [] };
  for (let run = 0; run < RUNS; run++) {
    await page.evaluate(() => {
      window.__renderMs = [];
      window.__frames = [];
      const tick = (t) => {
        window.__frames.push(t);
        if (window.__frames.length < 400) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const x0 = box.x + box.width * 0.8;
    const y0 = box.y + box.height * 0.7;
    const dir = run % 2 ? 1 : -1;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    const t0 = Date.now();
    let i = 0;
    while (Date.now() - t0 < 1000) {
      i++;
      const k = (Date.now() - t0) / 1000;
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x0 + dir * k * box.width * 0.6, y: y0 + dir * k * box.height * 0.4, id: 1 }],
      });
      await new Promise((r) => setTimeout(r, 16));
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(150);
    const m = await page.evaluate(() => {
      const f = window.__frames;
      const d = [];
      for (let k = 1; k < f.length; k++) d.push(f[k] - f[k - 1]);
      return { render: window.__renderMs.slice(), frame: d };
    });
    all.render.push(...m.render);
    all.frame.push(...m.frame.filter((v) => v > 0 && v < 1000));
    void i;
  }
  const row = {
    size,
    map: `${info.w}x${info.h}`,
    canvas: info.canvas.join('x'),
    dpr: info.dpr,
    renders: all.render.length,
    rendersPerSec: +(all.render.length / RUNS).toFixed(1),
    renderMedian: +pct(all.render, 0.5).toFixed(1),
    renderP95: +pct(all.render, 0.95).toFixed(1),
    frameMedian: +pct(all.frame, 0.5).toFixed(1),
    frameP95: +pct(all.frame, 0.95).toFixed(1),
  };
  results.push(row);
  console.log(JSON.stringify(row));
  await ctx.close();
}
await browser.close();
