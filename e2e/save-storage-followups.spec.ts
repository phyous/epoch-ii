import { test, expect, type Page } from '@playwright/test';
import { asMainGame } from './b176-helpers';
import { PNG } from 'pngjs';
import { prefs, OLD_BODIES, type W } from './save-storage-fixture';
import { quickSaveMigrationTests, waitMigrated, LATE_JSON } from './save-storage-followups-fixture';
import { deflate16 } from '../src/game/deflate16';
import { compressToUTF16 } from '../src/game/lz';
import { QUICK_SAVE_KEY, readQuickSave } from './save-helpers';
import { hudItem } from './hud-helpers';

/**
 * SAVE-STORAGE follow-ups to PR #105 (QA's report on SAVE-STORAGE-FULL):
 *  - SAVE-QUICK-UNCOMPRESSED: the quick save is compressed and an old plain one migrated
 *    (shared with save-storage-followups-webkit.spec.ts);
 *  - STRIP-UNDER-TURN-REPORT: the "Autosave is off" strip and the turn report / notices
 *    never cover each other (desktop and 390x844);
 *  - MIGRATION-JANK: the background migration runs in small idle slices;
 *  - OVERWRITE-FAIL-DROPS-THUMB: a failed overwrite keeps the old thumbnail;
 *  - RECOVERED-SAVE-LEADER: a recovered save names the right leader;
 *  - METER-AMBER-CONTRAST: the meter's three states are told apart;
 *  - LOAD-FAIL-SILENT: a save that cannot be opened says so (and saves carry a format marker).
 */

quickSaveMigrationTests('chromium');

async function tiny(page: Page): Promise<void> {
  await prefs(page);
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

test.describe('SAVE-QUICK-UNCOMPRESSED: new quick saves', () => {
  test('HUD Quick Save writes a compressed body that Quick Load reads back; the entry carries the format marker', async ({ page }) => {
    await tiny(page);
    await (await hudItem(page, 'btn-save')).click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game saved/i);
    const st = await page.evaluate(() => {
      const raw = localStorage.getItem('epoch-ii-save')!;
      const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index')!);
      return { prefix: raw.slice(0, 4), size: idx['epoch-ii-save'].size, chars: raw.length, fmt: idx['epoch-ii-save'].fmt, want: (window as unknown as W).__epochSaveStore.SAVE_FORMAT };
    });
    expect(st.prefix).toBe('DF1:');
    expect(st.size).toBe(st.chars);
    expect(st.fmt).toBe(1);
    expect(st.want).toBe(1);
    const saved = await readQuickSave<{ turn: number }>(page);
    expect(saved?.turn).toBe(await page.evaluate(() => (window as unknown as W).__epochGame.turn));
    await page.evaluate(() => ((window as unknown as W).__epochGame.turn += 3));
    await (await hudItem(page, 'btn-load')).click();
    await page.getByTestId('load-confirm-yes').click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/Game loaded/i);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(saved!.turn);
  });
});

test.describe('MIGRATION-JANK', () => {
  test('the background migration works in idle slices, one body at most per slice, and Save/Load opens without waiting for it', async ({ page }) => {
    test.setTimeout(180_000);
    await prefs(page);
    await page.addInitScript(
      ({ bodies }) => {
        if (sessionStorage.getItem('mj-seeded')) return;
        sessionStorage.setItem('mj-seeded', '1');
        const idx: Record<string, unknown> = {};
        for (let n = 0; n < 12; n++) {
          const key = `epoch-ii-named-${1700000000000 + n * 3_600_000}`;
          localStorage.setItem(key, bodies[n % bodies.length]);
          idx[key] = { key, kind: 'named', civId: 0, civName: 'Romans', leader: 'Caesar', turn: 421, year: 1920, mapSize: 'classic_normal', name: `Old ${n}`, date: 1700000000000 + n * 3_600_000, size: 1 };
        }
        localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
      },
      { bodies: OLD_BODIES }
    );
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    // Open Load Game while the migration is still running: the list is there at once.
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochSaveStore.migrationStats()?.slices ?? 0)).toBeGreaterThan(0);
    const t0 = Date.now();
    await page.getByTestId('btn-title-load').click();
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    const openMs = Date.now() - t0;
    const midway = await page.evaluate(() => (window as unknown as W).__epochSaveStore.migrationStats());
    expect(midway.done).toBe(false);
    await waitMigrated(page);
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochSaveStore.migrationStats().done)).toBe(true);
    const st = await page.evaluate(() => (window as unknown as W).__epochSaveStore.migrationStats());
    console.log(`[migration] ${st.report.bodies} bodies in ${st.slices} slices; longest slice ${st.maxSliceMs.toFixed(1)} ms, longest step ${st.maxStepMs.toFixed(1)} ms (${st.maxStepPhase}); Load Game opened in ${openMs} ms mid-run`);
    expect(st.report).toEqual({ bodies: 12, thumbs: 0, remaining: false, unreadable: 0 });
    // Each old body (~100 ms of work at once before) is spread over many short slices.
    expect(st.slices).toBeGreaterThan(st.report.bodies * 3);
    // The list refreshes with the freed space when the run ends; every save still reads.
    const ok = await page.evaluate(({ n }) => {
      const s = (window as unknown as W).__epochSaveStore;
      let good = 0;
      for (let i = 0; i < n; i++) if ((s.readSlot(`epoch-ii-named-${1700000000000 + i * 3_600_000}`) as { turn?: number } | null)?.turn) good++;
      return good;
    }, { n: 12 });
    expect(ok).toBe(12);
  });
});

test.describe('OVERWRITE-FAIL-DROPS-THUMB', () => {
  test('an overwrite whose index write fails keeps the old body, entry and thumbnail', async ({ page }) => {
    await tiny(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const key = 'epoch-ii-named-1790000000000';
      const oldThumb = 'data:image/webp;base64,' + 'T0xE'.repeat(1500);
      const first = w.__epochSaveStore.writeSlot(key, g.serialize(), { ...g.saveMeta(), name: 'Keep my picture', thumb: oldThumb });
      const before = { body: localStorage.getItem(key), entry: JSON.stringify(w.__epochSaveStore.readIndex()[key]), thumb: localStorage.getItem(`epoch-ii-thumb-${key}`) };
      g.turn += 1;
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k === 'epoch-ii-save-index') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return orig.call(this, k, v);
      };
      let res;
      try {
        res = w.__epochSaveStore.writeSlot(key, g.serialize(), { ...g.saveMeta(), name: 'Keep my picture', thumb: 'data:image/webp;base64,' + 'TkVX'.repeat(1500) });
      } finally {
        Storage.prototype.setItem = orig;
      }
      const after = { body: localStorage.getItem(key), entry: JSON.stringify(w.__epochSaveStore.readIndex()[key]), thumb: localStorage.getItem(`epoch-ii-thumb-${key}`) };
      return { first: first.ok, res: { ok: res.ok, full: res.full }, oldThumbLen: oldThumb.length, before, after };
    });
    expect(r.first).toBe(true);
    expect(r.res).toEqual({ ok: false, full: true });
    expect(r.before.thumb?.length).toBe(r.oldThumbLen);
    expect(r.after.body).toBe(r.before.body);
    expect(r.after.entry).toBe(r.before.entry);
    expect(r.after.thumb).toBe(r.before.thumb);
    // A successful overwrite then replaces the picture.
    const ok = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const res = w.__epochSaveStore.writeSlot('epoch-ii-named-1790000000000', g.serialize(), { ...g.saveMeta(), name: 'Keep my picture', thumb: 'data:image/webp;base64,TkVX' });
      return { ok: res.ok, thumb: localStorage.getItem('epoch-ii-thumb-epoch-ii-named-1790000000000') };
    });
    expect(ok).toEqual({ ok: true, thumb: 'data:image/webp;base64,TkVX' });
  });
});

test.describe('RECOVERED-SAVE-LEADER', () => {
  test('a recovered save names the leader the game shows (Ramesses, not the default Cleopatra)', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const data = JSON.parse(JSON.stringify(w.__epochGame.serialize()));
      // An Egyptian game led by the male leader, with no rename (QA's b166 saves).
      const old = data.config.playerCivId;
      data.config.playerCivId = 1;
      data.config.leaderFemale = false;
      delete data.config.leaderName;
      for (const c of data.civs) if (c) delete c.leaderName;
      data.civs[1] = { ...(data.civs[1] ?? data.civs[old]) };
      delete data.civs[1].leaderName;
      // A body whose index entry was lost (an orphan): listed again as recovered.
      w.__epochSaveStore.writeSlot('epoch-ii-named-1790000000000', data);
      w.__epochApp.showSaves();
    });
    const row = page.getByTestId('save-row-epoch-ii-named-1790000000000');
    await expect(row).toContainText(/Recovered save \(turn \d+\)/);
    await expect(row).toContainText('Ramesses');
    await expect(row).not.toContainText('Cleopatra');
    expect(await page.evaluate(() => (window as unknown as W).__epochSaveStore.readIndex()['epoch-ii-named-1790000000000'].leader)).toBe('Ramesses');
  });
});

/** Overlap area (px²) of two boxes. */
function overlap(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

async function stripWithReport(page: Page): Promise<void> {
  await tiny(page);
  await asMainGame(page);
  // Autosave fails at End Turn (storage full): the strip comes up, and the turn report too.
  await page.evaluate(() => {
    const w = window as unknown as W;
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k.startsWith('epoch-ii-auto')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      return orig.call(this, k, v);
    };
    w.__epochApp.hideOverlay();
    for (const u of w.__epochGame.units.filter((x: any) => x.civId === w.__epochGame.config.playerCivId)) u.movesLeft = 0;
    w.__epochApp.doEndTurnNow();
  });
  await expect(page.getByTestId('autosave-warning')).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    w.__epochApp.hideOverlay();
    const city = g.cities.find((c: any) => c.civId === g.config.playerCivId);
    w.__epochApp.showTurnReport(
      [
        { turn: g.turn, text: `${city.name} is starving (-2 food/turn): it will shrink in 5 turns.`, kind: 'warn', x: city.x, y: city.y },
        { turn: g.turn, text: `${city.name} grew to size 4.`, kind: 'city', x: city.x, y: city.y },
        { turn: g.turn, text: 'Your warriors were attacked by barbarians.', kind: 'combat', x: city.x, y: city.y },
      ],
      g.turn
    );
  });
  await expect(page.getByTestId('turn-report')).toBeVisible();
}

/** The strip's text is on top where it is drawn, and so is the report's first line. */
async function expectApart(page: Page, label: string): Promise<void> {
  await page.waitForTimeout(400); // the report's entrance animation
  const strip = (await page.getByTestId('autosave-warning').boundingBox())!;
  const report = (await page.getByTestId('turn-report').boundingBox())!;
  expect(overlap(strip, report), `${label}: strip vs turn report`).toBe(0);
  const hit = await page.evaluate(() => {
    const at = (el: Element | null) => {
      if (!el) return 'missing';
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + Math.min(40, r.width / 2), r.top + r.height / 2);
      return top && el.contains(top) ? 'visible' : `covered by ${top?.className}`;
    };
    return {
      text: at(document.querySelector('[data-testid="autosave-warning"] .save-warn-text strong')),
      button: at(document.querySelector('[data-testid="autosave-warning-open"]')),
      firstLine: at(document.querySelector('[data-testid="turn-report"] li')),
    };
  });
  expect(hit, label).toEqual({ text: 'visible', button: 'visible', firstLine: 'visible' });
}

test.describe('STRIP-UNDER-TURN-REPORT (desktop)', () => {
  test('the turn report after End Turn sits below the "Autosave is off" strip; neither covers the other', async ({ page }, info) => {
    await stripWithReport(page);
    await expectApart(page, 'desktop');
    // Unfolded notices on the right never run under the strip either.
    await page.evaluate(() => {
      const n = (window as unknown as W).__epochApp.notifs;
      ['Thebes grew to size 7.', 'Memphis built Barracks.'].forEach((text, i) => n.push({ id: `sw${i}`, kind: 'info', text }));
    });
    const strip = (await page.getByTestId('autosave-warning').boundingBox())!;
    for (const b of await page.locator('[data-testid="notif-stack"] .notif-item').all()) {
      const box = await b.boundingBox();
      if (box) expect(overlap(strip, box), 'desktop: strip vs notice').toBe(0);
    }
    await page.screenshot({ path: info.outputPath('strip-vs-report-desktop.png') });
    // Room again: the strip goes, and the report returns to its usual place.
    const top = (await page.getByTestId('turn-report').boundingBox())!.y;
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochApp.autosaveBlocked = null;
      w.__epochApp.refreshSaveWarning();
    });
    await expect(page.getByTestId('autosave-warning')).toBeHidden();
    await expect.poll(async () => (await page.getByTestId('turn-report').boundingBox())!.y).toBeLessThan(top - 20);
  });
});

test.describe('STRIP-UNDER-TURN-REPORT (390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('at 390 the strip, the turn report and the unfolded notices never overlap', async ({ page }, info) => {
    await stripWithReport(page);
    await expectApart(page, '390');
    // Report closed: the notices unfold (QA: the strip sat over the first one).
    await page.evaluate(() => {
      const w = window as unknown as W;
      document.querySelector('[data-testid="turn-report"]')!.classList.add('hidden');
      const n = w.__epochApp.notifs;
      n.clear();
      ['Thebes grew to size 7.', 'Pi-Ramesses is starving (-2 food/turn): it will shrink next turn.', 'Memphis built Barracks.'].forEach((text, i) => n.push({ id: `sp${i}`, kind: 'info', text }));
    });
    await page.waitForTimeout(400);
    const strip = (await page.getByTestId('autosave-warning').boundingBox())!;
    const unfolded = page.locator('[data-testid="notif-stack"] .notif-item.unfold, [data-testid="notif-stack"] .notif-item:first-child');
    expect(await unfolded.count()).toBeGreaterThan(0);
    for (const b of await page.locator('[data-testid="notif-stack"] .notif-item').all()) {
      const box = await b.boundingBox();
      if (box) expect(overlap(strip, box), '390: strip vs notice').toBe(0);
    }
    const docOver = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(docOver).toBe(false);
    await page.screenshot({ path: info.outputPath('strip-vs-notices-390.png') });
  });
});

/** WCAG contrast of two [r,g,b]. */
function contrast(a: number[], b: number[]): number {
  const lum = (c: number[]) => {
    const [r, g, bl] = c.map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

test.describe('METER-AMBER-CONTRAST', () => {
  test('the storage meter’s normal, nearly-full and full bars are clearly different, and each stands out on the dialog', async ({ page }) => {
    await tiny(page);
    const shot = async (pct: number) => {
      await page.evaluate((pct) => {
        const w = window as unknown as W;
        localStorage.removeItem('epoch-ii-test-rest');
        const { used, quota } = w.__epochSaveStore.storageUsage();
        const want = Math.floor(quota * pct) - used - 'epoch-ii-test-rest'.length;
        if (want > 0) localStorage.setItem('epoch-ii-test-rest', 'x'.repeat(want));
        w.__epochApp.showSaves();
      }, pct);
      const meter = page.getByTestId('save-storage').locator('.sv-meter');
      await expect(meter).toBeVisible();
      await page.waitForTimeout(400); // the window's entrance
      const box = (await meter.boundingBox())!;
      const png = PNG.sync.read(await page.screenshot({ clip: { x: box.x - 6, y: box.y - 6, width: 24, height: box.height + 12 } }));
      const px = (x: number, y: number) => {
        const i = (png.width * y + x) * 4;
        return [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!];
      };
      const level = await page.getByTestId('save-storage').getAttribute('class');
      // Fill: inside the bar (left end, mid-height); dialog: just above the bar.
      return { level, fill: px(10, 6 + Math.floor(box.height / 2)), bg: px(10, 1) };
    };
    const ok = await shot(0.5);
    const warn = await shot(0.9);
    const full = await shot(0.985);
    expect(ok.level).toContain('is-ok');
    expect(warn.level).toContain('is-warn');
    expect(full.level).toContain('is-full');
    const r = {
      okOnDialog: contrast(ok.fill, ok.bg),
      warnOnDialog: contrast(warn.fill, warn.bg),
      fullOnDialog: contrast(full.fill, full.bg),
      okVsWarn: contrast(ok.fill, warn.fill),
      warnVsFull: contrast(warn.fill, full.fill),
    };
    console.log('[meter]', JSON.stringify({ ok, warn, full, r }));
    // Non-text graphics: 3:1 on the dialog; the states differ in lightness too, not just hue.
    expect(r.okOnDialog).toBeGreaterThanOrEqual(3);
    expect(r.warnOnDialog).toBeGreaterThanOrEqual(3);
    expect(r.fullOnDialog).toBeGreaterThanOrEqual(3);
    expect(r.okVsWarn).toBeGreaterThanOrEqual(1.5);
    expect(r.warnVsFull).toBeGreaterThanOrEqual(1.4);
  });
});

test.describe('LOAD-FAIL-SILENT', () => {
  test('from the title, a damaged save and one from a newer version each say they cannot be opened', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await prefs(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('lf-seeded')) return;
      sessionStorage.setItem('lf-seeded', '1');
      const meta = { kind: 'named', civId: 0, civName: 'Romans', leader: 'Caesar', turn: 300, year: 1500, mapSize: 'classic_normal', size: 10 };
      const idx: Record<string, unknown> = {};
      const add = (key: string, body: string, name: string, date: number, extra: Record<string, unknown> = {}) => {
        localStorage.setItem(key, body);
        idx[key] = { ...meta, key, name, date, ...extra };
      };
      add('epoch-ii-named-1700000000001', 'DF1:zz:garbage', 'Damaged', 1700000000001);
      add('epoch-ii-named-1700000000002', 'DF9:abc:somethingnew', 'Future codec', 1700000000002);
      add('epoch-ii-named-1700000000003', '{"config":{}}', 'Future index', 1700000000003, { fmt: 99 });
      localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
    });
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-title-load').click();
    const err = page.getByTestId('load-error');
    await page.getByTestId('load-epoch-ii-named-1700000000001').click();
    await expect(err).toHaveText('This save can’t be opened. It may be damaged, or from a newer version of Epoch II.');
    await expect(page.getByTestId('saves-modal')).toBeVisible();
    await expect(page.getByTestId('title-screen')).toBeVisible();
    await page.getByTestId('load-epoch-ii-named-1700000000002').click();
    await expect(err).toHaveText('This save can’t be opened. It is from a newer version of Epoch II.');
    await page.getByTestId('load-epoch-ii-named-1700000000003').click();
    await expect(err).toHaveText('This save can’t be opened. It is from a newer version of Epoch II.');
    // Closing the list clears the message; nothing was changed or deleted.
    await page.getByTestId('btn-modal-close').click();
    await page.getByTestId('btn-title-load').click();
    await expect(err).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('epoch-ii-named-1700000000001'))).toBe('DF1:zz:garbage');
    // Continue on a broken newest save opens the list with the message, instead of nothing.
    await page.getByTestId('btn-modal-close').click();
    await page.getByTestId('btn-continue').click();
    await expect(err).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('in a game, Quick Load of an unreadable or newer save says so (no "Load?" first), and the game goes on', async ({ page }) => {
    await tiny(page);
    const turn = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await page.evaluate(() => localStorage.setItem('epoch-ii-save', 'DF1:zz:garbage'));
    await (await hudItem(page, 'btn-load')).click();
    await expect(page.getByTestId('load-confirm')).toHaveCount(0);
    await expect(page.getByTestId('ui-toast')).toHaveText(/This save can’t be opened\. It may be damaged, or from a newer version/);
    // A save of a newer game data format (saveVersion) decodes, but is not guessed at.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const d = JSON.parse(JSON.stringify(w.__epochGame.serialize()));
      d.saveVersion = 3;
      w.__epochSaveStore.writeSlot('epoch-ii-save', d, w.__epochGame.saveMeta());
    });
    await (await hudItem(page, 'btn-load')).click();
    await page.getByTestId('load-confirm-yes').click();
    await expect(page.getByTestId('ui-toast')).toHaveText(/This save can’t be opened\. It is from a newer version/);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(turn);
    await expect(page.getByTestId('play-screen')).toBeVisible();
    expect(await readQuickSave(page)).not.toBeNull();
    expect(QUICK_SAVE_KEY).toBe('epoch-ii-save');
  });
});

/**
 * PROD-NEARLY-FULL: prod's store was at 4.3 / 5 MB ("Nearly full") with many large QA saves,
 * and deleting any of them is not an option. A store like that (an uncompressed quick save,
 * old LZ1 autosaves and named saves next to already-compressed ones, thumbnails in the index
 * and in their own keys) is compressed in the background: it shrinks, every save still decodes
 * to exactly the game it held and loads, and an autosave afterwards touches only its own ring.
 */
test.describe('PROD-NEARLY-FULL', () => {
  test('a ~4.3 MB store of uncompressed saves shrinks, loses nothing, and every save still loads', async ({ page }) => {
    test.setTimeout(300_000);
    const variants = [0, 1, 2, 3].map((i) => {
      const d = JSON.parse(LATE_JSON) as { turn: number };
      d.turn += i;
      return JSON.stringify(d);
    });
    const lz = variants.map((j) => 'LZ1:' + compressToUTF16(j));
    const df = variants.map((j) => deflate16(j));
    const target = Math.round(4.3 * 1024 * 1024);
    await prefs(page);
    await page.addInitScript(
      ({ variants, lz, df, target }) => {
        if (sessionStorage.getItem('pnf-seeded')) return;
        sessionStorage.setItem('pnf-seeded', '1');
        let x = 777;
        const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        const thumb = (n: number) => {
          const out: string[] = ['data:image/webp;base64,'];
          for (let i = 0; i < n; i++) out.push(abc[(x = (x * 1103515245 + 12345) & 0x7fffffff) >> 25]!);
          return out.join('');
        };
        const meta = { civId: 0, civName: 'Romans', leader: 'Caesar', year: 1920, mapSize: 'classic_normal' };
        const idx: Record<string, Record<string, unknown>> = {};
        const want: Record<string, number> = {};
        const now = Date.now();
        // The quick save in plain JSON (QA: 514K chars), its picture inside the index.
        localStorage.setItem('epoch-ii-save', variants[0]!);
        idx['epoch-ii-save'] = { ...meta, turn: 421, key: 'epoch-ii-save', kind: 'quick', date: now - 1000, size: variants[0]!.length, thumb: thumb(7300) };
        want['epoch-ii-save'] = 0;
        // The autosave ring in the old LZ1 format.
        for (let a = 0; a < 3; a++) {
          const k = `epoch-ii-auto-${a}`;
          localStorage.setItem(k, lz[a + 1]!);
          idx[k] = { ...meta, turn: 422 + a, key: k, kind: 'auto', date: now - 10_000 + a, size: lz[a + 1]!.length };
          want[k] = a + 1;
        }
        let used = 0;
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i)!;
          used += k.length + (localStorage.getItem(k) ?? '').length;
        }
        // Named saves up to ~4.3 MB: every third one already DF1 with its own thumbnail key,
        // the others LZ1 with the thumbnail inside the index.
        const base = now - 200 * 86_400_000;
        for (let n = 0; used + JSON.stringify(idx).length < target; n++) {
          const k = `epoch-ii-named-${base + n * 3_600_000}`;
          const v = n % 4;
          const isDf = n % 3 === 2;
          const body = isDf ? df[v]! : lz[v]!;
          localStorage.setItem(k, body);
          used += k.length + body.length;
          const e: Record<string, unknown> = { ...meta, turn: 421 + v, key: k, kind: 'named', name: `QA save ${n + 1}`, date: base + n * 3_600_000, size: body.length };
          const t = thumb(7300);
          if (isDf) {
            e.fmt = 1;
            localStorage.setItem(`epoch-ii-thumb-${k}`, t);
            used += 15 + k.length + t.length;
          } else e.thumb = t;
          idx[k] = e;
          want[k] = v;
        }
        localStorage.setItem('epoch-ii-save-index', JSON.stringify(idx));
        sessionStorage.setItem('pnf-want', JSON.stringify(want));
      },
      { variants, lz, df, target }
    );
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    const before = await page.evaluate(() => {
      let chars = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        chars += k.length + (localStorage.getItem(k) ?? '').length;
      }
      return { chars, n: Object.keys(JSON.parse(sessionStorage.getItem('pnf-want')!)).length };
    });
    // The seeded store is "Nearly full" like prod's: ~4.3 of 5 MB.
    expect(before.chars).toBeGreaterThan(4.2 * 1024 * 1024);
    expect(before.n).toBeGreaterThan(40);
    await waitMigrated(page);
    const check = () =>
      page.evaluate(
        ({ variants }) => {
          const s = (window as unknown as W).__epochSaveStore;
          const want = JSON.parse(sessionStorage.getItem('pnf-want')!) as Record<string, number>;
          const idx = s.readIndex();
          const bad: string[] = [];
          const fmts: Record<string, number> = {};
          let chars = 0;
          const keys: string[] = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i)!;
            keys.push(k);
            chars += k.length + (localStorage.getItem(k) ?? '').length;
          }
          for (const [k, v] of Object.entries(want)) {
            const raw = localStorage.getItem(k);
            if (!raw) {
              bad.push(`${k}: missing`);
              continue;
            }
            fmts[raw.slice(0, 4)] = (fmts[raw.slice(0, 4)] ?? 0) + 1;
            if (!idx[k]) bad.push(`${k}: not listed`);
            if (JSON.stringify(s.readSlot(k)) !== variants[v]) bad.push(`${k}: body differs`);
            if (!localStorage.getItem(`epoch-ii-thumb-${k}`) && k !== 'epoch-ii-auto-0' && k !== 'epoch-ii-auto-1' && k !== 'epoch-ii-auto-2') bad.push(`${k}: thumbnail lost`);
          }
          return {
            bad: bad.slice(0, 5),
            fmts,
            chars,
            temps: keys.filter((k) => k.startsWith('epoch-ii-migtmp-')),
            indexThumbs: (localStorage.getItem('epoch-ii-save-index')!.match(/"thumb"/g) ?? []).length,
            usage: s.storageUsage(),
          };
        },
        { variants }
      );
    const after = await check();
    console.log(`[prod-nearly-full] ${before.n} saves: ${before.chars} → ${after.chars} chars (${((after.usage.used / 1048576) as number).toFixed(2)} MB used)`);
    expect(after.bad).toEqual([]);
    expect(after.fmts).toEqual({ 'DF1:': before.n });
    expect(after.temps).toEqual([]);
    expect(after.indexThumbs).toBe(0);
    // Real space back: well under the "Nearly full" mark.
    expect(after.chars).toBeLessThan(before.chars * 0.6);
    expect(after.usage.used / after.usage.quota).toBeLessThan(0.6);
    // Every save is still in Save/Load and opens: the quick save and the oldest named save.
    const named = Object.keys(JSON.parse((await page.evaluate(() => sessionStorage.getItem('pnf-want')))!)).filter((k) => k.startsWith('epoch-ii-named-'));
    for (const key of [QUICK_SAVE_KEY, named[0]!]) {
      await page.goto('/');
      await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('btn-title-load').click();
      expect(await page.evaluate(() => (window as unknown as W).__epochSaveStore.listSaves().length)).toBe(before.n);
      await page.getByTestId(`load-${key}`).scrollIntoViewIfNeeded();
      await page.getByTestId(`load-${key}`).click();
      await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 60_000 });
      expect(await page.evaluate(() => (window as unknown as W).__epochGame.turn)).toBe(421);
    }
    // An autosave now: written into its own ring; no named save or the quick save is touched.
    const auto = await page.evaluate(() => {
      const w = window as unknown as W;
      const r = w.__epochSaveStore.writeSlot('epoch-ii-auto-0', w.__epochGame.serialize(), { civId: 0, civName: 'Romans', leader: 'Caesar', turn: 999, year: 1920, mapSize: 'classic_normal' });
      return { ok: r.ok, evicted: r.evicted };
    });
    expect(auto).toEqual({ ok: true, evicted: [] });
    const final = await check();
    expect(final.bad.filter((b: string) => !b.startsWith('epoch-ii-auto-0'))).toEqual([]);
  });
});
