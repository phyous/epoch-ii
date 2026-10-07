/**
 * Compact LZ string codec for localStorage saves (LZ-String "UTF16" scheme:
 * 15 payload bits per UTF-16 char, offset by 32 so no surrogates / NULs).
 * Map JSON is highly repetitive, so saves shrink ~10–20×.
 */

export function compressToUTF16(input: string): string {
  if (input == null) return '';
  return compress(input, 15, (a) => String.fromCharCode(a + 32)) + ' ';
}

export function decompressFromUTF16(compressed: string): string | null {
  return drain(decompressFromUTF16Steps(compressed));
}

/**
 * SAVE-STORAGE follow-ups (MIGRATION-JANK): the same decoder as a generator that yields every
 * few thousand codes, so the background save migration can spread one old body (~45 ms in one
 * go) over idle slices of a few ms each. decompressFromUTF16 runs it to the end in one call:
 * there is a single decoder, so both paths always produce the same text.
 */
export function* decompressFromUTF16Steps(compressed: string): Generator<undefined, string | null, unknown> {
  if (compressed == null) return '';
  if (compressed === '') return null;
  return yield* decompress(compressed.length, 16384, (i) => compressed.charCodeAt(i) - 32);
}

/** Run a step generator to its end. */
export function drain<T>(g: Generator<unknown, T, unknown>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** Codes decoded between two yields of the stepwise decoder (~1–3 ms of work). */
const DECODE_STEP = 1024;

function compress(uncompressed: string, bitsPerChar: number, getCharFromInt: (n: number) => string): string {
  const dictionary = new Map<string, number>();
  const toCreate = new Set<string>();
  let w = '';
  let enlargeIn = 2;
  let dictSize = 3;
  let numBits = 2;
  const data: string[] = [];
  let dataVal = 0;
  let dataPos = 0;

  const writeBits = (value: number, bits: number) => {
    for (let i = 0; i < bits; i++) {
      dataVal = (dataVal << 1) | (value & 1);
      if (dataPos === bitsPerChar - 1) {
        dataPos = 0;
        data.push(getCharFromInt(dataVal));
        dataVal = 0;
      } else {
        dataPos++;
      }
      value >>= 1;
    }
  };
  const emit = (token: string) => {
    if (toCreate.has(token)) {
      const code = token.charCodeAt(0);
      if (code < 256) {
        writeBits(0, numBits);
        writeBits(code, 8);
      } else {
        writeBits(1, numBits);
        writeBits(code, 16);
      }
      enlargeIn--;
      if (enlargeIn === 0) {
        enlargeIn = Math.pow(2, numBits);
        numBits++;
      }
      toCreate.delete(token);
    } else {
      writeBits(dictionary.get(token)!, numBits);
    }
    enlargeIn--;
    if (enlargeIn === 0) {
      enlargeIn = Math.pow(2, numBits);
      numBits++;
    }
  };

  for (let ii = 0; ii < uncompressed.length; ii++) {
    const c = uncompressed.charAt(ii);
    if (!dictionary.has(c)) {
      dictionary.set(c, dictSize++);
      toCreate.add(c);
    }
    const wc = w + c;
    if (dictionary.has(wc)) {
      w = wc;
    } else {
      emit(w);
      dictionary.set(wc, dictSize++);
      w = c;
    }
  }
  if (w !== '') emit(w);
  // End of stream marker
  writeBits(2, numBits);
  // Flush the last char
  for (;;) {
    dataVal = dataVal << 1;
    if (dataPos === bitsPerChar - 1) {
      data.push(getCharFromInt(dataVal));
      break;
    }
    dataPos++;
  }
  return data.join('');
}

function* decompress(length: number, resetValue: number, getNextValue: (i: number) => number): Generator<undefined, string | null, unknown> {
  const dictionary: string[] = [];
  let enlargeIn = 4;
  let dictSize = 4;
  let numBits = 3;
  let entry = '';
  const result: string[] = [];
  const data = { val: getNextValue(0), position: resetValue, index: 1 };

  const readBits = (n: number): number => {
    let bits = 0;
    let power = 1;
    const max = Math.pow(2, n);
    while (power !== max) {
      const resb = data.val & data.position;
      data.position >>= 1;
      if (data.position === 0) {
        data.position = resetValue;
        data.val = getNextValue(data.index++);
      }
      bits |= (resb > 0 ? 1 : 0) * power;
      power <<= 1;
    }
    return bits;
  };

  for (let i = 0; i < 3; i++) dictionary[i] = String(i);
  let c: string;
  switch (readBits(2)) {
    case 0:
      c = String.fromCharCode(readBits(8));
      break;
    case 1:
      c = String.fromCharCode(readBits(16));
      break;
    case 2:
      return '';
    default:
      return null;
  }
  dictionary[3] = c;
  let w = c;
  result.push(c);
  let step = 0;
  for (;;) {
    if (++step === DECODE_STEP) {
      step = 0;
      yield undefined;
    }
    if (data.index > length) return '';
    let cc = readBits(numBits);
    switch (cc) {
      case 0:
        dictionary[dictSize++] = String.fromCharCode(readBits(8));
        cc = dictSize - 1;
        enlargeIn--;
        break;
      case 1:
        dictionary[dictSize++] = String.fromCharCode(readBits(16));
        cc = dictSize - 1;
        enlargeIn--;
        break;
      case 2:
        return result.join('');
    }
    if (enlargeIn === 0) {
      enlargeIn = Math.pow(2, numBits);
      numBits++;
    }
    if (dictionary[cc]) {
      entry = dictionary[cc]!;
    } else if (cc === dictSize) {
      entry = w + w.charAt(0);
    } else {
      return null;
    }
    result.push(entry);
    dictionary[dictSize++] = w + entry.charAt(0);
    enlargeIn--;
    w = entry;
    if (enlargeIn === 0) {
      enlargeIn = Math.pow(2, numBits);
      numBits++;
    }
  }
}
