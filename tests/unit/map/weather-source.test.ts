// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_HOSTS } from '../../../config/csp';
import { GRID } from '../../../src/domain/weather-map';
import { createWeatherSource, type WeatherSource } from '../../../src/map/weather-source';

const COUNT = GRID.columns * GRID.rows;
const point = {
  elevation: 900,
  hourly_units: { precipitation: 'mm', snowfall_height: 'm' },
  hourly: { time: [1_798_279_200], precipitation: [1], snowfall_height: [900] },
};
const HERE = { lat: 47.612345, lon: 11.7, elevationM: null };
const fetchMock = vi.fn<(url: string, init: { signal: AbortSignal }) => Promise<unknown>>();
const answer = (value: unknown, status = 200): unknown => ({
  ok: status < 400,
  status,
  arrayBuffer: () => Promise.resolve(new TextEncoder().encode(JSON.stringify(value)).buffer),
});
const params = (call = 0): URLSearchParams =>
  new URL(fetchMock.mock.calls[call]?.[0] ?? '').searchParams;
let source: WeatherSource;

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers({ now: new Date('2026-12-26T10:29:00Z') });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  source = createWeatherSource();
});
afterEach(() => {
  source.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('download of the forecast', () => {
  it('asks nothing by itself', () => {
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads the grid with one request, and again after an hour', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(Array(COUNT).fill(point))));
    const [first, second] = await Promise.all([source.grid(), source.grid()]);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(second).toBe(first);
    expect(first).toMatchObject({ ok: true, fetchedAt: Date.parse('2026-12-26T10:29:00Z') });
    expect(first.ok && first.data).toHaveLength(COUNT);
    expect(DATA_HOSTS).toContain(new URL(fetchMock.mock.calls[0]?.[0] ?? '').origin);
    expect(params().get('latitude')?.split(',')).toHaveLength(COUNT);
    expect(params().get('longitude')?.split(',')).toHaveLength(COUNT);
    expect(params().get('hourly')).toBe(
      'precipitation,snowfall,temperature_2m,snowfall_height,wind_gusts_10m',
    );
    expect(params().get('forecast_hours')).toBe('48');
    vi.advanceTimersByTime(59 * 60_000);
    await source.grid();
    expect(fetchMock).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(2 * 60_000);
    await source.grid();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps the grid for the hour when the page is loaded again', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(Array(COUNT).fill(point))));
    const first = await source.grid();
    vi.advanceTimersByTime(30 * 60_000);
    expect(await createWeatherSource().grid()).toEqual(first);
    expect(fetchMock).toHaveBeenCalledOnce();
    // The hour counts from the download on, not from the reload.
    vi.advanceTimersByTime(31 * 60_000);
    await createWeatherSource().grid();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refuses an answer that is far too large', async () => {
    const padding = ' '.repeat(8_000_000);
    fetchMock.mockResolvedValue(new Response(JSON.stringify(point) + padding));
    expect(await source.point(HERE)).toEqual({ ok: false, error: 'failed' });
  });

  it('keeps no single points: they tell where somebody has looked', async () => {
    fetchMock.mockResolvedValue(answer(point));
    await source.point(HERE);
    expect(sessionStorage).toHaveLength(0);
  });

  it.each([
    'x',
    'null',
    '{}',
    '{"at":1798280940000}',
    '{"at":1798280940000,"url":"URL","answer":[1]}',
    '{"at":9998280940000,"url":"URL","answer":"GOOD"}',
    '{"at":1798280940000,"url":"another one","answer":"GOOD"}',
  ])('does not trust what the storage has: %s', async (text) => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(Array(COUNT).fill(point))));
    await source.grid();
    const url = fetchMock.mock.calls[0]?.[0] ?? '';
    const [name = ''] = Object.keys(sessionStorage);
    const good = JSON.stringify(Array(COUNT).fill(point));
    sessionStorage.setItem(name, text.replace('URL', url).replace('"GOOD"', good));
    expect(await createWeatherSource().grid()).toMatchObject({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forgets everything on request, also an answer that is still on its way', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(Array(COUNT).fill(point))));
    await source.grid();
    expect(sessionStorage).toHaveLength(1);
    source.forget();
    expect(sessionStorage).toHaveLength(0);
    const running = source.grid();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    source.forget();
    expect(await running).toMatchObject({ ok: true });
    expect(sessionStorage).toHaveLength(0);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('forbidden');
    });
    expect(() => source.forget()).not.toThrow();
  });

  it('keeps a newer request when an older one fails after "forget"', async () => {
    const fail: (() => void)[] = [];
    fetchMock.mockImplementationOnce(
      () => new Promise((_resolve, reject) => fail.push(() => reject(new Error('late')))),
    );
    fetchMock.mockImplementation(() => Promise.resolve(answer(point)));
    const old = source.point(HERE);
    source.forget();
    const newer = source.point(HERE);
    fail[0]?.();
    expect(await old).toMatchObject({ ok: false });
    expect(await newer).toMatchObject({ ok: true });
    await source.point(HERE);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('works when the storage is full or forbidden', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(Array(COUNT).fill(point))));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('forbidden');
    });
    expect(await source.grid()).toMatchObject({ ok: true });
  });

  it('asks for exactly one point, with its height when it is known', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(point)));
    const result = await source.point(HERE);
    expect(result).toMatchObject({ ok: true, data: { elevationM: 900 } });
    expect(params().get('latitude')).toBe('47.6123');
    expect(params().has('elevation')).toBe(false);
    // The whole day counts, also its hours that are over.
    expect(params().get('forecast_days')).toBe('3');
    await source.point(HERE);
    expect(fetchMock).toHaveBeenCalledOnce();
    await source.point({ ...HERE, elevationM: 1600 });
    expect(params(1).get('elevation')).toBe('1600');
  });

  it('stops for a minute at the limit of the service, for every kind of request', async () => {
    fetchMock.mockResolvedValue(answer({ error: true }, 429));
    expect(await source.grid()).toEqual({ ok: false, error: 'limit' });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(await source.point(HERE)).toEqual({ ok: false, error: 'limit' });
    expect(await source.grid()).toEqual({ ok: false, error: 'limit' });
    expect(fetchMock).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(61_000);
    fetchMock.mockResolvedValue(answer(point));
    expect(await source.point(HERE)).toMatchObject({ ok: true });
  });

  it.each([
    ['another error of the server', () => Promise.resolve(answer({}, 500))],
    ['a broken answer', () => Promise.resolve(answer({}))],
    ['a refused connection', () => Promise.reject(new TypeError('x'))],
  ])('says that %s is a failure, and the next try works', async (_name, fail) => {
    fetchMock.mockImplementationOnce(fail);
    expect(await source.point(HERE)).toEqual({ ok: false, error: 'failed' });
    fetchMock.mockResolvedValue(answer(point));
    expect(await source.point(HERE)).toMatchObject({ ok: true });
  });

  it('names a missing network', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fetchMock.mockRejectedValue(new TypeError('x'));
    expect(await source.point(HERE)).toEqual({ ok: false, error: 'offline' });
  });

  it('gives up after 15 seconds and at the end of the page', async () => {
    fetchMock.mockImplementation(
      (_url, { signal }) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    const slow = source.point(HERE);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await slow).toEqual({ ok: false, error: 'failed' });
    const last = source.grid();
    source.dispose();
    expect(await last).toEqual({ ok: false, error: 'failed' });
  });
});
