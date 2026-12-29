// SPDX-License-Identifier: GPL-3.0-or-later
// The page side: talks to the worker, plans the refreshes, builds snapshots.
import type { DataClient, Snapshot, SourceState } from '../contract/types';
import { LIMITS } from './config';
import type { EngineEvent } from './engine';
import { browserDeps, createHost, type Request, type Response } from './protocol';
import type { WeatherPlace } from './providers/openmeteo';
import { initialSources, WEATHER_SOURCE } from './sources';

type NewRequest =
  { type: 'load' } | { type: 'weather'; places: WeatherPlace[] } | { type: 'clear' };

function latest(sources: SourceState[]): string | null {
  // ISO times in UTC sort like text.
  return sources.reduce<string | null>(
    (best, { lastSuccessAt }) =>
      lastSuccessAt !== null && (best === null || lastSuccessAt > best) ? lastSuccessAt : best,
    null,
  );
}

/**
 * So often a visible page looks at the clock. A sleeping computer stops the timers but not the
 * clock, and no event says that it woke up.
 */
const CLOCK_CHECK_MS = 60_000;

export function createClient(createWorker: () => Worker): DataClient {
  const listeners = new Set<(snapshot: Snapshot) => void>();
  const pending = new Map<number, { request: Request; resolve: () => void }>();
  /** Time limits of the requests that the worker has. */
  const limits = new Map<number, ReturnType<typeof setTimeout>>();
  const places = new Map<string, WeatherPlace>();
  const events = new AbortController();

  let snapshot: Snapshot = {
    stations: [],
    liveDestinations: [],
    weather: {},
    sources: initialSources(),
    worker: { mode: 'main-thread', messages: 0, lastRunMs: null },
    loading: false,
    online: navigator.onLine,
    lastSuccessAt: null,
  };
  let send: ((request: Request) => void) | null = null;
  let worker: Worker | null = null;
  let readyTimer: ReturnType<typeof setTimeout> | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let weatherTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** When to ask again for the weather after "limit reached". null = no try is planned. */
  let retryAt: number | null = null;
  /** One try for each refresh. */
  let hasRetried = false;
  let nextId = 1;
  let running: Promise<void> | null = null;
  /** The connection came back during a run. */
  let isRepeatDue = false;
  let lastRun = 0;
  let lastManual = -Infinity;
  let started = false;
  let disposed = false;

  // A function, because the value can change during every "await".
  const isDisposed = (): boolean => disposed;

  function publish(change: Partial<Snapshot>): void {
    if (disposed) return;
    snapshot = { ...snapshot, ...change };
    for (const listener of listeners) listener(snapshot);
  }

  function apply(event: EngineEvent): Partial<Snapshot> {
    switch (event.kind) {
      case 'source': {
        const sources = snapshot.sources.map((source) =>
          source.id === event.state.id ? event.state : source,
        );
        return { sources, lastSuccessAt: latest(sources) };
      }
      case 'stations':
        return { stations: event.stations };
      case 'destinations':
        return { liveDestinations: event.destinations };
      case 'weather':
        return { weather: event.weather };
    }
  }

  function receive(response: Response, fromWorker: boolean): void {
    const info = { ...snapshot.worker };
    // Count only what a real worker has sent.
    if (fromWorker) info.messages += 1;
    if (response.type === 'progress' || response.type === 'partial') {
      publish({ ...apply(response.event), worker: info });
      return;
    }
    if (response.type === 'done') info.lastRunMs = response.ms;
    if (response.type === 'error') info.failure = { message: response.message };
    const done = pending.get(response.id);
    clearTimeout(limits.get(response.id));
    limits.delete(response.id);
    pending.delete(response.id);
    publish({ worker: info, loading: pending.size > 0 });
    if (done?.request.type === 'weather') planRetry();
    done?.resolve();
  }

  function deliverPending(): void {
    for (const { request } of pending.values()) send?.(request);
  }

  function stopLimits(): void {
    clearTimeout(readyTimer);
    for (const timer of limits.values()) clearTimeout(timer);
    limits.clear();
  }

  function useMainThread(): void {
    stopLimits();
    worker?.terminate();
    worker = null;
    const handle = createHost(browserDeps(), (response) => {
      receive(response, false);
    });
    send = (request) => void handle(request);
    publish({ worker: { ...snapshot.worker, mode: 'main-thread' } });
    deliverPending();
  }

  function connect(): void {
    let candidate: Worker;
    try {
      candidate = createWorker();
    } catch {
      useMainThread();
      return;
    }
    worker = candidate;
    const giveUp = () => {
      // Only the first failure counts, and nothing after dispose().
      if (worker === candidate) useMainThread();
    };
    // A worker file that cannot load gives an event, not an exception.
    candidate.addEventListener('error', giveUp);
    candidate.addEventListener('messageerror', giveUp);
    readyTimer = setTimeout(giveUp, LIMITS.workerReadyMs);
    candidate.addEventListener('message', (event: MessageEvent<Response>) => {
      if (worker !== candidate) return;
      if (event.data.type === 'ready') {
        clearTimeout(readyTimer);
        snapshot = { ...snapshot, worker: { ...snapshot.worker, mode: 'worker' } };
        send = (request) => {
          candidate.postMessage(request);
          // A worker can also stop without an event. The main thread then repeats the request.
          if (request.type !== 'cancel') {
            limits.set(request.id, setTimeout(giveUp, LIMITS.requestMs));
          }
        };
        deliverPending();
      }
      receive(event.data, true);
    });
  }

  function ask(request: NewRequest): Promise<void> {
    const id = nextId;
    nextId += 1;
    return new Promise((resolve) => {
      const full: Request = { id, ...request };
      pending.set(id, { request: full, resolve });
      publish({ loading: true });
      send?.(full);
    });
  }

  function schedule(): void {
    clearTimeout(refreshTimer);
    if (disposed || document.hidden) return;
    const now = Date.now();
    // After the clock was set back, the wait starts again: it is never longer than one pause.
    lastRun = Math.min(lastRun, now);
    const wait = Math.max(0, lastRun + LIMITS.refreshMs - now);
    refreshTimer =
      wait > CLOCK_CHECK_MS
        ? setTimeout(schedule, CLOCK_CHECK_MS)
        : setTimeout(() => void run(), wait);
  }

  /** The service counts by the minute: after "limit reached" one more try is worth it. */
  function planRetry(): void {
    const weather = snapshot.sources.find(({ id }) => id === WEATHER_SOURCE);
    if (weather?.error !== 'limit' || hasRetried) return;
    hasRetried = true;
    retryAt = Date.now() + LIMITS.limitPauseMs + Math.random() * LIMITS.limitSpreadMs;
    scheduleRetry();
  }

  function scheduleRetry(): void {
    clearTimeout(retryTimer);
    if (retryAt === null || document.hidden) return;
    retryTimer = setTimeout(
      () => {
        retryAt = null;
        // The engine asks only for the places without a fresh forecast.
        void ask({ type: 'weather', places: [...places.values()] });
      },
      Math.max(0, retryAt - Date.now()),
    );
  }

  function run(): Promise<void> {
    // Two wishes at the same time share one run.
    if (running) return running;
    clearTimeout(refreshTimer);
    clearTimeout(retryTimer);
    retryAt = null;
    hasRetried = false;
    lastRun = Date.now();
    running = Promise.all([
      ask({ type: 'load' }),
      places.size > 0 ? ask({ type: 'weather', places: [...places.values()] }) : null,
    ]).then(() => {
      running = null;
      const repeat = isRepeatDue && !isDisposed();
      isRepeatDue = false;
      if (repeat) void run();
      else schedule();
    });
    return running;
  }

  function listen(): void {
    const options = { signal: events.signal };
    document.addEventListener(
      'visibilitychange',
      () => {
        // In this order: a refresh that is due starts first and drops the try.
        schedule();
        scheduleRetry();
      },
      options,
    );
    window.addEventListener('focus', schedule, options);
    window.addEventListener('pageshow', schedule, options);
    window.addEventListener(
      'online',
      () => {
        publish({ online: true });
        // Sources that failed without a connection would wait for the next refresh.
        if (running) isRepeatDue = true;
        void run();
      },
      options,
    );
    window.addEventListener(
      'offline',
      () => {
        publish({ online: false });
      },
      options,
    );
  }

  return {
    start(newPlaces) {
      if (started || disposed) return;
      started = true;
      for (const place of newPlaces) places.set(place.id, place);
      listen();
      connect();
      void run();
    },

    async refresh() {
      // Without the sign: a clock that was set back must not lock the button for hours.
      const pause = Math.abs(Date.now() - lastManual);
      if (!started || disposed || pause < LIMITS.cooldownMs) return false;
      lastManual = Date.now();
      await run();
      return true;
    },

    requestWeather(newPlaces) {
      for (const { id, location } of newPlaces) places.set(id, { id, location });
      if (!started || disposed || newPlaces.length === 0) return;
      // Many small wishes in a short time become one request.
      clearTimeout(weatherTimer);
      weatherTimer = setTimeout(() => {
        void ask({ type: 'weather', places: [...places.values()] });
      }, 100);
    },

    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot);
      return () => {
        listeners.delete(listener);
      };
    },

    async clearCache() {
      if (!started || disposed) return;
      await ask({ type: 'clear' });
      // The storage is empty now. The new run reports itself, so nobody has to wait for it here.
      // A run from before the clear has lost records, so it cannot count as the new one.
      void Promise.resolve(running).then(() => {
        if (!isDisposed()) void run();
      });
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      events.abort();
      clearTimeout(refreshTimer);
      clearTimeout(weatherTimer);
      clearTimeout(retryTimer);
      for (const id of pending.keys()) send?.({ id: 0, type: 'cancel', target: id });
      stopLimits();
      worker?.terminate();
      worker = null;
      for (const { resolve } of pending.values()) resolve();
      pending.clear();
      listeners.clear();
    },
  };
}
