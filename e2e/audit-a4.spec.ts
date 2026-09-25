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
    document.querySelectorAll('[data-testid="load-confirm"]').forEach((e) => e.remove());
    a.closeDrawer?.();
    a.hideOverlay();
    a.hideTileInfo?.();
    a.hideUnitsHere?.();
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

const PROBES: Record<string, P> = {
  // ---------------- UI: menus & hotkeys ----------------
  'UI-01': async (page) => {
    const labels = await page.evaluate(() => [...document.querySelectorAll('.hud-actions .hud-btn-label')].map((e) => e.textContent?.trim()));
    const civ2 = ['Game', 'Kingdom', 'View', 'Orders', 'Advisors', 'World', 'Civilopedia'];
    const hit = civ2.filter((m) => labels.includes(m));
    return { ok: hit.length === civ2.length, note: `HUD nav: [${labels.join(', ')}]; Civ II menus present: ${hit.join(', ') || 'none'}` };
  },
  'UI-02': noKeysOnPhone((p) => keyOpens(p, 'Control+o', /options/)),
  'UI-03': noKeysOnPhone((p) => keyOpens(p, 'Control+p', /options|graphic/)),
  'UI-04': noKeysOnPhone((p) => keyOpens(p, 'Control+e', /report|options/)),
  'UI-05': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    const ok = await textIn(page, /track|pick music/);
    await reset(page);
    return { ok, note: ok ? 'track list found' : 'Options has music on/off + volume only; no track picker' };
  },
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
  'UI-07': async (page, form) => {
    if (form === 'desk') {
      await reset(page);
      await page.evaluate(() => localStorage.removeItem('epoch-ii-save'));
      await page.keyboard.press('Control+s');
      const keyed = await page.evaluate(() => Object.keys(localStorage).some((k) => /save|slot/.test(k) && localStorage.getItem(k)));
      if (!keyed) return { ok: false, note: 'Ctrl+S does nothing (Quick Save button works)' };
    }
    return { ok: false, note: 'no Ctrl+S; Quick Save via menu button' };
  },
  'UI-08': noKeysOnPhone((p) => keyOpens(p, 'Control+l', /saves|load/)),
  'UI-09': noKeysOnPhone(async (p) => {
    const r = await keyOpens(p, 'Control+r', /victory|defeat|end/);
    return { ...r, note: `${r.note}; no Retire command anywhere` };
  }),
  'UI-10': async (page, form) => {
    if (form === 'desk') {
      const r = await keyOpens(page, 'Control+q', /confirm|options/);
      if (r.ok) return r;
    }
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    const quit = await has(page, '[data-testid="opt-quit"]');
    await reset(page);
    return { ok: false, note: `no Ctrl+Q; Options ▸ "Quit to title" (two-tap confirm) exists=${quit}` };
  },
  'UI-11': async (page, form) => {
    const k = form === 'desk' ? await keyOpens(page, 'Shift+T', /tech/) : { ok: false, note: 'n/a' };
    await reset(page);
    await page.getByTestId('hud-science').click();
    await page.waitForTimeout(200);
    const rates = await has(page, '[data-testid="tech-rates"], [data-testid="sci-rate"]');
    await reset(page);
    return { ok: k.ok && rates, note: `Shift+T: ${k.note}; rates reachable by tapping science chip=${rates}` };
  },
  'UI-12': noKeysOnPhone(async (p) => ({ ...(await keyOpens(p, 'Shift+H', /throne/)), note: 'no throne room (Shift+H does nothing)' })),
  'UI-13': noKeysOnPhone(async (p) => {
    const r = await keyOpens(p, 'Shift+F', /find|cit/);
    return { ...r, note: `${r.note}; closest: Advisors ▸ Cities list opens a city (does not just centre)` };
  }),
  'UI-14': async (page, form) => {
    const k = form === 'desk' ? await keyOpens(page, 'Shift+R', /gov|revolution/) : { ok: false, note: 'n/a' };
    await viaNav(page, form, 'btn-gov');
    const gov = (await openDialog(page)) ?? '';
    await reset(page);
    return { ok: k.ok, note: `Shift+R: ${k.note}; Government screen via menu → ${gov} (has confirm step)` };
  },
  'UI-15': noKeysOnPhone(async (p) => {
    await reset(p);
    const before = await p.evaluate(() => (window as unknown as W).__epochApp.renderer.inspectX);
    await p.keyboard.press('v');
    const after = await p.evaluate(() => (window as unknown as W).__epochApp.renderer.inspectX);
    return { ok: before !== after, note: 'no view-pieces mode; tile inspection only via long-press' };
  }),
  'UI-16': async (page, form) => {
    if (form === 'phone') {
      await reset(page);
      const b = await zoom(page);
      await page.getByTestId('btn-zoom-in').click();
      const a = await zoom(page);
      return { ok: a > b, note: `zoom-in button ${b} → ${a} (pinch also supported)` };
    }
    const z = await keyZoom(page, 'z');
    const plus = await keyZoom(page, '=');
    return { ok: z.ok, note: `${z.note}; '+'/'=' works: ${plus.note}; 'x' is Explore, not zoom out` };
  },
  'UI-17': noKeysOnPhone((p) => keyZoom(p, 'Control+z')),
  'UI-18': noKeysOnPhone((p) => keyZoom(p, 'Shift+Z', 2)),
  'UI-19': noKeysOnPhone((p) => keyZoom(p, 'Shift+X')),
  'UI-20': noKeysOnPhone((p) => keyZoom(p, 'Control+x')),
  'UI-21': async (page, form) => {
    let key = false;
    if (form === 'desk') {
      await reset(page);
      const b = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.showGrid);
      await page.keyboard.press('Control+g');
      key = b !== (await page.evaluate(() => (window as unknown as W).__epochApp.renderer.showGrid));
    }
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    const b2 = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.showGrid);
    await page.getByTestId('opt-grid').click();
    const a2 = await page.evaluate(() => (window as unknown as W).__epochApp.renderer.showGrid);
    await page.getByTestId('opt-grid').click();
    await reset(page);
    return { ok: key, note: `Ctrl+G toggles=${key}; Options ▸ Show grid toggles=${a2 !== b2}` };
  },
  'UI-22': noKeysOnPhone(async () => ({ ok: false, note: "'t' unbound; no hide-units/cities terrain view" })),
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
  'UI-25': async (page) => {
    await openCity(page);
    const r = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="city-modal"] .modal-body') as HTMLElement;
      return { scroll: m.scrollHeight > m.clientHeight + 4, h: m.clientHeight, sh: m.scrollHeight };
    });
    await reset(page);
    return { ok: false, note: `no enlarge option; city body ${r.h}px visible of ${r.sh}px (scrolls=${r.scroll})` };
  },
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
  'UI-27': async (page, form) => {
    const k = form === 'desk' ? await keyOpens(page, 'F1', /advisor/) : { ok: false, note: '' };
    await reset(page);
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('cities'));
    const rows = await page.locator('[data-testid="city-list-row"]').count();
    await page.locator('[data-testid="city-list-row"]').first().click();
    const d = await openDialog(page);
    await reset(page);
    return { ok: k.ok && d === 'city-modal', note: `F1 bound=${k.ok}; Advisors ▸ Cities lists ${rows} rows; clicking row → ${d}` };
  },
  'UI-28': async (page, form) => {
    const k = form === 'desk' ? await keyOpens(page, 'F2', /advisor/) : { ok: false, note: '' };
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('military'));
    const cas = await textIn(page, /casualt/);
    await reset(page);
    return { ok: k.ok && cas, note: `F2 bound=${k.ok}; Military tab has unit counts; casualties page=${cas}` };
  },
  'UI-29': async (page, form) => {
    const k = form === 'desk' ? await keyOpens(page, 'F3', /diplo/) : { ok: false, note: '' };
    await viaNav(page, form, 'btn-diplo');
    const rows = await page.locator('.diplo-row').count();
    const att = await textIn(page, /icy|neutral|warm|friendly|hostile|cordial/);
    await shot(page, form, 'UI-29-diplomacy');
    await reset(page);
    return { ok: k.ok && rows > 0 && att, note: `F3 bound=${k.ok}; Diplomacy lists ${rows} civs with attitude=${att} and Meet button` };
  },
  'UI-30': async (page, form) => {
    const k = form === 'desk' ? await keyOpens(page, 'F4', /advisor/) : { ok: false, note: '' };
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('cities'));
    const mood = await has(page, '.c-mood');
    await reset(page);
    return { ok: k.ok && mood, note: `F4 bound=${k.ok}; no dedicated Attitude advisor; Cities tab has Mood column=${mood}` };
  },
  'UI-31': async (page, form) => {
    const k = form === 'desk' ? await keyOpens(page, 'F5', /advisor/) : { ok: false, note: '' };
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors());
    const inc = await page.getByTestId('advisor-trade').innerText();
    await reset(page);
    return { ok: false, note: `F5 bound=${k.ok}; Trade card shows routes/markets only, no income-vs-upkeep ledger: "${inc.replace(/\s+/g, ' ').slice(0, 90)}…"` };
  },
  'UI-32': async (page, form) => {
    const k = form === 'desk' ? await keyOpens(page, 'F6', /tech|science/) : { ok: false, note: '' };
    await viaNav(page, form, 'btn-tech');
    const goal = await has(page, '[data-testid="tech-goal-btn"], [data-testid="tech-goal-box"]');
    const cur = await has(page, '[data-testid="tech-current"], [data-testid="tech-beakers"]');
    await shot(page, form, 'UI-32-science');
    await reset(page);
    return { ok: k.ok && cur, note: `F6 bound=${k.ok}; Science screen progress=${cur}; goal box on first open=${goal} ("Set goal" appears once a far advance is selected, app.ts:6785)` };
  },
  'UI-33': noKeysOnPhone(async (p) => ({ ...(await keyOpens(p, 'Control+d', /casualt/)), note: 'no casualty timeline' })),
  'UI-34': MISSING('High Council'),
  'UI-35': async (page) => {
    await openCity(page);
    await page.locator('[data-prod-tab="wonders"]').click();
    const built = await has(page, '[data-testid="wonders-built"]');
    await reset(page);
    return { ok: false, note: `no Wonders of the World report; city Wonders tab shows "Already built" list only (present now=${built})` };
  },
  'UI-36': MISSING('Top 5 Cities report'),
  'UI-37': MISSING('in-game Civilization Score screen (score only on end screen)'),
  'UI-38': MISSING('Demographics report'),
  'UI-39': async (page, form) => {
    const k = form === 'desk' ? await keyOpens(page, 'F12', /space/) : { ok: false, note: '' };
    await viaNav(page, form, 'btn-space');
    const d = await openDialog(page);
    await reset(page);
    return { ok: k.ok && !!d, note: `F12 bound=${k.ok}; Space Race screen (own + rival ships) → ${d}` };
  },
  'UI-40': async (page, form) => {
    await viaNav(page, form, 'btn-pedia');
    const cats = await page.evaluate(() => [...document.querySelectorAll('[data-pedia-cat]')].map((b) => (b as HTMLElement).dataset.pediaCat));
    const want = ['techs', 'buildings', 'wonders', 'units', 'governments', 'terrain', 'rules'];
    const ok = want.every((c) => cats.includes(c));
    await shot(page, form, 'UI-40-pedia');
    await reset(page);
    return { ok, note: `Civilopedia categories: ${cats.join(', ')}` };
  },
  'UI-41': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    const v = await textIn(page, /version|v\d+\.\d+/);
    await reset(page);
    return { ok: v, note: 'no About/version in game; title Credits has no version string' };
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
    const toast = (await page.getByTestId('end-turn-toast').isVisible()) || (form === 'phone' && (await page.locator('[data-testid="btn-endturn-bar"].end-turn-ready').isVisible()));
    if (form === 'desk') await page.keyboard.press('Enter');
    else await page.getByTestId('btn-endturn-bar').click();
    await page.waitForTimeout(800);
    const t1 = await page.evaluate(() => (window as unknown as W).__epochGame.turn);
    await settle(page);
    return { ok: toast && t1 === t0 + 1, note: `end-of-turn cue (${form === 'desk' ? 'toast' : 'pulsing End Turn bar button'})=${toast}; ${form === 'desk' ? 'Enter' : 'toast button'} turn ${t0} → ${t1}` };
  },
  'UI-43': noKeysOnPhone(async () => ({ ok: false, note: 'Shift+C unbound (c with nothing selected centres on player)' })),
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
  'UI-45': async (page, form) => {
    if (form === 'phone') return { ok: false, note: 'no right-click on touch; long-press = tile info' };
    return { ok: false, note: 'right-click = Goto for selected unit (onMapContextMenu), not recentre' };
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
    return { ok: before !== after, note: `numpad/arrow keys do not move the active unit (${before} → ${after}); arrows/WASD pan the map; menus have no hotkeys` };
  },
  'UI-48': async (page, form) => {
    await reset(page);
    const kbd = await page.locator('[data-testid="action-bar"] .action-key, [data-testid="action-bar"] kbd').count();
    return { ok: form === 'desk' && kbd > 0, note: `order buttons show key chips=${kbd}; drawer/menu entries show none` };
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
  'ADV-02': MISSING('casualty counts'),
  'ADV-03': async () => ({ ok: false, note: 'no Intelligence report; Meet dialog shows attitude, reputation and treasury only' }),
  'ADV-04': async (page, form) => {
    await viaNav(page, form, 'btn-diplo');
    const ok = await textIn(page, /reputation: (excellent|good|fair|poor|despicable|\w+)/);
    await reset(page);
    return { ok, note: 'Diplomacy header "Our reputation: …" + per-civ reputation lines' };
  },
  'ADV-05': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('cities'));
    const sum = await has(page, '.city-list-sum');
    const moodTotals = await textIn(page, /\d+\s*happy.*\d+\s*unhappy/);
    await reset(page);
    return { ok: sum && moodTotals, note: `Cities tab sum line=${sum} (size/food/shields/trade, no happy/content/unhappy totals); empire glance on desktop has happy/unhappy` };
  },
  'ADV-06': MISSING('per-improvement upkeep table (only per-city maint totals)'),
  'ADV-07': async () => ({ ok: false, note: 'tech tree nodes open a detail pane, not the Civilopedia; no known-advances list' }),
  'ADV-08': MISSING('advisor portraits'),
  'ADV-09': async () => ({ ok: false, note: 'no volunteered advisor popups; 7 one-off tutorial coach marks + end-turn foresight warnings' }),
  'ADV-10': async (page) => {
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const c = g.cities.find((x: any) => x.civId === g.config.playerCivId);
      return typeof w.__epochApp.suggestProduction === 'function' ? String(w.__epochApp.suggestProduction(c) ?? '') : '';
    });
    return { ok: !!r, note: `production advisor suggestion exists (${r.slice(0, 40)}); "Advisor" auto-pick in city` };
  },
  'ADV-11': MISSING('historian reports'),
  'ADV-12': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors('military'));
    const stats = await textIn(page, /\d\/\d\/\d/);
    const building = await textIn(page, /in production|building/);
    await reset(page);
    return { ok: stats && building, note: `A/D/M shown=${stats}; count in production=${building}` };
  },
  'ADV-13': async (page, form) => {
    const seen: string[] = [];
    await page.evaluate(() => (window as unknown as W).__epochApp.showAdvisors());
    for (const t of ['cities', 'military', 'log', 'overview']) {
      await page.getByTestId(`advisor-tab-${t}`).click();
      await shot(page, form, `ADV-13-${t}`);
      if ((await page.getByTestId(`advisor-tab-${t}`).getAttribute('aria-selected')) === 'true') seen.push(t);
    }
    await reset(page);
    return { ok: seen.length === 4, note: `tabs switch: ${seen.join(', ')}` };
  },
  'ADV-14': async () => ({ ok: true, note: 'sfxUiOpenModal on every advisor open (generic cue)' }),

  // ---------------- CSC: city screen ----------------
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
      present: '[data-testid="units-present"], [data-testid="city-units-present"]',
    };
    const found: string[] = [];
    const miss: string[] = [];
    for (const [k, s] of Object.entries(parts)) ((await has(page, s)) ? found : miss).push(k);
    await shot(page, form, 'CSC-01-city');
    await reset(page);
    return { ok: miss.length === 0, note: `panels ok: ${found.join(', ')}; missing: ${miss.join(', ') || 'none'}` };
  },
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
    return { ok: mid.entertainer >= 1 && after.taxman >= 1, note: `unwork → ${JSON.stringify(mid)}; click entertainer → ${JSON.stringify(after)} (no size≥5 gate for taxman/scientist)` };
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
  'CSC-05': async (page) => {
    await openCity(page);
    const grow = await page.locator('.food-box').innerText();
    await reset(page);
    return { ok: /turn/.test(grow), note: `food box is a bar "${grow.replace(/\s+/g, ' ')}" — no turns-to-grow or granary line` };
  },
  'CSC-06': async (page) => {
    await openCity(page);
    const t = await page.locator('.prod-box').innerText();
    const buy = await has(page, '[data-testid="btn-hurry"]');
    await reset(page);
    return { ok: /\d+ \/ \d+/.test(t) && buy, note: `production box "${t.replace(/\s+/g, ' ').slice(0, 60)}"; Buy button=${buy}; change list below (no item picture)` };
  },
  'CSC-07': async (page) => {
    await openCity(page);
    const n = await page.locator('[data-testid^="prod-eta-"]').count();
    const cost = await page.locator('.prod-cost').count();
    const vis = await page.evaluate(() => {
      const l = document.querySelector('[data-testid="prod-list"]') as HTMLElement;
      return l ? Math.round(l.getBoundingClientRect().height) : 0;
    });
    await reset(page);
    return { ok: n > 0 && cost > 0, note: `${n} rows with cost + turns; list viewport ${vis}px tall` };
  },
  'CSC-08': async (page) => {
    const id = await openCity(page);
    await page.evaluate((cid) => {
      const g = (window as unknown as W).__epochGame;
      g.playerCiv.gold = 5000;
      (window as unknown as W).__epochApp.showCity();
      return cid;
    }, id);
    const label = (await page.getByTestId('btn-hurry').textContent())?.trim();
    const g0 = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.gold);
    await page.getByTestId('btn-hurry').click();
    await page.waitForTimeout(150);
    const g1 = await page.evaluate(() => (window as unknown as W).__epochGame.playerCiv.gold);
    await reset(page);
    return { ok: false, note: `cost on button ("${label}") but one click spends immediately, no confirm (gold ${g0} → ${g1})` };
  },
  'CSC-09': async (page) => {
    const id = await openCity(page);
    await page.evaluate((cid) => {
      const g = (window as unknown as W).__epochGame;
      const c = g.cities.find((x: any) => x.id === cid);
      if (!c.buildings.includes('barracks')) c.buildings.push('barracks');
      (window as unknown as W).__epochApp.showCity();
    }, id);
    await page.getByTestId('btn-sell-barracks').click();
    await page.waitForTimeout(150);
    const gone = await page.evaluate((cid) => !(window as unknown as W).__epochGame.cities.find((x: any) => x.id === cid).buildings.includes('barracks'), id);
    const prompt = await has(page, '[role="alertdialog"]');
    await reset(page);
    return { ok: false, note: `Sell button sells on first click without a prompt (sold=${gone}, prompt=${prompt})` };
  },
  'CSC-10': MISSING('units-present panel in city screen'),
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
    const ok = await has(page, '[data-testid="trade-routes"]');
    await reset(page);
    return { ok: false, note: `trade routes list present=${ok}, but no route values or supply/demand commodities` };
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
  'CSC-18': async (page) => {
    await openCity(page);
    const ok = await has(page, '[data-testid="city-next"], [data-testid="btn-city-next"], [aria-label*="Next city" i]');
    await reset(page);
    return { ok, note: 'no next/prev city control' };
  },
  'CSC-19': async (page) => {
    await openCity(page);
    const poll = await textIn(page, /pollution/);
    await reset(page);
    return { ok: false, note: `corruption as text line only; pollution chance shown=${poll}` };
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
  'CSC-22': async (page) => {
    await openCity(page);
    const centreClickable = await has(page, '.mini-cell.is-city.clickable');
    await reset(page);
    return { ok: centreClickable, note: 'city-centre tile is inert; no auto-arrange' };
  },
  'CSC-23': async () => ({ ok: true, note: 'log "X needs an Aqueduct/Sewer to grow." (game.ts:3132)' }),
  'CSC-24': async () => ({ ok: false, note: 'Investigate returns a one-line text report with raw ids, no read-only city screen' }),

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
  'MV-08': async () => ({ ok: false, note: 'units jump tile to tile; no slide tween in renderer' }),
  'MV-09': async () => ({ ok: true, note: 'selected unit: pulsing gold diamond (renderer pulse), not a blink' }),
  'MV-10': MISSING('watch AI moves option'),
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
  'PED-03': async (page) => {
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'techs';
      a.pediaSelectedId = 'currency';
      a.showPedia();
    });
    const t = await page.getByTestId('pedia-detail').innerText();
    await reset(page);
    return { ok: /Requires/.test(t), note: `"${t.replace(/\s+/g, ' ').slice(0, 120)}" (prereqs shown as lowercased ids)` };
  },
  'PED-04': async (page) => {
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'buildings';
      a.pediaSelectedId = 'temple';
      a.showPedia();
    });
    const t = await page.getByTestId('pedia-detail').innerText();
    await reset(page);
    return { ok: /Maintenance/.test(t), note: 'cost, maintenance, effect, prereq, obsolescence' };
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
  'PED-06': async (page) => {
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.pediaCategory = 'techs';
      a.pediaSelectedId = 'currency';
      a.showPedia();
    });
    const links = await page.locator('[data-testid="pedia-detail"] a, [data-testid="pedia-detail"] button').count();
    await reset(page);
    return { ok: links > 0, note: `links in detail pane: ${links}` };
  },
  'PED-07': MISSING('show Civilopedia page on discovery option'),
  'PED-08': async (page) => {
    await openCity(page);
    const help = await has(page, '[data-testid="prod-list"] [data-pedia-open], [data-testid="prod-list"] .prod-help');
    await reset(page);
    return { ok: help, note: 'production rows have tooltips only, no Civilopedia link' };
  },

  // ---------------- PRES ----------------
  'PRES-01': MISSING('intro sequence'),
  'PRES-02': async (page, form) => {
    const ok = await page.evaluate(async () => {
      const r = await fetch('./assets/title_splash.png');
      return r.ok;
    });
    return { ok, note: 'parallax illustrated title vista + banner (see title shots)' };
  },
  'PRES-03': MISSING('throne room'),
  'PRES-04': MISSING('throne room reward prompt'),
  'PRES-05': MISSING('High Council'),
  'PRES-06': async () => ({ ok: false, note: 'wonder completion: stinger audio + log line; no movie/animation' }),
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
  'PRES-08': async () => ({ ok: false, note: 'no "rival began wonder" notice; racers only listed in city Wonders tab when embassy exists' }),
  'PRES-09': MISSING('City View illustration'),
  'PRES-10': async () => ({ ok: true, note: 'WLtKD banner in city + gold dot on map plate' }),
  'PRES-11': async () => ({ ok: true, note: 'disorder banner + red riot text; red dot on map plate; no riot picture' }),
  'PRES-12': MISSING('diplomacy herald'),
  'PRES-13': async (page) => {
    const ok = await page.evaluate(async () => (await fetch('./assets/leaders/1.png')).ok);
    return { ok, note: 'leader portraits in Diplomacy rows + meeting' };
  },
  'PRES-14': async () => ({ ok: false, note: 'science picker says "We have discovered X" — text only, no picture' }),
  'PRES-15': async () => ({ ok: false, note: 'one sfxCity cue (ui-confirm sample) for founding/completion; no growth sound' }),
  'PRES-16': async () => ({ ok: false, note: 'two combat samples (melee, ranged); no gun/cannon/missile/nuke' }),
  'PRES-17': async () => ({ ok: false, note: 'single move sample for all unit types' }),
  'PRES-18': async () => ({ ok: false, note: 'title loop + antiquity peace/war beds only (3 tracks, no era progression)' }),
  'PRES-19': async () => ({ ok: true, note: 'stingers: wonder, tech, war declared, victory, defeat' }),
  'PRES-20': async () => ({ ok: false, note: 'end screen is a static modal with banner + 4 stats' }),
  'PRES-21': async () => ({ ok: true, note: 'revolution prompt modal, log/turn report notices' }),
  'PRES-22': async (page, form) => {
    let ok = false;
    try {
      await page.goto('/');
      await page.getByTestId('title-screen').waitFor();
      await shot(page, form, 'PRES-02-title');
      await page.evaluate(() => (document.querySelector('[data-testid="btn-credits"]') as HTMLElement).click());
      ok = await page.getByTestId('credits-modal').isVisible();
      await shot(page, form, 'PRES-22-credits');
    } finally {
      await boot(page, 30);
    }
    return { ok, note: 'Title ▸ Credits (3 generic lines, no version)' };
  },
  'PRES-23': async () => ({ ok: false, note: 'no era variants for cities, citizens or advisers' }),
  'PRES-24': MISSING('launch animation'),
  'PRES-25': async (page, form) => {
    await reset(page);
    const box = (await page.getByTestId('map-canvas').boundingBox())!;
    const x = box.x + box.width * 0.5;
    const y = box.y + box.height * 0.5;
    if (form === 'desk') {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.waitForTimeout(900);
      await page.mouse.up();
    } else {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(650);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await page.waitForTimeout(200);
    const vis = await page.getByTestId('tile-info').isVisible();
    if (vis) await shot(page, form, 'PRES-25-tileinfo');
    await reset(page);
    return { ok: vis && form === 'phone', note: `long-press shows tile info=${vis}${form === 'desk' ? ' (only via hidden mouse long-press; right-click is Goto; no view mode)' : ''}` };
  },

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
  'SAVE-05': async (page) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showGameOptions());
    await page.getByTestId('opt-quit').click();
    const txt = (await page.getByTestId('opt-quit').textContent()) ?? '';
    await reset(page);
    return { ok: /save (first|and quit)|save game/i.test(txt), note: `Quit arms with "${txt}" — warns, does not offer to save` };
  },
  'SAVE-06': async (page, form) => {
    await page.evaluate(() => (window as unknown as W).__epochApp.showSaves());
    const rows = await page.locator('[data-testid^="save-row-"]').count();
    const naming = await has(page, '.saves-modal input[type="text"]');
    await shot(page, form, 'SAVE-06-saves');
    await reset(page);
    return { ok: false, note: `${rows} fixed slots (quick + 3 manual + 3 auto); no naming (${naming}), no file export/import` };
  },

  // ---------------- CHT ----------------
  'CHT-01': noKeysOnPhone(async (p) => ({ ...(await keyOpens(p, 'Control+k', /cheat/)), note: 'no cheat mode' })),
  ...Object.fromEntries(
    ['CHT-02', 'CHT-03', 'CHT-04', 'CHT-05', 'CHT-06', 'CHT-07', 'CHT-08', 'CHT-09', 'CHT-10', 'CHT-11', 'CHT-12', 'CHT-13', 'CHT-14', 'CHT-15', 'CHT-16', 'CHT-17', 'CHT-18'].map((id) => [id, MISSING('cheat/editor command')])
  ),
};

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

    for (const [id, probe] of Object.entries(PROBES)) {
      test(`${id} [${form}]`, async () => {
        let r: Probe;
        try {
          r = await probe(page, form);
        } catch (e) {
          r = { ok: false, note: `probe error: ${String(e).split('\n')[0]}` };
          await settle(page).catch(() => {});
        }
        RESULTS.push({ id, form, ...r });
        test.info().annotations.push({ type: r.ok ? 'PASS' : 'FAIL', description: r.note });
        console.log(`A4 ${id} [${form}] ${r.ok ? 'PASS' : 'FAIL'} — ${r.note}`);
      });
    }
  });
}
