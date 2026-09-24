/**
 * Regenerate every game sprite sheet + contact sheet (deterministic):
 *   units.png, cities.png, buildings.png, wonders.png, specials.png, improvements.png,
 *   icons.png, city-ui/*.png, terrain_atlas.png, terrain_river_sheet.png, terrain_*.png,
 *   fog.png, unexplored.png  (+ the matching .json metadata)
 *   docs/art/contact-*.png
 *
 *   npm run assets
 */
import path from 'path';
import fs from 'fs';
import { buildUnits, FW } from './build-units.mjs';
import { buildCities } from './build-cities.mjs';
import { buildIcons, writeIconContacts } from './build-icons.mjs';
import { buildTerrain } from './build-terrain.mjs';
import { contactSheet, writePNG, tint, ROOT } from './lib.mjs';

export function buildAll() {
  const units = buildUnits();
  const civs = ['#3b67d1', '#d83c30', '#e8d838', '#48a060'];
  const doc = path.join(ROOT, 'docs/art');
  fs.mkdirSync(doc, { recursive: true });
  writePNG(
    contactSheet(units.map((f, i) => ({ label: f.id, frame: tint(f.frame, civs[i % civs.length]) })), { cols: 8, k: 3, title: `Epoch II units ${FW}x${FW} - team colour cycled over 4 civs` }),
    path.join(doc, 'contact-units.png')
  );
  const cities = buildCities();
  const cityItems = [];
  for (const c of civs) for (const f of cities) cityItems.push({ label: f.id, frame: tint(f.frame, c) });
  writePNG(contactSheet(cityItems, { cols: 8, k: 3, title: 'Epoch II cities 64x64 - tiers 0-3 open/walled x 4 civ tints' }), path.join(doc, 'contact-cities.png'));
  writeIconContacts(buildIcons());
  buildTerrain();
  console.log('game art: terrain, units, cities, buildings, wonders, specials, overlays, icons → public/assets; contact sheets → docs/art');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) buildAll();
