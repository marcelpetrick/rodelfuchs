// SPDX-License-Identifier: GPL-3.0-or-later
// Findings of the review of the whole code on 2026-12-28 (step P16 in docs/plan.md).
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEXTS } from '../../../src/i18n/texts';
import { createTranslator } from '../../../src/i18n';
import { renderStation } from '../../../src/ui/detail';
import { BAR_COLOURS } from '../../../src/ui/effects';
import { nextDay } from '../../../src/ui/format';
import { decodeUrl, defaultSettings, encodeUrl, SETTINGS_KEY } from '../../../src/ui/settings';
import { destination, NOW, station, weather } from '../../fixtures/ui/fixture';
import {
  all,
  byId,
  choose,
  click,
  media,
  mediaListeners,
  polyfill,
  start,
  type Harness,
} from './setup';

let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const openFirst = (): void => document.querySelector<HTMLElement>('.card-open')?.click();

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
  document.head.replaceChildren();
  document.body.replaceChildren();
});

describe('new data', () => {
  it('leaves the focus on the same link of an open place', () => {
    const { emit } = run();
    openFirst();
    const links = (): HTMLElement[] => [
      ...document.querySelectorAll<HTMLElement>('.panel-body a[href]'),
    ];
    const count = links().length;
    expect(count).toBeGreaterThan(3);
    for (let index = 0; index < count; index += 1) {
      links()[index]?.focus();
      emit({ loading: true });
      expect(links().indexOf(document.activeElement as HTMLElement)).toBe(index);
    }
  });

  it('leaves the focus on the website of a place that is worth a look', () => {
    const { emit } = run();
    click('filters-open');
    choose('filter-snow', '200', 'input');
    click('filter-done');
    const link = (): HTMLElement | null =>
      document.querySelector<HTMLElement>('[data-focus^="answer-site-"]');
    const name = link()?.dataset['focus'];
    expect(name).toBeDefined();
    link()?.focus();
    emit({ loading: true });
    expect((document.activeElement as HTMLElement).dataset['focus']).toBe(name);
  });

  it('scrolls to the link again only for the keyboard', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { emit } = run();
    openFirst();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    document.querySelector<HTMLElement>('.panel-body a[href]')?.focus();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 10,
      bottom: 30,
      height: 20,
      left: 10,
      right: 60,
      width: 50,
    } as DOMRect);
    scroll.mockClear();
    emit({ loading: true });
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
    document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    scroll.mockClear();
    emit({ loading: false });
    expect(scroll).not.toHaveBeenCalled();
  });

  it('takes a place that is gone out of the comparison, but not while the sources load', () => {
    const { emit } = run({ loadRegistry: () => [] });
    const liveDestinations = [destination({ id: 'live' })];
    emit({ liveDestinations });
    openFirst();
    click('compare-toggle');
    expect(byId('compare-open').closest<HTMLElement>('[hidden]')).toBeNull();
    emit({ loading: true });
    expect(byId('compare-open').closest('[hidden]')).toBeNull();
    emit({ loading: false });
    expect(byId('compare-open').closest('[hidden]')).not.toBeNull();
  });
});

describe('a visit', () => {
  it('opens the station of before again after a reload', () => {
    const id = 'test:0';
    for (const opened of [true, false]) {
      history.replaceState({ opened, station: id, view: null, link: 0 }, '', '/');
      run();
      expect(all('station-detail')).toHaveLength(1);
      expect(history.state).toMatchObject({ opened, station: id });
      page?.app.dispose();
      page = null;
    }
  });

  it('gives up a station that loads late when the visitor uses the list by then', () => {
    history.replaceState({ opened: false, station: 'late', view: null, link: 0 }, '', '/');
    const { emit } = run();
    expect(all('card').length).toBeGreaterThan(0);
    byId('sort').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(history.state).toMatchObject({ station: null });
    emit({ stations: [station({ id: 'late' })] });
    expect(all('station-detail')).toHaveLength(0);
  });

  it('adds an entry for a place while a station is still missing', () => {
    history.replaceState({ opened: false, station: 'late', view: null, link: 0 }, '', '/');
    run();
    const before = history.length;
    openFirst();
    expect(history.length).toBe(before + 1);
    expect(history.state).toMatchObject({ opened: true, station: null });
  });

  it('shows all points also when the boxes leave no room on the map', () => {
    const { app } = run();
    const points = [
      { lat: 47, lon: 10.5 },
      { lat: 48, lon: 12.5 },
    ];
    app.map.fit(points);
    const free = app.map.view().zoom;
    app.map.fit(points, { top: 590, right: 790 });
    expect(app.map.view().zoom).toBeLessThan(free);
  });

  it('through a link does not hide places behind the own favourites, and keeps the choice', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ onlyFavourites: true, favourites: [] }));
    history.replaceState(null, '', '#map=8/47.5/11.5');
    run();
    expect(all('card').length).toBeGreaterThan(0);
    // Also after a reload, until the visitor uses the switch.
    page?.app.dispose();
    run();
    expect(all('card').length).toBeGreaterThan(0);
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')).toMatchObject({
      onlyFavourites: true,
    });
  });

  it('follows the switch for the favourites again once somebody uses it', () => {
    history.replaceState(null, '', '#map=8/47.5/11.5');
    run();
    expect(history.state).toMatchObject({ shared: true });
    click('only-favourites');
    expect(history.state).toMatchObject({ shared: false });
    page?.app.dispose();
    run();
    expect(all('card')).toHaveLength(0);
  });

  it('goes back to the own start point and favourites after a pasted link', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ onlyFavourites: true, favourites: [] }));
    run();
    const own = { hash: location.hash, state: history.state as unknown };
    const start = (): string | undefined => byId('list-start').textContent;
    expect(start()).toContain('München');
    history.replaceState(null, '', '#map=8/47.5/11.5&km=400&from=trudering');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(start()).toContain('Trudering');
    expect(all('card').length).toBeGreaterThan(0);
    history.replaceState(own.state, '', own.hash);
    window.dispatchEvent(new PopStateEvent('popstate', { state: own.state }));
    expect(start()).toContain('München');
    expect(all('card')).toHaveLength(0);
  });

  it('through a link measures from the start point of the sender', () => {
    const sender = defaultSettings();
    const link = (): string => encodeUrl(sender, { lat: 47.5, lon: 11.5, zoom: 8 }, null);
    sender.origin = 'trudering';
    expect(link()).not.toContain('from=');
    sender.filters.maxDistanceKm = 40;
    expect(link()).toContain('from=trudering');
    expect(decodeUrl(link(), defaultSettings()).settings.origin).toBe('trudering');
    sender.origin = 'munich';
    const receiver = { ...defaultSettings(), origin: 'trudering' as const };
    expect(decodeUrl(link(), receiver).settings.origin).toBe('munich');
    sender.filters.maxDistanceKm = null;
    expect(decodeUrl(link(), receiver).settings.origin).toBe('trudering');
  });
});

describe('values', () => {
  it('show no change instead of a minus zero', () => {
    const parts = renderStation(
      createTranslator('de'),
      station({ change24hCm: -0.4, change48hCm: 0.4, change72hCm: -1.6 }),
      () => undefined,
      NOW,
    );
    document.body.append(...parts.filter((part) => part instanceof Node));
    expect(document.body.textContent).toContain('0 / 0 / −2 cm');
  });

  it('count a gap beside zero as unknown, but keep a known amount', () => {
    const water = (...rain: (number | null)[]): (number | null)[] => {
      const [first] = weather().hourly;
      if (!first) throw new Error('no hour');
      const hourly = rain.map((rainMm, index) => ({
        ...first,
        time: new Date(
          Math.ceil(NOW.getTime() / 3_600_000) * 3_600_000 + index * 3_600_000,
        ).toISOString(),
        rainMm,
      }));
      return nextDay(weather({ hourly }), NOW).map((slot) => slot.rainMm);
    };
    expect(water(0, 0, 0)).toEqual([0]);
    expect(water(0, null, 0)).toEqual([null]);
    expect(water(0, null, 2)).toEqual([2]);
  });
});

describe('looks', () => {
  it('give the bar of the browser the chosen theme, in the colours of index.html', () => {
    const html = readFileSync('index.html', 'utf8');
    const tags = html.match(/<meta name="theme-color"[^>]*>/g) ?? [];
    expect(tags).toHaveLength(2);
    expect(tags[0]).toContain(BAR_COLOURS.light);
    expect(tags[1]).toContain(BAR_COLOURS.dark);
    document.head.innerHTML = tags.join('');
    localStorage.setItem('rodelfuchs.theme', 'dark');
    run();
    const colours = [...document.querySelectorAll('meta')].map((tag) => tag.content);
    expect(colours).toEqual([BAR_COLOURS.dark, BAR_COLOURS.dark]);
  });

  it('leave no listener behind', () => {
    const before = mediaListeners.length;
    run();
    expect(mediaListeners.length).toBeGreaterThan(before);
    page?.app.dispose();
    page = null;
    expect(mediaListeners).toHaveLength(before);
  });

  it('use every text', () => {
    const code = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts') && !name.startsWith('i18n'))
      .map((name) => readFileSync(`src/${name}`, 'utf8'))
      .join('\n');
    const starts = [...code.matchAll(/`([a-z][\w.-]*\.)\$\{/gi)].map(([, start]) => start ?? '');
    const unused = Object.keys(TEXTS).filter(
      (key) =>
        !code.includes(`'${key}'`) &&
        !code.includes(`'${key.replace(/\.one$/, '')}'`) &&
        !starts.some((start) => key.startsWith(start)),
    );
    expect(unused).toEqual([]);
  });
});
