// SPDX-License-Identifier: GPL-3.0-or-later
import type {
  Destination,
  Evidence,
  NearbyStation,
  SnowEstimate,
  Station,
  Weather,
} from '../contract/types';
import { SNOW_MAX_AGE_HOURS, isFresh, isObservationFresh } from './freshness';
import { distanceKm } from './geo';

/** A station further away says too little about the hill. */
export const STATION_MAX_DISTANCE_KM = 15;
/** Snow depth changes fast with height. */
export const STATION_MAX_ELEVATION_DIFF_M = 300;
/** 100 m of height count like this many km when two stations compete. */
const KM_PER_100_M = 3;

const NO_SNOW_VALUE: SnowEstimate = {
  depthCm: null,
  evidence: 'unknown',
  observedAt: null,
  sourceUrl: null,
  sourceName: null,
  nearby: null,
  stale: false,
};

/** Stations with a reading inside both limits, best match first. */
export function nearbyStations(destination: Destination, stations: Station[]): NearbyStation[] {
  const { location } = destination;
  const matches: (NearbyStation & { penalty: number })[] = [];
  for (const station of stations) {
    // Without both heights nobody can tell whether the station fits.
    if (station.depthCm === null) continue;
    if (location.elevationM === null || station.location.elevationM === null) continue;
    const km = distanceKm(location, station.location);
    const elevationDiffM = station.location.elevationM - location.elevationM;
    const heightM = Math.abs(elevationDiffM);
    if (km > STATION_MAX_DISTANCE_KM || heightM > STATION_MAX_ELEVATION_DIFF_M) continue;
    const penalty = km + (heightM / 100) * KM_PER_100_M;
    matches.push({ station, distanceKm: km, elevationDiffM, penalty });
  }
  return matches
    .sort((a, b) => a.penalty - b.penalty)
    .map(({ station, distanceKm: km, elevationDiffM }) => ({
      station,
      distanceKm: km,
      elevationDiffM,
    }));
}

/** Strongest first. A lower number wins. */
const RANK: Record<Evidence, number> = {
  direct: 0,
  'trail-report': 1,
  station: 2,
  resort: 3,
  model: 4,
  unknown: 5,
};

/**
 * Best snow value for the hill.
 * Order: own value, near station, resort report, model. A fresh value of a lower rank
 * beats an old value of a higher rank. Only when nothing is fresh, the strongest old
 * value is returned and marked as stale.
 */
export function snowEstimate(
  destination: Destination,
  stations: Station[],
  weather: Weather | null,
  now: Date,
): SnowEstimate {
  const candidates: SnowEstimate[] = [];
  const { snow } = destination;
  if (snow.value !== null) {
    candidates.push({
      depthCm: snow.value.depthCm,
      evidence: snow.evidence,
      observedAt: snow.observedAt,
      sourceUrl: snow.sourceUrl,
      sourceName: snow.value.location,
      nearby: null,
      stale: !isObservationFresh(snow, now, SNOW_MAX_AGE_HOURS),
    });
  }
  for (const nearby of nearbyStations(destination, stations)) {
    const { station } = nearby;
    candidates.push({
      depthCm: station.depthCm,
      // A reported value is a statement of a ski area, not a measurement.
      evidence: station.kind === 'measured' ? 'station' : 'resort',
      observedAt: station.observedAt,
      sourceUrl: station.sourceUrl,
      sourceName: station.name,
      nearby,
      stale: !isFresh(station.observedAt, now, SNOW_MAX_AGE_HOURS),
    });
  }
  if (weather !== null && weather.current.snowDepthCm !== null) {
    candidates.push({
      depthCm: weather.current.snowDepthCm,
      evidence: 'model',
      observedAt: weather.current.time,
      sourceUrl: weather.sourceUrl,
      sourceName: null,
      nearby: null,
      stale: !isFresh(weather.current.time, now, SNOW_MAX_AGE_HOURS),
    });
  }
  // The sort is stable, so the best matching station stays in front of the others.
  candidates.sort(
    (a, b) => Number(a.stale) - Number(b.stale) || RANK[a.evidence] - RANK[b.evidence],
  );
  return candidates[0] ?? NO_SNOW_VALUE;
}
