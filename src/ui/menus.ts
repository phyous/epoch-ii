/**
 * Civ II menus (A4 UI-01, UI-48).
 *   Desktop: the ☰ Menu button opens one panel with every Civ II menu (Game, Kingdom,
 *            View, Orders, Advisors, World, Cheat, Civilopedia), each command showing
 *            its hotkey. The icon toolbar stays as quick access, with hotkeys in its tooltips.
 *   Phone:   the slide-in drawer is regrouped under the same headings; existing
 *            toolbar buttons are moved into their groups (listeners intact).
 */
import './build4.css';
import type { App } from './app';
import { COMMANDS, GROUPS, commandKeyText, commandVisible, closeMenuPanel, registerKeysPedia, keyText, type Command, type MenuGroupId } from './commands';
import { glyph } from './glyphs';
import { view } from './mapview';
import { esc } from './screens';
import { sfxUiClick } from '../game/sound';

const ICONS: Record<string, string> = {
  options: 'options', graphics: 'options', cityreport: 'report', save: 'save', load: 'load', quicksave: 'save', quickload: 'load',
  savemap: 'map', 'cheat-king': 'crown', 'cheat-scenario': 'scroll', 'cheat-mapedit': 'map', 'cheat-rules': 'report',
  export: 'unload', 'music-pick': 'next', import: 'load', cheatmode: 'build', retire: 'goal', quit: 'close',
  tax: 'trade', findcity: 'city', capital: 'home', gov: 'gov', revolution: 'gov',
  viewpieces: 'sentry', hidden: 'map', grid: 'map', center: 'center', zoomin: 'zoomin', zoomout: 'zoomout', zoomclose: 'zoomin',
  zoomstd: 'center', zoommax: 'zoomin', zoommed: 'zoomout', zoommin: 'zoomout', anim: 'next',
  nextunit: 'next', skip: 'skip', endturn: 'endturn',
  citystatus: 'cities', defense: 'military', foreign: 'diplo', attitude: 'advisors', trade: 'trade', science: 'tech', intel: 'spy', casualties: 'log', overview: 'advisors',
  wonders: 'star', top5: 'cities', score: 'report', demographics: 'report', space: 'space',
  pedia: 'pedia', keys: 'info', about: 'info',
};

function cmdIcon(c: Command): string {
  return glyph(ICONS[c.id] ?? (c.group === 'cheat' ? 'build' : 'info'));
}

function groupCommands(app: App, group: MenuGroupId, phone: boolean): Command[] {
  return COMMANDS.filter((c) => c.group === group && commandVisible(app, c) && !(phone && c.desktopOnly));
}

// ---------------------------------------------------------------------------
// Desktop panel
// ---------------------------------------------------------------------------

/** The active unit's orders, mirrored from the order panel (with their key chips). */
function liveOrders(app: App): string {
  const btns = [...app.root.querySelectorAll('[data-testid="action-bar"] [data-action]')] as HTMLElement[];
  return btns
    .filter((b) => !['next', 'endturn', 'sheet-more', 'sheet-build', 'improve-toggle'].includes(b.dataset.action ?? ''))
    .slice(0, 16)
    .map((b) => {
      const label = b.querySelector('.act-label')?.textContent?.trim() || b.textContent?.trim() || b.dataset.action!;
      const key = b.querySelector('.act-key')?.textContent?.trim() ?? '';
      const dis = (b as HTMLButtonElement).disabled || b.getAttribute('aria-disabled') === 'true';
      return `<li><button type="button" class="menu-item${dis ? ' is-disabled' : ''}" data-menu-order="${esc(b.dataset.action!)}" data-testid="menu-order-${esc(b.dataset.action!)}"${dis ? ` title="${esc(b.dataset.reason ?? 'Not available')}"` : ''}><span class="mi-check" aria-hidden="true"></span><span class="mi-label">${esc(label)}</span>${key ? `<kbd class="mi-key">${esc(key)}</kbd>` : ''}</button></li>`;
    })
    .join('');
}

function panelHtml(app: App): string {
  return GROUPS.map((gr) => {
    const cmds = groupCommands(app, gr.id, false);
    const orders = gr.id === 'orders' ? liveOrders(app) : '';
    if (!cmds.length && !orders) return '';
    const items = cmds
      .map((c) => {
        const key = commandKeyText(c);
        const chk = c.checked ? c.checked(app) : null;
        return `${c.sep ? '<li class="mi-sep" role="separator"></li>' : ''}<li><button type="button" class="menu-item" role="menuitem${chk === null ? '' : 'checkbox'}"${chk === null ? '' : ` aria-checked="${chk}"`} data-menu-cmd="${c.id}" data-testid="menu-${c.id}"${c.hint && c.hint !== 'handled by the map' ? ` title="${esc(c.hint)}"` : ''}>
          <span class="mi-check" aria-hidden="true">${chk ? glyph('check') : ''}</span><span class="mi-label">${esc(c.label)}</span>${key ? `<kbd class="mi-key">${esc(key)}</kbd>` : ''}</button></li>`;
      })
      .join('');
    // END-TURN-NOW-MOVES: the fixed orders (Next Unit … End Turn Now) come first, so they keep
    // their place whatever unit is selected; the active unit's own orders follow.
    const unitTail = gr.id === 'orders' ? `${cmds.length ? '<li class="mi-sep" role="separator"></li>' : ''}<li class="mi-sub">${orders ? 'Active unit' : 'No unit selected'}</li>${orders}` : '';
    return `<section class="menu-group" data-menu-group="${gr.id}" data-testid="menu-group-${gr.id}" aria-label="${gr.label}">
      <h3 class="menu-title">${gr.label}</h3>
      <ul role="menu">${items}${unitTail}</ul>
    </section>`;
  }).join('');
}

export function renderMenuPanel(app: App): void {
  const panel = app.root.querySelector('[data-testid="menu-panel"]') as HTMLElement | null;
  if (!panel) return;
  // The quick strip (file, audio, tax, space: the real HUD buttons) survives re-renders.
  let quick = panel.querySelector('.menu-quick') as HTMLElement | null;
  if (!quick) {
    quick = document.createElement('div');
    quick.className = 'menu-quick';
    quick.dataset.testid = 'menu-quick';
  }
  const body = document.createElement('div');
  body.className = 'menu-panel-body';
  body.innerHTML = `<div class="menu-panel-inner">${panelHtml(app)}</div>
    <div class="menu-panel-foot"><span>Press a menu's key from the map at any time.</span><button type="button" class="linkish" data-menu-cmd="keys">All keyboard shortcuts <kbd>?</kbd></button></div>`;
  panel.replaceChildren(quick, body);
  syncQuickStrip(app);
  panel.querySelectorAll('[data-menu-cmd]').forEach((b) =>
    b.addEventListener('click', () => {
      const c = COMMANDS.find((x) => x.id === (b as HTMLElement).dataset.menuCmd);
      closeMenuPanel(app);
      if (!c) return;
      sfxUiClick();
      c.run(app);
    })
  );
  panel.querySelectorAll('[data-menu-order]').forEach((b) =>
    b.addEventListener('click', () => {
      const act = (b as HTMLElement).dataset.menuOrder!;
      closeMenuPanel(app);
      (app.root.querySelector(`[data-testid="action-bar"] [data-action="${act}"]`) as HTMLElement | null)?.click();
    })
  );
}

export function toggleMenuPanel(app: App): void {
  const panel = app.root.querySelector('[data-testid="menu-panel"]') as HTMLElement | null;
  if (!panel) return;
  // HAMBURGER-FIRST-CLICK-DEAD (b225): only a menu the player can see is closed by ☰. A panel
  // left un-hidden by a path that never said so (aria-expanded false, no box, or covered by
  // a window that just closed) used to take the first click just to close it.
  const btn = app.root.querySelector('[data-testid="btn-menu"]');
  const r = panel.getBoundingClientRect();
  const seen = !panel.hidden && btn?.getAttribute('aria-expanded') === 'true' && r.width > 0 && r.height > 0 && getComputedStyle(panel).visibility !== 'hidden';
  if (seen) {
    closeMenuPanel(app);
    return;
  }
  renderMenuPanel(app);
  panel.hidden = false;
  app.root.querySelector('[data-testid="btn-menu"]')?.setAttribute('aria-expanded', 'true');
  (panel.querySelector('.menu-item') as HTMLElement | null)?.focus();
}

// ---------------------------------------------------------------------------
// Phone drawer grouping
// ---------------------------------------------------------------------------

type NavEl = HTMLElement & { __orig?: Element[] };

function drawerButton(app: App, c: Command): HTMLElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'hud-nav-btn menu-cmd';
  b.dataset.testid = `menu-${c.id}`;
  const chk = c.checked ? c.checked(app) : null;
  if (chk !== null) b.setAttribute('aria-pressed', String(chk));
  b.innerHTML = `<span class="hud-btn-ico">${cmdIcon(c)}</span><span class="hud-btn-label">${esc(c.label)}</span>${chk ? '<span class="menu-on">On</span>' : ''}`;
  b.addEventListener('click', () => {
    sfxUiClick();
    c.run(app);
  });
  return b;
}

/** Desktop: the file/audio buttons live in the ☰ panel's quick strip; phone: in the drawer. */
function syncQuickStrip(app: App): void {
  const file = app.root.querySelector('[data-testid="hud-file"]') as HTMLElement | null;
  const nav = app.root.querySelector('[data-testid="hud-drawer"]') as HTMLElement | null;
  if (!file || !nav) return;
  const quick = app.root.querySelector('[data-testid="menu-panel"] .menu-quick') as HTMLElement | null;
  const want = !app.isCompact() && quick ? quick : nav;
  if (file.parentElement !== want) want.appendChild(file);
}

function groupDrawer(app: App, nav: NavEl): void {
  syncQuickStrip(app);
  // Remember where every nested button lived (the file group is a nested container).
  (nav as NavEl & { __homes?: [Element, Element][] }).__homes = [...nav.querySelectorAll('[data-testid]')].map((el) => [el, el.parentElement!] as [Element, Element]);
  nav.__orig = [...nav.children];
  const head = nav.querySelector('.drawer-head');
  const frag = document.createDocumentFragment();
  for (const gr of GROUPS) {
    const cmds = groupCommands(app, gr.id, true);
    if (!cmds.length) continue;
    const sec = document.createElement('section');
    sec.className = 'drawer-group';
    sec.dataset.menuGroup = gr.id;
    sec.dataset.testid = `drawer-group-${gr.id}`;
    const h = document.createElement('h3');
    h.className = 'drawer-group-title';
    h.textContent = gr.label;
    sec.appendChild(h);
    for (const c of cmds) {
      const ex = c.existing ? (nav.querySelector(`[data-testid="${c.existing}"]`) as HTMLElement | null) : null;
      // SCIENCE-ADVISOR-PHONE (b198): the reused Science toolbar button reads as the menu's
      // "Science Advisor" (F6) entry in the phone drawer, so the 390px menu names the route.
      if (ex && c.id === 'science') relabel(ex, c.label);
      sec.appendChild(ex ?? drawerButton(app, c));
    }
    frag.appendChild(sec);
  }
  if (head) head.after(frag);
  else nav.prepend(frag);
  nav.dataset.grouped = '1';
}

function relabel(el: HTMLElement, label: string): void {
  const lbl = el.querySelector('.hud-btn-label') as HTMLElement | null;
  if (!lbl) return;
  if (el.dataset.navLabel == null) el.dataset.navLabel = lbl.textContent ?? '';
  lbl.textContent = label;
  el.setAttribute('aria-label', label);
}

function unrelabel(el: HTMLElement): void {
  const was = el.dataset.navLabel;
  if (was == null) return;
  const lbl = el.querySelector('.hud-btn-label') as HTMLElement | null;
  if (lbl) lbl.textContent = was;
  el.setAttribute('aria-label', was);
  delete el.dataset.navLabel;
}

function ungroupDrawer(nav: NavEl): void {
  if (!nav.__orig) return;
  nav.querySelectorAll<HTMLElement>('[data-nav-label]').forEach(unrelabel);
  const homes = (nav as NavEl & { __homes?: [Element, Element][] }).__homes ?? [];
  for (const [el, home] of homes) if (home !== nav && el.parentElement !== home) home.appendChild(el);
  for (const el of nav.__orig) nav.appendChild(el);
  nav.querySelectorAll('.drawer-group').forEach((s) => s.remove());
  delete nav.dataset.grouped;
  nav.__orig = undefined;
}

/** Group the drawer on compact layouts, restore the toolbar on desktop. */
export function syncNavLayout(app: App): void {
  const nav = app.root.querySelector('[data-testid="hud-drawer"]') as NavEl | null;
  if (!nav) return;
  const compact = app.isCompact();
  if (compact && nav.dataset.grouped !== '1') groupDrawer(app, nav);
  else if (!compact && nav.dataset.grouped === '1') ungroupDrawer(nav);
  if (!compact) closeMenuPanel(app);
  else app.closeDrawer?.();
  syncQuickStrip(app);
}

/** Cheat mode / Retire availability changed: rebuild whatever menu is showing. */
export function refreshMenus(app: App): void {
  const nav = app.root.querySelector('[data-testid="hud-drawer"]') as NavEl | null;
  if (nav?.dataset.grouped === '1') {
    ungroupDrawer(nav);
    groupDrawer(app, nav);
  }
  const panel = app.root.querySelector('[data-testid="menu-panel"]') as HTMLElement | null;
  if (panel && !panel.hidden) renderMenuPanel(app);
}

// ---------------------------------------------------------------------------
// Install (called at the end of mountPlayUI)
// ---------------------------------------------------------------------------

export function installMenus(app: App): void {
  registerKeysPedia();
  // A fresh HUD starts in normal (move) mode.
  view.pieces = false;
  const btn = app.root.querySelector('[data-testid="btn-menu"]') as HTMLElement | null;
  if (btn && !btn.querySelector('.hud-menu-label')) {
    btn.insertAdjacentHTML('beforeend', '<span class="hud-menu-label">Menu</span>');
    btn.setAttribute('aria-haspopup', 'true');
    btn.title = 'Menu: Game, Kingdom, View, Orders, Advisors, World, Civilopedia';
  }
  // Lives in the shell (not the clipped HUD row), dropped just under the HUD.
  const header = app.root.querySelector('#game');
  if (header && !app.root.querySelector('[data-testid="menu-panel"]')) {
    const panel = document.createElement('div');
    panel.className = 'menu-panel';
    panel.dataset.testid = 'menu-panel';
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', 'Game menus');
    panel.hidden = true;
    const quick = document.createElement('div');
    quick.className = 'menu-quick';
    quick.dataset.testid = 'menu-quick';
    panel.appendChild(quick);
    // A quick-strip action closes the panel after firing; MENU-STAYS-OPEN: the audio
    // toggles too, like every other menu item.
    quick.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest('button');
      if (!b) return;
      closeMenuPanel(app);
      // Capture phase: the audio toggles redraw their icon, detaching the clicked target.
    }, true);
    header.appendChild(panel);
    // Click outside closes it.
    document.addEventListener(
      'pointerdown',
      (ev) => {
        if (panel.hidden) return;
        const t = ev.target as Node;
        if (panel.contains(t) || btn?.contains(t)) return;
        closeMenuPanel(app);
      },
      true
    );
  }
  // Toolbar tooltips carry the Civ II hotkey.
  for (const c of COMMANDS) {
    if (!c.existing || !c.keys?.length) continue;
    const el = app.root.querySelector(`[data-testid="${c.existing}"]`) as HTMLElement | null;
    if (!el || el.dataset.hotkey) continue;
    const key = keyText(c.keys[0]!);
    el.dataset.hotkey = key;
    el.setAttribute('aria-keyshortcuts', key.replace(/\+/g, '+'));
    // installHudTips moved the title into data-tip (the styled tooltip); extend whichever holds it.
    const add = (t: string) => (/\)$/.test(t) ? t.replace(/\)$/, ` · ${key})`) : `${t} (${key})`);
    if (el.dataset.tip) el.dataset.tip = add(el.dataset.tip);
    else el.setAttribute('title', add(el.getAttribute('title') ?? c.label));
  }
  syncNavLayout(app);
  if (!(app as unknown as { __b4Resize?: boolean }).__b4Resize) {
    (app as unknown as { __b4Resize?: boolean }).__b4Resize = true;
    window.addEventListener('resize', () => syncNavLayout(app));
  }
}
