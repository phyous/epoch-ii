import { deflateSync, inflateSync, strToU8, strFromU8, Deflate, Inflate, DecodeUTF8 } from 'fflate';

/**
 * SAVE-STORAGE-FULL: save bodies as raw DEFLATE packed 15 bits per UTF-16 char.
 *
 * localStorage quotas count UTF-16 code units (Chrome: 5,242,880 chars whatever the char;
 * WebKit: 5 MB where any char above U+00FF costs 2 bytes). Packing 15 bits per char, offset
 * by 32 (the LZ-String "UTF16" alphabet: U+0020..U+801F, so no NUL and no surrogates), uses
 * both models as well as any text encoding can. DEFLATE stores a late-game save in ~40% of
 * the chars the old LZ-String body needed (measured: a T300 Classic Normal save 47,303 → 20,598 chars).
 *
 * Format: `DF1:<byte length, base 36>:<packed bytes>`.
 */
export const DF_PREFIX = 'DF1:';

export function packBytes(b: Uint8Array): string {
  const out: string[] = [];
  let buf: number[] = [];
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < b.length; i++) {
    acc = (acc << 8) | b[i]!;
    bits += 8;
    if (bits >= 15) {
      bits -= 15;
      buf.push(((acc >>> bits) & 0x7fff) + 32);
      acc &= (1 << bits) - 1;
      if (buf.length >= 8192) {
        out.push(String.fromCharCode(...buf));
        buf = [];
      }
    }
  }
  if (bits > 0) buf.push(((acc << (15 - bits)) & 0x7fff) + 32);
  if (buf.length) out.push(String.fromCharCode(...buf));
  return out.join('');
}

export function unpackBytes(s: string, n: number, from = 0): Uint8Array | null {
  const out = new Uint8Array(n);
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = from; i < s.length && o < n; i++) {
    const v = s.charCodeAt(i) - 32;
    if (v < 0 || v > 0x7fff) return null;
    acc = ((acc << 15) | v) >>> 0;
    bits += 15;
    while (bits >= 8 && o < n) {
      bits -= 8;
      out[o++] = (acc >>> bits) & 0xff;
    }
    acc &= (1 << bits) - 1;
  }
  return o === n ? out : null;
}

/** JSON text → `DF1:` body. */
export function deflate16(text: string): string {
  const bytes = deflateSync(strToU8(text), { level: 9 });
  return `${DF_PREFIX}${bytes.length.toString(36)}:${packBytes(bytes)}`;
}

/** `DF1:` body → JSON text (null when it is not a readable DF1 body). */
export function inflate16(raw: string): string | null {
  if (!raw.startsWith(DF_PREFIX)) return null;
  const colon = raw.indexOf(':', DF_PREFIX.length);
  if (colon < 0) return null;
  const n = parseInt(raw.slice(DF_PREFIX.length, colon), 36);
  if (!Number.isFinite(n) || n <= 0) return null;
  const bytes = unpackBytes(raw, n, colon + 1);
  if (!bytes) return null;
  try {
    return strFromU8(inflateSync(bytes));
  } catch {
    return null;
  }
}

/** Input bytes compressed per step of deflate16Steps (~1–3 ms each). */
const DEFLATE_STEP = 16 * 1024;
/** Compressed bytes inflated per step of inflate16Steps (~25–50K chars of JSON). */
const INFLATE_STEP = 2 * 1024;

function concat(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0]!;
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * SAVE-STORAGE follow-ups (MIGRATION-JANK): deflate16 as a generator that yields between
 * 16K-byte blocks (fflate's streaming Deflate, same level), for the background migration. The
 * body differs from deflate16's only in its block boundaries; it is the same `DF1:` format
 * and inflate16 reads it (the migration checks that before it stores anything).
 */
export function* deflate16Steps(text: string): Generator<undefined, string, unknown> {
  const bytes = strToU8(text);
  yield undefined;
  const parts: Uint8Array[] = [];
  const d = new Deflate({ level: 9 }, (chunk) => {
    parts.push(chunk);
  });
  if (!bytes.length) d.push(bytes, true);
  for (let i = 0; i < bytes.length; i += DEFLATE_STEP) {
    d.push(bytes.subarray(i, i + DEFLATE_STEP), i + DEFLATE_STEP >= bytes.length);
    yield undefined;
  }
  const out = concat(parts);
  return `${DF_PREFIX}${out.length.toString(36)}:${packBytes(out)}`;
}

/** inflate16 as a generator that yields between 2K-byte blocks (null when unreadable). */
export function* inflate16Steps(raw: string): Generator<undefined, string | null, unknown> {
  if (!raw.startsWith(DF_PREFIX)) return null;
  const colon = raw.indexOf(':', DF_PREFIX.length);
  if (colon < 0) return null;
  const n = parseInt(raw.slice(DF_PREFIX.length, colon), 36);
  if (!Number.isFinite(n) || n <= 0) return null;
  const bytes = unpackBytes(raw, n, colon + 1);
  if (!bytes) return null;
  const text: string[] = [];
  let ended = false;
  const dec = new DecodeUTF8((s, final) => {
    text.push(s);
    if (final) ended = true;
  });
  const inf = new Inflate((chunk, final) => dec.push(chunk, final));
  try {
    for (let i = 0; i < bytes.length; i += INFLATE_STEP) {
      inf.push(bytes.subarray(i, i + INFLATE_STEP), i + INFLATE_STEP >= bytes.length);
      yield undefined;
    }
  } catch {
    return null;
  }
  return ended ? text.join('') : null;
}
