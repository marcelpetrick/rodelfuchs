// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SourceState } from '../../../src/contract/types';
import type { Cache, CachedWeather, CacheRecord } from '../../../src/data/cache';
import { createEngine, type EngineEvent } from '../../../src/data/engine';
import type { FetchFn } from '../../../src/data/http';
import { loadPlaces, loadRegistry } from '../../../src/domain';
import avalanche from '../../fixtures/data/avalanche.json';
import geosphere from '../../fixtures/data/geosphere.json';
import metadata from '../../fixtures/data/geosphere-metadata.json';
import odhSledding from '../../fixtures/data/odh-sledding.json';
import odhSnow from '../../fixtures/data/odh-snow.json';
import openMeteo from '../../fixtures/data/open-meteo.json';
import siag from '../../fixtures/data/siag.json';

const START = Date.parse('2026-12-24T22:00:00Z');
const HOUR = 3_600_000;

/** Answers like the real servers. A test can replace the answer of one server. */
function server(replace: Record<string, () => Response> = {}) {
  return vi.fn<FetchFn>((url) => {
    for (const [part, answer] of Object.entries(replace)) {
      if (url.includes(part)) return Promise.resolve(answer());
    }
    if (url.includes('wiski.tirol.gv.at')) return Promise.resolve(Response.json(avalanche));
    if (url.includes('siag.it')) return Promise.resolve(Response.json(siag));
    if (url.includes('/metadata')) return Promise.resolve(Response.json(metadata));
    if (url.includes('geosphere.at')) return Promise.resolve(Response.json(geosphere));
    if (url.includes('Measuringpoint')) return Promise.resolve(Response.json(odhSnow));
    if (url.includes('ODHActivityPoi')) return Promise.resolve(Response.json(odhSledding));
    const count = (new URL(url).searchParams.get('latitude') ?? '').split(',').length;
    const one = openMeteo[0];
    return Promise.resolve(
      Response.json(count === 1 ? one : Array.from({ length: count }, () => one)),
    );
  });
}

function memoryCache(): Cache & { data: Map<string, CacheRecord> } {
  const data = new Map<string, CacheRecord>();
  return {
    data,
    read: (id) => Promise.resolve(data.get(id) ?? null),
    write: (id, record) => {
      data.set(id, structuredClone(record));
      return Promise.resolve();
    },
    clear: () => {
      data.clear();
      return Promise.resolve();
    },
  };
}

function setup(fetch: FetchFn, cache = memoryCache()) {
  const events: EngineEvent[] = [];
  const engine = createEngine(
    { fetch, cache, now: Date.now, random: () => 0.5, online: () => true },
    (event) => events.push(event),
  );
  const last = <K extends EngineEvent['kind']>(kind: K) =>
    events.findLast((event): event is Extract<EngineEvent, { kind: K }> => event.kind === kind);
  const state = (id: string): SourceState | undefined =>
    events.findLast((event) => event.kind === 'source' && event.state.id === id)?.kind === 'source'
      ? events
          .filter((event) => event.kind === 'source')
          .map((event) => event.state)
          .findLast((source) => source.id === id)
      : undefined;
  return { engine, events, last, state, cache };
}

const signal = new AbortController().signal;
const place = (id: string, elevationM: number | null = 1100) => ({
  id,
  location: { lat: 47.6, lon: 11.9, elevationM },
});

beforeEach(() => {
  vi.useFakeTimers({ now: START });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('loading records', () => {
  it('shows each source as soon as it answers', async () => {
    const { engine, events, last, state } = setup(server());
    await engine.load(signal);
    const ids = ['tirol-ogd', 'siag', 'geosphere', 'odh-snow', 'odh-sledding'];
    for (const id of ids) {
      expect(state(id)).toMatchObject({ status: 'ok', error: null, fromCache: false });
    }
    expect(events.filter(({ kind }) => kind === 'stations').length).toBeGreaterThan(3);
    const providers = new Set(last('stations')?.stations.map(({ providerId }) => providerId));
    expect([...providers].sort()).toEqual(['geosphere', 'odh-snow', 'siag', 'tirol-ogd']);
    expect(last('destinations')?.destinations).not.toHaveLength(0);
  });

  it('keeps the other sources when one fails', async () => {
    const { engine, last, state } = setup(
      server({ 'siag.it': () => new Response('', { status: 404 }) }),
    );
    await engine.load(signal);
    expect(state('siag')).toMatchObject({ status: 'error', error: 'http', lastSuccessAt: null });
    expect(state('geosphere')).toMatchObject({ status: 'ok' });
    expect(last('stations')?.stations.length).toBeGreaterThan(0);
  });

  it.each([
    ['an empty list', () => Response.json({ rows: [] })],
    ['another shape', () => Response.json({ rows: 'x' })],
    ['a web page', () => new Response('<html>')],
  ])('never replaces good records with %s', async (_name, bad) => {
    const cache = memoryCache();
    let broken = false;
    const { engine, last, state } = setup(
      server({ 'siag.it': () => (broken ? bad() : Response.json(siag)) }),
      cache,
    );
    await engine.load(signal);
    const good = cache.data.get('siag');
    broken = true;
    await engine.load(signal);
    expect(state('siag')).toMatchObject({
      status: 'stale',
      error: 'malformed',
      lastSuccessAt: '2026-12-24T22:00:00.000Z',
    });
    expect(cache.data.get('siag')).toEqual(good);
    expect(last('stations')?.stations.some(({ providerId }) => providerId === 'siag')).toBe(true);
  });

  it('lets a cancelled run end without an error message', async () => {
    const { engine, state } = setup(server());
    await engine.load(AbortSignal.abort());
    expect(state('siag')).toMatchObject({ status: 'idle', error: null });
    await engine.load(signal);
    await engine.load(AbortSignal.abort());
    expect(state('siag')).toMatchObject({ status: 'stale', error: null });
  });
});

describe('cached records', () => {
  it('shows them first, with their own times, and marks old flags as unknown', async () => {
    const first = setup(server());
    await first.engine.load(signal);
    await first.engine.weather([place('a')], signal);
    vi.setSystemTime(START + 72 * HOUR);
    const second = setup(server({ '': () => new Response('', { status: 404 }) }), first.cache);
    await second.engine.load(signal);
    expect(second.state('siag')).toMatchObject({
      status: 'stale',
      error: 'http',
      fromCache: true,
      lastSuccessAt: '2026-12-24T22:00:00.000Z',
    });
    const station = second
      .last('stations')
      ?.stations.find(({ name }) => name === 'Seiser Alm Zallinger');
    expect(station).toMatchObject({ depthCm: 90, observedAt: '2026-12-24T21:30:00.000Z' });
    const statuses = second.last('destinations')?.destinations.map(({ status }) => status.value);
    expect(new Set(statuses)).toEqual(new Set(['unknown']));
    // A forecast from three days ago is not shown at all.
    expect(second.last('weather')?.weather).toEqual({});
  });
});

describe('weather', () => {
  it('asks once per hour and place', async () => {
    const fetch = server();
    const { engine, last, state } = setup(fetch);
    await engine.weather([place('a'), place('b')], signal);
    await engine.weather([place('a'), place('b')], signal);
    expect(fetch).toHaveBeenCalledOnce();
    expect(Object.keys(last('weather')?.weather ?? {})).toEqual(['a', 'b']);
    expect(state('open-meteo')).toMatchObject({ status: 'ok', recordCount: 2 });
    vi.setSystemTime(START + HOUR + 1);
    await engine.weather([place('a')], signal);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('asks again when a place has moved, but not twice at the same time', async () => {
    const fetch = server();
    const { engine } = setup(fetch);
    await Promise.all([engine.weather([place('a')], signal), engine.weather([place('a')], signal)]);
    expect(fetch).toHaveBeenCalledOnce();
    await engine.weather([place('a', 1200)], signal);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('splits long lists and keeps places without elevation apart', async () => {
    const fetch = server();
    const { engine } = setup(fetch);
    const many = Array.from({ length: 41 }, (_, i) => place(`p${String(i)}`));
    await engine.weather([...many, place('x', null)], signal);
    expect(fetch).toHaveBeenCalledTimes(3);
    const without = fetch.mock.calls.filter(([url]) => !url.includes('elevation='));
    expect(without).toHaveLength(1);
  });

  it('does not say "snowing now" with an old forecast', async () => {
    const cache = memoryCache();
    const first = setup(server(), cache);
    await first.engine.weather([place('a')], signal);
    expect(first.last('weather')?.weather['a']?.snowingNow).toBe(false);
    vi.setSystemTime(START + 2 * HOUR);
    const second = setup(server({ 'open-meteo': () => new Response('', { status: 429 }) }), cache);
    await second.engine.weather([place('a')], signal);
    expect(second.last('weather')?.weather['a']).toMatchObject({
      snowingNow: null,
      fetchedAt: '2026-12-24T22:00:00.000Z',
    });
    expect(second.state('open-meteo')).toMatchObject({ status: 'stale', error: 'limit' });
  });

  it('keeps the forecasts that arrived when another part fails', async () => {
    const cache = memoryCache();
    const some = (count: number): boolean => count === 40;
    const answer = server();
    const limited: FetchFn = (url, init) => {
      const count = (new URL(url).searchParams.get('latitude') ?? '').split(',').length;
      return some(count) ? answer(url, init) : Promise.resolve(new Response('', { status: 429 }));
    };
    const many = Array.from({ length: 41 }, (_, i) => place(`p${String(i)}`));
    const first = setup(vi.fn<FetchFn>(limited), cache);
    await first.engine.weather(many, signal);
    expect(first.state('open-meteo')).toMatchObject({
      status: 'stale',
      error: 'limit',
      recordCount: 40,
      lastSuccessAt: '2026-12-24T22:00:00.000Z',
    });
    // The next visit asks only for the one that is missing.
    const fetch = server();
    await setup(fetch, cache).engine.weather(many, signal);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(fetch.mock.calls[0]?.[0] ?? '').searchParams.get('latitude')).toBe('47.6');
  });

  it('stays incomplete until every place that failed has a forecast', async () => {
    const fetch = server();
    const answers: ((response: Response) => void)[] = [];
    const later = () => new Promise<Response>((resolve) => answers.push(resolve));
    fetch.mockImplementationOnce(later).mockImplementationOnce(later);
    const { engine, last, state } = setup(fetch);
    const first = engine.weather([place('a')], signal);
    const second = engine.weather([place('b')], signal);
    await vi.advanceTimersByTimeAsync(0);
    answers[0]?.(new Response('', { status: 404 }));
    await first;
    expect(state('open-meteo')).toMatchObject({ status: 'error', error: 'http' });
    answers[1]?.(Response.json(openMeteo[0]));
    await second;
    expect(Object.keys(last('weather')?.weather ?? {})).toEqual(['b']);
    expect(state('open-meteo')).toMatchObject({ status: 'stale', error: 'http', recordCount: 1 });
    // Nothing to ask for is no success either.
    await engine.weather([place('b')], signal);
    expect(state('open-meteo')).toMatchObject({ status: 'stale', error: 'http' });
    await engine.weather([place('a'), place('b')], signal);
    expect(state('open-meteo')).toMatchObject({ status: 'ok', error: null, recordCount: 2 });
  });

  it('forgets the failed places with the cache', async () => {
    let broken = true;
    const answer = server();
    const { engine, state } = setup((url, init) =>
      broken ? Promise.resolve(new Response('', { status: 404 })) : answer(url, init),
    );
    await engine.weather([place('a')], signal);
    await engine.clear();
    broken = false;
    await engine.weather([place('b')], signal);
    expect(state('open-meteo')).toMatchObject({ status: 'ok', error: null });
  });

  it('never shows the forecast of an old position', async () => {
    const cache = memoryCache();
    await setup(server(), cache).engine.weather([place('a'), place('b')], signal);
    const { engine, last } = setup(
      server({ 'open-meteo': () => new Response('', { status: 404 }) }),
      cache,
    );
    await engine.weather([place('a', 1200), place('b')], signal);
    expect(Object.keys(last('weather')?.weather ?? {})).toEqual(['b']);
  });

  it('calls a fresh forecast from the cache loaded, not old', async () => {
    const cache = memoryCache();
    await setup(server(), cache).engine.weather([place('a')], signal);
    vi.setSystemTime(START + HOUR / 2);
    const fetch = server();
    const { engine, state } = setup(fetch, cache);
    await engine.weather([], signal);
    expect(state('open-meteo')).toMatchObject({ status: 'stale' });
    await engine.weather([place('a')], signal);
    expect(fetch).not.toHaveBeenCalled();
    expect(state('open-meteo')).toMatchObject({
      status: 'ok',
      error: null,
      fromCache: true,
      lastSuccessAt: '2026-12-24T22:00:00.000Z',
    });
  });

  it('asks at once when the clock was set back, but not for a small step', async () => {
    const fetch = server();
    const { engine, state } = setup(fetch);
    await engine.weather([place('a')], signal);
    vi.setSystemTime(START - 10 * 60_000);
    await engine.weather([place('a')], signal);
    expect(fetch).toHaveBeenCalledOnce();
    vi.setSystemTime(START - 5 * HOUR);
    await engine.weather([place('a')], signal);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(state('open-meteo')).toMatchObject({
      status: 'ok',
      lastSuccessAt: '2026-12-24T17:00:00.000Z',
    });
  });

  it('removes very old forecasts from the cache', async () => {
    const { engine, cache } = setup(server());
    await engine.weather([place('a')], signal);
    vi.setSystemTime(START + 13 * HOUR);
    await engine.weather([place('b')], signal);
    expect(Object.keys(cache.data.get('open-meteo')?.weather ?? {})).toEqual(['b']);
  });

  it('shows old forecasts as old when the records load again', async () => {
    const { engine, last } = setup(server());
    await engine.weather([place('a')], signal);
    vi.setSystemTime(START + 2 * HOUR);
    await engine.load(signal);
    expect(last('weather')?.weather['a']?.snowingNow).toBeNull();
  });
});

describe('runs that nobody checked', () => {
  const run = place('osm-way-1', null);
  const failing = () => server({ 'open-meteo': () => new Response('', { status: 404 }) });
  const stored = (cache: ReturnType<typeof memoryCache>): string[] =>
    Object.keys(cache.data.get('open-meteo')?.weather ?? {});

  it('have ids of their own, which no checked place has', () => {
    const isRun = ({ id }: { id: string }): boolean => id.startsWith('osm-');
    const [runs, checked] = [loadPlaces().filter(isRun), loadRegistry()];
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.every(({ category }) => category === 'mapped')).toBe(true);
    expect(checked.some(isRun)).toBe(false);
    expect(runs.length + checked.length).toBe(loadPlaces().length);
  });

  it('leave no trace in the storage, but the checked places stay for offline use', async () => {
    const cache = memoryCache();
    const checked = loadRegistry().map(({ id, location }) => ({ id, location }));
    const first = setup(server(), cache);
    await first.engine.weather(checked, signal);
    await first.engine.weather([run], signal);
    // On this visit the forecast of the run shows.
    expect(first.last('weather')?.weather['osm-way-1']).toBeDefined();
    expect(first.state('open-meteo')).toMatchObject({ recordCount: checked.length + 1 });
    const ids = checked.map(({ id }) => id).sort();
    expect(stored(cache).sort()).toEqual(ids);
    const second = setup(failing(), cache);
    await second.engine.load(signal);
    expect(Object.keys(second.last('weather')?.weather ?? {}).sort()).toEqual(ids);
  });

  it('go away when an older version of the page has stored them', async () => {
    const cache = memoryCache();
    await setup(server(), cache).engine.weather([place('a')], signal);
    const record = cache.data.get('open-meteo') as CacheRecord;
    const forecast = record.weather?.['a'] as CachedWeather;
    cache.data.set('open-meteo', { ...record, weather: { a: forecast, 'osm-way-1': forecast } });
    const write = vi.spyOn(cache, 'write');
    const { engine, last } = setup(failing(), cache);
    await engine.weather([], signal);
    expect(cache.data.get('open-meteo')).toEqual(record);
    expect(Object.keys(last('weather')?.weather ?? {})).toEqual(['a']);
    // A clean record is not written again.
    await setup(failing(), cache).engine.weather([], signal);
    expect(write).toHaveBeenCalledOnce();
  });
});

describe('clear', () => {
  it('forgets the cache and the shown records', async () => {
    const { engine, last, state, cache } = setup(server());
    await engine.load(signal);
    await engine.weather([place('a')], signal);
    await engine.clear();
    expect(cache.data.size).toBe(0);
    expect(last('stations')?.stations).toEqual([]);
    expect(last('destinations')?.destinations).toEqual([]);
    expect(last('weather')?.weather).toEqual({});
    expect(state('siag')).toMatchObject({ status: 'idle', recordCount: 0, lastSuccessAt: null });
  });
});
