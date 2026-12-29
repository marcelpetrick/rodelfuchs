// SPDX-License-Identifier: GPL-3.0-or-later
// Synthetic answers of the data sources. The shapes follow real answers of
// 2026-12-24; the values are invented. Times are relative to now.
import { terrariumPng } from '../fixtures/map/png.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export interface Answer {
  type: string;
  body: string | Buffer;
}

const json = (value: unknown): Answer => ({
  type: 'application/json',
  body: JSON.stringify(value),
});

/** For example 2026-12-24T22:50:00+01:00 */
function berlin(date: Date): string {
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    dateStyle: 'short',
    timeStyle: 'medium',
  })
    .format(date)
    .replace(' ', 'T');
  const hours = Math.round((Date.parse(`${local}Z`) - date.getTime()) / HOUR);
  return `${local}+0${hours}:00`;
}

const ago = (ms: number): Date => new Date(Date.now() - ms);

function avalancheReport(): Answer {
  const station = (
    id: string,
    name: string,
    coordinates: [number, number, number],
    values: Record<string, number>,
  ): object => ({
    id,
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties: {
      ...values,
      'LWD-Region': 'AT-07-16 Tuxer Alpen Ost',
      date: berlin(ago(20 * MINUTE)),
      name,
      operator: 'LWD Tirol',
      operatorLink: 'https://lawine.tirol.gv.at/',
      plot: id,
    },
  });
  return json({
    type: 'FeatureCollection',
    features: [
      station('e2e-high', 'Testhorn Nord', [11.74, 47.2, 2020], {
        HS: 122.8,
        HSD24: 10.4,
        HSD48: 12.75,
        HSD72: 20.1,
        LT: -2,
      }),
      station('e2e-zero', 'Testwiese Süd', [11.4, 47.35, 900], { HS: 0, HSD24: 0, LT: 4.1 }),
      station('e2e-none', 'Testgrat', [11.13, 47.24, 2419], { LT: -4.1, WG: 52.4 }),
    ],
  });
}

function southTyrol(): Answer {
  return json({
    rows: [
      {
        altitude: 2152,
        categoryId: 3,
        code: 'E2E01',
        dd: 'NE',
        ff: '1.4',
        hs: '104',
        id: 800,
        lastUpdated: berlin(ago(15 * MINUTE)).slice(0, 19),
        latitude: '46,8417',
        longitude: '12,2096',
        name: 'Testalm',
        n: '--',
        p: '--',
        rh: '99',
        t: '-3.4',
        wMax: '8.6',
        measurements: [],
      },
    ],
  });
}

const TAWES = [
  { id: '11266', name: 'TESTKIRCH', lat: 47.4994, lon: 11.7067, altitude: 931, snow: 24 },
  { id: '11320', name: 'TESTBRUCK', lat: 47.26, lon: 11.3842, altitude: 578, snow: 0 },
];

/** One reading at noon of each day, 2 cm less each day. The third day before now has none. */
function snowHistory(url: URL): Answer {
  const id = url.searchParams.get('station_ids');
  const first = Date.parse(url.searchParams.get('start') ?? '');
  const days = (Date.now() - first) / (24 * 60 * MINUTE);
  const noons = Array.from({ length: Math.floor(days) }, (_, day) => day);
  const at = (day: number): Date => new Date(first + (day * 24 + 12) * 60 * MINUTE);
  return json({
    timestamps: noons.map((day) => `${at(day).toISOString().slice(0, 16)}+00:00`),
    features: [
      {
        type: 'Feature',
        properties: {
          parameters: {
            SCHNEE: {
              name: 'Schneehöhe',
              unit: 'cm',
              data: noons.map((day) =>
                noons.length - day === 3 ? null : 24 + 2 * (noons.length - day),
              ),
            },
          },
          station: id,
        },
      },
    ],
  });
}

function geosphere(url: URL): Answer {
  if (url.pathname.endsWith('/metadata')) {
    return json({
      title: 'TAWES',
      parameters: [
        { name: 'SCHNEE', long_name: 'Schneehöhe', desc: 'Schneehöhe', unit: 'cm' },
        { name: 'TL', long_name: 'Lufttemperatur', desc: 'Lufttemperatur', unit: '°C' },
      ],
      stations: TAWES.map(({ id, name, lat, lon, altitude }) => ({
        type: 'INDIVIDUAL',
        id,
        name,
        state: 'Tirol',
        lat,
        lon,
        altitude,
        valid_from: '2016-06-28T00:00:00',
        valid_to: '2100-01-01T00:00:00',
        is_active: true,
      })),
    });
  }
  if (url.pathname.includes('/station/historical/')) return snowHistory(url);
  const wanted = (url.searchParams.get('parameters') ?? 'SCHNEE').split(',');
  const reading = (name: string, snow: number): object => {
    if (name === 'SCHNEE') return { name: 'Schneehöhe', unit: 'cm', data: [snow] };
    if (name === 'TL') return { name: 'Lufttemperatur', unit: '°C', data: [-3.6] };
    return { name, unit: '', data: [null] };
  };
  return json({
    media_type: 'application/json',
    type: 'FeatureCollection',
    version: 'v1',
    timestamps: [
      `${ago(10 * MINUTE)
        .toISOString()
        .slice(0, 15)}0+00:00`,
    ],
    features: TAWES.map(({ id, lat, lon, snow }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        parameters: Object.fromEntries(wanted.map((name) => [name, reading(name, snow)])),
        station: id,
      },
    })),
  });
}

function openDataHub(url: URL): Answer {
  const names = (title: string): object => ({
    de: { Title: title, Language: 'de' },
    en: { Title: title, Language: 'en' },
  });
  const point = (type: string, lat: number, lon: number, altitude: number): object => ({
    Gpstype: type,
    Latitude: lat,
    Longitude: lon,
    Altitude: altitude,
    AltitudeUnitofMeasure: 'm',
  });
  if (/measuringpoint/i.test(url.pathname)) {
    return json({
      TotalResults: 1,
      Items: [
        {
          Id: 'E2EMEASURE',
          Active: true,
          Source: 'lts',
          Detail: names('1.600 m - Testeben'),
          GpsInfo: [point('position', 46.6663, 11.2415, 1640)],
          Shortname: '1.600 m - Testeben',
          SnowHeight: '65',
          Temperature: null,
          LastUpdate: berlin(ago(2 * HOUR)).slice(0, 19),
          LicenseInfo: { License: 'CC0', ClosedData: false },
        },
      ],
    });
  }
  const run = (id: string, title: string, open: boolean, lat: number): object => ({
    Id: id,
    Type: 'Winter',
    SubType: 'Rodelbahnen',
    Active: true,
    IsOpen: open,
    Difficulty: '2',
    Source: 'lts',
    Shortname: title,
    LastChange: ago(3 * HOUR).toISOString(),
    Detail: names(title),
    ContactInfos: {
      de: { Url: 'https://www.example.org/rodelbahn', Language: 'de' },
      en: { Url: 'https://www.example.org/sledding', Language: 'en' },
    },
    GpsInfo: [point('startingpoint', lat, 11.32, 1880), point('arrivalpoint', lat, 11.33, 1500)],
    GpsPoints: { position: point('position', lat, 11.32, 1880) },
    LicenseInfo: { License: 'CC0', ClosedData: false },
    DistanceLength: 3100,
    AltitudeDifference: 380,
    LiftAvailable: false,
    TagIds: ['sledging', 'tobbogan run'],
    ODHTags: [],
    SmgTags: ['rodelbahnen'],
    HasLanguage: ['de', 'en'],
  });
  const runs = [
    run('E2ERUN1', 'Test-Rodelbahn offen', true, 46.95),
    run('E2ERUN2', 'Test-Rodelbahn zu', false, 46.9),
  ];
  const isFirstPage = (url.searchParams.get('pagenumber') ?? '1') === '1';
  return json({
    TotalResults: runs.length,
    TotalPages: 1,
    CurrentPage: 1,
    NextPage: null,
    Items: isFirstPage ? runs : [],
  });
}

const METEO_RULES: [pattern: RegExp, unit: string, value: number][] = [
  [/^snow_depth/, 'm', 0.31],
  [/^snowfall/, 'cm', 0.5],
  [/^weather_code/, 'wmo code', 73],
  [/temperature.*max$/, '°C', 1.2],
  [/temperature/, '°C', -4.3],
  [/^wind/, 'km/h', 12],
  [/rain|precipitation|showers/, 'mm', 0],
];

/** Rain in the north, both in the middle, snow in the south, and a dry strip in the west. */
function rainAndSnow(url: URL): Answer {
  const query = url.searchParams;
  const list = (name: string): number[] => (query.get(name) ?? '').split(',').map(Number);
  const longitudes = list('longitude');
  const start = Math.floor(Date.now() / HOUR) * HOUR;
  const wholeDays = query.has('forecast_days');
  const localHour = Number(berlin(new Date(start)).slice(11, 13));
  const first = wholeDays ? start - localHour * HOUR : start;
  const times = Array.from({ length: wholeDays ? 72 : 48 }, (_, i) => (first + i * HOUR) / 1000);
  const points = list('latitude').map((latitude, index) => {
    const longitude = longitudes[index] ?? 0;
    const middle = longitude < 12.5 ? 1240 : 1660;
    const snowLine = latitude > 47.8 ? 2300 : latitude > 46.9 ? middle : -50;
    const amount = longitude < 10.1 ? 0 : 1.2;
    const every = (value: number): number[] => times.map(() => value);
    return {
      latitude,
      longitude,
      elevation: 1144,
      hourly_units: {
        time: 'unixtime',
        precipitation: 'mm',
        rain: 'mm',
        showers: 'mm',
        snowfall: 'cm',
        temperature_2m: '°C',
        snowfall_height: 'm',
        wind_gusts_10m: 'km/h',
      },
      hourly: {
        time: times,
        precipitation: every(amount),
        rain: every(snowLine > 1144 ? amount : 0),
        showers: every(0),
        snowfall: every(snowLine > 1144 ? 0 : amount * 0.7),
        temperature_2m: every(1.6),
        snowfall_height: every(snowLine),
        // Weak in the south, a storm in the north.
        wind_gusts_10m: every(latitude > 47.8 ? 92 : latitude > 46.9 ? 57 : 21),
      },
    };
  });
  return json(points.length === 1 ? points[0] : points);
}

/** Gives every variable that the page asks for, so a new one needs no change here. */
function openMeteo(url: URL): Answer {
  const query = url.searchParams;
  // Only the weather on the map asks for the snow line.
  if (query.get('hourly')?.includes('snowfall_height')) return rainAndSnow(url);
  const list = (name: string): string[] =>
    (query.get(name) ?? '').split(',').filter((part) => part !== '');
  const rule = (name: string): [RegExp, string, number] =>
    METEO_RULES.find(([pattern]) => pattern.test(name)) ?? [/./, '', 0];

  const unix = query.get('timeformat') === 'unixtime';
  const stamp = (time: number, length: number): string | number =>
    unix ? Math.floor(time / 1000) : berlin(new Date(time)).slice(0, length);
  const thisHour = Math.floor(Date.now() / HOUR) * HOUR;
  const pastDays = Number(query.get('past_days') ?? 0);
  const days = Number(query.get('forecast_days') ?? 7) + pastDays;
  const localHour = Number(berlin(new Date(thisHour)).slice(11, 13));
  const start = thisHour - (localHour + 24 * pastDays) * HOUR;
  const steps = (count: number, size: number, offset: number, length: number): unknown[] =>
    Array.from({ length: count }, (_, index) => stamp(start + index * size + offset, length));

  const units = (names: string[]): object => ({
    time: unix ? 'unixtime' : 'iso8601',
    ...Object.fromEntries(names.map((name) => [name, rule(name)[1]])),
  });
  const series = (names: string[], time: unknown[]): object => ({
    time,
    ...Object.fromEntries(names.map((name) => [name, time.map(() => rule(name)[2])])),
  });
  const [current, hourly, daily] = [list('current'), list('hourly'), list('daily')];

  const place = (latitude: number, longitude: number): object => ({
    latitude,
    longitude,
    elevation: 1144,
    timezone: 'Europe/Berlin',
    utc_offset_seconds: 3600,
    ...(current.length > 0 && {
      current_units: units(current),
      current: {
        time: stamp(thisHour, 16),
        interval: 900,
        ...Object.fromEntries(current.map((name) => [name, rule(name)[2]])),
      },
    }),
    ...(hourly.length > 0 && {
      hourly_units: units(hourly),
      hourly: series(hourly, steps(days * 24, HOUR, 0, 16)),
    }),
    ...(daily.length > 0 && {
      daily_units: units(daily),
      daily: series(daily, steps(days, 24 * HOUR, 12 * HOUR, 10)),
    }),
  });
  const longitudes = list('longitude').map(Number);
  const places = list('latitude').map((lat, index) => place(Number(lat), longitudes[index] ?? 0));
  return json(places.length === 1 ? places[0] : places);
}

/** A grey picture of one pixel. */
const TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const tile = (): Answer => ({ type: 'image/png', body: TILE });

/** Heights: valleys at 500 m and ridges at 2100 m, eight of them on each tile. */
const HEIGHTS = Buffer.from(
  terrariumPng((x, y) => 1300 + 800 * Math.sin((x * Math.PI) / 16) * Math.cos((y * Math.PI) / 32)),
);

/** Every host that the page may ask, and no other: a request to a stranger must fail. */
export const SOURCES: Record<string, (url: URL) => Answer> = {
  'wiski.tirol.gv.at': avalancheReport,
  'api-weather.services.siag.it': southTyrol,
  'dataset.api.hub.geosphere.at': geosphere,
  'tourism.opendatahub.com': openDataHub,
  'api.open-meteo.com': openMeteo,
  'tile.openstreetmap.org': tile,
  's3.amazonaws.com': () => ({ type: 'image/png', body: HEIGHTS }),
};
