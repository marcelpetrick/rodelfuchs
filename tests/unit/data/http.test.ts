// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from '../../../src/data/config';
import { CancelledError } from '../../../src/data/errors';
import { createLimiter, getJson, type FetchFn, type HttpDeps } from '../../../src/data/http';

const URL_ = 'https://example.org/data.json';

/** Never answers, but stops when the caller gives up. */
const hang: FetchFn = (_url, { signal }) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      reject(new DOMException('aborted', 'AbortError'));
    });
  });

function deps(fetch: FetchFn, online = () => true): HttpDeps {
  return { fetch, online, random: () => 0.5 };
}

function ask(fetch: FetchFn, signal = new AbortController().signal): Promise<unknown> {
  const result = getJson(URL_, deps(fetch), signal);
  // The tests look at the failure later; this keeps the runner quiet until then.
  result.catch(() => undefined);
  return result;
}

describe('getJson', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the data', async () => {
    const fetch = vi.fn<FetchFn>(() => Promise.resolve(new Response('{"a":"ü"}')));
    await expect(ask(fetch)).resolves.toEqual({ a: 'ü' });
    expect(fetch).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('tries again after a server error, with growing pauses', async () => {
    const fetch = vi
      .fn<FetchFn>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('1'));
    const result = ask(fetch);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe(1);
  });

  it('gives up after two more tries', async () => {
    const fetch = vi.fn<FetchFn>(() => Promise.reject(new TypeError('Failed to fetch')));
    const result = ask(fetch);
    await vi.runAllTimersAsync();
    await expect(result).rejects.toMatchObject({ code: 'network' });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it.each([
    [404, 'http'],
    [429, 'limit'],
  ])('does not repeat a request that the server refused (%i)', async (status, code) => {
    const fetch = vi.fn<FetchFn>(() => Promise.resolve(new Response('', { status })));
    await expect(ask(fetch)).rejects.toMatchObject({ code });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('does not repeat a broken answer', async () => {
    const fetch = vi.fn<FetchFn>(() => Promise.resolve(new Response('<html>')));
    await expect(ask(fetch)).rejects.toMatchObject({ code: 'malformed' });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('stops an answer that hangs in the middle', async () => {
    const fetch = vi.fn<FetchFn>((_url, { signal }) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([0x5b]));
          signal.addEventListener('abort', () => {
            controller.error(new DOMException('aborted', 'AbortError'));
          });
        },
      });
      return Promise.resolve(new Response(body));
    });
    const result = ask(fetch);
    await vi.runAllTimersAsync();
    await expect(result).rejects.toMatchObject({ code: 'timeout' });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('refuses an answer that is far too large, without a second try', async () => {
    const huge = `"${'x'.repeat(LIMITS.maxAnswerBytes)}"`;
    const fetch = vi.fn<FetchFn>(() => Promise.resolve(new Response(huge)));
    await expect(ask(fetch)).rejects.toMatchObject({ code: 'malformed' });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('stops waiting after the timeout', async () => {
    const fetch = vi.fn<FetchFn>(hang);
    const result = ask(fetch);
    await vi.runAllTimersAsync();
    await expect(result).rejects.toMatchObject({ code: 'timeout' });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('tries even when the browser says offline, but only once', async () => {
    const { signal } = new AbortController();
    const works = vi.fn<FetchFn>(() => Promise.resolve(new Response('1')));
    await expect(
      getJson(
        URL_,
        deps(works, () => false),
        signal,
      ),
    ).resolves.toBe(1);
    const fails = vi.fn<FetchFn>(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(
      getJson(
        URL_,
        deps(fails, () => false),
        signal,
      ),
    ).rejects.toMatchObject({
      code: 'offline',
    });
    expect(fails).toHaveBeenCalledOnce();
  });

  it('asks nothing when it is cancelled before the start', async () => {
    const fetch = vi.fn<FetchFn>();
    await expect(ask(fetch, AbortSignal.abort())).rejects.toBeInstanceOf(CancelledError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('stops at once when it is cancelled during a request', async () => {
    const controller = new AbortController();
    const result = ask(hang, controller.signal);
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await expect(result).rejects.toBeInstanceOf(CancelledError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops at once when it is cancelled during a pause', async () => {
    const controller = new AbortController();
    const fetch = vi.fn<FetchFn>(() => Promise.reject(new TypeError('Failed to fetch')));
    const result = ask(fetch, controller.signal);
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await expect(result).rejects.toBeInstanceOf(CancelledError);
    expect(fetch).toHaveBeenCalledOnce();
  });
});

describe('createLimiter', () => {
  it('runs at most the given number of tasks and survives failures', async () => {
    const limit = createLimiter(2);
    let running = 0;
    let highest = 0;
    const task = async (i: number) => {
      running += 1;
      highest = Math.max(highest, running);
      await Promise.resolve();
      running -= 1;
      if (i === 1) throw new Error('x');
      return i;
    };
    const results = await Promise.allSettled([0, 1, 2, 3, 4].map((i) => limit(() => task(i))));
    expect(highest).toBe(2);
    expect(results.map(({ status }) => status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
      'fulfilled',
      'fulfilled',
    ]);
    await expect(limit(() => Promise.resolve(9))).resolves.toBe(9);
  });
});
