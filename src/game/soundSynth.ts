/**
 * Original synthesised cues and procedural era music for Epoch II (PRES-15..18).
 * Pure WebAudio: no samples, no Math.random (a tiny LCG seeds noise and melodies so every
 * loop is identical). Every entry point takes the AudioContext + output node from sound.ts,
 * which owns the buses, volume and mute; nothing here runs without an AudioContext.
 */
import type { CombatClass, MoveClass, MusicEra } from './soundClass';

/* ------------------------------------------------------------------ */
/* Primitives                                                           */
/* ------------------------------------------------------------------ */

function lcg(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let noiseBuf: AudioBuffer | null = null;
function noiseBuffer(a: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === a.sampleRate) return noiseBuf;
  const len = Math.floor(a.sampleRate * 2);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  const r = lcg(0x5eed);
  for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

interface Env {
  /** Seconds to peak. */
  attack?: number;
  /** Seconds from peak to silence (exponential). */
  decay: number;
  peak: number;
}

function envelope(g: GainNode, t: number, e: Env): number {
  const att = Math.max(0.003, e.attack ?? 0.005);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(e.peak, t + att);
  g.gain.exponentialRampToValueAtTime(0.0001, t + att + e.decay);
  return t + att + e.decay + 0.05;
}

interface ToneOpts extends Env {
  freq: number;
  freqEnd?: number;
  type?: OscillatorType;
  detune?: number;
  /** Optional lowpass cutoff. */
  lp?: number;
}

function tone(a: BaseAudioContext, out: AudioNode, t: number, o: ToneOpts): void {
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), t + (o.attack ?? 0.005) + o.decay);
  if (o.detune) osc.detune.value = o.detune;
  let head: AudioNode = g;
  if (o.lp) {
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lp;
    g.connect(f);
    head = f;
  }
  osc.connect(g);
  head.connect(out);
  const end = envelope(g, t, o);
  osc.start(t);
  osc.stop(end);
}

interface NoiseOpts extends Env {
  filter?: BiquadFilterType;
  freq?: number;
  freqEnd?: number;
  q?: number;
  /** Offset into the noise buffer so repeated hits differ a little. */
  offset?: number;
}

function noise(a: BaseAudioContext, out: AudioNode, t: number, o: NoiseOpts): void {
  const src = a.createBufferSource();
  src.buffer = noiseBuffer(a);
  const f = a.createBiquadFilter();
  f.type = o.filter ?? 'lowpass';
  f.frequency.setValueAtTime(o.freq ?? 1000, t);
  if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + (o.attack ?? 0.005) + o.decay);
  f.Q.value = o.q ?? 0.8;
  const g = a.createGain();
  src.connect(f);
  f.connect(g);
  g.connect(out);
  const end = envelope(g, t, o);
  src.start(t, (o.offset ?? 0) % 1.5);
  src.stop(end);
}

/** A soft bell: fundamental plus two quiet inharmonic partials. */
function bell(a: BaseAudioContext, out: AudioNode, t: number, freq: number, peak: number, decay = 1.2): void {
  tone(a, out, t, { freq, peak, decay, attack: 0.004 });
  tone(a, out, t, { freq: freq * 2.76, peak: peak * 0.25, decay: decay * 0.5, attack: 0.004 });
  tone(a, out, t, { freq: freq * 5.4, peak: peak * 0.08, decay: decay * 0.25, attack: 0.004 });
}

/* ------------------------------------------------------------------ */
/* City cues (PRES-15)                                                  */
/* ------------------------------------------------------------------ */

/** City founded: a short rising triad fanfare over a low root. */
export function synthCityFounded(a: BaseAudioContext, out: AudioNode): void {
  const t = a.currentTime + 0.01;
  tone(a, out, t, { freq: 130.8, type: 'triangle', peak: 0.1, attack: 0.02, decay: 1.1 });
  const notes = [392, 523.3, 659.3, 784];
  notes.forEach((f, i) => {
    const at = t + i * 0.11;
    const last = i === notes.length - 1;
    tone(a, out, at, { freq: f, type: 'triangle', peak: last ? 0.12 : 0.09, attack: 0.012, decay: last ? 0.8 : 0.22, lp: 3200 });
    tone(a, out, at, { freq: f * 2, type: 'sine', peak: 0.02, attack: 0.012, decay: last ? 0.5 : 0.15 });
  });
}

/** City grew: a gentle two-note chime. */
export function synthCityGrowth(a: BaseAudioContext, out: AudioNode): void {
  const t = a.currentTime + 0.01;
  bell(a, out, t, 1318.5, 0.05, 0.9);
  bell(a, out, t + 0.14, 1975.5, 0.04, 1.1);
}

/** Building completed: two hammer strikes on an anvil, then a bright confirming chime. */
export function synthBuildingComplete(a: BaseAudioContext, out: AudioNode): void {
  const t = a.currentTime + 0.01;
  for (const [i, dt] of [0, 0.19].entries()) {
    const at = t + dt;
    noise(a, out, at, { filter: 'bandpass', freq: 2400, q: 1.2, peak: 0.16, attack: 0.002, decay: 0.05, offset: i * 0.3 });
    for (const [p, mul] of [
      [1, 0.07],
      [1.52, 0.04],
      [2.21, 0.025],
    ] as const) {
      tone(a, out, at, { freq: 880 * p, peak: mul, attack: 0.002, decay: 0.35 });
    }
  }
  const c = t + 0.45;
  tone(a, out, c, { freq: 784, type: 'triangle', peak: 0.07, attack: 0.01, decay: 0.5 });
  tone(a, out, c + 0.08, { freq: 1046.5, type: 'triangle', peak: 0.07, attack: 0.01, decay: 0.7 });
}

/** Unit completed: a single anvil tap (quieter than a building). */
export function synthUnitBuilt(a: BaseAudioContext, out: AudioNode): void {
  const t = a.currentTime + 0.01;
  noise(a, out, t, { filter: 'bandpass', freq: 2000, q: 1.4, peak: 0.1, attack: 0.002, decay: 0.05 });
  tone(a, out, t, { freq: 740, peak: 0.05, decay: 0.3, attack: 0.002 });
  tone(a, out, t, { freq: 1130, peak: 0.03, decay: 0.2, attack: 0.002 });
}

/* ------------------------------------------------------------------ */
/* Combat (PRES-16)                                                     */
/* ------------------------------------------------------------------ */

function boom(a: BaseAudioContext, out: AudioNode, t: number, size: number, offset = 0): void {
  noise(a, out, t, { filter: 'lowpass', freq: 900 * size, freqEnd: 120, peak: 0.35 * size, attack: 0.004, decay: 0.7 * size, offset });
  tone(a, out, t, { freq: 90, freqEnd: 32, peak: 0.3 * size, attack: 0.004, decay: 0.45 * size });
}

export function synthCombat(a: BaseAudioContext, out: AudioNode, cls: CombatClass): void {
  const t = a.currentTime + 0.01;
  switch (cls) {
    case 'melee': {
      // Blade clash: bright metallic partials over a scrape.
      for (const [i, dt] of [0, 0.16].entries()) {
        noise(a, out, t + dt, { filter: 'highpass', freq: 3000, peak: 0.12, attack: 0.002, decay: 0.12, offset: i * 0.4 });
        tone(a, out, t + dt, { freq: 1480 + i * 170, peak: 0.05, decay: 0.3, attack: 0.002 });
        tone(a, out, t + dt, { freq: 2350 + i * 110, peak: 0.03, decay: 0.22, attack: 0.002 });
      }
      break;
    }
    case 'gun': {
      // Small-arms volley: three sharp cracks with a short body.
      [0, 0.09, 0.22].forEach((dt, i) => {
        noise(a, out, t + dt, { filter: 'highpass', freq: 900, peak: 0.28 - i * 0.06, attack: 0.001, decay: 0.12, offset: i * 0.21 });
        tone(a, out, t + dt, { freq: 160, freqEnd: 60, peak: 0.12, attack: 0.001, decay: 0.08 });
      });
      break;
    }
    case 'cannon': {
      boom(a, out, t, 1);
      noise(a, out, t + 0.02, { filter: 'bandpass', freq: 400, q: 0.6, peak: 0.06, attack: 0.2, decay: 1.2, offset: 0.7 });
      break;
    }
    case 'naval': {
      // Deck gun boom, then a distant splash.
      boom(a, out, t, 0.9, 0.2);
      noise(a, out, t + 0.45, { filter: 'bandpass', freq: 1800, freqEnd: 500, q: 0.9, peak: 0.12, attack: 0.03, decay: 0.55, offset: 1.1 });
      break;
    }
    case 'air': {
      // Engine pass with a swelling, sweeping band of noise and a low drone, then a hit.
      noise(a, out, t, { filter: 'bandpass', freq: 350, freqEnd: 2200, q: 2, peak: 0.16, attack: 0.55, decay: 0.7, offset: 0.4 });
      tone(a, out, t, { freq: 110, freqEnd: 70, type: 'sawtooth', peak: 0.035, attack: 0.5, decay: 0.7, lp: 500 });
      boom(a, out, t + 0.75, 0.6, 0.9);
      break;
    }
    case 'missile': {
      // Rising rocket whoosh, then the detonation.
      tone(a, out, t, { freq: 180, freqEnd: 1300, type: 'sawtooth', peak: 0.05, attack: 0.05, decay: 0.55, lp: 1800 });
      noise(a, out, t, { filter: 'bandpass', freq: 600, freqEnd: 4000, q: 1.5, peak: 0.14, attack: 0.3, decay: 0.3, offset: 0.2 });
      boom(a, out, t + 0.62, 1.1, 1.3);
      break;
    }
    case 'nuke': {
      // White flash, then a long, very low rolling rumble.
      noise(a, out, t, { filter: 'highpass', freq: 2500, peak: 0.12, attack: 0.002, decay: 0.25 });
      noise(a, out, t + 0.05, { filter: 'lowpass', freq: 380, freqEnd: 60, peak: 0.5, attack: 0.12, decay: 3.2, offset: 0.5 });
      tone(a, out, t + 0.05, { freq: 55, freqEnd: 24, peak: 0.35, attack: 0.1, decay: 2.8 });
      noise(a, out, t + 0.6, { filter: 'bandpass', freq: 160, q: 0.7, peak: 0.18, attack: 0.5, decay: 2.2, offset: 1.4 });
      break;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Movement (PRES-17)                                                   */
/* ------------------------------------------------------------------ */

export function synthMove(a: BaseAudioContext, out: AudioNode, cls: MoveClass): void {
  const t = a.currentTime + 0.01;
  switch (cls) {
    case 'foot':
      [0, 0.16].forEach((dt, i) =>
        noise(a, out, t + dt, { filter: 'bandpass', freq: 500, q: 1, peak: 0.07, attack: 0.004, decay: 0.07, offset: i * 0.3 })
      );
      break;
    case 'mounted':
      // Hoof clops: pitched wooden knocks in a gallop rhythm.
      [0, 0.08, 0.2, 0.28].forEach((dt, i) => {
        tone(a, out, t + dt, { freq: i % 2 ? 420 : 520, freqEnd: 260, peak: 0.07, attack: 0.002, decay: 0.06 });
        noise(a, out, t + dt, { filter: 'bandpass', freq: 900, q: 2, peak: 0.04, attack: 0.002, decay: 0.04, offset: i * 0.17 });
      });
      break;
    case 'wheeled':
      // Engine / wheels: a short low throb that revs up slightly.
      tone(a, out, t, { freq: 48, freqEnd: 70, type: 'sawtooth', peak: 0.07, attack: 0.06, decay: 0.4, lp: 260 });
      noise(a, out, t, { filter: 'lowpass', freq: 300, peak: 0.06, attack: 0.06, decay: 0.35, offset: 0.9 });
      break;
    case 'sea':
      // Bow wave swish.
      noise(a, out, t, { filter: 'bandpass', freq: 500, freqEnd: 1400, q: 0.8, peak: 0.1, attack: 0.18, decay: 0.45, offset: 0.6 });
      break;
    case 'air':
      noise(a, out, t, { filter: 'bandpass', freq: 900, freqEnd: 3200, q: 1.6, peak: 0.08, attack: 0.15, decay: 0.3, offset: 1.2 });
      tone(a, out, t, { freq: 220, freqEnd: 330, type: 'sawtooth', peak: 0.015, attack: 0.15, decay: 0.3, lp: 900 });
      break;
  }
}

/* ------------------------------------------------------------------ */
/* Procedural era music (PRES-18)                                       */
/* ------------------------------------------------------------------ */

type Voice = 'lyre' | 'recorder' | 'organ' | 'piano' | 'pad' | 'bell';

interface EraStyle {
  /** Scale in semitones from the tonic. */
  peaceScale: number[];
  warScale: number[];
  tonic: number; // Hz
  bpm: number;
  lead: Voice;
  bed: Voice;
  /** Chord roots (scale degrees), one per bar; the loop is this many bars long. */
  progression: number[];
  seed: number;
}

const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10];
const IONIAN = [0, 2, 4, 5, 7, 9, 11];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];

const STYLES: Record<Exclude<MusicEra, 'antiquity'> | 'antiquity', EraStyle> = {
  // Only used if the antiquity samples fail to load.
  antiquity: { peaceScale: DORIAN, warScale: PHRYGIAN, tonic: 146.8, bpm: 70, lead: 'lyre', bed: 'organ', progression: [0, 3, 0, 4, 0, 3, 5, 4], seed: 11 },
  medieval: { peaceScale: DORIAN, warScale: AEOLIAN, tonic: 146.8, bpm: 72, lead: 'recorder', bed: 'organ', progression: [0, 6, 3, 4, 0, 5, 6, 0], seed: 23 },
  industrial: { peaceScale: IONIAN, warScale: AEOLIAN, tonic: 174.6, bpm: 84, lead: 'piano', bed: 'piano', progression: [0, 5, 3, 4, 0, 3, 1, 4], seed: 37 },
  modern: { peaceScale: LYDIAN, warScale: AEOLIAN, tonic: 130.8, bpm: 64, lead: 'bell', bed: 'pad', progression: [0, 4, 5, 3, 0, 4, 1, 3], seed: 53 },
};

function hz(style: EraStyle, scale: number[], degree: number, octave = 0): number {
  const n = scale.length;
  const oct = Math.floor(degree / n) + octave;
  const idx = ((degree % n) + n) % n;
  return style.tonic * Math.pow(2, (scale[idx]! + 12 * oct) / 12);
}

function playVoice(a: BaseAudioContext, out: AudioNode, v: Voice, t: number, f: number, dur: number, vel: number): void {
  switch (v) {
    case 'lyre':
      tone(a, out, t, { freq: f, type: 'triangle', peak: 0.09 * vel, attack: 0.004, decay: 1.2, lp: 2400 });
      tone(a, out, t, { freq: f * 2, peak: 0.02 * vel, attack: 0.004, decay: 0.5 });
      break;
    case 'recorder': {
      const osc = a.createOscillator();
      const lfo = a.createOscillator();
      const lfoG = a.createGain();
      const g = a.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      lfo.frequency.value = 5;
      lfoG.gain.value = f * 0.006;
      lfo.connect(lfoG);
      lfoG.connect(osc.frequency);
      osc.connect(g);
      g.connect(out);
      const pk = 0.07 * vel;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(pk, t + 0.06);
      g.gain.setValueAtTime(pk, t + Math.max(0.07, dur - 0.12));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + dur + 0.05);
      lfo.stop(t + dur + 0.05);
      tone(a, out, t, { freq: f * 2, peak: 0.008 * vel, attack: 0.06, decay: dur });
      break;
    }
    case 'organ':
      for (const [m, p] of [
        [1, 0.035],
        [2, 0.015],
        [3, 0.008],
      ] as const) {
        const osc = a.createOscillator();
        const g = a.createGain();
        osc.frequency.value = f * m;
        osc.connect(g);
        g.connect(out);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(p * vel, t + 0.25);
        g.gain.setValueAtTime(p * vel, t + dur - 0.3);
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
        osc.start(t);
        osc.stop(t + dur + 0.05);
      }
      break;
    case 'piano':
      tone(a, out, t, { freq: f, type: 'triangle', peak: 0.08 * vel, attack: 0.003, decay: Math.min(1.6, dur + 0.6), lp: 2600 });
      tone(a, out, t, { freq: f * 2.005, peak: 0.018 * vel, attack: 0.003, decay: 0.5 });
      tone(a, out, t, { freq: f * 3, peak: 0.006 * vel, attack: 0.003, decay: 0.25 });
      break;
    case 'pad': {
      const f1 = a.createBiquadFilter();
      f1.type = 'lowpass';
      f1.frequency.value = 900;
      const g = a.createGain();
      f1.connect(g);
      g.connect(out);
      for (const det of [-7, 7]) {
        const osc = a.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        osc.detune.value = det;
        osc.connect(f1);
        osc.start(t);
        osc.stop(t + dur + 0.1);
      }
      const pk = 0.018 * vel;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(pk, t + Math.min(0.9, dur * 0.4));
      g.gain.setValueAtTime(pk, t + dur * 0.7);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      break;
    }
    case 'bell':
      bell(a, out, t, f, 0.045 * vel, 1.6);
      break;
  }
}

/**
 * A tiny look-ahead scheduler that plays a looping, deterministic modal pattern.
 * One bar = 4 beats; the loop is `progression.length` bars and repeats identically.
 */
export class EraSynthMusic {
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBeat = 0;
  private beatIndex = 0;
  private readonly style: EraStyle;
  private readonly scale: number[];
  private readonly war: boolean;
  /** Pre-rolled melody (scale degree per eighth note or null = rest) for the whole loop. */
  private readonly melody: (number | null)[];

  constructor(
    private readonly a: BaseAudioContext,
    private readonly out: AudioNode,
    era: MusicEra,
    war: boolean
  ) {
    this.style = STYLES[era];
    this.war = war;
    this.scale = war ? this.style.warScale : this.style.peaceScale;
    const r = lcg(this.style.seed + (war ? 1000 : 0));
    const bars = this.style.progression.length;
    this.melody = [];
    let last = 4;
    for (let bar = 0; bar < bars; bar++) {
      const root = this.style.progression[bar]!;
      for (let e = 0; e < 8; e++) {
        // Sparse: rest often, lean on chord tones, move stepwise.
        const restP = era === 'modern' ? 0.62 : 0.45;
        if (e % 2 === 1 && r() < 0.7) {
          this.melody.push(null);
          continue;
        }
        if (r() < restP) {
          this.melody.push(null);
          continue;
        }
        const chordTones = [root, root + 2, root + 4, root + 7];
        let d: number;
        if (e === 0 || r() < 0.5) d = chordTones[Math.floor(r() * chordTones.length)]!;
        else d = last + (r() < 0.5 ? -1 : 1);
        while (d - last > 4) d -= 7;
        while (last - d > 4) d += 7;
        d = Math.max(0, Math.min(11, d));
        last = d;
        this.melody.push(d);
      }
    }
  }

  private get beatDur(): number {
    return 60 / (this.style.bpm * (this.war ? 1.1 : 1));
  }

  start(): void {
    if (this.timer) return;
    this.nextBeat = this.a.currentTime + 0.15;
    this.beatIndex = 0;
    this.timer = setInterval(() => this.tick(), 200);
    this.tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private tick(): void {
    const horizon = this.a.currentTime + 0.8;
    const bd = this.beatDur;
    // If the context was suspended for a while, don't burst-schedule missed beats.
    if (this.nextBeat < this.a.currentTime - 0.5) this.nextBeat = this.a.currentTime + 0.05;
    while (this.nextBeat < horizon) {
      this.playBeat(this.beatIndex, this.nextBeat, bd);
      this.nextBeat += bd;
      this.beatIndex = (this.beatIndex + 1) % (this.style.progression.length * 4);
    }
  }

  private playBeat(i: number, t: number, bd: number): void {
    const s = this.style;
    const bar = Math.floor(i / 4);
    const beat = i % 4;
    const root = s.progression[bar]!;
    const { a, out, scale } = this;
    if (beat === 0) {
      // Bed: the bar's chord (root + fifth, plus third for sustained voices), low and long.
      const len = bd * 4;
      if (s.bed === 'piano') {
        [root, root + 2, root + 4].forEach((d, k) => playVoice(a, out, 'piano', t + k * bd * 0.5, hz(s, scale, d, -1), bd * 2, 0.55));
      } else {
        playVoice(a, out, s.bed, t, hz(s, scale, root, -1), len, 0.9);
        playVoice(a, out, s.bed, t, hz(s, scale, root + 4, -1), len, 0.7);
        if (s.bed === 'pad') playVoice(a, out, 'pad', t, hz(s, scale, root + 2, -1), len, 0.6);
      }
      if (s.lead === 'lyre' || s.lead === 'recorder') playVoice(a, out, 'lyre', t, hz(s, scale, root, -2), bd * 2, 0.5);
    }
    if (this.war && (beat === 0 || beat === 2)) {
      // Quiet low drum pulse under war beds.
      tone(a, out, t, { freq: 110, freqEnd: 45, peak: beat === 0 ? 0.12 : 0.07, attack: 0.003, decay: 0.25 });
    }
    for (let half = 0; half < 2; half++) {
      const d = this.melody[i * 2 + half];
      if (d === null || d === undefined) continue;
      const nt = t + half * bd * 0.5;
      const dur = s.lead === 'recorder' ? bd * 0.9 : bd * 0.5;
      playVoice(a, out, s.lead, nt, hz(s, scale, d, 1), dur, 0.8);
    }
  }
}
