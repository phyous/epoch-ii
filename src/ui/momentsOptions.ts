/**
 * Options rows for the presentation wave (task 26): Moments Full / Brief / Off and
 * Reduce motion (follow the system, or always on), and Fast combat (task 17). All persist in
 * localStorage.
 */
import { momentMode, setMomentMode, motionPref, setMotionPref, type MomentMode } from './moments';
import { sfxUiClick } from '../game/sound';
import { fastCombat, setFastCombat } from './combatBeat';

export function momentsOptionsHtml(): string {
  const m = momentMode();
  const r = motionPref();
  const fc = fastCombat() ? 'on' : 'off';
  const fast = (v: 'off' | 'on', l: string) =>
    `<button type="button" role="radio" data-fastcombat="${v}" data-testid="opt-fastcombat-${v}" aria-checked="${fc === v}" class="${fc === v ? 'active' : ''}">${l}</button>`;
  const seg = (v: MomentMode, l: string) =>
    `<button type="button" role="radio" data-moments="${v}" data-testid="opt-moments-${v}" aria-checked="${m === v}" class="${m === v ? 'active' : ''}">${l}</button>`;
  const mot = (v: 'system' | 'on', l: string) =>
    `<button type="button" role="radio" data-motion="${v}" data-testid="opt-motion-${v}" aria-checked="${r === v}" class="${r === v ? 'active' : ''}">${l}</button>`;
  return `
    <div class="options-row options-row-wide"><span>Moments <span class="muted">(discoveries, wonders, eras)</span></span>
      <span class="seg" role="radiogroup" aria-label="Moments">${seg('full', 'Full')}${seg('brief', 'Brief')}${seg('off', 'Off')}</span></div>
    <div class="options-row options-row-wide"><span>Reduce motion</span>
      <span class="seg" role="radiogroup" aria-label="Reduce motion">${mot('system', 'Follow system')}${mot('on', 'On')}</span></div>
    <div class="options-row options-row-wide"><span>Fast combat <span class="muted">(shorter fight animation)</span></span>
      <span class="seg" role="radiogroup" aria-label="Fast combat">${fast('off', 'Off')}${fast('on', 'On')}</span></div>`;
}

export function bindMomentsOptions(overlay: HTMLElement): void {
  const group = (attr: string, apply: (v: string) => void) =>
    overlay.querySelectorAll<HTMLElement>(`[data-${attr}]`).forEach((b) =>
      b.addEventListener('click', () => {
        const v = b.dataset[attr]!;
        apply(v);
        overlay.querySelectorAll<HTMLElement>(`[data-${attr}]`).forEach((o) => {
          const on = o.dataset[attr] === v;
          o.classList.toggle('active', on);
          o.setAttribute('aria-checked', String(on));
        });
        sfxUiClick();
      })
    );
  group('moments', (v) => setMomentMode(v as MomentMode));
  group('motion', (v) => setMotionPref(v as 'system' | 'on'));
  group('fastcombat', (v) => setFastCombat(v === 'on'));
}
