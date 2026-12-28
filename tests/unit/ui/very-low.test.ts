// SPDX-License-Identifier: GPL-3.0-or-later
// A very low window, for example with 400 % zoom: the page scrolls (REQ-055, design review 41).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { station } from '../../fixtures/ui/fixture';
import { byId, click, media, polyfill, start, type Harness } from './setup';

const VERY_LOW = 'screen and (max-width: 56.24em) and (max-height: 300px)';
const scrolled = vi.fn();
let page: Harness | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
  scrolled.mockClear();
  Element.prototype.scrollIntoView = function () {
    scrolled(this);
  };
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  document.body.replaceChildren();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

it('brings an opened place into view, because it lies below the map', () => {
  media.set(VERY_LOW, true);
  page = start();
  scrolled.mockClear();
  byId('card').querySelector<HTMLElement>('button, a')?.click();
  expect(byId('detail')).toBeTruthy();
  expect(scrolled).toHaveBeenCalledWith(byId('panel'));
});

it('brings the map into view for the buttons that change something there', () => {
  media.set(VERY_LOW, true);
  page = start();
  byId('card').querySelector<HTMLElement>('button, a')?.click();
  scrolled.mockClear();
  document.querySelector<HTMLElement>('[data-focus="show-on-map"]')?.click();
  expect(scrolled).toHaveBeenCalledWith(byId('map'));
  scrolled.mockClear();
  document.querySelector<HTMLElement>('[data-focus="measure"]')?.click();
  expect(byId('distance-panel').hidden).toBe(false);
  expect(scrolled).toHaveBeenCalledWith(byId('map'));
});

it('brings the map into view when the focus goes back to a marker', () => {
  media.set('(prefers-reduced-motion: reduce)', true);
  // Only here the page starts with the markers of the stations.
  media.set('(min-width: 56.25em)', true);
  media.set(VERY_LOW, true);
  page = start();
  const at = { lat: 47.7, lon: 11.7 };
  page.app.map.map.setView([at.lat, at.lon], 12, { animate: false });
  page.emit({ stations: [station({ id: 'near', location: { ...at, elevationM: 900 } })] });
  const marker = document.querySelector<HTMLElement>('.leaflet-marker-icon.station');
  marker?.focus();
  marker?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(byId('station-detail')).toBeTruthy();
  scrolled.mockClear();
  const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
  const boxes = vi
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, -40, 34, 30));
  click('detail-back');
  vi.advanceTimersByTime(50);
  expect(scrolled).toHaveBeenLastCalledWith(byId('map'));
  // The marker lay above the window. Now it is in the middle.
  expect(scrollBy).toHaveBeenCalledWith(0, -25 - window.innerHeight / 2);
  boxes.mockRestore();
  scrollBy.mockRestore();
});

it('leaves the page alone when the focus has scrolled out of the window', () => {
  media.set(VERY_LOW, true);
  page = start();
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  byId('sort').focus();
  let top = -500;
  const boxes = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    // The list is much higher than the window.
    return this.matches('.panel-body')
      ? new DOMRect(0, -900, 300, 9000)
      : new DOMRect(0, top, 50, 20);
  });
  scrolled.mockClear();
  page.emit({ loading: true });
  expect(document.activeElement).toBe(byId('sort'));
  expect(scrolled).not.toHaveBeenCalled();
  top = 100;
  page.emit({ loading: false });
  expect(scrolled).toHaveBeenCalledWith(byId('sort'));
  boxes.mockRestore();
});

it('does not scroll the page in a higher window', () => {
  page = start();
  scrolled.mockClear();
  byId('card').querySelector<HTMLElement>('button, a')?.click();
  expect(byId('detail')).toBeTruthy();
  expect(scrolled).not.toHaveBeenCalledWith(byId('panel'));
});

it('uses the same limits as the style sheet', () => {
  expect(readFileSync('src/styles/main.css', 'utf8')).toContain(`@media ${VERY_LOW} {`);
});
