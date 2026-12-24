// SPDX-License-Identifier: GPL-3.0-or-later
import type {
  Destination,
  Family,
  Filters,
  LatLon,
  Snapshot,
  SortKey,
  Trip,
} from '../contract/types';

/** Marienplatz, the centre of Munich. */
export const MUNICH: LatLon = { lat: 48.137_43, lon: 11.575_49 };

export const DEFAULT_FAMILY: Family = { adults: 2, childAges: [6, 9] };

export const DEFAULT_FILTERS: Filters = {
  minSnowCm: 20,
  snowMode: 'strict',
  openOnly: true,
  ownSledOnly: true,
  familyOnly: true,
  maxPriceCents: null,
  maxDistanceKm: null,
  countries: ['DE', 'AT', 'IT'],
  kind: 'all',
  access: 'all',
  snowingNow: false,
  freshSnow: false,
};

export interface TripContext {
  origin: LatLon;
  family: Family;
  filters: Filters;
  now: Date;
}

/** Great-circle distance in km. */
export function distanceKm(_a: LatLon, _b: LatLon): number {
  throw new Error('not implemented');
}

export function bearingDeg(_a: LatLon, _b: LatLon): number {
  throw new Error('not implemented');
}

/** Curated registry, validated. */
export function loadRegistry(): Destination[] {
  return [];
}

/** Joins registry, live destinations, stations and weather into trips. */
export function buildTrips(
  _registry: Destination[],
  _snapshot: Snapshot,
  _context: TripContext,
): Trip[] {
  return [];
}

export function sortTrips(trips: Trip[], _key: SortKey): Trip[] {
  return [...trips];
}
