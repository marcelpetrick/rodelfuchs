// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { Destination, UiLang, Weather } from '../../../src/contract/types';
import { parseWeather, weatherUrl } from '../../../src/data/providers/openmeteo';
import { loadPlaces } from '../../../src/domain';
import { dayWarnings, officialWarnings } from '../../../src/domain/warnings';
import { destination, NOW, weather } from '../../fixtures/domain/builders';

type Hour = Weather['hourly'][number];
const EMPTY = {
  temperatureC: null,
  snowfallCm: null,
  rainMm: null,
  snowDepthCm: null,
  weatherCode: null,
};
const hours = (values: [time: string, change: Partial<Hour>][]): Weather =>
  weather(null, { hourly: values.map(([time, change]) => ({ time, ...EMPTY, ...change })) });
const SNOW = { depthCm: 20, stale: false };

describe('strong gusts', () => {
  const gust = (...values: (number | null)[]): number | null =>
    dayWarnings(
      hours(values.map((gustKmh, i) => [`2026-12-25T${10 + i}:00:00Z`, { gustKmh }])),
      SNOW,
      NOW,
    ).gustKmh;

  it('count from the lowest warning level of the DWD on', () => {
    expect(gust(49.9)).toBeNull();
    expect(gust(50)).toBe(50);
  });

  it('take the highest known value and pass over a missing hour', () => {
    expect(gust(55, null, 72.4, 60)).toBe(72.4);
  });

  it('stay silent when nothing is known, also in a record from before the field', () => {
    expect(gust(null)).toBeNull();
    expect(dayWarnings(hours([['2026-12-25T11:00:00Z', {}]]), SNOW, NOW).gustKmh).toBeNull();
    expect(dayWarnings(hours([]), SNOW, NOW).gustKmh).toBeNull();
  });

  it('count from 9 to 16 h in Munich, and from 16 h on those of tomorrow', () => {
    const two = hours([
      ['2026-12-25T08:00:00Z', { gustKmh: 99 }],
      ['2026-12-25T09:00:00Z', { gustKmh: 51 }],
      ['2026-12-25T15:00:00Z', { gustKmh: 52 }],
      ['2026-12-25T16:00:00Z', { gustKmh: 98 }],
      ['2026-12-26T11:00:00Z', { gustKmh: 65 }],
    ]);
    expect(dayWarnings(two, SNOW, NOW)).toMatchObject({ day: 'today', gustKmh: 52 });
    const evening = new Date('2026-12-25T15:00:00Z');
    expect(dayWarnings(two, SNOW, evening)).toMatchObject({ day: 'tomorrow', gustKmh: 65 });
  });
});

it('gusts that are over are no warning any more', () => {
  const day = hours([
    ['2026-12-25T09:00:00Z', { gustKmh: 90 }],
    ['2026-12-25T14:00:00Z', { gustKmh: 55 }],
  ]);
  expect(dayWarnings(day, SNOW, new Date('2026-12-25T08:30:00Z')).gustKmh).toBe(90);
  expect(dayWarnings(day, SNOW, new Date('2026-12-25T10:00:00Z')).gustKmh).toBe(55);
  expect(dayWarnings(day, SNOW, new Date('2026-12-25T14:00:00Z')).gustKmh).toBeNull();
});

describe('thaw', () => {
  const thaw = (temperatures: (number | null)[], snow: typeof SNOW | object = SNOW): boolean =>
    dayWarnings(
      hours(
        temperatures.map((temperatureC, i) => [`2026-12-25T${10 + i}:00:00Z`, { temperatureC }]),
      ),
      { ...SNOW, ...snow },
      NOW,
    ).thaw;

  it('needs three hours with 2 °C or more, so a short sunny noon is none', () => {
    expect(thaw([2, 2, 2])).toBe(true);
    expect(thaw([2, null, 5, 3])).toBe(true);
    expect(thaw([1.9, 8, 8])).toBe(false);
    expect(thaw([null, null, null])).toBe(false);
  });

  it('counts warm hours that are over, because wet snow stays wet', () => {
    const morning = hours(
      ['09', '10', '11'].map((hour) => [`2026-12-25T${hour}:00:00Z`, { temperatureC: 4 }]),
    );
    expect(dayWarnings(morning, SNOW, new Date('2026-12-25T14:00:00Z')).thaw).toBe(true);
  });

  it('needs known snow on the ground', () => {
    expect(thaw([5, 5, 5], { depthCm: 1 })).toBe(true);
    expect(thaw([5, 5, 5], { depthCm: 0.4 })).toBe(false);
    expect(thaw([5, 5, 5], { depthCm: null })).toBe(false);
    expect(thaw([5, 5, 5], { stale: true })).toBe(false);
  });
});

describe('gusts of each hour in the forecast', () => {
  const at = NOW.getTime() / 1_000;
  const parsed = (hourly: object, unit = 'km/h'): unknown[] =>
    parseWeather(
      {
        utc_offset_seconds: 3_600,
        current: { time: at },
        hourly: { time: [at, at + 3_600], ...hourly },
        hourly_units: { wind_gusts_10m: unit },
        daily: { time: [] },
      },
      NOW.getTime(),
    ).hourly.map(({ gustKmh }) => gustKmh);

  it('are part of the request that the page sends anyway', () => {
    const { searchParams } = new URL(
      weatherUrl([{ id: 'a', location: { lat: 47, lon: 11, elevationM: null } }]),
    );
    expect(searchParams.get('hourly')?.split(',')).toContain('wind_gusts_10m');
  });

  it('follow the unit of the answer, and what is missing stays unknown', () => {
    expect(parsed({ wind_gusts_10m: [61.2, null] })).toEqual([61.2, null]);
    expect(parsed({ wind_gusts_10m: [20, -1] }, 'm/s')).toEqual([72, null]);
    expect(parsed({ wind_gusts_10m: [30, 30] }, 'kn')).toEqual([null, null]);
    expect(parsed({})).toEqual([null, null]);
  });
});

describe('official warnings', () => {
  const of = (change: Partial<Destination>, lang: UiLang = 'de') => {
    const { avalanche, weather: forecast } = officialWarnings(destination(change), lang);
    return [avalanche?.url, forecast?.url];
  };
  const BAVARIA = [
    'https://lawinenwarndienst.bayern.de/',
    'https://www.dwd.de/DE/wetter/warnungen/warnWetter_node.html',
  ];
  const GEOSPHERE = 'https://warnungen.zamg.at/';

  it('come from the authorities of the region', () => {
    expect(of({ country: 'DE', region: 'Tegernsee' })).toEqual(BAVARIA);
    expect(of({ country: 'DE', region: 'Sachrang, Landkreis Rosenheim' })).toEqual(BAVARIA);
    expect(of({ country: 'AT', region: 'Stubaital' })).toEqual([
      'https://lawinen.report/',
      GEOSPHERE,
    ]);
    expect(of({ country: 'IT', region: 'Südtirol' })).toEqual([
      'https://lawinen.report/',
      'https://wetter.provinz.bz.it/',
    ]);
  });

  it('know that Pinzgau belongs to Salzburg and not to Tyrol', () => {
    const salzburg = ['https://lawine.salzburg.at/', GEOSPHERE];
    expect(of({ country: 'AT', region: 'Pinzgau' })).toEqual(salzburg);
    expect(of({ country: 'AT', region: 'Bramberg, Bezirk Zell am See' })).toEqual(salzburg);
  });

  it('open in German for German visitors and in English for the others', () => {
    for (const lang of ['en', 'fr', 'es', 'it'] as const) {
      expect(of({ country: 'IT', region: 'Südtirol' }, lang)).toEqual([
        'https://avalanche.report/',
        'https://weather.provinz.bz.it/',
      ]);
    }
  });

  it('compare names as people read them, whatever the bytes are', () => {
    expect(of({ country: 'DE', region: 'Allgäu'.normalize('NFD') })).toEqual(BAVARIA);
  });

  it('take a live place for South Tyrol only when that source has sent it', () => {
    const live = { country: 'IT', region: 'Gossensass', origin: 'live' } as const;
    expect(of({ ...live, id: 'odh:1' })).toEqual([
      'https://lawinen.report/',
      'https://wetter.provinz.bz.it/',
    ]);
    expect(of({ ...live, id: 'other:1' })).toEqual([undefined, undefined]);
    // Without a tourist association the source also sends runs in Switzerland.
    expect(of({ ...live, id: 'odh:2', region: 'Südtirol' })).toEqual([undefined, undefined]);
  });

  it('keep only the national weather service for an unknown region', () => {
    expect(of({ country: 'DE', region: 'Harz' })).toEqual([undefined, BAVARIA[1]]);
    expect(of({ country: 'AT', region: 'Arlberg' })).toEqual([undefined, GEOSPHERE]);
    // The same name in another country is another place.
    expect(of({ country: 'AT', region: 'Allgäu' })).toEqual([undefined, GEOSPHERE]);
  });

  it('know every region of the places in this repository', () => {
    const places = loadPlaces().map((place) => ({
      region: place.region.replace(/^.*, /, ''),
      ...officialWarnings(place, 'de'),
    }));
    expect(places.filter((place) => place.weather === null)).toEqual([]);
    // Only the lowland has no avalanche service. A new region must be sorted in here or there.
    const without = places.filter(({ avalanche }) => avalanche === null);
    expect([...new Set(without.map(({ region }) => region))].sort()).toEqual([
      'Augsburg',
      'Ebersberg',
      'Landkreis Altötting',
      'Landkreis Augsburg',
      'Landkreis Dachau',
      'Landkreis Ebersberg',
      'Landkreis Erding',
      'Landkreis Freising',
      'Landkreis Fürstenfeldbruck',
      'Landkreis München',
      'Landkreis Starnberg',
      'Landkreis Unterallgäu',
      'Landkreis Weilheim-Schongau',
      'München',
      'Pfaffenwinkel',
      'Rosenheim',
    ]);
  });
});
