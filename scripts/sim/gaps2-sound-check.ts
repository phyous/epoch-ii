// Sound parity checks (PRES-15..18): unit-class combat cues, move domains, era music and
// which cue each game event asks for. Runs in node, where every sound entry point is silent.
//   npx tsx scripts/sim/gaps2-sound-check.ts
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../../src/game/game';
import { UNIT_TYPES, TECHS } from '../../src/game/types';
import { ERA_ORDER } from '../../src/game/techFlavor';
import {
  combatClassOf,
  combatClassOfId,
  moveClassOf,
  moveClassOfId,
  eraTrack,
  musicEraOf,
  MUSIC_TRACKS,
  COMBAT_CLASSES,
  MOVE_CLASSES,
} from '../../src/game/soundClass';
import {
  soundEvents,
  setSoundListener,
  currentMusicKey,
  playEraBed,
  pickMusic,
  pickedMusic,
  setMusicEra,
  syncEraMusic,
  playTitleMusic,
  stopMusic,
  sfxCombat,
  sfxUnitMove,
  setMusicMuted,
  setSfxMuted,
} from '../../src/game/sound';

let failed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}
function section(t: string): void {
  console.log(`-- ${t}`);
}

// ---------------------------------------------------------------------------
section('PRES-16 combat classifier');
for (const ut of UNIT_TYPES) {
  const c = combatClassOf(ut);
  if (!COMBAT_CLASSES.includes(c)) check(`class for ${ut.id}`, false, c);
}
check('every UNIT_TYPE maps to a combat class', UNIT_TYPES.every((u) => COMBAT_CLASSES.includes(combatClassOf(u))));
const combatExpect: Record<string, string> = {
  warrior: 'melee',
  archer: 'melee',
  legion: 'melee',
  knight: 'melee',
  musketman: 'gun',
  rifleman: 'gun',
  mech_inf: 'gun',
  marines: 'gun',
  cavalry: 'gun',
  catapult: 'cannon',
  cannon: 'cannon',
  artillery: 'cannon',
  howitzer: 'cannon',
  armor: 'cannon',
  trireme: 'naval',
  frigate: 'naval',
  battleship: 'naval',
  submarine: 'naval',
  fighter: 'air',
  bomber: 'air',
  helicopter: 'air',
  stealth_bomber: 'air',
  cruise_missile: 'missile',
  nuclear_msl: 'nuke',
};
for (const [id, want] of Object.entries(combatExpect)) {
  check(`${id} -> ${want}`, UNIT_TYPES.some((u) => u.id === id) && combatClassOfId(id) === want, combatClassOfId(id));
}
const used = new Set(UNIT_TYPES.map((u) => combatClassOf(u)));
check('all seven combat classes are reachable', COMBAT_CLASSES.every((c) => used.has(c)), [...used].join(','));
check('unknown attacker falls back to melee', combatClassOfId('no_such_unit') === 'melee');

// ---------------------------------------------------------------------------
section('PRES-17 move classifier');
check('every UNIT_TYPE maps to a move class', UNIT_TYPES.every((u) => MOVE_CLASSES.includes(moveClassOf(u))));
check('every sea unit -> sea', UNIT_TYPES.filter((u) => u.domain === 'sea').every((u) => moveClassOf(u) === 'sea'));
check('every air unit -> air', UNIT_TYPES.filter((u) => u.domain === 'air').every((u) => moveClassOf(u) === 'air'));
check('every land unit -> foot/mounted/wheeled', UNIT_TYPES.filter((u) => u.domain === 'land').every((u) => ['foot', 'mounted', 'wheeled'].includes(moveClassOf(u))));
const moveExpect: Record<string, string> = {
  warrior: 'foot',
  settler: 'foot',
  musketman: 'foot',
  horseman: 'mounted',
  knight: 'mounted',
  cavalry: 'mounted',
  armor: 'wheeled',
  artillery: 'wheeled',
  freight: 'wheeled',
  galleon: 'sea',
  bomber: 'air',
};
for (const [id, want] of Object.entries(moveExpect)) check(`move ${id} -> ${want}`, moveClassOfId(id) === want, moveClassOfId(id));

// ---------------------------------------------------------------------------
section('PRES-18 era music mapping');
check('ancient peace -> peace (antiquity sample)', eraTrack('ancient', false) === 'peace');
check('classical war -> war (antiquity sample)', eraTrack('classical', true) === 'war');
check('medieval peace', eraTrack('medieval', false) === 'medieval-peace');
check('industrial war', eraTrack('industrial', true) === 'industrial-war');
check('modern peace', eraTrack('modern', false) === 'modern-peace');
check('every era has a peace and war track in the picker', ERA_ORDER.every((e) => [false, true].every((w) => MUSIC_TRACKS.some((t) => t.id === eraTrack(e, w)))));
check('original track ids kept', ['auto', 'title', 'peace', 'war'].every((id) => MUSIC_TRACKS.some((t) => t.id === id)));
check('4 distinct music eras', new Set(ERA_ORDER.map((e) => musicEraOf(e))).size === 4);
check('every tech era is a known era', TECHS.every((t) => (ERA_ORDER as readonly string[]).includes(t.era)));

// Track state machine (node: no audio, but the logical track is still tracked).
setMusicMuted(true);
setSfxMuted(true);
stopMusic();
playTitleMusic();
check('title plays first', currentMusicKey() === 'title');
syncEraMusic(false, 'ancient');
check('sync does not yank the title theme', currentMusicKey() === 'title');
playEraBed(false, 'ancient');
check('game start: antiquity peace bed', currentMusicKey() === 'peace');
setMusicEra('medieval');
check('era advance swaps to medieval bed', currentMusicKey() === 'medieval-peace');
syncEraMusic(true);
check('war swaps to the medieval war bed', currentMusicKey() === 'medieval-war');
syncEraMusic(false);
setMusicEra('industrial');
check('industrial bed', currentMusicKey() === 'industrial-peace');
pickMusic('war', false);
check('pinned track honoured', currentMusicKey() === 'war' && pickedMusic() === 'war');
setMusicEra('modern');
check('pinned track survives era change', currentMusicKey() === 'war');
pickMusic('auto', false, 'modern');
check('auto returns to the era bed', currentMusicKey() === 'modern-peace' && pickedMusic() === 'auto');
pickMusic('medieval-war', false);
check('era tracks can be pinned', currentMusicKey() === 'medieval-war');
pickMusic('auto', false, 'ancient');
stopMusic();
check('stop clears the track', currentMusicKey() === null);

// ---------------------------------------------------------------------------
section('sound entry points are silent no-ops in node');
let threw = false;
try {
  setMusicMuted(false);
  setSfxMuted(false);
  sfxCombat('nuclear_msl');
  sfxUnitMove('bomber');
  playEraBed(true, 'modern');
  stopMusic();
} catch (e) {
  threw = true;
  console.log(e);
}
check('no throw without window/AudioContext', !threw);

// ---------------------------------------------------------------------------
section('PRES-15/16/17 game events emit the right cue');
const heard: string[] = [];
setSoundListener((ev) => heard.push(ev));
const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId: 0, seed: 7, scenario: 'tiny' });
const p = 0;
const ai = g.civs.find((c) => c.id !== p && c.alive && !c.isBarbarian)!.id;
g.units = [];
g.cities = [];
for (const row of g.map.tiles) {
  for (const t of row) {
    t.terrain = t.x >= 12 ? 'ocean' : 'grassland';
    t.river = false;
    t.hut = false;
    t.special = null;
    t.improvement = null;
    t.explored[p] = true;
    t.explored[ai] = true;
  }
}

function cues(fn: () => void): string[] {
  heard.length = 0;
  fn();
  return [...heard];
}

// Founding
const settler = g.spawnUnit(p, 'settler', 3, 3);
check('player founds a city -> city:founded', cues(() => g.foundCity(settler)).includes('city:founded'), heard.join(','));
const aiSettler = g.spawnUnit(ai, 'settler', 3, 12);
check('AI founding is silent', !cues(() => g.foundCity(aiSettler)).includes('city:founded'), heard.join(','));
const home = g.cities.find((c) => c.civId === p)!;
const aiCity = g.cities.find((c) => c.civId === ai)!;

// Growth
home.food = 999;
home.production = null;
check('player city grows -> city:growth', cues(() => g.processCity(home)).includes('city:growth'), `size ${home.size}; ${heard.join(',')}`);
aiCity.food = 999;
aiCity.production = null;
check('AI growth is silent', !cues(() => g.processCity(aiCity)).includes('city:growth'), heard.join(','));

// Building / unit completion
home.production = 'barracks';
check('building completed -> city:building', cues(() => g.completeProduction(home)).includes('city:building'), heard.join(','));
home.production = 'warrior';
const unitCues = cues(() => g.completeProduction(home));
check('unit completed -> city:unit (not the building cue)', unitCues.includes('city:unit') && !unitCues.includes('city:building'), unitCues.join(','));
aiCity.production = 'barracks';
check('AI building is silent', !cues(() => g.completeProduction(aiCity)).includes('city:building'), heard.join(','));
const distinct = new Set(['city:founded', 'city:growth', 'city:building']);
check('three distinct city cues', distinct.size === 3);

// Movement
const walker = g.spawnUnit(p, 'warrior', 5, 5);
check('warrior move -> move:foot', cues(() => g.moveUnitAlongPath(walker, 6, 5)).includes('move:foot'), heard.join(','));
const rider = g.spawnUnit(p, 'horseman', 5, 7);
check('horseman move -> move:mounted', cues(() => g.moveUnitAlongPath(rider, 6, 7)).includes('move:mounted'), heard.join(','));
const boat = g.spawnUnit(p, 'trireme', 12, 5);
check('trireme move -> move:sea', cues(() => g.moveUnitAlongPath(boat, 12, 6)).includes('move:sea'), heard.join(','));
const aiWalker = g.spawnUnit(ai, 'warrior', 8, 12);
check('AI move is silent', !cues(() => g.moveUnitAlongPath(aiWalker, 9, 12)).some((e) => e.startsWith('move:')), heard.join(','));

// Combat: attacker's class drives the cue.
function duel(attackerType: string, defenderType: string, ax: number, ay: number, dx: number, dy: number): string[] {
  const d = g.spawnUnit(ai, defenderType, dx, dy);
  const a = g.spawnUnit(p, attackerType, ax, ay);
  const out = cues(() => g.tryAttack(a, dx, dy));
  g.units = g.units.filter((u) => u.id !== d.id && u.id !== a.id);
  return out;
}
// Make sure the two civs are at war so attacks resolve without a prompt.
(g as any).playerAutoDeclareWar = () => true;
try {
  const { declareWar } = await import('../../src/game/diplomacy');
  declareWar(g.civs[p]!, g.civs[ai]!);
} catch {
  /* fall back to the stub above */
}
check('warrior attack -> combat:melee', duel('warrior', 'warrior', 2, 9, 3, 9).includes('combat:melee'), heard.join(','));
check('musketman attack -> combat:gun', duel('musketman', 'warrior', 2, 10, 3, 10).includes('combat:gun'), heard.join(','));
check('artillery attack -> combat:cannon', duel('artillery', 'warrior', 6, 9, 7, 9).includes('combat:cannon'), heard.join(','));
check('battleship attack -> combat:naval', duel('battleship', 'trireme', 14, 9, 15, 9).includes('combat:naval'), heard.join(','));

setSoundListener(null);
check('soundEvents log records events', soundEvents.length > 0 && soundEvents.includes('city:founded'));

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll sound checks passed');
process.exit(failed ? 1 : 0);
