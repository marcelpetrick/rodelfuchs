// SPDX-License-Identifier: GPL-3.0-or-later
// The forecast of rain and snow for the map: the answer of Open-Meteo and what a field shows.
// A field is about 28 km wide, so it can hold a valley with rain and a mountain with snow. That is
// why the snow line and the ground of the whole field decide, and not only its centre (D-117).
import { munichHour } from './time';

export { GRID, gridBox, gridPoints } from './weather-grid';

const HOUR_MS = 3_600_000;

/** All values of one hour. An amount is that of the hour before "time". null = unknown. */
export interface ForecastHour {
  /** Milliseconds since 1970. */
  time: number;
  /** Rain and melted snow together. */
  waterMm: number | null;
  rainMm: number | null;
  /** New snow. */
  snowCm: number | null;
  temperatureC: number | null;
  /** Above this height snow falls, below it rain. Corrected for frost, so it can be below 0. */
  snowLineM: number | null;
  /** The strongest gust in km/h. */
  gustKmh: number | null;
}

export interface PointForecast {
  /** The height of the ground for which the temperature counts. */
  elevationM: number | null;
  hours: ForecastHour[];
}

type Json = Record<string, unknown>;
const objectOf = (value: unknown): Json =>
  typeof value === 'object' && value !== null ? (value as Json) : {};
const numberOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** So much colder is each metre further up, in °C. */
const LAPSE = 0.0065;
/** Lower than any line that the service can mean. */
const LOWEST_LINE_M = -9_000;

/**
 * When it snows at the ground of the model, the service puts the line only about 70 m below this
 * ground for each degree of frost. So on a cold mountain the line is far too high. The air at the
 * ground tells how far down the frost goes. A line above cold ground stays when no snow is
 * known there: then warm air lies above a cold valley.
 */
function snowLine(
  lineM: number | null,
  groundM: number | null,
  temperatureC: number | null,
  snowCm: number | null,
): number | null {
  if (lineM === null || groundM === null) return lineM;
  let line = lineM;
  if (snowCm !== null && snowCm > 0) line = Math.min(line, groundM);
  if (temperatureC !== null && temperatureC < 0 && line <= groundM)
    line = Math.min(line, groundM + temperatureC / LAPSE);
  return line;
}

function parsePoint(answer: unknown): PointForecast {
  const body = objectOf(answer);
  const hourly = objectOf(body['hourly']);
  const units = objectOf(body['hourly_units']);
  const times = hourly['time'];
  if (!Array.isArray(times) || times.length === 0) throw new Error('No hours in the forecast');
  /** Another unit than the expected one is a missing value, never a guess. */
  const read = (field: string, unit: string, index: number, min = 0): number | null => {
    const column = hourly[field];
    if (!Array.isArray(column) || units[field] !== unit) return null;
    const value = numberOf(column[index]);
    return value === null || value < min ? null : value;
  };
  const elevationM = numberOf(body['elevation']);
  return {
    elevationM,
    hours: times.flatMap((time, index) => {
      const seconds = numberOf(time);
      if (seconds === null) return [];
      const rain = read('rain', 'mm', index);
      const showers = read('showers', 'mm', index);
      const snowCm = read('snowfall', 'cm', index);
      const temperatureC = read('temperature_2m', '°C', index, -90);
      const lineM = read('snowfall_height', 'm', index, LOWEST_LINE_M);
      return [
        {
          time: seconds * 1_000,
          waterMm: read('precipitation', 'mm', index),
          // The source gives showers apart from steady rain.
          rainMm: rain === null || showers === null ? null : rain + showers,
          snowCm,
          temperatureC,
          snowLineM: snowLine(lineM, elevationM, temperatureC, snowCm),
          gustKmh: read('wind_gusts_10m', 'km/h', index),
        },
      ];
    }),
  };
}

/** One point gives an object, more points give a list in the same order. */
export function parseForecasts(answer: unknown, count: number): PointForecast[] {
  const list: unknown[] = Array.isArray(answer) ? answer : [answer];
  if (list.length !== count) throw new Error('The forecast has another number of points');
  return list.map(parsePoint);
}

/** Below this amount in an hour a field is dry. */
export const DRY_MM = 0.1;
/** A look starts at each of these amounts in mm for one hour. */
export const AMOUNT_STEPS = [DRY_MM, 0.5, 1, 2.5] as const;
/** So far the snow line can be wrong. This is our assumption, not a measured value (D-117). */
export const LINE_ERROR_M = 200;

/** "both" = rain below the snow line, snow above it. "none" = nobody knows. */
export type CellKind = 'none' | 'dry' | 'rain' | 'both' | 'snow';

export interface Cell {
  kind: CellKind;
  /** Place in AMOUNT_STEPS. */
  step: number;
  snowLineM: number | null;
}

export const NO_CELL: Cell = { kind: 'none', step: 0, snowLineM: null };

export const amountStep = (mm: number): number =>
  Math.max(
    0,
    AMOUNT_STEPS.findLastIndex((from) => mm >= from),
  );

/** Low and high ground of a field in metres. */
type Ground = readonly [low: number, high: number];

/** True when it snows down to this ground, also when the line is a bit wrong. */
export const snowsDownTo = (groundM: number, snowLineM: number): boolean =>
  snowLineM <= groundM - LINE_ERROR_M;

/**
 * Rain needs a line above the high ground, and no snow at the centre. Snow needs a line well below
 * the low ground: to promise snow where it rains is the worse mistake.
 */
export function cellOf(hour: ForecastHour | undefined, [low, high]: Ground): Cell {
  if (!hour || hour.waterMm === null) return NO_CELL;
  const { waterMm, snowCm, snowLineM } = hour;
  if (waterMm < DRY_MM) return { kind: 'dry', step: 0, snowLineM };
  if (snowLineM === null) return NO_CELL;
  const isRain = snowLineM >= high && !snowCm;
  const kind = isRain ? 'rain' : snowsDownTo(low, snowLineM) ? 'snow' : 'both';
  return { kind, step: amountStep(waterMm), snowLineM };
}

export const hourAt = (forecast: PointForecast, time: number): ForecastHour | undefined =>
  forecast.hours.find((hour) => hour.time === time);

/** The times that somebody can choose: from the hour that runs now to 48 hours ahead. */
export function stepsFrom(forecast: PointForecast, now: Date): number[] {
  const start = now.getTime();
  return forecast.hours
    .map(({ time }) => time)
    .filter((time) => time > start && time <= start + 48 * HOUR_MS);
}

/** What the fields can show (REQ-090). "weather" = rain and snow of one hour. */
export const WEATHER_VIEWS = ['weather', 'fresh', 'temperature', 'gusts'] as const;
export type WeatherView = (typeof WEATHER_VIEWS)[number];
/** The views that show one number in each field. */
export type ValueView = Exclude<WeatherView, 'weather'>;

/** A look starts at each of these values: cm, °C, km/h. For gusts the DWD warns at the same ones. */
export const VALUE_STEPS: Record<ValueView, readonly number[]> = {
  fresh: [1, 5, 10, 20],
  temperature: [-10, -5, 0, 5],
  gusts: [50, 65, 90],
};

/**
 * The new snow of all hours from now to the chosen one. One missing hour makes it unknown: a sum
 * that is too small would mislead.
 */
export function freshSnow(forecast: PointForecast, chosen: number, now: Date): number | null {
  const hours = forecast.hours.filter(({ time }) => time > now.getTime() && time <= chosen);
  if (hours.length !== Math.ceil((chosen - now.getTime()) / HOUR_MS)) return null;
  return hours.reduce<number | null>(
    (total, { snowCm }) => (total === null || snowCm === null ? null : total + snowCm),
    0,
  );
}

/** The whole number that a field shows, so its colour and its words always agree. */
export function valueAt(
  forecast: PointForecast,
  view: ValueView,
  chosen: number,
  now: Date,
): number | null {
  const hour = hourAt(forecast, chosen);
  const value = {
    fresh: () => freshSnow(forecast, chosen, now),
    temperature: () => hour?.temperatureC ?? null,
    gusts: () => hour?.gustKmh ?? null,
  }[view]();
  // "+ 0" makes 0 of "-0".
  return value === null ? null : Math.round(value) + 0;
}

/** 0 = below the first step. */
export const valueStep = (view: ValueView, value: number): number =>
  VALUE_STEPS[view].findLastIndex((from) => value >= from) + 1;

export interface QuickSteps {
  today: number | null;
  morning: number | null;
  afternoon: number | null;
}

/** 14 h today (or now, when that is over), 10 h and 14 h tomorrow. */
export function quickSteps(steps: number[], now: Date): QuickSteps {
  const [first] = steps;
  if (first === undefined) return { today: null, morning: null, afternoon: null };
  const today = munichHour(now).slice(0, 10);
  const find = (hour: string, isToday: boolean): number | null =>
    steps.find((time) => {
      const local = munichHour(new Date(time));
      return local.endsWith(`T${hour}`) && (local.slice(0, 10) === today) === isToday;
    }) ?? null;
  return {
    today: find('14', true) ?? first,
    morning: find('10', false),
    afternoon: find('14', false),
  };
}

/** The hours of a family trip, in Munich time, as for the rain of a place (REQ-084). */
const DAY_START = 9;
const DAY_END = 16;

export interface DayOutlook {
  /** 16 h of the day, to name it. */
  time: number;
  rainMm: number | null;
  snowCm: number | null;
}

/**
 * Rain and new snow from 9 to 16 h on the day of the chosen hour, or on the next day when these
 * hours are over. One missing hour makes a sum unknown: a sum that is too small would mislead.
 */
export function dayOutlook(forecast: PointForecast, chosen: number, now: Date): DayOutlook | null {
  const byDay = new Map<string, ForecastHour[]>();
  for (const hour of forecast.hours) {
    const [day = '', clock] = munichHour(new Date(hour.time)).split('T');
    // The value at 10 h is the amount of the hour before.
    if (Number(clock) <= DAY_START || Number(clock) > DAY_END) continue;
    byDay.set(day, [...(byDay.get(day) ?? []), hour]);
  }
  const from = munichHour(new Date(chosen)).slice(0, 10);
  const sum = (values: (number | null)[]): number | null =>
    values.reduce((total, value) => (total === null || value === null ? null : total + value), 0);
  for (const [day, hours] of byDay) {
    const last = (hours.at(-1) as ForecastHour).time;
    if (day < from || last <= now.getTime()) continue;
    if (hours.length < DAY_END - DAY_START) return null;
    return {
      time: last,
      rainMm: sum(hours.map(({ rainMm }) => rainMm)),
      snowCm: sum(hours.map(({ snowCm }) => snowCm)),
    };
  }
  return null;
}
