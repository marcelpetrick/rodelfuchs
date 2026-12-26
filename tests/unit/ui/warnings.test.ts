// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Trip, UiLang, Weather } from '../../../src/contract/types';
import { createTranslator, loadLanguage } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { renderDetail } from '../../../src/ui/detail';
import { h } from '../../../src/ui/dom';
import { defaultSettings } from '../../../src/ui/settings';
import { destination, NOW, trip, weather } from '../../fixtures/ui/fixture';

const actions = {
  back: vi.fn(),
  favourite: vi.fn(),
  compare: vi.fn(),
  measure: vi.fn(),
  showOnMap: vi.fn(),
};
const detail = (change: Partial<Trip>, lang: UiLang = 'de', now = NOW): HTMLElement =>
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
        now,
      },
      actions,
    ),
  );
const textOf = (page: HTMLElement, id: string): string | undefined =>
  page.querySelector(`[data-testid="${id}"]`)?.textContent;

/** The same gusts and the same warmth in every hour of two days. */
const windy = (gustKmh: number | null, temperatureC: number): Weather =>
  weather({ hourly: weather().hourly.map((hour) => ({ ...hour, gustKmh, temperatureC })) });
const EVENING = new Date('2026-12-25T18:00:00Z');

beforeAll(() => Promise.all(LANGS.map(loadLanguage)));

describe('gusts and thaw in the detail', () => {
  it('are pointed out as weather of a model, with the hours', () => {
    const page = detail({ weather: windy(62.4, 4) });
    expect(textOf(page, 'gust-note')).toBe('Starke Böen bis 16 Uhr: 62 km/h (Modell)');
    expect(textOf(page, 'thaw-note')).toBe(
      'Tauwetter 9–16 Uhr (Modell): Der Schnee kann nass werden.',
    );
  });

  it('name tomorrow in the evening', () => {
    const page = detail({ weather: windy(62.4, 4) }, 'de', EVENING);
    expect(textOf(page, 'gust-note')).toContain('morgen 9–16 Uhr');
    expect(textOf(page, 'thaw-note')).toContain('morgen 9–16 Uhr');
  });

  it('say nothing about calm or unknown wind, and nothing about thaw without snow', () => {
    const { snow } = trip();
    for (const gustKmh of [20, null]) {
      const page = detail({ weather: windy(gustKmh, 4), snow: { ...snow, depthCm: null } });
      expect(textOf(page, 'gust-note')).toBeUndefined();
      expect(textOf(page, 'thaw-note')).toBeUndefined();
      expect(page.querySelector('.strip')).not.toBeNull();
    }
  });

  it.each(LANGS)('have words in %s for today and tomorrow', (lang) => {
    const words = [NOW, EVENING].flatMap((now) => {
      const page = detail({ weather: windy(62.4, 4) }, lang, now);
      return [textOf(page, 'gust-note'), textOf(page, 'thaw-note')];
    });
    expect(new Set(words).size).toBe(4);
    for (const word of words) expect(word).toMatch(/mod[eè]l/i);
    expect(words[0]).toContain('62 km/h');
  });
});

describe('official warnings in the detail', () => {
  const links = (page: HTMLElement): HTMLAnchorElement[] => [
    ...page.querySelectorAll<HTMLAnchorElement>('[data-testid="official-warnings"] a'),
  ];

  it('open the page of the authority in a new tab', () => {
    const found = links(detail({ destination: destination({ region: 'Tegernsee' }) }));
    expect(found.map(({ textContent }) => textContent)).toEqual([
      'Lawinen: Lawinenwarndienst Bayern',
      'Wetter: Deutscher Wetterdienst',
    ]);
    for (const { target, rel, href } of found) {
      expect([target, rel, new URL(href).protocol]).toEqual(['_blank', 'noopener', 'https:']);
    }
    // The detail is drawn again with each new answer. The key keeps the focus on the link.
    expect(found.map(({ dataset }) => dataset['focus'])).toEqual([
      'warning-avalanche',
      'warning-weather',
    ]);
  });

  it('are there without a forecast, and say that the page does not read them', () => {
    const page = detail({ destination: destination({ region: 'Tegernsee' }), weather: null });
    expect(links(page)).toHaveLength(2);
    expect(page.textContent).toContain('RodelFuchs liest diese Warnungen nicht');
  });

  it('leave out what is not known', () => {
    const only = links(detail({ destination: destination({ region: 'Harz' }) }));
    expect(only.map(({ textContent }) => textContent)).toEqual(['Wetter: Deutscher Wetterdienst']);
    const none = detail({ destination: destination({ country: 'IT', region: 'Trentino' }) });
    expect(links(none)).toEqual([]);
    expect(none.textContent).not.toContain('Amtliche Warnungen');
  });
});
