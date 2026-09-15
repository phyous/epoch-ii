import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

const ASSETS = '/workspace/epoch-ii/public/assets';
const OUT = '/workspace/epoch-ii/docs/art/AUDIT_2026-09-15.md';
const SCREENSHOTS = '/workspace/epoch-ii/docs/screenshots';

const LOCKED = [
  '#14100C','#123060','#204E84','#3876A8','#96C4DC','#244E22','#3A702C','#589438','#80B248',
  '#6C602C','#94803A','#B29E4E','#16381A','#225824','#347C30','#483018','#4E4428','#70623A',
  '#948858','#3A3844','#62606E','#9492A0','#E4E8F2','#9E7A3A','#BC9A52','#DABE76','#283E28',
  '#3A5432','#2A4C44','#2E6C9E','#4E94BE','#A82A24','#2A489E','#247034','#622A8A','#C6B28A',
  '#8A7658','#FFD65A','#DAA880','#2E52AC','#AC2A2A','#2A803E','#702A98','#B0B6C0','#5C626E',
  '#704A24','#DAB02A','#101420','#242C3C','#1C2030','#B49440','#DCBC60','#E4D09E'
];
const LOCKED_SET = new Set(LOCKED.map(h => h.toUpperCase()));

const SPECS = {
  // exact canvas sizes from style guide / generation log
  'terrain_ocean.png': [64,32],
  'terrain_grassland.png': [64,32],
  'terrain_plains.png': [64,32],
  'terrain_forest.png': [64,32],
  'terrain_hills.png': [64,32],
  'terrain_mountains.png': [64,32],
  'terrain_desert.png': [64,32],
  'terrain_swamp.png': [64,32],
  'terrain_river.png': [64,32],
  'fog.png': [64,32],
  'unexplored.png': [64,32],
  'units.png': [128,192],
  'cities.png': [192,192],
  'icons.png': [224,16],
  // improvements: horizontal strip of 64x32 — height 32, width multiple of 64
  'improvements.png': null, // special
  'wonders.png': null,
  'ui_panel.png': null,
  'ui_button.png': null,
  'ui_button_hover.png': null,
  'minimap_frame.png': null,
  'title_banner.png': null,
};

const ROOF = {
  0: { name: 'Aurora', hex: '#2A489E' },
  1: { name: 'Solara', hex: '#A82A24' },
  2: { name: 'Verdant', hex: '#247034' },
  3: { name: 'Obsidian', hex: '#622A8A' },
};

function hex(r,g,b) {
  return '#' + [r,g,b].map(x => x.toString(16).padStart(2,'0')).join('').toUpperCase();
}

function loadPng(p) {
  const buf = fs.readFileSync(p);
  return PNG.sync.read(buf);
}

function analyzePalette(png) {
  const { width, height, data } = png;
  let opaque = 0, off = 0;
  const offColors = new Map();
  const allOpaqueColors = new Map();
  for (let i = 0; i < width*height; i++) {
    const o = i*4;
    const a = data[o+3];
    if (a <= 200) continue;
    opaque++;
    const h = hex(data[o], data[o+1], data[o+2]);
    allOpaqueColors.set(h, (allOpaqueColors.get(h)||0)+1);
    if (!LOCKED_SET.has(h)) {
      off++;
      offColors.set(h, (offColors.get(h)||0)+1);
    }
  }
  const top10 = [...offColors.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10);
  const pct = opaque === 0 ? 0 : (100 * off / opaque);
  return { opaque, off, pct, top10, uniqueOpaque: allOpaqueColors.size, allOpaqueColors };
}

function shannonEntropy(colorCounts, total) {
  if (total === 0) return 0;
  let e = 0;
  for (const c of colorCounts.values()) {
    const p = c / total;
    e -= p * Math.log2(p);
  }
  return e;
}

function boundingBox(png, x0, y0, fw, fh) {
  const { width, data } = png;
  let minX=fw, minY=fh, maxX=-1, maxY=-1, opaque=0;
  for (let y=0; y<fh; y++) {
    for (let x=0; x<fw; x++) {
      const o = ((y0+y)*width + (x0+x))*4;
      const a = data[o+3];
      if (a > 200) {
        opaque++;
        if (x < minX) minX=x;
        if (y < minY) minY=y;
        if (x > maxX) maxX=x;
        if (y > maxY) maxY=y;
      }
    }
  }
  if (maxX < 0) return { opaque:0, bbW:0, bbH:0, minX:null, minY:null, maxX:null, maxY:null, edgeBleed:0 };
  // check transparent cleanliness: any semi-transparent fringe? count a in 1..200 near opaque? or any non-zero alpha outside bb?
  // "clean transparent bg" = pixels outside silhouette have a==0 (or nearly). Count fringe: a in 1..200
  let fringe = 0;
  let nonZeroOutside = 0;
  for (let y=0; y<fh; y++) {
    for (let x=0; x<fw; x++) {
      const o = ((y0+y)*width + (x0+x))*4;
      const a = data[o+3];
      if (a > 0 && a <= 200) fringe++;
    }
  }
  return { opaque, bbW: maxX-minX+1, bbH: maxY-minY+1, minX, minY, maxX, maxY, fringe };
}

function cityRoofHue(png, civ, tier) {
  const sx = civ * 48, sy = tier * 48;
  const { width, data } = png;
  const target = ROOF[civ].hex.toUpperCase();
  let roofPx = 0, opaque = 0;
  const colorCounts = new Map();
  for (let y=0; y<48; y++) {
    for (let x=0; x<48; x++) {
      const o = ((sy+y)*width + (sx+x))*4;
      const a = data[o+3];
      if (a <= 200) continue;
      opaque++;
      const h = hex(data[o], data[o+1], data[o+2]);
      colorCounts.set(h, (colorCounts.get(h)||0)+1);
      if (h === target) roofPx++;
    }
  }
  // also check cloth colors as secondary
  const cloth = {0:'#2E52AC',1:'#AC2A2A',2:'#2A803E',3:'#702A98'}[civ];
  const clothPx = colorCounts.get(cloth) || 0;
  const topColors = [...colorCounts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5);
  return { opaque, roofPx, clothPx, target, topColors };
}

function describeScreenshot(p) {
  if (!fs.existsSync(p)) return null;
  const png = loadPng(p);
  const st = fs.statSync(p);
  return { w: png.width, h: png.height, bytes: st.size, path: p };
}

// --- main ---
const files = fs.readdirSync(ASSETS).filter(f => f.endsWith('.png')).sort();
const results = [];

for (const f of files) {
  const p = path.join(ASSETS, f);
  const st = fs.statSync(p);
  const png = loadPng(p);
  const pal = analyzePalette(png);
  const ent = shannonEntropy(pal.allOpaqueColors, pal.opaque);
  let dimOk = null;
  let dimNote = '';
  if (SPECS[f] && Array.isArray(SPECS[f])) {
    const [ew,eh] = SPECS[f];
    dimOk = png.width===ew && png.height===eh;
    dimNote = dimOk ? `OK ${png.width}x${png.height}` : `MISMATCH got ${png.width}x${png.height} want ${ew}x${eh}`;
  } else if (f === 'improvements.png') {
    dimOk = png.height===32 && png.width%64===0;
    dimNote = `${png.width}x${png.height} (expect h=32, w%64=0) ${dimOk?'OK':'MISMATCH'}`;
  } else if (f.startsWith('terrain_') || f==='fog.png' || f==='unexplored.png') {
    dimOk = png.width===64 && png.height===32;
    dimNote = dimOk ? `OK 64x32` : `MISMATCH ${png.width}x${png.height}`;
  } else {
    dimNote = `${png.width}x${png.height} (no fixed canvas in style table)`;
  }
  results.push({
    file: f, bytes: st.size, w: png.width, h: png.height, dimOk, dimNote,
    opaque: pal.opaque, off: pal.off, pct: pal.pct, top10: pal.top10,
    uniqueOpaque: pal.uniqueOpaque, entropy: ent,
  });
}

// units frames
const unitsPng = loadPng(path.join(ASSETS,'units.png'));
const unitsJson = JSON.parse(fs.readFileSync(path.join(ASSETS,'units.json'),'utf8'));
const unitFrames = [];
for (let i=0; i<unitsJson.types.length; i++) {
  const col = i % unitsJson.cols;
  const row = Math.floor(i / unitsJson.cols);
  const x0 = col * unitsJson.frameW;
  const y0 = row * unitsJson.frameH;
  const bb = boundingBox(unitsPng, x0, y0, unitsJson.frameW, unitsJson.frameH);
  unitFrames.push({ idx:i, typeId: unitsJson.types[i], ...bb, enough: bb.opaque > 40, clean: bb.fringe === 0 });
}
// also check empty slots 22-23
for (let i=22; i<24; i++) {
  const col = i % unitsJson.cols;
  const row = Math.floor(i / unitsJson.cols);
  const x0 = col * unitsJson.frameW;
  const y0 = row * unitsJson.frameH;
  const bb = boundingBox(unitsPng, x0, y0, unitsJson.frameW, unitsJson.frameH);
  unitFrames.push({ idx:i, typeId: `(empty slot ${i})`, ...bb, enough: false, clean: bb.fringe===0 && bb.opaque===0 });
}

// cities
const citiesPng = loadPng(path.join(ASSETS,'cities.png'));
const cityCells = [];
for (let civ=0; civ<4; civ++) {
  for (let tier=0; tier<4; tier++) {
    const r = cityRoofHue(citiesPng, civ, tier);
    cityCells.push({ civ, tier, civName: ROOF[civ].name, ...r, hasContent: r.opaque > 40 });
  }
}

// art-raw extras
const artRaw = '/workspace/epoch-ii/art-raw';
const atlasExtras = ['unit_phalanx.png','unit_legion.png','unit_musketeer.png','unit_diplomat.png'];
const extrasPresent = atlasExtras.filter(f => fs.existsSync(path.join(artRaw,f)));

// screenshots
const shots = ['title.png','in-game.png','victory.png'].map(f => {
  const p = path.join(SCREENSHOTS,f);
  try { return { name:f, ...describeScreenshot(p) }; } catch(e) { return { name:f, error:String(e) }; }
});

// thin terrain heuristic: unique opaque colors low OR entropy low for a 64x32 diamond
// A rich tile might have 8-20 unique; "thin" if uniqueOpaque <= 6 or entropy < 2.0 among opaque
const terrainFiles = results.filter(r => r.file.startsWith('terrain_'));
const thinFlag = terrainFiles.filter(r => r.uniqueOpaque <= 8 || r.entropy < 2.2);

// Build report
const lines = [];
const L = (s='') => lines.push(s);

L('# Epoch II — Packed Art Audit');
L('');
L('**Date:** 2026-09-15 (PT)');
L('**Scope:** `public/assets/*.png` vs `docs/art/STYLE_GUIDE.md` locked palette + size specs');
L('**Method:** Node + pngjs; opaque = alpha > 200; palette match = exact RGB hex');
L('**Rule:** Report only — no assets recolored or overwritten.');
L('');
L('Ground truth: STYLE_GUIDE.md · GENERATION_LOG.md · live UNIT_TYPES (22) in units.json');
L('');

L('## What landed');
L('');
L(`- **${files.length}** PNG files in \`public/assets/\``);
L(`- Units atlas: **${unitsJson.types.length}** types (live UNIT_TYPES), sheet **${unitsPng.width}×${unitsPng.height}**, frames ${unitsJson.frameW}×${unitsJson.frameH}, cols ${unitsJson.cols}`);
L(`- Cities atlas: **192×192**, 4×4 grid of 48×48 (civ × tier)`);
L(`- Icons: **${JSON.parse(fs.readFileSync(path.join(ASSETS,'icons.json'),'utf8')).icons.length}** icons @ 16×16 → sheet ${results.find(r=>r.file==='icons.png').w}×${results.find(r=>r.file==='icons.png').h}`);
L(`- Terrain: 9 biome tiles + fog + unexplored at 64×32`);
L(`- ATLAS extras in art-raw only: ${extrasPresent.join(', ') || '(none found)'}`);
L(`- Screenshots present: ${shots.filter(s=>s.w).map(s=>`${s.name} ${s.w}×${s.h} (${s.bytes} B)`).join('; ')}`);
L('');
L('### Dimension check (all public PNGs)');
L('');
L('| File | Size (B) | Dims | Spec |');
L('|------|----------|------|------|');
for (const r of results) {
  const ok = r.dimOk === true ? 'PASS' : (r.dimOk === false ? 'FAIL' : 'n/a');
  L(`| \`${r.file}\` | ${r.bytes} | ${r.w}×${r.h} | ${ok} — ${r.dimNote} |`);
}
L('');
L('### Palette summary (opaque a>200)');
L('');
L('| File | Opaque px | Off-palette | % off | Unique opaque | Entropy (bits) |');
L('|------|-----------|-------------|-------|---------------|----------------|');
for (const r of results) {
  L(`| \`${r.file}\` | ${r.opaque} | ${r.off} | ${r.pct.toFixed(2)}% | ${r.uniqueOpaque} | ${r.entropy.toFixed(3)} |`);
}
L('');

L('## What drifted');
L('');
let finding = 0;
const driftFindings = [];

function addFinding(text, meta) {
  finding++;
  const line = `${finding}. ${text}`;
  L(line);
  driftFindings.push({ n: finding, text, ...meta });
}

// dim mismatches
for (const r of results) {
  if (r.dimOk === false) {
    addFinding(`**Dimension mismatch** \`${r.file}\`: ${r.dimNote}`, { kind:'dim', file:r.file, pct:r.pct });
  }
}

// off-palette
for (const r of results) {
  if (r.off > 0) {
    const top = r.top10.map(([c,n]) => `${c}×${n}`).join(', ');
    addFinding(`**Off-palette** \`${r.file}\`: **${r.pct.toFixed(2)}%** off (${r.off}/${r.opaque} opaque px). Top off-palette: ${top || '(none)'}`, {
      kind:'palette', file:r.file, pct:r.pct, off:r.off, opaque:r.opaque, top10:r.top10
    });
  }
}

// units frames
L('');
L('### Units frames (32×32 slices, 22 types + slots 22–23)');
L('');
L('| idx | typeId | bbox WxH | opaque px | >40? | fringe (a 1–200) | clean bg? |');
L('|-----|--------|----------|-----------|------|------------------|-----------|');
for (const u of unitFrames) {
  const bb = u.opaque === 0 ? 'empty' : `${u.bbW}×${u.bbH} @(${u.minX},${u.minY})–(${u.maxX},${u.maxY})`;
  L(`| ${u.idx} | ${u.typeId} | ${bb} | ${u.opaque} | ${u.enough?'yes':'NO'} | ${u.fringe} | ${u.clean?'yes':'no'} |`);
}
L('');

for (const u of unitFrames.filter(u => u.idx < 22)) {
  if (!u.enough) {
    addFinding(`**Weak silhouette** units frame **${u.idx}** \`${u.typeId}\`: opaque=${u.opaque} (need >40), bbox=${u.bbW}×${u.bbH}`, {
      kind:'silhouette', frame:u.idx, typeId:u.typeId, opaque:u.opaque
    });
  }
  if (!u.clean) {
    addFinding(`**Dirty transparency** units frame **${u.idx}** \`${u.typeId}\`: fringe px (1≤a≤200)=${u.fringe}`, {
      kind:'fringe', frame:u.idx, typeId:u.typeId, fringe:u.fringe
    });
  }
}
for (const u of unitFrames.filter(u => u.idx >= 22)) {
  if (u.opaque > 0 || u.fringe > 0) {
    addFinding(`**Non-empty spare slot** units frame **${u.idx}**: opaque=${u.opaque}, fringe=${u.fringe} (expected empty)`, {
      kind:'slot', frame:u.idx, opaque:u.opaque
    });
  }
}

// cities
L('');
L('### Cities 4×4 cells (sx=civ*48, sy=tier*48)');
L('');
L('| civ | tier | name | opaque | roof hex px | cloth px | has content? | top opaque colors |');
L('|-----|------|------|--------|-------------|----------|--------------|-------------------|');
for (const c of cityCells) {
  const tops = c.topColors.map(([h,n])=>`${h}×${n}`).join(', ');
  L(`| ${c.civ} | ${c.tier} | ${c.civName} | ${c.opaque} | ${c.target} = ${c.roofPx} | ${c.clothPx} | ${c.hasContent?'yes':'NO'} | ${tops} |`);
}
L('');

for (const c of cityCells) {
  if (!c.hasContent) {
    addFinding(`**Empty city cell** civ=${c.civ} (${c.civName}) tier=${c.tier}: opaque=${c.opaque}`, {
      kind:'city', civ:c.civ, tier:c.tier, opaque:c.opaque
    });
  }
  if (c.hasContent && c.roofPx === 0) {
    addFinding(`**Roof hue missing** civ=${c.civ} (${c.civName}) tier=${c.tier}: 0 px of locked roof ${c.target} (opaque=${c.opaque}). Top: ${c.topColors.slice(0,3).map(([h,n])=>`${h}×${n}`).join(', ')}`, {
      kind:'roof', civ:c.civ, tier:c.tier, roofPx:0, target:c.target
    });
  }
}

// thin terrain
L('');
L('### Terrain thinness (unique opaque colors / entropy)');
L('');
L('| File | Unique opaque | Entropy | Bytes | Flag |');
L('|------|---------------|---------|-------|------|');
for (const r of terrainFiles) {
  const flag = (r.uniqueOpaque <= 8 || r.entropy < 2.2) ? 'THIN' : 'ok';
  L(`| \`${r.file}\` | ${r.uniqueOpaque} | ${r.entropy.toFixed(3)} | ${r.bytes} | ${flag} |`);
}
L('');
L('Heuristic: THIN if uniqueOpaque ≤ 8 OR entropy < 2.2 bits among opaque pixels (massing may still read, but sheet looks sparse vs style “chunky + soft noise”).');
L('');

for (const r of thinFlag) {
  addFinding(`**Thin terrain** \`${r.file}\`: uniqueOpaque=${r.uniqueOpaque}, entropy=${r.entropy.toFixed(3)}, bytes=${r.bytes}, %off=${r.pct.toFixed(2)}`, {
    kind:'thin', file:r.file, unique:r.uniqueOpaque, entropy:r.entropy, pct:r.pct, bytes:r.bytes
  });
}

// per-file top10 detail section for any off-palette
L('');
L('### Off-palette top-10 detail (files with off>0)');
L('');
for (const r of results.filter(r => r.off > 0)) {
  L(`**\`${r.file}\`** — ${r.pct.toFixed(2)}% off (${r.off}/${r.opaque})`);
  if (r.top10.length === 0) L('- (no off colors listed)');
  else {
    L('| Rank | Hex | Px |');
    L('|------|-----|----|');
    r.top10.forEach(([c,n],i) => L(`| ${i+1} | \`${c}\` | ${n} |`));
  }
  L('');
}

if (finding === 0) {
  L('_No drift findings measured._');
  L('');
}

L('## Missing / atlas notes');
L('');
L('- Live atlas uses **22** UNIT_TYPES (settler…freight) — correct for game; not the old 21-id ATLAS_LAYOUT proposal.');
L(`- ATLAS extras present only under \`art-raw/\`: ${extrasPresent.map(f=>`\`${f}\``).join(', ') || 'none'}.`);
L('- Spare sheet slots 22–23 on units.png: ' + unitFrames.filter(u=>u.idx>=22).map(u=>`idx ${u.idx} opaque=${u.opaque}`).join('; ') + '.');
L('- JSON sidecars present: units.json, cities.json, icons.json.');
L('- No assets were modified by this audit.');
L('');

// Screenshots visual notes
L('### Screenshots (readable via pngjs dims; visual prose if openable)');
L('');
try {
  // Try reading screenshots as images via writing dims; attempt Read tool later for visual
  for (const s of shots) {
    if (s.w) L(`- \`${s.name}\`: ${s.w}×${s.h}, ${s.bytes} bytes`);
    else L(`- \`${s.name}\`: unavailable (${s.error||'missing'})`);
  }
} catch(e) {}
L('');

// Priority
const redoCandidates = [];
// prioritize: high off-palette, weak silhouettes, missing roof, thin terrain
const weakUnits = unitFrames.filter(u => u.idx < 22 && !u.enough);
const missingRoof = cityCells.filter(c => c.hasContent && c.roofPx === 0);
const highOff = results.filter(r => r.pct > 5).sort((a,b)=>b.pct-a.pct);

let redoFirst = 'No critical redo — holdings look locked-palette clean.';
if (weakUnits.length > 0) {
  redoFirst = `Redo units frames with opaque≤40 first: ${weakUnits.map(u=>`${u.idx}:${u.typeId}(${u.opaque}px)`).join(', ')}.`;
} else if (missingRoof.length > 0) {
  redoFirst = `Redo city roof hues missing locked civ color: ${missingRoof.map(c=>`${c.civName} t${c.tier}`).join(', ')}.`;
} else if (highOff.length > 0) {
  redoFirst = `Redo highest off-palette first: ${highOff[0].file} at ${highOff[0].pct.toFixed(2)}% (${highOff[0].off}/${highOff[0].opaque} px).`;
} else if (thinFlag.length > 0) {
  const worst = [...thinFlag].sort((a,b)=>a.uniqueOpaque-b.uniqueOpaque || a.entropy-b.entropy)[0];
  redoFirst = `Enrich thin terrain first: ${worst.file} (uniqueOpaque=${worst.uniqueOpaque}, entropy=${worst.entropy.toFixed(3)}).`;
} else if (results.some(r => r.dimOk === false)) {
  const d = results.find(r => r.dimOk === false);
  redoFirst = `Fix dimension mismatch first: ${d.file} — ${d.dimNote}.`;
}

const holding = (weakUnits.length === 0 && missingRoof.length === 0 && highOff.length === 0 && results.every(r => r.dimOk !== false) && results.every(r => r.pct < 1.0));
// holding yes if dims ok, palette essentially clean (<1%), silhouettes ok, roofs present
// thin terrain alone may still hold as placeholders

L('## Redo first');
L('');
L(redoFirst);
L('');
L('## Holding?');
L('');
L(holding ? '**yes** — dimensions match, silhouettes >40 opaque, city roof hues present, off-palette <1% across sheets.' : '**no** — see numbered drift findings above.');
L('');
L('---');
L('');
L('*Measured only. Locked palette = 53 hexes from STYLE_GUIDE. Opaque threshold a>200.*');

// Write JSON sidecar for parent summary
const summary = {
  report: OUT,
  redoFirst,
  holding,
  findingCount: finding,
  topDrift: driftFindings.slice(0, 20).map(d => ({ n:d.n, text:d.text, kind:d.kind, pct:d.pct, off:d.off, file:d.file, frame:d.frame, typeId:d.typeId, opaque:d.opaque })),
  results: results.map(r => ({ file:r.file, w:r.w, h:r.h, bytes:r.bytes, opaque:r.opaque, off:r.off, pct:+r.pct.toFixed(4), unique:r.uniqueOpaque, entropy:+r.entropy.toFixed(4), dimOk:r.dimOk })),
  unitFrames: unitFrames.map(u => ({ idx:u.idx, typeId:u.typeId, opaque:u.opaque, bbW:u.bbW, bbH:u.bbH, fringe:u.fringe, enough:u.enough, clean:u.clean })),
  cityCells: cityCells.map(c => ({ civ:c.civ, tier:c.tier, name:c.civName, opaque:c.opaque, roofPx:c.roofPx, target:c.target, hasContent:c.hasContent })),
  thinTerrain: thinFlag.map(r => r.file),
};

fs.writeFileSync(OUT, lines.join('\n'));
fs.writeFileSync('/tmp/audit-summary.json', JSON.stringify(summary, null, 2));
console.log('Wrote', OUT);
console.log('Findings:', finding);
console.log('Redo:', redoFirst);
console.log('Holding:', holding);
console.log('Thin:', thinFlag.map(r=>r.file).join(', '));
console.log('HighOff:', highOff.slice(0,5).map(r=>`${r.file}:${r.pct.toFixed(2)}%`).join(', '));
