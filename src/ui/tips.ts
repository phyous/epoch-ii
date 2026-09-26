/**
 * First-game coach marks: 7 short contextual tips that point at the control they
 * explain, never block taps (the bubble ignores pointer events except its ✕),
 * show once each, and can be switched off / re-enabled in Options.
 */

export type TipId = 'found' | 'move' | 'research' | 'city' | 'endturn' | 'explore' | 'huts';

export interface TipDef {
  id: TipId;
  /** Text on touch devices. */
  touch: string;
  /** Text with a mouse / keyboard. */
  desk: string;
}

export const TIPS: TipDef[] = [
  { id: 'found', touch: 'Found your capital here: tap Found City.', desk: 'Found your capital here: click Found City (or press B).' },
  { id: 'research', touch: 'Choose what to research: tap the flask in the top bar.', desk: 'Choose what to research: click the flask in the top bar.' },
  { id: 'move', touch: 'Tap a tile next to your unit to step there. Tap a distant tile to preview a route, then tap again to go.', desk: 'Click next to your unit to step there. Right-click a distant tile to send it (Goto).' },
  { id: 'explore', touch: 'Short on time? Explore sends a scout off on its own (under More).', desk: 'Explore (X) sends a scout off on its own to reveal the map.' },
  { id: 'huts', touch: 'Tribal villages hold gold, advances or allies. Walk a unit in to visit one.', desk: 'Tribal villages hold gold, advances or allies. Walk a unit in to visit one.' },
  { id: 'city', touch: 'Tap your city to see who is inside, or open its sheet to change production and buy.', desk: 'Click your city to see who is inside; double-click opens the city sheet.' },
  { id: 'endturn', touch: 'Everyone has orders. Tap End Turn to let the world move.', desk: 'Everyone has orders. Press End Turn (Enter) to let the world move.' },
];

/**
 * Loading-screen tips (DIRECTION §10 "Loading"): one short line of historical flavour
 * with a grain of strategy, shown in the serif while the sprites load.
 */
export const LOADING_TIPS: string[] = [
  'Wonders completed early echo through the ages.',
  'Rivers carry trade: a city on the water grows rich.',
  'A walled city shrugs off a siege that would break an open town.',
  'A caravan that reaches a distant city opens a trade route that pays for generations.',
  'Every great library began with a single scroll. Writing leads to Libraries.',
  'A temple costs less than a riot.',
  'Rome was not built in a day, but its roads were laid first.',
  'An embassy tells you more than a spy: treasury, advances and the mood of the court.',
  'Veterans fight half again as hard. Barracks remember every battle.',
  'The sea is a road. Map Making puts settlers aboard for new shores.',
  'Under Despotism the land gives grudgingly. A better government feeds more mouths.',
  'Celebrating cities in a Republic grow of their own accord.',
  'Hills make the stoutest city sites: they see farther and hold longer.',
];

const KEY = 'epoch-ii-tips';

interface TipState {
  off?: boolean;
  seen?: TipId[];
}

function read(): TipState {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as TipState;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function write(s: TipState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage blocked */
  }
}

export function tipsEnabled(): boolean {
  return !read().off;
}

/** Turning tips on replays them from the start. */
export function setTipsEnabled(on: boolean): void {
  write(on ? { off: false, seen: [] } : { ...read(), off: true });
}

export function tipSeen(id: TipId): boolean {
  return (read().seen ?? []).includes(id);
}

export function markTipSeen(id: TipId): void {
  const s = read();
  const seen = new Set(s.seen ?? []);
  seen.add(id);
  write({ ...s, seen: [...seen] });
}
