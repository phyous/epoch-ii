/**
 * City View (A4 CSC-16 "View button", PRES-09 "City View animation"; Civ II's City View).
 *
 * A window over the city screen showing the city as a small isometric diorama: houses that
 * grow in number with its size, each improvement as a little building, wonders as big
 * landmarks, walls round the town, the sea / river / hills / mountains from the city's tile
 * and neighbours, all in the city's era style (src/game/cityStyle.ts). Smoke, steam, water
 * glints, walkers and wonder sparkles animate (off under reduced motion).
 *
 * Layout: src/ui/cityViewLayout.ts (pure, seeded by the city); art: src/ui/cityViewArt.ts
 * (pure raster). Hover or tap a building (or its chip) to name it.
 *
 * Hooks: the "View" button on the city screen (cityViewButtonHtml + bindCityViewButton) and
 * View ▸ City View (src/ui/commands.ts).
 */
import './cityView.css';
import type { App } from './app';
import type { Game } from '../game/game';
import type { City } from '../game/types';
import { CIVS } from '../game/types';
import { tileAt } from '../game/geo';
import { cityStyleOf, CITY_STYLE_LABELS, type CityStyle } from '../game/cityStyle';
import { layoutCityView, type Biome, type CityViewInput, type WaterSide } from './cityViewLayout';
import { renderCityView, animateCityView, CV_W, CV_H, type CvScene } from './cityViewArt';
import { playExit, watchEnter } from './motion';
import { glyph } from './glyphs';
import { sfxUiCancel, sfxUiClick, sfxUiOpenModal } from '../game/sound';

function esc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The "View" button for the city screen. */
export function cityViewButtonHtml(): string {
  return `<button type="button" class="btn btn--sm btn--secondary cv-open" data-testid="btn-city-view" title="City View: see the town and its buildings">View</button>`;
}

/** Wire the View button inside `root` (the city screen) to open the City View for `city`. */
export function bindCityViewButton(app: App, root: HTMLElement, city: City): void {
  const b = root.querySelector<HTMLButtonElement>('[data-testid="btn-city-view"]');
  b?.addEventListener('click', () => {
    sfxUiClick();
    showCityView(app, city.id);
  });
}

/** City the View ▸ City View command opens: the open / selected city, else the unit's, else the capital. */
export function cityViewTarget(app: App): City | null {
  const g = app.game;
  if (!g) return null;
  const pid = g.config.playerCivId;
  const sel = g.selectedCity?.();
  if (sel) return sel;
  const u = g.units.find((x) => x.id === g.selectedUnitId);
  const here = u ? g.cities.find((c) => c.x === u.x && c.y === u.y) : undefined;
  if (here) return here;
  const own = g.cities.filter((c) => c.civId === pid);
  return own.find((c) => c.buildings.includes('palace')) ?? own[0] ?? null;
}

/** Surroundings of a city tile (sea side, river, biome, hills, mountains, forest). */
export function cityViewContext(g: Game, city: City): Omit<CityViewInput, 'cityId' | 'name' | 'size' | 'buildings' | 'style'> {
  const here = tileAt(g.map, city.x, city.y);
  let sx = 0;
  let sy = 0;
  let sea = 0;
  let forest = 0;
  let mountains = false;
  const count: Record<string, number> = {};
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const t = tileAt(g.map, city.x + dx, city.y + dy);
      if (!t) continue;
      const near = Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
      if (t.terrain === 'mountains') mountains = true;
      if (!near || (dx === 0 && dy === 0 && t.terrain === 'ocean')) continue;
      if (t.terrain === 'ocean') {
        sea++;
        sx += dx;
        sy += dy;
        continue;
      }
      if (t.terrain === 'forest' || t.terrain === 'jungle') forest++;
      count[t.terrain] = (count[t.terrain] ?? 0) + 1;
    }
  let water: WaterSide | null = null;
  if (sea > 0) water = Math.abs(sx) >= Math.abs(sy) ? (sx > 0 ? 'e' : sx < 0 ? 'w' : sy >= 0 ? 's' : 'n') : sy > 0 ? 's' : 'n';
  const t0 = here?.terrain ?? 'grassland';
  const vote = (k: string) => (count[k] ?? 0) + (t0 === k ? 2 : 0);
  let biome: Biome = 'grass';
  if (vote('desert') >= 3) biome = 'desert';
  else if (vote('tundra') + vote('glacier') >= 3) biome = 'tundra';
  else if (vote('jungle') >= 3) biome = 'jungle';
  else if (vote('swamp') >= 3) biome = 'swamp';
  else if (vote('plains') > vote('grassland')) biome = 'plains';
  return {
    water,
    river: !!here?.river,
    biome,
    hills: t0 === 'hills',
    mountains,
    forest: Math.min(1, forest / 8),
  };
}

interface ViewState {
  scene: CvScene;
  style: CityStyle;
  k: number;
  zoom: boolean;
  hover: number;
  pinned: number;
  t: number;
  raf: number;
  last: number;
  edges: Map<number, number[]>;
}

const reduced = (): boolean =>
  document.documentElement.classList.contains('reduce-motion') || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/** Open the City View window for a city (defaults to the selected city). */
export function showCityView(app: App, cityId?: number): void {
  const g = app.game;
  if (!g) return;
  const city = cityId != null ? g.cities.find((c) => c.id === cityId) : cityViewTarget(app);
  if (!city) return;
  app.root.querySelector('.cv-layer')?.remove();

  const civ = g.civs[city.civId];
  const style: CityStyle = civ ? cityStyleOf(g.config, civ) : 'classical';
  const ctxInfo = cityViewContext(g, city);
  const layout = layoutCityView({ cityId: city.id, name: city.name, size: city.size, buildings: [...city.buildings], style, ...ctxInfo });
  const scene = renderCityView(layout, {
    style,
    biome: ctxInfo.biome,
    team: CIVS[city.civId]?.color ?? '#3b67d1',
    size: city.size,
    mountains: ctxInfo.mountains,
    hills: ctxInfo.hills,
    water: ctxInfo.water,
  });

  const wonders = scene.items.map((it, i) => ({ it, i })).filter((x) => x.it.kind === 'wonder');
  const improvements = scene.items.map((it, i) => ({ it, i })).filter((x) => x.it.kind === 'improvement');
  const bits = [
    `${CITY_STYLE_LABELS[style]} style`,
    `Size ${city.size}`,
    ctxInfo.water ? 'coastal' : '',
    ctxInfo.river ? 'on a river' : '',
    ctxInfo.hills ? 'on hills' : '',
    layout.walls ? 'walled' : '',
  ].filter(Boolean);
  const chip = (x: { it: CvScene['items'][number]; i: number }) =>
    `<li><button type="button" class="cv-chip${x.it.kind === 'wonder' ? ' cv-chip--wonder' : ''}" data-cv-item="${x.i}" data-testid="cv-item-${esc(x.it.id)}">${x.it.kind === 'wonder' ? glyph('star') : ''}<span>${esc(x.it.name)}</span></button></li>`;

  const prevFocus = document.activeElement as HTMLElement | null;
  const layer = document.createElement('div');
  layer.className = 'confirm-layer cv-layer hidden';
  layer.dataset.testid = 'city-view-layer';
  layer.innerHTML = `
    <div class="modal cv-win" role="dialog" aria-modal="true" aria-label="City View: ${esc(city.name)}" data-testid="city-view" data-style="${style}">
      ${app.modalTitlebar(esc(city.name), `City View · ${esc(CITY_STYLE_LABELS[style])}`, 'btn-city-view-close')}
      <div class="cv-body">
        <div class="cv-stage" data-testid="city-view-stage">
          <div class="cv-canvas-wrap">
            <canvas class="cv-canvas" width="${CV_W}" height="${CV_H}" data-testid="city-view-canvas" role="img" aria-label="${esc(`${city.name}: ${[...wonders, ...improvements].map((x) => x.it.name).join(', ') || 'houses'}`)}"></canvas>
            <div class="cv-tip" data-testid="city-view-tip" role="status" hidden></div>
          </div>
          <button type="button" class="btn btn--sm btn--ghost cv-zoom" data-testid="city-view-zoom" aria-pressed="false" title="Zoom in">${glyph('zoomin')}<span>Zoom</span></button>
        </div>
        <div class="cv-side">
          <p class="cv-caption" data-testid="city-view-caption">${esc(bits.join(' · '))}</p>
          ${
            wonders.length
              ? `<section class="cv-group"><h3 class="cv-h">Wonders</h3><ul class="cv-chips" data-testid="city-view-wonders">${wonders.map(chip).join('')}</ul></section>`
              : ''
          }
          <section class="cv-group"><h3 class="cv-h">Improvements</h3>${
            improvements.length
              ? `<ul class="cv-chips" data-testid="city-view-improvements">${improvements.map(chip).join('')}</ul>`
              : `<p class="cv-empty" data-testid="city-view-none">No improvements yet: only homes and fields.</p>`
          }</section>
          <p class="cv-hint">${app.isCompact() ? 'Tap' : 'Point at'} a building to name it.</p>
        </div>
      </div>
    </div>`;
  app.root.appendChild(layer);
  sfxUiOpenModal();

  const canvas = layer.querySelector<HTMLCanvasElement>('canvas')!;
  const wrap = layer.querySelector<HTMLElement>('.cv-canvas-wrap')!;
  const stage = layer.querySelector<HTMLElement>('.cv-stage')!;
  const tip = layer.querySelector<HTMLElement>('.cv-tip')!;
  const zoomBtn = layer.querySelector<HTMLButtonElement>('[data-testid="city-view-zoom"]')!;
  // Test hook (e2e): the painted scene, so a spec can point at an exact building pixel.
  (canvas as HTMLCanvasElement & { cvScene?: CvScene }).cvScene = scene;
  const ctx2 = canvas.getContext('2d');
  const img = ctx2 ? ctx2.createImageData(CV_W, CV_H) : null;
  const st: ViewState = { scene, style, k: 1, zoom: false, hover: -1, pinned: -1, t: 0, raf: 0, last: 0, edges: new Map() };

  const edgesOf = (idx: number): number[] => {
    const hit = st.edges.get(idx);
    if (hit) return hit;
    const out: number[] = [];
    const o = scene.owner;
    for (let y = 1; y < CV_H - 1; y++)
      for (let x = 1; x < CV_W - 1; x++) {
        const i = y * CV_W + x;
        if (o[i] === idx) continue;
        if (o[i - 1] === idx || o[i + 1] === idx || o[i - CV_W] === idx || o[i + CV_W] === idx) out.push(i);
      }
    st.edges.set(idx, out);
    return out;
  };

  const paint = () => {
    if (!ctx2 || !img) return;
    animateCityView(scene, img.data, st.t);
    const sel = st.pinned >= 0 ? st.pinned : st.hover;
    if (sel >= 0) {
      const d = img.data;
      for (const i of edgesOf(sel)) {
        d[i * 4] = 251;
        d[i * 4 + 1] = 222;
        d[i * 4 + 2] = 130;
        d[i * 4 + 3] = 255;
      }
    }
    ctx2.putImageData(img, 0, 0);
  };

  const size = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const side = vw >= 900;
    const availW = side ? Math.min(1180, vw - 64) - 300 : Math.min(vw, 760) - 24;
    const availH = side ? vh - 150 : Math.max(200, vh * 0.52);
    let k = Math.min(availW / CV_W, availH / CV_H, 4);
    if (k >= 2 && (window.devicePixelRatio || 1) < 2) k = Math.floor(k * 2) / 2;
    st.k = Math.max(0.8, k);
    const kk = st.zoom ? st.k * 2 : st.k;
    canvas.style.width = `${Math.round(CV_W * kk)}px`;
    canvas.style.height = `${Math.round(CV_H * kk)}px`;
    stage.style.setProperty('--cv-w', `${Math.round(CV_W * st.k)}px`);
    stage.style.setProperty('--cv-h', `${Math.round(CV_H * st.k)}px`);
    stage.classList.toggle('is-zoomed', st.zoom);
  };

  const kNow = () => canvas.getBoundingClientRect().width / CV_W || st.k;
  const showTip = (idx: number) => {
    if (idx < 0) {
      tip.hidden = true;
      return;
    }
    const it = scene.items[idx]!;
    const k = kNow();
    tip.innerHTML = `<b>${esc(it.name)}</b><span>${it.kind === 'wonder' ? 'Wonder of the World' : it.id === 'walls' ? 'Defence' : 'City improvement'}</span>`;
    tip.dataset.item = it.id;
    tip.hidden = false;
    const x = Math.max(8, Math.min(CV_W * k - 8, it.ax * k));
    tip.style.left = `${x}px`;
    tip.style.top = `${Math.max(4, it.ay * k - 6)}px`;
  };
  const setHover = (idx: number) => {
    if (idx === st.hover) return;
    st.hover = idx;
    layer.querySelectorAll('.cv-chip').forEach((c) => c.classList.toggle('is-on', Number((c as HTMLElement).dataset.cvItem) === (st.pinned >= 0 ? st.pinned : idx)));
    showTip(st.pinned >= 0 ? st.pinned : idx);
    if (reduced() || !st.raf) paint();
  };
  const pickAt = (ev: PointerEvent | MouseEvent): number => {
    const r = canvas.getBoundingClientRect();
    const x = Math.floor(((ev.clientX - r.left) / r.width) * CV_W);
    const y = Math.floor(((ev.clientY - r.top) / r.height) * CV_H);
    if (x < 0 || y < 0 || x >= CV_W || y >= CV_H) return -1;
    const o = scene.owner[y * CV_W + x]!;
    return o >= 0 ? o : -1;
  };
  canvas.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'touch') return;
    canvas.style.cursor = pickAt(ev) >= 0 ? 'pointer' : '';
    if (st.pinned < 0) setHover(pickAt(ev));
  });
  canvas.addEventListener('pointerleave', () => {
    if (st.pinned < 0) setHover(-1);
  });
  canvas.addEventListener('click', (ev) => {
    const idx = pickAt(ev);
    st.pinned = idx === st.pinned ? -1 : idx;
    st.hover = -2;
    setHover(idx);
  });
  layer.querySelectorAll<HTMLElement>('.cv-chip').forEach((c) => {
    const idx = Number(c.dataset.cvItem);
    c.addEventListener('pointerenter', () => st.pinned < 0 && setHover(idx));
    c.addEventListener('pointerleave', () => st.pinned < 0 && setHover(-1));
    c.addEventListener('focus', () => st.pinned < 0 && setHover(idx));
    c.addEventListener('click', () => {
      sfxUiClick();
      st.pinned = st.pinned === idx ? -1 : idx;
      st.hover = -2;
      setHover(idx);
    });
  });
  zoomBtn.addEventListener('click', () => {
    sfxUiClick();
    st.zoom = !st.zoom;
    zoomBtn.setAttribute('aria-pressed', String(st.zoom));
    zoomBtn.innerHTML = `${glyph(st.zoom ? 'zoomout' : 'zoomin')}<span>${st.zoom ? 'Fit' : 'Zoom'}</span>`;
    size();
    // centre the town
    wrap.scrollLeft = (wrap.scrollWidth - wrap.clientWidth) / 2;
    wrap.scrollTop = (wrap.scrollHeight - wrap.clientHeight) / 2;
    showTip(st.pinned >= 0 ? st.pinned : st.hover);
  });

  const onResize = () => {
    size();
    showTip(st.pinned >= 0 ? st.pinned : st.hover);
  };
  const loop = (now: number) => {
    if (!layer.isConnected) return;
    if (now - st.last >= 125) {
      st.last = now;
      st.t++;
      paint();
    }
    st.raf = requestAnimationFrame(loop);
  };
  const close = () => {
    cancelAnimationFrame(st.raf);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    playExit(layer);
    layer.remove();
    if (prevFocus?.isConnected) prevFocus.focus({ preventScroll: true });
  };
  const onKey = (ev: KeyboardEvent) => {
    if (!layer.isConnected) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      sfxUiCancel();
      close();
    }
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);
  layer.querySelector('[data-testid="btn-city-view-close"]')!.addEventListener('click', (ev) => {
    // CITY-X-OPENS-MENU: the X's click closes the view and goes no further.
    ev.preventDefault();
    ev.stopPropagation();
    sfxUiCancel();
    close();
  });
  layer.addEventListener('click', (ev) => {
    if (ev.target === layer) {
      sfxUiCancel();
      close();
    }
  });

  size();
  paint();
  watchEnter(layer);
  layer.classList.remove('hidden');
  if (!reduced()) st.raf = requestAnimationFrame(loop);
  (layer.querySelector('[data-testid="btn-city-view-close"]') as HTMLElement | null)?.focus({ preventScroll: true });
}
