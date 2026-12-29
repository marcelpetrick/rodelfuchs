// SPDX-License-Identifier: GPL-3.0-or-later
import type { DivIcon } from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lang, Station, Trip } from '../../../src/contract/types';
import { munichHour } from '../../../src/domain/time';
import { createTranslator } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { TEXTS } from '../../../src/i18n/texts';
import { destinationIcon, stationDepth, stationIcon } from '../../../src/map/markers';
import { renderDetail, renderStation } from '../../../src/ui/detail';
import { externalLink, h, replaceContent, safeUrl } from '../../../src/ui/dom';
import {
  depthStep,
  depthText,
  directionsUrl,
  familyText,
  kmText,
  nextDay,
  priceText,
  statusView,
  weatherView,
} from '../../../src/ui/format';
import { renderFilters } from '../../../src/ui/filters';
import { renderCompare, renderSources } from '../../../src/ui/info';
import { renderList } from '../../../src/ui/list';
import { RELEASES } from '../../../src/ui/releases';
import {
  decodeUrl,
  defaultSettings,
  encodeUrl,
  loadSettings,
  sanitize,
  SETTINGS_KEY,
  START_VIEW,
  THEME_KEY,
} from '../../../src/ui/settings';
import { settingsStore } from '../../../src/ui/settings-store';
import {
  destination,
  NOW,
  observation,
  snapshot,
  source,
  station,
  trip,
  weather,
} from '../../fixtures/ui/fixture';

const de = createTranslator('de');
const en = createTranslator('en');
const text = (parts: (Node | string | false | null | undefined)[]): string =>
  h('div', {}, ...parts).textContent ?? '';

// The texts leave out the year only while it is the current one.
beforeEach(() => void vi.setSystemTime(NOW));
afterEach(() => void vi.useRealTimers());

describe('texts', () => {
  it('has both languages with the same placeholders', () => {
    for (const [key, [german, english]] of Object.entries(TEXTS)) {
      const names = (value: string): string[] => (value.match(/\{\w+\}/g) ?? []).sort();
      expect(german.trim(), key).not.toBe('');
      expect(names(english), key).toEqual(names(german));
    }
  });

  it('formats numbers, money, temperature and Munich time', () => {
    expect(de.number(1234.56, 1)).toBe('1.234,6');
    expect(de.euro(800)).toMatch(/^8\s€$/);
    expect(en.euro(10240)).toBe('€102.40');
    expect(de.temperature(-3.4)).toBe('−3 °C');
    expect(de.temperature(-0.2)).toBe('0 °C');
    expect(de.dateTime('2026-12-24T20:40:00Z')).toBe('24.12., 21:40');
    expect(de.day('2026-12-24T23:30:00Z')).toBe('25.12.2026');
    expect(de.day('nonsense')).toBe('Zeit unbekannt');
    expect(en.dateTime('')).toBe('time unknown');
    expect(de.t('snow.at')).toBe('Ort: {place}');
  });

  it('compares hours with and without an offset, also in summer time', () => {
    expect(munichHour(new Date('2026-12-25T06:30:00Z'))).toBe('2026-12-25T07');
    expect(munichHour('2026-07-01T06:00:00Z')).toBe('2026-07-01T08');
    expect(munichHour('2026-12-25T07:00')).toBe('2026-12-25T07');
  });
});

describe('dom', () => {
  it('never turns upstream text into HTML', () => {
    const element = h('p', {}, '<img src=x onerror=alert(1)>');
    expect(element.children).toHaveLength(0);
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', '/relative', '', null, undefined])(
    'refuses the address %s',
    (url) => {
      expect(safeUrl(url)).toBeNull();
      expect(externalLink(url, {}, 'x')).toBeNull();
    },
  );

  it('leaves out empty attributes', () => {
    const element = h('input', { attrs: { a: null, b: undefined, c: false, d: true, e: 0 } });
    expect(element.getAttributeNames()).toEqual(['d', 'e']);
  });

  it('keeps the focus on the same control after new content', () => {
    const box = h('div', {}, h('button', { attrs: { 'data-focus': 'a' } }));
    document.body.append(box);
    box.querySelector('button')?.focus();
    replaceContent(box, h('button', { class: 'new', attrs: { 'data-focus': 'a' } }));
    expect(document.activeElement?.className).toBe('new');
    replaceContent(box, null);
    expect(document.activeElement).toBe(document.body);
    box.remove();
  });
});

describe('format', () => {
  it('marks estimates, unknown and zero', () => {
    expect(depthText(de, 35, 'direct')).toBe('35 cm');
    expect(depthText(de, 35, 'trail-report')).toBe('35 cm');
    expect(depthText(de, 35, 'station')).toBe('~35 cm');
    expect(depthText(de, 0, 'model')).toBe('~0 cm');
    expect(depthText(de, null, 'unknown')).toBe('?');
    expect([0, 1, 19, 20, 50, 100, 200].map(depthStep)).toEqual([0, 1, 1, 2, 3, 4, 5]);
  });

  it('never shows an old or a hand-checked status as the status of now', () => {
    const live = destination({ origin: 'live' });
    const view = (change: Partial<Trip>) => statusView(de, trip(change));
    expect(view({ destination: live, statusStale: false })).toMatchObject({
      text: 'laut Eintrag offen',
      icon: 'check',
      tone: 'unknown',
    });
    const edited = (value: 'open' | 'closed') =>
      destination({
        origin: 'live',
        status: observation(value, { observedAt: '2026-12-25T06:00:00Z' }),
      });
    expect(view({ destination: edited('open'), statusStale: false }).text).toBe(
      'laut Eintrag offen (25.12., 07:00)',
    );
    expect(
      view({ destination: edited('closed'), status: 'closed', statusStale: false }),
    ).toMatchObject({ text: 'laut Eintrag geschlossen (25.12., 07:00)', tone: 'closed' });
    expect(view({ destination: live, statusStale: true })).toMatchObject({
      text: 'zuletzt: offen',
      icon: 'question',
    });
    expect(view({ statusStale: false }).text).toBe('zuletzt: offen');
    expect(view({ status: 'closed' })).toMatchObject({ tone: 'closed', icon: 'cross' });
    expect(view({ status: 'unknown' }).text).toBe('Betrieb unbekannt');
  });

  it('tells free, unknown and incomplete prices apart', () => {
    const price = (change: Partial<Trip['price']>): string =>
      priceText(
        en,
        trip({ price: { kind: 'known', minCents: 800, maxCents: 800, lines: [], ...change } }),
      );
    expect(price({ kind: 'free', minCents: 0 })).toBe('free');
    // The page behind a tip says nothing about parking.
    const free: Trip['price'] = { kind: 'free', minCents: 0, maxCents: 0, lines: [] };
    const tip = trip({ price: free, destination: destination({ category: 'local-tip' }) });
    expect(priceText(en, tip)).toBe('sledding free, parking: unknown');
    expect(price({ kind: 'unknown', minCents: null })).toBe('price unknown');
    expect(price({ minCents: null })).toBe('price unknown');
    expect(price({ kind: 'partial' })).toBe('at least €8');
    expect(price({})).toBe('€8');
    expect(price({ maxCents: null })).toBe('€8');
    expect(price({ maxCents: 1150 })).toBe('€8 – €11.50');
  });

  it('describes families and distances', () => {
    expect(familyText(de, { adults: 2, childAges: [6, 9] })).toBe('2 Erwachsene, 2 Kinder (6, 9)');
    expect(familyText(de, { adults: 1, childAges: [6] })).toBe('1 Erwachsener, 1 Kind (6)');
    expect(familyText(de, { adults: 1, childAges: [] })).toBe('1 Erwachsener');
    expect(kmText(de, 6.24)).toBe('6,2');
    expect(kmText(de, 56.4)).toBe('56');
    expect(directionsUrl({ lat: 47.5, lon: 11 })).toContain('destination=47.500000,11.000000');
  });

  it('knows the weather codes', () => {
    const keys = [null, 0, 3, 45, 48, 56, 61, 67, 73, 81, 86, 95, 30].map(
      (c) => weatherView(c).key,
    );
    expect(keys.map((key) => key.slice(4))).toEqual([
      'unknown',
      'clear',
      'cloudy',
      'fog',
      'fog',
      'freezing',
      'rain',
      'freezing',
      'snow',
      'rain',
      'snow',
      'storm',
      'unknown',
    ]);
  });

  it.each([
    [[66, 71, 71], 66],
    [[71, 61, 80], 71],
    [[95, 66, 75], 95],
    [[71, 75, null], 75],
    [[3, 45, 30], 45],
  ])('shows the most dangerous weather of three hours: %o', (codes, expected) => {
    const hourly = codes.map((weatherCode, i) => ({
      time: `2026-12-25T${String(8 + i).padStart(2, '0')}:00`,
      weatherCode,
      temperatureC: null,
      snowfallCm: null,
      rainMm: null,
      snowDepthCm: null,
    }));
    expect(nextDay(weather({ hourly }), NOW)[0]?.weatherCode).toBe(expected);
  });

  it('cuts the next 24 hours into steps of three hours from now on', () => {
    const slots = nextDay(weather(), NOW);
    expect(slots).toHaveLength(8);
    expect(slots[0]).toMatchObject({ hour: '07', weatherCode: 73 });
    expect(slots[0]?.snowfallCm).toBeCloseTo(1.2);
    const empty = { temperatureC: null, snowfallCm: null, rainMm: null, snowDepthCm: null };
    expect(
      nextDay(
        weather({ hourly: [{ time: '2026-12-25T08:00', weatherCode: null, ...empty }] }),
        NOW,
      ),
    ).toEqual([
      { hour: '08', temperatureC: null, snowfallCm: null, rainMm: null, weatherCode: null },
    ]);
    expect(nextDay(weather({ hourly: [] }), NOW)).toEqual([]);
  });
});

describe('settings', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('repairs anything that was stored', () => {
    expect(sanitize('x')).toEqual(defaultSettings());
    expect(sanitize({ filters: 1, family: 2, layers: null })).toEqual(defaultSettings());
    const repaired = sanitize({
      lang: 'xx',
      snowfall: false,
      family: { adults: 99, childAges: [3, 'x', 40] },
      filters: { minSnowCm: -5, countries: ['AT', 'XX'], maxPriceCents: -1, maxDistanceKm: 80 },
      favourites: ['a', 1],
    });
    expect(repaired).toMatchObject({
      lang: 'de',
      snowfall: false,
      family: { adults: 9, childAges: [3, 6, 17] },
      filters: { minSnowCm: 0, countries: ['AT'], maxPriceCents: null, maxDistanceKm: 80 },
      favourites: ['a'],
    });
  });

  it('stores and loads, and survives damaged or denied storage', () => {
    const settings = { ...defaultSettings(), theme: 'dark' as const, sort: 'snow' as const };
    settingsStore.save(settings);
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(loadSettings()).toEqual(settings);
    localStorage.setItem(SETTINGS_KEY, '{');
    expect(loadSettings().sort).toBe('recommended');
    const deny = (): never => {
      throw new Error('denied');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(deny);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(deny);
    expect(loadSettings()).toEqual(defaultSettings());
    expect(() => settingsStore.save(settings)).not.toThrow();
  });

  it.each(LANGS)('puts view, layers, filters and language %s into the address and back', (lang) => {
    const settings = sanitize({
      lang,
      sort: 'price',
      layers: { destinations: false, stations: true, empty: true, snow: false, weather: true },
      filters: {
        minSnowCm: 35,
        snowMode: 'estimated',
        openOnly: false,
        freshSnow: true,
        maxPriceCents: 2000,
        maxDistanceKm: 80,
        countries: ['DE', 'IT'],
        kind: 'hill',
        access: 'walk',
        cost: 'free',
        category: 'local-tip',
        smallChildren: true,
        recommended: true,
      },
    });
    const hash = encodeUrl(settings, { lat: 47.5, lon: 11.25, zoom: 9 }, 'a&b');
    const back = decodeUrl(`#${hash}`, { ...defaultSettings(), favourites: ['x'] });
    expect(back.settings).toEqual({ ...settings, favourites: ['x'] });
    expect(back.view).toEqual({ lat: 47.5, lon: 11.25, zoom: 9 });
    expect(back.place).toBe('a&b');
  });

  it('keeps the meaning of old links and old settings without a snow map', () => {
    const on = { ...defaultSettings(), layers: { ...defaultSettings().layers, snow: true } };
    const layersOf = (layers: string): unknown =>
      decodeUrl(`#map=8/47.5/11.5${layers}`, on).settings.layers;
    const all = { destinations: true, stations: true, empty: true, snow: false, weather: false };
    expect(layersOf('&layers=dse')).toEqual(all);
    expect(layersOf('')).toEqual({ ...all, empty: false });
    expect(layersOf('&layers=dsen')).toEqual({ ...all, snow: true });
    expect(layersOf('&layers=dsew')).toEqual({ ...all, weather: true });
    // Two coloured layers would hide each other: the snow map wins.
    expect(layersOf('&layers=dsenw')).toEqual({ ...all, snow: true });
    expect(sanitize({ layers: { stations: false } }).layers).toEqual({
      ...all,
      stations: false,
      empty: false,
    });
  });

  it('can share empty layers and countries', () => {
    const settings = sanitize({
      filters: { countries: [] },
      layers: { destinations: false, stations: false },
    });
    const back = decodeUrl(encodeUrl(settings, START_VIEW, null), defaultSettings());
    expect(back.settings).toEqual(settings);
  });

  it('keeps the stored settings without an address and ignores a wrong view', () => {
    const stored = { ...defaultSettings(), sort: 'snow' as const };
    expect(decodeUrl('', stored)).toEqual({ settings: stored, view: null, place: null });
    expect(decodeUrl('#map=8/47/11&lang=xx', { ...stored, lang: 'fr' }).settings.lang).toBe('de');
    expect(decodeUrl('#map=8/x/11', stored).view).toBeNull();
    expect(decodeUrl('#map=8', stored).view).toBeNull();
    expect(decodeUrl('#map=8/95/11', stored).view).toBeNull();
    expect(decodeUrl('#map=99/47/11&snow=', stored)).toMatchObject({
      view: { zoom: 18 },
      settings: { filters: { minSnowCm: 20 } },
    });
  });
});

describe('detail', () => {
  const actions = {
    back: vi.fn(),
    favourite: vi.fn(),
    compare: vi.fn(),
    measure: vi.fn(),
    showOnMap: vi.fn(),
  };
  const detail = (change: Partial<Trip>, lang: Lang = 'de'): HTMLElement =>
    h(
      'div',
      {},
      ...renderDetail(
        {
          tr: createTranslator(lang),
          settings: defaultSettings(),
          trip: trip(change),
          originName: 'X',
          comparing: false,
          now: NOW,
        },
        actions,
      ),
    );

  it('REQ-024: shows only the day of a report without a time of day', () => {
    const status = observation('closed' as const, { observedAt: '2026-12-10' });
    const line = detail({ destination: destination({ status }) }).textContent;
    expect(line).toContain('Stand 10.12.2026 Quelle');
  });

  it('shows evidence, time, price lines, weather and rain', () => {
    const page = detail({}).textContent ?? '';
    for (const part of [
      '~35 cm',
      'geschätzt: nächste Messstation',
      'Stand 25.12., 07:00',
      '1 × Parken (nötig)',
      'Tagesticket',
      'Regen erwartet',
      'gefühlt −8 °C',
      '72 h: ?',
      'Stirnlampe',
      '45 Minuten',
      'Laut Betreiber',
      'veraltet',
      'Quelle geprüft am 24.12.2026',
    ])
      expect(page).toContain(part);
  });

  it('shows unknown as unknown and leaves out empty rows', () => {
    const page = detail({
      destination: destination({
        website: 'javascript:alert(1)',
        webcamUrl: null,
        lengthM: null,
        ascentMinutes: null,
        elevationGainM: null,
        minAge: 4,
        parking: null,
        openingHours: null,
        hints: null,
        ownSledAllowed: observation<boolean>(null),
        familySuitable: observation(false),
        status: observation('open', { observedAt: '2026-12-25T05:00:00Z' }),
      }),
      status: 'unknown',
      reasons: [],
      weather: null,
      snow: {
        depthCm: null,
        evidence: 'unknown',
        observedAt: null,
        sourceUrl: null,
        sourceName: null,
        nearby: null,
        stale: false,
      },
      price: {
        kind: 'partial',
        minCents: 500,
        maxCents: null,
        lines: [{ product: 'toll', amountCents: 500, count: 1, required: false }],
      },
    });
    expect(page.querySelector('[data-testid="website"]')).toBeNull();
    expect(page.textContent).toContain('Schneehöhe unbekannt');
    expect(page.textContent).toContain('Wetter unbekannt');
    expect(page.textContent).toContain('Nicht alle Kosten sind bekannt');
    expect(page.textContent).toContain('freiwillig');
    expect(page.textContent).toContain('Mindestalter4 Jahre');
    expect(page.textContent).not.toContain('Öffnungszeiten');
  });

  it('names the place of a value from the hill and marks old snow', () => {
    const own = destination({
      snow: observation({ depthCm: 40, location: 'Talstation' }, { evidence: 'direct' }),
    });
    const page = detail({
      destination: own,
      snow: {
        ...trip().snow,
        depthCm: 40,
        evidence: 'direct',
        observedAt: null,
        sourceName: 'Talstation',
        nearby: null,
        stale: true,
      },
    });
    expect(page.textContent).toContain('Ort: Talstation · Zeit unbekannt');
    const tags = [...page.querySelectorAll('.stale')].map((tag) => tag.textContent);
    expect(tags).toEqual(['veraltet', 'Zeit unbekannt']);
    // The same depth at a station or in the model does not belong to the hill.
    const station = detail({ destination: own, snow: { ...trip().snow, depthCm: 40 } });
    expect(station.textContent).not.toContain('Ort:');
    const model = detail({
      destination: own,
      snow: { ...trip().snow, depthCm: 40, evidence: 'model', nearby: null },
    });
    expect(model.textContent).not.toContain('Ort:');
  });

  it('names the price at the top without a guess', () => {
    const top = (price: Partial<Trip['price']>, category: 'official' | 'local-tip' = 'official') =>
      detail({
        destination: destination({ category }),
        price: { ...trip().price, ...price },
      })
        .querySelector('[data-testid="detail-price"]')
        ?.textContent?.replace(/\s/gu, ' ');
    const family = 'für 2 Erwachsene, 2 Kinder (6, 9)';
    expect(top({})).toBe(`8 € – 11 €${family}`);
    expect(top({ kind: 'partial', minCents: 500 })).toBe(`mindestens 5 €${family}`);
    expect(top({ kind: 'unknown', minCents: null })).toBe(`Preis unbekannt${family}`);
    expect(top({ kind: 'free' })).toBe(`kostenlos${family}`);
    expect(top({ kind: 'free' }, 'local-tip')).toBe(`Rodeln kostenlos, Parken: unbekannt${family}`);
  });

  it('marks a price that was checked more than 30 days ago', () => {
    const tags = (fetchedAt: string, change: Partial<Trip> = {}): number =>
      detail({
        destination: destination({ tariffs: observation([], { fetchedAt }) }),
        statusStale: false,
        ...change,
      }).querySelectorAll('.stale').length;
    expect(tags('2026-12-24T12:00:00Z')).toBe(0);
    // Both at the top and beside the lines of the price.
    expect(tags('2026-11-20T12:00:00Z')).toBe(2);
    const unknown = { kind: 'unknown', minCents: null, maxCents: null, lines: [] } as const;
    expect(tags('2026-11-20T12:00:00Z', { price: { ...unknown, lines: [] } })).toBe(0);
  });

  it('does not show an old forecast as the weather of now', () => {
    const notice = 'Alte Vorhersage';
    expect(detail({}).textContent).not.toContain(notice);
    const page = detail({ weather: weather({ fetchedAt: '2026-12-24T19:30:00Z' }) });
    expect(page.textContent).toContain('Alte Vorhersage von 24.12., 20:30');
    expect(page.querySelector('.weather-now')?.textContent).toContain('−3 °C');
  });

  it.each([
    [-120, '120 m tiefer'],
    [0, 'gleicher Höhe'],
    [null, 'km entfernt'],
  ])('compares the height of the station: %s', (elevationDiffM, expected) => {
    const nearby = { station: station({ depthCm: null }), distanceKm: 3, elevationDiffM };
    const page = detail({ snow: { ...trip().snow, nearby } });
    expect(page.querySelector('[data-testid="nearby"]')?.textContent).toContain(expected);
    expect(page.textContent).toContain('kein Messwert');
  });

  it('copes with weather that has gaps', () => {
    const page = detail({
      weather: weather({
        current: {
          time: '',
          temperatureC: null,
          feelsLikeC: null,
          windKmh: null,
          gustKmh: null,
          weatherCode: null,
          snowDepthCm: null,
          snowfallCm: null,
        },
        hourly: [
          {
            time: '2026-12-25T09:00',
            temperatureC: null,
            snowfallCm: null,
            rainMm: null,
            snowDepthCm: null,
            weatherCode: null,
          },
        ],
      }),
    });
    expect(page.querySelector('.weather-now')?.textContent).toBe('unbekannt');
    expect(page.querySelector('.strip')?.textContent).toContain('?');
    expect(detail({ weather: weather({ hourly: [] }) }).querySelector('.strip')).toBeNull();
  });

  it.each([
    [{ snowfallCm: null, rainMm: null }, '?'],
    [{ snowfallCm: 0, rainMm: null }, '?'],
    [{ snowfallCm: 0, rainMm: 0 }, '·'],
    [{ snowfallCm: 0.1, rainMm: 3 }, '0,3 cm + 9 mm'],
  ])('tells unknown, dry and both kinds apart: %j', (water, words) => {
    const { hourly } = weather();
    const page = detail({
      weather: weather({ hourly: hourly.map((hour) => ({ ...hour, ...water })) }),
    });
    expect(page.querySelector('.strip-water')?.textContent).toBe(words);
  });

  it('shows a station with and without values', () => {
    const popup = (change: Partial<Station>): string =>
      text(renderStation(de, station(change), vi.fn(), NOW));
    expect(popup({})).toContain('+4 / −2 / ? cm');
    expect(popup({})).not.toContain('veraltet');
    expect(popup({ observedAt: '2026-12-21T09:00:00Z' })).toContain('63 cmveraltet');
    expect(popup({ observedAt: null })).toContain('63 cmZeit unbekannt');
    expect(popup({ depthCm: 0 })).toContain('0 cm');
    const empty = popup({
      depthCm: null,
      change24hCm: null,
      change48hCm: null,
      temperatureC: null,
      windKmh: null,
      observedAt: null,
      location: { lat: 47, lon: 11, elevationM: null },
      kind: 'reported',
    });
    expect(empty).toContain('kein Messwert');
    expect(empty).toContain('Zeit unbekannt');
    expect(empty).not.toContain('Temperatur');
  });
});

describe('markers', () => {
  const html = ({ options }: DivIcon): string => (options.html as HTMLElement).textContent ?? '';

  it('gives old and undated stations another look and a word', () => {
    const look = (observedAt: string | null, depthCm: number | null = 80) => {
      const icon = stationIcon(de, station({ observedAt, depthCm }), false, NOW);
      return [icon.options.className, html(icon)];
    };
    expect(look('2026-12-24T07:00:00Z')).toEqual(['station', '80Schneestation Musterstein: 80 cm']);
    expect(look('2026-12-12T07:00:00Z')).toEqual([
      'station is-stale',
      '80Schneestation Musterstein: 80 cm, veraltet',
    ]);
    expect(look(null)).toEqual([
      'station is-stale',
      '80Schneestation Musterstein: 80 cm, Zeit unbekannt',
    ]);
    // Without a reading there is nothing that could be old.
    expect(look(null, null)[0]).toBe('station');
    expect(stationDepth(en, station({ depthCm: null }))).toBe('no reading');
    expect(stationIcon(de, station(), true, NOW).options.className).toBe('station is-selected');
  });

  it('marks a place with an old snow value', () => {
    const none = { selected: false, passes: false, favourite: false };
    const look = (observedAt: string | null, stale: boolean) => {
      const snow = { ...trip().snow, observedAt, stale };
      const icon = destinationIcon(de, trip({ snow }), none);
      return [icon.options.className?.includes('is-stale'), html(icon)];
    };
    expect(look('2026-12-25T06:00:00Z', false)).toEqual([
      false,
      '~35 cmRodelplatz Muster-Alm: Schnee ~35 cm, zuletzt: offen',
    ]);
    expect(look('2026-12-20T06:00:00Z', true)).toEqual([
      true,
      '~35 cmRodelplatz Muster-Alm: Schnee ~35 cm, veraltet, zuletzt: offen',
    ]);
    expect(look(null, true)[1]).toContain('~35 cm, Zeit unbekannt, zuletzt');
  });
});

describe('other parts', () => {
  it('lists the cards with gaps in the data', () => {
    const list = text(
      renderList(
        {
          tr: de,
          settings: defaultSettings(),
          originName: 'X',
          selectedId: 'muster-alm',
          loading: false,
          now: NOW,
          updated: '',
          paging: { shown: 30 },
          trips: [
            trip({
              snow: { ...trip().snow, stale: true },
              weather: weather({
                snowingNow: false,
                freshSnow24hCm: null,
                current: { ...weather().current, temperatureC: null },
              }),
            }),
          ],
        },
        {
          select: vi.fn(),
          favourite: vi.fn(),
          openFilters: vi.fn(),
          startPoint: vi.fn(),
          filters: vi.fn(),
          sort: vi.fn(),
          onlyFavourites: vi.fn(),
        },
      ),
    );
    expect(list).toContain('veraltet');
    expect(list).toContain('Schneefall');
  });

  it('shows the state of the sources and of the worker', () => {
    const page = text(renderSources(de, snapshot()));
    expect(page).toContain('Web Worker aktiv');
    expect(page).toContain('letzter Lauf 184 ms');
    expect(page).toContain('Antwort dauerte zu lange');
    expect(page).toContain('noch nie geladen');
    const plain = text(
      renderSources(
        en,
        snapshot({
          worker: { mode: 'main-thread', messages: 0, lastRunMs: null },
          sources: [source({ url: '', licenceUrl: '' })],
        }),
      ),
    );
    expect(plain).toContain('fallback');
    expect(plain).toContain('no run yet');
    expect(text(renderSources(de, snapshot({ sources: [] })))).toContain('Noch keine Quelle');
  });

  it('compares places with gaps in the data', () => {
    const gaps = weather({ current: { ...weather().current, temperatureC: null } });
    const page = text(
      renderCompare(de, [
        trip(),
        trip({ weather: null, destination: destination({ lengthM: null, parking: null }) }),
        trip({ weather: gaps }),
      ]),
    );
    expect(page).toContain('−3 °C, Schneefall');
    expect(page).toContain('Wetter unbekannt');
  });

  it('names the page behind each link of the comparison', () => {
    const links = (category: 'official' | 'local-tip'): (string | null)[] =>
      [
        ...h(
          'div',
          {},
          ...renderCompare(de, [trip({ destination: destination({ category }) })]),
        ).querySelectorAll('a'),
      ].map((link) => link.textContent);
    expect(links('official')[0]).toContain('Offizielle Webseite');
    expect(links('local-tip')[0]).not.toContain('Offizielle');
  });

  it('marks old values in the comparison', () => {
    const tags = (change: Partial<Trip>): (string | null)[] =>
      [...h('div', {}, ...renderCompare(de, [trip(change)], NOW)).querySelectorAll('.stale')].map(
        (tag) => tag.textContent,
      );
    expect(tags({})).toEqual([]);
    expect(tags({ snow: { ...trip().snow, stale: true } })).toEqual(['veraltet']);
    expect(tags({ snow: { ...trip().snow, observedAt: null, stale: true } })).toEqual([
      'Zeit unbekannt',
    ]);
    const old = '2026-11-20T12:00:00Z';
    expect(
      tags({
        weather: weather({ fetchedAt: '2026-12-24T19:30:00Z' }),
        destination: destination({ tariffs: observation([], { fetchedAt: old }) }),
      }),
    ).toEqual(['veraltet', 'veraltet']);
  });

  it('writes each filter', () => {
    const filters = vi.fn();
    const family = vi.fn();
    const settings = sanitize({ filters: { maxDistanceKm: 77 } });
    const form = h('form', {}, ...renderFilters(de, settings, { filters, family }));
    document.body.append(form);
    const field = <T extends Element>(selector: string): T => form.querySelector(selector) as T;
    const change = (selector: string, value: string): void => {
      const element = field<HTMLSelectElement>(selector);
      element.value = value;
      element.dispatchEvent(new Event('change'));
    };
    expect(field<HTMLSelectElement>('[data-testid=filter-distance]').value).toBe('77');
    change('[data-testid=filter-distance]', '');
    expect(filters).toHaveBeenLastCalledWith({ maxDistanceKm: null });
    change('[data-testid=filter-price]', '2000');
    expect(filters).toHaveBeenLastCalledWith({ maxPriceCents: 2000 });
    const press = (selector: string): void => field<HTMLElement>(selector).click();
    press('input[value=estimated]');
    expect(filters).toHaveBeenLastCalledWith({ snowMode: 'estimated' });
    press('[data-testid=filter-openOnly]');
    expect(filters).toHaveBeenLastCalledWith({ openOnly: false });
    press('[data-testid=filter-country-AT]');
    press('[data-testid=filter-country-IT]');
    expect(filters).toHaveBeenLastCalledWith({ countries: ['DE'] });
    press('[data-testid=filter-country-AT]');
    expect(filters).toHaveBeenLastCalledWith({ countries: ['DE', 'AT'] });
    press('input[value=hill]');
    expect(filters).toHaveBeenLastCalledWith({ kind: 'hill' });
    press('input[value=lift]');
    expect(filters).toHaveBeenLastCalledWith({ access: 'lift' });
    press('[data-testid=adults-more]');
    press('[data-testid=add-child]');
    expect(family).toHaveBeenLastCalledWith({ adults: 3, childAges: [6, 9, 6] });
    change('[data-testid=child-age]', '4');
    press('[data-testid=remove-child]');
    expect(family).toHaveBeenLastCalledWith({ adults: 3, childAges: [9, 6] });
    press('[data-testid=adults-less]');
    expect(family).toHaveBeenLastCalledWith({ adults: 2, childAges: [9, 6] });
  });

  it('has one to five release notes in both languages', () => {
    for (const { notes } of RELEASES) {
      expect(notes.de.length).toBeGreaterThan(0);
      expect(notes.de.length).toBeLessThan(6);
      expect(notes.en).toHaveLength(notes.de.length);
    }
  });
});
