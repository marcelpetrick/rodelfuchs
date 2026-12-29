// SPDX-License-Identifier: GPL-3.0-or-later
// Proofs of single requirements on the whole page. Each name starts with the requirement.
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Destination, Station, UiLang } from '../../../src/contract/types';
import { buildTrips as realTrips } from '../../../src/domain';
import { LANGS } from '../../../src/i18n/languages';
import { loadLanguage } from '../../../src/i18n/packs';
import { SETTINGS_KEY } from '../../../src/ui/settings';
import {
  buildTrips,
  destination,
  FixtureClient,
  NOW,
  observation,
  source,
  station,
  trip,
} from '../../fixtures/ui/fixture';
import { all, byId, choose, click, media, polyfill, small, start, type Harness } from './setup';

let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const openCard = (index = 0): void =>
  document.querySelectorAll<HTMLElement>('.card-open')[index]?.click();
const speak = (lang: UiLang): void => localStorage.setItem(SETTINGS_KEY, JSON.stringify({ lang }));

/** So far apart that no marker joins a group: every one shows its name. */
const STATIONS: Station[] = [
  station({ id: 's:1', name: 'Nordstein', depthCm: 63, location: at(47.9, 10.4) }),
  station({ id: 's:2', name: 'Mittelstein', depthCm: 5, location: at(47.4, 11.5) }),
  station({ id: 's:3', name: 'Nullstein', depthCm: 0, location: at(46.9, 12.7) }),
];
const PLACES: Destination[] = [
  destination({ id: 'p:1', name: 'Westhang', location: at(47.7, 11), parking: null }),
  destination({ id: 'p:2', name: 'Osthang', location: at(47.1, 12.1) }),
];
function at(lat: number, lon: number): Station['location'] {
  return { lat, lon, elevationM: 1100 };
}

const names = (selector: string, pattern: RegExp): string[] =>
  [...document.querySelectorAll(`.leaflet-marker-icon${selector}`)]
    .map((marker) => pattern.exec(marker.textContent)?.[1] ?? '?')
    .sort();
const stationNames = (): string[] => names('.station, .cluster-station', /Schneestation (\S+):/);
const placeNames = (): string[] => names('.place, .cluster-destination', /Rodelplatz (\S+):/);
const ALL_STATIONS = ['Mittelstein', 'Nordstein', 'Nullstein'];
const ALL_PLACES = ['Osthang', 'Westhang'];

/** The wide page, which starts with stations and places, without animations. */
function runMap(deps: Parameters<typeof start>[0] = {}): Harness {
  media.set('(min-width: 56.25em)', true);
  media.set('(prefers-reduced-motion: reduce)', true);
  const client = new FixtureClient(small({ stations: STATIONS }));
  return run({ loadRegistry: () => PLACES, ...deps }, client);
}

beforeEach(async () => {
  // Without its file a language would show English texts.
  await Promise.all(LANGS.map(loadLanguage));
  vi.useFakeTimers({ now: NOW });
  polyfill();
  media.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('links of the detail', () => {
  it('REQ-007: opens the official page in a new tab without access to this one', () => {
    run();
    openCard(1);
    const link = byId<HTMLAnchorElement>('website');
    expect(link.href).toBe('https://example.org/muster-alm');
    expect(link.target).toBe('_blank');
    expect(link.rel.split(' ')).toContain('noopener');
  });

  it.each([
    ['the car park', 1, '47.672000,11.886000'],
    ['the place when no car park is known', 0, '47.700000,11.000000'],
  ])('REQ-008: leads the navigation to %s', (_target, card, coordinates) => {
    run({ loadRegistry: () => PLACES });
    openCard(card);
    const link = byId<HTMLAnchorElement>('directions');
    const { origin, pathname, searchParams } = new URL(link.href);
    expect(origin + pathname).toBe('https://www.google.com/maps/dir/');
    expect(Object.fromEntries(searchParams)).toEqual({
      api: '1',
      destination: coordinates,
      travelmode: 'driving',
    });
    expect(link.textContent).toBe('Route planen');
    expect(link.target).toBe('_blank');
  });
});

describe('markers', () => {
  it('REQ-011: each switch hides only its own markers, also when new data arrives', () => {
    const { emit } = runMap();
    expect([stationNames(), placeNames()]).toEqual([ALL_STATIONS, ALL_PLACES]);
    click('layer-stations');
    expect([stationNames(), placeNames()]).toEqual([[], ALL_PLACES]);
    emit({ stations: STATIONS.slice(1) });
    expect([stationNames(), placeNames()]).toEqual([[], ALL_PLACES]);
    emit({ stations: STATIONS });
    click('layer-stations');
    click('layer-destinations');
    expect([stationNames(), placeNames()]).toEqual([ALL_STATIONS, []]);
    click('layer-destinations');
    expect([stationNames(), placeNames()]).toEqual([ALL_STATIONS, ALL_PLACES]);
  });

  it('REQ-021: shows 0 cm at once and a station without a sensor with its own switch', () => {
    const { emit } = runMap();
    const silent = station({ id: 's:4', name: 'Stummstein', depthCm: null, location: at(47, 10) });
    emit({ stations: [...STATIONS, silent] });
    expect(stationNames()).toEqual(ALL_STATIONS);
    click('layer-empty');
    expect(stationNames()).toEqual([...ALL_STATIONS, 'Stummstein']);
    const drawn = (name: string): string | null | undefined =>
      [...document.querySelectorAll('.station')]
        .find((marker) => marker.textContent.includes(name))
        ?.querySelector('[aria-hidden]')?.textContent;
    expect([drawn('Nullstein'), drawn('Stummstein')]).toEqual(['0', '–']);
  });

  it('REQ-043: keeps every station when no place passes and when no place is left', () => {
    const reading = { observedAt: '2026-12-25T06:00:00Z' };
    const good = PLACES.map((place) => ({
      ...place,
      origin: 'live' as const,
      status: observation<'open'>('open', reading),
      snow: observation({ depthCm: 42, location: 'Hang' }, { ...reading, evidence: 'direct' }),
    }));
    // The real rules: the invented ones know only the snow filter.
    runMap({ loadRegistry: () => good, buildTrips: realTrips });
    const matches = (): number => document.querySelectorAll('.place.is-match').length;
    expect([matches(), stationNames()]).toEqual([2, ALL_STATIONS]);
    click('filters-open');
    choose('filter-snow', '100', 'input');
    expect([matches(), placeNames(), stationNames()]).toEqual([0, ALL_PLACES, ALL_STATIONS]);
    for (const country of ['DE', 'AT', 'IT']) click(`filter-country-${country}`);
    expect([placeNames(), stationNames()]).toEqual([[], ALL_STATIONS]);
  });
});

describe('sources and model values', () => {
  it('REQ-030: shows count and last success of each source, and follows new data', () => {
    const { emit } = run();
    const line = (index: number): string | undefined =>
      all('source')[index]?.querySelector('p')?.textContent;
    const sources = [
      source({ id: 'a', recordCount: 1234, lastSuccessAt: '2026-12-25T06:20:00Z' }),
      source({ id: 'b', status: 'error', recordCount: 25, lastSuccessAt: '2026-12-24T17:05:00Z' }),
      source({ id: 'c', status: 'error', recordCount: 0, lastSuccessAt: null }),
    ];
    emit({ sources });
    click('sources');
    expect(byId('source-panel').contains(all('source')[0] ?? null)).toBe(true);
    expect(line(0)).toBe('1.234 Einträge · zuletzt geladen: 25.12., 07:20');
    expect(line(1)).toBe('25 Einträge · zuletzt geladen: 24.12., 18:05');
    expect(line(2)).toBe('0 Einträge · noch nie geladen');
    emit({ sources: [source({ recordCount: 7, lastSuccessAt: '2026-12-25T06:29:00Z' })] });
    expect(line(0)).toBe('7 Einträge · zuletzt geladen: 25.12., 07:29');
  });

  it.each([
    ['de', 'Aus einem Wettermodell, keine Messung'],
    ['en', 'From a weather model, not a measurement'],
    ['fr', 'modèle météo, pas d’une mesure'],
    ['es', 'modelo meteorológico, no es una medición'],
    ['it', 'modello meteo, non è una misura'],
  ] as const)('REQ-031: calls the weather of the detail a model in %s', (lang, label) => {
    speak(lang);
    run();
    openCard();
    expect(document.documentElement.lang).toBe(lang);
    const strip = byId('weather-strip');
    expect(strip.children).toHaveLength(8);
    expect(strip.closest('section')?.textContent).toContain(label);
  });

  it('REQ-031: calls a snow depth from the model a model, and no weather unknown', () => {
    const snow = { ...trip().snow, depthCm: 34, evidence: 'model' as const, nearby: null };
    run({
      buildTrips: (...input) =>
        buildTrips(...input).map((entry) => ({ ...entry, snow, weather: null })),
    });
    openCard();
    const text = byId('detail').textContent;
    expect(text).toContain('~34 cmgeschätzt: Wettermodell');
    expect(text).toContain('Wetter unbekannt');
    expect(text).not.toContain('Aus einem Wettermodell');
  });
});

describe('REQ-057: privacy', () => {
  it.each([
    ['de', 'Datenschutz', 'Wir sammeln keine Daten', 'Grenzen der Daten', 'sind geschätzt'],
    ['en', 'Privacy', 'We collect no data', 'Limits of the data', 'are estimates'],
    ['fr', 'Vie privée', 'ne collectons aucune donnée', 'Limites des données', 'sont estimées'],
    ['es', 'Privacidad', 'No recogemos datos', 'Límites de los datos', 'son estimados'],
    ['it', 'Privacy', 'Non raccogliamo dati', 'Limiti dei dati', 'sono stimati'],
  ] as const)('explains it under "About" in %s', (lang, privacy, noData, limits, estimates) => {
    speak(lang);
    run();
    click('about');
    expect(document.documentElement.lang).toBe(lang);
    const under = (title: string): string | undefined =>
      [...byId('about-dialog').querySelectorAll('section')].find(
        (section) => section.querySelector('h3')?.textContent === title,
      )?.textContent;
    expect(under(privacy)).toContain(noData);
    expect(under(limits)).toContain(estimates);
  });

  it('sets no cookie while somebody uses the page', async () => {
    const set = vi.spyOn(Document.prototype, 'cookie', 'set');
    run();
    for (const id of ['theme-switch', 'snowfall-switch', 'lang-switch', 'lang-en', 'refresh'])
      click(id);
    document.querySelector<HTMLElement>('.star')?.click();
    choose('sort', 'distance');
    openCard();
    click('about');
    await vi.advanceTimersByTimeAsync(100);
    expect(localStorage.getItem(SETTINGS_KEY)).toContain('"sort":"distance"');
    expect(set).not.toHaveBeenCalled();
    expect(document.cookie).toBe('');
  });

  it('has no code that could set a cookie', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts'))
      .map((name) => `src/${name}`);
    expect(files).toContain('src/data/worker.ts');
    const guilty = ['index.html', ...files].filter((name) =>
      /\.\s*cookie\b|\bcookieStore\b|['"]cookie['"]/i.test(readFileSync(name, 'utf8')),
    );
    expect(guilty).toEqual([]);
  });
});
