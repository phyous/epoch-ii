// endTurn timing (and an optional CPU profile) for a headless AI game.
//   npx tsx scripts/sim/perf.ts <seed> <turns> <mapSize> [profileFromTurn]
// Prints the average ms per endTurn over 10-turn windows ending at T100/T200/T300,
// the slowest turn, and the cost of one autosave (serialize + compress) at the end.
// With profileFromTurn, writes a .cpuprofile (Chrome DevTools / speedscope) covering
// the endTurns from that turn to the end: /tmp/epoch-perf-<size>-<seed>.cpuprofile.
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Session } from 'node:inspector/promises';
import fs from 'fs';
import { Game } from '../../src/game/game';
import { runAI } from '../../src/game/ai';
import { aiAnswerEvent, pendingEvents, resolveDiploEvent } from '../../src/game/diplomacy';
import { compressToUTF16 } from '../../src/game/lz';

const seed = Number(process.argv[2] ?? 1);
const turns = Number(process.argv[3] ?? 300);
const size = (process.argv[4] ?? 'large') as any;
const profFrom = process.argv[5] ? Number(process.argv[5]) : null;

const g = new Game({ mapSize: size, difficulty: 'prince', playerCivId: 0, seed, opponents: 3, barbarians: 'restless' });
const ms: number[] = [];
const seatMs: number[] = [];
let session: Session | null = null;
for (let t = 0; t < turns && !g.victory; t++) {
  if (profFrom != null && g.turn + 1 >= profFrom && !session) {
    session = new Session();
    session.connect();
    await session.post('Profiler.enable');
    await session.post('Profiler.start');
  }
  const s0 = performance.now();
  if (g.civs[0]!.alive) runAI(g, 0, { forceSeat: true });
  seatMs[g.turn + 1] = performance.now() - s0;
  const e0 = performance.now();
  g.endTurn();
  ms[g.turn] = performance.now() - e0;
  for (const ev of [...pendingEvents(g)]) resolveDiploEvent(g, ev, aiAnswerEvent(g, ev));
}
if (session) {
  const { profile } = await session.post('Profiler.stop');
  const out = `/tmp/epoch-perf-${size}-${seed}.cpuprofile`;
  fs.writeFileSync(out, JSON.stringify(profile));
  console.log(`profile: ${out}`);
}
const win = (arr: number[], k: number) => {
  const w = arr.slice(Math.max(1, k - 9), k + 1).filter((x) => x != null);
  return w.length ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : NaN;
};
const a0 = performance.now();
const json = JSON.stringify(g.serialize());
const packed = compressToUTF16(json);
const saveMs = Math.round(performance.now() - a0);
const worst = ms.reduce((b, v, i) => (v != null && v > (ms[b] ?? -1) ? i : b), 1);
console.log(
  `${size} seed ${seed} to T${g.turn} (${g.map.width}x${g.map.height}, ${g.cities.length} cities, ${g.units.length} units)` +
    ` | endTurn ms T100 ${win(ms, 100)} T200 ${win(ms, 200)} T300 ${win(ms, 300)} | worst T${worst} ${Math.round(ms[worst] ?? 0)}` +
    ` | seat-0 AI ms T300 ${win(seatMs, 300)} | autosave ${saveMs} ms (${(json.length / 1024).toFixed(0)} KB -> ${(packed.length * 2 / 1024).toFixed(0)} KB)`
);
