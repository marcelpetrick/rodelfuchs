// SPDX-License-Identifier: GPL-3.0-or-later
// Messages between the page and the web worker.
import { createCache } from './cache';
import { createEngine, type EngineDeps, type EngineEvent } from './engine';
import type { WeatherPlace } from './providers/openmeteo';
import { WEATHER_SOURCE } from './sources';

export type Request =
  | { id: number; type: 'load' }
  | { id: number; type: 'weather'; places: WeatherPlace[] }
  | { id: number; type: 'clear' }
  | { id: number; type: 'cancel'; target: number };

export type Response =
  | { id: 0; type: 'ready' }
  /** State of one source while request "id" runs. */
  | { id: number; type: 'progress'; event: EngineEvent & { kind: 'source' } }
  /** Records that can be shown before the request is complete. */
  | { id: number; type: 'partial'; event: Exclude<EngineEvent, { kind: 'source' }> }
  | { id: number; type: 'done'; ms: number }
  | { id: number; type: 'error'; message: string };

export function browserDeps(): EngineDeps {
  return {
    fetch: (url, init) => fetch(url, init),
    random: Math.random,
    now: Date.now,
    online: () => navigator.onLine,
    cache: createCache(() => globalThis.indexedDB as IDBFactory | undefined),
  };
}

/** Answers requests. The worker and the main thread use the same code. */
export function createHost(
  deps: EngineDeps,
  post: (response: Response) => void,
): (request: Request) => Promise<void> {
  // Loading records and loading weather run side by side: each event carries
  // the id of the request that it belongs to.
  const owner = { records: 0, weather: 0 };
  const running = new Map<number, AbortController>();
  const engine = createEngine(deps, (event) => {
    if (event.kind === 'source') {
      const id = event.state.id === WEATHER_SOURCE ? owner.weather : owner.records;
      post({ id, type: 'progress', event });
    } else {
      post({
        id: event.kind === 'weather' ? owner.weather : owner.records,
        type: 'partial',
        event,
      });
    }
  });

  return async (request) => {
    if (request.type === 'cancel') {
      running.get(request.target)?.abort();
      return;
    }
    const { id } = request;
    const started = deps.now();
    const controller = new AbortController();
    running.set(id, controller);
    if (request.type !== 'weather') owner.records = id;
    if (request.type !== 'load') owner.weather = id;
    try {
      if (request.type === 'load') await engine.load(controller.signal);
      else if (request.type === 'weather') await engine.weather(request.places, controller.signal);
      else await engine.clear();
      post({ id, type: 'done', ms: deps.now() - started });
    } catch (error) {
      post({ id, type: 'error', message: String(error) });
    } finally {
      running.delete(id);
    }
  };
}
