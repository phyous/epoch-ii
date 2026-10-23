import type { Game } from '../game/game';
import { dxw, tileAt, wrapX } from '../game/geo';

/**
 * MAP-GHOST-COPY (b195): x offset from the camera of tile (tx, ty) on a round world, taking
 * the copy whose screen x is nearest the view's centre line (screen x ∝ dx − dy), so every
 * row is laid out once, contiguously, centred on the screen.
 */
export function rowDx(map: { width: number }, camX: number, camY: number, tx: number, ty: number): number {
  const dy = ty - camY;
  const W = map.width;
  let s = tx - camX - dy;
  s -= W * Math.ceil((s - W / 2) / W);
  return s + dy;
}
import { CIVS, UNIT_TYPES, BUILDINGS, activeSpecial, grassShieldAt, type Tile, type City } from '../game/types';
import { wonderSpriteX } from '../game/wonders';
import type { AssetPack } from './assets';
import { unitFrameIndex, tintedSheet, styledSheet, cityFrame, artId } from './assets';
import { cityStyleOf } from '../game/cityStyle';
import { cityStyleFrame } from './cityStyleSprites';
import { canvasFont } from './canvasFont';
import { ABYSS_900, drawAbyss, featherMasks, whiteSheet, mapReducedMotion, drawAbyssThrough, placeAbyssLayer } from './mapFx';
import { type CombatBeat, type BeatUnit, attackerOffset, flashAt, hpAt, fadeAt } from './combatBeat';
import { riverGraph, riverSignature, type RiverGraph } from '../game/rivers';
import { drawRiverTile, drawRiverPlumes } from './riverArt';

/** Atlas source rect [x, y, w, h]. */
type Rect = [number, number, number, number];
/** Lookup tables built from terrain_atlas.json (see scripts/art/build-terrain.mjs). */
interface TerrainLookup {
  img: CanvasImageSource;
  /** Same atlas pre-dimmed with the fog tint (feature sprites rise out of their diamond). */
  fogImg: CanvasImageSource;
  variants: number;
  base: Record<string, Rect[]>;
  feat: Record<string, Rect[]>;
  /** Per ground kind, 8 masks (edges N E S W, corners T R B L): that ground dithered in. */
  blend: Record<string, Rect[]>;
  shore: Record<string, Rect[]>;
  shoreOf: Record<string, string>;
  surf: Rect[];
  feather: Rect[];
  grid: Rect | null;
}
/** Map offsets in mask order: edges N (x,y-1) E (x+1,y) S (x,y+1) W (x-1,y) = riverMask bits 1,2,4,8; corners T R B L. */
const NEIGHBOUR_D: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]];
/** The two edges meeting at each corner (T R B L). */
const CORNER_EDGES: [number, number][] = [[0, 3], [0, 1], [1, 2], [2, 3]];
/** Variant for a tile; must match variantOf() in scripts/art/build-terrain.mjs. */
export function tileVariant(x: number, y: number, n: number): number {
  let h = Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) % n;
}
const fogCopies = new WeakMap<object, HTMLCanvasElement>();
/** Copy of a sheet with the fog tint laid over its opaque pixels (cached). */
function fogCopy(img: HTMLImageElement | HTMLCanvasElement): CanvasImageSource {
  const hit = fogCopies.get(img);
  if (hit) return hit;
  const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const h = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  if (!w || !h || typeof document === 'undefined') return img;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (!x) return img;
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = FOG_FILL;
  x.fillRect(0, 0, w, h);
  // "Remembered" ground is also ~10% desaturated (same pass as the fog path on the ground),
  // then re-masked to the sheet's own alpha so transparent pixels stay transparent.
  x.globalCompositeOperation = 'saturation';
  x.fillStyle = FOG_DESAT;
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'destination-in';
  x.drawImage(img, 0, 0);
  fogCopies.set(img, c);
  return c;
}
import { tileHasHut } from '../game/huts';
import { isWorkableOffset, calcCityYield, foodNeeded, isInDisorder, canGrow, starveTurnsLeft } from '../game/economy';

export const TILE_W = 64;
/** Diamond edges in tile-half units [x0, y0, x1, y1]: E (right→bottom), S (bottom→left), W (left→top), N (top→right). */
const FOAM_EDGES: [number, number, number, number][] = [[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0]];
/** Foam spots along an edge, alternating every 800 ms. */
const FOAM_A = [0.25, 0.55, 0.85];
const FOAM_B = [0.15, 0.4, 0.7];
/** Ambient water timing (calm: a slow shimmer and a slow foam breath, no hard frame cuts). */
const SHIMMER_PERIOD_MS = 7000;
const FOAM_PERIOD_MS = 5200;
/** Glint alpha per brightness bucket (faint, mid, peak). */
const GLINT_ALPHA = [0.22, 0.4, 0.62];
/** Terra incognita (unexplored and off-map): abyss-900, see mapFx.drawAbyss. */
const MAP_VOID = ABYSS_900;
/** Remembered (fogged) ground: cool dark tint, same as fog.png. */
const FOG_FILL = 'rgba(14, 18, 30, 0.5)';
/** Fog desaturation: a 'saturation' blend of neutral grey at 10% (grey has no saturation). */
const FOG_DESAT = 'rgba(16, 16, 16, 0.1)';
/** Base tiles bleed ~1.25 px (of 16) past their diamond; the fog fill grows to match. */
const FOG_GROW = 1.5 / 16;
/** Below this zoom the ×N stack chips are hidden (fans still show stacks). */
export const STACK_BADGE_MIN_ZOOM = 0.8;

/**
 * Civ II order letter for a unit's shield: F fortified, S sentry, G goto, K automated,
 * X exploring, and the Settler job letters (I irrigate/farm, M mine, R road/rail,
 * F fortress, E airbase, P clean pollution, O transform). '' for no orders.
 */
export function unitOrderLetter(u: {
  fortified: boolean;
  orders: string;
  activity?: string | null;
  gotoPath?: unknown[] | null;
}): string {
  if (u.orders === 'work' && u.activity) {
    const job: Record<string, string> = {
      irrigation: 'I',
      farmland: 'I',
      mine: 'M',
      road: 'R',
      rail: 'R',
      fortress: 'F',
      airbase: 'E',
      clean: 'P',
      transform: 'O',
    };
    return job[u.activity] ?? 'W';
  }
  if (u.fortified || u.orders === 'fortify') return 'F';
  if (u.orders === 'sentry') return 'S';
  if (u.orders === 'goto' && u.gotoPath && u.gotoPath.length) return 'G';
  if (u.orders === 'auto') return 'K';
  if (u.orders === 'explore') return 'X';
  return '';
}
export const TILE_H = 32;

/** Stack count label for map badges and tests (`×N` when n>1). */
export function formatStackBadge(n: number): string {
  return n > 1 ? `×${n}` : '';
}

/** City map plate text: `Name · sz N` (not bare `(N)`). Size numeral is civ-colored at draw. */
export function formatCitySizeLabel(name: string, size: number): string {
  return `${name} · sz ${size}`;
}

export type StackBadgeInfo = { count: number; label: string; x: number; y: number };
export type CityLabelInfo = { name: string; size: number; label: string; x: number; y: number };
/** Own-city status line under the name plate (e2e / debug). */
export type CityStatusInfo = {
  cityId: number;
  prod: string | null;
  prodTurns: number | null;
  /** Turns to grow; negative when starving (then foodNet is the deficit). */
  growTurns: number | null;
  foodNet?: number;
};
/** Floating combat result drawn over the map for a moment. */
export type MapFloater = { x: number; y: number; text: string; color: string; born: number; sub?: string };

/** Whole turns to finish `remain` at `rate` per turn (null when stalled). */
function turnsFor(remain: number, rate: number): number | null {
  if (remain <= 0) return 1;
  if (rate <= 0) return null;
  return Math.max(1, Math.ceil(remain / rate));
}

export class MapRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  assets: AssetPack;
  hoverX = -1;
  hoverY = -1;
  /** Last rendered stack badges (e2e / debug). */
  lastStackBadges: StackBadgeInfo[] = [];
  /** Last rendered city size plates (e2e / debug). */
  lastCityLabels: CityLabelInfo[] = [];
  /**
   * Backing-store scale (devicePixelRatio, capped). All drawing and hit-testing is
   * done in CSS pixels; the context transform maps them onto the crisp backing store.
   */
  dpr = 1;
  /** Touch goto preview: path (excluding start) awaiting a confirming second tap. */
  previewPath: { x: number; y: number }[] | null = null;
  /** Estimated turns for previewPath (label on the destination). */
  previewTurns = 0;
  /**
   * GOTO-REUSES-OLD-DEST: units whose new Goto destination is being picked. Their standing
   * route and destination marker are not drawn meanwhile (Civ II asks for a fresh
   * destination; the old route read as if it had been picked up again).
   */
  gotoPickingFor: ReadonlySet<number> = new Set();
  /** Units whose standing Goto route / destination marker the last frame drew (tests). */
  lastGotoDrawn: number[] = [];
  /** View ▸ Show Hidden Terrain (t): skip units and cities so the land shows. */
  hideUnitsAndCities = false;
  /**
   * Unit slides (MV-08): tile path per unit id; `start` 0 = begins on the next frame.
   * The unit is drawn along the path until `path.length - 1` steps have elapsed.
   */
  slides = new Map<number, { path: [number, number][]; start: number; stepMs: number }>();
  /** Long-press / info highlight tile. */
  inspectX = -1;
  inspectY = -1;
  /** Draw national borders (Civ III-style tinted edges around city work radii). */
  showBorders = true;
  /** Border segments drawn last frame, per civ (e2e flag: borders really render). */
  lastBorderStats: { segments: number; civs: number[] } = { segments: 0, civs: [] };
  /** City plates drawn full / as size chips / hidden by collision last frame. */
  lastLabelStats = { full: 0, chip: 0, hidden: 0 };
  /** Own-city status lines drawn last frame (e2e / debug). */
  lastCityStatus: CityStatusInfo[] = [];
  /** Paratrooper drop mode: tiles the selected unit may drop on. */
  paradropTargets: { x: number; y: number }[] | null = null;
  /** Combat odds preview over a hostile tile (hover / first tap). */
  oddsPreview: { x: number; y: number; pct: number; label: string; muted?: boolean } | null = null;
  /** Floating combat results (rise + fade). */
  floaters: MapFloater[] = [];
  /**
   * Combat explosions (Civ II: the loser flashes and explodes). `big` = nuclear blast.
   * TODO(art): sprite-sheet explosion frames; this is a drawn placeholder.
   */
  bursts: { x: number; y: number; born: number; big?: boolean }[] = [];
  /** Ambient map life (water shimmer, coast foam, city smoke); still off with reduced motion. */
  ambientLife = true;
  /** Ambient things drawn last frame (0 = nothing to animate, the map may sleep). */
  private ambientCount = 0;
  /** Combat beats in flight (combatBeat.ts; started from App.syncCombatFeedback). */
  combatBeats: CombatBeat[] = [];
  /**
   * Touch long-press: show this city's stats card under its banner (the app sets it; null
   * = none). Desktop hover shows the hovered city's card on its own.
   */
  cityStatsFor: number | null = null;
  /** Pointer position in CSS px over the map (-1 = none), for hovering a banner. */
  hoverSX = -1;
  hoverSY = -1;
  /** Terra incognita is a DOM layer under the canvas this frame (the canvas is cleared). */
  private abyssLayer = false;
  /** Screen rects of city plates from the last render (hit-testing). */
  private cityPlateRects = new Map<number, { x: number; y: number; w: number; h: number; tx: number; ty: number }>();
  private ownerCache: { sig: string; w: number; owner: Int16Array } | null = null;
  /**
   * Static terrain layer (terrain, rivers, specials, huts, improvements, roads, pollution,
   * fog) cached in offscreen chunks. Each chunk keeps a signature of its tiles; a chunk is
   * redrawn only when a tile in it changed (terrain work, pillage, pollution, fog) or the
   * zoom / pixel ratio changed. Units, cities and overlays are drawn on top every frame.
   */
  terrainCache = true;
  private chunks = new Map<string, { canvas: HTMLCanvasElement; sig: number; used: number }>();
  private chunkPool: HTMLCanvasElement[] = [];
  private chunkScale = '';
  private zoomChangedAt = 0;
  private lastZoom = -1;
  private strIds = new Map<string, number>();
  /** Chunk stats from the last frame (e2e / perf). */
  lastChunkStats = { drawn: 0, rebuilt: 0, cached: 0, direct: false };
  private cityStatusCache = new Map<string, CityStatusInfo>();
  /** Map of the game being drawn (neighbour lookups from drawTileArt). */
  private mapRef: Game['map'] | null = null;
  /** Drainage graph of mapRef's rivers, rebuilt when the river signature changes. */
  private riverCache: { map: Game['map']; sig: number; g: RiverGraph; checked: number } | null = null;
  private riverFrame = 0;
  /**
   * Round worlds (MAP-02): screen offsets of every copy of the map that can show this
   * frame ({0,0} first). Zoomed out wider than the world, the same tile, unit or city
   * shows once per copy; hit tests walk the same list.
   */
  private copies: { x: number; y: number }[] = [{ x: 0, y: 0 }];
  /** Minimap viewport rects drawn last (two across the seam on round worlds; e2e). */
  lastMinimapRects: { x: number; y: number; w: number; h: number }[] = [];
  /** Terrain atlas lookup (undefined = not built yet, null = no atlas). */
  private tl: TerrainLookup | null | undefined = undefined;
  /** Options → "Show grid": a faint line on every tile edge (off by default). */
  showGrid = false;

  /** City-screen yield icons (same art as the HTML ledger). */
  private uiIcons: Record<string, HTMLImageElement> = {};

  constructor(canvas: HTMLCanvasElement, assets: AssetPack) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.ctx.imageSmoothingEnabled = false;
    for (const k of ['food', 'shield', 'trade']) {
      const img = new Image();
      img.src = `./assets/city-ui/${k}.png`;
      this.uiIcons[k] = img;
    }
  }

  /** Draw a city-ui yield icon (falls back to the icons.png strip until loaded). */
  private drawYieldIcon(ctx: CanvasRenderingContext2D, kind: 'food' | 'shield' | 'trade', x: number, y: number, size: number): void {
    const img = this.uiIcons[kind];
    if (img && img.complete && img.naturalWidth > 0) ctx.drawImage(img, x, y, size, size);
    else this.drawIcon(ctx, kind, x, y, size);
  }

  /** Resolve once the yield icons are decoded (city radius paints once). */
  uiIconsReady(): Promise<void> {
    return Promise.all(
      Object.values(this.uiIcons).map((img) =>
        img.complete ? Promise.resolve() : new Promise<void>((r) => { img.onload = () => r(); img.onerror = () => r(); })
      )
    ).then(() => undefined);
  }

  /** Drawing width in CSS pixels. */
  get viewW(): number {
    return this.canvas.width / this.dpr;
  }

  /** Drawing height in CSS pixels. */
  get viewH(): number {
    return this.canvas.height / this.dpr;
  }

  /** Resize backing store to CSS size × dpr (no-op when unchanged). Returns true if resized. */
  resize(cssW: number, cssH: number, dpr: number): boolean {
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width === w && this.canvas.height === h && this.dpr === dpr) return false;
    this.dpr = dpr;
    this.canvas.width = w;
    this.canvas.height = h;
    return true;
  }

  /**
   * Screen offset (CSS px) of a sliding unit from its current tile, or null when it is
   * at rest. Finished slides are dropped.
   */
  slideOffset(unitId: number, ux: number, uy: number, zoom: number, now: number): { x: number; y: number } | null {
    const s = this.slides.get(unitId);
    if (!s) return null;
    const last = s.path[s.path.length - 1]!;
    if (last[0] !== ux || last[1] !== uy || s.path.length < 2) {
      this.slides.delete(unitId);
      return null;
    }
    if (!s.start) s.start = now;
    const steps = s.path.length - 1;
    const t = (now - s.start) / s.stepMs;
    if (t >= steps) {
      this.slides.delete(unitId);
      return null;
    }
    const i = Math.max(0, Math.floor(t));
    const f = t - i;
    const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
    const a = s.path[i]!;
    const b = s.path[i + 1]!;
    // Round worlds: measure x the short way round, so a slide across the seam is one step.
    const map = this.mapRef;
    const ax = map ? dxw(map, last[0], a[0]) : a[0] - last[0];
    const bx = map ? dxw(map, last[0], b[0]) : b[0] - last[0];
    const px = ax + (bx - ax) * e;
    const py = a[1] + (b[1] - a[1]) * e - last[1];
    return { x: (px - py) * (TILE_W / 2) * zoom, y: (px + py) * (TILE_H / 2) * zoom };
  }

  /**
   * Convert tile to screen (iso). On a round world x is taken the short way round from
   * the camera, so every tile lands on its copy nearest the view centre.
   */
  tileToScreen(
    tx: number,
    ty: number,
    camX: number,
    camY: number,
    zoom: number,
    cx: number,
    cy: number
  ): { x: number; y: number } {
    const map = this.mapRef;
    const dy = ty - camY;
    const dx = map?.wrap ? rowDx(map, camX, camY, tx, ty) : tx - camX;
    const x = (dx - dy) * (TILE_W / 2) * zoom + cx;
    const y = (dx + dy) * (TILE_H / 2) * zoom + cy;
    return { x, y };
  }

  /** Screen position of a virtual (unwrapped) column vx: vx and vx ± width are different copies. */
  private vToScreen(vx: number, ty: number, camX: number, camY: number, zoom: number, cx: number, cy: number): { x: number; y: number } {
    const dx = vx - camX;
    const dy = ty - camY;
    return { x: (dx - dy) * (TILE_W / 2) * zoom + cx, y: (dx + dy) * (TILE_H / 2) * zoom + cy };
  }

  /**
   * Screen points for a tile path (unit → waypoints) laid out continuously: on a round
   * world each step is unwrapped next to the previous one, so a path across the seam
   * is one line, not two halves on opposite sides of the screen.
   */
  private pathToScreen(game: Game, pts: { x: number; y: number }[], zoom: number, cx: number, cy: number): { x: number; y: number }[] {
    if (!pts.length) return [];
    const map = game.map;
    let vx = game.cameraX + (map.wrap ? rowDx(map, game.cameraX, game.cameraY, pts[0]!.x, pts[0]!.y) : pts[0]!.x - game.cameraX);
    const out = [this.vToScreen(vx, pts[0]!.y, game.cameraX, game.cameraY, zoom, cx, cy)];
    for (let i = 1; i < pts.length; i++) {
      vx += map.wrap ? dxw(map, pts[i - 1]!.x, pts[i]!.x) : pts[i]!.x - pts[i - 1]!.x;
      out.push(this.vToScreen(vx, pts[i]!.y, game.cameraX, game.cameraY, zoom, cx, cy));
    }
    return out;
  }

  /** Screen offsets of the map copies that can be on screen (round worlds; see `copies`). */
  private mapCopies(_game: Game, _w: number, _h: number, _tw: number, _th: number): { x: number; y: number }[] {
    // WRAP-DUPLICATES (b182): one copy only; the render band lays a round world out once.
    return [{ x: 0, y: 0 }];
  }


  screenToTile(
    sx: number,
    sy: number,
    camX: number,
    camY: number,
    zoom: number,
    cx: number,
    cy: number
  ): { x: number; y: number } {
    const rx = (sx - cx) / zoom;
    const ry = (sy - cy) / zoom;
    const tx = rx / (TILE_W / 2);
    const ty = ry / (TILE_H / 2);
    const mapX = (tx + ty) / 2;
    const mapY = (ty - tx) / 2;
    const x = Math.round(mapX + camX);
    return {
      x: this.mapRef ? wrapX(this.mapRef, x) : x,
      y: Math.round(mapY + camY),
    };
  }

  render(game: Game): void {
    const { ctx, assets } = this;
    const w = this.viewW;
    const h = this.viewH;
    // Draw in CSS pixels; transform scales onto the (dpr-sized) backing store.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    this.mapRef = game.map;
    this.riverFrame++;

    const cx = w / 2;
    const cy = h / 2 + 20;
    const zoom = game.zoom;
    const pid = game.config.playerCivId;
    const tw = TILE_W * zoom;
    const th = TILE_H * zoom;
    // Terra incognita behind everything: unexplored tiles are left transparent in the
    // terrain layer, so the abyss (radial light + brass chart hatch, anchored to the map
    // origin so it pans with the land) shows through, with a feathered chart edge.
    {
      const o = this.vToScreen(0, 0, game.cameraX, game.cameraY, zoom, cx, cy);
      // Preferred: a DOM layer under a cleared (transparent) canvas — no full-view blit.
      this.abyssLayer = placeAbyssLayer(this.canvas, w, h, this.dpr, o.x, o.y);
      if (this.abyssLayer) ctx.clearRect(0, 0, w, h);
      else drawAbyss(ctx, w, h, this.dpr, o.x, o.y);
    }

    // Visible range
    const margin = 3;
    // Radius (in tiles) needed to cover the viewport diagonal at this zoom
    const span = Math.max(8, Math.ceil(((w / tw + h / th) / 2) * 1.15) + 3);
    // Round worlds: columns are virtual (unwrapped) around the camera; wrapX finds the tile.
    const wrap = !!game.map.wrap;
    // WRAP-LABEL-GHOSTS / WRAP-DUPLICATES (b182): a round world is laid out once, one world
    // width centred on the camera (each tile on its copy nearest the view centre, as
    // tileToScreen places cities and units). A view wider than a small world used to repeat
    // it, so the same city, unit and label showed twice at the screen edges.
    // MAP-GHOST-COPY (b195): the round world is laid out once per ROW, each tile on the copy
    // nearest the screen's vertical centre line (|screen x - cx| <= W/2 tiles). A single
    // column band (the b182 fix) is a diagonal strip in iso, so with the seam inside the
    // view the world split into two halves at opposite corners, beyond a dark gap.
    const Wm = game.map.width;
    const minY0 = Math.max(0, Math.floor(game.cameraY - span));
    const maxY0 = Math.min(game.map.height - 1, Math.ceil(game.cameraY + span));
    const minX = wrap
      ? Math.floor(game.cameraX + Math.max(-span, minY0 - game.cameraY - Wm / 2)) - 1
      : Math.max(0, Math.floor(game.cameraX - span));
    const maxX = wrap
      ? Math.ceil(game.cameraX + Math.min(span, maxY0 - game.cameraY + Wm / 2)) + 1
      : Math.min(game.map.width - 1, Math.ceil(game.cameraX + span));
    const inBand = (vx: number, y: number): boolean => {
      if (!wrap) return true;
      const s = vx - game.cameraX - (y - game.cameraY);
      return s > -Wm / 2 && s <= Wm / 2;
    };
    this.copies = this.mapCopies(game, w, h, tw, th);
    const minY = Math.max(0, Math.floor(game.cameraY - span));
    const maxY = Math.min(game.map.height - 1, Math.ceil(game.cameraY + span));

    // Draw back-to-front (x+y ascending)
    // Generated diagonal by diagonal (already in painter's order: no per-frame sort).
    const order: { x: number; y: number }[] = [];
    for (let d = minX + minY; d <= maxX + maxY; d++) {
      const y0 = Math.max(minY, d - maxX);
      const y1 = Math.min(maxY, d - minX);
      for (let y = y0; y <= y1; y++) if (inBand(d - y, y)) order.push({ x: d - y, y });
    }

    // Chunks are square in tiles: clip them to the one-world strip (the per-row band above).
    if (wrap) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - (Wm * tw) / 4, -1e5, (Wm * tw) / 2, 2e5);
      ctx.clip();
    }
    const chunked = this.drawTerrainChunks(game, minX, maxX, minY, maxY, cx, cy, zoom, tw, th, w, h);
    if (wrap) ctx.restore();
    if (!chunked) {
      const items: { t: Tile; x: number; y: number }[] = [];
      // Lay tiles out exactly as the chunks would (each chunk's origin snapped to the device
      // grid), so a directly drawn frame samples the art at the same phase as a cached one.
      const at = this.chunkPlacer(game, zoom, tw, th, cx, cy);
      for (const { x, y } of order) {
        const scr = at(x, y);
        const dx = scr.x - tw / 2;
        const dy = scr.y - th / 2;
        if (dx > w || dy - th / 2 > h || dx + tw < 0 || dy + th * 3 < 0) continue;
        items.push({ t: game.map.tiles[y]![wrapX(game.map, x)]!, x: scr.x, y: scr.y });
      }
      this.drawStaticTiles(ctx, items, pid, tw, th, zoom, false);
    }
    // Hover: thin light outline on a dark casing (reads on glacier and desert too);
    // long-press inspect: heavier parchment outline.
    for (const [hx, hy, col, lw, a] of [
      [this.hoverX, this.hoverY, '#F4EAD0', 1.5, 0.85],
      [this.inspectX, this.inspectY, '#F4EAD0', 2.5, 1],
    ] as const) {
      if (hx < 0 || hy < 0) continue;
      const scr = this.tileToScreen(hx, hy, game.cameraX, game.cameraY, zoom, cx, cy);
      this.strokeIsoDiamond(ctx, scr.x, scr.y, tw * 0.94, th * 0.94, '#0B0908', lw + 2, 0.55);
      this.strokeIsoDiamond(ctx, scr.x, scr.y, tw * 0.94, th * 0.94, col, lw, a);
    }

    // Ambient map life (tasks 30/31): off with reduced motion; the app's frame pump only
    // asks for these frames on a low-rate timer (wantsFrame) and never while hidden.
    const ambNow = performance.now();
    const ambient = this.ambientLife && !mapReducedMotion(ambNow);
    this.ambientCount = ambient ? this.drawAmbientWater(game, order, cx, cy, zoom, tw, th, w, h, ambNow) : 0;

    // National borders over terrain, under cities and units
    if (this.showBorders) this.drawBorders(game, order, cx, cy, zoom, tw, th);
    else this.lastBorderStats = { segments: 0, civs: [] };

    // Move / attack destination tints (selected unit)
    this.drawMoveHints(game, cx, cy, zoom, tw, th);
    this.drawParadropTargets(game, cx, cy, zoom, tw, th);

    // Cities (sprites under units so roofs peek through stacks)
    for (const city of this.hideUnitsAndCities ? [] : game.cities) {
      const tile = game.map.tiles[city.y]![city.x]!;
      if (!tile.explored[pid]) continue;
      const base = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      for (const off of this.copies) {
        const sx = base.x + off.x;
        const sy = base.y + off.y;
        if (off.x && (sx < -tw * 2 || sx > w + tw * 2 || sy < -th * 4 || sy > h + th * 2)) continue;
        this.drawCitySprite(ctx, city, sx, sy, zoom, game);
      }
    }
    if (ambient && !this.hideUnitsAndCities) this.ambientCount += this.drawCitySmoke(game, cx, cy, zoom, w, h, ambNow);

    // Units — fan-out stacks; badge ×N
    const unitGroups = new Map<string, typeof game.units>();
    /** Units per tile (drawn + garrisoned) for the ×N chip; fortified units per city tile. */
    const tileCount = new Map<string, number>();
    const garrison = new Map<string, number>();
    const cityTiles = this.cityTileSet(game);
    const slideNow = performance.now();
    // Drop slides for units that died, embarked or already finished off screen.
    if (this.slides.size) {
      const alive = new Set(game.units.map((u) => u.id));
      for (const [id, sl] of this.slides) {
        if (!sl.start) sl.start = slideNow;
        if (!alive.has(id) || (sl.start && slideNow - sl.start > (sl.path.length - 1) * sl.stepMs)) this.slides.delete(id);
      }
    }
    for (const unit of this.hideUnitsAndCities ? [] : game.units) {
      if (unit.embarkedOn !== null) continue;
      const tile = game.map.tiles[unit.y]![unit.x]!;
      if (!tile.visible[pid] && unit.civId !== pid) continue;
      if (!tile.explored[pid]) continue;
      // Civ II: a submerged Submarine shows only when one of our units is next to it.
      if (unit.civId !== pid && !game.unitVisibleTo(unit, pid)) continue;
      const k = `${unit.x},${unit.y}`;
      tileCount.set(k, (tileCount.get(k) ?? 0) + 1);
      // Fortified units in a city become a shield badge on its banner (Civ II), so the
      // city sprite stays visible. The selected unit always stands on the map.
      if (this.inGarrison(game, unit, cityTiles)) {
        garrison.set(k, (garrison.get(k) ?? 0) + 1);
        continue;
      }
      const list = unitGroups.get(k) ?? [];
      list.push(unit);
      unitGroups.set(k, list);
    }

    // City banners are laid out now (stack chips avoid them) but painted after the units:
    // PLAY83 — a city's name always reads, even with a unit standing in front of it.
    const plates = this.drawCityBanners(game, cx, cy, zoom, w, h, garrison);

    const GOLD = '#DCBC60';
    const GOLD_DIM = 'rgba(220, 188, 96, 0.55)';
    const OUTLINE = '#14100C';
    // Selection: brass-200 diamond with an 18% fill, pulsing .6 → 1 over 1.2 s (static when reduced).
    const selAlpha = mapReducedMotion(ambNow) ? 1 : 0.8 + 0.2 * Math.sin((ambNow / 1200) * Math.PI * 2);
    const stackBadges: { x: number; leftX: number; y: number; count: number; tileX: number; tileY: number }[] = [];
    const fortifyIdx = assets.iconMeta.icons.indexOf('fortify');
    const iconSize = assets.iconMeta.size;

    for (const [, stack] of unitGroups) for (const off of this.copies) {
      // Stable order: selected last so it draws on top of the fan; otherwise the unit
      // that would defend the tile (Civ II: defence × HP × firepower) is drawn on top.
      const rating = (u: (typeof stack)[number]) => {
        const t = UNIT_TYPES.find((x) => x.id === u.typeId);
        const combat = t && (t.role === 'military' || t.role === 'naval' || t.role === 'air') ? 1 : 0;
        return (t?.defense ?? 0) * (u.veteran ? 1.5 : 1) * u.hp * (t?.firepower ?? 1) * 10 + combat;
      };
      stack.sort((a, b) => {
        if (a.id === game.selectedUnitId) return 1;
        if (b.id === game.selectedUnitId) return -1;
        return rating(a) - rating(b) || b.id - a.id;
      });
      const n = stack.length;
      const base = stack[0]!;
      const scr0 = this.tileToScreen(base.x, base.y, game.cameraX, game.cameraY, zoom, cx, cy);
      // Another copy of a round world (zoomed out wide): same stack, shifted a map-width.
      if (off.x) {
        scr0.x += off.x;
        scr0.y += off.y;
        if (scr0.x < -tw * 2 || scr0.x > w + tw * 2 || scr0.y < -th * 4 || scr0.y > h + th * 2) continue;
      }

      // Optional 1px dark underlay under multi-unit fan so companions don't melt into city sprite
      if (n > 1) {
        const fanHalf = ((n - 1) / 2) * (6.5 * zoom);
        ctx.save();
        ctx.fillStyle = 'rgba(20, 16, 12, 0.5)';
        ctx.beginPath();
        ctx.ellipse(
          scr0.x,
          scr0.y + 4 * zoom,
          9 * zoom + fanHalf + 1,
          4.5 * zoom + 1,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 16, 12, 0.85)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      if (stack.some((u) => u.id === game.selectedUnitId)) {
        // Under the sprites: fill, dark casing (reads on snow and sand), then the brass line.
        ctx.save();
        ctx.globalAlpha = selAlpha;
        this.fillIsoDiamond(ctx, scr0.x, scr0.y, tw * 0.96, th * 0.96, 'rgba(243, 217, 139, 0.18)');
        ctx.restore();
        this.strokeIsoDiamond(ctx, scr0.x, scr0.y, tw * 0.96, th * 0.96, OUTLINE, 4, 0.7);
        this.strokeIsoDiamond(ctx, scr0.x, scr0.y, tw * 0.96, th * 0.96, '#F3D98B', 2, selAlpha);
      }
      stack.forEach((unit, i) => {
        const fan = n <= 1 ? 0 : (i - (n - 1) / 2) * (6.5 * zoom);
        const scr = { x: scr0.x + fan, y: scr0.y - Math.abs(fan) * 0.15 };
        const slide = this.slideOffset(unit.id, unit.x, unit.y, zoom, slideNow);
        if (slide) {
          scr.x += slide.x;
          scr.y += slide.y;
        }
        // Combat beat: lunge, hit flash, HP drain, loser fade (task 17).
        const fx = this.combatBeats.length ? this.beatFx(unit, zoom, slideNow) : null;
        if (fx) {
          scr.x += fx.dx;
          scr.y += fx.dy + fx.sink;
        }
        const idx = unitFrameIndex(unit.barbLeader ? 'barbarian_leader' : unit.typeId, assets.unitMeta);
        const col = idx % assets.unitMeta.cols;
        const row = (idx / assets.unitMeta.cols) | 0;
        const fw = assets.unitMeta.frameW;
        const fh = assets.unitMeta.frameH;
        const ur = this.unitRect(scr.x, scr.y, zoom);
        const dh = ur.h;

        // Selected crisp + front; companions ≥0.7 so mid-zoom silhouettes stay countable.
        // Civ II: sentried units are drawn greyed out.
        const sentried = unit.orders === 'sentry';
        ctx.globalAlpha = n > 1 && unit.id !== game.selectedUnitId ? 0.7 : 1;
        if (sentried) ctx.globalAlpha *= 0.75;
        if (fx) ctx.globalAlpha *= fx.alpha;
        const civ = CIVS[unit.civId]!;
        // Civ-coloured ground ring (the sprite's own team-colour region carries ownership too)
        ctx.save();
        ctx.globalAlpha *= 0.55;
        ctx.fillStyle = civ.color;
        ctx.beginPath();
        ctx.ellipse(scr.x, scr.y + 4 * zoom, 10 * zoom, 4.5 * zoom, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Sprite with its team-colour pixels recoloured to the owner (cached per civ colour)
        const greyFilter = sentried && 'filter' in ctx;
        if (greyFilter) ctx.filter = 'grayscale(1) brightness(0.85)';
        ctx.drawImage(
          tintedSheet(assets.units, assets.unitMeta.teamKeys, civ.color),
          col * fw,
          row * fh,
          fw,
          fh,
          ur.x,
          ur.y,
          ur.w,
          ur.h
        );
        if (greyFilter) ctx.filter = 'none';
        if (fx && fx.flash > 0) {
          ctx.globalAlpha *= fx.flash;
          ctx.drawImage(whiteSheet(assets.units), col * fw, row * fh, fw, fh, ur.x, ur.y, ur.w, ur.h);
        }
        ctx.globalAlpha = 1;

        // Fortify pip from icons.png (not soft blue rect)
        if (unit.fortified && fortifyIdx >= 0) {
          const pip = Math.max(10, Math.round(12 * zoom));
          ctx.drawImage(
            assets.icons,
            fortifyIdx * iconSize,
            0,
            iconSize,
            iconSize,
            scr.x - pip / 2,
            ur.y + dh * 0.12,
            pip,
            pip
          );
        }

        // HP bar + owner shield + veteran pips + cargo (map overlay, not sprite art).
        // Front unit of a stack only — the ×N chip and units-here sheet cover the rest.
        if (i === n - 1) {
          if (fx && fx.alpha < 1) ctx.globalAlpha = fx.alpha;
          this.drawUnitOverlay(ctx, game, unit, scr, zoom, pid, fx?.hp);
          ctx.globalAlpha = 1;
        }
      });

      const total = tileCount.get(`${base.x},${base.y}`) ?? n;
      if (total > 1) {
        const fanHalf = ((n - 1) / 2) * (6.5 * zoom);
        const unitTop = this.unitRect(scr0.x, scr0.y, zoom).y + 8 * zoom;
        // Default: top-right of fan, clearly above sprite tops (never under name plate)
        stackBadges.push({
          leftX: scr0.x - fanHalf - 4 * zoom,
          x: scr0.x + fanHalf + 4 * zoom,
          y: unitTop - 16,
          count: total,
          tileX: base.x,
          tileY: base.y,
        });
      }
    }

    // Fallen units of a combat beat still on screen: fade and sink where they stood.
    if (this.combatBeats.length) this.drawCombatGhosts(game, cx, cy, zoom, slideNow);
    plates.paint();

    const placed = plates.placed;
    const hits = (r: { x: number; y: number; w: number; h: number }) =>
      placed.some((p) => r.x < p.x + p.w + 2 && r.x + r.w + 2 > p.x && r.y < p.y + p.h + 1 && r.y + r.h + 1 > p.y);

    // Stack badges: a small dark count chip at the top-right of the unit fan. Hidden when
    // zoomed out (the fan itself shows a stack) and never clamped in from off-screen.
    this.lastStackBadges = [];
    if (zoom >= STACK_BADGE_MIN_ZOOM) for (const item of stackBadges) {
      const badge = formatStackBadge(item.count);
      if (!badge) continue;
      const fs = Math.round(Math.max(10, Math.min(12, 9.5 * zoom)));
      ctx.font = canvasFont(800, fs);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const bw = Math.ceil(ctx.measureText(badge).width) + 6;
      const bh = fs + 3;
      let bx = Math.round(item.x - 2);
      const by = Math.round(item.y + 8);
      if (bx + bw < 0 || by + bh < 0 || bx > w || by > h) continue;
      // City plates win: try the left side of the fan, else drop the chip.
      if (hits({ x: bx, y: by, w: bw, h: bh })) {
        bx = Math.round(item.leftX - bw + 2);
        if (hits({ x: bx, y: by, w: bw, h: bh })) continue;
      }
      ctx.fillStyle = 'rgba(14, 12, 10, 0.88)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(220, 188, 96, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = '#F4EAD0';
      ctx.fillText(badge, bx + 3, by + bh / 2 + 0.5);
      ctx.textBaseline = 'alphabetic';
      this.lastStackBadges.push({ count: item.count, label: badge, x: bx, y: by });
    }
    // Hover / long-press: the city's stats card over everything else on the map.
    this.drawCityStats(game, plates.rects);

    // FEAT-GOTO: path preview + destination marker (canvas only, original palette)
    this.drawGotoOverlays(game, pid, cx, cy, zoom, tw, th, GOLD, GOLD_DIM, OUTLINE);
    this.drawPreviewPath(game, cx, cy, zoom, tw, th, OUTLINE);
    this.drawOddsPreview(game, cx, cy, zoom, th);
    this.drawFloaters(game, cx, cy, zoom, th);

    void margin;
    void UNIT_TYPES;
  }

  /**
   * Per-unit map overlay under the sprite: a small civ-colour owner shield (Civ II style;
   * brass rim for ours, dark rim for everyone else, so ownership is not colour-only), the HP
   * bar (green > 50%, yellow > 25%, red; the length carries the value too), brass veteran
   * chevrons and, for ships, a cargo count chip.
   */
  private drawUnitOverlay(
    ctx: CanvasRenderingContext2D,
    game: Game,
    unit: Game['units'][number],
    scr: { x: number; y: number },
    zoom: number,
    pid: number,
    /** HP to show instead of unit.hp (combat beat drain). */
    hpShown?: number
  ): void {
    const civ = CIVS[unit.civId];
    const pct = unit.maxHp > 0 ? (hpShown ?? unit.hp) / unit.maxHp : 0;
    const barW = Math.max(16, 20 * zoom);
    const barH = Math.max(3, 3.5 * zoom);
    const shW = Math.max(7, 7.5 * zoom);
    const shH = Math.max(8, 9 * zoom);
    const total = shW + 2 + barW;
    const sx = Math.round(scr.x - total / 2);
    const by = Math.round(scr.y + 7 * zoom);
    const bx = sx + shW + 2;
    // Owner shield
    if (civ) {
      const top = by + barH / 2 - shH / 2;
      const shield = () => {
        ctx.beginPath();
        ctx.moveTo(sx, top);
        ctx.lineTo(sx + shW, top);
        ctx.lineTo(sx + shW, top + shH * 0.55);
        ctx.lineTo(sx + shW / 2, top + shH);
        ctx.lineTo(sx, top + shH * 0.55);
        ctx.closePath();
      };
      ctx.save();
      shield();
      ctx.fillStyle = civ.color;
      ctx.fill();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#0B0908';
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = unit.civId === pid ? '#F2D66A' : 'rgba(11, 9, 8, 0.9)';
      ctx.stroke();
      // Civ II order letter on the shield (F fortified, S sentry, G goto, K auto, X explore,
      // job letters for Settlers). Only for our units: orders are not public knowledge.
      const letter = unit.civId === pid ? unitOrderLetter(unit) : '';
      if (letter) {
        const fs = Math.round(Math.max(7, Math.min(11, 7.5 * zoom)));
        ctx.font = canvasFont(800, fs);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#0B0908';
        ctx.fillStyle = '#FFFFFF';
        const tx = sx + shW / 2;
        const ty = top + shH * 0.42;
        ctx.strokeText(letter, tx, ty);
        ctx.fillText(letter, tx, ty);
        ctx.textBaseline = 'alphabetic';
      }
      ctx.restore();
    }
    // HP bar
    ctx.fillStyle = '#0B0908';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = '#3A3844';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = pct > 0.5 ? '#3FB24F' : pct > 0.25 ? '#F0C419' : '#E0402E';
    ctx.fillRect(bx, by, barW * Math.max(0, Math.min(1, pct)), barH);
    let rx = bx + barW + 3;
    // Veteran chevrons, right of the bar
    if (unit.veteran > 0) {
      const pw = Math.max(3, 3.2 * zoom);
      for (let v = 0; v < unit.veteran; v++) {
        const px = rx;
        const py = by + barH / 2;
        ctx.fillStyle = '#0B0908';
        ctx.beginPath();
        ctx.moveTo(px - 1, py - pw - 1);
        ctx.lineTo(px + pw + 1, py);
        ctx.lineTo(px - 1, py + pw + 1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#F2D66A';
        ctx.beginPath();
        ctx.moveTo(px, py - pw);
        ctx.lineTo(px + pw, py);
        ctx.lineTo(px, py + pw);
        ctx.closePath();
        ctx.fill();
        rx += pw + 2;
      }
    }
    // Ships: cargo count (land units aboard / aircraft on deck)
    const aboard = Array.isArray(unit.cargo) ? unit.cargo.length : 0;
    if (aboard > 0 && (unit.civId === pid || tileAt(game.map, unit.x, unit.y)?.visible[pid])) {
      const fs = Math.round(Math.max(9, Math.min(12, 9 * zoom)));
      ctx.font = canvasFont(800, fs);
      const label = `+${aboard}`;
      const cw = Math.ceil(ctx.measureText(label).width) + 6;
      const chh = fs + 3;
      const cy0 = by + barH / 2 - chh / 2;
      ctx.fillStyle = 'rgba(14, 12, 10, 0.92)';
      ctx.fillRect(rx, cy0, cw, chh);
      ctx.strokeStyle = '#8EC8E8';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx + 0.5, cy0 + 0.5, cw - 1, chh - 1);
      ctx.fillStyle = '#DDF2FF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, rx + 3, cy0 + chh / 2 + 0.5);
      ctx.textBaseline = 'alphabetic';
    }
  }

  /** Draw remaining Goto waypoints for player units (full path when selected). */
  private drawGotoOverlays(
    game: Game,
    pid: number,
    cx: number,
    cy: number,
    zoom: number,
    tw: number,
    th: number,
    gold: string,
    goldDim: string,
    outline: string
  ): void {
    const { ctx } = this;
    this.lastGotoDrawn = [];
    for (const unit of game.units) {
      if (unit.civId !== pid || unit.orders !== 'goto' || !unit.gotoPath?.length) continue;
      if (this.gotoPickingFor.has(unit.id)) continue;
      this.lastGotoDrawn.push(unit.id);
      const path = unit.gotoPath;
      const selected = unit.id === game.selectedUnitId;
      const dest = path[path.length - 1]!;

      if (selected) {
        // Polyline from unit through waypoints
        ctx.save();
        // Continuous across the seam on round worlds (each step unwrapped from the last).
        const pts = this.pathToScreen(game, [unit, ...path], zoom, cx, cy);
        const trace = () => {
          ctx.beginPath();
          pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        };
        // Dark casing, then a dashed gold line (visible on glacier / desert as well as grass)
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(11, 9, 8, 0.75)';
        ctx.lineWidth = Math.max(3.5, 4 * zoom);
        trace();
        ctx.stroke();
        ctx.strokeStyle = gold;
        ctx.lineWidth = Math.max(1.5, 2 * zoom);
        ctx.setLineDash([4 * zoom, 3 * zoom]);
        trace();
        ctx.stroke();
        ctx.setLineDash([]);
        void goldDim;
        // Waypoint dots
        for (let i = 0; i < path.length - 1; i++) {
          const s = pts[i + 1]!;
          ctx.fillStyle = outline;
          ctx.beginPath();
          ctx.arc(s.x, s.y, Math.max(3, 3.5 * zoom), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = gold;
          ctx.beginPath();
          ctx.arc(s.x, s.y, Math.max(2, 2.5 * zoom), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Destination marker (all Goto units)
      const ds = this.tileToScreen(dest.x, dest.y, game.cameraX, game.cameraY, zoom, cx, cy);
      ctx.save();
      this.strokeIsoDiamond(ctx, ds.x, ds.y, tw * 0.85, th * 0.85, outline, selected ? 4.5 : 3, 0.6);
      this.strokeIsoDiamond(ctx, ds.x, ds.y, tw * 0.85, th * 0.85, gold, selected ? 2.5 : 1.5, selected ? 1 : 0.75);
      // X mark at destination
      const arm = Math.max(4, 6 * zoom);
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(2, 2.5 * zoom);
      ctx.beginPath();
      ctx.moveTo(ds.x - arm, ds.y - arm * 0.5);
      ctx.lineTo(ds.x + arm, ds.y + arm * 0.5);
      ctx.moveTo(ds.x + arm, ds.y - arm * 0.5);
      ctx.lineTo(ds.x - arm, ds.y + arm * 0.5);
      ctx.stroke();
      ctx.strokeStyle = gold;
      ctx.lineWidth = Math.max(1, 1.25 * zoom);
      ctx.beginPath();
      ctx.moveTo(ds.x - arm, ds.y - arm * 0.5);
      ctx.lineTo(ds.x + arm, ds.y + arm * 0.5);
      ctx.moveTo(ds.x + arm, ds.y - arm * 0.5);
      ctx.lineTo(ds.x - arm, ds.y + arm * 0.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Touch goto preview (first tap): dashed parchment trail + turn count at destination. */
  private drawPreviewPath(
    game: Game,
    cx: number,
    cy: number,
    zoom: number,
    tw: number,
    th: number,
    outline: string
  ): void {
    const path = this.previewPath;
    const unit = game.selectedUnit();
    if (!path?.length || !unit) return;
    const { ctx } = this;
    const pts = this.pathToScreen(game, [unit, ...path], zoom, cx, cy);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(4, 5 * zoom);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.strokeStyle = '#E4D09E';
    ctx.lineWidth = Math.max(2, 2.5 * zoom);
    ctx.setLineDash([6 * zoom, 4 * zoom]);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.setLineDash([]);
    const d = pts[pts.length - 1]!;
    this.fillIsoDiamond(ctx, d.x, d.y, tw, th, 'rgba(228, 208, 158, 0.28)');
    this.strokeIsoDiamond(ctx, d.x, d.y, tw, th, outline, 4.5, 0.7);
    this.strokeIsoDiamond(ctx, d.x, d.y, tw, th, '#F4EAD0', 2.5, 1);
    // Turn badge
    const label = this.previewTurns > 1 ? `${this.previewTurns} turns` : '1 turn';
    ctx.font = canvasFont(800, Math.max(11, 12 * zoom));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const bw = ctx.measureText(label).width + 12;
    const bh = 18;
    const bx = d.x - bw / 2;
    const by = d.y - th / 2 - bh - 4;
    ctx.fillStyle = 'rgba(20, 16, 12, 0.92)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#DCBC60';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    ctx.fillStyle = '#FFF0B8';
    ctx.fillText(label, d.x, by + bh / 2 + 1);
    ctx.restore();
  }


  /**
   * Draw the static layer for a list of tiles, in painter's order (x+y ascending), in
   * two passes:
   *   1. ground: base tile variant, dithered blends into differing neighbours, shoreline
   *      (land side) / surf (sea side), optional grid; unexplored tiles get the void tile.
   *      Then one fog fill over every remembered-but-not-visible tile (a single path, so
   *      adjacent fogged tiles never double-dim a seam).
   *   2. things standing on the ground: feature sprites (trees, peaks, mounds, dunes …,
   *      which may rise into the tile behind), rivers and deltas, improvements, specials,
   *      huts, and the feathered edge towards unexplored ground. Fogged tiles use the
   *      pre-dimmed copies of the sheets so sprite parts outside their own diamond match.
   * `items` are tile + screen centre.
   */
  private drawStaticTiles(
    ctx: CanvasRenderingContext2D,
    items: { t: Tile; x: number; y: number }[],
    pid: number,
    tw: number,
    th: number,
    zoom: number,
    /** true: drawing into a transparent chunk (feather by erasing); false: onto the map. */
    erase = true
  ): void {
    const L = this.terrainLookup();
    let fogged = 0;
    for (const it of items) {
      const tile = it.t;
      // Unexplored: left transparent (the abyss is painted behind the terrain layer).
      if (!tile.explored[pid]) continue;
      if (L) this.drawGround(ctx, L, tile, it.x, it.y, tw, th, pid);
      else this.drawTileArt(ctx, tile, it.x, it.y, tw, th, zoom, pid);
      if (!tile.visible[pid]) fogged++;
    }
    if (!L) {
      for (const it of items) if (it.t.explored[pid] && !it.t.visible[pid]) ctx.drawImage(this.assets.fog, it.x - tw / 2, it.y - th / 2, tw, th);
      return;
    }
    if (fogged) {
      // One path for all fogged tiles (no double-dimmed seams), grown by the base tiles'
      // 1-px bleed so a neighbour chunk's overlap is dimmed too; source-atop keeps the
      // growth off transparent chunk margins.
      const gx = (tw / 2) * (1 + FOG_GROW);
      const gy = (th / 2) * (1 + FOG_GROW);
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = FOG_FILL;
      ctx.beginPath();
      for (const it of items) {
        if (!it.t.explored[pid] || it.t.visible[pid]) continue;
        ctx.moveTo(it.x, it.y - gy);
        ctx.lineTo(it.x + gx, it.y);
        ctx.lineTo(it.x, it.y + gy);
        ctx.lineTo(it.x - gx, it.y);
        ctx.closePath();
      }
      ctx.fill();
      // ~10% desaturation so fog reads as "remembered" (grey carries no saturation). On
      // transparent margins this blend paints 10% of near-black: invisible on the abyss.
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = FOG_DESAT;
      ctx.fill();
      ctx.restore();
    }
    for (const it of items) {
      if (!it.t.explored[pid]) continue;
      this.drawStanding(ctx, L, it.t, it.x, it.y, tw, th, zoom, pid, !it.t.visible[pid]);
    }
    this.drawChartEdge(ctx, items, pid, tw, th, erase);
  }

  /**
   * Chart edge: explored tiles fade into terra incognita over one tile (edges and lone
   * corners that touch unexplored or off-map ground). In a chunk the land is erased
   * (destination-out) so the abyss hatch shows through; drawn straight onto the map it is
   * painted over in abyss colour instead.
   */
  private drawChartEdge(
    ctx: CanvasRenderingContext2D,
    items: { t: Tile; x: number; y: number }[],
    pid: number,
    tw: number,
    th: number,
    erase: boolean
  ): void {
    const map = this.mapRef;
    if (!map || pid < 0 || typeof document === 'undefined') return;
    // Over the abyss layer the map canvas itself is transparent: erase there too.
    if (this.abyssLayer && ctx === this.ctx) erase = true;
    let masks: ReturnType<typeof featherMasks> | null = null;
    for (const it of items) {
      const tile = it.t;
      if (!tile.explored[pid]) continue;
      let bits = 0;
      for (let i = 0; i < 8; i++) {
        const d = NEIGHBOUR_D[i]!;
        const n = tileAt(map, tile.x + d[0], tile.y + d[1]);
        if (!n || !n.explored[pid]) bits |= 1 << i;
      }
      if (!bits) continue;
      if (!masks) {
        masks = featherMasks(tw, th, this.dpr);
        ctx.save();
        ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
      }
      const set = erase ? masks.erase : masks.tint;
      for (let i = 0; i < 8; i++) {
        if (!(bits & (1 << i))) continue;
        if (i >= 4) {
          const [a, b] = CORNER_EDGES[i - 4]!;
          if (bits & ((1 << a) | (1 << b))) continue;
        }
        // Direct: paint the abyss ground itself through the mask (same pixels as erasing).
        if (erase || !drawAbyssThrough(ctx, masks.erase[i]!, it.x - tw / 2, it.y - th / 2, tw, th, this.dpr)) {
          ctx.drawImage(set[i]!, it.x - tw / 2, it.y - th / 2, tw, th);
        }
      }
    }
    if (masks) ctx.restore();
  }

  /**
   * Coast bits for an ocean tile, from explored neighbours: bits 0-3 = land across the
   * right-bottom / bottom-left / left-top / top-right edge, bit 4 = shallow (any land in
   * the 8-neighbourhood). 0 for land and open sea.
   */
  coastMask(tile: Tile, pid: number): number {
    const map = this.mapRef;
    if (!map || tile.terrain !== 'ocean') return 0;
    const land = (x: number, y: number) => {
      const t = tileAt(map, x, y);
      return !!t && t.terrain !== 'ocean' && (pid < 0 || t.explored[pid] === true);
    };
    const { x, y } = tile;
    let m = 0;
    if (land(x + 1, y)) m |= 1;
    if (land(x, y + 1)) m |= 2;
    if (land(x - 1, y)) m |= 4;
    if (land(x, y - 1)) m |= 8;
    if (m || land(x + 1, y + 1) || land(x - 1, y - 1) || land(x + 1, y - 1) || land(x - 1, y + 1)) m |= 16;
    return m;
  }

  /** Atlas lookup tables (built once from terrain_atlas.json), or null without the atlas. */
  private terrainLookup(): TerrainLookup | null {
    if (this.tl !== undefined) return this.tl;
    const img = this.assets.terrainAtlas;
    const meta = this.assets.terrainMeta;
    if (!img || !meta || typeof document === 'undefined') return (this.tl = null);
    const F = meta.frames;
    const list = (prefix: string, n: number) => {
      const out: Rect[] = [];
      for (let i = 0; i < n; i++) {
        const r = F[`${prefix}:${i}`];
        if (!r) return null;
        out.push(r);
      }
      return out;
    };
    const base: Record<string, Rect[]> = {};
    const feat: Record<string, Rect[]> = {};
    const blend: Record<string, Rect[]> = {};
    const shore: Record<string, Rect[]> = {};
    for (const t of meta.bases) {
      const b = list(`base:${t}`, meta.variants);
      const m = list(`blend:${t}`, 8);
      if (b) base[t] = b;
      if (m) blend[t] = m;
    }
    for (const t of meta.land) {
      const f = list(`feat:${t}`, meta.variants);
      if (f) feat[t] = f;
    }
    for (const k of meta.shoreKinds) {
      const s = list(`shore:${k}`, 8);
      if (s) shore[k] = s;
    }
    const surf = list('surf', 8);
    const feather = list('feather', 8);
    if (!base.ocean || !base.grassland || !surf || !feather) return (this.tl = null);
    this.tl = {
      img,
      fogImg: fogCopy(img),
      variants: meta.variants,
      base,
      feat,
      blend,
      shore,
      shoreOf: meta.shoreOf,
      surf,
      feather,
      grid: F.grid ?? null,
    };
    return this.tl;
  }

  /** Ground key of a tile for blending: land terrain, or 'shallow' / 'ocean' by distance to known land. */
  private groundKind(tile: Tile, pid: number): string {
    if (tile.terrain === 'river') return 'grassland';
    if (tile.terrain !== 'ocean') return tile.terrain;
    const map = this.mapRef;
    if (!map) return 'ocean';
    const { x, y } = tile;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = tileAt(map, x + dx, y + dy);
        if (n && n.terrain !== 'ocean' && (pid < 0 || n.explored[pid])) return 'shallow';
      }
    }
    return 'ocean';
  }

  /** Draw an atlas frame `r` scaled to the tile (frame px × tw/64); oy shifts it up (feature frames). */
  private atlasDraw(ctx: CanvasRenderingContext2D, img: CanvasImageSource, r: Rect, x: number, y: number, tw: number, th: number, up = 0): void {
    const k = tw / TILE_W;
    ctx.drawImage(img, r[0], r[1], r[2], r[3], x - tw / 2, y - th / 2 - up * k, r[2] * k, r[3] * k);
  }

  /** Pass 1 for one explored tile: base variant, blends / shore / surf, grid line. */
  private drawGround(ctx: CanvasRenderingContext2D, L: TerrainLookup, tile: Tile, x: number, y: number, tw: number, th: number, pid: number): void {
    const map = this.mapRef;
    const k = this.groundKind(tile, pid);
    const v = tileVariant(tile.x, tile.y, L.variants);
    const baseSet = L.base[k] ?? L.base.grassland!;
    this.atlasDraw(ctx, L.img, baseSet[v]!, x, y, tw, th);
    if (map) {
      const land = k !== 'ocean' && k !== 'shallow';
      const nk: (string | null)[] = [null, null, null, null];
      for (let i = 0; i < 8; i++) {
        const d = NEIGHBOUR_D[i]!;
        const n = tileAt(map, tile.x + d[0], tile.y + d[1]);
        // Unknown ground never bleeds into known ground (no information leak).
        if (!n || (pid >= 0 && !n.explored[pid])) continue;
        const q = this.groundKind(n, pid);
        if (i < 4) nk[i] = q;
        else {
          // A corner only needs its own blend when neither edge beside it already blends.
          const [a, b] = CORNER_EDGES[i - 4]!;
          if ((nk[a] ?? k) !== k || (nk[b] ?? k) !== k) continue;
        }
        if (q === k) continue;
        const qSea = q === 'ocean' || q === 'shallow';
        let r: Rect | undefined;
        if (land && qSea) r = L.shore[L.shoreOf[k] ?? 'sand']?.[i];
        else if (!land && !qSea) r = L.surf[i];
        else r = L.blend[q]?.[i];
        if (r) this.atlasDraw(ctx, L.img, r, x, y, tw, th);
      }
    }
    if (this.showGrid && L.grid) this.atlasDraw(ctx, L.img, L.grid, x, y, tw, th);
  }

  /**
   * River graph for a map: the signature is checked once per frame (riverFrame), the
   * graph rebuilt only when rivers, flows or water change (edits, loads).
   */
  private riverGraphFor(map: Game['map']): RiverGraph {
    const c = this.riverCache;
    if (c && c.map === map && c.checked === this.riverFrame) return c.g;
    const sig = riverSignature(map);
    if (c && c.map === map && c.sig === sig) {
      c.checked = this.riverFrame;
      return c.g;
    }
    this.riverCache = { map, sig, g: riverGraph(map), checked: this.riverFrame };
    return this.riverCache.g;
  }

  /** Pass 2 for one explored tile: feature sprite, river, improvements, special, hut, fog feather. */
  private drawStanding(
    ctx: CanvasRenderingContext2D,
    L: TerrainLookup | null,
    tile: Tile,
    x: number,
    y: number,
    tw: number,
    th: number,
    zoom: number,
    pid: number,
    fogged: boolean
  ): void {
    const { assets } = this;
    const map = this.mapRef;
    const dx = x - tw / 2;
    const dy = y - th / 2;
    if (L) {
      const t = tile.terrain === 'river' ? 'grassland' : tile.terrain;
      const fs = L.feat[t];
      if (fs) this.atlasDraw(ctx, fogged ? L.fogImg : L.img, fs[tileVariant(tile.x, tile.y, L.variants)]!, x, y, tw, th, TILE_H / 2);
    }
    // River: one smooth channel along the drainage flow (riverArt.ts), widening
    // downstream; a sea / lake tile draws the plume of any river mouth that meets it.
    if (map) {
      const rg = this.riverGraphFor(map);
      if (tile.river && tile.terrain !== 'ocean') drawRiverTile(ctx, map, rg, tile, x, y, tw, th, fogged);
      else if (tile.terrain === 'ocean') drawRiverPlumes(ctx, map, rg, tile, x, y, tw, th, fogged);
    }
    // Terrain-improvement overlays (improvements.json frame order)
    const impImg = fogged ? fogCopy(assets.improvements) : assets.improvements;
    const ov = (name: string) => {
      const m = assets.improvementMeta;
      const i = m ? m.frames.indexOf(name) : ['irrigation', 'mine', 'fortress', 'road', 'rail', 'farmland', 'pollution', 'hut'].indexOf(name);
      if (i < 0) return;
      const fw = m?.frameW ?? 64;
      const fh = m?.frameH ?? 32;
      ctx.drawImage(impImg, i * fw, 0, fw, fh, dx, dy, tw, th);
    };
    if (tile.improvement === 'irrigation') ov('irrigation');
    else if (tile.improvement === 'farmland') ov('farmland');
    else if (tile.improvement === 'mine') ov('mine');
    if (tile.rail) ov('rail');
    else if (tile.road) ov('road');
    if (tile.improvement === 'fortress') ov('fortress');
    if (tile.improvement === 'airbase') this.drawAirbase(ctx, x, y, zoom);
    if (tile.pollution) ov('pollution');
    if (tile.fallout) this.drawFallout(ctx, x, y, zoom);
    // Special resource icon (content pack).
    this.drawSpecial(ctx, tile, x, y, zoom, fogged);
    // Tribal village
    if (tileHasHut(tile)) {
      if (assets.improvementMeta?.frames.includes('hut')) ov('hut');
      else this.drawHut(ctx, x, y, zoom);
    }
    // (The chart edge towards unexplored ground is drawn by drawChartEdge.)
  }

  /**
   * Airbase placeholder: a grey runway strip with a white centre line on the tile.
   * TODO(art): a proper airbase sprite in improvements.png.
   */
  private drawAirbase(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.5);
    ctx.rotate(Math.PI / 4);
    const L = 22 * zoom;
    const W = 7 * zoom;
    ctx.fillStyle = 'rgba(70, 72, 78, 0.9)';
    ctx.strokeStyle = '#1A1A1E';
    ctx.lineWidth = 1.5;
    ctx.fillRect(-L / 2, -W / 2, L, W);
    ctx.strokeRect(-L / 2, -W / 2, L, W);
    ctx.strokeStyle = '#F4F4F0';
    ctx.setLineDash([3 * zoom, 2.5 * zoom]);
    ctx.beginPath();
    ctx.moveTo(-L / 2 + 2, 0);
    ctx.lineTo(L / 2 - 2, 0);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Nuclear fallout placeholder: a yellow-and-black trefoil disc, distinct from the
   * pollution sprite. TODO(art): a fallout frame in improvements.png.
   */
  private drawFallout(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number): void {
    const r = Math.max(4, 6 * zoom);
    const cx = x + 8 * zoom;
    const cy = y - 3 * zoom;
    ctx.save();
    ctx.fillStyle = '#F5D90A';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111';
    for (let i = 0; i < 3; i++) {
      const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / 3 - 0.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r * 0.85, a0, a0 + 1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#F5D90A';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private sid(v: string | null | undefined): number {
    if (!v) return 0;
    let id = this.strIds.get(v);
    if (id === undefined) {
      id = this.strIds.size + 1;
      this.strIds.set(v, id);
    }
    return id;
  }

  /**
   * Signature of everything the static layer draws for tiles in [x0,x1)×[y0,y1). Blends,
   * shorelines, shallow water and the unexplored feather depend on neighbours (shallow
   * water on neighbours' neighbours), so a 2-tile ring around the chunk contributes its
   * terrain + explored state: changing terrain next to a chunk repaints that chunk too.
   */
  private chunkSig(game: Game, pid: number, x0: number, y0: number, x1: number, y1: number): number {
    let h = 2166136261 | 0;
    // River widths and mouths depend on the whole network: any river edit repaints.
    this.riverGraphFor(game.map);
    h = Math.imul(h ^ (this.riverCache!.sig | 0), 16777619);
    const rows = game.map.tiles;
    const W = game.map.width;
    const wrap = !!game.map.wrap;
    for (let y = y0 - 2; y < y1 + 2; y++) {
      const row = rows[y];
      if (!row) continue;
      const innerRow = y >= y0 && y < y1;
      for (let x = x0 - 2; x < x1 + 2; x++) {
        // The ring around a chunk reaches across the seam on round worlds (shore blends).
        const t = row[wrap ? (x + W) % W : x];
        if (!t) continue;
        if (!innerRow || x < x0 || x >= x1) {
          h = Math.imul(h ^ ((this.sid(t.terrain) << 1) | (t.explored[pid] ? 1 : 0)), 16777619);
          continue;
        }
        const hut = (t as { hut?: boolean }).hut ? 1 : 0;
        const flags =
          (t.explored[pid] ? 1 : 0) |
          (t.visible[pid] ? 2 : 0) |
          (t.river ? 4 : 0) |
          (t.road ? 8 : 0) |
          (t.rail ? 16 : 0) |
          (t.pollution ? 32 : 0) |
          (hut ? 64 : 0) |
          (t.fallout ? 128 : 0);
        h = Math.imul(h ^ this.sid(t.terrain), 16777619);
        h = Math.imul(h ^ (flags | ((t.riverMask | 0) << 8) | (this.sid(t.improvement) << 16)), 16777619);
        h = Math.imul(h ^ this.sid(t.special ?? null), 16777619);
      }
    }
    return h;
  }

  /** Painter's-order tile list (with screen centres) for the rectangle [x0,x1)×[y0,y1). */
  private chunkItems(game: Game, x0: number, y0: number, x1: number, y1: number, at: (x: number, y: number) => { x: number; y: number }): { t: Tile; x: number; y: number }[] {
    const items: { t: Tile; x: number; y: number }[] = [];
    for (let d = 0; d <= x1 - x0 + (y1 - y0) - 2; d++) {
      for (let y = y0; y < y1; y++) {
        const x = x0 + d - (y - y0);
        if (x < x0 || x >= x1) continue;
        const p = at(x, y);
        items.push({ t: game.map.tiles[y]![x]!, x: p.x, y: p.y });
      }
    }
    return items;
  }

  /**
   * Draw the static layer from cached chunks. Returns false when the cache should not be
   * used this frame (disabled, or mid-pinch: zoom still changing) — the caller then draws
   * tiles directly, which is cheaper than rebuilding every chunk at every zoom step.
   */
  private drawTerrainChunks(
    game: Game,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    cx: number,
    cy: number,
    zoom: number,
    tw: number,
    th: number,
    w: number,
    h: number
  ): boolean {
    const now = performance.now();
    if (zoom !== this.lastZoom) {
      this.lastZoom = zoom;
      this.zoomChangedAt = now;
    }
    this.lastChunkStats = { drawn: 0, rebuilt: 0, cached: 0, direct: true };
    if (!this.terrainCache || typeof document === 'undefined') return false;
    if (now - this.zoomChangedAt < 180 && this.chunks.size) {
      // Pinch in progress: direct draw; rebuild at the settled zoom.
      return false;
    }
    const dpr = this.dpr;
    // Chunks ≈1024 device px wide: fewer at low zoom, smaller at high zoom.
    const CH = this.chunkTiles(tw);
    const scaleKey = `${zoom}|${dpr}|${CH}|${this.showGrid ? 1 : 0}`;
    if (scaleKey !== this.chunkScale) {
      this.clearTerrainCache();
      this.chunkScale = scaleKey;
    }
    const pid = game.config.playerCivId;
    // Headroom above the top row for tall features (peaks / trees rise ≤ th/2).
    const pad = Math.ceil(th * 0.75);
    const cw = CH * tw;
    const chh = CH * th + pad * 2;
    const offX = (CH * tw) / 2;
    const offY = th / 2 + pad;
    const { ctx } = this;
    // Chunks are keyed by real chunk (kx, ky) and drawn at virtual column vx0: on a round
    // world the same cached chunk is drawn again one map-width over (seam / wide zoom).
    const W = game.map.width;
    const nKx = Math.ceil(W / CH);
    const list: { kx: number; ky: number; vx0: number }[] = [];
    for (let ky = Math.floor(minY / CH); ky <= Math.floor(maxY / CH); ky++) {
      if (game.map.wrap) {
        for (let p = Math.floor(minX / W); p <= Math.floor(maxX / W); p++) {
          for (let kx = 0; kx < nKx; kx++) {
            const vx0 = p * W + kx * CH;
            if (vx0 + CH <= minX || vx0 > maxX) continue;
            list.push({ kx, ky, vx0 });
          }
        }
      } else {
        for (let kx = Math.floor(minX / CH); kx <= Math.floor(maxX / CH); kx++) list.push({ kx, ky, vx0: kx * CH });
      }
    }
    list.sort((a, b) => a.vx0 / CH + a.ky - (b.vx0 / CH + b.ky));
    let rebuilt = 0;
    let cached = 0;
    // At most a couple of chunk builds per frame (panning into new ground); the rest of
    // the new ground is drawn directly this frame and cached on later frames.
    const BUDGET = 2;
    const build = (key: string, x0: number, y0: number, x1: number, y1: number, sig: number) => {
      const old = this.chunks.get(key);
      const canvas = old?.canvas ?? this.chunkPool.pop() ?? document.createElement('canvas');
      const pw = Math.ceil(cw * dpr);
      const ph = Math.ceil(chh * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const c2 = canvas.getContext('2d')!;
      c2.setTransform(1, 0, 0, 1, 0, 0);
      c2.clearRect(0, 0, pw, ph);
      c2.setTransform(dpr, 0, 0, dpr, 0, 0);
      c2.imageSmoothingEnabled = false;
      const items = this.chunkItems(game, x0, y0, x1, y1, (x, y) => ({
        x: (x - x0 - (y - y0)) * (tw / 2) + offX,
        y: (x - x0 + (y - y0)) * (th / 2) + offY,
      }));
      this.drawStaticTiles(c2, items, pid, tw, th, zoom);
      const ch = { canvas, sig, used: now };
      this.chunks.set(key, ch);
      return ch;
    };
    for (const { kx, ky, vx0 } of list) {
      const x0 = kx * CH;
      const y0 = ky * CH;
      const x1 = Math.min(game.map.width, x0 + CH);
      const y1 = Math.min(game.map.height, y0 + CH);
      if (x0 >= x1 || y0 >= y1) continue;
      const s0 = this.vToScreen(vx0, y0, game.cameraX, game.cameraY, zoom, cx, cy);
      const px = Math.round((s0.x - offX) * dpr) / dpr;
      const py = Math.round((s0.y - offY) * dpr) / dpr;
      if (px > w || py > h || px + cw < 0 || py + chh < 0) continue;
      const key = `${kx},${ky}`;
      const sig = this.chunkSig(game, pid, x0, y0, x1, y1);
      let ch = this.chunks.get(key);
      if (!ch || ch.sig !== sig) {
        if (rebuilt >= BUDGET) {
          // Over budget: draw this chunk's tiles straight onto the map this frame.
          // Same layout as the chunk would have (snapped origin), straight onto the map.
          const items = this.chunkItems(game, x0, y0, x1, y1, (x, y) => ({
            x: px + offX + (x - x0 - (y - y0)) * (tw / 2),
            y: py + offY + (x - x0 + (y - y0)) * (th / 2),
          }));
          this.drawStaticTiles(ctx, items, pid, tw, th, zoom, false);
          continue;
        }
        ch = build(key, x0, y0, x1, y1, sig);
        rebuilt++;
      } else cached++;
      ch.used = now;
      ctx.drawImage(ch.canvas, px, py, ch.canvas.width / dpr, ch.canvas.height / dpr);
    }
    // Quiet frame: prewarm one missing chunk in the ring around the view.
    if (rebuilt === 0) {
      const kx0 = Math.floor(minX / CH) - 1;
      const kx1 = Math.floor(maxX / CH) + 1;
      const ky0 = Math.floor(minY / CH) - 1;
      const ky1 = Math.floor(maxY / CH) + 1;
      warm: for (let ky = ky0; ky <= ky1; ky++) {
        for (let kx = kx0; kx <= kx1; kx++) {
          const kr = game.map.wrap ? ((kx % nKx) + nKx) % nKx : kx;
          const x0 = kr * CH;
          const y0 = ky * CH;
          if (x0 < 0 || y0 < 0 || x0 >= game.map.width || y0 >= game.map.height) continue;
          const key = `${kr},${ky}`;
          if (this.chunks.has(key)) continue;
          const x1 = Math.min(game.map.width, x0 + CH);
          const y1 = Math.min(game.map.height, y0 + CH);
          build(key, x0, y0, x1, y1, this.chunkSig(game, pid, x0, y0, x1, y1)).used = now - 1;
          break warm;
        }
      }
    }
    // Keep memory bounded: drop the least recently drawn chunks.
    const MAX = 48;
    if (this.chunks.size > MAX) {
      const old = [...this.chunks.entries()].sort((a, b) => a[1].used - b[1].used);
      for (let i = 0; i < old.length - MAX; i++) {
        if (this.chunkPool.length < 8) this.chunkPool.push(old[i]![1].canvas);
        else {
          old[i]![1].canvas.width = 0;
          old[i]![1].canvas.height = 0;
        }
        this.chunks.delete(old[i]![0]);
      }
    }
    this.lastChunkStats = { drawn: rebuilt + cached, rebuilt, cached, direct: false };
    return true;
  }

  /** Chunk size in tiles for a zoom (≈1024 device px wide; see drawTerrainChunks). */
  private chunkTiles(tw: number): number {
    return Math.max(2, Math.min(16, Math.floor(1024 / Math.max(1, tw * this.dpr))));
  }

  /**
   * Screen centre of virtual tile (vx, y) as its terrain chunk places it: the chunk origin
   * snapped to device pixels plus the tile's offset inside the chunk. Direct drawing uses
   * this so it matches the cached chunks pixel for pixel.
   */
  private chunkPlacer(game: Game, zoom: number, tw: number, th: number, cx: number, cy: number): (vx: number, y: number) => { x: number; y: number } {
    const CH = this.chunkTiles(tw);
    const dpr = this.dpr;
    const pad = Math.ceil(th * 0.75);
    const offX = (CH * tw) / 2;
    const offY = th / 2 + pad;
    const map = game.map;
    return (vx, y) => {
      const x = map.wrap ? wrapX(map, vx) : vx;
      const x0 = Math.floor(x / CH) * CH;
      const y0 = Math.floor(y / CH) * CH;
      const s0 = this.vToScreen(vx - (x - x0), y0, game.cameraX, game.cameraY, zoom, cx, cy);
      const px = Math.round((s0.x - offX) * dpr) / dpr;
      const py = Math.round((s0.y - offY) * dpr) / dpr;
      return { x: px + offX + (x - x0 - (y - y0)) * (tw / 2), y: py + offY + (x - x0 + (y - y0)) * (th / 2) };
    };
  }

  /** Drop every cached terrain chunk (asset reload, new game). */
  clearTerrainCache(): void {
    for (const c of this.chunks.values()) {
      c.canvas.width = 0;
      c.canvas.height = 0;
    }
    this.chunks.clear();
  }

  /**
   * One tile, both passes, no fog: terrain (base, blends, shore, feature sprite), river,
   * improvements, pollution, special resource and hut. The city screen's work grid draws
   * its tiles with this, in painter's order, so it always matches the map.
   */
  drawTileArt(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    x: number,
    y: number,
    tw: number,
    th: number,
    zoom: number,
    pid = -1
  ): void {
    const L = this.terrainLookup();
    if (L) {
      this.drawGround(ctx, L, tile, x, y, tw, th, pid);
      this.drawStanding(ctx, L, tile, x, y, tw, th, zoom, pid, false);
      return;
    }
    // Legacy single-tile art (atlas missing).
    const baseTerrain = tile.terrain === 'river' ? 'grassland' : tile.terrain;
    const img = this.assets.terrain[baseTerrain] ?? this.assets.terrain.grassland;
    ctx.drawImage(img, x - tw / 2, y - th / 2, tw, th);
    this.drawStanding(ctx, null, tile, x, y, tw, th, zoom, pid, false);
  }

  /**
   * Civ owning each tile: nearest city (by the player's knowledge: explored city
   * tiles) whose 21-tile work radius covers it. Cached until cities change.
   */
  tileOwners(game: Game): Int16Array {
    const pid = game.config.playerCivId;
    const W = game.map.width;
    const H = game.map.height;
    const known = game.cities.filter((c) => tileAt(game.map, c.x, c.y)?.explored[pid]);
    const sig = `${W}x${H}|${known.map((c) => `${c.id}:${c.civId}:${c.x},${c.y}`).join(';')}`;
    if (this.ownerCache && this.ownerCache.sig === sig) return this.ownerCache.owner;
    const owner = new Int16Array(W * H).fill(-1);
    const best = new Float32Array(W * H).fill(Infinity);
    const bestId = new Int32Array(W * H).fill(0x7fffffff);
    for (const c of known) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!(dx === 0 && dy === 0) && !isWorkableOffset(dx, dy)) continue;
          const x = wrapX(game.map, c.x + dx);
          const y = c.y + dy;
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const i = y * W + x;
          const d = dx * dx + dy * dy;
          if (d < best[i]! || (d === best[i]! && c.id < bestId[i]!)) {
            best[i] = d;
            bestId[i] = c.id;
            owner[i] = c.civId;
          }
        }
      }
    }
    this.ownerCache = { sig, w: W, owner };
    return owner;
  }

  /** Civ III-style national borders: a tinted, inset edge line wherever ownership changes. */
  private drawBorders(
    game: Game,
    order: { x: number; y: number }[],
    cx: number,
    cy: number,
    zoom: number,
    tw: number,
    th: number
  ): void {
    const { ctx } = this;
    const pid = game.config.playerCivId;
    const W = game.map.width;
    const H = game.map.height;
    const owner = this.tileOwners(game);
    const paths = new Map<number, Path2D>();
    const areas = new Map<number, Path2D>();
    let segments = 0;
    const inset = 0.12;
    const map = game.map;
    const ownerAt = (x: number, y: number) => {
      x = wrapX(map, x);
      return x < 0 || y < 0 || x >= W || y >= H ? -1 : owner[y * W + x]!;
    };
    // `order` holds virtual columns (round worlds): owners by the real tile, screen by vx.
    for (const { x: vx, y } of order) {
      const x = wrapX(map, vx);
      const o = owner[y * W + x]!;
      if (o < 0) continue;
      const tile = game.map.tiles[y]![x]!;
      if (!tile.explored[pid]) continue;
      const scr = this.vToScreen(vx, y, game.cameraX, game.cameraY, zoom, cx, cy);
      // Territory tint (one fill per civ, so shared edges never double up)
      let area = areas.get(o);
      if (!area) {
        area = new Path2D();
        areas.set(o, area);
      }
      area.moveTo(scr.x, scr.y - th / 2);
      area.lineTo(scr.x + tw / 2, scr.y);
      area.lineTo(scr.x, scr.y + th / 2);
      area.lineTo(scr.x - tw / 2, scr.y);
      area.closePath();
      const top = { x: scr.x, y: scr.y - th / 2 };
      const right = { x: scr.x + tw / 2, y: scr.y };
      const bottom = { x: scr.x, y: scr.y + th / 2 };
      const left = { x: scr.x - tw / 2, y: scr.y };
      const pull = (p: { x: number; y: number }) => ({ x: p.x + (scr.x - p.x) * inset, y: p.y + (scr.y - p.y) * inset });
      const edges: [number, number, { x: number; y: number }, { x: number; y: number }][] = [
        [x + 1, y, right, bottom],
        [x, y + 1, bottom, left],
        [x - 1, y, left, top],
        [x, y - 1, top, right],
      ];
      let path: Path2D | undefined;
      for (const [nx, ny, a, b] of edges) {
        if (ownerAt(nx, ny) === o) continue;
        if (!path) {
          path = paths.get(o);
          if (!path) {
            path = new Path2D();
            paths.set(o, path);
          }
        }
        const pa = pull(a);
        const pb = pull(b);
        path.moveTo(pa.x, pa.y);
        path.lineTo(pb.x, pb.y);
        segments++;
      }
    }
    ctx.save();
    // Subtle civ-colour wash over owned land and sea
    ctx.globalAlpha = 0.1;
    for (const [civId, area] of areas) {
      const civ = CIVS[civId];
      if (!civ) continue;
      ctx.fillStyle = civ.color;
      ctx.fill(area);
    }
    ctx.globalAlpha = 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Dark casing under every border first (reads on snow, desert and sea alike) …
    ctx.strokeStyle = 'rgba(11, 9, 8, 0.88)';
    ctx.lineWidth = Math.max(3.2, 4.4 * zoom);
    for (const [civId, path] of paths) if (CIVS[civId]) ctx.stroke(path);
    // … then the civ line: solid for us, dashed for everyone else (not colour-only).
    for (const [civId, path] of paths) {
      const civ = CIVS[civId];
      if (!civ) continue;
      ctx.strokeStyle = readableOnDark(civ.color);
      ctx.lineWidth = Math.max(1.6, 2.2 * zoom);
      ctx.setLineDash(civId === pid ? [] : [7 * zoom, 4 * zoom]);
      ctx.stroke(path);
      ctx.setLineDash([]);
    }
    ctx.restore();
    this.lastBorderStats = { segments, civs: [...paths.keys()].sort((a, b) => a - b) };
  }

  /** Paratrooper drop mode: green-tinted valid drop tiles. */
  private drawParadropTargets(game: Game, cx: number, cy: number, zoom: number, tw: number, th: number): void {
    const targets = this.paradropTargets;
    if (!targets?.length) return;
    for (const t of targets) {
      const scr = this.tileToScreen(t.x, t.y, game.cameraX, game.cameraY, zoom, cx, cy);
      this.fillIsoDiamond(this.ctx, scr.x, scr.y, tw, th, 'rgba(96, 200, 110, 0.28)');
      this.strokeIsoDiamond(this.ctx, scr.x, scr.y, tw * 0.9, th * 0.9, '#8ee08a', 1.5, 0.9);
    }
  }

  /** Production / growth summary for an own city (cached per turn + city state). */
  cityStatus(game: Game, city: City): CityStatusInfo {
    const key = `${game.turn}|${city.id}|${city.size}|${city.production}|${city.shields}|${city.food}|${city.worked?.length ?? 0}|${city.buildings.length}|${city.happy},${city.unhappy}`;
    const hit = this.cityStatusCache.get(key);
    if (hit) return hit;
    if (this.cityStatusCache.size > 400) this.cityStatusCache.clear();
    const civ = game.civs[city.civId];
    let prodTurns: number | null = null;
    let growTurns: number | null = null;
    let foodNet = 0;
    if (civ) {
      try {
        const yld = calcCityYield(city, game.map, civ, game.capitalDistance(city), game.cities);
        // PROD-ETA-MISMATCH: same ETA as the city window / Cities advisor (game.productionEta).
        if (city.production) prodTurns = game.productionEta(city, yld);
        // FOOD-DISPLAY-ZERO-STILL-STARVES: match engine foodGain (rapture ≠ +1 food).
        const food = yld.food;
        foodNet = food;
        if (food > 0 && canGrow(city)) growTurns = turnsFor(foodNeeded(city) - city.food, food);
        else if (food < 0) growTurns = -starveTurnsLeft(city.food, food);
      } catch {
        /* partial state */
      }
    }
    const info: CityStatusInfo = { cityId: city.id, prod: city.production, prodTurns, growTurns, foodNet };
    this.cityStatusCache.set(key, info);
    return info;
  }

  /** Screen rect of a unit frame standing on a tile whose centre is (x, y). */
  unitRect(x: number, y: number, zoom: number): { x: number; y: number; w: number; h: number } {
    const m = this.assets.unitMeta;
    const k = ((m.drawW ?? m.frameW) / m.frameW) * zoom;
    const foot = m.footY ?? m.frameH - 4;
    return { x: x - (m.frameW * k) / 2, y: y + 4 * zoom - foot * k, w: m.frameW * k, h: m.frameH * k };
  }

  /** Screen rect of a city frame on a tile whose centre is (x, y). */
  cityRect(x: number, y: number, zoom: number): { x: number; y: number; w: number; h: number } {
    const m = this.assets.cityMeta;
    const k = ((m.drawW ?? m.frameW) / m.frameW) * zoom;
    const ax = m.anchorX ?? m.frameW / 2;
    const ay = m.anchorY ?? m.frameH * 0.75;
    return { x: x - ax * k, y: y - ay * k, w: m.frameW * k, h: m.frameH * k };
  }

  /** City sprite: tier by size, walled variant when the city has walls, roofs in the owner's colour. */
  private drawCitySprite(ctx: CanvasRenderingContext2D, city: City, x: number, y: number, zoom: number, game?: Game): void {
    const m = this.assets.cityMeta;
    const walled = Array.isArray(city.buildings) && city.buildings.includes('walls');
    const { sx, sy } = cityFrame(m, city.size, walled);
    const r = this.cityRect(x, y, zoom);
    const color = CIVS[city.civId]?.color ?? '#888888';
    // GEN-20: the owner's city style (Bronze Age … Modern).
    const owner = game?.civs[city.civId];
    const style = game && owner ? cityStyleOf(game.config, owner) : undefined;
    // MV-06: era / culture sprite sheet when loaded; else the recoloured base sheet.
    const sm = this.assets.cityStylesMeta;
    const alt = this.assets.cityStyles && sm ? cityStyleFrame(sm, style, city.size, walled) : null;
    if (alt && sm) {
      ctx.drawImage(tintedSheet(this.assets.cityStyles!, sm.teamKeys ?? m.teamKeys, color), alt.sx, alt.sy, sm.frameW, sm.frameH, r.x, r.y, r.w, r.h);
      return;
    }
    ctx.drawImage(styledSheet(this.assets.cities, m.teamKeys, color, style), sx, sy, m.frameW, m.frameH, r.x, r.y, r.w, r.h);
  }

  /** City-improvement icon from buildings.png; false when the id has no icon. */
  private drawBuildingIcon(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, size: number): boolean {
    const m = this.assets.buildingMeta;
    const i = m ? m.icons.indexOf(artId(id, (x) => m.icons.includes(x))) : -1;
    if (!m || i < 0 || !this.assets.buildings) return false;
    ctx.drawImage(this.assets.buildings, (i % m.cols) * m.size, ((i / m.cols) | 0) * m.size, m.size, m.size, x, y, size, size);
    return true;
  }

  private drawIcon(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, size: number): void {
    const i = this.assets.iconMeta.icons.indexOf(name);
    if (i < 0) return;
    const s = this.assets.iconMeta.size;
    ctx.drawImage(this.assets.icons, i * s, 0, s, s, x, y, size, size);
  }

  /** A fortified unit inside a city: drawn as a shield on the city's banner, not on the sprite. */
  private inGarrison(game: Game, unit: Game['units'][number], cityTiles: Set<number>): boolean {
    if (unit.id === game.selectedUnitId) return false;
    if (!(unit.fortified || unit.orders === 'fortify')) return false;
    if (this.slides.has(unit.id)) return false;
    return cityTiles.has(unit.y * game.map.width + unit.x);
  }

  /** City tiles as y·W + x (garrison lookups). */
  private cityTileSet(game: Game): Set<number> {
    const W = game.map.width;
    const set = new Set<number>();
    for (const c of game.cities) set.add(c.y * W + c.x);
    return set;
  }

  /**
   * City banners v2 (DIRECTION §5.6): lay out and draw every visible city's banner below
   * its sprite, before the units, so a unit is never covered. Zoomed out, plates degrade by
   * priority (selected, own, bigger first): full → compact (short foreign names) → size
   * chip → hidden, so plates never overlap. Fills lastCityLabels / lastCityStatus /
   * cityPlateRects / lastLabelStats.
   */
  private drawCityBanners(
    game: Game,
    cx: number,
    cy: number,
    zoom: number,
    w: number,
    h: number,
    garrison: Map<string, number>
  ): {
    placed: { x: number; y: number; w: number; h: number }[];
    rects: Map<number, { x: number; y: number; w: number; h: number }>;
    paint: () => void;
  } {
    const { ctx } = this;
    const paints: (() => void)[] = [];
    const pid = game.config.playerCivId;
    this.lastCityLabels = [];
    this.lastCityStatus = [];
    this.cityPlateRects.clear();
    const rects = new Map<number, { x: number; y: number; w: number; h: number }>();
    const compactLabels = zoom < 0.8;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const hits = (r: { x: number; y: number; w: number; h: number }) =>
      placed.some((p) => r.x < p.x + p.w + 2 && r.x + r.w + 2 > p.x && r.y < p.y + p.h + 1 && r.y + r.h + 1 > p.y);
    const labelCities = (this.hideUnitsAndCities ? [] : game.cities)
      .filter((city) => {
        const tile = game.map.tiles[city.y]![city.x]!;
        // BARB-CITY-NO-LABEL: a known foreign city keeps its label in the fog (Civ II), drawn
        // from what the player last saw (owner, size), never its live state.
        return tile.explored[pid] && (tile.visible[pid] || city.civId === pid || !!city.seen);
      })
      .sort(
        (a, b) =>
          Number(b.id === game.selectedCityId) - Number(a.id === game.selectedCityId) ||
          Number(b.civId === pid) - Number(a.civId === pid) ||
          b.size - a.size ||
          a.id - b.id
      );
    this.lastLabelStats = { full: 0, chip: 0, hidden: 0 };
    for (const off of this.copies) for (const city of labelCities) {
      const scr = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      scr.x += off.x;
      scr.y += off.y;
      if (scr.x < -200 || scr.x > w + 200 || scr.y < -80 || scr.y > h + 80) continue;
      // Below the sprite and below the HP bars of units in the city (bar: y + 7·zoom … 11·zoom).
      const top = scr.y + Math.max(8, 12.5 * zoom);
      const own = city.civId === pid;
      const gar = garrison.get(`${city.x},${city.y}`) ?? 0;
      let mode: 'full' | 'compact' | 'chip' = compactLabels && !own ? 'compact' : 'full';
      let probe = this.drawCityPlate(ctx, game, city, scr.x, top, zoom, own, mode, true, gar);
      if (hits(probe) && mode === 'full') {
        mode = 'compact';
        probe = this.drawCityPlate(ctx, game, city, scr.x, top, zoom, own, mode, true, gar);
      }
      if (hits(probe)) {
        mode = 'chip';
        probe = this.drawCityPlate(ctx, game, city, scr.x, top, zoom, own, mode, true, gar);
        if (hits(probe)) {
          this.lastLabelStats.hidden++;
          continue;
        }
      }
      if (mode === 'chip') this.lastLabelStats.chip++;
      else this.lastLabelStats.full++;
      // Same geometry as the probe; painted by paint() once the units are down.
      const rect = probe;
      const m = mode;
      const px = scr.x;
      paints.push(() => this.drawCityPlate(ctx, game, city, px, top, zoom, own, m, false, gar));
      placed.push(rect);
      if (!this.cityPlateRects.has(city.id) || !off.x) {
        this.cityPlateRects.set(city.id, rect);
        rects.set(city.id, rect);
      }
      if (off.x && this.lastCityLabels.some((l) => l.name === city.name)) continue;
      this.lastCityLabels.push({
        name: city.name,
        size: city.size,
        label: formatCitySizeLabel(city.name, city.size),
        x: rect.x,
        y: rect.y,
      });
    }
    return {
      placed,
      rects,
      paint: () => {
        for (const p of paints) p();
      },
    };
  }

  /** Banner font size: 13 px (12 on phones) at standard zoom, a little larger close up. */
  private bannerFont(zoom: number): number {
    const base = this.viewW < 600 ? 12 : 13;
    return Math.round(Math.max(11, Math.min(16, base * (0.85 + 0.15 * zoom))));
  }

  /** Snap a CSS coordinate to the device pixel grid (crisp plates at any DPR). */
  private snap(v: number): number {
    return Math.round(v * this.dpr) / this.dpr;
  }

  /**
   * City banner (DIRECTION §5.6): a size square in the civ colour, then the name plate on
   * 92% oak-950, 22 px tall at 13/800 (scaled gently with zoom). Own cities add a 3 px
   * copper production bar under the plate. Fortified units in the city show as a shield
   * (with a count when more than one) at the right end of the plate. Stats are not drawn
   * here: they appear on hover or long-press (drawCityStats).
   */
  private drawCityPlate(
    ctx: CanvasRenderingContext2D,
    game: Game,
    city: City,
    cx: number,
    top: number,
    zoom: number,
    own: boolean,
    mode: 'full' | 'compact' | 'chip' = 'full',
    measureOnly = false,
    garrisonN = 0
  ): { x: number; y: number; w: number; h: number; tx: number; ty: number } {
    const visibleNow = own || !!tileAt(game.map, city.x, city.y)?.visible[game.config.playerCivId];
    const memory = !visibleNow && city.seen ? city.seen : null;
    const civ = CIVS[memory ? memory.civId : city.civId] ?? CIVS[city.civId]!;
    const fs = this.bannerFont(zoom);
    const H = Math.round((fs * 22) / 13);
    ctx.save();
    if (memory && !measureOnly) ctx.globalAlpha = 0.8;
    ctx.font = canvasFont(800, fs);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const sizeTxt = String(memory ? memory.size : city.size);
    const boxW = Math.max(H, Math.ceil(ctx.measureText(sizeTxt).width) + 10);
    // Compact (zoomed out): foreign names shortened; chip: size square only.
    const name =
      mode === 'chip' ? '' : mode === 'compact' && !own && city.name.length > 7 ? `${city.name.slice(0, 6)}…` : city.name;
    if (!own) ctx.font = canvasFont(700, fs);
    const nameW = name ? Math.ceil(ctx.measureText(name).width) + 16 : 0;
    const visibleTile = !!tileAt(game.map, city.x, city.y)?.visible[game.config.playerCivId];
    const gar = mode !== 'chip' && (own || visibleTile) ? garrisonN : 0;
    const shW = Math.round(H * 0.46);
    ctx.font = canvasFont(800, Math.max(9, fs - 3));
    const garTxt = gar > 1 ? String(gar) : '';
    const garW = gar ? shW + (garTxt ? Math.ceil(ctx.measureText(garTxt).width) + 3 : 0) + 8 : 0;
    const w = boxW + nameW + garW;
    const bar = own && mode !== 'chip' ? 4 : 0;
    const x = this.snap(cx - w / 2);
    const y = this.snap(top);
    let status: CityStatusInfo | null = null;
    if (own && !measureOnly) {
      status = this.cityStatus(game, city);
      this.lastCityStatus.push(status);
    }
    if (measureOnly) {
      ctx.restore();
      return { x, y, w, h: H + bar, tx: x, ty: y };
    }
    // Hairline dark outline + drop line (reads on snow, desert and a same-colour sea).
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(x - 1, y - 1, w + 2, H + 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(x, y + H + 1, w, 1);
    // Size square in the civ colour with a light top bevel.
    ctx.fillStyle = civ.color;
    ctx.fillRect(x, y, boxW, H);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(x, y, boxW, 1);
    const light = luminance(civ.color) > 0.5;
    ctx.font = canvasFont(800, fs);
    ctx.textAlign = 'center';
    if (!light) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.fillText(sizeTxt, x + boxW / 2, y + H / 2 + 1.5);
    }
    ctx.fillStyle = light ? '#14100C' : '#FFF8E6';
    ctx.fillText(sizeTxt, x + boxW / 2, y + H / 2 + 0.5);
    // Name plate: 92% oak-950, a whisper of warm light along the top.
    if (nameW || garW) {
      const px = x + boxW;
      const pw = w - boxW;
      ctx.fillStyle = 'rgba(13, 9, 6, 0.92)';
      ctx.fillRect(px, y, pw, H);
      ctx.fillStyle = 'rgba(255, 236, 190, 0.07)';
      ctx.fillRect(px, y, pw, 1);
      if (game.selectedCityId === city.id) {
        ctx.strokeStyle = '#D4A94A';
        ctx.lineWidth = 1;
        ctx.strokeRect(x - 0.5, y - 0.5, w + 1, H + 1);
      }
      if (name) {
        ctx.font = canvasFont(own ? 800 : 700, fs);
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.fillText(name, px + 8, y + H / 2 + 1.5);
        ctx.fillStyle = own ? '#FFF8E6' : '#EFE3C6';
        ctx.fillText(name, px + 8, y + H / 2 + 0.5);
      }
      if (gar) {
        // Garrison shield (Civ II): owner colour, dark casing, brass rim for ours.
        const sx = x + w - garW + 2;
        const sh = Math.round(H * 0.62);
        const sy = y + (H - sh) / 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + shW, sy);
        ctx.lineTo(sx + shW, sy + sh * 0.55);
        ctx.lineTo(sx + shW / 2, sy + sh);
        ctx.lineTo(sx, sy + sh * 0.55);
        ctx.closePath();
        ctx.fillStyle = civ.color;
        ctx.fill();
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#0B0908';
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.strokeStyle = own ? '#E8C56A' : 'rgba(11, 9, 8, 0.9)';
        ctx.stroke();
        // Fortify bar across the shield (reads as "dug in" at 10 px).
        ctx.fillStyle = light ? 'rgba(20, 16, 12, 0.85)' : 'rgba(255, 248, 230, 0.9)';
        ctx.fillRect(sx + 2, sy + sh * 0.3, shW - 4, Math.max(1, Math.round(sh * 0.14)));
        if (garTxt) {
          ctx.font = canvasFont(800, Math.max(9, fs - 3));
          ctx.textAlign = 'left';
          ctx.fillStyle = '#E8D8A8';
          ctx.fillText(garTxt, sx + shW + 3, y + H / 2 + 0.5);
        }
      }
    }
    if (bar) {
      // Production bar: copper on 70% black, one pixel under the plate.
      const cost = city.production ? game.prodCost(city.production) : 0;
      const pct = cost > 0 ? Math.max(0, Math.min(1, city.shields / cost)) : 0;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(x, y + H + 1, w, 3);
      ctx.fillStyle = city.production ? (isInDisorder(city) ? '#C2493A' : '#D68A45') : '#6E5238';
      ctx.fillRect(x, y + H + 1, Math.round(w * (city.production ? pct : 1)), 3);
    }
    if (!memory && (city.celebrating || isInDisorder(city))) {
      // Corner flag: gold star (celebrating) / red dot (disorder)
      ctx.fillStyle = '#0B0908';
      ctx.beginPath();
      ctx.arc(x + w, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = city.celebrating ? '#FFD84A' : '#E04A3A';
      ctx.beginPath();
      ctx.arc(x + w, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    void status;
    ctx.restore();
    return { x, y, w, h: H + bar, tx: x, ty: y };
  }

  /**
   * Hover (desktop) or long-press (touch, `cityStatsFor` / the inspect tile) stats card for
   * one city, under its banner: production (item art + turns) and growth (turns, or the
   * food deficit when starving). Foreign cities show nothing more than their banner.
   */
  private drawCityStats(game: Game, rects: Map<number, { x: number; y: number; w: number; h: number }>): void {
    const pid = game.config.playerCivId;
    let city: City | undefined;
    if (this.cityStatsFor != null) city = game.cities.find((c) => c.id === this.cityStatsFor);
    if (!city && this.inspectX >= 0) city = game.cities.find((c) => c.x === this.inspectX && c.y === this.inspectY);
    if (!city && this.hoverX >= 0) {
      city = game.cities.find((c) => c.x === this.hoverX && c.y === this.hoverY);
      if (!city && this.hoverSX >= 0) {
        for (const [id, r] of rects) {
          if (this.hoverSX >= r.x && this.hoverSX <= r.x + r.w && this.hoverSY >= r.y && this.hoverSY <= r.y + r.h) {
            city = game.cities.find((c) => c.id === id);
            break;
          }
        }
      }
    }
    if (!city || city.civId !== pid) return;
    const r = rects.get(city.id);
    if (!r) return;
    const status = this.cityStatus(game, city);
    const { ctx } = this;
    const fs = Math.max(11, this.bannerFont(game.zoom) - 1);
    const icon = fs + 2;
    const prodTxt = city.production ? (status.prodTurns == null ? '∞' : `${status.prodTurns}t`) : 'Idle';
    const growTxt =
      status.growTurns == null
        ? '–'
        : status.growTurns < 0
          ? `${status.foodNet ?? -1}`.replace('-', '−')
          : `${status.growTurns}t`;
    ctx.save();
    ctx.font = canvasFont(800, fs);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const cw = Math.ceil(10 + icon + 4 + ctx.measureText(prodTxt).width + 12 + icon + 4 + ctx.measureText(growTxt).width + 10);
    const ch = icon + 8;
    const x = this.snap(r.x + r.w / 2 - cw / 2);
    const y = this.snap(r.y + r.h + 3);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(x - 1, y - 1, cw + 2, ch + 2);
    ctx.fillStyle = 'rgba(21, 15, 10, 0.96)';
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = '#86631F';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    const ry = y + ch / 2;
    let tx = x + 8;
    const ut = city.production ? UNIT_TYPES.find((u) => u.id === city!.production) : undefined;
    if (ut) {
      const m = this.assets.unitMeta;
      const idx = unitFrameIndex(ut.id, m);
      const c = Math.round(m.frameW * 0.125);
      ctx.drawImage(tintedSheet(this.assets.units, m.teamKeys, CIVS[city.civId]?.color ?? '#888888'), (idx % m.cols) * m.frameW + c, ((idx / m.cols) | 0) * m.frameH + c * 1.5, m.frameW - 2 * c, m.frameH - 2 * c, tx - 2, ry - icon / 2 - 2, icon + 4, icon + 4);
    } else {
      const b = city.production ? BUILDINGS.find((x2) => x2.id === city!.production) : undefined;
      if (b?.wonder && this.assets.wonders) ctx.drawImage(this.assets.wonders, wonderSpriteX(b.id), 0, 32, 32, tx - 1, ry - icon / 2 - 1, icon + 2, icon + 2);
      else if (b && this.drawBuildingIcon(ctx, b.id, tx - 1, ry - icon / 2 - 1, icon + 2)) { /* drawn */ }
      else this.drawYieldIcon(ctx, 'shield', tx, ry - icon / 2, icon);
    }
    tx += icon + 4;
    ctx.fillStyle = city.production ? (isInDisorder(city) ? '#F1C1B6' : '#F4E8C8') : '#F4DCA8';
    ctx.fillText(prodTxt, tx, ry + 0.5);
    tx += ctx.measureText(prodTxt).width + 12;
    this.drawYieldIcon(ctx, 'food', tx, ry - icon / 2, icon);
    tx += icon + 4;
    ctx.fillStyle = status.growTurns != null && status.growTurns < 0 ? '#F1C1B6' : '#BFE2B4';
    ctx.fillText(growTxt, tx, ry + 0.5);
    ctx.restore();
  }

  /** "72%" win-odds badge over a hostile tile. */
  private drawOddsPreview(game: Game, cx: number, cy: number, zoom: number, th: number): void {
    const o = this.oddsPreview;
    if (!o) return;
    const { ctx } = this;
    const scr = this.tileToScreen(o.x, o.y, game.cameraX, game.cameraY, zoom, cx, cy);
    this.strokeIsoDiamond(ctx, scr.x, scr.y, TILE_W * zoom, th, '#0B0908', 4.5, 0.8);
    this.strokeIsoDiamond(ctx, scr.x, scr.y, TILE_W * zoom, th, '#FF6A4D', 2.5, 1);
    const pct = `${o.pct}%`;
    ctx.save();
    ctx.font = canvasFont(800, 15);
    const w1 = ctx.measureText(pct).width;
    ctx.font = canvasFont(700, 11);
    const w2 = ctx.measureText(o.label).width;
    const bw = Math.ceil(Math.max(w1, w2)) + 14;
    const bh = 34;
    const bx = Math.round(scr.x - bw / 2);
    const by = Math.round(scr.y - th / 2 - bh - 26 * zoom);
    ctx.fillStyle = 'rgba(20, 16, 12, 0.94)';
    ctx.fillRect(bx, by, bw, bh);
    const col = o.muted ? '#8A8178' : o.pct >= 70 ? '#5CC06A' : o.pct >= 40 ? '#E8C040' : '#E85A48';
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    ctx.font = canvasFont(800, 15);
    ctx.fillText(pct, scr.x, by + 12);
    ctx.fillStyle = '#E4D09E';
    ctx.font = canvasFont(700, 11);
    ctx.fillText(o.label, scr.x, by + 26);
    ctx.restore();
  }

  /** Expanding flash + fireball for combat deaths and nuclear blasts. */
  private drawBursts(game: Game, cx: number, cy: number, zoom: number): void {
    if (!this.bursts.length) return;
    const now = performance.now();
    this.bursts = this.bursts.filter((b) => now - b.born < (b.big ? 1600 : 700));
    const { ctx } = this;
    ctx.save();
    for (const b of this.bursts) {
      const life = b.big ? 1600 : 700;
      const t = (now - b.born) / life;
      // Timed to a combat beat: not yet.
      if (t < 0) continue;
      const scr = this.tileToScreen(b.x, b.y, game.cameraX, game.cameraY, zoom, cx, cy);
      const R = (b.big ? 90 : 26) * zoom * (0.3 + t);
      ctx.globalAlpha = Math.max(0, 1 - t);
      const grad = ctx.createRadialGradient(scr.x, scr.y - 6 * zoom, 0, scr.x, scr.y - 6 * zoom, R);
      grad.addColorStop(0, '#FFFBE0');
      grad.addColorStop(0.35, '#FFC43A');
      grad.addColorStop(0.7, '#E2521C');
      grad.addColorStop(1, 'rgba(60, 20, 10, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(scr.x, scr.y - 6 * zoom, R, 0, Math.PI * 2);
      ctx.fill();
      if (b.big) {
        // Mushroom stem and cap.
        ctx.fillStyle = 'rgba(120, 90, 70, 0.8)';
        ctx.fillRect(scr.x - 6 * zoom, scr.y - R * 1.2, 12 * zoom, R * 1.1);
        ctx.beginPath();
        ctx.ellipse(scr.x, scr.y - R * 1.25, R * 0.8, R * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Ambient water (tasks 30, calmed for phones): a slow shimmer and a slow foam breath.
   * - Shimmer: about a third of the visible ocean tiles own one glint at a fixed, hashed spot.
   *   Each glint fades in and out on its own phase of a 7 s cycle (sin³, so it rests dark most
   *   of the time) instead of jumping to new spots, which read as twinkling.
   * - Foam: the two dash sets along each shore crossfade over a 5.2 s breath, like a gentle
   *   lap, instead of flipping every 800 ms.
   * Alphas are quantised into a few buckets so the pass stays a handful of batched fills over
   * the visible ocean, drawn over (never into) the cached terrain chunks. Returns the number of
   * ocean tiles touched (0 = nothing to animate).
   */
  private drawAmbientWater(game: Game, order: { x: number; y: number }[], cx: number, cy: number, zoom: number, tw: number, th: number, w: number, h: number, now: number): number {
    const { ctx } = this;
    const map = game.map;
    const pid = game.config.playerCivId;
    const px = Math.max(1, zoom); // one art pixel
    const sp = Math.max(1.5, 2 * zoom); // glint: 2 art px
    const glints = [new Path2D(), new Path2D(), new Path2D()];
    const foamA = new Path2D();
    const foamB = new Path2D();
    const t0 = now / SHIMMER_PERIOD_MS;
    let n = 0;
    const halfW = tw / 2;
    const halfH = th / 2;
    for (const { x: vx, y } of order) {
      const s = this.vToScreen(vx, y, game.cameraX, game.cameraY, zoom, cx, cy);
      if (s.x < -halfW || s.x > w + halfW || s.y < -halfH || s.y > h + halfH) continue;
      const row = map.tiles[y];
      const t = row?.[map.wrap ? wrapX(map, vx) : vx];
      if (!t || t.terrain !== 'ocean' || !t.visible[pid]) continue;
      n++;
      const hv = tileVariant(t.x * 7, t.y * 13, 1024);
      if (hv < 340) {
        const phase = (hv * 0.6180339887) % 1;
        const wave = Math.sin((t0 + phase) * Math.PI * 2);
        const a = wave > 0 ? wave * wave * wave : 0;
        const bucket = a > 0.66 ? 2 : a > 0.33 ? 1 : a > 0.08 ? 0 : -1;
        if (bucket >= 0) {
          const u = ((hv & 31) / 31 - 0.5) * 0.6;
          const v = (((hv >> 5) & 15) / 15 - 0.5) * 0.6;
          const gx = Math.round(s.x + (u - v) * halfW);
          const gy = Math.round(s.y + (u + v) * halfH);
          glints[bucket]!.rect(gx, gy, sp, px);
          if (bucket === 2 && hv & 1) glints[bucket]!.rect(gx + sp, gy - px, px, px);
        }
      }
      // Foam: dashes along each edge that meets land; set A and set B trade places slowly.
      const m = this.coastMask(t, pid) & 15;
      if (!m) continue;
      // Edge vertex pairs: bit0 E (right→bottom), bit1 S (bottom→left), bit2 W (left→top), bit3 N (top→right).
      for (let e = 0; e < 4; e++) {
        if (!(m & (1 << e))) continue;
        const ed = FOAM_EDGES[e]!;
        for (const [set, ks] of [[foamA, FOAM_A], [foamB, FOAM_B]] as const) {
          for (const k of ks) {
            const ex = (ed[0] + (ed[2] - ed[0]) * k) * 0.82;
            const ey = (ed[1] + (ed[3] - ed[1]) * k) * 0.82;
            set.rect(Math.round(s.x + ex * halfW - px), Math.round(s.y + ey * halfH), 2 * px, px);
          }
        }
      }
    }
    if (!n) return 0;
    ctx.save();
    for (let i = 0; i < glints.length; i++) {
      ctx.fillStyle = `rgba(228, 246, 255, ${GLINT_ALPHA[i]})`;
      ctx.fill(glints[i]!);
    }
    const breath = 0.5 + 0.5 * Math.sin((now / FOAM_PERIOD_MS) * Math.PI * 2);
    ctx.fillStyle = `rgba(244, 250, 255, ${(0.2 + 0.36 * breath).toFixed(3)})`;
    ctx.fill(foamA);
    ctx.fillStyle = `rgba(244, 250, 255, ${(0.2 + 0.36 * (1 - breath)).toFixed(3)})`;
    ctx.fill(foamB);
    ctx.restore();
    return n;
  }

  /**
   * City smoke (task 31): tier-2+ cities (size 4+) send up one or two grey pixel puffs that
   * rise 10 px and fade over 2.5 s; industrial and modern cities burn darker.
   */
  private drawCitySmoke(game: Game, cx: number, cy: number, zoom: number, w: number, h: number, now: number): number {
    const { ctx } = this;
    const pid = game.config.playerCivId;
    let n = 0;
    ctx.save();
    for (const city of game.cities) {
      if (city.size < 4) continue;
      const tile = tileAt(game.map, city.x, city.y);
      if (!tile?.visible[pid]) continue;
      const s = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      if (s.x < -60 || s.x > w + 60 || s.y < -80 || s.y > h + 40) continue;
      n++;
      const owner = game.civs[city.civId];
      const style = owner ? cityStyleOf(game.config, owner) : 'classical';
      const dark = style === 'industrial' || style === 'modern';
      const rgb = dark ? '72, 70, 68' : '188, 186, 180';
      const r = this.cityRect(s.x, s.y, zoom);
      // Two puffs, 1.25 s apart: one or two are always in the air.
      const puffs = 2;
      for (let i = 0; i < puffs; i++) {
        const hv = tileVariant(city.id * 3 + i, city.x + city.y, 997);
        const age = ((now + hv * 7 + i * 1250) % 2500) / 2500;
        const x0 = r.x + r.w * (0.38 + (hv % 5) * 0.06);
        const y0 = r.y + r.h * 0.3;
        const size = Math.max(3, Math.round((3 + age * 3) * Math.max(0.8, zoom * 0.85)));
        const x = x0 + age * 3 * zoom;
        const y = y0 - age * 10 * zoom;
        ctx.fillStyle = `rgba(${rgb}, ${(0.72 * (1 - age * age)).toFixed(3)})`;
        ctx.fillRect(Math.round(x), Math.round(y), size, size);
        if (age < 0.6) ctx.fillRect(Math.round(x + size), Math.round(y + size * 0.5), Math.max(1, size >> 1), Math.max(1, size >> 1));
      }
    }
    ctx.restore();
    return n;
  }

  /** Beat effects on a live unit this frame (null when it is in no beat). */
  private beatFx(
    unit: Game['units'][number],
    zoom: number,
    now: number
  ): { dx: number; dy: number; sink: number; alpha: number; flash: number; hp: number | undefined } | null {
    for (const b of this.combatBeats) {
      const t = now - b.start;
      if (t < 0 || t > b.end) continue;
      const side = b.a.id === unit.id ? 'a' : b.d.id === unit.id ? 'd' : null;
      if (!side) continue;
      const bu = side === 'a' ? b.a : b.d;
      let dx = 0;
      let dy = 0;
      if (side === 'a' && b.lunge) {
        const advanced = unit.x === b.d.x && unit.y === b.d.y && !!b.advance;
        if (advanced || (unit.x === b.a.x && unit.y === b.a.y)) {
          const o = attackerOffset(b, t, advanced);
          dx = (o.x - o.y) * (TILE_W / 2) * zoom;
          dy = (o.x + o.y) * (TILE_H / 2) * zoom;
        }
      }
      const f = b.loser === side ? fadeAt(b, t) : { alpha: 1, sink: 0 };
      return { dx, dy, sink: f.sink, alpha: f.alpha, flash: flashAt(b, side, t), hp: hpAt(b, bu, t) };
    }
    return null;
  }

  /**
   * Units that died in a beat are gone from the game: draw them where they stood (the
   * attacker lunging, flashing on each hit, HP draining) until they fade and sink.
   */
  private drawCombatGhosts(game: Game, cx: number, cy: number, zoom: number, now: number): void {
    const { ctx, assets } = this;
    const pid = game.config.playerCivId;
    this.combatBeats = this.combatBeats.filter((b) => now - b.start <= b.end + 50);
    if (!this.combatBeats.length) return;
    const alive = new Set(game.units.map((u) => u.id));
    for (const b of this.combatBeats) {
      const t = now - b.start;
      if (t < 0) continue;
      for (const side of ['a', 'd'] as const) {
        const u: BeatUnit = side === 'a' ? b.a : b.d;
        if (!u.died || alive.has(u.id)) continue;
        const f = fadeAt(b, t);
        if (f.alpha <= 0) continue;
        const scr = this.tileToScreen(u.x, u.y, game.cameraX, game.cameraY, zoom, cx, cy);
        if (side === 'a' && b.lunge) {
          const o = attackerOffset(b, t, false);
          scr.x += (o.x - o.y) * (TILE_W / 2) * zoom;
          scr.y += (o.x + o.y) * (TILE_H / 2) * zoom;
        }
        scr.y += f.sink;
        const m = assets.unitMeta;
        const idx = unitFrameIndex(u.barbLeader ? 'barbarian_leader' : u.typeId, m);
        const col = idx % m.cols;
        const row = (idx / m.cols) | 0;
        const ur = this.unitRect(scr.x, scr.y, zoom);
        const civ = CIVS[u.civId];
        ctx.save();
        ctx.globalAlpha = f.alpha;
        if (civ) {
          ctx.save();
          ctx.globalAlpha *= 0.55;
          ctx.fillStyle = civ.color;
          ctx.beginPath();
          ctx.ellipse(scr.x, scr.y + 4 * zoom, 10 * zoom, 4.5 * zoom, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.drawImage(tintedSheet(assets.units, m.teamKeys, civ?.color ?? '#888888'), col * m.frameW, row * m.frameH, m.frameW, m.frameH, ur.x, ur.y, ur.w, ur.h);
        const fl = flashAt(b, side, t);
        if (fl > 0) {
          ctx.globalAlpha = f.alpha * fl;
          ctx.drawImage(whiteSheet(assets.units), col * m.frameW, row * m.frameH, m.frameW, m.frameH, ur.x, ur.y, ur.w, ur.h);
          ctx.globalAlpha = f.alpha;
        }
        const ghost = { ...u, hp: u.hpAfter, fortified: false, orders: 'none', cargo: [], embarkedOn: null } as unknown as Game['units'][number];
        this.drawUnitOverlay(ctx, game, ghost, scr, zoom, pid, hpAt(b, u, t));
        ctx.restore();
      }
    }
  }

  /** Damage numbers of a beat ("−3"), rising from each unit that was hurt. */
  private drawBeatNumbers(game: Game, cx: number, cy: number, zoom: number): void {
    const now = performance.now();
    const { ctx } = this;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = canvasFont(800, Math.round(Math.max(12, Math.min(16, 13 * zoom))));
    for (const b of this.combatBeats) {
      const fl = b.floaters;
      if (!fl) continue;
      const k = (now - b.start - fl.start) / fl.dur;
      if (k < 0 || k > 1) continue;
      for (const u of [b.a, b.d]) {
        if (!u.dmg) continue;
        const scr = this.tileToScreen(u.x, u.y, game.cameraX, game.cameraY, zoom, cx, cy);
        const x = scr.x + (u === b.a ? -10 : 10) * zoom;
        const y = scr.y - 30 * zoom - (1 - Math.pow(1 - k, 2)) * fl.rise;
        ctx.globalAlpha = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
        const txt = `−${u.dmg}`;
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(11, 9, 8, 0.9)';
        ctx.strokeText(txt, x, y);
        ctx.fillStyle = '#F1C1B6';
        ctx.fillText(txt, x, y);
      }
    }
    ctx.restore();
  }

  /**
   * True when a frame is due for renderer-owned animation (combat beats every frame;
   * ambient life on its own low-rate timer). The app's frame pump asks this so the map
   * keeps sleeping when nothing moves.
   */
  wantsFrame(now: number, sinceLast: number): boolean {
    if (this.combatBeats.length) return sinceLast > 15;
    // Ambient life: ~5-6 fps is plenty for a 7 s shimmer, a 5 s foam breath and slow smoke.
    if (this.ambientCount > 0 && sinceLast > 170 && !mapReducedMotion(now)) return true;
    return false;
  }

  /** Rising, fading combat results. */
  private drawFloaters(game: Game, cx: number, cy: number, zoom: number, th: number): void {
    this.drawBursts(game, cx, cy, zoom);
    if (this.combatBeats.length) this.drawBeatNumbers(game, cx, cy, zoom);
    if (!this.floaters.length) return;
    const now = performance.now();
    const LIFE = 2200;
    this.floaters = this.floaters.filter((f) => now - f.born < LIFE);
    const { ctx } = this;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.floaters) {
      const age = (now - f.born) / LIFE;
      // Timed to a combat beat: not yet.
      if (age < 0) continue;
      const scr = this.tileToScreen(f.x, f.y, game.cameraX, game.cameraY, zoom, cx, cy);
      const y = scr.y - th - 18 * zoom - age * 34;
      ctx.globalAlpha = age < 0.7 ? 1 : Math.max(0, 1 - (age - 0.7) / 0.3);
      ctx.font = canvasFont(800, 15);
      const w1 = ctx.measureText(f.text).width;
      ctx.font = canvasFont(700, 11);
      const w2 = f.sub ? ctx.measureText(f.sub).width : 0;
      const bw = Math.max(w1, w2) + 14;
      const bh = f.sub ? 34 : 22;
      ctx.fillStyle = 'rgba(20, 16, 12, 0.9)';
      ctx.fillRect(scr.x - bw / 2, y - bh / 2, bw, bh);
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(scr.x - bw / 2 + 0.5, y - bh / 2 + 0.5, bw - 1, bh - 1);
      ctx.font = canvasFont(800, 15);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, scr.x, f.sub ? y - 7 : y + 1);
      if (f.sub) {
        ctx.font = canvasFont(700, 11);
        ctx.fillStyle = '#E4D09E';
        ctx.fillText(f.sub, scr.x, y + 9);
      }
    }
    ctx.restore();
  }

  /**
   * City screen work grid: the 21 radius tiles in real isometric art (terrain, rivers,
   * specials, improvements) plus state overlays — cased brass outline + warm tint on
   * worked tiles, hatch + lock on tiles another city works, a dim wash on tiles that
   * can't be worked. Yield pips are HTML on top (app.ts), so nothing here covers terrain.
   * `tw` is the on-screen tile width in CSS px (height = tw/2); the canvas is 4·tw × (4·th + 6).
   * Callers pick `tw` so `tw · devicePixelRatio` is a multiple of 64: whole device pixels per art pixel.
   */
  renderCityRadius(
    canvas: HTMLCanvasElement,
    game: Game,
    city: City,
    tw: number,
    cells: { dx: number; dy: number; state: 'center' | 'worked' | 'free' | 'locked' | 'blocked' | 'fog' }[]
  ): void {
    const th = tw / 2;
    const W = tw * 4;
    const H = th * 4 + 6;
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    const zoom = tw / TILE_W;
    const pid = game.config.playerCivId;
    this.mapRef = game.map;
    this.riverFrame++;
    const order = [...cells].sort((a, b) => a.dx + a.dy - (b.dx + b.dy));
    const at = (dx: number, dy: number) => ({ x: (dx - dy) * (tw / 2) + W / 2, y: (dx + dy) * (th / 2) + th * 2 });
    // 1. Terrain — the land comes first and stays readable.
    for (const c of order) {
      const p = at(c.dx, c.dy);
      const tile = tileAt(game.map, city.x + c.dx, city.y + c.dy);
      if (!tile) continue;
      if (c.state === 'fog' || !tile.explored[pid]) {
        ctx.drawImage(this.assets.unexplored, p.x - tw / 2, p.y - th / 2, tw, th);
        continue;
      }
      this.drawTileArt(ctx, tile, p.x, p.y, tw, th, zoom, pid);
    }
    // 2. State washes (under the outlines so outlines stay crisp).
    for (const c of order) {
      const p = at(c.dx, c.dy);
      if (c.state === 'fog') {
        this.fillIsoDiamond(ctx, p.x, p.y, tw, th, 'rgba(6, 8, 14, 0.35)');
      } else if (c.state === 'blocked') {
        this.fillIsoDiamond(ctx, p.x, p.y, tw, th, 'rgba(8, 10, 18, 0.58)');
      } else if (c.state === 'locked') {
        this.fillIsoDiamond(ctx, p.x, p.y, tw, th, 'rgba(58, 60, 70, 0.5)');
        ctx.save();
        this.strokeIsoDiamondPath(ctx, p.x, p.y, tw, th);
        ctx.clip();
        ctx.strokeStyle = 'rgba(18, 18, 24, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let o = -th; o <= tw; o += 7) {
          ctx.moveTo(p.x - tw / 2 + o, p.y + th / 2);
          ctx.lineTo(p.x - tw / 2 + o + th, p.y - th / 2);
        }
        ctx.stroke();
        ctx.restore();
        this.drawLock(ctx, p.x, p.y);
      } else if (c.state === 'worked' || c.state === 'center') {
        this.fillIsoDiamond(ctx, p.x, p.y, tw, th, 'rgba(255, 214, 110, 0.16)');
      }
    }
    // 3. Worked outlines: dark casing + bright brass line + soft glow — visible on any terrain.
    for (const c of order) {
      if (c.state !== 'worked' && c.state !== 'center') continue;
      const p = at(c.dx, c.dy);
      const iw = tw - 7;
      const ih = th - 3.5;
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(20, 12, 4, 0.9)';
      ctx.lineWidth = 4.5;
      this.strokeIsoDiamondPath(ctx, p.x, p.y, iw, ih);
      ctx.stroke();
      ctx.shadowColor = 'rgba(255, 214, 96, 0.9)';
      ctx.shadowBlur = 6;
      ctx.strokeStyle = '#FFE07A';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
    // 4. Citizen marker on each worked tile: a brass token with a person, at the top corner.
    for (const c of order) {
      if (c.state !== 'worked') continue;
      const p = at(c.dx, c.dy);
      this.drawCitizenToken(ctx, p.x, p.y - th / 2 + 8.5);
    }
    // 5. City sprite on the centre tile.
    const pc = at(0, 0);
    this.drawCitySprite(ctx, city, pc.x, pc.y, zoom, game);
  }

  /** Worked-tile citizen token: dark-cased brass disc with a head-and-shoulders figure. */
  private drawCitizenToken(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#1A1206';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFE07A';
    ctx.fill();
    ctx.fillStyle = '#3A2608';
    ctx.beginPath();
    ctx.arc(x, y - 1.6, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y + 3.2, 3.4, 2.4, 0, Math.PI, 0);
    ctx.fill();
    ctx.restore();
  }

  /** Small padlock (tile worked by another city). */
  private drawLock(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    const bx = Math.round(x - 6);
    const by = Math.round(y - 3);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#14120E';
    ctx.beginPath();
    ctx.arc(x, by, 4, Math.PI, 0);
    ctx.stroke();
    ctx.strokeStyle = '#D8D2C0';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#14120E';
    ctx.fillRect(bx - 1, by - 1, 14, 11);
    ctx.fillStyle = '#C9C2AE';
    ctx.fillRect(bx, by, 12, 9);
    ctx.fillStyle = '#14120E';
    ctx.fillRect(Math.round(x) - 1, by + 3, 2, 3);
    ctx.restore();
  }

  /** Map a point on the city-radius canvas (CSS px) to a radius offset, or null. */
  static cityRadiusOffsetAt(px: number, py: number, tw: number): { dx: number; dy: number } | null {
    const th = tw / 2;
    const W = tw * 4;
    const rx = (px - W / 2) / (tw / 2);
    const ry = (py - th * 2) / (th / 2);
    const dx = Math.round((rx + ry) / 2);
    const dy = Math.round((ry - rx) / 2);
    if (!(dx === 0 && dy === 0) && !isWorkableOffset(dx, dy)) return null;
    return { dx, dy };
  }

  /** Small original tribal-village glyph: two hide tents + a fire, drawn procedurally. */
  private drawHut(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number): void {
    const s = zoom;
    const tent = (tx: number, ty: number, w: number, h: number, hide: string, shade: string) => {
      ctx.fillStyle = hide;
      ctx.beginPath();
      ctx.moveTo(tx, ty - h);
      ctx.lineTo(tx + w / 2, ty);
      ctx.lineTo(tx - w / 2, ty);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(tx, ty - h);
      ctx.lineTo(tx + w / 2, ty);
      ctx.lineTo(tx, ty);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#14100C';
      ctx.lineWidth = Math.max(1, s);
      ctx.beginPath();
      ctx.moveTo(tx, ty - h);
      ctx.lineTo(tx + w / 2, ty);
      ctx.lineTo(tx - w / 2, ty);
      ctx.closePath();
      ctx.stroke();
      // door + poles
      ctx.fillStyle = '#14100C';
      ctx.fillRect(tx - 1.5 * s, ty - h * 0.4, 3 * s, h * 0.4);
      ctx.beginPath();
      ctx.moveTo(tx - 2 * s, ty - h - 3 * s);
      ctx.lineTo(tx + 1 * s, ty - h + 1 * s);
      ctx.moveTo(tx + 2 * s, ty - h - 3 * s);
      ctx.lineTo(tx - 1 * s, ty - h + 1 * s);
      ctx.stroke();
    };
    ctx.save();
    ctx.fillStyle = 'rgba(20, 16, 12, 0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2 * s, 16 * s, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    tent(x - 7 * s, y + 1 * s, 14 * s, 14 * s, '#C8A45A', '#8A7658');
    tent(x + 7 * s, y + 3 * s, 12 * s, 11 * s, '#E4D09E', '#B49440');
    // campfire
    ctx.fillStyle = '#AC2A2A';
    ctx.fillRect(x - 1 * s, y + 5 * s, 3 * s, 2 * s);
    ctx.fillStyle = '#DAB02A';
    ctx.fillRect(x - 0.5 * s, y + 3.5 * s, 2 * s, 2 * s);
    ctx.restore();
  }

  /** Draw a tile's special-resource icon (left of centre so unit sprites stay readable). */
  private drawSpecial(ctx: CanvasRenderingContext2D, tile: Tile, sx: number, sy: number, zoom: number, fogged = false): void {
    const sp = activeSpecial(tile);
    const shieldIdx = this.assets.specialMeta?.icons.indexOf('grass_shield') ?? -1;
    if (!sp && grassShieldAt(tile) && shieldIdx >= 0 && this.assets.specials) {
      const img = fogged ? fogCopy(this.assets.specials) : this.assets.specials;
      const s = this.assets.specialMeta!.size;
      const d = s * zoom;
      ctx.drawImage(img, shieldIdx * s, 0, s, s, sx - 17 * zoom - d / 2, sy - 1 * zoom - d / 2, d, d);
      return;
    }
    if (!sp && grassShieldAt(tile)) {
      // Civ II shield grassland: a small heraldic shield (procedural until it has art).
      const k = zoom;
      const x0 = sx - 17 * k;
      const y0 = sy - 1 * k;
      ctx.save();
      ctx.globalAlpha = fogged ? 0.55 : 0.9;
      ctx.beginPath();
      ctx.moveTo(x0 - 3.5 * k, y0 - 4 * k);
      ctx.lineTo(x0 + 3.5 * k, y0 - 4 * k);
      ctx.lineTo(x0 + 3.5 * k, y0 + 0.5 * k);
      ctx.quadraticCurveTo(x0 + 3.2 * k, y0 + 3.2 * k, x0, y0 + 4.5 * k);
      ctx.quadraticCurveTo(x0 - 3.2 * k, y0 + 3.2 * k, x0 - 3.5 * k, y0 + 0.5 * k);
      ctx.closePath();
      ctx.fillStyle = '#8a6a3a';
      ctx.fill();
      ctx.lineWidth = Math.max(1, k);
      ctx.strokeStyle = '#2a1c0c';
      ctx.stroke();
      ctx.fillStyle = '#d8b860';
      ctx.fillRect(x0 - 0.6 * k, y0 - 3 * k, 1.2 * k, 6 * k);
      ctx.restore();
      return;
    }
    const img = this.assets.specials && fogged ? fogCopy(this.assets.specials) : this.assets.specials;
    const meta = this.assets.specialMeta;
    if (!sp || !img || !meta) return;
    const idx = meta.icons.indexOf(sp.id);
    if (idx < 0) return;
    const s = meta.size;
    // 1 icon pixel = 1 CSS px at zoom 1 (crisp 2× on DPR-2 screens)
    const d = s * zoom;
    ctx.drawImage(img, idx * s, 0, s, s, sx - 17 * zoom - d / 2, sy - 1 * zoom - d / 2, d, d);
  }

  private strokeIsoDiamondPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    tw: number,
    th: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x, y - th / 2);
    ctx.lineTo(x + tw / 2, y);
    ctx.lineTo(x, y + th / 2);
    ctx.lineTo(x - tw / 2, y);
    ctx.closePath();
  }

  private strokeIsoDiamond(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    tw: number,
    th: number,
    color: string,
    lineWidth: number,
    alpha = 1
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    this.strokeIsoDiamondPath(ctx, x, y, tw, th);
    ctx.stroke();
    ctx.restore();
  }

  private fillIsoDiamond(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    tw: number,
    th: number,
    color: string
  ): void {
    ctx.fillStyle = color;
    this.strokeIsoDiamondPath(ctx, x, y, tw, th);
    ctx.fill();
  }

  private drawMoveHints(
    game: Game,
    cx: number,
    cy: number,
    zoom: number,
    tw: number,
    th: number
  ): void {
    const unit = game.selectedUnit();
    if (!unit || unit.civId !== game.config.playerCivId || unit.movesLeft <= 0) return;
    const hints = game.moveAttackHints(unit);
    const { ctx } = this;
    // Move: faint wash + a light dot with a dark ring at the tile centre.
    // Attack: red wash + cased red outline + an × mark. Shape differs, not just colour.
    const r = Math.max(2.5, 3.2 * zoom);
    for (const t of hints.move) {
      const scr = this.tileToScreen(t.x, t.y, game.cameraX, game.cameraY, zoom, cx, cy);
      this.fillIsoDiamond(ctx, scr.x, scr.y, tw * 0.9, th * 0.9, 'rgba(244, 234, 208, 0.13)');
      ctx.beginPath();
      ctx.arc(scr.x, scr.y, r + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(11, 9, 8, 0.8)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(scr.x, scr.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#F4EAD0';
      ctx.fill();
    }
    for (const t of hints.attack) {
      const scr = this.tileToScreen(t.x, t.y, game.cameraX, game.cameraY, zoom, cx, cy);
      this.fillIsoDiamond(ctx, scr.x, scr.y, tw, th, 'rgba(224, 64, 46, 0.3)');
      this.strokeIsoDiamond(ctx, scr.x, scr.y, tw * 0.9, th * 0.9, '#0B0908', 4, 0.8);
      this.strokeIsoDiamond(ctx, scr.x, scr.y, tw * 0.9, th * 0.9, '#FF6A4D', 2, 1);
      const a = Math.max(4, 5 * zoom);
      ctx.save();
      ctx.lineCap = 'round';
      for (const [col, lw] of [['#0B0908', Math.max(3.5, 4 * zoom)], ['#FF6A4D', Math.max(1.8, 2 * zoom)]] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(scr.x - a, scr.y - a * 0.5 - th * 0.3);
        ctx.lineTo(scr.x + a, scr.y + a * 0.5 - th * 0.3);
        ctx.moveTo(scr.x + a, scr.y - a * 0.5 - th * 0.3);
        ctx.lineTo(scr.x - a, scr.y + a * 0.5 - th * 0.3);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /**
   * Tile under a screen point by iso math (a city name plate counts as its city; badges
   * never steal taps).
   * Fallback: when that tile is empty, a unit sprite drawn over the point (sprites
   * stand taller than their tile) picks the unit's tile instead.
   */
  pickTile(sx: number, sy: number, game: Game): { x: number; y: number; unitId?: number; label?: boolean } {
    const cx = this.viewW / 2;
    const cy = this.viewH / 2 + 20;
    const t = this.screenToTile(sx, sy, game.cameraX, game.cameraY, game.zoom, cx, cy);
    // PLAY86: a city's name plate is drawn over the tiles below the city (and above their
    // units): a click on the plate is a click on the city.
    for (const [cityId, r] of this.cityPlateRects) {
      if (sx < r.x || sx > r.x + r.w || sy < r.y || sy > r.y + r.h) continue;
      const city = game.cities.find((c) => c.id === cityId);
      if (city) return { x: city.x, y: city.y, label: true };
    }
    const inMap = t.x >= 0 && t.y >= 0 && t.x < game.map.width && t.y < game.map.height;
    const occupied = inMap && (game.unitsAt(t.x, t.y).length > 0 || !!game.cityAt(t.x, t.y));
    if (occupied) return t;
    const saved = this.cityPlateRects;
    this.cityPlateRects = new Map();
    try {
      const h = this.hitTestUnits(sx, sy, game);
      if (h) return h;
    } finally {
      this.cityPlateRects = saved;
    }
    return t;
  }

  /** Unit sprite under the point (fan-out aware), or null. */
  hitTestUnits(sx: number, sy: number, game: Game): { x: number; y: number; unitId: number } | null {
    const r = this.hitTest(sx, sy, game, true);
    return r.kind === 'unit' && r.unitId !== undefined ? { x: r.x, y: r.y, unitId: r.unitId } : null;
  }

  /**
   * Screen-space hit test. Name tags and city sprites beat unit/combat targets.
   */
  hitTest(
    sx: number,
    sy: number,
    game: Game,
    unitsOnly = false
  ): {
    kind: 'city-label' | 'city-sprite' | 'unit' | 'tile';
    x: number;
    y: number;
    cityId?: number;
    unitId?: number;
  } {
    const w = this.viewW;
    const h = this.viewH;
    const cx = w / 2;
    const cy = h / 2 + 20;
    const zoom = game.zoom;
    const pid = game.config.playerCivId;

    // 1) City name plates (topmost) — rects from the last render
    if (!unitsOnly) for (const [cityId, r] of this.cityPlateRects) {
      if (sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h) {
        const city = game.cities.find((c) => c.id === cityId);
        if (city) return { kind: 'city-label', x: city.x, y: city.y, cityId: city.id };
      }
    }
    for (const city of game.cities) {
      if (this.cityPlateRects.size || unitsOnly) break;
      const tile = game.map.tiles[city.y]![city.x]!;
      if (!tile.explored[pid]) continue;
      if (!(tile.visible[pid] || city.civId === pid)) continue;
      const scr = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      this.ctx.font = canvasFont(800, Math.max(10, 11 * zoom));
      const label = formatCitySizeLabel(city.name, city.size);
      const twm = this.ctx.measureText(label).width;
      const left = scr.x - twm / 2 - 4;
      const top = scr.y + 6;
      if (sx >= left && sx <= left + twm + 8 && sy >= top && sy <= top + 15) {
        return { kind: 'city-label', x: city.x, y: city.y, cityId: city.id };
      }
    }

    // 2) Unit sprites (fan-out)
    const byTile = new Map<string, typeof game.units>();
    const cityTiles = this.cityTileSet(game);
    for (const unit of game.units) {
      if (unit.embarkedOn !== null) continue;
      // Garrisoned (fortified in a city) units are a banner badge, not a sprite.
      if (this.inGarrison(game, unit, cityTiles)) continue;
      const tile = tileAt(game.map, unit.x, unit.y);
      if (!tile) continue;
      if (!tile.visible[pid] && unit.civId !== pid) continue;
      if (!tile.explored[pid]) continue;
      const k = `${unit.x},${unit.y}`;
      const list = byTile.get(k) ?? [];
      list.push(unit);
      byTile.set(k, list);
    }
    // Reverse iterate stacks for topmost fan member
    for (const [, stack] of [...byTile.entries()].reverse()) for (const off of this.copies) {
      stack.sort((a, b) => a.id - b.id);
      const n = stack.length;
      const base = stack[0]!;
      const scr0 = this.tileToScreen(base.x, base.y, game.cameraX, game.cameraY, zoom, cx, cy);
      scr0.x += off.x;
      scr0.y += off.y;
      for (let i = n - 1; i >= 0; i--) {
        const unit = stack[i]!;
        const fan = n <= 1 ? 0 : (i - (n - 1) / 2) * (6.5 * zoom);
        const scr = { x: scr0.x + fan, y: scr0.y - Math.abs(fan) * 0.15 };
        // hit box = the sprite's opaque core (frame is padded; units stand in its lower 3/4)
        const r = this.unitRect(scr.x, scr.y, zoom);
        const left = r.x + r.w * 0.2;
        const dw = r.w * 0.6;
        const top = r.y + r.h * 0.28;
        const dh = r.h * 0.72;
        if (sx >= left && sx <= left + dw && sy >= top && sy <= top + dh) {
          return { kind: 'unit', x: unit.x, y: unit.y, unitId: unit.id };
        }
      }
    }

    // 3) City sprites
    if (!unitsOnly) for (const city of game.cities) for (const off of this.copies) {
      const tile = game.map.tiles[city.y]![city.x]!;
      if (!tile.explored[pid]) continue;
      const scr = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      scr.x += off.x;
      scr.y += off.y;
      const r = this.cityRect(scr.x, scr.y, zoom);
      const left = r.x + r.w * 0.1;
      const dw = r.w * 0.8;
      const top = r.y + r.h * 0.3;
      const dh = r.h * 0.7;
      if (sx >= left && sx <= left + dw && sy >= top && sy <= top + dh) {
        return { kind: 'city-sprite', x: city.x, y: city.y, cityId: city.id };
      }
    }

    // 4) Tile
    const tile = this.screenToTile(sx, sy, game.cameraX, game.cameraY, zoom, cx, cy);
    return { kind: 'tile', x: tile.x, y: tile.y };
  }

  /** MINIMAP-WRAP-SEAM: columns the live minimap is rotated by (round worlds; 0 when flat). */
  minimapOffsetX = 0;
  private minimapMap: unknown = null;

  /** The screen's four corners in minimap px (unrotated). */
  private minimapViewQuad(game: Game, tw: number, th: number): [number, number][] {
    const z = game.zoom;
    const cxs = this.viewW / 2;
    const cys = this.viewH / 2 + 20;
    const corner = (sx: number, sy: number): [number, number] => {
      const X = (sx - cxs) / ((TILE_W / 2) * z);
      const Y = (sy - cys) / ((TILE_H / 2) * z);
      // Tile (x, y) fills [x, x+1) on the minimap, so its centre sits at +0.5.
      return [(game.cameraX + (X + Y) / 2 + 0.5) * tw, (game.cameraY + (Y - X) / 2 + 0.5) * th];
    };
    return [corner(0, 0), corner(this.viewW, 0), corner(this.viewW, this.viewH), corner(0, this.viewH)];
  }

  /**
   * Horizontal extent of the view outline after rotating by `offPx`, choosing the copy
   * (±canvas width) whose centre lies on the canvas.
   */
  private minimapSpan(xs: number[], offPx: number, w: number): { lo: number; hi: number; shift: number } {
    const lo0 = Math.min(...xs) - offPx;
    const hi0 = Math.max(...xs) - offPx;
    const mid = (lo0 + hi0) / 2;
    const k = this.mapRef?.wrap ? Math.floor(mid / w) : 0;
    const shift = -offPx - k * w;
    return { lo: lo0 - k * w, hi: hi0 - k * w, shift };
  }

  /** Minimap x (0..1 of its width) → tile column, undoing the rotation. */
  minimapColumn(frac: number, width: number): number {
    return frac * width + this.minimapOffsetX;
  }

  /** Draws the minimap; returns the wrap rotation (tile columns) it was drawn with, so a save
   * thumbnail can place its city markers in the same rotated columns. */
  renderMinimap(
    game: Game,
    canvas: HTMLCanvasElement,
    opts: { thumb?: boolean } = {}
  ): number {
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width;
    const h = canvas.height;
    // Backing-store px per CSS px (the live minimap is scaled by devicePixelRatio; thumbs are 1).
    const k = canvas.clientWidth > 0 ? canvas.width / canvas.clientWidth : 1;
    ctx.fillStyle = MAP_VOID;
    ctx.fillRect(0, 0, w, h);
    const tw = w / game.map.width;
    const th = h / game.map.height;
    const pid = game.config.playerCivId;
    this.mapRef = game.map;
    this.riverFrame++;
    const owner = this.tileOwners(game);
    const W = game.map.width;
    // MINIMAP-WRAP-SEAM: on round worlds the minimap is drawn rotated so the camera (live) or
    // the capital (save thumbnails) sits near the middle; the view outline then rarely meets
    // the seam and is always drawn once (two copies at ±width crossed into an X), and the
    // player's land is not split across both edges.
    const quad = opts.thumb ? null : this.minimapViewQuad(game, tw, th);
    let off = 0;
    if (game.map.wrap) {
      const centreOn = (x: number) => (((Math.round(x + 0.5 - W / 2) % W) + W) % W);
      if (opts.thumb) {
        const cap = game.cities.find((c) => c.civId === pid && c.buildings.includes('palace')) ?? game.cities.find((c) => c.civId === pid);
        off = centreOn(cap ? cap.x : game.cameraX);
      } else {
        if (this.minimapMap !== game.map) {
          this.minimapMap = game.map;
          this.minimapOffsetX = centreOn(game.cameraX);
        }
        const xs = quad!.map((q) => q[0]);
        const span = this.minimapSpan(xs, this.minimapOffsetX * tw, w);
        // Recentre only when the outline would cross an edge: small pans keep the picture still.
        if (span.lo < 0 || span.hi > w) this.minimapOffsetX = centreOn(game.cameraX);
        off = this.minimapOffsetX;
      }
    } else if (!opts.thumb) this.minimapOffsetX = 0;
    /** Tile column → minimap column after the rotation. */
    const mx = (x: number) => (((x - off) % W) + W) % W;
    // Visible = full colour; remembered (fog) = same hue at ~50% brightness; unexplored =
    // the black void. Owned land/sea carries a light civ-colour wash (territory).
    for (let y = 0; y < game.map.height; y++) {
      for (let x = 0; x < game.map.width; x++) {
        const t = game.map.tiles[y]![x]!;
        if (!t.explored[pid]) continue;
        let rgb: [number, number, number];
        // Same palette as the map tiles (averaged per terrain by the art generator).
        const mm = this.assets.terrainMeta?.minimap;
        if (t.terrain === 'ocean') rgb = this.coastMask(t, pid) ? (mm?.shallow ?? MINI_SHALLOW) : (mm?.ocean ?? MINI_OCEAN);
        else {
          const k = t.terrain === 'river' ? 'grassland' : t.terrain;
          rgb = mm?.[k] ?? MINI_TERRAIN[k] ?? [90, 90, 90];
        }
        if (t.river && t.terrain !== 'ocean') rgb = mix(rgb, [58, 122, 176], 0.35);
        const o = owner[y * W + x]!;
        const civ = o >= 0 ? CIVS[o] : undefined;
        if (civ) rgb = mix(rgb, hexRgb(civ.color), 0.28);
        if (!t.visible[pid]) rgb = [rgb[0] * 0.5, rgb[1] * 0.5, rgb[2] * 0.55];
        ctx.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`;
        ctx.fillRect(mx(x) * tw, y * th, tw + 1, th + 1);
      }
    }
    for (const c of game.cities) {
      if (!game.map.tiles[c.y]![c.x]!.explored[pid]) continue;
      const pad = Math.max(k, Math.min(tw, th) * 0.35);
      const cx0 = mx(c.x) * tw;
      ctx.fillStyle = '#0B0908';
      ctx.fillRect(cx0 - pad - 1, c.y * th - pad - 1, tw + pad * 2 + 2, th + pad * 2 + 2);
      ctx.fillStyle = CIVS[c.civId]!.color;
      ctx.fillRect(cx0 - pad, c.y * th - pad, tw + pad * 2, th + pad * 2);
      if (c.civId === pid) {
        ctx.strokeStyle = '#FFE8A0';
        ctx.lineWidth = k;
        ctx.strokeRect(cx0 - pad - 0.5, c.y * th - pad - 0.5, tw + pad * 2 + 1, th + pad * 2 + 1);
      }
    }
    // Player units — always mark so a near-empty fogged minimap still shows "you are here"
    const unitSeen = new Set<string>();
    for (const u of game.units) {
      if (u.civId !== pid) continue;
      const key = `${u.x},${u.y}`;
      if (unitSeen.has(key)) continue;
      unitSeen.add(key);
      const ux = mx(u.x) * tw + tw / 2;
      const uy = u.y * th + th / 2;
      const rad = Math.max(2.5 * k, Math.min(tw, th) * 0.55);
      ctx.beginPath();
      ctx.arc(ux, uy, rad + 1.2 * k, 0, Math.PI * 2);
      ctx.fillStyle = '#0B0908';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ux, uy, rad, 0, Math.PI * 2);
      ctx.fillStyle = CIVS[pid]?.color ?? '#4a90d9';
      ctx.fill();
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 1.25 * k;
      ctx.stroke();
    }
    // Save thumbnails (saves2.ts) stop here: no camera rect, and the live rects stay intact.
    if (opts.thumb) return off;
    // Viewport outline: the screen's true footprint (a skewed quad: the map is a diamond
    // projection). Drawn once, shifted into the rotated picture and clipped to the minimap,
    // so it can run off an edge but never doubles back on itself.
    const shift = this.minimapSpan(quad!.map((q) => q[0]), off * tw, w).shift;
    const pts = quad!.map(([qx, qy]) => [qx + shift, qy] as [number, number]);
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    const bx = Math.min(...xs);
    const by = Math.min(...ys);
    this.lastMinimapRects = [{ x: bx, y: by, w: Math.max(...xs) - bx, h: Math.max(...ys) - by }];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([qx, qy], i) => (i ? ctx.lineTo(qx, qy) : ctx.moveTo(qx, qy)));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.lineWidth = 3 * k;
    ctx.stroke();
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 1.5 * k;
    ctx.stroke();
    ctx.restore();
    return off;
  }
}

/**
 * Civ colour lifted just enough to read as a line on the dark border casing / plates
 * (dark civs such as the Americans or Germans); bright civ colours pass through unchanged.
 */
const readableCache = new Map<string, string>();
export function readableOnDark(hex: string, minLum = 0.2): string {
  const key = `${hex}|${minLum}`;
  const hit = readableCache.get(key);
  if (hit) return hit;
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  let out = hex;
  if (m) {
    let rgb = [m[1], m[2], m[3]].map((v) => parseInt(v!, 16));
    for (let i = 0; i < 12 && luminance(toHex(rgb)) < minLum; i++) rgb = rgb.map((c) => c + (255 - c) * 0.12);
    out = toHex(rgb);
  }
  readableCache.set(key, out);
  return out;
}
function toHex(rgb: number[]): string {
  return '#' + rgb.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('');
}

const MINI_OCEAN: [number, number, number] = [30, 74, 124];
const MINI_SHALLOW: [number, number, number] = [52, 118, 150];
const MINI_TERRAIN: Record<string, [number, number, number]> = {
  grassland: [70, 146, 58],
  plains: [168, 148, 70],
  forest: [34, 96, 44],
  hills: [128, 112, 66],
  mountains: [120, 116, 128],
  desert: [214, 180, 104],
  swamp: [62, 96, 70],
  tundra: [150, 142, 112],
  glacier: [232, 236, 242],
  jungle: [44, 124, 48],
};
function hexRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)] : [128, 128, 128];
}
function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Relative luminance (0..1) of a #rrggbb colour. */
function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return 0.5;
  const c = [m[1], m[2], m[3]].map((v) => {
    const n = parseInt(v!, 16) / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
