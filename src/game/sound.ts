/** Epoch II audio MVP — sample SFX/music with WebAudio beep fallback. Original assets only. */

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

/** Unit types that use the ranged combat sample. */
const RANGED_TYPES = new Set([
  'archer',
  'cannon',
  'fighter',
  'bomber',
  'frigate',
  'battleship',
  'musketman',
  'rifleman',
]);

type Bus = 'music' | 'sfx';

let ctx: AudioContext | null = null;
let unlocked = false;
let unlockInstalled = false;
let musicMuted = false;
let sfxMuted = false;
let musicVolume = 0.4;
let sfxVolume = 0.75;
/** Stingers sit under beds — dedicated gain vs SFX bus. */
const STINGER_GAIN = 0.85;

let musicEl: HTMLAudioElement | null = null;
let musicKey: string | null = null;
/** Pending bed to start after unlock (e.g. title before first gesture). */
let pendingMusic: { key: string; loop: boolean } | null = null;

const missing = new Set<string>();
const pool = new Map<string, HTMLAudioElement[]>();

function ac(): AudioContext | null {
  try {
    if (!ctx) ctx = new AudioContext();
    return ctx;
  } catch {
    return null;
  }
}

function beep(freq: number, dur: number, type: OscillatorType = 'square', gain = 0.04): void {
  const a = ac();
  if (!a) return;
  void a.resume().catch(() => {});
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.value = gain;
  o.connect(g);
  g.connect(a.destination);
  const t = a.currentTime;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.start(t);
  o.stop(t + dur);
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
  if (missing.has(rel)) return null;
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

function playSample(rel: string, bus: Bus, loop = false): boolean {
  if (bus === 'music' ? musicMuted : sfxMuted) {
    if (bus === 'sfx') return true; // muted counts as handled (skip beep)
  }
  const el = bus === 'music' ? null : acquireSfx(rel);
  if (bus === 'sfx') {
    if (!el || missing.has(rel)) return false;
    try {
      el.loop = loop;
      el.currentTime = 0;
      applyBusVolume(el, 'sfx');
      safePlay(el);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function playSfxOrBeep(rel: string, fallback: () => void): void {
  if (!unlocked) {
    // Still try sample; unlock may race with first gesture
  }
  if (sfxMuted) return;
  if (!playSample(rel, 'sfx')) fallback();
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
    const { key, loop } = pendingMusic;
    pendingMusic = null;
    startMusic(key, loop);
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

function startMusic(rel: string, loop = true): void {
  if (!unlocked) {
    pendingMusic = { key: rel, loop };
    return;
  }
  if (musicKey === rel && musicEl && !musicEl.paused) {
    applyBusVolume(musicEl, 'music');
    return;
  }
  stopMusic(false);
  musicKey = rel;
  const el = new Audio(url(rel));
  el.loop = loop;
  el.preload = 'auto';
  applyBusVolume(el, 'music');
  el.addEventListener('error', () => {
    missing.add(rel);
    if (musicEl === el) {
      musicEl = null;
      musicKey = null;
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
  musicKey = null;
}

export function playTitleMusic(): void {
  installAudioUnlock();
  startMusic(PATHS.musicTitle, true);
}

/** Game ▸ Pick Music: a pinned track overrides the automatic peace/war bed. */
export const MUSIC_TRACKS: { id: 'auto' | 'title' | 'peace' | 'war'; label: string }[] = [
  { id: 'auto', label: 'Automatic (peace or war)' },
  { id: 'title', label: 'Epoch II theme' },
  { id: 'peace', label: 'Antiquity: peace' },
  { id: 'war', label: 'Antiquity: war' },
];
let pinnedTrack: 'title' | 'peace' | 'war' | null = null;
const TRACK_PATH = { title: PATHS.musicTitle, peace: PATHS.musicPeace, war: PATHS.musicWar } as const;

export function pickedMusic(): 'auto' | 'title' | 'peace' | 'war' {
  return pinnedTrack ?? 'auto';
}

export function pickMusic(id: 'auto' | 'title' | 'peace' | 'war', atWar: boolean): void {
  pinnedTrack = id === 'auto' ? null : id;
  installAudioUnlock();
  startMusic(pinnedTrack ? TRACK_PATH[pinnedTrack] : atWar ? PATHS.musicWar : PATHS.musicPeace, true);
}

export function playEraBed(atWar: boolean): void {
  installAudioUnlock();
  startMusic(pinnedTrack ? TRACK_PATH[pinnedTrack] : atWar ? PATHS.musicWar : PATHS.musicPeace, true);
}

/** Swap peace↔war bed without restarting if already on the right track. */
export function syncEraMusic(atWar: boolean): void {
  if (pinnedTrack) return;
  const want = atWar ? PATHS.musicWar : PATHS.musicPeace;
  if (musicKey === want) {
    if (musicEl) applyBusVolume(musicEl, 'music');
    return;
  }
  // Don't yank title music unless caller intends era bed
  if (musicKey === PATHS.musicTitle) return;
  playEraBed(atWar);
}

export function setMusicMuted(m: boolean): void {
  musicMuted = m;
  if (musicEl) applyBusVolume(musicEl, 'music');
}

export function setSfxMuted(m: boolean): void {
  sfxMuted = m;
}

export function setMusicVolume(v: number): void {
  musicVolume = Math.max(0, Math.min(1, v));
  if (musicEl) applyBusVolume(musicEl, 'music');
}

export function setSfxVolume(v: number): void {
  sfxVolume = Math.max(0, Math.min(1, v));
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

function playStinger(rel: string, fallback: () => void): void {
  if (sfxMuted) return;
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
  playStinger(PATHS.stingerWonder, () => {
    beep(523, 0.12, 'triangle', 0.05);
    setTimeout(() => beep(784, 0.18, 'triangle', 0.05), 100);
  });
}

export function stingerWarDeclared(): void {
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

export function sfxCombatMelee(): void {
  playSfxOrBeep(PATHS.combatMelee, () => {
    beep(180, 0.12, 'sawtooth', 0.05);
    setTimeout(() => beep(120, 0.15, 'square', 0.04), 80);
  });
}

export function sfxCombatRanged(): void {
  playSfxOrBeep(PATHS.combatRanged, () => {
    beep(400, 0.08, 'square', 0.04);
    setTimeout(() => beep(160, 0.12, 'sawtooth', 0.05), 70);
  });
}

/** Prefer ranged sample for archers / siege / air / gunpowder; else melee. */
export function sfxCombat(attackerTypeId?: string): void {
  if (attackerTypeId && RANGED_TYPES.has(attackerTypeId)) sfxCombatRanged();
  else sfxCombatMelee();
}

export function sfxCity(): void {
  playSfxOrBeep(PATHS.uiConfirm, () => {
    beep(523, 0.1, 'triangle', 0.05);
    setTimeout(() => beep(659, 0.12, 'triangle', 0.05), 100);
  });
}

export function sfxTech(): void {
  if (heldStingers) {
    heldStingers.add('tech');
    return;
  }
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

export function sfxUnitMove(): void {
  playSfxOrBeep(PATHS.unitMove, () => beep(280, 0.05, 'triangle', 0.025));
}

export function isRangedUnitType(typeId: string): boolean {
  return RANGED_TYPES.has(typeId);
}

// Eager unlock hooks for browser environments
installAudioUnlock();
