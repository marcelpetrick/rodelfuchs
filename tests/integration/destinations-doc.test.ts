// SPDX-License-Identifier: GPL-3.0-or-later
// The summary in docs/destinations.md must say what the registry says.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import registry from '../../registry/destinations.json';

const page = readFileSync('docs/destinations.md', 'utf8');
const { destinations } = registry;
type Entry = (typeof destinations)[number];
const count = (test: (place: Entry) => boolean): number => destinations.filter(test).length;
const cell = (name: string): string =>
  page
    .split('\n')
    .find((line) => line.startsWith(`| ${name} `))
    ?.split('|')[2]
    ?.trim() ?? '';

describe('the summary of the places', () => {
  it('counts the places and the last known status like the registry', () => {
    const status = (value: string): number => count((place) => place.status.value === value);
    const [open, closed, partial] = [status('open'), status('closed'), status('partial')];
    expect(cell('All places')).toMatch(new RegExp(`^${destinations.length} `));
    expect(cell('Status found')).toBe(
      `${open + closed + partial}: ${open} open, ${closed} closed, ${partial} partly open`,
    );
    expect(cell('Status with a time from the source')).toBe(
      String(count(({ status: { value, observedAt } }) => value !== null && observedAt !== null)),
    );
  });

  it('counts the known facts like the registry', () => {
    expect(cell('Prices found, or sledding confirmed free')).toBe(
      String(count(({ tariffs }) => tariffs.value !== null)),
    );
    expect(cell('Statement on own sleds found')).toBe(
      String(count(({ ownSledAllowed }) => ownSledAllowed.value !== null)),
    );
    expect(cell('Statement on families found')).toBe(
      String(count(({ familySuitable }) => familySuitable.value !== null)),
    );
  });
});

describe('the documents beside the registry', () => {
  it('name the day on which each status was read', () => {
    const wrong = destinations.filter(({ id, category, status }) => {
      const line = page.split('\n').find((text) => text.startsWith(`- \`${id}\`: `));
      if (!line || category !== 'official') return false;
      const day = Number(status.fetchedAt.slice(8, 10));
      // Without a day the line means 24 December. The part of the status ends at the first time.
      const part = /\[[^\]]*status[^\]]*\].*?read (?:(\d+) December )?\d+:\d+/.exec(line);
      return part !== null && Number(part[1] ?? 24) !== day;
    });
    expect(wrong.map(({ id }) => id)).toEqual([]);
  });

  it('count the links to each list like the registry', () => {
    const table = readFileSync('docs/licences.md', 'utf8').split('### Share of each list')[1] ?? '';
    const linked = (address: string): number =>
      count(({ recommendations }) => recommendations.some(({ url }) => url.includes(address)));
    const rows: [string, string][] = [
      ['Abendzeitung', 'abendzeitung-muenchen.de'],
      ['in-muenchen.de', 'www.in-muenchen.de'],
      ['Mit Vergnügen 2017', 'mitvergnuegen.com/2017'],
      ['muenchen.de', 'www.muenchen.de'],
      ['Mit Vergnügen 2025', 'mitvergnuegen.com/2025'],
      ['mux.de', 'www.mux.de'],
    ];
    for (const [name, address] of rows) {
      const line = table.split('\n').find((text) => text.startsWith(`| ${name}`));
      expect(Number(line?.split('|')[3]), name).toBe(linked(address));
    }
  });

  it('list every mark that the browser tests use', () => {
    const list = readFileSync('tests/fixtures/ui/README.md', 'utf8');
    const code = readFileSync('tests/e2e/selectors.ts', 'utf8').split('} as const')[0] ?? '';
    const marks = [...code.matchAll(/^ {2}\w+: '([\w-]+)',$/gm)].map(([, mark]) => mark ?? '');
    expect(marks.length).toBeGreaterThan(40);
    expect(marks.filter((mark) => !list.includes(`\`${mark}\``))).toEqual([]);
  });
});
