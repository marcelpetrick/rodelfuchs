// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DATA_HOSTS } from '../../../config/csp';
import { createHistorySource, type HistorySource } from '../../../src/map/snow-history-source';

const fetchMock = vi.fn<(url: string, init: { signal: AbortSignal }) => Promise<Response>>();
const body = (id = '11339'): string =>
  JSON.stringify({
    timestamps: ['2026-12-28T22:50+00:00', '2026-12-29T00:00+00:00'],
    features: [{ properties: { parameters: { SCHNEE: { data: [50, 48] } }, station: id } }],
  });
const asked = (call = 0): URL => new URL(fetchMock.mock.calls[call]?.[0] ?? '');
let source: HistorySource;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-29T11:20:00Z') });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => Promise.resolve(new Response(body())));
  source = createHistorySource();
});
afterEach(() => {
  source.dispose();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('asks for the depth of one station, from the whole first day on', async () => {
  expect(await source.load('11339', 7)).toEqual({
    ok: true,
    data: [
      { at: '2026-12-28T22:50:00.000Z', depthCm: 50 },
      { at: '2026-12-29T00:00:00.000Z', depthCm: 48 },
    ],
    fetchedAt: Date.parse('2026-12-29T11:20:00Z'),
  });
  expect(DATA_HOSTS).toContain(asked().origin);
  expect(Object.fromEntries(asked().searchParams)).toEqual({
    parameters: 'SCHNEE',
    station_ids: '11339',
    start: '2026-12-21',
    end: '2026-12-30',
    output_format: 'geojson',
  });
  await source.load('11339', 30);
  expect(asked(1).searchParams.get('start')).toBe('2026-11-28');
});

it('keeps each answer for one hour, until somebody clears it', async () => {
  await source.load('11339', 7);
  await source.load('11339', 7);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(61 * 60_000);
  await source.load('11339', 7);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  source.forget();
  await source.load('11339', 7);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it('refuses the answer for another station', async () => {
  expect(await source.load('11320', 7)).toEqual({ ok: false, error: 'failed' });
});

it('asks nothing for a minute after the limit', async () => {
  fetchMock.mockResolvedValueOnce(new Response('', { status: 429 }));
  expect(await source.load('11339', 7)).toEqual({ ok: false, error: 'limit' });
  expect(await source.load('11339', 30)).toEqual({ ok: false, error: 'limit' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(61_000);
  expect(await source.load('11339', 7)).toMatchObject({ ok: true });
});
