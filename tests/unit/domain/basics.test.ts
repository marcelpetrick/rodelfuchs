// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { MUNICH, bearingDeg, distanceKm } from '../../../src/domain';
import {
  effectiveStatus,
  isFresh,
  isObservationFresh,
  isTariffFresh,
  timeOf,
} from '../../../src/domain/freshness';
import { compareText, nameTokens, similarNames } from '../../../src/domain/text';
import { NOW, destination, hoursAgo, observation } from '../../fixtures/domain/builders';

describe('geo', () => {
  it('matches known distances', () => {
    const berlin = { lat: 52.52, lon: 13.405 };
    expect(distanceKm(MUNICH, berlin)).toBeGreaterThan(503);
    expect(distanceKm(MUNICH, berlin)).toBeLessThan(506);
    expect(distanceKm({ lat: 47, lon: 11 }, { lat: 48, lon: 11 })).toBeCloseTo(111.2, 1);
    expect(distanceKm(MUNICH, MUNICH)).toBe(0);
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(20_015.1, 0);
  });
  it.each([
    [{ lat: 48, lon: 11 }, 0],
    [{ lat: 47, lon: 11.01 }, 90],
    [{ lat: 46, lon: 11 }, 180],
    [{ lat: 47, lon: 10.99 }, 270],
  ])('points to %o', (target, degrees) => {
    expect(bearingDeg({ lat: 47, lon: 11 }, target)).toBeCloseTo(degrees, 1);
  });
});

describe('text', () => {
  it('sorts umlauts next to their base letter', () => {
    expect(['Zell', 'Ötz', 'Oberau', 'Ähorn', 'Bad'].sort(compareText)).toEqual([
      'Ähorn',
      'Bad',
      'Oberau',
      'Ötz',
      'Zell',
    ]);
  });
  it('treats composed and decomposed letters as equal', () => {
    expect(compareText('Kühtai', 'Ku\u0308htai')).toBe(0);
    expect(similarNames('Kühtai', 'KU\u0308HTAI 🛷')).toBe(true);
  });
  it('ignores general words and the village in brackets', () => {
    expect(nameTokens('Rodelbahn Große Alm (Neustift)')).toEqual(['grosse']);
    expect(similarNames('Rodelbahn Elfer (Neustift)', 'Rodelbahn Pinnis (Neustift)')).toBe(false);
  });
  it('joins a name with its hut, but not short pieces', () => {
    expect(similarNames('Allrissalm', 'Rodelbahn Allriss')).toBe(true);
    expect(similarNames('Rodelbahn Allriss', 'Allrissalm')).toBe(true);
    expect(similarNames('Horn', 'Hornbahn')).toBe(false);
  });
});

describe('freshness', () => {
  it('reads times and rejects missing or broken ones', () => {
    expect(timeOf(null)).toBeNull();
    expect(timeOf('soon')).toBeNull();
    expect(timeOf('1970-01-01T01:00:00+01:00')).toBe(0);
  });
  it.each([
    ['2026-12-10', '2026-12-10T00:00:00+01:00'],
    ['2026-07-01', '2026-07-01T00:00:00+02:00'],
    // The clocks change later on these days.
    ['2026-03-29', '2026-03-29T00:00:00+01:00'],
    ['2026-10-25', '2026-10-25T00:00:00+02:00'],
  ])('REQ-024: takes the day %s from its first minute in Munich', (day, start) => {
    expect(timeOf(day)).toBe(Date.parse(start));
  });
  it('REQ-024: a report with only a day never looks newer than it can be', () => {
    const today = observation('open' as const, { observedAt: '2026-12-25' });
    const at = (time: string) => effectiveStatus(today, new Date(time), true).status;
    expect(at('2026-12-25T06:00:00+01:00')).toBe('open');
    expect(at('2026-12-25T06:01:00+01:00')).toBe('unknown');
  });
  it('includes the limit and rejects the future', () => {
    expect(isFresh(hoursAgo(6), NOW, 6)).toBe(true);
    expect(isFresh(hoursAgo(6.01), NOW, 6)).toBe(false);
    expect(isFresh(hoursAgo(-0.1), NOW, 6)).toBe(true);
    expect(isFresh(hoursAgo(-1), NOW, 6)).toBe(false);
    expect(isFresh(null, NOW, 6)).toBe(false);
  });
  it('respects the end that the source names', () => {
    const until = (validUntil: string | null) => observation(true, { validUntil });
    expect(isObservationFresh(until(null), NOW, 6)).toBe(true);
    expect(isObservationFresh(until(hoursAgo(-1)), NOW, 6)).toBe(true);
    expect(isObservationFresh(until(hoursAgo(0.5)), NOW, 6)).toBe(false);
    expect(isObservationFresh(until('soon'), NOW, 6)).toBe(false);
  });
  it('uses the day of the check for prices without a time', () => {
    const checked = (days: number, observedAt: string | null) =>
      destination({ tariffs: observation([], { observedAt, fetchedAt: hoursAgo(days * 24) }) });
    expect(isTariffFresh(checked(30, null), NOW)).toBe(true);
    expect(isTariffFresh(checked(31, null), NOW)).toBe(false);
    expect(isTariffFresh(checked(1, hoursAgo(31 * 24)), NOW)).toBe(false);
  });
  it.each([
    ['open', 1, 'open', false],
    ['open', 7, 'unknown', true],
    ['partial', 7, 'unknown', true],
    ['closed', 1, 'closed', false],
    ['closed', 100, 'closed', true],
    ['unknown', 100, 'unknown', false],
    [null, 1, 'unknown', false],
  ] as const)('shows %s after %d hours as %s', (value, age, status, statusStale) => {
    const report = observation(value, { observedAt: hoursAgo(age) });
    expect(effectiveStatus(report, NOW)).toEqual({ status, statusStale });
  });
  it.each([
    ['has passed', hoursAgo(0.5), 'unknown', true],
    ['is still to come', hoursAgo(-48), 'closed', true],
    ['is not readable', 'soon', 'closed', true],
  ] as const)('REQ-024: an old "closed" whose end %s', (_, validUntil, status, statusStale) => {
    const report = observation('closed' as const, { observedAt: hoursAgo(30), validUntil });
    expect(effectiveStatus(report, NOW)).toEqual({ status, statusStale });
  });
  it('REQ-024: a new "closed" ends at the time that the source named', () => {
    const until = (validUntil: string) =>
      effectiveStatus(observation('closed' as const, { observedAt: hoursAgo(1), validUntil }), NOW);
    expect(until(hoursAgo(0)).status).toBe('closed');
    expect(until(hoursAgo(0.01)).status).toBe('unknown');
  });
});
