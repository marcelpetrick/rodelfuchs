// SPDX-License-Identifier: GPL-3.0-or-later
import type { Destination, Observation, Status } from '../contract/types';

/** An opening status counts as current for this many hours. */
export const STATUS_MAX_AGE_HOURS = 6;
/** A snow depth counts as current for this many hours. */
export const SNOW_MAX_AGE_HOURS = 24;
/** A price list counts as current for this many days after the check. */
export const TARIFF_MAX_AGE_DAYS = 30;

const HOUR_MS = 3_600_000;
/** Clocks differ a little. A time further in the future is an error, not fresh data. */
const CLOCK_TOLERANCE_MS = HOUR_MS / 4;

/** Milliseconds of an ISO time; null when it is missing or not a date. */
export function timeOf(iso: string | null): number | null {
  if (iso === null) return null;
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : time;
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

/**
 * The status that may be shown now.
 * An old "open" becomes "unknown". An old "closed" stays as last known closed.
 */
export function effectiveStatus(
  observation: Observation<Status>,
  now: Date,
): { status: Status; statusStale: boolean } {
  const { value } = observation;
  if (value === null || value === 'unknown') return { status: 'unknown', statusStale: false };
  if (isObservationFresh(observation, now, STATUS_MAX_AGE_HOURS)) {
    return { status: value, statusStale: false };
  }
  return { status: value === 'closed' ? 'closed' : 'unknown', statusStale: true };
}
