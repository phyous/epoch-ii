/**
 * Art for the presentation wave (DIRECTION.md §7, tasks 11/14/33/34): the palace hall
 * layers, the five council advisors' busts and the tech emblems. Deterministic.
 *
 *   node scripts/art/build-moments.mjs
 *
 * Writes public/assets/palace.png (+ .json), advisors.png (+ .json), emblems.png (+ .json)
 * and contact sheets in docs/art/.
 */
import path from 'path';
import fs from 'fs';
import { Frame, writePNG, blit, contactSheet, scaleFrame, OUT, ROOT } from './lib.mjs';
import { palaceLayers, composeHall, PW, PH, AREA_ORDER } from './moments/palace.mjs';
import { emblemFrames, EMBLEM_ORDER } from './moments/emblems.mjs';
import { advisorFrames, AW, AH, ADVISOR_ORDER, MOODS, ADVISOR_ERAS } from './moments/advisors.mjs';

function sheetOf(frames, fw, fh, cols) {
  const rows = Math.ceil(frames.length / cols);
  const s = new Frame(fw * cols, fh * rows);
  frames.forEach((f, i) => blit(s, f, (i % cols) * fw, Math.floor(i / cols) * fh));
  return s;
}

export function buildPalace() {
  const layers = palaceLayers();
  writePNG(sheetOf(layers.map((l) => l.frame), PW, PH, 4), path.join(OUT, 'palace.png'));
  fs.writeFileSync(
    path.join(OUT, 'palace.json'),
    JSON.stringify({ frameW: PW, frameH: PH, cols: 4, tiers: 4, areas: AREA_ORDER }, null, 2) + '\n'
  );
  const doc = path.join(ROOT, 'docs/art');
  fs.mkdirSync(doc, { recursive: true });
  const halls = [0, 1, 2, 3].map((t) => ({ label: `all tier ${t}`, frame: composeHall(Object.fromEntries(AREA_ORDER.map((a) => [a, t]))) }));
  halls.push({ label: 'mixed', frame: composeHall({ walls: 2, windows: 1, hangings: 2, floor: 1, throne: 3, pillars: 1 }) });
  halls.push({ label: 'mixed 2', frame: composeHall({ walls: 3, windows: 3, hangings: 0, floor: 3, throne: 1, pillars: 2 }) });
  writePNG(contactSheet(halls, { cols: 2, k: 3, title: 'Epoch II palace hall 192x112' }), path.join(doc, 'contact-palace.png'));
  return layers;
}

export function buildAdvisors() {
  const frames = advisorFrames();
  // rows: era × 5 + advisor; columns: mood
  writePNG(sheetOf(frames.map((f) => f.frame), AW, AH, MOODS.length), path.join(OUT, 'advisors.png'));
  fs.writeFileSync(
    path.join(OUT, 'advisors.json'),
    JSON.stringify({ frameW: AW, frameH: AH, advisors: ADVISOR_ORDER, moods: MOODS, eras: ADVISOR_ERAS, rows: 'era * advisors.length + advisor' }, null, 2) + '\n'
  );
  // Contact sheet: one row per advisor, the four eras side by side (neutral, pleased, worried each).
  const byKey = new Map(frames.map((f) => [`${f.id}|${f.mood}|${f.era}`, f.frame]));
  const items = [];
  for (const id of ADVISOR_ORDER) for (const era of ADVISOR_ERAS) for (const mood of MOODS) items.push({ label: mood === 'neutral' ? era : mood, frame: byKey.get(`${id}|${mood}|${era}`) });
  writePNG(
    contactSheet(items, { cols: ADVISOR_ERAS.length * MOODS.length, k: 3, title: 'Epoch II council by era 48x48 - rows: steward merchant scholar marshal envoy' }),
    path.join(ROOT, 'docs/art/contact-advisors-eras.png')
  );
  // The original single-era sheet stays as the medieval set for reference.
  writePNG(
    contactSheet(frames.filter((f) => f.era === 'medieval').map((f) => ({ label: `${f.id} ${f.mood}`, frame: f.frame })), { cols: 3, k: 4, title: 'Epoch II council advisors 48x48' }),
    path.join(ROOT, 'docs/art/contact-advisors.png')
  );
  return frames;
}

export function buildEmblems() {
  const frames = emblemFrames();
  writePNG(sheetOf(frames.map((f) => f.frame), 32, 32, frames.length), path.join(OUT, 'emblems.png'));
  fs.writeFileSync(path.join(OUT, 'emblems.json'), JSON.stringify({ size: 32, emblems: EMBLEM_ORDER }, null, 2) + '\n');
  writePNG(contactSheet(frames.map((f) => ({ label: f.id, frame: f.frame })), { cols: 7, k: 4, title: 'Epoch II tech emblems 32x32' }), path.join(ROOT, 'docs/art/contact-emblems.png'));
  return frames;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  buildPalace();
  buildAdvisors();
  buildEmblems();
  console.log('moments art → public/assets/palace.png; contact sheets → docs/art');
}
