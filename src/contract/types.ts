// SPDX-License-Identifier: GPL-3.0-or-later
// Shared contract between the data layer, the domain logic and the UI.
// Change this file only together with every module that uses it.

/** Strength of a snow value, strongest first. */
export type Evidence = 'direct' | 'trail-report' | 'station' | 'resort' | 'model' | 'unknown';
export type Status = 'open' | 'closed' | 'partial' | 'scheduled' | 'unknown';
export type Country = 'DE' | 'AT' | 'IT';
/** The languages in which the data and the release notes are written. */
export type Lang = 'de' | 'en';
/** The languages of the page. */
export type UiLang = Lang | 'fr' | 'es' | 'it';

export interface LatLon {
  lat: number;
  lon: number;
}

export interface Place extends LatLon {
  elevationM: number | null;
}

/** One value with its provenance. value null = unknown, never 0. */
export interface Observation<T> {
  value: T | null;
  sourceUrl: string;
  /**
   * ISO 8601 with offset; null when the source gives no time. A curated value whose source names
   * only the day has only the day, for example "2026-12-10".
   */
  observedAt: string | null;
  /** ISO 8601. For curated values: the day a person checked the source. */
  fetchedAt: string;
  validUntil: string | null;
  evidence: Evidence;
  /** Localised remark. */
  notes?: Record<Lang, string>;
}

export interface Tariff {
  product: 'single-ascent' | 'day-pass' | 'entry' | 'parking' | 'toll';
  amountCents: number;
  currency: 'EUR';
  unit: 'person' | 'vehicle' | 'family';
  minAge?: number;
  /** Inclusive. */
  maxAge?: number;
  minBirthYear?: number;
  maxBirthYear?: number;
  /** For unit 'family': the largest group that the ticket covers. */
  maxAdults?: number;
  maxChildren?: number;
  /** True when a visit is impossible without paying this. */
  required: boolean;
  conditions?: Record<Lang, string>;
}

export type PlaceCategory = 'official' | 'local-tip' | 'mapped';

export interface Recommendation {
  title: string;
  url: string;
}

export interface Destination {
  id: string;
  name: string;
  region: string;
  country: Country;
  /** Official operator or tourism page. */
  website: string;
  /** Point shown on the map: the trail start or the hill. */
  location: Place;
  parking: (LatLon & { name: string }) | null;
  kind: 'hill' | 'trail';
  lengthM: number | null;
  ascentMinutes: number | null;
  elevationGainM: number | null;
  access: 'walk' | 'lift' | 'both' | 'unknown';
  difficulty: 'easy' | 'moderate' | 'hard' | 'unknown';
  minAge: number | null;
  ownSledAllowed: Observation<boolean>;
  familySuitable: Observation<boolean>;
  snow: Observation<{ depthCm: number; location: string }>;
  status: Observation<Status>;
  /** value null = price unknown; value [] = confirmed free. */
  tariffs: Observation<Tariff[]>;
  webcamUrl: string | null;
  openingHours: Record<Lang, string> | null;
  hints: Record<Lang, string> | null;
  /**
   * 'official' = a run with an operator or a signed trail, 'local-tip' = a public hill that people
   * recommend, 'mapped' = drawn in OpenStreetMap and not checked by us.
   */
  category: PlaceCategory;
  /** A page that calls the place good for small children; null = we found none. */
  smallChildrenUrl: string | null;
  /** Independent pages that recommend the place. Only the name of the page and the link. */
  recommendations: Recommendation[];
  /** 'curated' = checked by a person, 'live' = from an open data API. */
  origin: 'curated' | 'live';
}

export interface Station {
  /** '<providerId>:<id in the source>' */
  id: string;
  providerId: string;
  name: string;
  operator: string;
  location: Place;
  /** null = no reading; 0 = the station measured no snow. */
  depthCm: number | null;
  change24hCm: number | null;
  change48hCm: number | null;
  change72hCm: number | null;
  temperatureC: number | null;
  windKmh: number | null;
  observedAt: string | null;
  fetchedAt: string;
  kind: 'measured' | 'reported';
  sourceUrl: string;
}

/** Modelled weather for one place. Always label it as a model in the UI. */
export interface Weather {
  issuedAt: string;
  fetchedAt: string;
  sourceUrl: string;
  current: {
    time: string;
    temperatureC: number | null;
    feelsLikeC: number | null;
    windKmh: number | null;
    gustKmh: number | null;
    weatherCode: number | null;
    snowDepthCm: number | null;
    snowfallCm: number | null;
  };
  /** null = unknown */
  snowingNow: boolean | null;
  freshSnow24hCm: number | null;
  freshSnow48hCm: number | null;
  freshSnow72hCm: number | null;
  hourly: {
    time: string;
    temperatureC: number | null;
    snowfallCm: number | null;
    rainMm: number | null;
    /** Not loaded any more. Only records cached by an older version have it. */
    snowDepthCm?: number | null;
    weatherCode: number | null;
    /** The highest gust of the hour before. Missing in records cached by an older version. */
    gustKmh?: number | null;
  }[];
  daily: {
    date: string;
    minC: number | null;
    maxC: number | null;
    snowfallCm: number | null;
    weatherCode: number | null;
  }[];
}

export type SourceStatus = 'idle' | 'loading' | 'ok' | 'stale' | 'error';

export interface SourceState {
  id: string;
  name: string;
  /** Human page of the provider. */
  url: string;
  licence: string;
  licenceUrl: string;
  attribution: string;
  provides: ('stations' | 'destinations' | 'weather')[];
  status: SourceStatus;
  recordCount: number;
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  /** 'limit' = the server refuses more requests for now (HTTP 429). */
  error: 'offline' | 'timeout' | 'limit' | 'http' | 'malformed' | 'network' | null;
  /** True when the shown records came from the local cache. */
  fromCache: boolean;
}

export interface WorkerInfo {
  mode: 'worker' | 'main-thread';
  /** Messages answered by the worker since the page opened. */
  messages: number;
  /** Duration of the last fetch and parse run in the worker. */
  lastRunMs: number | null;
  /** The last request that failed as a whole. A new failure is a new object. */
  failure?: { message: string };
}

export interface Snapshot {
  stations: Station[];
  /** Destinations with live status from open data APIs (origin 'live'). */
  liveDestinations: Destination[];
  /** Key: Destination.id */
  weather: Record<string, Weather>;
  sources: SourceState[];
  worker: WorkerInfo;
  loading: boolean;
  online: boolean;
  lastSuccessAt: string | null;
}

export interface DataClient {
  /** Emits cached data at once, then live data as each source answers. */
  start(places: { id: string; location: Place }[]): void;
  /** Resolves false when the cooldown is still running. */
  refresh(): Promise<boolean>;
  /** Loads weather for these places unless it is fresh in the cache. */
  requestWeather(places: { id: string; location: Place }[]): void;
  subscribe(listener: (snapshot: Snapshot) => void): () => void;
  clearCache(): Promise<void>;
  dispose(): void;
}

export interface Family {
  adults: number;
  /** Age in years of each child. */
  childAges: number[];
}

export interface PriceLine {
  product: Tariff['product'];
  amountCents: number;
  count: number;
  required: boolean;
  /** Another way to pay for the same need, for example a day pass. Never an addition. */
  alternative?: true;
  conditions?: Record<Lang, string>;
}

export interface PriceResult {
  kind: 'free' | 'known' | 'partial' | 'unknown';
  /** Cheapest valid way to visit; null when unknown. */
  minCents: number | null;
  /** Highest valid total, for example a day pass instead of one ascent. */
  maxCents: number | null;
  lines: PriceLine[];
}

export interface NearbyStation {
  station: Station;
  distanceKm: number;
  /** Station minus destination; null when one elevation is unknown. */
  elevationDiffM: number | null;
}

/** The best snow value for a destination and where it comes from. */
export interface SnowEstimate {
  depthCm: number | null;
  evidence: Evidence;
  observedAt: string | null;
  sourceUrl: string | null;
  sourceName: string | null;
  nearby: NearbyStation | null;
  stale: boolean;
}

export type ReasonCode =
  | 'snow-unknown'
  | 'snow-too-low'
  | 'snow-not-confirmed'
  | 'snow-stale'
  | 'not-open'
  | 'status-unknown'
  | 'status-stale'
  | 'own-sled-unknown'
  | 'own-sled-forbidden'
  | 'not-family'
  | 'family-unknown'
  | 'price-unknown'
  | 'too-expensive'
  | 'too-far'
  | 'wrong-country'
  | 'wrong-kind'
  | 'wrong-access'
  | 'access-unknown'
  | 'too-young'
  | 'not-snowing'
  | 'no-fresh-snow'
  | 'weather-unknown'
  | 'not-free'
  | 'not-paid'
  /** The visit itself is free, but an extra such as the lift costs money. */
  | 'extras-cost'
  | 'wrong-category'
  | 'not-small-children'
  | 'few-recommendations';

/** strict = confirmed at the hill, estimated = station or model values count too. */
export type SnowMode = 'strict' | 'estimated';

export interface Filters {
  minSnowCm: number;
  snowMode: SnowMode;
  openOnly: boolean;
  ownSledOnly: boolean;
  familyOnly: boolean;
  maxPriceCents: number | null;
  maxDistanceKm: number | null;
  countries: Country[];
  kind: 'all' | 'hill' | 'trail';
  access: 'all' | 'walk' | 'lift';
  snowingNow: boolean;
  freshSnow: boolean;
  cost: 'all' | 'free' | 'paid';
  category: 'all' | PlaceCategory;
  smallChildren: boolean;
  /** Only places that at least two pages recommend. */
  recommended: boolean;
}

export type SortKey = 'recommended' | 'distance' | 'price' | 'snow' | 'freshness';

/** What the map shows. */
export interface Layers {
  destinations: boolean;
  stations: boolean;
  /** Stations without a reading. */
  empty: boolean;
  /** The snow depth calculated between the stations. */
  snow: boolean;
  /** The forecast of rain and snow. Never together with "snow". */
  weather: boolean;
}

/** The centre and the zoom of the map. */
export interface MapViewState {
  lat: number;
  lon: number;
  zoom: number;
}

/** A destination with everything the UI shows about it. */
export interface Trip {
  destination: Destination;
  /** Straight line from the origin in km. Never call this driving distance. */
  distanceKm: number;
  /** Compass direction from the origin in degrees. */
  bearingDeg: number;
  status: Status;
  statusStale: boolean;
  snow: SnowEstimate;
  price: PriceResult;
  weather: Weather | null;
  /** Empty = passes every filter. */
  reasons: ReasonCode[];
}
