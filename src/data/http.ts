// SPDX-License-Identifier: GPL-3.0-or-later
import { readLimited, TooLargeError } from '../contract/download';
import { LIMITS } from './config';
import { CancelledError, SourceError } from './errors';

export type FetchFn = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

export interface HttpDeps {
  fetch: FetchFn;
  random: () => number;
  online: () => boolean;
}

export type GetJson = (url: string) => Promise<unknown>;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish);
  });
}

/** One try. The timeout covers the headers and the body. */
async function once(url: string, deps: HttpDeps, signal: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, LIMITS.timeoutMs);
  const cancel = () => {
    controller.abort();
  };
  signal.addEventListener('abort', cancel);
  try {
    const response = await deps.fetch(url, { signal: controller.signal });
    // More requests make it worse, so there is no quick retry.
    if (response.status === 429) throw new SourceError('limit');
    if (!response.ok) throw new SourceError('http', response.status >= 500);
    const body = await readLimited(response, LIMITS.maxAnswerBytes);
    try {
      return JSON.parse(new TextDecoder().decode(body)) as unknown;
    } catch {
      throw new SourceError('malformed');
    }
  } catch (error) {
    if (signal.aborted) throw new CancelledError();
    if (timedOut) throw new SourceError('timeout', true);
    if (error instanceof SourceError) throw error;
    if (error instanceof TooLargeError) throw new SourceError('malformed');
    // The browser can be wrong about "offline", so the request is always tried.
    if (!deps.online()) throw new SourceError('offline');
    // A refused cross-origin answer looks the same as a broken connection.
    throw new SourceError('network', true);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

/** Loads JSON with a plain GET: no own headers, so no preflight is needed. */
export async function getJson(url: string, deps: HttpDeps, signal: AbortSignal): Promise<unknown> {
  for (let attempt = 0; ; attempt += 1) {
    if (signal.aborted) throw new CancelledError();
    try {
      return await once(url, deps, signal);
    } catch (error) {
      if (!(error instanceof SourceError) || !error.retry || attempt >= LIMITS.retries) throw error;
    }
    await sleep(LIMITS.backoffMs * 2 ** attempt * (0.5 + deps.random()), signal);
  }
}

/** Runs at most "max" tasks at the same time. */
export function createLimiter(max: number): <T>(task: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (task) => {
    if (running >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    else running += 1;
    try {
      return await task();
    } finally {
      // A waiting task takes over the free place directly.
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
