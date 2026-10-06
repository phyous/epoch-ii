/**
 * Window sizes (DIRECTION §5.2, design task 7). Every window is one of four sizes:
 *   sm 440 (confirmations) · md 640 (pickers, options, saves) · lg 960 (lists, government,
 *   advisors, pedia) · full (viewport − 64: city, research tree, audience, great moments).
 * Screens keep building their markup as before; this tags each `.modal` / `.ds.win` placed in
 * a window host with `win--{size}` so theme.css can lay it out as a window or, below 700 px,
 * as a sheet. A screen may pin its size by adding the class itself.
 */
export type WinSize = 'sm' | 'md' | 'lg' | 'full';

const RULES: [RegExp, WinSize][] = [
  [/\b(city-modal|tech-modal|tech-tree-modal|diplo-meet-modal|council-modal|ldg-modal|pl-modal|space-modal|endgame|audience)\b/, 'full'],
  [/\b(advisors-modal|world-modal|gov-modal|pedia-modal|keys-modal|cheat-modal|diplo-modal|hist-modal|hof-win|hof-modal)\b/, 'lg'],
  [/\b(prompt-modal|loss-modal|confirm-modal|music-modal|b4-win-sm|win--sm|retire-modal)\b/, 'sm'],
];

export function windowSize(el: Element): WinSize {
  const cls = `${el.className} ${el.getAttribute('data-testid') ?? ''}`;
  for (const s of ['sm', 'md', 'lg', 'full'] as const) if (el.classList.contains(`win--${s}`)) return s;
  for (const [re, size] of RULES) if (re.test(cls)) return size;
  return 'md';
}

/** Tag the host's window now (the observer does it a microtask later; callers measuring layout right after a rebuild need it at once). */
export function tag(host: HTMLElement): void {
  for (const el of host.children) {
    if (!(el.classList.contains('modal') || el.classList.contains('win'))) continue;
    const size = windowSize(el);
    for (const s of ['sm', 'md', 'lg', 'full']) el.classList.toggle(`win--${s}`, s === size);
    host.dataset.win = size;
  }
}

/** Keep `win--*` on whatever window the host shows (hosts rewrite innerHTML freely). */
export function watchWindows(host: HTMLElement | null): void {
  if (!host || typeof MutationObserver === 'undefined') return;
  tag(host);
  new MutationObserver(() => tag(host)).observe(host, { childList: true });
}
