// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { UiLang, Weather } from '../../../src/contract/types';
import { createTranslator, loadLanguage } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { renderDetail } from '../../../src/ui/detail';
import { h } from '../../../src/ui/dom';
import { defaultSettings } from '../../../src/ui/settings';
import { NOW, trip, weather } from '../../fixtures/ui/fixture';

type Day = Weather['daily'][number];
const day = (date: string, change: Partial<Day> = {}): Day => ({
  date,
  minC: -6.4,
  maxC: 1.6,
  snowfallCm: 4.5,
  weatherCode: 73,
  ...change,
});
/** Days in a row, the first one included. */
const daysFrom = (first: string, count: number): Day[] =>
  Array.from({ length: count }, (_, i) =>
    day(new Date(Date.parse(`${first}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10)),
  );
const detail = (daily: Day[], now = NOW, lang: UiLang = 'de'): HTMLElement =>
  h(
    'div',
    {},
    ...renderDetail(
      {
        tr: createTranslator(lang),
        settings: defaultSettings(),
        trip: trip({ weather: weather({ daily }) }),
        originName: 'X',
        comparing: false,
        now,
      },
      {
        back: vi.fn(),
        favourite: vi.fn(),
        compare: vi.fn(),
        measure: vi.fn(),
        showOnMap: vi.fn(),
      },
    ),
  );
const rows = (page: HTMLElement): Element[] => [
  ...page.querySelectorAll('[data-testid="weather-days"] > li'),
];
const names = (page: HTMLElement): (string | null | undefined)[] =>
  rows(page).map((row) => row.firstElementChild?.textContent);

beforeAll(() => Promise.all(LANGS.map(loadLanguage)));

describe('REQ-031: the next days in the detail', () => {
  it('have a row each, with the weather in words, the temperatures and the new snow', () => {
    const page = detail(daysFrom('2026-12-25', 3));
    expect(names(page)).toEqual(['Sa', 'So']);
    const [first] = rows(page);
    expect(first?.textContent).toBe('Sa−6° bis 2°4,5 cm Neuschnee');
    expect(first?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Schneefall');
    expect(page.querySelector('.days-title')?.textContent).toBe('Die nächsten Tage (Modell)');
  });

  it('are six at most, start tomorrow and leave out what is over', () => {
    const page = detail(daysFrom('2026-12-23', 12));
    expect(names(page)).toEqual(['Sa', 'So', 'Mo', 'Di', 'Mi', 'Do']);
  });

  it('show "?" for an unknown value and 0 only for a real zero', () => {
    const unknown = { minC: null, maxC: null, snowfallCm: null, weatherCode: null };
    const page = detail([
      day('2026-12-26', unknown),
      day('2026-12-27', { minC: -0.2, maxC: null, snowfallCm: 0 }),
    ]);
    const [first, second] = rows(page);
    expect(first?.textContent).toBe('Sa? bis ?? cm Neuschnee');
    expect(first?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(
      createTranslator('de').t('wmo.unknown'),
    );
    expect(second?.textContent).toBe('So0° bis ?0 cm Neuschnee');
  });

  it.each([
    ['before midnight in Munich', '2026-12-25T22:59:00Z', '2026-12-25', 'Sa'],
    ['after midnight in Munich', '2026-12-25T23:01:00Z', '2026-12-25', 'So'],
    ['on the day of 25 hours', '2026-10-24T22:30:00Z', '2026-10-24', 'Mo'],
    ['in the last hour of that day', '2026-10-25T22:59:00Z', '2026-10-24', 'Mo'],
    ['on the day of 23 hours', '2027-03-27T23:30:00Z', '2027-03-27', 'Mo'],
    ['in the last hour of this day', '2027-03-28T21:59:00Z', '2027-03-27', 'Mo'],
  ])('count the days of Munich %s', (_when, now, first, expected) => {
    expect(names(detail(daysFrom(first, 5), new Date(now)))[0]).toBe(expected);
  });

  it('are not there when the forecast names none', () => {
    const page = detail([day('2026-12-25')]);
    expect(page.querySelector('[data-testid="weather-days"]')).toBeNull();
    expect(page.querySelector('.days-title')).toBeNull();
    expect(page.querySelector('.strip')).not.toBeNull();
  });

  it.each(LANGS)('are called a model in %s', (lang) => {
    const page = detail(daysFrom('2026-12-26', 1), NOW, lang);
    expect(page.querySelector('.days-title')?.textContent).toMatch(/\((mod[eè]l|modell|modello)/i);
    expect(rows(page)[0]?.textContent).toMatch(/−6°.*2°.*4[.,]5 cm/);
  });
});
