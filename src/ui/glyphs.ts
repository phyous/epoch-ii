/**
 * Original chunky line glyphs for touch controls (action bar, drawer, map buttons).
 * 24×24 grid, square caps, `currentColor` so the Oak & Brass button palette tints them.
 */
const PATHS: Record<string, string> = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  found:
    '<path d="M4 20h16"/><path d="M6 20v-8l4-3 4 3v8"/><path d="M14 20v-6h4v6"/><path d="M10 9V3l5 2-5 2"/>',
  city: '<path d="M3 20h18"/><path d="M5 20v-9l4-3 4 3v9"/><path d="M13 20v-7h6v7"/><path d="M9 20v-4"/>',
  fortify:
    '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M12 8v8M8.5 12h7"/>',
  sentry: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>',
  wake: '<path d="M12 4v3M5 7l2 2M19 7l-2 2"/><path d="M4 15a8 8 0 0116 0"/><path d="M3 19h18"/>',
  skip: '<path d="M5 5l8 7-8 7z"/><path d="M13 5l6 7-6 7"/>',
  goto:
    '<circle cx="6" cy="18" r="2"/><path d="M8 17c4-1 2-6 6-8"/><path d="M14 4v8"/><path d="M14 4l6 2-6 2"/>',
  disband: '<path d="M5 7h14"/><path d="M9 7V4h6v3"/><path d="M7 7l1 13h8l1-13"/><path d="M10 11v6M14 11v6"/>',
  unload: '<path d="M3 15h18l-3 5H6z"/><path d="M12 3v9"/><path d="M8 8l4 4 4-4"/>',
  trade: '<path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/>',
  spy: '<path d="M3 11h18"/><path d="M6 11l2-6h8l2 6"/><circle cx="8" cy="16" r="3"/><circle cx="16" cy="16" r="3"/><path d="M11 16h2"/>',
  build: '<path d="M14 6l4 4"/><path d="M4 20l9-9"/><path d="M12 4l3-1 6 6-1 3-3 1-6-6z"/>',
  next: '<path d="M4 12h13"/><path d="M13 6l6 6-6 6"/>',
  endturn: '<path d="M6 4v16"/><path d="M6 5h11l-2 4 2 4H6"/>',
  zoomin: '<circle cx="10" cy="10" r="6"/><path d="M15 15l5 5"/><path d="M7 10h6M10 7v6"/>',
  zoomout: '<circle cx="10" cy="10" r="6"/><path d="M15 15l5 5"/><path d="M7 10h6"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  center: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  tech: '<path d="M9 3h6"/><path d="M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3"/><path d="M7 15h10"/>',
  diplo: '<path d="M3 12l4-4 5 3 5-3 4 4"/><path d="M7 8l5 7 5-7"/><path d="M5 14l3 3M19 14l-3 3"/>',
  gov: '<path d="M3 20h18"/><path d="M4 9h16"/><path d="M12 3l9 5H3z"/><path d="M6 9v9M10 9v9M14 9v9M18 9v9"/>',
  advisors: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6"/><path d="M14 14.5c.6-.3 1.3-.5 2-.5 3 0 6 2 6 6"/>',
  pedia: '<path d="M4 4h7a2 2 0 012 2v14a2 2 0 00-2-2H4z"/><path d="M20 4h-7a2 2 0 00-2 2v14a2 2 0 012-2h7z"/>',
  // Quick save: floppy + lightning bolt
  save: '<path d="M4 4h13l3 3v13H4z"/><path d="M8 4v4h7V4"/><path d="M13 11l-3 4h4l-3 4"/>',
  // Quick load: rewind arrow back to the last quick save
  load: '<path d="M5 13a7 7 0 1 0 2.2-5.1"/><path d="M4 4v5h5"/><path d="M12 9v4l3 2"/>',
  // Options: cog wheel
  options: '<circle cx="12" cy="12" r="3.2"/><path d="M10.3 2.5h3.4l.6 2.7 2.1.9 2.3-1.5 2.4 2.4-1.5 2.3.9 2.1 2.7.6v3.4l-2.7.6-.9 2.1 1.5 2.3-2.4 2.4-2.3-1.5-2.1.9-.6 2.7h-3.4l-.6-2.7-2.1-.9-2.3 1.5-2.4-2.4 1.5-2.3-.9-2.1-2.7-.6v-3.4l2.7-.6.9-2.1-1.5-2.3 2.4-2.4 2.3 1.5 2.1-.9z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7v1"/>',
  report: '<path d="M5 3h10l4 4v14H5z"/><path d="M8 10h8M8 14h8M8 18h5"/>',
  join: '<path d="M4 20V11l5-4 5 4v9z"/><path d="M17 8v8M13 12h8"/>',
  pillage: '<path d="M4 20l10-10"/><path d="M12 4l8 8-3 1-6-6z"/><path d="M5 11l3 3M9 20l-3-3"/>',
  upgrade: '<path d="M12 21V8"/><path d="M6 13l6-6 6 6"/><path d="M6 4h12"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-6h4v6"/>',
  paradrop: '<path d="M3 10a9 7 0 0118 0z"/><path d="M3 10l9 9 9-9M12 10v9"/>',
  rebase: '<path d="M2 14l8-3V5a2 2 0 014 0v6l8 3v2l-8-2v4l3 2v1l-5-1-5 1v-1l3-2v-4l-8 2z"/>',
  transform: '<path d="M4 18l5-9 4 6 3-4 4 7z"/><path d="M15 3l3 3-3 3"/><path d="M6 6h12"/>',
  space: '<path d="M12 2c3 3 4 7 4 11l-4 3-4-3c0-4 1-8 4-11z"/><circle cx="12" cy="9" r="1.6"/><path d="M8 13l-3 4 4-1M16 13l3 4-4-1M11 19l1 3 1-3"/>',
  // Save / Load slots: stacked save slots
  saves: '<rect x="3" y="3" width="18" height="5"/><rect x="3" y="10" width="18" height="5"/><rect x="3" y="17" width="18" height="4"/><path d="M6 5.5h2M6 12.5h2"/>',
  log: '<path d="M6 3h12v18H6z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  cities: '<path d="M2 20h20"/><path d="M4 20v-7l3-2 3 2v7"/><path d="M10 20V8l4-3 4 3v12"/><path d="M14 20v-3"/>',
  military: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M8 11l4 3 4-3"/>',
  goal: '<path d="M5 21V4"/><path d="M5 4h12l-3 4 3 4H5"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  auto: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/><path d="M9 21h6"/>',
  explore: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  queue: '<path d="M4 6h16M4 12h16M4 18h10"/><path d="M17 16l3 2-3 2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  chevleft: '<path d="M15 5l-7 7 7 7"/>',
  chevright: '<path d="M9 5l7 7-7 7"/>',
  expand: '<path d="M14 4h6v6"/><path d="M10 20H4v-6"/><path d="M20 4l-7 7M4 20l7-7"/>',
  collapse: '<path d="M20 10h-6V4"/><path d="M4 14h6v6"/><path d="M14 10l7-7M10 14l-7 7"/>',
};

export function glyph(name: string, cls = 'glyph'): string {
  const d = PATHS[name] ?? PATHS.info!;
  return `<svg class="${cls}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter">${d}</svg>`;
}
