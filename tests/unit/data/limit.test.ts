// SPDX-License-Identifier: GPL-3.0-or-later
// The weather service allows 600 calls a minute for one address. Then it answers with 429.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataClient, Snapshot } from '../../../src/contract/types';
import { LIMITS } from '../../../src/data/config';
import { createDataClient } from '../../../src/data/index';
import { weatherUrl } from '../../../src/data/providers/openmeteo';
import { createTranslator, loadLanguage } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { renderSources } from '../../../src/ui/info';
import openMeteo from '../../fixtures/data/open-meteo.json';

const START = Date.parse('2026-12-24T22:00:00Z');
const MINUTE = 60_000;
/** With random() = 0.5. */
const PAUSE = LIMITS.limitPauseMs + LIMITS.limitSpreadMs / 2;

const place = (index: number) => ({
  id: `p${String(index)}`,
  location: { lat: 47 + index / 100, lon: 11.9, elevationM: 1100 },
});
/** One full group and a second group with one place. */
const PLACES = Array.from({ length: LIMITS.weatherBatch + 1 }, (_, index) => place(index));
const LAST = PLACES.length - 1;

/** The latitudes of each request to the weather service. */
let asked: string[][] = [];
let refuse: (latitudes: string[]) => number | null = () => null;
let hidden = false;
let client: DataClient;
let snapshot: Snapshot;

const second = (latitudes: string[]): boolean => latitudes.length === 1;
const weatherState = () => snapshot.sources.find(({ id }) => id === 'open-meteo');

function answer(url: string): Promise<Response> {
  if (!url.includes('open-meteo')) return Promise.resolve(new Response('', { status: 404 }));
  const latitudes = (new URL(url).searchParams.get('latitude') ?? '').split(',');
  asked.push(latitudes);
  const status = refuse(latitudes);
  if (status !== null) return Promise.resolve(new Response('', { status }));
  const one = openMeteo[0];
  return Promise.resolve(Response.json(latitudes.length === 1 ? one : latitudes.map(() => one)));
}

function setHidden(value: boolean): void {
  hidden = value;
  document.dispatchEvent(new Event('visibilitychange'));
}

async function start(): Promise<void> {
  client.start(PLACES);
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.stubGlobal('Worker', undefined);
  vi.stubGlobal('fetch', vi.fn(answer));
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  asked = [];
  hidden = false;
  refuse = (latitudes) => (second(latitudes) ? 429 : null);
  client = createDataClient();
  client.subscribe((next) => (snapshot = next));
});
afterEach(() => {
  client.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the limit of the weather service', () => {
  it('has its own reason and leaves the places that did load', async () => {
    await start();
    expect(asked).toHaveLength(2);
    expect(weatherState()).toMatchObject({ status: 'stale', error: 'limit' });
    expect(Object.keys(snapshot.weather)).toHaveLength(LIMITS.weatherBatch);
  });

  it('counts before another failure of the same run', async () => {
    refuse = (latitudes) => (second(latitudes) ? 429 : 404);
    await start();
    expect(weatherState()).toMatchObject({ status: 'error', error: 'limit' });
  });

  it('asks again once, only for the missing places', async () => {
    await start();
    refuse = () => null;
    await vi.advanceTimersByTimeAsync(PAUSE - 1);
    expect(asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked.slice(2)).toEqual([[String(47 + LAST / 100)]]);
    expect(weatherState()).toMatchObject({ status: 'ok', error: null });
    expect(Object.keys(snapshot.weather)).toHaveLength(PLACES.length);
    // Each forecast keeps the time of its own download.
    expect(snapshot.weather['p0']?.fetchedAt).toBe(new Date(START).toISOString());
    expect(snapshot.weather[`p${String(LAST)}`]?.fetchedAt).toBe(
      new Date(START + PAUSE).toISOString(),
    );
  });

  it('does not try a second time before the usual refresh', async () => {
    await start();
    await vi.advanceTimersByTimeAsync(PAUSE);
    expect(asked).toHaveLength(3);
    // A wish of the visitor asks at once, but starts no new automatic try.
    client.requestWeather([place(0)]);
    await vi.advanceTimersByTimeAsync(100);
    expect(asked).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(LIMITS.refreshMs - PAUSE - 101);
    expect(asked).toHaveLength(4);
    expect(weatherState()).toMatchObject({ error: 'limit' });
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toHaveLength(5);
    // The refresh may try once more.
    await vi.advanceTimersByTimeAsync(PAUSE);
    expect(asked).toHaveLength(6);
  });

  it('drops the try when a refresh comes first', async () => {
    await start();
    // The place stays missing, and this failure plans no new try: an old one would show.
    refuse = (latitudes) => (second(latitudes) ? 404 : null);
    await vi.advanceTimersByTimeAsync(MINUTE / 2);
    await client.refresh();
    expect(asked).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    expect(asked).toHaveLength(3);
  });

  it('waits while the page is hidden and asks on return', async () => {
    await start();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(asked).toHaveLength(2);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toHaveLength(3);
  });

  it('leaves it to the refresh when that is due on return', async () => {
    await start();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(LIMITS.refreshMs);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toHaveLength(3);
  });

  it('does not ask again by itself after another failure', async () => {
    refuse = (latitudes) => (second(latitudes) ? 404 : null);
    await start();
    expect(weatherState()).toMatchObject({ error: 'http' });
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(asked).toHaveLength(2);
  });

  it('asks nothing after the page is closed', async () => {
    await start();
    client.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is not spent on the snow depth of each hour, which the page does not show', () => {
    const query = new URL(weatherUrl([place(0)])).searchParams;
    expect(query.get('current')).toContain('snow_depth');
    expect(query.get('hourly')).not.toContain('snow_depth');
    const values = ['current', 'hourly', 'daily'].flatMap((name) => query.get(name)?.split(','));
    expect(values).toHaveLength(17);
  });

  it('has its own words in every language', async () => {
    await start();
    await Promise.all(LANGS.map(loadLanguage));
    const texts = LANGS.map((lang) => {
      const list = document.createElement('div');
      for (const child of renderSources(createTranslator(lang), snapshot)) {
        if (child instanceof Node) list.append(child);
      }
      const item = list.querySelector('.source-item.state-stale .warning');
      return item?.textContent;
    });
    expect(texts).toEqual([
      'Quelle nimmt gerade keine weiteren Anfragen an, weil es zu viele waren',
      'the source takes no more requests right now, because there were too many',
      'la source n’accepte plus de demandes en ce moment, car il y en a eu trop',
      'la fuente no acepta más consultas ahora, porque ha habido demasiadas',
      'la fonte ora non accetta altre richieste, perché sono state troppe',
    ]);
  });
});
