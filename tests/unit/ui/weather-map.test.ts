// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Place } from '../../../src/contract/types';
import {
  GRID,
  type Cell,
  type ForecastHour,
  type PointForecast,
} from '../../../src/domain/weather-map';
import type { ForecastError, Outcome } from '../../../src/map/weather-source';
import { defaultSettings, SETTINGS_KEY } from '../../../src/ui/settings';
import { NOW, station } from '../../fixtures/ui/fixture';
import { MapView } from '../../../src/map/map-view';
import { byId, click, media, polyfill, start, type Harness } from './setup';

const COUNT = GRID.columns * GRID.rows;
const HOUR = 3_600_000;

/** The layer and the downloads have tests of their own. Here they only write down the wishes. */
const fake = vi.hoisted(() => ({
  on: false,
  cells: [] as unknown[],
  words: (m: number): string => String(m),
  view: 'weather',
  grids: 0,
  points: [] as unknown[],
  grid: null as unknown,
  point: null as unknown,
  forgotten: 0,
  disposed: false,
}));
vi.mock('../../../src/map/weather-layer', async (original) => ({
  ...(await original<object>()),
  WeatherLayer: class {
    addTo(): void {
      fake.on = true;
    }
    remove(): void {
      fake.on = false;
    }
    show(cells: unknown[], words: (m: number) => string): void {
      fake.cells = cells;
      fake.words = words;
      fake.view = 'weather';
    }
    showValues(view: string, values: unknown[], words: (m: number) => string): void {
      Object.assign(fake, { view, cells: values, words });
    }
  },
}));
vi.mock('../../../src/map/weather-source', () => ({
  createWeatherSource: () => ({
    grid: () => {
      fake.grids += 1;
      return Promise.resolve(fake.grid);
    },
    point: (place: unknown) => {
      fake.points.push(place);
      return Promise.resolve(fake.point);
    },
    forget: () => (fake.forgotten += 1),
    dispose: () => (fake.disposed = true),
  }),
}));

/** It is Friday, 07:30 in Munich. */
const hours = (change: Partial<ForecastHour>, from = '2026-12-24T23:00:00Z'): ForecastHour[] =>
  Array.from({ length: 72 }, (_, i) => ({
    time: Date.parse(from) + i * HOUR,
    waterMm: 1,
    rainMm: 0.4,
    snowCm: 0.2,
    temperatureC: -1.4,
    snowLineM: 1234,
    gustKmh: 41.6,
    ...change,
  }));
const forecast = (change: Partial<ForecastHour> = {}, elevationM: number | null = 800) =>
  ({ elevationM, hours: hours(change) }) satisfies PointForecast;
const good = <T>(data: T, fetchedAt = NOW.getTime()): Outcome<T> => ({ ok: true, data, fetchedAt });
const bad = (error: ForecastError): Outcome<never> => ({ ok: false, error });
const gridOf = (...first: PointForecast[]): PointForecast[] => [
  ...first,
  ...Array<PointForecast>(COUNT - first.length).fill(forecast({ waterMm: 0 })),
];

let page: Harness | null = null;
let now = NOW;
const run = (): Harness => {
  page = start({ now: () => now });
  return page;
};
const later = (): Promise<unknown> => vi.advanceTimersByTimeAsync(20);
const pressed = (id = 'weather-map'): string | null => byId(id).getAttribute('aria-pressed');
const slider = (): HTMLInputElement => byId<HTMLInputElement>('weather-time');
const key = (): string => byId('weather-key').textContent;
const popup = (): string => document.querySelector('.leaflet-popup-content')?.textContent ?? '';
const kinds = (): string[] => (fake.cells as Cell[]).map(({ kind }) => kind);
const stored = (): unknown =>
  (JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as { layers?: unknown }).layers;
async function switchOn(): Promise<void> {
  click('weather-map');
  await later();
}
/** A link shows the layer without touching the list. A switch makes the list small. */
async function openWithLink(): Promise<Harness> {
  history.replaceState(null, '', '#map=9/47.5/11.5&layers=dw');
  const harness = run();
  await later();
  return harness;
}
const sheet = (): string | undefined => document.body.dataset['sheet'];
async function tap(): Promise<string> {
  page?.app.map.map.fire('click', { latlng: { lat: 47.6, lng: 11.7 } });
  await later();
  return popup();
}
function slide(value: number): void {
  slider().value = String(value);
  slider().dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  polyfill();
  localStorage.clear();
  history.replaceState(null, '', '#');
  media.clear();
  media.set('(prefers-reduced-motion: reduce)', true);
  now = NOW;
  Object.assign(fake, {
    on: false,
    cells: [],
    grids: 0,
    points: [],
    forgotten: 0,
    disposed: false,
  });
  fake.grid = good(gridOf(forecast()));
  fake.point = good(forecast());
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
});

describe('switch of the weather', () => {
  it('is off at first and downloads nothing then', async () => {
    run().emit({});
    await later();
    expect(pressed()).toBe('false');
    expect(fake).toMatchObject({ on: false, grids: 0, points: [] });
    expect(byId('weather-key').hidden).toBe(true);
    expect(byId('weather-legend').hidden).toBe(true);
    expect(await tap()).toBe('');
    expect(fake.points).toEqual([]);
  });

  it('works on the map and in the legend, is kept and is part of the link', async () => {
    run();
    await switchOn();
    expect(pressed()).toBe('true');
    expect(fake).toMatchObject({ on: true, grids: 1 });
    expect(byId<HTMLInputElement>('layer-weather').checked).toBe(true);
    expect(stored()).toEqual({ snow: false, weather: true });
    expect(location.hash).toMatch(/layers=\w*w/);
    byId('layer-weather').click();
    expect(pressed()).toBe('false');
    expect(fake.on).toBe(false);
    expect(byId('weather-key').hidden).toBe(true);
    expect(stored()).toEqual({ snow: false, weather: false });
    expect(location.hash).not.toMatch(/layers=\w*w/);
  });

  it('is on at the start with a link', async () => {
    history.replaceState(null, '', '#map=6/47.5/11.5&layers=dsw');
    const { app } = run();
    await later();
    expect(fake).toMatchObject({ on: true, grids: 1 });
    expect(app.map.view().zoom).toBe(6);
  });

  it('switches the snow map off, and the other way round', async () => {
    run();
    click('snow-map');
    await switchOn();
    expect([pressed(), pressed('snow-map')]).toEqual(['true', 'false']);
    expect(byId<HTMLInputElement>('layer-snow').checked).toBe(false);
    expect(byId('snow-key').hidden).toBe(true);
    click('snow-map');
    expect([pressed(), pressed('snow-map')]).toEqual(['false', 'true']);
    expect(byId<HTMLInputElement>('layer-weather').checked).toBe(false);
    expect(fake.on).toBe(false);
    expect(stored()).toEqual({ snow: true, weather: false });
  });

  it('never changes the list', async () => {
    run();
    const cards = (): (string | null)[] =>
      [...document.querySelectorAll('[data-testid=card]')].map((card) => card.textContent);
    const before = cards();
    await switchOn();
    expect(cards()).toEqual(before);
  });
});

describe('time of the weather', () => {
  it('starts with the hour that runs now and names each hour in words', async () => {
    run();
    await switchOn();
    expect(key()).toContain('Fr 8 Uhr');
    expect(key()).toContain('Vorhersage, Modell');
    expect(slider().max).toBe('47');
    expect(slider().getAttribute('aria-label')).toBe('Stunde der Vorhersage');
    slide(30);
    expect(key()).toContain('Sa 14 Uhr');
    expect(slider().getAttribute('aria-valuetext')).toMatch(/^Sa 14 Uhr\. Schnee ab etwa 1\.200 m/);
  });

  it('has quick steps', async () => {
    run();
    await switchOn();
    click('weather-today');
    expect(key()).toContain('Fr 14 Uhr');
    expect(byId('weather-today').getAttribute('aria-pressed')).toBe('true');
    click('weather-morning');
    expect(key()).toContain('Sa 10 Uhr');
    expect(slider().value).toBe('26');
    expect(byId('weather-today').getAttribute('aria-pressed')).toBe('false');
    click('weather-afternoon');
    expect(key()).toContain('Sa 14 Uhr');
  });

  it('keeps the chosen hour when new data arrives, and leaves the past', async () => {
    const { emit } = run();
    await switchOn();
    click('weather-today');
    emit({ loading: true });
    expect(key()).toContain('Fr 14 Uhr');
    now = new Date('2026-12-25T15:10:00Z');
    emit({ loading: false });
    await later();
    expect(key()).toContain('Fr 17 Uhr');
    expect(slider().value).toBe('0');
  });

  it('paints the chosen hour', async () => {
    const wet = forecast({ waterMm: 0 });
    wet.hours[31 + 6] = { ...(wet.hours[31 + 6] as ForecastHour), waterMm: 3, snowLineM: 400 };
    fake.grid = good(gridOf(wet));
    run();
    await switchOn();
    expect(new Set(kinds())).toEqual(new Set(['dry']));
    expect(key()).toContain('weder Regen noch Schnee');
    // Index 0 is 8 h today, so 30 is 14 h tomorrow, the entry of 13:00 UTC.
    slide(30);
    expect(kinds()[0]).toBe('dry');
    slide(29);
    expect(kinds()[0]).toBe('snow');
    expect(key()).not.toContain('weder Regen');
    expect(key()).not.toContain('Schnee ab etwa');
  });

  it('gives the lowest and the highest snow line of the wet fields', async () => {
    fake.grid = good(gridOf(forecast({ snowLineM: 1240 }), forecast({ snowLineM: 1660 })));
    run();
    await switchOn();
    expect(key()).toContain('Schnee ab etwa 1.200–1.700 m');
    expect(fake.words(1200)).toBe('ab 1.200 m');
  });
});

describe('sentence about the hour', () => {
  const dry = forecast({ waterMm: 0 });
  const rain = forecast({ snowLineM: 5000, snowCm: 0 });
  const snow = forecast({ snowLineM: -500 });
  const unknown = forecast({ waterMm: null });
  const fill = (rest: PointForecast, ...first: PointForecast[]): PointForecast[] => [
    ...first,
    ...Array<PointForecast>(COUNT - first.length).fill(rest),
  ];
  it.each([
    ['only rain', fill(dry, rain), 'Regen in allen Höhen.'],
    ['only snow', fill(dry, snow), 'Schnee bis in die Täler.'],
    ['rain here and snow there', fill(dry, rain, snow), 'Je nach Feld Regen oder Schnee.'],
    ['nothing known', fill(unknown), 'Für diese Stunde gibt es keine Angabe.'],
    ['dry or unknown', fill(dry, unknown), 'Trocken, wo es Angaben gibt.'],
    ['dry', fill(dry), 'weder Regen noch Schnee'],
    ['rain or unknown', fill(unknown, rain), 'Regen in allen Höhen. Teils keine Angabe.'],
    ['snow or unknown', fill(unknown, snow), 'Schnee bis in die Täler. Teils keine Angabe.'],
    ['a snow line or unknown', fill(unknown, forecast()), 'm Höhe. Teils keine Angabe.'],
  ])('%s', async (_name, points, words) => {
    fake.grid = good(points);
    run();
    await switchOn();
    expect(document.querySelector('.weather-status')?.textContent).toContain(words);
    expect(slider().getAttribute('aria-valuetext')).toContain(words);
  });
});

describe('clock and age', () => {
  it('says that no hour is left instead of loading for ever', async () => {
    now = new Date(NOW.getTime() + 5 * 24 * HOUR);
    fake.grid = good(gridOf(forecast()), now.getTime());
    run();
    await switchOn();
    expect(key()).toContain('Für diese Stunde gibt es keine Angabe.');
    expect(key()).not.toContain('lädt noch');
  });

  it('asks again for an open window when its forecast is older than an hour', async () => {
    const { emit } = run();
    await switchOn();
    await tap();
    expect(fake.points).toHaveLength(1);
    now = new Date(NOW.getTime() + 59 * 60_000);
    emit({});
    await later();
    expect(fake.points).toHaveLength(1);
    now = new Date(NOW.getTime() + 61 * 60_000);
    emit({});
    await later();
    expect(fake.points).toHaveLength(2);
    emit({});
    await later();
    expect(fake.points).toHaveLength(2);
  });

  it('keeps the old numbers of an open window when the repeat fails, for twelve hours', async () => {
    const { emit } = run();
    await switchOn();
    const numbers = await tap();
    fake.point = bad('offline');
    const at = async (minutes: number): Promise<string> => {
      now = new Date(NOW.getTime() + minutes * 60_000);
      emit({});
      await later();
      return popup();
    };
    expect(numbers).toContain('07:30');
    expect(await at(61)).toContain('07:30');
    expect(fake.points).toHaveLength(2);
    // Not with every new reading.
    await at(70);
    expect(fake.points).toHaveLength(2);
    expect(await at(80)).toContain('07:30');
    expect(fake.points).toHaveLength(3);
    expect(await at(13 * 60)).toContain('Internet');
    const failed = fake.points.length;
    await at(13 * 60 + 30);
    expect(fake.points).toHaveLength(failed);
    await at(14 * 60 + 1);
    expect(fake.points).toHaveLength(failed + 1);
  });

  it('follows the clock between two refreshes', async () => {
    run();
    await switchOn();
    const before = byId('weather-hour').textContent;
    now = new Date(NOW.getTime() + HOUR);
    await tap();
    const after = byId('weather-hour').textContent;
    expect(after).not.toBe(before);
    now = new Date(NOW.getTime() + 2 * HOUR);
    slide(0);
    expect(byId('weather-hour').textContent).not.toBe(after);
  });
});

describe('other views (REQ-090)', () => {
  const view = (): HTMLSelectElement => byId<HTMLSelectElement>('weather-view');
  async function choose(name: string): Promise<void> {
    view().value = name;
    view().dispatchEvent(new Event('change', { bubbles: true }));
    await later();
  }
  const status = (): string => document.querySelector('.weather-status')?.textContent ?? '';
  const signs = (): string[] =>
    [...document.querySelectorAll('.weather-signs li')].map((sign) => sign.textContent);

  it('adds up the new snow from now to the chosen hour', async () => {
    fake.grid = good(gridOf(forecast({ snowCm: 1 }), forecast({ snowCm: null })));
    run();
    await switchOn();
    expect(view().value).toBe('weather');
    await choose('fresh');
    expect(fake.view).toBe('fresh');
    expect(fake.cells.slice(0, 3)).toEqual([1, null, 0]);
    slide(9);
    expect(fake.cells.slice(0, 3)).toEqual([10, null, 2]);
    expect(fake.words(10)).toBe('10 cm');
    expect(status()).toBe(
      'Vorhersage, Modell. Neuschnee von jetzt bis dahin: 2 cm bis 10 cm. Teils keine Angabe.',
    );
    expect(slider().getAttribute('aria-valuetext')).toContain('Neuschnee von jetzt bis dahin');
    expect(signs()).toEqual([
      'unter 1 cm',
      'ab 1 cm',
      'ab 5 cm',
      'ab 10 cm',
      'ab 20 cm',
      'keine Angabe',
    ]);
    expect(byId('weather-legend').textContent).toContain('nicht die Schneehöhe');
    expect(fake.grids).toBe(1);
    expect(await tap()).toMatch(/Neuschnee 0,2 cm.*Neuschnee von jetzt bis dahin: 2 cm\./s);
  });

  it('gives the same number twice in the window of the first hour, and "?" for the unknown', async () => {
    fake.point = good(forecast({ snowCm: 0.4 }));
    run();
    await switchOn();
    await choose('fresh');
    expect(await tap()).toMatch(/Neuschnee 0,4 cm.*bis dahin: 0,4 cm\./s);
    fake.point = good(forecast({ snowCm: null }));
    expect(await tap()).toContain('bis dahin: ?.');
  });

  it('shows the temperature and the gusts of the hour', async () => {
    fake.grid = good(gridOf(forecast({ temperatureC: -11.6, gustKmh: 91.7 })));
    run();
    await switchOn();
    await choose('temperature');
    expect(fake.cells.slice(0, 2)).toEqual([-12, -1]);
    expect(status()).toContain('Temperatur: −12 °C bis −1 °C.');
    expect(await tap()).not.toContain('Temperatur:');
    await choose('gusts');
    expect(fake.cells.slice(0, 2)).toEqual([92, 42]);
    expect(status()).toContain('Windböen: 42 km/h bis 92 km/h.');
    expect(await tap()).toContain('Windböen: 42 km/h.');
  });

  it('says one number once, and says when nobody knows', async () => {
    fake.grid = good(Array<PointForecast>(COUNT).fill(forecast()));
    fake.point = good(forecast({ gustKmh: null }));
    run();
    await switchOn();
    await choose('gusts');
    expect(status()).toContain('Windböen: 42 km/h.');
    expect(await tap()).toContain('Windböen: ?.');
    page?.app.dispose();
    fake.grid = good(Array<PointForecast>(COUNT).fill(forecast({ gustKmh: null })));
    run();
    await later();
    expect(view().value).toBe('gusts');
    expect(status()).toContain('Für diese Stunde gibt es keine Angabe.');
  });

  it('names a failure in each view', async () => {
    fake.grid = bad('failed');
    run();
    await switchOn();
    await choose('fresh');
    expect(status()).toContain('lädt gerade nicht');
    expect(document.querySelector<HTMLElement>('.weather-signs')?.hidden).toBe(true);
  });

  it('is kept, is part of the link, and leaves an open list alone', async () => {
    const { emit } = run();
    await switchOn();
    expect(location.hash).not.toContain('weather=');
    await choose('temperature');
    expect(location.hash).toContain('weather=temperature');
    const [first] = view().options;
    emit({ loading: true });
    expect(view().options[0]).toBe(first);
    expect(view().value).toBe('temperature');
    click('weather-map');
    expect(location.hash).not.toContain('weather=');
    expect(localStorage.getItem(SETTINGS_KEY)).toContain('"weatherView":"temperature"');
  });

  it.each([
    ['#map=8/47.5/11.5&layers=dsw&weather=gusts', 'gusts'],
    ['#map=8/47.5/11.5&layers=dsw&weather=nonsense', 'weather'],
    ['#map=8/47.5/11.5&layers=dsw', 'weather'],
  ])('reads %s', (hash, expected) => {
    history.replaceState(null, '', hash);
    run();
    expect(view().value).toBe(expected);
  });
});

describe('download of the grid', () => {
  it('shows "no data" while it loads and after a failure, and tries again on request', async () => {
    fake.grid = bad('limit');
    run();
    click('weather-map');
    expect(key()).toContain('lädt noch');
    expect(slider().disabled).toBe(true);
    expect(fake.cells).toEqual([]);
    await later();
    expect(key()).toContain('Der Wetterdienst nimmt gerade keine Anfragen');
    expect(byId('live-region').textContent).toContain('Der Wetterdienst nimmt gerade keine');
    expect(fake.cells).toEqual([]);
    fake.grid = good(gridOf(forecast()));
    byId('weather-retry').focus();
    click('weather-retry');
    await later();
    expect(fake.grids).toBe(2);
    expect(kinds()[0]).toBe('both');
    expect(byId('weather-retry').hidden).toBe(true);
    // The button is gone, so the focus needs a new home.
    expect(document.activeElement).toBe(byId('weather-map'));
  });

  it.each([
    ['offline', 'Ohne Internet'],
    ['failed', 'lädt gerade nicht'],
  ] as const)('names the reason %s', async (error, words) => {
    fake.grid = bad(error);
    run();
    await switchOn();
    expect(key()).toContain(words);
  });

  it('loads again after an hour, and after a failure not with every new reading', async () => {
    const { emit } = run();
    await switchOn();
    emit({ loading: true });
    await later();
    expect(fake.grids).toBe(1);
    fake.grid = bad('failed');
    now = new Date(NOW.getTime() + HOUR + 1000);
    emit({ loading: false });
    await later();
    expect(fake.grids).toBe(2);
    // The old picture stays and says that it is old.
    expect(kinds()[0]).toBe('both');
    expect(key()).toContain('Alte Vorhersage von');
    emit({ loading: true });
    await later();
    expect(fake.grids).toBe(2);
    now = new Date(NOW.getTime() + HOUR + 16 * 60_000);
    emit({ loading: false });
    await later();
    expect(fake.grids).toBe(3);
    now = new Date(NOW.getTime() + 13 * HOUR);
    emit({ loading: true });
    await later();
    expect(fake.cells).toEqual([]);
    expect(key()).toContain('lädt gerade nicht');
  });

  it('does not paint an answer after somebody switched it off', async () => {
    run();
    click('weather-map');
    click('weather-map');
    await later();
    expect(byId('weather-key').hidden).toBe(true);
    expect(fake.on).toBe(false);
    click('weather-map');
    await later();
    // The answer was kept, so there is no second download.
    expect(fake.grids).toBe(1);
    expect(kinds()[0]).toBe('both');
  });

  it('says nothing about a failure after somebody switched it off', async () => {
    fake.grid = bad('offline');
    run();
    click('weather-map');
    click('weather-map');
    await later();
    expect(byId('live-region').textContent).not.toContain('Ohne Internet');
  });

  it('tries again when the connection is back', async () => {
    fake.grid = bad('offline');
    fake.point = bad('offline');
    run();
    window.dispatchEvent(new Event('online'));
    expect(fake.grids).toBe(0);
    await switchOn();
    expect(await tap()).toContain('Ohne Internet');
    fake.grid = good(gridOf(forecast()));
    fake.point = good(forecast());
    window.dispatchEvent(new Event('online'));
    await later();
    expect(fake.grids).toBe(2);
    expect(kinds()[0]).toBe('both');
    expect(popup()).toContain('Regen 0,4 mm');
    // Nothing failed, so there is nothing to do.
    window.dispatchEvent(new Event('online'));
    await later();
    expect([fake.grids, fake.points.length]).toEqual([2, 2]);
    page?.app.dispose();
    page = null;
    fake.grid = bad('offline');
    window.dispatchEvent(new Event('online'));
    expect(fake.grids).toBe(2);
  });

  it('tries once more when the connection came back during a download', async () => {
    fake.grid = bad('offline');
    run();
    click('weather-map');
    window.dispatchEvent(new Event('online'));
    await later();
    // The second one fails as well, and that is the end.
    expect(fake.grids).toBe(2);
    fake.grid = good(gridOf(forecast()));
    window.dispatchEvent(new Event('online'));
    await later();
    fake.point = bad('failed');
    page?.app.map.map.fire('click', { latlng: { lat: 47.6, lng: 11.7 } });
    window.dispatchEvent(new Event('online'));
    await later();
    expect(fake.points).toHaveLength(2);
    // More requests do not help against the limit.
    fake.point = bad('limit');
    page?.app.map.map.fire('click', { latlng: { lat: 47.6, lng: 11.7 } });
    window.dispatchEvent(new Event('online'));
    await later();
    expect(fake.points).toHaveLength(3);
  });

  it('is empty after "clear cache"', async () => {
    run();
    await switchOn();
    click('weather-map');
    click('sources');
    click('clear-cache');
    await later();
    expect(fake.forgotten).toBe(1);
    await switchOn();
    expect(fake.grids).toBe(2);
    // While it shows, the picture stays.
    click('clear-cache');
    await later();
    expect(kinds()[0]).toBe('both');
    expect(fake.grids).toBe(2);
  });

  it('tries again when somebody switches the layer on', async () => {
    fake.grid = bad('failed');
    run();
    await switchOn();
    click('weather-map');
    fake.grid = good(gridOf(forecast()));
    await switchOn();
    expect(fake.grids).toBe(2);
    expect(kinds()[0]).toBe('both');
  });

  it('ignores an answer after the page has gone', async () => {
    run();
    click('weather-map');
    page?.app.dispose();
    page = null;
    await later();
    expect(fake).toMatchObject({ disposed: true, cells: [] });
  });

  it('explains itself in the legend', async () => {
    run();
    await switchOn();
    const text = byId('weather-legend').textContent;
    expect(text).toContain('0,1 · 0,5 · 1 · 2,5 mm');
    expect(text).toContain('mindestens 200 m unter fast allen Tälern');
    expect(text).not.toMatch(/500 m|2\.000 m/);
    expect(text).toContain('28 km');
    expect(text).toContain('etwa 200 m danebenliegen');
    expect(text).toContain('Geladen: 25.12., 07:30');
    expect(key()).toMatch(/Regen.*unten Regen, oben Schnee.*Schnee.*trocken.*keine Angabe/);
  });
});

describe('the list of a phone beside a coloured layer', () => {
  it.each(['weather-map', 'snow-map', 'layer-weather', 'layer-snow'])(
    'gets small with %s, and gets its size back',
    async (id) => {
      run();
      click(id);
      expect(sheet()).toBe('peek');
      click(id);
      expect(sheet()).toBe('half');
      click('sheet-handle');
      expect(sheet()).toBe('full');
      click(id);
      expect(sheet()).toBe('peek');
      click(id);
      expect(sheet()).toBe('full');
      await later();
    },
  );

  it('stays small from one layer to the other', () => {
    run();
    click('snow-map');
    click('weather-map');
    expect(sheet()).toBe('peek');
    click('weather-map');
    expect(sheet()).toBe('half');
  });

  it('keeps the size that somebody has chosen since then', () => {
    run();
    click('weather-map');
    // Half, full, small.
    for (let step = 0; step < 3; step += 1) click('sheet-handle');
    expect(sheet()).toBe('peek');
    click('weather-map');
    expect(sheet()).toBe('peek');
    click('sheet-handle');
    click('weather-map');
    click('sheet-handle');
    click('weather-map');
    expect(sheet()).toBe('half');
  });

  it('stays small when it was small before', () => {
    run();
    click('sheet-handle');
    click('sheet-handle');
    click('weather-map');
    click('weather-map');
    expect(sheet()).toBe('peek');
  });

  it('is small also when the switch closes the window of a point', async () => {
    await openWithLink();
    await tap();
    click('snow-map');
    await later();
    expect(sheet()).toBe('peek');
    click('snow-map');
    expect(sheet()).toBe('half');
  });

  it('is as before after the distance tool and the layer', () => {
    run();
    click('weather-map');
    click('distance-tool');
    click('distance-tool');
    expect(sheet()).toBe('peek');
    click('weather-map');
    expect(sheet()).toBe('half');
  });

  it.each([
    ['distance-tool', 'weather-map'],
    ['weather-map', 'distance-tool'],
    ['distance-tool', 'snow-map'],
    ['snow-map', 'distance-tool'],
  ])('stays small until neither %s nor %s needs the map', (first, second) => {
    run();
    for (const size of ['half', 'full']) {
      if (size === 'full') click('sheet-handle');
      for (const [off, last] of [
        [first, second],
        [second, first],
      ] as const) {
        expect(sheet()).toBe(size);
        click(first);
        click(second);
        expect(sheet()).toBe('peek');
        click(off);
        expect(sheet()).toBe('peek');
        click(last);
        expect(sheet()).toBe(size);
      }
    }
  });

  it.each([
    ['snow-map', 'weather-map'],
    ['weather-map', 'snow-map'],
  ])('stays small from %s to %s, also while somebody measures', (first, second) => {
    run();
    for (const id of [first, second, 'distance-tool', first, first]) {
      click(id);
      expect(sheet()).toBe('peek');
    }
    click('distance-tool');
    expect(sheet()).toBe('half');
  });

  it('takes the size that somebody has chosen between two tools', () => {
    run();
    click('weather-map');
    click('sheet-handle');
    click('sheet-handle');
    expect(sheet()).toBe('full');
    click('distance-tool');
    click('distance-tool');
    // The weather is still on.
    expect(sheet()).toBe('peek');
    click('weather-map');
    expect(sheet()).toBe('full');
  });

  it('stays small when somebody made it small while measuring', () => {
    run();
    click('distance-tool');
    // Half, full, small.
    for (let step = 0; step < 3; step += 1) click('sheet-handle');
    click('distance-tool');
    expect(sheet()).toBe('peek');
  });

  it('gets its size back after a pasted link has switched the layer off', async () => {
    run();
    click('weather-map');
    history.replaceState(null, '', '#map=9/47.5/11.5&layers=d');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await later();
    expect(pressed()).toBe('false');
    click('distance-tool');
    click('distance-tool');
    expect(sheet()).toBe('half');
  });

  it('does not change with a link or on a wide screen', async () => {
    await openWithLink();
    expect(sheet()).toBe('half');
    page?.app.dispose();
    media.set('(min-width: 56.25em)', true);
    history.replaceState(null, '', '#');
    localStorage.clear();
    run();
    click('weather-map');
    expect(sheet()).toBe('half');
  });
});

describe('forecast of a point', () => {
  it('asks only for the tapped point and shows the hour and the day', async () => {
    run();
    await switchOn();
    slide(30);
    const text = await tap();
    expect(fake.points).toEqual([{ lat: 47.6, lon: 11.7, elevationM: null }]);
    expect(text).toContain('Vorhersage, Modell');
    expect(text).toContain('Sa 13–14 Uhr');
    expect(text).toContain('Regen 0,4 mm, Neuschnee 0,2 cm');
    expect(text).toContain('Sa 9–16 Uhr');
    expect(text).toContain('Regen 2,8 mm, Neuschnee 1,4 cm');
    expect(text).toContain('−1\u00a0°C');
    expect(text).toContain('Schneefallgrenze: etwa 1.200 m');
    expect(text).toContain('Höhe des Ortes im Modell: 800 m');
    expect(text).not.toContain('nah an der');
    expect(text).toContain('Geladen: 25.12., 07:30');
    expect(document.querySelector('.leaflet-popup-content a')?.textContent).toBe(
      'Weather data by Open-Meteo.com',
    );
  });

  it('follows the slider in the open window without a new download', async () => {
    run();
    await switchOn();
    await tap();
    expect(popup()).toContain('Fr 7–8 Uhr');
    slide(30);
    expect(popup()).toContain('Sa 13–14 Uhr');
    expect(fake.points).toHaveLength(1);
    page?.app.map.closePopup();
    slide(31);
    expect(popup()).toBe('');
  });

  it('changes the window only when its words change, and speaks only the answer', async () => {
    const { emit } = run();
    await switchOn();
    page?.app.map.map.fire('click', { latlng: { lat: 47.6, lng: 11.7 } });
    const box = byId('weather-popup');
    const spoken = byId('weather-spoken');
    expect(box.hasAttribute('aria-live')).toBe(false);
    expect(spoken.getAttribute('aria-live')).toBe('polite');
    expect(spoken.textContent).toBe('');
    await later();
    expect(spoken.textContent).toContain('Regen 0,4 mm');
    const first = box.firstChild;
    const said = spoken.textContent;
    emit({ loading: true });
    emit({ loading: false });
    expect(box.firstChild).toBe(first);
    slide(30);
    expect(box.firstChild).not.toBe(first);
    expect(box.textContent).toContain('Sa 13–14 Uhr');
    expect(spoken.textContent).toBe(said);
  });

  it('keeps the focus on the link when the words change', async () => {
    run();
    await switchOn();
    await tap();
    byId('weather-popup').querySelector('a')?.focus();
    slide(30);
    expect(document.activeElement).toBe(byId('weather-popup').querySelector('a'));
    expect(document.activeElement?.tagName).toBe('A');
  });

  it('gives the window the room of the list on a phone, and gives it back', async () => {
    await openWithLink();
    await tap();
    expect(document.body.dataset['sheet']).toBe('peek');
    page?.app.map.closePopup();
    await later();
    expect(document.body.dataset['sheet']).toBe('half');
    // Somebody has moved the sheet: it stays.
    await tap();
    click('sheet-handle');
    page?.app.map.closePopup();
    await later();
    expect(document.body.dataset['sheet']).toBe('half');
    click('sheet-handle');
    await tap();
    expect(document.body.dataset['sheet']).toBe('full');
    page?.app.map.closePopup();
    await later();
    expect(document.body.dataset['sheet']).toBe('full');
    click('sheet-handle');
    click('sheet-handle');
    // The distance tool also makes room, and also gives it back.
    await tap();
    click('distance-tool');
    expect(document.body.dataset['sheet']).toBe('peek');
    click('distance-tool');
    expect(document.body.dataset['sheet']).toBe('half');
  });

  it('gives the room back only after the click, and not between two windows', async () => {
    const { app } = await openWithLink();
    await tap();
    // Leaflet closes the window before it reads the place of the click.
    app.map.closePopup();
    expect(sheet()).toBe('peek');
    app.map.map.fire('click', { latlng: { lat: 47.5, lng: 11.6 } });
    await later();
    expect(sheet()).toBe('peek');
    app.map.closePopup();
    await later();
    expect(sheet()).toBe('half');
    await tap();
    click('weather-map');
    expect(sheet()).toBe('half');
    await switchOn();
    // Somebody opens the list again beside the weather.
    click('sheet-handle');
    await tap();
    app.map.closePopup();
    app.dispose();
    page = null;
    expect(sheet()).toBe('half');
  });

  it('leaves the list small when somebody dragged it up and down again', async () => {
    await openWithLink();
    await tap();
    const handle = byId('sheet-handle');
    // A finger that drags makes no click at its end.
    const drag = (from: number, to: number): void => {
      for (const [type, clientY] of [
        ['pointerdown', from],
        ['pointermove', to],
        ['pointerup', to],
      ] as const) {
        const event = new MouseEvent(type, { bubbles: true, clientY });
        handle.dispatchEvent(Object.assign(event, { pointerId: 1 }));
      }
    };
    drag(500, 100);
    expect(document.body.dataset['sheet']).toBe('half');
    drag(100, 150);
    expect(document.body.dataset['sheet']).toBe('peek');
    page?.app.map.closePopup();
    await later();
    expect(document.body.dataset['sheet']).toBe('peek');
  });

  it('leaves the list small when somebody made it small while a window was open', async () => {
    await openWithLink();
    await tap();
    // Half, full, small.
    for (let step = 0; step < 3; step += 1) click('sheet-handle');
    expect(document.body.dataset['sheet']).toBe('peek');
    page?.app.map.closePopup();
    await later();
    expect(document.body.dataset['sheet']).toBe('peek');
  });

  it('comes into view after the tap, and later only when the map has not moved', async () => {
    const reveal = vi.spyOn(MapView.prototype, 'reveal');
    const { app } = run();
    await switchOn();
    await tap();
    // Once for the tap and once for the answer, which is longer.
    expect(reveal).toHaveBeenCalledTimes(2);
    slide(30);
    expect(reveal).toHaveBeenCalledTimes(3);
    app.map.map.panBy([200, 0], { animate: false });
    slide(31);
    expect(reveal).toHaveBeenCalledTimes(3);
    app.map.map.fire('click', { latlng: { lat: 47.6, lng: 11.7 } });
    expect(reveal).toHaveBeenCalledTimes(4);
    app.map.map.setZoom(app.map.map.getZoom() + 1, { animate: false });
    await later();
    expect(reveal).toHaveBeenCalledTimes(4);
    reveal.mockRestore();
  });

  it('leaves the list alone on a wide screen', async () => {
    media.set('(min-width: 56.25em)', true);
    run();
    await switchOn();
    await tap();
    expect(document.body.dataset['sheet']).toBe('half');
  });

  it('says in words that it snows down to the valley', async () => {
    fake.point = good(forecast({ snowLineM: -400 }));
    run();
    await switchOn();
    expect(await tap()).toContain('Schneefallgrenze: bis ins Tal');
    page?.app.map.map.fire('click', { latlng: { lat: 40, lng: 11.7 } });
    await later();
    expect(popup()).toContain('Schneefallgrenze: bis ins Tal');
  });

  it('says that both are possible near the snow line', async () => {
    fake.point = good(forecast({ snowLineM: 1000 }, 1190));
    run();
    await switchOn();
    expect(await tap()).toContain('Regen und Schnee sind möglich');
    fake.point = good(forecast({ snowLineM: 1000, waterMm: 0 }, 1190));
    expect(await tap()).not.toContain('Regen und Schnee sind möglich');
  });

  it('writes ? for what nobody knows', async () => {
    const empty = { waterMm: null, rainMm: null, snowCm: null, temperatureC: null };
    fake.point = good(forecast({ ...empty, snowLineM: null }, null));
    run();
    await switchOn();
    const text = await tap();
    expect(text).toContain('Regen ? mm, Neuschnee ? cm');
    expect(text).not.toMatch(/°C|Schneefallgrenze|Höhe des Ortes/);
    fake.point = good({ elevationM: 800, hours: [] });
    expect(await tap()).toContain('Die Vorhersage lädt gerade nicht');
  });

  it('says so when the answer has no hour for the chosen time', async () => {
    run();
    await switchOn();
    fake.point = good({ elevationM: 800, hours: [] });
    expect(await tap()).toContain('lädt gerade nicht');
  });

  it('says why there is no answer, and shows only the last question', async () => {
    fake.point = bad('limit');
    run();
    await switchOn();
    page?.app.map.map.fire('click', { latlng: { lat: 47, lng: 11 } });
    expect(popup()).toContain('lädt noch');
    expect(await tap()).toContain('Der Wetterdienst nimmt gerade keine');
    expect(fake.points).toHaveLength(2);
    fake.point = good(forecast());
    page?.app.map.map.fire('click', { latlng: { lat: 47, lng: 11 } });
    page?.app.map.closePopup();
    await later();
    expect(popup()).toBe('');
  });

  it('opens with the Enter key, gives the focus back and closes with the layer', async () => {
    const { app } = run();
    await switchOn();
    const box = app.map.map.getContainer();
    box.focus();
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await later();
    expect(document.activeElement).toBe(byId('weather-popup'));
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(document.activeElement).toBe(box);
    expect(await tap()).not.toBe('');
    click('distance-tool');
    expect(popup()).toBe('');
    expect(await tap()).toBe('');
    click('distance-tool');
    expect(await tap()).not.toBe('');
    click('weather-map');
    expect(popup()).toBe('');
  });

  it('changes its language', async () => {
    run();
    await switchOn();
    await tap();
    click('lang-switch');
    click('lang-en');
    await later();
    expect(popup()).toBe('');
    expect(byId('weather-map').textContent).toBe('Weather');
    expect(key()).toContain('Fri 8:00');
    expect(await tap()).toContain('new snow 0.2 cm');
  });
});

describe('forecast of a snow station', () => {
  const place: Place = { lat: 47.6, lon: 11.7, elevationM: 1600 };
  const here = [station({ id: 'a', location: place })];
  const open = async (): Promise<string> => {
    page?.emit({ stations: here });
    document.querySelector<HTMLElement>('.leaflet-marker-icon.station')?.click();
    await later();
    return byId('station-weather').textContent;
  };
  const wide = (): void => void media.set('(min-width: 56.25em)', true);

  it('loads only when somebody opens the station, also without the layer', async () => {
    wide();
    const { emit } = run();
    emit({ stations: here });
    await later();
    expect(fake.points).toEqual([]);
    const text = await open();
    expect(fake.points).toEqual([place]);
    expect(fake.grids).toBe(0);
    expect(text).toContain('Vorhersage, Modell');
    expect(text).toContain('Fr 7–8 Uhr');
    expect(text).toContain('Fr 9–16 Uhr');
    // New readings draw the details again, but ask nothing.
    emit({ stations: here, loading: true });
    await later();
    expect(fake.points).toHaveLength(1);
    expect(byId('station-weather').textContent).toContain('Fr 7–8 Uhr');
    now = new Date(NOW.getTime() + HOUR + 1000);
    emit({ stations: here, loading: false });
    await later();
    expect(fake.points).toHaveLength(2);
  });

  it('follows the slider while the layer is on', async () => {
    wide();
    run();
    await switchOn();
    slide(30);
    expect(await open()).toContain('Sa 13–14 Uhr');
    slide(31);
    expect(byId('station-weather').textContent).toContain('Sa 14–15 Uhr');
    click('weather-map');
    expect(byId('station-weather').textContent).toContain('Fr 7–8 Uhr');
  });

  it('says so when the answer has no hours at all', async () => {
    fake.point = good({ elevationM: 800, hours: [] });
    wide();
    run().emit({ stations: here });
    await open();
    expect(byId('station-weather').textContent).toContain('lädt gerade nicht');
  });

  it('says why it is missing and tries again on request', async () => {
    wide();
    run();
    fake.point = bad('offline');
    expect(await open()).toContain('Ohne Internet');
    expect(fake.points).toHaveLength(1);
    page?.emit({ stations: here, loading: true });
    await later();
    expect(fake.points).toHaveLength(1);
    fake.point = good(forecast());
    byId('station-weather-retry').focus();
    // New readings draw the details again, and the focus stays.
    page?.emit({ stations: here, loading: false });
    expect(document.activeElement).toBe(byId('station-weather-retry'));
    click('station-weather-retry');
    // The button is gone. The forecast itself is the next place.
    expect(document.activeElement).toBe(byId('station-weather'));
    await later();
    expect(byId('station-weather').textContent).toContain('Fr 7–8 Uhr');
    expect(document.activeElement).toBe(byId('station-weather'));
    expect(byId('weather-spoken').textContent).toContain('Fr 7–8 Uhr');
  });

  it('keeps the old numbers of an open station when the repeat fails', async () => {
    wide();
    const { emit } = run();
    expect(await open()).toContain('07:30');
    fake.point = bad('offline');
    now = new Date(NOW.getTime() + 61 * 60_000);
    emit({ stations: here });
    await later();
    expect(fake.points).toHaveLength(2);
    expect(byId('station-weather').textContent).toContain('07:30');
    // Not with every new reading, and not for ever.
    emit({ stations: here });
    await later();
    expect(fake.points).toHaveLength(2);
    now = new Date(NOW.getTime() + 13 * HOUR);
    emit({ stations: here });
    await later();
    expect(byId('station-weather').textContent).toContain('Ohne Internet');
  });

  it('loads new numbers when the connection is back, also while old ones show', async () => {
    wide();
    const { emit } = run();
    await switchOn();
    await tap();
    await open();
    const before = fake.points.length;
    fake.point = bad('offline');
    now = new Date(NOW.getTime() + 61 * 60_000);
    emit({ stations: here });
    await later();
    const failed = fake.points.length;
    expect(failed).toBeGreaterThan(before);
    fake.point = good(forecast());
    window.dispatchEvent(new Event('online'));
    await later();
    expect(fake.points.length).toBeGreaterThan(failed);
    const loaded = fake.points.length;
    window.dispatchEvent(new Event('online'));
    await later();
    expect(fake.points).toHaveLength(loaded);
  });

  it('asks nothing for a station that is closed, and asks again when it opens', async () => {
    wide();
    run();
    fake.point = bad('offline');
    await open();
    click('detail-back');
    await later();
    window.dispatchEvent(new Event('online'));
    await later();
    expect(fake.points).toHaveLength(1);
    fake.point = good(forecast());
    expect(await open()).toContain('Fr 7–8 Uhr');
    expect(fake.points).toHaveLength(2);
  });

  it('keeps the focus on the link when the details are drawn again', async () => {
    wide();
    run();
    await open();
    byId('station-weather').querySelector('a')?.focus();
    page?.emit({ stations: here, loading: true });
    expect(document.activeElement).toBe(byId('station-weather').querySelector('a'));
    expect(document.activeElement?.tagName).toBe('A');
  });
});

it('has the weather off in the first settings', () => {
  expect(defaultSettings().layers.weather).toBe(false);
});
