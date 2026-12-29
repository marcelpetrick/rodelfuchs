// SPDX-License-Identifier: GPL-3.0-or-later
// The own position shapes some views of the map. Nothing that leaves the page may tell them apart:
// each way runs for several positions, and the address, the history and the storage must be equal.
import * as L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LatLon, MapViewState } from '../../../src/contract/types';
import { buildTrips } from '../../../src/domain';
import { byId, choose, click, media, polyfill, start, type Harness } from './setup';

const WIDE = '(min-width: 56.25em)';
/** Without it each step of the zoom takes real time. */
const REDUCED = '(prefers-reduced-motion: reduce)';
/** The first place of the fixture. */
const PLACE = { lat: 47.71, lon: 11.72 };
const POSITIONS: LatLon[] = [
  { lat: 48.4321, lon: 11.1234 },
  { lat: 47.2017, lon: 12.9033 },
  // So near that the map hardly moves.
  { lat: 47.7103, lon: 11.7204 },
];

let page: Harness | null = null;
let copied: string[] = [];

const wait = (): Promise<unknown> => vi.advanceTimersByTimeAsync(50);
const focusKey = (key: string): void =>
  document.querySelector<HTMLElement>(`[data-focus="${key}"]`)?.click();
const measure = (): void => focusKey('measure');
const leaflet = () => (page as Harness).app.map.map;
const shown = (): MapViewState => (page as Harness).app.map.view();
const inAddress = (): string | null => new URLSearchParams(location.hash.slice(1)).get('map');
const written = ({ lat, lon, zoom }: MapViewState): string =>
  `${zoom}/${lat.toFixed(4)}/${lon.toFixed(4)}`;

function run(position: LatLon): void {
  Object.defineProperty(navigator, 'geolocation', {
    value: {
      getCurrentPosition: (done: (found: unknown) => void) => {
        done({ coords: { latitude: position.lat, longitude: position.lon } });
      },
    },
    configurable: true,
  });
  page = start({ buildTrips });
}

function useMe(): void {
  click('distance-tool');
  choose('origin', 'me');
  click('distance-close');
}

async function openPlace(): Promise<void> {
  focusKey('card-place-0');
  await wait();
}

/** A page that shows the whole line from the own position to an open place. */
async function showLine(position: LatLon): Promise<void> {
  run(position);
  useMe();
  await openPlace();
  measure();
}

interface Trace {
  /** What another person or a later visitor of this browser could see, after each step. */
  told: unknown[];
  views: string[];
}

type Steps = (mark: () => void) => Promise<void> | void;

async function trace(position: LatLon, begin: typeof showLine, steps: Steps): Promise<Trace> {
  localStorage.clear();
  sessionStorage.clear();
  media.set(WIDE, true);
  copied = [];
  history.replaceState(null, '', '/');
  const result: Trace = { told: [], views: [] };
  const mark = (): void => {
    result.told.push([
      location.hash,
      structuredClone(history.state) as unknown,
      { ...localStorage },
      { ...sessionStorage },
      [...copied],
    ]);
    result.views.push(written(shown()));
  };
  await begin(position);
  mark();
  await steps(mark);
  mark();
  page?.app.dispose();
  page = null;
  return result;
}

/** Runs the steps for each position and gives back the first trace. */
async function expectEqual(steps: Steps, begin = showLine): Promise<Trace> {
  const traces: Trace[] = [];
  for (const position of POSITIONS) traces.push(await trace(position, begin, steps));
  const [first, ...others] = traces as [Trace, ...Trace[]];
  // Otherwise the test would prove nothing.
  expect(new Set(traces.map(({ views }) => views[0])).size).toBeGreaterThan(1);
  for (const { told } of others) expect(told).toEqual(first.told);
  return first;
}

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  media.set(REDUCED, true);
  localStorage.clear();
  history.replaceState(null, '', '/');
  // A slide of the map ends at once, at the pixel where Leaflet would stop it.
  vi.spyOn(L.PosAnimation.prototype, 'run').mockImplementation(function (
    this: L.PosAnimation,
    pane: HTMLElement,
    end: L.Point,
  ) {
    L.DomUtil.setPosition(pane, end);
    this.fire('end');
  });
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: (text: string) => {
        copied.push(text);
        return Promise.resolve();
      },
    },
    configurable: true,
  });
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'geolocation');
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(Element.prototype, 'animate');
});

describe('a view from the own position', () => {
  it('keeps the address of the view before', async () => {
    media.set(WIDE, true);
    run(POSITIONS[0] as LatLon);
    useMe();
    await openPlace();
    const before = inAddress();
    measure();
    expect(written(shown())).not.toBe(before);
    expect(inAddress()).toBe(before);
    expect(location.hash).toContain('place=place-0');
  });

  it.each<[string, Steps]>([
    [
      'zoom, wheel and small drags',
      (mark) => {
        const map = leaflet();
        map.zoomIn();
        mark();
        map.setZoomAround([300, 200], map.getZoom() - 1);
        mark();
        map.panBy([30, 20], { animate: false });
      },
    ],
    [
      'another size of the window and of the list',
      (mark) => {
        const size = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
        page?.app.map.resize();
        mark();
        size.mockRestore();
        media.set(WIDE, false);
        click('sheet-handle');
        page?.app.map.resize();
      },
    ],
    [
      'another language, theme and layer',
      async (mark) => {
        click('lang-switch');
        click('lang-en');
        await wait();
        mark();
        click('theme-switch');
        click('layer-stations');
        mark();
        leaflet().setZoom(6);
        click('layer-snow');
      },
    ],
    [
      'the copied link',
      async () => {
        click('share');
        await wait();
        expect(copied).toHaveLength(1);
      },
    ],
    [
      'the end of the measurement and new data',
      async (mark) => {
        click('distance-close');
        mark();
        page?.emit({});
        await wait();
      },
    ],
    [
      'another start point',
      (mark) => {
        choose('origin', 'munich');
        mark();
        leaflet().panBy([30, 20], { animate: false });
        mark();
        // The line from Munich says nothing about the position.
        measure();
        expect(inAddress()).toBe(written(shown()));
      },
    ],
    [
      'back and forward',
      async (mark) => {
        click('detail-back');
        await wait();
        mark();
        leaflet().panBy([30, 20], { animate: false });
        mark();
        history.forward();
        await wait();
        mark();
        history.back();
        await wait();
      },
    ],
    [
      'a second place that opens on the map',
      async (mark) => {
        click('detail-back');
        await wait();
        focusKey('card-place-1');
        mark();
        measure();
        mark();
        click('detail-back');
        await wait();
      },
    ],
    [
      'a reload',
      async (mark) => {
        page?.app.dispose();
        page = start({ buildTrips });
        expect(inAddress()).toBe(written(shown()));
        mark();
        click('detail-back');
        await wait();
      },
    ],
  ])('stays out of everything that others can see: %s', async (_name, steps) => {
    await expectEqual(steps);
  });

  it('stays out when "me" is chosen beside an open place, and measured again', async () => {
    await expectEqual(
      (mark) => {
        leaflet().panBy([30, 20], { animate: false });
        mark();
        // The view before the first line counts, not the first line.
        measure();
        mark();
      },
      async (position) => {
        run(position);
        await openPlace();
        measure();
        const before = inAddress();
        choose('origin', 'me');
        expect(inAddress()).toBe(before);
        measure();
        expect(inAddress()).toBe(before);
      },
    );
  });

  it('stays out when the distance filter chooses the places', async () => {
    const first = await expectEqual(
      () => {
        leaflet().panBy([30, 20], { animate: false });
      },
      (position) => {
        localStorage.setItem('rodelfuchs.settings', '{"filters":{"maxDistanceKm":100}}');
        run(position);
        useMe();
        click('fit');
        return Promise.resolve();
      },
    );
    // The start view, moved by less than a pixel.
    expect(first.views[0]).not.toContain('8/47.45');
    expect(JSON.stringify(first.told[0])).toContain('map=8/47.45');
  });
});

describe('a view that says nothing about the position', () => {
  it.each<[string, () => Promise<void> | void]>([
    ['the start view', () => click('home')],
    ['all places', () => click('fit')],
    ['the open place', () => focusKey('show-on-map')],
    [
      'another place',
      async () => {
        click('detail-back');
        await wait();
        focusKey('card-place-1');
      },
    ],
    [
      'a link',
      async () => {
        location.hash = '#map=9/47.2000/11.2000&lang=de';
        await wait();
      },
    ],
  ])('is in the address again, exactly and also after more moves: %s', async (_name, leave) => {
    await expectEqual(async (mark) => {
      // A map that is only a bit away would slide there and stop beside the goal.
      leaflet().setZoom(8);
      await leave();
      expect(inAddress()).toBe(written(shown()));
      mark();
      leaflet().panBy([30, 20], { animate: false });
      expect(inAddress()).toBe(written(shown()));
      mark();
      leaflet().setZoom(13);
      expect(inAddress()).toBe(written(shown()));
    });
  });

  it('does not depend on how many lines the distance needs', async () => {
    const box = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (!this.matches('.map-overlay')) return box.call(this);
      const number = this.querySelector<HTMLElement>('.distance-value strong');
      const lines = !number || number.hidden ? 0 : parseInt(number.textContent, 10) > 60 ? 2 : 1;
      return new DOMRect(0, 0, 280, 100 + lines * 28);
    });
    await expectEqual((mark) => {
      media.set(WIDE, false);
      click('fit');
      expect(inAddress()).toBe(written(shown()));
      expect(byId('distance-result').querySelector('strong')?.hidden).toBe(false);
      mark();
    });
  });

  it('stays in the address while the start point is a fixed one', async () => {
    run(PLACE);
    await openPlace();
    measure();
    expect(inAddress()).toBe(written(shown()));
  });

  it('gives the map its animations back', async () => {
    media.set(REDUCED, false);
    // The groups of markers need it, and jsdom does not have it.
    Element.prototype.animate = vi.fn(() => new EventTarget() as Animation);
    await showLine(POSITIONS[0] as LatLon);
    const { options } = leaflet();
    // The end of an animated step would bring the old centre back after the page has left it.
    expect(options).toMatchObject({ zoomAnimation: false, zoomAnimationThreshold: -1 });
    click('home');
    expect(options).toMatchObject({ zoomAnimation: true, zoomAnimationThreshold: 4 });
  });
});
