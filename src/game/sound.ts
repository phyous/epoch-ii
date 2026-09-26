/**
 * Epoch II audio — sample SFX/music with original WebAudio synthesis for cues and era beds
 * that have no sample (PRES-15..18). Original assets only.
 *
 * Buses: music (HTMLAudio beds + the synth music GainNode) and sfx (samples + synth GainNode).
 * Without a browser (node sims) every entry point is a no-op apart from recording the logical
 * event in `soundEvents` so checks can assert which cue the game asked for.
 */
import {
  combatClassOfId,
  moveClassOfId,
  eraTrack,
  musicEraOf,
  MUSIC_TRACKS,
  type CombatClass,
  type MoveClass,
  type MusicPick,
  type MusicTrackId,
} from './soundClass';
import {
  EraSynthMusic,
  synthBuildingComplete,
  synthCityFounded,
  synthCityGrowth,
  synthCombat,
  synthMove,
  synthUnitBuilt,
} from './soundSynth';

export { MUSIC_TRACKS, combatClassOfId, moveClassOfId, eraTrack };
export type { CombatClass, MoveClass, MusicPick, MusicTrackId };

const AUDIO_BASE = './assets/audio/';

const PATHS = {
  musicTitle: 'music/themes/music-title-loop.ogg',
  musicPeace: 'music/eras/music-era-antiquity-peace.ogg',
  musicWar: 'music/eras/music-era-antiquity-war.ogg',
  stingerWonder: 'music/stingers/stinger-wonder.ogg',
  stingerTech: 'music/stingers/stinger-tech.ogg',
  stingerWar: 'music/stingers/stinger-war-declared.ogg',
  stingerVictory: 'music/stingers/stinger-victory.ogg',
  stingerDefeat: 'music/stingers/stinger-defeat.ogg',
  uiClick: 'sfx/ui/sfx-ui-click.ogg',
  uiConfirm: 'sfx/ui/sfx-ui-confirm.ogg',
  uiCancel: 'sfx/ui/sfx-ui-cancel.ogg',
  uiOpenModal: 'sfx/ui/sfx-ui-open-modal.ogg',
  unitSelect: 'sfx/units/sfx-unit-select.ogg',
  unitMove: 'sfx/units/sfx-unit-move.ogg',
  combatMelee: 'sfx/combat/sfx-combat-melee.ogg',
  combatRanged: 'sfx/combat/sfx-combat-ranged.ogg',
} as const;

/** Sample-backed music tracks; every other track id is synthesised (soundSynth.ts). */
const TRACK_SAMPLE: Partial<Record<MusicTrackId, string>> = {
  title: PATHS.musicTitle,
  peace: PATHS.musicPeace,
  war: PATHS.musicWar,
};

type Bus = 'music' | 'sfx';

/* ------------------------------------------------------------------ */
/* Event log / test hook                                                */
/* ------------------------------------------------------------------ */

/** Logical sound events, newest last (capped). Works in node too; used by checks and e2e. */
export const soundEvents: string[] = [];
let soundListener: ((ev: string) => void) | null = null;
/** Install (or clear) a listener that sees every logical sound event. */
export function setSoundListener(fn: ((ev: string) => void) | null): void {
  soundListener = fn;
}
function emit(ev: string): void {
  soundEvents.push(ev);
  if (soundEvents.length > 200) soundEvents.splice(0, soundEvents.length - 200);
  try {
    soundListener?.(ev);
  } catch {
    /* test hooks must not break the game */
  }
}

/** True in a real browser page (not node, not a stubbed Audio global in sims). */
function hasBrowserAudio(): boolean {
  return typeof window !== 'undefined' && typeof Audio !== 'undefined';
}

let ctx: AudioContext | null = null;
let unlocked = false;
let unlockInstalled = false;
let musicMuted = false;
let sfxMuted = false;
let musicVolume = 0.4;
let sfxVolume = 0.75;
/** Stingers sit under beds — dedicated gain vs SFX bus. */
const STINGER_GAIN = 0.85;
/** Synth beds are kept well under the sample beds: quiet, not fatiguing. */
const SYNTH_MUSIC_GAIN = 0.55;
/** Synth SFX level relative to the sfx volume slider. */
const SYNTH_SFX_GAIN = 0.8;

let musicEl: HTMLAudioElement | null = null;
/** Logical id of the bed now playing (or wanted, when audio is unavailable). */
let musicTrack: MusicTrackId | null = null;
/** Pending bed to start after unlock (e.g. title before first gesture). */
let pendingMusic: MusicTrackId | null = null;
let synthMusic: EraSynthMusic | null = null;
let synthMusicOut: GainNode | null = null;

const missing = new Set<string>();
const pool = new Map<string, HTMLAudioElement[]>();

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as
      | typeof AudioContext
      | undefined;
    if (!ctx && Ctor) ctx = new Ctor();
    return ctx;
  } catch {
    return null;
  }
}

let sfxBusNode: GainNode | null = null;
function sfxBus(): GainNode | null {
  const a = ac();
  if (!a) return null;
  if (!sfxBusNode) {
    sfxBusNode = a.createGain();
    sfxBusNode.connect(a.destination);
  }
  sfxBusNode.gain.value = sfxMuted ? 0 : sfxVolume * SYNTH_SFX_GAIN;
  return sfxBusNode;
}

/** Run a synth cue on the sfx bus (no-op without WebAudio or when muted). */
function synth(fn: (a: AudioContext, out: AudioNode) => void): void {
  if (sfxMuted || !hasBrowserAudio()) return;
  const a = ac();
  const out = sfxBus();
  if (!a || !out) return;
  void a.resume().catch(() => {});
  try {
    fn(a, out);
  } catch {
    /* audio is optional */
  }
}

function beep(freq: number, dur: number, type: OscillatorType = 'square', gain = 0.04): void {
  synth((a, out) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.connect(g);
    g.connect(out);
    const t = a.currentTime;
    g.gain.setValueAtTime(gain * 1.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.start(t);
    o.stop(t + dur);
  });
}

/** Same cue fired many times in one burst (e.g. five cities grow at end of turn) plays once. */
const lastPlayed = new Map<string, number>();
function throttled(key: string, ms = 140): boolean {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prev = lastPlayed.get(key) ?? -1e9;
  if (now - prev < ms) return true;
  lastPlayed.set(key, now);
  return false;
}

function url(rel: string): string {
  return `${AUDIO_BASE}${rel}`;
}

function applyBusVolume(el: HTMLAudioElement, bus: Bus): void {
  const muted = bus === 'music' ? musicMuted : sfxMuted;
  const vol = bus === 'music' ? musicVolume : sfxVolume;
  el.muted = muted;
  el.volume = Math.max(0, Math.min(1, muted ? 0 : vol));
}

function safePlay(el: HTMLAudioElement): void {
  try {
    const p = el.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    /* autoplay / missing codec — ignore so e2e stays green */
  }
}

function acquireSfx(rel: string): HTMLAudioElement | null {
  if (missing.has(rel) || !hasBrowserAudio()) return null;
  let list = pool.get(rel);
  if (!list) {
    list = [];
    pool.set(rel, list);
  }
  for (const el of list) {
    if (el.paused || el.ended) return el;
  }
  if (list.length >= 4) return list[0]!;
  const el = new Audio(url(rel));
  el.preload = 'auto';
  el.addEventListener('error', () => {
    missing.add(rel);
  });
  list.push(el);
  return el;
}

function playSample(rel: string): boolean {
  const el = acquireSfx(rel);
  if (!el || missing.has(rel)) return false;
  try {
    el.loop = false;
    el.currentTime = 0;
    applyBusVolume(el, 'sfx');
    safePlay(el);
    return true;
  } catch {
    return false;
  }
}

function playSfxOrBeep(rel: string, fallback: () => void): void {
  if (sfxMuted || !hasBrowserAudio()) return;
  if (!playSample(rel)) fallback();
}

export function unlockAudio(): void {
  if (unlocked) {
    void ac()?.resume().catch(() => {});
    return;
  }
  unlocked = true;
  const a = ac();
  if (a && a.state === 'suspended') void a.resume().catch(() => {});
  if (pendingMusic) {
    const id = pendingMusic;
    pendingMusic = null;
    startTrack(id);
  } else if (musicEl && musicEl.paused) {
    safePlay(musicEl);
  }
}

/** Install one-shot gesture listeners so AudioContext / autoplay can resume. */
export function installAudioUnlock(): void {
  if (unlockInstalled || typeof window === 'undefined') return;
  unlockInstalled = true;
  const once = () => {
    unlockAudio();
  };
  window.addEventListener('pointerdown', once, { passive: true });
  window.addEventListener('keydown', once, { passive: true });
  window.addEventListener('touchstart', once, { passive: true });
}

/* ------------------------------------------------------------------ */
/* Music (PRES-18)                                                      */
/* ------------------------------------------------------------------ */

function musicSynthGain(): number {
  return musicMuted ? 0 : musicVolume * SYNTH_MUSIC_GAIN;
}

function stopSynthMusic(): void {
  synthMusic?.stop();
  synthMusic = null;
  const out = synthMusicOut;
  synthMusicOut = null;
  if (out && ctx) {
    // Short fade so notes already scheduled do not click off.
    try {
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.linearRampToValueAtTime(0, t + 0.3);
    } catch {
      /* ignore */
    }
    setTimeout(() => {
      try {
        out.disconnect();
      } catch {
        /* ignore */
      }
    }, 400);
  }
}

function startSynthTrack(id: MusicTrackId): void {
  const a = ac();
  if (!a) return;
  const war = id === 'war' || id.endsWith('-war');
  const era = id === 'peace' || id === 'war' || id === 'title' ? 'antiquity' : musicEraOf(id.split('-')[0]);
  const out = a.createGain();
  out.gain.setValueAtTime(0, a.currentTime);
  out.gain.linearRampToValueAtTime(musicSynthGain(), a.currentTime + 1.5);
  out.connect(a.destination);
  synthMusicOut = out;
  synthMusic = new EraSynthMusic(a, out, era, war);
  if (!musicMuted) synthMusic.start();
}

function startTrack(id: MusicTrackId): void {
  if (!hasBrowserAudio()) {
    musicTrack = id;
    return;
  }
  if (!unlocked) {
    pendingMusic = id;
    return;
  }
  if (musicTrack === id && (synthMusic || (musicEl && !musicEl.paused))) {
    if (musicEl) applyBusVolume(musicEl, 'music');
    return;
  }
  stopMusic(false);
  musicTrack = id;
  const rel = TRACK_SAMPLE[id];
  if (!rel || missing.has(rel)) {
    // Titles have no synth version; era beds fall back to the procedural bed.
    if (id !== 'title') startSynthTrack(id);
    return;
  }
  const el = new Audio(url(rel));
  el.loop = true;
  el.preload = 'auto';
  applyBusVolume(el, 'music');
  el.addEventListener('error', () => {
    missing.add(rel);
    if (musicEl === el) {
      musicEl = null;
      if (musicTrack === id && id !== 'title') startSynthTrack(id);
    }
  });
  musicEl = el;
  safePlay(el);
}

export function stopMusic(clearPending = true): void {
  if (clearPending) pendingMusic = null;
  if (musicEl) {
    try {
      musicEl.pause();
      musicEl.src = '';
    } catch {
      /* ignore */
    }
    musicEl = null;
  }
  stopSynthMusic();
  musicTrack = null;
}

export function playTitleMusic(): void {
  installAudioUnlock();
  startTrack('title');
}

/** Debug/test hook: the logical music track playing (or waiting for the first gesture). */
export function currentMusicKey(): MusicTrackId | null {
  return musicTrack ?? pendingMusic;
}

let pinnedTrack: MusicTrackId | null = null;
/** Player's current era for automatic music (ancient..modern). */
let musicEraNow = 'ancient';
let musicWarNow = false;

function autoTrack(): MusicTrackId {
  return eraTrack(musicEraNow, musicWarNow);
}

function noteEra(era: string | undefined): void {
  if (era) musicEraNow = era;
}

/** Game ▸ Pick Music: a pinned track overrides the automatic era/peace/war bed. */
export function pickedMusic(): MusicPick {
  return pinnedTrack ?? 'auto';
}

export function pickMusic(id: MusicPick, atWar: boolean, era?: string): void {
  pinnedTrack = id === 'auto' ? null : id;
  musicWarNow = atWar;
  noteEra(era);
  installAudioUnlock();
  startTrack(pinnedTrack ?? autoTrack());
}

export function playEraBed(atWar: boolean, era?: string): void {
  musicWarNow = atWar;
  noteEra(era);
  installAudioUnlock();
  startTrack(pinnedTrack ?? autoTrack());
}

/** Swap peace↔war bed without restarting if already on the right track. */
export function syncEraMusic(atWar: boolean, era?: string): void {
  musicWarNow = atWar;
  noteEra(era);
  if (pinnedTrack) return;
  const want = autoTrack();
  if (musicTrack === want) {
    if (musicEl) applyBusVolume(musicEl, 'music');
    return;
  }
  // Don't yank title music unless caller intends era bed
  if (currentMusicKey() === 'title') return;
  playEraBed(atWar);
}

/**
 * The player's era changed (or was re-read after a load). If the automatic bed is playing, swap
 * to the new era's bed; a pinned track or the title theme keeps playing.
 */
export function setMusicEra(era: string): void {
  if (musicEraOf(era) === musicEraOf(musicEraNow)) {
    musicEraNow = era;
    return;
  }
  musicEraNow = era;
  emit(`music-era:${musicEraOf(era)}`);
  const cur = currentMusicKey();
  if (pinnedTrack || cur === null || cur === 'title') return;
  startTrack(autoTrack());
}

export function setMusicMuted(m: boolean): void {
  musicMuted = m;
  if (musicEl) applyBusVolume(musicEl, 'music');
  if (synthMusicOut && ctx) {
    synthMusicOut.gain.cancelScheduledValues(ctx.currentTime);
    synthMusicOut.gain.setValueAtTime(musicSynthGain(), ctx.currentTime);
  }
  // Muted synth beds stop scheduling notes entirely (no idle CPU on phones).
  if (synthMusic) {
    if (m) synthMusic.stop();
    else synthMusic.start();
  }
}

export function setSfxMuted(m: boolean): void {
  sfxMuted = m;
  if (sfxBusNode) sfxBusNode.gain.value = m ? 0 : sfxVolume * SYNTH_SFX_GAIN;
}

export function setMusicVolume(v: number): void {
  musicVolume = Math.max(0, Math.min(1, v));
  if (musicEl) applyBusVolume(musicEl, 'music');
  if (synthMusicOut && ctx) {
    synthMusicOut.gain.cancelScheduledValues(ctx.currentTime);
    synthMusicOut.gain.setValueAtTime(musicSynthGain(), ctx.currentTime);
  }
}

export function setSfxVolume(v: number): void {
  sfxVolume = Math.max(0, Math.min(1, v));
  if (sfxBusNode) sfxBusNode.gain.value = sfxMuted ? 0 : sfxVolume * SYNTH_SFX_GAIN;
}

export function isMusicMuted(): boolean {
  return musicMuted;
}

export function isSfxMuted(): boolean {
  return sfxMuted;
}

export function getMusicVolume(): number {
  return musicVolume;
}

export function getSfxVolume(): number {
  return sfxVolume;
}

/* ------------------------------------------------------------------ */
/* Stingers                                                             */
/* ------------------------------------------------------------------ */

function playStinger(rel: string, fallback: () => void): void {
  if (sfxMuted || !hasBrowserAudio()) return;
  const el = acquireSfx(rel);
  if (!el || missing.has(rel)) {
    fallback();
    return;
  }
  try {
    el.loop = false;
    el.currentTime = 0;
    el.muted = false;
    el.volume = Math.max(0, Math.min(1, sfxVolume * STINGER_GAIN));
    safePlay(el);
  } catch {
    fallback();
  }
}

/**
 * Moments (src/ui/moments.ts) hold the tech and wonder stingers raised during End Turn
 * and play them in sync with their moment. `holdStingers(true)` starts holding;
 * `holdStingers(false)` stops and returns what was held.
 */
let heldStingers: Set<'tech' | 'wonder'> | null = null;
export function holdStingers(on: boolean): Set<'tech' | 'wonder'> {
  const prev = heldStingers ?? new Set<'tech' | 'wonder'>();
  heldStingers = on ? new Set() : null;
  return prev;
}

export function stingerWonder(): void {
  if (heldStingers) {
    heldStingers.add('wonder');
    return;
  }
  emit('stinger:wonder');
  playStinger(PATHS.stingerWonder, () => {
    beep(523, 0.12, 'triangle', 0.05);
    setTimeout(() => beep(784, 0.18, 'triangle', 0.05), 100);
  });
}

export function stingerWarDeclared(): void {
  emit('stinger:war');
  playStinger(PATHS.stingerWar, () => {
    beep(120, 0.2, 'sawtooth', 0.05);
    setTimeout(() => beep(90, 0.25, 'square', 0.04), 120);
  });
}

export function stingerVictory(): void {
  playStinger(PATHS.stingerVictory, () => {
    beep(523, 0.1, 'sine', 0.05);
    setTimeout(() => beep(659, 0.1, 'sine', 0.05), 100);
    setTimeout(() => beep(784, 0.2, 'sine', 0.05), 200);
  });
}

export function stingerDefeat(): void {
  playStinger(PATHS.stingerDefeat, () => {
    beep(300, 0.2, 'triangle', 0.04);
    setTimeout(() => beep(200, 0.3, 'triangle', 0.04), 150);
  });
}

export function sfxEndTurn(): void {
  playSfxOrBeep(PATHS.uiConfirm, () => {
    beep(440, 0.08);
    setTimeout(() => beep(550, 0.1), 90);
  });
}

/* ------------------------------------------------------------------ */
/* Combat (PRES-16)                                                     */
/* ------------------------------------------------------------------ */

export function sfxCombatMelee(): void {
  playSfxOrBeep(PATHS.combatMelee, () => synth((a, o) => synthCombat(a, o, 'melee')));
}

export function sfxCombatRanged(): void {
  playSfxOrBeep(PATHS.combatRanged, () => synth((a, o) => synthCombat(a, o, 'gun')));
}

/** Play the combat cue for a combat class: the melee sample for blades, synthesis for the rest. */
export function sfxCombatClass(cls: CombatClass): void {
  emit(`combat:${cls}`);
  if (throttled(`combat:${cls}`)) return;
  if (cls === 'melee') sfxCombatMelee();
  else synth((a, o) => synthCombat(a, o, cls));
}

/** Combat cue chosen from the attacker's unit class (see soundClass.combatClassOf). */
export function sfxCombat(attackerTypeId?: string): void {
  sfxCombatClass(combatClassOfId(attackerTypeId));
}

/* ------------------------------------------------------------------ */
/* City (PRES-15)                                                       */
/* ------------------------------------------------------------------ */

/** Generic city confirmation (trade route delivered, etc.). */
export function sfxCity(): void {
  emit('city:generic');
  playSfxOrBeep(PATHS.uiConfirm, () => {
    beep(523, 0.1, 'triangle', 0.05);
    setTimeout(() => beep(659, 0.12, 'triangle', 0.05), 100);
  });
}

export function sfxCityFounded(): void {
  emit('city:founded');
  if (throttled('city:founded')) return;
  synth(synthCityFounded);
}

export function sfxCityGrowth(): void {
  emit('city:growth');
  if (throttled('city:growth', 400)) return;
  synth(synthCityGrowth);
}

export function sfxBuildingComplete(): void {
  emit('city:building');
  if (throttled('city:building', 400)) return;
  synth(synthBuildingComplete);
}

export function sfxUnitBuilt(): void {
  emit('city:unit');
  if (throttled('city:unit', 400)) return;
  synth(synthUnitBuilt);
}

export function sfxTech(): void {
  if (heldStingers) {
    heldStingers.add('tech');
    return;
  }
  emit('stinger:tech');
  playStinger(PATHS.stingerTech, () => {
    beep(660, 0.08, 'sine', 0.04 * STINGER_GAIN);
    setTimeout(() => beep(880, 0.12, 'sine', 0.04 * STINGER_GAIN), 100);
  });
}

export function sfxUiClick(): void {
  playSfxOrBeep(PATHS.uiClick, () => beep(600, 0.04, 'square', 0.03));
}

export function sfxUiConfirm(): void {
  playSfxOrBeep(PATHS.uiConfirm, () => {
    beep(520, 0.06, 'triangle', 0.04);
    setTimeout(() => beep(680, 0.08, 'triangle', 0.04), 60);
  });
}

export function sfxUiCancel(): void {
  playSfxOrBeep(PATHS.uiCancel, () => beep(320, 0.06, 'square', 0.03));
}

export function sfxUiOpenModal(): void {
  playSfxOrBeep(PATHS.uiOpenModal, () => beep(480, 0.08, 'triangle', 0.035));
}

export function sfxUnitSelect(): void {
  playSfxOrBeep(PATHS.unitSelect, () => beep(700, 0.05, 'sine', 0.03));
}

/* ------------------------------------------------------------------ */
/* Movement (PRES-17)                                                   */
/* ------------------------------------------------------------------ */

/** Move cue by domain: foot soldiers use the move sample; horses, engines, ships and planes are synthesised. */
export function sfxUnitMove(typeId?: string): void {
  const cls = moveClassOfId(typeId);
  emit(`move:${cls}`);
  if (throttled(`move:${cls}`, 90)) return;
  if (cls === 'foot') playSfxOrBeep(PATHS.unitMove, () => synth((a, o) => synthMove(a, o, 'foot')));
  else synth((a, o) => synthMove(a, o, cls));
}

// Eager unlock hooks for browser environments, plus a small debug handle for e2e.
installAudioUnlock();
if (typeof window !== 'undefined') {
  (window as unknown as { __epochSound?: unknown }).__epochSound = { currentMusicKey, soundEvents, pickedMusic };
}
