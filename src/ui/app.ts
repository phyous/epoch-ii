import { tileAt, wrapX, cheb, dist as tileDist, wrapCamX, adx } from '../game/geo';
import './ds-screens.css';
import './newgame-world.css';
import './screens2.css';
import { wonderSpriteX, landmassLabel } from '../game/wonders';
import { activeSpecial } from '../game/types';
import type { Game, PlayerTechGain, UpkeepPlan } from '../game/game';
import type { TechDef } from '../game/types';
import { Game as GameClass, productionRequiresCoast, EXPLAINED_REMOVALS, landLost, ZOC_PINNED_MSG, govPromptName, stackLostList, techGainLead } from '../game/game';
import type { Difficulty, MapSize, GovernmentId, BarbarianLevel, WorldChoice, GameConfig } from '../game/types';
import { DEFAULT_WORLD } from '../game/types';
import { gamePref, moreOptionsHtml, bindMoreOptions, cityReportAllows } from './reportPrefs';
import { CITY_STYLE_LABELS, defaultCityStyle } from '../game/cityStyle';
import { pickWorldFile } from './premadeUi';
import type { PremadeWorld } from '../game/premade';
import { applyTribeNames, CIVS, PLAYABLE_CIVS, UNIT_TYPES, BUILDINGS, TECHS, VETERAN_LABELS, BARBARIAN_LEVEL_LABELS, BARBARIAN_CIV_ID, TERRAIN_NAMES, maxOpponents, MIN_OPPONENTS, CITY_NAMES, CUSTOM_MAP_LIMITS, customMapError } from '../game/types';
import { computeEmpireStats, countBarbarianCities, civilizationRating, rulerTitle as ratingTitle } from '../game/victory';
import { scoreTableHtml, recordHallOfFame, loadHallOfFame, hallOfFameHtml, historyChartSvg, wonderLedgerHtml, timelineHtml, type HallEntry } from './scoreUi';
import {
  unlockedUnits,
  TECH_CATEGORY_LABEL,
  unlockedBuildings,
  canProduce,
  getTechLayout,
  techNodeState,
  unlockSummary,
  estimateResearchTurns,
  advanceResearchGoal,
  techPathTo,
  nextGoalStep,
  adviseResearch,
  ensureResearching,
  availableTechs,
  costWhenReached,
  getTech,
  leadsTo,
  effectBlurb,
  TECH_NODE_W,
  TECH_NODE_H,
} from '../game/tech';
import { scheduleThumbShrink, thumbShrinkDebug } from './thumbShrink';
import { hasSave, latestSave, listSaves, unsavedNewer, setSaveThumbProvider, scheduleSaveMigration, saveStoreDebug, slotProblem, QUICK_SLOT, scenarioAutoKey } from '../game/save';
import { sdiGuard, nukeVictim } from '../game/nukes';
import {
  showSpaceship,
  showSaves,
  refreshSavesInPlace,
  prewarmSaveThumbs,
  clearSaveNameDraft,
  spaceFlights,
  renderLogTab,
  bindLogTab,
  renderCitiesTab,
  bindCitiesTab,
  renderMilitaryTab,
  bindMilitaryTab,
  logTarget,
  citySupportRows,
  govEffectRows,
  fmtYear,
  setSaveLoadError,
  type LogFilter,
  type CitySortKey,
} from './screens';
import { areAtWar, relationLabel, ceasefireLeftText, attitudeLabel, effectiveAttitude, reputationLabel, reputationOf, traitLabels, LEADER_TRAITS, type DiploEventKind } from '../game/diplomacy';
import { screenCovered } from './covered';
import { installMapShield, mapShieldBlocks, mapShieldBlocksFollowUp, mapShieldCovers, noteSurfaceAutoClosed } from './mapShield';
import { giftAmounts, showDiploMeeting, showDiploMeetingOn, showNextDiploEvent, debugQueueDiploEvent, attitudeParts, attitudeTone, warConsequence } from './diplomacyUi';
import { heraldPreroll } from './herald';
import { playArrivalOnce, noticeAiLaunches } from './launchUi';
import { animateEndScreen } from './endAnim';
import { unitFrameIndex, tintedSheetURL, cityFrame, artId, type AssetPack } from './assets';
import { MapRenderer, TILE_W, TILE_H } from './renderer';
import { glyph } from './glyphs';
import { bindTabOverflow } from './tabScroll';
import { emptyState } from './emptyState';
import { citizenSrc } from './eraArt';
import { playExit, watchEnter } from './motion';
import { confirmAction, confirmDialog, lapseUnlessHovered, TWO_STEP_ARM_MS } from './confirm';
import { cityNavHtml, unitsPresentHtml, foodBoxHtml, bindCityExtras } from './cityscreen-extras';
import { cityViewButtonHtml, bindCityViewButton } from './cityView';
import { pediaLineHtml, bindPediaLinks, handleHotkey, optionsExtrasHtml, bindOptionsExtras, aboutHtml, discoveryPediaHtml } from './commands';
import { installMenus, toggleMenuPanel } from './menus';
import { Moments, reduceMotion, MOMENT_CLICK_GRACE_MS } from './moments';

/** When the last pointer press began (PROD-DIALOG-CLICK-GRACE); -1 before any. */
let lastPointerDownAt = -1;
let pointerTracking = false;
function trackPointerDowns(): void {
  if (pointerTracking || typeof document === 'undefined') return;
  pointerTracking = true;
  document.addEventListener('pointerdown', () => (lastPointerDownAt = performance.now()), true);
  document.addEventListener('mousedown', () => (lastPointerDownAt = performance.now()), true);
}
import { Notifications, notifKindFor } from './notify';
import { townStripHtml, bindTownStrip } from './townStrip';
import { watchWindows, tag as tagWindow } from './windows';
import { momentsOptionsHtml, bindMomentsOptions } from './momentsOptions';
import { installMoveTracking, applyOpeningZoom, viewTap, viewHover, view } from './mapview';
import { startCombatBeat } from './combatBeat';
import { renderOverview, renderAttitudeTab, renderTradeTab, renderIntelTab, renderCasualties, bindReportCommon } from './reports';
import { quitFlow, saveThumbnail, evictedNote } from './saves2';
import { checkTutorial, firstRunHelpOn, setFirstRunHelp } from './tutorial';
import { decorateAdvice, productionAdvice } from './advice';
import { maybeAutoEndTurn } from './autoEnd';
import { mountUnitStack } from './unitStack';
import { TIPS, tipsEnabled as tipsOn, setTipsEnabled as setTipsOn, tipSeen, markTipSeen, type TipId } from './tips';
import { foodKeptOnGrowth, growthBlocker, canGrow, civBuildingMaintenance, calcCityYield, foodNeeded, workedTiles, toggleWorkedTile, ensureWorkedTiles, hydrateCity, coerceCityArray, coerceArrayProp, asArray, setScienceRate, setLuxRate, updateHappiness, normalizedRates, isInDisorder, idleCitizens, addSpecialist, cycleSpecialist, ensureSpecialistsShape, specialistCount, cityBuildingMaintenance, canSellBuilding, sellBuildingRefund, tileBaseYield, tileImprovementAdds, previewYieldIfToggle, cityTileFlags, hooverPowers, assignSpecialistFromLand, starveTurnsLeft, tileWorkBlock } from '../game/economy';
import { plural, nounFor, aOrAn, wasWere, hasHave, unitCount, unitPlural, isPluralName } from '../game/plural';
import { eraName } from '../game/techFlavor';
import type { Tile, GameLogEntry, City, CivState } from '../game/types';
import { treasuryBroke, brokeFixes } from '../game/council';
import { GOVERNMENTS, availableGovernments, getGovernment, governmentLabel, commonwealthWarUnrest, celebrationName, rulerTitle, selectableGovernments, maxRate as govMaxRate, revolutionAnarchyTurns } from '../game/government';
import { citySupplies, cityDemands, commodityName, commodityKnown, routesOf } from '../game/trade';
import { cityPollution, warmingRisk } from '../game/pollution';
import { techTempleRelief, techHappyFlat, techAttackBonus, techDefenseBonus } from '../game/techBonuses';
import * as combatMod from '../game/combat';
import { buildAdvisorReports, ownedCities, ownedUnits, type AdvisorLink, type AdvisorLine } from '../game/advisors';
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
import { signed, minus } from '../game/numfmt';


const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.5;
type SpyActionId = import('../game/espionage').SpyAction;

/** Name of what Pillage would destroy (pillageInfo target id). */
function pillageLabel(target: string | null): string {
  const names: Record<string, string> = {
    farmland: 'farmland',
    irrigation: 'irrigation',
    mine: 'mine',
    fortress: 'fortress',
    airbase: 'airbase',
    rail: 'railroad',
    road: 'road',
  };
  return target ? names[target] ?? target : 'improvement';
}
type AdvisorTab = 'overview' | 'cities' | 'military' | 'casualties' | 'attitude' | 'trade' | 'intel' | 'score' | 'log';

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
  20: 'Merchant fleets — harbours, trade and hired blades.',
  21: 'Plains riders — swift horsemen and wide hunting grounds.',
};

const DIFFICULTY_OPTIONS: { id: Difficulty; label: string; hint: string }[] = [
  { id: 'chieftain', label: 'Chieftain', hint: 'Forgiving AI' },
  { id: 'warlord', label: 'Warlord', hint: 'Balanced' },
  { id: 'prince', label: 'Prince', hint: 'Sharp AI' },
  { id: 'king', label: 'King', hint: 'Brutal AI' },
  { id: 'emperor', label: 'Emperor', hint: 'AI builds 20% cheaper' },
  { id: 'deity', label: 'Deity', hint: 'AI builds 40% cheaper' },
];

/** New Game → World: Civ II "Customize World" options (see WorldOptions in types.ts). */
type WorldKey = keyof WorldChoice;
const WORLD_FIELDS: { key: WorldKey; label: string; options: { id: string; label: string; hint: string }[] }[] = [
  {
    key: 'landmass',
    label: 'Land Mass',
    options: [
      { id: 'small', label: 'Small', hint: 'About 30% land. Crowded, more sea.' },
      { id: 'normal', label: 'Normal', hint: 'About 40% land.' },
      { id: 'large', label: 'Large', hint: 'About half the world is land.' },
    ],
  },
  {
    key: 'landform',
    label: 'Land Form',
    options: [
      { id: 'archipelago', label: 'Archipelago', hint: 'Many islands. Ships matter early.' },
      { id: 'varied', label: 'Varied', hint: 'Continents of mixed size, plus islands.' },
      { id: 'continents', label: 'Continents', hint: 'Two or three large continents.' },
      { id: 'pangaea', label: 'Pangaea', hint: 'One supercontinent. Wars start by land.' },
    ],
  },
  {
    key: 'climate',
    label: 'Climate',
    options: [
      { id: 'arid', label: 'Arid', hint: 'More desert and plains, fewer rivers.' },
      { id: 'normal', label: 'Normal', hint: 'Balanced rainfall.' },
      { id: 'wet', label: 'Wet', hint: 'Forest, jungle and swamp. More rivers.' },
    ],
  },
  {
    key: 'temperature',
    label: 'Temperature',
    options: [
      { id: 'cool', label: 'Cool', hint: 'Wider tundra and polar ice.' },
      { id: 'temperate', label: 'Temperate', hint: 'Earth-like climate bands.' },
      { id: 'warm', label: 'Warm', hint: 'Wider tropics, little ice.' },
    ],
  },
  {
    key: 'age',
    label: 'Age',
    options: [
      { id: '3', label: '3 billion years', hint: 'Young: rugged mountain ranges, many hills.' },
      { id: '4', label: '4 billion years', hint: 'Balanced relief.' },
      { id: '5', label: '5 billion years', hint: 'Old: worn down, more plains and grassland.' },
    ],
  },
];
const WORLD_RANDOM_HINT = 'Picked at random when the world is made.';

const MAP_SIZE_OPTIONS: { id: MapSize; label: string; hint: string }[] = [
  { id: 'tiny', label: 'Tiny', hint: 'Duel / quick' },
  { id: 'small', label: 'Small', hint: 'Compact' },
  { id: 'medium', label: 'Medium', hint: 'Standard' },
  { id: 'large', label: 'Large', hint: 'Epic map' },
  { id: 'classic_small', label: 'Classic Small', hint: 'Civ II, 2,000 tiles' },
  { id: 'classic_normal', label: 'Classic Normal', hint: 'Civ II, 4,000 tiles' },
  { id: 'classic_large', label: 'Classic Large', hint: 'Civ II, 9,000 tiles (slower turns)' },
  { id: 'custom', label: 'Custom…', hint: '1,000–10,000 tiles' },
];

/** New Game → Rules (Civ II "Customize Rules"). */
const RULE_OPTIONS: { key: string; label: string; hint: string; disabled?: boolean; checked?: boolean }[] = [
  { key: 'bloodlust', label: 'Bloodlust', hint: 'No spaceships: conquest is the only victory.' },
  { key: 'simplifiedCombat', label: 'Simplified Combat', hint: 'No hit points or firepower: one roll decides each fight.' },
  { key: 'accelerated', label: 'Accelerated Startup', hint: 'Every civ starts with 3 Settlers and 4 early advances.' },
  { key: 'noRestart', label: "Don't Restart Eliminated Players", hint: 'A destroyed civilization stays gone (by default a new one of its colour may rise before 1000 AD).' },
  { key: 'flatWorld', label: 'Flat World', hint: 'Map edges are hard. Off: the world is round and wraps east–west.' },
];

const GROUP_LABEL: Record<string, string> = {
  white: 'White', green: 'Green', blue: 'Blue', yellow: 'Yellow', cyan: 'Cyan', orange: 'Orange', purple: 'Purple', red: 'Red',
};


/** Human-readable production id (unit / building / wonder), never snake_case keys. */
function productionDisplayName(prodId: string | null | undefined): string {
  if (!prodId) return 'Idle';
  return (
    UNIT_TYPES.find((u) => u.id === prodId)?.name ??
    BUILDINGS.find((b) => b.id === prodId)?.name ??
    prodId
  );
}

function wonderFrameSx(id: string): number {
  return wonderSpriteX(id);
}


const esc = (s: string): string => escAttr(String(s));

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

/** Movement points in Civ thirds: 1.333 → "1 ⅓", 0.667 → "⅔". */
export function fmtMoves(m: number): string {
  const v = Math.max(0, Math.round((Number(m) || 0) * 3) / 3);
  const whole = Math.floor(v + 1e-6);
  const thirds = Math.round((v - whole) * 3);
  const frac = thirds === 1 ? '⅓' : thirds === 2 ? '⅔' : '';
  if (!whole) return frac || '0';
  return frac ? `${whole} ${frac}` : String(whole);
}

/** Non-null game accessor for small helpers. */
function g0(app: { game: import('../game/game').Game | null }): import('../game/game').Game {
  return app.game!;
}

function capitalizeTerrain(t: string): string {
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

/** Plain-language tile modifiers: special, improvement, river, road. */
function tileModifiers(tile: Tile): { special: string | null; mods: string[] } {
  const special = activeSpecial(tile)?.name ?? null;
  const mods: string[] = [];
  if (tile.improvement === 'irrigation') mods.push('irrigated');
  else if (tile.improvement === 'farmland') mods.push('farmland');
  else if (tile.improvement === 'mine') mods.push('mined');
  else if (tile.improvement === 'fortress') mods.push('fortress');
  if (tile.river && tile.terrain !== 'river') mods.push('river');
  if (tile.rail) mods.push('railroad');
  else if (tile.road) mods.push('road');
  if (tile.pollution) mods.push('polluted');
  return { special, mods };
}

/** "Plains · irrigated · road" (text). */
function tilePlainText(tile: Tile): string {
  const { special, mods } = tileModifiers(tile);
  return [capitalizeTerrain(tile.terrain), special, ...mods].filter(Boolean).join(' · ');
}

/** "Plains · irrigated · road" (HTML, terrain + special emphasised). */
function tilePlainLabel(tile: Tile): string {
  const { special, mods } = tileModifiers(tile);
  return [
    `<span class="cg-d-name">${capitalizeTerrain(tile.terrain)}</span>`,
    special ? `<span class="cg-d-sp">${special}</span>` : '',
    ...mods,
  ]
    .filter(Boolean)
    .join(' · ');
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

/**
 * Real, differing ratings from each government's rules (not the legacy multipliers,
 * which are equal for most governments). `good` = favourable for the player.
 */
function govRatings(gov: import('../game/types').GovernmentDef): { label: string; level: 'Low' | 'Med' | 'High'; good: boolean; why: string }[] {
  const corr: 'Low' | 'Med' | 'High' = gov.corruptionCap >= 0.6 ? 'High' : gov.corruptionCap <= 0.15 ? 'Low' : 'Med';
  const trade: 'Low' | 'Med' | 'High' = gov.tradeBonus ? 'High' : gov.tilePenalty ? 'Low' : 'Med';
  const order: 'Low' | 'Med' | 'High' = gov.noUnhappy || (gov.martialLawMax > 0 && gov.unhappyPerAggressor === 0) ? 'High' : gov.unhappyPerAggressor >= 2 ? 'Low' : gov.unhappyPerAggressor > 0 ? 'Low' : 'Med';
  const growth: 'Low' | 'Med' | 'High' = gov.raptureGrow ? 'High' : gov.tilePenalty ? 'Low' : 'Med';
  return [
    { label: 'Corruption', level: corr, good: corr === 'Low', why: `up to ${Math.round(gov.corruptionCap * 100)}% of trade` },
    { label: 'Trade', level: trade, good: trade === 'High', why: gov.tradeBonus ? '+1 trade on trade tiles' : gov.tilePenalty ? '−1 on yields above 2' : 'no tile bonus' },
    { label: 'Order', level: order, good: order === 'High', why: gov.noUnhappy ? 'no unhappy citizens' : gov.martialLawMax ? 'martial law, no unrest from units abroad' : 'units abroad and war cause unrest' },
    { label: 'Growth', level: growth, good: growth === 'High', why: gov.raptureGrow ? 'celebrating cities grow each turn' : gov.tilePenalty ? 'tile penalty slows growth' : 'normal' },
  ];
}

function govPips(level: 'Low' | 'Med' | 'High'): string {
  const n = level === 'High' ? 3 : level === 'Med' ? 2 : 1;
  return `<span class="gov-pips" data-level="${level.toLowerCase()}" aria-label="${level}">${'●'.repeat(n)}<span class="gov-pips-empty">${'○'.repeat(3 - n)}</span></span>`;
}

/** Government titles the player may rename on New Game (GEN-19): id, label, default. */
const TITLE_GOVS: [string, string, string][] = [
  ['anarchy', 'Anarchy', 'Mr.'],
  ['autocracy', 'Despotism', 'Emperor'],
  ['monarchy', 'Monarchy', 'King'],
  ['collective', 'Communism', 'Premier'],
  ['creed', 'Fundamentalism', 'High Priest'],
  ['senate', 'Republic', 'Consul'],
  ['commonwealth', 'Democracy', 'President'],
];



export { researchCostText } from '../game/researchText';
import { researchCostText } from '../game/researchText';

/** Tech tree detail: the progress row's time left (∞ when no beakers come in). */
function techProgEta(turns: number | null): string {
  if (turns === null) return '';
  return Number.isFinite(turns) ? plural(turns, 'turn') : '∞ turns';
}

/** How an advance came to the player, for the discovery card, toast and stack. */
function techGainHow(x: PlayerTechGain): string {
  const from = x.from !== undefined && CIVS[x.from] ? `the ${CIVS[x.from]!.name}` : 'abroad';
  switch (x.via) {
    case 'bought': return `bought from ${from}`;
    case 'traded': return `traded with ${from}`;
    case 'gift': return `a gift from ${from}`;
    case 'surrender': return `surrendered by ${from}`;
    case 'seized': return `seized from ${from}`;
    case 'stolen': return `stolen from ${from}`;
    case 'archive': return 'from the Archive of Ages';
    case 'village': return 'from a village';
    default: return 'a free advance';
  }
}

/**
 * CITY-LOST-DESTROYED-TEXT: the City lost footnote says what the engine actually did.
 * A capture or revolt disbands the city's units and hands its wonders to the new owner
 * (applyCaptureBuildingRules keeps them); a razed size-1 city takes its wonders with it
 * (destroyCity adds them to lostWonders: never rebuilt); a civil war hands the breakaway
 * cities over whole, units and wonders included.
 */
/**
 * POSTGAME-ELIMINATION-NO-SCREEN: the end-screen copy for a player wiped out after playing
 * on: how they fell (lead), the result that was already stored (who won, how and when) and
 * the timeline line. HTML-escaped.
 */
export function eliminationCopy(
  g: Game,
  elim: NonNullable<Game['playerEliminated']>,
  v: NonNullable<Game['victory']>,
  final: { score: number; year: number; turn: number }
): { lead: string; result: string; milestone: string } {
  const pid = g.config.playerCivId;
  const when = `${fmtYear(elim.year)} (turn ${elim.turn})`;
  const by = typeof elim.byCivId === 'number' ? CIVS[elim.byCivId]?.name : undefined;
  const how = elim.lastCity
    ? `${elim.lastCity}, your last city, ${by ? `fell to the ${by}` : 'was lost'} in ${when}.`
    : `Your last cities and settlers were gone by ${when}.`;
  const lead = `You have been eliminated. ${how}`;
  const kind: Record<string, string> = { conquest: 'a conquest', science: 'a science', score: 'a time', wonder: 'a wonder' };
  const decidedAt = `${fmtYear(final.year)} (turn ${final.turn})`;
  const winner = v.winnerCivId === pid ? 'you' : `the ${CIVS[v.winnerCivId]?.name ?? 'rivals'}`;
  const outcome =
    v.type === 'eliminated'
      ? `your civilization was destroyed in ${decidedAt}`
      : v.type === 'retired'
      ? `you retired in ${decidedAt}${v.winnerCivId === pid ? ', leading history' : `, with the ${CIVS[v.winnerCivId]?.name ?? 'rivals'} leading history`}`
      : `${winner} won ${kind[v.type] ?? 'a'} victory in ${decidedAt}`;
  // B195: our fall WAS the conquest (the last rival standing took our last city): say so
  // plainly, as Civ II does, not "The game was already decided … Type: conquest".
  const sameFall = v.type === 'conquest' && v.winnerCivId !== pid && final.turn === elim.turn;
  const result = sameFall
    ? `The ${CIVS[v.winnerCivId]?.name ?? 'rivals'} conquered the world in ${decidedAt}. Your final score of ${final.score} stands.`
    : `The game was already decided: ${outcome}. That result and your final score of ${final.score} stand.`;
  const milestone = `The ${CIVS[pid]?.name ?? 'player'} were eliminated${elim.lastCity ? ` (${elim.lastCity} fell)` : ''}`;
  return { lead: esc(lead), result: esc(result), milestone };
}

/**
 * SPACE-DEFEAT-TEXT: what a defeat screen says when the player lost without falling. A
 * science defeat (a rival's colony ship landed) leaves the civilization standing, so it is
 * not "Your civilization has fallen." Plain text (callers escape).
 */
export function defeatLead(g: Game, v: NonNullable<Game['victory']>): string {
  if (v.type !== 'science') return v.message.replace(/<[^>]+>/g, '');
  const def = CIVS[v.winnerCivId];
  return `The ${def?.adjective ?? 'rival'} colony ship reached the Far Star first. The space race is lost.`;
}

/**
 * MILESTONE-SCIENCE-VICTORY-ON-DEFEAT: the end-screen milestone for the result. A rival's
 * landing stored before this fix read "…reached the Far Star — Science Victory!".
 */
export function resultMilestoneText(g: Game, v: NonNullable<Game['victory']>): string {
  const plain = v.message.replace(/<[^>]+>/g, '');
  if (v.type !== 'science' || v.winnerCivId === g.config.playerCivId) return plain;
  const def = CIVS[v.winnerCivId];
  return `The ${def?.adjective ?? 'rival'} colony ship reached the Far Star — the ${def?.name ?? 'rivals'} won the space race.`;
}

export function defeatLine(g: Game, v: NonNullable<Game['victory']>): string {
  const pid = g.config.playerCivId;
  const name = CIVS[v.winnerCivId]?.name ?? 'rivals';
  const mine = g.cities.filter((c) => c.civId === pid).length;
  const stand = mine ? ` Your ${plural(mine, 'city', 'cities')} still ${mine === 1 ? 'stands' : 'stand'}.` : '';
  switch (v.type) {
    case 'science':
      return `The ${name} won the space race.${stand}`;
    case 'score':
    case 'retired':
      return `The ${name} lead history.${stand}`;
    case 'wonder':
      return `The ${name} won a wonder victory.${stand}`;
    default:
      return 'Your civilization has fallen.';
  }
}

export function cityLossFootnotes(messages: string[]): string[] {
  const notes: string[] = [];
  const add = (n: string) => {
    if (!notes.includes(n)) notes.push(n);
  };
  for (const m of messages) {
    if (/ was destroyed by /.test(m)) add('Units supported by the city are disbanded, and any wonders in it are lost for ever.');
    else if (/^Civil war!/.test(m)) add('The breakaway cities keep their wonders, and the units in or supported by them join the rebels.');
    else add('Units supported by a lost city are disbanded, and its wonders pass to the new owner.');
  }
  return notes;
}

/** EVENTS-UNDER-YOUR-ORDERS (b224): Log lines that record an order the player gave. */
const ORDER_LINE = / disbanded(?: in |\.)| (?:begins|will begin) | founded!$| awake\.$| on sentry duty\.$| fortif(?:y|ies|ied)\b|\bGoto\b| rehomed?\b| joins | helps build | sold\b| bought\b| producing | hurried\b|[Pp]illag| unloads?\b| lands\b| boards?\b|^Trade route:| sold in | now home(?:d)? |^Production in |switched to /;

/** REPORT-POPUP-EATS-MAP-CLICKS (b224): how long a fresh report lets clicks through. */
const REPORT_ARM_MS = 350;

/** TOAST-IN-REPORT (b222): order refusals said as a toast, kept off the turn report. */
const TRANSIENT_REFUSAL = /^(?:No moves left\b|Not available\.|Cannot work here\.|Disembark first\.|Only (?:Settlers|Engineers)\b|No pollution here\.|Cannot (?:irrigate|mine|improve|change terrain|build a fortress)\b|[A-Z][a-z]+ (?:already present|tech required|required for)\b|Build a road first\.|Already irrigated\.|Irrigation needs\b|Move into one of your cities to rehome\.|This unit cannot attack\.)/;

/** DISBAND-CONFIRM-TIMEOUT: how long a first Disband press stays armed. */
const DISBAND_ARM_MS = TWO_STEP_ARM_MS;
/** SETTLER-JOIN-CITY-NO-CONFIRM: how long a first Join City tap waits for the second. */
const JOIN_ARM_MS = TWO_STEP_ARM_MS;
/** b183 JOIN-TOAST-SHORT: the "grows to size" confirmation outlasts the 1.8s default. */
const JOIN_DONE_TOAST_MS = 4000;
/** BUY-CONFIRM-WINDOW-SHORT: the touch Buy tap-again window (same as Disband). */
const BUY_ARM_MS = TWO_STEP_ARM_MS;
/** DISBAND-CONFIRM-TOAST: the toast shown on the first Disband press. */
const isDisbandArmHint = (t: string) => t.startsWith('Disband again (tap, or Shift+D)');

/** QUEUE-AFTER-COINAGE-ETA: Coinage is a perpetual build; queued items wait until the player changes it. */
const COINAGE_QUEUE_NOTE = 'Coinage never finishes; change the build to start it';

/** Autosave-warning strips whose height is tracked (STRIP-UNDER-TURN-REPORT). */
const saveWarnObserved = new WeakSet<HTMLElement>();

// FORTIFY-SECOND-CLICK-LOST (b182-6): 600 ms after the hand-off (~1 s after the first press)
// also ate deliberate second presses at the same spot; only a true double press is dropped now.
const ACT_ADVANCE_GUARD_MS = 250;


/** A tech's blurb for this player: Philosophy says so once its free advance is gone. */
/** A tech's unlock line for this player (tree tooltips, Unlocks section, Civilopedia). */
function techUnlockText(g: Game | null | undefined, tech: TechDef, text: string): string {
  return (tech.id === 'philosophy' && g?.philosophyFirstNote?.()) || text;
}
function techBlurb(g: Game | null | undefined, tech: TechDef): string {
  return (tech.id === 'philosophy' && g?.philosophyFirstNote?.()) || effectBlurb(tech);
}

/** HOF-NEW-ENTRY-ON-REPLAY (b216): whether this game's ending added its Hall of Fame row. */
const hallAddedBy = new WeakMap<object, { id: string; score: number; added: boolean }>();

export class App {
  root: HTMLElement;
  assets: AssetPack;
  game: Game | null = null;
  renderer: MapRenderer | null = null;
  /** Ceremonies, the turn transition and map beats (moments.ts). */
  moments: Moments = new Moments(this);
  screen: 'title' | 'newgame' | 'playing' | 'city' | 'tech' | 'diplomacy' | 'victory' | 'defeat' | 'gov' | 'advisors' | 'pedia' | 'science-picker' | 'production-picker' | 'space' | 'saves' | 'tax' =
    'title';
  /** Spaceship launch needs a confirming second press. */
  launchArmed = false;
  /** Save screen two-tap confirms ("save:key" / "del:key"). */
  saveArmed: string | null = null;
  advisorTab: AdvisorTab = 'overview';
  logFilter: LogFilter = 'all';
  citySort: { key: CitySortKey; dir: 'asc' | 'desc' } = { key: 'size', dir: 'desc' };
  /** City screen: show the happiness breakdown panel. */
  moodOpen = false;
  /** City screen: last tapped/hovered radius tile (detail line). */
  cityTileFocus: { cityId: number; dx: number; dy: number } | null = null;
  /** City screen: the focused tile was previewed by a tap and awaits a second tap / Confirm. */
  cityTilePending = false;
  /**
   * PICKER-PLUS-SCROLL-RESET: until this time (performance.now) taps on the city work grid
   * are ignored: a queue tap rebuilds the city screen, and a stray / compat click from the
   * same touch must never land on a tile (it opened 'Stop working: becomes Entertainer').
   */
  cityGridGuardUntil = 0;
  /** City screen: show yield pips on unworked tiles too (planner view). */
  cityShowAllYields = (() => {
    try {
      return localStorage.getItem('epoch-ii-citygrid-all') === '1';
    } catch {
      return false;
    }
  })();
  keys = new Set<string>();
  /** SAVE-NAME-FAST-TYPING: last Tab / pointer press, and the element it focused right after. */
  private focusIntentAt = -1e9;
  private deliberateFocusEl: Element | null = null;
  /** Tech tree scrollport offsets (R-01); applied as scrollLeft/scrollTop. */
  techTreePanX = 0;
  techTreePanY = 0;
  techHideDiscovered = false;

  /**
   * Tree cost text: today's cost for researchable/current advances; for a locked one the
   * cost once its prerequisites are learned (marked "≥": a floor, since other advances
   * learned first raise it; no "~" per play84), so it no longer shows the flat
   * price every next advance shares; "—" for advances already known.
   */
  treeCostLabel(civ: CivState, techId: string): string {
    const g = this.game!;
    const state = techNodeState(civ, techId);
    if (state === 'discovered') return '—';
    if (state !== 'locked') return String(g.researchCost(civ, techId));
    const c = costWhenReached(civ, techId, (cv, id) => g.researchCost(cv, id));
    return c === null ? '—' : `≥${c}`;
  }
  techSelectedId: string | null = null;
  techFocusEdges = true;
  techHoverId: string | null = null;
  /** Tech tree scale (pinch / buttons); null = auto (smaller on phones). */
  techZoom: number | null = null;
  /** Phone tech sheet: expanded (true) or peeking at its header (false). */
  techSheetOpen = false;
  /** Phone tech toolbar: rates / filters unfolded. */
  techSettingsOpen = false;
  /** After a node tap: scroll it clear of the sheet. */
  techRevealSelected = false;
  techTreeCentered = false;
  /** GEN-01 / MAP-16: world picked by "Start on Premade World" (used by the next New Game). */
  premadeWorld: PremadeWorld | null = null;
  newGameOpts = {
    mapSize: 'small' as MapSize,
    difficulty: 'warlord' as Difficulty,
    civId: 0,
    opponents: 3,
    barbarians: 'restless' as BarbarianLevel,
    seed: Math.floor(Math.random() * 1e9),
    world: { ...DEFAULT_WORLD } as WorldChoice,
    leaderName: '',
    leaderFemale: false,
    tribeName: '',
    tribeAdjective: '',
    cityStyle: '' as '' | 'bronze' | 'classical' | 'fareast' | 'medieval',
    customTitles: {} as Record<string, string>,
    opponentCivs: [] as number[],
    rules: {} as Record<string, boolean>,
    customDims: { w: 60, h: 40 },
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
  /** True once any map pointer event arrived (lastPointerType is then real). */
  sawPointer = false;

  /** Word hints for touch ("tap") or mouse ("click"). */
  usesTouch(): boolean {
    if (this.sawPointer) return this.lastPointerType !== 'mouse';
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    return coarse || (typeof window !== 'undefined' && 'ontouchstart' in window) || this.isCompact();
  }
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
  /**
   * GOTO-CONFIRM-CLICKTHROUGH: the Goto / attack banner owns its rectangle. `rect` is where it
   * stood when one of its controls was last pressed; map presses there are swallowed until
   * `until`, so the second tap of a quick double tap (or a double click) on Go / Cancel never
   * lands on the map that the hidden banner just uncovered.
   */
  bannerShield: { rect: { left: number; top: number; right: number; bottom: number }; until: number } | null = null;

  /** True when a map press at (x, y) belongs to the Goto / attack banner, not the map. */
  overMapBanner(x: number, y: number): boolean {
    const inside = (r: { left: number; top: number; right: number; bottom: number }) => x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4;
    const hint = this.root.querySelector('[data-testid="goto-hint"]') as HTMLElement | null;
    if (hint && !hint.classList.contains('hidden')) {
      const r = hint.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && inside(r)) return true;
    }
    const sh = this.bannerShield;
    if (sh && performance.now() < sh.until && inside(sh.rect)) return true;
    return false;
  }

  gotoPreview: null | {
    unitId: number;
    /** Tapped tile (confirm = same tile again). */
    x: number;
    y: number;
    /** Goto destination (beside the target for foreign cities / enemies). */
    gx: number;
    gy: number;
    intent: { x: number; y: number } | null;
  } = null;
  /** Disband needs a second tap within a short window. */
  disbandArmedId: number | null = null;
  /** A mouse / touch press is down (DISBAND-CANCEL-RACES-CONFIRM). */
  pointerIsDown = false;
  /** DISBAND-CONFIRM-DROPPED (b210): the unit a press on an armed Confirm will disband. */
  disbandPress: number | null = null;
  joinPress: number | null = null;
  sciencePickerReopenQueued = false;
  disbandTickAt = 0;
  joinClickSwallowUntil = 0;
  disbandClickSwallowUntil = 0;
  /** REPORT-SUMMARY-REPEATS (b226): advisor warnings standing when the last report was built. */
  advisorWarnShown = new Set<string>();
  /** STALE-WARN-BADGE (b228): each standing warning in the last report, and the turn it first showed. */
  reportWarnSince = new Map<string, number>();
  reportWarnGame: unknown = null;
  /** REPEAT-STOP-EVERY-TURN (b228): the unit each idle city last said it stops repeating. */
  repeatStopSaid = new Map<number, string>();
  repeatStopGame: unknown = null;
  advisorWarnGame: unknown = null;
  /** UPKEEP-WARN-REPEATS (b208): the at-risk warning each city last showed, and on which turn. */
  /**
   * TAX-SHIFT-TOAST (b212): a Science or Luxury slider that moves the tax rate says so, from
   * every slider (the Science screen's too, which QA's 60→50→60 never toasted).
   */
  toastTaxShift(taxWas: number, what: 'science' | 'luxuries', next?: { tax: number; sci: number }): void {
    const civ = this.game?.playerCiv;
    if (!civ) return;
    const tax = next ? next.tax : 10 - civ.scienceRate - civ.luxRate;
    const sci = next ? next.sci : civ.scienceRate;
    if (tax === taxWas) return;
    if (tax > taxWas) this.showToast(`Tax rises to ${tax * 10}%: it takes the share ${what} gave up.${sci <= 0 ? ' Science is at 0%: research stops.' : ''}`);
    else this.showToast(`Tax falls to ${tax * 10}%: it gives its share to ${what}.`);
  }

  /** STARVE-WARN-REPEATS (b212): last starvation warning said per city (cause, turn). */
  starveSeen = new Map<number, { key: string; turn: number }>();
  upkeepRiskSeen = new Map<number, { text: string; turn: number }>();
  /** SETTLER-JOIN-CITY-NO-CONFIRM: the Settlers whose Join City was tapped once. */
  joinArmedId: number | null = null;
  /** b230 C: when the armed Join lapses, so its button counts down like Disband's. */
  joinArmUntil = 0;
  joinArmLabel(): string {
    const left = Math.ceil((this.joinArmUntil - performance.now()) / 1000);
    return left >= 1 ? `Confirm (${left}s)` : 'Confirm?';
  }
  joinArmTimer: number | null = null;
  joinOpenedSheet = false;
  clearJoinArm(): void {
    if (this.joinArmTimer !== null) window.clearTimeout(this.joinArmTimer);
    this.joinArmTimer = null;
    this.joinArmedId = null;
    this.joinOpenedSheet = false;
  }
  disbandArmTimer: number | null = null;
  /** DISBAND-CONFIRM-TIMEOUT: when the armed Disband lapses, and the 1 s countdown ticker. */
  disbandArmUntil = 0;
  disbandArmTick: number | null = null;
  /** The More sheet was opened by arming Disband (Shift+D) and folds when the arm lapses. */
  disbandOpenedSheet = false;
  /** Turn report entries shown after End Turn. */
  turnReportTimer: number | null = null;
  /** Touch long-press → Goto (mirrors right-click). */
  longPressTimer: ReturnType<typeof setTimeout> | null = null;
  longPressFired = false;
  /** Settler Improve submenu open */
  improveMenuOpen = false;
  /** Cheat panel's Pick on map (screen 'cheat-pick'): the next map press picks a tile. */
  tilePick: ((x: number, y: number) => void) | null = null;
  tilePickPointer: number | null = null;
  /** Map target mode for paradrop / air rebase (next tap picks the tile). */
  /** Map targeting: paradrop zone, airbase, or landing tile for cargo (`unitId` = the ship). */
  cityCamReturn: { x: number; y: number; atX: number; atY: number } | null = null;
  actAdvanceGuard: { action: string; at: number; unitId: number } | null = null;
  lastBarAction: string | null = null;
  targetMode: null | { kind: 'paradrop' | 'rebase' | 'unload' | 'airlift'; unitId: number; targets: { x: number; y: number }[]; cargoId?: number } = null;
  /** Touch combat preview: first tap shows odds, second tap on the same tile attacks. */
  pendingAttack: null | { unitId: number; x: number; y: number } = null;
  /** Upgrade needs a confirming second press (shows the gold cost). */
  upgradeArmedId: number | null = null;
  /** Phone action bar sub-sheet (Build ▸ / More ▸). */
  actionSheet: 'build' | 'more' | null = null;
  actionSheetUnit: number | null = null;

  /** Phone / small-tablet layout (matches the compact CSS breakpoint). */
  isCompact(): boolean {
    return typeof matchMedia === 'function' && matchMedia('(max-width: 699px), (max-height: 500px)').matches;
  }
  coachDismissed = false;
  cityProdTab: 'units' | 'buildings' | 'wonders' = 'units';
  /** The city the catalogue tab was last chosen for (a new city re-checks unit support). */
  cityProdTabFor: number | null = null;
  /** City screen v2: the tab shown on narrow layouts (task 20). */
  cityTab: 'production' | 'citizens' | 'buildings' | 'units' = 'production';
  /** City screen v2: the production catalogue is open (Change), or forced open while Idle. */
  cityCatalogPref = false;
  cityCatalog = false;
  cityOpenId: number | null = null;
  pediaCategory: PediaCategory | 'all' = 'units';
  pediaQuery = '';
  pediaSelectedId: string | null = null;
  spyMenuOpen = false;
  toastTimer: number | null = null;
  combatFeedbackTimer: number | null = null;
  /** Right-edge notification stack (task 25). */
  notifs: Notifications | null = null;
  shownCombatFeedbackSeq = 0;
  shownFeedbackSeqs = new Set<number>();
  combatFeedbackRetry: number | null = null;
  /** Blocking Science picker gate while researching is null and techs are available. */
  sciencePickerGate = false;
  sciencePickerSelected: string | null = null;
  sciencePickerDiscovered: string | null = null;
  /** Open picker after city modal closes (first city founded). */
  pendingSciencePickerAfterCity = false;
  /** Production picker open after Idle complete; Close/Esc may defer (leave Idle). */
  productionPickerGate = false;
  /** b182-6: cities whose production box was closed (✕/Esc) this turn → turn. Menu ▸ End Turn does not reopen it. */
  prodDeferredTurn = new Map<number, number>();
  /** Turn each player city was first left with nothing in production (IDLE-CITY-REMINDER). */
  idleSince = new Map<number, number>();
  productionPickerCityId: number | null = null;
  /** Log-once flag for NEXTIDLE repair catch (never spam console). */
  productionPickerFinishedName: string | null = null;
  /** Engine-supplied picker heading (e.g. "X completed by the Chinese in Y; Z must choose…"). */
  productionPickerLead: string | null = null;
  productionPickerSelected: string | null = null;
  /** When the production picker last opened fresh (PROD-DIALOG-CLICK-GRACE). */
  productionPickerOpenedAt = 0;
  productionPickerTab: 'units' | 'buildings' | 'wonders' = 'units';

  constructor(root: HTMLElement, assets: AssetPack) {
    this.root = root;
    this.assets = assets;
    installPointerDebug(this);
    try {
      this.coachDismissed = localStorage.getItem('epoch-ii-coach-dismissed') === '1';
    } catch {
      this.coachDismissed = false;
    }
    window.addEventListener('keydown', (e) => {
      // NEXT-UNIT-AFTER-HOTKEY (b178): the key that gives an order (F, …) reaches this window
      // listener first; the root's "player acted" cancel below must not drop the hop it armed.
      this.orderKeyEvent = e;
      this.onKeyDown(e);
    }, true);
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    // SAVE-NAME-FAST-TYPING: remember which element the player focused themselves (Tab or a
    // press) so Enter / Space on a button that a rebuild or focus slip landed on is not a click.
    window.addEventListener('pointerdown', () => (this.focusIntentAt = performance.now()), true);
    window.addEventListener('pointerdown', () => (this.pointerIsDown = true), true);
    for (const t of ['pointerup', 'pointercancel'] as const) window.addEventListener(t, () => window.setTimeout(() => (this.pointerIsDown = false), 0), true);
    window.addEventListener('blur', (e) => {
      if (e.target === window) this.pointerIsDown = false;
    });
    // PANEL-X-CLICKTHROUGH-MAP: one guard for every panel over the map (mapShield.ts).
    installMapShield((t) => t instanceof HTMLCanvasElement && t.id === 'map-canvas');
    window.addEventListener(
      'focusin',
      (e) => (this.deliberateFocusEl = performance.now() - this.focusIntentAt < 500 && e.target instanceof Element ? e.target : null),
      true
    );
    // Every save (quick, slot, autosave, named) carries a minimap thumbnail for its card.
    setSaveThumbProvider(() => saveThumbnail(this));
    // SAVE-STORAGE-FULL: upgrade an older save store (smaller bodies, thumbnails out of the
    // index) in the background; an open Save/Load list then shows the freed space.
    (window as unknown as { __epochSaveStore: typeof saveStoreDebug }).__epochSaveStore = saveStoreDebug;
    // b183 SAVE-STORAGE-RACE: update in place (meter, sizes, pictures); a full rebuild here
    // could land right after Save/Load opens and pull its controls out from under a tap.
    scheduleSaveMigration(() => refreshSavesInPlace(this));
    // THUMB-HALF-SIZE: older 180x120 thumbnails are re-encoded at 90x60 in idle slices.
    (window as unknown as { __epochThumbShrink: typeof thumbShrinkDebug }).__epochThumbShrink = thumbShrinkDebug;
    scheduleThumbShrink(() => {
      // THUMB-DONE-RERENDER-LONGTASK: an open Save/Load updates in place (meter, sizes,
      // changed pictures), never a rebuild of every card.
      refreshSavesInPlace(this);
      prewarmSaveThumbs();
    });
    // THUMBS-BLACK-ON-REOPEN: the cards' pictures are decoded before Save/Load first opens.
    setTimeout(() => prewarmSaveThumbs(), 2500);
  }

  start(): void {
    const params = new URLSearchParams(location.search);
    const scenario = params.get('scenario');
    const hasSlot = (k: string): boolean => {
      try {
        return localStorage.getItem(k) !== null;
      } catch {
        return false;
      }
    };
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
    // ARENA-URL-RESUME (b180) / AUTOSAVE-SHARED-ACROSS-GAMES (b181): the arena starts once;
    // ?scenario=arena becomes ?resume=arena, and a reload resumes the arena's own autosave
    // (never the main Continue). ?scenario=tiny keeps restarting on reload.
    const resumeArena = params.get('resume') === 'arena';
    if (scenario === 'arena' || resumeArena) {
      const key = scenarioAutoKey('arena');
      const resumed = resumeArena && scenario !== 'arena' && hasSlot(key) && this.loadFromSlot(key);
      if (!resumed) {
        this.startGame({ mapSize: 'tiny', difficulty: 'chieftain', playerCivId: 0, seed: 42, scenario: 'arena', barbarians: 'off' });
        this.game?.autosave();
      }
      try {
        params.delete('scenario');
        params.set('resume', 'arena');
        history.replaceState(history.state, '', `${location.pathname}?${params.toString()}${location.hash}`);
      } catch {
        /* history blocked: keep the URL */
      }
      return;
    }
    this.showTitle();
  }

  showTitle(): void {
    this.screen = 'title';
    // Title v2 (DIRECTION §10, mock title-desktop): full-bleed splash, left scrim, logo plate,
    // Continue as the one brass primary (with save details), everything else as quiet rows.
    const m = hasSave() ? latestSave() : null;
    const saves = m ? listSaves().length : 0;
    const ago = (t: number): string => {
      if (!t) return '';
      const min = Math.max(0, Math.round((Date.now() - t) / 60000));
      if (min < 1) return 'saved just now';
      if (min < 60) return `saved ${min} min ago`;
      const h = Math.round(min / 60);
      if (h < 24) return `saved ${h} h ago`;
      const d = Math.round(h / 24);
      return `saved ${d} day${d === 1 ? '' : 's'} ago`;
    };
    const crest = m ? CIVS[m.civId]?.color ?? '#4a78b8' : '#4a78b8';
    // STARTUP-LOADS-STALE-GAME: the last game played could not be saved (storage full), so
    // Continue opens the save list instead of quietly resuming an older save.
    const unsaved = m ? unsavedNewer() : null;
    const contMeta = unsaved
      ? [`${unsaved.civName} Turn ${unsaved.turn} was not saved (storage full)`, `latest save: Turn ${m!.turn}`].map((x) => escAttr(x)).join(' · ')
      : m
      ? [m.civName, `Turn ${m.turn}`, fmtYear(m.year), ago(m.date)].filter(Boolean).map((x) => escAttr(String(x))).join(' · ')
      : '';
    const item = (testid: string, g: string, label: string, hint: string, extra = '') =>
      `<button type="button" data-testid="${testid}" class="title-item"${extra}>${glyph(g)}<span class="title-item-label">${label}</span>${hint ? `<span class="title-item-hint">${hint}</span>` : ''}</button>`;
    this.root.innerHTML = `
      <div class="screen title-screen" data-testid="title-screen">
        <div class="title-vista" aria-hidden="true">
          <div class="title-parallax title-layer-splash"></div>
          <div class="title-vista-vignette"></div>
        </div>
        <div class="title-frame">
          <div class="title-frame-body">
            <div class="title-logo-stack">
              <img class="title-banner" data-testid="title-banner" src="./assets/title_banner.png" alt="" width="732" height="160" />
              <h1 class="game-title game-title--quiet">EPOCH II</h1>
            </div>
            <p class="subtitle">Build an empire to stand the test of time.</p>
            <div class="title-logo-rule" aria-hidden="true"></div>
            <nav class="title-menu" aria-label="Main menu">
              <button type="button" data-testid="btn-continue" class="btn btn--primary btn--lg title-continue"${m ? '' : ' disabled hidden'}${unsaved ? ' data-unsaved="1"' : ''}>
                <span class="title-crest" style="--crest:${crest}" aria-hidden="true">${glyph('crown')}</span>
                <span class="title-continue-lines"><span class="title-continue-label">Continue</span><span class="menu-sub">${contMeta}</span></span>
                ${glyph('chevron', 'glyph title-continue-go')}
              </button>
              ${
                m
                  ? item('btn-new', 'plus', 'New Game', 'choose a civilization')
                  : `<button type="button" data-testid="btn-new" class="btn btn--primary btn--lg title-continue title-new-primary">${glyph('plus')}<span class="title-continue-lines"><span class="title-continue-label">New Game</span><span class="menu-sub">choose a civilization</span></span>${glyph('chevron', 'glyph title-continue-go')}</button>`
              }
              ${item('btn-title-load', 'scroll', 'Load Game', saves ? `${saves} save${saves === 1 ? '' : 's'}` : 'no saves yet', m ? '' : ' disabled')}
              ${item('btn-tiny', 'sword', 'Tiny Duel', 'a 30-minute skirmish')}
              ${item('btn-hof', 'crown', 'Hall of Fame', 'the great rulers')}
              ${item('btn-premade', 'map', 'Premade World', 'a world or saved-game file', ' title="A world file or an exported saved game"')}
              <div class="title-menu-row">
                ${item('btn-options', 'settings', 'Options', '')}
                ${item('btn-credits', 'pedia', 'Credits', '')}
              </div>
            </nav>
          </div>
        </div>
        <p class="ip-note title-foot">Original art and design. Not affiliated with Civilization or MicroProse.</p>
        <div class="title-modal-host" data-testid="title-modal-host" hidden></div>
      </div>`;
    watchEnter(this.root.querySelector('[data-testid="title-modal-host"]'));
    this.wireTitleModalA11y(this.root.querySelector('[data-testid="title-modal-host"]'));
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
      if (unsavedNewer()) {
        this.showSaves(true);
        return;
      }
      const m = latestSave();
      this.loadFromSlot(m?.key);
    });
    this.root.querySelector('[data-testid="btn-title-load"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiOpenModal();
      this.showSaves(true);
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
    this.root.querySelector('[data-testid="btn-premade"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiClick();
      pickWorldFile(this, (w) => {
        this.premadeWorld = w;
        this.showNewGame();
      });
    });
    this.root.querySelector('[data-testid="btn-options"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiOpenModal();
      this.openTitleOptions();
    });
    this.root.querySelector('[data-testid="btn-hof"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.showHallOfFame();
    });
    this.root.querySelector('[data-testid="btn-credits"]')!.addEventListener('click', () => {
      unlockAudio();
      sfxUiOpenModal();
      this.openTitleCredits();
    });
  }

  private titleModalOpener: HTMLElement | null = null;

  /**
   * Title-screen windows (Options, Credits, Load Game, Hall of Fame) share one host. Each
   * becomes a real modal dialog (role, aria-modal, labelled by its title bar), takes focus
   * when it opens and hands it back to the opener when it closes (play84); Esc closes it
   * (escCloseTitleModal).
   */
  wireTitleModalA11y(host: HTMLElement | null): void {
    if (!host || typeof MutationObserver === 'undefined') return;
    let open = false;
    new MutationObserver(() => {
      const dlg = host.hidden ? null : host.querySelector<HTMLElement>('[role="dialog"], .modal, .win');
      if (dlg) {
        dlg.setAttribute('role', 'dialog');
        dlg.setAttribute('aria-modal', 'true');
        const title = dlg.querySelector<HTMLElement>('.civ2-titlebar .title-text, .win__title, h2');
        if (title) {
          const want = dlg.getAttribute('aria-labelledby');
          if (!title.id) title.id = want && !document.getElementById(want) ? want : 'title-modal-title';
          dlg.setAttribute('aria-labelledby', title.id);
          dlg.removeAttribute('aria-label');
        }
        if (!open) {
          open = true;
          const a = document.activeElement as HTMLElement | null;
          this.titleModalOpener = a && a !== document.body && !host.contains(a) ? a : null;
        }
        if (!dlg.contains(document.activeElement)) {
          const first =
            dlg.querySelector<HTMLElement>('.menu-btn-primary:not([disabled]), .btn--primary:not([disabled]), [data-testid$="-done"]') ??
            dlg.querySelector<HTMLElement>('button:not([disabled])');
          if (first) first.focus({ preventScroll: true });
          else {
            dlg.tabIndex = -1;
            dlg.focus({ preventScroll: true });
          }
        }
      } else if (open) {
        open = false;
        const back = this.titleModalOpener;
        this.titleModalOpener = null;
        if (back?.isConnected) back.focus({ preventScroll: true });
      }
    }).observe(host, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  }

  /** Esc on the title screen closes the open window through its own close button. */
  escCloseTitleModal(): boolean {
    const host = this.root.querySelector('[data-testid="title-modal-host"]') as HTMLElement | null;
    if (!host || host.hidden || !host.firstElementChild) return false;
    if (this.root.querySelector('.confirm-layer')) return false;
    const x = host.querySelector<HTMLElement>('.modal-x, [data-testid$="-close"]');
    if (x) x.click();
    else this.closeTitleModal();
    return true;
  }

  closeTitleModal(): void {
    const host = this.root.querySelector('[data-testid="title-modal-host"]') as HTMLElement | null;
    if (!host) return;
    playExit(host);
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
                <input name="opt-music-vol" data-testid="opt-music-vol" type="range" min="0" max="100" value="${musicVol}" />
              </label>
              <label class="options-row">
                <span>Sound effects</span>
                <button type="button" data-testid="opt-mute-sfx" class="menu-btn secondary" aria-pressed="${sfxMuted}">${sfxMuted ? 'Muted' : 'On'}</button>
              </label>
              <label class="options-row">
                <span>SFX volume</span>
                <input name="opt-sfx-vol" data-testid="opt-sfx-vol" type="range" min="0" max="100" value="${sfxVol}" />
              </label>
            </div>
            <div class="title-menu horizontal-menu">
              <button type="button" data-testid="btn-options-done" class="menu-btn menu-btn-primary">Done</button>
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
            ${aboutHtml()}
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
    // A custom tribe (GEN-19) from the last game must not rename the civ list.
    applyTribeNames({ playerCivId: -1 });
    const o = this.newGameOpts;
    const civOptions = PLAYABLE_CIVS;
    const selected = CIVS[o.civId] ?? civOptions[0]!;
    const oppMax = maxOpponents();
    // Civ II: 3..7 civilizations in all, one per colour group (GEN-09).
    const oppChoices = Array.from({ length: oppMax - MIN_OPPONENTS + 1 }, (_, i) => i + MIN_OPPONENTS);
    const leaderFor = (c: (typeof CIVS)[number], female: boolean) => (female ? c.leaderFemale : c.leaderMale);
    const barbLevels = Object.keys(BARBARIAN_LEVEL_LABELS) as BarbarianLevel[];
    const sel = (v: string, cur: string) => (v === cur ? 'selected' : '');
    this.root.innerHTML = `
      <div class="screen ng2 ds" data-testid="newgame-screen">
        <div class="ng2__layout">
          <section class="ng2__leader" aria-label="Your civilization">
            <div class="t-eyebrow ng2__eyebrow">Choose your people</div>
            <div class="ng2__carousel">
              <button type="button" class="btn btn--icon" data-testid="btn-civ-prev" aria-label="Previous civilization" title="Previous civilization">${glyph('chevleft')}</button>
              <div class="ng2__arch" data-testid="civ-arch" style="--civ-color:${selected.color}; --civ-dark:${selected.colorDark}">
                <div class="civ-portrait" data-testid="civ-portrait" data-civ="${selected.id}" style="--civ-color:${selected.color}; --civ-dark:${selected.colorDark}">
                  <div class="civ-portrait-inner" role="img" aria-label="Portrait of ${esc(o.leaderName.trim() || leaderFor(selected, o.leaderFemale))}">
                    <img class="civ-portrait-img" data-testid="civ-portrait-img" alt="" decoding="async" />
                    <span class="leader-hair" aria-hidden="true"></span>
                  </div>
                  <div class="civ-portrait-label">${esc(o.leaderName.trim() || leaderFor(selected, o.leaderFemale))}</div>
                  <div class="civ-portrait-civ">${selected.name}</div>
                </div>
              </div>
              <button type="button" class="btn btn--icon" data-testid="btn-civ-next" aria-label="Next civilization" title="Next civilization">${glyph('chevron')}</button>
            </div>
            <h2 class="t-h1 ng2__name" data-testid="ng-civ-name">${esc(selected.name)}</h2>
            <p class="t-h3 ng2__leadername" data-testid="ng-leader-name">${esc(leaderFor(selected, o.leaderFemale))}</p>
            <div class="ng2__chips" data-testid="ng-trait-chips"></div>
            <p class="t-speech ng2__blurb civ-trait" data-testid="civ-trait">${CIV_TRAIT_BLURBS[selected.id] ?? selected.adjective + ' civilization.'}</p>
            <dl class="ng2__profile civ-profile" data-testid="civ-profile"></dl>
          </section>
          <section class="win s-parch ng2__win" aria-label="Game settings">
            <header class="win__head s-oak"><h1 class="win__title">New Game</h1><span class="win__meta">Civ II rules</span></header>
            <div class="win__body">
              <div class="ng2__grid form-grid">
                <label class="field full">Civilization
                  <select name="sel-civ" data-testid="sel-civ">
                    ${civOptions.map((c) => `<option value="${c.id}" ${c.id === o.civId ? 'selected' : ''}>${esc(leaderFor(c, o.leaderFemale))} — ${esc(c.name)}</option>`).join('')}
                  </select>
                </label>
                <label class="field">Leader name
                  <input name="input-leader" data-testid="input-leader" type="text" maxlength="24" autocomplete="off" value="${esc(o.leaderName)}" placeholder="${esc(leaderFor(selected, o.leaderFemale))}" />
                </label>
                <label class="field">Gender
                  <select name="sel-gender" data-testid="sel-gender">
                    <option value="m" ${o.leaderFemale ? '' : 'selected'}>Male</option>
                    <option value="f" ${o.leaderFemale ? 'selected' : ''}>Female</option>
                  </select>
                </label>
                <label class="field">City style
                  <select name="sel-city-style" data-testid="sel-city-style">
                    <option value="" ${o.cityStyle ? '' : 'selected'}>${CITY_STYLE_LABELS[defaultCityStyle(selected.id)]} (civ default)</option>
                    ${(['bronze', 'classical', 'fareast', 'medieval'] as const).map((st) => `<option value="${st}" ${o.cityStyle === st ? 'selected' : ''}>${CITY_STYLE_LABELS[st]}</option>`).join('')}
                  </select>
                </label>
                <details class="field full ng2__tribe" data-testid="ng-tribe">
                  <summary>Tribe name and titles</summary>
                  <div class="form-grid">
                    <label class="field">Tribe name
                      <input name="input-tribe" data-testid="input-tribe" type="text" maxlength="24" autocomplete="off" value="${esc(o.tribeName)}" placeholder="${esc(selected.name)}" />
                    </label>
                    <label class="field">Adjective
                      <input name="input-tribe-adj" data-testid="input-tribe-adj" type="text" maxlength="24" autocomplete="off" value="${esc(o.tribeAdjective)}" placeholder="${esc(selected.adjective)}" />
                    </label>
                    ${TITLE_GOVS.map(([id, , def]) => `<label class="field">${id === 'anarchy' ? 'Anarchy' : getGovernment(id as GovernmentId).name} title
                      <input name="input-title-${id}" data-testid="input-title-${id}" data-title="${id}" type="text" maxlength="16" autocomplete="off" value="${esc(o.customTitles[id] ?? '')}" placeholder="${def}" />
                    </label>`).join('')}
                  </div>
                </details>
                ${this.premadeWorld ? `<div class="field full ng2__premade" data-testid="ng-premade">Premade world: <strong>${esc(this.premadeWorld.name ?? 'Untitled')}</strong> (${this.premadeWorld.width}×${this.premadeWorld.height}${this.premadeWorld.wrap ? ', round' : ', flat'}) <button type="button" class="btn btn--ghost btn--sm" data-testid="btn-premade-clear">Random world instead</button></div>` : ''}
                <label class="field">Difficulty
                  <select name="sel-diff" data-testid="sel-diff">
                    ${DIFFICULTY_OPTIONS.map((d) => `<option value="${d.id}" ${sel(d.id, o.difficulty)}>${d.label} — ${d.hint}</option>`).join('')}
                  </select>
                </label>
                <label class="field">Map size
                  <select name="sel-size" data-testid="sel-size" ${this.premadeWorld ? 'disabled title="The premade world sets the size"' : ''}>
                    ${MAP_SIZE_OPTIONS.map((m) => `<option value="${m.id}" ${sel(m.id, o.mapSize)}>${m.label} — ${m.hint}</option>`).join('')}
                  </select>
                </label>
                <div class="custom-size-row ${o.mapSize === 'custom' ? '' : 'hidden'}" data-testid="custom-size">
                  <label class="field">Width <input name="input-map-w" data-testid="input-map-w" type="number" min="${CUSTOM_MAP_LIMITS.minSide}" max="${CUSTOM_MAP_LIMITS.maxSide}" value="${o.customDims.w}" /></label>
                  <label class="field">Height <input name="input-map-h" data-testid="input-map-h" type="number" min="${CUSTOM_MAP_LIMITS.minSide}" max="${CUSTOM_MAP_LIMITS.maxSide}" value="${o.customDims.h}" /></label>
                  <small class="world-hint" data-testid="custom-size-hint"></small>
                </div>
                <label class="field">Opponents
                  <select name="sel-opponents" data-testid="sel-opponents">
                    ${oppChoices.map((n) => `<option value="${n}" ${n === o.opponents ? 'selected' : ''}>${n}</option>`).join('')}
                  </select>
                </label>
                <label class="field">Barbarians
                  <select name="sel-barbarians" data-testid="sel-barbarians">
                    ${barbLevels.map((b) => `<option value="${b}" ${sel(b, o.barbarians)}>${BARBARIAN_LEVEL_LABELS[b]}</option>`).join('')}
                  </select>
                </label>
              </div>
              <details class="ng2__more" data-testid="world-details">
                <summary>World — land, climate, age</summary>
                <fieldset class="world-options" data-testid="world-options">
                  <legend class="world-legend">World</legend>
                  <div class="ng2__grid">
                    ${WORLD_FIELDS.map((f) => {
                      const cur = String(o.world[f.key] ?? DEFAULT_WORLD[f.key]);
                      const hint = cur === 'random' ? WORLD_RANDOM_HINT : f.options.find((x) => x.id === cur)?.hint ?? '';
                      return `<label class="world-field">${f.label}
                      <select name="sel-${f.key}" data-testid="sel-${f.key}" data-world="${f.key}">
                        ${f.options.map((x) => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''}>${x.label}</option>`).join('')}
                        <option value="random" ${cur === 'random' ? 'selected' : ''}>Random</option>
                      </select>
                      <small class="world-hint" data-hint-for="${f.key}">${hint}</small>
                    </label>`;
                    }).join('')}
                  </div>
                  <div class="world-actions">
                    <button type="button" class="btn btn--secondary world-btn" data-testid="btn-world-random">Randomize</button>
                    <button type="button" class="btn btn--ghost world-btn" data-testid="btn-world-default">Defaults</button>
                  </div>
                </fieldset>
              </details>
              <details class="ng2__more" data-testid="rules-details">
                <summary>Rules — Bloodlust, combat, start</summary>
                <fieldset class="world-options rules-options" data-testid="rules-options">
                  <legend class="world-legend">Rules</legend>
                  <div class="rules-grid">
                    ${RULE_OPTIONS.map(
                      (r) => `<label class="rule-field${r.disabled ? ' is-disabled' : ''}" title="${esc(r.hint)}">
                        <input name="rule-${r.key}" type="checkbox" data-rule="${r.key}" data-testid="rule-${r.key}" ${(r.checked ?? !!o.rules[r.key]) ? 'checked' : ''} ${r.disabled ? 'disabled' : ''} />
                        <span class="rule-label">${r.label}</span>
                        <small class="world-hint">${esc(r.hint)}</small>
                      </label>`
                    ).join('')}
                  </div>
                </fieldset>
              </details>
              <details class="ng2__more opp-picker" data-testid="opp-picker">
                <summary>Choose opponents</summary>
                <div class="advanced-options-body">
                  <p class="advanced-hint">Civ II seats one civilization per colour group. Leave a seat on Random, or name a rival; a pick that clashes with a taken colour group is replaced at random.</p>
                  <div class="opp-grid" data-testid="opp-grid"></div>
                </div>
              </details>
              <details class="ng2__more advanced-seed advanced-options">
                <summary>Advanced — map seed</summary>
                <div class="advanced-options-body">
                  <label class="field">Map seed
                    <input name="input-seed" data-testid="input-seed" type="number" value="${o.seed}" />
                  </label>
                  <p class="advanced-hint">Same seed + settings reproduce the map layout. Leave default for a fresh world.</p>
                </div>
              </details>
            </div>
            <footer class="win__foot ng2__dock newgame-actions">
              <button type="button" data-testid="btn-back" class="btn btn--secondary">Cancel</button>
              <span class="spacer"></span>
              <button type="button" data-testid="btn-start" class="btn btn--primary btn--lg">Start Game</button>
            </footer>
          </section>
        </div>
      </div>`;
    const portrait = this.root.querySelector('[data-testid="civ-portrait"]') as HTMLElement;
    const civSel = this.root.querySelector('[data-testid="sel-civ"]') as HTMLSelectElement;
    const genderSel = this.root.querySelector('[data-testid="sel-gender"]') as HTMLSelectElement;
    const leaderInput = this.root.querySelector('[data-testid="input-leader"]') as HTMLInputElement;
    const oppSel = this.root.querySelector('[data-testid="sel-opponents"]') as HTMLSelectElement;
    const oppGrid = this.root.querySelector('[data-testid="opp-grid"]') as HTMLElement;
    const oppPicks: number[] = [...o.opponentCivs];
    const leaderShown = () => {
      const c = CIVS[Number(civSel.value)]!;
      return leaderInput.value.trim() || leaderFor(c, genderSel.value === 'f');
    };
    const refreshPortrait = () => {
      const c = CIVS[Number(civSel.value)]!;
      const leader = leaderShown();
      const styleDef = this.root.querySelector('[data-testid="sel-city-style"] option[value=""]');
      if (styleDef) styleDef.textContent = `${CITY_STYLE_LABELS[defaultCityStyle(c.id)]} (civ default)`;
      const tribeIn = this.root.querySelector('[data-testid="input-tribe"]') as HTMLInputElement | null;
      if (tribeIn) tribeIn.placeholder = c.name;
      const adjIn = this.root.querySelector('[data-testid="input-tribe-adj"]') as HTMLInputElement | null;
      if (adjIn) adjIn.placeholder = c.adjective;
      portrait.style.setProperty('--civ-color', c.color);
      portrait.style.setProperty('--civ-dark', c.colorDark);
      portrait.dataset.civ = String(c.id);
      portrait.querySelector('.civ-portrait-inner')!.setAttribute('aria-label', `Portrait of ${leader}`);
      portrait.querySelector('.civ-portrait-label')!.textContent = leader;
      leaderInput.placeholder = leaderFor(c, genderSel.value === 'f');
      // PLAYER-LEADER-NAME-IGNORED-IN-HUD: the civ list names the leader of the chosen gender.
      for (const opt of civSel.options) {
        const oc = CIVS[Number(opt.value)];
        if (oc) opt.textContent = `${leaderFor(oc, genderSel.value === 'f')} — ${oc.name}`;
      }
      const civName = portrait.querySelector('.civ-portrait-civ');
      if (civName) civName.textContent = c.name;
      const trait = this.root.querySelector('[data-testid="civ-trait"]');
      if (trait) trait.textContent = CIV_TRAIT_BLURBS[c.id] ?? `${c.adjective} civilization.`;
      // Leader carousel (DIRECTION §10): civ name, leader, trait chips, profile.
      const arch = this.root.querySelector('[data-testid="civ-arch"]') as HTMLElement | null;
      arch?.style.setProperty('--civ-color', c.color);
      arch?.style.setProperty('--civ-dark', c.colorDark);
      const nameEl = this.root.querySelector('[data-testid="ng-civ-name"]');
      if (nameEl) nameEl.textContent = c.name;
      const leaderEl = this.root.querySelector('[data-testid="ng-leader-name"]');
      if (leaderEl) leaderEl.textContent = leader;
      const p = LEADER_TRAITS[c.id];
      const word = (v: number, hi: string, mid: string, lo: string) => (v > 0 ? hi : v < 0 ? lo : mid);
      const temper = p
        ? [word(p.aggression, 'Aggressive', 'Measured', 'Peaceful'), word(p.expansion, 'Expansionist', 'Balanced', 'Perfectionist'), word(p.militarism, 'Arms-first', 'Pragmatic', 'Culture-first')]
        : [];
      const chips = this.root.querySelector('[data-testid="ng-trait-chips"]');
      if (chips) {
        chips.innerHTML = [`${GROUP_LABEL[c.group] ?? c.group} group`, ...temper]
          .map((t, i) => `<span class="chip${i === 0 ? ' chip--lapis' : ''}">${esc(t)}</span>`)
          .join('');
      }
      const prof = this.root.querySelector('[data-testid="civ-profile"]');
      if (prof) {
        const rivals = PLAYABLE_CIVS.filter((x) => x.group === c.group && x.id !== c.id).map((x) => x.name);
        prof.innerHTML = `
          <div><dt class="t-eyebrow">Colour</dt><dd><span class="civ-swatch" style="background:${c.color}"></span>${GROUP_LABEL[c.group] ?? c.group}${rivals.length ? ` — not with ${rivals.map(esc).join(' or ')}` : ''}</dd></div>
          <div><dt class="t-eyebrow">Leaders</dt><dd>${esc(c.leaderMale)} / ${esc(c.leaderFemale)}</dd></div>
          <div><dt class="t-eyebrow">Cities</dt><dd>${(CITY_NAMES[c.id] ?? []).slice(0, 4).map(esc).join(', ')}…</dd></div>`;
      }
      this.bindLeaderPortrait(portrait, c.id, leader);
      refreshOppGrid();
    };
    // Opponent picker (GEN-13): one select per seat; civs sharing the player's colour group are left out.
    const refreshOppGrid = () => {
      const me = CIVS[Number(civSel.value)]!;
      const n = Number(oppSel.value) || MIN_OPPONENTS;
      const pool = PLAYABLE_CIVS.filter((x) => x.group !== me.group);
      oppGrid.innerHTML = Array.from({ length: n }, (_, i) => {
        const cur = oppPicks[i];
        return `<label class="opp-seat">Rival ${i + 1}
          <select name="sel-opp-${i}" data-opp="${i}" data-testid="sel-opp-${i}">
            <option value="">Random</option>
            ${pool.map((x) => `<option value="${x.id}" ${cur === x.id ? 'selected' : ''}>${esc(x.name)} (${GROUP_LABEL[x.group] ?? x.group})</option>`).join('')}
          </select>
        </label>`;
      }).join('');
      oppGrid.querySelectorAll<HTMLSelectElement>('select[data-opp]').forEach((sel) => {
        sel.addEventListener('change', () => {
          const i = Number(sel.dataset.opp);
          oppPicks[i] = sel.value === '' ? NaN : Number(sel.value);
        });
      });
    };
    civSel.addEventListener('change', refreshPortrait);
    const stepCiv = (d: number) => {
      const ids = civOptions.map((x) => x.id);
      const i = ids.indexOf(Number(civSel.value));
      civSel.value = String(ids[(i + d + ids.length) % ids.length]);
      sfxUiClick();
      refreshPortrait();
    };
    this.root.querySelector('[data-testid="btn-civ-prev"]')!.addEventListener('click', () => stepCiv(-1));
    this.root.querySelector('[data-testid="btn-civ-next"]')!.addEventListener('click', () => stepCiv(1));
    genderSel.addEventListener('change', refreshPortrait);
    leaderInput.addEventListener('input', refreshPortrait);
    oppSel.addEventListener('change', refreshOppGrid);
    refreshPortrait();
    // Custom map size (MAP-04): width × height, 1,000–10,000 tiles.
    const sizeSel = this.root.querySelector('[data-testid="sel-size"]') as HTMLSelectElement;
    const customRow = this.root.querySelector('[data-testid="custom-size"]') as HTMLElement;
    const mapW = this.root.querySelector('[data-testid="input-map-w"]') as HTMLInputElement;
    const mapH = this.root.querySelector('[data-testid="input-map-h"]') as HTMLInputElement;
    const customHint = this.root.querySelector('[data-testid="custom-size-hint"]') as HTMLElement;
    const startBtn = this.root.querySelector('[data-testid="btn-start"]') as HTMLButtonElement;
    const refreshCustom = () => {
      const custom = sizeSel.value === 'custom';
      customRow.classList.toggle('hidden', !custom);
      const err = custom ? customMapError(Number(mapW.value), Number(mapH.value)) : '';
      customHint.textContent = custom ? err || `${(Number(mapW.value) * Number(mapH.value)).toLocaleString('en-US')} tiles.` : '';
      customHint.classList.toggle('is-error', !!err);
      startBtn.disabled = !!err;
    };
    sizeSel.addEventListener('change', refreshCustom);
    mapW.addEventListener('input', refreshCustom);
    mapH.addEventListener('input', refreshCustom);
    refreshCustom();
    const worldSels = Array.from(this.root.querySelectorAll<HTMLSelectElement>('select[data-world]'));
    const refreshWorldHint = (sel: HTMLSelectElement) => {
      const f = WORLD_FIELDS.find((x) => x.key === sel.dataset.world);
      const hint = this.root.querySelector(`[data-hint-for="${sel.dataset.world}"]`);
      if (!f || !hint) return;
      hint.textContent = sel.value === 'random' ? WORLD_RANDOM_HINT : f.options.find((x) => x.id === sel.value)?.hint ?? '';
    };
    for (const sel of worldSels) sel.addEventListener('change', () => refreshWorldHint(sel));
    // Randomize: every World option becomes "Random" (rolled from the game seed at start).
    this.root.querySelector('[data-testid="btn-world-random"]')!.addEventListener('click', () => {
      for (const sel of worldSels) {
        sel.value = 'random';
        refreshWorldHint(sel);
      }
    });
    this.root.querySelector('[data-testid="btn-world-default"]')!.addEventListener('click', () => {
      for (const sel of worldSels) {
        sel.value = String(DEFAULT_WORLD[sel.dataset.world as WorldKey]);
        refreshWorldHint(sel);
      }
    });
    this.root.querySelector('[data-testid="btn-back"]')!.addEventListener('click', () => {
      sfxUiCancel();
      this.showTitle();
    });
    this.root.querySelector('[data-testid="btn-premade-clear"]')?.addEventListener('click', () => {
      this.premadeWorld = null;
      sfxUiClick();
      this.showNewGame();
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
      const world = {} as Record<string, string | number>;
      for (const sel of worldSels) {
        const v = sel.value;
        world[sel.dataset.world!] = sel.dataset.world === 'age' && v !== 'random' ? Number(v) : v;
      }
      const worldChoice = world as unknown as WorldChoice;
      const leaderName = leaderInput.value.trim();
      const leaderFemale = genderSel.value === 'f';
      const tribeName = (this.root.querySelector('[data-testid="input-tribe"]') as HTMLInputElement | null)?.value.trim() ?? '';
      const tribeAdjective = (this.root.querySelector('[data-testid="input-tribe-adj"]') as HTMLInputElement | null)?.value.trim() ?? '';
      const cityStyle = ((this.root.querySelector('[data-testid="sel-city-style"]') as HTMLSelectElement | null)?.value ?? '') as '' | 'bronze' | 'classical' | 'fareast' | 'medieval';
      const customTitles: Record<string, string> = {};
      this.root.querySelectorAll<HTMLInputElement>('input[data-title]').forEach((inp) => {
        if (inp.value.trim()) customTitles[inp.dataset.title!] = inp.value.trim();
      });
      const rules: Record<string, boolean> = {};
      this.root.querySelectorAll<HTMLInputElement>('input[data-rule]').forEach((cb) => {
        if (cb.checked) rules[cb.dataset.rule!] = true;
      });
      const opponentCivs = oppPicks.slice(0, opponents).filter((x) => Number.isInteger(x));
      const customDims = { w: Number(mapW.value) || 60, h: Number(mapH.value) || 40 };
      if (mapSize === 'custom' && customMapError(customDims.w, customDims.h)) return;
      this.newGameOpts = { mapSize, difficulty, civId, opponents, barbarians, seed, world: worldChoice, leaderName, leaderFemale, tribeName, tribeAdjective, cityStyle, customTitles, opponentCivs: [...oppPicks], rules, customDims };
      this.startGame({
        mapSize,
        difficulty,
        playerCivId: civId,
        seed,
        opponents,
        barbarians,
        world: worldChoice,
        leaderName: leaderName || undefined,
        leaderFemale,
        tribeName: tribeName || undefined,
        tribeAdjective: tribeAdjective || undefined,
        customTitles: Object.keys(customTitles).length ? customTitles : undefined,
        cityStyle: cityStyle || undefined,
        premade: this.premadeWorld ?? undefined,
        opponentCivs: opponentCivs.length ? opponentCivs : undefined,
        rules: Object.keys(rules).length ? rules : undefined,
        customDims: mapSize === 'custom' ? customDims : undefined,
      });
      this.premadeWorld = null;
    });
  }

  startGame(config: GameConfig): void {
    const game = new GameClass(config);
    this.attachGame(game);
  }

  attachGame(game: Game): void {
    // Per-game UI feedback state: a new or loaded game starts its counters again.
    this.shownCombatFeedbackSeq = 0;
    this.shownFeedbackSeqs = new Set();
    this.aiFeedbackSeq = -1;
    this.shownNukeSeq = 0;
    this.midTurnTechNames.clear();
    this.techGainPickerPending = null;
    this.cityTileFocus = null;
    this.cityTileJustToggled = null;
    this.cityTilePending = false;
    this.starveSeen.clear();
    this.prodDeferredTurn.clear();
    this.idleSince.clear();
    this.warnLogFromTurn = (game as { turn?: number }).turn ?? 0;
    if (this.combatFeedbackTimer !== null) { window.clearTimeout(this.combatFeedbackTimer); this.combatFeedbackTimer = null; }
    this.upkeepRiskSeen.clear();
    this.sciencePickerGate = false;
    this.sciencePickerDiscovered = null;
    this.game = game;
    this.captureCombats(game);
    (window as unknown as { __epochGame: Game; __epochApp: App }).__epochGame = game;
    (window as unknown as { __epochApp: App }).__epochApp = this;
    const params = new URLSearchParams(location.search);
    if (params.get('autowin') === '1') {
      this.forceScienceVictory();
    }
    this.screen = game.screen === 'victory' || game.screen === 'defeat' ? game.screen : 'playing';
    installMoveTracking(this, game);
    applyOpeningZoom(this, game);
    this.moments.reset();
    this.reportLogMark = game.logEntries.length ? game.logEntries[game.logEntries.length - 1] : undefined;
    // b186 REPORT-REPEATS-LAST: everything already in the log has been seen.
    this.reportedLogs = new WeakSet(game.logEntries.filter((e) => e && typeof e === 'object'));
    this.mountPlayUI();
    this.moments.attach(game);
    // The first HUD render can change the map stage height (fonts, action bar); size the
    // canvas to it now so taps map to the right tile from the first frame, not one frame later
    // when the ResizeObserver catches up.
    const mapCanvas = this.root.querySelector('#map-canvas') as HTMLCanvasElement | null;
    if (mapCanvas) this.fitCanvas(mapCanvas);
    // Civ II opens with your first unit active: select it so its orders (Found City, …) are
    // on screen from the first frame instead of behind a "Next unit" tap.
    // New games only (turn 1, no scenario): loads and scenarios keep their saved selection.
    if (this.screen === 'playing' && game.turn <= 1 && !game.config.scenario && !game.selectedUnit() && !game.selectedCity()) {
      this.selectNextMovableUnit();
      this.updateHUD();
    }
    if (game.screen === 'victory' || game.screen === 'defeat') {
      this.showEndScreen();
    } else {
      playEraBed(game.playerInWar(), game.musicEra());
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
      <div id="game" class="play-root game-shell hud2" data-testid="play-screen" tabindex="0">
        <div class="game-main">
          <div class="map-stage">
            <canvas id="map-canvas" data-testid="map-canvas" width="1280" height="720"></canvas>
            <div class="goto-hint hidden" data-testid="goto-hint" role="status"></div>
            <div class="tile-info hidden" data-testid="tile-info" role="dialog" aria-label="Tile information"></div>
            <div class="units-sheet hidden" data-testid="units-here" role="dialog" aria-label="Units here"></div>
          </div>
        </div>
        <header class="hud-top" data-testid="hud">
          <button type="button" class="hud-menu-btn" data-testid="btn-menu" aria-label="Open menu" aria-expanded="false" aria-controls="hud-drawer" title="Menu">${glyph('menu')}</button>
          <div class="hud-civ" data-testid="hud-civ"></div>
          <div class="hud-stats">
            <span class="hud-stat-well hud-when-well">
              <span class="hud-year" data-testid="hud-year"></span>
              <span class="hud-turn" data-testid="hud-turn"></span>
            </span>
            <span class="hud-stat-well hud-gold-btn" data-testid="hud-gold" role="button" tabindex="0" aria-label="Tax rates"></span>
            <span class="hud-stat-well hud-science-btn" data-testid="hud-science" role="button" tabindex="0"></span>
            <span class="hud-stat-well hud-mood-well" data-testid="hud-mood" role="button" tabindex="0" aria-label="City moods"></span>
            <span class="hud-space hidden" data-testid="hud-space" role="button" tabindex="0"></span>
          </div>
          <div class="drawer-scrim" data-testid="drawer-scrim"></div>
          <nav class="hud-actions" id="hud-drawer" data-testid="hud-drawer" aria-label="Game menus">
            <div class="drawer-head">
              <span class="drawer-title">Epoch II</span>
              <button type="button" class="drawer-close" data-testid="btn-drawer-close" aria-label="Close menu">${glyph('close')}</button>
            </div>
            ${navBtn('btn-tech', 'tech', 'Science', 'Science — research, rates and tech tree', ' hud-nav-main', 'Science')}
            ${navBtn('btn-diplo', 'diplo', 'Diplomacy', 'Diplomacy — treaties and gifts', ' hud-nav-main', 'Diplomacy')}
            ${navBtn('btn-gov', 'gov', 'Government', 'Government — change civic order', ' hud-nav-main', 'Government')}
            ${navBtn('btn-advisors', 'advisors', 'Advisors', 'Advisors — empire reports', ' hud-nav-main', 'Advisors')}
            ${navBtn('btn-pedia', 'pedia', 'Pedia', 'Civilopedia — units, buildings, techs, governments', ' hud-nav-main', 'Pedia')}
            <div class="hud-file" data-testid="hud-file" role="group" aria-label="Game">
              ${navBtn('btn-save', 'save', 'Quick Save', 'Quick Save — overwrite your quick-save slot', ' hud-nav-compact')}
              ${navBtn('btn-load', 'load', 'Quick Load', 'Quick Load — return to your last quick save', ' hud-nav-compact')}
              ${navBtn('btn-saves', 'saves', 'Save / Load…', 'Save / Load — slots and autosaves', ' hud-nav-compact')}
              ${navBtn('btn-options', 'options', 'Options', 'Options — sound, music, hints', ' hud-nav-compact')}
              ${navBtn('btn-tax', 'trade', 'Tax Rates', 'Tax Rates — tax, luxury and science sliders', ' hud-nav-compact', 'Tax')}
              ${navBtn('btn-space', 'space', 'Space Race', 'Space Race — spaceship parts, launch and rival ships', ' hud-nav-compact', 'Space')}
              <button type="button" data-testid="btn-mute-sfx" class="hud-audio" title="Toggle sound effects"></button>
              <button type="button" data-testid="btn-mute-music" class="hud-audio" title="Toggle music"></button>
            </div>
          </nav>
        </header>
        <div class="save-warn-strip" data-testid="autosave-warning" role="alert" hidden>
          <span class="save-warn-ico" aria-hidden="true">${glyph('save')}</span>
          <span class="save-warn-text"><strong>Autosave is off: storage is full.</strong> <span class="save-warn-sub">Delete old saves in Save / Load to turn it back on.</span></span>
          <button type="button" class="btn btn--sm btn--secondary" data-testid="autosave-warning-open">Save / Load</button>
        </div>
        <div class="coach-strip" data-testid="coach-strip" hidden>
          <span class="coach-text coach-text-desk">Select · Move · RMB Goto · <kbd>B</kbd> found · <kbd>F</kbd> fortify · <kbd>Space</kbd> skip · <kbd>Tab</kbd> cycle · <kbd>Enter</kbd> next</span>
          <span class="coach-text coach-text-touch">Tap a unit, then tap next to it to move · tap far away to preview a route, tap again to go · pinch to zoom · long-press for tile info</span>
          <button type="button" data-testid="btn-coach-dismiss" class="coach-dismiss" title="Dismiss">Got it</button>
        </div>
        <div class="map-controls" data-testid="map-controls">
          <button type="button" class="map-ctl-zoom" data-testid="btn-zoom-in" title="Zoom in (+)" aria-label="Zoom in">${glyph('zoomin')}</button>
          <button type="button" class="map-ctl-zoom" data-testid="btn-zoom-out" title="Zoom out (−)" aria-label="Zoom out">${glyph('zoomout')}</button>
          <button type="button" data-testid="btn-center" title="Center on selection (C)" aria-label="Center on selection">${glyph('center')}</button>
          <button type="button" data-testid="btn-minimap-toggle" class="map-ctl-minimap" title="World map" aria-label="Toggle world map" aria-pressed="false">${glyph('map')}</button>
        </div>
        <div class="notif-stack hidden" data-testid="notif-stack" aria-label="Notifications" role="region"></div>
        <section class="hud-unit" data-testid="hud-unit-card" aria-label="Selection">
          <div class="unit-panel" data-testid="unit-panel"></div>
          <div class="action-bar" data-testid="action-bar">
            <div class="action-sheet-host hidden" data-testid="action-sheet-host"></div>
            <div class="action-summary" data-testid="action-summary"></div>
            <div class="action-row">
              <div class="action-scroll" data-testid="action-buttons" role="toolbar" aria-label="Unit orders"></div>
              <div class="action-more-slot" data-testid="action-more-slot"></div>
            </div>
          </div>
        </section>
        <button type="button" class="next-disc" data-testid="btn-endturn" data-state="endturn" title="End Turn (Enter)">
          <span class="next-disc-face">${glyph('endturn', 'glyph next-disc-glyph')}<span class="next-disc-label">End turn</span><span class="next-disc-sub"></span></span>
          <span class="next-disc-badge hidden" aria-hidden="true"></span>
        </button>
        <button type="button" class="end-anyway hidden" data-testid="btn-endturn-anyway" title="End the turn now; units left without orders wait (Shift+Enter)">End turn <kbd>⇧↵</kbd></button>
        <aside class="hud-mini" id="hud-side" data-testid="hud-side" aria-label="World map">
          <div class="hud-mini-head">
            <span class="hud-mini-title">World</span>
            <button type="button" class="hud-mini-x" data-testid="btn-minimap-collapse" aria-label="Close world map" title="Close world map">${glyph('close')}</button>
          </div>
          <div class="minimap-frame" data-testid="minimap-frame">
            <canvas id="minimap" data-testid="minimap" width="300" height="180"></canvas>
          </div>
        </aside>
        <div class="sr-only status-live" data-testid="status-bar"><span class="status-ticker" data-testid="log-panel" role="status" aria-live="polite"></span></div>
        <div class="turn-report hidden" data-testid="turn-report" role="status" aria-live="polite"></div>
        <div class="ui-toast hidden" data-testid="ui-toast" role="status"></div>
        <div class="coach-mark hidden" data-testid="coach-mark" role="note"><span class="coach-mark-text" data-testid="coach-mark-text"></span><button type="button" class="coach-mark-x" data-testid="coach-mark-x" aria-label="Dismiss tip">${glyph('close')}</button></div>
        <div class="combat-feedback hidden" data-testid="combat-feedback" role="status" aria-live="polite">
          <div class="combat-feedback-inner">
            <div class="combat-feedback-title">Combat</div>
            <div class="combat-feedback-match" data-testid="combat-feedback-match"></div>
            <div class="combat-feedback-powers" data-testid="combat-feedback-powers"></div>
            <div class="combat-feedback-outcome" data-testid="combat-feedback-outcome"></div>
            <div class="combat-feedback-dmg muted" data-testid="combat-feedback-dmg"></div>
          </div>
        </div>
        <div class="overlay hidden" data-testid="overlay"></div>
      </div>`;

    watchEnter(this.root.querySelector('[data-testid="overlay"]'));
    watchWindows(this.root.querySelector('[data-testid="overlay"]'));
    const canvas = this.root.querySelector('#map-canvas') as HTMLCanvasElement;
    this.renderer = new MapRenderer(canvas, this.assets);
    this.renderer.showGrid = this.prefs().showGrid;
    this.fitCanvas(canvas);
    this.restoreAudioPrefs();
    this.refreshAudioButtons();
    this.pointers.clear();
    this.pinch = null;
    this.clearGotoPreview();

    canvas.addEventListener('pointerdown', (e) => this.onMapPointerDown(e));
    // GOTO-CONFIRM-CLICKTHROUGH: remember where the banner stood when it was pressed (capture
    // phase, before Go / Cancel hide it), so a follow-up press there is not a map tap.
    const banner = this.root.querySelector('[data-testid="goto-hint"]') as HTMLElement | null;
    banner?.addEventListener(
      'pointerdown',
      () => {
        const r = banner.getBoundingClientRect();
        if (r.width > 0) this.bannerShield = { rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, until: performance.now() + 650 };
      },
      { capture: true }
    );
    canvas.addEventListener('pointermove', (e) => this.onMapPointerMove(e));
    canvas.addEventListener('pointerup', (e) => this.onMapPointerUp(e));
    canvas.addEventListener('pointerleave', () => {
      this.edgeMouse = null;
    });
    // Middle-click must not start the browser's autoscroll over the map.
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 1) e.preventDefault();
    });
    canvas.addEventListener('pointercancel', (e) => this.onMapPointerCancel(e));
    canvas.addEventListener('mousemove', (e) => {
      if (!this.mapDrag) this.onMapHover(e);
    });
    canvas.addEventListener('mouseleave', () => {
      if (this.renderer) {
        this.renderer.hoverX = -1;
        this.renderer.hoverY = -1;
        // PLAY86: the hover odds badge goes with the pointer (an armed touch attack stays).
        if (!this.pendingAttack) this.clearAttackPreview();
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
    let lastCompact = this.isCompact();
    let lastSlots = this.actionSlots();
    const onResize = () => {
      this.fitCanvas(canvas);
      const c = this.isCompact();
      const slots = this.actionSlots();
      if (c !== lastCompact || slots !== lastSlots) {
        lastCompact = c;
        lastSlots = slots;
        this.actionSheet = null;
        this.renderActionBar();
      }
    };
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
    this.watchHudFit();

    this.root.querySelector('[data-testid="btn-endturn"]')!.addEventListener('click', (ev) => {
      this.onEndTurnPressed(ev, 'header');
    });
    this.notifs = new Notifications(this);
    this.notifs.bind();
    this.root.querySelector('[data-testid="btn-minimap-collapse"]')?.addEventListener('click', (ev) => {
      this.setMinimapOpen(false, true);
      this.afterOrdersUi(ev);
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
      if (id === 'btn-drawer-close') return;
      this.closeDrawer();
    });
    this.root.querySelector('[data-testid="btn-options"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.showGameOptions();
    });
    this.installHudTips();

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
      this.setMinimapOpen(!this.minimapOpen, true);
      this.afterOrdersUi(ev);
    });
    const mini = this.root.querySelector('#minimap') as HTMLCanvasElement | null;
    mini?.addEventListener('click', (e) => this.onMinimapClick(e, mini));
    const sci = this.root.querySelector('[data-testid="hud-science"]') as HTMLElement | null;
    const openSci = () => {
      sfxUiClick();
      if (this.maybeShowSciencePicker()) return;
      // RESEARCH-TOOLTIP-PHONE: from the research chip, the phone tree opens with its Rates
      // panel unfolded, where progress, beakers / turn and why the ETA moves are spelled out.
      this.techRatesOnce = true;
      this.showTech();
    };
    sci?.addEventListener('click', openSci);
    const goldWell = this.root.querySelector('[data-testid="hud-gold"]') as HTMLElement | null;
    const openTax = () => {
      sfxUiClick();
      this.showTaxRates();
    };
    goldWell?.addEventListener('click', openTax);
    goldWell?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        openTax();
      }
    });
    this.root.querySelector('[data-testid="btn-tax"]')?.addEventListener('click', () => {
      this.closeDrawer?.();
      openTax();
    });
    sci?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        openSci();
      }
    });

    // NO-PANEL-DISBAND (b220): the unit card has its own Disband (same two-press confirm).
    this.root.querySelector('[data-testid="unit-panel"]')?.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest('[data-panel-disband]') as HTMLElement | null;
      if (!b) return;
      ev.stopPropagation();
      const g = this.game;
      const id = Number(b.dataset.panelDisband);
      if (!g || !g.units.some((x) => x.id === id && x.civId === g.config.playerCivId)) return;
      g.selectedUnitId = id;
      this.runUnitAction('disband', ev, b);
      this.updateHUD();
    });
    // Unit orders: one delegated handler for the action bar (desktop panel + phone bar)
    const actionBar = this.root.querySelector('[data-testid="action-bar"]') as HTMLElement;
    // DISBAND-CONFIRM-DROPPED (b210): Confirm commits on the press itself (pointerdown on the
    // armed button, pointerup anywhere), so a re-render that swaps the button node between
    // mousedown and mouseup (no click is then fired) can never drop it. The click that follows
    // is swallowed so it does not arm the next unit.
    actionBar.addEventListener('pointerdown', (ev) => {
      const b = (ev.target as HTMLElement).closest('[data-action="disband"]') as HTMLElement | null;
      const armedFor = b?.dataset.armedFor ? Number(b.dataset.armedFor) : null;
      // DISBAND-CONFIRM-REGRESSION (b219): a button still showing Confirm is a Confirm, even when
      // a throttled (background / screenshotted) tab has not yet run the 8 s expiry timer.
      this.disbandPress = b && ev.button === 0 && armedFor !== null && armedFor === this.disbandArmedId ? armedFor : null;
      // JOIN-CITY-CONFIRM-DEAD (b229): the armed "Join? Tap again" commits on the press too.
      const j = (ev.target as HTMLElement).closest('[data-action="join"][data-armed-for]') as HTMLElement | null;
      this.joinPress = j && ev.button === 0 ? Number(j.dataset.armedFor) : null;
    }, true);
    window.addEventListener('pointerup', (ev) => {
      const jid = this.joinPress;
      this.joinPress = null;
      if (jid !== null && ev.button === 0) {
        const g = this.game;
        const ju = g?.units.find((x) => x.id === jid && x.civId === g.config.playerCivId);
        if (g && ju) {
          this.joinClickSwallowUntil = performance.now() + 700;
          g.selectedUnitId = ju.id;
          const shown = this.root.querySelector<HTMLElement>(`[data-action="join"][data-armed-for="${jid}"]`) ?? undefined;
          this.runUnitAction('join', ev, shown);
          this.updateHUD();
        }
        return;
      }
      const id = this.disbandPress;
      this.disbandPress = null;
      if (id === null || ev.button !== 0 || id !== this.disbandArmedId) return;
      const g = this.game;
      const au = g?.units.find((x) => x.id === id && x.civId === g.config.playerCivId);
      if (!g || !au) return;
      this.disbandClickSwallowUntil = performance.now() + 700;
      g.selectedUnitId = au.id;
      // The pressed Confirm button goes along, so a lapsed-but-shown arm still confirms.
      const shown = this.root.querySelector<HTMLElement>(`[data-action="disband"][data-armed-for="${id}"]`) ?? undefined;
      this.runUnitAction('disband', ev, shown);
    }, true);
    actionBar.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      if (btn.dataset.action === 'disband' && performance.now() < this.disbandClickSwallowUntil) return;
      if (btn.dataset.action === 'join' && performance.now() < this.joinClickSwallowUntil) return;
      if (btn.getAttribute('aria-disabled') === 'true') {
        // Disabled-with-reason: explain instead of silently ignoring the tap.
        this.showToast(btn.dataset.reason || 'Not available.');
        this.showSheetReason(btn);
        this.afterOrdersUi(ev);
        return;
      }
      // FORTIFY-AUTOADVANCE-MISCLICK (b177-6): an order that hands the selection to the next
      // unit ignores a repeat of the same button for a moment, so a double press never gives
      // the next unit an order meant for the last.
      const act = btn.dataset.action!;
      const guard = this.actAdvanceGuard;
      if (guard && guard.action === act && performance.now() - guard.at < ACT_ADVANCE_GUARD_MS && this.game?.selectedUnitId !== guard.unitId) return;
      this.actAdvanceGuard = null;
      this.lastBarAction = act;
      this.runUnitAction(act, ev, btn);
    });
    // PLAY99: a long-press on an order never opens the browser menu (or Lens); on a
    // disabled order it shows the reason, like a tap.
    actionBar.addEventListener('contextmenu', (ev) => {
      const btn = (ev.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
      if (!btn) return;
      ev.preventDefault();
      if (btn.getAttribute('aria-disabled') === 'true') {
        this.showToast(btn.dataset.reason || 'Not available.');
        this.showSheetReason(btn);
      }
    });
    {
      // REPORT-COVERS-TOASTS (b182): a toast arriving or leaving re-places the report.
      const stack = this.root.querySelector('[data-testid="notif-stack"]');
      if (stack && typeof MutationObserver !== 'undefined') new MutationObserver(() => this.layoutTurnReport()).observe(stack, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      window.addEventListener('resize', () => this.layoutTurnReport());
    }
    this.root.querySelector('[data-testid="turn-report"]')!.addEventListener('click', (ev) => this.onTurnReportClick(ev));
    // REPORT-OUTSIDE-CLICK (b214): a press anywhere outside the turn report closes it at the
    // press (as the player's own close, so no click-through shield is armed) and the press
    // goes on to its target: map, HUD or menu, every time. Before, a press on the map acted
    // and left the report up (T726), and a game-side close during the press could leave the
    // report gone and the click spent (T729).
    this.installDocHandlersOnce();
    // REPORT-X-CLICKTHROUGH: a slow press on the X while the report re-renders ends on a
    // fresh X node (the click then targets the report itself): it still closes the report.
    this.root.querySelector('[data-testid="turn-report"]')!.addEventListener('pointerdown', (ev) => {
      const xn = (ev.target as HTMLElement).closest?.('[data-testid="btn-turn-report-close"]') ?? null;
      this.turnReportXNode = xn;
      this.turnReportXPressAt = xn ? performance.now() : -1e9;
    }, true);
    // A press whose X was replaced gets no click at all (its target left the page): close on
    // the release over the fresh X.
    window.addEventListener('pointerup', (ev) => {
      if (performance.now() - this.turnReportXPressAt >= 1500) return;
      const x = this.root.querySelector('[data-testid="turn-report"]:not(.hidden) [data-testid="btn-turn-report-close"]');
      const r = x?.getBoundingClientRect();
      const inX = !!r && ev.clientX >= r.left - 6 && ev.clientX <= r.right + 6 && ev.clientY >= r.top - 6 && ev.clientY <= r.bottom + 6;
      if (inX && this.turnReportXPressAt > 0) {
        const pressedNode = this.turnReportXNode;
        if (pressedNode && !pressedNode.isConnected) {
          this.turnReportXPressAt = -1e9;
          this.hideTurnReport(true);
          this.focusPlayShell();
        }
      }
    }, true);
    this.root.querySelector('[data-testid="tile-info"]')!.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      if (t.closest('[data-tile-close]')) this.hideTileInfo();
      const goto = t.closest('[data-tile-goto]') as HTMLElement | null;
      if (goto) {
        const [x, y] = goto.dataset.tileGoto!.split(',').map(Number);
        this.hideTileInfo();
        this.previewGotoTo(x!, y!);
      }
      const pick = t.closest('[data-tile-unit]') as HTMLElement | null;
      if (pick && this.game) {
        const g2 = this.game;
        const u = g2.units.find((o) => o.id === Number(pick.dataset.tileUnit));
        this.hideTileInfo();
        if (u) {
          g2.selectedUnitId = u.id;
          sfxUnitSelect();
          this.updateHUD();
          this.focusPlayShell();
        }
        return;
      }
      const open = t.closest('[data-tile-city]') as HTMLElement | null;
      if (open) {
        const id = Number(open.dataset.tileCity);
        this.hideTileInfo();
        this.openCityById(id);
      }
    });
    // Ghost-click guard: a sheet opened by a map tap must not also take that tap's
    // trailing click. Only clicks whose press started on the sheet (or keyboard) count.
    for (const id of ['units-here', 'tile-info']) {
      const el = this.root.querySelector(`[data-testid="${id}"]`) as HTMLElement;
      el.addEventListener('pointerdown', () => {
        el.dataset.armed = '1';
      });
      el.addEventListener(
        'click',
        (ev) => {
          if (el.dataset.armed !== '1' && (ev as MouseEvent).detail !== 0) {
            ev.stopImmediatePropagation();
            ev.preventDefault();
          }
        },
        true
      );
    }
    this.root.querySelector('[data-testid="units-here"]')!.addEventListener('click', (ev) => this.onUnitsHereClick(ev));
    // GOTO-ZERO-MOVE-DESELECT: the 450 ms hop to the next unit after an order is for a player
    // who waits. Any press or key after the order (selecting a unit, pressing Goto) is the
    // player acting, so the pending hop is dropped: it must never switch the unit under them.
    // Capture phase: runs before the handler, which may arm a new hop for its own order.
    for (const type of ['pointerdown', 'keydown'] as const)
      this.root.addEventListener(type, (e) => {
        if (e === this.orderKeyEvent) return;
        this.cancelAutoAdvance();
      }, true);
    this.root.querySelector('[data-testid="coach-mark-x"]')!.addEventListener('click', (ev) => {
      if (this.tipShown) markTipSeen(this.tipShown.id);
      this.hideTip();
      this.afterOrdersUi(ev);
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
    this.root.querySelector('[data-testid="btn-space"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.showSpaceship();
    });
    this.root.querySelector('[data-testid="btn-saves"]')!.addEventListener('click', () => {
      sfxUiClick();
      this.showSaves();
    });
    const mood = this.root.querySelector('[data-testid="hud-mood"]') as HTMLElement | null;
    const openMood = () => {
      sfxUiClick();
      this.showAdvisors('attitude');
    };
    mood?.addEventListener('click', openMood);
    mood?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        openMood();
      }
    });
    const hudSpace = this.root.querySelector('[data-testid="hud-space"]') as HTMLElement | null;
    hudSpace?.addEventListener('click', () => {
      sfxUiClick();
      this.showSpaceship();
    });
    hudSpace?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') this.showSpaceship();
    });
    this.root.querySelector('[data-testid="btn-save"]')!.addEventListener('click', () => {
      const r = g.save();
      if (!r.ok) {
        this.showToast(`Quick save failed — ${r.error ?? 'storage unavailable'}`, 4000, { danger: true });
        return;
      }
      sfxUiConfirm();
      // LOAD-STATUS-STALE follow-up: refresh ticker so prior lines (e.g. barb spot)
      // do not remain visible after Save — statusMessage is already "Game saved."
      this.updateHUD();
      this.showToast(`Game saved${evictedNote(r.evicted)}`, r.evicted?.length ? 5000 : 3500, { hold: true });
    });
    this.root.querySelector('[data-testid="autosave-warning-open"]')?.addEventListener('click', () => {
      sfxUiOpenModal();
      this.showSaves();
    });
    this.refreshSaveWarning();
    this.root.querySelector('[data-testid="btn-load"]')?.addEventListener('click', () => {
      sfxUiClick();
      // attachGame→mountPlayUI updates the HUD; loadFromSlot re-syncs the ticker to "Game loaded."
      this.requestLoad();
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
    // Phones: the world map is a popover. A touch anywhere outside it (and outside its toggle)
    // folds it away; a touch on the map itself only closes it, so it never doubles as an order.
    shell?.addEventListener(
      'pointerdown',
      (ev) => {
        if (!this.minimapOpen || !this.isCompact()) return;
        const t = ev.target as HTMLElement | null;
        if (!t || t.closest('[data-testid="hud-side"], [data-testid="btn-minimap-toggle"]')) return;
        this.setMinimapOpen(false);
        if (t.closest('#map-canvas')) {
          ev.stopPropagation();
          ev.preventDefault();
        }
      },
      { capture: true }
    );

    // Phone: the disc and map controls sit on the panel's top edge (--panel-h).
    const card = this.root.querySelector('[data-testid="hud-unit-card"]') as HTMLElement | null;
    if (card && shell && typeof ResizeObserver !== 'undefined') {
      const syncPanelH = () => shell.style.setProperty('--panel-h', `${card.offsetParent ? card.offsetHeight : 0}px`);
      new ResizeObserver(syncPanelH).observe(card);
      syncPanelH();
    }
    // Desktop: the world map is open unless the player folded it; phones open it on demand.
    let miniPref = '1';
    try {
      miniPref = localStorage.getItem('epoch-ii-minimap') ?? '1';
    } catch {
      /* ignore */
    }
    this.setMinimapOpen(!this.isCompact() && miniPref !== '0');
    shell?.classList.toggle('show-zoom', this.zoomButtonsPref());
    this.updateHUD();
    installMenus(this);
    requestAnimationFrame(() => this.focusPlayShell());
  }

  /** DISBAND-CONFIRM-TIMEOUT: 'Confirm? (Ns)' while Disband is armed. */
  disbandArmLabel(): string {
    if (performance.now() >= this.disbandArmUntil) return 'Confirm?';
    const left = Math.max(1, Math.ceil((this.disbandArmUntil - performance.now()) / 1000));
    return `Confirm? (${left}s)`;
  }

  clearDisbandArmTimers(): void {
    if (this.disbandArmTimer !== null) window.clearTimeout(this.disbandArmTimer);
    if (this.disbandArmTick !== null) window.clearInterval(this.disbandArmTick);
    this.disbandArmTimer = null;
    this.disbandArmTick = null;
  }

  /** Tick the armed Disband countdown in place (bar and More sheet); revert stale labels. */
  syncDisbandCountdown(): void {
    // DISBAND-CONFIRM-TOAST: selecting another unit (or losing this one) cancels the arm.
    // DISBAND-CANCEL-RACES-CONFIRM (b209): never cancel while a press is down (it may be the
    // Confirm click itself); the next tick after release decides.
    if (this.pointerIsDown) return;
    if (this.disbandArmedId !== null && this.disbandArmTick !== null && this.game?.selectedUnitId !== this.disbandArmedId) {
      this.expireDisbandArm();
      return;
    }
    const armed = this.disbandArmedId !== null && this.game?.selectedUnitId === this.disbandArmedId;
    // DISBAND-COUNTDOWN-HOVER (b229 #10): the countdown holds while the pointer rests on Confirm.
    const now = performance.now();
    if (armed && this.disbandTickAt > 0 && this.disbandConfirmHovered()) this.disbandArmUntil += now - this.disbandTickAt;
    this.disbandTickAt = armed ? now : 0;
    this.root.querySelectorAll<HTMLElement>('[data-action="disband"]').forEach((b) => {
      const label = b.querySelector('.act-label');
      if (!label) return;
      const want = armed ? this.disbandArmLabel() : 'Disband';
      if (label.textContent !== want) label.textContent = want;
      b.classList.toggle('armed', armed);
      if (armed) b.dataset.armedFor = String(this.disbandArmedId);
      else delete b.dataset.armedFor;
      if (armed) b.style.setProperty('--arm-left', String(Math.max(0, (this.disbandArmUntil - performance.now()) / DISBAND_ARM_MS)));
      else b.style.removeProperty('--arm-left');
    });
  }

  /** DISBAND-CONFIRM-ONE-CLICK (b226): the pointer is resting on the armed Confirm button. */
  disbandConfirmHovered(): boolean {
    if (this.disbandArmedId === null) return false;
    return [...this.root.querySelectorAll<HTMLElement>(`[data-armed-for="${this.disbandArmedId}"]`)].some((b) => b.isConnected && b.matches(':hover'));
  }

  /** DISBAND-CONFIRM-ONE-CLICK (b226): the arm never lapses under a pointer resting on Confirm
   *  (a player who reads the button, or a screenshot-paced click, then clicks it once); the
   *  countdown runs out to a plain 'Confirm?' that waits until the pointer leaves. */
  lapseDisbandArm(): void {
    // b229 #10: time held under the pointer is given back once it leaves.
    const left = this.disbandArmUntil - performance.now();
    if (left > 50 && !this.disbandConfirmHovered()) {
      this.disbandArmTimer = window.setTimeout(() => this.lapseDisbandArm(), left);
      return;
    }
    if (this.disbandConfirmHovered()) {
      this.disbandArmTimer = window.setTimeout(() => this.lapseDisbandArm(), 250);
      this.syncDisbandCountdown();
      return;
    }
    this.expireDisbandArm();
  }

  /** The Disband arm lapsed: revert the button (and a sheet opened just for it) and say so. */
  expireDisbandArm(): void {
    const id = this.disbandArmedId;
    this.clearDisbandArmTimers();
    this.disbandArmedId = null;
    // A sheet opened only to show the confirmation folds away again.
    if (this.disbandOpenedSheet && this.actionSheet === 'more') this.actionSheet = null;
    this.disbandOpenedSheet = false;
    this.renderActionBar();
    this.syncDisbandCountdown();
    const g = this.game;
    const u = id !== null && g ? g.units.find((x) => x.id === id) : undefined;
    // DISBAND-CONFIRM-TOAST: never leave the arming hint up after the arm is gone; the
    // 'Disband cancelled' toast replaces it when the unit is still the one selected.
    this.hideToast(isDisbandArmHint);
    if (u && g && !g.gameOver && g.selectedUnitId === id) {
      this.showToast(`Disband cancelled: ${g.getUnitType(u.typeId)?.name ?? 'the unit'} stays. Press Disband to start again.`);
    }
  }

  /** True when `el` has focus because the player tabbed to it or pressed it (not a script / rebuild). */
  isDeliberateFocus(el: Element): boolean {
    return document.activeElement === el && this.deliberateFocusEl === el;
  }

  isTypingTarget(t: EventTarget | null): boolean {
    const el = t instanceof HTMLElement ? t : null;
    const active = typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null;
    for (const node of [el, active]) {
      if (!node) continue;
      const tag = node.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (node.isContentEditable) return true;
    }
    return false;
  }

  /** The Save/Load name field while that screen is open (null otherwise). */
  saveNameField(): HTMLInputElement | null {
    if (this.screen !== 'saves') return null;
    const el = this.root.querySelector('[data-testid="overlay"]:not(.hidden) [data-testid="save-name-input"]') as HTMLInputElement | null;
    return el && el.isConnected ? el : null;
  }

  /** SCIENCE-ETA-JUMPS / RESEARCH-TOOLTIP-PHONE: why research turns-left moves (HUD + tech screen). */
  static readonly RESEARCH_ETA_WHY =
    "Turns left follow this turn's science output (science rate, luxuries, disorder, city sizes) and rise when you gain another advance (each one known raises the cost).";

  focusPlayShell(): void {
    // SAVE-NAME-DIGITS-HYPHEN: a late End Turn / report / unit-advance callback must not pull
    // focus off the save-name field mid-name (the rest of "fgb127-end" was lost after "-e").
    if (this.saveNameField()) return;
    const shell =
      (this.root.querySelector('#game') as HTMLElement | null) ??
      (this.root.querySelector('[data-testid="play-screen"]') as HTMLElement | null);
    shell?.focus({ preventScroll: true });
  }

  /** Blur orders control and return focus so Enter / Space / Tab hotkeys work. */
  afterOrdersUi(ev?: Event): void {
    if (ev?.currentTarget instanceof HTMLElement) ev.currentTarget.blur();
    this.handlePendingArrival();
    this.focusPlayShell();
  }

  /**
   * Engine flagged an arrival that wants a choice (Envoy/Agent in a foreign city →
   * spy menu; Caravan in a city → Help Wonder / Open Route buttons): select it.
   */
  handlePendingArrival(): void {
    const g = this.game;
    const pa = g?.pendingArrival;
    if (!g || !pa) return;
    g.pendingArrival = null;
    const u = g.units.find((x) => x.id === pa.unitId && x.civId === g.config.playerCivId);
    if (!u) return;
    g.selectedUnitId = u.id;
    g.cameraX = u.x;
    g.cameraY = u.y;
    this.renderActionBar();
    // Civ II arrival pop-ups (only when the unit reached a foreign city / its target).
    if (pa.kind === 'spy') this.showSpyDialog(u.id, 'missions', pa.from);
    else if (pa.kind === 'spy-unit' && pa.targetUnitId != null) this.showSpyUnitDialog(u.id, pa.targetUnitId);
    else if (pa.kind === 'caravan') this.showCaravanDialog(u.id);
  }

  /** Cycle to the next player unit that still needs orders. */
  /** City just founded with 'b': its screen opens with a naming field (Civ II prompt). */
  namePromptCityId: number | null = null;

  /** Last nuclear blast drawn (Game.lastNuke.seq). */
  shownNukeSeq = 0;

  /** Units put off with Wait ('w') this turn: the queue offers them again last (Civ II). */
  waitedUnits: { turn: number; ids: number[] } = { turn: 0, ids: [] };

  /**
   * GOTO-CONFIRM-MAP-JUMPS: true when tile (x, y) sits comfortably inside the visible map —
   * a tile's width from the edges, and above the phone's unit panel.
   */
  tileComfortablyOnScreen(x: number, y: number): boolean {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || !r.viewW || !r.viewH) return false;
    const s = r.tileToScreen(x, y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const mx = 64 * g.zoom;
    const my = 48 * g.zoom;
    let bottom = r.viewH - my;
    const panel = this.root.querySelector('[data-testid="unit-panel"]') as HTMLElement | null;
    if (this.isCompact() && panel) {
      const rc = r.canvas.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();
      if (rc.height && pr.height && pr.top < rc.bottom) bottom = Math.min(bottom, ((pr.top - rc.top) * r.viewH) / rc.height - my);
    }
    return s.x >= mx && s.x <= r.viewW - mx && s.y >= my + 40 && s.y <= bottom;
  }

  /**
   * NEXT-UNIT-SILENT (b230): an explicit Next unit press walks every unit needing orders in
   * turn (it used to pick the nearest, so two units on one tile took turns and the rest were
   * never reached), and says what happened when the change is not visible (same tile, or
   * nobody else to move).
   */
  nextUnitPressed(): void {
    const g = this.game;
    if (!g) return;
    const before = g.units.find((u) => u.id === g.selectedUnitId);
    const moved = this.selectNextMovableUnit({ cycle: true });
    const now = g.units.find((u) => u.id === g.selectedUnitId);
    if (!moved || !now || now.id === before?.id) {
      this.showToast('No other unit needs orders: fortified and sentried units wait. End the turn when ready.', 3000);
      return;
    }
    if (before && before.x === now.x && before.y === now.y) {
      const here = this.playerMovableUnits().filter((u) => u.x === now.x && u.y === now.y);
      const k = here.findIndex((u) => u.id === now.id) + 1;
      this.showToast(`Next: ${g.getUnitType(now.typeId).name} on the same tile${here.length > 1 ? ` (${k} of ${here.length} here)` : ''}.`, 2200);
    }
  }

  selectNextMovableUnit(opts?: { keepCameraIfVisible?: boolean; cycle?: boolean; onlyIfVisible?: boolean }): boolean {
    const g = this.game;
    if (!g) return false;
    if (this.waitedUnits.turn !== g.turn) this.waitedUnits = { turn: g.turn, ids: [] };
    const waited = this.waitedUnits.ids;
    const all = this.playerMovableUnits();
    if (!all.length) return false;
    // Waiting units go to the back of the queue, in the order they waited.
    const movable = [
      ...all.filter((u) => !waited.includes(u.id)),
      ...waited.map((id) => all.find((u) => u.id === id)).filter((u): u is (typeof all)[number] => !!u),
    ];
    // STACK-SELECT-TOP-ONLY: a stack's units sit together in the Tab order, so Tab works
    // through the whole stack (the Catapult under the top unit) before moving on.
    if (opts?.cycle) {
      const head = movable.filter((u) => !waited.includes(u.id));
      const tail = movable.filter((u) => waited.includes(u.id));
      const tiles: string[] = [];
      for (const u of head) if (!tiles.includes(`${u.x},${u.y}`)) tiles.push(`${u.x},${u.y}`);
      movable.splice(0, movable.length, ...tiles.flatMap((t) => head.filter((u) => `${u.x},${u.y}` === t)), ...tail);
    }
    const cur = g.selectedUnitId;
    const idx = movable.findIndex((u) => u.id === cur);
    let next = idx < 0 ? movable[0]! : movable[(idx + 1) % movable.length]!;
    // GOTO-SIGHTED-NO-REPROMPT: a unit whose Goto a sighting just stopped is offered first.
    const stopped = !opts?.cycle ? movable.find((u) => u.id !== cur && !waited.includes(u.id) && (g.orderStops?.turn === g.turn && g.orderStops.ids.includes(u.id))) : undefined;
    // CAMERA-JUMPS-TO-TRIREME (Civ II): after an order (not an explicit Tab cycle) the next
    // unit is the nearest one still needing orders, so the view stays with the units at
    // hand instead of jumping to a far-off idle ship. Waiting units still go last.
    if (stopped) {
      next = stopped;
    } else if (!opts?.cycle) {
      const curU = g.units.find((u) => u.id === cur);
      const ax = curU ? curU.x : g.cameraX;
      const ay = curU ? curU.y : g.cameraY;
      const fresh = movable.filter((u) => u.id !== cur && !waited.includes(u.id));
      if (fresh.length) {
        let best = fresh[0]!;
        let bd = cheb(g.map, ax, ay, best.x, best.y);
        for (const u of fresh) {
          const d = cheb(g.map, ax, ay, u.x, u.y);
          if (d < bd) {
            best = u;
            bd = d;
          }
        }
        next = best;
      }
    }
    if (opts?.onlyIfVisible && !this.tileComfortablyOnScreen(next.x, next.y)) return false;
    if (stopped) g.takeOrderStop(stopped.id);
    g.selectedUnitId = next.id;
    // GOTO-CONFIRM-MAP-JUMPS (Civ II): moving on to the next unit after an order recentres
    // only when that unit is off screen (or near the edge) — the map no longer jumps.
    if (!(opts?.keepCameraIfVisible && this.tileComfortablyOnScreen(next.x, next.y))) {
      g.cameraX = next.x;
      g.cameraY = next.y;
    }
    sfxUnitSelect();
    return true;
  }

  /** Flash ticker + pulse Unit Needs Orders when Enter is pressed while units remain. */
  flashUnitsNeedOrdersHint(): void {
    const msg = 'Units need orders — Tab to cycle · Space to skip · Enter selects the next one';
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
    // Phones: cap the backing store at 2× (a 3× store costs 2.25× the pixels for little gain).
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const cap = this.isCompact() || coarse ? 2 : 2.5;
    const dpr = Math.max(1, Math.min(cap, window.devicePixelRatio || 1));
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

  /** Right-click / Shift+right-click: Goto (or fortify), or inspect a foreign unit. */
  onMapContextMenu(e: MouseEvent): void {
    const g = this.game;
    if (!g || this.screen !== 'playing') return;
    if (this.overMapBanner(e.clientX, e.clientY)) return;
    // PANEL-X-CLICKTHROUGH-MAP: a right press right after a panel closed is not a map order.
    if (mapShieldBlocksFollowUp(e.clientX, e.clientY)) return;
    const u = g.selectedUnit();
    // View Pieces mode, or no unit of ours selected: right-click inspects the tile (PRES-25).
    if (view.pieces || !u || u.civId !== g.config.playerCivId) {
      const t = this.tileFromClient(e.clientX, e.clientY);
      if (t) {
        if (view.pieces) viewHover(this, t.x, t.y);
        this.showTileInfo(t.x, t.y, e.clientX, e.clientY);
      }
      return;
    }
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
    // RIGHTCLICK-FOREIGN-ISSUES-GOTO: a foreign / barbarian unit under the cursor is
    // inspected (tile info), never a Goto for the selected own unit. Left-click and the
    // Goto button keep their attack / approach behaviour.
    const pid = g.config.playerCivId;
    const foreignHere = g
      .unitsAt(tile.x, tile.y)
      .some((o) => o.civId !== pid && o.embarkedOn === null && g.unitVisibleTo(o, pid));
    if (foreignHere) {
      this.showTileInfo(tile.x, tile.y, e.clientX, e.clientY);
      return;
    }
    this.clearGotoPreview();
    g.lastMoveBlock = null;
    g.setGoto(u, tile.x, tile.y);
    this.toastMoveBlock(u.id);
    this.updateHUD();
    this.focusPlayShell();
  }

  /** Mouse position over the map for edge scrolling (null when the pointer left it). */
  edgeMouse: { x: number; y: number; since: number } | null = null;

  /**
   * Edge scrolling (Civ II / desktop): with the mouse resting within 6 px of the map's
   * edge for a moment, the map pans that way. Off under automation (navigator.webdriver)
   * unless a test opts in with window.__epochEdgeScroll = true.
   */
  edgeScrollDir(): { x: number; y: number } {
    const m = this.edgeMouse;
    const canvas = this.renderer?.canvas;
    if (!m || !canvas || this.mapDrag || this.pointers.size) return { x: 0, y: 0 };
    const w = window as unknown as { __epochEdgeScroll?: boolean };
    if (navigator.webdriver && !w.__epochEdgeScroll) return { x: 0, y: 0 };
    if (performance.now() - m.since < 300) return { x: 0, y: 0 };
    const r = canvas.getBoundingClientRect();
    const M = 6;
    return {
      x: m.x <= r.left + M ? -1 : m.x >= r.right - M ? 1 : 0,
      y: m.y <= r.top + M ? -1 : m.y >= r.bottom - M ? 1 : 0,
    };
  }

  onMapPointerDown(e: PointerEvent): void {
    const canvas = this.renderer?.canvas;
    // MAP-AUTOPAN-AFTER-ACTION: touch and pen presses count as "working on the map" too.
    this.mapPointerAt = performance.now();
    // Cheat "Pick on map": any button or tap picks the tile on release; nothing else happens.
    if (canvas && this.tilePick && (this.screen as string) === 'cheat-pick') {
      e.preventDefault();
      this.tilePickPointer = e.pointerId;
      return;
    }
    if (!canvas || this.screen !== 'playing') return;
    // GOTO-CONFIRM-CLICKTHROUGH: a press on (or just after) the Goto banner is never a map press.
    if (this.overMapBanner(e.clientX, e.clientY)) return;
    // PANEL-X-CLICKTHROUGH-MAP: only a press that starts on the map is a map gesture, and a
    // press right after a panel closed (its button's double click, a stale aim at a panel
    // that just faded) belongs to that panel: no tap, no drag, no dblclick follows.
    if (e.target !== canvas || mapShieldBlocks(e.clientX, e.clientY)) {
      this.mapDrag = null;
      this.clearLongPress();
      return;
    }
    this.lastPointerType = e.pointerType;
    this.sawPointer = true;
    // Middle-button drag pans the map (never a tap); other non-left buttons are ignored.
    if (e.pointerType === 'mouse' && e.button === 1) {
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events */
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.mapDrag = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY, startX: e.clientX, startY: e.clientY, moved: true, touch: false };
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.hideTileInfo();
    this.hideUnitsHere();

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
    if (e.pointerType !== 'mouse' || e.buttons) this.mapPointerAt = performance.now();
    const g = this.game;
    if (!g) return;
    if (e.pointerType === 'mouse' && !e.buttons) {
      const r = this.renderer?.canvas.getBoundingClientRect();
      const nearEdge = !!r && (e.clientX <= r.left + 6 || e.clientX >= r.right - 6 || e.clientY <= r.top + 6 || e.clientY >= r.bottom - 6);
      if (!nearEdge) this.edgeMouse = null;
      else if (!this.edgeMouse) this.edgeMouse = { x: e.clientX, y: e.clientY, since: performance.now() };
      else {
        this.edgeMouse.x = e.clientX;
        this.edgeMouse.y = e.clientY;
      }
    }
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
    g.cameraX = wrapCamX(g.map, g.cameraX + dCamX);
    g.cameraY = Math.max(0, Math.min(g.map.height - 1, g.cameraY + dCamY));
    this.requestRender();
  }

  onMapPointerUp(e: PointerEvent): void {
    const canvas = this.renderer?.canvas;
    this.mapPointerAt = performance.now();
    if (this.tilePickPointer !== null && e.pointerId === this.tilePickPointer) {
      this.tilePickPointer = null;
      // Picked on release, so the reopened panel never receives this press.
      const t = this.tileFromClient(e.clientX, e.clientY);
      if (t && this.tilePick && (this.screen as string) === 'cheat-pick') this.tilePick(t.x, t.y);
      return;
    }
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
    g.cameraX = wrapCamX(g.map, g.cameraX + before.x - after.x);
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

  /**
   * FOG-390-CAMERA: on phones the unit panel covers the bottom of the map, so a tile at the
   * canvas centre loses its south ring under it. Put (x, y) mid-way between the top of the
   * canvas and the top of the panel (desktop: plain centre).
   */
  centerAbovePanel(x: number, y: number): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r) return;
    g.cameraX = x;
    g.cameraY = y;
    const panel = this.root.querySelector('[data-testid="unit-panel"]') as HTMLElement | null;
    if (!this.isCompact() || !panel) return void this.requestRender();
    const rc = r.canvas.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    if (!pr.height || pr.top >= rc.bottom) return void this.requestRender();
    const target = (Math.max(rc.top, 0) + pr.top) / 2 - rc.top;
    const at = (cx: number, cy: number) => r.tileToScreen(x, y, cx, cy, g.zoom, r.viewW / 2, r.viewH / 2 + 20).y;
    // One step of cameraX and cameraY together moves the tile straight up by `per` px.
    const per = at(x, y) - at(x + 1, y + 1);
    if (per > 0) {
      const k = (at(x, y) - target) / per;
      g.cameraX = x + k;
      g.cameraY = Math.max(0, Math.min(g.map.height - 1, y + k));
    }
    this.requestRender();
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

  /** Tile under the pointer (iso math first; see MapRenderer.pickTile). */
  pressTile(e: { clientX: number; clientY: number }): { x: number; y: number; unitId?: number; label?: boolean } | null {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r) return null;
    const { sx, sy } = this.canvasPoint(e.clientX, e.clientY);
    const t = this.pickMapTile(sx, sy);
    if (t.x < 0 || t.y < 0 || t.x >= g.map.width || t.y >= g.map.height) return null;
    return t;
  }

  /**
   * HOVER-ODDS-MISSING (b180-15): a city's name plate covers the tiles below the city, so an
   * enemy stack standing there was picked as the city: no odds badge, and a tap opened the city.
   * With an attacker selected and a target under the plate, the target wins (hover and tap).
   */
  pickMapTile(sx: number, sy: number): { x: number; y: number; unitId?: number; label?: boolean } {
    const g = this.game!;
    const r = this.renderer!;
    const t = r.pickTile(sx, sy, g);
    if (!t.label || this.gotoMode || this.targetMode) return t;
    const raw = r.screenToTile(sx, sy, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    if (raw.x === t.x && raw.y === t.y) return t;
    if (raw.x < 0 || raw.y < 0 || raw.x >= g.map.width || raw.y >= g.map.height) return t;
    const pv = this.attackPreviewAt(raw.x, raw.y, true);
    return pv && pv.kind !== 'blocked' ? { x: raw.x, y: raw.y } : t;
  }

  private gotoPressAt = -1e9;

  onMapTap(e: PointerEvent): void {
    const g = this.game;
    if (!g || this.screen !== 'playing') return;
    if (this.overMapBanner(e.clientX, e.clientY)) return;
    // GOTO-ONTO-CITY: the tap that aims a Goto may be the first half of a double click;
    // the second half is not a fresh tap on the (own city) tile, and no dblclick opens it.
    if (this.gotoMode || this.gotoPreview) this.gotoPressAt = performance.now();
    else if (performance.now() - this.gotoPressAt < 500) return;
    const t = this.pressTile(e);
    if (!t) return;
    if (this.targetMode) {
      this.handleTargetTap(t.x, t.y);
      return;
    }
    if (viewTap(this, t.x, t.y, e.clientX, e.clientY)) return;
    // TRADE-ROUTE-NO-DEST: Caravan > Trade Route waits for a destination. A click on a city
    // (name plate, own city or foreign) sets the route + Goto; the own-city / foreign-tap
    // handlers below used to swallow it (select / open the city) and no route was set.
    if (g.pendingTradeUnitId !== null) {
      const caravan = g.units.find((u) => u.id === g.pendingTradeUnitId);
      const dest = g.cityAt(t.x, t.y);
      if (!caravan) g.pendingTradeUnitId = null;
      else if (dest) {
        g.finishTradeRoute(caravan, dest);
        const last = g.logEntries[g.logEntries.length - 1]?.text;
        if (caravan.orders !== 'goto' && last && !(caravan.x === dest.x && caravan.y === dest.y)) this.showToast(last);
        this.updateHUD();
        this.maybeAutoAdvance();
        this.requestRender();
        return;
      } else {
        // Anywhere else cancels the pick (the click then acts as usual).
        g.pendingTradeUnitId = null;
        this.showToast('Trade route cancelled: no city there.');
      }
    }
    // PLAY99 (CITY-LABEL-WITH-UNITS): our city's name plate always opens the city; the
    // tile itself keeps the units-here panel when units are inside.
    if (t.label && !this.gotoMode) {
      const c = g.cityAt(t.x, t.y);
      if (c && c.civId === g.config.playerCivId) {
        this.clearGotoPreview();
        this.clearAttackPreview();
        this.openCityById(c.id);
        return;
      }
    }
    // OFFSCREEN-SELECT-GUARD (TRIREME-SELECTED-OFFSCREEN): this is the live tap path.
    this.dropOffscreenSelection();
    const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    // Pending two-tap attack on another tile: a tap elsewhere cancels it.
    if (this.pendingAttack && (this.pendingAttack.x !== t.x || this.pendingAttack.y !== t.y)) this.clearAttackPreview();
    // The selected ship's sprite covers the land tile behind it: a tap there that hits
    // the ship itself still means "land the cargo here".
    const sel = g.selectedUnit();
    if (sel && sel.x === t.x && sel.y === t.y && sel.cargo?.length) {
      const raw = this.tileFromClient(e.clientX, e.clientY);
      if (raw && (raw.x !== t.x || raw.y !== t.y) && this.handleUnloadTap(raw.x, raw.y)) return;
    }
    if (this.handleUnloadTap(t.x, t.y)) return;
    if (this.handleForeignTap(t.x, t.y, touch)) return;
    if (this.handleGotoTap(e, t)) return;
    // TAP-FAR-DARK-NO-FEEDBACK: the second click on a dark-tile Goto preview confirms it.
    const pv = this.gotoPreview;
    if (pv && pv.x === t.x && pv.y === t.y && pv.unitId === g.selectedUnitId) {
      this.confirmGotoPreview();
      return;
    }
    this.clearGotoPreview();
    this.clearAttackPreview();
    this.pressOwnTile(t.x, t.y, e.clientX, e.clientY);
  }

  /** Own city / own units / empty tile press (after foreign + goto handling). */
  pressOwnTile(x: number, y: number, clientX: number, clientY: number): void {
    const g = this.game!;
    const pid = g.config.playerCivId;
    const tile = tileAt(g.map, x, y);
    const sel = g.selectedUnit();
    const mine = sel && sel.civId === pid ? sel : null;
    // TAP-FAR-DARK-NO-FEEDBACK: a dark tile 2+ away previews an optimistic Goto (tap again to
    // go); with nothing selected it says what it is instead of doing nothing.
    if (tile && !tile.explored[pid]) {
      if (!mine) {
        this.showToast('Unexplored land. Select a unit, then tap here to send it.');
        return;
      }
      // A move dot this turn (TRIREME-DOTS-UNEXPLORED) stays a real one-click move.
      if (cheb(g.map, mine.x, mine.y, x, y) > 1 && !(mine.movesLeft > 0 && g.moveAttackHints(mine).move.some((m) => m.x === x && m.y === y))) {
        this.previewGotoTo(x, y);
        return;
      }
    }
    if (!tile?.explored[pid] && !sel) return;
    const city = g.cityAt(x, y);
    if (city && city.civId === pid) {
      // Adjacent selected unit with moves steps into its own city; otherwise the
      // units-here sheet (city first) — or the city itself when nobody is home.
      if (mine && mine.movesLeft > 0 && cheb(g.map, mine.x, mine.y, x, y) === 1) {
        g.tryMoveOrAttack(mine, x, y);
        this.updateHUD();
        this.maybeAutoAdvance();
        return;
      }
      if (this.unitsHereList(x, y).length) {
        this.showUnitsHere(x, y);
        return;
      }
      this.openCityById(city.id);
      return;
    }
    // Board by tap: a land unit next to its own transport at sea steps aboard.
    if (mine && this.tryBoardByTap(mine, x, y)) return;
    const own = g.unitsAt(x, y).filter((u) => u.civId === pid);
    if (own.length >= 2) {
      this.showUnitsHere(x, y);
      return;
    }
    if (own.length === 1) {
      g.selectTile(x, y, { unitId: own[0]!.id });
      this.updateHUD();
      return;
    }
    // ENEMY-CLICK-NO-INFO (b180-15): with nothing of ours selected, a click on a foreign unit
    // tells what it is (the tile info card: nation, unit, ATK/DEF, HP), as Civ II's unit info does.
    if (!mine && !city && own.length === 0 && tile?.visible[pid] && g.unitsAt(x, y).some((u) => u.civId !== pid && u.embarkedOn === null && g.unitVisibleTo(u, pid))) {
      this.showTileInfo(x, y, clientX, clientY, true);
      return;
    }
    const before = mine ? { x: mine.x, y: mine.y, moves: mine.movesLeft } : null;
    const prevStatus = g.statusMessage;
    g.statusMessage = '';
    g.selectTile(x, y);
    // MOVE-INTO-UNEXPLORED (a): a click next to the selected unit is a move. When it is
    // refused (dark tile that is really water, an edge, zone of control) say why; it used
    // to only outline the tile.
    if (mine && before && cheb(g.map, before.x, before.y, x, y) === 1 && g.units.includes(mine) && mine.x === before.x && mine.y === before.y && g.selectedUnitId === mine.id) {
      const ut = g.getUnitType(mine.typeId);
      const why = mine.movesLeft <= 0 && before.moves <= 0 ? `${ut.name} ${hasHave(ut.name)} no moves left this turn.` : g.statusMessage || g.stepBlockReason(mine, x, y) || (before.moves > mine.movesLeft ? 'Not enough movement points: the unit stops here.' : `${ut.name} cannot move there.`);
      this.showToast(why);
    }
    if (!g.statusMessage) g.statusMessage = prevStatus;
    if (g.screen === 'city') this.showCity();
    this.updateHUD();
    this.maybeAutoAdvance();
  }

  /**
   * Choose-tile unload (mouse and touch): with a loaded transport selected, a tap on
   * an adjacent free land tile lands all its cargo there; with a unit aboard a ship
   * selected, that one unit lands there. Returns true when consumed.
   */
  handleUnloadTap(x: number, y: number): boolean {
    const g = this.game;
    if (!g || this.gotoMode) return false;
    const u = g.selectedUnit();
    const pid = g.config.playerCivId;
    if (!u || u.civId !== pid) return false;
    if (cheb(g.map, x, y, u.x, u.y) !== 1) return false;
    const ut = g.getUnitType(u.typeId);
    if (u.embarkedOn !== null && ut.domain === 'land') {
      const ship = g.units.find((o) => o.id === u.embarkedOn);
      if (!ship || g.unloadBlock(ship, x, y)) return false; // enemies: attack flow (Landing Corps)
      if (u.movesLeft <= 0) {
        this.showToast(`${ut.name} ${hasHave(ut.name)} no moves left this turn.`);
        return true;
      }
      if (g.disembarkUnit(u, x, y)) {
        g.log(`${ut.name} landed.`, 'info', { x, y }, [u.civId]);
        sfxUiConfirm();
        this.updateHUD();
        this.maybeAutoAdvance();
      }
      return true;
    }
    if (!g.landCargo(u).length || g.cityAt(x, y)) return false; // own port: the ship sails in
    if (g.unloadBlock(u, x, y)) return false;
    this.unloadAt(u, x, y);
    return true;
  }

  /** Land cargo from `ship` on (x, y): one unit or all of it. */
  unloadAt(ship: import('../game/types').Unit, x: number, y: number, cargoId?: number): void {
    const g = this.game;
    if (!g) return;
    const n = cargoId != null ? (g.disembark(ship, x, y, cargoId) ? 1 : 0) : g.unloadAll(ship, x, y);
    if (n) {
      sfxUiConfirm();
      this.showToast(n === 1 ? 'Unit landed.' : `${n} units landed.`);
    } else this.showToast(g.unloadBlock(ship, x, y) || 'Nothing to unload.');
    this.updateHUD();
  }

  /**
   * Selected unit + tap on an enemy unit or a foreign city: attack / capture /
   * envoy entry / caravan route. Touch previews odds first (second tap acts);
   * mouse acts at once when already at war, else asks to confirm the war.
   */
  handleForeignTap(x: number, y: number, touch: boolean): boolean {
    const g = this.game;
    if (!g || this.gotoMode) return false;
    const u = g.selectedUnit();
    const pid = g.config.playerCivId;
    if (!u || u.civId !== pid) return false;
    const city = g.cityAt(x, y);
    const foes = g.unitsAt(x, y).filter((o) => o.civId !== pid && !g.alliedWith(pid, o.civId) && g.unitVisibleTo(o, pid));
    const foreignCity = city && city.civId !== pid ? city : null;
    if (!foes.length && !foreignCity) {
      // Caravans may also open routes to our own other cities.
      const ut0 = g.getUnitType(u.typeId);
      if (!(ut0.caravan && city && cheb(g.map, u.x, u.y, x, y) <= 1 && city.id !== u.homeCityId)) return false;
    }
    const ut = g.getUnitType(u.typeId);
    const dist = cheb(g.map, x, y, u.x, u.y);
    const reach = ut.domain === 'air' ? Math.max(1, Math.floor(Math.min(u.movesLeft, u.maxFuel ? u.fuel : 99))) : 1;
    if (dist > reach) return false; // far: Goto (touch) / path move (mouse)
    if (u.movesLeft <= 0) {
      this.showToast(`${ut.name} ${hasHave(ut.name)} no moves left this turn.`);
      return true;
    }
    // Caravan: step into the city; the arrival dialog offers route / market / wonder.
    if (ut.caravan && city) {
      if (dist > 1) return false;
      g.tryMoveOrAttack(u, x, y);
      this.updateHUD();
      this.handlePendingArrival();
      this.maybeAutoAdvance();
      return true;
    }
    // Envoy / agent: step into the foreign city (or next to a lone unit) and choose a mission.
    if (ut.spy && (foreignCity || foes.length)) {
      g.tryMoveOrAttack(u, x, y);
      this.updateHUD();
      if (g.pendingArrival) this.handlePendingArrival();
      else if (g.statusMessage) this.showToast(g.statusMessage);
      return true;
    }
    // Allied city: walk in (no attack, no war).
    if (foreignCity && !foes.length && g.alliedWith(pid, foreignCity.civId)) {
      g.tryMoveOrAttack(u, x, y);
      this.updateHUD();
      this.maybeAutoAdvance();
      return true;
    }
    // Nuclear Missile: always ask first (Civ II).
    if (ut.nuclear) {
      this.confirmNuke(u, x, y);
      return true;
    }
    // A foreign Envoy/Agent inside our borders while at peace: offer to expel it.
    if (foes.length && foes.every((f) => g.getUnitType(f.typeId).spy) && !g.playerCiv.atWar.includes(foes[0]!.civId) && g.tileOwner(x, y) === pid) {
      const f = foes[0]!;
      this.showConfirmDialog(
        {
          testid: 'expel-confirm',
          title: 'Expel foreign agent?',
          body: `<p>Send the ${escAttr(CIVS[f.civId]?.adjective ?? '')} ${escAttr(g.getUnitType(f.typeId).name)} back to its capital?</p>`,
          confirm: 'Expel',
        },
        () => {
          g.expelUnit(f);
          this.showToast(g.statusMessage);
        }
      );
      return true;
    }
    const pv = this.attackPreviewAt(x, y);
    if (!pv) return false;
    if (pv.kind === 'blocked') {
      this.clearAttackPreview();
      this.showToast(pv.reason);
      return true;
    }
    const pend = this.pendingAttack;
    if (pend && pend.unitId === pv.unitId && pend.x === x && pend.y === y) {
      this.confirmAttack();
      return true;
    }
    if (!touch && pv.atWar) {
      this.pendingAttack = { unitId: pv.unitId, x, y };
      this.confirmAttack();
      return true;
    }
    this.showAttackPreview(x, y, pv, true);
    return true;
  }

  /** Hostile target the selected unit could strike at (x, y) this turn, with odds. */
  attackPreviewAt(x: number, y: number, hover = false): null | {
    unitId: number;
    kind: 'fight' | 'capture' | 'bombard' | 'blocked' | 'nuke';
    pct: number;
    label: string;
    reason: string;
    atWar: boolean;
    noMoves?: boolean;
  } {
    const g = this.game;
    if (!g) return null;
    const u = g.selectedUnit();
    if (!u || u.civId !== g.config.playerCivId) return null;
    // NO-ODDS-WHEN-NO-MOVES: on hover a unit with no moves left still shows the odds, greyed
    // and labelled, so the badge does not just vanish; taps keep refusing.
    const spent = u.movesLeft <= 0;
    if (spent && !hover) return null;
    if (spent) {
      const was = u.movesLeft;
      u.movesLeft = 1;
      let pv: ReturnType<App['attackPreviewAt']> = null;
      try {
        pv = this.attackPreviewAt(x, y, false);
      } finally {
        u.movesLeft = was;
      }
      if (!pv || pv.kind === 'blocked') return pv;
      return { ...pv, label: `${pv.label} · No moves left`, reason: 'No moves left this turn', noMoves: true };
    }
    const tile = tileAt(g.map, x, y);
    if (!tile || !tile.explored[g.config.playerCivId]) return null;
    const ut = g.getUnitType(u.typeId);
    const dist = cheb(g.map, x, y, u.x, u.y);
    const reach = ut.domain === 'air' ? Math.max(1, Math.floor(Math.min(u.movesLeft, u.maxFuel ? u.fuel : 99))) : 1;
    if (dist < 1 || dist > reach) return null;
    const odds = g.attackOdds(u, x, y);
    if (!odds) return null;
    const targetCiv = odds.defender?.civId ?? g.cityAt(x, y)?.civId ?? null;
    const other = targetCiv != null ? g.civs[targetCiv] : undefined;
    const atWar =
      !other || !!other.isBarbarian || targetCiv === BARBARIAN_CIV_ID || g.playerCiv.atWar.includes(other.id);
    const defName = odds.defender ? (odds.defender.barbLeader ? 'Barbarian Leader' : g.getUnitType(odds.defender.typeId).name) : '';
    let label =
      odds.kind === 'fight'
        ? `vs ${odds.defender?.veteran ? 'veteran ' : ''}${defName}` // ODDS-VET-STAR (b180-13): spelled out, as in the prose
        : odds.kind === 'capture'
          ? odds.reason
          : odds.kind === 'bombard'
            ? `Bombard ${defName}`
            : odds.reason;
    if (!atWar && odds.kind !== 'blocked') label += ` — declares war on the ${CIVS[targetCiv!]?.name ?? 'rival'}!`;
    return { unitId: u.id, kind: odds.kind, pct: Math.round(odds.chance * 100), label, reason: odds.reason, atWar };
  }

  /** Touch: first tap on a hostile tile shows odds; a second tap on it attacks. */
  handleAttackTap(e: PointerEvent): boolean {
    const t = this.pressTile(e);
    return !!t && this.handleForeignTap(t.x, t.y, true);
  }

  /** Draw the odds badge (and, for touch, an Attack / Cancel chip). */
  showAttackPreview(
    x: number,
    y: number,
    pv: NonNullable<ReturnType<App['attackPreviewAt']>>,
    arm: boolean
  ): void {
    const r = this.renderer;
    if (!r) return;
    const badge = pv.label.replace(/ — declares war.*$/, '');
    this.oddsUnitId = pv.unitId;
    // ODDS-LABEL-ORDER (b179): "19% vs Spearman* · No moves left": the defender first, the
    // no-moves note last, and a long name is shortened rather than the note.
    const tail = pv.noMoves ? ' · No moves left' : '';
    const head = tail && badge.endsWith(tail) ? badge.slice(0, -tail.length) : badge;
    const cap = Math.max(10, 26 - (tail ? 6 : 0));
    const shown = (head.length > cap ? `${head.slice(0, cap - 2)}…` : head) + (head === badge ? '' : tail);
    r.oddsPreview = { x, y, pct: pv.pct, label: shown, ...(pv.noMoves ? { muted: true } : {}) };
    this.requestRender();
    if (!arm) return;
    this.pendingAttack = { unitId: pv.unitId, x, y };
    const hint = this.root.querySelector('[data-testid="goto-hint"]') as HTMLElement | null;
    if (hint) {
      const verb = !pv.atWar ? 'Declare war' : pv.kind === 'capture' ? (/^Destroy\b/.test(pv.reason) ? 'Destroy' : 'Capture') : pv.kind === 'bombard' ? 'Bomb' : 'Attack';
      const card = this.oddsCardHtml(x, y, pv);
      hint.innerHTML = `
        <div class="goto-hint-text odds-card" data-testid="odds-card">${card}</div>
        <div class="odds-btns">
          <button type="button" data-testid="btn-attack-confirm" class="goto-go attack-go">${verb}</button>
          <button type="button" data-testid="btn-attack-cancel" class="goto-cancel" aria-label="Cancel attack">${glyph('close')}</button>
        </div>`;
      hint.classList.add('odds-mode');
      hint.classList.remove('hidden');
      hint.querySelector('[data-testid="btn-attack-confirm"]')!.addEventListener('click', (ev) => {
        this.confirmAttack();
        this.afterOrdersUi(ev);
      });
      hint.querySelector('[data-testid="btn-attack-cancel"]')!.addEventListener('click', (ev) => {
        this.clearAttackPreview();
        this.afterOrdersUi(ev);
      });
    }
  }

  /**
   * Two-line odds card: win chance and target, then both sides' strength, HP and
   * firepower, with the modifiers that explain them (walls ×3, hills ×2…).
   */
  oddsCardHtml(x: number, y: number, pv: NonNullable<ReturnType<App['attackPreviewAt']>>): string {
    const g = this.game!;
    const u = g.units.find((o) => o.id === pv.unitId);
    const odds = u ? g.attackOdds(u, x, y) : null;
    const war = !pv.atWar ? `<div class="odds-war" data-testid="odds-war">Declares war on the ${escAttr(CIVS[(odds?.defender?.civId ?? g.cityAt(x, y)?.civId) ?? -1]?.name ?? 'rival')}!</div>` : '';
    if (!u || !odds || pv.kind !== 'fight' || !odds.defender) {
      return `<div class="odds-top"><span class="odds-label">${escAttr(pv.label.replace(/ — declares war.*$/, ''))}</span></div>${war}`;
    }
    const d = odds.defender;
    const tile = tileAt(g.map, x, y)!;
    const city = g.cityAt(x, y);
    const defCity = city && city.civId === d.civId ? city : undefined;
    type ModsFn = (a: typeof u, b: typeof d, t: typeof tile, c?: typeof city, ab?: number, db?: number) => {
      attack: number; defense: number; attackerFirepower: number; defenderFirepower: number;
      attackerHp: number; attackerMaxHp: number; defenderHp: number; defenderMaxHp: number;
      attackerMods: { label: string; value: string }[]; defenderMods: { label: string; value: string }[]; hint: string;
    };
    const fn = (combatMod as unknown as { combatModifiers?: ModsFn }).combatModifiers;
    const ut = g.getUnitType(u.typeId);
    const dt = g.getUnitType(d.typeId);
    const defName = d.barbLeader ? 'Barbarian Leader' : dt.name;
    const owner = CIVS[d.civId]?.adjective ?? '';
    let m: ReturnType<ModsFn> | null = null;
    try {
      m = fn ? fn(u, d, tile, defCity, techAttackBonus(g.civs[u.civId]!, u), techDefenseBonus(g.civs[d.civId]!, d, !!defCity)) : null;
    } catch {
      m = null;
    }
    const chip = (mm: { label: string; value: string }) => `<span class="odds-chip">${escAttr(mm.label)}${mm.value ? ` <b>${escAttr(mm.value)}</b>` : ''}</span>`;
    const side = (cls: string, name: string, str: string, hp: number, maxHp: number, fp: number, mods: { label: string; value: string }[]) =>
      `<div class="odds-side ${cls}"><span class="odds-name">${escAttr(name)}</span> <span class="odds-num">${str}</span> <span class="odds-hp">HP ${hp}/${maxHp}</span> <span class="odds-fp">FP ${fp}</span>${mods.length ? `<span class="odds-mods">${mods.map(chip).join('')}</span>` : ''}</div>`;
    const atk = m ?? { attack: ut.attack, attackerHp: u.hp, attackerMaxHp: u.maxHp, attackerFirepower: ut.firepower ?? 1, attackerMods: [] };
    const def = m ?? { defense: dt.defense, defenderHp: d.hp, defenderMaxHp: d.maxHp, defenderFirepower: dt.firepower ?? 1, defenderMods: [] };
    const pctCls = pv.pct >= 65 ? 'good' : pv.pct >= 40 ? 'even' : 'bad';
    // Multi-round combat: expected HP left for the winner, and the whole stack's chance.
    let outlook = '';
    try {
      const cm = combatMod as unknown as {
        fightDistribution?: (p: number, ah: number, dh: number, af: number, df: number) => { win: number; atkLeft: Float64Array; defLeft: Float64Array };
        stackKillChance?: (a: typeof u, b: typeof d, t: typeof tile, c: typeof city, n: number, ab?: number, db?: number) => number;
      };
      if (m && cm.fightDistribution) {
        const f = cm.fightDistribution(m.attack / (m.attack + m.defense), u.hp, d.hp, m.attackerFirepower, m.defenderFirepower);
        const exp = (arr: Float64Array, tot: number) => (tot > 1e-9 ? arr.reduce((a, v, h) => a + v * h, 0) / tot : 0);
        const winHp = Math.round(exp(f.atkLeft, f.win));
        const loseHp = Math.round(exp(f.defLeft, 1 - f.win));
        outlook = `If you win: ~${winHp}/${u.maxHp} HP left · if you lose: ${defName} keeps ~${loseHp} HP`;
      }
      const mates = g.units.filter(
        (o) => o.civId === u.civId && o.x === u.x && o.y === u.y && o.typeId === u.typeId && o.movesLeft > 0 && o.embarkedOn === null
      ).length;
      if (mates >= 2 && cm.stackKillChance) {
        const k = cm.stackKillChance(u, d, tile, defCity, mates, techAttackBonus(g.civs[u.civId]!, u), techDefenseBonus(g.civs[d.civId]!, d, !!defCity));
        outlook += `${outlook ? ' · ' : ''}all ${unitCount(mates, ut.name)}: ${Math.round(k * 100)}% to kill it`;
      }
    } catch {
      /* optional */
    }
    return `
      <div class="odds-top"><strong class="odds-pct ${pctCls}" data-testid="attack-odds">${pv.pct}%</strong><span class="odds-label"> to win vs ${escAttr(owner)} ${escAttr(defName)}${d.veteran ? ' ★' : ''}</span></div>
      <div class="odds-sides" data-testid="odds-sides">
        ${side('atk', ut.name, `ATK ${atk.attack}`, atk.attackerHp, atk.attackerMaxHp, atk.attackerFirepower, atk.attackerMods)}
        ${side('def', defName, `DEF ${def.defense}`, def.defenderHp, def.defenderMaxHp, def.defenderFirepower, def.defenderMods)}
      </div>
      ${outlook ? `<div class="odds-outlook" data-testid="odds-outlook">${escAttr(outlook)}</div>` : ''}
      ${m?.hint ? `<div class="odds-hint" data-testid="odds-hint">${escAttr(m.hint)}</div>` : ''}
      ${war}`;
  }

  confirmAttack(): void {
    const g = this.game;
    const pend = this.pendingAttack;
    this.clearAttackPreview();
    if (!g || !pend) return;
    const u = g.units.find((o) => o.id === pend.unitId);
    if (!u) return;
    g.tryMoveOrAttack(u, pend.x, pend.y);
    this.updateHUD();
    this.maybeAutoAdvance();
  }

  /** Unit whose odds the map badge shows (PLAY86: a new selection clears it). */
  oddsUnitId: number | null = null;

  clearAttackPreview(): void {
    const had = !!this.pendingAttack;
    this.oddsUnitId = null;
    this.pendingAttack = null;
    if (this.renderer?.oddsPreview) {
      this.renderer.oddsPreview = null;
      this.requestRender();
    }
    if (had) {
      const h = this.root.querySelector('[data-testid="goto-hint"]');
      h?.classList.add('hidden');
      h?.classList.remove('odds-mode');
    }
  }

  /**
   * Civ II flow: once the selected unit has no moves left, move on to the next
   * unit that needs orders (after a short beat so the result is visible).
   */
  maybeAutoAdvance(): void {
    const g = this.game;
    if (!g) return;
    const u = g.selectedUnit();
    if (!u || u.civId !== g.config.playerCivId || u.movesLeft > 0) return;
    const id = u.id;
    if (this.autoAdvanceTimer !== null) window.clearTimeout(this.autoAdvanceTimer);
    this.autoAdvanceTimer = window.setTimeout(() => {
      this.autoAdvanceTimer = null;
      const g2 = this.game;
      if (!g2 || this.screen !== 'playing' || this.targetMode || this.pendingAttack || this.gotoPreview || this.gotoMode) return;
      if (g2.selectedUnitId !== id) return;
      const cur = g2.selectedUnit();
      if (cur && cur.movesLeft > 0) return;
      // MAP-AUTOPAN-AFTER-ACTION: never pan the map under a pointer that is working on it;
      // an off-screen next unit waits for Next / Enter (the disc says so).
      const busy = performance.now() - this.mapPointerAt < 1500;
      if (this.selectNextMovableUnit({ keepCameraIfVisible: true, onlyIfVisible: busy })) {
        if (this.lastBarAction && g2.selectedUnitId !== id) this.actAdvanceGuard = { action: this.lastBarAction, at: performance.now(), unitId: id };
        this.updateHUD();
      }
      else if (busy) {
        g2.selectedUnitId = null;
        this.updateHUD();
      }
    }, 450);
  }

  autoAdvanceTimer: number | null = null;
  /** TILE-TIP-NOT-WORKED (b219): the city tile the last click toggled. */
  cityTileJustToggled: { cityId: number; dx: number; dy: number } | null = null;
  /** The keydown being handled by onKeyDown (see NEXT-UNIT-AFTER-HOTKEY). */
  orderKeyEvent: Event | null = null;
  oddsClearTimer: number | null = null;

  cancelAutoAdvance(): void {
    if (this.autoAdvanceTimer === null) return;
    window.clearTimeout(this.autoAdvanceTimer);
    this.autoAdvanceTimer = null;
  }

  /** Goto that ends next to a foreign city / enemy: act when the unit arrives. */
  /** Act-on-arrival targets; `gx, gy` is where the Goto itself ends (beside the target). */
  gotoIntents = new Map<number, { x: number; y: number; gx?: number; gy?: number }>();

  /** Units whose Goto reached the tile beside their target: prompt the action. */
  checkGotoIntents(): void {
    const g = this.game;
    if (!g || this.screen !== 'playing') return;
    for (const [id, t] of [...this.gotoIntents]) {
      const u = g.units.find((o) => o.id === id);
      if (!u) {
        this.gotoIntents.delete(id);
        continue;
      }
      if (g.hasActiveGoto(u)) continue;
      // GOTO-STOPPED-RESUMES: a Goto stopped on the way ("… stopped: Barbarian Archer
      // sighted") or cancelled never arrived: its act-on-arrival must not fire later.
      if (t.gx !== undefined && t.gy !== undefined && (u.x !== t.gx || u.y !== t.gy)) {
        this.gotoIntents.delete(id);
        // GOTO-DROPPED-NEAR-DEST: never drop the order on arrival in silence.
        if (u.civId === g.config.playerCivId) g.log(g.gotoStopLine(u, { x: t.gx, y: t.gy }, 'its order on arrival is cancelled', 'stopped'), 'info', u);
        continue;
      }
      const dist = cheb(g.map, u.x, u.y, t.x, t.y);
      if (dist > 1) {
        this.gotoIntents.delete(id);
        continue;
      }
      if (u.movesLeft <= 0) continue; // act next turn
      this.gotoIntents.delete(id);
      g.selectedUnitId = u.id;
      g.cameraX = u.x;
      g.cameraY = u.y;
      this.updateHUD();
      this.handleForeignTap(t.x, t.y, true);
      return;
    }
  }

  /**
   * Touch goto (and explicit Goto mode): first tap on a distant tile previews the
   * route, a second tap on the same tile confirms. Returns true when consumed.
   */
  handleGotoTap(e: PointerEvent, t?: { x: number; y: number } | null): boolean {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || this.screen !== 'playing') return false;
    const touchLike = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (!touchLike && !this.gotoMode) return false;
    const u = g.selectedUnit();
    if (!u || u.civId !== g.config.playerCivId || (u.embarkedOn !== null && g.getUnitType(u.typeId).domain !== 'air')) {
      this.gotoMode = false;
      return false;
    }
    const hit = t ?? this.pressTile(e);
    if (!hit) return false;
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
      if (ownUnitHere || (cityHere && cityHere.civId === pid)) return false;
      if (cheb(g.map, hit.x, hit.y, u.x, u.y) <= 1) return false;
      if (u.movesLeft <= 0) return false;
    }
    const used = this.previewGotoTo(hit.x, hit.y);
    // GOTO-ONE-CLICK (b179): with a mouse, Goto mode (G / the Goto button) already says
    // "the next click is the destination", as in Civ II: one click sends the unit. Touch
    // keeps preview-then-confirm, since a tap is easy to misplace.
    if (!touchLike && this.gotoPreview && this.gotoPreview.unitId === u.id && this.gotoPreview.x === hit.x && this.gotoPreview.y === hit.y) {
      this.confirmGotoPreview();
    }
    return used;
  }

  /** Turns a unit needs to walk `path` (roads / rails / non-land domains), from its moves left. */
  gotoEtaTurns(u: import('../game/types').Unit, path: { x: number; y: number }[]): number {
    const g = this.game!;
    const ut = g.getUnitType(u.typeId);
    const maxMoves = Math.max(1, g.unitMaxMoves(u.civId, u.typeId) || ut.moves);
    let left = u.movesLeft;
    let turns = 1;
    for (const step of path) {
      const t = tileAt(g.map, step.x, step.y);
      const cost = ut.domain !== 'land' ? 1 : t?.rail ? 0.1 : t?.road ? 1 / 3 : 1;
      if (left <= 0) {
        turns++;
        left = maxMoves;
      }
      left -= cost;
    }
    return turns;
  }

  /** Show a goto route preview for the selected unit (awaits confirm). */
  /**
   * GOTO-HINT-CARAVAN-SAYS-ATTACK: what a Goto toward a foreign city or unit does on arrival.
   * Caravan/Freight trade, Envoys/Agents enter (or approach a unit), and only a unit that can
   * fight a civ we are at war with attacks; anything else just moves next to it.
   */
  gotoIntentPhrase(u: { civId: number; typeId: string }, x: number, y: number): string {
    const g = this.game!;
    const ut = g.getUnitType(u.typeId);
    const city = g.cityAt(x, y);
    const foreignCity = city && city.civId !== u.civId ? city : undefined;
    const foeUnit = g.unitsAt(x, y).find((o) => o.civId !== u.civId);
    const civId = foreignCity ? foreignCity.civId : foeUnit?.civId;
    const them = civId === undefined ? undefined : g.civs[civId];
    const me = g.civs[u.civId];
    const atWar = !!them && (civId === BARBARIAN_CIV_ID || !!them.isBarbarian || (!!me && areAtWar(me, them)));
    const unitName = foeUnit
      ? `the ${civId === BARBARIAN_CIV_ID || them?.isBarbarian ? 'Barbarian' : CIVS[foeUnit.civId]?.adjective ?? 'foreign'} ${g.getUnitType(foeUnit.typeId).name}`
      : 'the unit';
    const what = foreignCity ? foreignCity.name : atWar && !ut.spy && !ut.caravan ? 'the enemy' : unitName;
    if (ut.caravan && foreignCity) return `trade with ${what}`;
    if (ut.spy) return `${foreignCity ? 'enter' : 'approach'} ${what}`;
    if (atWar && ut.attack > 0 && !ut.caravan) return `attack ${what}`;
    return `move next to ${what}`;
  }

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
    const tile = tileAt(g.map, x, y);
    if (!tile) return false;
    // Foreign city / enemy unit: route to the best tile beside it, then act on arrival.
    const enemy = g.unitsAt(x, y).some((o) => o.civId !== u.civId);
    const enemyCity = g.cityAt(x, y);
    let intent: { x: number; y: number } | null = null;
    let gx = x;
    let gy = y;
    if (enemy || (enemyCity && enemyCity.civId !== u.civId)) {
      if (cheb(g.map, x, y, u.x, u.y) <= 1) {
        this.clearGotoPreview();
        this.gotoMode = false;
        return this.handleForeignTap(x, y, true);
      }
      let best: { x: number; y: number; len: number } | null = null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const ax = wrapX(g.map, x + dx);
        const ay = y + dy;
        if (ax === u.x && ay === u.y) {
          best = { x: ax, y: ay, len: 0 };
          break;
        }
        if (!tileAt(g.map, ax, ay) || g.unitsAt(ax, ay).some((o) => o.civId !== u.civId)) continue;
        const c = g.cityAt(ax, ay);
        if (c && c.civId !== u.civId) continue;
        const p = g.findUnitPath(u, ax, ay, { optimistic: true });
        if (p.length && (!best || p.length < best.len)) best = { x: ax, y: ay, len: p.length };
      }
      if (!best) {
        this.clearGotoPreview();
        this.showToast(g.routeBlockedOnlyByZoc(u, x, y) ? ZOC_PINNED_MSG : 'No route to that target.');
        return true;
      }
      intent = { x, y };
      gx = best.x;
      gy = best.y;
    }
    // GOTO-PREVIEW-LEAKS-HIDDEN-WATER: preview plans like the order itself (setGoto): dark
    // tiles count as open, so the route never reveals hidden water or lands.
    let path = g.findUnitPath(u, gx, gy, { optimistic: true });
    // GOTO-UNKNOWN-LANDMASS: no way known to an unexplored goal yet — the route shown runs as
    // far as the unit can go toward it (the order itself keeps the goal).
    let farOnly = false;
    if (!path.length && !intent) {
      const s = g.gotoStandIn(u, gx, gy);
      if (s) {
        path = g.findUnitPath(u, s.x, s.y, { optimistic: true });
        farOnly = path.length > 0;
      }
    }
    if (!path.length) {
      this.clearGotoPreview();
      this.showToast(g.routeBlockedOnlyByZoc(u, gx, gy) ? ZOC_PINNED_MSG : 'No route to that tile.');
      return true;
    }
    const ut = UNIT_TYPES.find((t) => t.id === u.typeId)!;
    let turns = this.gotoEtaTurns(u, path);
    // PLAY83: Move all previews the whole stack: its count and the slowest unit's ETA.
    const stackIds = this.stackMove && this.stackMove.ids.includes(u.id) ? this.stackMove.ids : null;
    let stackN = 0;
    if (stackIds) {
      for (const id of stackIds) {
        const o = id === u.id ? u : g.units.find((v) => v.id === id);
        if (!o) continue;
        const p = o === u ? path : g.findUnitPath(o, gx, gy, { optimistic: true });
        if (!p.length) continue;
        stackN++;
        turns = Math.max(turns, this.gotoEtaTurns(o, p));
      }
    }
    this.gotoPreview = { unitId: u.id, x, y, gx, gy, intent };
    r.previewPath = path;
    r.previewTurns = turns;
    const hint = this.root.querySelector('[data-testid="goto-hint"]') as HTMLElement | null;
    if (hint) {
      const tgt = intent ? ` · then ${escAttr(this.gotoIntentPhrase(u, x, y))}` : farOnly ? ' · into the unknown, no way known yet: as far as it can go' : !tile.explored[g.config.playerCivId] ? ' · into the unknown' : '';
      hint.classList.remove('odds-mode');
      hint.innerHTML = `
        <span class="goto-hint-text"><strong>${stackN > 1 ? `${stackN} units` : ut.name}</strong> → ${turns === 1 ? '1 turn' : `${turns} turns`}${tgt} · tap again to go</span>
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
    if (pv.gx === u.x && pv.gy === u.y) {
      if (pv.intent) this.handleForeignTap(pv.intent.x, pv.intent.y, true);
      return;
    }
    const stack = this.stackMove && this.stackMove.ids.includes(u.id) ? this.stackMove.ids : null;
    this.stackMove = null;
    g.lastMoveBlock = null;
    g.statusMessage = '';
    const ordered = g.setGoto(u, pv.gx, pv.gy);
    // SETTLER-GOTO-SILENT-DROP: a refused Goto never leaves the unit idle without a word.
    if (!ordered && !pv.intent && !g.lastMoveBlock) this.showToast(g.statusMessage || `${g.getUnitType(u.typeId).name} cannot go to that spot ${g.combatPlaceLabel(pv.gx, pv.gy)}.`, 3200);
    if (!stack) this.toastMoveBlock(u.id);
    if (pv.intent) this.gotoIntents.set(u.id, { ...pv.intent, gx: pv.gx, gy: pv.gy });
    if (stack) {
      let n = 1;
      for (const id of stack) {
        if (id === u.id) continue;
        const o = g.units.find((v) => v.id === id);
        if (!o || o.civId !== g.config.playerCivId) continue;
        if (g.setGoto(o, pv.gx, pv.gy)) {
          n++;
          if (pv.intent) this.gotoIntents.set(o.id, { ...pv.intent, gx: pv.gx, gy: pv.gy });
        }
      }
      this.showToast(`${n} unit${n === 1 ? '' : 's'} on the move.`);
    }
    // GOTO-SIGHTED-NO-REPROMPT: the Goto stopped at once (a foe came into view) and the
    // unit can still move: keep it selected for new orders instead of moving on.
    if (u.movesLeft > 0 && !g.hasActiveGoto(u) && g.takeOrderStop(u.id) && g.units.includes(u)) {
      g.selectedUnitId = u.id;
      this.updateHUD();
      this.requestRender();
      return;
    }
    this.updateHUD();
    if (pv.intent) this.checkGotoIntents();
    else this.maybeAutoAdvance();
  }

  clearGotoPreview(): void {
    this.gotoPreview = null;
    if (!this.gotoMode) this.stackMove = null;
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
      hint.classList.remove('odds-mode');
      // GOTO-ZERO-MOVE-DESELECT: a unit with no moves left is re-targeted all the same; the
      // new destination applies from next turn, and the hint says so.
      const later = u.movesLeft <= 0 ? ' · no moves left: it sets off next turn' : '';
      hint.innerHTML = `<span class="goto-hint-text">Goto: tap / click a destination${later}</span>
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

  /** "Move all": the next confirmed Goto sends every unit in `ids`. */
  stackMove: { ids: number[] } | null = null;
  /** Tile the units-here sheet is showing (-1 when closed). */
  unitsHereAt: { x: number; y: number } | null = null;
  unitsHereShownAt = 0;

  /** Own units on a tile (incl. cargo aboard own ships there), city garrison first. */
  unitsHereList(x: number, y: number): import('../game/types').Unit[] {
    const g = this.game;
    if (!g) return [];
    const pid = g.config.playerCivId;
    // STACK-LIST-STABLE (b177-5): a stable order (oldest first), not the order units last moved.
    const top = g.units.filter((u) => u.civId === pid && u.x === x && u.y === y && u.embarkedOn === null).sort((a, b) => a.id - b.id);
    const out: import('../game/types').Unit[] = [];
    for (const u of top) {
      out.push(u);
      if (Array.isArray(u.cargo)) {
        for (const id of u.cargo) {
          const c = g.units.find((o) => o.id === id);
          if (c) out.push(c);
        }
      }
    }
    return out;
  }

  /** Own transport with a free slot on (x, y). */
  transportWithRoom(x: number, y: number): import('../game/types').Unit | undefined {
    const g = this.game;
    if (!g) return undefined;
    const pid = g.config.playerCivId;
    return g.units.find(
      (u) => u.civId === pid && u.x === x && u.y === y && u.embarkedOn === null && (g.getUnitType(u.typeId).transport ?? 0) > (u.cargo?.length ?? 0)
    );
  }

  /** A land unit taps an adjacent own transport at sea: board it. */
  tryBoardByTap(u: import('../game/types').Unit, x: number, y: number): boolean {
    const g = this.game;
    if (!g) return false;
    const ut = g.getUnitType(u.typeId);
    if (ut.domain !== 'land' || u.embarkedOn !== null) return false;
    if (cheb(g.map, u.x, u.y, x, y) !== 1) return false;
    const tile = tileAt(g.map, x, y);
    if (!tile || tile.terrain !== 'ocean' || g.cityAt(x, y)) return false;
    const ship = this.transportWithRoom(x, y);
    if (!ship) {
      const full = g.units.some((o) => o.civId === u.civId && o.x === x && o.y === y && (g.getUnitType(o.typeId).transport ?? 0) > 0);
      if (!full) return false;
      this.showToast('That transport is full.');
      return true;
    }
    if (u.movesLeft <= 0) {
      this.showToast(`${ut.name} ${hasHave(ut.name)} no moves left this turn.`);
      return true;
    }
    if (g.moveUnit(u, x, y) && u.embarkedOn === ship.id) {
      sfxUiConfirm();
      this.showToast(`${ut.name} boarded the ${g.getUnitType(ship.typeId).name}.`);
      this.updateHUD();
      this.maybeAutoAdvance();
      return true;
    }
    return false;
  }

  /** Any ocean tile next to (x, y). */
  isCoastal(x: number, y: number): boolean {
    const g = this.game;
    if (!g) return false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && tileAt(g.map, x + dx, y + dy)?.terrain === 'ocean') return true;
    return false;
  }

  /** Put a land unit aboard a transport on the same tile (port boarding). */
  boardInPort(u: import('../game/types').Unit, ship: import('../game/types').Unit): boolean {
    const g = this.game;
    if (!g || u.embarkedOn !== null || u.x !== ship.x || u.y !== ship.y) return false;
    if (g.getUnitType(u.typeId).domain !== 'land') return false;
    const prev = g.selectedUnitId;
    g.selectedUnitId = u.id;
    const moves = u.movesLeft;
    const ok = g.embarkSelectedOnto(ship.id);
    g.selectedUnitId = prev;
    if (ok) {
      // Boarding in port is free (Civ II): keep the unit's moves, clear standing orders.
      u.movesLeft = moves;
      u.fortified = false;
      u.fortifyTurns = 0;
      if (u.orders !== 'goto') u.orders = 'sentry';
      delete (u as { awaitShip?: boolean }).awaitShip;
    }
    return ok;
  }

  /** "Wait for ship": sentried units board the first own transport with room that reaches their tile. */
  boardWaitingUnits(): void {
    const g = this.game;
    if (!g) return;
    const pid = g.config.playerCivId;
    for (const u of g.units) {
      if (u.civId !== pid || u.embarkedOn !== null || !(u as { awaitShip?: boolean }).awaitShip) continue;
      const ship = this.transportWithRoom(u.x, u.y);
      if (!ship) continue;
      if (this.boardInPort(u, ship)) {
        g.log(`${g.getUnitType(u.typeId).name} boarded the ${g.getUnitType(ship.typeId).name}.`, 'info', ship);
      }
    }
  }

  /** Bottom sheet listing own units on a tile: select one, or stack orders. */
  showUnitsHere(x: number, y: number): void {
    const g = this.game;
    const box = this.root.querySelector('[data-testid="units-here"]') as HTMLElement | null;
    if (!g || !box) return;
    const pid = g.config.playerCivId;
    const units = this.unitsHereList(x, y);
    const city = g.cityAt(x, y);
    const ownCity = city && city.civId === pid ? city : null;
    if (!units.length) {
      this.hideUnitsHere();
      if (ownCity) this.openCityById(ownCity.id);
      return;
    }
    this.hideTileInfo();
    this.unitsHereAt = { x, y };
    this.unitsHereShownAt = performance.now();
    const ship = this.transportWithRoom(x, y);
    const top = units.filter((u) => u.embarkedOn === null);
    const movers = top.filter((u) => g.getUnitType(u.typeId).domain !== 'air');
    const sleepers = top.filter((u) => u.fortified || u.orders === 'sentry' || u.orders === 'sleep');
    const fortifiable = top.filter((u) => {
      const ut = g.getUnitType(u.typeId);
      return !u.fortified && ut.domain === 'land' && ut.role === 'military';
    });
    const boardable = ship ? top.filter((u) => g.getUnitType(u.typeId).domain === 'land') : [];
    const status = (u: import('../game/types').Unit): string => {
      if (u.embarkedOn !== null) return 'Aboard';
      if ((u as { awaitShip?: boolean }).awaitShip) return 'Waits for ship';
      if (u.fortified) return 'Fortified';
      if (u.orders === 'sentry') return 'Sentry';
      if (u.orders === 'sleep') return 'Skipped';
      if (g.hasActiveGoto(u)) return 'Goto';
      const o = u.orders as string;
      if (o === 'explore') return 'Exploring';
      if (o === 'auto' || o === 'work') return 'Working';
      return u.movesLeft > 0 ? `MV ${fmtMoves(u.movesLeft)}` : 'Done';
    };
    const rows = units
      .slice(0, 24)
      .map((u) => {
        const ut = g.getUnitType(u.typeId);
        const canBoard = !!ship && u.embarkedOn === null && ut.domain === 'land';
        const cargoCount = Array.isArray(u.cargo) && u.cargo.length ? ` · ${u.cargo.length} aboard` : '';
        return `<li class="uh-row${u.embarkedOn !== null ? ' uh-cargo' : ''}">
          <button type="button" class="stack-pick uh-pick${u.id === g.selectedUnitId ? ' current' : ''}" data-tile-unit="${u.id}" data-testid="stack-pick-unit">
            <span class="stack-sprite" style="${this.unitSpriteStyle(u.typeId, 28)}"></span>
            <span class="stack-name">${escAttr(ut.name)}${u.veteran ? ' <span class="vet-star">★</span>' : ''}</span>
            <span class="stack-meta">${u.hp}/${u.maxHp} HP · ${status(u)}${cargoCount}</span>
          </button>
          ${canBoard ? `<button type="button" class="uh-board" data-uh-board="${u.id}" data-testid="btn-uh-board" title="Board the ${escAttr(g.getUnitType(ship!.typeId).name)}">Board</button>` : ''}
        </li>`;
      })
      .join('');
    let hint = '';
    try {
      const n = Number(localStorage.getItem('epoch-ii-lp-hint') ?? '0');
      if (n < 3) {
        localStorage.setItem('epoch-ii-lp-hint', String(n + 1));
        const mouse = !this.usesTouch();
        hint = `<div class="uh-hint" data-testid="uh-longpress-hint">Tip: ${mouse ? 'double-click a city to open it directly; right-click sends the selected unit.' : 'long-press any tile for its terrain, yields and every unit there.'}</div>`;
      }
    } catch {
      /* storage blocked */
    }
    const where = ownCity ? escAttr(ownCity.name) : `(${x}, ${y})`;
    delete box.dataset.armed;
    // STACK-LIST-STABLE (b177-5): a re-render of the same tile keeps the list where it was.
    const prevList = box.querySelector('.uh-list') as HTMLElement | null;
    const keepScroll = prevList && box.dataset.at === `${x},${y}` ? prevList.scrollTop : 0;
    box.dataset.at = `${x},${y}`;
    box.innerHTML = `
      <div class="uh-head">
        <span class="uh-title">${glyph('city')} ${where} <span class="muted">· ${units.length} unit${units.length === 1 ? '' : 's'} here</span></span>
        <button type="button" class="uh-x" data-uh="close" data-testid="btn-uh-close" aria-label="Close">${glyph('close')}</button>
      </div>
      <div class="uh-actions">
        ${ownCity ? `<button type="button" class="primary" data-uh="city" data-testid="btn-uh-city">${glyph('city')}<span>Open ${escAttr(ownCity.name)}</span></button>` : ''}
        <button type="button" data-uh="move-all" data-testid="btn-uh-move-all"${movers.length ? '' : ' disabled'}>${glyph('goto')}<span>Move all</span></button>
        <button type="button" data-uh="wake-all" data-testid="btn-uh-wake-all"${sleepers.length ? '' : ' disabled'}>${glyph('wake')}<span>Wake all</span></button>
        <button type="button" data-uh="fortify-all" data-testid="btn-uh-fortify-all"${fortifiable.length ? '' : ' disabled'}>${glyph('fortify')}<span>Fortify all</span></button>
        ${boardable.length ? `<button type="button" data-uh="board-all" data-testid="btn-uh-board-all">${glyph('unload')}<span>Board all</span></button>` : ''}
      </div>
      <ul class="uh-list" data-testid="stack-picker">${rows}</ul>
      ${hint}`;
    box.classList.remove('hidden');
    {
      const list = box.querySelector('.uh-list') as HTMLElement | null;
      if (list) {
        if (keepScroll) list.scrollTop = keepScroll;
        // The map's wheel zoom never takes a wheel meant for the list.
        list.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
      }
    }
    if (this.renderer) {
      this.renderer.inspectX = x;
      this.renderer.inspectY = y;
      this.keepTileAboveSheet(x, y, box);
    }
    this.requestRender();
  }

  /** Pan so tile (x, y) stays visible above a bottom sheet (phones). */
  keepTileAboveSheet(x: number, y: number, sheet: HTMLElement): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || !this.isCompact()) return;
    const rect = r.canvas.getBoundingClientRect();
    const sheetTop = sheet.getBoundingClientRect().top;
    if (sheetTop <= rect.top) return;
    const s = r.tileToScreen(x, y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    const ky = rect.height > 0 ? rect.height / r.viewH : 1;
    const tileY = rect.top + s.y * ky;
    const sr = sheet.getBoundingClientRect();
    const kx = rect.width > 0 ? rect.width / r.viewW : 1;
    const tileX = rect.left + s.x * kx;
    if (sr.left > rect.left + 80 && sr.top <= rect.top + 60) {
      // Side sheet (landscape): keep the tile in the uncovered left part.
      const wantX = rect.left + (sr.left - rect.left) * 0.5;
      if (tileX > sr.left - 48) this.panByPixels(wantX - tileX, 0);
      return;
    }
    const want = rect.top + Math.max(60, (sheetTop - rect.top) * 0.45);
    if (tileY > sheetTop - 48 || tileY < rect.top + 40) this.panByPixels(0, want - tileY);
  }

  hideUnitsHere(): void {
    const box = this.root.querySelector('[data-testid="units-here"]');
    if (box && !box.classList.contains('hidden')) box.classList.add('hidden');
    if (this.unitsHereAt && this.renderer) {
      this.renderer.inspectX = -1;
      this.renderer.inspectY = -1;
      this.requestRender();
    }
    this.unitsHereAt = null;
  }

  onUnitsHereClick(ev: Event): void {
    const g = this.game;
    const at = this.unitsHereAt;
    if (!g || !at) return;
    const t = ev.target as HTMLElement;
    const pid = g.config.playerCivId;
    const board = t.closest('[data-uh-board]') as HTMLElement | null;
    if (board) {
      const u = g.units.find((o) => o.id === Number(board.dataset.uhBoard));
      const ship = this.transportWithRoom(at.x, at.y);
      if (u && ship && this.boardInPort(u, ship)) {
        sfxUiConfirm();
        this.showToast(`${g.getUnitType(u.typeId).name} boarded the ${g.getUnitType(ship.typeId).name}.`);
      }
      this.updateHUD();
      this.showUnitsHere(at.x, at.y);
      return;
    }
    const pick = t.closest('[data-tile-unit]') as HTMLElement | null;
    if (pick) {
      const u = g.units.find((o) => o.id === Number(pick.dataset.tileUnit));
      this.hideUnitsHere();
      if (u) {
        g.selectedUnitId = u.id;
        g.selectedCityId = null;
        sfxUnitSelect();
        this.updateHUD();
        this.afterOrdersUi(ev);
      }
      return;
    }
    const act = (t.closest('[data-uh]') as HTMLElement | null)?.dataset.uh;
    if (!act) return;
    const top = this.unitsHereList(at.x, at.y).filter((u) => u.embarkedOn === null);
    switch (act) {
      case 'close':
        this.hideUnitsHere();
        this.focusPlayShell();
        return;
      case 'city': {
        const c = g.cityAt(at.x, at.y);
        this.hideUnitsHere();
        if (c && c.civId === pid) this.openCityById(c.id);
        return;
      }
      case 'move-all': {
        this.hideUnitsHere();
        if (this.beginStackMove(at.x, at.y)) this.afterOrdersUi(ev);
        return;
      }
      case 'wake-all': {
        let n = 0;
        for (const u of top) {
          if (u.fortified || u.orders === 'sentry' || u.orders === 'sleep') {
            g.wakeUnit(u);
            delete (u as { awaitShip?: boolean }).awaitShip;
            n++;
          }
        }
        this.showToast(`${n} unit${n === 1 ? '' : 's'} awake.`);
        break;
      }
      case 'fortify-all': {
        let n = 0;
        let sent = 0;
        for (const u of top) {
          const ut = g.getUnitType(u.typeId);
          if (u.fortified || ut.domain !== 'land') continue;
          if (ut.role !== 'military') {
            // FORTIFY-NEEDS-ORDERS-COUNT: units that cannot fortify (Envoys, Caravans…) stand
            // sentry instead, so "Fortify all" leaves none of the stack needing orders.
            if (u.orders !== 'sentry' && u.orders !== 'sleep' && u.civId === pid) {
              g.sentryUnit(u);
              sent++;
            }
            continue;
          }
          g.fortifyUnit(u);
          n++;
        }
        this.showToast(`${n} unit${n === 1 ? '' : 's'} fortified${sent ? `, ${sent} on sentry` : ''}.`);
        break;
      }
      case 'board-all': {
        let n = 0;
        let ship = this.transportWithRoom(at.x, at.y);
        for (const u of top) {
          if (!ship) break;
          if (g.getUnitType(u.typeId).domain !== 'land') continue;
          if (this.boardInPort(u, ship)) n++;
          ship = this.transportWithRoom(at.x, at.y);
        }
        const carrier = g.units.find((o) => o.x === at.x && o.y === at.y && o.civId === pid && (g.getUnitType(o.typeId).transport ?? 0) > 0);
        this.showToast(`${n} unit${n === 1 ? '' : 's'} aboard.`);
        if (carrier) {
          // Hand control to the ship: the next tap on the sea sets sail.
          this.hideUnitsHere();
          g.selectedUnitId = carrier.id;
          this.updateHUD();
          this.afterOrdersUi(ev);
          return;
        }
        break;
      }
      default:
        return;
    }
    sfxUiConfirm();
    this.updateHUD();
    this.showUnitsHere(at.x, at.y);
  }

  /** Own units on (x, y) that "Move all" sends (not aboard a ship, not aircraft). */
  stackMovers(x: number, y: number): import('../game/types').Unit[] {
    const g = this.game!;
    return this.unitsHereList(x, y).filter((u) => u.embarkedOn === null && g.getUnitType(u.typeId).domain !== 'air');
  }

  /** "Move all": Goto mode for the whole stack on (x, y); the next confirmed route sends every unit. */
  beginStackMove(x: number, y: number): boolean {
    const g = this.game;
    if (!g) return false;
    const movers = this.stackMovers(x, y);
    if (!movers.length) return false;
    // Lead with the slowest unit so the preview's ETA is the stack's ETA.
    const lead = [...movers].sort((a, b) => g.getUnitType(a.typeId).moves - g.getUnitType(b.typeId).moves)[0]!;
    g.selectedUnitId = lead.id;
    this.updateHUD();
    this.beginGotoMode();
    this.stackMove = { ids: movers.map((u) => u.id) };
    const hint = this.root.querySelector('[data-testid="goto-hint"] .goto-hint-text');
    if (hint) hint.textContent = `Move all ${movers.length}: tap a destination`;
    return true;
  }

  /** Stack picker: list the player's units on a tile and pick one (same popup as tile info). */
  showStackPicker(x: number, y: number, clientX: number, clientY: number): void {
    this.showTileInfo(x, y, clientX, clientY, true);
  }

  /** Long-press popup: terrain, yields, improvements, units (pickable), city. */
  showTileInfo(x: number, y: number, clientX: number, clientY: number, stackFirst = false): void {
    const g = this.game;
    const r = this.renderer;
    const box = this.root.querySelector('[data-testid="tile-info"]') as HTMLElement | null;
    if (!g || !r || !box) return;
    const pid = g.config.playerCivId;
    const tile = tileAt(g.map, x, y);
    if (!tile) return;
    r.inspectX = x;
    r.inspectY = y;
    this.requestRender();
    let body: string;
    if (!tile.explored[pid]) {
      body = `<div class="tile-info-title">Unexplored</div><p class="muted">No scout has charted this land.</p>`;
    } else {
      const civ = g.playerCiv;
      const cityHere = g.cityAt(x, y);
      // A city tile reads as its city square (automatic irrigation, 1+ shield, road trade).
      const yl = cityHere
        ? tileBaseYield(tile, g.civs[cityHere.civId] ?? civ, { ...cityTileFlags(cityHere, g.civs[cityHere.civId] ?? civ), cityCenter: true })
        : tileBaseYield(tile, civ);
      const adds = tileImprovementAdds(tile, civ);
      const city = g.cityAt(x, y);
      const units = g
        .unitsAt(x, y)
        .filter((u) => u.embarkedOn === null && (u.civId === pid || (tile.visible[pid] && g.unitVisibleTo(u, pid))));
      const hut = (tile as { hut?: boolean }).hut;
      const ownFirst = [...units].sort((a, b) => (a.civId === pid ? 0 : 1) - (b.civId === pid ? 0 : 1) || a.id - b.id);
      const unitLines = ownFirst
        .slice(0, 12)
        .map((u) => {
          const ut = UNIT_TYPES.find((t) => t.id === u.typeId);
          const owner = CIVS[u.civId];
          if (u.civId === pid) {
            const st = u.fortified ? 'Fortified' : u.orders === 'sentry' ? 'Sentry' : u.orders === 'goto' ? 'Goto' : u.movesLeft > 0 ? `MV ${fmtMoves(u.movesLeft)}` : 'Done';
            return `<li><button type="button" class="stack-pick${u.id === g.selectedUnitId ? ' current' : ''}" data-tile-unit="${u.id}" data-testid="stack-pick-unit">
              <span class="stack-sprite" style="${this.unitSpriteStyle(u.typeId, 28)}"></span>
              <span class="stack-name">${ut?.name ?? u.typeId}${u.veteran ? ' <span class="vet-star">★</span>' : ''}</span>
              <span class="stack-meta">${u.hp}/${u.maxHp} HP · ${st}</span></button></li>`;
          }
          return `<li><span class="civ-swatch" style="background:${owner?.color ?? '#888'}"></span> ${u.barbLeader ? 'Barbarian Leader' : ut?.name ?? u.typeId} <span class="muted">${owner?.adjective ?? ''} · ${u.hp}/${u.maxHp} HP</span></li>`;
        })
        .join('');
      const cityLine = city
        ? `<div class="tile-info-city"><span class="civ-swatch" style="background:${CIVS[city.civId]?.color ?? '#888'}"></span> <strong>${city.name}</strong> <span class="muted">size ${city.size} · ${CIVS[city.civId]?.name ?? ''}</span>${city.civId === pid ? ` <button type="button" data-tile-city="${city.id}">Open</button>` : ''}</div>`
        : '';
      const sel = g.selectedUnit();
      const hostile =
        units.some((u) => u.civId !== pid) || (!!city && city.civId !== pid);
      const canGoto = !!sel && sel.civId === pid && !(x === sel.x && y === sel.y) && !hostile;
      const stackHtml = unitLines ? `<ul class="tile-info-units${stackFirst ? ' stack-first' : ''}" data-testid="stack-picker">${unitLines}</ul>` : '';
      if (stackFirst) {
        // ENEMY-CARD-TITLE: a view-only card (none of these units is ours) names the unit and its
        // owner, and where it stands; "Choose a unit" only when there is one of ours to pick.
        const mine = units.some((u) => u.civId === pid);
        const place = esc(g.combatPlaceLabel(x, y));
        let title: string;
        if (mine) title = `Choose a unit <span class="muted">${place}</span>`;
        else {
          const owners = [...new Set(units.map((u) => u.civId))];
          const adj = owners.length === 1 ? CIVS[owners[0]!]?.adjective ?? '' : '';
          const one = units[0];
          const name = units.length === 1 && one
            ? `${adj ? `${adj} ` : ''}${one.veteran ? 'veteran ' : ''}${one.barbLeader ? 'Barbarian Leader' : g.getUnitType(one.typeId).name}`
            : `${adj ? `${adj} stack` : 'Mixed stack'} · ${plural(units.length, 'unit')}`;
          title = `${esc(name)} <span class="muted">${place}</span>`;
        }
        body = `<div class="tile-info-title" data-testid="tile-info-title">${title}</div>${stackHtml}${cityLine}`;
      } else body = `
        <div class="tile-info-title">${capitalizeTerrain(tile.terrain)}${tile.river ? ' · River' : ''}${activeSpecial(tile) ? ` · ${activeSpecial(tile)!.name}` : ''} <span class="muted">(${x}, ${y})</span></div>
        <div class="tile-info-yields">
          <span><img class="pix-icon" src="./assets/city-ui/food.png" alt="Food" width="16" height="16" /> ${yl.food}</span>
          <span><img class="pix-icon" src="./assets/city-ui/shield.png" alt="Shields" width="16" height="16" /> ${yl.shields}</span>
          <span><img class="pix-icon" src="./assets/city-ui/trade.png" alt="Trade" width="16" height="16" /> ${yl.trade}</span>
        </div>
        ${adds.length ? `<div class="tile-info-adds muted">${adds.join(' · ')}</div>` : ''}
        ${hut ? `<div class="tile-info-adds">Tribal village — enter with a unit to explore it.</div>` : ''}
        ${(() => {
          const lm = landmassLabel(g.map, x, y);
          return lm ? `<div class="tile-info-adds muted" data-testid="tile-landmass">${lm}</div>` : '';
        })()}
        ${!tile.visible[pid] ? `<div class="tile-info-adds muted">Fogged — last seen terrain.</div>` : ''}
        ${cityLine}
        ${stackHtml}
        ${canGoto && sel ? `<button type="button" class="tile-info-goto" data-tile-goto="${x},${y}">${glyph('goto')} Route selected unit here</button>` : ''}`;
    }
    delete box.dataset.armed;
    // STACK-LIST-STABLE (b177-5): a re-render of the same tile keeps the list where it was.
    const prevList = box.querySelector('.uh-list') as HTMLElement | null;
    const keepScroll = prevList && box.dataset.at === `${x},${y}` ? prevList.scrollTop : 0;
    box.dataset.at = `${x},${y}`;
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
    // An explicit open (a notice, a list row, a jump) is the player's command: it is not deferred.
    this.lastUserInputAt = performance.now();
    if (this.menuIsOpen()) this.closeAnyMenu();
    const g = this.game;
    if (!g) return;
    const city = g.cities.find((c) => c.id === id);
    if (!city || city.civId !== g.config.playerCivId) return;
    // SHOWME-CARD-OVER-CITY: never leave a volunteered advisor card (z-index 800) drawn over
    // the city screen (overlay z-index 100).
    this.root.querySelector('[data-testid="advisor-popup"]')?.remove();
    this.hideUnitsHere();
    g.selectedCityId = city.id;
    g.selectedUnitId = null;
    if (this.screen !== 'city') this.cityCamReturn = { x: g.cameraX, y: g.cameraY, atX: city.x, atY: city.y };
    else if (this.cityCamReturn) this.cityCamReturn = { ...this.cityCamReturn, atX: city.x, atY: city.y };
    g.cameraX = city.x;
    g.cameraY = city.y;
    g.screen = 'city';
    this.showCity();
    this.updateHUD();
  }

  /** True when tile (x, y) is drawn anywhere inside the visible map. */
  tileOnScreen(x: number, y: number): boolean {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || !r.viewW || !r.viewH) return true;
    const s = r.tileToScreen(x, y, g.cameraX, g.cameraY, g.zoom, r.viewW / 2, r.viewH / 2 + 20);
    return s.x >= 0 && s.x <= r.viewW && s.y >= 0 && s.y <= r.viewH;
  }

  /**
   * TRIREME-SELECTED-OFFSCREEN / OFFSCREEN-SELECT-GUARD: selection and camera agree. A map
   * click or tap while the selected unit is off screen (the view was panned away) is about
   * the tile, not an order (no Goto preview) for a unit the player cannot see.
   */
  dropOffscreenSelection(): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || !r.viewW || !r.viewH) return;
    const su = g.selectedUnit();
    if (!su || su.civId !== g.config.playerCivId || this.gotoMode || this.targetMode || this.pendingAttack) return;
    // Panned away, not just past the edge: a unit a few tiles beyond a phone's narrow view is
    // still the one being ordered (a Goto a short way off); one panned well away is not.
    if (this.tileOnScreen(su.x, su.y)) return;
    const w = g.map.width;
    let dx = Math.abs(su.x - Math.round(g.cameraX));
    if (w) dx = Math.min(dx, w - dx);
    const dy = Math.abs(su.y - Math.round(g.cameraY));
    if (Math.max(dx, dy) > 8) {
      g.selectedUnitId = null;
      this.clearGotoPreview();
    }
  }

  /** Last time the pointer moved over the map (MAP-AUTOPAN-AFTER-ACTION). */
  mapPointerAt = -Infinity;

  onMapClick(e: MouseEvent): void {
    const g = this.game;
    if (!g || !this.renderer || this.screen !== 'playing') return;
    const t = this.pressTile(e);
    if (!t) return;
    // TRIREME-SELECTED-OFFSCREEN: selection and camera agree. A click on the map while the
    // selected unit is off screen (the view was panned away) is about the tile clicked, not
    // an order for a unit the player cannot see.
    this.dropOffscreenSelection();
    if (this.handleUnloadTap(t.x, t.y)) return;
    if (this.handleForeignTap(t.x, t.y, false)) return;
    this.pressOwnTile(t.x, t.y, e.clientX, e.clientY);
  }

  /** Double-click a player city tile always opens the city screen (even with garrison). */
  onMapDblClick(e: MouseEvent): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || this.screen !== 'playing') return;
    if (this.overMapBanner(e.clientX, e.clientY)) return;
    // PANEL-X-CLICKTHROUGH-MAP: a double click whose first click closed a panel.
    if (mapShieldBlocksFollowUp(e.clientX, e.clientY)) return;
    if (this.gotoMode || this.gotoPreview || performance.now() - this.gotoPressAt < 800) return;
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
    this.mapPointerAt = performance.now();
    // PANEL-X-CLICKTHROUGH-MAP: where a panel just closed under the pointer, no tile
    // outline / odds badge either; the hover comes back with the next move after it.
    if (mapShieldCovers(e.clientX, e.clientY)) {
      if (r.hoverX !== -1 || r.hoverY !== -1) {
        r.hoverX = -1;
        r.hoverY = -1;
        this.requestRender();
      }
      return;
    }
    const canvas = r.canvas;
    const { sx, sy } = this.canvasPoint(e.clientX, e.clientY);
    // GOTO-HOVER-OFF-BY-ONE (b176-6, Goto to Eridu): the hover took the raw iso tile while a tap
    // takes pickTile (a city's name plate, drawn over the tile below, is the city), so the Goto
    // highlight sat one tile south of where the order would go. Hover what a tap would pick.
    const picked = this.pickMapTile(sx, sy);
    const tile = { x: picked.x, y: picked.y };
    if (tile.x !== r.hoverX || tile.y !== r.hoverY) this.requestRender();
    r.hoverX = tile.x;
    r.hoverY = tile.y;
    r.hoverSX = sx;
    r.hoverSY = sy;
    if (tile.x < 0 || tile.y < 0 || tile.x >= g.map.width || tile.y >= g.map.height) {
      canvas.style.cursor = 'default';
      return;
    }
    // ENEMY-CITY-HOVER-TIP (b177-6): a foreign city answers a hover (name, nation, size, war)
    // even with no attacker selected.
    {
      const fc = g.cityAt(tile.x, tile.y);
      const pid = g.config.playerCivId;
      const seen = !!fc && fc.civId !== pid && !!g.map.tiles[tile.y]?.[tile.x]?.explored?.[pid];
      let tip = seen ? `${fc!.name} (${CIVS[fc!.civId]?.adjective ?? 'foreign'}) · size ${fc!.size}${(g.playerCiv.atWar ?? []).includes(fc!.civId) ? ' · at war' : ''}` : '';
      // CITY-HOVER-NO-ODDS (b178): with an attacker beside it, the city's tip carries the odds
      // against its best defender too (the tip must never stand in for the odds badge).
      if (tip && !this.gotoMode && !this.targetMode) {
        const pv = this.attackPreviewAt(tile.x, tile.y, true);
        if (pv && pv.kind === 'fight') tip += ` · ${pv.pct}% ${pv.label.replace(/ — declares war.*$/, '')}`;
        else if (pv && pv.kind === 'capture') tip += ` · ${pv.label}`;
      }
      canvas.dataset.hoverCity = tip;
      // TILE-HOVER-TIP (b213): any charted tile names its terrain on hover, and the skull
      // markers say what they are (pollution / fallout: yields cut, warming, Engineers clean).
      if (!tip) {
        const t = g.map.tiles[tile.y]?.[tile.x];
        if (t?.explored?.[pid]) {
          const bits = [capitalizeTerrain(t.terrain)];
          if (t.river) bits.push('River');
          if (t.pollution) bits.push('Pollution: food, shields and trade cut, feeds global warming; Settlers or Engineers clean it (P)');
          if (t.fallout) bits.push('Nuclear fallout: yields cut, feeds nuclear winter; Settlers or Engineers clean it (P)');
          tip = bits.join(' · ');
        }
      }
      if (canvas.title !== tip) canvas.title = tip;
      canvas.dataset.hoverTile = tip;
    }
    if (viewHover(this, tile.x, tile.y)) {
      canvas.style.cursor = 'help';
      return;
    }
    if (this.gotoMode || this.targetMode) {
      canvas.style.cursor = 'crosshair';
      return;
    }
    // Combat odds on hover (desktop): badge over the hostile tile; click attacks.
    if (!this.pendingAttack) {
      const pv = this.attackPreviewAt(tile.x, tile.y, true);
      const cur = r.oddsPreview;
      if (pv && pv.kind !== 'blocked') {
        if (this.oddsClearTimer !== null) {
          window.clearTimeout(this.oddsClearTimer);
          this.oddsClearTimer = null;
        }
        if (!cur || cur.x !== tile.x || cur.y !== tile.y || cur.pct !== pv.pct) this.showAttackPreview(tile.x, tile.y, pv, false);
        canvas.style.cursor = 'crosshair';
        // ODDS-TOOLTIP-MISSING (b209): the odds also ride on the pointer's tooltip over an enemy
        // unit (a city's tip already carries them), so hovering never shows only a tile tip.
        if (!canvas.dataset.hoverCity) {
          const sel = g.selectedUnit();
          const tip = pv.kind === 'fight' ? `${sel ? g.getUnitType(sel.typeId).name + ' ' : ''}${pv.pct}% ${pv.label}` : pv.label;
          if (canvas.title !== tip) canvas.title = tip;
          canvas.dataset.reachHint = '';
        }
        return;
      }
      // ODDS-BADGE-FLICKER: passing over a gap between hostile tiles (or a sprite edge) no
      // longer blinks the badge out; it clears only once the pointer has stayed away.
      if (cur && this.oddsClearTimer === null) {
        this.oddsClearTimer = window.setTimeout(() => {
          this.oddsClearTimer = null;
          const rr = this.renderer;
          if (!rr?.oddsPreview || this.pendingAttack) return;
          if (rr.hoverX === rr.oddsPreview.x && rr.hoverY === rr.oddsPreview.y) return;
          rr.oddsPreview = null;
          this.requestRender();
        }, 300);
      }
    }
    // HOVER-NO-ODDS-FEEDBACK (b208): over a foe the selected attacker cannot reach, say why
    // there are no odds (Civ II attacks only an adjacent tile) instead of showing nothing.
    {
      const why = this.outOfReachHint(tile.x, tile.y);
      if ((canvas.dataset.reachHint ?? '') !== why) {
        canvas.dataset.reachHint = why;
        if (!canvas.dataset.hoverCity) canvas.title = why;
      }
    }
    const hit = r.hitTest(sx, sy, g);
    canvas.style.cursor =
      hit.kind === 'unit' || hit.kind === 'city-label' || hit.kind === 'city-sprite'
        ? 'pointer'
        : 'default';
  }

  /** Why the selected unit shows no odds over a visible foe at (x,y), or ''. */
  outOfReachHint(x: number, y: number): string {
    const g = this.game;
    if (!g) return '';
    const u = g.selectedUnit();
    const pid = g.config.playerCivId;
    if (!u || u.civId !== pid) return '';
    const ut = g.getUnitType(u.typeId);
    if (!ut || !(ut.attack > 0) || (ut.domain !== 'land' && ut.domain !== 'sea')) return '';
    const t = g.map.tiles[y]?.[x];
    if (!t?.visible?.[pid]) return '';
    const foeCity = g.cityAt(x, y);
    const foe = g.unitsAt(x, y).some((o: { civId: number }) => o.civId !== pid) || (!!foeCity && foeCity.civId !== pid);
    if (!foe) return '';
    const d = cheb(g.map, u.x, u.y, x, y);
    if (d <= 1) return '';
    return `${ut.name} attacks only an adjacent tile (this one is ${d} tiles away)${u.fortified ? '; it is fortified — moving it ends the fortification' : ''}.`;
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
    // MINIMAP-WRAP-SEAM: the minimap may be rotated on round worlds; undo it.
    const frac = (e.clientX - rect.left) / rect.width;
    g.cameraX = wrapCamX(g.map, this.renderer ? this.renderer.minimapColumn(frac, g.map.width) : frac * g.map.width);
    g.cameraY = Math.max(0, Math.min(g.map.height - 1, ((e.clientY - rect.top) / rect.height) * g.map.height));
    this.requestRender();
  }

  setMinimapOpen(open: boolean, persist = false): void {
    this.minimapOpen = open;
    if (persist && !this.isCompact()) {
      try {
        localStorage.setItem('epoch-ii-minimap', open ? '1' : '0');
      } catch {
        /* ignore */
      }
    }
    const shell = this.root.querySelector('#game');
    shell?.classList.toggle('minimap-open', open);
    this.root.querySelector('[data-testid="btn-minimap-toggle"]')?.setAttribute('aria-pressed', open ? 'true' : 'false');
    this.lastMiniAt = -Infinity;
    this.miniDirty = true;
    this.requestRender();
  }

  toggleDrawer(): void {
    // Desktop: the same button opens the Civ II menu panel.
    if (!this.isCompact()) {
      toggleMenuPanel(this);
      return;
    }
    // HAMBURGER-FIRST-CLICK-DEAD (b225): a stale drawerOpen (drawer not on screen) opens it.
    if (this.drawerOpen && this.root.querySelector('#game')?.classList.contains('drawer-open')) this.closeDrawer();
    else this.openDrawer();
  }

  openDrawer(): void {
    this.drawerOpen = true;
    this.root.querySelector('#game')?.classList.add('drawer-open');
    this.hideTurnReport();
    this.root.querySelector('[data-testid="btn-menu"]')?.setAttribute('aria-expanded', 'true');
    this.hideTileInfo();
  }

  closeDrawer(): void {
    if (!this.drawerOpen) return;
    this.drawerOpen = false;
    this.root.querySelector('#game')?.classList.remove('drawer-open');
    this.root.querySelector('[data-testid="btn-menu"]')?.setAttribute('aria-expanded', 'false');
    this.flushPromptsAfterMenu();
  }

  private docHandlersInstalled = false;
  private lastUserInputAt = -1e9;
  private installDocHandlersOnce(): void {
    if (this.docHandlersInstalled) return;
    this.docHandlersInstalled = true;
    document.addEventListener('pointerdown', (ev) => {
      this.lastUserInputAt = performance.now();
      const mb = this.root.querySelector('[data-testid="btn-menu"]')?.getBoundingClientRect();
      this.lastInputOnMenuBtn = !!mb && mb.width > 0 && ev.clientX >= mb.left && ev.clientX <= mb.right && ev.clientY >= mb.top && ev.clientY <= mb.bottom;
      const rep = this.root.querySelector('[data-testid="turn-report"]');
      if (!rep || rep.classList.contains('hidden')) return;
      // Only a report on screen (not one parked behind the Goto banner or a picker).
      const rr = rep.getBoundingClientRect();
      if (rr.width === 0 || rr.height === 0 || getComputedStyle(rep).visibility === 'hidden') return;
      const t = ev.target as Node | null;
      if (t && rep.contains(t)) return;
      // A press in a popup over the report (an audience, a City lost dialog) answers that popup;
      // the report stays to be read. Only the map and the HUD dismiss it.
      const el = t instanceof Element ? t : (t?.parentElement ?? null);
      if (el?.closest('.modal, [role="dialog"], [data-testid="overlay"], .confirm-layer, [data-testid="moment-layer"], [data-testid="advisor-popup"], .diplo-event, [data-testid="diplo-event-modal"]')) return;
      this.hideTurnReport(true);
    }, true);
    document.addEventListener('keydown', () => {
      this.lastUserInputAt = performance.now();
      this.lastInputOnMenuBtn = false;
    }, true);
    // MENU-DEAD-UNDER-PICKER (b214): the Science Advisor's research picker covers the ☰ button
    // with its backdrop, so a click there did nothing. It now closes the picker (the choice is
    // still asked at End Turn) and opens the menu: the menu button is never dead.
    document.addEventListener('click', (ev) => {
      if (!this.root.querySelector('[data-testid="overlay"]:not(.hidden) [data-testid="science-picker"]')) return;
      const t = ev.target as HTMLElement | null;
      if (t?.closest('.modal') || t?.closest('[data-testid="btn-menu"]')) return;
      const mb = this.root.querySelector('[data-testid="btn-menu"]')?.getBoundingClientRect();
      if (!mb || mb.width === 0 || ev.clientX < mb.left || ev.clientX > mb.right || ev.clientY < mb.top || ev.clientY > mb.bottom) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.hideOverlay();
      sfxUiClick();
      this.toggleDrawer();
    }, true);
    this.installMenuModalDeferral();
  }

  /**
   * MODALS-OVER-MENU-ALL (b214): one deferral for every modal surface, whoever opens it (an
   * advisor such as the Science Advisor's research picker, an engine prompt, a card, a
   * confirm). A surface that appears while the ☰ menu / drawer is open and that the player did
   * not just ask for waits, hidden, until the menu closes; then it shows as it was. A modal
   * the player opened (a press or key a moment ago) closes the menu instead.
   */
  static readonly MENU_DEFER_SURFACES = '[data-testid="overlay"], [data-testid="advisor-popup"], [data-testid="moment-layer"], [data-testid="herald"], .confirm-layer, .title-modal-host';
  private menuDeferVisible = new Set<Element>();
  private menuWasOpen = false;
  private lastInputOnMenuBtn = false;
  private installMenuModalDeferral(): void {
    if (typeof MutationObserver === 'undefined') return;
    const shown = (el: Element): boolean => el.isConnected && !el.classList.contains('hidden') && !el.hasAttribute('hidden') && !el.classList.contains('is-out') && el.getBoundingClientRect().width + el.getBoundingClientRect().height > 0;
    const check = () => {
      const now = new Set<Element>();
      for (const el of this.root.querySelectorAll(App.MENU_DEFER_SURFACES)) {
        if (el.classList.contains('menu-deferred') || shown(el)) now.add(el);
      }
      const fresh = [...now].filter((el) => !this.menuDeferVisible.has(el) && !el.classList.contains('menu-deferred'));
      this.menuDeferVisible = now;
      // However the menu closed (Esc, a code path, the drawer's own close), what waited shows.
      if (!this.menuIsOpen()) {
        this.menuWasOpen = false;
        if (this.root.querySelector('.menu-deferred')) this.releaseMenuDeferred();
        return;
      }
      // POPUP-OVER-MENU (b215): the menu opening is the player's newest choice: whatever was up
      // (a card raised under the research picker, a report) steps behind it until it closes.
      const justOpened = !this.menuWasOpen;
      this.menuWasOpen = true;
      if (justOpened) {
        for (const el of now) if (!el.classList.contains('menu-deferred')) el.classList.add('menu-deferred');
        return;
      }
      if (!fresh.length) return;
      // A press on ☰ itself is not a request for a modal: it never makes the menu give way.
      if (performance.now() - this.lastUserInputAt < 500 && !this.lastInputOnMenuBtn) {
        // The player's own command: the menu gives way.
        this.closeAnyMenu();
        return;
      }
      for (const el of fresh) el.classList.add('menu-deferred');
    };
    new MutationObserver(check).observe(this.root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-expanded'] });
  }
  private closeAnyMenu(): void {
    const p = this.root.querySelector('[data-testid="menu-panel"]') as HTMLElement | null;
    if (p && !p.hidden) {
      p.hidden = true;
      this.root.querySelector('[data-testid="btn-menu"]')?.setAttribute('aria-expanded', 'false');
    }
    if (this.drawerOpen) {
      this.drawerOpen = false;
      this.root.querySelector('#game')?.classList.remove('drawer-open');
      this.root.querySelector('[data-testid="btn-menu"]')?.setAttribute('aria-expanded', 'false');
    }
    this.flushPromptsAfterMenu();
  }
  private releaseMenuDeferred(): void {
    this.root.querySelectorAll('.menu-deferred').forEach((el) => el.classList.remove('menu-deferred'));
  }

  /** PROMPT-CLOSES-MENU (b212): a turn-start production prompt waits while the menu is open. */
  promptAfterMenu = false;
  menuIsOpen(): boolean {
    if (this.root.querySelector('[data-testid="btn-menu"]')?.getAttribute('aria-expanded') !== 'true') return false;
    // A stale aria-expanded (the drawer closed by a code path) is not an open menu.
    const p = this.root.querySelector('[data-testid="menu-panel"]') as HTMLElement | null;
    return this.drawerOpen || (!!p && !p.hidden);
  }
  /** MODALS-OVER-MENU (b213): cards, reports and pickers due while the menu is open wait for it. */
  afterMenuQueue: (() => void)[] = [];
  whenMenuClosed(fn: () => void): void {
    if (!this.menuIsOpen()) {
      fn();
      return;
    }
    this.afterMenuQueue.push(fn);
  }
  flushPromptsAfterMenu(): void {
    this.releaseMenuDeferred();
    if (this.afterMenuQueue.length) {
      const q = this.afterMenuQueue.splice(0);
      window.setTimeout(() => {
        for (let i = 0; i < q.length; i++) {
          if (this.menuIsOpen()) {
            this.afterMenuQueue.push(...q.slice(i));
            return;
          }
          try {
            q[i]!();
          } catch (err) {
            console.error(err);
          }
        }
      }, 0);
    }
    if (!this.promptAfterMenu) return;
    this.promptAfterMenu = false;
    // After the menu's own command has run: it may have opened a dialog, which goes first.
    window.setTimeout(() => {
      if (this.menuIsOpen() || !this.game || this.game.gameOver) return;
      if (!this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden')) {
        this.promptAfterMenu = true;
        return;
      }
      this.maybeShowProductionPicker(true);
    }, 0);
  }

  onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Tab') this.focusIntentAt = performance.now();
    if (e.key === 'Escape' && this.escCloseTitleModal()) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // SAVE-NAME-FIRST-KEY-COMMITS: also trust document.activeElement (capture-phase target
    // can disagree); never treat keys as hotkeys while a field is focused.
    // SAVE-NAME-GARBLED-TYPING: Ctrl/Cmd+A always selects the save-name field contents while
    // Save/Load is open (even if focus slipped off the input).
    const nameFieldEarly = this.saveNameField();
    if (nameFieldEarly && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      e.stopPropagation();
      nameFieldEarly.focus({ preventScroll: true });
      nameFieldEarly.select();
      return;
    }
    if (this.isTypingTarget(e.target)) return;
    // SAVE-NAME-DIGITS-HYPHEN / SAVE-NAME-FAST-TYPING / SAVE-NAME-GARBLED-TYPING: Save/Load is
    // open but focus slipped off its name field. Do not jump the caret to the end (that
    // scrambled fast typing). Insert / delete at the current selection instead, and never
    // treat the key as a map hotkey. Enter or Space on a button only activates it when the
    // player put focus there (Tab or a press).
    const nameField = this.saveNameField();
    if (nameField && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== 'Escape') {
      const a = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const activates = (e.key === ' ' || e.key === 'Enter') && !!a && !!a.closest('button, a, [role="button"]') && this.isDeliberateFocus(a);
      if (activates) return;
      const editAtCaret = (mutate: (v: string, start: number, end: number) => { value: string; caret: number } | null) => {
        e.preventDefault();
        e.stopPropagation();
        nameField.focus({ preventScroll: true });
        const start = nameField.selectionStart ?? nameField.value.length;
        const end = nameField.selectionEnd ?? nameField.value.length;
        const next = mutate(nameField.value, start, end);
        if (!next) return;
        const max = nameField.maxLength > 0 ? nameField.maxLength : 48;
        nameField.value = next.value.slice(0, max);
        const caret = Math.min(next.caret, nameField.value.length);
        try {
          nameField.setSelectionRange(caret, caret);
        } catch {
          /* ignore */
        }
        nameField.dispatchEvent(new Event('input', { bubbles: true }));
      };
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        nameField.focus({ preventScroll: true });
        return;
      }
      if (e.key.length === 1) {
        editAtCaret((v, start, end) => ({ value: v.slice(0, start) + e.key + v.slice(end), caret: start + e.key.length }));
        return;
      }
      if (e.key === 'Backspace') {
        editAtCaret((v, start, end) => {
          if (start !== end) return { value: v.slice(0, start) + v.slice(end), caret: start };
          if (start <= 0) return null;
          return { value: v.slice(0, start - 1) + v.slice(start), caret: start - 1 };
        });
        return;
      }
      if (e.key === 'Delete') {
        editAtCaret((v, start, end) => {
          if (start !== end) return { value: v.slice(0, start) + v.slice(end), caret: start };
          if (start >= v.length) return null;
          return { value: v.slice(0, start) + v.slice(start + 1), caret: start };
        });
        return;
      }
      return;
    }
    // Civ II menu hotkeys, view mode and city ←/→ (src/ui/commands.ts).
    if (handleHotkey(this, e)) return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    const g = this.game;
    if (!g) return;

    // GEN-21: "Enter key closes city screen".
    // SUPPORTED-UNIT-ROW-NOT-CLICKABLE: Enter on a focused supported-unit row activates it.
    const onSupportRow = e.target instanceof HTMLElement && !!e.target.closest('[data-support-unit]');
    if (k === 'enter' && this.screen === 'city' && gamePref('enterClosesCity') && !onSupportRow) {
      const x = this.root.querySelector('[data-testid="city-modal"] [data-testid="btn-modal-close"]') as HTMLElement | null;
      if (x) {
        e.preventDefault();
        e.stopPropagation();
        x.click();
        return;
      }
    }

    // END-TURN-HIDDEN-MIDTURN (b210): Shift+Enter is End Player Turn (units left waiting).
    if (k === 'enter' && e.shiftKey && this.screen === 'playing') {
      e.preventDefault();
      e.stopPropagation();
      if (this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden') !== false) this.menuEndTurn();
      return;
    }
    if (k === 'enter' && this.screen === 'playing') {
      e.preventDefault();
      e.stopPropagation();
      const overlayOpen = !this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden');
      if (overlayOpen) return;
      if (this.syncEndGameUi()) {
        this.focusPlayShell();
        return;
      }
      // Enter performs the next-action disc (research → production → next unit → end turn).
      this.onEndTurnPressed(null, 'key');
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
        if (this.screen !== 'science-picker') {
          this.showSciencePicker(this.sciencePickerDiscovered);
        }
        this.flashSciencePickerHint();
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
        if (this.targetMode) {
          this.cancelTargetMode();
          return;
        }
        if (this.pendingAttack || this.renderer?.oddsPreview) {
          this.clearAttackPreview();
          return;
        }
        const info = this.root.querySelector('[data-testid="tile-info"]');
        if (info && !info.classList.contains('hidden')) {
          this.hideTileInfo();
          return;
        }
        if (this.unitsHereAt) {
          this.hideUnitsHere();
          return;
        }
        if (this.actionSheet) {
          this.actionSheet = null;
          this.renderActionBar();
          return;
        }
        // ESC-DESELECT (b179): with nothing else to dismiss, Esc first lets go of the
        // selected unit; a second Esc opens the game menu.
        if (g.selectedUnitId != null) {
          g.selectedUnitId = null;
          this.updateHUD();
          this.requestRender();
          return;
        }
        // Nothing left to dismiss: Esc opens the game menu (Options), like classic PC games.
        sfxUiOpenModal();
        this.showGameOptions();
        return;
      }
      // CEASEFIRE-NO-X (b180): an envoy's offer waits for an answer; Esc does not dismiss it.
      if (this.root.querySelector('[data-needs-answer="1"]')) {
        e.preventDefault();
        return;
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
      this.selectNextMovableUnit({ cycle: true });
      this.updateHUD();
      this.focusPlayShell();
      return;
    }
    // Civ II: Ctrl+N ends the turn even with units still unmoved.
    if (e.ctrlKey && k === 'n') {
      e.preventDefault();
      e.stopPropagation();
      const overlayOpen = !this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden');
      if (overlayOpen || this.syncEndGameUi()) return;
      if (this.endTurnBlockedByResearch()) return;
      if (this.maybeShowProductionPicker(true)) return;
      this.requestEndTurn();
      this.focusPlayShell();
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Civ II keypad / arrow keys move the selected unit (Shift+arrows pan the map).
    const dir = e.shiftKey && k.startsWith('arrow') ? null : App.keyDirection(e);
    if (dir) {
      e.preventDefault();
      this.keyMoveSelected(dir[0], dir[1]);
      return;
    }
    if (k === 'c') {
      this.centerOnSelection();
      return;
    }
    const sel = g.selectedUnit();
    const act = sel && sel.civId === g.config.playerCivId ? this.hotkeyAction(k, e.shiftKey, sel) : null;
    if (act) {
      e.preventDefault();
      this.runUnitAction(act);
      return;
    }
    if (k === '=' || k === '+') this.zoomBy(0.1);
    if (k === '-' || k === '_') this.zoomBy(-0.1);
  }

  /**
   * Map direction for a movement key (Civ II keypad on the isometric map: 8 = up the
   * screen), or null. Numeric keypad (by code, NumLock on or off), arrow keys, and
   * Home / End / Page Up / Page Down for the diagonals.
   */
  static keyDirection(e: { key: string; code?: string }): [number, number] | null {
    // Screen directions on the iso map: up = (-1,-1), right = (+1,-1), down = (+1,+1), left = (-1,+1).
    const byCode: Record<string, [number, number]> = {
      Numpad8: [-1, -1],
      Numpad2: [1, 1],
      Numpad4: [-1, 1],
      Numpad6: [1, -1],
      Numpad7: [-1, 0],
      Numpad9: [0, -1],
      Numpad1: [0, 1],
      Numpad3: [1, 0],
    };
    const byKey: Record<string, [number, number]> = {
      ArrowUp: [-1, -1],
      ArrowDown: [1, 1],
      ArrowLeft: [-1, 1],
      ArrowRight: [1, -1],
      Home: [-1, 0],
      PageUp: [0, -1],
      End: [0, 1],
      PageDown: [1, 0],
    };
    if (e.code && byCode[e.code]) return byCode[e.code]!;
    return byKey[e.key] ?? null;
  }

  /** PEACE-BORDER-BLOCK-SILENT: say why the Goto just ordered for this unit stopped short. */
  toastMoveBlock(unitId: number): void {
    const b = this.game?.lastMoveBlock;
    if (!b || b.unitId !== unitId) return;
    this.game!.lastMoveBlock = null;
    this.showToast(b.reason);
  }

  /**
   * Keypad / arrow move for the selected unit (Civ II): step (or attack, enter a city,
   * board, land) one tile in that direction, through the same handlers as a tap.
   */
  keyMoveSelected(dx: number, dy: number): void {
    const g = this.game;
    if (!g || this.screen !== 'playing') return;
    const u = g.selectedUnit();
    if (!u || u.civId !== g.config.playerCivId) return;
    if (this.targetMode) this.cancelTargetMode(false);
    if (this.gotoMode) {
      this.gotoMode = false;
      this.clearGotoPreview();
    }
    const x = wrapX(g.map, u.x + dx);
    const y = u.y + dy;
    if (x < 0 || y < 0 || x >= g.map.width || y >= g.map.height) return;
    const ut = g.getUnitType(u.typeId);
    if (u.movesLeft <= 0) {
      this.showToast(`${ut.name} ${hasHave(ut.name)} no moves left this turn.`);
      return;
    }
    this.clearAttackPreview();
    if (this.handleUnloadTap(x, y) || this.handleForeignTap(x, y, false)) {
      this.handlePendingArrival();
      this.updateHUD();
      return;
    }
    if (u.fortified || u.orders === 'sentry' || u.orders === 'sleep') g.wakeUnit(u);
    const before = { x: u.x, y: u.y };
    // PEACE-BORDER-BLOCK-SILENT: only toast a reason this step produced (not a stale line).
    const prevStatus = g.statusMessage;
    g.statusMessage = '';
    const ok = g.tryMoveOrAttack(u, x, y);
    // MOVE-INTO-UNEXPLORED (c): a refused step always says why (water used to fail silently).
    if (!ok && g.units.includes(u) && before.x === u.x && before.y === u.y) this.showToast(g.statusMessage || g.stepBlockReason(u, x, y) || `${ut.name} cannot move there.`);
    if (!g.statusMessage) g.statusMessage = prevStatus;
    if (g.units.includes(u) && !this.tileComfortablyOnScreen(u.x, u.y)) {
      g.cameraX = u.x;
      g.cameraY = u.y;
    }
    this.handlePendingArrival();
    this.updateHUD();
    // NUMPAD-ZERO-MOVES-HANDOFF: a keypad step that spends the last move hands off to the
    // next unit at once, like the click path (the next key press is for that unit, not a
    // "no moves left" toast for this one).
    if (ok && g.selectedUnitId === u.id && u.movesLeft <= 0 && this.screen === 'playing' && !g.pendingArrival && !this.pendingAttack) {
      this.cancelAutoAdvance();
      if (this.selectNextMovableUnit({ keepCameraIfVisible: true })) this.updateHUD();
    } else this.maybeAutoAdvance();
    this.requestRender();
  }

  /**
   * Unit hotkeys (Civ II letters, context-aware). f: fortify (Settlers: fortress);
   * s: sentry; w: wait; u: unload a ship / land a passenger / wake; p: clean pollution
   * (Settlers), paradrop (Paratroopers) or pillage (asks first; Shift+P pillages at
   * once); l: airlift; h: go home (in a city: rehome); e: airbase; Shift+D: disband.
   */
  hotkeyAction(k: string, shift: boolean, u: import('../game/types').Unit): string | null {
    const g = this.game!;
    const ut = g.getUnitType(u.typeId);
    const asleep = u.fortified || u.orders === 'sleep' || u.orders === 'sentry' || g.hasActiveGoto(u);
    const tile = tileAt(g.map, u.x, u.y);
    const ownCity = g.cityAt(u.x, u.y)?.civId === u.civId;
    switch (k) {
      case 'u':
        if (!(u.cargo?.length || u.embarkedOn !== null) && !asleep) return null;
        return u.cargo?.length || u.embarkedOn !== null ? 'unload' : 'wake';
      case 'w':
        return 'wait';
      case 's':
        return shift ? null : 'sentry';
      case 'b':
        return ut.domain === 'air' ? 'rebase' : 'found';
      case 'f':
        return ut.settler ? 'fortress' : 'fortify';
      case 'i':
        return 'irrigate';
      case 'm':
        return shift ? null : 'mine';
      case 'r':
        return tile?.road || ownCity ? 'rail' : 'road';
      case 'e':
        return ut.settler ? 'airbase' : null;
      case 'l':
        return 'airlift';
      case 'o':
        return ut.engineer ? 'transform' : null;
      case 'g':
        return 'goto';
      case 'p':
        if (ut.settler && !(tile?.pollution || tile?.fallout)) return null;
        return ut.paradropRange ? 'paradrop' : ut.settler ? 'clean' : shift ? 'pillage' : 'pillage-ask';
      case 'h':
        return ownCity ? 'rehome' : 'gohome';
      case 'j':
        return ut.popCost ? 'join' : null;
      case 'd':
        if (!shift) return null;
        return 'disband';
      case 'x':
        return ut.settler || ut.domain === 'air' ? null : 'explore';
      case 'k':
        return ut.settler ? 'auto' : null;
      default:
        return null;
    }
  }

  afterTurn(): void {
    const g = this.game!;
    if (g.gameOver || g.screen === 'victory' || g.screen === 'defeat') {
      // updateHUD syncs turn/year then surfaces end screen + hides toast
      this.updateHUD();
      return;
    }
    this.updateHUD();
    // A lost city is a blocking alert (never a toast that fades on its own).
    const losses = (Array.isArray(g.playerCityLossAlerts) ? g.playerCityLossAlerts : []).filter(
      (m) => m && !this.shownLossAlerts.has(m)
    );
    if (losses.length) {
      for (const m of losses) this.shownLossAlerts.add(m);
      this.showCityLossAlert(losses, () => this.afterTurn());
      return;
    }
    // AI leaders who asked for an audience this turn speak first.
    if (this.showDiploEvents(() => this.afterTurn())) return;
    // Engine prompts (Civ II pop-ups): "Start a revolution to adopt Monarchy?"
    if (this.maybeShowEnginePrompt(() => this.afterTurn())) return;
    // Barbarian ransom demand for an undefended city.
    if (this.maybeShowRansom(() => this.afterTurn())) return;
    const discovered = g.playerJustDiscovered;
    g.playerJustDiscovered = null;
    if ((discovered || this.needsSciencePicker()) && this.maybeShowSciencePicker(discovered)) return;
    this.autoChooseProduction();
    // PROD-PROMPT-REPEATS (b212): a city the player answered "Later" is not asked again each turn.
    if (this.maybeShowProductionPicker(true)) return;
    this.checkGotoIntents();
    // A Goto that ended in a foreign city (Envoy/Agent) or trade city (Caravan) asks now.
    this.handlePendingArrival();
  }

  /**
   * Render the first of `game.pendingPrompts` (engine3). Revolution: Yes opens the
   * government screen with the new government preselected; Later dismisses it.
   */
  maybeShowEnginePrompt(onDone?: () => void): boolean {
    const g = this.game;
    if (!g) return false;
    const list = (g as unknown as { pendingPrompts?: { id: number; kind: string; title?: string; text?: string; governments?: GovernmentId[]; techId?: string | null; techVia?: string }[] }).pendingPrompts;
    if (!Array.isArray(list) || !list.length) return false;
    const pr = list[0]!;
    const resolve = (accept: boolean, choice?: GovernmentId) => {
      const fn = (g as unknown as { resolvePrompt?: (id: number, a: boolean, c?: GovernmentId) => string }).resolvePrompt;
      if (typeof fn === 'function') fn.call(g, pr.id, accept, choice);
      else list.shift();
    };
    if (pr.kind !== 'revolution' || !Array.isArray(pr.governments) || !pr.governments.length) {
      resolve(false);
      return false;
    }
    const civ = g.playerCiv;
    const govs = pr.governments.filter((id) => GOVERNMENTS.some((x) => x.id === id));
    if (!govs.length || civ.anarchyTurns > 0 || govs.includes(civ.government as GovernmentId)) {
      resolve(false);
      return false;
    }
    const first = getGovernment(govs[0]!);
    const tech = pr.techId ? TECHS.find((t) => t.id === pr.techId)?.name : null;
    const anarchyLen = this.revolutionLen();
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    sfxUiOpenModal();
    const names = govs.map((id) => govPromptName(id));
    overlay.innerHTML = `
      <div class="modal prompt-modal" data-testid="revolution-prompt" role="alertdialog" aria-modal="true">
        ${this.modalTitlebar(escAttr(pr.title || 'Revolution?'), '', 'btn-prompt-x')}
        <div class="modal-body">
          <p class="prompt-lead">${tech ? `${techGainLead(pr.techVia)} <strong>${escAttr(tech)}</strong>. ` : ''}Start a revolution to adopt <strong>${escAttr(names.join(' or '))}</strong>?</p>
          <p class="muted">${escAttr(first.desc)}</p>
          <p class="muted">Currently: ${escAttr(governmentLabel(civ))}. A revolution now means ${anarchyLen} turn${anarchyLen > 1 ? 's' : ''} of anarchy.</p>
          <div class="btn-row">
            <button type="button" data-testid="btn-prompt-later">Later</button>
            <button type="button" class="primary" data-testid="btn-prompt-yes">Yes — choose government</button>
          </div>
        </div>
      </div>`;
    this.screen = 'playing';
    const later = () => {
      resolve(false);
      this.hideOverlay();
      this.updateHUD();
      onDone?.();
    };
    overlay.querySelector('[data-testid="btn-prompt-later"]')!.addEventListener('click', later);
    overlay.querySelector('[data-testid="btn-prompt-x"]')!.addEventListener('click', later);
    overlay.querySelector('[data-testid="btn-prompt-yes"]')!.addEventListener('click', () => {
      sfxUiConfirm();
      // The government screen's own confirm starts the revolution.
      resolve(false);
      this.hideOverlay();
      this.showGov();
      this.govPick = govs[0]!;
      this.showGov();
      this.root.querySelector('[data-testid="gov-confirm"]')?.scrollIntoView({ block: 'nearest' });
    });
    return true;
  }

  promptCheckQueued = false;
  /** Mid-turn prompts (tech from a hut / trade): show once the map is idle. */
  schedulePromptCheck(): void {
    const g = this.game as unknown as { pendingPrompts?: unknown[] } | null;
    if (this.promptCheckQueued || !g || !Array.isArray(g.pendingPrompts) || !g.pendingPrompts.length) return;
    this.promptCheckQueued = true;
    window.setTimeout(() => {
      this.promptCheckQueued = false;
      const idle = this.screen === 'playing' && !!this.root.querySelector('[data-testid="overlay"].hidden');
      if (idle) this.maybeShowEnginePrompt();
    }, 0);
  }

  /**
   * SILENT-DISBAND-ON-CAPTURE: the disband lines (Game.playerLossDisbands) for one City lost
   * message — "Giza has fallen…", "Giza was destroyed…", "Giza revolted and joined…".
   */
  lossDisbandsFor(message: string): { text: string; x: number; y: number; cityId?: number }[] {
    const list = Array.isArray(this.game?.playerLossDisbands) ? this.game!.playerLossDisbands : [];
    return list.filter((e) => e && message.startsWith(`${e.city} `)).flatMap((e) => e.lines);
  }

  /** Loss alerts already shown (the engine keeps them until the next End Turn). */
  shownLossAlerts = new Set<string>();

  /** Blocking "city lost" modal with a jump to the city. */
  showCityLossAlert(messages: string[], onDone: () => void): void {
    const g = this.game!;
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const city = g.cities.find((c) => messages.some((m) => m.startsWith(c.name)));
    // POSTGAME-ELIMINATION-NO-SCREEN: say so when the lost city was the player's last one.
    const pid = g.config.playerCivId;
    const lastLost = g.playerLastCityLost;
    const wasLast =
      !!lastLost && !g.cities.some((c) => Number(c.civId) === pid) && messages.some((m) => m.startsWith(lastLost.name));
    const fate = !wasLast
      ? ''
      : g.civs[pid]?.alive === false
        ? 'With no cities or settlers left, your civilization has been eliminated.'
        : 'Your Settlers can still found a new city.';
    overlay.innerHTML = `
      <div class="modal loss-modal" data-testid="city-loss-alert" role="alertdialog" aria-modal="true">
        ${this.modalTitlebar('City lost', '', 'btn-loss-x')}
        <div class="modal-body">
          ${messages
            .map((m) => {
              const gone = this.lossDisbandsFor(m);
              return `<p class="loss-line">${escAttr(m)}</p>${
                gone.length
                  ? `<ul class="loss-disbanded" data-testid="city-loss-disbanded">${gone.map((d) => `<li>${escAttr(d.text)}</li>`).join('')}</ul>`
                  : ''
              }`;
            })
            .join('')}
          ${wasLast ? `<p class="loss-line" data-testid="city-loss-last"><strong>${escAttr(lastLost!.name)} was your last city.</strong></p>` : ''}
          ${fate ? `<p data-testid="city-loss-fate">${escAttr(fate)}</p>` : ''}
          ${cityLossFootnotes(messages)
            .map((n) => `<p class="muted" data-testid="city-loss-note">${escAttr(n)}</p>`)
            .join('')}
          <div class="btn-row">
            ${city ? `<button type="button" data-testid="btn-loss-show">Show on map</button>` : ''}
            <button type="button" class="primary" data-testid="btn-loss-ok">Understood</button>
          </div>
        </div>
      </div>`;
    this.screen = 'playing';
    const done = (show: boolean) => {
      this.hideOverlay();
      if (show && city) {
        g.cameraX = city.x;
        g.cameraY = city.y;
        this.requestRender();
      }
      onDone();
    };
    overlay.querySelector('[data-testid="btn-loss-ok"]')!.addEventListener('click', () => done(false));
    overlay.querySelector('[data-testid="btn-loss-x"]')!.addEventListener('click', () => done(false));
    overlay.querySelector('[data-testid="btn-loss-show"]')?.addEventListener('click', () => done(true));
  }

  /** Empire income per turn: city gold minus building upkeep (engine formulas). */
  /** WONDER-OBSOLETE-REASON (b230): 'Obsolete: Flight known' for a wonder whose effect a known advance has ended. */
  wonderObsoleteNote(civId: number, id: string): string {
    const g = this.game;
    const b = BUILDINGS.find((x) => x.id === id);
    const civ = g?.civs[civId];
    if (!b?.wonder || !b.obsoleteBy || !civ || !Array.isArray(civ.techs) || !civ.techs.includes(b.obsoleteBy)) return '';
    return `Obsolete: ${getTech(b.obsoleteBy)?.name ?? b.obsoleteBy} known (no effect for us)`;
  }

  netGold(): { income: number; upkeep: number; net: number; coinage: number } {
    const g = this.game;
    if (!g) return { income: 0, upkeep: 0, net: 0, coinage: 0 };
    const civ = g.playerCiv;
    let income = 0;
    // GOLD-FORECAST-COINAGE: End Turn also turns a Coinage city's shields into gold
    // (processCity); the forecast counts them so it matches what the treasury gains.
    let coinage = 0;
    for (const c of g.cities) {
      if (c.civId !== civ.id || isInDisorder(c)) continue;
      // HUD-VS-TURNEND (b230 T396): End Turn moves citizens off a starving layout before it
      // counts taxes, so the forecast uses that layout too (QA: +4 shown, the taxman undone).
      let fix: ReturnType<typeof g.pendingLayoutFix> = null;
      try { fix = g.pendingLayoutFix(c); } catch { fix = null; }
      const y = calcCityYield(fix ? fix.trial : c, g.map, civ, g.capitalDistance(c), g.cities);
      income += Math.max(0, y.gold);
      if (c.production && BUILDINGS.find((b) => b.id === c.production)?.coinage) coinage += Math.max(0, y.shields);
    }
    income += coinage;
    const upkeep = civBuildingMaintenance(g.cities, civ.id, civ);
    return { income, upkeep, net: income - upkeep, coinage };
  }

  /** Warnings the player should see before the next turn goes wrong. */
  /**
   * STARVE-WARN-NOT-LOGGED (b213): a standing warning (starvation, a blocked tile, unit upkeep)
   * goes to the Log once per city each time it changes, not only to toasts and the report.
   */
  warnLogFromTurn = 0;
  logWarningOnce(text: string, c: { x: number; y: number; id: number; name: string; civId: number }): void {
    const g = this.game;
    if (!g) return;
    // The turn a game is loaded on was logged when it was played: only turns played (or
    // changed) in this session add lines, so a load never trims older lines for repeats.
    if (g.turn <= this.warnLogFromTurn) return;
    const t = g.logTurn();
    if (coerceArrayProp<GameLogEntry>(g, 'logEntries').some((e) => e.turn === t && e.text === text)) return;
    g.logQuiet(text, 'city', c as any, [g.config.playerCivId]);
    // STALE-DUP-REPORT-LINES (b217): a standing warning is shown live (⚠) by the report; its log
    // copy is history, never picked up later as this turn's news.
    const logged = coerceArrayProp<GameLogEntry>(g, 'logEntries');
    const last = logged[logged.length - 1];
    if (last && last.text === text) this.reportedLogs.add(last);
  }

  foresightWarnings(opts: { throttle?: boolean } = {}): { text: string; x?: number; y?: number; cityId?: number; sub?: string }[] {
    const g = this.game;
    if (!g) return [];
    const out: { text: string; x?: number; y?: number; cityId?: number; sub?: string }[] = [];
    const civ = g.playerCiv;
    const { net } = this.netGold();
    if (net < 0) {
      const turns = Math.floor(civ.gold / -net);
      // NO-COINAGE-EARLY (b229): with tax already capped, the warning names the way out
      // (and the tech Coinage needs) instead of only counting down.
      let fix = '';
      try {
        if (treasuryBroke(g)) fix = ` ${brokeFixes(g)}`;
      } catch {
        fix = '';
      }
      if (turns <= 5) out.push({ text: (turns <= 0 ? `Treasury is empty (${net} gold/turn): buildings will be sold next turn!` : `Treasury will be empty in ${turns} turn${turns === 1 ? '' : 's'} (${net} gold/turn); buildings will then be sold.`) + fix });
    }
    // LAST-DEFENDER-NO-WARNING: a city about to be left undefended leads the list, so the
    // report's first rows and the notification stack always carry it.
    const urgent: typeof out = [];
    const plans = new Map(this.upkeepPlans().map((p) => [p.city, p.plan]));
    for (const c of g.cities) {
      if (c.civId !== civ.id) continue;
      const y = calcCityYield(c, g.map, civ, g.capitalDistance(c), g.cities);
      // UPKEEP-DISBANDS-NEW-UNIT / UPKEEP-DISBANDS-LAST-DEFENDER: the units processCity will
      // actually disband, from the plan End Turn itself follows (Game.cityUpkeepPlan).
      // BARB-NEAR-UNDEFENDED (b230): a city with no defender inside and a Barbarian unit within
      // 3 tiles is said first (Ashur, founded T198 with raiders in sight, got no word).
      {
        const defended = g.units.some((u) => u.civId === civ.id && u.x === c.x && u.y === c.y && g.getUnitType(u.typeId).defense > 0 && !g.getUnitType(u.typeId).settler);
        if (!defended) {
          let near: { d: number; name: string } | null = null;
          for (const u of g.units) {
            if (u.civId !== BARBARIAN_CIV_ID && !g.civs[u.civId]?.isBarbarian) continue;
            const d = cheb(g.map, u.x, u.y, c.x, c.y);
            if (d <= 3 && (!near || d < near.d)) near = { d, name: g.getUnitType(u.typeId).name };
          }
          if (near) urgent.push({ text: `${c.name} has no defender and a Barbarian ${near.name} is ${near.d} tile${near.d === 1 ? '' : 's'} away. Move a unit in or build a defender.`, x: c.x, y: c.y, cityId: c.id });
        }
      }
      const plan = plans.get(c);
      if (plan?.deficit) {
        // STARVE-WARN-REPEATS (b212): the same "spends all N shields … is disbanded" line is
        // said once per change, like the starvation line (Antium repeated it every turn).
        const text = g.upkeepPlanText(c, plan);
        const seen = this.upkeepRiskSeen.get(c.id);
        if (!opts.throttle || !seen || seen.text !== text || seen.turn === g.turn) (plan.undefended ? urgent : out).push({ text, x: c.x, y: c.y, cityId: c.id });
        if (opts.throttle && (!seen || seen.text !== text)) {
          this.upkeepRiskSeen.set(c.id, { text, turn: g.turn });
          this.logWarningOnce(text, c);
        }
      } else {
        const risk = g.upkeepAtRiskText(c);
        // UPKEEP-WARN-REPEATS (b208): the early "spends all N shields" warning is a standing
        // condition, not news: it shows the turn it appears (or changes), not every turn after
        // (Rome, Neapolis … repeated T301-315 while nothing was ever disbanded). The city
        // screen's hint keeps saying it for as long as it holds.
        // SHIELD-STRAIN-WARN-SPAM (b225): once said, the same line is not said again when the
        // condition lapses and comes back (Pompeii T685 → T693), nor after a reload: the last
        // copy in the Log counts as said.
        let seen = this.upkeepRiskSeen.get(c.id);
        if (risk && !seen) {
          const prev = [...coerceArrayProp<GameLogEntry>(g, 'logEntries')].reverse().find((e) => typeof e.text === 'string' && e.text.startsWith(`${c.name} spends all `));
          if (prev && prev.text === risk && prev.turn < g.logTurn()) {
            seen = { text: risk, turn: prev.turn };
            this.upkeepRiskSeen.set(c.id, seen);
          }
        }
        if (risk && (!seen || seen.text !== risk || seen.turn === g.turn)) {
          out.push({ text: risk, x: c.x, y: c.y, cityId: c.id });
          if (!seen || seen.text !== risk) {
            this.upkeepRiskSeen.set(c.id, { text: risk, turn: g.turn });
            if (opts.throttle) this.logWarningOnce(risk, c);
          }
        }
      }
      if (y.food < 0) {
        // GROWTH-REPORT-STARVING-MISMATCH: the same net food as the city list (calcCityYield,
        // after upkeep and the tiles as they are now), with the turns until the granary runs
        // out — the turn processCity disbands a Settler or shrinks the city.
        const net = y.food;
        const turns = starveTurnsLeft(c.food, net);
        const when = turns === 1 ? 'next turn' : `in ${turns} turns`;
        // STARVE-WARN-WRONG-UNIT: same pick as processCity (first supported settler-flagged
        // unit — Settler or Engineers), not a hard-coded "Settler".
        const foodUnit = g.supportedUnits(c).find((u) => g.getUnitType(u.typeId).settler);
        const foodUnitName = foodUnit ? g.getUnitType(foodUnit.typeId).name : '';
        // "a Settler" / "Engineers" (already plural).
        const foodWho = foodUnitName.endsWith('s') ? foodUnitName : aOrAn(foodUnitName);
        // SIZE1-STARVING-FALSE: a size-1 city with no Settlers to disband cannot starve — it
        // only cannot grow (as Auto-assign and the city screen say), told once, not each turn.
        const stalled = !foodUnit && c.size <= 1;
        // RAVENNA-GREW-AND-STARVES (b227 #2): a city that just grew into a size it cannot feed
        // says so, instead of "grew to size 9" beside a bare "is starving" on the same turn.
        const grew = !stalled && g.grewTo?.get(c.id) === c.size && c.size > 1;
        const head = stalled
          ? `${c.name} cannot grow (${net} food/turn)`
          : `${c.name} is starving (${net} food/turn)${grew ? ` since it grew to size ${c.size}` : ''}`;
        // STARVE-WARN-SIZE1-NEVER-SHRINKS: the engine only shrinks a city above size 1
        // (a size-1 city's granary just stays empty), so it is said once the box is empty.
        // Look-ahead like the treasury warning: up to 5 turns out.
        // HASTINGS-SILENT-STARVE: a city that went from fed to starving over the last End Turn
        // is named at once, however long its granary lasts — with the unit that blocks a
        // worked tile when that is why (BLOCKED-TILE-NO-FALLBACK).
        const fresh = !!g.newlyStarving?.has(c.id);
        const blocked = Array.isArray(c.displaced) ? c.displaced : [];
        // BLOCKED-TILE-NO-FALLBACK: a unit on the tile that fed the city, and no layout that
        // feeds it — said every turn, plainly, whatever the granary holds.
        // LENDER-CITY-STARVES: every starvation warning names its cause — a blocked tile and its
        // unit, a tile another of our cities works, or that no layout feeds it.
        const where = (o: { dx: number; dy: number }) => {
          const x = wrapX(g.map, c.x + o.dx);
          const y = c.y + o.dy;
          const t = g.map.tiles[y]?.[x];
          const terrain = t ? String(TERRAIN_NAMES[t.terrain as keyof typeof TERRAIN_NAMES] ?? 'food').toLowerCase() : 'food';
          const dir = `${o.dy < 0 ? 'north' : o.dy > 0 ? 'south' : ''}${o.dy && o.dx ? '-' : ''}${o.dx < 0 ? 'west' : o.dx > 0 ? 'east' : ''}`;
          return { terrain, dir, x, y };
        };
        const tail = foodUnit
          ? `${foodWho} will be disbanded ${when}`
          : c.size > 1
            ? grew
              ? `it will shrink back to size ${c.size - 1} ${when}`
              : `it will shrink ${when}`
            : 'at size 1 it does not shrink';
        const fed = g.bestLayoutFood(c) >= 0;
        let cause = '';
        // WARNING-CAUSE-INCOMPLETE: every tile of its radius another of our cities works that
        // would feed it — one named in full, several counted by city: "3 of its tiles are
        // worked by Liverpool (1) and Canterbury (2)".
        const takenPhrase = (): string => {
          const all = g.starvingTakenTiles(c);
          if (!all.length) return '';
          if (all.length === 1) {
            const p = where(all[0]!);
            // LENDER-STARVES-3 (c): say when the neighbour cannot spare it (QA T418: London named
            // Canterbury's grassland, which Canterbury needed, and never took it).
            const t0 = all[0]!;
            return `its ${p.terrain} tile to the ${p.dir} is worked by ${t0.by.name}${t0.spare ? '' : ', which would starve without it'}`;
          }
          const by = new Map<string, number>();
          for (const t of all) by.set(t.by.name, (by.get(t.by.name) ?? 0) + 1);
          const names = [...by].map(([n, k]) => (by.size > 1 ? `${n} (${k})` : n));
          const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
          // STARVE-WARN-WHY-NOT-TAKEN (Overseer): one phrasing for why a neighbour's tile is not
          // taken — the city working it would starve too.
          return `${all.length} of its tiles are worked by ${list}${all.some((t) => t.spare) ? '' : ', which would starve without them'}`;
        };
        if (blocked.length) {
          const w = blocked.map((o) => {
            const p = where(o);
            return { ...p, unit: this.unitOnTileLabel(c, p.x, p.y), typed: this.unitOnTileLabel(c, p.x, p.y, true) };
          });
          const first = w[0]!;
          const lower = (u: string) => u.charAt(0).toLowerCase() + u.slice(1);
          // MULTI-BLOCKED-WORDING: directions once each, as a list ("south, north-east and
          // east"); when tiles share a direction the count leads ("4 of its tiles, to the …").
          const dirs = [...new Set(w.map((x) => x.dir))];
          const dirList = dirs.length > 1 ? `${dirs.slice(0, -1).join(', ')} and ${dirs[dirs.length - 1]}` : dirs[0];
          // FOREIGN-UNIT-STARVES-CITY (b221): name the unit types too ("Chinese units (Warrior, Engineers)").
          const types = [...new Set(w.map((x) => x.typed.replace(x.unit.replace(/ unit$/, ''), '').replace(/ unit$/, '').trim()).filter((t) => t && t !== 'unit'))];
          const whoMany = (w.every((x) => x.unit === first.unit) ? unitPlural(first.unit.replace(/^An? /, '')) : 'foreign units') + (types.length ? ` (${types.join(', ')})` : '');
          let by_ =
            w.length === 1
              ? `its ${first.terrain} tile to the ${first.dir} is blocked by ${lower(first.typed)}`
              : dirs.length === w.length
                ? `its tiles to the ${dirList} are blocked by ${whoMany}`
                : `${w.length} of its tiles, to the ${dirList}, are blocked by ${whoMany}`;
          // LENDER-CITY-STARVES: a tile it could fall back on that a neighbour needs is named too.
          let taken = fed ? '' : takenPhrase();
          // STARVE-TWO-EASTS (b208): a blocked tile and a neighbour's tile in the same direction
          // (one step and two steps out) read as one tile; say how far out each is.
          const tk = g.starvingTakenTiles(c);
          if (taken && w.length === 1 && tk.length === 1 && where(tk[0]!).dir === first.dir) {
            const far = (o: { dx: number; dy: number }) => Math.max(Math.abs(o.dx), Math.abs(o.dy));
            const out = (n: number) => (n === 1 ? 'next to the city' : `${n} tiles out`);
            by_ = by_.replace(`to the ${first.dir} is`, `to the ${first.dir} (${out(far(blocked[0]!))}) is`);
            taken = taken.replace(`to the ${first.dir} is`, `to the ${first.dir} (${out(far(tk[0]!))}) is`);
          }
          cause = `${by_}, ${fed ? 'but Auto-assign can feed it' : taken ? `and ${taken}` : 'and no layout feeds it'}`;
        } else {
          const taken = takenPhrase();
          if (taken) cause = `${taken}${fed ? ', but Auto-assign can feed it' : ''}`;
          else cause = fed ? 'Auto-assign can feed it' : 'no layout feeds it';
        }
        // BLOCKED-TILE-NO-FALLBACK: a unit on the tile that fed the city — said every turn,
        // whatever the granary holds; otherwise up to 5 turns out (or at once when fresh).
        const soon = turns <= 5 || fresh || blocked.length > 0;
        // WARN-DISBAND-FALSE-ALARM: End Turn re-places a starving city's citizens before its
        // food is counted (Game.governCity, the Auto-assign optimiser). When that check will
        // feed it, nothing shrinks or is disbanded — no threat to forecast.
        const endTurnFeeds = fed && g.turnCheckFeeds(c);
        const show = endTurnFeeds ? false : foodUnit || c.size > 1 ? soon : fresh;
        let text = show ? `${head}: ${cause} — ${tail}.` : '';
        // STARVE-WARN-REPEATS (b212): the same starvation cause is a standing condition: said
        // the turn it appears (or changes), then once every 10 turns (b210's throttle), unless
        // it bites next turn or the city just began starving (Antium / Athens T533-T538); repeated
        // only when the cause changes.
        if (text && opts.throttle) {
          const key = `${stalled ? 'stall' : 'starve'}: ${cause}`;
          const seen = this.starveSeen.get(c.id);
          // Repeated only when it changes (or bites next turn).
          const repeat = seen && seen.key === key && seen.turn !== g.turn;
          // MISSING-STARVE-LINE (b220): within 5 turns of shrinking the countdown is said every turn.
          if (repeat && !fresh && turns > 5) text = '';
          else if (!seen || seen.key !== key) {
            this.starveSeen.set(c.id, { key, turn: g.turn });
            this.logWarningOnce(text, c);
          }
        } else if (!text) this.starveSeen.delete(c.id);
        // FOREIGN-UNIT-STARVES-CITY / NO-LAYOUT-NO-FIX (b221): say what the player can do.
        let sub: string | undefined;
        if (text && !fed) {
          const fixes = ['open the city and move a worker to another food tile (or rearrange tiles)'];
          if (blocked.length) fixes.push(blocked.length > 1 ? 'wait for the units to move on' : 'wait for the unit to move on', 'or use Diplomacy (a treaty) to keep foreign units off your land');
          else fixes.push(...this.starveRemedies(c), foodUnitName ? `rehome or disband the ${foodUnitName}` : 'or let it shrink to a size its tiles feed');
          sub = `Fix: ${fixes.join(', ')}.`;
        }
        if (text) out.push(sub ? { text, x: c.x, y: c.y, cityId: c.id, sub } : { text, x: c.x, y: c.y, cityId: c.id });
      }
      if (isInDisorder(c)) {
        const why = g.disorderReason(c);
        out.push({ text: `${c.name} is in civil disorder${why ? `: ${why}` : ''}.`, x: c.x, y: c.y, cityId: c.id });
      }
    }
    return [...urgent, ...out];
  }

  /** LAST-DEFENDER-NO-WARNING: Game.cityUpkeepPlan (what End Turn will do) for each of the player's cities. */
  upkeepPlans(): { city: City; plan: UpkeepPlan }[] {
    const g = this.game;
    if (!g) return [];
    const pid = g.playerCiv.id;
    return g.cities.filter((c) => c.civId === pid).map((c) => ({ city: c, plan: g.cityUpkeepPlan(c) }));
  }

  /** The plan for one city (the one processCity follows). */
  upkeepPlanFor(city: City): UpkeepPlan | null {
    return this.game ? this.game.cityUpkeepPlan(city) : null;
  }

  /**
   * LAST-DEFENDER-NO-WARNING: the look-ahead warnings only reached the player through the
   * start-of-turn report, so a loaded game (no report) showed none. Put the ones that cost
   * a unit on the notification stack too.
   */
  notifyUpkeepForesight(): void {
    const g = this.game;
    if (!g || !this.notifs) return;
    for (const w of this.foresightWarnings({ throttle: true }).reverse()) {
      if (!/cannot pay unit upkeep/.test(w.text)) continue;
      this.notifs.push({ id: `t${g.turn}-${w.text.slice(0, 60)}`, kind: notifKindFor(w.text, 'warn'), text: w.text, x: w.x, y: w.y, cityId: w.cityId });
    }
  }

  /**
   * Frame pump. Repaints only when something changed (input, HUD refresh, camera or
   * state signature), plus a ~12fps pulse while a unit is selected and a slow safety
   * refresh — never a full-speed redraw loop burning battery.
   */
  loop = (): void => {
    const g = this.game;
    if (g && this.renderer && (this.screen === 'playing' || this.screen === 'city') && !document.hidden) {
      // Pan: Shift + arrow keys (plain arrows / keypad move the selected unit, Civ II),
      // plus edge scrolling with the mouse. Screen directions on the iso map.
      const speed = 0.25 / g.zoom;
      let panning = false;
      const shiftPan = this.keys.has('shift');
      let sx = 0;
      let sy = 0;
      if (shiftPan && this.keys.has('arrowup')) sy -= 1;
      if (shiftPan && this.keys.has('arrowdown')) sy += 1;
      if (shiftPan && this.keys.has('arrowleft')) sx -= 1;
      if (shiftPan && this.keys.has('arrowright')) sx += 1;
      const edge = this.edgeScrollDir();
      sx += edge.x;
      sy += edge.y;
      if (sx || sy) {
        // Screen right = (+1,-1), down = (+1,+1) in map coordinates.
        g.cameraX += (sx + sy) * speed * 0.7;
        g.cameraY += (sy - sx) * speed * 0.7;
        panning = true;
      }
      g.cameraX = wrapCamX(g.map, g.cameraX);
      g.cameraY = Math.max(0, Math.min(g.map.height - 1, g.cameraY));

      const sel = g.selectedUnit();
      const sig = `${g.cameraX.toFixed(3)},${g.cameraY.toFixed(3)},${g.zoom},${g.selectedUnitId},${g.selectedCityId},${g.turn},${g.units.length},${g.cities.length},${sel ? `${sel.x},${sel.y},${sel.movesLeft}` : ''}`;
      if (sig !== this.renderSig) {
        this.renderSig = sig;
        this.renderDirty = true;
      }
      const now = performance.now();
      const since = now - this.lastRenderAt;
      const pulse =
        (!!sel && sel.civId === g.config.playerCivId && since > 80) ||
        ((this.renderer.floaters.length > 0 || this.renderer.bursts.length > 0) && since > 33) ||
        (this.renderer.slides.size > 0 && since > 15) ||
        this.renderer.wantsFrame(now, since);
      if (this.renderDirty || panning || pulse || since > 500) {
        this.renderDirty = false;
        this.lastRenderAt = now;
        // GOTO-REUSES-OLD-DEST: while a new destination is picked (Goto mode or a route
        // preview), the unit's old route stays off the map.
        const picking = (this.gotoMode || this.gotoPreview) && sel && sel.civId === g.config.playerCivId;
        this.renderer.gotoPickingFor = picking ? new Set([sel.id, ...(this.stackMove?.ids ?? [])]) : new Set();
        this.renderer.render(g);
        this.miniDirty = true;
      }
      // Minimap is a full-map redraw: throttle to 5fps and skip while hidden.
      if (this.miniDirty && now - this.lastMiniAt > 200) {
        const mini = this.root.querySelector('#minimap') as HTMLCanvasElement | null;
        if (mini && mini.offsetParent !== null) {
          this.miniDirty = false;
          this.lastMiniAt = now;
          // Backing store follows the box (phones stretch it full width) at up to 2× for crisp
          // outlines; the drawing scales tiles to whatever size the canvas has.
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const bw = Math.round(mini.clientWidth * dpr);
          const bh = Math.round(mini.clientHeight * dpr);
          if (bw > 0 && bh > 0 && (mini.width !== bw || mini.height !== bh)) {
            mini.width = bw;
            mini.height = bh;
          }
          this.renderer.renderMinimap(g, mini);
        }
      }
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  /** The next-action disc (click / tap / Enter): perform whatever it currently says. */
  onEndTurnPressed(ev: Event | null, source: 'header' | 'bar' | 'toast' | 'key' | 'menu' = 'header'): void {
    unlockAudio();
    const btn = (ev?.currentTarget as HTMLElement | null) ?? null;
    if (this.syncEndGameUi()) {
      btn?.blur();
      return;
    }
    void source;
    // RESEARCH-PICKER-ENDS-TURN (b212): no press ends the turn while the research picker is up.
    if (this.screen === 'science-picker' && this.sciencePickerGate) {
      this.flashSciencePickerHint();
      // END-TURN-SILENT-UNDER-PICKER (b213): say why the turn did not end.
      this.showToast('Choose research first: pick an advance (or Later), then End Turn.', 3000);
      return;
    }
    const na = this.nextAction();
    if (na.state === 'waiting' || na.state === 'over') return;
    // CHOOSE-PROD-STALE (b229): the disc still read "Choose production" for a prompt that had
    // already been answered (the city auto-picked); that press must not jump to the next unit
    // (QA: it selected a Warrior and scrolled the map). It repaints the disc and says why.
    const painted = btn?.dataset.testid === 'btn-endturn' ? btn.dataset.state : undefined;
    // BUTTON-MORPHS-UNDER-CURSOR (b230): a press within 300 ms of the disc changing action
    // (Choose production -> Next unit right after End Turn) was meant for the old action.
    if (painted && performance.now() - Number(btn?.dataset.changedAt ?? -1e9) < 300) {
      btn?.blur();
      return;
    }
    if (painted === 'production' && na.state !== 'production') {
      const who = btn?.dataset.sub;
      this.syncEndTurnToast();
      this.showToast(`${who ? `${who} already` : 'Every city already'} has something in production.`, 2500);
      btn?.blur();
      return;
    }
    if (na.state === 'research') {
      // END-TURN-RESEARCH-GUARD (b214): the same guard (picker + why) as every end-turn path.
      this.endTurnBlockedByResearch();
      btn?.blur();
      return;
    }
    if (na.state === 'production') {
      sfxUiClick();
      this.maybeShowProductionPicker();
      btn?.blur();
      return;
    }
    if (na.state === 'unit') {
      this.clearGotoPreview();
      this.nextUnitPressed();
      this.updateHUD();
      if (source === 'key') this.flashUnitsNeedOrdersHint();
      if (ev) this.afterOrdersUi(ev);
      else this.focusPlayShell();
      return;
    }
    this.autoChooseProduction();
    // ROME-PROMPT-EVERY-TURN (b213 #9): End Turn asks each idle city once; a city put off with
    // Later stays put off on later turns too, and answering the last prompt ends the turn.
    if (this.maybeShowProductionPicker(true, true)) {
      this.endTurnAfterPrompts = true;
      btn?.blur();
      return;
    }
    this.requestEndTurn();
    btn?.blur();
    this.focusPlayShell();
  }

  /**
   * B197 END-PLAYER-TURN: Menu ▸ End Turn is Civ II's "End Player Turn": it ends the turn even
   * with units still waiting for orders (it skips the Next Unit path the End Turn disc and
   * Enter take), but still respects the real blockers: a choose-research or production
   * prompt, an open modal, and the other civilizations still moving.
   */
  menuEndTurn(): void {
    if (this.syncEndGameUi()) return;
    const na = this.nextAction();
    if (na.state === 'over') return;
    if (na.state === 'waiting') {
      this.showToast('The other civilizations are still moving.', 2500);
      return;
    }
    // ENDTURN-REOPENS-PROD-DIALOG (b182-6): a production box the player closed this turn is
    // not reopened by End Player Turn; the city simply waits (Civ II does not block on it).
    const g = this.game;
    const deferredOnly = (): boolean => {
      if (!g) return false;
      const idle = g.cities.filter((c) => c.civId === g.config.playerCivId && !c.production);
      return idle.length > 0 && idle.every((c) => this.prodDeferredTurn.has(c.id));
    };
    if (na.state === 'research') {
      this.onEndTurnPressed(null, 'menu');
      return;
    }
    if (!this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden')) {
      // FIRST-CLICK-IGNORED (b230): a window held behind the menu made End Turn Now a silent
      // no-op; say why so the press is not lost without a word.
      this.releaseMenuDeferred();
      this.showToast('Finish the open window first, then End Turn.', 2500);
      return;
    }
    this.clearGotoPreview();
    // An idle city not put off is asked before any automatic choice (as the disc does).
    if (!this.maybeShowProductionPicker(true, true)) this.autoChooseProduction();
    else {
      this.endTurnAfterPrompts = true;
      return;
    }
    // END-TURN-OPENS-PROMPT (b213): each idle city not put off is asked once; answering the
    // last one (a build or Later) ends the turn. Cities put off with Later are not asked.
    void deferredOnly;
    if (this.maybeShowProductionPicker(true, true)) {
      this.endTurnAfterPrompts = true;
      return;
    }
    this.requestEndTurn(true);
    this.focusPlayShell();
  }

  /**
   * END-TURN-RESEARCH-GUARD (b214): the one player end-turn entry. Every way a player ends the
   * turn (the disc, Enter, Shift+Enter, the End Turn chip, Menu > End Turn, Menu > End Turn Now,
   * Ctrl+N, and the last production prompt answered) comes through here, so none of them can
   * end the turn while a research choice is pending: the picker opens (or stays) and the
   * player is told why. doEndTurn() below is the engine step (auto end, tests) behind it.
   */
  endTurnBlockedByResearch(): boolean {
    if (this.screen === 'science-picker' && this.sciencePickerGate) {
      this.flashSciencePickerHint();
      this.showToast('Choose research first: pick an advance (or Later), then End Turn.', 3000);
      return true;
    }
    const g = this.game;
    if (!g || g.gameOver) return false;
    if (!g.cities.some((c) => c.civId === g.config.playerCivId) || !this.needsSciencePicker()) return false;
    sfxUiClick();
    this.maybeShowSciencePicker();
    this.showToast('Choose research first: pick an advance (or Later), then End Turn.', 3000);
    return true;
  }

  requestEndTurn(endPlayerTurn = false): boolean {
    if (!this.game || this.syncEndGameUi()) return false;
    if (this.endTurnBlockedByResearch()) return false;
    this.doEndTurn(endPlayerTurn);
    return true;
  }

  /** End the turn and surface a compact report of what happened. */
  doEndTurn(endPlayerTurn = false): void {
    if (!this.game) return;
    // Moments on: "Waiting…" paints first, then the turn runs (moments.ts, task 23).
    // ENDTURN-FIRST-CLICK (b213 #8): a Menu > End Turn press the cards hold is replayed as
    // End Player Turn once they close, not as the disc (which then only picked the next unit).
    if (this.moments.beginEndTurn(() => this.doEndTurnNow(), endPlayerTurn)) return;
    this.doEndTurnNow();
  }

  doEndTurnNow(): void {
    const g = this.game;
    if (!g) return;
    const momentSnap = this.moments.snapshot();
    const logs = coerceArrayProp<GameLogEntry>(g, 'logEntries');
    const lastBefore = logs.length ? logs[logs.length - 1] : undefined;
    const turnBefore = g.turn;
    // PLAY83: things the player did during this turn (a village's free advance or gold, a
    // wonder's free tech) belong in this turn's report too, not only End Turn's own log.
    // b186 REPORT-REPEATS-LAST: which lines a report already covered is kept per entry, not
    // as one marker entry: trimLog can drop the marker in a long game, and then every line
    // of this turn (End Turn's own, already in the last report) came back as "mid-turn".
    const midTurn = logs.filter((e) => e.turn === turnBefore && !this.reportedLogs.has(e));
    const logsBefore = new Set(logs);
    const gainedNames = [...this.midTurnTechNames];
    this.midTurnTechNames.clear();
    // GOTO-SILENT-DROP: a route still on screen ("tap again to go") when the turn ends is the
    // player's order (Civ II sets a Goto with one click): keep it rather than drop it unsaid.
    const pv = this.gotoPreview;
    if (pv && !pv.intent) {
      const pu = g.units.find((x) => x.id === pv.unitId);
      if (pu && pu.civId === g.config.playerCivId && (pv.gx !== pu.x || pv.gy !== pu.y)) {
        const stack = this.stackMove && this.stackMove.ids.includes(pu.id) ? this.stackMove.ids : [pu.id];
        for (const id of stack) {
          const o = g.units.find((v) => v.id === id);
          if (o && o.civId === g.config.playerCivId) g.setGoto(o, pv.gx, pv.gy);
        }
      }
    } else if (pv?.intent) {
      const pu = g.units.find((x) => x.id === pv.unitId);
      if (pu) g.log(`${g.getUnitType(pu.typeId).name}: the Goto ${g.combatPlaceLabel(pv.gx, pv.gy)} was not confirmed, so no order was given.`, 'info', pu);
    }
    this.clearGotoPreview();
    this.gotoMode = false;
    this.hideTileInfo();
    this.cancelTargetMode(false);
    this.clearAttackPreview();
    const seqBefore = g.combatFeedbackSeq;
    const snap = this.snapshotPlayer();
    const pollBefore = this.pollutedNearMine();
    // NO-TOAST-DISCOVERY / GOV-TAKES-EFFECT: what End Turn gave the player lands in the stack.
    const techsBefore = new Set(g.playerCiv.techs);
    const govBefore = g.playerCiv.government;
    g.endTurn();
    const techsWon = g.playerCiv.techs.filter((t) => !techsBefore.has(t));
    const govNow = g.playerCiv.anarchyTurns > 0 ? null : g.playerCiv.government;
    if (g.combatFeedbackSeq !== seqBefore) this.aiFeedbackSeq = g.combatFeedbackSeq;
    // HUD behind the discovery / year cards: new date, turn and research right away
    // (the full updateHUD runs in afterTurn once the moments finish).
    this.syncHudClock();
    this.syncHudResearch();
    this.syncHudGold();
    const after = coerceArrayProp<GameLogEntry>(g, 'logEntries');
    // b186 REPORT-REPEATS-LAST: End Turn's lines are the ones not in the log before it
    // (a trimmed `lastBefore` no longer turns the whole turn's log into "new").
    void lastBefore;
    const fresh = after.filter((e) => !logsBefore.has(e) && g.logEntryVisible(e));
    this.reportLogMark = after.length ? after[after.length - 1] : undefined;
    for (const e of after) if (e && typeof e === 'object') this.reportedLogs.add(e);
    // Every fight since the last report: your own attacks this turn (after the fact)
    // and everything the AI did to you during End Turn.
    const since = this.reportBattleSeq;
    const pollution = [...this.pollutedNearMine()].filter(([k]) => !pollBefore.has(k)).map(([, v]) => v);
    this.lastTurnDiff = { snap, battles: this.combatHistory.filter((b) => b.seq > since), pollution };
    this.reportBattleSeq = this.battleSeq;
    // LOG-TURN-SECTION-DROPPED (b213, T566 / T573): the turn's report-only lines (new pollution,
    // standing starvation / upkeep warnings) are logged now, not when the report shows: an End
    // Turn pressed while the cards play skipped that report and its Log section with it.
    // STALE-DUP-REPORT-LINES (b217): the lines logged here are this turn's standing warnings,
    // shown live (⚠) in this report; next turn's report must not pick them up as mid-turn news.
    const logLenBeforeWarn = coerceArrayProp<GameLogEntry>(g, 'logEntries').length;
    try {
      if (!g.gameOver) {
        const byCity = new Map<number, { name: string; tiles: { x: number; y: number }[] }>();
        for (const p of pollution) {
          const e = byCity.get(p.cityId) ?? { name: p.cityName, tiles: [] };
          e.tiles.push({ x: p.x, y: p.y });
          byCity.set(p.cityId, e);
        }
        const logT = g.logTurn();
        for (const { name, tiles } of byCity.values()) {
          const text = tiles.length === 1 ? `Pollution appeared near ${name}.` : `Pollution appeared near ${name} (${tiles.length} tiles).`;
          if (!cityReportAllows(text)) continue;
          if (!coerceArrayProp<GameLogEntry>(g, 'logEntries').some((le) => le.turn === logT && le.text === text)) g.logQuiet(text, 'pollution', { x: tiles[0]!.x, y: tiles[0]!.y }, [g.config.playerCivId]);
        }
        this.foresightWarnings({ throttle: true });
      }
    } catch {
      /* belt: logging never blocks End Turn */
    }
    for (const e of coerceArrayProp<GameLogEntry>(g, 'logEntries').slice(logLenBeforeWarn)) if (e && typeof e === 'object') this.reportedLogs.add(e);
    // SPACE-CHIP-STALE (b215): the arrival countdown is the new turn's from its first frame,
    // not last turn's until the opening cards clear.
    try { this.syncSpaceChip(g); } catch { /* belt */ }
    // STALE-TOAST-THIS-TURN (b229 #1): the chips' age labels are worked out when the stack
    // paints; it only repainted when the report pushed, so through the year ribbon and the
    // cards (and on a turn with no new chip) T1's "Babylon founded!" still read 'this turn' on
    // T3. The new turn repaints them at once, each aged by the turn it was first seen.
    try { this.notifs?.render(); } catch { /* belt */ }
    this.runAutosave();
    // Year ribbon and queued moments (tech, wonder, era, palace…) play before the report.
    this.moments.afterEndTurn(momentSnap, () => this.whenMenuClosed(() => {
      // "Tech tree" on a discovery card: the tree opens last, over any picker, to plan from.
      const tree = this.techTreeAfterMoments;
      this.techTreeAfterMoments = false;
      this.afterTurn();
      this.handlePendingArrival();
      // Titled with the turn it opens on (the HUD turn); End Turn's lines are stamped with it too.
      if (!g.gameOver) this.showTurnReport([...this.midTurnReportable(midTurn, gainedNames), ...fresh], g.turn);
      if (!g.gameOver) this.showWorldEventCard();
      else if (g.pendingWorldEvent) g.pendingWorldEvent = null;
      if (!g.gameOver) {
        this.notifyTechGained(techsWon.map((tech) => ({ tech })));
        if (govNow && govNow !== govBefore) this.notifyGovernment(govNow);
      }
      if (tree && !g.gameOver) this.showTech();
    }));
  }

  /** Last log entry the previous turn report covered (mid-turn events come after it). */
  reportLogMark: GameLogEntry | undefined = undefined;
  /** b186 REPORT-REPEATS-LAST: log entries a turn report already covered (or that predate the session). */
  reportedLogs = new WeakSet<GameLogEntry>();

  /** Mid-turn log lines worth a report line: the player's own discoveries and village finds. */
  midTurnReportable(entries: GameLogEntry[], gained: string[] = []): GameLogEntry[] {
    const g = this.game;
    if (!g) return [];
    const pid = g.config.playerCivId;
    const me = CIVS[pid];
    // `gained`: advances won this turn outside research (bought, traded, stolen…) — their lines too.
    return entries.filter((e) => {
      // BARB-ULTIMATUM-REFUSAL-REPORT-LATE: the player's own answer, already toasted then.
      if (e.tag === 'told') return false;
      const civIds = (e as { civIds?: unknown }).civIds;
      if (Array.isArray(civIds) && civIds.includes(pid)) return true;
      const text = String(e.text ?? '');
      if (gained.some((n) => text.includes(n))) return true;
      return e.kind === 'tech' && !!me && (text.includes(me.name) || text.includes(me.adjective));
    });
  }

  /** Pick report-worthy lines from this turn's log and show a tappable summary. */
  showTurnReport(entries: GameLogEntry[], turn: number): void {
    // TURN-CARD-LAG (b221): lines the report itself writes to the Log (new pollution, Idle,
    // refreshed starvation) are this card's; the next card must not take them as mid-turn news.
    const g0 = this.game;
    const log0 = g0 ? coerceArrayProp<GameLogEntry>(g0, 'logEntries') : [];
    const before = new Set(log0);
    try {
      this.showTurnReportInner(entries, turn);
    } finally {
      if (g0) for (const e of coerceArrayProp<GameLogEntry>(g0, 'logEntries')) if (e && typeof e === 'object' && !before.has(e)) this.reportedLogs.add(e);
    }
  }

  private showTurnReportInner(entries: GameLogEntry[], turn: number): void {
    const g = this.game;
    const el = this.root.querySelector('[data-testid="turn-report"]') as HTMLElement | null;
    if (!g || !el) return;
    g.refreshStarveLines();
    const pid = g.config.playerCivId;
    const myCities = g.cities.filter((c) => c.civId === pid);
    const allCities = g.cities;
    const diff = this.lastTurnDiff;
    this.lastTurnDiff = null;
    // Tiles where the player had a unit or city before the turn ended (±1): events there concern us.
    const nearMine = (x?: number, y?: number): boolean => {
      if (x === undefined || y === undefined || !diff) return false;
      return diff.snap.units.some((u) => cheb(g.map, u.x, u.y, x, y) <= 1) || myCities.some((c) => cheb(g.map, c.x, c.y, x, y) <= 1);
    };
    const battleTiles = new Set<string>();
    const lead: { text: string; kind: string; x?: number; y?: number; cityId?: number; sub?: string; card?: boolean }[] = [];
    // PILLAGE-MISATTRIBUTION: land lost to global warming / flooding / nuclear winter is a
    // neutral world line (after the world event itself), not a combat card.
    const terrainLines: { text: string; kind: string; x?: number; y?: number }[] = [];
    if (diff) {
      for (const b of this.describeTurnDiff(diff, entries)) {
        if (b.terrain) {
          terrainLines.push({ text: b.text, kind: b.kind, x: b.x, y: b.y });
          continue;
        }
        lead.push(b);
        if (b.x !== undefined) battleTiles.add(`${b.x},${b.y}`);
      }
    }
    const important = /grew|built|complete|disorder|discover|learn|captur|destroy|attack|defeat|killed|lost|contact|meet|met |war|peace|treaty|famine|starv|revolt|celebrat|pollution|barbarian|wonder|hut|village|found|disband|sold|treasury|cannot support|cannot feed/i;
    const picks: { text: string; kind: string; x?: number; y?: number; cityId?: number; sub?: string; work?: boolean; prev?: number }[] = [];
    // TURN-CARD-LAG (b221): a line the Log files under an earlier turn (the player's own orders
    // before End Turn) is shown under that turn's heading, as in the Log.
    // EVENTS-UNDER-YOUR-ORDERS (b224): only the player's own orders go under that heading;
    // events of the same turn (pollution, a refused attack) read as plain lines.
    const prevOf = (e: GameLogEntry) => (typeof e.turn === 'number' && e.turn < turn && ORDER_LINE.test(String(e.text ?? '')) ? e.turn : undefined);
    const seen = new Set<string>();
    // TERRAIN-WORK-REPORT: the player's finished terrain jobs (one log line each).
    const work: { text: string; kind: string; x?: number; y?: number }[] = [];
    // TERRAIN-JOB-GROUPING-MISSING: jobs are told apart by tile, not by text — three
    // Engineers each building a road near Rome log three identical lines, and the text
    // dedupe below used to fold them into one (so the 3-job group never formed).
    const workSeen = new Set<string>();
    const battleFollow: { text: string; kind: string; x?: number; y?: number; cityId?: number }[] = [];
    const world: { text: string; kind: string; x?: number; y?: number }[] = [];
    for (const e of entries) {
      const text = String(e.text ?? '').trim();
      if (!text) continue;
      // TOAST-IN-REPORT (b222): a refused order ("No moves left.") was a toast for that moment,
      // not news for the next turn's card.
      if (TRANSIENT_REFUSAL.test(text)) continue;
      // FOREIGN-EVENT-IN-REPORT (b224): a rival city's internal news (growth, upkeep disbands)
      // that an embassy shows stays in the Log; the turn report is our own news.
      if (this.foreignCityNews(e)) continue;
      // TRIBUTE-REPEATS (b229): tribute the player paid in a dialog on their own turn was
      // answered (and toasted) then; the next turn's report does not say it again.
      if (typeof e.turn === 'number' && e.turn < turn && e.kind === 'diplomacy' && text.startsWith(`The ${CIVS[pid]?.name ?? ''} pay `) && / gold in tribute to the /.test(text)) continue;
      if (e.tag === 'work') {
        const wAt = logTarget(g, e);
        const key = `${text}@${wAt?.x ?? ''},${wAt?.y ?? ''}`;
        if (workSeen.has(key)) continue;
        workSeen.add(key);
        work.push({ text, kind: e.kind, x: wAt?.x, y: wAt?.y });
        continue;
      }
      if (seen.has(text)) continue;
      // NOTIF-SPAM (b207): the player's own Sentry order and a city taking back a tile a
      // passing unit had blocked are routine — kept in the log, not the report or the stack.
      // SENTRY-ORDER-NOT-ON-CARD (b223): an order the player gave last turn is listed under
      // "your orders" with the rest of them (its Wake was), as in the Log.
      if (/ again: the unit that blocked it has left\.$/.test(text)) continue;
      if (/ on sentry duty\.$/.test(text) && prevOf(e) === undefined) continue;
      // WARMING-EVENT-INVISIBLE: global world events (no position, no city of ours) lead.
      if (e.tag === 'world') {
        seen.add(text);
        world.push({ text, kind: e.kind });
        continue;
      }
      const civIds = (e as { civIds?: unknown }).civIds;
      const taggedMe = Array.isArray(civIds) && civIds.includes(pid);
      const eAt = logTarget(g, e);
      // GEN-23: City Report Options mute whole kinds of city notices.
      if ((e.kind === 'city' || e.kind === 'info' || e.kind === 'pollution') && !cityReportAllows(text)) continue;
      // Combat already summarised as a battle card at this tile: skip the raw line.
      // CITY-DESTROYED-NO-FEEDBACK: a capture or razing at the battle tile still gets its line.
      if (e.kind === 'combat' && eAt && battleTiles.has(`${eAt.x},${eAt.y}`)) {
        // LOG-ORDER-POP-LOSS-BEFORE-KILL: what the fight cost the city (population, capture,
        // razing) follows its battle card, in the order it happened.
        if (/captur|destroy|lost population/i.test(text)) {
          seen.add(text);
          battleFollow.push({ text, kind: e.kind, x: eAt.x, y: eAt.y, cityId: eAt.cityId });
        }
        continue;
      }
      if (taggedMe) {
        seen.add(text);
        picks.push({ text, kind: e.kind, x: eAt?.x, y: eAt?.y, cityId: eAt?.cityId, prev: prevOf(e) });
        continue;
      }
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
        // SILENT-SHRINK (b212, b183 #31 Pisae 4 → 3 at T555): a rival city the player can see
        // that loses population (a Settlers/Engineers build) is reported, not only logged.
        (e.kind === 'city' && rivalCityOnly && /\(size \d+ → \d+\)/.test(text) && this.rivalShrinkInView(e)) ||
        ((e.kind === 'info' || e.kind === 'pollution' || e.kind === 'spy') && !!mentionsMine && important.test(text)) ||
        // LOG-AUDIT: a positionless pollution line that names no rival is world news, not noise.
        (e.kind === 'pollution' && !eAt && !mentionsRival && !rivalCityOnly);
      if (!keep) continue;
      // AI-vs-AI combat far away is noise; keep combat only if it names us or our cities.
      if (e.kind === 'combat') {
        const aboutUs =
          !!mentionsMine ||
          (me && (text.includes(me.name) || text.includes(me.adjective))) ||
          /\byour\b|\byou\b/i.test(text) ||
          nearMine(eAt?.x, eAt?.y);
        if (!aboutUs) continue;
      }
      seen.add(text);
      // Prefer the engine's pinned location; fall back to a city named in the text.
      const at = logTarget(g, e);
      const city = at ? undefined : mentionsMine ?? allCities.find((c) => text.includes(c.name));
      picks.push(
        at
          ? { text, kind: e.kind, x: at.x, y: at.y, cityId: at.cityId, prev: prevOf(e) }
          : { text, kind: e.kind, x: city?.x, y: city?.y, cityId: city?.id, prev: prevOf(e) }
      );
    }
    // QUIET-YEAR-WITH-POLLUTION: new pollution near our cities is a report item (from the
    // map itself, so it never depends on a log line surviving), with what to do about it.
    if (diff?.pollution?.length) {
      const byCity = new Map<number, { name: string; tiles: { x: number; y: number }[] }>();
      for (const p of diff.pollution) {
        const e = byCity.get(p.cityId) ?? { name: p.cityName, tiles: [] };
        e.tiles.push({ x: p.x, y: p.y });
        byCity.set(p.cityId, e);
      }
      for (const { name, tiles } of byCity.values()) {
        const text = tiles.length === 1 ? `Pollution appeared near ${name}.` : `Pollution appeared near ${name} (${tiles.length} tiles).`;
        if (!cityReportAllows(text) || seen.has(text)) continue;
        // The engine's own 'Pollution near X.' line says the same thing.
        for (let i = picks.length - 1; i >= 0; i--) if (picks[i]!.text === `Pollution near ${name}.`) picks.splice(i, 1);
        seen.add(text);
        // LOG-TURN-SECTION-DROPPED (b212): a report-only line is written to the Log too, so the
        // turn's section is there (T527 "Pollution appeared near Athens." had no Log line).
        const logT = g.logTurn();
        if (!coerceArrayProp<GameLogEntry>(g, 'logEntries').some((le) => le.turn === logT && le.text === text)) g.logQuiet(text, 'pollution', { x: tiles[0]!.x, y: tiles[0]!.y }, [g.config.playerCivId]);
        picks.push({ text, kind: 'pollution', x: tiles[0]!.x, y: tiles[0]!.y, sub: 'Polluted tiles yield less and feed global warming: Settlers or Engineers clean them (p).' });
      }
    }
    // Routine work goes last; three or more jobs in one turn share a single line.
    if (work.length >= 3) {
      picks.push({
        text: `Terrain work finished: ${work.length} jobs`,
        kind: 'info',
        x: work[0]!.x,
        y: work[0]!.y,
        sub: (() => {
          const counts = new Map<string, number>();
          for (const w of work) {
            const t = w.text.replace(/\.$/, '');
            counts.set(t, (counts.get(t) ?? 0) + 1);
          }
          return [...counts].map(([t, n]) => (n > 1 ? `${t} ×${n}` : t)).join(' · ');
        })(),
        work: true,
      });
    } else for (const w of work) picks.push({ ...w, work: true });
    // SILENT-DISBAND-ON-CAPTURE: under each lost city, the units it supported that were
    // disbanded and where they stood ("… Memphis is undefended."), kept in view below.
    const lossItems: typeof picks = [];
    for (const alert of Array.isArray(g.playerCityLossAlerts) ? g.playerCityLossAlerts : []) {
      if (alert && !seen.has(alert)) {
        seen.add(alert);
        const group: typeof picks = [{ text: alert, kind: 'combat' }];
        for (const d of this.lossDisbandsFor(alert)) {
          const i = picks.findIndex((p) => p.text === d.text);
          const item = i >= 0 ? picks.splice(i, 1)[0]! : { text: d.text, kind: 'city', x: d.x, y: d.y, cityId: d.cityId };
          seen.add(d.text);
          group.push(item);
        }
        lossItems.push(...group);
        picks.unshift(...group);
      }
    }
    // IDLE-CITY-REMINDER (b214/b215): Later stops the prompt repeating; 5 turns after a city
    // was left idle (and every 5 after that, per city) the report names it.
    const idleNow = g.cities.filter((c) => c.civId === g.config.playerCivId && !c.production);
    for (const id of [...this.idleSince.keys()]) if (!idleNow.some((c) => c.id === id)) this.idleSince.delete(id);
    for (const c of idleNow) if (!this.idleSince.has(c.id)) this.idleSince.set(c.id, this.prodDeferredTurn.get(c.id) ?? turn);
    // b230 R1: Later stops the city heading the End Turn button (b213), so the report names it
    // on every turn it stays idle, one line per city with an Open city link.
    const due = idleNow.filter((c) => turn - this.idleSince.get(c.id)! > 0);
    for (const c of due) picks.push({ text: `${c.name} is idle: choose production`, kind: 'city', x: c.x, y: c.y, cityId: c.id });
    // Look-ahead warnings (treasury, upkeep, starvation, disorder causes) lead the report.
    for (const w of this.foresightWarnings({ throttle: true }).reverse()) {
      if (seen.has(w.text)) continue;
      seen.add(w.text);
      // DISORDER-MSG-TRIPLED: the warning says what the log's "X is in civil disorder! (…)" says.
      const riot = /^(.+) is in civil disorder\b/.exec(w.text);
      if (riot) for (let i = picks.length - 1; i >= 0; i--) if (picks[i]!.text.startsWith(`${riot[1]} is in civil disorder`)) picks.splice(i, 1);
      picks.unshift({ text: `⚠ ${w.text}`, kind: 'warn', x: w.x, y: w.y, cityId: w.cityId, ...(w.sub ? { sub: w.sub } : {}) });
    }
    // STALE-DUP-REPORT-LINES (b217): one current starvation / no-spare-shields line per city
    // (the live ⚠ line leads; an older or conflicting copy is dropped).
    {
      const standing = /^(?:⚠ )?(.+?) (is starving|cannot grow|spends all \d+ shields)/;
      const kept = new Set<string>();
      // STARVED-AND-WARNED (b219): the turn a city starved, its "starved to size" line is the
      // news; the standing "is starving… shrink next turn" warning is not shown beside it.
      for (const p of picks) {
        const sm = /^(.+?) starved to size \d+/.exec(p.text);
        if (sm) kept.add(`${sm[1]}|food`);
      }
      for (let i = 0; i < picks.length; i++) {
        const m = standing.exec(picks[i]!.text);
        if (!m) continue;
        const k = `${m[1]}|${m[2]!.startsWith('spends') ? 'shields' : 'food'}`;
        if (kept.has(k)) picks.splice(i--, 1);
        else kept.add(k);
      }
    }
    // World events (global warming, nuclear winter) come right after the battles.
    picks.unshift(...world, ...terrainLines);
    // Attacks on us, stack losses and pillage always lead (never trimmed away); each
    // battle's consequences sit right under its card.
    const ordered: typeof picks = [...lead];
    for (const f of battleFollow) {
      let at = ordered.length;
      for (let i = ordered.length - 1; i >= 0; i--) {
        if (ordered[i]!.x === f.x && ordered[i]!.y === f.y) {
          at = i + 1;
          break;
        }
      }
      ordered.splice(at, 0, f);
    }
    picks.unshift(...ordered);
    // COMBAT-BEFORE-DECLARATION: a war declared this turn heads the report — the engine logs it
    // before the attacks it opened, so the battle cards under it read in that order.
    const declared = picks.filter((p) => p.kind === 'diplomacy' && /\bdeclare[sd]? war\b/i.test(p.text));
    if (declared.length && ordered.length) {
      for (const d of declared) picks.splice(picks.indexOf(d), 1);
      picks.unshift(...declared);
    }
    // REPORT-VS-LOG (b219): every line the report shows is in the Log for this turn too
    // (standing warnings and the Idle line were report-only), once, never as next turn's news.
    // BOUGHT-AND-BUILT (b227 #7): "Bought: Marketplace in Neapolis, ready at turn end" beside
    // "Neapolis built Marketplace." told the same thing twice; the built line says it.
    for (let i = picks.length - 1; i >= 0; i--) {
      const m = /^Bought: (.+) in (.+), ready at turn end \(\d+ gold\)\.$/.exec(picks[i]!.text);
      if (m && picks.some((p) => p.text === `${m[2]} built ${m[1]}.` || p.text.startsWith(`${m[2]} built ${m[1]} `))) picks.splice(i, 1);
    }
    {
      const logged = coerceArrayProp<GameLogEntry>(g, 'logEntries');
      const t = g.logTurn();
      for (const p of picks) {
        const text = p.text.replace(/^⚠\s*/, '');
        if (!text || logged.some((e) => e && e.turn >= t - 1 && String(e.text).replace(/[!.]$/, '') === text.replace(/[!.]$/, ''))) continue;
        const at = p.cityId !== undefined ? g.cities.find((c) => c.id === p.cityId) : p.x !== undefined ? { x: p.x, y: p.y! } : undefined;
        const kinds = ['info', 'combat', 'diplomacy', 'tech', 'city', 'victory', 'spy', 'pollution'];
        g.logQuiet(text, (kinds.includes(String(p.kind)) ? p.kind : 'city') as GameLogEntry['kind'], at as any, [pid]);
        const last = logged[logged.length - 1];
        if (last && last.text === text) this.reportedLogs.add(last);
      }
    }
    // World events also land on the right-edge notification stack (task 25).
    if (this.notifs) {
      this.notifs.newTurn(g.turn);
      // Finished terrain work stays in the report and log, not the notification stack.
      const worth = picks.filter((p) => !p.work && (p.kind !== 'tech' || p.x !== undefined)).slice(0, 12);
      // STALE-WARN-BADGE (b228): a line unchanged since the previous report (T737's "Pompeii
      // stops repeating Rifleman" again in T738, a standing warning) is not this turn's news;
      // its chip keeps the turn it first showed ('last turn', 'T737'). Only an unbroken run
      // of reports carries it.
      if (this.reportWarnGame !== g) {
        this.reportWarnGame = g;
        this.reportWarnSince = new Map();
      }
      const since = new Map<string, number>();
      for (const p of picks) {
        const k = p.text.replace(/^⚠\s*/, '');
        const prev = this.reportWarnSince.get(k);
        since.set(k, prev !== undefined && prev < g.turn ? prev : g.turn);
      }
      this.reportWarnSince = since;
      for (let i = worth.length - 1; i >= 0; i--) {
        const p = worth[i]!;
        const text = p.text.replace(/^⚠\s*/, '');
        // Space-arrival toast already pushed a stack pill with onOpen → Space Race.
        if (/colony ship reached the Far Star \(after the game's end/i.test(text)) continue;
        const cityAt = p.cityId === undefined && p.x !== undefined ? g.cityAt(p.x, p.y!) : undefined;
        this.notifs.push({
          id: `t${g.turn}-${text.slice(0, 60)}`,
          // REPORT-TOAST-DUPLICATE (b227 #7): the same line was on screen twice (report and
          // stack). It joins the stack hidden while the report shows it, and stays there after.
          fromReport: true,
          ...((since.get(text) ?? g.turn) < g.turn ? { newsTurn: since.get(text)! } : {}),
          kind: p.kind === 'warn' && /starv|famine/i.test(text) ? 'food' : notifKindFor(text, p.kind),
          text,
          x: p.x,
          y: p.y,
          cityId: p.cityId ?? cityAt?.id,
          // TOAST-CHIP-AGE-LABELS (b224): one rule: a chip is aged by the report it came in,
          // so every chip of this turn's report reads 'this turn' (warning or event alike).
        });
      }
    }
    // QUIET-WITH-WARNING (b214): a warning still standing (shown once in an earlier report)
    // means the turn is not quiet: it is repeated rather than "Nothing needs your attention".
    if (!picks.length) for (const w of this.foresightWarnings()) picks.push({ text: `⚠ ${w.text}`, kind: 'warn', x: w.x, y: w.y, cityId: w.cityId, ...(w.sub ? { sub: w.sub } : {}) });
    // QUIET-YEAR-WITH-WARNING (b215): a turn is quiet only when nothing was logged and nothing
    // stands. This turn's other lines (a rival's space part, a discovery), idle cities and the
    // advisors' warnings keep the report from reading "A quiet year".
    if (!picks.length) {
      // FOREIGN-EVENT-IN-REPORT (b225): this fallback was how a rival's city news (Peking's
      // disband, Pisae's growth) reached a quiet turn's report: same rule as the main loop.
      for (const e of entries) if (e && e.turn === turn && g.logEntryVisible(e) && !/^Game loaded/.test(String(e.text)) && !this.foreignCityNews(e)) picks.push({ text: String(e.text), kind: e.kind, x: e.x, y: e.y, cityId: e.cityId });
    }
    if (!picks.length && idleNow.length) {
      const text = `Idle: ${idleNow.map((c) => c.name).join(', ')} ${idleNow.length === 1 ? 'has' : 'have'} nothing in production.`;
      picks.push({ text, kind: 'city', x: idleNow[0]!.x, y: idleNow[0]!.y, cityId: idleNow[0]!.id });
      // REPORT-VS-LOG (b219): the Idle line is in the Log too.
      const logged = coerceArrayProp<GameLogEntry>(g, 'logEntries');
      if (!logged.some((e) => e && e.turn >= g.logTurn() - 1 && e.text === text)) {
        g.logQuiet(text, 'city', idleNow[0]!, [pid]);
        const last = logged[logged.length - 1];
        if (last && last.text === text) this.reportedLogs.add(last);
      }
    }
    if (!picks.length) {
      try {
        // REPORT-SUMMARY-REPEATS (b226): an advisor's standing warning ('5 cities make no spare
        // shields', 'At war with: only the Barbarians', '2 cities without a garrison') is said
        // once, and again only when its text changes (or it lapses and returns).
        if (this.advisorWarnGame !== g) { this.advisorWarnGame = g; this.advisorWarnShown = new Set(); }
        const standing: string[] = [];
        for (const r of buildAdvisorReports(g)) for (const l of r.lines) if (l.tone === 'warn' || l.tone === 'war') standing.push(l.text);
        const said = new Set<string>();
        for (const text of standing) {
          if (this.advisorWarnShown.has(text)) said.add(text);
          else if (picks.length < 3) { picks.push({ text: `⚠ ${text}`, kind: 'warn' }); said.add(text); }
        }
        this.advisorWarnShown = said;
      } catch { /* belt */ }
    }
    if (!picks.length) {
      // A quiet turn still gets a beat: a short, non-blocking note that fades by itself.
      el.innerHTML = `
        <div class="turn-report-head">
          <span class="turn-report-title">${glyph('report')} Turn ${turn} report</span>
          <span class="turn-report-year muted">${fmtYear(g.year)}</span>
        </div>
        ${emptyState({ compact: true, surface: 'oak', icon: 'quill', line: 'A quiet year. Nothing needs your attention.', testId: 'turn-report-quiet' })}`;
      this.turnReportItems = [];
      el.classList.add('turn-report--quiet');
      this.root.querySelector('.mo-ribbon')?.remove();
      el.classList.remove('hidden');
      this.armReportClicks(el);
      this.armTurnReportFade(3500);
      return;
    }
    el.classList.remove('turn-report--quiet');
    const lastLoss = lossItems.length ? Math.max(...lossItems.map((it) => picks.indexOf(it))) + 1 : 0;
    // REPORT-COLLAPSES-AT-6 (b180-15): the list scrolls, so it holds a full turn (12) before
    // folding the rest into "+N more"; it used to hide 2 of 8 behind the link.
    {
      // TURN-CARD-LAG (b221): last turn's own lines first, under their turn's heading.
      const prevPicks = picks.filter((p) => p.prev !== undefined);
      if (prevPicks.length) {
        const rest = picks.filter((p) => p.prev === undefined);
        picks.length = 0;
        picks.push(...prevPicks, ...rest);
      }
    }
    const shown = picks.slice(0, Math.max(12, lead.length + battleFollow.length + world.length + terrainLines.length + 3, lastLoss));
    const more = picks.length - shown.length;
    const year = fmtYear(g.year);
    el.innerHTML = `
      <div class="turn-report-head">
        <span class="turn-report-title">${glyph('report')} Turn ${turn} report</span>
        <span class="turn-report-year muted">${year}</span>
        <button type="button" class="turn-report-x" data-testid="btn-turn-report-close" aria-label="Dismiss report">${glyph('close')}</button>
      </div>
      <ul class="turn-report-list">
        ${shown
          .map(
            (p, i) => `${(() => {
              const pv = (p as { prev?: number }).prev;
              const prior = i > 0 ? (shown[i - 1] as { prev?: number }).prev : null;
              if (pv !== undefined && (i === 0 || prior !== pv)) return `<li class="turn-report-sec muted" data-testid="turn-report-sec-prev">Turn ${pv} · your orders (in the Log under turn ${pv})</li>`;
              if (pv === undefined && i > 0 && prior !== undefined) return `<li class="turn-report-sec muted" data-testid="turn-report-sec-now">Turn ${turn}</li>`;
              return '';
            })()}<li><button type="button" class="turn-report-item log-kind-${p.kind}${(p as { card?: boolean }).card ? ' turn-report-battle' : ''}" data-report-idx="${i}" data-testid="${(p as { card?: boolean }).card ? 'turn-report-battle' : 'turn-report-item'}" ${p.x === undefined ? 'data-no-jump' : ''}${(p as { work?: boolean }).work ? ' data-work' : ''}>
              <span class="turn-report-dot" aria-hidden="true"></span><span class="turn-report-text">${escAttr(p.text)}${(p as { sub?: string }).sub ? `<span class="turn-report-sub">${escAttr((p as { sub?: string }).sub!)}</span>` : ''}</span>${(p as { cityId?: number }).cityId !== undefined && /supporting its units, none to spare|cannot pay unit upkeep| is starving \(| cannot grow \(| is idle: choose production/.test(p.text) ? `<span class="turn-report-fix" role="button" tabindex="0" data-report-open-city data-testid="turn-report-open-city" title="${/ is idle: choose production/.test(p.text) ? 'Open the city to choose what it builds' : / is starving \(| cannot grow \(/.test(p.text) ? 'Open the city to move workers or rearrange its tiles' : 'Open the city to see the units it supports and rehome or disband one'}">Open city</span>` : ''}${p.x !== undefined ? `<span class="turn-report-go" aria-hidden="true">${glyph('next')}</span>` : ''}
            </button></li>`
          )
          .join('')}
      </ul>
      ${more > 0 ? `<button type="button" class="turn-report-more" data-testid="btn-turn-report-log">+${more} more — open the log</button>` : `<button type="button" class="turn-report-more" data-testid="btn-turn-report-log">Open the full log</button>`}`;
    this.turnReportItems = shown;
    this.wireTurnReportCue(el);
    // REPORT-TITLE-OVERLAP (b180-15): the year ribbon has had its moment; it no longer sits on
    // the report's title.
    this.root.querySelector('.mo-ribbon')?.remove();
    el.classList.remove('hidden');
    this.armReportClicks(el);
    // Auto-fade after a while so it never parks over the map forever.
    this.armTurnReportFade(14000);
  }

  /**
   * REPORT-POPUP-EATS-MAP-CLICKS (b224): the card fades in at turn start right where the
   * player is often already clicking the map; for its first moments (while it is still fading
   * in, so not yet really seen) a click passes through to the map instead of landing on
   * 'Open the full log' or a line.
   */
  /**
   * SHRINK-FOG (b225): a rival city's "(size N → M)" line is turn-report news only when we hold
   * an embassy with its owner or saw its tile when it happened (or see the city now).
   */
  /**
   * GOV-SCREEN-NO-ADVICE (b225): the Domestic Advisor's pick on the Government screen. In peace
   * the freest government known (trade and science); at war one that keeps units in the field
   * without war weariness (Communism, Fundamentalism, Monarchy).
   */
  govAdviceText(civ: CivState, avail: string[]): string {
    // GOV-ADVICE-BARBARIAN-WAR (b226): the Barbarians are always hostile, so they are no war
    // to plan a government around; only a living civilization the Diplomacy screen shows at
    // war counts (the same rule as the Foreign / Military advisors).
    const civs = this.game?.civs ?? [];
    const atWar = (civ.atWar ?? []).some((id) => id !== BARBARIAN_CIV_ID && !civs[id]?.isBarbarian && civs[id]?.alive !== false);
    const order = atWar ? ['collective', 'creed', 'monarchy', 'senate', 'commonwealth', 'autocracy'] : ['commonwealth', 'senate', 'collective', 'monarchy', 'creed', 'autocracy'];
    const best = order.find((id) => avail.includes(id) || civ.government === id);
    if (!best) return '';
    const name = getGovernment(best as Parameters<typeof getGovernment>[0]).name;
    const why = atWar
      ? 'we are at war, and it keeps our armies in the field without unrest at home'
      : best === 'commonwealth' || best === 'senate'
        ? 'we are at peace, and it brings the most trade and science'
        : 'it is the best government we know';
    if (civ.anarchyTurns <= 0 && civ.government === best) return `Domestic Advisor: ${name} serves us well — ${why}.`;
    return `Domestic Advisor: we recommend ${name}: ${why}.`;
  }

  govAdviceHtml(civ: CivState, avail: string[]): string {
    const t = this.govAdviceText(civ, avail);
    return t ? `<p class="gov-advice" data-testid="gov-advice">${escAttr(t)}</p>` : '';
  }

  /** A rival's own city news (not world news, not ours): Log only, never the turn report. */
  foreignCityNews(e: GameLogEntry): boolean {
    const g = this.game;
    if (!g) return false;
    const text = String(e.text ?? '');
    // A rival's space part (Civ II reports the race through an embassy) stays news (b215).
    if (/\(ship: /.test(text)) return false;
    return e.tag !== 'world' && Array.isArray(e.civIds) && e.civIds.length > 0 && !e.civIds.includes(g.config.playerCivId) && (e.kind === 'city' || GameClass.CITY_LOG.test(text)) && !(/\(size \d+ → \d+\)/.test(text) && this.rivalShrinkInView(e));
  }

  rivalShrinkInView(e: GameLogEntry): boolean {
    const g = this.game;
    if (!g) return false;
    if (e.seen) return true;
    const pid = g.config.playerCivId;
    const emb = (g.playerCiv?.embassies ?? []) as number[];
    if ((e.civIds ?? []).some((id) => id !== pid && emb.includes(id))) return true;
    const t = e.x !== undefined && e.y !== undefined ? g.map?.tiles[e.y]?.[e.x] : undefined;
    return !!(t as { visible?: Record<number, boolean> } | undefined)?.visible?.[pid];
  }

  private reportArmTimer: number | null = null;
  /** The mouse's last spot: while arming the card takes no hover, so :hover can stay stale after. */
  private lastPtr: { x: number; y: number } | null = null;
  private lastPtrBound = false;
  private pointerOverReport(): boolean {
    const p = this.lastPtr;
    const el = this.root.querySelector('[data-testid="turn-report"]:not(.hidden)') as HTMLElement | null;
    if (!p || !el) return false;
    const r = el.getBoundingClientRect();
    return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
  }
  private armReportClicks(el: HTMLElement): void {
    if (!this.lastPtrBound) {
      this.lastPtrBound = true;
      document.addEventListener('pointermove', (e) => { this.lastPtr = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null; }, { passive: true, capture: true });
    }
    el.classList.add('turn-report--arming');
    if (this.reportArmTimer !== null) window.clearTimeout(this.reportArmTimer);
    this.reportArmTimer = window.setTimeout(() => {
      this.reportArmTimer = null;
      el.classList.remove('turn-report--arming');
    }, REPORT_ARM_MS);
  }

  /**
   * TURN-REPORT-AUTOCLOSE: the report's auto-fade only counts down while nothing covers it.
   * afterTurn() opens an AI audience (tribute demand, herald), an engine prompt or a picker
   * and the report is shown right behind it; its fade used to run under the popup, so the
   * report vanished just as the player answered. While a popup is up the clock is held, and
   * once the last one closes the report gets its full reading time again.
   */
  armTurnReportFade(ms: number): void {
    if (this.turnReportTimer !== null) window.clearTimeout(this.turnReportTimer);
    let left = ms;
    let covered = false;
    // PROD-CHOICE-REOPENS-REPORT: a production / research picker hides the report (CSS); once
    // the player has answered it the report stays closed (its lines stay in the Log): only an
    // audience, herald or prompt that interrupted it gives it back its reading time.
    let pickerCover = false;
    // PROD-CHOICE-REOPENS-REPORT keeps a production picker's rule: answered, the report stays closed.
    let prodCover = false;
    const picker = () => !!this.root.querySelector('[data-testid="overlay"]:not(.hidden) .science-picker-modal');
    const step = 250;
    const tick = () => {
      if (this.turnReportCovered()) {
        covered = true;
        if (picker()) pickerCover = true;
        if (this.root.querySelector('[data-testid="overlay"]:not(.hidden) [data-testid="production-picker"]')) prodCover = true;
      } else if (covered) {
        covered = false;
        // MISSING-REPORT (b220, T587): on a discovery turn the research picker opens before the
        // report was ever readable; then the report comes back once it is answered.
        if (pickerCover && (readable || prodCover)) {
          this.turnReportTimer = null;
          this.hideTurnReport();
          return;
        }
        left = ms;
      } else if (!readable) {
        readable = true;
      } else if (this.root.querySelector('[data-testid="turn-report"]:hover') || this.pointerOverReport()) {
        // TURNREPORT-X-CLICKTHROUGH: never fade out from under the mouse (it may be on the X);
        // after it leaves, a short grace before the fade.
        left = Math.max(left, 1500);
      } else {
        left -= step;
        if (left <= 0) {
          this.turnReportTimer = null;
          // PANEL-X-CLICKTHROUGH-MAP: a press aimed at the report as it fades is not a map tap.
          this.hideTurnReport();
          return;
        }
      }
      this.turnReportTimer = window.setTimeout(tick, step);
    };
    covered = this.turnReportCovered();
    pickerCover = covered && picker();
    prodCover = covered && !!this.root.querySelector('[data-testid="overlay"]:not(.hidden) [data-testid="production-picker"]');
    // Readable once a tick passes with nothing over it.
    let readable = !covered;
    this.turnReportTimer = window.setTimeout(tick, step);
  }

  /** A modal, audience, moment card or confirm is over the map (the report is not readable). */
  turnReportCovered(): boolean {
    // WORLDEVENT-REPORT-HIDES-CARD: the same test the advisor card uses (covered.ts).
    return screenCovered(this.root);
  }

  turnReportItems: { text: string; kind: string; x?: number; y?: number; cityId?: number }[] = [];

  /** Every fight involving the player (captured from Game.recordCombat). */
  battleSeq = 0;
  reportBattleSeq = 0;
  combatHistory: {
    seq: number;
    turn: number;
    attackerCivId: number;
    defenderCivId: number;
    at: { x: number; y: number } | null;
    /** The place label at the moment of the fight: the same string the engine's log line used. */
    place?: string;
    attackerName: string;
    defenderName: string;
    attack: number;
    defense: number;
    damageToAttacker: number;
    damageToDefender: number;
    attackerWins: boolean;
    attackerDied: boolean;
    defenderDied: boolean;
    /** Units that died with the defender (the engine's stack kill; 0 in a city or fortress). */
    stackLost?: number;
    /** STACK-KILL-UNCLEAR (b201): the kinds of the units that fell with the defender. */
    stackNames?: string[];
    /** Winning attacker was promoted (for turn-report battle lines). */
    veteranGained?: boolean;
    /** Winning defender was promoted (for turn-report battle lines). */
    defenderPromoted?: boolean;
  }[] = [];
  lastTurnDiff: {
    snap: ReturnType<App['snapshotPlayer']>;
    battles: App['combatHistory'];
    /** QUIET-YEAR-WITH-POLLUTION: tiles near our cities polluted during End Turn. */
    pollution?: { x: number; y: number; cityId: number; cityName: string }[];
  } | null = null;

  /** Polluted tiles within 2 of the player's cities, keyed "x,y" → nearest city. */
  pollutedNearMine(): Map<string, { x: number; y: number; cityId: number; cityName: string }> {
    const g = this.game;
    const out = new Map<string, { x: number; y: number; cityId: number; cityName: string }>();
    if (!g) return out;
    const pid = g.config.playerCivId;
    const dist = new Map<string, number>();
    for (const c of g.cities) {
      if (c.civId !== pid) continue;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const x = ((c.x + dx) % g.map.width + g.map.width) % g.map.width;
          const t = g.map.tiles[c.y + dy]?.[x];
          if (!t?.pollution) continue;
          const k = `${x},${c.y + dy}`;
          const d = cheb(g.map, c.x, c.y, x, c.y + dy);
          if (!out.has(k) || d < (dist.get(k) ?? 99)) {
            out.set(k, { x, y: c.y + dy, cityId: c.id, cityName: c.name });
            dist.set(k, d);
          }
        }
    }
    return out;
  }

  /** Record every player-involved fight (the engine keeps only the last one). */
  captureCombats(game: Game): void {
    const gAny = game as unknown as { recordCombat?: (...a: unknown[]) => unknown; __ui3Wrapped?: boolean };
    if (typeof gAny.recordCombat !== 'function' || gAny.__ui3Wrapped) return;
    const orig = gAny.recordCombat.bind(game);
    gAny.__ui3Wrapped = true;
    this.combatHistory = [];
    gAny.recordCombat = (...args: unknown[]) => {
      try {
        const [result, a, d, at, detail] = args as [
          { attackerWins: boolean; attackerDied: boolean; defenderDied: boolean; veteranGained?: boolean; defenderPromoted?: boolean; feedback?: { attackerName: string; defenderName: string; attack: number; defense: number; damageToAttacker: number; damageToDefender: number } },
          number,
          number,
          { x: number; y: number } | null | undefined,
          { stackLost?: number; stackNames?: string[] } | undefined,
        ];
        const pid = game.config.playerCivId;
        if ((a === pid || d === pid) && result?.feedback) {
          const fb = result.feedback;
          this.combatHistory.push({
            seq: ++this.battleSeq,
            turn: game.turn,
            attackerCivId: a,
            defenderCivId: d,
            at: at ? { x: at.x, y: at.y } : null,
            // PLACE-LABEL-SAME-MOMENT (b189): fixed now, as the log line is; a city founded,
            // explored or razed before the report must not move the fight elsewhere.
            place: at && typeof game.combatPlaceLabel === 'function' ? game.combatPlaceLabel(at.x, at.y) : '',
            attackerName: fb.attackerName,
            defenderName: fb.defenderName,
            attack: fb.attack,
            defense: fb.defense,
            damageToAttacker: fb.damageToAttacker,
            damageToDefender: fb.damageToDefender,
            attackerWins: result.attackerWins,
            attackerDied: result.attackerDied,
            defenderDied: result.defenderDied,
            stackLost: Math.max(0, Number(detail?.stackLost) || 0),
            stackNames: Array.isArray(detail?.stackNames) ? [...detail!.stackNames] : undefined,
            veteranGained: !!result.veteranGained,
            defenderPromoted: !!result.defenderPromoted,
          });
          if (this.combatHistory.length > 80) this.combatHistory.splice(0, this.combatHistory.length - 80);
        }
      } catch {
        /* never break combat for a report */
      }
      return orig(...args);
    };
  }

  /** The player's units (and improved land) before End Turn, to explain what changed. */
  snapshotPlayer(): {
    units: { id: number; typeId: string; x: number; y: number; hp: number }[];
    land: Map<string, { imp: string | null; road: boolean; rail: boolean }>;
    /** PILLAGE-MISATTRIBUTION: Game.landChangeSeq at the snapshot (later land changes carry their cause). */
    landSeq: number;
  } {
    const g = this.game!;
    const pid = g.config.playerCivId;
    const units = g.units.filter((u) => u.civId === pid).map((u) => ({ id: u.id, typeId: u.typeId, x: u.x, y: u.y, hp: u.hp }));
    const land = new Map<string, { imp: string | null; road: boolean; rail: boolean }>();
    for (const c of g.cities) {
      if (c.civId !== pid) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const t = tileAt(g.map, c.x + dx, c.y + dy);
          if (!t || (!t.improvement && !t.road && !t.rail)) continue;
          land.set(`${t.x},${t.y}`, { imp: t.improvement, road: t.road, rail: t.rail });
        }
      }
    }
    return { units, land, landSeq: g.landChangeSeq || 0 };
  }

  /** Battle cards, stack losses and pillage of our land since the snapshot. */
  describeTurnDiff(diff: NonNullable<App['lastTurnDiff']>, _entries: GameLogEntry[] = []): { text: string; kind: string; x?: number; y?: number; sub?: string; card?: boolean; terrain?: boolean }[] {
    const g = this.game!;
    const pid = g.config.playerCivId;
    const out: { text: string; kind: string; x?: number; y?: number; sub?: string; card?: boolean; terrain?: boolean }[] = [];
    const civAdj = (id: number) => (id === BARBARIAN_CIV_ID || g.civs[id]?.isBarbarian ? 'Barbarian' : CIVS[id]?.adjective ?? 'Enemy');
    const alive = new Set(g.units.map((u) => u.id));
    // TURN-REPORT-DISBAND-SHOWN-AS-LOST / CARAVAN-TRADE-SHOWN-AS-LOST: units the engine
    // removed for a stated reason (trade, Help Wonder, support, fuel, founding…) are not losses.
    const explainedGone = (id: number) => {
      const why = typeof g.removalReason === 'function' ? g.removalReason(id) : undefined;
      return !!why && EXPLAINED_REMOVALS.has(why);
    };
    const lost = diff.snap.units.filter((u) => !alive.has(u.id) && !explainedGone(u.id));
    const lostAt = new Map<string, typeof lost>();
    for (const u of lost) {
      const k = `${u.x},${u.y}`;
      lostAt.set(k, [...(lostAt.get(k) ?? []), u]);
    }
    const explained = new Set<string>();
    for (const b of diff.battles) {
      const weAttacked = b.attackerCivId === pid;
      const foeAdj = civAdj(weAttacked ? b.defenderCivId : b.attackerCivId);
      const weWon = weAttacked ? b.attackerWins : !b.attackerWins;
      const k = b.at ? `${b.at.x},${b.at.y}` : '';
      let text: string;
      // COMBAT-ATTACK-RESULT-AMBIGUOUS: say who was destroyed ("…: defeated" read as the
      // defender being beaten). Same subject-verb-object shape as the log's "X repelled Y".
      const foe = `the ${foeAdj} ${weAttacked ? b.defenderName : b.attackerName}`;
      if (weAttacked) {
        const mine = `Your ${b.attackerName}`;
        if (b.attackerWins) text = b.defenderDied ? `${mine} destroyed ${foe}.` : `${mine} damaged ${foe}.`;
        else if (b.attackerDied) text = `${mine} ${wasWere(b.attackerName)} destroyed attacking ${foe}${b.at ? ` ${b.place || g.combatPlaceLabel(b.at.x, b.at.y)}` : ''}.`; // ATTACK-LOSS-LOCATION (b179)
        else text = `${mine} attacked ${foe}; both units survived.`;
      } else {
        const mine = `Your ${b.defenderName}`;
        // TURN-REPORT-STACK-LOST-MISCOUNT: the engine's own stack-kill count, not every unit
        // that vanished from the tile (support disbands…); never in a city or fortress.
        const atTile = b.at ? tileAt(g.map, b.at.x, b.at.y) : undefined;
        const sheltered = !!b.at && (!!g.cityAt(b.at.x, b.at.y) || atTile?.improvement === 'fortress');
        const killed = sheltered ? 0 : Math.max(0, Number(b.stackLost) || 0);
        const extra = !weWon && b.defenderDied && killed > 0 ? ` — ${killed + 1} units lost in the stack${b.stackNames?.length ? ` (${stackLostList([b.defenderName, ...b.stackNames])})` : ''}` : '';
        if (weWon) text = b.attackerDied ? `${mine} repelled ${foe}.` : `${mine} held against ${foe}.`;
        else text = b.defenderDied ? `${mine} ${wasWere(b.defenderName)} destroyed by ${foe}${b.at ? ` ${b.place || g.combatPlaceLabel(b.at.x, b.at.y)}` : ''}${extra}.` /* DEFENSE-LOSS-LOCATION (b179) */ : `${mine} ${wasWere(b.defenderName)} damaged by ${foe}.`;
        if (!weWon && k) explained.add(k);
      }
      // Turn-report battle lines match the log/card: name the winner's promotion.
      const gotPromo = weAttacked ? !!b.veteranGained : !!b.defenderPromoted;
      if (weWon && gotPromo) {
        const who = weAttacked ? b.attackerName : b.defenderName;
        const clause = combatMod.promotedClause(who, 'your');
        text = `${text.replace(/\.$/, '')}; ${clause}.`;
      }
      const sub = `ATK ${b.attack} vs DEF ${b.defense} · ${b.attackerName} −${b.damageToAttacker} HP · ${b.defenderName} −${b.damageToDefender} HP`;
      out.push({ text, kind: 'combat', x: b.at?.x, y: b.at?.y, sub, card: true });
    }
    for (const [k, us] of lostAt) {
      if (explained.has(k)) continue;
      const [x, y] = k.split(',').map(Number) as [number, number];
      const city = g.cityAt(x, y);
      // Units in a city we still own, or that simply were disbanded/joined, are not battle losses.
      if (city && city.civId === pid) continue;
      const foes = g.units.some((o) => o.civId !== pid && cheb(g.map, o.x, o.y, x, y) <= 1);
      if (!foes && !(city && city.civId !== pid)) continue;
      const names = us.map((u) => g.getUnitType(u.typeId).name);
      out.push({
        // b186 CASUALTY-COORDS: 'lost near Rome', like the death toasts.
        text: us.length === 1 ? `Your ${names[0]} ${wasWere(names[0]!)} lost ${g.combatPlaceLabel(x, y)}.` : `${us.length} of your units were lost ${g.combatPlaceLabel(x, y)}: ${names.slice(0, 3).join(', ')}${us.length > 3 ? '…' : ''}.`,
        kind: 'combat',
        x,
        y,
        card: true,
      });
    }
    // PILLAGE-MISATTRIBUTION: our land that lost an improvement, road or railroad during End
    // Turn is explained by the engine's recorded cause for that tile (Game.landChanges), never
    // by whatever foreign unit happens to stand there. A pillage card only for a real pillage,
    // named after its actor; global warming, flooding and nuclear winter get neutral grouped
    // lines; finished terrain work (a mine over irrigation, a transform) is already reported.
    const changes = (Array.isArray(g.landChanges) ? g.landChanges : []).filter((c) => c.seq > (diff.snap.landSeq ?? Infinity));
    const pil: { x: number; y: number; what: string; actor: string }[] = [];
    const terrain = new Map<string, { x: number; y: number; what: string }[]>();
    const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
    for (const [k, before] of diff.snap.land) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      const t = tileAt(g.map, x, y);
      if (!t) continue;
      const lost = landLost(before, t);
      if (!lost.length) continue;
      const here = changes.filter((c) => c.x === t.x && c.y === t.y);
      const raid = [...here].reverse().find((c) => c.cause === 'pillage');
      if (raid) {
        const what = lost.filter((w) => raid.lost.includes(w));
        const actor = `${civAdj(raid.civId ?? -1)} ${raid.veteran ? 'veteran ' : ''}${raid.unitTypeId ? g.getUnitType(raid.unitTypeId).name : 'unit'}`;
        pil.push({ x, y, what: and(what.length ? what : lost), actor });
        continue;
      }
      const nature = [...here].reverse().find((c) => c.cause === 'warming' || c.cause === 'flood' || c.cause === 'winter');
      if (nature) {
        terrain.set(nature.cause, [...(terrain.get(nature.cause) ?? []), { x, y, what: and(lost) }]);
        continue;
      }
      // Our own (or anyone's) finished terrain work: reported as work, not a loss.
      if (here.some((c) => c.cause === 'work')) continue;
      // No recorded cause: say what is gone, blame nobody.
      terrain.set('unknown', [...(terrain.get('unknown') ?? []), { x, y, what: and(lost) }]);
    }
    for (const p of pil.slice(0, 3)) {
      out.push({ text: `${p.actor} pillaged your ${p.what} ${g.combatPlaceLabel(p.x, p.y)}.`, kind: 'combat', x: p.x, y: p.y, card: true });
    }
    if (pil.length > 3) out.push({ text: `${pil.length - 3} more of your tiles were pillaged.`, kind: 'combat' });
    const verb: Record<string, string> = {
      warming: 'Global warming ruined',
      flood: 'Rising seas (global warming) flooded',
      winter: 'Nuclear winter froze out',
    };
    for (const [cause, tiles] of terrain) {
      const list = tiles.slice(0, 3).map((t) => `your ${t.what} ${g.combatPlaceLabel(t.x, t.y)}`);
      const more = tiles.length > 3 ? ` and ${tiles.length - 3} more of your tiles` : '';
      const body = more ? `${list.join(', ')}${more}` : and(list);
      const text = cause === 'unknown' ? `${body.charAt(0).toUpperCase()}${body.slice(1)} ${tiles.length === 1 ? 'is' : 'are'} gone.` : `${verb[cause]} ${body}.`;
      out.push({ text, kind: cause === 'unknown' ? 'info' : 'pollution', x: tiles[0]!.x, y: tiles[0]!.y, terrain: true });
    }
    return out;
  }

  /**
   * REPORT-NO-SCROLL-CUE (b182): a report longer than its box says so: a fade at the foot and
   * a "+N below" chip (the lines not yet in view) that scrolls on. Both go once the end shows.
   */
  wireTurnReportCue(el: HTMLElement): void {
    const list = el.querySelector('.turn-report-list') as HTMLElement | null;
    if (!list) return;
    list.insertAdjacentHTML('afterend', '<button type="button" class="turn-report-below hidden" data-testid="turn-report-below" aria-label="Scroll the report"></button>');
    const chip = el.querySelector('[data-testid="turn-report-below"]') as HTMLElement;
    const update = () => {
      const bottom = list.getBoundingClientRect().bottom;
      const below = [...list.children].filter((li) => (li as HTMLElement).getBoundingClientRect().bottom > bottom + 2).length;
      el.classList.toggle('turn-report--more-below', below > 0);
      chip.classList.toggle('hidden', below === 0);
      chip.textContent = below ? `+${below} below` : '';
    };
    list.addEventListener('scroll', update, { passive: true });
    chip.addEventListener('click', (ev) => {
      ev.stopPropagation();
      list.scrollBy({ top: list.clientHeight * 0.8, behavior: 'smooth' });
    });
    requestAnimationFrame(update);
    update();
    this.layoutTurnReport();
  }

  /**
   * REPORT-COVERS-TOASTS (b182): the centred report (desktop) slid over the top-right toast
   * stack and cut it off. It moves left of the stack, and narrows if it must; the phone layout
   * places it on its own.
   */
  layoutTurnReport(): void {
    const el = this.root.querySelector('[data-testid="turn-report"]') as HTMLElement | null;
    const stack = this.root.querySelector('[data-testid="notif-stack"]') as HTMLElement | null;
    if (!el || el.classList.contains('hidden')) return;
    const toast = this.root.querySelector('[data-testid="ui-toast"]') as HTMLElement | null;
    if (toast && !toast.classList.contains('hidden')) requestAnimationFrame(() => this.placeToast(toast));
    el.style.removeProperty('left');
    el.style.removeProperty('width');
    el.style.removeProperty('transform');
    el.style.removeProperty('animation-name');
    if (!stack || stack.classList.contains('hidden') || getComputedStyle(el).transform === 'none') return; // phone: own layout
    const items = [...stack.querySelectorAll('.notif-item')] as HTMLElement[];
    if (!items.length) return;
    const host = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? { left: 0 };
    // Items slide in (transform), so measure from the stack's right edge by layout width.
    const sLeft = stack.getBoundingClientRect().right - Math.max(...items.map((i) => i.offsetWidth));
    const r = el.getBoundingClientRect();
    const gap = 12;
    if (r.right <= sLeft - gap) return;
    const edge = 12;
    const width = Math.min(r.width, Math.max(280, sLeft - gap - host.left - edge));
    const left = Math.max(edge, sLeft - gap - host.left - width);
    el.style.left = `${left}px`;
    el.style.width = `${width}px`;
    el.style.transform = 'none';
    el.style.animationName = 'none'; // its slide-in keyframes would put the centring back
  }

  hideTurnReport(byUser = false): void {
    const rep = this.root.querySelector('[data-testid="turn-report"]');
    // REPORT-X-CLICKTHROUGH (1920, 3 in 12 turns): the report also goes when the game hides it
    // (a unit selected, a Goto hint, the next turn's panels), often just as the pointer reaches
    // its X; that press is aimed at the report, not the map. Only its own X/Log close is "by user".
    if (!byUser && rep && !rep.classList.contains('hidden')) noteSurfaceAutoClosed(rep);
    rep?.classList.add('hidden');
    if (this.turnReportTimer !== null) {
      window.clearTimeout(this.turnReportTimer);
      this.turnReportTimer = null;
    }
  }

  turnReportXPressAt = -1e9;
  turnReportXNode: Element | null = null;

  onTurnReportClick(ev: Event): void {
    const t = ev.target as HTMLElement;
    const me = ev as MouseEvent;
    const xNow = this.root.querySelector('[data-testid="btn-turn-report-close"]')?.getBoundingClientRect();
    const onFreshX = performance.now() - this.turnReportXPressAt < 1500 && !!xNow && me.clientX >= xNow.left - 6 && me.clientX <= xNow.right + 6 && me.clientY >= xNow.top - 6 && me.clientY <= xNow.bottom + 6;
    this.turnReportXPressAt = -1e9;
    if (t.closest('[data-testid="btn-turn-report-close"]') || onFreshX) {
      this.hideTurnReport(true);
      this.focusPlayShell();
      return;
    }
    if (t.closest('[data-testid="btn-turn-report-log"]')) {
      this.hideTurnReport(true);
      this.showAdvisors('log');
      return;
    }
    const item = t.closest('[data-report-idx]') as HTMLElement | null;
    if (!item) return;
    const p = this.turnReportItems[Number(item.dataset.reportIdx)];
    const g = this.game;
    // NO-SPARE-SHIELDS-NO-ACTION (b217): the upkeep warnings' quick fix opens the city, whose
    // supported-units list rehomes or disbands a unit.
    if (p && g && t.closest('[data-report-open-city]')) {
      const city = g.cities.find((c) => c.id === (p as { cityId?: number }).cityId && c.civId === g.config.playerCivId);
      if (city) {
        this.hideTurnReport(true);
        g.selectedCityId = city.id;
        this.showCity();
      }
      return;
    }
    if (!p || !g || p.x === undefined || p.y === undefined) return;
    const overlayOpen = !this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden');
    if (overlayOpen) return;
    this.hideTurnReport(true);
    this.jumpTo(p.x, p.y, p.cityId);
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
      this.maybeAutoAdvance();
      if (ev) this.afterOrdersUi(ev);
      else if (this.screen === 'playing') this.focusPlayShell();
    };
    if (action === 'sheet-build' || action === 'sheet-more') {
      const want = action === 'sheet-build' ? 'build' : 'more';
      this.actionSheet = this.actionSheet === want ? null : want;
      this.renderActionBar();
      if (ev) this.afterOrdersUi(ev);
      return;
    }
    // Any real order closes the phone sub-sheet (arming Disband reopens More below).
    const sheetWas = this.actionSheet;
    this.actionSheet = null;
    if (action !== 'join' && this.joinArmedId !== null) this.clearJoinArm();
    // PLAY86 (ODDS-PREVIEW-STUCK): a command (Fortify, Sentry, Skip…) ends the odds preview.
    this.clearAttackPreview();
    if (action !== 'goto' && action !== 'improve-toggle' && action !== 'spy-menu') {
      this.gotoMode = false;
      this.clearGotoPreview();
    }
    if (action !== 'paradrop' && action !== 'rebase' && action !== 'unload' && action !== 'airlift' && this.targetMode) this.cancelTargetMode(false);
    switch (action) {
      case 'next': {
        // NEXT-UNIT-SILENT (b230): with no other unit needing orders (a fortified Archer
        // selected, T201) the press did nothing visible; it says so.
        this.nextUnitPressed();
        done();
        return;
      }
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
        if (u) this.showSpyDialog(u.id);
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
        g.statusMessage = '';
        const ok = g.foundCity(u);
        if (!ok && g.statusMessage) this.showToast(g.statusMessage);
        if (ok) this.namePromptCityId = g.selectedCityId;
        if (ok) this.centerAbovePanel(u.x, u.y);
        if (ok && beforeCities === 0) this.pendingSciencePickerAfterCity = true;
        if (ok) sfxUiConfirm();
        // SETTLER-NOT-CONSUMED: always refresh ORDERS so the consumed settler
        // cannot linger as a ghost selection under the city / science modals.
        this.updateHUD();
        // Moments on: a banner-and-ribbon beat on the map instead of the City window (task 24).
        const founded = ok && g.screen === 'city' ? g.cities.find((c) => c.id === g.selectedCityId) : undefined;
        if (founded && this.moments.cityFounded(founded)) {
          g.screen = 'playing';
          this.screen = 'playing';
          this.namePromptCityId = null;
          this.updateHUD();
          this.requestRender();
          if (this.screen === 'playing') this.focusPlayShell();
          // Let the banner beat land before the first city's science picker.
          window.setTimeout(() => this.afterFoundCityUi(), 1600);
        } else if (g.screen === 'city') this.showCity();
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
        delete (u as { awaitShip?: boolean }).awaitShip;
        g.wakeUnit(u);
        break;
      case 'await-ship': {
        g.clearGoto(u);
        u.fortified = false;
        u.orders = 'sentry';
        (u as { awaitShip?: boolean }).awaitShip = true;
        g.log(`${ut?.name ?? 'Unit'} waits for a transport.`, 'info', undefined, [g.config.playerCivId]);
        this.boardWaitingUnits();
        this.selectNextMovableUnit();
        break;
      }
      case 'sentry':
        g.sentryUnit(u);
        this.selectNextMovableUnit();
        break;
      case 'wait': {
        // Civ II 'w': this unit waits; the next one takes the orders and it comes back last.
        if (this.waitedUnits.turn !== g.turn) this.waitedUnits = { turn: g.turn, ids: [] };
        this.waitedUnits.ids = [...this.waitedUnits.ids.filter((id) => id !== u.id), u.id];
        if (!this.selectNextMovableUnit()) this.showToast('No other unit needs orders.');
        break;
      }
      case 'gohome': {
        // PLAY99: the H key and the menu obey the same rule (no home, no moves → no Goto).
        const why = this.goHomeBlock(u);
        if (why) {
          this.showToast(why);
          break;
        }
        if (g.goHome(u)) this.selectNextMovableUnit();
        else this.showToast(g.statusMessage || 'This unit has no home city.');
        break;
      }
      case 'airlift': {
        if (this.targetMode?.kind === 'airlift' && this.targetMode.unitId === u.id) this.cancelTargetMode();
        else {
          const info = g.airliftInfo(u);
          if (!info.ok) this.showToast(info.reason);
          else this.beginTargetMode('airlift', u);
        }
        if (ev) this.afterOrdersUi(ev);
        return;
      }
      case 'pillage-ask': {
        const pi = g.pillageInfo(u);
        if (!pi.ok) {
          this.showToast(pi.reason || 'Cannot pillage here.');
          break;
        }
        this.showConfirmDialog(
          {
            testid: 'pillage-confirm',
            title: 'Pillage?',
            body: g.tileOwner(u.x, u.y) === u.civId
              ? `<p data-testid="pillage-own-land">This is our own land. Destroy our ${escAttr(pillageLabel(pi.target))} on this tile? This ends the unit's turn.</p>`
              : `<p>Destroy the ${escAttr(pillageLabel(pi.target))} on this tile? This ends the unit's turn.</p>`,
            confirm: 'Pillage',
            danger: true,
          },
          () => {
            if (g.pillage(u)) sfxUiConfirm();
            this.updateHUD();
            this.maybeAutoAdvance();
          }
        );
        return;
      }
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
        // DISBAND-CONFIRM-LOOPS (b208): a click on the "Confirm? (Ns)" button itself confirms
        // the unit it was armed for, even when the selection moved under it between the two
        // clicks (the 250 ms countdown tick had not yet cancelled the arm), so Confirm never
        // just restarts the countdown on whatever is selected now.
        const armedFor = btn?.dataset.armedFor ? Number(btn.dataset.armedFor) : null;
        const shownArmed = armedFor !== null && armedFor === this.disbandArmedId;
        if (shownArmed && armedFor !== u.id) {
          const au = g.units.find((x) => x.id === armedFor && x.civId === g.config.playerCivId);
          if (au) {
            g.selectedUnitId = au.id;
            this.runUnitAction('disband', ev, btn);
            return;
          }
        }
        // DISBAND-ARM-LEAKS (b210): the arm belongs to one unit and one window; a lapsed or
        // foreign arm never makes a single press disband.
        if (this.disbandArmedId !== u.id || (performance.now() >= this.disbandArmUntil && !shownArmed)) {
          // Two-tap confirm (no native dialogs on touch)
          this.disbandArmedId = u.id;
          // DISBAND-CONFIRM-HIDDEN-IN-MORE-SHEET: when Disband lives in More, keep (or open)
          // that sheet so its 'Confirm?' is on screen for the second tap.
          const onBar = !!this.root.querySelector('[data-testid="action-buttons"] [data-action="disband"]');
          if (!onBar) this.actionSheet = 'more';
          this.disbandOpenedSheet = !onBar && sheetWas !== 'more';
          // DISBAND-CONFIRM-TIMEOUT: an 8 s window with a visible countdown on the button
          // ('Confirm? (8s)'); when it lapses the button reverts and a toast says so.
          this.clearDisbandArmTimers();
          this.disbandArmUntil = performance.now() + DISBAND_ARM_MS;
          this.disbandArmTimer = window.setTimeout(() => this.lapseDisbandArm(), DISBAND_ARM_MS);
          this.disbandArmTick = window.setInterval(() => this.syncDisbandCountdown(), 250);
          this.renderActionBar();
          this.syncDisbandCountdown();
          // DISBAND-HINT-TOAST-SHORT: the hint stays for the whole arm window (success, cancel
          // and expiry hide it early: hideToast(isDisbandArmHint)).
          this.showToast(`Disband again (tap, or Shift+D) within ${Math.round(DISBAND_ARM_MS / 1000)} s to dismiss ${ut?.name ?? 'the unit'}.`, DISBAND_ARM_MS);
          return;
        }
        this.clearDisbandArmTimers();
        this.disbandArmedId = null;
        this.disbandOpenedSheet = false;
        // DISBAND-CONFIRM-TOAST: the arming hint goes as soon as the unit is gone.
        this.hideToast(isDisbandArmHint);
        // Civ II: disbanding inside a city adds half the unit's shields to production.
        const dmsg = g.disbandUnit(u);
        g.selectedUnitId = null;
        g.statusMessage = dmsg;
        // DISBAND-RECENTRES (b213): the map stays on the city unless the next unit is off screen.
        this.selectNextMovableUnit({ keepCameraIfVisible: true });
        // DISBAND-NO-FEEDBACK (b220): say it now, not only in the next turn's report.
        this.showToast(dmsg);
        break;
      }
      case 'irrigate':
      case 'mine':
      case 'road':
      case 'rail':
      case 'fortress':
      case 'farmland':
      case 'clean':
      case 'airbase':
      case 'transform': {
        // Multi-turn Civ II job: the unit is busy, move on to the next unit.
        const kind = action === 'irrigate' ? 'irrigation' : action;
        if (g.improveTile(u, kind as 'irrigation')) {
          // ZERO-MOVES-ORDER (b222): an order taken with no moves left says when it starts.
          if (u.workFrom !== undefined || kind === 'clean' || / that order already /.test(g.statusMessage)) this.showToast(g.statusMessage);
          this.selectNextMovableUnit();
        }
        else this.showToast(g.statusMessage || 'Cannot work here.');
        break;
      }
      case 'trade':
        g.beginTradeRoute(u);
        if (!g.units.includes(u) || u.orders === 'goto') this.selectNextMovableUnit();
        break;
      case 'helpwonder':
        if (g.helpWonder(u)) {
          sfxUiConfirm();
          this.selectNextMovableUnit();
        }
        break;
      case 'market':
        g.enterMarketplace(u);
        if (!g.units.includes(u)) {
          sfxUiConfirm();
          this.selectNextMovableUnit();
        }
        break;
      case 'move-all':
        if (this.beginStackMove(u.x, u.y) && ev) this.afterOrdersUi(ev);
        return;
      case 'explore': {
        const fn = (g as unknown as { setExplore?: (x: typeof u) => unknown }).setExplore;
        const noExplore = this.exploreBlock(u);
        if (noExplore) this.showToast(noExplore);
        else if (typeof fn === 'function') {
          fn.call(g, u);
          this.selectNextMovableUnit();
        } else this.showToast('Explore is not available yet.');
        break;
      }
      case 'auto': {
        const fn = (g as unknown as { setAutoWork?: (x: typeof u) => unknown }).setAutoWork;
        if (typeof fn === 'function') {
          fn.call(g, u);
          this.selectNextMovableUnit();
        } else this.showToast('Automation is not available yet.');
        break;
      }
      case 'pillage':
        // PILLAGE-OWN-LAND (b217): wrecking our own land always asks first.
        if (g.tileOwner(u.x, u.y) === u.civId) {
          this.runUnitAction('pillage-ask', ev, btn);
          return;
        }
        if (g.pillage(u)) sfxUiConfirm();
        else this.showToast(g.pillageInfo(u).reason || 'Cannot pillage here.');
        break;
      case 'rehome':
        if (g.rehomeUnit(u)) this.showToast(g.statusMessage);
        break;
      case 'join': {
        const city = g.cityAt(u.x, u.y);
        // SETTLER-JOIN-CITY-NO-CONFIRM: a tap (or click) arms; the second tap within a few
        // seconds joins. The J key (no event) joins at once, as Civ II does.
        // JOIN-CITY-CONFIRM-DEAD (b229): a button still showing "Join? Tap again" for this
        // unit is the confirm, even when the arm lapsed under a slow (screenshot-paced) player.
        const shownJoin = btn?.dataset.armedFor === String(u.id);
        if (ev && this.joinArmedId !== u.id && !shownJoin && u.movesLeft > 0 && city) {
          this.joinArmedId = u.id;
          this.joinArmUntil = performance.now() + JOIN_ARM_MS;
          // b230 C: the armed label counts down (Confirm (12s)), as the Disband confirm does.
          const tick = window.setInterval(() => {
            const lb = this.root.querySelector<HTMLElement>(`[data-action="join"][data-armed-for="${u.id}"] .act-label`);
            if (this.joinArmedId !== u.id || !lb) { window.clearInterval(tick); return; }
            const want = this.joinArmLabel();
            if (lb.textContent !== want) lb.textContent = want;
          }, 250);
          if (this.joinArmTimer !== null) window.clearTimeout(this.joinArmTimer);
          this.joinArmTimer = window.setTimeout(() => lapseUnlessHovered(() => !!this.root.querySelector('[data-action="join"][data-armed-for]:hover'), () => {
            this.joinArmTimer = null;
            if (this.joinArmedId === null) return;
            this.joinArmedId = null;
            if (this.actionSheet === 'more' && this.joinOpenedSheet) this.actionSheet = null;
            this.joinOpenedSheet = false;
            this.renderActionBar();
          }), JOIN_ARM_MS);
          const onBar = !!this.root.querySelector('[data-testid="action-buttons"] [data-action="join"]');
          if (!onBar) this.actionSheet = 'more';
          this.joinOpenedSheet = !onBar && sheetWas !== 'more';
          this.renderActionBar();
          this.showToast(`Tap Join City again to add ${plural(ut?.popCost ?? 1, 'citizen')} to ${city.name} (or press J).`, JOIN_ARM_MS);
          return;
        }
        this.clearJoinArm();
        if (g.joinCity(u)) {
          sfxUiConfirm();
          this.selectNextMovableUnit();
          if (city) this.showToast(`${city.name} grows to size ${city.size}.`, JOIN_DONE_TOAST_MS);
        } else {
          this.showToast(g.statusMessage || 'Cannot join this city.');
        }
        break;
      }
      case 'paradrop':
        if (this.targetMode?.kind === 'paradrop' && this.targetMode.unitId === u.id) this.cancelTargetMode();
        else this.beginTargetMode('paradrop', u);
        if (ev) this.afterOrdersUi(ev);
        return;
      case 'rebase':
        if (this.targetMode?.kind === 'rebase' && this.targetMode.unitId === u.id) this.cancelTargetMode();
        else this.beginTargetMode('rebase', u);
        if (ev) this.afterOrdersUi(ev);
        return;
      case 'unload': {
        // Pick the landing tile: highlight free adjacent land, the next tap lands the cargo.
        const ship = u.embarkedOn !== null ? g.units.find((o) => o.id === u.embarkedOn) : u;
        if (!ship) return;
        const cargoId = u.embarkedOn !== null ? u.id : undefined;
        const port = g.cityAt(ship.x, ship.y);
        if (port && port.civId === ship.civId) {
          // In port: everyone (or this unit) simply steps onto the quay, keeping its moves.
          const off = cargoId != null ? [u] : g.landCargo(ship);
          for (const c of off) {
            g.detachFromTransport(c);
            c.x = ship.x;
            c.y = ship.y;
            if (c.orders === 'sentry' || c.orders === 'sleep') c.orders = 'none';
          }
          if (off.length) {
            sfxUiConfirm();
            this.showToast(off.length === 1 ? 'Unit unloaded in port.' : `${off.length} units unloaded in port.`);
          }
          if (cargoId != null) g.selectedUnitId = u.id;
          done();
          return;
        }
        if (this.targetMode?.kind === 'unload' && this.targetMode.unitId === ship.id && this.targetMode.cargoId === cargoId) this.cancelTargetMode();
        else {
          const spots = g.unloadTargets(ship);
          if (spots.length === 1) {
            // Only one beach: land at once (saves a tap).
            this.cancelTargetMode(false);
            this.unloadAt(ship, spots[0]!.x, spots[0]!.y, cargoId);
            if (cargoId != null) g.selectedUnitId = cargoId;
            this.updateHUD();
          } else this.beginTargetMode('unload', ship, cargoId);
        }
        if (ev) this.afterOrdersUi(ev);
        return;
      }
      case 'cargo-pick': {
        const id = Number(btn?.dataset.cargo);
        const c = g.units.find((o) => o.id === id && o.embarkedOn === u.id);
        if (!c) return;
        g.selectedUnitId = c.id;
        const cut = g.getUnitType(c.typeId);
        this.showToast(
          cut.domain === 'air'
            ? `${cut.name} on deck — tap a target in range, or Rebase.`
            : cut.amphibious
              ? `${cut.name} aboard — tap land next to the ship to land, or an enemy to storm the beach.`
              : `${cut.name} aboard — tap land next to the ship to land it there.`
        );
        this.updateHUD();
        if (ev) this.afterOrdersUi(ev);
        return;
      }
      case 'to-ship': {
        const ship = g.units.find((o) => o.id === u.embarkedOn);
        if (ship) g.selectedUnitId = ship.id;
        this.updateHUD();
        if (ev) this.afterOrdersUi(ev);
        return;
      }
      default:
        return;
    }
    void btn;
    done();
  }

  /** Own cities / carriers an air unit can reach this turn (fuel + move range). */
  rebaseTargets(u: import('../game/types').Unit): { x: number; y: number }[] {
    const g = this.game;
    if (!g || u.movesLeft <= 0 || u.fuel <= 0) return [];
    const ut = g.getUnitType(u.typeId);
    if (ut.domain !== 'air') return [];
    const range = Math.min(ut.moves, u.fuel);
    const out: { x: number; y: number }[] = [];
    const seen = new Set<string>();
    const add = (x: number, y: number) => {
      const k = `${x},${y}`;
      if (seen.has(k) || (x === u.x && y === u.y)) return;
      if (cheb(g.map, x, y, u.x, u.y) > range) return;
      seen.add(k);
      out.push({ x, y });
    };
    for (const c of g.cities) if (c.civId === u.civId) add(c.x, c.y);
    for (const o of g.units) {
      if (o.civId !== u.civId || o.id === u.id || o.id === u.embarkedOn) continue;
      const cap = g.getUnitType(o.typeId).carriesAir ?? 0;
      if (cap > 0 && g.airCargo(o).length < cap) add(o.x, o.y);
    }
    return out;
  }

  /** Valid paradrop tiles for a paratrooper (engine paradropInfo over its range). */
  paradropTargets(u: import('../game/types').Unit): { x: number; y: number }[] {
    const g = this.game;
    if (!g) return [];
    const r = g.getUnitType(u.typeId).paradropRange ?? 0;
    const out: { x: number; y: number }[] = [];
    for (let y = u.y - r; y <= u.y + r; y++) {
      for (let vx = u.x - r; vx <= u.x + r; vx++) {
        const x = wrapX(g.map, vx);
        if (x < 0 || y < 0 || x >= g.map.width || y >= g.map.height) continue;
        if (x === u.x && y === u.y) continue;
        if (out.some((o) => o.x === x && o.y === y)) continue;
        if (g.paradropInfo(u, x, y).ok) out.push({ x, y });
      }
    }
    return out;
  }

  /** Enter paradrop / rebase targeting: highlight valid tiles; the next map tap picks one. */
  beginTargetMode(kind: 'paradrop' | 'rebase' | 'unload' | 'airlift', u: import('../game/types').Unit, cargoId?: number): void {
    const targets =
      kind === 'paradrop'
        ? this.paradropTargets(u)
        : kind === 'unload'
          ? g0(this).unloadTargets(u)
          : kind === 'airlift'
            ? g0(this).airliftInfo(u).targets.map((c) => ({ x: c.x, y: c.y }))
            : this.rebaseTargets(u);
    if (!targets.length) {
      this.showToast(
        kind === 'paradrop'
          ? g0(this).paradropInfo(u, u.x, u.y).reason || 'No valid drop zone in range.'
          : kind === 'unload'
            ? 'No free land next to the ship.'
            : kind === 'airlift'
              ? g0(this).airliftInfo(u).reason || 'No Airport city can receive a unit.'
              : 'No city or carrier in range.'
      );
      return;
    }
    this.gotoMode = false;
    this.clearGotoPreview();
    this.targetMode = { kind, unitId: u.id, targets, cargoId };
    if (this.renderer) this.renderer.paradropTargets = targets;
    const hint = this.root.querySelector('[data-testid="goto-hint"]') as HTMLElement | null;
    if (hint) {
      const text =
        kind === 'paradrop'
          ? `Paradrop: tap a green tile (${targets.length} in range)`
          : kind === 'unload'
            ? `Unload: tap a green tile to land ${cargoId != null ? 'this unit' : 'all cargo'}`
            : kind === 'airlift'
              ? `Airlift: tap a highlighted Airport city (${targets.length})`
              : 'Rebase: tap a highlighted city or carrier';
      hint.classList.remove('odds-mode');
      hint.innerHTML = `<span class="goto-hint-text">${text}</span>
        <button type="button" data-testid="btn-target-cancel" class="goto-cancel" aria-label="Cancel">${glyph('close')}</button>`;
      hint.classList.remove('hidden');
      hint.querySelector('[data-testid="btn-target-cancel"]')!.addEventListener('click', (ev) => {
        this.cancelTargetMode();
        this.afterOrdersUi(ev);
      });
    }
    this.renderActionBar();
    this.requestRender();
  }

  cancelTargetMode(rerender = true): void {
    if (!this.targetMode) return;
    this.targetMode = null;
    if (this.renderer) this.renderer.paradropTargets = null;
    this.root.querySelector('[data-testid="goto-hint"]')?.classList.add('hidden');
    if (rerender) this.renderActionBar();
    this.requestRender();
  }

  /** Map tap while targeting. Returns true when consumed. */
  handleTargetTap(x: number, y: number): boolean {
    const g = this.game;
    const tm = this.targetMode;
    if (!g || !tm) return false;
    const u = g.units.find((o) => o.id === tm.unitId);
    if (!u) {
      this.cancelTargetMode();
      return true;
    }
    const ok = tm.targets.some((t) => t.x === x && t.y === y);
    if (!ok) {
      const why =
        tm.kind === 'paradrop'
          ? g.paradropInfo(u, x, y).reason
          : tm.kind === 'unload'
            ? g.unloadBlock(u, x, y) || 'Pick a highlighted tile next to the ship.'
            : tm.kind === 'airlift'
              ? 'Pick a highlighted Airport city.'
              : 'Pick a highlighted city or carrier.';
      this.showToast(why || 'Not a valid target.');
      return true;
    }
    if (tm.kind === 'unload') {
      this.cancelTargetMode(false);
      this.unloadAt(u, x, y, tm.cargoId);
      if (tm.cargoId != null) g.selectedUnitId = tm.cargoId;
      this.updateHUD();
      return true;
    }
    if (tm.kind === 'airlift') {
      const dest = g.cityAt(x, y);
      if (dest) g.airlift(u, dest);
      this.showToast(g.statusMessage);
    } else if (tm.kind === 'paradrop') {
      g.paradrop(u, x, y);
    } else {
      const city = g.cityAt(x, y);
      if (city && city.civId === u.civId) g.tryAirAction(u, x, y);
      else if (g.moveUnit(u, x, y) && u.embarkedOn !== null) {
        g.log(`${g.getUnitType(u.typeId).name} landed on the carrier.`, 'info', { x, y }, [u.civId]);
      }
    }
    sfxUiConfirm();
    this.cancelTargetMode(false);
    g.cameraX = x;
    g.cameraY = y;
    this.updateHUD();
    return true;
  }

  /**
   * Design-system window (DIRECTION.md §5.2): brass-framed window with an oak title bar,
   * parchment body and a footer dock; a bottom sheet below 700 px (style.css `.ds.win`).
   * `foot` holds the buttons in the spec order: destructive far left, spacer, secondary,
   * primary rightmost.
   */
  dsWindow(o: { testid: string; title: string; meta?: string; size?: 'sm' | 'md'; body: string; foot: string; closeId: string; alert?: boolean }): string {
    return `<div class="ds win${o.size === 'sm' ? ' win--sm' : ''}" data-testid="${o.testid}" role="${o.alert ? 'alertdialog' : 'dialog'}" aria-modal="true" aria-labelledby="${o.testid}-title">
        <div class="win__grab" aria-hidden="true"></div>
        <div class="win__head">
          <h2 class="win__title" id="${o.testid}-title">${o.title}</h2>
          ${o.meta ? `<span class="win__meta">${o.meta}</span>` : ''}
          <button type="button" class="btn btn--icon" data-testid="${o.closeId}" aria-label="Close" title="Close (Esc)"${o.meta ? '' : ' style="margin-left:auto"'}>${glyph('close')}</button>
        </div>
        <div class="win__body">${o.body}</div>
        <div class="win__foot">${o.foot}</div>
      </div>`;
  }

  /**
   * Generic yes/no dialog (pillage, nuke, expel, ransom): a small design-system window
   * (bottom sheet on phones). A destructive confirm sits far left in madder; otherwise
   * the confirm is the brass primary on the right. Esc or Cancel closes it without acting.
   */
  /**
   * ZERO-SHIELD-INFINITE-NO-HINT: why every build reads ∞ (no net shields), or '' when the
   * city makes shields.
   */
  /** A building's one-line effect, as it reads for this city (PALACE-MOVES-CAPITAL). */
  buildingBlurb(city: City, id: string): string {
    const b = BUILDINGS.find((x) => x.id === id);
    if (!b) return '';
    if (id === 'palace' && this.game && !city.buildings.includes('palace')) {
      const cap = this.game.cities.find((c) => c.civId === city.civId && c.id !== city.id && c.buildings.includes('palace'));
      return cap
        ? `Moves your capital here from ${cap.name}: no corruption or waste here; elsewhere they grow with distance from ${city.name}.`
        : `Makes ${city.name} your capital: no corruption or waste here; elsewhere they grow with distance.`;
    }
    return b.effect || '';
  }

  /** The advisers' production picks for a city (b227: also read by tests). */
  productionAdviceFor(city: City): { id: string; adviser: string; why: string }[] {
    return productionAdvice(this, city);
  }

  zeroShieldReason(city: City): string {
    const g = this.game;
    if (!g) return '';
    const yld = g.cityYield(city);
    if (g.cityNetShields(city, yld, null) > 0) return '';
    if (isInDisorder(city)) return 'No shields while the city is in civil disorder — every build shows ∞.';
    const up = Math.max(0, yld.upkeepShields ?? 0);
    // ZERO-SHIELD-FIX-HINT (b177): name the units eating the shields and the two ways out.
    if (up > 0) {
      const homed = g.units.filter((u) => u.homeCityId === city.id && u.civId === city.civId && this.game!.getUnitType(u.typeId).role !== 'trade');
      const counts = new Map<string, number>();
      for (const u of homed) {
        const n = g.getUnitType(u.typeId).name;
        counts.set(n, (counts.get(n) ?? 0) + 1);
      }
      const who = [...counts].map(([n, k]) => (k > 1 ? unitCount(k, n) : aOrAn(n))).join(', ');
      return `0 shields after unit support (${plural(up, 'shield')} a turn pay for units from here${who ? `: ${who}` : ''}) — every build shows ∞. Fix: disband or rehome one of them (Rehome in another city with spare shields), or work a forest or hills tile from the city map.`;
    }
    return `${city.name} makes no shields, so every build shows ∞. Fix: click a forest, hills or mined tile on the city map to work it.`;
  }

  showConfirmDialog(
    opts: { testid: string; title: string; body: string; confirm: string; cancel?: string; danger?: boolean },
    onYes: () => void,
    onNo?: () => void
  ): void {
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (!overlay) return;
    overlay.classList.remove('hidden');
    sfxUiOpenModal();
    const yes = `<button type="button" class="btn ${opts.danger ? 'btn--danger' : 'btn--primary'}" data-testid="${opts.testid}-yes">${escAttr(opts.confirm)}</button>`;
    const no = `<button type="button" class="btn btn--secondary" data-testid="${opts.testid}-no">${escAttr(opts.cancel ?? 'Cancel')}</button>`;
    overlay.innerHTML = this.dsWindow({
      testid: opts.testid,
      title: escAttr(opts.title),
      size: 'sm',
      alert: true,
      closeId: `${opts.testid}-x`,
      body: opts.body,
      foot: opts.danger ? `${yes}<span class="spacer"></span>${no}` : `${no}${yes}`,
    });
    this.screen = 'playing';
    const close = (yes: boolean) => {
      this.hideOverlay();
      if (yes) onYes();
      else {
        sfxUiCancel();
        onNo?.();
      }
      this.updateHUD();
      this.focusPlayShell();
    };
    overlay.querySelector(`[data-testid="${opts.testid}-yes"]`)!.addEventListener('click', () => close(true));
    overlay.querySelector(`[data-testid="${opts.testid}-no"]`)!.addEventListener('click', () => close(false));
    overlay.querySelector(`[data-testid="${opts.testid}-x"]`)!.addEventListener('click', () => close(false));
    (overlay.querySelector(`[data-testid="${opts.testid}-yes"]`) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  /**
   * Civ II mission dialog for an Envoy/Agent that entered a foreign city: every
   * applicable mission with its gold quote, and for Agents a second step to pick the
   * advance to steal or the target to sabotage. Works as a modal (desktop) and a
   * bottom sheet (phones).
   */
  showSpyDialog(unitId: number, step: 'missions' | 'steal' | 'sabotage' = 'missions', from?: { x: number; y: number; moves: number }): void {
    const g = this.game;
    if (!g) return;
    const u = g.units.find((x) => x.id === unitId && x.civId === g.config.playerCivId);
    const menu = u ? g.spyMenu(u) : null;
    if (!u || !menu) {
      this.showToast('Move an Envoy or Agent into a foreign city to choose a mission.');
      return;
    }
    const ut = g.getUnitType(u.typeId);
    const city = menu.city;
    const owner = CIVS[city.civId];
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (!overlay) return;
    overlay.classList.remove('hidden');
    const notes: Record<string, string> = {
      embassy: 'Always succeeds.',
      investigate: ut.id === 'agent' ? 'See the city; the Agent keeps its cover.' : 'See the city; the Envoy is used up.',
      steal_tech: ut.id === 'agent' ? 'Pick the advance (riskier) or take one at random.' : 'One theft per city for Envoys.',
      sabotage: ut.id === 'agent' ? 'Pick the target (riskier) or strike at random.' : 'Destroys production or an improvement.',
      incite: 'The city and its units join us.',
      subvert: 'Treaty partner: double price, buildings kept, no incident.',
      poison: 'The city shrinks by 1.',
      plant_nuke: 'Detonates a nuclear device here. If caught, every nation declares war.',
    };
    let body = '';
    if (step === 'missions') {
      const rows = menu.missions
        .map((m) => {
          // Gold quotes (incite / subvert) sit in the trailing caption of each row.
          const quote = m.cost ? `<span class="choice__cost" data-testid="spy-cost-${m.id}">${m.cost} gold</span>` : '';
          return `<li><button type="button" class="choice" data-spy-mission="${m.id}" data-testid="spy-mission-${m.id}"${m.ok ? '' : ` aria-disabled="true" data-reason="${escAttr(m.reason)}"`}>
              <span class="choice__name">${escAttr(m.label)}</span>${quote}
              <span class="choice__note">${escAttr(m.ok ? notes[m.id] ?? '' : m.reason)}</span></button></li>`;
        })
        .join('');
      body = `<p class="win__lead">${escAttr(ut.name)} in ${escAttr(city.name)} (${escAttr(owner?.adjective ?? '')}, size ${city.size}). Treasury: ${g.playerCiv.gold} gold.</p>
        <ul class="choice-list" data-testid="spy-menu">${rows}</ul>`;
    } else if (step === 'steal') {
      body = `<p class="win__lead">Which advance should the Agent steal? A chosen advance is harder to get.</p>
        <ul class="choice-list" data-testid="spy-tech-list">
          <li><button type="button" class="choice" data-spy-steal="" data-testid="spy-tech-random"><span class="choice__name">Any advance</span><span class="choice__note">Safest</span></button></li>
          ${menu.techChoices.map((t) => `<li><button type="button" class="choice" data-spy-steal="${t.id}" data-testid="spy-tech-${t.id}"><span class="choice__name">${escAttr(t.name)}</span></button></li>`).join('')}
        </ul>`;
    } else {
      body = `<p class="win__lead">What should the Agent sabotage? A chosen target is harder to hit (Walls hardest).</p>
        <ul class="choice-list" data-testid="spy-target-list">
          <li><button type="button" class="choice" data-spy-target="" data-testid="spy-target-random"><span class="choice__name">Anything</span><span class="choice__note">Safest</span></button></li>
          ${menu.sabotageTargets.map((t) => `<li><button type="button" class="choice" data-spy-target="${t.id}" data-testid="spy-target-${t.id}"><span class="choice__name">${escAttr(t.name)}</span></button></li>`).join('')}
        </ul>`;
    }
    overlay.innerHTML = this.dsWindow({
      testid: 'spy-dialog',
      title: step === 'missions' ? 'Espionage' : step === 'steal' ? 'Steal Technology' : 'Industrial Sabotage',
      meta: escAttr(city.name),
      closeId: 'spy-dialog-x',
      body,
      foot: `${step === 'missions' ? '' : '<button type="button" class="btn btn--secondary" data-testid="spy-back">Back</button><span class="spacer"></span>'}<button type="button" class="btn btn--secondary" data-testid="spy-cancel">Keep moving</button>`,
    });
    this.screen = 'playing';
    // Keep moving (Civ II): the unit stays outside — back to where it stepped in from.
    const close = () => {
      this.hideOverlay();
      if (from && g.withdrawSpy(u.id, from)) {
        g.cameraX = u.x;
        g.cameraY = u.y;
      }
      this.updateHUD();
      this.focusPlayShell();
    };
    const run = (action: SpyActionId, opts: { techId?: string; target?: string } = {}) => {
      this.hideOverlay();
      sfxUiConfirm();
      g.doSpy(u, action, opts);
      const report = action === 'investigate' ? g.lastInvestigation : null;
      g.lastInvestigation = null;
      this.showToast(g.statusMessage);
      this.updateHUD();
      if (report) this.showInvestigation(report);
      else {
        this.maybeAutoAdvance();
        this.focusPlayShell();
      }
    };
    overlay.querySelector('[data-testid="spy-dialog-x"]')!.addEventListener('click', close);
    overlay.querySelector('[data-testid="spy-cancel"]')!.addEventListener('click', close);
    overlay.querySelector('[data-testid="spy-back"]')?.addEventListener('click', () => this.showSpyDialog(unitId, 'missions', from));
    overlay.querySelectorAll<HTMLElement>('[data-spy-mission]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.getAttribute('aria-disabled') === 'true') {
          this.showToast(b.dataset.reason || 'Not available.');
          return;
        }
        const id = b.dataset.spyMission as SpyActionId;
        if (id === 'steal_tech' && u.typeId === 'agent' && menu.techChoices.length > 1) return this.showSpyDialog(unitId, 'steal', from);
        if (id === 'sabotage' && u.typeId === 'agent' && menu.sabotageTargets.length > 1) return this.showSpyDialog(unitId, 'sabotage', from);
        if (id === 'plant_nuke') {
          this.showConfirmDialog(
            {
              testid: 'nuke-confirm',
              title: 'Plant Nuclear Device?',
              body: `<p>Detonate a nuclear device in <strong>${escAttr(city.name)}</strong>? Every unit within one tile dies, the city loses half its people, and the world condemns us. If the Agent is caught, every nation declares war.</p>`,
              confirm: 'Detonate',
              danger: true,
            },
            () => run('plant_nuke')
          );
          return;
        }
        run(id);
      })
    );
    overlay.querySelectorAll<HTMLElement>('[data-spy-steal]').forEach((b) =>
      b.addEventListener('click', () => run('steal_tech', b.dataset.spySteal ? { techId: b.dataset.spySteal } : {}))
    );
    overlay.querySelectorAll<HTMLElement>('[data-spy-target]').forEach((b) =>
      b.addEventListener('click', () => run('sabotage', b.dataset.spyTarget ? { target: b.dataset.spyTarget } : {}))
    );
  }

  /** Read-only report from Investigate City (Civ II shows the city screen). */
  showInvestigation(r: NonNullable<Game['lastInvestigation']>): void {
    const g = this.game;
    if (!g) return;
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (!overlay) return;
    overlay.classList.remove('hidden');
    const prod = r.production ? UNIT_TYPES.find((t) => t.id === r.production)?.name ?? BUILDINGS.find((b) => b.id === r.production)?.name ?? r.production : 'Nothing';
    const blds = r.buildings.map((b) => BUILDINGS.find((x) => x.id === b)?.name ?? b);
    overlay.innerHTML = this.dsWindow({
      testid: 'spy-report',
      title: `Report: ${escAttr(r.name)}`,
      meta: `size ${r.size}`,
      closeId: 'spy-report-x',
      body: `<p><strong>Building:</strong> ${escAttr(prod)} (${plural(r.shields, 'shield')} stored)</p>
          <p><strong>Improvements:</strong> ${blds.length ? escAttr(blds.join(', ')) : 'none'}</p>
          <p><strong>Units inside:</strong> ${r.units.length ? escAttr(r.units.join(', ')) : 'none'}</p>
          <p><strong>Treasury:</strong> ${r.gold} gold</p>`,
      foot: '<button type="button" class="btn btn--primary" data-testid="spy-report-ok">Close</button>',
    });
    const close = () => {
      this.hideOverlay();
      this.maybeAutoAdvance();
      this.focusPlayShell();
    };
    overlay.querySelector('[data-testid="spy-report-ok"]')!.addEventListener('click', close);
    overlay.querySelector('[data-testid="spy-report-x"]')!.addEventListener('click', close);
  }

  /** Envoy/Agent next to a lone foreign unit: bribe it (gold quote) or, for Agents, sabotage it. */
  showSpyUnitDialog(unitId: number, targetId: number): void {
    const g = this.game;
    if (!g) return;
    const u = g.units.find((x) => x.id === unitId);
    const t = g.units.find((x) => x.id === targetId);
    if (!u || !t) return;
    const info = g.unitMissionInfo(u, t);
    const tname = t.barbLeader ? 'Barbarian Leader' : g.getUnitType(t.typeId).name;
    const owner = CIVS[t.civId];
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (!overlay) return;
    overlay.classList.remove('hidden');
    const row = (id: string, label: string, ok: boolean, note: string, cost?: number) =>
      `<li><button type="button" class="choice" data-unit-mission="${id}" data-testid="spy-unit-${id}"${ok ? '' : ` aria-disabled="true" data-reason="${escAttr(note)}"`}>
        <span class="choice__name">${label}</span>${cost ? `<span class="choice__cost">${cost} gold</span>` : ''}<span class="choice__note">${escAttr(note)}</span></button></li>`;
    overlay.innerHTML = this.dsWindow({
      testid: 'spy-unit-dialog',
      title: 'Espionage',
      meta: `${escAttr(owner?.adjective ?? '')} ${escAttr(tname)}`,
      closeId: 'spy-unit-x',
      body: `<p class="win__lead">Our ${escAttr(g.getUnitType(u.typeId).name)} approaches a lone ${escAttr(owner?.adjective ?? '')} ${escAttr(tname)}. Treasury: ${g.playerCiv.gold} gold.</p>
          <ul class="choice-list">
            ${row('bribe', 'Bribe Unit', info.bribe.ok, info.bribe.ok ? 'The unit defects to us.' : info.bribe.reason, info.bribe.cost)}
            ${u.typeId === 'agent' ? row('sabotage', 'Sabotage Unit', info.sabotage.ok, info.sabotage.ok ? 'Halves its hit points.' : info.sabotage.reason) : ''}
          </ul>`,
      foot: '<button type="button" class="btn btn--secondary" data-testid="spy-unit-cancel">Cancel</button>',
    });
    const close = () => {
      this.hideOverlay();
      this.updateHUD();
      this.focusPlayShell();
    };
    overlay.querySelector('[data-testid="spy-unit-x"]')!.addEventListener('click', close);
    overlay.querySelector('[data-testid="spy-unit-cancel"]')!.addEventListener('click', close);
    overlay.querySelectorAll<HTMLElement>('[data-unit-mission]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.getAttribute('aria-disabled') === 'true') {
          this.showToast(b.dataset.reason || 'Not available.');
          return;
        }
        this.hideOverlay();
        sfxUiConfirm();
        if (b.dataset.unitMission === 'bribe') g.bribeUnit(u, t);
        else g.sabotageUnit(u, t);
        this.showToast(g.statusMessage);
        this.updateHUD();
        this.maybeAutoAdvance();
        this.focusPlayShell();
      })
    );
  }

  /**
   * Civ II caravan arrival: Establish Trade Route, Enter Marketplace, Help build Wonder
   * or Keep moving, each with what it yields.
   */
  showCaravanDialog(unitId: number): void {
    const g = this.game;
    if (!g) return;
    const u = g.units.find((x) => x.id === unitId && x.civId === g.config.playerCivId);
    if (!u) return;
    const co = g.caravanOptions(u);
    const city = co.city;
    if (!city || (!co.trade.ok && !co.market.ok && !co.wonder.ok)) return;
    const ut = g.getUnitType(u.typeId);
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (!overlay) return;
    overlay.classList.remove('hidden');
    const wName = co.wonder.wonderId ? BUILDINGS.find((b) => b.id === co.wonder.wonderId)?.name ?? 'wonder' : '';
    const row = (id: string, label: string, ok: boolean, gain: string, note: string) =>
      ok
        ? `<li><button type="button" class="choice" data-caravan="${id}" data-testid="caravan-${id}"><span class="choice__name">${label}</span><span class="choice__cost">${gain}</span><span class="choice__note">${escAttr(note)}</span></button></li>`
        : '';
    overlay.innerHTML = this.dsWindow({
      testid: 'caravan-dialog',
      title: `${escAttr(ut.name)} arrives`,
      meta: escAttr(city.name),
      closeId: 'caravan-x',
      body: `<p class="win__lead">Our ${escAttr(ut.name)} has reached ${escAttr(city.name)}.</p>
          <ul class="choice-list">
            ${row('trade', 'Establish Trade Route', co.trade.ok, `+${co.trade.bonus} gold`, 'Gold and science now, trade every turn')}
            ${row('market', 'Enter Marketplace', co.market.ok, `+${co.market.bonus} gold`, `Sell the ${co.market.commodity}${co.market.demanded ? ' (in demand)' : ''}`)}
            ${row('wonder', `Help build ${escAttr(wName)}`, co.wonder.ok, `+${plural(co.wonder.shields, 'shield')}`, 'The caravan joins the work')}
          </ul>`,
      foot: '<button type="button" class="btn btn--secondary" data-testid="caravan-keep">Keep moving</button>',
    });
    const close = () => {
      this.hideOverlay();
      this.updateHUD();
      this.focusPlayShell();
    };
    overlay.querySelector('[data-testid="caravan-x"]')!.addEventListener('click', close);
    overlay.querySelector('[data-testid="caravan-keep"]')!.addEventListener('click', close);
    overlay.querySelectorAll<HTMLElement>('[data-caravan]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hideOverlay();
        const what = b.dataset.caravan;
        if (what === 'trade') g.establishTradeRoute(u);
        else if (what === 'market') g.enterMarketplace(u);
        else g.helpWonder(u);
        sfxUiConfirm();
        this.showToast(g.statusMessage);
        this.updateHUD();
        this.maybeAutoAdvance();
        this.focusPlayShell();
      })
    );
  }

  /**
   * Nuclear strike confirmation (Civ II asks before every launch): what the blast does,
   * the diplomatic cost, and whether SDI Defense will shoot the missile down.
   */
  confirmNuke(u: import('../game/types').Unit, x: number, y: number): void {
    const g = this.game;
    if (!g) return;
    const city = g.cityAt(x, y);
    const target = city ? city.name : `(${x}, ${y})`;
    const guard = sdiGuard(g, u.civId, x, y);
    const victim = nukeVictim(g, x, y);
    const peace = victim !== null && victim !== BARBARIAN_CIV_ID && !g.playerCiv.atWar.includes(victim);
    this.showConfirmDialog(
      {
        testid: 'nuke-confirm',
        title: 'Launch nuclear strike?',
        body: `<p>Detonate a nuclear warhead on <strong>${escAttr(target)}</strong>?</p>
          <ul class="nuke-effects">
            <li>Every unit within one tile is destroyed, ours included.</li>
            <li>Cities in the blast lose half their people; fallout covers the land.</li>
            <li>Every nation condemns us${peace ? `, and this declares war on the ${escAttr(CIVS[victim!]?.name ?? 'target')}` : ''}.</li>
          </ul>
          ${guard ? `<p class="win__warn" data-testid="nuke-sdi-warning">SDI Defense in ${escAttr(guard.name)} will destroy the missile.</p>` : ''}`,
        confirm: 'Launch',
        danger: true,
      },
      () => {
        g.tryAirAction(u, x, y);
        this.showToast(g.statusMessage);
        this.maybeAutoAdvance();
      }
    );
  }

  /** Barbarian ransom demand (Civ II): pay to make the raiders withdraw, or refuse. */
  maybeShowRansom(onDone: () => void): boolean {
    const g = this.game;
    const pr = g?.pendingRansom;
    if (!g || !pr) return false;
    const city = g.cities.find((c) => c.id === pr.cityId);
    if (!city || city.civId !== g.config.playerCivId) {
      g.pendingRansom = null;
      return false;
    }
    g.cameraX = city.x;
    g.cameraY = city.y;
    this.showConfirmDialog(
      {
        testid: 'ransom-dialog',
        title: 'Barbarian ultimatum',
        body: `<p>Barbarians stand before undefended <strong>${escAttr(city.name)}</strong>. Their leader demands <strong>${pr.gold} gold</strong> to spare the city.</p><p class="win__lead">Treasury: ${g.playerCiv.gold} gold.</p>`,
        confirm: `Pay ${pr.gold} gold`,
        cancel: 'Refuse',
      },
      () => {
        this.showToast(g.barbarianRansom(pr.cityId, true));
        onDone();
      },
      () => {
        this.showToast(g.barbarianRansom(pr.cityId, false));
        onDone();
      }
    );
    return true;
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
      opts: {
        key?: string;
        testid?: string;
        title?: string;
        disabled?: boolean;
        /** Why it is disabled: renders aria-disabled so a tap explains instead of doing nothing. */
        reason?: string;
        cls?: string;
        style?: string;
        sub?: string;
        armedFor?: number;
      } = {}
    ) => {
      const tid = opts.testid ?? `btn-${action}`;
      // PLAY99: a disabled order is always aria-disabled with a reason (never the `disabled`
      // attribute, which swallows the tap): tapping it explains instead of doing nothing.
      const reason = opts.disabled ? opts.reason || (opts.title && opts.title !== label ? opts.title : 'Not available right now.') : '';
      const soft = !!opts.disabled;
      const title = escAttr(soft && reason !== opts.title ? `${opts.title ?? label} — ${reason}` : opts.title ?? label);
      // A modifier badge (Shift+P) shows the compact glyph (⇧P) so it stays in the corner, clear of
      // the icon (SHIFTP-BADGE-OVERLAP); the full name stays in the title and for screen readers.
      const MOD_GLYPH: Record<string, string> = { Shift: '⇧', Ctrl: '⌃', Alt: '⌥' };
      const mod = opts.key && /^(Shift|Ctrl|Alt)\+(.+)$/.exec(opts.key);
      const key = !opts.key
        ? ''
        : mod
          ? `<kbd class="act-key act-key--mod" title="${opts.key}"><span class="act-key-mod" aria-hidden="true">${MOD_GLYPH[mod[1]!] ?? mod[1]}</span><span class="sr-only">${mod[1]}+</span><span>${mod[2]}</span></kbd>`
          : `<kbd class="act-key">${opts.key === 'Space' ? 'Sp' : opts.key}</kbd>`;
      const dis = soft ? ` aria-disabled="true" data-reason="${escAttr(reason)}"` : '';
      const sub = opts.sub ? `<span class="act-sub">${escAttr(opts.sub)}</span>` : '';
      return `<button type="button" class="act-btn${opts.cls ? ` ${opts.cls}` : ''}${soft ? ' act-disabled' : ''}" data-action="${action}" data-testid="${tid}" title="${title}"${opts.armedFor != null ? ` data-armed-for="${opts.armedFor}"` : ''}${opts.key ? ` aria-keyshortcuts="${opts.key === 'Space' ? 'Space' : opts.key}"` : ''}${dis}>
        <span class="act-ico"${opts.style ? ` style="${opts.style}"` : ''}>${icon}</span><span class="act-text"><span class="act-label">${label}</span>${sub}</span>${key}</button>`;
    };
    // improvements.png: 64×32 iso overlays in improvements.json order (x = legacy 64-px offset) — scale a tile to 40×20
    const impFrames = this.assets.improvementMeta?.frames.length ?? 8;
    const impStyle = (x: number) =>
      `background-image:url(./assets/improvements.png);background-position:${-x * 0.625}px 0;background-size:${impFrames * 40}px 20px;`;
    let html = '';
    let summaryHtml = '';
    let sheetHtml = '';
    let hiddenSheetHtml = '';
    let moreHtml = '';
    const compact = this.isCompact();
    if (u && u.civId === pid) {
      const ut = UNIT_TYPES.find((t) => t.id === u.typeId)!;
      if (!ut.settler) this.improveMenuOpen = false;
      if (this.actionSheetUnit !== u.id) {
        this.actionSheet = null;
        this.actionSheetUnit = u.id;
      }
      const P: string[] = [];
      const S: string[] = [];
      const B: string[] = [];
      if (!ut.spy) this.spyMenuOpen = false;
      const cityHere = g.cityAt(u.x, u.y);
      const ownCityHere = cityHere && cityHere.civId === pid ? cityHere : null;
      const ord = u.orders as string;
      const idle =
        u.fortified || g.hasActiveGoto(u) || u.orders === 'sleep' || u.orders === 'sentry' || ord === 'explore' || ord === 'auto' || ord === 'work';
      const ship = u.embarkedOn !== null ? g.units.find((o) => o.id === u.embarkedOn) : undefined;
      const status = this.targetMode?.unitId === u.id
        ? this.targetMode.kind === 'paradrop'
          ? 'Pick drop zone'
          : this.targetMode.kind === 'unload'
            ? 'Pick landing tile'
            : this.targetMode.kind === 'airlift'
              ? 'Pick Airport city'
              : 'Pick airbase'
        : ship && this.targetMode?.kind === 'unload' && this.targetMode.cargoId === u.id
          ? 'Pick landing tile'
        : ship
          ? `Aboard ${g.getUnitType(ship.typeId).name}`
        : ord === 'explore'
          ? 'Exploring'
          : ord === 'auto'
            ? `Auto work${g.jobProgress(u) ? ` · ${g.jobProgress(u)!.label}` : ''}`
            : ord === 'work'
              ? g.jobProgress(u)?.label ?? 'Working'
        : u.fortified
          ? 'Fortified'
          : u.orders === 'sentry'
            ? 'Sentry'
            : u.orders === 'sleep'
              ? 'Skipped'
              : g.hasActiveGoto(u)
                ? `Goto · ${plural(u.gotoPath!.length, 'step')}`
                : u.movesLeft > 0
                  ? 'Awaiting orders'
                  : 'No moves left';
      const vet = u.veteran > 0 ? ` · ${VETERAN_LABELS[u.veteran]}` : '';
      summaryHtml = `<span class="act-sum-unit" style="${this.unitSpriteStyle(u.typeId, 36)}" aria-hidden="true"></span>
        <span class="act-sum-main"><strong data-testid="action-unit-name">${ut.name}</strong>
        <span class="act-sum-stats">${ut.attack}/${ut.defense}/${ut.moves} · MV <span data-testid="action-moves">${fmtMoves(u.movesLeft)}</span> · HP ${u.hp}/${u.maxHp}${vet}</span></span>
        ${status === 'Awaiting orders' ? '' : `<span class="act-sum-status">${status}</span>`}`;

      if (ut.settler) {
        // FOUND-CITY-MID-CLEAN (b223): no moves left, no city this turn (Civ II).
        const noMoves = u.movesLeft <= 0;
        const canFound = g.canFoundCity(u) && !noMoves;
        const tooClose = !cityHere && g.tooCloseToCity(u.x, u.y);
        const foundLabel = canFound ? 'Found City' : cityHere ? 'City Here' : tooClose ? 'Found City' : noMoves && g.canFoundCity(u) ? 'Found City' : 'Cannot Found';
        const foundTitle = canFound
          ? 'Found a city here'
          : noMoves && g.canFoundCity(u)
            ? 'No moves left this turn: found the city next turn.'
          : cityHere
            // b229: in a city Build City is not "Tile Occupied": say what to do instead.
            ? (ownCityHere && ut.popCost ? `${cityHere.name} is already here: use Join City (More, or J) to add ${plural(ut.popCost, 'citizen')}.` : `${cityHere.name} is already on this tile.`)
            : tooClose
              ? g.tooCloseReason(u.x, u.y)
              : 'Cannot found city on this tile';
        const FB = P;
        FB[FB.length] = btn('found', foundLabel, glyph('found'), {
          key: 'B',
          title: foundTitle,
          disabled: !canFound,
          cls: `act-primary-soft${canFound ? '' : ' btn-found-blocked'}`,
        });
      }
      if (ownCityHere) {
        P[P.length] = btn('view-city', 'Open City', glyph('city'), { cls: 'primary' });
      }
      if (idle) {
        const cancelGoto = g.hasActiveGoto(u) && !u.fortified && u.orders !== 'sleep' && u.orders !== 'sentry';
        P[P.length] = btn('wake', cancelGoto ? 'Cancel Goto' : 'Wake', glyph('wake'), { key: 'U' });
        // FORTIFY-TOOLTIP-TOGGLE: fortified units keep the shield as Unfortify (same toggle as F).
        if (u.fortified && ut.domain !== 'air' && !ut.settler && ut.role !== 'trade' && ut.role !== 'spy') {
          const FT = ut.role === 'military' || ut.role === 'naval' ? P : S;
          FT[FT.length] = btn('fortify', 'Unfortify', glyph('fortify'), { key: 'F', title: 'Unfortify' });
        }
      } else {
        const FT = ut.role === 'military' || ut.role === 'naval' ? P : S;
        S[S.length] = btn('wait', 'Wait', glyph('wait'), { key: 'W', title: 'Wait — handle the other units first; this one comes back later' });
        FT[FT.length] = btn('fortify', 'Fortify', glyph('fortify'), {
          key: 'F',
          title: 'Fortify',
          disabled: ut.domain === 'air',
          reason: ut.domain === 'air' ? 'Aircraft cannot fortify — rebase to a city instead.' : undefined,
        });
        P[P.length] = btn('skip', 'Skip', glyph('skip'), { key: 'Space', title: 'Skip remaining moves this turn', ...(ut.settler ? { cls: 'act-rank-lo' } : {}) });
        // SETTLER-SENTRY (b177-10): a Settler parked for later is put on Sentry from the main
        // bar (Skip only lasts a turn and re-prompts every turn).
        // SETTLER-SENTRY-390 (b178): on a 4-slot phone bar Sentry outranks Skip (Space still skips).
        (ut.settler ? P : S).push(btn('sentry', 'Sentry', glyph('sentry'), { key: 'S', title: 'Sentry — stand watch; wakes when an enemy comes within 2 tiles', ...(ut.settler ? { cls: 'act-rank-hi' } : {}) }));
      }
      if (ownCityHere && ut.domain === 'land' && u.embarkedOn === null && !(u as { awaitShip?: boolean }).awaitShip && this.isCoastal(u.x, u.y)) {
        S[S.length] = btn('await-ship', 'Wait for ship', glyph('sentry'), {
          testid: 'btn-await-ship',
          title: 'Sentry here and board the first transport with room that reaches this port',
        });
      }
      P[P.length] = btn('goto', this.gotoMode ? 'Cancel' : 'Goto', glyph('goto'), {
        key: 'G',
        cls: this.gotoMode ? 'active' : '',
        title: 'Goto — pick a destination on the map',
      });

      // ——— Unit-specific orders ———
      // Join City (settlers in an own city)
      // SETTLER-JOIN-CITY-NO-CONFIRM: Civ II keeps Join City in the Orders menu, away from
      // Goto, so it lives in More here; a tap asks once more (the J key acts at once, as in Civ II).
      if (ut.popCost && ownCityHere) {
        const room = u.movesLeft > 0;
        const armed = this.joinArmedId === u.id && room;
        S[S.length] = btn('join', armed ? this.joinArmLabel() : 'Join City', glyph('join'), {
          key: 'J',
          title: `Add ${ut.popCost} population to ${ownCityHere.name}`,
          disabled: !room,
          reason: room ? undefined : 'No moves left this turn.',
          cls: armed ? 'act-primary-soft armed' : 'act-primary-soft',
          armedFor: armed ? u.id : undefined,
        });
      }
      // Pillage (land military; PLAY99: every unit keeps the slot, disabled with the reason)
      {
        const pi = g.pillageInfo(u);
        const what = pi.target ? { farmland: 'Farmland', irrigation: 'Irrigation', mine: 'Mine', fortress: 'Fortress', rail: 'Railroad', road: 'Road' }[pi.target] ?? pi.target : '';
        // PILLAGE-OWN-LAND (b217): on our own land it stays in More, marked, and asks first.
        const own = pi.ok && g.tileOwner(u.x, u.y) === u.civId;
        const PB = pi.ok && !own ? P : S;
        PB[PB.length] = btn('pillage', 'Pillage', glyph('pillage'), {
          key: 'Shift+P',
          sub: pi.ok ? (own ? `${what} · our land` : what) : undefined,
          title: pi.ok ? (own ? `Pillage our own ${what.toLowerCase()} here (asks first; ends turn)` : `Pillage the ${what.toLowerCase()} here (ends turn)`) : 'Pillage',
          disabled: !pi.ok,
          reason: pi.reason || 'Nothing to pillage.',
        });
      }
      // Airlift (land unit in an Airport city; Civ II 'l')
      if (ut.domain === 'land' && ownCityHere?.buildings.includes('airport')) {
        const al = g.airliftInfo(u);
        const active = this.targetMode?.kind === 'airlift' && this.targetMode.unitId === u.id;
        S[S.length] = btn('airlift', active ? 'Cancel' : 'Airlift', glyph('rebase'), {
          key: 'L',
          title: 'Airlift to another Airport city (one per Airport per turn)',
          disabled: !al.ok,
          reason: al.reason,
          cls: active ? 'active' : '',
        });
      }
      // Go home (outside a city: Goto the home city; Civ II 'h'). PLAY86: a fixed More slot,
      // disabled with the reason where it does not apply.
      {
        const noHome = this.goHomeBlock(u);
        S[S.length] = btn('gohome', 'Go Home', glyph('home'), { title: 'Go to this unit\'s home city (H)', disabled: !!noHome, reason: noHome || undefined });
      }
      // Rehome (in an own city that is not this unit's home)
      if (ownCityHere && u.homeCityId !== ownCityHere.id && !ut.settler) {
        const home = g.cities.find((c) => c.id === u.homeCityId);
        S[S.length] = btn('rehome', 'Rehome', glyph('home'), {
          key: 'H',
          sub: ownCityHere.name,
          title: `Make ${ownCityHere.name} this unit's home city${home ? ` (now ${home.name})` : ' (now free)'}`,
        });
      }
      // Paradrop (paratroopers in an own city)
      if (ut.paradropRange) {
        const inCity = !!ownCityHere;
        const full = u.movesLeft + 1e-6 >= g.unitMoveAllowance(u);
        const active = this.targetMode?.kind === 'paradrop' && this.targetMode.unitId === u.id;
        const onBase = inCity || tileAt(g.map, u.x, u.y)?.improvement === 'airbase';
        P[P.length] = btn('paradrop', active ? 'Cancel Drop' : 'Paradrop', glyph('paradrop'), {
          key: 'P',
          sub: `range ${ut.paradropRange}`,
          title: 'Paradrop onto explored land within range',
          disabled: !onBase || !full,
          reason: !onBase ? 'Paradrop from one of your cities or an airbase.' : 'Paradrop needs full moves.',
          cls: active ? 'active' : '',
        });
      }
      // Air rebase (fly to an own city / carrier in range)
      if (ut.domain === 'air') {
        const active = this.targetMode?.kind === 'rebase' && this.targetMode.unitId === u.id;
        const targets = this.rebaseTargets(u);
        P[P.length] = btn('rebase', active ? 'Cancel' : 'Rebase', glyph('rebase'), {
          key: 'B',
          sub: `fuel ${u.fuel}/${u.maxFuel}`,
          title: 'Rebase to an own city or carrier in range',
          disabled: !targets.length,
          reason: u.movesLeft <= 0 ? 'No moves left this turn.' : 'No city or carrier in range.',
          cls: active ? 'active' : '',
        });
      }
      if (ut.settler) {
        const techs = coerceArrayProp<string>(civ, 'techs');
        const tile = tileAt(g.map, u.x, u.y);
        const tf = g.terraformOptions(u);
        const canRail = techs.includes('railroad');
        const canFarm = techs.includes('refrigeration');
        // Civ II: irrigation and mines need no advance; show Civ II job turns.
        const canIrrig = true;
        const canMine = true;
        const jt = (k: string) => {
          const n = (tf.turns as Record<string, number | undefined>)[k];
          return n ? ` · ${plural(n, 'turn')}` : '';
        };
        // Labels already carry "+1 shield · 3 turns"; strip for short button text only.
        const stripTurns = (s: string) => s.replace(/ · \d+\s*t(?:urns?)?$/, '');
        const canFort = techs.includes('construction') || techs.includes('masonry');
        const irrLabel = tf.irrigate?.startsWith('→') ? `Irrig ${stripTurns(tf.irrigate)}` : 'Irrigate';
        const mineLabel = tf.mine?.startsWith('→') ? `Mine ${stripTurns(tf.mine)}` : 'Mine';
        const autoWork = typeof (g as unknown as { setAutoWork?: unknown }).setAutoWork === 'function';
        const gridInner = `${autoWork ? btn('auto', 'Auto work', glyph('auto'), { key: 'K', cls: 'imp-icon-btn imp-auto', title: 'Automate: this unit improves terrain on its own' }) : ''}
          ${btn('irrigate', irrLabel, '', { key: 'I', cls: 'imp-icon-btn', style: impStyle(0), disabled: !canIrrig || !tf.irrigate, title: !canIrrig ? 'Irrigate — needs Pottery' : tf.irrigate ? `Irrigate (${tf.irrigate})` : 'Cannot irrigate this terrain' })}
          ${btn('mine', mineLabel, '', { key: 'M', cls: 'imp-icon-btn', style: impStyle(64), disabled: !canMine || !tf.mine, title: !canMine ? 'Mine — needs Bronze Working' : tf.mine ? `Mine (${tf.mine})` : 'Cannot mine this terrain' })}
          ${btn('road', 'Road', '', { key: 'R', cls: 'imp-icon-btn', style: impStyle(192), title: `Road${jt('road')}` })}
          ${btn('rail', 'Rail', '', { key: tile?.road ? 'R' : '', cls: 'imp-icon-btn', style: impStyle(256), disabled: !canRail, title: canRail ? `Railroad${jt('rail')} (R on a road)` : 'Needs Railroad tech' })}
          ${btn('fortress', 'Fort', '', { key: 'F', cls: 'imp-icon-btn', style: impStyle(128), disabled: !canFort, title: canFort ? `Fortress${jt('fortress')}` : 'Fortress — needs Masonry/Construction' })}
          ${btn('farmland', 'Farm', '', { key: tile?.improvement === 'irrigation' ? 'I' : '', cls: 'imp-icon-btn', style: impStyle(320), disabled: !canFarm, title: canFarm ? `Farmland${jt('farmland')} (I on irrigation)` : 'Needs Refrigeration' })}
          ${btn('airbase', 'Airbase', '', { key: 'E', cls: 'imp-icon-btn', style: impStyle(128), disabled: !techs.includes('radio'), title: techs.includes('radio') ? 'Airbase: aircraft refuel here' : 'Airbase — needs Radio' })}
          ${btn('clean', 'Clean', '', { key: 'P', cls: 'imp-icon-btn', style: impStyle(384), disabled: !tile?.pollution && !tile?.fallout, title: tile?.pollution || tile?.fallout ? `Clean ${tile?.pollution ? 'pollution' : 'fallout'}${jt('clean')}` : 'No pollution here' })}`;
        if (compact) {
          B[B.length] = gridInner;
        } else {
          P[P.length] = btn('improve-toggle', `Build${glyph(this.improveMenuOpen ? 'chevup' : 'chevdown', 'glyph act-chev')}`, glyph('build'), {
            testid: 'btn-improve-toggle',
            cls: 'act-improve-toggle',
            title: 'Terrain improvements',
          });
          P[P.length] = `<div class="improve-grid${this.improveMenuOpen ? '' : ' hidden'}" data-testid="improve-grid">${gridInner}</div>`;
        }
        // CLEAN-AS-TRANSFORM (b213): on a polluted tile Clean is a direct order on the bar (and
        // so in Menu > Orders), ahead of Transform, instead of hiding in the Build grid where
        // the first press went to Transform, the only terrain order in view.
        if (tile?.pollution || tile?.fallout) {
          P.unshift(btn('clean', tile.pollution ? 'Clean pollution' : 'Clean fallout', glyph('build'), {
            key: 'P',
            testid: 'btn-clean-direct',
            sub: jt('clean').replace(/^ · /, '') || undefined,
            // ZERO-MOVES-ORDER (b222): with no moves left the order is taken and starts next turn.
            title: `Clean ${tile.pollution ? 'pollution' : 'fallout'}${jt('clean')}${u.movesLeft <= 0 && u.activity !== 'clean' ? ' — starts next turn (no moves left)' : ''}`,
            cls: 'act-primary-soft',
          }));
        }
        if (ut.engineer) {
          const fullMoves = u.movesLeft > 0;
          const tName = (tf.transform ?? '').replace(/ · \d+\s*t(?:urns?)?$/, '');
          const TB = compact ? B : P;
          TB[TB.length] = btn('transform', tf.transform ? `Transform` : 'Transform', glyph('transform'), {
            key: 'O',
            sub: tName ? `${capitalizeTerrain(tile?.terrain ?? '')} ${tName}` : undefined,
            title: tf.transform ? `Transform ${capitalizeTerrain(tile?.terrain ?? '')} ${tf.transform}` : 'Transform terrain',
            disabled: !tf.transform || !fullMoves,
            reason: !tf.transform ? `${capitalizeTerrain(tile?.terrain ?? 'This terrain')} cannot be transformed.` : 'No moves left this turn.',
          });
        }
      }
      if (ut.spy) {
        // Missions open as a dialog once the unit stands in a foreign city (Civ II pop-up).
        const inForeign = !!cityHere && cityHere.civId !== pid;
        P[P.length] = btn('spy-menu', 'Missions…', glyph('spy'), {
          title: inForeign ? `Espionage missions in ${cityHere!.name}` : 'Espionage missions',
          disabled: !inForeign,
          reason: 'Move into a foreign city (or next to a lone foreign unit) to choose a mission.',
        });
      }
      if (ut.caravan) {
        const co = g.caravanOptions(u);
        if (co.wonder.ok) {
          const wName = BUILDINGS.find((b) => b.id === co.wonder.wonderId)?.name ?? 'wonder';
          P[P.length] = btn('helpwonder', 'Help Wonder', glyph('build'), {
            testid: 'btn-help-wonder',
            sub: `+${plural(co.wonder.shields, 'shield')}`,
            title: `Add ${plural(co.wonder.shields, 'shield')} to ${wName} in ${co.city?.name ?? 'this city'}`,
            cls: 'act-primary-soft',
          });
        }
        P[P.length] = btn('trade', co.trade.ok ? 'Open Route' : 'Trade Route', glyph('trade'), {
          sub: co.trade.ok ? `+${co.trade.bonus} gold` : commodityName(u.commodity),
          title: co.trade.ok
            ? `Open a trade route to ${co.city?.name} carrying ${commodityName(u.commodity)} (delivery bonus ${co.trade.bonus} gold)`
            : `Carrying ${commodityName(u.commodity)}. Pick a destination city; the caravan travels there and opens the route`,
        });
        if (co.market.ok) {
          P[P.length] = btn('market', 'Enter Marketplace', glyph('trade'), {
            testid: 'btn-enter-market',
            sub: `+${co.market.bonus} gold`,
            title: `Sell the ${commodityName(co.market.commodity)}${co.market.demanded ? ' (in demand here)' : ''} in ${co.city?.name} for ${co.market.bonus} gold and beakers, without opening a route`,
          });
        }
      }
      // Ships: cargo (land units / air wing) — tap one to command it; Unload picks a landing tile.
      if (Array.isArray(u.cargo) && u.cargo.length) {
        const land = g.landCargo(u);
        if (land.length) {
          const active = this.targetMode?.kind === 'unload' && this.targetMode.unitId === u.id && this.targetMode.cargoId == null;
          P[P.length] = btn('unload', active ? 'Cancel' : 'Unload all', glyph('unload'), {
            testid: 'btn-disembark',
            sub: `${land.length} aboard`,
            title: 'Unload all cargo — then tap the landing tile (or just tap land next to the ship)',
            cls: active ? 'active' : '',
          });
        }
        const aboard = [...land, ...g.airCargo(u)].slice(0, 8);
        for (const c of aboard) {
          const cut = g.getUnitType(c.typeId);
          P[P.length] = `<button type="button" class="act-btn act-cargo" data-action="cargo-pick" data-cargo="${c.id}" data-testid="btn-cargo-unit" title="${escAttr(`${cut.name} — ${cut.domain === 'air' ? 'launch' : 'command'} (${fmtMoves(c.movesLeft)} MV)`)}">
            <span class="act-ico"><span class="act-cargo-sprite" style="${this.unitSpriteStyle(c.typeId, 26)}"></span></span><span class="act-text"><span class="act-label">${escAttr(cut.name)}</span><span class="act-sub">${cut.domain === 'air' ? `Launch · fuel ${c.fuel}` : c.movesLeft > 0 ? 'Land' : 'Done'}</span></span></button>`;
        }
      }
      // A unit aboard a ship: land it on a chosen tile, or return to the ship.
      if (ship) {
        if (ut.domain === 'land') {
          const active = this.targetMode?.kind === 'unload' && this.targetMode.cargoId === u.id;
          P[P.length] = btn('unload', active ? 'Cancel' : 'Land', glyph('unload'), {
            testid: 'btn-land-unit',
            title: 'Land this unit — then tap the landing tile',
            disabled: u.movesLeft <= 0,
            reason: 'No moves left this turn.',
            cls: active ? 'active' : '',
          });
        }
        P[P.length] = btn('to-ship', 'Ship', glyph('next'), { testid: 'btn-to-ship', title: `Select the ${g.getUnitType(ship.typeId).name}` });
      }
      // Explore (auto-explore) for land units that are not settlers
      if (typeof (g as unknown as { setExplore?: unknown }).setExplore === 'function') {
        const noExplore = this.exploreBlock(u);
        const EB = ut.role === 'civilian' && !noExplore ? P : S;
        EB[EB.length] = btn('explore', 'Explore', glyph('explore'), { key: 'X', title: 'Explore automatically', disabled: !!noExplore, reason: noExplore || undefined });
      }
      // PLAY83: Move all is also a More order whenever the unit shares its tile with others.
      const stackN = u.embarkedOn === null && ut.domain !== 'air' ? this.stackMovers(u.x, u.y).length : 0;
      {
        // Phones hide the sub line: the count rides on the label there (MOVE-ALL-MOBILE-NO-COUNT).
        const moveAllLabel = compact && stackN >= 2 ? `Move all <span class="act-count">×${stackN}</span>` : 'Move all';
        S[S.length] = btn('move-all', moveAllLabel, glyph('goto'), {
          testid: 'btn-move-all',
          disabled: stackN < 2,
          reason: stackN < 2 ? (ut.domain === 'air' ? 'Aircraft move one at a time.' : u.embarkedOn !== null ? 'Aboard a ship.' : 'No other units on this tile.') : undefined,
          sub: stackN >= 2 ? `${stackN} units` : undefined,
          title: `Send all ${stackN} units on this tile to one destination (Goto for the whole stack)`,
        });
      }
      S[S.length] = btn('disband', this.disbandArmedId === u.id ? this.disbandArmLabel() : 'Disband', glyph('disband'), {
        cls: `act-danger${this.disbandArmedId === u.id ? ' armed' : ''}`,
        title: 'Disband this unit (Shift+D)',
      });
      if (this.disbandArmedId === u.id) S[S.length - 1] = S[S.length - 1].replace(/^(\s*<[a-z]+)/, `$1 data-armed-for="${u.id}"`);
      {
        // One tile row on every layout (DIRECTION §6.1–6.2): the best orders as tiles, the
        // rest behind More. Desktop keeps its Build ▾ grid; phones use the Build sheet.
        const slots = this.actionSlots();
        const buildBtn = B.length
          ? btn('sheet-build', `Build${glyph(this.actionSheet === 'build' ? 'chevdown' : 'chevron', 'glyph act-chev')}`, glyph('build'), {
              testid: 'btn-sheet-build',
              cls: `act-sheet-toggle${this.actionSheet === 'build' ? ' active' : ''}`,
              title: 'Terrain work',
            })
          : '';
        // Inline menus (spy ops, the desktop improve grid) never sit in the row: they open as a sheet.
        const inline = P.filter((h) => h.startsWith('<div'));
        const buttons = P.filter((h) => !h.startsWith('<div'));
        const room = Math.max(1, slots - (buildBtn ? 1 : 0));
        const ranked = buttons
          .map((h, i) => ({ h, i, r: this.actionRank(h) }))
          .sort((a, b) => a.r - b.r || a.i - b.i);
        const keep = new Set(ranked.slice(0, room).map((o) => o.i));
        const shown = buttons.filter((_, i) => keep.has(i));
        const overflow = buttons.filter((_, i) => !keep.has(i));
        // STACK-PANEL-SHIFT (b182): Open City, which appears once the unit stands in its city
        // (with the "units here" list), goes last so the unit's own orders never slide right
        // under the pointer (a Fortify click used to land on Open City).
        {
          const vc = shown.findIndex((h) => /data-action="view-city"/.test(h));
          if (vc >= 0) shown.push(...shown.splice(vc, 1));
        }
        if (buildBtn) shown.splice(Math.min(shown.length, 2), 0, buildBtn);
        html += shown.join('');
        // PLAY86 (MORE-MENU-LAYOUT-SHIFT): core orders keep fixed slots at the top of More
        // (in or out of a city); one shown on the bar is mirrored so nothing slides up.
        const actOf = (h: string) => /data-action="([^"]+)"/.exec(h)?.[1] ?? '';
        const pool = [...overflow, ...S];
        const core = App.MORE_SLOTS.flatMap((a) => {
          const h = pool.find((x) => actOf(x) === a);
          if (h) return [h];
          const bar = shown.find((x) => actOf(x) === a);
          return bar ? [bar.replace(/data-testid="([^"]+)"/, 'data-testid="$1-more"')] : [];
        });
        const more = [...core, ...pool.filter((h) => !App.MORE_SLOTS.includes(actOf(h)))];
        if (more.length) {
          moreHtml = btn('sheet-more', 'More', glyph('more'), {
            testid: 'btn-sheet-more',
            cls: `act-sheet-toggle act-more-btn${this.actionSheet === 'more' ? ' active' : ''}`,
            title: 'More orders',
            sub: overflow.length ? `+${overflow.length}` : undefined,
          });
        }
        const improve = inline.find((h) => h.includes('data-testid="improve-grid"'));
        const spyInline = inline.filter((h) => h !== improve);
        if (spyInline.length && this.spyMenuOpen) {
          sheetHtml = `<div class="act-sheet" data-testid="action-sheet-spy"><div class="act-sheet-title">Espionage</div><div class="act-sheet-grid">${spyInline.join('')}</div></div>`;
        }
        if (improve && this.improveMenuOpen) sheetHtml = `<div class="act-sheet act-sheet-improve"><div class="act-sheet-title">Terrain work</div>${improve}</div>`;
        if (this.actionSheet === 'build' && B.length) sheetHtml = `<div class="act-sheet" data-testid="action-sheet-build"><div class="act-sheet-title">Terrain work</div><div class="act-sheet-grid">${B.join('')}</div></div>`;
        // MOVE-ALL-NEXT-TO-DISBAND (b177-5): Disband never sits beside Move all: it closes the
        // sheet, after a divider, styled as danger.
        const isDisband = (h: string) => /data-action="disband"/.test(h);
        const moreSafe = more.filter((h) => !isDisband(h));
        const moreDanger = more.filter(isDisband);
        const moreGrid = `${moreSafe.join('')}${moreDanger.length && moreSafe.length ? '<div class="act-sheet-divider" role="separator" data-testid="act-sheet-divider"></div>' : ''}${moreDanger.join('')}`;
        if (this.actionSheet === 'more' && more.length) sheetHtml = `<div class="act-sheet" data-testid="action-sheet-more"><div class="act-sheet-title">More orders</div><div class="act-sheet-grid">${moreGrid}</div><p class="act-sheet-why hidden" data-testid="act-sheet-why" role="status" aria-live="polite"></p></div>`;
        // Closed, the More orders still live in the DOM (hidden): the ☰ Orders menu lists them.
        else if (more.length) hiddenSheetHtml = `<div class="act-sheet" data-testid="action-sheet-more" hidden><div class="act-sheet-title">More orders</div><div class="act-sheet-grid">${more.join('')}</div></div>`;
      }
    } else {
      const selCity = g.selectedCity();
      if (selCity && selCity.civId === pid) {
        summaryHtml = `<span class="act-sum-main"><strong>${selCity.name}</strong><span class="act-sum-stats">Size ${selCity.size} · ${
          selCity.production
            ? (UNIT_TYPES.find((t) => t.id === selCity.production)?.name ??
              BUILDINGS.find((b) => b.id === selCity.production)?.name ??
              selCity.production) + this.boughtSuffix(selCity)
            : 'Idle'
        }</span></span>`;
        html += btn('view-city', 'Open City', glyph('city'), { cls: 'primary' });
      } else {
        const n = this.playerMovableUnits().length;
        summaryHtml = `<span class="act-sum-main"><strong>${n ? `${n} unit${n === 1 ? '' : 's'} need orders` : 'All units have orders'}</strong><span class="act-sum-stats">${
          n ? 'Tap Next to select one' : 'End the turn when ready'
        }</span></span>`;
      }
    }
    wrap.innerHTML = html;
    wrap.style.setProperty('--act-slots', String(this.actionSlots()));
    // STACK-PANEL-SHIFT (b182): a unit's orders sit in fixed slots, so a button that appears
    // (Open City on entering the city) takes an empty slot instead of resizing the others.
    wrap.classList.toggle('act-fixed-slots', !!g.selectedUnit());
    const moreSlot = this.root.querySelector('[data-testid="action-more-slot"]') as HTMLElement | null;
    if (moreSlot) {
      moreSlot.innerHTML = moreHtml;
      moreSlot.classList.toggle('hidden', !moreHtml);
    }
    if (summary) summary.innerHTML = summaryHtml;
    const sheetHost = this.root.querySelector('[data-testid="action-sheet-host"]') as HTMLElement | null;
    if (sheetHost) {
      sheetHost.innerHTML = sheetHtml + hiddenSheetHtml;
      sheetHost.classList.toggle('hidden', !sheetHtml);
      this.root.querySelector('#game')?.classList.toggle('act-sheet-open', !!sheetHtml);
      // MORE-SHEET-OFFSCREEN (b178): on a short phone (390x844 at 200% = 195x422) the sheet
      // above the card ran off the top of the screen; slide it down over the card instead,
      // and let it scroll if it is taller than the screen.
      sheetHost.style.bottom = '';
      sheetHost.style.maxHeight = '';
      sheetHost.style.overflowY = '';
      if (sheetHtml) {
        const top = sheetHost.getBoundingClientRect().top;
        if (top < 4) {
          const h = sheetHost.offsetHeight;
          const vh = typeof innerHeight === 'number' ? innerHeight : 844;
          sheetHost.style.bottom = `calc(100% + 10px - ${Math.ceil(4 - top)}px)`;
          if (h > vh - 8) {
            sheetHost.style.maxHeight = `${vh - 8}px`;
            sheetHost.style.overflowY = 'auto';
          }
        }
      }
    }
    this.root.querySelector('#game')?.classList.toggle('goto-mode', this.gotoMode);
    // Phone: the disc rides on the panel's top edge; measure now (not a frame late).
    const shell = this.root.querySelector('#game') as HTMLElement | null;
    const card = this.root.querySelector('[data-testid="hud-unit-card"]') as HTMLElement | null;
    if (shell && card) shell.style.setProperty('--panel-h', `${card.offsetParent ? card.offsetHeight : 0}px`);
  }

  /**
   * Phone bar: how many primary buttons fit beside More and Next/End.
   * 3 on narrow portrait phones, 4 when there is room (landscape, tablets).
   */
  actionSlots(): number {
    const w = typeof innerWidth === 'number' ? innerWidth : 390;
    const h = typeof innerHeight === 'number' ? innerHeight : 844;
    // Landscape phone: a 2×3 grid in the left rail. The rail layout needs ≥ 460px (hud.css);
    // narrower short screens (e.g. a zoomed portrait phone) use the portrait bar.
    if (h <= 500 && w >= 460) return 5;
    if (w < 330) return 3;
    return w < 700 ? 4 : 5;
  }

  /** PLAY99: a disabled order tapped in an open sheet also says why right there (next to the finger). */
  showSheetReason(btn: HTMLElement): void {
    const why = btn.closest('.act-sheet')?.querySelector('[data-testid="act-sheet-why"]') as HTMLElement | null;
    if (!why) return;
    const label = btn.querySelector('.act-label')?.textContent?.trim();
    why.textContent = `${label ? `${label}: ` : ''}${btn.dataset.reason || 'Not available.'}`;
    why.classList.remove('hidden');
  }

  /** PLAY99: why Go Home cannot run for `u` now ('' = it can). Menu and H key share it. */
  goHomeBlock(u: import('../game/types').Unit): string {
    const g = this.game;
    if (!g) return 'Not available right now.';
    const ut = g.getUnitType(u.typeId);
    if (ut.domain === 'air') return 'Aircraft: use Rebase.';
    if (u.embarkedOn !== null) return 'Aboard a ship: land first.';
    const home = g.cities.find((c) => c.id === u.homeCityId && c.civId === u.civId);
    if (!home) return 'No home city.';
    if (home.x === u.x && home.y === u.y) return 'Already in its home city.';
    const here = g.cityAt(u.x, u.y);
    if (here && here.civId === u.civId) return 'Already in a city.';
    if (u.movesLeft <= 0) return 'No moves left.';
    return '';
  }

  /** PLAY99: why Explore cannot run for `u` now ('' = it can). */
  exploreBlock(u: import('../game/types').Unit): string {
    const g = this.game;
    if (!g) return 'Not available right now.';
    const ut = g.getUnitType(u.typeId);
    if (ut.domain === 'air') return 'Aircraft cannot explore.';
    if (ut.settler) return 'Settlers and workers do not explore.';
    if (u.movesLeft <= 0) return 'No moves left.';
    return '';
  }

  /** PLAY86: fixed slot order of the core orders in the unit's More sheet. */
  static readonly MORE_SLOTS: readonly string[] = ['pillage', 'gohome', 'explore', 'move-all', 'disband'];

  /** Priority of a bar button (lower = keep in the bar; the rest go to More). */
  actionRank(html: string): number {
    const m = /data-action="([^"]+)"/.exec(html);
    const a = m ? m[1]! : '';
    if (a === 'found') return 0;
    if (/aria-disabled="true"|\sdisabled[\s>]/.test(html.split('>')[0]!)) return 20;
    const open = html.split('>')[0]!;
    if (/act-rank-hi/.test(open)) return 2;
    if (/act-rank-lo/.test(open)) return 7.5;
    const R: Record<string, number> = {
      found: 0,
      'spy-menu': 1,
      helpwonder: 1,
      unload: 1,
      paradrop: 1,
      rebase: 1,
      skip: 2,
      wake: 2,
      join: 3,
      fortify: 3,
      trade: 3,
      explore: 4,
      'view-city': 4,
      pillage: 5,
      upgrade: 6,
      'to-ship': 6,
      goto: 7,
      transform: 7,
      // CLEAN-AS-TRANSFORM (b213): a direct Clean on a polluted tile is the job at hand.
      clean: 1,
      'cargo-pick': 3,
    };
    return R[a] ?? 8;
  }

  /** Every unit type id (tests / debug). */
  allUnitTypeIds(): string[] {
    return UNIT_TYPES.map((t) => t.id);
  }

  /** Unit sheet URL with team pixels in `civId`'s colour (defaults to the player's civ). */
  unitSheetURL(civId?: number): string {
    const id = civId ?? this.game?.config.playerCivId ?? 0;
    const color = CIVS[id]?.color ?? '#3b67d1';
    return tintedSheetURL(this.assets.units, this.assets.unitMeta.teamKeys, color, './assets/units.png');
  }

  /**
   * CSS background for a unit sprite in a `size`-px square. Frames are padded (48×48 with the
   * figure in the lower ~40 px), so the chip shows the central 40×40 crop.
   */
  unitSpriteStyle(typeId: string, size = 32, civId?: number): string {
    const m = this.assets.unitMeta;
    const idx = unitFrameIndex(typeId, m);
    const col = idx % m.cols;
    const row = Math.floor(idx / m.cols);
    const crop = Math.round(m.frameW * (40 / 48));
    const ox = (m.frameW - crop) / 2;
    const oy = m.frameH - crop - 2;
    const k = size / crop;
    const rows = Math.max(1, Math.ceil(m.types.length / m.cols));
    return `width:${size}px;height:${size}px;background-image:url(${this.unitSheetURL(civId)});background-repeat:no-repeat;background-position:-${(col * m.frameW + ox) * k}px -${(row * m.frameH + oy) * k}px;background-size:${m.cols * m.frameW * k}px ${rows * m.frameH * k}px;image-rendering:${k * (window.devicePixelRatio || 1) >= 1 ? 'pixelated' : 'auto'}`;
  }

  /**
   * CSS for a building / wonder icon at `size` px (buildings.png grid or wonders.png strip).
   * Uses !important so legacy .wonder-art / .prod-bld-icon sizing rules can't squash the sheet.
   */
  buildingIconStyle(id: string, size = 24): string {
    const b = BUILDINGS.find((x) => x.id === id);
    // nearest-neighbour when upscaling; smooth when the icon is drawn below its native size
    const render = (size / 32) * (window.devicePixelRatio || 1) >= 1 ? 'pixelated' : 'auto';
    const base = `width:${size}px !important;height:${size}px !important;background-repeat:no-repeat !important;image-rendering:${render} !important;`;
    if (b?.wonder) {
      const n = Math.max(1, (this.assets.wonders?.naturalWidth || 832) / 32);
      const k = size / 32;
      return `${base}background-image:url(./assets/wonders.png) !important;background-position:-${wonderFrameSx(id) * k}px 0 !important;background-size:${n * size}px ${size}px !important;`;
    }
    const m = this.assets.buildingMeta;
    const i = m ? m.icons.indexOf(artId(id, (x) => m.icons.includes(x))) : -1;
    if (!m || i < 0) return base;
    const k = size / m.size;
    const rows = Math.ceil(m.icons.length / m.cols);
    return `${base}background:url(./assets/buildings.png) -${(i % m.cols) * m.size * k}px -${Math.floor(i / m.cols) * m.size * k}px / ${m.cols * m.size * k}px ${rows * m.size * k}px no-repeat !important;border-color:transparent !important;box-shadow:none !important;`;
  }

  /** Special-resource icon (specials.png strip) at `size` px. */
  specialIconStyle(id: string, size = 20): string {
    const m = this.assets.specialMeta;
    const i = m ? m.icons.indexOf(id) : -1;
    if (!m || i < 0) return `width:${size}px;height:${size}px`;
    const k = size / m.size;
    return `display:inline-block;width:${size}px;height:${size}px;background:url(./assets/specials.png) -${i * m.size * k}px 0 / ${m.icons.length * m.size * k}px ${size}px no-repeat;image-rendering:pixelated;vertical-align:middle`;
  }

  /** Pedia list / detail icon for an entry (units, buildings, wonders, resources); '' when none. */
  pediaIconHtml(e: { id: string; category: string }, size: number): string {
    if (e.category === 'units') return `<span class="pedia-ico" style="display:inline-block;flex-shrink:0;vertical-align:middle;${this.unitSpriteStyle(e.id, size)}"></span>`;
    // integer scales of the native art: 32-px buildings → 32 / 64, 20-px specials → 20 / 40
    const big = size >= 64;
    if (e.category === 'buildings' || e.category === 'wonders')
      return `<span class="pedia-ico" style="display:inline-block;flex-shrink:0;vertical-align:middle;${this.buildingIconStyle(e.id, big ? 64 : 32)}"></span>`;
    if (e.category === 'resources') return `<span class="pedia-ico" style="flex-shrink:0;${this.specialIconStyle(e.id.replace(/^res_/, ''), big ? 60 : 20)}"></span>`;
    return '';
  }

  /** In-game options sheet (sound, music, hints, quit). */
  /**
   * Fast styled tooltips for the top bar (mouse only). Native `title` tips appear after ~1s
   * and the compact icon buttons are otherwise ambiguous; `title` moves to `data-tip` so the
   * browser tip does not double up (aria-label keeps the accessible name).
   */
  /**
   * HUD-CARD-BOUGHT-AS-BUILT (b227 #5): right after buying, "Size 3 · Marketplace" read as if
   * the city had one. A purchase is said for what it is until it completes at turn end.
   */
  boughtSuffix(c: City): string {
    const g = this.game;
    if (!g || !c.production || c.boughtTurn !== g.turn) return '';
    return ' (bought, ready at turn end)';
  }

  installHudTips(): void {
    // Scoped to the button row: stat wells keep their native `title` (full research name etc.).
    const hud = this.root.querySelector<HTMLElement>('[data-testid="hud-drawer"]');
    if (!hud) return;
    const extra: Record<string, string> = {
      'btn-options': 'Options — sound, music, hints (Esc)',
      'btn-endturn': 'End Turn (Enter)',
    };
    hud.querySelectorAll<HTMLElement>('[title]').forEach((el) => {
      const id = el.dataset.testid ?? '';
      el.dataset.tip = extra[id] ?? el.title;
      if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', el.title);
      el.removeAttribute('title');
    });
    let tip = this.root.querySelector<HTMLElement>('.hud-tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'hud-tip hidden';
      tip.setAttribute('role', 'tooltip');
      tip.dataset.testid = 'hud-tip';
      this.root.appendChild(tip);
    }
    const t = tip;
    const hide = () => t.classList.add('hidden');
    hud.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip],[title]');
      if (!el || !hud.contains(el)) return hide();
      // updateHUD may re-set `title` (e.g. End Turn ↔ Unit Needs Orders): adopt it live.
      if (el.title) {
        const id = el.dataset.testid ?? '';
        el.dataset.tip = extra[id] && id !== 'btn-endturn' ? extra[id] : el.title;
        if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', el.title);
        el.removeAttribute('title');
      }
      t.textContent = el.dataset.tip ?? '';
      t.classList.remove('hidden');
      const r = el.getBoundingClientRect();
      const w = t.offsetWidth;
      const left = Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2));
      t.style.left = `${left}px`;
      t.style.top = `${r.bottom + 6}px`;
    });
    hud.addEventListener('pointerleave', hide);
    hud.addEventListener('pointerdown', hide);
  }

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
              <input name="opt-music-vol" data-testid="opt-music-vol" type="range" min="0" max="100" value="${Math.round(getMusicVolume() * 100)}" /></label>
            <div class="options-row"><span>Sound effects</span>
              <button type="button" data-testid="opt-mute-sfx" aria-pressed="${sfxMuted}">${sfxMuted ? 'Muted' : 'On'}</button></div>
            <label class="options-row"><span>SFX volume</span>
              <input name="opt-sfx-vol" data-testid="opt-sfx-vol" type="range" min="0" max="100" value="${Math.round(getSfxVolume() * 100)}" /></label>
            <div class="options-row"><span>Controls tips</span>
              <button type="button" data-testid="opt-show-coach">Show again</button></div>
            <div class="options-row options-row-wide"><span>Ask for production</span>
              <span class="seg" role="radiogroup" aria-label="Ask for production" data-testid="opt-prod-ask">
                ${(
                  [
                    ['always', 'Always'],
                    ['smart', 'Only if no suggestion'],
                    ['never', 'Never'],
                  ] as const
                )
                  .map(([v, l]) => `<button type="button" role="radio" data-prod-ask="${v}" data-testid="opt-prod-ask-${v}" aria-checked="${this.prefs().prodAsk === v}" class="${this.prefs().prodAsk === v ? 'active' : ''}">${l}</button>`)
                  .join('')}
              </span></div>
            <div class="options-row"><span>Tutorial tips <span class="muted">(cards, tips and the controls strip)</span></span>
              <button type="button" data-testid="opt-tips" aria-pressed="${firstRunHelpOn()}">${firstRunHelpOn() ? 'On' : 'Off'}</button></div>
            <div class="options-row"><span>Show grid</span>
              <button type="button" data-testid="opt-grid" aria-pressed="${this.prefs().showGrid}">${this.prefs().showGrid ? 'On' : 'Off'}</button></div>
            <div class="options-row"><span>Zoom buttons <span class="muted">(touch screens; pinch always works)</span></span>
              <button type="button" data-testid="opt-zoom-buttons" aria-pressed="${this.zoomButtonsPref()}">${this.zoomButtonsPref() ? 'On' : 'Off'}</button></div>
            ${momentsOptionsHtml()}
            ${optionsExtrasHtml(this)}
            ${moreOptionsHtml()}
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
    overlay.querySelectorAll('[data-prod-ask]').forEach((b) =>
      b.addEventListener('click', () => {
        const v = (b as HTMLElement).dataset.prodAsk!;
        this.setPref('prodAsk', v);
        overlay.querySelectorAll('[data-prod-ask]').forEach((o) => {
          const on = (o as HTMLElement).dataset.prodAsk === v;
          o.classList.toggle('active', on);
          o.setAttribute('aria-checked', String(on));
        });
        sfxUiClick();
      })
    );
    const zoomBtn = overlay.querySelector('[data-testid="opt-zoom-buttons"]') as HTMLButtonElement | null;
    zoomBtn?.addEventListener('click', () => {
      const on = !this.zoomButtonsPref();
      try {
        localStorage.setItem('epoch-ii-zoom-buttons', on ? '1' : '0');
      } catch {
        /* ignore */
      }
      this.root.querySelector('#game')?.classList.toggle('show-zoom', on);
      zoomBtn.textContent = on ? 'On' : 'Off';
      zoomBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      sfxUiClick();
    });
    const gridBtn = overlay.querySelector('[data-testid="opt-grid"]') as HTMLButtonElement | null;
    gridBtn?.addEventListener('click', () => {
      const on = !this.prefs().showGrid;
      this.setPref('showGrid', on);
      if (this.renderer) this.renderer.showGrid = on;
      gridBtn.textContent = on ? 'On' : 'Off';
      gridBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      sfxUiClick();
    });
    const tipsBtn = overlay.querySelector('[data-testid="opt-tips"]') as HTMLButtonElement | null;
    // Tutorial tips and the "Tutorial help" row below are the same switch (all first-run help).
    const syncHelpButtons = (on: boolean) => {
      for (const id of ['opt-tips', 'opt-tutorial']) {
        const b = overlay.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;
        if (!b) continue;
        b.textContent = on ? 'On' : 'Off';
        b.setAttribute('aria-pressed', String(on));
      }
    };
    syncHelpButtons(firstRunHelpOn());
    tipsBtn?.addEventListener('click', () => {
      const on = !firstRunHelpOn();
      setFirstRunHelp(this, on);
      syncHelpButtons(on);
      sfxUiClick();
    });
    bindOptionsExtras(this, overlay);
    bindMoreOptions(overlay, (key, on) => {
      if (key === 'tutorial') {
        setFirstRunHelp(this, on);
        syncHelpButtons(on);
      }
      if (key === 'diploPortraits') this.root.classList.toggle('no-diplo-portraits', !on);
      sfxUiClick();
    });
    bindMomentsOptions(overlay);
    // Quit asks: Keep playing / Save & Quit / Quit without saving (SAVE-05).
    overlay.querySelector('[data-testid="opt-quit"]')!.addEventListener('click', () => quitFlow(this));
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
        (u.orders as string) !== 'explore' &&
        (u.orders as string) !== 'auto' &&
        (u.orders as string) !== 'work' &&
        !g.hasActiveGoto(u) &&
        u.embarkedOn === null
    );
  }

  /**
   * The next-action disc (DIRECTION §5.6, task 8): one control that always says what
   * happens next. Priority: Choose research → Choose production → Next unit (N) →
   * End turn; "Waiting…" while the other civilizations move (moments.setWaiting).
   */
  nextAction(): { state: 'research' | 'production' | 'unit' | 'endturn' | 'waiting' | 'over'; label: string; sub: string; glyph: string; count: number; cityName?: string } {
    const g = this.game;
    const endgame =
      !g || !!g.gameOver || g.screen === 'victory' || g.screen === 'defeat' || this.screen === 'victory' || this.screen === 'defeat';
    if (endgame) return { state: 'over', label: 'Game over', sub: '', glyph: 'goal', count: 0 };
    if (this.root.querySelector('[data-testid="btn-endturn"].is-waiting')) return { state: 'waiting', label: 'Waiting…', sub: 'other civilizations', glyph: 'endturn', count: 0 };
    if (g!.cities.some((c) => c.civId === g!.config.playerCivId) && this.needsSciencePicker()) return { state: 'research', label: 'Choose research', sub: 'scholars wait', glyph: 'tech', count: 0 };
    const idle = this.needsProductionPicker() ? this.nextIdleProductionTarget() : null;
    // ROME-PROMPT-EVERY-TURN (b213 #9): a city put off with Later no longer heads the disc.
    if (idle && this.prodDeferredTurn.has(idle.cityId) && g!.cities.find((o) => o.id === idle.cityId)?.production) this.prodDeferredTurn.delete(idle.cityId);
    if (idle && !this.prodDeferredTurn.has(idle.cityId)) {
      const c = g!.cities.find((o) => o.id === idle.cityId);
      return { state: 'production', label: 'Choose production', sub: c?.name ?? '', glyph: 'build', count: 0, cityName: c?.name };
    }
    const n = this.playerMovableUnits().length;
    if (n > 0) return { state: 'unit', label: 'Next unit', sub: `${n} need${n === 1 ? 's' : ''} orders`, glyph: 'next', count: n };
    return { state: 'endturn', label: 'End turn', sub: fmtYear(g!.year), glyph: 'endturn', count: 0 };
  }

  /** END-TURN-HIDDEN-MIDTURN (b210): a small End Turn chip above the disc while it says Next unit. */
  private endAnywayResizeBound = false;
  placeEndAnyway(show: boolean): void {
    const chip = this.root.querySelector('[data-testid="btn-endturn-anyway"]') as HTMLElement | null;
    const disc = this.root.querySelector('[data-testid="btn-endturn"]') as HTMLElement | null;
    if (!chip || !disc) return;
    if (!chip.dataset.bound) {
      chip.dataset.bound = '1';
      chip.addEventListener('click', () => this.menuEndTurn());
    }
    // END-TURN-CHIP-RACE (b211): one resize listener for the app, reading the chip on screen
    // now; a listener per chip kept the first HUD's chip (want '') and hid the loaded game's.
    if (!this.endAnywayResizeBound) {
      this.endAnywayResizeBound = true;
      window.addEventListener('resize', () => {
        const cur = this.root.querySelector('[data-testid="btn-endturn-anyway"]') as HTMLElement | null;
        if (cur) this.placeEndAnyway(cur.dataset.want === '1');
      });
    }
    chip.dataset.want = show ? '1' : '';
    const r = disc.getBoundingClientRect();
    const on = show && r.width > 0;
    chip.classList.toggle('hidden', !on);
    if (!on) return;
    chip.style.left = `${Math.round(r.left + r.width / 2)}px`;
    chip.style.top = `${Math.round(r.top - 8)}px`;
  }

  /** Paint the next-action disc (kept under its historical name: many callers). */
  syncEndTurnToast(): void {
    const disc = this.root.querySelector('[data-testid="btn-endturn"]') as HTMLButtonElement | null;
    if (!disc) return;
    const na = this.nextAction();
    const waiting = disc.classList.contains('is-waiting');
    const state = waiting ? 'waiting' : na.state;
    this.root.querySelector('#game')?.classList.toggle('turn-idle', state === 'endturn');
    // RESEARCH-GATE-PILL (b215): at a research gate the End turn pill stays where it was; a
    // press says "Choose research first" and opens the picker (the one end-turn guard).
    this.placeEndAnyway(state === 'unit' || state === 'research');
    if (disc.dataset.state === state && disc.dataset.count === String(na.count) && disc.dataset.sub === na.sub) return;
    const prev = disc.dataset.state;
    // BUTTON-MORPHS-UNDER-CURSOR (b230): note when the disc changes action under the pointer.
    // Only a change under the pointer counts (a repaint after a load or a closed window is not).
    if (prev && prev !== state && disc.matches(':hover')) disc.dataset.changedAt = String(performance.now());
    disc.dataset.state = state;
    disc.dataset.count = String(na.count);
    disc.dataset.sub = na.sub;
    const label = waiting ? 'Waiting…' : na.label;
    const sub = waiting ? 'other civilizations' : na.sub;
    const face = disc.querySelector('.next-disc-face') as HTMLElement | null;
    if (face) face.innerHTML = `${glyph(waiting ? 'endturn' : na.glyph, 'glyph next-disc-glyph')}<span class="next-disc-label">${escAttr(label)}</span>${sub ? `<span class="next-disc-sub">${escAttr(sub)}</span>` : ''}`;
    const badge = disc.querySelector('.next-disc-badge') as HTMLElement | null;
    if (badge) {
      badge.textContent = na.count > 0 ? String(na.count) : '';
      badge.classList.toggle('hidden', !(na.count > 0) || waiting);
    }
    const tips: Record<string, string> = {
      research: 'Choose what your scholars study next (Enter)',
      production: `${na.cityName ?? 'A city'} needs something to build (Enter)`,
      unit: `${na.sub} — select the next unit (Enter · Tab cycles · Space skips)`,
      endturn: 'End Turn (Enter)',
      waiting: 'The other civilizations are moving…',
      over: 'The game is over',
    };
    disc.title = tips[state] ?? label;
    disc.setAttribute('aria-label', `${label}${sub ? ` — ${sub}` : ''}`);
    disc.disabled = state === 'over';
    // A state change pops the face (never during the AI turn; reduced motion: none).
    if (prev && prev !== state && state !== 'waiting' && !reduceMotion()) {
      disc.classList.remove('is-popping');
      void disc.offsetWidth;
      disc.classList.add('is-popping');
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
    if (!g?.gameOver) return false;
    if (this.screen === 'victory' || this.screen === 'defeat') return true;
    // POSTGAME-ELIMINATION-NO-SCREEN: when the player falls after playing on, the City Lost
    // dialog for the city that ended it comes first; the end screen follows when it closes.
    if (g.playerEliminated && g.continuedAfterVictory) {
      if (this.root.querySelector('[data-testid="city-loss-alert"]')) return true;
      const losses = (Array.isArray(g.playerCityLossAlerts) ? g.playerCityLossAlerts : []).filter(
        (m) => m && !this.shownLossAlerts.has(m)
      );
      if (losses.length) {
        for (const m of losses) this.shownLossAlerts.add(m);
        this.showCityLossAlert(losses, () => this.syncEndGameUi());
        return true;
      }
    }
    this.screen = g.screen === 'defeat' ? 'defeat' : 'victory';
    // DEFEAT-SUMMARY-DESYNC: wipe selection so ORDERS cannot show a ghost unit
    // after checkAlive removed the player's army (stats already read 0/0).
    g.selectedUnitId = null;
    g.selectedCityId = null;
    this.showEndScreen();
    return true;
  }

  /** Year + turn chips. Also called right after End Turn, before moment cards play,
   *  so a discovery popup never sits over last turn's date (play82). */
  syncHudClock(): void {
    const g = this.game;
    if (!g) return;
    const y = fmtYear(g.year);
    const yearEl = this.root.querySelector('[data-testid="hud-year"]');
    if (yearEl) {
      yearEl.textContent = y;
      // HUD-TURN-HIDDEN-WITH-SPACE-CHIP: the date chip names the turn too.
      yearEl.setAttribute('title', `${y} · Turn ${g.turn}`);
    }
    const barbLabel = BARBARIAN_LEVEL_LABELS[g.config.barbarians ?? 'restless'];
    const turnEl = this.root.querySelector('[data-testid="hud-turn"]');
    if (turnEl) {
      turnEl.innerHTML = `<span class="hud-turn-lbl">Turn </span><span class="hud-turn-num">${g.turn}</span><span class="hud-turn-barbs sr-only"> · Barbs: ${barbLabel}</span>`;
      turnEl.setAttribute('title', `Turn ${g.turn} · Barbarians: ${barbLabel}`);
    }
  }

  /**
   * Treasury well (gold, net per turn, government, warming sun). HISTORIANS-GOLD-MISMATCH:
   * also refreshed right after End Turn, so the cards that play before the full HUD update
   * (the Historians' wealth ranking reads the new treasury) do not sit over last turn's gold.
   */
  syncHudGold(): void {
    const g = this.game;
    if (!g) return;
    const civ = g.playerCiv;
    const goldEl = this.root.querySelector('[data-testid="hud-gold"]');
    if (goldEl) {
      const ng = this.netGold();
      const runway = ng.net < 0 ? Math.floor(civ.gold / -ng.net) : Infinity;
      const warn = runway <= 5;
      goldEl.classList.toggle('hud-gold-warn', warn);
      // Civ II global-warming "sun" (inside the gold well so the HUD row never grows):
      // hidden until pollution exists, then yellow → orange → red with warming pressure.
      const risk = warmingRisk(g.map, g.warming);
      const polluted = g.map.tiles.reduce((n, row) => n + row.filter((t) => t.pollution).length, 0);
      const level = risk >= 0.66 ? 'red' : risk >= 0.33 ? 'orange' : polluted > 0 ? 'yellow' : '';
      // POLLUTION-COUNT-UNCLEAR (b216): the world count drives warming; only own land is scored.
      const ownPolluted = level ? (g.scoreContext().pollutedTiles as (id: number) => number)(civ.id) : 0;
      const sun = level
        ? `<span class="hud-warming hud-sun hud-sun-${level}" data-testid="hud-warming" data-level="${level}" title="Global warming risk ${Math.round(risk * 100)}% · ${polluted} polluted tile${polluted === 1 ? '' : 's'} in the world, ${ownPolluted} on your cities' land (scored)">☀</span>`
        : '';
      goldEl.innerHTML = `<span class="hud-resource-well">${this.sheetIcon('gold', 'Gold')}</span> <span class="hud-gold-num">${civ.gold}</span><span class="hud-gold-net${ng.net < 0 ? ' neg' : ''}" data-testid="hud-gold-net">${signed(ng.net)}</span><span class="hud-gold-gov"> · ${governmentLabel(civ)}</span>${sun}`;
      goldEl.setAttribute(
        'title',
        `Treasury ${civ.gold} gold · income ${ng.income} − upkeep ${ng.upkeep} = ${signed(ng.net)}/turn${warn ? ` · empty in ${runway} turn${runway === 1 ? '' : 's'}: buildings will be sold` : ''}${(civ.anarchyTurns ?? 0) > 0 ? ' · Anarchy: no taxes or science until the new government' : ''} · ${governmentLabel(civ)}`
      );
    }
  }

  /** Research well (tech name, ETA, meter). Also refreshed right after End Turn so the
   *  finished tech's "1 turn" does not linger behind the discovery popup (play82). */
  syncHudResearch(): void {
    const g = this.game;
    if (!g) return;
    const civ = g.playerCiv;
    const techFull = civ.researching
      ? civ.researching === 'future_tech'
        ? `Future Tech ${(civ.futureTechs ?? 0) + 1}`
        : TECHS.find((t) => t.id === civ.researching)?.name ?? '—'
      : // RESEARCH-GAP-NO-RESEARCH (b230): a discovery whose picker is still queued is not 'No research'.
        g.playerJustDiscovered
        ? 'Choosing next advance…'
        : 'No research';
    // HUD-TECH-PILL-TRUNCATED: the pill shows the whole name (it used to cut every name past
    // 14 characters, 'Nuclear Fiss…', at any width). The well sizes to it and the bar's fit
    // levels compact other chips first; CSS ellipsis is the last resort, with the full name
    // and turns in the title / aria-label.
    const techStem = techFull;
    const sciEl = this.root.querySelector('[data-testid="hud-science"]');
    if (sciEl) {
      const warn = !civ.researching ? ' hud-science-warn' : '';
      // HUD-RESEARCH-ETA: show turns ETA (matches tech modal / empire glance), not raw beakers
      let prog = '';
      let noSci = '';
      let etaWhy = '';
      if (civ.researching) {
        const techDef = TECHS.find((t) => t.id === civ.researching);
        if (techDef) {
          const beakers = this.playerEmpireBeakers();
          const turns =
            beakers > 0 ? estimateResearchTurns(civ, techDef, beakers, g.researchCost(civ, techDef.id)) : Infinity;
          // ANARCHY-HUD-INFINITY: Anarchy makes no beakers; say research is paused, not '∞'.
          const paused = turns === Infinity && (civ.anarchyTurns ?? 0) > 0;
          prog =
            paused ? ' (paused in Anarchy)' : turns === Infinity && (civ.scienceRate ?? 1) <= 0 ? ' (∞ turns: science at 0%, research stops)' : turns === Infinity ? ' (∞ turns)' : ` (${plural(turns, 'turn')})`;
          // '∞' alone is cryptic — say why research is stalled.
          if (turns === Infinity) noSci = this.noScienceReason(civ);
          // SCIENCE-ETA-JUMPS: say what the turns-left is made of. It is re-read every turn
          // from this turn's beakers, so it can rise without losing any stored beakers.
          else {
            const cost = g.researchCost(civ, techDef.id);
            etaWhy = ` · ${Math.min(civ.researchProgress ?? 0, cost)}/${cost} beakers at +${beakers}/turn. ${App.RESEARCH_ETA_WHY}`;
          }
        }
      }
      const fullLabel = `${techFull}${prog}${noSci ? ` — ${noSci}` : ''}${etaWhy}`;
      const etaShort = /paused/.test(prog) ? 'paused' : prog ? prog.replace(/[()\s~]|turns?/g, '') + 't' : '';
      sciEl.setAttribute('title', fullLabel);
      const pct = (() => {
        if (!civ.researching) return 0;
        const techDef = TECHS.find((t) => t.id === civ.researching);
        const cost = techDef ? g.researchCost(civ, techDef.id) : 0;
        return cost > 0 ? Math.max(0, Math.min(100, Math.round(((civ.researchProgress ?? 0) / cost) * 100))) : 0;
      })();
      const goalTech = civ.researchGoal ? TECHS.find((t) => t.id === civ.researchGoal) : undefined;
      if (goalTech) sciEl.setAttribute('title', `${fullLabel} · Goal: ${goalTech.name}`);
      sciEl.setAttribute('aria-label', civ.researching ? `Research: ${techFull}${prog ? `, ${prog.replace(/[()]/g, '').trim()} to discovery` : ''}` : 'Research: none chosen');
      sciEl.innerHTML = `<span class="hud-resource-well">${this.sheetIcon('science', 'Science')}</span><span class="hud-science-copy"><span class="hud-science-label${warn}">${techStem}</span><span class="hud-science-eta" data-testid="hud-science-eta"${noSci ? ` title="${escAttr(noSci)}"` : ''}>${prog.replace(/[()]/g, '').trim()}</span><span class="hud-science-eta-short" aria-hidden="true">${etaShort}</span></span><span class="hud-science-meter" aria-hidden="true"><span style="width:${pct}%"></span></span>`;
    }
  }

  /** Names of advances the player gained during this turn: their log lines join the next turn report. */
  midTurnTechNames = new Set<string>();
  /** A gained advance was the current research: open the Science picker once the map is back. */
  techGainPickerPending: string | null = null;

  /**
   * BOUGHT-TECH-NOT-REPORTED: advances gained outside research (Game.gainTech: bought,
   * traded, gifted, surrendered, seized, stolen, village scrolls) are told like a discovery:
   * the discovery card (moments on) or a toast, and a new research choice when the advance
   * was the current research. The source's log line reaches the next turn report
   * (midTurnReportable). Gains made while End Turn resolved are dropped here: that turn's
   * moments, report and picker already cover them.
   */
  announceTechGains(): void {
    const g = this.game;
    if (!g) return;
    const queue = Array.isArray(g.playerTechGains) ? g.playerTechGains : [];
    if (queue.length && !this.moments.busy) {
      const gains = queue.splice(0).filter((x) => x.midTurn && TECHS.some((t) => t.id === x.tech));
      for (const x of gains) this.midTurnTechNames.add(TECHS.find((t) => t.id === x.tech)!.name);
      // Villages already toast their scrolls (PLAY83); the cheat menu stays quiet.
      const told = gains.filter((x) => x.via !== 'village' && x.via !== 'cheat');
      const civ = g.playerCiv;
      const lost = gains.find((x) => x.wasResearching && x.via !== 'cheat');
      if (lost && !civ.researching) this.techGainPickerPending = lost.tech;
      const how = techGainHow;
      // NO-TOAST-DISCOVERY: every gain also lands in the notification stack (villages too).
      this.notifyTechGained(gains.filter((x) => x.via !== 'cheat'));
      if (told.length) {
        const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
        const eyebrow = told.length === 1 ? cap(how(told[0]!)) : `${told.length} advances acquired`;
        const card = this.moments.techGained(told.map((x) => x.tech), eyebrow);
        if (card) {
          void card.then(() => {
            if (this.techTreeAfterMoments) {
              this.techTreeAfterMoments = false;
              this.showTech();
              return;
            }
            // The card's own picker set research; otherwise ask once the map is back.
            if (g.playerCiv.researching) this.techGainPickerPending = null;
            this.flushTechGainPicker();
          });
        } else {
          const lines = told.map((x) => `New advance: ${TECHS.find((t) => t.id === x.tech)!.name} (${how(x)}).`);
          if (lost) {
            const cur = civ.researching ? getTech(civ.researching)?.name : null;
            lines.push(cur ? `Research continues: ${cur}.` : 'Choose new research.');
          }
          this.showToast(lines.join(' '));
        }
      }
    }
    this.flushTechGainPicker();
  }

  /**
   * NO-TOAST-DISCOVERY: an advance the player gains (researched, bought, traded, free…) gets a
   * pill in the notification stack as well as its card; a tap opens the tech tree.
   */
  notifyTechGained(gains: { tech: string; via?: PlayerTechGain['via']; from?: number }[]): void {
    const g = this.game;
    if (!g || !this.notifs) return;
    for (const x of gains) {
      const t = TECHS.find((d) => d.id === x.tech);
      if (!t) continue;
      const note = x.via ? techGainHow(x as PlayerTechGain) : '';
      this.notifs.push({
        id: `tech-${x.tech}`,
        kind: 'science',
        text: `New advance: ${t.name}${note ? ` (${note})` : ''}`,
        onOpen: () => this.showTech(),
      });
    }
  }

  /** GOV-TAKES-EFFECT: anarchy is over and the new government rules — say so in the stack. */
  /**
   * WARMING-EVENT-INVISIBLE: a Civ II-style climate card for global warming or nuclear
   * winter (what changed, how much of it is ours, what to do about it). One OK button;
   * Enter / Esc / a click outside close it.
   */
  worldEventWait: number | null = null;
  /** b227 #6: a window, picker, popup or another card is on screen (the climate card waits). */
  worldEventBlocked(): boolean {
    const vis = (el: Element | null) => !!el && el.isConnected && !el.classList.contains('hidden') && (el as HTMLElement).getClientRects().length > 0;
    if (vis(this.root.querySelector('[data-testid="overlay"]'))) return true;
    // CLIMATE-OVER-REPORT (b228): it opened over the open Turn 737 report too; it waits for
    // the report to close (it still covers the small advisor card, which yields to it).
    if (vis(this.root.querySelector('[data-testid="turn-report"]'))) return true;
    if ([...this.root.querySelectorAll('.confirm-layer')].some((l) => vis(l) && (l as HTMLElement).dataset.testid !== 'world-event-card')) return true;
    return false;
  }

  showWorldEventCard(): void {
    const g = this.game;
    const ev = g?.pendingWorldEvent;
    if (!g || !ev) return;
    // WARMING-OVER-ADVISOR (b227 #6): the card waits its turn. Shown while the Science
    // Advisor's picker (or another window or card) is up, it stacked on top of it; it now
    // queues until that closes.
    if (this.worldEventBlocked()) {
      if (this.worldEventWait === null) {
        this.worldEventWait = window.setInterval(() => {
          if (this.game !== g || !g.pendingWorldEvent) { window.clearInterval(this.worldEventWait!); this.worldEventWait = null; return; }
          if (this.worldEventBlocked()) return;
          window.clearInterval(this.worldEventWait!);
          this.worldEventWait = null;
          this.showWorldEventCard();
        }, 250);
      }
      return;
    }
    g.pendingWorldEvent = null;
    const id = 'world-event-card';
    this.root.querySelector(`[data-testid="${id}"]`)?.remove();
    const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
    // WARMING-ZERO-FLOODED (b227 #6): only what happened is listed ("0 coastal tiles flooded" was noise).
    const warmed = [ev.desert ? `${plural(ev.desert, 'fertile tile')} turned to desert or swamp` : '', ev.flooded ? `${plural(ev.flooded, 'coastal tile')} flooded` : ''].filter(Boolean);
    const near = ev.nearPlayer > 0 ? ` ${ev.nearPlayer === 1 ? 'One of them is' : `${ev.nearPlayer} of them are`} in your cities' land.` : '';
    const title = ev.kind === 'warming' ? "Climate Scientists' Report" : 'Nuclear Winter';
    const summary =
      ev.kind === 'warming'
        ? warmed.length ? `Global warming has struck: ${warmed.join(' and ')}.${near}` : 'Global warming has struck, but no land changed this time.'
        : `Fallout darkens the skies: ${plural(ev.cooled ?? 0, 'land tile')} froze.${near}`;
    const hint =
      ev.kind === 'warming'
        ? `Pollution keeps the climate warming${ev.polluted ? ` (${plural(ev.polluted, 'polluted tile')} worldwide)` : ''}. Reduce pollution: Mass Transit, Solar Plant; Engineers and Settlers clean up polluted tiles (p).`
        : 'Fallout left lying around brings more nuclear winter. Engineers and Settlers clean it up (p).';
    const layer = document.createElement('div');
    layer.className = 'confirm-layer';
    layer.dataset.testid = id;
    layer.innerHTML = `
      <div class="modal confirm-modal b4-win-sm" role="alertdialog" aria-modal="true" aria-labelledby="${id}-title">
        <div class="civ2-titlebar"><span class="title-text" id="${id}-title">${title}</span></div>
        <div class="modal-body">
          <p class="confirm-body" data-testid="${id}-summary">${escAttr(summary)}</p>
          <p class="confirm-body muted" data-testid="${id}-hint">${escAttr(hint)}</p>
          <div class="win__foot"><span class="spacer"></span><button type="button" class="btn btn--primary" data-testid="${id}-ok">OK</button></div>
        </div>
      </div>`;
    (this.root.querySelector('#game') ?? this.root).appendChild(layer);
    const close = () => {
      layer.remove();
      document.removeEventListener('keydown', onKey, true);
    };
    const onKey = (e: KeyboardEvent) => {
      // A card waiting behind the menu is not on screen: its keys belong to the menu.
      if (layer.classList.contains('menu-deferred')) return;
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.stopPropagation();
        e.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', onKey, true);
    layer.querySelector(`[data-testid="${id}-ok"]`)!.addEventListener('click', () => {
      sfxUiClick();
      close();
    });
    // FIRST-CLICK-DROPPED (b213): the climate card is news, not a question. A press outside
    // it closes it and still reaches what was pressed (Menu, Disband, a Goto tile), so the
    // first click after End Turn is never spent dismissing a card the player did not look at.
    layer.style.pointerEvents = 'none';
    (layer.querySelector('.modal') as HTMLElement).style.pointerEvents = 'auto';
    const onDown = (e: PointerEvent) => {
      if (!layer.isConnected) { document.removeEventListener('pointerdown', onDown, true); return; }
      if ((layer.querySelector('.modal') as HTMLElement).contains(e.target as Node)) return;
      // MODALS-OVER-MENU-ALL (b214): a card still waiting for the menu has not been seen yet.
      if (layer.classList.contains('menu-deferred')) return;
      document.removeEventListener('pointerdown', onDown, true);
      close();
    };
    document.addEventListener('pointerdown', onDown, true);
    (layer.querySelector(`[data-testid="${id}-ok"]`) as HTMLButtonElement).focus();
  }

  notifyGovernment(gov: GovernmentId): void {
    const g = this.game;
    if (!g || !this.notifs) return;
    // GOV-RESTORED-DOUBLE-TOAST: the anarchy-tick log line ("Babylonians: Order restored: now
    // under Senate.") already reached the stack through the turn report; one pill says it.
    this.notifs.items = this.notifs.items.filter((o) => !(o.turn === g.turn && /Order restored/i.test(o.text)));
    this.notifs.push({ id: `gov-${g.turn}`, kind: 'info', text: `Order restored: ${getGovernment(gov).name} takes effect` });
  }

  /**
   * SPACESHIP-ARRIVAL-QUIET-AFTER-CONTINUE: a colony ship that lands after Continue playing
   * gets a one-shot toast (and a stack pill). The turn report still carries the same line;
   * victory / defeat is not reopened.
   */
  announceSpaceArrivals(): void {
    const g = this.game;
    if (!g || !Array.isArray(g.playerSpaceArrivals) || !g.playerSpaceArrivals.length) return;
    const lines = g.playerSpaceArrivals.splice(0);
    this.showToast(lines.join(' '), 5000);
    this.showPostGameArrival(lines);
    for (const text of lines) {
      this.notifs?.push({
        id: `space-arriv-${g.turn}-${text.slice(0, 48)}`,
        kind: 'science',
        text,
        onOpen: () => this.showSpaceship(),
      });
    }
  }

  /**
   * SPACE-LOSS-NO-SCREEN (b215): a colony ship that lands after the game's end gets a small
   * result screen, not only a log line. The stored result stands (it is shown, not changed);
   * Keep playing closes it; a Hall of Fame entry is written only if this game has none yet.
   * Deliberately small: the design call on post-game arrivals may replace it.
   */
  showPostGameArrival(lines: string[]): void {
    const g = this.game;
    if (!g || !lines.length) return;
    const id = 'space-arrival-card';
    this.root.querySelector(`[data-testid="${id}"]`)?.remove();
    // Only a result already scored at the end year goes to the Hall of Fame here (finalScore
    // would otherwise score the post-game turn and write it into the stored result).
    const entry = (g.victory as { final?: unknown } | null)?.final ? this.hallEntry(g) : null;
    let hallNote = '';
    if (entry) {
      const known = loadHallOfFame().some((e) => e.id === entry.id);
      if (!known) recordHallOfFame(entry);
      hallNote = known ? '' : 'It has been entered in the Hall of Fame.';
    }
    // Civ II: a landing after the end year is news; the end-year result and score stand.
    const fin = (g.victory as { final?: { year?: number } } | null)?.final;
    const endYear = fin?.year ?? entry?.year;
    const stands = g.victory ? `Your game already ended${endYear != null ? ` in ${fmtYear(endYear)}` : ''}; the final score stands.` : '';
    const layer = document.createElement('div');
    layer.className = 'confirm-layer';
    layer.dataset.testid = id;
    layer.innerHTML = `
      <div class="modal confirm-modal b4-win-sm" role="alertdialog" aria-modal="true" aria-labelledby="${id}-title">
        <div class="civ2-titlebar"><span class="title-text" id="${id}-title">The Far Star</span></div>
        <div class="modal-body">
          ${lines.map((l) => `<p class="confirm-body" data-testid="${id}-line">${escAttr(l.replace(/\s*\(after the game's end: the result stands\)/, ''))}</p>`).join('')}
          ${stands ? `<p class="confirm-body muted" data-testid="${id}-result">${escAttr(stands)} ${escAttr(hallNote)}</p>` : ''}
          <div class="win__foot">
            <button type="button" class="btn" data-testid="${id}-hall">Hall of Fame</button>
            <span class="spacer"></span>
            <button type="button" class="btn btn--primary" data-testid="${id}-keep">Keep playing</button>
          </div>
        </div>
      </div>`;
    (this.root.querySelector('#game') ?? this.root).appendChild(layer);
    layer.querySelector(`[data-testid="${id}-keep"]`)!.addEventListener('click', () => { sfxUiClick(); layer.remove(); });
    // FARSTAR-HOF-CLOSES-CARD (b216): the Hall of Fame opens over the card and closing it
    // brings the card back, so Keep playing stays reachable.
    layer.querySelector(`[data-testid="${id}-hall"]`)!.addEventListener('click', () => {
      sfxUiClick();
      const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
      this.showHallOfFame();
      if (!overlay || overlay.classList.contains('hidden') || !overlay.querySelector('[data-testid="hof-modal"]')) return;
      layer.style.display = 'none';
      const mo = new MutationObserver(() => {
        if (!layer.isConnected) return mo.disconnect();
        if (overlay.classList.contains('hidden') || !overlay.querySelector('[data-testid="hof-modal"]')) {
          mo.disconnect();
          layer.style.display = '';
          (layer.querySelector(`[data-testid="${id}-keep"]`) as HTMLElement | null)?.focus();
        }
      });
      mo.observe(overlay, { attributes: true, attributeFilter: ['class'], childList: true });
    });
  }

  /**
   * CITY-DESTROYED-NO-FEEDBACK: a city the player just took or razed says so at once — a
   * toast with the plunder (and any advance seized) and a pill in the notification stack.
   * The matching log line (Game.captureCity) carries the player's civ, so it also lands
   * in this turn's report.
   */
  announceConquests(): void {
    const g = this.game;
    if (!g || !Array.isArray(g.playerConquests) || !g.playerConquests.length) return;
    const list = g.playerConquests.splice(0);
    const lines = list.map((c) => {
      const loot: string[] = [];
      if (c.plunder > 0) loot.push(`plundered ${c.plunder} gold`);
      if (c.tech) loot.push(`seized ${TECHS.find((t) => t.id === c.tech)?.name ?? c.tech}`);
      const head = c.kind === 'destroyed' ? `${c.city} destroyed!` : `${c.city} captured!`;
      const tail = loot.length ? ` We ${loot.join(' and ')}.` : c.kind === 'destroyed' ? ' No gold to plunder.' : '';
      return { c, text: `${head}${tail}` };
    });
    this.showToast(lines.map((l) => l.text).join(' '));
    for (const { c, text } of lines) {
      this.notifs?.push({ id: `conquest-${g.turn}-${c.city}`, kind: 'war', text, x: c.x, y: c.y });
    }
  }

  /** Open the pending research choice once no window or moment is up. */
  flushTechGainPicker(): void {
    const id = this.techGainPickerPending;
    const g = this.game;
    if (!id || !g) return;
    if (g.playerCiv.researching) {
      this.techGainPickerPending = null;
      return;
    }
    if (this.moments.active || this.moments.busy || this.screen !== 'playing') return;
    const overlay = this.root.querySelector('[data-testid="overlay"]');
    if (overlay && !overlay.classList.contains('hidden')) return;
    this.techGainPickerPending = null;
    this.maybeShowSciencePicker(id);
  }

  /** HUD-TOPBAR-OVERFLOW-1280: ResizeObserver behind the top bar's measured fit levels. */
  private hudFitRO: ResizeObserver | null = null;
  private hudFitRaf = 0;
  /** Number of progressive compaction steps the top bar can take (see hud.css `.fit-N`). */
  static readonly HUD_FIT_MAX = 10;

  /**
   * Watch the top bar and every block in it: a window resize or any chip growing (gold,
   * research name, mood counts, space chip, civ name) re-measures the bar on the next frame.
   */
  watchHudFit(): void {
    this.hudFitRO?.disconnect();
    this.hudFitRO = null;
    const top = this.root.querySelector('.hud-top') as HTMLElement | null;
    if (!top) return;
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.scheduleHudFit());
      ro.observe(top);
      top.querySelectorAll('.hud-civ, .hud-stats, .hud-stats > *, .hud-actions').forEach((el) => ro.observe(el));
      this.hudFitRO = ro;
    }
    void document.fonts?.ready.then(() => this.scheduleHudFit());
    this.scheduleHudFit();
  }

  scheduleHudFit(): void {
    if (this.hudFitRaf) return;
    this.hudFitRaf = requestAnimationFrame(() => {
      this.hudFitRaf = 0;
      this.fitHudTop();
    });
  }

  /**
   * HUD-TOPBAR-OVERFLOW-1280: the desktop top bar never lets two blocks overlap. Starting
   * from the full layout, step through compaction levels (hide the leader line, tighter
   * spacing, ellipsize the civ name, narrower research, hide the turn count, nav icon-only
   * (title / aria-label keep the names), crest only, drop the mood well, narrowest research,
   * finally clip the chip row) until nothing overflows its box. Measured, so it follows the
   * actual content (long civ names, 5-digit gold, long tech names) rather than a
   * breakpoint. Phone / short layouts (drawer nav) keep their own CSS untouched.
   */
  fitHudTop(): number {
    const top = this.root.querySelector('.hud-top') as HTMLElement | null;
    if (!top) return 0;
    const max = App.HUD_FIT_MAX;
    const set = (n: number) => {
      for (let i = 1; i <= max; i++) top.classList.toggle(`fit-${i}`, i <= n);
      top.dataset.fit = String(n);
    };
    if (window.matchMedia('(max-width: 699px), (max-height: 500px)').matches) {
      set(0);
      return 0;
    }
    const stats = top.querySelector('.hud-stats') as HTMLElement | null;
    const actions = top.querySelector('.hud-actions') as HTMLElement | null;
    const over = (el: HTMLElement | null) => !!el && el.scrollWidth > el.clientWidth + 1;
    let n = 0;
    set(0);
    while (n < max && (over(top) || over(stats) || over(actions))) set(++n);
    return n;
  }

  updateHUD(): void {
    // PROD-PROMPT-NO-ADVICE (b224): a "needs production" chip leaves once the city builds.
    try {
      const g0 = this.game;
      if (g0 && this.notifs) for (const n of this.notifs.items.filter((o) => o.id.startsWith('needprod-'))) if (g0.cities.find((c) => c.id === n.cityId)?.production) this.notifs.dismiss(n.id);
    } catch {
      /* belt */
    }
    {
      const ab = this.game?.lastAutoBoard;
      if (ab && this.game) {
        this.game.lastAutoBoard = null;
        this.showToast(ab.text, 3200);
      }
    }
    const g = this.game;
    if (!g) return;
    noticeAiLaunches(this);
    // LOG-DIPLOMACY-HISTORY-LOST: date any treaty change the player's last action made.
    try {
      g.syncTreatyHistory?.();
    } catch {
      /* history is cosmetic */
    }
    // PLAY83: a village the player's unit entered (gold, mercenaries, scrolls…) always says so.
    if (Array.isArray(g.playerHutFinds) && g.playerHutFinds.length) {
      const finds = g.playerHutFinds.splice(0);
      this.showToast(finds.join(' '));
      // VILLAGE-EVENT-REPEATED: a village found during the turn was told by this toast (Civ II
      // shows the village's message once, when it happens) — the next turn report skips it.
      const logs = coerceArrayProp<GameLogEntry>(g, 'logEntries');
      for (let i = logs.length - 1, n = 0; i >= 0 && n < 80; i--, n++) {
        const e = logs[i]!;
        if (e.turn === g.turn && !e.tag && finds.includes(String(e.text ?? ''))) e.tag = 'told';
      }
    }
    this.announceTechGains();
    this.announceConquests();
    this.announceSpaceArrivals();
    // Always refresh turn/year so victory modal and header cannot desync
    // (endTurn increments turn before evaluateVictory; syncEndGameUi used to early-return).
    this.syncHudClock();
    // PLAY86: odds drawn for a unit that is no longer selected are stale.
    if (this.renderer?.oddsPreview && g.selectedUnitId !== this.oddsUnitId) this.clearAttackPreview();
    this.requestRender();
    // MIDGAME-CONQUEST-DEFEAT-NO-CAPTURE-LOG: always refresh the status ticker,
    // including when endgame UI takes over — otherwise city-lost / capture lines
    // written during the AI phase stay buried under a stale combat notice.
    this.syncStatusTicker(g);
    // SPACE-COUNTDOWN-STALE-AFTER-ARRIVAL: the countdown drops a ship the moment it lands,
    // also when that landing ends the game (the rest of updateHUD is skipped then).
    this.syncSpaceChip(g);
    if (this.syncEndGameUi()) {
      this.syncEndTurnToast();
      return;
    }
    this.boardWaitingUnits();
    this.schedulePromptCheck();
    this.syncTips();
    const civ = g.playerCiv;
    ensureResearching(civ); // clear invalid only — never silent-pick for human
    const def = CIVS[g.config.playerCivId]!;
    const civEl = this.root.querySelector('[data-testid="hud-civ"]');
    if (civEl) {
      const crest = `<span class="hud-crest" style="--civ:${def.color}" aria-hidden="true">${glyph('crown', 'glyph hud-crest-glyph')}</span>`;
      // PLAYER-LEADER-NAME-IGNORED-IN-HUD: the player's chosen / typed / edited leader name.
      const leaderName = g.leaderOf(g.config.playerCivId);
      const html = `${crest}<span class="hud-civ-copy"><span class="hud-civ-name">${escAttr(def.name)}</span><span class="hud-civ-sub">${escAttr(leaderName)} · ${escAttr(governmentLabel(civ))}</span></span>`;
      if (civEl.innerHTML !== html) civEl.innerHTML = html;
      civEl.setAttribute('title', `${def.name} — ${leaderName} · ${governmentLabel(civ)}`);
      const dt = this.root.querySelector('.drawer-title');
      if (dt) dt.innerHTML = `<span class="civ-swatch" style="background:${def.color}"></span> ${def.name} <span class="drawer-leader">— ${escAttr(leaderName)}</span>`;
    }
    {
      // Empire mood well: happy vs unhappy citizens across our cities.
      const moodEl = this.root.querySelector('[data-testid="hud-mood"]') as HTMLElement | null;
      if (moodEl) {
        let happy = 0;
        let unhappy = 0;
        let riot = 0;
        for (const c of g.cities) {
          if (c.civId !== g.config.playerCivId) continue;
          happy += c.happy ?? 0;
          unhappy += c.unhappy ?? 0;
          if (isInDisorder(c)) riot++;
        }
        // HUD-MOOD-UNLABELLED (b210): each number says what it counts on hover, and the well is labelled.
        moodEl.innerHTML = `<span class="hud-mood-part" title="${happy} happy ${nounFor(happy, 'citizen')}" data-testid="hud-mood-happy">${this.sheetIcon('happy', 'Happy')}<span class="hud-num">${happy}</span></span><span class="hud-mood-part" title="${unhappy} unhappy ${nounFor(unhappy, 'citizen')}" data-testid="hud-mood-unhappy">${this.sheetIcon('unhappy', 'Unhappy')}<span class="hud-num">${unhappy}</span></span>`;
        moodEl.setAttribute('aria-label', `City moods: ${happy} happy, ${unhappy} unhappy`);
        moodEl.classList.toggle('hud-mood-riot', riot > 0);
        // HUD-MOOD-AFTER-ANARCHY: the counts are live; in anarchy all trade goes to luxuries
        // (happy faces), which ends with the new government's rates — said so they read right.
        const anarchyLux = g.playerCiv.anarchyTurns > 0 ? ' · Anarchy: all trade goes to luxuries until order returns' : '';
        moodEl.title = `${happy} happy · ${unhappy} unhappy ${nounFor(unhappy, 'citizen')}${riot ? ` · ${riot} cit${riot === 1 ? 'y' : 'ies'} in disorder` : ''}${anarchyLux} — open the Domestic advisor`;
      }
    }
    const set = (sel: string, t: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = t;
    };
    this.syncHudGold();
    this.syncHudResearch();
    this.syncStatusTicker(g);
    this.syncSpaceChip(g);

    // Selection card (bottom-left; DIRECTION §6.1): the unit, else the selected city, else
    // the empire glance (kept in the DOM for reports; the card itself collapses).
    const up = this.root.querySelector('[data-testid="unit-panel"]');
    const card = this.root.querySelector('[data-testid="hud-unit-card"]') as HTMLElement | null;
    if (up) {
      const u = g.selectedUnit();
      if (u && u.civId === g.config.playerCivId) {
        const ut = UNIT_TYPES.find((t) => t.id === u.typeId)!;
        const vet = VETERAN_LABELS[u.veteran] ?? 'Recruit';
        const home = g.cities.find((c) => c.id === u.homeCityId);
        const ship = u.embarkedOn !== null ? g.units.find((o) => o.id === u.embarkedOn) : undefined;
        // SENTRY-COSTS-MOVE (Civ II): Sentry takes the unit out of the queue without spending
        // its moves — the card shows the moves it keeps (waking gives them back this turn).
        const sentryMoves = u.orders === 'sentry' && u.movesBeforeOrder && u.movesBeforeOrder.turn === g.turn ? Math.max(0, u.movesBeforeOrder.moves) : null;
        const hpPct = Math.max(0, Math.min(100, Math.round((u.hp / Math.max(1, u.maxHp)) * 100)));
        const hpTone = hpPct > 60 ? 'go' : hpPct > 30 ? 'ochre' : 'war';
        const state = [
          u.fortified ? 'Fortified' : '',
          u.orders === 'sleep' ? 'Skipped' : '',
          u.orders === 'sentry' ? 'Sentry' : '',
          g.hasActiveGoto(u) ? `Goto (${u.gotoPath!.length})` : '',
        ].filter(Boolean);
        up.innerHTML = `
          <div class="uc-head">
            <span class="uc-port" aria-hidden="true"><span class="uc-sprite" style="${this.unitSpriteStyle(u.typeId, 80)}"></span></span>
            <div class="uc-main">
              <div class="uc-titlerow">
                <h3 class="uc-name" data-testid="unit-name">${ut.name}</h3>
                <button type="button" class="uc-chip uc-disband act-danger${this.disbandArmedId === u.id ? ' armed' : ''}" data-testid="unit-panel-disband" data-panel-disband="${u.id}"${this.disbandArmedId === u.id ? ` data-armed-for="${u.id}"` : ''} title="Disband this unit (Shift+D)">${this.disbandArmedId === u.id ? 'Confirm' : 'Disband'}</button>
                ${u.veteran > 0 ? `<span class="uc-chip">${vet}</span>` : ''}
                ${state.map((t) => `<span class="uc-chip uc-chip-state">${t}</span>`).join('')}
                <span class="uc-home" data-testid="unit-home" title="${home ? 'Home city (supports this unit)' : 'No home city: no city pays its upkeep (a starting unit, as in Civ II)'}">${home ? `Home: ${escAttr(home.name)}` : 'No home city (free upkeep)'}</span>
              </div>
              <div class="uc-stats">
                <span>ATK <b>${ut.attack}</b></span><span>DEF <b>${ut.defense}</b></span>
                <span>MOVES <b><span data-testid="unit-moves">${fmtMoves(sentryMoves ?? u.movesLeft)}</span>/${g.unitMaxMoves(u.civId, u.typeId)}</b></span>
                ${ut.firepower && ut.firepower > 1 ? `<span>FP <b>${ut.firepower}</b></span>` : ''}
                ${ut.domain === 'air' ? `<span>FUEL <b>${u.fuel}/${u.maxFuel}</b></span>` : ''}
              </div>
              <div class="uc-hp"><span class="uc-hp-lbl">HP</span><span class="uc-bar uc-bar--${hpTone}" aria-hidden="true"><i style="width:${hpPct}%"></i></span><span class="uc-hp-num">${u.hp}/${u.maxHp}</span></div>
              ${ut.transport ? `<p class="uc-line">Cargo ${(Array.isArray(u.cargo) ? u.cargo : (u.cargo = [])).length}/${ut.transport}</p>` : ''}
              ${ut.carriesAir ? `<p class="uc-line" data-testid="air-wing">Air wing ${g.airCargo(u).length}/${ut.carriesAir}</p>` : ''}
              ${ship ? `<p class="uc-line" data-testid="unit-aboard">Aboard ${g.getUnitType(ship.typeId).name}</p>` : ''}
            </div>
          </div>
          <p class="sr-only">HP ${u.hp}/${u.maxHp} · ${vet} · Home: ${home ? home.name : 'none (free)'}</p>
          <p class="sr-only" data-testid="unit-gov">Gov: ${governmentLabel(civ)}</p>`;
        card?.setAttribute('data-kind', 'unit');
        mountUnitStack(this, up as HTMLElement, u.x, u.y);
      } else {
        const selCity = g.selectedCity();
        if (selCity && selCity.civId === g.config.playerCivId) {
          const cdef = CIVS[selCity.civId]!;
          up.innerHTML = `
            <div class="uc-head uc-head--city">
              <span class="uc-port uc-port--city" aria-hidden="true"><span class="uc-size" style="--civ:${cdef.color}">${selCity.size}</span></span>
              <div class="uc-main">
                <div class="uc-titlerow"><h3 class="uc-name" data-testid="unit-name">${escAttr(selCity.name)}</h3></div>
                <p class="uc-line" data-testid="orders-city-prod">Size ${selCity.size} · ${productionDisplayName(selCity.production)}${this.boughtSuffix(selCity)}</p>
                <p class="uc-line uc-line-muted" data-testid="selection-gov">${governmentLabel(civ)}${civ.anarchyTurns ? ` · ${civ.anarchyTurns} → ${civ.pendingGovernment ? getGovernment(civ.pendingGovernment).name : '—'}` : ''}</p>
              </div>
            </div>`;
          card?.setAttribute('data-kind', 'city');
        } else {
          // EMPIRE-PANEL-CITY-COUNT-MISMATCH: same Number()-coerced ownership as Advisors.
          const cities = ownedCities(g);
          const units = ownedUnits(g);
          let happy = 0;
          let unhappy = 0;
          for (const city of cities) {
            hydrateCity(city);
            happy += city.happy;
            unhappy += city.unhappy;
          }
          up.innerHTML = `
            <div class="uc-empire">
              <h3 data-testid="empire-glance">Empire</h3>
              <div class="empire-row">${this.sheetIcon('gold', 'Gold')} <strong>${civ.gold}</strong> <span class="muted" data-testid="empire-gov">${governmentLabel(civ)}</span></div>
              <div class="empire-row">${this.sheetIcon('happy', 'Happy')} ${happy} ${this.sheetIcon('unhappy', 'Unhappy')} ${unhappy}
                <span class="muted" data-testid="empire-counts">${plural(cities.length, 'city', 'cities')} · ${plural(units.length, 'unit')}</span></div>
              <details class="cheat-sheet" data-testid="control-cheatsheet"><summary class="cheat-title">Keyboard shortcuts</summary>
                <p class="muted cheat-more">Full list: Civilopedia → Rules → Keyboard.</p></details>
            </div>`;
          card?.setAttribute('data-kind', 'empire');
        }
      }
    }
    this.renderActionBar();
    this.syncEndTurnToast();
    this.syncCombatFeedback();
  }

  /** HUD countdown while any spaceship is in flight (ours or a rival's). */
  syncSpaceChip(g: Game): void {
    const el = this.root.querySelector('[data-testid="hud-space"]') as HTMLElement | null;
    if (!el) return;
    const flights = spaceFlights(g);
    if (!flights.length) {
      // Not a stat well while hidden (keeps HUD row measurements honest).
      el.classList.add('hidden');
      el.classList.remove('hud-stat-well');
      // A landed ship's countdown does not linger in the chip or its tooltip.
      el.innerHTML = '';
      el.title = '';
      return;
    }
    el.classList.add('hud-stat-well');
    const pid = g.config.playerCivId;
    const first = flights[0]!;
    const mine = flights.find((f) => f.civId === pid);
    const lead = mine && mine.turns <= first.turns ? mine : first;
    const def = CIVS[lead.civId]!;
    const known = lead.civId === pid || g.playerCiv.met.includes(lead.civId);
    const who = lead.civId === pid ? 'Our ship' : known ? def.name : 'Rival';
    el.classList.remove('hidden');
    el.classList.toggle('hud-space-rival', lead.civId !== pid);
    el.innerHTML = `${glyph('space')}<span class="hud-space-who">${who}</span> <strong class="hud-space-eta">${lead.turns}t</strong>${flights.length > 1 ? `<span class="hud-space-more">+${flights.length - 1}</span>` : ''}`;
    el.title = flights
      .map((f) => `${f.civId === pid ? 'Our ship' : g.playerCiv.met.includes(f.civId) ? CIVS[f.civId]!.name : 'Unknown rival'}: arrives in ${plural(f.turns, 'turn')} (${Math.round(f.success * 100)}%)`)
      .join('\n');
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

  /** Brief toast; `ms` keeps it up longer (e.g. for as long as a confirm window lasts). */
  /** SAVE-NO-TOAST (b208): a save confirmation is not overwritten in its first moments. */
  private toastHeldUntil = 0;
  private toastDeferred: number | null = null;
  showToast(message: string, ms = 1800, opts: { danger?: boolean; hold?: boolean } = {}): void {
    const toast = this.root.querySelector('[data-testid="ui-toast"]') as HTMLElement | null;
    if (!toast) return;
    // SAVE-NO-TOAST (b208): a toast raised in the same moment as a save ("Saved …") replaced it
    // before it painted, so the save looked unconfirmed. A held toast keeps the screen for
    // 1.5 s; anything else asked for then shows right after it instead of over it.
    const now = performance.now();
    if (!opts.hold && !opts.danger && now < this.toastHeldUntil) {
      if (this.toastDeferred !== null) window.clearTimeout(this.toastDeferred);
      this.toastDeferred = window.setTimeout(() => {
        this.toastDeferred = null;
        this.showToast(message, ms, opts);
      }, this.toastHeldUntil - now);
      return;
    }
    if (opts.hold) {
      this.toastHeldUntil = now + 1500;
      if (this.toastDeferred !== null) window.clearTimeout(this.toastDeferred);
      this.toastDeferred = null;
    }
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    toast.textContent = message;
    toast.classList.toggle('ui-toast--danger', !!opts.danger);
    toast.classList.remove('hidden');
    this.placeToast(toast);
    this.toastTimer = window.setTimeout(() => {
      toast.classList.add('hidden');
      this.toastTimer = null;
    }, ms);
  }

  /**
   * QUEUE-TOAST-COVERS-TABS-390 / QUEUE-TOAST-TOP-WHEN-MIDSCROLLED: over the city screen a
   * toast never sits on its primary controls (title bar, tab bar, Done/Buy bar). Phone CSS
   * parks toasts at the top by default; we always prefer the fixed bottom safe zone above
   * Done/Buy (it does not move when .city-body scrolls). Only when that spot is blocked do
   * we flip under the top bars — never leave the toast at the default top just because a
   * mid-scroll left that default clear of the tools.
   */
  placeToast(toast: HTMLElement): void {
    toast.style.top = '';
    toast.style.bottom = '';
    const modal = this.root.querySelector('[data-testid="city-modal"]') as HTMLElement | null;
    const visible = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).getClientRects().length > 0 && (el as HTMLElement).getBoundingClientRect().width > 0;
    // UPKEEP-NOTICE-TRUNCATED-390: on the map, a toast ("Game loaded") stacks below the
    // notices that are unfolded for reading instead of covering them.
    // QUEUE-TOAST-OVERLAP-390: while the window's open animation runs (a 24px slide on phones)
    // its bars are not where they will settle; measure them at their resting place.
    const slide = (() => {
      if (!visible(modal)) return { x: 0, y: 0 };
      const t = getComputedStyle(modal).transform;
      if (!t || t === 'none') return { x: 0, y: 0 };
      try {
        const m = new DOMMatrixReadOnly(t);
        return { x: m.m41, y: m.m42 };
      } catch {
        return { x: 0, y: 0 };
      }
    })();
    const resting = (el: Element) => {
      const r = el.getBoundingClientRect();
      return new DOMRect(r.x - slide.x, r.y - slide.y, r.width, r.height);
    };
    const controls = visible(modal)
      ? [...modal.querySelectorAll('.modal-titlebar, .city-head, .city-tabs, .city-land-tools, [data-testid="prod-tabs"], [data-testid="city-actions"]')].filter(visible).map(resting)
      : [...this.root.querySelectorAll('.notif-stack.is-fresh .notif-item.unfold .notif, .notif-stack.is-fresh .notif-item:first-child .notif')]
          .filter(visible)
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 60);
    // B195 TOAST-OVER-REPORT-390: on a phone the toast's top spot is the turn report's title
    // bar; a toast stacks below the open report instead of covering it.
    if (!visible(modal)) {
      const rep = this.root.querySelector('[data-testid="turn-report"]');
      if (visible(rep) && !rep.classList.contains('hidden') && getComputedStyle(rep).visibility !== 'hidden') controls.push(rep.getBoundingClientRect());
    }
    if (!controls.length) return;
    const hits = (r: DOMRect) => controls.some((c) => r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top);
    let tr = toast.getBoundingClientRect();
    const host = (toast.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight);
    const actions = controls.filter((c) => c.top > window.innerHeight / 2);
    const topBars = controls.filter((c) => c.top <= window.innerHeight / 2);
    const at = (y: number) => {
      toast.style.bottom = 'auto';
      toast.style.top = `${Math.round(y - host.top)}px`;
      tr = toast.getBoundingClientRect();
      return !hits(tr);
    };
    if (visible(modal)) {
      const safeBottom = parseFloat(getComputedStyle(this.root).getPropertyValue('--safe-bottom')) || 0;
      // Only the pinned action bar (Done / Buy) is a floor; a tab bar that happens to sit low
      // on the screen scrolls away and is just a control to keep clear of.
      const bar = modal.querySelector('[data-testid="city-actions"]');
      const floor = Math.min(visible(bar) ? resting(bar).top : Infinity, window.innerHeight - safeBottom, resting(modal).bottom - safeBottom);
      const zone = floor - tr.height - 8;
      if (at(zone)) return;
      if (topBars.length && at(Math.max(...topBars.map((c) => c.bottom), host.top) + 8)) return;
      at(zone);
      return;
    }
    // Map / notices: only reposition when the default spot overlaps something.
    if (!hits(tr)) return;
    const below = Math.max(...topBars.map((c) => c.bottom), host.top) + 8;
    if (!at(below) && actions.length) at(Math.min(...actions.map((c) => c.top)) - tr.height - 8);
  }

  /** Hide the toast now (only when `only` matches its text, if given). */
  hideToast(only?: (text: string) => boolean): void {
    const toast = this.root.querySelector('[data-testid="ui-toast"]') as HTMLElement | null;
    if (!toast || toast.classList.contains('hidden')) return;
    if (only && !only(toast.textContent ?? '')) return;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = null;
    toast.classList.add('hidden');
  }

  /** Brief Oak & Brass ATK→DEF combat panel when lastCombatFeedback is new. */
  syncCombatFeedback(): void {
    const panel = this.root.querySelector('[data-testid="combat-feedback"]') as HTMLElement | null;
    if (!panel) return;
    const g = this.game;
    // Nuclear blasts: a big burst where the warhead fell.
    if (g?.lastNuke && g.lastNuke.seq !== this.shownNukeSeq && this.renderer) {
      this.shownNukeSeq = g.lastNuke.seq;
      this.renderer.bursts.push({ x: g.lastNuke.x, y: g.lastNuke.y, born: performance.now(), big: true });
      this.requestRender();
    }
    // ATTACK-CARD-SKIPPED: our own attacks are queued so a later fight cannot take their card;
    // one card at a time, oldest of ours first, then the latest fight.
    const q = g?.playerAttackFeedbackQueue ?? [];
    for (let i = q.length - 1; i >= 0; i--) if (this.shownFeedbackSeqs.has(q[i]!.seq)) q.splice(i, 1);
    const last = g?.lastCombatFeedback ?? null;
    const fb = q.find((x) => x.seq !== this.shownCombatFeedbackSeq && !this.shownFeedbackSeqs.has(x.seq)) ?? (last && last.seq !== this.shownCombatFeedbackSeq && !this.shownFeedbackSeqs.has(last.seq) ? last : null);
    if (!fb) return;
    // ATTACK-CARD-SKIPPED: a card that would play under the turn report or a moment card is
    // held until they are gone (it used to expire unseen behind them).
    if (this.root.querySelector('[data-testid="turn-report"]:not(.hidden), [data-testid="moment-layer"]')) {
      if (this.combatFeedbackRetry === null) this.combatFeedbackRetry = window.setTimeout(() => { this.combatFeedbackRetry = null; this.syncCombatFeedback(); }, 400);
      return;
    }
    if (this.combatFeedbackTimer !== null && fb !== last) return; // the card is busy; next one when it hides
    const qi = q.indexOf(fb);
    if (qi >= 0) q.splice(qi, 1);
    this.shownFeedbackSeqs.add(fb.seq);
    if (this.shownFeedbackSeqs.size > 50) this.shownFeedbackSeqs = new Set([...this.shownFeedbackSeqs].slice(-20));
    this.shownCombatFeedbackSeq = Math.max(this.shownCombatFeedbackSeq, fb.seq);
    this.clearAttackPreview();
    // DEFEAT-FLOAT-WRONG-SPOT (b180-15): the floater sits on this fight's tile, not on the
    // latest fight anywhere (an AI-vs-AI battle by Sumer after ours at Caesarea).
    const fbAt = fb.at ?? g?.lastCombatAt ?? null;
    // VICTORY-TOAST-NO-PLACE (b200): the floater and the fight card say where it happened.
    let place = '';
    try {
      place = fbAt && g ? g.combatPlaceLabel(fbAt.x, fbAt.y) : '';
    } catch {
      place = '';
    }
    if (fbAt && g && this.renderer) {
      const pid = g.config.playerCivId;
      // Win/lose from the player's side (they may be the defender during the AI phase).
      // COMBAT-FLOATER-INVERTED-AFTER-LOAD: read the sides off the entry; the old guess
      // (seq === the last AI-phase seq) inverted the player's own attack after a Load reset
      // the game's counter but not this App's aiFeedbackSeq.
      const playerAttacked =
        typeof fb.attackerCivId === 'number' ? fb.attackerCivId === pid : typeof fb.defenderCivId === 'number' ? fb.defenderCivId !== pid : fb.seq !== this.aiFeedbackSeq;
      const won = playerAttacked ? fb.attackerWins : !fb.attackerWins;
      const hp = [
        `${fb.attackerName} −${fb.damageToAttacker}`,
        `${fb.defenderName} −${fb.damageToDefender}`,
      ].join(' · ');
      // Civ II: the losing unit explodes on the map.
      if (fb.defenderDied || fb.attackerDied) this.renderer.bursts.push({ x: fbAt.x, y: fbAt.y, born: performance.now() });
      this.renderer.floaters.push({
        x: fbAt.x,
        y: fbAt.y,
        text: won ? (fb.defenderDied || fb.attackerDied ? 'Victory!' : 'Won') : 'Defeat',
        sub: `${hp} HP${place ? ` · ${place}` : ''}`,
        color: won ? '#6CD07A' : '#F06A58',
        born: performance.now(),
      });
      // Combat beat on the map (lunge, hit flashes, HP drain, loser fades); retimes the two above.
      startCombatBeat(this, g, fb.seq);
      void pid;
      this.requestRender();
    }

    const match = panel.querySelector('[data-testid="combat-feedback-match"]');
    const powers = panel.querySelector('[data-testid="combat-feedback-powers"]');
    const outcome = panel.querySelector('[data-testid="combat-feedback-outcome"]');
    const dmg = panel.querySelector('[data-testid="combat-feedback-dmg"]');
    if (match) match.textContent = `${fb.attackerName} → ${fb.defenderName}${place ? ` ${place}` : ''}`;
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
        this.syncCombatFeedback();
      }, 280);
      this.combatFeedbackTimer = null;
    }, 2400);
  }

  /** combatFeedbackSeq produced during the AI phase of the last End Turn (player was defending). */
  aiFeedbackSeq = -1;

  /** Classic gold titlebar with ✕ close control */
  modalTitlebar(title: string, meta = '', testId = 'btn-modal-close'): string {
    return `<div class="civ2-titlebar">
        <span class="title-text">${title}</span>
        ${meta ? `<span class="title-meta">${meta}</span>` : ''}
        <button type="button" class="modal-x" data-testid="${testId}" aria-label="Close" title="Close (Esc)">${glyph('close')}</button>
      </div>`;
  }

  bindModalClose(overlay: HTMLElement, onClose?: () => void): void {
    const btn = overlay.querySelector('[data-testid="btn-modal-close"]');
    if (!btn) return;
    btn.addEventListener('click', (ev) => {
      // CITY-X-OPENS-MENU (b176 T120: closing Kish with its X, under the ☰ button, opened the
      // menu): the X's click is the X's alone. It closes the window and goes no further.
      ev.preventDefault();
      ev.stopPropagation();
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
    // Citizen faces follow the player's era (PRES-23).
    if (name === 'happy' || name === 'unhappy' || name === 'content')
      return `<span class="sheet-icon" title="${tip}" style="width:${s}px;height:${s}px;background-image:url(${citizenSrc(name, this.game)});background-size:${s}px ${s}px"></span>`;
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

  /**
   * Citizens row: mood faces for workers, then one face per specialist — a size-1
   * city whose citizen is an entertainer shows that entertainer, not "No citizens".
   */
  citizenStrip(
    happy: number,
    content: number,
    unhappy: number,
    specialists: { entertainer: number; taxman: number; scientist: number } = { entertainer: 0, taxman: 0, scientist: 0 }
  ): string {
    const faces: string[] = [];
    for (let i = 0; i < happy; i++)
      faces.push(`<img class="citizen-face" src="${citizenSrc('happy', this.game)}" alt="happy" title="Happy" width="16" height="16" />`);
    for (let i = 0; i < content; i++)
      faces.push(`<img class="citizen-face" src="${citizenSrc('content', this.game)}" alt="content" title="Content" width="16" height="16" />`);
    for (let i = 0; i < unhappy; i++)
      faces.push(`<img class="citizen-face" src="${citizenSrc('unhappy', this.game)}" alt="unhappy" title="Unhappy" width="16" height="16" />`);
    const specKinds = [
      ['entertainer', 'Entertainer', 'entertainers'],
      ['taxman', 'Taxman', 'taxmen'],
      ['scientist', 'Scientist', 'scientists'],
    ] as const;
    const specBits: string[] = [];
    for (const [k, label, plural] of specKinds) {
      const n = Math.max(0, Math.floor(specialists[k] || 0));
      for (let i = 0; i < n; i++)
        faces.push(`<img class="citizen-face specialist" data-testid="citizen-${k}" src="${citizenSrc(k, this.game)}" alt="${k}" title="${label}" width="16" height="16" />`);
      if (n > 0) specBits.push(`${n} ${n === 1 ? k : plural}`);
    }
    const moodCount = happy + content + unhappy;
    const counts =
      faces.length > 0
        ? `<span class="citizen-counts" data-testid="citizen-counts" title="Happy / Content / Unhappy${specBits.length ? ' / specialists' : ''}">${[
            ...(moodCount > 0 || !specBits.length ? [`${happy} happy · ${content} content · ${unhappy} unhappy`] : []),
            ...specBits,
          ].join(' · ')}</span>`
        : '';
    return faces.length
      ? `<div class="citizen-strip" data-testid="citizen-strip">${faces.join('')}${counts}</div>`
      : `<div class="citizen-strip muted" data-testid="citizen-strip">No citizens</div>`;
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
      ${item(citizenSrc('happy', this.game), 'Happy')}
      ${item(citizenSrc('content', this.game), 'Content')}
      ${item(citizenSrc('unhappy', this.game), 'Unhappy')}
      <span class="yield-leg-sep" aria-hidden="true"></span>
      ${item(citizenSrc('entertainer', this.game), 'Entertainer')}
      ${item(citizenSrc('taxman', this.game), 'Taxman')}
      ${item(citizenSrc('scientist', this.game), 'Scientist')}
    </div>`;
  }

  /** City screen: measured room (CSS px) for the work grid at a viewport size. */
  cityGridFit: { key: string; avail: number; twoCol: boolean } | null = null;

  /** Width the work grid may use: the whole row when stacked, else what the ledger column leaves. */
  private measureCityGridRoom(overlay: HTMLElement): { avail: number; twoCol: boolean } {
    // City v2: the grid fills the land well (4 tiles wide, 2 tall), leaving room for the chips.
    const land = overlay.querySelector('.city-land') as HTMLElement | null;
    if (!land) return { avail: 0, twoCol: false };
    const short = window.innerHeight <= 500;
    const narrow = window.innerWidth <= 1163 || short;
    const w = land.clientWidth - (narrow && !short ? 0 : 24);
    if (w <= 0) return { avail: 0, twoCol: false };
    // Wide: the well has a fixed height (the column); narrow portrait: width only; landscape: the viewport.
    const h = short ? window.innerHeight - 44 - 56 : narrow ? Infinity : land.clientHeight - 96;
    const fromH = Number.isFinite(h) ? h * 2 : w;
    return { avail: Math.max(160, Math.floor(Math.min(w, fromH, 720))), twoCol: false };
  }

  /**
   * City work grid interaction. Mouse: hover previews, click commits. Touch: the first tap
   * previews (detail + light pips + Confirm), a second tap on the same tile commits.
   */
  private wireCityGrid(overlay: HTMLElement, city: City, detailDefault: string): void {
    const g = this.game!;
    const iso = overlay.querySelector('.city-radius-iso') as HTMLElement | null;
    const detail = overlay.querySelector('[data-testid="city-tile-detail"]') as HTMLElement | null;
    if (!iso || !detail) return;
    const cells = [...iso.querySelectorAll<HTMLElement>('.mini-cell')];
    const pos = (el: HTMLElement) => ({ dx: Number(el.dataset.dx), dy: Number(el.dataset.dy) });
    let lastPointer = 'mouse';
    const focused = () => cells.find((c) => c.classList.contains('is-focus')) ?? null;
    const setPreview = (el: HTMLElement | null) => {
      iso.querySelectorAll('.cg-pips.is-preview').forEach((p) => p.classList.remove('is-preview'));
      if (!el) return;
      const { dx, dy } = pos(el);
      iso.querySelector(`.cg-pips[data-dx="${dx}"][data-dy="${dy}"]`)?.classList.add('is-preview');
    };
    const commit = (el: HTMLElement) => {
      const { dx, dy } = pos(el);
      this.cityTileFocus = { cityId: city.id, dx, dy };
      this.cityTilePending = false;
      this.cityTileJustToggled = { cityId: city.id, dx, dy };
      // Unwork turns the freed citizen into an entertainer inside toggleWorkedTile.
      const result = toggleWorkedTile(city, g.map, dx, dy);
      g.statusMessage = result.message;
      sfxUiClick();
      this.showCity();
      this.updateHUD();
    };
    let shown: { el: HTMLElement | null; pending: boolean } | null = null;
    const renderDetail = (el: HTMLElement | null, pending: boolean) => {
      // Don't rebuild what is already shown (a blur must not swap out the Confirm button mid-tap).
      if (shown && shown.el === el && shown.pending === pending) return;
      shown = { el, pending };
      if (!el) {
        detail.innerHTML = detailDefault;
        return;
      }
      const tip = el.querySelector('.tile-tip') as HTMLElement | null;
      if (!tip) return;
      const label = tip.dataset.confirm ?? '';
      detail.innerHTML =
        tip.innerHTML +
        (pending && label
          ? `<div class="cg-d-confirm"><button type="button" class="cg-confirm" data-testid="tile-confirm">${escAttr(label)}</button><button type="button" class="cg-cancel" data-testid="tile-cancel">Cancel</button></div>`
          : '');
      detail.querySelector('[data-testid="tile-confirm"]')?.addEventListener('click', () => commit(el));
      detail.querySelector('[data-testid="tile-cancel"]')?.addEventListener('click', () => {
        cells.forEach((c) => c.classList.remove('is-focus'));
        this.cityTileFocus = null;
        this.cityTilePending = false;
        setPreview(null);
        renderDetail(null, false);
      });
    };
    const setFocus = (el: HTMLElement, pending: boolean) => {
      const p0 = pos(el);
      const jt = this.cityTileJustToggled;
      if (jt && (jt.cityId !== city.id || jt.dx !== p0.dx || jt.dy !== p0.dy)) this.cityTileJustToggled = null;
      cells.forEach((c) => c.classList.toggle('is-focus', c === el));
      this.cityTileFocus = { cityId: city.id, ...pos(el) };
      this.cityTilePending = pending;
      setPreview(el);
      renderDetail(el, pending);
    };
    const restore = () => {
      const f = focused();
      setPreview(f);
      renderDetail(f, this.cityTilePending);
    };
    for (const el of cells) {
      el.addEventListener('pointerdown', (e) => {
        lastPointer = e.pointerType || 'mouse';
      });
      el.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse') return;
        setPreview(el);
        renderDetail(el, false);
      });
      el.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') restore();
      });
      el.addEventListener('focus', () => {
        if (lastPointer !== 'mouse') return;
        setPreview(el);
        renderDetail(el, false);
      });
      el.addEventListener('blur', () => restore());
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        // PICKER-PLUS-SCROLL-RESET: a click that belongs to a queue tap just handled is dropped.
        if (performance.now() < this.cityGridGuardUntil) return;
        const touch = lastPointer === 'touch' || lastPointer === 'pen';
        lastPointer = 'mouse';
        const armed = focused() === el && this.cityTilePending;
        if (!el.classList.contains('clickable')) {
          setFocus(el, false);
          return;
        }
        if (touch && !armed) {
          setFocus(el, true);
          return;
        }
        commit(el);
      });
    }
    // Re-render after a rebuild keeps a pending preview (and its Confirm button).
    if (this.cityTilePending) {
      const f = focused();
      if (f) renderDetail(f, true);
    }
    const btn = overlay.querySelector('[data-testid="btn-show-all-yields"]') as HTMLButtonElement | null;
    btn?.addEventListener('click', () => {
      this.cityShowAllYields = !this.cityShowAllYields;
      try {
        localStorage.setItem('epoch-ii-citygrid-all', this.cityShowAllYields ? '1' : '0');
      } catch {
        /* private mode */
      }
      iso.classList.toggle('show-all', this.cityShowAllYields);
      btn.setAttribute('aria-pressed', String(this.cityShowAllYields));
      btn.textContent = this.cityShowAllYields ? 'Hide unworked yields' : 'Show all yields';
    });
  }

  /**
   * PICKER-PLUS-SCROLL-RESET: rebuild the open city screen but keep every scrolled box in it
   * (the city body on a phone, the columns and the production list on wider screens) where
   * it was. showCity replaces the whole window, which reset them all to the top.
   */
  showCityKeepScroll(anchor?: string): void {
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    const anchorTop = () => (anchor ? (overlay?.querySelector(anchor) as HTMLElement | null)?.getBoundingClientRect().top : undefined);
    const before = anchorTop();
    const keyOf = (el: HTMLElement) => `${el.tagName}|${el.dataset.testid ?? ''}|${[...el.classList].filter((c) => !/^(is-|has-)/.test(c)).sort().join('.')}`;
    const saved = new Map<string, { top: number; left: number }[]>();
    const list = () => (overlay ? [...overlay.querySelectorAll<HTMLElement>('[data-testid="city-modal"], [data-testid="city-modal"] *')] : []);
    for (const el of list()) {
      const k = keyOf(el);
      const arr = saved.get(k) ?? [];
      arr.push({ top: el.scrollTop, left: el.scrollLeft });
      saved.set(k, arr);
    }
    this.showCity();
    // The window-size class (win--full) arrives from a MutationObserver after this task; until
    // then the window is shorter, so restored offsets would be clamped and then shift.
    if (overlay) tagWindow(overlay);
    const seen = new Map<string, number>();
    for (const el of list()) {
      const k = keyOf(el);
      const i = seen.get(k) ?? 0;
      seen.set(k, i + 1);
      const s = saved.get(k)?.[i];
      if (!s || (!s.top && !s.left)) continue;
      el.scrollTop = s.top;
      el.scrollLeft = s.left;
    }
    // The row just tapped stays under the finger (a queue row added above it would shift it).
    if (before === undefined) return;
    for (let el = (overlay?.querySelector(anchor!) as HTMLElement | null)?.parentElement; el && el !== overlay; el = el.parentElement) {
      const after = anchorTop();
      if (after === undefined || Math.abs(after - before) < 1) return;
      if (el.scrollHeight <= el.clientHeight + 1 || !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
      el.scrollTop += after - before;
    }
  }

  showCity(): void {
    const g = this.game!;
    const city = g.selectedCity();
    if (!city) return;
    // NEXTIDLE play44g: hydrate + local copies before any .includes/.filter/.length
    hydrateCity(city);
    const cities = coerceArrayProp<typeof g.cities[number]>(g, 'cities');
    for (const c of cities) hydrateCity(c);
    if (this.screen !== 'city') {
      sfxUiOpenModal();
      this.cityCatalogPref = false;
      // FIRST-OPEN-TAB (b209): every opening of the city screen picks the catalogue tab
      // afresh (reopening the same city kept the Units tab from last time).
      this.cityProdTabFor = null;
      // CITY-OPENS-UNITS (b210): the city screen opens on its Production section, not the
      // Units section picked in the last city.
      this.cityTab = 'production';
    }
    if (this.cityOpenId !== city.id) {
      this.cityOpenId = city.id;
      this.cityCatalogPref = false;
    }
    // Wide windows have room for the catalogue under the build column; narrow ones open it with Change.
    const cityWide = window.innerWidth >= 1164 && window.innerHeight > 500;
    this.cityCatalog = this.cityCatalogPref || !city.production || cityWide;
    this.screen = 'city';
    // TECH-GATE: production list must use the *owning* civ's techs (never rivals).
    const civ = g.civs[city.civId]!;
    coerceArrayProp<string>(civ, 'techs');
    const civDef = CIVS[city.civId]!;
    if (city.civId === g.config.playerCivId) {
      g.scrubIllegalBuildings(city);
      g.scrubIllegalProduction(city);
    }
    const cap = cities.find(
      (c) => c.civId === city.civId && coerceCityArray(c, 'buildings').includes('palace')
    );
    // SHIELD-OFF-BY-ONE: the engine's yield (its capital distance), not a local recompute.
    const dist = g.capitalDistance(city);
    const yld = g.cityYield(city);
    // Refresh mood with the engine's full context (martial law, empire size, units abroad…)
    g.refreshCityMood(city, yld);
    const disorder = isInDisorder(city);
    // Disorder freezes shields only — food net is unchanged (CITY-CIVIL-DISORDER-POP-LOSS)
    // FOOD-DISPLAY-ZERO-STILL-STARVES: celebrating is rapture (size +1), not +1 food.
    const foodPerTurn = yld.food;
    const shieldPerTurn = g.cityNetShields(city, yld, city.production, disorder);
    // LAST-DEFENDER-NO-WARNING: the shield line shows the real net, a shortfall included
    // ("−1 shields/turn (0 − 1 unit upkeep)"), not a clamped +0 (ETAs still use shieldPerTurn).
    const shieldNet = disorder ? 0 : yld.shields;
    const shieldNetText = shieldNet < 0 ? `−${-shieldNet}` : `+${shieldNet}`;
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
    // True consumption: citizens eat 2 each, plus Settlers' upkeep (never capped at production).
    const eaten = city.size * 2;
    const settlerFood = yld.upkeepFood ?? 0;
    const grossFood = Math.max(0, yld.food + eaten + settlerFood);
    const foodConsumed = eaten + settlerFood;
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
    // Coinage never completes: its shields become gold each turn.
    const coinage = !!BUILDINGS.find((b) => b.id === prodId)?.coinage;
    // BOUGHT-ETA-INFINITE: a full box (bought this turn) completes at turn end whatever the
    // rate (Game.productionTurns), so it reads 'next turn', never '∞'.
    const readyNow = g.productionReadyAtTurnEnd(city);
    const prodTurnsN = prodId ? g.productionEta(city, yld, prodId) : null; // PROD-ETA-MISMATCH: shared ETA
    // SIZE2-NOTICE-SPAM: a Settler-type build held for growth says what it waits for, not '∞'.
    const holdPop = UNIT_TYPES.find((u) => u.id === prodId)?.popCost ?? 0;
    const heldForSize = holdPop > 0 && city.size <= holdPop && prodTurnsN === null;
    const turnsLeft: number | string = coinage ? '—' : readyNow ? 'next turn' : prodTurnsN !== null ? prodTurnsN : heldForSize ? `waits for size ${holdPop + 1}` : prodId ? '∞' : '—';
    const hurry = g.hurryInfo(city);
    const hurryLabel = hurry.ok
      ? `Buy for ${hurry.cost} gold`
      : hurry.cost > 0
        ? `Buy (${hurry.cost}g) — ${hurry.reason}`
        : hurry.reason || 'Cannot buy';

    const cm = this.assets.cityMeta;
    const fw = cm.frameW;
    const fh = cm.frameH;
    const cf = cityFrame(cm, city.size, city.buildings.includes('walls'));
    const ck = 1.5;
    const cityURL = tintedSheetURL(this.assets.cities, cm.teamKeys, CIVS[city.civId]?.color ?? '#888888', './assets/cities.png');
    const citySpriteStyle = `width:${fw * ck}px;height:${fh * ck}px;background-image:url(${cityURL});background-repeat:no-repeat;background-position:-${cf.sx * ck}px -${cf.sy * ck}px;background-size:${cm.variants.length * fw * ck}px ${cm.tiers * fh * ck}px;image-rendering:pixelated;`;

    const supportRows = citySupportRows(g, city);
    const upkeepShields = yld.upkeepShields ?? supportRows.reduce((a, r) => a + r.shield, 0);
    const upkeepFood = yld.upkeepFood ?? supportRows.reduce((a, r) => a + r.food, 0);

    const routeLines = (Array.isArray(city.tradeRoutes) ? city.tradeRoutes : [])
      .map((r) => {
        const dest = g.cities.find((c) => c.id === r.toCityId);
        return dest
          ? `<li>${dest.name} <span class="muted">(turn ${r.establishedTurn})</span></li>`
          : '';
      })
      .filter(Boolean)
      .join('');

    // City work grid — Civ II–style: terrain first, pips only on worked tiles (UX-CITYGRID)
    ensureWorkedTiles(city, g.map);
    const worked = workedTiles(city, g.map);
    const workedSet = new Set(worked.map((t) => `${t.x},${t.y}`));
    const cityBuildingsNow = coerceCityArray(city, 'buildings');
    // Same flags as calcCityYield (Colossus host city only, Supermarket, Superhighways).
    const yieldFlags = cityTileFlags(city, civ);
    const pid = g.config.playerCivId;
    const ico = (kind: string, cls = 'cg-ico') =>
      `<img class="pix-icon ${cls}" src="./assets/city-ui/${kind}.png" alt="" width="16" height="16" />`;
    const YK = [
      ['food', 'food', 'food'],
      ['shields', 'shield', 'shield'],
      ['trade', 'trade', 'trade'],
    ] as const;
    /** "+2 [food] +1 [shield]" — non-zero yields only. */
    const yieldPhrase = (y: { food: number; shields: number; trade: number }, sign: boolean) =>
      YK.filter(([k]) => y[k] !== 0)
        .map(([k, icon]) => `<span class="cg-yp">${sign && y[k] > 0 ? '+' : ''}${y[k]}${ico(icon)}</span>`)
        .join(' ') || '<span class="cg-yp">nothing</span>';
    const yieldWords = (y: { food: number; shields: number; trade: number }, sign: boolean) =>
      YK.filter(([k]) => y[k] !== 0)
        .map(([k, , word]) => `${sign && y[k] > 0 ? '+' : ''}${y[k]} ${word === 'shield' ? nounFor(y[k], word) : word}`)
        .join(' ') || 'nothing';
    const specLux: Record<string, string> = { entertainer: '+2 lux', taxman: '+1 gold', scientist: '+1 science' };
    const specName = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);
    // Grid size: whole device pixels per art pixel (tw·dpr a multiple of 64), ≥ 42px-tall targets.
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    // Room for the grid: measured on the last render at this viewport, else a first guess.
    const gridKey = `${window.innerWidth}x${window.innerHeight}@${dpr}`;
    const compact = window.innerWidth <= 900 || window.innerHeight <= 500;
    const gridAvail =
      this.cityGridFit?.key === gridKey
        ? this.cityGridFit.avail
        : !compact
          ? 520
          : window.innerHeight <= 500 && window.innerWidth > window.innerHeight
            ? Math.min(window.innerWidth * 0.56, 520)
            : Math.min(window.innerWidth, 600) - 12;
    let radiusTw = 0;
    for (let s = 1; s <= 16; s++) {
      const t = (TILE_W * s) / dpr;
      if (t * 4 <= gridAvail + 8) radiusTw = t;
    }
    // Too small for 42px-tall targets: take the next whole-pixel scale up (the well may clip a
    // sliver). CITY-GRID-STRIP-390: at 390px and 1x pixels that next scale was 512px wide and
    // clipped a quarter of the grid — fit the width instead when that still gives 42px targets.
    if (radiusTw < 84) {
      const fit = Math.floor(Math.min(gridAvail, window.innerWidth - 8) / 4);
      radiusTw = fit >= 84 ? fit : (TILE_W * Math.ceil((84 * dpr) / TILE_W)) / dpr;
    }
    const radiusTh = radiusTw / 2;
    const gridW = radiusTw * 4;
    const gridH = radiusTh * 4 + 6;
    // AUTOASSIGN-FOREIGN-TILE: which tiles this city may work comes from the engine's one rule
    // (economy.tileWorkBlock over Game.blockedTiles), the same one Auto-assign, growth and the
    // AI place citizens by — so the grid never shows "Can't work" on a tile the engine works.
    for (const c of g.cities) if (c.id !== city.id && adx(g.map, c.x, city.x) <= 4 && Math.abs(c.y - city.y) <= 4) ensureWorkedTiles(c, g.map);
    const workBlocks = g.blockedTiles(city);
    type GridState = 'center' | 'worked' | 'free' | 'locked' | 'blocked' | 'fog';
    const gridCells: { dx: number; dy: number; state: GridState }[] = [];
    const focus = this.cityTileFocus?.cityId === city.id ? this.cityTileFocus : null;
    let miniCells = '';
    let pipGroups = '';
    let focusTip = '';
    const landTotal = { food: 0, shields: 0, trade: 0 };
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
        const x = wrapX(g.map, city.x + dx);
        const y = city.y + dy;
        const inMap = x >= 0 && y >= 0 && x < g.map.width && y < g.map.height;
        if (!inMap) continue;
        const px = (dx - dy) * (radiusTw / 2) + gridW / 2;
        const py = (dx + dy) * (radiusTh / 2) + radiusTh * 2;
        const cellStyle = `left:${px - radiusTw / 2}px;top:${py - radiusTh / 2}px;width:${radiusTw}px;height:${radiusTh}px`;
        const t = tileAt(g.map, x, y)!;
        const key = `${x},${y}`;
        const isCity = dx === 0 && dy === 0;
        const isWorked = workedSet.has(key);
        const block = isCity || isWorked ? null : tileWorkBlock(city, g.map, dx, dy, false, workBlocks);
        const worker = block?.kind === 'city' && block.cityId >= 0 ? g.cities.find((c) => c.id === block.cityId) : undefined;
        const state: GridState = isCity
          ? 'center'
          : isWorked
            ? 'worked'
            : !t.explored[pid]
              ? 'fog'
              : worker
                ? 'locked'
                : block
                  ? 'blocked'
                  : 'free';
        gridCells.push({ dx, dy, state });
        // The centre shows the city square's own yield (TER-10), the same number calcCityYield adds.
        const absY = tileBaseYield(t, civ, isCity ? { ...yieldFlags, cityCenter: true } : yieldFlags);
        if (isCity || isWorked) {
          landTotal.food += absY.food;
          landTotal.shields += absY.shields;
          landTotal.trade += absY.trade;
        }
        // — Detail panel content (plain language) —
        const label = state === 'fog' ? 'Unexplored' : tilePlainLabel(t);
        // TILE-TIP-NOT-WORKED (b219): right after a click the tip names the change just made
        // ("Freed: not worked now"), not a bare state that reads like the tile was never worked.
        const jt = this.cityTileJustToggled;
        const just = !!jt && jt.cityId === city.id && jt.dx === dx && jt.dy === dy;
        const stateChip: Record<GridState, string> = {
          center: 'City centre',
          worked: just ? 'Now worked' : 'Worked',
          free: just ? 'Freed: not worked now' : 'Not worked',
          locked: `Worked by ${worker?.name ?? 'another city'}`,
          blocked: 'Can’t work',
          fog: 'Unexplored',
        };
        let actionHtml = '';
        let actionText = '';
        let netHtml = '';
        let tipAction: 'work' | 'unwork' | 'swap' | 'none' = 'none';
        let confirmLabel = '';
        if (state === 'center') {
          actionHtml = 'Always worked — the city tile needs no citizen. Click it to auto-arrange your citizens.';
          actionText = 'City centre, always worked';
        } else if (state === 'fog') {
          actionHtml = 'Nobody has explored this tile yet.';
          actionText = 'Unexplored, cannot be worked';
        } else if (state === 'locked') {
          actionHtml = `${escAttr(worker?.name ?? 'Another city')} already works this tile. Free it there first.`;
          actionText = `Worked by ${worker?.name ?? 'another city'}`;
        } else if (state === 'blocked') {
          const who = block?.kind === 'foreign' ? CIVS[block.civId]?.adjective ?? 'foreign' : null;
          // BLOCKED-TILE-TIP-NO-CAUSE: the desktop text names the cause like the phone sheet.
          const why = who
            ? `Inside ${who} land — can’t be worked.`
            : block?.kind === 'city'
              ? 'Another city stands here — can’t be worked.'
              : `${this.unitOnTileLabel(city, wrapX(g.map, city.x + dx), city.y + dy)} stands here — can’t be worked.`;
          actionHtml = escAttr(why);
          actionText = why;
        } else {
          const preview = previewYieldIfToggle(city, g.map, civ, dist, g.cities, dx, dy);
          tipAction = preview.action;
          if (preview.action === 'unwork') {
            const becomes = preview.becomes ?? 'entertainer';
            actionHtml = `<b>Stop working:</b> becomes ${specName(becomes)} (${specLux[becomes]})`;
            actionText = `Stop working: becomes ${specName(becomes)} (${specLux[becomes]})`;
            confirmLabel = 'Stop working';
          } else if (preview.action === 'work' || preview.action === 'swap') {
            let tail = '';
            let tailText = '';
            // TILE-SWAP-DELTA-ABSOLUTE: a swap shows the change against the tile it replaces.
            let gain: { food: number; shields: number; trade: number } = absY;
            let gainHtml = '';
            let gainText = '';
            if (preview.action === 'swap' && preview.dropped) {
              const dt = tileAt(g.map, city.x + preview.dropped.dx, city.y + preview.dropped.dy);
              if (dt) {
                const dy2 = tileBaseYield(dt, civ, yieldFlags);
                gain = { food: absY.food - dy2.food, shields: absY.shields - dy2.shields, trade: absY.trade - dy2.trade };
                // TILE-SWAP-ZERO (QA #124): "±0" like the city's per-turn line; a swap that changes
                // nothing says "no change" rather than "0 food 0 shields 0 trade".
                const same = YK.every(([k]) => gain[k] === 0);
                const shown = same ? [] : YK.filter(([k]) => absY[k] !== 0 || dy2[k] !== 0);
                const sgn = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');
                gainHtml = shown.map(([k, icon]) => `<span class="cg-yp">${sgn(gain[k])}${ico(icon)}</span>`).join(' ') || '<span class="cg-yp">no change</span>';
                gainText = shown.map(([k, , word]) => `${sgn(gain[k])} ${word === 'shield' ? nounFor(Math.abs(gain[k]), word) : word}`).join(' ') || 'no change';
                tail = `, replaces ${escAttr(capitalizeTerrain(dt.terrain))} (${yieldPhrase(dy2, false)})`;
                tailText = `, replaces ${capitalizeTerrain(dt.terrain)} (${yieldWords(dy2, false)})`;
              }
            } else if (preview.fromSpecialist) {
              tail = `, your ${specName(preview.fromSpecialist)} goes back to work`;
              tailText = tail;
            } else {
              tail = ', uses an idle citizen';
              tailText = tail;
            }
            actionHtml = `<b>Work this tile:</b> ${gainHtml || yieldPhrase(gain, true)}${tail}`;
            actionText = `Work this tile: ${gainText || yieldWords(gain, true)}${tailText}`;
            confirmLabel = 'Work this tile';
          } else {
            actionHtml = 'No citizen can be moved here right now.';
            actionText = 'No free citizen';
          }
          const d = preview.delta;
          const chip = (n: number, inner: string, testid: string) =>
            `<span class="cg-chip ${n > 0 ? 'is-pos' : n < 0 ? 'is-neg' : 'is-zero'}" data-testid="${testid}">${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)}${inner}</span>`;
          if (preview.action !== 'none') {
            const extra = [
              d.luxuries ? chip(d.luxuries, ' lux', 'net-lux') : '',
              d.gold ? chip(d.gold, ' gold', 'net-gold') : '',
              d.science ? chip(d.science, ' sci', 'net-sci') : '',
            ].join('');
            netHtml = `<div class="cg-d-net"><span class="cg-d-net-l">City per turn</span>${chip(d.food, ico('food'), 'net-food')}${chip(d.shields, ico('shield'), 'net-shields')}${chip(d.trade, ico('trade'), 'net-trade')}${extra}</div>`;
          }
        }
        const yieldsHtml =
          state === 'fog'
            ? ''
            : `<div class="cg-d-yields" aria-label="Tile yields">${YK.map(
                ([k, icon]) => `<span class="cg-y ${absY[k] ? '' : 'is-zero'}">${ico(icon)}<b>${absY[k]}</b></span>`
              ).join('')}<span class="cg-d-state cg-st-${state}">${escAttr(stateChip[state])}</span></div>`;
        const tipInner = `<div class="cg-d-head">${label}</div>${yieldsHtml}<div class="cg-d-action" data-testid="tile-action">${actionHtml}</div>${netHtml}`;
        const tip = `<span class="tile-tip" role="tooltip" data-testid="tile-tip" data-confirm="${escAttr(confirmLabel)}">${tipInner}</span>`;
        const isFocus = !!focus && focus.dx === dx && focus.dy === dy;
        if (isFocus) focusTip = tipInner;
        const actionable = tipAction !== 'none';
        const cls = [
          'mini-cell',
          `terrain-${t.terrain}`,
          isCity ? 'is-city' : actionable ? 'clickable' : 'is-inert',
          isWorked || isCity ? 'worked' : 'idle',
          `cg-${state}`,
          isFocus ? 'is-focus' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const plainYield = `${absY.food} food, ${plural(absY.shields, 'shield')}, ${absY.trade} trade`;
        const aria = escAttr(
          state === 'fog' ? `Unexplored tile. ${actionText}` : `${tilePlainText(t)} — ${plainYield}. ${actionText}`
        );
        miniCells += `<button type="button" class="${cls}" style="${cellStyle}" data-testid="worked-tile" data-state="${state}" data-dx="${dx}" data-dy="${dy}" data-action="${tipAction}" aria-label="${aria}">${tip}</button>`;
        // — Yield pips: one icon per point, grouped; a count from 4 up —
        if (state !== 'fog') {
          const groups = YK.filter(([k]) => absY[k] > 0).map(([k, icon]) => ({ icon, n: absY[k] }));
          if (groups.length) {
            // One icon per point while the row fits inside the diamond's middle band
            // (~tw·0.7, at most five icons); otherwise every type goes compact: icon + count.
            const numW = 9;
            const gap = 3;
            const fitW = radiusTw * (isCity ? 0.55 : 0.7);
            const minStep = 9;
            const pipBase = groups.reduce((a, gp) => a + 16 + (gp.n >= 4 ? numW : 0), 0) + gap * (groups.length - 1);
            const pipExtra = groups.reduce((a, gp) => a + (gp.n >= 4 ? 0 : gp.n - 1), 0);
            const pipCount = groups.reduce((a, gp) => a + (gp.n >= 4 ? 1 : gp.n), 0);
            const compactPips = pipCount > 5 || pipBase + pipExtra * minStep > fitW;
            const counted = (n: number) => n >= 4 || (compactPips && n >= 2);
            const base = groups.reduce((a, gp) => a + 16 + (counted(gp.n) ? numW : 0), 0) + gap * (groups.length - 1);
            const extra = groups.reduce((a, gp) => a + (counted(gp.n) ? 0 : gp.n - 1), 0);
            const step = extra ? Math.max(minStep, Math.min(11, Math.floor((fitW - base) / extra))) : 0;
            const rowW = base + extra * step;
            const kind = isCity ? 'is-center' : isWorked ? 'is-worked' : 'is-ghost';
            const rowTop = isCity ? py + radiusTh * 0.5 - 19 : py - 7;
            const inner = groups
              .map((gp) =>
                counted(gp.n)
                  ? `<span class="cg-g">${ico(gp.icon, 'cg-pip')}<span class="cg-n">${gp.n}</span></span>`
                  : `<span class="cg-g" style="--cg-step:${step - 16}px">${Array.from({ length: gp.n }, () => ico(gp.icon, 'cg-pip')).join('')}</span>`
              )
              .join('');
            const face = '';
            pipGroups += `<div class="cg-pips ${kind}${isFocus ? ' is-preview' : ''}" data-testid="tile-pips" data-dx="${dx}" data-dy="${dy}" aria-hidden="true">${face}<div class="cg-row" style="left:${Math.round(px - rowW / 2)}px;top:${Math.round(rowTop)}px;width:${rowW}px">${inner}</div></div>`;
          }
        }
      }
    }
    // Summary strip: land totals + who is working.
    ensureSpecialistsShape(city);
    const nWorking = coerceCityArray(city, 'worked').length;
    const specBits = (['entertainer', 'taxman', 'scientist'] as const)
      .filter((k) => city.specialists[k] > 0)
      .map((k) => `${city.specialists[k]} ${k === 'taxman' && city.specialists[k] > 1 ? 'taxmen' : city.specialists[k] > 1 ? `${k}s` : k}`);
    const idleNow = idleCitizens(city);
    if (idleNow > 0) specBits.push(`${idleNow} idle`);
    const showAll = this.cityShowAllYields;
    const gridSummary = `<div class="cg-head" data-testid="citygrid-summary">
        <span class="cg-tot" title="Food, shields and trade from the worked land (before waste and corruption)">
          <span class="cg-y">${ico('food')}<b>${landTotal.food}</b></span><span class="cg-y">${ico('shield')}<b>${landTotal.shields}</b></span><span class="cg-y">${ico('trade')}<b>${landTotal.trade}</b></span>
          <span class="cg-tot-l">from land</span>
        </span>
        <span class="cg-cit" data-testid="citygrid-citizens">${nWorking} of ${city.size} citizen${city.size === 1 ? '' : 's'} working${specBits.length ? ` · ${specBits.join(' · ')}` : ''}</span>
        <button type="button" class="cg-showall" data-testid="btn-show-all-yields" aria-pressed="${showAll}">${showAll ? 'Hide unworked yields' : 'Show all yields'}</button>
      </div>`;
    const touchFirst = window.matchMedia?.('(hover: none)').matches ?? false;
    const gridHint = touchFirst
      ? 'Tap a tile to see what it gives, then tap again (or Confirm) to work it or free it.'
      : 'Hover a tile to see what it gives. Click to work it or free it.';
    const detailDefault = `<div class="cg-d-hint">${gridHint}</div><div class="cg-d-legend"><span class="cg-leg cg-leg-worked"></span>worked <span class="cg-leg cg-leg-locked"></span>other city <span class="cg-leg cg-leg-blocked"></span>can’t work</div>`;

    ensureSpecialistsShape(city);
    const idle = idleCitizens(city);
    const specs = city.specialists;
    const specFaces: string[] = [];
    for (let i = 0; i < specs.entertainer; i++) {
      specFaces.push(
        `<button type="button" class="citizen-face specialist" data-testid="spec-entertainer" data-spec="entertainer" title="Entertainer (+1 happy) — click to cycle" aria-label="Entertainer">
          <img src="${citizenSrc('entertainer', this.game)}" alt="entertainer" width="16" height="16" />
        </button>`
      );
    }
    for (let i = 0; i < specs.taxman; i++) {
      specFaces.push(
        `<button type="button" class="citizen-face specialist" data-testid="spec-taxman" data-spec="taxman" title="Taxman (+3 gold) — click to cycle" aria-label="Taxman">
          <img src="${citizenSrc('taxman', this.game)}" alt="taxman" width="16" height="16" />
        </button>`
      );
    }
    for (let i = 0; i < specs.scientist; i++) {
      specFaces.push(
        `<button type="button" class="citizen-face specialist" data-testid="spec-scientist" data-spec="scientist" title="Scientist (+3 science) — click to cycle" aria-label="Scientist">
          <img src="${citizenSrc('scientist', this.game)}" alt="scientist" width="16" height="16" />
        </button>`
      );
    }
    // play82: the buttons work straight away; with no idle citizen they take one off the
    // poorest worked tile (assignSpecialistFromLand → toggleWorkedTile).
    const canSpec = idle > 0 || coerceCityArray(city, 'worked').length > 0;
    const specTitle = (who: string, gain: string) =>
      idle > 0 ? `Make an idle citizen ${aOrAn(who.toLowerCase())} (${gain})` : `${who} (${gain}): takes a citizen off the poorest worked tile`;
    const specialistHtml = `
      <div class="specialist-row" data-testid="specialist-row" title="Ent / Tax / Sci take a citizen off the poorest worked tile; click a face to cycle it">
        ${specFaces.join('') || '<span class="muted">No specialists</span>'}
        <span class="specialist-actions">
          <button type="button" data-testid="btn-add-entertainer" ${canSpec ? '' : 'disabled'} title="${specTitle('Entertainer', '+2 luxuries')}">
            <img class="pix-icon" src="${citizenSrc('entertainer', this.game)}" alt="" width="16" height="16" /> Ent
          </button>
          <button type="button" data-testid="btn-add-taxman" ${!canSpec || city.size < 5 ? 'disabled' : ''} title="${city.size < 5 ? 'Taxmen need a city of size 5+' : specTitle('Taxman', '+3 gold')}">
            <img class="pix-icon" src="${citizenSrc('taxman', this.game)}" alt="" width="16" height="16" /> Tax
          </button>
          <button type="button" data-testid="btn-add-scientist" ${!canSpec || city.size < 5 ? 'disabled' : ''} title="${city.size < 5 ? 'Scientists need a city of size 5+' : specTitle('Scientist', '+3 science')}">
            <img class="pix-icon" src="${citizenSrc('scientist', this.game)}" alt="" width="16" height="16" /> Sci
          </button>
        </span>
        <span class="muted specialist-label" data-testid="specialist-idle">${idle} idle · ${plural(specialistCount(city), 'specialist')}</span>
      </div>`;

    const uniqueBldIds = [...new Set(cityBuildings)];
    const maintCost = cityBuildingMaintenance(city, false, civ);
    const soldToday = city.soldTurn === g.turn;
    const bldList = uniqueBldIds.length
      ? uniqueBldIds
          .map((id) => {
            const b = BUILDINGS.find((x) => x.id === id);
            const name = b?.name ?? id;
            const wonder = b?.wonder ? ' wonder' : '';
            const maint = b?.maintenance ?? 0;
            const effect = b?.effect ?? '';
            const icon = b?.wonder
              ? `<span class="bld-icon wonder-art" style="${this.buildingIconStyle(id, 32)}"></span>`
              : `<span class="bld-icon" data-bld="${id}" style="${this.buildingIconStyle(id, 32)}"></span>`;
            const sellable = canSellBuilding(id);
            const refund = sellBuildingRefund(id);
            const sellBtn = sellable
              ? `<button type="button" class="bld-sell" data-sell="${id}" data-testid="btn-sell-${id}" ${soldToday ? 'disabled' : ''} title="${soldToday ? 'One improvement per city may be sold each turn' : `Sell for ${refund} gold`}">Sell</button>`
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

    const unitIconStyle = (typeId: string): string => this.unitSpriteStyle(typeId, 32, city.civId);
    // BUILD-LIST-1T-AFTER-BUY: each row counts the shields switching to it would really keep
    // (category penalty; a purchase made this turn stays with the bought item).
    // b186 QUEUE-ETA-MISMATCH: one calculation for "turns until built" in a queue: the
    // current build's remaining shields plus every queued cost up to and including this one,
    // at the city's rate. The catalog row of a queued item and its queue row both use it
    // (Library read 13t in the list but 40 turns in the queue).
    const cumTurns = (shieldsNeeded: number): number | null => (perTurn <= 0 ? null : Math.max(1, Math.ceil(shieldsNeeded / perTurn)));
    const queuedEtaTurns = (id: string): number | null => {
      const q = Array.isArray(city.queue) ? city.queue : [];
      const i = q.indexOf(id);
      const coin = (x: string | null | undefined) => !!x && !!BUILDINGS.find((b) => b.id === x)?.coinage;
      if (i < 0 || coin(city.production) || q.slice(0, i).some(coin)) return null;
      let need = Math.max(0, prodCost - shields);
      for (let j = 0; j <= i; j++) need += g.prodCost(q[j]!);
      return cumTurns(need);
    };
    const etaForCost = (cost: number, id?: string): string => {
      // COINAGE-ETA: Coinage never completes (shields → gold every turn).
      if (id && BUILDINGS.find((b) => b.id === id)?.coinage) return '—';
      // BOUGHT-ETA-INFINITE: the bought build completes at turn end, whatever the rate.
      if (id === city.production && readyNow) return 'next turn';
      if (id && id !== city.production) {
        const qn = queuedEtaTurns(id);
        if (qn !== null) return `${qn}t`;
      }
      const have = id && id !== city.production ? g.productionSwitchPreview(city, id).shields : shields;
      const remain = Math.max(0, cost - have);
      if (remain === 0) return '1t';
      if (perTurn <= 0) return '∞';
      return `${Math.max(1, Math.ceil(remain / perTurn))}t`;
    };
    const foodProducedPct = grossFood > 0 ? Math.min(100, Math.floor((grossFood / Math.max(grossFood, eaten, 1)) * 100)) : 0;
    const foodEatenPct = grossFood > 0 ? Math.min(100, Math.floor((foodConsumed / Math.max(grossFood, eaten, 1)) * 100)) : 0;
    const foodChips = '';
    const shieldChips = disorder
      ? '<span class="yield-chip yield-chip-bad" data-testid="shield-chip-disorder">frozen</span>'
      : '';
    const corruptionLine =
      (yld.corruption > 0
        ? `<div class="ledger-sub muted" data-testid="yield-corruption">Trade lost to corruption −${yld.corruption}</div>`
        : '') +
      ((yld.routeTrade ?? 0) > 0
        ? `<div class="ledger-sub muted" data-testid="yield-route-trade">Trade routes +${yld.routeTrade}</div>`
        : '');
    const wasteLine =
      (yld.waste ?? 0) > 0 ? `<span class="muted" data-testid="yield-waste">· waste −${yld.waste}</span>` : '';
    // PLAY86 (UPKEEP-ETA-UNEXPLAINED): unit upkeep is taken from the shields right here.
    const upkeepSh = Math.max(0, yld.upkeepShields ?? 0);
    const upkeepTip = escAttr(
      `Units supported by ${city.name} cost ${upkeepSh} ${nounFor(upkeepSh, 'shield')} a turn (see Supported units). Rehome or disband units, or work more shield tiles.`
    );
    const upkeepLine = upkeepSh
      ? `<span class="muted" data-testid="yield-upkeep" title="${upkeepTip}">(${yld.shields + upkeepSh} − ${upkeepSh} unit upkeep)</span>`
      : '';
    // LAST-DEFENDER-NO-WARNING: a shortfall says what End Turn will do (Game.cityUpkeepPlan,
    // the plan processCity follows), the undefended case included, even in disorder.
    const upkeepPlan = this.upkeepPlanFor(city);
    const upkeepPlanLine = upkeepPlan?.deficit ? g.upkeepPlanText(city, upkeepPlan) : '';
    const upkeepHint = upkeepPlanLine
      ? `<p class="city-upkeep-hint${upkeepPlan!.undefended ? ' city-upkeep-hint--undefended' : ''}" data-testid="upkeep-hint" data-undefended="${upkeepPlan!.undefended ? '1' : '0'}" title="${upkeepTip}">⚠ ${escAttr(upkeepPlanLine)}</p>`
      : upkeepSh && !disorder && yld.shields <= 0
        ? `<p class="city-upkeep-hint" data-testid="upkeep-hint" title="${upkeepTip}">⚠ ${escAttr(g.upkeepAtRiskText(city) || 'Unit upkeep uses all shields')}</p>`
        : '';

    // Pollution chance, commodities and trade routes (Civ II city screen readouts).
    const pollutionPct = cityPollution(city, Math.max(0, yld.shields + (yld.upkeepShields ?? 0)), civ, {
      verdant: g.hasWonder(civ.id, 'verdant'),
      cleanPower: city.buildings.includes('factory') && hooverPowers(city, civ, g.map, g.cities),
    }).total;
    const knownGood = (id: string) => commodityKnown(Array.isArray(civ.techs) ? civ.techs : [], id);
    const supplies = citySupplies(city, g.map).filter(knownGood).map(commodityName).join(', ');
    const demands = cityDemands(city, g.map).filter(knownGood).map(commodityName).join(', ');
    const routeList = routesOf(city, g.cities)
      .map((r) => {
        const other = g.cities.find((c) => c.id === r.partnerId);
        return other ? `${other.name} (+${g.routeValue(city, other)})` : '';
      })
      .filter(Boolean)
      .join(', ');
    // Celebration indicator + happiness breakdown (why citizens are unhappy)
    const govNow = civ.anarchyTurns > 0 ? null : getGovernment(civ.government);
    // FOOD-WLTKD-WORDING: while celebrating, the rapture line says what the engine will do
    // next turn (Game.raptureOutlook) instead of always promising "+1".
    // CELEBRATION-HINT-AT-ZERO-FOOD: the "what a celebration would do" hint asks the same
    // outlook as if the city were celebrating, so 0 net food never promises "+1".
    const rapture = govNow?.raptureGrow ? g.raptureOutlook(city, foodPerTurn, disorder, { ifCelebrating: true }) : null;
    const blockerName = growthBlocker(city) === 'sewer' ? 'a Sewer System' : 'an Aqueduct';
    const but = city.celebrating ? 'celebrating, but ' : '';
    const raptureText = !rapture
      ? 'grows +1 each turn (rapture)'
      : rapture.reason === 'grows'
        ? city.celebrating
          ? 'grows +1 next turn (rapture)'
          : 'grows +1 each turn (rapture)'
        : rapture.reason === 'no-surplus'
          ? `${but}no growth: rapture needs +1 food (now ${foodPerTurn >= 0 ? `+${foodPerTurn}` : foodPerTurn})`
          : rapture.reason === 'would-starve'
            ? `${but}cannot grow: one more citizen would starve (${rapture.grownFood} food / turn)`
            : rapture.reason === 'capped'
              ? `${but}cannot grow: needs ${blockerName}`
              : rapture.reason === 'small'
                ? `${city.celebrating ? 'celebrating; ' : ''}rapture growth starts at size 3`
                : 'no growth in civil disorder';
    const celebEffect = !govNow
      ? 'none under Anarchy'
      : govNow.raptureGrow
        ? raptureText
        : govNow.celebrationTrade
          ? '+1 trade on trade tiles'
          : govNow.celebrationLiftsPenalty
            ? 'no tile penalty'
            : 'no bonus';
    const celebTitle = celebrationName(civ);
    const needHappy = Math.ceil(city.size / 2) - city.happy;
    // CELEBRATION-HINT-NESTED-PARENS: the hint gives the effect as its own sentence
    // ("… needed. Effect: grows +1 each turn (rapture).") instead of nesting it in parentheses.
    const celebHtml = city.celebrating
      ? `<div class="celeb-banner" data-testid="city-celebration">${glyph('star')}<span><strong>${celebTitle}!</strong> ${celebEffect}</span></div>`
      : city.size >= 3 && govNow
        ? `<div class="celeb-hint muted" data-testid="city-celebration-hint">Celebration: ${needHappy > 0 ? `${needHappy} more happy` : 'enough happy'}${city.unhappy > 0 ? ` and ${city.unhappy} fewer unhappy` : ''} needed. Effect: ${celebEffect}.</div>`
        : '';
    const mood = g.cityMoodBreakdown(city);
    const face = (kind: 'happy' | 'content' | 'unhappy', n: number) =>
      n > 0
        ? `<span class="mood-face mood-${kind}"><img class="pix-icon" src="${citizenSrc(kind, g)}" alt="${kind}" width="16" height="16" />${n}</span>`
        : '';
    const ctxBits: string[] = [];
    ctxBits.push(`Content limit ${mood.ctx.contentBase}${mood.ctx.empirePenalty ? ` − ${mood.ctx.empirePenalty} (empire of ${plural(cities.filter((c) => c.civId === civ.id).length, 'city', 'cities')})` : ''}`);
    if (mood.luxuries > 0) ctxBits.push(`${mood.luxuries} luxuries`);
    if ((city.angry ?? 0) > 0) ctxBits.push(`${city.angry} angry`);
    if (mood.ctx.militaryUnhappy > 0) ctxBits.push(`${mood.ctx.militaryUnhappy} unhappy from units abroad`);
    if (mood.ctx.martialLaw > 0) ctxBits.push(`martial law −${mood.ctx.martialLaw}`);
    const moodRows = mood.steps
      .map(
        (st) => `<li class="mood-step mood-step-${st.id}" data-testid="mood-step-${st.id}"><span class="mood-label">${escAttr(st.label)}</span><span class="mood-faces">${face('happy', st.happy)}${face('content', st.content)}${face('unhappy', st.unhappy)}</span></li>`
      )
      .join('');
    const moodOpen = this.moodOpen || city.unhappy > 0 || isInDisorder(city);
    const moodHtml = `<details class="mood-breakdown" data-testid="mood-breakdown"${moodOpen ? ' open' : ''}>
        <summary>Why this mood? <span class="muted">${escAttr(ctxBits.join(' · '))}</span></summary>
        <ol class="mood-steps">${moodRows}</ol>
      </details>`;

    // Build queue
    const queue = Array.isArray(city.queue) ? city.queue : [];
    // QUEUE-AFTER-COINAGE-ETA: Coinage never completes, so whatever waits behind it (current
    // build, or a Coinage entry earlier in the queue) has no turn count: it waits.
    const isCoinage = (id: string | null | undefined) => !!id && !!BUILDINGS.find((b) => b.id === id)?.coinage;
    const coinageWait = (i: number): boolean => isCoinage(city.production) || queue.slice(0, i).some(isCoinage);
    const queueHtml = `<div class="queue-box" data-testid="city-queue">
        <div class="queue-head">${glyph('queue')} Queue <span class="muted">${queue.length}/${GameClass.QUEUE_MAX}</span>${queue.length ? `<button type="button" class="queue-clear" data-queue-clear data-testid="btn-queue-clear">Clear</button>` : ''}</div>
        ${
          queue.length
            ? `<ol class="queue-list">${queue
                .map(
                  (id, i) => `<li data-testid="queue-item">
                    <span class="queue-name">${escAttr(UNIT_TYPES.find((u) => u.id === id)?.name ?? BUILDINGS.find((b) => b.id === id)?.name ?? id)}</span>
                    <span class="muted queue-cost">${coinageWait(i) ? 'waits' : g.prodCost(id)}</span>
                    <button type="button" data-queue-up="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>${glyph('up')}</button>
                    <button type="button" data-queue-del="${i}" aria-label="Remove">${glyph('close')}</button>
                  </li>`
                )
                .join('')}</ol>`
            : `<div class="muted queue-empty">Tap <strong>+</strong> beside an item to queue it after ${escAttr(prodName)}${coinage ? ` (${COINAGE_QUEUE_NOTE})` : ''}.</div>`
        }
      </div>`;
    const spaceLink = (() => {
      const part = prodId ? BUILDINGS.find((b) => b.id === prodId)?.spacePart : undefined;
      const st = g.spaceshipStatus(city.civId);
      return part || (st.raceOpen && st.nextPart && g.cityCanProduce(city, st.nextPart))
        ? `<button type="button" class="advisor-deep-link space-link" data-testid="btn-city-space">${glyph('space')} Spaceship…</button>`
        : '';
    })();

    // CANT-SUPPORT-PICKER-REAL (b206): the city screen's catalogue (Change) is the real path
    // QA hit: a city whose shields cannot carry one more unit opens it on Buildings (buildings
    // never need unit support), and its Units tab says so with a way out.
    const catUnitsUnsupported = (list: string[]) => list.length > 0 && list.every((id) => !!g.unitSupportWarning(city, id));
    const catalogList = (() => {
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
                    extraClass = '',
                    note = '',
                    locked = false,
                    noteTip = ''
                  ) => {
                    const active = city.production === id ? ' active' : '';
                    const tip = escAttr(blurb ? `${name} — ${blurb}${note ? ` — ${noteTip || note}` : ''}` : name);
                    const queued = (city.queue ?? []).includes(id);
                    // QUEUE-DUPLICATE-IMPROVEMENT: an improvement / wonder already current, queued
                    // or built is greyed out (a tap says why); units queue any number of times.
                    // LOCKED-ITEM-PLUS-MISLEADING: a locked row (Needs Factory, coast, an advance…)
                    // greys its + too, with the specific reason as tooltip and tap toast.
                    const qBlock = g.queueRefusal(city, id);
                    const qTitle = qBlock ?? (coinage ? `Add ${name} to the build queue (Coinage never finishes; change the build to start it)` : `Add ${name} to the build queue`);
                    return `<div class="prod-item"><button type="button" data-prod="${id}" class="prod-row${extraClass}${active}" title="${tip}" data-testid="prod-row-${id}"${locked ? ' disabled aria-disabled="true"' : ''}>
                      <span class="prod-icon">${iconHtml}</span>
                      <span class="prod-meta">
                        <span class="prod-name">${name}</span>
                        ${blurb ? `<span class="prod-sub muted">${escAttr(blurb)}</span>` : ''}
                        ${note ? `<span class="prod-note"${noteTip ? ` title="${escAttr(noteTip)}" data-testid="prod-support-flag-${id}"` : ''}>${escAttr(note)}</span>` : ''}
                      </span>
                      <span class="prod-cost cost">(${cost})</span>
                      <span class="prod-eta" data-testid="prod-eta-${id}">${etaForCost(cost, id)}</span>
                    </button><button type="button" class="pedia-help prod-help" data-pedia-open="${id}" data-testid="prod-help-${id}" title="${escAttr(name)} in the Civilopedia" aria-label="Civilopedia: ${escAttr(name)}">?</button><button type="button" class="prod-queue-add${queued ? ' queued' : ''}${qBlock ? ' is-blocked' : ''}" data-enqueue="${id}" data-testid="enqueue-${id}" title="${escAttr(qTitle)}" aria-label="Queue ${escAttr(name)}"${qBlock ? ` aria-disabled="true" data-queue-block="${escAttr(qBlock)}"` : ''}>+</button></div>`;
                  };
                  const unitBtns = units
                    .map((id) => {
                      const u = UNIT_TYPES.find((x) => x.id === id)!;
                      const icon = `<span class="prod-unit-sprite" style="${unitIconStyle(id)}"></span>`;
                      const blurb = `Att ${u.attack} · Def ${u.defense} · Mov ${u.moves}`;
                      // BUY-UNSUPPORTABLE-UNIT: flag a unit this city could not support once
                      // built (the reason in the tooltip; choosing it shows it on the city screen).
                      const sup = g.unitSupportWarning(city, id);
                      return prodRow(id, u.name, u.cost, icon, blurb, sup ? ' prod-unsupported' : '', sup ? (/ 0 shields a turn left /.test(sup) ? '⚠ Leaves 0 shields' : "⚠ Can't support") : '', false, sup);
                    })
                    .join('');
                  const bldOnly0 = buildings.filter((id) => !BUILDINGS.find((b) => b.id === id)?.wonder);
                  // IDLE-COINAGE (b224): an idle city sees Coinage first, not buried at the bottom.
                  // COINAGE-ZERO-FIRST (b228): only when it would make gold (not '+0 gold/turn').
                  const bldOnly = !city.production && bldOnly0.includes('coinage') && g.cityNetShields(city, g.cityYield(city), 'coinage') > 0 ? ['coinage', ...bldOnly0.filter((id) => id !== 'coinage')] : bldOnly0;
                  const wonderOnly = buildings.filter((id) => {
                    const b = BUILDINGS.find((x) => x.id === id);
                    // WONDER-LOST-OFFERED (b230): a wonder lost with its city is gone for good.
                    return b?.wonder && !worldWonders.has(id) && !g.lostWonders?.includes(id);
                  });
                  // "Needs X" / "does nothing here yet" hints (audit A3: University in a city
                  // without a Library wasted shields). Missing prerequisites lock the row.
                  const workedHere = workedTiles(city, g.map);
                  const idleHint = (id: string): string => {
                    if (id === 'supermarket' && !workedHere.some((t) => t.improvement === 'farmland')) return 'Does nothing yet: no farmland worked here';
                    if (id === 'superhighways' && !workedHere.some((t) => t.road || t.rail)) return 'Does nothing yet: no road tiles worked here';
                    if ((id === 'harbor' || id === 'offshore_platform') && !workedHere.some((t) => t.terrain === 'ocean')) return 'Does nothing yet: no ocean tiles worked here';
                    return '';
                  };
                  const bldBtns = bldOnly
                    .map((id) => {
                      const b = BUILDINGS.find((x) => x.id === id)!;
                      const icon = `<span class="bld-icon prod-bld-icon" data-bld="${id}" style="${this.buildingIconStyle(id, 32)}"></span>`;
                      const needs = b.needs && !cityBuildings.includes(b.needs) ? BUILDINGS.find((x) => x.id === b.needs)?.name ?? b.needs : '';
                      if (needs) return prodRow(id, b.name, b.cost, icon, this.buildingBlurb(city, id), ' prod-locked', `Needs ${needs}`, true);
                      const hint = idleHint(id);
                      return prodRow(id, b.name, b.cost, icon, this.buildingBlurb(city, id), hint ? ' prod-idle' : '', hint);
                    })
                    .join('');
                  // Who else is racing for each wonder (own cities, and rivals we have an embassy with)
                  const pid = g.config.playerCivId;
                  const racers = (id: string) =>
                    g.cities
                      .filter(
                        (c) =>
                          c.id !== city.id &&
                          c.production === id &&
                          (c.civId === pid || g.playerCiv.embassies.includes(c.civId))
                      )
                      .map((c) => {
                        const pct = Math.min(99, Math.floor((c.shields / Math.max(1, g.prodCost(id))) * 100));
                        return c.civId === pid ? `also in ${c.name} (${pct}%)` : `${CIVS[c.civId]?.name ?? 'Rival'} building in ${c.name} (${pct}%)`;
                      })
                      .join('; ');
                  const wonderBtns = wonderOnly
                    .map((id) => {
                      const b = BUILDINGS.find((x) => x.id === id)!;
                      const icon = `<span class="bld-icon wonder-art prod-wonder-icon" style="${this.buildingIconStyle(id, 32)}"></span>`;
                      const effect = (b.effect || '').replace(/^Wonder:\s*/, '');
                      const r = racers(id);
                      const obs = this.wonderObsoleteNote(city.civId, id);
                      return prodRow(id, b.name, b.cost, icon, effect, ` prod-wonder${r ? ' contested' : ''}${obs ? ' prod-obsolete' : ''}`, [obs, r ? `⚑ ${r}` : ''].filter(Boolean).join(' · '));
                    })
                    .join('');
                  const builtKnown = BUILDINGS.filter((b) => b.wonder && worldWonders.has(b.id))
                    .map((b) => {
                      const holder = g.cities.find((c) => c.buildings.includes(b.id));
                      const known = holder && (holder.civId === pid || tileAt(g.map, holder.x, holder.y)?.explored[pid]);
                      return `<li><strong>${b.name}</strong> <span class="muted">${known ? `${holder!.name} · ${CIVS[holder!.civId]?.name ?? ''}` : 'somewhere in the world'}</span></li>`;
                    })
                    .join('') + (g.lostWonders ?? []).map((id) => `<li data-testid="wonder-lost-${id}"><strong>${BUILDINGS.find((x) => x.id === id)?.name ?? id}</strong> <span class="muted">lost when its city was destroyed; it can never be rebuilt</span></li>`).join('');
                  const wondersBuilt = builtKnown
                    ? `<div class="wonders-built" data-testid="wonders-built"><div class="section-title">Already built</div><ul>${builtKnown}</ul></div>`
                    : '';
                  // BUILD-LIST-1T-AFTER-BUY: say what switching does to this turn's purchase.
                  const bought = g.purchaseThisTurn(city);
                  // BUY-SWITCH-PENALTY-WORDING: what this tab's items would really keep — a
                  // category change (e.g. building → unit) halves the pre-purchase box.
                  const tabIds = this.cityProdTab === 'units' ? units : this.cityProdTab === 'wonders' ? wonderOnly : bldOnly;
                  const rep = bought ? tabIds.find((id) => id !== bought.prod && !BUILDINGS.find((b) => b.id === id)?.coinage) : undefined;
                  const repSw = rep ? g.productionSwitchPreview(city, rep) : null;
                  const keeps =
                    bought && repSw?.penalty
                      ? `keeps ${repSw.shields} of the ${plural(repSw.from, 'shield')} from before it (category change halves them)`
                      : `keeps the ${plural(bought?.shields ?? 0, 'shield')} from before it`;
                  const boughtNote = bought
                    ? `<p class="prod-bought-note muted" data-testid="prod-bought-note">Bought this turn: switching cancels the purchase (${bought.gold} gold back) and ${keeps}.</p>`
                    : '';
                  if (this.cityProdTabFor !== city.id) {
                    this.cityProdTabFor = city.id;
                    if (this.cityProdTab === 'units' && bldOnly.length && !UNIT_TYPES.some((u) => u.id === city.production) && catUnitsUnsupported(units)) this.cityProdTab = 'buildings';
                    // FIRST-OPEN-TAB (b208): a city building an improvement or wonder opens on that
                    // tab, not on the Units tab left over from the last city.
                    else if (city.production && wonderOnly.includes(city.production)) this.cityProdTab = 'wonders';
                    else if (city.production && bldOnly.includes(city.production)) this.cityProdTab = 'buildings';
                  }
                  const noSup = catUnitsUnsupported(units)
                    ? `<p class="muted prod-no-support" data-testid="city-no-support">No unit here can be supported by ${escAttr(city.name)}; buildings need no upkeep. <button type="button" class="btn btn--secondary btn--sm" data-prod-tab="buildings" data-testid="city-no-support-buildings">Show Buildings</button></p>`
                    : '';
                  if (this.cityProdTab === 'units') return boughtNote + noSup + (unitBtns || '<span class="muted">No units</span>');
                  if (this.cityProdTab === 'wonders') return boughtNote + (wonderBtns || '<span class="muted">No wonders available</span>') + wondersBuilt;
                  return boughtNote + (bldBtns || '<span class="muted">No buildings</span>');
                })();
    const supportHtml =
                  supportRows.length
                    ? supportRows
                        .map(({ unit: u, shield, food }) => {
                          const ut = UNIT_TYPES.find((x) => x.id === u.typeId);
                          const name = ut?.name ?? u.typeId;
                          const here = u.x === city.x && u.y === city.y;
                          const where = here ? 'in city' : `${plural(cheb(g.map, u.x, u.y, city.x, city.y), 'tile')} away`;
                          const cost = [shield ? `${shield} shield${shield === 1 ? '' : 's'}` : '', food ? `${food} food` : ''].filter(Boolean).join(' · ') || 'free';
                          // SUPPORTED-UNIT-ROW-NOT-CLICKABLE: a row is a button — show the unit on the map.
                          return `<li class="support-unit-item" data-testid="support-unit"><button type="button" class="support-unit-row" data-support-unit="${u.id}" title="${escAttr(`${name} — ${where} — upkeep ${cost}. Show on the map`)}" aria-label="${escAttr(`Show ${name} on the map, ${where}, upkeep ${cost}`)}">
                            <span class="prod-unit-sprite support-unit-ico" style="${unitIconStyle(u.typeId)}"></span>
                            <span class="support-name">${name}${u.veteran ? '<span class="vet-star">★</span>' : ''}<span class="muted support-where">${where}</span></span>
                            <span class="support-cost${shield || food ? ' paid' : ''}">${cost}</span>
                          </button></li>`;
                        })
                        .join('')
                    : `<li class="city-empty">${glyph('military')}<span>This city supports no units.</span></li>`;
    // ——— City screen v2 (DIRECTION §10, tasks 19–21): one DOM, two layouts ———
    // Desktop (≥ 1100 wide): Growth · Trade · Citizens · Garrison ‖ land + town ‖ Building · Then ·
    // Improvements. Narrower: land on top, text tabs (Production · Citizens · Buildings · Units) and a
    // sticky Change / Buy dock. Sections carry data-tab; CSS picks what shows where.
    const pctOf = (a: number, b: number) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
    const capCity = cap && cap.id !== city.id ? cap : null;
    // COASTAL-LABEL: "Inland (near water)" read as a contradiction beside visible water. Coastal
    // (Harbor, ships) needs ocean on one of the 8 adjacent tiles, as in Civ2; say what is near.
    const coastal = isCoastal(g.map, city.x, city.y);
    const oceanInReach = !coastal && hasOceanInWorkRadius(g.map, city.x, city.y);
    const onRiver = !!g.map.tiles[city.y]?.[city.x]?.river;
    const coastWord = coastal
      ? 'Coastal port'
      : oceanInReach
        ? `Inland (ocean 2 tiles away${onRiver ? ', on a river' : ''})`
        : onRiver
          ? 'Inland (on a river)'
          : 'Inland';
    const coastTitle = coastal
      ? 'Ocean touches the city: it can build a Harbor and ships.'
      : 'Not coastal: no ocean on the 8 tiles around the city, so no Harbor or ships.';
    const metaBits = [
      city.civId === pid ? governmentLabel(civ) : civDef.name,
      cap && cap.id === city.id ? 'capital' : capCity ? `${Math.round(dist)} tile${Math.round(dist) === 1 ? '' : 's'} from ${escAttr(capCity.name)}` : '',
    ].filter(Boolean);
    // CITY-HEADER-GROWTH-ETA: the header reads the same outlook as the Growth box (rapture
    // next turn, the Aqueduct / Sewer cap) instead of its own food-box arithmetic.
    const raptureNext = city.celebrating && rapture?.grows === true;
    const sizeCapped = !canGrow(city);
    const growTurns = raptureNext ? 1 : !sizeCapped && foodPerTurn > 0 ? Math.max(1, Math.ceil((needed - city.food) / foodPerTurn)) : null;
    const growLabel = growTurns
      ? `size ${city.size + 1} in ${growTurns} turn${growTurns === 1 ? '' : 's'}${raptureNext ? ' (rapture)' : ''}`
      : sizeCapped && foodPerTurn >= 0
        ? `capped at size ${city.size}`
        : foodPerTurn < 0 && city.size > 1 && !settlerFood
          ? 'shrinking'
          : 'not growing';
    const moodWord = isInDisorder(city) ? 'Civil disorder' : city.celebrating ? celebTitle : city.happy > city.unhappy ? 'Happy' : city.unhappy > city.happy ? 'Restless' : 'Content';
    const faceIco = (k: string) =>
      `<img class="pix-icon" src="${['happy', 'content', 'unhappy', 'entertainer', 'taxman', 'scientist'].includes(k) ? citizenSrc(k as Parameters<typeof citizenSrc>[0], g) : `./assets/city-ui/${k}.png`}" alt="" width="16" height="16" />`;
    const wells = `<div class="city-wells" aria-label="City yields">
        <span class="city-well" title="Food: ${grossFood} harvested, ${foodConsumed} eaten">${faceIco('food')}<b>${grossFood}</b><i class="${foodPerTurn >= 0 ? 'up' : 'down'}">${signed(foodPerTurn)}</i></span>
        <span class="city-well" data-testid="city-well-shields" title="Shields per turn${disorder ? ' (frozen by disorder)' : shieldNet < 0 ? ' (short of unit upkeep)' : ''}">${faceIco('shield')}<b${shieldNet < 0 ? ' class="yield-neg"' : ''}>${shieldNet < 0 ? shieldNetText : shieldPerTurn}</b></span>
        <span class="city-well" title="Trade per turn">${faceIco('trade')}<b>${yld.trade}</b></span>
        <span class="city-well city-well-mood" title="${city.happy} happy · ${city.content} content · ${city.unhappy} unhappy">${faceIco('happy')}<b>${city.happy}</b>${faceIco('content')}<b>${city.content}</b>${faceIco('unhappy')}<b>${city.unhappy}</b></span>
      </div>`;
    const head = `<div class="civ2-titlebar city-head">
        <span class="city-size-disc" style="--civ:${civDef.color}" title="Size ${city.size}" aria-hidden="true">${city.size}</span>
        <span class="title-meta sr-only">Size ${city.size}</span>
        <div class="city-id">
          <span class="title-text city-title">${escAttr(city.name)}</span>
          <span class="city-sub"><span class="city-sub-wide"><span data-testid="city-coast-label" title="${escAttr(coastTitle)}">${coastWord}</span> · ${metaBits.join(' · ')}</span><span class="city-sub-phone">${moodWord}${growTurns ? ` · grows in ${growTurns} turn${growTurns === 1 ? '' : 's'}` : sizeCapped && foodPerTurn >= 0 ? ' · size capped' : ''}</span></span>
        </div>
        ${wells}
        ${cityNavHtml(this, city)}
        <button type="button" class="modal-x" data-testid="btn-modal-close" aria-label="Close" title="Close (Esc)">${glyph('close')}</button>
      </div>`;

    // Growth (the ledger's food rows live here; the Trade cards finish the ledger)
    const growthSec = `<section class="city-sec city-growth" data-tab="citizens production" data-testid="yield-food">
        <div class="city-eyebrow"><span>Growth</span><span class="city-eyebrow-r" data-testid="city-growth-eta">${growLabel}</span></div>
        <div class="city-bar city-bar--food" role="img" aria-label="Food ${city.food} of ${needed}"><i style="width:${pctOf(city.food, needed)}%"></i>${foodPerTurn > 0 ? `<b style="left:${pctOf(city.food, needed)}%;width:${pctOf(Math.min(foodPerTurn, needed - city.food), needed)}%"></b>` : ''}${foodKeptOnGrowth(city, needed) > 0 ? `<span class="city-granary" style="left:${pctOf(foodKeptOnGrowth(city, needed), needed)}%" title="Granary keeps ${foodKeptOnGrowth(city, needed)} food when the city grows"></span>` : ''}</div>
        <div class="city-line"><span>${faceIco('food')} <span data-testid="yield-food-produced">${grossFood} produced</span> · <span data-testid="yield-food-eaten" class="${foodConsumed > grossFood ? 'ledger-deficit' : ''}">${foodConsumed} eaten (size=${city.size}${settlerFood ? ` +${plural(settlerFood, 'settler')}` : ''})</span></span><span class="city-num ${foodPerTurn >= 0 ? 'pos' : 'neg'}"><span data-testid="yield-food-net">${signed(foodPerTurn)}</span> / turn</span></div>
        ${foodBoxHtml(city, foodPerTurn, needed, { raptureGrows: raptureNext, foodUnitName: (() => { const u = g.supportedUnits(city).find((x) => g.getUnitType(x.typeId).settler); return u ? g.getUnitType(u.typeId).name : undefined; })() })}
      </section>`;
    const sciPct = civ.scienceRate * 10;
    const luxPct = civ.luxRate * 10;
    const taxPct = 100 - sciPct - luxPct;
    const tradeSec = `<section class="city-sec city-trade" data-tab="citizens" data-testid="yield-trade">
        <div class="city-eyebrow"><span>Trade</span><span class="city-eyebrow-r"><span data-testid="yield-trade-total">${yld.trade}</span>${yld.corruption > 0 ? ` · corruption −${yld.corruption}` : ''}</span></div>
        <div class="city-trade-cards" data-testid="yield-trade-split">
          <div class="city-tcard">${faceIco('gold')}<b data-testid="yield-gold">${yld.gold}</b><span>Tax ${taxPct}%</span></div>
          <div class="city-tcard">${faceIco('science')}<b data-testid="yield-science">${yld.science}</b><span>Sci ${sciPct}%${city.buildings.includes('library') ? ' · Library' : ''}</span></div>
          <div class="city-tcard">${faceIco('luxury')}<b data-testid="yield-lux">${yld.luxuries}</b><span>Lux ${luxPct}%</span></div>
        </div>
        ${corruptionLine}
        <div class="city-line city-line-muted" data-testid="city-maint"><span>Upkeep</span><span>${maintCost > 0 ? `−${maintCost}` : '0'} gold/turn</span></div>
      </section>`;
    const citizensSec = `<section class="city-sec city-citizens" data-tab="citizens">
        <div class="city-eyebrow"><span>Citizens</span><span class="city-eyebrow-r">${nWorking} working · ${specialistCount(city)} specialist${specialistCount(city) === 1 ? '' : 's'}</span></div>
        ${this.citizenStrip(city.happy, city.content, city.unhappy, city.specialists)}
        ${isInDisorder(city) ? `<div class="riot-banner" data-testid="city-riot-reason"><strong>Civil disorder:</strong> ${city.unhappy} unhappy vs ${city.happy} happy — ${escAttr(g.disorderReason(city) || 'too few content citizens')}. Raise luxuries, add entertainers or build a Temple.</div>` : ''}
        ${isInDisorder(city) ? `<div class="disorder" data-testid="city-disorder">Civil Disorder${city.disorderTurns ? ` (${city.disorderTurns}t)` : ''} — production frozen</div>` : ''}
        ${city.celebrating ? `<div class="celeb" data-testid="city-wltkd">${escAttr(celebTitle)}!</div>` : ''}
        ${celebHtml}
        ${specialistHtml}
        ${(() => {
          // STARVE-FIX-UNDOES-TAXMAN (b230): say before End Turn that this layout will be changed, and what it costs.
          if (city.civId !== g.config.playerCivId) return '';
          let fix: { fixesFood: boolean; cost: string } | null = null;
          try { fix = g.pendingLayoutFix(city); } catch { fix = null; }
          return fix ? `<div class="city-layout-warn" role="status" data-testid="city-layout-warn">⚠ ${fix.fixesFood ? 'This layout starves the city' : 'This layout cannot pay unit upkeep'}: at End Turn the citizens will be moved${fix.cost ? ` (${escAttr(fix.cost)})` : ''}.</div>` : '';
        })()}
        ${moodHtml}
      </section>`;
    const garrisonSec = `<section class="city-sec city-garrison" data-tab="units">${unitsPresentHtml(this, city)}</section>`;

    // The land well (work grid) and the town
    const landWell = `<div class="city-land" data-testid="citygrid" style="--cg-w:${gridW}px;--cg-h:${gridH}px">
        <div class="city-radius-iso${showAll ? ' show-all' : ''}" data-testid="city-radius">
          <div class="cg-stage" style="width:${gridW}px;height:${gridH}px">
            <canvas class="city-radius-canvas" data-testid="city-radius-canvas" aria-hidden="true"></canvas>
            ${miniCells}
            <div class="cg-pips-layer">${pipGroups}</div>
          </div>
        </div>
        <div class="city-land-wells" aria-hidden="true">${wells}</div>
        <div class="city-land-tools">
          ${cityViewButtonHtml()}
          <button type="button" class="city-autoassign" data-testid="btn-city-autoassign" title="Put every citizen on the best tiles (or click the city centre)">Auto-assign</button>
        </div>
        ${gridSummary}
        <div class="city-tile-detail" data-testid="city-tile-detail" aria-live="polite">${focusTip || detailDefault}</div>
      </div>`;
    const tabs = (['production', 'citizens', 'buildings', 'units'] as const)
      .map((t) => `<button type="button" role="tab" class="city-tab" data-city-tab="${t}" data-testid="city-tab-${t}" aria-selected="${this.cityTab === t}">${t.charAt(0).toUpperCase() + t.slice(1)}</button>`)
      .join('');
    const townSec = `<section class="city-sec city-town-sec" data-tab="buildings">${townStripHtml(this, city, coastalCity, civ)}</section>`;

    // Building now, then, improvements
    const prodB = prodId ? BUILDINGS.find((b) => b.id === prodId) : undefined;
    const prodU = prodId ? UNIT_TYPES.find((u) => u.id === prodId) : undefined;
    const prodArt = prodU
      ? `<span class="city-now-sprite" style="${this.unitSpriteStyle(prodU.id, 80, city.civId)}"></span>`
      : prodB
        ? `<span class="city-now-bld${prodB.wonder ? ' wonder-art' : ''}" style="${this.buildingIconStyle(prodB.id, 64)}"></span>`
        : `<span class="city-now-idle">${glyph('build')}</span>`;
    const prodBlurb = prodU
      ? `Attack ${prodU.attack} · Defence ${prodU.defense} · Moves ${prodU.moves}`
      : prodB
        ? (prodB.effect || '').replace(/^Wonder:\s*/, '')
        : 'Nothing is being built. Choose what to make next.';
    // BUY-UNSUPPORTABLE-UNIT: a unit build the city could not support once finished says so
    // here too (the same line the Buy dialog leads with).
    let supportWarn = prodU ? g.unitSupportWarning(city, prodU.id) : '';
    // POMPEII-UPKEEP-CONTRADICTS (b226): beside "spends all N shields supporting its units …
    // nothing is disbanded while it keeps them", the Buy dialog's "can't be supported and will
    // be disbanded next turn" read as if a unit kept now were going. The build never finishes
    // at 0 shields a turn; only buying it would: the line says so.
    if (supportWarn && prodU && g.upkeepAtRiskText(city)) {
      supportWarn = `${prodU.name} never finishes at 0 shields a turn. If you buy it: ${supportWarn.replace(/ (will be|would be) disbanded next turn/, ' would be disbanded the turn after')}`;
    }
    const projPct = coinage ? 0 : pctOf(Math.min(perTurn, Math.max(0, prodCost - shields)), prodCost);
    const buildSec = `<section class="city-sec city-now storage-box prod-box" data-tab="production" data-testid="yield-shields">
        <div class="city-eyebrow"><span>Building</span><span class="city-eyebrow-r"><span data-testid="yield-shield-rate"${shieldNet < 0 ? ' class="yield-neg"' : ''}>${shieldNetText}</span> ${nounFor(Math.abs(shieldNet), 'shield')}/turn ${upkeepLine}${wasteLine}</span></div>
        <span class="sr-only" data-testid="city-prod-title">Production — ${prodName}${isInDisorder(city) ? ' (frozen)' : ''}</span>
        <div class="city-now-card">
          <div class="city-now-art">${prodArt}</div>
          <div class="city-now-main">
            <h3 class="city-now-name">${escAttr(prodName)}${isInDisorder(city) ? ' <span class="yield-chip yield-chip-bad" data-testid="shield-chip-disorder">frozen</span>' : ''}</h3>
            <p class="city-now-blurb">${escAttr(prodBlurb)}</p>
            <div class="prog-track city-bar city-bar--shield city-bar--thick"><div class="prog-fill shield-fill" style="width:${shieldPct}%"></div>${projPct > 0 ? `<b style="left:${shieldPct}%;width:${Math.min(projPct, 100 - shieldPct)}%"></b>` : ''}</div>
            <div class="box-nums city-line"><span>${faceIco('shield')} ${coinage ? `+${perTurn} gold/turn` : `${shields} / ${prodCost || '—'}`}</span>${coinage ? '' : `<strong data-testid="prod-turns">${typeof turnsLeft === 'string' ? turnsLeft : plural(turnsLeft, 'turn')}</strong>`}</div>
            ${upkeepHint}
            ${supportWarn ? `<p class="city-upkeep-hint city-upkeep-hint--undefended city-support-warn" data-testid="prod-support-warn" role="note">⚠ ${escAttr(supportWarn)}</p>` : ''}
          </div>
        </div>
        ${spaceLink}
      </section>`;
    const actionsHtml = `<div class="city-actions" data-testid="city-actions">
        <button type="button" class="btn btn--secondary btn--lg city-change" data-testid="btn-city-change" aria-expanded="${this.cityCatalog}">${this.cityCatalog && !cityWide ? 'Done' : 'Change'}</button>
        <button type="button" class="btn btn--primary btn--lg hurry-btn" data-testid="btn-hurry" ${hurry.ok ? '' : 'disabled'} title="${hurry.ok ? `Spend ${hurry.cost} gold to finish ${escAttr(prodName)}` : escAttr(hurryLabel)}">${this.sheetIcon('gold', 'Gold')}<span>${hurry.cost > 0 ? `Buy · ${hurry.cost}` : 'Buy'}</span></button>
        <span class="city-actions-why">${hurry.ok ? '' : escAttr(hurryLabel)}</span>
      </div>`;
    const turnsFor = (cost: number, ahead: number): string => {
      const n = cumTurns(ahead + cost);
      if (n === null) return '—';
      return `${n} turn${n === 1 ? '' : 's'}`;
    };
    let ahead = Math.max(0, prodCost - shields);
    const queueRows = queue
      .map((id, i) => {
        const cost = g.prodCost(id);
        const waits = coinageWait(i);
        const eta = waits ? 'waits' : isCoinage(id) ? 'never ends' : turnsFor(cost, ahead);
        ahead += cost;
        const u = UNIT_TYPES.find((x) => x.id === id);
        const b = BUILDINGS.find((x) => x.id === id);
        const art = u ? `<span class="prod-unit-sprite" style="${this.unitSpriteStyle(id, 32, city.civId)}"></span>` : `<span class="bld-icon${b?.wonder ? ' wonder-art' : ''}" style="${this.buildingIconStyle(id, 32)}"></span>`;
        // COINAGE-WAITS-TRUNCATED-390: a short subline that fits a phone (and wraps if not);
        // tapping it says the whole rule (tooltips do nothing on touch).
        const sub = waits ? 'Waits — change Coinage to start' : u ? `Defence ${u.defense}` : (b?.effect || '').replace(/^Wonder:\s*/, '');
        const itemName = u?.name ?? b?.name ?? id;
        const waitInfo = `${itemName} waits: Coinage never finishes, so the queue only moves on when you change the build.`;
        const subHtml = waits
          ? `<button type="button" class="city-q-sub city-q-info" data-queue-info="${escAttr(waitInfo)}" data-testid="queue-wait-info" aria-label="${escAttr(waitInfo)}">${escAttr(sub)} <span aria-hidden="true">ⓘ</span></button>`
          : `<span class="city-q-sub">${escAttr(sub)}</span>`;
        return `<li class="city-q-row${waits ? ' city-q-waits' : ''}" data-testid="queue-item" title="${escAttr(waits ? waitInfo : `${itemName}${sub ? ` — ${sub}` : ''}`)}">
            ${art}
            <span class="queue-name"><span class="city-q-name">${escAttr(itemName)}</span>${subHtml}</span>
            <span class="city-q-eta queue-cost" data-testid="queue-eta">${eta}</span>
            <button type="button" class="btn btn--ghost btn--icon city-q-btn" data-queue-up="${i}" aria-label="Move up" title="Move up" ${i === 0 ? 'disabled' : ''}>${glyph('up')}</button>
            <button type="button" class="btn btn--ghost btn--icon city-q-btn" data-queue-del="${i}" aria-label="Remove" title="Remove">${glyph('close')}</button>
          </li>`;
      })
      .join('');
    const thenSec = `<section class="city-sec city-then queue-box" data-tab="production" data-testid="city-queue">
        <div class="city-eyebrow"><span>Then</span><span class="city-eyebrow-r">${queue.length} of ${GameClass.QUEUE_MAX}${queue.length ? ` · <button type="button" class="btn btn--ghost city-q-clear queue-clear" data-queue-clear data-testid="btn-queue-clear">Clear</button>` : ''}</span></div>
        ${queue.length ? `<ol class="city-q-list queue-list">${queueRows}</ol>` : ''}
        <button type="button" class="city-q-add" data-testid="btn-city-queue-add" data-city-catalog-open>${glyph('plus')}<span>Add to queue</span></button>
        <div class="auto-prod" data-testid="city-auto-prod" role="radiogroup" aria-label="When production completes">
          <span class="auto-prod-lbl">When done</span>
          ${(
            [
              ['ask', 'Ask'],
              ['repeat', 'Repeat'],
              ['advisor', 'Advisor'],
            ] as const
          )
            .map(([v, l]) => `<button type="button" role="radio" data-auto-prod="${v}" data-testid="auto-prod-${v}" aria-checked="${this.cityAutoProd(city) === v}" class="${this.cityAutoProd(city) === v ? 'active' : ''}" title="${v === 'ask' ? 'Ask me what to build next (never auto-pick)' : v === 'repeat' ? 'Build the same unit again (else the advisor picks)' : 'Let the advisor pick the next item'}">${l}</button>`)
            .join('')}
        </div>
      </section>`;
    const catalogSec = `<section class="city-sec city-catalog" data-tab="production" data-testid="city-catalog"${this.cityCatalog ? '' : ' hidden'}>
        <div class="city-eyebrow"><span>Change production</span><span class="city-eyebrow-r" data-testid="queue-after-hint">+ queues after ${escAttr(prodName)}${coinage ? ` (${COINAGE_QUEUE_NOTE})` : ''}</span></div>
        <div class="prod-tabs city-subtabs" data-testid="prod-tabs" role="group" aria-label="Catalogue">
          <button type="button" data-prod-tab="units" aria-pressed="${this.cityProdTab === 'units'}" class="${this.cityProdTab === 'units' ? 'active' : ''}">Units</button>
          <button type="button" data-prod-tab="buildings" aria-pressed="${this.cityProdTab === 'buildings'}" class="${this.cityProdTab === 'buildings' ? 'active' : ''}">Buildings</button>
          <button type="button" data-prod-tab="wonders" aria-pressed="${this.cityProdTab === 'wonders'}" class="${this.cityProdTab === 'wonders' ? 'active' : ''}">Wonders</button>
        </div>
        ${this.zeroShieldReason(city) ? `<p class="muted prod-zero-hint" data-testid="prod-zero-hint">${escAttr(this.zeroShieldReason(city))}</p>` : ''}
        <div class="prod-list" data-testid="prod-list">${catalogList}</div>
      </section>`;
    const improvSec = `<section class="city-sec city-improv" data-tab="buildings">
        <div class="city-eyebrow"><span>Improvements</span><span class="city-eyebrow-r">${maintCost ? `upkeep ${maintCost} gold` : 'no upkeep'}</span></div>
        <ul class="bld-list" data-testid="bld-list">${bldList}</ul>
      </section>`;
    const supportSec = `<section class="city-sec city-support" data-tab="units">
        <div class="city-eyebrow"><span>Supported units</span><span class="city-eyebrow-r upkeep-total" data-testid="city-upkeep">${upkeepShields ? `−${upkeepShields} shield${upkeepShields === 1 ? '' : 's'}` : 'free'}${upkeepFood ? ` · −${upkeepFood} food` : ''}</span></div>
        <ul class="unit-support-list" data-testid="unit-support">${supportHtml}</ul>
        <div class="city-eyebrow"><span>Trade routes</span></div>
        <ul class="trade-list" data-testid="trade-routes">${routeLines || `<li class="city-empty">${glyph('trade')}<span>No caravans on the road yet.</span></li>`}</ul>
      </section>`;
    const factsSec = `<section class="city-sec city-facts" data-tab="buildings">
        <div class="city-eyebrow"><span>About ${escAttr(city.name)}</span></div>
        ${this.cityYieldLegend()}
        <div class="city-line" data-testid="city-pollution" title="Chance each turn that a tile near the city is polluted"><span>Pollution</span><span>${pollutionPct}%</span></div>
        <div class="city-line city-commodities" data-testid="city-commodities" title="Commodities this city supplies to caravans, and those it pays extra for"><span>Supplies ${escAttr(supplies)}</span><span>Demands ${escAttr(demands)}</span></div>
        ${routeList ? `<div class="city-line city-routes" data-testid="city-routes"><span>Routes</span><span>${escAttr(routeList)}</span></div>` : ''}
        <details class="city-rename" data-testid="city-rename">
          <summary data-testid="btn-city-rename">Rename ${escAttr(city.name)}</summary>
          <form data-testid="city-rename-form"><input name="city-rename-input" data-testid="city-rename-input" maxlength="24" value="${escAttr(city.name)}" aria-label="City name" /><button type="submit" class="btn btn--secondary" data-testid="btn-city-rename-ok">OK</button></form>
        </details>
      </section>`;

    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal city-modal city-v2 ds-full" data-testid="city-modal">
        ${head}
        <div class="modal-body city-body" data-city-tab="${this.cityTab}" data-catalog="${this.cityCatalog ? 'open' : 'closed'}">
          ${this.namePromptCityId === city.id ? `<form class="city-name-prompt" data-testid="city-name-prompt"><label>Name this city: <input name="city-name-input" type="text" maxlength="24" value="${escAttr(city.name)}" data-testid="city-name-input" /></label> <button type="submit" class="btn btn--primary" data-testid="city-name-ok">OK</button></form>` : ''}
          <div class="city2-col city-col-left" data-testid="yield-ledger">
            ${growthSec}
            ${tradeSec}
            ${citizensSec}
            ${garrisonSec}
          </div>
          <div class="city2-col city-col-mid">
            ${landWell}
            <nav class="city-tabs" role="tablist" aria-label="City">${tabs}</nav>
            ${townSec}
          </div>
          <div class="city2-col city-col-right">
            ${buildSec}
            ${actionsHtml}
            ${catalogSec}
            ${thenSec}
            ${improvSec}
            ${supportSec}
            ${factsSec}
          </div>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-prod-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cityProdTab = (btn as HTMLElement).dataset.prodTab as 'units' | 'buildings' | 'wonders';
        this.showCity();
      });
    });
    // City v2: text tabs (narrow layouts), Change (catalogue), Add to queue, Auto-assign, the town.
    overlay.querySelectorAll<HTMLElement>('[data-city-tab]').forEach((btn) => {
      if (btn.classList.contains('city-body')) return;
      btn.addEventListener('click', () => {
        this.cityTab = btn.dataset.cityTab as App['cityTab'];
        sfxUiClick();
        const body = overlay.querySelector('.city-body') as HTMLElement | null;
        if (body) body.dataset.cityTab = this.cityTab;
        overlay.querySelectorAll<HTMLElement>('.city-tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.cityTab === this.cityTab)));
        body?.scrollTo?.({ top: 0 });
      });
    });
    const openCatalog = (open: boolean) => {
      if (window.innerWidth >= 1164 && window.innerHeight > 500) {
        // Wide: the catalogue is always there; Change just brings it into view.
        const cat = overlay.querySelector('[data-testid="city-catalog"]') as HTMLElement | null;
        cat?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        (cat?.querySelector('.prod-row.active, .prod-row') as HTMLElement | null)?.focus({ preventScroll: true });
        return;
      }
      this.cityCatalogPref = open;
      if (open) this.cityTab = 'production';
      sfxUiClick();
      this.showCity();
      if (open) overlay.querySelector('[data-testid="city-catalog"]')?.scrollIntoView({ block: 'nearest' });
    };
    overlay.querySelector('[data-testid="btn-city-change"]')?.addEventListener('click', () => {
      const picked = overlay.querySelector('[data-prod].is-picked') as HTMLElement | null;
      if (picked) { picked.click(); return; }
      openCatalog(!this.cityCatalog);
    });
    overlay.querySelectorAll('[data-city-catalog-open]').forEach((b) => b.addEventListener('click', () => openCatalog(true)));
    overlay.querySelector('[data-testid="btn-city-autoassign"]')?.addEventListener('click', () => {
      (overlay.querySelector('.mini-cell.is-city') as HTMLElement | null)?.click();
    });
    bindTownStrip(overlay);
    // Paint the work grid (terrain + state overlays); wire preview / confirm.
    {
      const canvas = overlay.querySelector('[data-testid="city-radius-canvas"]') as HTMLCanvasElement | null;
      if (canvas && this.renderer) {
        try {
          this.renderer.renderCityRadius(canvas, g, city, radiusTw, gridCells);
        } catch (err) {
          console.warn('city radius render', err);
        }
      }
      this.wireCityGrid(overlay, city, detailDefault);
      // Measure the real room for the grid; if the guess was off, redraw once at the right size.
      const m = this.measureCityGridRoom(overlay);
      const prev = this.cityGridFit?.key === gridKey ? this.cityGridFit : null;
      if (m.avail > 0 && !prev) {
        this.cityGridFit = { key: gridKey, ...m };
        if (Math.abs(m.avail - gridAvail) > 2 || m.twoCol) {
          this.showCity();
          return;
        }
      }
    }
    overlay.querySelectorAll('[data-enqueue]').forEach((b) =>
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = (b as HTMLElement).dataset.enqueue!;
        const msg = g.enqueueProduction(city.id, id);
        if (this.productionPickerGate && this.productionPickerCityId === city.id && city.production) {
          this.dismissProductionPickerGate();
        }
        // PICKER-PLUS-SCROLL-RESET: queuing keeps the city screen and the picker list where they
        // were (the rebuild used to jump both back to the top) and shields the work grid from
        // the rest of this tap.
        this.cityGridGuardUntil = performance.now() + 500;
        this.showCityKeepScroll(`[data-enqueue="${CSS.escape(id)}"]`);
        // QUEUE-TOAST-OVERLAP-390: the toast is placed against the rebuilt layout, not the old one.
        this.showToast(msg);
        this.updateHUD();
      })
    );
    overlay.querySelectorAll('[data-queue-info]').forEach((b) =>
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.showToast((b as HTMLElement).dataset.queueInfo!, 4000);
      })
    );
    overlay.querySelectorAll('[data-queue-del]').forEach((b) =>
      b.addEventListener('click', () => {
        const q = Array.isArray(city.queue) ? city.queue : [];
        const [gone] = q.splice(Number((b as HTMLElement).dataset.queueDel), 1);
        city.queue = q;
        this.showCityKeepScroll();
        // QUEUE-ADD-DROPPED (b229): a removal is said, so a stray tap on × is not a silent loss.
        if (gone) this.showToast(`Removed ${UNIT_TYPES.find((u) => u.id === gone)?.name ?? BUILDINGS.find((x) => x.id === gone)?.name ?? gone} from the queue.`);
      })
    );
    overlay.querySelectorAll('[data-queue-up]').forEach((b) =>
      b.addEventListener('click', () => {
        const q = Array.isArray(city.queue) ? city.queue : [];
        const i = Number((b as HTMLElement).dataset.queueUp);
        if (i > 0) [q[i - 1], q[i]] = [q[i]!, q[i - 1]!];
        city.queue = q;
        this.showCityKeepScroll();
      })
    );
    overlay.querySelector('[data-queue-clear]')?.addEventListener('click', () => {
      city.queue = [];
      this.showCity();
    });
    overlay.querySelector('[data-testid="btn-city-space"]')?.addEventListener('click', () => this.showSpaceship());
    overlay.querySelector('[data-testid="mood-breakdown"]')?.addEventListener('toggle', (ev) => {
      this.moodOpen = (ev.currentTarget as HTMLDetailsElement).open;
    });
    decorateAdvice(this, overlay, city);
    // PROD-PENALTY-HINT (b177-4/9): a row whose switch costs shields says so before the click.
    overlay.querySelectorAll<HTMLElement>('[data-testid="prod-list"] [data-prod]').forEach((row) => {
      try {
        const sw = g.productionSwitchPreview(city, row.dataset.prod!);
        if (!sw.penalty || sw.from <= sw.shields || row.querySelector('.prod-penalty')) return;
        const lose = sw.from - sw.shields;
        const tag = document.createElement('span');
        tag.className = 'prod-penalty';
        tag.dataset.testid = 'prod-penalty';
        tag.textContent = `−${lose} to switch`; // CAESAREA-MINUS-27 (b207): say what the number is
        tag.title = `Switching category loses ${plural(lose, 'shield')} (keeps ${sw.shields}).`;
        row.appendChild(tag);
        row.title = row.title ? `${row.title} · ${tag.title}` : tag.title;
      } catch {
        /* preview is advisory */
      }
    });
    overlay.querySelectorAll('[data-prod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        // PROD-ROW-PICK (b230, Civ II): a click highlights the row; Change/OK, a second click
        // on it or a double-click commits it. A stray click no longer switches the build.
        const rowEl = btn as HTMLElement;
        if (!rowEl.classList.contains('is-picked') && !rowEl.dataset.prodConfirmed) {
          overlay.querySelectorAll('[data-prod].is-picked').forEach((o) => { o.classList.remove('is-picked'); o.removeAttribute('aria-selected'); });
          rowEl.classList.add('is-picked');
          rowEl.setAttribute('aria-selected', 'true');
          const ch = overlay.querySelector('[data-testid="btn-city-change"]') as HTMLElement | null;
          if (ch) { ch.textContent = 'OK'; ch.dataset.commitPick = '1'; }
          return;
        }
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
          // PROD-ROW-SINGLECLICK-COMMIT: a switch that costs shields (Civ II's 50% category
          // change) asks first, showing the loss; a free switch still takes one click.
          const sw = g.productionSwitchPreview(city, prodId);
          if (sw.penalty && sw.from > sw.shields && !(btn as HTMLElement).dataset.prodConfirmed) {
            const toName = UNIT_TYPES.find((u) => u.id === prodId)?.name ?? BUILDINGS.find((b) => b.id === prodId)?.name ?? prodId;
            const fromName = UNIT_TYPES.find((u) => u.id === city.production)?.name ?? BUILDINGS.find((b) => b.id === city.production)?.name ?? 'the current build';
            // b186 PROD-SWITCH-CLOSES-CITY: the confirm opens on its own layer above the city
            // screen (Civ II's dialog over the city window); the city stays open behind it.
            void confirmDialog(this, {
              testId: 'prod-switch-confirm',
              title: 'Change production?',
              body: `Switching ${escAttr(city.name)} from ${escAttr(fromName)} to ${escAttr(toName)} changes category: it keeps ${sw.shields} of ${plural(sw.from, 'shield')} and loses ${plural(sw.from - sw.shields, 'shield')}.`,
              confirmLabel: `Switch (lose ${sw.from - sw.shields})`,
              cancelLabel: `Keep ${escAttr(fromName)}`,
              danger: true,
            }).then((yes) => {
              if (!yes) {
                sfxUiCancel();
                return;
              }
              const before = city.shields;
              this.keepAutoProd(city, prodId);
              g.setProduction(city.id, prodId);
              this.cityCatalogPref = false;
              const lost = Math.max(0, before - city.shields);
              g.statusMessage = lost ? `${city.name} producing ${toName}: ${plural(lost, 'shield')} lost to the change of category.` : `${city.name} producing ${toName}.`;
              if (lost) this.showToast(g.statusMessage);
              if (this.root.querySelector('[data-testid="city-modal"]')) this.showCity();
              this.updateHUD();
            });
            return;
          }
          this.keepAutoProd(city, prodId);
          g.setProduction(city.id, prodId);
          this.cityCatalogPref = false;
          // PROD-IDLE-STATUS-STALE: replace sticky idle status when changing production
          const chosenName =
            UNIT_TYPES.find((u) => u.id === prodId)?.name ??
            BUILDINGS.find((b) => b.id === prodId)?.name ??
            prodId;
          g.statusMessage = `${city.name} producing ${chosenName}.`;
          if (!BUILDINGS.find((b) => b.id === prodId)?.coinage && this.zeroShieldReason(city)) this.showToast(`⚠ ${chosenName} in ${city.name} will never finish. ${this.zeroShieldReason(city)}`);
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
    overlay.querySelectorAll('[data-auto-prod]').forEach((b) =>
      b.addEventListener('click', () => {
        const v = (b as HTMLElement).dataset.autoProd!;
        // PLAY86: Ask is stored too, so it means Ask whatever the Options default says.
        (city as { autoProd?: string }).autoProd = v;
        overlay.querySelectorAll('[data-auto-prod]').forEach((o) => {
          const on = (o as HTMLElement).dataset.autoProd === v;
          o.classList.toggle('active', on);
          o.setAttribute('aria-checked', String(on));
        });
        sfxUiClick();
      })
    );
    overlay.querySelector('[data-testid="btn-hurry"]')?.addEventListener('click', (ev) => {
      // CSC-08: Buy asks first (dialog on desktop, second tap on touch) and names the cost.
      const btn = ev.currentTarget as HTMLElement;
      // UPKEEP-DISBANDS-NEW-UNIT / BUY-UNSUPPORTABLE-UNIT: when the finished unit would leave
      // the city short of shields for upkeep (Game.unitSupportWarning: cityUpkeepPlan with the
      // new unit, the plan End Turn follows), the warning leads the dialog, before the price,
      // in danger styling, and names the unit that would really be disbanded. Buying stays
      // the player's choice.
      const upkeepWarn = city.production && UNIT_TYPES.some((u) => u.id === city.production) ? g.unitSupportWarning(city, city.production) : '';
      // BUY-CONFIRM-WINDOW-SHORT: touch arms for 8 s with 'Confirm? (Ns)' on the button, a
      // hint toast for the whole window (carrying any upkeep warning) and a visible revert.
      const armSecs = Math.round(BUY_ARM_MS / 1000);
      const price = `Spend <strong data-testid="buy-cost">${hurry.cost} gold</strong> to finish ${escAttr(prodName)} in ${escAttr(city.name)} next turn. Treasury: ${g.playerCiv.gold} gold → ${g.playerCiv.gold - hurry.cost}.`;
      confirmAction(
        this,
        btn,
        {
          title: `Buy ${escAttr(prodName)}?`,
          body: upkeepWarn ? `<span class="buy-upkeep-warn" data-testid="buy-upkeep-warn" role="alert">⚠ ${escAttr(upkeepWarn)}</span><br>${price}` : price,
          confirmLabel: upkeepWarn ? `Buy anyway for ${hurry.cost}g` : `Buy for ${hurry.cost}g`,
          danger: !!upkeepWarn,
          testId: 'buy-confirm',
          armedLabel: `Tap again: spend ${hurry.cost} gold`,
          arm: {
            ms: BUY_ARM_MS,
            label: (s) => `${upkeepWarn ? '⚠ ' : ''}Confirm? (${s}s) · ${hurry.cost} gold`,
            hint: `${upkeepWarn ? `⚠ ${upkeepWarn} ` : ''}Tap Buy again within ${armSecs} s to spend ${hurry.cost} gold on ${prodName}.`,
            expired: `Purchase not made: ${prodName} was not bought. Tap Buy to start again.`,
            danger: !!upkeepWarn,
          },
        },
        () => doBuy(),
        ev
      );
    });
    const doBuy = () => {
      const msg = g.hurryProduction(city.id);
      // Belt-and-suspenders: never leave a phantom 0/N queue after rush
      const c = g.cities.find((x) => x.id === city.id);
      if (c && /complete|finished|idle/i.test(msg) && !/Next from queue/.test(msg)) {
        c.production = null;
        c.shields = 0;
      }
      g.statusMessage = msg;
      this.updateHUD();
      // CITY-PROD-IDLE-NO-PROMPT: rush-complete leaves Idle — prompt next build
      if (c && !c.production && this.maybeShowProductionPicker()) return;
      this.showCity();
    };
    const refreshCity = () => {
      this.showCity();
      this.updateHUD();
    };
    overlay.querySelector('[data-testid="btn-add-entertainer"]')?.addEventListener('click', () => {
      g.statusMessage = assignSpecialistFromLand(city, g.map, 'entertainer').message;
      refreshCity();
    });
    overlay.querySelector('[data-testid="btn-add-taxman"]')?.addEventListener('click', () => {
      g.statusMessage = assignSpecialistFromLand(city, g.map, 'taxman').message;
      refreshCity();
    });
    overlay.querySelector('[data-testid="btn-add-scientist"]')?.addEventListener('click', () => {
      g.statusMessage = assignSpecialistFromLand(city, g.map, 'scientist').message;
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
      btn.addEventListener('click', (ev) => {
        // CSC-09: selling is irreversible, so it asks first.
        const id = (btn as HTMLElement).dataset.sell!;
        const name = BUILDINGS.find((b) => b.id === id)?.name ?? id;
        const refund = sellBuildingRefund(id);
        // SELL-NO-UPKEEP-WARNING: say when the sale leaves too few shields for unit upkeep.
        let upkeepWarn = '';
        try {
          const before = g.cityYield(city).shields;
          const i = city.buildings.indexOf(id);
          city.buildings.splice(i, 1);
          let after = before;
          try {
            after = g.cityYield(city).shields;
          } finally {
            city.buildings.splice(i, 0, id);
          }
          if (after < 0 && after < before) {
            upkeepWarn = ` <span class="sell-upkeep-warn" data-testid="sell-upkeep-warn">Without it ${escAttr(city.name)} cannot pay its unit upkeep (${after} shields): a unit will be disbanded.</span>`;
          }
        } catch {
          /* estimate only */
        }
        confirmAction(
          this,
          btn as HTMLElement,
          {
            title: `Sell ${escAttr(name)}?`,
            body: `Sell the ${escAttr(name)} in ${escAttr(city.name)} for <strong data-testid="sell-refund">${refund} gold</strong>? It is gone for good; rebuilding costs full price.${upkeepWarn}`,
            confirmLabel: `Sell for ${refund}g`,
            danger: true,
            testId: 'sell-confirm',
            armedLabel: `Sell? ${refund}g`,
          },
          () => {
            const msg = g.sellBuilding(city.id, id);
            g.statusMessage = msg;
            // SELL-LOG-LATE: the sale is told now, not in next turn's report.
            this.showToast(msg);
            this.showCity();
            this.updateHUD();
          },
          ev
        );
      });
    });
    // Civ II 'b': name the new city (defaults to the next name on the civ's list).
    overlay.querySelector('[data-testid="city-name-prompt"]')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const input = overlay.querySelector('[data-testid="city-name-input"]') as HTMLInputElement | null;
      const name = input?.value.trim() ?? '';
      this.namePromptCityId = null;
      if (name && name !== city.name) this.showToast(g.renameCity(city.id, name));
      this.showCity();
    });
    overlay.querySelector('[data-testid="city-rename-form"]')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const input = overlay.querySelector('[data-testid="city-rename-input"]') as HTMLInputElement | null;
      const msg = g.renameCity(city.id, input?.value ?? '');
      this.showToast(msg);
      this.showCity();
      this.updateHUD();
    });
    overlay.querySelectorAll<HTMLButtonElement>('[data-support-unit]').forEach((b) =>
      b.addEventListener('click', () => this.focusSupportedUnit(Number(b.dataset.supportUnit)))
    );
    bindCityExtras(this, overlay, city);
    bindCityViewButton(this, overlay, city);
    bindPediaLinks(this, overlay);
    this.bindModalClose(overlay, () => {
      this.namePromptCityId = null;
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

  /**
   * SUPPORTED-UNIT-ROW-NOT-CLICKABLE: a city's supported-unit row closes the city screen,
   * centres the map on the unit and selects it (woken from Sentry / Fortify / sleep; a Goto is kept).
   */
  focusSupportedUnit(id: number): void {
    const g = this.game;
    if (!g) return;
    const u = g.units.find((x) => x.id === id && x.civId === g.config.playerCivId);
    if (!u) return;
    this.namePromptCityId = null;
    this.hideOverlay();
    g.screen = 'playing';
    this.screen = 'playing';
    // GOTO-SILENT-DROP: a unit on its way keeps its Goto (selecting it is not an order).
    if (u.fortified || u.orders === 'sentry' || u.orders === 'sleep') g.wakeUnit(u);
    g.selectedUnitId = u.id;
    g.cameraX = u.x;
    g.cameraY = u.y;
    this.updateHUD();
  }

  /** Set by the tech moment's "Tech tree" button; consumed when the moments finish. */
  techTreeAfterMoments = false;

  /** Open the tech screen's Rates panel once (the research chip was tapped). */
  techRatesOnce = false;

  /** F6-SCIENCE-ADVICE (b224): the Science Advisor's lines, as Advisors > Overview shows them. */
  techAdviceHtml(): string {
    const g = this.game;
    if (!g) return '';
    let lines: AdvisorLine[] = [];
    try { lines = buildAdvisorReports(g).find((r) => r.id === 'science')?.lines ?? []; } catch { return ''; }
    if (!lines.length) return '';
    return `<details class="tech-advice" data-testid="tech-advice"${window.innerWidth < 600 || window.innerHeight < 500 ? '' : ' open'}><summary>Science Advisor</summary><ul>${lines
      .map((l) => `<li class="tech-advice-line${l.tone ? ` tone-${l.tone}` : ''}" data-testid="tech-advice-line">${escAttr(l.text)}</li>`)
      .join('')}</ul></details>`;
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
          const yld = g.cityYield(c);
          acc.science += yld.science;
          acc.gold += yld.gold;
          acc.trade += yld.trade;
          return acc;
        },
        { science: 0, gold: 0, trade: 0 }
      );
    const beakers = this.playerEmpireBeakers();
    const goldFromTax = empireYield.gold;
    const current = civ.researching ? getTech(civ.researching) : undefined;
    const currentTurns =
      current && beakers > 0 ? estimateResearchTurns(civ, current, beakers, g.researchCost(civ, current.id)) : null;

    if (!this.techSelectedId) {
      this.techSelectedId = civ.researching ?? layout.nodes[0]?.tech.id ?? null;
    }

    const selectedId = this.techSelectedId;
    const selectedTech = selectedId ? getTech(selectedId) : undefined;
    const selectedState = selectedId ? techNodeState(civ, selectedId) : null;
    const goalId = civ.researchGoal && !civ.techs.includes(civ.researchGoal) ? civ.researchGoal : null;
    const goalPath = new Set(goalId ? techPathTo(civ, goalId) : []);
    const compact = window.innerWidth <= 900 || window.innerHeight <= 500;
    const tz = this.techZoom ?? (compact ? 0.8 : 1);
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
              ? estimateResearchTurns(civ, tech, beakers, g.researchCost(civ, tech.id))
              : Infinity
            : null;
        const turnsLabel =
          turns === null ? '' : !Number.isFinite(turns) ? ' · ∞ turns' : ` · ${plural(turns, 'turn')}`;
        const turnsN = turns;
        const tip = [
          tech.name,
          `Cost ${researchCostText(this.treeCostLabel(civ, tech.id), turnsN)}`,
          prereqNames ? `Requires: ${prereqNames}` : 'Starting advance',
          techUnlockText(g, tech, unlock.text),
        ].join('\n');
        const selected = tech.id === selectedId ? ' selected' : '';
        const onPath = goalPath.has(tech.id) ? ' on-path' : '';
        const isGoal = tech.id === goalId ? ' is-goal' : '';
        // Leading mark: brass check (discovered) or the goal flag; researching nodes carry a progress rail.
        const mark =
          state === 'discovered'
            ? `<span class="tech-node-mark" aria-hidden="true">${glyph('check')}</span>`
            : isGoal
              ? `<span class="tech-node-mark is-goal" aria-hidden="true">${glyph('goal')}</span>`
              : '';
        const cost = g.researchCost(civ, tech.id);
        const costLbl = this.treeCostLabel(civ, tech.id);
        const prog =
          state === 'researching'
            ? `<span class="tech-node-prog" aria-hidden="true"><i style="width:${Math.round(Math.max(0, Math.min(1, civ.researchProgress / Math.max(1, cost))) * 100)}%"></i></span>`
            : '';
        return `<button type="button" class="tech-node tech-${state}${selected}${onPath}${isGoal}${mark ? ' has-mark' : ''} era-${tech.era}" data-tech="${tech.id}" data-state="${state}"
          style="left:${x}px;top:${y}px;width:${TECH_NODE_W}px;height:${TECH_NODE_H}px"
          title="${tip.replace(/"/g, '&quot;')}" aria-pressed="${tech.id === selectedId ? 'true' : 'false'}">
          ${mark}${tech.category ? `<span class="tech-cat tech-cat-${tech.category}" data-testid="tech-cat" title="${TECH_CATEGORY_LABEL[tech.category]!.label} advance">${TECH_CATEGORY_LABEL[tech.category]!.badge}</span>` : ''}<span class="tech-node-name">${tech.name}</span>
          <span class="tech-node-meta">${researchCostText(costLbl, turnsN)}</span>${prog}
        </button>`;
      })
      .join('');

    // Era grouping: tint column bands by each column's dominant era and label them.
    const eraOrder = ['ancient', 'classical', 'medieval', 'industrial', 'modern'] as const;
    const colEra = new Map<number, string>();
    {
      const byCol = new Map<number, Map<string, number>>();
      for (const n of layout.nodes) {
        const m = byCol.get(n.depth) ?? new Map<string, number>();
        m.set(n.tech.era, (m.get(n.tech.era) ?? 0) + 1);
        byCol.set(n.depth, m);
      }
      for (const [d, m] of byCol) colEra.set(d, [...m.entries()].sort((a, b) => b[1] - a[1] || eraOrder.indexOf(a[0] as never) - eraOrder.indexOf(b[0] as never))[0]![0]);
    }
    const bands: { era: string; from: number; to: number }[] = [];
    for (const d of [...colEra.keys()].sort((a, b) => a - b)) {
      const era = colEra.get(d)!;
      const last = bands[bands.length - 1];
      if (last && last.era === era && last.to === d - 1) last.to = d;
      else bands.push({ era, from: d, to: d });
    }
    const bandsHtml = bands
      .map(
        (b) =>
          `<div class="tech-era-band era-${b.era}" style="left:${b.from * layout.colW + 16}px;width:${(b.to - b.from + 1) * layout.colW - 8}px;height:${layout.height}px"><span class="tech-era-label">${eraName(b.era)}</span></div>`
      )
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
        if (goalPath.size && (goalPath.has(e.to) && (goalPath.has(e.from) || civ.techs.includes(e.from)))) classes.push('path');
        if (this.techFocusEdges && selectedId) {
          classes.push(inFocus ? 'focus' : 'faint');
        }
        if (this.techHoverId && (e.from === this.techHoverId || e.to === this.techHoverId)) {
          classes.push('hover');
        }
        return `<path class="${classes.join(' ')}" d="${e.d}" data-from="${e.from}" data-to="${e.to}" />`;
      })
      .join('');

    // SCIENCE-ZERO-WORDING (b211): at 0% science the hint says so, as the HUD chip does.
    const libraryHint = (civ.scienceRate ?? 1) <= 0
      ? 'Science is at 0%: research stops (∞ turns). Raise the science rate.'
      : civ.techs.includes('writing')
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
              ? estimateResearchTurns(civ, selectedTech, beakers, g.researchCost(civ, selectedTech.id))
              : canPick
                ? Infinity
                : null;
          const turnsTxt =
            turns === null ? '' : !Number.isFinite(turns) ? ' · ∞ turns at current rate' : ` · ${plural(turns, 'turn')}`;
          const turnsN = turns;
          // Primary action lives in the sheet header so it is always visible (phones peek).
          let cta = '';
          let goalBox = '';
          if (canPick) {
            cta = `<button type="button" class="tech-research-btn btn btn--primary" data-testid="tech-research-btn"${
              selectedState === 'researching' ? ' disabled' : ''
            }>${selectedState === 'researching' ? `${glyph('tech')} Researching` : `Research<span class="tech-cta-name"> ${escAttr(selectedTech.name)}</span>`}</button>`;
          } else if (selectedState === 'discovered') {
            cta = '';
          } else {
            const path = techPathTo(civ, selectedTech.id);
            const beak = beakers > 0 ? beakers : 0;
            // Civ II: each further advance costs more as the known-tech count grows.
            const cost = path.reduce((a, _id, i) => a + g.researchCost({ ...civ, techs: [...civ.techs, ...path.slice(0, i)] }), 0) - (path.includes(civ.researching ?? '') ? civ.researchProgress : 0);
            const eta = beak > 0 ? `${plural(Math.ceil(Math.max(0, cost) / beak), 'turn')}` : '∞ turns';
            const isGoal = goalId === selectedTech.id;
            cta = `<button type="button" class="tech-research-btn tech-goal-btn btn btn--primary" data-testid="tech-goal-btn"${isGoal ? ' disabled' : ''}>${glyph('goal')} ${isGoal ? 'Current goal' : 'Set as goal'}</button>`;
            goalBox = `<div class="tech-goal-box" data-testid="tech-goal-box">
              <p class="tech-goal-path"><span class="lbl">Path · ${path.length} advance${path.length === 1 ? '' : 's'} · ${eta}</span> ${path.map((id) => `<button type="button" class="tech-chip tech-chip-${techNodeState(civ, id)}" data-jump="${id}">${getTech(id)?.name ?? id}</button>`).join(`<span class="tech-path-sep" aria-hidden="true">${glyph('chevright')}</span>`)}</p>
            </div>`;
          }
          const open = this.techSheetOpen;
          return `
            <div class="tech-detail${open ? ' sheet-open' : ''}" data-testid="tech-detail">
              <div class="tech-sheet-head">
                <button type="button" class="tech-sheet-grip" data-testid="tech-sheet-toggle" aria-expanded="${open}" aria-label="${open ? 'Collapse details' : 'Expand details'}">${glyph(open ? 'chevdown' : 'chevup')}</button>
                <div class="tech-sheet-title">
                  <div class="tech-detail-head">
                    <h3 data-testid="tech-detail-name">${selectedTech.name}</h3>
                    <button type="button" class="pedia-help" data-pedia-open="${selectedTech.id}" data-testid="tech-pedia-btn" title="Open ${escAttr(selectedTech.name)} in the Civilopedia" aria-label="Civilopedia: ${escAttr(selectedTech.name)}">?</button>
                    <span class="tech-detail-era" data-testid="tech-detail-era" title="Era">${eraName(selectedTech.era)}</span>
                  </div>
                  <p class="tech-detail-meta" data-testid="tech-detail-cost">Cost ${researchCostText(this.treeCostLabel(civ, selectedTech.id), turnsN, ' at current rate')} · <span class="tech-state-pill tech-${selectedState}">${selectedState}</span></p>
                </div>
                <div class="tech-sheet-cta">${cta}</div>
              </div>
              <div class="tech-sheet-body">
                ${
                  selectedState === 'researching'
                    ? `<div class="tech-detail-prog" data-testid="tech-detail-prog"><div class="tech-detail-prog-bar"><i style="width:${Math.round(Math.max(0, Math.min(1, civ.researchProgress / Math.max(1, g.researchCost(civ, selectedTech.id)))) * 100)}%"></i></div><div class="tech-detail-prog-lbl"><span class="num">${civ.researchProgress} / ${g.researchCost(civ, selectedTech.id)}</span><span data-testid="tech-detail-prog-eta">${techProgEta(turns)}</span></div></div>`
                    : ''
                }
                ${goalBox}
                <p class="tech-detail-blurb">${techBlurb(this.game, selectedTech)}</p>
                <div class="tech-detail-section"><span class="lbl">Prerequisites</span><div class="tech-chip-row">${prereqs}</div></div>
                <div class="tech-detail-section"><span class="lbl">Leads to</span><div class="tech-chip-row">${leads}</div></div>
                <div class="tech-detail-section"><span class="lbl">Unlocks</span><div class="tech-unlocks">${unlockBits || `<span class="muted">${techBlurb(g, selectedTech)}</span>`}</div></div>
              </div>
            </div>`;
        })()
      : '<div class="tech-detail empty" data-testid="tech-detail"><p class="muted">Select an advance</p></div>';

    // Settings summary (the collapsed Rates header). Rebuilt by refreshRates when a slider
    // moves, like the HUD and the cards (TREE-SUMMARY-STALE).
    const sumCurrent = (b: number): string => {
      const cur = civ.researching ? getTech(civ.researching) : undefined;
      const t = cur && b > 0 ? estimateResearchTurns(civ, cur, b, g.researchCost(civ, cur.id)) : null;
      return `${glyph('tech')} <strong>${cur?.name ?? 'No research'}</strong>${cur && t != null ? ` · ${t}t` : ''}`;
    };
    const sumRates = (b: number): string =>
      `Sci ${civ.scienceRate * 10}% · ${b}/turn${goalId ? ` · ${glyph('goal', 'glyph glyph-inline')} ${escAttr(getTech(goalId)?.name ?? '')}` : ''}`;
    const ratesOnce = this.techRatesOnce;
    this.techRatesOnce = false;
    overlay.innerHTML = `
      <div class="modal tech-modal tech-tree-modal" data-testid="tech-modal">
        ${this.modalTitlebar('Research', `<span data-testid="tech-known-count">Known ${civ.techs.length}/${TECHS.length}</span>`)}
        <div class="modal-body tech-body">
          ${this.techAdviceHtml()}
          <details class="tech-settings" data-testid="tech-settings"${compact && !this.techSettingsOpen && !ratesOnce ? '' : ' open'}>
          <summary class="tech-settings-sum" data-testid="tech-settings-toggle">
            <span data-testid="tech-sum-current">${sumCurrent(beakers)}</span>
            <span class="muted" data-testid="tech-sum-rates">${sumRates(beakers)}</span>
            <span class="tech-settings-more" aria-hidden="true">Rates ${glyph('chevdown', 'glyph glyph-inline')}</span>
          </summary>
          <div class="tech-toolbar">
            <label class="tech-rate">Science
              <input name="sci-rate" data-testid="sci-rate" type="range" min="0" max="${g.maxRate(civ)}" value="${civ.scienceRate}" />
              <span data-testid="sci-val">${civ.scienceRate * 10}%</span>
            </label>
            <label class="tech-rate">Luxury
              <input name="lux-rate" data-testid="lux-rate" type="range" min="0" max="${g.maxRate(civ)}" value="${civ.luxRate}" />
              <span data-testid="lux-val">${civ.luxRate * 10}%</span>
            </label>
            <span class="tech-rate tax-rate" data-testid="tax-rate">Tax <strong data-testid="tax-val">${(10 - civ.scienceRate - civ.luxRate) * 10}%</strong></span>
            <span class="tech-rate muted" data-testid="rate-cap" title="Civ II: each rate is capped by your government">Max ${g.maxRate(civ) * 10}%${civ.anarchyTurns > 0 ? ' · no science in Anarchy' : ''}</span>
            <p class="tech-rates" data-testid="tech-rates">
              <span data-testid="tech-beakers">${plural(beakers, 'beaker')}/turn</span>
              <span class="sep">·</span>
              <span data-testid="tech-gold-tax">${goldFromTax} gold/turn from tax</span>
              ${zeroHint}
            </p>
            <p class="tech-current" data-testid="tech-current">
              Current: <strong>${current?.name ?? 'None'}</strong>
              ${current ? `(${civ.researchProgress}/${g.researchCost(civ, current.id)}${currentTurns != null ? `, ${plural(currentTurns, 'turn')}` : beakers <= 0 ? ', ∞ turns' : ''})` : ''}
            </p>
            ${
              // RESEARCH-TOOLTIP-PHONE: the HUD's hover explanation, reachable by tapping the
              // research chip (it opens this screen) on touch.
              current && beakers > 0
                ? `<p class="tech-eta-why muted" data-testid="tech-eta-why">${Math.min(civ.researchProgress ?? 0, g.researchCost(civ, current.id))}/${g.researchCost(civ, current.id)} beakers at +${beakers}/turn. ${App.RESEARCH_ETA_WHY}</p>`
                : ''
            }
            ${
              goalId
                ? `<p class="tech-goal-line" data-testid="tech-goal-line">${glyph('goal')} Goal: <strong>${getTech(goalId)?.name ?? goalId}</strong> <span class="muted">(${goalPath.size} step${goalPath.size === 1 ? '' : 's'} left)</span> <button type="button" class="tech-goal-clear" data-testid="tech-goal-clear">Clear</button></p>`
                : ''
            }
            <label class="tech-filter">
              <input name="tech-dim" type="checkbox" data-testid="tech-dim" ${this.techHideDiscovered ? 'checked' : ''} />
              Hide discovered
            </label>
            <label class="tech-filter">
              <input name="tech-focus-edges" type="checkbox" data-testid="tech-focus-edges" ${this.techFocusEdges ? 'checked' : ''} />
              Focus edges
            </label>
            <span class="tech-hint muted">Drag / pinch / arrows · tap an advance for details · Esc closes</span>
          </div>
          </details>
          <div class="tech-main">
            <div class="tech-canvas-shell">
            <div class="tech-canvas-wrap" data-testid="tech-canvas" tabindex="0">
              <div class="tech-zoom-sizer" style="width:${Math.ceil(layout.width * tz)}px;height:${Math.ceil(layout.height * tz)}px">
              <div class="tech-canvas" data-testid="tech-canvas-inner"
                style="width:${layout.width}px;height:${layout.height}px;transform:scale(${tz})">
                ${bandsHtml}
                <svg class="tech-edges" width="${layout.width}" height="${layout.height}" aria-hidden="true">${edgesSvg}</svg>
                ${nodesHtml}
              </div>
              </div>
            </div>
            <div class="tech-zoom-ctl" data-testid="tech-zoom-ctl">
              <button type="button" data-tech-zoom="-1" data-testid="tech-zoom-out" aria-label="Zoom out">${glyph('zoomout')}</button>
              <span class="tech-zoom-val" data-testid="tech-zoom-val">${Math.round(tz * 100)}%</span>
              <button type="button" data-tech-zoom="1" data-testid="tech-zoom-in" aria-label="Zoom in">${glyph('zoomin')}</button>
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
            const cy = g.cityYield(c);
            acc.science += cy.science;
            acc.gold += cy.gold;
            acc.trade += cy.trade;
            return acc;
          },
          { science: 0, gold: 0, trade: 0 }
        );
      // Same beaker rate as the HUD / advisor ETAs (disorder cities add none).
      yld.science = this.playerEmpireBeakers();
      const beakersEl = overlay.querySelector('[data-testid="tech-beakers"]');
      const goldEl = overlay.querySelector('[data-testid="tech-gold-tax"]');
      if (beakersEl) beakersEl.textContent = `${plural(yld.science, 'beaker')}/turn`;
      if (goldEl) goldEl.textContent = `${yld.gold} gold/turn from tax`;
      const sumCur = overlay.querySelector('[data-testid="tech-sum-current"]');
      const sumRt = overlay.querySelector('[data-testid="tech-sum-rates"]');
      if (sumCur) sumCur.innerHTML = sumCurrent(yld.science);
      if (sumRt) sumRt.innerHTML = sumRates(yld.science);
      let hint = overlay.querySelector('[data-testid="tech-zero-hint"]') as HTMLElement | null;
      const rates = overlay.querySelector('[data-testid="tech-rates"]');
      if (yld.science <= 0) {
        const msg =
          yld.trade <= 0
            ? 'Need trade from cities/tiles'
            : (civ.scienceRate ?? 1) <= 0
              ? 'Science is at 0%: research stops (∞ turns). Raise the science rate.'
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
            yld.science > 0 ? estimateResearchTurns(civ, cur, yld.science, g.researchCost(civ, cur.id)) : Infinity;
          const tLabel = Number.isFinite(t) ? `, ${plural(t, 'turn')}` : ', ∞ turns';
          curEl.innerHTML = `Current: <strong>${cur.name}</strong> (${civ.researchProgress}/${g.researchCost(civ, cur.id)}${tLabel})`;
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
              ? estimateResearchTurns(civ, tech, yld.science, g.researchCost(civ, tech.id))
              : Infinity
            : null;
        const turnsLabel =
          turns === null ? '' : !Number.isFinite(turns) ? ' · ∞ turns' : ` · ${plural(turns, 'turn')}`;
        const turnsN = turns;
        const meta = el.querySelector('.tech-node-meta');
        if (meta) meta.textContent = `${researchCostText(this.treeCostLabel(civ, tech.id), turnsN)}`;
        const prereqNames = tech.requires.map((id) => getTech(id)?.name ?? id).join(', ');
        const unlock = unlockSummary(tech.id);
        el.title = [
          tech.name,
          `Cost ${researchCostText(this.treeCostLabel(civ, tech.id), turnsN)}`,
          prereqNames ? `Requires: ${prereqNames}` : 'Starting advance',
          techUnlockText(g, tech, unlock.text),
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
              ? estimateResearchTurns(civ, sel, yld.science, g.researchCost(civ, sel.id))
              : canPick
                ? Infinity
                : null;
          const turnsTxt =
            turns === null
              ? ''
              : !Number.isFinite(turns)
                ? ' · ∞ turns at current rate'
                : ` · ${plural(turns, 'turn')}`;
          const turnsN = turns;
          detailCost.innerHTML = `Cost ${researchCostText(this.treeCostLabel(civ, sel.id), turnsN, ' at current rate')} · <span class="tech-state-pill tech-${selState}">${selState}</span>`;
          // TREE-DETAIL-STALE-ETA: the progress row under it follows the same rate.
          const progEta = overlay.querySelector('[data-testid="tech-detail-prog-eta"]');
          if (progEta && selState === 'researching') progEta.textContent = techProgEta(turns);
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
      for (const city of coerceArrayProp<(typeof g.cities)[number]>(g, 'cities').filter((c) => c.civId === civ.id)) {
        g.refreshCityMood(city);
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
      const taxWas = 10 - civ.scienceRate - civ.luxRate;
      setScienceRate(civ, Number(sciRange.value));
      this.toastTaxShift(taxWas, 'science');
      syncRateLabels();
      // Moods first: a city tipping into disorder changes the beakers the HUD will show.
      refreshCityHappiness();
      refreshRates();
      this.updateHUD();
    });
    // Do not rebuild/refocus tech canvas on change — that steals focus and pans the tree

    const luxRange = overlay.querySelector('[data-testid="lux-rate"]') as HTMLInputElement;
    luxRange.addEventListener('keydown', stopRateKeyPan);
    luxRange.addEventListener('input', () => {
      const taxWas = 10 - civ.scienceRate - civ.luxRate;
      setLuxRate(civ, Number(luxRange.value));
      this.toastTaxShift(taxWas, 'luxuries');
      syncRateLabels();
      // Moods first: a city tipping into disorder changes the beakers the HUD will show.
      refreshCityHappiness();
      refreshRates();
      this.updateHUD();
    });

    overlay.querySelector('[data-testid="tech-sheet-toggle"]')?.addEventListener('click', () => {
      this.techSheetOpen = !this.techSheetOpen;
      const d = overlay.querySelector('[data-testid="tech-detail"]');
      d?.classList.toggle('sheet-open', this.techSheetOpen);
      const t = overlay.querySelector('[data-testid="tech-sheet-toggle"]');
      if (t) {
        t.setAttribute('aria-expanded', String(this.techSheetOpen));
        t.innerHTML = glyph(this.techSheetOpen ? 'chevdown' : 'chevup');
      }
    });
    overlay.querySelector('[data-testid="tech-settings"]')?.addEventListener('toggle', (ev) => {
      if (compact) this.techSettingsOpen = (ev.currentTarget as HTMLDetailsElement).open;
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
        this.techRevealSelected = true;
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
      const pickId = this.techSelectedId;
      if (!pickId) return;
      const state = techNodeState(civ, pickId);
      if (state !== 'available' && state !== 'researching') return;
      this.confirmResearchSwitch(pickId, () => this.researchFromTree(pickId));
    });

    bindPediaLinks(this, overlay);
    overlay.querySelector('[data-testid="tech-goal-btn"]')?.addEventListener('click', () => {
      if (!this.techSelectedId) return;
      sfxUiConfirm();
      civ.researchGoal = this.techSelectedId;
      const step = nextGoalStep(civ, civ.researchGoal);
      // Start the first step now unless a different advance is already under way.
      if (step && (!civ.researching || civ.researchProgress === 0)) {
        civ.researching = step; // (b226: a carried pool after a discovery stays)
      }
      this.showToast(`Research goal: ${getTech(civ.researchGoal)?.name}. Next: ${getTech(civ.researching ?? step ?? '')?.name ?? '—'}.`);
      if (this.sciencePickerGate && civ.researching) {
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
    overlay.querySelector('[data-testid="tech-goal-clear"]')?.addEventListener('click', () => {
      civ.researchGoal = null;
      this.showTech();
    });

    const wrap = overlay.querySelector('[data-testid="tech-canvas"]') as HTMLElement;
    // Zoom (buttons + two-finger pinch) keeps the viewport centre fixed.
    const setZoom = (next: number, cxp?: number, cyp?: number) => {
      const z = Math.max(0.45, Math.min(1.6, Math.round(next * 100) / 100));
      if (Math.abs(z - tz) < 0.01) return;
      const vw = wrap.clientWidth;
      const vh = wrap.clientHeight;
      const px = cxp ?? vw / 2;
      const py = cyp ?? vh / 2;
      const worldX = (wrap.scrollLeft + px) / tz;
      const worldY = (wrap.scrollTop + py) / tz;
      this.techZoom = z;
      this.techTreePanX = Math.max(0, worldX * z - px);
      this.techTreePanY = Math.max(0, worldY * z - py);
      this.showTech();
    };
    overlay.querySelectorAll('[data-tech-zoom]').forEach((b) =>
      b.addEventListener('click', () => setZoom(tz + Number((b as HTMLElement).dataset.techZoom) * 0.15))
    );
    wrap.addEventListener(
      'wheel',
      (ev) => {
        if (!ev.ctrlKey) return;
        ev.preventDefault();
        const r = wrap.getBoundingClientRect();
        setZoom(tz * Math.exp(-ev.deltaY * 0.01), ev.clientX - r.left, ev.clientY - r.top);
      },
      { passive: false }
    );
    const touches = new Map<number, { x: number; y: number }>();
    let pinchStart: { d: number; z: number } | null = null;
    wrap.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse') return;
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (touches.size === 2) {
        const [a, b] = [...touches.values()] as [{ x: number; y: number }, { x: number; y: number }];
        pinchStart = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), z: tz };
      }
    });
    wrap.addEventListener('pointermove', (ev) => {
      if (!touches.has(ev.pointerId)) return;
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pinchStart && touches.size === 2) {
        const [a, b] = [...touches.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
        const target = pinchStart.z * (d / pinchStart.d);
        if (Math.abs(target - tz) > 0.12) {
          const r = wrap.getBoundingClientRect();
          pinchStart = null;
          touches.clear();
          setZoom(target, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
        }
      }
    });
    const endTouch = (ev: PointerEvent) => {
      touches.delete(ev.pointerId);
      if (touches.size < 2) pinchStart = null;
    };
    wrap.addEventListener('pointerup', endTouch);
    wrap.addEventListener('pointercancel', endTouch);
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
      if (ev.pointerType !== 'mouse') return; // touch pans natively (and pinches)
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

    // First open: centre the view on the current research (or selection) instead of the far-left column.
    if (!this.techTreeCentered) {
      this.techTreeCentered = true;
      const focusId = civ.researching ?? this.techSelectedId;
      const node = focusId ? layout.nodes.find((n) => n.tech.id === focusId) : undefined;
      if (node) {
        this.techTreePanX = Math.max(0, (node.x + TECH_NODE_W / 2) * tz - (wrap.clientWidth || 600) / 2);
        this.techTreePanY = Math.max(0, (node.y + TECH_NODE_H / 2) * tz - (wrap.clientHeight || 400) / 2);
      }
    }
    queueMicrotask(() => {
      applyPan();
      // Keep a tapped advance clear of the peeking bottom sheet (phones).
      if (this.techRevealSelected) {
        this.techRevealSelected = false;
        const node = overlay.querySelector('.tech-node.selected') as HTMLElement | null;
        const sheet = overlay.querySelector('[data-testid="tech-detail"]') as HTMLElement | null;
        if (node && sheet) {
          const nr = node.getBoundingClientRect();
          const sr = sheet.getBoundingClientRect();
          const wr = wrap.getBoundingClientRect();
          const covered = sr.top < nr.bottom && sr.bottom > nr.top && sr.left < nr.right && sr.right > nr.left;
          if (covered && sr.top > wr.top + 40) {
            wrap.scrollTop += nr.bottom - sr.top + 16;
            syncPanFromScroll();
          } else if (covered && sr.left > wr.left + 40) {
            wrap.scrollLeft += nr.right - sr.left + 16;
            syncPanFromScroll();
          }
        }
      }
      wrap.focus({ preventScroll: true });
    });
    this.bindModalClose(overlay, () => {
      // Opened from the Science picker ("Open full tree…") with research still unset:
      // closing the tree goes back to the picker, not past the gate onto the map.
      if (this.sciencePickerGate && this.needsSciencePicker()) {
        this.showSciencePicker(this.sciencePickerDiscovered);
        return;
      }
      this.hideOverlay();
      if (this.game) this.game.screen = 'playing';
      this.screen = 'playing';
    });
  }

  /** In-game war confirm — no window.confirm (DIPLO-WAR-CRASH). On accept: declare war, return to map. */
  confirmDiploWar(tid: number, name: string): void {
    const g = this.game!;
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (!overlay) return;
    overlay.querySelector('.au-confirm-host')?.remove();
    const host = document.createElement('div');
    host.className = 'au-confirm-host';
    host.setAttribute('data-testid', 'diplo-war-confirm');
    host.innerHTML = `
      <div class="au-confirm" role="alertdialog" aria-modal="true" aria-labelledby="diplo-war-title" aria-describedby="diplo-war-desc">
        <header class="au-confirm__head">${glyph('sword')}<h3 class="au-confirm__title" id="diplo-war-title">Declare war?</h3></header>
        <div class="au-confirm__body" id="diplo-war-desc">
          <p class="au-confirm__lead">Declare war on the ${escAttr(name)}?</p>
          <p class="au-confirm__warn">${escAttr(warConsequence(g, tid))}</p>
        </div>
        <footer class="au-confirm__foot">
          <button type="button" class="btn btn--danger" data-testid="diplo-war-yes">${glyph('sword')}Declare war</button>
          <span class="spacer"></span>
          <button type="button" class="btn btn--secondary" data-testid="diplo-war-cancel">Cancel</button>
        </footer>
      </div>`;
    overlay.appendChild(host);
    const cleanup = () => host.remove();
    const cancel = () => {
      sfxUiCancel();
      cleanup();
    };
    host.querySelector('[data-testid="diplo-war-cancel"]')!.addEventListener('click', cancel);
    host.addEventListener('click', (ev) => {
      if (ev.target === host) cancel();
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
    (host.querySelector('[data-testid="diplo-war-cancel"]') as HTMLButtonElement | null)?.focus();
  }

  /** Diplomacy list: one leader medallion per contacted civ (DIRECTION §10). */
  showDiplo(): void {
    const g = this.game!;
    const civ = g.playerCiv;
    if (this.screen !== 'diplomacy') sfxUiOpenModal();
    this.screen = 'diplomacy';
    g.screen = 'diplomacy';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const bust = (c: (typeof CIVS)[number]) =>
      `<div class="diplo-bust dl-bust" data-testid="diplo-bust-${c.id}" data-civ="${c.id}" style="--civ-color:${c.color}; --civ-dark:${c.colorDark}">
        <div class="civ-portrait-inner" role="img" aria-label="Portrait of ${escAttr(g.leaderOf(c.id))}">
          <img class="civ-portrait-img" alt="" decoding="async" />
          <span class="leader-hair" aria-hidden="true"></span>
        </div>
      </div>`;
    const pillFor = (rel: string) =>
      /war/i.test(rel) ? 'dl-pill--war' : /alliance|peace/i.test(rel) ? 'dl-pill--peace' : /cease/i.test(rel) ? 'dl-pill--cease' : '';
    const rows = PLAYABLE_CIVS.filter((c) => {
      if (c.id === civ.id) return false;
      const st = g.civs[c.id];
      // Only met (or eliminated) civs — hide Unknown clutter
      return !!st && civ.met.includes(c.id);
    })
      .map((c) => {
        const st = g.civs[c.id];
        const style = `--civ:${c.color}; --civ-dark:${c.colorDark}`;
        if (!st || !st.alive) {
          return `<article class="diplo-row dl-card diplo-row-elim" data-testid="diplo-${c.id}" style="${style}">
            <div class="dl-medal">${bust(c)}<span class="dl-att">Gone</span></div>
            <div class="dl-body">
              <h3 class="dl-name">${escAttr(g.leaderOf(c.id))}</h3>
              <div class="dl-civ">${escAttr(c.name)} <span class="dl-pill">Eliminated</span></div>
            </div>
          </article>`;
        }
        const rel = relationLabel(civ, c.id);
        // DIPLO-CEASEFIRE-TURNS-HIDDEN: the countdown stays on the card after the herald closes.
        const ceaseLeft = rel === 'Cease-fire' ? ceasefireLeftText(civ, c.id) : '';
        // LOG-DIPLOMACY-HISTORY-LOST: when this status began ("Peace since T106"); unknown → nothing.
        g.syncTreatyHistory();
        const since = g.treatyHistoryLine(c.id);
        // What they think of us (memory + situation).
        const att = effectiveAttitude(g, c.id, civ.id);
        const hasEmbassy = civ.embassies.includes(c.id);
        const atWar = civ.atWar.includes(c.id);
        const allParts = attitudeParts(g, c.id);
        const parts = allParts.slice(0, 3);
        // DIPLO-FACTOR-COUNT (b219): the card shows the top 3 and says how many more the audience lists.
        const moreParts = allParts.length - parts.length;
        const treasury = Math.max(0, Math.floor(civ.gold));
        // DIPLO-GIFT-DEFAULT (b176-12): the same amounts as the audience, smallest first and
        // selected; the whole treasury only as "All (n)" (it was the default: 31, 10, All (31)).
        const amounts = giftAmounts(treasury);
        const giftOpts = treasury > 0
          ? amounts.map((n, i) => `<option value="${n}"${i === 0 ? ' selected' : ''}>${n}</option>`).join('') + `<option value="all"${amounts.length ? '' : ' selected'}>All (${treasury})</option>`
          : '<option value="0" selected>0</option>';
        const canSend = treasury > 0;
        const sendTitle = canSend ? `Send gift (treasury ${treasury})` : 'Treasury empty — cannot send gift';
        // Quick treaty buttons only show when they can act (the audience has the full terms).
        return `<article class="diplo-row dl-card dl-tone--${attitudeTone(att)}" data-testid="diplo-${c.id}" style="${style}">
          <div class="dl-medal" data-medal="${c.id}" aria-hidden="true">${bust(c)}<span class="dl-att">${attitudeLabel(att)}</span></div>
          <div class="dl-body">
            <h3 class="dl-name">${escAttr(g.leaderOf(c.id))}</h3>
            <div class="dl-civ">${escAttr(c.name)} <span class="dl-pill ${pillFor(rel)}" data-testid="diplo-treaty-${c.id}">${rel}${ceaseLeft ? ` · <span class="dl-pill__left" data-testid="diplo-cease-left-${c.id}">${ceaseLeft}</span>` : ''}</span>${hasEmbassy ? ' <span class="dl-pill dl-pill--murex">Embassy</span>' : ''}${g.civs[c.id]?.embassies?.includes(civ.id) ? ` <span class="dl-pill" data-testid="diplo-their-embassy-${c.id}" title="They have an embassy with us (we have ${hasEmbassy ? 'one' : 'none'} with them)">Their embassy</span>` : ''}</div>
            ${since ? `<div class="dl-since muted" data-testid="diplo-since-${c.id}">${escAttr(since)}</div>` : ''}
            <div class="dl-traits">${traitLabels(c.id).join(' · ')}</div>
            ${
              parts.length
                ? `<div class="diplo-row-why" data-testid="diplo-why-${c.id}">${parts
                    .map((p) => `<span class="dl-why"><span class="dl-why__v ${p.value > 0 ? 'is-pos' : 'is-neg'}">${p.value > 0 ? '+' : '−'}${Math.abs(p.value)}</span><span>${escAttr(p.label)}</span></span>`)
                    .join('')}${moreParts > 0 ? `<span class="dl-why dl-why--more muted" data-testid="diplo-why-more-${c.id}" title="Meet them for every reason">Top 3 · +${moreParts} more in the audience</span>` : ''}</div>`
                : ''
            }
          </div>
          <div class="dl-actions">
            <button type="button" class="btn btn--secondary btn--sm dl-meet diplo-meet-btn" data-meet="${c.id}" data-testid="diplo-meet-${c.id}" aria-label="Meet ${escAttr(g.leaderOf(c.id))} of the ${escAttr(c.name)}">${glyph('diplo')}Meet</button>
            <button type="button" class="btn btn--secondary btn--sm" data-peace="${c.id}" data-testid="diplo-peace-${c.id}" aria-label="Peace with the ${escAttr(c.name)}: open the audience"${rel === 'Cease-fire' || rel === 'No treaty' ? '' : ` disabled hidden title="${atWar ? 'A cease-fire comes first' : 'Already at peace'}"`}>Peace</button>
            <button type="button" class="btn btn--secondary btn--sm" data-cease="${c.id}" data-testid="diplo-cease-${c.id}" aria-label="Cease-fire with the ${escAttr(c.name)}: open the audience"${atWar ? '' : ' disabled hidden title="Not at war"'}>Cease-fire</button>
            ${hasEmbassy && !atWar ? `<button type="button" class="btn btn--secondary btn--sm" data-ally="${c.id}" data-testid="diplo-ally-${c.id}" aria-label="Alliance with the ${escAttr(c.name)}: open the audience">Alliance</button>` : ''}
            ${atWar ? '' : `<button type="button" class="btn btn--danger btn--sm" data-war="${c.id}" data-testid="diplo-war-${c.id}" aria-label="Declare war on the ${escAttr(c.name)}">${glyph('sword')}War</button>`}
          </div>
          <label class="dl-gift gift-wrap"><span>Gift</span>
            <select name="gift-amt-${c.id}" data-gift-amt="${c.id}" data-testid="gift-amt-${c.id}" ${canSend ? '' : 'disabled'}>${giftOpts}</select>
            <button type="button" class="btn btn--secondary btn--sm" data-gift="${c.id}" data-testid="gift-send-${c.id}" ${canSend ? '' : 'disabled'} title="${sendTitle}">Send</button>
          </label>
        </article>`;
      })
      .join('');
    overlay.innerHTML = `
      <div class="modal diplo-modal" data-testid="diplo-modal">
        ${this.modalTitlebar('Diplomacy', `Our reputation: ${reputationLabel(reputationOf(g, civ.id))}`)}
        <div class="modal-body">
        ${rows ? `<div class="dl-grid">${rows}</div>` : `<p class="dl-empty diplo-unmet">${glyph('explore')}<span>Not contacted. Our explorers have yet to meet another leader.</span></p>`}
        </div>
      </div>`;
    overlay.querySelectorAll('.diplo-bust').forEach((el) => {
      const bustEl = el as HTMLElement;
      const civId = Number(bustEl.dataset.civ);
      const leader = g.leaderOf(civId);
      this.bindLeaderPortrait(bustEl, civId, leader);
    });
    overlay.querySelectorAll('[data-war]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = Number((btn as HTMLElement).dataset.war);
        const name = CIVS[tid]?.name ?? 'them';
        // DIPLO-WAR-CRASH: avoid window.confirm (can discard Chromium tabs); in-game oak confirm.
        this.confirmDiploWar(tid, name);
      });
    });
    // Treaty buttons are proposals: the leader may refuse (and says why).
    // DIPLO-CARD-PEACE-CEASEFIRE-SILENT: the answer used to be a toast hidden under this
    // window. The buttons now put the offer through the Audience's own proposal path, which
    // opens the Audience on the leader's reply (stamp, relation, patience) — one effect per click.
    // CEASEFIRE-AUTO-PROPOSE / DIPLO-PEACE-BURNS-PATIENCE: these buttons open the Audience
    // with the offer selected; proposing (which spends patience) takes the Audience's click.
    const proposeFromRow = (tid: number, kind: 'peace' | 'ceasefire' | 'alliance') => {
      sfxUiOpenModal();
      showDiploMeetingOn(this, tid, kind);
    };
    const meet = (id: number) => {
      sfxUiOpenModal();
      this.showDiploMeeting(id);
    };
    overlay.querySelectorAll('[data-meet]').forEach((btn) => {
      btn.addEventListener('click', () => meet(Number((btn as HTMLElement).dataset.meet)));
    });
    overlay.querySelectorAll('[data-medal]').forEach((el) => {
      const id = Number((el as HTMLElement).dataset.medal);
      el.addEventListener('click', () => meet(id));
      el.addEventListener('keydown', (e) => {
        const k = (e as KeyboardEvent).key;
        if (k === 'Enter' || k === ' ') {
          e.preventDefault();
          meet(id);
        }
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
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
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
    this.bindModalClose(overlay);
  }

  /** Government picked in the comparison, awaiting "Start revolution". */
  govPick: GovernmentId | null = null;

  /** Face-to-face negotiation with one AI leader. */
  showDiploMeeting(civId: number): void {
    showDiploMeeting(this, civId);
  }

  /**
   * Show queued AI contacts (tribute demands, offers…). Returns true if a modal
   * opened; `onDone` runs after the last one is answered.
   */
  showDiploEvents(onDone?: () => void): boolean {
    return heraldPreroll(this, () => showNextDiploEvent(this, onDone));
  }

  /** Debug / e2e: force an AI contact event and show it. */
  debugDiploEvent(kind: DiploEventKind = 'demand-tribute', fromId?: number): boolean {
    const g = this.game;
    if (!g) return false;
    debugQueueDiploEvent(g, kind, fromId);
    return this.showDiploEvents();
  }

  /** Locked sliders in the Tax Rates dialog (Civ II Lock toggles); persists while the game runs. */
  taxLocks: { tax: boolean; lux: boolean; sci: boolean } = { tax: false, lux: false, sci: false };
  /** The ledger before the last slider move (TAX-SLIDER-NO-EFFECT); cleared when the dialog opens. */
  taxPrev: { net: number; beakers: number; lux: number; sci: number; luxRate: number } | null = null;
  /** The rates when the Tax Rates dialog opened, for its Cancel button (TAX-HINT b176-12). */
  taxOpenRates: { sci: number; lux: number } | null = null;

  /**
   * Civ II Tax Rate dialog: tax / luxury / science sliders (each capped live by the
   * government's maximum), Lock toggles, and the treasury picture (income, building
   * upkeep, net, beakers and turns to the next advance).
   */
  showTaxRates(): void {
    const g = this.game!;
    const civ = g.playerCiv;
    if (this.screen !== 'tax') {
      sfxUiOpenModal();
      this.taxPrev = null;
      this.taxOpenRates = { sci: civ.scienceRate, lux: civ.luxRate };
    }
    this.screen = 'tax';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    normalizedRates(civ);
    const max = g.maxRate(civ);
    const anarchy = civ.anarchyTurns > 0;
    const locks = this.taxLocks;
    const tax = 10 - civ.scienceRate - civ.luxRate;
    const totals = () => {
      let beakers = 0;
      let lux = 0;
      let trade = 0;
      let n = 0;
      for (const c of g.cities) {
        if (c.civId !== civ.id || isInDisorder(c)) continue;
        const y = calcCityYield(c, g.map, civ, g.capitalDistance(c), g.cities);
        beakers += Math.max(0, y.science);
        lux += Math.max(0, y.luxuries);
        trade += Math.max(0, y.trade ?? 0);
        n += 1;
      }
      const ng = this.netGold();
      const cur = civ.researching ? getTech(civ.researching) : undefined;
      const turns = cur && beakers > 0 ? estimateResearchTurns(civ, cur, beakers, g.researchCost(civ, cur.id)) : null;
      return { ...ng, beakers, lux, cur, turns, trade, n };
    };
    const t = totals();
    // TAX-SLIDER-NO-EFFECT (b176-7): as in Civ II each city splits and rounds its own trade, so
    // with a few trade a city a 10% step can move nothing. Say so instead of looking broken.
    const prev = this.taxPrev;
    // TAX-HINT (b176-12): shown when a rate moved but its own column did not (Tax → net gold,
    // Luxury → luxuries, Science → beakers), not only when nothing at all changed: QA's
    // Lux 0 → 10% at about 3 trade a city bought no luxury while the gold column fell.
    const perCity = t.n ? Math.round(t.trade / t.n) : 0;
    const stuck: string[] = [];
    if (prev) {
      const prevTax = 10 - prev.sci - prev.luxRate;
      if (prevTax !== tax && prev.net === t.net) stuck.push(`Tax ${prevTax * 10}% → ${tax * 10}% moved no gold`);
      if (prev.luxRate !== civ.luxRate && prev.lux === t.lux) stuck.push(`Luxury ${prev.luxRate * 10}% → ${civ.luxRate * 10}% moved no luxuries`);
      if (prev.sci !== civ.scienceRate && prev.beakers === t.beakers) stuck.push(`Science ${prev.sci * 10}% → ${civ.scienceRate * 10}% moved no beakers`);
    }
    const noChangeHint = stuck.length
      ? `<p class="muted tax-no-change" data-testid="tax-no-change">${escAttr(stuck.join('; '))}. Each city rounds its own split of trade (Civ II), and with about ${perCity} trade a city a 10% step can move less than one. Larger steps, or more trade (roads, rivers, ocean), will show.</p>`
      : '';
    const slider = (key: 'tax' | 'lux' | 'sci', label: string, value: number) => `
      <div class="tax-row" data-testid="tax-row-${key}">
        <label class="tax-label" for="tax-${key}">${label}</label>
        <input name="tax-slider-${key}" id="tax-${key}" data-testid="tax-slider-${key}" type="range" min="0" max="${max}" value="${value}" ${locks[key] || (anarchy && key !== 'lux') ? 'disabled' : ''} />
        <span class="tax-val" data-testid="tax-val-${key}">${value * 10}%</span>
        <label class="tax-lock"><input name="tax-lock-${key}" type="checkbox" data-testid="tax-lock-${key}" data-lock="${key}" ${locks[key] ? 'checked' : ''} /> Lock</label>
      </div>`;
    overlay.innerHTML = `
      <div class="modal tax-modal" data-testid="tax-modal">
        ${this.modalTitlebar('Tax Rates', `${governmentLabel(civ)} · max ${max * 10}%`)}
        <div class="modal-body tax-body">
          <p class="muted" data-testid="tax-gov">Government: <strong>${governmentLabel(civ)}</strong> — each rate may be at most ${max * 10}%.${anarchy ? ' Anarchy: no taxes or science; all trade becomes luxuries.' : ''}</p>
          ${slider('tax', 'Tax', anarchy ? 0 : tax)}
          ${slider('lux', 'Luxury', anarchy ? 10 : civ.luxRate)}
          ${slider('sci', 'Science', anarchy ? 0 : civ.scienceRate)}
          <dl class="tax-ledger" data-testid="tax-ledger">
            <div><dt>Income</dt><dd data-testid="tax-income">+${t.income} gold</dd></div>
            <div><dt>Building upkeep</dt><dd data-testid="tax-upkeep">${minus(t.upkeep)} gold</dd></div>
            <div><dt>Net</dt><dd data-testid="tax-net">${signed(t.net)} gold / turn (treasury ${civ.gold})</dd></div>
            <div><dt>Science</dt><dd data-testid="tax-beakers">${plural(t.beakers, 'beaker')} / turn${t.cur ? ` → ${escAttr(t.cur.name)}${t.turns != null && Number.isFinite(t.turns) ? ` in ${plural(t.turns, 'turn')}` : ''}` : ''}</dd></div>
            <div><dt>Luxuries</dt><dd data-testid="tax-lux">${t.lux} / turn</dd></div>
          </dl>
          ${noChangeHint}
          <div class="btn-row"><button type="button" class="secondary" data-testid="btn-tax-cancel" title="Put the rates back as they were when this dialog opened">Cancel</button><button type="button" data-testid="btn-tax-done">Done</button></div>
        </div>
      </div>`;
    const apply = (key: 'tax' | 'lux' | 'sci', raw: number) => {
      this.taxPrev = { net: t.net, beakers: t.beakers, lux: t.lux, sci: civ.scienceRate, luxRate: civ.luxRate };
      // Civ II: a moved slider takes its share from the unlocked one(s); nothing may exceed the cap.
      let v = Math.max(0, Math.min(max, Math.round(raw)));
      const cur = { tax: 10 - civ.scienceRate - civ.luxRate, lux: civ.luxRate, sci: civ.scienceRate };
      const others = (['tax', 'lux', 'sci'] as const).filter((k) => k !== key);
      const free = others.filter((k) => !locks[k]);
      let rest = 10 - v;
      const fixed = others.filter((k) => locks[k]).reduce((a, k) => a + cur[k], 0);
      if (!free.length) return; // both others locked: nothing can move
      rest -= fixed;
      if (rest < 0) {
        v += rest;
        rest = 0;
      }
      const next = { ...cur, [key]: v };
      // One free slider absorbs everything; with two, the smaller keeps its value where it
      // can and the larger absorbs the change, spilling over the cap into the other.
      if (free.length === 1) {
        next[free[0]!] = rest;
      } else {
        const [big, small] = [...free].sort((a, b) => cur[b] - cur[a]) as ['tax' | 'lux' | 'sci', 'tax' | 'lux' | 'sci'];
        next[small] = Math.min(cur[small], rest);
        next[big] = rest - next[small];
        if (next[big] > max) {
          next[small] += next[big] - max;
          next[big] = max;
        }
      }
      if (next.tax > max || next.lux > max || next.sci > max) return;
      // SCIENCE-ZERO-WORDING (b211): tax taking up what another slider gave up is said.
      if (key !== 'tax' && next.tax !== cur.tax) this.toastTaxShift(cur.tax, key === 'sci' ? 'science' : 'luxuries', next);
      civ.scienceRate = next.sci;
      civ.luxRate = next.lux;
      normalizedRates(civ);
      for (const c of g.cities) if (c.civId === civ.id) g.refreshCityMood(c);
      this.updateHUD();
      this.showTaxRates();
    };
    overlay.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((el) => {
      const key = el.id.replace('tax-', '') as 'tax' | 'lux' | 'sci';
      el.addEventListener('input', () => {
        const v = Math.min(max, Number(el.value));
        el.value = String(v); // clamp live: the thumb never passes the government cap
        const lab = overlay.querySelector(`[data-testid="tax-val-${key}"]`);
        if (lab) lab.textContent = `${v * 10}%`;
      });
      el.addEventListener('change', () => apply(key, Number(el.value)));
    });
    overlay.querySelectorAll<HTMLInputElement>('[data-lock]').forEach((el) => {
      el.addEventListener('change', () => {
        const key = el.dataset.lock as 'tax' | 'lux' | 'sci';
        this.taxLocks = { ...this.taxLocks, [key]: el.checked };
        this.showTaxRates();
      });
    });
    const close = () => {
      this.hideOverlay();
      if (this.game) this.game.screen = 'playing';
      this.screen = 'playing';
      this.updateHUD();
    };
    overlay.querySelector('[data-testid="btn-tax-done"]')?.addEventListener('click', close);
    overlay.querySelector('[data-testid="btn-tax-cancel"]')?.addEventListener('click', () => {
      const o = this.taxOpenRates;
      if (o) {
        civ.scienceRate = o.sci;
        civ.luxRate = o.lux;
        normalizedRates(civ);
        for (const c of g.cities) if (c.civId === civ.id) g.refreshCityMood(c);
      }
      close();
    });
    this.bindModalClose(overlay, close);
  }

  /** PLAY83: turns of anarchy a revolution started this turn really lasts (Oedo-year rule). */
  revolutionLen(): number {
    const g = this.game!;
    return revolutionAnarchyTurns(g.turn, g.hasWonder(g.playerCiv.id, 'liberty'));
  }

  showGov(): void {
    const g = this.game!;
    const civ = g.playerCiv;
    if (this.screen !== 'gov') {
      sfxUiOpenModal();
      this.govPick = null;
    }
    this.screen = 'gov';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const cur = getGovernment(civ.government);
    // Hall of Free Assembly (Civ II Statue of Liberty): every government is selectable.
    const avail = selectableGovernments(civ);
    const inAnarchy = civ.anarchyTurns > 0;
    const curLabel = governmentLabel(civ);
    const anarchyNote = inAnarchy
      ? ` · ${civ.anarchyTurns} → ${civ.pendingGovernment ? getGovernment(civ.pendingGovernment).name : '—'}`
      : '';
    const anarchyLen = this.revolutionLen();
    const liberty = g.hasWonder(civ.id, 'liberty');
    const cards = GOVERNMENTS.map((gov) => {
      const unlocked = avail.some((a) => a.id === gov.id);
      // GOV-ANARCHY-AUTOCRACY: do not badge interim autocracy (or any civics) as Current during anarchy
      const isCurrent = !inAnarchy && civ.government === gov.id;
      const isPending = inAnarchy && civ.pendingGovernment === gov.id;
      const picked = this.govPick === gov.id;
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
        isPending ? '<span class="gov-pending-pip" title="After anarchy">Next</span>' : '',
        // GOV-LOCK-LABEL: a locked government says so, and what it needs ("Needs Monarchy").
        !unlocked
          ? `<span class="gov-lock-chip" data-testid="gov-lock-${gov.id}"><span class="gov-lock" aria-hidden="true">${glyph('lock')}</span><span class="gov-lock-label">${reqTech ? `Needs ${escAttr(reqTech.name)}` : 'Locked'}</span></span>`
          : '',
      ]
        .filter(Boolean)
        .join('');
      const effects = govEffectRows(gov, civ)
        .map(
          (r) => `<div class="gov-eff${r.tone ? ` gov-eff-${r.tone}` : ''}"><dt>${r.label}</dt><dd>${escAttr(r.value)}</dd></div>`
        )
        .join('');
      return `<div class="gov-card ${stateClass}${picked ? ' picked' : ''}">
        <button type="button" data-gov="${gov.id}" data-testid="gov-${gov.id}" class="gov-pick ${stateClass}${picked ? ' picked' : ''}" title="${lockTitle}" ${unlocked && !isCurrent ? '' : 'aria-disabled="true"'}>
              <div class="gov-title-row">${titleBits}</div>
              <div class="gov-stats">
                ${govRatings(gov)
                  .map(
                    (r) => `<div class="gov-stat gov-stat-${r.good ? 'good' : r.level === 'Med' ? 'mid' : 'bad'}" title="${r.label}: ${r.level} — ${escAttr(r.why)}">
                  <span class="gov-stat-lab">${r.label}</span>
                  ${govPips(r.level)}
                  <span class="gov-stat-val">${r.level}</span>
                </div>`
                  )
                  .join('')}
              </div>
            </button>
        <dl class="gov-effects" data-testid="gov-effects-${gov.id}">${effects}</dl>
        <p class="gov-desc">${escAttr(gov.desc)}</p>
      </div>`;
    }).join('');
    const pickGov = this.govPick ? getGovernment(this.govPick) : null;
    const confirm = pickGov
      ? `<div class="btn-row gov-confirm" data-testid="gov-confirm">
          <span class="gov-confirm-text">Revolution → <strong>${pickGov.name}</strong>: ${anarchyLen} turn${anarchyLen > 1 ? 's' : ''} of anarchy (no science, heavy corruption).</span>
          <button type="button" data-testid="btn-gov-cancel">Cancel</button>
          <button type="button" class="danger" data-testid="btn-revolution">Start revolution</button>
        </div>`
      : '';
    overlay.innerHTML = `
      <div class="modal gov-modal" data-testid="gov-modal">
        ${this.modalTitlebar('Government')}
        <div class="modal-body">
        <p data-testid="gov-current">Current: <strong>${curLabel}</strong>${anarchyNote}</p>
        <p class="gov-current-desc muted">${inAnarchy ? 'Civil disorder — no government until order is restored.' : cur.desc}</p>
        <p class="gov-hint muted" data-testid="gov-anarchy-len">${
          // GOV-ANARCHY-HINT-STALE: in anarchy the hint is the countdown, not the cost of a revolution.
          inAnarchy
            ? `Anarchy ends in ${plural(civ.anarchyTurns, 'turn')}${civ.pendingGovernment ? `; then ${getGovernment(civ.pendingGovernment).name} takes effect` : ''}.`
            : `A revolution now means ${plural(anarchyLen, 'turn')} of anarchy${liberty ? ' (Hall of Free Assembly)' : ' (anarchy ends on the next Oedo year, every 4th turn)'}. Tap a government to compare, then confirm.`
        }</p>
        ${this.govAdviceHtml(civ, avail.map((a) => a.id))}
        <div class="gov-grid" data-testid="gov-grid">
          ${cards}
        </div>
        </div>
        ${confirm}
      </div>`;
    overlay.querySelectorAll('[data-gov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if ((btn as HTMLElement).getAttribute('aria-disabled') === 'true') {
          const id = (btn as HTMLElement).dataset.gov as GovernmentId;
          if (!inAnarchy && civ.government === id) this.showToast(`Already under ${getGovernment(id).name}.`);
          else this.showToast(btn.getAttribute('title') ?? 'Not available yet.');
          return;
        }
        sfxUiClick();
        this.govPick = (btn as HTMLElement).dataset.gov as GovernmentId;
        this.showGov();
        overlay.querySelector('[data-testid="gov-confirm"]')?.scrollIntoView({ block: 'nearest' });
      });
    });
    overlay.querySelector('[data-testid="btn-gov-cancel"]')?.addEventListener('click', () => {
      this.govPick = null;
      this.showGov();
    });
    overlay.querySelector('[data-testid="btn-revolution"]')?.addEventListener('click', () => {
      if (!this.govPick) return;
      sfxUiConfirm();
      g.changeGovernment(this.govPick);
      this.govPick = null;
      this.showGov();
      this.updateHUD();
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
    let selected: PediaEntry | undefined = entries.find((e) => e.id === this.pediaSelectedId) ?? entries[0];
    // PHILOSOPHY-CLAIM-ANY-HOLDER: the Civilopedia says so once the free advance is gone.
    const philNote = this.game?.philosophyFirstNote?.();
    const philFix = (e: PediaEntry): PediaEntry => {
      if (!philNote || e.category !== 'techs' || e.id !== 'philosophy') return e;
      const promise = getTech('philosophy')!.unlocks;
      return { ...e, blurb: e.blurb.replace(promise, philNote), lines: e.lines.map((l) => l.replace(promise, philNote)) };
    };
    if (selected) selected = philFix(selected);
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const catBtns = [
      { id: 'all' as const, label: 'All' },
      ...PEDIA_CATEGORIES,
    ]
      .map(
        (c) =>
          `<button type="button" role="tab" class="tab s2-tab${this.pediaCategory === c.id ? ' active' : ''}" aria-selected="${this.pediaCategory === c.id}" data-pedia-cat="${c.id}" data-testid="pedia-cat-${c.id}">${c.label}</button>`
      )
      .join('');
    const listHtml = entries.length
      ? entries
          .map(philFix)
          .map(
            (e) =>
              {
                const ico = this.pediaIconHtml(e, 40);
                return ico
                  ? `<button type="button" class="pedia-item pedia-item-ico${selected?.id === e.id ? ' active' : ''}" data-pedia-id="${e.id}" data-testid="pedia-item-${e.id}">
                <span class="pedia-item-art">${ico}</span>
                <strong class="pedia-item-name">${e.name}</strong>
                <span class="muted pedia-item-blurb">${e.blurb}</span>
              </button>`
                  : `<button type="button" class="pedia-item${selected?.id === e.id ? ' active' : ''}" data-pedia-id="${e.id}" data-testid="pedia-item-${e.id}">
                <strong>${e.name}</strong>
                <span class="muted">${e.blurb}</span>
              </button>`;
              }
          )
          .join('')
      : emptyState({
          icon: 'pedia',
          line: this.pediaQuery.trim() ? `No entries match “${escAttr(this.pediaQuery.trim())}”.` : 'No entries in this section.',
          action: this.pediaQuery.trim() || this.pediaCategory !== 'all' ? { label: 'Show all entries', attrs: 'data-pedia-clear', testId: 'pedia-clear' } : undefined,
          testId: 'pedia-empty',
        });
    const detailHtml = selected
      ? `${this.pediaIconHtml(selected, 80) ? `<div class="pedia-art" data-testid="pedia-art" style="margin:0 0 0.4rem">${this.pediaIconHtml(selected, 80)}</div>` : ''}<h3 data-testid="pedia-detail-title">${selected.name}</h3>
         <p class="muted pedia-cat-label">${selected.category}</p>
         <ul class="pedia-detail-lines" data-testid="pedia-detail-lines">
           ${selected.lines.map((l) => `<li>${pediaLineHtml(l)}</li>`).join('')}
         </ul>`
      : '';
    overlay.innerHTML = `
      <div class="modal pedia-modal" data-testid="pedia-modal">
        ${this.modalTitlebar('Civilopedia', `${entries.length} entries`)}
        <div class="modal-body pedia-body">
          <div class="pedia-toolbar">
            <div class="tabs pedia-cats s2-tabs" role="tablist" aria-label="Civilopedia sections" data-testid="pedia-cats">${catBtns}</div>
            <input name="pedia-search" type="search" class="pedia-search" data-testid="pedia-search" aria-label="Search the Civilopedia"
              placeholder="Search…" value="${this.pediaQuery.replace(/"/g, '&quot;')}" />
          </div>
          <div class="pedia-split">
            <div class="pedia-list" data-testid="pedia-list">${listHtml}</div>
            <div class="pedia-detail" data-testid="pedia-detail"${selected ? '' : ' hidden'}>${detailHtml}</div>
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
    bindPediaLinks(this, overlay);
    // PEDIA-TABS-NO-SCROLL-HINT: the category strip scrolls on phones; show the fade/chevron.
    bindTabOverflow(overlay.querySelector('[data-testid="pedia-cats"]'), 'pedia');
    overlay.querySelector('[data-pedia-clear]')?.addEventListener('click', () => {
      this.pediaQuery = '';
      this.pediaCategory = 'all';
      this.pediaSelectedId = null;
      this.showPedia();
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

  /** Civ Score tab (Civ II World > Civilization Score): breakdown, rating so far, rivals. */
  renderScoreTab(): string {
    const g = this.game!;
    const pid = g.config.playerCivId;
    g.updateCivScores();
    const b = g.victory?.final ? g.victory.final.breakdown : g.scoreBreakdownFor(pid);
    const total = g.victory?.final ? g.victory.final.score : Math.max(0, b.total);
    const rating = civilizationRating(total, g.config.difficulty);
    const rivals = g.civs
      .filter((c) => c.alive && !c.isBarbarian && c.inGame !== false && (c.id === pid || g.playerCiv.met.includes(c.id)))
      // SCORE-MISMATCH-POSTGAME (b204): the player's row is the same number as the total.
      .map((c) => ({ c, s: c.id === pid ? total : c.score }))
      .sort((a, b2) => b2.s - a.s || a.c.id - b2.c.id)
      .map(
        ({ c, s }) =>
          `<li class="chip${c.id === pid ? ' chip--go' : ''}" data-testid="score-rival-${c.id}"><span class="civ-swatch" style="background:${CIVS[c.id]!.color}"></span>${esc(CIVS[c.id]!.name)} <span class="num">${s}</span></li>`
      )
      .join('');
    const diffLabel = DIFFICULTY_OPTIONS.find((d) => d.id === g.config.difficulty)?.label ?? g.config.difficulty;
    // CIV-SCORE-NO-FREEZE-DATE: name the turn/year the final score was frozen.
    let scoreFoot =
      '<span class="spacer"></span><button type="button" class="btn btn--secondary" data-testid="btn-retire">Retire now…</button>';
    if (g.victory) {
      const f = g.victory.final ?? g.finalScore();
      const when = f ? ` from turn ${f.turn} (${fmtYear(f.year)})` : '';
      scoreFoot = `<p class="t-caption" data-testid="score-final-note">Final score${when}; turns after the end are not scored.</p>`;
    }
    return `<div class="score-tab ds" data-testid="score-tab">
      <div class="t-eyebrow">Civilization score · ${esc(diffLabel)}</div>
      <div class="score-head">
        <h3 class="t-h2">${esc(g.leaderOf(pid))} ${esc(ratingTitle(rating))}</h3>
        <span class="chip chip--lapis">Civilization Rating <span class="num" data-testid="score-rating">${rating}%</span></span>
      </div>
      ${g.victory?.final ? `<p class="t-caption score-frozen" data-testid="score-frozen-note">These rows are the final score from turn ${g.victory.final.turn}: citizens, pollution and peace as they were then, not today (the other advisors show today).</p>` : ''}
      ${scoreTableHtml(b, { total })}
      <hr class="rule" />
      <div class="t-eyebrow">Known civilizations</div>
      <ul class="score-rivals" data-testid="score-rivals">${rivals}</ul>
      <div class="win__foot" style="margin-top:16px">${scoreFoot}</div>
    </div>`;
  }

  showAdvisors(tab?: AdvisorTab): void {
    // STALE-STACK-POPUP (b176-11): a map "N units here" sheet must not outlive the map view.
    this.hideUnitsHere();
    const g = this.game!;
    // ADVISORS-LAST-TAB (b176-6): the Advisors button reopens the tab last viewed, not Overview.
    if (tab) this.advisorTab = tab;
    if (this.maybeShowSciencePicker()) return;
    // PROD-MODAL-CLOSE-BLOCKED-DISORDER: do not re-trap idle cities here —
    // player may have deferred production to fix civil disorder via Advisors.
    if (this.screen !== 'advisors') sfxUiOpenModal();
    this.screen = 'advisors';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const tabs: { id: AdvisorTab; label: string; icon: string; key?: string }[] = [
      { id: 'overview', label: 'Overview', icon: 'advisors' },
      { id: 'cities', label: 'Cities', icon: 'cities', key: 'F1' },
      { id: 'military', label: 'Military', icon: 'military', key: 'F2' },
      { id: 'attitude', label: 'Attitude', icon: 'advisors', key: 'F4' },
      { id: 'trade', label: 'Trade', icon: 'trade', key: 'F5' },
      { id: 'intel', label: 'Intelligence', icon: 'spy' },
      { id: 'log', label: 'Log', icon: 'log' },
      { id: 'score', label: 'Civ Score', icon: 'advisors' },
    ];
    const tabOn = (id: AdvisorTab) => this.advisorTab === id || (id === 'military' && this.advisorTab === 'casualties');
    // Text tabs (DIRECTION §5.3): views of one thing, never chunky plates.
    const tabBar = `<div class="tabs advisor-tabs s2-tabs" role="tablist" data-testid="advisor-tabs">${tabs
      .map(
        (t) =>
          `<button type="button" role="tab" class="tab s2-tab${tabOn(t.id) ? ' active' : ''}" aria-selected="${tabOn(t.id)}" data-advisor-tab="${t.id}" data-testid="advisor-tab-${t.id}"${t.key ? ` title="${t.label} (${t.key})"` : ''}>${glyph(t.icon)}<span>${t.label}</span></button>`
      )
      .join('')}</div>`;
    // Defense Minister: Units / Casualties page toggle (Civ II ADV-13).
    const milToggle =
      this.advisorTab === 'military' || this.advisorTab === 'casualties'
        ? `<div class="tabs page-tabs" role="tablist" aria-label="Defense Minister page"><button type="button" role="tab" class="tab" data-advisor-tab="military" data-testid="mil-page-units" aria-selected="${this.advisorTab === 'military'}">Units</button><button type="button" role="tab" class="tab" data-advisor-tab="casualties" data-testid="mil-page-casualties" aria-selected="${this.advisorTab === 'casualties'}">Casualties</button></div>`
        : '';
    if (this.advisorTab !== 'overview') {
      const body =
        milToggle +
        (this.advisorTab === 'cities'
          ? renderCitiesTab(this)
          : this.advisorTab === 'military'
            ? renderMilitaryTab(this)
            : this.advisorTab === 'casualties'
              ? renderCasualties(this)
              : this.advisorTab === 'attitude'
                ? renderAttitudeTab(this)
                : this.advisorTab === 'trade'
                  ? renderTradeTab(this)
                  : this.advisorTab === 'intel'
                    ? renderIntelTab(this)
                    : this.advisorTab === 'score'
                      ? this.renderScoreTab()
                      : renderLogTab(this));
      overlay.innerHTML = `
      <div class="modal advisors-modal advisors-wide" data-testid="advisors-modal">
        ${this.modalTitlebar('Advisors')}
        <div class="modal-body">${tabBar}${body}</div>
      </div>`;
      this.bindModalClose(overlay);
      bindTabOverflow(overlay.querySelector('[data-testid="advisor-tabs"]'), 'advisors');
      overlay.querySelectorAll('[data-advisor-tab]').forEach((b) =>
        b.addEventListener('click', () => {
          sfxUiClick();
          this.showAdvisors((b as HTMLElement).dataset.advisorTab as AdvisorTab);
        })
      );
      if (this.advisorTab === 'cities') bindCitiesTab(this, overlay);
      else if (this.advisorTab === 'military') bindMilitaryTab(this, overlay);
      else if (this.advisorTab === 'score') {
        overlay.querySelector('[data-testid="btn-retire"]')?.addEventListener('click', () => {
          sfxUiClick();
          this.showRetire();
        });
        bindReportCommon(this, overlay);
      } else if (this.advisorTab === 'log') bindLogTab(this, overlay);
      else bindReportCommon(this, overlay);
      return;
    }
    overlay.innerHTML = `
      <div class="modal advisors-modal advisors-wide advisors-overview" data-testid="advisors-modal">
        ${this.modalTitlebar('Advisors')}
        <div class="modal-body">
        ${tabBar}
        ${renderOverview(this)}
        </div>
      </div>`;
    this.bindModalClose(overlay);
    bindTabOverflow(overlay.querySelector('[data-testid="advisor-tabs"]'), 'advisors');
    bindReportCommon(this, overlay);
    overlay.querySelectorAll('[data-advisor-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        sfxUiClick();
        this.showAdvisors((b as HTMLElement).dataset.advisorTab as AdvisorTab);
      })
    );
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
    // SCIENCE-ADVISOR-ETA-MISMATCH: the engine's own per-turn figure, so every ETA agrees.
    return g.researchBeakers(civ);
  }

  /** Why the player's research ETA is ∞ (shown as a tooltip / hint next to '∞'). */
  noScienceReason(civ: { anarchyTurns: number; scienceRate?: number }): string {
    // SCIENCE-ZERO-RATE (b209): at 0% science say so and what to do, not just "no output".
    if (civ.anarchyTurns > 0) return 'No science during anarchy';
    if ((civ.scienceRate ?? 1) <= 0) return 'Science at 0%: raise the science rate (Tax Rates)';
    return 'No science output';
  }

  /**
   * SCIENCE-ADVISOR-CLOSE-DEAD: the picker is a forced gate (SP-03/04 — every entry,
   * including End Turn, routes here while research is unset), so it has no ✕.
   * Esc highlights the inline hint instead of a toast (toasts sit under the overlay).
   */
  flashSciencePickerHint(): void {
    const hint = this.root.querySelector('[data-testid="science-picker-hint"]') as HTMLElement | null;
    if (!hint) return;
    hint.classList.remove('is-flash');
    void hint.offsetWidth; // restart the CSS animation
    hint.classList.add('is-flash');
  }

  needsSciencePicker(): boolean {
    const g = this.game;
    if (!g) return false;
    const civ = g.playerCiv;
    ensureResearching(civ);
    // A research goal keeps choosing the next prerequisite (huts / free techs too).
    if (!civ.researching && civ.researchGoal) advanceResearchGoal(civ);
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

  /**
   * RESEARCH-SWITCH-NO-WARNING: switching to a different advance throws away the beakers
   * collected toward the current one (Civ II rule, kept). When that would lose anything,
   * ask first; otherwise (nothing collected, nothing under way, same advance) run at once.
   * Every research switch in the UI goes through here.
   */
  confirmResearchSwitch(techId: string, run: () => void): void {
    const civ = this.game?.playerCiv;
    const cur = civ?.researching ?? null;
    const lost = Math.max(0, Math.floor(civ?.researchProgress ?? 0));
    if (!civ || !cur || cur === techId || lost <= 0) {
      run();
      return;
    }
    const name = cur === 'future_tech' ? 'Future Tech' : getTech(cur)?.name ?? cur.replace(/_/g, ' ');
    const next = getTech(techId)?.name ?? techId.replace(/_/g, ' ');
    void confirmDialog(this, {
      title: 'Switch research?',
      body: `Switching research loses your ${lost} beaker${lost === 1 ? '' : 's'} toward ${escAttr(name)}. Switch anyway?`,
      confirmLabel: `Switch to ${escAttr(next)}`,
      cancelLabel: 'Keep researching',
      danger: true,
      testId: 'research-switch',
    }).then((ok) => {
      if (ok) run();
    });
  }

  /** Tech tree "Research this": start `techId` (the current advance keeps its beakers). */
  researchFromTree(techId: string): void {
    const g = this.game;
    if (!g) return;
    const civ = g.playerCiv;
    const state = techNodeState(civ, techId);
    if (state !== 'available' && state !== 'researching') return;
    sfxUiConfirm();
    if (civ.researching !== techId) {
      // RESEARCH-OVERFLOW (b226): the carried beakers go to the first pick after a discovery.
      if (civ.researching) civ.researchProgress = 0;
      civ.researching = techId;
    }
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
  }

  beginResearchFromPicker(techId: string): void {
    const g = this.game;
    if (!g) return;
    const civ = g.playerCiv;
    const avail = availableTechs(civ);
    if (!avail.some((t) => t.id === techId)) return;
    if (civ.researching && civ.researching !== techId && civ.researchProgress > 0) {
      this.confirmResearchSwitch(techId, () => {
        civ.researchProgress = 0;
        civ.researching = null;
        this.beginResearchFromPicker(techId);
      });
      return;
    }
    sfxUiConfirm();
    // RESEARCH-OVERFLOW (b226): after a discovery the beakers of the cities that came after it
    // (Civ II) wait for the next pick; only switching away from a started advance loses them.
    if (civ.researching && civ.researching !== techId) civ.researchProgress = 0;
    civ.researching = techId;
    this.dismissSciencePickerGate();
    this.hideOverlay();
    g.screen = 'playing';
    this.screen = 'playing';
    this.updateHUD();
    this.maybeShowProductionPicker(true);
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
    const wasOpen = this.screen === 'science-picker';
    if (!wasOpen) sfxUiOpenModal();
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
    // TECH-PICKER-ADVISED-NO-GOAL (#125 gap, Moments Off): the classic picker leads with the
    // same pick as the discovery card — the next step of the research goal, else the science
    // advisor's — marked and pre-selected (Civ II pre-selects the advised advance).
    const goalStep = nextGoalStep(civ, civ.researchGoal ?? null);
    const advice = adviseResearch(civ);
    const leadId = [goalStep, advice?.step].find((id) => !!id && avail.some((t) => t.id === id)) ?? null;
    const leadCaption = leadId && leadId === goalStep ? 'Your research goal' : 'Advised';
    if (!this.sciencePickerSelected && leadId) this.sciencePickerSelected = leadId;
    if (leadId) avail.sort((a, b) => (a.id === leadId ? -1 : b.id === leadId ? 1 : 0));

    // play84: a second open request (first city's delayed picker, HUD click, afterTurn) used
    // to rebuild the whole list; a rebuild between press and release swallowed that click.
    // Same content → keep the DOM and only sync the selection.
    const sig = `${this.sciencePickerDiscovered ?? ''}|${beakers}|${avail.map((t) => t.id).join(',')}`;
    const openEl = overlay.querySelector<HTMLElement>('[data-testid="science-picker"]');
    if (wasOpen && openEl && openEl.dataset.sig === sig) {
      this.syncSciencePickerSelection(overlay);
      return;
    }

    const discName = this.sciencePickerDiscovered
      ? TECHS.find((t) => t.id === this.sciencePickerDiscovered)?.name ??
        this.sciencePickerDiscovered.replace(/_/g, ' ')
      : null;
    const discTech = this.sciencePickerDiscovered ? getTech(this.sciencePickerDiscovered) : undefined;
    const lead = discName
      ? `We have discovered ${discName}. What next?`
      : 'Sire, what shall we research?';

    const rows = avail
      .map((tech) => {
        const turns =
          beakers > 0 ? estimateResearchTurns(civ, tech, beakers, g.researchCost(civ, tech.id)) : Infinity;
        const turnsLabel = !Number.isFinite(turns) ? '∞ turns' : `${plural(turns, 'turn')}`;
        const etaTitle = !Number.isFinite(turns) ? ` title="${escAttr(this.noScienceReason(civ))}"` : '';
        const blurb = techBlurb(g, tech);
        const short =
          blurb.length > 60 ? `${blurb.slice(0, 57).trimEnd()}…` : blurb;
        const selected = tech.id === this.sciencePickerSelected ? ' selected' : '';
        return `<button type="button" class="science-pick-row${selected}" data-testid="science-pick-${tech.id}" data-tech="${tech.id}">
          <span class="science-pick-main">
            <span class="science-pick-name">${escAttr(tech.name)}${tech.id === leadId ? ` <span class="science-pick-advised" data-testid="science-pick-advised">${leadCaption}</span>` : ''}</span>
            <span class="science-pick-meta">${researchCostText(g.researchCost(civ, tech.id), null)} · <span class="science-pick-eta" data-testid="science-pick-eta"${etaTitle}>${turnsLabel}</span></span>
          </span>
          <span class="science-pick-blurb">${escAttr(short)}</span>
        </button>`;
      })
      .join('');

    // SCIENCE-ADVISOR-SAME-LABEL (b194): Civ II prices the next advance by how many the civ
    // already knows, so every choice costs the same; say so instead of repeating a bare number.
    const costs = new Set(avail.map((t) => g.researchCost(civ, t.id)));
    const costNote =
      avail.length > 1 && costs.size === 1
        ? `<p class="science-picker-costnote muted" data-testid="science-pick-cost-note">Every advance costs ${[...costs][0]} beakers now: the price depends on how many advances we know, not on which one we pick.</p>`
        : '';
    const canBegin = !!this.sciencePickerSelected;
    overlay.innerHTML = `
      <div class="modal science-picker-modal" data-testid="science-picker" data-sig="${escAttr(sig)}" role="dialog" aria-modal="true" aria-labelledby="science-picker-title">
        <div class="civ2-titlebar">
          <span class="title-text" id="science-picker-title">Science Advisor</span>
        </div>
        <div class="modal-body science-picker-body">
          <p class="science-picker-lead" data-testid="science-picker-lead">${escAttr(lead)}</p>
          ${discoveryPediaHtml(this.sciencePickerDiscovered)}
          ${discTech ? `<p class="science-picker-unlocks" data-testid="science-picker-unlocks">${discTech.category ? `<span class="tech-cat tech-cat-${discTech.category}">${TECH_CATEGORY_LABEL[discTech.category]!.badge}</span> ` : ''}${escAttr(techBlurb(g, discTech))} <button type="button" class="advisor-deep-link" data-testid="science-disc-pedia">Civilopedia…</button></p>` : ''}
          ${beakers <= 0 ? `<p class="science-picker-nosci muted" data-testid="science-picker-nosci">${escAttr(this.noScienceReason(civ))} — turn counts show ∞ until beakers flow again.</p>` : ''}
          ${costNote}
          <div class="science-pick-list" data-testid="science-pick-list">${rows}</div>
          <p class="science-picker-hint" data-testid="science-picker-hint" role="status">Choose a research goal to continue.</p>
          <div class="btn-row science-picker-actions">
            <button type="button" class="advisor-deep-link" data-testid="science-open-tree">Open full tree…</button>
            <button type="button" class="btn btn--secondary" data-testid="science-later" title="Decide later: End Turn asks again (Esc)">Later</button>
            <button type="button" class="menu-btn-primary" data-testid="science-begin"${canBegin ? '' : ' disabled'}>Begin Research</button>
          </div>
        </div>
      </div>`;

    overlay.querySelectorAll('.science-pick-row').forEach((el) => {
      el.addEventListener('click', () => {
        sfxUiClick();
        this.sciencePickerSelected = (el as HTMLElement).dataset.tech ?? null;
        this.syncSciencePickerSelection(overlay);
      });
      el.addEventListener('dblclick', (ev) => {
        ev.preventDefault();
        const id = (el as HTMLElement).dataset.tech;
        if (id) this.beginResearchFromPicker(id);
      });
    });
    // SCIENCE-PICKER-LATER (b213): the new-advance prompt can be put off like a build prompt;
    // research waits and End Turn asks again before the turn ends.
    overlay.querySelector('[data-testid="science-later"]')?.addEventListener('click', () => {
      sfxUiCancel();
      this.dismissSciencePickerGate();
      this.hideOverlay();
      if (this.game) this.game.screen = 'playing';
      this.screen = 'playing';
      this.updateHUD();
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
    overlay.querySelector('[data-testid="science-disc-pedia"]')?.addEventListener('click', () => {
      sfxUiClick();
      this.pediaCategory = 'techs';
      this.pediaQuery = '';
      this.pediaSelectedId = discTech?.id ?? null;
      this.showPedia();
    });
    this.syncSciencePickerSelection(overlay);
  }

  /** Science picker: highlight the chosen row and enable Begin Research, in place. */
  syncSciencePickerSelection(overlay: HTMLElement): void {
    const sel = this.sciencePickerSelected;
    overlay.querySelectorAll<HTMLElement>('.science-pick-row').forEach((el) => el.classList.toggle('selected', !!sel && el.dataset.tech === sel));
    const begin = overlay.querySelector<HTMLButtonElement>('[data-testid="science-begin"]');
    if (begin) begin.disabled = !sel;
    // RESEARCH-HINT-STALE: once a goal is picked the hint says what Begin Research does.
    const hint = overlay.querySelector<HTMLElement>('[data-testid="science-picker-hint"]');
    if (hint) {
      const name = sel ? TECHS.find((t) => t.id === sel)?.name : null;
      const want = name ? `Begin Research to study ${name}.` : 'Choose a research goal to continue.';
      if (hint.textContent !== want) hint.textContent = want;
    }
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
    /** Engine-supplied picker heading (e.g. a lost wonder race); overrides "finished X". */
    lead?: string | null;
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
      // ARENA-T117-STALL (b210): a city whose box was closed this turn goes behind the cities not
      // yet asked; else the first one reopened forever and End Player Turn never got past it.
      const queue = idleQueue.slice().sort((a, b) => Number(this.prodDeferredTurn.has(a.cityId)) - Number(this.prodDeferredTurn.has(b.cityId)));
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
        // Engine3: entries flagged 'idle' did not finish anything (lost wonder race etc.).
        const lead = (next as { lead?: string }).lead ?? null;
        return { cityId: city.id, finishedName: next.finishedId === 'idle' ? null : next.finishedName, lead };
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
  maybeShowProductionPicker(hold = false, fromMenu = false): boolean {
    try {
      const g = this.game;
      if (g) for (const [id] of this.prodDeferredTurn) if (g.cities.find((c) => c.id === id)?.production) this.prodDeferredTurn.delete(id);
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
      // PROD-PROMPT-REPEATS (b212, b183 #31 Antium): the turn-start prompt asks once; a city
      // put off with Later holds (its "needs production" notice stays) until it gets a build.
      if (hold) {
        const t = this.nextIdleProductionTarget();
        if (t && this.prodDeferredTurn.has(t.cityId)) return false;
      }
      if (!fromMenu && this.menuIsOpen()) {
        this.promptAfterMenu = true;
        return false;
      }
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
    this.productionPickerLead = null;
    this.productionPickerSelected = null;
  }

  /**
   * PROD-MODAL-CLOSE-BLOCKED-DISORDER: Close / Esc defer — dismiss modal without
   * choosing production. City stays Idle; End Turn / Enter soft-surfaces again.
   */
  deferProductionPicker(): void {
    sfxUiCancel();
    {
      const g = this.game;
      const c = g && this.productionPickerCityId !== null ? g.cities.find((o) => o.id === this.productionPickerCityId) : undefined;
      // ENDTURN-REOPENS-PROD-DIALOG (b182-6): Civ II keeps building when the "What shall we
      // build next?" box is closed: the finished unit again (Repeat). A city left idle (Ask,
      // or a finished improvement) is not re-asked by Menu ▸ End Turn this turn.
      // X-CLEARS-BUILD (b182-6): in Ask mode too — the city never sits on an empty build.
      if (c && g && !c.production) {
        const q = coerceArrayProp<{ cityId: number; finishedId: string }>(g, 'playerProductionIdleQueue');
        const fin = q.find((e) => e.cityId === c.id)?.finishedId ?? c.lastBuilt ?? null;
        const ok = (id: string | null | undefined): id is string => {
          try {
            return !!id && canProduce(g.playerCiv, id) && g.cityCanProduce(c, id);
          } catch {
            return false;
          }
        };
        let pick: string | null = fin && UNIT_TYPES.some((u) => u.id === fin) && ok(fin) ? fin : null;
        // LATER-NULL-BUILD (b205): the finished id is no longer valid (obsolete, a building,
        // unknown) — fall back to a valid build instead of leaving the city on none: the
        // cheapest unit it can support, else the cheapest improvement, else Coinage.
        if (!pick && fin && !ok(fin)) {
          const unitsOk = UNIT_TYPES.filter((u) => ok(u.id)).sort((p, q) => p.cost - q.cost);
          const bldOk = BUILDINGS.filter((b) => !b.wonder && ok(b.id)).sort((p, q) => Number(!!p.coinage) - Number(!!q.coinage) || p.cost - q.cost);
          pick = unitsOk.find((u) => !g.unitSupportWarning(c, u.id))?.id ?? bldOk[0]?.id ?? unitsOk[0]?.id ?? null;
        }
        if (pick) {
          const unset = (c as { autoProd?: string }).autoProd == null;
          g.setProduction(c.id, pick);
          if (unset) delete (c as { autoProd?: string }).autoProd;
          if (c.production === pick) {
            const name = UNIT_TYPES.find((u) => u.id === pick)?.name ?? BUILDINGS.find((b) => b.id === pick)?.name ?? pick;
            g.statusMessage = `${c.name} producing ${name}.`;
          }
        }
      }
      if (c && g && !c.production) {
        this.prodDeferredTurn.set(c.id, g.turn);
        if (!this.idleSince.has(c.id)) this.idleSince.set(c.id, g.turn);
      }
      if (c && !c.production) this.notifs?.push({ id: `needprod-${c.id}`, kind: 'shield', text: `${c.name} needs production`, cityId: c.id, x: c.x, y: c.y });
    }
    this.dismissProductionPickerGate();
    this.hideOverlay();
    if (this.game) this.game.screen = 'playing';
    this.screen = 'playing';
    try {
      this.updateHUD();
    } catch {
      /* belt */
    }
    if (this.endTurnAfterPrompts && this.maybeShowProductionPicker(true, true)) return;
    this.continueEndTurnAfterPrompts();
  }

  /**
   * END-TURN-OPENS-PROMPT (b213, b183 #32 T565): End Turn asks once about each idle city not
   * yet put off (Civ II); when the player has answered (a build or Later), the turn ends.
   */
  endTurnAfterPrompts = false;
  continueEndTurnAfterPrompts(): void {
    if (!this.endTurnAfterPrompts) return;
    this.endTurnAfterPrompts = false;
    const g = this.game;
    if (!g || g.gameOver) return;
    if (!this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden')) return;
    if (this.maybeShowProductionPicker(true, true)) {
      this.endTurnAfterPrompts = true;
      return;
    }
    this.requestEndTurn(true);
    this.focusPlayShell();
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
    // A build chosen ends the city's Later hold.
    this.prodDeferredTurn.delete(city.id);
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
      return !!b?.wonder && !worldWonders.has(id) && !g.lostWonders?.includes(id);
    });
    const allowed =
      units.includes(prodId) || bldOnly.includes(prodId) || wonderOnly.includes(prodId);
    // TECH-GATE + coastal gate: owning player civ techs only; sea needs coast
    if (!allowed || !canProduce(g.playerCiv, prodId) || !g.cityCanProduce(city, prodId)) return;
    sfxUiConfirm();
    this.keepAutoProd(city, prodId);
    g.setProduction(city.id, prodId);
    // PROD-IDLE-STATUS-STALE: clear sticky idle line from completeProduction / hurry
    const prodName =
      UNIT_TYPES.find((u) => u.id === prodId)?.name ??
      BUILDINGS.find((b) => b.id === prodId)?.name ??
      prodId;
    g.statusMessage = `${city.name} producing ${prodName}.`;
    // ZERO-SHIELD-BEGIN (b214): a build started with no shields coming in never finishes; say so.
    // COINAGE-NEVER-FINISH (b228): Coinage never completes by design; no 'will never finish'.
    const zero = BUILDINGS.find((b) => b.id === prodId)?.coinage ? '' : this.zeroShieldReason(city);
    if (zero) {
      g.statusMessage = `${city.name} producing ${prodName}, but it will never finish: ${zero}`;
      this.showToast(`⚠ ${prodName} in ${city.name} will never finish. ${zero}`);
    }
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
      // PROD-PROMPT-REPEATS (b213): a city put off with Later is not asked again this turn.
      if (playerCityCount > 1 && this.nextIdleProductionTarget() && this.maybeShowProductionPicker(true, this.endTurnAfterPrompts)) return;
      this.continueEndTurnAfterPrompts();
    } catch {
      /* belt — production already applied */
    }
  }

  tipsEnabled(): boolean {
    return tipsOn();
  }

  setTipsEnabled(on: boolean): void {
    setTipsOn(on);
    this.hideTip();
    this.syncTips();
  }

  tipShown: { id: TipId; at: number; anchor: string } | null = null;
  tipTimer: number | null = null;
  tipQueued = false;

  /** Schedule a coach-mark check after layout settles. */
  syncTips(): void {
    if (this.tipQueued) return;
    this.tipQueued = true;
    requestAnimationFrame(() => {
      this.tipQueued = false;
      try {
        checkTutorial(this);
        maybeAutoEndTurn(this);
      } catch (e) {
        console.warn('tutorial/auto-end', e);
      }
      try {
        this.updateTip();
      } catch {
        /* tips are best-effort */
      }
    });
  }

  hideTip(): void {
    this.root.querySelector('[data-testid="coach-mark"]')?.classList.add('hidden');
    this.tipShown = null;
    if (this.tipTimer !== null) {
      window.clearTimeout(this.tipTimer);
      this.tipTimer = null;
    }
  }

  /** Which first-game tip applies right now (anchor: a test id, or 'map'). */
  currentTip(): { id: TipId; anchor: string } | null {
    const g = this.game;
    if (!g || !tipsOn() || this.screen !== 'playing' || g.turn > 80) return null;
    if (g.config.scenario) return null; // scripted / test scenarios
    if (!this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden')) return null;
    // Phones: one teaching surface at a time; tips wait until the controls strip is dismissed.
    if (this.isCompact() && this.root.querySelector('[data-testid="coach-strip"]:not([hidden])')) return null;
    const pid = g.config.playerCivId;
    const civ = g.playerCiv;
    const cities = g.cities.filter((c) => c.civId === pid);
    const sel = g.selectedUnit();
    const mine = sel && sel.civId === pid ? sel : null;
    const selType = mine ? g.getUnitType(mine.typeId) : null;
    const visible = (id: string) => {
      const el = this.root.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
      return !!el && el.offsetParent !== null && el.getBoundingClientRect().width > 0;
    };
    const movable = this.playerMovableUnits().length;
    const cands: [TipId, boolean, string][] = [
      ['found', !!selType?.settler && !cities.length && visible('btn-found'), 'btn-found'],
      ['research', cities.length > 0 && !civ.researching, 'hud-science'],
      ['move', !!mine && !selType?.settler && mine.movesLeft > 0, 'map'],
      ['explore', !!mine && g.turn >= 2 && !!selType && !selType.settler && selType.domain === 'land' && (visible('btn-explore') || visible('btn-sheet-more')), visible('btn-explore') ? 'btn-explore' : 'btn-sheet-more'],
      [
        'huts',
        g.units.some((u) => {
          if (u.civId !== pid) return false;
          for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
            const t = tileAt(g.map, u.x + dx, u.y + dy) as (Tile & { hut?: boolean }) | undefined;
            if (t?.hut && t.explored[pid]) return true;
          }
          return false;
        }),
        'map',
      ],
      ['city', cities.length > 0 && g.turn >= 3, 'map'],
      ['endturn', cities.length > 0 && movable === 0, 'btn-endturn'],
    ];
    for (const [id, ok, anchor] of cands) if (ok && !tipSeen(id)) return { id, anchor };
    return null;
  }

  updateTip(): void {
    const want = this.currentTip();
    const cur = this.tipShown;
    if (cur && (!want || want.id !== cur.id)) {
      // Condition passed (the player did the thing) — counts as learned once seen a moment.
      if (performance.now() - cur.at > 1500) markTipSeen(cur.id);
      this.hideTip();
    }
    if (!want) return;
    const el = this.root.querySelector('[data-testid="coach-mark"]') as HTMLElement | null;
    const text = el?.querySelector('.coach-mark-text') as HTMLElement | null;
    if (!el || !text) return;
    const def = TIPS.find((t) => t.id === want.id)!;
    const touch = this.usesTouch();
    text.textContent = touch ? def.touch : def.desk;
    el.dataset.tip = want.id;
    el.classList.remove('hidden');
    // Place next to its anchor, never over it.
    const bw = Math.min(300, innerWidth - 16);
    el.style.width = `${bw}px`;
    const bh = el.offsetHeight || 60;
    let left = (innerWidth - bw) / 2;
    let top = 0;
    const stage = this.root.querySelector('.map-stage') as HTMLElement | null;
    const sr = stage?.getBoundingClientRect();
    const anchorEl = want.anchor === 'map' ? null : (this.root.querySelector(`[data-testid="${want.anchor}"]`) as HTMLElement | null);
    if (anchorEl && anchorEl.getBoundingClientRect().width > 0) {
      const r = anchorEl.getBoundingClientRect();
      left = Math.max(8, Math.min(innerWidth - bw - 8, r.left + r.width / 2 - bw / 2));
      top = r.top > innerHeight / 2 ? r.top - bh - 12 : r.bottom + 12;
      el.dataset.side = r.top > innerHeight / 2 ? 'above' : 'below';
      el.style.setProperty('--arrow-x', `${Math.max(12, Math.min(bw - 12, r.left + r.width / 2 - left))}px`);
    } else {
      top = (sr?.top ?? 60) + 64;
      if (sr) left = Math.max(8, sr.left + (sr.width - bw) / 2);
      el.dataset.side = 'none';
      // B195 TIP-OVER-COACH-1024: the controls strip (and the autosave warning) share the top
      // centre; a map tip goes below whichever of them it would cover.
      for (const sel of ['[data-testid="coach-strip"]', '[data-testid="autosave-warning"]']) {
        const o = this.root.querySelector(sel) as HTMLElement | null;
        if (!o || o.hidden || getComputedStyle(o).visibility === 'hidden') continue;
        const r = o.getBoundingClientRect();
        if (!r.width || r.left >= left + bw || r.right <= left) continue;
        if (top < r.bottom && top + bh > r.top) top = r.bottom + 8;
      }
    }
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(Math.max(4, top))}px`;
    if (!cur || cur.id !== want.id) {
      this.tipShown = { id: want.id, at: performance.now(), anchor: want.anchor };
      if (this.tipTimer !== null) window.clearTimeout(this.tipTimer);
      this.tipTimer = window.setTimeout(() => {
        if (this.tipShown?.id === want.id) {
          markTipSeen(want.id);
          this.hideTip();
          this.syncTips();
        }
      }, 15000);
    }
  }

  /** Touch screens: show the zoom buttons (DIRECTION §6.2: off by default, pinch zooms). */
  zoomButtonsPref(): boolean {
    try {
      return localStorage.getItem('epoch-ii-zoom-buttons') === '1';
    } catch {
      return false;
    }
  }

  /** Player preferences (Options). */
  prefs(): { prodAsk: 'always' | 'smart' | 'never'; showGrid: boolean } {
    try {
      const raw = JSON.parse(localStorage.getItem('epoch-ii-prefs') ?? '{}') as { prodAsk?: string; showGrid?: boolean };
      const a = raw.prodAsk;
      // PLAY86 (CHOOSE-PRODUCTION-AUTOPICKS): the default is to ask; auto-picking is opt-in.
      return { prodAsk: a === 'smart' || a === 'never' ? a : 'always', showGrid: raw.showGrid === true };
    } catch {
      return { prodAsk: 'always', showGrid: false };
    }
  }

  setPref(key: 'prodAsk' | 'showGrid', value: string | boolean): void {
    try {
      const raw = JSON.parse(localStorage.getItem('epoch-ii-prefs') ?? '{}') as Record<string, unknown>;
      raw[key] = value;
      localStorage.setItem('epoch-ii-prefs', JSON.stringify(raw));
    } catch {
      /* storage blocked */
    }
  }

  /**
   * Per-city "when done" behaviour, stored on the city (saved with the game). A city
   * that never chose one follows Options → Ask for production: Always = Ask, else the
   * advisor picks. What this returns is what happens (the city screen shows it).
   */
  /**
   * BUILD-SWITCH-FLIPS-WHEN-DONE (b224): the player switching the build keeps the When done
   * they were looking at — a default Repeat no longer turns into Ask because the new build is
   * Engineers (SETTLER-DEFAULT-REPEAT applies to a city never set, not to a switch).
   */
  keepAutoProd(city: import('../game/types').City, nextId?: string): void {
    const c = city as { autoProd?: string };
    // SETTLER-DEFAULT-REPEAT (b194) stands: a switch to Engineers or Settlers keeps its Ask default.
    if (nextId && (UNIT_TYPES.find((u) => u.id === nextId)?.popCost ?? 0) > 0) return;
    if (c.autoProd !== 'repeat' && c.autoProd !== 'advisor' && c.autoProd !== 'ask') c.autoProd = this.cityAutoProd(city);
  }

  cityAutoProd(city: import('../game/types').City, unitId?: string | null): 'ask' | 'repeat' | 'advisor' {
    const v = (city as { autoProd?: string }).autoProd;
    if (v === 'repeat' || v === 'advisor' || v === 'ask') return v;
    // SETTLER-DEFAULT-REPEAT (b194): units that cost population (Settlers, Engineers) default
    // to Ask, so a city never drains itself building them over and over. Stored choices stand.
    const uid = unitId === undefined ? city.production ?? city.lastBuilt ?? null : unitId;
    const ut = uid ? UNIT_TYPES.find((u) => u.id === uid) : undefined;
    if (ut && (ut.popCost ?? 0) > 0) return 'ask';
    // REPEAT-DEFAULT (b179): a city and an Options setting that were never chosen default to
    // Repeat (a finished unit is built again; improvements and wonders still ask). An Options
    // choice the player made, Ask included, is honoured as before.
    const set = this.storedProdAsk();
    if (set === null) return 'repeat';
    return set === 'always' ? 'ask' : 'advisor';
  }

  /**
   * NO-LAYOUT-FEEDS-IT (b224): when no arrangement of the city's own tiles feeds it (checked:
   * Auto-assign's layout is the best one), name the remedies that apply to this city — polluted
   * tiles to clean, worked land to irrigate, a Harbor when it has ocean tiles — instead of a
   * generic list. Specialists still eat 2 food each, so they are not a food fix.
   */
  starveRemedies(c: import('../game/types').City): string[] {
    const g = this.game!;
    const civ = g.civs[c.civId];
    const offs: { dx: number; dy: number }[] = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && !(Math.abs(dx) === 2 && Math.abs(dy) === 2)) offs.push({ dx, dy });
    const at = (o: { dx: number; dy: number }) => g.map.tiles[c.y + o.dy]?.[wrapX(g.map, c.x + o.dx)];
    const worked = new Set(c.worked.map((o) => `${o.dx},${o.dy}`));
    const polluted = offs.filter((o) => at(o)?.pollution).length;
    const IRRIGABLE = new Set(['grassland', 'plains', 'desert', 'hills', 'tundra']);
    const dry = c.worked.filter((o) => { const t = at(o); return t && IRRIGABLE.has(String(t.terrain)) && !t.improvement && !t.pollution; }).length;
    const ocean = offs.some((o) => /ocean|coast|sea/.test(String(at(o)?.terrain ?? '')));
    const out: string[] = [];
    if (polluted) out.push(`clean ${polluted === 1 ? 'the polluted tile' : `its ${polluted} polluted tiles`} (Engineers or Settlers, p)`);
    if (dry) out.push(`irrigate ${dry === 1 ? 'a worked tile' : `${dry} worked tiles`} with no irrigation`);
    if (ocean && !(c.buildings ?? []).includes('harbor') && civ && canProduce(civ, 'harbor')) out.push('build a Harbor (+1 food on each ocean tile)');
    if (!out.length) out.push(worked.size ? 'transform or irrigate its land (Engineers)' : 'irrigate its land');
    return out;
  }

  /** The Options → Ask for production value the player actually chose, or null if never set. */
  storedProdAsk(): 'always' | 'smart' | 'never' | null {
    try {
      const a = (JSON.parse(localStorage.getItem('epoch-ii-prefs') ?? '{}') as { prodAsk?: string }).prodAsk;
      return a === 'always' || a === 'smart' || a === 'never' ? a : null;
    } catch {
      return null;
    }
  }

  /**
   * Advisor pick for an idle city: a defender if the city is empty, early settlers,
   * then the civic building that helps most at this size. Null when nothing fits.
   */
  /**
   * SETTLER-AUTOREPEAT-STALL (b230): a city does not build another Settler (Repeat or the
   * advisor) while one of its own Settlers sits idle, or while its food is 0 or below (QA:
   * Sumer kept building Settlers at T181/T191 with 3 idle at home and food stalled).
   */
  settlerStall(city: import('../game/types').City, id: string): boolean {
    const g = this.game;
    if (!g) return false;
    const ut = UNIT_TYPES.find((u) => u.id === id);
    if (!ut || !((ut as { popCost?: number }).popCost ?? 0)) return false;
    try {
      const idle = g.units.some((u) => u.civId === city.civId && u.homeCityId === city.id && ((g.getUnitType(u.typeId) as { popCost?: number }).popCost ?? 0) > 0 && !['goto', 'auto'].includes(String(u.orders ?? '')) && !(u as { gotoX?: number }).gotoX);
      if (idle) return true;
      return g.cityYield(city).food <= 0;
    } catch {
      return false;
    }
  }

  /**
   * UPKEEP-STALL-ADVICE (b230): with unit upkeep eating the city's shields, a building that
   * would take more than 40 turns is not advised (QA: Granary at 55 turns); the city panel's
   * support line says which units to disband instead.
   */
  upkeepStallBuild(city: import('../game/types').City, id: string): boolean {
    const g = this.game;
    if (!g || UNIT_TYPES.some((u) => u.id === id) || id === 'coinage') return false;
    try {
      const y = g.cityYield(city);
      if (!((y.upkeepShields ?? 0) > 0)) return false;
      const left = Math.max(0, g.prodCost(id) - (city.shields ?? 0));
      return y.shields <= 0 || Math.ceil(left / y.shields) > 40;
    } catch {
      return false;
    }
  }

  suggestProduction(city: import('../game/types').City, fallback = false): string | null {
    const g = this.game!;
    const civ = g.playerCiv;
    const ok = (id: string) => {
      try {
        // UPKEEP-ECONOMY (b206): the advisor never queues a unit the city could not support.
        if (UNIT_TYPES.some((u) => u.id === id) && g.unitSupportWarning(city, id)) return false;
        if (this.settlerStall(city, id)) return false;
        if (this.upkeepStallBuild(city, id)) return false;
        return canProduce(civ, id) && g.cityCanProduce(city, id) && !coerceCityArray(city, 'buildings').includes(id) && !g.worldProductionBlock(city, id);
      } catch {
        return false;
      }
    };
    const pid = g.config.playerCivId;
    const here = g.units.filter((u) => u.civId === pid && u.x === city.x && u.y === city.y);
    const defenders = here.filter((u) => {
      const ut = g.getUnitType(u.typeId);
      return ut.domain === 'land' && ut.role === 'military';
    }).length;
    const bestDefender = () =>
      unlockedUnits(civ)
        .map((id) => UNIT_TYPES.find((t) => t.id === id)!)
        .filter((t) => t && t.domain === 'land' && t.role === 'military' && ok(t.id))
        .sort((a, b) => b.defense - a.defense || a.cost - b.cost)[0]?.id ?? null;
    if (defenders === 0) {
      const d = bestDefender();
      if (d) return d;
    }
    const myCities = g.cities.filter((c) => c.civId === pid).length;
    const settlerOut = g.units.some((u) => u.civId === pid && g.getUnitType(u.typeId).settler && !g.getUnitType(u.typeId).engineer && (u.orders as string) !== 'auto');
    if (myCities < 6 && city.size >= 3 && g.turn < 200 && !settlerOut && ok('settler')) return 'settler';
    const coastal = isCoastal(g.map, city.x, city.y);
    const plan: [string, boolean][] = [
      ['temple', city.size >= 3 || city.unhappy > city.happy],
      ['library', city.size >= 2],
      ['marketplace', city.size >= 4],
      ['harbor', coastal && city.size >= 3],
      ['granary', city.size >= 5],
      ['aqueduct', city.size >= 7],
      ['courthouse', city.size >= 5],
      ['university', city.size >= 6],
      ['colosseum', city.size >= 8 || city.unhappy > city.happy],
      ['bank', city.size >= 7],
      ['factory', city.size >= 8],
      ['sewer', city.size >= 12],
    ];
    // ADVISOR-BANKRUPTS (b229): broke with tax at its cap, the advisers stop naming upkeep
    // buildings (QA: Library/Temple/Granary led to bankruptcy sales); a Marketplace (more
    // gold), then Coinage, then a defender; else nothing rather than more upkeep.
    const broke = (() => {
      try {
        return treasuryBroke(g);
      } catch {
        return false;
      }
    })();
    if (broke) {
      if (ok('marketplace')) return 'marketplace';
      if (ok('coinage')) return 'coinage';
      if (defenders < 2) {
        const d = bestDefender();
        if (d) return d;
      }
      return null;
    }
    for (const [id, want] of plan) if (want && ok(id)) return id;
    if (defenders < 2) {
      const d = bestDefender();
      if (d) return d;
    }
    // PROD-PROMPT-NO-ADVICE (b224, Pompeii after Walls): the advisers always name something
    // in the picker: a small city with a garrison still gets the first useful building.
    if (fallback) {
      const order = coastal ? ['harbor', 'granary', 'library', 'temple', 'marketplace', 'courthouse', 'aqueduct'] : ['granary', 'library', 'temple', 'marketplace', 'courthouse', 'aqueduct'];
      for (const id of order) if (ok(id)) return id;
      if (ok('coinage')) return 'coinage';
    }
    return null;
  }

  /**
   * Fewer taps per turn: idle cities pick their next item without a modal when the
   * player asked for it (Options / per-city toggle), with a "City → Item (change)" toast.
   */
  autoChooseProduction(): number {
    const g = this.game;
    if (!g) return 0;
    let mode: 'always' | 'smart' | 'never';
    try {
      mode = this.prefs().prodAsk;
    } catch {
      mode = 'always';
    }
    const pid = g.config.playerCivId;
    const queue = coerceArrayProp<{ cityId: number; finishedId: string; finishedName: string; lead?: string }>(g, 'playerProductionIdleQueue').slice();
    const idle = g.cities.filter((c) => c.civId === pid && !c.production);
    if (this.repeatStopGame !== g) {
      this.repeatStopGame = g;
      this.repeatStopSaid = new Map();
    }
    for (const c of g.cities) if (c.production) this.repeatStopSaid.delete(c.id);
    const done: { city: import('../game/types').City; name: string; lead?: string; again?: boolean }[] = [];
    for (const city of idle) {
      const entry = queue.find((e) => e.cityId === city.id);
      const flag = this.cityAutoProd(city, entry?.finishedId ?? null);
      let pick: string | null = null;
      let repeatBlocked = false;
      let blockedId: string | null = null;
      if (flag === 'repeat' && entry?.finishedId && UNIT_TYPES.some((u) => u.id === entry.finishedId)) {
        try {
          if (canProduce(g.playerCiv, entry.finishedId) && g.cityCanProduce(city, entry.finishedId)) pick = entry.finishedId;
          // REBUILD-AFTER-DISBAND (b206): Repeat skips a unit the city can no longer support
          // (Pompeii rebuilt the Warrior upkeep had just disbanded); the advisor picks instead.
          if (pick && (g.unitSupportWarning(city, pick) || this.settlerStall(city, pick))) {
            blockedId = pick;
            pick = null;
            repeatBlocked = true;
          }
        } catch {
          pick = null;
        }
      }
      // PLAY86: an Ask city is never auto-picked; it waits for the player's choice.
      if (flag === 'ask') continue;
      // REPEAT-DEFAULT: the default Repeat only repeats units; a finished improvement or
      // wonder (or nothing to repeat) still asks.
      if (!pick && !repeatBlocked && flag === 'repeat' && (city as { autoProd?: string }).autoProd == null && this.storedProdAsk() === null) continue;
      if (!pick) pick = this.suggestProduction(city);
      // REPEAT-STOP-SAYS-PICK (b229 #3): the advisor's fallback never picks the very unit
      // Repeat just refused (Babylon "stops repeating Settler" and then built a Settler).
      if (blockedId && pick === blockedId) pick = null;
      if (!pick && mode === 'never') {
        pick = canProduce(g.playerCiv, 'coinage') ? 'coinage' : null;
      }
      if (blockedId) {
        // REPEAT-STOP-EVERY-TURN (b228): said once until the city builds something again.
        // b229 #3: said only when the city goes on to something itself, naming it ("… and
        // builds Temple instead"); when the picker asks, it says why (can't support) and the
        // player's own choice (QA: Temple) is not followed by "stops repeating Settler".
        if (this.repeatStopSaid.get(city.id) !== blockedId) {
          const nm = UNIT_TYPES.find((u) => u.id === blockedId)?.name ?? blockedId;
          const pn = pick ? (UNIT_TYPES.find((u) => u.id === pick)?.name ?? BUILDINGS.find((b) => b.id === pick)?.name ?? pick) : null;
          const why = this.settlerStall(city, blockedId) && !g.unitSupportWarning(city, blockedId) ? 'its Settlers wait at home or its food is stalled' : 'it could not support another one';
          g.log(`${city.name} stops repeating ${nm}: ${why}. ${pn ? `It builds ${pn} instead.` : 'Choose what it builds next.'}`, 'info', city, [pid]);
        }
        this.repeatStopSaid.set(city.id, blockedId);
      }
      if (!pick) continue;
      // An automatic pick must not turn an unset When done into a stored choice.
      const unset = (city as { autoProd?: string }).autoProd == null;
      g.setProduction(city.id, pick);
      if (unset) delete (city as { autoProd?: string }).autoProd;
      if (city.production !== pick) continue;
      const name = UNIT_TYPES.find((u) => u.id === pick)?.name ?? BUILDINGS.find((b) => b.id === pick)?.name ?? pick;
      g.statusMessage = `${city.name} producing ${name}.`;
      done.push({ city, name, lead: entry?.lead, again: pick === entry?.finishedId });
    }
    if (done.length) {
      this.showProdToasts(done);
      // PLAY86: the next-action disc must not keep saying "Choose production" for a city
      // that was just auto-picked (one click then silently became Next Unit).
      this.updateHUD();
    }
    return done.length;
  }

  showProdToasts(items: { city: import('../game/types').City; name: string; lead?: string; again?: boolean }[]): void {
    // Auto-chosen builds are world events: they join the notification stack (task 25).
    for (const it of items.slice().reverse()) {
      // REPEAT-BUILDS-DUPLICATE (b229 #2): Repeat building the unit just finished said
      // "Babylon builds Warrior" beside "Babylon built Warrior."; the built line tells it.
      if (it.again && !it.lead) continue;
      this.notifs?.push({
        id: `prod-${it.city.id}-${this.game?.turn ?? 0}`,
        kind: 'shield',
        text: `${it.lead ? `${it.lead} ` : ''}${it.city.name} builds ${it.name}`,
        cityId: it.city.id,
        x: it.city.x,
        y: it.city.y,
      });
    }
  }

  hideProdToasts(): void {
    /* Production notices live in the notification stack now. */
  }

  /** Who else is building wonder `id`: our other cities (with shields) and rivals we have an embassy with. */
  wonderRaceNotes(city: import('../game/types').City, id: string): { own: string[]; rivals: string[] } {
    const g = this.game!;
    const pid = g.config.playerCivId;
    const cost = Math.max(1, g.prodCost(id));
    const builders = (civId: number): import('../game/types').City[] => {
      const fn = (g as unknown as { wonderBuilders?: (c: number, w: string, ex?: number) => import('../game/types').City[] }).wonderBuilders;
      if (typeof fn === 'function') return fn.call(g, civId, id, city.id) ?? [];
      return g.cities.filter((c) => c.civId === civId && c.production === id && c.id !== city.id);
    };
    const own = builders(pid).map((c) => `${c.name} (${c.shields}/${cost} shields)`);
    const rivals: string[] = [];
    const known = new Set<number>(coerceArrayProp<number>(g.playerCiv, 'embassies'));
    for (const civ of g.civs) {
      if (!civ || civ.id === pid || !known.has(civ.id)) continue;
      const cs = builders(civ.id);
      if (cs.length) rivals.push(`${CIVS[civ.id]?.name ?? 'Rival'} (${cs.map((c) => `${c.name} ${Math.min(99, Math.floor((c.shields / cost) * 100))}%`).join(', ')})`);
    }
    return { own, rivals };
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
    this.productionPickerLead = target.lead ?? null;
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
    const bldOnly0 = buildings.filter((id) => !BUILDINGS.find((b) => b.id === id)?.wonder);
    // IDLE-COINAGE (b224): an idle city sees Coinage first, not buried at the bottom.
    // COINAGE-ZERO-FIRST (b228): only when it would make gold (not '+0 gold/turn').
    const bldOnly = !city.production && bldOnly0.includes('coinage') && g.cityNetShields(city, g.cityYield(city), 'coinage') > 0 ? ['coinage', ...bldOnly0.filter((id) => id !== 'coinage')] : bldOnly0;
    const wonderOnly = buildings.filter((id) => {
      const b = BUILDINGS.find((x) => x.id === id);
      return b?.wonder && !worldWonders.has(id) && g.cityCanProduce(city, id);
    });
    // WONDER-LOST-OFFERED (b230 T2): a wonder lost with its city (Colossus, T360) was still
    // offered and Begin Production silently did nothing. Wonders the city cannot build are
    // shown greyed out with the reason, as in Civ II, and cannot be picked.
    const wonderBlocked = unlockedBuildings(civ)
      .filter((id) => BUILDINGS.find((x) => x.id === id)?.wonder && !cityBlds.includes(id) && !wonderOnly.includes(id))
      .map((id) => ({ id, why: g.worldProductionBlock(city, id) ?? (worldWonders.has(id) ? 'Already built elsewhere.' : 'Cannot be built here.') }));

    // Validate selection still available
    const allIds = [...units, ...bldOnly, ...wonderOnly];
    if (this.productionPickerSelected && !allIds.includes(this.productionPickerSelected)) {
      this.productionPickerSelected = null;
    }

    const capital = cities.find(
      (c) => c.civId === civ.id && coerceCityArray(c, 'buildings').includes('palace')
    );
    const yld = g.cityYield(city);
    const shieldPerTurn = g.cityNetShields(city, yld, null);
    const etaForCost = (cost: number, id?: string): string => {
      if (id && BUILDINGS.find((b) => b.id === id)?.coinage) return '—';
      if (id && id === city.production && g.productionReadyAtTurnEnd(city)) return 'next turn';
      const have = id ? g.productionSwitchPreview(city, id).shields : city.shields;
      const remain = Math.max(0, cost - have);
      if (remain === 0) return '1t';
      const per = id ? g.cityNetShields(city, yld, id) : shieldPerTurn;
      if (per <= 0) return '∞';
      return `${Math.max(1, Math.ceil(remain / per))}t`;
    };
    // BUILD-ETA-ROUNDS-DOWN: the ETA is ceil((cost − stored) / rate); show the stored shields
    // it counts ("1/10 · 3t") so a 10-shield Warrior at +3 doesn't read as rounding down.
    const costEta = (cost: number, id: string): string => {
      const eta = etaForCost(cost, id);
      const have = Math.min(cost, Math.max(0, g.productionSwitchPreview(city, id).shields));
      const per = g.cityNetShields(city, yld, id);
      const why = `${have} of ${plural(cost, 'shield')} stored · +${per}/turn`;
      return `<span class="prod-cost-eta" data-testid="prod-cost-eta-${id}" title="${escAttr(why)}">${have > 0 ? `${have}/${cost}` : cost} · ${eta}</span>`;
    };

    const lead = this.productionPickerLead
      ? `${this.productionPickerLead} What shall we build next?`
      : this.productionPickerFinishedName
      ? `${city.name} finished ${this.productionPickerFinishedName}. What shall we build next?`
      : `Sire, ${city.name} is idle. What shall we produce?${canProduce(g.playerCiv, 'coinage') ? ' (Coinage turns its shields into gold until you choose.)' : ''}`;

    const row = (id: string, name: string, cost: number, blurb: string) => {
      const selected = id === this.productionPickerSelected ? ' selected' : '';
      const blurbSafe = typeof blurb === 'string' ? blurb : '';
      const race = BUILDINGS.find((b) => b.id === id)?.wonder ? this.wonderRaceNotes(city, id) : null;
      const raceHtml = race && (race.own.length || race.rivals.length)
        ? `<span class="prod-race" data-testid="prod-race-${id}">${race.own.length ? `<span class="prod-race-own">⚑ Also being built in ${escAttr(race.own.join(', '))}</span>` : ''}${race.rivals.length ? `<span class="prod-race-rival">⚔ Rivals known to be building: ${escAttr(race.rivals.join('; '))}</span>` : ''}</span>`
        : '';
      const sw = g.productionSwitchPreview(city, id);
      const coin = !!BUILDINGS.find((b) => b.id === id)?.coinage;
      // BUY-SWITCH-PENALTY-WORDING: the switch outcome is never cut off; only the blurb is.
      const refund = sw.refund ? `refunds this turn's purchase (${sw.refund} gold) · ` : '';
      const keeps = sw.penalty ? `keeps ${sw.shields} of ${plural(sw.from, 'shield')} (category change halves them)` : sw.refund ? `keeps the ${plural(sw.from, 'shield')}` : '';
      const obsNote = coin ? '' : this.wonderObsoleteNote(city.civId, id);
      const head = coin ? `+${shieldPerTurn} gold/turn` : [obsNote, `${refund}${keeps}`].filter(Boolean).join(' · ');
      const room = Math.max(0, 60 - head.length - (head ? 3 : 0));
      const blurbShort = coin ? '' : blurbSafe.length > room ? (room > 8 ? `${blurbSafe.slice(0, room - 1).trimEnd()}…` : '') : blurbSafe;
      const note = coin ? head : [head, blurbSafe].filter(Boolean).join(' · ');
      const short = coin ? head : [head, blurbShort].filter(Boolean).join(' · ');
      const isUnit = UNIT_TYPES.some((u) => u.id === id);
      // BUY-UNSUPPORTABLE-UNIT: the same flag as the city screen's catalogue.
      const supWarn = isUnit ? g.unitSupportWarning(city, id) : '';
      const art = isUnit
        ? `<span class="prod-pick-art" aria-hidden="true" style="display:block;${this.unitSpriteStyle(id, 40, city.civId)}"></span>`
        : `<span class="prod-pick-art" aria-hidden="true" style="display:block;${this.buildingIconStyle(id, 32)}"></span>`;
      return `<button type="button" class="science-pick-row${selected}" data-testid="prod-pick-${id}" data-prod="${id}" style="display:grid;grid-template-columns:40px 1fr;column-gap:10px;align-items:center">
          <span style="grid-row:1 / span 3;display:flex;align-items:center;justify-content:center;width:40px">${art}</span>
          <span class="science-pick-main" style="grid-column:2">
            <span class="science-pick-name">${escAttr(name)}</span>
            <span class="science-pick-meta">${coin ? 'shields → gold' : costEta(cost, id)}${supWarn ? ` · <span class="prod-support-flag" data-testid="prod-support-flag-${id}" title="${escAttr(supWarn)}">⚠ can't support</span>` : ''}</span>
          </span>
          <span class="science-pick-blurb" style="grid-column:2"${short !== note ? ` title="${escAttr(note)}"` : ''}>${escAttr(short)}</span>
          ${raceHtml ? raceHtml.replace('<span class="prod-race"', '<span style="grid-column:2" class="prod-race"') : ''}
        </button>`;
    };

    let rows = '';
    // PROD-LIST-NO-HIGHLIGHT: a chosen item always sits on the tab shown, so Begin
    // Production never acts on a row the player cannot see.
    const opening = (() => {
      const ov = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
      return !ov || ov.classList.contains('hidden') || !ov.querySelector('[data-testid="production-picker"]');
    })();
    // PROD-PROMPT-NO-ADVICE (b224): an idle city's picker opens on the advised row, selected.
    if (!this.productionPickerSelected && opening && !city.production) {
      try {
        const a = gamePref('instantAdvice') ? productionAdvice(this, city)[0] : undefined;
        if (a && allIds.includes(a.id)) this.productionPickerSelected = a.id;
      } catch {
        /* no advice */
      }
    }
    const sel = this.productionPickerSelected;
    if (sel && opening) {
      const selTab = units.includes(sel) ? 'units' : wonderOnly.includes(sel) ? 'wonders' : 'buildings';
      if (selTab !== this.productionPickerTab) this.productionPickerTab = selTab;
    } else if (!sel && opening && (city.production || this.productionPickerTab === 'units')) {
      // PICKER-OPENS-UNITS (b210): the box opens on the tab of what the city builds, else the
      // tab the advisers point to (Neapolis finished a Temple: Buildings), not Units every time.
      const cur = city.production;
      let want: 'units' | 'buildings' | 'wonders' | null = cur ? (units.includes(cur) ? 'units' : wonderOnly.includes(cur) ? 'wonders' : bldOnly.includes(cur) ? 'buildings' : null) : null;
      if (!want) {
        try {
          const a = gamePref('instantAdvice') ? productionAdvice(this, city)[0] : undefined;
          if (a) want = units.includes(a.id) ? 'units' : wonderOnly.includes(a.id) ? 'wonders' : bldOnly.includes(a.id) ? 'buildings' : null;
        } catch {
          /* no advice */
        }
      }
      if (want) this.productionPickerTab = want;
      if (this.productionPickerTab === 'units' && bldOnly.length && units.length && units.every((id) => !!g.unitSupportWarning(city, id))) this.productionPickerTab = 'buildings';
    } else if (!sel && opening && this.productionPickerTab === 'units' && bldOnly.length && units.length && units.every((id) => !!g.unitSupportWarning(city, id))) {
      // CANT-SUPPORT-ALL-OPTIONS (b205): unit upkeep blocks units only — buildings and Coinage
      // never need support, so a city that can support no unit opens on its Buildings.
      this.productionPickerTab = 'buildings';
    }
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
      rows += wonderBlocked
        .map(({ id, why }) => `<button type="button" class="science-pick-row is-unavailable" data-testid="prod-pick-${id}" data-prod-blocked="${id}" disabled aria-disabled="true" title="${escAttr(why)}" style="opacity:.5;display:grid;grid-template-columns:40px 1fr;column-gap:10px">
          <span aria-hidden="true"></span><span class="science-pick-main" style="grid-column:2"><span class="science-pick-name">${escAttr(BUILDINGS.find((x) => x.id === id)!.name)}</span><span class="science-pick-meta">Unavailable</span></span>
          <span class="science-pick-blurb" style="grid-column:2" data-testid="prod-pick-why-${id}">${escAttr(why)}</span></button>`)
        .join('');
    } else {
      rows =
        bldOnly
          .map((id) => {
            const b = BUILDINGS.find((x) => x.id === id)!;
            return row(id, b.name, b.cost, this.buildingBlurb(city, id));
          })
          .join('') || '<span class="muted">No buildings available</span>';
    }

    const canBegin = !!this.productionPickerSelected;
    // PROD-ALL-UNSUPPORTED: every unit flagged "can't support" needs a way out on the spot.
    const noSupport = tab === 'units' && units.length > 0 && units.every((id) => !!g.unitSupportWarning(city, id));
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    trackPointerDowns();
    // PROD-DIALOG-CLICK-GRACE (b176-9): after End Turn the picker opens a moment later and
    // caught a click meant for the map. Like the Historians card, clicks in its first
    // MOMENT_CLICK_GRACE_MS are ignored (re-renders for a tab or a row keep the clock).
    const fresh = overlay.classList.contains('hidden') || !overlay.querySelector('[data-testid="production-picker"]');
    const prevList = fresh ? null : (overlay.querySelector('[data-testid="production-pick-list"]') as HTMLElement | null);
    const prevListScroll = prevList?.scrollTop ?? 0;
    const prevListTab = prevList?.dataset.tab;
    if (fresh) this.productionPickerOpenedAt = performance.now();
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal science-picker-modal production-picker-modal" data-testid="production-picker" role="dialog" aria-modal="true" aria-labelledby="production-picker-title">
        <div class="civ2-titlebar">
          <span class="title-text" id="production-picker-title">City Production</span>
          <button type="button" class="modal-x" data-testid="production-picker-x" aria-label="Close" title="Defer production (Esc)">${glyph('close')}</button>
        </div>
        <div class="modal-body science-picker-body">
          <p class="science-picker-lead" data-testid="production-picker-lead">${escAttr(lead)}</p>
          ${this.zeroShieldReason(city) ? `<p class="muted prod-zero-hint" data-testid="production-picker-zero-hint">${escAttr(this.zeroShieldReason(city))}</p>` : ''}
          <div class="prod-tabs" data-testid="production-picker-tabs">
            <button type="button" data-prod-pick-tab="units" class="${tab === 'units' ? 'active' : ''}">Units</button>
            <button type="button" data-prod-pick-tab="buildings" class="${tab === 'buildings' ? 'active' : ''}">Buildings</button>
            <button type="button" data-prod-pick-tab="wonders" class="${tab === 'wonders' ? 'active' : ''}">Wonders</button>
          </div>
          ${noSupport ? `<p class="muted prod-no-support" data-testid="production-no-support">No unit here can be supported by ${escAttr(city.name)}; buildings need no upkeep. ${bldOnly.some((id) => id !== 'coinage') ? '<button type="button" class="btn btn--secondary btn--sm" data-testid="production-no-support-buildings">Show Buildings</button> ' : ''}${bldOnly.includes('coinage') ? '<button type="button" class="btn btn--secondary btn--sm" data-testid="production-no-support-coinage">Build Coinage</button> ' : ''}<button type="button" class="btn btn--secondary btn--sm" data-testid="production-no-support-keep">${city.production ? `Keep ${escAttr(UNIT_TYPES.find((u) => u.id === city.production)?.name ?? BUILDINGS.find((b) => b.id === city.production)?.name ?? city.production)}` : 'Close, decide later'}</button></p>` : ''}
          <div class="science-pick-list" data-testid="production-pick-list">${rows}</div>
          <div class="btn-row science-picker-actions">
            <button type="button" class="btn btn--secondary" data-testid="production-later" title="Decide later (Esc)">Later</button>
            <button type="button" class="advisor-deep-link" data-testid="production-open-city">Open City…</button>
            <button type="button" class="menu-btn-primary" data-testid="production-begin"${canBegin ? '' : ` disabled title="Choose something to build first."`}>Begin Production</button>${canBegin ? '' : '<span class="muted" data-testid="production-begin-why">Choose something to build first.</span>'}
          </div>
        </div>
      </div>`;

    const pickerEl = overlay.querySelector('[data-testid="production-picker"]');
    // PROD-LIST-NO-HIGHLIGHT: a re-render keeps the list where it was, and the chosen row
    // is scrolled into view (it may sit below the visible part of the list).
    {
      const list = overlay.querySelector('[data-testid="production-pick-list"]') as HTMLElement | null;
      if (list) {
        if (!fresh && prevListTab === tab) list.scrollTop = prevListScroll;
        const selRow = list.querySelector('.science-pick-row.selected') as HTMLElement | null;
        if (selRow) {
          const lr = list.getBoundingClientRect();
          const rr = selRow.getBoundingClientRect();
          if (rr.top < lr.top) list.scrollTop -= lr.top - rr.top;
          else if (rr.bottom > lr.bottom) list.scrollTop += rr.bottom - lr.bottom;
        }
        list.dataset.tab = tab;
      }
    }
    for (const type of ['click', 'dblclick'] as const)
      pickerEl?.addEventListener(
        type,
        (ev) => {
          // Only a click whose press began before the picker appeared (the End Turn click,
          // or one meant for the map) and lands within the grace window is dropped.
          if (lastPointerDownAt < this.productionPickerOpenedAt && performance.now() - this.productionPickerOpenedAt < MOMENT_CLICK_GRACE_MS) {
            ev.preventDefault();
            ev.stopPropagation();
          }
        },
        true
      );
    overlay.querySelector('[data-testid="production-no-support-keep"]')?.addEventListener('click', () => this.deferProductionPicker());
    // CITY-PROMPT-NO-LATER (b204): like the other prompts, the 'what next' box has a Later.
    overlay.querySelector('[data-testid="production-later"]')?.addEventListener('click', () => {
      sfxUiCancel();
      this.deferProductionPicker();
    });
    overlay.querySelector('[data-testid="production-no-support-coinage"]')?.addEventListener('click', () => this.beginProductionFromPicker('coinage'));
    overlay.querySelector('[data-testid="production-no-support-buildings"]')?.addEventListener('click', () => {
      this.productionPickerTab = 'buildings';
      this.showProductionPicker();
    });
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
    decorateAdvice(this, overlay, city);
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

  /** Hall of Fame entry for the finished game (recorded once per game). */
  hallEntry(g: Game): HallEntry | null {
    if (g.config.scenario === 'arena') return null; // test-only arena: never in the Hall of Fame
    const v = g.victory;
    if (!v) return null;
    const f = g.finalScore();
    const civ = CIVS[g.config.playerCivId]!;
    const cheated = !!(g.config as { cheated?: boolean }).cheated;
    const won = v.winnerCivId === g.config.playerCivId;
    const outcome =
      v.type === 'retired'
        ? 'Retired'
        : v.type === 'score'
          ? won ? 'Led history at 2020' : 'Outscored at 2020'
          : v.type === 'science'
            ? won ? 'Reached the Far Star' : 'Lost the space race'
            : v.type === 'eliminated' ? 'Eliminated' : won ? 'Conquered the world' : 'Defeated';
    return {
      id: `${g.config.seed}-${g.config.playerCivId}-${f.turn}-${v.type}`,
      leader: g.leaderOf(g.config.playerCivId),
      civ: civ.name,
      difficulty: (DIFFICULTY_OPTIONS.find((d) => d.id === g.config.difficulty)?.label ?? g.config.difficulty) as string,
      score: f.score,
      rating: cheated ? 0 : f.rating,
      title: f.title,
      outcome,
      year: f.year,
      turn: f.turn,
      date: new Date().toISOString().slice(0, 10),
      cheated: cheated || undefined,
    };
  }

  showEndScreen(): void {
    if (playArrivalOnce(this, () => this.showEndScreen())) return;
    const g = this.game!;
    const v = g.victory!;
    // POSTGAME-ELIMINATION-NO-SCREEN: wiped out after playing on — a defeat screen that keeps
    // the stored result (and its Hall of Fame entry) and offers no Continue Playing.
    const elim = g.playerEliminated ?? null;
    const win = !elim && v.winnerCivId === g.config.playerCivId;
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
    // Civ II final tally for the player: score, Civilization Rating, title, Hall of Fame.
    const final = g.finalScore();
    const entry = this.hallEntry(g);
    const hall = entry ? recordHallOfFame(entry) : { entries: loadHallOfFame(), place: null, added: false };
    // HOF-NEW-ENTRY-ON-REPLAY (b216): the end screen is drawn more than once for one ending;
    // this game keeps its first verdict ("New entry" when it added the row). A loaded save is
    // a new Game, so replaying an ending already in the Hall of Fame is not new.
    if (entry) {
      const prev = hallAddedBy.get(g);
      if (prev && prev.id === entry.id && prev.score === entry.score) hall.added = prev.added || hall.added;
      hallAddedBy.set(g, { id: entry.id, score: entry.score, added: hall.added });
    }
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
    const keepPlaying = () => {
      sfxUiConfirm();
      g.continuePlaying();
      // POSTGAME-ELIMINATION-NO-SCREEN: a fallen civilization cannot play on; the screen
      // turns into its final, Eliminated form instead of opening a live HUD.
      if (g.gameOver) {
        for (const m of g.playerCityLossAlerts ?? []) this.shownLossAlerts.add(m);
        this.showEndScreen();
        return;
      }
      this.hideOverlay();
      this.screen = 'playing';
      this.updateHUD();
      this.showToast('Playing on — the score is final.');
    };
    // END-HEADER-FINAL-TURN / RETIRE-ZERO-TRIUMPH (b205): the header shows the final turn and
    // year (not the turn played on to), and a score-0 retirement is "A retirement", no triumph.
    const heading = elim || v.type === 'eliminated' ? 'Eliminated' : v.type === 'retired' ? 'Retirement' : win ? 'Victory' : 'Defeat';
    const leader = g.leaderOf(g.config.playerCivId);
    const fy = fmtYear;
    const kindLabel: Record<string, string> = { conquest: 'A conquest', science: 'A science', score: 'A time', retired: 'A retirement', wonder: 'A wonder' };
    const elimHtml = elim ? eliminationCopy(g, elim, v, final) : null;
    // History chart (score per civ over time), top 5 cities, wonders ledger, milestones.
    const pid = g.config.playerCivId;
    g.sampleScoreHistory();
    const seen = new Set<number>();
    for (const h of g.scoreHistory) for (const k of Object.keys(h.s)) seen.add(Number(k));
    const chartCivs = [...seen]
      .filter((id) => CIVS[id] && (id === pid || g.playerCiv.met.includes(id)))
      .sort((a, b) => Number(b === pid) - Number(a === pid) || a - b)
      .map((id) => ({ id, name: CIVS[id]!.name, color: CIVS[id]!.color, me: id === pid }));
    const wonderIds = new Set(BUILDINGS.filter((b) => b.wonder).map((b) => b.id));
    const topCities = [...g.cities]
      .filter((c) => c.civId !== BARBARIAN_CIV_ID)
      .sort((a, b) => b.size - a.size || b.buildings.filter((x) => wonderIds.has(x)).length - a.buildings.filter((x) => wonderIds.has(x)).length || a.id - b.id)
      .slice(0, 5);
    const ledger = BUILDINGS.filter((b) => b.wonder).map((b) => {
      const holder = g.cities.find((c) => c.buildings.includes(b.id));
      return {
        id: b.id,
        name: b.name,
        ownerCivId: holder ? holder.civId : null,
        ownerName: holder ? CIVS[holder.civId]?.name ?? '' : '',
        ownerColor: holder ? CIVS[holder.civId]?.color ?? '#888' : '#888',
        city: holder?.name ?? '',
      };
    });
    const milestones = (g.milestones ?? []).filter(
      (m) => m.kind === 'space' || m.kind === 'fall' || m.civIds.includes(pid) || m.kind === 'city'
    );
    if (elim) {
      // The stored result where it happened, then the fall (captureCity / revolt log their own).
      const at = milestones.findIndex((m) => m.turn > final.turn);
      milestones.splice(at < 0 ? milestones.length : at, 0, { turn: final.turn, year: final.year, kind: 'end', text: resultMilestoneText(g, v), civIds: [pid] });
      if (!milestones.some((m) => m.kind === 'fall' && m.civIds.includes(pid) && m.turn >= final.turn))
        milestones.push({ turn: elim.turn, year: elim.year, kind: 'fall', text: elimHtml!.milestone, civIds: [pid] });
    } else milestones.push({ turn: g.turn, year: g.year, kind: 'end', text: resultMilestoneText(g, v), civIds: [pid] });
    // SPACE-LOSS-CITIES-LINE-MISSING: "Your N cities still stand" was only in the sidebar's
    // orders panel, under the end screen (and not shown at all on a phone). A defeat that left
    // the civilization standing says so on the end screen itself.
    const myCities = g.cities.filter((c) => c.civId === pid).length;
    const standing = !win && !elim && v.type !== 'retired' && myCities ? `Your ${plural(myCities, 'city', 'cities')} still ${myCities === 1 ? 'stands' : 'stand'}.` : '';
    overlay.classList.add('endgame-host');
    overlay.innerHTML = `
      <div class="eg ds ${win ? 'eg--victory' : 'eg--defeat'}" data-testid="${win ? 'victory-screen' : 'defeat-screen'}"${elim ? ' data-eliminated="1"' : ''} role="dialog" aria-label="${heading}">
        <div class="eg__inner">
          <header class="eg__hero">
            <div class="t-eyebrow">${elim ? `Eliminated · ${fy(elim.year)}` : v.type === 'eliminated' ? `Eliminated · ${fy(g.year)}` : v.type === 'retired' && !(final.score > 0) ? `A retirement · ${fy(final.year)}` : `${kindLabel[v.type] ?? 'The'} ${win || v.type === 'retired' ? 'triumph' : 'defeat'} · ${fy(final.year)}`}</div>
            <h1 class="t-hero eg__title">${heading}</h1>
            <p class="t-lead eg__msg" data-testid="victory-message">${elimHtml ? elimHtml.lead : win || v.type === 'retired' ? v.message : esc(defeatLead(g, v))}</p>
            ${elimHtml ? `<p class="eg__msg" data-testid="eliminated-result">${elimHtml.result}</p>` : ''}
            ${standing ? `<p class="eg__msg" data-testid="defeat-cities">${esc(standing)}</p>` : ''}
            <p class="eg__meta" data-testid="end-meta">${({ conquest: 'Conquest', science: 'Space race', score: 'Time limit', retired: 'Retired', wonder: 'Wonder', eliminated: 'Eliminated' } as Record<string, string>)[v.type] ?? v.type} · Turns: ${final.turn} · Year: ${fy(final.year)}</p>
            ${barbNote}
            <div class="eg__rating" data-testid="end-rating">
              <h2 class="t-h2" data-testid="end-ruler-title">${esc(leader)} ${esc(final.title)}</h2>
              <span>Civilization Rating <span class="num" data-testid="end-rating-pct">${entry?.rating ?? final.rating}%</span></span>
              <span>Final score <span class="num" data-testid="end-final-score">${final.score}</span></span>
            </div>
          </header>
          <div class="eg__grid">
            <section class="eg__panel s-parch eg__chart">
              <div class="t-eyebrow">Score through history</div>
              ${historyChartSvg(g.scoreHistory, chartCivs)}
            </section>
            <section class="eg__panel s-parch">
              <div class="t-eyebrow">Greatest cities</div>
              <table class="eg__cities" data-testid="eg-top-cities">
                <thead><tr><th>City</th><th>Civ</th><th>Size</th><th>Wonders</th></tr></thead>
                <tbody>${topCities
                  .map((c) => `<tr><td><strong>${esc(c.name)}</strong></td><td><span class="civ-swatch" style="display:inline-block;width:9px;height:9px;margin-right:5px;background:${CIVS[c.civId]?.color ?? '#888'}"></span>${esc(CIVS[c.civId]?.name ?? '')}</td><td class="num">${c.size}</td><td class="num">${c.buildings.filter((x) => wonderIds.has(x)).length}</td></tr>`)
                  .join('')}</tbody>
              </table>
            </section>
            <section class="eg__panel s-parch">
              ${wonderLedgerHtml(ledger, pid, (id) => this.buildingIconStyle(id, 32))}
              <hr class="rule" />
              <div class="eg__stats end-stats" data-testid="end-stats">
                <span class="chip" data-testid="end-stat-score" title="The final score (the breakdown below). The running score during play was ${stats.score}.">Score ${final.score}</span>
                <span class="chip" data-testid="end-stat-cities">Cities ${stats.cities}</span>
                <span class="chip" data-testid="end-stat-techs">Techs ${stats.techs}</span>
                <span class="chip" data-testid="end-stat-units">Units ${stats.units}</span>
              </div>
              <div class="end-score-details" data-testid="end-score-details">
                <div class="t-eyebrow end-score-head">Score breakdown</div>
                ${scoreTableHtml(final.breakdown, { total: final.score, conquestBonus: final.conquestBonus, techs: g.playerCiv.techs.length })}
              </div>
            </section>
            <section class="eg__panel s-parch">
              <div class="t-eyebrow">Milestones</div>
              ${timelineHtml(milestones.slice(-14))}
            </section>
            <section class="eg__panel s-parch end-hof" data-testid="end-hof">
              <div class="t-eyebrow">Hall of Fame${hall.place ? ` — you placed #${hall.place}` : ''}</div>
              ${hallOfFameHtml(hall.entries, entry)}
            </section>
          </div>
        </div>
        <footer class="eg__dock">
          <button data-testid="btn-title" class="btn btn--secondary">Title Screen</button>
          <span class="spacer"></span>
          <button data-testid="btn-play-again" class="btn ${elim ? 'btn--primary btn--lg' : 'btn--secondary'}">Play Again</button>
          ${elim ? '' : '<button data-testid="btn-continue-playing" class="btn btn--primary btn--lg" title="Keep playing this world; nothing more is scored">Continue Playing</button>'}
        </footer>
      </div>`;
    overlay.querySelector('[data-testid="btn-title"]')!.addEventListener('click', goTitle);
    overlay.querySelector('[data-testid="btn-play-again"]')!.addEventListener('click', playAgain);
    overlay.querySelector('[data-testid="btn-continue-playing"]')?.addEventListener('click', keepPlaying);
    this.bindModalClose(overlay, goTitle);
    // DEFEAT-SUMMARY-DESYNC: clear ghost ORDERS (updateHUD early-returns on endgame)
    const up = this.root.querySelector('[data-testid="unit-panel"]');
    if (up) {
      up.innerHTML = elim
        ? `<h3 data-testid="endgame-orders">Eliminated</h3><p class="muted">Your civilization has been eliminated.</p>`
        : win
          ? `<h3 data-testid="endgame-orders">Victory</h3><p class="muted">The campaign is over.</p>`
          : `<h3 data-testid="endgame-orders">Defeat</h3><p class="muted" data-testid="endgame-orders-text">${esc(defeatLine(g, v))}</p>`;
    }
    // SPACE-COUNTDOWN-STALE-AFTER-ARRIVAL: the ship that just landed leaves the top bar.
    this.syncSpaceChip(g);
    // SPACE-DEFEAT-NO-FINAL-SAVE: the finished game is in the autosave ring (once).
    this.runAutosave();
    // VICTORY-EOT-OVERLAY / VICTORY-ENDTURN-LAYER: the disc goes quiet under victory/defeat
    this.syncEndTurnToast();
    // ELIM-SCORE-MISMATCH: the Eliminated screen re-shows a settled tally; no count-up from 0
    // (a mid-count read showed 10% / 38 beside "your final score of 100").
    animateEndScreen(overlay, g.scoreHistory, hall.place, { countUp: !elim, added: hall.added });
  }

  /** World > Civilization Score (Civ II F9): the score breakdown advisor tab. */
  showScore(): void {
    if (!this.game) return;
    this.showAdvisors('score');
  }

  /** Game > Retire (Civ II Ctrl+R): confirm, then end the game and score it. */
  showRetire(): void {
    const g = this.game;
    if (!g || g.victory) return;
    this.root.querySelector('[data-testid="retire-confirm"]')?.remove();
    const layer = document.createElement('div');
    layer.className = 'confirm-layer';
    layer.dataset.testid = 'retire-confirm';
    layer.innerHTML = `
      <div class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="retire-title">
        <div class="civ2-titlebar"><span class="title-text" id="retire-title">Retire?</span></div>
        <div class="modal-body">
          <p>${esc(g.leaderOf(g.config.playerCivId))} steps down now and the game is scored (score ${g.playerCiv.score}). You can keep playing afterwards, but nothing more counts.</p>
          <div class="btn-row">
            <button type="button" data-testid="retire-no">Keep ruling</button>
            <button type="button" class="primary" data-testid="retire-yes">Retire</button>
          </div>
        </div>
      </div>`;
    this.root.appendChild(layer);
    const close = () => layer.remove();
    layer.querySelector('[data-testid="retire-no"]')!.addEventListener('click', close);
    layer.querySelector('[data-testid="retire-yes"]')!.addEventListener('click', () => {
      close();
      g.retire();
      this.syncEndGameUi();
      this.showEndScreen();
    });
  }

  /** Title screen: the Hall of Fame (top 5 games in this browser). */
  showHallOfFame(): void {
    const host = this.root.querySelector('[data-testid="title-modal-host"]') as HTMLElement | null;
    if (!host) {
      // HOF-NOT-IN-MENU (b204): in a game it opens from the World menu, over the map.
      if (!this.game) return;
      const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
      overlay.classList.remove('hidden');
      if ((this as unknown as { screen: string }).screen !== 'hof') sfxUiOpenModal();
      (this as unknown as { screen: string }).screen = 'hof';
      overlay.innerHTML = `
        <div class="modal hof-win" data-testid="hof-modal" role="dialog" aria-modal="true" aria-label="Hall of Fame">
          ${this.modalTitlebar('Hall of Fame', 'top 5 by rating')}
          <div class="modal-body">${hallOfFameHtml(loadHallOfFame())}</div>
        </div>`;
      this.bindModalClose(overlay);
      return;
    }
    host.hidden = false;
    host.innerHTML = `
      <div class="title-modal-backdrop">
        <div class="win s-parch ds hof-win" data-testid="hof-modal" role="dialog" aria-label="Hall of Fame">
          <header class="win__head s-oak"><h2 class="win__title">Hall of Fame</h2><span class="win__meta">top 5 by rating</span>
            <button type="button" class="btn btn--icon" data-testid="btn-hof-close" aria-label="Close">${glyph('close')}</button></header>
          <div class="win__body">${hallOfFameHtml(loadHallOfFame())}</div>
          <footer class="win__foot"><button type="button" class="btn btn--primary" data-testid="btn-hof-done">Done</button></footer>
        </div>
      </div>`;
    const close = () => {
      host.hidden = true;
      host.innerHTML = '';
    };
    host.querySelector('[data-testid="btn-hof-close"]')?.addEventListener('click', close);
    host.querySelector('[data-testid="btn-hof-done"]')!.addEventListener('click', close);
    host.querySelector('.title-modal-backdrop')!.addEventListener('click', (ev) => {
      if (ev.target === ev.currentTarget) close();
    });
  }

  hideOverlay(): void {
    // CAMERA-JUMP-AFTER-PANEL (b200): opening a city from the map centred the map on it and
    // closing left it there, so every label moved under the pointer (clicked Ravenna, got
    // Pompeii). Civ II leaves the map where it was: put the camera back on close.
    if (this.cityCamReturn && this.screen === 'city' && this.game) {
      const r = this.cityCamReturn;
      if (this.game.cameraX === r.atX && this.game.cameraY === r.atY) {
        this.game.cameraX = r.x;
        this.game.cameraY = r.y;
        this.requestRender();
      }
    }
    this.cityCamReturn = null;
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (overlay) {
      playExit(overlay);
      overlay.classList.remove('endgame-host');
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
    }
    this.syncEndTurnToast();
    // TECH-PICKER-NOT-SHOWN (b229 B): Civ II asks for the next advance at once. A dialog that
    // closed the overlay while the research choice was still open (header "No research", the
    // picker only came back on an unrelated click, T48/T58/T68) gives the picker back.
    if (this.sciencePickerGate && !this.sciencePickerReopenQueued) {
      this.sciencePickerReopenQueued = true;
      window.setTimeout(() => {
        this.sciencePickerReopenQueued = false;
        const g = this.game;
        if (!g || g.gameOver || !this.sciencePickerGate || this.menuIsOpen()) return;
        if (!this.root.querySelector('[data-testid="overlay"]')?.classList.contains('hidden')) return;
        if (this.root.querySelector('[data-testid="moment-layer"]')) return;
        if (this.needsSciencePicker()) this.showSciencePicker(this.sciencePickerDiscovered);
      }, 0);
    }
  }

  /**
   * PEACE-UNIT-LABELLED-ENEMY: who blocks a city tile — "An enemy Egyptian unit" only at war
   * (or barbarians), else "An Egyptian unit"; "A foreign unit" when it cannot be told.
   */
  unitOnTileLabel(city: { civId: number }, x: number, y: number, typed = false): string {
    const g = this.game;
    const u = g?.units.find((v) => v.x === x && v.y === y && v.civId !== city.civId && v.embarkedOn === null);
    if (!g || !u) return 'A foreign unit';
    const me = g.civs[city.civId];
    const them = g.civs[u.civId];
    const barb = u.civId === BARBARIAN_CIV_ID || !!them?.isBarbarian;
    const adj = barb ? 'barbarian' : CIVS[u.civId]?.adjective;
    if (!adj) return 'A foreign unit';
    const war = barb || (!!me && !!them && areAtWar(me, them));
    // FOREIGN-UNIT-STARVES-CITY (b221): the starvation warning names the unit type too.
    const tn = typed ? g.getUnitType(u.typeId)?.name : undefined;
    // PLURAL-UNIT-ARTICLE (b227 #7): "a Chinese Engineers" — a plural-named unit takes 'unit'.
    return aOrAn(`${war && !barb ? 'enemy ' : ''}${adj} ${tn ? (isPluralName(tn) ? `${tn} unit` : tn) : 'unit'}`, true);
  }

  /** Close the current modal and return to the map. */
  closeOverlayToMap(): void {
    if (this.screen === 'saves') clearSaveNameDraft();
    this.hideOverlay();
    if (this.game) this.game.screen = 'playing';
    this.screen = 'playing';
    this.updateHUD();
  }

  /** Center the map on (x, y) (closing any modal); own cities open their screen. */
  jumpTo(x: number, y: number, cityId?: number): void {
    const g = this.game;
    if (!g) return;
    const city = cityId !== undefined ? g.cities.find((c) => c.id === cityId) : g.cityAt(x, y);
    if (city && city.civId === g.config.playerCivId) {
      this.hideOverlay();
      this.openCityById(city.id);
      return;
    }
    this.hideOverlay();
    g.screen = 'playing';
    this.screen = 'playing';
    g.cameraX = wrapCamX(g.map, x);
    g.cameraY = Math.max(0, Math.min(g.map.height - 1, y));
    if (this.renderer) {
      this.renderer.inspectX = x;
      this.renderer.inspectY = y;
      window.setTimeout(() => {
        if (this.renderer && this.renderer.inspectX === x && this.renderer.inspectY === y) {
          this.renderer.inspectX = -1;
          this.renderer.inspectY = -1;
          this.requestRender();
        }
      }, 1600);
    }
    this.updateHUD();
    this.focusPlayShell();
  }

  /**
   * Load with a confirmation while a game is in progress (its unsaved turns would be
   * lost). From the title screen, or after the game has ended, loads at once.
   */
  requestLoad(key?: string, onCancel?: () => void): void {
    const g = this.game;
    if (!g || g.gameOver) {
      this.loadFromSlot(key);
      return;
    }
    // LOAD-FAIL-SILENT: a save that cannot be opened says so now, not after "Load?".
    if (slotProblem(key ?? QUICK_SLOT)) {
      this.reportLoadProblem(key);
      return;
    }
    this.root.querySelector('[data-testid="load-confirm"]')?.remove();
    const layer = document.createElement('div');
    layer.className = 'confirm-layer';
    layer.dataset.testid = 'load-confirm';
    const year = fmtYear(g.year);
    // LOAD-CONFIRM-TURN-BLANK (b198): a missing or 0 turn printed "(turn , 4000 BC)".
    const tn = Number(g.turn);
    const when = Number.isFinite(tn) && tn >= 1 ? `turn ${Math.floor(tn)}, ${year}` : year;
    layer.innerHTML = `
      <div class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="load-confirm-title">
        <div class="civ2-titlebar"><span class="title-text" id="load-confirm-title">Load saved game?</span></div>
        <div class="modal-body">
          <p>The game in progress (<span data-testid="load-confirm-when">${when}</span>) will be replaced. Anything since your last save is lost.</p>
          <div class="btn-row">
            <button type="button" data-testid="load-confirm-no">Keep playing</button>
            <button type="button" class="primary" data-testid="load-confirm-yes">Load</button>
          </div>
        </div>
      </div>`;
    this.root.appendChild(layer);
    const close = () => layer.remove();
    layer.querySelector('[data-testid="load-confirm-yes"]')!.addEventListener('click', () => {
      close();
      this.saveArmed = null;
      this.loadFromSlot(key);
    });
    const cancel = () => {
      sfxUiCancel();
      close();
      onCancel?.();
    };
    layer.querySelector('[data-testid="load-confirm-no"]')!.addEventListener('click', cancel);
    layer.addEventListener('click', (ev) => {
      if (ev.target === layer) cancel();
    });
    layer.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        cancel();
      }
    });
    (layer.querySelector('[data-testid="load-confirm-no"]') as HTMLButtonElement).focus();
  }

  /** Load a save slot (title Continue / Save-Load screen / HUD Load). */
  loadFromSlot(key?: string): boolean {
    let loaded: GameClass | null = null;
    try {
      loaded = GameClass.tryLoad(key);
    } catch (e) {
      // A save that decodes but does not hydrate (damaged, or a shape this build does not know).
      console.warn('Load failed', e);
    }
    if (!loaded) {
      this.reportLoadProblem(key);
      return false;
    }
    setSaveLoadError(null);
    sfxUiConfirm();
    cancelAnimationFrame(this.raf);
    this.attachGame(loaded);
    this.updateHUD();
    this.notifyUpkeepForesight();
    this.showToast('Game loaded');
    return true;
  }

  /**
   * LOAD-FAIL-SILENT: a save that will not load says why (a toast on the map, and in the
   * Save/Load list, which the title's Continue opens for it) instead of doing nothing.
   */
  reportLoadProblem(key?: string): void {
    const problem = GameClass.lastLoadNewer ? 'newer' : (slotProblem(key ?? QUICK_SLOT) ?? 'corrupt');
    const msg =
      problem === 'missing'
        ? 'No save found.'
        : problem === 'newer'
          ? 'This save can’t be opened. It is from a newer version of Epoch II.'
          : 'This save can’t be opened. It may be damaged, or from a newer version of Epoch II.';
    sfxUiCancel();
    if (this.root.querySelector('[data-testid="ui-toast"]')) this.showToast(msg, 6000, { danger: true });
    const savesOpen = !!this.root.querySelector('[data-testid="saves-modal"]');
    if (problem === 'missing' && !savesOpen) return;
    setSaveLoadError(msg, key ?? QUICK_SLOT);
    if (savesOpen) {
      if (this.screen === 'saves') this.showSaves();
      else this.showSaves(true);
    } else if (this.screen === 'title') this.showSaves(true);
  }

  /**
   * SAVE-STORAGE-FULL: why the last autosave could not be written (null = fine). Shown as a
   * persistent strip on the map (not a per-turn toast) until an autosave succeeds again.
   */
  autosaveBlocked: string | null = null;

  /** Write the rotating autosave after a turn; a full store raises the persistent warning. */
  runAutosave(): void {
    const g = this.game;
    if (!g) return;
    // GEN-21: "Autosave each turn" can be switched off.
    if (!gamePref('autosave')) return;
    // SPACE-DEFEAT-NO-FINAL-SAVE: once the game is over (any result, or the player's fall
    // after playing on) the final state is autosaved once, like a turn's autosave; nothing
    // after that, so reopening a finished game never rotates the ring again.
    const v = g.gameOver ? g.victory : null;
    const stage = g.playerEliminated ? 'eliminated' : 'result';
    if (v) {
      if (v.finalSaved === stage) return;
      v.finalSaved = stage;
    }
    const r = g.autosave();
    if (v && !r.ok) delete v.finalSaved;
    const was = this.autosaveBlocked;
    this.autosaveBlocked = r.ok ? null : r.error ?? 'storage unavailable';
    if (!r.ok && !r.full) this.showToast(`Autosave skipped — ${r.error ?? 'storage unavailable'}`);
    else if (r.ok && was) this.showToast('Autosave is back on.');
    else if (r.evicted?.length) this.showToast('Storage nearly full — an old autosave was removed.');
    this.refreshSaveWarning();
  }

  /** After the player freed space (a delete in Save/Load): try the blocked autosave again. */
  retryBlockedAutosave(): void {
    if (this.autosaveBlocked && this.game) this.runAutosave();
  }

  refreshSaveWarning(): void {
    const el = this.root.querySelector('[data-testid="autosave-warning"]') as HTMLElement | null;
    if (!el) return;
    el.hidden = !this.autosaveBlocked;
    // STRIP-UNDER-TURN-REPORT: the turn report and notices start below the strip (hud.css).
    const hud = el.parentElement;
    if (!hud) return;
    const sync = () => {
      const h = el.hidden ? 0 : Math.ceil(el.getBoundingClientRect().height);
      hud.style.setProperty('--save-warn-push', h ? `${h + 8}px` : '0px');
    };
    hud.classList.toggle('save-warn-on', !el.hidden);
    sync();
    if (!el.hidden && typeof ResizeObserver !== 'undefined' && !saveWarnObserved.has(el)) {
      saveWarnObserved.add(el);
      new ResizeObserver(sync).observe(el);
    }
  }

  showSpaceship(): void {
    showSpaceship(this);
  }

  showSaves(fromTitle = false): void {
    showSaves(this, { fromTitle });
  }
}

/** DISBAND-SINGLE-CLICK (b212): temporary ?debugPointer=1 pointer log for QA captures. */
function installPointerDebug(app: App): void {
  if (installPointerDebugDone) return;
  installPointerDebugDone = true;
    // DISBAND-SINGLE-CLICK (b212) debug: ?debugPointer=1 logs every pointer / mouse / click
    // event with its target and the Disband arm state to the console and window.__pointerLog
    // (copy it with copy(JSON.stringify(__pointerLog))). Temporary, for QA captures.
  if (/[?&]debugPointer=1\b/.test(location.search)) {
      const log: string[] = [];
      (window as unknown as { __pointerLog: string[] }).__pointerLog = log;
      for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick']) {
        window.addEventListener(t, (e) => {
          const me = e as MouseEvent;
          const el = e.target as HTMLElement | null;
          const act = el?.closest?.('[data-action]') as HTMLElement | null;
          const line = `${Math.round(performance.now())} ${t} btn=${me.button} detail=${me.detail} trusted=${e.isTrusted} at=${Math.round(me.clientX)},${Math.round(me.clientY)} target=${el?.tagName ?? '?'}${el?.dataset?.testid ? '#' + el.dataset.testid : ''} action=${act?.dataset.action ?? '-'} armedFor=${act?.dataset.armedFor ?? '-'} armedId=${app.disbandArmedId} left=${Math.round(app.disbandArmUntil - performance.now())} press=${app.disbandPress} swallow=${Math.round(app.disbandClickSwallowUntil - performance.now())} sel=${app.game?.selectedUnitId ?? '-'} prevented=${e.defaultPrevented}`;
          log.push(line);
          if (log.length > 400) log.shift();
          console.log('[pointer]', line);
        }, true);
      }
    }
}
let installPointerDebugDone = false;
