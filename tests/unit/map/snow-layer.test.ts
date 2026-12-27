// SPDX-License-Identifier: GPL-3.0-or-later
import * as L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FieldPoint } from '../../../src/domain/snow-field';
import { SILENCE_MS, type SnowRequest } from '../../../src/map/snow-calculator';
import { SnowLayer } from '../../../src/map/snow-layer';
import type * as SnowPaint from '../../../src/map/snow-paint';
import { terrariumPng } from '../../fixtures/map/png';
import { polyfill } from '../ui/setup';

// The painter has its own tests. Real pictures would make these ones slow.
vi.mock('../../../src/map/snow-paint', async (original) => ({
  ...(await original<typeof SnowPaint>()),
  paintTile: () => new Uint8ClampedArray(4),
}));

const POINTS: FieldPoint[] = [800, 1200, 1600, 2000].map((heightM, i) => ({
  lat: 47.2 + i / 20,
  lon: 11.5,
  heightM,
  depthCm: heightM / 20,
}));
const HERE = { lat: 47.3, lon: 11.5 };
const PNG = terrariumPng(() => 1500);
const onWait = vi.fn<() => void>();

let map: L.Map;
let layer: SnowLayer;
let problem: ReturnType<typeof vi.fn<() => void>>;
/** Pictures that reached a canvas. */
let painted: HTMLCanvasElement[];
/** The same for the hatching of "no data". */
let hatched: HTMLCanvasElement[];
let requests: { url: string; signal: AbortSignal; answer(ok?: boolean): void }[];

const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
};
/** Answers each request, also those that start because of it. */
async function answerAll(ok = true): Promise<number> {
  let count = 0;
  for (; requests.length > 0; count += 1) {
    requests.shift()?.answer(ok);
    await settle();
  }
  return count;
}

beforeEach(() => {
  polyfill();
  painted = [];
  hatched = [];
  requests = [];
  onWait.mockClear();
  delete document.documentElement.dataset['theme'];
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        readonly data: Uint8ClampedArray,
        readonly width: number,
      ) {}
    },
  );
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    return {
      // The painter of these tests makes tiny pictures, so the two kinds differ in size.
      putImageData: ({ data }: ImageData) => (data.length === 4 ? painted : hatched).push(this),
    };
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (url: string, { signal }: { signal: AbortSignal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
          requests.push({
            url,
            signal,
            answer: (ok = true) => resolve({ ok, arrayBuffer: () => PNG.slice().buffer }),
          });
        }),
    ),
  );
  document.body.innerHTML = '<div id="map"></div>';
  map = L.map('map', { fadeAnimation: false, zoomAnimation: false }).setView([47.3, 11.5], 10);
  problem = vi.fn<() => void>();
  layer = new SnowLayer({
    createWorker: () => {
      throw new Error('jsdom has none');
    },
    onProblem: problem,
  });
});
afterEach(() => {
  vi.useRealTimers();
  map.remove();
  vi.unstubAllGlobals();
});

describe('snow layer', () => {
  it('asks the height server only while it is on, a few at a time', async () => {
    await layer.update(POINTS);
    expect(fetch).not.toHaveBeenCalled();
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    expect(requests.length).toBeGreaterThan(1);
    expect(requests.length).toBeLessThanOrEqual(4);
    for (const { url } of requests) {
      expect(url).toMatch(
        /^https:\/\/s3\.amazonaws\.com\/elevation-tiles-prod\/terrarium\/9\/\d+\/\d+\.png$/,
      );
    }
    // Tiles without a station near them are hatched at once.
    painted = [];
    const signals = requests.map(({ signal }) => signal);
    layer.remove();
    expect(signals.every(({ aborted }) => aborted)).toBe(true);
    await answerAll();
    expect(painted).toEqual([]);
    expect(problem).not.toHaveBeenCalled();
  });

  it('paints each tile, and new values without a new download', async () => {
    layer.addTo(map);
    const { quality } = await layer.update(POINTS);
    expect(quality?.count).toBe(2);
    await settle();
    const downloads = await answerAll();
    // The other tiles have no station near them and stay hatched.
    const tiles = new Set(painted).size;
    expect(tiles).toBeGreaterThan(3);
    // At most once more, when the heights of the neighbours are there.
    expect(painted.length).toBeLessThanOrEqual(2 * tiles);

    painted = [];
    await layer.update(POINTS.map((point) => ({ ...point, depthCm: 5 })));
    await settle();
    expect(painted).toHaveLength(tiles);
    // The same values again change nothing.
    await layer.update(POINTS.map((point) => ({ ...point, depthCm: 5 })));
    await settle();
    expect(painted).toHaveLength(tiles);
    expect(fetch).toHaveBeenCalledTimes(downloads);

    document.documentElement.dataset['theme'] = 'dark';
    await settle();
    expect(painted).toHaveLength(2 * tiles);
  });

  it('needs no heights where no station is near', async () => {
    layer.addTo(map);
    await layer.update([]);
    await settle();
    expect(fetch).not.toHaveBeenCalled();
    // The hatching says "no data".
    expect(hatched.length).toBeGreaterThan(0);
    expect(await layer.ask(HERE, onWait)).toEqual({ heightM: null, value: 'far' });
    expect(onWait).not.toHaveBeenCalled();
  });

  it('does not wait for a slow neighbour when stations arrive after the first picture', async () => {
    layer.addTo(map);
    await layer.update([]);
    await settle();
    await layer.update(POINTS);
    await settle();
    painted = [];
    expect(requests.length).toBeGreaterThan(1);
    requests.shift()?.answer();
    // Unpacking takes a while on a busy machine.
    await vi.waitFor(() => expect(painted.length).toBeGreaterThan(0), 10_000);
  });

  it('drops the downloads of tiles that left the view', async () => {
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    const before = requests.splice(0);
    map.setView([47.4, 11.5], 13, { animate: false });
    await settle();
    expect(before.every(({ signal }) => signal.aborted)).toBe(true);
    expect(requests.every(({ url }) => url.includes('/terrarium/11/'))).toBe(true);
    await answerAll();
    expect(problem).not.toHaveBeenCalled();
  });

  it('says once that heights are missing, and tries again with new values', async () => {
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    await answerAll(false);
    expect(problem).toHaveBeenCalledOnce();
    expect(painted).toEqual([]);
    expect(hatched.length).toBeGreaterThan(0);
    const failed = layer.ask(HERE, onWait);
    await settle();
    await answerAll(false);
    expect(await failed).toEqual({ heightM: null, value: 'no-height' });

    await layer.update(POINTS.slice(1));
    await settle();
    await answerAll();
    expect(problem).toHaveBeenCalledOnce();
    // The next tap tries the download again.
    const asked = layer.ask(HERE, onWait);
    await settle();
    await answerAll();
    const answer = await asked;
    expect(answer?.heightM).toBeCloseTo(1500, 1);
    expect(answer?.value).toMatchObject({ depthCm: expect.any(Number) as number });
  });

  it('says that heights are on their way', async () => {
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    const first = layer.ask(HERE, onWait);
    expect(onWait).toHaveBeenCalledOnce();
    // Another tap elsewhere: nobody waits for the first one any more.
    const second = layer.ask({ lat: 47.2, lon: 11.8 }, onWait);
    await settle();
    await answerAll();
    expect(await first).toBeNull();
    expect((await second)?.heightM).toBeCloseTo(1500, 1);
    const third = layer.ask({ lat: 47.31, lon: 11.2 }, onWait);
    layer.remove();
    expect(await third).toBeNull();
    expect(await layer.ask(HERE, onWait)).toBeNull();
  });

  it('reads the height of a point equally fine at every zoom', async () => {
    const answers: unknown[] = [];
    layer.addTo(map);
    await layer.update(POINTS);
    for (const zoom of [8, 10, 12]) {
      map.setView([HERE.lat, HERE.lon], zoom, { animate: false });
      await settle();
      const asked = layer.ask(HERE, onWait);
      await settle();
      const urls = vi.mocked(fetch).mock.calls.map(([url]) => url as string);
      expect(urls.filter((url) => url.includes('/11/1089/')).length).toBeGreaterThan(0);
      await answerAll();
      answers.push(await asked);
    }
    expect(answers[0]).toMatchObject({ value: { depthCm: expect.any(Number) as number } });
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
  });

  it('has no value and no download below zoom 8', async () => {
    map.setView([HERE.lat, HERE.lon], 7, { animate: false });
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    const tiles = document.querySelectorAll('.leaflet-snow-pane canvas').length;
    expect(fetch).not.toHaveBeenCalled();
    expect(new Set(hatched).size).toBe(tiles);
    expect(await layer.ask(HERE, onWait)).toEqual({ heightM: null, value: 'zoom' });
    expect(onWait).not.toHaveBeenCalled();
    // The hatching has a colour for each theme.
    hatched = [];
    document.documentElement.dataset['theme'] = 'dark';
    await settle();
    expect(hatched).toHaveLength(tiles);
    map.setView([HERE.lat, HERE.lon], 8, { animate: false });
    await settle();
    expect(fetch).toHaveBeenCalled();
  });

  it('never looks like bare ground while something loads', async () => {
    layer.addTo(map);
    const tiles = [...document.querySelectorAll('.leaflet-snow-pane canvas')];
    expect(tiles.length).toBeGreaterThan(3);
    // Before the stations are there, and then before the heights are.
    expect(new Set<Element>(hatched)).toEqual(new Set(tiles));
    await layer.update(POINTS);
    await settle();
    expect(requests.length).toBeGreaterThan(0);
    expect(painted).toEqual([]);
  });

  it('gives up on heights that never arrive, and goes on with the others', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      // A view that needs more tiles than it loads at a time.
      map.setView([HERE.lat, HERE.lon], 12, { animate: false });
      layer.addTo(map);
      await layer.update(POINTS);
      await vi.advanceTimersByTimeAsync(14_000);
      const stalled = requests.splice(0);
      expect(stalled).toHaveLength(4);
      expect(problem).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_500);
      expect(stalled.every(({ signal }) => signal.aborted)).toBe(true);
      expect(problem).toHaveBeenCalledOnce();
      expect(requests.length).toBeGreaterThan(0);
      expect(painted).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes the colours away when the stations go', async () => {
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    await answerAll();
    const tiles = new Set(painted).size;
    hatched = [];
    // The pictures of the values in between are still on their way.
    void layer.update(POINTS.map((point) => ({ ...point, depthCm: 5 })));
    await layer.update([]);
    await settle();
    expect(new Set(hatched).size).toBe(tiles);
  });

  it('forgets the heights that nobody saw for a long time', async () => {
    layer = new SnowLayer({
      createWorker: () => {
        throw new Error('jsdom has none');
      },
      onProblem: problem,
      keep: 2,
    });
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    await answerAll();
    map.setView([47.3, 11.5], 13, { animate: false });
    await settle();
    await answerAll();
    vi.mocked(fetch).mockClear();
    map.setView([47.3, 11.5], 10, { animate: false });
    await settle();
    expect(fetch).toHaveBeenCalled();
  });

  it('starts again when the worker breaks', async () => {
    const worker = Object.assign(new EventTarget(), { postMessage: vi.fn(), terminate: vi.fn() });
    layer = new SnowLayer({
      createWorker: () => worker as unknown as Worker,
      onProblem: problem,
    });
    layer.addTo(map);
    void layer.update(POINTS);
    worker.dispatchEvent(new Event('error'));
    await settle();
    await answerAll();
    expect(painted.length).toBeGreaterThan(0);
    expect(problem).not.toHaveBeenCalled();
  });

  it('gives the check of the page when the worker breaks during the first one', async () => {
    const worker = Object.assign(new EventTarget(), { postMessage: vi.fn(), terminate: vi.fn() });
    layer = new SnowLayer({ createWorker: () => worker as unknown as Worker, onProblem: problem });
    layer.addTo(map);
    const wrong = { ...HERE, heightM: 1400, depthCm: 900 };
    const check = layer.update([...POINTS, wrong]);
    worker.dispatchEvent(new Event('error'));
    const { quality, leftOut } = await check;
    expect(leftOut).toEqual([4]);
    expect(quality?.count).toBeGreaterThan(0);
  });

  it('has no check when the calculation itself fails', async () => {
    const worker = Object.assign(new EventTarget(), {
      postMessage({ id }: SnowRequest): void {
        const data = { id, error: 'no field' };
        worker.dispatchEvent(new MessageEvent('message', { data }));
      },
      terminate: vi.fn(),
    });
    layer = new SnowLayer({ createWorker: () => worker as unknown as Worker, onProblem: problem });
    layer.addTo(map);
    expect(await layer.update(POINTS)).toEqual({ quality: null, leftOut: [] });
  });

  it('paints sharp on a sharp screen', async () => {
    for (const [ratio, size] of [
      [0, 256],
      [1.25, 320],
      [3, 512],
    ] as const) {
      vi.stubGlobal('devicePixelRatio', ratio);
      layer.addTo(map);
      expect(document.querySelector<HTMLCanvasElement>('.leaflet-snow-pane canvas')?.width).toBe(
        size,
      );
      layer.remove();
    }
    await settle();
  });

  it('asks again for heights that failed when somebody comes back', async () => {
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    await answerAll(false);
    map.setView([47.3, 11.5], 13, { animate: false });
    await settle();
    await answerAll(false);
    vi.mocked(fetch).mockClear();
    map.setView([47.3, 11.5], 10, { animate: false });
    await settle();
    expect(fetch).toHaveBeenCalled();
    expect(problem).toHaveBeenCalledOnce();
  });

  it('counts a file that is far too large as failed', async () => {
    const huge = new Uint8Array(1_000_001);
    huge.set(PNG);
    vi.mocked(fetch).mockImplementation(() => Promise.resolve(new Response(huge)));
    layer.addTo(map);
    await layer.update(POINTS);
    await vi.waitFor(() => expect(problem).toHaveBeenCalledOnce());
  });

  it('does nothing with answers that come too late', async () => {
    let release = (): void => undefined;
    vi.mocked(fetch).mockImplementation(() =>
      Promise.resolve({
        ok: true,
        arrayBuffer: () => new Promise((resolve) => (release = () => resolve(PNG.slice().buffer))),
      } as unknown as Response),
    );
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    painted = [];
    layer.remove();
    release();
    await settle();
    expect(painted).toEqual([]);
    expect(problem).not.toHaveBeenCalled();
  });

  it('drops heights and pictures that the worker finishes after somebody moved on', async () => {
    const asked: SnowRequest[] = [];
    const worker = Object.assign(new EventTarget(), {
      postMessage: (request: SnowRequest) => void asked.push(request),
      terminate: vi.fn(),
    });
    const reply = async (type: SnowRequest['type'], result: unknown): Promise<string[]> => {
      const now = asked.filter((request) => request.type === type);
      for (const { id } of now) {
        asked.splice(
          asked.findIndex((request) => request.id === id),
          1,
        );
        worker.dispatchEvent(new MessageEvent('message', { data: { id, result } }));
      }
      await settle();
      return now.map((request) => ('key' in request ? request.key : ''));
    };
    layer = new SnowLayer({ createWorker: () => worker as unknown as Worker, onProblem: problem });
    layer.addTo(map);
    void layer.update(POINTS);
    await settle();
    await reply('field', { quality: null, leftOut: [] });
    for (const { answer } of requests.splice(0)) answer();
    await settle();
    // One look at the map elsewhere before the worker has unpacked the heights.
    map.setView([47.3, 11.5], 13, { animate: false });
    await settle();
    const late = await reply('heights', true);
    expect(late.length).toBeGreaterThan(0);
    expect(await reply('forget', true)).toEqual(expect.arrayContaining(late));

    for (const { answer } of requests.splice(0)) answer();
    await settle();
    await reply('heights', true);
    expect(asked.some(({ type }) => type === 'paint')).toBe(true);
    map.setView([47.3, 11.5], 10, { animate: false });
    await settle();
    painted = [];
    await reply('paint', new Uint8ClampedArray(4));
    expect(painted).toEqual([]);
    expect(problem).not.toHaveBeenCalled();
  });

  it('says that the height is missing when the worker breaks during a question', async () => {
    const worker = Object.assign(new EventTarget(), {
      postMessage({ id, type }: SnowRequest): void {
        const result = type === 'field' ? { quality: null, leftOut: [] } : true;
        worker.dispatchEvent(
          type === 'point'
            ? new Event('error')
            : new MessageEvent('message', { data: { id, result } }),
        );
      },
      terminate: vi.fn(),
    });
    layer = new SnowLayer({ createWorker: () => worker as unknown as Worker, onProblem: problem });
    layer.addTo(map);
    await layer.update(POINTS);
    const asked = layer.ask(HERE, onWait);
    await settle();
    await answerAll();
    expect(await asked).toEqual({ heightM: null, value: 'no-height' });
  });

  it('goes on painting after pictures that failed', async () => {
    let failures = 3;
    const worker = Object.assign(new EventTarget(), {
      postMessage({ id, type }: SnowRequest): void {
        const result = {
          field: { quality: null, leftOut: [] },
          paint: new Uint8ClampedArray(4),
        }[type as string];
        const fails = type === 'paint' && failures > 0;
        if (fails) failures -= 1;
        const data = fails ? { id, error: 'no picture' } : { id, result: result ?? true };
        worker.dispatchEvent(new MessageEvent('message', { data }));
      },
      terminate: vi.fn(),
    });
    layer = new SnowLayer({ createWorker: () => worker as unknown as Worker, onProblem: problem });
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    await answerAll();
    expect(failures).toBe(0);
    expect(painted.length).toBeGreaterThan(0);
  });

  it('paints in the page after the worker broke during a picture', async () => {
    const worker = Object.assign(new EventTarget(), {
      postMessage({ id, type }: SnowRequest): void {
        const result = type === 'field' ? { quality: null, leftOut: [] } : true;
        worker.dispatchEvent(
          type === 'paint'
            ? new Event('error')
            : new MessageEvent('message', { data: { id, result } }),
        );
      },
      terminate: vi.fn(),
    });
    layer = new SnowLayer({ createWorker: () => worker as unknown as Worker, onProblem: problem });
    layer.addTo(map);
    await layer.update(POINTS);
    await settle();
    await answerAll();
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(painted.length).toBeGreaterThan(0);
  });

  it('shows its values also when the worker never answers', async () => {
    const worker = Object.assign(new EventTarget(), { postMessage: vi.fn(), terminate: vi.fn() });
    layer = new SnowLayer({ createWorker: () => worker as unknown as Worker, onProblem: problem });
    vi.useFakeTimers();
    layer.addTo(map);
    void layer.update(POINTS);
    await vi.advanceTimersByTimeAsync(SILENCE_MS);
    vi.useRealTimers();
    expect(worker.terminate).toHaveBeenCalledOnce();
    await settle();
    await answerAll();
    expect(painted.length).toBeGreaterThan(0);
  });

  it('names the sources of the heights while it is on', () => {
    layer.addTo(map);
    const credits = (): string =>
      document.querySelector('.leaflet-control-attribution')?.textContent ?? '';
    expect(credits()).toContain(
      'produced using Copernicus data and information funded by the European Union - EU-DEM layers',
    );
    expect(credits()).toContain('offene Daten Österreichs');
    expect(credits()).toContain('CC BY 3.0 AT');
    layer.remove();
    expect(credits()).not.toContain('Copernicus');
  });
});
