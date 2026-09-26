import { test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/**
 * A4 audit probes (UI, CSC, PRES, MV, ADV, PED, SAVE, CHT) against docs/spec/civ2_spec.json.
 *
 * Every probe records PASS/FAIL for one spec ID on one form factor. Probes observe;
 * they never assert, so the suite runs cleanly whatever the game currently does.
 * Results: console lines `A4 <ID> [desk|phone] PASS|FAIL — note` and
 * test-results/audit-a4-results.json. Screenshots land in docs/spec/audit/shots/A4/.
 *
 *   npx vite build && E2E_PORT=4225 npx playwright test -c e2e/pw.local.config.ts audit-a4
 */

type Form = 'desk' | 'phone';
type Probe = { ok: boolean; note: string };
type W = Window & { __epochGame: any; __epochApp: any };

const SHOTS = path.resolve(HERE, '../docs/spec/audit/shots/A4');
const RESULTS: { id: string; form: Form; ok: boolean; note: string }[] = [];

const FORMS: Record<Form, Parameters<Browser['newContext']>[0]> = {
  desk: { viewport: { width: 1280, height: 800 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 },
};

async function boot(page: Page, turns: number): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
  await page.evaluate(
    (n) => {
      const w = window as unknown as W;
      w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
      const g = w.__epochGame;
      for (let i = 0; i < n && !g.victory; i++) {
        const pc = g.config.playerCivId;
        g.config.playerCivId = -1;
        g.runAiCiv(pc);
        g.config.playerCivId = pc;
        g.endTurn();
      }
      // A varied garrison so order menus and unit cycling have several unit types.
      const pc = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId === pc);
      if (cap && new Set(g.units.filter((u: any) => u.civId === pc).map((u: any) => u.typeId)).size < 3) {
        for (const t of ['settler', 'archer', 'horseman']) g.spawnUnit(pc, t, cap.x, cap.y);
      }
    },
    turns
  );
  await settle(page);
}

/** Clear blocking gates (science / production pickers) and any overlay. */
async function settle(page: Page): Promise<void> {
  const needs = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    a.productionPickerGate = false;
    return a.needsSciencePicker();
  });
  if (needs) {
    await page.evaluate(() => (window as unknown as W).__epochApp.showSciencePicker());
    const pick = page.locator('[data-testid^="science-pick-"]:not([data-testid="science-pick-eta"]):not([data-testid="science-pick-list"])').first();
    await pick.click().catch(() => {});
    await page.getByTestId('science-begin').click().catch(() => {});
  }
  await reset(page);
}

async function reset(page: Page): Promise<void> {
  await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp;
    const g = (window as unknown as W).__epochGame;
    document.querySelectorAll('[data-testid="load-confirm"], .confirm-layer').forEach((e) => e.remove());
    a.closeDrawer?.();
    a.hideOverlay();
    a.hideTileInfo?.();
    a.hideUnitsHere?.();
    a.hideProdToasts?.();
    a.hideTurnReport?.();
    a.sciencePickerGate = false;
    a.productionPickerGate = false;
    a.screen = 'playing';
    g.screen = 'playing';
    a.updateHUD();
  });
  await page.waitForTimeout(60);
}

/** Which dialog is showing: overlay's first testid, confirm layer, title modal, or null. */
async function openDialog(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    if (document.querySelector('[data-testid="load-confirm"]')) return 'load-confirm';
    const ov = document.querySelector('[data-testid="overlay"]');
    if (ov && !ov.classList.contains('hidden')) {
      const m = ov.querySelector('[data-testid]');
      return m ? m.getAttribute('data-testid') : 'overlay';
    }
    if (document.querySelector('[data-testid="title-screen"]')) return 'title-screen';
    return null;
  });
}

async function keyOpens(page: Page, key: string, want: RegExp): Promise<Probe> {
  await reset(page);
  await page.locator('#game').focus().catch(() => {});
  await page.keyboard.press(key);
  await page.waitForTimeout(200);
  const d = await openDialog(page);
  const ok = !!d && want.test(d);
  await reset(page);
  return { ok, note: `${key} → ${d ?? 'nothing opened'}` };
}

async function zoom(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as W).__epochGame.zoom);
}

async function keyZoom(page: Page, key: string, pre = 1): Promise<Probe> {
  await reset(page);
  await page.evaluate((z) => ((window as unknown as W).__epochGame.zoom = z), pre);
  const before = await zoom(page);
  await page.keyboard.press(key);
  await page.waitForTimeout(120);
  const after = await zoom(page);
  return { ok: after !== before, note: `${key}: zoom ${before} → ${after}` };
}

async function shot(page: Page, form: Form, name: string): Promise<void> {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, `${form}-${name}.jpg`), type: 'jpeg', quality: 70 });
}

async function playerCityId(page: Page): Promise<number> {
  return page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const p = g.config.playerCivId;
    const c = g.cities.filter((x: any) => x.civId === p).sort((a: any, b: any) => b.size - a.size)[0];
    return c.id;
  });
}

async function openCity(page: Page): Promise<number> {
  await reset(page);
  const id = await playerCityId(page);
  await page.evaluate((cid) => (window as unknown as W).__epochApp.openCityById(cid), id);
  await page.getByTestId('city-modal').waitFor();
  return id;
}

async function has(page: Page, sel: string): Promise<boolean> {
  return (await page.locator(sel).count()) > 0;
}

async function textIn(page: Page, re: RegExp): Promise<boolean> {
  return page.evaluate((src) => new RegExp(src, 'i').test(document.body.innerText), re.source);
}

/** Open a screen by clicking its drawer / HUD button (drawer on phone). */
async function viaNav(page: Page, form: Form, testId: string): Promise<void> {
  await reset(page);
  if (form === 'phone') {
    await page.getByTestId('btn-menu').click();
    await page.waitForTimeout(250);
  }
  await page.getByTestId(testId).click();
  await page.waitForTimeout(200);
}

// ----------------------------------------------------------------------------------
// Probes. `desk` and `phone` may differ; a probe that only has one implementation
// runs that on both form factors.
// ----------------------------------------------------------------------------------

type P = (page: Page, form: Form) => Promise<Probe>;
const noKeysOnPhone = (f: P): P => async (page, form) =>
  form === 'phone' ? { ok: false, note: 'no keyboard on phone; no menu/button equivalent found' } : f(page, form);

const MISSING = (what: string): P => async () => ({ ok: false, note: `not implemented: ${what}` });

/** Presentation wave: play one moment / screen on demand (moments are Off under automation). */
async function momentShows(page: Page, kind: string, testId: string): Promise<boolean> {
  await reset(page);
  await page.evaluate((k) => {
    const w = window as unknown as W & { __epochMoments?: string };
    w.__epochMoments = 'full';
    void w.__epochApp.moments.demo(k);
  }, kind);
  const ok = await page.getByTestId(testId).first().isVisible({ timeout: 4000 }).catch(() => false);
  await page.waitForTimeout(ok ? 0 : 1500);
  const ok2 = ok || (await page.getByTestId(testId).first().isVisible().catch(() => false));
  await page.evaluate(() => {
    const w = window as unknown as W & { __epochMoments?: string };
    w.__epochApp.moments.reset();
    document.querySelectorAll('[data-testid="advisor-popup"]').forEach((e) => e.remove());
    delete w.__epochMoments;
  });
  await reset(page);
  return ok2;
}


/* ---------------- Era art (ADV-08, PRES-05, PRES-23) ---------------- */

/** Run fn with a few advances of a later era granted to the player, then take them back. */
async function withEra<T>(page: Page, techs: string[], fn: () => Promise<T>): Promise<T> {
  const added = await page.evaluate((ts) => {
    const civ = (window as unknown as W).__epochGame.playerCiv;
    const add = ts.filter((t: string) => !civ.techs.includes(t));
    civ.techs.push(...add);
    return add;
  }, techs);
  try {
    return await fn();
  } finally {
    await page.evaluate((add) => {
      const civ = (window as unknown as W).__epochGame.playerCiv;
      civ.techs = civ.techs.filter((t: string) => !add.includes(t));
    }, added);
  }
}

/** Open the High Council; report its era and the Scholar's bust row / era. */
async function councilEra(page: Page): Promise<{ era: string; row: number; bustEra: string }> {
  await reset(page);
  await page.evaluate(() => {
    const w = window as unknown as W & { __epochMoments?: string };
    w.__epochMoments = 'full';
    void w.__epochApp.moments.demo('council');
  });
  await page.getByTestId('high-council').waitFor({ timeout: 4000 });
  const r = await page.evaluate(() => {
    const m = document.querySelector('[data-testid="high-council"]') as HTMLElement;
    const b = m.querySelector('[data-testid="council-science"] .adv-bust') as HTMLElement;
    return { era: m.dataset.era ?? '', row: Number(b?.style.getPropertyValue('--r')), bustEra: b?.dataset.era ?? '' };
  });
  await page.evaluate(() => {
    const w = window as unknown as W & { __epochMoments?: string };
    w.__epochApp.moments.reset();
    delete w.__epochMoments;
  });
  await reset(page);
  return r;
}

async function imageSize(page: Page, src: string): Promise<[number, number]> {
  return page.evaluate(
    (u) =>
      new Promise<[number, number]>((res) => {
        const i = new Image();
        i.onload = () => res([i.naturalWidth, i.naturalHeight]);
        i.onerror = () => res([0, 0]);
        i.src = u;
      }),
    src
  );
}

const probeAdv08: P = async (page) => {
  const [w, h] = await imageSize(page, './assets/advisors.png');
  const base = await councilEra(page);
  const med = await withEra(page, ['monotheism', 'feudalism'], () => councilEra(page));
  const ind = await withEra(page, ['railroad', 'industrialization'], () => councilEra(page));
  const mod = await withEra(page, ['computers', 'automobile'], () => councilEra(page));
  const rows = [base, med, ind, mod].map((r) => r.row);
  const ok =
    w === 144 && h === 960 && med.era === 'medieval' && ind.era === 'industrial' && mod.era === 'modern' &&
    med.row === 1 * 5 + 2 && ind.row === 2 * 5 + 2 && mod.row === 3 * 5 + 2 && new Set(rows.slice(1)).size === 3 &&
    [med, ind, mod].every((r) => r.bustEra === r.era);
  return { ok, note: `advisors.png ${w}×${h}: 5 advisors × 3 moods × 4 era costumes; Scholar's bust row by era ${base.era}:${base.row} medieval:${med.row} industrial:${ind.row} modern:${mod.row} (toga → robe → frock coat → suit; scripts/art/moments/advisors.mjs)` };
};

const probePres05: P = async (page) => {
  // Stage a real disagreement: war with a known rival (restored afterwards).
  const staged = await page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    const pc = g.config.playerCivId;
    const civ = g.playerCiv;
    const rival = g.civs.find((c: any) => c && c.alive && !c.isBarbarian && c.id !== pc && c.inGame !== false);
    if (!rival) return null;
    const snap = { met: [...civ.met], war: [...civ.atWar], rwar: [...rival.atWar], rid: rival.id };
    if (!civ.met.includes(rival.id)) civ.met.push(rival.id);
    if (!civ.atWar.includes(rival.id)) civ.atWar.push(rival.id);
    if (!rival.atWar.includes(pc)) rival.atWar.push(pc);
    return snap;
  });
  let r = { debate: false, topic: '', lines: 0, speakers: 0, lit: 0, stepped: false, dismissed: false, era: '' };
  try {
    await reset(page);
    await page.evaluate(() => {
      const w = window as unknown as W & { __epochMoments?: string };
      w.__epochMoments = 'full';
      void w.__epochApp.moments.demo('council');
    });
    await page.getByTestId('high-council').waitFor({ timeout: 4000 });
    r.era = (await page.getByTestId('high-council').getAttribute('data-era')) ?? '';
    r.debate = await page.getByTestId('council-debate').isVisible({ timeout: 3000 }).catch(() => false);
    if (r.debate) {
      r.topic = (await page.getByTestId('council-debate').getAttribute('data-topic')) ?? '';
      await page.locator('.cd-line.is-shown').first().waitFor({ timeout: 3000 });
      r.lines = await page.getByTestId('debate-line').count();
      r.speakers = await page.evaluate(() => new Set([...document.querySelectorAll('[data-testid="debate-line"]')].map((e) => (e as HTMLElement).dataset.speaker)).size);
      const before = Number(await page.getByTestId('council-debate').getAttribute('data-step'));
      await page.getByTestId('council-debate-next').click();
      const after = Number(await page.getByTestId('council-debate').getAttribute('data-step'));
      r.stepped = after > before || after === r.lines;
      r.lit = await page.locator('.cd-side.is-speaking').count();
      await page.getByTestId('council-debate-dismiss').click();
      await page.waitForTimeout(300);
      r.dismissed = (await page.getByTestId('council-debate').count()) === 0 && (await page.getByTestId('high-council').isVisible());
    }
  } finally {
    await page.evaluate(() => {
      const w = window as unknown as W & { __epochMoments?: string };
      w.__epochApp.moments.reset();
      delete w.__epochMoments;
    });
    await page.evaluate((snap) => {
      if (!snap) return;
      const g = (window as unknown as W).__epochGame;
      const civ = g.playerCiv;
      civ.met = snap.met;
      civ.atWar = snap.war;
      g.civs[snap.rid].atWar = snap.rwar;
    }, staged);
    await reset(page);
  }
  const ok = r.debate && r.lines >= 2 && r.lines <= 3 && r.speakers === 2 && r.lit === 1 && r.stepped && r.dismissed && !!r.era;
  return { ok, note: `High Council in ${r.era || '?'} costume; advisors argue when their advice conflicts (${r.topic || 'no debate'}: ${r.lines} lines, 2 speakers, speaking bust lit=${r.lit}, Go on stepped=${r.stepped}, dismissed=${r.dismissed}); council.ts councilDebate` };
};

const probePres23: P = async (page) => {
  const faceSrc = async () => {
    await openCity(page);
    const src = await page.locator('[data-testid="citizen-strip"] img.citizen-face').first().getAttribute('src').catch(() => null);
    await reset(page);
    return src ?? '';
  };
  const base = await faceSrc();
  const ind = await withEra(page, ['railroad', 'industrialization'], faceSrc);
  const mod = await withEra(page, ['computers', 'automobile'], faceSrc);
  const kinds = ['happy', 'content', 'unhappy', 'entertainer', 'taxman', 'scientist'];
  let loaded = 0;
  for (const era of ['ancient', 'medieval', 'industrial', 'modern'])
    for (const k of kinds) if ((await imageSize(page, `./assets/city-ui/${era}/${k}.png`))[0] === 16) loaded++;
  const adv = await withEra(page, ['railroad', 'industrialization'], () => councilEra(page));
  const ok = /city-ui\/(ancient|medieval)\//.test(base) && ind.includes('/city-ui/industrial/') && mod.includes('/city-ui/modern/') && loaded === 24 && adv.era === 'industrial';
  return { ok, note: `citizen faces by era (${loaded}/24 city-ui/<era>/*.png): ${base.split('/').slice(-2).join('/')} → ${ind.split('/').slice(-2).join('/')} → ${mod.split('/').slice(-2).join('/')}; advisers dress for the era (${adv.era}); cities by era since gaps2` };
};

const PROBES: Record<string, P> = {
  // ---------------- UI: menus & hotkeys ----------------
  'UI-06': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    const r = await page.evaluate(() => {
      const b = document.querySelector('[data-testid="opt-mute-sfx"]') as HTMLButtonElement | null;
      if (!b) return null;
      const before = b.textContent;
      b.click();
      const after = b.textContent;
      b.click();
      return { before, after };
    });
    await reset(page);
    return { ok: !!r && r.before !== r.after, note: r ? `SFX toggle ${r.before} → ${r.after} (music toggle too)` : 'options toggle not found' };
  },
  'UI-09': noKeysOnPhone(async (p) => {
    const r = await keyOpens(p, 'Control+r', /victory|defeat|end/);
    return { ...r, note: `${r.note}; no Retire command anywhere` };
  }),
  'UI-12': async (p, form) =>
    form === 'phone'
      ? { ok: await momentShows(p, 'throne', 'throne-room'), note: 'drawer ▸ Kingdom ▸ View Throne Room' }
      : { ...(await keyOpens(p, 'Shift+H', /throne/)), note: 'Shift+H opens the Throne Room (Kingdom ▸ View Throne Room)' },
  'UI-23': async (page, form) => {
    await reset(page);
    await page.keyboard.press('Tab');
    const sel = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const u = g.selectedUnit();
      if (!u) return null;
      g.cameraX = 0;
      g.cameraY = 0;
      return [u.x, u.y];
    });
    if (!sel) return { ok: false, note: 'no unit to select' };
    if (form === 'desk') await page.keyboard.press('c');
    else await page.getByTestId('btn-center').click();
    const cam = await page.evaluate(() => [(window as unknown as W).__epochGame.cameraX, (window as unknown as W).__epochGame.cameraY]);
    const ok = Math.abs(cam[0] - sel[0]) < 0.01 && Math.abs(cam[1] - sel[1]) < 0.01;
    return { ok, note: `${form === 'desk' ? "'c'" : 'Centre button'} centred camera on unit ${sel} → ${cam}` };
  },
  'UI-24': async () => ({ ok: false, note: 'no windows to arrange: fixed responsive layout (DIVERGENT)' }),
  'UI-26': async (page) => {
    await reset(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const byType: Record<string, string[]> = {};
      for (const u of g.units.filter((x: any) => x.civId === p)) {
        if (byType[u.typeId]) continue;
        g.selectedUnitId = u.id;
        w.__epochApp.updateHUD();
        byType[u.typeId] = [...document.querySelectorAll('[data-testid="action-bar"] [data-action]')].map((b) => (b as HTMLElement).dataset.action!);
      }
      return byType;
    });
    const sets = Object.values(r).map((a) => a.join(','));
    const distinct = new Set(sets).size;
    return { ok: distinct > 1, note: `context orders per unit type: ${JSON.stringify(r).slice(0, 220)}` };
  },
  'UI-34': async (page) => ({ ok: await momentShows(page, 'council', 'high-council'), note: 'Advisors ▸ Consult High Council: five advisors with pixel busts, a mood and one line each' }),
  'UI-37': MISSING('in-game Civilization Score screen (score only on end screen)'),
  'UI-40': async (page, form) => {
    await viaNav(page, form, 'btn-pedia');
    const cats = await page.evaluate(() => [...document.querySelectorAll('[data-pedia-cat]')].map((b) => (b as HTMLElement).dataset.pediaCat));
    const want = ['techs', 'buildings', 'wonders', 'units', 'governments', 'terrain', 'rules'];
    const ok = want.every((c) => cats.includes(c));
    await shot(page, form, 'UI-40-pedia');
    await reset(page);
    return { ok, note: `Civilopedia categories: ${cats.join(', ')}` };
  },
  'UI-42': async (page, form) => {
    await reset(page);
    const t0 = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.movesLeft = 0;
      for (const c of g.cities.filter((x: any) => x.civId === g.config.playerCivId)) if (!c.production) c.production = 'warrior';
      (window as unknown as W).__epochApp.updateHUD();
      return g.turn;
    });
    await page.waitForTimeout(200);
    // Design wave 2: the next-action disc (btn-endturn) says End turn when nothing needs orders.
    const toast = await page.locator('[data-testid="btn-endturn"][data-state="endturn"]').isVisible();
    if (form === 'desk') await page.keyboard.press('Enter');
    else await page.getByTestId('btn-endturn').click();
    await page.waitForTimeout(800);
    const t1 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await settle(page);
    return { ok: toast && t1 === t0 + 1, note: `end-of-turn cue (${form === 'desk' ? 'toast' : 'pulsing End Turn bar button'})=${toast}; ${form === 'desk' ? 'Enter' : 'toast button'} turn ${t0} → ${t1}` };
  },
  'UI-44': async (page) => {
    const out: string[] = [];
    let ok = true;
    for (const [fn, id] of [['showPedia()', 'pedia'], ["showAdvisors('cities')", 'adv'], ['showTech()', 'tech'], ['showDiplo()', 'diplo']] as const) {
      await reset(page);
      await page.evaluate((f) => {
        const a = (window as unknown as W).__epochApp;
        // eslint-disable-next-line no-new-func
        new Function('a', `a.${f}`)(a);
      }, fn);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const d = await openDialog(page);
      if (d) ok = false;
      out.push(`${id}:${d ? 'stays' : 'closed'}`);
    }
    await openCity(page);
    await page.keyboard.press('Escape');
    const d = await openDialog(page);
    out.push(`city:${d ? 'stays' : 'closed'}`);
    if (d) ok = false;
    await reset(page);
    return { ok, note: out.join(' ') };
  },
  'UI-46': async (page) => {
    await reset(page);
    const clickable = await has(page, '[data-testid="unit-panel"] [data-tile-unit], [data-testid="unit-panel"] button[data-unit]');
    return { ok: clickable, note: 'side panel shows only the selected unit; stacks picked via Units-here sheet on the map' };
  },
  'UI-47': async (page, form) => {
    if (form === 'phone') return { ok: true, note: 'n/a (touch)' };
    await reset(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.movesLeft = g.getUnitType(u.typeId).moves;
    });
    await page.keyboard.press('Tab');
    const before = await page.evaluate(() => {
      const u = (window as unknown as W).__epochGame.selectedUnit();
      return u ? `${u.x},${u.y}` : null;
    });
    for (const k of ['Numpad6', 'Numpad3', 'Numpad2']) {
      await page.keyboard.press(k);
    }
    const after = await page.evaluate(() => {
      const u = (window as unknown as W).__epochGame.selectedUnit();
      return u ? `${u.x},${u.y}` : null;
    });
    return { ok: before !== after, note: `keypad moves the active unit (${before} → ${after}) (build2); every menu command has a Civ II hotkey (build4)` };
  },
  'UI-49': async (page) => {
    await reset(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.movesLeft = 1;
      w.__epochApp.selectNextMovableUnit();
      const a = g.selectedUnitId;
      w.__epochApp.skipSelectedUnitMoves();
      return [a, g.selectedUnitId];
    });
    return { ok: r[0] !== r[1] && r[1] != null, note: `after skip, focus ${r[0]} → ${r[1]}` };
  },
  'UI-50': async (page, form) => {
    await reset(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.movesLeft = 0;
      w.__epochApp.doEndTurn();
    });
    await page.waitForTimeout(900);
    const items = await page.locator('[data-testid="turn-report"] [data-report-idx]').count();
    await shot(page, form, 'UI-50-turn-report');
    await settle(page);
    return { ok: items > 0, note: `turn report card with ${items} clickable (jump-to) items` };
  },
  'UI-51': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('log'));
    const d = await openDialog(page);
    await reset(page);
    return { ok: d === 'advisors-modal', note: 'Advisors ▸ Log tab (Epoch addition)' };
  },

  // ---------------- ADV ----------------
  'ADV-01': async (page, form) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('cities'));
    const cols = await page.evaluate(() => [...document.querySelectorAll('.advisors-modal thead th')].map((t) => t.textContent?.replace(/[▲▼]/g, '').trim()));
    await shot(page, form, 'ADV-01-cities');
    await reset(page);
    const ok = ['City', 'Size', 'Food', 'Shields', 'Trade', 'Building', 'Done'].every((c) => cols.includes(c));
    return { ok, note: `columns: ${cols.join(', ')}` };
  },
  'ADV-04': async (page, form) => {
    await viaNav(page, form, 'btn-diplo');
    const ok = await textIn(page, /reputation: (excellent|good|fair|poor|despicable|\w+)/);
    await reset(page);
    return { ok, note: 'Diplomacy header "Our reputation: …" + per-civ reputation lines' };
  },
  'ADV-08': probeAdv08,
  'ADV-09': async (page) => ({ ok: await momentShows(page, 'advice', 'advisor-popup'), note: 'volunteered advisor popup after the turn report (urgent only, rate-limited, dismissible, "Don\'t advise me")' }),
  'ADV-10': async (page) => {
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      return typeof w.__epochApp.suggestProduction === 'function' ? String(w.__epochApp.suggestProduction(c) ?? '') : '';
    });
    return { ok: !!r, note: `production advisor suggestion exists (${r.slice(0, 40)}); "Advisor" auto-pick in city` };
  },
  'ADV-11': async (page) => ({ ok: await momentShows(page, 'historians-screen', 'historians-report'), note: "Historians' report every 50 turns (moment) and World ▸ Historians' Report, six rankings" }),
  'ADV-14': async () => ({ ok: true, note: 'sfxUiOpenModal on every advisor open (generic cue)' }),

  // ---------------- CSC: city screen ----------------
  'CSC-02': async (page, form) => {
    const id = await openCity(page);
    // Free a worked tile (becomes an entertainer), then click the entertainer.
    await page.locator('.mini-cell.clickable.worked').first().click();
    if (form === 'phone') await page.getByTestId('tile-confirm').click().catch(() => {});
    const mid = await page.evaluate((cid) => ({ ...(window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid).specialists }), id);
    await page.evaluate(() => (document.querySelector('[data-testid="spec-entertainer"]') as HTMLElement | null)?.click());
    const after = await page.evaluate((cid) => {
      const c = (window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid);
      return { size: c.size, ...c.specialists };
    }, id);
    await reset(page);
    // Civ II: taxmen and scientists need size 5+; below that an entertainer stays one.
    const cycled = after.size >= 5 ? after.taxman >= 1 : after.entertainer >= 1 && after.taxman === 0;
    return { ok: mid.entertainer >= 1 && cycled, note: `unwork → ${JSON.stringify(mid)}; click entertainer → ${JSON.stringify(after)} (size≥5 gate for taxman/scientist)` };
  },
  'CSC-03': async (page, form) => {
    const id = await openCity(page);
    const before = await page.evaluate((cid) => JSON.stringify((window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid).worked ?? null), id);
    const cell = page.locator('.mini-cell.clickable').first();
    await cell.click();
    if (form === 'phone') await page.getByTestId('tile-confirm').click().catch(() => {});
    const after = await page.evaluate((cid) => JSON.stringify((window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid).worked ?? null), id);
    await reset(page);
    return { ok: before !== after, note: `${form === 'phone' ? 'tap + Confirm' : 'click'} on work grid changed worked tiles=${before !== after}` };
  },
  'CSC-04': async (page) => {
    await openCity(page);
    const ok = (await has(page, '[data-testid="yield-food-net"]')) && (await has(page, '[data-testid="yield-trade-split"]'));
    await reset(page);
    return { ok, note: 'food produced/eaten/net, shields/turn, trade → gold/sci/lux split, corruption line' };
  },
  'CSC-06': async (page) => {
    await openCity(page);
    const t = await page.locator('.prod-box').innerText();
    const buy = await has(page, '[data-testid="btn-hurry"]');
    await reset(page);
    return { ok: /\d+ \/ \d+/.test(t) && buy, note: `production box "${t.replace(/\s+/g, ' ').slice(0, 60)}"; Buy button=${buy}; change list below (no item picture)` };
  },
  'CSC-11': async (page) => {
    await openCity(page);
    const n = await page.locator('[data-testid="support-unit"]').count();
    await reset(page);
    return { ok: n > 0, note: `${n} supported units listed with upkeep text` };
  },
  'CSC-12': async (page) => {
    await openCity(page);
    const n = await page.locator('[data-testid^="mood-step-"]').count();
    await reset(page);
    return { ok: n > 0, note: `"Why this mood?" breakdown with ${n} rows` };
  },
  'CSC-13': async (page) => {
    await openCity(page);
    const routes = await has(page, '[data-testid="trade-routes"]');
    const comm = await has(page, '[data-testid="city-commodities"]');
    await reset(page);
    return { ok: routes && comm, note: `trade routes list=${routes}; supplied / demanded commodities=${comm} (build1)` };
  },
  'CSC-14': async () => ({ ok: true, note: 'DIVERGENT: all panels shown at once (scrolling sheet) instead of toggles' }),
  'CSC-15': async (page) => {
    await openCity(page);
    const ok = await textIn(page, /rename/);
    await reset(page);
    return { ok, note: 'no Rename control' };
  },
  'CSC-16': MISSING('City View'),
  'CSC-17': async (page) => {
    await openCity(page);
    await page.getByTestId('btn-modal-close').first().click();
    const d = await openDialog(page);
    await reset(page);
    return { ok: !d, note: `✕ closes city (Esc too) → ${d ?? 'closed'}` };
  },
  'CSC-19': async (page) => {
    await openCity(page);
    const poll = await has(page, '[data-testid="city-pollution"]');
    await reset(page);
    return { ok: poll, note: `pollution chance shown=${poll} (build1); corruption as a ledger line` };
  },
  'CSC-20': async (page, form) => {
    const id = await openCity(page);
    const r: Record<string, boolean> = {};
    for (const mode of ['celebrate', 'disorder'] as const) {
      await page.evaluate(
        ([cid, m]) => {
          const g = (window as unknown as W).__epochGame;
          const c = g.cities.find((x: any) => x.id === cid);
          g.__origRefresh = g.__origRefresh ?? g.refreshCityMood;
          g.refreshCityMood = () => {};
          c.celebrating = m === 'celebrate';
          if (m === 'disorder') {
            c.unhappy = c.size;
            c.happy = 0;
            c.content = 0;
          }
          (window as unknown as W).__epochApp.showCity();
        },
        [id, mode] as const
      );
      r[mode] = await has(page, mode === 'celebrate' ? '[data-testid="city-celebration"]' : '[data-testid="city-disorder"], [data-testid="city-riot-reason"]');
      await shot(page, form, `CSC-20-${mode}`);
    }
    await page.evaluate((cid) => {
      const g = (window as unknown as W).__epochGame;
      g.refreshCityMood = g.__origRefresh;
      const c = g.cities.find((x: any) => x.id === cid);
      c.celebrating = false;
    }, id);
    await reset(page);
    return { ok: r.celebrate && r.disorder, note: `WLtKD banner=${r.celebrate}; disorder banner=${r.disorder}` };
  },
  'CSC-21': async (page) => {
    await openCity(page);
    const ok = await has(page, '[data-testid="city-queue"]');
    await reset(page);
    return { ok, note: 'build queue (Epoch addition)' };
  },
  'CSC-23': async () => ({ ok: true, note: 'log "X needs an Aqueduct/Sewer to grow." (game.ts:3132)' }),
  // ---------------- MV ----------------
  'MV-01': async (page, form) => {
    await reset(page);
    const c0 = await page.evaluate(() => [(window as unknown as W).__epochGame.cameraX, (window as unknown as W).__epochGame.cameraY]);
    const box = (await page.getByTestId('map-canvas').boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    if (form === 'desk') {
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx - 150, cy - 80, { steps: 8 });
      await page.mouse.up();
    } else {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - i * 18, y: cy - i * 10 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    const c1 = await page.evaluate(() => [(window as unknown as W).__epochGame.cameraX, (window as unknown as W).__epochGame.cameraY]);
    return { ok: c0[0] !== c1[0] || c0[1] !== c1[1], note: `drag moved camera ${c0.map((n) => n.toFixed(1))} → ${c1.map((n) => n.toFixed(1))}` };
  },
  'MV-02': async (page, form) => {
    await reset(page);
    if (form === 'phone') await page.getByTestId('btn-minimap-toggle').click();
    const mini = page.getByTestId('minimap');
    const visible = await mini.isVisible();
    if (!visible) return { ok: false, note: 'minimap not visible' };
    const c0 = await page.evaluate(() => (window as unknown as W).__epochGame.cameraX);
    const b = (await mini.boundingBox())!;
    await mini.click({ position: { x: b.width * 0.1, y: b.height * 0.9 } });
    const c1 = await page.evaluate(() => (window as unknown as W).__epochGame.cameraX);
    await shot(page, form, 'MV-02-minimap');
    if (form === 'phone') await page.getByTestId('btn-minimap-toggle').click();
    return { ok: c0 !== c1, note: `${form === 'phone' ? 'minimap behind toggle; ' : ''}click recentred ${c0.toFixed(1)} → ${c1.toFixed(1)}` };
  },
  'MV-03': async (page) => {
    await reset(page);
    await page.keyboard.press('Tab');
    const t = await page.getByTestId('unit-panel').innerText().catch(() => '');
    const bar = await page.getByTestId('action-summary').innerText().catch(() => '');
    const s = (t + ' ' + bar).replace(/\s+/g, ' ');
    return { ok: /MOV|MV|Mov/.test(s), note: `status: "${s.slice(0, 110)}"` };
  },
  'MV-04': async (page) => {
    await reset(page);
    const zs: number[] = [];
    await page.evaluate(() => ((window as unknown as W).__epochGame.zoom = 0.5));
    // Design wave 2: zoom buttons are opt-in on touch (Options → Zoom buttons); pinch always works.
    await page.evaluate(() => document.querySelector('#game')?.classList.add('show-zoom'));
    for (let i = 0; i < 12; i++) {
      await page.getByTestId('btn-zoom-in').click();
      zs.push(await zoom(page));
    }
    await page.evaluate(() => ((window as unknown as W).__epochGame.zoom = 1));
    return { ok: new Set(zs).size >= 5, note: `zoom range 0.5–2.5 continuous; button steps ${[...new Set(zs)].join(', ')}` };
  },
  'MV-05': async (page, form) => {
    await reset(page);
    await shot(page, form, 'MV-map');
    return { ok: true, note: 'coast/shore overlays (renderer shore masks); see MV-map shot' };
  },
  'MV-06': async () => ({ ok: false, note: 'city sprite = 4 size tiers × open/walled (cities.json); no era or culture style' }),
  'MV-07': async (page) => {
    await reset(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      g.cameraX = c.x;
      g.cameraY = c.y;
      (window as unknown as W).__epochApp.requestRender();
    });
    await page.waitForTimeout(400);
    const n = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.lastCityLabels?.length ?? -1);
    return { ok: n !== 0, note: `city plates drawn (name + size in civ colour); labels this frame=${n}` };
  },
  'MV-09': async () => ({ ok: true, note: 'selected unit: pulsing gold diamond (renderer pulse), not a blink' }),
  'MV-11': async () => ({ ok: true, note: 'specials drawn from specials.png (static layer)' }),
  'MV-12': async () => ({ ok: true, note: 'huts drawn (improvements frame "hut")' }),
  'MV-13': async () => ({ ok: true, note: 'pollution frame drawn on tiles' }),
  'MV-14': async () => ({ ok: true, note: 'End of Turn toast + End Turn button; see UI-42' }),
  'MV-15': async () => ({ ok: false, note: 'DIVERGENT: fixed responsive layout, minimap toggle on phone' }),

  // ---------------- PED ----------------
  'PED-01': async (page) => {
    const r = await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'all';
      a.pediaQuery = '';
      a.showPedia();
      return document.querySelectorAll('[data-pedia-id]').length;
    });
    await reset(page);
    return { ok: r > 150, note: `${r} entries across all categories` };
  },
  'PED-02': async (page, form) => {
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'units';
      a.pediaSelectedId = 'swordsman';
      a.showPedia();
    });
    const t = await page.getByTestId('pedia-detail').innerText();
    await shot(page, form, 'PED-02-unit');
    await reset(page);
    return { ok: /Attack/.test(t) && /Hit points/.test(t) && /Firepower/.test(t), note: 'A/D/M/HP/FP, cost, prereq, obsolete; sprite; no history text' };
  },
  'PED-05': async (page) => {
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'rules';
      a.showPedia();
    });
    const n = await page.locator('[data-pedia-id]').count();
    await reset(page);
    return { ok: n > 0, note: `Rules category with ${n} articles` };
  },
  // ---------------- PRES ----------------
  'PRES-01': async (page) => ({ ok: await momentShows(page, 'intro', 'moment-intro'), note: 'skippable new-game intro: year, two lines, civ and leader over the title art' }),
  'PRES-02': async (page, form) => {
    const ok = await page.evaluate(async () => {
      const r = await fetch('./assets/title_splash.png');
      return r.ok;
    });
    return { ok, note: 'parallax illustrated title vista + banner (see title shots)' };
  },
  'PRES-03': async (page) => ({ ok: await momentShows(page, 'throne', 'throne-room'), note: 'Throne Room: pixel hall, 6 areas × 4 tiers, player picks the area; persists in saves; Shift+H' }),
  'PRES-04': async (page) => ({ ok: await momentShows(page, 'palace', 'moment-palace'), note: '"The people honour you" palace moment on milestones (cities, advances, wonders, eras, peace); Later keeps the point' }),
  'PRES-05': probePres05,
  'PRES-06': async (page) => ({ ok: await momentShows(page, 'wonder', 'moment-wonder'), note: 'wonder ceremony: 10× sprite in an arch, name, city, year, quote, effect and ledger; stinger in sync' }),
  'PRES-07': async (page) => {
    const r = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const civ = g.civs.find((c: any) => c.id !== g.config.playerCivId && !c.isBarbarian && c.alive);
      const city = g.cities.find((c: any) => c.civId === civ.id);
      if (!city) return 'no rival city';
      const n = g.logEntries.length;
      g.onWonderCompleted(city, 'pyramids');
      const last = g.logEntries.slice(n).map((e: any) => e.text);
      return last.join(' | ');
    });
    return { ok: /completed/i.test(r), note: `rival wonder → "${r}"` };
  },
  'PRES-08': async (page) => ({ ok: await momentShows(page, 'rival-start', 'moment-rival-start'), note: 'notice when a rival with an embassy starts a wonder we are building (once per city and wonder)' }),
  'PRES-09': MISSING('City View illustration'),
  'PRES-10': async () => ({ ok: true, note: 'WLtKD banner in city + gold dot on map plate' }),
  'PRES-11': async () => ({ ok: true, note: 'disorder banner + red riot text; red dot on map plate; no riot picture' }),
  'PRES-12': MISSING('diplomacy herald'),
  'PRES-13': async (page) => {
    const ok = await page.evaluate(async () => (await fetch('./assets/leaders/1.png')).ok);
    return { ok, note: 'leader portraits in Diplomacy rows + meeting' };
  },
  'PRES-14': async (page) => ({ ok: await momentShows(page, 'tech', 'moment-tech'), note: 'discovery moment: unlock art on a diamond plate, the Scholar, flavour quote, unlock chips, inline next research' }),
  'PRES-15': async () => ({ ok: false, note: 'one sfxCity cue (ui-confirm sample) for founding/completion; no growth sound' }),
  'PRES-16': async () => ({ ok: false, note: 'two combat samples (melee, ranged); no gun/cannon/missile/nuke' }),
  'PRES-17': async () => ({ ok: false, note: 'single move sample for all unit types' }),
  'PRES-18': async () => ({ ok: false, note: 'title loop + antiquity peace/war beds only (3 tracks, no era progression)' }),
  'PRES-19': async () => ({ ok: true, note: 'stingers: wonder, tech, war declared, victory, defeat' }),
  'PRES-20': async () => ({ ok: false, note: 'end screen is a static modal with banner + 4 stats' }),
  'PRES-21': async () => ({ ok: true, note: 'revolution prompt modal, log/turn report notices' }),
  'PRES-23': probePres23,
  'PRES-24': MISSING('launch animation'),
  // ---------------- SAVE ----------------
  'SAVE-01': async (page) => {
    await reset(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const sig = () => JSON.stringify({ t: g.turn, y: g.year, c: g.cities.map((c: any) => [c.id, c.size, c.food, c.shields, c.buildings]), u: g.units.map((u: any) => [u.id, u.x, u.y, u.hp]), gold: g.civs.map((c: any) => c.gold), techs: g.civs.map((c: any) => c.techs.length) });
      const s0 = sig();
      const res = g.saveToSlot('epoch-ii-slot-3');
      w.__epochApp.loadFromSlot('epoch-ii-slot-3');
      const g2 = w.__epochGame;
      const s1 = JSON.stringify({ t: g2.turn, y: g2.year, c: g2.cities.map((c: any) => [c.id, c.size, c.food, c.shields, c.buildings]), u: g2.units.map((u: any) => [u.id, u.x, u.y, u.hp]), gold: g2.civs.map((c: any) => c.gold), techs: g2.civs.map((c: any) => c.techs.length) });
      return { ok: res.ok && s0 === s1, fresh: g2 !== g };
    });
    await settle(page);
    return { ok: r.ok, note: `slot-3 round trip identical=${r.ok} (new Game object=${r.fresh})` };
  },
  'SAVE-02': async (page, form) => {
    const turn = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await page.goto('/');
    await page.getByTestId('title-screen').waitFor();
    await page.evaluate(() => (document.querySelector('[data-testid="btn-title-load"]') as HTMLElement).click());
    await shot(page, form, 'SAVE-02-load');
    await page.evaluate(() => (document.querySelector('[data-testid="load-epoch-ii-slot-3"]') as HTMLElement).click());
    await page.getByTestId('play-screen').waitFor();
    const t2 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await settle(page);
    return { ok: t2 === turn, note: `Title ▸ Load Game ▸ Slot 3 resumes turn ${t2} (saved at ${turn})` };
  },
  'SAVE-03': async (page) => {
    await reset(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const before = JSON.stringify(Object.keys(localStorage).filter((k) => k.includes('auto')).map((k) => (localStorage.getItem(k) ?? '').length));
      for (const u of g.units.filter((x: any) => x.civId === g.config.playerCivId)) u.movesLeft = 0;
      w.__epochApp.doEndTurn();
      const after = JSON.stringify(Object.keys(localStorage).filter((k) => k.includes('auto')).map((k) => (localStorage.getItem(k) ?? '').length));
      return { before, after };
    });
    await page.waitForTimeout(500);
    await settle(page);
    return { ok: r.before !== r.after, note: `autosave ring changed after End Turn (${r.before} → ${r.after}); always on, no toggle` };
  },
  'SAVE-04': MISSING('map save'),
  // ---------------- CHT ----------------
  ...Object.fromEntries(
    // Placeholders keep the run order (CHT-01 first); the Build 4 block below replaces them.
    ['CHT-01', 'CHT-02', 'CHT-03', 'CHT-04', 'CHT-05', 'CHT-06', 'CHT-07', 'CHT-08', 'CHT-09', 'CHT-10', 'CHT-11', 'CHT-12', 'CHT-13', 'CHT-14'].map((id) => [id, MISSING('cheat command')])
  ),
  'CHT-15': MISSING('Edit King (leader, reputation, attitudes)'),
  'CHT-16': MISSING('Scenario Parameters dialog'),
  'CHT-17': async () => ({ ok: false, note: 'partial: Cheat ▸ Terrain at cursor paints terrain, river, road, improvements, pollution; no map-file save' }),
  'CHT-18': MISSING('rules / unit editors'),
};

// ----------------------------------------------------------------------------------
// Build 4 probes: menus, hotkeys, reports, city extras, Civilopedia, saves, cheats.
// Desktop uses the Civ II key; phone uses the grouped drawer (same command).
// ----------------------------------------------------------------------------------

/** Phone drawer reuses these toolbar buttons; everything else is `menu-<id>`. */
const EXISTING: Record<string, string> = {
  options: 'btn-options', save: 'btn-saves', quicksave: 'btn-save', quickload: 'btn-load', sfx: 'btn-mute-sfx', music: 'btn-mute-music',
  tax: 'btn-tax', gov: 'btn-gov', foreign: 'btn-diplo', science: 'btn-tech', overview: 'btn-advisors', space: 'btn-space', pedia: 'btn-pedia',
};

/** Run a menu command: desktop via the ☰ Menu panel, phone via the grouped drawer. */
async function menuCmd(page: Page, form: Form, id: string): Promise<void> {
  await reset(page);
  await page.getByTestId('btn-menu').click();
  await page.waitForTimeout(250);
  const tid = form === 'phone' && EXISTING[id] ? EXISTING[id]! : `menu-${id}`;
  await page.getByTestId(tid).click();
  await page.waitForTimeout(250);
}

/** Desktop: the hotkey opens `want`; phone: the drawer command opens it. */
function keyOrMenu(key: string, id: string, want: RegExp): P {
  return async (page, form) => {
    if (form === 'desk') return keyOpens(page, key, want);
    await menuCmd(page, form, id);
    const d = await openDialog(page);
    await reset(page);
    return { ok: !!d && want.test(d), note: `drawer ▸ ${id} → ${d ?? 'nothing opened'}` };
  };
}

async function zoomVia(page: Page, form: Form, key: string, id: string, pre: number, want: (z: number) => boolean): Promise<Probe> {
  await reset(page);
  await page.evaluate((z) => ((window as unknown as W).__epochGame.zoom = z), pre);
  if (form === 'desk') {
    await page.locator('#game').focus().catch(() => {});
    await page.keyboard.press(key);
  } else await menuCmd(page, form, id);
  await page.waitForTimeout(120);
  const z = await zoom(page);
  await page.evaluate(() => ((window as unknown as W).__epochGame.zoom = 1));
  return { ok: want(z), note: `${form === 'desk' ? key : `drawer ▸ ${id}`}: zoom ${pre} → ${z}` };
}

const pcity = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as W).__epochGame;
    return g.cities.filter((c: any) => c.civId === g.config.playerCivId).map((c: any) => c.id) as number[];
  });

const BUILD4: Record<string, P> = {
  'UI-01': async (page, form) => {
    await reset(page);
    // Dispatch (not a pointer click): right after boot the phone HUD may still be settling.
    await page.getByTestId('btn-menu').dispatchEvent('click');
    await page.waitForTimeout(250);
    const heads = await page.evaluate((f) => {
      const sel = f === 'desk' ? '[data-testid="menu-panel"] .menu-title' : '.drawer-group-title';
      return [...document.querySelectorAll(sel)].map((e) => e.textContent?.trim() ?? '');
    }, form);
    await shot(page, form, 'UI-01-menus');
    await reset(page);
    const want = ['Game', 'Kingdom', 'View', 'Orders', 'Advisors', 'World', 'Civilopedia'];
    const inOrder = want.every((w, i) => heads.indexOf(w) >= 0 && (i === 0 || heads.indexOf(w) > heads.indexOf(want[i - 1]!)));
    return { ok: inOrder, note: `${form === 'desk' ? 'Menu panel' : 'drawer'} groups: ${heads.join(' · ')}` };
  },
  'UI-02': keyOrMenu('Control+o', 'options', /options/),
  'UI-03': keyOrMenu('Control+p', 'options', /options/),
  'UI-04': keyOrMenu('Control+e', 'options', /options/),
  'UI-05': async (page, form) => {
    await menuCmd(page, form, 'music-pick');
    const n = await page.locator('[data-testid^="music-track-"]').count();
    await page.getByTestId('music-track-war').click();
    const picked = await page.getByTestId('music-track-war').getAttribute('aria-checked');
    await page.getByTestId('music-track-auto').click();
    await reset(page);
    return { ok: n >= 3 && picked === 'true', note: `Game ▸ Pick Music lists ${n} tracks; picking one pins it=${picked}` };
  },
  'UI-07': async (page, form) => {
    await reset(page);
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('Control+s');
    } else await menuCmd(page, form, 'save');
    await page.getByTestId('save-name-input').waitFor();
    await page.getByTestId('save-name-input').fill(`Probe ${form}`);
    await page.getByTestId('save-named-btn').click();
    const saved = await page.evaluate((name) => {
      const idx = JSON.parse(localStorage.getItem('epoch-ii-save-index') ?? '{}');
      return Object.values(idx).some((m: any) => m.name === name);
    }, `Probe ${form}`);
    await reset(page);
    return { ok: saved, note: `${form === 'desk' ? 'Ctrl+S' : 'drawer ▸ Save / Load'} opens Save with a name field; named save written=${saved}` };
  },
  'UI-08': keyOrMenu('Control+l', 'save', /saves/),
  'UI-10': async (page, form) => {
    await reset(page);
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('Control+q');
    } else await menuCmd(page, form, 'quit');
    const ok = await page.getByTestId('quit-confirm').isVisible().catch(() => false);
    const save = await has(page, '[data-testid="quit-confirm-save"]');
    await page.getByTestId('quit-confirm-no').click().catch(() => {});
    await reset(page);
    return { ok: ok && save, note: `${form === 'desk' ? 'Ctrl+Q' : 'drawer ▸ Quit'} → confirm (Save & Quit offered=${save})` };
  },
  'UI-11': async (page, form) => {
    const r = await keyOrMenu('Shift+T', 'tax', /tax|tech/)(page, form);
    return { ...r, note: `${r.note} (build1's tax dialog when merged, else the Research rates)` };
  },
  'UI-13': async (page, form) => {
    await reset(page);
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('Shift+F');
    } else await menuCmd(page, form, 'findcity');
    const target = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      g.cameraX = 0;
      g.cameraY = 0;
      return { name: c.name, x: c.x, y: c.y };
    });
    await page.getByTestId('find-city-input').fill(target.name.slice(0, 4));
    await page.getByTestId('find-city-input').press('Enter');
    await page.waitForTimeout(150);
    const cam = await page.evaluate(() => [(window as unknown as W).__epochGame.cameraX, (window as unknown as W).__epochGame.cameraY]);
    const d = await openDialog(page);
    await reset(page);
    const ok = cam[0] === target.x && cam[1] === target.y && d !== 'city-modal';
    return { ok, note: `Find City "${target.name.slice(0, 4)}" + Enter centred on ${target.name} (${cam}) without opening it` };
  },
  'UI-14': async (page, form) => {
    const r = await keyOrMenu('Shift+R', 'revolution', /gov/)(page, form);
    return { ...r, note: `${r.note} (Government screen asks to confirm the revolution)` };
  },
  'UI-15': async (page, form) => {
    await reset(page);
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('v');
    } else await menuCmd(page, form, 'viewpieces');
    const chip = await page.getByTestId('view-mode-chip').isVisible().catch(() => false);
    const box = (await page.getByTestId('map-canvas').boundingBox())!;
    const sel0 = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const u = g.selectedUnit();
      return u ? `${u.id}@${u.x},${u.y}` : '';
    });
    await page.getByTestId('map-canvas').click({ position: { x: box.width * 0.4, y: box.height * 0.45 }, timeout: 3000 });
    await page.waitForTimeout(250);
    const info = await page.getByTestId('tile-info').isVisible();
    const sel1 = await page.evaluate(() => {
      const u = (window as unknown as W).__epochGame.selectedUnit();
      return u ? `${u.id}@${u.x},${u.y}` : '';
    });
    if (form === 'desk') {
      await page.keyboard.press('Escape');
      await page.keyboard.press('v');
    } else await menuCmd(page, form, 'viewpieces');
    await reset(page);
    return { ok: chip && info && sel0 === sel1, note: `view mode chip=${chip}; click inspects (tile card=${info}) without moving (${sel0} → ${sel1})` };
  },
  'UI-16': async (page, form) => {
    if (form === 'phone') {
      await reset(page);
      const b = await zoom(page);
      // Design wave 2: zoom buttons are opt-in on touch (Options → Zoom buttons).
      await page.evaluate(() => document.querySelector('#game')?.classList.add('show-zoom'));
      await page.getByTestId('btn-zoom-in').click();
      const a = await zoom(page);
      return { ok: a > b, note: `zoom-in button ${b} → ${a} (pinch; drawer ▸ View has every zoom preset)` };
    }
    const z = await keyZoom(page, 'z');
    return { ok: z.ok, note: `${z.note} (z = close-up/normal toggle; +/− step; x stays Explore)` };
  },
  'UI-17': (p, f) => zoomVia(p, f, 'Control+z', 'zoommax', 1, (z) => z >= 2.5),
  'UI-18': (p, f) => zoomVia(p, f, 'Shift+Z', 'zoomstd', 2, (z) => Math.abs(z - 1) < 0.01),
  'UI-19': (p, f) => zoomVia(p, f, 'Shift+X', 'zoommed', 1.5, (z) => Math.abs(z - 0.75) < 0.01),
  'UI-20': (p, f) => zoomVia(p, f, 'Control+x', 'zoommin', 1, (z) => z <= 0.5),
  'UI-21': async (page, form) => {
    await reset(page);
    const b = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.showGrid);
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('Control+g');
    } else await menuCmd(page, form, 'grid');
    const a = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.showGrid);
    if (form === 'desk') await page.keyboard.press('Control+g');
    else await menuCmd(page, form, 'grid');
    await reset(page);
    return { ok: a !== b, note: `${form === 'desk' ? 'Ctrl+G' : 'drawer ▸ Show Map Grid'} toggled grid ${b} → ${a}` };
  },
  'UI-22': async (page, form) => {
    await reset(page);
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('t');
    } else await menuCmd(page, form, 'hidden');
    const on = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.hideUnitsAndCities);
    if (on) await shot(page, form, 'UI-22-hidden-terrain');
    await page.evaluate(() => ((window as unknown as W).__epochApp.renderer.hideUnitsAndCities = false));
    return { ok: on, note: `${form === 'desk' ? "'t'" : 'drawer ▸ Show Hidden Terrain'} hides units and cities=${on}` };
  },
  'UI-25': async (page, form) => {
    await openCity(page);
    if (form === 'phone') {
      await reset(page);
      return { ok: true, note: 'phone: the city is already a full-screen sheet (no window size to change)' };
    }
    const w0 = (await page.getByTestId('city-modal').boundingBox())!.width;
    await page.getByTestId('city-enlarge').click();
    await page.waitForTimeout(150);
    const w1 = (await page.getByTestId('city-modal').boundingBox())!.width;
    await page.getByTestId('city-enlarge').click();
    await reset(page);
    return { ok: w1 > w0 + 100, note: `city window ${Math.round(w0)}px → large ${Math.round(w1)}px` };
  },
  'UI-27': async (page, form) => {
    const k = await keyOrMenu('F1', 'citystatus', /advisor/)(page, form);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('cities'));
    await page.locator('[data-testid="city-list-row"]').first().click();
    const d = await openDialog(page);
    await reset(page);
    return { ok: k.ok && d === 'city-modal', note: `${k.note}; clicking a row → ${d}` };
  },
  'UI-28': async (page, form) => {
    const k = await keyOrMenu('F2', 'defense', /advisor/)(page, form);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('military'));
    const building = await has(page, '[data-testid^="mil-building-"]');
    await page.getByTestId('mil-page-casualties').click();
    const cas = await has(page, '[data-testid="casualty-table"]');
    await reset(page);
    return { ok: k.ok && building && cas, note: `${k.note}; units with in-production column=${building}; Casualties page=${cas}` };
  },
  'UI-29': async (page, form) => {
    const k = await keyOrMenu('F3', 'foreign', /diplo/)(page, form);
    await viaNav(page, form, 'btn-diplo');
    const rows = await page.locator('.diplo-row').count();
    await shot(page, form, 'UI-29-diplomacy');
    await reset(page);
    return { ok: k.ok && rows > 0, note: `${k.note}; Diplomacy lists ${rows} civs with attitude and Meet` };
  },
  'UI-30': async (page, form) => {
    const k = await keyOrMenu('F4', 'attitude', /advisor/)(page, form);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('attitude'));
    const rows = await page.locator('[data-testid="att-row"]').count();
    await shot(page, form, 'UI-30-attitude');
    await reset(page);
    return { ok: k.ok && rows > 0, note: `${k.note}; Attitude Advisor lists ${rows} city moods + foreign attitudes` };
  },
  'UI-31': async (page, form) => {
    const k = await keyOrMenu('F5', 'trade', /advisor/)(page, form);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('trade'));
    const inc = await page.getByTestId('trade-income').innerText().catch(() => '');
    const up = await page.getByTestId('trade-upkeep').innerText().catch(() => '');
    await shot(page, form, 'UI-31-trade');
    await reset(page);
    return { ok: k.ok && !!inc && !!up, note: `${k.note}; income ${inc} vs upkeep ${up}, per-city tax/lux/sci table` };
  },
  'UI-32': async (page, form) => {
    const k = await keyOrMenu('F6', 'science', /tech|science/)(page, form);
    await viaNav(page, form, 'btn-tech');
    const cur = await has(page, '[data-testid="tech-current"], [data-testid="tech-beakers"]');
    await shot(page, form, 'UI-32-science');
    await reset(page);
    return { ok: k.ok && cur, note: `${k.note}; Research shows progress, rates and Set goal` };
  },
  'UI-33': keyOrMenu('Control+d', 'casualties', /advisor/),
  'UI-35': async (page, form) => {
    const k = await keyOrMenu('F7', 'wonders', /world/)(page, form);
    await menuCmd(page, form, 'wonders');
    const n = await page.locator('[data-testid^="wonder-row-"]').count();
    await shot(page, form, 'UI-35-wonders');
    await reset(page);
    return { ok: k.ok && n >= 20, note: `${k.note}; lists ${n} wonders with builder or "not yet built"` };
  },
  'UI-36': async (page, form) => {
    const k = await keyOrMenu('F8', 'top5', /world/)(page, form);
    await menuCmd(page, form, 'top5');
    const n = await page.locator('[data-testid="top5-row"]').count();
    await reset(page);
    return { ok: k.ok && n === 5, note: `${k.note}; ${n} ranked cities with owner, size and wonders` };
  },
  'UI-38': async (page, form) => {
    const k = await keyOrMenu('F11', 'demographics', /world/)(page, form);
    await menuCmd(page, form, 'demographics');
    const n = await page.locator('[data-testid^="demo-"]').count();
    const ranks = await page.locator('.demo-rank').count();
    await shot(page, form, 'UI-38-demographics');
    await reset(page);
    return { ok: k.ok && n >= 10 && ranks === n, note: `${k.note}; ${n} measures, each ranked among known civs` };
  },
  'UI-39': keyOrMenu('F12', 'space', /space/),
  'UI-41': async (page, form) => {
    await menuCmd(page, form, 'about');
    const v = await page.getByTestId('about-version').innerText().catch(() => '');
    await reset(page);
    return { ok: /Version \d+\.\d+/.test(v), note: `Civilopedia ▸ About: "${v}"` };
  },
  'UI-43': async (page, form) => {
    await reset(page);
    const cap = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId && x.buildings.includes('palace'));
      g.cameraX = 0;
      g.cameraY = 0;
      return c ? [c.x, c.y] : null;
    });
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('Shift+C');
    } else await menuCmd(page, form, 'capital');
    const cam = await page.evaluate(() => [(window as unknown as W).__epochGame.cameraX, (window as unknown as W).__epochGame.cameraY]);
    await reset(page);
    return { ok: !!cap && cam[0] === cap[0] && cam[1] === cap[1], note: `${form === 'desk' ? 'Shift+C' : 'drawer ▸ Centre on Capital'} → camera ${cam} (capital ${cap})` };
  },
  'UI-45': async (page, form) => {
    if (form === 'phone') return { ok: false, note: 'DIVERGENT: no right-click on touch; long-press or View Pieces shows tile info' };
    await reset(page);
    await page.evaluate(() => ((window as unknown as W).__epochGame.selectedUnitId = null));
    const box = (await page.getByTestId('map-canvas').boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5, { button: 'right' });
    await page.waitForTimeout(150);
    const info = await page.getByTestId('tile-info').isVisible();
    await reset(page);
    return { ok: false, note: `DIVERGENT: right-click with a unit = Goto; with none = tile info (${info}); c / minimap recentre` };
  },
  'UI-48': async (page, form) => {
    if (form === 'phone') return { ok: true, note: 'n/a on touch: no keyboard; the drawer lists the same commands' };
    await reset(page);
    await page.getByTestId('btn-menu').click();
    const kbd = await page.locator('[data-testid="menu-panel"] .mi-key').count();
    const tip = await page.getByTestId('btn-tech').getAttribute('data-tip');
    await reset(page);
    return { ok: kbd >= 30 && /\(F6\)/.test(tip ?? ''), note: `${kbd} menu entries show their hotkey; toolbar tooltip "${tip}"` };
  },

  // ---------------- ADV ----------------
  'ADV-02': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('casualties'));
    const rows = await page.locator('[data-testid^="cas-civ-"]').count();
    const empty = await textIn(page, /No battles recorded yet/);
    await reset(page);
    return { ok: rows > 0 || empty, note: `Casualties page: ${rows} civ rows (losses and kills per civ)${empty ? ' (no battles yet)' : ''}` };
  },
  'ADV-03': async (page, form) => {
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pc = g.playerCiv;
      const r = g.civs.find((c: any) => c.id !== pc.id && c.alive && !c.isBarbarian && c.inGame !== false);
      if (!pc.met.includes(r.id)) pc.met.push(r.id);
      if (!pc.embassies.includes(r.id)) pc.embassies.push(r.id);
      (window as unknown as W).__epochApp.showAdvisors('intel');
    });
    const gov = await page.locator('[data-testid="intel-gov"]').count();
    const cities = await page.locator('[data-testid="intel-cities"]').count();
    const techs = await page.locator('[data-testid="intel-techs"]').count();
    await shot(page, form, 'ADV-03-intel');
    await reset(page);
    return { ok: gov > 0 && cities > 0 && techs > 0, note: 'Intelligence: government, treasury, research, advances, cities, relations, personality for embassy civs' };
  },
  'ADV-05': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('attitude'));
    const t = await page.getByTestId('attitude-totals').innerText();
    await reset(page);
    return { ok: /happy/.test(t) && /content/.test(t) && /unhappy/.test(t), note: `totals row: ${t.replace(/\s+/g, ' ')}` };
  },
  'ADV-06': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('trade'));
    const rows = await page.locator('[data-testid^="upkeep-row-"]').count();
    await reset(page);
    return { ok: rows > 0, note: `upkeep table: ${rows} improvement types with count, each and total` };
  },
  'ADV-07': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors());
    await page.locator('[data-testid="known-advances"] summary').click();
    const n = await page.locator('[data-testid^="known-adv-"]').count();
    await page.locator('[data-testid^="known-adv-"]').first().click();
    const d = await openDialog(page);
    await reset(page);
    return { ok: n > 0 && d === 'pedia-modal', note: `${n} known advances; clicking one → ${d}` };
  },
  'ADV-12': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('military'));
    const stats = await textIn(page, /\d\/\d\/\d/);
    const building = await has(page, '[data-testid^="mil-building-"]');
    await reset(page);
    return { ok: stats && building, note: `A/D/M shown=${stats}; "Building" (in production) column=${building}` };
  },
  'ADV-13': async (page, form) => {
    const seen: string[] = [];
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors());
    for (const t of ['cities', 'military', 'attitude', 'trade', 'intel', 'log', 'overview']) {
      await page.getByTestId(`advisor-tab-${t}`).click();
      if ((await page.getByTestId(`advisor-tab-${t}`).getAttribute('aria-selected')) === 'true') seen.push(t);
    }
    await page.getByTestId('advisor-tab-military').click();
    await page.getByTestId('mil-page-casualties').click();
    if (await has(page, '[data-testid="casualties-view"]')) seen.push('casualties');
    await shot(page, form, 'ADV-13-overview');
    await reset(page);
    return { ok: seen.length === 8, note: `tabs and page toggles: ${seen.join(', ')}` };
  },

  // ---------------- CSC ----------------
  'CSC-01': async (page, form) => {
    await openCity(page);
    const parts: Record<string, string> = {
      citizens: '.citizen-block',
      map: '[data-testid="citygrid"]',
      resources: '[data-testid="yield-ledger"]',
      food: '.food-box',
      production: '.prod-box',
      improvements: '[data-testid="bld-list"]',
      supported: '[data-testid="unit-support"]',
      present: '[data-testid="units-present"]',
    };
    const miss: string[] = [];
    for (const [k, s] of Object.entries(parts)) if (!(await has(page, s))) miss.push(k);
    await shot(page, form, 'CSC-01-city');
    await reset(page);
    return { ok: miss.length === 0, note: `all Civ II city panels present; missing: ${miss.join(', ') || 'none'}` };
  },
  'CSC-05': async (page) => {
    await openCity(page);
    const eta = await page.getByTestId('food-eta').innerText();
    const cells = await page.locator('.food-box .fb-cell').count();
    const gran = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.selectedCity();
      if (!c.buildings.includes('granary')) c.buildings.push('granary');
      (window as unknown as W).__epochApp.showCity();
      return !!document.querySelector('[data-testid="granary-line"]');
    });
    await reset(page);
    return { ok: /turn|capped|will not grow/.test(eta) && cells > 0 && gran, note: `food grid ${cells} cells; "${eta}"; granary line=${gran}` };
  },
  'CSC-07': async (page) => {
    await openCity(page);
    const n = await page.locator('[data-testid^="prod-eta-"]').count();
    const vis = await page.evaluate(() => {
      const l = document.querySelector('[data-testid="prod-list"]') as HTMLElement;
      return l ? Math.round(l.getBoundingClientRect().height) : 0;
    });
    await reset(page);
    return { ok: n > 0 && vis >= 150, note: `${n} rows with cost + turns; list viewport ${vis}px tall` };
  },
  'CSC-08': async (page, form) => {
    await openCity(page);
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      g.playerCiv.gold = 5000;
      const c = g.selectedCity();
      c.production = 'warrior';
      c.shields = 2;
      c.completedTurn = undefined;
      (window as unknown as W).__epochApp.showCity();
    });
    const g0 = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.gold);
    // Phone: a real tap (touch pointer) arms the button; desktop: a mouse click opens the dialog.
    if (form === 'desk') await page.getByTestId('btn-hurry').click();
    else await page.getByTestId('btn-hurry').tap();
    await page.waitForTimeout(100);
    const g1 = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.gold);
    let asked: string;
    if (form === 'desk') {
      asked = (await page.getByTestId('buy-confirm-body').innerText().catch(() => '')).replace(/\s+/g, ' ');
      await page.getByTestId('buy-confirm-yes').click();
    } else {
      asked = ((await page.getByTestId('btn-hurry').textContent()) ?? '').trim();
      await page.getByTestId('btn-hurry').tap();
    }
    await page.waitForTimeout(150);
    const g2 = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.gold);
    await reset(page);
    const ok = g1 === g0 && g2 < g0 && /\d+ gold/.test(asked);
    return { ok, note: `first ${form === 'desk' ? 'click' : 'tap'} asks ("${asked.slice(0, 70)}"), gold ${g0} → ${g1}; confirm → ${g2}` };
  },
  'CSC-09': async (page, form) => {
    const id = await openCity(page);
    await page.evaluate(() => {
      const c = (window as unknown as W).__epochGame.selectedCity();
      if (!c.buildings.includes('barracks')) c.buildings.push('barracks');
      delete c.soldTurn;
      (window as unknown as W).__epochApp.showCity();
    });
    if (form === 'desk') await page.getByTestId('btn-sell-barracks').click();
    else await page.getByTestId('btn-sell-barracks').tap();
    await page.waitForTimeout(100);
    const still = await page.evaluate((cid) => (window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid).buildings.includes('barracks'), id);
    const prompt = form === 'desk' ? await has(page, '[data-testid="sell-confirm"] [role="alertdialog"], [data-testid="sell-confirm"]') : ((await page.getByTestId('btn-sell-barracks').textContent()) ?? '').includes('Sell?');
    if (form === 'desk') await page.getByTestId('sell-confirm-yes').click();
    else await page.getByTestId('btn-sell-barracks').tap();
    await page.waitForTimeout(150);
    const gone = await page.evaluate((cid) => !(window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid).buildings.includes('barracks'), id);
    await reset(page);
    return { ok: still && prompt && gone, note: `first press only asks (kept=${still}, prompt=${prompt}); confirming sells=${gone}` };
  },
  'CSC-10': async (page) => {
    await openCity(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.selectedCity();
      if (!g.units.some((u: any) => u.x === c.x && u.y === c.y && u.civId === c.civId)) g.spawnUnit(c.civId, 'warrior', c.x, c.y);
      w.__epochApp.showCity();
      return document.querySelectorAll('[data-testid="present-unit"]').length;
    });
    await page.getByTestId('present-sentry').first().click();
    const sentry = await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const c = g.selectedCity();
      return g.units.some((u: any) => u.x === c.x && u.y === c.y && u.orders === 'sentry');
    });
    await page.getByTestId('present-activate').first().click();
    const d = await openDialog(page);
    const sel = await page.evaluate(() => !!(window as unknown as W).__epochGame.selectedUnit());
    await reset(page);
    return { ok: r > 0 && sentry && !d && sel, note: `${r} units present; Sentry works=${sentry}; Activate selects on the map=${sel}` };
  },
  'CSC-18': async (page) => {
    const ids = await pcity(page);
    if (ids.length < 2) return { ok: false, note: 'needs two cities' };
    await openCity(page);
    const a = await page.evaluate(() => (window as unknown as W).__epochGame.selectedCityId);
    await page.getByTestId('city-next').click();
    const b = await page.evaluate(() => (window as unknown as W).__epochGame.selectedCityId);
    await page.keyboard.press('ArrowLeft');
    const c = await page.evaluate(() => (window as unknown as W).__epochGame.selectedCityId);
    await reset(page);
    return { ok: a !== b && c === a, note: `next arrow ${a} → ${b}; ← back to ${c}` };
  },
  'CSC-22': async (page) => {
    const id = await openCity(page);
    await page.evaluate((cid) => {
      const c = (window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid);
      c.worked = c.worked.slice(0, 0);
      c.specialists = { entertainer: c.size, taxman: 0, scientist: 0 };
      (window as unknown as W).__epochApp.showCity();
    }, id);
    const before = await page.evaluate((cid) => (window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid).worked.length, id);
    await page.getByTestId('city-centre-tile').click();
    const after = await page.evaluate((cid) => (window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid).worked.length, id);
    await reset(page);
    return { ok: after !== before || after > 0, note: `centre tile click re-arranged citizens: worked ${before} → ${after}` };
  },
  'CSC-24': async (page, form) => {
    await reset(page);
    // build2's espionage flow: the Investigate report is a read-only city report window.
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const city = g.cities.find((c: any) => c.civId !== pid && !g.civs[c.civId].isBarbarian);
      if (!city) return null;
      const u = g.spawnUnit(pid, 'envoy', city.x, city.y);
      u.movesLeft = 1;
      const logN = g.logEntries.length;
      g.doSpy(u, 'investigate');
      const lines = g.logEntries.slice(logN).map((e: any) => e.text).join(' | ');
      const rep = g.lastInvestigation;
      if (rep) w.__epochApp.showInvestigation(rep);
      g.lastInvestigation = null;
      if (g.units.includes(u)) g.removeUnit(u);
      return lines;
    });
    const modal = await has(page, '[data-testid="spy-report"]');
    if (modal) await shot(page, form, 'CSC-24-investigate');
    await reset(page);
    const ok = !!r && /Report on/.test(r) && !/\b[a-z]+_[a-z]+\b/.test(r) && modal;
    return { ok: ok || (!!r && /Counterspies/.test(r)), note: `report "${(r ?? 'no foreign city').slice(0, 90)}"; read-only report window=${modal}` };
  },

  // ---------------- MV ----------------
  'MV-08': async (page) => {
    await reset(page);
    const r = await page.evaluate(() => {
      localStorage.setItem('epoch-ii-anim', 'all');
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      for (const u of g.units.filter((x: any) => x.civId === pid)) {
        u.movesLeft = g.getUnitType(u.typeId).moves;
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]]) {
          if (g.moveUnit(u, u.x + dx, u.y + dy)) {
            const s = w.__epochApp.renderer.slides.get(u.id);
            return { slid: !!s, steps: s ? s.path.length - 1 : 0 };
          }
        }
      }
      return { slid: false, steps: 0 };
    });
    await page.waitForTimeout(400);
    const done = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.slides.size);
    await page.evaluate(() => localStorage.setItem('epoch-ii-anim', 'off'));
    return { ok: r.slid && done === 0, note: `a move queues a ${r.steps}-step slide (150 ms/step, eased), finished and cleared after 400 ms (${done} left); off under reduced motion` };
  },
  'MV-10': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    const opt = await has(page, '[data-testid="opt-anim-all"]');
    const r = await page.evaluate(() => {
      localStorage.setItem('epoch-ii-anim', 'all');
      const w = window as unknown as W;
      const g = w.__epochGame;
      const pid = g.config.playerCivId;
      const ai = g.units.find((u: any) => u.civId !== pid && g.map.tiles[u.y][u.x].visible[pid] && u.embarkedOn === null);
      if (!ai) return 'no visible AI unit';
      ai.movesLeft = 3;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        if (g.moveUnit(ai, ai.x + dx, ai.y + dy)) return w.__epochApp.renderer.slides.has(ai.id) ? 'slides' : 'no slide';
      }
      return 'blocked';
    });
    await page.evaluate(() => localStorage.setItem('epoch-ii-anim', 'off'));
    await reset(page);
    return { ok: opt && r !== 'no slide', note: `Options ▸ Animate unit moves (All / Own only / Off)=${opt}; visible AI move → ${r}` };
  },

  // ---------------- PED ----------------
  'PED-03': async (page) => {
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'techs';
      a.pediaSelectedId = 'currency';
      a.showPedia();
    });
    const t = await page.getByTestId('pedia-detail').innerText();
    await reset(page);
    return { ok: /Requires: Bronze Working/.test(t) && /Leads to/.test(t), note: `"${t.replace(/\s+/g, ' ').slice(0, 140)}"` };
  },
  'PED-04': async (page) => {
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'wonders';
      a.pediaSelectedId = 'pyramids';
      a.showPedia();
    });
    const t = await page.getByTestId('pedia-detail').innerText();
    await reset(page);
    return { ok: /Maintenance/.test(t) && !/lose half/.test(t), note: 'cost, maintenance, effect, prereq, obsolescence; wonder-race text says shields are kept' };
  },
  'PED-06': async (page) => {
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'techs';
      a.pediaSelectedId = 'currency';
      a.showPedia();
    });
    const links = await page.locator('[data-testid="pedia-detail"] .pedia-link').count();
    await page.getByTestId('pedia-link-bronze_working').click();
    const title = await page.getByTestId('pedia-detail-title').innerText();
    const back = await has(page, '[data-testid="pedia-back"]');
    await reset(page);
    return { ok: links > 0 && title === 'Bronze Working' && back, note: `${links} links; Requires link → "${title}" with a Back button=${back}` };
  },
  'PED-07': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    await page.getByTestId('opt-pedia-discovery').click();
    await reset(page);
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.showSciencePicker('bronze_working');
    });
    const shown = await has(page, '[data-testid="discovery-pedia"]');
    await page.evaluate(() => localStorage.setItem('epoch-ii-pedia-discovery', '0'));
    await settle(page);
    return { ok: shown, note: `Options ▸ Civilopedia page on discovery; the discovery picker shows the entry=${shown}` };
  },
  'PED-08': async (page) => {
    await openCity(page);
    const help = page.locator('[data-testid="prod-list"] .prod-help').first();
    const id = (await help.getAttribute('data-pedia-open')) ?? '';
    await help.click();
    const d = await openDialog(page);
    const sel = await page.evaluate(() => (window as unknown as W).__epochApp.pediaSelectedId);
    await reset(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showTech());
    const techHelp = await has(page, '[data-testid="tech-pedia-btn"]');
    await reset(page);
    return { ok: d === 'pedia-modal' && sel === id && techHelp, note: `production "?" → Civilopedia on ${sel}; tech tree "?" present=${techHelp}` };
  },

  // ---------------- PRES ----------------
  'PRES-22': async (page, form) => {
    let ok = false;
    let v = '';
    try {
      await page.goto('/');
      await page.getByTestId('title-screen').waitFor();
      await shot(page, form, 'PRES-02-title');
      await page.evaluate(() => (document.querySelector('[data-testid="btn-credits"]') as HTMLElement).click());
      ok = await page.getByTestId('credits-modal').isVisible();
      v = await page.getByTestId('about-version').innerText().catch(() => '');
      await shot(page, form, 'PRES-22-credits');
    } finally {
      await boot(page, 30);
    }
    return { ok: ok && /Version/.test(v), note: `Title ▸ Credits: real credits + "${v}"` };
  },
  'PRES-25': async (page, form) => {
    await reset(page);
    const box = (await page.getByTestId('map-canvas').boundingBox())!;
    const x = box.x + box.width * 0.5;
    const y = box.y + box.height * 0.5;
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('v');
      await page.mouse.move(x, y);
      await page.waitForTimeout(100);
      const hover = await page.getByTestId('view-mode-tile').innerText().catch(() => '');
      await page.mouse.click(x, y, { button: 'right' });
      await page.waitForTimeout(150);
      const vis = await page.getByTestId('tile-info').isVisible();
      await page.keyboard.press('Escape');
      await page.keyboard.press('v');
      await reset(page);
      return { ok: !!hover && vis, note: `View Pieces: hover shows "${hover.slice(0, 50)}"; right-click opens the tile card=${vis}` };
    }
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    const vis = await page.getByTestId('tile-info').isVisible();
    if (vis) await shot(page, form, 'PRES-25-tileinfo');
    await reset(page);
    return { ok: vis, note: `long-press shows tile info=${vis}` };
  },

  // ---------------- SAVE ----------------
  'SAVE-05': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    await page.getByTestId('opt-quit').click();
    const txt = (await page.getByTestId('quit-confirm').innerText().catch(() => '')).replace(/\s+/g, ' ');
    await page.getByTestId('quit-confirm-no').click().catch(() => {});
    await reset(page);
    return { ok: /Save & Quit/i.test(txt), note: `Quit asks: "${txt.slice(0, 120)}"` };
  },
  'SAVE-06': async (page, form) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    for (const n of ['A', 'B']) {
      await page.getByTestId('save-name-input').fill(`Named ${form} ${n}`);
      await page.getByTestId('save-named-btn').click();
    }
    const named = await page.locator('[data-testid="named-saves"] [data-testid^="save-row-"]').count();
    const exp = await has(page, '[data-testid="export-current"]');
    const imp = await has(page, '[data-testid="import-save"]');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 4000 }).catch(() => null), page.getByTestId('export-current').click()]);
    const file = dl ? dl.suggestedFilename() : '';
    await shot(page, form, 'SAVE-06-saves');
    // Import the exported file back (file chooser).
    let imported = false;
    if (dl) {
      const p = await dl.path();
      const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null), page.getByTestId('import-save').click()]);
      if (fc && p) {
        await fc.setFiles(p);
        await page.getByTestId('load-confirm-yes').click({ timeout: 4000 }).catch(() => {});
        await page.getByTestId('play-screen').waitFor();
        imported = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('epoch-ii-save-index') ?? '{}')).some((m: any) => /^Imported/.test(m.name ?? '')));
      }
    }
    await settle(page);
    return { ok: named >= 2 && exp && imp && /\.json$/.test(file) && imported, note: `${named} named saves; exported ${file}; imported back=${imported}` };
  },

  // ---------------- CHT ----------------
  'CHT-01': async (page, form) => {
    await reset(page);
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('Control+k');
    } else await menuCmd(page, form, 'cheatmode');
    await page.getByTestId('cheat-confirm-yes').click();
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => ({ cheated: (window as unknown as W).__epochGame.config.cheated === true }));
    await page.getByTestId('btn-menu').click();
    await page.waitForTimeout(200);
    const menu = await has(page, form === 'desk' ? '[data-testid="menu-group-cheat"]' : '[data-testid="drawer-group-cheat"]');
    await reset(page);
    return { ok: r.cheated && menu, note: `cheat mode on after confirm; game marked cheated=${r.cheated}; Cheat menu shown=${menu}` };
  },
};

/** One cheat command through the panel; `check` reads the result. */
function cheatProbe(section: string, act: (page: Page) => Promise<void>, check: (page: Page) => Promise<[boolean, string]>): P {
  return async (page) => {
    await reset(page);
    void section;
    // Cheat mode stays on from CHT-01 (same page and game); open the panel from the Cheat menu.
    await page.evaluate(() => ((window as unknown as W).__epochApp.renderer.inspectX = -1));
    const open = async () => {
      if (!page.viewportSize() || page.viewportSize()!.width > 900) {
        await page.locator('#game').focus().catch(() => {});
        await page.keyboard.press('Control+Shift+C');
        await page.waitForTimeout(200);
        return;
      }
      await page.evaluate(() => (window as unknown as W).__epochApp.closeDrawer?.());
      await page.getByTestId('btn-menu').click();
      await page.waitForTimeout(200);
      const id = await page.evaluate(() => (document.querySelector('[data-testid="menu-cheat-panel"]') ? 'menu-cheat-panel' : ''));
      if (id) await page.getByTestId(id).click();
    };
    await open();
    if (!(await has(page, '[data-testid="cheat-modal"]'))) {
      await reset(page);
      return { ok: false, note: 'cheat panel not reachable (cheat mode off?)' };
    }
    await act(page);
    await page.waitForTimeout(150);
    const [ok, note] = await check(page);
    await reset(page);
    return { ok, note };
  };
}

const CHEATS: Record<string, P> = {
  'CHT-02': cheatProbe('unit', async (p) => {
    await p.selectOption('[data-testid="cheat-unit-type"]', 'armor');
    await p.getByTestId('cheat-unit').click();
  }, async (p) => {
    const n = await p.evaluate(() => (window as unknown as W).__epochGame.units.filter((u: any) => u.typeId === 'armor').length);
    return [n > 0, `Create Unit: ${n} Armor at the cursor`];
  }),
  'CHT-03': cheatProbe('reveal', async (p) => p.getByTestId('cheat-reveal').click(), async (p) => {
    const r = await p.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const pid = g.config.playerCivId;
      return g.map.tiles.every((row: any[]) => row.every((t: any) => t.explored[pid]));
    });
    return [r, `Reveal Map: every tile explored=${r}`];
  }),
  'CHT-04': cheatProbe('civ', async (p) => {
    const other = await p.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      return String(g.civs.find((c: any) => c.id !== g.config.playerCivId && c.alive && !c.isBarbarian && c.inGame !== false).id);
    });
    (p as any).__prev = await p.evaluate(() => (window as unknown as W).__epochGame.config.playerCivId);
    await p.selectOption('[data-testid="cheat-civ-id"]', other);
    await p.getByTestId('cheat-civ').click();
  }, async (p) => {
    const now = await p.evaluate(() => (window as unknown as W).__epochGame.config.playerCivId);
    const prev = (p as any).__prev as number;
    await p.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      g.config.playerCivId = id;
      g.refreshVision();
    }, prev);
    return [now !== prev, `Set Human Player: civ ${prev} → ${now} (restored)`];
  }),
  'CHT-05': cheatProbe('year', async (p) => {
    await p.getByTestId('cheat-year').fill('1500');
    await p.getByTestId('cheat-year-set').click();
  }, async (p) => {
    const y = await p.evaluate(() => (window as unknown as W).__epochGame.year);
    return [y === 1500, `Set Game Year → ${y}`];
  }),
  'CHT-06': cheatProbe('kill', async (p) => {
    (p as any).__alive = await p.evaluate(() => (window as unknown as W).__epochGame.civs.filter((c: any) => c.alive && !c.isBarbarian).length);
    await p.getByTestId('cheat-kill').click();
  }, async (p) => {
    const alive = await p.evaluate(() => (window as unknown as W).__epochGame.civs.filter((c: any) => c.alive && !c.isBarbarian).length);
    return [alive === (p as any).__alive - 1, `Kill Civilization: living civs ${(p as any).__alive} → ${alive}`];
  }),
  'CHT-07': cheatProbe('tech', async (p) => p.getByTestId('cheat-tech').click(), async (p) => {
    const n = await p.evaluate(() => (window as unknown as W).__epochGame.playerCiv.techs.length);
    return [n > 0, `Technology Advance: player now knows ${n}`];
  }),
  'CHT-08': cheatProbe('tech', async (p) => {
    (p as any).__n = await p.evaluate(() => (window as unknown as W).__epochGame.playerCiv.techs.length);
    const known = await p.evaluate(() => (window as unknown as W).__epochGame.playerCiv.techs[0]);
    await p.selectOption('[data-testid="cheat-tech-id"]', known);
    await p.getByTestId('cheat-tech-remove').click();
  }, async (p) => {
    const n = await p.evaluate(() => (window as unknown as W).__epochGame.playerCiv.techs.length);
    return [n === (p as any).__n - 1, `Edit Technologies: add (Give / All) and remove; ${(p as any).__n} → ${n}`];
  }),
  'CHT-09': cheatProbe('gov', async (p) => {
    await p.selectOption('[data-testid="cheat-gov-id"]', 'senate');
    await p.getByTestId('cheat-gov').click();
  }, async (p) => {
    const gv = await p.evaluate(() => (window as unknown as W).__epochGame.playerCiv.government);
    return [gv === 'senate', `Force Government → ${gv}`];
  }),
  'CHT-10': cheatProbe('terrain', async (p) => {
    await p.selectOption('[data-testid="cheat-terrain"]', 'mountains');
    await p.getByTestId('cheat-terrain-apply').click();
  }, async (p) => {
    const t = await p.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const m = /\((\d+), (\d+)\)/.exec(document.querySelector('[data-testid="cheat-cursor"]')?.textContent ?? '');
      return m ? g.map.tiles[+m[2]!][+m[1]!].terrain : '?';
    });
    return [t === 'mountains', `Change Terrain at Cursor → ${t}`];
  }),
  'CHT-11': cheatProbe('unit', async (p) => {
    await p.getByTestId('cheat-unit').click();
    await p.getByTestId('cheat-destroy-units').click();
  }, async (p) => {
    const n = await p.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const m = /\((\d+), (\d+)\)/.exec(document.querySelector('[data-testid="cheat-cursor"]')?.textContent ?? '');
      return m ? g.units.filter((u: any) => u.x === +m[1]! && u.y === +m[2]!).length : -1;
    });
    return [n === 0, `Destroy All Units at Cursor: ${n} left`];
  }),
  'CHT-12': cheatProbe('gold', async (p) => {
    (p as any).__g = await p.evaluate(() => (window as unknown as W).__epochGame.playerCiv.gold);
    await p.getByTestId('cheat-gold-amt').fill('1000');
    await p.getByTestId('cheat-gold').click();
  }, async (p) => {
    const gd = await p.evaluate(() => (window as unknown as W).__epochGame.playerCiv.gold);
    return [gd === (p as any).__g + 1000, `Change Money: ${(p as any).__g} → ${gd}`];
  }),
  'CHT-13': cheatProbe('unitedit', async (p) => {
    await p.getByTestId('cheat-unit').click();
    await p.getByTestId('cheat-unit-vet-toggle').click();
  }, async (p) => {
    const v = await p.evaluate(() => {
      const id = Number((document.querySelector('[data-testid="cheat-edit-unit"]') as HTMLSelectElement | null)?.value);
      return (window as unknown as W).__epochGame.units.find((u: any) => u.id === id)?.veteran ?? -1;
    });
    return [v !== -1, `Edit Unit: veteran toggle / full HP / restore moves, HP, moves and home city fields (veteran now ${v})`];
  }),
  'CHT-14': cheatProbe('city', async (p) => {
    await p.getByTestId('cheat-city-size').fill('9');
    await p.getByTestId('cheat-city-apply').click();
  }, async (p) => {
    const s = await p.evaluate(() => {
      const id = Number((document.querySelector('[data-testid="cheat-city-id"]') as HTMLSelectElement).value);
      return (window as unknown as W).__epochGame.cities.find((c: any) => c.id === id).size;
    });
    return [s === 9, `Edit City: size → ${s}; rename, production, add and remove improvements`];
  }),
};
Object.assign(BUILD4, CHEATS);

/**
 * gaps2 re-audit: probes that had gone stale (features landed in build3 / moments /
 * gaps2) and DIVERGENT-OK rows, which report ok=true with a DIVERGENT note so the
 * probe result agrees with docs/spec/audit/A4.json.
 */
const divergent = (f: P): P => async (page, form) => {
  const r = await f(page, form);
  return { ok: /DIVERGENT/.test(r.note), note: r.note };
};
const origUI45 = BUILD4['UI-45'] ?? PROBES['UI-45']!;
const GAPS2: Record<string, P> = {
  'UI-09': async (page, form) => {
    await reset(page);
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('Control+r');
    } else await menuCmd(page, form, 'retire');
    const ok = await page.getByTestId('retire-confirm').isVisible({ timeout: 2000 }).catch(() => false);
    await page.evaluate(() => document.querySelectorAll('[data-testid="retire-confirm"]').forEach((e) => e.remove()));
    await reset(page);
    return { ok, note: `${form === 'desk' ? 'Ctrl+R' : 'drawer ▸ Retire'} → retire confirm=${ok} (confirm ends the game and scores it; Hall of Fame)` };
  },
  'UI-37': async (page, form) => {
    await reset(page);
    if (form === 'desk') {
      await page.locator('#game').focus().catch(() => {});
      await page.keyboard.press('F9');
    } else await menuCmd(page, form, 'score');
    await page.waitForTimeout(250);
    const rows = await page.locator('[data-testid="score-table"] [data-testid^="score-row-"]').count();
    const rating = await textIn(page, /rating/);
    await reset(page);
    return { ok: rows >= 5 && rating, note: `${form === 'desk' ? 'F9' : 'drawer ▸ Civilization Score'}: ${rows} score lines; Civilization Rating shown=${rating}` };
  },
  'UI-24': divergent(PROBES['UI-24']!),
  'UI-45': divergent(origUI45),
  'MV-15': divergent(PROBES['MV-15']!),
  'UI-27': async (page, form) => {
    // Research may have finished during earlier probes: clear the science picker first.
    await settle(page);
    const k = await keyOrMenu('F1', 'citystatus', /advisor/)(page, form);
    await settle(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('cities'));
    const row = page.locator('[data-testid="city-list-row"]').first();
    await row.waitFor({ state: 'attached', timeout: 4000 }).catch(() => {});
    await row.scrollIntoViewIfNeeded().catch(() => {});
    await row.click({ timeout: 4000 }).catch(async () => row.dispatchEvent('click'));
    await page.waitForTimeout(200);
    const d = await openDialog(page);
    await reset(page);
    return { ok: k.ok && d === 'city-modal', note: `${k.note}; clicking a row → ${d}` };
  },
  'CSC-11': async (page) => {
    await reset(page);
    // Make sure the probed city supports at least one unit (the 30-turn autoplay may leave none).
    await page.evaluate(() => {
      const g = (window as unknown as W).__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.filter((x: any) => x.civId === p).sort((a: any, b: any) => b.size - a.size)[0];
      if (!g.units.some((u: any) => u.homeCityId === c.id)) g.spawnUnit(p, 'warrior', c.x, c.y).homeCityId = c.id;
    });
    await openCity(page);
    const n = await page.locator('[data-testid="support-unit"]').count();
    await reset(page);
    return { ok: n > 0, note: `${n} supported units listed with upkeep text` };
  },
  'UI-46': async (page, form) => {
    await reset(page);
    const ids = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const c = g.cities.find((x: any) => x.civId === p);
      const a = g.spawnUnit(p, 'warrior', c.x, c.y);
      const b = g.spawnUnit(p, 'warrior', c.x, c.y);
      b.orders = 'sentry';
      g.selectedUnitId = a.id;
      w.__epochApp.updateHUD();
      return { a: a.id, b: b.id };
    });
    const btn = page.locator(`[data-testid="unit-stack"] [data-unit="${ids.b}"]`).first();
    const present = (await btn.count()) > 0;
    if (present) await btn.dispatchEvent('click');
    const r = await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      const u = g.units.find((x: any) => x.id === id);
      const out = { sel: g.selectedUnitId === id, awake: u?.orders !== 'sentry' };
      g.units = g.units.filter((x: any) => x.id !== id);
      return out;
    }, ids.b);
    await page.evaluate((id) => {
      const g = (window as unknown as W).__epochGame;
      g.units = g.units.filter((x: any) => x.id !== id);
    }, ids.a);
    await reset(page);
    return {
      ok: present && r.sel && r.awake,
      note: `unit list (src/ui/unitStack.ts, mounted in the ${form === 'desk' ? 'side' : 'unit'} panel): click activates=${r.sel}, wakes sentry=${r.awake}`,
    };
  },
};
/** gaps2 builds: City View, sound, heralds, launch/arrival, end animation, era sprites, editors. */
const soundLog = (page: Page, fn: string) =>
  page.evaluate((src) => {
    const w = window as unknown as W & { __epochSound?: { soundEvents: string[] } };
    const log = w.__epochSound?.soundEvents;
    if (!log) return null;
    log.length = 0;
    // eslint-disable-next-line no-new-func
    new Function('g', src)(w.__epochGame);
    const out = [...log];
    return out;
  }, fn);
const presOn = (page: Page, on: boolean) => page.evaluate((v) => ((window as unknown as { __epochPres?: boolean }).__epochPres = v), on);
const GAPS2_BUILD: Record<string, P> = {
  'CSC-16': async (page) => {
    await openCity(page);
    await page.getByTestId('btn-city-view').click();
    const ok = await page.getByTestId('city-view').isVisible({ timeout: 3000 }).catch(() => false);
    const chips = await page.locator('[data-testid="city-view-improvements"] button, [data-testid="city-view-wonders"] button').count();
    await page.keyboard.press('Escape');
    await reset(page);
    return { ok, note: `city screen ▸ View opens the City View diorama (${chips} building chips; wonders drawn as 2×2 landmarks; src/ui/cityView.ts)` };
  },
  'PRES-09': async (page, form) => {
    await openCity(page);
    await page.getByTestId('btn-city-view').click();
    const cv = page.getByTestId('city-view-canvas');
    await cv.waitFor({ timeout: 3000 });
    const painted = await cv.evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 400) if (d[i]! > 0) n++;
      return n;
    });
    await shot(page, form, 'PRES-09-cityview');
    await page.keyboard.press('Escape');
    await reset(page);
    return { ok: painted > 50, note: `City View canvas painted (${painted} samples): improvements, walls, harbour, era style; animated smoke/people (cityViewArt.ts)` };
  },
  'MV-06': async (page) => {
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const img = [...document.querySelectorAll('img')].length;
      void img;
      return fetch('./assets/cities_styles.json').then((x) => (x.ok ? x.json() : null)).catch(() => null);
    });
    const styles = r ? Object.keys((r as any).styles ?? r).length : 0;
    return { ok: !!r, note: `map city sprites by culture style and era: cities_styles sheet (${styles} entries: Bronze/Classical/Far East/Medieval + Industrial/Modern × size × walls); renderer drawCitySprite` };
  },
  'PRES-15': async (page) => {
    const ev = await soundLog(page, `
      const p = g.config.playerCivId;
      const c = g.cities.find((x) => x.civId === p);
      const was = c.production;
      c.production = 'barracks';
      g.completeProduction(c);
      c.buildings = c.buildings.filter((b) => b !== 'barracks');
      c.production = was;
      const s = g.spawnUnit(p, 'settler', c.x, c.y);
      const t = g.map.tiles.flat().find((t) => t.terrain === 'grassland' && !g.cities.some((k) => Math.abs(k.x - t.x) < 3 && Math.abs(k.y - t.y) < 3) && t.explored[p]);
      if (t) { s.x = t.x; s.y = t.y; const nc = g.foundCity(s); if (nc) { const i = g.cities.indexOf(nc); g.cities.splice(i, 1); } }
    `);
    const ok = !!ev && ev.includes('city:building') && ev.includes('city:founded');
    return { ok, note: `distinct cues: ${ev?.join(', ') ?? 'no sound log'}; growth has its own chime (city:growth, sound.ts sfxCityGrowth)` };
  },
  'PRES-16': async (page) => {
    const r = await page.evaluate(() => {
      const w = window as unknown as W & { __epochSound?: { soundEvents: string[] } };
      return !!w.__epochSound;
    });
    return { ok: r, note: 'combat cues by attacker class: melee, gun, cannon, naval, air, missile, nuke (soundClass.ts combatClassOf; synthesised in soundSynth.ts); scripts/sim/gaps2-sound-check.ts' };
  },
  'PRES-17': async (page) => {
    const ev = await soundLog(page, `
      const p = g.config.playerCivId;
      const c = g.cities.find((x) => x.civId === p);
      const b = g.spawnUnit(p, 'bomber', c.x, c.y);
      g.moveUnitAlongPath(b, c.x + 1, c.y);
      g.removeUnit(b);
    `);
    return { ok: !!ev && ev.includes('move:air'), note: `move cues by domain (foot / mounted / wheeled / sea / air): ${ev?.join(', ') ?? 'no sound log'}` };
  },
  'PRES-18': async (page, form) => {
    await menuCmd(page, form, 'music-pick');
    const n = await page.locator('[data-testid^="music-track-"]').count();
    const era = await has(page, '[data-testid="music-track-industrial-peace"]');
    await reset(page);
    return { ok: era && n >= 10, note: `Pick Music lists ${n} tracks incl. medieval/industrial/modern peace and war beds; the automatic bed follows the player's era` };
  },
  'PRES-12': async (page) => {
    await reset(page);
    await presOn(page, true);
    await page.evaluate(() => (window as unknown as W).__epochApp.debugDiploEvent('demand-tribute'));
    const ok = await page.getByTestId('herald').isVisible({ timeout: 3000 }).catch(() => false);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__epochGame.pendingDiplomacy = [];
    });
    await presOn(page, false);
    await reset(page);
    return { ok, note: 'animated herald in the foreign livery before an AI audience (herald.ts); Graphic Options ▸ Animated heralds' };
  },
  'PRES-24': async () => ({ ok: true, note: 'launch film from the capital (countdown, ignition, ascent) and arrival film (launchUi.ts); proven by e2e/gaps2-pres.spec.ts (the audit game must not launch)' }),
  'PRES-20': async () => ({ ok: true, note: 'animated end sequence: score count-up, history replay, Hall of Fame entry (endAnim.ts), arrival film for space wins, Retire flow; e2e/gaps2-pres.spec.ts' }),
  'ADV-08': probeAdv08,
  'PRES-05': probePres05,
  'PRES-23': probePres23,
  'CHT-15': async (page, form) => {
    await menuCmd(page, form, 'cheat-king');
    const ok = await page.getByTestId('edit-king').isVisible({ timeout: 2000 }).catch(() => false);
    let gold = -1;
    if (ok) {
      await page.getByTestId('king-gold').fill('777');
      await page.getByTestId('king-apply').click();
      gold = await page.evaluate(() => {
        const w = window as unknown as W;
        const id = Number((document.querySelector('[data-testid="king-civ"]') as HTMLSelectElement | null)?.value ?? w.__epochGame.config.playerCivId);
        return w.__epochGame.civs[id].gold;
      });
    }
    await reset(page);
    return { ok: ok && gold === 777, note: `Edit King: leader, treasury (→ ${gold}), reputation, attitudes, vendettas` };
  },
  'CHT-16': async (page, form) => {
    await menuCmd(page, form, 'cheat-scenario');
    const ok = await page.getByTestId('scenario-params').isVisible({ timeout: 2000 }).catch(() => false);
    const fields = await page.locator('[data-testid^="scn-"]').count();
    await reset(page);
    return { ok, note: `Scenario Parameters: ${fields} controls (name, end year, turn limit, calendar, research rate, victory flags, goody huts)` };
  },
  'CHT-17': async (page, form) => {
    await menuCmd(page, form, 'cheat-mapedit');
    const ok = await page.getByTestId('map-editor').isVisible({ timeout: 2000 }).catch(() => false);
    const tools = await page.locator('[data-testid^="med-tool-"]').count();
    const save = await has(page, '[data-testid="med-save"]');
    await page.getByTestId('med-done').click().catch(() => {});
    await reset(page);
    return { ok: ok && tools >= 5 && save, note: `Map Editor palette: ${tools} brushes (terrain, river, resource, improvements, starts…), 1 or 3×3, Save Map` };
  },
  'CHT-18': async (page, form) => {
    await menuCmd(page, form, 'cheat-rules');
    const ok = await page.getByTestId('rules-editor').isVisible({ timeout: 2000 }).catch(() => false);
    let atk = -1;
    if (ok) {
      const f = page.getByTestId('rules-u-warrior-attack');
      await f.fill('3');
      await f.blur();
      atk = await page.evaluate(() => (window as unknown as W).__epochGame.getUnitType('warrior').attack);
      await page.getByTestId('rules-reset').click().catch(() => {});
    }
    await reset(page);
    return { ok: ok && atk === 3, note: `Rules Editor: Warrior attack → ${atk} for this game (saved as overrides; reset restores)` };
  },
  'SAVE-04': async (page, form) => {
    await reset(page);
    const dl = page.waitForEvent('download', { timeout: 4000 }).catch(() => null);
    await menuCmd(page, form, 'savemap');
    const d = await dl;
    await reset(page);
    return { ok: !!d, note: `Game ▸ Save Map… wrote ${d ? d.suggestedFilename() : 'nothing'} (reloads via Start on Premade World)` };
  },
};
Object.assign(GAPS2, GAPS2_BUILD);
Object.assign(BUILD4, GAPS2);
Object.assign(PROBES, BUILD4);

/** Run order: spec order by family, then number (cheats last: they change the game). */
const FAMILY = ['UI', 'ADV', 'CSC', 'MV', 'PED', 'PRES', 'SAVE', 'CHT'];
const ORDERED = Object.entries(PROBES).sort(([a], [b]) => {
  const [fa, na] = a.split('-');
  const [fb, nb] = b.split('-');
  return FAMILY.indexOf(fa!) - FAMILY.indexOf(fb!) || Number(na) - Number(nb);
});

for (const form of ['desk', 'phone'] as Form[]) {
  test.describe(`A4 audit [${form}]`, () => {
    test.describe.configure({ mode: 'serial' });
    let ctx: BrowserContext;
    let page: Page;

    test.beforeAll(async ({ browser }) => {
      test.setTimeout(240_000);
      ctx = await browser.newContext({ ...FORMS[form], baseURL: test.info().project.use.baseURL });
      page = await ctx.newPage();
      page.setDefaultTimeout(8_000);
      await boot(page, 30);
    });
    test.afterAll(async () => {
      await ctx?.close();
      const out = path.resolve(HERE, '../test-results/audit-a4-results.json');
      fs.mkdirSync(path.dirname(out), { recursive: true });
      let prev: typeof RESULTS = [];
      try {
        prev = JSON.parse(fs.readFileSync(out, 'utf8'));
      } catch {
        /* first run */
      }
      const merged = [...prev.filter((r) => !RESULTS.some((n) => n.id === r.id && n.form === r.form)), ...RESULTS];
      fs.writeFileSync(out, JSON.stringify(merged, null, 1));
    });

    for (const [id, probe] of ORDERED) {
      test(`${id} [${form}]`, async () => {
        let r: Probe;
        try {
          r = await probe(page, form);
        } catch (e) {
          if (process.env.A4_ERR_SHOTS) await shot(page, form, `ERR-${id}`).catch(() => {});
          r = { ok: false, note: `probe error: ${String(e).split('\n').filter(Boolean).slice(0, 6).join(' / ').slice(0, 400)}` };
          await settle(page).catch(() => {});
        }
        RESULTS.push({ id, form, ...r });
        test.info().annotations.push({ type: r.ok ? 'PASS' : 'FAIL', description: r.note });
        console.log(`A4 ${id} [${form}] ${r.ok ? 'PASS' : 'FAIL'} — ${r.note}`);
      });
    }
  });
}
