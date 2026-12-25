// SPDX-License-Identifier: GPL-3.0-or-later
// Small checks for values from foreign servers. Missing stays null, never 0.
import type { Station } from '../contract/types';
import { LIMITS, REGION } from './config';
import { SourceError } from './errors';

export type Json = Record<string, unknown>;

export function objectOf(value: unknown): Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)
    : {};
}

export function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The list that every answer of a source must have. */
export function requireList(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new SourceError('malformed');
  return value;
}

export function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim().normalize('NFC') : null;
}

/** Reads 12.5, "12.5" and "12,5". Everything else, such as "--", is null. */
export function num(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !/^\s*-?\d+(?:[.,]\d+)?\s*$/.test(value)) return null;
  return Number(value.replace(',', '.'));
}

export function numIn(value: unknown, min: number, max: number): number | null {
  const n = num(value);
  return n !== null && n >= min && n <= max ? n : null;
}

export function round1(value: number): number {
  // "+ 0" turns -0 into 0.
  return Math.round(value * 10) / 10 + 0;
}

function rounded(value: number | null): number | null {
  return value === null ? null : round1(value);
}

/** Snow depth in cm. Small negative values are sensor noise on bare ground. */
export function depth(value: unknown): number | null {
  const n = numIn(value, LIMITS.noiseCm, LIMITS.maxDepthCm);
  return n === null ? null : round1(Math.max(0, n));
}

/** Change of the depth. Null when the depth before would be impossible. */
export function change(value: unknown, depthCm: number | null): number | null {
  const n = num(value);
  if (n === null || depthCm === null) return null;
  return depth(depthCm - n) === null ? null : round1(n);
}

export function temperature(value: unknown): number | null {
  return rounded(numIn(value, -60, 50));
}

export function wind(value: unknown): number | null {
  return rounded(numIn(value, 0, 400));
}

export function elevation(value: unknown): number | null {
  // Sources write 0 for "not known"; no place in the region is at sea level.
  const n = numIn(value, 1, 4_900);
  return n === null ? null : Math.round(n);
}

/** Coordinates as a pair, or null when they are missing or outside the region. */
export function position(
  latitude: unknown,
  longitude: unknown,
): { lat: number; lon: number } | null {
  const lat = numIn(latitude, REGION.south, REGION.north);
  const lon = numIn(longitude, REGION.west, REGION.east);
  return lat === null || lon === null ? null : { lat, lon };
}

export function webUrl(value: unknown): string | null {
  const raw = text(value);
  if (raw === null || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
}

function checkedTime(ms: number, now: number): string | null {
  const possible = ms >= Date.UTC(2000, 0, 1) && ms <= now + LIMITS.maxClockSkewMs;
  return possible ? new Date(ms).toISOString() : null;
}

/** A time with offset. Times without offset or in the future are null. */
export function instant(value: unknown, now: number): string | null {
  const raw = text(value);
  if (raw === null || !/(?:Z|[+-]\d\d:?\d\d)$/.test(raw)) return null;
  return checkedTime(Date.parse(raw), now);
}

const HOUR = 3_600_000;
const ROME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome',
  hour: '2-digit',
  hourCycle: 'h23',
});

/**
 * Local time of South Tyrol without offset. The hour that exists twice in
 * autumn becomes the earlier one: a reading never looks newer than it is.
 * The hour that does not exist in spring is null.
 */
export function romeTime(value: unknown, now: number): string | null {
  const raw = text(value);
  if (raw === null || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(raw)) return null;
  const local = Date.parse(`${raw}Z`);
  if (Number.isNaN(local)) return null;
  for (const offset of [2, 1]) {
    const ms = local - offset * HOUR;
    if (Number(ROME.format(ms)) === new Date(local).getUTCHours()) return checkedTime(ms, now);
  }
  return null;
}

/**
 * Drops values that are too old to say anything about today. Without a time of the reading
 * the time of the download counts, so that a value in the cache cannot live forever.
 */
export function dropOldReading(station: Station, now: number): Station {
  const time = station.observedAt ?? station.fetchedAt;
  if (now - Date.parse(time) <= LIMITS.maxReadingAgeMs) return station;
  return {
    ...station,
    depthCm: null,
    change24hCm: null,
    change48hCm: null,
    change72hCm: null,
    temperatureC: null,
    windKmh: null,
  };
}
