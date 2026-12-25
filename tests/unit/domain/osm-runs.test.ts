// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import runsFile from '../../../registry/osm-runs.json';
import { distanceKm, loadPlaces, loadRegistry, sortTrips } from '../../../src/domain';
import { buildTrips, DEFAULT_FAMILY, DEFAULT_FILTERS, MUNICH } from '../../../src/domain';
import { addMappedRuns, mappedDestination, type OsmRun } from '../../../src/domain/osm-runs';
import { destinationErrors } from '../../../src/domain/registry';
import { NOW, snapshot } from '../../fixtures/domain/builders';

const FETCHED = '2026-12-25T01:48:49+01:00';
const run = (more: Partial<OsmRun> = {}): OsmRun => ({
  osm: 'way/1',
  name: 'Schlittenberg (Glonn)',
  place: 'Glonn',
  district: 'Landkreis Ebersberg',
  kind: 'hill',
  lat: 47.98,
  lon: 11.86,
  lengthM: null,
  lit: null,
  difficulty: 'easy',
  url: null,
  ...more,
});

describe('runs from OpenStreetMap', () => {
  const checked = loadRegistry();
  const mapped = loadPlaces().slice(checked.length);

  it('come after the checked places, are valid and claim nothing', () => {
    expect(loadPlaces().slice(0, checked.length)).toEqual(checked);
    expect(mapped.length).toBeGreaterThan(150);
    expect(new Set(mapped.map(({ id }) => id)).size).toBe(mapped.length);
    for (const place of mapped) {
      expect(destinationErrors(place), place.id).toEqual([]);
      expect(place.category).toBe('mapped');
      const facts = [place.status, place.snow, place.tariffs, place.familySuitable];
      expect(facts.map(({ value }) => value)).toEqual([null, null, null, null]);
      expect(place.status.sourceUrl).toMatch(
        /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/,
      );
      expect(distanceKm(MUNICH, place.location), place.id).toBeLessThan(135);
    }
  });

  it('name their licence', () => {
    expect(runsFile.licence).toBe('ODbL-1.0');
    expect(runsFile.attribution).toBe('© OpenStreetMap contributors');
  });

  it('read the country, the light and the link', () => {
    const tyrol = mappedDestination(
      run({ district: 'Bezirk Schwaz', place: null, lit: true, url: 'https://example.org/bahn' }),
      FETCHED,
    );
    expect(tyrol).toMatchObject({
      id: 'osm-way-1',
      country: 'AT',
      region: 'Bezirk Schwaz',
      website: 'https://example.org/bahn',
    });
    expect(tyrol.hints?.de).toContain('beleuchtet');
    expect(mappedDestination(run(), FETCHED)).toMatchObject({
      country: 'DE',
      region: 'Glonn, Landkreis Ebersberg',
      website: 'https://www.openstreetmap.org/way/1',
      hints: null,
    });
  });

  it('leave out broken entries and places that we checked', () => {
    const [first] = checked;
    if (!first) throw new Error('empty registry');
    const { lat, lon } = first.location;
    const runs = [
      run(),
      run({ osm: 'way/2', lat: 0 }),
      run({ osm: 'way/3', name: 'Ganz anders', lat, lon }),
      run({ osm: 'way/4', name: first.name, lat: lat + 0.01, lon }),
    ];
    const places = addMappedRuns([first], { fetchedAt: FETCHED, runs });
    expect(places.map(({ id }) => id)).toEqual([first.id, 'osm-way-1']);
  });

  it('stay behind a checked place with the same facts', () => {
    const near = mappedDestination(run(), FETCHED);
    const place = { ...near, id: 'checked', name: 'Z', category: 'official' as const };
    const trips = buildTrips([near, place], snapshot(), {
      origin: MUNICH,
      family: DEFAULT_FAMILY,
      filters: DEFAULT_FILTERS,
      now: NOW,
    });
    const ids = sortTrips(trips, 'recommended').map(({ destination }) => destination.id);
    expect(ids).toEqual(['checked', 'osm-way-1']);
  });
});
