/**
 * PRES-12 Diplomacy herald (Civ II's animated herald before a foreign ruler's audience).
 *
 * An original figure drawn in SVG and animated in CSS (pres.css): a herald in the foreign
 * civ's livery walks in, raises a trumpet hung with the civ's banner and sounds a short
 * flourish (a darker call for threats and war), then the audience opens. ~1.6 s; skip with
 * a click / tap, Esc, Enter or Space. Off with Graphic Options "Animated heralds", under
 * reduced motion, and under automation unless a spec opts in (presShared.ts).
 *
 * Hook (app.ts showDiploEvents): `return heraldPreroll(this, () => showNextDiploEvent(this, onDone));`
 */
import type { App } from './app';
import { CIVS } from '../game/types';
import { pendingEvents, tributeRefusalWarChance, hasCeasefire } from '../game/diplomacy';
import { gamePref } from './reportPrefs';
import { playPreroll, presAnimOn, prerollActive, reduceMotion, sfxFanfare } from './presShared';
import { escHtml as esc } from './moments';

export const HERALD_MS = 1650;

const HOSTILE = new Set(['declare-war', 'demand-tribute', 'request-war']);

function heraldLine(kind: string): string {
  switch (kind) {
    case 'declare-war':
      return 'brings a declaration of war';
    case 'demand-tribute':
      return 'brings demands';
    case 'offer-ceasefire':
    case 'offer-peace':
    case 'offer-surrender':
      return 'comes seeking peace';
    case 'propose-alliance':
    case 'propose-tech-swap':
    case 'propose-exchange':
      return 'brings a proposal';
    default:
      return 'requests an audience';
  }
}

/** The herald figure (viewBox 240×320, facing right). */
export function heraldSvg(): string {
  return `<svg class="hr-figure" viewBox="0 0 240 320" aria-hidden="true">
    <ellipse cx="118" cy="304" rx="58" ry="9" fill="rgba(0,0,0,.45)"/>
    <g class="hr-body">
      <!-- legs and boots -->
      <g class="hr-leg hr-leg--back"><path d="M108 222 L104 290 L114 290 L118 222Z" fill="#2a1f15"/><path d="M98 288 h20 v10 h-24 q0-10 4-10Z" fill="#150f0a"/></g>
      <g class="hr-leg hr-leg--front"><path d="M124 222 L128 290 L138 290 L134 222Z" fill="#3a2b1d"/><path d="M126 288 h18 q6 0 6 10 h-24Z" fill="#1e160f"/></g>
      <!-- back arm -->
      <path d="M100 132 q-14 30 -8 64 l10 -2 q-2 -30 8 -56Z" fill="var(--hr-civ-dark)"/>
      <circle cx="97" cy="198" r="6" fill="#d7a37a"/>
      <!-- tabard: quartered livery with brass trim -->
      <path d="M96 124 L144 124 L156 230 L84 230Z" fill="var(--hr-civ)"/>
      <path d="M120 124 L144 124 L150 177 L120 177Z M120 177 L90 177 L84 230 L120 230Z" fill="var(--hr-civ-dark)" opacity=".9"/>
      <path d="M96 124 L144 124 L156 230 L84 230Z" fill="none" stroke="#d4a94a" stroke-width="3" stroke-linejoin="round"/>
      <path d="M86 222 L154 222" stroke="#d4a94a" stroke-width="2"/>
      <circle cx="120" cy="160" r="10" fill="#e8c56a" stroke="#86631f" stroke-width="2"/>
      <path d="M120 153 l2.4 5 5.4.6 -4 3.7 1.1 5.3 -4.9-2.7 -4.9 2.7 1.1-5.3 -4-3.7 5.4-.6Z" fill="#86631f"/>
      <!-- collar and head -->
      <path d="M104 120 q16 12 32 0 l-2 10 q-14 8 -28 0Z" fill="#f4e8c8"/>
      <rect x="114" y="104" width="12" height="16" fill="#c9926a"/>
      <circle cx="121" cy="94" r="17" fill="#d7a37a"/>
      <path d="M128 92 q8 2 10 6 q-4 1 -9 0Z" fill="#c08560"/>
      <circle cx="130" cy="90" r="1.8" fill="#1f170f"/>
      <!-- cap with feather -->
      <path d="M100 86 q4 -20 26 -20 q16 0 18 14 q-20 -4 -44 6Z" fill="var(--hr-civ-dark)"/>
      <path d="M100 86 q22 -8 44 -6" stroke="#d4a94a" stroke-width="2.5" fill="none"/>
      <path class="hr-feather" d="M108 72 q-24 -22 -12 -44 q10 20 20 40Z" fill="#f4e8c8" stroke="#c7b08a" stroke-width="1"/>
    </g>
    <!-- trumpet, banner and the front arm rotate together from the lips -->
    <g class="hr-horn">
      <path d="M136 100 L222 76" stroke="#e8c56a" stroke-width="5" stroke-linecap="round"/>
      <path d="M136 100 L222 76" stroke="#fbeec4" stroke-width="1.5" stroke-linecap="round" opacity=".8"/>
      <path d="M216 70 L238 58 L242 86 L220 82Z" fill="#d4a94a" stroke="#86631f" stroke-width="1.5"/>
      <g class="hr-banner">
        <path d="M156 95 L204 82 L206 150 L193 139 L180 156 L168 144 L158 158Z" fill="var(--hr-civ)" stroke="#86631f" stroke-width="1.5"/>
        <path d="M158 102 L204 89" stroke="#d4a94a" stroke-width="3"/>
        <circle cx="181" cy="118" r="11" fill="none" stroke="#fbeec4" stroke-width="2.5"/>
        <path d="M181 110 v16 M173 118 h16" stroke="#fbeec4" stroke-width="2.5"/>
      </g>
      <path d="M142 130 q12 -8 16 -30" stroke="var(--hr-civ-dark)" stroke-width="12" stroke-linecap="round" fill="none"/>
      <circle cx="156" cy="97" r="6" fill="#d7a37a"/>
      <g class="hr-notes" stroke="#fbeec4" stroke-width="3" stroke-linecap="round">
        <path d="M250 60 l16 -8"/><path d="M252 74 l20 0"/><path d="M250 88 l16 8"/>
      </g>
    </g>
  </svg>`;
}

/**
 * Play the herald for the first queued AI contact, then `next()` (which opens the
 * audience). Returns what `next` returns, or true while the herald plays.
 */
export function heraldPreroll(app: App, next: () => boolean): boolean {
  const g = app.game;
  const ev = g ? pendingEvents(g)[0] : undefined;
  if (!g || !ev || !presAnimOn() || !gamePref('heralds') || reduceMotion() || prerollActive()) return next();
  const civ = CIVS[ev.from];
  if (!civ) return next();
  const hostile = HOSTILE.has(ev.kind);
  const ai = g.civs[ev.from];
  const leader = g.leaderOf(ev.from);
  // TRIBUTE-RISK-UPFRONT (b179): a demand says what refusing risks on the herald itself, so the
  // war chance is known before the first Skip (it used to appear only on the audience card).
  let riskLine = '';
  if (ev.kind === 'demand-tribute') {
    const pct = Math.round(tributeRefusalWarChance(g, ev.from) * 100);
    const me = g.civs[g.config.playerCivId];
    riskLine = `${ev.gold ?? 0} gold · ${pct <= 0 ? 'their Senate bars war over it' : `refusing risks war (about ${pct}%)${me && hasCeasefire(me, ev.from) ? ' and breaks our cease-fire' : ''}`}`;
  }
  // The audience owns the screen from here (keeps End Turn / map keys quiet under the herald).
  app.screen = 'diplomacy';
  let stop: () => void = () => {};
  let sounded = false;
  playPreroll({
    kind: 'herald',
    testid: 'herald',
    className: `hr-layer${hostile ? ' hr-hostile' : ''}`,
    style: `--hr-civ:${civ.color};--hr-civ-dark:${civ.colorDark}`,
    durationMs: HERALD_MS,
    html: `
      <div class="hr-dim"></div>
      <div class="hr-stage">
        <div class="hr-glow"></div>
        <div class="hr-drape hr-drape--l"></div><div class="hr-drape hr-drape--r"></div>
        <div class="hr-floor"></div>
        <div class="hr-walk">${heraldSvg()}</div>
      </div>
      <div class="hr-caption">
        <div class="t-eyebrow hr-eyebrow">Herald of the ${esc(civ.name)}</div>
        <div class="hr-title"><strong>${esc(leader)}</strong> ${esc(heraldLine(ev.kind))}</div>
        ${riskLine ? `<div class="hr-risk" data-testid="herald-risk">${esc(riskLine)}</div>` : ''}
      </div>`,
    onFrame: (t) => {
      if (!sounded && t > 520) {
        sounded = true;
        stop = sfxFanfare(hostile);
      }
    },
    onEnd: () => stop(),
    done: () => {
      if (!app.game || app.game !== g) return;
      if (!next()) {
        // Queue emptied meanwhile: give the screen back.
        if (app.screen === 'diplomacy' && ai) app.screen = 'playing';
      }
    },
  });
  return true;
}
