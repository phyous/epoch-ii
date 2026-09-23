import type { Game } from '../game/game';
import { CIVS, UNIT_TYPES, cityRoofColumn, activeSpecial, type Tile } from '../game/types';
import type { AssetPack } from './assets';
import { unitFrameIndex } from './assets';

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

  constructor(canvas: HTMLCanvasElement, assets: AssetPack) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.ctx.imageSmoothingEnabled = false;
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

    for (const { x, y } of order) {
      const tile = game.map.tiles[y]![x]!;
      const scr = this.tileToScreen(x, y, game.cameraX, game.cameraY, zoom, cx, cy);
      const dx = scr.x - tw / 2;
      const dy = scr.y - th / 2;
      if (dx > w || dy > h || dx + tw < 0 || dy + th * 3 < 0) continue;

      if (!tile.explored[pid]) {
        ctx.drawImage(assets.unexplored, dx, dy, tw, th);
        continue;
      }

      // Base biome (legacy 'river' terrain → grassland underlay)
      const baseTerrain =
        tile.terrain === 'river' ? 'grassland' : tile.terrain;
      const img = assets.terrain[baseTerrain] ?? assets.terrain.grassland;
      ctx.drawImage(img, dx, dy, tw, th);

      // River overlay from neighbor bitmask
      const riverMask =
        tile.riverMask ||
        (tile.river ? 4 : 0); /* fallback stub if mask missing */
      if (tile.river && riverMask > 0 && assets.riverSheet) {
        const fw = assets.riverMeta.frameW;
        const fh = assets.riverMeta.frameH;
        const col = riverMask % assets.riverMeta.cols;
        const row = (riverMask / assets.riverMeta.cols) | 0;
        ctx.drawImage(
          assets.riverSheet,
          col * fw,
          row * fh,
          fw,
          fh,
          dx,
          dy,
          tw,
          th
        );
      }

      // Improvements strip 448×32: irrig@0 mine@64 fortress@128 road@192 rail@256 farmland@320 pollution@384
      if (tile.improvement === 'irrigation') {
        ctx.drawImage(assets.improvements, 0, 0, 64, 32, dx, dy, tw, th);
      } else if (tile.improvement === 'farmland') {
        ctx.drawImage(assets.improvements, 320, 0, 64, 32, dx, dy, tw, th);
      } else if (tile.improvement === 'mine') {
        ctx.drawImage(assets.improvements, 64, 0, 64, 32, dx, dy, tw, th);
      }
      if (tile.rail) {
        ctx.drawImage(assets.improvements, 256, 0, 64, 32, dx, dy, tw, th);
      } else if (tile.road) {
        ctx.drawImage(assets.improvements, 192, 0, 64, 32, dx, dy, tw, th);
      }
      if (tile.improvement === 'fortress') {
        ctx.drawImage(assets.improvements, 128, 0, 64, 32, dx, dy, tw, th);
      }
      if (tile.pollution) {
        ctx.drawImage(assets.improvements, 384, 0, 64, 32, dx, dy, tw, th);
      }
      // Special resource icon (content pack).
      this.drawSpecial(ctx, tile, scr.x, scr.y, zoom);
      // Tribal village (engine may add `tile.hut`); guarded so either schema compiles.
      if ((tile as { hut?: boolean }).hut) {
        this.drawHut(ctx, scr.x, scr.y, zoom);
      }

      if (!tile.visible[pid]) {
        ctx.globalAlpha = 0.4;
        ctx.drawImage(assets.fog, dx, dy, tw, th);
        ctx.globalAlpha = 1;
      }

      // Hover: soft GOLD_DIM iso outline (occupancy cue; not a fake ×N)
      if (x === this.hoverX && y === this.hoverY) {
        this.strokeIsoDiamond(ctx, scr.x, scr.y, tw, th, '#DCBC60', 1.5, 0.55);
      }
      if (x === this.inspectX && y === this.inspectY) {
        this.strokeIsoDiamond(ctx, scr.x, scr.y, tw, th, '#E4D09E', 2.5, 0.95);
      }
    }

    // Move / attack destination tints (selected unit)
    this.drawMoveHints(game, cx, cy, zoom, tw, th);

    // Cities (sprites under units so roofs peek through stacks)
    for (const city of game.cities) {
      const tile = game.map.tiles[city.y]![city.x]!;
      if (!tile.explored[pid]) continue;
      const scr = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      const tier = Math.min(3, Math.floor((city.size - 1) / 3));
      const fw = assets.cityMeta.frameW;
      const fh = assets.cityMeta.frameH;
      const sx = cityRoofColumn(city.civId, assets.cityMeta.civs) * fw;
      const sy = tier * fh;
      const dw = fw * zoom * 1.05;
      const dh = fh * zoom * 1.05;
      // Slight upward bias so roofs remain visible under stacks
      ctx.drawImage(
        assets.cities,
        sx,
        sy,
        fw,
        fh,
        scr.x - dw / 2,
        scr.y - dh * 0.82,
        dw,
        dh
      );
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
        const idx = unitFrameIndex(unit.typeId, assets.unitMeta);
        const col = idx % assets.unitMeta.cols;
        const row = (idx / assets.unitMeta.cols) | 0;
        const fw = assets.unitMeta.frameW;
        const fh = assets.unitMeta.frameH;
        const dw = fw * zoom * 1.1;
        const dh = fh * zoom * 1.1;

        // Selected crisp + front; companions ≥0.7 so mid-zoom silhouettes stay countable
        ctx.globalAlpha = n > 1 && unit.id !== game.selectedUnitId ? 0.7 : 1;
        const civ = CIVS[unit.civId]!;
        ctx.fillStyle = civ.color;
        ctx.beginPath();
        ctx.ellipse(scr.x, scr.y + 4 * zoom, 9 * zoom, 4.5 * zoom, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.drawImage(
          assets.units,
          col * fw,
          row * fh,
          fw,
          fh,
          scr.x - dw / 2,
          scr.y - dh + 6 * zoom,
          dw,
          dh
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
            scr.y - dh + 2 * zoom,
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
        }
      });

      if (n > 1) {
        const fanHalf = ((n - 1) / 2) * (6.5 * zoom);
        const unitTop = scr0.y - assets.unitMeta.frameH * zoom * 1.1 + 6 * zoom;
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
    // UX-CITY-SIZE: `Name · sz N` — · sz in GOLD_DIM; size numeral + name in civ color
    const cityLabelAnchor = new Map<string, { right: number; top: number }>();
    this.lastCityLabels = [];
    for (const city of game.cities) {
      const tile = game.map.tiles[city.y]![city.x]!;
      if (!tile.explored[pid]) continue;
      if (!(tile.visible[pid] || city.civId === pid)) continue;
      const scr = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      const civ = CIVS[city.civId]!;
      ctx.font = `bold ${Math.max(10, 11 * zoom)}px "Segoe UI", sans-serif`;
      ctx.textBaseline = 'alphabetic';
      const label = formatCitySizeLabel(city.name, city.size);
      const namePart = city.name;
      const midPart = ' · sz ';
      const sizePart = String(city.size);
      const twm = ctx.measureText(label).width;
      const plateX = scr.x - twm / 2 - 4;
      const plateY = scr.y + 6;
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(plateX, plateY, twm + 8, 15);
      ctx.strokeStyle = GOLD_DIM;
      ctx.lineWidth = 1;
      ctx.strokeRect(plateX, plateY, twm + 8, 15);
      // Segmented draw: name + size numeral civ color; ` · sz ` dim gold
      let tx = scr.x - twm / 2;
      const ty = scr.y + 17;
      ctx.textAlign = 'left';
      ctx.fillStyle = civ.color;
      ctx.fillText(namePart, tx, ty);
      tx += ctx.measureText(namePart).width;
      ctx.fillStyle = GOLD_DIM;
      ctx.fillText(midPart, tx, ty);
      tx += ctx.measureText(midPart).width;
      ctx.fillStyle = civ.color;
      ctx.fillText(sizePart, tx, ty);
      cityLabelAnchor.set(`${city.x},${city.y}`, {
        right: plateX + twm + 8,
        top: plateY,
      });
      this.lastCityLabels.push({
        name: city.name,
        size: city.size,
        label,
        x: plateX,
        y: plateY,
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
      ctx.font = `bold ${Math.max(11, 12 * zoom)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const bw = Math.ceil(ctx.measureText(badge).width) + 10;
      const bh = 16;
      const bx = Math.max(2, Math.min(w - bw - 2, ax));
      const by = Math.max(2, Math.min(h - bh - 2, ay));
      ctx.fillStyle = 'rgba(20, 16, 12, 0.96)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = '#FFF0B8';
      ctx.fillText(badge, bx + 5, by + 12);
      this.lastStackBadges.push({ count: item.count, label: badge, x: bx, y: by });
    }

    // FEAT-GOTO: path preview + destination marker (canvas only, original palette)
    this.drawGotoOverlays(game, pid, cx, cy, zoom, tw, th, GOLD, GOLD_DIM, OUTLINE);
    this.drawPreviewPath(game, cx, cy, zoom, tw, th, OUTLINE);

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
    const d = s * zoom * 1.15;
    ctx.drawImage(img, idx * s, 0, s, s, sx - 20 * zoom - d / 2, sy - 2 * zoom - d / 2, d, d);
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
   * Screen-space hit test. Name tags and city sprites beat unit/combat targets.
   */
  hitTest(
    sx: number,
    sy: number,
    game: Game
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

    // 1) City name labels (topmost)
    for (const city of game.cities) {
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
      const fw = this.assets.unitMeta.frameW;
      const fh = this.assets.unitMeta.frameH;
      const dw = fw * zoom * 1.1;
      const dh = fh * zoom * 1.1;
      for (let i = n - 1; i >= 0; i--) {
        const unit = stack[i]!;
        const fan = n <= 1 ? 0 : (i - (n - 1) / 2) * (6.5 * zoom);
        const scr = { x: scr0.x + fan, y: scr0.y - Math.abs(fan) * 0.15 };
        const left = scr.x - dw / 2;
        const top = scr.y - dh + 6 * zoom;
        if (sx >= left && sx <= left + dw && sy >= top && sy <= top + dh) {
          return { kind: 'unit', x: unit.x, y: unit.y, unitId: unit.id };
        }
      }
    }

    // 3) City sprites
    for (const city of game.cities) {
      const tile = game.map.tiles[city.y]![city.x]!;
      if (!tile.explored[pid]) continue;
      const scr = this.tileToScreen(city.x, city.y, game.cameraX, game.cameraY, zoom, cx, cy);
      const fw = this.assets.cityMeta.frameW;
      const fh = this.assets.cityMeta.frameH;
      const dw = fw * zoom * 1.05;
      const dh = fh * zoom * 1.05;
      const left = scr.x - dw / 2;
      const top = scr.y - dh * 0.82;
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
