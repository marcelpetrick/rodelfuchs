// SPDX-License-Identifier: GPL-3.0-or-later
// Downloads the forecast for the map, only when somebody asks for it.
import type { Place } from '../contract/types';
import { gridPoints, parseForecasts, type PointForecast } from '../domain/weather-map';
import { createAnswers, KEEP_MS, type LoadError, type Outcome } from './answers';

const URL_START = 'https://api.open-meteo.com/v1/forecast';

export type ForecastError = LoadError;
export type { Outcome };

export interface WeatherSource {
  /** The forecast for each point of the grid. One download an hour: each point counts as a call. */
  grid(): Promise<Outcome<PointForecast[]>>;
  point(place: Place): Promise<Outcome<PointForecast>>;
  /** Forgets all answers, here and in the storage of the tab. */
  forget(): void;
  dispose(): void;
}

function address(places: Place[], query: string): string {
  const list = (pick: (place: Place) => number): string =>
    places.map((place) => String(Number(pick(place).toFixed(4)))).join(',');
  const [first] = places;
  // Without a height the service takes the one of its own map.
  const height = places.length === 1 && first?.elevationM ? `&elevation=${first.elevationM}` : '';
  return (
    `${URL_START}?latitude=${list(({ lat }) => lat)}&longitude=${list(({ lon }) => lon)}${height}` +
    `&hourly=${query}&timeformat=unixtime&timezone=Europe%2FBerlin`
  );
}

/** Snow and temperature correct the snow line in frost. */
const GRID_QUERY =
  'precipitation,snowfall,temperature_2m,snowfall_height,wind_gusts_10m&forecast_hours=48';
/** Three days from midnight on: the day window also needs the hours of today that are over. */
const POINT_QUERY =
  'precipitation,rain,showers,snowfall,temperature_2m,snowfall_height,wind_gusts_10m&forecast_days=3';

/**
 * The last answer for the grid, until the tab is closed: a reload would cost 120 calls again.
 * It does not depend on the visitor. Single points stay out: they tell where somebody has looked.
 */
const STORE_KEY = 'rodelfuchs-weather';

function remember(url: string, at: number, answer: unknown): void {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify({ url, at, answer }));
  } catch {
    // Full or forbidden: the next page downloads it again.
  }
}

/** What is stored goes through the same check as an answer of the service. */
function remembered(url: string, count: number, now: number): Outcome<PointForecast[]> | null {
  try {
    const {
      url: from,
      at,
      answer,
    } = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? '{}') as {
      url?: unknown;
      at?: unknown;
      answer?: unknown;
    };
    if (from !== url || typeof at !== 'number' || at > now || now - at > KEEP_MS) return null;
    return { ok: true, data: parseForecasts(answer, count), fetchedAt: at };
  } catch {
    return null;
  }
}

export function createWeatherSource(): WeatherSource {
  const answers = createAnswers<PointForecast[]>();
  const grid = gridPoints().map((point) => ({ ...point, elevationM: null }));
  const gridUrl = address(grid, GRID_QUERY);
  return {
    grid: () =>
      answers.ask(gridUrl, gridUrl, (answer) => parseForecasts(answer, grid.length), {
        get: (now) => remembered(gridUrl, grid.length, now),
        put: (at, answer) => remember(gridUrl, at, answer),
      }),
    async point(place) {
      const url = address([place], POINT_QUERY);
      const result = await answers.ask(url, url, (answer) => parseForecasts(answer, 1));
      return result.ok ? { ...result, data: result.data[0] as PointForecast } : result;
    },
    forget() {
      answers.forget();
      try {
        sessionStorage.removeItem(STORE_KEY);
      } catch {
        // A forbidden storage has nothing to forget.
      }
    },
    dispose: answers.dispose,
  };
}
