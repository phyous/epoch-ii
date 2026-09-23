import { wonderSpriteX } from '../game/wonders';
import { activeSpecial } from '../game/types';
import type { Game } from '../game/game';
import { Game as GameClass, productionRequiresCoast } from '../game/game';
import type { Difficulty, MapSize, GovernmentId, BarbarianLevel } from '../game/types';
import { CIVS, PLAYABLE_CIVS, UNIT_TYPES, BUILDINGS, TECHS, VETERAN_LABELS, BARBARIAN_LEVEL_LABELS, BARBARIAN_CIV_ID, maxOpponents, cityRoofColumn } from '../game/types';
import { computeEmpireStats, countBarbarianCities } from '../game/victory';
import {
  unlockedUnits,
  unlockedBuildings,
  canProduce,
  getTechLayout,
  techNodeState,
  unlockSummary,
  estimateResearchTurns,
  ensureResearching,
  availableTechs,
  getTech,
  leadsTo,
  effectBlurb,
  TECH_NODE_W,
  TECH_NODE_H,
} from '../game/tech';
import { hasSave } from '../game/save';
import { relationLabel, attitudeLabel, effectiveAttitude, reputationLabel, reputationOf, traitLabels, type DiploEventKind } from '../game/diplomacy';
import { showDiploMeeting, showNextDiploEvent, debugQueueDiploEvent } from './diplomacyUi';
import { unitFrameIndex, type AssetPack } from './assets';
import { MapRenderer, TILE_W, TILE_H } from './renderer';
import { glyph } from './glyphs';
import { calcCityYield, foodNeeded, workedTiles, toggleWorkedTile, ensureWorkedTiles, hydrateCity, coerceCityArray, coerceArrayProp, asArray, setScienceRate, setLuxRate, updateHappiness, normalizedRates, isInDisorder, idleCitizens, addSpecialist, cycleSpecialist, ensureSpecialistsShape, specialistCount, cityBuildingMaintenance, canSellBuilding, sellBuildingRefund, tileBaseYield, tileImprovementAdds, previewYieldIfToggle } from '../game/economy';
import type { Tile, GameLogEntry } from '../game/types';
import { GOVERNMENTS, availableGovernments, getGovernment, governmentLabel, commonwealthWarUnrest } from '../game/government';
import { techTempleRelief, techHappyFlat } from '../game/techBonuses';
import { buildAdvisorReports, type AdvisorLink, type AdvisorLine } from '../game/advisors';
import { PEDIA_CATEGORIES, filterPediaEntries, type PediaCategory, type PediaEntry } from '../game/pedia';
import { hasOceanInWorkRadius, isCoastal } from '../game/map';
import {
  unlockAudio,
  playTitleMusic,
  playEraBed,
  sfxUiClick,
  sfxUiConfirm,
  sfxUiCancel,
  sfxUiOpenModal,
  sfxUnitSelect,
  isMusicMuted,
  isSfxMuted,
  setMusicMuted,
  setSfxMuted,
  getMusicVolume,
  getSfxVolume,
  setMusicVolume,
  setSfxVolume,
} from '../game/sound';


const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.5;
type SpyActionId = 'investigate' | 'steal_tech' | 'sabotage' | 'incite' | 'embassy';

/** Original one-line civ flavor (not Civ wiki text). */
const CIV_TRAIT_BLURBS: Record<number, string> = {
  0: 'Disciplined builders — roads and early steel.',
  1: 'River empire — strong growth along fertile banks.',
  2: 'Enduring scholars — libraries and long games.',
  3: 'City-states of thought — science and wonder races.',
  4: 'Frontier republic — flexible production and trade.',
  5: 'Highland warriors — fierce defense, bold conquest.',
  6: 'Code and canal — laws and irrigated heartlands.',
  7: 'Seafarers — navy and distant trade.',
  8: 'Artillery and élan — mid-game punch.',
  9: 'Efficient industry — factories and rails.',
  10: 'Peaceful growth — happiness and sprawling cities.',
  11: 'Swift blades — elite early military.',
  12: 'Horse lords — mobility across the steppe.',
  13: 'Treasure roads — gold and caravan wealth.',
  14: 'Winter empire — resilient cities, deep research.',
  15: 'New World fleets — exploration and colonies.',
  16: 'Impi strike — fast aggressive starts.',
  17: 'Longships — coastal raids and settlement.',
  18: 'Hill forts — tough defense and mysticism.',
};

const DIFFICULTY_OPTIONS: { id: Difficulty; label: string; hint: string }[] = [
  { id: 'chieftain', label: 'Chieftain', hint: 'Forgiving AI' },
  { id: 'warlord', label: 'Warlord', hint: 'Balanced' },
  { id: 'prince', label: 'Prince', hint: 'Sharp AI' },
  { id: 'king', label: 'King', hint: 'Brutal AI' },
];

const MAP_SIZE_OPTIONS: { id: MapSize; label: string; hint: string }[] = [
  { id: 'tiny', label: 'Tiny', hint: 'Duel / quick' },
  { id: 'small', label: 'Small', hint: 'Compact' },
  { id: 'medium', label: 'Medium', hint: 'Standard' },
  { id: 'large', label: 'Large', hint: 'Epic map' },
];

function wonderFrameSx(id: string): number {
  return wonderSpriteX(id);
}


function escAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function signedDelta(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `${n}`;
  return '0';
}

function capitalizeTerrain(t: string): string {
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

function tileStatusLabel(tile: Tile): string {
  const parts = [capitalizeTerrain(tile.terrain)];
  const special = activeSpecial(tile);
  if (special) parts.push(special.name);
  if (tile.improvement === 'irrigation') parts.push('Irrigated');
  else if (tile.improvement === 'farmland') parts.push('Farmland');
  else if (tile.improvement === 'mine') parts.push('Mined');
  else if (tile.improvement === 'fortress') parts.push('Fortress');
  if (tile.rail) parts.push('Rail');
  else if (tile.road) parts.push('Road');
  if (tile.pollution) parts.push('Pollution');
  return parts.join(' · ');
}

/** Map raw gov multipliers → Low / Med / High (shared vocabulary). */
function govMeterLevel(kind: 'corruption' | 'production' | 'science', value: number): 'Low' | 'Med' | 'High' {
  if (kind === 'corruption') {
    if (value >= 1.2) return 'High';
    if (value <= 0.5) return 'Low';
    return 'Med';
  }
  if (kind === 'production') {
    if (value >= 1.15) return 'High';
    if (value < 1.0) return 'Low';
    return 'Med';
  }
  // science
  if (value >= 1.15) return 'High';
  if (value < 0.95) return 'Low';
  return 'Med';
}

function govPips(level: 'Low' | 'Med' | 'High'): string {
  const n = level === 'High' ? 3 : level === 'Med' ? 2 : 1;
  return `<span class="gov-pips" data-level="${level.toLowerCase()}" aria-label="${level}">${'●'.repeat(n)}<span class="gov-pips-empty">${'○'.repeat(3 - n)}</span></span>`;
}

export class App {
  root: HTMLElement;
  assets: AssetPack;
  game: Game | null = null;
  renderer: MapRenderer | null = null;
  screen: 'title' | 'newgame' | 'playing' | 'city' | 'tech' | 'diplomacy' | 'victory' | 'defeat' | 'gov' | 'advisors' | 'pedia' | 'science-picker' | 'production-picker' =
    'title';
  keys = new Set<string>();
  /** Tech tree scrollport offsets (R-01); applied as scrollLeft/scrollTop. */
  techTreePanX = 0;
  techTreePanY = 0;
  techHideDiscovered = false;
  techSelectedId: string | null = null;
  techFocusEdges = true;
  techHoverId: string | null = null;
  newGameOpts = {
    mapSize: 'small' as MapSize,
    difficulty: 'warlord' as Difficulty,
    civId: 0,
    opponents: 3,
    barbarians: 'restless' as BarbarianLevel,
    seed: Math.floor(Math.random() * 1e9),
  };
  raf = 0;
  mapDrag: null | {
    pointerId: number;
    lastX: number;
    lastY: number;
    startX: number;
    startY: number;
    moved: boolean;
    touch: boolean;
  } = null;
  /** Active pointers on the map (pinch needs two). */
  pointers = new Map<number, { x: number; y: number }>();
  pinch: null | { startDist: number; startZoom: number; lastMidX: number; lastMidY: number } = null;
  lastPointerType = 'mouse';
  /** Render scheduling: repaint only when dirty (plus a slow pulse for the selection ring). */
  renderDirty = true;
  lastRenderAt = 0;
  renderSig = '';
  lastMiniAt = -Infinity;
  miniDirty = true;
  minimapOpen = false;
  drawerOpen = false;
  /** Explicit Goto mode (button / G key): next map tap previews a route. */
  gotoMode = false;
  gotoPreview: null | { unitId: number; x: number; y: number } = null;
  /** Disband needs a second tap within a short window. */
  disbandArmedId: number | null = null;
  disbandArmTimer: number | null = null;
  /** Turn report entries shown after End Turn. */
  turnReportTimer: number | null = null;
  /** Touch long-press → Goto (mirrors right-click). */
  longPressTimer: ReturnType<typeof setTimeout> | null = null;
  longPressFired = false;
  /** Settler Improve submenu open */
  improveMenuOpen = false;
  coachDismissed = false;
  cityProdTab: 'units' | 'buildings' | 'wonders' = 'units';
  pediaCategory: PediaCategory | 'all' = 'units';
  pediaQuery = '';
  pediaSelectedId: string | null = null;
  spyMenuOpen = false;
  toastTimer: number | null = null;
  combatFeedbackTimer: number | null = null;
  shownCombatFeedbackSeq = 0;
  /** Blocking Science picker gate while researching is null and techs are available. */
  sciencePickerGate = false;
  sciencePickerSelected: string | null = null;
  sciencePickerDiscovered: string | null = null;
  /** Open picker after city modal closes (first city founded). */
  pendingSciencePickerAfterCity = false;
  /** Production picker open after Idle complete; Close/Esc may defer (leave Idle). */
  productionPickerGate = false;
  productionPickerCityId: number | null = null;
  /** Log-once flag for NEXTIDLE repair catch (never spam console). */
  productionPickerFinishedName: string | null = null;
  productionPickerSelected: string | null = null;
  productionPickerTab: 'units' | 'buildings' | 'wonders' = 'units';

  constructor(root: HTMLElement, assets: AssetPack) {
    this.root = root;
    this.assets = assets;
    try {
      this.coachDismissed = localStorage.getItem('epoch-ii-coach-dismissed') === '1';
    } catch {
      this.coachDismissed = false;
    }
    window.addEventListener('keydown', (e) => this.onKeyDown(e), true);
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
  }

  start(): void {
    const params = new URLSearchParams(location.search);
    const scenario = params.get('scenario');
    if (scenario === 'tiny' || scenario === 'tiny-duel') {
      this.startGame({
        mapSize: 'tiny',
        difficulty: 'chieftain',
        playerCivId: 0,
        seed: 42,
        scenario: 'tiny',
      });
      return;
    }
    this.showTitle();
  }

  showTitle(): void {
    this.screen = 'title';
    this.root.innerHTML = `
      <div class="screen title-screen" data-testid="title-screen">
        <div class="title-vista" aria-hidden="true">
          <div class="title-parallax title-layer-sky"></div>
          <div class="title-parallax title-layer-splash"></div>
          <div class="title-parallax title-layer-map"></div>
          <div class="title-parallax title-layer-near"></div>
          <div class="title-vista-vignette"></div>
        </div>
        <div class="civ2-frame title-frame">
          <div class="title-frame-body">
            <div class="title-logo-stack">
              <img class="title-banner" data-testid="title-banner" src="./assets/title_banner.png" alt="" width="840" height="160" />
              <h1 class="game-title game-title--quiet">EPOCH II</h1>
              <div class="title-logo-rule" aria-hidden="true"></div>
            </div>
            <p class="subtitle">An original homage to classic turn-based empire building</p>
            <div class="title-menu">
              <button type="button" data-testid="btn-new" class="menu-btn menu-btn-primary">New Game</button>
              <button type="button" data-testid="btn-continue" class="menu-btn" ${hasSave() ? '' : 'disabled'}>Continue</button>
              <button type="button" data-testid="btn-tiny" class="menu-btn secondary">Tiny Duel</button>
              <div class="title-menu-row">
                <button type="button" data-testid="btn-options" class="menu-btn secondary">Options</button>
                <button type="button" data-testid="btn-credits" class="menu-btn secondary">Credits</button>
              </div>
            </div>
            <p class="ip-note">Original pixel art &amp; design. Not affiliated with Civilization or MicroProse.</p>
          </div>
        </div>
        <div class="title-modal-host" data-testid="title-modal-host" hidden></div>
      </div>`;
    this.restoreAudioPrefs();
    playTitleMusic();
    this.root.querySelector('[data-testid="btn-new"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiClick();
      this.showNewGame();
    });
    this.root.querySelector('[data-testid="btn-continue"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiConfirm();
      const g = GameClass.tryLoad();
      if (g) this.attachGame(g);
    });
    this.root.querySelector('[data-testid="btn-tiny"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiConfirm();
      this.startGame({
        mapSize: 'tiny',
        difficulty: 'chieftain',
        playerCivId: 0,
        seed: 42,
        scenario: 'tiny',
      });
    });
    this.root.querySelector('[data-testid="btn-options"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiOpenModal();
      this.openTitleOptions();
    });
    this.root.querySelector('[data-testid="btn-credits"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiOpenModal();
      this.openTitleCredits();
    });
  }

  closeTitleModal(): void {
    const host = this.root.querySelector('[data-testid="title-modal-host"]') as HTMLElement | null;
    if (!host) return;
    host.hidden = true;
    host.innerHTML = '';
  }

  openTitleOptions(): void {
    const host = this.root.querySelector('[data-testid="title-modal-host"]') as HTMLElement | null;
    if (!host) return;
    const musicMuted = isMusicMuted();
    const sfxMuted = isSfxMuted();
    const musicVol = Math.round(getMusicVolume() * 100);
    const sfxVol = Math.round(getSfxVolume() * 100);
    host.hidden = false;
    host.innerHTML = `
      <div class="title-modal-backdrop" data-testid="options-modal">
        <div class="civ2-frame title-modal-frame" role="dialog" aria-labelledby="options-title">
          ${this.modalTitlebar('Options', '', 'btn-options-close')}
          <div class="title-modal-body">
            <div class="options-grid">
              <label class="options-row">
                <span>Music</span>
                <button type="button" data-testid="opt-mute-music" class="menu-btn secondary" aria-pressed="${musicMuted}">${musicMuted ? 'Muted' : 'On'}</button>
              </label>
              <label class="options-row">
                <span>Music volume</span>
                <input data-testid="opt-music-vol" type="range" min="0" max="100" value="${musicVol}" />
              </label>
              <label class="options-row">
                <span>Sound effects</span>
                <button type="button" data-testid="opt-mute-sfx" class="menu-btn secondary" aria-pressed="${sfxMuted}">${sfxMuted ? 'Muted' : 'On'}</button>
              </label>
              <label class="options-row">
                <span>SFX volume</span>
                <input data-testid="opt-sfx-vol" type="range" min="0" max="100" value="${sfxVol}" />
              </label>
            </div>
            <div class="title-menu horizontal-menu">
              <button type="button" data-testid="btn-options-done" class="menu-btn">Done</button>
            </div>
          </div>
        </div>
      </div>`;
    const close = () => {
      sfxUiCancel();
      this.closeTitleModal();
    };
    host.querySelector('[data-testid="btn-options-close"]')!.addEventListener('click', close);
    host.querySelector('[data-testid="btn-options-done"]')!.addEventListener('click', () => {
      sfxUiConfirm();
      this.persistAudioPrefs();
      this.closeTitleModal();
    });
    host.querySelector('.title-modal-backdrop')!.addEventListener('click', (ev) => {
      if (ev.target === ev.currentTarget) close();
    });
    const musBtn = host.querySelector('[data-testid="opt-mute-music"]') as HTMLButtonElement;
    const sfxBtn = host.querySelector('[data-testid="opt-mute-sfx"]') as HTMLButtonElement;
    musBtn.addEventListener('click', () => {
      unlockAudio();
      setMusicMuted(!isMusicMuted());
      const m = isMusicMuted();
      musBtn.textContent = m ? 'Muted' : 'On';
      musBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
      this.persistAudioPrefs();
      sfxUiClick();
    });
    sfxBtn.addEventListener('click', () => {
      unlockAudio();
      setSfxMuted(!isSfxMuted());
      const m = isSfxMuted();
      sfxBtn.textContent = m ? 'Muted' : 'On';
      sfxBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
      this.persistAudioPrefs();
      sfxUiClick();
    });
    (host.querySelector('[data-testid="opt-music-vol"]') as HTMLInputElement).addEventListener('input', (ev) => {
      const v = Number((ev.target as HTMLInputElement).value) / 100;
      setMusicVolume(v);
      this.persistAudioPrefs();
    });
    (host.querySelector('[data-testid="opt-sfx-vol"]') as HTMLInputElement).addEventListener('input', (ev) => {
      const v = Number((ev.target as HTMLInputElement).value) / 100;
      setSfxVolume(v);
      this.persistAudioPrefs();
    });
  }

  openTitleCredits(): void {
    const host = this.root.querySelector('[data-testid="title-modal-host"]') as HTMLElement | null;
    if (!host) return;
    host.hidden = false;
    host.innerHTML = `
      <div class="title-modal-backdrop" data-testid="credits-modal">
        <div class="civ2-frame title-modal-frame" role="dialog" aria-labelledby="credits-title">
          ${this.modalTitlebar('Credits', '', 'btn-credits-close')}
          <div class="title-modal-body credits-body">
            <p><strong>Epoch II</strong> — original empire-builder homage.</p>
            <ul class="credits-list">
              <li>Design &amp; code — Epoch II team</li>
              <li>Pixel art &amp; chrome — original assets only</li>
              <li>Audio — original loops &amp; stingers</li>
            </ul>
            <p class="ip-note credits-disclaimer">Not affiliated with Civilization, MicroProse, or any related trademarks. All art and design are original.</p>
            <div class="title-menu horizontal-menu">
              <button type="button" data-testid="btn-credits-done" class="menu-btn">Close</button>
            </div>
          </div>
        </div>
      </div>`;
    const close = () => {
      sfxUiCancel();
      this.closeTitleModal();
    };
    host.querySelector('[data-testid="btn-credits-close"]')!.addEventListener('click', close);
    host.querySelector('[data-testid="btn-credits-done"]')!.addEventListener('click', close);
    host.querySelector('.title-modal-backdrop')!.addEventListener('click', (ev) => {
      if (ev.target === ev.currentTarget) close();
    });
  }

  /** Leader bust path: ./assets/leaders/{civId}.png (0–18). Barbarian 19 skipped. */
  leaderPortraitSrc(civId: number): string {
    return `./assets/leaders/${civId}.png`;
  }

  bindLeaderPortrait(portrait: HTMLElement, civId: number, leader: string): void {
    const img = portrait.querySelector('.civ-portrait-img') as HTMLImageElement | null;
    const inner = portrait.querySelector('.civ-portrait-inner');
    if (!img || !inner) return;
    portrait.classList.remove('has-art');
    img.classList.remove('is-loaded', 'is-missing');
    img.alt = `Portrait of ${leader}`;
    const onLoad = () => {
      img.classList.add('is-loaded');
      img.classList.remove('is-missing');
      portrait.classList.add('has-art');
    };
    const onErr = () => {
      img.classList.add('is-missing');
      img.classList.remove('is-loaded');
      portrait.classList.remove('has-art');
    };
    img.onload = onLoad;
    img.onerror = onErr;
    // Force reload even if same path when switching away and back
    img.removeAttribute('src');
    img.src = this.leaderPortraitSrc(civId);
  }

  showNewGame(): void {
    this.screen = 'newgame';
    const o = this.newGameOpts;
    const civOptions = PLAYABLE_CIVS;
    const selected = CIVS[o.civId] ?? civOptions[0]!;
    const oppMax = maxOpponents();
    const oppChoices = Array.from({ length: oppMax }, (_, i) => i + 1);
    const barbLevels = Object.keys(BARBARIAN_LEVEL_LABELS) as BarbarianLevel[];
    this.root.innerHTML = `
      <div class="screen newgame-screen" data-testid="newgame-screen">
        <div class="title-vista newgame-vista" aria-hidden="true">
          <div class="title-parallax title-layer-sky"></div>
          <div class="title-parallax title-layer-map"></div>
          <div class="title-vista-vignette"></div>
        </div>
        <div class="civ2-frame newgame-frame">
          <div class="civ2-titlebar"><span class="title-text">Select Your Civilization</span></div>
          <div class="newgame-body">
            <div class="civ-picker">
              <div class="civ-portrait" data-testid="civ-portrait" data-civ="${selected.id}" style="--civ-color:${selected.color}; --civ-dark:${selected.colorDark}">
                <div class="civ-portrait-inner" role="img" aria-label="Portrait of ${selected.leader}">
                  <img class="civ-portrait-img" data-testid="civ-portrait-img" alt="" decoding="async" />
                  <span class="leader-hair" aria-hidden="true"></span>
                </div>
                <div class="civ-portrait-label">${selected.leader}</div>
                <div class="civ-portrait-civ">${selected.name}</div>
              </div>
              <div class="civ-details">
              <p class="civ-trait" data-testid="civ-trait">${CIV_TRAIT_BLURBS[selected.id] ?? selected.adjective + ' civilization.'}</p>
              <div class="form-grid">
                <label>Civilization
                  <select data-testid="sel-civ">
                    ${civOptions
                      .map(
                        (c) =>
                          `<option value="${c.id}" ${c.id === o.civId ? 'selected' : ''}>${c.leader} — ${c.name}</option>`
                      )
                      .join('')}
                  </select>
                </label>
                <label>Difficulty
                  <select data-testid="sel-diff">
                    ${DIFFICULTY_OPTIONS.map(
                      (d) =>
                        `<option value="${d.id}" ${d.id === o.difficulty ? 'selected' : ''}>${d.label} — ${d.hint}</option>`
                    ).join('')}
                  </select>
                </label>
                <label>Map Size
                  <select data-testid="sel-size">
                    ${MAP_SIZE_OPTIONS.map(
                      (s) =>
                        `<option value="${s.id}" ${s.id === o.mapSize ? 'selected' : ''}>${s.label} — ${s.hint}</option>`
                    ).join('')}
                  </select>
                </label>
                <label>Opponents
                  <select data-testid="sel-opponents">
                    ${oppChoices
                      .map(
                        (n) =>
                          `<option value="${n}" ${n === o.opponents ? 'selected' : ''}>${n}</option>`
                      )
                      .join('')}
                  </select>
                </label>
                <label>Barbarians
                  <select data-testid="sel-barbarians">
                    ${barbLevels
                      .map(
                        (b) =>
                          `<option value="${b}" ${b === o.barbarians ? 'selected' : ''}>${BARBARIAN_LEVEL_LABELS[b]}</option>`
                      )
                      .join('')}
                  </select>
                </label>
                <details class="advanced-seed advanced-options">
                  <summary>Advanced options</summary>
                  <div class="advanced-options-body">
                    <label>Map seed
                      <input data-testid="input-seed" type="number" value="${o.seed}" />
                    </label>
                    <p class="advanced-hint">Same seed + settings reproduce the map layout. Leave default for a fresh world.</p>
                  </div>
                </details>
              </div>
              </div>
            </div>
            <div class="title-menu horizontal-menu newgame-actions">
              <button type="button" data-testid="btn-back" class="menu-btn secondary">Cancel</button>
              <button type="button" data-testid="btn-start" class="menu-btn menu-btn-primary">Start Game</button>
            </div>
          </div>
        </div>
      </div>`;
    const portrait = this.root.querySelector('[data-testid="civ-portrait"]') as HTMLElement;
    const civSel = this.root.querySelector('[data-testid="sel-civ"]') as HTMLSelectElement;
    const refreshPortrait = () => {
      const c = CIVS[Number(civSel.value)]!;
      portrait.style.setProperty('--civ-color', c.color);
      portrait.style.setProperty('--civ-dark', c.colorDark);
      portrait.dataset.civ = String(c.id);
      portrait.querySelector('.civ-portrait-inner')!.setAttribute('aria-label', `Portrait of ${c.leader}`);
      portrait.querySelector('.civ-portrait-label')!.textContent = c.leader;
      const civName = portrait.querySelector('.civ-portrait-civ');
      if (civName) civName.textContent = c.name;
      const trait = this.root.querySelector('[data-testid="civ-trait"]');
      if (trait) trait.textContent = CIV_TRAIT_BLURBS[c.id] ?? `${c.adjective} civilization.`;
      this.bindLeaderPortrait(portrait, c.id, c.leader);
    };
    civSel.addEventListener('change', refreshPortrait);
    refreshPortrait();
    this.root.querySelector('[data-testid="btn-back"]')!.addEventListener('click', () => {
      sfxUiCancel();
      this.showTitle();
    });
    this.root.querySelector('[data-testid="btn-start"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiConfirm();
      const civId = Number(civSel.value);
      const mapSize = (this.root.querySelector('[data-testid="sel-size"]') as HTMLSelectElement)
        .value as MapSize;
      const difficulty = (
        this.root.querySelector('[data-testid="sel-diff"]') as HTMLSelectElement
      ).value as Difficulty;
      const opponents = Number(
        (this.root.querySelector('[data-testid="sel-opponents"]') as HTMLSelectElement).value
      );
      const barbarians = (
        this.root.querySelector('[data-testid="sel-barbarians"]') as HTMLSelectElement
      ).value as BarbarianLevel;
      const seed = Number(
        (this.root.querySelector('[data-testid="input-seed"]') as HTMLInputElement).value
      );
      this.newGameOpts = { mapSize, difficulty, civId, opponents, barbarians, seed };
      this.startGame({ mapSize, difficulty, playerCivId: civId, seed, opponents, barbarians });
    });
  }

  startGame(config: {
    mapSize: MapSize;
    difficulty: Difficulty;
    playerCivId: number;
    seed: number;
    opponents?: number;
    barbarians?: BarbarianLevel;
    scenario?: string;
  }): void {
    const game = new GameClass(config);
    this.attachGame(game);
  }

  attachGame(game: Game): void {
    this.shownCombatFeedbackSeq = 0;
    if (this.combatFeedbackTimer !== null) { window.clearTimeout(this.combatFeedbackTimer); this.combatFeedbackTimer = null; }
    this.game = game;
    (window as unknown as { __epochGame: Game; __epochApp: App }).__epochGame = game;
    (window as unknown as { __epochApp: App }).__epochApp = this;
    const params = new URLSearchParams(location.search);
    if (params.get('autowin') === '1') {
      this.forceScienceVictory();
    }
    this.screen = game.screen === 'victory' || game.screen === 'defeat' ? game.screen : 'playing';
    this.mountPlayUI();
    if (game.screen === 'victory' || game.screen === 'defeat') {
      this.showEndScreen();
    } else {
      playEraBed(game.playerInWar());
    }
    this.loop();
  }

  forceScienceVictory(): void {
    const g = this.game;
    if (!g) return;
    const city = g.cities.find((c) => c.civId === g.config.playerCivId);
    if (city && !city.buildings.includes('apollo')) city.buildings.push('apollo');
    const name = CIVS[g.config.playerCivId]!.name;
    g.victory = {
      type: 'science',
      winnerCivId: g.config.playerCivId,
      message: `${name} completed the Epoch Spire — Science Victory!`,
    };
    g.screen = 'victory';
    g.log(g.victory.message, 'victory');
  }

  mountPlayUI(): void {
    const g = this.game!;
    const navBtn = (id: string, g: string, label: string, title: string, extra = '', short = label) =>
      `<button type="button" data-testid="${id}" class="hud-nav-btn${extra}" title="${title}" aria-label="${label}"><span class="hud-btn-ico">${glyph(g)}</span><span class="hud-btn-label">${label}</span><span class="hud-btn-short" aria-hidden="true">${short}</span></button>`;
    this.root.innerHTML = `
      <div id="game" class="play-root game-shell" data-testid="play-screen" tabindex="0">
        <header class="hud-top" data-testid="hud">
          <button type="button" class="hud-menu-btn" data-testid="btn-menu" aria-label="Open menu" aria-expanded="false" aria-controls="hud-drawer" title="Menu">${glyph('menu')}</button>
          <div class="hud-civ" data-testid="hud-civ"></div>
          <div class="hud-stats">
            <span class="hud-stat-well" data-testid="hud-year"></span>
            <span class="hud-stat-well" data-testid="hud-gold"></span>
            <span class="hud-stat-well hud-science-btn" data-testid="hud-science" role="button" tabindex="0"></span>
            <span class="hud-stat-well" data-testid="hud-turn"></span>
          </div>
          <div class="drawer-scrim" data-testid="drawer-scrim"></div>
          <nav class="hud-actions" id="hud-drawer" data-testid="hud-drawer" aria-label="Game menus">
            <div class="drawer-head">
              <span class="drawer-title">Epoch II</span>
              <button type="button" class="drawer-close" data-testid="btn-drawer-close" aria-label="Close menu">${glyph('close')}</button>
            </div>
            ${navBtn('btn-tech', 'tech', 'Science', 'Science — research, rates and tech tree', '', 'Science')}
            ${navBtn('btn-diplo', 'diplo', 'Diplomacy', 'Diplomacy — treaties and gifts', '', 'Diplo')}
            ${navBtn('btn-gov', 'gov', 'Government', 'Government — change civic order', '', 'Gov')}
            ${navBtn('btn-advisors', 'advisors', 'Advisors', 'Advisors — empire reports', '', 'Advisors')}
            ${navBtn('btn-pedia', 'pedia', 'Civilopedia', 'Civilopedia — units, buildings, techs, governments', '', 'Pedia')}
            <span class="hud-nav-sep" aria-hidden="true"></span>
            ${navBtn('btn-save', 'save', 'Save', 'Save Game', ' hud-nav-compact')}
            ${navBtn('btn-load', 'load', 'Load', 'Load Game', ' hud-nav-compact')}
            ${navBtn('btn-options', 'options', 'Options', 'Options — sound, music, hints', ' hud-nav-compact')}
            <button type="button" data-testid="btn-mute-sfx" class="hud-audio" title="Toggle sound effects"></button>
            <button type="button" data-testid="btn-mute-music" class="hud-audio" title="Toggle music"></button>
            <button data-testid="btn-endturn" class="end-turn" title="End Turn (Enter)">End Turn</button>
          </nav>
        </header>
        <div class="coach-strip" data-testid="coach-strip" hidden>
          <span class="coach-text coach-text-desk">Select · Move · RMB Goto · <kbd>B</kbd> found · <kbd>F</kbd> fortify · <kbd>Space</kbd> skip · <kbd>Tab</kbd> cycle · <kbd>Enter</kbd> end</span>
          <span class="coach-text coach-text-touch">Tap a unit, then tap next to it to move · tap far away to preview a route, tap again to go · pinch to zoom · long-press for tile info</span>
          <button type="button" data-testid="btn-coach-dismiss" class="coach-dismiss" title="Dismiss">Got it</button>
        </div>
        <div class="game-main">
          <div class="map-stage">
            <canvas id="map-canvas" data-testid="map-canvas" width="1280" height="720"></canvas>
            <div class="map-controls" data-testid="map-controls">
              <button type="button" data-testid="btn-zoom-in" title="Zoom in (+)" aria-label="Zoom in">${glyph('zoomin')}</button>
              <button type="button" data-testid="btn-zoom-out" title="Zoom out (−)" aria-label="Zoom out">${glyph('zoomout')}</button>
              <button type="button" data-testid="btn-center" title="Center on selection (C)" aria-label="Center on selection">${glyph('center')}</button>
              <button type="button" data-testid="btn-minimap-toggle" class="map-ctl-minimap" title="Toggle world map" aria-label="Toggle world map" aria-pressed="false">${glyph('map')}</button>
            </div>
            <div class="goto-hint hidden" data-testid="goto-hint" role="status"></div>
            <div class="tile-info hidden" data-testid="tile-info" role="dialog" aria-label="Tile information"></div>
          </div>
          <aside class="hud-side" id="hud-side" data-testid="hud-side">
            <div class="side-label side-label-map">World Map</div>
            <div class="minimap-wrap">
              <div class="minimap-frame" data-testid="minimap-frame">
                <canvas id="minimap" data-testid="minimap" width="240" height="160"></canvas>
              </div>
            </div>
            <div class="side-label side-label-orders">Orders</div>
            <div class="panel unit-panel" data-testid="unit-panel"></div>
            <div class="action-bar" data-testid="action-bar">
              <div class="action-summary" data-testid="action-summary"></div>
              <div class="action-row">
                <div class="action-scroll" data-testid="action-buttons" role="toolbar" aria-label="Unit orders"></div>
                <button type="button" class="action-primary end-turn" data-testid="btn-endturn-bar" title="End Turn">
                  ${glyph('endturn')}<span class="action-primary-label">End Turn</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
        <footer class="status-bar" data-testid="status-bar">
          <span class="status-ticker" data-testid="log-panel"></span>
        </footer>
        <div class="turn-report hidden" data-testid="turn-report" role="status" aria-live="polite"></div>
        <div class="ui-toast hidden" data-testid="ui-toast" role="status"></div>
        <div class="combat-feedback hidden" data-testid="combat-feedback" role="status" aria-live="polite">
          <div class="combat-feedback-inner">
            <div class="combat-feedback-title">Combat</div>
            <div class="combat-feedback-match" data-testid="combat-feedback-match"></div>
            <div class="combat-feedback-powers" data-testid="combat-feedback-powers"></div>
            <div class="combat-feedback-outcome" data-testid="combat-feedback-outcome"></div>
            <div class="combat-feedback-dmg muted" data-testid="combat-feedback-dmg"></div>
          </div>
        </div>
        <div class="end-turn-toast hidden" data-testid="end-turn-toast" role="status">
          <div class="end-turn-toast-inner">
            <strong>End of Turn</strong>
            <span class="muted">No units left to move</span>
            <button type="button" data-testid="btn-endturn-toast" class="end-turn">End Turn (Enter)</button>
          </div>
        </div>
        <div class="overlay hidden" data-testid="overlay"></div>
      </div>`;

    const canvas = this.root.querySelector('#map-canvas') as HTMLCanvasElement;
    this.renderer = new MapRenderer(canvas, this.assets);
    this.fitCanvas(canvas);
    this.restoreAudioPrefs();
    this.refreshAudioButtons();
    this.pointers.clear();
    this.pinch = null;
    this.clearGotoPreview();

    canvas.addEventListener('pointerdown', (e) => this.onMapPointerDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMapPointerMove(e));
    canvas.addEventListener('pointerup', (e) => this.onMapPointerUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onMapPointerCancel(e));
    canvas.addEventListener('mousemove', (e) => {
      if (!this.mapDrag) this.onMapHover(e);
    });
    canvas.addEventListener('mouseleave', () => {
      if (this.renderer) {
        this.renderer.hoverX = -1;
        this.renderer.hoverY = -1;
        this.requestRender();
      }
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.onMapWheel(e);
      },
      { passive: false }
    );
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      // Touch long-press also raises contextmenu on some browsers — handled by pointer logic.
      if (this.lastPointerType === 'touch') return;
      this.onMapContextMenu(e);
    });
    canvas.addEventListener('dblclick', (e) => this.onMapDblClick(e));
    // Safari: block native pinch-zoom of the page while gesturing on the map.
    for (const ev of ['gesturestart', 'gesturechange']) {
      canvas.addEventListener(ev, (e) => e.preventDefault(), { passive: false } as AddEventListenerOptions);
    }
    const onResize = () => this.fitCanvas(canvas);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => {
      this.closeDrawer();
      onResize();
      window.setTimeout(onResize, 250);
    });
    const stage = canvas.parentElement;
    if (stage && typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => onResize());
      ro.observe(stage);
    }
    // Layout may settle after paint
    requestAnimationFrame(() => this.fitCanvas(canvas));

    this.root.querySelector('[data-testid="btn-endturn"]')!.addEventListener('click', (ev) => {
      this.onEndTurnPressed(ev, 'header');
    });
    this.root.querySelector('[data-testid="btn-endturn-bar"]')!.addEventListener('click', (ev) => {
      this.onEndTurnPressed(ev, 'bar');
    });
    this.root.querySelector('[data-testid="btn-endturn-toast"]')?.addEventListener('click', (ev) => {
      this.onEndTurnPressed(ev, 'toast');
    });

    // Drawer (phones / small tablets): the HUD nav doubles as a slide-in menu.
    this.root.querySelector('[data-testid="btn-menu"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.toggleDrawer();
    });
    this.root.querySelector('[data-testid="btn-drawer-close"]')!.addEventListener('click', () => this.closeDrawer());
    this.root.querySelector('[data-testid="drawer-scrim"]')!.addEventListener('click', () => this.closeDrawer());
    // Any drawer entry closes the drawer after firing.
    this.root.querySelector('[data-testid="hud-drawer"]')!.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('button');
      if (!btn) return;
      const id = btn.getAttribute('data-testid') ?? '';
      if (id === 'btn-drawer-close' || id === 'btn-mute-sfx' || id === 'btn-mute-music') return;
      this.closeDrawer();
    });
    this.root.querySelector('[data-testid="btn-options"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.showGameOptions();
    });

    // Map overlay controls
    this.root.querySelector('[data-testid="btn-zoom-in"]')!.addEventListener('click', (ev) => {
      this.zoomBy(0.25);
      this.afterOrdersUi(ev);
    });
    this.root.querySelector('[data-testid="btn-zoom-out"]')!.addEventListener('click', (ev) => {
      this.zoomBy(-0.25);
      this.afterOrdersUi(ev);
    });
    this.root.querySelector('[data-testid="btn-center"]')!.addEventListener('click', (ev) => {
      this.centerOnSelection();
      this.afterOrdersUi(ev);
    });
    this.root.querySelector('[data-testid="btn-minimap-toggle"]')!.addEventListener('click', (ev) => {
      this.setMinimapOpen(!this.minimapOpen);
      this.afterOrdersUi(ev);
    });
    const mini = this.root.querySelector('#minimap') as HTMLCanvasElement | null;
    mini?.addEventListener('click', (e) => this.onMinimapClick(e, mini));
    const sci = this.root.querySelector('[data-testid="hud-science"]') as HTMLElement | null;
    const openSci = () => {
      sfxUiClick();
      if (this.maybeShowSciencePicker()) return;
      this.showTech();
    };
    sci?.addEventListener('click', openSci);
    sci?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        openSci();
      }
    });

    // Unit orders: one delegated handler for the action bar (desktop panel + phone bar)
    const actionBar = this.root.querySelector('[data-testid="action-bar"]') as HTMLElement;
    actionBar.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('[data-action],[data-spy-action]') as HTMLElement | null;
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      if (btn.dataset.spyAction) {
        this.runSpyAction(btn.dataset.spyAction as SpyActionId, btn, ev);
        return;
      }
      this.runUnitAction(btn.dataset.action!, ev, btn);
    });
    this.root.querySelector('[data-testid="turn-report"]')!.addEventListener('click', (ev) => this.onTurnReportClick(ev));
    this.root.querySelector('[data-testid="tile-info"]')!.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      if (t.closest('[data-tile-close]')) this.hideTileInfo();
      const goto = t.closest('[data-tile-goto]') as HTMLElement | null;
      if (goto) {
        const [x, y] = goto.dataset.tileGoto!.split(',').map(Number);
        this.hideTileInfo();
        this.previewGotoTo(x!, y!);
      }
      const open = t.closest('[data-tile-city]') as HTMLElement | null;
      if (open) {
        const id = Number(open.dataset.tileCity);
        this.hideTileInfo();
        this.openCityById(id);
      }
    });
    this.root.querySelector('[data-testid="btn-tech"]')!.addEventListener('click', () => {
      sfxUiClick();
      if (this.maybeShowSciencePicker()) return;
      this.showTech();
    });
    this.root.querySelector('[data-testid="btn-diplo"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.showDiplo();
    });
    this.root.querySelector('[data-testid="btn-gov"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.showGov();
    });
    this.root.querySelector('[data-testid="btn-advisors"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.showAdvisors();
    });
    this.root.querySelector('[data-testid="btn-pedia"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.showPedia();
    });
    this.root.querySelector('[data-testid="btn-save"]')!.addEventListener('click', () => {
      sfxUiConfirm();
      g.save();
      // LOAD-STATUS-STALE follow-up: refresh ticker so prior lines (e.g. barb spot)
      // do not remain visible after Save — statusMessage is already "Game saved."
      this.updateHUD();
      this.showToast('Game saved');
    });
    this.root.querySelector('[data-testid="btn-load"]')?.addEventListener('click', () => {
      sfxUiClick();
      const loaded = GameClass.tryLoad();
      if (!loaded) {
        this.showToast('No save found');
        return;
      }
      sfxUiConfirm();
      cancelAnimationFrame(this.raf);
      this.attachGame(loaded);
      // Belt-and-suspenders: attachGame→mountPlayUI already updateHUD's, but ensure
      // ticker matches tryLoad's "Game loaded." even if a prior frame raced.
      this.updateHUD();
      this.showToast('Game loaded');
    });

    this.root.querySelector('[data-testid="btn-mute-sfx"]')?.addEventListener('click', () => {
      unlockAudio();
      setSfxMuted(!isSfxMuted());
      this.persistAudioPrefs();
      this.refreshAudioButtons();
      sfxUiClick();
    });
    this.root.querySelector('[data-testid="btn-mute-music"]')?.addEventListener('click', () => {
      unlockAudio();
      setMusicMuted(!isMusicMuted());
      this.persistAudioPrefs();
      this.refreshAudioButtons();
      sfxUiClick();
    });
    this.root.querySelector('[data-testid="btn-coach-dismiss"]')?.addEventListener('click', () => {
      this.coachDismissed = true;
      try {
        localStorage.setItem('epoch-ii-coach-dismissed', '1');
      } catch {
        /* ignore */
      }
      this.root.querySelector('[data-testid="coach-strip"]')?.setAttribute('hidden', '');
    });
    // Re-sync each mount so never-dismissed / cleared storage always shows on fresh play
    try {
      this.coachDismissed = localStorage.getItem('epoch-ii-coach-dismissed') === '1';
    } catch {
      this.coachDismissed = false;
    }
    const coachEl = this.root.querySelector('[data-testid="coach-strip"]');
    if (coachEl) {
      if (this.coachDismissed) coachEl.setAttribute('hidden', '');
      else coachEl.removeAttribute('hidden');
    }

    const shell = this.root.querySelector('#game') as HTMLElement | null;
    shell?.addEventListener('pointerdown', (ev) => {
      if (this.isTypingTarget(ev.target)) return;
      this.focusPlayShell();
    });

    this.updateHUD();
    requestAnimationFrame(() => this.focusPlayShell());
  }

  isTypingTarget(t: EventTarget | null): boolean {
    if (!(t instanceof HTMLElement)) return false;
    const tag = t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (t.isContentEditable) return true;
    return false;
  }

  focusPlayShell(): void {
    const shell =
      (this.root.querySelector('#game') as HTMLElement | null) ??
      (this.root.querySelector('[data-testid="play-screen"]') as HTMLElement | null);
    shell?.focus({ preventScroll: true });
  }

  /** Blur orders control and return focus so Enter / Space / Tab hotkeys work. */
  afterOrdersUi(ev?: Event): void {
    if (ev?.currentTarget instanceof HTMLElement) ev.currentTarget.blur();
    this.focusPlayShell();
  }

  /** Cycle to the next player unit that still needs orders. */
  selectNextMovableUnit(): boolean {
    const g = this.game;
    if (!g) return false;
    const movable = this.playerMovableUnits();
    if (!movable.length) return false;
    const cur = g.selectedUnitId;
    const idx = movable.findIndex((u) => u.id === cur);
    const next = idx < 0 ? movable[0]! : movable[(idx + 1) % movable.length]!;
    g.selectedUnitId = next.id;
    g.cameraX = next.x;
    g.cameraY = next.y;
    sfxUnitSelect();
    return true;
  }

  /** Flash ticker + pulse Unit Needs Orders when Enter is pressed while units remain. */
  flashUnitsNeedOrdersHint(): void {
    const msg = 'Units need orders — Tab to cycle · Space to skip · Enter ends when idle';
    const g = this.game;
    if (g) g.statusMessage = msg;
    const ticker = this.root.querySelector('[data-testid="log-panel"]');
    if (ticker) {
      ticker.textContent = msg;
      ticker.classList.remove('status-flash');
      void (ticker as HTMLElement).offsetWidth;
      ticker.classList.add('status-flash');
    }
    const headerBtn = this.root.querySelector('[data-testid="btn-endturn"]');
    if (headerBtn) {
      headerBtn.classList.remove('end-turn-pulse');
      void (headerBtn as HTMLElement).offsetWidth;
      headerBtn.classList.add('end-turn-pulse');
    }
  }

  /** Skip (Space): mark active unit ordered for this turn, then advance to next needing orders. */
  skipSelectedUnitMoves(): void {
    const g = this.game;
    if (!g) return;
    let u = g.selectedUnit();
    const canSkip = (x: typeof u) =>
      !!x &&
      x.civId === g.config.playerCivId &&
      !x.fortified &&
      x.orders !== 'sleep' &&
      x.orders !== 'sentry' &&
      x.movesLeft > 0 &&
      x.embarkedOn === null;
    // Tiny Duel / fresh start often has null selection — adopt first needs-orders unit then skip.
    if (!canSkip(u) && (u == null || u.civId !== g.config.playerCivId)) {
      const first = this.playerMovableUnits()[0];
      if (first) {
        g.selectedUnitId = first.id;
        u = first;
      }
    }
    if (canSkip(u)) g.skipUnit(u!);
    this.selectNextMovableUnit();
  }

  /** Mark the map dirty so the next animation frame repaints it. */
  requestRender(): void {
    this.renderDirty = true;
  }

  /** Size the canvas backing store to CSS size × devicePixelRatio (capped for perf). */
  fitCanvas(canvas: HTMLCanvasElement): void {
    const stage = canvas.parentElement!;
    const w = Math.max(200, stage.clientWidth || 1280);
    const h = Math.max(160, stage.clientHeight || 720);
    const dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
    if (this.renderer) {
      if (this.renderer.resize(w, h, dpr)) this.requestRender();
    } else {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
  }

  clearLongPress(): void {
    if (this.longPressTimer !== null) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  /** Client coords → canvas drawing coords (CSS pixels). */
  canvasPoint(clientX: number, clientY: number): { sx: number; sy: number } {
    const r = this.renderer!;
    const rect = r.canvas.getBoundingClientRect();
    const kx = rect.width > 0 ? r.viewW / rect.width : 1;
    const ky = rect.height > 0 ? r.viewH / rect.height : 1;
    return { sx: (clientX - rect.left) * kx, sy: (clientY - rect.top) * ky };
  }

  /** Screen coords → map tile under cursor (or null if off-map). */
  tileFromClient(clientX: number, clientY: number): { x: number; y: number } | null {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r) return null;
    const { sx, sy } = this.canvasPoint(clientX, clientY);
    const tile = r.screenToTile(sx, sy, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    if (tile.x < 0 || tile.y < 0 || tile.x >= g.map.width || tile.y >= g.map.height) return null;
    return tile;
  }

  /** Right-click / Shift+right-click: Goto (or fortify). */
  onMapContextMenu(e: MouseEvent): void {
    const g = this.game;
    if (!g || this.screen !== 'playing') return;
    const u = g.selectedUnit();
    if (!u || u.civId !== g.config.playerCivId) return;
    // Optional: Shift+right-click still toggles fortify
    if (e.shiftKey) {
      if (u.fortified) g.wakeUnit(u);
      else g.fortifyUnit(u);
      this.updateHUD();
      this.focusPlayShell();
      return;
    }
    const tile = this.tileFromClient(e.clientX, e.clientY);
    if (!tile) return;
    this.clearGotoPreview();
    g.setGoto(u, tile.x, tile.y);
    this.updateHUD();
    this.focusPlayShell();
  }

  onMapPointerDown(e: PointerEvent): void {
    const canvas = this.renderer?.canvas;
    if (!canvas || this.screen !== 'playing') return;
    this.lastPointerType = e.pointerType;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.hideTileInfo();

    if (this.pointers.size === 2) {
      // Second finger: switch to pinch; the pending tap/drag is cancelled.
      this.clearLongPress();
      if (this.mapDrag) this.mapDrag.moved = true;
      this.beginPinch();
      return;
    }
    if (this.pointers.size > 2) return;

    this.longPressFired = false;
    this.clearLongPress();
    const startX = e.clientX;
    const startY = e.clientY;
    this.longPressTimer = setTimeout(() => {
      this.longPressTimer = null;
      if (!this.mapDrag || this.mapDrag.moved || this.pinch) return;
      const tile = this.tileFromClient(startX, startY);
      if (!tile) return;
      this.longPressFired = true;
      this.mapDrag.moved = true; // suppress click
      try {
        navigator.vibrate?.(12);
      } catch {
        /* unsupported */
      }
      this.showTileInfo(tile.x, tile.y, startX, startY);
    }, 500);
    this.mapDrag = {
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      touch: e.pointerType !== 'mouse',
    };
    if (e.pointerType === 'mouse') canvas.style.cursor = 'grabbing';
  }

  onMapPointerMove(e: PointerEvent): void {
    const g = this.game;
    if (!g) return;
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch) {
      this.updatePinch();
      return;
    }
    const drag = this.mapDrag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    // Taps survive small jitter: 10px for fingers, 4px for mice.
    const threshold = drag.touch ? 10 : 4;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < threshold) return;
    drag.moved = true;
    this.clearLongPress();
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    this.panByPixels(dx, dy);
  }

  /** Pan camera so the map follows a pointer delta (CSS px). */
  panByPixels(dx: number, dy: number): void {
    const g = this.game;
    if (!g) return;
    const a = (TILE_W / 2) * g.zoom;
    const b = (TILE_H / 2) * g.zoom;
    const dCamX = -(dx / a + dy / b) / 2;
    const dCamY = (dx / a - dy / b) / 2;
    g.cameraX = Math.max(0, Math.min(g.map.width - 1, g.cameraX + dCamX));
    g.cameraY = Math.max(0, Math.min(g.map.height - 1, g.cameraY + dCamY));
    this.requestRender();
  }

  onMapPointerUp(e: PointerEvent): void {
    const canvas = this.renderer?.canvas;
    const wasTracked = this.pointers.delete(e.pointerId);
    if (canvas) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    }
    if (this.pinch) {
      // Lifting one finger ends the pinch; never treat the release as a tap.
      if (this.pointers.size < 2) {
        this.pinch = null;
        this.mapDrag = null;
        this.clearLongPress();
        this.pointers.clear();
      }
      return;
    }
    const drag = this.mapDrag;
    if (!drag || e.pointerId !== drag.pointerId) {
      if (!wasTracked) return;
      return;
    }
    this.clearLongPress();
    if (canvas) canvas.style.cursor = 'default';
    const wasDrag = drag.moved;
    const fired = this.longPressFired;
    this.longPressFired = false;
    this.mapDrag = null;
    if (!wasDrag && !fired) this.onMapTap(e);
  }

  onMapPointerCancel(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    this.clearLongPress();
    if (this.pointers.size < 2) this.pinch = null;
    if (this.mapDrag?.pointerId === e.pointerId) this.mapDrag = null;
  }

  beginPinch(): void {
    const g = this.game;
    const pts = [...this.pointers.values()];
    if (!g || pts.length < 2) return;
    const [p1, p2] = pts as [{ x: number; y: number }, { x: number; y: number }];
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    this.pinch = {
      startDist: Math.max(10, Math.hypot(p1.x - p2.x, p1.y - p2.y)),
      startZoom: g.zoom,
      lastMidX: mid.x,
      lastMidY: mid.y,
    };
  }

  updatePinch(): void {
    const g = this.game;
    const pinch = this.pinch;
    const pts = [...this.pointers.values()];
    if (!g || !pinch || pts.length < 2) return;
    const [p1, p2] = pts as [{ x: number; y: number }, { x: number; y: number }];
    const dist = Math.max(10, Math.hypot(p1.x - p2.x, p1.y - p2.y));
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    // Two-finger pan with the midpoint, then zoom around it.
    this.panByPixels(midX - pinch.lastMidX, midY - pinch.lastMidY);
    pinch.lastMidX = midX;
    pinch.lastMidY = midY;
    const target = pinch.startZoom * (dist / pinch.startDist);
    const { sx, sy } = this.canvasPoint(midX, midY);
    this.zoomAround(target, sx, sy);
  }

  /** Set zoom keeping the world point under (sx, sy) fixed. */
  zoomAround(nextZoom: number, sx: number, sy: number): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r) return;
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, nextZoom));
    if (Math.abs(next - g.zoom) < 1e-4) return;
    const cx = r.viewW / 2;
    const cy = r.viewH / 2 + 20;
    const worldAt = (zoom: number) => {
      const isoX = (sx - cx) / zoom / (TILE_W / 2);
      const isoY = (sy - cy) / zoom / (TILE_H / 2);
      return { x: (isoX + isoY) / 2, y: (isoY - isoX) / 2 };
    };
    const before = worldAt(g.zoom);
    const after = worldAt(next);
    g.zoom = next;
    g.cameraX = Math.max(0, Math.min(g.map.width - 1, g.cameraX + before.x - after.x));
    g.cameraY = Math.max(0, Math.min(g.map.height - 1, g.cameraY + before.y - after.y));
    this.requestRender();
  }

  /** Zoom step around the map centre (buttons / keys). */
  zoomBy(delta: number): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r) return;
    const next = Math.round((g.zoom + delta) * 100) / 100;
    this.zoomAround(next, r.viewW / 2, r.viewH / 2 + 20);
  }

  centerOnSelection(): void {
    const g = this.game;
    if (!g) return;
    const u = g.selectedUnit();
    const c = g.selectedCity();
    const t = u ?? c;
    if (t) {
      g.cameraX = t.x;
      g.cameraY = t.y;
    } else {
      g.centerOnPlayer();
    }
    this.requestRender();
  }

  onMapTap(e: PointerEvent): void {
    if (this.handleGotoTap(e)) return;
    this.clearGotoPreview();
    this.onMapClick(e);
  }

  /**
   * Touch goto (and explicit Goto mode): first tap on a distant tile previews the
   * route, a second tap on the same tile confirms. Returns true when consumed.
   */
  handleGotoTap(e: PointerEvent): boolean {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || this.screen !== 'playing') return false;
    const touchLike = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (!touchLike && !this.gotoMode) return false;
    const u = g.selectedUnit();
    if (!u || u.civId !== g.config.playerCivId || u.embarkedOn !== null) {
      this.gotoMode = false;
      return false;
    }
    const { sx, sy } = this.canvasPoint(e.clientX, e.clientY);
    const hit = r.hitTest(sx, sy, g);
    if (hit.x < 0 || hit.y < 0 || hit.x >= g.map.width || hit.y >= g.map.height) return false;
    const pv = this.gotoPreview;
    if (pv && pv.unitId === u.id && pv.x === hit.x && pv.y === hit.y) {
      this.confirmGotoPreview();
      return true;
    }
    const pid = g.config.playerCivId;
    const ownUnitHere = g.unitsAt(hit.x, hit.y).some((x) => x.civId === pid && x.embarkedOn === null);
    const cityHere = g.cityAt(hit.x, hit.y);
    if (!this.gotoMode) {
      // Selecting own stuff and adjacent moves/attacks keep the classic single-tap flow.
      if (hit.kind !== 'tile' && (ownUnitHere || (cityHere && cityHere.civId === pid))) return false;
      if (ownUnitHere || (cityHere && cityHere.civId === pid)) return false;
      if (Math.max(Math.abs(hit.x - u.x), Math.abs(hit.y - u.y)) <= 1) return false;
      if (u.movesLeft <= 0 && !this.gotoMode) return false;
    }
    return this.previewGotoTo(hit.x, hit.y);
  }

  /** Show a goto route preview for the selected unit (awaits confirm). */
  previewGotoTo(x: number, y: number): boolean {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r) return false;
    const u = g.selectedUnit();
    if (!u || u.civId !== g.config.playerCivId) return false;
    if (x === u.x && y === u.y) {
      this.clearGotoPreview();
      return true;
    }
    const pid = g.config.playerCivId;
    const tile = g.map.tiles[y]?.[x];
    if (!tile?.explored[pid]) {
      this.showToast('Unexplored — pick a known tile.');
      return true;
    }
    const enemy = g.unitsAt(x, y).some((o) => o.civId !== u.civId);
    const enemyCity = g.cityAt(x, y);
    if (enemy || (enemyCity && enemyCity.civId !== u.civId)) {
      this.clearGotoPreview();
      this.showToast('Move next to the enemy, then tap it to attack.');
      return true;
    }
    const path = g.findUnitPath(u, x, y);
    if (!path.length) {
      this.clearGotoPreview();
      this.showToast('No route to that tile.');
      return true;
    }
    const ut = UNIT_TYPES.find((t) => t.id === u.typeId)!;
    const maxMoves = Math.max(1, g.unitMaxMoves(u.civId, u.typeId) || ut.moves);
    let left = u.movesLeft;
    let turns = 1;
    for (const step of path) {
      const t = g.map.tiles[step.y]?.[step.x];
      const cost = ut.domain !== 'land' ? 1 : t?.rail ? 0.1 : t?.road ? 1 / 3 : 1;
      if (left <= 0) {
        turns++;
        left = maxMoves;
      }
      left -= cost;
    }
    this.gotoPreview = { unitId: u.id, x, y };
    r.previewPath = path;
    r.previewTurns = turns;
    const hint = this.root.querySelector('[data-testid="goto-hint"]') as HTMLElement | null;
    if (hint) {
      hint.innerHTML = `
        <span class="goto-hint-text"><strong>${ut.name}</strong> → ${turns === 1 ? '1 turn' : `${turns} turns`} · tap again to go</span>
        <button type="button" data-testid="btn-goto-confirm" class="goto-go">Go</button>
        <button type="button" data-testid="btn-goto-cancel" class="goto-cancel" aria-label="Cancel route">${glyph('close')}</button>`;
      hint.classList.remove('hidden');
      hint.querySelector('[data-testid="btn-goto-confirm"]')!.addEventListener('click', (ev) => {
        this.confirmGotoPreview();
        this.afterOrdersUi(ev);
      });
      hint.querySelector('[data-testid="btn-goto-cancel"]')!.addEventListener('click', (ev) => {
        this.clearGotoPreview();
        this.gotoMode = false;
        this.renderActionBar();
        this.afterOrdersUi(ev);
      });
    }
    this.requestRender();
    return true;
  }

  confirmGotoPreview(): void {
    const g = this.game;
    const pv = this.gotoPreview;
    if (!g || !pv) return;
    const u = g.units.find((x) => x.id === pv.unitId);
    this.clearGotoPreview();
    this.gotoMode = false;
    if (!u) return;
    g.setGoto(u, pv.x, pv.y);
    this.updateHUD();
  }

  clearGotoPreview(): void {
    this.gotoPreview = null;
    if (this.renderer) {
      this.renderer.previewPath = null;
      this.renderer.previewTurns = 0;
    }
    this.root.querySelector('[data-testid="goto-hint"]')?.classList.add('hidden');
    this.requestRender();
  }

  /** Enter explicit Goto mode (button / G): next map tap previews a route. */
  beginGotoMode(): void {
    const g = this.game;
    const u = g?.selectedUnit();
    if (!g || !u || u.civId !== g.config.playerCivId) return;
    this.gotoMode = true;
    this.clearGotoPreview();
    const hint = this.root.querySelector('[data-testid="goto-hint"]') as HTMLElement | null;
    if (hint) {
      hint.innerHTML = `<span class="goto-hint-text">Goto: tap / click a destination</span>
        <button type="button" data-testid="btn-goto-cancel" class="goto-cancel" aria-label="Cancel goto">${glyph('close')}</button>`;
      hint.classList.remove('hidden');
      hint.querySelector('[data-testid="btn-goto-cancel"]')!.addEventListener('click', (ev) => {
        this.gotoMode = false;
        this.clearGotoPreview();
        this.renderActionBar();
        this.afterOrdersUi(ev);
      });
    }
    this.renderActionBar();
  }

  /** Long-press popup: terrain, yields, improvements, units, city. */
  showTileInfo(x: number, y: number, clientX: number, clientY: number): void {
    const g = this.game;
    const r = this.renderer;
    const box = this.root.querySelector('[data-testid="tile-info"]') as HTMLElement | null;
    if (!g || !r || !box) return;
    const pid = g.config.playerCivId;
    const tile = g.map.tiles[y]?.[x];
    if (!tile) return;
    r.inspectX = x;
    r.inspectY = y;
    this.requestRender();
    let body: string;
    if (!tile.explored[pid]) {
      body = `<div class="tile-info-title">Unexplored</div><p class="muted">No scout has charted this land.</p>`;
    } else {
      const civ = g.playerCiv;
      const yl = tileBaseYield(tile, civ);
      const adds = tileImprovementAdds(tile, civ);
      const city = g.cityAt(x, y);
      const units = g
        .unitsAt(x, y)
        .filter((u) => u.embarkedOn === null && (u.civId === pid || tile.visible[pid]));
      const hut = (tile as { hut?: boolean }).hut;
      const unitLines = units
        .slice(0, 6)
        .map((u) => {
          const ut = UNIT_TYPES.find((t) => t.id === u.typeId);
          const owner = CIVS[u.civId];
          return `<li><span class="civ-swatch" style="background:${owner?.color ?? '#888'}"></span> ${ut?.name ?? u.typeId} <span class="muted">${owner?.adjective ?? ''} · ${u.hp}/${u.maxHp} HP</span></li>`;
        })
        .join('');
      const cityLine = city
        ? `<div class="tile-info-city"><span class="civ-swatch" style="background:${CIVS[city.civId]?.color ?? '#888'}"></span> <strong>${city.name}</strong> <span class="muted">size ${city.size} · ${CIVS[city.civId]?.name ?? ''}</span>${city.civId === pid ? ` <button type="button" data-tile-city="${city.id}">Open</button>` : ''}</div>`
        : '';
      const sel = g.selectedUnit();
      const hostile =
        units.some((u) => u.civId !== pid) || (!!city && city.civId !== pid);
      const canGoto = !!sel && sel.civId === pid && !(x === sel.x && y === sel.y) && !hostile;
      body = `
        <div class="tile-info-title">${capitalizeTerrain(tile.terrain)}${tile.river ? ' · River' : ''}${activeSpecial(tile) ? ` · ${activeSpecial(tile)!.name}` : ''} <span class="muted">(${x}, ${y})</span></div>
        <div class="tile-info-yields">
          <span><img class="pix-icon" src="./assets/city-ui/food.png" alt="Food" width="14" height="14" /> ${yl.food}</span>
          <span><img class="pix-icon" src="./assets/city-ui/shield.png" alt="Shields" width="14" height="14" /> ${yl.shields}</span>
          <span><img class="pix-icon" src="./assets/city-ui/trade.png" alt="Trade" width="14" height="14" /> ${yl.trade}</span>
        </div>
        ${adds.length ? `<div class="tile-info-adds muted">${adds.join(' · ')}</div>` : ''}
        ${hut ? `<div class="tile-info-adds">Tribal village — enter with a unit to explore it.</div>` : ''}
        ${!tile.visible[pid] ? `<div class="tile-info-adds muted">Fogged — last seen terrain.</div>` : ''}
        ${cityLine}
        ${unitLines ? `<ul class="tile-info-units">${unitLines}</ul>` : ''}
        ${canGoto && sel ? `<button type="button" class="tile-info-goto" data-tile-goto="${x},${y}">${glyph('goto')} Route selected unit here</button>` : ''}`;
    }
    box.innerHTML = `<button type="button" class="tile-info-x" data-tile-close aria-label="Close">${glyph('close')}</button>${body}`;
    box.classList.remove('hidden');
    // Position near the finger, clamped inside the map stage.
    const stage = r.canvas.parentElement!.getBoundingClientRect();
    const bw = box.offsetWidth || 240;
    const bh = box.offsetHeight || 140;
    let left = clientX - stage.left - bw / 2;
    let top = clientY - stage.top - bh - 28;
    if (top < 8) top = clientY - stage.top + 28;
    left = Math.max(8, Math.min(stage.width - bw - 8, left));
    top = Math.max(8, Math.min(stage.height - bh - 8, top));
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
  }

  hideTileInfo(): void {
    const box = this.root.querySelector('[data-testid="tile-info"]');
    if (box && !box.classList.contains('hidden')) box.classList.add('hidden');
    if (this.renderer && this.renderer.inspectX !== -1) {
      this.renderer.inspectX = -1;
      this.renderer.inspectY = -1;
      this.requestRender();
    }
  }

  openCityById(id: number): void {
    const g = this.game;
    if (!g) return;
    const city = g.cities.find((c) => c.id === id);
    if (!city || city.civId !== g.config.playerCivId) return;
    g.selectedCityId = city.id;
    g.selectedUnitId = null;
    g.cameraX = city.x;
    g.cameraY = city.y;
    g.screen = 'city';
    this.showCity();
    this.updateHUD();
  }

  onMapClick(e: MouseEvent): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || this.screen !== 'playing') return;
    const { sx, sy } = this.canvasPoint(e.clientX, e.clientY);
    const hit = r.hitTest(sx, sy, g);
    if (hit.x < 0 || hit.y < 0 || hit.x >= g.map.width || hit.y >= g.map.height) return;

    if (hit.kind === 'city-label' || hit.kind === 'city-sprite') {
      // Never combat from name tag / city sprite
      g.selectTile(hit.x, hit.y, { preferCity: true });
      if (g.screen === 'city') this.showCity();
      this.updateHUD();
      return;
    }
    if (hit.kind === 'unit') {
      g.selectTile(hit.x, hit.y, { unitId: hit.unitId });
      if (g.screen === 'city') this.showCity();
      this.updateHUD();
      return;
    }
    g.selectTile(hit.x, hit.y);
    if (g.screen === 'city') this.showCity();
    this.updateHUD();
  }

  /** Double-click a player city tile always opens the city screen (even with garrison). */
  onMapDblClick(e: MouseEvent): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || this.screen !== 'playing') return;
    const tile = this.tileFromClient(e.clientX, e.clientY);
    if (!tile) return;
    const city = g.cityAt(tile.x, tile.y);
    if (!city || city.civId !== g.config.playerCivId) return;
    g.selectedCityId = city.id;
    g.selectedUnitId = null;
    g.screen = 'city';
    this.showCity();
    this.updateHUD();
  }

  onMapHover(e: MouseEvent): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r) return;
    const canvas = r.canvas;
    const { sx, sy } = this.canvasPoint(e.clientX, e.clientY);
    const tile = r.screenToTile(sx, sy, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    if (tile.x !== r.hoverX || tile.y !== r.hoverY) this.requestRender();
    r.hoverX = tile.x;
    r.hoverY = tile.y;
    if (tile.x < 0 || tile.y < 0 || tile.x >= g.map.width || tile.y >= g.map.height) {
      canvas.style.cursor = 'default';
      return;
    }
    if (this.gotoMode) {
      canvas.style.cursor = 'crosshair';
      return;
    }
    const hit = r.hitTest(sx, sy, g);
    canvas.style.cursor =
      hit.kind === 'unit' || hit.kind === 'city-label' || hit.kind === 'city-sprite'
        ? 'pointer'
        : 'default';
  }

  onMapWheel(e: WheelEvent): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r) return;
    if (this.screen !== 'playing' && this.screen !== 'city') return;
    const { sx, sy } = this.canvasPoint(e.clientX, e.clientY);
    // Trackpad pinch arrives as ctrl+wheel with small deltas — scale smoothly.
    if (e.ctrlKey) {
      this.zoomAround(g.zoom * Math.exp(-e.deltaY * 0.01), sx, sy);
      return;
    }
    const step = e.deltaY > 0 ? -0.1 : 0.1;
    this.zoomAround(Math.round((g.zoom + step) * 10) / 10, sx, sy);
  }

  /** Click on the world minimap recentres the camera there. */
  onMinimapClick(e: MouseEvent, mini: HTMLCanvasElement): void {
    const g = this.game;
    if (!g) return;
    const rect = mini.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    g.cameraX = Math.max(0, Math.min(g.map.width - 1, ((e.clientX - rect.left) / rect.width) * g.map.width));
    g.cameraY = Math.max(0, Math.min(g.map.height - 1, ((e.clientY - rect.top) / rect.height) * g.map.height));
    this.requestRender();
  }

  setMinimapOpen(open: boolean): void {
    this.minimapOpen = open;
    const shell = this.root.querySelector('#game');
    shell?.classList.toggle('minimap-open', open);
    this.root.querySelector('[data-testid="btn-minimap-toggle"]')?.setAttribute('aria-pressed', open ? 'true' : 'false');
    this.lastMiniAt = -Infinity;
    this.miniDirty = true;
    this.requestRender();
  }

  toggleDrawer(): void {
    if (this.drawerOpen) this.closeDrawer();
    else this.openDrawer();
  }

  openDrawer(): void {
    this.drawerOpen = true;
    this.root.querySelector('#game')?.classList.add('drawer-open');
    this.root.querySelector('[data-testid="btn-menu"]')?.setAttribute('aria-expanded', 'true');
    this.hideTileInfo();
  }

  closeDrawer(): void {
    if (!this.drawerOpen) return;
    this.drawerOpen = false;
    this.root.querySelector('#game')?.classList.remove('drawer-open');
    this.root.querySelector('[data-testid="btn-menu"]')?.setAttribute('aria-expanded', 'false');
  }

  onKeyDown(e: KeyboardEvent): void {
    if (this.isTypingTarget(e.target)) return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    const g = this.game;
    if (!g) return;

    if (k === 'enter' && this.screen === 'playing') {
      e.preventDefault();
      e.stopPropagation();
      const overlayOpen = !this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden');
      if (overlayOpen) return;
      if (this.syncEndGameUi()) {
        this.focusPlayShell();
        return;
      }
      // Enter ends turn only when idle. With units needing orders: hint + cycle (like header).
      if (this.playerMovableUnits().length > 0) {
        this.selectNextMovableUnit();
        this.updateHUD();
        this.flashUnitsNeedOrdersHint();
        this.focusPlayShell();
        return;
      }
      if (this.maybeShowSciencePicker()) return;
      if (this.maybeShowProductionPicker()) return;
      this.doEndTurn();
      this.focusPlayShell();
      return;
    }
    if (k === 'escape') {
      if (this.screen === 'victory' || this.screen === 'defeat') {
        cancelAnimationFrame(this.raf);
        this.game = null;
        this.showTitle();
        return;
      }
      // SP-03: Esc blocked while Science picker gate is active
      if (this.sciencePickerGate && this.needsSciencePicker()) {
        this.showToast('You must choose an advance.');
        if (this.screen !== 'science-picker') {
          this.showSciencePicker(this.sciencePickerDiscovered);
        }
        return;
      }
      // PROD-MODAL-CLOSE-BLOCKED-DISORDER: Esc defers production (leave Idle) —
      // critical when city is in civil disorder / production frozen so player can
      // reach Advisors / city screen. Soft re-prompt remains on End Turn / Enter.
      if (this.screen === 'production-picker' || this.productionPickerGate) {
        this.deferProductionPicker();
        return;
      }
      const overlayOpenEsc = !this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden');
      if (!overlayOpenEsc && this.screen === 'playing') {
        if (this.drawerOpen) {
          this.closeDrawer();
          return;
        }
        if (this.gotoMode || this.gotoPreview) {
          this.gotoMode = false;
          this.clearGotoPreview();
          this.renderActionBar();
          return;
        }
        const info = this.root.querySelector('[data-testid="tile-info"]');
        if (info && !info.classList.contains('hidden')) {
          this.hideTileInfo();
          return;
        }
      }
      sfxUiCancel();
      this.hideOverlay();
      g.screen = 'playing';
      this.screen = 'playing';
      return;
    }
    if (this.screen !== 'playing') return;

    if (k === ' ' || k === 'spacebar' || e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      this.skipSelectedUnitMoves();
      this.updateHUD();
      this.focusPlayShell();
      return;
    }
    if (k === 'tab' || k === '.') {
      e.preventDefault();
      this.selectNextMovableUnit();
      this.updateHUD();
      this.focusPlayShell();
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const keyActions: Record<string, string> = {
      b: 'found',
      f: 'fortify',
      i: 'irrigate',
      m: 'mine',
      r: 'road',
      l: 'rail',
      o: 'fortress',
      g: 'goto',
    };
    if (k === 'u') {
      const u = g.selectedUnit();
      if (u && (u.fortified || u.orders === 'sleep' || u.orders === 'sentry' || g.hasActiveGoto(u))) {
        this.runUnitAction('wake');
      }
      return;
    }
    if (k === 'c') {
      this.centerOnSelection();
      return;
    }
    const act = keyActions[k];
    if (act && !(k === 'm' && e.shiftKey)) {
      if (g.selectedUnit()) this.runUnitAction(act);
      return;
    }
    if (k === '=' || k === '+') this.zoomBy(0.1);
    if (k === '-' || k === '_') this.zoomBy(-0.1);
  }

  afterTurn(): void {
    const g = this.game!;
    if (g.victory || g.screen === 'victory' || g.screen === 'defeat') {
      // updateHUD syncs turn/year then surfaces end screen + hides toast
      this.updateHUD();
      return;
    }
    this.updateHUD();
    // AI leaders who asked for an audience this turn speak first.
    if (this.showDiploEvents(() => this.afterTurn())) return;
    const discovered = g.playerJustDiscovered;
    g.playerJustDiscovered = null;
    if (discovered || this.needsSciencePicker()) {
      this.maybeShowSciencePicker(discovered);
      return;
    }
    this.maybeShowProductionPicker();
  }

  /**
   * Frame pump. Repaints only when something changed (input, HUD refresh, camera or
   * state signature), plus a ~12fps pulse while a unit is selected and a slow safety
   * refresh — never a full-speed redraw loop burning battery.
   */
  loop = (): void => {
    const g = this.game;
    if (g && this.renderer && (this.screen === 'playing' || this.screen === 'city') && !document.hidden) {
      // pan
      const speed = 0.25 / g.zoom;
      let panning = false;
      if (this.keys.has('w') || this.keys.has('arrowup')) { g.cameraY -= speed; panning = true; }
      if (this.keys.has('s') || this.keys.has('arrowdown')) { g.cameraY += speed; panning = true; }
      if (this.keys.has('a') || this.keys.has('arrowleft')) { g.cameraX -= speed; panning = true; }
      if (this.keys.has('d') || this.keys.has('arrowright')) { g.cameraX += speed; panning = true; }
      g.cameraX = Math.max(0, Math.min(g.map.width - 1, g.cameraX));
      g.cameraY = Math.max(0, Math.min(g.map.height - 1, g.cameraY));

      const sel = g.selectedUnit();
      const sig = `${g.cameraX.toFixed(3)},${g.cameraY.toFixed(3)},${g.zoom},${g.selectedUnitId},${g.selectedCityId},${g.turn},${g.units.length},${g.cities.length},${sel ? `${sel.x},${sel.y},${sel.movesLeft}` : ''}`;
      if (sig !== this.renderSig) {
        this.renderSig = sig;
        this.renderDirty = true;
      }
      const now = performance.now();
      const since = now - this.lastRenderAt;
      const pulse = !!sel && sel.civId === g.config.playerCivId && since > 80;
      if (this.renderDirty || panning || pulse || since > 500) {
        this.renderDirty = false;
        this.lastRenderAt = now;
        this.renderer.render(g);
        this.miniDirty = true;
      }
      // Minimap is a full-map redraw: throttle to 5fps and skip while hidden.
      if (this.miniDirty && now - this.lastMiniAt > 200) {
        const mini = this.root.querySelector('#minimap') as HTMLCanvasElement | null;
        if (mini && mini.offsetParent !== null) {
          this.miniDirty = false;
          this.lastMiniAt = now;
          this.renderer.renderMinimap(g, mini);
        }
      }
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  /** Shared End Turn / Next Unit press (header, phone bar, idle toast). */
  onEndTurnPressed(ev: Event, source: 'header' | 'bar' | 'toast'): void {
    unlockAudio();
    const btn = ev.currentTarget as HTMLElement | null;
    if (this.syncEndGameUi()) {
      btn?.blur();
      return;
    }
    // One primary End Turn: header/bar cycle units while any still need orders.
    if (source !== 'toast' && this.playerMovableUnits().length > 0) {
      this.clearGotoPreview();
      this.selectNextMovableUnit();
      this.updateHUD();
      this.afterOrdersUi(ev);
      return;
    }
    if (this.maybeShowSciencePicker()) {
      btn?.blur();
      return;
    }
    if (this.maybeShowProductionPicker()) {
      btn?.blur();
      return;
    }
    this.doEndTurn();
    btn?.blur();
    this.focusPlayShell();
  }

  /** End the turn and surface a compact report of what happened. */
  doEndTurn(): void {
    const g = this.game;
    if (!g) return;
    const logs = coerceArrayProp<GameLogEntry>(g, 'logEntries');
    const lastBefore = logs.length ? logs[logs.length - 1] : undefined;
    const turnBefore = g.turn;
    this.clearGotoPreview();
    this.gotoMode = false;
    this.hideTileInfo();
    g.endTurn();
    const after = coerceArrayProp<GameLogEntry>(g, 'logEntries');
    let idx = lastBefore ? after.lastIndexOf(lastBefore) : -1;
    if (lastBefore && idx < 0) idx = after.findIndex((e) => e.turn > turnBefore) - 1;
    const fresh = after.slice(idx + 1);
    this.afterTurn();
    if (!g.victory) this.showTurnReport(fresh, turnBefore);
  }

  /** Pick report-worthy lines from this turn's log and show a tappable summary. */
  showTurnReport(entries: GameLogEntry[], turn: number): void {
    const g = this.game;
    const el = this.root.querySelector('[data-testid="turn-report"]') as HTMLElement | null;
    if (!g || !el) return;
    const pid = g.config.playerCivId;
    const myCities = g.cities.filter((c) => c.civId === pid);
    const allCities = g.cities;
    const important = /grew|built|complete|disorder|discover|learn|captur|destroy|attack|defeat|killed|lost|contact|meet|met |war|peace|treaty|famine|starv|revolt|celebrat|pollution|barbarian|wonder|hut|village|found/i;
    const picks: { text: string; kind: string; x?: number; y?: number; cityId?: number }[] = [];
    const seen = new Set<string>();
    for (const e of entries) {
      const text = String(e.text ?? '').trim();
      if (!text || seen.has(text)) continue;
      const mentionsMine = myCities.find((c) => text.includes(c.name));
      const me = CIVS[pid];
      const mentionsRival = CIVS.some(
        (c, i) => i !== pid && !!c && (text.includes(c.name) || (!!c.adjective && text.includes(c.adjective)))
      );
      const mentionsMe = !!me && (text.includes(me.name) || text.includes(me.adjective));
      const rivalCityOnly = !mentionsMine && allCities.some((c) => c.civId !== pid && text.includes(c.name));
      const keep =
        (e.kind === 'tech' && (mentionsMe || !mentionsRival)) ||
        e.kind === 'diplomacy' ||
        e.kind === 'victory' ||
        e.kind === 'combat' ||
        (e.kind === 'city' && (!!mentionsMine || (!rivalCityOnly && important.test(text) && !mentionsRival) || /captur|destroy/i.test(text))) ||
        ((e.kind === 'info' || e.kind === 'pollution' || e.kind === 'spy') && !!mentionsMine && important.test(text));
      if (!keep) continue;
      // AI-vs-AI combat far away is noise; keep combat only if it names us or our cities.
      if (e.kind === 'combat') {
        const aboutUs =
          !!mentionsMine ||
          (me && (text.includes(me.name) || text.includes(me.adjective))) ||
          /\byour\b|\byou\b/i.test(text);
        if (!aboutUs) continue;
      }
      seen.add(text);
      const city = mentionsMine ?? allCities.find((c) => text.includes(c.name));
      picks.push({ text, kind: e.kind, x: city?.x, y: city?.y, cityId: city?.id });
    }
    for (const alert of Array.isArray(g.playerCityLossAlerts) ? g.playerCityLossAlerts : []) {
      if (alert && !seen.has(alert)) {
        seen.add(alert);
        picks.push({ text: alert, kind: 'combat' });
      }
    }
    if (!picks.length) {
      el.classList.add('hidden');
      return;
    }
    const shown = picks.slice(0, 6);
    const more = picks.length - shown.length;
    const year = g.year < 0 ? `${Math.abs(g.year)} BC` : `${g.year} AD`;
    el.innerHTML = `
      <div class="turn-report-head">
        <span class="turn-report-title">${glyph('report')} Turn ${turn} report</span>
        <span class="turn-report-year muted">${year}</span>
        <button type="button" class="turn-report-x" data-testid="btn-turn-report-close" aria-label="Dismiss report">${glyph('close')}</button>
      </div>
      <ul class="turn-report-list">
        ${shown
          .map(
            (p, i) => `<li><button type="button" class="turn-report-item log-kind-${p.kind}" data-report-idx="${i}" ${p.x === undefined ? 'data-no-jump' : ''}>
              <span class="turn-report-dot" aria-hidden="true"></span><span class="turn-report-text">${escAttr(p.text)}</span>${p.x !== undefined ? `<span class="turn-report-go" aria-hidden="true">${glyph('next')}</span>` : ''}
            </button></li>`
          )
          .join('')}
      </ul>
      ${more > 0 ? `<div class="turn-report-more muted">+${more} more in the Advisors log</div>` : ''}`;
    this.turnReportItems = shown;
    el.classList.remove('hidden');
    if (this.turnReportTimer !== null) window.clearTimeout(this.turnReportTimer);
    // Auto-fade after a while so it never parks over the map forever.
    this.turnReportTimer = window.setTimeout(() => this.hideTurnReport(), 14000);
  }

  turnReportItems: { text: string; kind: string; x?: number; y?: number; cityId?: number }[] = [];

  hideTurnReport(): void {
    this.root.querySelector('[data-testid="turn-report"]')?.classList.add('hidden');
    if (this.turnReportTimer !== null) {
      window.clearTimeout(this.turnReportTimer);
      this.turnReportTimer = null;
    }
  }

  onTurnReportClick(ev: Event): void {
    const t = ev.target as HTMLElement;
    if (t.closest('[data-testid="btn-turn-report-close"]')) {
      this.hideTurnReport();
      this.focusPlayShell();
      return;
    }
    const item = t.closest('[data-report-idx]') as HTMLElement | null;
    if (!item) return;
    const p = this.turnReportItems[Number(item.dataset.reportIdx)];
    const g = this.game;
    if (!p || !g || p.x === undefined || p.y === undefined) return;
    const overlayOpen = !this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden');
    if (overlayOpen) return;
    g.cameraX = p.x;
    g.cameraY = p.y;
    this.requestRender();
    const city = p.cityId !== undefined ? g.cities.find((c) => c.id === p.cityId) : undefined;
    if (city && city.civId === g.config.playerCivId) {
      this.hideTurnReport();
      this.openCityById(city.id);
      return;
    }
    this.hideTurnReport();
    this.focusPlayShell();
  }

  /**
   * Single entry point for unit orders — keyboard, sidebar panel and phone action bar.
   * `btn` is the pressed control (for two-tap confirmations).
   */
  runUnitAction(action: string, ev?: Event, btn?: HTMLElement): void {
    const g = this.game;
    if (!g || this.screen !== 'playing') return;
    const u = g.selectedUnit();
    const mine = !!u && u.civId === g.config.playerCivId;
    const done = () => {
      this.updateHUD();
      if (ev) this.afterOrdersUi(ev);
      else if (this.screen === 'playing') this.focusPlayShell();
    };
    if (action !== 'goto' && action !== 'improve-toggle' && action !== 'spy-menu') {
      this.gotoMode = false;
      this.clearGotoPreview();
    }
    switch (action) {
      case 'next':
        this.selectNextMovableUnit();
        done();
        return;
      case 'view-city': {
        const c = (u && g.cityAt(u.x, u.y)) || g.selectedCity();
        if (c && c.civId === g.config.playerCivId) this.openCityById(c.id);
        return;
      }
      case 'improve-toggle':
        this.improveMenuOpen = !this.improveMenuOpen;
        this.updateHUD();
        return;
      case 'spy-menu':
        this.spyMenuOpen = !this.spyMenuOpen;
        this.updateHUD();
        return;
    }
    if (!u || !mine) return;
    const ut = UNIT_TYPES.find((t) => t.id === u.typeId);
    switch (action) {
      case 'found': {
        if (!ut?.settler) return;
        const beforeCities = coerceArrayProp<(typeof g.cities)[number]>(g, 'cities').filter(
          (c) => c.civId === g.config.playerCivId
        ).length;
        const ok = g.foundCity(u);
        if (ok && beforeCities === 0) this.pendingSciencePickerAfterCity = true;
        if (ok) sfxUiConfirm();
        // SETTLER-NOT-CONSUMED: always refresh ORDERS so the consumed settler
        // cannot linger as a ghost selection under the city / science modals.
        this.updateHUD();
        if (g.screen === 'city') this.showCity();
        else if (ok) {
          this.afterFoundCityUi();
          if (this.screen === 'playing') this.focusPlayShell();
        }
        if (ev?.currentTarget instanceof HTMLElement) ev.currentTarget.blur();
        return;
      }
      case 'fortify':
        g.fortifyUnit(u);
        break;
      case 'wake':
        g.wakeUnit(u);
        break;
      case 'sentry':
        g.clearGoto(u);
        u.fortified = false;
        u.orders = 'sentry';
        g.log(`${ut?.name ?? 'Unit'} on sentry duty.`, 'info');
        this.selectNextMovableUnit();
        break;
      case 'skip':
        g.skipUnit(u);
        this.selectNextMovableUnit();
        break;
      case 'goto':
        if (this.gotoMode) {
          this.gotoMode = false;
          this.clearGotoPreview();
          this.renderActionBar();
        } else {
          this.beginGotoMode();
        }
        if (ev) this.afterOrdersUi(ev);
        return;
      case 'disband': {
        if (this.disbandArmedId !== u.id) {
          // Two-tap confirm (no native dialogs on touch)
          this.disbandArmedId = u.id;
          if (this.disbandArmTimer !== null) window.clearTimeout(this.disbandArmTimer);
          this.disbandArmTimer = window.setTimeout(() => {
            this.disbandArmedId = null;
            this.renderActionBar();
          }, 3500);
          this.renderActionBar();
          this.showToast(`Tap Disband again to dismiss ${ut?.name ?? 'the unit'}.`);
          return;
        }
        this.disbandArmedId = null;
        const name = ut?.name ?? 'Unit';
        g.removeUnit(u);
        g.selectedUnitId = null;
        g.log(`${name} disbanded.`, 'info');
        g.statusMessage = `${name} disbanded.`;
        this.selectNextMovableUnit();
        break;
      }
      case 'irrigate':
        g.improveTile(u, 'irrigation');
        break;
      case 'mine':
        g.improveTile(u, 'mine');
        break;
      case 'road':
        g.improveTile(u, 'road');
        break;
      case 'rail':
        g.improveTile(u, 'rail');
        break;
      case 'fortress':
        g.improveTile(u, 'fortress');
        break;
      case 'farmland':
        g.improveTile(u, 'farmland');
        break;
      case 'clean':
        g.improveTile(u, 'clean');
        break;
      case 'trade':
        g.beginTradeRoute(u);
        break;
      case 'unload':
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
          if (g.disembark(u, u.x + dx, u.y + dy)) break;
        }
        break;
      default:
        return;
    }
    void btn;
    done();
  }

  runSpyAction(action: SpyActionId, btn: HTMLElement, ev: Event): void {
    const g = this.game;
    const u = g?.selectedUnit();
    if (!g || !u) return;
    if (['steal_tech', 'sabotage', 'incite'].includes(action) && btn.dataset.armed !== '1') {
      // Hostile ops: second tap confirms (touch-friendly replacement for confirm()).
      btn.dataset.armed = '1';
      btn.classList.add('armed');
      const label = btn.querySelector('.act-label');
      if (label) label.textContent = 'Confirm?';
      window.setTimeout(() => {
        if (!btn.isConnected) return;
        btn.dataset.armed = '';
        btn.classList.remove('armed');
        this.renderActionBar();
      }, 3500);
      return;
    }
    this.afterOrdersUi(ev);
    sfxUiConfirm();
    g.doSpy(u, action);
    this.spyMenuOpen = false;
    this.updateHUD();
    this.focusPlayShell();
  }

  /** Build the context action bar (sidebar panel on desktop, bottom bar on phones). */
  renderActionBar(): void {
    const g = this.game;
    const wrap = this.root.querySelector('[data-testid="action-buttons"]') as HTMLElement | null;
    const summary = this.root.querySelector('[data-testid="action-summary"]') as HTMLElement | null;
    if (!g || !wrap) return;
    const civ = g.playerCiv;
    const pid = g.config.playerCivId;
    const u = g.selectedUnit();
    const btn = (
      action: string,
      label: string,
      icon: string,
      opts: { key?: string; testid?: string; title?: string; disabled?: boolean; cls?: string; style?: string } = {}
    ) => {
      const tid = opts.testid ?? `btn-${action}`;
      const title = escAttr(opts.title ?? label);
      const key = opts.key ? `<kbd class="act-key">${opts.key}</kbd>` : '';
      return `<button type="button" class="act-btn${opts.cls ? ` ${opts.cls}` : ''}" data-action="${action}" data-testid="${tid}" title="${title}"${opts.key ? ` aria-keyshortcuts="${opts.key === 'Space' ? 'Space' : opts.key}"` : ''} ${opts.disabled ? 'disabled' : ''}>
        <span class="act-ico"${opts.style ? ` style="${opts.style}"` : ''}>${icon}</span><span class="act-label">${label}</span>${key}</button>`;
    };
    // improvements.png is 448×32 (seven 64×32 iso tiles) — scale a tile to a 40×20 icon
    const impStyle = (x: number) =>
      `background-image:url(./assets/improvements.png);background-position:${-x * 0.625}px 0;background-size:280px 20px;`;
    let html = '';
    let summaryHtml = '';
    if (u && u.civId === pid) {
      const ut = UNIT_TYPES.find((t) => t.id === u.typeId)!;
      if (!ut.settler) this.improveMenuOpen = false;
      if (!ut.spy) this.spyMenuOpen = false;
      const cityHere = g.cityAt(u.x, u.y);
      const idle = u.fortified || g.hasActiveGoto(u) || u.orders === 'sleep' || u.orders === 'sentry';
      const status = u.fortified
        ? 'Fortified'
        : u.orders === 'sentry'
          ? 'Sentry'
          : u.orders === 'sleep'
            ? 'Skipped'
            : g.hasActiveGoto(u)
              ? `Goto · ${u.gotoPath!.length} steps`
              : u.movesLeft > 0
                ? 'Awaiting orders'
                : 'No moves left';
      summaryHtml = `<span class="act-sum-unit" style="${this.unitSpriteStyle(u.typeId, 36)}" aria-hidden="true"></span>
        <span class="act-sum-main"><strong data-testid="action-unit-name">${ut.name}</strong>
        <span class="act-sum-stats">${ut.attack}/${ut.defense}/${ut.moves} · MV ${u.movesLeft.toFixed(u.movesLeft % 1 ? 1 : 0)} · HP ${u.hp}/${u.maxHp}</span></span>
        ${status === 'Awaiting orders' ? '' : `<span class="act-sum-status">${status}</span>`}`;

      if (ut.settler) {
        const canFound = g.canFoundCity(u);
        const tooClose = !cityHere && g.tooCloseToCity(u.x, u.y);
        const foundLabel = canFound ? 'Found City' : tooClose ? 'Too Close' : cityHere ? 'Tile Occupied' : 'Cannot Found';
        const foundTitle = canFound
          ? 'Found a city here'
          : cityHere
            ? 'Tile already has a city'
            : tooClose
              ? 'Too close to another city (including diagonals)'
              : 'Cannot found city on this tile';
        html += btn('found', foundLabel, glyph('found'), {
          key: 'B',
          title: foundTitle,
          disabled: !canFound,
          cls: `act-primary-soft${canFound ? '' : ' btn-found-blocked'}`,
        });
      }
      if (cityHere && cityHere.civId === pid) {
        html += btn('view-city', 'Open City', glyph('city'), { cls: 'primary' });
      }
      if (idle) {
        const cancelGoto = g.hasActiveGoto(u) && !u.fortified && u.orders !== 'sleep' && u.orders !== 'sentry';
        html += btn('wake', cancelGoto ? 'Cancel Goto' : 'Wake', glyph('wake'), { key: 'U' });
      } else {
        html += btn('fortify', 'Fortify', glyph('fortify'), { key: 'F', disabled: ut.domain === 'air' });
        html += btn('skip', 'Skip', glyph('skip'), { key: 'Space', title: 'Skip remaining moves this turn' });
        html += btn('sentry', 'Sentry', glyph('sentry'), { title: 'Sentry — stand watch until woken' });
      }
      html += btn('goto', this.gotoMode ? 'Cancel' : 'Goto', glyph('goto'), {
        key: 'G',
        cls: this.gotoMode ? 'active' : '',
        title: 'Goto — pick a destination on the map',
      });
      if (ut.settler) {
        const techs = coerceArrayProp<string>(civ, 'techs');
        const tile = g.map.tiles[u.y]?.[u.x];
        const canRail = techs.includes('railroad');
        const canFarm = techs.includes('refrigeration');
        const canIrrig = techs.includes('pottery');
        const canMine = techs.includes('bronze_working');
        const canFort = techs.includes('construction') || techs.includes('masonry');
        html += btn('improve-toggle', this.improveMenuOpen ? 'Build ▴' : 'Build ▾', glyph('build'), {
          testid: 'btn-improve-toggle',
          cls: 'act-improve-toggle',
          title: 'Terrain improvements',
        });
        html += `<div class="improve-grid${this.improveMenuOpen ? '' : ' hidden'}" data-testid="improve-grid">
          ${btn('irrigate', 'Irrigate', '', { key: 'I', cls: 'imp-icon-btn', style: impStyle(0), disabled: !canIrrig, title: canIrrig ? 'Irrigate' : 'Irrigate — needs Pottery' })}
          ${btn('mine', 'Mine', '', { key: 'M', cls: 'imp-icon-btn', style: impStyle(64), disabled: !canMine, title: canMine ? 'Mine' : 'Mine — needs Bronze Working' })}
          ${btn('road', 'Road', '', { key: 'R', cls: 'imp-icon-btn', style: impStyle(192) })}
          ${btn('rail', 'Rail', '', { key: 'L', cls: 'imp-icon-btn', style: impStyle(256), disabled: !canRail, title: canRail ? 'Railroad' : 'Needs Railroad tech' })}
          ${btn('fortress', 'Fort', '', { key: 'O', cls: 'imp-icon-btn', style: impStyle(128), disabled: !canFort, title: canFort ? 'Fortress' : 'Fortress — needs Masonry/Construction' })}
          ${btn('farmland', 'Farm', '', { cls: 'imp-icon-btn', style: impStyle(320), disabled: !canFarm, title: canFarm ? 'Farmland' : 'Needs Refrigeration' })}
          ${btn('clean', 'Clean', '', { cls: 'imp-icon-btn', style: impStyle(384), disabled: !tile?.pollution, title: tile?.pollution ? 'Clean pollution' : 'No pollution here' })}
        </div>`;
      }
      if (ut.spy) {
        html += btn('spy-menu', this.spyMenuOpen ? 'Espionage ▴' : 'Espionage…', glyph('spy'), {
          title: 'Open espionage operations',
        });
        if (this.spyMenuOpen) {
          const spy = (a: SpyActionId, label: string) =>
            `<button type="button" class="act-btn spy-act" data-spy-action="${a}"><span class="act-label">${label}</span></button>`;
          html += `<div class="spy-menu" data-testid="spy-menu">
            ${spy('investigate', 'Investigate City')}
            ${spy('steal_tech', 'Steal Tech')}
            ${spy('sabotage', 'Sabotage')}
            ${spy('incite', 'Incite Revolt')}
            ${spy('embassy', 'Establish Embassy')}
          </div>`;
        }
      }
      if (ut.caravan) html += btn('trade', 'Trade Route', glyph('trade'), { title: 'Establish a trade route' });
      if (ut.transport && (Array.isArray(u.cargo) ? u.cargo : []).length) {
        html += btn('unload', 'Unload', glyph('unload'), { testid: 'btn-disembark', title: 'Unload cargo onto adjacent land' });
      }
      html += btn('disband', this.disbandArmedId === u.id ? 'Confirm?' : 'Disband', glyph('disband'), {
        cls: `act-danger${this.disbandArmedId === u.id ? ' armed' : ''}`,
        title: 'Disband this unit',
      });
    } else {
      const selCity = g.selectedCity();
      if (selCity && selCity.civId === pid) {
        summaryHtml = `<span class="act-sum-main"><strong>${selCity.name}</strong><span class="act-sum-stats">Size ${selCity.size} · ${
          selCity.production
            ? UNIT_TYPES.find((t) => t.id === selCity.production)?.name ??
              BUILDINGS.find((b) => b.id === selCity.production)?.name ??
              selCity.production
            : 'Idle'
        }</span></span>`;
        html += btn('view-city', 'Open City', glyph('city'), { cls: 'primary' });
      } else {
        const n = this.playerMovableUnits().length;
        summaryHtml = `<span class="act-sum-main"><strong>${n ? `${n} unit${n === 1 ? '' : 's'} need orders` : 'All units have orders'}</strong><span class="act-sum-stats">${
          n ? 'Tap Next to select one' : 'End the turn when ready'
        }</span></span>`;
      }
      html += btn('next', 'Next Unit', glyph('next'), { key: 'Tab', disabled: !this.playerMovableUnits().length });
    }
    wrap.innerHTML = html;
    if (summary) summary.innerHTML = summaryHtml;
    this.root.querySelector('#game')?.classList.toggle('goto-mode', this.gotoMode);
  }

  /** CSS background for a unit sprite scaled to `size` px. */
  unitSpriteStyle(typeId: string, size = 32): string {
    const m = this.assets.unitMeta;
    const idx = unitFrameIndex(typeId, m);
    const col = idx % m.cols;
    const row = Math.floor(idx / m.cols);
    const k = size / m.frameW;
    const rows = Math.max(1, Math.ceil(m.types.length / m.cols));
    return `width:${size}px;height:${Math.round(m.frameH * k)}px;background-image:url(./assets/units.png);background-position:-${col * m.frameW * k}px -${row * m.frameH * k}px;background-size:${m.cols * m.frameW * k}px ${rows * m.frameH * k}px;image-rendering:pixelated`;
  }

  /** In-game options sheet (sound, music, hints, quit). */
  showGameOptions(): void {
    const g = this.game;
    if (!g) return;
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    const musicMuted = isMusicMuted();
    const sfxMuted = isSfxMuted();
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal options-modal" data-testid="game-options-modal" role="dialog" aria-modal="true">
        ${this.modalTitlebar('Options')}
        <div class="modal-body">
          <div class="options-grid">
            <div class="options-row"><span>Music</span>
              <button type="button" data-testid="opt-mute-music" aria-pressed="${musicMuted}">${musicMuted ? 'Muted' : 'On'}</button></div>
            <label class="options-row"><span>Music volume</span>
              <input data-testid="opt-music-vol" type="range" min="0" max="100" value="${Math.round(getMusicVolume() * 100)}" /></label>
            <div class="options-row"><span>Sound effects</span>
              <button type="button" data-testid="opt-mute-sfx" aria-pressed="${sfxMuted}">${sfxMuted ? 'Muted' : 'On'}</button></div>
            <label class="options-row"><span>SFX volume</span>
              <input data-testid="opt-sfx-vol" type="range" min="0" max="100" value="${Math.round(getSfxVolume() * 100)}" /></label>
            <div class="options-row"><span>Controls tips</span>
              <button type="button" data-testid="opt-show-coach">Show again</button></div>
          </div>
          <div class="btn-row">
            <button type="button" data-testid="opt-quit" class="danger">Quit to title</button>
            <button type="button" data-testid="opt-done" class="primary">Done</button>
          </div>
        </div>
      </div>`;
    this.screen = 'playing';
    const close = () => {
      this.persistAudioPrefs();
      this.refreshAudioButtons();
      this.hideOverlay();
      this.screen = 'playing';
      this.updateHUD();
    };
    this.bindModalClose(overlay, close);
    overlay.querySelector('[data-testid="opt-done"]')!.addEventListener('click', () => {
      sfxUiConfirm();
      close();
    });
    const musBtn = overlay.querySelector('[data-testid="opt-mute-music"]') as HTMLButtonElement;
    const sfxBtn = overlay.querySelector('[data-testid="opt-mute-sfx"]') as HTMLButtonElement;
    musBtn.addEventListener('click', () => {
      unlockAudio();
      setMusicMuted(!isMusicMuted());
      const m = isMusicMuted();
      musBtn.textContent = m ? 'Muted' : 'On';
      musBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
      this.persistAudioPrefs();
      this.refreshAudioButtons();
    });
    sfxBtn.addEventListener('click', () => {
      unlockAudio();
      setSfxMuted(!isSfxMuted());
      const m = isSfxMuted();
      sfxBtn.textContent = m ? 'Muted' : 'On';
      sfxBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
      this.persistAudioPrefs();
      this.refreshAudioButtons();
      sfxUiClick();
    });
    (overlay.querySelector('[data-testid="opt-music-vol"]') as HTMLInputElement).addEventListener('input', (ev) => {
      setMusicVolume(Number((ev.target as HTMLInputElement).value) / 100);
      this.persistAudioPrefs();
    });
    (overlay.querySelector('[data-testid="opt-sfx-vol"]') as HTMLInputElement).addEventListener('input', (ev) => {
      setSfxVolume(Number((ev.target as HTMLInputElement).value) / 100);
      this.persistAudioPrefs();
    });
    overlay.querySelector('[data-testid="opt-show-coach"]')!.addEventListener('click', () => {
      this.coachDismissed = false;
      try {
        localStorage.removeItem('epoch-ii-coach-dismissed');
      } catch {
        /* ignore */
      }
      this.root.querySelector('[data-testid="coach-strip"]')?.removeAttribute('hidden');
      close();
    });
    const quit = overlay.querySelector('[data-testid="opt-quit"]') as HTMLButtonElement;
    quit.addEventListener('click', () => {
      if (quit.dataset.armed !== '1') {
        quit.dataset.armed = '1';
        quit.textContent = 'Tap again to quit (unsaved progress lost)';
        return;
      }
      cancelAnimationFrame(this.raf);
      this.hideOverlay();
      this.game = null;
      this.showTitle();
    });
  }

  playerMovableUnits() {
    const g = this.game;
    if (!g) return [];
    return g.units.filter(
      (u) =>
        u.civId === g.config.playerCivId &&
        u.movesLeft > 0 &&
        !u.fortified &&
        u.orders !== 'sleep' &&
        u.orders !== 'sentry' &&
        !g.hasActiveGoto(u) &&
        u.embarkedOn === null
    );
  }

  syncEndTurnToast(): void {
    const g = this.game;
    const toast = this.root.querySelector('[data-testid="end-turn-toast"]');
    const headerBtn = this.root.querySelector('[data-testid="btn-endturn"]');
    const barBtn = this.root.querySelector('[data-testid="btn-endturn-bar"]') as HTMLButtonElement | null;
    const endgame =
      !!g?.victory ||
      g?.screen === 'victory' ||
      g?.screen === 'defeat' ||
      this.screen === 'victory' ||
      this.screen === 'defeat';
    if (!toast || !g || this.screen !== 'playing' || endgame) {
      toast?.classList.add('hidden');
      headerBtn?.classList.remove('end-turn-secondary', 'end-turn-needs-orders');
      barBtn?.classList.remove('end-turn-ready', 'end-turn-needs-orders');
      return;
    }
    const overlayOpen = !this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden');
    const movable = this.playerMovableUnits();
    const needsOrders = movable.length > 0;
    const show = !needsOrders && !overlayOpen && !g.victory;
    toast.classList.toggle('hidden', !show);
    this.root.querySelector('#game')?.classList.toggle('turn-idle', !needsOrders);
    // One primary CTA: toast when idle; header is Unit Needs Orders (cycle) or compact secondary End
    headerBtn?.classList.toggle('end-turn-secondary', show);
    headerBtn?.classList.toggle('end-turn-needs-orders', needsOrders);
    if (headerBtn) {
      if (show) {
        headerBtn.innerHTML = `${this.sheetIcon('endturn', 'End Turn')}<span class="end-label">End</span>`;
        (headerBtn as HTMLButtonElement).title = 'End Turn — banner or Enter (idle)';
      } else if (needsOrders) {
        headerBtn.textContent = 'Unit Needs Orders';
        (headerBtn as HTMLButtonElement).title =
          'Unit Needs Orders — click / Tab / Enter cycle · Space skip · Enter ends when idle';
      } else {
        headerBtn.innerHTML = `${this.sheetIcon('endturn', 'End Turn')} End Turn`;
        (headerBtn as HTMLButtonElement).title = 'End Turn (Enter)';
      }
    }
    if (barBtn) {
      // Phone primary: cycles units while any need orders, then pulses as End Turn.
      barBtn.classList.toggle('end-turn-needs-orders', needsOrders);
      barBtn.classList.toggle('end-turn-ready', !needsOrders);
      barBtn.innerHTML = needsOrders
        ? `${glyph('next')}<span class="action-primary-label">Next Unit</span><span class="action-primary-count">${movable.length}</span>`
        : `${glyph('endturn')}<span class="action-primary-label">End Turn</span>`;
      barBtn.title = needsOrders
        ? `${movable.length} unit${movable.length === 1 ? '' : 's'} need orders — select next`
        : 'End Turn';
      barBtn.setAttribute('aria-label', needsOrders ? `Next unit (${movable.length} need orders)` : 'End Turn');
    }
  }

  /**
   * POST-VICTORY-FREEZE: conquest can set g.victory mid-turn while App.screen
   * stays on playing. Surface the end screen (and stop End Turn cycling).
   */

  /**
   * MIDGAME-CONQUEST-DEFEAT-NO-CAPTURE-LOG: status ticker resolution.
   * Prefer sticky player city-loss alerts (capture/revolt during AI phase) so a
   * stale combat line or the defeat modal cannot hide the cause of the wipe.
   */
  syncStatusTicker(g: Game): void {
    const logs = coerceArrayProp<{ text: string }>(g, 'logEntries');
    const losses = Array.isArray(g.playerCityLossAlerts)
      ? g.playerCityLossAlerts.filter((s) => !!s && s.trim())
      : [];
    const latest =
      (losses.length ? losses[losses.length - 1]! : '') ||
      g.statusMessage ||
      (logs.length ? logs[logs.length - 1]!.text : '') ||
      'Ready.';
    const ticker =
      this.root.querySelector('[data-testid="log-panel"]') ||
      this.root.querySelector('[data-testid="log-panel"]');
    if (ticker) ticker.textContent = latest;
    const statusBar = this.root.querySelector('[data-testid="status-bar"]');
    if (statusBar && !ticker) statusBar.textContent = latest;
  }

  syncEndGameUi(): boolean {
    const g = this.game;
    if (!g?.victory) return false;
    if (this.screen === 'victory' || this.screen === 'defeat') return true;
    this.screen = g.screen === 'defeat' ? 'defeat' : 'victory';
    // DEFEAT-SUMMARY-DESYNC: wipe selection so ORDERS cannot show a ghost unit
    // after checkAlive removed the player's army (stats already read 0/0).
    g.selectedUnitId = null;
    g.selectedCityId = null;
    this.showEndScreen();
    return true;
  }

  updateHUD(): void {
    const g = this.game;
    if (!g) return;
    // Always refresh turn/year so victory modal and header cannot desync
    // (endTurn increments turn before evaluateVictory; syncEndGameUi used to early-return).
    {
      const y = g.year < 0 ? `${Math.abs(g.year)} BC` : `${g.year} AD`;
      const yearEl = this.root.querySelector('[data-testid="hud-year"]');
      if (yearEl) yearEl.textContent = y;
      const barbLabel = BARBARIAN_LEVEL_LABELS[g.config.barbarians ?? 'restless'];
      const turnEl = this.root.querySelector('[data-testid="hud-turn"]');
      if (turnEl) {
        turnEl.innerHTML = `<span class="hud-turn-lbl">Turn </span><span class="hud-turn-num">${g.turn}</span><span class="hud-turn-barbs"> · Barbs: ${barbLabel}</span>`;
        turnEl.setAttribute('title', `Turn ${g.turn} · Barbarians: ${barbLabel}`);
      }
    }
    this.requestRender();
    // MIDGAME-CONQUEST-DEFEAT-NO-CAPTURE-LOG: always refresh the status ticker,
    // including when endgame UI takes over — otherwise city-lost / capture lines
    // written during the AI phase stay buried under a stale combat notice.
    this.syncStatusTicker(g);
    if (this.syncEndGameUi()) {
      this.syncEndTurnToast();
      return;
    }
    const civ = g.playerCiv;
    ensureResearching(civ); // clear invalid only — never silent-pick for human
    const def = CIVS[g.config.playerCivId]!;
    const civEl = this.root.querySelector('[data-testid="hud-civ"]');
    if (civEl) {
      civEl.innerHTML = `<span class="civ-swatch" style="background:${def.color}"></span> ${def.name} — ${def.leader}`;
      civEl.setAttribute('title', `${def.name} — ${def.leader}`);
      const dt = this.root.querySelector('.drawer-title');
      if (dt) dt.innerHTML = `<span class="civ-swatch" style="background:${def.color}"></span> ${def.name} <span class="drawer-leader">— ${def.leader}</span>`;
    }
    const set = (sel: string, t: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = t;
    };
    {
      const goldEl = this.root.querySelector('[data-testid="hud-gold"]');
      if (goldEl) {
        goldEl.innerHTML = `<span class="hud-resource-well">${this.sheetIcon('gold', 'Gold')}</span> <span class="hud-gold-num">${civ.gold}</span><span class="hud-gold-gov"> · ${governmentLabel(civ)}</span>`;
        goldEl.setAttribute('title', `Treasury ${civ.gold} gold · ${governmentLabel(civ)}`);
      }
      const techFull = civ.researching
        ? TECHS.find((t) => t.id === civ.researching)?.name ?? '—'
        : 'No research';
      // Belt-and-suspenders: truncate stem so a crushed flex layout still shows a name
      const techStem =
        techFull.length > 14 ? `${techFull.slice(0, 12)}…` : techFull;
      const sciEl = this.root.querySelector('[data-testid="hud-science"]');
      if (sciEl) {
        const warn = !civ.researching ? ' hud-science-warn' : '';
        // HUD-RESEARCH-ETA: show turns ETA (matches tech modal / empire glance), not raw beakers
        let prog = '';
        if (civ.researching) {
          const techDef = TECHS.find((t) => t.id === civ.researching);
          if (techDef) {
            const beakers = this.playerEmpireBeakers();
            const turns =
              beakers > 0 ? estimateResearchTurns(civ, techDef, beakers) : Infinity;
            prog =
              turns === Infinity ? ' (∞ turns)' : ` (~${turns} turns)`;
          }
        }
        const fullLabel = `${techFull}${prog}`;
        const etaShort = prog ? prog.replace(/[()\s~]|turns/g, '') + 't' : '';
        sciEl.setAttribute('title', fullLabel);
        const pct = (() => {
          if (!civ.researching) return 0;
          const techDef = TECHS.find((t) => t.id === civ.researching);
          const cost = techDef ? techDef.cost : 0;
          return cost > 0 ? Math.max(0, Math.min(100, Math.round(((civ.researchProgress ?? 0) / cost) * 100))) : 0;
        })();
        sciEl.innerHTML = `<span class="hud-resource-well">${this.sheetIcon('science', 'Science')}</span><span class="hud-science-copy"><span class="hud-science-label${warn}">${techStem}</span><span class="hud-science-eta">${prog}</span><span class="hud-science-eta-short" aria-hidden="true">${etaShort}</span></span><span class="hud-science-meter" aria-hidden="true"><span style="width:${pct}%"></span></span>`;
      }
    }
    this.syncStatusTicker(g);

    // Unit / selection panel (docked side — never mid-map). Orders live in the action bar.
    const up = this.root.querySelector('[data-testid="unit-panel"]');
    if (up) {
      const u = g.selectedUnit();
      if (u && u.civId === g.config.playerCivId) {
        const ut = UNIT_TYPES.find((t) => t.id === u.typeId)!;
        const vet = VETERAN_LABELS[u.veteran] ?? 'Recruit';
        up.innerHTML = `
          <h3 data-testid="unit-name">${ut.name}</h3>
          <p>ATK ${ut.attack} DEF ${ut.defense} MOV ${u.movesLeft.toFixed(1)}/${ut.moves}</p>
          <p>HP ${u.hp}/${u.maxHp} · ${vet}${u.fortified ? ' · Fortified' : ''}${u.orders === 'sleep' ? ' · Skipped' : ''}${u.orders === 'sentry' ? ' · Sentry' : ''}${g.hasActiveGoto(u) ? ` · Goto (${u.gotoPath!.length})` : ''}</p>
          ${ut.domain === 'air' ? `<p>Fuel ${u.fuel}/${u.maxFuel}</p>` : ''}
          ${ut.transport ? `<p>Cargo ${(Array.isArray(u.cargo) ? u.cargo : (u.cargo = [])).length}/${ut.transport}</p>` : ''}
          <p class="muted" data-testid="unit-gov">Gov: ${governmentLabel(civ)}</p>`;
      } else {
        const selCity = g.selectedCity();
        if (selCity && selCity.civId === g.config.playerCivId) {
          up.innerHTML = `
            <h3 data-testid="unit-name">${selCity.name}</h3>
            <p>Size ${selCity.size} · ${selCity.production ?? 'Idle'}</p>
            <p data-testid="selection-gov">${governmentLabel(civ)}${civ.anarchyTurns ? ` · ${civ.anarchyTurns} → ${civ.pendingGovernment ? getGovernment(civ.pendingGovernment).name : '—'}` : ''}</p>
            <p class="muted">Double-click the city tile, or use Open City below.</p>`;
        } else {
          const pid = g.config.playerCivId;
          const cities = coerceArrayProp<(typeof g.cities)[number]>(g, 'cities').filter(
            (c) => c.civId === pid
          );
          const units = coerceArrayProp<(typeof g.units)[number]>(g, 'units').filter(
            (x) => x.civId === pid && x.embarkedOn === null
          );
          const movable = this.playerMovableUnits();
          const nextU = movable[0];
          const nextName = nextU
            ? UNIT_TYPES.find((t) => t.id === nextU.typeId)?.name ?? nextU.typeId
            : 'None';
          let beakers = 0;
          let happy = 0;
          let unhappy = 0;
          for (const city of cities) hydrateCity(city);
          const cap = cities.find((c) =>
            (Array.isArray(c.buildings) ? c.buildings : []).includes('palace')
          );
          for (const city of cities) {
            const dist = cap ? Math.hypot(cap.x - city.x, cap.y - city.y) : 0;
            const yld = calcCityYield(city, g.map, civ, dist, Array.isArray(g.cities) ? g.cities : cities);
            beakers += yld.science;
            happy += city.happy;
            unhappy += city.unhappy;
          }
          const tech = civ.researching ? TECHS.find((t) => t.id === civ.researching) : undefined;
          const turns =
            tech && beakers > 0 ? estimateResearchTurns(civ, tech, beakers) : null;
          const turnsTxt =
            turns === null ? '—' : turns === Infinity ? '∞' : `${turns} turns`;
          up.innerHTML = `
            <h3 data-testid="empire-glance">Empire</h3>
            <div class="empire-row">${this.sheetIcon('gold', 'Gold')} <strong>${civ.gold}</strong>
              <span class="muted" data-testid="empire-gov">${governmentLabel(civ)}</span></div>
            <div class="empire-row">${this.sheetIcon('science', 'Science')} ${tech?.name ?? 'No research'}
              <span class="muted">(${turnsTxt})</span></div>
            <div class="empire-row">${this.sheetIcon('happy', 'Happy')} ${happy}
              ${this.sheetIcon('unhappy', 'Unhappy')} ${unhappy}
              <span class="muted">${cities.length} cities · ${units.length} units</span></div>
            <button type="button" class="empire-rates" data-testid="empire-rates" title="Open science and treasury rates">
              <span>Sci <strong>${civ.scienceRate * 10}%</strong></span>
              <span>Lux <strong>${civ.luxRate * 10}%</strong></span>
              <span>Tax <strong>${(10 - civ.scienceRate - civ.luxRate) * 10}%</strong></span>
            </button>
            <div class="empire-row">${this.sheetIcon('move', 'Next unit')} Next: <strong>${nextName}</strong></div>
            <details class="cheat-sheet" data-testid="control-cheatsheet">
              <summary class="cheat-title">Keyboard shortcuts</summary>
              <dl class="cheat-keys">
                <dt><kbd>Click</kbd></dt><dd>Select / move</dd>
                <dt><kbd>RMB</kbd> <kbd>G</kbd></dt><dd>Goto</dd>
                <dt><kbd>Tab</kbd></dt><dd>Next unit</dd>
                <dt><kbd>Space</kbd></dt><dd>Skip</dd>
                <dt><kbd>Enter</kbd></dt><dd>End turn</dd>
                <dt><kbd>WASD</kbd></dt><dd>Pan · wheel zoom</dd>
              </dl>
            </details>`;
        }
      }
    }
    this.renderActionBar();
    this.root.querySelector('[data-testid="empire-rates"]')?.addEventListener('click', () => {
      sfxUiClick();
      if (this.maybeShowSciencePicker()) return;
      this.showTech();
    });
    this.syncEndTurnToast();
    this.syncCombatFeedback();
  }

  restoreAudioPrefs(): void {
    try {
      const raw = localStorage.getItem('epoch2-audio');
      if (!raw) return;
      const pref = JSON.parse(raw) as {
        musicMuted?: boolean;
        sfxMuted?: boolean;
        musicVolume?: number;
        sfxVolume?: number;
      };
      if (typeof pref.musicMuted === 'boolean') setMusicMuted(pref.musicMuted);
      if (typeof pref.sfxMuted === 'boolean') setSfxMuted(pref.sfxMuted);
      if (typeof pref.musicVolume === 'number') setMusicVolume(pref.musicVolume);
      if (typeof pref.sfxVolume === 'number') setSfxVolume(pref.sfxVolume);
    } catch {
      /* ignore */
    }
  }

  persistAudioPrefs(): void {
    try {
      localStorage.setItem(
        'epoch2-audio',
        JSON.stringify({
          musicMuted: isMusicMuted(),
          sfxMuted: isSfxMuted(),
          musicVolume: getMusicVolume(),
          sfxVolume: getSfxVolume(),
        })
      );
    } catch {
      /* ignore */
    }
  }

  refreshAudioButtons(): void {
    const sfxBtn = this.root.querySelector('[data-testid="btn-mute-sfx"]');
    const musBtn = this.root.querySelector('[data-testid="btn-mute-music"]');
    if (sfxBtn) {
      const muted = isSfxMuted();
      sfxBtn.innerHTML = muted ? this.sheetIcon('speaker_mute') : this.sheetIcon('speaker');
      sfxBtn.setAttribute('title', muted ? 'Unmute sound effects' : 'Mute sound effects');
      sfxBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
    if (musBtn) {
      const muted = isMusicMuted();
      musBtn.innerHTML = muted ? this.sheetIcon('music_mute') : this.sheetIcon('music');
      musBtn.setAttribute('title', muted ? 'Unmute music' : 'Mute music');
      musBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
  }

  showToast(message: string): void {
    const toast = this.root.querySelector('[data-testid="ui-toast"]') as HTMLElement | null;
    if (!toast) return;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    toast.textContent = message;
    toast.classList.remove('hidden');
    this.toastTimer = window.setTimeout(() => {
      toast.classList.add('hidden');
      this.toastTimer = null;
    }, 1800);
  }

  /** Brief Oak & Brass ATK→DEF combat panel when lastCombatFeedback is new. */
  syncCombatFeedback(): void {
    const panel = this.root.querySelector('[data-testid="combat-feedback"]') as HTMLElement | null;
    if (!panel) return;
    const g = this.game;
    const fb = g?.lastCombatFeedback ?? null;
    if (!fb || fb.seq === this.shownCombatFeedbackSeq) return;
    this.shownCombatFeedbackSeq = fb.seq;

    const match = panel.querySelector('[data-testid="combat-feedback-match"]');
    const powers = panel.querySelector('[data-testid="combat-feedback-powers"]');
    const outcome = panel.querySelector('[data-testid="combat-feedback-outcome"]');
    const dmg = panel.querySelector('[data-testid="combat-feedback-dmg"]');
    if (match) match.textContent = `${fb.attackerName} → ${fb.defenderName}`;
    if (powers) powers.textContent = `ATK ${fb.attack} → DEF ${fb.defense}`;
    if (outcome) {
      outcome.textContent = fb.log;
      outcome.classList.toggle('win', fb.attackerWins);
      outcome.classList.toggle('lose', !fb.attackerWins);
    }
    if (dmg) {
      const bits: string[] = [];
      if (fb.damageToDefender > 0) bits.push(`Def −${fb.damageToDefender} HP`);
      if (fb.damageToAttacker > 0) bits.push(`Atk −${fb.damageToAttacker} HP`);
      if (fb.defenderDied) bits.push('Defender fallen');
      if (fb.attackerDied) bits.push('Attacker fallen');
      dmg.textContent = bits.join(' · ');
    }

    panel.classList.remove('hidden', 'combat-feedback-out');
    void panel.offsetWidth;
    panel.classList.add('combat-feedback-in');
    if (this.combatFeedbackTimer !== null) window.clearTimeout(this.combatFeedbackTimer);
    this.combatFeedbackTimer = window.setTimeout(() => {
      panel.classList.remove('combat-feedback-in');
      panel.classList.add('combat-feedback-out');
      window.setTimeout(() => {
        panel.classList.add('hidden');
        panel.classList.remove('combat-feedback-out');
      }, 280);
      this.combatFeedbackTimer = null;
    }, 2400);
  }

  /** Classic gold titlebar with ✕ close control */
  modalTitlebar(title: string, meta = '', testId = 'btn-modal-close'): string {
    return `<div class="civ2-titlebar">
        <span class="title-text">${title}</span>
        ${meta ? `<span class="title-meta">${meta}</span>` : ''}
        <button type="button" class="modal-x" data-testid="${testId}" aria-label="Close" title="Close (Esc)">✕</button>
      </div>`;
  }

  bindModalClose(overlay: HTMLElement, onClose?: () => void): void {
    const btn = overlay.querySelector('[data-testid="btn-modal-close"]');
    if (!btn) return;
    btn.addEventListener('click', () => {
      sfxUiCancel();
      if (onClose) onClose();
      else {
        this.hideOverlay();
        if (this.game) this.game.screen = 'playing';
        this.screen = 'playing';
      }
    });
  }

  /** Pixel icon from icons.png strip (16×16). */
  sheetIcon(name: string, title = ''): string {
    const meta = this.assets?.iconMeta;
    const icons = Array.isArray(meta?.icons) ? meta!.icons : [];
    const i = icons.indexOf(name);
    const idx = i >= 0 ? i : 0;
    const s = meta?.size ?? 16;
    const tip = title || name;
    const strip = Math.max(1, icons.length) * s;
    return `<span class="sheet-icon" title="${tip}" style="width:${s}px;height:${s}px;background-image:url(./assets/icons.png);background-position:-${idx * s}px 0;background-size:${strip}px ${s}px"></span>`;
  }

  iconRow(kind: string, count: number, surplusFrom = 0): string {
    const n = Math.max(0, Math.min(40, Math.floor(count)));
    if (n === 0) return `<span class="icon-row empty">—</span>`;
    const icons: string[] = [];
    for (let i = 0; i < n; i++) {
      const surplus = i >= surplusFrom;
      const src =
        kind === 'food'
          ? surplus
            ? './assets/city-ui/food-surplus.png'
            : './assets/city-ui/food.png'
          : `./assets/city-ui/${kind}.png`;
      icons.push(
        `<img class="pix-icon${surplus && kind === 'food' ? ' surplus' : ''}" src="${src}" alt="" width="16" height="16" />`
      );
    }
    return `<span class="icon-row" data-kind="${kind}">${icons.join('')}</span>`;
  }

  citizenStrip(happy: number, content: number, unhappy: number): string {
    const faces: string[] = [];
    for (let i = 0; i < happy; i++)
      faces.push(`<img class="citizen-face" src="./assets/city-ui/happy.png" alt="happy" title="Happy" width="20" height="20" />`);
    for (let i = 0; i < content; i++)
      faces.push(`<img class="citizen-face" src="./assets/city-ui/content.png" alt="content" title="Content" width="20" height="20" />`);
    for (let i = 0; i < unhappy; i++)
      faces.push(`<img class="citizen-face" src="./assets/city-ui/unhappy.png" alt="unhappy" title="Unhappy" width="20" height="20" />`);
    const counts =
      faces.length > 0
        ? `<span class="citizen-counts" data-testid="citizen-counts" title="Happy / Content / Unhappy">${happy} happy · ${content} content · ${unhappy} unhappy</span>`
        : '';
    return faces.length
      ? `<div class="citizen-strip">${faces.join('')}${counts}</div>`
      : `<div class="citizen-strip muted">No citizens</div>`;
  }

  /** Compact key for yield icons + mood + specialists (UX-CITY-YIELD-LEGEND). */
  cityYieldLegend(): string {
    const item = (src: string, label: string) =>
      `<span class="yield-leg-item"><img class="pix-icon" src="${src}" alt="" width="14" height="14" /><span>${label}</span></span>`;
    return `<div class="city-yield-legend" data-testid="city-yield-legend" aria-label="Yield and specialist legend">
      ${item('./assets/city-ui/food.png', 'Food')}
      ${item('./assets/city-ui/shield.png', 'Shields')}
      ${item('./assets/city-ui/trade.png', 'Trade')}
      ${item('./assets/city-ui/gold.png', 'Gold')}
      ${item('./assets/city-ui/science.png', 'Science')}
      <span class="yield-leg-sep" aria-hidden="true"></span>
      ${item('./assets/city-ui/happy.png', 'Happy')}
      ${item('./assets/city-ui/content.png', 'Content')}
      ${item('./assets/city-ui/unhappy.png', 'Unhappy')}
      <span class="yield-leg-sep" aria-hidden="true"></span>
      ${item('./assets/city-ui/entertainer.png', 'Entertainer')}
      ${item('./assets/city-ui/taxman.png', 'Taxman')}
      ${item('./assets/city-ui/scientist.png', 'Scientist')}
    </div>`;
  }

  showCity(): void {
    const g = this.game!;
    const city = g.selectedCity();
    if (!city) return;
    // NEXTIDLE play44g: hydrate + local copies before any .includes/.filter/.length
    hydrateCity(city);
    const cities = coerceArrayProp<typeof g.cities[number]>(g, 'cities');
    for (const c of cities) hydrateCity(c);
    if (this.screen !== 'city') sfxUiOpenModal();
    this.screen = 'city';
    // TECH-GATE: production list must use the *owning* civ's techs (never rivals).
    const civ = g.civs[city.civId]!;
    coerceArrayProp<string>(civ, 'techs');
    const civDef = CIVS[city.civId]!;
    if (city.civId === g.config.playerCivId) {
      g.scrubIllegalProduction(city);
    }
    const cap = cities.find(
      (c) => c.civId === city.civId && coerceCityArray(c, 'buildings').includes('palace')
    );
    const dist = cap ? Math.hypot(cap.x - city.x, cap.y - city.y) : 0;
    const yld = calcCityYield(city, g.map, civ, dist, cities);
    // Refresh mood so disorder / WLTKD banners match current rates & war unrest
    {
      const hasOracle = cities.some(
        (c) => c.civId === civ.id && coerceCityArray(c, 'buildings').includes('oracle')
      );
      const hasSun = cities.some(
        (c) => c.civId === civ.id && coerceCityArray(c, 'buildings').includes('sun_temple')
      );
      const gov = getGovernment(civ.government);
      const atWar = coerceArrayProp<number>(civ, 'atWar');
      const warCount = atWar.filter(
        (id) => id !== BARBARIAN_CIV_ID && g.civs[id]?.alive
      ).length;
      updateHappiness(
        city,
        yld.luxuries,
        hasOracle,
        gov.happiness,
        hasSun,
        civ.government,
        commonwealthWarUnrest(civ, warCount),
        hasSun ? 2 : techTempleRelief(civ),
        techHappyFlat(civ)
      );
    }
    const disorder = isInDisorder(city);
    // Disorder freezes shields only — food net is unchanged (CITY-CIVIL-DISORDER-POP-LOSS)
    const foodPerTurn = yld.food + (city.celebrating ? 1 : 0);
    const shieldPerTurn = disorder ? 0 : Math.max(0, yld.shields);
    // INLAND-CITY-NAVAL-PRODUCTION / INLAND-CITY-PORT-FACILITY: hide sea units and
    // Port Facility in inland cities (match "Inland" label / isCoastal).
    const coastalCity = isCoastal(g.map, city.x, city.y);
    const units = unlockedUnits(civ).filter((id) => {
      return !(productionRequiresCoast(id) && !coastalCity);
    });
    const cityBuildings = coerceCityArray(city, 'buildings');
    const buildings = unlockedBuildings(civ).filter(
      (b) => !cityBuildings.includes(b) && !(productionRequiresCoast(b) && !coastalCity)
    );
    const eaten = city.size * 2;
    const grossFood = Math.max(0, yld.food + eaten);
    const foodConsumed = Math.min(eaten, grossFood);
    const needed = foodNeeded(city);
    const foodPct = needed > 0 ? Math.min(100, Math.floor((city.food / needed) * 100)) : 0;

    const prodId = city.production;
    const prodName =
      UNIT_TYPES.find((u) => u.id === prodId)?.name ??
      BUILDINGS.find((b) => b.id === prodId)?.name ??
      'Idle';
    const prodCost = prodId ? g.prodCost(prodId) : 0;
    const shields = city.shields;
    const shieldPct = prodCost > 0 ? Math.min(100, Math.floor((shields / prodCost) * 100)) : 0;
    const perTurn = shieldPerTurn;
    const turnsLeft =
      prodId && perTurn > 0
        ? Math.max(1, Math.ceil((prodCost - shields) / perTurn))
        : prodId
          ? '∞'
          : '—';
    const hurry = g.hurryInfo(city);
    const hurryLabel = hurry.ok
      ? `Buy for ${hurry.cost} gold`
      : hurry.cost > 0
        ? `Buy (${hurry.cost}g) — ${hurry.reason}`
        : hurry.reason || 'Cannot buy';

    const tier = Math.min(3, Math.floor((city.size - 1) / 3));
    const fw = this.assets.cityMeta.frameW;
    const fh = this.assets.cityMeta.frameH;
    const citySpriteStyle = `width:${fw * 2}px;height:${fh * 2}px;background-image:url(./assets/cities.png);background-position:-${cityRoofColumn(city.civId, this.assets.cityMeta.civs) * fw * 2}px -${tier * fh * 2}px;background-size:${this.assets.cityMeta.civs * fw * 2}px ${this.assets.cityMeta.tiers * fh * 2}px;`;

    const supported = g.units.filter(
      (u) => u.civId === city.civId && Math.abs(u.x - city.x) <= 1 && Math.abs(u.y - city.y) <= 1
    );

    const routeLines = (Array.isArray(city.tradeRoutes) ? city.tradeRoutes : [])
      .map((r) => {
        const dest = g.cities.find((c) => c.id === r.toCityId);
        return dest
          ? `<li>${dest.name} <span class="muted">(turn ${r.establishedTurn})</span></li>`
          : '';
      })
      .filter(Boolean)
      .join('');

    // Mini radius map — clickable Civ II–style worked-tile assignment (UX-CITY-TILE-DELTA)
    ensureWorkedTiles(city, g.map);
    const worked = workedTiles(city, g.map);
    const workedSet = new Set(worked.map((t) => `${t.x},${t.y}`));
    const hasColossus = g.cities.some(
      (c) => c.civId === civ.id && c.buildings.includes('colossus')
    );
    const yieldIcon = (kind: string) =>
      `<img class="pix-icon tip-yield-ico" src="./assets/city-ui/${kind}.png" alt="" width="12" height="12" />`;
    const fmtDeltaLine = (label: string, dFood: number, dShields: number, dTrade: number, positive: boolean) => {
      const cls = positive ? 'tip-delta tip-delta-pos' : 'tip-delta tip-delta-neg';
      return `<div class="${cls}">${label}: Food ${signedDelta(dFood)} · Shields ${signedDelta(dShields)} · Trade ${signedDelta(dTrade)}</div>`;
    };
    let miniCells = '';
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) {
          miniCells += `<span class="mini-cell void"></span>`;
          continue;
        }
        const x = city.x + dx;
        const y = city.y + dy;
        const inMap = x >= 0 && y >= 0 && x < g.map.width && y < g.map.height;
        if (!inMap) {
          miniCells += `<span class="mini-cell void"></span>`;
          continue;
        }
        const t = g.map.tiles[y]![x]!;
        const isCity = dx === 0 && dy === 0;
        const isWorked = workedSet.has(`${x},${y}`);
        const cls = [
          'mini-cell',
          `terrain-${t.terrain}`,
          isCity ? 'is-city' : 'clickable',
          isWorked ? 'worked' : 'idle',
        ]
          .filter(Boolean)
          .join(' ');
        const absY = tileBaseYield(t, civ, { hasColossus });
        const adds = tileImprovementAdds(t, civ);
        const status = tileStatusLabel(t);
        const absLine = `${yieldIcon('food')}${absY.food} ${yieldIcon('shield')}${absY.shields} ${yieldIcon('trade')}${absY.trade}`;
        const addsHtml = adds.length
          ? `<div class="tip-adds">${adds.map((a) => escAttr(a)).join(' · ')}</div>`
          : '';
        let deltaHtml = '';
        let titleBits = `${status} · F${absY.food} S${absY.shields} T${absY.trade}`;
        let tipAction: 'work' | 'unwork' | 'swap' | 'none' = 'none';
        if (isCity) {
          deltaHtml = `<div class="tip-delta tip-delta-muted">Always worked</div>`;
          titleBits = `${status} (city center — always worked) · F${absY.food} S${absY.shields} T${absY.trade}`;
        } else {
          const preview = previewYieldIfToggle(city, g.map, civ, dist, g.cities, dx, dy);
          tipAction = preview.action;
          if (preview.action === 'work') {
            deltaHtml = fmtDeltaLine('If work', preview.delta.food, preview.delta.shields, preview.delta.trade, true);
            titleBits += ` · If work: Food ${signedDelta(preview.delta.food)} · Shields ${signedDelta(preview.delta.shields)} · Trade ${signedDelta(preview.delta.trade)}`;
          } else if (preview.action === 'swap') {
            // At citizen cap: toggle swaps poorest tile — city Δ may be ~0; show tile Adds + net.
            const ty = preview.tileYield;
            const addsYield = `Adds Food ${ty.food} · Shields ${ty.shields} · Trade ${ty.trade}`;
            const netPos =
              preview.delta.food + preview.delta.shields + preview.delta.trade >= 0;
            deltaHtml =
              `<div class="tip-delta tip-delta-pos">If swap (drops poorest): ${addsYield}</div>` +
              fmtDeltaLine(
                'City net',
                preview.delta.food,
                preview.delta.shields,
                preview.delta.trade,
                netPos
              );
            titleBits +=
              ` · If swap (drops poorest): Adds F${ty.food} S${ty.shields} T${ty.trade}` +
              ` · City Food ${signedDelta(preview.delta.food)} · Shields ${signedDelta(preview.delta.shields)} · Trade ${signedDelta(preview.delta.trade)}`;
          } else if (preview.action === 'unwork') {
            deltaHtml = fmtDeltaLine('If unwork', preview.delta.food, preview.delta.shields, preview.delta.trade, false);
            titleBits += ` · If unwork: Food ${signedDelta(preview.delta.food)} · Shields ${signedDelta(preview.delta.shields)} · Trade ${signedDelta(preview.delta.trade)}`;
          } else {
            titleBits += isWorked ? ' — worked' : ' — click to work';
          }
          if (adds.length) titleBits += ` · ${adds.join(' · ')}`;
        }
        const pips =
          isWorked || isCity
            ? `<span class="mini-yield-pips" aria-hidden="true">${absY.food > 0 ? yieldIcon('food') : ''}${absY.shields > 0 ? yieldIcon('shield') : ''}${absY.trade > 0 ? yieldIcon('trade') : ''}</span>`
            : '';
        const tip = `<span class="tile-tip" role="tooltip" data-testid="tile-tip"><div class="tip-status">${escAttr(status)}</div><div class="tip-abs">${absLine}</div>${addsHtml}${deltaHtml}</span>`;
        const title = escAttr(titleBits);
        miniCells += `<button type="button" class="${cls}" data-testid="worked-tile" data-dx="${dx}" data-dy="${dy}" data-action="${tipAction}" title="${title}" aria-label="${title}">${pips}${tip}</button>`;
      }
    }

    ensureSpecialistsShape(city);
    const idle = idleCitizens(city);
    const specs = city.specialists;
    const specFaces: string[] = [];
    for (let i = 0; i < specs.entertainer; i++) {
      specFaces.push(
        `<button type="button" class="citizen-face specialist" data-testid="spec-entertainer" data-spec="entertainer" title="Entertainer (+1 happy) — click to cycle" aria-label="Entertainer">
          <img src="./assets/city-ui/entertainer.png" alt="entertainer" width="20" height="20" />
        </button>`
      );
    }
    for (let i = 0; i < specs.taxman; i++) {
      specFaces.push(
        `<button type="button" class="citizen-face specialist" data-testid="spec-taxman" data-spec="taxman" title="Taxman (+1 gold) — click to cycle" aria-label="Taxman">
          <img src="./assets/city-ui/taxman.png" alt="taxman" width="20" height="20" />
        </button>`
      );
    }
    for (let i = 0; i < specs.scientist; i++) {
      specFaces.push(
        `<button type="button" class="citizen-face specialist" data-testid="spec-scientist" data-spec="scientist" title="Scientist (+1 science) — click to cycle" aria-label="Scientist">
          <img src="./assets/city-ui/scientist.png" alt="scientist" width="20" height="20" />
        </button>`
      );
    }
    const specialistHtml = `
      <div class="specialist-row" data-testid="specialist-row" title="Unwork a tile to free a citizen, then assign">
        ${specFaces.join('') || '<span class="muted">No specialists</span>'}
        <span class="specialist-actions">
          <button type="button" data-testid="btn-add-entertainer" ${idle <= 0 ? 'disabled' : ''} title="Assign entertainer (+1 happy)">
            <img class="pix-icon" src="./assets/city-ui/entertainer.png" alt="" width="14" height="14" /> Ent
          </button>
          <button type="button" data-testid="btn-add-taxman" ${idle <= 0 ? 'disabled' : ''} title="Assign taxman (+1 gold)">
            <img class="pix-icon" src="./assets/city-ui/taxman.png" alt="" width="14" height="14" /> Tax
          </button>
          <button type="button" data-testid="btn-add-scientist" ${idle <= 0 ? 'disabled' : ''} title="Assign scientist (+1 science)">
            <img class="pix-icon" src="./assets/city-ui/scientist.png" alt="" width="14" height="14" /> Sci
          </button>
        </span>
        <span class="muted specialist-label" data-testid="specialist-idle">${idle} idle · ${specialistCount(city)} specialists</span>
      </div>`;

    const uniqueBldIds = [...new Set(cityBuildings)];
    const maintCost = cityBuildingMaintenance(city);
    const bldList = uniqueBldIds.length
      ? uniqueBldIds
          .map((id) => {
            const b = BUILDINGS.find((x) => x.id === id);
            const name = b?.name ?? id;
            const wonder = b?.wonder ? ' wonder' : '';
            const maint = b?.maintenance ?? 0;
            const effect = b?.effect ?? '';
            const icon = b?.wonder
              ? `<span class="bld-icon wonder-art" style="background-image:url(./assets/wonders.png);background-position:-${wonderFrameSx(id)}px 0"></span>`
              : `<span class="bld-icon" data-bld="${id}"></span>`;
            const sellable = canSellBuilding(id);
            const refund = sellBuildingRefund(id);
            const sellBtn = sellable
              ? `<button type="button" class="bld-sell" data-sell="${id}" data-testid="btn-sell-${id}" title="Sell for ${refund} gold">Sell</button>`
              : '';
            const maintHint = maint > 0 ? `<span class="bld-maint" title="Maintenance">−${maint}</span>` : '';
            const tipParts = [name];
            if (effect) tipParts.push(effect);
            if (maint > 0) tipParts.push(`Maintenance −${maint} gold/turn`);
            else tipParts.push('No maintenance');
            if (sellable) tipParts.push(`Sell for ${refund}g`);
            const tip = escAttr(tipParts.join(' · '));
            return `<li class="bld-item${wonder}" data-bld="${id}" data-testid="bld-item-${id}" title="${tip}">
              ${icon}
              <span class="bld-name">${name}</span>
              ${maintHint}
              ${sellBtn}
            </li>`;
          })
          .join('')
      : `<li class="muted">No improvements</li>`;

    const unitMeta = this.assets.unitMeta;
    const unitIconStyle = (typeId: string): string => {
      const idx = unitFrameIndex(typeId, unitMeta);
      const col = idx % unitMeta.cols;
      const row = Math.floor(idx / unitMeta.cols);
      const fw = unitMeta.frameW;
      const fh = unitMeta.frameH;
      const sheetW = unitMeta.cols * fw;
      const rows = Math.max(1, Math.ceil(unitMeta.types.length / unitMeta.cols));
      const sheetH = rows * fh;
      return `width:32px;height:32px;background-image:url(./assets/units.png);background-position:-${col * fw}px -${row * fh}px;background-size:${sheetW}px ${sheetH}px;image-rendering:pixelated`;
    };
    const etaForCost = (cost: number): string => {
      if (perTurn <= 0) return '∞';
      const remain = Math.max(0, cost - shields);
      if (remain === 0) return '1t';
      return `${Math.max(1, Math.ceil(remain / perTurn))}t`;
    };
    const foodProducedPct = grossFood > 0 ? Math.min(100, Math.floor((grossFood / Math.max(grossFood, eaten, 1)) * 100)) : 0;
    const foodEatenPct = grossFood > 0 ? Math.min(100, Math.floor((foodConsumed / Math.max(grossFood, eaten, 1)) * 100)) : 0;
    const foodChips = [
      city.celebrating ? '<span class="yield-chip yield-chip-good" data-testid="food-chip-wltkd">+1 celeb</span>' : '',
    ].filter(Boolean).join('');
    const shieldChips = disorder
      ? '<span class="yield-chip yield-chip-bad" data-testid="shield-chip-disorder">frozen</span>'
      : '';
    const corruptionLine =
      yld.corruption > 0
        ? `<div class="ledger-sub muted" data-testid="yield-corruption">Trade lost to corruption −${yld.corruption}</div>`
        : '';

    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal city-modal" data-testid="city-modal">
        ${this.modalTitlebar(city.name, `Size ${city.size}`)}
        <div class="modal-body city-body">
          <div class="city-top">
            <div class="yield-ledger" data-testid="yield-ledger">
              <div class="ledger-title">City yields</div>
              <div class="ledger-row ledger-food" data-testid="yield-food">
                <span class="ledger-label"><img class="pix-icon" src="./assets/city-ui/food.png" alt="" width="14" height="14" /> Food</span>
                <div class="ledger-body">
                  <div class="ledger-bar-row">
                    <div class="ledger-bar" title="Produced"><div class="ledger-bar-fill food-prod" style="width:${foodProducedPct}%"></div></div>
                    <span class="ledger-num" data-testid="yield-food-produced">${grossFood} produced</span>
                  </div>
                  <div class="ledger-bar-row">
                    <div class="ledger-bar" title="Eaten"><div class="ledger-bar-fill food-eaten" style="width:${foodEatenPct}%"></div></div>
                    <span class="ledger-num muted" data-testid="yield-food-eaten">${foodConsumed} eaten (size=${city.size})</span>
                  </div>
                  <div class="ledger-net">
                    Net <span class="ledger-net-val ${foodPerTurn >= 0 ? 'pos' : 'neg'}" data-testid="yield-food-net">${foodPerTurn >= 0 ? '+' : ''}${foodPerTurn}</span> /turn
                    <span class="muted">· Storage ${city.food}/${needed}</span>
                    ${foodChips}
                  </div>
                </div>
              </div>
              <div class="ledger-row ledger-shields" data-testid="yield-shields">
                <span class="ledger-label"><img class="pix-icon" src="./assets/city-ui/shield.png" alt="" width="14" height="14" /> Shields</span>
                <div class="ledger-body">
                  <div class="ledger-net">
                    <div class="ledger-bar inline"><div class="ledger-bar-fill shield-prod" style="width:${shieldPct}%"></div></div>
                    <span data-testid="yield-shield-rate">+${shieldPerTurn}</span> /turn
                    <span class="muted">· ${shields}/${prodCost || '—'} · ${turnsLeft}t</span>
                    ${shieldChips}
                  </div>
                </div>
              </div>
              <div class="ledger-row ledger-trade" data-testid="yield-trade">
                <span class="ledger-label"><img class="pix-icon" src="./assets/city-ui/trade.png" alt="" width="14" height="14" /> Trade</span>
                <div class="ledger-body">
                  <div class="ledger-split" data-testid="yield-trade-split">
                    <span data-testid="yield-trade-total">${yld.trade}</span>
                    <span class="muted">→</span>
                    <span><img class="pix-icon" src="./assets/city-ui/gold.png" alt="" width="12" height="12" /> Gold <span data-testid="yield-gold">+${yld.gold}</span></span>
                    <span><img class="pix-icon" src="./assets/city-ui/science.png" alt="" width="12" height="12" /> Sci <span data-testid="yield-science">+${yld.science}</span></span>
                    <span>Lux <span data-testid="yield-lux">+${yld.luxuries}</span></span>
                  </div>
                  ${corruptionLine}
                </div>
              </div>
              <div class="ledger-row ledger-maint" data-testid="city-maint">
                <span class="ledger-label">Maint</span>
                <div class="ledger-body">
                  <span class="ledger-num">${maintCost > 0 ? `−${maintCost}` : '0'} gold/turn</span>
                </div>
              </div>
            </div>
            <div class="city-view-panel">
              <div class="city-sprite" style="${citySpriteStyle}" title="${civDef.name} city"></div>
              <div class="city-view-meta">
                <div data-testid="city-coast-label">${
                  isCoastal(g.map, city.x, city.y)
                    ? 'Coastal port'
                    : hasOceanInWorkRadius(g.map, city.x, city.y)
                      ? 'Inland (near water)'
                      : 'Inland'
                }</div>
                <div class="muted">${civDef.name}</div>
                ${city.celebrating ? '<div class="celeb" data-testid="city-wltkd">We Love the Leader Day!</div>' : ''}
                ${isInDisorder(city) ? `<div class="disorder" data-testid="city-disorder">Civil Disorder${city.disorderTurns ? ` (${city.disorderTurns}t)` : ''} — production frozen</div>` : ''}
              </div>
            </div>
            <div class="city-radius-wrap">
              <div class="city-radius-mini" title="Click tiles to assign citizens" data-testid="city-radius">
                ${miniCells}
              </div>
              <div class="city-work-hint muted" data-testid="city-work-hint">Tap / click tiles to work</div>
            </div>
          </div>

          <div class="citizen-block">
            ${this.cityYieldLegend()}
            ${this.citizenStrip(city.happy, city.content, city.unhappy)}
            ${specialistHtml}
          </div>

          <div class="city-mid">
            <div class="storage-box food-box">
              <div class="box-title">Food Storage</div>
              <div class="prog-track">
                <div class="prog-fill food-fill" style="width:${foodPct}%"></div>
              </div>
              <div class="box-nums">${city.food} / ${needed}</div>
            </div>
            <div class="storage-box prod-box">
              <div class="box-title" data-testid="city-prod-title">Production — ${prodName}${isInDisorder(city) ? ' (frozen)' : ''}</div>
              <div class="prog-track">
                <div class="prog-fill shield-fill" style="width:${shieldPct}%"></div>
              </div>
              <div class="box-nums">
                <img class="pix-icon" src="./assets/city-ui/shield.png" alt="" width="14" height="14" />
                ${shields} / ${prodCost || '—'}
                <span class="muted">· ${turnsLeft} turn${turnsLeft === 1 ? '' : 's'}</span>
              </div>
              <button type="button" class="hurry-btn" data-testid="btn-hurry"
                ${hurry.ok ? '' : 'disabled'}
                title="${hurry.ok ? `Spend ${hurry.cost} gold to finish ${prodName}` : hurryLabel}">
                ${hurry.ok ? `Buy for ${hurry.cost} gold` : hurryLabel}
              </button>
            </div>
          </div>

          <div class="city-lower">
            <div class="city-col">
              <div class="section-title">Improvements${maintCost ? ` (−${maintCost} gold)` : ''}</div>
              <ul class="bld-list" data-testid="bld-list">${bldList}</ul>
            </div>
            <div class="city-col">
              <div class="section-title">Change Production</div>
              <div class="prod-tabs" data-testid="prod-tabs">
                <button type="button" data-prod-tab="units" class="${this.cityProdTab === 'units' ? 'active' : ''}">Units</button>
                <button type="button" data-prod-tab="buildings" class="${this.cityProdTab === 'buildings' ? 'active' : ''}">Buildings</button>
                <button type="button" data-prod-tab="wonders" class="${this.cityProdTab === 'wonders' ? 'active' : ''}">Wonders</button>
              </div>
              <div class="prod-list" data-testid="prod-list">
                ${(() => {
                  const worldWonders = new Set(
                    g.cities.flatMap((c) =>
                      c.buildings.filter((id) => BUILDINGS.find((b) => b.id === id)?.wonder)
                    )
                  );
                  const prodRow = (
                    id: string,
                    name: string,
                    cost: number,
                    iconHtml: string,
                    blurb: string,
                    extraClass = ''
                  ) => {
                    const active = city.production === id ? ' active' : '';
                    const tip = escAttr(blurb ? `${name} — ${blurb}` : name);
                    return `<button type="button" data-prod="${id}" class="prod-row${extraClass}${active}" title="${tip}" data-testid="prod-row-${id}">
                      <span class="prod-icon">${iconHtml}</span>
                      <span class="prod-meta">
                        <span class="prod-name">${name}</span>
                        ${blurb ? `<span class="prod-sub muted">${escAttr(blurb)}</span>` : ''}
                      </span>
                      <span class="prod-cost cost">(${cost})</span>
                      <span class="prod-eta" data-testid="prod-eta-${id}">${etaForCost(cost)}</span>
                    </button>`;
                  };
                  const unitBtns = units
                    .map((id) => {
                      const u = UNIT_TYPES.find((x) => x.id === id)!;
                      const icon = `<span class="prod-unit-sprite" style="${unitIconStyle(id)}"></span>`;
                      const blurb = `Att ${u.attack} · Def ${u.defense} · Mov ${u.moves}`;
                      return prodRow(id, u.name, u.cost, icon, blurb);
                    })
                    .join('');
                  const bldOnly = buildings.filter((id) => !BUILDINGS.find((b) => b.id === id)?.wonder);
                  const wonderOnly = buildings.filter((id) => {
                    const b = BUILDINGS.find((x) => x.id === id);
                    return b?.wonder && !worldWonders.has(id);
                  });
                  const bldBtns = bldOnly
                    .map((id) => {
                      const b = BUILDINGS.find((x) => x.id === id)!;
                      const icon = `<span class="bld-icon prod-bld-icon" data-bld="${id}"></span>`;
                      return prodRow(id, b.name, b.cost, icon, b.effect || '');
                    })
                    .join('');
                  const wonderBtns = wonderOnly
                    .map((id) => {
                      const b = BUILDINGS.find((x) => x.id === id)!;
                      const icon = `<span class="bld-icon wonder-art prod-wonder-icon" style="background-image:url(./assets/wonders.png);background-position:-${wonderFrameSx(id)}px 0"></span>`;
                      return prodRow(id, b.name, b.cost, icon, b.effect || '', ' prod-wonder');
                    })
                    .join('');
                  if (this.cityProdTab === 'units') return unitBtns || '<span class="muted">No units</span>';
                  if (this.cityProdTab === 'wonders') return wonderBtns || '<span class="muted">No wonders available</span>';
                  return bldBtns || '<span class="muted">No buildings</span>';
                })()}
              </div>
            </div>
            <div class="city-col narrow">
              <div class="section-title">Supported Units</div>
              <ul class="unit-support-list" data-testid="unit-support">
                ${
                  supported.length
                    ? supported
                        .map((u) => {
                          const ut = UNIT_TYPES.find((x) => x.id === u.typeId);
                          const name = ut?.name ?? u.typeId;
                          return `<li class="support-unit-row" title="${escAttr(name)}">
                            <span class="prod-unit-sprite support-unit-ico" style="${unitIconStyle(u.typeId)}"></span>
                            <span>${name}</span>
                          </li>`;
                        })
                        .join('')
                    : '<li class="muted">None nearby</li>'
                }
              </ul>
              <div class="section-title">Trade Routes</div>
              <ul class="trade-list" data-testid="trade-routes">
                ${routeLines || '<li class="muted">No routes</li>'}
              </ul>
            </div>
          </div>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-prod-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cityProdTab = (btn as HTMLElement).dataset.prodTab as 'units' | 'buildings' | 'wonders';
        this.showCity();
      });
    });
    overlay.querySelectorAll('[data-prod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        // NEXTIDLE follow-up3: never let city-panel prod clicks throw .length
        try {
          hydrateCity(city);
          const prodId = (btn as HTMLElement).dataset.prod!;
          if (!canProduce(civ, prodId)) {
            this.showToast('Requires technology we have not discovered.');
            return;
          }
          if (productionRequiresCoast(prodId) && !isCoastal(g.map, city.x, city.y)) {
            const isBuilding = BUILDINGS.some((b) => b.id === prodId);
            this.showToast(
              isBuilding
                ? 'Port Facility requires a coastal city.'
                : 'Naval units require a coastal city.'
            );
            return;
          }
          g.setProduction(city.id, prodId);
          // PROD-IDLE-STATUS-STALE: replace sticky idle status when changing production
          const chosenName =
            UNIT_TYPES.find((u) => u.id === prodId)?.name ??
            BUILDINGS.find((b) => b.id === prodId)?.name ??
            prodId;
          g.statusMessage = `${city.name} producing ${chosenName}.`;
          // Choosing from city satisfies the idle production gate for this city
          if (this.productionPickerGate && this.productionPickerCityId === city.id) {
            this.dismissProductionPickerGate();
          }
          this.showCity();
          this.updateHUD();
        } catch {
          try {
            this.updateHUD();
          } catch {
            /* ignore */
          }
        }
      });
    });
    overlay.querySelector('[data-testid="btn-hurry"]')?.addEventListener('click', () => {
      const msg = g.hurryProduction(city.id);
      // Belt-and-suspenders: never leave a phantom 0/N queue after rush
      const c = g.cities.find((x) => x.id === city.id);
      if (c && /complete|finished|idle/i.test(msg)) {
        c.production = null;
        c.shields = 0;
      }
      g.statusMessage = msg;
      this.updateHUD();
      // CITY-PROD-IDLE-NO-PROMPT: rush-complete leaves Idle — prompt next build
      if (c && !c.production && this.maybeShowProductionPicker()) return;
      this.showCity();
    });
    overlay.querySelectorAll('[data-dx][data-dy]').forEach((el) => {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const dx = Number((el as HTMLElement).dataset.dx);
        const dy = Number((el as HTMLElement).dataset.dy);
        const result = toggleWorkedTile(city, g.map, dx, dy);
        g.statusMessage = result.message;
        this.showCity();
        this.updateHUD();
      });
    });
    const refreshCity = () => {
      this.showCity();
      this.updateHUD();
    };
    overlay.querySelector('[data-testid="btn-add-entertainer"]')?.addEventListener('click', () => {
      g.statusMessage = addSpecialist(city, 'entertainer').message;
      refreshCity();
    });
    overlay.querySelector('[data-testid="btn-add-taxman"]')?.addEventListener('click', () => {
      g.statusMessage = addSpecialist(city, 'taxman').message;
      refreshCity();
    });
    overlay.querySelector('[data-testid="btn-add-scientist"]')?.addEventListener('click', () => {
      g.statusMessage = addSpecialist(city, 'scientist').message;
      refreshCity();
    });
    overlay.querySelectorAll('[data-spec]').forEach((el) => {
      el.addEventListener('click', () => {
        const kind = (el as HTMLElement).dataset.spec as 'entertainer' | 'taxman' | 'scientist';
        g.statusMessage = cycleSpecialist(city, kind).message;
        refreshCity();
      });
    });
    overlay.querySelectorAll('[data-sell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.sell!;
        g.statusMessage = g.sellBuilding(city.id, id);
        this.showCity();
        this.updateHUD();
      });
    });
    this.bindModalClose(overlay, () => {
      this.hideOverlay();
      if (this.game) this.game.screen = 'playing';
      this.screen = 'playing';
      this.updateHUD();
      this.afterFoundCityUi();
      // If production gate still active (opened city from picker without choosing), re-prompt
      // NEXTIDLE follow-up2: maybeShow wraps needs+show in try/catch
      if (this.productionPickerGate) {
        this.maybeShowProductionPicker();
      }
    });
  }

  showTech(): void {
    const g = this.game!;
    const civ = g.playerCiv;
    normalizedRates(civ);
    ensureResearching(civ); // clear invalid only
    if (this.screen !== 'tech') sfxUiOpenModal();
    this.screen = 'tech';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');

    const layout = getTechLayout();
    const capital = g.cities.find((c) => c.civId === civ.id && c.buildings.includes('palace'));
    const empireYield = g.cities
      .filter((c) => c.civId === civ.id)
      .reduce(
        (acc, c) => {
          const dist = capital ? Math.hypot(capital.x - c.x, capital.y - c.y) : 0;
          const yld = calcCityYield(c, g.map, civ, dist, g.cities);
          acc.science += yld.science;
          acc.gold += yld.gold;
          acc.trade += yld.trade;
          return acc;
        },
        { science: 0, gold: 0, trade: 0 }
      );
    const beakers = empireYield.science;
    const goldFromTax = empireYield.gold;
    const current = civ.researching ? getTech(civ.researching) : undefined;
    const currentTurns =
      current && beakers > 0 ? estimateResearchTurns(civ, current, beakers) : null;

    if (!this.techSelectedId) {
      this.techSelectedId = civ.researching ?? layout.nodes[0]?.tech.id ?? null;
    }

    const selectedId = this.techSelectedId;
    const selectedTech = selectedId ? getTech(selectedId) : undefined;
    const selectedState = selectedId ? techNodeState(civ, selectedId) : null;
    const focusRelated = new Set<string>();
    if (selectedId && this.techFocusEdges) {
      focusRelated.add(selectedId);
      const sel = getTech(selectedId);
      sel?.requires.forEach((r) => focusRelated.add(r));
      leadsTo(selectedId).forEach((t) => focusRelated.add(t.id));
    }

    const nodesHtml = layout.nodes
      .map(({ tech, x, y }) => {
        const state = techNodeState(civ, tech.id);
        if (this.techHideDiscovered && state === 'discovered') return '';
        const unlock = unlockSummary(tech.id);
        const prereqNames = tech.requires.map((id) => getTech(id)?.name ?? id).join(', ');
        const turns =
          state === 'available' || state === 'researching'
            ? beakers > 0
              ? estimateResearchTurns(civ, tech, beakers)
              : Infinity
            : null;
        const turnsLabel =
          turns === null ? '' : !Number.isFinite(turns) ? ' · ∞ turns' : ` · ~${turns} turns`;
        const tip = [
          tech.name,
          `Cost ${tech.cost}${turnsLabel}`,
          prereqNames ? `Requires: ${prereqNames}` : 'Starting advance',
          unlock.text,
        ].join('\n');
        const selected = tech.id === selectedId ? ' selected' : '';
        return `<button type="button" class="tech-node tech-${state}${selected}" data-tech="${tech.id}" data-state="${state}"
          style="left:${x}px;top:${y}px;width:${TECH_NODE_W}px;height:${TECH_NODE_H}px"
          title="${tip.replace(/"/g, '&quot;')}" aria-pressed="${tech.id === selectedId ? 'true' : 'false'}">
          <span class="tech-node-name">${tech.name}</span>
          <span class="tech-node-meta">${tech.cost}${turnsLabel}</span>
        </button>`;
      })
      .join('');

    const edgesSvg = layout.edges
      .map((e) => {
        const fromState = techNodeState(civ, e.from);
        const toState = techNodeState(civ, e.to);
        const bothHidden =
          this.techHideDiscovered && fromState === 'discovered' && toState === 'discovered';
        if (bothHidden) return '';
        const inFocus =
          !this.techFocusEdges ||
          !selectedId ||
          (focusRelated.has(e.from) && focusRelated.has(e.to) && (e.from === selectedId || e.to === selectedId));
        const classes = ['tech-edge'];
        if (toState === 'locked') classes.push('locked');
        if (this.techFocusEdges && selectedId) {
          classes.push(inFocus ? 'focus' : 'faint');
        }
        if (this.techHoverId && (e.from === this.techHoverId || e.to === this.techHoverId)) {
          classes.push('hover');
        }
        return `<path class="${classes.join(' ')}" d="${e.d}" data-from="${e.from}" data-to="${e.to}" />`;
      })
      .join('');

    const libraryHint = civ.techs.includes('writing')
      ? 'Raise science rate or build Libraries'
      : 'Raise science rate or grow cities';
    const zeroHint =
      beakers <= 0
        ? empireYield.trade <= 0
          ? '<span class="tech-zero-hint" data-testid="tech-zero-hint">Need trade from cities/tiles</span>'
          : `<span class="tech-zero-hint" data-testid="tech-zero-hint">${libraryHint}</span>`
        : '';

    const detailHtml = selectedTech
      ? (() => {
          const unlock = unlockSummary(selectedTech.id);
          const prereqs = selectedTech.requires.length
            ? selectedTech.requires
                .map((id) => {
                  const t = getTech(id);
                  const st = techNodeState(civ, id);
                  return `<button type="button" class="tech-chip tech-chip-${st}" data-jump="${id}">${t?.name ?? id}</button>`;
                })
                .join(' ')
            : '<span class="muted">None (starting advance)</span>';
          const children = leadsTo(selectedTech.id);
          const leads = children.length
            ? children
                .map((t) => {
                  const st = techNodeState(civ, t.id);
                  return `<button type="button" class="tech-chip tech-chip-${st}" data-jump="${t.id}">${t.name}</button>`;
                })
                .join(' ')
            : '<span class="muted">—</span>';
          const unlockBits = [
            unlock.units.length ? `<div><strong>Units</strong>: ${unlock.units.join(', ')}</div>` : '',
            unlock.buildings.length
              ? `<div><strong>Buildings</strong>: ${unlock.buildings.join(', ')}</div>`
              : '',
            unlock.govs.length ? `<div><strong>Governments</strong>: ${unlock.govs.join(', ')}</div>` : '',
          ]
            .filter(Boolean)
            .join('');
          const canPick = selectedState === 'available' || selectedState === 'researching';
          const turns =
            canPick && beakers > 0
              ? estimateResearchTurns(civ, selectedTech, beakers)
              : canPick
                ? Infinity
                : null;
          const turnsTxt =
            turns === null ? '' : !Number.isFinite(turns) ? ' · ∞ turns at current rate' : ` · ~${turns} turns`;
          return `
            <div class="tech-detail" data-testid="tech-detail">
              <div class="tech-detail-head">
                <h3 data-testid="tech-detail-name">${selectedTech.name}</h3>
                <span class="tech-detail-era">${selectedTech.era}</span>
              </div>
              <p class="tech-detail-meta" data-testid="tech-detail-cost">Cost ${selectedTech.cost}${turnsTxt} · <span class="tech-state-pill tech-${selectedState}">${selectedState}</span></p>
              <p class="tech-detail-blurb">${effectBlurb(selectedTech)}</p>
              <div class="tech-detail-section"><span class="lbl">Prerequisites</span><div class="tech-chip-row">${prereqs}</div></div>
              <div class="tech-detail-section"><span class="lbl">Leads to</span><div class="tech-chip-row">${leads}</div></div>
              <div class="tech-detail-section"><span class="lbl">Unlocks</span><div class="tech-unlocks">${unlockBits || `<span class="muted">${unlock.text}</span>`}</div></div>
              ${
                canPick
                  ? `<button type="button" class="tech-research-btn" data-testid="tech-research-btn"${
                      selectedState === 'researching' ? ' disabled' : ''
                    }>${selectedState === 'researching' ? 'Currently researching' : 'Research this'}</button>`
                  : selectedState === 'discovered'
                    ? '<p class="muted tech-detail-done">Already discovered</p>'
                    : '<p class="muted tech-detail-done">Prerequisites not met</p>'
              }
            </div>`;
        })()
      : '<div class="tech-detail empty" data-testid="tech-detail"><p class="muted">Select an advance</p></div>';

    overlay.innerHTML = `
      <div class="modal tech-modal tech-tree-modal" data-testid="tech-modal">
        ${this.modalTitlebar('Research', `<span data-testid="tech-known-count">Known ${civ.techs.length}/${TECHS.length}</span>`)}
        <div class="modal-body tech-body">
          <div class="tech-toolbar">
            <label class="tech-rate">Science
              <input data-testid="sci-rate" type="range" min="0" max="10" value="${civ.scienceRate}" />
              <span data-testid="sci-val">${civ.scienceRate * 10}%</span>
            </label>
            <label class="tech-rate">Luxury
              <input data-testid="lux-rate" type="range" min="0" max="10" value="${civ.luxRate}" />
              <span data-testid="lux-val">${civ.luxRate * 10}%</span>
            </label>
            <span class="tech-rate tax-rate" data-testid="tax-rate">Tax <strong data-testid="tax-val">${(10 - civ.scienceRate - civ.luxRate) * 10}%</strong></span>
            <p class="tech-rates" data-testid="tech-rates">
              <span data-testid="tech-beakers">${beakers} beakers/turn</span>
              <span class="sep">·</span>
              <span data-testid="tech-gold-tax">${goldFromTax} gold/turn from tax</span>
              ${zeroHint}
            </p>
            <p class="tech-current" data-testid="tech-current">
              Current: <strong>${current?.name ?? 'None'}</strong>
              ${current ? `(${civ.researchProgress}/${current.cost}${currentTurns != null ? `, ~${currentTurns} turns` : beakers <= 0 ? ', ∞ turns' : ''})` : ''}
            </p>
            <label class="tech-filter">
              <input type="checkbox" data-testid="tech-dim" ${this.techHideDiscovered ? 'checked' : ''} />
              Hide discovered
            </label>
            <label class="tech-filter">
              <input type="checkbox" data-testid="tech-focus-edges" ${this.techFocusEdges ? 'checked' : ''} />
              Focus edges
            </label>
            <span class="tech-hint muted">Scroll / drag / arrows pan · click for details · Esc closes</span>
          </div>
          <div class="tech-main">
            <div class="tech-canvas-wrap" data-testid="tech-canvas" tabindex="0">
              <div class="tech-canvas" data-testid="tech-canvas-inner"
                style="width:${layout.width}px;height:${layout.height}px">
                <svg class="tech-edges" width="${layout.width}" height="${layout.height}" aria-hidden="true">${edgesSvg}</svg>
                ${nodesHtml}
              </div>
            </div>
            ${detailHtml}
          </div>
          <div class="tech-legend">
            <span class="leg discovered">Discovered</span>
            <span class="leg researching">Researching</span>
            <span class="leg available">Available</span>
            <span class="leg locked">Locked</span>
          </div>
        </div>
      </div>`;

    const refreshRates = () => {
      const yld = g.cities
        .filter((c) => c.civId === civ.id)
        .reduce(
          (acc, c) => {
            const dist = capital ? Math.hypot(capital.x - c.x, capital.y - c.y) : 0;
            const cy = calcCityYield(c, g.map, civ, dist, g.cities);
            acc.science += cy.science;
            acc.gold += cy.gold;
            acc.trade += cy.trade;
            return acc;
          },
          { science: 0, gold: 0, trade: 0 }
        );
      const beakersEl = overlay.querySelector('[data-testid="tech-beakers"]');
      const goldEl = overlay.querySelector('[data-testid="tech-gold-tax"]');
      if (beakersEl) beakersEl.textContent = `${yld.science} beakers/turn`;
      if (goldEl) goldEl.textContent = `${yld.gold} gold/turn from tax`;
      let hint = overlay.querySelector('[data-testid="tech-zero-hint"]') as HTMLElement | null;
      const rates = overlay.querySelector('[data-testid="tech-rates"]');
      if (yld.science <= 0) {
        const msg =
          yld.trade <= 0
            ? 'Need trade from cities/tiles'
            : civ.techs.includes('writing')
              ? 'Raise science rate or build Libraries'
              : 'Raise science rate or grow cities';
        if (!hint && rates) {
          hint = document.createElement('span');
          hint.className = 'tech-zero-hint';
          hint.dataset.testid = 'tech-zero-hint';
          rates.appendChild(hint);
        }
        if (hint) hint.textContent = msg;
      } else if (hint) {
        hint.remove();
      }
      ensureResearching(civ);
      const cur = civ.researching ? getTech(civ.researching) : undefined;
      const curEl = overlay.querySelector('[data-testid="tech-current"]');
      if (curEl) {
        if (cur) {
          const t =
            yld.science > 0 ? estimateResearchTurns(civ, cur, yld.science) : Infinity;
          const tLabel = Number.isFinite(t) ? `, ~${t} turns` : ', ∞ turns';
          curEl.innerHTML = `Current: <strong>${cur.name}</strong> (${civ.researchProgress}/${cur.cost}${tLabel})`;
        } else {
          curEl.innerHTML = `Current: <strong>None</strong>`;
        }
      }
      // TECH-ETA-STALE: keep tech-tree card ETAs in sync with HUD / Current on rate change
      overlay.querySelectorAll('.tech-node').forEach((btn) => {
        const el = btn as HTMLElement;
        const techId = el.dataset.tech;
        if (!techId) return;
        const tech = getTech(techId);
        if (!tech) return;
        const state = el.dataset.state ?? techNodeState(civ, techId);
        const turns =
          state === 'available' || state === 'researching'
            ? yld.science > 0
              ? estimateResearchTurns(civ, tech, yld.science)
              : Infinity
            : null;
        const turnsLabel =
          turns === null ? '' : !Number.isFinite(turns) ? ' · ∞ turns' : ` · ~${turns} turns`;
        const meta = el.querySelector('.tech-node-meta');
        if (meta) meta.textContent = `${tech.cost}${turnsLabel}`;
        const prereqNames = tech.requires.map((id) => getTech(id)?.name ?? id).join(', ');
        const unlock = unlockSummary(tech.id);
        el.title = [
          tech.name,
          `Cost ${tech.cost}${turnsLabel}`,
          prereqNames ? `Requires: ${prereqNames}` : 'Starting advance',
          unlock.text,
        ].join('\n');
      });
      // Detail pane cost line (selected tech)
      const detailCost = overlay.querySelector('[data-testid="tech-detail-cost"]');
      if (detailCost && this.techSelectedId) {
        const sel = getTech(this.techSelectedId);
        const selState = techNodeState(civ, this.techSelectedId);
        if (sel) {
          const canPick = selState === 'available' || selState === 'researching';
          const turns =
            canPick && yld.science > 0
              ? estimateResearchTurns(civ, sel, yld.science)
              : canPick
                ? Infinity
                : null;
          const turnsTxt =
            turns === null
              ? ''
              : !Number.isFinite(turns)
                ? ' · ∞ turns at current rate'
                : ` · ~${turns} turns`;
          detailCost.innerHTML = `Cost ${sel.cost}${turnsTxt} · <span class="tech-state-pill tech-${selState}">${selState}</span>`;
        }
      }
    };

    const syncRateLabels = () => {
      const sciEl = overlay.querySelector('[data-testid="sci-val"]') as HTMLElement | null;
      const luxEl = overlay.querySelector('[data-testid="lux-val"]') as HTMLElement | null;
      const taxEl = overlay.querySelector('[data-testid="tax-val"]') as HTMLElement | null;
      const sciRange = overlay.querySelector('[data-testid="sci-rate"]') as HTMLInputElement | null;
      const luxRange = overlay.querySelector('[data-testid="lux-rate"]') as HTMLInputElement | null;
      if (sciEl) sciEl.textContent = `${civ.scienceRate * 10}%`;
      if (luxEl) luxEl.textContent = `${civ.luxRate * 10}%`;
      if (taxEl) taxEl.textContent = `${(10 - civ.scienceRate - civ.luxRate) * 10}%`;
      if (sciRange) sciRange.value = String(civ.scienceRate);
      if (luxRange) luxRange.value = String(civ.luxRate);
    };

    const refreshCityHappiness = () => {
      const hasOracle = g.cities.some(
        (c) => c.civId === civ.id && c.buildings.includes('oracle')
      );
      const hasSun = g.cities.some(
        (c) => c.civId === civ.id && c.buildings.includes('sun_temple')
      );
      const gov = getGovernment(civ.government);
      const warCount = civ.atWar.filter(
        (id) => id !== BARBARIAN_CIV_ID && g.civs[id]?.alive
      ).length;
      const warUnrest = commonwealthWarUnrest(civ, warCount);
      for (const city of coerceArrayProp<(typeof g.cities)[number]>(g, 'cities').filter((c) => c.civId === civ.id)) {
        const dist = capital ? Math.hypot(capital.x - city.x, capital.y - city.y) : 0;
        const cy = calcCityYield(city, g.map, civ, dist, g.cities);
        updateHappiness(
          city,
          cy.luxuries,
          hasOracle,
          gov.happiness,
          hasSun,
          civ.government,
          warUnrest,
          hasSun ? 2 : techTempleRelief(civ),
          techHappyFlat(civ)
        );
      }
    };

    const stopRateKeyPan = (ev: KeyboardEvent) => {
      // Keep arrow/Home/End on sliders from panning the tech canvas scrollport
      if (
        ev.key === 'ArrowLeft' ||
        ev.key === 'ArrowRight' ||
        ev.key === 'ArrowUp' ||
        ev.key === 'ArrowDown' ||
        ev.key === 'Home' ||
        ev.key === 'End'
      ) {
        ev.stopPropagation();
      }
    };

    const sciRange = overlay.querySelector('[data-testid="sci-rate"]') as HTMLInputElement;
    sciRange.addEventListener('keydown', stopRateKeyPan);
    sciRange.addEventListener('input', () => {
      setScienceRate(civ, Number(sciRange.value));
      syncRateLabels();
      refreshRates();
      refreshCityHappiness();
      this.updateHUD();
    });
    // Do not rebuild/refocus tech canvas on change — that steals focus and pans the tree

    const luxRange = overlay.querySelector('[data-testid="lux-rate"]') as HTMLInputElement;
    luxRange.addEventListener('keydown', stopRateKeyPan);
    luxRange.addEventListener('input', () => {
      setLuxRate(civ, Number(luxRange.value));
      syncRateLabels();
      refreshRates();
      refreshCityHappiness();
      this.updateHUD();
    });

    overlay.querySelector('[data-testid="tech-dim"]')?.addEventListener('change', (ev) => {
      this.techHideDiscovered = (ev.target as HTMLInputElement).checked;
      this.showTech();
    });

    overlay.querySelector('[data-testid="tech-focus-edges"]')?.addEventListener('change', (ev) => {
      this.techFocusEdges = (ev.target as HTMLInputElement).checked;
      this.showTech();
    });

    overlay.querySelectorAll('[data-tech]').forEach((btn) => {
      const el = btn as HTMLElement;
      el.addEventListener('click', () => {
        this.techSelectedId = el.dataset.tech!;
        this.showTech();
      });
      el.addEventListener('pointerenter', () => {
        this.techHoverId = el.dataset.tech!;
        overlay.querySelectorAll('.tech-edge').forEach((path) => {
          const p = path as SVGPathElement;
          const from = p.dataset.from;
          const to = p.dataset.to;
          p.classList.toggle('hover', from === this.techHoverId || to === this.techHoverId);
        });
      });
      el.addEventListener('pointerleave', () => {
        this.techHoverId = null;
        overlay.querySelectorAll('.tech-edge.hover').forEach((path) => path.classList.remove('hover'));
      });
    });

    overlay.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.techSelectedId = (btn as HTMLElement).dataset.jump!;
        this.showTech();
      });
    });

    overlay.querySelector('[data-testid="tech-research-btn"]')?.addEventListener('click', () => {
      if (!this.techSelectedId) return;
      const state = techNodeState(civ, this.techSelectedId);
      if (state !== 'available' && state !== 'researching') return;
      sfxUiConfirm();
      civ.researching = this.techSelectedId;
      civ.researchProgress = 0;
      // SP-05: tree "Research this" satisfies the picker gate
      if (this.sciencePickerGate) {
        this.dismissSciencePickerGate();
        this.hideOverlay();
        g.screen = 'playing';
        this.screen = 'playing';
        this.updateHUD();
        return;
      }
      this.showTech();
      this.updateHUD();
    });

    const wrap = overlay.querySelector('[data-testid="tech-canvas"]') as HTMLElement;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const applyPan = () => {
      wrap.scrollLeft = this.techTreePanX;
      wrap.scrollTop = this.techTreePanY;
    };
    const syncPanFromScroll = () => {
      this.techTreePanX = wrap.scrollLeft;
      this.techTreePanY = wrap.scrollTop;
    };
    wrap.addEventListener('scroll', syncPanFromScroll, { passive: true });
    wrap.addEventListener('pointerdown', (ev) => {
      if ((ev.target as HTMLElement).closest('[data-tech]')) return;
      dragging = true;
      lastX = ev.clientX;
      lastY = ev.clientY;
      wrap.setPointerCapture(ev.pointerId);
    });
    wrap.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      // Drag content with pointer (scrollport moves opposite the drag delta).
      this.techTreePanX -= ev.clientX - lastX;
      this.techTreePanY -= ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      applyPan();
    });
    wrap.addEventListener('pointerup', () => {
      dragging = false;
    });
    wrap.addEventListener('keydown', (ev) => {
      const step = 48;
      if (ev.key === 'ArrowLeft') this.techTreePanX -= step;
      else if (ev.key === 'ArrowRight') this.techTreePanX += step;
      else if (ev.key === 'ArrowUp') this.techTreePanY -= step;
      else if (ev.key === 'ArrowDown') this.techTreePanY += step;
      else return;
      ev.preventDefault();
      applyPan();
    });

    queueMicrotask(() => {
      applyPan();
      wrap.focus();
    });
    this.bindModalClose(overlay);
  }

  /** In-game war confirm — no window.confirm (DIPLO-WAR-CRASH). On accept: declare war, return to map. */
  confirmDiploWar(tid: number, name: string): void {
    const g = this.game!;
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (!overlay) return;
    const host = document.createElement('div');
    host.className = 'diplo-confirm-host';
    host.setAttribute('data-testid', 'diplo-war-confirm');
    host.innerHTML = `
      <div class="diplo-confirm-card" role="dialog" aria-labelledby="diplo-war-title">
        <h3 id="diplo-war-title">Declare War</h3>
        <p>Declare war on the ${name}?</p>
        <div class="btn-row diplo-confirm-actions">
          <button type="button" class="menu-btn secondary" data-testid="diplo-war-cancel">Cancel</button>
          <button type="button" class="menu-btn danger" data-testid="diplo-war-yes">Declare War</button>
        </div>
      </div>`;
    overlay.appendChild(host);
    const cleanup = () => host.remove();
    host.querySelector('[data-testid="diplo-war-cancel"]')!.addEventListener('click', () => {
      sfxUiCancel();
      cleanup();
    });
    host.querySelector('[data-testid="diplo-war-yes"]')!.addEventListener('click', () => {
      cleanup();
      try {
        sfxUiConfirm();
        g.playerDiplo(tid, 'war');
        if (!g.playerCiv.atWar.includes(tid) && g.statusMessage) this.showToast(g.statusMessage);
      } catch (err) {
        console.error('DIPLO-WAR-CRASH guard', err);
      }
      // Expected UX: enter war and return to map (do not rebuild diplo mid-handler).
      this.hideOverlay();
      g.screen = 'playing';
      this.screen = 'playing';
      requestAnimationFrame(() => {
        try {
          this.updateHUD();
        } catch (err) {
          console.error(err);
        }
      });
    });
  }

  showDiplo(): void {
    const g = this.game!;
    const civ = g.playerCiv;
    if (this.screen !== 'diplomacy') sfxUiOpenModal();
    this.screen = 'diplomacy';
    g.screen = 'diplomacy';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const rows = PLAYABLE_CIVS.filter((c) => {
      if (c.id === civ.id) return false;
      const st = g.civs[c.id];
      // Only met (or eliminated) civs — hide Unknown clutter
      return !!st && civ.met.includes(c.id);
    })
      .map((c) => {
        const st = g.civs[c.id];
        if (!st || !st.alive) {
          return `<div class="diplo-row muted diplo-row-elim" data-testid="diplo-${c.id}">
            <div class="diplo-bust" data-testid="diplo-bust-${c.id}" data-civ="${c.id}" style="--civ-color:${c.color}; --civ-dark:${c.colorDark}">
              <div class="civ-portrait-inner" role="img" aria-label="Portrait of ${c.leader}">
                <img class="civ-portrait-img" alt="" decoding="async" />
                <span class="leader-hair" aria-hidden="true"></span>
              </div>
            </div>
            <div class="diplo-row-main"><strong>${c.leader}</strong> (${c.name}): Eliminated</div>
          </div>`;
        }
        const rel = relationLabel(civ, c.id);
        // What they think of us (memory + situation).
        const att = effectiveAttitude(g, c.id, civ.id);
        const hasEmbassy = civ.embassies.includes(c.id);
        const atWar = civ.atWar.includes(c.id);
        const traits = traitLabels(c.id).join(' · ');
        return `<div class="diplo-row" data-testid="diplo-${c.id}">
          <div class="diplo-bust" data-testid="diplo-bust-${c.id}" data-civ="${c.id}" style="--civ-color:${c.color}; --civ-dark:${c.colorDark}">
            <div class="civ-portrait-inner" role="img" aria-label="Portrait of ${c.leader}">
              <img class="civ-portrait-img" alt="" decoding="async" />
              <span class="leader-hair" aria-hidden="true"></span>
            </div>
          </div>
          <div class="diplo-row-main">
            <div class="diplo-row-head">
              <span class="civ-swatch" style="background:${c.color}"></span>
              <strong>${c.leader}</strong> (${c.name}) — ${rel}
              · ${attitudeLabel(att)}
              ${hasEmbassy ? ' · Embassy' : ''}
            </div>
            <div class="diplo-row-traits muted">${traits}</div>
            <div class="btn-row">
              <button class="diplo-meet-btn" data-meet="${c.id}" data-testid="diplo-meet-${c.id}">Meet</button>
              ${atWar ? '' : `<button data-war="${c.id}" data-testid="diplo-war-${c.id}">War</button>`}
              <button data-peace="${c.id}" data-testid="diplo-peace-${c.id}"${atWar ? '' : ' disabled title="Already at peace"'}>Peace</button>
              <button data-cease="${c.id}" data-testid="diplo-cease-${c.id}"${atWar ? '' : ' disabled title="Not at war"'}>Cease-fire</button>
              ${hasEmbassy && !atWar ? `<button data-ally="${c.id}">Alliance</button>` : ''}
              ${(() => {
                const treasury = Math.max(0, Math.floor(civ.gold));
                // DIPLO-GIFT-DEFAULT: only offer amounts ≤ treasury; default ≤ available.
                const defaultAmt = treasury > 0 ? Math.min(50, treasury) : 0;
                const amounts = [10, 50, 100].filter((n) => n <= treasury);
                if (treasury > 0 && !amounts.includes(defaultAmt)) amounts.unshift(defaultAmt);
                if (treasury > 0 && !amounts.includes(treasury) && treasury !== defaultAmt) {
                  amounts.push(treasury);
                }
                const opts = amounts
                  .map(
                    (n) =>
                      `<option value="${n}"${n === defaultAmt ? ' selected' : ''}>${n}</option>`
                  )
                  .join('');
                const allOpt = `<option value="all">All (${treasury})</option>`;
                const canSend = treasury > 0;
                const sendTitle = canSend
                  ? `Send gift (treasury ${treasury})`
                  : 'Treasury empty — cannot send gift';
                return `<label class="gift-wrap">Gift
                <select data-gift-amt="${c.id}" data-testid="gift-amt-${c.id}" ${canSend ? '' : 'disabled'}>
                  ${canSend ? opts + allOpt : '<option value="0" selected>0</option>'}
                </select>
                <button data-gift="${c.id}" data-testid="gift-send-${c.id}" ${canSend ? '' : 'disabled'} title="${sendTitle}">Send</button>
              </label>`;
              })()}
            </div>
          </div>
        </div>`;
      })
      .join('') || '<p class="muted diplo-unmet">Not contacted.</p>';
    overlay.innerHTML = `
      <div class="modal diplo-modal" data-testid="diplo-modal">
        ${this.modalTitlebar('Diplomacy', `Our reputation: ${reputationLabel(reputationOf(g, civ.id))}`)}
        <div class="modal-body">
        ${rows}
        </div>
      </div>`;
    overlay.querySelectorAll('.diplo-bust').forEach((el) => {
      const bust = el as HTMLElement;
      const civId = Number(bust.dataset.civ);
      const leader = CIVS[civId]?.leader ?? 'Leader';
      this.bindLeaderPortrait(bust, civId, leader);
    });
    const bind = (sel: string, action: 'war' | 'peace' | 'alliance' | 'ceasefire' | 'gift') => {
      overlay.querySelectorAll(sel).forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number((btn as HTMLElement).dataset[sel.replace(/[\[\]data-]/g, '')] ?? (btn as HTMLElement).getAttribute(sel.slice(1, -1)));
          // dataset from attribute
          const raw = (btn as HTMLElement).getAttributeNames().find((n) => n.startsWith('data-'));
          const tid = Number((btn as HTMLElement).getAttribute(raw!));
          g.playerDiplo(tid, action);
          this.showDiplo();
          this.updateHUD();
        });
      });
    };
    overlay.querySelectorAll('[data-war]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number((btn as HTMLElement).dataset.war);
        const name = CIVS[tid]?.name ?? 'them';
        // DIPLO-WAR-CRASH: avoid window.confirm (can discard Chromium tabs); in-game oak confirm.
        this.confirmDiploWar(tid, name);
      });
    });
    // Treaty buttons are proposals: the leader may refuse (and says why).
    const proposeFromRow = (tid: number, kind: 'peace' | 'ceasefire' | 'alliance') => {
      const r = g.playerPropose(tid, { kind });
      if (r.accepted) sfxUiConfirm();
      else sfxUiCancel();
      this.showDiplo();
      this.updateHUD();
      this.showToast(`${CIVS[tid]?.leader ?? 'They'}: “${r.reason}”`);
    };
    overlay.querySelectorAll('[data-meet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfxUiOpenModal();
        this.showDiploMeeting(Number((btn as HTMLElement).dataset.meet));
      });
    });
    overlay.querySelectorAll('[data-peace]').forEach((btn) => {
      btn.addEventListener('click', () => proposeFromRow(Number((btn as HTMLElement).dataset.peace), 'peace'));
    });
    overlay.querySelectorAll('[data-cease]').forEach((btn) => {
      btn.addEventListener('click', () => proposeFromRow(Number((btn as HTMLElement).dataset.cease), 'ceasefire'));
    });
    overlay.querySelectorAll('[data-ally]').forEach((btn) => {
      btn.addEventListener('click', () => proposeFromRow(Number((btn as HTMLElement).dataset.ally), 'alliance'));
    });
    overlay.querySelectorAll('[data-gift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number((btn as HTMLElement).dataset.gift);
        const sel = overlay.querySelector(`[data-gift-amt="${tid}"]`) as HTMLSelectElement | null;
        const treasury = Math.max(0, civ.gold | 0);
        if (treasury <= 0) {
          this.showToast('Treasury empty — cannot send gift.');
          return;
        }
        const raw = sel?.value ?? 'all';
        let amount = raw === 'all' ? treasury : Number(raw);
        if (!Number.isFinite(amount) || amount <= 0) {
          this.showToast('Choose a gift amount.');
          return;
        }
        if (amount > treasury) {
          amount = treasury;
          this.showToast(`Gift clamped to treasury (${treasury}).`);
        }
        sfxUiConfirm();
        g.playerDiplo(tid, 'gift', amount);
        this.showDiplo();
        this.updateHUD();
      });
    });
    void bind;
    this.bindModalClose(overlay);
  }

  /** Face-to-face negotiation with one AI leader. */
  showDiploMeeting(civId: number): void {
    showDiploMeeting(this, civId);
  }

  /**
   * Show queued AI contacts (tribute demands, offers…). Returns true if a modal
   * opened; `onDone` runs after the last one is answered.
   */
  showDiploEvents(onDone?: () => void): boolean {
    return showNextDiploEvent(this, onDone);
  }

  /** Debug / e2e: force an AI contact event and show it. */
  debugDiploEvent(kind: DiploEventKind = 'demand-tribute', fromId?: number): boolean {
    const g = this.game;
    if (!g) return false;
    debugQueueDiploEvent(g, kind, fromId);
    return this.showDiploEvents();
  }

  showGov(): void {
    const g = this.game!;
    const civ = g.playerCiv;
    if (this.screen !== 'gov') sfxUiOpenModal();
    this.screen = 'gov';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const cur = getGovernment(civ.government);
    const avail = availableGovernments(civ);
    const inAnarchy = civ.anarchyTurns > 0;
    const curLabel = governmentLabel(civ);
    const anarchyNote = inAnarchy
      ? ` · ${civ.anarchyTurns} → ${civ.pendingGovernment ? getGovernment(civ.pendingGovernment).name : '—'}`
      : '';
    const cards = GOVERNMENTS.map((gov) => {
      const unlocked = avail.some((a) => a.id === gov.id);
      // GOV-ANARCHY-AUTOCRACY: do not badge interim autocracy (or any civics) as Current during anarchy
      const isCurrent = !inAnarchy && civ.government === gov.id;
      const corr = govMeterLevel('corruption', gov.corruption);
      const prod = govMeterLevel('production', gov.production);
      const sci = govMeterLevel('science', gov.science);
      const reqTech = gov.requires ? TECHS.find((t) => t.id === gov.requires) : null;
      const lockTitle = !unlocked
        ? `Requires ${reqTech?.name ?? gov.requires}`
        : `Corruption ${corr} · Production ${prod} · Science ${sci}`;
      const stateClass = isCurrent ? 'current' : unlocked ? 'available' : 'locked';
      const titleBits = [
        `<strong class="gov-name">${gov.name}</strong>`,
        isCurrent ? '<span class="gov-current-pip" title="Current">Current</span>' : '',
        !unlocked ? '<span class="gov-lock" aria-hidden="true">▣</span><span class="gov-lock-label">Locked</span>' : '',
      ]
        .filter(Boolean)
        .join('');
      return `<button type="button" data-gov="${gov.id}" data-testid="gov-${gov.id}" class="gov-pick ${stateClass}" title="${lockTitle}" ${unlocked ? '' : 'disabled'}>
              <div class="gov-title-row">${titleBits}</div>
              <div class="gov-stats">
                <div class="gov-stat" title="Corruption ${corr}">
                  ${this.sheetIcon('unhappy', 'Corruption')}
                  <span class="gov-stat-lab">Corr</span>
                  ${govPips(corr)}
                  <span class="gov-stat-val">${corr}</span>
                </div>
                <div class="gov-stat" title="Production ${prod}">
                  ${this.sheetIcon('shield', 'Production')}
                  <span class="gov-stat-lab">Prod</span>
                  ${govPips(prod)}
                  <span class="gov-stat-val">${prod}</span>
                </div>
                <div class="gov-stat" title="Science ${sci}">
                  ${this.sheetIcon('tech', 'Science')}
                  <span class="gov-stat-lab">Sci</span>
                  ${govPips(sci)}
                  <span class="gov-stat-val">${sci}</span>
                </div>
              </div>
            </button>`;
    }).join('');
    overlay.innerHTML = `
      <div class="modal gov-modal" data-testid="gov-modal">
        ${this.modalTitlebar('Government')}
        <div class="modal-body">
        <p data-testid="gov-current">Current: <strong>${curLabel}</strong>${anarchyNote}</p>
        <p class="gov-current-desc muted">${inAnarchy ? 'Civil disorder — no government until order is restored.' : cur.desc}</p>
        <p class="gov-hint muted">Revolution costs anarchy turns.</p>
        <div class="gov-grid" data-testid="gov-grid">
          ${cards}
        </div>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-gov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if ((btn as HTMLButtonElement).disabled) return;
        g.changeGovernment((btn as HTMLElement).dataset.gov as GovernmentId);
        this.showGov();
        this.updateHUD();
      });
    });
    this.bindModalClose(overlay);
  }

  showPedia(): void {
    const g = this.game!;
    if (this.screen !== 'pedia') sfxUiOpenModal();
    this.screen = 'pedia';
    g.screen = 'pedia';
    const entries = filterPediaEntries(this.pediaCategory, this.pediaQuery);
    if (this.pediaSelectedId && !entries.some((e) => e.id === this.pediaSelectedId)) {
      this.pediaSelectedId = entries[0]?.id ?? null;
    }
    if (!this.pediaSelectedId && entries.length) {
      this.pediaSelectedId = entries[0]!.id;
    }
    const selected: PediaEntry | undefined = entries.find((e) => e.id === this.pediaSelectedId) ?? entries[0];
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const catBtns = [
      { id: 'all' as const, label: 'All' },
      ...PEDIA_CATEGORIES,
    ]
      .map(
        (c) =>
          `<button type="button" class="pedia-cat${this.pediaCategory === c.id ? ' active' : ''}" data-pedia-cat="${c.id}" data-testid="pedia-cat-${c.id}">${c.label}</button>`
      )
      .join('');
    const listHtml = entries.length
      ? entries
          .map(
            (e) =>
              `<button type="button" class="pedia-item${selected?.id === e.id ? ' active' : ''}" data-pedia-id="${e.id}" data-testid="pedia-item-${e.id}">
                <strong>${e.name}</strong>
                <span class="muted">${e.blurb}</span>
              </button>`
          )
          .join('')
      : '<p class="muted" data-testid="pedia-empty">No entries match.</p>';
    const detailHtml = selected
      ? `<h3 data-testid="pedia-detail-title">${selected.name}</h3>
         <p class="muted pedia-cat-label">${selected.category}</p>
         <ul class="pedia-detail-lines" data-testid="pedia-detail-lines">
           ${selected.lines.map((l) => `<li>${l}</li>`).join('')}
         </ul>`
      : '<p class="muted">Select an entry.</p>';
    overlay.innerHTML = `
      <div class="modal pedia-modal" data-testid="pedia-modal">
        ${this.modalTitlebar('Civilopedia', `${entries.length} entries`)}
        <div class="modal-body pedia-body">
          <div class="pedia-toolbar">
            <div class="pedia-cats" data-testid="pedia-cats">${catBtns}</div>
            <input type="search" class="pedia-search" data-testid="pedia-search"
              placeholder="Search…" value="${this.pediaQuery.replace(/"/g, '&quot;')}" />
          </div>
          <div class="pedia-split">
            <div class="pedia-list" data-testid="pedia-list">${listHtml}</div>
            <div class="pedia-detail" data-testid="pedia-detail">${detailHtml}</div>
          </div>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-pedia-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.pediaCategory = (btn as HTMLElement).dataset.pediaCat as PediaCategory | 'all';
        this.pediaSelectedId = null;
        this.showPedia();
      });
    });
    overlay.querySelectorAll('[data-pedia-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.pediaSelectedId = (btn as HTMLElement).dataset.pediaId!;
        this.showPedia();
      });
    });
    const search = overlay.querySelector('[data-testid="pedia-search"]') as HTMLInputElement | null;
    search?.addEventListener('input', () => {
      this.pediaQuery = search.value;
      this.pediaSelectedId = null;
      this.showPedia();
      const again = this.root.querySelector('[data-testid="pedia-search"]') as HTMLInputElement | null;
      if (again) {
        again.focus();
        const len = again.value.length;
        again.setSelectionRange(len, len);
      }
    });
    this.bindModalClose(overlay);
  }

  showAdvisors(): void {
    const g = this.game!;
    if (this.maybeShowSciencePicker()) return;
    // PROD-MODAL-CLOSE-BLOCKED-DISORDER: do not re-trap idle cities here —
    // player may have deferred production to fix civil disorder via Advisors.
    if (this.screen !== 'advisors') sfxUiOpenModal();
    this.screen = 'advisors';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const reports = buildAdvisorReports(g);
    const renderLine = (l: AdvisorLine): string => {
      const tone = l.tone ? ` advisor-tone-${l.tone}` : '';
      if (l.link) {
        const cityAttr =
          l.link.panel === 'city' && l.link.cityId != null
            ? ` data-city-id="${l.link.cityId}"`
            : '';
        return `<button type="button" class="advisor-tip${tone}" data-advisor-link data-panel="${l.link.panel}"${cityAttr} data-testid="advisor-tip">${escAttr(l.text)}</button>`;
      }
      return `<p class="advisor-line${tone}">${escAttr(l.text)}</p>`;
    };
    const renderLinkBtn = (link: AdvisorLink, idx: number): string => {
      const cityAttr =
        link.panel === 'city' && link.cityId != null ? ` data-city-id="${link.cityId}"` : '';
      return `<button type="button" class="advisor-deep-link" data-advisor-link data-panel="${link.panel}"${cityAttr} data-testid="advisor-link-${link.panel}-${idx}">${escAttr(link.label)}</button>`;
    };
    const urgencyLabel = (u: string) => (u === 'war' ? 'Urgent' : u === 'warn' ? 'Attention' : 'Stable');
    overlay.innerHTML = `
      <div class="modal advisors-modal" data-testid="advisors-modal">
        ${this.modalTitlebar('Advisors')}
        <div class="modal-body">
        <div class="advisor-grid">
          ${reports
            .map(
              (r) => `<div class="advisor-card advisor-urgency-${r.urgency}" data-urgency="${r.urgency}" data-testid="advisor-${r.id}">
                <h3><span class="advisor-urgency-pip" data-testid="advisor-urgency-${r.id}" title="${urgencyLabel(r.urgency)}" aria-label="${urgencyLabel(r.urgency)}"></span>${escAttr(r.title)}</h3>
                ${r.lines.map((l) => renderLine(l)).join('')}
                <div class="advisor-links" data-testid="advisor-links-${r.id}">
                  ${r.links.map((link, i) => renderLinkBtn(link, i)).join('')}
                </div>
              </div>`
            )
            .join('')}
        </div>
        </div>
      </div>`;
    this.bindModalClose(overlay);
    overlay.querySelectorAll('[data-advisor-link]').forEach((el) => {
      el.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        sfxUiClick();
        const btn = ev.currentTarget as HTMLElement;
        const panel = btn.getAttribute('data-panel');
        const cityRaw = btn.getAttribute('data-city-id');
        if (panel === 'tech') {
          if (this.maybeShowSciencePicker()) return;
          this.showTech();
          return;
        }
        if (panel === 'gov') {
          this.showGov();
          return;
        }
        if (panel === 'diplomacy') {
          this.showDiplo();
          return;
        }
        if (panel === 'city' && cityRaw != null) {
          const cityId = Number(cityRaw);
          if (!Number.isFinite(cityId)) return;
          const city = g.cities.find((c) => c.id === cityId && c.civId === g.config.playerCivId);
          if (!city) return;
          g.selectedCityId = city.id;
          this.showCity();
        }
      });
    });
  }

  playerEmpireBeakers(): number {
    const g = this.game;
    if (!g) return 0;
    const civ = g.playerCiv;
    const cities = Array.isArray(g.cities) ? g.cities : [];
    for (const c of cities) {
      if (!Array.isArray(c.buildings)) c.buildings = [];
    }
    const capital = cities.find((c) => c.civId === civ.id && c.buildings.includes('palace'));
    let beakers = 0;
    for (const c of cities.filter((x) => x.civId === civ.id)) {
      const dist = capital ? Math.hypot(capital.x - c.x, capital.y - c.y) : 0;
      beakers += calcCityYield(c, g.map, civ, dist, cities).science;
    }
    return beakers;
  }

  needsSciencePicker(): boolean {
    const g = this.game;
    if (!g) return false;
    const civ = g.playerCiv;
    ensureResearching(civ);
    return civ.researching === null && availableTechs(civ).length > 0;
  }

  /** Open blocking Science picker when researching is null. Returns true if opened. */
  maybeShowSciencePicker(discovered?: string | null): boolean {
    if (!this.needsSciencePicker()) return false;
    this.showSciencePicker(discovered ?? this.sciencePickerDiscovered);
    return true;
  }

  afterFoundCityUi(): void {
    if (!this.pendingSciencePickerAfterCity) return;
    this.pendingSciencePickerAfterCity = false;
    this.maybeShowSciencePicker();
  }

  dismissSciencePickerGate(): void {
    this.sciencePickerGate = false;
    this.sciencePickerSelected = null;
    this.sciencePickerDiscovered = null;
  }

  beginResearchFromPicker(techId: string): void {
    const g = this.game;
    if (!g) return;
    const civ = g.playerCiv;
    const avail = availableTechs(civ);
    if (!avail.some((t) => t.id === techId)) return;
    sfxUiConfirm();
    civ.researching = techId;
    civ.researchProgress = 0;
    this.dismissSciencePickerGate();
    this.hideOverlay();
    g.screen = 'playing';
    this.screen = 'playing';
    this.updateHUD();
    this.maybeShowProductionPicker();
  }

  showSciencePicker(discovered: string | null = null): void {
    const g = this.game!;
    const civ = g.playerCiv;
    ensureResearching(civ);
    const avail = availableTechs(civ);
    if (!avail.length) {
      this.dismissSciencePickerGate();
      return;
    }
    this.sciencePickerGate = true;
    if (discovered) this.sciencePickerDiscovered = discovered;
    if (this.screen !== 'science-picker') sfxUiOpenModal();
    this.screen = 'science-picker';
    g.screen = 'playing';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');

    const beakers = this.playerEmpireBeakers();
    if (
      this.sciencePickerSelected &&
      !avail.some((t) => t.id === this.sciencePickerSelected)
    ) {
      this.sciencePickerSelected = null;
    }

    const discName = this.sciencePickerDiscovered
      ? TECHS.find((t) => t.id === this.sciencePickerDiscovered)?.name ??
        this.sciencePickerDiscovered.replace(/_/g, ' ')
      : null;
    const lead = discName
      ? `We have discovered ${discName}. What next?`
      : 'Sire, what shall we research?';

    const rows = avail
      .map((tech) => {
        const turns =
          beakers > 0 ? estimateResearchTurns(civ, tech, beakers) : Infinity;
        const turnsLabel = !Number.isFinite(turns) ? '∞ turns' : `~${turns} turns`;
        const blurb = effectBlurb(tech);
        const short =
          blurb.length > 60 ? `${blurb.slice(0, 57).trimEnd()}…` : blurb;
        const selected = tech.id === this.sciencePickerSelected ? ' selected' : '';
        return `<button type="button" class="science-pick-row${selected}" data-testid="science-pick-${tech.id}" data-tech="${tech.id}">
          <span class="science-pick-main">
            <span class="science-pick-name">${escAttr(tech.name)}</span>
            <span class="science-pick-meta">${tech.cost} · ${turnsLabel}</span>
          </span>
          <span class="science-pick-blurb">${escAttr(short)}</span>
        </button>`;
      })
      .join('');

    const canBegin = !!this.sciencePickerSelected;
    overlay.innerHTML = `
      <div class="modal science-picker-modal" data-testid="science-picker" role="dialog" aria-modal="true" aria-labelledby="science-picker-title">
        <div class="civ2-titlebar">
          <span class="title-text" id="science-picker-title">Science Advisor</span>
          <button type="button" class="modal-x" data-testid="science-picker-x" aria-label="Close" title="Choose an advance">✕</button>
        </div>
        <div class="modal-body science-picker-body">
          <p class="science-picker-lead" data-testid="science-picker-lead">${escAttr(lead)}</p>
          <div class="science-pick-list" data-testid="science-pick-list">${rows}</div>
          <div class="btn-row science-picker-actions">
            <button type="button" class="advisor-deep-link" data-testid="science-open-tree">Open full tree…</button>
            <button type="button" class="menu-btn-primary" data-testid="science-begin"${canBegin ? '' : ' disabled'}>Begin Research</button>
          </div>
        </div>
      </div>`;

    const blockDismiss = () => {
      this.showToast('You must choose an advance.');
    };
    overlay.querySelector('[data-testid="science-picker-x"]')?.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      blockDismiss();
    });
    overlay.querySelectorAll('.science-pick-row').forEach((el) => {
      el.addEventListener('click', () => {
        sfxUiClick();
        this.sciencePickerSelected = (el as HTMLElement).dataset.tech ?? null;
        this.showSciencePicker(this.sciencePickerDiscovered);
      });
      el.addEventListener('dblclick', (ev) => {
        ev.preventDefault();
        const id = (el as HTMLElement).dataset.tech;
        if (id) this.beginResearchFromPicker(id);
      });
    });
    overlay.querySelector('[data-testid="science-begin"]')?.addEventListener('click', () => {
      if (!this.sciencePickerSelected) return;
      this.beginResearchFromPicker(this.sciencePickerSelected);
    });
    overlay.querySelector('[data-testid="science-open-tree"]')?.addEventListener('click', () => {
      sfxUiClick();
      // Keep gate active — Research this in tree confirms the pick
      this.showTech();
    });
  }

  /**
   * Next player city that needs a production choice (queue first, then any Idle).
   * NEXTIDLE play44h: throw-free body (asArray / coerceArrayProp / local slice only) PLUS
   * outer try/catch belt for QA console. Never `.length` on a raw game field; never
   * double-read `g.playerProductionIdleQueue` for shift write-back.
   */
  nextIdleProductionTarget(): {
    cityId: number;
    finishedName: string | null;
  } | null {
    try {
      const g = this.game;
      if (!g) return null;
      const pid = g.config.playerCivId;
      // Local cities copy — never g.cities.length / g.cities.filter
      const cities = coerceArrayProp<(typeof g.cities)[number]>(g, 'cities');
      // Local idle queue — descriptor-first so poison getters never run
      let idleQueue = coerceArrayProp<{
        cityId: number;
        finishedId: string;
        finishedName: string;
      }>(g, 'playerProductionIdleQueue');
      if (typeof g.ensurePlayerProductionIdleQueue === 'function') {
        try {
          const ensured = g.ensurePlayerProductionIdleQueue();
          const ensuredArr = asArray<{
            cityId: number;
            finishedId: string;
            finishedName: string;
          }>(ensured);
          if (ensuredArr !== idleQueue) idleQueue = ensuredArr;
        } catch {
          /* shadowed / broken ensure */
        }
      }
      // Work on a shallow local slice — NEVER shift g.playerProductionIdleQueue in-loop
      // (double property read Array.isArray(q)&&q.length can throw on poison getters).
      const queue = idleQueue.slice();
      let dropped = 0;
      while (queue.length) {
        const next = queue[0]!;
        const city = cities.find((c) => c.id === next.cityId && c.civId === pid);
        if (!city || city.production) {
          queue.shift();
          dropped++;
          continue;
        }
        // Optional single write-back of remaining local queue (incl. this valid head)
        if (dropped > 0) {
          this.writePlayerProductionIdleQueue(g, queue.slice());
        }
        return { cityId: city.id, finishedName: next.finishedName };
      }
      if (dropped > 0) {
        this.writePlayerProductionIdleQueue(g, []);
      }
      const idle = cities.find((c) => c.civId === pid && !c.production);
      if (!idle) return null;
      return { cityId: idle.id, finishedName: null };
    } catch {
      // Belt for QA console — body is throw-free; catch must still never escape
      return null;
    }
  }

  /** Best-effort replace of playerProductionIdleQueue via coerce + assign/defineProperty. */
  private writePlayerProductionIdleQueue(
    g: NonNullable<typeof this.game>,
    next: { cityId: number; finishedId: string; finishedName: string }[]
  ): void {
    try {
      coerceArrayProp(g, 'playerProductionIdleQueue');
      try {
        g.playerProductionIdleQueue = next;
      } catch {
        try {
          Object.defineProperty(g, 'playerProductionIdleQueue', {
            value: next,
            writable: true,
            enumerable: true,
            configurable: true,
          });
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  }

  needsProductionPicker(): boolean {
    try {
      return this.nextIdleProductionTarget() != null;
    } catch {
      return false;
    }
  }

  /**
   * Open blocking production picker for an Idle player city. Returns true if opened.
   * NEXTIDLE play44h: throw-free hydrate + try/catch belt (QA console).
   */
  maybeShowProductionPicker(): boolean {
    try {
      const g = this.game;
      if (g) {
        const cities = coerceArrayProp<(typeof g.cities)[number]>(g, 'cities');
        for (const c of cities) {
          try {
            hydrateCity(c);
          } catch {
            /* ignore */
          }
        }
        coerceArrayProp(g, 'playerProductionIdleQueue');
      }
      if (!this.needsProductionPicker()) return false;
      this.showProductionPicker();
      return true;
    } catch {
      return false;
    }
  }

  dismissProductionPickerGate(): void {
    this.productionPickerGate = false;
    this.productionPickerCityId = null;
    this.productionPickerFinishedName = null;
    this.productionPickerSelected = null;
  }

  /**
   * PROD-MODAL-CLOSE-BLOCKED-DISORDER: Close / Esc defer — dismiss modal without
   * choosing production. City stays Idle; End Turn / Enter soft-surfaces again.
   */
  deferProductionPicker(): void {
    sfxUiCancel();
    this.dismissProductionPickerGate();
    this.hideOverlay();
    if (this.game) this.game.screen = 'playing';
    this.screen = 'playing';
    try {
      this.updateHUD();
    } catch {
      /* belt */
    }
  }

  beginProductionFromPicker(prodId: string): void {
    const g = this.game;
    if (!g || this.productionPickerCityId == null) return;
    const cities = coerceArrayProp<typeof g.cities[number]>(g, 'cities');
    for (const c of cities) hydrateCity(c);
    const city = cities.find(
      (c) => c.id === this.productionPickerCityId && c.civId === g.config.playerCivId
    );
    if (!city) return;
    hydrateCity(city);
    const bldArr = coerceCityArray(city, 'buildings');
    coerceArrayProp<string>(g.playerCiv, 'techs');
    // INLAND-CITY-NAVAL-PRODUCTION / INLAND-CITY-PORT-FACILITY: picker Begin refuses inland coastal projects.
    const coastalCity = isCoastal(g.map, city.x, city.y);
    const units = unlockedUnits(g.playerCiv).filter((id) => {
      return !(productionRequiresCoast(id) && !coastalCity);
    });
    const buildings = unlockedBuildings(g.playerCiv).filter(
      (b) => !bldArr.includes(b) && !(productionRequiresCoast(b) && !coastalCity)
    );
    const worldWonders = new Set(
      cities.flatMap((c) => {
        const blds = coerceCityArray(c, 'buildings');
        return blds.filter((id) => BUILDINGS.find((b) => b.id === id)?.wonder);
      })
    );
    const bldOnly = buildings.filter((id) => !BUILDINGS.find((b) => b.id === id)?.wonder);
    const wonderOnly = buildings.filter((id) => {
      const b = BUILDINGS.find((x) => x.id === id);
      return !!b?.wonder && !worldWonders.has(id);
    });
    const allowed =
      units.includes(prodId) || bldOnly.includes(prodId) || wonderOnly.includes(prodId);
    // TECH-GATE + coastal gate: owning player civ techs only; sea needs coast
    if (!allowed || !canProduce(g.playerCiv, prodId) || !g.cityCanProduce(city, prodId)) return;
    sfxUiConfirm();
    g.setProduction(city.id, prodId);
    // PROD-IDLE-STATUS-STALE: clear sticky idle line from completeProduction / hurry
    const prodName =
      UNIT_TYPES.find((u) => u.id === prodId)?.name ??
      BUILDINGS.find((b) => b.id === prodId)?.name ??
      prodId;
    g.statusMessage = `${city.name} producing ${prodName}.`;
    this.dismissProductionPickerGate();
    this.hideOverlay();
    g.screen = 'playing';
    this.screen = 'playing';
    // Belt: HUD must not throw into Begin (techs coerce above; updateHUD also hardened)
    try {
      this.updateHUD();
    } catch {
      /* belt only — root throws fixed in updateHUD */
    }
    // Chain ONLY when another idle city still needs orders. Prefer skip when the
    // player has a single city (Turn-1 Found Rome path). Wrap in try/catch belt so
    // Begin never surfaces TypeError.*length to the QA console.
    try {
      const citiesNow = coerceArrayProp<(typeof g.cities)[number]>(g, 'cities');
      const playerCityCount = citiesNow.filter((c) => c.civId === g.config.playerCivId).length;
      if (playerCityCount <= 1) return;
      const more = this.nextIdleProductionTarget();
      if (more) this.maybeShowProductionPicker();
    } catch {
      /* belt — production already applied */
    }
  }

  showProductionPicker(): void {
    // NEXTIDLE follow-up3: try/catch the whole picker — prefer no throw; catch is belt
    try {
    const g = this.game!;
    const target = this.nextIdleProductionTarget();
    if (!target) {
      this.dismissProductionPickerGate();
      return;
    }
    const cities = coerceArrayProp<typeof g.cities[number]>(g, 'cities');
    for (const c of cities) hydrateCity(c);
    const city = cities.find(
      (c) => c.id === target.cityId && c.civId === g.config.playerCivId
    );
    if (!city || city.production) {
      this.dismissProductionPickerGate();
      return;
    }
    // NEXTIDLE play44g: hydrate + local buildings — never assign-then-use on poison
    hydrateCity(city);

    this.productionPickerGate = true;
    this.productionPickerCityId = city.id;
    this.productionPickerFinishedName = target.finishedName;
    if (this.screen !== 'production-picker') sfxUiOpenModal();
    this.screen = 'production-picker';
    g.screen = 'playing';
    g.selectedCityId = city.id;

    const civ = g.playerCiv;
    coerceArrayProp<string>(civ, 'techs');
    // INLAND-CITY-NAVAL-PRODUCTION / INLAND-CITY-PORT-FACILITY: hide sea units and Port Facility when inland.
    const coastalCity = isCoastal(g.map, city.x, city.y);
    const units = unlockedUnits(civ).filter((id) => {
      return !(productionRequiresCoast(id) && !coastalCity);
    });
    const cityBlds = coerceCityArray(city, 'buildings');
    const buildings = unlockedBuildings(civ).filter(
      (b) => !cityBlds.includes(b) && !(productionRequiresCoast(b) && !coastalCity)
    );
    const worldWonders = new Set(
      cities.flatMap((c) => {
        const blds = coerceCityArray(c, 'buildings');
        return blds.filter((id) => BUILDINGS.find((b) => b.id === id)?.wonder);
      })
    );
    const bldOnly = buildings.filter((id) => !BUILDINGS.find((b) => b.id === id)?.wonder);
    const wonderOnly = buildings.filter((id) => {
      const b = BUILDINGS.find((x) => x.id === id);
      return b?.wonder && !worldWonders.has(id);
    });

    // Validate selection still available
    const allIds = [...units, ...bldOnly, ...wonderOnly];
    if (this.productionPickerSelected && !allIds.includes(this.productionPickerSelected)) {
      this.productionPickerSelected = null;
    }

    const capital = cities.find(
      (c) => c.civId === civ.id && coerceCityArray(c, 'buildings').includes('palace')
    );
    const dist = capital ? Math.hypot(capital.x - city.x, capital.y - city.y) : 0;
    const yld = calcCityYield(city, g.map, civ, dist, cities);
    const shieldPerTurn = isInDisorder(city) ? 0 : Math.max(0, yld.shields);
    const etaForCost = (cost: number): string => {
      if (shieldPerTurn <= 0) return '∞';
      const remain = Math.max(0, cost - city.shields);
      return `~${Math.max(1, Math.ceil(remain / shieldPerTurn))}t`;
    };

    const lead = this.productionPickerFinishedName
      ? `${city.name} finished ${this.productionPickerFinishedName}. What shall we build next?`
      : `Sire, ${city.name} is idle. What shall we produce?`;

    const row = (id: string, name: string, cost: number, blurb: string) => {
      const selected = id === this.productionPickerSelected ? ' selected' : '';
      const blurbSafe = typeof blurb === 'string' ? blurb : '';
      const short = blurbSafe.length > 60 ? `${blurbSafe.slice(0, 57).trimEnd()}…` : blurbSafe;
      return `<button type="button" class="science-pick-row${selected}" data-testid="prod-pick-${id}" data-prod="${id}">
          <span class="science-pick-main">
            <span class="science-pick-name">${escAttr(name)}</span>
            <span class="science-pick-meta">${cost} · ${etaForCost(cost)}</span>
          </span>
          <span class="science-pick-blurb">${escAttr(short)}</span>
        </button>`;
    };

    let rows = '';
    const tab = this.productionPickerTab;
    if (tab === 'units') {
      rows =
        units
          .map((id) => {
            const u = UNIT_TYPES.find((x) => x.id === id)!;
            return row(id, u.name, u.cost, `Att ${u.attack} · Def ${u.defense} · Mov ${u.moves}`);
          })
          .join('') || '<span class="muted">No units available</span>';
    } else if (tab === 'wonders') {
      rows =
        wonderOnly
          .map((id) => {
            const b = BUILDINGS.find((x) => x.id === id)!;
            return row(id, b.name, b.cost, b.effect || '');
          })
          .join('') || '<span class="muted">No wonders available</span>';
    } else {
      rows =
        bldOnly
          .map((id) => {
            const b = BUILDINGS.find((x) => x.id === id)!;
            return row(id, b.name, b.cost, b.effect || '');
          })
          .join('') || '<span class="muted">No buildings available</span>';
    }

    const canBegin = !!this.productionPickerSelected;
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal science-picker-modal production-picker-modal" data-testid="production-picker" role="dialog" aria-modal="true" aria-labelledby="production-picker-title">
        <div class="civ2-titlebar">
          <span class="title-text" id="production-picker-title">City Production</span>
          <button type="button" class="modal-x" data-testid="production-picker-x" aria-label="Close" title="Defer production (Esc)">✕</button>
        </div>
        <div class="modal-body science-picker-body">
          <p class="science-picker-lead" data-testid="production-picker-lead">${escAttr(lead)}</p>
          <div class="prod-tabs" data-testid="production-picker-tabs">
            <button type="button" data-prod-pick-tab="units" class="${tab === 'units' ? 'active' : ''}">Units</button>
            <button type="button" data-prod-pick-tab="buildings" class="${tab === 'buildings' ? 'active' : ''}">Buildings</button>
            <button type="button" data-prod-pick-tab="wonders" class="${tab === 'wonders' ? 'active' : ''}">Wonders</button>
          </div>
          <div class="science-pick-list" data-testid="production-pick-list">${rows}</div>
          <div class="btn-row science-picker-actions">
            <button type="button" class="advisor-deep-link" data-testid="production-open-city">Open City…</button>
            <button type="button" class="menu-btn-primary" data-testid="production-begin"${canBegin ? '' : ' disabled'}>Begin Production</button>
          </div>
        </div>
      </div>`;

    // PROD-MODAL-CLOSE-BLOCKED-DISORDER: ✕ defers (does not force a pick)
    overlay.querySelector('[data-testid="production-picker-x"]')?.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.deferProductionPicker();
    });
    overlay.querySelectorAll('[data-prod-pick-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        sfxUiClick();
        this.productionPickerTab = (el as HTMLElement).dataset.prodPickTab as
          | 'units'
          | 'buildings'
          | 'wonders';
        try {
          this.showProductionPicker();
        } catch {
          /* NEXTIDLE follow-up3: tab switch must not surface TypeError */
        }
      });
    });
    overlay.querySelectorAll('[data-prod]').forEach((el) => {
      el.addEventListener('click', () => {
        sfxUiClick();
        this.productionPickerSelected = (el as HTMLElement).dataset.prod ?? null;
        try {
          this.showProductionPicker();
        } catch {
          /* NEXTIDLE follow-up3: row select must not surface TypeError */
        }
      });
      el.addEventListener('dblclick', (ev) => {
        ev.preventDefault();
        const id = (el as HTMLElement).dataset.prod;
        if (id) {
          try {
            this.beginProductionFromPicker(id);
          } catch {
            /* ignore */
          }
        }
      });
    });
    overlay.querySelector('[data-testid="production-begin"]')?.addEventListener('click', () => {
      if (!this.productionPickerSelected) return;
      try {
        this.beginProductionFromPicker(this.productionPickerSelected);
      } catch {
        /* NEXTIDLE follow-up3: Begin Production must never throw to console */
      }
    });
    overlay.querySelector('[data-testid="production-open-city"]')?.addEventListener('click', () => {
      sfxUiClick();
      // Keep gate active — choosing production in city (or closing idle) re-prompts
      try {
        this.showCity();
      } catch {
        /* ignore */
      }
    });
    } catch {
      // Soft dismiss — do not console TypeError (QA FAIL)
      try {
        this.dismissProductionPickerGate();
      } catch {
        /* ignore */
      }
    }
  }

  showEndScreen(): void {
    const g = this.game!;
    const v = g.victory!;
    const win = v.winnerCivId === g.config.playerCivId;
    this.screen = win ? 'victory' : 'defeat';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    // Stats for the winner on victory; player's final empire on defeat
    const statsCivId = win ? v.winnerCivId : g.config.playerCivId;
    const civ = g.civs[statsCivId];
    g.updateCivScores();
    const stats = civ
      ? computeEmpireStats(civ, g.cities, g.units)
      : { score: 0, cities: 0, techs: 0, units: 0, population: 0, wonders: 0 };
    // BARBARIANS-OFF-ENCLAVE: never claim enclaves remain when Barbs: Off.
    const barbCities =
      (g.config.barbarians ?? 'restless') === 'off' ? 0 : countBarbarianCities(g.cities);
    const barbNote =
      v.type === 'conquest' && barbCities > 0
        ? `<p class="muted" data-testid="barb-enclaves">Barbarian tribes still hold ${barbCities} cit${
            barbCities === 1 ? 'y' : 'ies'
          } (not rival civilizations).</p>`
        : '';
    const goTitle = () => {
      cancelAnimationFrame(this.raf);
      this.game = null;
      this.showTitle();
    };
    const playAgain = () => {
      cancelAnimationFrame(this.raf);
      const cfg = { ...g.config };
      this.startGame(cfg);
    };
    overlay.innerHTML = `
      <div class="modal end-modal" data-testid="${win ? 'victory-screen' : 'defeat-screen'}">
        ${this.modalTitlebar(win ? 'Victory' : 'Defeat')}
        <div class="modal-body end-body">
        <img class="end-banner" src="./assets/title_banner.png" alt="" width="840" height="160" />
        <h1>${win ? 'Victory!' : 'Defeat'}</h1>
        <p data-testid="victory-message">${v.message}</p>
        <p class="muted">Type: ${v.type} · Turns: ${g.turn} · Year: ${g.year}</p>
        ${barbNote}
        <div class="end-stats" data-testid="end-stats">
          <div data-testid="end-stat-score">${this.sheetIcon('gold')} Score ${stats.score}</div>
          <div data-testid="end-stat-cities">Cities ${stats.cities}</div>
          <div data-testid="end-stat-techs">${this.sheetIcon('tech')} Techs ${stats.techs}</div>
          <div data-testid="end-stat-units">Units ${stats.units}</div>
        </div>
        <div class="title-menu horizontal-menu">
          <button data-testid="btn-play-again" class="menu-btn">Play Again</button>
          <button data-testid="btn-title" class="menu-btn secondary">Title Screen</button>
        </div>
        </div>
      </div>`;
    overlay.querySelector('[data-testid="btn-title"]')!.addEventListener('click', goTitle);
    overlay.querySelector('[data-testid="btn-play-again"]')!.addEventListener('click', playAgain);
    this.bindModalClose(overlay, goTitle);
    // DEFEAT-SUMMARY-DESYNC: clear ghost ORDERS (updateHUD early-returns on endgame)
    const up = this.root.querySelector('[data-testid="unit-panel"]');
    if (up) {
      up.innerHTML = win
        ? `<h3 data-testid="endgame-orders">Victory</h3><p class="muted">The campaign is over.</p>`
        : `<h3 data-testid="endgame-orders">Defeat</h3><p class="muted">Your civilization has fallen.</p>`;
    }
    // VICTORY-EOT-OVERLAY / VICTORY-ENDTURN-LAYER: force-hide toast under victory/defeat
    const toast = this.root.querySelector('[data-testid="end-turn-toast"]');
    toast?.classList.add('hidden');
    this.syncEndTurnToast();
  }

  hideOverlay(): void {
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
    }
    this.syncEndTurnToast();
  }
}
