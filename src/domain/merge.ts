// SPDX-License-Identifier: GPL-3.0-or-later
import type { Destination, Observation } from '../contract/types';
import { timeOf } from './freshness';
import { distanceKm } from './geo';
import { similarNames } from './text';

/** Sources mark the top, the bottom or the car park, so the points of one trail differ. */
export const SAME_PLACE_MAX_KM = 3;

/**
 * A known value wins; of two known values the newer one, and the live one when equal.
 * A live status that has expired is "unknown". It still replaces an older status: what was
 * true before the last report is not true again because that report is old.
 */
function newer<T>(curated: Observation<T>, live: Observation<T>): Observation<T> {
  const expired = live.value === 'unknown';
  if (live.value === null) return curated;
  if (curated.value === null || curated.value === 'unknown') return expired ? curated : live;
  const curatedTime = timeOf(curated.observedAt) ?? Number.NEGATIVE_INFINITY;
  const liveTime = timeOf(live.observedAt) ?? Number.NEGATIVE_INFINITY;
  return liveTime > curatedTime || (liveTime === curatedTime && !expired) ? live : curated;
}

/** Facts that a person checked win; the API only fills gaps. */
function checked<T>(curated: Observation<T>, live: Observation<T>): Observation<T> {
  return curated.value === null && live.value !== null ? live : curated;
}

/** Keeps the checked facts and the id of the registry, takes current values from the API. */
export function mergeDestination(curated: Destination, live: Destination): Destination {
  const status = newer(curated.status, live.status);
  return {
    ...curated,
    parking: curated.parking ?? live.parking,
    lengthM: curated.lengthM ?? live.lengthM,
    ascentMinutes: curated.ascentMinutes ?? live.ascentMinutes,
    elevationGainM: curated.elevationGainM ?? live.elevationGainM,
    access: curated.access === 'unknown' ? live.access : curated.access,
    difficulty: curated.difficulty === 'unknown' ? live.difficulty : curated.difficulty,
    minAge: curated.minAge ?? live.minAge,
    ownSledAllowed: checked(curated.ownSledAllowed, live.ownSledAllowed),
    familySuitable: checked(curated.familySuitable, live.familySuitable),
    snow: newer(curated.snow, live.snow),
    status,
    tariffs: checked(curated.tariffs, live.tariffs),
    webcamUrl: curated.webcamUrl ?? live.webcamUrl,
    openingHours: curated.openingHours ?? live.openingHours,
    hints: curated.hints ?? live.hints,
    origin: status === live.status ? 'live' : 'curated',
  };
}

/** One entry per place, with every id that it had. */
export interface MergedDestination {
  destination: Destination;
  ids: string[];
}

function samePlace(a: Destination, b: Destination): boolean {
  return distanceKm(a.location, b.location) <= SAME_PLACE_MAX_KM && similarNames(a.name, b.name);
}

/** Each live entry joins at most one registry entry: the nearest one that matches. */
export function mergeDestinations(
  registry: Destination[],
  live: Destination[],
): MergedDestination[] {
  const merged = registry.map((destination) => ({ destination, ids: [destination.id] }));
  // The nearest pair first: the order of the source must not decide who joins whom.
  const pairs = live
    .flatMap((candidate) =>
      merged
        .filter((entry) => samePlace(entry.destination, candidate))
        .map((entry) => ({
          entry,
          candidate,
          km: distanceKm(entry.destination.location, candidate.location),
        })),
    )
    .sort((a, b) => a.km - b.km);
  const joined = new Set<Destination>();
  for (const { entry, candidate } of pairs) {
    if (entry.ids.length > 1 || joined.has(candidate)) continue;
    entry.destination = mergeDestination(entry.destination, candidate);
    entry.ids.push(candidate.id);
    joined.add(candidate);
  }
  const extra = live
    .filter((candidate) => !joined.has(candidate))
    .map((candidate) => ({ destination: candidate, ids: [candidate.id] }));
  return [...merged, ...extra];
}
