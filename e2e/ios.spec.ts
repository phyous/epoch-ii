import { test as base, expect, devices, webkit, chromium, type Page } from '@playwright/test';

/**
 * iOS Safari (WebKit, iPhone 15) regressions from the owner's phone play-through (2026-09):
 * the New Game footer under Safari's toolbar, the city dock, document overscroll, the world
 * map that would not close (and squeezed the selection card), and "Turn off tutorial".
 *
 * Audio is stubbed (headless WebKit has no media session and an AudioContext can wedge the
 * page). Assertions read the DOM, never pixels.
 */

const { defaultBrowserType: _ignored, ...iPhone15 } = devices['iPhone 15'];
const REMOTE = process.env.E2E_WEBKIT_WS;
base.use({ ...iPhone15, browserName: 'webkit' });
/*
 * In-game checks need the map loop running. Local headless WebKit on a Mac with no display
 * attached has no display link and stalls once the canvas map runs (an emulation artifact, not
 * a game bug). So the in-game page comes from WebKit when E2E_WEBKIT_WS points at a real one,
 * e.g. the Linux image `mcr.microsoft.com/playwright` running
 * `npx playwright@<ver> run-server --port 3000` (loopback is exposed so it reaches the local
 * preview), and otherwise from Chromium with the iPhone 15 mobile emulation (same viewport,
 * DPR, touch and UA).
 */
const test = base.extend<{ gamePage: Page }>({
  gamePage: async ({ baseURL }, use) => {
    const browser = REMOTE ? await webkit.connect(REMOTE, { exposeNetwork: '<loopback>' }) : await chromium.launch();
    const ctx = await browser.newContext({ ...iPhone15, baseURL });
    const page = await ctx.newPage();
    await use(page);
    await ctx.close();
    await browser.close();
  },
});
const ENGINE = REMOTE ? 'WebKit' : 'Chromium mobile';

type W = Window & { __epochGame: any; __epochApp: any; __epochTutorial?: boolean };

async function prepare(page: Page, opts: { tutorial?: boolean } = {}) {
  await page.addInitScript((tutorial) => {
    const w = window as unknown as W;
    if (tutorial) w.__epochTutorial = true;
    // Audio: no media session in headless WebKit (an AudioContext wedges the page there).
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
    const node = (): unknown =>
      new Proxy({} as Record<string | symbol, unknown>, {
        get(t, k) {
          if (k in t) return t[k];
          if (k === 'connect') return (n: unknown) => n ?? node();
          if (typeof k === 'string' && /^(gain|frequency|Q|detune|pan|delayTime|playbackRate|threshold|ratio|knee|attack|release|offset)$/.test(k)) return (t[k] = param());
          if (k === 'buffer' || k === 'onended') return null;
          return () => {};
        },
        set(t, k, v) {
          t[k] = v;
          return true;
        },
      });
    class FakeAudioContext {
      state = 'running';
      currentTime = 0;
      sampleRate = 44100;
      destination = node();
      constructor() {
        return new Proxy(this, {
          get(t, k) {
            if (k in t) return (t as unknown as Record<string | symbol, unknown>)[k];
            if (k === 'createBuffer') return () => ({ getChannelData: () => new Float32Array(1), duration: 0 });
            if (k === 'decodeAudioData') return () => Promise.resolve({ duration: 0 });
            if (typeof k === 'string' && k.startsWith('create')) return () => node();
            return undefined;
          },
        });
      }
      resume() {
        return Promise.resolve();
      }
      suspend() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
    }
    (window as unknown as Record<string, unknown>).AudioContext = FakeAudioContext;
    (window as unknown as Record<string, unknown>).webkitAudioContext = FakeAudioContext;
    HTMLMediaElement.prototype.play = function () {
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.load = function () {};
    (window as unknown as { Audio: unknown }).Audio = function FakeAudio(this: unknown, src?: string) {
      const t = new EventTarget() as EventTarget & Record<string, unknown>;
      Object.assign(t, {
        src: src ?? '',
        paused: true,
        ended: false,
        volume: 1,
        loop: false,
        muted: false,
        currentTime: 0,
        preload: 'none',
        play() {
          (t as { paused: boolean }).paused = false;
          return Promise.resolve();
        },
        pause() {
          (t as { paused: boolean }).paused = true;
        },
        load() {},
      });
      return t;
    };
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
  }, !!opts.tutorial);
}

/** Tap without waiting for animation-frame "stable" checks (headless WebKit may have no display link). */
const tap = (page: Page, id: string) => page.getByTestId(id).click({ force: true });

async function docScroll(page: Page) {
  return page.evaluate(() => {
    const se = document.scrollingElement!;
    window.scrollTo(0, 400);
    se.scrollTop = 400;
    return { top: se.scrollTop, winY: window.scrollY, sh: se.scrollHeight, vh: innerHeight };
  });
}

async function newGame(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
  await tap(page, 'btn-new');
  await expect(page.getByTestId('newgame-screen')).toBeVisible();
  await page.evaluate(() => ((document.querySelector('details.advanced-seed') as HTMLDetailsElement).open = true));
  await page.getByTestId('input-seed').fill('42');
  await tap(page, 'btn-start');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

/** Found the capital (and a second city) with research and production already chosen. */
async function twoCities(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const pid = g.config.playerCivId;
    const civ = g.civs[pid];
    civ.researching = civ.researching || 'alphabet';
    const s = g.units.find((u: any) => u.civId === pid && u.typeId === 'settler');
    g.foundCity(s);
    const c0 = g.cities.find((c: any) => c.civId === pid);
    const u = g.units.find((x: any) => x.civId === pid && x.typeId !== 'settler');
    outer: for (let d = 3; d < 8; d++)
      for (const [dx, dy] of [[d, 0], [0, d], [-d, 0], [0, -d], [d, d], [-d, -d]]) {
        const x = c0.x + dx;
        const y = c0.y + dy;
        const t = g.map.tiles[y]?.[x];
        if (!t || t.terrain === 'ocean' || g.cityAt(x, y)) continue;
        const typ = u.typeId;
        Object.assign(u, { typeId: 'settler', x, y, movesLeft: 3 });
        if (g.foundCity(u)) break outer;
        u.typeId = typ;
      }
    for (const c of g.cities) if (c.civId === pid) c.production = 'warrior';
    w.__epochApp.updateHUD();
  });
}

test.describe('iOS Safari (WebKit iPhone 15): before play', () => {
  test('New Game: Cancel / Start stay fully in view, top and bottom, all sections open', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    await tap(page, 'btn-new');
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    const inView = () =>
      page.evaluate(() =>
        ['btn-back', 'btn-start'].map((id) => {
          const el = document.querySelector(`[data-testid="${id}"]`)!;
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { id, top: r.top, bottom: r.bottom, vh: innerHeight, onTop: !!hit && (hit === el || el.contains(hit)) };
        })
      );
    for (const where of ['top', 'bottom', 'expanded']) {
      await page.evaluate((w) => {
        if (w === 'expanded') document.querySelectorAll('[data-testid="newgame-screen"] details').forEach((d) => ((d as HTMLDetailsElement).open = true));
        const s = document.querySelector('.ng2') as HTMLElement;
        s.scrollTop = w === 'top' ? 0 : s.scrollHeight;
      }, where);
      for (const b of await inView()) {
        expect(b.top, `${b.id} (${where})`).toBeGreaterThanOrEqual(0);
        // Clear of the bottom edge by the dock floor (Safari's toolbar sits right below).
        expect(b.bottom, `${b.id} (${where})`).toBeLessThanOrEqual(b.vh - 12);
        expect(b.onTop, `${b.id} not covered (${where})`).toBe(true);
      }
    }
  });

  test('no document overscroll: the page never scrolls, only inner lists do', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    await expect(page.getByTestId('title-screen')).toBeVisible({ timeout: 30_000 });
    const css = await page.evaluate(() => ({
      html: getComputedStyle(document.documentElement).overscrollBehaviorY,
      body: getComputedStyle(document.body).overscrollBehaviorY,
      app: getComputedStyle(document.getElementById('app')!).position,
    }));
    expect(css).toEqual({ html: 'none', body: 'none', app: 'fixed' });
    const check = async (label: string) => {
      const s = await docScroll(page);
      expect(s.top, `${label}: scrollTop`).toBe(0);
      expect(s.winY, `${label}: scrollY`).toBe(0);
      expect(s.sh, `${label}: document taller than the viewport`).toBeLessThanOrEqual(s.vh);
    };
    await check('title');
    await tap(page, 'btn-new');
    await expect(page.getByTestId('newgame-screen')).toBeVisible();
    await check('new game');
    // The New Game form is an inner scroller that stops at its edges.
    const inner = await page.evaluate(() => {
      const s = document.querySelector('.ng2') as HTMLElement;
      s.scrollTop = 99999;
      return { scrolled: s.scrollTop > 0, ob: getComputedStyle(s).overscrollBehaviorY };
    });
    expect(inner).toEqual({ scrolled: true, ob: 'none' });
  });
});

test.describe(`iOS phone in play (${ENGINE} iPhone 15)`, () => {
  test('city sheet: the Change / Buy dock and its note clear the bottom edge', async ({ gamePage: page }) => {
    await prepare(page);
    await newGame(page);
    await twoCities(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.cityTab = 'citizens';
      w.__epochApp.openCityById(g.cities.find((c: any) => c.civId === g.config.playerCivId).id);
    });
    await expect(page.getByTestId('city-modal')).toBeVisible();
    // The sheet slides up 24px on open; measure once it has settled.
    await expect
      .poll(() => page.evaluate(() => Math.round(document.querySelector('[data-testid="city-actions"]')!.getBoundingClientRect().bottom - innerHeight)), { timeout: 5000 })
      .toBeLessThanOrEqual(0);
    const m = await page.evaluate(() => {
      const dock = document.querySelector('[data-testid="city-actions"]') as HTMLElement;
      const r = dock.getBoundingClientRect();
      const btns = [...dock.querySelectorAll('button')].map((b) => b.getBoundingClientRect().bottom);
      const why = dock.querySelector('.city-actions-why')?.getBoundingClientRect();
      return { dockBottom: r.bottom, pad: parseFloat(getComputedStyle(dock).paddingBottom), btns, why: why && why.height ? why.bottom : null, vh: innerHeight };
    });
    expect(m.dockBottom).toBeLessThanOrEqual(m.vh + 0.5);
    expect(m.pad).toBeGreaterThanOrEqual(16);
    for (const b of m.btns) expect(b).toBeLessThanOrEqual(m.vh - 16);
    if (m.why !== null) expect(m.why).toBeLessThanOrEqual(m.vh - 12);
    // No empty band between the header and the land well.
    const gap = await page.evaluate(() => {
      const head = document.querySelector('[data-testid="city-modal"] .city-head')!.getBoundingClientRect();
      const land = document.querySelector('[data-testid="citygrid"]')!.getBoundingClientRect();
      return land.top - head.bottom;
    });
    expect(gap).toBeLessThanOrEqual(2);
  });

  test('no document overscroll in play or on a sheet', async ({ gamePage: page }) => {
    await prepare(page);
    const check = async (label: string) => {
      const s = await docScroll(page);
      expect(s.top, `${label}: scrollTop`).toBe(0);
      expect(s.winY, `${label}: scrollY`).toBe(0);
      expect(s.sh, `${label}: document taller than the viewport`).toBeLessThanOrEqual(s.vh);
    };
    await newGame(page);
    await check('play');
    await twoCities(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      w.__epochApp.openCityById(g.cities.find((c: any) => c.civId === g.config.playerCivId).id);
    });
    await expect(page.getByTestId('city-modal')).toBeVisible();
    await check('city sheet');
  });

  test('world map: toggles on its button, closes on X, Esc and a tap outside; card stays intact', async ({ gamePage: page }) => {
    await prepare(page);
    await newGame(page);
    await twoCities(page);
    // A city selected: the bottom card shows the city line and Open City.
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      g.selectedUnitId = null;
      g.selectedCityId = c.id;
      w.__epochApp.renderActionBar();
      w.__epochApp.updateHUD();
    });
    const isOpen = () => page.evaluate(() => document.querySelector('#game')!.classList.contains('minimap-open'));
    const card = page.getByTestId('hud-unit-card');
    const w0 = (await card.boundingBox())!.width;

    await tap(page, 'btn-minimap-toggle');
    expect(await isOpen()).toBe(true);
    await expect(page.getByTestId('minimap')).toBeVisible();
    // The card keeps its width and its lines (was squeezed to ~60px, one word per line).
    const w1 = (await card.boundingBox())!.width;
    expect(w1).toBeGreaterThanOrEqual(w0 - 1);
    const layout = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="hud-unit-card"]')!;
      const btns = [...c.querySelectorAll('button')].filter((b) => (b as HTMLElement).offsetParent);
      return {
        truncated: btns.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent?.trim()),
        width: c.getBoundingClientRect().width,
      };
    });
    expect(layout.truncated).toEqual([]);
    expect(layout.width).toBeGreaterThanOrEqual(300);
    // The map card and its close control are on screen, the close is a full touch target.
    const x = page.getByTestId('btn-minimap-collapse');
    await expect(x).toBeVisible();
    const xb = (await x.boundingBox())!;
    expect(Math.min(xb.width, xb.height)).toBeGreaterThanOrEqual(44);

    await tap(page, 'btn-minimap-toggle');
    expect(await isOpen(), 'second tap on the map button closes it').toBe(false);

    await tap(page, 'btn-minimap-toggle');
    await tap(page, 'btn-minimap-collapse');
    expect(await isOpen(), 'X closes it').toBe(false);

    await tap(page, 'btn-minimap-toggle');
    await page.keyboard.press('Escape');
    expect(await isOpen(), 'Esc closes it').toBe(false);

    await tap(page, 'btn-minimap-toggle');
    const cam0 = await page.evaluate(() => [(window as unknown as W).__epochGame.cameraX, (window as unknown as W).__epochGame.selectedCityId]);
    const mb = (await page.getByTestId('map-canvas').boundingBox())!;
    await page.mouse.click(mb.x + mb.width / 2, mb.y + mb.height * 0.55);
    expect(await isOpen(), 'a tap outside closes it').toBe(false);
    // ... and is not also read as a map order.
    const cam1 = await page.evaluate(() => [(window as unknown as W).__epochGame.cameraX, (window as unknown as W).__epochGame.selectedCityId]);
    expect(cam1).toEqual(cam0);

    // The viewport outline sits inside the minimap (no stray edge lines).
    await tap(page, 'btn-minimap-toggle');
    await expect
      .poll(() => page.evaluate(() => (window as unknown as W).__epochApp.renderer.lastMinimapRects.length), { timeout: 5000 })
      .toBeGreaterThan(0);
    const rect = await page.evaluate(() => {
      const r = (window as unknown as W).__epochApp.renderer.lastMinimapRects[0];
      const c = document.querySelector('#minimap') as HTMLCanvasElement;
      return { ...r, cw: c.width, ch: c.height };
    });
    expect(rect.w).toBeLessThan(rect.cw);
    expect(rect.h).toBeLessThan(rect.ch);
  });

  test('Turn off tutorial silences cards, tips and the controls strip for good; Options brings them back', async ({ gamePage: page }) => {
    await prepare(page, { tutorial: true });
    await newGame(page);
    const help = () =>
      page.evaluate(() => ({
        card: !!document.querySelector('[data-testid="tutorial-card"]:not(.is-leaving)'),
        mark: !!document.querySelector('[data-testid="coach-mark"]:not(.hidden)'),
        strip: (() => {
          const s = document.querySelector('[data-testid="coach-strip"]') as HTMLElement | null;
          return !!s && !s.hidden && s.getBoundingClientRect().height > 0;
        })(),
      }));
    await twoCities(page);
    await expect(page.getByTestId('tutorial-card')).toBeVisible({ timeout: 10_000 });
    await tap(page, 'tutorial-off');
    await expect.poll(help).toEqual({ card: false, mark: false, strip: false });

    // Several turns: nothing comes back (growth, new units, research would all teach).
    for (let i = 0; i < 4; i++) {
      const t0 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
      await page.evaluate(() => {
        const w = window as unknown as W;
        const g = w.__epochGame;
        const pid = g.config.playerCivId;
        for (const u of g.units) if (u.civId === pid) u.fortified = true;
        const c = g.cities.find((x: any) => x.civId === pid);
        if (c) c.size = Math.max(c.size, 2 + (g.turn % 3));
        w.__epochApp.hideOverlay?.();
        w.__epochApp.updateHUD();
      });
      for (let k = 0; k < 10; k++) {
        if ((await page.evaluate(() => (window as unknown as W).__epochGame.turn)) > t0) break;
        await page.evaluate(() => (window as unknown as W).__epochApp.hideOverlay?.());
        await tap(page, 'btn-endturn');
        await page.waitForTimeout(250);
      }
      await page.waitForTimeout(400);
      await page.evaluate(() => (window as unknown as W).__epochApp.updateHUD());
      await page.waitForTimeout(300);
      expect(await help(), `turn ${t0 + 1}`).toEqual({ card: false, mark: false, strip: false });
    }

    // A fresh game after a reload remembers it.
    await newGame(page);
    await page.waitForTimeout(500);
    expect(await help()).toEqual({ card: false, mark: false, strip: false });

    // Options: one switch, and both rows agree.
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    await expect(page.getByTestId('opt-tips')).toHaveText('Off');
    await expect(page.getByTestId('opt-tutorial')).toHaveText('Off');
    await tap(page, 'opt-tips');
    await expect(page.getByTestId('opt-tips')).toHaveText('On');
    await expect(page.getByTestId('opt-tutorial')).toHaveText('On');
    const prefs = await page.evaluate(() => ({
      tutorial: JSON.parse(localStorage.getItem('epoch-ii-options2') ?? '{}').tutorial,
      tipsOff: JSON.parse(localStorage.getItem('epoch-ii-tips') ?? '{}').off,
      coach: localStorage.getItem('epoch-ii-coach-dismissed'),
    }));
    expect(prefs).toEqual({ tutorial: true, tipsOff: false, coach: null });
    // The strip steps aside while a window is open; it is back once Options closes.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('overlay')).toBeHidden();
    await expect(page.getByTestId('coach-strip')).toBeVisible();
  });
});
