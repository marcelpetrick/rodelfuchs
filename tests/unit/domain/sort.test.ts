// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { Destination, Snapshot, Trip, Weather } from '../../../src/contract/types';
import { buildTrips, DEFAULT_FAMILY, DEFAULT_FILTERS, MUNICH } from '../../../src/domain';
import { dayRain, sortTrips, usefulnessPoints } from '../../../src/domain/sort';
import {
  destination,
  hoursAgo,
  NOW,
  observation,
  snapshot,
  station,
  weather,
} from '../../fixtures/domain/builders';

const hours = (rain: [time: string, mm: number | null][]): Weather =>
  weather(null, {
    hourly: rain.map(([time, rainMm]) => ({
      time,
      temperatureC: null,
      snowfallCm: null,
      rainMm,
      snowDepthCm: null,
      weatherCode: null,
    })),
  });
const RAINY = hours([['2026-12-25T11:00:00Z', 3]]);

function trips(places: Partial<Destination>[], data: Partial<Snapshot> = {}): Trip[] {
  return buildTrips(
    places.map((place) => destination({ name: place.id ?? '', ...place })),
    snapshot(data),
    { origin: MUNICH, family: DEFAULT_FAMILY, filters: DEFAULT_FILTERS, now: NOW },
  );
}
const order = (list: Trip[], now = NOW): string[] =>
  sortTrips(list, 'recommended', now).map((trip) => trip.destination.id);
const depth = (depthCm: number) => ({
  snow: observation({ depthCm, location: 'Start' }, { evidence: 'resort' }),
});
const unknownSnow = {
  snow: observation<{ depthCm: number; location: string }>(null),
};

describe('dayRain', () => {
  it('adds the rain from 9 to 16 h in Munich and nothing else', () => {
    // A value belongs to the hour before its time: 08:00Z is the hour from 8 to 9 in Munich.
    const day = hours([
      ['2026-12-25T08:00:00Z', 10],
      ['2026-12-25T09:00:00Z', 1],
      ['2026-12-25T12:00:00Z', null],
      ['2026-12-25T15:00:00Z', 1.5],
      ['2026-12-25T16:00:00Z', 10],
      ['2026-12-26T11:00:00Z', 10],
    ]);
    expect(dayRain(day, NOW)).toEqual({ mm: 2.5, day: 'today' });
  });

  it('looks at tomorrow when the day is over', () => {
    const tomorrow = hours([['2026-12-26T11:00:00Z', 4]]);
    expect(dayRain(tomorrow, new Date('2026-12-25T14:59:00Z'))).toBeNull();
    expect(dayRain(tomorrow, new Date('2026-12-25T15:00:00Z'))).toEqual({ mm: 4, day: 'tomorrow' });
  });

  it('says nothing without a forecast', () => {
    expect(dayRain(null, NOW)).toBeNull();
    expect(dayRain(hours([['2026-12-25T11:00:00Z', null]]), NOW)).toBeNull();
  });
});

describe('recommended order', () => {
  it('puts a place with rain during the day behind a dry one that is further away', () => {
    const places = [
      { id: 'rain' },
      { id: 'dry', location: { lat: 47.2, lon: 11.6, elevationM: 1000 } },
    ];
    expect(order(trips(places))).toEqual(['rain', 'dry']);
    const wet = trips(places, { weather: { rain: RAINY } });
    expect(order(wet)).toEqual(['dry', 'rain']);
    expect(order(wet, new Date('2026-12-26T08:00:00+01:00'))).toEqual(['rain', 'dry']);
  });

  it('adds 25 points from 2 mm on', () => {
    const points = (mm: number): number => {
      const [trip] = trips([{ id: 'a' }], {
        weather: { a: hours([['2026-12-25T11:00:00Z', mm]]) },
      });
      return trip ? usefulnessPoints(trip, NOW) : NaN;
    };
    expect(points(2) - points(1.9)).toBeCloseTo(25);
  });

  it('puts places without snow behind all places with enough snow', () => {
    const far = { lat: 46.5, lon: 11.6, elevationM: 1000 };
    const list = trips([
      { id: 'bare', ...depth(4) },
      { id: 'far', location: far, ...depth(20), ownSledAllowed: observation(false) },
      { id: 'thin', ...depth(5) },
      { id: 'unknown', ...unknownSnow, status: observation('closed') },
    ]);
    expect(order(list).at(-1)).toBe('bare');
    expect(order(list)).toHaveLength(4);
  });

  it('keeps places that pass every filter in front', () => {
    const list = trips([{ id: 'check', status: observation('closed') }, { id: 'pass' }]);
    expect(order(list)).toEqual(['pass', 'check']);
  });
});

describe('other orders', () => {
  it('sorts by distance, snow, price and freshness, unknown last', () => {
    const list = trips([
      {
        id: 'a',
        location: { lat: 47, lon: 11.6, elevationM: 1000 },
        ...unknownSnow,
        status: observation<never>(null),
        tariffs: observation<never[]>(null),
      },
      { id: 'b', snow: observation({ depthCm: 50, location: 'x' }, { observedAt: hoursAgo(5) }) },
      { id: 'c', status: observation<never>(null), ...depth(30) },
    ]);
    const ids = (key: Parameters<typeof sortTrips>[1]): string =>
      sortTrips(list, key)
        .map((trip) => trip.destination.id)
        .join('');
    expect(ids('distance')).toBe('bca');
    expect(ids('snow')).toBe('bca');
    expect(ids('price')).toBe('bca');
    expect(ids('freshness')).toBe('bca');
  });

  it('does not take the time of a weather model for a report', () => {
    const status = observation<never>(null);
    const list = trips(
      [
        { id: 'model', status, ...unknownSnow, location: { lat: 47, lon: 11.6, elevationM: 1000 } },
        { id: 'station', status, ...unknownSnow },
      ],
      { weather: { model: weather(40) }, stations: [station({ observedAt: hoursAgo(0.5) })] },
    );
    expect(list.map(({ snow }) => snow.evidence)).toEqual(['model', 'station']);
    expect(sortTrips(list, 'freshness').map((trip) => trip.destination.id)).toEqual([
      'station',
      'model',
    ]);
  });
});
