import { compressToUTF16, decompressFromUTF16 } from './lz';
import { DF_PREFIX, deflate16, inflate16 } from './deflate16';
import { CIVS } from './types';

/**
 * Save storage (localStorage).
 *   epoch-ii-save            quick save (plain JSON; legacy key, HUD Save/Load buttons)
 *   epoch-ii-slot-1..3       manual slots
 *   epoch-ii-auto-0..2       rotating autosave ring, written every turn
 *   epoch-ii-named-<id>      named saves (any number; name in the index)
 *   epoch-ii-save-index      metadata for the Save/Load screen and title Continue
 *   epoch-ii-thumb-<key>     the save's minimap thumbnail (a small image data URL)
 *
 * Bodies other than the quick save are compressed. SAVE-STORAGE-FULL: new bodies are
 * `DF1:` (raw DEFLATE, 15 bits per char; deflate16.ts), about 40% of the chars of the old
 * `LZ1:` (LZ-String) bodies, which still load unchanged. Thumbnails used to sit inside the
 * index (~7K chars each, so 90 saves made a 659K-char index that was rewritten on every
 * save); they now live in their own keys and are written smaller.
 *
 * Old stores are upgraded by migrateSaveStorage(): see there for the no-data-loss rules.
 */
const SAVE_KEY = 'epoch-ii-save';
const INDEX_KEY = 'epoch-ii-save-index';
const LZ_PREFIX = 'LZ1:';
export const THUMB_PREFIX = 'epoch-ii-thumb-';
/** Verified new-format copy of a body while it is being migrated (see migrateSaveStorage). */
export const MIG_TMP_PREFIX = 'epoch-ii-migtmp-';
const PROBE_KEY = 'epoch-ii-probe';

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
  /** Stored characters of the body. */
  size: number;
  /** Player-given name (named saves and imports). */
  name?: string;
  /**
   * Minimap thumbnail as a small image data URL. Only older indexes carry it here (new
   * saves keep it under THUMB_PREFIX + key); use readThumb().
   */
  thumb?: string;
}

export type SaveMetaInput = Omit<SaveMeta, 'key' | 'kind' | 'size' | 'date'>;

export interface WriteResult {
  ok: boolean;
  error?: string;
  /** Autosave keys evicted to make room. */
  evicted?: string[];
  /** The write failed because browser storage is full. */
  full?: boolean;
}

export const STORAGE_FULL_MSG = 'Storage is full — delete a save slot to make room.';

/**
 * Supplies a minimap thumbnail for the save being written (set by the UI; the engine has
 * no DOM). Called only when the caller's meta has no `thumb` of its own, so imports keep
 * theirs. Returning undefined simply stores no thumbnail.
 */
let thumbProvider: (() => string | undefined) | null = null;
export function setSaveThumbProvider(fn: (() => string | undefined) | null): void {
  thumbProvider = fn;
}
/** Thumbnails above this many characters are not stored. */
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

function get(ls: Storage, key: string): string | null {
  try {
    return ls.getItem(key);
  } catch {
    return null;
  }
}

function remove(ls: Storage, key: string): void {
  try {
    ls.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** setItem → 'ok' | 'quota' | 'error'. */
function put(ls: Storage, key: string, value: string): 'ok' | 'quota' | 'error' {
  try {
    ls.setItem(key, value);
    return 'ok';
  } catch (e) {
    return isQuota(e) ? 'quota' : 'error';
  }
}

// ---- Storage accounting ----

/** Per-origin localStorage quota in cost units (see strCost). */
export const STORAGE_QUOTA = 5 * 1024 * 1024;

let wideDoubleCache: boolean | null = null;
/**
 * Measured with Playwright: Chromium (and Firefox) allow 5,242,880 UTF-16 code units per
 * origin whatever the chars; WebKit (Safari, every iOS browser) allows 5 MB where a string
 * with any char above U+00FF costs 2 bytes per char.
 */
function wideCostsDouble(): boolean {
  if (wideDoubleCache === null) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    wideDoubleCache = /AppleWebKit/.test(ua) && !/(Chrome|Chromium|Edg|Firefox)\//.test(ua);
  }
  return wideDoubleCache;
}

/** What a string costs against the quota (≈ bytes / 2 on Chromium, bytes on WebKit). */
export function strCost(s: string | null | undefined): number {
  if (!s) return 0;
  // eslint-disable-next-line no-control-regex
  return wideCostsDouble() && /[^\u0000-\u00ff]/.test(s) ? s.length * 2 : s.length;
}

/** Everything this origin keeps in localStorage, against the quota. */
export function storageUsage(): { used: number; quota: number } {
  const ls = storage();
  let used = 0;
  if (ls) {
    try {
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k === null) continue;
        used += strCost(k) + strCost(get(ls, k));
      }
    } catch {
      /* ignore */
    }
  }
  return { used, quota: Math.max(STORAGE_QUOTA, used) };
}

/** Storage one save takes: its body, thumbnail and index entry. */
export function saveCost(key: string, meta?: SaveMeta): number {
  const ls = storage();
  if (!ls) return 0;
  const thumb = get(ls, THUMB_PREFIX + key);
  return (
    strCost(key) +
    strCost(get(ls, key)) +
    (thumb !== null ? strCost(THUMB_PREFIX + key) + strCost(thumb) : 0) +
    (meta ? strCost(JSON.stringify(meta)) + key.length + 3 : 0)
  );
}

/**
 * Largest free space (cost units, up to `max`) found by writing a probe key. Only used on
 * the storage-full path, to decide whether evicting autosaves would make room at all.
 */
function probeFree(ls: Storage, max: number): number {
  let lo = 0;
  let hi = Math.max(0, Math.ceil(max));
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const r = put(ls, PROBE_KEY, 'a'.repeat(mid));
    remove(ls, PROBE_KEY);
    if (r === 'ok') lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// ---- Index ----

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

/** Write the index; false when it did not fit. */
function putIndex(ls: Storage, idx: Record<string, SaveMeta>): boolean {
  return put(ls, INDEX_KEY, JSON.stringify(idx)) === 'ok';
}

function writeIndex(idx: Record<string, SaveMeta>): void {
  const ls = storage();
  if (ls) putIndex(ls, idx);
}

// ---- Bodies ----

/** Encode a body (verified: it decodes back to the very same JSON text). */
function encodeBody(key: string, json: string): string {
  if (key === QUICK_SLOT) return json;
  const body = deflate16(json);
  if (inflate16(body) !== json) throw new Error('compression check failed');
  return body;
}

/** Body → JSON text (plain, LZ1: or DF1:); null when unreadable. */
function decodeBody(raw: string): string | null {
  if (raw.startsWith(DF_PREFIX)) return inflate16(raw);
  if (raw.startsWith(LZ_PREFIX)) return decompressFromUTF16(raw.slice(LZ_PREFIX.length));
  return raw;
}

/** Autosaves that may be evicted to make room for `target`, oldest first. */
function evictableAutos(ls: Storage, target: string): string[] {
  const idx = readIndex();
  const autos = AUTO_SLOTS.filter((k) => k !== target && get(ls, k) !== null);
  autos.sort((a, b) => (idx[a]?.date ?? 0) - (idx[b]?.date ?? 0));
  // An autosave never costs the player their newest autosave: if the new one cannot be
  // written, the last good one is still there.
  if (slotKind(target) === 'auto' && autos.length) autos.pop();
  return autos;
}

function evictAuto(ls: Storage, key: string): void {
  remove(ls, key);
  remove(ls, THUMB_PREFIX + key);
  remove(ls, MIG_TMP_PREFIX + key);
}

/** Room an index entry may need (a new entry or a longer name). */
const INDEX_MARGIN = 600;

/**
 * Store `payload` under `key`, making room when storage is full:
 *  1. finish migrating old-format saves (recompresses them in place; deletes nothing);
 *  2. evict this game's rotating autosaves, oldest first, but only when that is enough
 *     (named saves, the quick save and the slots are never touched).
 */
function putWithRoom(ls: Storage, key: string, payload: string, evicted: string[]): 'ok' | 'full' | 'error' {
  let r = put(ls, key, payload);
  if (r !== 'quota') return r === 'ok' ? 'ok' : 'error';
  if (migrationPending()) {
    migrateSaveStorage();
    r = put(ls, key, payload);
    if (r !== 'quota') return r === 'ok' ? 'ok' : 'error';
  }
  const victims = evictableAutos(ls, key);
  if (!victims.length) return 'full';
  const existing = get(ls, key);
  const need = strCost(payload) + INDEX_MARGIN - (existing === null ? -strCost(key) : strCost(existing));
  const free = probeFree(ls, need);
  const reclaim = victims.reduce((a, k) => a + saveCost(k), 0);
  if (free + reclaim < need) return 'full';
  for (const v of victims) {
    evictAuto(ls, v);
    evicted.push(v);
    r = put(ls, key, payload);
    if (r !== 'quota') return r === 'ok' ? 'ok' : 'error';
  }
  return 'full';
}

/**
 * Write a save to a slot. The quick slot stays plain JSON (legacy key); others are
 * compressed. All or nothing for the player: when the body is stored but its index entry
 * cannot be, a new save is rolled back (an overwritten one gets its old body back) and
 * the failure is reported, so no save is left out of the Save/Load list.
 */
export function writeSlot(key: string, data: unknown, meta?: SaveMetaInput): WriteResult {
  const ls = storage();
  if (!ls) return { ok: false, error: 'Storage unavailable.' };
  let payload: string;
  try {
    const json = JSON.stringify(data);
    if (typeof json !== 'string') throw new Error('nothing to save');
    payload = encodeBody(key, json);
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
  const before = get(ls, key);
  const hadEntry = !!readIndex()[key];
  const w = putWithRoom(ls, key, payload, evicted);
  if (w === 'error') return { ok: false, error: 'Save failed (storage error).', evicted };
  if (w === 'full') return { ok: false, full: true, error: STORAGE_FULL_MSG, evicted };
  // The thumbnail is best effort: a save never fails for its picture.
  const tk = THUMB_PREFIX + key;
  if (meta && thumb && thumb.length <= THUMB_MAX_CHARS) {
    if (put(ls, tk, thumb) !== 'ok') remove(ls, tk);
  } else remove(ls, tk);
  remove(ls, MIG_TMP_PREFIX + key);
  const idx = readIndex();
  for (const k of evicted) delete idx[k];
  if (meta) {
    const entry: SaveMeta = { ...meta, key, kind: slotKind(key), date: Date.now(), size: payload.length };
    delete entry.thumb;
    idx[key] = entry;
  } else delete idx[key];
  let indexed = putIndex(ls, idx);
  if (!indexed) {
    // Room for the index: the picture first, then another autosave (same rules as above).
    remove(ls, tk);
    indexed = putIndex(ls, idx);
    for (const v of indexed ? [] : evictableAutos(ls, key)) {
      evictAuto(ls, v);
      evicted.push(v);
      delete idx[v];
      if ((indexed = putIndex(ls, idx))) break;
    }
  }
  if (!indexed && meta) {
    // Roll back: a new save is removed again, an overwritten one gets its old body back.
    if (before === null) {
      remove(ls, key);
      return { ok: false, full: true, error: STORAGE_FULL_MSG, evicted };
    }
    if (put(ls, key, before) === 'ok') return { ok: false, full: true, error: STORAGE_FULL_MSG, evicted };
    // The old body no longer fits back, so the new one stays: listed with its old details
    // (or, with no entry at all, rebuilt by listSaves as a recovered save).
    if (!hadEntry) return { ok: true, evicted, error: 'Saved, but the save list could not be updated.' };
  }
  return { ok: true, evicted };
}

export function readSlot<T>(key: string): T | null {
  const ls = storage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(key);
    if (!raw) return null;
    const json = decodeBody(raw);
    if (!json) return null;
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

/** The save's thumbnail: its own key, else (older index) the index entry. */
export function readThumb(key: string, meta?: SaveMeta): string | undefined {
  const ls = storage();
  const t = ls ? get(ls, THUMB_PREFIX + key) : null;
  return t ?? meta?.thumb ?? undefined;
}

export function deleteSlot(key: string): void {
  const ls = storage();
  if (!ls) return;
  remove(ls, key);
  remove(ls, THUMB_PREFIX + key);
  remove(ls, MIG_TMP_PREFIX + key);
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

/**
 * Metadata for every slot that holds a save. A body without an index entry (an orphan:
 * the index write was lost) is parsed once and listed again: named ones as "Recovered
 * save", dated from their key.
 */
export function listSaves(): SaveMeta[] {
  const ls = storage();
  if (!ls) return [];
  const idx = readIndex();
  const out: SaveMeta[] = [];
  let dirty = false;
  for (const key of [...ALL_SLOTS, ...namedSlotKeys()]) {
    const raw = get(ls, key);
    if (raw === null) {
      if (idx[key]) {
        delete idx[key];
        dirty = true;
      }
      continue;
    }
    let meta = idx[key];
    if (!meta) {
      const data = readSlot<{
        turn?: number;
        year?: number;
        config?: { playerCivId?: number; mapSize?: string; leaderName?: string };
        civs?: { leaderName?: string }[];
      }>(key);
      if (!data) continue;
      const kind = slotKind(key);
      const civId = data.config?.playerCivId ?? 0;
      const stamp = kind === 'named' ? Number(key.slice(NAMED_PREFIX.length)) : NaN;
      meta = {
        key,
        kind,
        civId,
        civName: CIVS[civId]?.name ?? '',
        leader: data.civs?.[civId]?.leaderName?.trim() || data.config?.leaderName?.trim() || '',
        turn: data.turn ?? 0,
        year: data.year ?? 0,
        mapSize: data.config?.mapSize ?? '',
        date: Number.isFinite(stamp) && stamp > 1e12 && stamp < 1e14 ? stamp : 0,
        size: raw.length,
      };
      if (kind === 'named') meta.name = `Recovered save (turn ${meta.turn})`;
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

// ---- Migration of older stores ----

export interface MigrationReport {
  /** Bodies recompressed LZ1 → DF1 in this run. */
  bodies: number;
  /** Thumbnails moved out of the index in this run. */
  thumbs: number;
  /** Work left that did not fit (quota) and is retried later. */
  remaining: boolean;
  /** Bodies left alone because they do not decode (never touched). */
  unreadable: number;
}

let migrationClean = false;
const unreadableBodies = new Set<string>();

function bodyKeys(): string[] {
  return [...ALL_SLOTS, ...namedSlotKeys()];
}

function tempKeys(ls: Storage): string[] {
  const out: string[] = [];
  try {
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.startsWith(MIG_TMP_PREFIX)) out.push(k);
    }
  } catch {
    /* ignore */
  }
  return out;
}

function needsBody(ls: Storage, key: string): boolean {
  const raw = get(ls, key);
  return !!raw && raw.startsWith(LZ_PREFIX) && !unreadableBodies.has(`${key}:${raw.length}`);
}

/** Anything left to migrate (old bodies, thumbnails in the index, interrupted copies)? */
export function migrationPending(): boolean {
  if (migrationClean) return false;
  const ls = storage();
  if (!ls) return false;
  const pending =
    bodyKeys().some((k) => needsBody(ls, k)) ||
    tempKeys(ls).length > 0 ||
    Object.values(readIndex()).some((m) => typeof m?.thumb === 'string');
  if (!pending) migrationClean = true;
  return pending;
}

/**
 * One body LZ1 → DF1, never without a verified copy in storage:
 *  - decode the old body; leave it alone if it does not decode to valid JSON;
 *  - encode the new body and check, in memory, that it decodes to the identical JSON text;
 *  - write it to MIG_TMP_PREFIX + key and read it back (the old body is untouched);
 *  - only then replace the old body under its own key (setItem is atomic: on a quota error
 *    the old value stays), read it back, and drop the temporary copy.
 * With no room for the temporary copy the in-memory-verified body replaces the old one
 * directly (it is smaller, so it fits) and is read back; on any mismatch the old body is
 * written back. Every step is idempotent: a run cut short anywhere is finished by the next.
 */
function migrateBody(ls: Storage, key: string): 'done' | 'skip' | 'quota' | 'unreadable' {
  const tk = MIG_TMP_PREFIX + key;
  const old = get(ls, key);
  if (old === null || !old.startsWith(LZ_PREFIX)) {
    remove(ls, tk); // finished earlier (or the save was deleted): the copy is stale
    return 'skip';
  }
  const json = decompressFromUTF16(old.slice(LZ_PREFIX.length));
  let valid = !!json;
  try {
    if (valid) JSON.parse(json!);
  } catch {
    valid = false;
  }
  if (!valid) {
    unreadableBodies.add(`${key}:${old.length}`);
    return 'unreadable';
  }
  let next: string;
  try {
    next = encodeBody(key, json!);
  } catch {
    unreadableBodies.add(`${key}:${old.length}`);
    return 'unreadable';
  }
  let staged = get(ls, tk) === next;
  if (!staged) {
    const r = put(ls, tk, next);
    if (r === 'ok') staged = get(ls, tk) === next;
    if (!staged) remove(ls, tk);
  }
  // Someone (another tab) rewrote the save meanwhile: theirs wins; drop our copy.
  if (get(ls, key) !== old) {
    remove(ls, tk);
    return 'skip';
  }
  const r = put(ls, key, next);
  if (r !== 'ok') {
    remove(ls, tk);
    return r === 'quota' ? 'quota' : 'skip';
  }
  if (get(ls, key) !== next) {
    // Should never happen; keep whichever copy is intact.
    if (put(ls, key, staged ? next : old) !== 'ok') put(ls, key, old);
    return 'skip';
  }
  remove(ls, tk);
  return 'done';
}

/**
 * Upgrade an older save store, safely and resumably:
 *  1. bodies LZ1 → DF1 (migrateBody), which frees ~55% of their space;
 *  2. thumbnails out of the index into their own keys: each is written and read back
 *     before it is dropped from the index, and the index is written only after that;
 *  3. sizes in the index refreshed.
 * Nothing here deletes a save or a body key. A quota error stops that step with the old
 * data intact; the rest is retried by the next run (on the next start, or when a save hits
 * the quota). `maxBodies` limits the bodies per call (the background runs a few per tick).
 */
export function migrateSaveStorage(opts: { maxBodies?: number } = {}): MigrationReport {
  const rep: MigrationReport = { bodies: 0, thumbs: 0, remaining: false, unreadable: 0 };
  const ls = storage();
  if (!ls) return rep;
  // Copies left by a run that was cut short, whose save is gone or done: drop them.
  for (const tk of tempKeys(ls)) {
    const key = tk.slice(MIG_TMP_PREFIX.length);
    if (!needsBody(ls, key)) remove(ls, tk);
  }
  const max = opts.maxBodies ?? Infinity;
  const pending = bodyKeys().filter((k) => needsBody(ls, k));
  // Smallest first: each one done frees room for the temporary copy of the next.
  pending.sort((a, b) => (get(ls, a)?.length ?? 0) - (get(ls, b)?.length ?? 0));
  for (const key of pending) {
    if (rep.bodies >= max) {
      rep.remaining = true;
      break;
    }
    const r = migrateBody(ls, key);
    if (r === 'done') rep.bodies++;
    else if (r === 'quota') rep.remaining = true;
    else if (r === 'unreadable') rep.unreadable++;
  }
  const idx = readIndex();
  let changed = false;
  // Thumbnails move once every body is done (the bodies free the room they need).
  const moveThumbs = !rep.remaining;
  for (const [key, m] of Object.entries(idx)) {
    if (!m || typeof m !== 'object') continue;
    const raw = get(ls, key);
    if (raw !== null && m.size !== raw.length) {
      m.size = raw.length;
      changed = true;
    }
    if (typeof m.thumb !== 'string') continue;
    if (!moveThumbs) {
      rep.remaining = true;
      continue;
    }
    const tk = THUMB_PREFIX + key;
    const cur = get(ls, tk);
    if (raw !== null && cur === null && m.thumb) {
      if (put(ls, tk, m.thumb) !== 'ok' || get(ls, tk) !== m.thumb) {
        remove(ls, tk);
        rep.remaining = true;
        continue; // stays in the index for now
      }
      rep.thumbs++;
    }
    // In its own key now (or a newer one is there, or it belongs to no save): drop it.
    delete m.thumb;
    changed = true;
  }
  if (changed && !putIndex(ls, idx)) rep.remaining = true;
  if (!rep.remaining) migrationPending(); // marks the store clean when nothing is left
  return rep;
}

/**
 * Run the migration in the background, a couple of bodies per tick, so the title screen
 * stays responsive (an old body takes ~40 ms). Saving meanwhile is safe: each step reads
 * the body fresh, and a write that hits the quota finishes the migration first.
 */
export function scheduleSaveMigration(onDone?: (r: MigrationReport) => void): void {
  if (!migrationPending()) return;
  const total: MigrationReport = { bodies: 0, thumbs: 0, remaining: false, unreadable: 0 };
  const tick = () => {
    const r = migrateSaveStorage({ maxBodies: 2 });
    total.bodies += r.bodies;
    total.thumbs += r.thumbs;
    total.unreadable = r.unreadable;
    total.remaining = r.remaining;
    if (r.remaining && r.bodies > 0) setTimeout(tick, 30);
    else onDone?.(total);
  };
  setTimeout(tick, 200);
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

/** For e2e and support: inspect the store without a game running. */
export const saveStoreDebug = {
  readSlot,
  readIndex,
  listSaves,
  storageUsage,
  migrateSaveStorage,
  migrationPending,
  writeSlot,
  compressLegacy: (json: string) => LZ_PREFIX + compressToUTF16(json),
};
