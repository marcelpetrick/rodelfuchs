// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as parse from '../../../src/data/parse';
import { parseGeosphere } from '../../../src/data/providers/geosphere';
import {
  dayHistory,
  depthOf,
  geosphereId,
  hourHistory,
  parseReadings,
  type Reading,
} from '../../../src/domain/snow-history';
import { station } from '../../fixtures/domain/builders';

const NOW = new Date('2026-12-29T11:20:00Z');
const answer = (times: unknown, data: unknown, id = '11339'): unknown => ({
  timestamps: times,
  features: [{ properties: { parameters: { SCHNEE: { unit: 'cm', data } }, station: id } }, null],
});
const read = (times: unknown, data: unknown): Reading[] =>
  parseReadings(answer(times, data), '11339', NOW.getTime());
const geosphere = (
  depthCm: number | null,
  observedAt: string | null = '2026-12-29T11:10:00.000Z',
) => station({ id: 'geosphere:11339', providerId: 'geosphere', depthCm, observedAt });

describe('readings of a station', () => {
  it('keep the last one of each day in Munich', () => {
    const times = [
      '2026-12-27T22:50+00:00',
      '2026-12-27T23:00+00:00',
      '2026-12-28T22:40+00:00',
      '2026-12-28T22:50+00:00',
      '2026-12-29T00:00+00:00',
    ];
    expect(read(times, [60, 59, 50.04, null, 48])).toEqual([
      { at: '2026-12-27T22:50:00.000Z', depthCm: 60 },
      { at: '2026-12-28T22:40:00.000Z', depthCm: 50 },
      { at: '2026-12-29T00:00:00.000Z', depthCm: 48 },
    ]);
  });

  it('follow the rules of the normal parser', () => {
    for (const value of [null, -999, -5.1, -5, -0.04, 0, 0.05, 48.26, 1000, 1000.1, NaN, Infinity])
      expect(depthOf(value), String(value)).toBe(parse.depth(value));
  });

  it('leave out times that are broken, without offset or in the future', () => {
    const times = [
      'x',
      'xZ',
      7,
      '2026-12-28T10:00',
      '2026-12-29T11:34+00:00',
      '2026-12-29T11:36+00:00',
      '1999-12-28T10:00+00:00',
    ];
    expect(read(times, [1, 1, 2, 3, 4, 5, 6])).toEqual([
      { at: '2026-12-29T11:34:00.000Z', depthCm: 4 },
    ]);
  });

  it('take a short or empty list as it is', () => {
    expect(read(['2026-12-28T10:00+00:00', '2026-12-28T10:10+00:00'], [5])).toHaveLength(1);
    expect(read([], [])).toEqual([]);
  });

  it.each([
    null,
    {},
    { timestamps: [] },
    { timestamps: [], features: [] },
    answer([], null),
    answer([], [], '1'),
  ])('refuse an answer that is not the one: %j', (value) => {
    expect(() => parseReadings(value, '11339', NOW.getTime())).toThrow('malformed');
  });

  it('are asked only for a measured value of GeoSphere', () => {
    expect(geosphereId(geosphere(48))).toBe('11339');
    expect(geosphereId(geosphere(null))).toBeNull();
    expect(geosphereId(station({ id: 'geosphere:1&x=2', depthCm: 4 }))).toBeNull();
    expect(geosphereId(station({ id: 'siag:11339', depthCm: 4 }))).toBeNull();
    // Nobody has explained the depth of this station, so the page shows none and asks for none.
    const site = { id: '11316', name: 'P', lat: 46.9, lon: 10.9, elevationM: 2864 };
    const doubtful = parseGeosphere(
      answer(['2026-12-29T11:10+00:00'], [402], '11316'),
      [site],
      +NOW,
    );
    expect(doubtful.map(geosphereId)).toEqual([null]);
  });
});

describe('one value a day', () => {
  const readings: Reading[] = [
    { at: '2026-12-22T22:50:00.000Z', depthCm: 60.4 },
    { at: '2026-12-25T22:50:00.000Z', depthCm: 0 },
    { at: '2026-12-29T00:00:00.000Z', depthCm: 47 },
  ];

  it('has a gap for a day without a reading, and ends with the newest reading', () => {
    const history = dayHistory(readings, geosphere(48), NOW, 7);
    expect(history?.steps.map(({ depthCm }) => depthCm)).toEqual([
      60.4,
      null,
      null,
      0,
      null,
      null,
      null,
      48,
    ]);
    expect(history?.steps[1]?.at.slice(0, 10)).toBe('2026-12-23');
    expect(history?.newest).toEqual({ at: '2026-12-29T11:10:00.000Z', depthCm: 48 });
    expect(history?.before).toEqual({ depthCm: 60.4, days: 7 });
  });

  it('counts the real days when the first ones have no reading', () => {
    expect(dayHistory(readings.slice(1), geosphere(48), NOW, 7)?.before).toEqual({
      depthCm: 0,
      days: 4,
    });
    expect(dayHistory([], geosphere(48), NOW, 7)?.before).toBeNull();
  });

  it('prefers a loaded reading that is newer than the one of the station', () => {
    const old = geosphere(50, '2026-12-28T23:30:00.000Z');
    expect(dayHistory(readings, old, NOW, 7)?.newest.depthCm).toBe(47);
    expect(dayHistory(readings, geosphere(50, null), NOW, 7)?.newest.depthCm).toBe(47);
    expect(dayHistory([], geosphere(50, null), NOW, 7)).toBeNull();
    expect(dayHistory([], geosphere(null), NOW, 7)).toBeNull();
  });

  it('starts no empty day just after midnight, but shows the gap after an old reading', () => {
    const night = new Date('2026-12-28T23:05:00Z');
    const late = geosphere(50, '2026-12-28T22:50:00.000Z');
    expect(dayHistory([], late, night, 7)?.steps.at(-1)?.depthCm).toBe(50);
    const steps = dayHistory([], geosphere(50, '2026-12-27T10:00:00.000Z'), NOW, 7)?.steps;
    expect(steps?.slice(-3).map(({ depthCm }) => depthCm)).toEqual([50, null, null]);
  });

  it('has every day once when the clock changes', () => {
    const now = new Date('2026-10-28T11:00:00Z');
    const days = dayHistory([], geosphere(5, now.toISOString()), now, 7)?.steps;
    expect(days?.map(({ at }) => at.slice(8, 10)).join()).toBe('21,22,23,24,25,26,27,28');
  });
});

describe('the change of 24, 48 and 72 hours', () => {
  const tirol = {
    depthCm: 122.8,
    change24hCm: 60.2,
    change48hCm: null,
    change72hCm: 122.8,
    observedAt: '2026-12-29T11:00:00Z',
  };

  it('gives the depth before the reading', () => {
    expect(hourHistory(station(tirol))).toEqual({
      steps: [
        { at: '2026-12-26T11:00:00.000Z', depthCm: 0 },
        { at: '2026-12-27T11:00:00.000Z', depthCm: null },
        { at: '2026-12-28T11:00:00.000Z', depthCm: 62.6 },
        { at: '2026-12-29T11:00:00.000Z', depthCm: 122.8 },
      ],
      newest: { at: '2026-12-29T11:00:00.000Z', depthCm: 122.8 },
      before: { depthCm: 0, days: 3 },
    });
    expect(hourHistory(station({ ...tirol, change72hCm: null }))?.before?.days).toBe(1);
  });

  it.each([
    ['no change', { change24hCm: null, change72hCm: null }],
    ['no depth', { depthCm: null }],
    ['no time', { observedAt: null }],
    ['a broken time', { observedAt: 'x' }],
    ['only a report', { kind: 'reported' as const }],
  ])('gives nothing for %s', (_name, change) => {
    expect(hourHistory(station({ ...tirol, ...change }))).toBeNull();
  });
});
