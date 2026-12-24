// SPDX-License-Identifier: GPL-3.0-or-later
// Invented data for development and tests. Nothing here is a real report. Never part of the build.
import type {
  DataClient,
  Destination,
  LatLon,
  Observation,
  Snapshot,
  SortKey,
  SourceState,
  Station,
  Trip,
  Weather,
} from '../../../src/contract/types';
import type { TripContext } from '../../../src/domain';

export const NOW = new Date('2026-12-25T06:30:00Z');
const FETCHED = '2026-12-25T06:20:00Z';

export function observation<T>(value: T | null, change: Partial<Observation<T>> = {}) {
  return {
    value,
    sourceUrl: 'https://example.org/source',
    observedAt: null,
    fetchedAt: '2026-12-24T12:00:00+01:00',
    validUntil: null,
    evidence: 'unknown',
    ...change,
  } satisfies Observation<T>;
}

export function destination(change: Partial<Destination> = {}): Destination {
  return {
    id: 'muster-alm',
    name: 'Muster-Alm',
    region: 'Tegernsee-Schliersee',
    country: 'DE',
    website: 'https://example.org/muster-alm',
    location: { lat: 47.67, lon: 11.88, elevationM: 1369 },
    parking: { lat: 47.672, lon: 11.886, name: 'Parkplatz Mustersattel' },
    kind: 'trail',
    lengthM: 2500,
    ascentMinutes: 45,
    elevationGainM: 240,
    access: 'walk',
    difficulty: 'easy',
    minAge: null,
    ownSledAllowed: observation(true),
    familySuitable: observation(true),
    snow: observation<{ depthCm: number; location: string }>(null),
    status: observation('open', {
      notes: { de: 'Laut Betreiber am 24.12. geöffnet.', en: 'Open on 24 Dec, says the operator.' },
    }),
    tariffs: observation([]),
    webcamUrl: 'https://example.org/webcam',
    openingHours: { de: 'täglich 9 bis 16 Uhr', en: 'daily 9 am to 4 pm' },
    hints: { de: 'Stirnlampe mitnehmen.', en: 'Bring a head torch.' },
    category: 'official',
    smallChildrenUrl: null,
    recommendations: [],
    origin: 'curated',
    ...change,
  };
}

export function station(change: Partial<Station> = {}): Station {
  return {
    id: 'test:1',
    providerId: 'test',
    name: 'Musterstein',
    operator: 'Testdienst',
    location: { lat: 47.6, lon: 11.7, elevationM: 1600 },
    depthCm: 63,
    change24hCm: 4,
    change48hCm: -2,
    change72hCm: null,
    temperatureC: -4.2,
    windKmh: 12,
    observedAt: '2026-12-25T06:00:00Z',
    fetchedAt: FETCHED,
    kind: 'measured',
    sourceUrl: 'https://example.org/station',
    ...change,
  };
}

export function weather(change: Partial<Weather> = {}): Weather {
  return {
    issuedAt: FETCHED,
    fetchedAt: FETCHED,
    sourceUrl: 'https://example.org/weather',
    current: {
      time: '2026-12-25T06:30:00Z',
      temperatureC: -3.4,
      feelsLikeC: -8,
      windKmh: 9,
      gustKmh: 24,
      weatherCode: 73,
      snowDepthCm: 34,
      snowfallCm: 0.4,
    },
    snowingNow: true,
    freshSnow24hCm: 7.5,
    freshSnow48hCm: 12,
    freshSnow72hCm: null,
    hourly: Array.from({ length: 48 }, (_, i) => ({
      time: new Date(Date.parse('2026-12-25T03:00:00Z') + i * 3_600_000).toISOString(),
      temperatureC: Math.round(Math.sin(i / 4) * 4 - 3),
      snowfallCm: i < 10 ? 0.4 : 0,
      rainMm: i > 14 && i < 19 ? 0.6 : 0,
      snowDepthCm: 34,
      weatherCode: i < 10 ? 73 : i > 14 && i < 19 ? 61 : 3,
    })),
    daily: [],
    ...change,
  };
}

export function trip(change: Partial<Trip> = {}): Trip {
  return {
    destination: destination(),
    distanceKm: 56.4,
    bearingDeg: 156,
    status: 'open',
    statusStale: true,
    snow: {
      depthCm: 35,
      evidence: 'station',
      observedAt: '2026-12-25T06:00:00Z',
      sourceUrl: 'https://example.org/station',
      sourceName: 'Testdienst',
      nearby: { station: station(), distanceKm: 6.2, elevationDiffM: 231 },
      stale: false,
    },
    price: {
      kind: 'known',
      minCents: 800,
      maxCents: 1100,
      lines: [
        {
          product: 'parking',
          amountCents: 800,
          count: 1,
          required: true,
          conditions: { de: 'Tagesticket', en: 'Day ticket' },
        },
      ],
    },
    weather: weather(),
    reasons: ['snow-not-confirmed', 'status-stale'],
    ...change,
  };
}

const PLACES: [string, string, number, number, Partial<Trip>, Partial<Destination>][] = [
  [
    'Musterhang Sonnenbichl',
    'Tegernsee-Schliersee',
    47.71,
    11.72,
    {
      reasons: [],
      status: 'open',
      statusStale: false,
      snow: {
        depthCm: 42,
        evidence: 'direct',
        observedAt: '2026-12-25T05:40:00Z',
        sourceUrl: 'https://example.org/snow',
        sourceName: 'Betreiber',
        nearby: null,
        stale: false,
      },
      price: { kind: 'free', minCents: 0, maxCents: 0, lines: [] },
    },
    { origin: 'live', kind: 'hill' },
  ],
  ['Muster-Alm', 'Tegernsee-Schliersee', 47.6536, 11.88, {}, {}],
  [
    'Rodelbahn mit einem sehr langen Namen am Musterkogelsattel',
    'Stubaital, Tirol',
    47.12,
    11.33,
    {
      status: 'closed',
      statusStale: false,
      weather: null,
      price: { kind: 'unknown', minCents: null, maxCents: null, lines: [] },
      reasons: ['not-open', 'price-unknown', 'own-sled-unknown', 'snow-not-confirmed'],
    },
    { origin: 'live', country: 'AT' },
  ],
  [
    'Musterplatt',
    'Zugspitz-Region',
    47.41,
    10.98,
    {
      status: 'unknown',
      snow: {
        depthCm: null,
        evidence: 'unknown',
        observedAt: null,
        sourceUrl: null,
        sourceName: null,
        nearby: null,
        stale: false,
      },
      price: { kind: 'partial', minCents: 18700, maxCents: 20200, lines: [] },
      reasons: ['snow-unknown', 'status-unknown'],
    },
    { access: 'lift' },
  ],
  [
    'Allrissmuster',
    'Pflersch, Südtirol',
    46.97,
    11.35,
    { status: 'partial', statusStale: false, reasons: ['snow-not-confirmed', 'too-far'] },
    { origin: 'live', country: 'IT' },
  ],
  [
    'Oberjochmuster',
    'Allgäu',
    47.51,
    10.42,
    { status: 'scheduled', reasons: ['status-unknown', 'snow-not-confirmed'] },
    {},
  ],
];

export const REGISTRY: Destination[] = PLACES.map(([name, region, lat, lon, , extra], index) =>
  destination({
    id: `place-${index}`,
    name,
    region,
    location: { lat, lon, elevationM: 1100 },
    parking: null,
    ...extra,
  }),
);

export function distanceKm(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2;
  const y =
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(x + y));
}

export function buildTrips(
  registry: Destination[],
  snapshot: Snapshot,
  context: TripContext,
): Trip[] {
  return [...registry, ...snapshot.liveDestinations].map((place, index) => {
    const base = trip({
      destination: place,
      distanceKm: distanceKm(context.origin, place.location),
      ...PLACES[index]?.[4],
    });
    const low = (base.snow.depthCm ?? 0) < context.filters.minSnowCm;
    return low && base.reasons.length === 0 ? { ...base, reasons: ['snow-too-low'] } : base;
  });
}

export function sortTrips(trips: Trip[], key: SortKey): Trip[] {
  return key === 'distance' ? trips.toSorted((a, b) => a.distanceKm - b.distanceKm) : [...trips];
}

export function source(change: Partial<SourceState> = {}): SourceState {
  return {
    id: 'test',
    name: 'Testdienst Bergwetter',
    url: 'https://example.org',
    licence: 'CC BY 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    attribution: '© Testdienst',
    provides: ['stations'],
    status: 'ok',
    recordCount: 146,
    lastSuccessAt: FETCHED,
    lastAttemptAt: FETCHED,
    error: null,
    fromCache: false,
    ...change,
  };
}

const DEPTHS = [0, 12, 35, 63, 120, 240, null];

export function snapshot(change: Partial<Snapshot> = {}): Snapshot {
  return {
    stations: Array.from({ length: 120 }, (_, i) =>
      station({
        id: `test:${i}`,
        name: `Station ${i + 1}`,
        depthCm: DEPTHS[i % DEPTHS.length] ?? null,
        location: {
          lat: 46.7 + ((i * 37) % 100) / 90,
          lon: 10.2 + ((i * 61) % 100) / 38,
          elevationM: 900 + i * 12,
        },
      }),
    ),
    liveDestinations: [],
    weather: {},
    sources: [
      source(),
      source({ id: 'b', name: 'Landeswetter Süd', recordCount: 25 }),
      source({
        id: 'c',
        name: 'Modellwetter',
        status: 'loading',
        recordCount: 0,
        lastSuccessAt: null,
      }),
      source({ id: 'd', name: 'Rodelportal', status: 'stale', fromCache: true }),
      source({ id: 'e', name: 'Stationsnetz', status: 'error', error: 'timeout', recordCount: 0 }),
    ],
    worker: { mode: 'worker', messages: 12, lastRunMs: 184 },
    loading: false,
    online: true,
    lastSuccessAt: FETCHED,
    ...change,
  };
}

/** A data client without a network. Tests push snapshots with emit(). */
export class FixtureClient implements DataClient {
  started: string[] = [];
  weatherFor: string[] = [];
  refreshResult: boolean | Error = true;
  clearResult: Error | null = null;
  disposed = false;
  private listeners = new Set<(snapshot: Snapshot) => void>();

  constructor(private readonly first: Snapshot | null = snapshot()) {}

  start(places: { id: string }[]): void {
    this.started = places.map(({ id }) => id);
    if (this.first) this.emit(this.first);
  }

  emit(next: Snapshot): void {
    for (const listener of this.listeners) listener(next);
  }

  refresh(): Promise<boolean> {
    return this.refreshResult instanceof Error
      ? Promise.reject(this.refreshResult)
      : Promise.resolve(this.refreshResult);
  }

  requestWeather(places: { id: string }[]): void {
    this.weatherFor.push(...places.map(({ id }) => id));
  }

  subscribe(listener: (snapshot: Snapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  clearCache(): Promise<void> {
    return this.clearResult ? Promise.reject(this.clearResult) : Promise.resolve();
  }

  dispose(): void {
    this.disposed = true;
  }
}
