/**
 * Combat beat (DIRECTION §7 "Combat", task 17): the attacker lunges 40% toward the target,
 * the target flashes white once per visible round, HP bars drain with a lag, the loser
 * fades and sinks, and damage numbers float up. ≤ 900 ms; ≤ 300 ms with Fast combat;
 * reduced motion is a single 100 ms flash / fade with no lunge.
 *
 * The engine is untouched: `installCombatTracking` wraps `recordCombat` on the game
 * instance to snapshot both units (the loser is already removed by the time the HUD
 * syncs), and `App.syncCombatFeedback` starts the beat for the fight it reports.
 */
import type { App } from './app';
import type { Game } from '../game/game';
import type { Unit } from '../game/types';
import { dxw } from '../game/geo';
import { mapReducedMotion } from './mapFx';

const FAST_KEY = 'epoch-ii-fast-combat';

/** Options → Fast combat (persisted). */
export function fastCombat(): boolean {
  try {
    return localStorage.getItem(FAST_KEY) === '1';
  } catch {
    return false;
  }
}

export function setFastCombat(on: boolean): void {
  try {
    localStorage.setItem(FAST_KEY, on ? '1' : '0');
  } catch {
    /* storage blocked */
  }
}

export type BeatUnit = {
  id: number;
  typeId: string;
  civId: number;
  x: number;
  y: number;
  hpBefore: number;
  hpAfter: number;
  maxHp: number;
  veteran: number;
  barbLeader: boolean;
  died: boolean;
  dmg: number;
};

export type CombatBeat = {
  /** performance.now() at the start. */
  start: number;
  a: BeatUnit;
  d: BeatUnit;
  /** Target direction from the attacker, in map tiles (wrap-aware). */
  dir: { x: number; y: number };
  /** Lunge out / back durations (ms); null = no lunge. */
  lunge: { out: number; back: number } | null;
  flashes: { at: number; dur: number; side: 'a' | 'd' }[];
  drain: { start: number; dur: number } | null;
  loser: 'a' | 'd' | null;
  fade: { start: number; dur: number; sink: number } | null;
  floaters: { start: number; dur: number; rise: number } | null;
  /**
   * The winner already stepped into the target tile (empty after the fight): it is drawn
   * back on its own tile for the lunge and walks in over this window.
   */
  advance: { start: number; dur: number } | null;
  /** When the whole beat is over (ms after start). */
  end: number;
};

type Snapshot = { seq: number; a: BeatUnit; d: BeatUnit; wrap: number };
const snaps = new WeakMap<Game, Snapshot[]>();

function snapUnit(u: Unit, dmg: number, died: boolean): BeatUnit {
  const hpAfter = died ? 0 : Math.max(0, u.hp);
  return {
    id: u.id,
    typeId: u.typeId,
    civId: u.civId,
    x: u.x,
    y: u.y,
    hpAfter,
    hpBefore: Math.min(u.maxHp || 10, hpAfter + Math.max(0, dmg)),
    maxHp: u.maxHp || 10,
    veteran: u.veteran ?? 0,
    barbLeader: !!(u as { barbLeader?: boolean }).barbLeader,
    died,
    dmg: Math.max(0, dmg),
  };
}

/** Snapshot both sides of every player-involved fight (keyed by combatFeedbackSeq). */
export function installCombatTracking(game: Game): void {
  const gAny = game as unknown as { recordCombat: Game['recordCombat']; __beatTracking?: boolean };
  if (gAny.__beatTracking) return;
  gAny.__beatTracking = true;
  const orig = game.recordCombat.bind(game);
  gAny.recordCombat = (result, attackerCivId, defenderCivId, at, detail) => {
    const before = game.combatFeedbackSeq;
    orig(result, attackerCivId, defenderCivId, at, detail);
    try {
      if (game.combatFeedbackSeq !== before && detail?.attacker && detail.defender) {
        const f = result.feedback;
        const d = snapUnit(detail.defender, f.damageToDefender, result.defenderDied);
        if (at) {
          d.x = at.x;
          d.y = at.y;
        }
        const list = snaps.get(game) ?? [];
        list.push({ seq: game.combatFeedbackSeq, a: snapUnit(detail.attacker, f.damageToAttacker, result.attackerDied), d, wrap: game.map.width });
        if (list.length > 6) list.shift();
        snaps.set(game, list);
      }
    } catch {
      /* the beat is cosmetic */
    }
  };
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Timeline for one fight: 'full' ≤ 900 ms, 'fast' ≤ 300 ms, 'reduced' = 100 ms. */
export function buildBeat(game: Game, a: BeatUnit, d: BeatUnit, mode: 'full' | 'fast' | 'reduced', now: number): CombatBeat {
  const loser: 'a' | 'd' | null = a.died ? 'a' : d.died ? 'd' : null;
  const dir = { x: dxw(game.map, a.x, d.x), y: d.y - a.y };
  const adjacent = Math.abs(dir.x) <= 1 && Math.abs(dir.y) <= 1 && (dir.x || dir.y);
  if (mode === 'reduced') {
    return {
      start: now, a, d, dir, lunge: null,
      flashes: [{ at: 0, dur: 100, side: loser ?? 'd' }],
      drain: null, loser,
      fade: loser ? { start: 0, dur: 100, sink: 0 } : null,
      floaters: null, advance: null, end: 100,
    };
  }
  const fast = mode === 'fast';
  const out = fast ? 70 : 160;
  const back = fast ? 90 : 200;
  const contact = fast ? 55 : 130;
  const spacing = fast ? 45 : 90;
  const flashDur = fast ? 30 : 60;
  const maxRounds = fast ? 2 : 4;
  // Visible rounds: interleave hits on each side by share of damage; the loser takes the last.
  const total = a.dmg + d.dmg;
  const rounds = Math.max(1, Math.min(maxRounds, total || 1));
  let onA = total ? Math.round((rounds * a.dmg) / total) : 0;
  if (a.dmg > 0 && onA === 0 && rounds > 1) onA = 1;
  if (d.dmg > 0 && onA === rounds && rounds > 1) onA = rounds - 1;
  const last: 'a' | 'd' = loser ?? (a.dmg > d.dmg ? 'a' : 'd');
  // The loser takes the final hit; the others are spread evenly (winner's hits in between).
  let ra = onA;
  let rd = rounds - onA;
  if (last === 'a') {
    if (ra > 0) ra--;
    else rd--;
  } else if (rd > 0) rd--;
  else ra--;
  const seq: ('a' | 'd')[] = [];
  const nA = ra;
  const n = ra + rd;
  for (let i = 0; i < n; i++) {
    // Place A-hits at evenly spaced slots among the first n.
    const wantA = Math.floor(((i + 1) * nA) / n) > Math.floor((i * nA) / n);
    seq.push(wantA ? 'a' : 'd');
  }
  seq.push(last);
  const flashes = seq.map((side, i) => ({ at: contact + i * spacing, dur: flashDur, side }));
  const lastFlash = contact + (rounds - 1) * spacing + flashDur;
  const drainLag = fast ? 20 : 60;
  const drain = { start: contact + drainLag, dur: Math.max(fast ? 90 : 240, lastFlash - contact) };
  const fadeDur = fast ? 110 : 300;
  const fadeStart = Math.max(lastFlash + (fast ? 10 : 20), out + back - fadeDur / 2);
  const fade = loser ? { start: fadeStart, dur: fadeDur, sink: 6 } : null;
  const floaterDur = fast ? 240 : 700;
  const floaters = { start: contact, dur: floaterDur, rise: fast ? 10 : 18 };
  const end = Math.max(out + back, fade ? fade.start + fade.dur : 0, contact + floaterDur, drain.start + drain.dur);
  return {
    start: now, a, d, dir,
    lunge: adjacent ? { out, back } : null,
    flashes, drain, loser, fade, floaters, advance: null, end,
  };
}

/** Lunge progress (0 … 1 … 0) at `t` ms. */
export function lungeAt(b: CombatBeat, t: number): number {
  const l = b.lunge;
  if (!l || t < 0) return 0;
  if (t < l.out) return easeOut(t / l.out);
  const u = (t - l.out) / l.back;
  if (u >= 1) return 0;
  return 1 - (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
}

/**
 * Attacker offset from the tile it stands on now, in map tiles: the 40% lunge toward the
 * target, measured from its own tile, or from the tile it left when it advanced.
 */
export function attackerOffset(b: CombatBeat, t: number, advanced: boolean): { x: number; y: number } {
  const k = 0.4 * lungeAt(b, t);
  if (!advanced || !b.advance) return { x: b.dir.x * k, y: b.dir.y * k };
  const u = Math.max(0, Math.min(1, (t - b.advance.start) / b.advance.dur));
  const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  const back = 1 - e;
  return { x: -b.dir.x * back + b.dir.x * k, y: -b.dir.y * back + b.dir.y * k };
}

/** White-flash strength (0 … 1) on one side at `t` ms. */
export function flashAt(b: CombatBeat, side: 'a' | 'd', t: number): number {
  for (const f of b.flashes) {
    if (f.side !== side || t < f.at || t >= f.at + f.dur) continue;
    const u = (t - f.at) / f.dur;
    return u < 0.3 ? 1 : 1 - (u - 0.3) / 0.7;
  }
  return 0;
}

/** HP shown on one side at `t` ms (drains from before to after with a lag). */
export function hpAt(b: CombatBeat, u: BeatUnit, t: number): number {
  if (!b.drain) return u.hpAfter;
  const k = Math.max(0, Math.min(1, (t - b.drain.start) / b.drain.dur));
  return u.hpBefore + (u.hpAfter - u.hpBefore) * easeOut(k);
}

/** Loser fade: alpha and sink (px) at `t` ms. */
export function fadeAt(b: CombatBeat, t: number): { alpha: number; sink: number } {
  const f = b.fade;
  if (!f || t < f.start) return { alpha: 1, sink: 0 };
  const k = Math.min(1, (t - f.start) / f.dur);
  return { alpha: 1 - k, sink: f.sink * easeOut(k) };
}

/**
 * Start the renderer beat for the fight `App.syncCombatFeedback` is reporting, and move
 * that fight's explosion and result card to the moment the loser falls.
 */
export function startCombatBeat(app: App, game: Game, seq: number): void {
  const r = app.renderer;
  if (!r) return;
  const list = snaps.get(game);
  const snap = list?.find((s) => s.seq === seq);
  if (!snap) return;
  const now = performance.now();
  const mode = mapReducedMotion(now) ? 'reduced' : fastCombat() ? 'fast' : 'full';
  const beat = buildBeat(game, snap.a, snap.d, mode, now);
  const attacker = game.units.find((u) => u.id === snap.a.id);
  if (attacker && beat.lunge && attacker.x === snap.d.x && attacker.y === snap.d.y) {
    // Won and advanced: walk in once the loser has half faded.
    const from = beat.fade ? beat.fade.start + beat.fade.dur * 0.5 : beat.lunge.out + beat.lunge.back;
    beat.advance = { start: from, dur: mode === 'fast' ? 70 : 150 };
    beat.end = Math.max(beat.end, from + beat.advance.dur);
    r.slides.delete(attacker.id);
  }
  // One beat per unit at a time: a newer fight replaces an older one on the same units.
  r.combatBeats = r.combatBeats.filter((b) => b.a.id !== snap.a.id && b.d.id !== snap.d.id && now - b.start < b.end);
  r.combatBeats.push(beat);
  const at = beat.fade ? beat.fade.start : beat.floaters ? beat.floaters.start : 0;
  if (at > 0) {
    for (const b of r.bursts) if (!b.big && b.x === snap.d.x && b.y === snap.d.y && now - b.born < 50) b.born = now + at;
    for (const f of r.floaters) if (f.x === snap.d.x && f.y === snap.d.y && now - f.born < 50) f.born = now + at;
  }
  app.requestRender();
}
