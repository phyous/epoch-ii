// Calm ocean, unexplored and fog tiles for the map readability pass.
// Usage: node scripts/gen-visual-tiles.mjs
// Keeps the 64×32 iso footprint of the original tiles (alpha mask) but:
//  - terrain_ocean.png: calm deep blue with a few low-contrast swell dashes, no white
//    speckle and no dark outline (open sea reads as one body of water; shallow water
//    and coast lines are drawn by the renderer from neighbours).
//  - unexplored.png: flat near-black with a faint warm grain — clearly "nothing known",
//    never mistaken for sea.
//  - fog.png: flat cool dark tint (~50%) — remembered ground is clearly dimmer than what
//    is in sight, yet still clearly terrain rather than the black unexplored void.
import fs from 'fs';
import { PNG } from 'pngjs';

const W = 64, H = 32;
const inside = (x, y) => {
  // Same diamond as the original art: |x-31.5|/32 + |y-15.5|/16 <= 1
  const dx = Math.abs(x + 0.5 - 32) / 32;
  const dy = Math.abs(y + 0.5 - 16) / 16;
  return dx + dy <= 1.02;
};
let seed = 1234567;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

function tile(fill) {
  const p = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (!inside(x, y)) { p.data[i + 3] = 0; continue; }
      const c = fill(x, y);
      p.data[i] = c[0]; p.data[i + 1] = c[1]; p.data[i + 2] = c[2]; p.data[i + 3] = c[3] ?? 255;
    }
  return p;
}

// Ocean: base + gentle darker bands + short lighter swell dashes.
const OCEAN = [26, 68, 118];
const TROUGH = [22, 60, 106];
const CREST = [38, 88, 142];
const dashes = [];
for (let k = 0; k < 16; k++) dashes.push({ x: Math.floor(rnd() * 60), y: 3 + Math.floor(rnd() * 26), len: 3 + Math.floor(rnd() * 4) });
const ocean = tile((x, y) => {
  for (const d of dashes) if (y === d.y && x >= d.x && x < d.x + d.len) return CREST;
  // wide soft diagonal band every 16px (iso swell)
  if (((x + 2 * y) >> 3) % 3 === 0 && (x + y) % 2 === 0) return TROUGH;
  return OCEAN;
});

const VOID = [14, 13, 12];
const GRAIN = [22, 20, 17];
const unexplored = tile(() => (rnd() < 0.08 ? GRAIN : VOID));

// Fog: flat cool, dark translucent tint (a hatch pattern moiréd badly when zoomed out).
const fog = tile(() => [14, 18, 30, 128]);

fs.writeFileSync('public/assets/terrain_ocean.png', PNG.sync.write(ocean));
fs.writeFileSync('public/assets/unexplored.png', PNG.sync.write(unexplored));
fs.writeFileSync('public/assets/fog.png', PNG.sync.write(fog));
console.log('wrote terrain_ocean.png, unexplored.png, fog.png');
