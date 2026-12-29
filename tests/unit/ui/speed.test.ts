// SPDX-License-Identifier: GPL-3.0-or-later
// Work that the page must not do twice. See docs/performance.md.
import { afterEach, expect, it, vi } from 'vitest';
import type { Weather } from '../../../src/contract/types';
import { dayRain } from '../../../src/domain/sort';
import { munichHour } from '../../../src/domain/time';
import { createTranslator } from '../../../src/i18n';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('creates each number format once', () => {
  const create = vi.spyOn(Intl, 'NumberFormat');
  const tr = createTranslator('de');
  for (let i = 0; i < 50; i += 1) {
    expect(tr.number(1.25, 1)).toBe('1,3');
    expect(tr.number(1.25)).toBe('1');
    expect(tr.euro(500)).toBe('5\u00a0€');
    expect(tr.euro(550)).toBe('5,50\u00a0€');
  }
  expect(create.mock.calls.length).toBeLessThanOrEqual(4);
});

it('creates each time format once', () => {
  vi.setSystemTime('2026-12-25T06:30:00Z');
  const create = vi.spyOn(Intl, 'DateTimeFormat');
  const tr = createTranslator('en');
  for (let i = 0; i < 50; i += 1) {
    tr.dateTime('2026-12-25T06:30:00Z');
    tr.day('2026-12-25T06:30:00Z');
    munichHour('2026-12-25T06:30:00Z');
  }
  expect(create.mock.calls.length).toBeLessThanOrEqual(2);
});

it('creates the time format with a year once', () => {
  const create = vi.spyOn(Intl, 'DateTimeFormat');
  const tr = createTranslator('en');
  for (let i = 0; i < 50; i += 1) tr.dateTime('2025-12-25T06:30:00Z');
  expect(create.mock.calls.length).toBeLessThanOrEqual(3);
});

it('adds up the rain of a forecast once for each day window', () => {
  const hour = (time: string, rainMm: number) => ({
    time,
    rainMm,
    temperatureC: null,
    snowfallCm: null,
    snowDepthCm: null,
    weatherCode: null,
  });
  const hourly = [hour('2026-12-25T10:00:00Z', 3), hour('2026-12-26T10:00:00Z', 1)];
  const read = vi.fn(() => hourly);
  const weather = Object.defineProperty({}, 'hourly', { get: read }) as Weather;
  const morning = new Date('2026-12-25T06:30:00Z');
  expect(dayRain(weather, morning)).toEqual({ mm: 3, day: 'today' });
  expect(dayRain(weather, morning)).toEqual({ mm: 3, day: 'today' });
  expect(read).toHaveBeenCalledTimes(1);
  // In the evening the same forecast answers for the next day.
  expect(dayRain(weather, new Date('2026-12-25T18:30:00Z'))).toEqual({ mm: 1, day: 'tomorrow' });
});
