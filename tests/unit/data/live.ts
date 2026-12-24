// SPDX-License-Identifier: GPL-3.0-or-later
import type { SourceState, Station, Weather, Destination } from '../../../src/contract/types';
import { createEngine } from '../../../src/data/engine';

export interface LiveResult {
  sources: SourceState[];
  stations: Station[];
  destinations: Destination[];
  weather: Record<string, Weather>;
}

export async function loadLive(): Promise<LiveResult> {
  const sources = new Map<string, SourceState>();
  const result: LiveResult = { sources: [], stations: [], destinations: [], weather: {} };
  const engine = createEngine(
    {
      fetch: (url, init) => fetch(url, init),
      random: Math.random,
      now: Date.now,
      online: () => true,
      cache: {
        read: () => Promise.resolve(null),
        write: () => Promise.resolve(),
        clear: () => Promise.resolve(),
      },
    },
    (event) => {
      if (event.kind === 'source') sources.set(event.state.id, event.state);
      else if (event.kind === 'stations') result.stations = event.stations;
      else if (event.kind === 'destinations') result.destinations = event.destinations;
      else result.weather = event.weather;
    },
  );
  const { signal } = new AbortController();
  const places = [
    { id: 'firstalm', location: { lat: 47.6488, lon: 11.8936, elevationM: 1100 } },
    { id: 'kuehtai', location: { lat: 47.2111, lon: 10.9881, elevationM: 2020 } },
    { id: 'no-elevation', location: { lat: 47.5, lon: 11.5, elevationM: null } },
  ];
  await Promise.all([engine.load(signal), engine.weather(places, signal)]);
  result.sources = [...sources.values()];
  return result;
}
