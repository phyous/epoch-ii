// Visual audit: screenshots of every screen at 3 viewports + WCAG text contrast.
// Usage: node e2e/tools/visual-audit.mjs [baseURL] [outDir] [statesJson] [only]
//   outDir gets <screen>-<viewport>.jpg (q75) and contrast.json.
// States come from e2e/tools/visual-states.mjs (early/mid/late localStorage snapshots).
//
// Contrast method: for each visible text node (not covered by another element) we record
// its computed colour (alpha x ancestor opacity) and rect, then hide all text
// (color: transparent) and take a second screenshot; the background is the median pixel of
// the text rect in that text-free frame, so textures, gradients and the canvas are measured
// as actually painted. Large text = >=24px, or >=18.66px and bold.
import { chromium } from 'playwright';
import fs from 'fs';
import { PNG } from 'pngjs';

const base = process.argv[2] || 'http://127.0.0.1:4216';
const out = process.argv[3] || 'docs/visual/after';
const statesFile = process.argv[4] || '/tmp/epoch-visual-states.json';
const only = (process.argv[5] || '').split(',').filter(Boolean);
fs.mkdirSync(out, { recursive: true });
const STATES = JSON.parse(fs.readFileSync(statesFile, 'utf8'));

const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844, mobile: true },
  { name: '844x390', width: 844, height: 390, mobile: true },
  { name: '1280x800', width: 1280, height: 800, mobile: false },
];

const PRE = () => {
  try {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
  } catch {}
};

async function loadState(page, name) {
  await page.evaluate(
    ([ls]) => {
      localStorage.clear();
      for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
      localStorage.setItem('epoch-ii-coach-dismissed', '1');
      localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    },
    [STATES[name]]
  );
  await page.goto(`${base}/`);
  await page.getByTestId('title-screen').waitFor();
  await page.getByTestId('btn-continue').click();
  await page.getByTestId('play-screen').waitFor();
  await page.evaluate(() => {
    const g = window.__epochGame;
    const app = window.__epochApp;
    app.closeOverlayToMap?.();
    const p = g.config.playerCivId;
    const cap = g.cities.filter((c) => c.civId === p).sort((a, b) => b.size - a.size)[0];
    const u = g.units.find((x) => x.civId === p && x.movesLeft > 0) ?? g.units.find((x) => x.civId === p);
    if (u) g.selectedUnitId = u.id;
    const focus = cap ?? u;
    if (focus) {
      g.cameraX = focus.x;
      g.cameraY = focus.y;
    }
    app.updateHUD();
    app.requestRender?.();
  });
  // The transient "Game loaded" toast is audited on the early map only.
  if (name !== 'early') await page.evaluate(() => document.querySelector('[data-testid="ui-toast"]')?.classList.add('hidden'));
  await page.waitForTimeout(500);
}

const g = (fn, arg) => [fn, arg];

/** name -> async (page, vp) => void; leaves the screen displayed for the shot. */
const SCREENS = {
  async title(page) {
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${base}/`);
    await page.getByTestId('title-screen').waitFor();
    await page.waitForTimeout(600);
  },
  async newgame(page) {
    await page.getByTestId('btn-new').click();
    await page.waitForTimeout(400);
  },
  async 'map-early'(page) {
    await loadState(page, 'early');
  },
  async 'map-mid'(page) {
    await loadState(page, 'mid');
  },
  async 'map-mid-zoomout'(page) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      g.zoom = 0.6;
      window.__epochApp.requestRender?.();
    });
    await page.waitForTimeout(400);
  },
  async 'map-late'(page) {
    await loadState(page, 'late');
  },
  async 'map-terrain'(page) {
    // Glacier / desert / tundra / ocean patch around the capital with foreign border,
    // move + attack hints, goto path, damaged units: overlay readability on every terrain.
    await loadState(page, 'mid');
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const p = g.config.playerCivId;
      const cap = g.cities.filter((c) => c.civId === p).sort((a, b) => b.size - a.size)[0];
      const terr = ['glacier', 'desert', 'tundra', 'glacier', 'desert', 'plains'];
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const t = g.map.tiles[cap.y + dy]?.[cap.x + dx];
          if (!t || (dx === 0 && dy === 0)) continue;
          t.terrain = terr[(dx + 3 + (dy + 3) * 2) % terr.length];
          t.explored[p] = true;
          t.visible[p] = true;
        }
      const e = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian);
      const ex = cap.x + 3, ey = cap.y + 1;
      g.map.tiles[ey][ex].terrain = 'glacier';
      if (!g.cityAt(ex, ey)) g.spawnCity(e.id, ex, ey, 5);
      const me = g.civs[p];
      for (const [a, b] of [[me, e], [e, me]]) {
        if (!a.met.includes(b.id)) a.met.push(b.id);
        if (!a.atWar.includes(b.id)) a.atWar.push(b.id);
      }
      const foe = g.spawnUnit(e.id, 'legion', cap.x + 1, cap.y + 1);
      foe.hp = Math.round(foe.maxHp * 0.3);
      const mine = g.spawnUnit(p, 'horseman', cap.x, cap.y + 1);
      mine.hp = Math.round(mine.maxHp * 0.6);
      mine.veteran = 1;
      const w2 = g.spawnUnit(p, 'warrior', cap.x - 1, cap.y - 1);
      w2.orders = 'goto';
      w2.gotoPath = [{ x: cap.x, y: cap.y - 2 }, { x: cap.x + 1, y: cap.y - 2 }, { x: cap.x + 2, y: cap.y - 2 }];
      g.selectedUnitId = mine.id;
      mine.movesLeft = mine.maxMoves ?? 2;
      g.cameraX = cap.x + 1;
      g.cameraY = cap.y;
      g.zoom = Math.max(g.zoom, 1.25);
      g.refreshVision?.();
      app.renderer.hoverX = cap.x - 1;
      app.renderer.hoverY = cap.y + 1;
      app.renderer.clearTerrainCache();
      app.updateHUD();
    });
    await page.waitForTimeout(500);
  },
  async city(page) {
    await loadState(page, 'mid');
    await page.evaluate(() => {
      const g = window.__epochGame;
      const cap = g.cities.filter((c) => c.civId === g.config.playerCivId).sort((a, b) => b.size - a.size)[0];
      window.__epochApp.openCityById(cap.id);
    });
    await page.waitForTimeout(500);
  },
  async 'city-scrolled'(page, vp) {
    if (!vp.mobile) return 'skip';
    await page.evaluate(() => document.querySelector('[data-testid="city-queue"]')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(200);
  },
  async 'city-prodlist'(page) {
    await page.evaluate(() => {
      document.querySelector('[data-testid="prod-list"]')?.scrollIntoView({ block: 'start' });
    });
    await page.waitForTimeout(200);
  },
  async 'production-picker'(page) {
    await loadState(page, 'mid');
    const ok = await page.evaluate(() => {
      const g = window.__epochGame;
      const c = g.cities.find((x) => x.civId === g.config.playerCivId);
      c.production = null;
      c.queue = [];
      window.__epochApp.showProductionPicker();
      return !document.querySelector('[data-testid="overlay"]')?.classList.contains('hidden');
    });
    await page.waitForTimeout(300);
    return ok ? undefined : 'skip';
  },
  async 'science-picker'(page) {
    await loadState(page, 'mid');
    await page.evaluate(() => window.__epochApp.showSciencePicker('philosophy'));
    await page.waitForTimeout(300);
  },
  async 'tech-tree'(page) {
    await page.evaluate(() => {
      window.__epochApp.closeOverlayToMap?.();
      window.__epochApp.showTech();
    });
    await page.waitForTimeout(400);
  },
  async diplomacy(page) {
    await page.evaluate(() => {
      window.__epochApp.closeOverlayToMap?.();
      window.__epochApp.showDiplo();
    });
    await page.waitForTimeout(300);
  },
  async audience(page) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      app.closeOverlayToMap?.();
      const p = g.playerCiv;
      const e = g.civs.find((c) => c.id !== p.id && c.alive && !c.isBarbarian && p.met.includes(c.id)) ?? g.civs.find((c) => c.id !== p.id && c.alive && !c.isBarbarian);
      app.showDiploMeeting(e.id);
    });
    await page.waitForTimeout(400);
  },
  async government(page) {
    await loadState(page, 'mid');
    await page.evaluate(() => window.__epochApp.showGov());
    await page.waitForTimeout(300);
  },
  async 'advisors-overview'(page) {
    await page.evaluate(() => {
      window.__epochApp.closeOverlayToMap?.();
      window.__epochApp.showAdvisors('overview');
    });
    await page.waitForTimeout(300);
  },
  async 'advisors-cities'(page) {
    await page.evaluate(() => window.__epochApp.showAdvisors('cities'));
    await page.waitForTimeout(300);
  },
  async 'advisors-military'(page) {
    await page.evaluate(() => window.__epochApp.showAdvisors('military'));
    await page.waitForTimeout(300);
  },
  async 'advisors-log'(page) {
    await page.evaluate(() => window.__epochApp.showAdvisors('log'));
    await page.waitForTimeout(300);
  },
  async pedia(page) {
    await page.evaluate(() => {
      window.__epochApp.closeOverlayToMap?.();
      window.__epochApp.showPedia();
    });
    await page.waitForTimeout(300);
  },
  async spaceship(page) {
    await loadState(page, 'late');
    await page.evaluate(() => {
      const g = window.__epochGame;
      const cap = g.cities.find((c) => c.civId === g.config.playerCivId);
      if (!cap.buildings.includes('apollo')) cap.buildings.push('apollo');
      g.playerCiv.space = { structure: 7, component: 2, module: 1, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
      window.__epochApp.showSpaceship();
    });
    await page.waitForTimeout(300);
  },
  async saves(page) {
    await page.evaluate(() => {
      const g = window.__epochGame;
      window.__epochApp.closeOverlayToMap?.();
      g.saveToSlot?.('epoch-ii-slot-2');
      g.autosave?.();
      window.__epochApp.showSaves();
    });
    await page.waitForTimeout(300);
  },
  async options(page) {
    await page.evaluate(() => {
      window.__epochApp.closeOverlayToMap?.();
      window.__epochApp.showGameOptions();
    });
    await page.waitForTimeout(300);
  },
  async 'turn-report'(page) {
    await loadState(page, 'mid');
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const entries = g.logEntries.slice(-12);
      app.showTurnReport(entries.length ? entries : [], g.turn);
    });
    await page.waitForTimeout(300);
  },
  async odds(page) {
    await loadState(page, 'mid');
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const p = g.config.playerCivId;
      const cap = g.cities.filter((c) => c.civId === p).sort((a, b) => b.size - a.size)[0];
      const e = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian);
      let spot = null;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const t = g.map.tiles[cap.y + dy]?.[cap.x + dx];
        if (t && t.terrain !== 'ocean' && !g.cityAt(cap.x + dx, cap.y + dy) && !g.unitsAt(cap.x + dx, cap.y + dy).length) {
          spot = [cap.x + dx, cap.y + dy];
          break;
        }
      }
      const foe = g.spawnUnit(e.id, 'spearman', spot[0], spot[1]);
      const me = g.civs[p];
      for (const [a, b] of [[me, e], [e, me]]) {
        if (!a.met.includes(b.id)) a.met.push(b.id);
        if (!a.atWar.includes(b.id)) a.atWar.push(b.id);
      }
      const atk = g.spawnUnit(p, 'legion', cap.x, cap.y);
      atk.movesLeft = 1;
      g.selectedUnitId = atk.id;
      g.cameraX = cap.x;
      g.cameraY = cap.y;
      g.refreshVision?.();
      app.updateHUD();
      const pv = app.attackPreviewAt(foe.x, foe.y);
      if (pv) app.showAttackPreview(foe.x, foe.y, pv, true);
    });
    await page.waitForTimeout(400);
  },
  async 'units-here'(page) {
    await loadState(page, 'mid');
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const p = g.config.playerCivId;
      const cap = g.cities.filter((c) => c.civId === p).sort((a, b) => b.size - a.size)[0];
      g.spawnUnit(p, 'archer', cap.x, cap.y).veteran = 1;
      g.spawnUnit(p, 'settler', cap.x, cap.y);
      g.cameraX = cap.x;
      g.cameraY = cap.y;
      app.updateHUD();
      app.showUnitsHere(cap.x, cap.y);
    });
    await page.waitForTimeout(400);
  },
  async 'action-build'(page, vp) {
    await loadState(page, 'mid');
    await page.evaluate((mobile) => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const p = g.config.playerCivId;
      const cap = g.cities.filter((c) => c.civId === p).sort((a, b) => b.size - a.size)[0];
      let s = null;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]]) {
        const t = g.map.tiles[cap.y + dy]?.[cap.x + dx];
        if (t && t.terrain !== 'ocean' && !g.cityAt(cap.x + dx, cap.y + dy)) {
          s = g.spawnUnit(p, 'engineers', cap.x + dx, cap.y + dy);
          break;
        }
      }
      g.selectedUnitId = s.id;
      g.cameraX = s.x;
      g.cameraY = s.y;
      if (mobile) {
        app.actionSheet = 'build';
        app.actionSheetUnit = s.id;
      } else app.improveMenuOpen = true;
      app.updateHUD();
    }, vp.mobile);
    await page.waitForTimeout(300);
  },
  async 'action-more'(page, vp) {
    if (!vp.mobile) return 'skip';
    await page.evaluate(() => {
      window.__epochApp.actionSheet = 'more';
      window.__epochApp.renderActionBar();
    });
    await page.waitForTimeout(300);
  },
  async 'action-settler'(page) {
    // Settler next to a city: disabled "Too Close" found action.
    await loadState(page, 'mid');
    await page.evaluate(() => {
      const g = window.__epochGame;
      const app = window.__epochApp;
      const p = g.config.playerCivId;
      const cap = g.cities.filter((c) => c.civId === p).sort((a, b) => b.size - a.size)[0];
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]]) {
        const t = g.map.tiles[cap.y + dy]?.[cap.x + dx];
        if (t && t.terrain !== 'ocean' && !g.cityAt(cap.x + dx, cap.y + dy)) {
          const s = g.spawnUnit(p, 'settler', cap.x + dx, cap.y + dy);
          g.selectedUnitId = s.id;
          g.cameraX = s.x;
          g.cameraY = s.y;
          break;
        }
      }
      app.actionSheet = null;
      app.improveMenuOpen = false;
      app.updateHUD();
    });
    await page.waitForTimeout(300);
  },
  async victory(page) {
    await loadState(page, 'mid');
    await page.evaluate(() => {
      const g = window.__epochGame;
      g.victory = { type: 'science', winnerCivId: g.config.playerCivId, message: 'Romans completed the Epoch Spire — Science Victory!' };
      window.__epochApp.showEndScreen();
    });
    await page.waitForTimeout(400);
  },
  async defeat(page) {
    await loadState(page, 'mid');
    await page.evaluate(() => {
      const g = window.__epochGame;
      const e = g.civs.find((c) => c.id !== g.config.playerCivId && c.alive && !c.isBarbarian);
      g.victory = { type: 'conquest', winnerCivId: e.id, message: 'Your civilization has fallen.' };
      window.__epochApp.showEndScreen();
    });
    await page.waitForTimeout(400);
  },
};

// ---------- contrast ----------
function lin(c) {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function lum([r, g2, b]) {
  return 0.2126 * lin(r) + 0.7152 * lin(g2) + 0.0722 * lin(b);
}
function ratio(a, b) {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

async function collectText(page) {
  return page.evaluate(() => {
    const out = [];
    const vw = innerWidth, vh = innerHeight;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const parseC = (s) => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    };
    const path = (el) => {
      const parts = [];
      let e = el;
      for (let i = 0; e && i < 3 && e !== document.body; i++, e = e.parentElement) {
        const tid = e.getAttribute('data-testid');
        const cls = [...e.classList].slice(0, 2).join('.');
        parts.unshift(e.tagName.toLowerCase() + (tid ? `[${tid}]` : '') + (cls ? '.' + cls : ''));
      }
      return parts.join(' > ');
    };
    let n;
    while ((n = walker.nextNode())) {
      const txt = n.textContent.replace(/\s+/g, ' ').trim();
      if (!txt || !/[\p{L}\p{N}]/u.test(txt)) continue;
      const el = n.parentElement;
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility !== 'visible' || cs.display === 'none') continue;
      // Content of a closed <details> (and other unrendered subtrees) is not on screen.
      if (el.checkVisibility && !el.checkVisibility()) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      const rect = r.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 4) continue;
      if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= vw || rect.top >= vh) continue;
      // Clip by scroll/overflow ancestors
      let clip = { l: rect.left, t: rect.top, r: rect.right, b: rect.bottom };
      let op = 1;
      for (let a = el; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        op *= parseFloat(s.opacity);
        if (a !== el && s.overflow !== 'visible') {
          const ar = a.getBoundingClientRect();
          clip = { l: Math.max(clip.l, ar.left), t: Math.max(clip.t, ar.top), r: Math.min(clip.r, ar.right), b: Math.min(clip.b, ar.bottom) };
        }
      }
      if (op < 0.05) continue;
      clip = { l: Math.max(0, clip.l), t: Math.max(0, clip.t), r: Math.min(vw, clip.r), b: Math.min(vh, clip.b) };
      if (clip.r - clip.l < 2 || clip.b - clip.t < 4) continue;
      // Covered by something else (modal over HUD)?
      const px = (clip.l + clip.r) / 2, py = (clip.t + clip.b) / 2;
      const top = document.elementFromPoint(px, py);
      if (top && top !== el && !el.contains(top) && !top.contains(el)) continue;
      const c = parseC(cs.color);
      if (!c) continue;
      const fs = parseFloat(cs.fontSize);
      const fw = parseInt(cs.fontWeight, 10) || 400;
      out.push({
        text: txt.slice(0, 60),
        sel: path(el),
        rect: clip,
        color: c,
        opacity: op,
        fs,
        fw,
        large: fs >= 24 || (fs >= 18.66 && fw >= 700),
        disabled: !!el.closest('button:disabled, [aria-disabled="true"], .disabled'),
      });
    }
    return out;
  });
}

async function audit(page, screen, vp) {
  const items = await collectText(page);
  const hideId = await page.evaluate(() => {
    const s = document.createElement('style');
    s.id = '__va_hide';
    s.textContent = `*, *::before, *::after { color: transparent !important; text-shadow: none !important; -webkit-text-stroke: 0 !important; caret-color: transparent !important; transition: none !important; animation: none !important; }`;
    document.head.appendChild(s);
    return s.id;
  });
  await page.waitForTimeout(60);
  const buf = await page.screenshot({ scale: 'css' });
  await page.evaluate((id) => document.getElementById(id)?.remove(), hideId);
  const png = PNG.sync.read(buf);
  const res = [];
  for (const it of items) {
    const { l, t, r, b } = it.rect;
    const xs = [], samples = [];
    for (let y = Math.floor(t); y < Math.ceil(b); y += 1) {
      for (let x = Math.floor(l); x < Math.ceil(r); x += 1) {
        if (x < 0 || y < 0 || x >= png.width || y >= png.height) continue;
        const i = (y * png.width + x) * 4;
        samples.push([png.data[i], png.data[i + 1], png.data[i + 2]]);
      }
    }
    if (!samples.length) continue;
    samples.sort((a, b2) => lum(a) - lum(b2));
    const bg = samples[Math.floor(samples.length / 2)];
    const a = it.color[3] * it.opacity;
    const fg = [0, 1, 2].map((k) => it.color[k] * a + bg[k] * (1 - a));
    const cr = ratio(fg, bg);
    const need = it.disabled ? 3 : it.large ? 3 : 4.5;
    res.push({ screen, vp: vp.name, text: it.text, sel: it.sel, fg: hex(fg), bg: hex(bg), ratio: +cr.toFixed(2), need, fs: it.fs, fw: it.fw, disabled: it.disabled, fail: cr < need });
    void xs;
  }
  return res;
}

// ---------- run ----------
const browser = await chromium.launch();
const all = [];
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.mobile ? 2 : 1,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[${vp.name}] pageerror`, e.message));
  await page.addInitScript(PRE);
  await page.goto(`${base}/`);
  for (const [name, fn] of Object.entries(SCREENS)) {
    if (only.length && !only.includes(name)) continue;
    try {
      const r = await fn(page, vp);
      if (r === 'skip') continue;
      await page.screenshot({ path: `${out}/${name}-${vp.name}.jpg`, type: 'jpeg', quality: 75 });
      const res = await audit(page, name, vp);
      all.push(...res);
      const f = res.filter((x) => x.fail).length;
      console.log(`[${vp.name}] ${name}: ${res.length} text nodes, ${f} fail`);
    } catch (err) {
      console.error(`[${vp.name}] ${name} failed:`, err.message.split('\n')[0]);
    }
  }
  await ctx.close();
}
await browser.close();
const prev = only.length && fs.existsSync(`${out}/contrast.json`) ? JSON.parse(fs.readFileSync(`${out}/contrast.json`, 'utf8')) : [];
const merged = only.length ? prev.filter((x) => !only.includes(x.screen)).concat(all) : all;
fs.writeFileSync(`${out}/contrast.json`, JSON.stringify(merged, null, 1));
console.log('total', merged.length, 'fail', merged.filter((x) => x.fail).length);
