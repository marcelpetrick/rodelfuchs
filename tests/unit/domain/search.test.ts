// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { matchesSearch, searchWords } from '../../../src/domain/text';

const finds = (query: string, ...texts: string[]): boolean =>
  matchesSearch(searchWords(query), ...texts);

describe('search', () => {
  it.each([
    ['wall', 'Wallberg (Rottach-Egern)'],
    ['kuhtai', 'Kühtai'],
    ['Ku\u0308htai', 'Kühtai'],
    ['KÜHTAI', 'Ku\u0308htai'],
    // Many people write ä, ö and ü as two letters.
    ['Kuehtai', 'Kühtai'],
    ['kuehtai', 'Ku\u0308htai'],
    ['OETZTAL', 'Ötztal'],
    ['ae', 'Älpele'],
    ['neue', 'Neue Alm'],
    ['grosse', 'Große Alm'],
    ['große', 'Grosse Alm'],
    ['GROẞE', 'Große Alm'],
    // From three letters on also inside a word.
    ['berg', 'Wallbergbahn'],
    ['kirch', 'Garmisch-Partenkirchen'],
    ['garmisch-part', 'Garmisch-Partenkirchen'],
    // The village stands in brackets, and general words count too.
    ['egern', 'Wallberg (Rottach-Egern)'],
    ['rodelbahn', 'Rodelbahn Maurach (Achensee)'],
    ['в', 'Валльберг'],
    ['ЛЬБ', 'Валльберг'],
    ['wall 🛷', 'Wallberg'],
    ['  wall   ', 'Wallberg'],
  ])('%s finds %s', (query, name) => {
    expect(finds(query, name)).toBe(true);
  });

  it.each([
    ['al', 'Wallberg'],
    ['nue', 'Neue Alm'],
    ['🇩🇪 all berge', 'Wallberg'],
    ['Валльберг', 'Wallberg'],
    ['wall xyz', 'Wallberg'],
  ])('%s does not find %s', (query, name) => {
    expect(finds(query, name)).toBe(false);
  });

  it('needs every word, in the name or in the region', () => {
    expect(finds('tegernsee wall', 'Wallberg (Rottach-Egern)', 'Tegernsee')).toBe(true);
    expect(finds('tegernsee wall', 'Wallberg (Rottach-Egern)', 'Allgäu')).toBe(false);
  });

  it('has no words without a letter or a digit', () => {
    for (const query of ['', '   ', '🛷', '–', '👨‍👩‍👧']) expect(searchWords(query)).toEqual([]);
    expect(searchWords('A8, Süd')).toEqual(['a8', 'sud']);
  });
});
