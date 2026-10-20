/**
 * Engraved UI glyphs (DIRECTION.md §5.7): UI verbs only (menu, close, zoom, nav, unit orders,
 * disclosure). Game nouns use the pixel icons. 24×24 grid, 2.25 stroke, round caps and joins,
 * `currentColor` so they read as engraved brass beside the pixel art. Never put Unicode arrows,
 * checks or crosses inside a control; use glyph('chevron' | 'check' | 'close' | 'arrow' …).
 */
const PATHS: Record<string, string> = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  found:
    '<path d="M4 20h16"/><path d="M6 20v-8l4-3 4 3v8"/><path d="M14 20v-6h4v6"/><path d="M10 9V3l5 2-5 2"/>',
  city: '<path d="M3 20h18"/><path d="M5 20v-9l4-3 4 3v9"/><path d="M13 20v-7h6v7"/><path d="M9 20v-4"/>',
  fortify:
    '<path d="M12 3l7.5 3v6c0 4.6-3.2 7.7-7.5 9-4.3-1.3-7.5-4.4-7.5-9V6z"/><path d="M12 8v8M8.5 12h7"/>',
  sentry: '<path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
  wake: '<path d="M12 4v3M5 7l2 2M19 7l-2 2"/><path d="M4 15a8 8 0 0116 0"/><path d="M3 19h18"/>',
  skip: '<path d="M5 5l8 7-8 7zM14 5l6 7-6 7"/>',
  // Goto: a dotted route (round-cap dots) running up to a map pin.
  goto:
    '<path d="M3.5 20.5h0M7.2 19.6h0M10.6 18.2h0M13.6 16.4h0"/><path d="M17.5 15.5s-4.2-4.2-4.2-7.4a4.2 4.2 0 018.4 0c0 3.2-4.2 7.4-4.2 7.4z"/><path d="M17.5 8.1h0"/>',
  disband: '<path d="M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13"/><path d="M10 11v6M14 11v6"/>',
  unload: '<path d="M3 15h18l-3 5H6z"/><path d="M12 3v9"/><path d="M8 8l4 4 4-4"/>',
  trade: '<path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/>',
  spy: '<path d="M3 11h18"/><path d="M6 11l2-6h8l2 6"/><circle cx="8" cy="16" r="3"/><circle cx="16" cy="16" r="3"/><path d="M11 16h2"/>',
  build: '<path d="M14 6l4 4"/><path d="M4 20l9-9"/><path d="M12 4l3-1 6 6-1 3-3 1-6-6z"/>',
  next: '<path d="M4 12h14M13 6l6 6-6 6"/>',
  // End turn / waiting: an hourglass, two full bulbs pinched at the waist between end caps,
  // with sand settled in the lower bulb.
  endturn:
    '<path d="M5 3h14M5 21h14"/><path d="M7 3v1.8c0 3.4 5 4.8 5 7.2s-5 3.8-5 7.2V21M17 3v1.8c0 3.4-5 4.8-5 7.2s5 3.8 5 7.2V21"/><path d="M9.6 18.6c1.3-1.2 3.5-1.2 4.8 0"/>',
  // Wait (this unit comes back later): a clock.
  wait: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>',
  zoomin: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5M7.5 10.5h6M10.5 7.5v6"/>',
  zoomout: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5M7.5 10.5h6"/>',
  map: '<path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  center: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  tech: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.8 1.8 0 006 21h12a1.8 1.8 0 001.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
  diplo: '<path d="M2.5 11.5l4-4.5 4 2 3-1.5 4 1 4 3.5"/><path d="M6.5 7l-3 8.5 3 1.5M17.5 7.5l3 8.5-3 1"/><path d="M8 14l2.5 2.5M10.5 12.5l3 3M13 11.5l2.5 2.5"/>',
  gov: '<path d="M3 20h18M4 17h16M5 9h14M12 3l8 4.5H4z"/><path d="M7 9v8M12 9v8M17 9v8"/>',
  advisors: '<circle cx="8.5" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M3 19c.5-3.5 2.8-5.5 5.5-5.5S13.5 15.5 14 19M14.5 14.2c.6-.3 1.3-.5 2-.5 2.3 0 4 1.8 4.5 5"/>',
  pedia: '<path d="M4 5.5C6.5 4 9.5 4 12 5.5v14c-2.5-1.5-5.5-1.5-8 0z"/><path d="M20 5.5C17.5 4 14.5 4 12 5.5v14c2.5-1.5 5.5-1.5 8 0z"/>',
  // Quick save: floppy + lightning bolt
  save: '<path d="M4 4h13l3 3v13H4z"/><path d="M8 4v4h7V4"/><path d="M13 11l-3 4h4l-3 4"/>',
  // Quick load: rewind arrow back to the last quick save
  load: '<path d="M5 13a7 7 0 1 0 2.2-5.1"/><path d="M4 4v5h5"/><path d="M12 9v4l3 2"/>',
  // Options: cog wheel
  options: '<circle cx="12" cy="12" r="3.2"/><path d="M10.3 2.5h3.4l.6 2.7 2.1.9 2.3-1.5 2.4 2.4-1.5 2.3.9 2.1 2.7.6v3.4l-2.7.6-.9 2.1 1.5 2.3-2.4 2.4-2.3-1.5-2.1.9-.6 2.7h-3.4l-.6-2.7-2.1-.9-2.3 1.5-2.4-2.4 1.5-2.3-.9-2.1-2.7-.6v-3.4l2.7-.6.9-2.1-1.5-2.3 2.4-2.4 2.3 1.5 2.1-.9z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7v1"/>',
  report: '<path d="M5 3h10l4 4v14H5z"/><path d="M8 10h8M8 14h8M8 18h5"/>',
  join: '<path d="M4 20V11l5-4 5 4v9z"/><path d="M17 8v8M13 12h8"/>',
  // Pillage: a flame.
  pillage: '<path d="M12 21c-3.6 0-6.2-2.5-6.2-5.9 0-3.4 2.8-5.2 3.4-8.6 1.9 1.4 2.9 3.3 2.9 5.2.9-.8 1.4-2 1.5-3.3 2.5 1.9 4.6 4.3 4.6 6.9 0 3.3-2.6 5.7-6.2 5.7z"/>',
  upgrade: '<path d="M12 21V8"/><path d="M6 13l6-6 6 6"/><path d="M6 4h12"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-6h4v6"/>',
  paradrop: '<path d="M3 10a9 7 0 0118 0z"/><path d="M3 10l9 9 9-9M12 10v9"/>',
  rebase: '<path d="M2 14l8-3V5a2 2 0 014 0v6l8 3v2l-8-2v4l3 2v1l-5-1-5 1v-1l3-2v-4l-8 2z"/>',
  transform: '<path d="M4 18l5-9 4 6 3-4 4 7z"/><path d="M15 3l3 3-3 3"/><path d="M6 6h12"/>',
  space: '<path d="M12 2.5c3 2.5 4.5 6 4.5 10.5l-2 3h-5l-2-3C7.5 8.5 9 5 12 2.5z"/><circle cx="12" cy="10" r="1.8"/><path d="M9.5 16L7 20.5M14.5 16l2.5 4.5M12 17v4"/>',
  // Save / Load slots: stacked save slots
  saves: '<rect x="3" y="3" width="18" height="5"/><rect x="3" y="10" width="18" height="5"/><rect x="3" y="17" width="18" height="4"/><path d="M6 5.5h2M6 12.5h2"/>',
  log: '<path d="M6 3h12v18H6z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  cities: '<path d="M2 20h20"/><path d="M4 20v-7l3-2 3 2v7"/><path d="M10 20V8l4-3 4 3v12"/><path d="M14 20v-3"/>',
  military: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M8 11l4 3 4-3"/>',
  goal: '<path d="M5 21V4"/><path d="M5 4h12l-3 4 3 4H5"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  auto: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/><path d="M9 21h6"/>',
  explore: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  // Disclosure, list and dialog controls (replace Unicode ▸ ▾ ▲ ✓ ✕ → inside controls)
  chevron: '<path d="M9 5l7 7-7 7"/>',
  chevleft: '<path d="M15 5l-7 7 7 7"/>',
  chevdown: '<path d="M5 9l7 7 7-7"/>',
  chevup: '<path d="M5 15l7-7 7 7"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 4v15M6 13l6 6 6-6"/>',
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  crown: '<path d="M3 18h18M4 18L3 7l5 4 4-6 4 6 5-4-1 11"/>',
  scroll: '<path d="M6 4h11a3 3 0 013 3v1h-4M6 4a2.5 2.5 0 00-2.5 2.5V8H8V6.5A2.5 2.5 0 006 4z"/><path d="M8 8v10a2.5 2.5 0 002.5 2.5H18a2.5 2.5 0 002.5-2.5V17H11"/><path d="M11 10.5h6M11 13.5h6"/>',
  quill: '<path d="M20 4c-6 1-11 5-13 12l-2 4"/><path d="M20 4c0 6-4 10-10 11"/><path d="M9 11h5"/>',
  sword: '<path d="M14.5 3.5H20v5.5L9 20l-2.5.5L4 18l.5-2.5z"/><path d="M5 14l5 5M3 21l3-3"/>',
  speaker: '<path d="M4 9.5h4l5-4.5v14l-5-4.5H4z"/><path d="M16.5 9a4 4 0 010 6M19 6.5a7.5 7.5 0 010 11"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  queue: '<path d="M4 6h16M4 12h16M4 18h10"/><path d="M17 16l3 2-3 2"/>',
  chevright: '<path d="M9 5l7 7-7 7"/>',
  expand: '<path d="M14 4h6v6"/><path d="M10 20H4v-6"/><path d="M20 4l-7 7M4 20l7-7"/>',
  // GOV-LOCK-LABEL: a padlock (locked governments, advances still needed).
  lock: '<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  collapse: '<path d="M20 10h-6V4"/><path d="M4 14h6v6"/><path d="M14 10l7-7M10 14l-7 7"/>',
};

export function glyph(name: string, cls = 'glyph'): string {
  const d = PATHS[name] ?? PATHS.info!;
  return `<svg class="${cls}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
}
