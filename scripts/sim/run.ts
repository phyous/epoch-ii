// Headless AI-vs-AI simulation: player seat is driven by the same AI.
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { runAI } from '../../src/game/ai';
import { CIVS } from '../../src/game/types';

const seed = Number(process.argv[2] ?? 1);
const turns = Number(process.argv[3] ?? 300);
const size = (process.argv[4] ?? 'small') as any;
const g = new Game({ mapSize: size, difficulty: 'prince', playerCivId: 0, seed, opponents: 3, barbarians: 'restless' });
const t0 = Date.now();
for (let t = 0; t < turns && !g.victory; t++) {
  const p = g.civs[0]!;
  if (p.alive) { if (!p.researching) { /* ai picks */ } const pc = g.config.playerCivId; (g.config as any).playerCivId = -1; runAI(g, 0); (g.config as any).playerCivId = pc; }
  g.endTurn();
  if (g.turn % 25 === 0 || g.victory) {
    const rows = g.civs.filter((c) => c.inGame).map((c) => {
      const cs = g.cities.filter((x) => x.civId === c.id);
      const us = g.units.filter((x) => x.civId === c.id);
      const pop = cs.reduce((a, x) => a + x.size, 0);
      return `${CIVS[c.id]!.name.slice(0, 6)}:${c.alive ? '' : 'X'} c${cs.length} p${pop} u${us.length} t${c.techs.length} g${c.gold} ${c.government.slice(0, 4)} war[${c.atWar.join(',')}]`;
    });
    console.log(`T${g.turn} Y${g.year} | ${rows.join(' | ')}`);
  }
}
console.log('victory', g.victory, 'ms', Date.now() - t0);
const kinds: Record<string, number> = {};
for (const l of g.logEntries) kinds[l.kind] = (kinds[l.kind] ?? 0) + 1;
console.log(kinds);
if (process.env.LOG) for (const l of g.logEntries) console.log(l.turn, l.kind, l.text);
