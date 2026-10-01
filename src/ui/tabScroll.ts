import { glyph } from './glyphs';

/**
 * ADVISOR-TABS-HIDDEN-OVERFLOW: a horizontally scrolling tab strip shows that there is more
 * to see. The strip is wrapped (`.tab-scroll`) with an edge fade and a chevron button on each
 * side that only appear while there is more to scroll that way; the selected tab is scrolled
 * into view, and the strip keeps its scroll position when its window re-renders.
 */
const lastScroll = new Map<string, number>();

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
    });
    wrap.appendChild(b);
    return b;
  };
  const left = arrow('left');
  const right = arrow('right');
  const update = () => {
    if (!strip.isConnected) {
      window.removeEventListener('resize', update);
      return;
    }
    const max = strip.scrollWidth - strip.clientWidth;
    const canLeft = max > 1 && strip.scrollLeft > 1;
    const canRight = max > 1 && strip.scrollLeft < max - 1;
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
  update();
}
