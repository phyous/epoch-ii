import { test, expect, type Page } from '@playwright/test';

/**
 * HUD top bar / minimap / form fields / cheat panel batch:
 * HUD-TOPBAR-OVERFLOW-1280 — the desktop top bar measures itself (App.fitHudTop) and steps
 *   through compaction levels, so worst-case chips (longest civ name, 5-digit gold with a
 *   4-digit deficit, long research, huge mood counts, space chip) never overlap the nav.
 * MINIMAP-WRAP-SEAM — on round worlds the minimap is rotated to keep the camera near the
 *   middle; the view outline is drawn once (it used to draw twice at ±width and cross into
 *   an X) and clicks still land on the right tile.
 * FORM-FIELD-IMPORT-INPUT-NO-NAME — on-demand file pickers carry an id and a name.
 * CHEAT-CREATE-UNIT-FORM-RESETS — cheat panel choices survive the re-render after an action.
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function prime(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
}

async function boot(page: Page): Promise<void> {
  await prime(page);
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

/** New Small (round) world, Prince, playing `civId`. */
async function startSmall(page: Page, civId: number): Promise<void> {
  await boot(page);
  await page.evaluate((civId) => (window as unknown as W).__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: civId, seed: 7 }), civId);
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(400);
}

async function enableCheats(page: Page): Promise<void> {
  if (await page.evaluate(() => (window as unknown as W).__epochGame.config.cheated)) return;
  await page.getByTestId('btn-menu').click();
  await page.waitForTimeout(200);
  await page.getByTestId('menu-cheatmode').click();
  await page.getByTestId('cheat-confirm-yes').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__epochGame.config.cheated)).toBe(true);
  await page.evaluate(() => {
    document.querySelectorAll('.confirm-layer').forEach((e) => e.remove());
    const a = (window as unknown as W).__epochApp;
    a.hideOverlay();
    a.screen = 'playing';
  });
}

async function menu(page: Page, id: string): Promise<void> {
  await page.getByTestId('btn-menu').click();
  await page.waitForTimeout(150);
  await page.getByTestId(`menu-${id}`).click();
}

const nextFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

// ---------------------------------------------------------------------------------------
test.describe('HUD-TOPBAR-OVERFLOW-1280', () => {
  /** Worst-case HUD: longest civ name and leader line, 5-digit gold, −9999/turn, the longest
   *  advance, 4-digit mood counts and a rival space ship chip. */
  const stuff = (page: Page) =>
    page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      g.playerCiv.gold = 99999;
      g.playerCiv.researching = 'genetic_engineering';
      (window as unknown as W).__epochApp.updateHUD();
      const q = (s: string) => document.querySelector(s) as HTMLElement;
      q('[data-testid="hud-gold-net"]').textContent = '-9999';
      q('[data-testid="hud-year"]').textContent = '3999 BC';
      q('[data-testid="hud-turn"]').textContent = 'Turn 999';
      q('.hud-civ-sub').textContent = 'Genghis Khan · Fundamentalism';
      q('[data-testid="hud-mood"]').querySelectorAll('.hud-num').forEach((n) => (n.textContent = '9999'));
      const s = q('[data-testid="hud-space"]');
      s.classList.remove('hidden');
      s.classList.add('hud-stat-well');
      s.innerHTML = '<span class="hud-space-who">Carthaginians</span> <strong class="hud-space-eta">99t</strong><span class="hud-space-more">+6</span>';
    });

  type Box = { id: string; l: number; r: number; t: number; b: number };
  const layout = (page: Page) =>
    page.evaluate(() => {
      const top = document.querySelector('.hud-top') as HTMLElement;
      const sel = '[data-testid="btn-menu"], [data-testid="hud-civ"], .hud-stats > .hud-stat-well, .hud-actions > .hud-nav-btn';
      const boxes: Box[] = [...top.querySelectorAll(sel)]
        .filter((e) => (e as HTMLElement).getClientRects().length > 0 && getComputedStyle(e).display !== 'none')
        .map((e) => {
          const r = e.getBoundingClientRect();
          return { id: (e as HTMLElement).dataset.testid || e.className, l: r.left, r: r.right, t: r.top, b: r.bottom };
        });
      // Text that ran out of its own chip (not counting the research name, which ellipsizes).
      const spill = [...top.querySelectorAll('.hud-stats > .hud-stat-well, .hud-civ')]
        .filter((e) => getComputedStyle(e).display !== 'none' && (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1)
        .map((e) => (e as HTMLElement).dataset.testid || e.className);
      const over = (el: Element | null) => !!el && (el as HTMLElement).scrollWidth > (el as HTMLElement).clientWidth + 1;
      return {
        boxes,
        spill,
        fit: Number(top.dataset.fit ?? '0'),
        overflow: over(top) || over(top.querySelector('.hud-stats')) || over(top.querySelector('.hud-actions')),
        width: innerWidth,
      };
    });
  const overlaps = (boxes: Box[]) => {
    const out: string[] = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) out.push(`${a.id} × ${b.id}`);
      }
    return out;
  };

  test('worst-case chips never overlap the nav or each other at 1024–1920', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await startSmall(page, 20); // Carthaginians: the longest civ name
    const fits: Record<number, number> = {};
    for (const w of [1024, 1280, 1366, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 800 });
      await nextFrames(page);
      await stuff(page);
      await nextFrames(page);
      await nextFrames(page);
      const l = await layout(page);
      fits[w] = l.fit;
      expect(overlaps(l.boxes), `overlaps at ${w}`).toEqual([]);
      expect(l.boxes.filter((b) => b.l < -0.5 || b.r > w + 0.5).map((b) => b.id), `off-screen at ${w}`).toEqual([]);
      expect(l.overflow, `overflow at ${w}`).toBe(false);
      expect(l.spill, `chip text spills at ${w}`).toEqual([]);
      // Fits without the last-resort clip of the chip row.
      expect(l.fit, `fit level at ${w}`).toBeLessThan(10);
      // Every nav button still names itself when its label is hidden.
      for (const id of ['btn-tech', 'btn-diplo', 'btn-gov', 'btn-advisors', 'btn-pedia']) {
        const nb = page.getByTestId(id);
        await expect(nb).toBeVisible();
        expect(await nb.getAttribute('aria-label')).toBeTruthy();
        // The top bar's styled tooltip (installHudTips moves `title` to `data-tip`).
        expect((await nb.getAttribute('title')) || (await nb.getAttribute('data-tip'))).toBeTruthy();
      }
      if (w === 1280) {
        // Icon-only nav: hovering still names the button.
        await expect(page.getByTestId('btn-tech').locator('.hud-btn-label')).toBeHidden();
        await page.getByTestId('btn-tech').hover();
        await expect(page.getByTestId('hud-tip')).toBeVisible();
        await expect(page.getByTestId('hud-tip')).toContainText('Science');
        await page.mouse.move(640, 500);
      }
    }
    // 1920 keeps the full labels; 1280 has to compact.
    expect(fits[1920]).toBe(0);
    expect(fits[1280]).toBeGreaterThan(0);
    await expect(page.getByTestId('btn-tech').locator('.hud-btn-label')).toBeVisible();
    // Normal content at 1280 (Babylonians early game, QA's repro) keeps the nav labels.
    await page.setViewportSize({ width: 1280, height: 800 });
    await startSmall(page, 6);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      g.playerCiv.gold = 14;
      g.playerCiv.researching = 'bronze_working';
      (window as unknown as W).__epochApp.updateHUD();
    });
    await nextFrames(page);
    await nextFrames(page);
    const l = await layout(page);
    expect(overlaps(l.boxes)).toEqual([]);
    expect(l.overflow).toBe(false);
    await expect(page.getByTestId('btn-pedia').locator('.hud-btn-label')).toBeVisible();
    await expect(page.getByTestId('hud-civ').locator('.hud-civ-name')).toHaveText('Babylonians');
  });

  test('chips growing at a fixed width re-fit the bar without a resize', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await startSmall(page, 6);
    await nextFrames(page);
    const before = (await layout(page)).fit;
    await stuff(page);
    await nextFrames(page);
    await nextFrames(page);
    const l = await layout(page);
    expect(l.fit).toBeGreaterThan(before);
    expect(overlaps(l.boxes)).toEqual([]);
    expect(l.overflow).toBe(false);
  });

  test('phone layout (390x844) is untouched by the fit levels', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await startSmall(page, 20);
    await stuff(page);
    await nextFrames(page);
    await nextFrames(page);
    const r = await page.evaluate(() => {
      const top = document.querySelector('.hud-top') as HTMLElement;
      return { fit: top.dataset.fit, classes: [...top.classList].filter((c) => c.startsWith('fit-')) };
    });
    expect(r.fit).toBe('0');
    expect(r.classes).toEqual([]);
    // The drawer still holds the labelled nav.
    await page.getByTestId('btn-menu').click();
    await expect(page.getByTestId('btn-tech').locator('.hud-btn-label')).toBeVisible();
    await ctx.close();
  });
});

// ---------------------------------------------------------------------------------------
test.describe('MINIMAP-WRAP-SEAM', () => {
  const state = (page: Page) =>
    page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      const g = (window as unknown as W).__epochGame;
      const cv = document.querySelector('[data-testid="minimap"]') as HTMLCanvasElement;
      return { rects: a.renderer.lastMinimapRects as { x: number; y: number; w: number; h: number }[], off: (a.renderer.minimapOffsetX ?? 0) as number, cw: cv.width, W: g.map.width, camX: g.cameraX as number };
    });
  const renderAt = async (page: Page, camX: number, zoom: number) => {
    await page.evaluate(
      ([camX, zoom]) => {
        const g = (window as unknown as W).__epochGame;
        const a = (window as unknown as W).__epochApp;
        g.cameraX = camX;
        g.zoom = zoom;
        a.lastMiniAt = -Infinity;
        a.miniDirty = true;
        a.requestRender();
      },
      [camX, zoom]
    );
    await nextFrames(page);
    await nextFrames(page);
  };

  test('camera on the seam: one outline inside the minimap, picture centred on the camera; clicks hit the right tile', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await startSmall(page, 0);
    const W0 = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      for (const row of g.map.tiles) for (const t of row) t.explored[g.config.playerCivId] = true;
      return { wrap: g.map.wrap as boolean, W: g.map.width as number };
    });
    expect(W0.wrap).toBe(true);
    await expect(page.getByTestId('minimap')).toBeVisible();
    // Pan right across the seam (W-3 … 0 … 3) at a zoom where the view is narrower than the world.
    for (let x = W0.W - 3; x <= W0.W + 3; x += 0.5) {
      await renderAt(page, x % W0.W, 2);
      const s = await state(page);
      expect(s.rects.length, `outline copies at camX=${x % W0.W}`).toBe(1);
      const r = s.rects[0]!;
      expect(r.x, `outline left at camX=${x % W0.W}`).toBeGreaterThanOrEqual(-1);
      expect(r.x + r.w, `outline right at camX=${x % W0.W}`).toBeLessThanOrEqual(s.cw + 1);
      // The camera's column is drawn in the middle half of the minimap.
      const col = (((s.camX - s.off) % s.W) + s.W) % s.W;
      expect(col / s.W).toBeGreaterThan(0.2);
      expect(col / s.W).toBeLessThan(0.8);
    }
    // The player's start is drawn in one piece (not split across both edges).
    const start = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.civId === g.config.playerCivId);
      return { x: u.x as number, y: u.y as number };
    });
    await renderAt(page, start.x + 0.5, 1.4);
    let s = await state(page);
    const startCol = (((start.x - s.off) % s.W) + s.W) % s.W;
    expect(startCol).toBeGreaterThan(2);
    expect(startCol).toBeLessThan(s.W - 3);
    // Clicking a drawn tile centres the camera on that tile, rotation and all.
    await renderAt(page, 0.2, 2);
    s = await state(page);
    const box = (await page.getByTestId('minimap').boundingBox())!;
    const H = await page.evaluate(() => (window as unknown as W).__epochGame.map.height as number);
    for (const [tx, ty] of [
      [start.x, start.y],
      [(start.x + Math.round(s.W / 2)) % s.W, Math.floor(H / 3)],
      [0, Math.floor(H / 2)],
      [s.W - 1, Math.floor(H / 2)],
    ] as [number, number][]) {
      s = await state(page);
      const col = (((tx - s.off) % s.W) + s.W) % s.W;
      await page.mouse.click(box.x + ((col + 0.5) / s.W) * box.width, box.y + ((ty + 0.5) / H) * box.height);
      await nextFrames(page);
      const cam = await page.evaluate(() => ({ x: (window as unknown as W).__epochGame.cameraX as number, y: (window as unknown as W).__epochGame.cameraY as number }));
      const dx = Math.abs(((cam.x - (tx + 0.5) + s.W * 1.5) % s.W) - s.W / 2);
      expect(dx, `camera column for tile ${tx}`).toBeLessThan(0.75);
      expect(Math.abs(cam.y - (ty + 0.5)), `camera row for tile ${ty}`).toBeLessThan(0.75);
    }
  });

  test('flat maps keep an unrotated minimap', async ({ page }) => {
    await boot(page);
    const wrap = await page.evaluate(() => (window as unknown as W).__epochGame.map.wrap);
    expect(wrap).toBe(false);
    await renderAt(page, 3, 1);
    const s = await state(page);
    expect(s.off).toBe(0);
    expect(s.rects.length).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------
test.describe('FORM-FIELD-IMPORT-INPUT-NO-NAME', () => {
  const pickerOf = async (page: Page, open: () => Promise<void>) => {
    const chooserP = page.waitForEvent('filechooser');
    await open();
    const chooser = await chooserP;
    return chooser.element().evaluate((e) => ({
      id: (e as HTMLInputElement).id,
      name: (e as HTMLInputElement).getAttribute('name'),
      testid: (e as HTMLElement).dataset.testid,
      type: (e as HTMLInputElement).type,
    }));
  };
  const noIdName = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('input, select, textarea')]
        // aria-label alone does not satisfy Chrome's form-field check: id or name only.
        .filter((e) => !e.id && !e.getAttribute('name'))
        .map((e) => (e as HTMLElement).dataset.testid || e.outerHTML.slice(0, 80))
    );

  test('the save-import and premade-world pickers have an id and a name, and do not pile up', async ({ page }) => {
    await prime(page);
    await page.goto('/');
    await page.getByTestId('btn-premade').waitFor({ timeout: 30_000 });
    const world = await pickerOf(page, () => page.getByTestId('btn-premade').click());
    expect(world).toEqual({ id: 'world-file-input', name: 'world-file-input', testid: 'world-file-input', type: 'file' });
    expect(await noIdName(page)).toEqual([]);
    // A cancelled picker is replaced, not duplicated.
    await pickerOf(page, () => page.getByTestId('btn-premade').click());
    expect(await page.locator('#world-file-input').count()).toBeLessThanOrEqual(1);

    await page.goto('/?scenario=tiny');
    await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
    // Game ▸ Saves ▸ Import from file…
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    const imp = await pickerOf(page, () => page.getByTestId('import-save').click());
    expect(imp).toEqual({ id: 'import-file-input', name: 'import-file-input', testid: 'import-file-input', type: 'file' });
    expect(await noIdName(page)).toEqual([]);
    // Menu ▸ Import Save File… (same picker; still unique).
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.hideOverlay();
      a.screen = 'playing';
    });
    const imp2 = await pickerOf(page, () => menu(page, 'import'));
    expect(imp2.id).toBe('import-file-input');
    expect(imp2.name).toBe('import-file-input');
    expect(await page.locator('#import-file-input').count()).toBe(1);
    expect(await noIdName(page)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------
test.describe('CHEAT-CREATE-UNIT-FORM-RESETS', () => {
  test('Create unit at cursor keeps type, owner and Veteran between Creates', async ({ page }) => {
    await boot(page);
    await enableCheats(page);
    await menu(page, 'cheat-unit');
    await expect(page.getByTestId('cheat-modal')).toBeVisible();
    const cur = await page.getByTestId('cheat-cursor').textContent();
    const [cx, cy] = (cur ?? '').replace(/[()\s]/g, '').split(',').map(Number) as [number, number];
    const pid = await page.evaluate(() => (window as unknown as W).__epochGame.config.playerCivId as number);
    const before = await page.evaluate(([x, y]) => (window as unknown as W).__epochGame.units.filter((u: any) => u.x === x && u.y === y).map((u: any) => u.id), [cx, cy]);
    await page.getByTestId('cheat-unit-type').selectOption('catapult');
    await page.getByTestId('cheat-unit-vet').check();
    await page.getByTestId('cheat-unit').click();
    // The panel re-rendered: the form still says Catapult, our civ, Veteran.
    await expect(page.getByTestId('cheat-unit-type')).toHaveValue('catapult');
    await expect(page.getByTestId('cheat-unit-civ')).toHaveValue(String(pid));
    await expect(page.getByTestId('cheat-unit-vet')).toBeChecked();
    await page.getByTestId('cheat-unit').click();
    const made = await page.evaluate(
      ([x, y, before]) =>
        (window as unknown as W).__epochGame.units
          .filter((u: any) => u.x === x && u.y === y && !(before as number[]).includes(u.id))
          .map((u: any) => ({ type: u.typeId, vet: u.veteran > 0, civ: u.civId })),
      [cx, cy, before] as const
    );
    expect(made).toEqual([
      { type: 'catapult', vet: true, civ: pid },
      { type: 'catapult', vet: true, civ: pid },
    ]);
    // Closing and reopening the panel keeps the last choice too.
    await page.getByTestId('cheat-done').click();
    await menu(page, 'cheat-unit');
    await expect(page.getByTestId('cheat-unit-type')).toHaveValue('catapult');
    await expect(page.getByTestId('cheat-unit-vet')).toBeChecked();
    await page.getByTestId('cheat-unit-vet').uncheck();
    await page.getByTestId('cheat-unit').click();
    await expect(page.getByTestId('cheat-unit-vet')).not.toBeChecked();
  });

  test('the other cheat sections keep their choices after an action', async ({ page }) => {
    await boot(page);
    await enableCheats(page);
    await menu(page, 'cheat-panel');
    await expect(page.getByTestId('cheat-modal')).toBeVisible();
    // Treasury: civ and amount.
    await page.getByTestId('cheat-gold-civ').selectOption('1');
    await page.getByTestId('cheat-gold-amt').fill('2500');
    await page.getByTestId('cheat-gold').click();
    await expect(page.getByTestId('cheat-gold-civ')).toHaveValue('1');
    await expect(page.getByTestId('cheat-gold-amt')).toHaveValue('2500');
    // Force government: civ and government.
    await page.getByTestId('cheat-gov-civ').selectOption('1');
    const gov = await page.getByTestId('cheat-gov-id').evaluate((e) => [...(e as HTMLSelectElement).options].slice(-1)[0]!.value);
    await page.getByTestId('cheat-gov-id').selectOption(gov);
    await page.getByTestId('cheat-gov').click();
    await expect(page.getByTestId('cheat-gov-civ')).toHaveValue('1');
    await expect(page.getByTestId('cheat-gov-id')).toHaveValue(gov);
    expect(await page.evaluate(() => (window as unknown as W).__epochGame.civs[1].government)).toBe(gov);
    // Advances: the picked advance stays picked after Remove (ready to Give back).
    const known = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.techs[0] as string);
    await page.getByTestId('cheat-tech-id').selectOption(known);
    await page.getByTestId('cheat-tech-remove').click();
    await expect(page.getByTestId('cheat-tech-id')).toHaveValue(known);
    await page.getByTestId('cheat-tech').click();
    await expect(page.getByTestId('cheat-tech-id')).toHaveValue(known);
    expect(await page.evaluate((t) => (window as unknown as W).__epochGame.playerCiv.techs.includes(t), known)).toBe(true);
    // Earlier choices survived the later re-renders as well.
    await expect(page.getByTestId('cheat-gold-civ')).toHaveValue('1');
    await expect(page.getByTestId('cheat-gold-amt')).toHaveValue('2500');
  });
});
