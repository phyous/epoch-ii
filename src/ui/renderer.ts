import type { Game } from '../game/game';
import { CIVS, UNIT_TYPES, cityRoofColumn } from '../game/types';
import type { AssetPack } from './assets';
import { unitFrameIndex } from './assets';

export const TILE_W = 64;
export const TILE_H = 32;

export class MapRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  assets: AssetPack;
  hoverX = -1;
  hoverY = -1;

  constructor(canvas: HTMLCanvasElement, assets: AssetPack) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.ctx.imageSmoothingEnabled = false;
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
    const { ctx, canvas, assets } = this;
    const w = canvas.width;
    const h = canvas.height;
    ctx.imageSmoothingEnabled = false;

    // Sky / void
    const grd = ctx.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#0c1220');
    grd.addColorStop(1, '#1a2438');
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
    const minX = Math.max(0, Math.floor(game.cameraX - 20));
    const maxX = Math.min(game.map.width - 1, Math.ceil(game.cameraX + 20));
    const minY = Math.max(0, Math.floor(game.cameraY - 20));
    const maxY = Math.min(game.map.height - 1, Math.ceil(game.cameraY + 20));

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

      // Improvements: irrig/mine/farmland → road/rail → fortress (sheet 320×32)
      if (tile.improvement === 'irrigation' || tile.improvement === 'farmland') {
        ctx.drawImage(assets.improvements, 0, 0, 64, 32, dx, dy, tw, th);
        if (tile.improvement === 'farmland') {
          ctx.fillStyle = 'rgba(220, 188, 96, 0.18)';
          ctx.beginPath();
          ctx.moveTo(scr.x, scr.y - th / 2);
          ctx.lineTo(scr.x + tw / 2, scr.y);
          ctx.lineTo(scr.x, scr.y + th / 2);
          ctx.lineTo(scr.x - tw / 2, scr.y);
          ctx.closePath();
          ctx.fill();
        }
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
        ctx.fillStyle = 'rgba(40,40,40,0.7)';
        ctx.beginPath();
        ctx.arc(scr.x, scr.y - th * 0.15, 4 * zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(80,80,80,0.45)';
        ctx.beginPath();
        ctx.arc(scr.x + 3 * zoom, scr.y - th * 0.35, 5 * zoom, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!tile.visible[pid]) {
        ctx.globalAlpha = 0.55;
        ctx.drawImage(assets.fog, dx, dy, tw, th);
        ctx.globalAlpha = 1;
      }

      // Selection / hover
      if (x === this.hoverX && y === this.hoverY) {
        ctx.strokeStyle = 'rgba(255, 220, 100, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(scr.x, scr.y - th / 2);
        ctx.lineTo(scr.x + tw / 2, scr.y);
        ctx.lineTo(scr.x, scr.y + th / 2);
        ctx.lineTo(scr.x - tw / 2, scr.y);
        ctx.closePath();
        ctx.stroke();
      }
    }

    // Cities
    for (const city of game.cities) {
      const tile = game.map.tiles[city.y]![city.x]!;
      if (!tile.explored[pid]) continue;
      const scr = this.tileToScreen(
        city.x,
        city.y,
        game.cameraX,
        game.cameraY,
        zoom,
        cx,
        cy
      );
      const tier = Math.min(3, Math.floor((city.size - 1) / 3));
      const fw = assets.cityMeta.frameW;
      const fh = assets.cityMeta.frameH;
      // City atlas has 4 roof tint columns; cycle by civId % 4
      const sx = cityRoofColumn(city.civId, assets.cityMeta.civs) * fw;
      const sy = tier * fh;
      const dw = fw * zoom * 1.05;
      const dh = fh * zoom * 1.05;
      ctx.drawImage(
        assets.cities,
        sx,
        sy,
        fw,
        fh,
        scr.x - dw / 2,
        scr.y - dh * 0.75,
        dw,
        dh
      );

      // Name plate
      if (tile.visible[pid] || city.civId === pid) {
        const civ = CIVS[city.civId]!;
        ctx.font = `bold ${Math.max(10, 11 * zoom)}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        const label = `${city.name} (${city.size})`;
        const twm = ctx.measureText(label).width;
        ctx.fillRect(scr.x - twm / 2 - 4, scr.y + 4, twm + 8, 14);
        ctx.fillStyle = civ.color;
        ctx.fillText(label, scr.x, scr.y + 15);
      }
    }

    // Units
    for (const unit of game.units) {
      const tile = game.map.tiles[unit.y]![unit.x]!;
      if (!tile.visible[pid] && unit.civId !== pid) continue;
      if (!tile.explored[pid]) continue;
      const scr = this.tileToScreen(
        unit.x,
        unit.y,
        game.cameraX,
        game.cameraY,
        zoom,
        cx,
        cy
      );
      const idx = unitFrameIndex(unit.typeId, assets.unitMeta);
      const col = idx % assets.unitMeta.cols;
      const row = (idx / assets.unitMeta.cols) | 0;
      const fw = assets.unitMeta.frameW;
      const fh = assets.unitMeta.frameH;
      const dw = fw * zoom * 1.35;
      const dh = fh * zoom * 1.35;

      // Civ color badge under unit
      const civ = CIVS[unit.civId]!;
      ctx.fillStyle = civ.color;
      ctx.beginPath();
      ctx.ellipse(scr.x, scr.y + 4 * zoom, 10 * zoom, 5 * zoom, 0, 0, Math.PI * 2);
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

      if (unit.id === game.selectedUnitId) {
        ctx.strokeStyle = '#ffe066';
        ctx.lineWidth = 2;
        ctx.strokeRect(scr.x - dw / 2, scr.y - dh + 6 * zoom, dw, dh);
      }

      if (unit.fortified) {
        ctx.fillStyle = 'rgba(200,200,255,0.5)';
        ctx.fillRect(scr.x - 6, scr.y - dh + 4, 12, 4);
      }

      // HP bar if damaged
      if (unit.hp < unit.maxHp) {
        const pct = unit.hp / unit.maxHp;
        ctx.fillStyle = '#333';
        ctx.fillRect(scr.x - 12, scr.y + 8, 24, 3);
        ctx.fillStyle = pct > 0.5 ? '#4d4' : pct > 0.25 ? '#cc4' : '#c44';
        ctx.fillRect(scr.x - 12, scr.y + 8, 24 * pct, 3);
      }
    }

    void margin;
    void UNIT_TYPES;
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
    // Camera rect
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      (game.cameraX - 8) * tw,
      (game.cameraY - 6) * th,
      16 * tw,
      12 * th
    );
  }
}
