// SPDX-License-Identifier: GPL-3.0-or-later
// Downloads what somebody asks for on the map or in the details. The page does this itself, not a
// worker, so its security policy covers it (config/csp.ts).
import { readLimited } from '../contract/download';

/** The same limits as for the other data sources. */
const TIMEOUT_MS = 15_000;
const MAX_ANSWER_BYTES = 8_000_000;
export const KEEP_MS = 60 * 60_000;
/** So long the page asks this service for nothing after "limit reached". */
const PAUSE_MS = 60_000;

export type LoadError = 'limit' | 'offline' | 'failed';
export type Outcome<T> =
  | { ok: true; data: T; /** Milliseconds since 1970. */ fetchedAt: number }
  | { ok: false; error: LoadError };

/** A second place for an answer, which outlives the page. */
export interface AnswerStore<T> {
  get(now: number): Outcome<T> | null;
  put(fetchedAt: number, answer: unknown): void;
}

export interface Answers<T> {
  /** The answer with this key, for one hour. "read" throws when the answer is not usable. */
  ask(
    key: string,
    url: string,
    read: (answer: unknown) => T,
    store?: AnswerStore<T>,
  ): Promise<Outcome<T>>;
  forget(): void;
  dispose(): void;
}

/** Each service needs its own: the pause after "limit reached" counts for all its answers. */
export function createAnswers<T>(): Answers<T> {
  /** Answers and running requests. A failure does not stay here. */
  const kept = new Map<string, { at: number; result: Promise<Outcome<T>> }>();
  const end = new AbortController();
  let pausedUntil = 0;

  async function load(
    key: string,
    url: string,
    read: (answer: unknown) => T,
    store?: AnswerStore<T>,
  ): Promise<Outcome<T>> {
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
      const data = read(answer);
      const fetchedAt = Date.now();
      // Somebody may have cleared the storage while this was on its way.
      if (kept.has(key)) store?.put(fetchedAt, answer);
      return { ok: true, data, fetchedAt };
    } catch {
      return { ok: false, error: navigator.onLine ? 'failed' : 'offline' };
    } finally {
      clearTimeout(timer);
      end.signal.removeEventListener('abort', abort);
    }
  }

  return {
    async ask(key, url, read, store) {
      const now = Date.now();
      for (const [old, { at }] of kept) if (now - at > KEEP_MS) kept.delete(old);
      const known = kept.get(key);
      if (known) return known.result;
      const stored = store?.get(now);
      if (stored?.ok) {
        kept.set(key, { at: stored.fetchedAt, result: Promise.resolve(stored) });
        return stored;
      }
      if (now < pausedUntil) return { ok: false, error: 'limit' };
      const entry = { at: now, result: load(key, url, read, store) };
      kept.set(key, entry);
      const result = await entry.result;
      // After "forget" a newer request may stand there.
      if (!result.ok && kept.get(key) === entry) kept.delete(key);
      return result;
    },
    forget: () => kept.clear(),
    dispose: () => end.abort(),
  };
}
