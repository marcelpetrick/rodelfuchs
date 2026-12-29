// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { createTranslator } from '../../../src/i18n';
import { lastError, report } from '../../../src/ui/report';
import { SETTINGS_KEY } from '../../../src/ui/settings';
import { buildTrips, FixtureClient } from '../../fixtures/ui/fixture';
import {
  all,
  byId,
  choose,
  click,
  media,
  mediaListeners,
  polyfill,
  small,
  start,
  type Harness,
} from './setup';

let page: Harness | null = null;
let log: MockInstance;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const text = (id: string): string => byId(id).textContent ?? '';
const fail = (message: string) => (): never => {
  throw new Error(message);
};

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  mediaListeners.length = 0;
  localStorage.clear();
  history.replaceState(null, '', '/');
  log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'geolocation');
});

describe('a browser without the popover API', () => {
  const isOpen = (): boolean => byId('more').classList.contains('is-open');

  beforeEach(() => {
    const { matches } = Element.prototype;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
      if (selector.includes(':popover-open')) throw new SyntaxError('unknown pseudo-class');
      return matches.call(this, selector);
    });
  });

  it('still shows live data', () => {
    const { emit } = run();
    emit({ sources: [] });
    expect(text('progress')).toBe('Lade Daten …');
  });

  it('opens the menu with a class and keeps it open during a redraw', () => {
    const { emit } = run();
    expect(isOpen()).toBe(false);
    click('menu');
    expect(isOpen()).toBe(true);
    expect(byId('menu').getAttribute('aria-expanded')).toBe('true');
    emit({ loading: true });
    expect(isOpen()).toBe(true);
    click('menu');
    expect(isOpen()).toBe(false);
  });

  it('closes only the language list on the first Escape', () => {
    run();
    const style = document.createElement('style');
    style.textContent = '.more.is-open { display: grid; }';
    byId('panel').append(style);
    click('menu');
    click('lang-switch');
    const escape = (): void =>
      void (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    byId('lang-en').focus();
    escape();
    expect(byId('lang-menu').hidden).toBe(true);
    expect(isOpen()).toBe(true);
    escape();
    expect(isOpen()).toBe(false);
  });

  it('closes the menu on Escape, on a press beside it and in the wide layout', () => {
    run();
    // The own style sheet of jsdom knows popovers and hides them. An old browser does not.
    const style = document.createElement('style');
    style.textContent = '.more.is-open { display: grid; }';
    byId('panel').append(style);
    const down = (id: string): void =>
      void byId(id).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    const key = (name: string): void =>
      void document.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
    click('menu');
    down('theme-switch');
    down('menu');
    key('a');
    expect(isOpen()).toBe(true);
    byId('theme-switch').focus();
    key('Escape');
    expect(isOpen()).toBe(false);
    expect((document.activeElement as HTMLElement).dataset['testid']).toBe('menu');
    click('menu');
    down('panel');
    expect(isOpen()).toBe(false);
    click('menu');
    for (const listener of mediaListeners) listener();
    expect(isOpen()).toBe(false);
  });
});

it('closes the menu of a browser with popovers in the wide layout', () => {
  const hidePopover = vi.fn();
  const showPopover = vi.fn();
  Object.assign(HTMLElement.prototype, { showPopover, hidePopover });
  const { matches } = Element.prototype;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
    return selector === ':popover-open' || matches.call(this, selector);
  });
  try {
    run();
    hidePopover.mockClear();
    click('menu');
    expect(byId('more').classList.contains('is-open')).toBe(false);
    for (const listener of mediaListeners) listener();
    expect(hidePopover).toHaveBeenCalled();
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
    Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
  }
});

it('shows messages inside the sources window while it is open', async () => {
  const { client } = run();
  click('sources');
  expect(byId('source-status').getAttribute('role')).toBe('status');
  expect(byId('source-panel').contains(byId('source-status'))).toBe(true);
  client.refreshResult = false;
  click('source-refresh');
  await vi.advanceTimersByTimeAsync(0);
  expect(text('source-status')).toBe('Gerade erst geladen. Bitte warte kurz.');
  expect(byId('live-region').className).toBe('toast');
  click('clear-cache');
  await vi.advanceTimersByTimeAsync(0);
  expect(text('source-status')).toBe('Der Speicher ist leer.');
  click('dialog-close');
  click('refresh');
  await vi.advanceTimersByTimeAsync(0);
  expect(text('live-region')).toContain('warte kurz');
});

describe('report', () => {
  it('logs the error and keeps its text without addresses and positions', () => {
    const error = new TypeError('Bad https://example.org/a?lat=48.12#x at (48.1351, 11.5820)');
    report(error, 'list');
    expect(log).toHaveBeenCalledWith('[RodelFuchs] list', error);
    expect(lastError()).toBe('list: TypeError: Bad https://example.org/a at (…, …)');
    report('plain', 'worker');
    expect(lastError()).toBe('worker: plain');
  });

  it('cuts a long text without breaking a character', () => {
    const family = '👨‍👩‍👧';
    report(family.repeat(500), 'page');
    expect(lastError()).toBe(`page: ${family.repeat(200)}…`);
    vi.stubGlobal('Intl', {});
    report('é'.repeat(201), 'page');
    vi.unstubAllGlobals();
    expect(lastError()).toBe(`page: ${'é'.repeat(200)}…`);
  });

  it('is used when the places or the client cannot start', () => {
    run({ loadRegistry: fail('no places'), createClient: fail('no client') });
    expect(log).toHaveBeenCalledWith('[RodelFuchs] places', new Error('no places'));
    expect(log).toHaveBeenCalledWith('[RodelFuchs] data', new Error('no client'));
    click('sources');
    expect(text('last-error')).toBe('Letzter Fehler: data: Error: no client');
  });

  it('is used when a record breaks the list', () => {
    let broken = false;
    const { emit } = run({
      buildTrips: (...input) => {
        if (broken) throw new Error('bad record');
        return buildTrips(...input);
      },
    });
    broken = true;
    emit({});
    expect(log).toHaveBeenCalledWith('[RodelFuchs] list', new Error('bad record'));
  });

  it('is used once for each error of the worker', () => {
    const { emit } = run();
    const worker = { ...small().worker, failure: { message: 'Error: broken' } };
    emit({ worker });
    emit({ worker: { ...worker, messages: 9 } });
    expect(log).toHaveBeenCalledTimes(1);
    expect(lastError()).toBe('worker: Error: broken');
  });

  it('is used for errors that nobody caught, and the banner says so', () => {
    const { app } = run();
    click('sources');
    window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop' }));
    const rejected = (reason: unknown): void =>
      void window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }));
    expect(byId('banner').hidden).toBe(true);
    rejected(new Error('late'));
    expect(text('banner')).toContain('Fehler');
    expect(text('last-error')).toContain('page: Error: late');
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('draw') }));
    expect(text('last-error')).toContain('page: Error: draw');
    page?.emit({});
    expect(byId('banner').hidden).toBe(false);
    app.dispose();
    page = null;
    log.mockClear();
    // Without any listener the test runner takes the error for its own.
    const listener = vi.fn();
    window.addEventListener('error', listener, { once: true });
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('x') }));
    expect(listener).toHaveBeenCalledOnce();
    expect(log).not.toHaveBeenCalled();
  });
});

it('ignores a position that arrives after a newer choice', () => {
  const getCurrentPosition = vi.fn();
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition },
    configurable: true,
  });
  run();
  click('distance-tool');
  choose('origin', 'me');
  choose('origin', 'trudering');
  const [done, denied] = getCurrentPosition.mock.calls[0] as [(p: unknown) => void, () => void];
  done({ coords: { latitude: 48.4, longitude: 11.1 } });
  expect(byId<HTMLSelectElement>('origin').value).toBe('trudering');
  const before = text('live-region');
  denied();
  expect(text('live-region')).toBe(before);
});

it('does not call saved favourites missing when they are only not loaded', () => {
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({ favourites: ['live:gone'], onlyFavourites: true }),
  );
  run();
  expect(all('card')).toHaveLength(0);
  expect(text('panel')).not.toContain('noch keine Favoriten');
  expect(text('panel')).toContain('gespeicherten Orte sind gerade nicht geladen');
});

describe('a count of one', () => {
  const de = createTranslator('de');
  const en = createTranslator('en');

  it.each([
    ['sources.records', '1 Eintrag', '1 entry'],
    ['list.hidden', '1 Ort ausgeblendet', '1 place hidden'],
    ['compare.open', 'Noch ein Ziel wählen', 'Choose one more place'],
    ['marker.cluster.destination', '1 Rodelplatz, vergrößern', '1 sledding place, zoom in'],
    ['marker.cluster.station', '1 Schneestation, vergrößern', '1 snow station, zoom in'],
  ] as const)('is singular in %s', (key, german, english) => {
    expect(de.t(key, { count: 1 })).toBe(german);
    expect(en.t(key, { count: de.number(1) })).toBe(english);
    expect(de.t(key, { count: 2 })).not.toBe(german.replace('1', '2'));
  });

  it('is singular for sources and stations', async () => {
    const [source] = small().sources;
    const [station] = small().stations;
    if (!source || !station) throw new Error('no data');
    run({}, new FixtureClient(small({ sources: [source], stations: [station] })));
    expect(text('progress')).toContain('/1 Quelle geladen');
    click('refresh');
    await vi.advanceTimersByTimeAsync(0);
    expect(text('live-region')).toContain(', 1 Station.');
  });
});
