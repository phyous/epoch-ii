/** Simple original WebAudio beeps — no copyrighted music. */

let ctx: AudioContext | null = null;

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

export function sfxEndTurn(): void {
  beep(440, 0.08);
  setTimeout(() => beep(550, 0.1), 90);
}

export function sfxCombat(): void {
  beep(180, 0.12, 'sawtooth', 0.05);
  setTimeout(() => beep(120, 0.15, 'square', 0.04), 80);
}

export function sfxCity(): void {
  beep(523, 0.1, 'triangle', 0.05);
  setTimeout(() => beep(659, 0.12, 'triangle', 0.05), 100);
}

export function sfxTech(): void {
  beep(660, 0.08, 'sine', 0.04);
  setTimeout(() => beep(880, 0.12, 'sine', 0.04), 100);
}
