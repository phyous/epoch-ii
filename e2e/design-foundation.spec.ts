import { test, expect } from '@playwright/test';
import { hudItem } from './hud-helpers'; // design wave 2: file/audio actions live in the ☰ menu
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { formatYear } from '../src/game/year';

/**
 * Design Foundation gates (docs/design/DIRECTION.md §12, tasks 1–6, 15, 16, 18).
 * The CSS gates read the built bundle, so run after `vite build` (the e2e preview serves dist/).
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function builtCss(): string {
  const dir = path.join(ROOT, 'dist', 'assets');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.css'))
    .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
    .join('\n');
}

function srcFiles(dir: string, ext: RegExp): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...srcFiles(p, ext));
    else if (ext.test(e.name)) out.push(p);
  }
  return out;
}

test.describe('Design foundation', () => {
  test('type scale: at most 10 font sizes in the built CSS, all from tokens', () => {
    const css = builtCss();
    const sizes = [...css.matchAll(/font-size:\s*([^;}!]+)/g)].map((m) => m[1]!.trim()).filter((v) => v !== '0');
    const literal = sizes.filter((v) => !/^var\(--fs-[a-z0-9]+\)$/.test(v));
    expect(literal, `raw font-size values: ${[...new Set(literal)].join(', ')}`).toEqual([]);
    const shorthand = [...css.matchAll(/font:\s*([^;}]+)/g)].map((m) => m[1]!).filter((v) => /\d(px|rem|em)\b/.test(v.split('/')[0]!));
    expect(shorthand, 'font shorthand with a raw size').toEqual([]);
    const tokens = new Set([...css.matchAll(/--fs-([a-z0-9]+):/g)].map((m) => m[1]));
    expect(tokens.size).toBeLessThanOrEqual(10);
    const used = new Set(sizes.map((v) => v.replace(/^var\(--fs-|\)$/g, '')));
    expect(used.size).toBeLessThanOrEqual(10);
  });

  test('colour tokens v2: no navy steel in the built CSS', () => {
    const css = builtCss().toLowerCase();
    for (const navy of ['#1c2030', '#262a3a', '#12151f', '#0a1424', '#101420']) expect(css).not.toContain(navy);
  });

  test('years: one formatter, always with an era', () => {
    expect(formatYear(-4000)).toBe('4000 BC');
    expect(formatYear(-1)).toBe('1 BC');
    expect(formatYear(0)).toBe('AD 1');
    expect(formatYear(810)).toBe('AD 810');
    const offenders: string[] = [];
    for (const f of srcFiles(path.join(ROOT, 'src'), /\.ts$/).filter((f) => !f.endsWith('year.ts'))) {
      const s = fs.readFileSync(f, 'utf8');
      if (/\}\s*(BC|AD)`/.test(s) || /Year \$\{/.test(s) || /Year: \$\{g\.year\}/.test(s)) offenders.push(path.relative(ROOT, f));
    }
    expect(offenders, 'inline year formatting (use formatYear / fmtYear)').toEqual([]);
  });

  test('fonts are self-hosted and load; credits carry the OFL notice', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      if (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr/.test(r.url())) external.push(r.url());
    });
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    const ok = await page.evaluate(async () => {
      await Promise.all(['700 24px Cinzel', '400 16px Alegreya', '800 13px "Alegreya Sans"'].map((f) => document.fonts.load(f)));
      return ['700 24px Cinzel', '400 16px Alegreya', '800 13px "Alegreya Sans"'].every((f) => document.fonts.check(f));
    });
    expect(ok).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/Alegreya Sans/);
    expect(external).toEqual([]);
    await page.getByTestId('btn-credits').click();
    await expect(page.getByTestId('credits-fonts')).toContainText('SIL Open Font License');
  });

  test('title v2: one brass primary; controls carry glyphs, not Unicode', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    // No save yet: New Game is the primary; Continue is absent.
    await expect(page.locator('.title-screen .btn--primary:visible')).toHaveCount(1);
    await expect(page.getByTestId('btn-continue')).toBeHidden();
    // No tiled-terrain layers or parchment box.
    await expect(page.locator('.title-layer-map, .title-layer-near, .title-layer-sky')).toHaveCount(0);
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll('button')].map((b) => b.textContent ?? '').filter((t) => /[✕✓▸▾▴▲▼→]/.test(t))
    );
    expect(bad).toEqual([]);
    await (await hudItem(page, 'btn-options')).click();
    await expect(page.getByTestId('options-modal')).toBeVisible();
    await expect(page.locator('[data-testid="btn-options-close"] svg')).toHaveCount(1);
    const title = page.locator('[data-testid="options-modal"] .title-text');
    expect(await title.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/Cinzel/);
  });

  test('window motion: enter animates on open; exit leaves no trace in the DOM', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await (await hudItem(page, 'btn-options')).click();
    const anim = await page.evaluate(() => {
      const f = document.querySelector('[data-testid="options-modal"] .civ2-frame') as HTMLElement;
      const a = getComputedStyle(f);
      return { name: a.animationName, dur: a.animationDuration };
    });
    expect(anim.name).toMatch(/win-in|sheet-in|fade-in/);
    await page.getByTestId('btn-options-close').click();
    await expect(page.getByTestId('options-modal')).toHaveCount(0);
    // The exit ghost has no test ids and is gone after the 140 ms fade.
    await page.waitForTimeout(450);
    expect(await page.evaluate(() => document.querySelectorAll('body > [inert][aria-hidden="true"]').length)).toBe(0);
  });
});
