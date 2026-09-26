/**
 * Geometry lint (MAP-02 round world): tile lookups, x-deltas and neighbour bounds
 * checks must go through src/game/geo.ts (wrapX, dxw, cheb, tileAt, neighbors, ...)
 * so the east–west seam behaves the same everywhere. This greps src/ for the raw
 * patterns and fails on any hit that is not allowlisted.
 *
 *   npx tsx scripts/sim/geo-check.ts          # fail on violations
 *   npx tsx scripts/sim/geo-check.ts --list   # also print the allowlisted hits
 *
 * Allowlist a legitimate use either with a trailing `// geo-ok: <reason>` comment on
 * the line, or with an ALLOW entry below (file + line substring + reason). Keep the
 * list short: screen-space maths, generator internals that wrap by hand, and x values
 * already wrapped on the line above.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '../..');
const SRC = join(root, 'src');

interface Rule {
  id: string;
  re: RegExp;
  why: string;
}
const RULES: Rule[] = [
  { id: 'offset-lookup', re: /tiles\[[^\]]*[+-][^\]]*\](?:!|\?\.)?\[/, why: 'tiles[y ± d][x ± d]: use tileAt(map, x, y)' },
  { id: 'offset-lookup', re: /tiles\[[^\]]*\](?:!|\?\.)?\[[^\]]*[+-][^\]]*\]/, why: 'tiles[y][x ± d]: use tileAt(map, x, y)' },
  { id: 'optional-lookup', re: /tiles\[[^\]]+\]\?\.\[/, why: 'tiles[y]?.[x] (off-map = undefined): use tileAt(map, x, y)' },
  { id: 'x-delta', re: /Math\.abs\(\s*[\w.!]*\bx\w*\s*-\s*[\w.!]*\bx\w*\s*\)/, why: 'Math.abs(ax - bx): use adx/cheb (short way round the seam)' },
  { id: 'x-delta', re: /Math\.abs\(\s*[\w.!]*\.x\s*-\s*[\w.!]+\s*\)|Math\.abs\(\s*[\w.!]+\s*-\s*[\w.!]*\.x\s*\)/, why: 'Math.abs(a.x - …): use adx/cheb' },
  { id: 'x-delta', re: /\b\w*[dD][xX]\w* = [\w.!]*\bx\w* - [\w.!]*\bx\w*;/, why: 'dx = ax - bx: use dxw(map, bx, ax) (signed, short way round)' },
  { id: 'hypot', re: /Math\.hypot\([^)]*\bx\w*\s*-/, why: 'Math.hypot on tile x: use dist(map, …)' },
  { id: 'x-bounds', re: /\b\w*x\w* >= (?:this\.|game\.|g\.)?(?:map\.)?width\b|\b\w*x\w* >= w\b/, why: 'x >= width bounds check: wrapX/inMap/tileAt (round worlds have no east edge)' },
  { id: 'cam-clamp', re: /Math\.max\(0, Math\.min\([\w.]*width - 1/, why: 'clamping x to the map: wrapCamX / wrapX' },
];

/** File-level allowlist: [file (relative to src), line substring, reason]. */
const ALLOW: [string, string, string][] = [
  // geo.ts is the one place raw maths is allowed.
  ['game/geo.ts', '', 'the geometry module itself'],
  // Hot A* inner loop wraps nx by hand (no call per neighbour).
  ['game/pathfinding.ts', 'nx >= width', 'A* wraps nx on the line above'],
  ['game/pathfinding.ts', 'gx >= width', 'gx is wrapped at the top of findPath'],
  ['game/pathfinding.ts', 'Math.abs(ax - gx)', 'A* heuristic folds dx across the seam on the next line'],
  // Map generator: flat index maths; forN4/forN8/wdx wrap by hand while generating.
  ['game/map.ts', '', 'generator internals wrap via genWrap / wdx / tileAt'],
  // Flat-index BFS / label passes whose nx comes from wrapX on the line above.
  ['game/aiNaval.ts', 'nx >= w', 'nx = wrapX(...) on the line above'],
  ['game/aiNaval.ts', 'x >= w', 'x = wrapX(...) on the line above'],
  ['game/aiNaval.ts', 'nx >= game.map.width', 'nx = wrapX(...) on the line above'],
  ['game/ai.ts', 'nx >= game.map.width', 'nx = wrapX(...) on the line above'],
  ['game/ai.ts', 'x >= w', 'x = wrapX(...) on the line above'],
  ['game/wonders.ts', 'nx >= w', 'nx = wrapX(...) on the line above'],
  ['game/pollution.ts', 'x >= map.width', 'x = wrapX(...) on the line above'],
  ['game/economy.ts', 'x >= map.width', 'x = wrapX(...) on the line above'],
  ['game/game.ts', 'nx >= w', 'nx = wrapX(...) on the line above'],
  ['ui/app.ts', 'x >= g.map.width', 'x = wrapX(...) / screenToTile (wrapped) on the line above'],
  ['ui/renderer.ts', 'x >= W', 'x = wrapX(...) on the line above'],
  ['ui/renderer.ts', 'x0 >= game.map.width', 'prewarm chunk column kr is wrapped on the line above'],
  ['ui/mapview.ts', 'Math.min(g.map.width - 1', 'flat-world branch of a wrap ternary'],
  // Screen-space (pixels), not tiles.
  ['ui/app.ts', 'Math.hypot(e.clientX', 'pointer drag distance (pixels)'],
  ['ui/app.ts', 'Math.hypot(p1.x - p2.x', 'pinch distance (pixels)'],
  ['ui/app.ts', 'Math.hypot(a.x - b.x', 'pinch distance (pixels)'],
];

function walk(dir: string, out: string[]): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

const list = process.argv.includes('--list');
let violations = 0;
let allowed = 0;
const byRule = new Map<string, number>();
for (const file of walk(SRC, [])) {
  const rel = relative(SRC, file).split('\\').join('/');
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
    for (const rule of RULES) {
      if (!rule.re.test(code)) continue;
      const allow =
        /\/\/\s*geo-ok\b/.test(line) || ALLOW.some(([f, sub]) => f === rel && (sub === '' || line.includes(sub)));
      if (allow) {
        allowed++;
        if (list) console.log(`  ok   ${rel}:${i + 1} [${rule.id}] ${line.trim()}`);
      } else {
        violations++;
        byRule.set(rule.id, (byRule.get(rule.id) ?? 0) + 1);
        console.log(`FAIL  ${rel}:${i + 1} [${rule.id}] ${line.trim()}\n        → ${rule.why}`);
      }
      break;
    }
  });
}
console.log(`\ngeo-check: ${violations} violation(s), ${allowed} allowlisted hit(s)` + (byRule.size ? ` — ${[...byRule].map(([k, v]) => `${k} ${v}`).join(', ')}` : ''));
process.exit(violations ? 1 : 0);
