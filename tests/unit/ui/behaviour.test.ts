// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSnowfall } from '../../../src/ui/effects';
import { SETTINGS_KEY } from '../../../src/ui/settings';
import { destination, FixtureClient, station } from '../../fixtures/ui/fixture';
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

const REDUCED = '(prefers-reduced-motion: reduce)';
const WIDE = '(min-width: 56.25em)';
let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
/** Messages stand in the sources window while it is open. */
const live = (): string => (all('source-status')[0] ?? byId('live-region')).textContent ?? '';
const openCard = (index: number): void =>
  document.querySelectorAll<HTMLElement>('.card-open')[index]?.click();
/** The browser goes back in its own time. */
const closeDetail = (): void => {
  click('detail-back');
  vi.advanceTimersByTime(20);
};
const pointer = (target: EventTarget, type: string, y = 0, pointerType = 'mouse'): void => {
  target.dispatchEvent(
    Object.assign(new MouseEvent(type, { bubbles: true, clientY: y }), {
      pointerType,
      pointerId: 1,
    }),
  );
};
const stored = (): Record<string, unknown> =>
  JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Record<string, unknown>;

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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'startViewTransition');
  Reflect.deleteProperty(navigator, 'geolocation');
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('map', () => {
  const marker = (selector: string): HTMLElement =>
    document.querySelector<HTMLElement>(`.leaflet-marker-icon${selector}`) as HTMLElement;

  it('opens a station by mouse and a sledding place by keyboard', () => {
    media.set(REDUCED, true);
    media.set(WIDE, true);
    const { app } = run();
    app.map.map.setZoom(12, { animate: false });
    app.map.map.setView([47.6, 11.7], 12, { animate: false });
    page?.emit({
      stations: [station({ id: 'near', location: { lat: 47.6, lon: 11.7, elevationM: 1 } })],
    });
    marker('.station').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(byId('station-detail').textContent).toContain('63 cm');
    expect(byId('panel').textContent).toContain('Musterstein');
    expect(marker('.station.is-selected')).not.toBeNull();
    closeDetail();
    expect(all('station-detail')).toHaveLength(0);
    app.map.map.setView([47.71, 11.72], 12, { animate: false });
    const place = marker('.is-match');
    const key = (name: string): void => {
      place.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
    };
    key('a');
    expect(document.querySelector('[data-testid=website]')).toBeNull();
    key('Enter');
    expect(byId('panel').textContent).toContain('Musterhang Sonnenbichl');
    expect(marker('.is-selected')).not.toBeNull();
  });

  it('measures to a station, a place and any point', () => {
    media.set(REDUCED, true);
    media.set(WIDE, true);
    const { app } = run();
    app.map.map.setView([47.6, 11.7], 12, { animate: false });
    page?.emit({
      stations: [station({ id: 'near', location: { lat: 47.6, lon: 11.7, elevationM: 1 } })],
    });
    app.map.map.fire('click', { latlng: { lat: 47, lng: 11 } });
    expect(byId('distance-panel').hidden).toBe(true);
    click('distance-tool');
    expect(byId('distance-result').textContent).toContain('Tippe auf die Karte');
    app.map.map.fire('click', { latlng: { lat: 47, lng: 11 } });
    expect(byId('distance-result').textContent).toContain('Punkt auf der Karte');
    marker('.station').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(byId('distance-result').textContent).toContain('Musterstein');
    app.map.map.setView([47.71, 11.72], 12, { animate: false });
    marker('.is-match').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(byId('distance-result').textContent).toContain('Musterhang');
    expect(document.querySelector('.measure-label')?.textContent).toContain('km Luftlinie');
  });

  it('switches layers and follows changed data', () => {
    media.set(WIDE, true);
    run();
    const count = (selector: string): number => document.querySelectorAll(selector).length;
    expect(count('.place, .cluster-destination')).toBeGreaterThan(0);
    click('layer-destinations');
    expect(count('.place, .cluster-destination')).toBe(0);
    click('layer-destinations');
    click('layer-empty');
    expect(stored()['layers']).toEqual({ destinations: true, empty: true });
    page?.emit({ stations: [] });
    expect(count('.station, .cluster-station')).toBe(0);
  });

  it('zooms to all places, back to the start and to one place', () => {
    media.set(REDUCED, true);
    media.set(WIDE, true);
    const { app } = run();
    click('fit');
    click('home');
    expect(app.map.view()).toMatchObject({ zoom: 8 });
    openCard(0);
    byId('sheet-handle').click();
    expect(document.body.dataset['sheet']).toBe('full');
    document.querySelector<HTMLElement>('[data-focus="show-on-map"]')?.click();
    expect(document.body.dataset['sheet']).toBe('half');
    expect(app.map.view().lat).toBeCloseTo(47.71, 1);
    app.map.fit([]);
    expect(app.map.view().lat).toBeCloseTo(47.71, 1);
  });
});

describe('list', () => {
  it('sorts, keeps favourites and compares up to four places', () => {
    run();
    choose('sort', 'distance');
    expect(stored()['sort']).toBe('distance');
    click('only-favourites');
    expect(byId('panel').textContent).toContain('noch keine Favoriten');
    click('only-favourites');
    document.querySelector<HTMLElement>('.star')?.click();
    click('only-favourites');
    expect(all('card')).toHaveLength(1);
    openCard(0);
    document.querySelector<HTMLElement>('.star')?.click();
    expect(stored()['favourites']).toEqual([]);
    closeDetail();
    click('only-favourites');
    for (const index of [0, 1, 2, 3, 4]) {
      openCard(index);
      click('compare-toggle');
      closeDetail();
    }
    expect(live()).toContain('höchstens vier');
    click('compare-open');
    expect(byId('compare-dialog').querySelectorAll('thead th')).toHaveLength(4);
    click('dialog-close');
    click('compare-clear');
    expect(document.querySelector<HTMLElement>('.compare-bar')?.hidden).toBe(true);
  });

  it('asks for a second place before it opens the comparison (REQ-092)', () => {
    run();
    const button = (): HTMLElement => byId('compare-open');
    openCard(0);
    click('compare-toggle');
    expect(button().textContent).toBe('Noch ein Ziel wählen');
    expect(button().getAttribute('aria-disabled')).toBe('true');
    // It keeps its place for the Tab key, so a screen reader finds the words.
    expect(button().hasAttribute('disabled')).toBe(false);
    expect(button().className).toBe('button');
    click('compare-open');
    expect(all('compare-dialog')).toHaveLength(0);
    closeDetail();
    openCard(1);
    click('compare-toggle');
    expect(button().textContent).toBe('2 Ziele vergleichen');
    expect(button().hasAttribute('aria-disabled')).toBe(false);
    expect(button().className).toBe('button primary');
    click('compare-open');
    expect(byId('compare-dialog').querySelectorAll('thead th')).toHaveLength(2);
  });

  it('leaves room for two places of the comparison on a phone', () => {
    const css = readFileSync('src/styles/main.css', 'utf8').replace(/\s+/g, ' ');
    const table = css.slice(
      css.indexOf('.table-scroll {'),
      css.indexOf('/* Small things on top */'),
    );
    expect(table).toContain('tr > :first-child { min-width: 0;');
    // 302 px in a window of 360 px: 2 x 92 px for the places leave 118 px for the names.
    expect(table).toMatch(/@media \(max-width: 480px\) \{[^{}]*th, td \{ min-width: 84px;/);
  });

  it('shows the fox while the data loads', () => {
    run({ loadRegistry: () => [] }, new FixtureClient(small({ loading: true })));
    expect(byId('panel').textContent).toContain('Der Fuchs sucht Schnee');
    expect(byId('sources').className).toContain('is-loading');
  });

  it('asks once for the weather of live places', () => {
    const { client, emit } = run();
    const liveDestinations = [destination({ id: 'live:1' })];
    emit({ liveDestinations });
    emit({ liveDestinations });
    expect(client.weatherFor).toEqual(['live:1']);
  });

  it('draws once for several answers at the same time', () => {
    const { client } = run();
    client.emit(small());
    client.emit(small({ sources: [] }));
    vi.advanceTimersByTime(50);
    expect(byId('progress').textContent).toBe('Lade Daten …');
  });

  it('jumps to the list with the skip link', () => {
    run();
    document.querySelector<HTMLElement>('.skip')?.click();
    expect(document.activeElement?.id).toBe('list-title');
  });
});

describe('windows', () => {
  it('resets filters and family', () => {
    run();
    click('filters-open');
    choose('filter-snow', '60', 'input');
    click('adults-more');
    click('filter-reset');
    expect(byId<HTMLInputElement>('filter-snow').value).toBe('20');
    expect(byId('adults').textContent).toBe('2');
    click('filter-done');
    expect(all('filters')).toHaveLength(0);
  });

  it('opens help and about, and closes on a click beside the window', () => {
    run();
    click('help');
    expect(byId('help-dialog').textContent).toContain('Mit der Tastatur');
    byId('help-dialog').querySelector<HTMLElement>('h3')?.click();
    expect(all('help-dialog')).toHaveLength(1);
    byId('help-dialog').click();
    expect(all('help-dialog')).toHaveLength(0);
    click('about');
    expect(byId<HTMLAnchorElement>('about-release').href).toContain('/releases/tag/v');
    expect(byId('about-sbom').getAttribute('href')).toBe('./sbom.spdx.json');
    expect(byId('about-sbom-cyclonedx').getAttribute('href')).toBe('./sbom.cdx.json');
    expect(byId<HTMLAnchorElement>('about-missing').href).toContain('missing-place.yml');
    for (const words of ['EU-DEM layers', 'CC BY 3.0 AT', 'U.S. Geological Survey', 'ETOPO1']) {
      expect(byId('about-dialog').textContent).toContain(words);
    }
  });

  it('names a source without a safe address as plain text', () => {
    run({}, new FixtureClient(small({ sources: [{ ...small().sources[0], url: 'x' } as never] })));
    click('about');
    expect(byId('about-dialog').textContent).toContain('Testdienst Bergwetter (CC BY 4.0)');
  });

  it('follows new data in the source window and tells the end of a refresh', async () => {
    const { client, emit } = run();
    click('sources');
    emit({ loading: true });
    click('source-refresh');
    await vi.advanceTimersByTimeAsync(0);
    expect(live()).toBe('Die Daten werden neu geladen.');
    emit({ loading: false, worker: { mode: 'worker', messages: 99, lastRunMs: 1 } });
    expect(live()).toContain('Fertig: 2 von 5 Quellen');
    expect(byId('worker-state').textContent).toContain('99 Nachrichten');
    click('refresh');
    await vi.advanceTimersByTimeAsync(0);
    expect(live()).toContain('Fertig');
    client.refreshResult = false;
    click('refresh');
    await vi.advanceTimersByTimeAsync(0);
    expect(live()).toContain('warte kurz');
    client.refreshResult = new Error('x');
    click('refresh');
    await vi.advanceTimersByTimeAsync(0);
    expect(live()).toContain('nicht geklappt');
    click('clear-cache');
    await vi.advanceTimersByTimeAsync(0);
    expect(live()).toBe('Der Speicher ist leer.');
    client.clearResult = new Error('x');
    click('clear-cache');
    await vi.advanceTimersByTimeAsync(0);
    expect(live()).toContain('nicht geleert');
    click('dialog-close');
    emit({});
    vi.advanceTimersByTime(6000);
    expect(byId('live-region').className).toBe('toast');
  });

  it('does nothing on refresh when the data module is missing', async () => {
    run({
      createClient: () => {
        throw new Error('x');
      },
    });
    click('refresh');
    await vi.advanceTimersByTimeAsync(0);
    expect(live()).toBe('');
  });
});

describe('toolbar', () => {
  it('changes the theme, also with a view transition and with the system', () => {
    run();
    const theme = (): string | undefined => document.documentElement.dataset['theme'];
    expect(theme()).toBe('light');
    media.set('(prefers-color-scheme: dark)', true);
    for (const listener of mediaListeners) listener();
    expect(theme()).toBe('dark');
    click('theme-switch');
    expect(theme()).toBe('light');
    // A skipped effect rejects "ready". Without a catch the test run fails.
    const transition = vi.fn((update: () => void) => {
      update();
      return { ready: Promise.reject(new DOMException('skipped', 'AbortError')) };
    });
    Object.assign(document, { startViewTransition: transition });
    click('theme-switch');
    expect(theme()).toBe('dark');
    expect(transition).toHaveBeenCalledOnce();
    expect(byId('theme-switch').dataset['themeChoice']).toBe('dark');
  });

  it('copies the link or says where it is', async () => {
    run();
    click('share');
    await vi.advanceTimersByTimeAsync(0);
    expect(live()).toContain('Adresszeile');
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    click('share');
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#map=8/'));
    expect(live()).toBe('Link kopiert.');
  });

  it('prints, opens the menu and keeps it open while data arrives', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    run();
    click('menu');
    click('print');
    expect(print).toHaveBeenCalledOnce();
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
      return selector === ':popover-open' || matches.call(this, selector);
    });
    const showPopover = vi.fn();
    vi.stubGlobal('HTMLElement', HTMLElement);
    Object.assign(HTMLElement.prototype, { showPopover });
    page?.emit({});
    expect(showPopover).toHaveBeenCalled();
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
  });

  it('uses my position only after a choice and never stores it', () => {
    run();
    click('distance-tool');
    choose('origin', 'me');
    expect(live()).toContain('nicht verfügbar');
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition },
      configurable: true,
    });
    choose('origin', 'me');
    expect(live()).toContain('Standort wird gesucht');
    const [done, failed] = getCurrentPosition.mock.calls[0] as [(p: unknown) => void, () => void];
    failed();
    expect(live()).toContain('München, Zentrum');
    done({ coords: { latitude: 48.4321, longitude: 11.1234 } });
    expect(byId<HTMLSelectElement>('origin').value).toBe('me');
    expect(byId('distance-panel').textContent).toContain('bleibt in deinem Browser');
    expect(localStorage.getItem(SETTINGS_KEY)).not.toContain('48.43');
    expect(location.hash).not.toContain('48.43');
  });
});

describe('snowfall', () => {
  const context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
  };

  it('can be switched off and is off with reduced motion', () => {
    run();
    expect(all('snowfall-canvas')).toHaveLength(1);
    click('snowfall-switch');
    expect(all('snowfall-canvas')).toHaveLength(0);
    expect(stored()['snowfall']).toBe(false);
    page?.app.dispose();
    localStorage.clear();
    media.set(REDUCED, true);
    run();
    expect(byId('snowfall-switch').getAttribute('aria-checked')).toBe('false');
    expect(all('snowfall-canvas')).toHaveLength(0);
  });

  it('draws flakes, stops in a hidden tab and follows the window size', () => {
    HTMLCanvasElement.prototype.getContext = (() => context) as never;
    const snow = createSnowfall(() => 0.999);
    window.dispatchEvent(new Event('resize'));
    snow.set(true);
    vi.advanceTimersByTime(400);
    expect(context.arc).toHaveBeenCalled();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    const drawn = context.arc.mock.calls.length;
    vi.advanceTimersByTime(400);
    expect(context.arc).toHaveBeenCalledTimes(drawn);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    vi.stubGlobal('devicePixelRatio', 0);
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(100);
    expect(context.arc.mock.calls.length).toBeGreaterThan(drawn);
    snow.set(false);
  });
});

describe('tooltips', () => {
  it('appear for the mouse and the keyboard, not for touch, and close with Escape', () => {
    run();
    const tip = (): Element => [...document.querySelectorAll('.tooltip')].at(-1) as Element;
    const button = byId('filters-open');
    pointer(button, 'pointerover', 0, 'touch');
    expect(tip().className).toBe('tooltip');
    pointer(button, 'pointerover');
    pointer(button, 'pointerover');
    expect(tip().textContent).toContain('Schnee, Preis');
    expect(button.getAttribute('aria-describedby')).toBe('tooltip');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(tip().className).toContain('is-open');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(tip().className).toBe('tooltip');
    vi.stubGlobal('innerHeight', 5);
    const matches = vi.spyOn(button, 'matches').mockReturnValue(true);
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(tip().className).toContain('is-open');
    matches.mockReturnValue(false);
    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(tip().className).toBe('tooltip');
    pointer(document, 'pointerover');
    pointer(document.body, 'pointerover');
    expect(tip().className).toBe('tooltip');
  });
});

describe('bottom sheet', () => {
  it('cycles by click and snaps after a drag', () => {
    run();
    vi.stubGlobal('innerHeight', 1000);
    const handle = byId('sheet-handle');
    const panel = byId('panel');
    const state = (): string | undefined => panel.dataset['sheet'];
    expect(state()).toBe('half');
    handle.click();
    expect(state()).toBe('full');
    handle.click();
    expect(state()).toBe('peek');
    expect(handle.getAttribute('aria-expanded')).toBe('false');
    openCard(0);
    expect(state()).toBe('half');
    pointer(handle, 'pointermove', 10);
    pointer(handle, 'pointerup', 10);
    const drag = (from: number, to: number): void => {
      pointer(handle, 'pointerdown', from);
      pointer(handle, 'pointermove', from - 2);
      pointer(handle, 'pointermove', to);
      pointer(handle, 'pointerup', to);
      handle.click();
    };
    drag(900, 100);
    expect(state()).toBe('full');
    drag(900, 400);
    expect(state()).toBe('half');
    drag(900, 850);
    expect(state()).toBe('peek');
    expect(panel.style.height).toBe('');
  });
});

describe('main', () => {
  it('needs the root element and starts the page with the real modules', async () => {
    vi.useRealTimers();
    vi.resetModules();
    vi.doMock('../../../src/data', () => ({ createDataClient: () => new FixtureClient(small()) }));
    document.body.innerHTML = '';
    await expect(import('../../../src/main')).rejects.toThrow('#app is missing');
    vi.resetModules();
    document.body.innerHTML = '<div id="app"></div>';
    await import('../../../src/main');
    await new Promise((resolve) => setTimeout(resolve, 80));
    // This page has the real clock: from 16:00 on it speaks of tomorrow.
    expect(byId('panel').textContent).toMatch(/Wohin (heute|morgen)\?/);
    vi.doUnmock('../../../src/data');
  });
});
