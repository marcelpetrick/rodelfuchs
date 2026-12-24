// SPDX-License-Identifier: GPL-3.0-or-later
// Last good records per source in IndexedDB. The page works without it:
// every failure of the storage means "nothing cached", never an error.
import type { Destination, Station, Weather } from '../contract/types';
import { LIMITS } from './config';

const DB_NAME = 'rodelfuchs-data';
const STORE = 'sources';
/** Raise this number when the shape of the records changes. Old records are dropped. */
export const SCHEMA_VERSION = 1;

export interface CachedWeather {
  /** Position the forecast belongs to. */
  place: string;
  weather: Weather;
}

export interface CacheRecord {
  lastSuccessAt: string;
  stations?: Station[];
  destinations?: Destination[];
  weather?: Record<string, CachedWeather>;
}

export interface Cache {
  read(sourceId: string): Promise<CacheRecord | null>;
  write(sourceId: string, record: CacheRecord): Promise<void>;
  clear(): Promise<void>;
}

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, SCHEMA_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      // Migration: the records are only a copy, so a new shape starts empty.
      for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name);
      db.createObjectStore(STORE);
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab with a newer version may upgrade.
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => {
      reject(new Error('storage denied'));
    };
    request.onblocked = () => {
      reject(new Error('storage blocked'));
    };
  });
}

function isRecord(value: unknown): value is CacheRecord {
  return typeof value === 'object' && value !== null && 'lastSuccessAt' in value;
}

export function createCache(factory: () => IDBFactory | undefined): Cache {
  async function attempt<T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T | null> {
    let db: IDBDatabase | null = null;
    try {
      // Reading the property itself can throw when the browser denies storage.
      const idb = factory();
      if (!idb) return null;
      db = await open(idb);
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      // Wait for the end of the transaction: a full disk fails only there.
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => {
          resolve();
        };
        transaction.onabort = () => {
          reject(new Error('storage full'));
        };
      });
      return request.result;
    } catch {
      return null;
    } finally {
      db?.close();
    }
  }

  /** A storage that never answers must not hold up the live data. */
  async function run<T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        resolve(null);
      }, LIMITS.storageMs);
    });
    const result = await Promise.race([attempt(mode, action), limit]);
    clearTimeout(timer);
    return result;
  }

  return {
    async read(sourceId) {
      const value = await run<unknown>('readonly', (store) => store.get(sourceId));
      return isRecord(value) ? value : null;
    },
    async write(sourceId, record) {
      await run('readwrite', (store) => store.put(record, sourceId));
    },
    async clear() {
      await run('readwrite', (store) => store.clear());
    },
  };
}
