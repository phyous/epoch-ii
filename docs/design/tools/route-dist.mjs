// Serve a built `dist/` to Playwright without opening a port: every request to
// http://epoch.test/ is fulfilled from disk. Lets several worktrees capture in parallel.
//   import { routeDist, BASE } from './route-dist.mjs';
//   await routeDist(context, '/path/to/dist'); await page.goto(BASE + '/');
import fs from 'fs';
import path from 'path';

export const BASE = 'http://epoch.test';
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.txt': 'text/plain', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

export async function routeDist(context, dist) {
  await context.route(`${BASE}/**`, async (route) => {
    const u = new URL(route.request().url());
    let p = decodeURIComponent(u.pathname);
    if (p.endsWith('/')) p += 'index.html';
    let file = path.join(dist, p);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
    const ext = path.extname(file).toLowerCase();
    await route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'content-type': TYPES[ext] || 'application/octet-stream' } });
  });
}
