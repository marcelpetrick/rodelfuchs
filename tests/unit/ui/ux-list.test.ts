// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Destination, Trip } from '../../../src/contract/types';
import { buildTrips, loadRegistry } from '../../../src/domain';
import { createTranslator, loadLanguage } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { destination, FixtureClient, station, trip, weather } from '../../fixtures/ui/fixture';
import { renderStation } from '../../../src/ui/detail';
import { all, byId, choose, click, media, polyfill, small, start, type Harness } from './setup';

let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const text = (id: string): string => byId(id).textContent ?? '';
const open = (id: string): void =>
  document.querySelector<HTMLElement>(`[data-focus="card-${id}"]`)?.click();
const place = (id: string, change: Partial<Trip> = {}, more: Partial<Destination> = {}): Trip =>
  trip({ ...change, destination: destination({ id, name: `Ort ${id}`, ...more }) });
/** Starts the page with exactly these places. */
const show = (trips: Trip[], client = new FixtureClient(small())): Harness =>
  run(
    { loadRegistry: () => trips.map((entry) => entry.destination), buildTrips: () => trips },
    client,
  );
/** Without a snow depth no place is worth a look, so the short row shows. */
const bare = (): Trip => place('bare', { snow: { ...trip().snow, depthCm: null } });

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
  Reflect.deleteProperty(navigator, 'geolocation');
  vi.useRealTimers();
});

describe('the first load', () => {
  const LOADING = 'Lade Daten …';
  const NOTHING = 'Kein Ziel ist sicher bestätigt';

  it('says that the page loads until the first answer, and not at a refresh', () => {
    const { emit } = show([bare()], new FixtureClient(null));
    expect(text('empty-pass')).toContain(LOADING);
    emit({ loading: true });
    expect(text('empty-pass')).toContain(LOADING);
    expect(text('empty-pass')).not.toContain(NOTHING);
    emit({ loading: false });
    expect(text('empty-pass')).toContain(NOTHING);
    emit({ loading: true });
    expect(text('empty-pass')).toContain(NOTHING);
  });

  it('ends with the first forecast or the first status', () => {
    const { emit } = show([bare()], new FixtureClient(small({ loading: true })));
    expect(text('empty-pass')).toContain(LOADING);
    emit({ loading: true, weather: { bare: weather() } });
    expect(text('empty-pass')).toContain(NOTHING);
    page?.app.dispose();
    const next = show([bare()], new FixtureClient(small({ loading: true })));
    next.emit({ loading: true, liveDestinations: [destination({ id: 'live' })] });
    expect(text('empty-pass')).toContain(NOTHING);
  });

  it('does not wait for data that cannot come', () => {
    run({
      createClient: () => {
        throw new Error('no client');
      },
      loadRegistry: () => [bare().destination],
      buildTrips: () => [bare()],
    });
    expect(text('empty-pass')).toContain(NOTHING);
  });
});

describe('hidden places', () => {
  /** The invented places keep their reasons, whatever the filters say. */
  const real = (): Harness => run({ loadRegistry, buildTrips });
  const badge = (): string | undefined =>
    byId('filters-open').querySelector('.filter-count')?.textContent ?? undefined;

  it('can be shown again beside their number, and the search stays', () => {
    real();
    expect(all('list-reset')).toHaveLength(0);
    click('filters-open');
    choose('filter-distance', '40');
    click('filter-done');
    expect(text('list-hidden')).toContain('ausgeblendet');
    choose('search', 'e', 'input');
    vi.advanceTimersByTime(300);
    click('only-favourites');
    click('list-reset');
    expect(all('list-hidden')).toHaveLength(0);
    expect(all('list-reset')).toHaveLength(0);
    expect(byId('only-favourites').getAttribute('aria-pressed')).toBe('false');
    expect(byId<HTMLInputElement>('search').value).toBe('e');
    expect(location.hash).not.toContain('40');
    expect(badge()).toBeUndefined();
  });

  it('need only one button, whatever hides them', () => {
    real();
    click('quick-local-tip');
    expect(all('list-hidden')).toHaveLength(1);
    expect(all('list-reset')).toHaveLength(1);
    click('filters-open');
    choose('filter-distance', '40');
    expect(all('list-reset')).toHaveLength(1);
    click('list-reset');
    expect(all('list-hidden')).toHaveLength(0);
    expect(all('list-reset')).toHaveLength(0);
  });

  it('counts the active filters on the button, also for a screen reader', () => {
    real();
    expect(badge()).toBeUndefined();
    expect(byId('filters-open').getAttribute('aria-label')).toBeNull();
    click('filters-open');
    choose('filter-distance', '40');
    expect(badge()).toBe('1');
    click('filter-country-IT');
    expect(badge()).toBe('2');
    expect(byId('filters-open').getAttribute('aria-label')).toBe('Filter, 2 aktiv');
    click('filter-country-IT');
    expect(badge()).toBe('1');
    click('filter-reset');
    expect(badge()).toBeUndefined();
  });
});

describe('the start point in the filter window', () => {
  it('changes the distances of the list', () => {
    run();
    expect(text('list-start')).toContain('Luftlinie ab München, Zentrum');
    click('filters-open');
    choose('filter-origin', 'trudering');
    expect(text('list-start')).toContain('Luftlinie ab München-Trudering');
    expect(byId<HTMLSelectElement>('filter-origin').value).toBe('trudering');
    click('filter-reset');
    expect(byId<HTMLSelectElement>('filter-origin').value).toBe('trudering');
  });

  it('asks for the position only after the choice and answers in the window', () => {
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition },
      configurable: true,
    });
    run();
    click('filters-open');
    expect(getCurrentPosition).not.toHaveBeenCalled();
    choose('filter-origin', 'me');
    expect(text('origin-status')).toContain('Standort wird gesucht');
    const [done, failed] = getCurrentPosition.mock.calls[0] as [(p: unknown) => void, () => void];
    failed();
    expect(text('origin-status')).toContain('nicht verfügbar');
    expect(byId<HTMLSelectElement>('filter-origin').value).toBe('munich');
    done({ coords: { latitude: 48.4321, longitude: 11.1234 } });
    expect(text('origin-status')).toBe('');
    expect(text('filters')).toContain('bleibt in deinem Browser');
    expect(text('list-start')).toContain('Mein Standort');
    expect(location.hash).not.toContain('48.43');
    click('filter-done');
    // The messages go to the page again.
    click('refresh');
    expect(text('live-region')).toContain('neu geladen');
  });
});

describe('the details', () => {
  it('show the main things first: price, warning, website, route and map (REQ-092)', () => {
    const page = { title: 'Seite', url: 'https://example.org/tip' };
    show([place('one', {}, { category: 'mapped', recommendations: [page] })]);
    open('one');
    const parts: [string, string][] = [
      ['.detail-status', 'state'],
      ['[data-testid="detail-price"]', 'price'],
      ['[data-testid="detail-reasons"]', 'check before the drive'],
      ['[data-testid="website"]', 'website'],
      ['[data-testid="directions"]', 'route'],
      ['[data-focus="show-on-map"]', 'map'],
      ['[data-focus="compare"]', 'compare'],
      ['h3', ''],
      ['.view > .warning', 'no promise'],
    ];
    const order = [
      ...byId('detail').querySelectorAll(parts.map(([selector]) => selector).join()),
    ].map(
      (element) =>
        parts.find(([selector]) => element.matches(selector))?.[1] || element.textContent,
    );
    expect(order).toEqual([
      'state',
      'price',
      'check before the drive',
      'website',
      'route',
      'map',
      'compare',
      'Aus OpenStreetMap',
      'Schnee',
      'Wetter, nächste 24 Stunden',
      'Amtliche Warnungen',
      'Familienpreis',
      'Der Rodelplatz',
      'Empfohlen von',
      'no promise',
    ]);
  });

  it('give the main buttons two columns, and one line for each address on paper', () => {
    const css = readFileSync('src/styles/main.css', 'utf8').replace(/\s+/g, ' ');
    // In rem: with 200 % text each button has a row of its own.
    expect(/\.links \{.*?\} \}/.exec(css)?.[0]).toContain('> * { flex: 1 1 8.125rem; }');
    const print = css.slice(css.indexOf('@media print {'));
    expect(print).toMatch(/\.links \.chip,[^{}]*\{ display: none !important; \}/);
    expect(print).toContain('.links .button { flex-basis: 100%; }');
  });

  it('give the panel its name', () => {
    show([place('one')]);
    const name = (): string | null | undefined =>
      document.getElementById(byId('panel').getAttribute('aria-labelledby') ?? '')?.textContent;
    expect(name()).toBe('Wohin heute?');
    open('one');
    expect(name()).toBe('Ort one');
    const parts = renderStation(createTranslator('de'), station(), () => undefined);
    const title = parts.find((part) => part instanceof HTMLHeadingElement);
    expect(title?.id).toBe('list-title');
  });
});

describe('the words', () => {
  it('promise no phone number and name the start once', async () => {
    show([place('one')]);
    expect(text('empty-pass')).toContain('Blick auf die Webseite');
    expect(text('empty-pass')).toContain('km Luftlinie');
    expect(text('empty-pass')).not.toContain('München');
    expect(text('card')).toContain('km Luftlinie');
    expect(text('card')).not.toContain('München');
    expect(createTranslator('de').t('weathermap.afternoon')).toBe('Morgen Nachmittag');
    for (const lang of LANGS) {
      await loadLanguage(lang);
      const title = createTranslator(lang).t('answer.title');
      expect(title, lang).not.toMatch(/Anruf|call|appel|llamar|telefon/);
      expect(title, lang).toMatch(/Webseite|website|page web|web|sito/);
    }
  });
});
