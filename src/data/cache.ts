// SPDX-License-Identifier: GPL-3.0-or-later
// Last good records per source in IndexedDB. The page works without it:
// every failure of the storage means "nothing cached", never an error.
import type { Destination, Station, Weather } from '../contract/types';
import { LIMITS } from './config';

const STORE = 'sources';
/** Raise this number when the shape of the records changes. Old records are dropped. */
export const SCHEMA_VERSION = 2;
/** The old name had no number. A browser refuses a database that is newer than the page. */
const OLD_NAME = 'rodelfuchs-data';
/** One database per schema: after a step back to an older page, its cache still works. */
export const databaseName = (schema: number): string => `${OLD_NAME}-${schema}`;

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
    const request = factory.open(databaseName(SCHEMA_VERSION), SCHEMA_VERSION);
    request.onupgradeneeded = () => {
      // The records are only a copy, so a new shape starts empty.
      request.result.createObjectStore(STORE);
      factory.deleteDatabase(OLD_NAME);
      for (let old = 1; old < SCHEMA_VERSION; old += 1) factory.deleteDatabase(databaseName(old));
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

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
const isTime = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));

function isPlace(value: unknown): value is Fields {
  if (!isObject(value) || typeof value['id'] !== 'string' || typeof value['name'] !== 'string') {
    return false;
  }
  const place = value['location'];
  return isObject(place) && Number.isFinite(place['lat']) && Number.isFinite(place['lon']);
}

const isListOf = (value: unknown, check: (item: unknown) => boolean): boolean =>
  value === undefined || (Array.isArray(value) && value.every(check));

/** A place needs each part that the page reads without asking. */
const isDestination = (value: unknown): boolean =>
  isPlace(value) &&
  ['status', 'tariffs', 'snow', 'ownSledAllowed', 'familySuitable'].every((part) =>
    isObject(value[part]),
  ) &&
  Array.isArray(value['recommendations']);

function isForecast(value: unknown): boolean {
  if (!isObject(value) || !isObject(value['weather'])) return false;
  const { fetchedAt, current, hourly, daily } = value['weather'];
  return (
    isTime(fetchedAt) &&
    // It would never count as old, so the page would never ask for a new one.
    Date.parse(fetchedAt) <= Date.now() + LIMITS.maxClockSkewMs &&
    isObject(current) &&
    [hourly, daily].every((list) => Array.isArray(list) && list.every(isObject))
  );
}

/**
 * All pages under the same github.io address share this storage. A record that the page cannot
 * read must not stop it. Missing optional fields are fine: an older version did not have them.
 */
function isRecord(value: unknown): value is CacheRecord {
  if (!isObject(value) || !isTime(value['lastSuccessAt'])) return false;
  const { stations, destinations, weather } = value;
  return (
    isListOf(stations, isPlace) &&
    isListOf(destinations, isDestination) &&
    (weather === undefined || (isObject(weather) && Object.values(weather).every(isForecast)))
  );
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
