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

/**
 * Indefinite article + word (ARTICLE-A-AN-VOWEL-ADJ): aOrAn('English') → "an English",
 * aOrAn('Warrior') → "a Warrior", aOrAn('Archer', true) → "An Archer". Goes by sound for
 * the usual exceptions ("a unit", "a Eurasian", "a one-way", "an hour").
 */
export function aOrAn(word: string, capital = false): string {
  const w = String(word ?? '').trim();
  const art = articleFor(w);
  return `${capital ? art[0]!.toUpperCase() + art.slice(1) : art} ${w}`.trimEnd();
}

/** Just the article: "a" or "an" for the word that follows. */
export function articleFor(word: string): 'a' | 'an' {
  const w = String(word ?? '').trim().toLowerCase();
  if (!w) return 'a';
  if (/^(hour|honou?r|honest|heir)/.test(w)) return 'an';
  if (/^(uni|use|usu|uti|eu|ewe|one\b|once)/.test(w)) return 'a';
  return /^[aeiou]/.test(w) ? 'an' : 'a';
}
