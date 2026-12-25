// SPDX-License-Identifier: GPL-3.0-or-later
// The fixtures are cut from real answers of 2026-12-24.
import { describe, expect, it } from 'vitest';
import { SourceError } from '../../../src/data/errors';
import {
  AVALANCHE_URL,
  loadAvalanche,
  parseAvalanche,
} from '../../../src/data/providers/avalanche';
import {
  GEOSPHERE_META_URL,
  loadGeosphere,
  parseGeosphere,
  parseSites,
  readableName,
} from '../../../src/data/providers/geosphere';
import {
  expireStatus,
  loadOdhSled,
  loadOdhSnow,
  parseOdhSled,
  parseOdhSnow,
} from '../../../src/data/providers/odh';
import {
  isSnowing,
  loadWeather,
  parseWeather,
  weatherUrl,
} from '../../../src/data/providers/openmeteo';
import { loadSiag, parseSiag } from '../../../src/data/providers/siag';
import avalanche from '../../fixtures/data/avalanche.json';
import geosphere from '../../fixtures/data/geosphere.json';
import metadata from '../../fixtures/data/geosphere-metadata.json';
import odhSledding from '../../fixtures/data/odh-sledding.json';
import odhSnow from '../../fixtures/data/odh-snow.json';
import openMeteo from '../../fixtures/data/open-meteo.json';
import siag from '../../fixtures/data/siag.json';

const NOW = Date.parse('2026-12-24T22:00:00Z');
const now = () => NOW;

function named<T extends { name: string }>(list: T[], name: string): T {
  const found = list.find((item) => item.name === name);
  if (!found) throw new Error(`${name} is missing`);
  return found;
}

describe('Land Tirol', () => {
  const stations = parseAvalanche(avalanche, NOW);

  it('reads depth, changes, temperature, height and time', () => {
    expect(named(stations, 'Lämmerbichlalm')).toMatchObject({
      id: 'tirol-ogd:02cc5845-5c98-46fb-04e2-d9b2a7678a53',
      operator: 'LWD Tirol',
      location: { lat: 47.181266, lon: 11.751717, elevationM: 2020 },
      depthCm: 122.8,
      change24hCm: 60.2,
      change48hCm: 52.8,
      change72hCm: 51.9,
      temperatureC: -2,
      windKmh: null,
      observedAt: '2026-12-24T21:40:00.000Z',
      kind: 'measured',
    });
  });

  it('keeps measured zero apart from a missing sensor', () => {
    expect(named(stations, 'Brandenberg').depthCm).toBe(0);
    expect(named(stations, 'Schaufeljoch')).toMatchObject({
      depthCm: null,
      windKmh: 20.3,
    });
  });

  it('drops broken records and places outside the region', () => {
    const properties = { name: 'X', operator: 'HD Tirol' };
    const answer = {
      features: [
        null,
        { id: 'a', properties },
        { id: 'b', properties, geometry: { coordinates: [8, 47, 1] } },
        { properties, geometry: { coordinates: [11, 47, 1] } },
        { id: 'c', geometry: { coordinates: [11, 47, 1] } },
        { id: 'd', properties, geometry: { coordinates: [11, 47] } },
      ],
    };
    expect(parseAvalanche(answer, NOW)).toMatchObject([
      { id: 'tirol-ogd:d', operator: 'HD Tirol', observedAt: null },
    ]);
  });

  it.each([
    ['LWD Tirol/HD Tirol', 1],
    ['LWD Tirol/TIWAG', 0],
    ['Tiroler Wasserkraft AG', 0],
    [null, 0],
  ])('shows only stations that the licence covers: %s', (operator, count) => {
    const feature = {
      id: 'a',
      properties: { name: 'X', operator },
      geometry: { coordinates: [11, 47, 1500] },
    };
    expect(parseAvalanche({ features: [feature] }, NOW)).toHaveLength(count);
  });

  it('rejects an answer with another shape', () => {
    expect(() => parseAvalanche({ error: 'x' }, NOW)).toThrow(SourceError);
  });

  it('loads from the documented address', async () => {
    const urls: string[] = [];
    const get = (url: string) => {
      urls.push(url);
      return Promise.resolve(avalanche);
    };
    expect(await loadAvalanche(get, now)).toHaveLength(avalanche.features.length);
    expect(urls).toEqual([AVALANCHE_URL]);
  });
});

describe('South Tyrol', () => {
  it('reads "--" as missing, decimal commas and local time', async () => {
    const stations = await loadSiag(() => Promise.resolve(siag), now);
    expect(named(stations, 'Seiser Alm Zallinger')).toMatchObject({
      location: { lat: 46.5119, lon: 11.6888, elevationM: 2055 },
      depthCm: 90,
      change24hCm: null,
      temperatureC: -1.6,
      windKmh: 9.7,
      observedAt: '2026-12-24T21:30:00.000Z',
    });
    expect(named(stations, 'Plose').depthCm).toBeNull();
    expect(named(stations, 'Ulten Weißbrunnspitz').observedAt).toBeNull();
  });

  it('drops records without code or name', () => {
    const row = { latitude: '46,7', longitude: '11,7' };
    expect(
      parseSiag({ rows: [row, { ...row, code: 'A' }, { code: 'A', name: 'B' }] }, NOW),
    ).toEqual([]);
  });
});

describe('GeoSphere Austria', () => {
  const sites = parseSites(metadata);

  it('takes the newest step that has a value, with its own time', () => {
    const stations = parseGeosphere(geosphere, sites, NOW);
    expect(named(stations, 'Hochfilzen')).toMatchObject({
      id: 'geosphere:11339',
      depthCm: 55,
      temperatureC: 0.1,
      observedAt: '2026-12-24T21:50:00.000Z',
      location: { elevationM: 962 },
    });
    expect(named(stations, 'Pitztaler Gletscher').depthCm).toBeNull();
    // Minus one is the noise of the sensor on bare ground.
    expect(named(stations, 'Dornbirn').depthCm).toBe(0);
  });

  it('uses the older step when the newest one is still empty', () => {
    const site = sites[0];
    if (!site) throw new Error('no site');
    const answer = (SCHNEE: unknown, TL: unknown) => ({
      timestamps: ['2026-12-24T21:40+00:00', '2026-12-24T21:50+00:00'],
      features: [{ properties: { station: site.id, parameters: { SCHNEE, TL } } }],
    });
    expect(
      parseGeosphere(answer({ data: [12, null] }, { data: [1, 2] }), sites, NOW),
    ).toMatchObject([{ depthCm: 12, temperatureC: 2, observedAt: '2026-12-24T21:40:00.000Z' }]);
    expect(parseGeosphere(answer(null, { data: [null, 2] }), sites, NOW)).toMatchObject([
      { depthCm: null, temperatureC: 2, observedAt: '2026-12-24T21:50:00.000Z' },
    ]);
    expect(parseGeosphere(answer(null, null), sites, NOW)).toMatchObject([
      { depthCm: null, observedAt: null },
    ]);
  });

  it('ignores unknown stations, inactive sites, odd ids and places outside', () => {
    expect(sites).toHaveLength(metadata.stations.length - 1);
    const features = [{ properties: { station: 'other' } }];
    expect(parseGeosphere({ timestamps: [], features }, sites, NOW)).toEqual([]);
    const site = { id: '1', name: 'A', lat: 47, lon: 11 };
    const stations = [
      { ...site, is_active: false },
      { ...site, id: '1&x=2' },
      { ...site, name: '' },
    ];
    expect(parseSites({ stations })).toEqual([]);
  });

  it('writes names readably', () => {
    expect(readableName('HINTERTUX/ZILLERTAL')).toBe('Hintertux/Zillertal');
    expect(readableName('ST. PÖLTEN')).toBe('St. Pölten');
  });

  it('splits long station lists into short addresses', async () => {
    const stations = Array.from({ length: 150 }, (_, i) => ({
      id: String(i),
      name: 'A',
      lat: 47,
      lon: 11,
    }));
    const urls: string[] = [];
    const get = (url: string) => {
      urls.push(url);
      return Promise.resolve(
        url === GEOSPHERE_META_URL ? { stations } : { timestamps: [], features: [] },
      );
    };
    expect(await loadGeosphere(get, now)).toEqual([]);
    expect(urls).toHaveLength(3);
    expect(Math.max(...urls.map((url) => url.length))).toBeLessThan(1_000);
  });
});

describe('Open Data Hub: snow reports', () => {
  it('reads reported depths with local time', async () => {
    const stations = await loadOdhSnow(() => Promise.resolve(odhSnow), now);
    expect(named(stations, '1.600 m - Falzeben')).toMatchObject({
      depthCm: 65,
      change24hCm: null,
      observedAt: '2026-12-21T09:27:31.810Z',
      kind: 'reported',
      location: { elevationM: 1640 },
    });
  });

  it('does not take time stamps and zeros of a program for readings', () => {
    const stations = parseOdhSnow(odhSnow, NOW);
    expect(named(stations, 'Zans')).toMatchObject({ depthCm: 30, observedAt: null });
    expect(named(stations, 'Watles Umlaufbahn')).toMatchObject({ depthCm: null, observedAt: null });
  });

  it('lets a depth with the time stamp of a program expire too', () => {
    const later = parseOdhSnow(odhSnow, Date.parse('2026-12-30T00:00:00Z'));
    expect(named(later, 'Zans')).toMatchObject({ depthCm: null, observedAt: null });
  });

  it('reads a zero with fresh snow as unknown and a plain zero as zero', () => {
    const item = {
      Id: 'a b',
      Shortname: 'A',
      Active: true,
      SnowHeight: '0',
      LastUpdate: '2026-12-24T10:00:00',
      GpsInfo: [{ Latitude: 46.7, Longitude: 11.7 }],
    };
    const parse = (change: object) => parseOdhSnow({ Items: [{ ...item, ...change }] }, NOW);
    expect(parse({ newSnowHeight: '40' })).toMatchObject([{ depthCm: null }]);
    expect(parse({ newSnowHeight: null })).toMatchObject([
      { depthCm: 0, sourceUrl: expect.stringContaining('a%20b') as string },
    ]);
    expect(parse({ Active: false })).toEqual([]);
    expect(parse({ GpsInfo: null })).toEqual([]);
    expect(parse({ Id: null })).toEqual([]);
    expect(parse({ Shortname: null })).toEqual([]);
  });
});

describe('Open Data Hub: sledding runs', () => {
  it('reads a run with a fresh status', async () => {
    const runs = await loadOdhSled(() => Promise.resolve(odhSledding), now);
    expect(named(runs, 'Rodelbahn Speikboden - Weißenbach')).toMatchObject({
      region: 'Ahrntal',
      country: 'IT',
      access: 'lift',
      elevationGainM: 700,
      kind: 'trail',
      origin: 'live',
      status: {
        value: 'open',
        observedAt: '2026-12-24T08:37:20.281Z',
        validUntil: '2026-12-26T08:37:20.281Z',
        evidence: 'trail-report',
      },
      ownSledAllowed: { value: null },
      familySuitable: { value: null },
      snow: { value: null },
      tariffs: { value: null },
    });
  });

  it('makes old flags unknown, open and closed alike', () => {
    const runs = parseOdhSled(odhSledding, NOW);
    expect(named(runs, 'Allriss Rodelbahn').status.value).toBe('unknown');
    expect(named(runs, 'Fantiland - Übungshang und Rodelpiste - Oclini').status.value).toBe(
      'unknown',
    );
  });

  it('leaves out coasters, places without position and Switzerland', () => {
    const names = parseOdhSled(odhSledding, NOW).map(({ name }) => name);
    expect(names).not.toContain('Alpine Coaster');
    expect(names).not.toContain('Rodelbahn Korer');
    expect(names).not.toContain('Schlittelweg Lü-Tschierv');
  });

  const run = {
    Id: '1',
    Shortname: 'A',
    Active: true,
    IsOpen: false,
    LastChange: '2026-12-24T10:00:00Z',
    TagIds: ['tobbogan run'],
    GpsInfo: [
      { Gpstype: 'position', Latitude: 46.7, Longitude: 11.7, Altitude: 1500 },
      { Gpstype: 'arrivalpoint', Latitude: 46.7, Longitude: 11.7, Altitude: 1600 },
      { Gpstype: 'carparking', Latitude: 46.71, Longitude: 11.71 },
    ],
  };
  const parse = (change: object) => parseOdhSled({ Items: [{ ...run, ...change }] }, NOW);

  it('fills missing fields with unknown', () => {
    expect(parse({})).toMatchObject([
      {
        id: 'odh:1',
        name: 'A',
        region: 'Südtirol',
        website: 'https://www.suedtirol.info/de/de',
        parking: { lat: 46.71, lon: 11.71 },
        access: 'unknown',
        elevationGainM: null,
        minAge: null,
        status: { value: 'closed' },
      },
    ]);
    expect(parse({ FeetClimb: true })).toMatchObject([{ access: 'walk', parking: { lat: 46.71 } }]);
    expect(parse({ FeetClimb: true, LiftAvailable: true })).toMatchObject([{ access: 'both' }]);
  });

  it('never invents a status', () => {
    // An edit without a flag is no report about the run, so it must not beat an older one.
    expect(parse({ IsOpen: null })).toMatchObject([
      { status: { value: 'unknown', observedAt: null, validUntil: null } },
    ]);
    expect(parse({ LastChange: null, IsOpen: true })).toMatchObject([
      { status: { value: 'unknown', validUntil: null } },
    ]);
  });

  it('drops runs that are not active or have no id', () => {
    expect(parse({ Active: false })).toEqual([]);
    expect(parse({ Id: '' })).toEqual([]);
    expect(parse({ Shortname: '' })).toEqual([]);
    expect(parse({ TagIds: [] })).toEqual([]);
    expect(parse({ GpsInfo: [] })).toEqual([]);
  });

  it('lets a status expire later', () => {
    const [destination] = parse({ IsOpen: true });
    if (!destination) throw new Error('no run');
    expect(expireStatus(destination, NOW)).toBe(destination);
    const later = expireStatus(destination, NOW + 72 * 3_600_000);
    expect(later.status).toMatchObject({
      value: 'unknown',
      observedAt: '2026-12-24T10:00:00.000Z',
    });
  });
});

describe('Open-Meteo', () => {
  const [first] = openMeteo;
  const places = [
    { id: 'a', location: { lat: 47.6488, lon: 11.8936, elevationM: 1100 } },
    { id: 'b', location: { lat: 47.21, lon: 10.98, elevationM: 2020 } },
  ];

  it('asks for all places at once and leaves out unknown elevations', () => {
    expect(weatherUrl(places)).toContain(
      'latitude=47.6488,47.21&longitude=11.8936,10.98&elevation=1100,2020&',
    );
    const place = { id: 'c', location: { lat: 47, lon: 11, elevationM: null } };
    expect(weatherUrl([...places, place])).not.toContain('elevation=');
  });

  it('converts metres to centimetres and builds the time tables', () => {
    const weather = parseWeather(first, NOW);
    expect(weather.current).toMatchObject({
      time: '2026-12-24T21:45:00.000Z',
      temperatureC: 4,
      feelsLikeC: -1,
      windKmh: 22,
      gustKmh: 50.4,
      weatherCode: 61,
      snowDepthCm: 0,
      snowfallCm: 0,
    });
    expect(weather.snowingNow).toBe(false);
    expect(weather.hourly).toHaveLength(72);
    // From midnight in Munich on, also the hours that are over.
    expect(weather.hourly[0]?.time).toBe('2026-12-23T23:00:00.000Z');
    expect(weather.daily.map(({ date }) => date)[0]).toBe('2026-12-24');
    expect(weather.daily[1]).toMatchObject({ date: '2026-12-25', minC: 1.4, maxC: 4.7 });
    expect(weather.freshSnow24hCm).not.toBeNull();
    expect(weather.freshSnow72hCm).not.toBeNull();
  });

  const hourOf = (index: number) => (NOW - (71 - index) * 3_600_000) / 1_000;
  const small = (snowfall: (number | null)[], units = { snowfall: 'cm', snow_depth: 'm' }) => ({
    utc_offset_seconds: 3_600,
    current: { time: NOW / 1_000, snow_depth: 0.35, snowfall: -1 },
    current_units: units,
    hourly: { time: snowfall.map((_, i) => hourOf(i + 72 - snowfall.length)), snowfall },
    hourly_units: units,
    daily: { time: [null] },
  });

  it('adds showers to the rain and keeps an unknown rain unknown', () => {
    const units = { rain: 'mm', showers: 'mm' };
    const answer = {
      ...small([0, 0, 0]),
      hourly: { time: [69, 70, 71].map(hourOf), rain: [1, 2, null], showers: [0.5, null, 3] },
      hourly_units: units,
    };
    expect(parseWeather(answer, NOW).hourly.map(({ rainMm }) => rainMm)).toEqual([1.5, 2, null]);
  });

  it('sums fresh snow only when every hour is known', () => {
    const full = parseWeather(small(Array.from({ length: 72 }, () => 0.5)), NOW);
    expect(full).toMatchObject({ freshSnow24hCm: 12, freshSnow48hCm: 24, freshSnow72hCm: 36 });
    const gap = parseWeather(small([null, ...Array.from({ length: 47 }, () => 1)]), NOW);
    expect(gap).toMatchObject({ freshSnow24hCm: 24, freshSnow48hCm: null, freshSnow72hCm: null });
  });

  it('adds the exact snow of each hour and rounds only the sum', () => {
    const light = parseWeather(small(Array.from({ length: 72 }, () => 0.07)), NOW);
    expect(light).toMatchObject({ freshSnow24hCm: 1.7, freshSnow48hCm: 3.4, freshSnow72hCm: 5 });
  });

  it('never guesses a unit and rejects negative snow', () => {
    expect(parseWeather(small([]), NOW).current).toMatchObject({
      snowDepthCm: 35,
      snowfallCm: null,
      temperatureC: null,
    });
    const feet = parseWeather(small([], { snowfall: 'inch', snow_depth: 'ft' }), NOW);
    expect(feet.current.snowDepthCm).toBeNull();
    expect(feet.snowingNow).toBeNull();
  });

  it('knows snow by amount or by weather code', () => {
    expect(isSnowing(0.1, null)).toBe(true);
    expect(isSnowing(0, 73)).toBe(true);
    expect(isSnowing(null, 73)).toBe(true);
    expect(isSnowing(0, 61)).toBe(false);
    expect(isSnowing(null, 61)).toBeNull();
    expect(isSnowing(0, null)).toBeNull();
  });

  it('reads one place as an object and more places as a list', async () => {
    const one = await loadWeather(() => Promise.resolve(first), now, places.slice(0, 1));
    expect([...one.keys()].map(({ id }) => id)).toEqual(['a']);
    const two = await loadWeather(() => Promise.resolve(openMeteo), now, places);
    expect([...two.keys()].map(({ id }) => id)).toEqual(['a', 'b']);
  });

  it('rejects answers that do not fit the question', async () => {
    await expect(loadWeather(() => Promise.resolve([first]), now, places)).rejects.toThrow(
      'malformed',
    );
    expect(() => parseWeather({}, NOW)).toThrow('malformed');
    expect(() => parseWeather({ ...small([]), utc_offset_seconds: null }, NOW)).toThrow(
      'malformed',
    );
  });
});
