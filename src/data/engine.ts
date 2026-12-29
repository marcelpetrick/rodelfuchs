// SPDX-License-Identifier: GPL-3.0-or-later
// Fetches, checks, joins and stores the records. Runs in the web worker,
// or on the main thread when the browser has no worker.
import type { Destination, SourceState, Station, Weather } from '../contract/types';
import type { Cache, CachedWeather, CacheRecord } from './cache';
import { LIMITS } from './config';
import { dedupe } from './dedupe';
import { CancelledError, errorCode, SourceError } from './errors';
import { createLimiter, getJson, type GetJson, type HttpDeps } from './http';
import { dropOldReading } from './parse';
import { loadAvalanche } from './providers/avalanche';
import { loadGeosphere } from './providers/geosphere';
import { expireStatus, loadOdhSled, loadOdhSnow } from './providers/odh';
import { loadWeather, type WeatherPlace } from './providers/openmeteo';
import { loadSiag } from './providers/siag';
import { initialSources, WEATHER_SOURCE } from './sources';

export type EngineEvent =
  | { kind: 'source'; state: SourceState }
  | { kind: 'stations'; stations: Station[] }
  | { kind: 'destinations'; destinations: Destination[] }
  | { kind: 'weather'; weather: Record<string, Weather> };

export interface EngineDeps extends HttpDeps {
  cache: Cache;
  now: () => number;
}

type Records = Pick<CacheRecord, 'stations' | 'destinations'>;
type Loader = (get: GetJson, now: () => number) => Promise<Records>;

const LOADERS: Record<string, Loader> = {
  'tirol-ogd': async (get, now) => ({ stations: await loadAvalanche(get, now) }),
  siag: async (get, now) => ({ stations: await loadSiag(get, now) }),
  geosphere: async (get, now) => ({ stations: await loadGeosphere(get, now) }),
  'odh-snow': async (get, now) => ({ stations: await loadOdhSnow(get, now) }),
  'odh-sledding': async (get, now) => ({ destinations: await loadOdhSled(get, now) }),
};

function sizeOf(records: Records): number {
  return (records.stations?.length ?? 0) + (records.destinations?.length ?? 0);
}

/**
 * The page asks for the weather of a run from OpenStreetMap only when somebody opens it or looks at
 * its region. A stored forecast would tell the next user of this browser. The ids come from
 * src/domain/osm-runs.ts.
 */
function withoutRuns(weather: Iterable<[string, CachedWeather]>): Record<string, CachedWeather> {
  return Object.fromEntries([...weather].filter(([id]) => !id.startsWith('osm-')));
}

function placeKey({ location }: WeatherPlace): string {
  return `${location.lat},${location.lon},${String(location.elevationM)}`;
}

export interface Engine {
  load(signal: AbortSignal): Promise<void>;
  weather(places: WeatherPlace[], signal: AbortSignal): Promise<void>;
  clear(): Promise<void>;
}

export function createEngine(deps: EngineDeps, emit: (event: EngineEvent) => void): Engine {
  const limit = createLimiter(LIMITS.maxParallel);
  const states = new Map(initialSources().map((state) => [state.id, state]));
  const records = new Map<string, Records>();
  const forecasts = new Map<string, CachedWeather>();
  /** Places with a running request, so that nothing is asked twice. */
  const asked = new Set<string>();
  /** Places whose last request failed. The forecast is complete only without them. */
  const missing = new Set<string>();
  let ready: Promise<void> | null = null;

  const getter =
    (signal: AbortSignal): GetJson =>
    (url) =>
      limit(() => getJson(url, deps, signal));

  const stamp = () => new Date(deps.now()).toISOString();

  function update(id: string, change: Partial<SourceState>): void {
    // Every id comes from the registry, so the state always exists.
    const next = { ...(states.get(id) as SourceState), ...change };
    states.set(id, next);
    emit({ kind: 'source', state: next });
  }

  function fail(id: string, error: unknown): void {
    const state = states.get(id);
    if (error instanceof CancelledError) {
      update(id, { status: state?.lastSuccessAt ? 'stale' : 'idle' });
      return;
    }
    // The last good records stay visible, marked as stale.
    update(id, { status: state?.lastSuccessAt ? 'stale' : 'error', error: errorCode(error) });
  }

  function emitStations(): void {
    const all = [...records.values()].flatMap((entry) => entry.stations ?? []);
    emit({
      kind: 'stations',
      stations: dedupe(all.map((station) => dropOldReading(station, deps.now()))),
    });
  }

  function emitDestinations(): void {
    const all = [...records.values()].flatMap((entry) => entry.destinations ?? []);
    emit({
      kind: 'destinations',
      destinations: all.map((destination) => expireStatus(destination, deps.now())),
    });
  }

  function emitRecords(entry: Records): void {
    if (entry.stations) emitStations();
    if (entry.destinations) emitDestinations();
  }

  function age(weather: Weather): number {
    return deps.now() - Date.parse(weather.fetchedAt);
  }

  function emitWeather(): void {
    const weather: Record<string, Weather> = {};
    for (const [id, entry] of forecasts) {
      const old = age(entry.weather);
      if (old > LIMITS.weatherMaxAgeMs) continue;
      // An old forecast cannot say what falls from the sky now.
      weather[id] =
        old > LIMITS.weatherFreshMs ? { ...entry.weather, snowingNow: null } : entry.weather;
    }
    emit({ kind: 'weather', weather });
  }

  async function restore(): Promise<void> {
    await Promise.all(
      [...states.keys()].map(async (id) => {
        const cached = await deps.cache.read(id);
        if (!cached) return;
        const { lastSuccessAt, stations, destinations, weather } = cached;
        if (weather) {
          const entries = Object.entries(weather);
          const kept = withoutRuns(entries);
          for (const [place, entry] of Object.entries(kept)) forecasts.set(place, entry);
          // Up to v0.15 the page stored the runs too.
          if (forecasts.size < entries.length) {
            await deps.cache.write(id, { lastSuccessAt, weather: kept });
          }
        } else {
          records.set(id, {
            ...(stations && { stations }),
            ...(destinations && { destinations }),
          });
        }
        update(id, {
          status: 'stale',
          lastSuccessAt,
          recordCount: weather ? forecasts.size : sizeOf(cached),
          fromCache: true,
        });
      }),
    );
    if (records.size > 0) {
      emitStations();
      emitDestinations();
    }
    if (forecasts.size > 0) emitWeather();
  }

  function init(): Promise<void> {
    ready ??= restore();
    return ready;
  }

  async function runSource(id: string, loader: Loader, signal: AbortSignal): Promise<void> {
    update(id, { status: 'loading', lastAttemptAt: stamp() });
    try {
      const fresh = await loader(getter(signal), deps.now);
      // An answer without any record is a broken answer. It never replaces good records.
      if (sizeOf(fresh) === 0) throw new SourceError('malformed');
      const lastSuccessAt = stamp();
      records.set(id, fresh);
      update(id, {
        status: 'ok',
        recordCount: sizeOf(fresh),
        lastSuccessAt,
        error: null,
        fromCache: false,
      });
      emitRecords(fresh);
      await deps.cache.write(id, { lastSuccessAt, ...fresh });
    } catch (error) {
      fail(id, error);
    }
  }

  async function runWeather(places: WeatherPlace[], signal: AbortSignal): Promise<void> {
    try {
      for (const [place, weather] of await loadWeather(getter(signal), deps.now, places)) {
        forecasts.set(place.id, { place: placeKey(place), weather });
        missing.delete(place.id);
      }
    } catch (error) {
      for (const { id } of places) missing.add(id);
      throw error;
    }
    emitWeather();
  }

  function batches(places: WeatherPlace[]): WeatherPlace[][] {
    // The service takes an elevation for all places of a request or for none.
    const known = places.filter(({ location }) => location.elevationM !== null);
    const unknown = places.filter(({ location }) => location.elevationM === null);
    return [known, unknown].flatMap((group) =>
      Array.from({ length: Math.ceil(group.length / LIMITS.weatherBatch) }, (_, i) =>
        group.slice(i * LIMITS.weatherBatch, (i + 1) * LIMITS.weatherBatch),
      ),
    );
  }

  return {
    async load(signal) {
      await init();
      await Promise.all(
        Object.entries(LOADERS).map(([id, loader]) => runSource(id, loader, signal)),
      );
      // Time has passed: an old "open" or an old forecast must not look current.
      emitRecords({ stations: [], destinations: [] });
      if (forecasts.size > 0) emitWeather();
    },

    async weather(places, signal) {
      await init();
      // After a correction of a place, the forecast for its old position is wrong.
      const moved = places.filter((place) => {
        const known = forecasts.get(place.id);
        return known !== undefined && known.place !== placeKey(place);
      });
      for (const { id } of moved) forecasts.delete(id);
      if (moved.length > 0) emitWeather();
      const wanted = places.filter((place) => {
        const known = forecasts.get(place.id);
        const old = known === undefined ? Infinity : age(known.weather);
        // From the "future": the clock was set back, and nobody knows how old the forecast is.
        const fresh = old >= -LIMITS.maxClockSkewMs && old <= LIMITS.weatherReloadMs;
        return !fresh && !asked.has(place.id);
      });
      if (wanted.length === 0) {
        // Everything is fresh, for example after a reload of the page. No request is needed.
        if (places.length > 0 && asked.size === 0 && missing.size === 0) {
          update(WEATHER_SOURCE, { status: 'ok', error: null });
        }
        return;
      }
      for (const { id } of wanted) asked.add(id);
      update(WEATHER_SOURCE, { status: 'loading', lastAttemptAt: stamp() });
      const results = await Promise.allSettled(
        batches(wanted).map((batch) => runWeather(batch, signal)),
      );
      for (const { id } of wanted) asked.delete(id);
      const failures = results.filter((result) => result.status === 'rejected');
      // The page asks again after "limit", so this reason counts before the others.
      const failed = failures.find(({ reason }) => errorCode(reason) === 'limit') ?? failures.at(0);
      update(WEATHER_SOURCE, { recordCount: forecasts.size });
      if (failed && failures.length === results.length) {
        fail(WEATHER_SOURCE, failed.reason);
        return;
      }
      const lastSuccessAt = stamp();
      update(WEATHER_SOURCE, { lastSuccessAt, fromCache: false });
      if (failed) fail(WEATHER_SOURCE, failed.reason);
      // Another request has failed: its error stays until its places have a forecast.
      else if (missing.size > 0) update(WEATHER_SOURCE, { status: 'stale' });
      else update(WEATHER_SOURCE, { status: 'ok', error: null });
      // Also after a partial answer: the next visit must not ask for these places again.
      for (const [id, entry] of forecasts) {
        if (age(entry.weather) > LIMITS.weatherMaxAgeMs) forecasts.delete(id);
      }
      await deps.cache.write(WEATHER_SOURCE, {
        lastSuccessAt,
        weather: withoutRuns(forecasts),
      });
    },

    async clear() {
      await init();
      await deps.cache.clear();
      records.clear();
      forecasts.clear();
      missing.clear();
      for (const state of initialSources()) update(state.id, state);
      emitStations();
      emitDestinations();
      emitWeather();
    },
  };
}
