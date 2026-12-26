// SPDX-License-Identifier: GPL-3.0-or-later

const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

/** Orders names for people. Composed and decomposed umlauts are equal. */
export function compareText(a: string, b: string): number {
  return collator.compare(a.normalize('NFC'), b.normalize('NFC'));
}

/** Lower case without accents: "Kühtai" becomes "kuhtai", and "ß" becomes "ss". */
function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ß', 'ss');
}

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue' };

/** The other spelling of the umlauts: "Kühtai" becomes "kuehtai". */
function spellOut(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[äöü]/gu, (letter) => UMLAUTS[letter] ?? letter);
}

const BETWEEN_WORDS = /[^\p{L}\p{N}]+/u;

/** Words that say "sledding" or "hut" and not which place it is. */
const GENERIC_WORDS = new Set(
  (
    'rodelbahn naturrodelbahn winterrodelbahn familienrodelbahn rodelweg rodelhang rodelhugel ' +
    'rodelstrecke schlittenbahn schlittenberg schlittenhugel rodeln pista slittino slittinovia ' +
    'per sledding toboggan run alm alpe hutte malga rifugio von der die das zur zum und del della ' +
    'obere untere'
  ).split(' '),
);
/** A shared beginning of this length counts: "Allriss" and "Allrissalm". */
const MIN_COMMON_START = 5;

/**
 * Words of a name that identify the place, without accents and in lower case.
 * Text in brackets is left out: it names the village or valley, which neighbours share.
 */
export function nameTokens(name: string): string[] {
  const words = fold(name.replace(/\([^)]*\)/gu, ' ')).split(BETWEEN_WORDS);
  return words.filter((word) => word.length > 2 && !GENERIC_WORDS.has(word));
}

function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= MIN_COMMON_START && long.startsWith(short);
}

/** True when both names share a word that identifies the place. */
export function similarNames(a: string, b: string): boolean {
  const tokensB = nameTokens(b);
  return nameTokens(a).some((token) => tokensB.some((other) => sameWord(token, other)));
}

/** From this length on a searched word also counts inside a word: "berg" finds "Wallbergbahn". */
const MIN_INSIDE = 3;

/** The words that somebody searches. A text without a letter or a digit has none. */
export function searchWords(query: string): string[] {
  return fold(query).split(BETWEEN_WORDS).filter(Boolean);
}

/** True when every searched word is in one of the texts. Without a word every text matches. */
export function matchesSearch(words: string[], ...texts: string[]): boolean {
  const text = texts.join(' ');
  const known = searchWords(`${text} ${spellOut(text)}`);
  return words.every((word) => {
    const inside = [...word].length >= MIN_INSIDE;
    return known.some((other) => (inside ? other.includes(word) : other.startsWith(word)));
  });
}
