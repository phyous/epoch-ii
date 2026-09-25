/**
 * Window and sheet motion (DIRECTION.md §5.2, §8; design task 18).
 *
 * Enter is pure CSS (theme.css: 200 ms ease-out, scale .98 → 1 on desktop, 24 px slide on
 * phone). Exit needs the window to outlive its removal, so the modal hosts call
 * `playExit(host)` right before they clear themselves: it paints a static, inert copy of the
 * host's content inside a closed shadow root and fades it out over 140 ms ease-in. The real
 * DOM is cleared synchronously as before, so game logic, focus and tests never see a
 * "closing" window (the ghost has no ids or test ids and is invisible to document queries).
 *
 * Reduced motion (the OS setting or `html.reduce-motion`): a 150 ms opacity-only fade.
 */

let sheet: CSSStyleSheet | null = null;
let sheetKey = '';

function reducedMotion(): boolean {
  if (document.documentElement.classList.contains('reduce-motion')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** One constructed copy of the page CSS for the ghost's shadow root (rebuilt if it changes). */
function pageSheet(): CSSStyleSheet | null {
  const sheets = [...document.styleSheets];
  const key = sheets.map((s) => `${s.href ?? 'inline'}:${safeLen(s)}`).join('|');
  if (sheet && key === sheetKey) return sheet;
  try {
    const css: string[] = [];
    for (const s of sheets) {
      let rules: CSSRuleList;
      try {
        rules = s.cssRules;
      } catch {
        continue; // cross-origin sheet: skip
      }
      for (const r of rules) if (!(r instanceof CSSFontFaceRule) && !(r instanceof CSSImportRule)) css.push(r.cssText);
    }
    const next = new CSSStyleSheet();
    next.replaceSync(css.join('\n'));
    sheet = next;
    sheetKey = key;
    return sheet;
  } catch {
    return null;
  }
}

function safeLen(s: CSSStyleSheet): number {
  try {
    return s.cssRules.length;
  } catch {
    return 0;
  }
}

/**
 * Fade out what `host` currently shows. Call immediately before clearing or hiding `host`.
 * `hostClass` reproduces the host's own styling (e.g. 'overlay') on the ghost wrapper.
 */
export function playExit(host: HTMLElement | null, hostClass = host?.className ?? ''): void {
  if (!host || !host.firstElementChild || !host.isConnected) return;
  if (host.classList.contains('hidden') || host.hidden) return;
  if (typeof document === 'undefined' || !('adoptedStyleSheets' in Document.prototype)) return;
  const css = pageSheet();
  if (!css) return;
  const rect = host.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return;

  const ghostHost = document.createElement('div');
  ghostHost.setAttribute('aria-hidden', 'true');
  ghostHost.setAttribute('inert', '');
  ghostHost.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;pointer-events:none;z-index:1000;contain:strict;`;
  const root = ghostHost.attachShadow({ mode: 'closed' });
  root.adoptedStyleSheets = [css];

  const wrap = document.createElement('div');
  wrap.className = `${hostClass} motion-ghost${reducedMotion() ? ' motion-ghost--reduced' : ''}`.replace(/\bhidden\b/g, '');
  wrap.style.cssText = 'position:absolute;inset:0;';
  for (const child of host.children) {
    const clone = child.cloneNode(true) as HTMLElement;
    for (const el of [clone, ...clone.querySelectorAll<HTMLElement>('[id],[data-testid]')]) {
      el.removeAttribute('id');
      el.removeAttribute('data-testid');
    }
    wrap.appendChild(clone);
  }
  // Keep inner scroll positions so the window does not jump while it fades.
  const srcScroll = [...host.querySelectorAll<HTMLElement>('*')].filter((e) => e.scrollTop > 0);
  // Canvases clone blank: copy their pixels.
  const srcCanvases = host.querySelectorAll('canvas');
  if (srcCanvases.length) {
    const dst = wrap.querySelectorAll('canvas');
    srcCanvases.forEach((c, i) => {
      const d = dst[i];
      if (!d || !c.width || !c.height) return;
      try {
        d.width = c.width;
        d.height = c.height;
        d.getContext('2d')?.drawImage(c, 0, 0);
      } catch {
        /* tainted or lost context: leave blank */
      }
    });
  }
  root.appendChild(wrap);
  document.body.appendChild(ghostHost);
  if (srcScroll.length) {
    const all = [...host.querySelectorAll<HTMLElement>('*')];
    const cloneAll = [...wrap.querySelectorAll<HTMLElement>('*')];
    for (const e of srcScroll) {
      const i = all.indexOf(e);
      if (i >= 0 && cloneAll[i]) cloneAll[i]!.scrollTop = e.scrollTop;
    }
  }
  let done = false;
  const remove = () => {
    if (done) return;
    done = true;
    ghostHost.remove();
  };
  wrap.addEventListener('animationend', (ev) => {
    if (ev.target === wrap) remove();
  });
  window.setTimeout(remove, 400);
}

/**
 * Mark a modal host `.is-entering` for one enter duration each time it goes from hidden to
 * shown, so the CSS enter animation plays on open but not on in-place re-renders (many
 * screens rewrite their innerHTML on every change).
 */
export function watchEnter(host: HTMLElement | null): void {
  if (!host || typeof MutationObserver === 'undefined') return;
  const shown = () => !host.hidden && !host.classList.contains('hidden');
  let timer = 0;
  const enter = () => {
    host.classList.add('is-entering');
    window.clearTimeout(timer);
    timer = window.setTimeout(() => host.classList.remove('is-entering'), 260);
  };
  new MutationObserver((records) => {
    const wasHidden = records.some((r) => (r.attributeName === 'hidden' ? r.oldValue !== null : /\bhidden\b/.test(r.oldValue ?? '')));
    if (wasHidden && shown()) enter();
  }).observe(host, { attributes: true, attributeFilter: ['class', 'hidden'], attributeOldValue: true });
}
