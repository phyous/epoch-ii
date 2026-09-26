// How much the AI uses the east–west seam in a round world: unit steps across it,
// cities founded within 2 columns of it, attacks across it and captured cities near it.
//   npx tsx scripts/sim/seam-ai.ts <seedFrom> <seedTo> <turns> <mapSize>
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { runAI } from '../../src/game/ai';
import { BARBARIAN_CIV_ID } from '../../src/game/types';
import { aiAnswerEvent, pendingEvents, resolveDiploEvent } from '../../src/game/diplomacy';

const from = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? from);
const turns = Number(process.argv[4] ?? 200);
const size = (process.argv[5] ?? 'small') as never;
for (let seed = from; seed <= to; seed++) {
  const g = new Game({ mapSize: size, difficulty: 'prince', playerCivId: 0, seed, opponents: 3, barbarians: 'restless' });
  const W = g.map.width;
  const nearSeam = (x: number) => Math.min(x, W - 1 - x) <= 1;
  let crossings = 0;
  let attacksAcross = 0;
  const move = g.moveUnit.bind(g);
  g.moveUnit = (u, x, y, o) => {
    const fx = u.x;
    const ok = move(u, x, y, o);
    if (ok && Math.abs(u.x - fx) > 1) crossings++;
    return ok;
  };
  const atk = g.tryAttack.bind(g);
  g.tryAttack = (u, x, y) => {
    if (Math.abs(((x % W) + W) % W - u.x) > 1) attacksAcross++;
    return atk(u, x, y);
  };
  for (let t = 0; t < turns && g.screen === 'playing'; t++) {
    for (const civ of g.civs) if (civ.alive && civ.inGame && !civ.isBarbarian) runAI(g, civ.id);
    for (const ev of pendingEvents(g)) resolveDiploEvent(g, ev, aiAnswerEvent(g, ev));
    g.endTurn();
  }
  const seamCities = g.cities.filter((c) => nearSeam(c.x));
  console.log(
    `seed ${seed} ${size} T${g.turn}: wrap=${!!g.map.wrap} W=${W} seam crossings ${crossings}, attacks across ${attacksAcross}, cities ${g.cities.length} (${seamCities.length} within 1 of the seam: ${seamCities.map((c) => `${c.name}@${c.x}`).join(', ')}), barbarian-held ${g.cities.filter((c) => c.civId === BARBARIAN_CIV_ID).length}`
  );
}
