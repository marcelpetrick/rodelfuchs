// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Destination, Snapshot, Trip, Weather } from '../../../src/contract/types';
import { MapView } from '../../../src/map/map-view';
import { createSnowfall } from '../../../src/ui/effects';
import { SETTINGS_KEY } from '../../../src/ui/settings';
import {
  destination,
  FixtureClient,
  NOW,
  observation,
  source,
  station,
  trip,
  weather,
} from '../../fixtures/ui/fixture';
import { all, byId, click, media, polyfill, small, start, type Harness } from './setup';

const WIDE = '(min-width: 56.25em)';
let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));

type Change = Omit<Partial<Trip>, 'destination'> & { destination?: Partial<Destination> };
const place = (id: string, change: Change = {}): Trip =>
  trip({ ...change, destination: destination({ id, name: `Ort ${id}`, ...change.destination }) });
/** Starts the page with exactly these places. */
const show = (trips: Trip[], first: Partial<Snapshot> = {}): Harness =>
  run(
    { loadRegistry: () => trips.map((entry) => entry.destination), buildTrips: () => trips },
    new FixtureClient(small(first)),
  );
const snow = (depthCm: number | null, change: Partial<Trip['snow']> = {}): Trip['snow'] => ({
  ...trip().snow,
  depthCm,
  ...change,
});
const rainy = (time: string, rainMm: number): Weather =>
  weather({
    hourly: [
      {
        time,
        rainMm,
        temperatureC: null,
        snowfallCm: null,
        snowDepthCm: null,
        weatherCode: null,
      },
    ],
  });
const FAR = { lat: 46.9, lon: 11, elevationM: 1200 };
const RAIN = rainy('2026-12-25T11:00:00Z', 12);
const text = (id: string): string => byId(id).textContent ?? '';
const answers = (): string[] => all('answer').map((row) => row.dataset['id'] ?? '');
const cardText = (id: string): string =>
  all('card').find((card) => card.dataset['id'] === id)?.textContent ?? '';
const open = (id: string): void =>
  document.querySelector<HTMLElement>(`[data-focus="card-${id}"]`)?.click();
const focused = (): string | undefined =>
  (document.activeElement as HTMLElement | null)?.dataset['focus'];
const settle = (): void => void vi.advanceTimersByTime(20);
const back = (): void => {
  history.back();
  settle();
};
const isList = (): boolean => all('list').length === 1;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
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

describe('quick answer', () => {
  it('names up to three places that are worth a call, dry ones first', () => {
    show([
      place('rain', { weather: RAIN, distanceKm: 40 }),
      place('one'),
      place('two', { distanceKm: 60 }),
      place('three', { distanceKm: 61 }),
    ]);
    expect(answers()).toEqual(['one', 'two', 'three']);
    expect(text('empty-pass')).toContain('Noch passt kein Ziel sicher');
    expect(text('list-count')).toContain('Passend: 0');
    const [row] = all('answer');
    expect(row?.textContent).toContain('56 km Luftlinie');
    expect(row?.textContent).toContain('~35 cm');
    expect(row?.textContent).toContain('Es fehlt: Schneehöhe am Hang');
    expect(row?.querySelector('a')?.textContent).toContain('Offizielle Webseite');
  });

  it('says what is not known yet and how much rain is forecast', () => {
    show([
      place('a', {
        status: 'unknown',
        weather: RAIN,
        price: { kind: 'unknown', minCents: null, maxCents: null, lines: [] },
      }),
      place('b', { weather: null, distanceKm: 300 }),
    ]);
    const [wet, unknown] = all('answer').map((row) => row.textContent);
    expect(wet).toContain('Regen 9–16 Uhr: 12 mm (Modell)');
    expect(wet).toContain('Es fehlt: Betrieb heute, Schneehöhe am Hang, Preis');
    expect(unknown).toContain('Regen: unbekannt');
  });

  it('leaves out every place that is closed, bare, old, unsure or not checked', () => {
    show([
      place('closed', { status: 'closed', reasons: ['not-open'] }),
      place('bare', { snow: snow(19) }),
      place('no-depth', { snow: snow(null) }),
      place('old', { snow: snow(50, { stale: true }) }),
      place('mapped', { destination: { category: 'mapped' } }),
      place('sled', { destination: { ownSledAllowed: observation<boolean>(null) } }),
      place('family', { destination: { familySuitable: observation<boolean>(null) } }),
      place('young', { reasons: ['too-young'] }),
      place('price', { reasons: ['price-unknown'] }),
    ]);
    expect(answers()).toEqual([]);
    expect(text('empty-pass')).toBe('Kein Ziel ist sicher bestätigtFilter ändern');
    // The title says it already, and the first card must fit on the first screen.
    expect(text('group-check')).not.toContain('erfüllen nicht jeden Filter');
    expect(all('card')).toHaveLength(9);
  });

  it('shows the status when there is one', () => {
    show([place('a', { status: 'partial' }), place('b', { status: 'unknown', distanceKm: 300 })]);
    const [known, unknown] = all('answer');
    expect(known?.querySelector('.status')?.textContent).toContain('teilweise offen');
    expect(unknown?.querySelector('.status')).toBeNull();
  });

  it('is not there when a place passes', () => {
    show([place('pass', { reasons: [] }), place('check')]);
    expect(all('answer')).toHaveLength(0);
    expect(all('empty-pass')).toHaveLength(0);
  });

  it('opens a place and returns to the same row', () => {
    show([place('a'), place('b')]);
    document.querySelector<HTMLElement>('[data-focus="answer-b"]')?.click();
    expect(text('detail')).toContain('Ort b');
    click('detail-back');
    settle();
    expect(focused()).toBe('answer-b');
  });
});

describe('cards', () => {
  it('mark an old price, and a depth without a time as such', () => {
    const old = observation<Destination['tariffs']['value']>([], {
      observedAt: '2026-11-01T08:00:00Z',
      fetchedAt: '2026-11-01T08:00:00Z',
    });
    show([
      place('old', { destination: { tariffs: old } }),
      place('untimed', { snow: snow(30, { stale: true, observedAt: null }) }),
    ]);
    expect(cardText('old')).toContain('veraltet');
    expect(cardText('untimed')).toContain('Zeit unbekannt');
    expect(cardText('untimed')).not.toContain('veraltet');
  });

  it('warn about rain during the day', () => {
    show([place('wet', { weather: RAIN }), place('dry', { weather: rainy('x', 12) })]);
    expect(cardText('wet')).toContain('Regen am Tag (Modell)');
    expect(cardText('dry')).not.toContain('Regen am Tag');
  });

  it('warn about rain tomorrow in the evening', () => {
    const evening = new Date('2026-12-25T18:00:00Z');
    const trips = [place('wet', { weather: rainy('2026-12-26T11:00:00Z', 5) }), place('b')];
    run({ loadRegistry: () => [], buildTrips: () => trips, now: () => evening });
    expect(cardText('wet')).toContain('Regen morgen (Modell)');
    expect(text('empty-pass')).toContain('Regen morgen 9–16 Uhr: 5 mm (Modell)');
  });

  it('say how far away and how much higher the snow station is', () => {
    const near = (elevationDiffM: number | null, kind: 'measured' | 'reported' = 'measured') =>
      snow(47, {
        evidence: kind === 'measured' ? 'station' : 'resort',
        nearby: { station: station({ kind }), distanceKm: 11.2, elevationDiffM },
      });
    show([
      place('higher', { snow: near(202) }),
      place('lower', { snow: near(-80) }),
      place('same', { snow: near(0) }),
      place('unknown', { snow: near(null) }),
      place('resort', { snow: near(150, 'reported') }),
      place('model', { snow: snow(30, { evidence: 'model', nearby: null }) }),
    ]);
    expect(cardText('higher')).toContain('geschätzt: Station 11 km entfernt, 202 m höher');
    expect(cardText('lower')).toContain('11 km entfernt, 80 m tiefer');
    expect(cardText('same')).toContain('11 km entfernt, gleiche Höhe');
    expect(cardText('unknown')).toContain('Station 11 km entfernt');
    expect(cardText('resort')).toContain('geschätzt: Skigebiet 11 km entfernt, 150 m höher');
    expect(cardText('model')).toContain('geschätzt: Wettermodell');
  });

  it('show the time of a forecast that is older than one hour', () => {
    show([
      place('old', { weather: weather({ fetchedAt: '2026-12-25T05:20:00Z' }) }),
      place('new', { weather: weather({ fetchedAt: '2026-12-25T05:31:00Z' }) }),
    ]);
    expect(cardText('old')).toContain('Vorhersage geladen: 25.12., 06:20');
    expect(cardText('new')).not.toContain('Vorhersage geladen');
  });

  it('REQ-024: say "snowing" only from a forecast that the filter accepts', () => {
    show([
      place('old', { weather: weather({ fetchedAt: '2026-12-25T05:29:00Z' }) }),
      place('new', { weather: weather({ fetchedAt: '2026-12-25T05:30:00Z' }) }),
    ]);
    expect(cardText('new')).toContain('es schneit (Modell)');
    expect(cardText('old')).not.toContain('es schneit');
  });

  it('say once what is true for all, and keep the differences', () => {
    show([
      place('a', { reasons: ['snow-not-confirmed', 'status-unknown'] }),
      place('b', { reasons: ['snow-not-confirmed', 'status-unknown', 'own-sled-unknown'] }),
      place('c', { snow: snow(null), reasons: ['snow-unknown', 'status-unknown'] }),
    ]);
    expect(text('group-check')).toContain('Alle Schneehöhen sind heute geschätzt.');
    expect(text('group-check')).toContain('Gilt für alle: unbekannt, ob offen');
    const chips = [...document.querySelectorAll('.reasons li')].map((chip) => chip.textContent);
    expect(chips).toEqual(['eigener Schlitten: unklar', 'Schneehöhe unbekannt']);
  });

  it('do not call all depths estimated when one is confirmed', () => {
    show([
      place('a'),
      place('b', { snow: snow(30, { evidence: 'direct' }), reasons: ['not-open'] }),
    ]);
    expect(text('group-check')).not.toContain('Alle Schneehöhen');
    expect(cardText('a')).toContain('Schnee nur geschätzt');
  });
});

describe('quick filters', () => {
  it('keeps confirmed free places apart from unknown prices', () => {
    const free: Trip['price'] = { kind: 'free', minCents: 0, maxCents: 0, lines: [] };
    const unknown: Trip['price'] = { kind: 'unknown', minCents: null, maxCents: null, lines: [] };
    show([
      place('unknown', { price: unknown, reasons: ['price-unknown'] }),
      place('free', { price: free, reasons: ['status-unknown'] }),
    ]);
    expect(all('group-free')).toHaveLength(0);
    click('quick-free');
    expect(text('group-free')).toContain('Kostenlos1');
    expect(text('group-free')).toContain('Ort free');
    expect(text('group-price-unknown')).toContain('Preis unbekannt, bitte prüfen1');
    expect(text('group-price-unknown')).toContain('Ort unknown');
    expect(byId('group-free').compareDocumentPosition(byId('group-price-unknown'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('explains the places when no price is known', () => {
    const price: Trip['price'] = { kind: 'unknown', minCents: null, maxCents: null, lines: [] };
    show([place('unknown', { price, reasons: ['price-unknown', 'too-young'] })]);
    click('quick-free');
    expect(all('group-free')).toHaveLength(0);
    expect(text('group-price-unknown')).toContain('Ort unknown');
  });

  it('points to the mountains when the hills for small children have no snow', () => {
    const child = { smallChildrenUrl: 'https://example.org/kids' };
    show([
      place('hill', { destination: child, snow: snow(0) }),
      place('mountain', { reasons: ['not-small-children'] }),
    ]);
    expect(all('low-snow')).toHaveLength(0);
    click('quick-smallChildren');
    expect(text('low-snow')).toContain('In den Bergen liegt mehr');
    expect(all('empty-pass')).toHaveLength(0);
    click('low-snow-clear');
    expect(byId('quick-smallChildren').getAttribute('aria-pressed')).toBe('false');
    expect(all('low-snow')).toHaveLength(0);
  });

  it.each([snow(5), snow(null), snow(80, { stale: true })])(
    'promises no snow that is not there',
    (depth) => {
      const child = { smallChildrenUrl: 'https://example.org/kids' };
      show([
        place('hill', { destination: child, snow: snow(0) }),
        place('mountain', { snow: depth, reasons: ['not-small-children'] }),
      ]);
      click('quick-smallChildren');
      expect(all('low-snow')).toHaveLength(0);
    },
  );

  it.each([null, 20])('does not say so when a depth is %s', (depthCm) => {
    const child = { smallChildrenUrl: 'https://example.org/kids' };
    show([
      place('a', { destination: child, snow: snow(0) }),
      place('b', { destination: child, snow: snow(depthCm) }),
    ]);
    click('quick-smallChildren');
    expect(all('low-snow')).toHaveLength(0);
  });
});

describe('missing data', () => {
  const failed = (id: string, name: string, provides: 'weather' | 'stations') =>
    source({ id, name, provides: [provides], status: 'error', error: 'http' });

  it('has a name', () => {
    const { emit } = show([place('a', { weather: null })], { sources: [source()] });
    expect(all('missing-data')).toHaveLength(0);
    emit({ sources: [failed('w', 'Modell', 'weather')] });
    expect(text('missing-data')).toBe('Wetter fehlt gerade');
    emit({ sources: [failed('w', 'Modell', 'weather'), failed('s', 'Netz', 'stations')] });
    expect(text('missing-data')).toBe('Gerade fehlt: Wetter, Netz');
    // A new try does not bring the data yet.
    emit({
      sources: [failed('w', 'Modell', 'weather'), failed('s', 'Netz', 'stations')].map((entry) => ({
        ...entry,
        status: 'loading' as const,
      })),
    });
    expect(text('missing-data')).toBe('Gerade fehlt: Wetter, Netz');
    emit({ sources: [failed('s', 'Netz', 'stations')], online: false });
    expect(all('missing-data')).toHaveLength(0);
  });

  it('is not claimed while every place still has its saved weather', () => {
    show([place('a')], {
      sources: [{ ...failed('w', 'Modell', 'weather'), status: 'stale' }],
    });
    expect(all('missing-data')).toHaveLength(0);
  });
});

describe('the back button of the browser', () => {
  it('shows the list again, with the focus on the same card', () => {
    show([place('a'), place('b')]);
    const push = vi.spyOn(history, 'pushState');
    open('b');
    expect(push).toHaveBeenCalledOnce();
    expect(location.hash).toContain('place=b');
    back();
    expect(isList()).toBe(true);
    expect(location.hash).not.toContain('place=');
    expect(focused()).toBe('card-b');
    history.forward();
    settle();
    expect(text('detail')).toContain('Ort b');
  });

  it('is used by the button of the page, which adds no entry', () => {
    show([place('a')]);
    const goBack = vi.spyOn(history, 'back');
    open('a');
    const { length } = history;
    click('detail-back');
    settle();
    expect(goBack).toHaveBeenCalledOnce();
    expect(isList()).toBe(true);
    expect(history.length).toBe(length);
  });

  it('is not used for a shared link, which has no list behind it', () => {
    history.replaceState(null, '', '#map=9/47.5000/11.5000&place=a');
    const goBack = vi.spyOn(history, 'back');
    show([place('a')]);
    expect(text('detail')).toContain('Ort a');
    page?.app.map.map.fire('moveend');
    click('detail-back');
    settle();
    expect(goBack).not.toHaveBeenCalled();
    expect(isList()).toBe(true);
    expect(location.hash).not.toContain('place=');
  });

  it('gets no new entry from map moves', () => {
    show([place('a')]);
    open('a');
    const { length } = history;
    for (const lat of [47, 47.2, 47.4]) {
      page?.app.map.map.setView([lat, 11], 9, { animate: false });
    }
    expect(history.length).toBe(length);
    back();
    expect(isList()).toBe(true);
  });

  it('leads to the list also after a second place was opened from the map', () => {
    const { app } = show([place('a'), place('b', { destination: { location: FAR } })]);
    open('a');
    const push = vi.spyOn(history, 'pushState');
    app.map.map.setView([FAR.lat, FAR.lon], 12, { animate: false });
    document
      .querySelector('.leaflet-marker-icon.place')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(text('detail')).toContain('Ort b');
    expect(location.hash).toContain('place=b');
    expect(push).not.toHaveBeenCalled();
    back();
    expect(isList()).toBe(true);
  });

  it('closes a station too', () => {
    media.set(WIDE, true);
    const { app } = show([place('a')], {
      stations: [station({ location: { lat: 47.45, lon: 11.5, elevationM: 1 } })],
    });
    app.map.map.setView([47.45, 11.5], 12, { animate: false });
    document
      .querySelector('.leaflet-marker-icon.station')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(all('station-detail')).toHaveLength(1);
    back();
    expect(isList()).toBe(true);
    history.forward();
    settle();
    expect(all('station-detail')).toHaveLength(1);
  });

  it('finds the earlier map also after a reload', () => {
    const first = show([place('a')]);
    first.app.map.map.setView([47.9, 11.9], 9, { animate: false });
    open('a');
    first.app.dispose();
    const { app } = show([place('a')]);
    expect(text('detail')).toContain('Ort a');
    expect(app.map.view().zoom).toBe(11);
    back();
    expect(isList()).toBe(true);
    expect(app.map.view().zoom).toBe(9);
    expect(app.map.view().lat).toBeCloseTo(47.9, 2);
  });

  it('forgets the place of a link that never loaded', () => {
    history.replaceState(null, '', '#map=9/47.5000/11.5000&place=later');
    show([place('a')]);
    open('a');
    back();
    expect(location.hash).not.toContain('place=');
    expect(isList()).toBe(true);
  });

  it('closes an open window as well', () => {
    show([place('a')]);
    open('a');
    click('filters-open');
    expect(all('filters')).toHaveLength(1);
    back();
    expect(all('filters')).toHaveLength(0);
    expect(isList()).toBe(true);
  });

  it('follows a shared link that somebody pastes into the open page', () => {
    show([place('a')]);
    location.hash = '#map=10/47.1000/11.1000&place=a&lang=en&snow=40';
    settle();
    expect(text('detail')).toContain('Back to the list');
    expect(page?.app.map.view()).toMatchObject({ zoom: 10 });
    expect(location.hash).toContain('snow=40');
    location.hash = '#map=9/47.2000/11.2000&lang=en';
    settle();
    expect(isList()).toBe(true);
  });

  it('follows a pasted link also in a browser that reports only the new address', () => {
    show([place('a')]);
    history.replaceState(null, '', '#map=10/47.1000/11.1000&place=a');
    window.dispatchEvent(new Event('hashchange'));
    settle();
    expect(text('detail')).toContain('Ort a');
  });

  it('leaves an open list alone', () => {
    show([place('a')]);
    page?.app.map.map.setView([47, 11], 9, { animate: false });
    history.pushState({ opened: false }, '', location.hash);
    byId('filters-open').focus();
    back();
    expect(focused()).toBe('filters-open');
  });
});

describe('map and sheet', () => {
  it('start when the first resize already moves the map, as on a real phone', () => {
    vi.spyOn(MapView.prototype, 'resize').mockImplementation(function (this: MapView) {
      this.map.fire('moveend');
    });
    show([place('a')]);
    expect(isList()).toBe(true);
  });

  it('return to the view before the place was opened', () => {
    const { app } = show([place('a')]);
    app.map.map.setView([47.9, 11.9], 9, { animate: false });
    open('a');
    expect(app.map.view().zoom).toBe(11);
    document.querySelector<HTMLElement>('[data-focus="show-on-map"]')?.click();
    back();
    expect(app.map.view().zoom).toBe(9);
    expect(app.map.view().lat).toBeCloseTo(47.9, 2);
  });

  it('keep the view when somebody moved the map', () => {
    const { app } = show([place('a')]);
    open('a');
    app.map.map.setView([47.2, 11.2], 12, { animate: false });
    back();
    expect(app.map.view().zoom).toBe(12);
    expect(app.map.view().lat).toBeCloseTo(47.2, 2);
  });

  it('opens the list again when the distance tool closes', () => {
    show([place('a')]);
    const state = (): string | undefined => byId('panel').dataset['sheet'];
    click('sheet-handle');
    expect(state()).toBe('full');
    click('distance-tool');
    expect(state()).toBe('peek');
    click('distance-close');
    expect(state()).toBe('full');
    click('distance-tool');
    click('sheet-handle');
    expect(state()).toBe('half');
    click('distance-close');
    expect(state()).toBe('half');
  });
});

describe('stations on the map', () => {
  const stations = (): boolean => byId<HTMLInputElement>('layer-stations').checked;

  it('start switched off on a phone and on elsewhere', () => {
    show([place('a')]);
    expect(stations()).toBe(false);
    page?.app.dispose();
    history.replaceState(null, '', '/');
    media.set(WIDE, true);
    show([place('a')]);
    expect(stations()).toBe(true);
  });

  it('can change while the layer is hidden', () => {
    const { emit } = show([place('a')]);
    emit({ stations: [station({ depthCm: 1 })] });
    click('lang-en');
    emit({ stations: [station({ depthCm: 2 })] });
    click('layer-stations');
    click('layer-destinations');
    click('lang-de');
    click('layer-destinations');
    expect(document.querySelectorAll('.station, .cluster-station')).toHaveLength(1);
    expect(document.querySelectorAll('.place, .cluster-destination')).toHaveLength(1);
  });

  it('follow the saved choice and a shared link', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ layers: { stations: true } }));
    show([place('a')]);
    expect(stations()).toBe(true);
    page?.app.dispose();
    localStorage.clear();
    history.replaceState(null, '', '#map=9/47.5000/11.5000');
    show([place('a')]);
    expect(stations()).toBe(true);
  });
});

describe('small things', () => {
  it('draws fewer and paler flakes in the dark', () => {
    const arc = vi.fn();
    const looks: string[] = [];
    const canvas = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      arc,
      stroke: vi.fn(),
      fillStyle: '',
      fill: () => looks.push(canvas.fillStyle),
    };
    HTMLCanvasElement.prototype.getContext = (() => canvas) as never;
    const perFrame = (theme: string): number => {
      document.documentElement.dataset['theme'] = theme;
      const snowfall = createSnowfall(() => 0.5);
      snowfall.set(true);
      arc.mockClear();
      vi.advanceTimersToNextFrame();
      snowfall.set(false);
      return arc.mock.calls.length;
    };
    const light = perFrame('light');
    expect(light).toBeGreaterThan(2);
    expect(looks.at(-1)).toBe('rgba(255, 255, 255, 0.95)');
    expect(perFrame('dark')).toBe(Math.ceil(light / 2));
    expect(looks.at(-1)).toBe('rgba(255, 255, 255, 0.45)');
  });

  it('links to the public timeline and says that a report needs an account', () => {
    show([place('a')]);
    click('about');
    expect(byId<HTMLAnchorElement>('about-timeline').href).toContain('/docs/timeline.md');
    expect(all('about-deployments')).toHaveLength(0);
    expect(text('about-missing')).toContain('(GitHub-Konto nötig)');
  });

  it('shows the technical state after the sources', () => {
    show([place('a')]);
    click('sources');
    expect(text('source-panel')).toContain('Technik');
    const last = all('source').at(-1);
    expect(last?.compareDocumentPosition(byId('worker-state'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});
