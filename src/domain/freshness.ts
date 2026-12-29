// SPDX-License-Identifier: GPL-3.0-or-later
import type { Destination, Observation, Status } from '../contract/types';
import { munichHour } from './time';

/** An opening status counts as current for this many hours. */
export const STATUS_MAX_AGE_HOURS = 6;
/** A snow depth counts as current for this many hours. */
export const SNOW_MAX_AGE_HOURS = 24;
/** A price list counts as current for this many days after the check. */
export const TARIFF_MAX_AGE_DAYS = 30;

/** A forecast says what the weather is now for this many hours after the download. */
export const WEATHER_MAX_AGE_HOURS = 1;
/** The sum of the last 24 hours before the download counts as "the last 24 hours" this long. */
export const FRESH_SNOW_MAX_AGE_HOURS = 3;

const HOUR_MS = 3_600_000;
/** Clocks differ a little. A time further in the future is an error, not fresh data. */
const CLOCK_TOLERANCE_MS = HOUR_MS / 4;

/**
 * Milliseconds of an ISO time; null when it is missing or not a date.
 * A day without a time of day counts from its first minute in Munich, so it never looks newer.
 */
export function timeOf(iso: string | null): number | null {
  if (iso === null) return null;
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return time;
  // JavaScript starts such a day at midnight UTC. In Munich it is 1 or 2 o'clock then.
  return time - Number(munichHour(new Date(time)).slice(11)) * HOUR_MS;
}

/** True when the time is known, not in the future and not older than the limit. */
export function isFresh(iso: string | null, now: Date, maxAgeHours: number): boolean {
  const time = timeOf(iso);
  if (time === null) return false;
  const age = now.getTime() - time;
  return age >= -CLOCK_TOLERANCE_MS && age <= maxAgeHours * HOUR_MS;
}

/** Fresh by age and not past the end that the source named. */
export function isObservationFresh(
  observation: Observation<unknown>,
  now: Date,
  maxAgeHours: number,
): boolean {
  if (!isFresh(observation.observedAt, now, maxAgeHours)) return false;
  if (observation.validUntil === null) return true;
  const end = timeOf(observation.validUntil);
  return end !== null && now.getTime() <= end;
}

/** Price pages rarely carry a time, so the day of the check counts for them. */
export function isTariffFresh(destination: Destination, now: Date): boolean {
  const { tariffs } = destination;
  return isObservationFresh(
    { ...tariffs, observedAt: tariffs.observedAt ?? tariffs.fetchedAt },
    now,
    TARIFF_MAX_AGE_DAYS * 24,
  );
}

const MUNICH_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' });

/** True when both times lie on the same day in Munich. */
function isSameDay(iso: string | null, now: Date): boolean {
  const time = timeOf(iso);
  return time !== null && MUNICH_DAY.format(time) === MUNICH_DAY.format(now);
}

/**
 * The status that may be shown now.
 * An old "open" becomes "unknown". An old "closed" stays as last known closed, but only until the
 * end that the source named: after it, nobody knows.
 * A person reads a page once: with sameDay = true the status also ends at midnight in Munich.
 */
export function effectiveStatus(
  observation: Observation<Status>,
  now: Date,
  sameDay = false,
): { status: Status; statusStale: boolean } {
  const { value } = observation;
  if (value === null || value === 'unknown') return { status: 'unknown', statusStale: false };
  const isOver = sameDay && !isSameDay(observation.observedAt, now);
  if (!isOver && isObservationFresh(observation, now, STATUS_MAX_AGE_HOURS)) {
    return { status: value, statusStale: false };
  }
  const end = timeOf(observation.validUntil);
  const hasEnded = end !== null && now.getTime() > end;
  return { status: value === 'closed' && !hasEnded ? 'closed' : 'unknown', statusStale: true };
}
