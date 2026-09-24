import type { Game } from '../game/game';
import { CIVS, UNIT_TYPES, BUILDINGS, activeSpecial, type Tile, type City } from '../game/types';
import { wonderSpriteX } from '../game/wonders';
import type { AssetPack } from './assets';
import { unitFrameIndex, tintedSheet, cityFrame } from './assets';
import { tileHasHut } from '../game/huts';
import { isWorkableOffset, calcCityYield, foodNeeded, isInDisorder, canGrow, tileBaseYield, workedTiles } from '../game/economy';

export const TILE_W = 64;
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
  oddsPreview: { x: number; y: number; pct: number; label: string } | null = null;
  /** Floating combat results (rise + fade). */
  floaters: MapFloater[] = [];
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

  /** Convert tile to screen (iso) */
  tileToScreen(
    tx: number,
    ty: number,
    camX: number,
    camY: number,
    zoom: number,
    cx: number,
    cy: number
  ): { x: number; y: number } {
    const dx = tx - camX;
    const dy = ty - camY;
    const x = (dx - dy) * (TILE_W / 2) * zoom + cx;
    const y = (dx + dy) * (TILE_H / 2) * zoom + cy;
    return { x, y };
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
    return {
      x: Math.round(mapX + camX),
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

    // Sky / void — match shell --bg
    const grd = ctx.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#0a1830');
    grd.addColorStop(0.55, '#0c1e38');
    grd.addColorStop(1, '#122848');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2 + 20;
    const zoom = game.zoom;
    const pid = game.config.playerCivId;
    const tw = TILE_W * zoom;
    const th = TILE_H * zoom;

    // Visible range
    const margin = 3;
    // Radius (in tiles) needed to cover the viewport diagonal at this zoom
    const span = Math.max(8, Math.ceil(((w / tw + h / th) / 2) * 1.15) + 3);
    const minX = Math.max(0, Math.floor(game.cameraX - span));
    const maxX = Math.min(game.map.width - 1, Math.ceil(game.cameraX + span));
    const minY = Math.max(0, Math.floor(game.cameraY - span));
    const maxY = Math.min(game.map.height - 1, Math.ceil(game.cameraY + span));

    // Draw back-to-front (x+y ascending)
    const order: { x: number; y: number }[] = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) order.push({ x, y });
    }
    order.sort((a, b) => a.x + a.y - (b.x + b.y));

    if (!this.drawTerrainChunks(game, minX, maxX, minY, maxY, cx, cy, zoom, tw, th, w, h)) {
      for (const { x, y } of order) {
        const tile = game.map.tiles[y]![x]!;
        const scr = this.tileToScreen(x, y, game.cameraX, game.cameraY, zoom, cx, cy);
        const dx = scr.x - tw / 2;
        const dy = scr.y - th / 2;
        if (dx > w || dy > h || dx + tw < 0 || dy + th * 3 < 0) continue;
        this.drawStaticTile(ctx, tile, pid, scr.x, scr.y, tw, th, zoom);
      }
    }
    // Hover: soft GOLD_DIM iso outline (occupancy cue; not a fake ×N); long-press inspect.
    for (const [hx, hy, col, lw, a] of [
      [this.hoverX, this.hoverY, '#DCBC60', 1.5, 0.55],
      [this.inspectX, this.inspectY, '#E4D09E', 2.5, 0.95],
    ] as const) {
      if (hx < 0 || hy < 0) continue;
      const scr = this.tileToScreen(hx, hy, game.cameraX, game.cameraY, zoom, cx, cy);
      this.strokeIsoDiamond(ctx, scr.x, scr.y, tw, th, col, lw, a);
    }

    // National borders over terrain, under cities and units
    if (this.showBorders) this.drawBorders(game, order, cx, cy, zoom, tw, th);
    else this.lastBorderStats = { segments: 0, civs: [] };

    // Move / attack destination tints (selected unit)
    this.drawMoveHints(game, cx, cy, zoom, tw, th);
    this.drawParadropTargets(game, cx, cy, zoom, tw, th);

    // Cities (sprites under units so roofs peek through stacks)
    for (const city of game.cities) {
      const tile = game.map.tiles[city.y]![city.x]!;
      if (!tile.explored[pid]) continue;
      const scr = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      this.drawCitySprite(ctx, city, scr.x, scr.y, zoom);
    }

    // Units — fan-out stacks; badge ×N
    const unitGroups = new Map<string, typeof game.units>();
    for (const unit of game.units) {
      if (unit.embarkedOn !== null) continue;
      const tile = game.map.tiles[unit.y]![unit.x]!;
      if (!tile.visible[pid] && unit.civId !== pid) continue;
      if (!tile.explored[pid]) continue;
      const k = `${unit.x},${unit.y}`;
      const list = unitGroups.get(k) ?? [];
      list.push(unit);
      unitGroups.set(k, list);
    }

    const GOLD = '#DCBC60';
    const GOLD_DIM = 'rgba(220, 188, 96, 0.55)';
    const OUTLINE = '#14100C';
    const pulse = 0.55 + 0.45 * Math.sin(Date.now() / 280);
    const stackBadges: { x: number; y: number; count: number; tileX: number; tileY: number }[] = [];
    const fortifyIdx = assets.iconMeta.icons.indexOf('fortify');
    const iconSize = assets.iconMeta.size;

    for (const [, stack] of unitGroups) {
      // Stable order: selected last so it draws on top of the fan
      stack.sort((a, b) => {
        if (a.id === game.selectedUnitId) return 1;
        if (b.id === game.selectedUnitId) return -1;
        return a.id - b.id;
      });
      const n = stack.length;
      const base = stack[0]!;
      const scr0 = this.tileToScreen(base.x, base.y, game.cameraX, game.cameraY, zoom, cx, cy);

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

      stack.forEach((unit, i) => {
        const fan = n <= 1 ? 0 : (i - (n - 1) / 2) * (6.5 * zoom);
        const scr = { x: scr0.x + fan, y: scr0.y - Math.abs(fan) * 0.15 };
        const idx = unitFrameIndex(unit.barbLeader ? 'barbarian_leader' : unit.typeId, assets.unitMeta);
        const col = idx % assets.unitMeta.cols;
        const row = (idx / assets.unitMeta.cols) | 0;
        const fw = assets.unitMeta.frameW;
        const fh = assets.unitMeta.frameH;
        const ur = this.unitRect(scr.x, scr.y, zoom);
        const dh = ur.h;

        // Selected crisp + front; companions ≥0.7 so mid-zoom silhouettes stay countable
        ctx.globalAlpha = n > 1 && unit.id !== game.selectedUnitId ? 0.7 : 1;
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
        ctx.globalAlpha = 1;

        if (unit.id === game.selectedUnitId) {
          this.strokeIsoDiamond(ctx, scr0.x, scr0.y, tw, th, GOLD, 2.5, pulse);
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = 1;
          ctx.globalAlpha = 0.85;
          this.strokeIsoDiamondPath(ctx, scr0.x, scr0.y, tw * 0.92, th * 0.92);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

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

        // Civ-style thin HP bar (always; locked palette)
        {
          const pct = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0;
          const barW = Math.max(16, 22 * zoom);
          const barH = Math.max(3, 3.5 * zoom);
          const bx = scr.x - barW / 2;
          const by = scr.y + 7 * zoom;
          ctx.fillStyle = '#14100C';
          ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
          ctx.fillStyle = '#3A3844';
          ctx.fillRect(bx, by, barW, barH);
          const fill =
            pct > 0.5 ? '#2A803E' : pct > 0.25 ? '#DAB02A' : '#AC2A2A';
          ctx.fillStyle = fill;
          ctx.fillRect(bx, by, barW * Math.max(0, Math.min(1, pct)), barH);
          // Veteran pips: one brass chevron per level, left of the bar.
          if (unit.veteran > 0) {
            const pw = Math.max(3, 3.5 * zoom);
            for (let v = 0; v < unit.veteran; v++) {
              const px = bx - 3 - (v + 1) * (pw + 1.5);
              const py = by + barH / 2;
              ctx.fillStyle = '#14100C';
              ctx.beginPath();
              ctx.moveTo(px - 1, py - pw - 1);
              ctx.lineTo(px + pw + 1, py);
              ctx.lineTo(px - 1, py + pw + 1);
              ctx.closePath();
              ctx.fill();
              ctx.fillStyle = '#DCBC60';
              ctx.beginPath();
              ctx.moveTo(px, py - pw);
              ctx.lineTo(px + pw, py);
              ctx.lineTo(px, py + pw);
              ctx.closePath();
              ctx.fill();
            }
          }
          // Ships: cargo count (land units aboard / aircraft on deck) left of the bar.
          const aboard = Array.isArray(unit.cargo) ? unit.cargo.length : 0;
          if (aboard > 0 && (unit.civId === pid || game.map.tiles[unit.y]?.[unit.x]?.visible[pid])) {
            const fs = Math.round(Math.max(9, Math.min(12, 9 * zoom)));
            ctx.font = `bold ${fs}px "Segoe UI", sans-serif`;
            const label = `+${aboard}`;
            const cw = Math.ceil(ctx.measureText(label).width) + 6;
            const chh = fs + 3;
            const cx0 = bx + barW + 3;
            const cy0 = by + barH / 2 - chh / 2;
            ctx.fillStyle = 'rgba(20, 16, 12, 0.92)';
            ctx.fillRect(cx0, cy0, cw, chh);
            ctx.strokeStyle = '#8EC8E8';
            ctx.lineWidth = 1;
            ctx.strokeRect(cx0 + 0.5, cy0 + 0.5, cw - 1, chh - 1);
            ctx.fillStyle = '#DDF2FF';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, cx0 + 3, cy0 + chh / 2 + 0.5);
            ctx.textBaseline = 'alphabetic';
          }
        }
      });

      if (n > 1) {
        const fanHalf = ((n - 1) / 2) * (6.5 * zoom);
        const unitTop = this.unitRect(scr0.x, scr0.y, zoom).y + 8 * zoom;
        // Default: top-right of fan, clearly above sprite tops (never under name plate)
        stackBadges.push({
          x: scr0.x + fanHalf + 4 * zoom,
          y: unitTop - 16,
          count: n,
          tileX: base.x,
          tileY: base.y,
        });
      }
    }

    // City name plates ON TOP (readable + hit-test target; never bury stack badge under these)
    // Plate: [size] Name (civ colors); own cities add a status row: production + turns, growth turns.
    const cityLabelAnchor = new Map<string, { right: number; top: number }>();
    this.lastCityLabels = [];
    this.lastCityStatus = [];
    this.cityPlateRects.clear();
    // Zoomed out: compact plates (no status row, short foreign names) and collision
    // avoidance — higher-priority plates (selected, own, bigger) win; a plate that would
    // overlap one already placed shrinks to its size chip, or is dropped.
    const compactLabels = zoom < 0.8;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const hits = (r: { x: number; y: number; w: number; h: number }) =>
      placed.some((p) => r.x < p.x + p.w + 2 && r.x + r.w + 2 > p.x && r.y < p.y + p.h + 1 && r.y + r.h + 1 > p.y);
    const labelCities = game.cities
      .filter((city) => {
        const tile = game.map.tiles[city.y]![city.x]!;
        return tile.explored[pid] && (tile.visible[pid] || city.civId === pid);
      })
      .sort(
        (a, b) =>
          Number(b.id === game.selectedCityId) - Number(a.id === game.selectedCityId) ||
          Number(b.civId === pid) - Number(a.civId === pid) ||
          b.size - a.size ||
          a.id - b.id
      );
    this.lastLabelStats = { full: 0, chip: 0, hidden: 0 };
    for (const city of labelCities) {
      const scr = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      if (scr.x < -200 || scr.x > w + 200 || scr.y < -80 || scr.y > h + 80) continue;
      // Below the units' HP bars / veteran pips (bar sits at y + 7·zoom … 11·zoom).
      const top = scr.y + Math.max(8, 12.5 * zoom);
      const own = city.civId === pid;
      let mode: 'full' | 'compact' | 'chip' = compactLabels && !own ? 'compact' : 'full';
      let probe = this.drawCityPlate(ctx, game, city, scr.x, top, zoom, own, mode, true);
      if (hits(probe) && mode === 'full') {
        mode = 'compact';
        probe = this.drawCityPlate(ctx, game, city, scr.x, top, zoom, own, mode, true);
      }
      if (hits(probe)) {
        mode = 'chip';
        probe = this.drawCityPlate(ctx, game, city, scr.x, top, zoom, own, mode, true);
        if (hits(probe)) {
          this.lastLabelStats.hidden++;
          continue;
        }
      }
      if (mode === 'chip') this.lastLabelStats.chip++;
      else this.lastLabelStats.full++;
      const rect = this.drawCityPlate(ctx, game, city, scr.x, top, zoom, own, mode);
      placed.push(rect);
      this.cityPlateRects.set(city.id, rect);
      cityLabelAnchor.set(`${city.x},${city.y}`, { right: rect.x + rect.w, top: rect.y });
      this.lastCityLabels.push({
        name: city.name,
        size: city.size,
        label: formatCitySizeLabel(city.name, city.size),
        x: rect.x,
        y: rect.y,
      });
    }

    // Stack badges: topmost map annotation. Prefer beside city name plate when present.
    this.lastStackBadges = [];
    for (const item of stackBadges) {
      const badge = formatStackBadge(item.count);
      if (!badge) continue;
      const beside = cityLabelAnchor.get(`${item.tileX},${item.tileY}`);
      let ax = item.x;
      let ay = item.y;
      if (beside) {
        // Sit to the right of "Thebes · sz 3" — unmistakable next to the city plate
        ax = beside.right + 4;
        ay = beside.top;
      }
      // Fixed readable size at every zoom (12–15px), never smaller than a tap label.
      const fs = Math.round(Math.max(12, Math.min(15, 11 * zoom)));
      ctx.font = `bold ${fs}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const bw = Math.ceil(ctx.measureText(badge).width) + 10;
      const bh = fs + 6;
      const bx = Math.max(2, Math.min(w - bw - 2, ax));
      const by = Math.max(2, Math.min(h - bh - 2, ay));
      ctx.fillStyle = 'rgba(20, 16, 12, 0.96)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = '#FFF0B8';
      ctx.fillText(badge, bx + 5, by + bh / 2 + 1);
      ctx.textBaseline = 'alphabetic';
      this.lastStackBadges.push({ count: item.count, label: badge, x: bx, y: by });
    }

    // FEAT-GOTO: path preview + destination marker (canvas only, original palette)
    this.drawGotoOverlays(game, pid, cx, cy, zoom, tw, th, GOLD, GOLD_DIM, OUTLINE);
    this.drawPreviewPath(game, cx, cy, zoom, tw, th, OUTLINE);
    this.drawOddsPreview(game, cx, cy, zoom, th);
    this.drawFloaters(game, cx, cy, zoom, th);

    void margin;
    void UNIT_TYPES;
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
    for (const unit of game.units) {
      if (unit.civId !== pid || unit.orders !== 'goto' || !unit.gotoPath?.length) continue;
      const path = unit.gotoPath;
      const selected = unit.id === game.selectedUnitId;
      const dest = path[path.length - 1]!;

      if (selected) {
        // Polyline from unit through waypoints
        ctx.save();
        ctx.strokeStyle = goldDim;
        ctx.lineWidth = Math.max(1.5, 2 * zoom);
        ctx.setLineDash([4 * zoom, 3 * zoom]);
        ctx.beginPath();
        const start = this.tileToScreen(unit.x, unit.y, game.cameraX, game.cameraY, zoom, cx, cy);
        ctx.moveTo(start.x, start.y);
        for (const wp of path) {
          const s = this.tileToScreen(wp.x, wp.y, game.cameraX, game.cameraY, zoom, cx, cy);
          ctx.lineTo(s.x, s.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        // Waypoint dots
        for (let i = 0; i < path.length - 1; i++) {
          const wp = path[i]!;
          const s = this.tileToScreen(wp.x, wp.y, game.cameraX, game.cameraY, zoom, cx, cy);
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
      this.strokeIsoDiamond(ctx, ds.x, ds.y, tw * 0.85, th * 0.85, gold, selected ? 2.5 : 1.5, selected ? 0.95 : 0.55);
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
    const pts = [
      this.tileToScreen(unit.x, unit.y, game.cameraX, game.cameraY, zoom, cx, cy),
      ...path.map((p) => this.tileToScreen(p.x, p.y, game.cameraX, game.cameraY, zoom, cx, cy)),
    ];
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
    this.strokeIsoDiamond(ctx, d.x, d.y, tw, th, '#E4D09E', 2.5, 1);
    // Turn badge
    const label = this.previewTurns > 1 ? `${this.previewTurns} turns` : '1 turn';
    ctx.font = `bold ${Math.max(11, 12 * zoom)}px "Segoe UI", sans-serif`;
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


  /** One tile of the static layer: unexplored cover, or terrain art plus fog. */
  private drawStaticTile(ctx: CanvasRenderingContext2D, tile: Tile, pid: number, x: number, y: number, tw: number, th: number, zoom: number): void {
    const dx = x - tw / 2;
    const dy = y - th / 2;
    if (!tile.explored[pid]) {
      ctx.drawImage(this.assets.unexplored, dx, dy, tw, th);
      return;
    }
    this.drawTileArt(ctx, tile, x, y, tw, th, zoom);
    if (!tile.visible[pid]) {
      ctx.globalAlpha = 0.4;
      ctx.drawImage(this.assets.fog, dx, dy, tw, th);
      ctx.globalAlpha = 1;
    }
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

  /** Signature of everything the static layer draws for tiles in [x0,x1)×[y0,y1). */
  private chunkSig(game: Game, pid: number, x0: number, y0: number, x1: number, y1: number): number {
    let h = 2166136261 | 0;
    const rows = game.map.tiles;
    for (let y = y0; y < y1; y++) {
      const row = rows[y]!;
      for (let x = x0; x < x1; x++) {
        const t = row[x]!;
        const hut = (t as { hut?: boolean }).hut ? 1 : 0;
        const flags =
          (t.explored[pid] ? 1 : 0) |
          (t.visible[pid] ? 2 : 0) |
          (t.river ? 4 : 0) |
          (t.road ? 8 : 0) |
          (t.rail ? 16 : 0) |
          (t.pollution ? 32 : 0) |
          (hut ? 64 : 0);
        h = Math.imul(h ^ this.sid(t.terrain), 16777619);
        h = Math.imul(h ^ (flags | ((t.riverMask | 0) << 8) | (this.sid(t.improvement) << 16)), 16777619);
        h = Math.imul(h ^ this.sid(t.special ?? null), 16777619);
      }
    }
    return h;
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
    const CH = Math.max(2, Math.min(16, Math.floor(1024 / Math.max(1, tw * dpr))));
    const scaleKey = `${zoom}|${dpr}|${CH}`;
    if (scaleKey !== this.chunkScale) {
      this.clearTerrainCache();
      this.chunkScale = scaleKey;
    }
    const pid = game.config.playerCivId;
    const pad = Math.ceil(th * 0.75);
    const cw = CH * tw;
    const chh = CH * th + pad * 2;
    const offX = (CH * tw) / 2;
    const offY = th / 2 + pad;
    const { ctx } = this;
    const list: { kx: number; ky: number }[] = [];
    for (let ky = Math.floor(minY / CH); ky <= Math.floor(maxY / CH); ky++) {
      for (let kx = Math.floor(minX / CH); kx <= Math.floor(maxX / CH); kx++) list.push({ kx, ky });
    }
    list.sort((a, b) => a.kx + a.ky - (b.kx + b.ky));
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
      for (let d = 0; d <= x1 - x0 + (y1 - y0) - 2; d++) {
        for (let y = y0; y < y1; y++) {
          const x = x0 + d - (y - y0);
          if (x < x0 || x >= x1) continue;
          const lx = (x - x0 - (y - y0)) * (tw / 2) + offX;
          const ly = (x - x0 + (y - y0)) * (th / 2) + offY;
          this.drawStaticTile(c2, game.map.tiles[y]![x]!, pid, lx, ly, tw, th, zoom);
        }
      }
      const ch = { canvas, sig, used: now };
      this.chunks.set(key, ch);
      return ch;
    };
    for (const { kx, ky } of list) {
      const x0 = kx * CH;
      const y0 = ky * CH;
      const x1 = Math.min(game.map.width, x0 + CH);
      const y1 = Math.min(game.map.height, y0 + CH);
      if (x0 >= x1 || y0 >= y1) continue;
      const s0 = this.tileToScreen(x0, y0, game.cameraX, game.cameraY, zoom, cx, cy);
      const px = Math.round((s0.x - offX) * dpr) / dpr;
      const py = Math.round((s0.y - offY) * dpr) / dpr;
      if (px > w || py > h || px + cw < 0 || py + chh < 0) continue;
      const key = `${kx},${ky}`;
      const sig = this.chunkSig(game, pid, x0, y0, x1, y1);
      let ch = this.chunks.get(key);
      if (!ch || ch.sig !== sig) {
        if (rebuilt >= BUDGET) {
          // Over budget: draw this chunk's tiles straight onto the map this frame.
          for (let d = 0; d <= x1 - x0 + (y1 - y0) - 2; d++) {
            for (let y = y0; y < y1; y++) {
              const x = x0 + d - (y - y0);
              if (x < x0 || x >= x1) continue;
              const sc = this.tileToScreen(x, y, game.cameraX, game.cameraY, zoom, cx, cy);
              this.drawStaticTile(ctx, game.map.tiles[y]![x]!, pid, sc.x, sc.y, tw, th, zoom);
            }
          }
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
          const x0 = kx * CH;
          const y0 = ky * CH;
          if (x0 < 0 || y0 < 0 || x0 >= game.map.width || y0 >= game.map.height) continue;
          const key = `${kx},${ky}`;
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

  /** Drop every cached terrain chunk (asset reload, new game). */
  clearTerrainCache(): void {
    for (const c of this.chunks.values()) {
      c.canvas.width = 0;
      c.canvas.height = 0;
    }
    this.chunks.clear();
  }

  /** Terrain, river, improvements, pollution, special resource and hut for one tile. */
  drawTileArt(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    x: number,
    y: number,
    tw: number,
    th: number,
    zoom: number
  ): void {
    const { assets } = this;
    const dx = x - tw / 2;
    const dy = y - th / 2;
    // Base biome (legacy 'river' terrain → grassland underlay)
    const baseTerrain = tile.terrain === 'river' ? 'grassland' : tile.terrain;
    const img = assets.terrain[baseTerrain] ?? assets.terrain.grassland;
    ctx.drawImage(img, dx, dy, tw, th);
    // River overlay from neighbor bitmask
    const riverMask = tile.riverMask || (tile.river ? 4 : 0);
    if (tile.river && riverMask > 0 && assets.riverSheet) {
      const fw = assets.riverMeta.frameW;
      const fh = assets.riverMeta.frameH;
      const col = riverMask % assets.riverMeta.cols;
      const row = (riverMask / assets.riverMeta.cols) | 0;
      ctx.drawImage(assets.riverSheet, col * fw, row * fh, fw, fh, dx, dy, tw, th);
    }
    // Terrain-improvement overlays (improvements.json frame order)
    const ov = (name: string) => {
      const m = assets.improvementMeta;
      const i = m ? m.frames.indexOf(name) : ['irrigation', 'mine', 'fortress', 'road', 'rail', 'farmland', 'pollution', 'hut'].indexOf(name);
      if (i < 0) return;
      const fw = m?.frameW ?? 64;
      const fh = m?.frameH ?? 32;
      ctx.drawImage(assets.improvements, i * fw, 0, fw, fh, dx, dy, tw, th);
    };
    if (tile.improvement === 'irrigation') ov('irrigation');
    else if (tile.improvement === 'farmland') ov('farmland');
    else if (tile.improvement === 'mine') ov('mine');
    if (tile.rail) ov('rail');
    else if (tile.road) ov('road');
    if (tile.improvement === 'fortress') ov('fortress');
    if (tile.pollution) ov('pollution');
    // Special resource icon (content pack).
    this.drawSpecial(ctx, tile, x, y, zoom);
    // Tribal village
    if (tileHasHut(tile)) {
      if (assets.improvementMeta?.frames.includes('hut')) ov('hut');
      else this.drawHut(ctx, x, y, zoom);
    }
  }

  /**
   * Civ owning each tile: nearest city (by the player's knowledge: explored city
   * tiles) whose 21-tile work radius covers it. Cached until cities change.
   */
  tileOwners(game: Game): Int16Array {
    const pid = game.config.playerCivId;
    const W = game.map.width;
    const H = game.map.height;
    const known = game.cities.filter((c) => game.map.tiles[c.y]?.[c.x]?.explored[pid]);
    const sig = `${W}x${H}|${known.map((c) => `${c.id}:${c.civId}:${c.x},${c.y}`).join(';')}`;
    if (this.ownerCache && this.ownerCache.sig === sig) return this.ownerCache.owner;
    const owner = new Int16Array(W * H).fill(-1);
    const best = new Float32Array(W * H).fill(Infinity);
    const bestId = new Int32Array(W * H).fill(0x7fffffff);
    for (const c of known) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!(dx === 0 && dy === 0) && !isWorkableOffset(dx, dy)) continue;
          const x = c.x + dx;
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
    let segments = 0;
    const inset = 0.12;
    const ownerAt = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : owner[y * W + x]!);
    for (const { x, y } of order) {
      const o = owner[y * W + x]!;
      if (o < 0) continue;
      const tile = game.map.tiles[y]![x]!;
      if (!tile.explored[pid]) continue;
      const scr = this.tileToScreen(x, y, game.cameraX, game.cameraY, zoom, cx, cy);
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
    ctx.lineCap = 'round';
    for (const [civId, path] of paths) {
      const civ = CIVS[civId];
      if (!civ) continue;
      ctx.globalAlpha = 0.32;
      ctx.strokeStyle = civ.color;
      ctx.lineWidth = Math.max(3, 5 * zoom);
      ctx.stroke(path);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#14100C';
      ctx.lineWidth = Math.max(1.5, 2.2 * zoom);
      ctx.stroke(path);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = civ.color;
      ctx.lineWidth = Math.max(1, 1.3 * zoom);
      ctx.setLineDash(civId === pid ? [] : [6 * zoom, 3 * zoom]);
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
        const shields = isInDisorder(city) ? 0 : Math.max(0, yld.shields);
        if (city.production) prodTurns = turnsFor(game.prodCost(city.production) - city.shields, shields);
        const food = yld.food + (city.celebrating ? 1 : 0);
        foodNet = food;
        if (food > 0 && canGrow(city)) growTurns = turnsFor(foodNeeded(city) - city.food, food);
        else if (food < 0) growTurns = -Math.max(1, Math.ceil((city.food + 1) / -food));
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
  private drawCitySprite(ctx: CanvasRenderingContext2D, city: City, x: number, y: number, zoom: number): void {
    const m = this.assets.cityMeta;
    const { sx, sy } = cityFrame(m, city.size, Array.isArray(city.buildings) && city.buildings.includes('walls'));
    const r = this.cityRect(x, y, zoom);
    const color = CIVS[city.civId]?.color ?? '#888888';
    ctx.drawImage(tintedSheet(this.assets.cities, m.teamKeys, color), sx, sy, m.frameW, m.frameH, r.x, r.y, r.w, r.h);
  }

  /** City-improvement icon from buildings.png; false when the id has no icon. */
  private drawBuildingIcon(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, size: number): boolean {
    const m = this.assets.buildingMeta;
    const i = m ? m.icons.indexOf(id) : -1;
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

  /** City plate: [size] Name, plus a status row (production + turns, growth) for own cities. */
  private drawCityPlate(
    ctx: CanvasRenderingContext2D,
    game: Game,
    city: City,
    cx: number,
    top: number,
    zoom: number,
    own: boolean,
    mode: 'full' | 'compact' | 'chip' = 'full',
    measureOnly = false
  ): { x: number; y: number; w: number; h: number; tx: number; ty: number } {
    const civ = CIVS[city.civId]!;
    const fs = Math.round(Math.max(11, Math.min(15, 11 * zoom)));
    const rowH = fs + 5;
    ctx.save();
    ctx.font = `bold ${fs}px "Segoe UI", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const sizeTxt = String(city.size);
    const boxW = Math.max(rowH, Math.ceil(ctx.measureText(sizeTxt).width) + 8);
    // Compact (zoomed out): foreign names shortened; chip: size box only.
    const name =
      mode === 'chip' ? '' : mode === 'compact' && !own && city.name.length > 7 ? `${city.name.slice(0, 6)}…` : city.name;
    const nameW = name ? Math.ceil(ctx.measureText(name).width) : 0;
    let w = mode === 'chip' ? boxW + 2 : boxW + 6 + nameW + 6;
    // Status row (own cities only, full plates)
    const fs2 = Math.max(10, fs - 2);
    const icon = fs2 + 1;
    let status: CityStatusInfo | null = null;
    let prodTxt = '';
    let growTxt = '';
    if (own && mode === 'full') {
      status = this.cityStatus(game, city);
      if (!measureOnly) this.lastCityStatus.push(status);
      prodTxt = city.production ? (status.prodTurns == null ? '∞' : `${status.prodTurns}`) : 'Idle';
      growTxt =
        status.growTurns == null
          ? '–'
          : status.growTurns < 0
            ? `${status.foodNet ?? -1}`.replace('-', '−')
            : `${status.growTurns}`;
      ctx.font = `bold ${fs2}px "Segoe UI", sans-serif`;
      const sw = icon + 3 + ctx.measureText(prodTxt).width + 8 + icon + 3 + ctx.measureText(growTxt).width + 10;
      w = Math.max(w, Math.ceil(sw));
    }
    const h = own && mode === 'full' ? rowH + fs2 + 6 : rowH;
    const x = Math.round(cx - w / 2);
    const y = Math.round(top);
    if (measureOnly) {
      ctx.restore();
      return { x, y, w, h, tx: x, ty: y };
    }
    // Plate
    ctx.fillStyle = 'rgba(12, 10, 8, 0.84)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = own ? 'rgba(220, 188, 96, 0.8)' : 'rgba(220, 188, 96, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // Size box in civ colour
    ctx.fillStyle = civ.color;
    ctx.fillRect(x + 1, y + 1, boxW, rowH - 2);
    const lum = luminance(civ.color);
    ctx.font = `bold ${fs}px "Segoe UI", sans-serif`;
    ctx.fillStyle = lum > 0.5 ? '#14100C' : '#FFF6DC';
    ctx.textAlign = 'center';
    ctx.fillText(sizeTxt, x + 1 + boxW / 2, y + rowH / 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F4EAD0';
    if (name) ctx.fillText(name, x + boxW + 6, y + rowH / 2);
    if (own && status) {
      const ry = y + rowH + (fs2 + 6) / 2;
      let tx = x + 5;
      ctx.font = `bold ${fs2}px "Segoe UI", sans-serif`;
      // Production: unit sprite or shield icon
      const ut = city.production ? UNIT_TYPES.find((u) => u.id === city.production) : undefined;
      if (ut) {
        const m = this.assets.unitMeta;
        const idx = unitFrameIndex(ut.id, m);
        // crop the frame's central 36×36 so the figure fills the chip
        const c = Math.round(m.frameW * 0.125);
        ctx.drawImage(tintedSheet(this.assets.units, m.teamKeys, CIVS[city.civId]?.color ?? '#888888'), (idx % m.cols) * m.frameW + c, ((idx / m.cols) | 0) * m.frameH + c * 1.5, m.frameW - 2 * c, m.frameH - 2 * c, tx - 2, ry - icon / 2 - 2, icon + 4, icon + 4);
      } else {
        const b = city.production ? BUILDINGS.find((x2) => x2.id === city.production) : undefined;
        if (b?.wonder && this.assets.wonders) ctx.drawImage(this.assets.wonders, wonderSpriteX(b.id), 0, 32, 32, tx - 1, ry - icon / 2 - 1, icon + 2, icon + 2);
        else if (b && this.drawBuildingIcon(ctx, b.id, tx - 1, ry - icon / 2 - 1, icon + 2)) { /* drawn */ }
        else this.drawYieldIcon(ctx, 'shield', tx, ry - icon / 2, icon);
      }
      tx += icon + 3;
      ctx.fillStyle = city.production ? (isInDisorder(city) ? '#F08070' : '#E8D8A8') : '#F0A060';
      ctx.fillText(prodTxt, tx, ry);
      tx += ctx.measureText(prodTxt).width + 8;
      this.drawYieldIcon(ctx, 'food', tx, ry - icon / 2, icon);
      tx += icon + 3;
      ctx.fillStyle = status.growTurns != null && status.growTurns < 0 ? '#F08070' : '#A8E090';
      ctx.fillText(growTxt, tx, ry);
    }
    if (city.celebrating || isInDisorder(city)) {
      // Corner flag: gold star (celebrating) / red bar (disorder)
      ctx.fillStyle = city.celebrating ? '#FFD84A' : '#E04A3A';
      ctx.beginPath();
      ctx.arc(x + w - 1, y + 1, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return { x, y, w, h, tx: x, ty: y };
  }

  /** "72%" win-odds badge over a hostile tile. */
  private drawOddsPreview(game: Game, cx: number, cy: number, zoom: number, th: number): void {
    const o = this.oddsPreview;
    if (!o) return;
    const { ctx } = this;
    const scr = this.tileToScreen(o.x, o.y, game.cameraX, game.cameraY, zoom, cx, cy);
    this.strokeIsoDiamond(ctx, scr.x, scr.y, TILE_W * zoom, th, '#F06A50', 2.5, 0.95);
    const pct = `${o.pct}%`;
    ctx.save();
    ctx.font = 'bold 15px "Segoe UI", sans-serif';
    const w1 = ctx.measureText(pct).width;
    ctx.font = '600 11px "Segoe UI", sans-serif';
    const w2 = ctx.measureText(o.label).width;
    const bw = Math.ceil(Math.max(w1, w2)) + 14;
    const bh = 34;
    const bx = Math.round(scr.x - bw / 2);
    const by = Math.round(scr.y - th / 2 - bh - 26 * zoom);
    ctx.fillStyle = 'rgba(20, 16, 12, 0.94)';
    ctx.fillRect(bx, by, bw, bh);
    const col = o.pct >= 70 ? '#5CC06A' : o.pct >= 40 ? '#E8C040' : '#E85A48';
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    ctx.font = 'bold 15px "Segoe UI", sans-serif';
    ctx.fillText(pct, scr.x, by + 12);
    ctx.fillStyle = '#E4D09E';
    ctx.font = '600 11px "Segoe UI", sans-serif';
    ctx.fillText(o.label, scr.x, by + 26);
    ctx.restore();
  }

  /** Rising, fading combat results. */
  private drawFloaters(game: Game, cx: number, cy: number, zoom: number, th: number): void {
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
      const scr = this.tileToScreen(f.x, f.y, game.cameraX, game.cameraY, zoom, cx, cy);
      const y = scr.y - th - 18 * zoom - age * 34;
      ctx.globalAlpha = age < 0.7 ? 1 : Math.max(0, 1 - (age - 0.7) / 0.3);
      ctx.font = 'bold 15px "Segoe UI", sans-serif';
      const w1 = ctx.measureText(f.text).width;
      ctx.font = '600 11px "Segoe UI", sans-serif';
      const w2 = f.sub ? ctx.measureText(f.sub).width : 0;
      const bw = Math.max(w1, w2) + 14;
      const bh = f.sub ? 34 : 22;
      ctx.fillStyle = 'rgba(20, 16, 12, 0.9)';
      ctx.fillRect(scr.x - bw / 2, y - bh / 2, bw, bh);
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(scr.x - bw / 2 + 0.5, y - bh / 2 + 0.5, bw - 1, bh - 1);
      ctx.font = 'bold 15px "Segoe UI", sans-serif';
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, scr.x, f.sub ? y - 7 : y + 1);
      if (f.sub) {
        ctx.font = '600 11px "Segoe UI", sans-serif';
        ctx.fillStyle = '#E4D09E';
        ctx.fillText(f.sub, scr.x, y + 9);
      }
    }
    ctx.restore();
  }

  /**
   * City screen work radius: the 21 tiles in real isometric art (terrain, rivers,
   * specials, improvements), yields per tile, worked markers and the city sprite.
   * `tw` is the on-screen tile width (height = tw/2). Canvas is 4·tw × 4·th CSS px.
   */
  renderCityRadius(
    canvas: HTMLCanvasElement,
    game: Game,
    city: City,
    tw: number,
    yieldOf: (tile: Tile) => { food: number; shields: number; trade: number },
    workedByOther: Set<string>
  ): void {
    const th = tw / 2;
    const W = tw * 4;
    const H = th * 4 + 6;
    const dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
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
    const worked = new Set(workedTiles(city, game.map).map((t) => `${t.x},${t.y}`));
    const cells: { dx: number; dy: number }[] = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) cells.push({ dx, dy });
        else if (isWorkableOffset(dx, dy)) cells.push({ dx, dy });
      }
    }
    cells.sort((a, b) => a.dx + a.dy - (b.dx + b.dy));
    const at = (dx: number, dy: number) => ({ x: (dx - dy) * (tw / 2) + W / 2, y: (dx + dy) * (th / 2) + th * 2 });
    for (const { dx, dy } of cells) {
      const x = city.x + dx;
      const y = city.y + dy;
      const p = at(dx, dy);
      const tile = game.map.tiles[y]?.[x];
      if (!tile) continue;
      if (!tile.explored[pid]) {
        ctx.drawImage(this.assets.unexplored, p.x - tw / 2, p.y - th / 2, tw, th);
        continue;
      }
      this.drawTileArt(ctx, tile, p.x, p.y, tw, th, zoom);
      const key = `${x},${y}`;
      const isCenter = dx === 0 && dy === 0;
      const isWorked = isCenter || worked.has(key);
      if (!isWorked) this.fillIsoDiamond(ctx, p.x, p.y, tw, th, 'rgba(8, 12, 22, 0.42)');
      if (workedByOther.has(key) && !isWorked) {
        ctx.save();
        ctx.strokeStyle = 'rgba(228, 208, 158, 0.55)';
        ctx.setLineDash([3, 3]);
        this.strokeIsoDiamondPath(ctx, p.x, p.y, tw * 0.8, th * 0.8);
        ctx.stroke();
        ctx.restore();
      }
      if (isWorked && !isCenter) this.strokeIsoDiamond(ctx, p.x, p.y, tw - 4, th - 2, '#F2D66A', 2, 1);
    }
    // City sprite on the centre tile
    {
      const p = at(0, 0);
      this.drawCitySprite(ctx, city, p.x, p.y, zoom);
    }
    // Yields per tile (icon + number chips), drawn last so nothing covers them
    const icon = Math.max(12, Math.round(tw / 6.5));
    const fs = Math.max(11, Math.round(tw / 7.2));
    ctx.font = `bold ${fs}px "Segoe UI", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const { dx, dy } of cells) {
      const x = city.x + dx;
      const y = city.y + dy;
      const tile = game.map.tiles[y]?.[x];
      if (!tile || !tile.explored[pid]) continue;
      const yl = yieldOf(tile);
      const parts: [string, number][] = [
        ['food', yl.food],
        ['shield', yl.shields],
        ['trade', yl.trade],
      ].filter(([, n]) => (n as number) > 0) as [string, number][];
      if (!parts.length) continue;
      const p = at(dx, dy);
      const isCenter = dx === 0 && dy === 0;
      const chipW = parts.reduce((a, [, n]) => a + icon + 1 + ctx.measureText(String(n)).width + 3, 2);
      const cyy = isCenter ? p.y + th * 0.3 : p.y + th * 0.08;
      const bx = p.x - chipW / 2;
      ctx.fillStyle = 'rgba(12, 10, 8, 0.72)';
      ctx.fillRect(bx, cyy - icon / 2 - 1, chipW, icon + 2);
      let tx = bx + 2;
      for (const [kind, n] of parts) {
        this.drawYieldIcon(ctx, kind as 'food' | 'shield' | 'trade', tx, cyy - icon / 2, icon);
        tx += icon + 1;
        ctx.fillStyle = kind === 'food' ? '#B8F0A0' : kind === 'shield' ? '#F0D890' : '#F8F0C8';
        ctx.fillText(String(n), tx, cyy + 1);
        tx += ctx.measureText(String(n)).width + 3;
      }
    }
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
  private drawSpecial(ctx: CanvasRenderingContext2D, tile: Tile, sx: number, sy: number, zoom: number): void {
    const sp = activeSpecial(tile);
    const img = this.assets.specials;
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
    for (const t of hints.move) {
      const scr = this.tileToScreen(t.x, t.y, game.cameraX, game.cameraY, zoom, cx, cy);
      this.fillIsoDiamond(ctx, scr.x, scr.y, tw, th, 'rgba(218, 176, 42, 0.22)');
    }
    for (const t of hints.attack) {
      const scr = this.tileToScreen(t.x, t.y, game.cameraX, game.cameraY, zoom, cx, cy);
      this.fillIsoDiamond(ctx, scr.x, scr.y, tw, th, 'rgba(172, 42, 42, 0.32)');
    }
  }

  /**
   * Tile under a screen point by iso math only (labels and badges never steal taps).
   * Fallback: when that tile is empty, a unit sprite drawn over the point (sprites
   * stand taller than their tile) picks the unit's tile instead.
   */
  pickTile(sx: number, sy: number, game: Game): { x: number; y: number; unitId?: number } {
    const cx = this.viewW / 2;
    const cy = this.viewH / 2 + 20;
    const t = this.screenToTile(sx, sy, game.cameraX, game.cameraY, game.zoom, cx, cy);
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
      this.ctx.font = `bold ${Math.max(10, 11 * zoom)}px "Segoe UI", sans-serif`;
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
    for (const unit of game.units) {
      if (unit.embarkedOn !== null) continue;
      const tile = game.map.tiles[unit.y]?.[unit.x];
      if (!tile) continue;
      if (!tile.visible[pid] && unit.civId !== pid) continue;
      if (!tile.explored[pid]) continue;
      const k = `${unit.x},${unit.y}`;
      const list = byTile.get(k) ?? [];
      list.push(unit);
      byTile.set(k, list);
    }
    // Reverse iterate stacks for topmost fan member
    for (const [, stack] of [...byTile.entries()].reverse()) {
      stack.sort((a, b) => a.id - b.id);
      const n = stack.length;
      const base = stack[0]!;
      const scr0 = this.tileToScreen(base.x, base.y, game.cameraX, game.cameraY, zoom, cx, cy);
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
    if (!unitsOnly) for (const city of game.cities) {
      const tile = game.map.tiles[city.y]![city.x]!;
      if (!tile.explored[pid]) continue;
      const scr = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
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

  renderMinimap(
    game: Game,
    canvas: HTMLCanvasElement
  ): void {
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0a0e18';
    ctx.fillRect(0, 0, w, h);
    const tw = w / game.map.width;
    const th = h / game.map.height;
    const pid = game.config.playerCivId;
    for (let y = 0; y < game.map.height; y++) {
      for (let x = 0; x < game.map.width; x++) {
        const t = game.map.tiles[y]![x]!;
        if (!t.explored[pid]) {
          ctx.fillStyle = '#05070c';
          ctx.fillRect(x * tw, y * th, tw + 1, th + 1);
          continue;
        }
        const colors: Record<string, string> = {
          ocean: '#1e4a7a',
          grassland: '#3d8c34',
          plains: '#a89040',
          forest: '#1e5c28',
          hills: '#7a6e40',
          mountains: '#6a6878',
          desert: '#c8a45a',
          swamp: '#3a5c40',
          tundra: '#8a8060',
          glacier: '#dfe4ee',
          jungle: '#2f7a2c',
          river: '#3a7ab0',
        };
        let fill = colors[t.terrain === 'river' ? 'grassland' : t.terrain] ?? '#444';
        if (t.river) fill = '#3a7ab0';
        ctx.fillStyle = t.visible[pid] ? fill : '#1a2030';
        ctx.fillRect(x * tw, y * th, tw + 1, th + 1);
      }
    }
    for (const c of game.cities) {
      if (!game.map.tiles[c.y]![c.x]!.explored[pid]) continue;
      ctx.fillStyle = CIVS[c.civId]!.color;
      ctx.fillRect(c.x * tw - 1, c.y * th - 1, tw + 2, th + 2);
    }
    // Player units — always mark so a near-empty fogged minimap still shows "you are here"
    const unitSeen = new Set<string>();
    for (const u of game.units) {
      if (u.civId !== pid) continue;
      const key = `${u.x},${u.y}`;
      if (unitSeen.has(key)) continue;
      unitSeen.add(key);
      const ux = u.x * tw + tw / 2;
      const uy = u.y * th + th / 2;
      const rad = Math.max(2.5, Math.min(tw, th) * 0.55);
      ctx.beginPath();
      ctx.arc(ux, uy, rad + 1.2, 0, Math.PI * 2);
      ctx.fillStyle = '#0a0e18';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ux, uy, rad, 0, Math.PI * 2);
      ctx.fillStyle = CIVS[pid]?.color ?? '#4a90d9';
      ctx.fill();
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    // Viewport rect (camera) — thicker gold so it reads on near-black fog
    // Approximate the iso viewport footprint in map tiles at the current zoom.
    const span = 0.6 * (this.viewW / (TILE_W * game.zoom) + this.viewH / (TILE_H * game.zoom));
    const viewW = Math.max(3, Math.min(game.map.width, span));
    const viewH = Math.max(3, Math.min(game.map.height, span));
    const vx = (game.cameraX - viewW / 2) * tw;
    const vy = (game.cameraY - viewH / 2) * th;
    const vw = viewW * tw;
    const vh = viewH * th;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;
    ctx.strokeRect(vx, vy, vw, vh);
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, vy, vw, vh);
  }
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
