// SPDX-License-Identifier: GPL-3.0-or-later
// Rare moments of the map: a click that comes too late, a worker that breaks, a broken file.
import * as L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LatLon, Station } from '../../../src/contract/types';
import type { FieldPoint } from '../../../src/domain/snow-field';
import { createTranslator } from '../../../src/i18n';
import { MapView, type MapEvents } from '../../../src/map/map-view';
import { decodePng } from '../../../src/map/png';
import type { SnowRequest } from '../../../src/map/snow-calculator';
import { SnowLayer } from '../../../src/map/snow-layer';
import type * as SnowPaint from '../../../src/map/snow-paint';
import { encodePng, terrariumPng } from '../../fixtures/map/png';
import { NOW, station } from '../../fixtures/ui/fixture';
import { media, polyfill } from '../ui/setup';

// The painter has its own tests. Real pictures would make these ones slow.
vi.mock('../../../src/map/snow-paint', async (original) => ({
  ...(await original<typeof SnowPaint>()),
  paintTile: () => new Uint8ClampedArray(4),
}));

const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
};

/** Errors that nobody has caught. A browser writes them into its console. */
const uncaught = vi.fn<(reason: unknown) => void>();

beforeEach(() => {
  polyfill();
  media.clear();
  uncaught.mockClear();
  process.on('unhandledRejection', uncaught);
  document.body.innerHTML = '<div id="map"></div>';
});
afterEach(() => {
  process.off('unhandledRejection', uncaught);
  vi.unstubAllGlobals();
});

describe('map view', () => {
  const HERE = { lat: 47.6, lon: 11.7 };
  const rect = (left: number, top: number, width: number, height: number): DOMRect =>
    ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
  const events = {
    onDestination: vi.fn(),
    onStation: vi.fn<(station: Station) => void>(),
    onPoint: vi.fn(),
    onEnter: vi.fn(),
    onMove: vi.fn(),
    onPictures: vi.fn(),
  } satisfies MapEvents;
  let view: MapView;
  const update = (stations: Station[]): void =>
    view.update({
      tr: createTranslator('de'),
      now: NOW,
      trips: [],
      stations,
      layers: { destinations: true, stations: true, empty: true, snow: false, weather: false },
      selectedId: null,
      selectedStationId: null,
      favourites: [],
      origin: { ...HERE, name: 'Musterstadt' },
    });

  beforeEach(() => {
    vi.clearAllMocks();
    view = new MapView(
      document.querySelector('#map') as HTMLElement,
      { ...HERE, zoom: 12 },
      events,
    );
  });
  afterEach(() => void view.map.remove());

  it('gives the newest reading of a station to a click, and nothing after the station has gone', () => {
    const icon = (): HTMLElement =>
      document.querySelector('.leaflet-marker-icon.station') as HTMLElement;
    update([station({ id: 'a', windKmh: 5 })]);
    const marker = icon();
    // The marker does not show the wind, so it stays the same one.
    update([station({ id: 'a', windKmh: 50 })]);
    expect(icon()).toBe(marker);
    marker.click();
    expect(events.onStation).toHaveBeenCalledOnce();
    expect(events.onStation.mock.lastCall?.[0].windKmh).toBe(50);
    update([]);
    expect(icon()).toBeNull();
    marker.click();
    expect(events.onStation).toHaveBeenCalledOnce();
  });

  /** Shows a window and says how many pixels the old centre of the map has moved. */
  function reveal(window: DOMRect): { x: number; y: number } {
    const container = view.map.getContainer();
    const popup = view.popup(HERE, document.createElement('p'), 'Schließen', false, false);
    const lid = document.createElement('div');
    const credits = container.querySelector('.leaflet-control-attribution') as Element;
    for (const [element, box] of [
      [container, rect(0, 0, 800, 600)],
      [lid, rect(0, 0, 800, 100)],
      [credits, rect(0, 580, 800, 20)],
      [popup.getElement() as Element, window],
    ] as const)
      vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(box);
    events.onMove.mockClear();
    const centre = view.map.getCenter();
    const before = view.map.latLngToContainerPoint(centre);
    view.reveal(popup, lid);
    const after = view.map.latLngToContainerPoint(centre);
    return { x: after.x - before.x, y: after.y - before.y };
  }

  it('does not move for a window that is free already', () => {
    expect(reveal(rect(300, 200, 200, 100))).toEqual({ x: 0, y: 0 });
    // The page would write the "new" view into its address.
    expect(events.onMove).not.toHaveBeenCalled();
  });

  it('moves only down for a window under the lid', () => {
    // The lid ends at 100, and 8 pixels stay free.
    expect(reveal(rect(300, 60, 200, 100))).toEqual({ x: 0, y: 48 });
    expect(events.onMove).toHaveBeenCalled();
  });
});

describe('snow layer with a slow worker', () => {
  const POINTS: FieldPoint[] = [800, 1200, 1600, 2000].map((heightM, i) => ({
    lat: 47.2 + i / 20,
    lon: 11.5,
    heightM,
    depthCm: heightM / 20,
  }));
  const PNG = terrariumPng(() => 1500);
  const HERE: LatLon = { lat: 47.3, lon: 11.5 };
  let map: L.Map;
  let painted: number;
  let requests: { url: string; answer(): void }[];
  /** What the worker has not answered yet. */
  let asked: SnowRequest[];
  let worker: EventTarget;

  const go = async (zoom: number): Promise<void> => {
    map.setView([HERE.lat, HERE.lon], zoom, { animate: false });
    await settle();
  };
  const download = async (): Promise<void> => {
    for (const { answer } of requests.splice(0)) answer();
    await settle();
  };
  /** The worker answers all open questions of one kind. */
  const reply = async (type: SnowRequest['type'], result: unknown): Promise<void> => {
    const now = asked.filter((request) => request.type === type);
    asked = asked.filter((request) => request.type !== type);
    for (const { id } of now)
      worker.dispatchEvent(new MessageEvent('message', { data: { id, result } }));
    await settle();
  };
  const keys = (type: 'heights' | 'forget'): string[] =>
    asked.flatMap((request) => (request.type === type ? [request.key] : []));

  /** The first heights are in the worker, which still unpacks them. */
  beforeEach(async () => {
    painted = 0;
    requests = [];
    asked = [];
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(readonly data: Uint8ClampedArray) {}
      },
    );
    HTMLCanvasElement.prototype.getContext = (() => ({
      // The painter of these tests makes tiny pictures. The hatching is a large one.
      putImageData: ({ data }: ImageData) => void (painted += data.length === 4 ? 1 : 0),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    vi.stubGlobal('fetch', (url: string, { signal }: { signal: AbortSignal }) => {
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
        const answer = (): void =>
          resolve({ ok: true, arrayBuffer: () => PNG.slice().buffer } as unknown as Response);
        requests.push({ url, answer });
      });
    });
    worker = Object.assign(new EventTarget(), {
      postMessage: (request: SnowRequest) => void asked.push(request),
      terminate: vi.fn(),
    });
    map = L.map('map', { fadeAnimation: false, zoomAnimation: false });
    await go(10);
    const layer = new SnowLayer({
      createWorker: () => worker as unknown as Worker,
      onProblem: vi.fn(),
    });
    layer.addTo(map);
    void layer.update(POINTS);
    await reply('field', { quality: null, leftOut: [] });
    await download();
    expect(keys('heights').length).toBeGreaterThan(0);
  });
  afterEach(() => void map.remove());

  it('keeps the heights in the worker when somebody has come back to them', async () => {
    const first = keys('heights');
    await go(13);
    await go(10);
    // The same tiles are on their way for the second time.
    const again = requests.map(({ url }) => url);
    expect(first.some((key) => again.some((url) => url.endsWith(`/${key}.png`)))).toBe(true);
    // The late answer of the first time must not delete what the second one brings.
    await reply('heights', true);
    expect(keys('forget')).toEqual([]);
    await download();
    await reply('heights', true);
    expect(asked.some(({ type }) => type === 'paint')).toBe(true);
  });

  it('goes on in the page when the worker breaks while it forgets heights', async () => {
    await go(13);
    await reply('heights', true);
    expect(keys('forget').length).toBeGreaterThan(0);
    painted = 0;
    worker.dispatchEvent(new Event('error'));
    await settle();
    while (requests.length > 0) await download();
    expect(painted).toBeGreaterThan(0);
    expect(uncaught).not.toHaveBeenCalled();
  });
});

it('reports a broken picture in several parts once, and not again for each part', async () => {
  // Noise that nothing can pack. Small parts would all be written before the first one fails.
  let seed = 1;
  const pixels = Uint8Array.from({ length: 256 * 256 * 3 }, () => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
    return seed >>> 24;
  });
  const file = encodePng(256, 256, pixels, { parts: 4 });
  // The first two bytes of the first part say how the data is packed.
  const start = Buffer.from(file.buffer).indexOf('IDAT') + 4;
  file.fill(255, start, start + 2);
  await expect(decodePng(file)).rejects.toThrow();
  await settle();
  expect(uncaught).not.toHaveBeenCalled();
});
