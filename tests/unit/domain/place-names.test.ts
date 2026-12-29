// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { Country } from '../../../src/contract/types';
import { loadRegistry } from '../../../src/domain';
import { NAMES, otherNameFor } from '../../../src/domain/place-names';
import { searchWords } from '../../../src/domain/text';

const found = (query: string, country: Country, ...texts: string[]): string | null => {
  const match = otherNameFor(searchWords(query), country, ...texts);
  return match && `${match.name} = ${match.other}`;
};

describe('REQ-092: other official names of a place', () => {
  it.each([
    ['Vipiteno', 'Rosskopf (Sterzing)', 'Sterzing = Vipiteno'],
    ['vipi', 'Rosskopf (Sterzing)', 'Sterzing = Vipiteno'],
    ['rosskopf vipiteno', 'Rosskopf (Sterzing)', 'Sterzing = Vipiteno'],
    ['Bolzano', 'Bozen', 'Bozen = Bolzano'],
    ['Alto Adige', 'Südtirol', 'Südtirol = Alto Adige'],
    ['south tyrol', 'Su\u0308dtirol', 'Südtirol = South Tyrol'],
    // A tourist association of the live runs.
    ['alto adige', 'Südtirols Süden', 'Südtirol = Alto Adige'],
    ['MERANO', 'Meran', 'Meran = Merano'],
    ['Bressanone', 'Brixen und Umgebung', 'Brixen = Bressanone'],
    ['brunico', 'Bruneck Kronplatz', 'Bruneck = Brunico'],
    ['plan de corones', 'Bruneck Kronplatz', 'Kronplatz = Plan de Corones'],
    ['val di fleres', 'Ladurns (Pflerschtal)', 'Pflerschtal = Val di Fleres'],
    ["val d'ega", 'Eggental', 'Eggental = Val d’Ega'],
    // A valley is found in its villages too.
    ['val gardena', 'St. Christina', 'Gröden = Val Gardena'],
    ['val gardena', 'Gro\u0308den', 'Gröden = Val Gardena'],
    ['Gherdeina', 'Wolkenstein', 'Gröden = Gherdëina'],
    ['Ortisei', 'St. Ulrich', 'St. Ulrich = Ortisei'],
    ['alta badia', 'Corvara', 'Hochabtei = Alta Badia'],
  ])('%s finds a run in "%s"', (query, region, expected) => {
    expect(found(query, 'IT', 'Rodelbahn', region)).toBe(expected);
  });

  it.each(['Monaco', 'monaco di b', 'monaco di baviera'])('%s finds Munich', (query) => {
    expect(found(query, 'DE', 'Westpark (München)', 'München')).toBe('München = Monaco di Baviera');
  });

  it.each(['Munich', 'Múnich', 'Mu\u0301nich'])('%s finds Munich', (query) => {
    expect(found(query, 'DE', 'Westpark', 'Mu\u0308nchen')).toBe('München = Munich');
  });

  it('is silent when the visible words already answer the search', () => {
    expect(found('sterzing', 'IT', 'Rosskopf (Sterzing)')).toBeNull();
    expect(found('meran', 'IT', 'Meran')).toBeNull();
    expect(found('', 'IT', 'Meran')).toBeNull();
  });

  it('needs every word, the start of a word, and three letters', () => {
    expect(found('vipiteno xyz', 'IT', 'Rosskopf (Sterzing)')).toBeNull();
    expect(found('piteno', 'IT', 'Rosskopf (Sterzing)')).toBeNull();
    expect(found('vi', 'IT', 'Rosskopf (Sterzing)')).toBeNull();
    expect(found('🛷 di', 'DE', 'München')).toBeNull();
  });

  it('keeps apart places with the same word', () => {
    // These lie in Tyrol and in Bavaria.
    expect(found('bressanone', 'AT', 'Brixen im Thale')).toBeNull();
    expect(found('fie', 'AT', 'Völs - Burgruine Vellenberg')).toBeNull();
    expect(found('brennero', 'AT', 'Steinach am Brenner')).toBeNull();
    expect(found('vipiteno', 'DE', 'Sterzing')).toBeNull();
    // Part of a longer word is another name.
    expect(found('merano', 'IT', 'Meransen')).toBeNull();
    expect(found('tirolo', 'IT', 'Südtirol')).toBeNull();
  });

  it('reaches the checked places', () => {
    const hits = (query: string): string[] =>
      loadRegistry()
        .filter(({ country, name, region }) => found(query, country, name, region))
        .map(({ id }) => id);
    expect(hits('Vipiteno')).toEqual(['rosskopf-sterzing']);
    expect(hits('fleres')).toEqual(['ladurns', 'allrissalm']);
    expect(hits('monaco').length).toBeGreaterThan(10);
    const south = ['ladurns', 'allrissalm', 'rosskopf-sterzing'];
    expect([hits('Alto Adige').sort(), hits('South Tyrol').sort()]).toEqual([
      [...south].sort(),
      [...south].sort(),
    ]);
  });

  it('names each place once, and no name twice in a row', () => {
    for (const rows of Object.values(NAMES)) {
      const names = rows.map(([name]) => name);
      expect(new Set(names).size).toBe(names.length);
      for (const [name, others] of rows) {
        const spelled = [name, ...others].map((text) => searchWords(text).join(' '));
        expect(new Set(spelled).size, name).toBe(spelled.length);
      }
    }
  });
});
