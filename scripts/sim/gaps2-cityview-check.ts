/**
 * gaps2 City View + era city sprites check (A4 CSC-16, PRES-09, PRES-23, MV-06).
 *
 *   npx tsx scripts/sim/gaps2-cityview-check.ts            # assertions
 *   npx tsx scripts/sim/gaps2-cityview-check.ts --png out.png   # also a preview sheet (all styles)
 *
 * Checks: the layout is deterministic per city, places every drawn improvement and wonder
 * without overlap, grows with size, puts harbours at the waterfront; the renderer paints a
 * non-blank scene whose pixel owner map names every placed building; and the era style ->
 * city sprite sheet mapping (src/ui/cityStyleSprites.ts) covers every style.
 */
import fs from 'fs';
import { PNG } from 'pngjs';
import { layoutCityView, townRadius, type CityViewInput } from '../../src/ui/cityViewLayout';
import { renderCityView, animateCityView, CV_W, CV_H } from '../../src/ui/cityViewArt';
import { cityStyleVariant, CITY_STYLE_SHEET_ORDER } from '../../src/ui/cityStyleSprites';
import { CITY_STYLE_LABELS, type CityStyle } from '../../src/game/cityStyle';
import { BUILDINGS } from '../../src/game/types';

let fails = 0;
const ok = (cond: unknown, msg: string) => {
  if (!cond) {
    fails++;
    console.error('FAIL', msg);
  }
};

const base: CityViewInput = {
  cityId: 3,
  name: 'Rome',
  size: 9,
  buildings: ['palace', 'temple', 'granary', 'barracks', 'library', 'marketplace', 'walls', 'harbor', 'aqueduct', 'pyramids', 'colossus'],
  style: 'classical',
  water: 's',
  river: true,
  biome: 'grass',
  hills: false,
  mountains: true,
  forest: 0.3,
};

// Determinism
const a = layoutCityView(base);
const b = layoutCityView({ ...base });
ok(JSON.stringify(a) === JSON.stringify(b), 'layout is deterministic');
const other = layoutCityView({ ...base, cityId: 4, name: 'Antium' });
ok(JSON.stringify(a.objects) !== JSON.stringify(other.objects), 'different cities get different layouts');

// Every drawn building placed, no overlaps, footprints on the grid
const placed = new Set(a.objects.filter((o) => o.kind === 'improvement' || o.kind === 'wonder').map((o) => o.id));
for (const id of base.buildings) if (id !== 'walls') ok(placed.has(id), `placed ${id}`);
ok(a.unplaced.length === 0, `nothing unplaced (${a.unplaced.join(',')})`);
ok(a.walls, 'walls flag');
const occ = new Set<string>();
for (const o of a.objects) {
  for (let y = o.gy; y < o.gy + o.h; y++)
    for (let x = o.gx; x < o.gx + o.w; x++) {
      ok(x >= 0 && y >= 0 && x < a.n && y < a.n, `${o.id} inside grid`);
      ok(!occ.has(`${x},${y}`), `no overlap at ${x},${y} (${o.id})`);
      occ.add(`${x},${y}`);
      const onWaterOk = ['harbor', 'port', 'offshore_platform'].includes(o.id) && a.ground[y]![x] === 'water';
      ok(onWaterOk || !['water', 'river', 'road', 'plaza', 'bridge'].includes(a.ground[y]![x]!), `${o.id} not on ${a.ground[y]![x]}`);
    }
}
ok(a.objects.filter((o) => o.kind === 'wonder').every((o) => o.w === 2 && o.h === 2), 'wonders are 2x2 landmarks');
const harbor = a.objects.find((o) => o.id === 'harbor')!;
ok(a.ground[harbor.gy]![harbor.gx] === 'water', 'harbor built out on the water (a pier)');

// Size scaling
ok(townRadius(1) < townRadius(12), 'town radius grows with size');
const small = layoutCityView({ ...base, size: 2, buildings: [] });
const big = layoutCityView({ ...base, size: 16, buildings: [] });
const houses = (l: typeof small) => l.objects.filter((o) => o.kind === 'house').length;
ok(houses(big) > houses(small) * 2, `houses scale with size (${houses(small)} -> ${houses(big)})`);

// Every building id in the game can be laid out (big cities, all improvements + many wonders)
const all = BUILDINGS.map((x) => x.id);
const full = layoutCityView({ ...base, size: 30, buildings: all });
ok(full.unplaced.length === 0, `all buildings placed in a huge city (unplaced: ${full.unplaced.join(',')})`);

// Rendering: non-blank, the owner map names each placed building
const styles: CityStyle[] = ['bronze', 'classical', 'fareast', 'medieval', 'industrial', 'modern'];
const scenes = styles.map((style) => {
  const l = layoutCityView({ ...base, style });
  const s = renderCityView(l, { style, biome: 'grass', team: '#d83c30', size: base.size, mountains: true, hills: false, water: 's' });
  let opaque = 0;
  for (let i = 3; i < s.rgba.length; i += 4) if (s.rgba[i]) opaque++;
  ok(opaque > CV_W * CV_H * 0.3, `${style}: scene not blank (${opaque} px)`);
  const seen = new Set<number>();
  for (const o of s.owner) if (o >= 0) seen.add(o);
  for (let i = 0; i < s.items.length; i++) ok(seen.has(i), `${style}: ${s.items[i]!.id} visible (owns pixels)`);
  ok(s.items.some((it) => it.kind === 'wonder'), `${style}: has a wonder item`);
  ok(s.items.some((it) => it.id === 'walls'), `${style}: walls item`);
  const out = new Uint8ClampedArray(s.rgba.length);
  animateCityView(s, out, 5);
  ok(out.some((v, i) => v !== s.rgba[i]), `${style}: animation frame differs from the still`);
  return s;
});
// Styles really differ
const hash = (d: Uint8ClampedArray) => {
  let h = 2166136261;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i]!, 16777619);
  return h >>> 0;
};
ok(new Set(scenes.map((s) => hash(s.rgba))).size === styles.length, 'each style paints differently');

// Era style -> city sprite variant mapping
for (const st of Object.keys(CITY_STYLE_LABELS) as CityStyle[]) {
  const v = cityStyleVariant(st);
  ok(v >= 0 && v < CITY_STYLE_SHEET_ORDER.length && CITY_STYLE_SHEET_ORDER[v] === st, `sprite variant for ${st}`);
}
ok(cityStyleVariant(undefined) === -1, 'no style -> base sheet');
ok(cityStyleVariant('nonsense' as CityStyle) === -1, 'unknown style -> base sheet');
const metaUrl = new URL('../../public/assets/cities_styles.json', import.meta.url);
const meta = fs.existsSync(metaUrl) ? JSON.parse(fs.readFileSync(metaUrl, 'utf8')) : {};
ok(Array.isArray(meta.styles) && meta.styles.join() === CITY_STYLE_SHEET_ORDER.join(), 'cities_styles.json style order matches');
ok(fs.existsSync(new URL('../../public/assets/cities_styles.png', import.meta.url)), 'cities_styles.png exists');

// Optional preview sheet
const pi = process.argv.indexOf('--png');
if (pi > 0) {
  const k = 2;
  const cols = 2;
  const rows = Math.ceil(scenes.length / cols);
  const png = new PNG({ width: CV_W * k * cols, height: CV_H * k * rows });
  png.data.fill(0);
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 30;
    png.data[i + 1] = 24;
    png.data[i + 2] = 18;
    png.data[i + 3] = 255;
  }
  scenes.forEach((s, n) => {
    const ox = (n % cols) * CV_W * k;
    const oy = Math.floor(n / cols) * CV_H * k;
    const frame = new Uint8ClampedArray(s.rgba.length);
    animateCityView(s, frame, 3);
    for (let y = 0; y < CV_H * k; y++)
      for (let x = 0; x < CV_W * k; x++) {
        const si = (Math.floor(y / k) * CV_W + Math.floor(x / k)) * 4;
        if (!frame[si + 3]) continue;
        const di = ((oy + y) * png.width + ox + x) * 4;
        const al = frame[si + 3]! / 255;
        for (let c = 0; c < 3; c++) png.data[di + c] = frame[si + c]! * al + png.data[di + c]! * (1 - al);
      }
  });
  fs.writeFileSync(process.argv[pi + 1]!, PNG.sync.write(png));
  console.log('wrote', process.argv[pi + 1]);
}

if (fails) {
  console.error(`gaps2-cityview-check: ${fails} failure(s)`);
  process.exit(1);
}
console.log('gaps2-cityview-check: OK');
