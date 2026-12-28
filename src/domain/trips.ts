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
import {
  effectiveStatus,
  isFresh,
  FRESH_SNOW_MAX_AGE_HOURS,
  WEATHER_MAX_AGE_HOURS,
} from './freshness';
import { bearingDeg, distanceKm } from './geo';
import { mergeDestinations } from './merge';
import { priceFor } from './price';
import { snowEstimate } from './snow';

/** The filter "fresh snow" needs at least this much within 24 hours. */
export const FRESH_SNOW_MIN_CM = 1;

/** The filter "recommended" needs at least this many independent pages. */
export const MIN_RECOMMENDATIONS = 2;

/** The user ruled these places out. Unknown facts are not in this list: such places stay visible. */
const EXCLUDING: ReadonlySet<ReasonCode> = new Set<ReasonCode>([
  'too-far',
  'too-expensive',
  'wrong-country',
  'wrong-kind',
  'wrong-access',
  'not-free',
  'not-paid',
  'wrong-category',
  'not-small-children',
  'few-recommendations',
]);

/** True when a filter rules the place out for sure. The list and the map then leave it out. */
export function isExcluded(trip: Trip): boolean {
  return trip.reasons.some((reason) => EXCLUDING.has(reason));
}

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
  // The page shows whole centimetres, so "20 cm" must pass a limit of 20.
  if (Math.round(snow.depthCm) < filters.minSnowCm) reasons.push('snow-too-low');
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

/** An unknown or incomplete price never counts as free. */
function costReasons({ price }: Facts, cost: Filters['cost']): ReasonCode[] {
  if (cost === 'all') return [];
  if (price.kind === 'free') return cost === 'free' ? [] : ['not-paid'];
  if (price.kind === 'known' && price.minCents === 0) return ['extras-cost'];
  if (price.minCents !== null && price.minCents > 0) return cost === 'paid' ? [] : ['not-free'];
  return ['price-unknown'];
}

function tipReasons(destination: Destination, filters: Filters): ReasonCode[] {
  const reasons: ReasonCode[] = [];
  if (filters.category !== 'all' && filters.category !== destination.category) {
    reasons.push('wrong-category');
  }
  if (filters.smallChildren && destination.smallChildrenUrl === null) {
    reasons.push('not-small-children');
  }
  if (filters.recommended && destination.recommendations.length < MIN_RECOMMENDATIONS) {
    reasons.push('few-recommendations');
  }
  return reasons;
}

/** "Not snowing" needs a forecast that says so. */
function weatherReasons({ weather }: Facts, filters: Filters, now: Date): ReasonCode[] {
  /** An old forecast says nothing about now. It can be hours old after a phone wakes up. */
  const isWithin = (hours: number): boolean => isFresh(weather?.fetchedAt ?? null, now, hours);
  const reasons: ReasonCode[] = [];
  const snowing = isWithin(WEATHER_MAX_AGE_HOURS) ? (weather?.snowingNow ?? null) : null;
  if (filters.snowingNow && snowing !== true) {
    reasons.push(snowing === false ? 'not-snowing' : 'weather-unknown');
  }
  if (filters.freshSnow) {
    const fresh = isWithin(FRESH_SNOW_MAX_AGE_HOURS) ? (weather?.freshSnow24hCm ?? null) : null;
    if (fresh === null) reasons.push('weather-unknown');
    else if (fresh < FRESH_SNOW_MIN_CM) reasons.push('no-fresh-snow');
  }
  return reasons;
}

function accessReasons({ id, access }: Destination, wanted: Filters['access']): ReasonCode[] {
  if (wanted === 'all' || access === wanted || access === 'both') return [];
  // Open Data Hub names a way up only when somebody entered it: a missing one is not a "no".
  const isOpen = access === 'unknown' || id.startsWith('odh:');
  return [isOpen ? 'access-unknown' : 'wrong-access'];
}

function reasonsFor(facts: Facts, { filters, family, now }: TripContext): ReasonCode[] {
  const { destination } = facts;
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
  reasons.push(
    ...accessReasons(destination, filters.access),
    ...weatherReasons(facts, filters, now),
    ...costReasons(facts, filters.cost),
    ...tipReasons(destination, filters),
  );
  return [...new Set(reasons)];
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
      ...effectiveStatus(destination.status, now, destination.origin === 'curated'),
      snow: snowEstimate(destination, snapshot.stations, weather, now),
      price: priceFor(destination, family, now),
      weather,
    };
    return { ...facts, reasons: reasonsFor(facts, context) };
  });
}
