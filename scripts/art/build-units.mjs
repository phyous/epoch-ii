/**
 * Unit sheet: 48×48 frames from hand-authored ASCII grids in scripts/art/units/*.mjs.
 *
 *   node scripts/art/build-units.mjs              → public/assets/units.png + units.json
 *   node scripts/art/build-units.mjs --preview --tag=naval id1 id2  → .tmp-art/naval-preview.png (4× + labels)
 *                                        and .tmp-art/naval-preview-zoom.png (in-game size at DPR 2, civ tints)
 *
 * Placement (all sprites face RIGHT / east):
 *   land : grid bottom row sits on y = 44 (feet / wheels), soft ground shadow under it
 *   sea  : grid bottom row sits on y = 42; the lowest rows get a water-line wash + foam
 *   air  : grid bottom row floats at y = 34; a detached shadow ellipse sits at y = 44
 * Sprites are centred horizontally on their grid width (pad the grid to shift).
 */
import path from 'path';
import fs from 'fs';
import { Frame, grid, stamp, outline, ellipse, bbox, blit, writePNG, contactSheet, gameZoomSheet, tint, OUT, ROOT, TEAM_KEYS } from './lib.mjs';
import ancient from './units/ancient.mjs';
import medieval from './units/medieval.mjs';
import modern from './units/modern.mjs';
import naval from './units/naval.mjs';
import air from './units/air.mjs';
import civil from './units/civil.mjs';

export const FW = 48;
export const FH = 48;
/** Sheet order (roster order; lookup is by id so order is free to change). */
export const UNIT_ORDER = [
  'settler', 'engineers', 'explorer', 'warrior', 'archer', 'spearman', 'pikeman', 'horseman',
  'chariot', 'elephant', 'swordsman', 'legion', 'catapult', 'knight', 'crusader', 'musketman',
  'dragoons', 'cannon', 'rifleman', 'cavalry', 'alpine', 'partisan', 'artillery', 'tank',
  'armor', 'mech_inf', 'paratroopers', 'howitzer', 'marines', 'envoy', 'agent', 'caravan',
  'freight', 'trireme', 'caravel', 'galleon', 'frigate', 'ironclad', 'destroyer', 'transport_ship',
  'cruiser', 'submarine', 'battleship', 'shield_cruiser', 'carrier', 'fighter', 'bomber', 'helicopter',
  'cruise_missile', 'stealth_fighter', 'stealth_bomber', 'barbarian_leader', 'unknown',
];

const ALL = { ...ancient, ...medieval, ...modern, ...naval, ...air, ...civil };

const WATER = [44, 106, 168, 150];
const FOAM = [220, 240, 250, 255];
const SHADOW = [10, 8, 6, 80];

export function renderUnit(id) {
  const def = ALL[id];
  const f = new Frame(FW, FH);
  if (!def) {
    // loud placeholder so gaps are obvious in previews
    for (let y = 10; y < 40; y++) for (let x = 12; x < 36; x++) f.set(x, y, [255, 0, 255, 255]);
    return f;
  }
  const g = grid(def.grid);
  const kind = def.kind ?? 'land';
  const bottom = def.bottom ?? (kind === 'sea' ? 42 : kind === 'air' ? 34 : 44);
  const ox = Math.round((FW - g.w) / 2) + (def.dx ?? 0);
  const oy = bottom - g.h + 1;
  stamp(f, g, ox, oy, { name: id, pal: def.pal });
  outline(f);
  const bb = bbox(f);
  const cx = (bb.x0 + bb.x1 + 1) / 2;
  if (kind === 'land') {
    const rx = Math.min(17, Math.max(7, (bb.x1 - bb.x0) / 2));
    ellipse(f, cx, bottom + 1.5, rx, 2.4, SHADOW);
  } else if (kind === 'sea') {
    // water line: wash over the lowest hull rows, foam at bow/stern, wake below
    const wl = bottom - (def.draft ?? 2);
    for (let y = wl; y <= bottom + 1; y++) for (let x = 0; x < FW; x++) if (f.alpha(x, y) === 255) f.set(x, y, WATER);
    let x0 = FW, x1 = -1;
    for (let x = 0; x < FW; x++) if (f.alpha(x, wl) > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    if (x1 >= 0) {
      ellipse(f, (x0 + x1 + 1) / 2, bottom + 1.5, (x1 - x0) / 2 + 3, 2.2, [150, 196, 230, 110]);
      for (const [x, y] of [[x0 - 1, wl], [x0 - 2, wl + 1], [x1 + 1, wl], [x1 + 2, wl + 1], [x1 + 3, wl + 1], [x0 - 3, wl + 2]]) if (f.alpha(x, y) < 255) f.set(x, y, FOAM);
    }
  } else if (kind === 'air') {
    const rx = Math.max(6, (bb.x1 - bb.x0) * 0.36);
    ellipse(f, cx + 2, 44, rx, 2.2, SHADOW);
  }
  return f;
}

export function buildUnits({ write = true, ids = UNIT_ORDER } = {}) {
  const cols = 8;
  const rows = Math.ceil(ids.length / cols);
  const sheet = new Frame(cols * FW, rows * FH);
  const frames = ids.map((id) => ({ id, frame: renderUnit(id) }));
  frames.forEach(({ frame }, i) => blit(sheet, frame, (i % cols) * FW, ((i / cols) | 0) * FH));
  if (write) {
    writePNG(sheet, path.join(OUT, 'units.png'));
    fs.writeFileSync(
      path.join(OUT, 'units.json'),
      JSON.stringify(
        {
          frameW: FW,
          frameH: FH,
          cols,
          // world-space draw size at zoom 1 (CSS px) and the frame row the unit stands on
          drawW: 48,
          drawH: 48,
          footY: 44,
          teamKeys: TEAM_KEYS.map((c) => c.slice(0, 3)),
          types: ids,
        },
        null,
        2
      ) + '\n'
    );
  }
  return frames;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = process.argv.slice(2);
  const preview = args.includes('--preview');
  const only = args.filter((a) => !a.startsWith('--'));
  const tag = (args.find((a) => a.startsWith('--tag=')) ?? '--tag=units').slice(6);
  const ids = only.length ? only : UNIT_ORDER;
  const frames = buildUnits({ write: !preview });
  const pick = frames.filter((f) => ids.includes(f.id));
  const dir = path.join(ROOT, '.tmp-art');
  fs.mkdirSync(dir, { recursive: true });
  const civs = ['#3b67d1', '#d83c30', '#e8d838', '#48a060', '#9050c0', '#f0f0f0'];
  writePNG(
    contactSheet(pick.map((f, i) => ({ label: f.id, frame: tint(f.frame, civs[i % civs.length]) })), { cols: Math.min(6, pick.length), k: 4, title: 'units preview' }),
    path.join(dir, `${tag}-preview.png`)
  );
  writePNG(gameZoomSheet(pick.map((f) => ({ label: f.id, frame: f.frame, ground: /trireme|caravel|galleon|frigate|ironclad|destroyer|transport|cruiser|submarine|battleship|carrier/.test(f.id) ? [40, 90, 150] : undefined })), { px: 96, cols: 6 }), path.join(dir, `${tag}-preview-zoom.png`));
  if (!preview) {
    fs.mkdirSync(path.join(ROOT, 'docs/art'), { recursive: true });
    writePNG(contactSheet(frames.map((f, i) => ({ label: f.id, frame: tint(f.frame, civs[i % 4]) })), { cols: 8, k: 3, title: 'Epoch II units 48x48 (civ tints cycled)' }), path.join(ROOT, 'docs/art/contact-units.png'));
  }
  console.log(preview ? 'preview written to .tmp-art/' : `wrote units.png (${frames.length} frames)`);
}
