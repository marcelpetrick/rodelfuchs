// SPDX-License-Identifier: GPL-3.0-or-later
// Rare moments of the page: a tap without a move, a window above the menu, answers that change.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Station } from '../../../src/contract/types';
import { createTranslator } from '../../../src/i18n';
import { MapView } from '../../../src/map/map-view';
import type { Outcome } from '../../../src/map/weather-source';
import { Sheet } from '../../../src/ui/effects';
import { installMenu } from '../../../src/ui/menu';
import { createSnowMap } from '../../../src/ui/snow-map';
import { createWeatherMap } from '../../../src/ui/weather-map';
import { NOW, station } from '../../fixtures/ui/fixture';
import { media, polyfill } from './setup';

/** The layers and the downloads have tests of their own. */
const fake = vi.hoisted(() => ({
  check: { quality: null, leftOut: [] },
  answers: [] as unknown[],
  asked: 0,
}));
vi.mock('../../../src/map/snow-layer', () => ({
  SnowLayer: class {
    addTo = (): this => this;
    remove = (): this => this;
    update = (): Promise<unknown> => Promise.resolve(fake.check);
    ask = (): Promise<unknown> => Promise.resolve({ heightM: 1000, value: 'few' });
  },
}));
vi.mock('../../../src/map/weather-source', () => ({
  createWeatherSource: () => ({
    point: () => {
      fake.asked += 1;
      return Promise.resolve(fake.answers.shift());
    },
    dispose: () => undefined,
  }),
}));

const tr = createTranslator('de');
const later = (): Promise<unknown> => vi.advanceTimersByTimeAsync(20);

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  document.body.replaceChildren();
});
afterEach(() => void vi.useRealTimers());

it('a tap on the handle of the list steps once, and only with its click', () => {
  const onChange = vi.fn();
  const [panel, handle] = [document.createElement('div'), document.createElement('button')];
  document.body.append(panel, handle);
  const sheet = new Sheet(panel, handle, onChange);
  sheet.set('full');
  onChange.mockClear();
  // A finger never lies quite still. The list has no height here, so a drag would make it small.
  for (const [type, clientY] of [
    ['pointerdown', 500],
    ['pointermove', 503],
    ['pointerup', 503],
  ] as const)
    handle.dispatchEvent(Object.assign(new MouseEvent(type, { clientY }), { pointerId: 1 }));
  expect(sheet.state).toBe('full');
  expect(onChange).not.toHaveBeenCalled();
  handle.click();
  expect(sheet.state).toBe('peek');
  expect(onChange).toHaveBeenCalledOnce();
});

it('Escape belongs to an open window first, and to the menu after it', () => {
  const header = document.createElement('header');
  header.innerHTML = '<div id="more" class="more is-open"></div>';
  const dialog = document.createElement('dialog');
  dialog.open = true;
  document.body.append(header, dialog);
  const menu = header.firstElementChild as HTMLElement;
  const stop = installMenu(header);
  const escape = (): void =>
    void document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
  escape();
  expect(menu.classList).toContain('is-open');
  dialog.open = false;
  escape();
  expect(menu.classList).not.toContain('is-open');
  stop();
});

describe('on the map', () => {
  let map: MapView;
  beforeEach(() => {
    const box = document.createElement('div');
    document.body.append(box);
    const nothing = (): void => undefined;
    map = new MapView(
      box,
      { lat: 47.6, lon: 11.7, zoom: 10 },
      {
        onDestination: nothing,
        onStation: nothing,
        onPoint: nothing,
        onEnter: nothing,
        onMove: nothing,
        onPictures: () => undefined,
      },
    );
  });
  afterEach(() => void map.map.remove());

  it('the snow window gives the real reason when loading ends without a new station', async () => {
    const snow = createSnowMap(map, { toggle: () => undefined, announce: () => undefined });
    const stations: Station[] = [station({ id: 'a' })];
    const update = async (loading: boolean): Promise<string> => {
      snow.update({ tr, now: NOW, on: true, stations, loading });
      await later();
      return document.querySelector('.leaflet-popup-content')?.textContent ?? '';
    };
    await update(true);
    snow.tap({ lat: 47.6, lon: 11.7 });
    expect(await update(true)).toContain(tr.t('snowmap.loading'));
    const text = await update(false);
    expect(text).toContain(tr.t('snowmap.few'));
    expect(text).not.toContain(tr.t('snowmap.loading'));
    snow.dispose();
  });

  it.each([
    ['tries once more for an open station', true, 2],
    ['asks no more for a station that somebody has closed', false, 1],
  ])('the forecast %s when the connection comes back', async (_name, isShown, count) => {
    const failed: Outcome<never> = { ok: false, error: 'offline' };
    const empty = { ok: true, data: { elevationM: 800, hours: [] }, fetchedAt: NOW.getTime() };
    Object.assign(fake, { asked: 0, answers: [failed, empty] });
    const weather = createWeatherMap(map, {
      now: () => NOW,
      toggle: () => undefined,
      view: () => undefined,
      announce: () => undefined,
      room: () => undefined,
    });
    const place = { lat: 47.6, lon: 11.7, elevationM: 1600 };
    const box = weather.station('a', place, { tr, now: NOW, on: false, view: 'weather' });
    if (isShown) document.body.append(box);
    // The download still runs, and it fails after the connection is back.
    window.dispatchEvent(new Event('online'));
    await later();
    expect(fake.asked).toBe(count);
    weather.dispose();
  });
});
