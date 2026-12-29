// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { SortKey } from '../../../src/contract/types';
import {
  DEFAULT_FAMILY,
  DEFAULT_FILTERS,
  MUNICH,
  buildTrips,
  loadRegistry,
  sortTrips,
} from '../../../src/domain';
import { timeOf } from '../../../src/domain/freshness';
import { destinationErrors, parseRegistry } from '../../../src/domain/registry';
import { similarNames } from '../../../src/domain/text';
import { distanceKm } from '../../../src/domain/geo';
import {
  NOW,
  destination,
  hoursAgo,
  observation,
  snapshot,
  tariff,
} from '../../fixtures/domain/builders';

const context = {
  origin: MUNICH,
  family: DEFAULT_FAMILY,
  filters: DEFAULT_FILTERS,
  now: NOW,
};

describe('registry file', () => {
  const places = loadRegistry(true);

  it('is valid and has the same content at run time', () => {
    expect(places.length).toBeGreaterThanOrEqual(42);
    expect(loadRegistry()).toEqual(places);
  });

  it('has no place twice', () => {
    for (const [index, a] of places.entries()) {
      for (const b of places.slice(index + 1)) {
        const same = distanceKm(a.location, b.location) < 3 && similarNames(a.name, b.name);
        expect(same, `${a.id} and ${b.id}`).toBe(false);
      }
    }
  });

  it('does not say more than the sources', () => {
    for (const place of places) {
      const observations = [place.status, place.snow, place.tariffs, place.ownSledAllowed];
      for (const { observedAt, fetchedAt } of observations) {
        // A source cannot report after the page was read.
        expect(timeOf(observedAt ?? fetchedAt)).toBeLessThanOrEqual(Date.parse(fetchedAt));
      }
    }
  });

  it('REQ-024: ends an open report without a time on the day it was read', () => {
    const open = places.filter(
      ({ status }) => status.value === 'open' || status.value === 'partial',
    );
    expect(open.length).toBeGreaterThan(0);
    const endless = open.filter(({ status: { observedAt, fetchedAt, validUntil } }) => {
      return observedAt === null && validUntil !== `${fetchedAt.slice(0, 10)}T23:59:59+01:00`;
    });
    expect(endless.map(({ id }) => id)).toEqual([]);
  });

  it('REQ-024: says in a status note nothing that is wrong the day after', () => {
    const wrong = places.filter(({ status: { notes } }) =>
      /\b(heute|today|tomorrow)\b/i.test(`${notes?.de} ${notes?.en}`),
    );
    expect(wrong.map(({ id }) => id)).toEqual([]);
  });

  it('gives each local tip a source and never a status', () => {
    const tips = places.filter(({ category }) => category === 'local-tip');
    expect(tips.length).toBeGreaterThanOrEqual(13);
    for (const { id, recommendations, status } of tips) {
      expect(recommendations.length, id).toBeGreaterThan(0);
      expect(new Set(recommendations.map(({ title }) => title)).size, id).toBe(
        recommendations.length,
      );
      expect(status.value, id).toBeNull();
    }
  });

  it('shows no curated place as open on Christmas morning after the limit', () => {
    const trips = buildTrips(places, snapshot(), {
      ...context,
      now: new Date('2026-12-25T08:00:00+01:00'),
    });
    expect(trips.filter((trip) => trip.status === 'open')).toEqual([]);
    expect(trips.filter((trip) => trip.reasons.length === 0)).toEqual([]);
    const ids = sortTrips(trips, 'recommended').map((trip) => trip.destination.id);
    const wallberg = trips.find((trip) => trip.destination.id === 'wallberg');
    expect(wallberg).toMatchObject({ status: 'closed', statusStale: true });
    expect(ids.indexOf('obere-firstalm')).toBeLessThan(ids.indexOf('wallberg'));
  });
});

describe('parseRegistry', () => {
  const good = destination({ tariffs: observation([tariff('parking', 5)]) });

  it('leaves bad entries out at run time and stops in strict mode', () => {
    const raw = { destinations: [good, { ...good, id: 'Not Good' }, good, 7] };
    expect(parseRegistry(raw, false)).toEqual([good]);
    expect(() => parseRegistry(raw, true)).toThrow('entry 1 is wrong: id');
    expect(() => parseRegistry({ destinations: [good, good] }, true)).toThrow('duplicate id');
  });

  it('survives a broken file', () => {
    expect(parseRegistry(null, false)).toEqual([]);
    expect(parseRegistry({ destinations: 'x' }, false)).toEqual([]);
    expect(() => parseRegistry([], true)).toThrow('not a list');
  });

  it.each([
    ['name', { name: ' ' }],
    ['website', { website: 'javascript:alert(1)' }],
    ['location', { location: { lat: 11.6, lon: 47.6, elevationM: null } }],
    ['location', { location: { ...good.location, extra: 1 } }],
    ['lengthM', { lengthM: 0 }],
    ['country', { country: 'CH' }],
    ['openingHours', { openingHours: { de: 'ja' } }],
    ['status', { status: observation('offen') }],
    ['status', { status: observation('open', { observedAt: '24.12.2026' }) }],
    ['status', { status: observation('open', { observedAt: '2026-13-24T10:00Z' }) }],
    ['status', { status: observation('open', { observedAt: '2026-02-30' }) }],
    ['status', { status: observation('open', { observedAt: '2026-13-01' }) }],
    ['status', { status: observation('open', { observedAt: '2026-12' }) }],
    ['status', { status: observation('open', { fetchedAt: '2026-12-10' }) }],
    ['tariffs', { tariffs: observation(5) }],
    ['tariffs', { tariffs: observation([{ ...tariff('parking', 5), amountCents: 4.5 }]) }],
    ['tariffs', { tariffs: observation([{ ...tariff('entry', 5), unit: 'family' }]) }],
    ['colour', { colour: 'red' }],
  ])('finds a wrong %s', (field, change) => {
    expect(destinationErrors({ ...good, ...change })).toEqual([field]);
  });

  it('REQ-024: accepts a report that names only its day', () => {
    const status = observation('closed', { observedAt: '2026-12-10' });
    expect(destinationErrors({ ...good, status })).toEqual([]);
  });

  it('accepts a family ticket with its limits', () => {
    const ticket = tariff('entry', 5, { unit: 'family', maxAdults: 2, maxChildren: 3 });
    expect(destinationErrors({ ...good, tariffs: observation([ticket]) })).toEqual([]);
  });
});

describe('sortTrips', () => {
  const trip = (id: string, more: Parameters<typeof destination>[0] = {}) =>
    destination({ id, name: id, ...more });
  const order = (key: SortKey, ...places: ReturnType<typeof destination>[]) =>
    sortTrips(buildTrips(places, snapshot(), context), key).map((entry) => entry.destination.id);
  const snow = (depthCm: number) => observation({ depthCm, location: 'x' });
  const unknownSnow = observation<{ depthCm: number; location: string }>(null);

  it('sorts by distance and by name when equal', () => {
    const far = trip('a', { location: { lat: 47, lon: 11.6, elevationM: null } });
    expect(order('distance', far, trip('c'), trip('b'))).toEqual(['b', 'c', 'a']);
  });
  it('sorts by price: complete, lower limit, unknown', () => {
    const cost = (id: string, tariffs: ReturnType<typeof tariff>[] | null) =>
      trip(id, { tariffs: observation(tariffs) });
    expect(
      order(
        'price',
        cost('unknown', null),
        cost('partial', [tariff('entry', 1)]),
        cost('nine', [tariff('parking', 9)]),
        cost('free', []),
      ),
    ).toEqual(['free', 'nine', 'partial', 'unknown']);
  });
  it('sorts by snow with unknown last', () => {
    expect(
      order(
        'snow',
        trip('none', { snow: unknownSnow }),
        trip('zero', { snow: snow(0) }),
        trip('deep', { snow: snow(80) }),
        trip('none2', { snow: unknownSnow }),
      ),
    ).toEqual(['deep', 'zero', 'none', 'none2']);
  });
  it('sorts by the newest report', () => {
    const status = (hours: number) => observation('open' as const, { observedAt: hoursAgo(hours) });
    expect(
      order(
        'freshness',
        trip('none', { status: observation<'open'>(null), snow: unknownSnow }),
        trip('old', { status: status(9), snow: unknownSnow }),
        trip('new', { status: status(1), snow: unknownSnow }),
      ),
    ).toEqual(['new', 'old', 'none']);
  });
  it('recommends passing trips, then useful ones, closed ones late', () => {
    expect(
      order(
        'recommended',
        trip('closed', { status: observation('closed') }),
        trip('forbidden', { ownSledAllowed: observation(false) }),
        trip('steep', { familySuitable: observation(false), tariffs: observation([]) }),
        trip('unknown', { status: observation('unknown') }),
        trip('no-price', { status: observation('unknown'), tariffs: observation<never[]>(null) }),
        trip('no-snow', { snow: unknownSnow }),
        trip('good', { tariffs: observation([tariff('parking', 100)]) }),
      ),
    ).toEqual(['good', 'unknown', 'no-price', 'no-snow', 'forbidden', 'steep', 'closed']);
  });
});
