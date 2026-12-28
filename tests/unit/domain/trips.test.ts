// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { Destination, Filters, Snapshot } from '../../../src/contract/types';
import {
  DEFAULT_FAMILY,
  DEFAULT_FILTERS,
  MUNICH,
  buildTrips,
  isExcluded,
} from '../../../src/domain';
import { snowEstimate } from '../../../src/domain/snow';
import {
  NOW,
  destination,
  hoursAgo,
  observation,
  snapshot,
  station,
  tariff,
  weather,
} from '../../fixtures/domain/builders';

function trips(registry: Destination[], filters: Partial<Filters> = {}, data?: Partial<Snapshot>) {
  return buildTrips(registry, snapshot(data), {
    origin: MUNICH,
    family: DEFAULT_FAMILY,
    filters: { ...DEFAULT_FILTERS, ...filters },
    now: NOW,
  });
}

function reasons(more: Partial<Destination>, filters?: Partial<Filters>, data?: Partial<Snapshot>) {
  return trips([destination(more)], filters, data)[0]?.reasons;
}

const NO_SNOW_REPORT = observation<{ depthCm: number; location: string }>(null);
const oldSnow = observation({ depthCm: 40, location: 'Start' }, { observedAt: hoursAgo(30) });

describe('snowEstimate', () => {
  const place = destination({ snow: NO_SNOW_REPORT });
  const estimate = (...args: [Destination, ReturnType<typeof station>[], number | null]) =>
    snowEstimate(args[0], args[1], args[2] === null ? null : weather(args[2]), NOW);

  it('prefers the own value, then station, resort and model', () => {
    const resort = { snow: observation({ depthCm: 90, location: 'Berg' }, { evidence: 'resort' }) };
    expect(estimate(destination(), [station()], 5)).toMatchObject({
      depthCm: 30,
      evidence: 'trail-report',
      sourceName: 'Start',
      nearby: null,
      stale: false,
    });
    expect(estimate(destination(resort as Partial<Destination>), [station()], 5)).toMatchObject({
      depthCm: 25,
      evidence: 'station',
      sourceName: 'Teststation',
      nearby: { elevationDiffM: 50 },
    });
    expect(estimate(destination(resort as Partial<Destination>), [], 5).evidence).toBe('resort');
    expect(estimate(place, [], 5)).toMatchObject({ depthCm: 5, evidence: 'model' });
    expect(estimate(place, [], null)).toMatchObject({ depthCm: null, evidence: 'unknown' });
    expect(snowEstimate(place, [], weather(null), NOW).depthCm).toBeNull();
  });

  it('calls a value that somebody reported a resort value', () => {
    expect(estimate(place, [station({ kind: 'reported' })], null).evidence).toBe('resort');
  });

  it('keeps a measured zero', () => {
    expect(estimate(place, [station({ depthCm: 0 })], 12)).toMatchObject({
      depthCm: 0,
      evidence: 'station',
    });
  });

  it('uses only stations within 15 km and 300 m with known heights', () => {
    const at = (lat: number, elevationM: number | null) =>
      station({ location: { lat, lon: 11.6, elevationM } });
    const used = (entry: ReturnType<typeof station>) => estimate(place, [entry], null).nearby;
    expect(used(at(47.73, 1300))).not.toBeNull();
    expect(used(at(47.74, 1000))).toBeNull();
    expect(used(at(47.6, 1301))).toBeNull();
    expect(used(at(47.6, 699))).toBeNull();
    expect(used(at(47.6, null))).toBeNull();
    expect(used(station({ depthCm: null }))).toBeNull();
    const noHeight = destination({
      snow: NO_SNOW_REPORT,
      location: { lat: 47.6, lon: 11.6, elevationM: null },
    });
    expect(estimate(noHeight, [station()], null).nearby).toBeNull();
  });

  it('weighs height against distance', () => {
    const near = station({ id: 'near', location: { lat: 47.6, lon: 11.61, elevationM: 1290 } });
    const level = station({ id: 'level', location: { lat: 47.64, lon: 11.6, elevationM: 1000 } });
    expect(estimate(place, [near, level], null).nearby?.station.id).toBe('level');
  });

  it('takes a fresh weaker value before an old strong one', () => {
    const old = destination({ snow: oldSnow });
    expect(estimate(old, [], 12)).toMatchObject({ evidence: 'model', stale: false });
    expect(estimate(old, [station({ observedAt: hoursAgo(25) })], null)).toMatchObject({
      evidence: 'trail-report',
      stale: true,
    });
  });
});

describe('buildTrips', () => {
  it('joins distance, direction, weather and price', () => {
    const [trip] = trips([destination()], {}, { weather: { 'test-hill': weather(3) } });
    expect(trip?.distanceKm).toBeCloseTo(59.8, 0);
    expect(trip?.bearingDeg).toBeCloseTo(178, 0);
    expect(trip?.weather?.current.snowDepthCm).toBe(3);
    expect(trip?.price.kind).toBe('free');
    expect(trip?.reasons).toEqual([]);
  });

  it('explains the snow', () => {
    const model = { weather: { 'test-hill': weather(25) } };
    expect(reasons({ snow: NO_SNOW_REPORT })).toEqual(['snow-unknown']);
    expect(reasons({ snow: observation({ depthCm: 19, location: 'x' }) })).toEqual([
      'snow-too-low',
    ]);
    expect(reasons({ snow: observation({ depthCm: 20, location: 'x' }) })).toEqual([]);
    expect(reasons({ snow: oldSnow })).toEqual(['snow-stale']);
    expect(reasons({ snow: NO_SNOW_REPORT }, {}, model)).toEqual(['snow-not-confirmed']);
    expect(reasons({ snow: NO_SNOW_REPORT }, { snowMode: 'estimated' }, model)).toEqual([]);
    expect(reasons({ snow: NO_SNOW_REPORT }, { minSnowCm: 0 })).toEqual([]);
  });

  it('explains the status', () => {
    const at = (value: 'open' | 'closed' | 'partial' | null, hours: number) =>
      reasons({ status: observation(value, { observedAt: hoursAgo(hours) }) });
    expect(at(null, 1)).toEqual(['status-unknown']);
    expect(at('open', 7)).toEqual(['status-stale']);
    expect(at('partial', 1)).toEqual(['not-open']);
    expect(at('closed', 1)).toEqual(['not-open']);
    expect(at('closed', 7)).toEqual(['not-open', 'status-stale']);
    expect(reasons({ status: observation('closed') }, { openOnly: false })).toEqual([]);
  });

  it('explains sleds and families', () => {
    expect(reasons({ ownSledAllowed: observation<boolean>(null) })).toEqual(['own-sled-unknown']);
    expect(reasons({ ownSledAllowed: observation(false) })).toEqual(['own-sled-forbidden']);
    expect(reasons({ ownSledAllowed: observation(false) }, { ownSledOnly: false })).toEqual([]);
    expect(reasons({ familySuitable: observation<boolean>(null) })).toEqual(['family-unknown']);
    expect(reasons({ familySuitable: observation(false) })).toEqual(['not-family']);
    expect(reasons({ minAge: 6 })).toEqual([]);
    expect(reasons({ minAge: 7 })).toEqual(['too-young']);
    expect(reasons({ minAge: 7 }, { familyOnly: false })).toEqual([]);
  });

  it('explains price and place', () => {
    const parking = { tariffs: observation([tariff('parking', 8)]) };
    expect(reasons(parking, { maxPriceCents: 800 })).toEqual([]);
    expect(reasons(parking, { maxPriceCents: 799 })).toEqual(['too-expensive']);
    const entry = { tariffs: observation([tariff('entry', 1)]) };
    expect(reasons(entry, { maxPriceCents: 800 })).toEqual(['price-unknown']);
    expect(reasons(entry, { maxPriceCents: 100 })).toEqual(['too-expensive']);
    const unknown = { tariffs: observation<never[]>(null) };
    expect(reasons(unknown, { maxPriceCents: 800 })).toEqual(['price-unknown']);
    expect(reasons({}, { maxDistanceKm: 59 })).toEqual(['too-far']);
    expect(reasons({}, { maxDistanceKm: 61 })).toEqual([]);
    expect(reasons({}, { countries: ['AT'] })).toEqual(['wrong-country']);
    expect(reasons({}, { kind: 'hill' })).toEqual(['wrong-kind']);
    expect(reasons({}, { kind: 'trail', access: 'walk' })).toEqual([]);
    expect(reasons({}, { access: 'lift' })).toEqual(['wrong-access']);
    expect(reasons({ access: 'both' }, { access: 'lift' })).toEqual([]);
  });

  it('explains the weather filters', () => {
    const both = { snowingNow: true, freshSnow: true };
    const data = { weather: { 'test-hill': weather(5, { snowingNow: true, freshSnow24hCm: 1 }) } };
    expect(reasons({}, both, data)).toEqual([]);
    const dry = { weather: { 'test-hill': weather(5, { snowingNow: false, freshSnow24hCm: 0 }) } };
    expect(reasons({}, both, dry)).toEqual(['not-snowing', 'no-fresh-snow']);
  });

  it('says that the weather is unknown instead of "not snowing"', () => {
    const both = { snowingNow: true, freshSnow: true };
    expect(reasons({}, both)).toEqual(['weather-unknown']);
    const gaps = { weather: { 'test-hill': weather(5) } };
    expect(reasons({}, both, gaps)).toEqual(['weather-unknown']);
    const half = { weather: { 'test-hill': weather(5, { snowingNow: false }) } };
    expect(reasons({}, both, half)).toEqual(['not-snowing', 'weather-unknown']);
  });

  it('does not take an old forecast for the weather of now', () => {
    const at = (hours: number, filter: Partial<Filters>) =>
      reasons({}, filter, {
        weather: {
          'test-hill': weather(5, {
            snowingNow: true,
            freshSnow24hCm: 12,
            fetchedAt: hoursAgo(hours),
          }),
        },
      });
    expect(at(0.9, { snowingNow: true })).toEqual([]);
    expect(at(1.1, { snowingNow: true })).toEqual(['weather-unknown']);
    expect(at(2.9, { freshSnow: true })).toEqual([]);
    expect(at(3.1, { freshSnow: true })).toEqual(['weather-unknown']);
  });

  it('compares the depth as the page shows it, in whole centimetres', () => {
    const at = (depthCm: number) =>
      reasons({ snow: observation({ depthCm, location: 'Start' }) }, { minSnowCm: 20 });
    expect(at(19.6)).toEqual([]);
    expect(at(19.4)).toEqual(['snow-too-low']);
  });

  it('does not take a way up that the source leaves out for a "no"', () => {
    const live = { id: 'odh:1', access: 'walk' } as const;
    expect(reasons(live, { access: 'walk' })).toEqual([]);
    expect(reasons(live, { access: 'lift' })).toEqual(['access-unknown']);
  });

  it('counts a hand-checked status only on its own day in Munich', () => {
    const at = (now: string, origin: 'curated' | 'live') =>
      buildTrips(
        [
          destination({
            origin,
            status: observation('open', { observedAt: '2026-12-24T23:05:00+01:00' }),
          }),
        ],
        snapshot(),
        {
          origin: MUNICH,
          family: DEFAULT_FAMILY,
          filters: DEFAULT_FILTERS,
          now: new Date(now),
        },
      )[0];
    expect(at('2026-12-24T23:55:00+01:00', 'curated')?.status).toBe('open');
    expect(at('2026-12-25T00:30:00+01:00', 'curated')).toMatchObject({
      status: 'unknown',
      statusStale: true,
    });
    expect(at('2026-12-25T00:30:00+01:00', 'live')?.status).toBe('open');
  });

  describe('live entries', () => {
    const live = (more: Partial<Destination> = {}) =>
      destination({
        id: 'odh:1',
        name: 'Rodelbahn Testberg',
        location: { lat: 47.61, lon: 11.6, elevationM: 1100 },
        origin: 'live',
        ...more,
      });

    it('joins one place, keeps the registry id and takes the newer report', () => {
      const curated = destination({
        status: observation('open', { observedAt: hoursAgo(20) }),
        snow: NO_SNOW_REPORT,
        lengthM: 2500,
      });
      const report = live({ status: observation('closed'), lengthM: 1, ascentMinutes: 40 });
      const [trip, ...others] = trips(
        [curated],
        {},
        {
          liveDestinations: [report],
          weather: { 'odh:1': weather(7) },
        },
      );
      expect(others).toEqual([]);
      expect(trip).toMatchObject({ status: 'closed', statusStale: false });
      expect(trip?.destination).toMatchObject({
        id: 'test-hill',
        lengthM: 2500,
        ascentMinutes: 40,
        origin: 'live',
      });
      expect(trip?.snow.depthCm).toBe(30);
      expect(trip?.weather?.current.snowDepthCm).toBe(7);
    });

    it('keeps the registry report when it is newer or the only one with a time', () => {
      const status = (observedAt: string | null) =>
        trips(
          [destination()],
          {},
          {
            liveDestinations: [live({ status: observation('closed', { observedAt }) })],
          },
        )[0]?.status;
      expect(status(hoursAgo(3))).toBe('open');
      expect(status(null)).toBe('open');
      const empty = live({ status: observation('unknown') });
      expect(trips([destination()], {}, { liveDestinations: [empty] })[0]).toMatchObject({
        status: 'open',
        destination: { origin: 'curated' },
      });
    });

    it('takes a live report without time over a registry entry without time', () => {
      const old = destination({ status: observation('open', { observedAt: null }) });
      const report = live({ status: observation('closed', { observedAt: null }) });
      expect(trips([old], {}, { liveDestinations: [report] })[0]?.status).toBe('closed');
    });

    it('fills gaps only', () => {
      const gaps = destination({
        access: 'unknown',
        difficulty: 'unknown',
        ownSledAllowed: observation<boolean>(null),
        status: observation('unknown'),
      });
      const report = live({
        access: 'lift',
        difficulty: 'hard',
        ownSledAllowed: observation(false),
      });
      expect(trips([gaps], {}, { liveDestinations: [report] })[0]?.destination).toMatchObject({
        access: 'lift',
        difficulty: 'hard',
        ownSledAllowed: { value: false },
        status: { value: 'open' },
      });
    });

    it('keeps far places, other names and a second match apart', () => {
      const far = live({ id: 'far', location: { lat: 47.7, lon: 11.6, elevationM: null } });
      const other = live({ id: 'other', name: 'Rodelbahn Nachbar' });
      const liveDestinations = [live(), live({ id: 'second' }), far, other];
      const ids = trips([destination()], {}, { liveDestinations }).map(
        (trip) => trip.destination.id,
      );
      expect(ids).toEqual(['test-hill', 'second', 'far', 'other']);
    });

    it('joins the nearest of two matches', () => {
      const north = destination({
        id: 'north',
        location: { lat: 47.611, lon: 11.6, elevationM: 1 },
      });
      const report = live({ status: observation('closed') });
      const result = trips([destination(), north], {}, { liveDestinations: [report] });
      expect(result.map((trip) => trip.status)).toEqual(['open', 'closed']);
    });
  });
});

describe('filters for cost and tips', () => {
  const page = { title: 'Seite', url: 'https://example.org/tip' };
  const free = { tariffs: observation([]) };
  const paid = { tariffs: observation([tariff('parking', 5)]) };
  const unknown = { tariffs: observation<never[]>(null) };

  it('never counts an unknown price as free or as paid', () => {
    expect(reasons(free, { cost: 'free' })).toEqual([]);
    expect(reasons(paid, { cost: 'free' })).toEqual(['not-free']);
    expect(reasons(unknown, { cost: 'free' })).toEqual(['price-unknown']);
    expect(reasons(free, { cost: 'paid' })).toEqual(['not-paid']);
    expect(reasons(paid, { cost: 'paid' })).toEqual([]);
    expect(reasons(unknown, { cost: 'paid', maxPriceCents: 100 })).toEqual(['price-unknown']);
  });

  it('knows a visit that is free as long as nobody takes the lift', () => {
    const optional = {
      tariffs: observation([
        tariff('parking', 0),
        tariff('single-ascent', 25, { required: false }),
      ]),
    };
    expect(reasons(optional, { cost: 'free' })).toEqual(['extras-cost']);
    expect(reasons(optional, { cost: 'paid' })).toEqual(['extras-cost']);
    expect(trips([destination(optional)], { cost: 'free' }).map(isExcluded)).toEqual([false]);
    const open = { tariffs: observation([tariff('entry', 0)]) };
    expect(reasons(open, { cost: 'free' })).toEqual(['price-unknown']);
  });

  it('filters by type, small children and number of recommendations', () => {
    const tip = {
      category: 'local-tip',
      smallChildrenUrl: page.url,
      recommendations: [page, page],
    } as const satisfies Partial<Destination>;
    const wanted = { category: 'local-tip', smallChildren: true, recommended: true } as const;
    const more = { ...tip, recommendations: [...tip.recommendations] };
    expect(reasons(more, wanted)).toEqual([]);
    expect(reasons({ ...more, recommendations: [page] }, wanted)).toEqual(['few-recommendations']);
    expect(reasons({}, wanted)).toEqual([
      'wrong-category',
      'not-small-children',
      'few-recommendations',
    ]);
    expect(reasons(more, { category: 'official' })).toEqual(['wrong-category']);
  });

  it('leaves out only places that a filter rules out for sure', () => {
    const excluded = (more: Partial<Destination>, filters: Partial<Filters>) =>
      trips([destination(more)], filters).map(isExcluded);
    expect(excluded(paid, { cost: 'free' })).toEqual([true]);
    expect(excluded(unknown, { cost: 'free' })).toEqual([false]);
    expect(excluded({ status: observation('closed') }, {})).toEqual([false]);
  });

  it.each(['walk', 'lift'] as const)('keeps places with an unknown way up: %s', (access) => {
    for (const category of ['official', 'mapped'] as const) {
      const place = { access: 'unknown', category } as const;
      expect(reasons(place, { access })).toEqual(['access-unknown']);
      expect(trips([destination(place)], { access }).map(isExcluded)).toEqual([false]);
    }
  });
});
