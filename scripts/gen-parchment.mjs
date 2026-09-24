// Parchment 9-slice (48×48, 12px slices) behind every document panel.
// The old fill was 22% dark speckle (#8a7658 on #e4d09e) which fought body text; this keeps
// the base tone and edge (1px ink + 1px brass) with a faint, sparse, near-tone grain.
// Run: node scripts/gen-parchment.mjs
import { PNG } from 'pngjs';
import { writeFileSync } from 'node:fs';

const W = 48;
const BASE = [228, 208, 158];
const GRAIN = [[219, 198, 148], [234, 216, 170]]; // ±~4% luminance
const INK = [20, 16, 12];
const BRASS = [220, 188, 96];

let seed = 0x2f6e2b1;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 0x100000000);

const png = new PNG({ width: W, height: W });
for (let y = 0; y < W; y++) {
  for (let x = 0; x < W; x++) {
    const edge = Math.min(x, y, W - 1 - x, W - 1 - y);
    let c = BASE;
    if (edge === 0) c = INK;
    else if (edge === 1) c = BRASS;
    else if (rnd() < 0.12) c = GRAIN[rnd() < 0.5 ? 0 : 1];
    const i = (y * W + x) * 4;
    png.data[i] = c[0];
    png.data[i + 1] = c[1];
    png.data[i + 2] = c[2];
    png.data[i + 3] = 255;
  }
}
writeFileSync(new URL('../public/assets/chrome_parchment_9slice.png', import.meta.url), PNG.sync.write(png));
console.log('parchment 9-slice → public/assets/chrome_parchment_9slice.png');
