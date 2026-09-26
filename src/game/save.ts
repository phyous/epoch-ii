import { compressToUTF16, decompressFromUTF16 } from './lz';

/**
 * Save storage (localStorage).
 *   epoch-ii-save          quick save (plain JSON; legacy key, HUD Save/Load buttons)
 *   epoch-ii-slot-1..3     manual slots (LZ-compressed)
 *   epoch-ii-auto-0..2     rotating autosave ring, written every turn (LZ-compressed)
 *   epoch-ii-named-<id>    named saves (any number; LZ-compressed; name in the index)
 *   epoch-ii-save-index    metadata for the Save/Load screen and title Continue
 */
const SAVE_KEY = 'epoch-ii-save';
const INDEX_KEY = 'epoch-ii-save-index';
const LZ_PREFIX = 'LZ1:';

export const QUICK_SLOT = SAVE_KEY;
export const MANUAL_SLOTS = ['epoch-ii-slot-1', 'epoch-ii-slot-2', 'epoch-ii-slot-3'] as const;
export const AUTO_SLOTS = ['epoch-ii-auto-0', 'epoch-ii-auto-1', 'epoch-ii-auto-2'] as const;
export const ALL_SLOTS: string[] = [QUICK_SLOT, ...MANUAL_SLOTS, ...AUTO_SLOTS];
export const NAMED_PREFIX = 'epoch-ii-named-';

export type SaveKind = 'quick' | 'manual' | 'auto' | 'named';

export interface SaveMeta {
  key: string;
  kind: SaveKind;
  civId: number;
  civName: string;
  leader: string;
  turn: number;
  year: number;
  mapSize: string;
  /** Epoch ms when written (0 = unknown legacy save). */
  date: number;
  /** Stored characters (for the UI's storage note). */
  size: number;
  /** Player-given name (named saves and imports). */
  name?: string;
  /** Minimap thumbnail as a small image data URL (Save/Load cards); absent on older saves. */
  thumb?: string;
}

export type SaveMetaInput = Omit<SaveMeta, 'key' | 'kind' | 'size' | 'date'>;

export interface WriteResult {
  ok: boolean;
  error?: string;
  /** Autosave keys evicted to make room. */
  evicted?: string[];
}

/**
 * Supplies a minimap thumbnail for the save being written (set by the UI; the engine has
 * no DOM). Called only when the caller's meta has no `thumb` of its own, so imports keep
 * theirs. Returning undefined simply stores no thumbnail.
 */
let thumbProvider: (() => string | undefined) | null = null;
export function setSaveThumbProvider(fn: (() => string | undefined) | null): void {
  thumbProvider = fn;
}
/** Thumbnails above this many characters are dropped rather than bloating the index. */
export const THUMB_MAX_CHARS = 12000;

export function slotKind(key: string): SaveKind {
  if (key === QUICK_SLOT) return 'quick';
  if (key.startsWith(NAMED_PREFIX)) return 'named';
  return key.startsWith('epoch-ii-auto-') ? 'auto' : 'manual';
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function isQuota(e: unknown): boolean {
  const err = e as { name?: string; code?: number } | null;
  return (
    !!err &&
    (err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22 ||
      err.code === 1014)
  );
}

export function readIndex(): Record<string, SaveMeta> {
  const ls = storage();
  if (!ls) return {};
  try {
    const raw = ls.getItem(INDEX_KEY);
    const idx = raw ? (JSON.parse(raw) as Record<string, SaveMeta>) : {};
    return idx && typeof idx === 'object' ? idx : {};
  } catch {
    return {};
  }
}

function writeIndex(idx: Record<string, SaveMeta>): void {
  const ls = storage();
  if (!ls) return;
  try {
    ls.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch {
    /* index is best-effort; slots still load */
  }
}

/** Oldest autosave (by index date) other than `except`, for eviction. */
function oldestAuto(except: string): string | null {
  const ls = storage();
  if (!ls) return null;
  const idx = readIndex();
  const autos = AUTO_SLOTS.filter((k) => k !== except && ls.getItem(k) !== null);
  if (!autos.length) return null;
  autos.sort((a, b) => (idx[a]?.date ?? 0) - (idx[b]?.date ?? 0));
  return autos[0]!;
}

/**
 * Write a save to a slot. The quick slot stays plain JSON (legacy key); others are
 * compressed. When localStorage is full, old autosaves are evicted and the write retried.
 */
export function writeSlot(key: string, data: unknown, meta?: SaveMetaInput): WriteResult {
  const ls = storage();
  if (!ls) return { ok: false, error: 'Storage unavailable.' };
  let payload: string;
  try {
    const json = JSON.stringify(data);
    payload = key === QUICK_SLOT ? json : LZ_PREFIX + compressToUTF16(json);
  } catch (e) {
    return { ok: false, error: `Could not encode save (${(e as Error)?.message ?? e}).` };
  }
  let thumb = meta?.thumb;
  if (meta && thumb === undefined && thumbProvider) {
    try {
      thumb = thumbProvider();
    } catch {
      thumb = undefined;
    }
  }
  const evicted: string[] = [];
  for (let attempt = 0; attempt < AUTO_SLOTS.length + 1; attempt++) {
    try {
      ls.setItem(key, payload);
      const idx = readIndex();
      for (const k of evicted) delete idx[k];
      if (meta) {
        const entry: SaveMeta = { ...meta, key, kind: slotKind(key), date: Date.now(), size: payload.length };
        if (thumb && thumb.length <= THUMB_MAX_CHARS) entry.thumb = thumb;
        else delete entry.thumb;
        idx[key] = entry;
      } else delete idx[key];
      writeIndex(idx);
      return { ok: true, evicted };
    } catch (e) {
      if (!isQuota(e)) return { ok: false, error: `Save failed (${(e as Error)?.message ?? e}).`, evicted };
      const victim = oldestAuto(key);
      if (!victim) return { ok: false, error: 'Storage is full — delete a save slot to make room.', evicted };
      ls.removeItem(victim);
      evicted.push(victim);
    }
  }
  return { ok: false, error: 'Storage is full.', evicted };
}

export function readSlot<T>(key: string): T | null {
  const ls = storage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(key);
    if (!raw) return null;
    const json = raw.startsWith(LZ_PREFIX) ? decompressFromUTF16(raw.slice(LZ_PREFIX.length)) : raw;
    if (!json) return null;
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export function deleteSlot(key: string): void {
  const ls = storage();
  if (!ls) return;
  try {
    ls.removeItem(key);
  } catch {
    /* ignore */
  }
  const idx = readIndex();
  if (idx[key]) {
    delete idx[key];
    writeIndex(idx);
  }
}

/** Keys of every named save currently in storage. */
export function namedSlotKeys(): string[] {
  const ls = storage();
  if (!ls) return [];
  const out: string[] = [];
  try {
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.startsWith(NAMED_PREFIX)) out.push(k);
    }
  } catch {
    /* ignore */
  }
  return out.sort();
}

/** A fresh key for a new named save. */
export function newNamedSlotKey(): string {
  const taken = new Set(namedSlotKeys());
  let n = Date.now();
  while (taken.has(`${NAMED_PREFIX}${n}`)) n++;
  return `${NAMED_PREFIX}${n}`;
}

/** Metadata for every slot that holds a save (saves without index entries get parsed once). */
export function listSaves(): SaveMeta[] {
  const ls = storage();
  if (!ls) return [];
  const idx = readIndex();
  const out: SaveMeta[] = [];
  let dirty = false;
  for (const key of [...ALL_SLOTS, ...namedSlotKeys()]) {
    let raw: string | null = null;
    try {
      raw = ls.getItem(key);
    } catch {
      raw = null;
    }
    if (raw === null) {
      if (idx[key]) {
        delete idx[key];
        dirty = true;
      }
      continue;
    }
    let meta = idx[key];
    if (!meta) {
      const data = readSlot<{ turn?: number; year?: number; config?: { playerCivId?: number; mapSize?: string } }>(key);
      if (!data) continue;
      meta = {
        key,
        kind: slotKind(key),
        civId: data.config?.playerCivId ?? 0,
        civName: '',
        leader: '',
        turn: data.turn ?? 0,
        year: data.year ?? 0,
        mapSize: data.config?.mapSize ?? '',
        date: 0,
        size: raw.length,
      };
      idx[key] = meta;
      dirty = true;
    }
    out.push(meta);
  }
  if (dirty) writeIndex(idx);
  return out;
}

/** Most recently written save (autosave, manual or quick) — title Continue. */
export function latestSave(): SaveMeta | null {
  const all = listSaves();
  if (!all.length) return null;
  return [...all].sort((a, b) => b.date - a.date || b.turn - a.turn)[0]!;
}

/** Next autosave ring slot: the one after the most recent autosave. */
export function nextAutoSlot(): string {
  const idx = readIndex();
  let newest = -1;
  let newestDate = -1;
  AUTO_SLOTS.forEach((k, i) => {
    const d = idx[k]?.date ?? -1;
    if (d > newestDate) {
      newestDate = d;
      newest = i;
    }
  });
  return AUTO_SLOTS[(newest + 1) % AUTO_SLOTS.length]!;
}

// ---- Quick-save API (HUD Save / Load buttons) ----

export function saveGame(data: unknown, meta?: SaveMetaInput): WriteResult {
  const r = writeSlot(SAVE_KEY, data, meta);
  if (!r.ok) console.warn('Save failed', r.error);
  return r;
}

export function loadGame<T>(key: string = SAVE_KEY): T | null {
  return readSlot<T>(key);
}

/** Any save present (quick, manual or autosave). */
export function hasSave(): boolean {
  const ls = storage();
  if (!ls) return false;
  try {
    return ALL_SLOTS.some((k) => ls.getItem(k) !== null) || namedSlotKeys().length > 0;
  } catch {
    return false;
  }
}

export function clearSave(): void {
  deleteSlot(SAVE_KEY);
}
