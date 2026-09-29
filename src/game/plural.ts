/**
 * Count + noun with the right grammatical number: plural(1, 'turn') → "1 turn",
 * plural(3, 'turn') → "3 turns", plural(2, 'city', 'cities') → "2 cities".
 * Zero takes the plural ("0 specialists"), as in English.
 */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${nounFor(n, one, many)}`;
}

/** Just the noun: nounFor(1, 'unit') → "unit", nounFor(4, 'unit') → "units". */
export function nounFor(n: number, one: string, many = `${one}s`): string {
  return Math.abs(n) === 1 ? one : many;
}
