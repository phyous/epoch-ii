// "Engraved" UI glyphs: 24 grid, 2.25 stroke, round caps and joins, currentColor.
// Chrome actions only (menu, close, zoom, nav, unit orders). Game nouns use the pixel icons.
const G = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  tech: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.8 1.8 0 006 21h12a1.8 1.8 0 001.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
  diplo: '<path d="M2.5 11.5l4-4.5 4 2 3-1.5 4 1 4 3.5"/><path d="M6.5 7l-3 8.5 3 1.5M17.5 7.5l3 8.5-3 1"/><path d="M8 14l2.5 2.5M10.5 12.5l3 3M13 11.5l2.5 2.5"/>',
  gov: '<path d="M3 20h18M4 17h16M5 9h14M12 3l8 4.5H4z"/><path d="M7 9v8M12 9v8M17 9v8"/>',
  advisors: '<circle cx="8.5" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M3 19c.5-3.5 2.8-5.5 5.5-5.5S13.5 15.5 14 19M14.5 14.2c.6-.3 1.3-.5 2-.5 2.3 0 4 1.8 4.5 5"/>',
  pedia: '<path d="M4 5.5C6.5 4 9.5 4 12 5.5v14c-2.5-1.5-5.5-1.5-8 0z"/><path d="M20 5.5C17.5 4 14.5 4 12 5.5v14c2.5-1.5 5.5-1.5 8 0z"/>',
  space: '<path d="M12 2.5c3 2.5 4.5 6 4.5 10.5l-2 3h-5l-2-3C7.5 8.5 9 5 12 2.5z"/><circle cx="12" cy="10" r="1.8"/><path d="M9.5 16L7 20.5M14.5 16l2.5 4.5M12 17v4"/>',
  fortify: '<path d="M12 3l7.5 3v6c0 4.6-3.2 7.7-7.5 9-4.3-1.3-7.5-4.4-7.5-9V6z"/><path d="M12 8v8M8.5 12h7"/>',
  sentry: '<path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
  goto: '<circle cx="6" cy="18" r="2"/><path d="M8 17c4-1 2.5-6 6-8"/><path d="M14 3.5V12M14 3.5l6 2.3-6 2.4"/>',
  explore: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  pillage: '<path d="M4 20l7-7M9 6l9 9M14 4l6 6-3 1-4-4z"/><path d="M4 14l2 2"/>',
  disband: '<path d="M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13"/>',
  next: '<path d="M4 12h14M13 6l6 6-6 6"/>',
  endturn: '<path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9"/>',
  zoomin: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5M7.5 10.5h6M10.5 7.5v6"/>',
  zoomout: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5M7.5 10.5h6"/>',
  center: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  map: '<path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  chevdown: '<path d="M5 9l7 7 7-7"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  crown: '<path d="M3 18h18M4 18L3 7l5 4 4-6 4 6 5-4-1 11"/>',
  scroll: '<path d="M6 4h11a3 3 0 013 3v1h-4M6 4a2.5 2.5 0 00-2.5 2.5V8H8V6.5A2.5 2.5 0 006 4z"/><path d="M8 8v10a2.5 2.5 0 002.5 2.5H18a2.5 2.5 0 002.5-2.5V17H11"/><path d="M11 10.5h6M11 13.5h6"/>',
  sword: '<path d="M14.5 3.5H20v5.5L9 20l-2.5.5L4 18l.5-2.5z"/><path d="M5 14l5 5M3 21l3-3"/>',
  skip: '<path d="M5 5l8 7-8 7zM14 5l6 7-6 7"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  city: '<path d="M3 20h18M5 20v-9l4-3 4 3v9M13 20v-7h6v7M9 20v-4"/>',
  build: '<path d="M14 6l4 4M4 20l9-9M12 4l3-1 6 6-1 3-3 1-6-6z"/>',
  speaker: '<path d="M4 9.5h4l5-4.5v14l-5-4.5H4z"/><path d="M16.5 9a4 4 0 010 6M19 6.5a7.5 7.5 0 010 11"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
};
window.glyph = (n, cls = 'g') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${G[n] || ''}</svg>`;
document.addEventListener('DOMContentLoaded', () => {
  for (const el of document.querySelectorAll('[data-g]')) el.insertAdjacentHTML('afterbegin', window.glyph(el.dataset.g));
});
