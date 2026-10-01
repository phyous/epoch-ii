import { glyph } from './glyphs';

/**
 * ADVISOR-TABS-HIDDEN-OVERFLOW: a horizontally scrolling tab strip shows that there is more
 * to see. The strip is wrapped (`.tab-scroll`) with an edge fade and a chevron button on each
 * side that only appear while there is more to scroll that way; the selected tab is scrolled
 * into view, and the strip keeps its scroll position when its window re-renders.
 */
const lastScroll = new Map<string, number>();
/** Overflow below this many px does not count (sub-pixel tab widths, rounding). */
const OVERFLOW_PX = 2;

export function bindTabOverflow(strip: HTMLElement | null, key: string): void {
  if (!strip || strip.parentElement?.classList.contains('tab-scroll')) return;
  const wrap = document.createElement('div');
  wrap.className = 'tab-scroll';
  wrap.dataset.testid = `${strip.dataset.testid ?? key}-scroll`;
  strip.replaceWith(wrap);
  wrap.appendChild(strip);
  const arrow = (side: 'left' | 'right') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tab-scroll__more tab-scroll__more--${side}`;
    b.dataset.testid = `${strip.dataset.testid ?? key}-more-${side}`;
    b.tabIndex = -1;
    b.setAttribute('aria-label', side === 'left' ? 'Earlier tabs' : 'More tabs');
    b.innerHTML = glyph(side === 'left' ? 'chevleft' : 'chevright');
    b.hidden = true;
    b.addEventListener('click', () => {
      const step = Math.max(80, strip.clientWidth * 0.7);
      strip.scrollBy({ left: side === 'left' ? -step : step, behavior: 'smooth' });
      // Nothing to scroll after all: drop the chevron rather than leave a dead button.
      window.setTimeout(update, 400);
    });
    wrap.appendChild(b);
    return b;
  };
  const left = arrow('left');
  const right = arrow('right');
  let ro: ResizeObserver | null = null;
  const update = () => {
    if (!strip.isConnected) {
      window.removeEventListener('resize', update);
      ro?.disconnect();
      return;
    }
    // ADVISOR-TABS-DESKTOP-CHEVRON: a couple of px of overflow (sub-pixel tab widths) is not
    // "more to see"; anything smaller than the threshold shows no chevron.
    const max = strip.scrollWidth - strip.clientWidth;
    const canLeft = max > OVERFLOW_PX && strip.scrollLeft > OVERFLOW_PX;
    const canRight = max > OVERFLOW_PX && strip.scrollLeft < max - OVERFLOW_PX;
    wrap.classList.toggle('can-left', canLeft);
    wrap.classList.toggle('can-right', canRight);
    left.hidden = !canLeft;
    right.hidden = !canRight;
    lastScroll.set(key, strip.scrollLeft);
  };
  // Restore where the strip was, then make sure the selected tab is fully in view.
  strip.scrollLeft = lastScroll.get(key) ?? 0;
  const active = strip.querySelector<HTMLElement>('[aria-selected="true"]');
  if (active) {
    const pad = 40; // clear of the edge fade and chevron
    const sr = strip.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    const a0 = ar.left - sr.left + strip.scrollLeft;
    const a1 = a0 + ar.width;
    if (a0 - pad < strip.scrollLeft) strip.scrollLeft = Math.max(0, a0 - pad);
    else if (a1 + pad > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = a1 + pad - strip.clientWidth;
  }
  strip.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  // ADVISOR-TABS-DESKTOP-CHEVRON: the strip is measured before its window has its final
  // size (the window-size class lands a moment after the markup) and before web fonts swap
  // in; neither fires a scroll or window resize, so the first answer used to stick. Watch
  // the strip and its tabs, and re-check once fonts are ready.
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => update());
    ro.observe(strip);
    for (const t of strip.children) ro.observe(t);
  }
  void document.fonts?.ready.then(update);
  update();
}
