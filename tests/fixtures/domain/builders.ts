// SPDX-License-Identifier: GPL-3.0-or-later
import type {
  Destination,
  Observation,
  Snapshot,
  Station,
  Tariff,
  Weather,
} from '../../../src/contract/types';

/** Christmas Day, 08:00 in Munich. */
export const NOW = new Date('2026-12-25T08:00:00+01:00');

export function hoursAgo(hours: number): string {
  return new Date(NOW.getTime() - hours * 3_600_000).toISOString();
}

export function observation<T>(
  value: T | null,
  more: Partial<Observation<T>> = {},
): Observation<T> {
  return {
    value,
    sourceUrl: 'https://example.org/',
    observedAt: hoursAgo(1),
    fetchedAt: hoursAgo(1),
    validUntil: null,
    evidence: 'trail-report',
    ...more,
  };
}

/** A place that passes the strict default filter. */
export function destination(more: Partial<Destination> = {}): Destination {
  return {
    id: 'test-hill',
    name: 'Testberg',
    region: 'Test',
    country: 'DE',
    website: 'https://example.org/',
    location: { lat: 47.6, lon: 11.6, elevationM: 1000 },
    parking: null,
    kind: 'trail',
    lengthM: null,
    ascentMinutes: null,
    elevationGainM: null,
    access: 'walk',
    difficulty: 'easy',
    minAge: null,
    ownSledAllowed: observation(true),
    familySuitable: observation(true),
    snow: observation({ depthCm: 30, location: 'Start' }),
    status: observation('open'),
    tariffs: observation([]),
    webcamUrl: null,
    openingHours: null,
    hints: null,
    category: 'official',
    smallChildrenUrl: null,
    recommendations: [],
    origin: 'curated',
    ...more,
  };
}

export function station(more: Partial<Station> = {}): Station {
  return {
    id: 'test:1',
    providerId: 'test',
    name: 'Teststation',
    operator: 'Test',
    location: { lat: 47.6, lon: 11.62, elevationM: 1050 },
    depthCm: 25,
    change24hCm: null,
    change48hCm: null,
    change72hCm: null,
    temperatureC: null,
    windKmh: null,
    observedAt: hoursAgo(1),
    fetchedAt: hoursAgo(0),
    kind: 'measured',
    sourceUrl: 'https://example.org/station',
    ...more,
  };
}

export function weather(depthCm: number | null, more: Partial<Weather> = {}): Weather {
  return {
    issuedAt: hoursAgo(2),
    fetchedAt: hoursAgo(0),
    sourceUrl: 'https://example.org/weather',
    current: {
      time: hoursAgo(0),
      temperatureC: null,
      feelsLikeC: null,
      windKmh: null,
      gustKmh: null,
      weatherCode: null,
      snowDepthCm: depthCm,
      snowfallCm: null,
    },
    snowingNow: null,
    freshSnow24hCm: null,
    freshSnow48hCm: null,
    freshSnow72hCm: null,
    hourly: [],
    daily: [],
    ...more,
  };
}

export function snapshot(more: Partial<Snapshot> = {}): Snapshot {
  return {
    stations: [],
    liveDestinations: [],
    weather: {},
    sources: [],
    worker: { mode: 'worker', messages: 0, lastRunMs: null },
    loading: false,
    online: true,
    lastSuccessAt: null,
    ...more,
  };
}

export function tariff(
  product: Tariff['product'],
  euro: number,
  more: Partial<Tariff> = {},
): Tariff {
  return {
    product,
    amountCents: Math.round(euro * 100),
    currency: 'EUR',
    unit: product === 'parking' || product === 'toll' ? 'vehicle' : 'person',
    required: true,
    ...more,
  };
}
