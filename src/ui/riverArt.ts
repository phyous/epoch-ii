/**
 * Procedural river art (original): each river is one continuous channel along its
 * drainage flow (src/game/rivers.ts). A tile draws only the links it really has — the
 * reach down to its downstream neighbour and one reach up to each tributary — as smooth
 * cubic curves through edge midpoints, which are shared with the neighbour tile, so the
 * pieces meet with the same position, tangent and width. The channel is a dark bank,
 * a mid-blue body and a thin sky highlight, and grows from a thread at the spring to a
 * broad trunk that flares into the sea, where the sea tile draws a soft plume.
 *
 * Every piece is clipped to its own tile diamond so terrain chunks (renderer.ts) can
 * cache tiles independently; the renderer keeps one RiverGraph per river signature.
 */
import type { Tile } from '../game/types';
import type { TileMap } from '../game/geo';
import { tileAt } from '../game/geo';
import { RIVER_DIRS, bitDir, oppBit, type RiverGraph } from '../game/rivers';

type RGB = [number, number, number];
const BANK: RGB = [44, 60, 40];
const WATER: RGB = [54, 118, 170];
/** Silty fresh water spreading into the sea at a mouth. */
const SILT: RGB = [96, 158, 192];
const DEEP: RGB = [40, 96, 148];
const SHINE: RGB = [178, 220, 240];
const FOG: RGB = [14, 18, 30];

function col(c: RGB, a: number, fogged: boolean): string {
  let [r, g, b] = c;
  if (fogged) {
    const l = 0.3 * r + 0.59 * g + 0.11 * b;
    r = (r * 0.9 + l * 0.1) * 0.5 + FOG[0] * 0.5;
    g = (g * 0.9 + l * 0.1) * 0.5 + FOG[1] * 0.5;
    b = (b * 0.9 + l * 0.1) * 0.5 + FOG[2] * 0.5;
  }
  return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
}

/** Deterministic 0..1 per tile + salt. */
function hash01(x: number, y: number, salt: number): number {
  let h = Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(salt, 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Channel width (px at zoom 1) for a flow accumulation: a thread at the spring, broad trunks. */
export function riverWidth(acc: number): number {
  return Math.min(6.4, 1.5 + 1.3 * Math.log2(Math.max(1, acc)));
}

interface P {
  x: number;
  y: number;
}
/** Edge midpoint offsets (screen) for N E S W: top-right, bottom-right, bottom-left, top-left. */
function mid(d: number, tw: number, th: number): P {
  const sx = d === 0 || d === 1 ? 1 : -1;
  const sy = d === 1 || d === 2 ? 1 : -1;
  return { x: (sx * tw) / 4, y: (sy * th) / 4 };
}
/** Screen distance between two points (pixels, not tiles). */
const plen = (a: P, b: P): number => Math.hypot(b.x - a.x, b.y - a.y); // geo-ok: screen pixels
const norm = (p: P): P => {
  const l = Math.hypot(p.x, p.y) || 1;
  return { x: p.x / l, y: p.y / l };
};

/** A sampled ribbon: centre points and widths. */
interface Ribbon {
  pts: P[];
  ws: number[];
}

function cubic(a: P, b: P, c: P, d: P, w0: number, w1: number, ease: (t: number) => number, n: number, out: Ribbon): void {
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const u = 1 - t;
    out.pts.push({
      x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
      y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
    });
    out.ws.push(w0 + (w1 - w0) * ease(t));
  }
}

/** Outline polygon of a ribbon grown by `grow` px each side. */
function ribbonPath(ctx: CanvasRenderingContext2D, r: Ribbon, grow: number): void {
  const n = r.pts.length;
  const L: P[] = [];
  const R: P[] = [];
  for (let k = 0; k < n; k++) {
    const a = r.pts[Math.max(0, k - 1)]!;
    const b = r.pts[Math.min(n - 1, k + 1)]!;
    const t = norm({ x: b.x - a.x, y: b.y - a.y });
    const hw = r.ws[k]! / 2 + grow;
    const p = r.pts[k]!;
    L.push({ x: p.x - t.y * hw, y: p.y + t.x * hw });
    R.push({ x: p.x + t.y * hw, y: p.y - t.x * hw });
  }
  ctx.moveTo(L[0]!.x, L[0]!.y);
  for (let k = 1; k < n; k++) ctx.lineTo(L[k]!.x, L[k]!.y);
  for (let k = n - 1; k >= 0; k--) ctx.lineTo(R[k]!.x, R[k]!.y);
  ctx.closePath();
}

/**
 * Fill ribbons one by one (each outline and its round end caps as separate fills, so
 * overlapping pieces never cancel out under the winding rule). Colours are opaque, so
 * overlaps at confluences do not show.
 */
function fillRibbons(ctx: CanvasRenderingContext2D, rs: Ribbon[], grow: number, style: string, scale = 1): void {
  ctx.fillStyle = style;
  for (const r0 of rs) {
    const r = scale === 1 ? r0 : { pts: r0.pts, ws: r0.ws.map((w) => w * scale) };
    ctx.beginPath();
    ribbonPath(ctx, r, grow);
    ctx.fill();
    // Round ends so a spring or a confluence never shows a square cut.
    for (const k of [0, r.pts.length - 1]) {
      const p = r.pts[k]!;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r.ws[k]! / 2 + grow, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function clipDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, tw: number, th: number, grow = 0.6): void {
  const gx = tw / 2 + grow;
  const gy = th / 2 + grow;
  ctx.beginPath();
  ctx.moveTo(x, y - gy);
  ctx.lineTo(x + gx, y);
  ctx.lineTo(x, y + gy);
  ctx.lineTo(x - gx, y);
  ctx.closePath();
  ctx.clip();
}

const lin = (t: number) => t;
const easeIn = (t: number) => t * t;

/**
 * Draw the river channel of one land tile centred at (x, y). `g` must be the graph of
 * `map` (indices y * width + x).
 */
export function drawRiverTile(
  ctx: CanvasRenderingContext2D,
  map: TileMap,
  g: RiverGraph,
  tile: Tile,
  x: number,
  y: number,
  tw: number,
  th: number,
  fogged: boolean
): void {
  const W = g.width;
  const i = tile.y * W + tile.x;
  if (i < 0 || i >= g.acc.length || !g.acc[i]) return;
  const z = tw / 64;
  const C: P = { x, y };
  const wT = riverWidth(g.acc[i]!) * z;
  const down = bitDir(g.flow[i]!);
  // Tributaries: neighbours whose flow comes into this tile.
  const ups: { d: number; w: number; acc: number }[] = [];
  for (let d = 0; d < 4; d++) {
    const bit = 1 << d;
    if (!(g.mask[i]! & bit) || d === down) continue;
    const n = tileAt(map, tile.x + RIVER_DIRS[d]!.dx, tile.y + RIVER_DIRS[d]!.dy);
    if (!n) continue;
    const j = n.y * W + n.x;
    if (g.flow[j] !== oppBit(bit)) continue;
    ups.push({ d, w: riverWidth(g.acc[j]!) * z, acc: g.acc[j]! });
  }
  ups.sort((a, b) => b.acc - a.acc || a.d - b.d);
  const main = ups[0];
  const at = (d: number): P => {
    const m = mid(d, tw, th);
    return { x: C.x + m.x, y: C.y + m.y };
  };
  const P3 = down >= 0 ? at(down) : null;
  const P0 = main ? at(main.d) : null;
  // Flow direction through the tile's node point.
  const t = norm(P3 && P0 ? { x: P3.x - P0.x, y: P3.y - P0.y } : P3 ? { x: P3.x - C.x, y: P3.y - C.y } : P0 ? { x: C.x - P0.x, y: C.y - P0.y } : { x: 1, y: 0.5 });
  const nrm = { x: -t.y, y: t.x };
  // Node: pulled into the inside of a bend, nudged sideways a little so straight runs
  // meander (deterministic per tile).
  const span = Math.hypot(tw, th) / 4;
  // Alternate sides tile by tile (x + y parity flips along any run), so a straight
  // reach swings gently left-right-left like a meandering lowland river.
  const straight = !!(P3 && P0 && main && (main.d + 2) % 4 === down);
  const side = (tile.x + tile.y) & 1 ? 1 : -1;
  const jit = side * (0.2 + 0.16 * hash01(tile.x, tile.y, 7)) * span * (straight || !P0 ? 1 : 0.35);
  const bend = P3 && P0 ? { x: ((P0.x + P3.x) / 2 - C.x) * 0.4, y: ((P0.y + P3.y) / 2 - C.y) * 0.4 } : { x: 0, y: 0 };
  const M: P = { x: C.x + bend.x + nrm.x * jit, y: C.y + bend.y + nrm.y * jit };
  const mouth = g.mouth[i] === 1;
  const ext = wT * 0.5 + 2 * z;

  const ribbons: Ribbon[] = [];
  const N = Math.max(6, Math.min(14, Math.round(tw / 7)));
  // Downstream reach: node → shared edge midpoint (flaring at a river mouth).
  if (P3) {
    const out = norm({ x: P3.x - C.x, y: P3.y - C.y });
    const L = plen(P3, M) * 0.45;
    const r: Ribbon = { pts: [], ws: [] };
    const wEnd = mouth ? wT * 1.9 + 2 * z : wT;
    cubic(M, { x: M.x + t.x * L, y: M.y + t.y * L }, { x: P3.x - out.x * L, y: P3.y - out.y * L }, P3, wT, wEnd, mouth ? easeIn : lin, N, r);
    const e = mouth ? ext * 1.3 : ext;
    r.pts.push({ x: P3.x + out.x * e, y: P3.y + out.y * e });
    r.ws.push(mouth ? wEnd * 1.35 : wEnd);
    ribbons.push(r);
  }
  // Upstream reaches: each tributary's edge midpoint → node, joining along the flow.
  for (const u of ups) {
    const A = at(u.d);
    const inn = norm({ x: C.x - A.x, y: C.y - A.y });
    const L = plen(M, A) * 0.45;
    const r: Ribbon = { pts: [{ x: A.x - inn.x * ext, y: A.y - inn.y * ext }], ws: [u.w] };
    const w1 = u === main ? wT : Math.min(u.w, wT);
    cubic(A, { x: A.x + inn.x * L, y: A.y + inn.y * L }, { x: M.x - t.x * L, y: M.y - t.y * L }, M, u.w, w1, lin, N, r);
    ribbons.push(r);
  }
  // Spring: a thread rising a little upstream of the node.
  if (!ups.length) {
    const len = span * (0.55 + hash01(tile.x, tile.y, 3) * 0.3);
    const S = { x: M.x - t.x * len + nrm.x * jit * 0.6, y: M.y - t.y * len + nrm.y * jit * 0.6 };
    const r: Ribbon = { pts: [], ws: [] };
    cubic(S, { x: S.x + t.x * len * 0.4, y: S.y + t.y * len * 0.4 }, { x: M.x - t.x * len * 0.4, y: M.y - t.y * len * 0.4 }, M, wT * 0.45, wT, lin, Math.max(4, N >> 1), r);
    ribbons.push(r);
  }

  // Banks are clipped to the exact diamond, so a neighbour's bank never crosses the
  // stream where two tiles' reaches meet.
  ctx.save();
  clipDiamond(ctx, x, y, tw, th, 0);
  const bank = Math.max(0.7, 1.15 * z);
  const pond = (grow: number, style: string) => {
    if (P3) return;
    // Inland sink (a hand-painted river that ends in the field): a small pond.
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.ellipse(M.x, M.y, wT * 1.6 + grow, wT * 0.9 + grow, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  fillRibbons(ctx, ribbons, bank, col(BANK, 1, fogged));
  pond(bank, col(BANK, 1, fogged));
  ctx.restore();
  // Water is not clipped: each reach runs a little past the shared edge midpoint along
  // the same curve, so it also covers the tree tops a tile in front raises into the one
  // behind (feature sprites are drawn per tile, before its river).
  ctx.save();
  fillRibbons(ctx, ribbons, 0, col(WATER, 1, fogged));
  pond(0, col(WATER, 1, fogged));
  // Deeper mid-channel on broad reaches, then the sky glint along the near-bank side.
  if (wT >= 4 * z) fillRibbons(ctx, ribbons, 0, col(DEEP, 1, fogged), 0.4);
  if (wT >= 2.4 * z) {
    ctx.beginPath();
    for (const r of ribbons) {
      const n = r.pts.length;
      for (let k = 0; k < n; k++) {
        const a = r.pts[Math.max(0, k - 1)]!;
        const b = r.pts[Math.min(n - 1, k + 1)]!;
        const tt = norm({ x: b.x - a.x, y: b.y - a.y });
        // Offset toward the upper side of the channel (light from the north-west).
        const s = tt.x >= 0 ? 1 : -1;
        const o = r.ws[k]! * 0.22;
        const px = r.pts[k]!.x + tt.y * o * s;
        const py = r.pts[k]!.y - tt.x * o * s;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.strokeStyle = col(SHINE, 0.6, fogged);
    ctx.lineWidth = Math.max(0.7, wT * 0.18);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Sea / lake tile: a soft freshwater plume where a river mouth meets it, so the channel
 * blends into the coast instead of stopping at the shoreline.
 */
export function drawRiverPlumes(
  ctx: CanvasRenderingContext2D,
  map: TileMap,
  g: RiverGraph,
  tile: Tile,
  x: number,
  y: number,
  tw: number,
  th: number,
  fogged: boolean
): void {
  const W = g.width;
  let any = false;
  for (let d = 0; d < 4; d++) {
    const n = tileAt(map, tile.x + RIVER_DIRS[d]!.dx, tile.y + RIVER_DIRS[d]!.dy);
    if (!n || !n.river || n.terrain === 'ocean') continue;
    const j = n.y * W + n.x;
    if (!g.mouth[j] || g.flow[j] !== oppBit(1 << d)) continue;
    if (!any) {
      ctx.save();
      clipDiamond(ctx, x, y, tw, th);
      any = true;
    }
    const m = mid(d, tw, th);
    const P = { x: x + m.x, y: y + m.y };
    const inn = norm({ x: -m.x, y: -m.y });
    const z = tw / 64;
    const wN = riverWidth(g.acc[j]!) * z;
    // The channel runs on into the sea, spreading and fading (same flare as the land side).
    const w0 = (wN * 1.9 + 2 * z) * 1.2;
    const len = Math.hypot(tw, th) * 0.17;
    const end = { x: P.x + inn.x * len, y: P.y + inn.y * len };
    const r: Ribbon = { pts: [], ws: [] };
    cubic(P, { x: P.x + inn.x * len * 0.33, y: P.y + inn.y * len * 0.33 }, { x: P.x + inn.x * len * 0.66, y: P.y + inn.y * len * 0.66 }, end, w0, w0 * 2.6, lin, 6, r);
    const grad = ctx.createLinearGradient(P.x, P.y, end.x, end.y);
    grad.addColorStop(0, col(WATER, 0.8, fogged));
    grad.addColorStop(0.35, col(SILT, 0.45, fogged));
    grad.addColorStop(1, col(SILT, 0, fogged));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ribbonPath(ctx, r, 0);
    ctx.fill();
    // Soft glow so the plume has no hard sides.
    const R = w0 * 1.3 + tw * 0.08;
    const glow = ctx.createRadialGradient(P.x, P.y, 0, P.x, P.y, R);
    glow.addColorStop(0, col(SILT, 0.55, fogged));
    glow.addColorStop(1, col(SILT, 0, fogged));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(P.x, P.y, R, 0, Math.PI * 2);
    ctx.fill();
  }
  if (any) ctx.restore();
}
