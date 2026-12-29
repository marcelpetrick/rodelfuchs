// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataClient, Snapshot } from '../../../src/contract/types';
import { createClient } from '../../../src/data/client';
import { LIMITS } from '../../../src/data/config';
import { createDataClient } from '../../../src/data/index';
import { createHost, type Request, type Response as Answer } from '../../../src/data/protocol';
import siag from '../../fixtures/data/siag.json';

const START = Date.parse('2026-12-24T22:00:00Z');
const MINUTE = 60_000;
const place = (id: string) => ({ id, location: { lat: 47.6, lon: 11.9, elevationM: 1100 } });

/** A worker that the test controls. */
class FakeWorker extends EventTarget {
  requests: Request[] = [];
  terminated = false;

  postMessage(request: Request): void {
    this.requests.push(request);
  }
  terminate(): void {
    this.terminated = true;
  }
  answer(data: Answer): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
  finishAll(): void {
    for (const { id } of this.requests.splice(0)) this.answer({ id, type: 'done', ms: 12 });
  }
}

let clients: DataClient[] = [];
let hidden = false;

function setup() {
  const worker = new FakeWorker();
  const client = createClient(() => worker as unknown as Worker);
  clients.push(client);
  const snapshots: Snapshot[] = [];
  client.subscribe((snapshot) => snapshots.push(snapshot));
  const last = (): Snapshot => {
    const snapshot = snapshots.at(-1);
    if (!snapshot) throw new Error('no snapshot');
    return snapshot;
  };
  return { worker, client, snapshots, last };
}

function setHidden(value: boolean): void {
  hidden = value;
  document.dispatchEvent(new Event('visibilitychange'));
}

const answer = (url: string): Promise<Response> =>
  url.includes('siag.it')
    ? Promise.resolve(Response.json(siag))
    : Promise.resolve(new Response('', { status: 404 }));
const fetchMock = vi.fn(answer);

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset().mockImplementation(answer);
  hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => {
  for (const client of clients) client.dispose();
  clients = [];
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('worker', () => {
  it('sends the requests when the worker is ready and counts its messages', async () => {
    const { worker, client, last } = setup();
    client.start([place('a')]);
    expect(worker.requests).toEqual([]);
    expect(last()).toMatchObject({ loading: true, worker: { mode: 'main-thread', messages: 0 } });
    worker.answer({ id: 0, type: 'ready' });
    expect(worker.requests.map(({ type }) => type)).toEqual(['load', 'weather']);
    expect(last().worker).toMatchObject({ mode: 'worker', messages: 1 });
    worker.finishAll();
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toMatchObject({
      loading: false,
      worker: { mode: 'worker', messages: 3, lastRunMs: 12 },
    });
    // The time limit for the start is over: the worker stays.
    await vi.advanceTimersByTimeAsync(6_000);
    expect(worker.terminated).toBe(false);
  });

  it('builds the snapshot from the events', () => {
    const { worker, client, last } = setup();
    client.start([]);
    worker.answer({ id: 0, type: 'ready' });
    const [a, b] = last().sources;
    if (!a || !b) throw new Error('no sources');
    const progress = (state: typeof a) => {
      worker.answer({ id: 1, type: 'progress', event: { kind: 'source', state } });
    };
    progress({ ...a, status: 'ok', lastSuccessAt: '2026-12-24T22:00:00.000Z' });
    progress({ ...b, status: 'stale', lastSuccessAt: '2026-12-24T20:00:00.000Z' });
    expect(last().lastSuccessAt).toBe('2026-12-24T22:00:00.000Z');
    expect(
      last()
        .sources.slice(0, 2)
        .map(({ status }) => status),
    ).toEqual(['ok', 'stale']);
    worker.answer({ id: 1, type: 'partial', event: { kind: 'stations', stations: [] } });
    worker.answer({ id: 1, type: 'partial', event: { kind: 'destinations', destinations: [] } });
    worker.answer({ id: 1, type: 'partial', event: { kind: 'weather', weather: {} } });
    expect(last().worker.messages).toBe(6);
  });

  it('ends a request that failed in the worker', async () => {
    const { worker, client, last } = setup();
    client.start([]);
    worker.answer({ id: 0, type: 'ready' });
    worker.answer({ id: 1, type: 'error', message: 'x' });
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toMatchObject({ loading: false, worker: { lastRunMs: null } });
    expect(last().worker.failure).toEqual({ message: 'x' });
  });

  it.each(['error', 'messageerror'])('moves to the main thread after "%s"', async (type) => {
    const { worker, client, last } = setup();
    client.start([]);
    worker.answer({ id: 0, type: 'ready' });
    worker.dispatchEvent(new Event(type));
    worker.dispatchEvent(new Event(type));
    expect(worker.terminated).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    // The open request is answered on the main thread; the count stays true.
    expect(last()).toMatchObject({
      loading: false,
      worker: { mode: 'main-thread', messages: 1 },
    });
    expect(last().stations.map(({ name }) => name)).toContain('Seiser Alm Zallinger');
    worker.answer({ id: 0, type: 'ready' });
    expect(last().worker.mode).toBe('main-thread');
  });

  it('moves to the main thread when the worker does not start in time', async () => {
    const { worker, client, last } = setup();
    client.start([]);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(worker.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(worker.terminated).toBe(true);
    expect(last().stations.length).toBeGreaterThan(0);
  });

  it('moves to the main thread when a ready worker goes silent', async () => {
    const { worker, client, last } = setup();
    client.start([]);
    worker.answer({ id: 0, type: 'ready' });
    await vi.advanceTimersByTimeAsync(LIMITS.requestMs - 1);
    expect(worker.terminated).toBe(false);
    expect(last().loading).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(worker.terminated).toBe(true);
    expect(last()).toMatchObject({ loading: false, worker: { mode: 'main-thread' } });
    expect(last().stations.length).toBeGreaterThan(0);
  });

  it('keeps a worker that answers each request in time', async () => {
    const { worker, client } = setup();
    client.start([]);
    worker.answer({ id: 0, type: 'ready' });
    for (let run = 0; run < 3; run += 1) {
      await vi.advanceTimersByTimeAsync(LIMITS.requestMs - 1);
      worker.finishAll();
      await vi.advanceTimersByTimeAsync(15 * MINUTE - LIMITS.requestMs + 1);
      expect(worker.requests).toHaveLength(1);
    }
    expect(worker.terminated).toBe(false);
  });

  it('works in a browser without workers', async () => {
    vi.stubGlobal('Worker', undefined);
    const client = createDataClient();
    clients.push(client);
    let snapshot: Snapshot | undefined;
    client.subscribe((value) => (snapshot = value));
    client.start([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(snapshot).toMatchObject({ worker: { mode: 'main-thread', messages: 0 } });
    expect(snapshot?.stations.length).toBeGreaterThan(0);
  });
});

describe('refresh', () => {
  async function running() {
    const all = setup();
    all.client.start([]);
    all.worker.answer({ id: 0, type: 'ready' });
    all.worker.finishAll();
    await vi.advanceTimersByTimeAsync(0);
    return all;
  }

  it('runs every 15 minutes while the page is visible', async () => {
    const { worker } = await running();
    await vi.advanceTimersByTimeAsync(15 * MINUTE - 1);
    expect(worker.requests).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(worker.requests).toHaveLength(1);
  });

  it('pauses while hidden and catches up on return', async () => {
    const { worker } = await running();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(60 * MINUTE);
    expect(worker.requests).toHaveLength(0);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.requests).toHaveLength(1);
  });

  it('does not run on return when the data is fresh', async () => {
    const { worker } = await running();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(MINUTE);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(worker.requests).toHaveLength(0);
  });

  it('REQ-029: loads soon after the computer woke up without an event', async () => {
    const { worker, snapshots, last } = await running();
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    const drawn = snapshots.length;
    // The timers slept with the computer: only the clock has moved.
    vi.setSystemTime(START + 180 * MINUTE);
    await vi.advanceTimersByTimeAsync(MINUTE + 1);
    expect(worker.requests.map(({ type }) => type)).toEqual(['load']);
    // The page draws at once, so an old value does not wait for the answer to look old.
    expect(snapshots.length).toBeGreaterThan(drawn);
    expect(last().loading).toBe(true);
    // The next looks at the clock start no second run beside this one.
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(worker.requests).toHaveLength(1);
  });

  it.each(['focus', 'pageshow'])('REQ-029: loads on "%s" when the time is over', async (type) => {
    const { worker, client } = await running();
    const tell = async (): Promise<void> => {
      window.dispatchEvent(new Event(type));
      await vi.advanceTimersByTimeAsync(0);
    };
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    vi.setSystemTime(START + 15 * MINUTE - 1);
    await tell();
    expect(worker.requests).toHaveLength(0);
    vi.setSystemTime(START + 15 * MINUTE);
    await tell();
    await tell();
    expect(worker.requests).toHaveLength(1);
    client.dispose();
    await tell();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('REQ-029: goes on when the clock was set back', async () => {
    const { worker } = await running();
    vi.setSystemTime(START - 180 * MINUTE);
    setHidden(true);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(15 * MINUTE - 1);
    expect(worker.requests).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(worker.requests).toHaveLength(1);
  });

  it('REQ-029: allows a manual refresh after the clock was set back', async () => {
    const { worker, client } = await running();
    const first = client.refresh();
    worker.finishAll();
    await first;
    vi.setSystemTime(START - 180 * MINUTE);
    const second = client.refresh();
    worker.finishAll();
    expect(await second).toBe(true);
  });

  it('allows a manual refresh once per minute', async () => {
    const { worker, client } = await running();
    const first = client.refresh();
    expect(await client.refresh()).toBe(false);
    worker.finishAll();
    expect(await first).toBe(true);
    await vi.advanceTimersByTimeAsync(MINUTE);
    const second = client.refresh();
    worker.finishAll();
    expect(await second).toBe(true);
  });

  it('shares one run between wishes at the same time', async () => {
    const { worker, client } = await running();
    const wish = client.refresh();
    window.dispatchEvent(new Event('online'));
    expect(worker.requests).toHaveLength(1);
    worker.finishAll();
    await wish;
  });

  it('asks once more after a run during which the connection came back', async () => {
    const { worker, client } = await running();
    const wish = client.refresh();
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('online'));
    expect(worker.requests).toHaveLength(1);
    worker.finishAll();
    await wish;
    expect(worker.requests.map(({ type }) => type)).toEqual(['load']);
    worker.finishAll();
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.requests).toEqual([]);
  });

  it('follows the connection', async () => {
    const { worker, last } = await running();
    window.dispatchEvent(new Event('offline'));
    expect(last().online).toBe(false);
    window.dispatchEvent(new Event('online'));
    expect(last().online).toBe(true);
    expect(worker.requests).toHaveLength(1);
  });

  it('joins many weather wishes into one request', async () => {
    const { worker, client } = await running();
    client.requestWeather([]);
    client.requestWeather([place('a')]);
    client.requestWeather([place('b')]);
    await vi.advanceTimersByTimeAsync(100);
    expect(worker.requests).toMatchObject([
      { type: 'weather', places: [{ id: 'a' }, { id: 'b' }] },
    ]);
  });

  it('clears the cache and loads again', async () => {
    const { worker, client } = await running();
    const cleared = client.clearCache();
    expect(worker.requests.map(({ type }) => type)).toEqual(['clear']);
    worker.finishAll();
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.requests.map(({ type }) => type)).toEqual(['load']);
    worker.finishAll();
    await cleared;
  });

  it('asks every source again when a run was active during the clear', async () => {
    const { worker, client } = await running();
    const wish = client.refresh();
    const [active] = worker.requests.splice(0);
    const cleared = client.clearCache();
    worker.finishAll();
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.requests).toEqual([]);
    worker.answer({ id: active?.id ?? 0, type: 'done', ms: 1 });
    await wish;
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.requests.map(({ type }) => type)).toEqual(['load']);
    worker.finishAll();
    await cleared;
  });

  it('ends a clear when the page closes', async () => {
    const { client } = await running();
    const cleared = client.clearCache();
    client.dispose();
    await expect(cleared).resolves.toBeUndefined();
  });
});

describe('life of the client', () => {
  it('does nothing before the start', async () => {
    const { worker, client } = setup();
    client.requestWeather([place('a')]);
    await client.clearCache();
    expect(await client.refresh()).toBe(false);
    expect(worker.requests).toEqual([]);
    client.start([]);
    client.start([place('b')]);
    worker.answer({ id: 0, type: 'ready' });
    // The wish from before the start is not lost, the second start counts for nothing.
    expect(worker.requests).toMatchObject([{ type: 'load' }, { places: [{ id: 'a' }] }]);
  });

  it('stops everything on dispose', async () => {
    const { worker, client, snapshots } = setup();
    client.start([]);
    worker.answer({ id: 0, type: 'ready' });
    const wish = client.refresh();
    const count = snapshots.length;
    client.dispose();
    client.dispose();
    await wish;
    expect(worker.requests.at(-1)).toMatchObject({ type: 'cancel', target: 1 });
    expect(worker.terminated).toBe(true);
    worker.answer({ id: 1, type: 'done', ms: 1 });
    client.start([]);
    client.requestWeather([place('a')]);
    await client.clearCache();
    expect(await client.refresh()).toBe(false);
    await vi.advanceTimersByTimeAsync(60 * MINUTE);
    expect(snapshots).toHaveLength(count);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops the subscription', () => {
    const { client } = setup();
    const listener = vi.fn();
    const stop = client.subscribe(listener);
    expect(listener).toHaveBeenCalledOnce();
    stop();
    client.start([]);
    expect(listener).toHaveBeenCalledOnce();
  });

  it('says offline when the requests fail without a connection', async () => {
    vi.stubGlobal('Worker', undefined);
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const client = createDataClient();
    clients.push(client);
    const seen: Snapshot[] = [];
    client.subscribe((snapshot) => seen.push(snapshot));
    client.start([]);
    await vi.advanceTimersByTimeAsync(100);
    const last = seen.at(-1);
    expect(last).toMatchObject({ online: false, loading: false, stations: [] });
    expect(last?.sources.find(({ id }) => id === 'siag')).toMatchObject({
      status: 'error',
      error: 'offline',
    });
  });

  it('can be disposed on the main thread while a request runs', async () => {
    vi.stubGlobal('Worker', undefined);
    const client = createDataClient();
    client.start([]);
    client.dispose();
    await vi.advanceTimersByTimeAsync(100);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('messages', () => {
  const cache = {
    read: () => Promise.resolve(null),
    write: () => Promise.resolve(),
    clear: () => Promise.resolve(),
  };
  const deps = { now: Date.now, random: () => 0.5, online: () => true, cache };

  it('gives every event the id of its request', async () => {
    const answers: Answer[] = [];
    const handle = createHost({ ...deps, fetch: (url) => fetchMock(url) }, (answer) =>
      answers.push(answer),
    );
    await Promise.all([
      handle({ id: 7, type: 'load' }),
      handle({ id: 8, type: 'weather', places: [place('a')] }),
    ]);
    const idsOf = (weather: boolean) =>
      new Set(
        answers.flatMap((answer) =>
          answer.type === 'progress' && (answer.event.state.id === 'open-meteo') === weather
            ? [answer.id]
            : [],
        ),
      );
    expect(idsOf(false)).toEqual(new Set([7]));
    expect(idsOf(true)).toEqual(new Set([8]));
    expect(
      answers
        .filter(({ type }) => type === 'done')
        .map(({ id }) => id)
        .sort(),
    ).toEqual([7, 8]);
    await handle({ id: 9, type: 'clear' });
    expect(answers.at(-1)).toMatchObject({ id: 9, type: 'done' });
  });

  it('cancels a running request and ignores an unknown one', async () => {
    const answers: Answer[] = [];
    const handle = createHost(
      {
        ...deps,
        fetch: (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              reject(new Error('stop'));
            });
          }),
      },
      (answer) => answers.push(answer),
    );
    const run = handle({ id: 1, type: 'load' });
    await vi.advanceTimersByTimeAsync(0);
    await handle({ id: 2, type: 'cancel', target: 99 });
    await handle({ id: 3, type: 'cancel', target: 1 });
    await run;
    expect(answers.at(-1)).toMatchObject({ id: 1, type: 'done' });
  });

  it('reports an unexpected error', async () => {
    const answers: Answer[] = [];
    const broken = { ...cache, read: () => Promise.reject(new Error('broken')) };
    const handle = createHost({ ...deps, cache: broken, fetch: fetchMock }, (answer) =>
      answers.push(answer),
    );
    await handle({ id: 1, type: 'load' });
    expect(answers).toEqual([{ id: 1, type: 'error', message: 'Error: broken' }]);
  });

  it('starts the worker file, which reports "ready" and answers', async () => {
    const post = vi.spyOn(window, 'postMessage').mockImplementation(() => undefined);
    await import('../../../src/data/worker');
    expect(post).toHaveBeenCalledWith({ id: 0, type: 'ready' });
    window.dispatchEvent(
      new MessageEvent('message', { data: { id: 5, type: 'weather', places: [] } }),
    );
    await vi.advanceTimersByTimeAsync(10);
    expect(post).toHaveBeenLastCalledWith({
      id: 5,
      type: 'done',
      ms: expect.any(Number) as number,
    });
  });
});
