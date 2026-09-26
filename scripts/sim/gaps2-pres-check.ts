// gaps2 presentation (PRES-20): the per-turn score history that the animated end screen
// replays is recorded while playing, persisted in saves, restored on load, and old saves
// without it still load (empty history, then it fills again).
//   npx tsx scripts/sim/gaps2-pres-check.ts
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
  clear: () => store.clear(),
};
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { saveGame } from '../../src/game/save';
import { GRAPHIC_OPTIONS, gamePref, setGamePref } from '../../src/ui/reportPrefs';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}

function play(g: Game, n: number): void {
  for (let i = 0; i < n && !g.victory; i++) {
    const pc = g.config.playerCivId;
    g.config.playerCivId = -1;
    g.runAiCiv(pc);
    g.config.playerCivId = pc;
    g.endTurn();
  }
}

console.log('-- score history recorded while playing');
const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 });
play(g, 26);
const hist = g.scoreHistory;
check('history has several samples', hist.length >= 5, `${hist.length} samples by turn ${g.turn}`);
check('samples are in turn order', hist.every((h, i) => i === 0 || h.t > hist[i - 1]!.t));
check('each sample carries a year and per-civ scores', hist.every((h) => typeof h.y === 'number' && Object.keys(h.s).length > 0));
check('the player is charted', hist.every((h) => h.s[g.config.playerCivId] !== undefined));

console.log('-- persisted and restored');
g.save();
const loaded = Game.tryLoad();
check('save loads', !!loaded);
check('history restored exactly', JSON.stringify(loaded?.scoreHistory) === JSON.stringify(hist), `${loaded?.scoreHistory.length} samples`);
if (loaded) {
  play(loaded, 6);
  check('restored history keeps growing', loaded.scoreHistory.length > hist.length);
}

console.log('-- old saves without scoreHistory');
const old = JSON.parse(JSON.stringify(g.serialize())) as Record<string, unknown>;
delete old.scoreHistory;
saveGame(old);
const legacy = Game.tryLoad();
check('old save loads', !!legacy);
check('history defaults to an empty array', Array.isArray(legacy?.scoreHistory) && legacy!.scoreHistory.length === 0);
if (legacy) {
  legacy.sampleScoreHistory();
  play(legacy, 6);
  check('history fills again after an old save', legacy.scoreHistory.length >= 2, `${legacy.scoreHistory.length}`);
}

console.log('-- retirement snapshots the final score');
const r = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 11 });
play(r, 12);
r.retire();
check('retire ends the game as "retired"', r.victory?.type === 'retired');
r.sampleScoreHistory();
const last = r.scoreHistory[r.scoreHistory.length - 1];
check('end-screen sample includes the final turn', !!last && last.t === r.turn, `last t=${last?.t} turn=${r.turn}`);

console.log('-- GEN-22 Animated heralds toggle');
check('Graphic Options lists "Animated heralds"', GRAPHIC_OPTIONS.some(([k, l]) => k === 'heralds' && /herald/i.test(l)));
check('heralds default on', gamePref('heralds') === true);
setGamePref('heralds', false);
check('heralds toggle persists off', gamePref('heralds') === false);
setGamePref('heralds', true);

console.log(failed ? `\n${failed} gaps2-pres check(s) FAILED` : '\nAll gaps2-pres checks passed.');
process.exit(failed ? 1 : 0);
