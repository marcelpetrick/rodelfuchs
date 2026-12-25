// SPDX-License-Identifier: GPL-3.0-or-later
import type { SortKey, Status, Trip } from '../contract/types';
import { timeOf } from './freshness';
import { compareText } from './text';

const STATUS_POINTS: Record<Status, number> = {
  open: 0,
  partial: 10,
  scheduled: 10,
  unknown: 15,
  closed: 60,
};
/** Enough snow for a family sled. */
const ENOUGH_SNOW_CM = 20;

/**
 * Penalty points for "recommended": fewer points mean a more useful trip tomorrow.
 *
 *   status    open 0, partly open or scheduled 10, unknown 15, closed 60
 * + snow      2 points for each cm below 20 cm (at most 40); unknown depth 25
 * + distance  0.3 points for each km in a straight line (100 km = 30 points)
 * + price     0.2 points for each euro, at most 30; unknown price 5
 * + 40 points when nobody checked the place (it is only drawn in OpenStreetMap)
 * + 40 points when own sleds are forbidden, 40 when the place does not suit families
 *
 * Example: closed and near loses against unknown and up to 150 km further away, when
 * snow and price are equal. The points only order the list. They say nothing about safety.
 */
export function usefulnessPoints(trip: Trip): number {
  const { snow, price, destination } = trip;
  const snowPoints = snow.depthCm === null ? 25 : 2 * Math.max(0, ENOUGH_SNOW_CM - snow.depthCm);
  const pricePoints = price.minCents === null ? 5 : Math.min(30, (price.minCents / 100) * 0.2);
  return (
    STATUS_POINTS[trip.status] +
    snowPoints +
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

/** Time of the newest report about this place: status or snow. */
function newestReport({ destination, snow }: Trip): number | null {
  const status = destination.status.value === null ? null : destination.status.observedAt;
  const times = [timeOf(status), timeOf(snow.observedAt)].filter((time) => time !== null);
  return times.length === 0 ? null : Math.max(...times);
}

/** A lower limit is not a price, so incomplete prices follow the complete ones. */
function priceGroup({ price }: Trip): number {
  if (price.minCents === null) return 2;
  return price.kind === 'partial' ? 1 : 0;
}

const ORDER: Record<SortKey, (a: Trip, b: Trip) => number> = {
  recommended: (a, b) =>
    Number(a.reasons.length > 0) - Number(b.reasons.length > 0) ||
    usefulnessPoints(a) - usefulnessPoints(b),
  distance: (a, b) => a.distanceKm - b.distanceKm,
  price: (a, b) => priceGroup(a) - priceGroup(b) || ascending(a.price.minCents, b.price.minCents),
  snow: (a, b) => ascending(negated(a.snow.depthCm), negated(b.snow.depthCm)),
  freshness: (a, b) => ascending(negated(newestReport(a)), negated(newestReport(b))),
};

/** Sorted copy. Equal trips follow by name; equal names keep their order. */
export function sortTrips(trips: Trip[], key: SortKey): Trip[] {
  const order = ORDER[key];
  return [...trips].sort(
    (a, b) => order(a, b) || compareText(a.destination.name, b.destination.name),
  );
}
