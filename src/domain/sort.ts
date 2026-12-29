// SPDX-License-Identifier: GPL-3.0-or-later
import type { SortKey, Status, Trip, Weather } from '../contract/types';
import { timeOf } from './freshness';
import { compareText } from './text';
import { munichHour } from './time';

const STATUS_POINTS: Record<Status, number> = {
  open: 0,
  partial: 10,
  scheduled: 10,
  unknown: 15,
  closed: 60,
};
/** Enough snow for a family sled. */
export const ENOUGH_SNOW_CM = 20;
/** Below this depth nobody can sled. */
const BARE_CM = 5;
/** From this much rain in the day window on, a place moves back and the page says so. */
export const RAINY_DAY_MM = 2;
/** The hours of a family trip, in Munich time. */
const DAY_START_HOUR = 9;
const DAY_END_HOUR = 16;

export interface DayRain {
  mm: number;
  day: 'today' | 'tomorrow';
}

interface DayWindow {
  /** The hour since 1970 for which this window was made. */
  madeFor: number;
  start: number;
  end: number;
  day: DayRain['day'];
}

const HOUR_MS = 3_600_000;
let lastWindow: DayWindow | null = null;

/** Time zones are slow to compute and the list asks for hundreds of places, so one answer is kept. */
export function dayWindow(now: Date): DayWindow {
  const madeFor = Math.floor(now.getTime() / HOUR_MS);
  if (lastWindow?.madeFor === madeFor) return lastWindow;
  const local = munichHour(now);
  const over = Number(local.slice(11)) >= DAY_END_HOUR;
  const noon = Date.parse(`${local.slice(0, 10)}T12:00:00Z`) + (over ? 24 * HOUR_MS : 0);
  // At 12:00 UTC the clock in Munich shows 13 or 14.
  const localNoon = noon - (Number(munichHour(new Date(noon)).slice(11)) - 12) * HOUR_MS;
  lastWindow = {
    madeFor,
    start: localNoon + (DAY_START_HOUR - 12) * HOUR_MS,
    end: localNoon + (DAY_END_HOUR - 12) * HOUR_MS,
    day: over ? 'tomorrow' : 'today',
  };
  return lastWindow;
}

/** The order and the cards ask for the same sum. A forecast never changes, so it is added up once. */
const rainSums = new WeakMap<Weather, { window: DayWindow; rain: DayRain | null }>();

/**
 * Forecast rain between 9 and 16 h. From 16 h on, the next day counts. null = no forecast.
 * Hours of today that are over count too: rain in the morning spoils the run in the afternoon.
 */
export function dayRain(weather: Weather | null, now: Date): DayRain | null {
  if (weather === null) return null;
  const window = dayWindow(now);
  const kept = rainSums.get(weather);
  if (kept?.window === window) return kept.rain;
  const { start, end, day } = window;
  const known = weather.hourly.flatMap(({ time, rainMm }) => {
    const at = Date.parse(time);
    // The value at 10:00 is the rain of the hour before.
    return rainMm !== null && at > start && at <= end ? [rainMm] : [];
  });
  const rain = known.length === 0 ? null : { mm: known.reduce((a, b) => a + b, 0), day };
  rainSums.set(weather, { window, rain });
  return rain;
}

/**
 * Penalty points for "recommended": fewer points mean a more useful trip.
 *
 *   status    open 0, partly open or scheduled 10, unknown 15, closed 60
 * + snow      2 points for each cm below 20 cm (at most 40); unknown depth 25
 * + rain      25 points for 2 mm or more between 9 and 16 h (model)
 * + distance  0.3 points for each km in a straight line (100 km = 30 points)
 * + price     0.2 points for each euro, at most 30; unknown price 5
 * + 40 points when nobody checked the place (it is only drawn in OpenStreetMap)
 * + 40 points when own sleds are forbidden, 40 when the place does not suit families
 *
 * Example: closed and near loses against unknown and up to 150 km further away, when
 * snow and price are equal. The points only order the list. They say nothing about safety.
 */
export function usefulnessPoints(trip: Trip, now: Date): number {
  const { snow, price, destination } = trip;
  const snowPoints = snow.depthCm === null ? 25 : 2 * Math.max(0, ENOUGH_SNOW_CM - snow.depthCm);
  const pricePoints = price.minCents === null ? 5 : Math.min(30, (price.minCents / 100) * 0.2);
  return (
    STATUS_POINTS[trip.status] +
    snowPoints +
    ((dayRain(trip.weather, now)?.mm ?? 0) >= RAINY_DAY_MM ? 25 : 0) +
    trip.distanceKm * 0.3 +
    pricePoints +
    (destination.category === 'mapped' ? 40 : 0) +
    (destination.ownSledAllowed.value === false ? 40 : 0) +
    (destination.familySuitable.value === false ? 40 : 0)
  );
}

/** Small values first, unknown values last. */
function ascending(a: number | null, b: number | null): number {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  return a - b;
}

function negated(value: number | null): number | null {
  return value === null ? null : -value;
}

/** Time of the newest report about this place: status or snow. A weather model reports nothing. */
function newestReport({ destination, snow }: Trip): number | null {
  const status = destination.status.value === null ? null : destination.status.observedAt;
  const depth = snow.evidence === 'model' ? null : snow.observedAt;
  const times = [timeOf(status), timeOf(depth)].filter((time) => time !== null);
  return times.length === 0 ? null : Math.max(...times);
}

/** A lower limit is not a price, so incomplete prices follow the complete ones. */
function priceGroup({ price }: Trip): number {
  if (price.minCents === null) return 2;
  return price.kind === 'partial' ? 1 : 0;
}

const isBare = ({ snow }: Trip): boolean => snow.depthCm !== null && snow.depthCm < BARE_CM;

type Order = (a: Trip, b: Trip) => number;

/** First the places that pass, then the others; inside both, places without snow come last. */
function recommended(trips: Trip[], now: Date): Order {
  // The forecast is long: read it once for each place, not once for each comparison.
  const points = new Map(trips.map((trip) => [trip, usefulnessPoints(trip, now)]));
  const of = (trip: Trip): number => points.get(trip) as number;
  return (a, b) =>
    Number(a.reasons.length > 0) - Number(b.reasons.length > 0) ||
    Number(isBare(a)) - Number(isBare(b)) ||
    of(a) - of(b);
}

const ORDER: Record<Exclude<SortKey, 'recommended'>, Order> = {
  distance: (a, b) => a.distanceKm - b.distanceKm,
  price: (a, b) => priceGroup(a) - priceGroup(b) || ascending(a.price.minCents, b.price.minCents),
  snow: (a, b) => ascending(negated(a.snow.depthCm), negated(b.snow.depthCm)),
  freshness: (a, b) => ascending(negated(newestReport(a)), negated(newestReport(b))),
};

/** Sorted copy. Equal trips follow by name; equal names keep their order. */
export function sortTrips(trips: Trip[], key: SortKey, now = new Date()): Trip[] {
  const order = key === 'recommended' ? recommended(trips, now) : ORDER[key];
  return [...trips].sort(
    (a, b) => order(a, b) || compareText(a.destination.name, b.destination.name),
  );
}
