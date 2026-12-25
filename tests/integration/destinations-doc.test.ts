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
