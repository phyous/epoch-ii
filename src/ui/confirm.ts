import './build4.css';
/**
 * Confirmation helpers for irreversible actions (Buy, Sell, Revolution, Quit…).
 *
 * Desktop (mouse): a small modal alert dialog that names the cost.
 * Touch: the pressed button "arms" for a few seconds and must be tapped again,
 * the same armed-button pattern Quit, save overwrite and slot delete already use.
 */
import type { App } from './app';
import { sfxUiCancel, sfxUiClick } from '../game/sound';

export interface ConfirmOpts {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /** data-testid of the layer (buttons get `-yes` / `-no`). */
  testId?: string;
  /** Extra buttons (e.g. "Save & Quit"), shown before the confirm button. */
  extra?: { label: string; testId: string; run: () => void; primary?: boolean }[];
}

/** Modal alert dialog above everything (including the overlay). Resolves true on confirm. */
export function confirmDialog(app: App, o: ConfirmOpts): Promise<boolean> {
  const id = o.testId ?? 'confirm';
  app.root.querySelector(`[data-testid="${id}"]`)?.remove();
  const layer = document.createElement('div');
  layer.className = 'confirm-layer';
  layer.dataset.testid = id;
  // Footer order (design §5.1): destructive far left, spacer, secondary, primary rightmost.
  const extra = (o.extra ?? [])
    .map((b) => `<button type="button" class="btn ${b.primary ? 'btn--primary' : 'btn--secondary'}" data-testid="${b.testId}">${b.label}</button>`)
    .join('');
  const yes = `<button type="button" class="btn ${o.danger ? 'btn--danger' : 'btn--primary'}" data-testid="${id}-yes">${o.confirmLabel}</button>`;
  const no = `<button type="button" class="btn btn--secondary" data-testid="${id}-no">${o.cancelLabel ?? 'Cancel'}</button>`;
  layer.innerHTML = `
    <div class="modal confirm-modal b4-win-sm" role="alertdialog" aria-modal="true" aria-labelledby="${id}-title">
      <div class="civ2-titlebar"><span class="title-text" id="${id}-title">${o.title}</span></div>
      <div class="modal-body">
        <p class="confirm-body" data-testid="${id}-body">${o.body}</p>
        <div class="win__foot">
          ${o.danger ? yes : ''}<span class="spacer"></span>${no}${extra}${o.danger ? '' : yes}
        </div>
      </div>
    </div>`;
  (app.root.querySelector('#game') ?? app.root).appendChild(layer);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: boolean) => {
      if (done) return;
      done = true;
      layer.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(v);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        ev.preventDefault();
        sfxUiCancel();
        finish(false);
      } else if (ev.key === 'Enter') {
        ev.stopPropagation();
        ev.preventDefault();
        const f = document.activeElement as HTMLElement | null;
        if (f && layer.contains(f) && f.tagName === 'BUTTON' && f.dataset.testid !== `${id}-yes`) f.click();
        else finish(true);
      }
    };
    document.addEventListener('keydown', onKey, true);
    layer.querySelector(`[data-testid="${id}-yes"]`)!.addEventListener('click', () => {
      sfxUiClick();
      finish(true);
    });
    layer.querySelector(`[data-testid="${id}-no"]`)!.addEventListener('click', () => {
      sfxUiCancel();
      finish(false);
    });
    for (const b of o.extra ?? []) {
      layer.querySelector(`[data-testid="${b.testId}"]`)!.addEventListener('click', () => {
        finish(false);
        b.run();
      });
    }
    layer.addEventListener('click', (ev) => {
      if (ev.target === layer) finish(false);
    });
    (layer.querySelector(`[data-testid="${id}-yes"]`) as HTMLButtonElement).focus();
  });
}

/** JOIN-CITY-CONFIRM-DEAD (b229): every two-step confirm (Join City, Disband on the map and
 *  in the city, Buy) shares one window, long enough for a player who reads the button (or a
 *  screenshot-paced click) before the second plain click. */
export const TWO_STEP_ARM_MS = 12_000;

/** b229: an armed button under the pointer never lapses; the expiry waits until it leaves. */
export function lapseUnlessHovered(isHovered: () => boolean, expire: () => void, retry = 250): void {
  const step = () => {
    if (isHovered()) window.setTimeout(step, retry);
    else expire();
  };
  step();
}

const armTimers = new WeakMap<HTMLElement, number>();

/**
 * Two-tap arming. The first press relabels the button (`armedLabel`) and returns false;
 * a second press within `ms` returns true. The label reverts on its own.
 */
export function armOrConfirm(btn: HTMLElement, armedLabel: string, ms = TWO_STEP_ARM_MS): boolean {
  if (btn.dataset.armed === '1') {
    const t = armTimers.get(btn);
    if (t) window.clearTimeout(t);
    delete btn.dataset.armed;
    return true;
  }
  const original = btn.innerHTML;
  btn.dataset.armed = '1';
  btn.classList.add('armed');
  btn.innerHTML = armedLabel;
  btn.setAttribute('aria-live', 'polite');
  sfxUiClick();
  armTimers.set(
    btn,
    window.setTimeout(() => lapseUnlessHovered(() => btn.isConnected && btn.matches(':hover'), () => {
      if (!btn.isConnected) return;
      delete btn.dataset.armed;
      btn.classList.remove('armed');
      btn.innerHTML = original;
    }), ms)
  );
  return false;
}

/** Timed arming with a visible countdown (the Disband pattern, DISBAND-CONFIRM-TIMEOUT). */
export interface ArmCountdown {
  /** Window length in ms. */
  ms: number;
  /** Armed button label for the seconds left, e.g. s => `Confirm? (${s}s)`. */
  label: (secondsLeft: number) => string;
  /** Toast shown while armed (it lasts the whole window). */
  hint?: string;
  /** Toast shown when the window lapses (the button reverts visibly). */
  expired?: string;
  /** BUY-UNSUPPORTABLE-UNIT: a risky confirm — the armed button and its hint toast use danger styling. */
  danger?: boolean;
}

const countdownTimers = new WeakMap<HTMLElement, { t: number; iv: number }>();

/**
 * BUY-CONFIRM-WINDOW-SHORT: two-tap arming with a countdown on the button. The first
 * press arms for `o.ms` and returns false; a second press inside it returns true; when it
 * lapses the button reverts and `onExpire` runs.
 */
export function armOrConfirmCountdown(btn: HTMLElement, o: ArmCountdown, onExpire?: () => void): boolean {
  const stop = () => {
    const tm = countdownTimers.get(btn);
    if (tm) {
      window.clearTimeout(tm.t);
      window.clearInterval(tm.iv);
    }
    countdownTimers.delete(btn);
  };
  if (btn.dataset.armed === '1') {
    stop();
    delete btn.dataset.armed;
    return true;
  }
  const original = btn.innerHTML;
  const until = performance.now() + o.ms;
  btn.dataset.armed = '1';
  btn.classList.add('armed');
  btn.classList.toggle('armed-danger', !!o.danger);
  btn.setAttribute('aria-live', 'polite');
  const paint = () => {
    const left = Math.max(0, until - performance.now());
    const label = o.label(Math.max(1, Math.ceil(left / 1000)));
    if (btn.innerHTML !== label) btn.innerHTML = label;
    btn.style.setProperty('--arm-left', String(left / o.ms));
  };
  paint();
  sfxUiClick();
  const iv = window.setInterval(() => {
    if (!btn.isConnected) {
      stop();
      return;
    }
    paint();
  }, 250);
  const t = window.setTimeout(() => lapseUnlessHovered(() => btn.isConnected && btn.matches(':hover'), () => {
    stop();
    if (!btn.isConnected) return;
    delete btn.dataset.armed;
    btn.classList.remove('armed', 'armed-danger');
    btn.style.removeProperty('--arm-left');
    btn.innerHTML = original;
    onExpire?.();
  }), o.ms);
  countdownTimers.set(btn, { t, iv });
  return false;
}

/** Touch: arm the button; mouse: open a dialog. Runs `onYes` once confirmed. */
export function confirmAction(app: App, btn: HTMLElement, o: ConfirmOpts & { armedLabel: string; arm?: ArmCountdown }, onYes: () => void, ev?: Event): void {
  // The press itself decides (hybrid laptops): touch/pen arms, mouse/keyboard asks in a dialog.
  const pt = (ev as PointerEvent | undefined)?.pointerType;
  const touch = pt === 'touch' || pt === 'pen' || (!pt && app.usesTouch());
  if (touch && o.arm) {
    const arm = o.arm;
    const isHint = (t: string) => !!arm.hint && t === arm.hint;
    if (
      armOrConfirmCountdown(btn, arm, () => {
        app.hideToast(isHint);
        if (arm.expired) app.showToast(arm.expired, 3000);
      })
    ) {
      app.hideToast(isHint);
      onYes();
    } else if (arm.hint) app.showToast(arm.hint, arm.ms, { danger: arm.danger });
    return;
  }
  if (touch) {
    if (armOrConfirm(btn, o.armedLabel)) onYes();
    return;
  }
  void confirmDialog(app, o).then((ok) => {
    if (ok) onYes();
  });
}
