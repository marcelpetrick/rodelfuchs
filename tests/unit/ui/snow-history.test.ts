// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Station } from '../../../src/contract/types';
import type { Reading } from '../../../src/domain/snow-history';
import { createTranslator, loadLanguage } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import type { Outcome } from '../../../src/map/answers';
import { createSnowHistory, type SnowHistoryView } from '../../../src/ui/snow-history';
import { station } from '../../fixtures/domain/builders';
import { NOW } from '../../fixtures/ui/fixture';
import { byId, media, polyfill, start, type Harness } from './setup';

type Answer = Outcome<Reading[]>;
const fake = vi.hoisted(() => ({
  asked: [] as string[],
  answers: [] as ((answer: unknown) => void)[],
  forgotten: 0,
  disposed: 0,
}));
vi.mock('../../../src/map/snow-history-source', () => ({
  createHistorySource: () => ({
    load: (id: string, days: number) => {
      fake.asked.push(`${id}/${days}`);
      return new Promise((resolve) => fake.answers.push(resolve));
    },
    forget: () => (fake.forgotten += 1),
    dispose: () => (fake.disposed += 1),
  }),
}));

const HOUR = 3_600_000;
const de = createTranslator('de');
const ago = (hours: number): string => new Date(NOW.getTime() - hours * HOUR).toISOString();
const geosphere = (change: Partial<Station> = {}): Station =>
  station({
    id: 'geosphere:11339',
    depthCm: 48,
    observedAt: ago(0.2),
    sourceUrl: 'https://example.org/data',
    ...change,
  });
const week = (first = 60): Answer => ({
  ok: true,
  data: [
    { at: ago(7 * 24), depthCm: first },
    { at: ago(24), depthCm: 50 },
  ],
  fetchedAt: NOW.getTime(),
});
const month: Answer = {
  ok: true,
  data: [{ at: ago(30 * 24), depthCm: 0 }],
  fetchedAt: NOW.getTime(),
};
const reply = async (answer: Answer): Promise<void> => {
  fake.answers.shift()?.(answer);
  await vi.advanceTimersByTimeAsync(0);
};
const text = (): string => byId('snow-history').textContent;
const button = (id: string): HTMLElement | null =>
  document.querySelector(`[data-testid="snow-history-${id}"]`);

let view: SnowHistoryView;
/** Draws the details again, as the page does it for each new reading. */
const show = (value: Station, now = NOW, tr = de): HTMLElement | null => {
  const box = view.station(value, tr, now);
  document.body.replaceChildren(...(box ? [box] : []));
  return box;
};

beforeAll(() => Promise.all(LANGS.map(loadLanguage)));
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  Object.assign(fake, { asked: [], answers: [], forgotten: 0, disposed: 0 });
  view = createSnowHistory();
});
afterEach(() => {
  view.dispose();
  vi.useRealTimers();
});

describe('a station of GeoSphere', () => {
  it('loads seven days and says how the measured depth changed', async () => {
    show(geosphere());
    expect(fake.asked).toEqual(['11339/7']);
    expect(text()).toContain('Gemessen: Schneehöhe der letzten 7 Tage');
    expect(byId('snow-history-status').textContent).toContain('laden noch');
    await reply(week());
    expect(text()).toContain('Gemessen: 48 cm, 12 cm weniger als 7 Tage davor.');
    expect(byId('snow-history-status').textContent).toBe('');
    expect(text()).toContain('Gestrichelt: keine Messung');
    expect(text()).toContain('Höchster Balken: 60 cm');
    expect(text()).toContain('GeoSphere Austria, CC BY 4.0');
    expect(text()).not.toContain('Vorhersage');
  });

  it('draws a gap as a gap, zero as a flat bar, and names each value in a list', async () => {
    show(geosphere());
    await reply(week(0));
    const chart = byId('snow-history-chart');
    expect(chart.getAttribute('role')).toBe('img');
    expect(chart.getAttribute('aria-label')).toContain('48 cm mehr als 7 Tage davor');
    expect(chart.querySelectorAll('.history-bar')).toHaveLength(3);
    expect(chart.querySelectorAll('.history-gap')).toHaveLength(5);
    expect(Number(chart.querySelector('.history-bar')?.getAttribute('height'))).toBe(1);
    expect(chart.querySelector('[style]')).toBeNull();
    const rows = [...byId('snow-history-list').querySelectorAll('li')].map((e) => e.textContent);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatch(/, \d\d:\d\d0 cm$/);
    expect(rows[1]).toMatch(/2026kein Messwert$/);
    expect(rows[7]).toMatch(/48 cm$/);
  });

  it.each([
    [36, 'Gemessen: 48 cm, 12 cm mehr als 7 Tage davor.'],
    [48.4, 'Gemessen: 48 cm, so viel wie 7 Tage davor.'],
  ])('compares with %d cm', async (first, words) => {
    show(geosphere());
    await reply(week(first));
    expect(text()).toContain(words);
  });

  it('says one day in the singular', async () => {
    show(geosphere());
    await reply({ ...week(), data: [{ at: ago(24), depthCm: 50 }] } as Answer);
    expect(text()).toContain('2 cm weniger als einen Tag davor.');
  });

  it('says when there is no earlier reading, and draws nothing', async () => {
    show(geosphere());
    await reply({ ...week(), data: [] } as Answer);
    expect(text()).toContain('Gemessen: 48 cm.');
    expect(text()).toContain('keine frühere Messung');
    expect(document.querySelector('svg.history-chart')).toBeNull();
    show(geosphere({ observedAt: null }));
    expect(text()).toContain('keine frühere Messung');
    expect(text()).not.toContain('Gemessen: 48 cm.');
  });

  it('marks an old value', async () => {
    show(geosphere({ observedAt: ago(30) }));
    await reply({ ...week(), data: [{ at: ago(7 * 24), depthCm: 60 }] } as Answer);
    expect(document.querySelector('.stale')?.textContent).toBe('veraltet');
  });

  it('loads 30 days on request, and the focus stays in the section', async () => {
    show(geosphere());
    await reply(week());
    button('month')?.focus();
    button('month')?.click();
    button('month')?.click();
    expect(fake.asked).toEqual(['11339/7', '11339/30']);
    expect(button('month')?.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button('month'));
    expect(text()).toContain('12 cm weniger');
    await reply(month);
    expect(text()).toContain('der letzten 30 Tage');
    expect(text()).toContain('48 cm mehr als 30 Tage davor');
    expect(button('month')).toBeNull();
    expect(document.activeElement).toBe(byId('snow-history'));
  });

  it('keeps the seven days when the 30 days do not load', async () => {
    show(geosphere());
    await reply(week());
    button('month')?.click();
    await reply({ ok: false, error: 'limit' });
    expect(text()).toContain('12 cm weniger');
    expect(text()).toContain('keine Anfragen');
    expect(button('month')?.hasAttribute('aria-disabled')).toBe(false);
    expect(button('retry')).toBeNull();
  });

  it.each([
    ['offline', 'Ohne Internet'],
    ['limit', 'keine Anfragen'],
    ['failed', 'laden gerade nicht'],
  ] as const)('says why it is missing: %s, and tries again on request', async (error, words) => {
    show(geosphere());
    await reply({ ok: false, error });
    expect(byId('snow-history-status').textContent).toContain(words);
    // New readings draw the details again, but ask nothing.
    show(geosphere());
    expect(fake.asked).toHaveLength(1);
    button('retry')?.focus();
    button('retry')?.click();
    expect(document.activeElement).toBe(byId('snow-history'));
    await reply(week());
    expect(text()).toContain('12 cm weniger');
  });

  it('tries again when the station opens again or the connection is back', async () => {
    show(geosphere());
    window.dispatchEvent(new Event('online'));
    expect(fake.asked).toHaveLength(1);
    await reply({ ok: false, error: 'offline' });
    document.body.replaceChildren();
    window.dispatchEvent(new Event('online'));
    expect(fake.asked).toHaveLength(1);
    show(geosphere());
    expect(fake.asked).toHaveLength(2);
    await reply({ ok: false, error: 'offline' });
    window.dispatchEvent(new Event('online'));
    expect(fake.asked).toHaveLength(3);
  });

  it('shows no late answer of another station', async () => {
    show(geosphere());
    show(geosphere({ id: 'geosphere:11320', depthCm: 5 }));
    await reply(week(99));
    expect(text()).toContain('laden noch');
    show(station());
    await reply(week(99));
    expect(document.body.textContent).toBe('');
  });

  it('loads again after an hour and keeps the old picture until then', async () => {
    show(geosphere());
    await reply(week());
    button('month')?.click();
    await reply(month);
    const later = new Date(NOW.getTime() + HOUR + 1);
    show(geosphere({ depthCm: 49 }), later);
    expect(fake.asked).toEqual(['11339/7', '11339/30', '11339/30']);
    expect(text()).toContain('49 cm mehr als 30 Tage davor');
    await reply({ ok: false, error: 'failed' });
    expect(text()).toContain('49 cm mehr als 30 Tage davor');
    button('retry')?.click();
    expect(fake.asked).toHaveLength(4);
    expect(fake.asked[3]).toBe('11339/30');
  });

  it('keeps the list open when the details are drawn again', async () => {
    show(geosphere());
    await reply(week());
    const list = byId<HTMLDetailsElement>('snow-history-list');
    expect(list.open).toBe(false);
    list.open = true;
    list.dispatchEvent(new Event('toggle'));
    show(geosphere());
    expect(byId<HTMLDetailsElement>('snow-history-list').open).toBe(true);
  });
});

describe('other stations', () => {
  it('show 72 hours of Land Tirol without a request', () => {
    show(station({ depthCm: 40, change24hCm: 10, change48hCm: -5, change72hCm: 20 }));
    expect(text()).toContain('der letzten 3 Tage');
    expect(text()).toContain('Gemessen: 40 cm, 20 cm mehr als 3 Tage davor.');
    expect(text()).toContain('Änderung in 24, 48 und 72 Stunden');
    expect(text()).not.toContain('Gestrichelt');
    expect(document.querySelectorAll('.history-bar')).toHaveLength(4);
    expect(fake.asked).toEqual([]);
  });

  it('draw no scale for bare ground', () => {
    show(station({ depthCm: 0, change24hCm: 0, change48hCm: 0, change72hCm: 0 }));
    expect(text()).toContain('Gemessen: 0 cm, so viel wie 3 Tage davor.');
    expect(text()).not.toContain('Höchster Balken');
  });

  it('show nothing when the source has no history', () => {
    expect(show(station())).toBeNull();
    expect(show(geosphere({ depthCm: null }))).toBeNull();
    expect(fake.asked).toEqual([]);
  });
});

it.each(LANGS)('says "measured" in %s', async (lang) => {
  const tr = createTranslator(lang);
  show(geosphere(), NOW, tr);
  await reply(week());
  const word = { de: 'Gemessen', en: 'Measured', fr: 'Mesuré', es: 'Medido', it: 'Misurato' }[lang];
  expect(document.querySelector('h3')?.textContent).toMatch(new RegExp(`^${word}`));
  expect(text()).not.toMatch(/[{}]/);
});

describe('in the page', () => {
  let page: Harness | null = null;
  afterEach(() => page?.app.dispose());

  it('stands before the forecast, and the page clears and ends it', async () => {
    polyfill();
    media.clear();
    media.set('(min-width: 56.25em)', true);
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    page = start();
    page.emit({ stations: [geosphere({ location: { lat: 47.6, lon: 11.7, elevationM: 900 } })] });
    document.querySelector<HTMLElement>('.leaflet-marker-icon.station')?.click();
    expect(fake.asked).toEqual(['11339/7']);
    const parts = [...byId('station-detail').querySelectorAll('section')];
    expect(parts.map((part) => part.dataset['testid'])).toEqual([
      'snow-history',
      'station-weather',
    ]);
    byId('sources').click();
    byId('clear-cache').click();
    expect(fake.forgotten).toBe(1);
    page.app.dispose();
    page = null;
    expect(fake.disposed).toBe(1);
    vi.unstubAllGlobals();
  });
});
