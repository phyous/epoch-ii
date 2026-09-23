import { defineConfig } from '@playwright/test';

/**
 * Local config for parallel agent worktrees: builds + previews on a private port
 * (default 4202, override with E2E_PORT) so it never collides with the shared 4173.
 */
const PORT = Number(process.env.E2E_PORT || 4202);

export default defineConfig({
  testDir: '.',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  workers: Number(process.env.E2E_WORKERS || 1),
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    headless: true,
    viewport: { width: 1280, height: 800 },
    screenshot: 'off',
  },
  webServer: {
    command: `./node_modules/.bin/vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    cwd: '..',
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
