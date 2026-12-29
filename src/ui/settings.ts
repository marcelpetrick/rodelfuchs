// SPDX-License-Identifier: GPL-3.0-or-later
import type {
  Country,
  Family,
  Filters,
  Layers,
  MapViewState,
  SortKey,
  UiLang,
} from '../contract/types';
import { DEFAULT_FAMILY, DEFAULT_FILTERS } from '../domain';
import { WEATHER_VIEWS, type WeatherView } from '../domain/weather-map';
import { LANGS } from '../i18n/languages';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type OriginPreset = 'munich' | 'trudering';

export interface Settings {
  lang: UiLang;
  /** False after the visitor closed the line that offers the language of the browser. */
  languageOffer: boolean;
  theme: ThemeChoice;
  /** null = never chosen: on, unless the system asks for reduced motion. */
  snowfall: boolean | null;
  family: Family;
  filters: Filters;
  sort: SortKey;
  origin: OriginPreset;
  layers: Layers;
  /** What the weather on the map shows. */
  weatherView: WeatherView;
  favourites: string[];
  onlyFavourites: boolean;
}

/** From Munich in the north to the main Alpine ridge in the south. */
export const START_VIEW: MapViewState = { lat: 47.45, lon: 11.5, zoom: 8 };
/** A phone shows a smaller part, so it starts at the hills between Munich and Tyrol. */
export const START_VIEW_PHONE: MapViewState = { lat: 47.6, lon: 11.6, zoom: 8 };

export const COUNTRIES: readonly Country[] = ['DE', 'AT', 'IT'];
export const SORT_KEYS: readonly SortKey[] = [
  'recommended',
  'distance',
  'snow',
  'price',
  'freshness',
];
export const MAX_CHILDREN = 8;
export const MAX_ADULTS = 9;
export const MAX_AGE = 17;

export const SETTINGS_KEY = 'rodelfuchs.settings';
/** Also read by the small script in index.html that prevents a theme flash. */
export const THEME_KEY = 'rodelfuchs.theme';

export function defaultSettings(): Settings {
  return {
    lang: 'de',
    languageOffer: true,
    theme: 'system',
    snowfall: null,
    family: structuredClone(DEFAULT_FAMILY),
    filters: structuredClone(DEFAULT_FILTERS),
    sort: 'recommended',
    origin: 'munich',
    layers: { destinations: true, stations: true, empty: false, snow: false, weather: false },
    weatherView: 'weather',
    favourites: [],
    onlyFavourites: false,
  };
}

/** Works without storage: some browsers deny it in private windows. */
export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The settings then live only until the page is closed.
  }
}

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null;
const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;
const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.find((entry) => entry === value) ?? fallback;
const whole = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;
const limit = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

/** Turns anything that was stored or shared into valid settings. */
export function sanitize(input: unknown): Settings {
  const base = defaultSettings();
  if (!isObject(input)) return base;
  const filters = isObject(input['filters']) ? input['filters'] : {};
  const family = isObject(input['family']) ? input['family'] : {};
  const layers = isObject(input['layers']) ? input['layers'] : {};
  const countries = filters['countries'];
  const ages = family['childAges'];
  const favourites = input['favourites'];
  return {
    lang: oneOf(input['lang'], LANGS, base.lang),
    languageOffer: bool(input['languageOffer'], base.languageOffer),
    theme: oneOf(input['theme'], ['system', 'light', 'dark'], base.theme),
    snowfall: oneOf(input['snowfall'], [true, false, null], null),
    family: {
      adults: whole(family['adults'], 1, MAX_ADULTS, base.family.adults),
      childAges: Array.isArray(ages)
        ? ages.slice(0, MAX_CHILDREN).map((age) => whole(age, 0, MAX_AGE, 6))
        : base.family.childAges,
    },
    filters: {
      minSnowCm: whole(filters['minSnowCm'], 0, 200, base.filters.minSnowCm),
      snowMode: oneOf(filters['snowMode'], ['strict', 'estimated'], base.filters.snowMode),
      openOnly: bool(filters['openOnly'], base.filters.openOnly),
      ownSledOnly: bool(filters['ownSledOnly'], base.filters.ownSledOnly),
      familyOnly: bool(filters['familyOnly'], base.filters.familyOnly),
      maxPriceCents: limit(filters['maxPriceCents']),
      maxDistanceKm: limit(filters['maxDistanceKm']),
      countries: Array.isArray(countries)
        ? COUNTRIES.filter((country) => countries.includes(country))
        : base.filters.countries,
      kind: oneOf(filters['kind'], ['all', 'hill', 'trail'], 'all'),
      access: oneOf(filters['access'], ['all', 'walk', 'lift'], 'all'),
      snowingNow: bool(filters['snowingNow'], false),
      freshSnow: bool(filters['freshSnow'], false),
      cost: oneOf(filters['cost'], ['all', 'free', 'paid'], 'all'),
      category: oneOf(filters['category'], ['all', 'official', 'local-tip', 'mapped'], 'all'),
      smallChildren: bool(filters['smallChildren'], false),
      recommended: bool(filters['recommended'], false),
    },
    sort: oneOf(input['sort'], SORT_KEYS, base.sort),
    origin: oneOf(input['origin'], ['munich', 'trudering'], base.origin),
    layers: {
      destinations: bool(layers['destinations'], base.layers.destinations),
      stations: bool(layers['stations'], base.layers.stations),
      empty: bool(layers['empty'], base.layers.empty),
      snow: bool(layers['snow'], base.layers.snow),
      // Only one of the two coloured layers can show. When both are named, the snow map wins.
      weather: bool(layers['weather'], base.layers.weather) && layers['snow'] !== true,
    },
    weatherView: oneOf(input['weatherView'], WEATHER_VIEWS, base.weatherView),
    favourites: Array.isArray(favourites)
      ? favourites.filter((id): id is string => typeof id === 'string')
      : [],
    onlyFavourites: bool(input['onlyFavourites'], false),
  };
}

/** What is stored, not checked yet. Only src/ui/settings-store.ts writes it. */
export function storedSettings(): Raw {
  try {
    const stored: unknown = JSON.parse(readStorage(SETTINGS_KEY) ?? 'null');
    if (isObject(stored)) return stored;
  } catch {
    // Damaged settings count as no settings.
  }
  return {};
}

/** True when the visitor once chose to see the stations or to hide them. */
export function choseStations(): boolean {
  const { layers } = storedSettings();
  return isObject(layers) && typeof layers['stations'] === 'boolean';
}

/** True when the visitor once chose a language on this device. */
export function choseLanguage(): boolean {
  return LANGS.some((lang) => lang === storedSettings()['lang']);
}

export function loadSettings(): Settings {
  const settings = sanitize(storedSettings());
  settings.theme = oneOf(readStorage(THEME_KEY), ['system', 'light', 'dark'], 'system');
  return settings;
}

const DEFAULTS = defaultSettings();
const FLAGS = [
  'openOnly',
  'ownSledOnly',
  'familyOnly',
  'snowingNow',
  'freshSnow',
  'smallChildren',
  'recommended',
] as const;

/** The part of the address after "#". It names only what differs from the defaults. */
export function encodeUrl(settings: Settings, view: MapViewState, place: string | null): string {
  const { filters } = settings;
  const params = new URLSearchParams();
  params.set('map', `${view.zoom}/${view.lat.toFixed(4)}/${view.lon.toFixed(4)}`);
  if (place) params.set('place', place);
  params.set('lang', settings.lang);
  const layers = [
    settings.layers.destinations && 'd',
    settings.layers.stations && 's',
    settings.layers.empty && 'e',
    // "s" is taken by the stations.
    settings.layers.snow && 'n',
    settings.layers.weather && 'w',
  ]
    .filter(Boolean)
    .join('');
  if (layers !== 'ds') params.set('layers', layers || '-');
  if (settings.layers.weather && settings.weatherView !== DEFAULTS.weatherView)
    params.set('weather', settings.weatherView);
  if (filters.minSnowCm !== DEFAULTS.filters.minSnowCm)
    params.set('snow', String(filters.minSnowCm));
  if (filters.snowMode !== DEFAULTS.filters.snowMode) params.set('mode', filters.snowMode);
  for (const flag of FLAGS) {
    if (filters[flag] !== DEFAULTS.filters[flag]) params.set(flag, filters[flag] ? '1' : '0');
  }
  if (filters.maxPriceCents !== null) params.set('price', String(filters.maxPriceCents));
  if (filters.maxDistanceKm !== null) {
    params.set('km', String(filters.maxDistanceKm));
    // Without its start point the distance means another circle.
    if (settings.origin !== DEFAULTS.origin) params.set('from', settings.origin);
  }
  if (filters.countries.length !== COUNTRIES.length)
    params.set('countries', filters.countries.join('.') || '-');
  if (filters.kind !== 'all') params.set('kind', filters.kind);
  if (filters.access !== 'all') params.set('access', filters.access);
  if (filters.cost !== 'all') params.set('cost', filters.cost);
  if (filters.category !== 'all') params.set('category', filters.category);
  if (settings.sort !== DEFAULTS.sort) params.set('sort', settings.sort);
  return params.toString().replaceAll('%2F', '/');
}

export interface UrlState {
  settings: Settings;
  view: MapViewState | null;
  place: string | null;
}

/** A shared address wins over the stored settings for filters, layers and language. */
export function decodeUrl(hash: string, stored: Settings): UrlState {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const map = params.get('map');
  if (!map) return { settings: stored, view: null, place: null };
  const [zoom, lat, lon] = map.split('/').map(Number);
  const number = (key: string): number | null => {
    const value = params.get(key);
    return value === null || value === '' ? null : Number(value);
  };
  const filters: Raw = {
    minSnowCm: number('snow'),
    snowMode: params.get('mode'),
    maxPriceCents: number('price'),
    maxDistanceKm: number('km'),
    countries: params.get('countries')?.split('.'),
    kind: params.get('kind'),
    access: params.get('access'),
    cost: params.get('cost'),
    category: params.get('category'),
  };
  for (const flag of FLAGS) {
    const value = params.get(flag);
    if (value !== null) filters[flag] = value === '1';
  }
  const layers = params.get('layers') ?? 'ds';
  const settings = sanitize({
    ...stored,
    lang: params.get('lang') ?? stored.lang,
    filters,
    sort: params.get('sort'),
    origin: params.has('km') ? params.get('from') : stored.origin,
    layers: {
      destinations: layers.includes('d'),
      stations: layers.includes('s'),
      empty: layers.includes('e'),
      snow: layers.includes('n'),
      weather: layers.includes('w'),
    },
    // A link without the weather says nothing about its view.
    weatherView: layers.includes('w') ? params.get('weather') : stored.weatherView,
  });
  const valid =
    zoom !== undefined &&
    lat !== undefined &&
    lon !== undefined &&
    [zoom, lat, lon].every(Number.isFinite) &&
    Math.abs(lat) <= 85 &&
    Math.abs(lon) <= 180;
  return {
    settings,
    view: valid ? { zoom: Math.min(18, Math.max(5, zoom)), lat, lon } : null,
    place: params.get('place'),
  };
}
