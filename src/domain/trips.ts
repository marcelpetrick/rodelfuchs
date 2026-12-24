// SPDX-License-Identifier: GPL-3.0-or-later
import type {
  Destination,
  Family,
  Filters,
  LatLon,
  ReasonCode,
  Snapshot,
  Trip,
} from '../contract/types';
import { effectiveStatus } from './freshness';
import { bearingDeg, distanceKm } from './geo';
import { mergeDestinations } from './merge';
import { priceFor } from './price';
import { snowEstimate } from './snow';

/** The filter "fresh snow" needs at least this much within 24 hours. */
export const FRESH_SNOW_MIN_CM = 1;

export interface TripContext {
  origin: LatLon;
  family: Family;
  filters: Filters;
  now: Date;
}

type Facts = Omit<Trip, 'reasons'>;

function snowReasons({ snow }: Facts, filters: Filters): ReasonCode[] {
  // The value 0 switches the snow filter off.
  if (filters.minSnowCm <= 0) return [];
  if (snow.depthCm === null) return ['snow-unknown'];
  const reasons: ReasonCode[] = [];
  if (snow.depthCm < filters.minSnowCm) reasons.push('snow-too-low');
  const confirmed = snow.evidence === 'direct' || snow.evidence === 'trail-report';
  if (filters.snowMode === 'strict' && !confirmed) reasons.push('snow-not-confirmed');
  if (snow.stale) reasons.push('snow-stale');
  return reasons;
}

function statusReasons({ status, statusStale }: Facts): ReasonCode[] {
  if (status === 'unknown') return [statusStale ? 'status-stale' : 'status-unknown'];
  const reasons: ReasonCode[] = status === 'open' ? [] : ['not-open'];
  return statusStale ? [...reasons, 'status-stale'] : reasons;
}

function sledReasons({ ownSledAllowed }: Destination): ReasonCode[] {
  if (ownSledAllowed.value === null) return ['own-sled-unknown'];
  return ownSledAllowed.value ? [] : ['own-sled-forbidden'];
}

function familyReasons({ familySuitable, minAge }: Destination, family: Family): ReasonCode[] {
  const reasons: ReasonCode[] = [];
  if (familySuitable.value === null) reasons.push('family-unknown');
  else if (!familySuitable.value) reasons.push('not-family');
  if (minAge !== null && family.childAges.some((age) => age < minAge)) reasons.push('too-young');
  return reasons;
}

function priceReasons({ price }: Facts, limitCents: number): ReasonCode[] {
  if (price.minCents !== null && price.minCents > limitCents) return ['too-expensive'];
  return price.kind === 'unknown' || price.kind === 'partial' ? ['price-unknown'] : [];
}

function reasonsFor(facts: Facts, { filters, family }: TripContext): ReasonCode[] {
  const { destination, weather } = facts;
  const reasons = snowReasons(facts, filters);
  if (filters.openOnly) reasons.push(...statusReasons(facts));
  if (filters.ownSledOnly) reasons.push(...sledReasons(destination));
  if (filters.familyOnly) reasons.push(...familyReasons(destination, family));
  if (filters.maxPriceCents !== null) reasons.push(...priceReasons(facts, filters.maxPriceCents));
  if (filters.maxDistanceKm !== null && facts.distanceKm > filters.maxDistanceKm) {
    reasons.push('too-far');
  }
  if (!filters.countries.includes(destination.country)) reasons.push('wrong-country');
  if (filters.kind !== 'all' && filters.kind !== destination.kind) reasons.push('wrong-kind');
  if (filters.access !== 'all' && ![filters.access, 'both'].includes(destination.access)) {
    reasons.push('wrong-access');
  }
  if (filters.snowingNow && weather?.snowingNow !== true) reasons.push('not-snowing');
  if (filters.freshSnow && (weather?.freshSnow24hCm ?? 0) < FRESH_SNOW_MIN_CM) {
    reasons.push('no-fresh-snow');
  }
  return reasons;
}

/** Joins registry, live destinations, stations and weather into trips. */
export function buildTrips(
  registry: Destination[],
  snapshot: Snapshot,
  context: TripContext,
): Trip[] {
  const { origin, family, now } = context;
  return mergeDestinations(registry, snapshot.liveDestinations).map(({ destination, ids }) => {
    const weather =
      ids.map((id) => snapshot.weather[id]).find((entry) => entry !== undefined) ?? null;
    const facts: Facts = {
      destination,
      distanceKm: distanceKm(origin, destination.location),
      bearingDeg: bearingDeg(origin, destination.location),
      ...effectiveStatus(destination.status, now),
      snow: snowEstimate(destination, snapshot.stations, weather, now),
      price: priceFor(destination, family, now),
      weather,
    };
    return { ...facts, reasons: reasonsFor(facts, context) };
  });
}
