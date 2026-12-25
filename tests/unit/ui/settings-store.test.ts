// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, loadSettings, SETTINGS_KEY, THEME_KEY } from '../../../src/ui/settings';
import { settingsStore } from '../../../src/ui/settings-store';
import { all, byId, choose, click, media, polyfill, start, type Harness } from './setup';

const WIDE = '(min-width: 56.25em)';
const LINK = '#map=9/47.5000/11.5000&lang=en&snow=35';
let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const store = (value: object): void => localStorage.setItem(SETTINGS_KEY, JSON.stringify(value));
const settle = (): void => void vi.advanceTimersByTime(20);
const star = (): void => document.querySelector<HTMLElement>('.star')?.click();
const paste = (hash: string): void => {
  location.hash = hash;
  settle();
};
const back = (): void => {
  history.back();
  settle();
};

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  media.set('(prefers-reduced-motion: reduce)', true);
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the settings store', () => {
  it('writes only what changed, also inside filters, family and layers', () => {
    store({ sort: 'distance', filters: { minSnowCm: 40, maxDistanceKm: 60 }, layers: 7 });
    const { save } = settingsStore;
    save({ filters: { kind: 'hill' }, layers: { empty: true } });
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '')).toEqual({
      sort: 'distance',
      filters: { minSnowCm: 40, maxDistanceKm: 60, kind: 'hill' },
      layers: { empty: true },
    });
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    save({ theme: 'dark' });
    expect(loadSettings()).toMatchObject({ theme: 'dark', sort: 'distance' });
  });

  it('starts again from damaged settings', () => {
    localStorage.setItem(SETTINGS_KEY, '{');
    settingsStore.save({ lang: 'en' });
    expect(loadSettings()).toEqual({ ...defaultSettings(), lang: 'en' });
  });

  it('adds and removes one star in the stored list', () => {
    store({ favourites: ['a', 'b', 3] });
    const { star: mark } = settingsStore;
    mark('c', true);
    mark('c', true);
    mark('a', false);
    expect(loadSettings().favourites).toEqual(['b', 'c']);
  });

  it('works without storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() => settingsStore.save({ theme: 'dark' })).not.toThrow();
  });
});

describe('a shared link', () => {
  it('does not replace the saved settings of the visitor', () => {
    media.set(WIDE, true);
    store({ sort: 'distance', filters: { minSnowCm: 40, maxDistanceKm: 60 } });
    history.replaceState(null, '', LINK);
    run();
    expect(document.documentElement.lang).toBe('en');
    star();
    expect(loadSettings()).toMatchObject({
      lang: 'de',
      sort: 'distance',
      filters: { minSnowCm: 40, maxDistanceKm: 60 },
    });
    expect(loadSettings().favourites).toHaveLength(1);
    choose('sort', 'price');
    expect(loadSettings()).toMatchObject({ lang: 'de', sort: 'price', filters: { minSnowCm: 40 } });
  });

  it('stores every filter that the visitor resets', () => {
    store({ filters: { minSnowCm: 40, maxDistanceKm: 60 } });
    history.replaceState(null, '', LINK);
    run();
    click('filters-open');
    click('filter-reset');
    expect(loadSettings().filters).toEqual(defaultSettings().filters);
  });

  it('keeps the stars of two open tabs', () => {
    run();
    store({ favourites: ['from-the-other-tab'] });
    star();
    expect(loadSettings().favourites).toHaveLength(2);
    star();
    expect(loadSettings().favourites).toEqual(['from-the-other-tab']);
  });

  it('gives way to the earlier filters on "back", and returns on "forward"', () => {
    store({ filters: { minSnowCm: 25 } });
    run();
    paste(LINK);
    expect(location.hash).toContain('snow=35');
    expect(document.documentElement.lang).toBe('en');
    back();
    expect(document.documentElement.lang).toBe('de');
    expect(location.hash).toContain('snow=25');
    click('filters-open');
    expect(byId<HTMLInputElement>('filter-snow').value).toBe('25');
    click('filter-done');
    history.forward();
    settle();
    expect(document.documentElement.lang).toBe('en');
    expect(location.hash).toContain('snow=35');
  });

  it('is left by "back" to the open place before it, with its own map', () => {
    const { app } = run();
    document.querySelector<HTMLElement>('.card-open')?.click();
    const { hash } = location;
    paste(LINK);
    expect(all('list')).toHaveLength(1);
    back();
    expect(all('detail')).toHaveLength(1);
    expect(location.hash).toBe(hash);
    expect(app.map.view().zoom).toBe(11);
    back();
    expect(all('list')).toHaveLength(1);
    expect(app.map.view().zoom).toBe(8);
  });

  it('does not undo a setting that was changed while a place was open', () => {
    run();
    document.querySelector<HTMLElement>('.card-open')?.click();
    click('lang-switch');
    click('lang-en');
    back();
    expect(all('list')).toHaveLength(1);
    expect(document.documentElement.lang).toBe('en');
  });
});

it('keeps the stations off on a phone after another setting was saved', () => {
  run();
  click('lang-switch');
  click('lang-en');
  page?.app.dispose();
  history.replaceState(null, '', '/');
  run();
  expect(byId<HTMLInputElement>('layer-stations').checked).toBe(false);
});
