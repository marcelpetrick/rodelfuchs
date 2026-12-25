// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { Station } from '../../../src/contract/types';
import { dedupe, isDuplicate } from '../../../src/data/dedupe';
import { errorCode, SourceError } from '../../../src/data/errors';
import * as p from '../../../src/data/parse';

const NOW = Date.parse('2026-12-24T22:00:00Z');

export function station(change: Partial<Station> = {}): Station {
  return {
    id: 'a:1',
    providerId: 'a',
    name: 'Alm',
    operator: 'Dienst',
    location: { lat: 47, lon: 11, elevationM: 1500 },
    depthCm: 40,
    change24hCm: 1,
    change48hCm: 2,
    change72hCm: 3,
    temperatureC: -1,
    windKmh: 5,
    observedAt: '2026-12-24T21:00:00.000Z',
    fetchedAt: '2026-12-24T22:00:00.000Z',
    kind: 'measured',
    sourceUrl: 'https://example.org/',
    ...change,
  };
}

describe('numbers', () => {
  it('reads numbers with point or comma', () => {
    expect([12.5, '12.5', '12,5', ' -3 ', '0'].map(p.num)).toEqual([12.5, 12.5, 12.5, -3, 0]);
  });

  it('keeps missing values missing', () => {
    const missing = ['--', '', ' ', '0 °', '1e3', null, undefined, NaN, Infinity, true, []];
    expect(missing.map(p.num)).toEqual(missing.map(() => null));
  });

  it('rejects impossible depths and takes sensor noise for bare ground', () => {
    expect([0, -0.4, -5, 1000, 20.648].map(p.depth)).toEqual([0, 0, 0, 1000, 20.6]);
    expect([-5.1, 1000.1, 7777, null].map(p.depth)).toEqual([null, null, null, null]);
    expect(Object.is(p.depth(-0.01), 0)).toBe(true);
  });

  it('accepts a change only when the depth before was possible', () => {
    expect(p.change(-20, 30)).toBe(-20);
    expect(p.change(60, 30)).toBeNull();
    expect(p.change(10, null)).toBeNull();
    expect(p.change(null, 30)).toBeNull();
  });

  it('checks temperature, wind and elevation', () => {
    expect([p.temperature(-12.34), p.temperature(99)]).toEqual([-12.3, null]);
    expect([p.wind(51.129), p.wind(-1)]).toEqual([51.1, null]);
    expect([p.elevation(868.3), p.elevation(0)]).toEqual([868, null]);
  });

  it('accepts only places in the region', () => {
    expect(p.position('46,3', 9.4)).toEqual({ lat: 46.3, lon: 9.4 });
    expect(p.position(48.51, 11)).toBeNull();
    expect(p.position(47, 14)).toBeNull();
    expect(p.position(0, 0)).toBeNull();
  });
});

describe('text and links', () => {
  it('normalises text', () => {
    expect(p.text(' Gro\u0308den ')).toBe('Gröden');
    expect(p.text('Rodeln 🛷')).toBe('Rodeln 🛷');
    expect([p.text('  '), p.text(5)]).toEqual([null, null]);
  });

  it('accepts only web links', () => {
    expect(p.webUrl('http://example.org')).toBe('http://example.org/');
    expect(p.webUrl('https://example.org/ä')).toBe('https://example.org/%C3%A4');
    expect(p.webUrl('javascript:alert(1)')).toBeNull();
    expect(p.webUrl('www.example.org')).toBeNull();
    expect(p.webUrl(null)).toBeNull();
  });

  it('reads objects and lists safely', () => {
    expect([p.objectOf(null), p.objectOf([1]), p.objectOf({ a: 1 })]).toEqual([{}, {}, { a: 1 }]);
    expect([p.listOf('x'), p.listOf([1])]).toEqual([[], [1]]);
    expect(() => p.requireList({})).toThrow(SourceError);
  });
});

describe('times', () => {
  it('needs an offset', () => {
    expect(p.instant('2026-12-24T22:30:00+01:00', NOW)).toBe('2026-12-24T21:30:00.000Z');
    expect(p.instant('2026-12-24T21:50+00:00', NOW)).toBe('2026-12-24T21:50:00.000Z');
    expect(p.instant('2026-12-24T21:50:00', NOW)).toBeNull();
    expect(p.instant('2026-99-24T21:50:00Z', NOW)).toBeNull();
    expect(p.instant(null, NOW)).toBeNull();
  });

  it('rejects the future and empty dates', () => {
    expect(p.instant('2026-12-24T22:10:00Z', NOW)).not.toBeNull();
    expect(p.instant('2026-12-24T23:00:00Z', NOW)).toBeNull();
    expect(p.instant('0001-01-01T00:00:00Z', NOW)).toBeNull();
  });

  it('converts the local time of South Tyrol in winter and summer', () => {
    expect(p.romeTime('2026-12-24T22:30:00', NOW)).toBe('2026-12-24T21:30:00.000Z');
    expect(p.romeTime('2026-07-01T00:30:00', NOW)).toBe('2026-06-30T22:30:00.000Z');
    expect(p.romeTime('2026-12-21T10:27:31.81', NOW)).toBe('2026-12-21T09:27:31.810Z');
  });

  it('is exact on the days when the clocks change', () => {
    const later = Date.parse('2027-12-01T00:00:00Z');
    // Spring: 02:30 does not exist.
    expect(p.romeTime('2027-03-28T01:59:00', later)).toBe('2027-03-28T00:59:00.000Z');
    expect(p.romeTime('2027-03-28T02:30:00', later)).toBeNull();
    expect(p.romeTime('2027-03-28T03:00:00', later)).toBe('2027-03-28T01:00:00.000Z');
    // Autumn: 02:30 exists twice, the earlier one counts.
    expect(p.romeTime('2027-10-31T01:59:00', later)).toBe('2027-10-30T23:59:00.000Z');
    expect(p.romeTime('2027-10-31T02:30:00', later)).toBe('2027-10-31T00:30:00.000Z');
    expect(p.romeTime('2027-10-31T03:00:00', later)).toBe('2027-10-31T02:00:00.000Z');
  });

  it('rejects other formats', () => {
    for (const value of ['2026-12-24T22:30:00Z', '24.12.2026', '2026-13-01T00:00:00', null]) {
      expect(p.romeTime(value, NOW)).toBeNull();
    }
  });

  it('drops readings that are too old', () => {
    const fresh = station();
    expect(p.dropOldReading(fresh, NOW)).toBe(fresh);
    const timeless = station({ observedAt: null });
    expect(p.dropOldReading(timeless, NOW)).toBe(timeless);
    // Nobody knows the age of the reading, so the time of the download sets the limit.
    const day = 24 * 3_600_000;
    expect(p.dropOldReading(timeless, NOW + 14 * day).depthCm).toBe(40);
    expect(p.dropOldReading(timeless, NOW + 14 * day + 1).depthCm).toBeNull();
    expect(
      p.dropOldReading(station({ observedAt: '2026-12-01T00:00:00.000Z' }), NOW),
    ).toMatchObject({ depthCm: null, change24hCm: null, temperatureC: null, name: 'Alm' });
  });
});

describe('duplicates', () => {
  const other = { id: 'b:1', providerId: 'b' };
  const near = { lat: 47.001, lon: 11, elevationM: 1510 };

  it('needs another network, the same kind, place, height and depth', () => {
    const base = station();
    expect(isDuplicate(base, station({ ...other, location: near, depthCm: 45 }))).toBe(true);
    expect(isDuplicate(base, station({ ...other, depthCm: null }))).toBe(true);
    expect(isDuplicate(base, station())).toBe(false);
    expect(isDuplicate(base, station({ ...other, kind: 'reported' }))).toBe(false);
    expect(isDuplicate(base, station({ ...other, location: { ...near, lat: 47.01 } }))).toBe(false);
    expect(isDuplicate(base, station({ ...other, location: { ...near, elevationM: 1600 } }))).toBe(
      false,
    );
    expect(isDuplicate(base, station({ ...other, location: { ...near, elevationM: null } }))).toBe(
      false,
    );
  });

  it('keeps both stations when their depths disagree', () => {
    expect(dedupe([station({ depthCm: 218 }), station({ ...other, depthCm: 402 })])).toHaveLength(
      2,
    );
  });

  it('keeps the record with a depth, then the newer one', () => {
    const empty = station({ depthCm: null, observedAt: '2026-12-24T21:50:00.000Z' });
    const filled = station(other);
    expect(dedupe([empty, filled])).toEqual([filled]);
    expect(dedupe([filled, empty])).toEqual([filled]);
    const newer = station({ ...other, observedAt: '2026-12-24T21:30:00.000Z' });
    expect(dedupe([station(), newer])).toEqual([newer]);
    expect(dedupe([newer, station({ observedAt: null })])).toEqual([newer]);
    expect(
      dedupe([station({ observedAt: null }), station({ ...other, observedAt: null })]),
    ).toEqual([station({ observedAt: null })]);
  });
});

describe('errors', () => {
  it('names the reason, and takes surprises for a bad answer', () => {
    expect(errorCode(new SourceError('timeout'))).toBe('timeout');
    expect(errorCode(new TypeError('x'))).toBe('malformed');
  });
});
