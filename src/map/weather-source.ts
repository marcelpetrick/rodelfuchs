// SPDX-License-Identifier: GPL-3.0-or-later
// Downloads the forecast for the map, only when somebody asks for it. The page does this itself,
// not a worker, so its security policy covers it (config/csp.ts).
import type { Place } from '../contract/types';
import { readLimited } from '../contract/download';
import { gridPoints, parseForecasts, type PointForecast } from '../domain/weather-map';

const URL_START = 'https://api.open-meteo.com/v1/forecast';
/** The same limits as for the other data sources. */
const TIMEOUT_MS = 15_000;
const MAX_ANSWER_BYTES = 8_000_000;
const KEEP_MS = 60 * 60_000;
/** The service counts by the minute. So long the page asks for nothing after "limit reached". */
const PAUSE_MS = 60_000;

export type ForecastError = 'limit' | 'offline' | 'failed';
export type Outcome<T> =
  | { ok: true; data: T; /** Milliseconds since 1970. */ fetchedAt: number }
  | { ok: false; error: ForecastError };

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
  /** Answers and running requests by address. A failure does not stay here. */
  const kept = new Map<string, { at: number; result: Promise<Outcome<PointForecast[]>> }>();
  const end = new AbortController();
  let pausedUntil = 0;

  async function load(url: string, count: number): Promise<Outcome<PointForecast[]>> {
    const stop = new AbortController();
    const abort = (): void => stop.abort();
    const timer = setTimeout(abort, TIMEOUT_MS);
    end.signal.addEventListener('abort', abort);
    try {
      const response = await fetch(url, { signal: stop.signal, credentials: 'omit' });
      if (response.status === 429) {
        pausedUntil = Date.now() + PAUSE_MS;
        return { ok: false, error: 'limit' };
      }
      if (!response.ok) return { ok: false, error: 'failed' };
      const file = await readLimited(response, MAX_ANSWER_BYTES);
      const answer: unknown = JSON.parse(new TextDecoder().decode(file));
      const data = parseForecasts(answer, count);
      const fetchedAt = Date.now();
      // Somebody may have cleared the storage while this was on its way.
      if (count > 1 && kept.has(url)) remember(url, fetchedAt, answer);
      return { ok: true, data, fetchedAt };
    } catch {
      return { ok: false, error: navigator.onLine ? 'failed' : 'offline' };
    } finally {
      clearTimeout(timer);
      end.signal.removeEventListener('abort', abort);
    }
  }

  async function ask(url: string, count: number): Promise<Outcome<PointForecast[]>> {
    const now = Date.now();
    for (const [key, { at }] of kept) if (now - at > KEEP_MS) kept.delete(key);
    const known = kept.get(url);
    if (known) return known.result;
    const stored = count > 1 ? remembered(url, count, now) : null;
    if (stored?.ok) {
      kept.set(url, { at: stored.fetchedAt, result: Promise.resolve(stored) });
      return stored;
    }
    if (now < pausedUntil) return { ok: false, error: 'limit' };
    const entry = { at: now, result: load(url, count) };
    kept.set(url, entry);
    const result = await entry.result;
    // After "forget" a newer request may stand there.
    if (!result.ok && kept.get(url) === entry) kept.delete(url);
    return result;
  }

  const grid = gridPoints().map((point) => ({ ...point, elevationM: null }));
  return {
    grid: () => ask(address(grid, GRID_QUERY), grid.length),
    async point(place) {
      const result = await ask(address([place], POINT_QUERY), 1);
      return result.ok ? { ...result, data: result.data[0] as PointForecast } : result;
    },
    forget() {
      kept.clear();
      try {
        sessionStorage.removeItem(STORE_KEY);
      } catch {
        // A forbidden storage has nothing to forget.
      }
    },
    dispose: () => end.abort(),
  };
}
