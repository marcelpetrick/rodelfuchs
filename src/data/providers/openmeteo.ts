// SPDX-License-Identifier: GPL-3.0-or-later
// Open-Meteo: modelled weather. Nothing here is a measurement at the place.
import type { Place, Weather } from '../../contract/types';
import { SourceError } from '../errors';
import type { GetJson } from '../http';
import * as p from '../parse';

export interface WeatherPlace {
  id: string;
  location: Place;
}

export const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
const PAGE = 'https://open-meteo.com/en/docs';
const CURRENT =
  'temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,weather_code,snow_depth,snowfall';
const HOURLY = 'temperature_2m,snowfall,rain,showers,snow_depth,weather_code,wind_gusts_10m';
const DAILY = 'temperature_2m_min,temperature_2m_max,snowfall_sum,weather_code';

const HOUR_S = 3_600;
const FORECAST_HOURS = 48;
/** Snow and snow showers in the weather codes of the WMO. */
const SNOW_CODES = [71, 73, 75, 77, 85, 86];

/** All places of one call must have an elevation, or none of them. */
export function weatherUrl(places: WeatherPlace[]): string {
  const list = (pick: (place: Place) => number) =>
    places.map(({ location }) => pick(location)).join(',');
  const heights = places.map(({ location }) => location.elevationM);
  const elevation = heights.includes(null) ? '' : `&elevation=${heights.join(',')}`;
  return (
    `${OPEN_METEO_URL}?latitude=${list(({ lat }) => Number(lat.toFixed(4)))}` +
    `&longitude=${list(({ lon }) => Number(lon.toFixed(4)))}${elevation}` +
    `&current=${CURRENT}&hourly=${HOURLY}&daily=${DAILY}` +
    '&past_days=3&forecast_days=7&timeformat=unixtime&timezone=Europe%2FBerlin'
  );
}

type Table = (field: string, index: number) => number | null;

const FACTORS: Record<string, number> = {
  'cm>cm': 1,
  'm>cm': 100,
  'mm>cm': 0.1,
  'mm>mm': 1,
  'km/h>km/h': 1,
  'm/s>km/h': 3.6,
  '°C>°C': 1,
  'wmo code>wmo code': 1,
};

const WANTED: Record<string, string> = {
  temperature_2m: '°C',
  apparent_temperature: '°C',
  temperature_2m_min: '°C',
  temperature_2m_max: '°C',
  wind_speed_10m: 'km/h',
  wind_gusts_10m: 'km/h',
  weather_code: 'wmo code',
  snow_depth: 'cm',
  snowfall: 'cm',
  snowfall_sum: 'cm',
  rain: 'mm',
  showers: 'mm',
};

/** Reads one block and converts with the units that the answer names. */
function table(block: p.Json, units: p.Json, round = p.round1): Table {
  return (field, index) => {
    const factor = FACTORS[`${String(units[field])}>${String(WANTED[field])}`];
    // An unknown unit is a missing value, never a guess.
    if (factor === undefined) return null;
    const column = block[field];
    const value = p.num(Array.isArray(column) ? column[index] : column);
    if (value === null) return null;
    const signed = WANTED[field] === '°C';
    return !signed && value < 0 ? null : round(value * factor);
  };
}

/** Sum of the last hours. One missing hour makes the sum unknown. */
function freshSnow(hours: Table, times: (number | null)[], nowS: number, count: number) {
  const last = times.findLastIndex((time) => time !== null && time <= nowS);
  if (last - count + 1 < 0) return null;
  let sum = 0;
  for (let i = last - count + 1; i <= last; i += 1) {
    const value = hours('snowfall', i);
    if (value === null) return null;
    sum += value;
  }
  return p.round1(sum);
}

/** All rain of one hour. The source gives showers apart from steady rain. */
function rainOf(hours: Table, index: number): number | null {
  const rain = hours('rain', index);
  return rain === null ? null : p.round1(rain + (hours('showers', index) ?? 0));
}

export function isSnowing(snowfallCm: number | null, code: number | null): boolean | null {
  if ((snowfallCm ?? 0) > 0 || (code !== null && SNOW_CODES.includes(code))) return true;
  return snowfallCm === null || code === null ? null : false;
}

function iso(seconds: number): string {
  return new Date(seconds * 1_000).toISOString();
}

export function parseWeather(answer: unknown, now: number): Weather {
  const body = p.objectOf(answer);
  const current = p.objectOf(body['current']);
  const hourly = p.objectOf(body['hourly']);
  const daily = p.objectOf(body['daily']);
  const time = p.numIn(current['time'], 1, 1e11);
  const offset = p.num(body['utc_offset_seconds']);
  if (time === null || offset === null) throw new SourceError('malformed');
  const hourTimes = p.requireList(hourly['time']).map(p.num);
  const dayTimes = p.requireList(daily['time']).map(p.num);

  const nowOf = table(current, p.objectOf(body['current_units']));
  const hours = table(hourly, p.objectOf(body['hourly_units']));
  // Sums need the exact values: the source sends steps of 0.07 cm.
  const exact = table(hourly, p.objectOf(body['hourly_units']), (value) => value);
  const days = table(daily, p.objectOf(body['daily_units']));
  const nowS = now / 1_000;
  const localDay = (seconds: number) => iso(seconds + offset).slice(0, 10);
  const today = localDay(nowS);
  const fetchedAt = new Date(now).toISOString();
  const snowfallCm = nowOf('snowfall', 0);
  const weatherCode = nowOf('weather_code', 0);

  return {
    // The answer does not name the time of the model run.
    issuedAt: fetchedAt,
    fetchedAt,
    sourceUrl: PAGE,
    current: {
      time: iso(time),
      temperatureC: nowOf('temperature_2m', 0),
      feelsLikeC: nowOf('apparent_temperature', 0),
      windKmh: nowOf('wind_speed_10m', 0),
      gustKmh: nowOf('wind_gusts_10m', 0),
      weatherCode,
      snowDepthCm: nowOf('snow_depth', 0),
      snowfallCm,
    },
    snowingNow: isSnowing(snowfallCm, weatherCode),
    freshSnow24hCm: freshSnow(exact, hourTimes, nowS, 24),
    freshSnow48hCm: freshSnow(exact, hourTimes, nowS, 48),
    freshSnow72hCm: freshSnow(exact, hourTimes, nowS, 72),
    hourly: hourTimes.flatMap((at, i) =>
      // The hours of today that are over stay: the rain of the whole day counts for a sled run.
      at === null || localDay(at) < today || at > nowS + FORECAST_HOURS * HOUR_S
        ? []
        : [
            {
              time: iso(at),
              temperatureC: hours('temperature_2m', i),
              snowfallCm: hours('snowfall', i),
              rainMm: rainOf(hours, i),
              snowDepthCm: hours('snow_depth', i),
              weatherCode: hours('weather_code', i),
              gustKmh: hours('wind_gusts_10m', i),
            },
          ],
    ),
    daily: dayTimes.flatMap((at, i) =>
      at === null || localDay(at) < today
        ? []
        : [
            {
              date: localDay(at),
              minC: days('temperature_2m_min', i),
              maxC: days('temperature_2m_max', i),
              snowfallCm: days('snowfall_sum', i),
              weatherCode: days('weather_code', i),
            },
          ],
    ),
  };
}

export async function loadWeather(
  get: GetJson,
  now: () => number,
  places: WeatherPlace[],
): Promise<Map<WeatherPlace, Weather>> {
  const answer = await get(weatherUrl(places));
  // One place gives an object, more places give a list in the same order.
  const list = Array.isArray(answer) ? (answer as unknown[]) : [answer];
  if (list.length !== places.length) throw new SourceError('malformed');
  return new Map(places.map((place, i) => [place, parseWeather(list[i], now())]));
}
