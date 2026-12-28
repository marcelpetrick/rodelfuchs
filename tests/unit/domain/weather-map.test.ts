// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  amountStep,
  cellOf,
  dayOutlook,
  GRID,
  gridBox,
  gridPoints,
  hourAt,
  parseForecasts,
  quickSteps,
  stepsFrom,
  valueAt,
  valueStep,
  type ForecastHour,
  type PointForecast,
} from '../../../src/domain/weather-map';
import { BLOCK_HEIGHTS } from '../../../src/domain/block-heights';
import { fieldAt } from '../../../src/domain/weather-grid';

const REAL: unknown = JSON.parse(
  readFileSync('tests/fixtures/map/forecast-2026-12-26.json', 'utf8'),
);
const at = (iso: string): number => Date.parse(iso);
const hour = (change: Partial<ForecastHour> = {}): ForecastHour => ({
  time: at('2026-12-26T13:00:00Z'),
  waterMm: 1,
  rainMm: 1,
  snowCm: 0,
  temperatureC: 2,
  snowLineM: 1200,
  gustKmh: 30,
  ...change,
});
/** Hour by hour from a time on. */
const series = (
  from: string,
  count: number,
  change: Partial<ForecastHour> = {},
): PointForecast => ({
  elevationM: 800,
  hours: Array.from({ length: count }, (_, i) =>
    hour({ time: at(from) + i * 3_600_000, ...change }),
  ),
});

describe('grid of the weather layer', () => {
  it('has at most 120 points, each in the middle of its field', () => {
    const points = gridPoints();
    expect(points).toHaveLength(GRID.columns * GRID.rows);
    expect(points.length).toBeLessThanOrEqual(120);
    points.forEach(({ lat, lon }, index) => {
      const { south, north, west, east } = gridBox(index);
      expect(lat).toBeCloseTo((south + north) / 2, 3);
      expect(lon).toBeCloseTo((west + east) / 2, 3);
    });
    expect(gridBox(0)).toMatchObject({ south: 46.3, west: 9.4 });
    expect(gridBox(points.length - 1).north).toBeCloseTo(48.5, 6);
    expect(gridBox(points.length - 1).east).toBeCloseTo(13.9, 6);
  });
});

describe('answer of the forecast', () => {
  it('reads a real answer', () => {
    const list = parseForecasts(REAL, 3);
    expect(list).toHaveLength(3);
    const [first] = list;
    expect(first?.elevationM).toBe(2671);
    expect(first?.hours).toHaveLength(48);
    expect(first?.hours[0]).toMatchObject({ time: at('2026-12-26T10:00:00Z'), waterMm: 0 });
    expect(typeof first?.hours[0]?.snowLineM).toBe('number');
  });

  const block = (hourly: object, units: object = {}): object => ({
    elevation: 'x',
    hourly_units: { rain: 'mm', showers: 'mm', snowfall: 'cm', ...units },
    hourly: { time: [3600, null, 7200], ...hourly },
  });

  it('adds showers to rain, and keeps a missing value apart from 0', () => {
    const [point] = parseForecasts(
      block({ rain: [0.4, 1, null], showers: [0.2, 1, 1], snowfall: [0, 0, -1] }),
      1,
    );
    expect(point?.elevationM).toBeNull();
    expect(point?.hours).toHaveLength(2);
    expect(point?.hours[0]?.rainMm).toBeCloseTo(0.6);
    expect(point?.hours[0]).toMatchObject({ snowCm: 0, waterMm: null, snowLineM: null });
    expect(point?.hours[1]).toMatchObject({ rainMm: null, snowCm: null });
  });

  it('does not call the rain known when the showers are missing', () => {
    const [point] = parseForecasts(block({ rain: [1, 1, 1], showers: [null, 1, 0] }), 1);
    expect(point?.hours.map(({ rainMm }) => rainMm)).toEqual([null, 1]);
  });

  it('does not guess when the unit is another one', () => {
    const [point] = parseForecasts(block({ snowfall: [1, 1, 1] }, { snowfall: 'inch' }), 1);
    expect(point?.hours[0]?.snowCm).toBeNull();
  });

  it.each([null, {}, { hourly: {} }, { hourly: { time: [] } }, [], [{}]])(
    'refuses a broken answer: %j',
    (answer) => {
      expect(() => parseForecasts(answer, 1)).toThrow();
    },
  );
});

describe('the number of a field (REQ-090)', () => {
  const now = new Date('2026-12-26T12:30:00Z');
  const from = '2026-12-26T12:00:00Z';
  const last = at('2026-12-26T15:00:00Z');

  it('reads the gusts, in km/h only', () => {
    const gust = (unit: string): number | null | undefined =>
      parseForecasts(
        {
          elevation: 1,
          hourly_units: { wind_gusts_10m: unit },
          hourly: { time: [3600], wind_gusts_10m: [61.2] },
        },
        1,
      )[0]?.hours[0]?.gustKmh;
    expect(gust('km/h')).toBe(61.2);
    expect(gust('m/s')).toBeNull();
  });

  it('adds the new snow after now up to the chosen hour', () => {
    const snow = series(from, 6, { snowCm: 1.2 });
    // 13, 14 and 15 h: the amount at 12 h fell before now.
    expect(valueAt(snow, 'fresh', last, now)).toBe(4);
    expect(valueAt(snow, 'fresh', at('2026-12-26T13:00:00Z'), now)).toBe(1);
  });

  it('knows no sum with a missing hour, but only when it counts', () => {
    const snow = series(from, 6, { snowCm: 1 });
    snow.hours[0] = hour({ time: at(from), snowCm: null });
    expect(valueAt(snow, 'fresh', last, now)).toBe(3);
    snow.hours[2] = hour({ time: at('2026-12-26T14:00:00Z'), snowCm: null });
    expect(valueAt(snow, 'fresh', last, now)).toBeNull();
    const gap = series(from, 6, { snowCm: 1 });
    gap.hours.splice(2, 1);
    expect(valueAt(gap, 'fresh', last, now)).toBeNull();
    expect(valueAt(series(from, 2), 'fresh', last, now)).toBeNull();
    expect(valueAt(series(from, 0), 'fresh', last, now)).toBeNull();
  });

  it('gives whole numbers, never "-0", and null for the unknown', () => {
    const point = series(from, 4, { temperatureC: -0.4, gustKmh: 64.6 });
    expect(Object.is(valueAt(point, 'temperature', last, now), 0)).toBe(true);
    expect(valueAt(point, 'gusts', last, now)).toBe(65);
    expect(valueAt(series(from, 2), 'temperature', last, now)).toBeNull();
    expect(valueAt(series(from, 2), 'gusts', last, now)).toBeNull();
    expect(valueAt(series(from, 4, { gustKmh: null }), 'gusts', last, now)).toBeNull();
  });

  it.each([
    ['fresh', 0, 0],
    ['fresh', 1, 1],
    ['fresh', 20, 4],
    ['temperature', -11, 0],
    ['temperature', -10, 1],
    ['temperature', -1, 2],
    ['temperature', 0, 3],
    ['temperature', 30, 4],
    ['gusts', 49, 0],
    ['gusts', 90, 3],
  ] as const)('%s %d has step %d', (view, value, step) => {
    expect(valueStep(view, value)).toBe(step);
  });
});

describe('look of a field', () => {
  it.each([
    [undefined, 'none'],
    [hour({ waterMm: null }), 'none'],
    // Nobody knows if this is rain or snow.
    [hour({ snowLineM: null }), 'none'],
    [hour({ waterMm: 0, snowLineM: null }), 'dry'],
    [hour({ waterMm: 0.09 }), 'dry'],
    // 200 m below the valley: a promise of snow must also hold when the line is a bit wrong.
    [hour({ snowLineM: 400 }), 'snow'],
    [hour({ snowLineM: -300 }), 'snow'],
    [hour({ snowLineM: 401 }), 'both'],
    [hour({ snowLineM: 1499 }), 'both'],
    [hour({ snowLineM: 1500 }), 'rain'],
    // Its centre is a summit above nearly all of the field, and there it snows.
    [hour({ snowLineM: 1600, snowCm: 0.4 }), 'both'],
  ] as const)('%j is %s between 600 and 1,500 m', (value, kind) => {
    expect(cellOf(value, [600, 1500]).kind).toBe(kind);
  });

  it('never calls a field rain only because its centre has rain', () => {
    expect(cellOf(hour({ rainMm: 2, snowCm: 0, snowLineM: 900 }), [600, 1500])).toEqual({
      kind: 'both',
      step: 2,
      snowLineM: 900,
    });
  });

  it('has four steps for the amount', () => {
    expect([0.1, 0.49, 0.5, 1, 2.4, 2.5, 30].map(amountStep)).toEqual([0, 0, 1, 2, 2, 3, 3]);
  });
});

describe('ground of the fields', () => {
  it('has a low and a high ground for each field', () => {
    expect(BLOCK_HEIGHTS).toHaveLength(GRID.columns * GRID.rows);
    for (const [low, high] of BLOCK_HEIGHTS) {
      expect(low).toBeGreaterThan(200);
      expect(high).toBeGreaterThan(low);
      expect(high).toBeLessThan(3800);
    }
  });

  it('knows the plain around Munich, the Zugspitze and the valley of the Adige', () => {
    const at = (lat: number, lon: number) => BLOCK_HEIGHTS[fieldAt({ lat, lon }) ?? -1];
    expect(at(48.14, 11.58)?.[1]).toBeLessThan(700);
    expect(at(47.42, 10.98)?.[1]).toBeGreaterThan(1900);
    expect(at(46.49, 11.33)?.[0]).toBeLessThan(400);
  });

  it('finds the field of a point, and none outside', () => {
    gridPoints().forEach((point, index) => expect(fieldAt(point)).toBe(index));
    for (const [lat, lon] of [
      [46.2, 11],
      [48.6, 11],
      [47, 9.3],
      [47, 14],
    ] as const)
      expect(fieldAt({ lat, lon })).toBeNull();
  });
});

describe('a real forecast', () => {
  interface Fields {
    time: number[];
    elevation: number[];
    precipitation: number[][];
    snowfall: number[][];
    temperature_2m: number[][];
    snowfall_height: number[][];
  }
  const real = JSON.parse(
    readFileSync('tests/fixtures/map/forecast-fields-2026-12-26.json', 'utf8'),
  ) as Fields;
  const names = ['precipitation', 'snowfall', 'temperature_2m', 'snowfall_height'] as const;
  const points = parseForecasts(
    real.elevation.map((elevation, field) => ({
      elevation,
      hourly_units: {
        precipitation: 'mm',
        snowfall: 'cm',
        temperature_2m: '°C',
        snowfall_height: 'm',
      },
      hourly: {
        time: real.time,
        ...Object.fromEntries(names.map((name) => [name, real[name].map((row) => row[field])])),
      },
    })),
    120,
  );
  const cells = (step: number) =>
    points.map((point, i) => cellOf(point.hours[step], BLOCK_HEIGHTS[i] ?? [0, 0]));

  it.each([
    [0, { rain: 5, both: 59, snow: 2, dry: 54 }],
    [1, { rain: 29, both: 57, snow: 7, dry: 27 }],
    [2, { rain: 41, both: 53, snow: 1, dry: 25 }],
  ])('hour %i has these looks', (step, expected) => {
    const count = { rain: 0, both: 0, snow: 0, dry: 0, none: 0 };
    for (const { kind } of cells(step)) count[kind] += 1;
    expect(count).toEqual({ ...expected, none: 0 });
  });

  it('never says rain where the centre has snow, or snow where it has rain', () => {
    for (const step of [0, 1, 2])
      cells(step).forEach(({ kind }, field) => {
        const water = real.precipitation[step]?.[field] ?? 0;
        const snow = real.snowfall[step]?.[field] ?? 0;
        if (snow > 0) expect(kind).not.toBe('rain');
        // 0.7 cm of snow are 1 mm of water, and both are rounded.
        if (water - snow / 0.7 > 0.1) expect(kind).not.toBe('snow');
      });
  });

  it('shows rain in the plain around Munich', () => {
    expect(cells(2)[fieldAt({ lat: 48.14, lon: 11.58 }) ?? -1]?.kind).toBe('rain');
  });
});

describe('snow line in frost', () => {
  const line = (change: object, elevation: number | null = 2671): number | null | undefined =>
    parseForecasts(
      {
        elevation,
        hourly_units: { snowfall: 'cm', temperature_2m: '°C', snowfall_height: 'm' },
        hourly: {
          time: [3600],
          snowfall: [0.44],
          temperature_2m: [-8],
          snowfall_height: [2150],
          ...change,
        },
      },
      1,
    )[0]?.hours[0]?.snowLineM;

  it('follows the air and not the ground', () => {
    expect(line({})).toBeCloseTo(2671 - 8 / 0.0065);
    expect(line({ snowfall: [0] })).toBeCloseTo(2671 - 8 / 0.0065);
    expect(line({ snowfall: [null] })).toBeCloseTo(2671 - 8 / 0.0065);
    // Never higher than the service says.
    expect(line({ temperature_2m: [-0.1], snowfall_height: [1000] })).toBe(1000);
  });

  it('is at the centre or lower when it snows there', () => {
    expect(line({ temperature_2m: [0.4], snowfall_height: [2800] })).toBe(2671);
  });

  it('stays when warm air lies above a cold valley without snow', () => {
    expect(line({ temperature_2m: [-3], snowfall: [0], snowfall_height: [1500] }, 600)).toBe(1500);
  });

  it('stays above cold ground when nobody knows if it snows', () => {
    expect(line({ temperature_2m: [-3], snowfall: [null], snowfall_height: [1500] }, 600)).toBe(
      1500,
    );
  });

  it('stays without the values for a correction', () => {
    expect(line({ temperature_2m: [null], snowfall: [0] })).toBe(2150);
    expect(line({}, null)).toBe(2150);
    expect(line({ snowfall_height: [null] })).toBeNull();
  });

  it('can be below the sea in a very cold valley', () => {
    expect(line({ snowfall_height: [-250], temperature_2m: [-14] }, 700)).toBeLessThan(-250);
  });
});

describe('hours', () => {
  const now = new Date('2026-12-26T10:29:00Z');

  it('start with the hour that runs now and end after 48 hours', () => {
    const steps = stepsFrom(series('2026-12-26T08:00:00Z', 80), now);
    expect(steps[0]).toBe(at('2026-12-26T11:00:00Z'));
    expect(steps.at(-1)).toBe(at('2026-12-28T10:00:00Z'));
    expect(steps).toHaveLength(48);
  });

  it('are found by their time', () => {
    const forecast = series('2026-12-26T08:00:00Z', 5);
    expect(hourAt(forecast, at('2026-12-26T09:00:00Z'))).toBe(forecast.hours[1]);
    expect(hourAt(forecast, 5)).toBeUndefined();
  });

  it('have quick steps in the time of Munich', () => {
    const steps = stepsFrom(series('2026-12-26T08:00:00Z', 80), now);
    expect(quickSteps(steps, now)).toEqual({
      today: at('2026-12-26T13:00:00Z'),
      morning: at('2026-12-27T09:00:00Z'),
      afternoon: at('2026-12-27T13:00:00Z'),
    });
    // In the evening "today" is the hour that runs now.
    const evening = new Date('2026-12-26T18:10:00Z');
    const late = stepsFrom(series('2026-12-26T08:00:00Z', 80), evening);
    expect(quickSteps(late, evening).today).toBe(at('2026-12-26T19:00:00Z'));
    expect(quickSteps(late.slice(0, 3), evening)).toMatchObject({ morning: null, afternoon: null });
    expect(quickSteps([], now)).toEqual({ today: null, morning: null, afternoon: null });
  });

  it.each([
    // Winter time: Munich is one hour ahead.
    ['22:30', '2026-12-26T21:30:00Z', '2026-12-26T22:00:00Z', '2026-12-27T09:00:00Z'],
    ['23:30', '2026-12-26T22:30:00Z', '2026-12-26T23:00:00Z', '2026-12-27T09:00:00Z'],
    ['00:30', '2026-12-26T23:30:00Z', '2026-12-27T13:00:00Z', '2026-12-28T09:00:00Z'],
  ])('mean the right day at %s', (_clock, time, today, morning) => {
    const start = new Date(time);
    const steps = stepsFrom(series('2026-12-26T08:00:00Z', 90), start);
    expect(quickSteps(steps, start)).toMatchObject({ today: at(today), morning: at(morning) });
  });
});

describe('the day from 9 to 16 h', () => {
  const now = new Date('2026-12-26T10:29:00Z');
  const forecast = series('2026-12-25T23:00:00Z', 72, { rainMm: 0.5, snowCm: 0.2 });

  it('adds the seven hours of the chosen day', () => {
    const day = dayOutlook(forecast, at('2026-12-26T19:00:00Z'), now);
    expect(day?.rainMm).toBeCloseTo(3.5);
    expect(day?.snowCm).toBeCloseTo(1.4);
    expect(day?.time).toBe(at('2026-12-26T15:00:00Z'));
  });

  it('is the next day when it is over', () => {
    const evening = new Date('2026-12-26T15:00:00Z');
    const day = dayOutlook(forecast, at('2026-12-26T16:00:00Z'), evening);
    expect(day?.time).toBe(at('2026-12-27T15:00:00Z'));
  });

  it('is unknown when an hour is missing', () => {
    const cut = { ...forecast, hours: forecast.hours.slice(0, 14) };
    expect(dayOutlook(cut, at('2026-12-26T11:00:00Z'), now)).toBeNull();
    const short = { ...forecast, hours: forecast.hours.slice(0, 5) };
    expect(dayOutlook(short, at('2026-12-26T01:00:00Z'), now)).toBeNull();
    const gap = series('2026-12-25T23:00:00Z', 72, { rainMm: null, snowCm: 0 });
    expect(dayOutlook(gap, at('2026-12-26T11:00:00Z'), now)).toMatchObject({
      rainMm: null,
      snowCm: 0,
    });
  });
});
