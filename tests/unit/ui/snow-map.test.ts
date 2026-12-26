// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SnowAnswer } from '../../../src/map/snow-layer';
import { SNOW_STEPS } from '../../../src/map/snow-paint';
import { SETTINGS_KEY } from '../../../src/ui/settings';
import { station } from '../../fixtures/ui/fixture';
import { byId, click, media, polyfill, start, type Harness } from './setup';

/** The layer has tests of its own. Here it only writes down what the page asks for. */
const layer = vi.hoisted(() => ({
  on: false,
  updates: [] as { heightM: number; depthCm: number }[][],
  check: { quality: null, leftOut: [] } as {
    quality: { count: number; meanCm: number; mostCm: number } | null;
    leftOut: number[];
  },
  answer: null as unknown,
  /** The height of a point needs a download, which ends with arrive(). */
  waits: false,
  arrive: (): void => undefined,
  problem: (): void => undefined,
}));
vi.mock('../../../src/map/snow-layer', () => ({
  SnowLayer: class {
    constructor({ onProblem }: { onProblem(): void }) {
      layer.problem = onProblem;
    }
    addTo(): this {
      layer.on = true;
      return this;
    }
    remove(): this {
      layer.on = false;
      return this;
    }
    update(points: never[]): Promise<unknown> {
      layer.updates.push(points);
      return Promise.resolve(layer.check);
    }
    async ask(_point: unknown, onWait: () => void): Promise<unknown> {
      if (layer.waits) {
        onWait();
        await new Promise<void>((resolve) => (layer.arrive = resolve));
      }
      return layer.answer;
    }
  },
}));

const HERE = { lat: 47.6, lng: 11.7 };
const stations = [
  station({ id: 'a', name: 'Musterstein', observedAt: '2026-12-25T06:00:00Z' }),
  station({ id: 'b', depthCm: 0, observedAt: '2026-12-25T02:00:00Z' }),
  station({ id: 'c', location: { lat: 47.1, lon: 11.2, elevationM: 2000 } }),
  station({ id: 'reported', kind: 'reported' }),
  station({ id: 'old', observedAt: '2026-12-23T06:00:00Z' }),
];
let page: Harness | null = null;
const run = (): Harness => (page = start());
const pressed = (): string | null => byId('snow-map').getAttribute('aria-pressed');
const stored = (): Record<string, unknown> =>
  JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Record<string, unknown>;
const popup = (): string => document.querySelector('.leaflet-popup-content')?.textContent ?? '';
const later = (): Promise<unknown> => vi.advanceTimersByTimeAsync(20);
async function tap(value: SnowAnswer['value'], heightM: number | null = 1234): Promise<string> {
  layer.answer = { heightM, value };
  page?.app.map.map.fire('click', { latlng: HERE });
  await later();
  return popup();
}

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  localStorage.clear();
  history.replaceState(null, '', '#');
  media.clear();
  media.set('(prefers-reduced-motion: reduce)', true);
  Object.assign(layer, { on: false, updates: [], answer: null, waits: false });
  layer.check = { quality: null, leftOut: [] };
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
});

describe('switch of the snow map', () => {
  it('is off at first and needs no values then', () => {
    run().emit({ stations });
    expect(pressed()).toBe('false');
    expect(layer).toMatchObject({ on: false, updates: [] });
    expect(byId('snow-key').hidden).toBe(true);
    expect(byId('snow-legend').hidden).toBe(true);
  });

  it('works on the map and in the legend, is kept and is part of the link', () => {
    run().emit({ stations });
    click('snow-map');
    expect(layer.on).toBe(true);
    expect(pressed()).toBe('true');
    expect(byId<HTMLInputElement>('layer-snow').checked).toBe(true);
    expect(stored()['layers']).toEqual({ snow: true, weather: false });
    expect(location.hash).toMatch(/layers=\w*n/);
    expect(byId('snow-key').hidden).toBe(false);
    expect(byId('snow-key').querySelectorAll('.snow-step')).toHaveLength(SNOW_STEPS.length);
    byId('layer-snow').click();
    expect(layer.on).toBe(false);
    expect(pressed()).toBe('false');
    expect(stored()['layers']).toEqual({ snow: false, weather: false });
    expect(location.hash).not.toMatch(/layers=\w*n/);
  });

  it('is on at the start with a link, also before a station is there', async () => {
    history.replaceState(null, '', '#map=9/47.5/11.5&layers=dsn');
    const { emit } = run();
    expect(layer.on).toBe(true);
    emit({ stations: [], loading: true });
    expect(byId('snow-legend').textContent).toContain('Stationen laden noch');
    layer.check = { quality: { count: 3, meanCm: 18.05, mostCm: 28 }, leftOut: [] };
    emit({ stations, loading: false });
    await later();
    const text = byId('snow-legend').textContent;
    expect(text).toContain('Berechnet aus 3 Stationen');
    expect(text).toContain('nicht gemessen');
    // 10 % more than the test of the stations: the map knows the ground less well.
    expect(text).toContain('etwa 20 cm');
    expect(text).not.toContain('Weggelassen');
    // The oldest and the newest value that count, in the time of Munich.
    expect(text).toMatch(/25\.12\., 03:00 .*25\.12\., 07:00/);
  });

  it('uses measured, fresh values only', () => {
    run().emit({ stations });
    click('snow-map');
    expect(layer.updates.at(-1)?.map(({ depthCm }) => depthCm)).toEqual([63, 0, 63]);
  });

  it('says how many stations it left out, and does not name them as the nearest', async () => {
    layer.check = { quality: null, leftOut: [0] };
    const wrong = { lat: HERE.lat, lon: HERE.lng, elevationM: 900 };
    run().emit({ stations: [station({ id: 'x', name: 'Irrtal', location: wrong }), ...stations] });
    click('snow-map');
    await later();
    const text = byId('snow-legend').textContent;
    expect(text).toContain('Berechnet aus 3 Stationen');
    expect(text).toMatch(/Weggelassen.*: 1\./);
    expect(await tap({ depthCm: 20, strength: 1 })).not.toContain('Irrtal');
  });

  it('zooms to a scale with values when somebody switches it on', () => {
    history.replaceState(null, '', '#map=5/47.5/11.5');
    const { app, emit } = run();
    emit({ stations });
    click('snow-map');
    expect(app.map.view().zoom).toBe(8);
    expect(app.map.view().lat).toBeCloseTo(47.5, 1);
    expect(byId('snow-key').querySelectorAll('.snow-step')).toHaveLength(SNOW_STEPS.length);
    // A closer view stays as it is.
    click('snow-map');
    app.map.map.setZoom(10);
    click('snow-map');
    expect(app.map.view().zoom).toBe(10);
  });

  it('does not move the map of a link, but asks to zoom in', async () => {
    history.replaceState(null, '', '#map=6/47.5/11.5&layers=dsn');
    const { app, emit } = run();
    emit({ stations });
    const hint = 'Zoome näher heran';
    expect(app.map.view().zoom).toBe(6);
    expect(byId('snow-key').textContent).toContain(hint);
    expect(byId('snow-key').querySelectorAll('.snow-step')).toHaveLength(0);
    const text = await tap('zoom', null);
    expect(text).toContain(hint);
    expect(text).not.toMatch(/\d+ cm/);
    // The open window follows the zoom.
    layer.answer = { heightM: 1000, value: { depthCm: 12, strength: 1 } };
    app.map.map.setZoom(8);
    await later();
    expect(byId('snow-key').textContent).not.toContain(hint);
    expect(popup()).toContain('≈ 12 cm');
    click('snow-map');
    app.map.map.setZoom(7);
    expect(byId('snow-key').hidden).toBe(true);
  });

  it('says when every value is old', () => {
    run().emit({ stations: stations.slice(4), loading: false });
    click('snow-map');
    expect(byId('snow-legend').textContent).toContain('keine aktuellen Messwerte');
  });

  it('says that heights are missing and goes on', () => {
    run().emit({ stations });
    click('snow-map');
    layer.problem();
    expect(byId('live-region').textContent).toContain('Höhen');
    expect(document.querySelectorAll('[data-testid=card]').length).toBeGreaterThan(0);
  });

  it('never changes the list', () => {
    run().emit({ stations });
    const cards = (): (string | null)[] =>
      [...document.querySelectorAll('[data-testid=card]')].map((card) => card.textContent);
    const before = cards();
    click('snow-map');
    expect(cards()).toEqual(before);
  });
});

describe('popup of the snow map', () => {
  it('shows the calculated depth, the height and the nearest station', async () => {
    run().emit({ stations });
    click('snow-map');
    const text = await tap({ depthCm: 44.6, strength: 1 });
    expect(text).toContain('≈ 45 cm (berechnet)');
    expect(text).toContain('1.230 m');
    expect(text).toMatch(/Musterstein.*63 cm.*1\.600 m.*0 km/);
    // The open place or list stays as it is.
    expect(byId('list')).not.toBeNull();
    const close = document.querySelector('.leaflet-popup-close-button');
    expect(close?.getAttribute('aria-label')).toBe('Schließen');
  });

  it.each([
    ['far', 'Zu weit weg'],
    ['few', 'Zu wenige'],
    ['high', 'höher als'],
    ['low', 'tiefer als'],
    ['no-height', 'Höhe des Geländes fehlt'],
  ] as const)('says why there is no value: %s', async (reason, words) => {
    run().emit({ stations });
    click('snow-map');
    const text = await tap(reason, null);
    expect(text).toContain('Keine Angabe hier');
    expect(text).toContain(words);
    expect(text).not.toContain('≈');
  });

  it('stays away while the layer is off or the distance tool is on', async () => {
    run().emit({ stations });
    expect(await tap({ depthCm: 10, strength: 1 })).toBe('');
    click('snow-map');
    expect(await tap({ depthCm: 10, strength: 1 })).toContain('≈ 10 cm');
    click('distance-tool');
    expect(popup()).toBe('');
    expect(await tap({ depthCm: 10, strength: 1 })).toBe('');
    click('distance-tool');
    expect(await tap({ depthCm: 10, strength: 1 })).toContain('≈ 10 cm');
    click('snow-map');
    expect(popup()).toBe('');
  });

  it('forgets an answer that comes too late', async () => {
    run().emit({ stations });
    click('snow-map');
    layer.answer = { heightM: 1000, value: { depthCm: 10, strength: 1 } };
    page?.app.map.map.fire('click', { latlng: HERE });
    click('snow-map');
    await later();
    expect(popup()).toBe('');
    layer.answer = null;
    click('snow-map');
    page?.app.map.map.fire('click', { latlng: HERE });
    await later();
    expect(popup()).toBe('');
  });

  it('works without a station that has a value', async () => {
    run().emit({ stations: [] });
    click('snow-map');
    expect(await tap('far', null)).toContain('Zu weit weg');
  });

  it('opens at the centre with the Enter key and gives the focus back', async () => {
    const { emit, app } = run();
    emit({ stations });
    const box = app.map.map.getContainer();
    const press = (target: Element, key: string): boolean =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    layer.answer = { heightM: 1000, value: { depthCm: 10, strength: 1 } };
    box.focus();
    press(box, 'Enter');
    await later();
    expect(popup()).toBe('');
    click('snow-map');
    press(box, 'a');
    // Enter on a marker opens the marker.
    press(document.querySelector('.leaflet-marker-icon') as Element, 'Enter');
    box.focus();
    press(box, 'Enter');
    await later();
    expect(popup()).toContain('≈ 10 cm');
    expect(document.activeElement?.textContent).toContain('≈ 10 cm');
    press(document.activeElement as Element, 'Tab');
    expect(popup()).toContain('≈ 10 cm');
    press(document.activeElement as Element, 'Escape');
    expect(document.activeElement).toBe(box);
  });

  it('fills the window when the heights arrive, unless somebody closed it', async () => {
    run().emit({ stations });
    click('snow-map');
    layer.waits = true;
    expect(await tap({ depthCm: 10, strength: 1 })).toContain('Höhen laden noch');
    layer.arrive();
    await later();
    expect(popup()).toContain('≈ 10 cm');
    await tap({ depthCm: 10, strength: 1 });
    page?.app.map.closePopup();
    layer.arrive();
    await later();
    expect(popup()).toBe('');
  });

  it('shows new values in an open window and keeps the focus there', async () => {
    const { emit, app } = run();
    emit({ stations: stations.slice(0, 2), loading: true });
    click('snow-map');
    const box = app.map.map.getContainer();
    box.focus();
    layer.answer = { heightM: 1000, value: 'few' };
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await later();
    // Not all stations are there yet, so "too few" would be the wrong reason.
    expect(popup()).toContain('Stationen laden noch');
    expect(popup()).not.toContain('Zu wenige');
    layer.answer = { heightM: 1000, value: { depthCm: 33, strength: 1 } };
    layer.check = { quality: null, leftOut: [] };
    emit({ stations, loading: false });
    await later();
    expect(popup()).toContain('≈ 33 cm');
    expect(document.activeElement).toBe(byId('snow-popup'));
  });

  it('leaves the focus alone when it is not in the window', async () => {
    const { emit, app } = run();
    emit({ stations });
    click('snow-map');
    const box = app.map.map.getContainer();
    layer.answer = { heightM: 1000, value: { depthCm: 10, strength: 1 } };
    box.focus();
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await later();
    expect(document.activeElement).toBe(byId('snow-popup'));
    byId('snow-map').focus();
    click('snow-map');
    expect(popup()).toBe('');
    expect(document.activeElement).toBe(byId('snow-map'));
  });

  it('closes when the language changes', async () => {
    run().emit({ stations });
    click('snow-map');
    await tap({ depthCm: 10, strength: 1 });
    click('lang-switch');
    click('lang-en');
    await later();
    expect(popup()).toBe('');
    expect(byId('snow-map').textContent).toContain('Snow map');
    expect(byId('snow-key').textContent).toContain('calculated');
  });
});
