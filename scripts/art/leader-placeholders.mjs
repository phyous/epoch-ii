/**
 * Placeholder leader portraits for civs that have no painted portrait yet.
 * Each is a framed head-and-shoulders silhouette in a darkened civ colour on a lighter
 * civ-colour backdrop, with one silhouette cue per civ. 100% original, deterministic.
 * Same size / format as the painted portraits: 256×256, 8-bit RGB.
 *
 *   node scripts/art/leader-placeholders.mjs   → public/assets/leaders/20.png, 21.png
 */
import { PNG } from 'pngjs';
import fs from 'fs';
import path from 'path';
import { OUT } from './lib.mjs';

const S = 256;
const SS = 4; // supersamples per axis (smooth, deterministic edges)

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/* ---- shape helpers: each returns true when (x, y) is inside ---- */
const ellipse = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const union = (...fs) => (x, y) => fs.some((f) => f(x, y));
const minus = (a, b) => (x, y) => a(x, y) && !b(x, y);
/** Triangle-ish spike from base centre (bx, by) along angle a (radians), length len, half-width w at the base. */
const spike = (bx, by, a, len, w) => (x, y) => {
  const dx = x - bx, dy = y - by;
  const u = dx * Math.cos(a) + dy * Math.sin(a); // along
  const v = -dx * Math.sin(a) + dy * Math.cos(a); // across
  if (u < 0 || u > len) return false;
  const t = u / len;
  const half = w * (t < 0.75 ? 1 - t * 0.25 : (1 - t) * 3.25); // feather: long body, pointed tip
  return Math.abs(v) <= half;
};

/* Common bust: head, neck, shoulders. */
const head = ellipse(128, 112, 36, 44);
const neck = rect(110, 140, 146, 190);
const shoulders = ellipse(128, 290, 118, 110);
const bust = union(head, neck, shoulders);

/* 20 Carthaginians: Hannibal in a crested bronze helmet with cheek guards and a horsehair tail. */
function carthage() {
  const helmet = minus(ellipse(128, 104, 42, 46), rect(0, 106, 256, 256)); // dome over the brow
  const brim = rect(84, 98, 172, 108);
  const cheek = union(
    (x, y) => y >= 104 && y <= 150 && x >= 86 && x <= 102 - (y - 104) * 0.15,
    (x, y) => y >= 104 && y <= 150 && x <= 170 && x >= 154 + (y - 104) * 0.15,
  );
  // broad transverse crest fanned above the dome, bristling with short horsehair tufts
  const crestBody = (x, y) => y < 68 && ellipse(128, 68, 52, 40)(x, y);
  const tufts = [];
  for (let k = 1; k <= 11; k++) {
    const a = Math.PI + (Math.PI * k) / 12;
    tufts.push(spike(128 + Math.cos(a) * 48, 68 + Math.sin(a) * 36, a, 12, 3.5));
  }
  const shape = union(bust, helmet, brim, cheek, crestBody, ...tufts);
  // a shadowed eye gap under the brim and a notch where the crest meets the dome
  const cut = union(rect(100, 109, 156, 111), (x, y) => y > 64 && y < 68 && (x < 104 || x > 152));
  return minus(shape, cut);
}

/* 21 Sioux: Sitting Bull in a feathered war bonnet with braids. */
function sioux() {
  const feathers = [];
  const n = 13;
  for (let k = 0; k < n; k++) {
    const a = Math.PI + (Math.PI * (k + 0.5)) / n; // fan across the top half
    feathers.push(spike(128 + Math.cos(a) * 30, 108 + Math.sin(a) * 34, a, 64, 7));
  }
  const band = minus(ellipse(128, 108, 40, 30), rect(0, 104, 256, 256));
  const braid = union(rect(93, 112, 102, 204), rect(154, 112, 163, 204));
  return union(bust, band, braid, ...feathers);
}

/** Feather tips / crest highlights use a mid tone: pixels far from the head centre in the fan. */
const tipTone = {
  20: () => false,
  21: (x, y) => Math.hypot(x - 128, (y - 108) * 0.95) > 82 && y < 110,
};

function render(id, colour, shape) {
  const civ = hex(colour);
  const bgTop = mix(civ, [255, 255, 255], 0.58);
  const bgBot = mix(civ, [255, 255, 255], 0.3);
  const ink = mix(civ, [0, 0, 0], 0.62);
  const rim = mix(civ, [0, 0, 0], 0.35); // light catches the top-left edge
  const tip = mix(civ, [255, 255, 255], 0.2);
  const frameDark = mix(civ, [0, 0, 0], 0.72);
  const frameLight = mix(civ, [255, 255, 255], 0.78);

  const png = new PNG({ width: S, height: S });
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // backdrop: vertical gradient + soft vignette + halo behind the head
      const t = y / (S - 1);
      let bg = mix(bgTop, bgBot, t);
      const halo = Math.max(0, 1 - Math.hypot(x - 110, y - 96) / 120);
      bg = mix(bg, [255, 255, 255], halo * 0.18);
      const vig = Math.min(1, Math.hypot(x - 128, y - 128) / 190);
      bg = mix(bg, [0, 0, 0], vig * vig * 0.25);

      let cov = 0, lit = 0, tipc = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
        if (!shape(px, py)) continue;
        cov++;
        if (!shape(px - 3, py - 3)) lit++;
        if (tipTone[id](px, py)) tipc++;
      }
      let c = bg;
      if (cov) {
        let fg = ink;
        if (lit) fg = mix(fg, rim, lit / cov);
        if (tipc) fg = mix(fg, tip, (tipc / cov) * 0.8);
        c = mix(bg, fg, cov / (SS * SS));
      }
      // thin frame: 3px dark, 1px light inset
      const e = Math.min(x, y, S - 1 - x, S - 1 - y);
      if (e < 3) c = frameDark;
      else if (e === 3) c = frameLight;
      const i = (y * S + x) * 4;
      png.data[i] = Math.round(c[0]); png.data[i + 1] = Math.round(c[1]); png.data[i + 2] = Math.round(c[2]); png.data[i + 3] = 255;
    }
  }
  const file = path.join(OUT, 'leaders', `${id}.png`);
  fs.writeFileSync(file, PNG.sync.write(png, { colorType: 2, inputHasAlpha: true, deflateLevel: 9, filterType: 4 }));
  console.log(`wrote ${path.relative(process.cwd(), file)}`);
}

render(20, '#cc3c78', carthage()); // Carthaginians — Hannibal
render(21, '#cc5448', sioux()); // Sioux — Sitting Bull
