// SPDX-License-Identifier: GPL-3.0-or-later
// REQ-092: the list says for which day it speaks, what a visit costs and how to get there.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Destination, PriceResult, Trip, Weather } from '../../../src/contract/types';
import { createTranslator, loadLanguage } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { directionsUrl } from '../../../src/ui/format';
import {
  destination,
  FixtureClient,
  NOW,
  observation,
  trip,
  weather,
} from '../../fixtures/ui/fixture';
import { all, byId, choose, click, media, polyfill, small, start, type Harness } from './setup';

/** 19:00 in Munich: the suggestions speak of the 26th. */
const EVENING = new Date('2026-12-25T18:00:00Z');
let page: Harness | null = null;

type Change = Omit<Partial<Trip>, 'destination'> & { destination?: Partial<Destination> };
const place = (id: string, change: Change = {}): Trip =>
  trip({ ...change, destination: destination({ id, name: `Ort ${id}`, ...change.destination }) });
/** Starts the page with exactly these places. */
const show = (trips: Trip[], now = NOW): Harness =>
  (page = start(
    {
      loadRegistry: () => trips.map((entry) => entry.destination),
      buildTrips: () => trips,
      now: () => now,
    },
    new FixtureClient(small()),
  ));
/** The formats of numbers use narrow and fixed spaces. */
const plain = (text: string | null | undefined): string => (text ?? '').replace(/\s/gu, ' ');
const text = (id: string): string => plain(byId(id).textContent);
const title = (): string => plain(document.querySelector('#list-title')?.textContent);
const focused = (): string | undefined =>
  (document.activeElement as HTMLElement | null)?.dataset['focus'];
const tomorrow = (change: Partial<Weather['daily'][number]> = {}): Weather =>
  weather({
    daily: [
      { date: '2026-12-25', minC: 7, maxC: 8, snowfallCm: 0, weatherCode: 0 },
      { date: '2026-12-26', minC: -6.4, maxC: 1.6, snowfallCm: 4.5, weatherCode: 73, ...change },
    ],
  });

const FREE: PriceResult = { kind: 'free', minCents: 0, maxCents: 0, lines: [] };
const UNKNOWN: PriceResult = { kind: 'unknown', minCents: null, maxCents: null, lines: [] };

beforeAll(() => Promise.all(LANGS.map(loadLanguage)));
beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
});

describe('REQ-092: the list speaks of one day', () => {
  it.each([
    ['in the morning', NOW, 'Wohin heute?'],
    ['until 15:59', new Date('2026-12-25T14:59:00Z'), 'Wohin heute?'],
    ['from 16:00 on', new Date('2026-12-25T15:00:00Z'), 'Wohin morgen?'],
    ['before midnight', new Date('2026-12-25T22:59:00Z'), 'Wohin morgen?'],
    ['after midnight', new Date('2026-12-25T23:00:00Z'), 'Wohin heute?'],
  ])('and names it %s', (_when, now, expected) => {
    show([place('a')], now);
    expect(title()).toBe(expected);
  });

  it('during the day with the status and the weather of today', () => {
    show([place('a', { status: 'unknown', weather: tomorrow() })]);
    expect(text('answer')).toContain('Es fehlt: Betrieb heute, Schneehöhe am Hang');
    expect(text('card')).toContain('−3 °C · es schneit (Modell)');
    expect(text('card')).not.toContain('morgen');
  });

  it('in the evening with the status and the weather of tomorrow', () => {
    show([place('a', { status: 'unknown', weather: tomorrow() })], EVENING);
    expect(text('answer')).toContain('Es fehlt: Betrieb morgen, Schneehöhe am Hang');
    expect(text('card')).toContain(
      'morgen: −6 °C bis 2 °C · Schneefall · 4,5 cm Neuschnee (Vorhersage)',
    );
    expect(text('card')).not.toContain('es schneit');
    expect(text('list')).not.toContain('heute?');
  });

  it('and does not take "open" of today for tomorrow', () => {
    const direct = { ...trip().snow, evidence: 'direct' as const };
    show([place('a', { status: 'open', snow: direct })]);
    expect(text('answer')).not.toContain('Es fehlt');
    page?.app.dispose();
    show([place('a', { status: 'open', snow: direct })], EVENING);
    expect(text('answer')).toContain('Es fehlt: Betrieb morgen');
  });

  it('and says "unknown" when nobody forecasts tomorrow', () => {
    show(
      [
        place('no-day', { weather: weather() }),
        place('no-weather', { weather: null }),
        place('no-values', {
          weather: tomorrow({ minC: null, snowfallCm: null, weatherCode: null }),
        }),
        place('dry', { weather: tomorrow({ snowfallCm: 0.4, weatherCode: 3 }) }),
      ],
      EVENING,
    );
    const [noDay, noWeather, noValues, dry] = all('card').map((card) => plain(card.textContent));
    expect(noDay).toContain('Wetter unbekannt');
    expect(noDay).not.toContain('°C');
    expect(noWeather).toContain('Wetter unbekannt');
    expect(noValues).toContain('morgen: unbekannt (Vorhersage)');
    expect(dry).toContain('morgen: −6 °C bis 2 °C · bewölkt (Vorhersage)');
  });
});

describe('REQ-092: a suggestion', () => {
  it('shows the price of the family, or that it is unknown', () => {
    const old = observation<Destination['tariffs']['value']>([], {
      fetchedAt: '2026-11-01T08:00:00Z',
    });
    show([
      place('known'),
      place('partial', { price: { ...UNKNOWN, kind: 'partial', minCents: 800 }, distanceKm: 57 }),
      place('unknown', { price: UNKNOWN, distanceKm: 58, destination: { tariffs: old } }),
    ]);
    const [known, partial, unknown] = all('answer').map((row) => plain(row.textContent));
    expect(known).toContain('8 € – 11 €');
    expect(known).not.toContain('veraltet');
    expect(partial).toContain('mindestens 8 €');
    expect(unknown).toContain('Preis unbekannt');
    expect(unknown).not.toContain('veraltet');
    // The line above says it already.
    expect(unknown).toMatch(/Es fehlt: Schneehöhe am Hang(?!, Preis)/);
  });

  it('marks an old price', () => {
    const tariffs = observation<Destination['tariffs']['value']>([], {
      fetchedAt: '2026-11-01T08:00:00Z',
    });
    show([place('old', { destination: { tariffs } })]);
    expect(byId('answer').querySelector('.stale')?.textContent).toBe('veraltet');
  });

  it('has the same way there as the detail, with or without a car park', () => {
    const bare = place('b', { distanceKm: 60, destination: { parking: null } });
    show([place('a'), bare]);
    const routes = all('answer').map((row) =>
      row.querySelector<HTMLAnchorElement>('[data-focus^="answer-route-"]'),
    );
    expect(routes[0]?.textContent).toBe('Route planen: Ort a');
    expect(routes[1]?.href).toBe(directionsUrl(bare.destination.location));
    const href = routes[0]?.href;
    document.querySelector<HTMLElement>('[data-focus="answer-a"]')?.click();
    expect(byId<HTMLAnchorElement>('directions').href).toBe(href);
  });
});

describe('REQ-092: the head of the list', () => {
  const check = (id: string, change: Change = {}): Trip =>
    place(id, { reasons: ['status-unknown'], ...change });
  const pass = (id: string): Trip => place(id, { reasons: [] });

  it.each([
    [[check('a')], '1 Ort zu prüfen'],
    [[check('a'), check('b')], '2 Orte zu prüfen'],
    [[pass('a'), check('b')], '1 passt, 1 zu prüfen'],
    [[pass('a'), pass('b')], '2 passen'],
  ])('counts without a zero (%#)', (trips, expected) => {
    show(trips);
    expect(text('list-count')).toBe(expected);
  });

  it('counts free places and unknown prices apart', () => {
    show([
      check('a', { price: FREE }),
      check('b', { price: { ...FREE, kind: 'known', maxCents: 500 } }),
      check('c', { price: UNKNOWN, reasons: ['price-unknown'] }),
    ]);
    expect(text('list-count')).toBe('3 Orte zu prüfen');
    click('quick-free');
    expect(text('list-count')).toBe('2 kostenlos, 1 ohne bekannten Preis');
  });

  it.each([
    [[check('a', { price: FREE })], '1 kostenlos'],
    [[check('a', { price: UNKNOWN })], '1 ohne bekannten Preis'],
  ])('names only what is there (%#)', (trips, expected) => {
    show(trips);
    click('quick-free');
    expect(text('list-count')).toBe(expected);
  });

  it('counts nothing when no place is left', () => {
    show([check('a', { reasons: ['too-far'] })]);
    expect(all('list-count')).toHaveLength(0);
    expect(text('list')).toContain('Kein Ort passt zu dieser Auswahl');
    expect(text('list-start')).toContain('Luftlinie ab München');
  });

  it('opens the choice of the start point, and the focus comes back', () => {
    show([place('a')]);
    const button = byId('list-start');
    expect(button.tagName).toBe('BUTTON');
    expect(button.textContent).toBe('Luftlinie ab München, Zentrum: Startpunkt ändern');
    button.focus();
    button.click();
    expect(focused()).toBe('filter-origin');
    choose('filter-origin', 'trudering');
    expect(text('list-start')).toContain('Luftlinie ab München-Trudering');
    click('filter-done');
    expect(focused()).toBe('list-start');
  });

  it('has one reset for all filters, and a second tap undoes a quick filter', () => {
    show([place('a')]);
    expect(all('list-reset')).toHaveLength(0);
    click('quick-official');
    expect(document.querySelectorAll('.choice button')).toHaveLength(1);
    expect(text('list-reset')).toBe('Alle Filter zurücksetzen');
    click('filters-open');
    choose('filter-distance', '40');
    click('filter-done');
    expect(document.querySelectorAll('.choice button')).toHaveLength(1);
    click('quick-official');
    expect(location.hash).toContain('km=40');
    click('quick-official');
    click('list-reset');
    expect(location.hash).not.toMatch(/km=40|category/);
    expect(all('list-reset')).toHaveLength(0);
  });
});

describe('REQ-092: the words', () => {
  it('say only once on a card that the status is unknown', () => {
    show([
      place('a', { status: 'unknown', reasons: ['status-unknown', 'own-sled-unknown'] }),
      place('b', { status: 'scheduled', reasons: ['status-unknown'] }),
      place('c', { status: 'unknown', reasons: ['too-young'] }),
    ]);
    const chips = (id: string): (string | null)[] =>
      [...document.querySelectorAll(`.card[data-id="${id}"] .reasons li`)].map(
        (chip) => chip.textContent,
      );
    expect(byId('card').textContent).toContain('Betrieb unbekannt');
    expect(chips('a')).toEqual(['eigener Schlitten: unklar']);
    expect(chips('b')).toEqual(['unbekannt, ob offen']);
  });

  it.each(LANGS)('call a forecast a forecast in %s, and name both days', (lang) => {
    const tr = createTranslator(lang);
    const model = /mod[eè]l/i;
    for (const day of ['today', 'tomorrow'] as const) {
      expect(tr.t(`card.rain.${day}`)).toMatch(
        /\((Vorhersage|forecast|prévision|pronóstico|previsione)\)/,
      );
      expect(tr.t(`answer.rain.${day}`)).not.toMatch(model);
    }
    // Snow that has fallen is no forecast.
    expect(tr.t('card.fresh')).toMatch(model);
    expect(tr.t('list.title.today')).not.toBe(tr.t('list.title.tomorrow'));
    expect(tr.t('answer.status.today')).not.toBe(tr.t('answer.status.tomorrow'));
    expect(tr.t('weathermap.bothShort')).toContain('/');
    expect(tr.t('origin.trudering')).not.toBe('Trudering');
  });
});
