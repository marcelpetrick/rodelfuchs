// SPDX-License-Identifier: GPL-3.0-or-later

const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

/** Orders names for people. Composed and decomposed umlauts are equal. */
export function compareText(a: string, b: string): number {
  return collator.compare(a.normalize('NFC'), b.normalize('NFC'));
}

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
  const plain = name
    .replace(/\([^)]*\)/gu, ' ')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('ß', 'ss');
  const words = plain.split(/[^\p{L}\p{N}]+/u);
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
