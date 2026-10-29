/**
 * Count + noun with the right grammatical number: plural(1, 'turn') → "1 turn",
 * plural(3, 'turn') → "3 turns", plural(2, 'city', 'cities') → "2 cities".
 * Zero takes the plural ("0 specialists"), as in English.
 */
export function plural(n: number, one: string, many = defaultPlural(one)): string {
  return `${n} ${nounFor(n, one, many)}`;
}

/** ENGINEERSS (b226): a name already plural ("Engineers", "Alpine Troops") is its own plural. */
function defaultPlural(one: string): string {
  return isPluralName(one) ? one : `${one}s`;
}

/** Just the noun: nounFor(1, 'unit') → "unit", nounFor(4, 'unit') → "units". */
export function nounFor(n: number, one: string, many = defaultPlural(one)): string {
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

/**
 * UNIT-PLURAL-GRAMMAR: unit names that are grammatically plural ("Engineers", "Dragoons",
 * "Alpine Troops", "Paratroopers", "Fanatics"; a trailing veteran '*' or a leading adjective
 * does not matter), so "Your Engineers were destroyed", not "was".
 */
export function isPluralName(name: string): boolean {
  const n = String(name ?? '').replace(/\*+$/, '').trim();
  return /(Engineers|Dragoons|Troops|Paratroopers|Fanatics|Marines|Partisans)$/.test(n);
}

/** "was" / "were" for a unit name (see isPluralName). */
export function wasWere(name: string): 'was' | 'were' {
  return isPluralName(name) ? 'were' : 'was';
}

/** "has" / "have" for a unit name (see isPluralName). */
export function hasHave(name: string): 'has' | 'have' {
  return isPluralName(name) ? 'have' : 'has';
}

/** "is" / "are" for a unit name (see isPluralName). */
export function isAre(name: string): 'is' | 'are' {
  return isPluralName(name) ? 'are' : 'is';
}

/**
 * SILENT-DISBAND-ON-CAPTURE: a unit name's plural for counted groups, used with plural():
 * plural(2, 'Rifleman', unitPlural('Rifleman')) → "2 Riflemen". Names already plural
 * ("Alpine Troops", "Engineers") and mass nouns ("Armor", "Mech. Infantry", "Cavalry")
 * stay as they are.
 */
export function unitPlural(name: string): string {
  const n = String(name ?? '').trim();
  if (!n || isPluralName(n) || /(Armor|Infantry|Cavalry|Artillery|Corps|Freight)$/.test(n)) return n;
  if (/man$/.test(n)) return n.replace(/man$/, 'men');
  if (/(s|x|ch|sh)$/.test(n)) return `${n}es`;
  if (/[^aeiou]y$/.test(n)) return `${n.slice(0, -1)}ies`;
  return `${n}s`;
}

/**
 * UNIT-PLURALS (b223): a count of units by name, the one helper for it — unitCount(2,
 * 'Musketman') → "2 Musketmen", unitCount(0, 'Rifleman') → "no Riflemen",
 * unitCount(3, 'Engineers') → "3 Engineers", unitCount(1, 'Alpine Troops') → "1 Alpine Troops".
 */
export function unitCount(n: number, name: string): string {
  return `${n === 0 ? 'no' : n} ${Math.abs(n) === 1 ? name : unitPlural(name)}`;
}

/**
 * ONE-ENGINEERS (b226): "one Warrior", but "one of its Engineers" for a name that is already
 * plural ("one Engineers" read wrong).
 */
export function oneOf(name: string, whose = 'its'): string {
  return isPluralName(name) ? `one of ${whose} ${name}` : `one ${name}`;
}
