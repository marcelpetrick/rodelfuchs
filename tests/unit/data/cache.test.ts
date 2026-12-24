// SPDX-License-Identifier: GPL-3.0-or-later
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { createCache, SCHEMA_VERSION } from '../../../src/data/cache';

const DB = 'rodelfuchs-data';
const record = { lastSuccessAt: '2026-12-24T22:00:00.000Z', stations: [] };

function openDatabase(
  factory: IDBFactory,
  version: number,
  upgrade?: (db: IDBDatabase) => void,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB, version);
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

  it('starts empty after a change of the schema', async () => {
    vi.resetModules();
    const factory = new IDBFactory();
    await createCache(() => factory).write('siag', record);
    const db = await openDatabase(factory, SCHEMA_VERSION + 1, (old) => {
      expect(Array.from(old.objectStoreNames)).toEqual(['sources']);
    });
    db.close();
  });

  /** A storage that answers every open request with one event. */
  function fakeFactory(event: 'onblocked' | 'onupgradeneeded', result?: object): IDBFactory {
    const request: Record<string, unknown> = { result };
    queueMicrotask(() => {
      (request[event] as () => void)();
      if (event === 'onupgradeneeded') (request['onsuccess'] as () => void)();
    });
    return { open: () => request } as unknown as IDBFactory;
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

  it('drops old stores and survives a full disk', async () => {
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
      objectStoreNames: ['old'],
      deleteObjectStore: (name: string) => calls.push(`delete ${name}`),
      createObjectStore: (name: string) => calls.push(`create ${name}`),
      transaction: () => transaction,
      close: () => calls.push('close'),
    };
    const cache = createCache(() => fakeFactory('onupgradeneeded', db));
    await expect(cache.write('siag', record)).resolves.toBeUndefined();
    expect(calls).toEqual(['delete old', 'create sources', 'close']);
    (db['onversionchange'] as () => void)();
    expect(calls.at(-1)).toBe('close');
  });
});
