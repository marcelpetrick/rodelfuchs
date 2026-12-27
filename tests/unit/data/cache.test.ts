// SPDX-License-Identifier: GPL-3.0-or-later
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import {
  createCache,
  databaseName,
  SCHEMA_VERSION,
  type CacheRecord,
} from '../../../src/data/cache';

const DB = databaseName(SCHEMA_VERSION);
const spot = { lat: 47, lon: 11, elevationM: null };
const named = { id: 'a', name: 'A' };
const run = {
  ...named,
  location: spot,
  status: {},
  tariffs: {},
  snow: {},
  ownSledAllowed: {},
  familySuitable: {},
  recommendations: [],
};
const forecast = (change: object): object => ({
  place: 'x',
  weather: { fetchedAt: '2026-12-24T22:00:00Z', current: {}, hourly: [], daily: [], ...change },
});
const record = { lastSuccessAt: '2026-12-24T22:00:00.000Z', stations: [] };

function openDatabase(
  factory: IDBFactory,
  version: number,
  upgrade?: (db: IDBDatabase) => void,
  name = DB,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, version);
    request.onupgradeneeded = () => upgrade?.(request.result);
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(new Error('open failed'));
    };
  });
}

describe('cache', () => {
  it('stores, reads and clears records', async () => {
    const factory = new IDBFactory();
    const cache = createCache(() => factory);
    expect(await cache.read('siag')).toBeNull();
    await cache.write('siag', record);
    expect(await createCache(() => factory).read('siag')).toEqual(record);
    await cache.clear();
    expect(await cache.read('siag')).toBeNull();
  });

  it('ignores records with another shape', async () => {
    const factory = new IDBFactory();
    const cache = createCache(() => factory);
    await cache.write('siag', record);
    const db = await openDatabase(factory, SCHEMA_VERSION);
    await new Promise<void>((resolve) => {
      const transaction = db.transaction('sources', 'readwrite');
      transaction.objectStore('sources').put('old text', 'siag');
      transaction.oncomplete = () => {
        resolve();
      };
    });
    db.close();
    expect(await cache.read('siag')).toBeNull();
  });

  // Another page of the same address can write into this storage.
  it.each([
    ['a time that is no time', { lastSuccessAt: 'yesterday' }],
    ['stations that are no list', { stations: {} }],
    ['an empty station', { stations: [null] }],
    ['a station without a place', { stations: [{ id: 'a', name: 'A', location: null }] }],
    ['a place without a status', { destinations: [{ id: 'a', name: 'A', location: spot }] }],
    ['forecasts that are no object', { weather: 'rain' }],
    ['an empty forecast', { weather: { a: null } }],
    ['a forecast without data', { weather: { a: { place: 'x', weather: { fetchedAt: '' } } } }],
    ['a station without a name', { stations: [{ id: 'a', location: spot }] }],
    ['a station without coordinates', { stations: [{ ...named, location: {} }] }],
    ['a forecast without the hour of now', { weather: { a: forecast({ current: null }) } }],
    ['a forecast without hours', { weather: { a: forecast({ hourly: {} }) } }],
    ['a forecast without days', { weather: { a: forecast({ daily: undefined }) } }],
    ['a broken hour in a forecast', { weather: { a: forecast({ hourly: [null] }) } }],
    ['a broken day in a forecast', { weather: { a: forecast({ daily: [null] }) } }],
    [
      'a forecast from the future, which would never get old',
      { weather: { a: forecast({ fetchedAt: '2999-01-01T00:00:00Z' }) } },
    ],
    ['a place with a status and nothing else', { destinations: [{ ...run, tariffs: undefined }] }],
    ['a place without a list of tips', { destinations: [{ ...run, recommendations: null }] }],
  ])('ignores a record with %s', async (_name, change) => {
    const factory = new IDBFactory();
    const cache = createCache(() => factory);
    await cache.write('siag', { ...record, ...change } as unknown as CacheRecord);
    expect(await cache.read('siag')).toBeNull();
  });

  it('keeps complete records, also without the fields that came later', async () => {
    const factory = new IDBFactory();
    const kept = createCache(() => factory);
    const good = {
      ...record,
      stations: [{ ...named, location: spot }],
      destinations: [run],
      weather: { a: forecast({}) },
    } as unknown as CacheRecord;
    await kept.write('siag', good);
    expect(await kept.read('siag')).toEqual(good);
  });

  it('works without storage and with denied storage', async () => {
    const none = createCache(() => undefined);
    await none.write('siag', record);
    expect(await none.read('siag')).toBeNull();
    const denied = createCache(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    await expect(denied.write('siag', record)).resolves.toBeUndefined();
    await expect(denied.clear()).resolves.toBeUndefined();
    expect(await denied.read('siag')).toBeNull();
  });

  it('gives way to a newer version in another tab, and then stays quiet', async () => {
    const factory = new IDBFactory();
    const cache = createCache(() => factory);
    await cache.write('siag', record);
    const newer = await openDatabase(factory, SCHEMA_VERSION + 1);
    // The open of the old version fails now: no records, no error.
    expect(await cache.read('siag')).toBeNull();
    newer.close();
  });

  it('works beside the database of a newer page and removes the older ones', async () => {
    const factory = new IDBFactory();
    const names = ['rodelfuchs-data', databaseName(1), databaseName(SCHEMA_VERSION + 1)];
    for (const name of names) (await openDatabase(factory, 9, undefined, name)).close();
    const cache = createCache(() => factory);
    await cache.write('siag', record);
    expect(await cache.read('siag')).toEqual(record);
    expect((await factory.databases()).map(({ name }) => name).sort()).toEqual([
      databaseName(SCHEMA_VERSION),
      databaseName(SCHEMA_VERSION + 1),
    ]);
  });

  /** A storage that answers every open request with one event. */
  function fakeFactory(event: 'onblocked' | 'onupgradeneeded', result?: object): IDBFactory {
    const request: Record<string, unknown> = { result };
    queueMicrotask(() => {
      (request[event] as () => void)();
      if (event === 'onupgradeneeded') (request['onsuccess'] as () => void)();
    });
    return { open: () => request, deleteDatabase: () => request } as unknown as IDBFactory;
  }

  it('does not wait for a blocked storage', async () => {
    expect(await createCache(() => fakeFactory('onblocked')).read('siag')).toBeNull();
  });

  it('does not wait for a storage that never answers', async () => {
    vi.useFakeTimers();
    try {
      const silent = { open: () => ({}) } as unknown as IDBFactory;
      const result = createCache(() => silent).read('siag');
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await result).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('survives a full disk', async () => {
    const calls: string[] = [];
    const transaction: Record<string, unknown> = {
      objectStore: () => ({
        put: () => {
          queueMicrotask(() => {
            queueMicrotask(() => {
              (transaction['onabort'] as () => void)();
            });
          });
          return {};
        },
      }),
    };
    const db: Record<string, unknown> = {
      createObjectStore: (name: string) => calls.push(`create ${name}`),
      transaction: () => transaction,
      close: () => calls.push('close'),
    };
    const cache = createCache(() => fakeFactory('onupgradeneeded', db));
    await expect(cache.write('siag', record)).resolves.toBeUndefined();
    expect(calls).toEqual(['create sources', 'close']);
    (db['onversionchange'] as () => void)();
    expect(calls.at(-1)).toBe('close');
  });
});
