/**
 * Civ II command registry (A4 UI-01…UI-48): every menu command with its group,
 * Civ II hotkey and action. The desktop menu, the phone drawer, the keyboard handler,
 * the keyboard help screen and the Civilopedia "Keyboard Shortcuts" article all read
 * this one list, so a command's hotkey is shown wherever the command is.
 */
import type { App } from './app';
import { addPediaEntries, allPediaEntries, lineParts, plainLine, type PediaEntry } from '../game/pedia';
import { CIVS } from '../game/types';
import { esc, showSaves } from './screens';
import { glyph } from './glyphs';
import { showWorldReport } from './reports';
import { showThroneRoom } from './palaceUi';
import { showHighCouncil } from './councilUi';
import { gamePref } from './reportPrefs';
import { showWondersLedger, showHistorians } from './ledgerUi';
import {
  showFindCity,
  centerOnCapital,
  toggleViewPieces,
  toggleHiddenTerrain,
  zoomToggle,
  zoomStandard,
  zoomMaxIn,
  zoomMaxOut,
  zoomMediumOut,
  view,
  viewKey,
  animPref,
  setAnimPref,
  type AnimPref,
} from './mapview';
import { cycleCity } from './cityscreen-extras';
import { showCityView, cityViewTarget } from './cityView';
import { quitFlow, exportSave, pickImportFile } from './saves2';
import { exportWorldFile } from './premadeUi';
import { openMapEditor, mapEditorEsc } from './mapEditor';
import { showEditKing, showScenarioParams, showRulesEditor } from './editorsUi';
import { cheatActive, toggleCheatMode, showCheatPanel, cheatRevealMap, type CheatSection } from './cheat';
import { APP_VERSION, BUILD_DATE } from './build-info';
import { sfxUiClick, sfxUiOpenModal, isSfxMuted, isMusicMuted, MUSIC_TRACKS, pickMusic, pickedMusic, type MusicPick } from '../game/sound';

export type MenuGroupId = 'game' | 'kingdom' | 'view' | 'orders' | 'advisors' | 'world' | 'cheat' | 'help';

export interface KeyBinding {
  key: string;
  ctrl?: boolean;
  shift?: boolean;
}

export interface Command {
  id: string;
  group: MenuGroupId;
  label: string;
  keys?: KeyBinding[];
  /** Plain letter keys only fire on the bare map (not while a report is open). */
  mapOnly?: boolean;
  run: (app: App) => void;
  /** Toolbar/drawer button that already does this (the phone drawer reuses it). */
  existing?: string;
  enabled?: (app: App) => boolean;
  checked?: (app: App) => boolean;
  visible?: (app: App) => boolean;
  /** Desktop menu only (the phone drawer has an equivalent already). */
  desktopOnly?: boolean;
  /** Start a new section in the menu before this command. */
  sep?: boolean;
  hint?: string;
}

export const GROUPS: { id: MenuGroupId; label: string }[] = [
  { id: 'game', label: 'Game' },
  { id: 'kingdom', label: 'Kingdom' },
  { id: 'view', label: 'View' },
  { id: 'orders', label: 'Orders' },
  { id: 'advisors', label: 'Advisors' },
  { id: 'world', label: 'World' },
  { id: 'cheat', label: 'Cheat' },
  { id: 'help', label: 'Civilopedia' },
];

type AppX = App & { showTaxRates?: () => void; showScore?: () => void; showRetire?: () => void };
const x = (app: App) => app as AppX;
const click = (app: App, testId: string) => (app.root.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null)?.click();

// ---------------------------------------------------------------------------
// Shared actions used by commands and other modules
// ---------------------------------------------------------------------------

/** Kingdom ▸ Tax Rate: build1's dialog when present, else the Research screen's rates. */
export function openTaxRates(app: App): void {
  const a = x(app);
  if (typeof a.showTaxRates === 'function') {
    a.showTaxRates();
    return;
  }
  app.techSettingsOpen = true;
  app.showTech();
  const el = app.root.querySelector('[data-testid="tech-rates"]') as HTMLElement | null;
  el?.scrollIntoView({ block: 'nearest' });
  (el?.querySelector('input,button') as HTMLElement | null)?.focus();
}

/** Open the Civilopedia on one entry (from a production row, the tech tree, a report…). */
export function openPediaEntry(app: App, id: string): void {
  const e = allPediaEntries().find((p) => p.id === id);
  if (!e) return;
  app.pediaCategory = e.category;
  app.pediaQuery = '';
  app.pediaSelectedId = e.id;
  app.showPedia();
  const row = app.root.querySelector(`[data-pedia-id="${e.id}"]`) as HTMLElement | null;
  row?.scrollIntoView({ block: 'nearest' });
}

/** A Civilopedia detail line with `[[id]]` cross-references rendered as links (PED-06). */
export function pediaLineHtml(line: string): string {
  return lineParts(line)
    .map((p) => ('id' in p ? `<button type="button" class="pedia-link" data-pedia-link="${p.id}" data-testid="pedia-link-${p.id}">${esc(p.name)}</button>` : p.text))
    .join('');
}

const pediaBack: string[] = [];

/** Wire Civilopedia links (`data-pedia-link` inside the pedia, `data-pedia-open` anywhere). */
export function bindPediaLinks(app: App, root: HTMLElement): void {
  root.querySelectorAll('[data-pedia-link]').forEach((b) =>
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      sfxUiClick();
      if (app.pediaSelectedId) pediaBack.push(app.pediaSelectedId);
      openPediaEntry(app, (b as HTMLElement).dataset.pediaLink!);
    })
  );
  root.querySelectorAll('[data-pedia-open]').forEach((b) =>
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      sfxUiClick();
      pediaBack.length = 0;
      openPediaEntry(app, (b as HTMLElement).dataset.pediaOpen!);
    })
  );
  // Back button inside the Civilopedia after following a link.
  const detail = root.querySelector('[data-testid="pedia-detail"]');
  if (detail && pediaBack.length) {
    const prev = allPediaEntries().find((p) => p.id === pediaBack[pediaBack.length - 1]);
    if (prev) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'pedia-back';
      back.dataset.testid = 'pedia-back';
      back.className = 'btn btn--sm btn--ghost pedia-back';
      back.innerHTML = `${glyph('chevleft')}${esc(prev.name)}`;
      back.addEventListener('click', () => {
        const id = pediaBack.pop()!;
        openPediaEntry(app, id);
      });
      detail.prepend(back);
    }
  }
}

// ---------------------------------------------------------------------------
// The registry
// ---------------------------------------------------------------------------

const k = (key: string, mods: { ctrl?: boolean; shift?: boolean } = {}): KeyBinding => ({ key, ...mods });

export const COMMANDS: Command[] = [
  // Game
  { id: 'options', group: 'game', label: 'Game Options', keys: [k('o', { ctrl: true })], existing: 'btn-options', run: (a) => a.showGameOptions() },
  { id: 'graphics', group: 'game', label: 'Graphic Options', keys: [k('p', { ctrl: true })], desktopOnly: true, run: (a) => openOptionsAt(a, 'opt-diploPortraits') },
  { id: 'cityreport', group: 'game', label: 'City Report Options', keys: [k('e', { ctrl: true })], desktopOnly: true, run: (a) => openOptionsAt(a, 'opt-cr-disorder') },
  { id: 'save', group: 'game', label: 'Save Game…', keys: [k('s', { ctrl: true })], existing: 'btn-saves', sep: true, run: (a) => showSaves(a, { focusName: true }) },
  { id: 'load', group: 'game', label: 'Load Game…', keys: [k('l', { ctrl: true })], desktopOnly: true, run: (a) => a.showSaves() },
  { id: 'quicksave', group: 'game', label: 'Quick Save', existing: 'btn-save', run: (a) => click(a, 'btn-save') },
  { id: 'quickload', group: 'game', label: 'Quick Load', existing: 'btn-load', run: (a) => click(a, 'btn-load') },
  { id: 'savemap', group: 'game', label: 'Save Map…', run: (a) => void exportWorldFile(a), hint: 'Map file (terrain, rivers, resources, starts) for Start on Premade World' },
  { id: 'export', group: 'game', label: 'Export Game to File', run: (a) => exportSave(a, null) },
  { id: 'import', group: 'game', label: 'Import Save File…', run: (a) => pickImportFile(a, false) },
  { id: 'sfx', group: 'game', label: 'Sound Effects', existing: 'btn-mute-sfx', sep: true, run: (a) => click(a, 'btn-mute-sfx'), checked: () => !sfxMutedNow() },
  { id: 'music', group: 'game', label: 'Music', existing: 'btn-mute-music', run: (a) => click(a, 'btn-mute-music'), checked: () => !musicMutedNow() },
  { id: 'music-pick', group: 'game', label: 'Pick Music…', run: (a) => showPickMusic(a) },
  { id: 'cheatmode', group: 'game', label: 'Cheat Mode', keys: [k('k', { ctrl: true })], sep: true, run: (a) => void toggleCheatMode(a), checked: (a) => cheatActive(a) },
  { id: 'retire', group: 'game', label: 'Retire', keys: [k('r', { ctrl: true })], visible: (a) => typeof x(a).showRetire === 'function', run: (a) => x(a).showRetire?.() },
  { id: 'quit', group: 'game', label: 'Quit', keys: [k('q', { ctrl: true })], run: (a) => quitFlow(a) },
  // Kingdom
  { id: 'tax', group: 'kingdom', label: 'Tax Rate', keys: [k('t', { shift: true })], existing: 'btn-tax', run: (a) => openTaxRates(a) },
  { id: 'findcity', group: 'kingdom', label: 'Find City', keys: [k('f', { shift: true })], run: (a) => showFindCity(a) },
  { id: 'capital', group: 'kingdom', label: 'Centre on Capital', keys: [k('c', { shift: true })], run: (a) => centerOnCapital(a) },
  { id: 'gov', group: 'kingdom', label: 'Government', existing: 'btn-gov', sep: true, run: (a) => a.showGov() },
  { id: 'revolution', group: 'kingdom', label: 'REVOLUTION!', keys: [k('r', { shift: true })], run: (a) => a.showGov() },
  { id: 'throne', group: 'kingdom', label: 'View Throne Room', keys: [k('h', { shift: true })], sep: true, run: (a) => showThroneRoom(a) },
  // View
  { id: 'viewpieces', group: 'view', label: 'View Pieces', keys: [k('v')], mapOnly: true, run: (a) => toggleViewPieces(a), checked: () => view.pieces, hint: 'Inspect tiles without moving units' },
  { id: 'hidden', group: 'view', label: 'Show Hidden Terrain', keys: [k('t')], mapOnly: true, run: (a) => toggleHiddenTerrain(a), checked: (a) => !!a.renderer?.hideUnitsAndCities },
  { id: 'grid', group: 'view', label: 'Show Map Grid', keys: [k('g', { ctrl: true })], run: (a) => toggleGrid(a), checked: (a) => !!a.renderer?.showGrid },
  { id: 'center', group: 'view', label: 'Center View', keys: [k('c')], mapOnly: true, run: (a) => a.centerOnSelection(), hint: 'handled by the map' },
  { id: 'zoomin', group: 'view', label: 'Zoom In', keys: [k('+'), k('=')], mapOnly: true, sep: true, run: (a) => a.zoomBy(0.25), hint: 'handled by the map' },
  { id: 'zoomout', group: 'view', label: 'Zoom Out', keys: [k('-')], mapOnly: true, run: (a) => a.zoomBy(-0.25), hint: 'handled by the map' },
  { id: 'zoomclose', group: 'view', label: 'Close-up / Normal Zoom', keys: [k('z')], mapOnly: true, run: (a) => zoomToggle(a) },
  { id: 'zoomstd', group: 'view', label: 'Standard Zoom', keys: [k('z', { shift: true })], run: (a) => zoomStandard(a) },
  { id: 'zoommax', group: 'view', label: 'Max Zoom In', keys: [k('z', { ctrl: true })], run: (a) => zoomMaxIn(a) },
  { id: 'zoommed', group: 'view', label: 'Medium Zoom Out', keys: [k('x', { shift: true })], run: (a) => zoomMediumOut(a) },
  { id: 'zoommin', group: 'view', label: 'Max Zoom Out', keys: [k('x', { ctrl: true })], run: (a) => zoomMaxOut(a) },
  { id: 'cityview', group: 'view', label: 'City View', sep: true, run: (a) => showCityView(a), enabled: (a) => !!cityViewTarget(a), hint: 'The selected city as a little town' },
  { id: 'anim', group: 'view', label: 'Animate Unit Moves', sep: true, run: (a) => cycleAnim(a), checked: () => animPref() !== 'off', hint: 'All · Own only · Off' },
  // Orders (static entries; the unit's own orders are added live from the order panel)
  { id: 'nextunit', group: 'orders', label: 'Next Unit', keys: [k('Tab')], mapOnly: true, run: (a) => a.selectNextMovableUnit({ cycle: true }) && a.updateHUD(), hint: 'handled by the map' },
  { id: 'skip', group: 'orders', label: 'Skip Unit', keys: [k('Space')], mapOnly: true, run: (a) => (a.skipSelectedUnitMoves(), a.updateHUD()), hint: 'handled by the map' },
  { id: 'endturn', group: 'orders', label: 'End Turn', keys: [k('Enter')], mapOnly: true, run: (a) => a.menuEndTurn(), hint: 'handled by the map' },
  { id: 'endturn-now', group: 'orders', label: 'End Turn Now', keys: [k('n', { ctrl: true })], run: (a) => void a.requestEndTurn(), hint: 'handled by the map' },
  // Advisors
  { id: 'citystatus', group: 'advisors', label: 'City Status', keys: [k('F1')], run: (a) => a.showAdvisors('cities') },
  { id: 'defense', group: 'advisors', label: 'Defense Minister', keys: [k('F2')], run: (a) => a.showAdvisors('military') },
  { id: 'foreign', group: 'advisors', label: 'Foreign Minister', keys: [k('F3')], existing: 'btn-diplo', run: (a) => a.showDiplo() },
  { id: 'attitude', group: 'advisors', label: 'Attitude Advisor', keys: [k('F4')], run: (a) => a.showAdvisors('attitude') },
  { id: 'trade', group: 'advisors', label: 'Trade Advisor', keys: [k('F5')], run: (a) => a.showAdvisors('trade') },
  { id: 'science', group: 'advisors', label: 'Science Advisor', keys: [k('F6')], existing: 'btn-tech', run: (a) => click(a, 'btn-tech') },
  { id: 'intel', group: 'advisors', label: 'Intelligence Report', run: (a) => a.showAdvisors('intel') },
  { id: 'casualties', group: 'advisors', label: 'Casualty Timeline', keys: [k('d', { ctrl: true })], run: (a) => a.showAdvisors('casualties') },
  { id: 'council', group: 'advisors', label: 'Consult High Council', sep: true, run: (a) => (gamePref('highCouncil') ? showHighCouncil(a) : a.showAdvisors()) },
  { id: 'palace', group: 'advisors', label: 'The Palace', run: (a) => showThroneRoom(a) },
  { id: 'overview', group: 'advisors', label: 'Advisors Overview', existing: 'btn-advisors', sep: true, run: (a) => a.showAdvisors('overview') },
  // World
  { id: 'wonders', group: 'world', label: 'Wonders of the World', keys: [k('F7')], run: (a) => showWorldReport(a, 'wonders') },
  { id: 'ledger', group: 'world', label: 'Wonders Ledger', run: (a) => showWondersLedger(a) },
  { id: 'historians', group: 'world', label: "Historians' Report", run: (a) => showHistorians(a) },
  { id: 'top5', group: 'world', label: 'Top 5 Cities', keys: [k('F8')], run: (a) => showWorldReport(a, 'top5') },
  { id: 'score', group: 'world', label: 'Civilization Score', keys: [k('F9')], visible: (a) => typeof x(a).showScore === 'function', run: (a) => x(a).showScore?.() },
  { id: 'hof', group: 'world', label: 'Hall of Fame', run: (a) => a.showHallOfFame() },
  { id: 'demographics', group: 'world', label: 'Demographics', keys: [k('F11')], run: (a) => showWorldReport(a, 'demographics') },
  { id: 'space', group: 'world', label: 'Spaceships', keys: [k('F12')], existing: 'btn-space', run: (a) => a.showSpaceship() },
  // Cheat (shown while cheat mode is on)
  ...(
    [
      ['cheat-unit', 'Create Unit', 'F1', 'unit'],
      ['cheat-reveal', 'Reveal Map', 'F2', 'reveal'],
      ['cheat-civ', 'Set Human Player', 'F3', 'civ'],
      ['cheat-year', 'Set Game Year', 'F4', 'year'],
      ['cheat-kill', 'Kill Civilization', 'F5', 'kill'],
      ['cheat-tech', 'Technology Advance', 'F6', 'tech'],
      ['cheat-gov', 'Force Government', 'F7', 'gov'],
      ['cheat-terrain', 'Change Terrain at Cursor', 'F8', 'terrain'],
      ['cheat-gold', 'Change Money', 'F9', 'gold'],
    ] as const
  ).map(
    ([id, label, fk, sec]): Command => ({
      id,
      group: 'cheat',
      label,
      keys: [k(fk, { shift: true })],
      visible: (a) => cheatActive(a),
      run: (a) => (sec === 'reveal' ? cheatRevealMap(a) : showCheatPanel(a, sec as CheatSection)),
    })
  ),
  { id: 'cheat-unitedit', group: 'cheat', label: 'Edit Unit', keys: [k('u', { ctrl: true, shift: true })], visible: (a) => cheatActive(a), run: (a) => showCheatPanel(a, 'unitedit') },
  { id: 'cheat-destroy', group: 'cheat', label: 'Destroy Units at Cursor', keys: [k('d', { ctrl: true, shift: true })], visible: (a) => cheatActive(a), run: (a) => showCheatPanel(a, 'unit') },
  { id: 'cheat-city', group: 'cheat', label: 'Edit City', keys: [k('c', { ctrl: true, shift: true })], visible: (a) => cheatActive(a), run: (a) => showCheatPanel(a, 'city') },
  { id: 'cheat-king', group: 'cheat', label: 'Edit King', keys: [k('k', { ctrl: true, shift: true })], sep: true, visible: (a) => cheatActive(a), run: (a) => showEditKing(a) },
  { id: 'cheat-scenario', group: 'cheat', label: 'Scenario Parameters', keys: [k('p', { ctrl: true, shift: true })], visible: (a) => cheatActive(a), run: (a) => showScenarioParams(a) },
  { id: 'cheat-mapedit', group: 'cheat', label: 'Map Editor', keys: [k('m', { ctrl: true, shift: true })], visible: (a) => cheatActive(a), run: (a) => openMapEditor(a) },
  { id: 'cheat-rules', group: 'cheat', label: 'Rules Editor', visible: (a) => cheatActive(a), run: (a) => showRulesEditor(a) },
  { id: 'cheat-panel', group: 'cheat', label: 'All Cheats…', sep: true, visible: (a) => cheatActive(a), run: (a) => showCheatPanel(a, 'all') },
  // Help
  { id: 'pedia', group: 'help', label: 'Civilopedia', existing: 'btn-pedia', run: (a) => a.showPedia() },
  { id: 'keys', group: 'help', label: 'Keyboard Shortcuts', keys: [k('?', { shift: true })], desktopOnly: true, run: (a) => showKeyboardHelp(a) },
  { id: 'about', group: 'help', label: 'About Epoch II', run: (a) => showAbout(a) },
];

const sfxMutedNow = () => isSfxMuted();
const musicMutedNow = () => isMusicMuted();

function toggleGrid(app: App): void {
  const on = !app.prefs().showGrid;
  app.setPref('showGrid', on);
  if (app.renderer) app.renderer.showGrid = on;
  app.requestRender();
  app.showToast(on ? 'Map grid on' : 'Map grid off');
}

function cycleAnim(app: App): void {
  const order: AnimPref[] = ['all', 'own', 'off'];
  const next = order[(order.indexOf(animPref()) + 1) % order.length]!;
  setAnimPref(next);
  app.showToast(next === 'all' ? 'Unit moves animate (yours and visible enemies)' : next === 'own' ? 'Only your units animate' : 'Unit animation off');
}

function openOptionsAt(app: App, testId: string): void {
  app.showGameOptions();
  const el = app.root.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  el?.scrollIntoView({ block: 'center' });
  el?.focus();
}

export function commandVisible(app: App, c: Command): boolean {
  return c.visible ? c.visible(app) : true;
}

export function keyText(b: KeyBinding): string {
  const name = b.key === ' ' ? 'Space' : b.key.length === 1 ? b.key.toUpperCase() : b.key;
  return `${b.ctrl ? 'Ctrl+' : ''}${b.shift && b.key !== '?' ? 'Shift+' : ''}${name === '+' ? '+' : name}`;
}

export function commandKeyText(c: Command): string {
  return c.keys?.[0] ? keyText(c.keys[0]) : '';
}

// ---------------------------------------------------------------------------
// Keyboard
// ---------------------------------------------------------------------------

/** Screens where a new report/dialog may replace the current one. */
const BLOCKING = new Set(['title', 'newgame', 'science-picker', 'production-picker', 'victory', 'defeat']);

function matches(b: KeyBinding, e: KeyboardEvent): boolean {
  if (!!b.ctrl !== e.ctrlKey) return false;
  if (e.altKey || e.metaKey) return false;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (b.key === '?') return e.key === '?';
  if (!!b.shift !== e.shiftKey) return false;
  if (b.key === 'Space') return e.code === 'Space';
  return key === b.key.toLowerCase() || (b.key.length > 1 && e.key === b.key);
}

/**
 * Civ II hotkeys. Called first from App.onKeyDown; returns true when it handled the
 * key (the caller then stops). Unit order keys stay with the App's own handler.
 */
export function handleHotkey(app: App, e: KeyboardEvent): boolean {
  const g = app.game;
  if (!g) return false;
  // A confirmation dialog owns the keyboard.
  if (app.root.querySelector('.confirm-layer')) return true;
  const menuOpen = !!app.root.querySelector('[data-testid="menu-panel"]:not([hidden])');
  if (menuOpen && e.key === 'Escape') {
    closeMenuPanel(app);
    return true;
  }
  if (e.key === 'Escape' && app.screen === 'playing' && mapEditorEsc(app)) return true;
  // Phones: Esc folds the world-map popover before anything else (desktop keeps it docked).
  if (e.key === 'Escape' && app.screen === 'playing' && app.minimapOpen && app.isCompact()) {
    app.setMinimapOpen(false);
    return true;
  }
  if (e.key === 'Escape' && view.pieces && app.screen === 'playing') {
    const info = app.root.querySelector('[data-testid="tile-info"]');
    if (info && !info.classList.contains('hidden')) return false;
    toggleViewPieces(app);
    return true;
  }
  // City screen: ← / → cycle cities.
  if (app.screen === 'city' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    const overlay = app.root.querySelector('[data-testid="city-modal"]');
    if (overlay && cycleCity(app, e.key === 'ArrowLeft' ? -1 : 1)) {
      e.preventDefault();
      return true;
    }
  }
  if (app.screen === 'playing' && !e.ctrlKey && !e.altKey && !e.metaKey && view.pieces && viewKey(app, e)) {
    e.preventDefault();
    return true;
  }
  if (BLOCKING.has(app.screen) || app.sciencePickerGate || app.productionPickerGate) return false;
  // SAVE-NAME-FIRST-KEY-COMMITS: while Save/Load is open, only Esc closes it — letter keys
  // must reach the name field (or do nothing), never Fortify / menu commands that rebuild UI.
  if (app.screen === 'saves') {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      app.closeOverlayToMap();
      return true;
    }
    return true;
  }
  const onMap = app.screen === 'playing';
  for (const c of COMMANDS) {
    if (!c.keys || c.hint === 'handled by the map') continue;
    if (!c.keys.some((b) => matches(b, e))) continue;
    if (c.mapOnly && !onMap) continue;
    if (!commandVisible(app, c)) continue;
    if (c.enabled && !c.enabled(app)) continue;
    e.preventDefault();
    e.stopPropagation();
    closeMenuPanel(app);
    if (app.drawerOpen) app.closeDrawer();
    c.run(app);
    return true;
  }
  // Swallow browser shortcuts that collide with Civ II keys (F5 reload, Ctrl+D bookmark…).
  if (/^F([1-9]|1[0-2])$/.test(e.key) && !e.ctrlKey) {
    e.preventDefault();
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Keyboard help, About, Civilopedia article
// ---------------------------------------------------------------------------

/** Unit orders the App's own handler (and build2's movement keys) provide. */
export const UNIT_KEYS: [string, string][] = [
  ['Keypad / arrow keys', 'Move the active unit one tile (attack, enter a city)'],
  ['Shift+arrows · WASD', 'Pan the map'],
  ['B', 'Found city (Settlers) · Rebase (aircraft)'],
  ['F', 'Fortify · Fortress (Settlers)'],
  ['S', 'Sentry'],
  ['W', 'Wait (come back to this unit later)'],
  ['U', 'Wake · Unload a ship'],
  ['G', 'Goto'],
  ['Click a stack · More ▸ Move all', 'Units here: Move all (one Goto for the whole stack), Wake all, Fortify all'],
  ['I · M · R · O', 'Irrigate · Mine · Road / Railroad · Transform (Engineers)'],
  ['E · L', 'Airbase (Settlers) · Airlift'],
  ['P · Shift+P', 'Pillage (asks first / at once) · Clean pollution · Paradrop'],
  ['H', 'Home city (in a city) · Go home'],
  ['J', 'Join city'],
  ['X', 'Explore'],
  ['K', 'Auto-work (Settlers)'],
  ['Shift+D', 'Disband'],
  ['Space', 'Skip this unit'],
  ['Tab / .', 'Next unit'],
  ['Enter', 'End turn (or next unit that needs orders)'],
  ['Ctrl+N', 'End turn now, even with units unmoved'],
  ['C', 'Centre on the active unit'],
  ['Esc', 'Close the open window (on an empty map: Game Options)'],
];

function helpSections(app: App | null): { title: string; rows: [string, string][] }[] {
  const groups = GROUPS.filter((gr) => gr.id !== 'orders' && (gr.id !== 'cheat' || (app && cheatActive(app))));
  const out = groups
    .map((gr) => ({
      title: gr.label === 'Civilopedia' ? 'Help' : gr.label,
      rows: COMMANDS.filter((c) => c.group === gr.id && c.keys && (!app || commandVisible(app, c))).map((c) => [c.keys!.map(keyText).join(' / '), c.label] as [string, string]),
    }))
    .filter((s) => s.rows.length);
  out.splice(3, 0, { title: 'Orders & units', rows: UNIT_KEYS });
  out.push({ title: 'City screen', rows: [['← / →', 'Previous / next city'], ['Click the centre tile', 'Auto-arrange citizens'], ['Esc', 'Close']] });
  return out;
}

export function showKeyboardHelp(app: App): void {
  if (!app.game) return;
  if ((app.screen as string) !== 'keys') sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'keys';
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  overlay.innerHTML = `<div class="modal keys-modal" data-testid="keys-modal">
    ${app.modalTitlebar('Keyboard Shortcuts', 'Civ II keys')}
    <div class="modal-body">
      <div class="keys-grid">${helpSections(app)
        .map(
          (s) => `<section class="card keys-sec"><h4>${esc(s.title)}</h4><dl>${s.rows.map(([kk, l]) => `<dt><kbd>${esc(kk)}</kbd></dt><dd>${esc(l)}</dd>`).join('')}</dl></section>`
        )
        .join('')}</div>
      <p class="muted keys-foot">These keys are also in the Civilopedia under Rules ▸ Keyboard Shortcuts. On Mac, use Ctrl (not ⌘).</p>
    </div>
  </div>`;
  app.bindModalClose(overlay);
}

/** Game ▸ Pick Music (UI-05): choose a track or let the game pick peace/war. */
export function showPickMusic(app: App): void {
  const g = app.game;
  if (!g) return;
  sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'music';
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  const cur = pickedMusic();
  overlay.innerHTML = `<div class="modal music-modal" data-testid="music-modal">
    ${app.modalTitlebar('Pick Music')}
    <div class="modal-body">
      <ul class="music-list" role="radiogroup" aria-label="Music track">${MUSIC_TRACKS.map(
        (t) => `<li><button type="button" role="radio" aria-checked="${cur === t.id}" class="btn btn--secondary music-track${cur === t.id ? ' active' : ''}" data-track="${t.id}" data-testid="music-track-${t.id}">${esc(t.label)}</button></li>`
      ).join('')}</ul>
      ${isMusicMuted() ? '<p class="muted">Music is muted. Unmute it in Game ▸ Music or Options to hear the track.</p>' : ''}
    </div>
  </div>`;
  app.bindModalClose(overlay);
  overlay.querySelectorAll('[data-track]').forEach((b) =>
    b.addEventListener('click', () => {
      pickMusic((b as HTMLElement).dataset.track as MusicPick, g.playerInWar(), g.musicEra());
      showPickMusic(app);
    })
  );
}

export function showAbout(app: App): void {
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  if (!app.game) return;
  sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'about';
  overlay.classList.remove('hidden');
  overlay.innerHTML = `<div class="modal about-modal" data-testid="about-modal">
    ${app.modalTitlebar('About Epoch II', `v${APP_VERSION}`)}
    <div class="modal-body">${aboutHtml()}</div>
  </div>`;
  app.bindModalClose(overlay);
}

/** Shared About / Credits body (title Credits uses it too). */
export function aboutHtml(): string {
  return `<div class="about-body">
    <img class="about-banner" src="./assets/title_banner.png" alt="Epoch II" width="366" height="80" />
    <p class="about-version" data-testid="about-version">Version <strong>${esc(APP_VERSION)}</strong>${BUILD_DATE ? ` · built ${esc(BUILD_DATE)}` : ''}</p>
    <p>A turn-based empire builder for the browser, playable with a mouse, keyboard or touch. It is a homage to the rules and feel of 1996's Civilization II.</p>
    <dl class="credits-dl">
      <dt>Created by</dt><dd>phyous</dd>
      <dt>Game systems</dt><dd>Cities, combat, diplomacy, espionage, governments, trade, pollution, the space race and AI rivals, reimplemented from the published Civ II rules</dd>
      <dt>Pixel art</dt><dd>Original terrain, units, cities and icons, generated by the project's own art scripts</dd>
      <dt>Audio</dt><dd>Original music beds and sound stingers</dd>
      <dt>Built with</dt><dd>TypeScript, HTML5 Canvas and Vite; tested with Playwright</dd>
      <dt>Save compression</dt><dd>LZ-String encoding scheme (pieroxy)</dd>
      <dt>Type</dt><dd data-testid="credits-fonts">Cinzel (The Cinzel Project Authors), Alegreya and Alegreya Sans (Huerta Tipográfica), used under the SIL Open Font License 1.1</dd>
    </dl>
    <p class="ip-note credits-disclaimer">Not affiliated with Civilization, MicroProse, Firaxis or Take-Two. All names, art and code are original.</p>
  </div>`;
}

let pediaAdded = false;
/** Rules ▸ Keyboard Shortcuts article built from the registry. */
export function registerKeysPedia(): void {
  if (pediaAdded) return;
  pediaAdded = true;
  const lines = helpSections(null).flatMap((s) => [`${s.title}: ${s.rows.map(([kk, l]) => `${kk} ${l}`).join(' · ')}`]);
  const e: PediaEntry = {
    id: 'rules_keys',
    category: 'rules',
    name: 'Keyboard Shortcuts',
    blurb: 'Civ II hotkeys: F1–F12 reports, Ctrl+S save, Shift+T taxes, unit orders',
    lines,
  };
  addPediaEntries([e]);
}

// ---------------------------------------------------------------------------
// Options additions: animation, pedia on discovery, cheat mode, About
// ---------------------------------------------------------------------------

const PEDIA_DISCOVERY_KEY = 'epoch-ii-pedia-discovery';
export function pediaOnDiscovery(): boolean {
  try {
    return localStorage.getItem(PEDIA_DISCOVERY_KEY) === '1';
  } catch {
    return false;
  }
}

export function optionsExtrasHtml(app: App): string {
  const a = animPref();
  const seg = (v: AnimPref, l: string) => `<button type="button" role="radio" data-anim="${v}" data-testid="opt-anim-${v}" aria-checked="${a === v}" class="${a === v ? 'active' : ''}">${l}</button>`;
  return `
    <div class="options-row options-row-wide"><span>Animate unit moves</span><span class="seg" role="radiogroup" aria-label="Animate unit moves">${seg('all', 'All')}${seg('own', 'Own only')}${seg('off', 'Off')}</span></div>
    <div class="options-row"><span>Civilopedia page on discovery</span>
      <button type="button" data-testid="opt-pedia-discovery" aria-pressed="${pediaOnDiscovery()}">${pediaOnDiscovery() ? 'On' : 'Off'}</button></div>
    <div class="options-row"><span>Cheat mode <span class="muted">(Ctrl+K; marks the game)</span></span>
      <button type="button" data-testid="opt-cheat" aria-pressed="${cheatActive(app)}" class="${cheatActive(app) ? 'danger' : ''}">${cheatActive(app) ? 'On' : 'Off'}</button></div>
    <div class="options-about" data-testid="opt-about"><span>Epoch II <strong>v${esc(APP_VERSION)}</strong>${app.game?.config.cheated ? ' · <span class="neg">cheated game</span>' : ''}</span>
      <button type="button" class="btn btn--ghost btn--sm" data-testid="opt-keys">Keyboard shortcuts</button>
      <button type="button" class="btn btn--ghost btn--sm" data-testid="opt-about-open">About</button></div>`;
}

export function bindOptionsExtras(app: App, overlay: HTMLElement): void {
  overlay.querySelectorAll('[data-anim]').forEach((b) =>
    b.addEventListener('click', () => {
      const v = (b as HTMLElement).dataset.anim as AnimPref;
      setAnimPref(v);
      overlay.querySelectorAll('[data-anim]').forEach((o) => {
        const on = (o as HTMLElement).dataset.anim === v;
        o.classList.toggle('active', on);
        o.setAttribute('aria-checked', String(on));
      });
      sfxUiClick();
    })
  );
  const pd = overlay.querySelector('[data-testid="opt-pedia-discovery"]') as HTMLButtonElement | null;
  pd?.addEventListener('click', () => {
    const on = !pediaOnDiscovery();
    try {
      localStorage.setItem(PEDIA_DISCOVERY_KEY, on ? '1' : '0');
    } catch {
      /* ignore */
    }
    pd.textContent = on ? 'On' : 'Off';
    pd.setAttribute('aria-pressed', String(on));
    sfxUiClick();
  });
  overlay.querySelector('[data-testid="opt-cheat"]')?.addEventListener('click', async () => {
    await toggleCheatMode(app);
    app.showGameOptions();
  });
  overlay.querySelector('[data-testid="opt-keys"]')?.addEventListener('click', () => showKeyboardHelp(app));
  overlay.querySelector('[data-testid="opt-about-open"]')?.addEventListener('click', () => showAbout(app));
}

/** Science picker: the discovered advance's Civilopedia summary (PED-07 option). */
export function discoveryPediaHtml(techId: string | null): string {
  if (!techId || !pediaOnDiscovery()) return '';
  const e = allPediaEntries().find((p) => p.id === techId);
  if (!e) return '';
  return `<div class="discovery-pedia" data-testid="discovery-pedia"><div class="section-title">Civilopedia: ${esc(e.name)}</div><ul>${e.lines.map((l) => `<li>${esc(plainLine(l))}</li>`).join('')}</ul></div>`;
}

// Menus import these lazily to avoid a cycle at module init.
export function closeMenuPanel(app: App): void {
  const p = app.root.querySelector('[data-testid="menu-panel"]') as HTMLElement | null;
  if (p && !p.hidden) {
    p.hidden = true;
    app.root.querySelector('[data-testid="btn-menu"]')?.setAttribute('aria-expanded', 'false');
    app.flushPromptsAfterMenu();
  }
}

export { CIVS, glyph };
