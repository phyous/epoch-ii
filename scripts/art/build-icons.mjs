/**
 * Icon sheets from hand-authored ASCII grids (scripts/art/icons/*.mjs):
 *
 *   buildings.png / buildings.json  32×32 city-improvement icons (all non-wonder BUILDINGS)
 *   wonders.png   / wonders.json    32×32 wonder icons on a gilded dusk plate (strip, WONDER_SPRITE_ORDER)
 *   specials.png  / specials.json   20×20 special-resource icons (strip, SPECIALS order)
 *   icons.png     / icons.json      16×16 HUD / yield / citizen icons (strip)
 *   city-ui/*.png                   16×16 yield + citizen icons for the HTML city screen
 *   city-ui/<era>/*.png             16×16 citizen faces by era (ancient, medieval, industrial, modern; PRES-23)
 *   improvements.png                64×32 iso terrain overlays + hut (strip, OVERLAY_ORDER)
 *
 *   node scripts/art/build-icons.mjs                    → writes everything above
 *   node scripts/art/build-icons.mjs --preview buildings [ids…]  → .tmp-art/buildings-preview*.png only
 *
 * A grid is centred in its frame (pad it, or use dx / dy to nudge), then gets the 1px outline.
 */
import path from 'path';
import fs from 'fs';
import * as LIB from './lib.mjs';
import { Frame, grid, stamp, outline, blit, writePNG, contactSheet, resample, OUT, ROOT } from './lib.mjs';
import buildings from './icons/buildings.mjs';
import wonders from './icons/wonders.mjs';
import specials from './icons/specials.mjs';
import ui from './icons/ui.mjs';
import overlays from './icons/overlays.mjs';
import { citizenDefs, CITIZEN_KINDS, CITIZEN_ERAS } from './icons/citizens.mjs';

export const BUILDING_ORDER = [
  'palace', 'barracks', 'granary', 'temple', 'library', 'marketplace', 'walls', 'courthouse',
  'aqueduct', 'harbor', 'colosseum', 'cathedral', 'university', 'bank', 'coastal_defense', 'sewer',
  'factory', 'power_plant', 'stock_exchange', 'port', 'police', 'research_lab', 'airport', 'mfg_plant',
  'mass_transit', 'recycling', 'offshore_platform', 'sam_battery', 'clinic', 'atomics_lab', 'coinage',
  'ss_structure', 'ss_component', 'ss_module', 'supermarket', 'superhighways',
];
export const WONDER_ORDER = [
  'oracle', 'colossus', 'apollo', 'great_library', 'hanging_gardens', 'sun_temple', 'ironworks', 'pyramids',
  'great_wall', 'lighthouse', 'marco_polo', 'crossroads', 'copernicus', 'sun_tzu', 'michelangelo', 'leonardo',
  'shakespeare', 'newton', 'adam_smith', 'darwin', 'liberty', 'suffrage', 'hoover', 'cure', 'seti', 'verdant',
  'magellan', 'eiffel', 'united_nations',
];
export const SPECIAL_ORDER = [
  'cattle', 'flax', 'wheat', 'bison', 'pheasant', 'silk', 'coal', 'wine', 'gold', 'iron', 'oasis',
  'oil', 'peat', 'spice', 'game', 'furs', 'ivory', 'gems', 'fruit', 'fish', 'whales', 'grass_shield',
];
export const UI_ORDER = [
  'food', 'shield', 'trade', 'gold', 'science', 'happy', 'unhappy', 'move', 'fortify', 'endturn',
  'tech', 'diplo', 'save', 'load', 'speaker', 'speaker_mute', 'music', 'music_mute',
  // citizen / specialist faces (also written to city-ui/)
  'content', 'entertainer', 'taxman', 'scientist', 'luxury', 'food_surplus',
];
/** improvements.png strip order (renderer reads frames by index × 64). */
export const OVERLAY_ORDER = ['irrigation', 'mine', 'fortress', 'road', 'rail', 'farmland', 'pollution', 'hut'];
/** city-ui/<file>.png ← icon id */
const CITY_UI = {
  food: 'food', 'food-surplus': 'food_surplus', shield: 'shield', trade: 'trade', gold: 'gold', science: 'science',
  happy: 'happy', content: 'content', unhappy: 'unhappy', entertainer: 'entertainer', taxman: 'taxman', scientist: 'scientist',
  luxury: 'luxury',
};

/* Gilded dusk plate behind every wonder (so wonders read as a set, apart from buildings). */
function wonderPlate(size) {
  const f = new Frame(size, size);
  const top = [58, 74, 120], bot = [150, 112, 92];
  for (let y = 0; y < size; y++) {
    const t = y / (size - 1);
    const c = top.map((v, i) => Math.round(v + (bot[i] - v) * t));
    for (let x = 0; x < size; x++) f.set(x, y, [...c, 255]);
  }
  // ground band
  for (let y = size - 6; y < size; y++) for (let x = 0; x < size; x++) f.set(x, y, y === size - 6 ? [96, 110, 62, 255] : [72, 86, 46, 255]);
  // bevelled gold frame (light top-left)
  for (let i = 0; i < size; i++) {
    f.set(i, 0, [255, 226, 130, 255]); f.set(0, i, [255, 226, 130, 255]);
    f.set(i, size - 1, [120, 88, 20, 255]); f.set(size - 1, i, [120, 88, 20, 255]);
  }
  f.set(0, size - 1, [190, 150, 50, 255]); f.set(size - 1, 0, [190, 150, 50, 255]);
  return f;
}

/**
 * def: { grid, pal?, dx?, dy?, bottom?, noOutline?, draw?(frame, lib) }
 * `draw` (optional) paints procedurally before the grid is stamped (e.g. iso ditches).
 */
function renderIcon(defs, id, size, { plate = null, h = size } = {}) {
  const def = defs[id];
  const f = new Frame(size, h);
  if (!def) {
    for (let y = 3; y < h - 3; y++) for (let x = 3; x < size - 3; x++) f.set(x, y, [255, 0, 255, 255]);
    return plate ? compose(plate(size), f) : f;
  }
  if (def.draw) def.draw(f, LIB);
  if (def.grid) {
    const g = grid(def.grid);
    const ox = def.x != null ? def.x : Math.round((size - g.w) / 2) + (def.dx ?? 0);
    const oy = def.y != null ? def.y : def.bottom != null ? def.bottom - g.h + 1 : Math.round((h - g.h) / 2) + (def.dy ?? 0);
    stamp(f, g, ox, oy, { name: id, pal: def.pal });
  }
  if (!def.noOutline) outline(f);
  if (def.after) def.after(f, LIB);
  return plate ? compose(plate(size), f) : f;
}
function compose(under, over) {
  blit(under, over, 0, 0);
  return under;
}

function strip(frames, size, cols = frames.length, h = size) {
  const rows = Math.ceil(frames.length / cols);
  const s = new Frame(cols * size, rows * h);
  frames.forEach((f, i) => blit(s, f, (i % cols) * size, ((i / cols) | 0) * h));
  return s;
}

export const SHEETS = {
  buildings: { defs: buildings, order: BUILDING_ORDER, size: 32, cols: 8 },
  wonders: { defs: wonders, order: WONDER_ORDER, size: 32, plate: wonderPlate },
  specials: { defs: specials, order: SPECIAL_ORDER, size: 20 },
  ui: { defs: ui, order: UI_ORDER, size: 16 },
  overlays: { defs: overlays, order: OVERLAY_ORDER, size: 64, h: 32 },
};

export function renderSheet(name) {
  const s = SHEETS[name];
  return s.order.map((id) => ({ id, frame: renderIcon(s.defs, id, s.size, { plate: s.plate, h: s.h ?? s.size }) }));
}

export function buildIcons() {
  const bld = renderSheet('buildings');
  writePNG(strip(bld.map((f) => f.frame), 32, 8), path.join(OUT, 'buildings.png'));
  fs.writeFileSync(path.join(OUT, 'buildings.json'), JSON.stringify({ size: 32, cols: 8, icons: BUILDING_ORDER }, null, 2) + '\n');

  const won = renderSheet('wonders');
  writePNG(strip(won.map((f) => f.frame), 32), path.join(OUT, 'wonders.png'));
  fs.writeFileSync(path.join(OUT, 'wonders.json'), JSON.stringify({ size: 32, wonders: WONDER_ORDER }, null, 2) + '\n');

  const sp = renderSheet('specials');
  writePNG(strip(sp.map((f) => f.frame), 20), path.join(OUT, 'specials.png'));
  fs.writeFileSync(path.join(OUT, 'specials.json'), JSON.stringify({ size: 20, icons: SPECIAL_ORDER }, null, 2) + '\n');

  const u = renderSheet('ui');
  writePNG(strip(u.map((f) => f.frame), 16), path.join(OUT, 'icons.png'));
  fs.writeFileSync(path.join(OUT, 'icons.json'), JSON.stringify({ size: 16, icons: UI_ORDER }, null, 2) + '\n');
  const byId = Object.fromEntries(u.map((f) => [f.id, f.frame]));
  for (const [file, id] of Object.entries(CITY_UI)) writePNG(byId[id], path.join(OUT, 'city-ui', `${file}.png`));

  const cz = renderCitizens();
  for (const f of cz) writePNG(f.frame, path.join(OUT, 'city-ui', f.era, `${f.kind}.png`));

  const ov = renderSheet('overlays');
  writePNG(strip(ov.map((f) => f.frame), 64, ov.length, 32), path.join(OUT, 'improvements.png'));
  fs.writeFileSync(path.join(OUT, 'improvements.json'), JSON.stringify({ frameW: 64, frameH: 32, frames: OVERLAY_ORDER }, null, 2) + '\n');
  return { bld, won, sp, u, ov, cz };
}

/** Citizen faces × eras (scripts/art/icons/citizens.mjs). */
export function renderCitizens() {
  const defs = citizenDefs();
  const out = [];
  for (const era of CITIZEN_ERAS) for (const kind of CITIZEN_KINDS) out.push({ era, kind, frame: renderIcon(defs, `${kind}@${era}`, 16) });
  return out;
}

export function writeIconContacts({ bld, won, sp, u, ov, cz }) {
  const doc = path.join(ROOT, 'docs/art');
  writePNG(contactSheet(bld.map((f) => ({ label: f.id, frame: f.frame })), { cols: 8, k: 3, title: 'Epoch II city improvements 32x32' }), path.join(doc, 'contact-buildings.png'));
  writePNG(contactSheet(won.map((f) => ({ label: f.id, frame: f.frame })), { cols: 7, k: 3, title: 'Epoch II wonders 32x32' }), path.join(doc, 'contact-wonders.png'));
  writePNG(contactSheet(sp.map((f) => ({ label: f.id, frame: f.frame })), { cols: 7, k: 4, title: 'Epoch II special resources 20x20' }), path.join(doc, 'contact-specials.png'));
  writePNG(contactSheet(u.map((f) => ({ label: f.id, frame: f.frame })), { cols: 8, k: 5, title: 'Epoch II HUD + citizen icons 16x16' }), path.join(doc, 'contact-icons.png'));
  writePNG(contactSheet(ov.map((f) => ({ label: f.id, frame: f.frame })), { cols: 4, k: 3, title: 'Epoch II terrain overlays 64x32' }), path.join(doc, 'contact-overlays.png'));
  if (cz) writePNG(citizenContact(cz), path.join(doc, 'contact-citizens-eras.png'));
}

/** Citizens by era: a 6×k contact grid (rows = eras) plus a real-size strip on dark and parchment. */
function citizenContact(cz) {
  const big = contactSheet(cz.map((f) => ({ label: f.kind === 'happy' ? `${f.era}` : f.kind, frame: f.frame })), { cols: CITIZEN_KINDS.length, k: 6, title: 'Epoch II citizens by era 16x16 (rows: ancient medieval industrial modern)' });
  const rowsN = CITIZEN_ERAS.length;
  const px = 32; // 16 CSS px at DPR 2
  const pad = 8;
  const stripW = CITIZEN_KINDS.length * (px + 4) + pad;
  const s = new Frame(big.w, big.h + rowsN * (px + 6) * 1 + 2 * pad + 20);
  blit(s, big, 0, 0);
  for (let y = big.h; y < s.h; y++) for (let x = 0; x < s.w; x++) s.set(x, y, [44, 50, 66, 255]);
  LIB.text(s, 'at play size (16 px, DPR 2) on dark and parchment', 8, big.h + 4, [236, 208, 120, 255], 1);
  cz.forEach((f, i) => {
    const r = CITIZEN_ERAS.indexOf(f.era), c = CITIZEN_KINDS.indexOf(f.kind);
    for (const [bg, ox] of [[[28, 32, 48], 8], [[228, 208, 158], 8 + stripW + 12]]) {
      const x0 = ox + c * (px + 4), y0 = big.h + 16 + r * (px + 6);
      for (let y = -2; y < px + 2; y++) for (let x = -2; x < px + 2; x++) s.set(x0 + x, y0 + y, [...bg, 255]);
      blit(s, resample(f.frame, px, px), x0, y0);
    }
  });
  return s;
}

/** Small-size strip: each icon at its real on-screen device size, on dark + parchment backgrounds. */
function smallStrip(frames, px) {
  const pad = 6;
  const s = new Frame(frames.length * (px + pad) + pad, (px + pad) * 2 + pad);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) s.set(x, y, y < s.h / 2 ? [28, 32, 48, 255] : [228, 208, 158, 255]);
  frames.forEach((f, i) => {
    const r = resample(f.frame, px, px);
    blit(s, r, pad + i * (px + pad), pad);
    blit(s, r, pad + i * (px + pad), pad * 2 + px);
  });
  return s;
}

/** Overlays over real terrain tiles at DPR 2 (each overlay on grassland, plains, hills, desert). */
function overlayPreview(frames) {
  const terr = ['grassland', 'plains', 'hills', 'desert', 'forest'].map((t) => LIB.readPNG(path.join(OUT, `terrain_${t}.png`)));
  const s = new Frame(terr.length * 132 + 8, frames.length * 68 + 8);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) s.set(x, y, [24, 28, 40, 255]);
  frames.forEach((f, r) => terr.forEach((t, c) => {
    const tile = new Frame(64, 32);
    blit(tile, t, 0, 0);
    blit(tile, f.frame, 0, 0);
    blit(s, LIB.scaleFrame(tile, 2), 4 + c * 132, 4 + r * 68);
  }));
  return s;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = process.argv.slice(2);
  if (args.includes('--preview')) {
    const [name, ...ids] = args.filter((a) => !a.startsWith('--'));
    if (!SHEETS[name] && name !== 'citizens') throw new Error(`sheet must be one of ${Object.keys(SHEETS).join(', ')}`);
    const dir0 = path.join(ROOT, '.tmp-art');
    fs.mkdirSync(dir0, { recursive: true });
    let frames = name === 'citizens' ? [] : renderSheet(name);
    if (ids.length) frames = frames.filter((f) => ids.includes(f.id));
    const dir = path.join(ROOT, '.tmp-art');
    if (name === 'citizens') {
      const cz = renderCitizens();
      writePNG(citizenContact(cz), path.join(dir, 'citizens-preview.png'));
      console.log('preview written to .tmp-art/citizens-preview.png');
      process.exit(0);
    }
    const k = { buildings: 4, wonders: 4, specials: 5, ui: 6, overlays: 3 }[name];
    writePNG(contactSheet(frames.map((f) => ({ label: f.id, frame: f.frame })), { cols: 7, k, title: `${name} preview` }), path.join(dir, `${name}-preview.png`));
    // real size at DPR 2: buildings/wonders 32 CSS→64, specials 20→40, ui 14 CSS→28
    const px = { buildings: 64, wonders: 64, specials: 40, ui: 28, overlays: 128 }[name];
    if (name === 'overlays') writePNG(overlayPreview(frames), path.join(dir, `${name}-preview-small.png`));
    else writePNG(smallStrip(frames, px), path.join(dir, `${name}-preview-small.png`));
    console.log(`preview written to .tmp-art/${name}-preview*.png`);
  } else {
    writeIconContacts(buildIcons());
    console.log('wrote buildings, wonders, specials, icons, city-ui');
  }
}
