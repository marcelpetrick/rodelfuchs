// SPDX-License-Identifier: GPL-3.0-or-later
import runsFile from '../../registry/osm-runs.json';
import type { Destination, Observation } from '../contract/types';
import { distanceKm } from './geo';
import { SAME_PLACE_MAX_KM } from './merge';
import { destinationErrors, loadRegistry } from './registry';
import { similarNames } from './text';

/** One entry of registry/osm-runs.json. */
export interface OsmRun {
  /** Type and number of the object, for example 'relation/123'. */
  osm: string;
  name: string;
  /** The nearest village. */
  place: string | null;
  district: string;
  kind: 'hill' | 'trail';
  lat: number;
  lon: number;
  lengthM: number | null;
  lit: boolean | null;
  difficulty: Destination['difficulty'];
  url: string | null;
}

/** Two points this near are the same hill, also when the names differ. */
const SAME_HILL_KM = 0.35;

export const LIT_HINT = { de: 'Laut Karte beleuchtet.', en: 'Lit, says the map.' };

/** A run that people drew in OpenStreetMap. Everything that the map does not say stays unknown. */
export function mappedDestination(run: OsmRun, fetchedAt: string): Destination {
  const osmUrl = `https://www.openstreetmap.org/${run.osm}`;
  const unknown: Observation<never> = {
    value: null,
    sourceUrl: osmUrl,
    observedAt: null,
    fetchedAt,
    validUntil: null,
    evidence: 'unknown',
  };
  return {
    id: `osm-${run.osm.replace('/', '-')}`,
    name: run.name,
    region: [run.place, run.district].filter(Boolean).join(', '),
    country: run.district.startsWith('Bezirk ') ? 'AT' : 'DE',
    website: run.url ?? osmUrl,
    location: { lat: run.lat, lon: run.lon, elevationM: null },
    parking: null,
    kind: run.kind,
    lengthM: run.lengthM,
    ascentMinutes: null,
    elevationGainM: null,
    access: 'unknown',
    difficulty: run.difficulty,
    minAge: null,
    ownSledAllowed: unknown,
    familySuitable: unknown,
    snow: unknown,
    status: unknown,
    tariffs: unknown,
    webcamUrl: null,
    openingHours: null,
    hints: run.lit === true ? LIT_HINT : null,
    category: 'mapped',
    smallChildrenUrl: null,
    recommendations: [],
    origin: 'curated',
  };
}

/** The checked places first, then the runs from OpenStreetMap that are not among them. */
export function addMappedRuns(
  checked: Destination[],
  file: { fetchedAt: string; runs: OsmRun[] },
): Destination[] {
  const isKnown = (run: Destination): boolean =>
    checked.some((place) => {
      const km = distanceKm(place.location, run.location);
      return km < SAME_HILL_KM || (km < SAME_PLACE_MAX_KM && similarNames(place.name, run.name));
    });
  const mapped = file.runs
    .map((run) => mappedDestination(run, file.fetchedAt))
    .filter((run) => destinationErrors(run).length === 0 && !isKnown(run));
  return [...checked, ...mapped];
}

/** Every place that the page knows without a network. */
export function loadPlaces(): Destination[] {
  return addMappedRuns(loadRegistry(), runsFile as { fetchedAt: string; runs: OsmRun[] });
}
