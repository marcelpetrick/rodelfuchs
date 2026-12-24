// SPDX-License-Identifier: GPL-3.0-or-later
import type { Station } from '../contract/types';

const MAX_DISTANCE_M = 150;
const MAX_HEIGHT_M = 30;
const MAX_DEPTH_CM = 10;

function metres(a: Station, b: Station): number {
  // Flat map: exact enough for distances of a few hundred metres.
  const north = (a.location.lat - b.location.lat) * 111_200;
  const east =
    (a.location.lon - b.location.lon) * 111_200 * Math.cos((a.location.lat * Math.PI) / 180);
  return Math.hypot(north, east);
}

/**
 * The same station in two networks. Sensors that disagree stay on the map
 * side by side: the page does not decide which one is right.
 */
export function isDuplicate(a: Station, b: Station): boolean {
  if (a.providerId === b.providerId || a.kind !== b.kind) return false;
  const [heightA, heightB] = [a.location.elevationM, b.location.elevationM];
  if (heightA === null || heightB === null || Math.abs(heightA - heightB) > MAX_HEIGHT_M) {
    return false;
  }
  if (metres(a, b) > MAX_DISTANCE_M) return false;
  if (a.depthCm === null || b.depthCm === null) return true;
  return Math.abs(a.depthCm - b.depthCm) <= MAX_DEPTH_CM;
}

/** True when a says more than b: it has a depth, or the newer reading. */
function better(a: Station, b: Station): boolean {
  if ((a.depthCm === null) !== (b.depthCm === null)) return a.depthCm !== null;
  return (a.observedAt ?? '') > (b.observedAt ?? '');
}

/** Keeps one record per station. Values of two records are never mixed. */
export function dedupe(stations: Station[]): Station[] {
  const kept: Station[] = [];
  for (const station of stations) {
    const index = kept.findIndex((other) => isDuplicate(station, other));
    const other = kept[index];
    if (!other) kept.push(station);
    else if (better(station, other)) kept[index] = station;
  }
  return kept;
}
