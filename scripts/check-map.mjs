/**
 * Self-check: river density + connectivity for seeded maps.
 * Run: node scripts/check-map.mjs
 */
import * as esbuild from 'esbuild';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { pathToFileURL } from 'url';

const root = new URL('..', import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), 'epoch-map-check-'));
const entry = join(dir, 'entry.ts');
const outfile = join(dir, 'out.mjs');

writeFileSync(
  entry,
  `
import { createMap, mapRiverStats } from '${join(root, 'src/game/map.ts')}';
import { RNG } from '${join(root, 'src/game/rng.ts')}';

const seeds = [42, 12345, 7, 99991, 2026];
const sizes = ['tiny', 'small', 'medium', 'large'];
let failed = 0;
const reports = [];

for (const size of sizes) {
  for (const seed of seeds) {
    const map = createMap(size, new RNG(seed), 4);
    const s = mapRiverStats(map);
    const pct = (s.riverFraction * 100).toFixed(2);
    const minComp = s.components.length
      ? Math.min(...s.components.map((c) => c.size))
      : 0;
    const okFrac = s.riverFraction < 0.08;
    const okComp =
      s.river === 0 || s.components.every((c) => c.size >= 3);
    const okOcean = s.oceanMarkedRiver === 0;
    const ok = okFrac && okComp && okOcean;
    if (!ok) failed++;
    reports.push({
      size,
      seed,
      land: s.land,
      river: s.river,
      pct: s.riverFraction,
      comps: s.components.map((c) => c.size),
      minComp,
      oceanMarkedRiver: s.oceanMarkedRiver,
      ok,
    });
    const mark = ok ? 'OK' : 'FAIL';
    console.log(
      \`[\${mark}] \${size} seed=\${seed}: land=\${s.land} river=\${s.river} (\${pct}%) comps=[\${s.components.map((c) => c.size).join(',')}] oceanRiver=\${s.oceanMarkedRiver}\`
    );
  }
}

// Sample seed highlight for parent report
const sample = reports.find((r) => r.size === 'small' && r.seed === 42) || reports[0];
console.log('---');
console.log(
  \`SAMPLE small seed=42: river%=\${(sample.pct * 100).toFixed(2)} land=\${sample.land} river=\${sample.river}\`
);

if (failed) {
  console.error(\`\${failed} check(s) failed (need river/land < 0.08, comps >= 3, no ocean rivers)\`);
  process.exit(1);
}
console.log('All map river checks passed.');
`
);

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  logLevel: 'silent',
});

const mod = await import(pathToFileURL(outfile).href);
// entry executes on import — nothing exported needed
rmSync(dir, { recursive: true, force: true });
