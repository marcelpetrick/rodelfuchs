// SPDX-License-Identifier: GPL-3.0-or-later
// How the measured depth of a station changed. A day without a reading is a gap, never 0.
import type { Station } from '../contract/types';
import { isFresh, SNOW_MAX_AGE_HOURS, timeOf } from './freshness';
import { munichHour } from './time';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/**
 * The rules of the normal parser (LIMITS in src/data/config.ts), which this folder must not import.
 * A test compares the two. Stricter in one point: a number written as text is no reading here.
 */
const NOISE_CM = -5;
const MAX_DEPTH_CM = 1_000;
const MAX_CLOCK_SKEW_MS = HOUR_MS / 4;
const FIRST_TIME = Date.UTC(2000, 0, 1);

export interface Reading {
  at: string;
  depthCm: number;
}

/** One bar. Without a depth, "at" is only good for its day. */
export interface HistoryStep {
  at: string;
  /** null = no reading */
  depthCm: number | null;
}

export interface SnowHistory {
  /** Oldest first, all at the same distance. */
  steps: HistoryStep[];
  newest: Reading;
  /** The oldest reading in the steps, and how many days it lies before the newest one. */
  before: { depthCm: number; days: number } | null;
}

/** Depth in cm. Small negative values are noise on bare ground; impossible ones are no reading. */
export function depthOf(value: unknown): number | null {
  if (typeof value !== 'number' || !(value >= NOISE_CM && value <= MAX_DEPTH_CM)) return null;
  return Math.round(Math.max(0, value) * 10) / 10;
}

/**
 * The number of the station at GeoSphere, or null when its history must not be asked: the page
 * shows no depth of a station without a snow gauge or with a doubtful one.
 */
export function geosphereId({ id, depthCm }: Station): string | null {
  return depthCm === null ? null : (/^geosphere:(\w+)$/.exec(id)?.[1] ?? null);
}

const dayOf = (at: string | Date): string => munichHour(at).slice(0, 10);
const shiftDay = (day: string, days: number): string =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

interface Answer {
  timestamps?: unknown;
  features?: unknown;
}
type Feature = {
  properties?: { station?: unknown; parameters?: { SCHNEE?: { data?: unknown } } };
} | null;

/** The last reading of each day in Munich, oldest first. Throws when the answer is another one. */
export function parseReadings(answer: unknown, id: string, now: number): Reading[] {
  const { timestamps, features } = (answer ?? {}) as Answer;
  if (!Array.isArray(timestamps) || !Array.isArray(features)) throw new Error('malformed');
  const own = (features as Feature[]).find((item) => String(item?.properties?.station) === id);
  const data = own?.properties?.parameters?.SCHNEE?.data;
  if (!Array.isArray(data)) throw new Error('malformed');
  const days = new Map<string, Reading>();
  timestamps.forEach((raw: unknown, index) => {
    const depthCm = depthOf(data[index]);
    if (depthCm === null || typeof raw !== 'string' || !/(?:Z|[+-]\d\d:?\d\d)$/.test(raw)) return;
    const time = timeOf(raw) ?? 0;
    if (time < FIRST_TIME || time > now + MAX_CLOCK_SKEW_MS) return;
    const at = new Date(time).toISOString();
    days.set(dayOf(at), { at, depthCm });
  });
  return [...days.values()];
}

/** One step for each day, from "days" days ago on. The station has the newest reading. */
export function dayHistory(
  readings: Reading[],
  { depthCm, observedAt }: Station,
  now: Date,
  days: number,
): SnowHistory | null {
  const all = [...readings];
  if (depthCm !== null && observedAt !== null) all.push({ at: observedAt, depthCm });
  all.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const newest = all.at(-1);
  if (!newest) return null;
  const byDay = new Map(all.map((reading) => [dayOf(reading.at), reading]));
  // Just after midnight the new day has no reading yet. That is no gap.
  const newestDay = dayOf(newest.at);
  const last = isFresh(newest.at, now, SNOW_MAX_AGE_HOURS) ? newestDay : dayOf(now);
  const steps = Array.from({ length: days + 1 }, (_, index): HistoryStep => {
    const day = shiftDay(last, index - days);
    return byDay.get(day) ?? { at: `${day}T12:00:00.000Z`, depthCm: null };
  });
  const first = steps.find((step): step is Reading => step.depthCm !== null);
  return {
    steps,
    newest,
    before:
      first && first !== newest
        ? {
            depthCm: first.depthCm,
            days: Math.round((Date.parse(newestDay) - Date.parse(dayOf(first.at))) / DAY_MS),
          }
        : null,
  };
}

/** The depth 72, 48 and 24 hours before the reading, for a source that gives only the change. */
export function hourHistory(station: Station): SnowHistory | null {
  const { depthCm, observedAt, kind } = station;
  const time = timeOf(observedAt);
  if (kind !== 'measured' || depthCm === null || time === null) return null;
  const changes = [station.change72hCm, station.change48hCm, station.change24hCm];
  const steps = changes.map((change, index): HistoryStep => ({
    at: new Date(time - (changes.length - index) * DAY_MS).toISOString(),
    depthCm: change === null ? null : depthOf(depthCm - change),
  }));
  const index = steps.findIndex((step) => step.depthCm !== null);
  const first = steps[index]?.depthCm;
  if (first === undefined || first === null) return null;
  const newest = { at: new Date(time).toISOString(), depthCm };
  return {
    steps: [...steps, newest],
    newest,
    before: { depthCm: first, days: changes.length - index },
  };
}
