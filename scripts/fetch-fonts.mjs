// One-time font fetch: downloads the latin-subset woff2 files of the Epoch II type pairing
// (Cinzel, Alegreya, Alegreya Sans; all SIL OFL 1.1) from the @fontsource packages on jsDelivr
// into src/ui/fonts/. The files are committed, so this only needs re-running to change weights.
// Usage: node scripts/fetch-fonts.mjs
import fs from 'fs';
const CDN = 'https://cdn.jsdelivr.net/npm/@fontsource';
const FILES = [
  ['cinzel', 'cinzel-latin-600-normal'],
  ['cinzel', 'cinzel-latin-700-normal'],
  ['alegreya', 'alegreya-latin-400-normal'],
  ['alegreya', 'alegreya-latin-400-italic'],
  ['alegreya', 'alegreya-latin-500-italic'],
  ['alegreya', 'alegreya-latin-700-normal'],
  ['alegreya-sans', 'alegreya-sans-latin-400-normal'],
  ['alegreya-sans', 'alegreya-sans-latin-500-normal'],
  ['alegreya-sans', 'alegreya-sans-latin-700-normal'],
  ['alegreya-sans', 'alegreya-sans-latin-800-normal'],
];
const out = new URL('../src/ui/fonts/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
for (const [pkg, file] of FILES) {
  const res = await fetch(`${CDN}/${pkg}@5/files/${file}.woff2`);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(new URL(`${file}.woff2`, out), buf);
  console.log(file, buf.length, 'bytes');
}
